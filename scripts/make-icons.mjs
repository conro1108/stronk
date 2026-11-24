// The app icon: a barbell bowing under yellow-chalk plates on the board. Drawn
// as SVG here (tune the knobs below), rasterized by local Chrome via
// playwright-core. `npm run icons` rewrites public/icons and writes
// shots/icons.png, every size side by side, to eyeball the result.
import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const C = { board: '#0f1814', board2: '#1b2a22', chalk: '#ece8dc', go: '#f3d250', goDeep: '#c9a93a' };
const BEND = 46; // how far the bar bows, in 512ths
const SPAN = 150; // half the bar's length between the inner plates
const END = 0.1; // where on the curve the plates sit

// A point on the bar + its angle, so plates sit square to the bend.
const bar = (t) => {
  const p0 = [256 - SPAN, 282], c = [256, 282 - 2 * BEND], p2 = [256 + SPAN, 282];
  const q = (i) => (1 - t) ** 2 * p0[i] + 2 * (1 - t) * t * c[i] + t * t * p2[i];
  const d = (i) => 2 * (1 - t) * (c[i] - p0[i]) + 2 * t * (p2[i] - c[i]);
  return { x: q(0), y: q(1), a: (Math.atan2(d(1), d(0)) * 180) / Math.PI };
};

// Plates out from the inner collar: [thickness, height, colour].
const PLATES = [
  [36, 250, C.go],
  [30, 204, C.go],
  [24, 148, C.goDeep],
  [14, 64, C.chalk],
];
const GAP = 7;

function side(t, dir) {
  const { x, y, a } = bar(t);
  const at = (o, w) => (dir > 0 ? o : -o - w); // lay out outward from 0 either way
  let o = 0;
  const rects = PLATES.map(([w, h, fill]) => {
    const r = `<rect x="${at(o, w)}" y="${-h / 2}" width="${w}" height="${h}" rx="${Math.min(8, w / 3)}" fill="${fill}"/>`;
    o += w + GAP;
    return r;
  }).join('');
  const shake = [-1, 1].map((s) => `<path d="M${dir * (o + 14)} ${s * 36} l${dir * 18} ${s * 14}"/>`).join('') + `<path d="M${dir * (o + 18)} 0 h${dir * 22}"/>`;
  return `<g transform="translate(${x} ${y}) rotate(${a})">
    <rect x="${at(-14, o + 20)}" y="-11" width="${o + 20}" height="22" rx="5" fill="${C.chalk}"/>
    <rect x="${at(-16, 10)}" y="-20" width="10" height="40" rx="3" fill="${C.chalk}"/>${rects}
    <g stroke="${C.go}" stroke-width="8" stroke-linecap="round" fill="none" opacity=".85">${shake}</g></g>`;
}

export function svg({ scale = 1, chalky = true } = {}) {
  const [l, r] = [bar(END), bar(1 - END)];
  const c = [256, 282 - 2 * BEND];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <radialGradient id="bg" cx=".5" cy=".42" r=".75"><stop offset="0" stop-color="${C.board2}"/><stop offset="1" stop-color="${C.board}"/></radialGradient>
    <filter id="chalk" x="-10%" y="-10%" width="120%" height="120%">
      <feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="4" result="n"/>
      <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -2.4 2.15" result="grain"/>
      <feComposite in="SourceGraphic" in2="grain" operator="in" result="g"/>
      <feTurbulence type="fractalNoise" baseFrequency=".05" numOctaves="2" seed="9" result="w"/>
      <feDisplacementMap in="g" in2="w" scale="5"/>
    </filter>
    <filter id="smudge"><feTurbulence type="fractalNoise" baseFrequency=".012 .03" numOctaves="3" seed="2"/><feColorMatrix type="matrix" values="0 0 0 0 .93  0 0 0 0 .91  0 0 0 0 .86  0 0 0 .14 -.05"/></filter>
  </defs>
  <rect width="512" height="512" fill="url(#bg)"/>
  ${chalky ? '<rect width="512" height="512" filter="url(#smudge)"/>' : ''}
  <g transform="translate(256 256) scale(${scale}) translate(-256 -256)" ${chalky ? 'filter="url(#chalk)"' : ''}>
    <path d="M${l.x} ${l.y} Q${c[0]} ${c[1]} ${r.x} ${r.y}" fill="none" stroke="${C.chalk}" stroke-width="22" stroke-linecap="round"/>
    ${side(END, -1)}${side(1 - END, 1)}
  </g>
</svg>`;
}

// Maskable icons get cropped to as little as the centre 80% circle.
const OUT = [
  ['icon-192.png', 192, { scale: 0.86 }],
  ['icon-512.png', 512, { scale: 0.86 }],
  ['maskable-512.png', 512, { scale: 0.74 }],
  ['apple-touch-icon.png', 180, { scale: 0.86 }],
  ['favicon-32.png', 32, { scale: 1.02, chalky: false }],
];

mkdirSync('public/icons', { recursive: true });
mkdirSync('shots', { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu'] });
const page = await browser.newPage();
// Each size is drawn as vector straight onto a canvas of that size.
const draw = (markup, size) =>
  page.evaluate(async ([markup, size]) => {
    const img = new Image(size, size);
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(markup);
    await img.decode();
    const c = Object.assign(document.createElement('canvas'), { width: size, height: size });
    c.getContext('2d').drawImage(img, 0, 0, size, size);
    return c.toDataURL('image/png').split(',')[1];
  }, [markup, size]);
for (const [name, size, opts] of OUT) {
  writeFileSync(`public/icons/${name}`, Buffer.from(await draw(svg(opts), size), 'base64'));
  console.log('wrote', name);
}
// Preview: as a home screen draws them (maskable cropped to a circle, iOS
// rounded), then the small ones 1:1 and the favicon blown up.
await page.setViewportSize({ width: 960, height: 300 });
const img = (n, style = '') => `<img style="${style}" src="data:image/png;base64,${readFileSync(`public/icons/${n}`).toString('base64')}">`;
await page.setContent(`<body style="margin:0;padding:24px;background:#3a3a3a;display:flex;gap:24px;align-items:flex-start">
  ${img('icon-512.png', 'width:250px')}${img('maskable-512.png', 'width:250px;border-radius:50%')}
  ${img('apple-touch-icon.png', 'width:120px;border-radius:27px')}${img('apple-touch-icon.png', 'width:60px;border-radius:13px')}
  ${img('favicon-32.png')}${img('favicon-32.png', 'width:96px;image-rendering:pixelated')}</body>`);
await page.screenshot({ path: 'shots/icons.png' });
console.log('wrote shots/icons.png');
await browser.close();
