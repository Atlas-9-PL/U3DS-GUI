import { AlertCircle, CheckCircle2, Clock, Loader2 } from 'lucide-react';
import type { AutosaveStatus } from '../lib/debouncedSaver';

interface AutosaveStatusPillProps {
  status: AutosaveStatus;
  lastSavedAt: string | null;
  errorMessage: string | null;
}

export function AutosaveStatusPill({
  status,
  lastSavedAt,
  errorMessage,
}: AutosaveStatusPillProps) {
  if (status === 'saving') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-1 text-[11px] font-medium text-cyan-200">
        <Loader2 className="h-3 w-3 animate-spin text-cyan-400" />
        Saving...
      </span>
    );
  }

  if (status === 'saved') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-medium text-emerald-200">
        <CheckCircle2 className="h-3 w-3 text-emerald-400" />
        Saved {lastSavedAt ?? ''}
      </span>
    );
  }

  if (status === 'error') {
    return (
      <span
        title={errorMessage ?? 'Failed to save configuration'}
        className="inline-flex cursor-help items-center gap-1.5 rounded-full border border-rose-500/45 bg-rose-500/15 px-2.5 py-1 text-[11px] font-medium text-rose-200"
      >
        <AlertCircle className="h-3 w-3 text-rose-400" />
        Save Error
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-700/80 bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-slate-400">
      <Clock className="h-3 w-3 text-slate-500" />
      Autosave ready
    </span>
  );
}
