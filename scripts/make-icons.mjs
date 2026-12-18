// Stronk's three slanted bars on the app background.
import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

export function svg({ scale = 1 } = {}) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
    <rect width="512" height="512" fill="#101114"/>
    <g transform="translate(256 256) scale(${scale}) skewX(-19)" fill="#90baff">
      ${[-115, 0, 115].map(x => `<rect x="${x - 40}" y="-137" width="80" height="274" rx="18"/>`).join('')}
    </g>
  </svg>`;
}

// Maskable icons get cropped to as little as the centre 80% circle.
const OUT = [
  ['icon-192.png', 192, { scale: 0.86 }],
  ['icon-512.png', 512, { scale: 0.86 }],
  ['maskable-512.png', 512, { scale: 0.74 }],
  ['apple-touch-icon.png', 180, { scale: 0.86 }],
  ['favicon-32.png', 32, { scale: 1.02 }],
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
