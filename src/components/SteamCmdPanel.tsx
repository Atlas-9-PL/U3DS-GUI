import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FolderOpen,
  RefreshCw,
  Save,
  Search,
  Terminal,
  XCircle,
} from 'lucide-react';
import { api } from '../lib/tauriApi';
import type { AppSettings, SteamCmdEvent, SteamCmdStatus } from '../types/u3ds';

interface SteamCmdPanelProps {
  settings: AppSettings;
  steamStatus: SteamCmdStatus | null;
  steamLogs: SteamCmdEvent[];
  onSettingsUpdated: (next: AppSettings) => void;
  onRefreshStatus: () => Promise<void>;
  onNotify: (kind: 'success' | 'error', msg: string) => void;
}

export function SteamCmdPanel({
  settings,
  steamStatus,
  steamLogs,
  onSettingsUpdated,
  onRefreshStatus,
  onNotify,
}: SteamCmdPanelProps) {
  const [u3dsRoot, setU3dsRoot] = useState(settings.u3dsRoot);
  const [steamcmdPath, setSteamcmdPath] = useState(settings.steamcmdPath ?? '');
  const [mockMode, setMockMode] = useState(settings.mockMode);
  const [mockScriptPath, setMockScriptPath] = useState(settings.mockScriptPath ?? '');
  const [validateFiles, setValidateFiles] = useState(true);
  const [busy, setBusy] = useState<'save' | 'detect' | 'download' | 'update' | null>(null);

  useEffect(() => {
    setU3dsRoot(settings.u3dsRoot);
    setSteamcmdPath(settings.steamcmdPath ?? '');
    setMockMode(settings.mockMode);
    setMockScriptPath(settings.mockScriptPath ?? '');
  }, [settings]);

  const hasUnsavedChanges =
    u3dsRoot.trim() !== settings.u3dsRoot ||
    (steamcmdPath.trim() || null) !== settings.steamcmdPath ||
    mockMode !== settings.mockMode ||
    (mockScriptPath.trim() || null) !== settings.mockScriptPath;

  const latestProgress = [...steamLogs]
    .reverse()
    .find((ev) => ev.progress !== null && ev.progress !== undefined)?.progress;

  const saveSettingsValues = async (nextRoot: string, successMsg = 'Settings saved') => {
    setBusy('save');
    try {
      const updated = await api.updateSettings({
        ...settings,
        u3dsRoot: nextRoot.trim(),
        steamcmdPath: steamcmdPath.trim() || null,
        mockMode,
        mockScriptPath: mockScriptPath.trim() || null,
      });
      setU3dsRoot(updated.u3dsRoot);
      onSettingsUpdated(updated);
      await onRefreshStatus();
      onNotify('success', successMsg);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  const handlePickRoot = async () => {
    const dir = await api.pickDirectory(u3dsRoot);
    if (dir) {
      setU3dsRoot(dir);
      await saveSettingsValues(dir, `Saved U3DS folder: ${dir}`);
    }
  };

  const handleAutoDetect = async () => {
    setBusy('detect');
    try {
      const updated = await api.autoDetectU3ds();
      setU3dsRoot(updated.u3dsRoot);
      onSettingsUpdated(updated);
      await onRefreshStatus();
      onNotify('success', `Detected Steam U3DS at ${updated.u3dsRoot}`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  const handleSaveSettings = async () => {
    await saveSettingsValues(u3dsRoot);
  };

  const handleDownloadSteamCmd = async () => {
    setBusy('download');
    try {
      const downloadedPath = await api.downloadSteamCmd();
      setSteamcmdPath(downloadedPath);
      const updated = await api.getSettings();
      onSettingsUpdated(updated);
      await onRefreshStatus();
      onNotify('success', 'SteamCMD downloaded successfully');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  const handleRunUpdate = async () => {
    setBusy('update');
    try {
      await api.runSteamCmdUpdate(validateFiles);
      await onRefreshStatus();
      onNotify('success', 'U3DS AppID 1110390 install/update complete');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  const isRunning = Boolean(steamStatus?.running || busy === 'download' || busy === 'update');

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto">
      {/* Path & Mock Settings */}
      <section className="rounded-xl border border-slate-800/90 bg-[#111827] p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">
              U3DS Installation Paths & Runtime Mode
            </h3>
            <p className="text-xs text-slate-400">
              Configure where Unturned Dedicated Server (1110390) and server profiles live.
            </p>
          </div>
          <button
            type="button"
            onClick={handleSaveSettings}
            disabled={busy !== null}
            className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${
              hasUnsavedChanges
                ? 'bg-amber-400 text-slate-950 ring-2 ring-amber-400/30 hover:bg-amber-300'
                : 'bg-cyan-500 text-slate-950 hover:bg-cyan-400'
            }`}
          >
            <Save className="h-3.5 w-3.5" />
            {hasUnsavedChanges ? 'Save Settings*' : 'Save Settings'}
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              U3DS Root Directory
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={u3dsRoot}
                onChange={(e) => setU3dsRoot(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleSaveSettings();
                  }
                }}
                className="min-w-0 flex-1 rounded-lg border border-slate-700/80 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={handlePickRoot}
                disabled={busy !== null}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-50"
              >
                <FolderOpen className="h-3.5 w-3.5" />
                Browse
              </button>
              <button
                type="button"
                onClick={handleAutoDetect}
                disabled={busy !== null}
                title="Scan Steam libraries for AppID 1110390 (U3DS)"
                className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-3 py-2 text-xs font-medium text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50"
              >
                <Search className="h-3.5 w-3.5" />
                {busy === 'detect' ? 'Scanning...' : 'Auto-Detect Steam'}
              </button>
            </div>
            <p className="mt-1.5 text-[11px] text-slate-400">
              Select the folder containing <code>Unturned.exe</code> (Windows folder picker only
              displays subfolders).
            </p>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              SteamCMD Binary Path (Optional override)
            </label>
            <input
              type="text"
              value={steamcmdPath}
              onChange={(e) => setSteamcmdPath(e.target.value)}
              placeholder="Auto-detected from <U3DS_Root>/steamcmd or PATH"
              className="w-full rounded-lg border border-slate-700/80 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
            />
          </div>
        </div>

        {/* Mock Mode Card */}
        <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-amber-200">
                Mock U3DS Test Mode (Development / Verification)
              </div>
              <p className="mt-0.5 text-xs text-slate-400">
                Spawns <code className="text-amber-300">mock_u3ds.mjs</code> instead of{' '}
                <code>Unturned.exe</code> / <code>Unturned_Headless.x86_64</code> to verify Server
                Code regex parsing and stdin/stdout commands without downloading Steam files.
              </p>
            </div>
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-amber-500/40 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-amber-200">
              <input
                type="checkbox"
                checked={mockMode}
                onChange={(e) => setMockMode(e.target.checked)}
                className="h-4 w-4 accent-amber-400"
              />
              Enable Mock Mode
            </label>
          </div>
          {mockMode && (
            <div className="mt-3">
              <label className="mb-1 block text-[11px] font-medium text-slate-400">
                Mock CLI Script Path
              </label>
              <input
                type="text"
                value={mockScriptPath}
                onChange={(e) => setMockScriptPath(e.target.value)}
                placeholder="Path to mock-u3ds/mock_u3ds.mjs"
                className="w-full rounded-lg border border-slate-700/80 bg-slate-950 px-3 py-1.5 font-mono text-xs text-slate-200 focus:border-amber-400 focus:outline-none"
              />
            </div>
          )}
        </div>
      </section>

      {/* SteamCMD Installer & AppID 1110390 Updater */}
      <section className="flex min-h-0 flex-1 flex-col rounded-xl border border-slate-800/90 bg-[#111827] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">
              SteamCMD & U3DS Installer (AppID 1110390)
            </h3>
            <p className="text-xs text-slate-400">
              Executes{' '}
              <code className="text-cyan-300">
                steamcmd +login anonymous +app_update 1110390 {validateFiles ? 'validate ' : ''}
                +quit
              </code>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={validateFiles}
                onChange={(e) => setValidateFiles(e.target.checked)}
                className="h-3.5 w-3.5 accent-cyan-500"
              />
              Validate
            </label>

            <button
              type="button"
              onClick={handleDownloadSteamCmd}
              disabled={isRunning}
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3.5 py-1.5 text-xs font-semibold text-sky-200 transition hover:bg-sky-500/25 disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" />
              Auto-Download SteamCMD
            </button>

            <button
              type="button"
              onClick={handleRunUpdate}
              disabled={isRunning}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-40"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${busy === 'update' ? 'animate-spin' : ''}`} />
              Install / Update U3DS
            </button>

            {isRunning && (
              <button
                type="button"
                onClick={() => api.cancelSteamCmd()}
                className="inline-flex items-center gap-1 rounded-lg bg-rose-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-400"
              >
                <XCircle className="h-3.5 w-3.5" />
                Cancel
              </button>
            )}
          </div>
        </div>

        {/* Status Pills */}
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex items-center gap-3 rounded-lg border border-slate-800 bg-slate-950/60 p-3">
            {steamStatus?.installed ? (
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
            ) : (
              <XCircle className="h-5 w-5 shrink-0 text-slate-500" />
            )}
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-200">
                SteamCMD: {steamStatus?.installed ? 'Detected' : 'Not Installed'}
              </div>
              <div className="truncate font-mono text-[11px] text-slate-400">
                {steamStatus?.path || 'Click Auto-Download SteamCMD above'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-lg border border-slate-800 bg-slate-950/60 p-3">
            {steamStatus?.u3dsInstalled ? (
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
            ) : (
              <XCircle className="h-5 w-5 shrink-0 text-amber-400" />
            )}
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-200">
                U3DS Binary: {steamStatus?.u3dsInstalled ? 'Installed' : 'Not Found'}
              </div>
              <div className="truncate font-mono text-[11px] text-slate-400">
                {steamStatus?.serverExecutable || 'Install via SteamCMD or enable Mock Mode'}
              </div>
            </div>
          </div>
        </div>

        {/* Progress Bar */}
        {latestProgress !== undefined && latestProgress !== null && (
          <div className="mt-4">
            <div className="mb-1 flex justify-between text-xs text-slate-300">
              <span>Progress</span>
              <span className="font-mono">{latestProgress.toFixed(1)}%</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full bg-cyan-400 transition-all duration-200"
                style={{ width: `${Math.min(100, Math.max(0, latestProgress))}%` }}
              />
            </div>
          </div>
        )}

        {/* SteamCMD Output Log */}
        <div className="mt-4 flex min-h-[180px] flex-1 flex-col overflow-hidden rounded-lg border border-slate-800 bg-[#0b101b]">
          <div className="flex items-center gap-2 border-b border-slate-800 bg-slate-900/80 px-3 py-2">
            <Terminal className="h-3.5 w-3.5 text-sky-400" />
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
              SteamCMD Output
            </span>
          </div>
          <div className="flex-1 overflow-y-auto p-3 font-mono text-xs leading-5 text-slate-300">
            {steamLogs.length === 0 ? (
              <span className="text-slate-500">
                SteamCMD installation output will stream here in real time.
              </span>
            ) : (
              steamLogs.map((ev, i) => (
                <div
                  key={i}
                  className={
                    ev.success === false
                      ? 'text-rose-400'
                      : ev.success === true
                        ? 'text-emerald-300'
                        : 'text-slate-300'
                  }
                >
                  {ev.line}
                </div>
              ))
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
