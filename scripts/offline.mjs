// Stamp the built worker with the exact Vite asset names. One successful
// install must be enough to open the app offline, even on the first visit.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const files = ['index.html', 'manifest.webmanifest', ...['icons', 'assets'].flatMap(dir =>
  readdirSync('dist/' + dir).sort().map(file => dir + '/' + file))];
const hash = createHash('sha256');
for (const file of files) hash.update(file).update(readFileSync('dist/' + file));
const worker = readFileSync('public/sw.js', 'utf8')
  .replace('BUILD_HASH', hash.digest('hex').slice(0, 12))
  .replace('/* ASSETS */', files.map(file => JSON.stringify('/' + file)).join(', '));
writeFileSync('dist/sw.js', worker);
