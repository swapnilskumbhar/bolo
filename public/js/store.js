// Bolo ledger: entries are the single source of truth; balances, cash in the
// drawer (galla) and dues are always derived from them, so undo is just "remove last".

import { nameKey } from './parser.js';

const KEY = 'bolo.v1';
const DAY = 86400000;

export const uid = () => Math.random().toString(36).slice(2, 10);
const startOfDay = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const startOfMonth = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); d.setDate(1); return d.getTime(); };
const prevMonthStart = (t) => { const d = new Date(startOfMonth(t)); d.setMonth(d.getMonth() - 1); return d.getTime(); };

const cleanName = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 40).replace(/\b[a-z]/g, (m) => m.toUpperCase());
const nameKeyOf = (s) => cleanName(s).toLowerCase().split(' ').filter(Boolean).map(nameKey).join(' ');

/**
 * Indian mobile number as 10 digits. '' when empty, null when it is not a valid number.
 * Accepts +91 / 91 / 0 prefixes, spaces and dashes.
 */
export function normalizePhone(p) {
  let d = String(p ?? '').replace(/\D/g, '');
  if (!d) return '';
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  else if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? d : null;
}

/** Split an entry into its cash / UPI parts. */
export const partsOf = (e) => (e.splits?.length ? e.splits : [{ mode: e.mode === 'upi' ? 'upi' : 'cash', amount: e.amount }]);

export function seedState(now = Date.now()) {
  const monthStart = startOfMonth(now);
  const at = (daysAgo, hour = 11) => {
    const t = startOfDay(now - daysAgo * DAY) + hour * 3600000;
    return Math.min(t, now - 60000);
  };
  const thisMonth = (daysAgo, hour) => Math.max(at(daysAgo, hour), monthStart + hour * 3600000);
  const customers = [
    { id: 'c1', name: 'Ramesh Patil', phone: '' },
    { id: 'c2', name: 'Ramesh Sharma', phone: '' },
    { id: 'c3', name: 'Sunita', phone: '' },
    { id: 'c4', name: 'Imran', phone: '' },
  ];
  const E = (o) => ({ id: uid(), mode: 'cash', items: [], ...o, seed: true });
  const entries = [
    E({ ts: at(20), book: 'dukaan', intent: 'credit_given', personId: 'c1', amount: 400, text: 'Purana khata' }),
    E({ ts: at(18), book: 'dukaan', intent: 'credit_given', personId: 'c4', amount: 300, text: 'Purana khata' }),
    E({ ts: at(10), book: 'dukaan', intent: 'credit_given', personId: 'c2', amount: 150, text: 'Purana khata' }),
    E({ ts: at(5), book: 'dukaan', intent: 'credit_given', personId: 'c3', amount: 250, text: 'Purana khata' }),
    E({ ts: at(3), book: 'dukaan', intent: 'payment_received', personId: 'c2', amount: 150, mode: 'upi', text: 'Ramesh Sharma ne 150 diye' }),
  ];
  // Two weeks of shop sales so "usual amount" checks and reports have history.
  const sales = [2900, 3600, 2500, 3400, 4000, 3100, 2700, 3200, 4100, 2800, 3900, 4600, 3500, 3000];
  sales.forEach((amt, i) => {
    const d = sales.length - i;
    entries.push(E({ ts: at(d, 20), book: 'dukaan', intent: 'sale', amount: amt, mode: 'split',
      splits: [{ mode: 'cash', amount: Math.round(amt * 0.6) }, { mode: 'upi', amount: amt - Math.round(amt * 0.6) }], text: `Din ki bikri ${amt}` }));
  });
  entries.push(E({ ts: at(4, 7), book: 'dukaan', intent: 'purchase', amount: 2400, category: 'Stock',
    items: [{ name: 'Mandi maal', amount: 2400 }], text: 'Mandi se maal 2400' }));
  // Personal spends: last month vs this month (food delivery up a lot).
  const pm = prevMonthStart(now);
  const lastMonth = (day, hour) => pm + (day - 1) * DAY + hour * 3600000;
  [['Food', 'Momos', 300, 3], ['Food', 'Chai samosa', 450, 9], ['Food delivery', 'Zomato', 700, 12], ['Food delivery', 'Swiggy', 600, 20],
    ['Travel', 'Auto', 400, 6], ['Travel', 'Petrol', 1200, 15], ['Bills', 'Recharge', 299, 2]].forEach(([category, name, amount, day]) => {
    entries.push(E({ ts: lastMonth(day, 13), book: 'ghar', intent: 'expense', amount, category, items: [{ name, amount, category }], text: `${name} ${amount}` }));
  });
  [['Food delivery', 'Zomato', 1100, 4], ['Food delivery', 'Swiggy', 750, 2], ['Food', 'Chai', 120, 1], ['Travel', 'Petrol', 1500, 3]]
    .forEach(([category, name, amount, d]) => {
      entries.push(E({ ts: thisMonth(d, 13), book: 'ghar', intent: 'expense', amount, category, items: [{ name, amount, category }], text: `${name} ${amount}` }));
    });
  entries.sort((a, b) => a.ts - b.ts);
  // Past end-of-day cash counts (galla milan): the drawer came up short twice this week.
  const cashChecks = [
    { ts: at(3, 21), expected: 2920, counted: 2800, diff: -120 },
    { ts: at(2, 21), expected: 3340, counted: 3340, diff: 0 },
    { ts: at(1, 21), expected: 2800, counted: 2500, diff: -300 },
  ];
  return { version: 1, shopName: 'Sharma Kirana', openingCash: 1000, customers, entries, cashChecks, createdAt: now };
}

const INTENTS = ['sale', 'purchase', 'credit_given', 'payment_received', 'expense', 'income', 'cash_out', 'cash_in'];

/* ------------------------------ shops (several khatas on one phone) ------------------------------ */

const SHOPS_KEY = 'bolo.shops';
const MAX_SHOPS = 20;
export const shopKey = (id) => (id === 'main' ? KEY : `${KEY}.shop.${id}`);
const emptyBook = (name, now = Date.now()) => ({ version: 1, shopName: name, openingCash: 0,
  customers: [], entries: [], cashChecks: [], trash: [], createdAt: now });
const cleanShopName = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 40);

/**
 * The list of shops on this phone. Each shop has its own khata under its own storage key; the
 * first one ('main') keeps the old key, so a phone that used Bolo before keeps its data.
 * Errors come back as { error: 'empty' | 'exists' | 'last' | 'missing' | 'full' }.
 */
export function createShops(storage = globalThis.localStorage) {
  const read = (k) => { try { return JSON.parse(storage?.getItem(k) || 'null'); } catch { return null; } };
  const write = (k, v) => { try { storage?.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
  let idx = read(SHOPS_KEY);
  if (!idx || !Array.isArray(idx.list) || !idx.list.length) {
    const old = read(KEY);
    idx = { active: 'main', list: [{ id: 'main', name: cleanShopName(old?.shopName) || 'Sharma Kirana', createdAt: old?.createdAt || Date.now() }] };
    write(SHOPS_KEY, idx);
  }
  if (!idx.list.some((s) => s.id === idx.active)) idx.active = idx.list[0].id;
  const save = () => write(SHOPS_KEY, idx);
  const same = (a, b) => a.toLowerCase() === b.toLowerCase();
  const setBookName = (id, name) => { const st = read(shopKey(id)); if (st) { st.shopName = name; write(shopKey(id), st); } };

  return {
    list() { return idx.list.map((s) => ({ ...s, active: s.id === idx.active })); },
    active() { return idx.active; },
    activeShop() { return idx.list.find((s) => s.id === idx.active); },
    keyOf: shopKey,
    /** Counts for the list: customers and entries in that shop's khata. */
    stats(id) {
      const st = read(shopKey(id));
      return { customers: st?.customers?.filter((c) => !c.archived).length || 0, entries: st?.entries?.length || 0 };
    },
    add(name, now = Date.now()) {
      const n = cleanShopName(name);
      if (!n) return { error: 'empty' };
      if (idx.list.some((s) => same(s.name, n))) return { error: 'exists' };
      if (idx.list.length >= MAX_SHOPS) return { error: 'full' };
      let id;
      do { id = uid(); } while (idx.list.some((s) => s.id === id));
      if (!write(shopKey(id), emptyBook(n, now))) return { error: 'full' };
      const shop = { id, name: n, createdAt: now };
      idx.list.push(shop);
      save();
      return { shop };
    },
    rename(id, name) {
      const n = cleanShopName(name);
      const s = idx.list.find((x) => x.id === id);
      if (!s) return { error: 'missing' };
      if (!n) return { error: 'empty' };
      if (idx.list.some((x) => x.id !== id && same(x.name, n))) return { error: 'exists' };
      s.name = n;
      save();
      setBookName(id, n);
      return { shop: { ...s } };
    },
    /** Delete a shop and its khata. The last shop can't be deleted. */
    remove(id) {
      if (!idx.list.some((x) => x.id === id)) return { error: 'missing' };
      if (idx.list.length === 1) return { error: 'last' };
      idx.list = idx.list.filter((x) => x.id !== id);
      if (idx.active === id) idx.active = idx.list[0].id;
      save();
      try { storage?.removeItem(shopKey(id)); } catch { /* ignore */ }
      return { ok: true, active: idx.active };
    },
    switchTo(id) {
      if (!idx.list.some((x) => x.id === id)) return { error: 'missing' };
      idx.active = id;
      save();
      return { ok: true };
    },
  };
}

export function createStore(storage = globalThis.localStorage, key = KEY) {
  let state;
  try { state = JSON.parse(storage?.getItem(key) || 'null'); } catch { state = null; }
  if (!state || state.version !== 1) state = seedState();
  state.cashChecks ||= [];
  state.trash ||= [];
  const listeners = new Set();
  // A customer created only for a removed entry goes too (the same rule as undo).
  const dropOrphan = (e) => {
    if (e.personId && !state.entries.some((x) => x.personId === e.personId)) {
      state.customers = state.customers.filter((c) => !(c.id === e.personId && c.fromEntry === e.id));
    }
  };
  const save = () => { try { storage?.setItem(key, JSON.stringify(state)); } catch { /* storage full or blocked */ } listeners.forEach((f) => f(state)); };

  /** Deleted and undone entries wait in a small bin, so "wapas lao" can bring them back. */
  const toTrash = (e) => { state.trash = [{ ...e, personName: api.customer(e.personId)?.name, deletedAt: Date.now() }, ...(state.trash || [])].slice(0, 30); };
  const api = {
    get state() { return state; },
    onChange(f) { listeners.add(f); return () => listeners.delete(f); },
    /** Demo data again. A named shop keeps its own name. */
    reset() { const name = key === KEY ? null : state.shopName; state = seedState(); if (name) state.shopName = name; save(); },
    setShopName(name) { const n = cleanShopName(name); if (n) { state.shopName = n; save(); } },
    /** Start with an empty book: no customers, entries or cash counts. */
    clearAll() {
      state = emptyBook(cleanShopName(state.shopName) || 'Meri Dukaan');
      save();
    },
    customer(id) { return state.customers.find((c) => c.id === id) || null; },

    /** Customers shown in lists and matched by voice (archived ones are hidden). */
    customers() { return state.customers.filter((c) => !c.archived); },

    /** Same person by name? Compares sound-alike keys, so "Suneeta" = "Sunita". */
    findByName(name, exceptId = null) {
      const k = nameKeyOf(name);
      return k ? state.customers.find((c) => c.id !== exceptId && nameKeyOf(c.name) === k) || null : null;
    },

    /**
     * Add a customer. Returns { customer } or { error: 'empty' | 'phone' | 'exists', customer? }.
     * A name that matches an archived customer brings that customer back.
     */
    addCustomer(name, phone = '', { quiet = false } = {}) {
      const n = cleanName(name);
      if (!n) return { error: 'empty' };
      const ph = normalizePhone(phone);
      if (ph === null) return { error: 'phone' };
      const dup = api.findByName(n);
      if (dup && !dup.archived) return { error: 'exists', customer: dup };
      let c;
      if (dup) {
        delete dup.archived;
        if (ph) dup.phone = ph;
        c = dup;
      } else {
        c = { id: uid(), name: n, phone: ph, createdAt: Date.now() };
        state.customers.push(c);
      }
      if (!quiet) save();
      return { customer: c, restored: !!dup };
    },

    /** Change name and/or phone. Entries point at the id, so they follow the new name. */
    updateCustomer(id, { name, phone } = {}) {
      const c = api.customer(id);
      if (!c) return { error: 'missing' };
      const next = {};
      if (name !== undefined) {
        next.name = cleanName(name);
        if (!next.name) return { error: 'empty' };
        const dup = api.findByName(next.name, id);
        if (dup && !dup.archived) return { error: 'exists', customer: dup };
      }
      if (phone !== undefined) {
        next.phone = normalizePhone(phone);
        if (next.phone === null) return { error: 'phone' };
      }
      Object.assign(c, next);
      delete c.fromEntry; // edited by hand, so undo must not remove it
      save();
      return { customer: c };
    },

    /**
     * Remove a customer. Refused while money is open (dues or advance).
     * Customers with past entries are archived, so old totals stay correct.
     */
    deleteCustomer(id) {
      const c = api.customer(id);
      if (!c) return { error: 'missing' };
      const bal = api.balance(id);
      if (bal !== 0) return { error: 'balance', balance: bal, customer: c };
      const used = state.entries.some((e) => e.personId === id);
      if (used) c.archived = true;
      else state.customers = state.customers.filter((x) => x.id !== id);
      save();
      return { customer: c, archived: used };
    },

    /** How the recognizer writes this customer's name when it can't hear it (learn.js). One phrase means one customer. */
    learnName(id, phrase) {
      const c = api.customer(id), p = String(phrase || '').trim().slice(0, 60);
      if (!c || !p) return { error: 'missing' };
      for (const x of state.customers) if (x.heardAs) x.heardAs = x.heardAs.filter((h) => h !== p);
      c.heardAs = [p, ...(c.heardAs || [])].slice(0, 12);
      save();
      return { customer: c };
    },
    forgetName(id, phrase) {
      const c = api.customer(id);
      if (c?.heardAs) { c.heardAs = c.heardAs.filter((h) => h !== phrase); save(); }
    },

    /** Move every entry of `fromId` to `toId` (e.g. a misheard "Rames" into "Ramesh Patil"). */
    mergeCustomers(fromId, toId) {
      const from = api.customer(fromId), to = api.customer(toId);
      if (!from || !to || fromId === toId) return { error: 'missing' };
      let moved = 0;
      for (const e of state.entries) if (e.personId === fromId) { e.personId = toId; moved++; }
      if (!to.phone && from.phone) to.phone = from.phone;
      if (from.heardAs) to.heardAs = [...new Set([...(to.heardAs || []), ...from.heardAs])].slice(0, 12);
      delete to.archived;
      delete to.fromEntry;
      state.customers = state.customers.filter((x) => x.id !== fromId);
      save();
      return { customer: to, moved };
    },

    /** A customer's entries, newest first. */
    entriesOf(id) { return state.entries.filter((e) => e.personId === id).sort((a, b) => b.ts - a.ts); },

    /** Save a confirmed entry built from the parser output. */
    add(entry) {
      const id = uid();
      let personId = entry.person?.id || null;
      if (entry.person && !personId) {
        const r = api.addCustomer(entry.person.name, '', { quiet: true });
        personId = r.customer?.id || null;
        // Created just for this entry: undo removes it again.
        if (r.customer && !r.error && !r.restored) r.customer.fromEntry = id;
      }
      const e = {
        id, ts: Date.now(), book: entry.book, intent: entry.intent, personId, amount: entry.amount,
        mode: entry.splits?.length ? 'split' : (entry.mode || 'cash'), splits: entry.splits || null,
        items: entry.items || [], category: entry.category || null, text: entry.text || '',
      };
      state.entries.push(e);
      save();
      return e;
    },

    undo() {
      const e = state.entries.filter((x) => !x.seed).pop() || null;
      if (!e) return null;
      state.entries = state.entries.filter((x) => x !== e);
      toTrash(e);
      dropOrphan(e);
      save();
      return e;
    },

    entry(id) { return state.entries.find((e) => e.id === id) || null; },

    /**
     * Entries matching a spoken fix ("Sunita wali 300 ki entry"), newest first.
     * Today's and recent entries come first because that is what people usually correct.
     */
    findEntries({ personId = null, amount = null, book = null } = {}) {
      return state.entries.filter((e) => (!book || e.book === book) && (!personId || e.personId === personId) &&
        (amount == null || e.amount === amount)).sort((a, b) => b.ts - a.ts);
    },

    /** Change an old entry. Only the money fields can change; the time and the spoken text stay. */
    updateEntry(id, patch = {}) {
      const e = api.entry(id);
      if (!e) return { error: 'missing' };
      const next = {};
      if (patch.amount !== undefined) {
        const a = Number(patch.amount);
        if (!(a > 0) || a > 1e9) return { error: 'amount' };
        next.amount = Math.round(a * 100) / 100;
      }
      if (patch.intent !== undefined) {
        if (!INTENTS.includes(patch.intent)) return { error: 'intent' };
        next.intent = patch.intent;
      }
      if (patch.personId !== undefined) {
        if (patch.personId && !api.customer(patch.personId)) return { error: 'missing' };
        next.personId = patch.personId || null;
      }
      const intent = next.intent || e.intent;
      if ((intent === 'credit_given' || intent === 'payment_received') && !(next.personId !== undefined ? next.personId : e.personId)) return { error: 'person' };
      if (patch.mode !== undefined) {
        if (!['cash', 'upi'].includes(patch.mode)) return { error: 'mode' };
        next.mode = patch.mode;
        next.splits = null;
      }
      if (patch.category !== undefined) next.category = patch.category || null;
      if (patch.note !== undefined) {
        const name = String(patch.note || '').trim().slice(0, 60);
        next.items = name ? [{ ...(e.items?.[0] || {}), name, amount: next.amount ?? e.amount }] : [];
      }
      const before = { ...e };
      Object.assign(e, next);
      // One amount, one item: keep the item's amount in step. A split sale keeps its parts in step too.
      if (next.amount !== undefined) {
        if (e.items?.length === 1) e.items[0] = { ...e.items[0], amount: e.amount };
        if (e.splits?.length && next.mode === undefined) {
          const total = e.splits.reduce((a, p) => a + p.amount, 0);
          if (total !== e.amount) { e.splits = null; e.mode = 'cash'; }
        }
      }
      if (intent === 'credit_given') { e.mode = 'cash'; e.splits = null; }
      e.edited = Date.now();
      if (before.personId && before.personId !== e.personId) dropOrphan(before);
      save();
      return { entry: e, before };
    },

    /** Remove one entry. It goes to a small bin, so it can be brought back. */
    deleteEntry(id) {
      const e = api.entry(id);
      if (!e) return { error: 'missing' };
      state.entries = state.entries.filter((x) => x !== e);
      toTrash(e);
      dropOrphan(e);
      save();
      return { entry: e };
    },

    /** Bring a deleted entry back (its customer too, if it went with it). */
    restoreEntry(id) {
      const t = (state.trash || []).find((x) => x.id === id);
      if (!t) return { error: 'missing' };
      const { deletedAt, personName, ...e } = t;
      state.trash = state.trash.filter((x) => x !== t);
      if (e.personId && !api.customer(e.personId)) {
        state.customers.push({ id: e.personId, name: personName || 'Grahak', phone: '' });
      }
      state.entries.push(e);
      state.entries.sort((a, b) => a.ts - b.ts);
      save();
      return { entry: e };
    },

    /** Morning float: cash kept in the drawer when the shop opens. */
    setOpeningCash(n) {
      const a = Number(n);
      if (!(a >= 0) || a > 1e8) return { error: 'amount' };
      state.openingCash = Math.round(a);
      save();
      return { openingCash: state.openingCash };
    },

    /* ---------- backup ---------- */
    /** Everything needed to rebuild this phone's khata on another phone. */
    exportData(now = Date.now()) {
      return { app: 'bolo', format: 1, exportedAt: now, state };
    },

    /** Replace the khata with a backup. Checks the file first, so a wrong file changes nothing. */
    importData(obj) {
      const st = obj?.app === 'bolo' ? obj.state : obj;
      if (!st || st.version !== 1 || !Array.isArray(st.entries) || !Array.isArray(st.customers)) return { error: 'format' };
      const okEntry = (e) => e && typeof e.id === 'string' && Number.isFinite(e.ts) && Number.isFinite(e.amount) && INTENTS.includes(e.intent);
      const okCust = (c) => c && typeof c.id === 'string' && typeof c.name === 'string';
      if (!st.entries.every(okEntry) || !st.customers.every(okCust)) return { error: 'format' };
      state = { ...st, shopName: String(st.shopName || 'Meri Dukaan').slice(0, 40), openingCash: Number(st.openingCash) || 0,
        cashChecks: Array.isArray(st.cashChecks) ? st.cashChecks : [], trash: [] };
      save();
      return { ok: true, entries: state.entries.length, customers: state.customers.filter((c) => !c.archived).length };
    },

    /** Entries as a spreadsheet (opens in Excel / Google Sheets), oldest first. */
    entriesCSV() {
      const cell = (v) => {
        let x = String(v ?? '');
        if (/^[=+\-@]/.test(x)) x = `'${x}`; // keep spreadsheet apps from running it as a formula
        return /[",\n]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x;
      };
      const head = ['Date', 'Time', 'Book', 'Type', 'Name', 'Amount', 'Cash', 'UPI', 'Items', 'Category', 'Said'];
      const rows = [...state.entries].sort((a, b) => a.ts - b.ts).map((e) => {
        const d = new Date(e.ts);
        const parts = partsOf(e);
        const cash = e.intent === 'credit_given' ? '' : parts.filter((p) => p.mode === 'cash').reduce((a, p) => a + p.amount, 0);
        const upi = e.intent === 'credit_given' ? '' : parts.filter((p) => p.mode === 'upi').reduce((a, p) => a + p.amount, 0);
        const pad = (n) => String(n).padStart(2, '0');
        return [`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, `${pad(d.getHours())}:${pad(d.getMinutes())}`, e.book, e.intent,
          api.customer(e.personId)?.name || '', e.amount, cash, upi, (e.items || []).map((i) => i.name).filter(Boolean).join('; '), e.category || '', e.text || ''];
      });
      return [head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
    },

    /** Positive = they owe the shop; negative = advance kept with the shop. */
    balance(personId) {
      return state.entries.reduce((b, e) => (e.personId !== personId ? b
        : e.intent === 'credit_given' ? b + e.amount : e.intent === 'payment_received' ? b - e.amount : b), 0);
    },

    /** Oldest unpaid credit date, paying off oldest credit first (FIFO). */
    dueSince(personId) {
      const credits = [];
      let paid = 0;
      for (const e of state.entries.filter((x) => x.personId === personId).sort((a, b) => a.ts - b.ts)) {
        if (e.intent === 'credit_given') credits.push({ ts: e.ts, left: e.amount });
        if (e.intent === 'payment_received') paid += e.amount;
      }
      for (const c of credits) { const use = Math.min(c.left, paid); c.left -= use; paid -= use; }
      const open = credits.find((c) => c.left > 0);
      return open ? open.ts : null;
    },

    dues(now = Date.now()) {
      return state.customers.map((c) => {
        const since = api.dueSince(c.id);
        return { ...c, balance: api.balance(c.id), since, days: since ? Math.floor((now - since) / DAY) : 0 };
      }).filter((c) => c.balance > 0).sort((a, b) => b.days - a.days || b.balance - a.balance);
    },

    /** Cash that should be in the drawer right now: morning float + today's cash in - cash out. */
    galla(now = Date.now()) {
      let cash = state.openingCash || 0;
      const from = startOfDay(now);
      for (const e of state.entries) {
        if (e.book !== 'dukaan' || e.ts < from) continue;
        for (const p of partsOf(e)) {
          if (p.mode !== 'cash') continue;
          if (e.intent === 'sale' || e.intent === 'payment_received') cash += p.amount;
          if (e.intent === 'purchase' || e.intent === 'expense' || e.intent === 'cash_out') cash -= p.amount;
          if (e.intent === 'cash_in') cash += p.amount;
        }
      }
      return cash;
    },

    /** Totals for a time window. */
    totals(from, to = Infinity, book = 'dukaan') {
      const t = { sale: 0, saleCash: 0, saleUpi: 0, purchase: 0, expense: 0, income: 0, collected: 0, collectedUpi: 0, credit: 0, upiIn: 0, count: 0, byCategory: {} };
      for (const e of state.entries) {
        if (e.ts < from || e.ts >= to || e.book !== book) continue;
        t.count++;
        if (e.intent === 'sale') {
          t.sale += e.amount;
          for (const p of partsOf(e)) { if (p.mode === 'upi') { t.saleUpi += p.amount; t.upiIn += p.amount; } else t.saleCash += p.amount; }
        }
        if (e.intent === 'payment_received') {
          t.collected += e.amount;
          for (const p of partsOf(e)) if (p.mode === 'upi') { t.collectedUpi += p.amount; t.upiIn += p.amount; }
        }
        if (e.intent === 'credit_given') t.credit += e.amount;
        if (e.intent === 'purchase') t.purchase += e.amount;
        if (e.intent === 'income') t.income += e.amount;
        if (e.intent === 'expense') {
          t.expense += e.amount;
          const items = e.items?.length ? e.items : [{ amount: e.amount, category: e.category }];
          for (const it of items) {
            const cat = it.category || e.category || 'Other';
            t.byCategory[cat] = (t.byCategory[cat] || 0) + (it.amount || 0);
          }
        }
      }
      return t;
    },

    periodRange(period, now = Date.now()) {
      const today = startOfDay(now);
      if (period === 'yesterday') return [today - DAY, today];
      if (period === 'week') return [today - 6 * DAY, Infinity];
      if (period === 'month') return [startOfMonth(now), Infinity];
      return [today, Infinity];
    },

    monthCompare(now = Date.now()) {
      const thisM = api.totals(startOfMonth(now), Infinity, 'ghar');
      const lastM = api.totals(prevMonthStart(now), startOfMonth(now), 'ghar');
      return { thisM, lastM };
    },

    /** Typical entry size, to catch "pachaas hazaar" heard instead of "paanch hazaar". */
    usualAmount(book) {
      const xs = state.entries.filter((e) => e.book === book).slice(-30).map((e) => e.amount).sort((a, b) => a - b);
      if (xs.length < 5) return null;
      return xs[Math.floor(xs.length / 2)];
    },

    /**
     * Galla milan: the owner counts the drawer and says the amount. Compares with what
     * the entries say should be there. A second count on the same day replaces the first.
     */
    addCashCheck(counted, now = Date.now()) {
      const expected = api.galla(now);
      const check = { ts: now, expected, counted, diff: Math.round((counted - expected) * 100) / 100 };
      const day = startOfDay(now);
      state.cashChecks = state.cashChecks.filter((c) => startOfDay(c.ts) !== day);
      state.cashChecks.push(check);
      save();
      return check;
    },

    /** Cash counts since `from`, newest first, with the total shortfall. */
    cashChecks(from = 0, to = Infinity) {
      const list = state.cashChecks.filter((c) => c.ts >= from && c.ts < to).sort((a, b) => b.ts - a.ts);
      const short = list.filter((c) => c.diff < 0);
      return { list, shortDays: short.length, shortTotal: -short.reduce((a, c) => a + c.diff, 0) };
    },

    /** Numbers for the spoken morning briefing. */
    briefing(now = Date.now()) {
      const today = startOfDay(now);
      const y = api.totals(today - DAY, today, 'dukaan');
      const week = api.totals(today - 6 * DAY, Infinity, 'dukaan').sale;
      const prevWeek = api.totals(today - 13 * DAY, today - 6 * DAY, 'dukaan').sale;
      const dues = api.dues(now);
      const collect = dues.filter((d) => d.days >= 7).slice(0, 3);
      const lastCheck = state.cashChecks.filter((c) => c.ts < today).sort((a, b) => b.ts - a.ts)[0] || null;
      const weekChecks = api.cashChecks(today - 7 * DAY);
      const { thisM, lastM } = api.monthCompare(now);
      const ghar = { yesterday: api.totals(today - DAY, today, 'ghar').expense, month: thisM.expense, lastMonth: lastM.expense };
      const up = Object.keys(thisM.byCategory).map((c) => ({ c, now: thisM.byCategory[c], last: lastM.byCategory[c] || 0 }))
        .filter((x) => x.last > 0 && x.now > x.last * 1.3).sort((a, b) => b.now / b.last - a.now / a.last)[0] || null;
      return {
        yesterday: { sale: y.sale, cash: y.saleCash, upi: y.saleUpi, collected: y.collected },
        week, prevWeek, weekChange: prevWeek > 0 ? Math.round((week / prevWeek - 1) * 100) : null,
        collect, collectTotal: collect.reduce((a, c) => a + c.balance, 0), duesTotal: dues.reduce((a, c) => a + c.balance, 0),
        lastCheck, weekShort: weekChecks.shortTotal, weekShortDays: weekChecks.shortDays,
        ghar: { ...ghar, up },
      };
    },

    /** The month that contains `now` (any month, for the Record screen's ‹ › buttons). */
    monthReport(now = Date.now()) {
      const from = startOfMonth(now);
      const end = new Date(from); end.setMonth(end.getMonth() + 1);
      const to = end.getTime();
      const t = api.totals(from, to, 'dukaan');
      const days = new Map();
      for (const e of state.entries) {
        if (e.ts < from || e.ts >= to || e.book !== 'dukaan') continue;
        const k = startOfDay(e.ts);
        const d = days.get(k) || { day: k, sale: 0, purchase: 0, expense: 0, collected: 0, credit: 0 };
        if (e.intent === 'sale') d.sale += e.amount;
        if (e.intent === 'purchase') d.purchase += e.amount;
        if (e.intent === 'expense') d.expense += e.amount;
        if (e.intent === 'payment_received') d.collected += e.amount;
        if (e.intent === 'credit_given') d.credit += e.amount;
        days.set(k, d);
      }
      const outstanding = api.dues(now).reduce((a, c) => a + c.balance, 0);
      return { from, to, totals: t, days: [...days.values()].sort((a, b) => a.day - b.day), outstanding, activeDays: days.size, cash: api.cashChecks(from, to) };
    },
  };
  return api;
}
