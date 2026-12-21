import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Camera,
  Car,
  Check,
  CloudLightning,
  Compass,
  Copy,
  Gavel,
  MapPin,
  Megaphone,
  Moon,
  PackagePlus,
  Plane,
  RefreshCw,
  Save,
  Shield,
  ShieldAlert,
  ShieldOff,
  Sparkles,
  Sun,
  UserCheck,
  Users,
  UserX,
} from 'lucide-react';
import { VANILLA_ITEM_PRESETS, VANILLA_VEHICLE_PRESETS } from '../data/adminCatalog';
import type {
  AssetCatalogIndex,
  AssetKind,
  CommandsDocument,
  ConnectedPlayer,
  ServerStatus,
} from '../types/u3ds';

interface PlayersAdminPanelProps {
  status: ServerStatus;
  players: ConnectedPlayer[];
  commandsDoc: CommandsDocument | null;
  assetCatalog: AssetCatalogIndex | null;
  onOpenExplorer: (kind: AssetKind) => void;
  onSendCommand: (cmd: string, toastText?: string) => Promise<void>;
  onEnableCheats: () => Promise<void>;
  onNotify: (kind: 'success' | 'error', msg: string) => void;
}

interface QuickPickEntry {
  key: string;
  token: string;
  shortLabel: string;
  name: string;
  isMod: boolean;
}

const MAX_QUICK_PICKS = 48;

function formatDuration(connectedAtMs: number, nowMs: number): string {
  const totalSec = Math.max(0, Math.floor((nowMs - connectedAtMs) / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

function hexToRgbSlashes(hex: string): string {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return '255/255/255';
  const value = parseInt(match[1], 16);
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  return `${r}/${g}/${b}`;
}

export function PlayersAdminPanel({
  status,
  players,
  commandsDoc,
  assetCatalog,
  onOpenExplorer,
  onSendCommand,
  onEnableCheats,
  onNotify,
}: PlayersAdminPanelProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [targetPlayer, setTargetPlayer] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Moderation reasons
  const [kickReason, setKickReason] = useState('Removed by admin');
  const [banReason, setBanReason] = useState('Rule violation');
  const [banDuration, setBanDuration] = useState('86400');

  // Item Spawner
  const [itemSearch, setItemSearch] = useState('');
  const [itemId, setItemId] = useState('363');
  const [itemQty, setItemQty] = useState(1);

  // Vehicle Spawner
  const [vehicleSearch, setVehicleSearch] = useState('');
  const [vehicleId, setVehicleId] = useState('33');

  // Stats & Teleport
  const [customXp, setCustomXp] = useState('500');
  const [customRep, setCustomRep] = useState('50');
  const [tpLocation, setTpLocation] = useState('');
  const [tpPlayerDest, setTpPlayerDest] = useState('');

  // World & Broadcast
  const [broadcastMsg, setBroadcastMsg] = useState('');
  const [broadcastColor, setBroadcastColor] = useState('#38bdf8');
  const [enablingCheats, setEnablingCheats] = useState(false);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  // Auto-select first online player if target is empty
  useEffect(() => {
    if (!targetPlayer && players.length > 0) {
      setTargetPlayer(players[0].steamId);
    }
  }, [players, targetPlayer]);

  const useRealCatalog = Boolean(assetCatalog && !assetCatalog.usedFallbackCatalog);

  const itemMatches = useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    if (!useRealCatalog || !assetCatalog) {
      const list = VANILLA_ITEM_PRESETS.filter(
        (item) =>
          !q ||
          item.name.toLowerCase().includes(q) ||
          String(item.id).includes(q) ||
          item.category.toLowerCase().includes(q),
      );
      return {
        total: list.length,
        entries: list.slice(0, MAX_QUICK_PICKS).map<QuickPickEntry>((item) => ({
          key: `preset-item-${item.id}`,
          token: String(item.id),
          shortLabel: String(item.id),
          name: item.name,
          isMod: false,
        })),
      };
    }

    if (!q) {
      // Show basic presets first when empty, or top indexed entries
      return {
        total: assetCatalog.itemCount,
        entries: VANILLA_ITEM_PRESETS.map<QuickPickEntry>((item) => ({
          key: `preset-item-${item.id}`,
          token: String(item.id),
          shortLabel: String(item.id),
          name: item.name,
          isMod: false,
        })),
      };
    }

    const filtered = assetCatalog.assets.filter(
      (a) =>
        a.kind === 'Item' &&
        !a.isPro &&
        (a.name.toLowerCase().includes(q) ||
          (a.id !== null && String(a.id).includes(q)) ||
          (a.guid !== null && a.guid.toLowerCase().includes(q)) ||
          a.assetType.toLowerCase().includes(q) ||
          a.sourceLabel.toLowerCase().includes(q)),
    );
    return {
      total: filtered.length,
      entries: filtered.slice(0, MAX_QUICK_PICKS).map<QuickPickEntry>((a) => {
        const token = a.id !== null ? String(a.id) : (a.guid ?? '');
        return {
          key: a.key,
          token,
          shortLabel: a.id !== null ? String(a.id) : `${(a.guid ?? '').slice(0, 6)}…`,
          name: a.name,
          isMod: a.sourceKind !== 'Vanilla',
        };
      }),
    };
  }, [itemSearch, useRealCatalog, assetCatalog]);

  const vehicleMatches = useMemo(() => {
    const q = vehicleSearch.trim().toLowerCase();
    if (!useRealCatalog || !assetCatalog) {
      const list = VANILLA_VEHICLE_PRESETS.filter(
        (v) =>
          !q ||
          v.name.toLowerCase().includes(q) ||
          String(v.id).includes(q) ||
          v.category.toLowerCase().includes(q),
      );
      return {
        total: list.length,
        entries: list.slice(0, MAX_QUICK_PICKS).map<QuickPickEntry>((v) => ({
          key: `preset-veh-${v.id}`,
          token: String(v.id),
          shortLabel: String(v.id),
          name: v.name,
          isMod: false,
        })),
      };
    }

    if (!q) {
      return {
        total: assetCatalog.vehicleCount,
        entries: VANILLA_VEHICLE_PRESETS.map<QuickPickEntry>((v) => ({
          key: `preset-veh-${v.id}`,
          token: String(v.id),
          shortLabel: String(v.id),
          name: v.name,
          isMod: false,
        })),
      };
    }

    const filtered = assetCatalog.assets.filter(
      (a) =>
        a.kind === 'Vehicle' &&
        (a.name.toLowerCase().includes(q) ||
          (a.id !== null && String(a.id).includes(q)) ||
          (a.guid !== null && a.guid.toLowerCase().includes(q)) ||
          a.assetType.toLowerCase().includes(q) ||
          a.sourceLabel.toLowerCase().includes(q)),
    );
    return {
      total: filtered.length,
      entries: filtered.slice(0, MAX_QUICK_PICKS).map<QuickPickEntry>((a) => {
        const token = a.id !== null ? String(a.id) : (a.guid ?? '');
        return {
          key: a.key,
          token,
          shortLabel: a.id !== null ? String(a.id) : `${(a.guid ?? '').slice(0, 6)}…`,
          name: a.name,
          isMod: a.sourceKind !== 'Vanilla',
        };
      }),
    };
  }, [vehicleSearch, useRealCatalog, assetCatalog]);

  const isRunning = status !== 'Offline';
  const cheatsEnabled = Boolean(commandsDoc?.form.cheats);
  const resolvedTarget = targetPlayer.trim();

  const requireTargetAndRun = async (buildCmd: (target: string) => string, successToast: string) => {
    if (!resolvedTarget) {
      onNotify('error', 'Select an online player or enter a Target Player Name / SteamID.');
      return;
    }
    await onSendCommand(buildCmd(resolvedTarget), successToast);
  };

  const handleCopyId = async (steamId: string) => {
    try {
      await navigator.clipboard.writeText(steamId);
      setCopiedId(steamId);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // Clipboard ignored
    }
  };

  const handleEnableCheats = async () => {
    setEnablingCheats(true);
    try {
      await onEnableCheats();
    } finally {
      setEnablingCheats(false);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pr-1">
      {/* Offline Notice */}
      {!isRunning && (
        <div className="flex items-center gap-2.5 rounded-xl border border-slate-700/80 bg-slate-900/70 px-4 py-3 text-xs text-slate-300">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
          <span>
            Server is currently <strong>Offline</strong>. Start the server to track live connected
            players and dispatch admin commands to <code>stdin</code>.
          </span>
        </div>
      )}

      {/* A. Live Connected Players Roster & Per-Player Actions */}
      <section className="rounded-xl border border-slate-800/90 bg-[#111827] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-cyan-400" />
            <h3 className="text-sm font-semibold text-slate-100">
              Live Connected Players Roster
            </h3>
            <span className="rounded-full bg-cyan-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-cyan-300 ring-1 ring-cyan-500/30">
              {players.length} Online
            </span>
          </div>

          <button
            type="button"
            disabled={!isRunning}
            onClick={() => void onSendCommand('players', 'Requested live player roster')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <RefreshCw className="h-3.5 w-3.5 text-cyan-400" />
            Refresh Roster
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Player Table */}
          <div className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-950/60 lg:col-span-7">
            {players.length === 0 ? (
              <div className="flex h-full min-h-[150px] flex-col items-center justify-center p-6 text-center text-xs text-slate-500">
                <p>No connected players detected in stdout yet.</p>
                <p className="mt-1 text-[11px] text-slate-600">
                  Use Refresh Roster or enter a Target Player Name / Steam64 ID manually.
                </p>
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 bg-slate-900/80 text-[11px] uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="px-3.5 py-2">Player</th>
                    <th className="px-3.5 py-2">Steam64 ID</th>
                    <th className="px-3.5 py-2">Connected</th>
                    <th className="px-3.5 py-2 text-right">Select</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {players.map((p) => {
                    const selected =
                      resolvedTarget === p.steamId ||
                      resolvedTarget.toLowerCase() === p.name.toLowerCase();
                    return (
                      <tr
                        key={p.steamId}
                        onClick={() => setTargetPlayer(p.steamId)}
                        className={`cursor-pointer transition ${
                          selected
                            ? 'bg-cyan-500/15 text-cyan-100'
                            : 'text-slate-200 hover:bg-slate-900/70'
                        }`}
                      >
                        <td className="px-3.5 py-2.5 font-medium">{p.name}</td>
                        <td className="px-3.5 py-2.5 font-mono text-[11px] text-slate-300">
                          <div className="flex items-center gap-1.5">
                            <span>{p.steamId}</span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleCopyId(p.steamId);
                              }}
                              title="Copy Steam64 ID"
                              className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-cyan-300"
                            >
                              {copiedId === p.steamId ? (
                                <Check className="h-3 w-3 text-emerald-400" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                            </button>
                          </div>
                        </td>
                        <td className="px-3.5 py-2.5 font-mono text-[11px] text-emerald-300">
                          {formatDuration(p.connectedAtMs, nowMs)}
                        </td>
                        <td className="px-3.5 py-2.5 text-right">
                          <span
                            className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                              selected
                                ? 'bg-cyan-500 text-slate-950'
                                : 'bg-slate-800 text-slate-300'
                            }`}
                          >
                            {selected ? 'Active' : 'Target'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          {/* Target Input + Per-Player Quick Actions */}
          <div className="flex flex-col justify-between gap-3 rounded-lg border border-slate-800 bg-[#0d121c] p-3.5 lg:col-span-5">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Target Player Name / Steam64 ID
              </label>
              <input
                type="text"
                value={targetPlayer}
                onChange={(e) => setTargetPlayer(e.target.value)}
                placeholder="Select a player or type Name / 7656..."
                className="w-full rounded-lg border border-slate-700/80 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                disabled={!isRunning}
                onClick={() =>
                  void requireTargetAndRun((t) => `admin ${t}`, `Granted admin to ${resolvedTarget}`)
                }
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-sky-500/35 bg-sky-500/15 px-2.5 py-2 text-xs font-medium text-sky-200 hover:bg-sky-500/25 disabled:opacity-40"
              >
                <Shield className="h-3.5 w-3.5" />
                Admin
              </button>
              <button
                type="button"
                disabled={!isRunning}
                onClick={() =>
                  void requireTargetAndRun(
                    (t) => `unadmin ${t}`,
                    `Revoked admin from ${resolvedTarget}`,
                  )
                }
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-40"
              >
                <ShieldOff className="h-3.5 w-3.5" />
                Unadmin
              </button>
              <button
                type="button"
                disabled={!isRunning}
                onClick={() =>
                  void requireTargetAndRun(
                    (t) => `spy ${t}`,
                    `Captured spy screenshot of ${resolvedTarget}`,
                  )
                }
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-violet-500/35 bg-violet-500/15 px-2.5 py-2 text-xs font-medium text-violet-200 hover:bg-violet-500/25 disabled:opacity-40"
              >
                <Camera className="h-3.5 w-3.5" />
                Spy
              </button>
            </div>

            <div className="space-y-2 border-t border-slate-800 pt-2.5">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={kickReason}
                  onChange={(e) => setKickReason(e.target.value)}
                  placeholder="Kick reason"
                  className="min-w-0 flex-1 rounded-lg border border-slate-700/80 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200 focus:border-amber-500 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={!isRunning}
                  onClick={() =>
                    void requireTargetAndRun(
                      (t) =>
                        `kick ${t}/${(kickReason.trim() || 'Kicked by admin').replace(/\//g, ' ')}`,
                      `Kicked ${resolvedTarget}`,
                    )
                  }
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/25 disabled:opacity-40"
                >
                  <UserX className="h-3.5 w-3.5" />
                  Kick
                </button>
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={banReason}
                  onChange={(e) => setBanReason(e.target.value)}
                  placeholder="Ban reason"
                  className="min-w-0 flex-1 rounded-lg border border-slate-700/80 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200 focus:border-rose-500 focus:outline-none"
                />
                <input
                  type="number"
                  min={0}
                  value={banDuration}
                  onChange={(e) => setBanDuration(e.target.value)}
                  title="Ban duration in seconds"
                  className="w-20 rounded-lg border border-slate-700/80 bg-slate-950 px-2 py-1.5 font-mono text-xs text-slate-200 focus:border-rose-500 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={!isRunning}
                  onClick={() =>
                    void requireTargetAndRun(
                      (t) =>
                        `ban ${t}/${(banReason.trim() || 'Banned').replace(/\//g, ' ')}/${banDuration.trim() || '86400'}`,
                      `Banned ${resolvedTarget}`,
                    )
                  }
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-rose-500/90 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-40"
                >
                  <Gavel className="h-3.5 w-3.5" />
                  Ban
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* B. Item & Vehicle Spawner (Cheats Guardrail) */}
      <section className="rounded-xl border border-slate-800/90 bg-[#111827] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <PackagePlus className="h-4 w-4 text-cyan-400" />
            <h3 className="text-sm font-semibold text-slate-100">
              Item &amp; Vehicle Spawner
            </h3>
          </div>
          <span
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
              cheatsEnabled
                ? 'border border-emerald-500/35 bg-emerald-500/15 text-emerald-300'
                : 'border border-amber-500/35 bg-amber-500/15 text-amber-300'
            }`}
          >
            {cheatsEnabled ? 'Cheats Enabled' : 'Cheats Disabled'}
          </span>
        </div>

        {!cheatsEnabled && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 shrink-0 text-amber-400" />
              <span>
                <code>Cheats</code> is currently disabled in <code>Commands.dat</code>. U3DS
                ignores <code>give</code>, <code>vehicle</code>, and <code>experience</code>{' '}
                commands unless Cheats are enabled.
              </span>
            </div>
            <button
              type="button"
              disabled={enablingCheats}
              onClick={() => void handleEnableCheats()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-amber-300 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {enablingCheats ? 'Enabling...' : 'Enable Cheats in Commands.dat'}
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Give Item Form */}
          <div className="flex flex-col gap-3 rounded-xl border border-slate-800 bg-[#0d121c] p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                Give Item (<code>give &lt;Player&gt;/&lt;ID|GUID&gt;/&lt;Qty&gt;</code>)
              </span>
              <button
                type="button"
                onClick={() => onOpenExplorer('Item')}
                className="inline-flex shrink-0 items-center gap-1 rounded border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 text-[10px] font-medium text-cyan-300 hover:bg-cyan-500/20"
              >
                <Compass className="h-3 w-3" />
                Open Explorer
              </button>
            </div>

            <div className="grid grid-cols-12 gap-2">
              <div className="col-span-5">
                <label className="mb-1 block text-[11px] text-slate-400">Item ID or GUID</label>
                <input
                  type="text"
                  value={itemId}
                  onChange={(e) => setItemId(e.target.value)}
                  placeholder="363 or GUID..."
                  className="w-full rounded-lg border border-slate-700/80 bg-slate-950 px-3 py-1.5 font-mono text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
                />
              </div>
              <div className="col-span-3">
                <label className="mb-1 block text-[11px] text-slate-400">Qty (1–50)</label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={itemQty}
                  onChange={(e) =>
                    setItemQty(Math.min(50, Math.max(1, Number(e.target.value) || 1)))
                  }
                  className="w-full rounded-lg border border-slate-700/80 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
                />
              </div>
              <div className="col-span-4 flex items-end">
                <button
                  type="button"
                  disabled={!isRunning || !itemId.trim()}
                  onClick={() =>
                    void requireTargetAndRun(
                      (t) => `give ${t}/${itemId.trim()}/${itemQty}`,
                      `Gave ${itemQty}x item ${itemId.trim()} to ${resolvedTarget}`,
                    )
                  }
                  className="w-full rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Give Item
                </button>
              </div>
            </div>

            <input
              type="text"
              value={itemSearch}
              onChange={(e) => setItemSearch(e.target.value)}
              placeholder={
                useRealCatalog && assetCatalog
                  ? `Search all ${assetCatalog.itemCount.toLocaleString()} indexed items & mods...`
                  : 'Search vanilla items (e.g. Maplestrike, Medkit, 363)...'
              }
              className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs text-slate-200 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
            />

            <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">
              {itemMatches.entries.map((item) => {
                const selected = itemId === item.token;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setItemId(item.token)}
                    className={`rounded-md border px-2 py-1 text-[11px] transition ${
                      selected
                        ? 'border-cyan-500/50 bg-cyan-500/20 text-cyan-200'
                        : item.isMod
                          ? 'border-amber-500/30 bg-amber-500/10 text-amber-100 hover:border-amber-400/50'
                          : 'border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <span className="font-mono text-cyan-400">{item.shortLabel}</span> {item.name}
                  </button>
                );
              })}
              {itemSearch.trim() && itemMatches.total > itemMatches.entries.length && (
                <button
                  type="button"
                  onClick={() => onOpenExplorer('Item')}
                  className="rounded-md border border-dashed border-cyan-500/40 px-2 py-1 text-[11px] text-cyan-300 hover:bg-cyan-500/10"
                >
                  +{itemMatches.total - itemMatches.entries.length} more in Explorer
                </button>
              )}
            </div>
          </div>

          {/* Spawn Vehicle Form */}
          <div className="flex flex-col gap-3 rounded-xl border border-slate-800 bg-[#0d121c] p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                Spawn Vehicle (<code>vehicle &lt;Player&gt;/&lt;ID|GUID&gt;</code>)
              </span>
              <button
                type="button"
                onClick={() => onOpenExplorer('Vehicle')}
                className="inline-flex shrink-0 items-center gap-1 rounded border border-violet-500/30 bg-violet-500/10 px-2 py-0.5 text-[10px] font-medium text-violet-300 hover:bg-violet-500/20"
              >
                <Compass className="h-3 w-3" />
                Open Explorer
              </button>
            </div>

            <div className="grid grid-cols-12 gap-2">
              <div className="col-span-7">
                <label className="mb-1 block text-[11px] text-slate-400">Vehicle ID or GUID</label>
                <input
                  type="text"
                  value={vehicleId}
                  onChange={(e) => setVehicleId(e.target.value)}
                  placeholder="33 or GUID..."
                  className="w-full rounded-lg border border-slate-700/80 bg-slate-950 px-3 py-1.5 font-mono text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
                />
              </div>
              <div className="col-span-5 flex items-end">
                <button
                  type="button"
                  disabled={!isRunning || !vehicleId.trim()}
                  onClick={() =>
                    void requireTargetAndRun(
                      (t) => `vehicle ${t}/${vehicleId.trim()}`,
                      `Spawned vehicle ${vehicleId.trim()} for ${resolvedTarget}`,
                    )
                  }
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-violet-500 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-violet-400 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Car className="h-3.5 w-3.5" />
                  Spawn Vehicle
                </button>
              </div>
            </div>

            <input
              type="text"
              value={vehicleSearch}
              onChange={(e) => setVehicleSearch(e.target.value)}
              placeholder={
                useRealCatalog && assetCatalog
                  ? `Search all ${assetCatalog.vehicleCount.toLocaleString()} indexed vehicles & mods...`
                  : 'Search vanilla vehicles (e.g. APC, Huey, 33)...'
              }
              className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs text-slate-200 placeholder:text-slate-500 focus:border-violet-500 focus:outline-none"
            />

            <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">
              {vehicleMatches.entries.map((v) => {
                const selected = vehicleId === v.token;
                return (
                  <button
                    key={v.key}
                    type="button"
                    onClick={() => setVehicleId(v.token)}
                    className={`rounded-md border px-2 py-1 text-[11px] transition ${
                      selected
                        ? 'border-violet-500/50 bg-violet-500/20 text-violet-200'
                        : v.isMod
                          ? 'border-amber-500/30 bg-amber-500/10 text-amber-100 hover:border-amber-400/50'
                          : 'border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <span className="font-mono text-violet-400">{v.shortLabel}</span> {v.name}
                  </button>
                );
              })}
              {vehicleSearch.trim() && vehicleMatches.total > vehicleMatches.entries.length && (
                <button
                  type="button"
                  onClick={() => onOpenExplorer('Vehicle')}
                  className="rounded-md border border-dashed border-violet-500/40 px-2 py-1 text-[11px] text-violet-300 hover:bg-violet-500/10"
                >
                  +{vehicleMatches.total - vehicleMatches.entries.length} more in Explorer
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* C. Player Stats, Teleport & World Actions */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Player Stats & Teleport */}
        <section className="space-y-4 rounded-xl border border-slate-800/90 bg-[#111827] p-4">
          <div className="flex items-center gap-2">
            <Award className="h-4 w-4 text-emerald-400" />
            <h3 className="text-sm font-semibold text-slate-100">
              Player Stats &amp; Teleportation
            </h3>
          </div>

          {/* Experience */}
          <div className="space-y-2 rounded-lg border border-slate-800 bg-[#0d121c] p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-200">Grant Experience</span>
              <code className="text-[11px] text-slate-400">experience &lt;Player&gt;/&lt;Amount&gt;</code>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[100, 1000, 10000].map((amt) => (
                <button
                  key={amt}
                  type="button"
                  disabled={!isRunning}
                  onClick={() =>
                    void requireTargetAndRun(
                      (t) => `experience ${t}/${amt}`,
                      `Granted +${amt.toLocaleString()} XP to ${resolvedTarget}`,
                    )
                  }
                  className="rounded-md border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-1 font-mono text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-40"
                >
                  +{amt.toLocaleString()}
                </button>
              ))}
              <input
                type="number"
                value={customXp}
                onChange={(e) => setCustomXp(e.target.value)}
                className="w-24 rounded-md border border-slate-700/80 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100"
              />
              <button
                type="button"
                disabled={!isRunning || !customXp.trim()}
                onClick={() =>
                  void requireTargetAndRun(
                    (t) => `experience ${t}/${customXp.trim()}`,
                    `Granted ${customXp.trim()} XP to ${resolvedTarget}`,
                  )
                }
                className="rounded-md bg-emerald-500 px-3 py-1 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
              >
                Grant
              </button>
            </div>
          </div>

          {/* Reputation */}
          <div className="space-y-2 rounded-lg border border-slate-800 bg-[#0d121c] p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-200">Adjust Reputation</span>
              <code className="text-[11px] text-slate-400">reputation &lt;Player&gt;/&lt;Amount&gt;</code>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                disabled={!isRunning}
                onClick={() =>
                  void requireTargetAndRun(
                    (t) => `reputation ${t}/50`,
                    `Granted +50 Hero reputation to ${resolvedTarget}`,
                  )
                }
                className="rounded-md border border-sky-500/35 bg-sky-500/15 px-2.5 py-1 text-xs font-semibold text-sky-200 hover:bg-sky-500/25 disabled:opacity-40"
              >
                +50 Hero
              </button>
              <button
                type="button"
                disabled={!isRunning}
                onClick={() =>
                  void requireTargetAndRun(
                    (t) => `reputation ${t}/-50`,
                    `Applied -50 Bandit reputation to ${resolvedTarget}`,
                  )
                }
                className="rounded-md border border-rose-500/35 bg-rose-500/15 px-2.5 py-1 text-xs font-semibold text-rose-200 hover:bg-rose-500/25 disabled:opacity-40"
              >
                -50 Bandit
              </button>
              <input
                type="number"
                value={customRep}
                onChange={(e) => setCustomRep(e.target.value)}
                className="w-24 rounded-md border border-slate-700/80 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100"
              />
              <button
                type="button"
                disabled={!isRunning || !customRep.trim()}
                onClick={() =>
                  void requireTargetAndRun(
                    (t) => `reputation ${t}/${customRep.trim()}`,
                    `Adjusted reputation (${customRep.trim()}) for ${resolvedTarget}`,
                  )
                }
                className="rounded-md bg-sky-500 px-3 py-1 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-40"
              >
                Apply
              </button>
            </div>
          </div>

          {/* Teleportation */}
          <div className="space-y-2 rounded-lg border border-slate-800 bg-[#0d121c] p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 font-medium text-slate-200">
                <MapPin className="h-3.5 w-3.5 text-cyan-400" />
                Teleportation
              </span>
              <code className="text-[11px] text-slate-400">teleport &lt;Player&gt;/&lt;Target&gt;</code>
            </div>

            <div className="flex gap-2">
              <select
                value={tpPlayerDest}
                onChange={(e) => setTpPlayerDest(e.target.value)}
                className="min-w-0 flex-1 rounded-lg border border-slate-700/80 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200 focus:border-cyan-500 focus:outline-none"
              >
                <option value="">Select destination player...</option>
                {players.map((p) => (
                  <option key={p.steamId} value={p.steamId}>
                    {p.name} ({p.steamId})
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!isRunning || !tpPlayerDest}
                onClick={() =>
                  void requireTargetAndRun(
                    (t) => `teleport ${t}/${tpPlayerDest}`,
                    `Teleported ${resolvedTarget} to player`,
                  )
                }
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-40"
              >
                <UserCheck className="h-3.5 w-3.5" />
                To Player
              </button>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={tpLocation}
                onChange={(e) => setTpLocation(e.target.value)}
                placeholder="Map location name (e.g. Seattle, Moscow, Stratford)..."
                className="min-w-0 flex-1 rounded-lg border border-slate-700/80 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
              />
              <button
                type="button"
                disabled={!isRunning || !tpLocation.trim()}
                onClick={() =>
                  void requireTargetAndRun(
                    (t) => `teleport ${t}/${tpLocation.trim()}`,
                    `Teleported ${resolvedTarget} to ${tpLocation.trim()}`,
                  )
                }
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-40"
              >
                <MapPin className="h-3.5 w-3.5" />
                To Location
              </button>
            </div>
          </div>
        </section>

        {/* Server-Wide World Controls & Broadcast */}
        <section className="flex flex-col justify-between space-y-4 rounded-xl border border-slate-800/90 bg-[#111827] p-4">
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Sun className="h-4 w-4 text-amber-400" />
              <h3 className="text-sm font-semibold text-slate-100">
                Server-Wide World Controls
              </h3>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              <button
                type="button"
                disabled={!isRunning}
                onClick={() => void onSendCommand('day', 'Set server time to Day')}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-amber-500/35 bg-amber-500/15 px-3 py-2.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/25 disabled:opacity-40"
              >
                <Sun className="h-4 w-4" />
                Day
              </button>
              <button
                type="button"
                disabled={!isRunning}
                onClick={() => void onSendCommand('night', 'Set server time to Night')}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-indigo-500/35 bg-indigo-500/15 px-3 py-2.5 text-xs font-semibold text-indigo-200 hover:bg-indigo-500/25 disabled:opacity-40"
              >
                <Moon className="h-4 w-4" />
                Night
              </button>
              <button
                type="button"
                disabled={!isRunning}
                onClick={() => void onSendCommand('weather storm', 'Started storm weather')}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-sky-500/35 bg-sky-500/15 px-3 py-2.5 text-xs font-semibold text-sky-200 hover:bg-sky-500/25 disabled:opacity-40"
              >
                <CloudLightning className="h-4 w-4" />
                Storm
              </button>
              <button
                type="button"
                disabled={!isRunning}
                onClick={() => void onSendCommand('weather none', 'Cleared weather cycle')}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-2.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-40"
              >
                <Sun className="h-4 w-4 text-slate-300" />
                Clear Weather
              </button>
              <button
                type="button"
                disabled={!isRunning}
                onClick={() => void onSendCommand('airdrop', 'Dispatched supply airdrop')}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/15 px-3 py-2.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-40"
              >
                <Plane className="h-4 w-4" />
                Airdrop
              </button>
              <button
                type="button"
                disabled={!isRunning}
                onClick={() => void onSendCommand('save', 'Saved world state')}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-cyan-500/35 bg-cyan-500/15 px-3 py-2.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-40"
              >
                <Save className="h-4 w-4" />
                Save World
              </button>
            </div>
          </div>

          {/* Broadcast Announcement */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!broadcastMsg.trim() || !isRunning) return;
              const msg = broadcastMsg.trim();
              setBroadcastMsg('');
              void onSendCommand(
                `say ${msg.replace(/\//g, ' ')}/${hexToRgbSlashes(broadcastColor)}`,
                `Broadcasted announcement (${broadcastColor})`,
              );
            }}
            className="space-y-2.5 rounded-lg border border-slate-800 bg-[#0d121c] p-3.5"
          >
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                <Megaphone className="h-3.5 w-3.5 text-cyan-400" />
                Broadcast Announcement
              </span>
              <code className="text-[11px] text-slate-400">say &lt;Message&gt;/&lt;R&gt;/&lt;G&gt;/&lt;B&gt;</code>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={broadcastMsg}
                onChange={(e) => setBroadcastMsg(e.target.value)}
                placeholder="Type server-wide chat announcement..."
                className="min-w-0 flex-1 rounded-lg border border-slate-700/80 bg-slate-950 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
              />
              <label
                title="Announcement Text Color"
                className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-950 px-2 py-1.5"
              >
                <input
                  type="color"
                  value={broadcastColor}
                  onChange={(e) => setBroadcastColor(e.target.value)}
                  className="h-5 w-6 cursor-pointer rounded border-0 bg-transparent p-0"
                />
                <span className="font-mono text-[11px] text-slate-300">{broadcastColor}</span>
              </label>
              <button
                type="submit"
                disabled={!isRunning || !broadcastMsg.trim()}
                className="rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Broadcast
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
