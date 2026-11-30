import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../public/js/store.js';

const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };

test('seed balances and dues', () => {
  const s = createStore(memory());
  assert.equal(s.balance('c1'), 400);
  assert.equal(s.balance('c2'), 0);
  const dues = s.dues();
  assert.equal(dues[0].name, 'Ramesh Patil');
  assert.ok(dues[0].days >= 19);
});

test('credit, overpayment becomes advance, undo restores', () => {
  const s = createStore(memory());
  s.add({ book: 'dukaan', intent: 'payment_received', person: { id: 'c4', name: 'Imran' }, amount: 500, mode: 'cash' });
  assert.equal(s.balance('c4'), -200);
  const cashBefore = s.galla();
  s.undo();
  assert.equal(s.balance('c4'), 300);
  assert.equal(s.galla(), cashBefore - 500);
});

test('split sale counts only cash in the drawer', () => {
  const s = createStore(memory());
  const g = s.galla();
  s.add({ book: 'dukaan', intent: 'sale', amount: 4500, splits: [{ mode: 'cash', amount: 3000 }, { mode: 'upi', amount: 1500 }] });
  assert.equal(s.galla(), g + 3000);
});

test('new customer is created and removed on undo', () => {
  const s = createStore(memory());
  s.add({ book: 'dukaan', intent: 'credit_given', person: { id: null, name: 'Raju', isNew: true }, amount: 250 });
  const raju = s.state.customers.find((c) => c.name === 'Raju');
  assert.equal(s.balance(raju.id), 250);
  s.undo();
  assert.ok(!s.state.customers.some((c) => c.name === 'Raju'));
});
