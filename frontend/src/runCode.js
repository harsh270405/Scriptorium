import { executionApi } from './config';

const POLL_MS = 700;
const GIVE_UP_MS = 90000;
const MAX_FAILED_POLLS = 5;

const wait = (ms, signal) => new Promise((resolve, reject) => {
  const timer = window.setTimeout(resolve, ms);
  signal.addEventListener('abort', () => {
    window.clearTimeout(timer);
    reject(signal.reason);
  }, { once: true });
});

// Queue a run and wait for its output. Errors have messages that can be shown.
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
    if (!response.ok) return submitted.detail || 'Could not queue this run.';
  } catch (error) {
    signal.throwIfAborted();
    throw new Error('Could not reach the execution service.', { cause: error });
  }

  const giveUpAt = Date.now() + GIVE_UP_MS;
  let failures = 0;
  while (Date.now() < giveUpAt) {
    await wait(POLL_MS, signal);
    try {
      const response = await fetch(`${executionApi}/results/${submitted.task_id}/`, { signal });
      if (!response.ok) throw new Error(`Status ${response.status}`);
      const status = await response.json();
      if (status.status !== 'processing') {
        return status.result?.output || 'Execution finished without output.';
      }
      failures = 0;
    } catch (error) {
      signal.throwIfAborted();
      failures += 1;
      if (failures >= MAX_FAILED_POLLS) {
        throw new Error('Lost contact with the execution service.', { cause: error });
      }
    }
  }
  throw new Error('No result after 90 seconds. The worker may be stopped, busy, or still downloading this language for the first time.');
}
