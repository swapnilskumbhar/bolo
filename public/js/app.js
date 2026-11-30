// Bolo app: the voice loop (speak -> read back -> "Sahi hai?" -> haan/nahi),
// follow-up questions, the button fallback, and the khata / record screens.
import { parse, yesNo, readAmount, readMode, matchOption, readDirection, resolvePersonName, formatINR as R } from './parser.js';
import { createStore, partsOf } from './store.js';
import { listenOnce, speak, stopSpeaking, canListen } from './speech.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = createStore();
const pref = (k, d) => { try { return localStorage.getItem(k) || d; } catch { return d; } };
const setPref = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };

const ui = { book: pref('bolo.book', 'dukaan'), lang: pref('bolo.lang', 'hi-IN'), tab: null };
let ai = { available: false, model: null };
let pending = null; // entry waiting for "Sahi hai?"
let ask = null; // follow-up question waiting for an answer
let failures = 0;
let lastViaVoice = false;
let listening = null;
let handsFree = false; // true while the user is talking turn after turn
const STOP_WORDS = /^(bas|bas karo|ruko|ruk jao|band karo|mic band|stop|बस|रुको|बंद करो)[s.!]*$/i;

const ICON = { sale: '💰', purchase: '📦', credit_given: '📒', payment_received: '🤝', expense: '🧾' };
const LABEL = { sale: 'Bikri', purchase: 'Kharida', credit_given: 'Udhaar diya', payment_received: 'Paise mile', expense: 'Kharcha' };
const CAT_WORD = { Food: 'khane', 'Food delivery': 'Zomato Swiggy', Travel: 'aane jaane', Bills: 'bills', Shopping: 'shopping', Groceries: 'ration', Health: 'dawai', Other: 'baaki cheezon' };
const CATS = ['Food', 'Food delivery', 'Travel', 'Groceries', 'Bills', 'Shopping', 'Health', 'Other'];
const EXAMPLES = {
  dukaan: ['Ramesh ko 460 udhaar diya', 'Sunita ne 200 Paytm kiye', 'Imran ke 500 cash aa gaye', 'Aaj 4500 ki bikri, 3000 cash 1500 PhonePe',
    'Tamatar 3 crate 1200', 'Galle mein kitna cash hona chahiye?', 'Kiska 15 din se zyada baaki hai?', 'Last wala hata do',
    'Naya grahak Raju, number 98765 43210', 'Imran ka number 91234 56780 hai', 'Sunita ka hisaab dikhao',
    'Galle mein 3150 hain', 'Aaj ka haal batao'],
  ghar: ['Aaj ka haal batao','Aaj 500 ke momos khaye, Zomato pe 2k gaye aur auto ke 80', 'Petrol dedh hazaar', 'Is mahine khane pe kitna gaya?',
    'Is mahine Zomato pe kitna gaya?', 'Last wala hata do'],
};

const ctx = () => ({ mode: ui.book, customers: store.customers() });
const isMoney = (i) => ['sale', 'purchase', 'credit_given', 'payment_received', 'expense'].includes(i);

/* ------------------------------ speaking ------------------------------ */
async function say(text, { listen = false } = {}) {
  $('#hint').textContent = text;
  await speak(text, ui.lang);
  // Hands-free: after a spoken turn the mic reopens by itself (one silent turn closes it).
  if ((listen || handsFree) && lastViaVoice && canListen() && navigator.onLine && !listening && !padState && !cust) startListening({ auto: true });
}

function showLive(text) { $('#live').textContent = text ? `“${text}”` : ''; }

/* ------------------------------ input ------------------------------ */
async function handleText(raw, viaVoice, alts = []) {
  let text = String(raw || '').trim();
  if (!text) return;
  lastViaVoice = viaVoice;
  if (viaVoice && STOP_WORDS.test(text)) { handsFree = false; showLive(text); return say('Theek hai, mic band. Zarurat ho toh dabaiye.'); }
  if (viaVoice) handsFree = true;
  // A yes/no reply: if Chrome's first guess isn't one, another guess may be ("haan" heard as "han ji").
  if ((pending || ask) && !yesNo(text).answer) text = alts.find((a) => yesNo(a).answer) || text;
  showLive(text);
  if (pending) return handleConfirmReply(text);
  if (ask) return handleAnswer(text);
  return handleCommand(text, alts);
}

async function handleCommand(text, alts = []) {
  let r = parse(text, ctx());
  // Chrome gives several readings of what it heard; keep the one the parser understands best.
  // A reading that names a known customer beats one that invents a new name ("Imran" vs "in Ram").
  const score = (x) => x.confidence + (x.person?.id ? 0.15 : 0) + (x.candidates?.length ? 0.1 : 0) - (x.person?.isNew ? 0.05 : 0) + (x.intent === 'unclear' ? -0.3 : 0);
  for (const a of alts) {
    if (a === text) continue;
    const r2 = parse(a, ctx());
    if (score(r2) > score(r) + 0.04) { r = r2; showLive(a); }
  }
  // Spoken input is messier than typed, so it goes to the AI sooner.
  if (r.confidence < (lastViaVoice ? 0.85 : 0.7) && ai.available) {
    setBusy(true);
    const a = await aiParse(text);
    setBusy(false);
    if (a && (a.confidence ?? 0) > r.confidence) r = a;
  }
  route(r);
}

function needQuestion(e) {
  if (e.candidates?.length) {
    const first = e.candidates[0].name.split(' ')[0];
    const rest = e.candidates.map((c) => c.name.split(' ').slice(1).join(' ') || c.name);
    return { type: 'choose_person', text: `Kaunse ${first}? ${rest.join(' ya ')}?`, options: e.candidates.map((c) => c.name) };
  }
  if (!isMoney(e.intent)) {
    if (e.person && e.amount != null) return { type: 'direction', text: 'Aapne diye ya aapko mile?', options: ['Udhaar diya', 'Paise mile'] };
    return null;
  }
  if ((e.intent === 'credit_given' || e.intent === 'payment_received') && !e.person) {
    return { type: 'person', text: e.intent === 'credit_given' ? 'Kisko udhaar diya? Naam boliye.' : 'Kisse paise mile? Naam boliye.' };
  }
  if (e.amount == null) return { type: 'amount', text: 'Kitne rupaye?' };
  return null;
}

function route(r) {
  if (r.intent === 'undo') return doUndo();
  if (r.intent === 'query') return r.candidates?.length ? askQuestion(r, needQuestion(r)) : answerQuery(r);
  if (r.intent === 'remind') return r.candidates?.length ? askQuestion(r, needQuestion(r)) : doRemind(r);
  if (r.intent === 'cash_count') return doCashCount(r);
  if (r.intent === 'customer') return r.candidates?.length ? askQuestion(r, needQuestion(r)) : doCustomer(r);
  const q = needQuestion(r);
  if (q) return askQuestion(r, q);
  if (!isMoney(r.intent)) return notUnderstood();
  return confirmEntry(r);
}

function notUnderstood() {
  failures++;
  renderCard(null);
  if (failures >= 2) {
    openPad();
    return say('Samajh nahi aaya. Button se likh dijiye, ya phir se boliye.');
  }
  return say(ui.book === 'ghar' ? 'Samajh nahi aaya. Aise boliye: momos pe 200 kharch kiye.' : 'Samajh nahi aaya. Aise boliye: Ramesh ko 500 udhaar diya.');
}

/* ------------------------------ follow-up questions ------------------------------ */
function askQuestion(entry, q) {
  ask = { entry, q, tries: 0 };
  pending = null;
  renderAsk();
  say(q.text, { listen: true });
}

function applyAnswer(i, text) {
  const { entry, q } = ask;
  if (q.type === 'choose_person') {
    const idx = i ?? matchOption(text, q.options);
    if (idx < 0) return false;
    entry.person = entry.candidates[idx];
    entry.candidates = null;
  } else if (q.type === 'direction') {
    let dir = i != null ? (i === 0 ? 'credit_given' : 'payment_received') : readDirection(text);
    if (!dir) { const k = matchOption(text, q.options); if (k >= 0) dir = k === 0 ? 'credit_given' : 'payment_received'; }
    if (!dir) return false;
    entry.intent = dir;
  } else if (q.type === 'amount') {
    const a = i ?? readAmount(text);
    if (a == null || !(a > 0)) return false;
    entry.amount = a;
    if (entry.items?.length === 1) entry.items[0].amount = a;
  } else if (q.type === 'person') {
    const p = resolvePersonName(text, store.customers());
    if (!p) return false;
    if (p.ambiguous) entry.candidates = p.candidates; else entry.person = p;
  } else if (q.type === 'category') {
    entry.category = q.options[i];
  }
  return true;
}

function handleAnswer(text, optionIndex = null) {
  if (optionIndex == null && yesNo(text).answer === 'no' && ask.q.type !== 'direction') { cancelAll('Theek hai, chhod diya.'); return; }
  const ok = applyAnswer(optionIndex, text);
  if (!ok) {
    ask.tries++;
    if (ask.tries >= 2) { failures++; renderAsk(); return say('Button dabakar chuniye.'); }
    return say(`Samjha nahi. ${ask.q.text}`, { listen: true });
  }
  const entry = ask.entry;
  ask = null;
  route(entry);
}

function cancelAll(msg) {
  pending = null; ask = null;
  renderCard(null);
  if (msg) say(msg);
}

/* ------------------------------ confirm ------------------------------ */
function balanceOf(person) { return person?.id ? store.balance(person.id) : 0; }

function modeWords(e) {
  if (e.splits?.length) return e.splits.map((s) => `${R(s.amount)} ${s.mode === 'upi' ? 'UPI' : 'cash'}`).join(' aur ');
  return e.mode === 'upi' ? 'UPI se' : 'cash';
}

function itemWords(e) {
  return (e.items || []).filter((i) => i.name).map((i) => [i.name, i.qty ? `${R(i.qty)} ${i.unit || ''}`.trim() : ''].filter(Boolean).join(' ')).join(', ');
}

function readback(e) {
  const amt = R(e.amount);
  const who = e.person?.name;
  let s;
  if (e.intent === 'credit_given') {
    s = `${who} ko ${amt} rupaye udhaar${itemWords(e) ? `, ${itemWords(e)}` : ''}. Kul baaki ${R(balanceOf(e.person) + e.amount)} ho jayega.`;
  } else if (e.intent === 'payment_received') {
    const before = balanceOf(e.person);
    const after = before - e.amount;
    s = `${who} se ${amt} rupaye mile, ${modeWords(e)}.`;
    if (before > 0 && after < 0) s += ` ${R(before)} baaki tha, ${R(-after)} advance mein rakhunga.`;
    else if (after > 0) s += ` Ab ${R(after)} baaki rahega.`;
    else if (before > 0 && after === 0) s += ' Poora hisaab saaf.';
  } else if (e.intent === 'sale') {
    s = `Bikri ${amt} rupaye, ${modeWords(e)}.`;
  } else if (e.intent === 'purchase') {
    s = `Kharida${itemWords(e) ? `: ${itemWords(e)},` : ''} ${amt} rupaye, ${modeWords(e)}.`;
  } else {
    s = e.items?.length > 1
      ? `Kharcha: ${e.items.map((i) => `${i.name || 'Other'} ${R(i.amount)}`).join(', ')}. Kul ${amt} rupaye.`
      : `${e.items?.[0]?.name || CAT_WORD[e.category] || 'Kharcha'} pe ${amt} rupaye kharcha.`;
  }
  if (e.bigCheck) s += ` Dhyan dijiye, ${amt} rupaye. ${R(e.bigCheck.alt)} toh nahi?`;
  return `${s} Sahi hai?`;
}

function confirmEntry(e) {
  e.book = ui.book;
  if (!e.splits?.length && !['cash', 'upi'].includes(e.mode) && e.intent !== 'credit_given') { e.mode = 'cash'; e.modeDefaulted = true; }
  if (e.intent === 'credit_given') e.mode = null;
  const usual = store.usualAmount(ui.book);
  e.bigCheck = usual && e.amount >= 10 * usual && e.amount >= 5000 && !e.bigOk ? { alt: Math.round(e.amount / 10) } : null;
  pending = e;
  ask = null;
  renderConfirm();
  say(readback(e), { listen: true });
}

function applyFix(e, text) {
  let changed = false;
  const a = readAmount(text);
  if (a != null && a > 0) {
    e.amount = a; e.splits = null; e.bigOk = true;
    if (e.items?.length === 1) e.items[0].amount = a;
    changed = true;
  }
  const m = readMode(text);
  if (m) { e.mode = m; e.splits = null; changed = true; }
  const r = parse(text, ctx());
  if (r.person) { e.person = r.person; changed = true; }
  if (r.candidates) { e.candidates = r.candidates; changed = true; }
  const dir = /udh|उधार/i.test(text) ? 'credit_given' : null;
  if (dir && e.intent !== dir && e.person) { e.intent = dir; changed = true; }
  return changed;
}

function handleConfirmReply(text) {
  const yn = yesNo(text);
  if (yn.answer === 'yes') return commit();
  if (pending.kind === 'customer') {
    if (yn.answer === 'no') return cancelAll('Theek hai, kuch nahi badla.');
    pending = null;
    return handleCommand(text);
  }
  if (yn.answer === 'no') {
    if (yn.rest && applyFix(pending, yn.rest)) return route(pending);
    cancelAll('Theek hai, nahi likha. Phir se boliye.');
    return;
  }
  if (applyFix(pending, text)) return route(pending);
  pending = null;
  return handleCommand(text);
}

function commit() {
  if (!pending) return;
  if (pending.kind === 'customer') return commitCustomer();
  const e = store.add(pending);
  pending = null;
  failures = 0;
  renderAll();
  toast(`✓ Likh diya: ${describe(e)}`, true);
  if (e.personId && (e.intent === 'credit_given' || e.intent === 'payment_received')) {
    showInfo('✓', `Likh diya: ${describe(e)}`, parchiButton(e));
    say(`${afterSave(e)} Parchi bhejne ka button neeche hai.`);
    return;
  }
  renderCard(null);
  say(afterSave(e));
}

function afterSave(e) {
  const p = e.personId ? store.customer(e.personId) : null;
  if (e.intent === 'credit_given') return `Likh diya. ${p.name} ka kul baaki ${R(store.balance(p.id))}.`;
  if (e.intent === 'payment_received') {
    const b = store.balance(p.id);
    return b > 0 ? `Jama. ${p.name} ka ${R(b)} baaki.` : b < 0 ? `Jama. ${p.name} ka ${R(-b)} advance.` : `Jama. ${p.name} ka hisaab saaf.`;
  }
  const [from] = store.periodRange('today');
  const t = store.totals(from, Infinity, e.book);
  if (e.intent === 'sale') return `Likh diya. Aaj ki bikri ${R(t.sale)}.`;
  if (e.book === 'ghar') return `Likh diya. Aaj ka kharcha ${R(t.expense)}.`;
  return 'Likh diya.';
}

function describe(e) {
  const p = e.personId ? store.customer(e.personId)?.name : null;
  const what = e.items?.filter((i) => i.name).map((i) => i.name).join(', ');
  const parts = [LABEL[e.intent] || e.intent, p, what, `₹${R(e.amount)}`].filter(Boolean);
  return parts.join(' · ');
}

/* ------------------------------ customers by voice ------------------------------ */
const fmtPhone = (p) => (p ? `${p.slice(0, 5)} ${p.slice(5)}` : '');
const sayDigits = (p) => p.split('').join(' ');
const balanceText = (b) => (b > 0 ? `₹${R(b)} baaki` : b < 0 ? `₹${R(-b)} advance` : 'hisaab saaf');
const CUST_ERR = {
  empty: () => 'Naam likhiye.',
  phone: () => 'Mobile number 10 digit ka hona chahiye (6, 7, 8 ya 9 se shuru).',
  exists: (r) => `${r.customer.name} naam ka grahak pehle se hai.`,
  missing: () => 'Yeh grahak nahi mila.',
  balance: (r) => (r.balance > 0 ? `${r.customer.name} ka ₹${R(r.balance)} baaki hai. Pehle hisaab saaf kijiye, phir hatayenge.`
    : `${r.customer.name} ka ₹${R(-r.balance)} advance jama hai. Pehle lauta dijiye, phir hatayenge.`),
};
const custError = (r) => (CUST_ERR[r.error] || CUST_ERR.missing)(r);

function doCustomer(r) {
  failures = 0;
  let { op } = r.customer;
  const p = r.person;
  if (op === 'show') {
    if (!p?.id) { showInfo('🔍', `${p?.name || 'Is naam'} ka khata nahi mila.`); return say(`${p?.name || 'Is naam'} ka khata nahi mila.`); }
    cancelAll();
    openCustomer(p.id);
    return say(`${p.name}: ${balanceText(store.balance(p.id)).replace('₹', '')}.`);
  }
  if (op === 'add') {
    if (!p?.name) { cancelAll(); openCustomerForm(null, { phone: r.customer.phone || '' }); return say('Naye grahak ka naam boliye ya likhiye.'); }
    if (p.id) {
      if (!r.customer.phone) { cancelAll(); openCustomer(p.id); return say(`${p.name} pehle se khate mein hai.`); }
      op = 'phone';
    }
  }
  if (op === 'phone' && !p?.id) op = 'add';
  if (op === 'delete') {
    if (!p?.id) { const t = `${p?.name || 'Is naam'} naam ka grahak nahi mila.`; showInfo('🔍', t); return say(t); }
    const bal = store.balance(p.id);
    if (bal !== 0) { const t = custError({ error: 'balance', balance: bal, customer: p }); showInfo('⚠️', t); return say(t); }
  }
  pending = { kind: 'customer', op, person: p, phone: r.customer.phone || '', text: r.text };
  ask = null;
  renderCustomerConfirm();
  say(customerReadback(pending), { listen: true });
}

function customerReadback(c, spoken = true) {
  const name = c.person.name;
  const num = spoken ? sayDigits(c.phone) : fmtPhone(c.phone);
  if (c.op === 'add') return `Naya grahak ${name}${c.phone ? `, number ${num}` : ''}. Sahi hai?`;
  if (c.op === 'phone') return `${name} ka number ${num} save karoon? Sahi hai?`;
  const n = store.entriesOf(c.person.id).length;
  return `${name} ko khate se hata doon?${n ? ` Purani ${n} entries record mein rahengi.` : ''} Sahi hai?`;
}

function renderCustomerConfirm() {
  const c = pending;
  const badge = { add: '➕ Naya grahak', phone: '📞 Number', delete: '🗑️ Grahak hatana' }[c.op];
  const bal = c.person.id ? `<small>${balanceText(store.balance(c.person.id))}</small>` : '';
  renderCard(`<div class="card-head"><span class="badge ${c.op === 'delete' ? 'expense' : 'info'}">${badge}</span>` +
    '<button class="x" data-act="cancel" aria-label="Cancel">✕</button></div>' +
    `<div class="who">👤 ${esc(c.person.name)} ${bal}</div>` +
    (c.phone ? `<div class="amount sm">📞 ${fmtPhone(c.phone)}</div>` : '') +
    `<p class="say">${esc(customerReadback(c, false))}</p>` +
    '<div class="actions"><button class="btn yes" data-act="yes">✓ Haan, sahi hai</button><button class="btn no" data-act="no">✗ Nahi</button></div>');
}

function commitCustomer() {
  const c = pending;
  pending = null;
  let r;
  if (c.op === 'add') r = store.addCustomer(c.person.name, c.phone);
  else if (c.op === 'phone') r = store.updateCustomer(c.person.id, { phone: c.phone });
  else r = store.deleteCustomer(c.person.id);
  renderCard(null);
  renderAll();
  if (r.error) { const t = custError(r); showInfo('⚠️', t); return say(t); }
  failures = 0;
  const name = r.customer.name;
  if (c.op === 'delete') { toast(`🗑️ ${name} ko khate se hata diya`); return say(`${name} ko hata diya.`); }
  setTab('khata');
  if (c.op === 'add') { toast(`✓ ${r.restored ? 'Wapas jod diya' : 'Naya grahak'}: ${name}`); return say(`${name} khate mein jud gaye.`); }
  toast(`✓ ${name} ka number save: ${fmtPhone(r.customer.phone)}`);
  return say(`${name} ka number save ho gaya.`);
}

/* ------------------------------ customer sheet ------------------------------ */
let cust = null; // { mode: 'view'|'form'|'merge'|'confirmMerge'|'confirmDelete', id, target, note, error, prefill }

function openCustomer(id) { cust = { mode: 'view', id }; renderCust(); $('#cust').classList.remove('hidden'); }
function openCustomerForm(id = null, prefill = null) {
  cust = { mode: 'form', id, prefill };
  renderCust();
  $('#cust').classList.remove('hidden');
  setTimeout(() => $('#cust input[name="name"]')?.focus(), 50);
}
function closeCust() { $('#cust').classList.add('hidden'); cust = null; }

function customerInfo(id) {
  const c = store.customer(id);
  if (!c) return null;
  const since = store.dueSince(id);
  return { ...c, balance: store.balance(id), days: since ? Math.floor((Date.now() - since) / 86400000) : 0 };
}

function entryRow(e, withName = true) {
  const inflow = e.intent === 'sale' || e.intent === 'payment_received';
  const when = new Date(e.ts).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  const mode = e.intent === 'credit_given' ? 'udhaar' : partsOf(e).map((x) => (x.mode === 'upi' ? 'UPI' : 'cash')).join('+');
  let label = describe(e).split(' · ').slice(0, -1);
  if (!withName) label = [LABEL[e.intent] || e.intent];
  return `<div class="row"><span>${ICON[e.intent] || ''} ${esc(label.join(' · '))}<small>${when} · ${mode}</small></span>` +
    `<b class="${inflow ? 'in' : e.intent === 'credit_given' ? 'due' : 'out'}">${inflow ? '+' : '−'}₹${R(e.amount)}</b></div>`;
}

function renderCust() {
  const s = cust;
  if (!s) return;
  const c = s.id ? customerInfo(s.id) : null;
  if (s.id && !c) return closeCust();
  let title = c ? `👤 ${esc(c.name)}` : '➕ Naya grahak';
  let body = '';
  const back = (label = 'Rehne do') => `<button type="button" class="btn no" data-cs="${c ? 'view' : 'close'}">${label}</button>`;
  if (s.mode === 'form') {
    if (c) title = `✏️ ${esc(c.name)}`;
    const name = s.prefill?.name ?? c?.name ?? '';
    const phone = s.prefill?.phone ?? c?.phone ?? '';
    body = '<form class="cform" data-form="cust" novalidate>' +
      `<label>Naam<input name="name" value="${esc(name)}" maxlength="40" autocomplete="off" placeholder="Jaise: Raju Yadav"></label>` +
      `<label>Mobile (WhatsApp ke liye)<input name="phone" value="${esc(fmtPhone(phone) || phone)}" inputmode="tel" maxlength="16" autocomplete="off" placeholder="98765 43210"></label>` +
      (s.error ? `<p class="warn">${esc(s.error)}</p>` : '') +
      `<div class="actions"><button class="btn yes">✓ Save</button>${back()}</div></form>`;
  } else if (s.mode === 'view') {
    const list = store.entriesOf(c.id);
    body = `<div class="amount ${c.balance > 0 ? 'due' : c.balance < 0 ? 'adv' : ''}">${balanceText(c.balance)}</div>` +
      (c.balance > 0 && c.days ? `<p class="muted">${c.days} din se baaki</p>` : '') +
      `<p class="cphone">📞 ${c.phone ? `<a href="tel:+91${c.phone}">${fmtPhone(c.phone)}</a>` : '<span class="muted">Number nahi hai. ✏️ Badlo dabakar jodiye.</span>'}</p>` +
      '<div class="cbtns">' +
      (c.balance > 0 ? `<a class="btn wa sm" target="_blank" rel="noopener" href="${esc(waLink(c))}">📲 Yaad dilao</a>` : '') +
      '<button class="btn sm opt" data-cs="edit">✏️ Badlo</button><button class="btn sm opt" data-cs="merge">🔀 Jodo</button>' +
      '<button class="btn sm opt" data-cs="delete">🗑️ Hatao</button></div>' +
      (s.note ? `<p class="warn">${esc(s.note)}</p>` : '') +
      `<h4>Entries (${list.length})</h4>` + (list.map((e) => entryRow(e, false)).join('') || '<p class="muted">Abhi koi entry nahi.</p>');
  } else if (s.mode === 'confirmDelete') {
    if (c.balance !== 0) {
      body = `<p class="warn">${esc(custError({ error: 'balance', balance: c.balance, customer: c }))}</p><div class="actions">${back('Theek hai')}</div>`;
    } else {
      const n = store.entriesOf(c.id).length;
      body = `<p class="q">${esc(c.name)} ko khate se hatayein?</p>` +
        `<p class="muted">${n ? `Purani ${n} entries record aur totals mein rahengi; sirf naam list se hatega.` : 'Iski koi entry nahi hai.'}</p>` +
        `<div class="actions"><button class="btn yes danger" data-cs="do-delete">🗑️ Haan, hatao</button>${back('Nahi')}</div>`;
    }
  } else if (s.mode === 'merge') {
    const others = store.customers().filter((o) => o.id !== c.id);
    body = `<p class="q">${esc(c.name)} ki entries kis grahak mein jodein?</p>` +
      '<p class="muted">Ek hi aadmi do naam se ban gaya ho tab, jaise galat suna "Rames" ko "Ramesh Patil" mein.</p>' +
      (others.length ? `<div class="opts">${others.map((o) => `<button class="btn opt" data-cs="merge-to" data-id="${o.id}">${esc(o.name)}</button>`).join('')}</div>`
        : '<p class="muted">Koi aur grahak nahi hai.</p>') + `<div class="actions one">${back()}</div>`;
  } else if (s.mode === 'confirmMerge') {
    const t = store.customer(s.target);
    const n = store.entriesOf(c.id).length;
    body = `<p class="q">${esc(c.name)} ki ${n} entries ${esc(t?.name)} mein chali jayengi, aur "${esc(c.name)}" naam hat jayega. Pakka?</p>` +
      `<p class="muted">Baad mein ${esc(t?.name)} ka baaki: ${balanceText(store.balance(s.target) + c.balance)}</p>` +
      `<div class="actions"><button class="btn yes" data-cs="do-merge">🔀 Haan, jodo</button>${back('Nahi')}</div>`;
  }
  $('#cust').innerHTML = `<div class="sheet-in"><div class="card-head"><b>${title}</b><button class="x" data-cs="close" aria-label="Band karo">✕</button></div>${body}</div>`;
}

function saveCustForm(f) {
  const name = f.elements.name.value, phone = f.elements.phone.value;
  const r = cust.id ? store.updateCustomer(cust.id, { name, phone }) : store.addCustomer(name, phone);
  if (r.error) { cust.error = custError(r); cust.prefill = { name, phone }; renderCust(); return; }
  toast(cust.id ? `✓ Badal diya: ${r.customer.name}` : `✓ ${r.restored ? 'Wapas jod diya' : 'Naya grahak'}: ${r.customer.name}`);
  cust = { mode: 'view', id: r.customer.id };
  renderAll();
  renderCust();
}

function onCustClick(ev) {
  if (ev.target === ev.currentTarget) return closeCust(); // tap outside the sheet
  const b = ev.target.closest('[data-cs]');
  if (!b || !cust) return;
  const k = b.dataset.cs;
  const id = cust.id;
  if (k === 'close') return closeCust();
  if (k === 'view') cust = { mode: 'view', id };
  else if (k === 'edit') cust = { mode: 'form', id };
  else if (k === 'merge') cust = { mode: 'merge', id };
  else if (k === 'merge-to') cust = { mode: 'confirmMerge', id, target: b.dataset.id };
  else if (k === 'delete') cust = { mode: 'confirmDelete', id };
  else if (k === 'do-delete') {
    const r = store.deleteCustomer(id);
    if (r.error) cust = { mode: 'view', id, note: custError(r) };
    else { closeCust(); renderAll(); toast(`🗑️ ${r.customer.name} ko khate se hata diya`); return; }
  } else if (k === 'do-merge') {
    const r = store.mergeCustomers(id, cust.target);
    if (r.error) cust = { mode: 'view', id, note: custError(r) };
    else { cust = { mode: 'view', id: r.customer.id }; renderAll(); toast(`🔀 ${r.moved} entries ${r.customer.name} mein jod di`); }
  }
  renderCust();
}

/* ------------------------------ commands ------------------------------ */
function doUndo() {
  pending = null; ask = null;
  const e = store.undo();
  renderAll();
  if (!e) { showInfo('↩', 'Hatane ke liye koi nayi entry nahi hai.'); return say('Hatane ke liye koi nayi entry nahi hai.'); }
  showInfo('↩', `Hata diya: ${describe(e)}`);
  return say(`Hata diya. ${LABEL[e.intent]} ${R(e.amount)} rupaye.`);
}

function waLink(c) {
  const msg = `Namaste ${c.name} ji, ${store.state.shopName} se. Aapka ₹${R(c.balance)} baaki hai${c.days ? ` (${c.days} din se)` : ''}. ` +
    'Suvidha ho toh UPI ya cash se de dijiye. Dhanyavaad 🙏';
  return waUrl(c.phone, msg);
}

function waUrl(phone, msg) {
  const p = String(phone || '').replace(/\D/g, '');
  return `https://wa.me/${p ? (p.length === 10 ? `91${p}` : p) : ''}?text=${encodeURIComponent(msg)}`;
}

/** Digital parchi: the customer gets the same record the shop saved. */
function parchiLink(e) {
  const c = store.customer(e.personId);
  const bal = store.balance(c.id);
  const when = new Date(e.ts).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  const what = e.intent === 'credit_given'
    ? `₹${R(e.amount)} udhaar likha gaya${itemWords(e) ? ` (${itemWords(e)})` : ''}`
    : `₹${R(e.amount)} jama hue (${partsOf(e).map((x) => (x.mode === 'upi' ? 'UPI' : 'cash')).join(' + ')})`;
  const after = bal > 0 ? `Kul baaki: ₹${R(bal)}` : bal < 0 ? `Advance jama: ₹${R(-bal)}` : 'Hisaab saaf ✅';
  const msg = `🧾 ${store.state.shopName}\n${c.name} ji, ${when}: ${what}.\n${after}.\nKoi galti ho toh bataiye. Dhanyavaad 🙏`;
  return waUrl(c.phone, msg);
}

function parchiButton(e) {
  const c = store.customer(e.personId);
  return `<a class="btn wa wide" target="_blank" rel="noopener" href="${esc(parchiLink(e))}">📲 ${esc(c.name)} ko parchi bhejo</a>` +
    (c.phone ? '' : `<p class="muted">${esc(c.name)} ka number nahi hai, WhatsApp mein contact chunna padega. <button class="linkbtn" data-act="cust-open" data-id="${c.id}">Number jodo</button></p>`);
}

/* ------------------------------ galla milan (cash count) ------------------------------ */
const DAY_MS = 86400000;
function doCashCount(r) {
  failures = 0;
  const ck = store.addCashCheck(r.amount);
  const d = ck.diff;
  let text = d === 0 ? `Galla barabar! ${R(ck.counted)} rupaye, hisaab se poore.`
    : d < 0 ? `Galle mein ${R(ck.counted)} hain, hone chahiye the ${R(ck.expected)}. ${R(-d)} rupaye kam hain.`
      : `Galle mein ${R(ck.counted)} hain, hone chahiye the ${R(ck.expected)}. ${R(d)} rupaye zyada hain. Koi bikri likhna reh gaya?`;
  const [today] = store.periodRange('today');
  const w = store.cashChecks(today - 6 * DAY_MS);
  if (d < 0 && w.shortDays >= 2) text += ` Is hafte ${w.shortDays} din galla kam nikla, kul ${R(w.shortTotal)}.`;
  const tip = d < 0 ? '<p class="muted">Kam kyun? Koi kharcha ya maal likhna bhool gaye? Kisi ko udhaar diya par bikri likh diya? Change galat gaya?</p>'
    : d > 0 ? '<p class="muted">Zyada kyun? Koi bikri ya wasooli likhni reh gayi hogi.</p>' : '';
  const rows = w.list.map((c) => `<div class="row"><span>${new Date(c.ts).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}` +
    `<small>gina ₹${R(c.counted)} · hona tha ₹${R(c.expected)}</small></span>` +
    `<b class="${c.diff < 0 ? 'due' : c.diff > 0 ? 'adv' : 'in'}">${c.diff === 0 ? '✓ barabar' : `${c.diff < 0 ? '−' : '+'}₹${R(Math.abs(c.diff))}`}</b></div>`).join('');
  renderCard(`<div class="card-head"><span class="badge ${d < 0 ? 'expense' : 'info'}">🧮 Galla milan</span><button class="x" data-act="close" aria-label="Band karo">✕</button></div>` +
    `<div class="amount ${d < 0 ? 'due' : d > 0 ? 'adv' : ''}">${d === 0 ? '✓ Barabar' : `${d < 0 ? '−' : '+'}₹${R(Math.abs(d))}`}</div>` +
    `<p class="say">${esc(text)}</p>${tip}<h4>Pichle 7 din</h4>${rows}` +
    '<p class="muted">Galat suna? Phir se boliye, aaj ka naya count purane ki jagah le lega.</p>');
  renderSummary();
  return say(text);
}

/* ------------------------------ morning briefing ------------------------------ */
function briefingText() {
  const b = store.briefing();
  if (ui.book === 'ghar') {
    let t = `Namaste! Kal ${R(b.ghar.yesterday)} rupaye kharch hue. Is mahine ab tak ${R(b.ghar.month)}.`;
    if (b.ghar.up) t += ` ${CAT_WORD[b.ghar.up.c] || b.ghar.up.c} pe pichle mahine se ${Math.round((b.ghar.up.now / b.ghar.up.last - 1) * 100)} percent zyada.`;
    return t;
  }
  const parts = [`Namaste! Kal bikri ${R(b.yesterday.sale)} rupaye`];
  if (b.weekChange != null && Math.abs(b.weekChange) >= 5 && b.weekChange <= 100 && b.weekChange >= -60) parts[0] += `, is hafte pichle hafte se ${Math.abs(b.weekChange)} percent ${b.weekChange > 0 ? 'zyada' : 'kam'}`;
  if (b.collect.length) parts.push(`Aaj wasooli: ${b.collect.map((c) => `${c.name} ${R(c.balance)}`).join(', ')}. Kul ${R(b.collectTotal)}`);
  if (b.lastCheck?.diff < 0) parts.push(`Kal galla ${R(-b.lastCheck.diff)} kam tha${b.weekShortDays >= 2 ? `, is hafte ${b.weekShortDays} baar, kul ${R(b.weekShort)}` : ''}`);
  else if (b.lastCheck?.diff === 0) parts.push('Kal galla barabar tha');
  return `${parts.join('. ')}.`;
}

function showBriefing(speakNow) {
  const text = briefingText();
  const b = store.briefing();
  const list = ui.book === 'dukaan' ? b.collect.map((c) => `<div class="row"><span>${esc(c.name)} <small class="${c.days >= 15 ? 'late' : ''}">${c.days} din</small></span>` +
    `<b class="due">₹${R(c.balance)}</b><a class="btn wa sm" target="_blank" rel="noopener" href="${esc(waLink(c))}" aria-label="WhatsApp reminder">📲</a></div>`).join('') : '';
  renderCard(`<div class="card-head"><span class="badge info">☀️ Aaj ka haal</span><button class="x" data-act="close" aria-label="Band karo">✕</button></div>` +
    `<p class="say">${esc(text)}</p>${list ? `<h4>Aaj inse wasooli</h4>${list}` : ''}` +
    '<button class="btn ghost" data-act="brief-speak">🔊 Suno</button>', speakNow); // on app open, keep the mic in view
  if (speakNow) say(text);

}

function doRemind(r) {
  const dues = store.dues();
  if (r.person?.id) {
    const c = dues.find((d) => d.id === r.person.id);
    if (!c) { showInfo('✓', `${r.person.name} ka kuch baaki nahi hai.`); return say(`${r.person.name} ka kuch baaki nahi hai.`); }
    showInfo('📲', `${c.name} ko yaad dilayein: ₹${R(c.balance)} baaki`, `<a class="btn wa" target="_blank" rel="noopener" href="${esc(waLink(c))}">WhatsApp pe bhejo</a>`);
    return say(`${c.name} ka ${R(c.balance)} baaki hai. WhatsApp button dabaiye.`);
  }
  setTab('khata');
  showInfo('📲', `${dues.length} logon ka baaki hai. Har naam ke aage WhatsApp button hai.`);
  return say(`${dues.length} logon ka baaki hai. Khata mein har naam ke aage WhatsApp button hai.`);
}

function answerQuery(r) {
  const q = r.query || { type: 'today', period: 'today' };
  const periodWord = { today: 'Aaj', yesterday: 'Kal', week: 'Is hafte', month: 'Is mahine' }[q.period] || 'Aaj';
  const [from, to] = store.periodRange(q.period);
  let text, big = null, extra = '';
  if (q.type === 'brief') { failures = 0; return showBriefing(true); }
  if (q.type === 'cash') {
    big = store.galla();
    const t = store.totals(...store.periodRange('today'), 'dukaan');
    text = `Galle mein ${R(big)} rupaye cash hona chahiye.${store.state.openingCash ? ` Subah ke ${R(store.state.openingCash)} milakar.` : ''}`;
    extra = `<p class="muted">Aaj cash bikri ₹${R(t.saleCash)} · UPI ₹${R(t.saleUpi)} (UPI galle mein nahi gina)</p>`;
  } else if (q.type === 'upi') {
    big = store.totals(from, to, ui.book).upiIn;
    text = `${periodWord} UPI pe ${R(big)} rupaye aaye.`;
  } else if (q.type === 'dues') {
    let list = store.dues();
    if (q.days) list = list.filter((c) => c.days > q.days);
    big = list.reduce((a, c) => a + c.balance, 0);
    if (!list.length) text = q.days ? `${q.days} din se purana koi baaki nahi hai.` : 'Kisi ka baaki nahi hai.';
    else {
      text = `${q.days ? `${q.days} din se zyada: ` : ''}${list.length} log. ` +
        list.slice(0, 3).map((c) => `${c.name} ${R(c.balance)}, ${c.days} din`).join('. ') + `. Kul ${R(big)}.`;
    }
    extra = list.map((c) => `<div class="row"><span>${esc(c.name)} <small class="${c.days >= 15 ? 'late' : ''}">${c.days} din</small></span>` +
      `<b>₹${R(c.balance)}</b><a class="btn wa sm" target="_blank" rel="noopener" href="${esc(waLink(c))}">📲</a></div>`).join('');
  } else if (q.type === 'person_balance') {
    const p = r.person;
    if (!p?.id) text = `${p?.name || 'Is naam'} ka koi khata nahi hai.`;
    else {
      big = store.balance(p.id);
      text = big > 0 ? `${p.name} ka ${R(big)} rupaye baaki hai.` : big < 0 ? `${p.name} ka ${R(-big)} advance jama hai.` : `${p.name} ka hisaab saaf hai.`;
      extra = `<button class="btn ghost" data-act="cust-open" data-id="${p.id}">📒 ${esc(p.name)} ka poora hisaab</button>`;
    }
  } else if (q.type === 'spend') {
    const t = store.totals(from, to, 'ghar');
    if (q.category) {
      big = t.byCategory[q.category] || 0;
      text = `${periodWord} ${CAT_WORD[q.category] || q.category} pe ${R(big)} rupaye gaye.`;
      if (q.period === 'month') {
        const { lastM } = store.monthCompare();
        const last = lastM.byCategory[q.category] || 0;
        if (last > 0 && big > last * 1.3) text += ` Pichle mahine se ${Math.round((big / last - 1) * 100)} percent zyada!`;
      }
    } else {
      big = t.expense;
      text = `${periodWord} kul ${R(big)} rupaye kharch hue.`;
    }
  } else if (q.type === 'report') {
    setTab('report');
    const rep = store.monthReport();
    const t = rep.totals;
    big = t.sale - t.purchase - t.expense;
    text = `Is mahine bikri ${R(t.sale)}, maal aur kharcha ${R(t.purchase + t.expense)}, bachat ${R(big)}. Record neeche taiyaar hai.`;
  } else {
    const book = ui.book;
    const t = store.totals(from, to, book);
    if (book === 'ghar') { big = t.expense; text = `${periodWord} ${R(big)} rupaye kharch hue.`; }
    else {
      big = t.sale;
      text = `${periodWord} bikri ${R(t.sale)}. Cash ${R(t.saleCash)}, UPI ${R(t.saleUpi)}.` +
        (t.collected ? ` Udhaar wasooli ${R(t.collected)}.` : '') + ` Maal aur kharcha ${R(t.purchase + t.expense)}.`;
    }
  }
  failures = 0;
  showInfo('📊', text, extra, big);
  return say(text);
}

/* ------------------------------ AI (optional) ------------------------------ */
async function checkAI() {
  try {
    const r = await fetch('/api/health', { cache: 'no-store' });
    const j = await r.json();
    ai = { available: !!j.ai, model: j.model, provider: j.provider };
  } catch { ai = { available: false }; }
  const pill = $('#aiPill');
  pill.textContent = ai.available ? `✨ AI on · ${ai.provider === 'openai' ? 'OpenAI' : 'Claude'}` : 'AI key not set · offline parser';
  pill.className = `pill ${ai.available ? 'ok' : ''}`;
  pill.title = ai.available ? `Unclear sentences go to ${ai.model}` : 'Set ANTHROPIC_API_KEY or OPENAI_API_KEY in .env to send unclear sentences to an AI model. Everything else works without it.';
}

async function aiParse(text) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 14000);
  try {
    const res = await fetch('/api/parse', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctl.signal,
      body: JSON.stringify({ text, book: ui.book, customers: store.customers().map((c) => c.name) }),
    });
    if (!res.ok) return null;
    const a = await res.json();
    const r = {
      text, book: ui.book, intent: a.intent || 'unclear', person: null, candidates: null, amount: a.amount ?? null,
      mode: a.mode || null, splits: a.splits?.length > 1 ? a.splits : null, category: a.category || null,
      items: (a.items || []).map((i) => ({ name: i.name, qty: i.qty ?? null, unit: i.unit ?? null, amount: i.amount ?? null, category: i.category ?? null })),
      query: a.intent === 'query' ? { type: a.query_type || 'today', period: a.period || 'today', category: a.category || null, days: a.days ?? null } : null,
      confidence: a.confidence ?? 0.8, source: 'ai',
    };
    if (a.person_name) {
      const p = resolvePersonName(a.person_name, store.customers());
      if (p?.ambiguous) r.candidates = p.candidates; else r.person = p;
    }
    return r;
  } catch { return null; } finally { clearTimeout(timer); }
}

/* ------------------------------ mic ------------------------------ */
function setMic(state) {
  const mic = $('#mic');
  mic.classList.toggle('on', state === 'on');
  mic.setAttribute('aria-pressed', state === 'on');
  if (state === 'on') $('#hint').textContent = pending || ask ? 'Boliye: haan ya nahi…' : 'Sun raha hoon…';
}
function setBusy(b) { $('#mic').classList.toggle('busy', b); if (b) $('#hint').textContent = 'Samajh raha hoon…'; }

async function startListening({ auto = false } = {}) {
  if (listening) { if (!auto) { handsFree = false; listening.stop(); } return; }
  stopSpeaking();
  if (!canListen()) { $('#hint').textContent = 'Is browser mein voice nahi chalti. Chrome kholiye, ya neeche likhiye.'; return; }
  if (!navigator.onLine) { openPad(); $('#hint').textContent = 'Internet nahi hai. Button se likhiye, sab save hoga.'; return; }
  setMic('on');
  showLive('');
  const waitingReply = !!(pending || ask);
  listening = listenOnce({ lang: ui.lang, onInterim: showLive });
  try {
    const l = listening;
    const text = await l;
    listening = null;
    setMic('off');
    handleText(text, true, l.alternatives || []);
  } catch (err) {
    listening = null;
    setMic('off');
    if (err.code === 'aborted') return;
    if (err.code === 'no-speech') {
      if (auto && !waitingReply) { handsFree = false; $('#hint').textContent = 'Mic dabaiye aur boliye'; return; }
      if (waitingReply) { $('#hint').textContent = 'Haan ya Nahi dabaiye, ya mic dabakar boliye.'; return; }
      failures++;
      if (failures >= 2) { openPad(); say('Shor zyada hai? Button se likh dijiye.'); } else say('Kuch sunai nahi diya. Phir se boliye.');
    } else if (err.code === 'not-allowed') {
      $('#hint').textContent = 'Mic ki permission nahi mili. Neeche likhiye ya button se likhiye.';
    } else if (err.code === 'network') {
      openPad(); $('#hint').textContent = 'Internet kamzor hai. Button se likhiye, sab save hoga.';
    } else {
      $('#hint').textContent = 'Mic chalu nahi hua. Phir se dabaiye.';
    }
  }
}

/* ------------------------------ rendering ------------------------------ */
function renderCard(html, scroll = true) {
  const card = $('#card');
  if (!html) { card.classList.add('hidden'); card.innerHTML = ''; return; }
  card.innerHTML = html;
  card.classList.remove('hidden');
  if (scroll) card.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function showInfo(icon, text, extra = '', big = null) {
  renderCard(`<div class="card-head"><span class="badge info">${icon}</span><button class="x" data-act="close" aria-label="Band karo">✕</button></div>` +
    (big != null ? `<div class="amount">₹${R(big)}</div>` : '') + `<p class="say">${esc(text)}</p>${extra}`);
}

function renderConfirm() {
  const e = pending;
  const who = e.person ? `<div class="who">👤 ${esc(e.person.name)}${e.person.isNew ? ' <em>naya grahak</em>' : ''}` +
    (e.person.id ? ` <small>${balanceOf(e.person) < 0 ? `abhi ₹${R(-balanceOf(e.person))} advance` : `abhi baaki ₹${R(balanceOf(e.person))}`}</small>` : '') + '</div>' : '';
  const items = e.items?.filter((i) => i.name || i.qty).length
    ? `<ul class="items">${e.items.map((i) => `<li><span>${esc(i.name || '—')}${i.qty ? ` <small>${R(i.qty)} ${esc(i.unit || '')}</small>` : ''}</span>` +
      `${i.amount != null && e.items.length > 1 ? `<b>₹${R(i.amount)}</b>` : ''}</li>`).join('')}</ul>` : '';
  let modes = '';
  if (e.splits?.length) {
    modes = `<div class="splits">${e.splits.map((s) => `<span class="chip on">${s.mode === 'upi' ? '📱 UPI' : '💵 Cash'} ₹${R(s.amount)}</span>`).join('')}</div>`;
  } else if (e.intent !== 'credit_given') {
    modes = `<div class="modes"><button data-act="mode" data-mode="cash" class="chip ${e.mode === 'cash' ? 'on' : ''}">💵 Cash</button>` +
      `<button data-act="mode" data-mode="upi" class="chip ${e.mode === 'upi' ? 'on' : ''}">📱 UPI</button>` +
      `${e.modeDefaulted ? '<small class="muted">Nahi bola, isliye cash maana</small>' : ''}</div>`;
  }
  const flip = ['sale', 'purchase', 'expense'].includes(e.intent) && ui.book === 'dukaan'
    ? `<div class="flip">${['sale', 'purchase', 'expense'].map((k) => `<button data-act="intent" data-intent="${k}" class="chip ${e.intent === k ? 'on' : ''}">${ICON[k]} ${LABEL[k]}</button>`).join('')}</div>` : '';
  const big = e.bigCheck ? `<div class="warn">⚠️ Aapke usual amount se bahut bada. ₹${R(e.amount)} sahi hai, ya ₹${R(e.bigCheck.alt)}?` +
    ` <button data-act="alt" class="chip">₹${R(e.bigCheck.alt)} karo</button></div>` : '';
  const src = e.source === 'ai' ? '<small class="muted">✨ AI se samjha</small>' : '';
  renderCard(`<div class="card-head"><span class="badge ${e.intent}">${ICON[e.intent]} ${LABEL[e.intent]}</span>${src}` +
    `<button class="x" data-act="cancel" aria-label="Cancel">✕</button></div>${who}<div class="amount">₹${R(e.amount)}</div>${items}${modes}${flip}${big}` +
    `<p class="say">${esc(readback(e))}</p>` +
    '<div class="actions"><button class="btn yes" data-act="yes">✓ Haan, sahi hai</button><button class="btn no" data-act="no">✗ Nahi</button></div>');
}

function renderAsk() {
  const { q, entry } = ask;
  let body = '';
  if (q.options) body = `<div class="opts">${q.options.map((o, i) => `<button class="btn opt" data-act="opt" data-i="${i}">${esc(o)}</button>`).join('')}</div>`;
  if (q.type === 'amount') body = '<form class="inline" data-form="amount"><input inputmode="decimal" placeholder="₹ amount" aria-label="Amount"><button class="btn yes">OK</button></form>';
  if (q.type === 'person') {
    body = `<div class="opts">${store.customers().slice(0, 8).map((c, i) => `<button class="btn opt" data-act="pick" data-i="${i}">${esc(c.name)}</button>`).join('')}</div>` +
      '<form class="inline" data-form="person"><input placeholder="Naya naam" aria-label="Naam"><button class="btn yes">OK</button></form>';
  }
  const ctxLine = entry.amount != null ? `<div class="amount sm">₹${R(entry.amount)}</div>` : '';
  renderCard(`<div class="card-head"><span class="badge ask">❓ Ek sawaal</span><button class="x" data-act="cancel" aria-label="Cancel">✕</button></div>` +
    `${ctxLine}<p class="q">${esc(q.text)}</p>${body}`);
}

function renderSummary() {
  const [from] = store.periodRange('today');
  let html;
  if (ui.book === 'dukaan') {
    const t = store.totals(from, Infinity, 'dukaan');
    const dues = store.dues();
    html = card('Aaj ki bikri', `₹${R(t.sale)}`, `Cash ₹${R(t.saleCash)} · UPI ₹${R(t.saleUpi)}`) +
      card('Galle mein', `₹${R(store.galla())}`, gallaSub(from)) +
      card('Kul baaki', `₹${R(dues.reduce((a, c) => a + c.balance, 0))}`, `${dues.length} log · ${dues.filter((d) => d.days >= 15).length} purane`, 'warn');
  } else {
    const t = store.totals(from, Infinity, 'ghar');
    const { thisM, lastM } = store.monthCompare();
    const up = CATS.map((c) => ({ c, now: thisM.byCategory[c] || 0, last: lastM.byCategory[c] || 0 }))
      .filter((x) => x.last > 0 && x.now > x.last * 1.3).sort((a, b) => b.now / b.last - a.now / a.last)[0];
    html = card('Aaj kharcha', `₹${R(t.expense)}`, '') + card('Is mahine', `₹${R(thisM.expense)}`, `Pichla mahina ₹${R(lastM.expense)}`) +
      (up ? card('Dhyan dein', `${up.c}`, `${Math.round((up.now / up.last - 1) * 100)}% zyada`, 'warn') : card('Sab theek', '👍', 'koi category upar nahi'));
  }
  $('#summary').innerHTML = html;
  function gallaSub(today) {
    const ck = store.cashChecks(today).list[0];
    if (!ck) return store.state.openingCash ? `subah ke ₹${R(store.state.openingCash)} milakar · gina nahi` : 'aaj ka cash · gina nahi';
    return ck.diff === 0 ? 'gina: ✓ barabar' : `gina: ₹${R(Math.abs(ck.diff))} ${ck.diff < 0 ? 'kam' : 'zyada'}`;
  }
  function card(label, value, sub, cls = '') { return `<div class="stat ${cls}"><small>${label}</small><b>${value}</b><span>${sub}</span></div>`; }
}

function tabsFor(book) { return book === 'dukaan' ? [['khata', '📒 Khata'], ['entries', '🧾 Entries'], ['report', '📄 Record']] : [['entries', '🧾 Kharche'], ['cats', '📊 Categories']]; }

function setTab(t) { ui.tab = t; renderPanel(); }

function renderPanel() {
  const tabs = tabsFor(ui.book);
  if (!tabs.some(([k]) => k === ui.tab)) ui.tab = tabs[0][0];
  $('#tabs').innerHTML = tabs.map(([k, l]) => `<button role="tab" data-tab="${k}" class="${ui.tab === k ? 'on' : ''}" aria-selected="${ui.tab === k}">${l}</button>`).join('');
  const p = $('#panel');
  if (ui.tab === 'khata') {
    const rows = store.customers().map((c) => ({ ...c, balance: store.balance(c.id), since: store.dueSince(c.id) }))
      .map((c) => ({ ...c, days: c.since ? Math.floor((Date.now() - c.since) / 86400000) : 0 }))
      .sort((a, b) => b.balance - a.balance);
    p.innerHTML = '<button class="btn ghost" data-act="cust-new">➕ Naya grahak</button>' + (
      rows.map((c) => `<div class="row"><span><button class="cname" data-act="cust-open" data-id="${c.id}">${esc(c.name)}${c.phone ? ' <i title="Number saved">📞</i>' : ''} ›</button>` +
      `${c.balance > 0 ? ` <small class="${c.days >= 15 ? 'late' : ''}">${c.days} din</small>` : ''}</span>` +
      `<b class="${c.balance > 0 ? 'due' : c.balance < 0 ? 'adv' : ''}">${c.balance > 0 ? `₹${R(c.balance)} baaki` : c.balance < 0 ? `₹${R(-c.balance)} advance` : 'saaf'}</b>` +
      (c.balance > 0 ? `<a class="btn wa sm" target="_blank" rel="noopener" href="${esc(waLink(c))}" aria-label="WhatsApp reminder">📲</a>` : '<span class="sp"></span>') + '</div>').join('') ||
      '<p class="muted">Abhi koi grahak nahi. Boliye: "Naya grahak Raju"</p>');
  } else if (ui.tab === 'entries') {
    const list = store.state.entries.filter((e) => e.book === ui.book).slice(-40).reverse();
    p.innerHTML = '<button class="btn ghost" data-act="undo">↩ Last wala hatao</button>' + list.map((e) => entryRow(e)).join('');
  } else if (ui.tab === 'report') {
    const rep = store.monthReport();
    const t = rep.totals;
    const month = new Date(rep.from).toLocaleString('en-IN', { month: 'long', year: 'numeric' });
    const net = t.sale - t.purchase - t.expense;
    p.innerHTML = `<div class="report" id="report"><h3>${esc(store.state.shopName)} · ${month}</h3>` +
      '<p class="muted">Mahine ka record: bikri, kharcha aur udhaar, roz ki entries se. Loan ya supplier credit ke liye income proof ki tarah dikhaya ja sakta hai.</p>' +
      '<table><tbody>' +
      `<tr><td>Kul bikri</td><td>₹${R(t.sale)}</td></tr><tr><td>&nbsp;· Cash</td><td>₹${R(t.saleCash)}</td></tr><tr><td>&nbsp;· UPI</td><td>₹${R(t.saleUpi)}</td></tr>` +
      `<tr><td>Maal kharida</td><td>₹${R(t.purchase)}</td></tr><tr><td>Dukaan kharcha</td><td>₹${R(t.expense)}</td></tr>` +
      `<tr class="tot"><td>Bachat (bikri − maal − kharcha)</td><td>₹${R(net)}</td></tr>` +
      `<tr><td>Udhaar diya</td><td>₹${R(t.credit)}</td></tr><tr><td>Udhaar wasooli</td><td>₹${R(t.collected)}</td></tr>` +
      `<tr><td>Abhi bazaar mein baaki</td><td>₹${R(rep.outstanding)}</td></tr><tr><td>Dukaan khuli (din)</td><td>${rep.activeDays}</td></tr>` +
      `<tr><td>Galla milan (gina)</td><td>${rep.cash.list.length} din · ${rep.cash.shortDays ? `${rep.cash.shortDays} din kam, kul ₹${R(rep.cash.shortTotal)}` : 'kabhi kam nahi'}</td></tr>` +
      '</tbody></table><h4>Roz ka hisaab</h4><table class="days"><thead><tr><th>Din</th><th>Bikri</th><th>Maal+Kharcha</th><th>Wasooli</th></tr></thead><tbody>' +
      rep.days.map((d) => `<tr><td>${new Date(d.day).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</td><td>₹${R(d.sale)}</td>` +
        `<td>₹${R(d.purchase + d.expense)}</td><td>₹${R(d.collected)}</td></tr>`).join('') +
      '</tbody></table></div><button class="btn ghost" data-act="print">🖨️ Print / PDF</button>';
  } else if (ui.tab === 'cats') {
    const { thisM, lastM } = store.monthCompare();
    const max = Math.max(1, ...CATS.map((c) => Math.max(thisM.byCategory[c] || 0, lastM.byCategory[c] || 0)));
    p.innerHTML = '<p class="muted">Is mahine vs pichla poora mahina</p>' + CATS.filter((c) => thisM.byCategory[c] || lastM.byCategory[c]).map((c) => {
      const now = thisM.byCategory[c] || 0, last = lastM.byCategory[c] || 0;
      const hot = last > 0 && now > last * 1.3;
      return `<div class="bar ${hot ? 'hot' : ''}"><div class="bl"><span>${c}</span><b>₹${R(now)}</b><small>pichla ₹${R(last)}${hot ? ` · ${Math.round((now / last - 1) * 100)}% zyada` : ''}</small></div>` +
        `<div class="track"><i style="width:${(now / max) * 100}%"></i><u style="width:${(last / max) * 100}%"></u></div></div>`;
    }).join('');
  }
}

function renderExamples() {
  $('#examples').innerHTML = EXAMPLES[ui.book].map((x) => `<button type="button" class="chip ex">${esc(x)}</button>`).join('');
}

function renderBook() {
  document.querySelectorAll('#bookSwitch button').forEach((b) => b.classList.toggle('on', b.dataset.book === ui.book));
  document.querySelectorAll('#bookSwitch button').forEach((b) => b.setAttribute('aria-selected', b.dataset.book === ui.book));
  $('#typeInput').placeholder = ui.book === 'ghar' ? 'Ya likhiye: momos 200, auto 80' : 'Ya likhiye: Ramesh ko 500 udhaar';
  $('#shopName').textContent = ui.book === 'ghar' ? 'ghar ka kharcha' : store.state.shopName;
}

function renderAll() { renderBook(); renderSummary(); renderPanel(); renderExamples(); }

let toastTimer;
function toast(text, withUndo = false) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(text)}</span>${withUndo ? '<button data-act="undo">Undo</button>' : ''}`;
  t.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), 5000);
}

/* ------------------------------ button pad (no-voice fallback) ------------------------------ */
let padState = null;
function openPad() {
  stopSpeaking();
  padState = { step: 'intent', entry: { text: '(button)', book: ui.book, items: [], person: null, amount: null, mode: null, splits: null, source: 'pad' }, digits: '' };
  renderPad();
  $('#pad').classList.remove('hidden');
}
function closePad() { $('#pad').classList.add('hidden'); padState = null; }

function renderPad() {
  const s = padState;
  const e = s.entry;
  let body = '';
  if (s.step === 'intent') {
    const opts = ui.book === 'dukaan' ? ['sale', 'credit_given', 'payment_received', 'purchase', 'expense'] : ['expense', 'credit_given', 'payment_received'];
    body = `<h3>Kya likhna hai?</h3><div class="grid">${opts.map((k) => `<button class="big" data-pad="intent" data-v="${k}"><span>${ICON[k]}</span>${LABEL[k]}</button>`).join('')}</div>`;
  } else if (s.step === 'amount') {
    body = `<h3>${ICON[e.intent]} ${LABEL[e.intent]}: kitne rupaye?</h3><div class="display">₹${s.digits ? R(Number(s.digits)) : '0'}</div><div class="keys">` +
      ['1', '2', '3', '4', '5', '6', '7', '8', '9', '00', '0', '⌫'].map((k) => `<button data-pad="key" data-v="${k}">${k}</button>`).join('') +
      `</div><button class="btn yes wide" data-pad="next" ${s.digits && Number(s.digits) > 0 ? '' : 'disabled'}>Aage ➜</button>`;
  } else if (s.step === 'person') {
    body = `<h3>Kiska?</h3><div class="grid names">${store.customers().map((c) => `<button class="big sm" data-pad="person" data-v="${c.id}">${esc(c.name)}</button>`).join('')}</div>` +
      '<form class="inline" data-form="padperson"><input placeholder="Naya naam" aria-label="Naya naam"><button class="btn yes">OK</button></form>';
  } else if (s.step === 'category') {
    body = `<h3>Kis cheez pe?</h3><div class="grid">${CATS.map((c) => `<button class="big sm" data-pad="cat" data-v="${c}">${c}</button>`).join('')}</div>`;
  } else if (s.step === 'mode') {
    body = '<h3>Kaise?</h3><div class="grid two"><button class="big" data-pad="mode" data-v="cash"><span>💵</span>Cash</button>' +
      '<button class="big" data-pad="mode" data-v="upi"><span>📱</span>UPI / Paytm</button></div>';
  }
  $('#pad').innerHTML = `<div class="sheet-in"><div class="card-head"><b>🔢 Button se likhiye</b><button class="x" data-pad="close" aria-label="Band karo">✕</button></div>${body}</div>`;
}

function padNext() {
  const s = padState, e = s.entry;
  if (s.step === 'intent') s.step = 'amount';
  else if (s.step === 'amount') s.step = ['credit_given', 'payment_received'].includes(e.intent) ? 'person' : e.intent === 'expense' && ui.book === 'ghar' ? 'category' : e.intent === 'credit_given' ? 'done' : 'mode';
  else if (s.step === 'person') s.step = e.intent === 'credit_given' ? 'done' : 'mode';
  else if (s.step === 'category') s.step = 'mode';
  else s.step = 'done';
  if (s.step === 'done') {
    const entry = s.entry;
    if (entry.category && !entry.items.length) entry.items = [{ name: entry.category, amount: entry.amount, category: entry.category }];
    closePad();
    lastViaVoice = false;
    confirmEntry(entry);
  } else renderPad();
}

/* ------------------------------ events ------------------------------ */
function bind() {
  $('#mic').addEventListener('click', () => startListening());
  $('#typeForm').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const v = $('#typeInput').value;
    $('#typeInput').value = '';
    handleText(v, false);
  });
  $('#examples').addEventListener('click', (ev) => {
    const b = ev.target.closest('.ex');
    if (b) { pending = null; ask = null; handleText(b.textContent, false); }
  });
  $('#padOpen').addEventListener('click', openPad);
  $('#bookSwitch').addEventListener('click', (ev) => {
    const b = ev.target.closest('button[data-book]');
    if (!b) return;
    ui.book = b.dataset.book; setPref('bolo.book', ui.book);
    cancelAll();
    renderAll();
  });
  $('#lang').value = ui.lang;
  $('#lang').addEventListener('change', (ev) => { ui.lang = ev.target.value; setPref('bolo.lang', ui.lang); });
  $('#resetDemo').addEventListener('click', () => {
    if (!confirm('Demo data wapas shuru se? Aapki entries hat jayengi.')) return;
    store.reset(); cancelAll(); closeCust(); renderAll();
    window.scrollTo(0, 0);
    showBriefing(false); // show the morning card again, as on a fresh day
    toast('✓ Demo data wapas aa gaya');
  });
  $('#clearAll').addEventListener('click', () => {
    if (!confirm('Sab kuch mita dein? Saare grahak, entries aur galla count hat jayenge. Yeh wapas nahi aayega.')) return;
    store.clearAll(); cancelAll(); closeCust(); renderAll();
    window.scrollTo(0, 0);
    toast('✓ Khata khaali. Ab boliye: "Naya grahak Raju"');
  });

  document.addEventListener('click', (ev) => {
    const a = ev.target.closest('[data-act]');
    if (!a) return;
    const act = a.dataset.act;
    if (act === 'yes') { stopSpeaking(); listening?.abort(); commit(); }
    else if (act === 'no') { stopSpeaking(); listening?.abort(); cancelAll('Theek hai, nahi likha. Phir se boliye.'); }
    else if (act === 'cancel' || act === 'close') { stopSpeaking(); listening?.abort(); cancelAll(); }
    else if (act === 'mode' && pending) { pending.mode = a.dataset.mode; pending.modeDefaulted = false; renderConfirm(); }
    else if (act === 'intent' && pending) { pending.intent = a.dataset.intent; if (pending.intent !== 'purchase' && pending.intent !== 'expense') pending.category = null; renderConfirm(); }
    else if (act === 'alt' && pending) { pending.amount = pending.bigCheck.alt; if (pending.items?.length === 1) pending.items[0].amount = pending.amount; pending.bigOk = true; pending.splits = null; confirmEntry(pending); }
    else if (act === 'opt' && ask) { stopSpeaking(); listening?.abort(); handleAnswer('', Number(a.dataset.i)); }
    else if (act === 'pick' && ask) {
      stopSpeaking(); listening?.abort();
      const c = store.customers()[Number(a.dataset.i)];
      ask.entry.person = { id: c.id, name: c.name };
      const entry = ask.entry; ask = null; route(entry);
    } else if (act === 'brief-speak') { lastViaVoice = false; say(briefingText()); }
    else if (act === 'cust-new') openCustomerForm();
    else if (act === 'cust-open') openCustomer(a.dataset.id);
    else if (act === 'undo') { doUndo(); $('#toast').classList.add('hidden'); }
    else if (act === 'print') window.print();
  });
  $('#tabs').addEventListener('click', (ev) => { const b = ev.target.closest('[data-tab]'); if (b) setTab(b.dataset.tab); });

  document.addEventListener('submit', (ev) => {
    const f = ev.target.closest('form[data-form]');
    if (!f) return;
    ev.preventDefault();
    if (f.dataset.form === 'cust') { if (cust) saveCustForm(f); return; }
    const v = f.querySelector('input').value.trim();
    if (!v) return;
    stopSpeaking(); listening?.abort();
    if (f.dataset.form === 'amount' && ask) handleAnswer(v, readAmount(v) != null ? readAmount(v) : null);
    else if (f.dataset.form === 'person' && ask) handleAnswer(v);
    else if (f.dataset.form === 'padperson' && padState) {
      const p = resolvePersonName(v, store.customers());
      padState.entry.person = p?.ambiguous ? p.candidates[0] : p;
      padNext();
    }
  });

  $('#pad').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-pad]');
    if (!b || !padState) return;
    const k = b.dataset.pad, v = b.dataset.v, s = padState;
    if (k === 'close') return closePad();
    if (k === 'intent') { s.entry.intent = v; padNext(); }
    else if (k === 'key') {
      if (v === '⌫') s.digits = s.digits.slice(0, -1);
      else if (s.digits.length < 8) s.digits = (s.digits + v).replace(/^0+/, '');
      s.entry.amount = Number(s.digits) || null;
      renderPad();
    } else if (k === 'next') padNext();
    else if (k === 'person') { const c = store.customer(v); s.entry.person = { id: c.id, name: c.name }; padNext(); }
    else if (k === 'cat') { s.entry.category = v; padNext(); }
    else if (k === 'mode') { s.entry.mode = v; padNext(); }
  });

  window.addEventListener('online', () => $('#netPill').classList.add('hidden'));
  window.addEventListener('offline', () => $('#netPill').classList.remove('hidden'));
  if (!navigator.onLine) $('#netPill').classList.remove('hidden');
  $('#cust').addEventListener('click', onCustClick);
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') { if (cust) closeCust(); else { closePad(); cancelAll(); } } });
}

bind();
renderAll();
checkAI();
// Morning briefing: shown once a day when the app opens (browsers only allow speech after a tap, so 🔊 Suno plays it).
{
  const today = new Date().toDateString();
  if (pref('bolo.briefDay', '') !== today) { setPref('bolo.briefDay', today); showBriefing(false); }
}
if (!canListen()) $('#hint').textContent = 'Voice ke liye Chrome kholiye. Tab tak neeche likh kar ya button se chalaiye.';
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('/sw.js').catch(() => {});

// Small hook so the demo can be driven from tests or the console.
window.bolo = { handleText, store };
