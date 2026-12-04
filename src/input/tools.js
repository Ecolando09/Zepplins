// The plotting tools (plan section 3), behind one small set of actions that the mouse, touch and
// the gamepad all use: press, move, release, hover, secondary (delete what is there) and cancel,
// each at a screen point. The gamepad's point is the crosshair in the middle of the screen.
import { distance, initialHeading } from '../sim/geo.js';
import { nearestLeg } from '../sim/plot.js';
import { SHIPS, START_SHIP } from '../sim/data/ships.js';

export const TOOLS = [
  { id: 'hand', name: 'Hand', key: 'Space' },
  { id: 'pencil', name: 'Course pencil', key: 'W' },
  { id: 'ruler', name: 'Ruler', key: 'R' },
  { id: 'compass', name: 'Compass', key: 'C' },
  { id: 'protractor', name: 'Protractor', key: 'P' },
  { id: 'pin', name: 'Pin', key: 'M' },
  { id: 'rubber', name: 'Rubber', key: 'E' },
];

const TOL = { mouse: 10, touch: 22, pad: 18 }; // how near (px) counts as "on" something
const MOVE = { mouse: 6, touch: 10, pad: 6 }; // how far (px) a press moves before it is a drag

/**
 * globe, plot, overlay from their modules; places: [{ name, lat, lon, kind }] for snapping.
 * onChange() is called whenever something needs drawing; onPin(id) when a pin wants a note.
 */
export function createTools({ globe, plot, overlay, places = [], onChange = () => {}, onPin = () => {} }) {
  const ship = SHIPS[START_SHIP];
  let tool = 'pencil';
  let rhumb = false;
  let active = null; // the press in progress
  let draft = null; // a mark being drawn (also between the clicks of a click-click measurement)
  let hot = null; // what is under the pointer
  let ghost = null; // where the next waypoint would go
  let snap = null; // { p, name } the point the pointer has snapped to
  let lastSrc = 'mouse';
  const listeners = new Set();
  const changed = () => { onChange(); for (const f of listeners) f(); };

  /** The globe position at a screen point, snapped to a waypoint, pin or place when close. */
  function at(x, y, src, { skipWaypoint = -1 } = {}) {
    const tol = TOL[src];
    snap = null;
    const hit = overlay.hitTest(x, y, tol);
    if (hit?.kind === 'waypoint' && hit.index !== skipWaypoint) {
      const p = plot.course[hit.index];
      snap = { p, name: '' };
      return p;
    }
    if (hit?.kind === 'ship' && hit.at) {
      snap = { p: hit.at, name: 'The ship' };
      return hit.at;
    }
    if (hit?.kind === 'mark') {
      const m = plot.mark(hit.id);
      if (m?.kind === 'pin') { snap = { p: m.at, name: m.note || '' }; return m.at; }
    }
    // towns only when close enough in that their names are printed
    const nm = globe.nmAcross();
    let best = null;
    for (const pl of places) {
      if (pl.kind !== 'capital' && pl.kind !== 'city' && nm > 1500) continue;
      if (pl.kind !== 'capital' && nm > 4000) continue;
      const s = globe.project(pl);
      if (!s.front) continue;
      const d = Math.hypot(s.x - x, s.y - y);
      if (d <= tol && (!best || d < best.d)) best = { d, pl };
    }
    if (best) {
      const p = { lat: best.pl.lat, lon: best.pl.lon };
      snap = { p, name: best.pl.name };
      return p;
    }
    return globe.pick(x, y);
  }

  const movedFrom = (a, x, y, src) => Math.hypot(a.x - x, a.y - y) > MOVE[src];

  function commitDraft() {
    if (!draft) return;
    const d = draft;
    draft = null;
    const big = d.kind === 'ruler' ? d.b && distance(d.a, d.b) > 0.5
      : d.kind === 'compass' ? d.radius > 0.5
        : d.kind === 'bearing' ? distance(d.from, d.to) > 0.5
          : d.kind === 'protractor' ? d.a && d.b : true;
    if (big) plot.addMark(d);
  }

  function updateDraft(p) {
    if (!draft || !p) return;
    if (draft.kind === 'ruler') draft.b = p;
    else if (draft.kind === 'compass') { draft.radius = distance(draft.centre, p); draft.brg = initialHeading(draft.centre, p); }
    else if (draft.kind === 'bearing') draft.to = p;
    else if (draft.kind === 'protractor') { if (draft.waiting === 'a') draft.a = p; else if (draft.waiting === 'b') draft.b = p; }
  }

  // ---------------------------------------------------------------- actions
  function press(x, y, src) {
    lastSrc = src;
    const p = at(x, y, src);
    if (tool === 'hand' || !p) { active = { type: 'pan', x, y }; return; }
    const hit = overlay.hitTest(x, y, TOL[src]);
    if (tool === 'pencil') {
      if (hit?.kind === 'waypoint') {
        plot.beginDrag();
        active = { type: 'move-wp', index: hit.index, x, y };
      } else if (hit?.kind === 'leg') {
        // pressing on a leg puts a new waypoint into it, which can then be dragged
        const raw = globe.pick(x, y);
        const on = nearestLeg(plot.course, raw, (TOL[src] * 2) / globe.pxPerNm())?.at || raw;
        plot.beginDrag();
        const index = plot.addWaypoint(on, hit.index);
        active = { type: 'move-wp', index, x, y, inserted: true };
      } else {
        active = { type: 'add', x, y, p };
      }
    } else if (tool === 'ruler') {
      if (draft?.kind === 'ruler') { draft.b = p; commitDraft(); active = { type: 'done' }; }
      else { draft = { kind: 'ruler', a: p, b: null, rhumb }; active = { type: 'draw', x, y }; }
    } else if (tool === 'compass') {
      if (draft?.kind === 'compass') { updateDraft(p); commitDraft(); active = { type: 'done' }; }
      else { draft = { kind: 'compass', centre: p, radius: 0, brg: 90 }; active = { type: 'draw', x, y }; }
    } else if (tool === 'protractor') {
      if (draft?.kind === 'protractor') {
        if (draft.waiting === 'a') { draft.a = p; draft.waiting = 'b'; draft.b = p; }
        else { draft.b = p; delete draft.waiting; commitDraft(); }
        active = { type: 'done' };
      } else { draft = { kind: 'protractor', vertex: p }; active = { type: 'draw', x, y }; }
    } else if (tool === 'pin') {
      active = { type: 'pin', x, y, p };
    } else if (tool === 'rubber') {
      active = { type: 'rub', x, y };
    }
    changed();
  }

  function move(x, y, src) {
    lastSrc = src;
    if (!active) return hover(x, y, src);
    const a = active;
    if (a.type === 'pan') {
      if (src !== 'pad') globe.drag(x - a.x, y - a.y);
      a.x = x; a.y = y;
    } else if ((a.type === 'add' || a.type === 'pin' || a.type === 'rub') && src !== 'pad' && movedFrom(a, x, y, src)) {
      // a press that moves off is a drag of the globe, not a click
      globe.drag(x - a.x, y - a.y);
      active = { type: 'pan', x, y };
    } else if (a.type === 'move-wp') {
      const p = at(x, y, src, { skipWaypoint: a.index });
      if (p) plot.moveWaypoint(a.index, p);
    } else if (a.type === 'draw') {
      const p = at(x, y, src);
      if (!a.moved && movedFrom(a, x, y, src)) a.moved = true;
      if (a.moved && p) {
        if (draft?.kind === 'protractor' && !draft.waiting) draft = { kind: 'bearing', from: draft.vertex, to: p };
        updateDraft(p);
      }
    }
    changed();
  }

  function release(x, y, src) {
    lastSrc = src;
    const a = active;
    active = null;
    if (!a) return;
    if (a.type === 'add') {
      const p = src === 'pad' ? at(x, y, src) : a.p;
      if (p) plot.addWaypoint(p);
    } else if (a.type === 'pin') {
      const p = src === 'pad' ? at(x, y, src) : a.p;
      if (p) {
        const n = plot.marks.filter((m) => m.kind === 'pin').length + 1;
        const id = plot.addMark({ kind: 'pin', at: p, note: src === 'pad' ? `Pin ${n}` : '' });
        if (src !== 'pad') onPin(id);
      }
    } else if (a.type === 'rub') {
      rubAt(x, y, src);
    } else if (a.type === 'move-wp') {
      plot.endDrag();
    } else if (a.type === 'draw') {
      if (a.moved) commitDraft();
      else if (draft?.kind === 'protractor') { draft.waiting = 'a'; draft.a = draft.vertex; }
      // otherwise the draft waits for its second click, following the pointer
    }
    hover(x, y, src);
  }

  function rubAt(x, y, src) {
    const hit = overlay.hitTest(x, y, TOL[src]);
    if (!hit) return false;
    if (hit.kind === 'waypoint') plot.deleteWaypoint(hit.index);
    else if (hit.kind === 'mark') plot.removeMark(hit.id);
    else if (hit.kind === 'leg') plot.clearCourse();
    return true;
  }

  function hover(x, y, src) {
    if (src) lastSrc = src;
    if (x === null) { hot = null; ghost = null; snap = null; changed(); return; }
    const hit = overlay.hitTest(x, y, TOL[lastSrc]);
    hot = null;
    if (tool === 'rubber') hot = hit;
    else if (tool === 'pencil' && hit && hit.kind !== 'mark') hot = { ...hit, soft: true };
    const p = tool === 'hand' ? null : at(x, y, lastSrc);
    ghost = tool === 'pencil' && p && !(hit?.kind === 'waypoint') && !(hit?.kind === 'leg') ? p : null;
    if (draft && !active && p) updateDraft(p);
    if (tool === 'hand' || tool === 'rubber') snap = null;
    changed();
  }

  /** Delete what is at the point: right-click, a long press, or B held. */
  function secondary(x, y, src) {
    lastSrc = src;
    if (active?.type === 'move-wp') plot.cancelDrag();
    active = null;
    draft = null;
    rubAt(x, y, src);
    hover(x, y, src);
  }

  /** Escape, B, or a second finger: drop whatever is half done. */
  function cancel() {
    if (active?.type === 'move-wp') plot.cancelDrag();
    active = null;
    const had = !!draft;
    draft = null;
    changed();
    return had;
  }

  return {
    TOOLS,
    press, move, release, hover, secondary, cancel,
    get tool() { return tool; },
    setTool(id) {
      if (!TOOLS.some((t) => t.id === id)) return;
      cancel();
      tool = id;
      hot = null; ghost = null; snap = null;
      changed();
    },
    nextTool(dir) {
      const i = TOOLS.findIndex((t) => t.id === tool);
      this.setTool(TOOLS[(i + dir + TOOLS.length) % TOOLS.length].id);
    },
    get rhumb() { return rhumb; },
    setRhumb(v) { rhumb = !!v; if (draft?.kind === 'ruler') draft.rhumb = rhumb; changed(); },
    /** The compass's one-click circle: still-air range at Cruise, round the start of the course (or the middle of the view). */
    rangeCircle() {
      const centre = plot.course[0] || { lat: globe.view.lat, lon: globe.view.lon };
      plot.addMark({ kind: 'compass', centre, radius: ship.range, brg: 90, range: `${ship.name} range at Cruise` });
    },
    get busy() { return !!active; },
    get drafting() { return !!draft; },
    get lastSource() { return lastSrc; },
    onChange(f) { listeners.add(f); return () => listeners.delete(f); },
    /** What the overlay needs to draw the tools. */
    state() {
      return { hot, ghost: active ? null : ghost, draft, snap: snap?.p || null, snapName: snap?.name || '', speed: { kn: ship.cruise } };
    },
    ship,
  };
}
