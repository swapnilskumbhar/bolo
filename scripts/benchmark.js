// Runs every dataset sentence through Bolo's real decision path (commands.js, then parser.js -> decide.js, the same order and rules as app.js)
// and scores the action and the kind of reply against the expected answer.
//
//   npm run bench                  gold + generated (+ real voice, if any) -> dataset/results.json, docs/dataset-data.js
//   npm run bench -- --sample      use dataset/sample-2000.jsonl instead of the full generated set (faster)
//   npm run bench -- --record      also add this run to dataset/history.json
//   npm run bench -- --fails       print the gold sentences Bolo gets wrong
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from '../public/js/parser.js';
import { readCommand, withOpenCustomer } from '../public/js/commands.js';
import { needsAI, needsCloud } from '../public/js/hybrid.js';
import { decide } from '../public/js/decide.js';
import { CUSTOMERS, ONE_SHOP, mismatch, intentOf, responseKindOf, show } from '../dataset/common.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const PATHS = {
  gold: join(ROOT, 'dataset', 'gold.jsonl'), generated: join(ROOT, 'dataset', 'bolo-dataset.jsonl'), sample: join(ROOT, 'dataset', 'sample-2000.jsonl'),
  real: join(ROOT, 'dataset', 'real-voice.jsonl'), results: join(ROOT, 'dataset', 'results.json'), history: join(ROOT, 'dataset', 'history.json'),
  summary: join(ROOT, 'dataset', 'summary.json'), page: join(ROOT, 'docs', 'dataset-data.js'),
};

export const loadJsonl = (p) => (existsSync(p) ? readFileSync(p, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l)) : []);

// The fields that decide whether the money / command itself is right (ignoring cash-vs-UPI, category and period).
const CORE = { save: ['intent', 'amount', 'person'], ask: ['question'], answer_query: ['query', 'person'], customer_op: ['op', 'person'], fix_entry: ['op', 'person'],
  cash_out: ['amount'], cash_in: ['amount'], opening: ['amount'], cash_count: ['amount'], remind: ['person'], parchi: ['person'],
  app_command: ['do', 'person', 'from', 'into', 'to', 'name', 'book', 'key', 'on'] };
const core = (a) => Object.fromEntries(Object.entries(a).filter(([k]) => k === 'type' || (CORE[a.type] || []).includes(k)));

/**
 * An app command (commands.js) -> { action, response }. The same rules as runCommand() in app.js, without the screen or the ledger:
 * it assumes there is an entry to fix or bring back. Several customers with the name -> "Kaunse Ramesh?".
 */
export function decideCommand(cmd, { book = 'dukaan', shops = ONE_SHOP } = {}) {
  const choose = (list) => ({ action: { type: 'ask', question: 'choose_person', intent: null, amount: null, person: null, candidates: list.map((c) => c.name) }, response: { kind: 'ask', question: 'choose_person' } });
  const act = (extra = {}, kind) => { const action = { type: 'app_command', do: cmd.do, ...extra }; return { action, response: { kind: kind || responseKindOf(action) } }; };
  switch (cmd.do) {
    case 'rename': return cmd.who.length > 1 ? choose(cmd.who) : act({ person: cmd.who[0].name, name: cmd.name || null });
    case 'merge': {
      if (cmd.from.length > 1) return choose(cmd.from);
      const others = cmd.into.filter((x) => x.id !== cmd.from[0].id);
      if (others.length > 1) return choose(others);
      // Both names are the same customer: "Dono naam ek hi grahak ke hain."
      return act({ from: cmd.from[0].name, into: (others[0] || cmd.into[0]).name }, others.length ? null : 'answer');
    }
    case 'entry-fix':
      if (cmd.whose.length > 1) return choose(cmd.whose);
      if (cmd.to?.length > 1) return choose(cmd.to);
      return act({ person: cmd.whose[0]?.name || null, mode: cmd.mode || null, intent: cmd.intent || null, to: cmd.to?.[0].name || null });
    case 'khata': return act({ show: cmd.show || 'all', sort: cmd.sort || null });
    // Ghar has only spends and income to filter by, and no customer list to search.
    case 'entries': return act({ period: cmd.period || 'all', kind: !cmd.kind || (book === 'ghar' && !['expense', 'income'].includes(cmd.kind)) ? 'all' : cmd.kind });
    case 'search': return act({ q: cmd.q, where: book === 'ghar' ? 'entries' : cmd.where });
    case 'screen': return act({ tab: cmd.tab }, (book === 'ghar' ? ['home', 'entries', 'cats'] : ['home', 'khata', 'entries', 'report']).includes(cmd.tab) ? null : 'answer');
    case 'shops': return act({}, shops.some((s) => !s.active) ? null : 'done');
    case 'shop-open': return act({ name: cmd.name }, shops.find((s) => s.id === cmd.id)?.active ? 'answer' : null);
    case 'shop-add': case 'shop-rename': return act({ name: cmd.name || null });
    default: { const { do: _, ...rest } = cmd; return act(rest); }
  }
}

/** What the app does with one sentence, in handleCommand()'s order: app commands first, then the money parser. */
function bolo(c) {
  const customers = c.customers || CUSTOMERS, shops = c.shops || ONE_SHOP;
  const text = withOpenCustomer(c.sentence, c.open); // the customer whose page is open: "iska naam badlo"
  const cmd = readCommand(text, { customers, shops, book: c.book, tab: c.tab || 'home' });
  if (cmd) return { ...decideCommand(cmd, { book: c.book, shops }), intent: 'app_command', ai: false, cloud: false };
  const r = parse(text, { mode: c.book, customers });
  // decide.js has no case for the parchi yet (app.js route() does): mirror doParchi() here.
  const d = r.intent === 'parchi' && !r.candidates?.length ? { action: { type: 'parchi', person: r.person?.name || null }, response: { kind: 'answer' } }
    : decide(r.intent === 'parchi' ? { ...r, intent: 'remind' } : r); // "Kaunse Ramesh?" is the same question as for a reminder
  return { ...d, intent: r.intent, ai: needsAI(r), cloud: needsCloud(r, { customers }) };
}

/** Score one case. */
export function runCase(c) {
  const { action, response, intent, ai, cloud } = bolo(c);
  const miss = mismatch(c.action, action);
  const alt = miss ? (c.alsoOk || []).find((a) => !mismatch(a, action)) : null;
  const ok = !miss || !!alt;
  const coreOk = ok || !mismatch(core(c.action), action);
  const expKinds = [c.response || { kind: responseKindOf(c.action), question: c.action.question }, ...(c.alsoOk || []).map((a) => ({ kind: responseKindOf(a), question: a.question }))];
  const respOk = expKinds.some((e) => e.kind === response.kind && (e.kind !== 'ask' || !e.question || e.question === response.question));
  return {
    ok, coreOk, respOk, miss: ok ? null : miss, got: action, gotKind: response.kind,
    gotIntent: intentOf(action) || intent, parserIntent: intent, ai, cloud,
  };
}

const pct = (a, n) => (n ? Math.round((a / n) * 1000) / 10 : null);
function tally(rows) {
  const n = rows.length;
  let ok = 0, coreOk = 0, respOk = 0;
  for (const { res } of rows) { ok += res.ok; coreOk += res.coreOk; respOk += res.respOk; }
  return { n, ok, pct: pct(ok, n), core: pct(coreOk, n), response: pct(respOk, n) };
}
function breakdown(rows, key) {
  const m = new Map();
  for (const row of rows) { const k = key(row.c) ?? 'none'; (m.get(k) || m.set(k, []).get(k)).push(row); }
  return Object.fromEntries([...m.entries()].map(([k, l]) => [k, tally(l)]).sort((a, b) => b[1].n - a[1].n));
}
function stats(rows) {
  return {
    ...tally(rows),
    byIntent: breakdown(rows, (c) => c.intent), byLang: breakdown(rows, (c) => c.lang), byGroup: breakdown(rows, (c) => c.group),
    byNoise: breakdown(rows, (c) => c.noise || 'clean'), byScript: breakdown(rows, (c) => c.script), byBook: breakdown(rows, (c) => c.book),
    byAmountForm: breakdown(rows, (c) => c.amountForm || 'no amount'), byNameKind: breakdown(rows, (c) => c.nameKind || 'no name'),
  };
}
function confusion(rows) {
  const m = {};
  for (const { c, res } of rows) {
    const e = c.intent || 'unclear', g = res.parserIntent;
    (m[e] ||= {})[g] = (m[e][g] || 0) + 1;
  }
  return m;
}
/** Failures grouped by template (generated) or group (gold), worst first, with examples. */
function failurePatterns(rows, limit = 40) {
  const m = new Map();
  for (const row of rows) {
    if (row.res.ok) continue;
    const exp = row.c.action;
    const k = `${row.c.tpl || row.c.group}|${row.res.miss}`;
    const p = m.get(k) || m.set(k, { tpl: row.c.tpl || null, group: row.c.group, lang: row.c.lang, field: row.res.miss, intent: row.c.intent, count: 0, gotTypes: {}, examples: [] }).get(k);
    p.count++;
    const gt = show(row.res.got).split(' · ')[0];
    p.gotTypes[gt] = (p.gotTypes[gt] || 0) + 1;
    if (p.examples.length < 3) p.examples.push({ sentence: row.c.sentence, expected: show(exp), got: show(row.res.got) });
  }
  const totals = new Map();
  for (const row of rows) { const k = row.c.tpl || row.c.group; totals.set(k, (totals.get(k) || 0) + 1); }
  return [...m.values()].map((p) => ({ ...p, of: totals.get(p.tpl || p.group) })).sort((a, b) => b.count - a.count).slice(0, limit);
}
function reasons(rows) {
  const m = {};
  for (const { c, res } of rows) if (!res.ok) { const k = `${c.intent}: wrong ${res.miss}`; m[k] = (m[k] || 0) + 1; }
  return Object.fromEntries(Object.entries(m).sort((a, b) => b[1] - a[1]));
}
function hybridView(rows) {
  const fails = rows.filter((r) => !r.res.ok), oks = rows.filter((r) => r.res.ok);
  return {
    failuresFlaggedForAI: pct(fails.filter((r) => r.res.ai).length, fails.length), correctFlaggedForAI: pct(oks.filter((r) => r.res.ai).length, oks.length),
    failuresFlaggedForCloudHearing: pct(fails.filter((r) => r.res.cloud).length, fails.length), correctFlaggedForCloudHearing: pct(oks.filter((r) => r.res.cloud).length, oks.length),
  };
}

export function gitInfo() {
  try {
    const commit = execSync('git rev-parse --short HEAD', { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    // Uncommitted edits to the readers (or the decision and cloud/AI rules) since that commit.
    const dirty = execSync('git status --porcelain -- public/js/parser.js public/js/commands.js public/js/decide.js public/js/hybrid.js', { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() !== '';
    return { commit, parserChanged: dirty };
  } catch { return { commit: null, parserChanged: null }; }
}

/** Run all sets. Returns { results (for results.json), rows per set }. */
export function runAll({ sample = false } = {}) {
  const t0 = Date.now();
  const sets = { gold: loadJsonl(PATHS.gold), generated: loadJsonl(sample || !existsSync(PATHS.generated) ? PATHS.sample : PATHS.generated), real_voice: loadJsonl(PATHS.real) };
  const rows = {};
  for (const [k, list] of Object.entries(sets)) rows[k] = list.map((c) => ({ c, res: runCase(c) }));
  const gen = rows.generated;
  const results = {
    runAt: new Date().toISOString(), ...gitInfo(), seconds: (Date.now() - t0) / 1000,
    generatedFile: sample || !existsSync(PATHS.generated) ? 'sample-2000.jsonl' : 'bolo-dataset.jsonl',
    scores: {
      gold: tally(rows.gold), generated: tally(gen), generated_clean: tally(gen.filter((r) => !r.c.noise)), generated_noise: tally(gen.filter((r) => r.c.noise)),
      // Money sentences and app commands apart, so neither hides a change in the other.
      gold_money: tally(rows.gold.filter((r) => r.c.group !== 'app')), gold_app: tally(rows.gold.filter((r) => r.c.group === 'app')),
      generated_money: tally(gen.filter((r) => r.c.group !== 'app')), generated_app: tally(gen.filter((r) => r.c.group === 'app')),
      gold_clean: tally(rows.gold.filter((r) => !r.c.noise)), gold_noise: tally(rows.gold.filter((r) => r.c.noise)), real_voice: tally(rows.real_voice),
    },
    gold: stats(rows.gold), generated: stats(gen), real_voice: rows.real_voice.length ? stats(rows.real_voice) : null,
    confusion: { gold: confusion(rows.gold), generated: confusion(gen) },
    failureReasons: { gold: reasons(rows.gold), generated: reasons(gen) },
    topFailures: { gold: failurePatterns(rows.gold, 30), generated: failurePatterns(gen, 60) },
    appCommands: { gold: breakdown(rows.gold.filter((r) => r.c.group === 'app'), (c) => c.action.do || c.action.type), generated: breakdown(gen.filter((r) => r.c.group === 'app'), (c) => c.action.do || c.action.type) },
    hybrid: { gold: hybridView(rows.gold), generated: hybridView(gen) },
  };
  results.seconds = (Date.now() - t0) / 1000;
  return { results, rows };
}

/** Compact data for docs/dataset.html (opens from disk, so it is a .js file, not JSON). */
export function pageData(results, rows) {
  const summary = existsSync(PATHS.summary) ? JSON.parse(readFileSync(PATHS.summary, 'utf8')) : null;
  const sampleIds = new Set(loadJsonl(PATHS.sample).map((c) => c.id));
  // An app command can mean something else on another screen.
  const where = (c) => [c.tab && `on the ${c.tab} screen`, c.open && `${c.open}'s page is open`, c.shops && 'several shops'].filter(Boolean).join(', ');
  const row = (set) => ({ c, res }) => [set, c.sentence, c.book, c.lang, c.group, c.intent, c.noise || '', show(c.action) + ((c.alsoOk || []).length ? ` (or: ${c.alsoOk.map(show).join(', ')})` : ''),
    show(res.got), res.ok ? 1 : 0, [where(c), c.note].filter(Boolean).join(' · ')];
  const examples = [
    ...rows.gold.map(row('gold')),
    ...rows.generated.filter((r) => sampleIds.has(r.c.id)).slice(0, 1500).map(row('generated')),
    ...rows.real_voice.slice(-300).map(row('real voice')),
  ];
  // intent x language -> [sentences, right]
  const gridOf = (list) => {
    const g = {};
    for (const { c, res } of list) { const cell = ((g[c.intent] ||= {})[c.lang] ||= [0, 0]); cell[0]++; cell[1] += res.ok ? 1 : 0; }
    return g;
  };
  const grid = gridOf(rows.generated), goldGrid = gridOf(rows.gold);
  const pick = (s) => s && { ...s, byAmountForm: undefined, byNameKind: undefined };
  return {
    runAt: results.runAt, commit: results.commit, seconds: results.seconds, generatedFile: results.generatedFile, scores: results.scores, summary,
    gold: pick(results.gold), generated: { ...pick(results.generated), byAmountForm: results.generated.byAmountForm, byNameKind: results.generated.byNameKind },
    real_voice: pick(results.real_voice), appCommands: results.appCommands, grid, goldGrid, confusion: results.confusion.generated, hybrid: results.hybrid,
    topFailures: results.topFailures.generated.slice(0, 15).map((p) => ({ tpl: p.tpl, group: p.group, lang: p.lang, field: p.field, count: p.count, of: p.of, example: p.examples[0] })),
    history: existsSync(PATHS.history) ? JSON.parse(readFileSync(PATHS.history, 'utf8')) : [],
    columns: ['set', 'sentence', 'book', 'lang', 'group', 'intent', 'noise', 'expected', 'got', 'ok', 'note'], examples,
  };
}

export function historyEntry(results) {
  const s = results.scores;
  return { date: results.runAt.slice(0, 10), at: results.runAt, commit: results.commit, parserChanged: results.parserChanged,
    gold: s.gold.pct, goldN: s.gold.n, goldMoney: s.gold_money.pct, goldApp: s.gold_app.pct, generatedMoney: s.generated_money.pct, generatedApp: s.generated_app.pct, generated: s.generated.pct, generatedN: s.generated.n, clean: s.generated_clean.pct, noise: s.generated_noise.pct,
    realVoice: s.real_voice.pct, realVoiceN: s.real_voice.n, file: results.generatedFile };
}
export function recordHistory(results) {
  const h = existsSync(PATHS.history) ? JSON.parse(readFileSync(PATHS.history, 'utf8')) : [];
  h.push(historyEntry(results));
  writeFileSync(PATHS.history, JSON.stringify(h, null, 1) + '\n');
  return h;
}

export function writeOutputs(results, rows) {
  writeFileSync(PATHS.results, JSON.stringify(results, null, 1) + '\n');
  writeFileSync(PATHS.page, `// Written by scripts/benchmark.js. Read by docs/dataset.html.\nwindow.BOLO_DATA = ${JSON.stringify(pageData(results, rows))};\n`);
}

const line = (name, s) => `${name.padEnd(22)} ${s.n ? `${String(s.pct).padStart(5)}%  (${s.ok}/${s.n})  core ${s.core}%  reply ${s.response}%` : '  -'}`;
if (/benchmark\.js$/.test(process.argv[1] || '')) {
  const args = process.argv.slice(2);
  const { results, rows } = runAll({ sample: args.includes('--sample') });
  if (args.includes('--record')) recordHistory(results);
  writeOutputs(results, rows);
  const s = results.scores;
  console.log(`Bolo benchmark  (${results.seconds}s, parser at ${results.commit || 'no git'}${results.parserChanged ? ' + local changes' : ''})`);
  console.log(line('Gold (hand-checked)', s.gold));
  console.log(line('  gold, money', s.gold_money));
  console.log(line('  gold, app commands', s.gold_app));
  console.log(line('  gold, clean', s.gold_clean));
  console.log(line('  gold, misheard', s.gold_noise));
  console.log(line(`Generated`, s.generated));
  console.log(line('  generated, money', s.generated_money));
  console.log(line('  generated, app', s.generated_app));
  console.log(line('  generated, clean', s.generated_clean));
  console.log(line('  generated, noise', s.generated_noise));
  console.log(line('Real voice log', s.real_voice));
  console.log('\nGenerated, by language:');
  for (const [k, v] of Object.entries(results.generated.byLang)) console.log(`  ${k.padEnd(10)} ${String(v.pct).padStart(5)}%  (${v.n})`);
  console.log('Generated, by intent:');
  for (const [k, v] of Object.entries(results.generated.byIntent)) console.log(`  ${k.padEnd(17)} ${String(v.pct).padStart(5)}%  (${v.n})`);
  if (args.includes('--fails')) {
    console.log('\nGold misses:');
    for (const { c, res } of rows.gold) if (!res.ok) console.log(`  ✗ ${c.sentence}\n      want ${show(c.action)}\n      got  ${show(res.got)}`);
  }
  console.log('\nWrote dataset/results.json and docs/dataset-data.js');
}
