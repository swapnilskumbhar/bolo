// Guards the hand-checked gold set (dataset/gold-source.js). The full benchmark is `npm run bench`.
// The floor sits a few points under the measured baseline (94.1% on 408 sentences, 2026-12-06),
// so a real regression fails the test but a single new hard sentence does not.
// App commands (group "app", added 2026-12-12) have their own floor, under their own baseline of 75.5% on 155 sentences:
// they hold many phrasings commands.js does not know yet, and mixing them in would hide a drop in the money sentences.
import test from 'node:test';
import assert from 'node:assert/strict';
import { goldCases } from '../dataset/generate.js';
import { runCase } from '../scripts/benchmark.js';
import { show } from '../dataset/common.js';

function floor(cases, least, min) {
  assert.ok(cases.length >= least, `only ${cases.length} sentences`);
  const fails = cases.filter((c) => !runCase(c).ok);
  const pct = ((cases.length - fails.length) / cases.length) * 100;
  assert.ok(pct >= min, `${pct.toFixed(1)}%: ${fails.slice(0, 20).map((c) => `${c.sentence} (want ${show(c.action)})`).join(' | ')}`);
}
test('gold set: Bolo takes the expected action on at least 98% of money sentences', () => floor(goldCases().filter((c) => c.group !== 'app'), 300, 98));
test('gold set: Bolo takes the expected action on at least 72% of app commands', () => floor(goldCases().filter((c) => c.group === 'app'), 80, 72));

test('gold set: every label is well formed', () => {
  for (const c of goldCases()) {
    assert.ok(c.sentence && c.book && c.lang && c.group && c.action?.type, `incomplete: ${JSON.stringify(c)}`);
    assert.ok(['dukaan', 'ghar'].includes(c.book), c.sentence);
    assert.ok(['hinglish', 'hindi', 'marathi', 'english'].includes(c.lang), c.sentence);
    if (c.action.type === 'save') assert.ok(c.action.intent && c.action.amount > 0, c.sentence);
  }
});
