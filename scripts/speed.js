// How long the parser takes per sentence. Times parse() on the first 20,000 stress sentences
// (or the gold set if the stress file hasn't been built). Usage: node scripts/speed.js
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from '../public/js/parser.js';
import { CUSTOMERS } from '../dataset/common.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const file = existsSync(join(ROOT, 'dataset', 'stress.jsonl')) ? 'stress.jsonl' : 'gold.jsonl';
const cases = readFileSync(join(ROOT, 'dataset', file), 'utf8').split('\n').filter(Boolean).slice(0, 20000).map((l) => JSON.parse(l));

for (const c of cases.slice(0, 500)) parse(c.sentence, { mode: c.book, customers: CUSTOMERS }); // warm up
const t = [];
for (const c of cases) {
  const a = performance.now();
  parse(c.sentence, { mode: c.book, customers: c.customers || CUSTOMERS });
  t.push(performance.now() - a);
}
t.sort((a, b) => a - b);
const at = (q) => t[Math.min(t.length - 1, Math.floor(t.length * q))];
console.log(`${t.length} sentences from ${file}`);
console.log(`mean ${(t.reduce((a, b) => a + b, 0) / t.length).toFixed(3)} ms · median ${at(0.5).toFixed(3)} ms · 95th ${at(0.95).toFixed(3)} ms · 99th ${at(0.99).toFixed(3)} ms`);
