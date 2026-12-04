import { describe, it, expect } from 'vitest';
import { createPlot, nearestLeg, formatDuration, formatHeading, formatNm } from './plot.js';
import { distance, initialHeading } from './geo.js';

const A = { lat: 43, lon: -9 };
const B = { lat: 45, lon: -2 };
const C = { lat: 40, lon: 5 };

describe('the course', () => {
  it('legs and totals match the sphere maths', () => {
    const p = createPlot();
    p.addWaypoint(A); p.addWaypoint(B); p.addWaypoint(C);
    const legs = p.legs();
    expect(legs.length).toBe(2);
    expect(legs[0].nm).toBeCloseTo(distance(A, B), 6);
    expect(legs[1].heading).toBeCloseTo(initialHeading(B, C), 6);
    expect(p.totalNm()).toBeCloseTo(distance(A, B) + distance(B, C), 6);
  });
  it('insert, move and delete', () => {
    const p = createPlot();
    p.addWaypoint(A); p.addWaypoint(C);
    p.addWaypoint(B, 1);
    expect(p.course[1]).toEqual(B);
    p.moveWaypoint(1, { lat: 44, lon: -3 });
    expect(p.course[1]).toEqual({ lat: 44, lon: -3 });
    p.deleteWaypoint(0);
    expect(p.course.length).toBe(2);
  });
  it('undo and redo work on everything; a drag is one step', () => {
    const p = createPlot();
    p.addWaypoint(A); p.addWaypoint(B);
    const id = p.addMark({ kind: 'pin', at: C, note: 'gas' });
    p.beginDrag();
    for (let i = 0; i < 5; i++) p.moveWaypoint(1, { lat: 45 + i, lon: -2 });
    p.endDrag();
    expect(p.course[1].lat).toBe(49);
    p.undo();
    expect(p.course[1]).toEqual(B);
    p.undo();
    expect(p.mark(id)).toBe(null);
    p.redo(); p.redo();
    expect(p.course[1].lat).toBe(49);
    expect(p.mark(id).note).toBe('gas');
    p.undo();
    p.addWaypoint(C); // a new change forgets what could be redone
    expect(p.canRedo()).toBe(false);
  });
  it('cancelling a drag puts things back', () => {
    const p = createPlot();
    p.addWaypoint(A);
    p.beginDrag(); p.moveWaypoint(0, B); p.cancelDrag();
    expect(p.course[0]).toEqual(A);
    expect(p.canUndo()).toBe(true); // only the add
    p.undo();
    expect(p.course.length).toBe(0);
  });
  it('survives a save and load', () => {
    const p = createPlot();
    p.addWaypoint(A); p.addWaypoint(B);
    p.addMark({ kind: 'compass', centre: C, radius: 300 });
    const q = createPlot(JSON.parse(JSON.stringify(p)));
    expect(q.course).toEqual(p.course);
    expect(q.marks).toEqual(p.marks);
    expect(q.addMark({ kind: 'pin', at: A, note: '' })).toBe(2);
    expect(createPlot({ version: 99, course: [A] }).course.length).toBe(0); // unknown versions are not read
  });
  it('finds the leg under a point', () => {
    const course = [{ lat: 0, lon: 0 }, { lat: 0, lon: 10 }, { lat: 10, lon: 10 }];
    expect(nearestLeg(course, { lat: 0.1, lon: 5 }, 20).index).toBe(1);
    expect(nearestLeg(course, { lat: 5, lon: 10.2 }, 20).index).toBe(2);
    expect(nearestLeg(course, { lat: 3, lon: 5 }, 20)).toBe(null);
  });
});

describe('printing numbers', () => {
  it('formats', () => {
    expect(formatDuration(37.25)).toBe('1 d 13 h 15 m');
    expect(formatDuration(2.5)).toBe('2 h 30 m');
    expect(formatDuration(0.25)).toBe('15 m');
    expect(formatHeading(7.4)).toBe('007°');
    expect(formatHeading(359.7)).toBe('000°');
    expect(formatNm(1412.4)).toBe('1,412 nm');
  });
});
