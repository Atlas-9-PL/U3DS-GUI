import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createDebouncedSaver,
  type AutosaveState,
  type DebouncedSaver,
} from '../lib/debouncedSaver';

export function useDebouncedAutosave<T>(
  saveFn: (payload: T) => Promise<void>,
  resetKey: string,
  delayMs = 600,
) {
  const saveFnRef = useRef(saveFn);
  saveFnRef.current = saveFn;

  const [state, setState] = useState<AutosaveState>({
    status: 'idle',
    lastSavedAt: null,
    errorMessage: null,
  });

  const saverRef = useRef<DebouncedSaver<T> | null>(null);

  if (!saverRef.current) {
    saverRef.current = createDebouncedSaver<T>(
      (payload) => saveFnRef.current(payload),
      {
        delayMs,
        onStateChange: setState,
      },
    );
  }

  useEffect(() => {
    saverRef.current?.reset();
  }, [resetKey]);

  useEffect(() => {
    const saver = saverRef.current;
    return () => {
      saver?.cancel();
    };
  }, []);

  const scheduleSave = useCallback((payload: T) => {
    saverRef.current?.schedule(payload);
  }, []);

  const saveNow = useCallback(async (payload: T) => {
    saverRef.current?.schedule(payload);
    await saverRef.current?.flush();
  }, []);

  const cancelPending = useCallback(() => {
    saverRef.current?.cancel();
  }, []);

  const resetState = useCallback(() => {
    saverRef.current?.reset();
  }, []);

  return {
    ...state,
    scheduleSave,
    saveNow,
    cancelPending,
    resetState,
  };
}
