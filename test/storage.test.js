// The Android app's storage: in memory, written through to SQLite (public/js/storage.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { memoryBacked } from '../public/js/storage.js';
import { createStore, createShops } from '../public/js/store.js';

function fakeDb({ fail = false } = {}) {
  const rows = new Map();
  const calls = [];
  return {
    rows, calls,
    set: async ({ key, value }) => { calls.push(['set', key]); if (fail) throw new Error('disk full'); rows.set(key, value); },
    remove: async ({ key }) => { calls.push(['remove', key]); if (fail) throw new Error('disk full'); rows.delete(key); },
  };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

test('reads come from memory, writes go to the database in order', async () => {
  const db = fakeDb();
  const s = memoryBacked(db, { a: '1' });
  assert.equal(s.getItem('a'), '1');
  assert.equal(s.getItem('missing'), null);
  s.setItem('b', 2);
  s.setItem('b', 3);
  s.removeItem('a');
  assert.equal(s.getItem('b'), '3'); // as a string, like localStorage
  assert.equal(s.getItem('a'), null);
  await tick();
  assert.deepEqual(db.calls, [['set', 'b'], ['set', 'b'], ['remove', 'a']]);
  assert.deepEqual([...db.rows], [['b', '3']]);
  assert.equal(s.length, 1);
  assert.equal(s.key(0), 'b');
});

test('a failed write is kept in the fallback and reported', async () => {
  const fallback = new Map();
  const ls = { setItem: (k, v) => fallback.set(k, v), removeItem: (k) => fallback.delete(k) };
  const errors = [];
  const s = memoryBacked(fakeDb({ fail: true }), {}, { fallback: ls, onError: (e) => errors.push(e.message) });
  s.setItem('bolo.v1', '{"x":1}');
  await tick();
  assert.equal(fallback.get('bolo.v1'), '{"x":1}');
  assert.deepEqual(errors, ['disk full']);
  assert.equal(s.getItem('bolo.v1'), '{"x":1}'); // the app carries on with it
});

test('the ledger works unchanged on top of it, and survives a restart', async () => {
  const db = fakeDb();
  const s = memoryBacked(db);
  const shops = createShops(s);
  const store = createStore(s, shops.keyOf(shops.active()));
  store.clearAll();
  store.setShopName('Test Dukaan');
  await tick();
  // A "restart": a new memory copy from what the database holds.
  const again = memoryBacked(db, Object.fromEntries(db.rows));
  const store2 = createStore(again, createShops(again).keyOf('main'));
  assert.equal(store2.state.shopName, 'Test Dukaan');
  assert.equal(store2.state.entries.length, 0);
});
