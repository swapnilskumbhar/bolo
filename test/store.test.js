import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, createShops, shopKey } from '../public/js/store.js';

const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k), _m: m }; };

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
  assert.equal(s.state.shopName, 'Sharma Kirana'); // the shop keeps its name; only the khata is emptied
});

test('edit an old entry: amount, person, type; balances follow', () => {
  const s = createStore(memory());
  const e = s.add({ book: 'dukaan', intent: 'credit_given', person: { id: 'c3', name: 'Sunita' }, amount: 300, items: [{ name: 'Cheeni', amount: 300 }] });
  assert.equal(s.balance('c3'), 550);
  const r = s.updateEntry(e.id, { amount: 350 });
  assert.equal(r.entry.amount, 350);
  assert.equal(r.entry.items[0].amount, 350);
  assert.equal(s.balance('c3'), 600);
  s.updateEntry(e.id, { personId: 'c4' });
  assert.equal(s.balance('c3'), 250);
  assert.equal(s.balance('c4'), 650);
  assert.equal(s.updateEntry(e.id, { amount: -5 }).error, 'amount');
  assert.equal(s.updateEntry(e.id, { personId: null }).error, 'person'); // udhaar needs a name
  const sale = s.add({ book: 'dukaan', intent: 'sale', amount: 400, mode: 'split', splits: [{ mode: 'cash', amount: 300 }, { mode: 'upi', amount: 100 }] });
  const g = s.galla();
  s.updateEntry(sale.id, { amount: 500 }); // split no longer adds up: becomes one cash amount
  assert.equal(s.entry(sale.id).splits, null);
  assert.equal(s.galla(), g + 200);
  s.updateEntry(sale.id, { mode: 'upi' });
  assert.equal(s.galla(), g - 300);
});

test('delete any entry, then bring it back', () => {
  const s = createStore(memory());
  const e = s.add({ book: 'dukaan', intent: 'credit_given', person: { id: null, name: 'Raju' }, amount: 80 });
  const raju = s.findByName('Raju');
  assert.ok(raju);
  s.deleteEntry(e.id);
  assert.equal(s.entry(e.id), null);
  assert.equal(s.findByName('Raju'), null); // created only for that entry
  s.restoreEntry(e.id);
  assert.equal(s.balance(raju.id), 80);
  assert.equal(s.customer(raju.id).name, 'Raju');
  const seed = s.findEntries({ personId: 'c1' })[0];
  s.deleteEntry(seed.id); // old (seed) entries can be removed too
  assert.equal(s.balance('c1'), 0);
});

test('cash taken out / put in moves the galla only', () => {
  const s = createStore(memory());
  const g = s.galla();
  const sale = s.totals(...s.periodRange('today')).sale;
  s.add({ book: 'dukaan', intent: 'cash_out', amount: 500, mode: 'cash' });
  s.add({ book: 'dukaan', intent: 'cash_in', amount: 200, mode: 'cash' });
  assert.equal(s.galla(), g - 300);
  assert.equal(s.totals(...s.periodRange('today')).sale, sale);
  assert.equal(s.setOpeningCash(2000).openingCash, 2000);
  assert.equal(s.galla(), g - 300 + 1000);
});

test('backup: export, import into a fresh phone, bad files change nothing', () => {
  const a = createStore(memory());
  a.add({ book: 'dukaan', intent: 'credit_given', person: { id: 'c3', name: 'Sunita' }, amount: 120 });
  const file = JSON.parse(JSON.stringify(a.exportData()));
  const b = createStore(memory());
  b.clearAll();
  assert.equal(b.importData({ hello: 1 }).error, 'format');
  assert.equal(b.importData({ app: 'bolo', state: { version: 1, customers: [], entries: [{ id: 'x', ts: 1, amount: 'lots', intent: 'sale' }] } }).error, 'format');
  assert.equal(b.state.entries.length, 0);
  const r = b.importData(file);
  assert.ok(r.ok);
  assert.equal(b.balance('c3'), a.balance('c3'));
  assert.equal(b.state.entries.length, a.state.entries.length);
  const csv = a.entriesCSV();
  assert.match(csv.split('\r\n')[0], /^Date,Time,Book,Type,Name,Amount/);
  assert.ok(csv.includes('Sunita'));
  a.add({ book: 'dukaan', intent: 'sale', amount: 10, text: '=HYPERLINK("x")' });
  assert.ok(a.entriesCSV().includes(`"'=HYPERLINK(""x"")"`)); // not run as a formula
});

test('shops: old data becomes the first shop, then add, rename, switch, delete', () => {
  const mem = memory();
  const old = createStore(mem); // a phone that used Bolo before shops existed
  old.add({ book: 'dukaan', intent: 'sale', amount: 77 });
  const shops = createShops(mem);
  assert.deepEqual(shops.list().map((s) => [s.id, s.name, s.active]), [['main', 'Sharma Kirana', true]]);
  assert.equal(shops.keyOf('main'), 'bolo.v1'); // same key: old entries are still there
  assert.ok(createStore(mem, shopKey('main')).state.entries.some((e) => e.amount === 77));

  const a = shops.add('  Gupta   General Store ');
  assert.equal(a.shop.name, 'Gupta General Store');
  assert.equal(shops.add('gupta general store').error, 'exists');
  assert.equal(shops.add('   ').error, 'empty');
  const g = createStore(mem, shops.keyOf(a.shop.id));
  assert.equal(g.state.shopName, 'Gupta General Store');
  assert.equal(g.state.entries.length, 0); // a new shop starts empty, no demo data
  g.add({ book: 'dukaan', intent: 'sale', amount: 31337 });
  assert.equal(shops.stats(a.shop.id).entries, 1);
  assert.ok(!createStore(mem, shopKey('main')).state.entries.some((e) => e.amount === 31337)); // books stay apart

  assert.equal(shops.rename(a.shop.id, 'Sharma Kirana').error, 'exists');
  assert.equal(shops.rename(a.shop.id, 'Gupta Stores').shop.name, 'Gupta Stores');
  assert.equal(createStore(mem, shopKey(a.shop.id)).state.shopName, 'Gupta Stores');

  shops.switchTo(a.shop.id);
  assert.equal(createShops(mem).active(), a.shop.id); // remembered after a reload
  assert.equal(shops.switchTo('nope').error, 'missing');

  const r = shops.remove(a.shop.id);
  assert.equal(r.active, 'main'); // deleting the open shop opens another
  assert.equal(mem.getItem(shopKey(a.shop.id)), null);
  assert.equal(shops.remove('main').error, 'last');
  assert.equal(shops.list().length, 1);
});

test('an undone entry can be brought back ("hatai hui entry wapas lao")', () => {
  const s = createStore(null);
  const e = s.add({ book: 'dukaan', intent: 'credit_given', person: { name: 'Farhan' }, amount: 300 });
  s.undo();
  assert.equal(s.customers().some((c) => c.name === 'Farhan'), false);
  s.restoreEntry(s.state.trash[0].id);
  assert.equal(s.balance(e.personId), 300);
  assert.equal(s.customer(e.personId).name, 'Farhan');
});
