// The self-improvement loop. It never edits the parser; it says what to fix and how many sentences each fix would unlock.
//
//   npm run improve                                  bench + report + history
//   npm run improve -- bolo-voice-log-2026-12-10.json   also merge a Voice log exported from the app first
//   npm run improve -- --sample                      faster: use dataset/sample-2000.jsonl
//
// Writes dataset/improve-report.md, dataset/history.json, dataset/results.json, docs/dataset-data.js
// and appends new real sentences to dataset/real-voice.jsonl.
import { readFileSync, writeFileSync, existsSync, readdirSync, appendFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalize } from '../public/js/parser.js';
import { runAll, writeOutputs, recordHistory, loadJsonl, PATHS } from './benchmark.js';
import { exampleResponse, intentOf, show, CUSTOMERS } from '../dataset/common.js';
import { knownIssues } from '../dataset/known-issues.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const REPORT = join(ROOT, 'dataset', 'improve-report.md');

/* ---------------- 1. merge real speech from Voice log files ---------------- */
function guessLang(s) {
  if (/[ऀ-ॿ]/.test(s)) return /(आहे|झाला|झाली|दिले|दिली|मिळाले|केले|कडून|\S+ला\s|\S+चा\s|\S+ची\s|\S+चे\s)/.test(` ${s} `) ? 'marathi' : 'hindi';
  return /\b(paid|received|gave|sold|bought|the|from|credit to|how much|spent)\b/i.test(s) ? 'english' : 'hinglish';
}
export function importVoiceLogs(files) {
  const existing = loadJsonl(PATHS.real);
  const seen = new Set(existing.map((c) => `${c.book}|${c.sentence.trim().toLowerCase()}`));
  let added = 0, skipped = 0;
  const lines = [];
  for (const f of files) {
    let log;
    try { log = JSON.parse(readFileSync(f, 'utf8')); } catch (e) { console.error(`  ✗ ${f}: not JSON (${e.message})`); continue; }
    const cases = log.cases || (Array.isArray(log) ? log : []);
    const customers = (log.customers || CUSTOMERS).map((c) => ({ id: c.id, name: c.name }));
    for (const x of cases) {
      if (!x?.say || !x.intent) { skipped++; continue; }
      const key = `${x.book || 'dukaan'}|${String(x.say).trim().toLowerCase()}`;
      if (seen.has(key)) { skipped++; continue; }
      seen.add(key);
      // What the user confirmed in the app is the answer. The log only records money entries.
      const action = ['cash_out', 'cash_in'].includes(x.intent) ? { type: x.intent, amount: x.amount }
        : { type: 'save', intent: x.intent, amount: x.amount ?? null, person: x.person || null };
      const c = {
        id: `v${String(existing.length + lines.length + 1).padStart(5, '0')}`, sentence: String(x.say).trim(), book: x.book || 'dukaan', lang: guessLang(x.say),
        script: /[ऀ-ॿ]/.test(x.say) ? 'dev' : 'latin', group: 'voice_log', intent: intentOf(action), noise: null, action, response: exampleResponse(action),
        source: 'voice-log', file: basename(f), customers,
      };
      lines.push(JSON.stringify(c));
      added++;
    }
  }
  if (lines.length) appendFileSync(PATHS.real, lines.join('\n') + '\n');
  return { added, skipped, total: existing.length + added };
}

/* ---------------- 2. group the failures ---------------- */
const LEXICON_FOR = {
  sale: 'SALE', purchase: 'PURCHASE (or VENDOR_MARK)', expense: 'EXPENSE / a CATEGORY_WORDS entry', income: 'INCOME / SALARY', credit_given: 'CREDIT_STRONG / GIVE',
  payment_received: 'PAY_IN (or PAY_IN_PHRASES)', cash_count: 'GALLA / COUNT', cash_out: 'GALLA / TAKE_OUT', cash_in: 'GALLA / PUT_IN', opening: 'OPENING',
  query: 'QUERY / REPORT / BRIEF', customer: 'CUST / ADD_WORDS / SHOW / REMOVE', fix: 'ENTRY / CHANGE', undo: 'UNDO / LAST', remind: 'REMIND', backup: 'BACKUP', app_command: 'the word lists in commands.js',
  unclear: 'HONORIFIC / name handling',
};
function wordsOf(sentence) {
  return [...new Set(normalize(sentence).tokens.filter((t) => t.type === 'word' && /^[a-z]+$/.test(t.c) && t.c.length > 1).map((t) => t.c))];
}
/** Words that show up mostly in failing sentences: candidates for a lexicon entry. */
function wordClusters(rows, minFails) {
  const m = new Map();
  for (const { c, res } of rows) {
    const ws = wordsOf(c.sentence);
    for (const w of ws) {
      const x = m.get(w) || m.set(w, { word: w, fails: 0, n: 0, fields: {}, intents: {}, ids: [], ex: [] }).get(w);
      x.n++;
      if (!res.ok) {
        x.fails++;
        x.fields[res.miss] = (x.fields[res.miss] || 0) + 1;
        x.intents[c.intent] = (x.intents[c.intent] || 0) + 1;
        x.ids.push(c.id);
        if (x.ex.length < 2) x.ex.push(`${c.sentence} → ${show(res.got)} (want ${show(c.action)})`);
      }
    }
  }
  const top = (o) => Object.entries(o).sort((a, b) => b[1] - a[1])[0]?.[0];
  return [...m.values()].filter((x) => x.fails >= minFails && x.fails / x.n >= 0.6).map((x) => {
    const field = top(x.fields), intent = top(x.intents);
    const suggestion = field === 'amount' ? `the amount comes out wrong when "${x.word}" is in the sentence: if it is a number word, add it to NUM_WORDS / HINDI_NUMS / MARATHI_NUMS / MULT; otherwise check splits (UPI words) and corrections near it`
      : field === 'person' ? `names: is "${x.word}" a postposition, honorific or Marathi ending the name finder misses (SUFFIX_POST / HONORIFIC / NOT_A_NAME)?`
        : field === 'category' ? `category: add "${x.word}" to the right CATEGORY_WORDS list`
          : field === 'period' ? `period word: map "${x.word}" to today / yesterday / week / month in the query branch`
            : `add "${x.word}" to ${LEXICON_FOR[intent] || 'the right lexicon'} (most of its misses should be ${intent})`;
    return { ...x, field, intent, rate: x.fails / x.n, suggestion };
  }).sort((a, b) => b.fails - a.fails);
}
function confusions(rows) {
  const m = new Map();
  for (const { c, res } of rows) {
    if (res.ok) continue;
    const e = c.intent || 'unclear', g = res.gotIntent || 'unclear';
    if (e === g) continue;
    const k = `${e} → ${g}`;
    const x = m.get(k) || m.set(k, { pair: k, count: 0, ex: [] }).get(k);
    x.count++;
    if (x.ex.length < 3) x.ex.push(c.sentence);
  }
  return [...m.values()].sort((a, b) => b.count - a.count);
}
function byKey(rows, key) {
  const m = new Map();
  for (const { c, res } of rows) {
    const k = key(c);
    if (k == null) continue;
    const x = m.get(k) || m.set(k, { key: k, n: 0, fails: 0, ex: [] }).get(k);
    x.n++;
    if (!res.ok) { x.fails++; if (x.ex.length < 2) x.ex.push(`${c.sentence} → ${show(res.got)} (want ${show(c.action)})`); }
  }
  return [...m.values()].filter((x) => x.fails).sort((a, b) => b.fails - a.fails);
}

/* ---------------- 3. the report ---------------- */
const p = (a, n) => (n ? `${Math.round((a / n) * 1000) / 10}%` : '-');
function report(results, rows, imported, history) {
  const s = results.scores;
  const all = [...rows.gold, ...rows.generated, ...rows.real_voice];
  const failing = all.filter((r) => !r.res.ok);
  const L = [];
  L.push('# Bolo improve report', '');
  L.push(`Run ${results.runAt.slice(0, 16).replace('T', ' ')} UTC on parser commit \`${results.commit || 'unknown'}\`${results.parserChanged ? ' (with local changes in public/js)' : ''}. Generated file: ${results.generatedFile}.`, '');
  L.push('This report only suggests changes. Nothing here edits the parser. Counts are "up to": one sentence can appear under several suggestions.', '');
  L.push('## Scores', '', '| Set | Sentences | Action right | Core (intent, amount, person) | Reply kind right |', '|---|---:|---:|---:|---:|');
  for (const [name, k] of [['Gold (hand-checked)', 'gold'], ['Generated, clean', 'generated_clean'], ['Generated, recognition noise', 'generated_noise'], ['Generated, all', 'generated'], ['Gold, money sentences', 'gold_money'], ['Gold, app commands', 'gold_app'], ['Generated, money sentences', 'generated_money'], ['Generated, app commands', 'generated_app'], ['Real voice log', 'real_voice']]) {
    const x = s[k];
    L.push(`| ${name} | ${x.n} | ${x.n ? `${x.pct}%` : '-'} | ${x.n ? `${x.core}%` : '-'} | ${x.n ? `${x.response}%` : '-'} |`);
  }
  L.push('');
  const said = Object.entries(results.appCommands.gold);
  L.push('App commands in the gold set, by command (right / sentences): ' + said.map(([k, v]) => `${k} ${v.ok}/${v.n}`).join(' · ') + '.', '');
  if (history.length > 1) {
    const prev = history[history.length - 2], cur = history[history.length - 1];
    const d = (a, b) => (a == null || b == null ? '' : `${b - a >= 0 ? '+' : ''}${Math.round((b - a) * 10) / 10}`);
    L.push(`Since the last run (${prev.date}, \`${prev.commit || '?'}\`): gold money sentences ${d(prev.goldMoney ?? prev.gold, cur.goldMoney)}, generated money sentences ${d(prev.generatedMoney ?? prev.generated, cur.generatedMoney)} points` +
      `${prev.goldApp == null ? '. App commands are new in this run; the totals include them, so they cannot be compared with earlier totals' : `, gold app commands ${d(prev.goldApp, cur.goldApp)}, generated app commands ${d(prev.generatedApp, cur.generatedApp)}`}.`, '');
  }
  if (imported) L.push(`Voice log import: ${imported.added} new real sentences added, ${imported.skipped} skipped (already there or incomplete). Real set now has ${imported.total}.`, '');

  L.push('## Confirmed bugs, by sentences affected', '');
  L.push('Found while building the dataset and checked by hand (see dataset/known-issues.js).', '');
  const issues = knownIssues.map((k) => ({ ...k, n: k.countAll ? all.filter((r) => k.countAll(r.c)).length : failing.filter((r) => k.hits(r.c, r.res)).length,
    ex: (k.countAll ? all.filter((r) => k.countAll(r.c)) : failing.filter((r) => k.hits(r.c, r.res))).slice(0, 2) }))
    .filter((k) => k.n > 0).sort((a, b) => b.n - a.n);
  issues.forEach((k, i) => {
    L.push(`### ${i + 1}. ${k.title} (${k.n} ${k.countAll ? 'sentences of this kind' : 'failing sentences'})`, '');
    L.push(`- **Where:** ${k.where}`, `- **Effect:** ${k.effect}`, `- **Suggested fix:** ${k.fix}`);
    for (const r of k.ex) L.push(`- e.g. \`${r.c.sentence}\` → ${show(r.res.got)} (want ${show(r.c.action)})`);
    L.push('');
  });

  L.push('## Words seen mostly in failing sentences', '');
  L.push('A word is listed when at least 60% of the sentences containing it fail. "Unlocks" = failing sentences that contain it.', '');
  L.push('| # | Word (canonical) | Unlocks | Fail rate | Mostly wrong | Suggestion | Example |', '|---:|---|---:|---:|---|---|---|');
  wordClusters(all, 10).slice(0, 30).forEach((x, i) => L.push(`| ${i + 1} | \`${x.word}\` | ${x.fails} | ${p(x.fails, x.n)} | ${x.field} | ${x.suggestion} | ${x.ex[0].replace(/\|/g, '/')} |`));
  L.push('');

  L.push('## Intent confusions (expected → what Bolo did)', '', '| Expected → got | Sentences | Examples |', '|---|---:|---|');
  for (const x of confusions(all).slice(0, 20)) L.push(`| ${x.pair} | ${x.count} | ${x.ex.map((e) => `\`${e}\``).join('<br>')} |`);
  L.push('');

  L.push('## Sentence shapes that fail most (generated templates)', '', 'Template ids are `group.language.n`, numbered in the order they appear in dataset/generate.js.', '',
    '| Template | Fails | Of | Fail rate | Example |', '|---|---:|---:|---:|---|');
  for (const x of byKey(rows.generated, (c) => c.tpl).slice(0, 30)) L.push(`| \`${x.key}\` | ${x.fails} | ${x.n} | ${p(x.fails, x.n)} | ${x.ex[0].replace(/\|/g, '/')} |`);
  L.push('');

  L.push('## Amount failures by how the number was said', '', '| Form | Amount wrong | Of | Example |', '|---|---:|---:|---|');
  const amt = byKey(rows.generated.filter((r) => r.res.ok || r.res.miss === 'amount'), (c) => c.amountForm);
  for (const x of amt) L.push(`| ${x.key} | ${x.fails} | ${x.n} | ${x.ex[0].replace(/\|/g, '/')} |`);
  L.push('');

  L.push('## Names: failures by kind of name', '', '| Name kind | Person wrong | Of |', '|---|---:|---:|');
  for (const x of byKey(rows.generated.filter((r) => r.res.ok || ['person', 'type'].includes(r.res.miss)), (c) => c.nameKind)) L.push(`| ${x.key} | ${x.fails} | ${x.n} |`);
  L.push('');

  L.push('## Gold sentences Bolo gets wrong', '');
  for (const { c, res } of rows.gold.filter((r) => !r.res.ok)) L.push(`- \`${c.sentence}\` → ${show(res.got)} (want ${show(c.action)})${c.note ? ` · ${c.note}` : ''}`);
  L.push('');
  if (rows.real_voice.length) {
    L.push('## Real voice log sentences Bolo got wrong', '');
    for (const { c, res } of rows.real_voice.filter((r) => !r.res.ok).slice(-40)) L.push(`- \`${c.sentence}\` → ${show(res.got)} (confirmed: ${show(c.action)})`);
    L.push('');
  }
  L.push('## What the fallbacks would catch', '');
  const h = results.hybrid.generated;
  L.push(`Of the generated sentences Bolo gets wrong, ${h.failuresFlaggedForAI}% would be sent to the AI model when a key is set (against ${h.correctFlaggedForAI}% of the ones it gets right), and ${h.failuresFlaggedForCloudHearing}% would be sent to cloud speech-to-text (against ${h.correctFlaggedForCloudHearing}%). The benchmark scores the offline parser alone; it makes no network calls.`, '');
  L.push('## Limits', '', '- Typed transcripts, not audio: this measures understanding, not hearing.', '- Generated labels are right by construction (template + values), but the sentences are only as varied as the templates.', '- The gold set is small and written by one person.', '');
  return L.join('\n');
}

/* ---------------- main ---------------- */
if (/improve\.js$/.test(process.argv[1] || '')) {
  const args = process.argv.slice(2);
  // Voice logs: files named on the command line, plus any bolo-voice-log-*.json in the repo root or dataset/voice-logs/.
  const named = args.filter((a) => !a.startsWith('--')).map((a) => resolve(a));
  const scan = (dir) => (existsSync(dir) ? readdirSync(dir).filter((f) => /^bolo-voice-log-.*\.json$/.test(f)).map((f) => join(dir, f)) : []);
  const files = [...new Set([...named, ...scan(ROOT), ...scan(join(ROOT, 'dataset', 'voice-logs'))])];
  let imported = null;
  if (files.length) {
    imported = importVoiceLogs(files);
    console.log(`Voice logs: ${files.length} file(s), ${imported.added} new sentences, ${imported.skipped} skipped`);
  }
  const { results, rows } = runAll({ sample: args.includes('--sample') });
  const history = recordHistory(results);
  writeOutputs(results, rows);
  writeFileSync(REPORT, report(results, rows, imported, history));
  const s = results.scores;
  console.log(`gold ${s.gold.pct}% (${s.gold.n}) · generated ${s.generated.pct}% (${s.generated.n}) · noise ${s.generated_noise.pct}% · real voice ${s.real_voice.n ? `${s.real_voice.pct}% (${s.real_voice.n})` : '-'}`);
  console.log('Wrote dataset/improve-report.md, dataset/history.json, dataset/results.json, docs/dataset-data.js');
}
