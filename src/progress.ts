// What to lift today. Pure: given a slot and the history, propose weight and
// reps per set. Double progression in tight ranges — beat last time's reps at
// the same weight until every set hits the top of the range, then add weight
// and drop to the bottom (a 5×5 range just adds weight). Two sessions in a row
// with a set under the range at one weight resets 10%; doing fewer sets isn't
// a miss. Progression follows the lift's history in this rep range, so a lift
// on two days in two ranges climbs separately; with no history in this range,
// scale from e1RM.
// A lift never done before borrows from a related lift (same `kin`), scaled by the ratio of their starting weights.
// If the user set a lift's jump, suggestions land on multiples of it, so a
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
export type Session = { id: string; program: string; workout: string; name?: string; date: string; unit: Unit; lifts: LiftLog[]; feel?: Readiness };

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
// Plates load in 5s (2.5 kg) whatever the jump; a jump the user set (fixed bars,
// machine stacks) means only multiples of it exist.
const grid = (lift: string, unit: Unit) => (liftInfo(lift).snap ? incFor(lift, unit) : unit === 'kg' ? 2.5 : 5);
export const convert = (w: number, from: Unit, to: Unit) => (from === to ? w : to === 'kg' ? w / KG : w * KG);
const roundTo = (w: number, s: number) => Math.round(w / s) * s;
const floorTo = (w: number, s: number) => Math.floor(w / s + 1e-9) * s;
export const e1rm = ({ w, r }: SetLog) => w * (1 + r / 30);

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
  const count = (w: number) => log.sets.filter((s) => s.w === w).length;
  const ws = [...new Set(log.sets.map((s) => s.w))].sort((a, b) => a - b);
  const top = ws.filter((x) => count(x) === Math.max(...ws.map(count)));
  const w = top[Math.floor(top.length / 2)];
  const reps = log.sets.filter((s) => s.w >= w).map((s) => (s.w === w ? s.r : Math.floor(30 * (e1rm(s) / w - 1))));
  return { w, reps };
}

const stronger = (a: Target, b: Target) => (a.w !== b.w ? a.w > b.w : a.reps.reduce((x, y) => x + y, 0) >= b.reps.reduce((x, y) => x + y, 0));

export function target(slot: Slot, history: Session[], unit: Unit, keepWeak = false): Target {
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

  const same = past.filter((p) => p.log.reps[0] === min && p.log.reps[1] === max);
  if (!same.length) {
    const other = past[0].log;
    const best = Math.max(...other.sets.map(e1rm));
    const w = floorTo(best / (1 + (min + 1) / 30), grid(slot.lift, unit));
    return { w, reps: flat(min), kind: 'scaled', note: `Scaled from ${fmtBest(other.sets)} at ${other.reps[0]}–${other.reps[1]}.` };
  }

  if (!keepWeak && same.length > 1 && same[0].session.feel === 'weak') {
    const mine = target(slot, history, unit, true);
    const before = target(slot, history.filter((s) => s !== same[0].session), unit);
    return stronger(mine, before) ? mine : { ...before, note: `Skipping last time's weak day. ${before.note}` };
  }

  const last = work(same[0].log);
  const W = last.w;
  const felt = same[0].log.feel;

  const inc = incFor(slot.lift, unit);
  const up = (by: number, note: string): Target => ({ w: W + by, reps: flat(min), kind: 'up', note, prev: W });
  const full = last.reps.length >= n;
  const topped = full && last.reps.every((r) => r >= max);
  const across = min === max ? `${n}×${max}` : `${max}s across`;

  if (topped) {
    if (felt === 'heavy') return { w: W, reps: flat(max), kind: 'same', held: true, note: `Hit ${across} but it felt heavy — once more here.` };
    if (felt === 'light') return up(2 * inc <= W * 0.1 ? 2 * inc : inc, `Hit ${across} and it felt light — add weight.`);
    return up(inc, `Hit ${across} last time — add weight.`);
  }

  const prev = same[1] && work(same[1].log);
  const missed = (x: { reps: number[] }) => x.reps.some((r) => r < min);
  if (missed(last) && prev && prev.w === W && missed(prev)) {
    return { w: floorTo(W * 0.9, grid(slot.lift, unit)), reps: flat(min), kind: 'deload', note: `Stalled twice at ${fmtW(W)} — back off 10% and build again.` };
  }
  if (felt === 'light' && full && !missed(last)) return up(inc, `${last.reps.join('·')} felt light — add weight now.`);

  const step = felt === 'heavy' ? 0 : 1;
  const reps = Array.from({ length: n }, (_, i) => Math.min(max, Math.max(min, (last.reps[i] ?? min - 1) + step)));
  const mixed = same[0].log.sets.some((x) => x.w !== W);
  const ask = min === max ? (felt === 'heavy' ? 'Felt heavy — get every rep.' : `Get all ${n}×${max}.`) : felt === 'heavy' ? 'Felt heavy — match it.' : 'Beat it by a rep.';
  return { w: W, reps, kind: 'same', note: `Last: ${last.reps.join('·')}${mixed ? ` at ${fmtW(W)}` : ''}. ${ask}` };
}

/** Today's target for how you feel going in.
 * Weak skips today's jump, else drops a rep, else (sets already at the bottom,
 * as in 5×5) goes 5% lighter, unless the plates are too coarse for 5%.
 * Amped adds a rep where the range has room, or takes a jump held off on. */
export function adjust(t: Target, slot: Slot, unit: Unit, feel: Readiness = 'normal'): Target {
  const [min, max] = slot.reps;
  if (feel === 'amped') {
    if (t.reps.some((r) => r < max)) return { ...t, reps: t.reps.map((r) => Math.min(max, r + 1)), note: `${t.note} Amped: a rep more.` };
    if (t.held) return { ...t, w: t.w + incFor(slot.lift, unit), reps: t.reps.map(() => min), kind: 'up', prev: t.w, held: false, note: `${t.note} Amped: take the jump instead.` };
    return t;
  }
  if (feel !== 'weak') return t;
  if (t.kind === 'up' && t.prev) return { ...t, w: t.prev, kind: 'same', note: `${t.note} Weak day: stay at ${fmtW(t.prev)}.` };
  const fewer = { ...t, reps: t.reps.map((r) => Math.max(min, r - 1)), note: `${t.note} Weak day: a rep less.` };
  if (t.reps.every((r) => r > min)) return fewer;
  const w = floorTo(t.w * 0.95, grid(slot.lift, unit));
  if (w > 0 && w < t.w && w >= t.w * 0.9) return { ...t, w, note: `${t.note} Weak day: 5% lighter.` };
  return fewer.reps.some((r, i) => r < t.reps[i]) ? fewer : t;
}

/** Trim float noise from unit conversion: 102.06 -> 102, 61.25 stays. */
export const fmtW = (w: number) => String(Math.round(w * 4) / 4);
