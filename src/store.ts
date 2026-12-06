// Everything persisted, in one localStorage key: settings, the user's editable
// program, custom lifts, finished sessions and the in-progress one. Also JSON
// export/import, since browser storage is the only copy of the data. Custom
// lifts and per-lift prefs are written into LIFTS at load, so the rest of the
// app just reads liftInfo().

import { LIFTS, PROGRAMS, type Lift, type Program } from './program';
import type { Effort, Readiness, Session, Target, Unit } from './progress';

export type ActiveSet = { w: number | null; r: number | null; done: boolean };
export type ActiveLift = { lift: string; reps: [number, number]; target: Target; sets: ActiveSet[]; feel?: Effort };
export type Active = { program: string; workout: string; started: number; unit: Unit; lifts: ActiveLift[]; feel?: Readiness };

export type Data = {
  v: number;
  unit: Unit;
  program: Program;
  customLifts: Lift[];
  liftPrefs: Record<string, { inc?: number; rest?: number; snap?: boolean }>; // per-lift overrides, inc in lb
  history: Session[]; // newest first
  active: Active | null;
};

const KEY = 'stronk';

export const copyProgram = (p: Program): Program => JSON.parse(JSON.stringify(p));

function fresh(): Data {
  return { v: 3, unit: 'lb', program: copyProgram(PROGRAMS[0]), customLifts: [], liftPrefs: {}, history: [], active: null };
}

function adopt(d: Data) {
  if (d.v < 2) retune(d);
  if (d.v < 3) lighten(d);
  for (const l of d.customLifts) LIFTS[l.id] = l;
  for (const [id, pref] of Object.entries(d.liftPrefs)) if (LIFTS[id]) LIFTS[id] = { ...LIFTS[id], ...pref };
  return d;
}

// v2 tightened rep ranges (5×5 big three, 6–8, 10–12): a saved program keeps
// its lifts and order but takes the catalog's new sets and reps.
function retune(d: Data) {
  for (const l of d.customLifts) {
    const b = l.base && LIFTS[l.base];
    l.reps = b ? b.reps : undefined;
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

export function load(): Data {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return adopt({ ...fresh(), ...JSON.parse(raw) });
  } catch {}
  return fresh();
}

export const save = (d: Data) => localStorage.setItem(KEY, JSON.stringify(d));

export function exportJson(d: Data) {
  const blob = new Blob([JSON.stringify({ ...d, active: null }, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `stronk-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

export function importJson(text: string): Data {
  const d = JSON.parse(text);
  if (!d || !Array.isArray(d.history) || !d.program?.workouts) throw new Error('Not a stronk backup');
  return adopt({ ...fresh(), ...d, active: null });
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
