import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  Eraser,
  Search,
  Send,
  TerminalSquare,
} from 'lucide-react';
import type { ConsoleLineEvent, ServerStatus } from '../types/u3ds';

interface ConsolePanelProps {
  instanceName: string;
  status: ServerStatus;
  logs: ConsoleLineEvent[];
  onSendCommand: (cmd: string) => Promise<void>;
  onClearLogs: () => Promise<void>;
}

const QUICK_EXECUTE_COMMANDS = [
  { label: 'Save', cmd: 'save', tone: 'sky' },
  { label: 'Day', cmd: 'day', tone: 'amber' },
  { label: 'Night', cmd: 'night', tone: 'indigo' },
  { label: 'Airdrop', cmd: 'airdrop', tone: 'emerald' },
  { label: 'Players', cmd: 'players', tone: 'slate' },
  { label: 'Shutdown', cmd: 'shutdown', tone: 'rose' },
] as const;

const QUICK_PREFIX_COMMANDS = [
  { label: 'say', prefix: 'say ' },
  { label: 'kick', prefix: 'kick ' },
  { label: 'ban', prefix: 'ban ' },
  { label: 'spy', prefix: 'spy ' },
] as const;

export function ConsolePanel({
  instanceName,
  status,
  logs,
  onSendCommand,
  onClearLogs,
}: ConsolePanelProps) {
  const [search, setSearch] = useState('');
  const [streamFilter, setStreamFilter] = useState<'all' | 'stdout' | 'stderr' | 'command'>('all');
  const [autoScroll, setAutoScroll] = useState(true);
  const [commandInput, setCommandInput] = useState('');
  const [history, setHistory] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState<number>(-1);

  const logEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((entry) => {
      if (streamFilter !== 'all' && entry.stream !== streamFilter) {
        return false;
      }
      if (q && !entry.text.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [logs, search, streamFilter]);

  useEffect(() => {
    if (autoScroll) {
      logEndRef.current?.scrollIntoView({ behavior: 'auto' });
    }
  }, [filteredLogs, autoScroll]);

  const isRunning = status !== 'Offline';

  const submitCommand = async (e: React.FormEvent) => {
    e.preventDefault();
    const cmd = commandInput.trim();
    if (!cmd || !isRunning) return;
    setCommandInput('');
    setHistoryIndex(-1);
    setHistory((prev) => (prev[0] === cmd ? prev : [cmd, ...prev.slice(0, 49)]));
    await onSendCommand(cmd);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowUp') {
      if (history.length === 0) return;
      e.preventDefault();
      const nextIdx = Math.min(historyIndex + 1, history.length - 1);
      setHistoryIndex(nextIdx);
      setCommandInput(history[nextIdx]);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (historyIndex <= 0) {
        setHistoryIndex(-1);
        setCommandInput('');
      } else {
        const nextIdx = historyIndex - 1;
        setHistoryIndex(nextIdx);
        setCommandInput(history[nextIdx]);
      }
    }
  };

  const lineColorClass = (entry: ConsoleLineEvent) => {
    if (entry.level === 'code') {
      return 'bg-cyan-500/10 text-cyan-300 border-l-2 border-cyan-400 pl-2';
    }
    if (entry.stream === 'stderr' || entry.level === 'error') {
      return 'text-rose-400';
    }
    if (entry.level === 'warn') {
      return 'text-amber-300';
    }
    if (entry.stream === 'command' || entry.level === 'command') {
      return 'text-sky-300 font-medium';
    }
    if (entry.stream === 'system' || entry.level === 'system') {
      return 'text-slate-400 italic';
    }
    return 'text-slate-200';
  };

  return (
    <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-slate-800/90 bg-[#0b101b]">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/90 bg-[#111827] px-4 py-2.5">
        <div className="flex items-center gap-2">
          <TerminalSquare className="h-4 w-4 text-cyan-400" />
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
            Live Server Console
          </h3>
          <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-slate-400">
            {filteredLogs.length} lines
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter logs..."
              className="w-44 rounded-md border border-slate-700/80 bg-slate-950/90 py-1 pr-2.5 pl-8 text-xs text-slate-200 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
            />
          </div>

          <select
            value={streamFilter}
            onChange={(e) =>
              setStreamFilter(e.target.value as 'all' | 'stdout' | 'stderr' | 'command')
            }
            className="rounded-md border border-slate-700/80 bg-slate-950/90 px-2.5 py-1 text-xs text-slate-200 focus:border-cyan-500 focus:outline-none"
          >
            <option value="all">All Streams</option>
            <option value="stdout">stdout</option>
            <option value="stderr">stderr</option>
            <option value="command">Commands</option>
          </select>

          <button
            type="button"
            onClick={() => setAutoScroll((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium transition ${
              autoScroll
                ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300'
                : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
            }`}
          >
            <ArrowDownToLine className="h-3.5 w-3.5" />
            Auto-scroll
          </button>

          <button
            type="button"
            onClick={onClearLogs}
            className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white"
          >
            <Eraser className="h-3.5 w-3.5" />
            Clear Log
          </button>
        </div>
      </div>

      {/* Terminal Output */}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3 font-mono text-xs leading-5">
        {filteredLogs.length === 0 ? (
          <div className="flex h-full min-h-[160px] flex-col items-center justify-center text-center text-slate-500">
            <p className="text-xs">
              {logs.length === 0
                ? `No console output yet for "${instanceName}". Click Start to boot the server.`
                : 'No log lines match your current filter.'}
            </p>
          </div>
        ) : (
          <div className="space-y-0.5">
            {filteredLogs.map((entry, idx) => (
              <div
                key={`${entry.timestamp}-${idx}`}
                className={`flex items-start gap-2.5 rounded px-1 py-0.5 break-all whitespace-pre-wrap hover:bg-slate-900/60 ${lineColorClass(entry)}`}
              >
                <span className="shrink-0 select-none text-[11px] text-slate-500">
                  [{entry.timestamp}]
                </span>
                <span className="shrink-0 select-none rounded bg-slate-800/70 px-1 text-[10px] text-slate-400 uppercase">
                  {entry.stream}
                </span>
                <span className="flex-1">{entry.text}</span>
              </div>
            ))}
            <div ref={logEndRef} />
          </div>
        )}
      </div>

      {/* Quick Admin Actions + Stdin Command Bar */}
      <div className="border-t border-slate-800/90 bg-[#111827] px-4 py-2.5 space-y-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[11px] font-medium text-slate-400">Quick actions:</span>
          {QUICK_EXECUTE_COMMANDS.map((item) => (
            <button
              key={item.cmd}
              type="button"
              disabled={!isRunning}
              onClick={() => onSendCommand(item.cmd)}
              className="rounded border border-slate-700/80 bg-slate-800/90 px-2 py-0.5 text-[11px] font-medium text-slate-200 transition hover:border-cyan-500/40 hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {item.label}
            </button>
          ))}
          <span className="mx-1 text-slate-700">|</span>
          {QUICK_PREFIX_COMMANDS.map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => {
                setCommandInput(item.prefix);
                inputRef.current?.focus();
              }}
              className="rounded border border-slate-800 bg-slate-900 px-2 py-0.5 font-mono text-[11px] text-cyan-300 transition hover:border-cyan-500/40 hover:bg-slate-800"
            >
              {item.label}…
            </button>
          ))}
        </div>

        <form onSubmit={submitCommand} className="flex items-center gap-2">
          <div className="relative flex-1">
            <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 font-mono text-xs font-bold text-cyan-400">
              &gt;
            </span>
            <input
              ref={inputRef}
              type="text"
              value={commandInput}
              onChange={(e) => setCommandInput(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={!isRunning}
              placeholder={
                isRunning
                  ? 'Send command to stdin (e.g. say Hello/56/189/248, kick Player/Reason, give Player/363/1, weather storm, day, shutdown)...'
                  : 'Start the server to send console commands...'
              }
              className="w-full rounded-lg border border-slate-700/80 bg-slate-950 py-2 pr-3 pl-7 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
            />
          </div>
          <button
            type="submit"
            disabled={!isRunning || !commandInput.trim()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Send className="h-3.5 w-3.5" />
            Send
          </button>
        </form>
      </div>
    </section>
  );
}
