import { useState } from 'react';
import {
  Check,
  Copy,
  Globe,
  Play,
  RotateCw,
  Save,
  ShieldCheck,
  Square,
} from 'lucide-react';
import type { ServerInstanceInfo, ServerStatus } from '../types/u3ds';

interface HeaderBarProps {
  instance: ServerInstanceInfo | null;
  busyAction: string | null;
  onStart: () => void;
  onStop: () => void;
  onRestart: () => void;
  onSave: () => void;
}

const STATUS_STYLE: Record<ServerStatus, { badge: string; dot: string }> = {
  Offline: {
    badge: 'border-slate-700 bg-slate-800/80 text-slate-300',
    dot: 'bg-slate-400',
  },
  Starting: {
    badge: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
    dot: 'bg-amber-400 animate-pulse',
  },
  Online: {
    badge: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
    dot: 'bg-emerald-400',
  },
  Stopping: {
    badge: 'border-orange-500/40 bg-orange-500/15 text-orange-300',
    dot: 'bg-orange-400 animate-pulse',
  },
};

export function HeaderBar({
  instance,
  busyAction,
  onStart,
  onStop,
  onRestart,
  onSave,
}: HeaderBarProps) {
  const [copiedKey, setCopiedKey] = useState<'code' | 'ip' | null>(null);

  const copyText = async (val: string, kind: 'code' | 'ip') => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedKey(kind);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Clipboard API fallback ignored if denied
    }
  };

  if (!instance) {
    return (
      <header className="flex h-16 shrink-0 items-center justify-between border-b border-slate-800/80 bg-[#0f1522] px-6">
        <div className="text-sm text-slate-400">
          Select or create a server instance to manage U3DS.
        </div>
      </header>
    );
  }

  const st = STATUS_STYLE[instance.status];
  const isOffline = instance.status === 'Offline';
  const isOnline = instance.status === 'Online';
  const isStopping = instance.status === 'Stopping';

  return (
    <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 bg-[#0f1522] px-6 py-3.5">
      {/* Left: Instance title + Live Status Badge */}
      <div className="flex min-w-0 items-center gap-3.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <h2 className="truncate text-lg font-semibold tracking-tight text-slate-100">
              {instance.displayName || instance.name}
            </h2>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${st.badge}`}
            >
              <span className={`h-2 w-2 rounded-full ${st.dot}`} />
              {instance.status}
            </span>
          </div>
          <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-400">
            <span className="font-mono text-slate-300">{instance.name}</span>
            <span>•</span>
            <span>Map: {instance.map || 'PEI'}</span>
            <span>•</span>
            <span>Slots: {instance.maxplayers ?? 24}</span>
          </div>
        </div>
      </div>

      {/* Center: Prominent Server Code & Fake IP Badges */}
      <div className="flex flex-wrap items-center gap-2.5">
        {instance.serverCode ? (
          <div className="flex items-center gap-2 rounded-lg border border-cyan-500/35 bg-cyan-950/35 px-3 py-1.5">
            <ShieldCheck className="h-4 w-4 text-cyan-400" />
            <div className="leading-tight">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-cyan-300/80">
                Steam Server Code
              </div>
              <div className="font-mono text-sm font-semibold tracking-wide text-cyan-100">
                {instance.serverCode}
              </div>
            </div>
            <button
              type="button"
              onClick={() => copyText(instance.serverCode!, 'code')}
              className="ml-1 inline-flex items-center gap-1.5 rounded-md bg-cyan-500 px-2.5 py-1 text-xs font-semibold text-slate-950 transition hover:bg-cyan-400"
            >
              {copiedKey === 'code' ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Copy Server Code
                </>
              )}
            </button>
          </div>
        ) : (
          <div className="hidden items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-1.5 text-xs text-slate-400 xl:flex">
            <ShieldCheck className="h-4 w-4 text-slate-500" />
            <span>
              {isOffline
                ? 'Start server to generate Steam Server Code'
                : 'Waiting for Steam relay code...'}
            </span>
          </div>
        )}

        {instance.fakeIp && (
          <div className="flex items-center gap-2 rounded-lg border border-violet-500/35 bg-violet-950/35 px-3 py-1.5">
            <Globe className="h-4 w-4 text-violet-400" />
            <div className="leading-tight">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-violet-300/80">
                SDR Fake IP
              </div>
              <div className="font-mono text-xs font-semibold text-violet-100">
                {instance.fakeIp}
              </div>
            </div>
            <button
              type="button"
              onClick={() => copyText(instance.fakeIp!, 'ip')}
              className="rounded p-1 text-violet-300 hover:bg-violet-500/20"
              title="Copy Fake IP"
            >
              {copiedKey === 'ip' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            </button>
          </div>
        )}
      </div>

      {/* Right: Lifecycle Buttons */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onStart}
          disabled={!isOffline || busyAction !== null}
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Play className="h-3.5 w-3.5 fill-current" />
          Start
        </button>

        <button
          type="button"
          onClick={onSave}
          disabled={!isOnline || busyAction !== null}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Save className="h-3.5 w-3.5 text-sky-400" />
          Save
        </button>

        <button
          type="button"
          onClick={onRestart}
          disabled={isOffline || isStopping || busyAction !== null}
          className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/35 bg-amber-500/15 px-3 py-2 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/25 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <RotateCw className={`h-3.5 w-3.5 ${busyAction === 'restart' ? 'animate-spin' : ''}`} />
          Restart
        </button>

        <button
          type="button"
          onClick={onStop}
          disabled={isOffline || isStopping || busyAction !== null}
          className="inline-flex items-center gap-1.5 rounded-lg bg-rose-500/90 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-rose-500 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Square className="h-3.5 w-3.5 fill-current" />
          Stop
        </button>
      </div>
    </header>
  );
}
