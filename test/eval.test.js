// Guards the parser accuracy numbers quoted in the README. `npm run eval -- --fails` shows the misses.
import test from 'node:test';
import assert from 'node:assert/strict';
import { run } from '../scripts/eval.js';
import { cases, holdout, customers } from '../test/eval-cases.js';

test('accuracy on the main sentence set stays at 95% or more', () => {
  const r = run(cases, customers);
  assert.ok(r.pct >= 95, `${r.pct}%: ${r.fails.map((f) => f.c[0]).join(' | ')}`);
});

test('accuracy on the held-out set stays at 90% or more', () => {
  const r = run(holdout, customers);
  assert.ok(r.pct >= 90, `${r.pct}%: ${r.fails.map((f) => f.c[0]).join(' | ')}`);
});

test('risky number words do not eat normal speech', async () => {
  const { parse } = await import('../public/js/parser.js');
  const cs = customers;
  assert.equal(parse('Ramesh Patil ke saath 500 ka hisaab', { customers: cs }).amount, 500);
  assert.equal(parse('सुनीता को साठ रुपए उधार', { customers: cs }).amount, 60);
  assert.equal(parse('इमरान को दस उधार', { customers: cs }).amount, 10);
});
