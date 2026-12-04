// The game's state and rules for a voyage (plan sections 2 to 5): in port at a mooring mast, cast
// off along the pencilled course, run the clock, arrive and moor, and the log page. Logic only:
// the page draws it and the tests drive it with step(seconds).
import { distance, crossTrack } from './geo.js';
import { createShip, stepShip, speedFor, burnRate, stillAirRange } from './airship.js';
import { steer, rejoin } from './autopilot.js';
import { prevailingWind, stillAir, windFrom, SURFACE_FACTOR } from './wind.js';
import { stepFor, faster, slower, MAX_COMPRESSION } from './clock.js';
import { SHIPS, START_SHIP, START_PORT, TELEGRAPH, CRUISE, SLOW, MOOR_NM, MOOR_WIND_KN } from './data/ships.js';

export const GAME_VERSION = 1;
const ARRIVE_NM = 3; // a waypoint is reached this close
const NEAR_NM = 30; // "arriving": the clock drops to 8×
const LOW_FUEL = 0.2; // share of the tank that raises the low-fuel alarm
const TRACK_EVERY_S = 300; // the red track gets a point this often (and at every turn)
const LOG_KEEP = 60;

/** The wind the game uses (prevailing only, until milestone 6). */
export const windAt = (lat, lon, t, level = 0) => prevailingWind(lat, lon, t, level);

/**
 * masts: [{ id, name, lat, lon }] the mooring masts. saved: what toJSON() gave, or nothing.
 */
export function createGame({ masts, saved } = {}) {
  const mastById = new Map(masts.map((m) => [m.id, m]));
  const home = masts.find((m) => m.name === START_PORT) || masts[0];
  let s = {
    version: GAME_VERSION,
    t: 0,
    compression: 1,
    mode: 'port', // 'port' | 'flying'
    port: home.id,
    ship: createShip(START_SHIP, home),
    voyage: null,
    engraved: [], // airship lines flown: { from, to, nm, pts: [[lat, lon], …] }
    log: [],
    voyages: 0,
  };
  if (saved?.version === GAME_VERSION && saved.ship) s = { ...s, ...saved };
  let course = []; // the pencilled course the autopilot follows (from the plot)
  const listeners = new Set();
  const emit = (e) => { for (const f of listeners) f(e); };

  function note(text, kind = 'info', at = null) {
    s.log.push({ t: s.t, text, kind, at: at ? { lat: +at.lat.toFixed(4), lon: +at.lon.toFixed(4) } : null });
    if (s.log.length > LOG_KEEP) s.log.splice(0, s.log.length - LOG_KEEP);
    emit({ type: 'log' });
  }
  /** Slow the clock to at most `c` (for something the captain should see). */
  function slowTo(c) {
    if (s.compression > c) { s.compression = c; emit({ type: 'compression' }); }
  }

  const ship = () => s.ship;
  const shipClass = () => SHIPS[s.ship.cls];
  const nearestMast = (p) => {
    let best = null;
    for (const m of masts) { const d = distance(p, m); if (!best || d < best.nm) best = { mast: m, nm: d }; }
    return best;
  };

  // ---------------------------------------------------------------- the simulation
  function stepOnce(dt) {
    const v = s.voyage;
    const sh = s.ship;
    if (s.mode !== 'flying' || !v) { s.t += dt; return; }
    const wind = windAt(sh.lat, sh.lon, s.t);
    const before = v.next;
    v.next = steer(sh, course, v.next, wind, ARRIVE_NM);
    const turned = v.next !== before;
    const fuelBefore = sh.fuel;
    v.nm += stepShip(sh, dt, wind);
    s.t += dt;
    // the red track
    if (turned || s.t - v.trackT >= TRACK_EVERY_S) { v.track.push([+sh.lat.toFixed(4), +sh.lon.toFixed(4)]); v.trackT = s.t; }
    // events
    if (turned && course.length) {
      for (let i = before; i < v.next; i++) note(`Waypoint ${i + 1} passed.`, 'info', course[i]);
      slowTo(8);
    }
    const last = course[course.length - 1];
    if (last && course.length && v.next === course.length - 1) {
      const d = distance(sh, last);
      if (!v.near && d < NEAR_NM) { v.near = true; note(`${Math.round(d)} miles from the last waypoint.`, 'info', last); slowTo(8); }
      if (!v.final && d < ARRIVE_NM) {
        v.final = true;
        v.finalT = s.t;
        v.finalFuel = sh.fuel;
        const m = nearestMast(sh);
        note(m && m.nm <= MOOR_NM ? `Over ${m.mast.name}. Ring down to Slow to moor.` : 'At the last waypoint: no mooring mast here.', 'info', last);
        slowTo(8);
      }
    }
    const cap = SHIPS[sh.cls].fuel;
    if (!v.lowFuel && sh.fuel < cap * LOW_FUEL && fuelBefore >= cap * LOW_FUEL) {
      v.lowFuel = true;
      note(`Fuel low: ${Math.round((sh.fuel / cap) * 100)}% left.`, 'alarm', sh);
      slowTo(1);
    }
    if (!v.empty && sh.fuel <= 0) {
      v.empty = true;
      note('Out of fuel. The engines have stopped and the ship is drifting.', 'alarm', sh);
      slowTo(1);
    }
  }

  /** Run the game clock on by `seconds` of game time, in fixed steps. */
  function step(seconds) {
    let left = seconds;
    const h = stepFor(s.compression);
    let n = 0;
    while (left > 1e-9 && n++ < 100000) {
      const dt = Math.min(h, left);
      stepOnce(dt);
      left -= dt;
    }
    emit({ type: 'step' });
  }

  // ---------------------------------------------------------------- forecasts
  /**
   * What the navigator expects for the course from where the ship is now: distance, time and
   * fuel at a telegraph setting, in still air and with the prevailing wind. Uses the same flight
   * model as the voyage itself.
   */
  function predict(route = course, telegraph = Math.max(SLOW, s.ship.telegraph || CRUISE)) {
    if (!route.length) return null;
    const sh0 = s.ship;
    const startNext = s.mode === 'flying' && s.voyage ? s.voyage.next : 0;
    let nm = distance(sh0, route[startNext]);
    for (let i = startNext + 1; i < route.length; i++) nm += distance(route[i - 1], route[i]);
    const run = (windFn) => {
      const sh = { ...sh0, telegraph, headingMode: 'follow', airspeed: s.mode === 'flying' ? sh0.airspeed : 0 };
      let next = startNext;
      let t = s.t;
      const last = route[route.length - 1];
      const dt = 60;
      for (let i = 0; i < 60 * 24 * 60; i++) { // at most 60 days
        if (next === route.length - 1 && distance(sh, last) < ARRIVE_NM) break;
        if (sh.fuel <= 0) return { hours: Infinity, fuel: sh0.fuel, fuelLeft: 0, short: true, reached: next };
        const w = windFn(sh.lat, sh.lon, t);
        next = steer(sh, route, next, w, ARRIVE_NM);
        stepShip(sh, dt, w);
        t += dt;
      }
      return { hours: (t - s.t) / 3600, fuel: sh0.fuel - sh.fuel, fuelLeft: sh.fuel, short: false };
    };
    return {
      nm, telegraph, speed: speedFor(sh0.cls, telegraph),
      still: run(() => stillAir()),
      wind: run((la, lo, t) => windAt(la, lo, t)),
    };
  }

  // ---------------------------------------------------------------- actions
  const api = {
    get state() { return s; },
    get ship() { return s.ship; },
    get mode() { return s.mode; },
    get t() { return s.t; },
    get compression() { return s.compression; },
    get port() { return mastById.get(s.port) || null; },
    get voyage() { return s.voyage; },
    get log() { return s.log; },
    get engraved() { return s.engraved; },
    shipClass, nearestMast, predict, step, note,
    masts,
    onEvent(f) { listeners.add(f); return () => listeners.delete(f); },

    /** The pencilled course changed: the autopilot follows the new one from the nearest leg. */
    setCourse(c) {
      const prev = course;
      course = c.map((p) => ({ lat: p.lat, lon: p.lon }));
      // (the first time, after loading a save, the saved place on the course stands)
      const changed = prev.length !== course.length || prev.some((p, i) => p.lat !== course[i].lat || p.lon !== course[i].lon);
      if (s.mode === 'flying' && s.voyage && prev.length && changed) s.voyage.next = rejoin(s.ship, course);
    },
    get course() { return course; },

    /** Why the ship can't cast off yet, or '' if it can. */
    castOffProblem() {
      if (s.mode !== 'port') return 'Already under way.';
      if (!course.length) return 'Plot a course first.';
      const far = course.some((p) => distance(s.ship, p) > 2);
      if (!far) return 'The course goes nowhere.';
      return '';
    },
    castOff() {
      const why = api.castOffProblem();
      if (why) return why;
      const from = mastById.get(s.port);
      s.mode = 'flying';
      s.ship.telegraph = s.ship.telegraph || CRUISE;
      s.ship.headingMode = 'follow';
      const plan = predict(course, s.ship.telegraph);
      s.voyage = {
        from: s.port, departed: s.t, next: 0, nm: 0, fuelStart: s.ship.fuel,
        track: [[+s.ship.lat.toFixed(4), +s.ship.lon.toFixed(4)]], trackT: s.t,
        plan: { course: course.map((p) => [+p.lat.toFixed(4), +p.lon.toFixed(4)]), nm: plan.nm, hours: plan.wind.hours, fuel: plan.wind.fuel, still: plan.still.hours, telegraph: s.ship.telegraph },
      };
      // the first waypoint may be the mast itself
      s.voyage.next = steer(s.ship, course, 0, windAt(s.ship.lat, s.ship.lon, s.t), ARRIVE_NM);
      note(`Cast off from ${from?.name || 'the mast'}. Engines at ${TELEGRAPH[s.ship.telegraph]}.`, 'info', s.ship);
      emit({ type: 'castOff' });
      return '';
    },
    setTelegraph(i) {
      const n = Math.max(0, Math.min(TELEGRAPH.length - 1, i));
      if (n === s.ship.telegraph) return;
      s.ship.telegraph = n;
      if (s.mode === 'flying') note(`Engines to ${TELEGRAPH[n]}.`);
      emit({ type: 'telegraph' });
    },
    setHeadingMode(mode) {
      s.ship.headingMode = mode === 'hold' ? 'hold' : 'follow';
      if (mode === 'hold') s.ship.holdHeading = Math.round(s.ship.heading);
      emit({ type: 'heading' });
    },
    turnHold(deg) {
      s.ship.holdHeading = (((s.ship.holdHeading + deg) % 360) + 360) % 360;
      emit({ type: 'heading' });
    },
    setCompression(c) {
      const v = Math.max(1, Math.min(MAX_COMPRESSION, c));
      if (s.mode !== 'flying') { s.compression = 1; emit({ type: 'compression' }); return; }
      s.compression = v;
      emit({ type: 'compression' });
    },
    faster() { api.setCompression(faster(s.compression)); },
    slower() { api.setCompression(slower(s.compression)); },

    /** The mast the ship could moor at now, or why not: { mast } or { problem }. */
    mooring() {
      if (s.mode !== 'flying') return { problem: '' };
      const m = nearestMast(s.ship);
      if (!m || m.nm > MOOR_NM) return { problem: m ? `Nearest mast: ${m.mast.name}, ${Math.round(m.nm)} miles.` : 'No mast.' };
      if (s.ship.telegraph > SLOW) return { mast: m.mast, problem: `Over ${m.mast.name}: ring down to Slow to moor.` };
      const w = windFrom(windAt(m.mast.lat, m.mast.lon, s.t));
      const surface = w.speed * SURFACE_FACTOR;
      if (surface > MOOR_WIND_KN) return { mast: m.mast, problem: `Wind at the mast ${Math.round(surface)} knots: too strong to moor.` };
      return { mast: m.mast, problem: '' };
    },
    /** Moor at the mast below: ends the voyage. Returns the log page's record. */
    moor() {
      const { mast, problem } = api.mooring();
      if (!mast || problem) return null;
      const v = s.voyage;
      const sh = s.ship;
      v.track.push([+mast.lat.toFixed(4), +mast.lon.toFixed(4)]);
      const from = mastById.get(v.from);
      const record = {
        from: from?.name || '?', to: mast.name, departed: v.departed, arrived: s.t,
        hours: (s.t - v.departed) / 3600, hoursToLast: v.finalT ? (v.finalT - v.departed) / 3600 : null,
        nm: v.nm, fuelUsed: v.fuelStart - sh.fuel, fuelLeft: sh.fuel, fuelCap: SHIPS[sh.cls].fuel,
        plan: v.plan, track: v.track, ship: SHIPS[sh.cls].name,
      };
      if (from && from.id !== mast.id) {
        s.engraved.push({ from: from.name, to: mast.name, nm: Math.round(v.nm), pts: simplify(v.track) });
      }
      s.voyages++;
      s.mode = 'port';
      s.port = mast.id;
      s.voyage = null;
      s.compression = 1;
      sh.lat = mast.lat;
      sh.lon = mast.lon;
      sh.airspeed = 0;
      sh.telegraph = 0;
      sh.gs = 0;
      sh.fuel = SHIPS[sh.cls].fuel; // refuelled at the mast (money arrives in milestone 7)
      note(`Moored at ${mast.name}. Refuelled.`, 'info', mast);
      s.lastRecord = record;
      emit({ type: 'moored', record });
      return record;
    },
    /** Give the voyage up: a tow back to the mast the ship left from. */
    giveUp() {
      if (s.mode !== 'flying') return;
      const from = mastById.get(s.voyage.from) || home;
      s.mode = 'port';
      s.port = from.id;
      s.voyage = null;
      s.compression = 1;
      Object.assign(s.ship, { lat: from.lat, lon: from.lon, airspeed: 0, telegraph: 0, gs: 0, fuel: SHIPS[s.ship.cls].fuel });
      note(`Voyage given up. Towed back to ${from.name}.`, 'warn', from);
      emit({ type: 'gaveUp' });
    },

    /** In port away from home: how long sending the ship home by rail would take (hours), or null. */
    railHome() {
      if (s.mode !== 'port' || s.port === home.id) return null;
      const at = mastById.get(s.port) || home;
      // a day to deflate and load her, then the goods trains at about 300 nm a day
      return { to: home, hours: 24 + Math.ceil((distance(at, home) / 300) * 24) };
    },
    /** Send the ship home by rail: the way out of a mast she cannot fly away from. */
    sendHome() {
      const r = this.railHome();
      if (!r) return;
      s.t += r.hours * 3600;
      s.port = home.id;
      Object.assign(s.ship, { lat: home.lat, lon: home.lon, airspeed: 0, telegraph: 0, gs: 0, fuel: SHIPS[s.ship.cls].fuel });
      note(`Sent home by rail to ${home.name}, ${Math.round(r.hours / 24)} days on the goods trains.`, 'warn', home);
      emit({ type: 'railHome' });
    },

    /** Numbers for the officers' reports. */
    report() {
      const sh = s.ship;
      const c = SHIPS[sh.cls];
      const wind = windAt(sh.lat, sh.lon, s.t);
      const burn = burnRate(sh.cls, sh.airspeed);
      const ranges = TELEGRAPH.map((name, i) => ({ name, kn: speedFor(sh.cls, i), still: stillAirRange(sh.cls, sh.fuel, i) })).slice(1);
      let toNext = null;
      if (s.mode === 'flying' && s.voyage && course.length) {
        const wp = course[Math.min(s.voyage.next, course.length - 1)];
        toNext = { index: s.voyage.next, nm: distance(sh, wp), hours: sh.gs > 0.5 ? distance(sh, wp) / sh.gs : Infinity };
        const off = s.voyage.next > 0 ? crossTrack(sh, course[s.voyage.next - 1], wp).cross : 0;
        toNext.offNm = off;
      }
      return { ship: c, fuel: sh.fuel, fuelCap: c.fuel, burn, hoursLeft: burn > 0 ? sh.fuel / burn : Infinity, ranges, wind: windFrom(wind), toNext };
    },

    toJSON() { return s; },
  };
  return api;
}

/** Fewer points for an engraved line: keeps one every ~20 nm and every turn. */
function simplify(track) {
  const out = [track[0]];
  for (let i = 1; i < track.length - 1; i++) {
    const a = out[out.length - 1];
    if (distance({ lat: a[0], lon: a[1] }, { lat: track[i][0], lon: track[i][1] }) > 20) out.push(track[i]);
  }
  if (track.length > 1) out.push(track[track.length - 1]);
  return out;
}

/** The mooring masts from the gazetteer (places flagged 'm'). */
export const mastsFrom = (gazetteer) => gazetteer.places.filter((p) => p.flags.includes('m')).map((p) => ({ id: p.id, name: p.name, lat: p.lat, lon: p.lon }));
