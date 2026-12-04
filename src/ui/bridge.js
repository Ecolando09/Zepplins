// The ship's controls around the globe (plan sections 3 and 9): the log of messages (top left);
// the helm with the chronometer, engine telegraph, heading dial, fuel gauge and the Cast off /
// Moor button (bottom left); the officers' reports, the navigator's slate among them (bottom
// right); and the log page on arrival.
import { formatNm, formatHeading, formatDuration } from '../sim/plot.js';
import { formatDate, formatTime } from '../sim/clock.js';
import { TELEGRAPH, CRUISE, MOOR_WIND_KN } from '../sim/data/ships.js';
import { windFrom, compassPoint, beaufort, SURFACE_FACTOR, beltShift } from '../sim/wind.js';
import { windAt } from '../sim/game.js';
import { burnRate, speedFor } from '../sim/airship.js';
import { initialHeading } from '../sim/geo.js';
import { PadNav } from './psg1.js';

const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const tons = (t) => `${t.toFixed(2)} t`;
const windWords = (w) => (w.speed < 1 ? 'Calm' : `${beaufort(w.speed)} from the ${compassPoint(w.from)}, ${Math.round(w.speed)} knots`);

export function createBridge(root, { game, plot, globe, table, tools = null, onCentreShip = () => {} }) {
  root.insertAdjacentHTML('beforeend', `
    <section class="logstrip" aria-label="Log">
      <button type="button" class="log-head" aria-expanded="true"><span>Log</span><span class="fold">▾</span></button>
      <ol class="log-list" aria-live="polite"></ol>
    </section>
    <section class="helm" aria-label="The ship's controls">
      <div class="chrono">
        <div class="when"><span class="date"></span> <b class="time"></b></div>
        <div class="tc" role="group" aria-label="Time compression">
          <button type="button" class="tc-down" title="Slower (−)" aria-label="Slower">−</button>
          <span class="tc-val" aria-live="polite">1×</span>
          <button type="button" class="tc-up" title="Faster (+)" aria-label="Faster">+</button>
          <button type="button" class="tc-one" title="Real time (Backspace)">1×</button>
        </div>
      </div>
      <div class="telegraph" role="radiogroup" aria-label="Engine telegraph">
        ${TELEGRAPH.map((n, i) => `<button type="button" role="radio" data-tel="${i}" title="${n} (${i})">${n}</button>`).join('')}
      </div>
      <div class="heading">
        <button type="button" class="hm" data-hmode="follow" title="Follow the pencilled course (F)">Follow course</button>
        <button type="button" class="hm" data-hmode="hold" title="Hold one heading (F)">Hold heading</button>
        <span class="turn"><button type="button" class="turn-l" title="5° to port (A)" aria-label="Turn left">◀</button><button type="button" class="turn-r" title="5° to starboard (D)" aria-label="Turn right">▶</button></span>
      </div>
      <div class="readout"><span class="hdg"></span><span class="spd"></span><button type="button" class="find" title="Centre on the ship (G)">Find ship</button></div>
      <div class="gauge"><span class="g-name">Fuel</span><span class="bar"><i></i></span><span class="g-read"></span></div>
      <div class="action">
        <button type="button" class="big go"></button>
        <p class="status"></p>
        <button type="button" class="giveup">Give up the voyage</button>
      </div>
    </section>
    <section class="slate" aria-label="Officers' reports">
      <div class="slate-top">
        <div class="tabs" role="tablist">
          <button type="button" role="tab" data-tab="nav" class="on">Navigator</button>
          <button type="button" role="tab" data-tab="eng">Engineer</button>
          <button type="button" role="tab" data-tab="wx">Weather</button>
        </div>
        <button type="button" class="slate-head" aria-expanded="true" aria-label="Fold the reports"><span class="fold">▾</span></button>
      </div>
      <div class="slate-sum"></div>
      <div class="slate-body"></div>
    </section>
    <section class="strip" aria-label="Instruments">
      <div class="s-row">
        <span class="s-when"><b class="s-time"></b> <span class="s-tc"></span></span>
        <span class="s-tel"></span>
        <span class="s-spd"></span>
        <span class="s-fuel"><span class="bar"><i></i></span></span>
        <span class="s-tool"></span>
      </div>
      <div class="s-hint"></div>
    </section>
    <div class="logpage" role="dialog" aria-modal="true" aria-label="Ship's log" hidden>
      <div class="page">
        <h2>Ship's Log</h2>
        <p class="sub"></p>
        <canvas class="logmap" width="720" height="400"></canvas>
        <p class="legend"><span class="k-plan">— — the plan, in pencil</span> <span class="k-flown">—— as flown, in red ink</span></p>
        <table class="figures"></table>
        <button type="button" class="big go continue">Continue</button>
      </div>
    </div>
  `);
  const $ = (s) => root.querySelector(s);
  const helm = $('.helm');
  const slate = $('.slate');
  const logstrip = $('.logstrip');
  const logpage = $('.logpage');
  let tab = 'nav';
  let forecast = null;
  let forecastAt = 0;
  let forecastStale = true;
  let slateAt = 0;
  let giveUpArmed = false;
  let slateStale = false;
  // the panels the pad opens one at a time (on the PSG1 they are hidden until then)
  let menu = null;
  const nav = new PadNav(() => (menu === 'helm' ? helm : menu === 'slate' ? slate : null));
  function showMenu(name) {
    menu = name;
    document.body.classList.toggle('menu-helm', name === 'helm');
    document.body.classList.toggle('menu-slate', name === 'slate');
    if (name === 'slate') { slate.classList.remove('folded'); renderSlate(); }
    nav.sync();
    update(true);
  }
  function closeMenu() {
    menu = null;
    document.body.classList.remove('menu-helm', 'menu-slate');
    nav.sync();
    document.activeElement?.blur?.();
    update(true);
  }
  const strip = $('.strip');
  const small = () => Math.min(window.innerWidth, window.innerHeight) < 560;
  if (small()) { slate.classList.add('folded'); logstrip.classList.add('folded'); }

  // ---------------------------------------------------------------- controls
  helm.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.tel) game.setTelegraph(+b.dataset.tel);
    else if (b.dataset.hmode) game.setHeadingMode(b.dataset.hmode);
    else if (b.classList.contains('tc-up')) game.faster();
    else if (b.classList.contains('tc-down')) game.slower();
    else if (b.classList.contains('tc-one')) game.setCompression(1);
    else if (b.classList.contains('turn-l')) game.turnHold(-5);
    else if (b.classList.contains('turn-r')) game.turnHold(5);
    else if (b.classList.contains('find')) onCentreShip();
    else if (b.classList.contains('go')) action();
    else if (b.classList.contains('giveup')) {
      if (giveUpArmed) { giveUpArmed = false; if (game.mode === 'flying') game.giveUp(); else game.sendHome(); } else { giveUpArmed = true; setTimeout(() => { giveUpArmed = false; update(true); }, 4000); }
    }
    b.blur();
    update(true);
  });
  slate.querySelector('.tabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (!b) return;
    tab = b.dataset.tab;
    slate.classList.remove('folded');
    for (const t of slate.querySelectorAll('[data-tab]')) { t.classList.toggle('on', t === b); t.setAttribute('aria-selected', String(t === b)); }
    b.blur();
    renderSlate();
  });
  slate.querySelector('.slate-head').addEventListener('click', (e) => {
    slate.classList.toggle('folded');
    e.currentTarget.setAttribute('aria-expanded', String(!slate.classList.contains('folded')));
    e.currentTarget.blur();
  });
  slate.querySelector('.slate-sum').addEventListener('click', () => slate.classList.remove('folded'));
  logstrip.querySelector('.log-head').addEventListener('click', (e) => { logstrip.classList.toggle('folded'); e.currentTarget.blur(); });
  logstrip.querySelector('.log-list').addEventListener('click', (e) => {
    const li = e.target.closest('[data-i]');
    const entry = li && game.log[+li.dataset.i];
    if (entry?.at) globe.centreOn(entry.at);
  });
  logpage.querySelector('.continue').addEventListener('click', () => closeLogPage());

  /** The big button: Cast off in port, Moor over a mast, Continue on the log page. */
  function action() {
    if (!logpage.hidden) { closeLogPage(); return; }
    if (game.mode === 'port') {
      if (!game.castOffProblem()) { game.castOff(); onCentreShip(); }
    } else {
      const m = game.mooring();
      if (m.mast && !m.problem) game.moor();
    }
    update(true);
  }

  // ---------------------------------------------------------------- the log page
  function openLogPage(r) {
    logpage.hidden = false;
    logpage.querySelector('.sub').textContent = `The ${r.ship}, from ${r.from} to ${r.to}`;
    const row = (k, v, extra = '') => `<tr><th>${k}</th><td>${v}</td><td class="plan">${extra}</td></tr>`;
    logpage.querySelector('.figures').innerHTML = `
      <tr class="cols"><th></th><td>Flown</td><td class="plan">Planned</td></tr>
      ${row('Departed', `${formatDate(r.departed)}, ${formatTime(r.departed)}`)}
      ${row('Moored', `${formatDate(r.arrived)}, ${formatTime(r.arrived)}`)}
      ${row('Time under way', `<b data-v="hours">${formatDuration(r.hours)}</b>`, `${formatDuration(r.plan.hours)}`)}
      ${row('Distance', `<b data-v="nm">${formatNm(r.nm)}</b>`, formatNm(r.plan.nm))}
      ${row('Fuel used', `<b data-v="fuel">${tons(r.fuelUsed)}</b>`, tons(r.plan.fuel))}
      ${row('Fuel left', `${tons(r.fuelLeft)} (${Math.round((r.fuelLeft / r.fuelCap) * 100)}%)`)}
      ${row('Pay', 'No contract on this voyage.')}`;
    drawLogMap(logpage.querySelector('.logmap'), r);
    setTimeout(() => logpage.querySelector('.continue').focus({ preventScroll: true }), 0);
  }
  function closeLogPage() {
    logpage.hidden = true;
    update(true);
  }

  // ---------------------------------------------------------------- the slate (officers' reports)
  function renderSlate() {
    const sum = slate.querySelector('.slate-sum');
    const body = slate.querySelector('.slate-body');
    const rep = game.report();
    const legs = plot.legs();
    const total = plot.totalNm();
    const c = rep.ship;
    const f = forecast;
    // the folded summary: the navigator's figures
    if (game.mode === 'flying' && game.voyage?.final) {
      const m = game.mooring();
      sum.textContent = !m.mast ? 'At the last waypoint, and no mast here.' : m.problem ? `Over ${m.mast.name}. ${m.problem}` : `Over ${m.mast.name}: ready to moor.`;
    } else if (f) {
      sum.innerHTML = `<b data-v="total">${formatNm(game.mode === 'flying' ? f.nm : total)}</b> · ${f.wind.short ? '<span class="warn">short of fuel</span>' : `<b data-v="time">${formatDuration(f.wind.hours)}</b> with the wind`}`;
    } else sum.textContent = plot.course.length ? 'One waypoint: add another.' : 'No course plotted.';
    if (tab === 'nav') {
      if (!legs.length && !(game.mode === 'flying' && plot.course.length)) {
        body.innerHTML = `<p class="empty">${plot.course.length ? 'Add the next waypoint with the course pencil.' : 'Choose the course pencil and put down waypoints. Start at the mast the ship is moored to.'}</p>`;
        return;
      }
      const shown = legs.length > 5 ? legs.slice(-5) : legs;
      let html = legs.length ? `
        <table>
          <thead><tr><th>Leg</th><th>Distance</th><th>Heading</th></tr></thead>
          <tbody>${legs.length > 5 ? `<tr class="more"><td colspan="3">… ${legs.length - 5} earlier</td></tr>` : ''}${shown.map((l) => `<tr><td>${l.index}</td><td data-leg="${l.index}">${formatNm(l.nm)}</td><td>${formatHeading(l.heading)}</td></tr>`).join('')}</tbody>
        </table>
        <p class="total">Whole course <b data-v="total">${formatNm(total)}</b></p>` : '';
      if (game.mode === 'flying' && rep.toNext) {
        const n = rep.toNext;
        html += `<p>Next, waypoint ${n.index + 1}: <b>${formatNm(n.nm)}</b>, ${isFinite(n.hours) ? `about ${formatDuration(n.hours)}` : 'no headway'}${Math.abs(n.offNm) >= 1 ? ` · ${formatNm(Math.abs(n.offNm))} ${n.offNm > 0 ? 'right' : 'left'} of the line` : ''}</p>`;
      }
      if (f) {
        const from = game.mode === 'flying' ? 'From here' : `From ${game.port?.name || 'the mast'}`;
        html += `<p class="fc-head">${from} at ${TELEGRAPH[f.telegraph]} (${Math.round(f.speed)} kn), ${formatNm(f.nm)}:</p>
          <table class="fc"><tr><th></th><th>Time</th><th>Fuel</th></tr>
          <tr><td>Still air</td><td data-v="time-still">${f.still.short ? '—' : formatDuration(f.still.hours)}</td><td>${f.still.short ? 'not enough' : tons(f.still.fuel)}</td></tr>
          <tr><td>Prevailing wind</td><td data-v="time-wind">${f.wind.short ? '—' : formatDuration(f.wind.hours)}</td><td data-v="fuel-wind">${f.wind.short ? 'not enough' : tons(f.wind.fuel)}</td></tr></table>
          ${f.wind.short ? `<p class="warn">Not enough fuel for this course with the wind: ${f.still.short ? 'nor in still air. ' : ''}moor on the way, or go slower.</p>` : `<p class="${f.wind.fuelLeft < c.fuel * 0.15 ? 'warn' : 'ok'}">Fuel left at the end: ${tons(f.wind.fuelLeft)} (${Math.round((f.wind.fuelLeft / c.fuel) * 100)}%).</p>`}`;
      }
      body.innerHTML = html;
    } else if (tab === 'eng') {
      const course = game.mode === 'flying' && plot.course.length && game.voyage
        ? initialHeading(game.ship, plot.course[Math.min(game.voyage.next, plot.course.length - 1)]) : game.ship.heading;
      const w = windAt(game.ship.lat, game.ship.lon, game.t);
      const along = w.u * Math.sin((course * Math.PI) / 180) + w.v * Math.cos((course * Math.PI) / 180);
      body.innerHTML = `
        <p>Fuel aboard <b data-v="fuel">${tons(rep.fuel)}</b> of ${tons(rep.fuelCap)} (${Math.round((rep.fuel / rep.fuelCap) * 100)}%).</p>
        <p>Burning ${rep.burn.toFixed(3)} t an hour at ${Math.round(game.ship.airspeed)} kn: ${isFinite(rep.hoursLeft) ? formatDuration(rep.hoursLeft) : '—'} left.</p>
        <table><thead><tr><th>Telegraph</th><th>Speed</th><th>Range, still air</th><th>with the wind now</th></tr></thead><tbody>
        ${rep.ranges.map((r, i) => { const gs = r.kn + along; const range = gs > 0 ? (rep.fuel / burnRate(game.ship.cls, speedFor(game.ship.cls, i + 1))) * gs : 0; return `<tr${i + 1 === game.ship.telegraph ? ' class="now"' : ''}><td>${r.name}</td><td>${r.kn} kn</td><td>${formatNm(r.still)}</td><td>${range > 0 ? formatNm(range) : 'none'}</td></tr>`; }).join('')}
        </tbody></table>
        <p class="ok">Slow goes much farther on the same fuel; into a headwind, too slow gets nowhere.</p>`;
    } else {
      const here = windFrom(windAt(game.ship.lat, game.ship.lon, game.t));
      const last = plot.course[plot.course.length - 1];
      const m = last ? game.nearestMast(last) : null;
      const atMast = m && m.nm < 10 ? windFrom(windAt(m.mast.lat, m.mast.lon, game.t)) : null;
      const shift = beltShift(game.t);
      body.innerHTML = `
        <p>At the ship: <b data-v="wind">${windWords(here)}</b>.</p>
        ${atMast ? `<p>At the ${esc(m.mast.name)} mast: ${Math.round(atMast.speed * SURFACE_FACTOR)} knots at the ground (moorings close above ${MOOR_WIND_KN}).</p>` : ''}
        <p>The season (${formatDate(game.t).replace(/^\d+ /, '')}): westerlies between ${Math.round(33 + shift)}° and ${Math.round(63 + shift)}° north and south; trade winds from the east between ${Math.round(3 + shift)}° and ${Math.round(30 + shift)}°; calms between.</p>
        <p class="ok">No telegrams: the wireless set is not fitted yet. The printed arrows show the winds of the season.</p>
        <button type="button" class="chip wind-toggle">${table.winds ? 'Hide' : 'Show'} the wind arrows</button>`;
      body.querySelector('.wind-toggle').addEventListener('click', () => { table.setWinds(!table.winds); renderSlate(); });
    }
  }

  // ---------------------------------------------------------------- the log strip
  let logShown = -1;
  function renderLog() {
    const list = logstrip.querySelector('.log-list');
    const log = game.log;
    const first = Math.max(0, log.length - 5);
    list.innerHTML = log.slice(first).map((l, k) => `<li data-i="${first + k}" class="${l.kind}${l.at ? ' at' : ''}"><time>${formatDate(l.t).replace(/ \d{4}$/, '')}, ${formatTime(l.t)}</time> ${esc(l.text)}</li>`).reverse().join('');
    logstrip.hidden = !log.length;
    logShown = log.length;
  }

  // ---------------------------------------------------------------- keeping it current
  let last = {};
  function set(el, key, text) { if (last[key] !== text) { last[key] = text; el.textContent = text; } }
  function update(force = false) {
    if (force) last = {};
    const sh = game.ship;
    const flying = game.mode === 'flying';
    document.body.classList.toggle('flying', flying);
    set($('.date'), 'date', formatDate(game.t));
    set($('.time'), 'time', formatTime(game.t));
    set($('.tc-val'), 'tc', `${game.compression}×`);
    for (const b of helm.querySelectorAll('.tc button')) b.disabled = !flying;
    for (const b of helm.querySelectorAll('[data-tel]')) { const on = +b.dataset.tel === sh.telegraph; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); }
    for (const b of helm.querySelectorAll('[data-hmode]')) b.classList.toggle('on', b.dataset.hmode === sh.headingMode);
    helm.querySelector('.turn').hidden = sh.headingMode !== 'hold';
    // the PSG1's instrument strip
    set(strip.querySelector('.s-time'), 's-time', formatTime(game.t));
    set(strip.querySelector('.s-tc'), 's-tc', flying ? `${game.compression}×` : '');
    set(strip.querySelector('.s-tel'), 's-tel', TELEGRAPH[sh.telegraph]);
    set(strip.querySelector('.s-spd'), 's-spd', flying ? `${formatHeading(sh.heading)} ${Math.round(sh.gs)} kn` : `At ${game.port?.name || ''}`);
    strip.querySelector('.s-fuel i').style.width = `${((sh.fuel / game.shipClass().fuel) * 100).toFixed(1)}%`;
    strip.querySelector('.s-fuel').classList.toggle('low', sh.fuel / game.shipClass().fuel < 0.2);
    if (tools) set(strip.querySelector('.s-tool'), 's-tool', tools.TOOLS.find((t) => t.id === tools.tool)?.name || '');
    const goWord = flying ? (game.mooring().mast && !game.mooring().problem ? `Moor at ${game.mooring().mast.name}` : 'Helm') : (game.castOffProblem() ? 'Helm' : 'Cast off');
    const hint = menu
      ? '✚ choose · A press · B back' + (menu === 'helm' ? ' · START close' : ' · X close')
      : `A ${tools?.tool === 'hand' ? 'grab' : 'use'} · B cancel · ◀▶ tool · ▲▼ engines · L R clock · START ${goWord === 'Helm' ? 'helm' : goWord.replace(/ at .*/, '').toLowerCase()} · X officers`;
    if (last['s-hint'] !== hint) {
      last['s-hint'] = hint;
      strip.querySelector('.s-hint').innerHTML = hint.replace(/\b(A|B|X|L|R|START|SELECT)\b|([◀▶▲▼✚]+)/g, (m) => `<kbd class="pad">${m}</kbd>`);
    }
    set($('.hdg'), 'hdg', sh.headingMode === 'hold' ? `Heading ${formatHeading(sh.holdHeading)}` : `Heading ${formatHeading(sh.heading)}`);
    set($('.spd'), 'spd', flying ? `${Math.round(sh.airspeed)} kn air · ${Math.round(sh.gs)} kn ground` : `Moored at ${game.port?.name || ''}`);
    const cap = game.shipClass().fuel;
    const share = sh.fuel / cap;
    helm.querySelector('.bar i').style.width = `${(share * 100).toFixed(1)}%`;
    helm.querySelector('.gauge').classList.toggle('low', share < 0.2);
    set($('.g-read'), 'fuel', `${tons(sh.fuel)} · ${Math.round(share * 100)}%`);
    // the big button
    const go = helm.querySelector('.go');
    let label = '';
    let status = '';
    if (!flying) {
      const why = game.castOffProblem();
      label = 'Cast off';
      go.disabled = !!why;
      status = why || `Engines will go to ${TELEGRAPH[sh.telegraph || CRUISE]}.`;
    } else {
      const m = game.mooring();
      label = m.mast ? `Moor at ${m.mast.name}` : '';
      go.disabled = !m.mast || !!m.problem;
      status = m.problem;
      if (sh.fuel <= 0) status = 'Out of fuel and drifting. Give up the voyage to be towed back.';
    }
    go.hidden = !label;
    set(go, 'go', label);
    set($('.status'), 'status', status);
    const gu = helm.querySelector('.giveup');
    const rail = flying ? null : game.railHome();
    gu.hidden = !flying && !rail;
    if (flying) set(gu, 'giveup', giveUpArmed ? 'Press again: give up and be towed back' : 'Give up the voyage');
    else if (rail) set(gu, 'giveup', giveUpArmed ? `Press again: rail her to ${rail.to.name} (${Math.round(rail.hours / 24)} days)` : `Send her home by rail to ${rail.to.name}`);
    if (game.log.length !== logShown || force) renderLog();
    // the officers: the forecast is worked out again when something changed (at most every
    // 0.4 s) and every 2 s under way; the reports are redrawn every second
    const now = performance.now();
    if ((forecastStale && (force || now - forecastAt > 400)) || (flying && now - forecastAt > 2000)) {
      forecast = game.predict(plot.course);
      forecastAt = now;
      forecastStale = false;
      renderSlate();
      slateAt = now;
    } else if (force || slateStale || now - slateAt > 1000) {
      slateStale = false;
      renderSlate();
      slateAt = now;
    }
  }
  // the legs show at once; the forecast follows when the pencil rests
  plot.onChange(() => { forecastStale = true; slateStale = true; });
  game.onEvent((e) => {
    if (['castOff', 'moored', 'gaveUp', 'telegraph', 'heading'].includes(e.type)) forecastStale = true;
    if (e.type === 'moored') openLogPage(e.record);
  });
  update(true);

  return {
    update,
    action,
    get logPageOpen() { return !logpage.hidden; },
    /** The panel the pad has open ('helm', 'slate') or null; the clock waits while one is open. */
    menu: { open: () => menu, show: showMenu, close: closeMenu, nav },
    closeLogPage,
    openLogPage,
    get forecast() { return forecast; },
  };
}

/** The log page's little chart: the plan in pencil and the flown track in red, on a plain grid. */
function drawLogMap(canvas, r) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  const pts = [...r.plan.course, ...r.track];
  let la0 = Math.min(...pts.map((p) => p[0]));
  let la1 = Math.max(...pts.map((p) => p[0]));
  const mid = (la0 + la1) / 2;
  const k = Math.cos((mid * Math.PI) / 180);
  // longitudes measured from the first point, so the 180° line is no trouble
  const lon0 = pts[0][1];
  const dl = (lon) => ((((lon - lon0) % 360) + 540) % 360) - 180;
  let lo0 = Math.min(...pts.map((p) => dl(p[1])));
  let lo1 = Math.max(...pts.map((p) => dl(p[1])));
  const pad = 0.15 * Math.max(la1 - la0, (lo1 - lo0) * k, 1);
  la0 -= pad; la1 += pad; lo0 -= pad / k; lo1 += pad / k;
  const s = Math.min(W / ((lo1 - lo0) * k), H / (la1 - la0));
  const ox = (W - (lo1 - lo0) * k * s) / 2;
  const oy = (H - (la1 - la0) * s) / 2;
  const X = (lon) => ox + (dl(lon) - lo0) * k * s;
  const Y = (lat) => oy + (la1 - lat) * s;
  ctx.fillStyle = '#f3ead2';
  ctx.fillRect(0, 0, W, H);
  // graticule
  const g = [1, 2, 5, 10, 20].find((d) => (la1 - la0) / d < 8) || 20;
  ctx.strokeStyle = 'rgba(90, 120, 140, 0.35)';
  ctx.lineWidth = 1;
  ctx.font = 'italic 16px "Old Standard TT", Georgia, serif';
  ctx.fillStyle = 'rgba(70, 90, 110, 0.8)';
  for (let la = Math.ceil(la0 / g) * g; la <= la1; la += g) { ctx.beginPath(); ctx.moveTo(0, Y(la)); ctx.lineTo(W, Y(la)); ctx.stroke(); ctx.fillText(`${Math.abs(la)}°${la >= 0 ? 'N' : 'S'}`, 6, Y(la) - 4); }
  for (let lo = Math.ceil((lo0 + lon0) / g) * g; lo <= lo1 + lon0; lo += g) { ctx.beginPath(); ctx.moveTo(X(lo), 0); ctx.lineTo(X(lo), H); ctx.stroke(); }
  const line = (list, style, width, dash) => {
    ctx.save();
    ctx.strokeStyle = style; ctx.lineWidth = width; ctx.setLineDash(dash); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.beginPath();
    list.forEach((p, i) => (i ? ctx.lineTo(X(p[1]), Y(p[0])) : ctx.moveTo(X(p[1]), Y(p[0]))));
    ctx.stroke();
    ctx.restore();
  };
  line(r.plan.course, 'rgba(52, 48, 44, 0.85)', 2, [10, 7]);
  line(r.track, 'rgba(166, 32, 22, 0.95)', 3, []);
  ctx.font = '18px "Old Standard TT", Georgia, serif';
  ctx.fillStyle = '#2b2118';
  const first = r.track[0];
  const end = r.track[r.track.length - 1];
  for (const [p, name] of [[first, r.from], [end, r.to]]) {
    ctx.beginPath(); ctx.arc(X(p[1]), Y(p[0]), 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillText(name, Math.min(W - 120, X(p[1]) + 9), Y(p[0]) - 8);
  }
}
