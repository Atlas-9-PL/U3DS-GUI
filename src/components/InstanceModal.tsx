import { useEffect, useState } from 'react';
import { X } from 'lucide-react';

export type InstanceModalMode =
  | { type: 'create' }
  | { type: 'clone'; source: string }
  | { type: 'rename'; current: string }
  | { type: 'delete'; target: string }
  | null;

interface InstanceModalProps {
  modal: InstanceModalMode;
  onClose: () => void;
  onCreate: (name: string) => Promise<void>;
  onClone: (source: string, target: string, includeWorld: boolean) => Promise<void>;
  onRename: (oldName: string, newName: string) => Promise<void>;
  onDelete: (name: string) => Promise<void>;
}

export function InstanceModal({
  modal,
  onClose,
  onCreate,
  onClone,
  onRename,
  onDelete,
}: InstanceModalProps) {
  const [nameInput, setNameInput] = useState('');
  const [includeWorld, setIncludeWorld] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setError(null);
    setSubmitting(false);
    setIncludeWorld(false);
    if (!modal) {
      setNameInput('');
    } else if (modal.type === 'create') {
      setNameInput('');
    } else if (modal.type === 'clone') {
      setNameInput(`${modal.source}-Copy`);
    } else if (modal.type === 'rename') {
      setNameInput(modal.current);
    }
  }, [modal]);

  if (!modal) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (modal.type === 'create') {
        await onCreate(nameInput);
      } else if (modal.type === 'clone') {
        await onClone(modal.source, nameInput, includeWorld);
      } else if (modal.type === 'rename') {
        await onRename(modal.current, nameInput);
      } else if (modal.type === 'delete') {
        await onDelete(modal.target);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  const title =
    modal.type === 'create'
      ? 'Create New Server Instance'
      : modal.type === 'clone'
        ? `Clone "${modal.source}"`
        : modal.type === 'rename'
          ? `Rename "${modal.current}"`
          : `Delete "${modal.target}"?`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-xl border border-slate-700/80 bg-[#111827] shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
          <h3 className="text-sm font-semibold text-slate-100">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {modal.type === 'delete' ? (
            <p className="text-sm text-slate-300">
              This will permanently delete{' '}
              <code className="rounded bg-slate-800 px-1.5 py-0.5 text-rose-300">
                Servers/{modal.target}/
              </code>{' '}
              including its world save, Commands.dat, Config.txt, and Workshop configuration.
            </p>
          ) : (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Server Profile Folder Name
              </label>
              <input
                type="text"
                autoFocus
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder="e.g. Survival-Alpha"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
              />
              <p className="mt-1.5 text-[11px] text-slate-400">
                Stored under <code>&lt;U3DS_Root&gt;/Servers/&lt;ServerName&gt;/</code>
              </p>
            </div>
          )}

          {modal.type === 'clone' && (
            <label className="flex cursor-pointer items-start justify-between gap-3 rounded-lg border border-slate-800 bg-slate-900/70 p-3 transition hover:border-slate-700">
              <div>
                <div className="text-xs font-semibold text-slate-100">
                  Include world &amp; player saves
                </div>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Leave unchecked to start a fresh world while copying Commands.dat, Config.txt,
                  Workshop mods, and access lists.
                </p>
              </div>
              <input
                type="checkbox"
                checked={includeWorld}
                onChange={(e) => setIncludeWorld(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-cyan-500"
              />
            </label>
          )}

          {error && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className={`rounded-lg px-4 py-2 text-xs font-semibold transition disabled:opacity-50 ${
                modal.type === 'delete'
                  ? 'bg-rose-500 text-white hover:bg-rose-400'
                  : 'bg-cyan-500 text-slate-950 hover:bg-cyan-400'
              }`}
            >
              {submitting
                ? 'Working...'
                : modal.type === 'delete'
                  ? 'Delete Forever'
                  : modal.type === 'clone'
                    ? 'Clone Profile'
                    : modal.type === 'rename'
                      ? 'Rename Profile'
                      : 'Create Profile'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
