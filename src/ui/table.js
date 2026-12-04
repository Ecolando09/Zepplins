// The plotting table's furniture on screen (plan sections 3 and 9): the tool tray (top right),
// the navigator's slate (distance and still-air time for the course), a line of hints that names
// the controls of whatever is in use (keys, touch, or the pad's buttons), and the note box for pins.
import { formatNm, formatHeading, formatDuration } from '../sim/plot.js';

const ICONS = {
  hand: '<path d="M8 13V6.5a1.5 1.5 0 0 1 3 0V12M11 11V5a1.5 1.5 0 0 1 3 0v6M14 11V6a1.5 1.5 0 0 1 3 0v6M17 12V8.5a1.5 1.5 0 0 1 3 0V15c0 4-2.5 6-6 6h-1c-2.5 0-4-1-5.5-3L4 13.5a1.5 1.5 0 0 1 2.3-1.9L8 13.5"/>',
  pencil: '<path d="M4 20l1.2-4.6L16.5 4.1a1.6 1.6 0 0 1 2.3 0l1.1 1.1a1.6 1.6 0 0 1 0 2.3L8.6 18.8z"/><path d="M14.5 6l3.5 3.5M5.2 15.4l3.4 3.4"/>',
  ruler: '<path d="M3 15.5L15.5 3 21 8.5 8.5 21z"/><path d="M7 11.5l2 2M9.5 9l1.5 1.5M12 6.5l2 2M14.5 4l1.5 1.5"/>',
  compass: '<circle cx="12" cy="4.5" r="1.6"/><path d="M11.2 6L6 20M12.8 6L18 20M8 14.5h8"/>',
  protractor: '<path d="M3 18a9 9 0 0 1 18 0z"/><path d="M12 18L7 11M12 18l5-7"/><circle cx="12" cy="18" r="1"/>',
  pin: '<path d="M7 21V3"/><path d="M7 3l11 3.5L7 10z"/>',
  rubber: '<path d="M4 15.5L13.5 6a2 2 0 0 1 2.8 0l3.2 3.2a2 2 0 0 1 0 2.8L12 19.5H8z"/><path d="M9 10.5l5 5M8 19.5h12"/>',
  undo: '<path d="M9 5L4 10l5 5"/><path d="M4 10h10a5 5 0 0 1 0 10h-3"/>',
  redo: '<path d="M15 5l5 5-5 5"/><path d="M20 10H10a5 5 0 0 0 0 10h3"/>',
};
const svg = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;

/** What each tool does, in the words of the controls being used. */
function hint(tool, input, drafting, rhumb) {
  const t = input === 'touch' ? 'Tap' : input === 'pad' ? 'Press A' : 'Click';
  const drag = input === 'touch' ? 'drag' : input === 'pad' ? 'hold A and steer' : 'drag';
  const del = input === 'touch' ? 'hold a finger on a mark to rub it out' : input === 'pad' ? 'hold B to rub out what is under the cross' : 'right-click a mark to rub it out';
  const pan = input === 'touch' ? 'Two fingers turn and zoom the globe' : input === 'pad' ? 'Left stick turns the globe, right stick zooms' : 'Drag the map or use the arrows to turn it, scroll to zoom';
  const tools = input === 'pad' ? 'D-pad ◀ ▶ changes tool' : '';
  switch (tool) {
    case 'hand': return `${pan}. ${input === 'pad' ? tools : 'Double-click to look closer. Tab tilts the view.'}`;
    case 'pencil': return `${t} to add a waypoint; ${t.toLowerCase()} on a leg to put one in; ${drag} a waypoint to move it; ${del}.`;
    case 'ruler': return drafting ? `${t} where the measurement ends.` : `${t} two points, or ${drag} from one to the other, to measure${rhumb ? ' the rhumb line (one compass heading)' : ' the great circle'}.`;
    case 'compass': return drafting ? `${t} at the circle's edge.` : `${t} the centre, then the edge, or ${drag} out the radius. "Range circle" draws the ship's range.`;
    case 'protractor': return drafting ? `${t} the next point of the angle.` : `${t} three points (the corner first) for an angle, or ${drag} from one point for a bearing line.`;
    case 'pin': return `${t} to put a pin with a short note.`;
    case 'rubber': return `${t} a mark to rub it out; a leg rubs out the whole course. Undo brings it back.`;
    default: return '';
  }
}

export function createTable(root, { plot, tools, globe }) {
  root.insertAdjacentHTML('beforeend', `
    <nav class="tray" aria-label="Plotting tools">
      <div class="tray-tools">
        ${tools.TOOLS.map((t) => `<button type="button" class="tool" data-tool="${t.id}" title="${t.name} (${t.key})" aria-label="${t.name}">${svg(t.id)}<span class="key">${t.key === 'Space' ? '␣' : t.key}</span></button>`).join('')}
        <button type="button" class="tool undo" title="Undo (Ctrl+Z)" aria-label="Undo">${svg('undo')}</button>
        <button type="button" class="tool redo" title="Redo (Ctrl+Y)" aria-label="Redo">${svg('redo')}</button>
      </div>
      <div class="tray-options">
        <div class="opt" data-for="ruler"><button type="button" class="chip" data-rhumb="0">Great circle</button><button type="button" class="chip" data-rhumb="1">Rhumb line</button></div>
        <div class="opt" data-for="compass"><button type="button" class="chip range">Range circle</button></div>
        <div class="opt" data-for="pencil"><button type="button" class="chip clear">Clear course</button></div>
      </div>
    </nav>
    <section class="slate" aria-label="Navigator's slate">
      <button type="button" class="slate-head" aria-expanded="true"><span>Navigator's slate</span><span class="fold">▾</span></button>
      <div class="slate-sum"></div>
      <div class="slate-body"></div>
    </section>
    <p class="hint" role="status"></p>
    <input class="pin-note" type="text" maxlength="40" placeholder="Note for this pin" hidden />
  `);
  const tray = root.querySelector('.tray');
  const slate = root.querySelector('.slate');
  const hintEl = root.querySelector('.hint');
  const note = root.querySelector('.pin-note');
  let input = 'mouse';
  let noteFor = null;

  tray.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.tool) tools.setTool(b.dataset.tool);
    else if (b.classList.contains('undo')) { tools.cancel(); plot.undo(); }
    else if (b.classList.contains('redo')) plot.redo();
    else if (b.dataset.rhumb) tools.setRhumb(b.dataset.rhumb === '1');
    else if (b.classList.contains('range')) tools.rangeCircle();
    else if (b.classList.contains('clear')) plot.clearCourse();
    b.blur(); // keys go back to the globe
  });
  // a small screen starts with the slate folded to one line
  if (Math.min(window.innerWidth, window.innerHeight) < 560) slate.classList.add('folded');
  slate.querySelector('.slate-head').addEventListener('click', () => {
    slate.classList.toggle('folded');
    slate.querySelector('.slate-head').setAttribute('aria-expanded', String(!slate.classList.contains('folded')));
  });

  // ---------------------------------------------------------------- pin notes
  function openNote(id) {
    const m = plot.mark(id);
    if (!m) return;
    noteFor = id;
    const s = globe.project(m.at);
    note.hidden = false;
    note.value = m.note || '';
    note.style.left = `${Math.min(globe.width - 230, Math.max(8, s.x + 16))}px`;
    note.style.top = `${Math.min(globe.height - 50, Math.max(8, s.y - 34))}px`;
    setTimeout(() => note.focus(), 0);
  }
  function closeNote(save) {
    if (noteFor === null) return;
    const id = noteFor;
    noteFor = null;
    const text = note.value.trim();
    note.hidden = true;
    note.blur();
    if (save && text) plot.updateMark(id, { note: text });
  }
  note.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') closeNote(true);
    else if (e.key === 'Escape') closeNote(false);
    e.stopPropagation();
  });
  note.addEventListener('blur', () => closeNote(true));

  // ---------------------------------------------------------------- the slate
  function renderSlate() {
    const legs = plot.legs();
    const total = plot.totalNm();
    const ship = tools.ship;
    const sum = slate.querySelector('.slate-sum');
    const body = slate.querySelector('.slate-body');
    if (!legs.length) {
      sum.textContent = plot.course.length ? 'One waypoint: add another.' : 'No course plotted.';
      body.innerHTML = `<p class="empty">${plot.course.length ? 'Add the next waypoint with the course pencil.' : 'Choose the course pencil and put down waypoints.'}</p>`;
      return;
    }
    sum.innerHTML = `<b data-v="total">${formatNm(total)}</b> · ${legs.length} leg${legs.length > 1 ? 's' : ''} · <b data-v="time">${formatDuration(total / ship.cruise)}</b>`;
    const shown = legs.length > 6 ? legs.slice(-6) : legs;
    body.innerHTML = `
      <table>
        <thead><tr><th>Leg</th><th>Distance</th><th>Heading</th></tr></thead>
        <tbody>${legs.length > 6 ? `<tr class="more"><td colspan="3">… ${legs.length - 6} earlier</td></tr>` : ''}${shown.map((l) => `<tr><td>${l.index}</td><td data-leg="${l.index}">${formatNm(l.nm)}</td><td>${formatHeading(l.heading)}</td></tr>`).join('')}</tbody>
      </table>
      <p class="total">Whole course <b data-v="total">${formatNm(total)}</b></p>
      <p>In still air, ${ship.name} at Cruise (${ship.cruise} kn): <b data-v="time">${formatDuration(total / ship.cruise)}</b></p>
      <p>At Full (${ship.full} kn): ${formatDuration(total / ship.full)}</p>
      ${total > ship.range ? `<p class="warn">Longer than the ${ship.name}'s range at Cruise (${formatNm(ship.range)}): it needs a mooring mast on the way.</p>` : `<p class="ok">Within the ${ship.name}'s range at Cruise (${formatNm(ship.range)}).</p>`}`;
  }

  // ---------------------------------------------------------------- keeping it current
  function sync() {
    for (const b of tray.querySelectorAll('[data-tool]')) b.classList.toggle('on', b.dataset.tool === tools.tool);
    tray.querySelector('.undo').disabled = !plot.canUndo();
    tray.querySelector('.redo').disabled = !plot.canRedo();
    for (const o of tray.querySelectorAll('.opt')) o.hidden = o.dataset.for !== tools.tool;
    for (const b of tray.querySelectorAll('[data-rhumb]')) b.classList.toggle('on', (b.dataset.rhumb === '1') === tools.rhumb);
    hintEl.textContent = hint(tools.tool, input, tools.drafting, tools.rhumb);
  }
  plot.onChange(() => { renderSlate(); sync(); });
  tools.onChange(sync);
  renderSlate();
  sync();

  return {
    openNote,
    get noteOpen() { return noteFor !== null; },
    /** The kind of controls last used: 'mouse', 'touch' or 'pad'. */
    setInput(kind) {
      if (kind === input) return;
      input = kind;
      document.body.classList.toggle('pad', kind === 'pad');
      document.body.classList.toggle('touch', kind === 'touch');
      sync();
    },
    get input() { return input; },
  };
}
