// Builds the Bolo test set from templates whose correct answer is known by construction.
// Nothing here runs the parser: every label comes from the template and the values put into it.
//
//   node dataset/generate.js        -> dataset/bolo-dataset.jsonl, sample-2000.jsonl, summary.json, gold.jsonl
//
// The random generator is seeded, so the output is the same on every run.
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CUSTOMERS, MANY_SHOPS, SAVE, ASK, CHOOSE_RAMESH, QUERY, CUST, FIX, COUNT, OPENING, UNDO, BACKUP, REMIND, APP, NOT_UNDERSTOOD,
  intentOf, exampleResponse,
} from './common.js';
import { gold } from './gold-source.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const SEED = 20261213;

/* ------------------------------------------------------------------ */
/* Seeded random numbers                                               */
/* ------------------------------------------------------------------ */
function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(SEED);
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const chance = (p) => rnd() < p;
const int = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));

/* ------------------------------------------------------------------ */
/* Names                                                               */
/* ------------------------------------------------------------------ */
// Customers already in the khata (see common.js). `two`: a two-word name.
const KNOWN = [
  { name: 'Sunita', lat: ['Sunita'], dev: ['सुनीता'], hon: ['didi', 'ji', 'bhabhi'], devHon: ['दीदी', 'जी', 'भाभी'] },
  { name: 'Imran', lat: ['Imran'], dev: ['इमरान'], hon: ['bhai'], devHon: ['भाई'] },
  { name: 'Pinky', lat: ['Pinky'], dev: ['पिंकी'], hon: ['didi'], devHon: ['दीदी'] },
  { name: 'Lakshmi', lat: ['Lakshmi'], dev: ['लक्ष्मी'], hon: ['ji', 'didi', 'aunty'], devHon: ['जी', 'दीदी', 'आंटी'] },
  { name: 'Gupta Ji', lat: ['Gupta ji', 'Gupta Ji'], dev: ['गुप्ता जी'], hon: [], devHon: [], noFuse: true },
  { name: 'Ramesh Patil', lat: ['Ramesh Patil'], dev: ['रमेश पाटिल'], mr: ['रमेश पाटील'], hon: [], devHon: [], two: true },
  { name: 'Ramesh Sharma', lat: ['Ramesh Sharma'], dev: ['रमेश शर्मा'], hon: [], devHon: [], two: true },
];
// "Ramesh" alone: two customers have that first name, so Bolo must ask which one.
const RAMESH = { name: 'Ramesh', ambiguous: true, lat: ['Ramesh'], dev: ['रमेश'], hon: ['bhai', 'ji'], devHon: ['भाई', 'जी'] };
// People not in the khata yet. Chosen so they don't sound like a customer or a Hindi word.
const NEW = [
  ['Rahul', 'राहुल'], ['Deepak', 'दीपक'], ['Kavita', 'कविता'], ['Salma', 'सलमा'], ['Raju', 'राजू'], ['Mohan', 'मोहन'], ['Anita', 'अनीता'],
  ['Farhan', 'फरहान'], ['Geeta', 'गीता'], ['Suresh', 'सुरेश'], ['Neha', 'नेहा'], ['Manoj', 'मनोज'], ['Arjun', 'अर्जुन'], ['Pooja', 'पूजा'],
  ['Babloo', 'बबलू'], ['Shabnam', 'शबनम'], ['Vijay Kumar', 'विजय कुमार'], ['Ravi Verma', 'रवि वर्मा'], ['Anil Yadav', 'अनिल यादव'], ['Seema Joshi', 'सीमा जोशी'],
].map(([name, dev]) => {
  const female = ['Kavita', 'Salma', 'Anita', 'Geeta', 'Neha', 'Pooja', 'Shabnam'].includes(name);
  const two = name.includes(' ');
  return { name, lat: [name], dev: [dev], hon: two ? [] : female ? ['didi', 'ji'] : ['bhai', 'ji'], devHon: two ? [] : female ? ['दीदी', 'जी'] : ['भाई', 'जी'], two, isNew: true };
});

function chooseName(pool) {
  if (pool === 'new') return pick(NEW);
  const known = KNOWN;
  if (pool === 'knownSafe') return pick(known);
  if (pool === 'known') return chance(0.12) ? RAMESH : pick(known);
  // 'any'
  const r = rnd();
  if (r < 0.08) return RAMESH;
  if (r < 0.62) return pick(known);
  return pick(NEW);
}

const FUSE_DEV = { la: 'ला', ne: 'ने', kadun: 'कडून', chya: 'च्या', cha: 'चा', che: 'चे', chi: 'ची' };
/** Name as written in the sentence. suffix: Marathi case ending fused onto the name ("सुनीताला"). */
function renderName(N, script, suffix, meta) {
  if (suffix) {
    const base = script === 'dev' ? pick(N.mr || N.dev) : pick(N.lat);
    meta.nameKind = N.ambiguous ? 'ambiguous' : N.isNew ? 'new_fused' : 'known_fused';
    return script === 'dev' ? base + FUSE_DEV[suffix] : base + suffix;
  }
  let s = script === 'dev' ? pick(N.dev) : pick(N.lat);
  const hons = script === 'dev' ? N.devHon : N.hon;
  let hon = false;
  if (hons.length && chance(0.22)) { s += ` ${pick(hons)}`; hon = true; }
  meta.nameKind = N.ambiguous ? 'ambiguous' : `${N.isNew ? 'new' : 'known'}${N.two ? '_two_word' : ''}${hon ? '_honorific' : ''}`;
  return s;
}

/* ------------------------------------------------------------------ */
/* Amounts                                                             */
/* ------------------------------------------------------------------ */
const H_LAT = [null, 'ek', 'do', 'teen', 'char', 'paanch', 'chhe', 'saat', 'aath', 'nau', 'das', 'gyarah', 'barah', 'terah', 'chaudah', 'pandrah',
  'solah', 'satrah', 'atharah', 'unnis', 'bees', 'ikkis', 'bais', 'teis', 'chaubis', 'pachchis', 'chhabbis', 'sattais', 'atthais', 'untis', 'tees',
  'ikattis', 'battis', 'taintis', 'chauntis', 'paintis', 'chhattis', 'saintis', 'adtis', 'untalis', 'chalis', 'iktalis', 'bayalis', 'taintalis',
  'chavalis', 'paintalis', 'chhiyalis', 'saintalis', 'adtalis', 'unchas', 'pachas', 'ikyavan', 'bavan', 'tirepan', 'chauvan', 'pachpan', 'chhappan',
  'sattavan', 'atthavan', 'unsath', 'saath', 'iksath', 'basath', 'tirsath', 'chaunsath', 'painsath', 'chhiyasath', 'sadsath', 'adsath', 'unhattar',
  'sattar', 'ikhattar', 'bahattar', 'tihattar', 'chauhattar', 'pachhattar', 'chhihattar', 'sathattar', 'athhattar', 'unyasi', 'assi', 'ikyasi',
  'bayasi', 'tirasi', 'chaurasi', 'pachasi', 'chhiyasi', 'sattasi', 'atthasi', 'navasi', 'nabbe', 'ikyanve', 'banve', 'tiranve', 'chauranve',
  'pachanve', 'chhiyanve', 'sattanve', 'atthanve', 'ninyanve'];
const H_DEV = [null, ...('एक दो तीन चार पांच छह सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस बीस इक्कीस बाईस तेईस चौबीस पच्चीस ' +
  'छब्बीस सत्ताईस अट्ठाईस उनतीस तीस इकतीस बत्तीस तैंतीस चौंतीस पैंतीस छत्तीस सैंतीस अड़तीस उनतालीस चालीस इकतालीस बयालीस तैंतालीस चवालीस ' +
  'पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास पचास इक्यावन बावन तिरेपन चौवन पचपन छप्पन सत्तावन अट्ठावन उनसठ साठ इकसठ बासठ तिरसठ चौंसठ ' +
  'पैंसठ छियासठ सड़सठ अड़सठ उनहत्तर सत्तर इकहत्तर बहत्तर तिहत्तर चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर उन्यासी अस्सी इक्यासी बयासी ' +
  'तिरासी चौरासी पचासी छियासी सत्तासी अट्ठासी नवासी नब्बे इक्यानवे बानवे तिरानवे चौरानवे पचानवे छियानवे सत्तानवे अट्ठानवे निन्यानवे').split(' ')];
if (H_LAT.length !== 100 || H_DEV.length !== 100) throw new Error(`number word lists: ${H_LAT.length} ${H_DEV.length}`);

/** Hindi number words: 2365 -> "do hazaar teen sau painsath", 1200 -> "barah sau". null if not sayable this way. */
function hindiWords(n, dev) {
  if (!Number.isInteger(n) || n < 10 || n >= 1e7) return null;
  const W = dev ? H_DEV : H_LAT;
  const SAU = dev ? 'सौ' : 'sau', HAZ = dev ? pick(['हज़ार', 'हजार']) : pick(['hazaar', 'hazar', 'hajar']), LAKH = dev ? 'लाख' : 'lakh';
  if (n < 100) return W[n];
  const l = Math.floor(n / 1e5), t = Math.floor((n % 1e5) / 1000), h = Math.floor((n % 1000) / 100), r = n % 100;
  // 1100-9900: "barah sau", "pachchis sau pachaas"
  if (!l && n >= 1100 && n < 10000 && n % 1000 >= 100 && chance(0.5)) return [W[Math.floor(n / 100)], SAU, r ? W[r] : ''].filter(Boolean).join(' ');
  const parts = [];
  if (l) parts.push(W[l], LAKH);
  if (t) parts.push(W[t], HAZ);
  if (h) { if (!(h === 1 && n < 200 && chance(0.5))) parts.push(W[h]); parts.push(SAU); }
  if (r) parts.push(W[r]);
  return parts.join(' ');
}

/** dedh / dhai / sawa / saade / paune: 150 -> "dedh sau", 3500 -> "saade teen hazaar". null if it doesn't fit. */
function fractionWords(n, dev) {
  const W = dev ? H_DEV : H_LAT;
  const F = dev ? { dedh: 'डेढ़', dhai: 'ढाई', sawa: 'सवा', saade: 'साढ़े', paune: 'पौने' }
    : { dedh: pick(['dedh', 'derh']), dhai: 'dhai', sawa: 'sawa', saade: pick(['saade', 'sade']), paune: 'paune' };
  const units = [[100, dev ? 'सौ' : 'sau', 1000], [1000, dev ? pick(['हज़ार', 'हजार']) : pick(['hazaar', 'hazar']), 100000], [100000, dev ? 'लाख' : 'lakh', 1e7]];
  for (const [u, word, below] of units) {
    if (n >= below || n < u) continue;
    const q = n / u;
    if (q === 1.5) return `${F.dedh} ${word}`;
    if (q === 2.5) return `${F.dhai} ${word}`;
    const k = Math.floor(q), f = q - k;
    if (f === 0.25 && k >= 1 && k <= 9) return k === 1 ? `${F.sawa} ${word}` : `${F.sawa} ${W[k]} ${word}`;
    if (f === 0.5 && k >= 3 && k <= 9) return `${F.saade} ${W[k]} ${word}`;
    if (f === 0.75 && k >= 1 && k <= 8) return `${F.paune} ${W[k + 1]} ${word}`;
  }
  return null;
}

const MR_UNITS = [null, 'एक', 'दोन', 'तीन', 'चार', 'पाच', 'सहा', 'सात', 'आठ', 'नऊ', 'दहा'];
const MR_HUNDREDS = { 100: 'शंभर', 150: 'दीडशे', 200: 'दोनशे', 250: 'अडीचशे', 300: 'तीनशे', 400: 'चारशे', 500: 'पाचशे', 600: 'सहाशे', 700: 'सातशे', 800: 'आठशे', 900: 'नऊशे' };
/** Marathi: 150 -> "दीडशे", 2500 -> "दोन हजार पाचशे". */
function marathiWords(n) {
  if (MR_HUNDREDS[n]) return MR_HUNDREDS[n];
  const t = Math.floor(n / 1000), rest = n % 1000;
  if (t >= 1 && t <= 10 && (rest === 0 || MR_HUNDREDS[rest])) return `${MR_UNITS[t]} हजार${rest ? ` ${MR_HUNDREDS[rest]}` : ''}`;
  return null;
}

const E1 = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen',
  'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const E10 = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const below100 = (n) => (n < 20 ? E1[n] : `${E10[Math.floor(n / 10)]}${n % 10 ? ` ${E1[n % 10]}` : ''}`);
function englishWords(n) {
  if (!Number.isInteger(n) || n < 10 || n >= 1e7) return null;
  const and = chance(0.15) ? 'and ' : '';
  const under1000 = (x) => (x < 100 ? below100(x) : `${E1[Math.floor(x / 100)]} hundred${x % 100 ? ` ${and}${below100(x % 100)}` : ''}`);
  if (n < 1000) return under1000(n);
  if (n < 10000 && n % 100 === 0 && n % 1000 !== 0 && chance(0.5)) return `${below100(n / 100)} hundred`; // "twelve hundred"
  if (n < 100000) return `${below100(Math.floor(n / 1000))} thousand${n % 1000 ? ` ${under1000(n % 1000)}` : ''}`;
  const l = Math.floor(n / 1e5), rest = n % 1e5;
  return `${below100(l)} lakh${rest ? ` ${englishWords(rest) || rest}` : ''}`;
}

/** 1250 -> "1,250", 125000 -> "1,25,000" */
function indianCommas(n) {
  const s = String(n);
  if (s.length <= 3) return s;
  const last3 = s.slice(-3);
  let rest = s.slice(0, -3);
  const groups = [];
  while (rest.length > 2) { groups.unshift(rest.slice(-2)); rest = rest.slice(0, -2); }
  if (rest) groups.unshift(rest);
  return `${groups.join(',')},${last3}`;
}
const devDigits = (s) => s.replace(/[0-9]/g, (d) => '०१२३४५६७८९'[d]);

const FRACTION_FRIENDLY = [125, 150, 175, 225, 250, 350, 450, 475, 550, 650, 750, 950, 1250, 1500, 1750, 2250, 2500, 2750, 3250, 3500, 4500, 5500, 7500, 150000, 250000];
function amountFrom(pool) {
  const P = {
    udhaar: [['small', 0.15], ['h', 0.55], ['th', 0.3]], pay: [['small', 0.1], ['h', 0.5], ['th', 0.4]], sale: [['h', 0.35], ['th', 0.5], ['tth', 0.15]],
    purchase: [['h', 0.2], ['th', 0.55], ['tth', 0.25]], expense: [['small', 0.2], ['h', 0.45], ['th', 0.3], ['tth', 0.05]],
    ghar: [['small', 0.2], ['h', 0.5], ['th', 0.3]], salary: [['tth', 0.9], ['lakh', 0.1]], galla: [['h', 0.2], ['th', 0.7], ['tth', 0.1]],
    fix: [['h', 0.7], ['th', 0.3]], split: [['h', 0.4], ['th', 0.6]],
  }[pool || 'udhaar'];
  if (pool !== 'salary' && chance(0.12)) {
    const f = FRACTION_FRIENDLY.filter((x) => x < (pool === 'udhaar' || pool === 'ghar' || pool === 'fix' ? 10000 : 300000));
    return pick(f);
  }
  let r = rnd(), kind = P[P.length - 1][0];
  for (const [k, w] of P) { if (r < w) { kind = k; break; } r -= w; }
  switch (kind) {
    case 'small': return int(10, 99);
    case 'h': return chance(0.5) ? int(2, 19) * 50 : int(10, 99) * 10;
    case 'th': return chance(0.6) ? int(10, 99) * 100 : chance(0.5) ? int(2, 19) * 500 : int(20, 199) * 50;
    case 'tth': return chance(0.5) ? int(10, 99) * 1000 : int(20, 199) * 500;
    default: return int(4, 20) * 25000;
  }
}

/** How an amount is written in a sentence of this language. Returns { text, form }. */
function renderAmount(n, lang, script, { noCur = false, plain = false } = {}) {
  const opts = [];
  const add = (w, text, form) => { if (text) opts.push([w, text, form]); };
  if (lang === 'english') {
    add(0.5, String(n), 'digits');
    if (n >= 1000) add(0.12, indianCommas(n), 'commas');
    if (!plain) add(0.18, englishWords(n), 'english_words');
    if (!plain && !noCur) add(0.1, `₹${n >= 1000 && chance(0.5) ? indianCommas(n) : n}`, 'rupee_symbol');
    if (!plain && !noCur) add(0.06, `Rs ${n}`, 'rupee_symbol');
  } else if (lang === 'marathi') {
    add(0.6, script === 'dev' && chance(0.04) ? devDigits(String(n)) : String(n), 'digits');
    if (n >= 1000) add(0.08, indianCommas(n), 'commas');
    if (!plain && script === 'dev') add(0.3, marathiWords(n), 'marathi_words');
  } else {
    const dev = script === 'dev';
    add(0.5, dev && chance(0.05) ? devDigits(String(n)) : String(n), 'digits');
    if (n >= 1000) add(0.08, indianCommas(n), 'commas');
    if (!plain) add(0.22, hindiWords(n, dev), 'words');
    if (!plain) add(0.22, fractionWords(n, dev), 'fraction');
    if (!plain && !dev && n % 1000 === 0 && n < 100000) add(0.06, `${n / 1000}k`, 'k');
    if (!plain && n >= 100000 && n % 50000 === 0) add(0.2, `${n / 100000} ${dev ? 'लाख' : 'lakh'}`, 'decimal_lakh');
  }
  const total = opts.reduce((a, o) => a + o[0], 0);
  let r = rnd() * total, o = opts[0];
  for (const x of opts) { if (r < x[0]) { o = x; break; } r -= x[0]; }
  let text = o[1];
  if (!noCur && o[2] !== 'rupee_symbol' && o[2] !== 'k' && chance(0.12)) {
    text += ` ${lang === 'english' ? 'rupees' : script === 'dev' ? (lang === 'marathi' ? 'रुपये' : pick(['रुपए', 'रुपये'])) : pick(['rupaye', 'rupay', 'rs'])}`;
  }
  return { text, form: o[2] };
}

/* ------------------------------------------------------------------ */
/* Other slot values                                                   */
/* ------------------------------------------------------------------ */
const UPI_WORDS = { latin: ['paytm', 'Paytm', 'PhonePe', 'phone pe', 'GPay', 'Google Pay', 'UPI', 'online'], dev: ['पेटीएम', 'फोनपे', 'फ़ोन पे', 'गूगल पे', 'यूपीआई', 'ऑनलाइन', 'जीपे'] };
// [Hinglish, Devanagari, English, units it is sold in]
const ITEMS = [
  ['cheeni', 'चीनी', 'sugar', 'kb'], ['chawal', 'चावल', 'rice', 'kb'], ['atta', 'आटा', 'flour', 'kb'], ['tel', 'तेल', 'oil', 'lp'], ['sabun', 'साबुन', 'soap', 'apd'],
  ['biscuit', 'बिस्कुट', 'biscuits', 'ap'], ['namkeen', 'नमकीन', 'namkeen', 'a'], ['dal', 'दाल', 'dal', 'kb'], ['Maggi', 'मैगी', 'Maggi', 'ap'], ['surf', 'सर्फ', 'detergent', 'a'],
];
const STOCK_ITEMS = [...ITEMS, ['tamatar', 'टमाटर', 'tomatoes', 'kc'], ['pyaaz', 'प्याज', 'onions', 'kb'], ['aloo', 'आलू', 'potatoes', 'kb'], ['cold drink', 'कोल्ड ड्रिंक', 'cold drinks', 'pc']];
// k kilo, b bori (sack), l litre, p peti (box), a packet, d dozen, c crate
const UNITS = { k: ['kilo', 'किलो', 'kg'], a: ['packet', 'पैकेट', 'packets'], c: ['crate', 'क्रेट', 'crates'], p: ['peti', 'पेटी', 'boxes'], b: ['bori', 'बोरी', 'bags'],
  l: ['litre', 'लीटर', 'litres'], d: ['dozen', 'दर्जन', 'dozen'] };
const VENDORS = [['Parle', 'पारले'], ['Amul', 'अमूल'], ['Britannia', 'ब्रिटानिया'], ['Haldiram', 'हल्दीराम'], ['Dabur', 'डाबर'], ['atta', 'आटा'], ['tel', 'तेल'], ['cold drink', 'कोल्ड ड्रिंक']];
const PERIODS = [
  { key: 'today', latin: 'aaj', dev: 'आज', mr: 'आज', en: 'today', ki: ['aaj ki', 'आज की'] },
  { key: 'yesterday', latin: 'kal', dev: 'कल', mr: 'काल', en: 'yesterday', ki: ['kal ki', 'कल की'] },
  { key: 'week', latin: 'is hafte', dev: 'इस हफ्ते', mr: 'या आठवड्यात', en: 'this week', ki: ['is hafte ki', 'इस हफ्ते की'] },
  { key: 'month', latin: 'is mahine', dev: 'इस महीने', mr: 'या महिन्यात', en: 'this month', ki: ['is mahine ki', 'इस महीने की'] },
];
const CATS = [
  { key: 'Food delivery', latin: 'Zomato', dev: 'ज़ोमैटो', en: 'Zomato' }, { key: 'Travel', latin: 'petrol', dev: 'पेट्रोल', en: 'petrol' },
  { key: 'Food', latin: 'khane', dev: 'खाने', en: 'food' }, { key: 'Health', latin: 'dawai', dev: 'दवाई', en: 'medicine' },
  { key: 'Bills', latin: 'bijli', dev: 'बिजली', en: 'electricity' }, { key: 'Groceries', latin: 'sabzi', dev: 'सब्जी', en: 'vegetables' },
  { key: 'Education', latin: 'school', dev: 'स्कूल', en: 'school' },
];
function phone() {
  const d = String(int(6, 9)) + Array.from({ length: 9 }, () => int(0, 9)).join('');
  const f = pick(['split', 'split', 'plain', 'plus', 'dash']);
  const text = f === 'split' ? `${d.slice(0, 5)} ${d.slice(5)}` : f === 'plain' ? d : f === 'plus' ? `+91 ${d.slice(0, 5)} ${d.slice(5)}` : `${d.slice(0, 5)}-${d.slice(5)}`;
  return { digits: d, text };
}

// For app commands: what the entries list can be filtered by, the months, invented shop names, second names.
const KINDS = [
  { key: 'credit_given', latin: 'udhaar', dev: 'उधार', en: 'credit' }, { key: 'payment_received', latin: 'jama', dev: 'जमा', en: 'payment' }, { key: 'sale', latin: 'bikri', dev: 'बिक्री', en: 'sales' },
  { key: 'purchase', latin: 'maal', dev: 'माल', en: 'purchase' }, { key: 'expense', latin: 'kharche', dev: 'खर्चे', en: 'expense' }, { key: 'galla', latin: 'galle', dev: 'गल्ले', en: 'cash drawer' },
];
const MONTHS = [['January', 'जनवरी'], ['February', 'फरवरी'], ['March', 'मार्च'], ['April', 'अप्रैल'], ['May', 'मई'], ['June', 'जून'], ['July', 'जुलाई'], ['August', 'अगस्त'],
  ['September', 'सितंबर'], ['October', 'अक्टूबर'], ['November', 'नवंबर'], ['December', 'दिसंबर']].map(([latin, dev], key) => ({ key, latin, dev, en: latin,
  mr: 'जानेवारी फेब्रुवारी मार्च एप्रिल मे जून जुलै ऑगस्ट सप्टेंबर ऑक्टोबर नोव्हेंबर डिसेंबर'.split(' ')[key] }));
const NEW_SHOPS = [['Om Kirana', 'ओम किराना'], ['Laxmi Store', 'लक्ष्मी स्टोर'], ['Sai General Store', 'साई जनरल स्टोर'], ['Balaji Kirana', 'बालाजी किराना'], ['Krishna Medical', 'कृष्णा मेडिकल'], ['Gupta Store', 'गुप्ता स्टोर']]
  .map(([latin, dev]) => ({ key: latin, latin, dev, en: latin }));
const SURNAMES = [['Khan', 'खान'], ['Devi', 'देवी'], ['Yadav', 'यादव'], ['Joshi', 'जोशी'], ['Verma', 'वर्मा'], ['More', 'मोरे']].map(([latin, dev]) => ({ latin, dev }));

const FILLERS = {
  latin: ['haan', 'arre', 'toh', 'bhaiya', 'achha', 'suno', 'haan ji', 'ok', 'arre bhai', 'haan toh', 'dekho'],
  dev: ['हां', 'अरे', 'तो', 'भैया', 'अच्छा', 'सुनो', 'हां जी', 'अरे भाई', 'देखो'],
  mr: ['अरे', 'हं', 'बरं', 'ऐका'],
  en: ['ok', 'umm', 'so', 'okay'],
};

/* ------------------------------------------------------------------ */
/* Templates                                                           */
/* ------------------------------------------------------------------ */
// add(group, book, lang, action(v), [sentences], options)
// Slots: {N} name ({N:la} etc. = Marathi ending fused on), {A} amount, {A1} {A2} {A3}, {C} cash part, {U} UPI part, {T} total,
// {MU} UPI word, {I} item, {SI} stock item, {Q} quantity+unit, {V} supplier, {P} phone, {D} days, {PER} period, {PERki}, {CAT} category, {N1} {N2}.
const TEMPLATES = [];
function add(group, book, lang, act, texts, opt = {}) {
  texts.forEach((t) => TEMPLATES.push({ id: `${group}.${lang}.${TEMPLATES.filter((x) => x.group === group && x.lang === lang).length}`, group, book, lang, act, text: t,
    script: opt.script || (lang === 'hindi' || lang === 'marathi' ? 'dev' : 'latin'), ...opt }));
}
const S = SAVE;
const upi = { mode: 'upi' }, cash = { mode: 'cash' };

/* udhaar given */
add('credit', 'dukaan', 'hinglish', (v) => S('credit_given', v.A, v.N.name), [
  '{N} ko {A} udhaar diya', '{N} ko {A} ka saaman udhaar diya', '{N} ke khate mein {A} likh do', '{N} ka {A} likh lo', '{N} ke naam {A} chadha do',
  '{N} ne {A} ka saaman udhaar liya', '{N} ko {A} udhaar de diye', '{N} ka {A} udhaar likho', 'likh lo {N} {A}', '{N} ko {A} ka maal diya, paise baad mein denge',
  '{N} ke khate mein {A} chadha do', '{N} ko {Q} {I} diya {A} ka udhaar', '{N} ka {A} khate mein likh do', '{N} ko {A} ka samaan diya udhaar pe']);
add('credit', 'dukaan', 'hindi', (v) => S('credit_given', v.A, v.N.name), [
  '{N} को {A} उधार दिया', '{N} को {A} का सामान उधार दिया', '{N} के खाते में {A} लिख दो', '{N} का {A} लिख लो', '{N} के नाम {A} चढ़ा दो',
  '{N} ने {A} का सामान उधार लिया', '{N} का {A} उधार लिखो', 'लिख लो {N} {A}', '{N} को {A} का माल दिया पैसे बाद में देंगे', '{N} को {Q} {I} दिया {A} का उधार',
  '{N} के खाते में {A} चढ़ा दो', '{N} को {A} रुपए का सामान उधार दिया'], { noCur: true });
add('credit', 'dukaan', 'marathi', (v) => S('credit_given', v.A, v.N.name), [
  '{N:la} {A} उधार दिले', '{N:la} {A} चे सामान उधार दिले', '{N:chya} खात्यावर {A} लिहा', '{N:la} {A} उधारी दिली']);
add('credit', 'dukaan', 'marathi', (v) => S('credit_given', v.A, v.N.name), ['{N:la} {A} udhar dile', '{N:la} {A} udhari dili'], { script: 'latin' });
add('credit', 'dukaan', 'english', (v) => S('credit_given', v.A, v.N.name), [
  'Gave {A} credit to {N}', '{N} took goods worth {A} on credit', "Add {A} to {N}'s account", 'Write {A} udhaar for {N}', 'Give {A} udhaar to {N}',
  "Put {A} on {N}'s khata", 'Gave {N} goods worth {A} on credit']);

/* payments received */
add('payment', 'dukaan', 'hinglish', (v) => S('payment_received', v.A, v.N.name), [
  '{N} ne {A} diye', '{N} se {A} mile', '{N} ne {A} jama kiye', '{N} ka {A} aa gaya', '{N} ne {A} lauta diye', '{N} ne {A} ka payment kiya',
  '{N} ne pura hisaab kar diya {A}', '{N} ne {A} de diye', '{N} ke {A} aa gaye', '{N} ne {A} wapas kiye']);
add('payment', 'dukaan', 'hinglish', (v) => S('payment_received', v.A, v.N.name, upi), [
  '{N} ne {A} {MU} kiye', '{N} ne {A} {MU} pe bheje', '{N} se {A} {MU} se aaye', '{N} ka {A} aa gaya {MU} se']);
add('payment', 'dukaan', 'hinglish', (v) => S('payment_received', v.A, v.N.name, cash), ['{N} ke {A} cash aa gaye', '{N} ne {A} cash diye', '{N} se {A} nakad mile']);
add('payment', 'dukaan', 'hindi', (v) => S('payment_received', v.A, v.N.name), [
  '{N} ने {A} दिए', '{N} से {A} मिले', '{N} ने {A} जमा किए', '{N} का {A} आ गया', '{N} ने {A} लौटा दिए', '{N} ने {A} का पेमेंट किया',
  '{N} ने पूरा हिसाब कर दिया {A}', '{N} ने {A} दे दिए']);
add('payment', 'dukaan', 'hindi', (v) => S('payment_received', v.A, v.N.name, upi), ['{N} ने {A} {MU} किए', '{N} ने {A} {MU} से भेजे', '{N} से {A} {MU} पे आए']);
add('payment', 'dukaan', 'hindi', (v) => S('payment_received', v.A, v.N.name, cash), ['{N} के {A} कैश आ गए', '{N} ने {A} नकद दिए', '{N} से {A} कैश मिले']);
add('payment', 'dukaan', 'marathi', (v) => S('payment_received', v.A, v.N.name), ['{N:ne} {A} दिले', '{N:kadun} {A} मिळाले', '{N:ne} {A} जमा केले', '{N:kadun} {A} आले']);
add('payment', 'dukaan', 'marathi', (v) => S('payment_received', v.A, v.N.name, upi), ['{N:ne} {A} {MU} केले']);
add('payment', 'dukaan', 'marathi', (v) => S('payment_received', v.A, v.N.name), ['{N:ne} {A} dile', '{N:kadun} {A} milale'], { script: 'latin' });
add('payment', 'dukaan', 'english', (v) => S('payment_received', v.A, v.N.name), ['{N} paid {A}', 'Received {A} from {N}', 'Got {A} from {N}', '{N} returned {A}', '{N} cleared {A}']);
add('payment', 'dukaan', 'english', (v) => S('payment_received', v.A, v.N.name, upi), ['{N} paid {A} by UPI', '{N} sent {A} on {MU}', 'Received {A} from {N} on {MU}']);
add('payment', 'dukaan', 'english', (v) => S('payment_received', v.A, v.N.name, cash), ['{N} gave {A} in cash', '{N} paid {A} cash']);

/* sales */
const sale = (extra = {}) => (v) => S('sale', v.A, null, extra);
add('sale', 'dukaan', 'hinglish', sale(), ['aaj {A} ki bikri hui', '{A} ka maal bika', 'aaj {A} ki sale hui', '{Q} {I} {A} mein becha', '{I} {A} ka becha',
  'ek grahak ne {A} ka saaman liya', 'shaam tak {A} ki bikri ho gayi', 'subah se {A} ka maal bik gaya', 'abhi {A} ki bikri hui']);
add('sale', 'dukaan', 'hinglish', sale(upi), ['{A} ka saaman becha {MU} se', 'customer ne {A} ka maal liya {MU} se', 'abhi {A} ki bikri hui {MU} pe']);
add('sale', 'dukaan', 'hinglish', sale(cash), ['{A} ka saaman becha cash mein', '{A} ki bikri cash mein hui']);
add('sale', 'dukaan', 'hindi', sale(), ['आज {A} की बिक्री हुई', '{A} का माल बिका', 'आज {A} की सेल हुई', '{Q} {I} {A} में बेची', '{I} {A} का बेचा',
  'ग्राहक ने {A} का सामान लिया', 'शाम तक {A} की बिक्री', 'सुबह से {A} का माल बिक गया']);
add('sale', 'dukaan', 'hindi', sale(upi), ['{A} की बिक्री {MU} से हुई', 'ग्राहक ने {A} का सामान लिया {MU} से']);
add('sale', 'dukaan', 'hindi', sale(cash), ['{A} का सामान कैश में बेचा', '{A} की बिक्री नकद में हुई']);
add('sale', 'dukaan', 'marathi', sale(), ['आज {A} ची विक्री झाली', '{A} चा माल विकला', 'आज {A} चा धंदा झाला']);
add('sale', 'dukaan', 'english', sale(), ['Sold goods worth {A}', "Today's sale was {A}", 'Sales today {A}', 'Sold {Q} {I} for {A}', 'Total sales {A} today']);
add('sale', 'dukaan', 'english', sale(cash), ['Sold goods worth {A} in cash']);
add('sale', 'dukaan', 'english', sale(upi), ['Sold goods worth {A} on UPI', 'Sold items for {A} by {MU}']);

/* sales split between cash and UPI */
const split = (v) => S('sale', v.C + v.U, null, { mode: 'split', splits: [{ mode: 'cash', amount: v.C }, { mode: 'upi', amount: v.U }] });
add('sale_split', 'dukaan', 'hinglish', split, ['aaj {T} ki bikri, {C} cash {U} {MU}', '{C} cash aur {U} {MU} se bikri hui', 'aaj ki bikri {C} cash aur {U} {MU}',
  'bikri {C} nakad aur {U} online', 'aaj {C} cash aur {U} {MU} aaya bikri ka']);
add('sale_split', 'dukaan', 'hindi', split, ['आज {T} की बिक्री, {C} कैश {U} {MU}', '{C} कैश और {U} {MU} से बिक्री', 'आज {T} की सेल हुई {C} नकद {U} {MU}',
  'आज {C} कैश और {U} {MU} आया बिक्री का']);
add('sale_split', 'dukaan', 'english', split, ['Sales {T}, {C} cash and {U} UPI', 'Today {C} in cash and {U} on {MU} sales']);

/* purchases */
const buy = (extra = {}) => (v) => S('purchase', v.A, null, extra);
add('purchase', 'dukaan', 'hinglish', buy(), ['mandi se {A} ka maal liya', 'mandi se {Q} {SI} {A} mein liye', 'wholesale se {A} ka maal aaya', '{Q} {SI} {A} mein kharida',
  '{A} ka stock kharida', '{A} ka maal kharida', 'maal aaya {A} ka', 'mandi se {SI} {A} ka liya']);
add('purchase', 'dukaan', 'hindi', buy(), ['मंडी से {A} का माल लिया', 'मंडी से {Q} {SI} {A} में लिए', 'होलसेल से {A} का माल आया', '{Q} {SI} {A} में खरीदा',
  '{A} का स्टॉक खरीदा', '{A} का माल खरीदा']);
add('purchase', 'dukaan', 'marathi', buy(), ['मंडईतून {A} चा माल घेतला', '{A} चा माल खरेदी केला']);
add('purchase', 'dukaan', 'english', buy(), ['Bought stock for {A}', 'Bought {Q} {SI} for {A}', 'Purchased goods worth {A} from the mandi', 'Bought goods from wholesale for {A}']);
// paying a supplier ("Parle wale ko 2400 diye")
add('supplier', 'dukaan', 'hinglish', buy(), ['{V} wale ko {A} diye', '{V} wale ko {A} ka payment kiya', 'supplier ko {A} diye', 'agency wale ko {A} diye',
  'distributor ko {A} ka payment kiya']);
add('supplier', 'dukaan', 'hinglish', buy(upi), ['distributor ko {A} bheje {MU} se', '{V} wale ko {A} {MU} kiye']);
add('supplier', 'dukaan', 'hindi', buy(), ['{V} वाले को {A} दिए', '{V} वाले को {A} का पेमेंट किया', 'सप्लायर को {A} दिए', 'डिस्ट्रीब्यूटर को {A} भेजे', 'एजेंसी वाले को {A} दिए']);
add('supplier', 'dukaan', 'marathi', buy(), ['{V} वाल्याला {A} दिले']);
add('supplier', 'dukaan', 'english', buy(), ['Paid {A} to the {V} supplier', 'Paid {A} to the distributor', 'Gave {A} to the {V} agency']);

/* shop expenses */
// Shop expenses: the category is not checked. Dukaan mode never shows or asks it, so any value is fine there.
const spend = (cat) => (v) => S('expense', v.A, null, cat ? { category: cat } : {});
add('shop_expense', 'dukaan', 'hinglish', spend(), ['bijli ka bill {A} bhara', 'dukaan ka kiraya {A} diya', 'light ka bill {A} bhara']);
add('shop_expense', 'dukaan', 'hinglish', spend(), ['auto wale ko {A} diye']);
add('shop_expense', 'dukaan', 'hinglish', spend(), ['chai paani pe {A} kharch hue']);
add('shop_expense', 'dukaan', 'hinglish', spend(), ['transport ka {A} kharcha hua', 'dukaan ki safai ke {A} diye', 'tempo bhada {A} diya']);
add('shop_expense', 'dukaan', 'hindi', spend(), ['बिजली का बिल {A} भरा', 'दुकान का किराया {A} दिया', 'लाइट का बिल {A} भरा']);
add('shop_expense', 'dukaan', 'hindi', spend(), ['ऑटो वाले को {A} दिए']);
add('shop_expense', 'dukaan', 'hindi', spend(), ['चाय पानी {A}']);
add('shop_expense', 'dukaan', 'marathi', spend(), ['लाईट बिल {A} भरले']);
add('shop_expense', 'dukaan', 'marathi', spend(), ['दुकानाचे भाडे {A} दिले']);
add('shop_expense', 'dukaan', 'english', spend(), ['Paid electricity bill {A}', 'Shop rent {A} paid', 'Electricity bill {A} paid']);
add('shop_expense', 'dukaan', 'english', spend(), ['Paid {A} to the auto driver', 'Spent {A} on transport']);
// staff pay
add('staff_pay', 'dukaan', 'hinglish', spend(), ['helper ko {A} pagaar di', 'ladke ko {A} tankhwah di', 'karigar ko {A} diye', 'chaukidar ko {A} diye',
  'helper ki salary {A} di', 'naukar ko {A} pagaar di']);
add('staff_pay', 'dukaan', 'hindi', spend(), ['हेल्पर को {A} पगार दी', 'लड़के को {A} तनख्वाह दी', 'चौकीदार को {A} दिए', 'कारीगर को {A} दिए']);
add('staff_pay', 'dukaan', 'marathi', spend(), ['कामगाराला {A} पगार दिला']);
add('staff_pay', 'dukaan', 'english', spend(), ['Paid helper salary {A}', 'Gave {A} salary to the shop boy', 'Paid {A} to the watchman']);

/* household (Ghar mode) */
const gharSpends = {
  hinglish: [['Food', ['aaj {A} ke momos khaye', 'chai pe {A} kharch kiye']], ['Travel', ['petrol {A} ka dalwaya', 'petrol {A}', 'auto ke {A}', 'uber pe {A} gaye']],
    ['Food delivery', ['zomato pe {A} gaye', 'swiggy se {A} ka order kiya']], ['Bills', ['bijli ka bill {A} bhara', 'mobile recharge {A}', 'kiraya {A} diya']],
    ['Groceries', ['sabzi {A} ki li', 'ration {A} ka liya', 'doodh wale ko {A} diye']], ['Health', ['dawai pe {A} kharch hue', 'doctor ki fees {A} di']],
    ['Education', ['bachchon ki school fees {A} bhari']], ['Shopping', ['amazon se {A} ka saman mangaya']], ['Staff', ['kaamwali ko {A} diye']], ['Family', ['mummy ko {A} bheje']]],
  hindi: [['Food', ['आज {A} के मोमोज खाए']], ['Travel', ['पेट्रोल {A}', 'ऑटो के {A}']], ['Food delivery', ['ज़ोमैटो पे {A} गए']],
    ['Bills', ['बिजली का बिल {A}', 'मोबाइल रिचार्ज {A}', 'किराया {A} दिया']], ['Groceries', ['सब्जी {A} की ली', 'दूध वाले को {A} दिए']],
    ['Health', ['दवाई {A} की ली', 'डॉक्टर की फीस {A}']], ['Education', ['बच्चों की स्कूल फीस {A} भरी']], ['Staff', ['कामवाली को {A} पगार दी']], ['Family', ['मम्मी को {A} भेजे']]],
  marathi: [['Food', ['आज {A} चे मोमोज खाल्ले']], ['Travel', ['पेट्रोल {A} चे भरले']], ['Groceries', ['भाजी {A} ची घेतली']], ['Bills', ['लाईट बिल {A} भरले']], ['Family', ['आईला {A} पाठवले']]],
  english: [['Travel', ['Spent {A} on petrol', 'Auto fare {A}']], ['Bills', ['Electricity bill {A}', 'Mobile recharge {A}']], ['Food delivery', ['Ordered food on Zomato for {A}']],
    ['Family', ['Sent {A} to mummy']], ['Education', ['Paid school fees {A}']], ['Health', ['Bought medicine for {A}']]],
};
for (const [lang, list] of Object.entries(gharSpends)) for (const [cat, texts] of list) add('ghar_spend', 'ghar', lang, (v) => S('expense', v.A, null, { category: cat }), texts, { pool: 'ghar' });
const multi = (v) => S('expense', v.A1 + v.A2 + (v.A3 || 0), null);
add('ghar_multi', 'ghar', 'hinglish', multi, ['sabzi {A1} aur doodh {A2}', 'auto ke {A1} aur chai ke {A2}', '{A1} ke momos aur {A2} ka petrol', 'petrol {A1}, recharge {A2}',
  'dawai {A1} aur doctor {A2}', 'sabzi {A1}, doodh {A2} aur auto {A3}'], { pool: 'ghar' });
add('ghar_multi', 'ghar', 'hindi', multi, ['सब्जी {A1} और दूध {A2}', 'ऑटो के {A1} और चाय के {A2}', 'डॉक्टर की फीस {A1} और दवाई {A2}'], { pool: 'ghar' });
add('ghar_multi', 'ghar', 'english', multi, ['Petrol {A1} and recharge {A2}', 'Spent {A1} on vegetables and {A2} on milk'], { pool: 'ghar' });
const income = (v) => S('income', v.A, null);
add('ghar_income', 'ghar', 'hinglish', income, ['salary {A} aayi', 'is mahine ki salary {A} aayi', 'bonus {A} mila', 'tankhwah {A} mili', '{A} salary credit hui',
  'byaj ke {A} aaye', 'pagar {A} aaya'], { pool: 'salary' });
add('ghar_income', 'ghar', 'hindi', income, ['सैलरी {A} आई', 'बोनस {A} मिला', 'तनख्वाह {A} मिली', 'इस महीने की सैलरी {A} आई'], { pool: 'salary' });
add('ghar_income', 'ghar', 'marathi', income, ['पगार {A} आला', 'पगार {A} जमा झाला'], { pool: 'salary' });
add('ghar_income', 'ghar', 'english', income, ['Got salary {A}', 'Salary {A} received', 'Received bonus of {A}', 'Salary credited {A}'], { pool: 'salary' });
add('ghar_udhaar', 'ghar', 'hinglish', (v) => S('credit_given', v.A, v.N.name), ['{N} ko {A} udhaar diye'], { names: 'new', pool: 'ghar' });
add('ghar_udhaar', 'ghar', 'hinglish', (v) => S('payment_received', v.A, v.N.name), ['{N} ne {A} lauta diye'], { names: 'new', pool: 'ghar' });
add('ghar_udhaar', 'ghar', 'hindi', (v) => S('credit_given', v.A, v.N.name), ['{N} को {A} उधार दिए'], { names: 'new', pool: 'ghar' });
add('ghar_udhaar', 'ghar', 'hindi', (v) => S('payment_received', v.A, v.N.name), ['{N} ने {A} लौटा दिए'], { names: 'new', pool: 'ghar' });

/* the galla (cash drawer) */
add('galla_count', 'dukaan', 'hinglish', (v) => COUNT(v.A), ['galle mein {A} hain', 'galle mein abhi {A} rupaye hain', 'galla gina {A} hai', 'galle mein {A} hain gin liye',
  'galla count kiya {A} nikla'], { pool: 'galla' });
add('galla_count', 'dukaan', 'hindi', (v) => COUNT(v.A), ['गल्ले में {A} हैं', 'गल्ले में {A} हैं गिन लिए', 'गल्ला गिना {A} है', 'अभी गल्ले में {A} रुपए हैं'], { pool: 'galla', noCur: true });
add('galla_count', 'dukaan', 'marathi', (v) => COUNT(v.A), ['गल्ल्यात {A} आहेत'], { pool: 'galla' });
add('galla_count', 'dukaan', 'english', (v) => COUNT(v.A), ['Cash in the drawer is {A}', 'Counted the drawer, {A}', 'Drawer has {A}'], { pool: 'galla' });
const out = (v) => S('cash_out', v.A);
add('cash_out', 'dukaan', 'hinglish', out, ['galle se {A} nikale', 'galle se {A} ghar le gaya', 'galle se {A} bank mein jama kiye', 'ghar ke liye galle se {A} nikale',
  'galle se {A} nikal ke bank mein daale'], { pool: 'galla' });
add('cash_out', 'dukaan', 'hindi', out, ['गल्ले से {A} निकाले', 'घर के लिए गल्ले से {A} निकाले', 'गल्ले से {A} बैंक में जमा किए', 'गल्ले से {A} घर ले गया'], { pool: 'galla' });
add('cash_out', 'dukaan', 'marathi', out, ['गल्ल्यातून {A} काढले'], { pool: 'galla' });
add('cash_out', 'dukaan', 'english', out, ['Took {A} out of the drawer', 'Took {A} from the drawer for home', 'Deposited {A} from the drawer in the bank'], { pool: 'galla' });
const into = (v) => S('cash_in', v.A);
add('cash_in', 'dukaan', 'hinglish', into, ['galle mein {A} chhutte dale', 'galle mein {A} daale', 'galle mein {A} rakhe', 'ghar se laake galle mein {A} daale'], { pool: 'galla' });
add('cash_in', 'dukaan', 'hindi', into, ['गल्ले में {A} छुट्टे डाले', 'गल्ले में {A} डाले', 'गल्ले में {A} रखे'], { pool: 'galla' });
add('cash_in', 'dukaan', 'marathi', into, ['गल्ल्यात {A} टाकले'], { pool: 'galla' });
add('cash_in', 'dukaan', 'english', into, ['Put {A} change in the drawer', 'Added {A} to the drawer'], { pool: 'galla' });
const open = (v) => OPENING(v.A);
add('opening', 'dukaan', 'hinglish', open, ['subah galle mein {A} the', 'aaj subah galla {A} se shuru kiya', 'subah ka galla {A}', 'opening cash {A}'], { pool: 'galla' });
add('opening', 'dukaan', 'hindi', open, ['सुबह गल्ले में {A} थे', 'सुबह का गल्ला {A}', 'आज सुबह गल्ले में {A} रखे थे'], { pool: 'galla' });
add('opening', 'dukaan', 'marathi', open, ['सकाळी गल्ल्यात {A} होते'], { pool: 'galla' });
add('opening', 'dukaan', 'english', open, ['Opening cash {A}', 'Morning cash in the drawer was {A}', 'Started the day with {A} in the drawer'], { pool: 'galla' });

/* questions */
const q = (type, extra = () => ({})) => (v) => QUERY(type, extra(v));
const per = (v) => ({ period: v.PER.key });
add('query_sales', 'dukaan', 'hinglish', q('today', per), ['{PER} kitni bikri hui', '{PERki} bikri kitni hui', '{PER} kitna kamaya', '{PERki} sale kitni hai'], { noFiller: false });
add('query_sales', 'dukaan', 'hindi', q('today', per), ['{PER} कितनी बिक्री हुई', '{PERki} बिक्री कितनी हुई', '{PER} कितना कमाया']);
add('query_sales', 'dukaan', 'marathi', q('today', per), ['{PER} किती विक्री झाली']);
add('query_sales', 'dukaan', 'english', q('today', per), ['How much did I sell {PER}', 'What were the sales {PER}', 'How much was the sale {PER}']);
add('query_upi', 'dukaan', 'hinglish', q('upi', per), ['{PER} UPI pe kitna aaya', '{PER} paytm pe kitne aaye', '{PER} online kitna aaya']);
add('query_upi', 'dukaan', 'hindi', q('upi', per), ['{PER} यूपीआई पे कितना आया', '{PER} पेटीएम पे कितने आए']);
add('query_upi', 'dukaan', 'english', q('upi', per), ['How much came on UPI {PER}']);
add('query_cash', 'dukaan', 'hinglish', q('cash'), ['galle mein kitna hona chahiye', 'galle mein kitna cash hona chahiye', 'galle mein kitna cash hai', 'cash kitna hona chahiye galle mein']);
add('query_cash', 'dukaan', 'hindi', q('cash'), ['गल्ले में कितना होना चाहिए', 'गल्ले में कितना कैश होना चाहिए', 'गल्ले में कितना कैश है']);
add('query_cash', 'dukaan', 'marathi', q('cash'), ['गल्ल्यात किती पैसे पाहिजेत']);
add('query_cash', 'dukaan', 'english', q('cash'), ['How much cash should be in the drawer', 'How much cash is in the galla']);
add('query_dues', 'dukaan', 'hinglish', q('dues', () => ({ days: null })), ['kiska kitna baaki hai', 'kaun kaun ka udhaar baaki hai', 'kul kitna udhaar baaki hai', 'kis kis ka paisa baaki hai']);
add('query_dues', 'dukaan', 'hinglish', q('dues', (v) => ({ days: v.D })), ['kiska {D} din se zyada baaki hai', '{D} din se purana udhaar kiska hai']);
add('query_dues', 'dukaan', 'hindi', q('dues', () => ({ days: null })), ['किसका कितना बाकी है', 'कुल कितना उधार बाकी है']);
add('query_dues', 'dukaan', 'hindi', q('dues', (v) => ({ days: v.D })), ['किसका {D} दिन से ज्यादा बाकी है']);
add('query_dues', 'dukaan', 'marathi', q('dues', () => ({ days: null })), ['कोणाचे किती बाकी आहे']);
add('query_dues', 'dukaan', 'english', q('dues', () => ({ days: null })), ['Who owes me money', 'How much udhaar is pending in total']);
add('query_dues', 'dukaan', 'english', q('dues', (v) => ({ days: v.D })), ['Who has dues older than {D} days']);
add('query_person', 'dukaan', 'hinglish', (v) => QUERY('person_balance', { person: v.N.name }), ['{N} ka kitna baaki hai', '{N} ka kitna udhaar hai', '{N} ke kitne paise baaki hain'], { names: 'known' });
add('query_person', 'dukaan', 'hindi', (v) => QUERY('person_balance', { person: v.N.name }), ['{N} का कितना बाकी है', '{N} का कितना उधार है'], { names: 'known' });
add('query_person', 'dukaan', 'marathi', (v) => QUERY('person_balance', { person: v.N.name }), ['{N:che} किती बाकी आहे'], { names: 'known' });
add('query_person', 'dukaan', 'english', (v) => QUERY('person_balance', { person: v.N.name }), ['How much does {N} owe', 'How much is pending from {N}'], { names: 'known' });
add('query_spend', 'ghar', 'hinglish', q('spend', (v) => ({ period: v.PER.key, category: null })), ['{PER} kitna kharch hua', '{PER} kitna kharcha hua']);
add('query_spend', 'ghar', 'hinglish', q('spend', (v) => ({ period: v.PER.key, category: v.CAT.key })), ['{PER} {CAT} pe kitna gaya', '{PER} {CAT} pe kitne paise gaye']);
add('query_spend', 'ghar', 'hindi', q('spend', (v) => ({ period: v.PER.key, category: null })), ['{PER} कितना खर्च हुआ']);
add('query_spend', 'ghar', 'hindi', q('spend', (v) => ({ period: v.PER.key, category: v.CAT.key })), ['{PER} {CAT} पे कितना गया']);
add('query_spend', 'ghar', 'english', q('spend', (v) => ({ period: v.PER.key, category: null })), ['How much did I spend {PER}']);
add('query_spend', 'ghar', 'english', q('spend', (v) => ({ period: v.PER.key, category: v.CAT.key })), ['How much did I spend on {CAT} {PER}']);
add('query_spend', 'dukaan', 'hinglish', q('spend', (v) => ({ period: v.PER.key })), ['{PER} dukaan ka kharcha kitna hua']);
add('query_report', 'dukaan', 'hinglish', q('report'), ['mahine ka record banao', 'is mahine ki report dikhao', 'record dikhao', 'statement banao', 'loan ke liye record chahiye']);
add('query_report', 'dukaan', 'hindi', q('report'), ['महीने का रिकॉर्ड बनाओ', 'इस महीने की रिपोर्ट दिखाओ']);
add('query_report', 'dukaan', 'english', q('report'), ["Make this month's report", 'Show the monthly record']);
add('query_brief', 'dukaan', 'hinglish', q('brief'), ['aaj ka haal batao', 'summary batao', 'aaj ki summary sunao', 'dukaan ka haal batao']);
add('query_brief', 'ghar', 'hinglish', q('brief'), ['aaj ka haal batao', 'summary batao']);
add('query_brief', 'dukaan', 'hindi', q('brief'), ['आज का हाल बताओ', 'आज की समरी बताओ']);
add('query_brief', 'dukaan', 'english', q('brief'), ["Give me today's summary", 'Morning briefing please']);

/* customers */
const addCust = (withPhone) => (v) => CUST('add', v.N.name, { phone: withPhone ? v.P : null });
add('customer_add', 'dukaan', 'hinglish', addCust(false), ['naya grahak {N}', 'naya customer {N} add karo', 'naya grahak banao {N}'], { names: 'new' });
add('customer_add', 'dukaan', 'hinglish', addCust(true), ['naya grahak {N}, number {P}', 'naya grahak banao {N} number {P}', 'naya customer {N} mobile {P}'], { names: 'new' });
add('customer_add', 'dukaan', 'hindi', addCust(false), ['नया ग्राहक {N}'], { names: 'new' });
add('customer_add', 'dukaan', 'hindi', addCust(true), ['नया ग्राहक {N} नंबर {P}', 'नया ग्राहक {N}, मोबाइल नंबर {P}'], { names: 'new' });
add('customer_add', 'dukaan', 'marathi', addCust(false), ['नवीन ग्राहक {N}'], { names: 'new' });
add('customer_add', 'dukaan', 'english', addCust(false), ['Add new customer {N}'], { names: 'new' });
add('customer_add', 'dukaan', 'english', addCust(true), ['Add new customer {N}, number {P}'], { names: 'new' });
const custOp = (op) => (v) => CUST(op, v.N.name, op === 'phone' ? { phone: v.P } : {});
add('customer_phone', 'dukaan', 'hinglish', custOp('phone'), ['{N} ka number {P} hai', '{N} ka mobile number {P}', '{N} ka naya number {P} likh lo'], { names: 'known' });
add('customer_phone', 'dukaan', 'hindi', custOp('phone'), ['{N} का नंबर {P} है', '{N} का मोबाइल नंबर {P}'], { names: 'known' });
add('customer_phone', 'dukaan', 'marathi', custOp('phone'), ['{N:cha} नंबर {P} आहे'], { names: 'known' });
add('customer_phone', 'dukaan', 'english', custOp('phone'), ["{N}'s number is {P}"], { names: 'known' });
add('customer_delete', 'dukaan', 'hinglish', custOp('delete'), ['{N} ka khata band karo', '{N} ko khate se hata do', '{N} ko list se hata do', '{N} ka naam hata do'], { names: 'known' });
add('customer_delete', 'dukaan', 'hindi', custOp('delete'), ['{N} का खाता बंद करो', '{N} को खाते से हटा दो'], { names: 'known' });
add('customer_delete', 'dukaan', 'english', custOp('delete'), ["Delete {N}'s account", 'Remove {N} from the khata'], { names: 'known' });
add('customer_show', 'dukaan', 'hinglish', custOp('show'), ['{N} ka hisaab dikhao', '{N} ka khata kholo', '{N} ki details dikhao', '{N} ka khata dikhao'], { names: 'known' });
add('customer_show', 'dukaan', 'hindi', custOp('show'), ['{N} का हिसाब दिखाओ', '{N} का खाता खोलो'], { names: 'known' });
add('customer_show', 'dukaan', 'marathi', custOp('show'), ['{N:cha} हिशोब दाखवा'], { names: 'known' });
add('customer_show', 'dukaan', 'english', custOp('show'), ["Show {N}'s account", "Open {N}'s khata"], { names: 'known' });

/* fixing old entries */
const chg = (withOld, withPerson = true) => (v) => FIX('change', { oldAmount: withOld ? v.A1 : null, newAmount: v.A2, person: withPerson ? v.N.name : null });
const del = (withOld) => (v) => FIX('delete', { oldAmount: withOld ? v.A1 : null, person: v.N.name });
add('fix_change', 'dukaan', 'hinglish', chg(true), ['{N} wali entry {A1} nahi {A2} thi', '{N} ki entry {A1} nahi {A2} karo', '{N} wala {A1} badal ke {A2} karo'], { names: 'known', pool: 'fix' });
add('fix_change', 'dukaan', 'hinglish', chg(false), ['{N} ki entry badlo, {A2} thi', '{N} ki entry {A2} kar do'], { names: 'known', pool: 'fix' });
add('fix_change', 'dukaan', 'hinglish', chg(false, false), ['pichli entry {A2} kar do', 'last entry {A2} kar do'], { pool: 'fix' });
add('fix_change', 'dukaan', 'hindi', chg(true), ['{N} वाली एंट्री {A1} नहीं {A2} थी', '{N} की एंट्री {A1} नहीं {A2} थी'], { names: 'known', pool: 'fix' });
add('fix_change', 'dukaan', 'hindi', chg(false, false), ['पिछली एंट्री {A2} कर दो'], { pool: 'fix' });
add('fix_change', 'dukaan', 'marathi', chg(true), ['{N:chi} एंट्री {A1} नाही {A2} होती'], { names: 'known', pool: 'fix' });
add('fix_change', 'dukaan', 'english', chg(true), ["Change {N}'s entry from {A1} to {A2}"], { names: 'known', pool: 'fix' });
add('fix_change', 'dukaan', 'english', chg(false, false), ['Change the last entry to {A2}'], { pool: 'fix' });
add('fix_delete', 'dukaan', 'hinglish', del(false), ['{N} ki entry hata do', '{N} wali entry delete karo'], { names: 'known' });
add('fix_delete', 'dukaan', 'hinglish', del(true), ['{N} wala {A1} hata do', '{N} wali {A1} ki entry delete karo', '{N} ka {A1} wala entry hata do'], { names: 'known', pool: 'fix' });
add('fix_delete', 'dukaan', 'hindi', del(false), ['{N} की एंट्री हटा दो'], { names: 'known' });
add('fix_delete', 'dukaan', 'hindi', del(true), ['{N} वाला {A1} हटा दो', '{N} वाली {A1} की एंट्री हटा दो'], { names: 'known', pool: 'fix' });
add('fix_delete', 'dukaan', 'marathi', del(false), ['{N:chi} एंट्री काढून टाका'], { names: 'known' });
add('fix_delete', 'dukaan', 'english', del(true), ["Delete {N}'s {A1} entry"], { names: 'known', pool: 'fix' });

/* commands */
add('undo', 'dukaan', 'hinglish', UNDO, ['last wala hata do', 'pichli entry hata do', 'abhi wala cancel karo', 'galti se likha, hata do', 'aakhri entry mita do', 'undo karo',
  'last entry delete karo', 'jo abhi likha woh hata do']);
add('undo', 'ghar', 'hinglish', UNDO, ['last wala hata do', 'pichla kharcha hata do', 'undo karo']);
add('undo', 'dukaan', 'hindi', UNDO, ['आखिरी एंट्री हटा दो', 'पिछली एंट्री हटा दो', 'लास्ट वाला हटा दो', 'अभी वाली एंट्री कैंसल करो']);
add('undo', 'dukaan', 'marathi', UNDO, ['शेवटची एंट्री काढून टाका', 'मागची एंट्री रद्द करा']);
add('undo', 'dukaan', 'english', UNDO, ['Undo the last entry', 'Delete the last entry', 'Cancel that', 'Remove the last one']);
add('backup', 'dukaan', 'hinglish', BACKUP, ['backup bhejo', 'backup le lo', 'khate ka backup bhejo', 'backup kar do', 'backup bana do']);
add('backup', 'ghar', 'hinglish', BACKUP, ['backup bhejo', 'backup le lo']);
add('backup', 'dukaan', 'hindi', BACKUP, ['बैकअप भेजो', 'बैकअप ले लो', 'खाते का बैकअप भेजो']);
add('backup', 'dukaan', 'marathi', BACKUP, ['बॅकअप पाठवा']);
add('backup', 'dukaan', 'english', BACKUP, ['Send backup', 'Take a backup of the khata', 'Backup my data']);
add('remind', 'dukaan', 'hinglish', (v) => REMIND(v.N.name, false), ['{N} ko yaad dilao', '{N} ko reminder bhejo', '{N} ko whatsapp pe yaad dila do'], { names: 'known' });
add('remind', 'dukaan', 'hinglish', () => REMIND(null, true), ['sabko reminder bhejo', 'sabko whatsapp karo jinka baaki hai', 'sab baaki walon ko yaad dilao']);
add('remind', 'dukaan', 'hindi', (v) => REMIND(v.N.name, false), ['{N} को याद दिलाओ', '{N} को रिमाइंडर भेजो'], { names: 'known' });
add('remind', 'dukaan', 'hindi', () => REMIND(null, true), ['सबको रिमाइंडर भेजो', 'सबको याद दिलाओ']);
add('remind', 'dukaan', 'marathi', (v) => REMIND(v.N.name, false), ['{N:la} आठवण करून द्या'], { names: 'known' });
add('remind', 'dukaan', 'english', (v) => REMIND(v.N.name, false), ['Remind {N}', 'Send a reminder to {N}'], { names: 'known' });
add('remind', 'dukaan', 'english', () => REMIND(null, true), ['Send reminders to everyone']);

/* follow-up questions */
const askAmt = (intent, withPerson = true) => (v) => ASK('amount', { intent, ...(withPerson ? { person: v.N.name } : {}) });
add('ask_amount', 'dukaan', 'hinglish', askAmt('credit_given'), ['{N} ko udhaar diya', '{N} ka udhaar likh lo', '{N} ko saaman udhaar diya']);
add('ask_amount', 'dukaan', 'hinglish', askAmt('payment_received'), ['{N} ne paise diye', '{N} se paise mile', '{N} ne {MU} kiya']);
add('ask_amount', 'dukaan', 'hinglish', askAmt('expense', false), ['bijli ka bill bhara', 'dukaan ka kiraya diya']);
add('ask_amount', 'dukaan', 'hinglish', askAmt('purchase', false), ['maal kharida', 'mandi se maal liya']);
add('ask_amount', 'dukaan', 'hindi', askAmt('credit_given'), ['{N} को उधार दिया', '{N} को सामान उधार दिया']);
add('ask_amount', 'dukaan', 'hindi', askAmt('payment_received'), ['{N} ने पैसे दिए', '{N} से पैसे मिले']);
add('ask_amount', 'dukaan', 'hindi', askAmt('expense', false), ['बिजली का बिल भरा']);
add('ask_amount', 'dukaan', 'hindi', askAmt('purchase', false), ['मंडी से माल लिया']);
add('ask_amount', 'dukaan', 'marathi', askAmt('credit_given'), ['{N:la} उधार दिले']);
add('ask_amount', 'dukaan', 'marathi', askAmt('payment_received'), ['{N:ne} पैसे दिले']);
add('ask_amount', 'dukaan', 'english', askAmt('credit_given'), ['Gave credit to {N}']);
add('ask_amount', 'dukaan', 'english', askAmt('payment_received'), ['{N} paid me']);
add('ask_amount', 'dukaan', 'english', askAmt('expense', false), ['Paid the electricity bill']);
const askPerson = (v) => ASK('person', { intent: 'credit_given', amount: v.A });
add('ask_person', 'dukaan', 'hinglish', askPerson, ['{A} udhaar diya', '{A} udhaar likh do', '{A} ka saaman udhaar diya']);
add('ask_person', 'dukaan', 'hindi', askPerson, ['{A} उधार दिया', '{A} का सामान उधार दिया', '{A} उधार लिख दो']);
add('ask_person', 'dukaan', 'english', askPerson, ['Gave {A} on credit', '{A} credit given']);
const askDir = (v) => ASK('direction', { person: v.N.name, amount: v.A });
add('ask_direction', 'dukaan', 'hinglish', askDir, ['{N} {A}', '{N} {A} rupaye'], { noCur: true });
add('ask_direction', 'dukaan', 'hindi', askDir, ['{N} {A}', '{N} {A} रुपए'], { noCur: true });

/* self-corrections */
add('correction_amount', 'dukaan', 'hinglish', (v) => S('credit_given', v.A2, v.N.name), ['{N} ko {A1} nahi {A2} udhaar diya', '{N} ko {A1} sorry {A2} udhaar',
  '{N} ko {A1} matlab {A2} udhaar diya', '{N} ko {A1}, nahi nahi, {A2} udhaar'], { names: 'knownSafe', noCur: true });
add('correction_amount', 'dukaan', 'hinglish', (v) => S('payment_received', v.A2, v.N.name), ['{N} ne {A1} nahi {A2} diye', '{N} se {A1} sorry {A2} mile'], { names: 'knownSafe', noCur: true });
add('correction_amount', 'dukaan', 'hinglish', (v) => S('sale', v.A2, null), ['aaj {A1} nahi {A2} ki bikri hui'], { noCur: true, pool: 'sale' });
add('correction_amount', 'dukaan', 'hindi', (v) => S('credit_given', v.A2, v.N.name), ['{N} को {A1} नहीं {A2} उधार', '{N} को {A1} सॉरी {A2} उधार दिया'], { names: 'knownSafe', noCur: true });
add('correction_amount', 'dukaan', 'hindi', (v) => S('payment_received', v.A2, v.N.name), ['{N} ने {A1} नहीं {A2} दिए'], { names: 'knownSafe', noCur: true });
add('correction_amount', 'dukaan', 'hindi', (v) => S('sale', v.A2, null), ['आज {A1} नहीं {A2} की बिक्री हुई'], { noCur: true, pool: 'sale' });
add('correction_amount', 'dukaan', 'marathi', (v) => S('credit_given', v.A2, v.N.name), ['{N:la} {A1} नाही {A2} उधार दिले'], { names: 'knownSafe', noCur: true });
add('correction_amount', 'dukaan', 'english', (v) => S('payment_received', v.A2, v.N.name), ['{N} paid {A1}, no, {A2}'], { names: 'knownSafe', noCur: true });
add('correction_person', 'dukaan', 'hinglish', (v) => S('credit_given', v.A, v.N2.name), ['{N1} ko nahi, {N2} ko {A} udhaar diya', '{N1} ko nahi {N2} ko {A} udhaar']);
add('correction_person', 'dukaan', 'hinglish', (v) => S('payment_received', v.A, v.N2.name), ['{N1} nahi {N2} ne {A} diye', '{N1} ne nahi, {N2} ne {A} diye']);
add('correction_person', 'dukaan', 'hindi', (v) => S('credit_given', v.A, v.N2.name), ['{N1} को नहीं, {N2} को {A} उधार दिया']);
add('correction_person', 'dukaan', 'hindi', (v) => S('payment_received', v.A, v.N2.name), ['{N1} नहीं {N2} ने {A} दिए']);
add('correction_person', 'dukaan', 'english', (v) => S('credit_given', v.A, v.N2.name), ['Gave {A} credit to {N1}, sorry, {N2}']);

/* things Bolo should not turn into an entry */
add('not_understood', 'dukaan', 'hinglish', NOT_UNDERSTOOD, ['aaj mausam bahut accha hai', 'namaste bhaiya', 'dukaan kitne baje khulegi', 'chalo chai peete hain',
  'kya chal raha hai', 'ek minute ruko', 'haan ji bolo', 'kal milte hain', 'aaj bheed bahut hai', 'TV band karo']);
add('not_understood', 'dukaan', 'hindi', NOT_UNDERSTOOD, ['आज मौसम बहुत अच्छा है', 'नमस्ते भैया', 'एक मिनट रुको', 'कल मिलते हैं', 'टीवी बंद करो']);
add('not_understood', 'dukaan', 'marathi', NOT_UNDERSTOOD, ['आज खूप गर्दी आहे', 'नमस्कार']);
add('not_understood', 'dukaan', 'english', NOT_UNDERSTOOD, ['What is the weather today', 'Hello', 'Wait a minute', 'Turn off the TV']);

/* running the app by voice (public/js/commands.js). tab / open / shops: where the shopkeeper is, as in gold-source.js */
const app = (what, extra) => (v) => APP(what, typeof extra === 'function' ? extra(v) : extra);
const onKhata = { tab: 'khata' }, onEntries = { tab: 'entries' }, onReport = { tab: 'report' }, shops = { shops: MANY_SHOPS }, known = { names: 'known' }, safe = { names: 'knownSafe' };
// screens
add('app', 'dukaan', 'hinglish', app('khata', { show: 'all', sort: null }), ['khata kholo', 'khata dikhao', 'khate par jao', 'sab grahak dikhao', 'customer list kholo']);
add('app', 'dukaan', 'hindi', app('khata', { show: 'all', sort: null }), ['खाता खोलो', 'खाता दिखाओ', 'सब ग्राहक दिखाओ']);
add('app', 'dukaan', 'marathi', app('khata', { show: 'all', sort: null }), ['खाते दाखवा', 'खाते उघड']);
add('app', 'dukaan', 'english', app('khata', { show: 'all', sort: null }), ['Open khata', 'Show all customers']);
add('app', 'dukaan', 'hinglish', app('screen', { tab: 'home' }), ['home par jao', 'bolo screen par jao', 'main screen par chalo'], onKhata);
add('app', 'dukaan', 'hindi', app('screen', { tab: 'home' }), ['होम पर जाओ', 'होम स्क्रीन पर जाओ'], onKhata);
add('app', 'dukaan', 'english', app('screen', { tab: 'home' }), ['Go to home', 'Open the home page'], onEntries);
add('app', 'dukaan', 'hinglish', app('back'), ['wapas jao', 'peeche jao', 'wapas chalo', 'isko band karo'], onEntries);
add('app', 'dukaan', 'hindi', app('back'), ['वापस जाओ', 'पीछे जाओ', 'बंद करो'], onKhata);
add('app', 'dukaan', 'marathi', app('back'), ['मागे जा', 'बंद करा'], onKhata);
add('app', 'dukaan', 'english', app('back'), ['Go back', 'Close this'], onKhata);
add('app', 'dukaan', 'hinglish', app('more'), ['aur dikhao', 'aage dikhao'], onEntries);
add('app', 'dukaan', 'hindi', app('more'), ['और दिखाओ'], onKhata);
add('app', 'dukaan', 'english', app('more'), ['Show more'], onKhata);
add('app', 'ghar', 'hinglish', app('screen', { tab: 'cats' }), ['categories dikhao', 'category kholo']);
// entries list
add('app', 'dukaan', 'hinglish', app('entries', { period: 'all', kind: 'all' }), ['entry dikhao', 'saari entries dikhao', 'entries kholo']);
add('app', 'dukaan', 'hindi', app('entries', { period: 'all', kind: 'all' }), ['एंट्री दिखाओ', 'सब एंट्री दिखाओ']);
add('app', 'dukaan', 'english', app('entries', { period: 'all', kind: 'all' }), ['Show all entries', 'Open entries']);
const byPeriod = app('entries', (v) => ({ period: v.PER.key, kind: 'all' })), byKind = app('entries', (v) => ({ period: 'all', kind: v.K.key })), byBoth = app('entries', (v) => ({ period: v.PER.key, kind: v.K.key }));
add('app', 'dukaan', 'hinglish', byPeriod, ['{PERki} entry dikhao', '{PERki} entries dikhao', '{PERki} sab entry dikhao', 'mujhe {PERki} entry dekhni hai']);
add('app', 'dukaan', 'hinglish', byKind, ['sirf {K} ki entry dikhao', '{K} ki entry dikhao', '{K} wali entries dikhao']);
add('app', 'dukaan', 'hinglish', byBoth, ['{PERki} {K} ki entry dikhao', '{PERki} sirf {K} wali entry dikhao']);
add('app', 'dukaan', 'hindi', byPeriod, ['{PERki} एंट्री दिखाओ', '{PERki} सारी एंट्री दिखाओ']);
add('app', 'dukaan', 'hindi', byKind, ['सिर्फ {K} की एंट्री दिखाओ', '{K} की एंट्री दिखाओ']);
add('app', 'dukaan', 'hindi', byBoth, ['{PERki} {K} की एंट्री दिखाओ']);
for (const [period, text] of [['today', 'आजच्या'], ['yesterday', 'कालच्या'], ['week', 'या आठवड्यातल्या'], ['month', 'या महिन्यातल्या']]) add('app', 'dukaan', 'marathi', app('entries', { period, kind: 'all' }), [`${text} एंट्री दाखवा`]);
add('app', 'dukaan', 'english', byKind, ['Show {K} entries', 'Show only {K} entries']);
add('app', 'dukaan', 'english', byPeriod, ['Show entries from {PER}']);
// customer list: filters and order
const show = (s) => app('khata', { show: s }), sort = (s) => app('khata', { sort: s });
add('app', 'dukaan', 'hinglish', show('due'), ['sirf baaki wale dikhao', 'udhaar wale grahak dikhao', 'jinka baaki hai unko dikhao']);
add('app', 'dukaan', 'hindi', show('due'), ['सिर्फ बाकी वाले दिखाओ', 'उधार वाले ग्राहक दिखाओ']);
add('app', 'dukaan', 'marathi', show('due'), ['फक्त उधारी वाले दाखवा']);
add('app', 'dukaan', 'english', show('due'), ['Show customers with dues']);
add('app', 'dukaan', 'hinglish', show('adv'), ['advance wale dikhao', 'sirf advance wale grahak dikhao']);
add('app', 'dukaan', 'hindi', show('adv'), ['एडवांस वाले दिखाओ']);
add('app', 'dukaan', 'hinglish', show('clear'), ['saaf wale dikhao', 'saaf hisaab wale grahak dikhao']);
add('app', 'dukaan', 'hindi', show('clear'), ['साफ वाले दिखाओ']);
add('app', 'dukaan', 'hinglish', sort('name'), ['naam se lagao', 'list naam se lagao'], onKhata);
add('app', 'dukaan', 'hindi', sort('name'), ['नाम से लगाओ'], onKhata);
add('app', 'dukaan', 'hinglish', sort('old'), ['purana baaki pehle dikhao', 'sabse purana udhaar upar dikhao'], onKhata);
add('app', 'dukaan', 'hindi', sort('old'), ['पुराना बाकी पहले दिखाओ'], onKhata);
add('app', 'dukaan', 'hinglish', sort('due'), ['zyada baaki wale pehle dikhao', 'sabse zyada udhaar wale upar rakho'], onKhata);
add('app', 'dukaan', 'hindi', sort('due'), ['ज्यादा बाकी वाले पहले दिखाओ'], onKhata);
// search
const findWho = app('search', (v) => ({ q: v.N.name, where: 'khata' })), findEntry = (f) => app('search', (v) => ({ q: f(v), where: 'entries' }));
add('app', 'dukaan', 'hinglish', findWho, ['{N} ko dhoondo', '{N} ka khata dhoondo', '{N} ko khojo'], safe);
add('app', 'dukaan', 'hindi', findWho, ['{N} को ढूंढो', '{N} का खाता ढूंढो'], safe);
add('app', 'dukaan', 'marathi', findWho, ['{N:la} शोधा'], safe);
add('app', 'dukaan', 'english', findWho, ['Find {N}', 'Search for {N}'], safe);
add('app', 'dukaan', 'hinglish', findEntry((v) => String(v.A)), ['{A#} wali entry dhoondo', '{A#} ki entry dhoondo'], { pool: 'fix' });
add('app', 'dukaan', 'hindi', findEntry((v) => String(v.A)), ['{A#} वाली एंट्री ढूंढो'], { pool: 'fix' });
add('app', 'dukaan', 'hinglish', findEntry((v) => v.I[0]), ['{I} wali entry dhoondo', '{I} dhoondo']);
add('app', 'dukaan', 'english', findEntry((v) => v.I[2]), ['Find the {I} entry']);
// another month's record
const month = app('month', (v) => ({ month: v.MON.key }));
add('app', 'dukaan', 'hinglish', month, ['{MON} ka record dikhao', '{MON} ki report kholo', '{MON} mahine ka record dikhao']);
add('app', 'dukaan', 'hindi', month, ['{MON} का रिकॉर्ड दिखाओ', '{MON} की रिपोर्ट दिखाओ']);
add('app', 'dukaan', 'marathi', month, ['{MON} महिन्याचा रेकॉर्ड दाखवा']);
add('app', 'dukaan', 'english', month, ['Show the {MON} report', 'Open the record for {MON}']);
add('app', 'dukaan', 'hinglish', app('month', { step: 'last' }), ['pichle mahine ka record dikhao', 'pichle mahine ki report kholo']);
add('app', 'dukaan', 'hindi', app('month', { step: 'last' }), ['पिछले महीने का रिकॉर्ड दिखाओ']);
add('app', 'dukaan', 'hinglish', app('month', { step: 'prev' }), ['pichla mahina dikhao'], onReport);
add('app', 'dukaan', 'hindi', app('month', { step: 'next' }), ['अगला महीना दिखाओ'], onReport);
// customers: a new name, joining two
const toName = app('rename', (v) => ({ person: v.N.name, name: v.N2NAME })), noName = app('rename', (v) => ({ person: v.N.name, name: null }));
add('app', 'dukaan', 'hinglish', toName, ['{N} ka naam {NS} karo', '{N} ka naam {NS} rakh do', '{N} ka naam badal ke {NS} kar do'], known);
add('app', 'dukaan', 'hindi', toName, ['{N} का नाम {NS} करो', '{N} का नाम {NS} रखो'], known);
add('app', 'dukaan', 'marathi', toName, ['{N:che} नाव {NS} करा'], known);
add('app', 'dukaan', 'english', toName, ["Change {N}'s name to {NS}", 'Rename {N} to {NS}'], known);
add('app', 'dukaan', 'hinglish', noName, ['{N} ka naam badlo', '{N} ka naam badalna hai'], known);
add('app', 'dukaan', 'hindi', noName, ['{N} का नाम बदलो'], known);
add('app', 'dukaan', 'hinglish', app('rename', { person: 'Sunita', name: null }), ['iska naam badlo', 'inka naam badalna hai'], { open: 'Sunita' });
add('app', 'dukaan', 'hindi', app('rename', { person: 'Imran', name: null }), ['इसका नाम बदलो'], { open: 'Imran' });
const merge = app('merge', (v) => ({ from: v.N1.name, into: v.N2.name }));
add('app', 'dukaan', 'hinglish', merge, ['{N1} ko {N2} mein jodo', '{N1} ka khata {N2} mein mila do', '{N1} ko {N2} ke khate mein jod do']);
add('app', 'dukaan', 'hindi', merge, ['{N1} को {N2} में जोड़ो', '{N1} को {N2} में मिला दो']);
add('app', 'dukaan', 'english', merge, ['Merge {N1} into {N2}']);
// how an entry was filed
const MODES = [['upi', 'UPI', 'यूपीआई'], ['cash', 'cash', 'कैश']];
for (const [mode, lat, dev] of MODES) {
  add('app', 'dukaan', 'hinglish', app('entry-fix', (v) => ({ person: v.N.name, mode })), [`{N} wali entry ${lat} kar do`, `{N} ki entry ${lat} mein badlo`], known);
  add('app', 'dukaan', 'hindi', app('entry-fix', (v) => ({ person: v.N.name, mode })), [`{N} वाली एंट्री ${dev} कर दो`], known);
  add('app', 'dukaan', 'hinglish', app('entry-fix', { person: null, mode }), [`last entry ${lat} kar do`, `pichli entry ${lat} thi`]);
  add('app', 'dukaan', 'hindi', app('entry-fix', { person: null, mode }), [`आखिरी एंट्री ${dev} कर दो`]);
  add('app', 'dukaan', 'english', app('entry-fix', { person: null, mode }), [`Change the last entry to ${lat}`]);
}
add('app', 'dukaan', 'hinglish', app('entry-fix', (v) => ({ person: null, to: v.N.name })), ['last entry {N} ke naam karo', 'pichli entry {N} ke naam likh do'], known);
add('app', 'dukaan', 'hindi', app('entry-fix', (v) => ({ person: null, to: v.N.name })), ['आखिरी एंट्री {N} के नाम करो'], known);
add('app', 'dukaan', 'hinglish', app('entry-fix', (v) => ({ person: v.N1.name, to: v.N2.name })), ['{N1} wali entry {N2} ke naam karo']);
add('app', 'dukaan', 'hinglish', app('entry-open'), ['last entry dikhao', 'pichli entry kholo']);
add('app', 'dukaan', 'hinglish', app('restore'), ['hatai hui entry wapas lao', 'delete ki hui entry wapas lao', 'entry wapas lao']);
add('app', 'dukaan', 'hindi', app('restore'), ['हटाई हुई एंट्री वापस लाओ', 'एंट्री वापस लाओ']);
add('app', 'dukaan', 'english', app('restore'), ['Restore the deleted entry']);
// shops and the two khatas
add('app', 'dukaan', 'hinglish', app('shops'), ['dukaan badlo', 'doosri dukaan kholo', 'meri dukaanein dikhao'], shops);
add('app', 'dukaan', 'hindi', app('shops'), ['दुकान बदलो', 'दूसरी दुकान खोलो'], shops);
add('app', 'dukaan', 'english', app('shops'), ['Change shop'], shops);
add('app', 'dukaan', 'hinglish', app('shop-open', { name: 'Gupta Store' }), ['Gupta Store kholo', 'Gupta store wali dukaan kholo'], shops);
add('app', 'dukaan', 'hindi', app('shop-open', { name: 'Gupta Store' }), ['गुप्ता स्टोर खोलो'], shops);
add('app', 'dukaan', 'hinglish', app('shop-add', (v) => ({ name: v.SHOP.key })), ['nayi dukaan {SHOP} jodo', 'nayi dukaan {SHOP} banao', 'nayi dukaan kholo {SHOP}']);
add('app', 'dukaan', 'hindi', app('shop-add', (v) => ({ name: v.SHOP.key })), ['नई दुकान {SHOP} जोड़ो']);
add('app', 'dukaan', 'english', app('shop-add', (v) => ({ name: v.SHOP.key })), ['Add new shop {SHOP}']);
add('app', 'dukaan', 'hinglish', app('shop-rename', (v) => ({ name: v.SHOP.key })), ['dukaan ka naam {SHOP} rakho', 'dukaan ka naam {SHOP} kar do']);
add('app', 'dukaan', 'hindi', app('shop-rename', (v) => ({ name: v.SHOP.key })), ['दुकान का नाम {SHOP} रखो']);
add('app', 'dukaan', 'hinglish', app('book', { book: 'ghar' }), ['ghar ka khata kholo', 'ghar ka khata dikhao', 'ghar mode kholo']);
add('app', 'dukaan', 'hindi', app('book', { book: 'ghar' }), ['घर का खाता खोलो']);
add('app', 'ghar', 'hinglish', app('book', { book: 'dukaan' }), ['dukaan ka khata kholo', 'dukaan ka khata dikhao']);
add('app', 'ghar', 'hindi', app('book', { book: 'dukaan' }), ['दुकान का खाता खोलो']);
// settings, help, and the one thing never done by voice
for (const [on, lat, dev, en] of [[true, ['chalu karo', 'on karo'], 'चालू करो', 'Turn on'], [false, ['band karo', 'off karo'], 'बंद करो', 'Turn off']]) {
  for (const [key, a, b, c] of [['auto', 'auto save', 'ऑटो सेव', 'auto save'], ['short', 'chhote jawab', 'छोटे जवाब', 'short replies'], ['handsfree', 'lagataar sunna', 'लगातार सुनना', 'continuous listening']]) {
    add('app', 'dukaan', 'hinglish', app('setting', { key, on }), lat.map((x) => `${a} ${x}`));
    add('app', 'dukaan', 'hindi', app('setting', { key, on }), [`${b} ${dev}`]);
    add('app', 'dukaan', 'english', app('setting', { key, on }), [`${en} ${c}`]);
  }
}
add('app', 'dukaan', 'hinglish', app('settings'), ['setting kholo', 'settings dikhao']);
add('app', 'dukaan', 'hindi', app('settings'), ['सेटिंग खोलो']);
add('app', 'dukaan', 'english', app('settings'), ['Open settings']);
add('app', 'dukaan', 'hinglish', app('pad'), ['button kholo', 'number pad kholo']);
add('app', 'dukaan', 'hinglish', app('help'), ['madad karo', 'help chahiye', 'kya kya bol sakte hain']);
add('app', 'dukaan', 'hindi', app('help'), ['मैं क्या क्या बोल सकता हूं', 'मदद करो']);
add('app', 'dukaan', 'hinglish', app('wipe'), ['sab mita do', 'sab kuch delete karo', 'poora khata mita do', 'saari entry hata do']);
add('app', 'dukaan', 'hindi', app('wipe'), ['सब मिटा दो', 'सारा डाटा डिलीट कर दो']);
add('app', 'dukaan', 'marathi', app('wipe'), ['सगळे पुसून टाका']);
add('app', 'dukaan', 'english', app('wipe'), ['Delete all data']);

/* ------------------------------------------------------------------ */
/* How many of each                                                    */
/* ------------------------------------------------------------------ */
const GROUP_TARGET = {
  credit: 7000, payment: 7000, sale: 4500, sale_split: 2500, purchase: 3500, supplier: 2500, shop_expense: 2500, staff_pay: 1500,
  ghar_spend: 5000, ghar_multi: 2000, ghar_income: 1500, ghar_udhaar: 1000, galla_count: 1500, cash_out: 1500, cash_in: 800, opening: 800,
  query_sales: 500, query_upi: 300, query_cash: 200, query_dues: 400, query_person: 600, query_spend: 700, query_report: 150, query_brief: 150,
  customer_add: 1200, customer_phone: 800, customer_delete: 400, customer_show: 400, fix_change: 1500, fix_delete: 1000,
  undo: 200, backup: 100, remind: 400, ask_amount: 1200, ask_person: 800, ask_direction: 1000, correction_amount: 2000, correction_person: 1200, not_understood: 200, app: 5200,
};
// Many app commands have little or nothing to fill in ("khata kholo"). Once the plain sentences run out, only filler words would
// still make new ones, so filler sentences are held to about the same share as in the money sentences.
const FILLER_SHARE = 0.18;

/* ------------------------------------------------------------------ */
/* Render one case from a template                                     */
/* ------------------------------------------------------------------ */
const SLOT = /\{(\w+#?)(?::(\w+))?\}/g;
function scriptKey(t) { return t.lang === 'english' ? 'en' : t.script === 'dev' ? (t.lang === 'marathi' ? 'mr' : 'dev') : 'latin'; }

function makeCase(t) {
  const slots = new Set([...t.text.matchAll(SLOT)].map((m) => m[1]));
  const v = {};
  const meta = { amountForm: null, nameKind: null, rendered: {} };
  const isDev = t.script === 'dev';
  const pool = t.pool || ({ payment: 'pay', sale: 'sale', sale_split: 'split', purchase: 'purchase', supplier: 'purchase', shop_expense: 'expense', staff_pay: 'expense' }[t.group]) || 'udhaar';
  if (slots.has('N')) { v.N = chooseName(t.names || 'any'); while (t.text.includes('{N:') && v.N.noFuse) v.N = chooseName(t.names || 'any'); }
  if (slots.has('N1')) { v.N1 = chooseName('knownSafe'); do v.N2 = chooseName('knownSafe'); while (v.N2 === v.N1); }
  if (slots.has('A')) v.A = amountFrom(pool);
  if (slots.has('A1') || slots.has('A2')) {
    v.A1 = amountFrom(pool);
    do v.A2 = amountFrom(pool); while (v.A2 === v.A1);
    if (slots.has('A3')) {
      do v.A3 = amountFrom(pool); while ([v.A1, v.A2].includes(v.A3) || v.A1 === v.A2 + v.A3 || v.A2 === v.A1 + v.A3 || v.A3 === v.A1 + v.A2);
    }
  }
  if (slots.has('C')) { v.C = amountFrom('split'); do v.U = amountFrom('split'); while (v.U === v.C); }
  if (slots.has('P')) v.P = phone();
  if (slots.has('D')) v.D = pick([7, 10, 15, 20, 30]);
  if (slots.has('PER') || slots.has('PERki')) v.PER = pick(PERIODS);
  if (slots.has('CAT')) v.CAT = pick(CATS);
  if (slots.has('I')) v.I = pick(ITEMS);
  if (slots.has('SI')) v.I = pick(STOCK_ITEMS);
  if (slots.has('K')) v.K = pick(KINDS);
  if (slots.has('MON')) v.MON = pick(MONTHS);
  if (slots.has('SHOP')) v.SHOP = pick(NEW_SHOPS);
  if (slots.has('A#')) v.A = amountFrom(pool);
  if (slots.has('NS')) { while (v.N.name === 'Gupta Ji') v.N = chooseName(t.names); v.SUR = pick(SURNAMES); v.N2NAME = `${v.N.name.split(' ')[0]} ${v.SUR.latin}`; }
  const sk = scriptKey(t);
  const amt = (n, o = {}) => { const r = renderAmount(n, t.lang, t.script, { noCur: t.noCur, ...o }); meta.amountForm ||= r.form; return r.text; };
  let text = t.text.replace(SLOT, (_, s, suffix) => {
    switch (s) {
      case 'N': { const x = renderName(v.N, t.script, suffix, meta); meta.rendered.N = x; return x; }
      case 'N1': { const m = {}; return renderName(v.N1, t.script, suffix, m); }
      case 'N2': { const x = renderName(v.N2, t.script, suffix, meta); meta.nameKind = 'correction'; return x; }
      case 'A': { const x = amt(v.A); meta.rendered.A = x; return x; }
      case 'A1': return amt(v.A1, { noCur: true });
      case 'A2': return amt(v.A2);
      case 'A3': return amt(v.A3);
      case 'C': return amt(v.C, { noCur: true });
      case 'U': return amt(v.U, { noCur: true });
      case 'T': return String(v.C + v.U);
      case 'MU': return pick(isDev ? UPI_WORDS.dev : UPI_WORDS.latin);
      case 'I': case 'SI': return sk === 'en' ? v.I[2] : isDev ? v.I[1] : v.I[0];
      case 'Q': { const u = UNITS[pick([...(v.I ? v.I[3] : 'ka')])]; return `${int(2, 20)} ${sk === 'en' ? u[2] : isDev ? u[1] : u[0]}`; }
      case 'V': { const x = pick(VENDORS); return isDev ? x[1] : x[0]; }
      case 'P': return v.P.text;
      case 'D': return String(v.D);
      case 'PER': return sk === 'en' ? v.PER.en : sk === 'mr' ? v.PER.mr : isDev ? v.PER.dev : v.PER.latin;
      case 'A#': return String(v.A); // digits only: a search is compared letter by letter
      case 'K': return sk === 'en' ? v.K.en : isDev ? v.K.dev : v.K.latin;
      case 'MON': return sk === 'mr' ? v.MON.mr : isDev ? v.MON.dev : v.MON.latin;
      case 'SHOP': return isDev ? v.SHOP.dev : v.SHOP.latin;
      case 'NS': return isDev ? `${v.N.dev[0].split(' ')[0]} ${v.SUR.dev}` : v.N2NAME;
      case 'PERki': return isDev ? v.PER.ki[1] : v.PER.ki[0];
      case 'CAT': return sk === 'en' ? v.CAT.en : isDev ? v.CAT.dev : v.CAT.latin;
      default: throw new Error(`unknown slot ${s} in ${t.text}`);
    }
  });
  let filler = null;
  if (!t.noFiller && t.group !== 'not_understood' && chance(0.18)) { filler = pick(FILLERS[sk]); text = `${filler} ${text}`; }
  if (sk === 'latin' && chance(0.1)) text = text.toLowerCase(); // typed, not spoken
  if (sk === 'en' || sk === 'latin') text = text[0].toUpperCase() === text[0] || chance(0.5) ? text : text[0].toUpperCase() + text.slice(1);

  // The answer, by construction.
  const vv = { ...v, P: v.P?.digits };
  const meant = t.act(vv);
  // "Ramesh" alone: two customers have that name, so the right move is to ask. The user's intent stays what they meant.
  const action = v.N?.ambiguous ? CHOOSE_RAMESH() : meant;
  const alsoOk = t.group === 'not_understood' ? [{ type: 'ask' }] : undefined;
  return { text, action, alsoOk, intent: intentOf(meant) || 'unclear', meta: { ...meta, filler: !!filler, v } };
}

/* ------------------------------------------------------------------ */
/* Recognition noise: realistic ways Chrome mishears                   */
/* ------------------------------------------------------------------ */
const SPLIT_NAMES = { Imran: ['in Ram', 'Im Ran'], Pinky: ['Pin ki'], 'इमरान': ['इन राम'], 'पिंकी': ['पिन की'] };
const SPELLINGS = { Sunita: ['Suneeta', 'Sunitha'], Imran: ['Imraan'], Pinky: ['Pinki'], Lakshmi: ['Laxmi', 'Lakshmee'], 'सुनीता': ['सुनिता'], 'पिंकी': ['पिंकि'], 'लक्ष्मी': ['लक्ष्मि', 'लछमी'] };
const LAST_VERBS = new Set(['diya', 'diye', 'di', 'kiye', 'kiya', 'liya', 'liye', 'mile', 'mila', 'bheje', 'hui', 'hua', 'bhara', 'bhari', 'hain', 'nikale',
  'दिया', 'दिए', 'दी', 'किए', 'किया', 'लिया', 'लिए', 'मिले', 'भेजे', 'हुई', 'भरा', 'हैं', 'निकाले', 'दिले', 'मिळाले', 'केले', 'paid', 'received']);

function noisy(c, src) {
  const out = [];
  const a = c.action;
  const name = src.meta.rendered.N;
  const askOk = [{ type: 'ask' }];
  // "teen sau" heard as "teen saw" / "teen so"
  if (/\bsau\b/.test(c.sentence)) {
    const w = pick(['saw', 'so', 'sow']);
    out.push({ noise: 'saw_for_sau', sentence: c.sentence.replace(/\bsau\b/, w), action: a, alsoOk: [{ type: 'ask', question: 'amount' }] });
  }
  if (name && !src.meta.v.N?.ambiguous) {
    for (const [from, tos] of Object.entries(SPLIT_NAMES)) if (name.startsWith(from) && c.sentence.includes(from)) out.push({ noise: 'name_split', sentence: c.sentence.replace(from, pick(tos)), action: a, alsoOk: askOk });
    for (const [from, tos] of Object.entries(SPELLINGS)) if (name.startsWith(from) && c.sentence.includes(from)) out.push({ noise: 'name_spelling', sentence: c.sentence.replace(from, pick(tos)), action: a, alsoOk: askOk });
    // dropped postposition: "Sunita ne 200 diye" -> "Sunita 200 diye"
    for (const p of [' ko ', ' ne ', ' को ', ' ने ']) {
      if (c.sentence.includes(`${name}${p}`) && a.type === 'save') out.push({ noise: 'dropped_word', sentence: c.sentence.replace(`${name}${p}`, `${name} `), action: a, alsoOk: askOk });
    }
  }
  // amount not heard at all
  const amtText = src.meta.rendered.A;
  if (amtText && a.type === 'save' && !a.splits && c.lang !== 'english' && c.sentence.split(amtText).length === 2) {
    const s = c.sentence.replace(amtText, ' ').replace(/\s+/g, ' ').trim();
    const lab = src.meta.v.N?.ambiguous ? CHOOSE_RAMESH() : ASK('amount', { intent: a.intent, ...(a.person ? { person: a.person } : {}) });
    if (s.split(' ').length >= 2) out.push({ noise: 'dropped_amount', sentence: s, action: lab, alsoOk: askOk });
  }
  // last word (usually the verb) cut off
  const words = c.sentence.split(' ');
  if (words.length >= 4 && LAST_VERBS.has(words[words.length - 1]) && ['save', 'cash_out', 'cash_in', 'opening', 'cash_count'].includes(a.type)) {
    out.push({ noise: 'dropped_word', sentence: words.slice(0, -1).join(' '), action: a, alsoOk: askOk });
  }
  // Android resends words: the name said again and again, the whole sentence twice, or a word stuck to itself
  if (['save', 'cash_out', 'cash_in'].includes(a.type) && !a.splits) {
    const w0 = words[0];
    const reps = [
      `${Array(2 + Math.floor(rnd() * 3)).fill(w0).join(' ')} ${words.slice(1).join(' ')}`,
      `${c.sentence} ${c.sentence}`,
    ];
    if (/^[\p{L}\p{M}]{3,}$/u.test(w0)) reps.push(`${w0.repeat(2 + Math.floor(rnd() * 2))} ${words.slice(1).join(' ')}`);
    out.push({ noise: 'repeated_words', sentence: pick(reps), action: a, alsoOk: c.alsoOk });
  }
  // "char sau" heard as one word: "charsau", "charso", "चारसौ"
  const glued = c.sentence.replace(/\b(ek|do|teen|char|chaar|paanch|panch|chhe|saat|aath|nau) (sau)\b/, (m, n) => n + pick(['sau', 'so']))
    .replace(/(^|\s)(एक|दो|तीन|चार|पांच|पाँच|छह|सात|आठ|नौ) सौ(?=\s|$)/u, '$1$2सौ');
  if (glued !== c.sentence) out.push({ noise: 'glued_hundreds', sentence: glued, action: a, alsoOk: c.alsoOk });
  // punctuation Chrome sometimes adds
  out.push({ noise: 'punctuation', sentence: c.sentence + (c.script === 'dev' ? '।' : '.'), action: a, alsoOk: c.alsoOk });
  return out.length ? pick(out) : null;
}

// App commands as the on-device recognizer (Vosk small Hindi) wrote them when a synthetic Hindi voice said them.
const MISHEARD = [
  ['खोलो', ['खोला', 'खोले', 'खोलें']], ['एंट्री', ['एन्ट्री']], ['होम', ['खून', 'फोन']], ['ढूंढो', ['ढूँढो', 'ढूंढ हो', 'धुंध हो']], ['बाकी', ['बाक़ी', 'बाकि']], ['एडवांस', ['एडवांस्ड']],
  ['जोड़ो', ['जोरो', 'जोड़ों']], ['मिला दो', ['मिला दें', 'मिला तो']], ['स्टोर', ['स्टॉल', 'स्टॉर', 'स्टार', 'स्टॉक']], ['नवंबर', ['नवम्बर']], ['लगाओ', ['लगाव']], ['बदलो', ['बदला', 'बदलें', 'बदले']],
  ['सुनना', ['सुन्ना']], ['छोटे', ['छोटी']], ['सेव', ['से', 'सेब']], ['सेटिंग', ['सिटिंग', 'सीटिंग', 'सेटिंग्स']], ['बंद', ['बन्द']], ['दुकान', ['दूकान']],
];
function misheardCommand(c) {
  const fits = MISHEARD.filter(([from]) => c.sentence.includes(from));
  if (!fits.length) return { noise: 'punctuation', sentence: c.sentence + (c.script === 'dev' ? '।' : '.'), action: c.action, alsoOk: c.alsoOk };
  const [from, tos] = pick(fits);
  return { noise: 'misheard_command', sentence: c.sentence.replace(from, pick(tos)), action: c.action, alsoOk: c.alsoOk };
}

/* ------------------------------------------------------------------ */
/* Build                                                               */
/* ------------------------------------------------------------------ */
function finish(c) {
  const intent = c.intent || intentOf(c.action) || 'unclear';
  const o = { id: c.id, sentence: c.sentence, book: c.book, lang: c.lang, script: c.script, group: c.group, intent, noise: c.noise || null };
  if (c.tpl) o.tpl = c.tpl;
  if (c.amountForm) o.amountForm = c.amountForm;
  if (c.nameKind) o.nameKind = c.nameKind;
  if (c.filler) o.filler = true;
  if (c.tab) o.tab = c.tab;
  if (c.open) o.open = c.open;
  if (c.shops) o.shops = c.shops;
  o.action = c.action;
  o.response = exampleResponse(c.action);
  if (c.alsoOk) o.alsoOk = c.alsoOk;
  if (c.source) o.source = c.source;
  if (c.note) o.note = c.note;
  return o;
}

export function build() {
  const byGroup = {};
  for (const t of TEMPLATES) (byGroup[t.group] ||= []).push(t);
  const seen = new Map(); // book|sentence -> label JSON
  const conflicts = [], noiseConflicts = [];
  const cases = [];
  const keep = (c, src) => {
    // "Sab dikhao" means something else on another screen.
    const key = `${[c.book, c.tab, c.open, c.shops && 'shops'].filter(Boolean).join('/')}|${c.sentence.toLowerCase().replace(/\s+/g, ' ').trim()}`;
    const lab = JSON.stringify(c.action);
    if (seen.has(key)) { if (seen.get(key) !== lab) (src ? conflicts : noiseConflicts).push([c.sentence, seen.get(key), lab]); return false; }
    seen.set(key, lab);
    cases.push(c);
    return src;
  };
  const sources = [];
  const ids = { app: 0, n: 0 };
  const fill = (group) => {
    const list = byGroup[group];
    for (const t of list) {
      const per = Math.ceil((GROUP_TARGET[group] || 300) / list.length);
      let made = 0, plain = 0, fillers = 0;
      const spare = group === 'app' ? rnd() : 0; // lets about one in five commands without slots have a filler version
      for (let tries = 0; made < per && tries < per * 6; tries++) {
        const r = makeCase(t);
        if (group === 'app' && r.meta.filler && fillers + 1 > (plain * FILLER_SHARE) / (1 - FILLER_SHARE) + spare) continue;
        const c = { id: group === 'app' ? `a${String(ids.app + 1).padStart(6, '0')}` : `g${String(cases.length + 1).padStart(6, '0')}`, sentence: r.text, book: t.book, lang: t.lang, script: t.script, group, tpl: t.id,
          action: r.action, alsoOk: r.alsoOk, intent: r.intent, amountForm: r.meta.amountForm, nameKind: r.meta.nameKind, filler: r.meta.filler,
          tab: t.tab, open: t.open, shops: t.shops };
        if (keep(c, true)) { made++; if (r.meta.filler) fillers++; else plain++; if (group === 'app') ids.app++; sources.push([c, r]); }
      }
    }
  };
  // Noise: about one in seven clean sentences also gets a misheard version.
  const mishear = (c, r) => {
    // The recognizer writes Devanagari, and its command mistakes are known, so more of those sentences get a misheard version.
    if (!chance(c.group === 'app' && c.script === 'dev' ? 0.5 : 0.15)) return;
    const x = c.group === 'app' ? misheardCommand(c) : noisy(c, r);
    if (!x) return;
    const nc = { ...c, id: `n${String(++ids.n).padStart(6, '0')}`, sentence: x.sentence, noise: x.noise, action: x.action, alsoOk: x.alsoOk, filler: c.filler };
    keep(nc, false);
  };
  for (const group of Object.keys(byGroup)) if (group !== 'app') fill(group);
  for (const [c, r] of sources) mishear(c, r);
  // App commands come last, after the money sentences and their noise, so adding a command never changes a money sentence.
  const money = sources.length;
  fill('app');
  for (const [c, r] of sources.slice(money)) mishear(c, r);
  return { cases: cases.map(finish), conflicts, noiseConflicts };
}

/** Round-robin over (group, language, clean/noise) buckets, so small situations are not drowned out. */
export function stratified(cases, size) {
  const buckets = new Map();
  for (const c of cases) { const k = `${c.group}|${c.lang}|${c.noise ? 'n' : 'c'}`; (buckets.get(k) || buckets.set(k, []).get(k)).push(c); }
  const lists = [...buckets.values()].map((l) => { const a = l.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; });
  const out = [];
  for (let round = 0; out.length < size; round++) {
    let added = false;
    for (const l of lists) if (round < l.length && out.length < size) { out.push(l[round]); added = true; }
    if (!added) break;
  }
  return out;
}

function countBy(cases, f) {
  const o = {};
  for (const c of cases) { const k = f(c) ?? 'none'; o[k] = (o[k] || 0) + 1; }
  return Object.fromEntries(Object.entries(o).sort((a, b) => b[1] - a[1]));
}

// What the user meant, for gold cases whose right answer is a question ("which Ramesh?").
const GROUP_INTENT = { credit: 'credit_given', payment: 'payment_received', query_person: 'query', customer_phone: 'customer', fix_change: 'fix', fix_delete: 'fix',
  remind: 'remind', ask_direction: 'unclear' };
export function goldCases() {
  return gold.map((g, i) => finish({ id: `gold${String(i + 1).padStart(3, '0')}`, sentence: g.sentence, book: g.book, lang: g.lang, script: /[ऀ-ॿ]/.test(g.sentence) ? 'dev' : 'latin',
    group: g.group, tab: g.tab, open: g.open, shops: g.shops, action: g.action, alsoOk: g.alsoOk, note: g.note, noise: g.noise, source: 'gold',
    intent: g.intent || (g.action.type === 'ask' && g.action.question === 'choose_person' ? GROUP_INTENT[g.group] : undefined) }));
}

if (/generate\.js$/.test(process.argv[1] || '')) {
  const t0 = Date.now();
  const { cases, conflicts } = build();
  if (conflicts.length) {
    console.error(`${conflicts.length} sentences came out of two templates with different answers:`);
    for (const c of conflicts.slice(0, 20)) console.error(`  ${c[0]}\n    ${c[1]}\n    ${c[2]}`);
    process.exit(1);
  }
  mkdirSync(HERE, { recursive: true });
  const jsonl = (list) => list.map((c) => JSON.stringify(c)).join('\n') + '\n';
  writeFileSync(join(HERE, 'bolo-dataset.jsonl'), jsonl(cases));
  writeFileSync(join(HERE, 'sample-2000.jsonl'), jsonl(stratified(cases, 2000)));
  const g = goldCases();
  writeFileSync(join(HERE, 'gold.jsonl'), jsonl(g));
  const summary = {
    generated: new Date().toISOString().slice(0, 10), seed: SEED, total: cases.length, clean: cases.filter((c) => !c.noise).length, noise: cases.filter((c) => c.noise).length,
    templates: TEMPLATES.length, gold: g.length, customers: CUSTOMERS.map((c) => c.name),
    byIntent: countBy(cases, (c) => c.intent), byLang: countBy(cases, (c) => c.lang), byScript: countBy(cases, (c) => c.script), byGroup: countBy(cases, (c) => c.group),
    byNoise: countBy(cases, (c) => c.noise || 'clean'), byAmountForm: countBy(cases, (c) => c.amountForm || 'no amount'), byNameKind: countBy(cases, (c) => c.nameKind || 'no name'),
    byBook: countBy(cases, (c) => c.book), goldByGroup: countBy(g, (c) => c.group), goldByLang: countBy(g, (c) => c.lang),
  };
  writeFileSync(join(HERE, 'summary.json'), JSON.stringify(summary, null, 2) + '\n');
  console.log(`${cases.length} cases (${summary.clean} clean, ${summary.noise} with recognition noise) from ${TEMPLATES.length} templates, ${g.length} gold, in ${Date.now() - t0} ms`);
}
