export type AutosaveStatus = 'idle' | 'saving' | 'saved' | 'error';

export interface AutosaveState {
  status: AutosaveStatus;
  lastSavedAt: string | null;
  errorMessage: string | null;
}

export interface DebouncedSaver<T> {
  schedule: (payload: T) => void;
  flush: () => Promise<void>;
  cancel: () => void;
  reset: () => void;
  getState: () => AutosaveState;
}

function formatClock(date = new Date()): string {
  return date.toTimeString().slice(0, 8);
}

export function createDebouncedSaver<T>(
  saveFn: (payload: T) => Promise<void>,
  options?: {
    delayMs?: number;
    onStateChange?: (state: AutosaveState) => void;
  },
): DebouncedSaver<T> {
  const delayMs = options?.delayMs ?? 600;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pendingPayload: T | undefined;
  let hasPending = false;
  let seq = 0;

  let state: AutosaveState = {
    status: 'idle',
    lastSavedAt: null,
    errorMessage: null,
  };

  const setState = (next: AutosaveState) => {
    state = next;
    options?.onStateChange?.(next);
  };

  const execute = async () => {
    if (!hasPending) return;
    const payload = pendingPayload as T;
    hasPending = false;
    pendingPayload = undefined;
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }

    const mySeq = ++seq;
    setState({
      status: 'saving',
      lastSavedAt: state.lastSavedAt,
      errorMessage: null,
    });

    try {
      await saveFn(payload);
      if (mySeq === seq && !hasPending) {
        setState({
          status: 'saved',
          lastSavedAt: formatClock(),
          errorMessage: null,
        });
      }
    } catch (err) {
      if (mySeq === seq) {
        setState({
          status: 'error',
          lastSavedAt: state.lastSavedAt,
          errorMessage: err instanceof Error ? err.message : String(err),
        });
      }
    }
  };

  return {
    schedule(payload: T) {
      pendingPayload = payload;
      hasPending = true;
      seq += 1;
      if (timer !== null) {
        clearTimeout(timer);
      }
      setState({
        status: 'saving',
        lastSavedAt: state.lastSavedAt,
        errorMessage: null,
      });
      timer = setTimeout(() => {
        timer = null;
        void execute();
      }, delayMs);
    },

    async flush() {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      await execute();
    },

    cancel() {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      hasPending = false;
      pendingPayload = undefined;
      seq += 1;
    },

    reset() {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      hasPending = false;
      pendingPayload = undefined;
      seq += 1;
      setState({
        status: 'idle',
        lastSavedAt: null,
        errorMessage: null,
      });
    },

    getState() {
      return state;
    },
  };
}
