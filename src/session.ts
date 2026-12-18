import { liftInfo } from './program';
import { fmtW, liftHistory, type Session } from './progress';
import type { Active, ActiveLift } from './store';
import { IC, back, esc, thumb, describeSets } from './ui';

export const completed = (l: ActiveLift) => l.sets.filter(s => s.done).length;
export const complete = (l: ActiveLift) => l.sets.length === completed(l);
export const nextIndex = (a: Active) => a.lifts.findIndex(l => !complete(l));

export function exerciseList(a: Active) {
  return a.lifts.map((l,i) => {
    const name = esc(liftInfo(l.lift).name);
    const done = complete(l);
    const next = l.sets.find(s => !s.done);
    return `<div class="exercise ${i === a.current ? 'current' : ''} ${done ? 'complete' : ''}">
      <button class="choose" data-act="choose" data-l="${i}" aria-pressed="${i === a.current}">
        ${thumb(l.lift)}<span>${name}<small>${next ? `${next.w === null ? '–' : fmtW(next.w)} ${a.unit} × ${next.r ?? '–'} reps` : 'Complete'}</small></span>
        <span class="count">${done ? IC.tick : `${completed(l)} / ${l.sets.length}`}</span>
      </button>
      <button class="icon" data-act="swap" data-l="${i}" aria-label="Swap ${name}">${IC.swap}</button>
    </div>`;
  }).join('') + `<button class="wide" data-act="addlift">${IC.plus} Add exercise</button>
    <button class="wide danger" data-act="discard">Discard workout</button>`;
}

export function session(a: Active, history: Session[], title: string, selected: number | null) {
  const all = a.lifts.flatMap(l => l.sets);
  const done = all.filter(s => s.done).length;
  const li = a.current ?? 0;
  const l = a.lifts[li];
  return `<header class="top live">${back('#/')}<div><h1>${esc(title)}</h1>
      <small><span id="clock"></span> · ${done} of ${all.length} sets${a.feel ? ' · ' + a.feel : ''}</small></div>
      <button class="finish" data-act="finish">Finish</button>
      <i class="prog" style="--p:${all.length ? done / all.length : 0}"></i></header>
    <div class="queue">${exerciseList(a)}</div>
    ${l ? controls(a, history, li, l, selected) : ''}`;
}

function controls(a: Active, history: Session[], li: number, l: ActiveLift, selected: number | null) {
  const i = selected != null && l.sets[selected] ? selected : l.sets.findIndex(s => !s.done);
  const set = l.sets[i];
  const last = liftHistory(l.lift, history, a.unit)[0]?.log;
  const another = nextIndex(a) !== -1;
  const summary = complete(l)
    ? 'Today · ' + describeSets(l.sets.map(s => ({w:s.w!,r:s.r!})),a.unit)
    : last ? 'Last · ' + describeSets(last.sets, a.unit) : esc(l.target.note);
  const stepper = (field: 'w' | 'r', label: string) => {
    const attr = `data-l="${li}" data-s="${i}" data-f="${field}"`;
    return `<div class="stepper">
      <button data-act="step" ${attr} data-d="-1" aria-label="Decrease ${label}">${IC.minus}</button>
      <label><span>${label}</span><input ${attr} inputmode="${field === 'w' ? 'decimal' : 'numeric'}" value="${set[field] ?? ''}" aria-label="${label}" enterkeyhint="done"></label>
      <button data-act="step" ${attr} data-d="1" aria-label="Increase ${label}">${IC.plus}</button>
    </div>`;
  };
  return `<section class="dock">
    <div class="dock-title"><button data-act="detail" class="details"><b>${esc(liftInfo(l.lift).name)}</b>
      <small>${summary}</small></button>
      <button class="icon" data-act="detail" aria-label="Exercise options and target details">${IC.more}</button></div>
    <div class="set-tabs">${l.sets.map((x, j) => `
      <button data-act="selectset" data-s="${j}" aria-pressed="${i === j}" class="${x.done ? 'checked' : ''}"
        aria-label="Set ${j + 1}, ${x.w} ${a.unit} × ${x.r}${x.done ? ', logged' : ''}">
        ${x.done ? IC.tick : ''}${j + 1}</button>`).join('')}
      <button data-act="addset" aria-label="Add set">${IC.plus}</button></div>
    ${set ? `<div class="steppers">${stepper('w','Weight (' + a.unit + ')')}${stepper('r','Reps')}</div>
      <div class="actions">${set.done ? '<button data-act="undo">Undo set</button>' : ''}
        <button class="primary big" data-act="check" data-l="${li}" data-s="${i}">${IC.tick} ${set.done ? 'Done' : 'Log set ' + (i + 1)}</button></div>`
    : `<div class="rating">Effort <div class="seg">${(['heavy','normal','light'] as const).map(v =>
      `<button data-act="rate" data-l="${li}" data-v="${v}" aria-pressed="${(l.feel ?? 'normal') === v}">${v}</button>`).join('')}</div></div>
      <button class="primary big" data-act="${another ? 'next' : 'finish'}">${another ? 'Next exercise' : 'Finish workout'} ${IC.right}</button>`}
    </section>`;
}
