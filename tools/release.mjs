// Vor jeder Veröffentlichung: setzt VERSION in sw.js auf den Fingerabdruck aller App-Dateien.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const root = new URL('..', import.meta.url), sw = readFileSync(new URL('sw.js', root), 'utf8');
const files = ['index.html', ...JSON.parse(sw.match(/FILES = (\[.*\])/)[1].replace(/'/g, '"')).filter(f => f !== './')];
const h = createHash('sha256'); h.update(sw.replace(/VERSION = '[^']*'/, ''));
for (const f of files) h.update(readFileSync(new URL(f, root)));
const v = h.digest('hex').slice(0, 10), next = sw.replace(/VERSION = '[^']*'/, `VERSION = '${v}'`);
if (process.argv[2] === '--check') { if (next !== sw) { console.error('sw.js ist veraltet: npm run release ausführen'); process.exit(1); } }
else writeFileSync(new URL('sw.js', root), next);
console.log('Version', v);
