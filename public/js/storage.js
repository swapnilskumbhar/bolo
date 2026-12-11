// Where Bolo keeps its data.
//  - Website: the browser's localStorage, as before.
//  - Android app: SQLite on the phone (the BoloDb plugin in ../native). The ledger code reads
//    synchronously, so everything is loaded into memory at start-up and each change is written
//    through to SQLite. A phone that used an older version of the app has its localStorage data
//    copied into SQLite the first time.
// Every reader gets the same small interface: getItem / setItem / removeItem.

import { isNative, plugin } from './native.js';

/**
 * A storage object kept in memory and written through to `db` ({ set, remove } returning promises).
 * If a write fails, the value goes to `fallback` (localStorage) so it is not lost, and `onError` is told.
 */
export function memoryBacked(db, items = {}, { fallback = null, onError = () => {} } = {}) {
  const mem = new Map(Object.entries(items).map(([k, v]) => [k, String(v)]));
  const failed = (k, v) => (err) => {
    try { if (v === null) fallback?.removeItem(k); else fallback?.setItem(k, v); } catch { /* full */ }
    onError(err);
  };
  return {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem(k, v) {
      v = String(v);
      mem.set(k, v);
      db.set({ key: k, value: v }).catch(failed(k, v));
    },
    removeItem(k) {
      mem.delete(k);
      db.remove({ key: k }).catch(failed(k, null));
    },
    key: (i) => [...mem.keys()][i] ?? null,
    get length() { return mem.size; },
  };
}

/** The values to copy from localStorage on first start: every key, as Bolo only stores its own. */
function oldData(ls) {
  const out = {};
  try { for (let i = 0; i < ls.length; i++) { const k = ls.key(i); out[k] = ls.getItem(k); } } catch { /* none */ }
  return out;
}

async function open() {
  const ls = globalThis.localStorage;
  if (!isNative()) return ls;
  try {
    const db = plugin('BoloDb');
    let { items } = await db.getAll();
    if (!items || !Object.keys(items).length) {
      items = oldData(ls);
      for (const [key, value] of Object.entries(items)) await db.set({ key, value });
    }
    return memoryBacked(db, items, { fallback: ls, onError: (e) => console.error('Bolo: SQLite write failed', e) });
  } catch (e) {
    console.error('Bolo: SQLite not available, using localStorage', e);
    return ls;
  }
}

export const storage = await open();
