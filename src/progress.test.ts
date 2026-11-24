import { describe, expect, it } from 'vitest';
import { adjust, target, type Session } from './progress';

const bench = { lift: 'bench', sets: 3, reps: [5, 8] as [number, number] };
let n = 0;
const sess = (w: number, reps: number[], range: [number, number] = [5, 8]): Session => ({
  id: String(n++), program: 'p', workout: 'w', date: new Date(2026, 0, n).toISOString(), unit: 'lb',
  lifts: [{ lift: 'bench', reps: range, sets: reps.map((r) => ({ w, r })) }],
});
const hist = (...s: Session[]) => s.reverse(); // newest first

describe('target', () => {
  it('starts from the catalog guess', () => {
    expect(target(bench, [], 'lb')).toMatchObject({ kind: 'new', w: 95, reps: [5, 5, 5] });
  });
  it('adds a rep per set until the top of the range', () => {
    expect(target(bench, hist(sess(135, [8, 7, 5])), 'lb')).toMatchObject({ kind: 'same', w: 135, reps: [8, 8, 6] });
  });
  it('adds weight once every set hits the top', () => {
    expect(target(bench, hist(sess(135, [8, 8, 8])), 'lb')).toMatchObject({ kind: 'up', w: 140, reps: [5, 5, 5] });
  });
  it('deloads after two misses at one weight', () => {
    expect(target(bench, hist(sess(135, [5, 4, 4]), sess(135, [5, 4, 3])), 'lb')).toMatchObject({ kind: 'deload', w: 120 });
  });
  it('progresses from the same rep range when the lift is on two days', () => {
    expect(target(bench, hist(sess(135, [8, 8, 8]), sess(60, [20, 20, 20], [12, 20])), 'lb')).toMatchObject({ kind: 'up', w: 140 });
  });
  it('uneven sets: targets the weight most sets used, short sessions are not misses', () => {
    const mix = (...sets: [number, number][]): Session => ({ ...sess(0, []), lifts: [{ lift: 'bench', reps: [5, 8], sets: sets.map(([w, r]) => ({ w, r })) }] });
    expect(target(bench, hist(mix([100, 8], [100, 7], [110, 3])), 'lb')).toMatchObject({ kind: 'same', w: 100, reps: [8, 8, 7] });
    expect(target(bench, hist(mix([60, 10], [100, 8], [100, 8], [100, 8])), 'lb')).toMatchObject({ kind: 'up', w: 105 });
    expect(target(bench, hist(sess(135, [6, 6]), sess(135, [7, 6])), 'lb')).toMatchObject({ kind: 'same', w: 135, reps: [8, 7, 5] });
  });
  it('how it felt: heavy repeats, light adds weight now, a weak day never sets back', () => {
    const felt = (x: Session, feel: 'heavy' | 'light') => ({ ...x, lifts: [{ ...x.lifts[0], feel }] });
    expect(target(bench, hist(felt(sess(135, [6, 6, 6]), 'heavy')), 'lb')).toMatchObject({ w: 135, reps: [6, 6, 6] });
    expect(target(bench, hist(felt(sess(135, [8, 8, 8]), 'heavy')), 'lb')).toMatchObject({ w: 135, reps: [8, 8, 8] });
    expect(target(bench, hist(felt(sess(135, [6, 6, 6]), 'light')), 'lb')).toMatchObject({ kind: 'up', w: 140, reps: [5, 5, 5] });
    const weak = { ...sess(125, [5, 5, 4]), feel: 'weak' as const };
    expect(target(bench, hist(sess(135, [7, 6, 6]), weak), 'lb')).toMatchObject({ w: 135, reps: [8, 7, 7] });
  });
  it('adjusts today for how you feel going in', () => {
    const t = target(bench, hist(sess(135, [6, 6, 5])), 'lb'); // 135 × 7·7·6
    expect(adjust(t, bench, 'lb', 'amped')).toMatchObject({ w: 135, reps: [8, 8, 7] });
    expect(adjust(t, bench, 'lb', 'weak')).toMatchObject({ w: 135, reps: [6, 6, 5] });
    expect(adjust({ ...t, reps: [5, 5, 5] }, bench, 'lb', 'weak')).toMatchObject({ w: 125, reps: [5, 5, 5] });
  });
  it('5×5 only moves weight; feel steers the jump', () => {
    const five = { lift: 'bench', sets: 5, reps: [5, 5] as [number, number] };
    const s5 = (w: number, reps: number[], feel?: 'heavy' | 'light') => ({ ...sess(w, reps, [5, 5]), lifts: [{ lift: 'bench', reps: [5, 5] as [number, number], sets: reps.map((r) => ({ w, r })), feel }] });
    expect(target(five, hist(s5(185, [5, 5, 5, 5, 5])), 'lb')).toMatchObject({ kind: 'up', w: 190, reps: [5, 5, 5, 5, 5] });
    expect(target(five, hist(s5(185, [5, 5, 5, 5, 5], 'light')), 'lb')).toMatchObject({ w: 195 });
    expect(target(five, hist(s5(185, [5, 5, 5, 4, 3])), 'lb')).toMatchObject({ kind: 'same', w: 185, reps: [5, 5, 5, 5, 5] });
    const held = target(five, hist(s5(185, [5, 5, 5, 5, 5], 'heavy')), 'lb');
    expect(held).toMatchObject({ w: 185, held: true });
    expect(adjust(held, five, 'lb', 'amped')).toMatchObject({ kind: 'up', w: 190 });
    expect(adjust(target(five, hist(s5(185, [5, 5, 5, 5, 5])), 'lb'), five, 'lb', 'weak')).toMatchObject({ w: 185 });
  });
  it('guesses a new lift from a related one', () => {
    const t = target({ ...bench, lift: 'chest-press' }, hist(sess(190, [8, 8, 8])), 'lb');
    expect(t).toMatchObject({ kind: 'scaled', w: 165 });
    expect(target({ ...bench, lift: 'squat' }, hist(sess(190, [8, 8, 8])), 'lb').kind).toBe('new');
  });
  it('scales across rep ranges and units', () => {
    const t = target(bench, hist(sess(100, [12, 12, 12], [8, 12])), 'kg');
    expect(t.kind).toBe('scaled');
    expect(t.w % 2.5).toBe(0);
    expect(t.w).toBeGreaterThan(45);
  });
});

it('snaps suggestions to a jump the user set', async () => {
  const { LIFTS } = await import('./program');
  LIFTS.row = { ...LIFTS.row, inc: 10, snap: true };
  expect(target({ lift: 'row', sets: 3, reps: [6, 10] }, [], 'lb').w).toBe(80);
});
