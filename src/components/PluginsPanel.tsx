import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Code2,
  Download,
  FileCode,
  FolderPlus,
  KeyRound,
  Package,
  Plus,
  Power,
  Puzzle,
  RefreshCw,
  RotateCw,
  Shield,
  Terminal,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import { useDebouncedAutosave } from '../hooks/useDebouncedAutosave';
import { api } from '../lib/tauriApi';
import type {
  PluginWorkspaceSnapshot,
  RocketPermissionGroup,
  RocketPermissionsDocument,
  ServerStatus,
} from '../types/u3ds';
import { AutosaveStatusPill } from './AutosaveStatusPill';

interface PluginsPanelProps {
  instanceName: string;
  serverStatus: ServerStatus;
  onSendCommand: (cmd: string, toastText?: string) => Promise<void>;
  onConfigModified: () => void;
  onNotify: (kind: 'success' | 'error', msg: string) => void;
}

type PluginSubTab = 'plugins' | 'permissions' | 'configs';

type PermSavePayload =
  | { kind: 'visual'; defaultGroup: string; groups: RocketPermissionGroup[] }
  | { kind: 'raw'; raw: string };

interface ConfigSavePayload {
  relPath: string;
  content: string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function PluginsPanel({
  instanceName,
  serverStatus,
  onSendCommand,
  onConfigModified,
  onNotify,
}: PluginsPanelProps) {
  const [subTab, setSubTab] = useState<PluginSubTab>('plugins');
  const [snapshot, setSnapshot] = useState<PluginWorkspaceSnapshot | null>(null);
  const [busyFramework, setBusyFramework] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState(false);

  // OpenMod NuGet package bar
  const [nugetPkg, setNugetPkg] = useState('');

  // Permissions editor state
  const [permDoc, setPermDoc] = useState<RocketPermissionsDocument | null>(null);
  const [permViewMode, setPermViewMode] = useState<'visual' | 'raw'>('visual');
  const [selectedGroupIdx, setSelectedGroupIdx] = useState(0);
  const [newGroupId, setNewGroupId] = useState('');
  const [newMemberId, setNewMemberId] = useState('');
  const [newPermNode, setNewPermNode] = useState('');
  const [newPermCooldown, setNewPermCooldown] = useState('0');
  const lastPermRawRef = useRef<string | null>(null);

  // Plugin config file editor state
  const [selectedConfigPath, setSelectedConfigPath] = useState<string | null>(null);
  const [configContent, setConfigContent] = useState('');
  const [loadingConfig, setLoadingConfig] = useState(false);

  const loadWorkspace = useCallback(async () => {
    try {
      const [snap, perms] = await Promise.all([
        api.scanPluginWorkspace(instanceName),
        api.readRocketPermissions(instanceName),
      ]);
      setSnapshot(snap);
      lastPermRawRef.current = perms.raw;
      setPermDoc(perms);
      setSelectedGroupIdx((prev) =>
        perms.groups.length === 0 ? 0 : Math.min(prev, perms.groups.length - 1),
      );
      setSelectedConfigPath((prev) => {
        if (prev && snap.configFiles.some((f) => f.id === prev)) return prev;
        return snap.configFiles[0]?.id ?? null;
      });
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : String(err));
    }
  }, [instanceName, onNotify]);

  useEffect(() => {
    setSelectedConfigPath(null);
    setConfigContent('');
    void loadWorkspace();
  }, [loadWorkspace]);

  // Load selected config file text
  useEffect(() => {
    if (!selectedConfigPath) {
      setConfigContent('');
      return;
    }
    let cancelled = false;
    setLoadingConfig(true);
    api
      .readPluginConfigFile(instanceName, selectedConfigPath)
      .then((text) => {
        if (!cancelled) setConfigContent(text);
      })
      .catch((err) => {
        if (!cancelled) {
          onNotify('error', err instanceof Error ? err.message : String(err));
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingConfig(false);
      });
    return () => {
      cancelled = true;
    };
  }, [instanceName, selectedConfigPath, onNotify]);

  const permAutosave = useDebouncedAutosave<PermSavePayload>(
    async (payload) => {
      const updated =
        payload.kind === 'visual'
          ? await api.saveRocketPermissions(instanceName, payload.defaultGroup, payload.groups)
          : await api.saveRocketPermissionsRaw(instanceName, payload.raw);
      lastPermRawRef.current = updated.raw;
      setPermDoc(updated);
      onConfigModified();
    },
    instanceName,
    600,
  );

  const configAutosave = useDebouncedAutosave<ConfigSavePayload>(
    async (payload) => {
      await api.savePluginConfigFile(instanceName, payload.relPath, payload.content);
      onConfigModified();
    },
    `${instanceName}::${selectedConfigPath ?? ''}`,
    600,
  );

  const isOnline = serverStatus === 'Online';
  const fw = snapshot?.frameworks;

  const handleInstallRocket = async () => {
    setBusyFramework('rocket');
    try {
      const nextFw = await api.installRocket();
      setSnapshot((prev) => (prev ? { ...prev, frameworks: nextFw } : prev));
      onConfigModified();
      onNotify('success', 'Installed Rocket.Unturned into Modules/');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : String(err));
    } finally {
      setBusyFramework(null);
    }
  };

  const handleUninstallRocket = async () => {
    setBusyFramework('rocket');
    try {
      const nextFw = await api.uninstallRocket();
      setSnapshot((prev) => (prev ? { ...prev, frameworks: nextFw } : prev));
      onConfigModified();
      onNotify('success', 'Removed Rocket.Unturned from Modules/');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : String(err));
    } finally {
      setBusyFramework(null);
    }
  };

  const handleInstallOpenMod = async () => {
    setBusyFramework('openmod');
    try {
      const nextFw = await api.installOpenMod();
      setSnapshot((prev) => (prev ? { ...prev, frameworks: nextFw } : prev));
      onConfigModified();
      onNotify('success', 'Installed latest OpenMod.Unturned into Modules/');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : String(err));
    } finally {
      setBusyFramework(null);
    }
  };

  const handleUninstallOpenMod = async () => {
    setBusyFramework('openmod');
    try {
      const nextFw = await api.uninstallOpenMod();
      setSnapshot((prev) => (prev ? { ...prev, frameworks: nextFw } : prev));
      onConfigModified();
      onNotify('success', 'Removed OpenMod.Unturned from Modules/');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : String(err));
    } finally {
      setBusyFramework(null);
    }
  };

  const handleImportPlugins = async (framework: 'rocket' | 'openmod') => {
    const files = await api.pickPluginFiles(true);
    if (files.length === 0) return;
    setBusyAction(true);
    try {
      const nextSnap = await api.importPluginFiles(instanceName, framework, files);
      setSnapshot(nextSnap);
      onConfigModified();
      onNotify(
        'success',
        `Imported ${files.length} file(s) for ${framework === 'rocket' ? 'RocketMod' : 'OpenMod'}`,
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(false);
    }
  };

  const handleImportLibraries = async () => {
    const files = await api.pickPluginFiles(false);
    if (files.length === 0) return;
    setBusyAction(true);
    try {
      const nextSnap = await api.importLibraryFiles(instanceName, files);
      setSnapshot(nextSnap);
      onConfigModified();
      onNotify('success', `Imported ${files.length} library DLL(s)`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(false);
    }
  };

  const handleTogglePlugin = async (
    framework: string,
    fileName: string,
    enable: boolean,
  ) => {
    setBusyAction(true);
    try {
      const nextSnap = await api.togglePlugin(instanceName, framework, fileName, enable);
      setSnapshot(nextSnap);
      onConfigModified();
      onNotify('success', `${enable ? 'Enabled' : 'Disabled'} ${fileName}`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(false);
    }
  };

  const handleDeletePlugin = async (framework: string, fileName: string) => {
    setBusyAction(true);
    try {
      const nextSnap = await api.deletePlugin(instanceName, framework, fileName);
      setSnapshot(nextSnap);
      onConfigModified();
      onNotify('success', `Deleted ${fileName}`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(false);
    }
  };

  const handleDeleteLibrary = async (fileName: string) => {
    setBusyAction(true);
    try {
      const nextSnap = await api.deleteLibrary(instanceName, fileName);
      setSnapshot(nextSnap);
      onConfigModified();
      onNotify('success', `Deleted library ${fileName}`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(false);
    }
  };

  // Permissions helpers
  const activeGroup: RocketPermissionGroup | null = useMemo(() => {
    if (!permDoc || permDoc.groups.length === 0) return null;
    return permDoc.groups[selectedGroupIdx] ?? permDoc.groups[0];
  }, [permDoc, selectedGroupIdx]);

  const updatePermissionsVisual = (
    nextDefaultGroup: string,
    nextGroups: RocketPermissionGroup[],
  ) => {
    setPermDoc((prev) =>
      prev ? { ...prev, defaultGroup: nextDefaultGroup, groups: nextGroups } : prev,
    );
    permAutosave.scheduleSave({
      kind: 'visual',
      defaultGroup: nextDefaultGroup,
      groups: nextGroups,
    });
  };

  const updateActiveGroup = (patch: Partial<RocketPermissionGroup>) => {
    if (!permDoc || !activeGroup) return;
    const nextGroups = permDoc.groups.map((g, idx) =>
      idx === selectedGroupIdx ? { ...g, ...patch } : g,
    );
    updatePermissionsVisual(permDoc.defaultGroup, nextGroups);
  };

  const handleAddGroup = (e: React.FormEvent) => {
    e.preventDefault();
    const id = newGroupId.trim();
    if (!id || !permDoc) return;
    if (permDoc.groups.some((g) => g.id.toLowerCase() === id.toLowerCase())) {
      onNotify('error', `Group '${id}' already exists.`);
      return;
    }
    const created: RocketPermissionGroup = {
      id,
      displayName: id,
      prefix: `[${id}] `,
      suffix: '',
      color: 'white',
      parentGroup: permDoc.defaultGroup || 'default',
      priority: 50,
      members: [],
      permissions: [],
    };
    const nextGroups = [...permDoc.groups, created];
    setSelectedGroupIdx(nextGroups.length - 1);
    setNewGroupId('');
    updatePermissionsVisual(permDoc.defaultGroup, nextGroups);
  };

  const handleDeleteGroup = (idx: number) => {
    if (!permDoc || permDoc.groups.length <= 1) {
      onNotify('error', 'At least one permission group must remain.');
      return;
    }
    const nextGroups = permDoc.groups.filter((_, i) => i !== idx);
    setSelectedGroupIdx(Math.max(0, Math.min(idx, nextGroups.length - 1)));
    updatePermissionsVisual(permDoc.defaultGroup, nextGroups);
  };

  const handleAddMember = (e: React.FormEvent) => {
    e.preventDefault();
    const steamId = newMemberId.trim();
    if (!steamId || !activeGroup) return;
    if (activeGroup.members.includes(steamId)) {
      onNotify('error', 'Steam64 ID is already in this group.');
      return;
    }
    setNewMemberId('');
    updateActiveGroup({ members: [...activeGroup.members, steamId] });
  };

  const handleAddPermission = (e: React.FormEvent) => {
    e.preventDefault();
    const node = newPermNode.trim();
    if (!node || !activeGroup) return;
    const cooldown = Math.max(0, Number(newPermCooldown) || 0);
    setNewPermNode('');
    setNewPermCooldown('0');
    updateActiveGroup({
      permissions: [...activeGroup.permissions, { node, cooldown }],
    });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden">
      {/* Framework Status Cards */}
      <section className="shrink-0 rounded-xl border border-slate-800/90 bg-[#111827] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Puzzle className="h-4 w-4 text-cyan-400" />
            <h3 className="text-sm font-semibold text-slate-100">
              Server-Side Plugin Frameworks (No Client Downloads Required)
            </h3>
          </div>
          <span className="text-[11px] text-slate-400">
            <code>Modules/</code> is shared at U3DS root; plugins &amp; configs are isolated per{' '}
            <code className="text-cyan-300">Servers/{instanceName}/</code>
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {/* RocketMod (LDM) */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#0d121c] px-4 py-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                {fw?.rocketInstalled ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                ) : (
                  <XCircle className="h-4 w-4 shrink-0 text-slate-500" />
                )}
                <span className="text-xs font-semibold text-slate-100">
                  RocketMod (LDM)
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    fw?.rocketInstalled
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {fw?.rocketInstalled ? 'Installed' : 'Not Installed'}
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Bundled in <code>Extras/Rocket.Unturned/</code>; XML configs &amp;{' '}
                <code>.dll</code> plugins.
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {fw?.rocketInstalled && isOnline && (
                <button
                  type="button"
                  onClick={() => void onSendCommand('p reload', 'Sent RocketMod reload')}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
                >
                  <RotateCw className="h-3.5 w-3.5 text-cyan-400" />
                  Reload
                </button>
              )}
              {fw?.rocketInstalled ? (
                <button
                  type="button"
                  disabled={busyFramework !== null}
                  onClick={() => void handleUninstallRocket()}
                  className="rounded-md border border-rose-500/35 bg-rose-500/10 px-2.5 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/20 disabled:opacity-40"
                >
                  {busyFramework === 'rocket' ? 'Removing...' : 'Uninstall'}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={busyFramework !== null || !fw?.rocketAvailableInExtras}
                  onClick={() => void handleInstallRocket()}
                  className="inline-flex items-center gap-1.5 rounded-md bg-cyan-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-40"
                >
                  <Download className="h-3.5 w-3.5" />
                  {busyFramework === 'rocket' ? 'Installing...' : 'Install from Extras'}
                </button>
              )}
            </div>
          </div>

          {/* OpenMod */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#0d121c] px-4 py-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                {fw?.openmodInstalled ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                ) : (
                  <XCircle className="h-4 w-4 shrink-0 text-slate-500" />
                )}
                <span className="text-xs font-semibold text-slate-100">OpenMod</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    fw?.openmodInstalled
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {fw?.openmodInstalled ? 'Installed' : 'Not Installed'}
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Modern .NET + YAML framework; works standalone or alongside RocketMod.
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {fw?.openmodInstalled && isOnline && (
                <button
                  type="button"
                  onClick={() => void onSendCommand('openmod reload', 'Sent OpenMod reload')}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
                >
                  <RotateCw className="h-3.5 w-3.5 text-violet-400" />
                  Reload
                </button>
              )}
              {fw?.openmodInstalled ? (
                <button
                  type="button"
                  disabled={busyFramework !== null}
                  onClick={() => void handleUninstallOpenMod()}
                  className="rounded-md border border-rose-500/35 bg-rose-500/10 px-2.5 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/20 disabled:opacity-40"
                >
                  {busyFramework === 'openmod' ? 'Removing...' : 'Uninstall'}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={busyFramework !== null}
                  onClick={() => void handleInstallOpenMod()}
                  className="inline-flex items-center gap-1.5 rounded-md bg-violet-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-400 disabled:opacity-40"
                >
                  <Download className="h-3.5 w-3.5" />
                  {busyFramework === 'openmod' ? 'Downloading...' : 'Install Latest'}
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Main Sub-Tab Panel */}
      <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-slate-800/90 bg-[#111827]">
        {/* Sub-Tab Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-[#0d121c] px-5 py-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSubTab('plugins')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                subTab === 'plugins'
                  ? 'bg-cyan-500/20 text-cyan-300 ring-1 ring-cyan-500/40'
                  : 'text-slate-300 hover:bg-slate-800/70'
              }`}
            >
              <Package className="h-3.5 w-3.5" />
              Plugins &amp; Libraries ({(snapshot?.plugins.length ?? 0) + (snapshot?.libraries.length ?? 0)})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('permissions')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                subTab === 'permissions'
                  ? 'bg-cyan-500/20 text-cyan-300 ring-1 ring-cyan-500/40'
                  : 'text-slate-300 hover:bg-slate-800/70'
              }`}
            >
              <Shield className="h-3.5 w-3.5" />
              Rocket Permissions
            </button>
            <button
              type="button"
              onClick={() => setSubTab('configs')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                subTab === 'configs'
                  ? 'bg-cyan-500/20 text-cyan-300 ring-1 ring-cyan-500/40'
                  : 'text-slate-300 hover:bg-slate-800/70'
              }`}
            >
              <FileCode className="h-3.5 w-3.5" />
              Plugin Configs ({snapshot?.configFiles.length ?? 0})
            </button>
          </div>

          <div className="flex items-center gap-2">
            {subTab === 'permissions' && (
              <AutosaveStatusPill
                status={permAutosave.status}
                lastSavedAt={permAutosave.lastSavedAt}
                errorMessage={permAutosave.errorMessage}
              />
            )}
            {subTab === 'configs' && (
              <AutosaveStatusPill
                status={configAutosave.status}
                lastSavedAt={configAutosave.lastSavedAt}
                errorMessage={configAutosave.errorMessage}
              />
            )}
            <button
              type="button"
              onClick={() => void loadWorkspace()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
          </div>
        </div>

        {/* Sub-Tab Body */}
        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          {subTab === 'plugins' ? (
            <div className="mx-auto max-w-5xl space-y-5">
              {/* Import & OpenMod NuGet Actions */}
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 bg-[#0d121c] p-3.5 lg:col-span-6">
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void handleImportPlugins('rocket')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-40"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Import Rocket .dll/.zip
                  </button>
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void handleImportPlugins('openmod')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-violet-500 px-3 py-2 text-xs font-semibold text-white hover:bg-violet-400 disabled:opacity-40"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Import OpenMod .dll/.zip
                  </button>
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void handleImportLibraries()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-40"
                  >
                    <FolderPlus className="h-3.5 w-3.5" />
                    Import Library .dll
                  </button>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!nugetPkg.trim() || !isOnline) return;
                    const pkg = nugetPkg.trim();
                    setNugetPkg('');
                    void onSendCommand(
                      `openmod install ${pkg}`,
                      `Sent OpenMod install for ${pkg}`,
                    );
                  }}
                  className="flex items-center gap-2 rounded-xl border border-slate-800 bg-[#0d121c] p-3.5 lg:col-span-6"
                >
                  <Terminal className="h-4 w-4 shrink-0 text-violet-400" />
                  <input
                    type="text"
                    value={nugetPkg}
                    onChange={(e) => setNugetPkg(e.target.value)}
                    placeholder="OpenMod NuGet Package (e.g. RestoreMonarchy.Economy)"
                    className="min-w-0 flex-1 rounded-lg border border-slate-700/80 bg-slate-950 px-3 py-1.5 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-violet-500 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!isOnline || !nugetPkg.trim()}
                    title={isOnline ? 'Run openmod install via stdin' : 'Start server to use OpenMod CLI'}
                    className="shrink-0 rounded-lg bg-violet-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-400 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Install NuGet
                  </button>
                </form>
              </div>

              {/* Installed Plugins Table */}
              <div className="rounded-xl border border-slate-800 bg-slate-950/50">
                <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2.5">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                    Installed Plugins ({snapshot?.plugins.length ?? 0})
                  </span>
                </div>

                {!snapshot || snapshot.plugins.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-500">
                    No plugins installed for <code>{instanceName}</code> yet. Import a{' '}
                    <code>.dll</code> or <code>.zip</code> plugin package above.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-800/80">
                    {snapshot.plugins.map((pl) => (
                      <div
                        key={`${pl.framework}:${pl.fileName}`}
                        className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-slate-900/50"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span
                            className={`rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase ${
                              pl.framework === 'rocket'
                                ? 'bg-cyan-500/20 text-cyan-300'
                                : 'bg-violet-500/20 text-violet-300'
                            }`}
                          >
                            {pl.framework}
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span
                                className={`truncate text-sm font-semibold ${
                                  pl.enabled ? 'text-slate-100' : 'text-slate-500 line-through'
                                }`}
                              >
                                {pl.name}
                              </span>
                              {!pl.enabled && (
                                <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                                  Disabled
                                </span>
                              )}
                            </div>
                            <div className="truncate font-mono text-[11px] text-slate-400">
                              {pl.fileName} • {formatBytes(pl.sizeBytes)}
                            </div>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          {isOnline && pl.enabled && (
                            <button
                              type="button"
                              onClick={() =>
                                void onSendCommand(
                                  pl.framework === 'rocket'
                                    ? `rocket reload ${pl.name}`
                                    : 'openmod reload',
                                  `Reloaded ${pl.name}`,
                                )
                              }
                              className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-slate-800"
                            >
                              <RotateCw className="h-3.5 w-3.5 text-cyan-400" />
                              Reload
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() =>
                              void handleTogglePlugin(pl.framework, pl.fileName, !pl.enabled)
                            }
                            className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs font-medium transition ${
                              pl.enabled
                                ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                                : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
                            }`}
                          >
                            <Power className="h-3.5 w-3.5" />
                            {pl.enabled ? 'Enabled' : 'Disabled'}
                          </button>
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => void handleDeletePlugin(pl.framework, pl.fileName)}
                            className="rounded-md border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20"
                            title="Delete Plugin"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Rocket Libraries */}
              <div className="rounded-xl border border-slate-800 bg-slate-950/50">
                <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2.5">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                    Rocket/Libraries/ Dependencies ({snapshot?.libraries.length ?? 0})
                  </span>
                </div>
                {!snapshot || snapshot.libraries.length === 0 ? (
                  <div className="p-5 text-center text-xs text-slate-500">
                    No shared dependency DLLs in <code>Rocket/Libraries/</code>.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-800/80">
                    {snapshot.libraries.map((lib) => (
                      <div
                        key={lib.fileName}
                        className="flex items-center justify-between gap-3 px-4 py-2.5"
                      >
                        <div className="font-mono text-xs text-slate-200">
                          {lib.fileName}{' '}
                          <span className="text-slate-500">({formatBytes(lib.sizeBytes)})</span>
                        </div>
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => void handleDeleteLibrary(lib.fileName)}
                          className="rounded-md border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20"
                          title="Delete Library"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : subTab === 'permissions' ? (
            <div className="mx-auto flex h-full max-w-6xl flex-col gap-4">
              {/* View Switcher + DefaultGroup */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-slate-300">Default Group:</span>
                  <select
                    value={permDoc?.defaultGroup ?? 'default'}
                    onChange={(e) => {
                      if (!permDoc) return;
                      updatePermissionsVisual(e.target.value, permDoc.groups);
                    }}
                    className="rounded-lg border border-slate-700/80 bg-slate-950 px-3 py-1.5 text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
                  >
                    {(permDoc?.groups ?? []).map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.id} ({g.displayName || g.id})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex rounded-lg border border-slate-700/80 bg-slate-900 p-0.5">
                  <button
                    type="button"
                    onClick={() => setPermViewMode('visual')}
                    className={`rounded-md px-3 py-1 text-xs font-medium transition ${
                      permViewMode === 'visual'
                        ? 'bg-cyan-500 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Visual Editor
                  </button>
                  <button
                    type="button"
                    onClick={() => setPermViewMode('raw')}
                    className={`inline-flex items-center gap-1 rounded-md px-3 py-1 text-xs font-medium transition ${
                      permViewMode === 'raw'
                        ? 'bg-cyan-500 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <Code2 className="h-3.5 w-3.5" />
                    Raw XML
                  </button>
                </div>
              </div>

              {permViewMode === 'raw' ? (
                <textarea
                  value={permDoc?.raw ?? ''}
                  onChange={(e) => {
                    const nextRaw = e.target.value;
                    setPermDoc((prev) => (prev ? { ...prev, raw: nextRaw } : prev));
                    permAutosave.scheduleSave({ kind: 'raw', raw: nextRaw });
                  }}
                  spellCheck={false}
                  className="min-h-[380px] w-full flex-1 rounded-xl border border-slate-800 bg-slate-950 p-4 font-mono text-xs leading-6 text-slate-100 focus:border-cyan-500 focus:outline-none"
                />
              ) : (
                <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-12">
                  {/* Groups Sidebar */}
                  <div className="flex flex-col gap-2.5 rounded-xl border border-slate-800 bg-[#0d121c] p-3 lg:col-span-4">
                    <form onSubmit={handleAddGroup} className="flex gap-1.5">
                      <input
                        type="text"
                        value={newGroupId}
                        onChange={(e) => setNewGroupId(e.target.value)}
                        placeholder="New group ID (e.g. mod)"
                        className="min-w-0 flex-1 rounded-lg border border-slate-700/80 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={!newGroupId.trim()}
                        className="inline-flex items-center gap-1 rounded-lg bg-cyan-500 px-2.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-40"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add
                      </button>
                    </form>

                    <div className="flex-1 space-y-1.5 overflow-y-auto">
                      {(permDoc?.groups ?? []).map((g, idx) => {
                        const selected = idx === selectedGroupIdx;
                        return (
                          <div
                            key={`${g.id}-${idx}`}
                            onClick={() => setSelectedGroupIdx(idx)}
                            className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 transition ${
                              selected
                                ? 'border-cyan-500/50 bg-cyan-500/15'
                                : 'border-slate-800 bg-slate-900/60 hover:border-slate-700'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span
                                  className="h-2.5 w-2.5 shrink-0 rounded-full border border-white/20"
                                  style={{ backgroundColor: g.color || 'white' }}
                                />
                                <span className="truncate text-xs font-semibold text-slate-100">
                                  {g.displayName || g.id}
                                </span>
                                <code className="text-[10px] text-cyan-300">{g.id}</code>
                              </div>
                              <div className="mt-0.5 text-[10px] text-slate-400">
                                {g.members.length} members • {g.permissions.length} perms •
                                priority {g.priority}
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteGroup(idx);
                              }}
                              className="rounded p-1 text-slate-400 hover:bg-rose-500/20 hover:text-rose-300"
                              title="Delete Group"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Selected Group Editor */}
                  {activeGroup && (
                    <div className="space-y-4 overflow-y-auto rounded-xl border border-slate-800 bg-[#0d121c] p-4 lg:col-span-8">
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div>
                          <label className="mb-1 block text-[11px] text-slate-400">
                            Display Name
                          </label>
                          <input
                            type="text"
                            value={activeGroup.displayName}
                            onChange={(e) => updateActiveGroup({ displayName: e.target.value })}
                            className="w-full rounded-lg border border-slate-700/80 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] text-slate-400">Prefix</label>
                          <input
                            type="text"
                            value={activeGroup.prefix}
                            onChange={(e) => updateActiveGroup({ prefix: e.target.value })}
                            placeholder="[VIP] "
                            className="w-full rounded-lg border border-slate-700/80 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] text-slate-400">Suffix</label>
                          <input
                            type="text"
                            value={activeGroup.suffix}
                            onChange={(e) => updateActiveGroup({ suffix: e.target.value })}
                            className="w-full rounded-lg border border-slate-700/80 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] text-slate-400">
                            Color (Name or Hex)
                          </label>
                          <input
                            type="text"
                            value={activeGroup.color}
                            onChange={(e) => updateActiveGroup({ color: e.target.value })}
                            placeholder="white or #FF9900"
                            className="w-full rounded-lg border border-slate-700/80 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] text-slate-400">
                            Parent Group
                          </label>
                          <input
                            type="text"
                            value={activeGroup.parentGroup}
                            onChange={(e) => updateActiveGroup({ parentGroup: e.target.value })}
                            placeholder="default"
                            className="w-full rounded-lg border border-slate-700/80 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] text-slate-400">Priority</label>
                          <input
                            type="number"
                            min={0}
                            value={activeGroup.priority}
                            onChange={(e) =>
                              updateActiveGroup({
                                priority: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="w-full rounded-lg border border-slate-700/80 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
                          />
                        </div>
                      </div>

                      {/* Members + Permissions */}
                      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                        {/* Members */}
                        <div className="space-y-2 rounded-lg border border-slate-800 bg-slate-950/60 p-3">
                          <div className="flex items-center justify-between text-xs font-semibold text-slate-200">
                            <span>Members (Steam64 IDs)</span>
                            <span className="font-mono text-[11px] text-cyan-300">
                              {activeGroup.members.length}
                            </span>
                          </div>
                          <form onSubmit={handleAddMember} className="flex gap-1.5">
                            <input
                              type="text"
                              value={newMemberId}
                              onChange={(e) => setNewMemberId(e.target.value)}
                              placeholder="76561198..."
                              className="min-w-0 flex-1 rounded-md border border-slate-700/80 bg-slate-950 px-2.5 py-1 font-mono text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
                            />
                            <button
                              type="submit"
                              disabled={!newMemberId.trim()}
                              className="rounded-md bg-cyan-500 px-2.5 py-1 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-40"
                            >
                              Add
                            </button>
                          </form>
                          <div className="max-h-40 space-y-1 overflow-y-auto">
                            {activeGroup.members.map((m) => (
                              <div
                                key={m}
                                className="flex items-center justify-between rounded border border-slate-800 bg-slate-900 px-2.5 py-1 font-mono text-xs text-slate-200"
                              >
                                <span className="truncate">{m}</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateActiveGroup({
                                      members: activeGroup.members.filter((x) => x !== m),
                                    })
                                  }
                                  className="text-slate-400 hover:text-rose-300"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>

                        {/* Permissions */}
                        <div className="space-y-2 rounded-lg border border-slate-800 bg-slate-950/60 p-3">
                          <div className="flex items-center justify-between text-xs font-semibold text-slate-200">
                            <span className="flex items-center gap-1">
                              <KeyRound className="h-3.5 w-3.5 text-cyan-400" />
                              Permissions
                            </span>
                            <span className="font-mono text-[11px] text-cyan-300">
                              {activeGroup.permissions.length}
                            </span>
                          </div>
                          <form onSubmit={handleAddPermission} className="flex gap-1.5">
                            <input
                              type="text"
                              value={newPermNode}
                              onChange={(e) => setNewPermNode(e.target.value)}
                              placeholder="node (e.g. kit.vip)"
                              className="min-w-0 flex-1 rounded-md border border-slate-700/80 bg-slate-950 px-2.5 py-1 font-mono text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
                            />
                            <input
                              type="number"
                              min={0}
                              value={newPermCooldown}
                              onChange={(e) => setNewPermCooldown(e.target.value)}
                              title="Cooldown (seconds)"
                              className="w-16 rounded-md border border-slate-700/80 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100"
                            />
                            <button
                              type="submit"
                              disabled={!newPermNode.trim()}
                              className="rounded-md bg-cyan-500 px-2.5 py-1 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-40"
                            >
                              Add
                            </button>
                          </form>
                          <div className="max-h-40 space-y-1 overflow-y-auto">
                            {activeGroup.permissions.map((perm, pIdx) => (
                              <div
                                key={`${perm.node}-${pIdx}`}
                                className="flex items-center justify-between gap-2 rounded border border-slate-800 bg-slate-900 px-2.5 py-1 font-mono text-xs text-slate-200"
                              >
                                <span className="truncate">{perm.node}</span>
                                <div className="flex shrink-0 items-center gap-2">
                                  <span className="text-[10px] text-slate-400">
                                    {perm.cooldown}s
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateActiveGroup({
                                        permissions: activeGroup.permissions.filter(
                                          (_, i) => i !== pIdx,
                                        ),
                                      })
                                    }
                                    className="text-slate-400 hover:text-rose-300"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="mx-auto grid h-full max-w-6xl grid-cols-1 gap-4 lg:grid-cols-12">
              <div className="flex flex-col rounded-xl border border-slate-800 bg-[#0d121c] p-3 lg:col-span-4">
                <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Plugin Config Files
                </div>
                {!snapshot || snapshot.configFiles.length === 0 ? (
                  <div className="p-4 text-center text-xs text-slate-500">
                    No XML/YAML plugin configs generated yet. Start the server once with plugins
                    installed to generate default configs.
                  </div>
                ) : (
                  <div className="flex-1 space-y-1 overflow-y-auto">
                    {snapshot.configFiles.map((f) => {
                      const active = f.id === selectedConfigPath;
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setSelectedConfigPath(f.id)}
                          className={`flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left transition ${
                            active
                              ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-100'
                              : 'border-transparent text-slate-300 hover:bg-slate-900'
                          }`}
                        >
                          <span className="truncate font-mono text-xs">{f.label}</span>
                          <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] uppercase text-slate-400">
                            {f.format}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex flex-col lg:col-span-8">
                {selectedConfigPath ? (
                  <textarea
                    value={loadingConfig ? 'Loading...' : configContent}
                    disabled={loadingConfig}
                    onChange={(e) => {
                      const next = e.target.value;
                      setConfigContent(next);
                      configAutosave.scheduleSave({
                        relPath: selectedConfigPath,
                        content: next,
                      });
                    }}
                    spellCheck={false}
                    className="min-h-[400px] w-full flex-1 rounded-xl border border-slate-800 bg-slate-950 p-4 font-mono text-xs leading-6 text-slate-100 focus:border-cyan-500 focus:outline-none disabled:opacity-50"
                  />
                ) : (
                  <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-slate-800 bg-slate-950/40 p-8 text-xs text-slate-500">
                    Select a plugin config file from the left to edit with debounced autosave.
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
