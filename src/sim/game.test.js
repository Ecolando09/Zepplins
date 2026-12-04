import { describe, it, expect } from 'vitest';
import { createGame } from './game.js';
import { prevailingWind, windFrom } from './wind.js';
import { burnRate, stillAirRange, groundVector, createShip, stepShip } from './airship.js';
import { crabHeading } from './autopilot.js';
import { distance, initialHeading, destination } from './geo.js';
import { SHIPS } from './data/ships.js';

const MASTS = [
  { id: 3, name: 'Skaldby', lat: 39.551, lon: -12.48 },
  { id: 4, name: 'Skausyuld', lat: 49.746, lon: -2.637 },
  { id: 0, name: 'Vilaske', lat: 51.152, lon: -20.566 },
];
const T0 = 0; // 14 April 1908

describe('prevailing winds', () => {
  it('trades blow from the east, westerlies from the west, the doldrums are calm', () => {
    const trades = windFrom(prevailingWind(15, -40, T0));
    expect(trades.from).toBeGreaterThan(20); expect(trades.from).toBeLessThan(110);
    expect(trades.speed).toBeGreaterThan(8); expect(trades.speed).toBeLessThan(25);
    const west = windFrom(prevailingWind(-47, 60, T0));
    expect(west.from).toBeGreaterThan(220); expect(west.from).toBeLessThan(320);
    expect(west.speed).toBeGreaterThan(15); expect(west.speed).toBeLessThan(40);
    expect(windFrom(prevailingWind(1, 0, T0)).speed).toBeLessThan(3);
  });
  it('the belts move with the season', () => {
    const at = (t) => windFrom(prevailingWind(32, 0, t)).speed;
    expect(at(80 * 86400)).not.toBeCloseTo(at(260 * 86400), 1);
  });
  it('stronger higher up', () => {
    const a = windFrom(prevailingWind(45, 0, T0, 0)).speed;
    expect(windFrom(prevailingWind(45, 0, T0, 2)).speed).toBeCloseTo(a * 1.8, 6);
  });
});

describe('the airship', () => {
  it('has the range of its class at Cruise, and goes much farther at Slow', () => {
    const c = SHIPS.packet;
    expect(stillAirRange('packet', c.fuel, 3)).toBeCloseTo(900, 6);
    expect(stillAirRange('packet', c.fuel, 1)).toBeGreaterThan(2500);
    expect(stillAirRange('packet', c.fuel, 4)).toBeLessThan(700);
    expect(burnRate('packet', 0)).toBeGreaterThan(0); // the generators still run
  });
  it('crabs into the wind to make good its course', () => {
    const wind = { u: 0, v: -15 }; // a north wind, 15 kn
    const h = crabHeading(90, 38, wind);
    expect(h).toBeLessThan(90); // points a little north of east
    expect(groundVector(h, 38, wind).track).toBeCloseTo(90, 6);
  });
  it('drifts with the wind when the fuel is gone', () => {
    const s = createShip('packet', { lat: 40, lon: 0 });
    s.fuel = 0;
    stepShip(s, 3600, { u: 20, v: 0 });
    expect(distance({ lat: 40, lon: 0 }, s)).toBeCloseTo(20, 0);
    expect(initialHeading({ lat: 40, lon: 0 }, s)).toBeCloseTo(90, 0);
  });
});

function voyageTo(game, dest, hours = 200) {
  game.setCourse([MASTS[0], dest]);
  expect(game.castOff()).toBe('');
  game.setCompression(1024);
  for (let i = 0; i < hours * 6 && !game.voyage.final; i++) game.step(600);
  return game.voyage;
}

describe('a voyage', () => {
  it('arrives when and with the fuel the navigator predicted', () => {
    const game = createGame({ masts: MASTS });
    game.setCourse([MASTS[0], MASTS[1]]);
    const p = game.predict();
    expect(p.nm).toBeCloseTo(distance(MASTS[0], MASTS[1]), 6);
    // a north-easterly course in the westerlies: the wind helps
    expect(p.wind.hours).toBeLessThan(p.still.hours * 0.95);
    const v = voyageTo(game, MASTS[1]);
    expect(v.final).toBe(true);
    const hours = (v.finalT - v.departed) / 3600;
    expect(Math.abs(hours - p.wind.hours) / p.wind.hours).toBeLessThan(0.02);
    expect(Math.abs((v.fuelStart - v.finalFuel) - p.wind.fuel) / p.wind.fuel).toBeLessThan(0.02);
  });
  it('moors only close, slow and at a mast; the log page and the engraved line', () => {
    const game = createGame({ masts: MASTS });
    voyageTo(game, MASTS[1]);
    expect(game.mooring().problem).toMatch(/Slow/);
    expect(game.moor()).toBe(null);
    game.setTelegraph(1);
    expect(game.mooring().problem).toBe('');
    const r = game.moor();
    expect(r.to).toBe('Skausyuld');
    expect(r.from).toBe('Skaldby');
    expect(r.nm).toBeGreaterThan(distance(MASTS[0], MASTS[1]) - 5);
    expect(game.mode).toBe('port');
    expect(game.port.name).toBe('Skausyuld');
    expect(game.ship.fuel).toBe(SHIPS.packet.fuel);
    expect(game.engraved.length).toBe(1);
  });
  it('waypoints slow the clock, and a long course runs out of fuel', () => {
    const game = createGame({ masts: MASTS });
    const far = destination(MASTS[0], 260, 1400); // west, into the westerlies, beyond the range
    game.setCourse([MASTS[0], destination(MASTS[0], 260, 200), far]);
    const p = game.predict();
    expect(p.wind.short).toBe(true);
    game.castOff();
    game.setCompression(4096);
    for (let i = 0; i < 48 && game.voyage.next < 2; i++) game.step(1800);
    expect(game.voyage.next).toBe(2);
    expect(game.compression).toBe(8); // waypoint 2 passed: the clock slowed
    game.setCompression(4096);
    for (let i = 0; i < 100 && game.ship.fuel > 0; i++) game.step(3600);
    expect(game.ship.fuel).toBe(0);
    expect(game.compression).toBe(1);
    expect(game.log.some((l) => /Out of fuel/.test(l.text))).toBe(true);
    game.giveUp();
    expect(game.port.name).toBe('Skaldby');
  });
  it('a ship at a mast she cannot fly from can be sent home by rail', () => {
    const game = createGame({ masts: MASTS });
    expect(game.railHome()).toBe(null); // already home
    game.state.port = MASTS[1].id;
    Object.assign(game.ship, { lat: MASTS[1].lat, lon: MASTS[1].lon });
    const r = game.railHome();
    expect(r.to.name).toBe('Skaldby');
    const t0 = game.t;
    game.sendHome();
    expect(game.port.name).toBe('Skaldby');
    expect(game.t - t0).toBe(r.hours * 3600);
    expect(r.hours).toBeGreaterThan(24);
  });
  it('a changed course is rejoined, and a save loads', () => {
    const game = createGame({ masts: MASTS });
    game.setCourse([MASTS[0], MASTS[2], MASTS[1]]);
    game.castOff();
    game.step(3600 * 5);
    expect(game.voyage.next).toBe(1);
    game.setCourse([MASTS[0], MASTS[1]]); // straight there instead
    expect(game.voyage.next).toBe(1);
    const copy = createGame({ masts: MASTS, saved: JSON.parse(JSON.stringify(game)) });
    copy.setCourse([MASTS[0], MASTS[1]]);
    expect(copy.mode).toBe('flying');
    expect(copy.ship.lat).toBeCloseTo(game.ship.lat, 9);
    copy.step(600); game.step(600);
    expect(copy.ship.lon).toBeCloseTo(game.ship.lon, 9);
  });
});
