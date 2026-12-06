// Parser accuracy report.
//   npm run eval                      built-in set (test/eval-cases.js)
//   npm run eval -- voice-log.json    a "Voice log" exported from the app (real speech)
//   npm run eval -- --holdout         the held-out set (not tuned on)
//   npm run eval -- --fails           also list every sentence it got wrong
import { readFileSync } from 'node:fs';
import { parse } from '../public/js/parser.js';
import { cases as builtIn, customers as builtInCustomers } from '../test/eval-cases.js';

const args = process.argv.slice(2);
const showFails = args.includes('--fails');
const file = args.find((a) => !a.startsWith('--'));

/** Score one case. Returns { ok, got }. */
export function check(c, customers) {
  const [say, book, intent, amount, person, , extra = {}] = c;
  const r = parse(say, { mode: book, customers });
  const gotPerson = r.person?.name || (r.candidates ? `?${r.candidates.map((x) => x.name).join('/')}` : null);
  const gotAmount = r.intent === 'fix' ? r.fix?.newAmount ?? null : r.amount;
  let ok = r.intent === intent && (amount === null || gotAmount === amount) && (person === null || gotPerson === person);
  for (const [k, v] of Object.entries(extra)) if ((r.fix || {})[k] !== v) ok = false;
  return { ok, got: `${r.intent}/${gotAmount}/${gotPerson}${r.fix ? ` ${JSON.stringify(r.fix)}` : ''}${r.question ? ` (asks ${r.question.type})` : ''}` };
}

export function run(cases, customers) {
  const groups = {};
  const fails = [];
  for (const c of cases) {
    const g = (groups[c[5]] ||= { n: 0, ok: 0 });
    const { ok, got } = check(c, customers);
    g.n++;
    if (ok) g.ok++;
    else fails.push({ c, got });
  }
  const n = cases.length, ok = n - fails.length;
  return { groups, fails, n, ok, pct: n ? Math.round((ok / n) * 1000) / 10 : 0 };
}

if (/scripts[\\/]eval\.js$/.test(process.argv[1] || '')) {
  let cases = builtIn, customers = builtInCustomers;
  if (args.includes('--holdout')) cases = (await import('../test/eval-cases.js')).holdout;
  if (file) {
    // Voice log: [{ say, book, intent, amount, person, customers }]
    const log = JSON.parse(readFileSync(file, 'utf8'));
    customers = log.customers || builtInCustomers;
    cases = (log.cases || log).map((x) => [x.say, x.book || 'dukaan', x.intent, x.amount ?? null, x.person ?? null, x.group || 'voice-log']);
  }
  const res = run(cases, customers);
  for (const [g, v] of Object.entries(res.groups)) console.log(`${g.padEnd(12)} ${String(v.ok).padStart(3)}/${v.n}`);
  console.log(`${'TOTAL'.padEnd(12)} ${String(res.ok).padStart(3)}/${res.n} = ${res.pct}%`);
  if (showFails || res.fails.length <= 15) {
    for (const { c, got } of res.fails) console.log(`  ✗ [${c[5]}] ${c[0]}\n      want ${c[2]}/${c[3]}/${c[4]}${c[6] ? ` ${JSON.stringify(c[6])}` : ''}\n      got  ${got}`);
  }
}
