// Hash-routed screens, with a shared bottom sheet for choices and details.
import './style.css';
import { LIFTS, PROGRAMS, defaultSlot, liftInfo, related, type Workout, type Slot } from './program';
import { adjust, e1rm, fmtW, incFor, liftHistory, target, type Effort, type Readiness, type Session, type Target } from './progress';
import { addCustomLift, switchPlan, exportJson, importJson, load, save, uid, type Active, type Data } from './store';
import { seed } from './dev';
import { FORMS, cues, formSvg, hasForm } from './form';
import { IC, back, esc, day, nav, thumb } from './ui';
import { session, nextIndex, complete } from './session';
import { changeSet, step, loggedLifts, planLift, swapLift, removeLift, totals, validSet } from './workout';

let D: Data = load();
let toastTimer = 0;
function commit() {
  try { save(D); }
  catch { toast('Could not save on this device. Export a backup in Settings.'); }
}

const params = new URLSearchParams(location.search);
if (import.meta.env.DEV && (params.has('wipe') || params.has('seed'))) {
  D.active = null;
  D.history = params.has('seed') ? seed(D, Number(params.get('seed')) || 6) : [];
  commit();
  history.replaceState(null, '', location.pathname + location.hash);
}

const app = document.getElementById('app')!;
const go = (hash: string) => (location.hash = hash);
let picked: string | null = null;
let editingLog: string | null = null;
let feeling: Readiness = 'normal';
let selected: number | null = null;
const workoutName = (id: string) => D.program.workouts.find(w => w.id === id)?.name ?? 'Workout';
const sessionName = (s: Session) => s.name || workoutName(s.workout);

function nextWorkout(): Workout {
  const ws = D.program.workouts;
  const last = D.history.find(s => ws.some(w => w.id === s.workout));
  if (!last) return ws[0];
  return ws[(ws.findIndex(w => w.id === last.workout) + 1) % ws.length];
}

const MARK: Record<Target['kind'], string> = { up: IC.up, same: '', deload: IC.down, new: '', scaled: '≈' };
const mark = (k: Target['kind']) => `<span class="mark ${k}">${MARK[k]}</span>`;
const counts = (w: Workout) => `${w.slots.length} exercises · ${w.slots.reduce((n,s) => n + s.sets, 0)} sets`;

function planRow(slot: Workout['slots'][number]) {
  const t = adjust(target(slot, D.history, D.unit, D.program.id), slot, D.unit, feeling);
  const reps = new Set(t.reps).size === 1 ? `${slot.sets} × ${t.reps[0]}` : t.reps.join('·');
  return `<a class="plan-row" href="#/lift/${slot.lift}">${thumb(slot.lift)}<b>${esc(liftInfo(slot.lift).name)}</b>
    <span>${mark(t.kind)}${fmtW(t.w)} <small>${D.unit}</small></span><span class="reps">${reps}</span></a>`;
}

function home() {
  const next = nextWorkout();
  const w = D.program.workouts.find(x => x.id === picked) ?? next;
  const a = D.active;
  const sets = a?.lifts.flatMap(l => l.sets) ?? [];
  return `<header class="top brand"><h1 class="logo"><i></i>stronk</h1>
    <a class="icon" href="#/settings" aria-label="Settings">${IC.settings}</a></header>
    <section class="hero">
      <p class="eyebrow">${a ? 'In progress' : w.id === next.id ? 'Up next' : 'Today'}</p>
      ${a ? `<h2>${esc(a.name ?? workoutName(a.workout))}</h2>
        <p>${sets.filter(s => s.done).length} of ${sets.length} sets · <span id="clock"></span></p>`
        : `<button class="day-choice" data-act="days"><h2>${esc(w.name)}</h2>${IC.chevron}</button>
          <p>${counts(w)}</p>`}
      <button class="primary big" data-act="${a ? 'resume' : 'start'}" data-w="${w.id}">${IC.play} ${a ? 'Resume' : 'Start workout'}</button>
    </section>
    ${a ? `<h3>Workout progress</h3>${a.lifts.map((l,i) => `<button class="option" data-act="choose" data-l="${i}">${thumb(l.lift)}${esc(liftInfo(l.lift).name)}<small>${l.sets.filter(s => s.done).length} / ${l.sets.length}</small></button>`).join('')}`
      : `<div class="heading"><h3>Today's plan</h3><button data-act="readiness">${IC.pulse} ${feeling} ${IC.chevron}</button></div>
        <div class="plan">${w.slots.map(planRow).join('') || '<a class="wide" href="#/edit">Add exercises in Program</a>'}</div>`}
      ${nav('train')}`;
}

function historyView() {
  let month = '';
  const rows = D.history.map(s => {
    const label = new Date(s.date).toLocaleDateString(undefined,{ month: 'long', year: 'numeric' });
    const title = month === label ? '' : `<h3>${label}</h3>`;
    month = label;
    const { sets, volume } = totals(s);
    return `${title}<a class="option" href="#/log/${s.id}"><span>${esc(sessionName(s))}<small>${day(s.date)} · ${sets} sets${s.duration ? ' · ' + Math.round(s.duration / 60) + ' min' : ''}</small></span>
      <small>${volume.toLocaleString()} ${s.unit}</small>${IC.right}</a>`;
  }).join('');
  return `<header class="top"><h1>History</h1><button data-act="browse">${IC.chart} By exercise</button></header>
    ${rows || '<p class="muted hint">Your finished workouts will appear here.</p>'}${nav('history')}`;
}

function liftPicker(act: string, label: string, extra = '', near?: string) {
  // Swaps list the lifts related to `near` first. A "New exercise…" at the end
  // lets you make a custom lift right where you need it.
  const opt = (l: { id: string; name: string }) => `<option value="${l.id}">${esc(l.name)}</option>`;
  const kin = near ? related(near) : [];
  const rest = Object.values(LIFTS)
    .filter((l) => !kin.includes(l))
    .sort((x, y) => x.name.localeCompare(y.name))
    .map(opt)
    .join('');
  const opts = kin.length ? `<optgroup label="Similar">${kin.map(opt).join('')}</optgroup><optgroup label="Everything">${rest}</optgroup>` : rest;
  return `<select data-act="${act}" ${near ? `data-near="${near}"` : ''} ${extra}><option value="">${label}</option>${opts}<option value="__new">New exercise…</option></select>`;
}

function liftView(id: string) {
  const info = liftInfo(id);
  const past = liftHistory(id, D.history, D.unit);
  const planned = new Map<string, { days: string[]; slot: Slot }>();
  for (const w of D.program.workouts) {
    for (const slot of w.slots) {
      if (slot.lift !== id) continue;
      const key = [slot.sets, ...slot.reps].join('/');
      const group = planned.get(key);
      if (group) group.days.push(w.name);
      else planned.set(key, { days: [w.name], slot });
    }
  }
  const pts = past
    .map((p) => {
      const best = p.log.sets.reduce((b, s) => (e1rm(s) > e1rm(b) ? s : b));
      return { date: p.session.date, v: e1rm(best), best };
    })
    .reverse();
  const pr = pts.reduce<(typeof pts)[number] | null>((b, p) => (!b || p.v > b.v ? p : b), null);
  return `
    <header class="top">${back()}<h1>${esc(info.name)}</h1></header>
    ${[...planned.values()].map(({days,slot}) => {
      const t = adjust(target(slot, D.history, D.unit, D.program.id), slot, D.unit, feeling);
      return `<div class="forecast"><span class="eyebrow">${esc(days.join(' / '))} · next target</span>
        <b>${mark(t.kind)}${fmtW(t.w)} ${D.unit} × ${t.reps.join(' · ')}</b>
        <small>${esc(t.note)}</small></div>`;
    }).join('')}
    ${hasForm(id) ? formCard(id) : ''}
    ${
      pr
        ? `<section class="e1rm"><p class="eyebrow">Estimated 1RM</p>
          <div class="stat"><b>${Math.round(pts[pts.length - 1].v)}</b><small>${D.unit}</small>
          <span class="muted">Best ${Math.round(pr.v)} · ${fmtW(pr.best.w)}×${pr.best.r} on ${day(pr.date)}</span></div>
          ${pts.length > 1 ? chart(pts) : ''}</section>`
        : `<p class="muted hint">No sets logged yet.</p>`
    }
    <h3>Setup</h3>
    ${setup(id)}
    ${related(id).length ? `<p class="muted kin">Similar: ${related(id).map((l) => `<a href="#/lift/${l.id}">${esc(l.name)}</a>`).join(' · ')}</p>` : ''}
    <button class="wide" data-act="variant" data-id="${id}">+ Another version (a different machine)</button>
    ${past.length ? '<h3>History</h3>' : ''}
    <ul class="list">${past
      .map(
        (p) => `<li><a href="#/log/${p.session.id}"><span>${day(p.session.date)}</span>
        <span class="sets">${p.log.sets.map((s) => `${fmtW(s.w)}×${s.r}`).join(', ')}${p.log.feel ? ` <small>felt ${p.log.feel}</small>` : ''}</span></a></li>`,
      )
      .join('')}</ul>`;
}

// One series, so no legend: the card's eyebrow names it. Tap a point for its value.
function chart(pts: { date: string; v: number; best: { w: number; r: number } }[]) {
  const W = 320, H = 120, P = 10;
  const vs = pts.map((p) => p.v);
  const lo = Math.min(...vs), hi = Math.max(...vs), span = hi - lo || 1;
  const x = (i: number) => P + (i * (W - 2 * P)) / (pts.length - 1);
  const y = (v: number) => hi === lo ? H / 2 : H - P - ((v - lo) / span) * (H - 2 * P);
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join('');
  const dots = pts
    .map(
      (p, i) => `<g class="pt" data-act="pt" data-tip="${day(p.date)} · ${fmtW(p.best.w)}×${p.best.r} · e1RM ${Math.round(p.v)}">
      <circle r="14" cx="${x(i)}" cy="${y(p.v)}" class="hit"/><circle r="4" cx="${x(i)}" cy="${y(p.v)}"/></g>`,
    )
    .join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Estimated 1RM over time">
    <line x1="${P}" x2="${W - P}" y1="${H - P}" y2="${H - P}" class="axis"/>
    <path d="${line}"/>${dots}</svg><p id="tip" class="muted tip">${day(pts[0].date)} – ${day(pts.at(-1)!.date)} · Tap a point</p>`;
}

function formCard(id: string) {
  return `<div class="formcard">${formSvg(id, 'form big')}<ul>${cues(id).map((c) => `<li>${esc(c)}</li>`).join('')}</ul></div>`;
}

// Dev page: every figure at once, to tune poses in form.ts.
function formsView() {
  return `<header class="top">${back('#/')}<h1>Forms</h1></header><div class="formgrid">${Object.keys(FORMS)
    .map((id) => `<a href="#/lift/${id}">${formSvg(id, 'form big')}<span>${esc(liftInfo(id).name)}</span></a>`)
    .join('')}</div>`;
}

function logView(id: string) {
  const s = D.history.find((x) => x.id === id);
  if (!s) return `<header class="top">${back('#/')}<h1>Not found</h1></header>`;
  const editing = editingLog === id;
  const top = `<header class="top">${back()}<h1>${esc(sessionName(s))}</h1>
      <button class="${editing ? 'primary' : ''}" data-act="logedit">${editing ? 'Done' : 'Edit'}</button></header>
      <p class="eyebrow">${day(s.date)}${s.feel ? ` · went in ${s.feel}` : ''}</p>`;
  if (editing) {
    return `${top}
    ${s.lifts
      .map(
        (l, li) => `<section class="lift"><header><h2>${esc(liftInfo(l.lift).name)}</h2></header>
        ${l.sets
          .map(
            (x, si) => `<div class="set log"><span class="n">${si + 1}</span>
            <label class="fld"><input inputmode="decimal" data-lg="w" data-l="${li}" data-s="${si}" value="${fmtW(x.w)}" aria-label="weight"><small>${s.unit}</small></label>
            <span class="x">×</span><label class="fld"><input inputmode="numeric" data-lg="r" data-l="${li}" data-s="${si}" value="${x.r}" aria-label="reps"></label></div>`,
          )
          .join('')}
        <div class="tools"><button data-act="logaddset" data-l="${li}">+ set</button><button data-act="logrmset" data-l="${li}">− set</button>
          ${liftPicker('logswap', 'Swap…', `class="mini" data-l="${li}"`, l.lift)}<button data-act="logrmlift" data-l="${li}">Remove</button></div>
      </section>`,
      )
      .join('')}
    <div class="add">${liftPicker('logadd', '+ Add exercise')}</div>
    <p class="muted hint">Swapping keeps the sets and moves them to the other exercise's history, so the original lift's targets ignore this workout.</p>`;
  }
  const stats = totals(s);
  return `${top}
    <p class="hint">${stats.sets} sets · ${stats.volume.toLocaleString()} ${s.unit}${s.duration ? ' · ' + Math.round(s.duration / 60) + ' min' : ''}</p>
    <ul class="list log">${s.lifts
      .map(
        (l) => `<li><a href="#/lift/${l.lift}"><b>${esc(liftInfo(l.lift).name)}</b>
        <span class="sets">${l.sets.map((x) => `${fmtW(x.w)}×${x.r}`).join(', ')} <small>${s.unit}${l.feel ? ` · felt ${l.feel}` : ''}</small></span></a></li>`,
      )
      .join('')}</ul>
    <button class="wide danger" data-act="dellog" data-id="${s.id}">Delete this workout</button>`;
}

let editDay = 0;
const range = (r: [number,number]) => r[0] === r[1] ? String(r[0]) : r.join('–');
function editView() {
  const p = D.program;
  editDay = Math.min(editDay, p.workouts.length - 1);
  const w = p.workouts[editDay];
  return `
    <header class="top"><h1>Program</h1><button data-act="templates">Switch plan</button></header>
    <label class="field">Program name<input data-edit="pname" aria-label="Program name" value="${esc(p.name)}"></label>
    <div class="day-tabs">${p.workouts.map((x,i) => `<button data-act="day" data-w="${i}" aria-pressed="${i === editDay}">${esc(x.name)}</button>`).join('')}
      <button data-act="wadd" aria-label="Add day">${IC.plus}</button></div>
    <div class="heading"><div><h2>${esc(w.name)}</h2><small>${counts(w)}</small></div>
      <button data-act="dayoptions" aria-label="Day options">${IC.more}</button></div>
    ${w.slots.map((s,i) => `<button class="option" data-act="slot" data-s="${i}">${thumb(s.lift)}
      <span>${esc(liftInfo(s.lift).name)}<small>${s.sets} sets × ${range(s.reps)} reps · ${liftInfo(s.lift).rest}s rest</small></span>${IC.right}</button>`).join('')}
    <button class="wide" data-act="sadd">${IC.plus} Add exercise</button>
    <h3>How it progresses</h3>
    ${p.id === 'alternate' ? '<p class="muted hint">Cycle A → B → C with a rest day between visits. Warm up with lighter sets and log only your working sets.</p>' : ''}
    <p class="muted hint">Aim to finish each set with a couple of reps left. When all sets reach the top of the range, the next workout adds weight and starts at the bottom again.</p>
    <p class="muted hint">Rate a lift heavy to repeat it, or light to move up sooner. Two misses below the range at the same weight trigger a lighter target. Tap an exercise to tune the jumps and pace.</p>
    ${nav('program')}`;
}

function setup(id: string) {
  const info = liftInfo(id);
  return `<section class="prefs">
    <label>Weight jump (${D.unit})<input inputmode="decimal" data-pref="inc" data-id="${id}" value="${fmtW(incFor(id, D.unit))}"></label>
    <label>Rest (sec)<input inputmode="numeric" data-pref="rest" data-id="${id}" value="${info.rest}"></label>
    <label class="full"><input type="checkbox" data-pref="snap" data-id="${id}" ${info.snap ? 'checked' : ''}>Only use multiples of the jump</label>
    <label class="full">Build reps<select data-id="${id}" data-pref="pace">
      <option value="sets">One per set</option><option value="single" ${info.pace === 'single' ? 'selected' : ''}>One per workout</option></select></label>
  </section>`;
}

function slotEditor(i: number) {
  const w = D.program.workouts[editDay];
  const s = w.slots[i];
  const input = (key: string, label: string, value: number) =>
    `<label>${label}<input inputmode="numeric" data-edit="${key}" data-w="${editDay}" data-s="${i}" value="${value}"></label>`;
  sheet(liftInfo(s.lift).name, `<div class="prefs triple">${input('sets','Sets',s.sets)}${input('min','Min reps',s.reps[0])}${input('max','Max reps',s.reps[1])}</div>
    <h3>All days</h3>${setup(s.lift)}
    <div class="row">
      <button data-act="sswap" data-s="${i}">${IC.swap} Replace</button>
      <button data-act="smove" data-d="-1" data-s="${i}" aria-label="Move up" ${i ? '' : 'disabled'}>${IC.up}</button>
      <button data-act="smove" data-d="1" data-s="${i}" aria-label="Move down" ${i+1 === w.slots.length ? 'disabled' : ''}>${IC.down}</button>
    </div>
    <button class="wide danger" data-act="sdel" data-s="${i}">Remove from ${esc(w.name)}</button>
    <button class="primary big" data-act="close">Done</button>`);
}

function templates() {
  const saved = D.savedPrograms ?? [];
  sheet('Switch plan', `<p class="hint muted">Your edits are saved when you switch. Exercise history and settings carry over.</p>
    ${saved.length ? '<h3>Saved plans</h3>' : ''}
    ${saved.map((p,i) => `<div class="saved-plan"><button class="pick" data-act="saved" data-s="${i}">
      <b>${esc(p.name)}</b><span>${p.workouts.map(w => esc(w.name)).join(' · ')}</span></button>
      <button class="icon" data-act="forget" data-s="${i}" aria-label="Delete saved plan">${IC.x}</button></div>`).join('')}
    <h3>Templates</h3>
    ${PROGRAMS.map(p => `<button class="pick" data-act="template" data-p="${p.id}"><b>${esc(p.name)}</b>
      <span>${esc(p.blurb)}</span><small>${p.workouts.map(w => w.slots.reduce((n,s) => n + s.sets,0)).join(' / ')} sets</small></button>`).join('')}`);
}

function settingsView() {
  return `
    <header class="top">${back('#/')}<h1>Settings</h1></header>
    <h3>Units</h3>
    <div class="seg">
      ${(['lb', 'kg'] as const).map((u) => `<button class="${D.unit === u ? 'on' : ''}" data-act="unit" data-u="${u}">${u}</button>`).join('')}
    </div>
    ${D.active ? `<p class="muted hint">Your current workout stays in ${D.active.unit}. Unit changes apply to new workouts.</p>` : ''}
    <h3>Rest beep</h3>
    <div class="seg">
      ${[false, true].map((on) => `<button class="${!!D.beep === on ? 'on' : ''}" aria-pressed="${!!D.beep === on}" data-act="beep" data-v="${on ? 'on' : ''}">${on ? 'On' : 'Off'}</button>`).join('')}
    </div>
    <p class="muted hint">Off means stronk never touches your phone's audio.</p>
    <h3>Backup</h3>
    <p class="muted hint">${D.history.length} workouts · ${D.customLifts.length} custom exercises</p>
    <p class="muted hint">Everything lives on this device. Export includes saved plans and any workout in progress.</p>
    <div class="row"><button data-act="export">Export</button><label class="button">Import<input type="file" accept="application/json" data-act="import" hidden></label></div>
    <button class="wide danger" data-act="wipe">Erase all history</button>`;
}

const dialog = document.querySelector('dialog')!;
function sheet(title: string, html: string) {
  document.getElementById('toast')!.hidden = true;
  dialog.innerHTML = `<header class="top"><h2>${esc(title)}</h2><button class="icon" data-act="close" autofocus aria-label="Close">${IC.x}</button></header>${html}`;
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}
dialog.addEventListener('click', e => {
  if (e.target === dialog && e.clientY < dialog.getBoundingClientRect().top) dialog.close();
});

function details(a: Active) {
  const l = a.lifts[a.current!];
  const id = l.lift;
  const info = liftInfo(id);
  sheet(info.name, `
    <p class="muted">${l.sets.length} × ${range(l.reps)} · ${info.rest}s rest · ${fmtW(incFor(id,a.unit))} ${a.unit} jump</p>
    <p class="hint">Target · ${fmtW(l.target.w)} ${a.unit} × ${l.target.reps.join(' · ')}</p>
    <p class="hint">${mark(l.target.kind)}${esc(l.target.note)}</p>
    <a class="option" href="#/lift/${id}">${IC.chart} History & setup ${IC.right}</a>
    ${hasForm(id) ? formCard(id) : ''}
    <button class="wide" data-act="swap" data-l="${a.current}">${IC.swap} Swap exercise</button>
    ${!complete(l) && l.sets.length > 1 ? '<button class="wide" data-act="rmset">Remove last unlogged set</button>' : ''}
    <button class="wide danger" data-act="rmlift">Remove exercise</button>`);
}

type Picker = 'swap' | 'addlift' | 'sswap' | 'sadd' | 'browse';
function chooseLift(mode: Picker, index: number) {
  const near = mode === 'swap' ? D.active!.lifts[index].lift : mode === 'sswap' ? D.program.workouts[editDay].slots[index].lift : '';
  const similar = related(near);
  const recent = [...new Set(D.history.flatMap(s => s.lifts.map(l => l.lift)))];
  const rank = (id: string) => recent.includes(id) ? recent.indexOf(id) : Infinity;
  similar.sort((a,b) => rank(a.id) - rank(b.id));
  const all = Object.values(LIFTS).filter(l => !similar.includes(l) && l.id !== near).sort((a,b) => a.name.localeCompare(b.name));
  const options = (items: typeof similar, label: string) => items.length ? `<section class="choices"><h3>${label}</h3>${items.map(l => {
    const last = liftHistory(l.id, D.history, D.active?.unit ?? D.unit)[0]?.log.sets[0];
    return `<button class="option" data-act="picklift" data-id="${l.id}">${thumb(l.id)}<span>${esc(l.name)}
      ${last ? `<small>Last · ${fmtW(last.w)} ${D.active?.unit ?? D.unit} × ${last.r}</small>` : ''}</span></button>`;
  }).join('')}</section>` : '';
  const title = near ? 'Replace ' + liftInfo(near).name : mode === 'browse' ? 'Exercise history' : 'Add exercise';
  sheet(title, `<div data-mode="${mode}" data-index="${index}" data-near="${near}">
    <label class="search">${IC.search}<input type="search" placeholder="Find an exercise" aria-label="Find an exercise"></label>
    ${mode === 'swap' && D.active!.lifts[index].sets.some(s => s.done) ? '<p class="muted hint">Logged sets stay with the original exercise.</p>' : ''}
    ${mode !== 'browse' ? `<button class="wide" data-act="picklift">${IC.plus} ${near ? 'New version of this exercise' : 'New exercise'}</button>` : ''}
    ${options(similar, 'Similar exercises')}${options(all, 'All exercises')}</div>`);
}
dialog.addEventListener('input', e => {
  const input = e.target as HTMLInputElement;
  if (input.type !== 'search') return;
  const query = input.value.trim().toLowerCase();
  for (const section of dialog.querySelectorAll('.choices')) {
    for (const btn of section.querySelectorAll('button')) btn.hidden = !btn.textContent.toLowerCase().includes(query);
    (section as HTMLElement).hidden = !section.querySelector('button:not([hidden])');
  }
});

function pickLift(id?: string) {
  const { mode, index, near } = dialog.querySelector<HTMLElement>('[data-mode]')!.dataset;
  const i = Number(index);
  if (!id) {
    const name = prompt(near ? 'Give this version a name. It will track its own weights.' : 'Exercise name')?.trim();
    if (!name) return;
    id = addCustomLift(D, name, near || undefined);
  }
  dialog.close();
  if (mode === 'browse') return go('#/lift/' + id);
  if (mode === 'swap' || mode === 'addlift') {
    const a = D.active!;
    if (mode === 'swap') swapLift(a, D.history, i, id, D.program.workouts.find(w => w.id === a.workout)?.slots);
    else a.current = a.lifts.push(planLift(a, D.history, defaultSlot(id))) - 1;
    selected = null;
  } else {
    const w = D.program.workouts[editDay];
    if (mode === 'sswap') w.slots[i] = defaultSlot(id, w.slots[i].sets);
    else w.slots.push(defaultSlot(id));
  }
  commit();
  render(true);
}

function render(reveal = false) {
  const [, route, arg] = location.hash.slice(1).split('/');
  if (route === 'go' && !D.active) return go('#/');
  const scroll = app.querySelector('.queue')?.scrollTop ?? 0;
  app.classList.toggle('training', route === 'go');
  if (D.active && D.active.current == null) D.active.current = Math.max(0, nextIndex(D.active));
  const a = D.active;
  app.innerHTML =
    route === 'go' && a ? session(a, D.history, a.name ?? workoutName(a.workout), selected)
    : route === 'lift' && Object.hasOwn(LIFTS,arg) ? liftView(arg)
    : route === 'log' ? logView(arg)
    : route === 'history' ? historyView()
    : route === 'edit' ? editView()
    : route === 'settings' ? settingsView()
    : route === 'forms' ? formsView()
    : home();
  tick();
  const queue = app.querySelector('.queue');
  if (queue) {
    queue.scrollTop = scroll;
    if (reveal) queue.querySelector('.current')?.scrollIntoView({ block: 'nearest' });
    app.querySelector('.set-tabs [aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  app.querySelector('.day-tabs [aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
window.addEventListener('hashchange', () => {
  dialog.close();
  if (location.hash !== '#/') document.getElementById('toast')!.hidden = true;
  editingLog = null;
  scrollTo(0, 0);
  render(true);
});

function start(wid: string) {
  const w = D.program.workouts.find(x => x.id === wid)!;
  const a: Active = {
    program: D.program.id, workout: w.id, name: w.name, started: Date.now(), unit: D.unit,
    ...(feeling !== 'normal' && { feel: feeling }), lifts: [], current: 0,
  };
  a.lifts = w.slots.map(s => planLift(a,D.history,s));
  D.active = a;
  picked = null;
  feeling = 'normal';
  selected = null;
  commit();
  go('#/go');
}

function finish() {
  const a = D.active!;
  if (a.lifts.some(l => l.sets.some(s => s.done && !validSet(s)))) return toast('Fix the missing weight or reps before finishing.');
  const lifts = loggedLifts(a);
  const undone = a.lifts.reduce((n,l) => n + l.sets.filter(s => !s.done).length, 0);
  if (!lifts.length) return void (confirm('No sets logged. Discard this workout?') && discard());
  if (undone && !confirm(`Finish without the ${undone} unlogged sets?`)) return;
  const duration = Math.round((Date.now() - a.started) / 1000);
  const s: Session = { id: uid(), program: a.program, workout: a.workout, name: a.name ?? workoutName(a.workout),
    date: new Date().toISOString(), duration, unit: a.unit, lifts, feel: a.feel };
  D.history.unshift(s);
  discard();
  toast(`Saved · ${Math.round(duration / 60)} min · ${totals(s).volume.toLocaleString()} ${a.unit} moved`);
}

function discard() {
  D.active = null;
  selected = null;
  stopRest();
  void wake?.release();
  commit();
  go('#/');
}

function newLiftFrom(sel: HTMLSelectElement): string | null {
  const v = sel.value;
  sel.value = '';
  if (v !== '__new') return v || null;
  // From a Swap menu, the new exercise is a version of the one being swapped out.
  const near = sel.dataset.near;
  const name = prompt(near ? `New exercise like ${liftInfo(near).name} — name it` : 'Exercise name')?.trim();
  return name ? addCustomLift(D, name, near) : null;
}

document.addEventListener('click', e => {
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
  if (!el || el.matches('select,input,#rest *')) return;
  const { act, l, s, w, v } = el.dataset;
  const a = D.active!;
  const lift = a?.lifts[a.current!];
  const wk = D.program.workouts[editDay];
  let reveal = false;

  switch (act) {
    case 'close': dialog.close(); return;
    case 'days': return sheet('Choose workout', D.program.workouts.map(x => `
      <button class="option" data-act="pick" data-w="${x.id}"><span>${esc(x.name)}<small>${counts(x)}</small></span>${x === nextWorkout() ? '<small>Up next</small>' : ''}</button>`).join(''));
    case 'readiness': return sheet('How do you feel?', ['weak','normal','amped'].map((x,i) =>
      `<button class="option" data-act="feel" data-v="${x}"><span>${['Weak','Normal','Amped'][i]}<small>${['Ease off today without losing progress','Follow the planned targets','Try an extra rep where possible'][i]}</small></span>${x === feeling ? IC.tick : ''}</button>`).join(''));
    case 'start': return start(w!);
    case 'resume': return go('#/go');
    case 'pick': picked = w!; break;
    case 'feel': feeling = v as Readiness; break;
    case 'rate': lift.feel = v === 'normal' ? undefined : v as Effort; break;
    case 'finish': return finish();
    case 'discard': return void (confirm('Throw away this workout?') && discard());
    case 'detail': return details(a);
    case 'choose':
    case 'next': {
      a.current = act === 'choose' ? Number(l) : nextIndex(a);
      selected = null;
      reveal = true;
      if (location.hash !== '#/go') { commit(); return go('#/go'); }
      break;
    }
    case 'selectset': selected = Number(s); break;
    case 'check': {
      const set = lift.sets[Number(s)];
      if (app.querySelector('[aria-invalid=true]') || !validSet(set)) return toast('Enter a weight and whole reps. Use 0 for bodyweight or a missed rep.');
      if (!set.done) {
        reveal = true;
        set.done = true;
        const seconds = liftInfo(lift.lift).rest;
        a.rest = { seconds, end: Date.now() + seconds * 1000, lift: a.current!, set: Number(s) };
        bar.classList.remove('go');
      }
      selected = null;
      break;
    }
    case 'undo': {
      lift.sets[selected!].done = false;
      if (a.rest?.lift === a.current && a.rest?.set === selected) stopRest();
      break;
    }
    case 'step':
      if (heldButton !== el) adjustField(el);
      heldButton = null;
      return;
    case 'addset': {
      const last = lift.sets.at(-1);
      selected = lift.sets.push({ w: last?.w ?? lift.target.w, r: last?.r ?? lift.reps[0], done: false }) - 1;
      break;
    }
    case 'rmset': {
      const i = lift.sets.map(x => x.done).lastIndexOf(false);
      if (i >= 0 && lift.sets.length > 1) {
        lift.sets.splice(i, 1);
        if (a.rest && a.rest.lift === a.current && a.rest.set > i) a.rest.set--;
      }
      selected = null;
      break;
    }
    case 'rmlift':
      if (lift.sets.some(x => x.done) && !confirm('Remove this exercise and its logged sets?')) return;
      removeLift(a, a.current!);
      selected = null;
      reveal = true;
      break;
    case 'swap': case 'addlift': case 'browse': case 'sswap': case 'sadd': return chooseLift(act, Number(l ?? s ?? 0));
    case 'picklift': return pickLift(el.dataset.id);
    case 'logedit': {
      const id = location.hash.split('/')[2];
      if (editingLog) {
        const ls = D.history.find((x) => x.id === editingLog);
        if (ls) ls.lifts = ls.lifts.filter((x) => x.sets.length);
        editingLog = null;
      } else editingLog = id;
      break;
    }
    case 'logaddset': {
      const sets = logLift(+l!).sets;
      const last = sets[sets.length - 1];
      sets.push(last ? { ...last } : { w: 0, r: 8 });
      break;
    }
    case 'logrmset': logLift(+l!).sets.pop(); break;
    case 'logrmlift': D.history.find((x) => x.id === editingLog)!.lifts.splice(+l!, 1); break;
    case 'dellog':
      if (!confirm('Delete this workout from history?')) return;
      D.history = D.history.filter((x) => x.id !== el.dataset.id);
      commit();
      return history.back();
    case 'variant': {
      const base = el.dataset.id!;
      const name = prompt(`Name this version of ${liftInfo(base).name}, e.g. "${liftInfo(base).name} (blue one)". It keeps its own weights.`)?.trim();
      if (!name) return;
      const id = addCustomLift(D, name, base);
      commit();
      return go(`#/lift/${id}`);
    }
    case 'pt': document.getElementById('tip')!.textContent = el.dataset.tip!; return;
    case 'templates': return templates();
    case 'slot': return slotEditor(Number(s));
    case 'day': editDay = Number(w); break;
    case 'dayoptions': return sheet('Edit day', `<label class="field">Name<input data-edit="wname" data-w="${editDay}" value="${esc(wk.name)}"></label>
      <div class="row"><button data-act="wmove" data-d="-1" ${editDay ? '' : 'disabled'}>Move earlier</button>
      <button data-act="wmove" data-d="1" ${editDay === D.program.workouts.length-1 ? 'disabled' : ''}>Move later</button></div>
      <button class="wide danger" data-act="wdel" ${D.program.workouts.length < 2 ? 'disabled' : ''}>Delete day</button>
      <button class="primary big" data-act="close">Done</button>`);
    case 'wadd': editDay = D.program.workouts.push({ id: uid(), name: `Day ${D.program.workouts.length + 1}`, slots: [] }) - 1; break;
    case 'wdel':
      if (D.program.workouts.length < 2 || !confirm(`Delete ${wk.name}?`)) return;
      D.program.workouts.splice(editDay, 1);
      break;
    case 'wmove': swap(D.program.workouts, editDay, editDay + Number(el.dataset.d)); editDay += Number(el.dataset.d); break;
    case 'smove': swap(wk.slots, Number(s), Number(s) + Number(el.dataset.d)); break;
    case 'sdel': wk.slots.splice(Number(s), 1); break;
    case 'unit': D.unit = el.dataset.u as Data['unit']; break;
    case 'beep': D.beep = !!v; if (v) buzz(); else hush(); break;
    case 'forget':
      if (!confirm('Delete this saved plan? Workout history stays.')) return;
      D.savedPrograms!.splice(Number(s),1);
      commit();
      return templates();
    case 'saved':
    case 'template': {
      const p = act === 'saved' ? D.savedPrograms![Number(s)] : PROGRAMS.find(x => x.id === el.dataset.p)!;
      editDay = 0;
      picked = null;
      switchPlan(D, p);
      commit();
      return go('#/');
    }
    case 'export': return exportJson(D);
    case 'wipe':
      if (!confirm('Erase all workout history? Export first if unsure.')) return;
      D.history = [];
      D.active = null; stopRest(); void wake?.release();
      break;
    default: return;
  }
  dialog.close();
  commit();
  render(reveal);
});

const logLift = (i: number) => D.history.find((x) => x.id === editingLog)!.lifts[i];

function swap<T>(arr: T[], i: number, j: number) {
  if (j < 0 || j >= arr.length) return;
  [arr[i], arr[j]] = [arr[j], arr[i]];
}

document.addEventListener('change', async (e) => {
  const el = e.target as HTMLInputElement & HTMLSelectElement;
  const act = el.dataset.act;
  if (act === 'logswap' || act === 'logadd') {
    const id = newLiftFrom(el);
    if (!id) return;
    if (act === 'logswap') logLift(+el.dataset.l!).lift = id;
    else {
      const slot = defaultSlot(id);
      const t = target(slot, D.history, D.history.find(s => s.id === editingLog)!.unit);
      D.history.find((x) => x.id === editingLog)!.lifts.push({ lift: id, reps: slot.reps, sets: t.reps.map((r) => ({ w: t.w, r })) });
    }
  } else if (el.dataset.pref) {
    const id = el.dataset.id!;
    const pref = (D.liftPrefs[id] ??= {});
    const key = el.dataset.pref;
    if (key === 'pace') pref.pace = el.value === 'single' ? 'single' : 'sets';
    else if (key === 'snap') pref.snap = el.checked;
    else {
      const v = Number(el.value.replace(',', '.'));
      if (!Number.isFinite(v) || v < (key === 'rest' ? 1 : 0.01)) {
        el.value = key === 'rest' ? String(liftInfo(id).rest) : fmtW(incFor(id,D.unit));
        return;
      }
      if (key === 'inc') pref.inc = D.unit === 'kg' ? v * 2 : v;
      else pref.rest = Math.round(v);
    }
    LIFTS[id] = { ...liftInfo(id), ...pref };
  } else if (el.dataset.lg) {
    const v = Number(el.value.replace(',', '.'));
    const set = logLift(Number(el.dataset.l)).sets[Number(el.dataset.s)];
    const field = el.dataset.lg as 'w'|'r';
    if (el.value.trim() && Number.isFinite(v) && v >= 0 && (field === 'w' || Number.isSafeInteger(v))) set[field] = v;
    el.value = String(set[field]);
    return commit();
  } else if (act === 'import') {
    const file = el.files?.[0];
    el.value = '';
    if (!file) return;
    try {
      const raw = await file.text();
      if (!confirm('Replace your program, history and current workout with this backup?')) return;
      D = importJson(raw);
      picked = null; selected = null; editDay = 0;
      toast(`Imported ${D.history.length} workouts`);
    } catch (err) {
      return alert(String(err));
    }
  } else if (el.dataset.edit) {
    const { edit, w, s } = el.dataset;
    const n = Math.min(edit === 'sets' ? 50 : 999, Math.max(1, Math.round(Number(el.value)) || 1));
    const slot = w != null && s != null ? D.program.workouts[+w].slots[+s] : null;
    if (edit === 'pname') D.program.name = el.value.trim() || 'My program';
    if (edit === 'wname') D.program.workouts[+w!].name = el.value.trim() || 'Day';
    if (edit === 'sets') slot!.sets = n;
    if (edit === 'min') slot!.reps = [n, Math.max(n, slot!.reps[1])];
    if (edit === 'max') slot!.reps = [Math.min(n, slot!.reps[0]), n];
    if (slot) {
      for (const input of dialog.querySelectorAll<HTMLInputElement>('[data-edit]')) {
        input.value = String(input.dataset.edit === 'sets' ? slot.sets : slot.reps[input.dataset.edit === 'min' ? 0 : 1]);
      }
    }
  } else return;
  commit();
  render();
});

app.addEventListener('input', e => {
  const el = e.target as HTMLInputElement;
  const { f, l, s } = el.dataset;
  if (!f || !D.active) return;
  const raw = el.value.trim().replace(',', '.');
  const v = Number(raw);
  const valid = raw !== '' && Number.isFinite(v) && v >= 0 && (f === 'w' || Number.isSafeInteger(v));
  el.setAttribute('aria-invalid', String(!valid));
  const lift = D.active.lifts[Number(l)];
  const i = Number(s);
  if (lift.sets[i].done && !valid) return;
  changeSet(lift, i, f as 'w'|'r', valid ? v : null);
  updateSummary(lift);
  commit();
});

function updateSummary(lift: Active['lifts'][number]) {
  const next = lift.sets.find(s => !s.done);
  const summary = app.querySelector('.current .choose small');
  if (next && summary) summary.textContent = `${next.w ?? '–'} ${D.active!.unit} × ${next.r ?? '–'} reps`;
}

// Keep the pressed button in place so a long press can repeat. A tap and
// keyboard activation use the normal click path.
function adjustField(button: HTMLElement) {
  const { l, s, f, d } = button.dataset;
  const field = f as 'r' | 'w';
  const lift = D.active!.lifts[Number(l)];
  step(D.active!, lift, Number(s), field, Number(d));
  const input = button.parentElement!.querySelector('input')!;
  input.value = String(lift.sets[Number(s)][field]);
  input.removeAttribute('aria-invalid');
  updateSummary(lift);
  commit();
}

let heldButton: HTMLElement | null = null;
let repeatTimer = 0;
app.addEventListener('pointerdown', e => {
  clearTimeout(repeatTimer);
  heldButton = null;
  const button = (e.target as Element).closest<HTMLElement>('[data-act=step]');
  if (!button || !e.isPrimary || e.button !== 0) return;
  button.setPointerCapture(e.pointerId);
  const repeat = () => {
    if (!button.isConnected || !button.hasPointerCapture(e.pointerId)) return;
    heldButton = button;
    adjustField(button);
    repeatTimer = window.setTimeout(repeat, 145);
  };
  repeatTimer = window.setTimeout(repeat, 420);
});
for (const event of ['pointerup','pointercancel','lostpointercapture']) {
  app.addEventListener(event, () => clearTimeout(repeatTimer));
}
app.addEventListener('focusin', e => {
  const el = e.target as HTMLInputElement;
  if (el.matches('input')) el.select();
});
app.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target instanceof HTMLInputElement) e.target.blur();
});

// iOS reads tossing the phone down as Shake to Undo and offers to undo
// anything typed natively. Set boxes do their own editing (script edits never
// reach that undo stack); keys we don't handle fall through to the browser.
app.addEventListener('beforeinput', (e) => {
  const el = e.target as HTMLInputElement;
  if (!el.matches('.stepper input[data-f]') || !e.cancelable) return;
  let a = el.selectionStart ?? el.value.length;
  let b = el.selectionEnd ?? a;
  if (e.inputType === 'deleteContentBackward' && a === b) a = Math.max(0, a - 1);
  else if (e.inputType === 'deleteContentForward' && a === b) b++;
  else if (e.inputType !== 'insertText' && !e.inputType.startsWith('deleteContent')) return;
  e.preventDefault();
  el.setRangeText(e.inputType === 'insertText' ? (e.data ?? '') : '', a, b, 'end');
  el.dispatchEvent(new Event('input', { bubbles: true }));
});
const bar = document.getElementById('rest')!;
let wake: WakeLockSentinel | null = null;
function stopRest() {
  if (D.active) delete D.active.rest;
  bar.hidden = true;
}
bar.addEventListener('click', e => {
  const act = (e.target as HTMLElement).closest('button')?.dataset.act;
  const rest = D.active?.rest;
  if (!rest) return;
  if (act === 'more') {
    rest.end = Math.max(Date.now(), rest.end) + 30000;
    rest.seconds += 30;
  }
  if (act === 'skip') stopRest();
  commit();
  tick();
});

const mmss = (ms: number) => {
  const t = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
};

function tick() {
  const clock = document.getElementById('clock');
  if (clock && D.active) clock.textContent = mmss(Date.now() - D.active.started);
  const rest = D.active?.rest;
  if (!rest || rest.end < Date.now() - 4000) return stopRest();
  const left = rest.end - Date.now();
  bar.hidden = location.hash !== '#/go';
  if (left <= 0 && !bar.classList.contains('go')) buzz();
  bar.classList.toggle('go', left <= 0);
  bar.querySelector('.t')!.textContent = left <= 0 ? 'Go' : mmss(left);
  bar.style.setProperty('--left', String(Math.max(0, left / (rest.seconds * 1000))));
}
setInterval(tick, 250);

// An open context keeps the audio output live (a hiss or hum). When the phone
// blocks or interrupts the beep it never reports ending, so close on a timer
// and whenever the app hides, and never open one in the background. Off by
// default (Settings), so the app is silent unless asked.
let beep: AudioContext | null = null;
function hush() {
  void beep?.close().catch(() => {});
  beep = null;
}
document.addEventListener('visibilitychange', () => document.hidden && hush());

function buzz() {
  navigator.vibrate?.([200, 100, 200]);
  if (!D.beep || document.hidden) return;
  hush();
  try {
    const ctx = beep = new AudioContext();
    setTimeout(() => ctx === beep && hush(), 800);
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.2, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.4);
  } catch {}
}

// Keep the screen on mid-workout; the lock drops whenever the tab hides.
async function holdWake() {
  if (!D.active && wake) await wake.release();
  if (D.active && !wake && document.visibilityState === 'visible') {
    wake = await navigator.wakeLock?.request('screen').catch(() => null);
    wake?.addEventListener('release', () => (wake = null));
  }
}
document.addEventListener('visibilitychange', holdWake);
setInterval(holdWake, 5000);


function toast(msg: string) {
  const t = document.getElementById('toast')!;
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (t.hidden = true), 2300);
}

render(true);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
