// Guards the hand-checked gold set (dataset/gold-source.js). The full benchmark is `npm run bench`.
// The floor sits a few points under the measured baseline (94.1% on 408 sentences, 2026-12-06),
// so a real regression fails the test but a single new hard sentence does not.
import test from 'node:test';
import assert from 'node:assert/strict';
import { goldCases } from '../dataset/generate.js';
import { runCase } from '../scripts/benchmark.js';
import { show } from '../dataset/common.js';

test('gold set: Bolo takes the expected action on at least 98% of sentences', () => {
  const cases = goldCases();
  assert.ok(cases.length >= 300, `gold set has only ${cases.length} sentences`);
  const fails = cases.filter((c) => !runCase(c).ok);
  const pct = ((cases.length - fails.length) / cases.length) * 100;
  assert.ok(pct >= 98, `${pct.toFixed(1)}%: ${fails.slice(0, 20).map((c) => `${c.sentence} (want ${show(c.action)})`).join(' | ')}`);
});

test('gold set: every label is well formed', () => {
  for (const c of goldCases()) {
    assert.ok(c.sentence && c.book && c.lang && c.group && c.action?.type, `incomplete: ${JSON.stringify(c)}`);
    assert.ok(['dukaan', 'ghar'].includes(c.book), c.sentence);
    assert.ok(['hinglish', 'hindi', 'marathi', 'english'].includes(c.lang), c.sentence);
    if (c.action.type === 'save') assert.ok(c.action.intent && c.action.amount > 0, c.sentence);
  }
});
