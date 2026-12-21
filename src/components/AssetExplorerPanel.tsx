import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Car,
  Check,
  Compass,
  Copy,
  Info,
  Package,
  PawPrint,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import type {
  AssetCatalogIndex,
  AssetKind,
  CommandsDocument,
  ConnectedPlayer,
  IndexedAsset,
  ServerStatus,
} from '../types/u3ds';

interface AssetExplorerPanelProps {
  instanceName: string;
  status: ServerStatus;
  players: ConnectedPlayer[];
  commandsDoc: CommandsDocument | null;
  catalog: AssetCatalogIndex | null;
  loading: boolean;
  onRefresh: () => Promise<void>;
  onSendCommand: (cmd: string, toastText?: string) => Promise<void>;
  onEnableCheats: () => Promise<void>;
  onNotify: (kind: 'success' | 'error', msg: string) => void;
  initialKind?: 'All' | AssetKind;
}

type SortOption = 'name' | 'id' | 'rarity' | 'modded';
type SourceFilter = 'all' | 'vanilla' | 'modded' | `source:${string}`;

const PAGE_SIZE = 120;

const RARITY_RANK: Record<string, number> = {
  mythical: 6,
  legendary: 5,
  epic: 4,
  rare: 3,
  uncommon: 2,
  common: 1,
};

const RARITY_STYLE: Record<string, string> = {
  common: 'border-slate-700 bg-slate-800/70 text-slate-300',
  uncommon: 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300',
  rare: 'border-sky-500/35 bg-sky-500/15 text-sky-300',
  epic: 'border-violet-500/35 bg-violet-500/15 text-violet-300',
  legendary: 'border-amber-500/35 bg-amber-500/15 text-amber-300',
  mythical: 'border-rose-500/35 bg-rose-500/15 text-rose-300',
};

function spawnIdentifier(asset: IndexedAsset): string {
  return asset.id !== null ? String(asset.id) : (asset.guid ?? '');
}

function buildSpawnCommand(asset: IndexedAsset, target: string, qty: number): string {
  const token = spawnIdentifier(asset);
  const who = target.trim() || '<Player>';
  if (asset.kind === 'Vehicle') {
    return `vehicle ${who}/${token}`;
  }
  if (asset.kind === 'Animal') {
    return `animal ${who}/${token}`;
  }
  return `give ${who}/${token}/${qty}`;
}

export function AssetExplorerPanel({
  instanceName,
  status,
  players,
  commandsDoc,
  catalog,
  loading,
  onRefresh,
  onSendCommand,
  onEnableCheats,
  onNotify,
  initialKind = 'All',
}: AssetExplorerPanelProps) {
  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState<'All' | AssetKind>(initialKind);
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all');
  const [typeFilter, setTypeFilter] = useState<string>('All');
  const [rarityFilter, setRarityFilter] = useState<string>('All');
  const [sortBy, setSortBy] = useState<SortOption>('name');
  const [showPro, setShowPro] = useState(false);
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE);

  const [targetPlayer, setTargetPlayer] = useState('');
  const [itemQty, setItemQty] = useState(1);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [enablingCheats, setEnablingCheats] = useState(false);

  useEffect(() => {
    setKindFilter(initialKind);
    setTypeFilter('All');
    setVisibleLimit(PAGE_SIZE);
  }, [initialKind]);

  useEffect(() => {
    if (!targetPlayer && players.length > 0) {
      setTargetPlayer(players[0].steamId);
    }
  }, [players, targetPlayer]);

  // Reset pagination whenever filters change
  useEffect(() => {
    setVisibleLimit(PAGE_SIZE);
  }, [search, kindFilter, sourceFilter, typeFilter, rarityFilter, sortBy, showPro, instanceName]);

  const allAssets = useMemo(() => catalog?.assets ?? [], [catalog]);

  const scopedAssets = useMemo(() => {
    return allAssets.filter((a) => {
      if (!showPro && a.isPro) return false;
      if (kindFilter !== 'All' && a.kind !== kindFilter) return false;
      if (sourceFilter === 'vanilla' && a.sourceKind !== 'Vanilla') return false;
      if (sourceFilter === 'modded' && a.sourceKind === 'Vanilla') return false;
      if (sourceFilter.startsWith('source:')) {
        const label = sourceFilter.slice('source:'.length);
        if (a.sourceLabel !== label) return false;
      }
      return true;
    });
  }, [allAssets, showPro, kindFilter, sourceFilter]);

  const typeOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const a of scopedAssets) {
      counts.set(a.assetType, (counts.get(a.assetType) ?? 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [scopedAssets]);

  const kindCounts = useMemo(() => {
    let items = 0;
    let vehicles = 0;
    let animals = 0;
    for (const a of allAssets) {
      if (!showPro && a.isPro) continue;
      if (a.kind === 'Item') items += 1;
      else if (a.kind === 'Vehicle') vehicles += 1;
      else if (a.kind === 'Animal') animals += 1;
    }
    return { all: items + vehicles + animals, items, vehicles, animals };
  }, [allAssets, showPro]);

  const filteredAssets = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = scopedAssets.filter((a) => {
      if (typeFilter !== 'All' && a.assetType !== typeFilter) return false;
      if (rarityFilter !== 'All' && a.rarity.toLowerCase() !== rarityFilter.toLowerCase()) {
        return false;
      }
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        (a.id !== null && String(a.id).includes(q)) ||
        (a.guid !== null && a.guid.toLowerCase().includes(q)) ||
        a.assetType.toLowerCase().includes(q) ||
        a.sourceLabel.toLowerCase().includes(q) ||
        (a.description !== null && a.description.toLowerCase().includes(q))
      );
    });

    list.sort((a, b) => {
      if (sortBy === 'id') {
        const ai = a.id ?? Number.MAX_SAFE_INTEGER;
        const bi = b.id ?? Number.MAX_SAFE_INTEGER;
        return ai - bi || a.name.localeCompare(b.name);
      }
      if (sortBy === 'rarity') {
        const ar = RARITY_RANK[a.rarity.toLowerCase()] ?? 0;
        const br = RARITY_RANK[b.rarity.toLowerCase()] ?? 0;
        return br - ar || a.name.localeCompare(b.name);
      }
      if (sortBy === 'modded') {
        const am = a.sourceKind === 'Vanilla' ? 1 : 0;
        const bm = b.sourceKind === 'Vanilla' ? 1 : 0;
        return am - bm || a.name.localeCompare(b.name);
      }
      return a.name.localeCompare(b.name);
    });

    return list;
  }, [scopedAssets, typeFilter, rarityFilter, search, sortBy]);

  const visibleAssets = useMemo(
    () => filteredAssets.slice(0, visibleLimit),
    [filteredAssets, visibleLimit],
  );

  const isRunning = status !== 'Offline';
  const cheatsEnabled = Boolean(commandsDoc?.form.cheats);

  const handleCopy = async (token: string, label: string) => {
    try {
      await navigator.clipboard.writeText(token);
      setCopiedToken(token);
      setTimeout(() => setCopiedToken((prev) => (prev === token ? null : prev)), 1400);
      onNotify('success', `Copied ${label}`);
    } catch {
      onNotify('error', 'Failed to copy to clipboard.');
    }
  };

  const handleSpawn = async (asset: IndexedAsset) => {
    const target = targetPlayer.trim();
    if (!target) {
      onNotify('error', 'Select an online player or enter a Target Player Name / Steam64 ID.');
      return;
    }
    const token = spawnIdentifier(asset);
    if (!token) {
      onNotify('error', `${asset.name} has neither a numeric ID nor a GUID.`);
      return;
    }
    const cmd = buildSpawnCommand(asset, target, itemQty);
    const label =
      asset.kind === 'Vehicle'
        ? `Spawned ${asset.name} for ${target}`
        : asset.kind === 'Animal'
          ? `Spawned ${asset.name} near ${target}`
          : `Gave ${itemQty}x ${asset.name} to ${target}`;
    await onSendCommand(cmd, label);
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
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden">
      {/* Top Summary & Target Bar */}
      <section className="shrink-0 space-y-3 rounded-xl border border-slate-800/90 bg-[#111827] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Compass className="h-4 w-4 text-cyan-400" />
            <h3 className="text-sm font-semibold text-slate-100">Asset Explorer</h3>
            {catalog && (
              <>
                <span className="rounded-full bg-cyan-500/15 px-2 py-0.5 font-mono text-[11px] font-medium text-cyan-300 ring-1 ring-cyan-500/30">
                  {catalog.itemCount.toLocaleString()} Items
                </span>
                <span className="rounded-full bg-violet-500/15 px-2 py-0.5 font-mono text-[11px] font-medium text-violet-300 ring-1 ring-violet-500/30">
                  {catalog.vehicleCount.toLocaleString()} Vehicles
                </span>
                <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 font-mono text-[11px] font-medium text-emerald-300 ring-1 ring-emerald-500/30">
                  {catalog.animalCount.toLocaleString()} Animals
                </span>
                {catalog.modAssetCount > 0 && (
                  <span className="rounded-full bg-amber-500/15 px-2 py-0.5 font-mono text-[11px] font-medium text-amber-300 ring-1 ring-amber-500/30">
                    {catalog.modAssetCount.toLocaleString()} Modded
                  </span>
                )}
                <span className="text-[11px] text-slate-500">
                  indexed in {catalog.scanDurationMs}ms
                </span>
              </>
            )}
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={() => void onRefresh()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-700 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-cyan-400 ${loading ? 'animate-spin' : ''}`} />
            {loading ? 'Indexing...' : 'Re-Index Disk'}
          </button>
        </div>

        {/* Target Player + Qty + Cheats Status */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex min-w-[240px] flex-1 items-center gap-2">
            <label className="shrink-0 text-[11px] font-medium text-slate-400">Target:</label>
            {players.length > 0 && (
              <select
                value={players.some((p) => p.steamId === targetPlayer) ? targetPlayer : ''}
                onChange={(e) => {
                  if (e.target.value) setTargetPlayer(e.target.value);
                }}
                className="rounded-lg border border-slate-700/80 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200 focus:border-cyan-500 focus:outline-none"
              >
                <option value="">Online ({players.length})</option>
                {players.map((p) => (
                  <option key={p.steamId} value={p.steamId}>
                    {p.name}
                  </option>
                ))}
              </select>
            )}
            <input
              type="text"
              value={targetPlayer}
              onChange={(e) => setTargetPlayer(e.target.value)}
              placeholder="Player Name or Steam64 ID..."
              className="min-w-0 flex-1 rounded-lg border border-slate-700/80 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <label className="text-[11px] font-medium text-slate-400">Item Qty:</label>
            <input
              type="number"
              min={1}
              max={50}
              value={itemQty}
              onChange={(e) => setItemQty(Math.min(50, Math.max(1, Number(e.target.value) || 1)))}
              className="w-16 rounded-lg border border-slate-700/80 bg-slate-950 px-2 py-1.5 font-mono text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
            />
          </div>

          <span
            className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
              cheatsEnabled
                ? 'border border-emerald-500/35 bg-emerald-500/15 text-emerald-300'
                : 'border border-amber-500/35 bg-amber-500/15 text-amber-300'
            }`}
          >
            {cheatsEnabled ? 'Cheats Enabled' : 'Cheats Disabled'}
          </span>

          {!cheatsEnabled && (
            <button
              type="button"
              disabled={enablingCheats}
              onClick={() => void handleEnableCheats()}
              className="inline-flex items-center gap-1 rounded-lg bg-amber-400 px-2.5 py-1 text-[11px] font-semibold text-slate-950 transition hover:bg-amber-300 disabled:opacity-50"
            >
              <Sparkles className="h-3 w-3" />
              {enablingCheats ? 'Enabling...' : 'Enable Cheats'}
            </button>
          )}
        </div>

        {/* Notices */}
        {!isRunning && (
          <div className="flex items-center gap-2 rounded-lg border border-slate-700/70 bg-slate-900/70 px-3 py-2 text-[11px] text-slate-300">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
            <span>
              Server is offline — you can browse and copy IDs/commands now. Start the server to
              spawn assets directly.
            </span>
          </div>
        )}

        {catalog?.usedFallbackCatalog && (
          <div className="flex items-center gap-2 rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-[11px] text-sky-200">
            <Info className="h-3.5 w-3.5 shrink-0 text-sky-400" />
            <span>
              Showing preview sample catalog because no local U3DS <code>Bundles/</code> directory
              was detected at the configured path.
            </span>
          </div>
        )}

        {catalog && catalog.pendingWorkshopIds.length > 0 && (
          <div className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
            <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-amber-400" />
            <span>
              {catalog.pendingWorkshopIds.length} configured Workshop mod
              {catalog.pendingWorkshopIds.length === 1 ? ' is' : 's are'} not yet downloaded on disk
              (ID{catalog.pendingWorkshopIds.length === 1 ? '' : 's'}:{' '}
              <span className="font-mono">{catalog.pendingWorkshopIds.slice(0, 6).join(', ')}</span>
              {catalog.pendingWorkshopIds.length > 6 ? '…' : ''}). Start the server once so Steam
              downloads them, then click <strong>Re-Index Disk</strong>.
            </span>
          </div>
        )}

        {/* Search & Multi-Facet Filters */}
        <div className="space-y-2.5 border-t border-slate-800/80 pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by name, numeric ID, GUID, type, mod ID, or description..."
                className="w-full rounded-lg border border-slate-700/80 bg-slate-950 py-1.5 pr-3 pl-8 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
              />
            </div>

            <div className="flex items-center rounded-lg border border-slate-800 bg-slate-950 p-0.5 text-[11px]">
              {(
                [
                  { id: 'All', label: `All (${kindCounts.all})` },
                  { id: 'Item', label: `Items (${kindCounts.items})` },
                  { id: 'Vehicle', label: `Vehicles (${kindCounts.vehicles})` },
                  { id: 'Animal', label: `Animals (${kindCounts.animals})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setKindFilter(tab.id);
                    setTypeFilter('All');
                  }}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${
                    kindFilter === tab.id
                      ? 'bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-500/40'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value as SourceFilter)}
              className="rounded-lg border border-slate-700/80 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200 focus:border-cyan-500 focus:outline-none"
            >
              <option value="all">All Sources</option>
              <option value="vanilla">Vanilla Only</option>
              <option value="modded">Modded / Workshop Only</option>
              {catalog?.sources.map((s) => (
                <option key={s.label} value={`source:${s.label}`}>
                  {s.label} ({s.count})
                </option>
              ))}
            </select>

            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="rounded-lg border border-slate-700/80 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200 focus:border-cyan-500 focus:outline-none"
            >
              <option value="All">All Categories</option>
              {typeOptions.map(([typeName, count]) => (
                <option key={typeName} value={typeName}>
                  {typeName} ({count})
                </option>
              ))}
            </select>

            <select
              value={rarityFilter}
              onChange={(e) => setRarityFilter(e.target.value)}
              className="rounded-lg border border-slate-700/80 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200 focus:border-cyan-500 focus:outline-none"
            >
              <option value="All">All Rarities</option>
              <option value="Common">Common</option>
              <option value="Uncommon">Uncommon</option>
              <option value="Rare">Rare</option>
              <option value="Epic">Epic</option>
              <option value="Legendary">Legendary</option>
              <option value="Mythical">Mythical</option>
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className="rounded-lg border border-slate-700/80 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200 focus:border-cyan-500 focus:outline-none"
            >
              <option value="name">Sort: Name (A–Z)</option>
              <option value="id">Sort: ID (Low–High)</option>
              <option value="rarity">Sort: Rarity (High–Low)</option>
              <option value="modded">Sort: Modded First</option>
            </select>

            <label className="ml-auto inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-[11px] text-slate-300">
              <input
                type="checkbox"
                checked={showPro}
                onChange={(e) => setShowPro(e.target.checked)}
                className="accent-cyan-500"
              />
              Show Pro Cosmetics
            </label>
          </div>
        </div>
      </section>

      {/* Paginated Asset Grid */}
      <div className="min-h-0 flex-1 overflow-y-auto pr-1">
        {loading && !catalog ? (
          <div className="flex h-full min-h-[240px] flex-col items-center justify-center gap-2 rounded-xl border border-slate-800 bg-[#111827] text-xs text-slate-400">
            <RefreshCw className="h-5 w-5 animate-spin text-cyan-400" />
            <span>Scanning U3DS bundles and Workshop mods on disk...</span>
          </div>
        ) : filteredAssets.length === 0 ? (
          <div className="flex h-full min-h-[240px] flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-slate-800 bg-[#111827]/70 p-6 text-center text-xs text-slate-400">
            <p className="font-medium text-slate-200">No assets match your current filters.</p>
            <p className="text-[11px] text-slate-500">
              Try clearing your search query, switching sources, or toggling Pro Cosmetics.
            </p>
          </div>
        ) : (
          <div className="space-y-3 pb-2">
            <div className="flex items-center justify-between px-1 text-[11px] text-slate-400">
              <span>
                Showing <strong className="text-slate-200">{visibleAssets.length}</strong> of{' '}
                <strong className="text-slate-200">{filteredAssets.length.toLocaleString()}</strong>{' '}
                matching assets
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {visibleAssets.map((asset) => {
                const rarityClass =
                  RARITY_STYLE[asset.rarity.toLowerCase()] ?? RARITY_STYLE.common;
                const isMod = asset.sourceKind !== 'Vanilla';
                const cmdPreview = buildSpawnCommand(asset, targetPlayer || '<Player>', itemQty);
                const KindIcon =
                  asset.kind === 'Vehicle' ? Car : asset.kind === 'Animal' ? PawPrint : Package;

                return (
                  <div
                    key={asset.key}
                    className="flex flex-col justify-between gap-2.5 rounded-xl border border-slate-800/90 bg-[#111827] p-3.5 transition hover:border-slate-700"
                  >
                    <div className="space-y-2">
                      {/* Header Row */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${
                              asset.kind === 'Vehicle'
                                ? 'border-violet-500/30 bg-violet-500/15 text-violet-300'
                                : asset.kind === 'Animal'
                                  ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
                                  : 'border-cyan-500/30 bg-cyan-500/15 text-cyan-300'
                            }`}
                          >
                            <KindIcon className="h-3.5 w-3.5" />
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              {asset.paintColor && (
                                <span
                                  title={`Paint: ${asset.paintColor}`}
                                  className="inline-block h-2.5 w-2.5 shrink-0 rounded-full border border-white/25"
                                  style={{ backgroundColor: asset.paintColor }}
                                />
                              )}
                              <h4
                                className="truncate text-xs font-semibold text-slate-100"
                                title={asset.name}
                              >
                                {asset.name}
                              </h4>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-400">
                              <span>{asset.assetType}</span>
                              {asset.slot && <span>• {asset.slot}</span>}
                              {asset.size && <span>• {asset.size}</span>}
                            </div>
                          </div>
                        </div>

                        <span
                          className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium ${rarityClass}`}
                        >
                          {asset.rarity}
                        </span>
                      </div>

                      {/* Description */}
                      {asset.description && (
                        <p className="line-clamp-2 text-[11px] leading-relaxed text-slate-400">
                          {asset.description}
                        </p>
                      )}

                      {/* ID / GUID / Source Badges */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        {asset.id !== null && (
                          <button
                            type="button"
                            onClick={() => void handleCopy(String(asset.id), `ID #${asset.id}`)}
                            title="Click to copy numeric ID"
                            className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 font-mono text-[10px] text-cyan-300 hover:border-cyan-500/50"
                          >
                            #{asset.id}
                            {copiedToken === String(asset.id) ? (
                              <Check className="h-2.5 w-2.5 text-emerald-400" />
                            ) : (
                              <Copy className="h-2.5 w-2.5 text-slate-500" />
                            )}
                          </button>
                        )}

                        {asset.guid && (
                          <button
                            type="button"
                            onClick={() => void handleCopy(asset.guid!, 'GUID')}
                            title={`Copy full GUID: ${asset.guid}`}
                            className="inline-flex items-center gap-1 rounded border border-slate-800 bg-slate-950 px-1.5 py-0.5 font-mono text-[10px] text-slate-400 hover:border-slate-600 hover:text-slate-200"
                          >
                            {asset.guid.slice(0, 8)}…
                            {copiedToken === asset.guid ? (
                              <Check className="h-2.5 w-2.5 text-emerald-400" />
                            ) : (
                              <Copy className="h-2.5 w-2.5 text-slate-600" />
                            )}
                          </button>
                        )}

                        <span
                          title={asset.relativePath}
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                            isMod
                              ? 'border-amber-500/35 bg-amber-500/15 text-amber-300'
                              : 'border-slate-800 bg-slate-900 text-slate-400'
                          }`}
                        >
                          {asset.sourceLabel}
                        </span>

                        {asset.isPro && (
                          <span className="rounded border border-rose-500/30 bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-medium text-rose-300">
                            Pro
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-2 border-t border-slate-800/80 pt-2">
                      <button
                        type="button"
                        disabled={!isRunning || asset.isPro}
                        onClick={() => void handleSpawn(asset)}
                        className={`flex-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
                          asset.kind === 'Vehicle'
                            ? 'bg-violet-500 text-white hover:bg-violet-400'
                            : asset.kind === 'Animal'
                              ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                              : 'bg-cyan-500 text-slate-950 hover:bg-cyan-400'
                        }`}
                      >
                        {asset.kind === 'Vehicle'
                          ? 'Spawn Vehicle'
                          : asset.kind === 'Animal'
                            ? 'Spawn Animal'
                            : `Give ×${itemQty}`}
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleCopy(cmdPreview, `command: ${cmdPreview}`)}
                        title={`Copy command: ${cmdPreview}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] font-medium text-slate-300 hover:bg-slate-800 hover:text-white"
                      >
                        <Copy className="h-3 w-3" />
                        Cmd
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {filteredAssets.length > visibleAssets.length && (
              <div className="flex justify-center pt-2">
                <button
                  type="button"
                  onClick={() => setVisibleLimit((prev) => prev + PAGE_SIZE)}
                  className="rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-medium text-slate-200 transition hover:bg-slate-700"
                >
                  Show More ({filteredAssets.length - visibleAssets.length} remaining)
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
