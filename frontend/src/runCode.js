import { executionApi } from './config';

// Check often at first, because most programs finish within a second.
const QUICK_POLL_MS = 250;
const QUICK_POLLS = 12;
const POLL_MS = 700;
const GIVE_UP_MS = 180000;
const MAX_FAILED_POLLS = 5;

const wait = (ms, signal) => new Promise((resolve, reject) => {
  const timer = window.setTimeout(resolve, ms);
  signal.addEventListener('abort', () => {
    window.clearTimeout(timer);
    reject(signal.reason);
  }, { once: true });
});

/**
 * Run `{ language, code, inputs }` and wait for `{ problem, output, runs }`.
 * See execute_code in execution/runner/tasks.py for what these hold.
 * Errors have messages that can be shown.
 */
export async function runCode(job, signal) {
  let submitted;
  try {
    const response = await fetch(`${executionApi}/execute/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(job),
      signal,
    });
    submitted = await response.json();
  } catch (error) {
    signal.throwIfAborted();
    throw new Error('Could not reach the execution service.', { cause: error });
  }
  if (!submitted.task_id) throw new Error(submitted.detail || 'Could not queue this run.');

  const giveUpAt = Date.now() + GIVE_UP_MS;
  let failures = 0;
  for (let polls = 0; Date.now() < giveUpAt; polls += 1) {
    await wait(polls < QUICK_POLLS ? QUICK_POLL_MS : POLL_MS, signal);
    try {
      const response = await fetch(`${executionApi}/results/${submitted.task_id}/`, { signal });
      if (!response.ok) throw new Error(`Status ${response.status}`);
      const { status, result } = await response.json();
      if (status === 'done') return result;
      failures = 0;
    } catch (error) {
      signal.throwIfAborted();
      failures += 1;
      if (failures >= MAX_FAILED_POLLS) {
        throw new Error('Lost contact with the execution service.', { cause: error });
      }
    }
  }
  throw new Error('No result after 3 minutes. The worker may be stopped, or still downloading this language for the first time.');
}
