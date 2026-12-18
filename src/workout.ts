import { defaultSlot, type Slot } from './program';
import { adjust, incFor, target, type LiftLog, type Session } from './progress';
import type { Active, ActiveLift, ActiveSet } from './store';

export function planLift(a: Active, history: Session[], slot: Slot): ActiveLift {
  const t = adjust(target(slot, history, a.unit, a.program), slot, a.unit, a.feel);
  return { lift: slot.lift, reps: [...slot.reps], target: t, sets: t.reps.map(r => ({ w: t.w, r, done: false })) };
}

// Swapping halfway through keeps the logged work under its original lift.
export function swapLift(a: Active, history: Session[], index: number, id: string, plan: Slot[] = []) {
  const old = a.lifts[index];
  const done = old.sets.filter(s => s.done);
  const slot = { ...(plan.find(s => s.lift === id) ?? defaultSlot(id)) };
  const remaining = old.sets.length - done.length;
  if (remaining) slot.sets = remaining;
  const next = planLift(a, history, slot);
  if (done.length) {
    if (a.rest) {
      if (a.rest.lift > index) a.rest.lift++;
      else if (a.rest.lift === index) a.rest.set = done.indexOf(old.sets[a.rest.set]);
    }
    old.sets = done;
    a.lifts.splice(++index, 0, next);
  } else a.lifts[index] = next;
  a.current = index;
}

export function removeLift(a: Active, index: number) {
  a.lifts.splice(index, 1);
  if (a.rest?.lift === index) delete a.rest;
  else if (a.rest && a.rest.lift > index) a.rest.lift--;
  a.current = Math.max(0, Math.min(index, a.lifts.length - 1));
}

export const validSet = ({ w, r }: ActiveSet) => w !== null && Number.isFinite(w) && w >= 0 &&
  r !== null && Number.isSafeInteger(r) && r >= 0;

// Carry the new load through untouched matching sets. An edit to a completed
// set is a correction, and must never change the plan for the remaining sets.
export function changeSet(l: ActiveLift, index: number, field: 'r' | 'w', value: number | null) {
  const set = l.sets[index];
  const old = set[field];
  set[field] = value;
  if (field !== 'w' || set.done) return;
  for (const next of l.sets.slice(index + 1)) {
    if (next.done || next.w !== old) break;
    next.w = value;
  }
}

export function step(a: Active, l: ActiveLift, i: number, field: 'r' | 'w', direction: number) {
  const jump = field === 'r' ? 1 : incFor(l.lift, a.unit);
  const next = (l.sets[i][field] ?? 0) + direction * jump;
  changeSet(l, i, field, Math.max(0, Math.round(next * 100) / 100));
}

export function loggedLifts(a: Active): LiftLog[] {
  return a.lifts.map(l => ({
    lift: l.lift, reps: l.reps, feel: l.feel,
    sets: l.sets.filter(s => s.done).map(s => ({ w: s.w!, r: s.r! })),
  })).filter(l => l.sets.length);
}

export function totals(s: Session) {
  const sets = s.lifts.flatMap(l => l.sets);
  return { sets: sets.length, volume: Math.round(sets.reduce((sum, x) => sum + x.w * x.r, 0)) };
}
