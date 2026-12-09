// Scores the stress set (dataset/stress.jsonl, made by `npm run stress`) with the same runCase() as the main benchmark.
//
//   npm run stress:bench            -> dataset/stress-results.json, dataset/stress-report.md
//   npm run stress:bench -- --sample   use dataset/stress-sample-3000.jsonl instead (fast)
import { writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runCase, loadJsonl, gitInfo } from './benchmark.js';
import { show } from '../dataset/common.js';
import { skeleton } from '../dataset/stress-skeleton.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const P = {
  full: join(ROOT, 'dataset', 'stress.jsonl'), sample: join(ROOT, 'dataset', 'stress-sample-3000.jsonl'),
  results: join(ROOT, 'dataset', 'stress-results.json'), report: join(ROOT, 'dataset', 'stress-report.md'),
};

// What was checked by hand when the set was built (see the report). Kept here so the report always carries it.
const SPOTCHECK = [
  'Read ~470 random generated cases (5 passes, different seeds) plus 4 per noise kind and per trap group, and every failure pattern below, after each generator change.',
  'Fixed: digit-by-digit noise on two-digit amounts ("char aath" = 48, "paanch paanch" = 55) is wrong: in speech those mean "a few" and "5 each". Now only 3+ digit amounts are spoken digit by digit.',
  'Fixed: amounts in item frames were drawn from the shop-wide range ("das packet bread 95,100"); item frames and food/travel/grocery spends now use small amounts, staff pay its own range.',
  'Fixed: frames with only a new amount ({A2}) rendered "undefined" (fix_change "pichli entry undefined kar do").',
  'Fixed: a whitespace regex typo deleted every "s" in noisy sentences ("Rame h", "plea e").',
  'Fixed: an English "Can you" opener made "Can you 8254 credit given" (dropped from command openers).',
  'Fixed: alsoOk lists could hold the same answer twice (de-duplicated).',
  'Removed from the hand set: "padosi Sharma aunty ko 500 udhaar" (could be read as customer Ramesh Sharma) and "chai 20 chai 20" (one tea said twice, or two teas).',
];

const pct = (a, n) => (n ? Math.round((a / n) * 1000) / 10 : null);
function tally(rows) {
  let ok = 0, core = 0, resp = 0;
  for (const { res } of rows) { ok += res.ok; core += res.coreOk; resp += res.respOk; }
  return { n: rows.length, ok, pct: pct(ok, rows.length), core: pct(core, rows.length), response: pct(resp, rows.length) };
}
function breakdown(rows, key) {
  const m = new Map();
  for (const r of rows) { const k = key(r.c) ?? 'none'; (m.get(k) || m.set(k, []).get(k)).push(r); }
  return Object.fromEntries([...m.entries()].map(([k, l]) => [k, tally(l)]).sort((a, b) => b[1].n - a[1].n));
}
function patterns(rows, limit = 60) {
  const m = new Map(), totals = new Map();
  for (const r of rows) { const k = `${r.c.group}|${r.c.noise || 'clean'}`; totals.set(k, (totals.get(k) || 0) + 1); }
  for (const r of rows) {
    if (r.res.ok) continue;
    const gotType = show(r.res.got).split(' · ')[0];
    const k = `${r.c.group}|${r.c.noise || 'clean'}|${r.res.miss}|${gotType}`;
    const p = m.get(k) || m.set(k, { group: r.c.group, noise: r.c.noise || 'clean', field: r.res.miss, got: gotType, count: 0, langs: {}, tpls: new Set(), examples: [] }).get(k);
    p.count++;
    p.langs[r.c.lang] = (p.langs[r.c.lang] || 0) + 1;
    const t = r.c.tpl || r.c.source;
    if (p.examples.length < 3 && !p.tpls.has(t)) { p.tpls.add(t); p.examples.push({ sentence: r.c.sentence, lang: r.c.lang, expected: show(r.c.action), got: show(r.res.got), source: r.c.source }); }
  }
  return [...m.values()].map((p) => ({ ...p, tpls: undefined, of: totals.get(`${p.group}|${p.noise}`) })).sort((a, b) => b.count - a.count).slice(0, limit);
}
function dupStats(cases) {
  const sent = new Set(cases.map((c) => c.sentence.trim()));
  const sk = new Map();
  for (const c of cases) { const k = `${c.book}|${skeleton(c.sentence)}`; (sk.get(k) || sk.set(k, []).get(k)).push(c); }
  let sameSkeleton = 0, amountOnly = 0;
  for (const l of sk.values()) {
    if (l.length < 2) continue;
    sameSkeleton += l.length - 1;
    const labs = new Set(l.map((c) => JSON.stringify(c.action)));
    if (labs.size > 1) { const first = JSON.stringify(l[0].action); amountOnly += l.filter((c) => JSON.stringify(c.action) !== first).length; } // same words, different amount
  }
  return { cases: cases.length, distinctSentences: sent.size, repeatedSentences: cases.length - sent.size, skeletons: sk.size,
    sameSkeleton, sameSkeletonPct: pct(sameSkeleton, cases.length), amountOnly, amountOnlyPct: pct(amountOnly, cases.length) };
}

const table = (obj, title, limit = 100) => {
  const rows = Object.entries(obj).slice(0, limit);
  return [`| ${title} | cases | action right | core | reply kind |`, '|---|---:|---:|---:|---:|',
    ...rows.map(([k, v]) => `| ${k} | ${v.n} | ${v.pct}% | ${v.core}% | ${v.response}% |`)].join('\n');
};
const esc = (s) => String(s).replace(/\|/g, '\\|');

function report(R) {
  const s = R.scores, d = R.duplicates;
  const L = [];
  L.push('# Bolo stress set: results', '');
  L.push(`Run ${R.runAt.slice(0, 16).replace('T', ' ')}, parser at ${R.commit || 'no git'}${R.parserChanged ? ' + local changes' : ''}, ${R.file}, ${R.seconds} s.`, '');
  L.push('An adversarial set built apart from `dataset/generate.js`: its own frames, names, number renderers and recognition-noise kinds, plus 1,500+ hand-written sentences. ' +
    'Labels are what the speaker meant; the parser was never run to make one. Score = the action and every labelled field match (or an `alsoOk` answer does).', '');
  L.push('## Overall', '');
  L.push('| set | cases | action right | core | reply kind |', '|---|---:|---:|---:|---:|');
  for (const [k, v] of Object.entries(s)) L.push(`| ${k} | ${v.n} | ${v.pct}% | ${v.core}% | ${v.response}% |`);
  L.push('', '*core*: only type, intent, amount and person. *reply kind*: confirm / ask / answer / done / not understood.', '');
  L.push('## Size and variety', '');
  L.push(`- ${d.cases} cases, **${d.distinctSentences} distinct sentences** (${d.repeatedSentences} sentences appear in both books).`);
  L.push(`- Sentences whose only difference from another case is the amount value (same skeleton with numbers masked, different label): **${d.amountOnly} (${d.amountOnlyPct}%)**.`);
  L.push(`- Any two cases with the same skeleton (includes the same entry heard two ways, e.g. "300" and "teen sau", same label): ${d.sameSkeleton} (${d.sameSkeletonPct}%). The generator allows at most two per skeleton, and only with an identical label.`, '');
  L.push('## By category', '', table(R.breakdowns.byGroup, 'category'), '');
  L.push('## By language', '', table(R.breakdowns.byLang, 'language'), '');
  L.push('## By noise kind', '', table(R.breakdowns.byNoise, 'noise'), '');
  L.push('## By book', '', table(R.breakdowns.byBook, 'book'), '');
  L.push('## By source', '', table(R.breakdowns.bySource, 'source'), '');
  L.push('## By script', '', table(R.breakdowns.byScript, 'script'), '');
  L.push('## By way of saying the amount', '', table(R.breakdowns.byAmountForm, 'amount form'), '');
  L.push('## Top failure patterns', '');
  L.push('Grouped by category, noise kind, the first field that differs, and what Bolo did instead. "of" = cases in that category and noise kind.', '');
  R.topFailures.forEach((p, i) => {
    L.push(`### ${i + 1}. ${p.group} / ${p.noise}: wrong ${p.field}, got ${p.got} (${p.count} of ${p.of})`, '');
    L.push(`Languages: ${Object.entries(p.langs).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', ')}`, '');
    L.push('| sentence | expected | got |', '|---|---|---|');
    for (const e of p.examples) L.push(`| ${esc(e.sentence)} | ${esc(e.expected)} | ${esc(e.got)} |`);
    L.push('');
  });
  L.push('## Hand-written cases Bolo gets wrong (first 80)', '', '| sentence | expected | got | note |', '|---|---|---|---|');
  for (const f of R.handFails.slice(0, 80)) L.push(`| ${esc(f.sentence)} | ${esc(f.expected)} | ${esc(f.got)} | ${esc(f.note || '')} |`);
  L.push('', '## How the labels were checked', '', ...SPOTCHECK.map((x) => `- ${x}`), '');
  L.push('## Conventions that were a judgement call', '', ...R.conventions.map((x) => `- ${x}`), '');
  return L.join('\n') + '\n';
}

const CONVENTIONS = [
  'Android echoes ("4 4425", "44425", "5 0 0 0", "paanch shunya shunya shunya", "five triple zero"): expected = what was meant (4425, 5000), and asking the amount is also accepted. A glued echo like "44425" cannot be told from a real 44,425 by text alone; reading it back is the only safe path.',
  'Phone numbers said with pauses or one digit at a time ("98 06 834512", "nau aath ... shunya", "double nine"): expected = customer_op add (or phone, for a known customer) with the 10 digits; +91 and a leading 0 dropped. The action shape has a `phone` field, so it is checked.',
  'Customer rename: Bolo has no voice rename. Expected not_understood; asking or opening that customer\'s khata also accepted. Deleting or saving money fails.',
  'Ranges ("300-400", "teen chaar sau", "do teen hazaar"): ask the amount. Quantities with no price ("2 kilo cheeni becha"): ask the amount; any question without an amount is accepted, an invented amount fails.',
  'Numbers that are times, dates, counts, prices per unit or phone numbers ("5 baje", "12 tareekh", "do minute", "2 4 din pehle", "mera number 98...") must never become the amount. Stand-alone they expect not_understood (a question with no amount is also fine).',
  'Future promises ("Pinky kal 300 degi", "Sunita will pay 300 tomorrow"): no entry yet, so not_understood; asking is accepted.',
  'Per-unit prices ("2 packet shampoo 3 rupaye wala") expect the total (6), asking is accepted; 23 or 3 fail.',
  'Marathi honorific plural endings ("पाटील काकांना", "वैशालीताईंना") and Bengali / Urdu / Punjabi kinship words (di, da, baji, paaji) accept a question, because the khata stores no such forms.',
  'Shop expenses never check the category (Dukaan mode never shows it); Ghar expenses check it only when one clear category is named. Blinkit / Zepto / gym / movies carry no category.',
  'Payments from a person not in the khata accept a question (as in gold-source.js); udhaar to a new name does not.',
];

if (/stress\.js$/.test(process.argv[1] || '')) {
  const args = process.argv.slice(2);
  const file = args.includes('--sample') || !existsSync(P.full) ? P.sample : P.full;
  const t0 = Date.now();
  const cases = loadJsonl(file);
  if (!cases.length) { console.error(`No cases in ${file}. Run npm run stress first.`); process.exit(1); }
  const rows = cases.map((c) => ({ c, res: runCase(c) }));
  const R = {
    runAt: new Date().toISOString(), ...gitInfo(), file: file === P.full ? 'stress.jsonl' : 'stress-sample-3000.jsonl', seconds: null,
    scores: {
      all: tally(rows), hand: tally(rows.filter((r) => r.c.source === 'stress-hand')), generated: tally(rows.filter((r) => r.c.source === 'stress-gen')),
      clean: tally(rows.filter((r) => !r.c.noise)), misheard: tally(rows.filter((r) => r.c.noise)),
      dukaan: tally(rows.filter((r) => r.c.book === 'dukaan')), ghar: tally(rows.filter((r) => r.c.book === 'ghar')),
    },
    duplicates: dupStats(cases),
    breakdowns: {
      byGroup: breakdown(rows, (c) => c.group), byLang: breakdown(rows, (c) => c.lang), byNoise: breakdown(rows, (c) => c.noise || 'clean'),
      byBook: breakdown(rows, (c) => c.book), bySource: breakdown(rows, (c) => c.source), byScript: breakdown(rows, (c) => c.script),
      byIntent: breakdown(rows, (c) => c.intent), byAmountForm: breakdown(rows, (c) => c.amountForm || 'no amount / hand'), byNameKind: breakdown(rows, (c) => c.nameKind || 'none'),
    },
    topFailures: patterns(rows, 60),
    handFails: rows.filter((r) => r.c.source === 'stress-hand' && !r.res.ok).map((r) => ({ sentence: r.c.sentence, group: r.c.group, noise: r.c.noise, expected: show(r.c.action), got: show(r.res.got), note: r.c.note })),
    conventions: CONVENTIONS,
  };
  R.seconds = (Date.now() - t0) / 1000;
  writeFileSync(P.results, JSON.stringify(R, null, 1) + '\n');
  writeFileSync(P.report, report(R));
  const s = R.scores;
  console.log(`Bolo stress set (${R.file}, ${R.seconds}s)`);
  for (const [k, v] of Object.entries(s)) console.log(`  ${k.padEnd(10)} ${String(v.pct).padStart(5)}%  (${v.ok}/${v.n})  core ${v.core}%  reply ${v.response}%`);
  console.log(`  ${R.duplicates.distinctSentences} distinct sentences; amount-only near-duplicates ${R.duplicates.amountOnlyPct}%`);
  console.log('Wrote dataset/stress-results.json and dataset/stress-report.md');
}
