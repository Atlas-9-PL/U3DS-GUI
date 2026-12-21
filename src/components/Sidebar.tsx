import {
  Compass,
  Copy,
  Download,
  FileCode2,
  FolderCog,
  Package,
  Pencil,
  Plus,
  Puzzle,
  Server,
  Terminal,
  Trash2,
  Users,
} from 'lucide-react';
import type { NavTab, ServerInstanceInfo, ServerStatus } from '../types/u3ds';

interface SidebarProps {
  instances: ServerInstanceInfo[];
  selectedInstance: string | null;
  activeTab: NavTab;
  mockMode: boolean;
  onlinePlayerCount: number;
  onSelectInstance: (name: string) => void;
  onSelectTab: (tab: NavTab) => void;
  onOpenCreate: () => void;
  onOpenClone: (name: string) => void;
  onOpenRename: (name: string) => void;
  onOpenDelete: (name: string) => void;
}

const STATUS_DOT: Record<ServerStatus, string> = {
  Offline: 'bg-slate-500',
  Starting: 'bg-amber-400 animate-pulse',
  Online: 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.75)]',
  Stopping: 'bg-orange-400 animate-pulse',
};

const NAV_ITEMS: { id: NavTab; label: string; icon: typeof Terminal; hint: string }[] = [
  { id: 'console', label: 'Console & Network', icon: Terminal, hint: 'Live logs, Server Code & SDR' },
  { id: 'players', label: 'Players & Admin', icon: Users, hint: 'Live roster, items & world' },
  { id: 'explorer', label: 'Asset Explorer', icon: Compass, hint: 'All items, vehicles & mods' },
  { id: 'plugins', label: 'Plugins', icon: Puzzle, hint: 'RocketMod & OpenMod' },
  { id: 'commands', label: 'Commands.dat', icon: FileCode2, hint: 'Startup rules & GSLT' },
  { id: 'config', label: 'Config.txt', icon: FolderCog, hint: 'Fake IP & gameplay tweaks' },
  { id: 'workshop', label: 'Workshop Mods', icon: Package, hint: 'WorkshopDownloadConfig.json' },
];

export function Sidebar({
  instances,
  selectedInstance,
  activeTab,
  mockMode,
  onlinePlayerCount,
  onSelectInstance,
  onSelectTab,
  onOpenCreate,
  onOpenClone,
  onOpenRename,
  onOpenDelete,
}: SidebarProps) {
  return (
    <aside className="flex h-full w-72 shrink-0 flex-col border-r border-slate-800/80 bg-[#0d121c]">
      {/* Brand */}
      <div className="flex items-center gap-3 border-b border-slate-800/80 px-4 py-4">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-cyan-500/30 bg-cyan-500/10 text-cyan-400">
          <Server className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h1 className="truncate text-sm font-semibold tracking-tight text-slate-100">
              U3DS Manager
            </h1>
            {mockMode && (
              <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-300 ring-1 ring-amber-500/30">
                MOCK
              </span>
            )}
          </div>
          <p className="truncate text-[11px] text-slate-400">AppID 1110390 • Zero-Port-Forward</p>
        </div>
      </div>

      {/* Instances Section */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className="flex items-center justify-between px-4 pt-4 pb-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Server Instances ({instances.length})
          </span>
          <button
            type="button"
            onClick={onOpenCreate}
            title="Create New Server Profile"
            className="inline-flex items-center gap-1 rounded-md border border-cyan-500/30 bg-cyan-500/10 px-2 py-1 text-xs font-medium text-cyan-300 transition hover:bg-cyan-500/20"
          >
            <Plus className="h-3.5 w-3.5" />
            New
          </button>
        </div>

        <div className="flex-1 space-y-1 overflow-y-auto px-2.5 pb-3">
          {instances.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-800 bg-slate-900/40 p-4 text-center">
              <p className="text-xs text-slate-400">No server instances found.</p>
              <button
                type="button"
                onClick={onOpenCreate}
                className="mt-2 inline-flex items-center gap-1 rounded-md bg-cyan-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-cyan-400"
              >
                <Plus className="h-3.5 w-3.5" />
                Create Server
              </button>
            </div>
          ) : (
            instances.map((inst) => {
              const active = inst.name === selectedInstance;
              return (
                <div
                  key={inst.name}
                  className={`group rounded-lg border px-3 py-2.5 transition ${
                    active
                      ? 'border-cyan-500/40 bg-slate-800/75 shadow-sm'
                      : 'border-transparent bg-transparent hover:border-slate-800 hover:bg-slate-900/60'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => onSelectInstance(inst.name)}
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                    >
                      <span
                        className={`h-2.5 w-2.5 shrink-0 rounded-full ${STATUS_DOT[inst.status]}`}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium text-slate-100">
                          {inst.name}
                        </div>
                        <div className="truncate text-[11px] text-slate-400">
                          {inst.map || 'PEI'} •{' '}
                          {inst.hostingMode === 'InternetServer' ? 'Fake IP' : 'Server Code'}
                        </div>
                      </div>
                    </button>

                    <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition group-hover:opacity-100">
                      <button
                        type="button"
                        onClick={() => onOpenClone(inst.name)}
                        title="Clone Instance"
                        className="rounded p-1 text-slate-400 hover:bg-slate-700/70 hover:text-slate-100"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenRename(inst.name)}
                        title="Rename Instance"
                        className="rounded p-1 text-slate-400 hover:bg-slate-700/70 hover:text-slate-100"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenDelete(inst.name)}
                        title="Delete Instance"
                        className="rounded p-1 text-slate-400 hover:bg-rose-500/20 hover:text-rose-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Navigation Links */}
        <div className="border-t border-slate-800/80 px-2.5 py-3">
          <div className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Instance Control
          </div>
          <nav className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition ${
                    isActive
                      ? 'bg-cyan-500/15 text-cyan-300 ring-1 ring-cyan-500/30'
                      : 'text-slate-300 hover:bg-slate-800/60 hover:text-slate-100'
                  }`}
                >
                  <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-cyan-400' : 'text-slate-400'}`} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold">{item.label}</span>
                      {item.id === 'players' && onlinePlayerCount > 0 && (
                        <span className="rounded-full bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                          {onlinePlayerCount}
                        </span>
                      )}
                    </div>
                    <div className="truncate text-[10px] text-slate-400">{item.hint}</div>
                  </div>
                </button>
              );
            })}
          </nav>
        </div>
      </div>

      {/* SteamCMD & Global Settings Footer */}
      <div className="border-t border-slate-800/80 p-2.5">
        <button
          type="button"
          onClick={() => onSelectTab('steamcmd')}
          className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition ${
            activeTab === 'steamcmd'
              ? 'bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/30'
              : 'bg-slate-900/60 text-slate-300 hover:bg-slate-800/80 hover:text-slate-100'
          }`}
        >
          <Download className="h-4 w-4 shrink-0 text-sky-400" />
          <div className="min-w-0">
            <div className="truncate text-xs font-semibold">SteamCMD & Settings</div>
            <div className="truncate text-[10px] text-slate-400">
              Install AppID 1110390 • Paths
            </div>
          </div>
        </button>
      </div>
    </aside>
  );
}
