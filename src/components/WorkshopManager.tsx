import { useEffect, useRef, useState } from 'react';
import {
  Code2,
  Copy,
  ExternalLink,
  Package,
  Plus,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useDebouncedAutosave } from '../hooks/useDebouncedAutosave';
import { api } from '../lib/tauriApi';
import type { WorkshopDocument } from '../types/u3ds';
import { AutosaveStatusPill } from './AutosaveStatusPill';

interface WorkshopManagerProps {
  instanceName: string;
  doc: WorkshopDocument | null;
  onUpdated: (updated: WorkshopDocument) => void;
  onNotify: (kind: 'success' | 'error', msg: string) => void;
}

export function WorkshopManager({
  instanceName,
  doc,
  onUpdated,
  onNotify,
}: WorkshopManagerProps) {
  const [input, setInput] = useState('');
  const [showRaw, setShowRaw] = useState(false);
  const [rawText, setRawText] = useState(doc?.raw ?? '');
  const [busy, setBusy] = useState(false);

  const lastSavedRawRef = useRef<string | null>(null);

  const autosave = useDebouncedAutosave<string>(
    async (raw) => {
      const updated = await api.saveWorkshopRaw(instanceName, raw);
      lastSavedRawRef.current = updated.raw;
      onUpdated(updated);
    },
    instanceName,
    600,
  );

  useEffect(() => {
    if (doc && doc.raw !== lastSavedRawRef.current) {
      lastSavedRawRef.current = doc.raw;
      setRawText(doc.raw);
    }
  }, [doc, instanceName]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    setBusy(true);
    try {
      const updated = await api.addWorkshopItems(instanceName, input);
      lastSavedRawRef.current = updated.raw;
      setRawText(updated.raw);
      setInput('');
      onUpdated(updated);
      onNotify('success', 'Workshop ID(s) autosaved to WorkshopDownloadConfig.json');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async (id: number) => {
    setBusy(true);
    try {
      const updated = await api.removeWorkshopItem(instanceName, id);
      lastSavedRawRef.current = updated.raw;
      setRawText(updated.raw);
      onUpdated(updated);
      onNotify('success', `Removed Workshop ID ${id}`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRawChange = (nextRaw: string) => {
    setRawText(nextRaw);
    autosave.scheduleSave(nextRaw);
  };

  const fileIds = doc?.fileIds ?? [];
  const extraKeys = doc?.extraKeys ?? [];

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-slate-800/90 bg-[#111827]">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-5 py-3.5">
        <div>
          <h3 className="text-sm font-semibold text-slate-100">
            Steam Workshop Manager (WorkshopDownloadConfig.json)
          </h3>
          <p className="text-xs text-slate-400">
            Paste numeric Workshop IDs or full{' '}
            <code className="text-cyan-300">steamcommunity.com/sharedfiles/filedetails/?id=...</code>{' '}
            URLs. Changes autosave atomically.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <AutosaveStatusPill
            status={autosave.status}
            lastSavedAt={autosave.lastSavedAt}
            errorMessage={autosave.errorMessage}
          />
          <button
            type="button"
            onClick={() => setShowRaw((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
              showRaw
                ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300'
                : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Code2 className="h-3.5 w-3.5" />
            {showRaw ? 'List View' : 'Raw JSON'}
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-5">
        {showRaw ? (
          <div className="mx-auto flex max-w-4xl flex-col gap-3">
            <textarea
              value={rawText}
              onChange={(e) => handleRawChange(e.target.value)}
              spellCheck={false}
              className="min-h-[420px] w-full rounded-xl border border-slate-800 bg-slate-950 p-4 font-mono text-xs leading-6 text-slate-100 focus:border-cyan-500 focus:outline-none"
            />
          </div>
        ) : (
          <div className="mx-auto max-w-4xl space-y-5">
            {/* Add Input */}
            <form onSubmit={handleAdd} className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Paste Workshop ID (e.g. 2136497468) or full Steam Workshop URL..."
                className="flex-1 rounded-lg border border-slate-700/80 bg-slate-950 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={busy || !input.trim()}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-cyan-500 px-5 py-2.5 text-xs font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Plus className="h-4 w-4" />
                Add Workshop Item
              </button>
            </form>

            {/* Preserved Extra Keys Info */}
            {extraKeys.length > 0 && (
              <div className="flex items-center gap-2 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-200">
                <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" />
                <span>
                  Non-destructive sync active — preserving {extraKeys.length} existing config keys (
                  {extraKeys.slice(0, 4).join(', ')}
                  {extraKeys.length > 4 ? ', ...' : ''}).
                </span>
              </div>
            )}

            {/* File_IDs List */}
            <div className="rounded-xl border border-slate-800 bg-slate-950/50">
              <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2.5">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                  Subscribed File_IDs ({fileIds.length})
                </span>
              </div>

              {fileIds.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  No Workshop mods or maps configured yet. Paste a Workshop ID or Steam URL above.
                </div>
              ) : (
                <ul className="divide-y divide-slate-800/80">
                  {fileIds.map((id, idx) => {
                    const steamUrl = `https://steamcommunity.com/sharedfiles/filedetails/?id=${id}`;
                    return (
                      <li
                        key={id}
                        className="flex items-center justify-between gap-3 px-4 py-3 transition hover:bg-slate-900/60"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-slate-800 font-mono text-[11px] text-slate-400">
                            {idx + 1}
                          </span>
                          <Package className="h-4 w-4 shrink-0 text-cyan-400" />
                          <div className="min-w-0">
                            <div className="font-mono text-sm font-semibold text-slate-100">
                              {id}
                            </div>
                            <div className="truncate text-[11px] text-slate-400">{steamUrl}</div>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard.writeText(String(id));
                              onNotify('success', `Copied ID ${id}`);
                            }}
                            title="Copy ID"
                            className="rounded-md border border-slate-700/80 bg-slate-900 p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                          <a
                            href={steamUrl}
                            target="_blank"
                            rel="noreferrer"
                            title="Open on Steam Workshop"
                            className="rounded-md border border-slate-700/80 bg-slate-900 p-1.5 text-slate-300 hover:bg-slate-800 hover:text-cyan-300"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleRemove(id)}
                            title="Remove Workshop ID"
                            className="inline-flex items-center gap-1 rounded-md border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-xs font-medium text-rose-300 transition hover:bg-rose-500/20"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Remove
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
