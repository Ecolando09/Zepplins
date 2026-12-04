// PSG1 mode and walking menus with a gamepad (plan section 12).
//
// PSG1 mode is always on in the PSG1 app's own build (vite build --mode psg1). On the website it
// comes on by itself when the PSG1's built-in controller ("psg1_gamepad") is used, so opening the
// game in the PSG1's browser and pressing a button is all it takes. It lays the screen out for
// a small, nearly square page: the globe fills it, the instruments shrink to a strip along the
// bottom, and the helm and the officers' slate open one at a time over the globe.
//
// PadNav moves a highlight between the buttons of whatever panel the pad has opened, with the
// D-pad; A presses, B leaves. It is Lego Sky's PadNav (src/psg1.js in Ecolando09/Airplane-Game),
// the owner's own code, trimmed to what Zepplins needs.

let on = false;
const listeners = new Set();
export const isPsg1 = () => on;
export const isPsg1Pad = (gp) => /psg1/i.test(gp?.id || '');

/** Switch the page into PSG1 mode (once; there is no going back without a reload). */
export function enablePsg1() {
  if (on) return;
  on = true;
  document.body.classList.add('psg1');
  for (const f of listeners) f();
}
export const onPsg1 = (f) => { listeners.add(f); if (on) f(); };

/** The app shell's virtual pad (the PSG1 app passes its built-in buttons here), in the browser's standard order. */
export function installAppPad(win = window) {
  win.zepplinsPad = {
    id: 'psg1_gamepad (app bridge)', index: 0, connected: true, mapping: 'standard', t: -1e9, app: false,
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
    set(buttons, axes, app) {
      if (app) this.app = true;
      (buttons || []).forEach((v, i) => this.buttons[i] && Object.assign(this.buttons[i], { pressed: v > 0.5, value: v }));
      (axes || []).forEach((v, i) => { this.axes[i] = v; });
      this.t = performance.now();
    },
  };
  return win.zepplinsPad;
}

// ------------------------------------------------------------------ menu navigation (any gamepad)
const FOCUSABLE = 'button, summary, input, select, [tabindex="0"]';

function visible(el) {
  if (el.disabled || el.closest('[hidden]')) return false;
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  const st = getComputedStyle(el);
  return st.visibility !== 'hidden' && st.display !== 'none' && st.pointerEvents !== 'none';
}

export class PadNav {
  /** @param getRoot () => the element whose buttons can be reached, or null */
  constructor(getRoot) {
    this.getRoot = getRoot;
    this.current = null;
    this.root = null;
  }

  items() {
    const root = this.getRoot();
    if (!root) return [];
    return [...root.querySelectorAll(FOCUSABLE)].filter(visible);
  }

  /** Highlight an element (or nothing). */
  focus(el) {
    this.current?.classList.remove('padfocus');
    this.current = el || null;
    if (!el) return;
    el.classList.add('padfocus');
    // text boxes only get the highlight: focusing them would pop up the touch keyboard
    if (el.tagName === 'INPUT' && el.type !== 'checkbox') document.activeElement?.blur();
    else el.focus({ preventScroll: true });
    el.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }

  /** Call every frame: picks a highlight when the panel changes (the big button first). */
  sync() {
    const root = this.getRoot();
    if (root !== this.root) {
      this.root = root;
      if (!root) return this.focus(null);
      const first = root.querySelector('.big.go:not([hidden]):not([disabled])');
      this.focus(first && visible(first) ? first : this.items()[0]);
    } else if (this.current && (!this.current.isConnected || !visible(this.current))) {
      this.focus(this.items()[0]);
    }
  }

  /** Move the highlight: dx, dy in -1..1 (one of them zero). */
  move(dx, dy) {
    const items = this.items();
    if (!items.length) return;
    if (!this.current || !items.includes(this.current)) return this.focus(items[0]);
    const a = this.current.getBoundingClientRect();
    const ax = a.left + a.width / 2;
    const ay = a.top + a.height / 2;
    const cands = [];
    for (const el of items) {
      if (el === this.current) continue;
      const b = el.getBoundingClientRect();
      const bx = b.left + b.width / 2;
      const by = b.top + b.height / 2;
      const along = dx ? (bx - ax) * dx : (by - ay) * dy;
      const edge = dx ? (dx > 0 ? b.left - a.right : a.left - b.right) : (dy > 0 ? b.top - a.bottom : a.top - b.bottom);
      if (along <= 4 || edge < -Math.min(a.width, a.height) * 0.6) continue;
      cands.push({ el, b, bx, by, along, edge: Math.max(0, edge) });
    }
    if (!cands.length) return;
    let best;
    if (dy) {
      // up / down: always the next row, then the nearest sideways in it
      const row = Math.min(...cands.map((c) => c.edge)) + 8;
      const side = (c) => Math.max(0, c.b.left - a.right, a.left - c.b.right) * 4 + Math.abs(c.bx - ax);
      best = cands.filter((c) => c.edge <= row).sort((p, q) => side(p) - side(q))[0];
    } else {
      const score = (c) => c.along + Math.abs(c.by - ay) * 2.5;
      best = cands.sort((p, q) => score(p) - score(q))[0];
    }
    this.focus(best.el);
  }

  /** Press the highlighted element. */
  press() {
    const el = this.current;
    if (!el || !visible(el)) return false;
    if (el.tagName === 'INPUT' && el.type !== 'checkbox') { el.focus(); return true; }
    el.click();
    return true;
  }
}
