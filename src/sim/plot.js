// The plotting table's paper (plan section 3): the pencilled course and every other pencil mark,
// with Undo and Redo over all of it, and a save that survives a reload. Logic only: no DOM.
//
// A course is a list of waypoints { lat, lon }. Marks are:
//   { id, kind: 'ruler', a, b, rhumb }           a measured line
//   { id, kind: 'compass', centre, radius }       a circle, radius in nm
//   { id, kind: 'protractor', vertex, a, b }      an angle at vertex (b may be absent while drawing)
//   { id, kind: 'bearing', from, to }             a bearing line
//   { id, kind: 'pin', at, note }                 a marker with a short note
import { distance, initialHeading, finalHeading, crossTrack, intermediate } from './geo.js';

export const PLOT_VERSION = 1;
const LIMIT = 200; // undo steps kept

const clean = (p) => ({ lat: +p.lat.toFixed(5), lon: +p.lon.toFixed(5) });

export function createPlot(saved) {
  let doc = { course: [], marks: [], nextId: 1 };
  if (saved && saved.version === PLOT_VERSION) {
    doc = { course: (saved.course || []).map(clean), marks: saved.marks || [], nextId: saved.nextId || 1 };
  }
  const undoStack = [];
  const redoStack = [];
  const listeners = new Set();
  let held = null; // the snapshot taken when a drag began (one drag = one undo step)

  const snap = () => JSON.stringify(doc);
  const changed = () => { for (const f of listeners) f(); };
  function record() {
    if (held !== null) return; // inside a drag: recorded when it began
    undoStack.push(snap());
    if (undoStack.length > LIMIT) undoStack.shift();
    redoStack.length = 0;
  }
  const edit = (fn) => { record(); const r = fn(); changed(); return r; };

  const api = {
    get course() { return doc.course; },
    get marks() { return doc.marks; },
    onChange(f) { listeners.add(f); return () => listeners.delete(f); },

    // ---------------------------------------------------------------- the course
    /** Add a waypoint at the end, or before index `at`. Returns its index. */
    addWaypoint(p, at = doc.course.length) {
      return edit(() => { doc.course.splice(at, 0, clean(p)); return at; });
    },
    moveWaypoint(i, p) {
      if (!doc.course[i]) return;
      edit(() => { doc.course[i] = clean(p); });
    },
    deleteWaypoint(i) {
      if (!doc.course[i]) return;
      edit(() => { doc.course.splice(i, 1); });
    },
    clearCourse() {
      if (!doc.course.length) return;
      edit(() => { doc.course = []; });
    },
    /** The legs of the course: from, to, distance (nm) and the first and last heading. */
    legs() {
      const out = [];
      for (let i = 1; i < doc.course.length; i++) {
        const a = doc.course[i - 1];
        const b = doc.course[i];
        out.push({ index: i, from: a, to: b, nm: distance(a, b), heading: initialHeading(a, b), arrive: finalHeading(a, b) });
      }
      return out;
    },
    /** Total distance of the course (nm). */
    totalNm() { return api.legs().reduce((s, l) => s + l.nm, 0); },

    // ---------------------------------------------------------------- marks
    addMark(m) {
      return edit(() => { const mark = { ...m, id: doc.nextId++ }; doc.marks.push(mark); return mark.id; });
    },
    updateMark(id, patch) {
      const m = doc.marks.find((x) => x.id === id);
      if (!m) return;
      edit(() => Object.assign(m, patch));
    },
    removeMark(id) {
      const i = doc.marks.findIndex((x) => x.id === id);
      if (i < 0) return;
      edit(() => { doc.marks.splice(i, 1); });
    },
    mark(id) { return doc.marks.find((x) => x.id === id) || null; },

    // ---------------------------------------------------------------- undo
    /** Begin a drag: changes until endDrag() are one undo step. */
    beginDrag() { if (held === null) { held = snap(); } },
    endDrag() {
      if (held === null) return;
      if (held !== snap()) { undoStack.push(held); if (undoStack.length > LIMIT) undoStack.shift(); redoStack.length = 0; }
      held = null;
    },
    /** Put back what was there when the drag began (Escape during a drag). */
    cancelDrag() {
      if (held === null) return;
      doc = JSON.parse(held);
      held = null;
      changed();
    },
    canUndo: () => undoStack.length > 0,
    canRedo: () => redoStack.length > 0,
    undo() {
      if (!undoStack.length) return false;
      redoStack.push(snap());
      doc = JSON.parse(undoStack.pop());
      changed();
      return true;
    },
    redo() {
      if (!redoStack.length) return false;
      undoStack.push(snap());
      doc = JSON.parse(redoStack.pop());
      changed();
      return true;
    },

    /** What to save. */
    toJSON() { return { version: PLOT_VERSION, ...JSON.parse(snap()) }; },
  };
  return api;
}

/** Where on the course a point would be inserted: the leg it is nearest to, if within `tolNm`. */
export function nearestLeg(course, p, tolNm) {
  let best = null;
  for (let i = 1; i < course.length; i++) {
    const a = course[i - 1];
    const b = course[i];
    const len = distance(a, b);
    const { cross, along } = crossTrack(p, a, b);
    if (along < 0 || along > len) continue;
    const off = Math.abs(cross);
    if (off <= tolNm && (!best || off < best.off)) best = { index: i, off, at: intermediate(a, b, len ? along / len : 0) };
  }
  return best;
}

/** Hours and minutes for a time in hours, as an atlas would print it: "1 d 14 h 05 m". */
export function formatDuration(hours) {
  if (!isFinite(hours)) return '—';
  const totalMin = Math.round(hours * 60);
  const d = Math.floor(totalMin / 1440);
  const h = Math.floor((totalMin % 1440) / 60);
  const m = totalMin % 60;
  const mm = String(m).padStart(2, '0');
  return d ? `${d} d ${h} h ${mm} m` : h ? `${h} h ${mm} m` : `${m} m`;
}

/** A heading as three figures: 7 → "007°". */
export const formatHeading = (h) => `${String(Math.round(h) % 360).padStart(3, '0')}°`;

/** Nautical miles, rounded to the mile with thousands separated: "1,412 nm". */
export const formatNm = (nm) => `${Math.round(nm).toLocaleString('en-GB')} nm`;
