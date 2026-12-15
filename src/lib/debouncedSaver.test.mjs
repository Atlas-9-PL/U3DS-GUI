import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { createDebouncedSaver } from './debouncedSaver.ts';

test('coalesces rapid edits into a single disk write after 600ms', async () => {
  const writes = [];
  const states = [];

  const saver = createDebouncedSaver(
    async (payload) => {
      writes.push(payload);
    },
    {
      delayMs: 600,
      onStateChange: (s) => states.push(s.status),
    },
  );

  // Simulate 10 rapid slider/input changes within ~100ms
  for (let i = 1; i <= 10; i++) {
    saver.schedule({ value: i });
    await sleep(10);
  }

  // Must not have written yet before 600ms elapses
  assert.equal(writes.length, 0);
  assert.equal(saver.getState().status, 'saving');

  // Wait past the 600ms debounce window
  await sleep(660);

  assert.equal(writes.length, 1);
  assert.deepEqual(writes[0], { value: 10 });
  assert.equal(saver.getState().status, 'saved');
  assert.ok(saver.getState().lastSavedAt);
  assert.ok(states.includes('saving'));
  assert.equal(states.at(-1), 'saved');
});

test('transitions to error state with message when save fails', async () => {
  const saver = createDebouncedSaver(
    async () => {
      throw new Error('File is locked by another process');
    },
    { delayMs: 50 },
  );

  saver.schedule({ test: true });
  await sleep(100);

  const st = saver.getState();
  assert.equal(st.status, 'error');
  assert.equal(st.errorMessage, 'File is locked by another process');
});
