import { describe, expect, it } from 'vitest';
import { PROGRAMS, LIFTS, defaultSlot } from './program';
import { importJson, switchPlan, type Active } from './store';
import { changeSet, loggedLifts, planLift, removeLift, step, swapLift, validSet } from './workout';
import { target, type Session } from './progress';

const session = (w: number, reps: number[], range: [number,number] = [6,8]): Session => ({
  id: 'a', program: 'old', workout: 'a', date: '2026-11-01', unit: 'lb',
  lifts: [{ lift: 'cable-row', reps: range, sets: reps.map(r => ({w,r})) }],
});
const fresh = (): Active => {
  const a: Active = { program:'p', workout:'a', started:1, unit:'lb', lifts:[] };
  a.lifts = [planLift(a,[],defaultSlot('ohp')),planLift(a,[],defaultSlot('bench'))];
  return a;
};

describe('session', () => {
  it('carries weight forward without changing logged sets or overwriting corrections', () => {
    const a = fresh();
    const l = a.lifts[0];
    changeSet(l,0,'w',42.5);
    expect(l.sets.map(s => s.w)).toEqual([42.5,42.5,42.5]);
    l.sets[0].done = true;
    step(a,l,0,'w',1);
    step(a,l,1,'r',-1);
    expect(l.sets.map(s => s.w)).toEqual([47.5,42.5,42.5]);
    expect(l.sets.map(s => s.r)).toEqual([6,5,6]);
  });
  it('preserves a partial exercise, moves the timer with the set, and uses only remaining sets', () => {
    const a = fresh();
    a.lifts[0].sets[1].done = true;
    a.rest = { lift:0, set:1, end:100, seconds:60 };
    swapLift(a,[],0,'shoulder-press');
    expect(a.lifts.map(l => l.sets.length)).toEqual([1,2,5]);
    expect(a.rest.set).toBe(0);
    expect(a.current).toBe(1);
    a.lifts[1].sets[0].done = true;
    expect(loggedLifts(a).map(l => l.lift)).toEqual(['ohp','shoulder-press']);
    removeLift(a,0);
    expect(a.rest).toBeUndefined();
  });
  it('uses the active unit and restores the planned range on swapping back', () => {
    const a = fresh();
    a.unit = 'kg';
    swapLift(a,[],0,'shoulder-press');
    expect(a.lifts[0].sets[0].w).toBe(22.5);
    swapLift(a,[],0,'ohp',PROGRAMS[0].workouts[1].slots);
    expect(a.lifts[0].reps).toEqual([5,8]);
  });
  it('keeps zero reps as an explicit miss and rejects incomplete or invalid input', () => {
    for (const r of [null, -1, 2.5, Infinity]) expect(validSet({r,w:0,done:false})).toBe(false);
    expect(validSet({w:0,r:0,done:false})).toBe(true);
    const a = fresh();
    a.lifts[0].sets[0] = {w:20,r:0,done:true};
    expect(loggedLifts(a)[0].sets).toEqual([{w:20,r:0}]);
  });
});

describe('progression', () => {
  it('starts a new block from the latest session even when an older rep range matches', () => {
    const slot = {lift:'cable-row',sets:3,reps:[8,12] as [number,number]};
    const recent = {...session(42.5,[6,6,6]), date:'2026-12-01'};
    const old = session(92.5,[9,9,9],[8,12]);
    expect(target(slot,[recent,old],'lb','alternate')).toMatchObject({kind:'scaled', w:35});
    expect(target(slot,[recent,old],'lb','old').w).toBe(92.5);
  });
  it('respects one-rep mode, fractional loads and optional machine snapping', () => {
    const old = LIFTS['cable-row'];
    const slot = defaultSlot(old.id);
    try {
      LIFTS[old.id] = {...old, pace:'single'};
      expect(target(slot,[session(42.5,[7,6,6])],'lb')).toMatchObject({w:42.5,reps:[7,7,6]});
      expect(target(slot,[session(42.5,[8,8,8])],'lb').w).toBe(47.5);
      LIFTS[old.id].snap = true;
      expect(target(slot,[session(42.5,[8,8,8])],'lb').w).toBe(45);
    } finally { LIFTS[old.id] = old; }
  });
  it('rounds same-range targets after switching units', () => {
    expect(target(defaultSlot('cable-row'), [session(100,[6,7,6])], 'kg').w).toBe(45);
  });
});

describe('backups', () => {
  it('round trips active sets and resets preferences on replacement', () => {
    const d = {program:PROGRAMS[0],history:[],active:fresh(),liftPrefs:{bench:{inc:17}}};
    const old = LIFTS.bench.inc;
    expect(importJson(JSON.stringify(d)).active).toEqual(d.active);
    expect(LIFTS.bench.inc).toBe(17);
    expect(() => importJson(JSON.stringify({...d,program:{...d.program,workouts:[]}}))).toThrow();
    expect(LIFTS.bench.inc).toBe(17);
    importJson(JSON.stringify({...d,liftPrefs:{}}));
    expect(LIFTS.bench.inc).toBe(old);
  });
});

it('keeps edits while switching between plans without saving duplicate templates', () => {
  const d = importJson(JSON.stringify({program:PROGRAMS[0],history:[]}));
  d.program.workouts[0].name = 'My day';
  switchPlan(d, PROGRAMS[1]);
  const restored = importJson(JSON.stringify(d));
  switchPlan(restored, restored.savedPrograms![0]);
  expect(restored.program.workouts[0].name).toBe('My day');
  expect(restored.savedPrograms).toHaveLength(0);
});
