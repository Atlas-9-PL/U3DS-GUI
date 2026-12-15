import { useEffect, useState } from 'react';
import { CheckCircle2, Globe, KeyRound, Radio, ShieldCheck, AlertTriangle } from 'lucide-react';
import type { HostingMode } from '../types/u3ds';

interface NetworkingModeCardProps {
  instanceName: string;
  hostingMode: HostingMode;
  useFakeIp: boolean;
  gslt: string;
  serverCode: string | null;
  fakeIp: string | null;
  onChangeHostingMode: (mode: HostingMode) => Promise<void>;
  onSaveFakeIpSettings: (useFakeIp: boolean, gslt: string) => Promise<void>;
}

export function NetworkingModeCard({
  instanceName,
  hostingMode,
  useFakeIp,
  gslt,
  serverCode,
  fakeIp,
  onChangeHostingMode,
  onSaveFakeIpSettings,
}: NetworkingModeCardProps) {
  const [localFakeIp, setLocalFakeIp] = useState(useFakeIp);
  const [localGslt, setLocalGslt] = useState(gslt);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setLocalFakeIp(useFakeIp);
  }, [useFakeIp]);

  useEffect(() => {
    setLocalGslt(gslt);
  }, [gslt]);

  const dirty = localFakeIp !== useFakeIp || localGslt.trim() !== gslt.trim();

  const handleSaveFakeIp = async () => {
    setSaving(true);
    try {
      await onSaveFakeIpSettings(localFakeIp, localGslt.trim());
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-xl border border-slate-800/90 bg-[#111827]/90 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-100">
            Zero-Port-Forwarding Relay Networking
          </h3>
          <p className="text-xs text-slate-400">
            Host without router port forwarding via Steam Server Codes or Steam Datagram Relay Fake IP.
          </p>
        </div>
        <span className="rounded-md border border-slate-700/80 bg-slate-900/90 px-2.5 py-1 font-mono text-[11px] text-cyan-300">
          Launch arg: {hostingMode === 'LanServer' ? `+LanServer/${instanceName}` : `+InternetServer/${instanceName}`}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {/* Mode 1: Steam Server Code */}
        <button
          type="button"
          onClick={() => onChangeHostingMode('LanServer')}
          className={`flex flex-col justify-between rounded-lg border p-3.5 text-left transition ${
            hostingMode === 'LanServer'
              ? 'border-cyan-500/60 bg-cyan-500/10 ring-1 ring-cyan-500/30'
              : 'border-slate-800 bg-slate-900/50 hover:border-slate-700'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <Radio
                className={`h-4 w-4 ${
                  hostingMode === 'LanServer' ? 'text-cyan-400' : 'text-slate-400'
                }`}
              />
              <span className="text-sm font-semibold text-slate-100">
                Steam Server Code Mode
              </span>
            </div>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                hostingMode === 'LanServer'
                  ? 'bg-cyan-500/20 text-cyan-300'
                  : 'bg-slate-800 text-slate-400'
              }`}
            >
              +LanServer
            </span>
          </div>
          <p className="mt-1.5 text-xs text-slate-400">
            Best for friends & private sessions. U3DS generates a Steam relay Server Code detected
            automatically in the header — zero port forwarding needed.
          </p>
          <div className="mt-2.5 flex items-center gap-2 text-[11px]">
            <ShieldCheck className="h-3.5 w-3.5 text-cyan-400" />
            <span className="text-slate-300">
              {serverCode ? `Active Code: ${serverCode}` : 'Code appears automatically on startup'}
            </span>
          </div>
        </button>

        {/* Mode 2: Public Internet via Fake IP */}
        <div
          className={`flex flex-col justify-between rounded-lg border p-3.5 transition ${
            hostingMode === 'InternetServer'
              ? 'border-violet-500/60 bg-violet-500/10 ring-1 ring-violet-500/30'
              : 'border-slate-800 bg-slate-900/50'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <button
              type="button"
              onClick={() => onChangeHostingMode('InternetServer')}
              className="flex flex-1 items-center gap-2 text-left"
            >
              <Globe
                className={`h-4 w-4 ${
                  hostingMode === 'InternetServer' ? 'text-violet-400' : 'text-slate-400'
                }`}
              />
              <span className="text-sm font-semibold text-slate-100">
                Public Internet via Fake IP
              </span>
            </button>
            <button
              type="button"
              onClick={() => onChangeHostingMode('InternetServer')}
              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                hostingMode === 'InternetServer'
                  ? 'bg-violet-500/25 text-violet-200'
                  : 'bg-slate-800 text-slate-400 hover:bg-slate-700'
              }`}
            >
              +InternetServer
            </button>
          </div>

          <p className="mt-1 text-xs text-slate-400">
            Lists your server on the public Internet browser using Steam Fake IP (
            <code className="text-slate-300">Use_FakeIP</code> in{' '}
            <code className="text-slate-300">Config.txt</code>) +{' '}
            <code className="text-slate-300">GSLT</code> in{' '}
            <code className="text-slate-300">Commands.dat</code>.
          </p>

          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-12 sm:items-end">
            <label className="flex cursor-pointer items-center justify-between rounded-md border border-slate-700/80 bg-slate-950/60 px-3 py-2 sm:col-span-5">
              <span className="text-xs font-medium text-slate-200">Use_FakeIP</span>
              <input
                type="checkbox"
                checked={localFakeIp}
                onChange={(e) => setLocalFakeIp(e.target.checked)}
                className="h-4 w-4 accent-violet-500"
              />
            </label>

            <div className="sm:col-span-5">
              <label className="mb-1 flex items-center gap-1 text-[11px] font-medium text-slate-300">
                <KeyRound className="h-3 w-3 text-violet-400" />
                GSLT Token (AppID 304930)
              </label>
              <input
                type="text"
                value={localGslt}
                onChange={(e) => setLocalGslt(e.target.value)}
                placeholder="Paste Steam GSLT..."
                className="w-full rounded-md border border-slate-700/80 bg-slate-950/80 px-2.5 py-1.5 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-violet-500 focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={handleSaveFakeIp}
              disabled={!dirty || saving}
              className="rounded-md bg-violet-500 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-violet-400 disabled:cursor-not-allowed disabled:opacity-40 sm:col-span-2"
            >
              {saving ? 'Saving...' : 'Apply'}
            </button>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px]">
            {localFakeIp && localGslt.trim() ? (
              <span className="inline-flex items-center gap-1 text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Ready for public Fake IP listing
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-amber-300">
                <AlertTriangle className="h-3.5 w-3.5" />
                Enable Use_FakeIP and set a GSLT to list publicly without port forwarding
              </span>
            )}
            {fakeIp && (
              <span className="font-mono text-violet-300">Assigned: {fakeIp}</span>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
