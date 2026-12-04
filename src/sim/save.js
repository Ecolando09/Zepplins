// Saves (plan sections 7 and 12). Every saved thing is kept under a key starting "zepplins." with
// the save format it was written in:
//   { format, saved: <ms since 1970>, data }
// On the website the store is the browser's localStorage. Inside the phone or PSG1 app it is the
// app's own storage, through a small bridge the app puts on the page (window.ZepplinsSave, with
// get(key) and set(key, text)): the live site and the copy of the game inside the app are
// different addresses to the browser and would otherwise keep two careers.
//
// A copy of the game never opens a save written by a newer version (a higher format): it leaves
// it alone, does not write over it, and says the game needs updating.
//
// No DOM here beyond the two stores handed in, so it runs in Node for tests.

/** Bump when a save from this version could not be read by the one before. */
export const SAVE_FORMAT = 1;

/**
 * local: something like localStorage (getItem, setItem), or null.
 * bridge: the app's store (get, set), or null on the website.
 */
export function createSaves({ local = null, bridge = null } = {}) {
  let newer = null; // { key, format } when a save from a newer version was found

  const read = (key) => {
    try {
      if (bridge) {
        const v = bridge.get(key);
        if (v != null && v !== '') return v;
        // first time in the app: carry over a career played on this page before the bridge
        const old = local?.getItem(key);
        if (old) bridge.set(key, old);
        return old ?? null;
      }
      return local?.getItem(key) ?? null;
    } catch { return null; }
  };
  const write = (key, text) => {
    try {
      if (bridge) bridge.set(key, text);
      else local?.setItem(key, text);
      return true;
    } catch { return false; } // private browsing, or the store is full: not kept
  };

  return {
    /** Where saves go: 'app' or 'browser'. */
    get where() { return bridge ? 'app' : 'browser'; },
    /** Set when a newer version's save was found: nothing is written until the game is updated. */
    get newer() { return newer; },
    /** The data saved under key, or null (nothing saved, unreadable, or from a newer version). */
    load(key) {
      const text = read(key);
      if (!text) return null;
      let v;
      try { v = JSON.parse(text); } catch { return null; }
      if (!v || typeof v !== 'object') return null;
      // saves from milestones 3 and 4 were the data itself, with no wrapper
      if (!('format' in v && 'data' in v)) return v;
      if (v.format > SAVE_FORMAT) { newer = { key, format: v.format }; return null; }
      return v.data;
    },
    /** Save data under key. Returns false when it was not kept. */
    store(key, data) {
      if (newer) return false;
      return write(key, JSON.stringify({ format: SAVE_FORMAT, saved: Date.now(), data }));
    },
  };
}

/** The saves for this page: through the app's bridge when there is one. */
export function pageSaves(win = globalThis) {
  let local = null;
  try { local = win.localStorage || null; } catch { /* storage switched off */ }
  const b = win.ZepplinsSave;
  const bridge = b && typeof b.get === 'function' && typeof b.set === 'function' ? b : null;
  return createSaves({ local, bridge });
}
