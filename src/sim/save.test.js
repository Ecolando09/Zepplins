import { describe, it, expect } from 'vitest';
import { createSaves, pageSaves, SAVE_FORMAT } from './save.js';

const memoryStore = () => {
  const m = new Map();
  return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
};
const appBridge = () => {
  const m = new Map();
  return { m, get: (k) => (m.has(k) ? m.get(k) : null), set: (k, v) => m.set(k, String(v)) };
};

describe('saves', () => {
  it('keeps data in the browser, wrapped with its format', () => {
    const local = memoryStore();
    const s = createSaves({ local });
    expect(s.where).toBe('browser');
    expect(s.store('zepplins.game', { t: 5 })).toBe(true);
    expect(JSON.parse(local.m.get('zepplins.game')).format).toBe(SAVE_FORMAT);
    expect(createSaves({ local }).load('zepplins.game')).toEqual({ t: 5 });
  });
  it('reads the unwrapped saves of earlier milestones', () => {
    const local = memoryStore();
    local.setItem('zepplins.plot', JSON.stringify({ version: 1, course: [] }));
    expect(createSaves({ local }).load('zepplins.plot')).toEqual({ version: 1, course: [] });
  });
  it('inside the app, saves go through the bridge, so the live site and the copy share one career', () => {
    const bridge = appBridge();
    const online = createSaves({ local: memoryStore(), bridge });
    online.store('zepplins.game', { t: 7 });
    const offline = createSaves({ local: memoryStore(), bridge }); // another address, another localStorage
    expect(offline.where).toBe('app');
    expect(offline.load('zepplins.game')).toEqual({ t: 7 });
  });
  it('carries a browser career into the app the first time', () => {
    const local = memoryStore();
    createSaves({ local }).store('zepplins.game', { t: 9 });
    const bridge = appBridge();
    expect(createSaves({ local, bridge }).load('zepplins.game')).toEqual({ t: 9 });
    expect(bridge.m.has('zepplins.game')).toBe(true);
  });
  it('never opens or overwrites a save from a newer version', () => {
    const local = memoryStore();
    const future = JSON.stringify({ format: SAVE_FORMAT + 1, saved: 0, data: { t: 99 } });
    local.setItem('zepplins.game', future);
    const s = createSaves({ local });
    expect(s.load('zepplins.game')).toBe(null);
    expect(s.newer).toEqual({ key: 'zepplins.game', format: SAVE_FORMAT + 1 });
    expect(s.store('zepplins.game', { t: 1 })).toBe(false);
    expect(local.m.get('zepplins.game')).toBe(future);
  });
  it('survives a broken store and junk', () => {
    const local = { getItem: () => '{not json', setItem: () => { throw new Error('full'); } };
    const s = createSaves({ local });
    expect(s.load('zepplins.game')).toBe(null);
    expect(s.store('zepplins.game', {})).toBe(false);
  });
  it('finds the app bridge on the page', () => {
    expect(pageSaves({ localStorage: memoryStore() }).where).toBe('browser');
    expect(pageSaves({ localStorage: memoryStore(), ZepplinsSave: appBridge() }).where).toBe('app');
  });
});
