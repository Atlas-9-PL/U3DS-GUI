import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Code2,
  Search,
  Sliders,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import {
  ALL_CONFIG_SCHEMA_KEYS,
  CONFIG_CATEGORIES,
  type ConfigCategoryId,
  type ConfigFieldSchema,
} from '../data/configSchema';
import { useDebouncedAutosave } from '../hooks/useDebouncedAutosave';
import { api } from '../lib/tauriApi';
import type {
  ConfigAuditReport,
  ConfigDocument,
  ConfigFieldUpdate,
} from '../types/u3ds';
import { AutosaveStatusPill } from './AutosaveStatusPill';

interface ConfigEditorProps {
  instanceName: string;
  doc: ConfigDocument | null;
  auditReport: ConfigAuditReport | null;
  onSaved: (updated: ConfigDocument) => void;
  onNotify: (kind: 'success' | 'error', msg: string) => void;
}

type ConfigSavePayload =
  | { kind: 'fields'; updates: ConfigFieldUpdate[]; baseRaw: string }
  | { kind: 'raw'; raw: string };

export function ConfigEditor({
  instanceName,
  doc,
  auditReport,
  onSaved,
  onNotify,
}: ConfigEditorProps) {
  const [activeCategory, setActiveCategory] = useState<ConfigCategoryId | 'raw'>('networking');
  const [search, setSearch] = useState('');
  const [pendingValues, setPendingValues] = useState<Record<string, string>>({});
  const [rawText, setRawText] = useState(doc?.raw ?? '');
  const [autoFixing, setAutoFixing] = useState(false);

  const docRef = useRef<ConfigDocument | null>(doc);
  const activeCatRef = useRef(activeCategory);
  const lastSavedRawRef = useRef<string | null>(null);
  docRef.current = doc;
  activeCatRef.current = activeCategory;

  const autosave = useDebouncedAutosave<ConfigSavePayload>(
    async (payload) => {
      const updated =
        payload.kind === 'raw'
          ? await api.saveConfigRaw(instanceName, payload.raw)
          : await api.saveConfigUpdates(instanceName, payload.updates, payload.baseRaw);
      lastSavedRawRef.current = updated.raw;
      docRef.current = updated;
      if (activeCatRef.current !== 'raw') {
        setRawText(updated.raw);
      } else {
        setPendingValues(updated.values);
      }
      onSaved(updated);
    },
    instanceName,
    600,
  );

  useEffect(() => {
    if (!doc) return;
    if (doc.raw !== lastSavedRawRef.current) {
      lastSavedRawRef.current = doc.raw;
      setPendingValues(doc.values);
      setRawText(doc.raw);
    }
  }, [doc, instanceName]);

  const currentCategory = CONFIG_CATEGORIES.find((c) => c.id === activeCategory);

  const visibleFields = useMemo(() => {
    if (!currentCategory) return [];
    const q = search.trim().toLowerCase();
    if (!q) return currentCategory.fields;
    return currentCategory.fields.filter(
      (f) =>
        f.key.toLowerCase().includes(q) ||
        f.label.toLowerCase().includes(q) ||
        f.description.toLowerCase().includes(q),
    );
  }, [currentCategory, search]);

  if (!doc) {
    return (
      <div className="rounded-xl border border-slate-800 bg-[#111827] p-8 text-center text-sm text-slate-400">
        Loading Config.txt...
      </div>
    );
  }

  const presentSet = new Set(doc.presentKeys.map((k) => k.toLowerCase()));

  const setFieldValue = (key: string, val: string) => {
    setPendingValues((prev) => {
      const next = { ...prev, [key]: val };
      const base = docRef.current;
      if (base) {
        const updates: ConfigFieldUpdate[] = [];
        for (const field of ALL_CONFIG_SCHEMA_KEYS) {
          const cur = next[field.key];
          const orig = base.values[field.key];
          if (cur !== undefined && cur !== orig) {
            updates.push({ sectionPath: [], key: field.key, value: cur });
          }
        }
        if (updates.length > 0) {
          autosave.scheduleSave({
            kind: 'fields',
            updates,
            baseRaw: base.raw,
          });
        }
      }
      return next;
    });
  };

  const handleRawChange = (nextRaw: string) => {
    setRawText(nextRaw);
    autosave.scheduleSave({ kind: 'raw', raw: nextRaw });
  };

  const handlePopulateMissing = async () => {
    autosave.cancelPending();
    setAutoFixing(true);
    try {
      const updated = await api.populateMissingConfigKeys(instanceName);
      lastSavedRawRef.current = updated.raw;
      setPendingValues(updated.values);
      setRawText(updated.raw);
      autosave.resetState();
      onSaved(updated);
      onNotify('success', 'Populated missing Config.txt keys as defaults');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : String(err));
    } finally {
      setAutoFixing(false);
    }
  };

  const handleMigrateLegacyJson = async () => {
    autosave.cancelPending();
    setAutoFixing(true);
    try {
      const updated = await api.migrateLegacyConfigJson(instanceName);
      lastSavedRawRef.current = updated.raw;
      setPendingValues(updated.values);
      setRawText(updated.raw);
      autosave.resetState();
      onSaved(updated);
      onNotify('success', 'Migrated legacy Config.json to modern flat Config.txt');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : String(err));
    } finally {
      setAutoFixing(false);
    }
  };

  const missingCount = auditReport?.missingConfigKeys.length ?? 0;
  const totalCount = auditReport?.totalConfigSchemaKeys ?? ALL_CONFIG_SCHEMA_KEYS.length;

  const renderFieldCard = (field: ConfigFieldSchema) => {
    const val = pendingValues[field.key] ?? '';
    const orig = doc.values[field.key] ?? '';
    const modified = pendingValues[field.key] !== undefined && val !== orig;
    const isBlankDefault = val.trim() === '';
    const isPresentInFile = presentSet.has(field.key.toLowerCase());

    return (
      <div
        key={field.key}
        className={`rounded-xl border p-3.5 transition ${
          modified
            ? 'border-cyan-500/50 bg-cyan-950/20'
            : 'border-slate-800 bg-slate-900/60'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium text-slate-100">{field.label}</span>
            {field.side && (
              <span
                className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                  field.side === 'PvP'
                    ? 'bg-rose-500/20 text-rose-300'
                    : 'bg-emerald-500/20 text-emerald-300'
                }`}
              >
                {field.side}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {isBlankDefault && (
              <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-slate-300 ring-1 ring-slate-700">
                {isPresentInFile ? 'Default (Inherit)' : 'Missing -> Inherit'}
              </span>
            )}
            <code className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-cyan-300">
              {field.key}
            </code>
          </div>
        </div>

        <p className="mt-1 text-xs text-slate-400">{field.description}</p>

        {field.type === 'boolean' ? (
          <div className="mt-2.5 flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-950 p-1">
            {(
              [
                { label: 'Default (Inherit)', val: '' },
                { label: 'True', val: 'true' },
                { label: 'False', val: 'false' },
              ] as const
            ).map((opt) => {
              const normalized = val.trim().toLowerCase();
              const active =
                opt.val === ''
                  ? normalized !== 'true' && normalized !== 'false'
                  : normalized === opt.val;
              return (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => setFieldValue(field.key, opt.val)}
                  className={`flex-1 rounded-md px-2 py-1 text-xs font-medium transition ${
                    active
                      ? opt.val === 'true'
                        ? 'bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-500/40'
                        : opt.val === 'false'
                          ? 'bg-rose-500/25 text-rose-200 ring-1 ring-rose-500/40'
                          : 'bg-slate-700 text-slate-100'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="mt-2.5 flex items-center gap-1.5">
            <input
              type={field.type === 'number' ? 'number' : 'text'}
              step={field.step}
              min={field.min}
              max={field.max}
              value={val}
              onChange={(e) => setFieldValue(field.key, e.target.value)}
              placeholder="Default (Inherit)"
              className="min-w-0 flex-1 rounded-lg border border-slate-700/80 bg-slate-950 px-3 py-1.5 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
            />
            {!isBlankDefault && (
              <button
                type="button"
                onClick={() => setFieldValue(field.key, '')}
                title="Clear to Default (Inherit)"
                className="rounded-lg border border-slate-700/80 bg-slate-950 p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-slate-800/90 bg-[#111827]">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-5 py-3.5">
        <div>
          <h3 className="text-sm font-semibold text-slate-100">
            Config.txt Gameplay &amp; Network Tweaks (3.25.8.0+ Schema)
          </h3>
          <p className="text-xs text-slate-400">
            Changes autosave atomically (600ms debounce) while preserving{' '}
            <code>&gt;</code>, <code>//</code>, and <code>#</code> comments.
          </p>
        </div>

        <AutosaveStatusPill
          status={autosave.status}
          lastSavedAt={autosave.lastSavedAt}
          errorMessage={autosave.errorMessage}
        />
      </div>

      {/* Config Health Check & Auto-Repair Banner */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/90 bg-[#0b101b] px-5 py-2.5">
        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          {auditReport?.hasLegacyConfigJson && doc.format === 'legacy_json' ? (
            <>
              <AlertTriangle className="h-4 w-4 text-amber-400" />
              <span className="text-amber-200">
                Legacy <code>Config.json</code> detected without <code>Config.txt</code>. U3DS
                converts on first boot, or you can migrate now.
              </span>
            </>
          ) : missingCount > 0 ? (
            <>
              <AlertTriangle className="h-4 w-4 text-amber-400" />
              <span className="text-amber-200">
                Schema Check: <strong>{missingCount}</strong> optional{' '}
                <code>Config.txt</code> keys not present in file ({totalCount - missingCount}/
                {totalCount} present)
              </span>
            </>
          ) : (
            <>
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              <span className="text-emerald-200">
                Schema Check: All {totalCount} Config.txt keys present ({doc.format} format)
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          {auditReport?.hasLegacyConfigJson && doc.format === 'legacy_json' && (
            <button
              type="button"
              onClick={handleMigrateLegacyJson}
              disabled={autoFixing}
              className="inline-flex items-center gap-1.5 rounded-lg border border-violet-500/40 bg-violet-500/20 px-3 py-1 text-xs font-semibold text-violet-200 transition hover:bg-violet-500/30 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Migrate Config.json → Config.txt
            </button>
          )}
          {missingCount > 0 && (
            <button
              type="button"
              onClick={handlePopulateMissing}
              disabled={autoFixing}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/20 px-3 py-1 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/30 disabled:opacity-50"
            >
              <Wrench className="h-3.5 w-3.5" />
              {autoFixing ? 'Populating...' : 'Populate Missing Keys (as Defaults)'}
            </button>
          )}
        </div>
      </div>

      {/* Category Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 bg-[#0d121c] px-5 py-2.5">
        <div className="flex flex-wrap items-center gap-1">
          {CONFIG_CATEGORIES.map((cat) => {
            const active = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategory(cat.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                  active
                    ? 'bg-cyan-500/20 text-cyan-300 ring-1 ring-cyan-500/40'
                    : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                }`}
              >
                <Sliders className="h-3 w-3" />
                {cat.label}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setActiveCategory('raw')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
              activeCategory === 'raw'
                ? 'bg-violet-500/20 text-violet-300 ring-1 ring-violet-500/40'
                : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
            }`}
          >
            <Code2 className="h-3 w-3" />
            Raw Config.txt
          </button>
        </div>

        {activeCategory !== 'raw' && (
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter keys in tab..."
              className="w-44 rounded-lg border border-slate-700/80 bg-slate-950 py-1 pr-2.5 pl-8 text-xs text-slate-200 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
            />
          </div>
        )}
      </div>

      {/* Body */}
      <div className="min-h-0 flex-1 overflow-y-auto p-5">
        {activeCategory === 'raw' ? (
          <div className="flex h-full flex-col">
            <textarea
              value={rawText}
              onChange={(e) => handleRawChange(e.target.value)}
              spellCheck={false}
              className="min-h-[440px] w-full flex-1 rounded-xl border border-slate-800 bg-slate-950 p-4 font-mono text-xs leading-6 text-slate-100 focus:border-violet-500 focus:outline-none"
            />
          </div>
        ) : (
          <div className="mx-auto max-w-5xl space-y-4">
            {currentCategory && (
              <p className="text-xs text-slate-400">
                {currentCategory.description} ({visibleFields.length} keys)
              </p>
            )}

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {visibleFields.map(renderFieldCard)}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
