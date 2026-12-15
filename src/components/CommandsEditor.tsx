import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Code2,
  FileSliders,
  Plus,
  Shield,
  Trash2,
  Users,
} from 'lucide-react';
import {
  COMMANDS_BOOLEAN_FLAGS_META,
  OFFICIAL_AND_CURATED_MAPS,
  PERSPECTIVE_OPTIONS,
  SERVER_MODES,
} from '../data/configSchema';
import { useDebouncedAutosave } from '../hooks/useDebouncedAutosave';
import { api } from '../lib/tauriApi';
import type {
  AuxDatFiles,
  CommandsDocument,
  CommandsForm,
  ConfigAuditReport,
} from '../types/u3ds';
import { AutosaveStatusPill } from './AutosaveStatusPill';

interface CommandsEditorProps {
  instanceName: string;
  doc: CommandsDocument | null;
  auxFiles: AuxDatFiles | null;
  auditReport: ConfigAuditReport | null;
  onSaved: (updated: CommandsDocument) => void;
  onAuxUpdated: (updated: AuxDatFiles) => void;
  onNotify: (kind: 'success' | 'error', msg: string) => void;
}

type CommandsSavePayload =
  | { kind: 'form'; form: CommandsForm; baseRaw: string }
  | { kind: 'raw'; raw: string };

export function CommandsEditor({
  instanceName,
  doc,
  auxFiles,
  auditReport,
  onSaved,
  onAuxUpdated,
  onNotify,
}: CommandsEditorProps) {
  const [viewMode, setViewMode] = useState<'form' | 'raw' | 'access'>('form');
  const [form, setForm] = useState<CommandsForm | null>(doc?.form ?? null);
  const [raw, setRaw] = useState<string>(doc?.raw ?? '');

  const rawRef = useRef(raw);
  const viewModeRef = useRef(viewMode);
  const lastExternalRawRef = useRef<string | null>(null);
  rawRef.current = raw;
  viewModeRef.current = viewMode;

  const [auxInputs, setAuxInputs] = useState({
    admins: '',
    whitelist: '',
    blacklist: '',
  });
  const [auxSaving, setAuxSaving] = useState<string | null>(null);

  const autosave = useDebouncedAutosave<CommandsSavePayload>(
    async (payload) => {
      const updated =
        payload.kind === 'form'
          ? await api.saveCommandsForm(instanceName, payload.form, payload.baseRaw)
          : await api.saveCommandsRaw(instanceName, payload.raw);
      lastExternalRawRef.current = updated.raw;
      rawRef.current = updated.raw;
      if (viewModeRef.current === 'form') {
        setRaw(updated.raw);
      } else if (viewModeRef.current === 'raw') {
        setForm(updated.form);
      }
      onSaved(updated);
    },
    instanceName,
    600,
  );

  useEffect(() => {
    if (!doc) return;
    if (doc.raw !== lastExternalRawRef.current) {
      lastExternalRawRef.current = doc.raw;
      setForm(doc.form);
      setRaw(doc.raw);
    }
  }, [doc, instanceName]);

  if (!form) {
    return (
      <div className="rounded-xl border border-slate-800 bg-[#111827] p-8 text-center text-sm text-slate-400">
        Loading Commands.dat...
      </div>
    );
  }

  const isKnownMap = OFFICIAL_AND_CURATED_MAPS.includes(
    form.map as (typeof OFFICIAL_AND_CURATED_MAPS)[number],
  );

  const switchView = async (target: 'form' | 'raw' | 'access') => {
    if (target === viewMode) return;
    if (target === 'raw') {
      const preview = await api.previewCommandsRaw(raw, form);
      setRaw(preview.raw);
      setViewMode('raw');
    } else if (target === 'form' && viewMode === 'raw') {
      const reparsed = parseCommandsLocally(raw);
      setForm(reparsed);
      setViewMode('form');
    } else {
      setViewMode(target);
    }
  };

  const updateForm = <K extends keyof CommandsForm>(key: K, value: CommandsForm[K]) => {
    setForm((prev) => {
      if (!prev) return prev;
      const next = { ...prev, [key]: value };
      autosave.scheduleSave({ kind: 'form', form: next, baseRaw: rawRef.current });
      return next;
    });
  };

  const handleRawChange = (nextRaw: string) => {
    setRaw(nextRaw);
    autosave.scheduleSave({ kind: 'raw', raw: nextRaw });
  };

  const handleAddAuxEntry = async (kind: 'admins' | 'whitelist' | 'blacklist') => {
    const val = auxInputs[kind].trim();
    if (!val || !auxFiles) return;
    const current = auxFiles[kind].entries;
    if (current.includes(val)) {
      onNotify('error', `'${val}' is already listed in ${auxFiles[kind].name}.`);
      return;
    }
    setAuxSaving(kind);
    try {
      const updated = await api.saveAuxDatFile(instanceName, kind, [...current, val]);
      onAuxUpdated(updated);
      setAuxInputs((prev) => ({ ...prev, [kind]: '' }));
      onNotify('success', `Autosaved ${updated[kind].name}`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : String(err));
    } finally {
      setAuxSaving(null);
    }
  };

  const handleRemoveAuxEntry = async (
    kind: 'admins' | 'whitelist' | 'blacklist',
    entry: string,
  ) => {
    if (!auxFiles) return;
    setAuxSaving(kind);
    try {
      const next = auxFiles[kind].entries.filter((e) => e !== entry);
      const updated = await api.saveAuxDatFile(instanceName, kind, next);
      onAuxUpdated(updated);
      onNotify('success', `Autosaved ${updated[kind].name}`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : String(err));
    } finally {
      setAuxSaving(null);
    }
  };

  const missingRecs = auditReport?.missingRecommendedCommands ?? [];

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-slate-800/90 bg-[#111827]">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-5 py-3.5">
        <div>
          <h3 className="text-sm font-semibold text-slate-100">
            Commands.dat &amp; Server Access Lists
          </h3>
          <p className="text-xs text-slate-400">
            Changes autosave atomically (600ms debounce) with rolling <code>.bak</code> backup.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <AutosaveStatusPill
            status={autosave.status}
            lastSavedAt={autosave.lastSavedAt}
            errorMessage={autosave.errorMessage}
          />

          <div className="flex rounded-lg border border-slate-700/80 bg-slate-900 p-0.5">
            <button
              type="button"
              onClick={() => switchView('form')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition ${
                viewMode === 'form'
                  ? 'bg-cyan-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <FileSliders className="h-3.5 w-3.5" />
              Form View
            </button>
            <button
              type="button"
              onClick={() => switchView('raw')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition ${
                viewMode === 'raw'
                  ? 'bg-cyan-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Code2 className="h-3.5 w-3.5" />
              Raw Text
            </button>
            <button
              type="button"
              onClick={() => switchView('access')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition ${
                viewMode === 'access'
                  ? 'bg-cyan-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              Access Lists
            </button>
          </div>
        </div>
      </div>

      {/* Recommended Commands Audit Strip */}
      {missingRecs.length > 0 && viewMode !== 'access' && (
        <div className="flex items-center gap-2 border-b border-amber-500/30 bg-amber-500/10 px-5 py-2 text-xs text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
          <span>
            Recommended directives missing from <code>Commands.dat</code>:{' '}
            <strong className="font-mono">{missingRecs.join(', ')}</strong>. Set them below to
            autosave.
          </span>
        </div>
      )}

      {/* Body */}
      <div className="min-h-0 flex-1 overflow-y-auto p-5">
        {viewMode === 'form' ? (
          <div className="mx-auto max-w-5xl space-y-6">
            {/* Standalone Boolean Flags Panel */}
            <section className="rounded-xl border border-slate-800 bg-[#0d121c] p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Shield className="h-4 w-4 text-cyan-400" />
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                    Server Mode &amp; Flags (Standalone Keywords)
                  </h4>
                </div>
                <span className="text-[11px] text-slate-400">
                  Written as bare line when enabled; omitted cleanly when disabled
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {COMMANDS_BOOLEAN_FLAGS_META.map((flag) => {
                  const enabled = form[flag.field];
                  return (
                    <label
                      key={flag.keyword}
                      className={`flex cursor-pointer items-start justify-between gap-3 rounded-lg border p-3 transition ${
                        enabled
                          ? 'border-cyan-500/50 bg-cyan-500/10'
                          : 'border-slate-800 bg-slate-900/60 hover:border-slate-700'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-slate-100">
                            {flag.label}
                          </span>
                          <code className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-cyan-300">
                            {flag.keyword}
                          </code>
                        </div>
                        <p className="mt-1 text-[11px] leading-4 text-slate-400">
                          {flag.description}
                        </p>
                      </div>
                      <input
                        type="checkbox"
                        checked={enabled}
                        onChange={(e) => updateForm(flag.field, e.target.checked)}
                        className="mt-0.5 h-4 w-4 shrink-0 accent-cyan-500"
                      />
                    </label>
                  );
                })}
              </div>
            </section>

            {/* Group 1: Identity & Access */}
            <section className="space-y-3">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Identity &amp; Access
              </h4>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Server Name (<code className="text-cyan-400">Name</code>)
                  </label>
                  <input
                    type="text"
                    value={form.name}
                    onChange={(e) => updateForm('name', e.target.value)}
                    placeholder="My Unturned Server"
                    className="w-full rounded-lg border border-slate-700/80 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-cyan-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Map (<code className="text-cyan-400">Map</code>)
                  </label>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <select
                      value={isKnownMap ? form.map : '__custom__'}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '__custom__') {
                          updateForm('map', isKnownMap ? '' : form.map);
                        } else {
                          updateForm('map', val);
                        }
                      }}
                      className="w-full shrink-0 rounded-lg border border-slate-700/80 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-cyan-500 focus:outline-none sm:w-40"
                    >
                      {OFFICIAL_AND_CURATED_MAPS.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                      <option value="__custom__">Custom Map...</option>
                    </select>
                    <input
                      type="text"
                      value={form.map}
                      onChange={(e) => updateForm('map', e.target.value)}
                      placeholder="Map name or Workshop map"
                      className="min-w-0 flex-1 rounded-lg border border-slate-700/80 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-cyan-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Max Players (<code className="text-cyan-400">Maxplayers</code>)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={256}
                    value={form.maxplayers ?? ''}
                    onChange={(e) =>
                      updateForm(
                        'maxplayers',
                        e.target.value === '' ? null : Math.max(1, Number(e.target.value)),
                      )
                    }
                    placeholder="24"
                    className="w-full rounded-lg border border-slate-700/80 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-cyan-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Queue Size (<code className="text-cyan-400">Queue_Size</code>)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={128}
                    value={form.queueSize ?? ''}
                    onChange={(e) =>
                      updateForm(
                        'queueSize',
                        e.target.value === '' ? null : Math.max(0, Number(e.target.value)),
                      )
                    }
                    placeholder="Optional (e.g. 8)"
                    className="w-full rounded-lg border border-slate-700/80 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-cyan-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Join Password (<code className="text-cyan-400">Password</code>)
                  </label>
                  <input
                    type="text"
                    value={form.password}
                    onChange={(e) => updateForm('password', e.target.value)}
                    placeholder="Leave blank for open access"
                    className="w-full rounded-lg border border-slate-700/80 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-cyan-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Owner Steam64 ID (<code className="text-cyan-400">Owner</code>)
                  </label>
                  <input
                    type="text"
                    value={form.owner}
                    onChange={(e) => updateForm('owner', e.target.value)}
                    placeholder="76561198000000000"
                    className="w-full rounded-lg border border-slate-700/80 bg-slate-950 px-3 py-2 font-mono text-sm text-slate-100 focus:border-cyan-500 focus:outline-none"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Welcome Message (<code className="text-cyan-400">Welcome</code>)
                  </label>
                  <input
                    type="text"
                    value={form.welcome}
                    onChange={(e) => updateForm('welcome', e.target.value)}
                    placeholder="Welcome to our Unturned server!"
                    className="w-full rounded-lg border border-slate-700/80 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-cyan-500 focus:outline-none"
                  />
                </div>
              </div>
            </section>

            {/* Group 2: Rules & World */}
            <section className="space-y-3">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Rules &amp; World
              </h4>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Difficulty Mode (<code className="text-cyan-400">Mode</code>)
                  </label>
                  <select
                    value={form.mode}
                    onChange={(e) => updateForm('mode', e.target.value)}
                    className="w-full rounded-lg border border-slate-700/80 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-cyan-500 focus:outline-none"
                  >
                    <option value="">Default (Normal)</option>
                    {SERVER_MODES.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Camera Perspective (<code className="text-cyan-400">Perspective</code>)
                  </label>
                  <select
                    value={form.perspective}
                    onChange={(e) => updateForm('perspective', e.target.value)}
                    className="w-full rounded-lg border border-slate-700/80 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-cyan-500 focus:outline-none"
                  >
                    <option value="">Default (Both)</option>
                    {PERSPECTIVE_OPTIONS.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Day/Night Cycle Seconds (<code className="text-cyan-400">Cycle</code>)
                  </label>
                  <input
                    type="number"
                    min={60}
                    value={form.cycle ?? ''}
                    onChange={(e) =>
                      updateForm(
                        'cycle',
                        e.target.value === '' ? null : Math.max(1, Number(e.target.value)),
                      )
                    }
                    placeholder="3600 (default)"
                    className="w-full rounded-lg border border-slate-700/80 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-cyan-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Structure Decay Seconds (<code className="text-cyan-400">Decay</code>)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={form.decay ?? ''}
                    onChange={(e) =>
                      updateForm(
                        'decay',
                        e.target.value === '' ? null : Math.max(0, Number(e.target.value)),
                      )
                    }
                    placeholder="Optional (e.g. 604800)"
                    className="w-full rounded-lg border border-slate-700/80 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-cyan-500 focus:outline-none"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Starter Loadout (<code className="text-cyan-400">Loadout</code>)
                  </label>
                  <input
                    type="text"
                    value={form.loadout}
                    onChange={(e) => updateForm('loadout', e.target.value)}
                    placeholder="SkillsetID/ItemID/ItemID... (e.g. 255/15/16/81)"
                    className="w-full rounded-lg border border-slate-700/80 bg-slate-950 px-3 py-2 font-mono text-sm text-slate-100 focus:border-cyan-500 focus:outline-none"
                  />
                </div>
              </div>
            </section>

            {/* Group 3: Networking & Moderation */}
            <section className="space-y-3">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Networking &amp; Moderation
              </h4>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Port (<code className="text-cyan-400">Port</code>)
                  </label>
                  <input
                    type="number"
                    min={1024}
                    max={65535}
                    value={form.port ?? ''}
                    onChange={(e) =>
                      updateForm(
                        'port',
                        e.target.value === '' ? null : Number(e.target.value),
                      )
                    }
                    placeholder="27015"
                    className="w-full rounded-lg border border-slate-700/80 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-cyan-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Bind IP (<code className="text-cyan-400">Bind</code>)
                  </label>
                  <input
                    type="text"
                    value={form.bind}
                    onChange={(e) => updateForm('bind', e.target.value)}
                    placeholder="0.0.0.0"
                    className="w-full rounded-lg border border-slate-700/80 bg-slate-950 px-3 py-2 font-mono text-sm text-slate-100 focus:border-cyan-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Chat Cooldown Seconds (<code className="text-cyan-400">Chatrate</code>)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={form.chatrate ?? ''}
                    onChange={(e) =>
                      updateForm(
                        'chatrate',
                        e.target.value === '' ? null : Math.max(0, Number(e.target.value)),
                      )
                    }
                    placeholder="Optional (e.g. 2)"
                    className="w-full rounded-lg border border-slate-700/80 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-cyan-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Max Ping Timeout (<code className="text-cyan-400">Timeout</code>)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={form.timeout ?? ''}
                    onChange={(e) =>
                      updateForm(
                        'timeout',
                        e.target.value === '' ? null : Math.max(0, Number(e.target.value)),
                      )
                    }
                    placeholder="Optional (e.g. 500)"
                    className="w-full rounded-lg border border-slate-700/80 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-cyan-500 focus:outline-none"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Vote Kick Rule (<code className="text-cyan-400">Votify</code>)
                  </label>
                  <input
                    type="text"
                    value={form.votify}
                    onChange={(e) => updateForm('votify', e.target.value)}
                    placeholder="<Y/N> <PassCooldown> <FailCooldown> <Duration> <Percentage> <MinPlayers> (e.g. Y 60 30 30 0.6 3)"
                    className="w-full rounded-lg border border-slate-700/80 bg-slate-950 px-3 py-2 font-mono text-sm text-slate-100 focus:border-cyan-500 focus:outline-none"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Game Server Login Token (<code className="text-cyan-400">GSLT</code>)
                  </label>
                  <input
                    type="text"
                    value={form.gslt}
                    onChange={(e) => updateForm('gslt', e.target.value)}
                    placeholder="Token from steamcommunity.com/dev/managegameservers (AppID 304930)"
                    className="w-full rounded-lg border border-slate-700/80 bg-slate-950 px-3 py-2 font-mono text-sm text-slate-100 focus:border-cyan-500 focus:outline-none"
                  />
                </div>
              </div>
            </section>
          </div>
        ) : viewMode === 'raw' ? (
          <div className="flex h-full flex-col">
            <textarea
              value={raw}
              onChange={(e) => handleRawChange(e.target.value)}
              spellCheck={false}
              className="min-h-[460px] w-full flex-1 rounded-xl border border-slate-800 bg-slate-950 p-4 font-mono text-xs leading-6 text-slate-100 focus:border-cyan-500 focus:outline-none"
            />
          </div>
        ) : (
          <div className="mx-auto grid max-w-5xl grid-cols-1 gap-4 lg:grid-cols-3">
            {(
              [
                {
                  kind: 'admins',
                  title: 'Admins.dat',
                  desc: 'Steam64 IDs granted server administrator privileges.',
                  placeholder: 'Add Steam64 ID...',
                },
                {
                  kind: 'whitelist',
                  title: 'Whitelist.dat',
                  desc: 'Allowed Steam64 IDs when Whitelisted flag is enabled.',
                  placeholder: 'Add Steam64 ID...',
                },
                {
                  kind: 'blacklist',
                  title: 'Blacklist.dat',
                  desc: 'Banned Steam64 IDs or ban records blocked from joining.',
                  placeholder: 'Add Steam64 ID / rule...',
                },
              ] as const
            ).map((cfg) => {
              const entries = auxFiles?.[cfg.kind]?.entries ?? [];
              return (
                <div
                  key={cfg.kind}
                  className="flex flex-col rounded-xl border border-slate-800 bg-[#0d121c] p-4"
                >
                  <div className="mb-3">
                    <div className="flex items-center justify-between">
                      <h4 className="font-mono text-sm font-semibold text-slate-100">
                        {cfg.title}
                      </h4>
                      <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-cyan-300">
                        {entries.length}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-400">{cfg.desc}</p>
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleAddAuxEntry(cfg.kind);
                    }}
                    className="mb-3 flex gap-1.5"
                  >
                    <input
                      type="text"
                      value={auxInputs[cfg.kind]}
                      onChange={(e) =>
                        setAuxInputs((prev) => ({ ...prev, [cfg.kind]: e.target.value }))
                      }
                      placeholder={cfg.placeholder}
                      className="min-w-0 flex-1 rounded-lg border border-slate-700/80 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={auxSaving === cfg.kind || !auxInputs[cfg.kind].trim()}
                      className="inline-flex items-center gap-1 rounded-lg bg-cyan-500 px-2.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-40"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add
                    </button>
                  </form>

                  <div className="flex-1 space-y-1.5 overflow-y-auto">
                    {entries.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-slate-800 p-4 text-center text-xs text-slate-500">
                        Empty list
                      </div>
                    ) : (
                      entries.map((entry) => (
                        <div
                          key={entry}
                          className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900/70 px-2.5 py-1.5"
                        >
                          <span className="truncate font-mono text-xs text-slate-200">
                            {entry}
                          </span>
                          <button
                            type="button"
                            disabled={auxSaving === cfg.kind}
                            onClick={() => void handleRemoveAuxEntry(cfg.kind, entry)}
                            className="rounded p-1 text-slate-400 hover:bg-rose-500/20 hover:text-rose-300"
                            title="Remove"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function parseCommandsLocally(raw: string): CommandsForm {
  const form: CommandsForm = {
    name: '',
    password: '',
    maxplayers: null,
    queueSize: null,
    welcome: '',
    owner: '',
    map: '',
    mode: '',
    perspective: '',
    cycle: null,
    decay: null,
    loadout: '',
    port: null,
    bind: '',
    gslt: '',
    chatrate: null,
    timeout: null,
    votify: '',
    pve: false,
    cheats: false,
    whitelisted: false,
    gold: false,
    hideAdmins: false,
    filter: false,
  };

  const flagOn = (v: string) => v.toLowerCase() !== 'false' && v !== '0';

  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('#')) continue;
    const ws = trimmed.search(/\s/);
    const key = (ws === -1 ? trimmed : trimmed.slice(0, ws)).toLowerCase();
    const val = ws === -1 ? '' : trimmed.slice(ws).trim();

    if (key === 'name') form.name = val;
    else if (key === 'password') form.password = val;
    else if (key === 'maxplayers' && val && !Number.isNaN(Number(val)))
      form.maxplayers = Number(val);
    else if (key === 'queue_size' && val && !Number.isNaN(Number(val)))
      form.queueSize = Number(val);
    else if (key === 'welcome') form.welcome = val;
    else if (key === 'owner') form.owner = val;
    else if (key === 'map') form.map = val;
    else if (key === 'mode' && val) form.mode = val;
    else if (key === 'perspective' && val) form.perspective = val;
    else if (key === 'cycle' && val && !Number.isNaN(Number(val))) form.cycle = Number(val);
    else if (key === 'decay' && val && !Number.isNaN(Number(val))) form.decay = Number(val);
    else if (key === 'loadout') form.loadout = val;
    else if (key === 'port' && val && !Number.isNaN(Number(val))) form.port = Number(val);
    else if (key === 'bind') form.bind = val;
    else if (key === 'gslt') form.gslt = val;
    else if (key === 'chatrate' && val && !Number.isNaN(Number(val)))
      form.chatrate = Number(val);
    else if (key === 'timeout' && val && !Number.isNaN(Number(val))) form.timeout = Number(val);
    else if (key === 'votify') form.votify = val;
    else if (key === 'pve') form.pve = flagOn(val);
    else if (key === 'cheats') form.cheats = flagOn(val);
    else if (key === 'whitelisted') form.whitelisted = flagOn(val);
    else if (key === 'gold') form.gold = flagOn(val);
    else if (key === 'hide_admins') form.hideAdmins = flagOn(val);
    else if (key === 'filter') form.filter = flagOn(val);
  }
  return form;
}
