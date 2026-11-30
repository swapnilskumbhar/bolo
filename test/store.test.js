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

test('customers: add with phone, no duplicates, edit', () => {
  const s = createStore(memory());
  const r = s.addCustomer('raju yadav', '+91 98765-43210');
  assert.equal(r.customer.name, 'Raju Yadav');
  assert.equal(r.customer.phone, '9876543210');
  assert.equal(s.addCustomer('Suneeta').error, 'exists'); // sounds like Sunita
  assert.equal(s.addCustomer('  ').error, 'empty');
  assert.equal(s.addCustomer('Kamal', '12345').error, 'phone');
  assert.equal(s.updateCustomer(r.customer.id, { name: 'Imran' }).error, 'exists');
  s.updateCustomer(r.customer.id, { name: 'Raju Bhai', phone: '' });
  assert.equal(s.customer(r.customer.id).name, 'Raju Bhai');
  assert.equal(s.customer(r.customer.id).phone, '');
});

test('customers: delete is blocked with dues, archives with history, restores by name', () => {
  const s = createStore(memory());
  assert.equal(s.deleteCustomer('c1').error, 'balance'); // Ramesh Patil owes 400
  const fresh = s.addCustomer('Kamal').customer;
  assert.equal(s.deleteCustomer(fresh.id).archived, false);
  assert.equal(s.customer(fresh.id), null);
  // Ramesh Sharma: 150 credit, 150 paid -> balance 0 but has history
  const r = s.deleteCustomer('c2');
  assert.equal(r.archived, true);
  assert.ok(!s.customers().some((c) => c.id === 'c2'));
  assert.equal(s.totals(0).credit > 0, true); // old entries still counted
  const back = s.addCustomer('Ramesh Sharma');
  assert.equal(back.restored, true);
  assert.equal(back.customer.id, 'c2');
});

test('customers: merge moves entries and balances', () => {
  const s = createStore(memory());
  s.add({ book: 'dukaan', intent: 'credit_given', person: { id: null, name: 'Rames', isNew: true }, amount: 100 });
  const wrong = s.customers().find((c) => c.name === 'Rames');
  const r = s.mergeCustomers(wrong.id, 'c1');
  assert.equal(r.moved, 1);
  assert.equal(s.balance('c1'), 500);
  assert.equal(s.customer(wrong.id), null);
});

test('undo keeps a customer that was edited by hand', () => {
  const s = createStore(memory());
  s.add({ book: 'dukaan', intent: 'credit_given', person: { id: null, name: 'Kamal', isNew: true }, amount: 50 });
  const k = s.customers().find((c) => c.name === 'Kamal');
  s.updateCustomer(k.id, { phone: '9876543210' });
  s.undo();
  assert.ok(s.customer(k.id));
});

test('galla milan: count vs expected, same-day recount replaces', () => {
  const s = createStore(memory());
  const expected = s.galla();
  const a = s.addCashCheck(expected - 250);
  assert.equal(a.diff, -250);
  const b = s.addCashCheck(expected);
  assert.equal(b.diff, 0);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  assert.equal(s.cashChecks(today.getTime()).list.length, 1);
  assert.ok(s.cashChecks(0).shortTotal >= 420); // seeded shortfalls from earlier days
});

test('morning briefing numbers', () => {
  const s = createStore(memory());
  const b = s.briefing();
  assert.ok(b.yesterday.sale > 0);
  assert.deepEqual(b.collect.map((c) => c.name), ['Ramesh Patil', 'Imran']); // dues older than a week
  assert.equal(b.lastCheck.diff, -300);
});

test('clearAll empties everything', () => {
  const s = createStore(memory());
  s.clearAll();
  assert.equal(s.customers().length, 0);
  assert.equal(s.state.entries.length, 0);
  assert.equal(s.galla(), 0);
  assert.equal(s.state.shopName, 'Meri Dukaan');
});
