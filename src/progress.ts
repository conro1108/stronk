// What to lift today. Pure: given a slot and the history, propose weight and
// reps per set. Double progression in tight ranges — beat last time's reps at
// the same weight until every set hits the top of the range, then add weight
// and drop to the bottom (a 5×5 range just adds weight). Two sessions in a row
// with a set under the range at one weight resets 10%; doing fewer sets isn't
// a miss. Progression follows the lift's history in this rep range, so a lift
// on two days in two ranges climbs separately; with no history in this range,
// scale from e1RM.
// A lift never done before borrows from a related lift (same `kin`), scaled by the ratio of their starting weights.
// Snap mode limits suggestions to multiples of the jump, so a
// fixed-bar rack in 10s never gets told 75.
// How it felt pushes weight, not reps: a lift rated light adds weight as soon
// as every set was in range (two jumps if it tops out and two fit in 10%), one
// rated heavy repeats instead of climbing. A weak day never sets a lift back
// (targets come from it or the session before, whichever is stronger), and
// `adjust` shifts today's targets for how you feel going in.

import { liftInfo, related, type Slot } from './program';

export type Unit = 'lb' | 'kg';
export type SetLog = { w: number; r: number };
export type Readiness = 'weak' | 'normal' | 'amped';
export type Effort = 'heavy' | 'normal' | 'light';
export type LiftLog = { lift: string; reps: [number, number]; sets: SetLog[]; feel?: Effort };
export type Session = { id: string; program: string; workout: string; name?: string; date: string; duration?: number; unit: Unit; lifts: LiftLog[]; feel?: Readiness };

export type Target = {
  w: number;
  reps: number[];
  kind: 'new' | 'up' | 'same' | 'deload' | 'scaled';
  note: string;
  prev?: number; // last time's working weight, when this adds to it
  held?: boolean; // earned a jump but felt heavy, so it's repeating
};

const KG = 2.20462;
export const incFor = (lift: string, unit: Unit) => (unit === 'kg' ? liftInfo(lift).inc / 2 : liftInfo(lift).inc);
// Keep fractional stacks when the user already logged them. Snap mode
// restricts the load to exact multiples of the jump.
const grid = (lift: string, unit: Unit) => (liftInfo(lift).snap ? incFor(lift, unit) : unit === 'kg' ? 2.5 : 5);
export const convert = (w: number, from: Unit, to: Unit) => (from === to ? w : to === 'kg' ? w / KG : w * KG);
const roundTo = (w: number, s: number) => Math.round(w / s) * s;
const floorTo = (w: number, s: number) => Math.floor(w / s + 1e-9) * s;
export const e1rm = ({ w, r }: SetLog) => r === 0 ? 0 : w * (1 + r / 30);

/** Newest-first log entries for a lift, weights converted to `unit`. */
export function liftHistory(lift: string, history: Session[], unit: Unit) {
  const out: { session: Session; log: LiftLog }[] = [];
  for (const s of history) {
    for (const l of s.lifts) {
      if (l.lift !== lift || !l.sets.length) continue;
      const sets = l.sets.map((x) => ({ w: convert(x.w, s.unit, unit), r: x.r }));
      out.push({ session: s, log: { ...l, sets } });
    }
  }
  return out.sort((a, b) => b.session.date.localeCompare(a.session.date));
}

const bestSet = (sets: SetLog[]) => sets.reduce((b, s) => (e1rm(s) > e1rm(b) ? s : b));
const fmtBest = (sets: SetLog[]) => `${fmtW(bestSet(sets).w)} × ${bestSet(sets).r}`;

// A logged lift boiled down to one working weight and the reps done there.
// The working weight is the one most sets used (on a tie the middle one, so a
// 180/150/120 drop lands on 150; of two, the heavier), so one
// heavy single or a warm-up doesn't set next time's target. Lighter sets are
// dropped; a heavier set counts as the reps it would have been worth at the
// working weight.
function work(log: LiftLog) {
  const counts = new Map<number, number>();
  for (const { w } of log.sets) counts.set(w, (counts.get(w) ?? 0) + 1);
  const most = Math.max(...counts.values());
  const top = [...counts.keys()].filter(w => counts.get(w) === most).sort((a,b) => a - b);
  const w = top[Math.floor(top.length / 2)];
  const reps = log.sets.filter((s) => s.w === w || (w > 0 && s.w > w)).map((s) => (s.w === w ? s.r : Math.floor(30 * (e1rm(s) / w - 1))));
  return { w, reps };
}

const stronger = (a: Target, b: Target) => (a.w !== b.w ? a.w > b.w : a.reps.reduce((x, y) => x + y, 0) >= b.reps.reduce((x, y) => x + y, 0));

export function target(slot: Slot, history: Session[], unit: Unit, program?: string, keepWeak = false): Target {
  const [min, max] = slot.reps;
  const n = slot.sets;
  const flat = (r: number) => Array(n).fill(r);
  const past = liftHistory(slot.lift, history, unit);

  if (!past.length) {
    const me = liftInfo(slot.lift);
    // Of the related lifts done lately, borrow from the one loaded most like
    // this one: a barbell says more about a machine than one dumbbell does.
    const kin = related(slot.lift)
      .filter((l) => l.start > 0 && me.start > 0)
      .flatMap((l) => liftHistory(l.id, history, unit).slice(0, 1))
      .sort((a, b) => b.session.date.localeCompare(a.session.date));
    const fresh = kin.filter((k) => Date.parse(kin[0].session.date) - Date.parse(k.session.date) < 30 * 864e5);
    const far = (id: string) => Math.abs(Math.log(liftInfo(id).start / me.start));
    const near = fresh.sort((a, b) => far(a.log.lift) - far(b.log.lift))[0]?.log;
    if (near) {
      const from = liftInfo(near.lift);
      const g = grid(slot.lift, unit);
      const best = (Math.max(...near.sets.map(e1rm)) * me.start) / from.start;
      const w = Math.max(g, floorTo(best / (1 + (min + 1) / 30), g));
      return { w, reps: flat(min), kind: 'scaled', note: `Guessed from ${from.name} ${fmtBest(near.sets)} — adjust to feel.` };
    }
    const w = roundTo(convert(liftInfo(slot.lift).start, 'lb', unit), grid(slot.lift, unit));
    return { w, reps: flat(min), kind: 'new', note: 'First time — adjust to something you could do for a couple more.' };
  }

  // Rep ranges progress independently within a program. On a switch, an
  // old matching range may belong to different equipment or a past block.
  // Use only the latest performance until this block has its own history.
  const boundary = program ? past.findIndex(p => p.session.program !== program) : -1;
  const block = boundary < 0 ? past : past.slice(0, Math.max(1, boundary));
  const same = block.filter((p) => p.log.reps[0] === min && p.log.reps[1] === max);
  if (!same.length) {
    const other = past[0].log;
    const last = work(other);
    // Keep a known working load when the new range overlaps what the lifter
    // already did. This also preserves fractional machine stacks.
    if (past[0].session.unit === unit && last.reps.every(r => r >= min && r <= max)) {
      const w = liftInfo(slot.lift).snap ? roundTo(last.w, grid(slot.lift, unit)) : last.w;
      return { w, reps: flat(min), kind: 'same', note: 'New rep range. Start at the low end with your previous weight.' };
    }
    const best = Math.max(...other.sets.map(e1rm));
    const w = floorTo(best / (1 + (min + 1) / 30), grid(slot.lift, unit));
    return { w, reps: flat(min), kind: 'scaled', note: `Scaled from ${fmtBest(other.sets)} at ${other.reps[0]}–${other.reps[1]}.` };
  }

  if (!keepWeak && same.length > 1 && same[0].session.feel === 'weak') {
    const mine = target(slot, history, unit, program, true);
    const before = target(slot, history.filter((s) => s !== same[0].session), unit, program);
    return stronger(mine, before) ? mine : { ...before, note: `Skipping last time's weak day. ${before.note}` };
  }

  const last = work(same[0].log);
  // A unit switch or new equipment can put yesterday's load between plates.
  // Repeats round to the nearest available load, increases to the next one.
  const g = grid(slot.lift, unit);
  const align = same[0].session.unit !== unit || liftInfo(slot.lift).snap;
  const W = align ? roundTo(last.w, g) : last.w;
  const felt = same[0].log.feel;

  const inc = incFor(slot.lift, unit);
  const up = (by: number, note: string): Target => ({ w: (align ? floorTo(last.w, g) : W) + by, reps: flat(min), kind: 'up', note, prev: W });
  const full = last.reps.length >= n;
  const topped = full && last.reps.every((r) => r >= max);
  const across = `${n} × ${max}`;

  if (topped) {
    if (felt === 'heavy') return { w: W, reps: flat(max), kind: 'same', held: true, note: `Hit ${across} but it felt heavy — once more here.` };
    if (felt === 'light') return up(2 * inc <= W * 0.1 ? 2 * inc : inc, `Hit ${across} and it felt light — add weight.`);
    return up(inc, `Hit ${across} last time — add weight.`);
  }

  const prev = same[1] && work(same[1].log);
  const missed = (x: { reps: number[] }) => x.reps.some((r) => r < min);
  if (missed(last) && prev && same[1].session.feel !== 'weak' && prev.w === last.w && missed(prev)) {
    return { w: floorTo(W * 0.9, grid(slot.lift, unit)), reps: flat(min), kind: 'deload', note: `Stalled twice at ${fmtW(W)} — back off 10% and build again.` };
  }
  if (felt === 'light' && full && !missed(last)) return up(inc, `${last.reps.join('·')} felt light — add weight now.`);

  const single = liftInfo(slot.lift).pace === 'single';
  const reps = Array.from({ length: n }, (_, i) => Math.min(max, Math.max(min, last.reps[i] ?? min)));
  if (felt !== 'heavy') {
    // In single-rep mode bring the lowest set up first. Filling in a missed
    // or skipped set is already an increase.
    if (single && full && !missed(last)) {
      const i = reps.indexOf(Math.min(...reps));
      reps[i] = Math.min(max, reps[i] + 1);
    } else if (!single) {
      for (let i = 0; i < n; i++) if (last.reps[i] >= min && reps[i] < max) reps[i]++;
    }
  }

  const ask = min === max ? `Aim for all ${n} sets of ${max}.`
    : felt === 'heavy' ? 'Felt heavy last time. Repeat at this weight.'
    : single ? 'Add one rep at a time, starting with the lowest set.'
    : 'Add one rep to each set below the top of the range.';
  return { w: W, reps, kind: 'same', note: ask };
}

/** Today's target for how you feel going in.
 * Weak skips today's jump, else drops a rep, else (sets already at the bottom,
 * as in 5×5) goes 5% lighter, unless the plates are too coarse for 5%.
 * Amped adds a rep where the range has room, or takes a jump held off on. */
export function adjust(t: Target, slot: Slot, unit: Unit, feel: Readiness = 'normal'): Target {
  const [min, max] = slot.reps;
  if (feel === 'amped') {
    if (t.reps.some((r) => r < max)) return { ...t, reps: t.reps.map((r) => Math.min(max, r + 1)), note: `Try one extra rep on each set below the top of the range.` };
    if (t.held) return { ...t, w: t.w + incFor(slot.lift, unit), reps: t.reps.map(() => min), kind: 'up', prev: t.w, held: false, note: 'Take the increase held back after the last heavy session.' };
    return t;
  }
  if (feel !== 'weak') return t;
  if (t.kind === 'up' && t.prev != null) return { ...t, w: t.prev, kind: 'same', note: `You earned an increase. Stay at ${fmtW(t.prev)} today.` };
  const fewer = { ...t, reps: t.reps.map((r) => Math.max(min, r - 1)), note: `Take one rep off each set where the range allows.` };
  if (t.reps.every((r) => r > min)) return fewer;
  const w = floorTo(t.w * 0.95, grid(slot.lift, unit));
  if (w > 0 && w < t.w && w >= t.w * 0.9) return { ...t, w, note: `Lighter day. Reduce the usual ${fmtW(t.w)} target to ${fmtW(w)}.` };
  return fewer.reps.some((r, i) => r < t.reps[i]) ? fewer : t;
}

/** Trim float noise from unit conversion: show at most two decimals. */
export const fmtW = (w: number) => String(Math.round(w * 100) / 100);
