import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, RotateCw, XCircle } from 'lucide-react';
import { AssetExplorerPanel } from './components/AssetExplorerPanel';
import { CommandsEditor } from './components/CommandsEditor';
import { ConfigEditor } from './components/ConfigEditor';
import { ConsolePanel } from './components/ConsolePanel';
import { HeaderBar } from './components/HeaderBar';
import { InstanceModal, type InstanceModalMode } from './components/InstanceModal';
import { NetworkingModeCard } from './components/NetworkingModeCard';
import { PlayersAdminPanel } from './components/PlayersAdminPanel';
import { PluginsPanel } from './components/PluginsPanel';
import { Sidebar } from './components/Sidebar';
import { SteamCmdPanel } from './components/SteamCmdPanel';
import { WorkshopManager } from './components/WorkshopManager';
import { api } from './lib/tauriApi';
import type {
  AppSettings,
  AssetCatalogIndex,
  AssetKind,
  AuxDatFiles,
  CommandsDocument,
  ConfigAuditReport,
  ConfigDocument,
  ConnectedPlayer,
  ConsoleLineEvent,
  HostingMode,
  NavTab,
  ServerInstanceInfo,
  SteamCmdEvent,
  SteamCmdStatus,
  WorkshopDocument,
} from './types/u3ds';

interface ToastMessage {
  id: number;
  kind: 'success' | 'error';
  text: string;
}

export function App() {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [steamStatus, setSteamStatus] = useState<SteamCmdStatus | null>(null);
  const [steamLogs, setSteamLogs] = useState<SteamCmdEvent[]>([]);
  const [instances, setInstances] = useState<ServerInstanceInfo[]>([]);
  const [selectedName, setSelectedName] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('console');
  const [modal, setModal] = useState<InstanceModalMode>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const [logsByInstance, setLogsByInstance] = useState<Record<string, ConsoleLineEvent[]>>({});
  const [playersByInstance, setPlayersByInstance] = useState<Record<string, ConnectedPlayer[]>>({});
  const [needsRestartByInstance, setNeedsRestartByInstance] = useState<Record<string, boolean>>({});
  const [assetCatalogByInstance, setAssetCatalogByInstance] = useState<
    Record<string, AssetCatalogIndex>
  >({});
  const [loadingAssets, setLoadingAssets] = useState(false);
  const [explorerInitialKind, setExplorerInitialKind] = useState<'All' | AssetKind>('All');
  const [commandsDoc, setCommandsDoc] = useState<CommandsDocument | null>(null);
  const [configDoc, setConfigDoc] = useState<ConfigDocument | null>(null);
  const [workshopDoc, setWorkshopDoc] = useState<WorkshopDocument | null>(null);
  const [auxFiles, setAuxFiles] = useState<AuxDatFiles | null>(null);
  const [auditReport, setAuditReport] = useState<ConfigAuditReport | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const notify = useCallback((kind: 'success' | 'error', text: string) => {
    const id = Date.now();
    setToast({ id, kind, text });
    setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 3600);
  }, []);

  const refreshInstances = useCallback(async (preferred?: string | null) => {
    const list = await api.listInstances();
    setInstances(list);
    setSelectedName((prev) => {
      const target = preferred ?? prev;
      if (target && list.some((i) => i.name === target)) return target;
      return list[0]?.name ?? null;
    });
  }, []);

  const refreshSteamStatus = useCallback(async () => {
    const st = await api.detectSteamCmd();
    setSteamStatus(st);
  }, []);

  const refreshAudit = useCallback(async (name: string) => {
    const report = await api.auditServerConfig(name);
    setAuditReport(report);
  }, []);

  const loadInstanceAssets = useCallback(
    async (name: string, forceRefresh = false) => {
      setLoadingAssets(true);
      try {
        const index = await api.indexServerAssets(name, forceRefresh);
        setAssetCatalogByInstance((prev) => ({ ...prev, [name]: index }));
      } catch (err) {
        notify('error', err instanceof Error ? err.message : String(err));
      } finally {
        setLoadingAssets(false);
      }
    },
    [notify],
  );

  const loadInstanceDocs = useCallback(async (name: string) => {
    const [logs, players, cmd, cfg, ws, aux, audit] = await Promise.all([
      api.getConsoleLogs(name),
      api.getConnectedPlayers(name),
      api.readCommandsDat(name),
      api.readConfigTxt(name),
      api.readWorkshopConfig(name),
      api.readAuxDatFiles(name),
      api.auditServerConfig(name),
    ]);
    setLogsByInstance((prev) => ({ ...prev, [name]: logs }));
    setPlayersByInstance((prev) => ({ ...prev, [name]: players }));
    setCommandsDoc(cmd);
    setConfigDoc(cfg);
    setWorkshopDoc(ws);
    setAuxFiles(aux);
    setAuditReport(audit);
  }, []);

  // Auto-index assets when viewing Explorer or Players tab (cached per instance)
  useEffect(() => {
    if (!selectedName) return;
    if (activeTab !== 'explorer' && activeTab !== 'players') return;
    if (assetCatalogByInstance[selectedName]) return;
    void loadInstanceAssets(selectedName, false);
  }, [selectedName, activeTab, assetCatalogByInstance, loadInstanceAssets]);

  // Initial bootstrap
  useEffect(() => {
    (async () => {
      try {
        const [s, st] = await Promise.all([api.getSettings(), api.detectSteamCmd()]);
        setSettings(s);
        setSteamStatus(st);
        await refreshInstances();
      } catch (err) {
        notify('error', err instanceof Error ? err.message : String(err));
      }
    })();
  }, [notify, refreshInstances]);

  // Load selected instance files & logs
  useEffect(() => {
    if (!selectedName) {
      setCommandsDoc(null);
      setConfigDoc(null);
      setWorkshopDoc(null);
      setAuxFiles(null);
      setAuditReport(null);
      return;
    }
    loadInstanceDocs(selectedName).catch((err) => {
      notify('error', err instanceof Error ? err.message : String(err));
    });
  }, [selectedName, loadInstanceDocs, notify]);

  // Real-time event listeners
  useEffect(() => {
    let active = true;
    const unlisteners: (() => void)[] = [];

    (async () => {
      const u1 = await api.onConsoleLine((ev) => {
        if (!active) return;
        setLogsByInstance((prev) => {
          const existing = prev[ev.instance] ?? [];
          const next = existing.length >= 2000 ? [...existing.slice(1), ev] : [...existing, ev];
          return { ...prev, [ev.instance]: next };
        });
      });
      const u2 = await api.onStatusChanged((ev) => {
        if (!active) return;
        setInstances((prev) =>
          prev.map((item) =>
            item.name === ev.instance ? { ...item, status: ev.status } : item,
          ),
        );
        if (ev.status === 'Offline' || ev.status === 'Starting') {
          setNeedsRestartByInstance((prev) => ({ ...prev, [ev.instance]: false }));
        }
      });
      const u3 = await api.onServerCode((ev) => {
        if (!active) return;
        setInstances((prev) =>
          prev.map((item) =>
            item.name === ev.instance ? { ...item, serverCode: ev.serverCode } : item,
          ),
        );
      });
      const u4 = await api.onFakeIp((ev) => {
        if (!active) return;
        setInstances((prev) =>
          prev.map((item) =>
            item.name === ev.instance ? { ...item, fakeIp: ev.fakeIp } : item,
          ),
        );
      });
      const u5 = await api.onPlayersChanged((ev) => {
        if (!active) return;
        setPlayersByInstance((prev) => ({ ...prev, [ev.instance]: ev.players }));
      });
      const u6 = await api.onSteamCmdProgress((ev) => {
        if (!active) return;
        setSteamLogs((prev) => [...prev.slice(-400), ev]);
        if (ev.finished) {
          void refreshSteamStatus();
        }
      });
      unlisteners.push(u1, u2, u3, u4, u5, u6);
    })();

    return () => {
      active = false;
      unlisteners.forEach((fn) => fn());
    };
  }, [refreshSteamStatus]);

  const activeInstance = useMemo(
    () => instances.find((i) => i.name === selectedName) ?? null,
    [instances, selectedName],
  );

  const markNeedsRestartIfOnline = useCallback(
    (name: string) => {
      const target = instances.find((i) => i.name === name);
      if (target && target.status === 'Online') {
        setNeedsRestartByInstance((prev) => ({ ...prev, [name]: true }));
      }
    },
    [instances],
  );

  const handleStart = async () => {
    if (!activeInstance) return;
    setBusyAction('start');
    try {
      await api.startServer(activeInstance.name);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleStop = async () => {
    if (!activeInstance) return;
    setBusyAction('stop');
    try {
      await api.stopServer(activeInstance.name);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleRestart = async () => {
    if (!activeInstance) return;
    setBusyAction('restart');
    try {
      setNeedsRestartByInstance((prev) => ({ ...prev, [activeInstance.name]: false }));
      await api.restartServer(activeInstance.name);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveWorld = async () => {
    if (!activeInstance) return;
    try {
      await api.saveServer(activeInstance.name);
      notify('success', 'Sent save command to server');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : String(err));
    }
  };

  const handleChangeHostingMode = async (mode: HostingMode) => {
    if (!activeInstance) return;
    try {
      const nextSettings = await api.setHostingMode(activeInstance.name, mode);
      setSettings(nextSettings);
      setInstances((prev) =>
        prev.map((i) => (i.name === activeInstance.name ? { ...i, hostingMode: mode } : i)),
      );
      markNeedsRestartIfOnline(activeInstance.name);
      notify(
        'success',
        mode === 'LanServer'
          ? 'Switched to Steam Server Code mode (+LanServer)'
          : 'Switched to Public Internet via Fake IP mode (+InternetServer)',
      );
    } catch (err) {
      notify('error', err instanceof Error ? err.message : String(err));
    }
  };

  const handleSaveFakeIpSettings = async (useFakeIp: boolean, gslt: string) => {
    if (!activeInstance || !commandsDoc || !configDoc) return;
    try {
      const [updatedCfg, updatedCmd] = await Promise.all([
        api.saveConfigUpdates(
          activeInstance.name,
          [{ sectionPath: [], key: 'Use_FakeIP', value: useFakeIp ? 'true' : 'false' }],
          configDoc.raw,
        ),
        api.saveCommandsForm(
          activeInstance.name,
          { ...commandsDoc.form, gslt },
          commandsDoc.raw,
        ),
      ]);
      setConfigDoc(updatedCfg);
      setCommandsDoc(updatedCmd);
      await refreshAudit(activeInstance.name);
      markNeedsRestartIfOnline(activeInstance.name);
      notify('success', 'Updated Use_FakeIP & GSLT settings');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : String(err));
    }
  };

  const handleEnableCheats = async () => {
    if (!activeInstance || !commandsDoc) return;
    try {
      const updated = await api.saveCommandsForm(
        activeInstance.name,
        { ...commandsDoc.form, cheats: true },
        commandsDoc.raw,
      );
      setCommandsDoc(updated);
      await refreshAudit(activeInstance.name);
      markNeedsRestartIfOnline(activeInstance.name);
      notify('success', 'Enabled Cheats in Commands.dat');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : String(err));
    }
  };

  const useFakeIpRaw =
    configDoc?.values['Use_FakeIP'] ?? configDoc?.values['Server.Use_FakeIP'] ?? 'false';
  const useFakeIpValue = useFakeIpRaw.trim().toLowerCase() === 'true';

  const activePlayers = activeInstance ? (playersByInstance[activeInstance.name] ?? []) : [];
  const showRestartBanner = Boolean(
    activeInstance &&
      activeInstance.status === 'Online' &&
      needsRestartByInstance[activeInstance.name] &&
      (activeTab === 'commands' ||
        activeTab === 'config' ||
        activeTab === 'workshop' ||
        activeTab === 'plugins'),
  );

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#0b0f17] text-slate-100">
      <Sidebar
        instances={instances}
        selectedInstance={selectedName}
        activeTab={activeTab}
        mockMode={Boolean(settings?.mockMode)}
        onlinePlayerCount={activePlayers.length}
        onSelectInstance={(name) => {
          setSelectedName(name);
          if (activeTab === 'steamcmd') setActiveTab('console');
        }}
        onSelectTab={setActiveTab}
        onOpenCreate={() => setModal({ type: 'create' })}
        onOpenClone={(source) => setModal({ type: 'clone', source })}
        onOpenRename={(current) => setModal({ type: 'rename', current })}
        onOpenDelete={(target) => setModal({ type: 'delete', target })}
      />

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <HeaderBar
          instance={activeInstance}
          busyAction={busyAction}
          onStart={handleStart}
          onStop={handleStop}
          onRestart={handleRestart}
          onSave={handleSaveWorld}
        />

        <main className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-hidden p-5">
          {showRestartBanner && (
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
              <div className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 text-amber-400" />
                <span>
                  Changes autosaved to disk — restart the server to apply to the live session.
                </span>
              </div>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void handleRestart()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1 text-xs font-semibold text-slate-950 transition hover:bg-amber-300 disabled:opacity-50"
              >
                <RotateCw className={`h-3.5 w-3.5 ${busyAction === 'restart' ? 'animate-spin' : ''}`} />
                Restart Now
              </button>
            </div>
          )}

          {activeTab === 'steamcmd' ? (
            settings && (
              <SteamCmdPanel
                settings={settings}
                steamStatus={steamStatus}
                steamLogs={steamLogs}
                onSettingsUpdated={(next) => {
                  setSettings(next);
                  setAssetCatalogByInstance({});
                  void refreshInstances();
                }}
                onRefreshStatus={refreshSteamStatus}
                onNotify={notify}
              />
            )
          ) : !activeInstance ? (
            <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-slate-800 bg-[#111827]/60 p-8 text-center">
              <h3 className="text-base font-semibold text-slate-200">
                No Server Instance Selected
              </h3>
              <p className="mt-1 max-w-md text-xs text-slate-400">
                Create a new server profile in the sidebar or configure your U3DS folder under
                SteamCMD &amp; Settings.
              </p>
              <div className="mt-4 flex gap-2">
                <button
                  type="button"
                  onClick={() => setModal({ type: 'create' })}
                  className="rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
                >
                  Create Server Profile
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('steamcmd')}
                  className="rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                >
                  Open SteamCMD &amp; Settings
                </button>
              </div>
            </div>
          ) : activeTab === 'console' ? (
            <>
              <NetworkingModeCard
                instanceName={activeInstance.name}
                hostingMode={activeInstance.hostingMode}
                useFakeIp={useFakeIpValue}
                gslt={commandsDoc?.form.gslt ?? ''}
                serverCode={activeInstance.serverCode}
                fakeIp={activeInstance.fakeIp}
                onChangeHostingMode={handleChangeHostingMode}
                onSaveFakeIpSettings={handleSaveFakeIpSettings}
              />
              <ConsolePanel
                instanceName={activeInstance.name}
                status={activeInstance.status}
                logs={logsByInstance[activeInstance.name] ?? []}
                onSendCommand={async (cmd) => {
                  try {
                    await api.sendServerCommand(activeInstance.name, cmd);
                  } catch (err) {
                    notify('error', err instanceof Error ? err.message : String(err));
                  }
                }}
                onClearLogs={async () => {
                  await api.clearConsoleLogs(activeInstance.name);
                  setLogsByInstance((prev) => ({ ...prev, [activeInstance.name]: [] }));
                }}
              />
            </>
          ) : activeTab === 'players' ? (
            <PlayersAdminPanel
              status={activeInstance.status}
              players={activePlayers}
              commandsDoc={commandsDoc}
              assetCatalog={assetCatalogByInstance[activeInstance.name] ?? null}
              onOpenExplorer={(kind) => {
                setExplorerInitialKind(kind);
                setActiveTab('explorer');
              }}
              onSendCommand={async (cmd, toastText) => {
                try {
                  await api.sendServerCommand(activeInstance.name, cmd);
                  if (toastText) notify('success', toastText);
                } catch (err) {
                  notify('error', err instanceof Error ? err.message : String(err));
                }
              }}
              onEnableCheats={handleEnableCheats}
              onNotify={notify}
            />
          ) : activeTab === 'explorer' ? (
            <AssetExplorerPanel
              instanceName={activeInstance.name}
              status={activeInstance.status}
              players={activePlayers}
              commandsDoc={commandsDoc}
              catalog={assetCatalogByInstance[activeInstance.name] ?? null}
              loading={loadingAssets}
              initialKind={explorerInitialKind}
              onRefresh={async () => {
                await loadInstanceAssets(activeInstance.name, true);
                notify('success', 'Asset catalog re-indexed from disk');
              }}
              onSendCommand={async (cmd, toastText) => {
                try {
                  await api.sendServerCommand(activeInstance.name, cmd);
                  if (toastText) notify('success', toastText);
                } catch (err) {
                  notify('error', err instanceof Error ? err.message : String(err));
                }
              }}
              onEnableCheats={handleEnableCheats}
              onNotify={notify}
            />
          ) : activeTab === 'plugins' ? (
            <PluginsPanel
              instanceName={activeInstance.name}
              serverStatus={activeInstance.status}
              onSendCommand={async (cmd, toastText) => {
                try {
                  await api.sendServerCommand(activeInstance.name, cmd);
                  if (toastText) notify('success', toastText);
                } catch (err) {
                  notify('error', err instanceof Error ? err.message : String(err));
                }
              }}
              onConfigModified={() => markNeedsRestartIfOnline(activeInstance.name)}
              onNotify={notify}
            />
          ) : activeTab === 'commands' ? (
            <CommandsEditor
              instanceName={activeInstance.name}
              doc={commandsDoc}
              auxFiles={auxFiles}
              auditReport={auditReport}
              onSaved={(updated) => {
                setCommandsDoc(updated);
                markNeedsRestartIfOnline(activeInstance.name);
                void refreshInstances(activeInstance.name);
                void refreshAudit(activeInstance.name);
              }}
              onAuxUpdated={(updated) => {
                setAuxFiles(updated);
                markNeedsRestartIfOnline(activeInstance.name);
              }}
              onNotify={notify}
            />
          ) : activeTab === 'config' ? (
            <ConfigEditor
              instanceName={activeInstance.name}
              doc={configDoc}
              auditReport={auditReport}
              onSaved={(updated) => {
                setConfigDoc(updated);
                markNeedsRestartIfOnline(activeInstance.name);
                void refreshAudit(activeInstance.name);
              }}
              onNotify={notify}
            />
          ) : (
            <WorkshopManager
              instanceName={activeInstance.name}
              doc={workshopDoc}
              onUpdated={(updated) => {
                setWorkshopDoc(updated);
                setAssetCatalogByInstance((prev) => {
                  const next = { ...prev };
                  delete next[activeInstance.name];
                  return next;
                });
                markNeedsRestartIfOnline(activeInstance.name);
                void refreshAudit(activeInstance.name);
              }}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      {/* Instance CRUD Modal */}
      <InstanceModal
        modal={modal}
        onClose={() => setModal(null)}
        onCreate={async (name) => {
          const list = await api.createInstance(name);
          setInstances(list);
          setSelectedName(name.trim());
          notify('success', `Created server profile "${name.trim()}"`);
        }}
        onClone={async (source, target, includeWorld) => {
          const list = await api.cloneInstance(source, target, includeWorld);
          setInstances(list);
          setSelectedName(target.trim());
          notify(
            'success',
            `Cloned "${source}" to "${target.trim()}" (${includeWorld ? 'including world saves' : 'configs only, fresh world'})`,
          );
        }}
        onRename={async (oldName, newName) => {
          const list = await api.renameInstance(oldName, newName);
          setInstances(list);
          setSelectedName(newName.trim());
          notify('success', `Renamed "${oldName}" to "${newName.trim()}"`);
        }}
        onDelete={async (name) => {
          const list = await api.deleteInstance(name);
          setInstances(list);
          setSelectedName((prev) => (prev === name ? (list[0]?.name ?? null) : prev));
          notify('success', `Deleted server profile "${name}"`);
        }}
      />

      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed right-5 bottom-5 z-50 flex items-center gap-2 rounded-lg border px-4 py-2.5 text-xs font-medium shadow-xl ${
            toast.kind === 'success'
              ? 'border-emerald-500/40 bg-emerald-950/95 text-emerald-200'
              : 'border-rose-500/40 bg-rose-950/95 text-rose-200'
          }`}
        >
          {toast.kind === 'success' ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          ) : (
            <XCircle className="h-4 w-4 text-rose-400" />
          )}
          <span>{toast.text}</span>
        </div>
      )}
    </div>
  );
}

export default App;
