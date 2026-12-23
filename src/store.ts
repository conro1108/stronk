// Everything persisted, in one localStorage key: settings, the user's editable
// program, custom lifts, finished sessions and the in-progress one. Also JSON
// export/import, since browser storage is the only copy of the data. Custom
// lifts and per-lift prefs are written into LIFTS at load, so the rest of the
// app just reads liftInfo().

import { LIFTS, PROGRAMS, type Lift, type Program } from './program';
import type { Effort, Readiness, Session, Target, Unit } from './progress';

export type ActiveSet = { w: number | null; r: number | null; done: boolean };
export type ActiveLift = { lift: string; reps: [number, number]; target: Target; sets: ActiveSet[]; feel?: Effort };
export type Active = {
  program: string; workout: string; name?: string; started: number; unit: Unit; lifts: ActiveLift[]; feel?: Readiness;
  current?: number;
  rest?: { end: number; seconds: number; lift: number; set: number };
};

export type Data = {
  v: number;
  unit: Unit;
  program: Program;
  savedPrograms?: Program[];
  customLifts: Lift[];
  liftPrefs: Record<string, { inc?: number; rest?: number; snap?: boolean; pace?: Lift['pace'] }>; // per-lift overrides, inc in lb
  history: Session[]; // newest first
  active: Active | null;
  beep?: boolean; // sound when rest ends; off unless turned on
};

const KEY = 'stronk';

export const copyProgram = (p: Program): Program => JSON.parse(JSON.stringify(p));

// Unmodified templates are always available. Keep edited plans alongside
// them, so trying another routine does not throw away the user's work.
export function switchPlan(d: Data, next: Program) {
  const saved = (d.savedPrograms ??= []);
  const index = saved.indexOf(next);
  if (index >= 0) saved.splice(index, 1);
  const current = JSON.stringify(d.program);
  if (![...PROGRAMS, ...saved, next].some(p => JSON.stringify(p) === current)) saved.unshift(d.program);
  d.program = copyProgram(next);
}

function fresh(): Data {
  return { v: 4, unit: 'lb', program: copyProgram(PROGRAMS[0]), customLifts: [], liftPrefs: {}, history: [], active: null };
}

const catalog = { ...LIFTS };

function adopt(d: Data) {
  for (const key of Object.keys(LIFTS)) delete LIFTS[key];
  Object.assign(LIFTS, catalog);
  if (d.v < 2) retune(d);
  if (d.v < 3) lighten(d);
  for (const l of d.customLifts) LIFTS[l.id] = l;
  if (d.v < 4) extend(d);
  for (const [id, pref] of Object.entries(d.liftPrefs)) if (LIFTS[id]) LIFTS[id] = { ...LIFTS[id], ...pref };
  return d;
}

// v2 tightened rep ranges (5×5 big three, 6–8, 10–12): a saved program keeps
// its lifts and order but takes the catalog's new sets and reps.
function retune(d: Data) {
  for (const l of d.customLifts) {
    const b = l.base && LIFTS[l.base];
    l.reps = b && b.reps ? [...b.reps] : undefined;
    l.sets = b ? b.sets : undefined;
  }
  const custom = new Map(d.customLifts.map((l) => [l.id, l]));
  for (const w of d.program.workouts)
    for (const s of w.slots) {
      const l = custom.get(s.lift) ?? LIFTS[s.lift];
      Object.assign(s, { reps: [...(l?.reps ?? [6, 8])], sets: l?.sets ?? s.sets });
    }
  d.v = 2;
}

// v3 moved light work from 10–12 to 8–10; other ranges the user set stay put.
function lighten(d: Data) {
  const move = (r?: [number, number]) => r?.[0] === 10 && r[1] === 12 && ((r[0] = 8), (r[1] = 10));
  for (const l of d.customLifts) move(l.reps);
  for (const w of d.program.workouts) for (const s of w.slots) move(s.reps);
  d.v = 3;
}

// v4 added two short lifts to the end of each every-other-day workout. Edited
// copies get them too, unless that day already trains the movement.
function extend(d: Data) {
  const extra: Record<string, string[]> = {
    'alternate-a': ['hammer-curl', 'cable-crunch'],
    'alternate-b': ['face-pull', 'calf'],
    'alternate-c': ['overhead-ext', 'cable-crunch'],
  };
  for (const p of [d.program, ...(d.savedPrograms ?? [])]) {
    if (p.id !== 'alternate') continue;
    p.blurb = PROGRAMS.find((t) => t.id === p.id)!.blurb;
    for (const w of p.workouts)
      for (const lift of extra[w.id] ?? [])
        if (!w.slots.some((s) => s.lift === lift || LIFTS[s.lift]?.kin === LIFTS[lift].kin)) w.slots.push({ lift, sets: 2, reps: [10, 15] });
  }
  d.v = 4;
}

export function load(): Data {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return adopt({ ...fresh(), ...JSON.parse(raw) });
  } catch {}
  return fresh();
}

export const save = (d: Data) => localStorage.setItem(KEY, JSON.stringify(d));

export function exportJson(d: Data) {
  const blob = new Blob([JSON.stringify(d, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `stronk-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

// Validate before replacing the live catalog. IDs appear in URLs and HTML
// attributes, and an invalid set count can make the entire home view fail.
function validate(d: Data) {
  function check(ok: unknown) {
    if (!ok) throw new Error('Invalid stronk backup. Check the file and try again.');
  }
  const text = (v: unknown) => typeof v === 'string';
  const id = (v: string) => text(v) && /^[a-zA-Z0-9_-]+$/.test(v) && !(v in Object.prototype);
  const unit = (v: Unit) => v === 'lb' || v === 'kg';
  const weight = (v: number | null) => v != null && Number.isFinite(v) && v >= 0;
  const count = (v: number) => Number.isSafeInteger(v) && v > 0 && v <= 1000;
  const range = (v: number[]) => Array.isArray(v) && count(v[0]) && count(v[1]) && v[0] <= v[1];
  const positive = (v: number) => Number.isFinite(v) && v > 0;
  check([1, 2, 3, 4].includes(d.v) && unit(d.unit) && id(d.program.id) && text(d.program.name));
  check(d.savedPrograms == null || Array.isArray(d.savedPrograms));
  for (const p of [d.program,...(d.savedPrograms ?? [])]) {
    check(id(p.id) && text(p.name) && Array.isArray(p.workouts) && p.workouts.length > 0);
    for (const w of p.workouts) {
      check(id(w.id) && text(w.name) && Array.isArray(w.slots));
      for (const s of w.slots) check(id(s.lift) && count(s.sets) && range(s.reps));
    }
  }
  check(Array.isArray(d.customLifts) && d.liftPrefs && typeof d.liftPrefs === 'object');
  for (const l of d.customLifts) {
    check(id(l.id) && !catalog[l.id] && text(l.name) && positive(l.inc) && positive(l.rest) && weight(l.start));
    check((l.base == null || id(l.base)) && (!l.reps || range(l.reps)) && (l.sets == null || count(l.sets)));
  }
  for (const [key,p] of Object.entries(d.liftPrefs)) {
    check(id(key) && p && Object.keys(p).every(k => ['inc','rest','snap','pace'].includes(k)));
    check((!('inc' in p) || positive(p.inc!)) && (!('rest' in p) || positive(p.rest!)));
  }
  check(Array.isArray(d.history));
  for (const s of d.history) {
    check(id(s.id) && unit(s.unit) && text(s.date) && Number.isFinite(Date.parse(s.date)) && Array.isArray(s.lifts));
    check(id(s.workout) && (s.name == null || text(s.name)) && (!s.feel || ['weak','normal','amped'].includes(s.feel)));
    for (const l of s.lifts) {
      check(id(l.lift) && range(l.reps) && Array.isArray(l.sets) && (!l.feel || ['light','normal','heavy'].includes(l.feel)));
      for (const x of l.sets) check(weight(x.w) && weight(x.r));
    }
  }
  const a = d.active;
  if (a !== null) {
    check(unit(a.unit) && Number.isFinite(a.started) && id(a.workout) && Array.isArray(a.lifts));
    check((a.name == null || text(a.name)) && (!a.feel || ['weak','normal','amped'].includes(a.feel)));
    for (const l of a.lifts) {
      check(id(l.lift) && range(l.reps) && Array.isArray(l.sets) && text(l.target.note) && weight(l.target.w));
      for (const x of l.sets) {
        check((x.w === null || weight(x.w)) && (x.r === null || weight(x.r)) && typeof x.done === 'boolean');
      }
    }
    if (a.current == null || !Number.isInteger(a.current) || !a.lifts[a.current]) delete a.current;
    if (a.rest && !(positive(a.rest.end) && positive(a.rest.seconds) && a.lifts[a.rest.lift]?.sets[a.rest.set]?.done)) delete a.rest;
  }
}

export function importJson(text: string): Data {
  const d = JSON.parse(text);
  if (!d || !Array.isArray(d.history) || !d.program?.workouts) throw new Error('Not a stronk backup');
  const next = { ...fresh(), ...d };
  validate(next);
  return adopt(next);
}

/** `base` makes it a version of an existing lift (another machine, say): same
 * group, jump, rest and starting weight, but its own id and so its own history. */
export function addCustomLift(d: Data, name: string, base?: string): string {
  const slug = 'c-' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  let id = slug;
  for (let i = 2; LIFTS[id]; i++) id = `${slug}-${i}`;
  const lift: Lift = base && LIFTS[base] ? { ...LIFTS[base], id, name, base: LIFTS[base].base ?? base } : { id, name, inc: 5, start: 0, rest: 90 };
  d.customLifts.push(lift);
  LIFTS[id] = lift;
  return id;
}

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
