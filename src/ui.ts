import { formSvg, hasForm } from './form';
import { fmtW, type SetLog } from './progress';

export const esc = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
export const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
const svg = (d: string) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
export const IC = {
  back: svg('M15 5l-7 7 7 7'),
  right: svg('M9 5l7 7-7 7'),
  chevron: svg('M5 9l7 7 7-7'),
  up: svg('M12 19V6M6 12l6-6 6 6'),
  down: svg('M12 5v13M6 12l6 6 6-6'),
  x: svg('M6 6l12 12M18 6L6 18'),
  tick: svg('M4 13l5 5L20 6'),
  swap: svg('M3 7h17l-4-4M21 17H4l4 4'),
  more: svg('M5 12h.01M12 12h.01M19 12h.01'),
  play: svg('M6 4.7q0-2 1.8-1L20 11q1.5 1 0 2L7.8 20.3q-1.8 1-1.8-1Z'),
  chart: svg('M4 19v-5M11 19V5M18 19V9'),
  settings: svg('M9.5 2h5l.6 2.4 2.2 1.3 2.4-.6 2.4 4.1-1.8 1.7v2.2l1.8 1.7-2.4 4.1-2.4-.6-2.2 1.3-.6 2.4h-5l-.6-2.4-2.2-1.3-2.4.6-2.4-4.1 1.8-1.7v-2.2L1.9 9.2l2.4-4.1 2.4.6 2.2-1.3ZM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0'),
  train: svg('M6 18 18 6M2 13l9 9M13 2l9 9M2 17l5 5M17 2l5 5'),
  history: svg('M3 10a9 9 0 1 1 1.5 7M3 4v6h6M12 7v5l3 2'),
  program: svg('M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z'),
  pulse: svg('M2 12h5l3-8 4 16 3-8h5'),
  clock: svg('M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2'),
  plus: svg('M5 12h14M12 5v14'),
  minus: svg('M5 12h14'),
  search: svg('M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6'),
};
export const back = (href = 'javascript:history.back()') => `<a class="back" href="${href}" aria-label="Back">${IC.back}</a>`;

export function nav(route: 'train' | 'history' | 'program') {
  return `<nav class="nav">${([['train', '', 'Workout'], ['history','history','History'], ['program','edit','Program']] as const)
    .map(([k, path, label]) => `<a href="#/${path}" ${route === k ? 'aria-current="page"' : ''}>${IC[k]}${label}</a>`).join('')}</nav>`;
}
export const thumb = (id: string) => `<span class="thumb">${hasForm(id) ? formSvg(id, 'form small', true) : IC.train}</span>`;

export function describeSets(sets: SetLog[], unit: string) {
  if (!sets.length) return '';
  const w = sets[0].w;
  if (sets.every(s => s.w === w)) return `${fmtW(w)} ${unit} × ${sets.map(s => s.r).join(' · ')}`;
  return sets.map(s => `${fmtW(s.w)}×${s.r}`).join(', ') + ' ' + unit;
}
