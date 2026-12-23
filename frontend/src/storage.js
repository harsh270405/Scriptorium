// What this browser remembers. Browsers can refuse storage, for example when it
// is full, and then things are simply forgotten when the tab closes.
const PREFIX = 'scriptorium:';

export const load = (key) => {
  try {
    return JSON.parse(localStorage.getItem(PREFIX + key));
  } catch {
    return null;
  }
};

export const save = (key, value) => {
  try {
    // Removed first, so that a refusal doesn't leave an outdated copy behind.
    localStorage.removeItem(PREFIX + key);
    if (value !== null) localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch { /* Not remembered. */ }
};

/** Every saved key that starts with `start`, without that start. */
export const savedKeys = (start) => {
  try {
    return Object.keys(localStorage)
      .filter((key) => key.startsWith(PREFIX + start))
      .map((key) => key.slice((PREFIX + start).length));
  } catch {
    return [];
  }
};
