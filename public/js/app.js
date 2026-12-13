// Bolo app: the voice loop (speak -> read back -> "Sahi hai?" -> haan/nahi),
// follow-up questions, the button fallback, and the khata / record screens.
import { parse, transliterate, yesNo, readAmount, readMode, matchOption, readDirection, resolvePersonName, splitEntries, formatINR as R } from './parser.js';
import { createStore, createShops, partsOf, normalizePhone } from './store.js';
import { listenOnce, speak, stopSpeaking, canListen, isIOS, isNative, unlockAudio, canRecord, startRecorder, cloudTranscribe, setCloudVoice, rehear } from './speech.js';
import { toDevanagari } from './translit.js';
import { score, needsCloud, needsAI, needsMath, isSure, takeCloudCredit, cloudCreditLeft, recordCloudResult, cloudStats } from './hybrid.js';
// localStorage on the website, SQLite on the phone in the Android app (see storage.js).
import { storage } from './storage.js';
import { plugin } from './native.js';
import { misheardName, nameSpan, canLearn, applyLearned, fixHeard } from './learn.js';
import { readCommand, withOpenCustomer } from './commands.js';
import { drawParchi, parchiPdf } from './parchi.js';
import { isAiApp, hasKey, setKey, askOpenAI, MODEL } from './ai-direct.js';

// The API can live on another server (e.g. when the app itself is on GitHub Pages):
// <meta name="bolo-api" content="https://my-bolo-server.example/">. Empty = same server.
const API = document.querySelector('meta[name="bolo-api"]')?.content?.trim() || '';
const apiUrl = (p) => (API ? new URL(p, API.endsWith('/') ? API : `${API}/`).href : p);
// Cloud calls per phone per day, so one stuck mic can never run up the bill.
const CLOUD_STT_PER_DAY = 80;
const AI_PER_DAY = 100;
// Speak less (cost and time): short read-backs and a chime after saving. On by default.
const opt = { short: () => pref('bolo.short', '1') === '1', auto: () => pref('bolo.auto', '0') === '1' };

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Several shops can live on one phone; each has its own khata.
const shops = createShops(storage);
const store = createStore(storage, shops.keyOf(shops.active()));
const pref = (k, d) => { try { return storage.getItem(k) || d; } catch { return d; } };
const setPref = (k, v) => { try { storage.setItem(k, v); } catch { /* private mode */ } };

const ui = { book: pref('bolo.book', 'dukaan'), lang: pref('bolo.lang', 'hi-IN'), tab: 'home' };
let ai = { available: false, model: null, stt: false, tts: false };
let pending = null; // entry waiting for "Sahi hai?"
let ask = null; // follow-up question waiting for an answer
let queue = []; // entries said in one breath that still need a question, handled one after another
let handsFree = false; // rush mode: listen again after every entry, no tap needed
let hfQuiet = 0; // silent listens in a row while hands-free
let failures = 0;
let hearAgainUsed = false; // "Ek baar phir boliye" is asked at most once per sentence
let chromeMissedVoiced = 0; // Chrome heard nothing although the recording had speech
let lastViaVoice = false;
let listening = null;

const ICON = { sale: '💰', purchase: '📦', credit_given: '📒', payment_received: '🤝', expense: '🧾', income: '💵', cash_out: '📤', cash_in: '📥' };
const LABEL = { sale: 'Bikri', purchase: 'Kharida', credit_given: 'Udhaar diya', payment_received: 'Paise mile', expense: 'Kharcha', income: 'Aamdani',
  cash_out: 'Galle se nikale', cash_in: 'Galle mein dale' };
const CAT_WORD = { Food: 'khane', 'Food delivery': 'Zomato Swiggy', Travel: 'aane jaane', Bills: 'bills', Shopping: 'shopping', Groceries: 'ration', Health: 'dawai',
  Education: 'padhai', Staff: 'staff ki pagaar', Family: 'ghar walon', Other: 'baaki cheezon' };
const CATS = ['Food', 'Food delivery', 'Travel', 'Groceries', 'Bills', 'Shopping', 'Health', 'Education', 'Staff', 'Family', 'Other'];
const GALLA_ONLY = ['cash_out', 'cash_in']; // move cash in the drawer; not a sale or a spend
const EXAMPLES = {
  dukaan: ['Ramesh ko 460 udhaar diya', 'Sunita ne 200 Paytm kiye', 'Imran ke 500 cash aa gaye', 'Aaj 4500 ki bikri, 3000 cash 1500 PhonePe',
    'Tamatar 3 crate 1200', 'Galle mein kitna cash hona chahiye?', 'Kiska 15 din se zyada baaki hai?', 'Last wala hata do',
    'Naya grahak Raju', 'Sunita ka hisaab dikhao',
    'Galle mein 3150 hain', 'Din ka hisaab', 'Sunita ko 300 udhaar, Imran ne 500 diye', 'Aaj ka haal batao', 'Sunita wali entry 300 nahi 350 thi', 'Galle se 500 nikale', 'Backup bhejo'],
  ghar: ['Aaj ka haal batao','Aaj 500 ke momos khaye, Zomato pe 2k gaye aur auto ke 80', 'Petrol dedh hazaar', 'Is mahine khane pe kitna gaya?',
    'Is mahine Zomato pe kitna gaya?', 'Last wala hata do'],
};

const ctx = () => ({ mode: ui.book, customers: store.customers() });
const isMoney = (i) => ['sale', 'purchase', 'credit_given', 'payment_received', 'expense', 'income', 'cash_out', 'cash_in'].includes(i);

/* ------------------------------ speaking ------------------------------ */
async function say(text, { listen = false, cloud = 'auto' } = {}) {
  $('#hint').textContent = text;
  // Phone voice by default (free). Cloud voice only for the briefing, or if the phone has no Hindi voice.
  await speak(text, ui.lang, { cloud: ai.tts ? cloud : 'never' });

  // iPhone Safari only listens reliably after a tap, so there we wait for the mic button or Haan/Nahi.
  if (cardAway() && (pending || ask)) return; // moved to another screen: don't listen for an answer to a hidden card
  if (typing()) return; // the box was opened while Bolo was still talking
  if (listen && lastViaVoice && canListen() && (navigator.onLine || isNative()) && !isIOS()) startListening();
  else keepListening();
}

/* ------------------------------ hands-free (rush hour) ------------------------------ */
// After each entry Bolo listens again by itself. "Bas" / "ruko", a mic tap, or five silent listens (about 40 s) stop it.
const HF_STOP = /^\s*(bas|bas karo|band karo|band|ruko|ruk jao|stop|ho gaya|khatam|बस|रुको|बंद करो|थांबा)\s*[.!]?\s*$/i;
function keepListening() {
  if (!handsFree) return;
  setTimeout(() => { if (handsFree && !listening && !pending && !ask && !queue.length) startListening(); }, 450);
}
function setHandsFree(on, msg) {
  handsFree = on; hfQuiet = 0;
  const b = $('#handsFree');
  b.setAttribute('aria-pressed', on); b.classList.toggle('on', on);
  b.innerHTML = `🔁 Lagataar sunna: <b>${on ? 'chalu' : 'band'}</b>`;
  if (on) { lastViaVoice = true; say(msg || 'Lagataar sunna chalu. Ek ke baad ek boliye. Rokna ho toh "bas" boliye.'); }
  else { listening?.abort(); if (msg) { lastViaVoice = false; say(msg); } }
}

/* ------------------------------ what was heard, open to correction ------------------------------ */
// The sentence Bolo acted on stays above the card until it is saved. Tap it, fix the wrong word, and it is
// read again as if said that way. The recognizer's other guesses are offered too: often one of them is right.
let heard = null; // { text, alts, logId, edit }
let corrected = null; // { from, to } or { phrase }: a correction not yet confirmed with "haan"
/** After the "haan": remember how this name sounds to the recognizer (learn.js). */
function learnFrom(fix, personId) {
  corrected = null;
  const c = fix && personId && store.customer(personId);
  if (!c) return;
  const phrase = fix.phrase || misheardName(fix.from, fix.to, c.name);
  if (!phrase || !canLearn(phrase, store.customers(), c.id)) return;
  store.learnName(c.id, phrase);
  setTimeout(() => toast(`🧠 Yaad rakha: “${phrase}” matlab ${c.name}`), 1800);
}
function setHeard(text, alts = [], logId = null) {
  heard = text ? { text, alts: [...new Set(alts)].filter((a) => a && a !== text).slice(0, 3), logId, edit: false } : null;
  if (heard) cardHere();
  renderHeard();
}
/** Bolo AI only: who worked out the meaning of this sentence. (The words themselves always come from the phone.) */
function byLine() {
  if (!ai.direct) return '';
  const [kind, text] = {
    asking: ['ai wait', '✨ AI soch raha hai…'],
    ai: ['ai', `✨ AI ne samjha · ${((heard.ms || 0) / 1000).toFixed(1)} second`],
    offline: ['', '📱 Internet nahi, AI se nahi poocha'],
    failed: ['', '📱 AI se poocha, madad nahi mili'],
  }[heard.by] || ['', '📱 Phone ne samjha · bina AI'];
  return `<div class="by ${kind}" role="status">${text}</div>`;
}
function setBy(by, ms = 0) {
  if (!heard) return;
  Object.assign(heard, { by, ms });
  renderHeard();
  if (!heard.logId) return;
  const log = heardLog(), x = log.find((h) => h.id === heard.logId);
  if (x) { x.by = by; if (ms) x.ms = ms; try { storage.setItem(HEARD_KEY, JSON.stringify(log)); } catch { /* storage full */ } }
}
function renderHeard() {
  const el = $('#heard');
  el.classList.toggle('hidden', !heard);
  document.body.classList.toggle('has-heard', !!heard);
  if (!heard) { el.innerHTML = ''; return; }
  el.innerHTML = heard.edit
    ? `<form data-form="heard"><label for="heardIn">Galat shabd theek kijiye</label><textarea id="heardIn" rows="2" enterkeyhint="done" autocomplete="off">${esc(heard.text)}</textarea>` +
      (heard.alts.length ? `<div class="alts"><small>Ya aapne yeh bola?</small>${heard.alts.map((a, i) => `<button type="button" class="chip" data-act="heard-alt" data-i="${i}">${esc(a)}</button>`).join('')}</div>` : '') +
      '<div class="actions"><button class="btn yes">✓ Theek hai</button><button type="button" class="btn no" data-act="heard-close">Rehne do</button></div></form>'
    : `<button type="button" class="heardrow" data-act="heard-edit"><span><small>Maine suna</small>“${esc(heard.text)}”</span><b>✏️ Theek karo</b></button>${byLine()}`;
}
/** Stop talking, listening and any auto-save: the shopkeeper is correcting something by hand. */
function holdForEdit() { clearAuto(); $('#card .autonote')?.remove(); stopSpeaking(); listening?.abort(); }
function editHeard() {
  if (!heard) return;
  holdForEdit();
  heard.edit = true;
  renderHeard();
  const box = $('#heardIn');
  box.focus();
  box.setSelectionRange(box.value.length, box.value.length);
}
/** Read the corrected sentence from the start. Nothing from the wrong reading is kept. */
function resubmit(text) {
  const v = String(text || '').trim();
  if (!v) return;
  const from = heard?.text;
  if (heard?.logId) {
    const log = heardLog(), x = log.find((h) => h.id === heard.logId);
    if (x) { x.fixed = v; try { storage.setItem(HEARD_KEY, JSON.stringify(log)); } catch { /* storage full */ } }
  }
  holdForEdit();
  pending = null; ask = null; queue = []; failures = 0;
  renderCard(null);
  lastViaVoice = false;
  const done = handleCommand(v);
  corrected = from ? { from, to: v } : null;
  return done;
}
/** The amount or the name on the card, tapped: a box in its place. */
function editField(field) {
  const e = pending;
  if (!e) return;
  holdForEdit();
  const at = $(`#card [data-act="edit-${field}"]`);
  const value = field === 'amount' ? e.amount : e.person?.name || '';
  at.outerHTML = `<form class="inline" data-form="pend-${field}"><input ${field === 'person' ? 'list="custNames" maxlength="40"' : 'inputmode="decimal"'} value="${esc(value)}" autocomplete="off" aria-label="${{ amount: 'Rakam', person: 'Naam' }[field]}"><button class="btn yes">OK</button></form>` +
    (field === 'person' ? `<datalist id="custNames">${store.customers().map((c) => `<option value="${esc(c.name)}">`).join('')}</datalist>` : '');
  const box = $(`#card [data-form="pend-${field}"] input`);
  box.focus(); box.select();
}
/** Is a correction being typed? Then the mic must stay off, or a noise could answer for the shopkeeper. */
const typing = () => !!$('#heardIn') || !!$('#card form[data-form^="pend-"]');
/**
 * "Haan" with a box still open means "yes, with what I typed". Returns false when it can't be saved yet:
 * a bad value, two customers with that name, or a whole sentence that has to be read again first.
 */
function takeTyped() {
  const f = $('#card form[data-form^="pend-"]');
  if (f) {
    const field = f.dataset.form.slice(5);
    if (!setField(field, f.querySelector('input').value)) return false;
    if (pending.candidates?.length) { route(pending); return false; }
    return true;
  }
  const box = $('#heardIn');
  if (box && heard && box.value.trim() && box.value.trim() !== heard.text) { resubmit(box.value); return false; }
  return true;
}
function saveField(field, value) {
  if (!pending || !setField(field, value)) return;
  if (pending.kind !== 'customer') return route(pending);
  renderCustomerConfirm();
  return say(customerReadback(pending), { listen: true });
}
/** Put a typed value on the waiting card. Returns false, with a message, if it can't be used. */
function setField(field, value) {
  const e = pending;
  lastViaVoice = false;
  // A name Bolo made up from what it heard, replaced by the real one. A known customer picked by mistake teaches nothing.
  if (field === 'person' && e.person?.isNew && heard) { const phrase = nameSpan(heard.text); if (phrase) corrected = { phrase }; }
  if (e.kind === 'customer') {
    const name = resolvePersonName(value, [])?.name;
    if (!name) { toast('Naam likhiye.'); return false; }
    e.person = { ...e.person, name };
    return true;
  }
  if (field === 'amount') {
    const a = readAmount(value);
    if (!(a > 0)) { toast('Sahi rakam likhiye.'); return false; }
    e.amount = a; e.bigOk = true;
    if (e.splits) { e.splits = null; e.mode = 'cash'; }
    if (e.items?.length === 1) e.items[0].amount = a;
    return true;
  }
  const p = resolvePersonName(value, store.customers());
  if (!p?.name && !p?.ambiguous) { toast('Naam likhiye.'); return false; }
  if (p.ambiguous) { e.person = null; e.candidates = p.candidates; } else { e.person = p; e.candidates = null; }
  return true;
}

function showLive(text) { $('#live').textContent = text ? `“${text}”` : ''; }

/* ------------------------------ input ------------------------------ */
async function handleText(raw, viaVoice, alts = [], recording = null, source = null) {
  const known = (t) => applyLearned(fixHeard(t), store.customers());
  let text = known(String(raw || '').trim());
  if (!text) return;
  alts = alts.map(known);
  lastViaVoice = viaVoice;
  if (parchi) closeParchi(); // the next answer comes up underneath it
  if (pending || ask) cardHere(); // never act on a card that is out of sight
  // A yes/no reply: if Chrome's first guess isn't one, another guess may be ("haan" heard as "han ji").
  if ((pending || ask) && !yesNo(text).answer) text = alts.find((a) => yesNo(a).answer) || text;
  // Still not a yes/no while Bolo waits for one: let the cloud hear the same audio.
  if (pending && !yesNo(text).answer && recording) {
    const ct = await cloudHear(recording);
    if (ct && yesNo(ct).answer) text = ct;
  }
  // On the phone: the same audio again, choosing only among the answers Bolo is waiting for.
  if (viaVoice && (pending || ask?.q.options) && !replyMakesSense(text)) {
    const t = await rehear(pending ? YES_NO : ask.q.options.flatMap((o) => o.split(/\s+/)).map((o) => toDevanagari(o)));
    logHeard(text, alts, { intent: 'reply' }, t ? `rehear: ${t}` : 'reply');
    if (pending ? yesNo(t).answer : ask && t && matchOption(t, ask.q.options) >= 0) text = t;
  }
  showLive(text);
  if (viaVoice) hfQuiet = 0;
  if ((pending || ask) && readCommand(text, commandCtx())?.do === 'who') return answerWho();
  if (handsFree && !pending && !ask && HF_STOP.test(text)) return setHandsFree(false, 'Theek hai, lagataar sunna band.');
  if (pending) return handleConfirmReply(text);
  if (ask) return handleAnswer(text);
  return handleCommand(text, alts, recording, source);
}

const YES_NO = ['हाँ', 'हां', 'हाँ सही है', 'सही', 'सही है', 'हाँ जी', 'ठीक है', 'बिल्कुल सही', 'हाँ लिख दो', 'नहीं', 'ना', 'नहीं नहीं', 'गलत', 'गलत है', 'रहने दो'];
/**
 * Is this reply usable as it is? Longer replies always are: they are a correction or a new sentence. Only one or two
 * words that mean nothing here ("काफी" for "sahi") are worth hearing again, so a stray word can't turn into a "haan".
 */
function replyMakesSense(text) {
  if (yesNo(text).answer || text.trim().split(/\s+/).length > 2) return true;
  if (ask) return matchOption(text, ask.q.options) >= 0 || !!readDirection(text);
  if (WANTS_EDIT.test(text) || HF_STOP.test(text) || readAmount(text) != null || readMode(text) || readCommand(text, commandCtx())) return true;
  const r = parse(text, ctx());
  return r.intent !== 'unclear' || !!r.person?.id || !!r.candidates;
}

/** Send recorded audio to cloud speech-to-text (within the daily cap). Returns text or null. */
async function cloudHear(recording) {
  if (!ai.stt || !recording?.voiced) return null;
  if (!takeCloudCredit(storage, 'stt', CLOUD_STT_PER_DAY).ok) return null;
  setBusy(true, 'Dhyan se sun raha hoon…');
  const t = await cloudTranscribe(apiUrl('api/stt'), recording, { lang: ui.lang, names: store.customers().map((c) => c.name) });
  setBusy(false);
  return t;
}

async function handleCommand(text, alts = [], recording = null, source = null) {
  // With a customer's page open, "iska naam badlo" / "isko 500 udhaar" means that customer.
  if (cust?.id && store.customer(cust.id)) {
    const { name } = store.customer(cust.id);
    text = withOpenCustomer(text, name); alts = alts.map((a) => withOpenCustomer(a, name));
  }
  setHeard(text, alts);
  corrected = null;
  const cmd = readCommand(text, commandCtx());
  if (cmd) return runCommand(cmd);
  let r = parse(text, ctx());
  let best = text;
  // Chrome gives several readings of what it heard; keep the one the parser understands best.
  // A reading that names a known customer beats one that invents a new name ("Imran" vs "in Ram").
  for (const a of alts) {
    if (a === text) continue;
    const r2 = parse(a, ctx());
    if (score(r2) > score(r) + 0.04) { r = r2; best = a; showLive(a); setHeard(a, [text, ...alts]); }
  }
  // The first guess was not a money sentence: another guess may be an app command ("khata kholo" heard as "khata khola").
  if (r.intent === 'unclear') {
    for (const a of alts) { const c = readCommand(a, commandCtx()); if (c) { showLive(a); setHeard(a, [text, ...alts]); return runCommand(c); } }
  }
  source ||= lastViaVoice ? 'chrome' : 'typed';
  // Hybrid: only when Chrome's reading looks wrong, the same audio goes to cloud speech-to-text.
  if (lastViaVoice && needsCloud(r, { customers: store.customers(), stats: cloudStats(storage) })) {
    if (recording) {
      const ct = await cloudHear(recording);
      if (ct) {
        const r2 = parse(ct, ctx());
        const won = score(r2) > score(r);
        recordCloudResult(storage, won);
        if (won) { r = r2; best = ct; source = 'cloud'; showLive(ct); setHeard(ct, [text, ...alts]); }
      }
    } else if (source === 'chrome' && ai.stt && canRecord() && !hearAgainUsed) {
      // This phone can't record while Chrome listens: ask once to repeat, and send that to the cloud.
      hearAgainUsed = true;
      await say('Theek se sunai nahi diya. Ek baar phir boliye.');
      return cloudListen();
    }
  }
  hearAgainUsed = false;
  if (lastViaVoice) { r.logId = logHeard(best, alts, r, source); if (heard) heard.logId = r.logId; }
  // Several entries in one breath: "Sunita ko 300 udhaar, Imran ne 500 diye aur chai 20 kharcha".
  const many = splitEntries(best, ctx());
  if (many) return startMany(many.map((x) => ({ ...x.result, logId: r.logId })));
  // Spoken input is messier than typed, so it goes to the AI sooner.
  // AI only when the offline parser can't build the entry itself (most sentences never reach it).
  const math = ai.direct && isMoney(r.intent) && needsMath(best);
  if ((needsAI(r) || math) && ai.available && takeCloudCredit(storage, 'ai', AI_PER_DAY).ok) {
    setBusy(true);
    if (ai.direct) setBy('asking');
    const t0 = Date.now();
    const a = await aiParse(best);
    setBusy(false);
    if (a && (math ? isMoney(a.intent) && a.amount > 0 && a.confidence >= 0.7 : (a.confidence ?? 0) > r.confidence)) { a.logId = r.logId; r = a; }
    if (ai.direct) setBy(r.source === 'ai' ? 'ai' : navigator.onLine ? 'failed' : 'offline', Date.now() - t0);
  } else if (ai.direct && (needsAI(r) || math)) setBy(navigator.onLine ? 'failed' : 'offline');
  // Bolo AI without internet: a price for each is not the total, so ask for it rather than read back a wrong one.
  if (math && r.source !== 'ai') r = { ...r, amount: null, splits: null, question: { type: 'amount', text: 'Kitne rupaye?' } };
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
  if (r.intent === 'parchi') return r.candidates?.length ? askQuestion(r, needQuestion(r)) : doParchi(r);
  if (r.intent === 'cash_count') return doCashCount(r);
  if (r.intent === 'opening') return doOpening(r.amount);
  if (r.intent === 'backup') return showBackup();
  if (r.intent === 'fix') return r.candidates?.length ? askQuestion(r, needQuestion(r)) : doFix(r);
  if (r.intent === 'customer') return r.candidates?.length ? askQuestion(r, needQuestion(r)) : doCustomer(r);
  const q = needQuestion(r);
  if (q) return askQuestion(r, q);
  if (!isMoney(r.intent)) return notUnderstood();
  return confirmEntry(r);
}

function notUnderstood() {
  failures++;
  // The sentence is open for correction right away; the button screen is one tap below it.
  renderCard('<p class="say">Samajh nahi aaya. Upar galat shabd theek kijiye, ya phir se boliye.</p><button class="linkbtn" data-act="pad">🔢 Button se likhiye</button>');
  if (heard) { heard.edit = true; renderHeard(); }
  return say(failures >= 2 ? 'Samajh nahi aaya. Likh kar theek kar dijiye, ya button se likhiye.'
    : ui.book === 'ghar' ? 'Samajh nahi aaya. Aise boliye: momos pe 200 kharch kiye.' : 'Samajh nahi aaya. Aise boliye: Ramesh ko 500 udhaar diya.');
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
  // A new command while Bolo waits for an answer ("khata kholo") is a change of mind, not an answer.
  const cmd = optionIndex == null && readCommand(text, commandCtx());
  if (cmd) return runCommand(cmd);
  if (ask.q.take && (optionIndex != null || yesNo(text).answer !== 'no')) {
    const { q } = ask;
    ask = null;
    if (q.take(text, optionIndex)) return;
    ask = { entry: { amount: null }, q, tries: 1 };
    renderAsk();
    return say(`Samjha nahi. ${q.text}`, { listen: true });
  }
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

function cancelAll(msg, { keepHeard = false } = {}) {
  clearAuto();
  if (!keepHeard) setHeard(null); // after a "nahi" it stays, so the mistake can be fixed instead of said again
  pending = null; ask = null; queue = [];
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
  } else if (GALLA_ONLY.includes(e.intent)) {
    const after = store.galla() + (e.intent === 'cash_in' ? e.amount : -e.amount);
    s = `${e.intent === 'cash_in' ? 'Galle mein' : 'Galle se'} ${amt} rupaye ${e.intent === 'cash_in' ? 'dale' : 'nikale'}. Galle mein ${R(after)} hone chahiye.`;
  } else if (e.intent === 'income') {
    s = `${e.category === 'Salary' ? 'Salary' : 'Aamdani'} ${amt} rupaye aayi, ${modeWords(e)}.`;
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

/** The spoken read-back when "Chhote jawab" is on: just the facts. The card still shows the full sentence. */
function shortReadback(e) {
  const amt = R(e.amount);
  const how = e.splits?.length ? `, ${e.splits.map((x) => `${R(x.amount)} ${x.mode === 'upi' ? 'UPI' : 'cash'}`).join(' ')}` : e.mode === 'upi' ? ' UPI' : '';
  const what = {
    credit_given: () => `${e.person?.name}, ${amt} udhaar`,
    payment_received: () => `${e.person?.name} se ${amt}${how}`,
    sale: () => `Bikri ${amt}${how}`,
    purchase: () => `Kharida ${amt}`,
    income: () => `Aamdani ${amt}`,
    cash_out: () => `Galle se ${amt} nikale`,
    cash_in: () => `Galle mein ${amt} dale`,
  }[e.intent]?.() || (e.items?.length === 1 && e.items[0].name ? `${e.items[0].name} ${amt}` : `Kharcha ${amt}`);
  return `${what}.${e.bigCheck ? ` ${amt} ya ${R(e.bigCheck.alt)}?` : ''} Sahi?`;
}

let autoTimer = null;
function clearAuto() { clearTimeout(autoTimer); autoTimer = null; $('#card .autobar')?.remove(); }

/** Fill in the book, the cash/UPI default and the "is this amount too big?" check. */
function prepEntry(e) {
  e.book = ui.book;
  if (GALLA_ONLY.includes(e.intent)) { e.mode = 'cash'; e.splits = null; e.person = null; }
  if (!e.splits?.length && !['cash', 'upi'].includes(e.mode) && e.intent !== 'credit_given') { e.mode = 'cash'; e.modeDefaulted = true; }
  if (e.intent === 'credit_given') e.mode = null;
  const usual = store.usualAmount(ui.book);
  e.bigCheck = e.intent !== 'income' && !GALLA_ONLY.includes(e.intent) && usual && e.amount >= 10 * usual && e.amount >= 5000 && !e.bigOk ? { alt: Math.round(e.amount / 10) } : null;
  return e;
}

/* ------------------------------ several entries in one breath ------------------------------ */
/**
 * The complete ones are read back together and saved with one "haan". Any that need a question
 * (which Ramesh? which way?) or look too big are asked one by one afterwards.
 */
function startMany(list) {
  const ready = [], later = [];
  for (const e of list) {
    if (isMoney(e.intent) && !needQuestion(e) && !prepEntry(e).bigCheck) ready.push(e); else later.push(e);
  }
  queue = later;
  if (ready.length < 2) { queue = [...ready, ...later].slice(1); return route([...ready, ...later][0]); }
  pending = { kind: 'multi', entries: ready };
  ask = null;
  clearAuto();
  const lines = ready.map((e) => shortReadback(e).replace(/ Sahi\?$/, ''));
  renderCard(`<div class="card-head"><span class="badge">🧾 ${ready.length} entries</span><button class="x" data-act="cancel" aria-label="Band karo">✕</button></div>` +
    `<ol class="multi">${ready.map((e, i) => `<li><span>${ICON[e.intent] || '🧾'}</span> ${esc(lines[i])}</li>`).join('')}</ol>` +
    (later.length ? `<p class="muted">Iske baad ${later.length} aur: ${later.map((e) => esc(e.person?.name || e.candidates?.[0]?.name || LABEL[e.intent] || 'entry')).join(', ')} (ek sawaal poochhunga)</p>` : '') +
    '<div class="actions"><button class="btn yes" data-act="yes">✓ Haan, sab sahi</button><button class="btn no" data-act="no">✗ Nahi</button></div>');
  say(`${ready.length} entries. ${lines.join('. ')}. Sahi hai?`, { listen: true });
}

function commitMany() {
  const saved = pending.entries.map((e) => store.add(e));
  pending = null;
  failures = 0;
  renderAll();
  toast(`✓ ${saved.length} entries likh di`, true);
  const parchi = saved.filter((e) => e.personId && (e.intent === 'credit_given' || e.intent === 'payment_received'));
  // Parchi buttons for those with a number; one short line for those without (tap a name to add it).
  const withNo = parchi.filter((e) => store.customer(e.personId)?.phone);
  const noNum = parchi.filter((e) => !store.customer(e.personId)?.phone);
  showInfo('✓', `Likh diya: ${saved.map(describe).join(' / ')}`, withNo.map(parchiButton).join('') + noNum.map(parchiOpener).join('') +
    (noNum.length ? `<p class="muted">Number nahi hai: ${noNum.map((e) => `<button class="linkbtn" data-act="cust-open" data-id="${e.personId}">${esc(store.customer(e.personId).name)}</button>`).join(', ')}. Naam dabakar number jodiye.</p>` : ''));
  return say(`Likh diya, ${saved.length} entries.`);
}

/** After a save, the next entry from the same sentence, if any. */
function nextInQueue() {
  if (!queue.length || pending || ask) return;
  route(queue.shift());
}

function confirmEntry(e) {
  prepEntry(e);
  pending = e;
  ask = null;
  clearAuto();
  renderConfirm();
  const auto = opt.auto() && isSure(e);
  if (auto) $('#card').insertAdjacentHTML('beforeend', '<div class="autobar" aria-hidden="true"><i></i></div><p class="muted autonote">⚡ 3 second mein apne aap save. Rokna ho toh "nahi" boliye ya ✗ dabaiye.</p>');
  say(opt.short() ? shortReadback(e) : readback(e), { listen: true }).then(() => {
    // Sure entries save themselves after 3 seconds unless the shopkeeper says "nahi" or taps ✗.
    if (auto && pending === e) {
      $('#card .autobar')?.classList.add('run');
      autoTimer = setTimeout(() => { if (pending === e) { listening?.abort(); commit(); } }, 3000);
    }
  });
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

const NOT_WRITTEN = 'Theek hai, nahi likha. Upar theek kijiye, ya phir se boliye.';
const WANTS_EDIT = /^\s*((isko|ise|इसको|इसे)\s+)?(edit|badlo|badal do|sudharo|theek karo|thik karo|एडिट|बदलो|बदल दो|सुधारो|ठीक करो)(\s+(karo|kar do|करो|कर दो))?\s*[.!]?\s*$/i;
function handleConfirmReply(text) {
  const yn = yesNo(text);
  if (yn.answer === 'yes') return commit();
  if (WANTS_EDIT.test(text)) { editHeard(); return say('Galat shabd theek kijiye.'); }
  // "Nahi, Suresh" on a new customer's card: that is the name.
  if (pending.kind === 'customer' && pending.op === 'add' && yn.answer === 'no' && yn.rest) return saveField('person', yn.rest);
  // A stray word is not a reason to throw the card away: keep it and ask again.
  if (!replyMakesSense(text)) {
    pending.unheard = (pending.unheard || 0) + 1;
    return say(pending.unheard < 3 ? 'Haan ya nahi boliye.' : 'Haan ya Nahi ka button dabaiye.', { listen: pending.unheard < 3 });
  }
  if (pending.kind === 'customer' || pending.kind === 'fix' || pending.kind === 'multi' || pending.kind === 'app') {
    if (yn.answer === 'no') return cancelAll(pending.kind === 'multi' ? 'Theek hai, kuch nahi likha. Ek ek karke boliye.' : 'Theek hai, kuch nahi badla.', { keepHeard: true });
    pending = null;
    return handleCommand(text);
  }
  if (yn.answer === 'no') {
    if (yn.rest && applyFix(pending, yn.rest)) return route(pending);
    cancelAll(NOT_WRITTEN, { keepHeard: true });
    return;
  }
  const cmd = readCommand(text, commandCtx()); // "Sunita ko dhoondo" must not turn this entry into Sunita's
  if (cmd) return runCommand(cmd);
  if (applyFix(pending, text)) {
    if (text.trim().split(/\s+/).length > 3) setHeard(text); // a whole new sentence, not just "600"
    return route(pending);
  }
  pending = null;
  return handleCommand(text);
}

function commit() {
  if (!pending || !takeTyped()) return;
  clearAuto();
  setHeard(null); // saved: from here the entry itself is what gets changed
  if (pending.kind === 'customer') return commitCustomer();
  if (pending.kind === 'fix') return commitFix();
  if (pending.kind === 'app') return commitApp();
  if (pending.kind === 'multi') { commitMany().then(nextInQueue); return; }
  labelHeard(pending);
  const e = store.add(pending);
  learnFrom(corrected, e.personId);
  pending = null;
  failures = 0;
  renderAll();
  toast(`✓ Likh diya: ${describe(e)}`, true);
  // "Chhote jawab": a chime instead of a spoken sentence after every save. Then the next entry, if one was said.
  const tell = (t) => { if (opt.short()) { chime(); $('#hint').textContent = t; nextInQueue(); keepListening(); } else say(t).then(nextInQueue); };
  if (e.personId && (e.intent === 'credit_given' || e.intent === 'payment_received')) {
    const c = store.customer(e.personId);
    showInfo('✓', `Likh diya: ${describe(e)}`, parchiButton(e));
    tell(opt.short() ? afterSave(e) : `${afterSave(e)} Parchi bhejne ka button neeche hai.`);
    return;
  }
  renderCard(null);
  tell(afterSave(e));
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
  if (GALLA_ONLY.includes(e.intent)) return `Likh diya. Galle mein ab ${R(store.galla())} hone chahiye.`;
  if (e.intent === 'income') { const m = store.totals(store.periodRange('month')[0], Infinity, 'ghar'); return `Likh diya. Is mahine aamdani ${R(m.income)}, kharcha ${R(m.expense)}.`; }
  if (e.book === 'ghar') return `Likh diya. Aaj ka kharcha ${R(t.expense)}.`;
  return 'Likh diya.';
}

function describe(e) {
  const p = e.personId ? store.customer(e.personId)?.name : null;
  const what = e.items?.filter((i) => i.name).map((i) => i.name).join(', ');
  const parts = [LABEL[e.intent] || e.intent, p, what, `₹${R(e.amount)}`].filter(Boolean);
  return parts.join(' · ');
}

/** Short "ting" and a buzz: saved. Free, and quicker than a spoken sentence. */
let chimeCtx = null;
function chime() {
  try {
    chimeCtx ||= new (window.AudioContext || window.webkitAudioContext)();
    const t = chimeCtx.currentTime;
    [880, 1320].forEach((hz, i) => {
      const o = chimeCtx.createOscillator(), g = chimeCtx.createGain();
      o.frequency.value = hz;
      g.gain.setValueAtTime(0.0001, t + i * 0.09);
      g.gain.exponentialRampToValueAtTime(0.25, t + i * 0.09 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.09 + 0.18);
      o.connect(g).connect(chimeCtx.destination);
      o.start(t + i * 0.09); o.stop(t + i * 0.09 + 0.2);
    });
  } catch { /* no audio */ }
  if (navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.(40);
}

/* ------------------------------ running the app by voice (commands.js) ------------------------------ */
const commandCtx = () => ({ customers: store.customers(), shops: shops.list(), book: ui.book, tab: ui.tab });

/** Yes/no before a change: the same card and the same "haan" as an entry. run() makes the change and returns what to say. */
function confirmApp({ badge, text, run, yes = '✓ Haan', body = '' }) {
  ask = null;
  pending = { kind: 'app', run };
  renderCard(`<div class="card-head"><span class="badge info">${badge}</span><button class="x" data-act="cancel" aria-label="Cancel">✕</button></div>` +
    `<p class="q">${esc(text)}</p>${body}` +
    `<div class="actions"><button class="btn yes" data-act="yes">${yes}</button><button class="btn no" data-act="no">✗ Nahi</button></div>`);
  say(text.replace(/₹/g, ''), { listen: true });
}
function commitApp() {
  const { run } = pending;
  pending = null;
  failures = 0;
  renderCard(null);
  const said = run();
  renderAll();
  if (said) { toast(said); say(said); }
}
/** A question answered by voice or a tap. take(text, optionIndex) returns false when the answer made no sense. */
function askApp(text, options, take) { askQuestion({ amount: null }, { type: options ? 'app-choose' : 'app-text', text, options, take }); }
/** Carry on with the one customer meant, asking "Kaunse Ramesh?" if there are several. */
function oneCustomer(list, next) {
  if (list.length === 1) return next(list[0]);
  const first = list[0].name.split(' ')[0];
  return askApp(`Kaunse ${first}? ${list.map((c) => c.name.split(' ').slice(1).join(' ') || c.name).join(' ya ')}?`, list.map((c) => c.name),
    (t, i) => { const k = i ?? matchOption(t, list.map((c) => c.name)); if (k < 0) return false; next(list[k]); return true; });
}
function closeSheets() { closeEntry(); closeCust(); closePad(); closeShops(); closeHelp(); closeParchi(); }
/** Open WhatsApp. From a voice "haan" a browser may block the new tab; then the button does it. */
function openWhatsApp(url) {
  if (isNative()) { location.href = url; return true; }
  return !!window.open(url, '_blank', 'noopener');
}
const SETTINGS = {
  short: ['Chhote jawab', (on) => { setPref('bolo.short', on ? '1' : '0'); $('#optShort').checked = on; }],
  auto: ['Apne aap save', (on) => { setPref('bolo.auto', on ? '1' : '0'); $('#optAuto').checked = on; }],
};
// Everything that can be said, by kind. The "Kya kya bol sakte hain?" page; /how has the same list.
// ✋ = Bolo reads it back and waits for "haan".
const HELP = [
  ['✍️ Hisaab likhna', [
    ['📒', 'Udhaar diya', 'Kisi ne maal liya, paise baad mein dega', ['Sunita ko 300 udhaar diya ✋']],
    ['🤝', 'Paise mile', 'Grahak ne udhaar chukaya', ['Sunita ne 200 Paytm kiye ✋', 'Imran se 100 mile cash ✋']],
    ['💰', 'Bikri', 'Din ki bikri, cash aur UPI alag', ['Aaj 4500 ki bikri, 3000 cash 1500 PhonePe ✋']],
    ['📦', 'Maal kharida', 'Dukaan ke liye samaan', ['Tamatar 3 crate 1200 ✋']],
    ['🧾', 'Kharcha', 'Chai, bijli, helper...', ['Chai 20 kharcha ✋']],
    ['➕', 'Kai entries ek saath', '', ['Sunita ko 100 udhaar, Imran ne 50 diye aur chai 20 kharcha ✋']],
  ]],
  ['🧮 Galla', [
    ['🌅', 'Subah ka cash', '', ['Subah galle mein 2000 the']],
    ['📤', 'Nikala ya dala', 'Bikri ya kharcha nahi ginta', ['Galle se 500 nikale ✋', 'Galle mein 1000 dale ✋']],
    ['🧮', 'Gin kar milana', 'Batata hai kitna kam ya zyada hai', ['Galle mein 3150 hain', 'Galle mein kitna cash hona chahiye?']],
  ]],
  ['❓ Sawaal', [
    ['📊', 'Bikri aur kharcha', '', ['Aaj kitni bikri hui?', 'Is mahine kitna kharcha hua?', 'Aaj UPI pe kitna aaya?']],
    ['📒', 'Baaki', '', ['Kiska baaki hai?', 'Kiska 15 din se zyada baaki hai?', 'Sunita ka hisaab kya hai?', 'Kitne grahak hain?']],
    ['🌙', 'Poore din ka haal', '', ['Aaj ka haal batao', 'Din ka hisaab']],
  ]],
  ['✏️ Galti theek karna', [
    ['↩', 'Hatana, wapas lana', '', ['Last wala hata do', 'Hatai hui entry wapas lao ✋', 'Sunita wala 150 hata do ✋']],
    ['✏️', 'Badalna', '', ['Sunita wali entry 100 nahi 150 thi ✋', 'Last entry UPI kar do ✋', 'Last entry Imran ke naam karo ✋']],
  ]],
  ['👤 Grahak', [
    ['👤', 'Jodna, badalna, hatana', 'Mobile number likh kar ya contact se', ['Naya grahak Suresh ✋', 'Imran ka naam Imran Khan karo ✋', 'Imran ko Sunita mein jodo ✋', 'Sunita ka khata band karo ✋']],
    ['📖', 'Khata dekhna', 'Khata khula ho toh "isko 50 udhaar diya" bhi chalta hai', ['Sunita ka hisaab dikhao']],
  ]],
  ['📲 WhatsApp aur backup', [
    ['📲', 'Parchi, yaad dilana', 'Parchi PDF mein share hoti hai, yaad WhatsApp se. Bhejte hamesha aap hain', ['Imran ko parchi bhejo', 'Sunita ko yaad dilao ✋', 'Sabko yaad dilao']],
    ['💾', 'Backup', '', ['Backup bhejo']],
  ]],
  ['📱 Screen aur dhoondna', [
    ['📱', 'Kholna', '', ['Khata kholo', 'Kal ki entry dikhao', 'Pichle 7 din ki entry dikhao', 'Udhaar ki entry dikhao', 'Pichle mahine ka record dikhao', 'Wapas jao', 'Home par jao']],
    ['🔍', 'Dhoondna, chhantna', '', ['Sunita ko dhoondo', 'Tamatar dhoondo', 'Sirf baaki wale dikhao', 'Purana baaki pehle dikhao', 'Naam se lagao']],
  ]],
  ['⚙️ Dukaan aur settings', [
    ['🏪', 'Dukaan aur ghar', '', ['Ghar ka khata kholo', 'Dukaan ka khata kholo', 'Dukaan badlo', 'Nayi dukaan Gupta Store jodo ✋', 'Dukaan ka naam Sharma Store rakho ✋']],
    ['⚙️', 'Settings', '', ['Lagataar sunna chalu karo', 'Chhote jawab band karo', 'Auto save chalu karo']],
    ['🙋', 'Bolo ke baare mein', '', ['Bolo kya hai?', 'Aap kaun ho?', 'Aap kya karte ho?', 'Bolo kaise kaam karta hai?']],
  ]],
];
function openHelp() {
  $('#help').innerHTML = '<div class="sheet-in"><div class="card-head"><b>💬 Kya kya bol sakte hain?</b><button class="x" data-act="help-close" aria-label="Band karo">✕</button></div>' +
    '<p class="muted">Yeh udaharan hain, apne shabdon mein bhi bol sakte hain. ✋ matlab Bolo pehle poochhega, aap "haan" bolenge tabhi hoga. Kisi par tap karke likh sakte hain.</p>' +
    HELP.map(([title, kinds]) => `<section class="helpset"><h3>${title}</h3>${kinds.map(([icon, name, note, list]) =>
      `<div class="helpkind"><b>${icon} ${esc(name)}</b>${note ? `<small>${esc(note)}</small>` : ''}<div>${list.map((x) =>
        `<button type="button" class="chip" data-act="help-say" data-say="${esc(x.replace(' ✋', ''))}">${esc(x)}</button>`).join('')}</div></div>`).join('')}</section>`).join('') +
    '<p class="muted">Sirf button se: mic chalu karna, mobile number, backup wapas lana, dukaan hatana, aur poora khata mitana.</p></div>';
  $('#help').classList.remove('hidden');
  $('#help .sheet-in').scrollTop = 0;
}
function closeHelp() { $('#help').classList.add('hidden'); }

/** "Bolo kya hai?", "aap kaun ho?": a short answer about Bolo and this shop, at any moment. */
function answerWho() {
  const ghar = ui.book === 'ghar';
  const n = store.customers().length, due = store.dues().reduce((a, c) => a + c.balance, 0);
  const text = ghar
    ? 'Main Bolo hoon, aapke ghar ka bolne wala hisaab. Aap boliye, main kharcha aur aamdani likhta hoon, aur batata hoon paisa kahan gaya.'
    : `Main Bolo hoon, ${store.state.shopName} ka bolne wala khata. Aap boliye, main udhaar, jama, bikri, kharcha aur galla likhta hoon, aur batata hoon kiska kitna baaki hai.` +
      (n ? ` Abhi ${n} grahak hain${due > 0 ? `, aur ₹${R(due)} baaki hai` : ''}.` : '');
  const all = text + (isNative() ? ' Sab kuch isi phone par rehta hai, bina internet ke.' : '');
  const aloud = all.replace(/₹([\d,.]+)/g, '$1 rupaye');
  // An entry is waiting: answer, then go back to it. Nothing is lost.
  if (pending || ask) return say(`${aloud} Ab pehle wali baat: ${ask ? ask.q.text : 'sahi hai?'}`, { listen: true });
  failures = 0;
  setHeard(null);
  showInfo('🙋', all, '<div class="cbtns"><button class="btn yes sm" data-act="help">💬 Kya kya bol sakte hain?</button><a class="btn sm opt" href="how/index.html">💡 How it works</a></div>');
  return say(aloud);
}

function runCommand(c) {
  // A screen that opened needs no correcting; a change waiting for "haan", or a "nahi mila", does.
  queueMicrotask(() => { if (!pending && !ask && $('#card').classList.contains('hidden')) setHeard(null); });
  stopSpeaking();
  clearAuto();
  // "Wapas jao" with the button pad open closes the pad; any other command replaces it.
  if (c.do !== 'back') closePad();
  pending = null; ask = null; queue = []; failures = 0;
  renderCard(null);
  const go = (tab, text) => { closeSheets(); setTab(tab); return say(text); };
  const none = (text) => { showInfo('🔍', text); return say(text); };
  switch (c.do) {
    case 'help': closeSheets(); openHelp(); return say('Aap udhaar, jama, bikri, kharcha, galla aur grahak, sab bolkar likh sakte hain. Poori list screen par hai.');
    case 'who': return answerWho();
    case 'how': location.href = 'how/index.html'; return;
    case 'wipe': return none('Poora khata mitana bolkar nahi hota, taaki galti se na mite. Neeche ka button dabaiye.');
    case 'back': return say(globalThis.boloBack() ? 'Theek hai.' : 'Aap pehle se Bolo screen par hain.');
    case 'screen': {
      if (!tabsFor(ui.book).some(([k]) => k === c.tab)) return none('Yeh screen is khate mein nahi hai.');
      return go(c.tab, c.tab === 'home' ? 'Boliye.' : 'Khol diya.');
    }
    case 'book':
      if (ui.book !== c.book) { closeSheets(); setTab('home'); setBook(c.book); }
      return say(c.book === 'ghar' ? 'Ghar ka khata khul gaya.' : 'Dukaan ka khata khul gaya.');
    case 'khata': {
      if (ui.book !== 'dukaan') setBook('dukaan');
      Object.assign(view.khata, { q: '', show: c.show || 'all', sort: c.sort || view.khata.sort, limit: PAGE });
      const rows = khataRows(), n = { all: rows, due: rows.filter((x) => x.balance > 0), adv: rows.filter((x) => x.balance < 0), clear: rows.filter((x) => x.balance === 0) }[view.khata.show].length;
      return go('khata', c.sort ? 'Theek hai, lagaa diya.' : `${n} ${{ all: 'grahak', due: 'logon ka baaki hai', adv: 'logon ka advance jama hai', clear: 'logon ka hisaab saaf hai' }[view.khata.show]}.`);
    }
    case 'entries': {
      const kind = KINDS[ui.book].some(([k]) => k === c.kind) ? c.kind : 'all';
      Object.assign(view.entries, { q: '', period: c.period || 'all', kind: kind || 'all', limit: PAGE });
      const n = entriesShown().length;
      return go('entries', n ? `${n} entry mili.` : 'Is samay ki koi entry nahi.');
    }
    case 'search': {
      // Not a customer? Then it may be an item or an amount in the entries ("tamatar dhoondo" said on the Khata screen).
      const isCust = !c.q || khataRows().some((x) => found(c.q, x.name, x.phone));
      const where = ui.book === 'dukaan' && isCust ? c.where : 'entries';
      Object.assign(view[where], where === 'khata' ? { q: c.q, show: 'all', limit: PAGE } : { q: c.q, period: 'all', kind: 'all', limit: PAGE });
      const n = where === 'khata' ? khataRows().filter((x) => found(c.q, x.name, x.phone)).length : entriesShown().length;
      return go(where, !c.q ? 'Kya dhoondna hai?' : n ? `${n} ${where === 'khata' ? 'grahak mila' : 'entry mili'}.` : 'Kuch nahi mila.');
    }
    case 'more': {
      const v = view[ui.tab];
      const total = ui.tab === 'khata' ? khataRows().length : ui.tab === 'entries' ? entriesShown().length : 0;
      if (!v?.limit || v.limit >= total) return say('Bas itna hi hai.');
      v.limit += PAGE; fillList();
      return say('Aur dikha diye.');
    }
    case 'month': {
      if (ui.book !== 'dukaan') setBook('dukaan');
      let m = view.report.month;
      if (c.step) m = { last: -1, prev: m - 1, next: m + 1 }[c.step];
      else { m = c.month - new Date().getMonth(); if (m > 0) m -= 12; } // the latest November that has begun
      if (m > 0) return say('Yeh mahina abhi aaya nahi hai.');
      view.report.month = m;
      const at = new Date(); at.setDate(1); at.setMonth(at.getMonth() + m);
      const t = store.monthReport(at.getTime()).totals;
      return go('report', `${at.toLocaleString('en-IN', { month: 'long' })}: bikri ${R(t.sale)}, bachat ${R(t.sale - t.purchase - t.expense)}.`);
    }
    case 'setting':
      if (c.key === 'handsfree') return setHandsFree(c.on, c.on ? undefined : 'Lagataar sunna band.');
      SETTINGS[c.key][1](c.on);
      return say(`${SETTINGS[c.key][0]} ${c.on ? 'chalu' : 'band'}.`);
    case 'settings': closeSheets(); setTab('home'); $('#optShort').closest('section').scrollIntoView({ behavior: 'smooth' }); return say('Settings yahan hain.');
    case 'pad': closeSheets(); return openPad();
    case 'restore': {
      const t = store.state.trash?.[0];
      if (!t) return none('Wapas lane ke liye koi hatai hui entry nahi hai.');
      return confirmApp({ badge: '↩ Wapas lana', text: `${t.personName ? `${t.personName} ki ` : ''}${R(t.amount)} rupaye ki ${NOUN[t.intent]} entry wapas laoon?`,
        run: () => (store.restoreEntry(t.id).error ? 'Yeh entry nahi mili.' : 'Entry wapas aa gayi.') });
    }
    case 'entry-open': {
      const e = store.findEntries({ book: ui.book })[0];
      if (!e) return none('Abhi koi entry nahi hai.');
      openEntry(e.id);
      return say(`${LABEL[e.intent]}, ${R(e.amount)} rupaye.`);
    }
    case 'entry-fix': return c.whose.length ? oneCustomer(c.whose, (p) => entryFix(c, p)) : entryFix(c, null);
    case 'rename': return oneCustomer(c.who, (p) => {
      const ready = (name) => confirmApp({ badge: '✏️ Naam badalna', text: `${p.name} ka naam ${name} kar doon?`, run: () => {
        const r = store.updateCustomer(p.id, { name });
        return r.error ? custError(r) : `Naam badal diya: ${r.customer.name}.`;
      } });
      if (c.name) return ready(c.name);
      return askApp(`${p.name} ka naya naam boliye.`, null, (t) => {
        const name = resolvePersonName(t, [])?.name;
        if (!name) return false;
        ready(name); return true;
      });
    });
    case 'merge': return oneCustomer(c.from, (from) => oneCustomer(c.into.filter((x) => x.id !== from.id).length ? c.into.filter((x) => x.id !== from.id) : c.into, (into) => {
      if (from.id === into.id) return none('Dono naam ek hi grahak ke hain.');
      const bal = store.balance(from.id) + store.balance(into.id);
      return confirmApp({ badge: '🔀 Grahak jodna', text: `${from.name} ki ${store.entriesOf(from.id).length} entries ${into.name} mein chali jayengi, aur ${from.name} naam hat jayega. Yeh wapas nahi hoga. Sahi hai?`,
        body: `<p class="muted">Baad mein ${esc(into.name)}: ${balanceText(bal)}</p>`, yes: '🔀 Haan, jodo',
        run: () => { const r = store.mergeCustomers(from.id, into.id); return r.error ? custError(r) : `${r.moved} entries ${r.customer.name} mein jod di.`; } });
    }));
    case 'shops': {
      const others = shops.list().filter((s) => !s.active), names = others.map((s) => s.name);
      if (!others.length) { openShops(); return say('Abhi ek hi dukaan hai. Nayi ke liye boliye: nayi dukaan, phir naam.'); }
      return askApp(`Kaunsi dukaan? ${names.join(', ')}?`, names, (t, i) => {
        const k = i ?? matchOption(t, names);
        if (k < 0) return false;
        switchShop(others[k].id); return true;
      });
    }
    case 'shop-open': return c.id === shops.active() ? say(`${c.name} pehle se khuli hai.`)
      : confirmApp({ badge: '🏪 Dukaan', text: `${c.name} kholoon?`, run: () => { switchShop(c.id); return null; } });
    case 'shop-add': {
      if (!c.name) { openShops('add'); return say('Nayi dukaan ka naam likhiye.'); }
      return confirmApp({ badge: '🏪 Nayi dukaan', text: `Nayi dukaan ${c.name} banaoon? Uska khata khaali shuru hoga.`, run: () => {
        const r = shops.add(c.name);
        if (r.error) return SHOP_ERR[r.error];
        switchShop(r.shop.id);
        return null;
      } });
    }
    case 'shop-rename': {
      if (!c.name) { openShops('rename', shops.active()); return say('Naya naam likhiye.'); }
      return confirmApp({ badge: '🏪 Dukaan ka naam', text: `Dukaan ka naam ${c.name} kar doon?`, run: () => {
        const r = shops.rename(shops.active(), c.name);
        if (r.error) return SHOP_ERR[r.error];
        store.setShopName(r.shop.name);
        return `Dukaan ka naam ab ${r.shop.name} hai.`;
      } });
    }
    default: return notUnderstood();
  }
}

/** "Last entry UPI kar do", "Sunita wali entry Imran ke naam karo": how an entry was filed, not its amount. */
function entryFix(c, person) {
  const e = (ent && c.last && store.entry(ent.id)) || store.findEntries({ personId: person?.id || null, book: ui.book })[0];
  const say1 = (t) => { showInfo('🔍', t); return say(t); };
  if (!e) return say1('Koi entry nahi mili.');
  const what = `${e.personId ? `${store.customer(e.personId)?.name} ki ` : ''}${R(e.amount)} rupaye ki ${NOUN[e.intent]} entry`;
  const save = (patch, text) => confirmApp({ badge: '✏️ Entry badalna', text, body: `<div class="fixrow">${entryRow(e)}</div>`, run: () => {
    const r = store.updateEntry(e.id, patch);
    return r.error ? 'Yeh badlaav nahi ho saka.' : `Badal diya: ${describe(r.entry)}.`;
  } });
  if (c.mode) {
    if (e.intent === 'credit_given' || GALLA_ONLY.includes(e.intent)) return say1('Is entry mein cash ya UPI nahi hota.');
    return save({ mode: c.mode }, `${what} ko ${c.mode === 'upi' ? 'UPI' : 'cash'} kar doon?`);
  }
  if (c.to) {
    if (e.intent !== 'credit_given' && e.intent !== 'payment_received') return say1('Is entry mein grahak ka naam nahi hota.');
    return oneCustomer(c.to, (p) => save({ personId: p.id }, `${what} ko ${p.name} ke naam kar doon?`));
  }
  const needs = c.intent === 'credit_given' || c.intent === 'payment_received';
  if (needs && !e.personId) return say1('Is entry mein grahak ka naam nahi hai. Entry hata kar naam ke saath phir se boliye.');
  if (ui.book === 'ghar' && !['expense', 'income', 'credit_given', 'payment_received'].includes(c.intent)) return say1('Ghar ke khate mein yeh nahi hota.');
  return save({ intent: c.intent, ...(needs ? {} : { personId: null }) }, `${what} ko ${NOUN[c.intent]} kar doon?`);
}

/** Keep the mic and the card within reach: on a list or over a sheet they sit in the dock at the bottom. */
let dockTimer;
// The card and the "Maine suna" box belong to the screen (or open page) they came up on. Elsewhere they are out of
// the way, and they are back when the shopkeeper returns: an entry waiting for "haan" is never lost.
let cardPlace = null;
const place = () => `${ui.tab}|${['cust', 'entry', 'shops', 'help'].find((id) => !$(`#${id}`).classList.contains('hidden')) || ''}`;
const cardAway = () => cardPlace !== null && cardPlace !== place();
function cardHere() { cardPlace = place(); dock(); }
function dock() {
  const gone = cardAway();
  if (gone && !document.body.classList.contains('card-away')) { clearAuto(); $('#card .autonote')?.remove(); if (listening && (pending || ask)) listening.abort(); }
  document.body.classList.toggle('card-away', gone);
  const away = ui.tab !== 'home' || ['cust', 'entry', 'shops', 'help'].some((id) => !$(`#${id}`).classList.contains('hidden'));
  const on = away && ['pad', 'parchi'].every((id) => $(`#${id}`).classList.contains('hidden'));
  $('#dock').classList.toggle('hidden', !on);
  document.body.classList.toggle('docked', on);
  const c = $('#card');
  if (on && c.parentElement.id !== 'dockCard') $('#dockCard').append($('#heard'), c);
  if (!on && c.parentElement.id === 'dockCard') $('#home .backup').before($('#heard'), c);
}
function dockSays(text) {
  const t = $('#dockText');
  t.textContent = text;
  t.classList.toggle('hidden', !text);
  clearTimeout(dockTimer);
  dockTimer = setTimeout(() => { if (listening) return dockSays(t.textContent); t.classList.add('hidden'); }, 6000);
}

/* ------------------------------ customers by voice ------------------------------ */
const fmtPhone = (p) => (p ? `${p.slice(0, 5)} ${p.slice(5)}` : '');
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
  // A number in the sentence is not taken from speech: open the form, where it is typed or picked from the contacts.
  if (op === 'phone' || (op === 'add' && p?.id && r.customer.phone)) {
    cancelAll();
    openCustomerForm(p?.id || null, { name: p?.name || '', phone: lastViaVoice ? store.customer(p?.id)?.phone || '' : r.customer.phone || '' });
    return say('Number yahan likhiye, ya contact se chuniye.');
  }
  if (op === 'add') {
    if (!p?.name) {
      return askApp('Naye grahak ka naam boliye, ya likhiye.', null, (t) => {
        const q = resolvePersonName(t, store.customers());
        if (!q?.name) return false;
        doCustomer({ text: t, customer: { op: 'add' }, person: q });
        return true;
      });
    }
    closeCust(); // a form left open for someone else
    if (p.id) { cancelAll(); openCustomer(p.id); return say(`${p.name} pehle se khate mein hai.`); }
  }
  if (op === 'delete') {
    if (!p?.id) { const t = `${p?.name || 'Is naam'} naam ka grahak nahi mila.`; showInfo('🔍', t); return say(t); }
    const bal = store.balance(p.id);
    if (bal !== 0) { const t = custError({ error: 'balance', balance: bal, customer: p }); showInfo('⚠️', t); return say(t); }
  }
  pending = { kind: 'customer', op, person: p, text: r.text };
  ask = null;
  renderCustomerConfirm();
  say(customerReadback(pending), { listen: true });
}

function customerReadback(c) {
  const name = c.person.name;
  if (c.op === 'add') return `Naya grahak ${name}. Sahi hai?`;
  const n = store.entriesOf(c.person.id).length;
  return `${name} ko khate se hata doon?${n ? ` Purani ${n} entries record mein rahengi.` : ''} Sahi hai?`;
}

function renderCustomerConfirm() {
  const c = pending;
  const badge = { add: '➕ Naya grahak', delete: '🗑️ Grahak hatana' }[c.op];
  const bal = c.person.id ? `<small>${balanceText(store.balance(c.person.id))}</small>` : '';
  renderCard(`<div class="card-head"><span class="badge ${c.op === 'delete' ? 'expense' : 'info'}">${badge}</span>` +
    '<button class="x" data-act="cancel" aria-label="Cancel">✕</button></div>' +
    (c.op === 'add' ? `<div class="who"><button type="button" class="editable" data-act="edit-person" aria-label="Naam badlo">👤 ${esc(c.person.name)} <i>✏️</i></button> ${bal}</div>` : `<div class="who">👤 ${esc(c.person.name)} ${bal}</div>`) +
    `<p class="say">${esc(customerReadback(c))}</p>` +
    '<div class="actions"><button class="btn yes" data-act="yes">✓ Haan, sahi hai</button><button class="btn no" data-act="no">✗ Nahi</button></div>');
}

function commitCustomer() {
  const c = pending, fix = corrected;
  pending = null;
  let r;
  if (c.op === 'add') r = store.addCustomer(c.person.name);
  else r = store.deleteCustomer(c.person.id);
  renderCard(null);
  renderAll();
  if (r.error) { const t = custError(r); showInfo('⚠️', t); return say(t); }
  failures = 0;
  if (c.op === 'add') learnFrom(fix, r.customer.id);
  const name = r.customer.name;
  if (c.op === 'delete') { toast(`🗑️ ${name} ko khate se hata diya`); return say(`${name} ko hata diya.`); }
  toast(`✓ ${r.restored ? 'Wapas jod diya' : 'Naya grahak'}: ${name}`);
  return say(`${name} khate mein jud gaye.`);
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
  const inflow = e.intent === 'sale' || e.intent === 'payment_received' || e.intent === 'income';
  const when = new Date(e.ts).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  const mode = e.intent === 'credit_given' ? 'udhaar' : partsOf(e).map((x) => (x.mode === 'upi' ? 'UPI' : 'cash')).join('+');
  let label = describe(e).split(' · ').slice(0, -1);
  if (!withName) label = [LABEL[e.intent] || e.intent];
  return `<div class="row tap" role="button" tabindex="0" data-act="entry-open" data-id="${e.id}" aria-label="Entry kholo">` +
    `<span>${ICON[e.intent] || ''} ${esc(label.join(' · '))}<small>${when} · ${mode}${e.edited ? ' · badla' : ''}</small></span>` +
    `<b class="${inflow || e.intent === 'cash_in' ? 'in' : e.intent === 'credit_given' ? 'due' : 'out'}">${inflow || e.intent === 'cash_in' ? '+' : '−'}₹${R(e.amount)}</b><i class="chev">›</i></div>`;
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
      (canPickContact() ? '<button type="button" class="linkbtn" data-cs="contact">📇 Phone ke contacts se chuno</button>' : '') +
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
      (store.customer(c.id).heardAs?.length ? `<p class="muted heardas">🧠 Bolo yeh naam aise bhi samajhta hai: ${store.customer(c.id).heardAs.map((h) => `<button class="chip" data-cs="forget" data-h="${esc(h)}" aria-label="${esc(h)} bhool jao">${esc(h)} ✕</button>`).join(' ')}</p>` : '') +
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
  if (k === 'contact') {
    const f = $('#cust form');
    const typed = { name: f?.elements.name.value || '', phone: f?.elements.phone.value || '' };
    pickContact().then((c) => {
      if (!c || !cust) return;
      cust.prefill = { name: typed.name.trim() || c.name, phone: c.phone || typed.phone };
      cust.error = c.phone ? null : 'Is contact mein mobile number nahi mila.';
      renderCust();
    });
    return;
  }
  if (k === 'forget') store.forgetName(id, b.dataset.h);
  else if (k === 'view') cust = { mode: 'view', id };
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
  setHeard(null);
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

/** The parchi on screen. "Share" hands it as a PDF to whichever app the shopkeeper picks; WhatsApp isn't needed. */
let parchi = null; // { file } while the sheet is open
function openParchi(e) {
  const c = e && store.customer(e.personId);
  if (!c) return;
  closeHelp();
  const bal = store.balance(c.id), given = e.intent === 'credit_given';
  const cv = drawParchi({
    shop: store.state.shopName, name: c.name, given,
    when: new Date(e.ts).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }),
    label: given ? 'Udhaar likha gaya' : 'Jama hue', amount: `₹${R(e.amount)}`,
    detail: given ? itemWords(e) : partsOf(e).map((x) => (x.mode === 'upi' ? 'UPI' : 'Cash')).join(' + '),
    after: bal > 0 ? `Kul baaki: ₹${R(bal)}` : bal < 0 ? `Advance jama: ₹${R(-bal)}` : 'Hisaab saaf',
  });
  // Made now, not on the tap: a browser opens its share screen only straight after a tap.
  const name = `parchi-${c.name.replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')}-${new Date(e.ts).toISOString().slice(0, 10)}.pdf`;
  parchi = { file: new File([parchiPdf(cv)], name, { type: 'application/pdf' }) };
  $('#parchi').innerHTML = `<div class="sheet-in"><div class="card-head"><b>🧾 ${esc(c.name)} ki parchi</b><button class="x" data-act="parchi-close" aria-label="Band karo">✕</button></div>` +
    `<div class="parchi-pic"></div><button class="btn yes wide" data-act="parchi-share">📤 Share karo (PDF)</button></div>`;
  cv.setAttribute('role', 'img');
  cv.setAttribute('aria-label', `${c.name}: ${describe(e)}`);
  $('#parchi .parchi-pic').append(cv);
  $('#parchi').classList.remove('hidden');
  $('#toast').classList.add('hidden'); // "Likh diya" would cover the total
}
function closeParchi() { $('#parchi').classList.add('hidden'); $('#parchi').innerHTML = ''; parchi = null; }
async function shareParchi() {
  if (!parchi) return;
  const { file } = parchi;
  if (!isNative() && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; } catch (err) { if (err?.name === 'AbortError') return; }
  }
  const ok = await saveFile(file, file.name);
  toast(!ok ? 'Parchi nahi bheji gayi.' : isNative() ? '✓ Share ho rahi hai' : '✓ Parchi PDF download ho gayi');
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

const parchiOpener = (e) => `<button class="btn yes wide" data-act="parchi-open" data-id="${e.id}">🧾 ${esc(store.customer(e.personId).name)} ki parchi</button>`;
function parchiButton(e) {
  const c = store.customer(e.personId);
  const see = parchiOpener(e);
  if (c.phone) return `${see}<a class="btn wa wide" target="_blank" rel="noopener" href="${esc(parchiLink(e))}">📲 ${esc(c.name)} ko WhatsApp karo</a>`;
  // No number yet: add it right here (typed, or from the phone's contacts), then the parchi goes straight to them.
  return `${see}<form class="phoneform" data-form="phone" data-id="${c.id}" data-entry="${e.id}" novalidate>` +
      `<label>${esc(c.name)} ka mobile number (WhatsApp parchi ke liye)</label>` +
      `<div class="row"><input name="phone" inputmode="tel" maxlength="16" autocomplete="off" placeholder="98765 43210">` +
      '<button class="btn yes sm">Save</button></div>' +
      (canPickContact() ? `<button type="button" class="linkbtn" data-act="phone-contact" data-id="${c.id}" data-entry="${e.id}">📇 Phone ke contacts se chuno</button>` : '') +
    '</form>' +
    `<a class="linkbtn" target="_blank" rel="noopener" href="${esc(parchiLink(e))}">Number ke bina bhejo (WhatsApp mein contact chunna padega)</a>`;
}

/* ------------------------------ customer mobile numbers ------------------------------ */
// A number is typed or picked from the contacts, never spoken: one misheard digit sends a parchi to a stranger.
const canPickContact = () => isNative() || ('contacts' in navigator && 'ContactsManager' in window);
/** Pick a contact from the phone (Android Chrome). Returns { name, phone } or null. */
async function pickContact() {
  try {
    if (isNative()) {
      const c = await plugin('BoloContacts').pick();
      return c.phone ? { name: c.name || '', phone: normalizePhone(c.phone) || '' } : null;
    }
    const [c] = await navigator.contacts.select(['name', 'tel'], { multiple: false });
    if (!c) return null;
    return { name: (c.name || [])[0] || '', phone: (c.tel || []).map((t) => normalizePhone(t)).find(Boolean) || '' };
  } catch { return null; }
}

/** Save a number for a customer, then show the parchi button that now goes straight to them. */
function savePhoneFor(id, entryId, phone) {
  const r = store.updateCustomer(id, { phone });
  if (r.error) return r;
  renderAll();
  const e = store.entry(entryId);
  if (e) showInfo('📞', `${r.customer.name} ka number save: ${fmtPhone(r.customer.phone)}`, parchiButton(e));
  else toast(`✓ ${r.customer.name} ka number save: ${fmtPhone(r.customer.phone)}`);
  return r;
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

function backupNudge() {
  const d = backupAge();
  const mine = store.state.entries.some((e) => !e.seed);
  if (!mine || (d !== null && d < 7)) return '';
  return `<p class="warn">💾 ${d === null ? 'Abhi tak backup nahi liya.' : `${d} din se backup nahi liya.`} Phone kho gaya toh khata bhi gaya. <button class="linkbtn" data-act="backup-share">Abhi bhejo</button></p>`;
}

function showBriefing(speakNow) {
  const text = briefingText();
  const b = store.briefing();
  const list = ui.book === 'dukaan' ? b.collect.map((c) => `<div class="row"><span>${esc(c.name)} <small class="${c.days >= 15 ? 'late' : ''}">${c.days ? `${c.days} din` : "aaj"}</small></span>` +
    `<b class="due">₹${R(c.balance)}</b><a class="btn wa sm" target="_blank" rel="noopener" href="${esc(waLink(c))}" aria-label="WhatsApp reminder">📲</a></div>`).join('') : '';
  renderCard(`<div class="card-head"><span class="badge info">☀️ Aaj ka haal</span><button class="x" data-act="close" aria-label="Band karo">✕</button></div>` +
    `<p class="say">${esc(text)}</p>${list ? `<h4>Aaj inse wasooli</h4>${list}` : ''}` +
    '<button class="btn ghost" data-act="brief-speak">🔊 Suno</button>' + backupNudge(), speakNow); // on app open, keep the mic in view
  if (speakNow) say(text, { cloud: 'prefer' });

}

/* ------------------------------ end of the day ------------------------------ */
/** The day in a few spoken lines: sales, udhaar vs wasooli, spending, the galla, and who to collect from tomorrow. */
function nightSummary() {
  const [today] = store.periodRange('today');
  if (ui.book === 'ghar') {
    const t = store.totals(today, Infinity, 'ghar');
    const top = Object.entries(t.byCategory).sort((a, b) => b[1] - a[1])[0];
    const m = store.totals(store.periodRange('month')[0], Infinity, 'ghar');
    const text = t.expense
      ? `Aaj ka hisaab. Kharcha ${R(t.expense)} rupaye${top ? `, sabse zyada ${CAT_WORD[top[0]] || top[0]} pe ${R(top[1])}` : ''}. Is mahine ab tak ${R(m.expense)}.`
      : `Aaj koi kharcha nahi likha. Is mahine ab tak ${R(m.expense)}.`;
    return { text, tiles: [['Aaj kharcha', t.expense], ['Is mahine', m.expense]], collect: [] };
  }
  const t = store.totals(today, Infinity, 'dukaan');
  const parts = [t.sale ? `Aaj bikri ${R(t.sale)} rupaye${t.saleUpi && t.saleCash ? `, ${R(t.saleCash)} cash aur ${R(t.saleUpi)} UPI` : t.saleUpi ? ', sab UPI' : ''}` : 'Aaj koi bikri nahi likhi'];
  if (t.credit || t.collected) parts.push(`Udhaar diya ${R(t.credit)}, wasooli ${R(t.collected)}`);
  if (t.expense + t.purchase) parts.push(`Kharcha aur maal ${R(t.expense + t.purchase)}`);
  const check = store.cashChecks(today).list[0];
  const galla = store.galla();
  if (check) parts.push(check.diff === 0 ? 'Galla barabar mila' : `Galla ${R(Math.abs(check.diff))} rupaye ${check.diff < 0 ? 'kam' : 'zyada'} mila`);
  else parts.push(`Galle mein ${R(galla)} hone chahiye. Gin kar boliye, jaise "galle mein ${R(galla)} hain"`);
  const collect = store.dues().slice(0, 3);
  if (collect.length) parts.push(`Kal inse wasooli: ${collect.map((c) => `${c.name} ${R(c.balance)}`).join(', ')}`);
  return {
    text: `${parts.join('. ')}.`,
    tiles: [['Bikri', t.sale], ['Udhaar diya', t.credit], ['Wasooli', t.collected], [check ? 'Galla (gina)' : 'Galla (hona chahiye)', check ? check.counted : galla]],
    collect,
  };
}

function showNight(speakNow) {
  const n = nightSummary();
  const tiles = `<div class="nightgrid">${n.tiles.map(([k, v]) => `<div><small>${esc(k)}</small><b>₹${R(v)}</b></div>`).join('')}</div>`;
  const list = n.collect.map((c) => `<div class="row"><span>${esc(c.name)} <small class="${c.days >= 15 ? 'late' : ''}">${c.days ? `${c.days} din` : 'aaj'}</small></span>` +
    `<b class="due">₹${R(c.balance)}</b><a class="btn wa sm" target="_blank" rel="noopener" href="${esc(waLink(c))}" aria-label="WhatsApp reminder">📲</a></div>`).join('');
  renderCard(`<div class="card-head"><span class="badge info">🌙 Din ka hisaab</span><button class="x" data-act="close" aria-label="Band karo">✕</button></div>` +
    tiles + `<p class="say">${esc(n.text)}</p>${list ? `<h4>Kal inse wasooli</h4>${list}` : ''}` +
    '<button class="btn ghost" data-act="night-speak">🔊 Suno</button>' + backupNudge());
  if (speakNow) say(n.text, { cloud: 'prefer' });
}

/**
 * "Imran ko parchi bhej do": the parchi for that customer's latest udhaar or payment, opened on screen
 * with its Share button. Without a name, the latest udhaar or payment of anyone.
 */
function doParchi(r) {
  const want = r.person?.id || null;
  const e = store.state.entries
    .filter((x) => x.personId && (x.intent === 'credit_given' || x.intent === 'payment_received') && (!want || x.personId === want))
    .reduce((a, b) => (!a || b.ts > a.ts ? b : a), null);
  if (!e) {
    const msg = r.person?.name ? `${r.person.name} ki koi udhaar ya jama entry nahi mili.` : 'Parchi ke liye koi udhaar ya jama entry nahi hai.';
    showInfo('🧾', msg);
    return say(msg);
  }
  const c = store.customer(e.personId);
  showInfo('🧾', `${c.name} ki parchi: ${describe(e)}`, parchiButton(e));
  openParchi(e);
  return say(`${c.name} ki parchi taiyaar hai. Bhejne ke liye share dabaiye.`);
}

/** "Haan" opens WhatsApp with the message ready. Sending it is always the shopkeeper's own tap, inside WhatsApp. */
function confirmWhatsApp(text, url, fallback) {
  confirmApp({ badge: '📲 WhatsApp', text, yes: '📲 Haan, kholo', run: () => { if (!openWhatsApp(url)) fallback(); return null; } });
}

function doRemind(r) {
  const dues = store.dues();
  if (r.person?.id) {
    const c = dues.find((d) => d.id === r.person.id);
    if (!c) { showInfo('✓', `${r.person.name} ka kuch baaki nahi hai.`); return say(`${r.person.name} ka kuch baaki nahi hai.`); }
    return confirmWhatsApp(`${c.name} ka ₹${R(c.balance)} baaki hai. Yaad dilane ke liye WhatsApp kholoon?`, waLink(c), () =>
      showInfo('📲', `${c.name} ko yaad dilayein: ₹${R(c.balance)} baaki`, `<a class="btn wa" target="_blank" rel="noopener" href="${esc(waLink(c))}">WhatsApp pe bhejo</a>`));
  }
  view.khata.show = 'due'; view.khata.q = '';
  setTab('khata');
  return say(`${dues.length} logon ka baaki hai. Khata mein har naam ke aage WhatsApp button hai.`);
}

function answerQuery(r) {
  const q = r.query || { type: 'today', period: 'today' };
  const periodWord = { today: 'Aaj', yesterday: 'Kal', week: 'Is hafte', month: 'Is mahine' }[q.period] || 'Aaj';
  const [from, to] = store.periodRange(q.period);
  let text, big = null, extra = '';
  // "Aaj ka haal": the morning briefing before 5 pm, the end-of-day summary after. "Din ka hisaab" is always the summary.
  if (q.type === 'brief') { failures = 0; return q.night || new Date().getHours() >= 17 ? showNight(true) : showBriefing(true); }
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
    extra = list.map((c) => `<div class="row"><span>${esc(c.name)} <small class="${c.days >= 15 ? 'late' : ''}">${c.days ? `${c.days} din` : "aaj"}</small></span>` +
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
    const t = store.totals(from, to, ui.book); // in Dukaan, "kharcha" means the shop's own spends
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
  } else if (q.type === 'income') {
    big = store.totals(from, to, ui.book).income;
    text = `${periodWord} ${R(big)} rupaye ki aamdani hui.`;
  } else if (q.type === 'report') {
    view.report.month = 0;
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
  // On the Record screen the numbers are already in view; a card would only cover them.
  if (q.type === 'report') renderCard(null); else showInfo('📊', text, extra, big);
  return say(text);
}

/* ------------------------------ fixing old entries by voice ------------------------------ */
const shortDate = (ts) => new Date(ts).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

function doFix(r) {
  failures = 0;
  const { op, oldAmount, newAmount } = r.fix;
  const p = r.person;
  if (p && !p.id) { const t = `${p.name} naam ka khata nahi mila.`; showInfo('🔍', t); return say(t); }
  let list = store.findEntries({ personId: p?.id || null, amount: oldAmount, book: ui.book });
  if (op === 'change' && newAmount != null) list = list.filter((e) => e.amount !== newAmount);
  const target = list[0];
  if (!target) {
    const t = `${p ? `${p.name} ki ` : ''}${oldAmount != null ? `${R(oldAmount)} rupaye wali ` : ''}koi entry nahi mili.`;
    showInfo('🔍', t, p?.id ? `<button class="btn ghost" data-act="cust-open" data-id="${p.id}">📒 ${esc(p.name)} ki entries dekho</button>` : '');
    return say(t);
  }
  pending = { kind: 'fix', op, entryId: target.id, newAmount, text: r.text };
  ask = null;
  renderFixConfirm();
  say(fixReadback(pending), { listen: true });
}

const NOUN = { credit_given: 'udhaar', payment_received: 'jama', sale: 'bikri', purchase: 'kharid', expense: 'kharche', income: 'aamdani', cash_out: 'galle se nikale', cash_in: 'galle mein dale' };
function fixReadback(f, spoken = true) {
  const e = store.entry(f.entryId);
  const who = e.personId ? `${store.customer(e.personId)?.name} ki ` : '';
  const noun = NOUN[e.intent] || '';
  const what = `${who}${shortDate(e.ts).split(',')[0]} wali ${R(e.amount)} rupaye ki ${noun} entry`;
  if (f.op === 'delete') return `${what} hata doon? Sahi hai?`;
  let s = `${what} ko ${R(f.newAmount)} karoon?`;
  if (e.personId && (e.intent === 'credit_given' || e.intent === 'payment_received')) {
    const after = store.balance(e.personId) + (f.newAmount - e.amount) * (e.intent === 'credit_given' ? 1 : -1);
    s += ` Kul ${after >= 0 ? `baaki ${R(after)}` : `advance ${R(-after)}`} ho jayega.`;
  }
  return `${s}${spoken ? ' Sahi hai?' : ''}`;
}

function renderFixConfirm() {
  const f = pending;
  const e = store.entry(f.entryId);
  renderCard(`<div class="card-head"><span class="badge ${f.op === 'delete' ? 'expense' : 'info'}">${f.op === 'delete' ? '🗑️ Entry hatana' : '✏️ Entry badalna'}</span>` +
    '<button class="x" data-act="cancel" aria-label="Cancel">✕</button></div>' +
    `<div class="fixrow">${entryRow(e)}</div>` +
    (f.op === 'change' ? `<div class="amount"><s class="muted">₹${R(e.amount)}</s> → ₹${R(f.newAmount)}</div>` : '') +
    `<p class="say">${esc(fixReadback(f, false))}</p>` +
    `<div class="actions"><button class="btn yes ${f.op === 'delete' ? 'danger' : ''}" data-act="yes">✓ Haan</button><button class="btn no" data-act="no">✗ Nahi</button></div>` +
    '<button class="linkbtn" data-act="fix-open">Koi aur cheez badalni hai? Entry kholo</button>');
}

function commitFix() {
  const f = pending;
  pending = null;
  renderCard(null);
  const r = f.op === 'delete' ? store.deleteEntry(f.entryId) : store.updateEntry(f.entryId, { amount: f.newAmount });
  renderAll();
  if (r.error) { const t = 'Yeh entry ab nahi mili.'; showInfo('⚠️', t); return say(t); }
  failures = 0;
  const e = r.entry;
  const p = e.personId ? store.customer(e.personId) : null;
  const bal = p ? ` ${p.name}: ${balanceText(store.balance(p.id)).replace('₹', '')}.` : '';
  if (f.op === 'delete') {
    toast(`🗑️ Hata di: ${describe(e)}`, { act: 'restore', id: e.id, label: 'Wapas lao' });
    return say(`Entry hata di.${bal}`);
  }
  toast(`✏️ Badal di: ${describe(e)}`);
  return say(`Badal diya.${bal}`);
}

/* ------------------------------ entry sheet (tap any entry) ------------------------------ */
let ent = null; // { mode: 'view'|'form'|'confirmDelete', id, error }

function openEntry(id) {
  if (!store.entry(id)) return;
  ent = { mode: 'view', id };
  renderEntry();
  $('#entry').classList.remove('hidden');
}
function closeEntry() { $('#entry').classList.add('hidden'); ent = null; }

function renderEntry() {
  const s = ent;
  const e = s && store.entry(s.id);
  if (!e) return closeEntry();
  const p = e.personId ? store.customer(e.personId) : null;
  let body = '';
  if (s.mode === 'view') {
    const parts = e.intent === 'credit_given' ? 'udhaar' : partsOf(e).map((x) => `${x.mode === 'upi' ? 'UPI' : 'cash'} ₹${R(x.amount)}`).join(' + ');
    body = `<div class="amount">₹${R(e.amount)}</div>` +
      `<p><span class="badge ${e.intent}">${ICON[e.intent] || ''} ${LABEL[e.intent] || e.intent}</span>${p ? ` · 👤 ${esc(p.name)}` : ''}</p>` +
      `<p class="muted">${shortDate(e.ts)} · ${parts}${e.category ? ` · ${esc(e.category)}` : ''}${e.edited ? ` · badla ${shortDate(e.edited)}` : ''}</p>` +
      (e.items?.some((i) => i.name) ? `<p>${esc(e.items.map((i) => i.name).filter(Boolean).join(', '))}</p>` : '') +
      (e.text ? `<p class="muted">Bola tha: “${esc(e.text)}”</p>` : '') +
      '<div class="cbtns"><button class="btn sm opt" data-es="edit">✏️ Badlo</button><button class="btn sm opt" data-es="delete">🗑️ Hatao</button>' +
      (p ? `<button class="btn sm opt" data-act="cust-open" data-id="${p.id}">📒 ${esc(p.name)} ka khata</button>` : '') + '</div>';
  } else if (s.mode === 'form') {
    const opts = e.book === 'ghar' ? ['expense', 'income', 'credit_given', 'payment_received']
      : ['sale', 'credit_given', 'payment_received', 'purchase', 'expense', 'cash_out', 'cash_in'];
    const intent = s.intent || e.intent;
    const needsPerson = intent === 'credit_given' || intent === 'payment_received';
    const mode = s.modeSel || (e.splits?.length ? null : e.mode);
    const d = s.draft || {}; // what was typed, kept across chip taps and errors
    const personSel = d.person ?? e.personId;
    body = '<form class="cform" data-form="entry" novalidate>' +
      `<label>Kitne rupaye<input name="amount" inputmode="decimal" value="${esc(d.amount ?? e.amount)}" autocomplete="off"></label>` +
      `<div class="flip">${opts.map((k) => `<button type="button" class="chip ${intent === k ? 'on' : ''}" data-es="intent" data-v="${k}">${ICON[k]} ${LABEL[k]}</button>`).join('')}</div>` +
      (needsPerson ? `<label>Kiska<select name="person"><option value="">— naam chuniye —</option>${store.customers().map((c) => `<option value="${c.id}" ${c.id === personSel ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>` : '') +
      (intent !== 'credit_given' && !GALLA_ONLY.includes(intent) ? `<div class="modes">${['cash', 'upi'].map((m) => `<button type="button" class="chip ${mode === m ? 'on' : ''}" data-es="mode" data-v="${m}">${m === 'upi' ? '📱 UPI' : '💵 Cash'}</button>`).join('')}` +
        `${e.splits?.length && !s.modeSel ? `<small class="muted">Abhi: ${partsOf(e).map((x) => `${x.mode === 'upi' ? 'UPI' : 'cash'} ₹${R(x.amount)}`).join(' + ')}</small>` : ''}</div>` : '') +
      `<label>Kya tha (zaroori nahi)<input name="note" value="${esc(d.note ?? (e.items?.map((i) => i.name).filter(Boolean).join(', ') || ''))}" maxlength="60" autocomplete="off"></label>` +
      (s.error ? `<p class="warn">${esc(s.error)}</p>` : '') +
      '<div class="actions"><button class="btn yes">✓ Save</button><button type="button" class="btn no" data-es="view">Rehne do</button></div></form>';
  } else if (s.mode === 'confirmDelete') {
    body = `<p class="q">Yeh entry hatayein? ${esc(describe(e))}</p>` +
      `<p class="muted">${p ? `${esc(p.name)} ka baaki badal jayega. ` : ''}Galti se hata di toh turant "Wapas lao" dabaiye.</p>` +
      '<div class="actions"><button class="btn yes danger" data-es="do-delete">🗑️ Haan, hatao</button><button class="btn no" data-es="view">Nahi</button></div>';
  }
  $('#entry').innerHTML = `<div class="sheet-in"><div class="card-head"><b>🧾 Entry</b><button class="x" data-es="close" aria-label="Band karo">✕</button></div>${body}</div>`;
}

function onEntryClick(ev) {
  if (ev.target === ev.currentTarget) return closeEntry();
  const b = ev.target.closest('[data-es]');
  if (!b || !ent) return;
  const k = b.dataset.es;
  if (k === 'close') return closeEntry();
  if (k === 'view') ent = { mode: 'view', id: ent.id };
  else if (k === 'edit') ent = { mode: 'form', id: ent.id };
  else if (k === 'delete') ent = { mode: 'confirmDelete', id: ent.id };
  else if (k === 'intent' || k === 'mode') {
    ent.draft = draftOf($('#entry form'));
    if (k === 'intent') ent.intent = b.dataset.v; else ent.modeSel = b.dataset.v;
  } else if (k === 'do-delete') {
    const r = store.deleteEntry(ent.id);
    closeEntry();
    renderAll();
    if (!r.error) toast(`🗑️ Hata di: ${describe(r.entry)}`, { act: 'restore', id: r.entry.id, label: 'Wapas lao' });
    if (cust) renderCust();
    return;
  }
  renderEntry();
}

const draftOf = (f) => (f ? { amount: f.elements.amount.value, note: f.elements.note.value, person: f.elements.person?.value } : {});

function saveEntryForm(f) {
  const e = store.entry(ent.id);
  const amount = readAmount(f.elements.amount.value);
  const patch = { amount: amount ?? -1, note: f.elements.note.value };
  if (ent.intent && ent.intent !== e.intent) patch.intent = ent.intent;
  const intent = patch.intent || e.intent;
  if (intent === 'credit_given' || intent === 'payment_received') patch.personId = f.elements.person?.value || null;
  else if (e.personId) patch.personId = null;
  if (ent.modeSel) patch.mode = ent.modeSel;
  else if (patch.intent && (e.intent === 'credit_given' || GALLA_ONLY.includes(intent))) patch.mode = 'cash';
  const r = store.updateEntry(e.id, patch);
  if (r.error) {
    ent.draft = draftOf(f);
    ent.error = { amount: 'Sahi amount likhiye.', person: 'Udhaar aur wasooli ke liye naam chuniye.' }[r.error] || 'Save nahi hua.';
    renderEntry();
    return;
  }
  toast(`✏️ Badal di: ${describe(r.entry)}`);
  ent = { mode: 'view', id: e.id };
  renderAll();
  renderEntry();
  if (cust) renderCust();
}

/* ------------------------------ morning cash (galla float) ------------------------------ */
function doOpening(amount) {
  const r = store.setOpeningCash(amount);
  failures = 0;
  renderAll();
  if (r.error) return say('Amount samajh nahi aaya.');
  const t = `Theek hai, subah galle mein ${R(r.openingCash)} rupaye rehte hain. Ab galle mein ${R(store.galla())} hone chahiye.`;
  showInfo('🌅', t, '', store.galla());
  return say(t);
}

function openingForm() {
  showInfo('🌅', `Subah dukaan kholte waqt galle mein kitna cash hota hai? Abhi: ₹${R(store.state.openingCash || 0)}`,
    `<form class="inline" data-form="opening"><input inputmode="decimal" placeholder="₹ subah ka cash" aria-label="Subah ka cash" value="${store.state.openingCash || ''}"><button class="btn yes">Save</button></form>` +
    '<p class="muted">Ya boliye: "Subah galle mein 2000 the". Din mein nikale ya dale paise ke liye boliye: "Galle se 500 nikale".</p>');
}

/* ------------------------------ backup ------------------------------ */
const BACKUP_KEY = shops.active() === 'main' ? 'bolo.lastBackup' : `bolo.lastBackup.${shops.active()}`;
const today8 = () => new Date().toISOString().slice(0, 10);

function backupBlob() { return new Blob([JSON.stringify(store.exportData())], { type: 'application/json' }); }
function backupName() { return `bolo-backup-${today8()}.json`; }
/** Give a file to the shopkeeper. Returns true once it is really on its way (app: an app was picked; website: downloaded). */
async function saveFile(blob, name) {
  if (isNative()) {
    if (blob.type === 'application/pdf') {
      const b64 = await new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result.split(',')[1]); f.onerror = no; f.readAsDataURL(blob); });
      try { return !!(await plugin('BoloShare').share({ name, base64: b64, mime: blob.type, title: 'Kahan bhejna hai?' })).shared; } catch { return false; }
    }
    // Not blob.text(): it drops the BOM that makes Excel read Hindi names correctly.
    const data = new TextDecoder('utf-8', { ignoreBOM: true }).decode(await blob.arrayBuffer());
    try { return !!(await plugin('BoloShare').share({ name, data, mime: blob.type.split(';')[0], title: 'Kahan bhejna hai?' })).shared; } catch { return false; }
  }
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return true;
}
function markBackedUp() { setPref(BACKUP_KEY, String(Date.now())); renderBackupNote(); }

/** Share the backup file (WhatsApp to yourself, Drive, email). Falls back to a download. */
async function shareBackup() {
  if (isNative()) return downloadBackup(); // Android's own share screen
  const file = new File([backupBlob()], backupName(), { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Bolo backup', text: `Bolo khata backup, ${today8()}. Naye phone par Bolo kholkar "Backup se wapas lao" dabaiye.` });
      markBackedUp();
      toast('✓ Backup bhej diya');
      return;
    } catch (err) { if (err?.name === 'AbortError') return; }
  }
  downloadBackup();
}
const NOT_SENT = 'File nahi bheji gayi. Phir se koshish kijiye.';
async function downloadBackup() {
  if (!await saveFile(backupBlob(), backupName())) return toast(NOT_SENT);
  markBackedUp();
  toast(isNative() ? '✓ Backup bhej diya' : '✓ Backup file download ho gayi');
}
async function downloadCSV() {
  const ok = await saveFile(new Blob(['﻿' + store.entriesCSV()], { type: 'text/csv;charset=utf-8' }), `bolo-entries-${today8()}.csv`);
  toast(!ok ? NOT_SENT : isNative() ? '✓ Excel (CSV) file bhej di' : '✓ Excel (CSV) file download ho gayi');
}

async function restoreFromFile(ev) {
  const file = ev.target.files?.[0];
  ev.target.value = '';
  if (!file) return;
  let obj;
  try { obj = JSON.parse(await file.text()); } catch { obj = null; }
  const st = obj?.app === 'bolo' ? obj.state : obj;
  if (!st?.entries || !st?.customers) { showInfo('⚠️', 'Yeh Bolo ki backup file nahi lagti. Kuch nahi badla.'); return; }
  const when = obj.exportedAt ? new Date(obj.exportedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  if (!confirm(`Backup${when ? ` (${when})` : ''}: ${st.entries.length} entries, ${st.customers.filter((c) => !c.archived).length} grahak.\nAbhi ka khata isse badal jayega. Pakka?`)) return;
  // Keep the current khata once, in case the wrong file was picked.
  try { storage.setItem(`${shops.keyOf(shops.active())}.beforeRestore`, JSON.stringify(store.exportData())); } catch { /* storage full */ }
  const r = store.importData(obj);
  if (r.error) { showInfo('⚠️', 'Backup file kharab hai ya adhoori hai. Kuch nahi badla.'); return; }
  // The open shop keeps its name in the list; the file's name is used only if it's free.
  if (shops.rename(shops.active(), store.state.shopName).error) store.setShopName(shops.activeShop().name);
  cancelAll(); closeCust(); closeEntry(); renderAll();
  window.scrollTo(0, 0);
  showInfo('✓', `Backup se wapas aa gaya: ${r.entries} entries, ${r.customers} grahak.`);
}

function backupAge() {
  const t = Number(pref(BACKUP_KEY, '0'));
  return t ? Math.floor((Date.now() - t) / 86400000) : null;
}
function renderBackupNote() {
  const d = backupAge();
  const el = $('#backupNote');
  if (el) el.textContent = d === null ? 'Abhi tak backup nahi liya' : d === 0 ? 'Aakhri backup: aaj' : `Aakhri backup: ${d} din pehle`;
}

function showBackup() {
  failures = 0;
  const d = backupAge();
  const t = 'Backup file WhatsApp pe khud ko bhej dijiye, ya phone mein save kar lijiye. Phone kho jaye ya badle, toh usi file se poora khata wapas aa jayega.';
  showInfo('💾', t, '<div class="cbtns"><button class="btn yes sm" data-act="backup-share">📲 Backup bhejo</button>' +
    (isNative() ? '' : '<button class="btn sm opt" data-act="backup-file">⬇️ Download</button>') + '<button class="btn sm opt" data-act="backup-csv">📊 Excel (CSV)</button></div>' +
    `<p class="muted">${d === null ? 'Abhi tak backup nahi liya.' : `Aakhri backup: ${d ? `${d} din pehle` : 'aaj'}.`}</p>`);
  // In the app the share screen can open from a voice command; browsers allow it only from a tap.
  if (isNative()) return say('Kahan bhejna hai, chuniye.').then(shareBackup);
  return say('Backup bhejo button dabaiye. WhatsApp pe khud ko bhej dijiye.');
}

/* ------------------------------ voice log (for measuring accuracy on real speech) ------------------------------ */
const HEARD_KEY = 'bolo.heard';
function heardLog() { try { return JSON.parse(storage.getItem(HEARD_KEY) || '[]'); } catch { return []; } }
function logHeard(text, alts, r, source = 'chrome') {
  const log = heardLog();
  const id = Math.random().toString(36).slice(2, 9);
  log.push({ id, at: Date.now(), book: ui.book, say: text, alts: alts.filter((a) => a !== text).slice(0, 3),
    source, first: { intent: r.intent, amount: r.amount ?? null, person: r.person?.name || null } });
  try { storage.setItem(HEARD_KEY, JSON.stringify(log.slice(-300))); } catch { /* storage full */ }
  return id;
}
/** What the user finally confirmed is the right answer for what they said. */
function labelHeard(e) {
  if (!e.logId) return;
  const log = heardLog();
  const x = log.find((h) => h.id === e.logId);
  if (!x) return;
  x.final = { intent: e.intent, amount: e.amount, person: e.person?.name || null };
  try { storage.setItem(HEARD_KEY, JSON.stringify(log)); } catch { /* storage full */ }
}
function downloadVoiceLog() {
  const log = heardLog();
  const cases = log.filter((h) => h.final).map((h) => ({ say: h.say, book: h.book, intent: h.final.intent, amount: h.final.amount, person: h.final.person, group: 'voice-log' }));
  const first = log.filter((h) => h.final).filter((h) => h.first.intent === h.final.intent && h.first.amount === h.final.amount && h.first.person === h.final.person).length;
  saveFile(new Blob([JSON.stringify({ app: 'bolo-voice-log', heard: log.length, confirmed: cases.length, rightFirstTime: first,
    customers: store.customers().map((c) => ({ id: c.id, name: c.name })), cases, raw: log }, null, 1)], { type: 'application/json' }), `bolo-voice-log-${today8()}.json`);
  toast(`🎙️ ${log.length} baatein suni, ${cases.length} save hui, ${first} pehli baar mein sahi`);
}

/* ------------------------------ AI (optional) ------------------------------ */
/** Bolo AI (a separate app): the rules first, then OpenAI from the phone when there is a key and internet. */
function aiAppPill() {
  const on = hasKey(storage) && navigator.onLine;
  ai = { available: on, direct: true, model: MODEL, provider: 'openai', stt: false, tts: false };
  const pill = $('#aiPill');
  pill.textContent = !hasKey(storage) ? '✨ AI key dalein' : on ? '✨ AI chalu' : '📱 Offline · bina AI';
  pill.className = `pill ${hasKey(storage) ? 'ok' : ''}`;
  pill.title = 'Jo baat niyam se samajh nahi aati, sirf uska text aur grahakon ke naam AI ko jaate hain. Awaaz nahi.';
}
async function setupAiApp() {
  setCloudVoice(null);
  aiAppPill();
  addEventListener('online', aiAppPill);
  addEventListener('offline', aiAppPill);
  $('#aiPill').addEventListener('click', () => {
    const k = prompt(hasKey(storage) ? 'Nayi OpenAI key (khaali chhodne par purani hat jayegi)' : 'OpenAI API key');
    if (k === null) return;
    setKey(storage, k);
    aiAppPill();
  });
}
async function checkAI() {
  if (isNative() && await isAiApp()) return setupAiApp();
  // The Android app works on the phone alone: hearing, voice, parser and data. No server calls.
  if (isNative() && !API) {
    ai = { available: false, stt: false, tts: false };
    setCloudVoice(null);
    const pill = $('#aiPill');
    pill.textContent = '📱 Sab phone par · offline';
    pill.className = 'pill ok';
    pill.title = 'Hearing (Vosk), voice (Piper) and the khata (SQLite) all run on this phone. Nothing is sent anywhere.';
    return;
  }
  try {
    const r = await fetch(apiUrl('api/health'), { cache: 'no-store' });
    const j = await r.json();
    ai = { available: !!j.ai, model: j.model, provider: j.provider, stt: !!j.stt, tts: !!j.tts, sttName: j.stt, ttsName: j.tts };
  } catch { ai = { available: false, stt: false, tts: false }; }
  setCloudVoice(ai.tts ? apiUrl('api/tts') : null);
  const pill = $('#aiPill');
  const parts = [ai.available && `✨ AI · ${ai.provider === 'openai' ? 'OpenAI' : 'Claude'}`, ai.stt && '☁️ Sunna', ai.tts && '☁️ Awaaz'].filter(Boolean);
  pill.textContent = parts.length ? parts.join(' · ') : 'AI key not set · offline parser';
  pill.className = `pill ${parts.length ? 'ok' : ''}`;
  pill.title = [
    ai.available ? `Unclear sentences go to ${ai.model}.` : 'No AI key: offline parser only.',
    ai.stt ? `If Chrome mishears, the same audio goes to cloud speech-to-text (${ai.sttName}).` : 'Hearing: Chrome only.',
    ai.tts ? `Morning briefing (and phones without a Hindi voice) use a cloud voice (${ai.ttsName}).` : 'Speaking: phone voice only.',
  ].join(' ');
}

async function aiParse(text) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 14000);
  const body = { text, book: ui.book, customers: store.customers().map((c) => c.name) };
  try {
    let a;
    if (ai.direct) a = await askOpenAI(storage, body);
    else {
      const res = await fetch(apiUrl('api/parse'), {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctl.signal, body: JSON.stringify(body),
      });
      if (!res.ok) return null;
      a = await res.json();
    }
    if (!a) return null;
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
  for (const mic of [$('#mic'), $('#mic2')]) { mic.classList.toggle('on', state === 'on'); mic.setAttribute('aria-pressed', state === 'on'); }
  if (state === 'on') $('#hint').textContent = pending || ask ? 'Boliye: haan ya nahi…' : 'Sun raha hoon…';
}
function setBusy(b, msg = 'Samajh raha hoon…') { for (const m of [$('#mic'), $('#mic2')]) m.classList.toggle('busy', b); if (b) $('#hint').textContent = msg; }

async function startListening() {
  // The mic pressed on another screen while a card waits: show the card here first, so a "haan" never saves something unseen.
  if (pending || ask) cardHere();
  if (listening) {
    // A tap while hands-free means "stop listening for now".
    if (handsFree) { setHandsFree(false); $('#hint').textContent = 'Lagataar sunna band. Mic dabakar boliye.'; return; }
    listening.stop(); return;
  }
  stopSpeaking();
  // No internet: the website's voice can't work, so buttons. The Android app still tries (its recognizer may work offline).
  if (!navigator.onLine && !isNative()) { openPad(); $('#hint').textContent = 'Internet nahi hai. Button se likhiye, sab save hoga.'; return; }
  if (!canListen()) {
    // No free recognition in this browser (Firefox, some iPhones): use the cloud if it is set up.
    if (ai.stt && canRecord()) return cloudListen();
    $('#hint').textContent = 'Is browser mein voice nahi chalti. Chrome kholiye, ya neeche likhiye.';
    return;
  }
  setMic('on');
  showLive('');
  const waitingReply = !!(pending || ask);
  // Record alongside Chrome only if cloud hearing is on and this phone can share the mic.
  const record = ai.stt && canRecord() && pref('bolo.recMode', 'parallel') === 'parallel';
  // Waiting for "Sahi hai?": a clear "haan" (or a lone "nahi") needs no long pause before Bolo acts.
  // A "nahi" followed by more words ("nahi, 600") still waits, since a correction may be coming.
  const quickStop = waitingReply ? (t) => {
    const yn = yesNo(t);
    if (yn.answer === 'yes') return 350;
    if (yn.answer === 'no' && !yn.rest) return 700;
    return null;
  } : null;
  const l = listenOnce({ lang: ui.lang, onInterim: showLive, record, quickStop });
  listening = l;
  try {
    const text = await l;
    const recording = await l.recording.catch(() => null);
    listening = null;
    setMic('off');
    chromeMissedVoiced = 0;
    handleText(text, true, l.alternatives || [], recording);
  } catch (err) {
    const recording = await l.recording.catch(() => null);
    listening = null;
    setMic('off');
    if (err.code === 'aborted') return;
    // Chrome failed, but the recording has speech in it: let the cloud hear it.
    if (recording?.voiced && ['no-speech', 'network', 'audio-capture'].includes(err.code)) {
      // Some phones can't give the mic to Chrome and the recorder at once. After it happens twice,
      // stop recording in parallel on this phone (and ask to repeat instead when needed).
      if (err.code === 'audio-capture' || ++chromeMissedVoiced >= 2) setPref('bolo.recMode', 'seq');
      const ct = await cloudHear(recording);
      if (ct) return handleText(ct, true, [], null, 'cloud');
    }
    if (err.code === 'audio-capture' && record) { setPref('bolo.recMode', 'seq'); $('#hint').textContent = 'Mic phir se dabaiye.'; return; }
    if (err.code === 'no-speech') {
      if (waitingReply) { $('#hint').textContent = 'Haan ya Nahi dabaiye, ya mic dabakar boliye.'; return; }
      // Hands-free: a quiet moment between customers is normal. Listen again; stop after five in a row.
      if (handsFree) {
        if (++hfQuiet >= 5) return setHandsFree(false, 'Kaafi der se kuch nahi suna, lagataar sunna band kiya.');
        $('#hint').textContent = 'Sun raha hoon… (rokne ke liye "bas" boliye)';
        return keepListening();
      }
      failures++;
      if (failures >= 2) { openPad(); say('Shor zyada hai? Button se likh dijiye.'); } else say('Kuch sunai nahi diya. Phir se boliye.');
    } else if (err.code === 'not-allowed') {
      if (handsFree) setHandsFree(false);
      $('#hint').textContent = 'Mic ki permission nahi mili. Neeche likhiye ya button se likhiye.';
    } else if (err.code === 'network') {
      if (handsFree) setHandsFree(false);
      openPad(); $('#hint').textContent = 'Internet kamzor hai. Button se likhiye, sab save hoga.';
    } else {
      $('#hint').textContent = 'Mic chalu nahi hua. Phir se dabaiye.';
    }
  }
}

/** Listen with the recorder only and let the cloud transcribe (no Chrome recognition). */
async function cloudListen() {
  if (!cloudCreditLeft(storage, 'stt', CLOUD_STT_PER_DAY)) { $('#hint').textContent = 'Aaj ki cloud seema poori. Likh kar ya button se chalaiye.'; return; }
  setMic('on');
  showLive('');
  const r = startRecorder({ autoStop: true, silenceMs: 1300, maxMs: 15000 });
  listening = { stop: r.stop, abort: r.stop };
  const recording = await r.done;
  listening = null;
  setMic('off');
  if (!recording) { $('#hint').textContent = 'Mic ki permission nahi mili. Neeche likhiye ya button se likhiye.'; return; }
  if (!recording.voiced) { $('#hint').textContent = 'Kuch sunai nahi diya. Mic dabakar phir boliye.'; return; }
  const text = await cloudHear(recording);
  if (!text) { failures++; return failures >= 2 ? (openPad(), say('Samajh nahi aaya. Button se likh dijiye.')) : say('Samajh nahi aaya. Phir se boliye.'); }
  return handleText(text, true, [], null, 'cloud');
}

/* ------------------------------ rendering ------------------------------ */
function renderCard(html, scroll = true) {
  const card = $('#card');
  if (!html) { card.classList.add('hidden'); card.innerHTML = ''; return; }
  card.innerHTML = html;
  card.classList.remove('hidden');
  cardHere();
  if (scroll) card.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function showInfo(icon, text, extra = '', big = null) {
  renderCard(`<div class="card-head"><span class="badge info">${icon}</span><button class="x" data-act="close" aria-label="Band karo">✕</button></div>` +
    (big != null ? `<div class="amount">₹${R(big)}</div>` : '') + `<p class="say">${esc(text)}</p>${extra}`);
}

function renderConfirm() {
  const e = pending;
  const who = e.person ? `<div class="who"><button type="button" class="editable" data-act="edit-person" aria-label="Naam badlo">👤 ${esc(e.person.name)} <i>✏️</i></button>${e.person.isNew ? ' <em>naya grahak</em>' : ''}` +
    (e.person.id ? ` <small>${balanceOf(e.person) < 0 ? `abhi ₹${R(-balanceOf(e.person))} advance` : `abhi baaki ₹${R(balanceOf(e.person))}`}</small>` : '') + '</div>' : '';
  const items = e.items?.filter((i) => i.name || i.qty).length
    ? `<ul class="items">${e.items.map((i) => `<li><span>${esc(i.name || '—')}${i.qty ? ` <small>${R(i.qty)} ${esc(i.unit || '')}</small>` : ''}</span>` +
      `${i.amount != null && e.items.length > 1 ? `<b>₹${R(i.amount)}</b>` : ''}</li>`).join('')}</ul>` : '';
  let modes = '';
  if (e.splits?.length) {
    modes = `<div class="splits">${e.splits.map((s) => `<span class="chip on">${s.mode === 'upi' ? '📱 UPI' : '💵 Cash'} ₹${R(s.amount)}</span>`).join('')}</div>`;
  } else if (e.intent !== 'credit_given' && !GALLA_ONLY.includes(e.intent)) {
    modes = `<div class="modes"><button data-act="mode" data-mode="cash" class="chip ${e.mode === 'cash' ? 'on' : ''}">💵 Cash</button>` +
      `<button data-act="mode" data-mode="upi" class="chip ${e.mode === 'upi' ? 'on' : ''}">📱 UPI</button>` +
      `${e.modeDefaulted ? '<small class="muted">Nahi bola, isliye cash maana</small>' : ''}</div>`;
  }
  const flipOpts = ui.book === 'dukaan' ? ['sale', 'purchase', 'expense'] : ['expense', 'income'];
  const flip = flipOpts.includes(e.intent)
    ? `<div class="flip">${flipOpts.map((k) => `<button data-act="intent" data-intent="${k}" class="chip ${e.intent === k ? 'on' : ''}">${ICON[k]} ${LABEL[k]}</button>`).join('')}</div>` : '';
  const big = e.bigCheck ? `<div class="warn">⚠️ Aapke usual amount se bahut bada. ₹${R(e.amount)} sahi hai, ya ₹${R(e.bigCheck.alt)}?` +
    ` <button data-act="alt" class="chip">₹${R(e.bigCheck.alt)} karo</button></div>` : '';
  const src = e.source === 'ai' ? '<small class="muted">✨ AI se samjha</small>' : '';
  renderCard(`<div class="card-head"><span class="badge ${e.intent}">${ICON[e.intent]} ${LABEL[e.intent]}</span>${src}` +
    `<button class="x" data-act="cancel" aria-label="Cancel">✕</button></div>${who}${(e.items?.length || 0) < 2 ? `<button type="button" class="amount editable" data-act="edit-amount" aria-label="Rakam badlo">₹${R(e.amount)} <i>✏️</i></button>` : `<div class="amount">₹${R(e.amount)}</div>`}${items}${modes}${flip}${big}` +
    `<p class="say">${esc(readback(e))}</p>` +
    '<div class="actions"><button class="btn yes" data-act="yes">✓ Haan, sahi hai</button><button class="btn no" data-act="no">✗ Nahi</button></div>');
}

function renderAsk() {
  const { q, entry } = ask;
  let body = '';
  if (q.options) body = `<div class="opts">${q.options.map((o, i) => `<button class="btn opt" data-act="opt" data-i="${i}">${esc(o)}</button>`).join('')}</div>`;
  if (q.type === 'amount') body = '<form class="inline" data-form="amount"><input inputmode="decimal" placeholder="₹ amount" aria-label="Amount"><button class="btn yes">OK</button></form>';
  if (q.type === 'app-text') body = '<form class="inline" data-form="person"><input placeholder="Naam" aria-label="Naam"><button class="btn yes">OK</button></form>';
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
      card('Galle mein', `₹${R(store.galla())}`, gallaSub(from), 'tap', 'opening-edit') +
      card('Kul baaki', `₹${R(dues.reduce((a, c) => a + c.balance, 0))}`, `${dues.length} log · ${dues.filter((d) => d.days >= 15).length} purane`, 'warn');
  } else {
    const t = store.totals(from, Infinity, 'ghar');
    const { thisM, lastM } = store.monthCompare();
    const up = CATS.map((c) => ({ c, now: thisM.byCategory[c] || 0, last: lastM.byCategory[c] || 0 }))
      .filter((x) => x.last > 0 && x.now > x.last * 1.3).sort((a, b) => b.now / b.last - a.now / a.last)[0];
    html = card('Aaj kharcha', `₹${R(t.expense)}`, thisM.income ? `Is mahine aamdani ₹${R(thisM.income)}` : '') + card('Is mahine kharcha', `₹${R(thisM.expense)}`, `Pichla mahina ₹${R(lastM.expense)}`) +
      (up ? card('Dhyan dein', `${up.c}`, `${Math.round((up.now / up.last - 1) * 100)}% zyada`, 'warn') : card('Sab theek', '👍', 'koi category upar nahi'));
  }
  $('#summary').innerHTML = html;
  function gallaSub(today) {
    const ck = store.cashChecks(today).list[0];
    if (!ck) return store.state.openingCash ? `subah ke ₹${R(store.state.openingCash)} milakar · gina nahi` : 'aaj ka cash · gina nahi';
    return ck.diff === 0 ? 'gina: ✓ barabar' : `gina: ₹${R(Math.abs(ck.diff))} ${ck.diff < 0 ? 'kam' : 'zyada'}`;
  }
  function card(label, value, sub, cls = '', act = '') {
    const a = act ? ` role="button" tabindex="0" data-act="${act}"` : '';
    return `<div class="stat ${cls}"${a}><small>${label}${act ? ' ✏️' : ''}</small><b>${value}</b><span>${sub}</span></div>`;
  }
}

// Screens: 🎙️ Bolo (home: talk, today's numbers, settings) and one full screen per list, picked
// from the bottom bar. Lists have search, filters and "aur dikhao" paging, so a shop with hundreds of
// customers or thousands of entries stays usable.
function tabsFor(book) {
  return book === 'dukaan'
    ? [['home', '🎙️', 'Bolo'], ['khata', '📒', 'Khata'], ['entries', '🧾', 'Entries'], ['report', '📄', 'Record']]
    : [['home', '🎙️', 'Bolo'], ['entries', '🧾', 'Kharche'], ['cats', '📊', 'Categories']];
}
const PAGE = 50;
// What each screen is showing; kept while moving between screens.
const view = {
  khata: { q: '', show: 'all', sort: 'due', limit: PAGE },
  entries: { q: '', period: 'all', kind: 'all', limit: PAGE },
  report: { month: 0 }, // 0 = this month, -1 = last month...
};

/**
 * Open a screen. Android's back button (and the browser's) returns to 🎙️ Bolo: opening a screen from
 * home adds one history step, moving between screens replaces it.
 */
function setTab(t, { fromHistory = false } = {}) {
  if (!fromHistory) {
    const onScreen = !!history.state?.tab;
    if (t === 'home') { if (onScreen) { history.back(); return; } }
    else if (onScreen) history.replaceState({ tab: t }, '');
    else history.pushState({ tab: t }, '');
  }
  const changed = ui.tab !== t;
  ui.tab = t;
  renderPanel();
  if (changed) window.scrollTo(0, 0);
}
globalThis.addEventListener?.('popstate', (ev) => setTab(ev.state?.tab || 'home', { fromHistory: true }));
// Android's back button (MainActivity asks here first): close the sheet on top, else go back to the
// 🎙️ Bolo screen. false = nothing to close, so Android does its usual thing.
globalThis.boloBack = () => {
  if ((pending || ask) && !cardAway()) { stopSpeaking(); listening?.abort(); cancelAll(); return true; }
  const closers = { entry: closeEntry, cust: closeCust, pad: closePad, shops: closeShops, help: closeHelp, parchi: closeParchi };
  for (const id of ['parchi', 'entry', 'cust', 'pad', 'shops', 'help']) {
    if (!$(`#${id}`).classList.contains('hidden')) { closers[id](); renderAll(); return true; }
  }
  if (ui.tab !== 'home') { setTab('home'); return true; }
  return false;
};

function renderPanel() {
  const tabs = tabsFor(ui.book);
  if (!tabs.some(([k]) => k === ui.tab)) ui.tab = 'home';
  $('#tabs').innerHTML = tabs.map(([k, icon, label]) =>
    `<button role="tab" data-tab="${k}" class="${ui.tab === k ? 'on' : ''}" aria-selected="${ui.tab === k}"><span aria-hidden="true">${icon}</span>${label}</button>`).join('');
  const home = ui.tab === 'home';
  $('#home').classList.toggle('hidden', !home);
  $('#screen').classList.toggle('hidden', home);
  dock(); // the observer sees home <-> list, not one list to another
  if (home) return;
  const p = $('#screen');
  if (ui.tab === 'khata') p.innerHTML = khataScreen();
  else if (ui.tab === 'entries') p.innerHTML = entriesScreen();
  else if (ui.tab === 'report') p.innerHTML = reportScreen();
  else if (ui.tab === 'cats') p.innerHTML = catsScreen();
  fillList();
}

/** Only the list part, so typing in the search box keeps its focus. */
function fillList() {
  const box = $('#scrList');
  if (!box) return;
  if (ui.tab === 'khata') box.innerHTML = khataList();
  if (ui.tab === 'entries') box.innerHTML = entriesList();
}

const chip = (group, value, label, on) => `<button type="button" class="chip ${on ? 'on' : ''}" data-act="view-set" data-group="${group}" data-value="${value}">${label}</button>`;
const lower = (x) => String(x ?? '').toLowerCase();
/** Does `text` contain the search, in Latin or Devanagari ("sunita" finds "सुनीता" and the other way round)? */
const found = (q, ...texts) => {
  if (!q) return true;
  const ql = lower(q).trim(), qt = lower(transliterate(q)).trim();
  return texts.some((t) => { const tl = lower(t); return tl.includes(ql) || lower(transliterate(t)).includes(qt); });
};
const more = (shown, total) => (total > shown ? `<button type="button" class="btn ghost" data-act="view-more">Aur dikhao (${total - shown} aur)</button>` : '');

/* ---------- 📒 Khata: customers ---------- */
function khataRows() {
  return store.customers().map((c) => {
    const balance = store.balance(c.id), since = store.dueSince(c.id);
    const last = store.state.entries.reduce((m, e) => (e.personId === c.id && e.ts > m ? e.ts : m), 0);
    return { ...c, balance, last, days: since ? Math.floor((Date.now() - since) / 86400000) : 0 };
  });
}
function khataScreen() {
  const v = view.khata, rows = khataRows();
  const due = rows.filter((c) => c.balance > 0), adv = rows.filter((c) => c.balance < 0);
  const totalDue = due.reduce((a, c) => a + c.balance, 0);
  return `<div class="scrhead"><h2>📒 Khata</h2><button class="btn yes sm" data-act="cust-new">➕ Naya grahak</button></div>` +
    `<p class="muted">${rows.length} grahak · ₹${R(totalDue)} baaki (${due.length} log)</p>` +
    `<input type="search" class="search" data-search="khata" value="${esc(v.q)}" placeholder="🔍 Naam ya number se dhoondo" aria-label="Grahak dhoondo">` +
    `<div class="chips">${chip('show', 'all', `Sab ${rows.length}`, v.show === 'all')}${chip('show', 'due', `Baaki ${due.length}`, v.show === 'due')}` +
    `${chip('show', 'adv', `Advance ${adv.length}`, v.show === 'adv')}${chip('show', 'clear', `Saaf ${rows.length - due.length - adv.length}`, v.show === 'clear')}</div>` +
    `<div class="chips">${chip('sort', 'due', 'Zyada baaki pehle', v.sort === 'due')}${chip('sort', 'old', 'Purana baaki pehle', v.sort === 'old')}` +
    `${chip('sort', 'recent', 'Haal ki entry', v.sort === 'recent')}${chip('sort', 'name', 'Naam A–Z', v.sort === 'name')}</div>` +
    '<div class="panel" id="scrList"></div>';
}
function khataList() {
  const v = view.khata;
  const sorters = { due: (a, b) => b.balance - a.balance, old: (a, b) => b.days - a.days || b.balance - a.balance,
    recent: (a, b) => b.last - a.last, name: (a, b) => a.name.localeCompare(b.name) };
  const rows = khataRows()
    .filter((c) => (v.show === 'due' ? c.balance > 0 : v.show === 'adv' ? c.balance < 0 : v.show === 'clear' ? c.balance === 0 : true))
    .filter((c) => found(v.q, c.name, c.phone))
    .sort(sorters[v.sort] || sorters.due);
  if (!rows.length) return `<p class="muted">${v.q ? `"${esc(v.q)}" naam ka koi grahak nahi.` : 'Abhi koi grahak nahi. Boliye: "Naya grahak Raju"'}</p>`;
  return rows.slice(0, v.limit).map((c) => `<div class="row"><span><button class="cname" data-act="cust-open" data-id="${c.id}">${esc(c.name)}${c.phone ? ' <i title="Number saved">📞</i>' : ''} ›</button>` +
      `${c.balance > 0 ? ` <small class="${c.days >= 15 ? 'late' : ''}">${c.days ? `${c.days} din` : 'aaj'}</small>` : ''}</span>` +
      `<b class="${c.balance > 0 ? 'due' : c.balance < 0 ? 'adv' : ''}">${c.balance > 0 ? `₹${R(c.balance)} baaki` : c.balance < 0 ? `₹${R(-c.balance)} advance` : 'saaf'}</b>` +
      (c.balance > 0 ? `<a class="btn wa sm" target="_blank" rel="noopener" href="${esc(waLink(c))}" aria-label="WhatsApp reminder">📲</a>` : '<span class="sp"></span>') + '</div>').join('') +
    more(Math.min(v.limit, rows.length), rows.length);
}

/* ---------- 🧾 Entries ---------- */
const KINDS = {
  dukaan: [['all', 'Sab'], ['credit_given', 'Udhaar'], ['payment_received', 'Jama'], ['sale', 'Bikri'], ['purchase', 'Maal'], ['expense', 'Kharcha'], ['galla', 'Galla']],
  ghar: [['all', 'Sab'], ['expense', 'Kharcha'], ['income', 'Aamdani']],
};
const PERIODS = [['today', 'Aaj'], ['yesterday', 'Kal'], ['week', '7 din'], ['month', 'Is mahine'], ['all', 'Sab']];
function entriesShown() {
  const v = view.entries;
  const [from, to] = v.period === 'all' ? [0, Infinity] : store.periodRange(v.period);
  return store.state.entries
    .filter((e) => e.book === ui.book && e.ts >= from && e.ts < to)
    .filter((e) => (v.kind === 'all' ? true : v.kind === 'galla' ? e.intent === 'cash_out' || e.intent === 'cash_in' : e.intent === v.kind))
    .filter((e) => found(v.q, store.customer(e.personId)?.name, e.text, e.category, (e.items || []).map((i) => i.name).join(' '), String(e.amount)))
    .sort((a, b) => b.ts - a.ts);
}
function entriesScreen() {
  const v = view.entries, list = entriesShown();
  const inflow = (e) => ['sale', 'payment_received', 'income', 'cash_in'].includes(e.intent);
  const plus = list.filter(inflow).reduce((a, e) => a + e.amount, 0), minus = list.filter((e) => !inflow(e)).reduce((a, e) => a + e.amount, 0);
  return `<div class="scrhead"><h2>🧾 ${ui.book === 'ghar' ? 'Kharche' : 'Entries'}</h2><button class="btn ghost sm" data-act="undo">↩ Last wala hatao</button></div>` +
    `<p class="muted">${list.length} entries · <span class="in">+₹${R(plus)}</span> · <span class="out">−₹${R(minus)}</span></p>` +
    `<input type="search" class="search" data-search="entries" value="${esc(v.q)}" placeholder="🔍 Naam, cheez ya rakam" aria-label="Entry dhoondo">` +
    `<div class="chips">${PERIODS.map(([k, l]) => chip('period', k, l, v.period === k)).join('')}</div>` +
    `<div class="chips">${KINDS[ui.book].map(([k, l]) => chip('kind', k, l, v.kind === k)).join('')}</div>` +
    '<div class="panel" id="scrList"></div>';
}
function entriesList() {
  const v = view.entries, list = entriesShown();
  if (!list.length) return `<p class="muted">${v.q ? `"${esc(v.q)}" se koi entry nahi mili.` : 'Is samay ki koi entry nahi.'}</p>`;
  // Grouped by day, with each day's money in and out.
  const shown = list.slice(0, v.limit);
  const dayOf = (t) => new Date(t).toDateString();
  const today = dayOf(Date.now()), yest = dayOf(Date.now() - 86400000);
  let html = '', cur = null;
  for (const e of shown) {
    const d = dayOf(e.ts);
    if (d !== cur) {
      cur = d;
      const label = d === today ? 'Aaj' : d === yest ? 'Kal' : new Date(e.ts).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
      html += `<div class="dayhead">${label}</div>`;
    }
    html += entryRow(e);
  }
  return html + more(shown.length, list.length);
}

/* ---------- 📄 Record (monthly report) ---------- */
function reportScreen() {
  const at = new Date(); at.setDate(1); at.setMonth(at.getMonth() + view.report.month);
  const rep = store.monthReport(at.getTime());
  const t = rep.totals;
  const month = new Date(rep.from).toLocaleString('en-IN', { month: 'long', year: 'numeric' });
  const net = t.sale - t.purchase - t.expense;
  return `<div class="scrhead monthnav"><button class="btn ghost sm" data-act="view-month" data-value="-1" aria-label="Pichla mahina">‹</button>` +
    `<h2>📄 ${month}</h2><button class="btn ghost sm" data-act="view-month" data-value="1" aria-label="Agla mahina" ${view.report.month >= 0 ? 'disabled' : ''}>›</button></div>` +
    `<div class="panel"><div class="report" id="report"><h3>${esc(store.state.shopName)} · ${month}</h3>` +
    '<p class="muted">Mahine ka record: bikri, kharcha aur udhaar, roz ki entries se. Loan ya supplier credit ke liye income proof ki tarah dikhaya ja sakta hai.</p>' +
    '<table><tbody>' +
    `<tr><td>Kul bikri</td><td>₹${R(t.sale)}</td></tr><tr><td>&nbsp;· Cash</td><td>₹${R(t.saleCash)}</td></tr><tr><td>&nbsp;· UPI</td><td>₹${R(t.saleUpi)}</td></tr>` +
    `<tr><td>Maal kharida</td><td>₹${R(t.purchase)}</td></tr><tr><td>Dukaan kharcha</td><td>₹${R(t.expense)}</td></tr>` +
    `<tr class="tot"><td>Bachat (bikri − maal − kharcha)</td><td>₹${R(net)}</td></tr>` +
    `<tr><td>Udhaar diya</td><td>₹${R(t.credit)}</td></tr><tr><td>Udhaar wasooli</td><td>₹${R(t.collected)}</td></tr>` +
    `<tr><td>Abhi bazaar mein baaki</td><td>₹${R(rep.outstanding)}</td></tr><tr><td>Dukaan khuli (din)</td><td>${rep.activeDays}</td></tr>` +
    `<tr><td>Galla milan (gina)</td><td>${rep.cash.list.length} din · ${rep.cash.shortDays ? `${rep.cash.shortDays} din kam, kul ₹${R(rep.cash.shortTotal)}` : 'kabhi kam nahi'}</td></tr>` +
    '</tbody></table><h4>Roz ka hisaab</h4>' + (rep.days.length
      ? '<table class="days"><thead><tr><th>Din</th><th>Bikri</th><th>Maal+Kharcha</th><th>Wasooli</th></tr></thead><tbody>' +
        rep.days.map((d) => `<tr><td>${new Date(d.day).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</td><td>₹${R(d.sale)}</td>` +
          `<td>₹${R(d.purchase + d.expense)}</td><td>₹${R(d.collected)}</td></tr>`).join('') + '</tbody></table>'
      : '<p class="muted">Is mahine koi entry nahi.</p>') +
    '</div><button class="btn ghost" data-act="print">🖨️ Print / PDF</button></div>';
}

/* ---------- 📊 Categories (Ghar) ---------- */
function catsScreen() {
  const { thisM, lastM } = store.monthCompare();
  const max = Math.max(1, ...CATS.map((c) => Math.max(thisM.byCategory[c] || 0, lastM.byCategory[c] || 0)));
  return '<div class="scrhead"><h2>📊 Categories</h2></div><div class="panel"><p class="muted">Is mahine vs pichla poora mahina</p>' + CATS.filter((c) => thisM.byCategory[c] || lastM.byCategory[c]).map((c) => {
    const now = thisM.byCategory[c] || 0, last = lastM.byCategory[c] || 0;
    const hot = last > 0 && now > last * 1.3;
    return `<div class="bar ${hot ? 'hot' : ''}"><div class="bl"><span>${c}</span><b>₹${R(now)}</b><small>pichla ₹${R(last)}${hot ? ` · ${Math.round((now / last - 1) * 100)}% zyada` : ''}</small></div>` +
      `<div class="track"><i style="width:${(now / max) * 100}%"></i><u style="width:${(last / max) * 100}%"></u></div></div>`;
  }).join('') + '</div>';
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

function renderAll() {
  renderBook(); renderSummary(); renderPanel(); renderExamples(); renderBackupNote();
  // An open page follows what was just said ("isko 500 udhaar" with the customer's page open).
  if (cust?.mode === 'view') renderCust();
  if (ent?.mode === 'view') renderEntry();
}
function setBook(book) {
  ui.book = book; setPref('bolo.book', book);
  cancelAll();
  renderAll();
}

let toastTimer;
function toast(text, action = false) {
  const t = $('#toast');
  const btn = action === true ? '<button data-act="undo">Undo</button>'
    : action ? `<button data-act="${action.act}" data-id="${esc(action.id || '')}">${esc(action.label)}</button>` : '';
  t.innerHTML = `<span>${esc(text)}</span>${btn}`;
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
    const opts = ui.book === 'dukaan' ? ['sale', 'credit_given', 'payment_received', 'purchase', 'expense', 'cash_out'] : ['expense', 'income', 'credit_given', 'payment_received'];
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
  else if (s.step === 'amount') s.step = GALLA_ONLY.includes(e.intent) ? 'done' : ['credit_given', 'payment_received'].includes(e.intent) ? 'person' : e.intent === 'expense' && ui.book === 'ghar' ? 'category' : e.intent === 'credit_given' ? 'done' : 'mode';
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

/* ------------------------------ shops ------------------------------ */
let shopUI = null; // { mode: 'list' | 'add' | 'rename' | 'confirmDelete', id, error }
const SHOP_ERR = { empty: 'Dukaan ka naam likhiye.', exists: 'Is naam ki dukaan pehle se hai.', full: 'Is phone mein aur dukaan nahi jud sakti (20 tak).', last: 'Aakhri dukaan nahi hata sakte.', missing: 'Yeh dukaan ab nahi hai.' };
function openShops(mode = 'list', id = null) { shopUI = { mode, id }; renderShops(); $('#shops').classList.remove('hidden'); if (mode !== 'list') setTimeout(() => $('#shops input[name="name"]')?.focus(), 50); }
function closeShops() { $('#shops').classList.add('hidden'); shopUI = null; }
function renderShops() {
  const s = shopUI;
  if (!s) return;
  const list = shops.list();
  const shop = s.id ? list.find((x) => x.id === s.id) : null;
  let title = '🏪 Meri dukaanein';
  let body = '';
  const back = '<button type="button" class="btn no" data-sh="list">Rehne do</button>';
  if (s.mode === 'add' || s.mode === 'rename') {
    title = s.mode === 'add' ? '➕ Nayi dukaan' : `✏️ ${esc(shop?.name)}`;
    body = '<form class="cform" data-form="shop" novalidate>' +
      `<label>Dukaan ka naam<input name="name" value="${esc(s.mode === 'rename' ? shop?.name : '')}" maxlength="40" autocomplete="off" placeholder="Jaise: Gupta General Store"></label>` +
      (s.mode === 'add' ? '<p class="muted">Nayi dukaan ka khata khaali shuru hoga. Purani dukaan ka data waisa hi rahega.</p>' : '') +
      (s.error ? `<p class="warn">${esc(s.error)}</p>` : '') +
      `<div class="actions"><button class="btn yes">✓ Save</button>${back}</div></form>`;
  } else if (s.mode === 'confirmDelete' && shop) {
    const st = shops.stats(shop.id);
    title = `🗑️ ${esc(shop.name)}`;
    body = `<p class="q">"${esc(shop.name)}" aur uska poora khata mita dein?</p>` +
      `<p class="warn">${st.entries} entries aur ${st.customers} grahak hamesha ke liye hat jayenge. Yeh wapas nahi aayega.${shop.active ? ' Pehle backup bhej lijiye.' : ''}</p>` +
      `<div class="actions"><button class="btn yes danger" data-sh="do-delete" data-id="${shop.id}">🗑️ Haan, mitao</button>${back}</div>`;
  } else {
    body = list.map((x) => {
      const st = shops.stats(x.id);
      return `<div class="row shoprow${x.active ? ' on' : ''}">` +
        `<span role="button" tabindex="0" class="tap" data-sh="open" data-id="${x.id}">${x.active ? '✅' : '🏪'} <b>${esc(x.name)}</b><small>${x.active ? 'Abhi khuli hai · ' : ''}${st.customers} grahak · ${st.entries} entries</small></span>` +
        `<button class="btn sm opt" data-sh="rename" data-id="${x.id}" aria-label="${esc(x.name)} ka naam badlo">✏️</button>` +
        (list.length > 1 ? `<button class="btn sm opt" data-sh="delete" data-id="${x.id}" aria-label="${esc(x.name)} mitao">🗑️</button>` : '') + '</div>';
    }).join('') +
      (s.error ? `<p class="warn">${esc(s.error)}</p>` : '') +
      '<div class="actions one"><button class="btn yes" data-sh="add">➕ Nayi dukaan jodo</button></div>' +
      '<p class="muted">Har dukaan ka khata alag rehta hai. Dukaan par tap karke kholiye.</p>';
  }
  $('#shops').innerHTML = `<div class="sheet-in"><div class="card-head"><b>${title}</b><button class="x" data-sh="close" aria-label="Band karo">✕</button></div>${body}</div>`;
}
function switchShop(id) {
  if (id === shops.active()) { closeShops(); return; }
  stopSpeaking(); listening?.abort();
  if (shops.switchTo(id).error) { shopUI.error = SHOP_ERR.missing; renderShops(); return; }
  location.reload(); // simplest way to load the other khata everywhere at once
}
function onShopsClick(ev) {
  if (ev.target === ev.currentTarget) return closeShops(); // tap outside the sheet
  const b = ev.target.closest('[data-sh]');
  if (!b) return;
  const id = b.dataset.id;
  switch (b.dataset.sh) {
    case 'close': return closeShops();
    case 'list': return openShops('list');
    case 'add': return openShops('add');
    case 'rename': return openShops('rename', id);
    case 'delete': return openShops('confirmDelete', id);
    case 'open': return switchShop(id);
    case 'do-delete': {
      const wasActive = id === shops.active();
      const r = shops.remove(id);
      if (r.error) { shopUI = { mode: 'list', error: SHOP_ERR[r.error] }; return renderShops(); }
      if (wasActive) { location.reload(); return; }
      toast('✓ Dukaan hata di');
      return openShops('list');
    }
    default:
  }
}
function onShopsSubmit(ev) {
  if (ev.target.dataset.form !== 'shop') return;
  ev.preventDefault();
  const name = ev.target.elements.name.value;
  const s = shopUI;
  const r = s.mode === 'add' ? shops.add(name) : shops.rename(s.id, name);
  if (r.error) { s.error = SHOP_ERR[r.error]; renderShops(); return; }
  if (s.mode === 'rename') {
    if (s.id === shops.active()) { store.setShopName(r.shop.name); renderAll(); }
    toast('✓ Naam badal diya');
    return openShops('list');
  }
  // A new shop opens right away, empty, ready for its first entry.
  shops.switchTo(r.shop.id);
  location.reload();
}

/* ------------------------------ events ------------------------------ */
function bind() {
  // Tap to talk (stops by itself on silence), or press and hold: Bolo stops listening the moment you let go.
  let downAt = 0, held = false;
  // iPhone Safari counts a tap only when the finger lifts (touchend/click), not when it touches.
  // Sound must be unlocked and the mic started from those, so iPhone gets plain tap-to-talk.
  for (const ev of ['touchend', 'click', 'keydown']) document.addEventListener(ev, unlockAudio, { capture: true });
  for (const mic of [$('#mic'), $('#mic2')]) {
    if (isIOS()) { mic.addEventListener('click', () => { if (listening) listening.stop(); else startListening(); }); continue; }
    mic.addEventListener('pointerdown', () => { downAt = Date.now(); held = false; if (!listening) startListening(); else downAt = 0; });
    mic.addEventListener('pointerup', () => { if (downAt && Date.now() - downAt > 450 && listening) { held = true; listening.stop(); } });
    mic.addEventListener('click', (ev) => {
      if (ev.pointerType === 'mouse' || ev.pointerType === 'touch' || ev.pointerType === 'pen') { if (!downAt && !held && listening) listening.stop(); return; }
      startListening(); // keyboard
    });
  }
  // The dock shows the mic, the card and what Bolo heard or said whenever the home screen isn't in view.
  const docker = new MutationObserver(dock);
  for (const id of ['home', 'cust', 'entry', 'shops', 'pad', 'help']) docker.observe($(`#${id}`), { attributes: true, attributeFilter: ['class'] });
  // With a card up, the card has Bolo's words, so the dock shows what was heard; otherwise Bolo's reply.
  const talk = new MutationObserver(() => { const heard = $('#live').textContent; dockSays((!$('#card').classList.contains('hidden') || listening) && heard ? heard : $('#hint').textContent); });
  for (const id of ['hint', 'live']) talk.observe($(`#${id}`), { childList: true, characterData: true, subtree: true });
  $('#optShort').checked = opt.short();
  $('#optAuto').checked = opt.auto();
  $('#optShort').addEventListener('change', (ev) => setPref('bolo.short', ev.target.checked ? '1' : '0'));
  $('#optAuto').addEventListener('change', (ev) => setPref('bolo.auto', ev.target.checked ? '1' : '0'));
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
  // Hands-free needs listening without a tap, which iPhone Safari doesn't allow.
  if (canListen() && !isIOS()) $('#handsFree').classList.remove('hidden');
  $('#handsFree').addEventListener('click', () => setHandsFree(!handsFree));
  $('#bookSwitch').addEventListener('click', (ev) => {
    const b = ev.target.closest('button[data-book]');
    if (!b) return;
    setBook(b.dataset.book);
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
    else if (act === 'no') { stopSpeaking(); listening?.abort(); cancelAll(NOT_WRITTEN, { keepHeard: true }); }
    else if (act === 'cancel' || act === 'close') { stopSpeaking(); listening?.abort(); cancelAll(); }
    else if (act === 'heard-edit') editHeard();
    else if (act === 'heard-close') { if (heard) { heard.edit = false; renderHeard(); } }
    else if (act === 'heard-alt') resubmit(heard?.alts[Number(a.dataset.i)]);
    else if (act === 'pad') openPad();
    else if (act === 'help') openHelp();
    else if (act === 'help-close') closeHelp();
    else if (act === 'parchi-open') openParchi(store.entry(a.dataset.id));
    else if (act === 'parchi-close') closeParchi();
    else if (act === 'parchi-share') shareParchi();
    else if (act === 'help-say') {
      // Into the box, not run at once: the examples have made-up names and amounts.
      closeSheets(); setTab('home');
      $('#typeInput').value = a.dataset.say;
      $('#typeForm').scrollIntoView({ block: 'center' });
      toast('Naam ya rakam badal kar ➤ dabaiye, ya mic se boliye');
    }
    else if (act.startsWith('edit-')) editField(act.slice(5));
    else if (act === 'mode' && pending) { pending.mode = a.dataset.mode; pending.modeDefaulted = false; renderConfirm(); }
    else if (act === 'intent' && pending) { pending.intent = a.dataset.intent; if (pending.intent !== 'purchase' && pending.intent !== 'expense') pending.category = pending.intent === 'income' ? 'Aamdani' : null; renderConfirm(); }
    else if (act === 'alt' && pending) { pending.amount = pending.bigCheck.alt; if (pending.items?.length === 1) pending.items[0].amount = pending.amount; pending.bigOk = true; pending.splits = null; confirmEntry(pending); }
    else if (act === 'opt' && ask) { stopSpeaking(); listening?.abort(); handleAnswer('', Number(a.dataset.i)); }
    else if (act === 'pick' && ask) {
      stopSpeaking(); listening?.abort();
      const c = store.customers()[Number(a.dataset.i)];
      ask.entry.person = { id: c.id, name: c.name };
      const entry = ask.entry; ask = null; route(entry);
    } else if (act === 'brief-speak') { lastViaVoice = false; say(briefingText(), { cloud: 'prefer' }); }
    else if (act === 'night-speak') { lastViaVoice = false; say(nightSummary().text, { cloud: 'prefer' }); }
    else if (act === 'night') { lastViaVoice = false; showNight(true); }
    else if (act === 'phone-contact') {
      const { id, entry } = a.dataset;
      pickContact().then((c) => { if (c?.phone) savePhoneFor(id, entry, c.phone); else if (c) toast('Is contact mein mobile number nahi mila'); });
    }
    else if (act === 'cust-new') openCustomerForm();
    else if (act === 'view-set') { const v = view[ui.tab]; v[a.dataset.group] = a.dataset.value; v.limit = PAGE; renderPanel(); }
    else if (act === 'view-more') { view[ui.tab].limit += PAGE; fillList(); }
    else if (act === 'view-month') { view.report.month = Math.min(0, view.report.month + Number(a.dataset.value)); renderPanel(); }
    else if (act === 'cust-open') openCustomer(a.dataset.id);
    else if (act === 'undo') { doUndo(); $('#toast').classList.add('hidden'); }
    else if (act === 'print') window.print();
    else if (act === 'entry-open') openEntry(a.dataset.id);
    else if (act === 'restore') { const r = store.restoreEntry(a.dataset.id); $('#toast').classList.add('hidden'); if (!r.error) { renderAll(); toast(`↩ Wapas aa gayi: ${describe(r.entry)}`); } }
    else if (act === 'fix-open') { const id = pending?.entryId; cancelAll(); if (id) openEntry(id); }
    else if (act === 'opening-edit') openingForm();
    else if (act === 'backup-share') shareBackup();
    else if (act === 'backup-file') downloadBackup();
    else if (act === 'backup-csv') downloadCSV();
    else if (act === 'backup-restore') $('#restoreFile').click();
    else if (act === 'voice-log') downloadVoiceLog();
  });
  $('#tabs').addEventListener('click', (ev) => { const b = ev.target.closest('[data-tab]'); if (b) setTab(b.dataset.tab); });
  // Search on the Khata and Entries screens: only the list is redrawn, so the keyboard stays open.
  $('#screen').addEventListener('input', (ev) => {
    const box = ev.target.closest('[data-search]');
    if (!box) return;
    const v = view[box.dataset.search];
    v.q = box.value;
    v.limit = PAGE;
    fillList();
  });

  // Enter means "done" in the correction box, as in any one-line field.
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && ev.target.id === 'heardIn') { ev.preventDefault(); ev.target.form.requestSubmit(); } });
  document.addEventListener('submit', (ev) => {
    const f = ev.target.closest('form[data-form]');
    if (!f) return;
    ev.preventDefault();
    if (f.dataset.form === 'heard') { resubmit(f.querySelector('textarea').value); return; }
    if (f.dataset.form.startsWith('pend-')) { saveField(f.dataset.form.slice(5), f.querySelector('input').value); return; }
    if (f.dataset.form === 'cust') { if (cust) saveCustForm(f); return; }
    if (f.dataset.form === 'phone') {
      const ph = normalizePhone(f.elements.phone.value);
      if (!ph) { f.querySelector('input').setCustomValidity('x'); f.querySelector('label').textContent = CUST_ERR.phone(); return; }
      stopSpeaking(); listening?.abort();
      savePhoneFor(f.dataset.id, f.dataset.entry, ph);
      return;
    }
    if (f.dataset.form === 'entry') { if (ent) saveEntryForm(f); return; }
    if (f.dataset.form === 'opening') { const a = readAmount(f.querySelector('input').value); if (a != null) doOpening(a); return; }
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
  $('#parchi').addEventListener('click', (ev) => { if (ev.target === ev.currentTarget) closeParchi(); });
  $('#help').addEventListener('click', (ev) => { if (ev.target === ev.currentTarget) closeHelp(); });
  $('#cust').addEventListener('click', onCustClick);
  $('#shops').addEventListener('click', onShopsClick);
  $('#shops').addEventListener('submit', onShopsSubmit);
  $('#shopBtn').addEventListener('click', () => openShops());
  $('#shopsOpen').addEventListener('click', () => openShops());
  $('#entry').addEventListener('click', onEntryClick);
  $('#restoreFile').addEventListener('change', restoreFromFile);
  // Keyboard users: Enter/Space on tappable rows and cards.
  document.addEventListener('keydown', (ev) => {
    if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches?.('[role="button"][data-act]')) { ev.preventDefault(); ev.target.click(); }
  });
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') { if (parchi) closeParchi(); else if (!$('#help').classList.contains('hidden')) closeHelp(); else if (ent) closeEntry(); else if (cust) closeCust(); else { closePad(); cancelAll(); } } });
}

bind();
renderAll();
// Ask the browser not to clear Bolo's data when the phone runs low on space.
navigator.storage?.persist?.().catch(() => {});
checkAI();
// Morning briefing: shown once a day when the app opens (browsers only allow speech after a tap, so 🔊 Suno plays it).
{
  const today = new Date().toDateString();
  if (pref('bolo.briefDay', '') !== today) { setPref('bolo.briefDay', today); showBriefing(false); }
}
if (!canListen()) $('#hint').textContent = 'Voice ke liye Chrome kholiye. Tab tak neeche likh kar ya button se chalaiye.';
// Offline cache for the website. Not inside the Android app: its files are already on the phone, and a
// service worker there could keep serving old files after an app update.
if ('serviceWorker' in navigator && location.protocol !== 'file:' && !isNative()) navigator.serviceWorker.register('sw.js').catch(() => {});

// Small hook so the demo can be driven from tests or the console.
window.bolo = { handleText, store };
