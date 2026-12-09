// Bolo STRESS set: an adversarial test set built independently of dataset/generate.js.
// Labels come from what the speaker meant (by construction from the frame + slot values), never from running the parser.
//
//   npm run stress   -> dataset/stress.jsonl (gitignored), dataset/stress-sample-3000.jsonl, dataset/stress-summary.json
//
// Seeded, so every run gives the same file. Fails loudly if one sentence gets two different labels.
// Keeps amount-only near-duplicates rare: at most two cases share a "skeleton" (sentence with every number masked),
// and only when their labels are identical (the same entry heard two ways), see stress-skeleton.js.
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CUSTOMERS, SAVE as S, ASK, CHOOSE_RAMESH, QUERY as Q, CUST, FIX, COUNT, OPENING, UNDO, BACKUP, REMIND, NOT_UNDERSTOOD as NU,
  intentOf, exampleResponse, personKey,
} from './common.js';
import { hand } from './stress-hand.js';
import { skeleton } from './stress-skeleton.js';

const HERE = dirname(fileURLToPath(import.meta.url));

/* ------------------------------------------------------------------ */
/* Seeded random numbers (sfc32)                                       */
/* ------------------------------------------------------------------ */
function sfc32(a, b, c, d) {
  return () => {
    a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
    let t = (a + b) | 0; a = b ^ (b >>> 9); b = (c + (c << 3)) | 0; c = (c << 21) | (c >>> 11); d = (d + 1) | 0; t = (t + d) | 0; c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
}
const rnd = sfc32(0x5ee0b010, 0x0b01d5e7, 20261209, 0x1234567);
for (let i = 0; i < 64; i++) rnd();
const pick = (a) => a[Math.floor(rnd() * a.length)];
const chance = (p) => rnd() < p;
const int = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));
const wpick = (pairs) => { const tot = pairs.reduce((s, p) => s + p[0], 0); let r = rnd() * tot; for (const p of pairs) if ((r -= p[0]) < 0) return p[1]; return pairs[pairs.length - 1][1]; };
const pv = (s) => pick(s.split('|')); // one spelling out of "a|b|c"

/* ------------------------------------------------------------------ */
/* Number words (own lists)                                            */
/* ------------------------------------------------------------------ */
const HL = ['', 'ek', 'do', 'teen|tin', 'char|chaar', 'paanch|panch', 'chhe|che|chhah', 'saat', 'aath|ath', 'nau', 'das|dus',
  'gyarah|gyara', 'barah|bara', 'terah|tera', 'chaudah|chauda', 'pandrah|pandra', 'solah|sola', 'satrah|satra', 'atharah|athara', 'unnis|unees', 'bees|bis',
  'ikkis', 'bais|baees', 'teis|teyis', 'chaubis|chaubees', 'pachchis|pachis|pacchis|pachees', 'chhabbis|chabbis', 'sattais', 'atthais|athais', 'untis|untees', 'tees',
  'ikattis|iktees', 'battis|battees', 'taintis|tetis', 'chauntis|chautis', 'paintis|pentis', 'chhattis|chattis', 'saintis', 'adtis|artis', 'untalis|unchalis', 'chalis|chaalis|chalees',
  'iktalis', 'bayalis|beyalis', 'taintalis|tetalis', 'chavalis|chauvalis', 'paintalis|pentalis', 'chhiyalis', 'saintalis', 'adtalis|artalis', 'unchas|unchaas', 'pachas|pachaas',
  'ikyavan|ikyawan', 'bavan|baawan', 'tirepan|trepan', 'chauvan|chauwan', 'pachpan', 'chhappan|chappan', 'sattavan|sattawan', 'atthavan|athawan', 'unsath', 'saath',
  'iksath', 'basath', 'tirsath|tresath', 'chaunsath|chausath', 'painsath|pensath', 'chhiyasath', 'sadsath|sarsath', 'adsath|arsath', 'unhattar', 'sattar',
  'ikhattar', 'bahattar', 'tihattar', 'chauhattar', 'pachhattar|pichattar|pachattar', 'chhihattar', 'sathattar|satattar', 'athhattar|athattar', 'unyasi|unnasi', 'assi|asi',
  'ikyasi', 'bayasi', 'tirasi', 'chaurasi', 'pachasi|pachaasi', 'chhiyasi', 'sattasi', 'atthasi', 'navasi|nawasi', 'nabbe|nabbay',
  'ikyanve', 'banve|baanve', 'tiranve', 'chauranve', 'pachanve|panchanve', 'chhiyanve', 'sattanve', 'atthanve', 'ninyanve|ninnyanve'];
const HD = ['', 'एक', 'दो', 'तीन', 'चार', 'पांच|पाँच', 'छह|छः', 'सात', 'आठ', 'नौ', 'दस', 'ग्यारह', 'बारह', 'तेरह', 'चौदह', 'पंद्रह|पन्द्रह', 'सोलह', 'सत्रह',
  'अठारह|अट्ठारह', 'उन्नीस', 'बीस', 'इक्कीस', 'बाईस', 'तेईस', 'चौबीस', 'पच्चीस', 'छब्बीस', 'सत्ताईस', 'अट्ठाईस', 'उनतीस', 'तीस', 'इकतीस', 'बत्तीस', 'तैंतीस',
  'चौंतीस', 'पैंतीस', 'छत्तीस', 'सैंतीस', 'अड़तीस', 'उनतालीस', 'चालीस', 'इकतालीस', 'बयालीस', 'तैंतालीस', 'चवालीस|चौवालीस', 'पैंतालीस', 'छियालीस', 'सैंतालीस',
  'अड़तालीस', 'उनचास', 'पचास', 'इक्यावन', 'बावन', 'तिरेपन', 'चौवन', 'पचपन', 'छप्पन', 'सत्तावन', 'अट्ठावन', 'उनसठ', 'साठ', 'इकसठ', 'बासठ', 'तिरसठ', 'चौंसठ',
  'पैंसठ', 'छियासठ', 'सड़सठ', 'अड़सठ', 'उनहत्तर', 'सत्तर', 'इकहत्तर', 'बहत्तर', 'तिहत्तर', 'चौहत्तर', 'पचहत्तर', 'छिहत्तर', 'सतहत्तर', 'अठहत्तर', 'उन्यासी|उन्नासी',
  'अस्सी', 'इक्यासी', 'बयासी', 'तिरासी', 'चौरासी', 'पचासी', 'छियासी', 'सत्तासी', 'अट्ठासी', 'नवासी', 'नब्बे', 'इक्यानवे', 'बानवे', 'तिरानवे', 'चौरानवे', 'पचानवे',
  'छियानवे', 'सत्तानवे', 'अट्ठानवे', 'निन्यानवे'];
if (HL.length !== 100 || HD.length !== 100) throw new Error(`number lists: ${HL.length} ${HD.length}`);

/** Hindi words: 4425 -> "char hazaar char sau pachchis" (or "chavalis sau pachchis"). */
function hiWords(n, dev) {
  if (!Number.isInteger(n) || n < 1 || n >= 1e9) return null;
  const W = (k) => pv((dev ? HD : HL)[k]);
  const SAU = dev ? 'सौ' : 'sau';
  const HAZ = dev ? pick(['हज़ार', 'हजार']) : pick(['hazaar', 'hazar', 'hajar', 'hajaar']);
  const LAKH = dev ? 'लाख' : pick(['lakh', 'lakh', 'lac']);
  const CR = dev ? 'करोड़' : pick(['crore', 'karod']);
  if (n < 100) return W(n);
  const cr = Math.floor(n / 1e7), l = Math.floor((n % 1e7) / 1e5), t = Math.floor((n % 1e5) / 1000), h = Math.floor((n % 1000) / 100), r = n % 100;
  if (!cr && !l && n >= 1100 && n < 10000 && h && chance(0.4)) return [W(Math.floor(n / 100)), SAU, r ? W(r) : ''].filter(Boolean).join(' ');
  const p = [];
  if (cr) p.push(W(cr), CR);
  if (l) p.push(W(l), LAKH);
  if (t) { if (t === 1 && !cr && !l && chance(0.3)) p.push(HAZ); else p.push(W(t), HAZ); }
  if (h) { if (h === 1 && n < 200 && chance(0.4)) p.push(SAU); else p.push(W(h), SAU); }
  if (r) p.push(W(r));
  return p.join(' ');
}

const MRD = { 1: 'एक', 2: 'दोन', 3: 'तीन', 4: 'चार', 5: 'पाच', 6: 'सहा', 7: 'सात', 8: 'आठ', 9: 'नऊ', 10: 'दहा', 11: 'अकरा', 12: 'बारा', 13: 'तेरा', 14: 'चौदा',
  15: 'पंधरा', 16: 'सोळा', 17: 'सतरा', 18: 'अठरा', 19: 'एकोणीस', 20: 'वीस', 25: 'पंचवीस', 30: 'तीस', 35: 'पस्तीस', 40: 'चाळीस', 45: 'पंचेचाळीस', 50: 'पन्नास',
  60: 'साठ', 65: 'पासष्ट', 70: 'सत्तर', 75: 'पंचाहत्तर', 80: 'ऐंशी', 90: 'नव्वद' };
const MRL = { 1: 'ek', 2: 'don', 3: 'teen', 4: 'char', 5: 'pach', 6: 'saha', 7: 'saat', 8: 'aath', 9: 'nau', 10: 'daha', 11: 'akra', 12: 'bara', 13: 'tera', 14: 'chauda',
  15: 'pandhra', 16: 'sola', 17: 'satra', 18: 'athra', 19: 'ekonis', 20: 'vees', 25: 'panchvis', 30: 'tees', 35: 'pastis', 40: 'chalis', 45: 'panchechalis', 50: 'pannas',
  60: 'saath', 65: 'pasashta', 70: 'sattar', 75: 'panchahattar', 80: 'ainshi', 90: 'navvad' };
/** Marathi: 250 -> "दोनशे पन्नास", 100 -> "शंभर", 2500 -> "दोन हजार पाचशे". null when a part has no word in the table. */
function mrWords(n, dev) {
  const T = dev ? MRD : MRL;
  if (n < 100) return T[n] || null;
  if (n >= 1e7) return null;
  const l = Math.floor(n / 1e5), t = Math.floor((n % 1e5) / 1000), h = Math.floor((n % 1000) / 100), r = n % 100;
  const p = [];
  if (l) { if (!T[l]) return null; p.push(T[l], dev ? 'लाख' : 'lakh'); }
  if (t) { if (!T[t]) return null; p.push(T[t], dev ? 'हजार' : 'hajar'); }
  if (h) p.push(h === 1 ? (r ? (dev ? 'एकशे' : 'ekshe') : (dev ? 'शंभर' : 'shambhar')) : `${T[h]}${dev ? 'शे' : 'she'}`);
  if (r) { if (!T[r]) return null; p.push(T[r]); }
  return p.join(' ');
}

/** dedh / dhai / sawa / saade / paune (Hindi), दीड / अडीच / सव्वा / साडे / पावणे (Marathi). style: hl hd ml md. */
function fracWords(n, style) {
  const dev = style === 'hd' || style === 'md', mr = style[0] === 'm';
  const F = mr ? (dev ? { dedh: 'दीड', dhai: 'अडीच', sawa: 'सव्वा', saade: 'साडे', paune: 'पावणे', paun: 'पाऊण' } : { dedh: pick(['did', 'deed']), dhai: 'adich', sawa: 'savva', saade: 'sade', paune: 'pavne', paun: 'paun' })
    : dev ? { dedh: pick(['डेढ़', 'डेढ']), dhai: 'ढाई', sawa: 'सवा', saade: pick(['साढ़े', 'साढे']), paune: 'पौने' }
      : { dedh: pick(['dedh', 'derh', 'dedh']), dhai: pick(['dhai', 'dhaai']), sawa: pick(['sawa', 'sava', 'savva']), saade: pick(['saade', 'sade', 'saadhe']), paune: pick(['paune', 'pone']) };
  const W = (k) => (mr ? (dev ? MRD : MRL)[k] : k >= 1 && k <= 99 ? pv((dev ? HD : HL)[k]) : null);
  const units = mr ? [[100, null], [1000, dev ? 'हजार' : 'hajar'], [1e5, dev ? 'लाख' : 'lakh']]
    : [[100, dev ? 'सौ' : 'sau'], [1000, dev ? pick(['हज़ार', 'हजार']) : pick(['hazaar', 'hazar', 'hajar'])], [1e5, dev ? 'लाख' : pick(['lakh', 'lac'])]];
  for (const [u, word] of units) {
    const q = n / u;
    if (q < 0.75 || q >= (mr ? 21 : 100) || !Number.isInteger(q * 4)) continue;
    const k = Math.floor(q), f = q - k;
    let pre = null;
    if (q === 1.5) pre = F.dedh;
    else if (q === 2.5) pre = F.dhai;
    else if (f === 0.25) pre = k === 1 ? F.sawa : W(k) && `${F.sawa} ${W(k)}`;
    else if (f === 0.5 && k >= 3) pre = W(k) && (mr ? `${F.saade}${W(k)}` : `${F.saade} ${W(k)}`);
    else if (f === 0.75) pre = k === 0 ? (mr ? F.paun : F.paune) : W(k + 1) && `${F.paune} ${W(k + 1)}`;
    if (!pre) continue;
    if (mr && u === 100) return `${pre.replace(/ /g, '')}${dev ? 'शे' : 'she'}`; // दीडशे, अडीचशे, साडेतीनशे, पावणेदोनशे
    return `${pre} ${word}`;
  }
  return null;
}

const E1 = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen',
  'seventeen', 'eighteen', 'nineteen'];
const E10 = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
function enWords(n) {
  if (!Number.isInteger(n) || n < 1 || n >= 1e9) return null;
  const hy = chance(0.2) ? '-' : ' ';
  const b100 = (x) => (x < 20 ? E1[x] : `${E10[Math.floor(x / 10)]}${x % 10 ? hy + E1[x % 10] : ''}`);
  const and = chance(0.25) ? 'and ' : '';
  const u1000 = (x) => (x < 100 ? b100(x) : `${E1[Math.floor(x / 100)]} hundred${x % 100 ? ` ${and}${b100(x % 100)}` : ''}`);
  if (n < 1000) return u1000(n);
  if (n < 10000 && n % 100 === 0 && n % 1000 !== 0 && chance(0.5)) return `${b100(n / 100)} hundred`;
  if (n < 1e5) return `${b100(Math.floor(n / 1000))} thousand${n % 1000 ? ` ${u1000(n % 1000)}` : ''}`;
  if (n < 1e6 && chance(0.15)) return `${u1000(Math.floor(n / 1000))} thousand${n % 1000 ? ` ${u1000(n % 1000)}` : ''}`;
  if (n < 1e7) { const l = Math.floor(n / 1e5), rest = n % 1e5; return `${b100(l)} lakh${rest ? ` ${enWords(rest)}` : ''}`; }
  const c = Math.floor(n / 1e7), rest = n % 1e7;
  return `${b100(c)} crore${rest ? ` ${enWords(rest)}` : ''}`;
}

function indianCommas(n) {
  const s = String(n);
  if (s.length <= 3) return s;
  let rest = s.slice(0, -3);
  const g = [];
  while (rest.length > 2) { g.unshift(rest.slice(-2)); rest = rest.slice(0, -2); }
  if (rest) g.unshift(rest);
  return `${g.join(',')},${s.slice(-3)}`;
}
const westernCommas = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const DEVD = '०१२३४५६७८९';
const devDigits = (s) => String(s).replace(/\d/g, (d) => DEVD[d]);

/** "12 sau", "4 hazaar 425", "2 lakh 50 hazaar" */
function mixedNum(n, code) {
  const dev = code === 'hd' || code === 'md', en = code === 'en', mr = code === 'md' || code === 'ml';
  const SAU = dev ? 'सौ' : en ? 'hundred' : 'sau';
  const HAZ = dev ? 'हजार' : en ? 'thousand' : mr ? 'hajar' : pick(['hazaar', 'hazar', 'hajar']);
  const LAKH = dev ? 'लाख' : 'lakh';
  const words = (x) => (mr ? mrWords(x, dev) : en ? enWords(x) : hiWords(x, dev));
  if (!mr && n >= 200 && n < 10000 && n % 100 === 0 && n % 1000 !== 0) return `${n / 100} ${SAU}`;
  if (n >= 1000 && n < 1e5) {
    const t = Math.floor(n / 1000), rest = n % 1000;
    if (!rest) return `${t} ${HAZ}`;
    const rs = wpick([[3, String(rest)], [2, words(rest)], [!mr && rest % 100 === 0 ? 2 : 0, `${rest / 100} ${SAU}`]]) || String(rest);
    return `${t} ${HAZ} ${rs}`;
  }
  if (n >= 1e5 && n < 1e7) {
    const l = Math.floor(n / 1e5), rest = n % 1e5;
    const rt = !rest ? '' : rest % 1000 === 0 ? `${rest / 1000} ${HAZ}` : String(rest);
    return `${l} ${LAKH}${rt ? ` ${rt}` : ''}`;
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Amounts                                                             */
/* ------------------------------------------------------------------ */
const RANGES = { udhaar: [10, 25000], pay: [10, 50000], sale: [20, 300000], purchase: [100, 500000], expense: [10, 60000], ghar: [10, 80000],
  salary: [5000, 400000], staff: [300, 30000], galla: [50, 100000], fix: [10, 20000], split: [50, 40000], small: [10, 3000] };
const FRAC = [];
for (const u of [100, 1000, 100000]) for (const q of [0.75, 1.25, 1.5, 1.75, 2.25, 2.5, 2.75, 3.25, 3.5, 3.75, 4.5, 5.5, 6.5, 7.5, 8.5, 9.5, 12.5]) FRAC.push(q * u);
function amountFrom(pool) {
  const [lo, hi] = RANGES[pool] || RANGES.udhaar;
  for (;;) {
    const shape = wpick([[22, 'h'], [12, 'x50'], [14, 'frac'], [16, 'odd'], [8, 'small'], [14, 'th'], [9, 'thh'], [5, 'big']]);
    let n;
    switch (shape) {
      case 'h': n = int(1, 99) * 100; break;
      case 'x50': n = int(1, 199) * 50; break;
      case 'frac': n = pick(FRAC); break;
      case 'odd': n = int(11, 9999); break;
      case 'small': n = int(10, 99); break;
      case 'th': n = int(1, 99) * 1000; break;
      case 'thh': n = int(1, 99) * 1000 + int(1, 9) * 100 + (chance(0.5) ? int(1, 99) : 0); break;
      default: n = int(1, 40) * 10000 + (chance(0.5) ? int(1, 9) * 1000 : 0);
    }
    if (n >= lo && n <= hi) return n;
  }
}

const FORMS = {
  hl: [['digits', 30], ['commas', 5], ['rupee', 6], ['k', 4], ['decimal', 3], ['hi_words', 20], ['fraction', 12], ['mixed_number', 10], ['en_words', 3]],
  hd: [['digits', 30], ['dev_digits', 4], ['commas', 4], ['rupee', 3], ['hi_words', 25], ['fraction', 14], ['mixed_number', 10], ['decimal', 3]],
  md: [['digits', 32], ['dev_digits', 4], ['commas', 3], ['mr_words', 33], ['mr_fraction', 14], ['mixed_number', 10]],
  ml: [['digits', 40], ['mr_words', 30], ['mr_fraction', 12], ['mixed_number', 10], ['commas', 3]],
  en: [['digits', 33], ['commas', 8], ['rupee', 14], ['en_words', 30], ['k', 6], ['decimal', 5], ['mixed_number', 4]],
  mx: [['digits', 25], ['rupee', 8], ['hi_words', 16], ['en_words', 18], ['fraction', 10], ['mixed_number', 10], ['k', 6], ['commas', 3]],
};
const isDevCode = (code) => code === 'hd' || code === 'md';
function formText(form, n, code) {
  const dev = isDevCode(code);
  switch (form) {
    case 'digits': return String(n);
    case 'dev_digits': return devDigits(n);
    case 'commas': return n >= 1000 ? (n >= 1e5 && chance(0.25) ? westernCommas(n) : indianCommas(n)) : null;
    case 'rupee': {
      const d = n >= 1000 && chance(0.3) ? indianCommas(n) : String(n);
      if (dev) return pick([`₹${d}`, `${d} रुपये`, `${d} रु.`, `${d}/-`]);
      const base = [`₹${d}`, `₹ ${d}`, `Rs ${d}`, `Rs. ${d}`, `rs ${d}`, `${d} rs`, `${d}/-`];
      return pick(code === 'en' || code === 'mx' ? [...base, `${d} rupees`, `rupees ${d}`, `${d} bucks`] : base);
    }
    case 'k': return n >= 1000 && n < 1e5 && n % 500 === 0 ? `${n / 1000}${pick(['k', 'k', 'K', ' k'])}` : null;
    case 'decimal':
      if (n >= 1e5 && n < 1e7 && n % 25000 === 0 && n % 1e5 !== 0) return `${n / 1e5} ${dev ? 'लाख' : 'lakh'}`;
      if (n >= 1500 && n < 1e5 && n % 500 === 0 && n % 1000 !== 0) return `${n / 1000} ${dev ? 'हजार' : code === 'en' ? 'thousand' : pick(['hazar', 'hazaar', 'k'])}`;
      return null;
    case 'hi_words': return hiWords(n, dev);
    case 'fraction': return fracWords(n, dev ? 'hd' : 'hl');
    case 'mixed_number': return mixedNum(n, code);
    case 'en_words': return enWords(n);
    case 'mr_words': return mrWords(n, code === 'md');
    case 'mr_fraction': return fracWords(n, code === 'md' ? 'md' : 'ml');
    default: return null;
  }
}
const CUR = { hl: ['rupaye', 'rupay', 'rs', 'rupees', 'rupiya'], mx: ['rupaye', 'rupees', 'rs'], hd: ['रुपये', 'रुपए'], md: ['रुपये'], ml: ['rupaye', 'rupaye'], en: ['rupees'] };
function renderAmount(n, code, { noCur = false, plain = false } = {}) {
  const opts = FORMS[code].filter(([f]) => !(noCur && f === 'rupee') && !(plain && f !== 'digits' && f !== 'dev_digits'))
    .map(([f, w]) => [w, [f, formText(f, n, code)]]).filter(([, [, t]]) => t);
  const [form, t] = wpick(opts);
  let text = t;
  if (!noCur && form !== 'rupee' && form !== 'k' && chance(0.12)) text += ` ${pick(CUR[code])}`;
  return { text, form };
}

/* ------------------------------------------------------------------ */
/* Names                                                               */
/* ------------------------------------------------------------------ */
const KNOWN = [
  { name: 'Sunita', lat: ['Sunita'], dev: ['सुनीता'], hon: ['didi', 'ji', 'aunty', 'tai', 'bhabhi'], devHon: ['दीदी', 'जी', 'आंटी', 'ताई', 'भाभी'], enHon: ['madam', 'aunty'], fuse: true },
  { name: 'Imran', lat: ['Imran'], dev: ['इमरान'], hon: ['bhai', 'seth', 'sahab', 'bhaiya'], devHon: ['भाई', 'सेठ', 'साहब'], enHon: ['sir', 'bhai'], fuse: true },
  { name: 'Pinky', lat: ['Pinky'], dev: ['पिंकी'], hon: ['didi', 'ji'], devHon: ['दीदी', 'जी'], enHon: ['madam'], fuse: true },
  { name: 'Lakshmi', lat: ['Lakshmi'], dev: ['लक्ष्मी'], hon: ['ji', 'aunty', 'amma', 'akka', 'didi'], devHon: ['जी', 'आंटी', 'दीदी', 'अम्मा'], enHon: ['madam', 'amma'], fuse: true },
  { name: 'Gupta Ji', lat: ['Gupta ji', 'Gupta Ji', 'Guptaji', 'Gupta bhai', 'Gupta uncle', 'Gupta'], dev: ['गुप्ता जी', 'गुप्ताजी', 'गुप्ता'], hon: [], devHon: [], enHon: [] },
  { name: 'Ramesh Patil', lat: ['Ramesh Patil', 'Patil ji', 'Patil saheb', 'Patil kaka', 'Ramesh Patil ji'], dev: ['रमेश पाटिल', 'रमेश पाटील', 'पाटिल जी', 'पाटील साहेब'], hon: [], devHon: [], enHon: [] },
  { name: 'Ramesh Sharma', lat: ['Ramesh Sharma', 'Sharma ji', 'Sharmaji', 'Sharma uncle'], dev: ['रमेश शर्मा', 'शर्मा जी'], hon: [], devHon: [], enHon: [] },
];
// "Ramesh" alone: two customers have that name, so Bolo must ask which one.
const RAMESH = { name: 'Ramesh', ambiguous: true, lat: ['Ramesh', 'Ramesh bhai', 'Ramesh ji', 'Rameshji', 'Ramesh seth'], dev: ['रमेश', 'रमेश भाई', 'रमेश जी'], hon: [], devHon: [], enHon: ['sir'], fuse: true };
// Misheard spellings and splits, by surface word. Applied by the name noise kinds.
const MIS = { Sunita: ['Suneeta', 'Sunitha', 'Sunitaa', 'Suneta'], Imran: ['Imraan', 'Emran', 'Imron', 'Imrann'], Pinky: ['Pinki', 'Pinkie', 'Pinkey', 'Pinkee'],
  Lakshmi: ['Laxmi', 'Lakshmee', 'Lakshmy', 'Luxmi', 'Lakhsmi'], Gupta: ['Guptha', 'Gupt', 'Goopta'], Patil: ['Patel', 'Pateel', 'Paatil', 'Pattil'], Sharma: ['Sarma', 'Shrama', 'Sharmaa'],
  Ramesh: ['Rames', 'Ramessh', 'Ramaish'], 'सुनीता': ['सुनिता', 'सुनीत'], 'इमरान': ['इमराण', 'इमरां'], 'पिंकी': ['पिंकि', 'पींकी'], 'लक्ष्मी': ['लक्ष्मि', 'लछमी', 'लक्षमी'],
  'गुप्ता': ['गुपता', 'गुप्त'], 'पाटिल': ['पटेल', 'पाटील'], 'पाटील': ['पटेल', 'पाटिल'], 'शर्मा': ['सरमा', 'शरमा'], 'रमेश': ['रमेस'] };
const SPLIT = { Sunita: ['Su nita', 'Suni ta', 'Sun ita'], Imran: ['Im ran', 'in Ram', 'Im Ran'], Pinky: ['Pin ki', 'Pink ee', 'Pin key'], Lakshmi: ['Laksh mi', 'Lak shmi'],
  Gupta: ['Gup ta'], Patil: ['Pa til'], Sharma: ['Shar ma'], Ramesh: ['Ra mesh', 'Ram esh'], 'सुनीता': ['सु नीता', 'सुनी ता'], 'इमरान': ['इम रान', 'इन राम'], 'पिंकी': ['पिन की'],
  'लक्ष्मी': ['लक्ष मी'], 'गुप्ता': ['गुप ता'], 'पाटिल': ['पा टिल'], 'शर्मा': ['शर मा'], 'रमेश': ['र मेश'] };

const NEW = [
  ['Rahul', 'राहुल'], ['Deepak', 'दीपक'], ['Kavita', 'कविता', 1], ['Neha', 'नेहा', 1], ['Manoj', 'मनोज'], ['Pooja', 'पूजा', 1], ['Sonu', 'सोनू'], ['Ankit', 'अंकित'],
  ['Babloo', 'बबलू'], ['Salma', 'सलमा', 1], ['Shabana', 'शबाना', 1], ['Aslam', 'असलम'], ['Javed', 'जावेद'], ['Farhan', 'फरहान'], ['Nawaz', 'नवाज़'], ['Rukhsar', 'रुखसार', 1],
  ['Aslam Khan', 'असलम खान'], ['Gurpreet Singh', 'गुरप्रीत सिंह'], ['Harjeet Kaur', 'हरजीत कौर', 1], ['Jaspal', 'जसपाल'], ['Manpreet', 'मनप्रीत', 1],
  ['Sachin Deshmukh', 'सचिन देशमुख'], ['Prakash Jadhav', 'प्रकाश जाधव'], ['Sneha Kulkarni', 'स्नेहा कुलकर्णी', 1], ['Vaishali', 'वैशाली', 1], ['Ganesh Pawar', 'गणेश पवार'],
  ['Mangesh', 'मंगेश'], ['Sayali', 'सायली', 1], ['Tukaram', 'तुकाराम'], ['Venkatesh', 'वेंकटेश'], ['Murugan', 'मुरुगन'], ['Selvi', 'सेल्वी', 1], ['Manjunath', 'मंजुनाथ'],
  ['Shivanna', 'शिवन्ना'], ['Srinivas', 'श्रीनिवास'], ['Kavya', 'काव्या', 1], ['Padma', 'पद्मा', 1], ['Ravi Kumar', 'रवि कुमार'], ['Subhash Banerjee', 'सुभाष बनर्जी'],
  ['Moumita', 'मौमिता', 1], ['Debashish', 'देबाशीष'], ['Tapan Ghosh', 'तपन घोष'], ['Sourav', 'सौरव'], ['Anjali', 'अंजलि', 1], ['Yusuf', 'यूसुफ'], ['Fatima', 'फातिमा', 1],
  ['Suresh', 'सुरेश'], ['Geeta', 'गीता', 1], ['Raju', 'राजू'], ['Mohan Lal', 'मोहन लाल'], ['Rizwan', 'रिज़वान'], ['Naseem', 'नसीम'], ['Bhavna', 'भावना', 1], ['Hemant', 'हेमंत'],
].map(([name, dev, f]) => {
  const two = name.includes(' ');
  return { name, lat: [name], dev: [dev], isNew: true, two, fuse: !two,
    hon: two ? [] : f ? ['didi', 'ji', 'aunty', 'tai'] : ['bhai', 'ji', 'seth', 'kaka'], devHon: two ? [] : f ? ['दीदी', 'जी'] : ['भाई', 'जी'], enHon: f ? ['madam'] : ['sir'] };
});
{ // a new name that sounds like a customer would make the label a guess
  const known = new Set([...CUSTOMERS.map((c) => personKey(c.name)), ...CUSTOMERS.map((c) => personKey(c.name.split(' ')[0])), personKey('Ramesh'), personKey('Patil'), personKey('Sharma'), personKey('Gupta')]);
  for (const n of NEW) if (known.has(personKey(n.name)) || known.has(personKey(n.name.split(' ')[0]))) throw new Error(`new name ${n.name} collides with a customer`);
}

function chooseName(pool) {
  switch (pool) {
    case 'new': return pick(NEW);
    case 'knownSafe': return pick(KNOWN);
    case 'known': return chance(0.12) ? RAMESH : pick(KNOWN);
    case 'fuse': { const r = rnd(); return r < 0.1 ? RAMESH : r < 0.6 ? pick(KNOWN.filter((k) => k.fuse)) : pick(NEW.filter((k) => k.fuse)); }
    case 'fuseKnown': return chance(0.12) ? RAMESH : pick(KNOWN.filter((k) => k.fuse));
    default: { const r = rnd(); return r < 0.09 ? RAMESH : r < 0.6 ? pick(KNOWN) : pick(NEW); }
  }
}
const SUF_DEV = { la: 'ला', ne: 'ने', kadun: 'कडून', chya: 'च्या', cha: 'चा', che: 'चे', chi: 'ची' };
/** -> { text, base } (base: the surface the noise kinds may misspell) */
function renderName(N, code, suffix) {
  const dev = isDevCode(code);
  if (suffix) {
    const base = dev ? N.dev[0] : N.lat[0];
    if (dev) return { text: base + SUF_DEV[suffix], base };
    return { text: chance(0.3) ? `${base} ${suffix}` : base + suffix, base };
  }
  const base = pick(dev ? N.dev : N.lat);
  const hons = code === 'en' ? N.enHon : dev ? N.devHon : N.hon;
  if (hons.length && chance(0.25)) return { text: `${base} ${pick(hons)}`, base };
  return { text: base, base };
}

/* ------------------------------------------------------------------ */
/* Other slot values                                                   */
/* ------------------------------------------------------------------ */
const UPIW = { hl: ['paytm', 'Paytm', 'PhonePe', 'phone pe', 'GPay', 'Google Pay', 'UPI', 'online', 'gpay'], mx: ['UPI', 'GPay', 'PhonePe', 'Paytm', 'online'],
  en: ['UPI', 'GPay', 'PhonePe', 'Paytm', 'Google Pay'], hd: ['पेटीएम', 'फोनपे', 'फ़ोन पे', 'गूगल पे', 'यूपीआई', 'ऑनलाइन', 'जीपे'], md: ['फोनपे', 'गूगल पे', 'यूपीआय', 'ऑनलाइन', 'पेटीएम'],
  ml: ['phonepe', 'gpay', 'online', 'UPI'] };
// [hl, hd, en, md, unit letters]
const ITEMS = [['cheeni', 'चीनी', 'sugar', 'साखर', 'k'], ['chawal', 'चावल', 'rice', 'तांदूळ', 'k'], ['atta', 'आटा', 'atta', 'पीठ', 'k'], ['tel', 'तेल', 'oil', 'तेल', 'l'],
  ['sabun', 'साबुन', 'soap', 'साबण', 'p'], ['biscuit', 'बिस्किट', 'biscuits', 'बिस्किट', 'p'], ['Maggi', 'मैगी', 'Maggi', 'मॅगी', 'p'], ['dal', 'दाल', 'dal', 'डाळ', 'k'],
  ['doodh', 'दूध', 'milk', 'दूध', 'l'], ['ande', 'अंडे', 'eggs', 'अंडी', 'd'], ['bread', 'ब्रेड', 'bread', 'ब्रेड', 'p'], ['chai patti', 'चाय पत्ती', 'tea powder', 'चहा पावडर', 'p'],
  ['namak', 'नमक', 'salt', 'मीठ', 'p'], ['surf', 'सर्फ', 'detergent', 'सर्फ', 'p'], ['cold drink', 'कोल्ड ड्रिंक', 'cold drink', 'कोल्ड्रिंक', 'b'], ['besan', 'बेसन', 'besan', 'बेसन', 'k'],
  ['poha', 'पोहा', 'poha', 'पोहे', 'k'], ['shampoo', 'शैम्पू', 'shampoo', 'शॅम्पू', 'p']];
const STOCK = [...ITEMS, ['tamatar', 'टमाटर', 'tomatoes', 'टोमॅटो', 'c'], ['pyaaz', 'प्याज', 'onions', 'कांदा', 'g'], ['aloo', 'आलू', 'potatoes', 'बटाटा', 'g'],
  ['cold drink', 'कोल्ड ड्रिंक', 'cold drinks', 'कोल्ड्रिंक', 'x'], ['biscuit', 'बिस्किट', 'biscuits', 'बिस्किट', 'x']];
const UNITS = { k: ['kilo', 'किलो', 'kg', 'किलो'], l: ['litre', 'लीटर', 'litres', 'लिटर'], p: ['packet', 'पैकेट', 'packets', 'पाकीट'], d: ['darjan', 'दर्जन', 'dozen', 'डझन'],
  b: ['bottle', 'बोतल', 'bottles', 'बाटल्या'], c: ['crate', 'क्रेट', 'crates', 'क्रेट'], g: ['bori', 'बोरी', 'bags', 'पोती'], x: ['peti', 'पेटी', 'boxes', 'खोकी'] };
const QTYW = { hl: ['ek', 'do', 'teen', 'char', 'paanch', 'aadha', 'dedh', 'dhai', 'paav', 'das'], hd: ['एक', 'दो', 'तीन', 'चार', 'पांच', 'आधा', 'डेढ़', 'ढाई', 'पाव'],
  md: ['एक', 'दोन', 'तीन', 'अर्धा', 'दीड', 'पाच'], ml: ['ek', 'don', 'teen', 'ardha', 'did'], en: ['one', 'two', 'three', 'half a', 'five'], mx: ['do', 'teen', 'two', 'half'] };
const itemIdx = (code) => (code === 'en' ? 2 : code === 'hd' ? 1 : code === 'md' ? 3 : 0);
const qtyText = (code, I) => {
  const u = UNITS[pick([...I[4]])][itemIdx(code) === 3 ? 3 : itemIdx(code) === 2 ? 2 : itemIdx(code) === 1 ? 1 : 0];
  const q = chance(0.55) ? String(int(1, 12)) : pick(QTYW[code]);
  return `${isDevCode(code) && chance(0.1) && /\d/.test(q) ? devDigits(q) : q} ${u}`;
};
const VENDORS = [['Parle', 'पारले'], ['Amul', 'अमूल'], ['Britannia', 'ब्रिटानिया'], ['Haldiram', 'हल्दीराम'], ['Dabur', 'डाबर'], ['Nestle', 'नेस्ले'], ['ITC', 'आईटीसी'],
  ['Coca Cola', 'कोका कोला'], ['Patanjali', 'पतंजलि'], ['Fortune tel', 'फॉर्च्यून तेल']];
const PER = [
  { key: 'today', hl: ['aaj', 'aaj din bhar me'], hd: ['आज'], md: ['आज'], ml: ['aaj'], en: ['today'], mx: ['today', 'aaj'], ki: ['aaj ki', 'आज की'] },
  { key: 'yesterday', hl: ['kal', 'kal din me'], hd: ['कल'], md: ['काल'], ml: ['kal'], en: ['yesterday'], mx: ['yesterday', 'kal'], ki: ['kal ki', 'कल की'] },
  { key: 'week', hl: ['is hafte', 'is week', 'iss hafte'], hd: ['इस हफ्ते', 'इस हफ़्ते'], md: ['या आठवड्यात'], ml: ['ya aathvadyat'], en: ['this week'], mx: ['this week', 'is week'], ki: ['is hafte ki', 'इस हफ्ते की'] },
  { key: 'month', hl: ['is mahine', 'is month', 'iss mahine'], hd: ['इस महीने'], md: ['या महिन्यात'], ml: ['ya mahinyat'], en: ['this month'], mx: ['this month', 'is month'], ki: ['is mahine ki', 'इस महीने की'] },
];
const CATQ = [
  { key: 'Food delivery', hl: ['zomato', 'swiggy'], hd: ['ज़ोमैटो', 'स्विगी'], en: ['Zomato', 'Swiggy'] },
  { key: 'Travel', hl: ['petrol', 'auto', 'uber'], hd: ['पेट्रोल', 'ऑटो'], en: ['petrol', 'cabs', 'auto'] },
  { key: 'Food', hl: ['khane', 'nashte'], hd: ['खाने'], en: ['food'] },
  { key: 'Health', hl: ['dawai', 'doctor'], hd: ['दवाई', 'डॉक्टर'], en: ['medicine', 'doctor'] },
  { key: 'Bills', hl: ['bijli', 'recharge'], hd: ['बिजली'], en: ['electricity'] },
  { key: 'Groceries', hl: ['sabzi', 'ration', 'doodh'], hd: ['सब्जी', 'राशन', 'दूध'], en: ['vegetables', 'milk'] },
  { key: 'Education', hl: ['school', 'tuition'], hd: ['स्कूल', 'ट्यूशन'], en: ['school', 'tuition'] },
  { key: 'Shopping', hl: ['amazon', 'kapde'], hd: ['कपड़े'], en: ['Amazon', 'clothes'] },
  { key: 'Staff', hl: ['kaamwali', 'driver'], hd: ['कामवाली', 'ड्राइवर'], en: ['the maid', 'the driver'] },
];

/* ------------------------------------------------------------------ */
/* Phone numbers                                                       */
/* ------------------------------------------------------------------ */
function phoneDigits() { return String(int(6, 9)) + Array.from({ length: 9 }, () => int(0, 9)).join(''); }
function phoneClean(d) {
  return pick([d, `${d.slice(0, 5)} ${d.slice(5)}`, `${d.slice(0, 5)} ${d.slice(5)}`, `+91 ${d.slice(0, 5)} ${d.slice(5)}`, `+91${d}`, `${d.slice(0, 5)}-${d.slice(5)}`,
    `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`, `0${d}`]);
}
/** Pauses while saying it: "98 06 834512", "98 98 98 98 98", "9 8 7 6 ..." */
function phonePauses(d) {
  return pick([`${d.slice(0, 2)} ${d.slice(2, 4)} ${d.slice(4)}`, d.match(/../g).join(' '), d.split('').join(' '), `${d.slice(0, 4)} ${d.slice(4)}`,
    `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`, `${d.slice(0, 5)} ${d.slice(5, 8)} ${d.slice(8)}`, `${d.slice(0, 1)} ${d.slice(1, 5)} ${d.slice(5)}`]);
}
const DW = {
  en: ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'], hl: ['shunya', 'ek', 'do', 'teen', 'char', 'paanch', 'chhe', 'saat', 'aath', 'nau'],
  hd: ['शून्य', 'एक', 'दो', 'तीन', 'चार', 'पांच', 'छह', 'सात', 'आठ', 'नौ'], md: ['शून्य', 'एक', 'दोन', 'तीन', 'चार', 'पाच', 'सहा', 'सात', 'आठ', 'नऊ'],
  ml: ['shunya', 'ek', 'don', 'teen', 'char', 'pach', 'saha', 'saat', 'aath', 'nau'],
};
/** Digits said one by one, with "double" / "triple" and "oh" in English, "zero" in Hinglish. */
function spokenDigits(d, code, { allowDouble = true } = {}) {
  const lang = code === 'mx' ? pick(['en', 'hl']) : code;
  const W = DW[lang] || DW.en;
  const zero = () => (lang === 'en' ? pick(['zero', 'zero', 'oh']) : lang === 'hl' ? pick(['shunya', 'zero']) : lang === 'hd' ? pick(['शून्य', 'जीरो']) : W[0]);
  const word = (c) => (c === '0' ? zero() : W[+c]);
  const out = [];
  for (let i = 0; i < d.length;) {
    let j = i; while (j < d.length && d[j] === d[i]) j++;
    const run = j - i;
    if (allowDouble && lang === 'en' && run >= 2 && chance(0.7)) {
      let k = run;
      while (k >= 2) { if (k >= 3 && chance(0.5)) { out.push(`triple ${word(d[i])}`); k -= 3; } else { out.push(`double ${word(d[i])}`); k -= 2; } }
      if (k === 1) out.push(word(d[i]));
    } else for (let k = 0; k < run; k++) out.push(word(d[i]));
    i = j;
  }
  return out.join(' ');
}
function phoneSpoken(d, code) {
  const r = rnd();
  if (r < 0.15) return `${d.slice(0, 5)} ${spokenDigits(d.slice(5), code)}`; // half digits, half words
  if (r < 0.25 && code !== 'hd' && code !== 'md') return `${spokenDigits(d.slice(0, 5), 'en')} ${spokenDigits(d.slice(5), 'en')}`;
  return spokenDigits(d, code);
}

/* ------------------------------------------------------------------ */
/* Clean variety: words people put before / after the entry           */
/* ------------------------------------------------------------------ */
const MODS = {
  money: {
    hl: { pre: ['abhi', 'bhaiya', 'suno', 'Bolo', 'dekho', 'achha', 'chalo', 'entry karo,', 'note karo,', 'ok', 'thoda dhyan do,', 'subah', 'dopahar ko', 'abhi abhi', 'haan toh'],
      post: ['please', 'bhai', 'jaldi', 'abhi', 'ok', 'theek hai', 'bas', 'yaad rakhna', 'samjhe', 'haan', 'note kar lo'] },
    hd: { pre: ['अभी', 'भैया', 'सुनो', 'देखो', 'अच्छा', 'चलो', 'नोट करो,', 'सुबह', 'अभी अभी', 'हाँ तो'], post: ['प्लीज़', 'भाई', 'जल्दी', 'बस', 'ठीक है', 'याद रखना', 'नोट कर लो'] },
    md: { pre: ['आत्ता', 'ऐका', 'बघा', 'बरं', 'नोंद करा,', 'सकाळी', 'आत्ताच'], post: ['बरं का', 'लगेच', 'बस', 'ठीक आहे', 'नोंद करा'] },
    ml: { pre: ['aatta', 'aika', 'bagha', 'bara', 'nond kara,', 'sakali'], post: ['bara ka', 'lagech', 'theek aahe', 'nond kara'] },
    en: { pre: ['Okay', 'Please note', 'Hey Bolo', 'Just now', 'So', 'Listen', 'Note this,', 'This morning'], post: ['please', 'thanks', 'okay', 'note it', 'thank you'] },
    mx: { pre: ['ok', 'bhaiya', 'Bolo', 'please', 'just now', 'abhi', 'listen', 'note karo,'], post: ['please', 'ok', 'bhai', 'thanks', 'note kar lo', 'theek hai'] },
  },
  plain: { // commands and questions: no time words
    hl: { pre: ['bhaiya', 'suno', 'Bolo', 'achha', 'zara', 'ek kaam karo,', 'haan'], post: ['please', 'bhai', 'jaldi', 'zara'] },
    hd: { pre: ['भैया', 'सुनो', 'ज़रा', 'अच्छा'], post: ['प्लीज़', 'भाई', 'जल्दी'] },
    md: { pre: ['ऐका', 'जरा', 'बरं'], post: ['जरा', 'लगेच'] }, ml: { pre: ['aika', 'jara'], post: ['jara', 'lagech'] },
    en: { pre: ['Okay', 'Hey Bolo', 'Please', 'So'], post: ['please', 'thanks'] }, mx: { pre: ['ok', 'Bolo', 'please'], post: ['please', 'jaldi'] },
  },
};

/* ------------------------------------------------------------------ */
/* Frames                                                              */
/* ------------------------------------------------------------------ */
// F(group, book, code, act, texts, opt). code: hl hinglish, hd hindi, md marathi (Devanagari), ml marathi (Latin), en english, mx mixed.
// Slots: {N} {N:la|ne|kadun|chya|cha|che|chi} {N1} {N2} {A} {A1} {A2} {A3} {C} {U} {T} {MU} {I} {SI} {Q} {V} {P} {PER} {PERki} {CAT} {D} {X} (correction word)
//        {X1} {X2} {X3} (ghar items) {H} (hour) {DD} (vague days) {TAR} (date) {QQ} (vague qty)
const TEMPLATES = [];
function F(group, book, code, act, texts, opt = {}) {
  for (const text of texts) {
    const n = TEMPLATES.filter((x) => x.group === group && x.code === code).length;
    TEMPLATES.push({ id: `${group}.${code}.${n}`, group, book, code, act, text, mods: 'money', ...opt });
  }
}
const LANG = { hl: 'hinglish', hd: 'hindi', md: 'marathi', ml: 'marathi', en: 'english', mx: 'mixed' };
const upi = { mode: 'upi' }, cash = { mode: 'cash' };
const askAny = [{ type: 'ask' }], askAmt = [{ type: 'ask', question: 'amount' }], askNoAmt = [{ type: 'ask', amount: null }];
const splitOf = (c, u) => ({ mode: 'split', splits: [{ mode: 'cash', amount: c }, { mode: 'upi', amount: u }] });

const cr = (v) => S('credit_given', v.A, v.N.name);
const pay = (mode) => (v) => S('payment_received', v.A, v.N.name, mode ? { mode } : {});
const sale = (mode) => (v) => S('sale', v.A, null, mode ? { mode } : {});
const buy = (mode) => (v) => S('purchase', v.A, null, mode ? { mode } : {});
const spend = (v) => S('expense', v.A, null);
const gspend = (cat) => (v) => S('expense', v.A, null, cat ? { category: cat } : {});

/* ---- udhaar given ---- */
F('credit', 'dukaan', 'hl', cr, ['{N} ko {A} udhaar diya', '{N} ko {A} ka udhaar', '{N} ka {A} udhaar me likh do', '{N} ke naam pe {A} likho', '{N} ke khate me {A} jod do',
  '{N} ko {A} ka saman diya udhaar me', '{N} ne {A} ka maal udhaar pe liya', '{N} ka {A} baaki likh do', 'udhaar likho {N} {A}', '{N} ke hisaab me {A} chadhao',
  '{N} ko {A} ke {I} udhaar diye', '{N} ko {Q} {I} diya, {A} udhaar', '{N} ne {Q} {I} liya {A} ka, khate me likho', '{N} ka {A} khate me daal do',
  '{N} ko {A} ka saaman diya, paisa baad me dega', '{N} {A} udhaar', '{N} ke {A} udhaar', '{N} ka {A} udhar likh lo', '{N} ke khate me {A} aur badha do',
  '{N} ko {A} ka saman diya, khate me likh do', '{N} ka khata: {A} udhaar', '{N} ko udhaar {A}']);
F('credit', 'dukaan', 'hd', cr, ['{N} को {A} उधार दिया', '{N} को {A} का उधार', '{N} के खाते में {A} जोड़ दो', '{N} के नाम {A} लिखो', '{N} ने {A} का सामान उधार लिया',
  '{N} का {A} बाकी लिख दो', 'उधार लिखो {N} {A}', '{N} को {Q} {I} दिया, {A} उधार', '{N} को {A} के {I} उधार दिए', '{N} का {A} खाते में डाल दो', '{N} {A} उधार',
  '{N} के हिसाब में {A} चढ़ाओ', '{N} को {A} का माल दिया, पैसे बाद में देंगे', '{N} के खाते में {A} और लिख दो']);
F('credit', 'dukaan', 'md', cr, ['{N:la} {A} उधार दिले', '{N:la} {A} ची उधारी दिली', '{N:chya} खात्यावर {A} लिहा', '{N:chya} नावावर {A} लिहून ठेवा',
  '{N:la} {A} चे सामान उधारीवर दिले', '{N:chya} खात्यात {A} टाका', '{N:la} {Q} {I} दिली, {A} उधार'], { names: 'fuse' });
F('credit', 'dukaan', 'ml', cr, ['{N:la} {A} udhar dile', '{N:la} {A} udhari dili', '{N:chya} khatyavar {A} liha', '{N:chya} navavar {A} lihun theva',
  '{N:la} {A} cha maal udharit dila'], { names: 'fuse' });
F('credit', 'dukaan', 'en', cr, ['Gave {A} credit to {N}', '{N} took {A} on credit', "Write {A} in {N}'s account", "Put {A} on {N}'s tab", '{N} bought goods for {A} on credit',
  'Add {A} udhaar for {N}', '{N} owes {A} more', 'Give {N} {A} credit', 'Note {A} credit for {N}', "Add {A} to {N}'s khata", '{N} took {Q} {I} worth {A} on credit']);
F('credit', 'dukaan', 'mx', cr, ['{N} ko {A} rupees credit de diya', '{N} ka {A} credit me likho', '{N} ne {A} ka goods credit pe liya', '{N} ke account me {A} add karo',
  '{N} ka {A} credit entry karo', '{N} ko {A} ka saman diya on credit', '{N} ko {A} ka udhaar diya, payment later']);
F('credit', 'dukaan', 'ml', cr, ['{N:la} {A} credit dila', '{N:chya} account la {A} add kara'], { names: 'fuse' });

/* ---- payments received ---- */
F('payment', 'dukaan', 'hl', pay(), ['{N} ne {A} diye', '{N} ne {A} de diye', '{N} se {A} aaye', '{N} se {A} mil gaye', '{N} ne {A} chuka diye', '{N} ne {A} wapas kiye',
  '{N} ne udhaar ke {A} lautaye', '{N} ki taraf se {A} aaye', '{N} ke {A} aa gaye', '{N} ne {A} jama kar diye', '{N} se {A} vasool hue', '{N} ne {A} lauta diye',
  '{N} ne purane hisaab ke {A} diye', '{N} se {A} wasool kiye', '{N} ne apne khate me {A} jama kiye']);
F('payment', 'dukaan', 'hl', pay('upi'), ['{N} ne {A} {MU} kiye', '{N} ne {MU} pe {A} bheje', '{N} ka {A} {MU} se aaya', '{N} se {MU} me {A} aaye', '{N} ne {A} ka {MU} kiya',
  '{MU} pe {N} ke {A} aaye']);
F('payment', 'dukaan', 'hl', pay('cash'), ['{N} ne {A} cash diye', '{N} se {A} nakad mile', '{N} ne {A} cash me lautaye', '{N} ke {A} cash aaye']);
F('payment', 'dukaan', 'hd', pay(), ['{N} ने {A} दिए', '{N} ने {A} लौटाए', '{N} से {A} आए', '{N} से {A} मिल गए', '{N} ने {A} चुका दिए', '{N} ने {A} वापस किए',
  '{N} के {A} आ गए', '{N} ने {A} जमा कर दिए', '{N} की तरफ से {A} आए', '{N} ने उधार के {A} लौटाए']);
F('payment', 'dukaan', 'hd', pay('upi'), ['{N} ने {A} {MU} किए', '{N} ने {MU} से {A} भेजे', '{N} का {A} {MU} से आया']);
F('payment', 'dukaan', 'hd', pay('cash'), ['{N} ने {A} नकद दिए', '{N} से {A} कैश मिले']);
F('payment', 'dukaan', 'md', pay(), ['{N:ne} {A} दिले', '{N:kadun} {A} मिळाले', '{N:ne} {A} परत केले', '{N:kadun} {A} आले', '{N:ne} {A} जमा केले', '{N:ne} उधारीचे {A} फेडले'], { names: 'fuse' });
F('payment', 'dukaan', 'md', pay('upi'), ['{N:ne} {A} {MU} केले', '{N:ne} {MU} वर {A} पाठवले'], { names: 'fuse' });
F('payment', 'dukaan', 'md', pay('cash'), ['{N:ne} {A} रोख दिले'], { names: 'fuse' });
F('payment', 'dukaan', 'ml', pay(), ['{N:ne} {A} dile', '{N:kadun} {A} milale', '{N:ne} {A} parat kele', '{N:kadun} {A} aale'], { names: 'fuse' });
F('payment', 'dukaan', 'ml', pay('upi'), ['{N:ne} {A} {MU} kele'], { names: 'fuse' });
F('payment', 'dukaan', 'en', pay(), ['{N} paid {A}', '{N} paid back {A}', 'Got {A} from {N}', 'Received {A} from {N}', '{N} settled {A}', '{N} gave me {A}', '{N} returned {A}',
  '{N} cleared {A} of the dues']);
F('payment', 'dukaan', 'en', pay('upi'), ['{N} paid {A} via {MU}', '{N} sent {A} on {MU}', 'Got {A} from {N} through {MU}']);
F('payment', 'dukaan', 'en', pay('cash'), ['{N} paid {A} in cash', 'Received {A} cash from {N}']);
F('payment', 'dukaan', 'mx', pay(), ['{N} ne {A} ka payment kar diya', '{N} ne {A} pay kiya', '{N} ka {A} payment aa gaya', '{N} paid {A} rupaye', '{N} ne {A} return kiye']);
F('payment', 'dukaan', 'mx', pay('upi'), ['{N} ne {A} online transfer kiya', '{N} ne {A} {MU} pe send kiye', '{N} ka {A} UPI payment receive hua']);
F('payment', 'dukaan', 'mx', pay('cash'), ['{N} ne {A} cash me pay kiya']);

/* ---- sales ---- */
F('sale', 'dukaan', 'hl', sale(), ['aaj {A} ki bikri hui', '{A} ka maal bik gaya', 'abhi {A} ka saman becha', 'ek grahak ne {A} ka saaman kharida', '{Q} {I} {A} me becha',
  '{I} becha {A} ka', 'dopahar tak {A} ki sale', 'aaj kul bikri {A} rahi', 'bikri likho {A}', '{A} ki sale likh do', 'counter pe {A} ki bikri hui', '{Q} {I} {A} ka bika',
  'ek customer ne {A} ka saman liya', 'shaam tak {A} ka dhandha hua']);
F('sale', 'dukaan', 'hl', sale('upi'), ['{A} ka saman {MU} pe becha', 'ek customer ne {MU} se {A} diye saman ke', '{A} ki bikri {MU} se', '{Q} {I} {A} me becha, {MU} se paise aaye']);
F('sale', 'dukaan', 'hl', sale('cash'), ['{A} ka maal nakad becha', '{A} ki bikri cash me hui', '{Q} {I} {A} me becha cash']);
F('sale', 'dukaan', 'hd', sale(), ['आज {A} की बिक्री हुई', '{A} का माल बिका', 'अभी {A} का सामान बेचा', 'एक ग्राहक ने {A} का सामान खरीदा', '{Q} {I} {A} में बेचा',
  'बिक्री लिखो {A}', 'आज कुल बिक्री {A} रही', 'शाम तक {A} का धंधा हुआ']);
F('sale', 'dukaan', 'hd', sale('upi'), ['{A} की बिक्री {MU} से हुई', 'ग्राहक ने {A} का सामान लिया {MU} से']);
F('sale', 'dukaan', 'hd', sale('cash'), ['{A} का माल नकद बेचा', '{A} की बिक्री कैश में हुई']);
F('sale', 'dukaan', 'md', sale(), ['आज {A} ची विक्री झाली', '{A} चा माल विकला', 'आज {A} चा धंदा झाला', 'आज एकूण विक्री {A}', 'एका गिऱ्हाईकाने {A} चे सामान घेतले', '{Q} {I} {A} ला विकली']);
F('sale', 'dukaan', 'md', sale('upi'), ['{A} ची विक्री {MU} वर झाली']);
F('sale', 'dukaan', 'ml', sale(), ['aaj {A} chi vikri jhali', '{A} cha maal vikla', 'aaj {A} cha dhanda jhala']);
F('sale', 'dukaan', 'en', sale(), ['Sold goods for {A}', "Today's sales {A}", 'Sale of {A}', 'Sold {Q} {I} for {A}', 'Total sales today {A}', 'Customer bought items worth {A}', 'Made a sale of {A}']);
F('sale', 'dukaan', 'en', sale('upi'), ['Sold for {A} on {MU}', 'Sale {A} paid by {MU}']);
F('sale', 'dukaan', 'en', sale('cash'), ['Cash sale of {A}', 'Sold goods worth {A} for cash']);
F('sale', 'dukaan', 'mx', sale(), ['aaj total sale {A} hui', 'aaj ka sale {A} ho gaya', 'customer ne {A} ka purchase kiya', 'counter sale {A}', 'today bikri {A}', '{Q} {I} sold {A} me']);
F('sale', 'dukaan', 'mx', sale('upi'), ['{A} ka sale UPI pe hua', 'customer ne {A} GPay kiya saman ke liye']);

/* ---- sales split cash / UPI, and payments split ---- */
const splitSale = (v) => S('sale', v.C + v.U, null, splitOf(v.C, v.U));
F('sale_split', 'dukaan', 'hl', splitSale, ['{C} cash aur {U} {MU}, total {T} ki bikri', 'aaj bikri {C} cash {U} online', 'aaj ki sale {T}, usme {C} cash aur {U} {MU}',
  'bikri hui {C} nakad aur {U} {MU} se', '{U} {MU} aur {C} cash aaye bikri ke', 'aaj {T} ka dhandha, {C} galle me aur {U} {MU} pe']);
F('sale_split', 'dukaan', 'hd', splitSale, ['आज {T} की बिक्री, {C} नकद और {U} {MU}', '{C} कैश और {U} {MU} से बिक्री हुई', 'बिक्री {U} {MU} और {C} कैश']);
F('sale_split', 'dukaan', 'md', splitSale, ['आज {T} ची विक्री, {C} रोख आणि {U} {MU}']);
F('sale_split', 'dukaan', 'en', splitSale, ['Sales {T}: {C} cash, {U} {MU}', 'Today {C} cash sale and {U} UPI sale', 'Sold {T} worth, {U} on {MU} and {C} in cash']);
F('sale_split', 'dukaan', 'mx', splitSale, ['total sale {T}, {C} cash aur {U} UPI', 'aaj {C} cash and {U} online sale hua']);
const splitPay = (v) => S('payment_received', v.C + v.U, v.N.name, splitOf(v.C, v.U));
F('payment_split', 'dukaan', 'hl', splitPay, ['{N} ne {T} diye, {C} cash {U} {MU}', '{N} ne {C} cash aur {U} {MU} se diye', '{N} se {T} mile, {U} {MU} aur {C} nakad'], { names: 'knownSafe' });
F('payment_split', 'dukaan', 'hd', splitPay, ['{N} ने {T} दिए, {C} नकद और {U} {MU}'], { names: 'knownSafe' });
F('payment_split', 'dukaan', 'en', splitPay, ['{N} paid {T}, {C} in cash and {U} on {MU}'], { names: 'knownSafe' });

/* ---- several items, one entry ---- */
const multiCr = (v) => S('credit_given', v.A1 + v.A2, v.N.name);
F('multi_item', 'dukaan', 'hl', multiCr, ['{N} ko {A1} ka {I} aur {A2} ki {I2} udhaar di', '{N} ka {I} {A1} aur {I2} {A2}, udhaar likho', '{N} ne {I} {A1} ka aur {I2} {A2} ka udhaar liya']);
F('multi_item', 'dukaan', 'hd', multiCr, ['{N} को {A1} का {I} और {A2} की {I2} उधार दी', '{N} का {I} {A1} और {I2} {A2}, उधार लिखो']);
F('multi_item', 'dukaan', 'en', multiCr, ['{N} took {I} for {A1} and {I2} for {A2} on credit']);
const multiSale = (v) => S('sale', v.A1 + v.A2, null);
F('multi_item', 'dukaan', 'hl', multiSale, ['{I} {A1} ka aur {I2} {A2} ka becha', '{Q} {I} {A1} me aur {I2} {A2} me bika']);
F('multi_item', 'dukaan', 'hd', multiSale, ['{I} {A1} का और {I2} {A2} की बेची']);
F('multi_item', 'dukaan', 'en', multiSale, ['Sold {I} for {A1} and {I2} for {A2}']);

/* ---- purchases and suppliers ---- */
F('purchase', 'dukaan', 'hl', buy(), ['mandi se {A} ka maal laya', 'wholesale se {A} ka saman liya', '{Q} {SI} {A} me kharida', '{A} ka stock aaya', 'maal kharida {A} ka',
  'dealer se {A} ka maal mangaya', '{SI} ki {Q} {A} me li', 'market se {A} ka saman bhara', 'stock ke liye {A} ka maal liya']);
F('purchase', 'dukaan', 'hl', buy('upi'), ['mandi se {A} ka maal liya, {MU} se payment']);
F('purchase', 'dukaan', 'hd', buy(), ['मंडी से {A} का माल लाया', '{Q} {SI} {A} में खरीदा', 'होलसेल से {A} का सामान लिया', '{A} का स्टॉक आया', 'डीलर से {A} का माल मंगाया']);
F('purchase', 'dukaan', 'md', buy(), ['मार्केटमधून {A} चा माल आणला', '{Q} {SI} {A} ला घेतले', 'होलसेलमधून {A} चा माल घेतला']);
F('purchase', 'dukaan', 'ml', buy(), ['market madhun {A} cha maal aanla', 'wholesale madhun {A} cha maal ghetla']);
F('purchase', 'dukaan', 'en', buy(), ['Bought stock worth {A}', 'Purchased {Q} {SI} for {A}', 'Bought goods from the wholesaler for {A}', 'New stock came for {A}']);
F('purchase', 'dukaan', 'mx', buy(), ['wholesale se {A} ka stock purchase kiya', 'mandi se {A} ka maal buy kiya', 'new stock {A} ka aaya']);
F('supplier', 'dukaan', 'hl', buy(), ['{V} wale ko {A} diye', '{V} agency ko {A} ka payment kiya', 'supplier ka {A} chuka diya', '{V} ke salesman ko {A} diye', 'distributor ko {A} de diye']);
F('supplier', 'dukaan', 'hl', buy('upi'), ['{V} wale ko {A} {MU} kiye', 'supplier ko {A} {MU} se bheje']);
F('supplier', 'dukaan', 'hd', buy(), ['{V} वाले को {A} दिए', 'सप्लायर को {A} का पेमेंट किया', '{V} एजेंसी को {A} भेजे']);
F('supplier', 'dukaan', 'md', buy(), ['{V} वाल्याला {A} दिले', 'सप्लायरला {A} दिले']);
F('supplier', 'dukaan', 'en', buy(), ['Paid {A} to the {V} distributor', 'Paid the supplier {A}', 'Gave {A} to the {V} salesman']);
F('supplier', 'dukaan', 'mx', buy(), ['{V} distributor ko {A} payment kiya', 'supplier ko {A} pay kar diye']);

/* ---- shop expenses and staff ---- */
F('shop_expense', 'dukaan', 'hl', spend, ['dukaan ka bijli ka bill {A} bhara', 'dukaan ka bhada {A} diya', 'dukaan ka kiraya {A} bhara', 'chai wale ko {A} diye', 'auto ka {A} laga maal lane me',
  'safai wali ko {A} diye', 'marammat pe {A} kharch hue', 'mistri ko {A} diye', 'transport kharcha {A}', 'tempo bhada {A} diya', 'chai paani {A}', 'dukaan ki light ka bill {A}']);
F('shop_expense', 'dukaan', 'hd', spend, ['दुकान का बिजली बिल {A} भरा', 'दुकान का किराया {A} दिया', 'चाय वाले को {A} दिए', 'मरम्मत पर {A} खर्च हुए', 'टेम्पो भाड़ा {A} दिया']);
F('shop_expense', 'dukaan', 'md', spend, ['दुकानाचे भाडे {A} दिले', 'लाईट बिल {A} भरले', 'चहावाल्याला {A} दिले', 'टेम्पो भाडे {A} दिले']);
F('shop_expense', 'dukaan', 'ml', spend, ['dukanache bhade {A} dile', 'light bill {A} bharle']);
F('shop_expense', 'dukaan', 'en', spend, ['Paid shop rent {A}', 'Shop electricity bill {A}', 'Spent {A} on repairs', 'Paid {A} for transport', 'Tea and snacks for the shop {A}']);
F('shop_expense', 'dukaan', 'mx', spend, ['shop ka rent {A} pay kiya', 'electricity bill {A} bhara dukaan ka', 'repair me {A} spend hue']);
F('staff_pay', 'dukaan', 'hl', spend, ['helper ko {A} diye', 'ladke ki pagaar {A} di', 'staff ko {A} salary di', 'karigar ko {A} mazdoori di', 'chhotu ko {A} tankhwah di', 'naukar ko {A} pagaar di']);
F('staff_pay', 'dukaan', 'hd', spend, ['हेल्पर को {A} दिए', 'लड़के की पगार {A} दी', 'कारीगर को {A} मज़दूरी दी', 'चौकीदार को {A} तनख्वाह दी']);
F('staff_pay', 'dukaan', 'md', spend, ['कामगाराला {A} पगार दिला', 'पोऱ्याला {A} पगार दिला']);
F('staff_pay', 'dukaan', 'en', spend, ['Paid the helper {A}', 'Staff salary {A}', 'Gave {A} wages to the shop boy']);
F('staff_pay', 'dukaan', 'mx', spend, ['helper ki salary {A} pay ki', 'staff ko {A} wages diye']);

/* ---- household (Ghar mode) ---- */
const GHAR = {
  Food: { hl: ['{A} ke momos khaye', 'bahar khana khaya {A} ka', 'chai nashta {A}', 'dosa idli pe {A} gaye', 'vada pav {A}', 'samose {A} ke', 'biryani {A} ki khayi', 'pizza khaya {A} ka'],
    hd: ['{A} के मोमोज खाए', 'बाहर खाना खाया {A} का', 'चाय नाश्ता {A}', 'समोसे {A} के', 'बिरयानी {A} की खाई'], md: ['{A} चे मोमोज खाल्ले', 'वडापाव {A} चा', 'चहा नाश्ता {A}'],
    ml: ['{A} che momos khalle', 'vadapav {A} cha'], en: ['Spent {A} on lunch', 'Dinner outside {A}', 'Momos {A}', 'Breakfast {A}', 'Pizza {A}'], mx: ['lunch pe {A} kharch kiye', 'dinner {A} ka hua', 'breakfast {A} ka'] },
  'Food delivery': { hl: ['zomato pe {A} gaye', 'swiggy se {A} ka khana mangaya', 'zomato order {A}', 'swiggy pe {A} ka order'], hd: ['ज़ोमैटो पे {A} गए', 'स्विगी से {A} का खाना मंगाया'],
    md: ['झोमॅटोवर {A} गेले', 'स्विगीवरून {A} चं जेवण मागवलं'], ml: ['zomato var {A} gele', 'swiggy varun {A} cha order'], en: ['Ordered from Zomato for {A}', 'Swiggy order {A}', 'Zomato {A}'],
    mx: ['zomato pe {A} ka order kiya', 'swiggy delivery {A}'] },
  Travel: { hl: ['petrol {A} ka dalwaya', 'petrol bharwaya {A}', 'auto ke {A} diye', 'uber ke {A} lage', 'ola ka {A} hua', 'bus ticket {A}', 'train ticket {A} ki li', 'parking ke {A}', 'toll {A} kata'],
    hd: ['पेट्रोल {A} का डलवाया', 'ऑटो के {A} दिए', 'ओला के {A}', 'बस टिकट {A}', 'पार्किंग के {A}'], md: ['पेट्रोल {A} चे भरले', 'रिक्षाला {A} दिले', 'बस तिकीट {A}'],
    ml: ['petrol {A} che bharle', 'rickshaw la {A} dile'], en: ['Petrol {A}', 'Auto fare {A}', 'Uber ride {A}', 'Cab {A}', 'Train ticket {A}', 'Parking {A}'], mx: ['petrol fill kiya {A} ka', 'cab ka fare {A}', 'uber ride {A} ki'] },
  Bills: { hl: ['bijli ka bill {A} bhara', 'light bill {A}', 'mobile recharge {A} kiya', 'wifi ka bill {A}', 'gas cylinder {A} ka', 'kiraya {A} diya', 'ghar ka rent {A}', 'DTH recharge {A}'],
    hd: ['बिजली का बिल {A} भरा', 'मोबाइल रिचार्ज {A}', 'गैस सिलेंडर {A} का', 'किराया {A} दिया', 'वाईफाई का बिल {A}'], md: ['लाईट बिल {A} भरले', 'घरभाडे {A} दिले', 'मोबाईल रिचार्ज {A}'],
    ml: ['light bill {A} bharla', 'ghar bhade {A} dile', 'recharge {A} kela'], en: ['Electricity bill {A}', 'Paid rent {A}', 'Mobile recharge {A}', 'Wifi bill {A}', 'Gas cylinder {A}'],
    mx: ['electricity bill {A} pay kiya', 'rent {A} transfer kiya', 'recharge {A} ka kiya'] },
  Groceries: { hl: ['sabzi {A} ki li', 'doodh wale ko {A} diye', 'ration {A} ka aaya', 'kirana {A} ka', 'bhaji {A} ki'], hd: ['सब्जी {A} की ली', 'दूध वाले को {A} दिए', 'राशन {A} का आया', 'किराना {A} का'],
    md: ['भाजी {A} ची घेतली', 'दूधवाल्याला {A} दिले', 'किराणा {A} चा आणला'], ml: ['bhaji {A} chi ghetli', 'kirana {A} cha aanla'], en: ['Vegetables {A}', 'Groceries {A}', 'Bought vegetables for {A}', 'Ration {A}'],
    mx: ['grocery {A} ki li', 'vegetables {A} ki li'] },
  Health: { hl: ['dawai {A} ki li', 'doctor ki fees {A}', 'chemist pe {A} gaye', 'blood test {A} ka hua', 'hospital me {A} lage'], hd: ['दवाई {A} की ली', 'डॉक्टर की फीस {A}', 'अस्पताल में {A} लगे'],
    md: ['औषध {A} चे घेतले', 'डॉक्टरची फी {A}'], ml: ['aushadh {A} che ghetle', 'doctor chi fee {A}'], en: ['Medicine {A}', 'Doctor fees {A}', 'Paid {A} at the chemist', 'Blood test {A}'],
    mx: ['medicine {A} ki li', 'doctor visit {A} ka'] },
  Education: { hl: ['school fees {A} bhari', 'tuition fees {A} di', 'coaching ki fees {A}', 'kitabe {A} ki li'], hd: ['स्कूल फीस {A} भरी', 'ट्यूशन फीस {A} दी', 'किताबें {A} की लीं'],
    md: ['शाळेची फी {A} भरली', 'क्लासची फी {A} दिली'], ml: ['shalechi fee {A} bharli'], en: ['School fees {A}', 'Tuition fees {A}', 'Books {A}'], mx: ['school fees {A} pay ki', 'tuition ke {A} diye'] },
  Shopping: { hl: ['amazon se {A} ka order', 'flipkart pe {A} gaye', 'kapde {A} ke liye', 'shoes {A} ke', 'saree {A} ki li'], hd: ['कपड़े {A} के लिए', 'साड़ी {A} की ली'],
    md: ['कपडे {A} चे घेतले'], ml: ['kapde {A} che ghetle'], en: ['Amazon order {A}', 'Bought clothes for {A}', 'Shoes {A}'], mx: ['amazon shopping {A} ki'] },
  Staff: { hl: ['kaamwali ko {A} diye', 'driver ki salary {A}', 'maid ko {A} diye', 'kaamwali bai ki pagaar {A}'], hd: ['कामवाली को {A} दिए', 'ड्राइवर की तनख्वाह {A}'],
    md: ['कामवाल्या बाईला {A} पगार दिला', 'ड्रायव्हरला {A} दिले'], ml: ['kamwali bai la {A} pagar dila'], en: ['Paid the maid {A}', 'Driver salary {A}'], mx: ['maid ki salary {A} di'] },
  Family: { hl: ['mummy ko {A} bheje', 'papa ko {A} diye', 'behen ko {A} bheje', 'bete ko {A} pocket money di'], hd: ['मम्मी को {A} भेजे', 'पापा को {A} दिए', 'बहन को {A} भेजे'],
    md: ['आईला {A} पाठवले', 'बाबांना {A} दिले'], ml: ['aai la {A} pathavle'], en: ['Sent {A} to mom', 'Gave {A} to papa'], mx: ['mummy ko {A} transfer kiye', 'papa ko {A} send kiye'] },
};
const GPOOL = { Food: 'small', 'Food delivery': 'small', Travel: 'small', Groceries: 'small', Health: 'expense', Staff: 'staff', Family: 'ghar', Bills: 'expense', Education: 'ghar', Shopping: 'expense' };
for (const [cat, byCode] of Object.entries(GHAR)) for (const [code, texts] of Object.entries(byCode)) F('ghar_spend', 'ghar', code, gspend(cat), texts, { pool: GPOOL[cat] });
F('ghar_spend', 'ghar', 'hl', gspend(null), ['EMI {A} kati', 'kharcha {A} hua', 'aaj {A} kharch ho gaye', 'gift {A} ka liya', 'mandir me {A} chadhaye'], { pool: 'ghar' });
F('ghar_spend', 'ghar', 'en', gspend(null), ['Spent {A} today', 'EMI {A} deducted'], { pool: 'ghar' });
const GITEM = { hl: ['sabzi', 'doodh', 'auto', 'chai', 'petrol', 'recharge', 'dawai', 'momos', 'bread', 'ande', 'parking', 'samosa'], hd: ['सब्जी', 'दूध', 'ऑटो', 'चाय', 'पेट्रोल', 'दवाई', 'ब्रेड', 'अंडे'],
  md: ['भाजी', 'दूध', 'रिक्षा', 'चहा', 'पेट्रोल'], ml: ['bhaji', 'doodh', 'rickshaw', 'chaha', 'petrol'], en: ['vegetables', 'milk', 'auto', 'tea', 'petrol', 'medicine', 'bread', 'eggs'],
  mx: ['sabzi', 'milk', 'auto', 'chai', 'petrol', 'medicine', 'bread', 'parking'] };
const gmulti = (v) => S('expense', v.A1 + v.A2 + (v.A3 || 0), null);
F('ghar_multi', 'ghar', 'hl', gmulti, ['{X1} {A1} aur {X2} {A2}', '{X1} ke {A1}, {X2} ke {A2}', '{A1} ka {X1} aur {A2} ka {X2}', '{X1} {A1}, {X2} {A2}, {X3} {A3}', 'aaj {X1} pe {A1} aur {X2} pe {A2} gaye'], { pool: 'small' });
F('ghar_multi', 'ghar', 'hd', gmulti, ['{X1} {A1} और {X2} {A2}', '{X1} के {A1}, {X2} के {A2}', '{A1} का {X1} और {A2} का {X2}'], { pool: 'small' });
F('ghar_multi', 'ghar', 'md', gmulti, ['{X1} {A1} आणि {X2} {A2}', '{X1} {A1}, {X2} {A2}'], { pool: 'small' });
F('ghar_multi', 'ghar', 'ml', gmulti, ['{X1} {A1} ani {X2} {A2}'], { pool: 'small' });
F('ghar_multi', 'ghar', 'en', gmulti, ['{X1} {A1} and {X2} {A2}', 'Spent {A1} on {X1} and {A2} on {X2}', '{X1} {A1}, {X2} {A2}, {X3} {A3}'], { pool: 'small' });
F('ghar_multi', 'ghar', 'mx', gmulti, ['{X1} {A1} and {X2} {A2} ka kharcha', '{X1} pe {A1}, {X2} pe {A2} spend kiye'], { pool: 'small' });
const income = (v) => S('income', v.A, null);
F('ghar_income', 'ghar', 'hl', income, ['salary {A} aa gayi', 'is mahine ki tankhwah {A} aayi', 'bonus {A} mila', 'freelance ka {A} payment aaya', 'kiraye ke {A} aaye', 'FD ka byaj {A} aaya',
  'pension {A} aayi', 'pagaar {A} jama hui'], { pool: 'salary' });
F('ghar_income', 'ghar', 'hd', income, ['सैलरी {A} आई', 'पेंशन {A} आई', 'किराए के {A} आए', 'बोनस {A} मिला', 'तनख्वाह {A} मिली'], { pool: 'salary' });
F('ghar_income', 'ghar', 'md', income, ['पगार {A} आला', 'पेन्शन {A} आली', 'भाड्याचे {A} आले'], { pool: 'salary' });
F('ghar_income', 'ghar', 'ml', income, ['pagar {A} aala', 'pension {A} aali'], { pool: 'salary' });
F('ghar_income', 'ghar', 'en', income, ['Salary {A} credited', 'Got {A} bonus', 'Received rent {A}', 'Pension {A} came', 'Freelance payment of {A} received'], { pool: 'salary' });
F('ghar_income', 'ghar', 'mx', income, ['salary {A} credit ho gayi', 'bonus {A} receive hua', 'rent ka {A} aaya'], { pool: 'salary' });
F('ghar_udhaar', 'ghar', 'hl', cr, ['{N} ko {A} udhaar diye', '{N} ko {A} udhaar de diye, baad me lautayega'], { names: 'new', pool: 'ghar' });
F('ghar_udhaar', 'ghar', 'hl', pay(), ['{N} ne {A} lauta diye', '{N} ne udhaar ke {A} wapas kiye'], { names: 'new', pool: 'ghar' });
F('ghar_udhaar', 'ghar', 'hd', cr, ['{N} को {A} उधार दिए'], { names: 'new', pool: 'ghar' });
F('ghar_udhaar', 'ghar', 'hd', pay(), ['{N} ने {A} लौटा दिए'], { names: 'new', pool: 'ghar' });
F('ghar_udhaar', 'ghar', 'md', cr, ['{N:la} {A} उसने दिले'], { names: 'new', pool: 'ghar' });
F('ghar_udhaar', 'ghar', 'md', pay(), ['{N:ne} {A} परत केले'], { names: 'new', pool: 'ghar' });
F('ghar_udhaar', 'ghar', 'en', cr, ['Lent {A} to {N}', 'Gave {N} a loan of {A}'], { names: 'new', pool: 'ghar' });
F('ghar_udhaar', 'ghar', 'en', pay(), ['{N} returned {A}', '{N} paid back {A}'], { names: 'new', pool: 'ghar' });

/* ---- the galla ---- */
F('galla_count', 'dukaan', 'hl', (v) => COUNT(v.A), ['galle me {A} hain', 'galla gina, {A} nikle', 'galle me abhi {A} hai', 'raat ko galle me {A} bache', 'galla count kiya {A} hai', 'gin liya, galle me {A}'], { pool: 'galla', mods: 'plain' });
F('galla_count', 'dukaan', 'hd', (v) => COUNT(v.A), ['गल्ले में {A} हैं', 'गल्ला गिना, {A} निकले', 'अभी गल्ले में {A} हैं'], { pool: 'galla', mods: 'plain' });
F('galla_count', 'dukaan', 'md', (v) => COUNT(v.A), ['गल्ल्यात {A} आहेत', 'गल्ला मोजला, {A} आहेत'], { pool: 'galla', mods: 'plain' });
F('galla_count', 'dukaan', 'ml', (v) => COUNT(v.A), ['galyat {A} ahet'], { pool: 'galla', mods: 'plain' });
F('galla_count', 'dukaan', 'en', (v) => COUNT(v.A), ['Counted the cash, {A} in the drawer', 'Drawer has {A}', 'Cash in the galla is {A}'], { pool: 'galla', mods: 'plain' });
F('galla_count', 'dukaan', 'mx', (v) => COUNT(v.A), ['galle me total {A} cash hai', 'galla count {A} aaya'], { pool: 'galla', mods: 'plain' });
const cout = (v) => S('cash_out', v.A), cin = (v) => S('cash_in', v.A);
F('cash_out', 'dukaan', 'hl', cout, ['galle se {A} nikale', 'galle se {A} ghar kharche ke liye liye', 'galle se {A} bank me daale', 'galle me se {A} nikal ke ghar le gaya', 'galle se {A} uthaye'], { pool: 'galla' });
F('cash_out', 'dukaan', 'hd', cout, ['गल्ले से {A} निकाले', 'गल्ले से {A} बैंक में जमा किए', 'गल्ले से {A} घर ले गया'], { pool: 'galla' });
F('cash_out', 'dukaan', 'md', cout, ['गल्ल्यातून {A} काढले', 'गल्ल्यातून {A} बँकेत भरले'], { pool: 'galla' });
F('cash_out', 'dukaan', 'ml', cout, ['galyatun {A} kadhle'], { pool: 'galla' });
F('cash_out', 'dukaan', 'en', cout, ['Took {A} out of the drawer', 'Removed {A} from the galla for home', 'Took {A} from the drawer to deposit in the bank'], { pool: 'galla' });
F('cash_out', 'dukaan', 'mx', cout, ['galle se {A} withdraw kiye', 'galle se {A} bank deposit ke liye nikale'], { pool: 'galla' });
F('cash_in', 'dukaan', 'hl', cin, ['galle me {A} daale', 'galle me {A} ke chhutte rakhe', 'ghar se {A} laake galle me rakhe', 'galle me {A} aur daal diye'], { pool: 'galla' });
F('cash_in', 'dukaan', 'hd', cin, ['गल्ले में {A} डाले', 'गल्ले में {A} छुट्टे रखे'], { pool: 'galla' });
F('cash_in', 'dukaan', 'md', cin, ['गल्ल्यात {A} टाकले', 'गल्ल्यात {A} सुट्टे ठेवले'], { pool: 'galla' });
F('cash_in', 'dukaan', 'en', cin, ['Added {A} to the drawer', 'Put {A} change in the galla'], { pool: 'galla' });
F('cash_in', 'dukaan', 'mx', cin, ['galle me {A} change add kiya'], { pool: 'galla' });
F('opening', 'dukaan', 'hl', (v) => OPENING(v.A), ['subah galla {A} se shuru kiya', 'aaj opening {A}', 'shuru me galle me {A} the', 'opening cash {A}', 'subah ka galla {A} tha'], { pool: 'galla', mods: 'plain' });
F('opening', 'dukaan', 'hd', (v) => OPENING(v.A), ['सुबह गल्ले में {A} थे', 'सुबह का गल्ला {A}', 'आज ओपनिंग {A}'], { pool: 'galla', mods: 'plain' });
F('opening', 'dukaan', 'md', (v) => OPENING(v.A), ['सकाळी गल्ल्यात {A} होते'], { pool: 'galla', mods: 'plain' });
F('opening', 'dukaan', 'ml', (v) => OPENING(v.A), ['sakali galyat {A} hote'], { pool: 'galla', mods: 'plain' });
F('opening', 'dukaan', 'en', (v) => OPENING(v.A), ['Opening cash {A}', 'Started the day with {A} in the drawer', 'Morning cash was {A}'], { pool: 'galla', mods: 'plain' });
F('opening', 'dukaan', 'mx', (v) => OPENING(v.A), ['aaj ka opening balance {A}', 'morning galla {A} tha'], { pool: 'galla', mods: 'plain' });

/* ---- questions ---- */
const per = (type) => (v) => Q(type, { period: v.PER.key });
const P = { mods: 'plain' };
F('query_sales', 'dukaan', 'hl', per('today'), ['{PER} kitni bikri hui', '{PERki} bikri kitni hai', '{PER} kitna bika', '{PER} kitna dhandha hua', '{PERki} sale batao', '{PER} kitne ka maal bika'], P);
F('query_sales', 'dukaan', 'hd', per('today'), ['{PER} कितनी बिक्री हुई', '{PERki} बिक्री बताओ', '{PER} कितना माल बिका'], P);
F('query_sales', 'dukaan', 'md', per('today'), ['{PER} किती विक्री झाली', '{PER} किती धंदा झाला'], P);
F('query_sales', 'dukaan', 'ml', per('today'), ['{PER} kiti vikri jhali', '{PER} kiti dhanda jhala'], P);
F('query_sales', 'dukaan', 'en', per('today'), ['How much did I sell {PER}', 'What was the sale {PER}', 'Total sales {PER}?'], P);
F('query_sales', 'dukaan', 'mx', per('today'), ['{PER} total sale kitni hui', '{PER} ka sale kitna hai'], P);
F('query_upi', 'dukaan', 'hl', per('upi'), ['{PER} UPI pe kitna aaya', '{PER} online kitne aaye', '{PER} paytm me kitna aaya', '{PER} phonepe pe kitna aaya'], P);
F('query_upi', 'dukaan', 'hd', per('upi'), ['{PER} यूपीआई पे कितना आया', '{PER} ऑनलाइन कितने आए'], P);
F('query_upi', 'dukaan', 'md', per('upi'), ['{PER} यूपीआयवर किती आले'], P);
F('query_upi', 'dukaan', 'en', per('upi'), ['How much came on UPI {PER}', 'UPI collection {PER}?'], P);
F('query_upi', 'dukaan', 'mx', per('upi'), ['{PER} UPI collection kitna hai'], P);
F('query_cash', 'dukaan', 'hl', () => Q('cash'), ['galle me kitna hona chahiye', 'galla kitna hona chahiye', 'abhi galle me kitna cash hona chahiye'], P);
F('query_cash', 'dukaan', 'hd', () => Q('cash'), ['गल्ले में कितना होना चाहिए', 'गल्ले में अभी कितना कैश होना चाहिए'], P);
F('query_cash', 'dukaan', 'md', () => Q('cash'), ['गल्ल्यात किती असायला हवेत'], P);
F('query_cash', 'dukaan', 'en', () => Q('cash'), ['How much cash should be in the drawer', 'What should the drawer have'], P);
F('query_cash', 'dukaan', 'mx', () => Q('cash'), ['galle me expected cash kitna hai'], P);
const dues = (v) => Q('dues', { days: v.D ?? null });
F('query_dues', 'dukaan', 'hl', dues, ['kiska kitna baaki hai', 'kis kis ka udhaar baaki hai', 'total udhaar kitna hai', 'sab ka baaki batao', '{D} din se purana udhaar kiska hai',
  'kiska {D} din se zyada baaki hai', '{D} din se kisne paise nahi diye'], P);
F('query_dues', 'dukaan', 'hd', dues, ['किसका कितना बाकी है', 'कुल उधार कितना है', '{D} दिन से पुराना उधार किसका है'], P);
F('query_dues', 'dukaan', 'md', dues, ['कोणाचे किती बाकी आहे', 'एकूण उधारी किती आहे'], P);
F('query_dues', 'dukaan', 'en', dues, ['Who owes me money', 'Total pending udhaar', 'Who has not paid for {D} days', 'Dues older than {D} days'], P);
F('query_dues', 'dukaan', 'mx', dues, ['total pending kitna hai', 'kiska balance pending hai', '{D} days se kiska pending hai'], P);
const pbal = (v) => Q('person_balance', { person: v.N.name });
F('query_person', 'dukaan', 'hl', pbal, ['{N} ka kitna baaki hai', '{N} pe kitna udhaar hai', '{N} ka hisaab kitna hua', '{N} ne kitna dena hai', '{N} ke kitne paise baaki hain'], { ...P, names: 'known' });
F('query_person', 'dukaan', 'hd', pbal, ['{N} का कितना बाकी है', '{N} पर कितना उधार है', '{N} के कितने पैसे बाकी हैं'], { ...P, names: 'known' });
F('query_person', 'dukaan', 'md', pbal, ['{N:che} किती बाकी आहे', '{N:chya} नावावर किती आहे'], { ...P, names: 'fuseKnown' });
F('query_person', 'dukaan', 'ml', pbal, ['{N:che} kiti baki aahe'], { ...P, names: 'fuseKnown' });
F('query_person', 'dukaan', 'en', pbal, ['How much does {N} owe', "What is {N}'s balance", "{N}'s pending amount?"], { ...P, names: 'known' });
F('query_person', 'dukaan', 'mx', pbal, ['{N} ka balance kitna hai', '{N} ka outstanding batao', '{N} ka pending amount kitna hai'], { ...P, names: 'known' });
F('query_report', 'dukaan', 'hl', () => Q('report'), ['mahine ka record banao', 'is mahine ki report nikalo', 'bank ke liye statement chahiye', 'pura record dikhao'], P);
F('query_report', 'dukaan', 'hd', () => Q('report'), ['महीने का रिकॉर्ड बनाओ', 'इस महीने की रिपोर्ट निकालो'], P);
F('query_report', 'dukaan', 'md', () => Q('report'), ['महिन्याचा रिपोर्ट द्या'], P);
F('query_report', 'dukaan', 'en', () => Q('report'), ['Make the monthly report', 'Show me the monthly statement'], P);
F('query_report', 'dukaan', 'mx', () => Q('report'), ['monthly report banao', 'statement nikalo bank ke liye'], P);
F('query_brief', 'dukaan', 'hl', () => Q('brief'), ['aaj ka haal batao', 'summary batao', 'din bhar ka haal sunao'], P);
F('query_brief', 'dukaan', 'hd', () => Q('brief'), ['आज का हाल बताओ', 'समरी सुनाओ'], P);
F('query_brief', 'dukaan', 'en', () => Q('brief'), ["Today's summary", 'Give me the summary'], P);
F('query_brief', 'dukaan', 'mx', () => Q('brief'), ['aaj ka summary do'], P);
F('query_brief', 'ghar', 'hl', () => Q('brief'), ['aaj ka haal batao', 'summary batao'], P);
F('query_brief', 'ghar', 'en', () => Q('brief'), ['Give me the summary'], P);
const qspend = (withCat) => (v) => Q('spend', { period: v.PER.key, category: withCat ? v.CAT.key : null });
F('query_spend', 'ghar', 'hl', qspend(false), ['{PER} kitna kharch hua', '{PER} kitne paise gaye', '{PER} ka kharcha batao'], P);
F('query_spend', 'ghar', 'hl', qspend(true), ['{PER} {CAT} pe kitna kharch hua', '{PER} {CAT} pe kitne gaye', '{CAT} pe {PER} kitna gaya'], P);
F('query_spend', 'ghar', 'hd', qspend(false), ['{PER} कितना खर्च हुआ'], P);
F('query_spend', 'ghar', 'hd', qspend(true), ['{PER} {CAT} पे कितना गया', '{PER} {CAT} पर कितना खर्च हुआ'], P);
F('query_spend', 'ghar', 'en', qspend(false), ['How much did I spend {PER}'], P);
F('query_spend', 'ghar', 'en', qspend(true), ['How much did I spend on {CAT} {PER}', 'What did {CAT} cost me {PER}'], P);
F('query_spend', 'ghar', 'mx', qspend(true), ['{PER} {CAT} pe total kitna spend hua'], P);

/* ---- customers ---- */
const addC = (withPhone) => (v) => CUST('add', v.N.name, { phone: withPhone ? v.P : null });
F('customer_add', 'dukaan', 'hl', addC(false), ['naya grahak {N}', 'naya customer jodo {N}', 'naya khata kholo {N} ke naam se', '{N} naam ka naya grahak banao', 'naya grahak add karo {N}'], { ...P, names: 'new' });
F('customer_add', 'dukaan', 'hl', addC(true), ['naya grahak {N} number {P}', 'naya grahak {N}, mobile {P}', 'naya customer {N} ka number {P}', '{N} naam ka naya grahak, phone {P}'], { ...P, names: 'new' });
F('customer_add', 'dukaan', 'hd', addC(false), ['नया ग्राहक {N}', 'नया खाता खोलो {N}'], { ...P, names: 'new' });
F('customer_add', 'dukaan', 'hd', addC(true), ['नया ग्राहक {N} नंबर {P}', 'नया ग्राहक {N}, मोबाइल {P}'], { ...P, names: 'new' });
F('customer_add', 'dukaan', 'md', addC(false), ['नवीन ग्राहक {N}', 'नवीन खाते उघडा {N}'], { ...P, names: 'new' });
F('customer_add', 'dukaan', 'md', addC(true), ['नवीन ग्राहक {N} नंबर {P}'], { ...P, names: 'new' });
F('customer_add', 'dukaan', 'ml', addC(true), ['navin grahak {N} number {P}'], { ...P, names: 'new' });
F('customer_add', 'dukaan', 'en', addC(false), ['Add customer {N}', 'New customer {N}', 'Create an account for {N}'], { ...P, names: 'new' });
F('customer_add', 'dukaan', 'en', addC(true), ['New customer {N} phone {P}', 'Add customer {N}, mobile {P}', 'Create account for {N}, number {P}'], { ...P, names: 'new' });
F('customer_add', 'dukaan', 'mx', addC(true), ['new customer add karo {N}, number {P}', '{N} ko new customer banao, mobile {P}'], { ...P, names: 'new' });
const custOp = (op) => (v) => CUST(op, v.N.name, op === 'phone' ? { phone: v.P } : {});
F('customer_phone', 'dukaan', 'hl', custOp('phone'), ['{N} ka number {P} hai', '{N} ka mobile {P}', '{N} ka naya number {P}', '{N} ka phone number save karo {P}'], { ...P, names: 'known' });
F('customer_phone', 'dukaan', 'hd', custOp('phone'), ['{N} का नंबर {P} है', '{N} का मोबाइल नंबर {P}'], { ...P, names: 'known' });
F('customer_phone', 'dukaan', 'md', custOp('phone'), ['{N:cha} नंबर {P} आहे', '{N:cha} मोबाईल {P}'], { ...P, names: 'fuseKnown' });
F('customer_phone', 'dukaan', 'ml', custOp('phone'), ['{N:cha} number {P} aahe'], { ...P, names: 'fuseKnown' });
F('customer_phone', 'dukaan', 'en', custOp('phone'), ["{N}'s number is {P}", "Save {N}'s mobile {P}"], { ...P, names: 'known' });
F('customer_phone', 'dukaan', 'mx', custOp('phone'), ['{N} ka new number {P} update karo'], { ...P, names: 'known' });
F('customer_delete', 'dukaan', 'hl', custOp('delete'), ['{N} ka khata band kar do', '{N} ko list se hata do', '{N} ka account delete karo', '{N} ka naam khate se mita do'], { ...P, names: 'known' });
F('customer_delete', 'dukaan', 'hd', custOp('delete'), ['{N} का खाता बंद करो', '{N} को लिस्ट से हटाओ'], { ...P, names: 'known' });
F('customer_delete', 'dukaan', 'md', custOp('delete'), ['{N:che} खाते बंद करा', '{N:la} यादीतून काढा'], { ...P, names: 'fuseKnown' });
F('customer_delete', 'dukaan', 'en', custOp('delete'), ["Delete {N}'s account", 'Remove {N} from the list'], { ...P, names: 'known' });
F('customer_delete', 'dukaan', 'mx', custOp('delete'), ['{N} ka account remove karo'], { ...P, names: 'known' });
F('customer_show', 'dukaan', 'hl', custOp('show'), ['{N} ka khata dikhao', '{N} ka hisaab kholo', '{N} ka page kholo', '{N} ki details dikhao'], { ...P, names: 'known' });
F('customer_show', 'dukaan', 'hd', custOp('show'), ['{N} का खाता दिखाओ', '{N} का हिसाब खोलो'], { ...P, names: 'known' });
F('customer_show', 'dukaan', 'md', custOp('show'), ['{N:cha} हिशोब दाखवा', '{N:che} खाते उघडा'], { ...P, names: 'fuseKnown' });
F('customer_show', 'dukaan', 'en', custOp('show'), ["Open {N}'s account", "Show {N}'s khata"], { ...P, names: 'known' });
F('customer_show', 'dukaan', 'mx', custOp('show'), ['{N} ka account open karo'], { ...P, names: 'known' });

/* ---- fixing old entries ---- */
const chg = (old, person = true) => (v) => FIX('change', { oldAmount: old ? v.A1 : null, newAmount: v.A2, person: person ? v.N.name : null });
const del = (old) => (v) => FIX('delete', { oldAmount: old ? v.A1 : null, person: v.N.name });
const FK = { ...P, names: 'known', pool: 'fix' };
F('fix_change', 'dukaan', 'hl', chg(true), ['{N} wali entry {A1} nahi {A2} thi', '{N} ki entry me {A1} ki jagah {A2} karo', '{N} wala {A1} badal ke {A2} kar do', '{N} ki {A1} wali entry {A2} kar do'], FK);
F('fix_change', 'dukaan', 'hl', chg(false), ['{N} ki entry {A2} kar do', '{N} wali entry badlo, {A2} karo'], FK);
F('fix_change', 'dukaan', 'hl', chg(false, false), ['pichli entry {A2} kar do', 'last entry galat hai, {A2} karo', 'abhi wali entry {A2} kar do'], { ...P, pool: 'fix' });
F('fix_change', 'dukaan', 'hl', chg(true, false), ['last entry {A1} se {A2} karo', 'pichli entry {A1} nahi {A2} thi'], { ...P, pool: 'fix' });
F('fix_change', 'dukaan', 'hd', chg(true), ['{N} वाली एंट्री {A1} नहीं {A2} थी', '{N} की {A1} वाली एंट्री {A2} कर दो'], FK);
F('fix_change', 'dukaan', 'hd', chg(false, false), ['पिछली एंट्री {A2} कर दो', 'आखिरी एंट्री {A2} करो'], { ...P, pool: 'fix' });
F('fix_change', 'dukaan', 'md', chg(true), ['{N:chi} एंट्री {A1} नाही {A2} होती', '{N:chi} {A1} ची एंट्री {A2} करा'], { ...FK, names: 'fuseKnown' });
F('fix_change', 'dukaan', 'md', chg(false, false), ['शेवटची एंट्री {A2} करा'], { ...P, pool: 'fix' });
F('fix_change', 'dukaan', 'ml', chg(true), ['{N:chi} entry {A1} nahi {A2} hoti'], { ...FK, names: 'fuseKnown' });
F('fix_change', 'dukaan', 'en', chg(true), ["Change {N}'s {A1} entry to {A2}", "{N}'s entry should be {A2}, not {A1}", "Fix {N}'s entry from {A1} to {A2}"], FK);
F('fix_change', 'dukaan', 'en', chg(false), ["Change {N}'s entry to {A2}"], FK);
F('fix_change', 'dukaan', 'en', chg(false, false), ['Make the last entry {A2}', 'Last entry should be {A2}'], { ...P, pool: 'fix' });
F('fix_change', 'dukaan', 'mx', chg(true), ['{N} ki entry {A1} se {A2} change karo', '{N} ka {A1} wala entry update karo {A2}'], FK);
F('fix_change', 'dukaan', 'mx', chg(false, false), ['last entry {A2} karo', 'previous entry {A2} kar do'], { ...P, pool: 'fix' });
F('fix_delete', 'dukaan', 'hl', del(true), ['{N} wala {A1} hata do', '{N} ki {A1} wali entry mita do', '{N} ka {A1} wala cancel karo', '{N} ki {A1} ki entry delete karo'], FK);
F('fix_delete', 'dukaan', 'hl', del(false), ['{N} ki entry hata do', '{N} wali entry mita do', '{N} ki aakhri entry cancel karo'], FK);
F('fix_delete', 'dukaan', 'hd', del(true), ['{N} वाला {A1} हटा दो', '{N} की {A1} वाली एंट्री मिटा दो'], FK);
F('fix_delete', 'dukaan', 'hd', del(false), ['{N} की एंट्री हटा दो', '{N} वाली एंट्री मिटा दो'], FK);
F('fix_delete', 'dukaan', 'md', del(true), ['{N:chi} {A1} ची एंट्री काढा'], { ...FK, names: 'fuseKnown' });
F('fix_delete', 'dukaan', 'md', del(false), ['{N:chi} एंट्री काढून टाका'], { ...FK, names: 'fuseKnown' });
F('fix_delete', 'dukaan', 'ml', del(true), ['{N:chi} {A1} chi entry kadha'], { ...FK, names: 'fuseKnown' });
F('fix_delete', 'dukaan', 'en', del(true), ["Delete {N}'s {A1} entry", 'Remove the {A1} entry of {N}'], FK);
F('fix_delete', 'dukaan', 'en', del(false), ["Delete {N}'s entry", "Remove {N}'s last entry"], FK);
F('fix_delete', 'dukaan', 'mx', del(true), ['{N} ki {A1} wali entry delete karo'], FK);
F('fix_delete', 'dukaan', 'mx', del(false), ['{N} ki entry delete kar do'], FK);

/* ---- commands ---- */
F('undo', 'dukaan', 'hl', UNDO, ['abhi wala hata do', 'galat likh gaya, hata do', 'last wala cancel karo', 'undo', 'pichla wala mitao', 'woh entry cancel karo', 'jo abhi bola woh hata do', 'last entry undo karo'], P);
F('undo', 'dukaan', 'hd', UNDO, ['अभी वाला हटा दो', 'गलत लिख गया, हटा दो', 'पिछली एंट्री कैंसल करो', 'आखिरी वाला मिटाओ'], P);
F('undo', 'dukaan', 'md', UNDO, ['शेवटची एंट्री रद्द करा', 'आत्ताची एंट्री काढून टाका', 'चुकलं, काढून टाका'], P);
F('undo', 'dukaan', 'ml', UNDO, ['shevatchi entry radd kara'], P);
F('undo', 'dukaan', 'en', UNDO, ['Undo', 'Undo that', 'Cancel the last entry', 'Remove what I just said', 'Delete the last one'], P);
F('undo', 'dukaan', 'mx', UNDO, ['last entry cancel karo', 'abhi wali entry undo kar do'], P);
F('undo', 'ghar', 'hl', UNDO, ['abhi wala hata do', 'last kharcha cancel karo', 'undo karo'], P);
F('undo', 'ghar', 'en', UNDO, ['Undo the last expense'], P);
F('backup', 'dukaan', 'hl', BACKUP, ['backup bhej do', 'data ka backup le lo', 'backup le lo abhi', 'khate ka backup bana do'], P);
F('backup', 'dukaan', 'hd', BACKUP, ['बैकअप ले लो', 'खाते का बैकअप भेजो'], P);
F('backup', 'dukaan', 'md', BACKUP, ['बॅकअप घ्या', 'बॅकअप पाठवा'], P);
F('backup', 'dukaan', 'en', BACKUP, ['Backup now', 'Take a backup', 'Send the backup'], P);
F('backup', 'ghar', 'hl', BACKUP, ['backup bhej do'], P);
const rem = (v) => REMIND(v.N.name, false), remAll = () => REMIND(null, true);
F('remind', 'dukaan', 'hl', rem, ['{N} ko tagada bhejo', '{N} ko paise ke liye message bhejo', '{N} ko yaad dila do baaki ka', '{N} ko whatsapp pe reminder bhejo'], { ...P, names: 'known' });
F('remind', 'dukaan', 'hl', remAll, ['sab udhaar walon ko reminder bhejo', 'sabko tagada bhejo', 'jinka baaki hai sabko yaad dilao'], P);
F('remind', 'dukaan', 'hd', rem, ['{N} को याद दिलाओ', '{N} को रिमाइंडर भेजो', '{N} को तगादा भेजो'], { ...P, names: 'known' });
F('remind', 'dukaan', 'hd', remAll, ['सबको याद दिलाओ', 'सब उधार वालों को रिमाइंडर भेजो'], P);
F('remind', 'dukaan', 'md', rem, ['{N:la} आठवण करून द्या', '{N:la} रिमाइंडर पाठवा'], { ...P, names: 'fuseKnown' });
F('remind', 'dukaan', 'md', remAll, ['सगळ्यांना आठवण करून द्या'], P);
F('remind', 'dukaan', 'en', rem, ['Remind {N}', 'Send a payment reminder to {N}'], { ...P, names: 'known' });
F('remind', 'dukaan', 'en', remAll, ['Remind everyone who owes me', 'Send reminders to all'], P);
F('remind', 'dukaan', 'mx', rem, ['{N} ko payment reminder send karo'], { ...P, names: 'known' });

/* ---- follow-up questions ---- */
const askA = (intent, withPerson = true) => (v) => ASK('amount', { intent, ...(withPerson ? { person: v.N.name } : {}) });
F('ask_amount', 'dukaan', 'hl', askA('credit_given'), ['{N} ko udhaar diya', '{N} ka udhaar likho', '{N} ko saman udhaar pe diya', '{N} ke khate me likh do'], P);
F('ask_amount', 'dukaan', 'hl', askA('payment_received'), ['{N} ne paise de diye', '{N} se paisa aaya', '{N} ne {MU} kiya', '{N} ne udhaar chukaya'], P);
F('ask_amount', 'dukaan', 'hl', askA('expense', false), ['dukaan ka bijli ka bill bhar diya', 'dukaan ka kiraya de diya', 'helper ko pagaar di'], P);
F('ask_amount', 'dukaan', 'hl', askA('purchase', false), ['mandi se maal laya', 'supplier ko payment kiya'], P);
F('ask_amount', 'dukaan', 'hl', askA('sale', false), ['abhi ek bikri hui', 'maal becha'], P);
F('ask_amount', 'dukaan', 'hd', askA('credit_given'), ['{N} को उधार दिया', '{N} का उधार लिखो'], P);
F('ask_amount', 'dukaan', 'hd', askA('payment_received'), ['{N} ने पैसे दिए', '{N} से पैसे मिले'], P);
F('ask_amount', 'dukaan', 'hd', askA('purchase', false), ['मंडी से माल लाया'], P);
F('ask_amount', 'dukaan', 'md', askA('credit_given'), ['{N:la} उधार दिले'], { ...P, names: 'fuse' });
F('ask_amount', 'dukaan', 'md', askA('payment_received'), ['{N:ne} पैसे दिले', '{N:kadun} पैसे मिळाले'], { ...P, names: 'fuse' });
F('ask_amount', 'dukaan', 'en', askA('credit_given'), ['Gave credit to {N}', '{N} took goods on credit'], P);
F('ask_amount', 'dukaan', 'en', askA('payment_received'), ['{N} paid me', 'Got money from {N}'], P);
F('ask_amount', 'dukaan', 'mx', askA('payment_received'), ['{N} ne payment kar diya'], P);
F('ask_amount', 'ghar', 'hl', askA('expense', false), ['petrol dalwaya', 'zomato se khana mangaya', 'bijli ka bill bhar diya', 'dawai li'], P);
F('ask_amount', 'ghar', 'hl', askA('income', false), ['salary aa gayi', 'bonus mila'], P);
F('ask_amount', 'ghar', 'hd', askA('expense', false), ['पेट्रोल डलवाया', 'बिजली का बिल भरा'], P);
F('ask_amount', 'ghar', 'en', askA('expense', false), ['Paid the electricity bill', 'Filled petrol'], P);
const askP = (intent) => (v) => ASK('person', { intent, amount: v.A });
F('ask_person', 'dukaan', 'hl', askP('credit_given'), ['{A} udhaar diya', '{A} ka udhaar likho', '{A} ka saman udhaar diya', 'udhaar {A}'], P);
F('ask_person', 'dukaan', 'hl', askP('payment_received'), ['udhaar ke {A} wapas mile', '{A} udhaar ke aaye'], P);
F('ask_person', 'dukaan', 'hd', askP('credit_given'), ['{A} उधार दिया', '{A} का सामान उधार दिया'], P);
F('ask_person', 'dukaan', 'md', askP('credit_given'), ['{A} उधार दिले'], P);
F('ask_person', 'dukaan', 'en', askP('credit_given'), ['Gave {A} on credit', '{A} credit given'], P);
F('ask_person', 'dukaan', 'mx', askP('credit_given'), ['{A} ka credit diya'], P);
const askD = (v) => ({ action: ASK('direction', { person: v.N.name, amount: v.A }), alsoOk: v.N.isNew ? askAny : undefined });
F('ask_direction', 'dukaan', 'hl', askD, ['{N} {A}', '{N} {A} rupaye', '{N} ka {A} hisaab', '{N} ke saath {A} ka len den'], { ...P, noCur: true });
F('ask_direction', 'dukaan', 'hd', askD, ['{N} {A}', '{N} {A} रुपये'], { ...P, noCur: true });
F('ask_direction', 'dukaan', 'md', askD, ['{N} {A}'], { ...P, noCur: true });
F('ask_direction', 'dukaan', 'en', askD, ['{N} {A}', '{N} {A} rupees'], { ...P, noCur: true });

/* ---- self-corrections ---- */
const XW = { hl: ['nahi', 'nahi nahi', 'sorry', 'matlab', 'arre nahi', 'no no', 'nahi bhai'], hd: ['नहीं', 'नहीं नहीं', 'सॉरी', 'मतलब', 'अरे नहीं'],
  md: ['नाही', 'नाही नाही', 'सॉरी', 'म्हणजे'], ml: ['nahi', 'mhanje', 'sorry'], en: ['no', 'sorry', 'I mean', 'no wait'], mx: ['sorry', 'no no', 'nahi', 'I mean'] };
const C2 = { noCur: true, names: 'knownSafe' };
F('correction_amount', 'dukaan', 'hl', (v) => S('credit_given', v.A2, v.N.name), ['{N} ko {A1} {X} {A2} udhaar diya', '{N} ka {A1}, {X}, {A2} likho', '{N} ko {A1} {X} {A2} ka saman diya udhaar'], C2);
F('correction_amount', 'dukaan', 'hl', (v) => S('payment_received', v.A2, v.N.name), ['{N} ne {A1} {X} {A2} diye', '{N} se {A1} {X} {A2} mile'], C2);
F('correction_amount', 'dukaan', 'hl', (v) => S('sale', v.A2), ['aaj {A1} {X} {A2} ki bikri hui', '{A1} {X} {A2} ka maal bika'], { noCur: true, pool: 'sale' });
F('correction_amount', 'dukaan', 'hl', (v) => S('cash_out', v.A2), ['galle se {A1} {X} {A2} nikale'], { noCur: true, pool: 'galla' });
F('correction_amount', 'dukaan', 'hl', (v) => COUNT(v.A2), ['galle me {A1} {X} {A2} hain'], { noCur: true, pool: 'galla', mods: 'plain' });
F('correction_amount', 'dukaan', 'hd', (v) => S('credit_given', v.A2, v.N.name), ['{N} को {A1} {X} {A2} उधार दिया'], C2);
F('correction_amount', 'dukaan', 'hd', (v) => S('payment_received', v.A2, v.N.name), ['{N} ने {A1} {X} {A2} दिए'], C2);
F('correction_amount', 'dukaan', 'hd', (v) => S('sale', v.A2), ['आज {A1} {X} {A2} की बिक्री हुई'], { noCur: true, pool: 'sale' });
F('correction_amount', 'dukaan', 'md', (v) => S('credit_given', v.A2, v.N.name), ['{N:la} {A1} {X} {A2} उधार दिले'], { ...C2, names: 'fuseKnown' });
F('correction_amount', 'dukaan', 'md', (v) => S('payment_received', v.A2, v.N.name), ['{N:ne} {A1} {X} {A2} दिले'], { ...C2, names: 'fuseKnown' });
F('correction_amount', 'dukaan', 'ml', (v) => S('credit_given', v.A2, v.N.name), ['{N:la} {A1} {X} {A2} udhar dile'], { ...C2, names: 'fuseKnown' });
F('correction_amount', 'dukaan', 'en', (v) => S('payment_received', v.A2, v.N.name), ['{N} paid {A1}, {X}, {A2}', 'Got {A1} {X} {A2} from {N}'], C2);
F('correction_amount', 'dukaan', 'en', (v) => S('credit_given', v.A2, v.N.name), ['Gave {A1}, {X} {A2}, on credit to {N}'], C2);
F('correction_amount', 'dukaan', 'mx', (v) => S('credit_given', v.A2, v.N.name), ['{N} ko {A1} {X} {A2} ka credit diya'], C2);
F('correction_amount', 'ghar', 'hl', (v) => S('expense', v.A2, null, { category: 'Travel' }), ['petrol {A1} {X} {A2} ka dalwaya'], { noCur: true, pool: 'ghar' });
F('correction_amount', 'ghar', 'hl', (v) => S('expense', v.A2, null, { category: 'Food delivery' }), ['zomato pe {A1} {X} {A2} gaye'], { noCur: true, pool: 'ghar' });
F('correction_amount', 'ghar', 'hl', (v) => S('income', v.A2), ['salary {A1} {X} {A2} aayi'], { noCur: true, pool: 'salary' });
F('correction_amount', 'ghar', 'hd', (v) => S('expense', v.A2, null, { category: 'Groceries' }), ['सब्जी {A1} {X} {A2} की ली'], { noCur: true, pool: 'ghar' });
F('correction_amount', 'ghar', 'en', (v) => S('expense', v.A2, null, { category: 'Bills' }), ['Electricity bill {A1}, {X}, {A2}'], { noCur: true, pool: 'ghar' });
const cp = (intent) => (v) => ({ action: S(intent, v.A, v.N2.name), alsoOk: intent === 'payment_received' && v.N2.isNew ? askAny : undefined });
F('correction_person', 'dukaan', 'hl', cp('credit_given'), ['{N1} ko nahi, {N2} ko {A} udhaar diya', '{N1} nahi {N2} ka {A} udhaar likho', '{N1} ko, nahi nahi, {N2} ko {A} udhaar'], { names2: true });
F('correction_person', 'dukaan', 'hl', cp('payment_received'), ['{N1} nahi, {N2} ne {A} diye', '{N1} ne nahi {N2} ne {A} lautaye'], { names2: true });
F('correction_person', 'dukaan', 'hd', cp('credit_given'), ['{N1} को नहीं, {N2} को {A} उधार दिया'], { names2: true });
F('correction_person', 'dukaan', 'hd', cp('payment_received'), ['{N1} नहीं {N2} ने {A} दिए'], { names2: true });
F('correction_person', 'dukaan', 'en', cp('payment_received'), ['{N1}, sorry, {N2} paid {A}'], { names2: true });
F('correction_person', 'dukaan', 'en', cp('credit_given'), ['Gave {A} credit to {N1}, no, to {N2}'], { names2: true });

/* ---- ranges: amount not definite -> ask ---- */
const rangeAsk = (intent, person) => (v) => (person ? { action: ASK('amount', { intent, person: v.N.name }), alsoOk: askAny } : { action: ASK('amount', { intent }), alsoOk: askAny });
F('range_amount', 'dukaan', 'hl', rangeAsk('credit_given', true), ['{N} ko {R} ka udhaar diya', '{N} ka {R} udhaar likho'], { names: 'knownSafe' });
F('range_amount', 'dukaan', 'hl', rangeAsk('sale'), ['aaj {R} ki bikri hui hogi', 'shayad {R} ka maal bika'], {});
F('range_amount', 'dukaan', 'hd', rangeAsk('credit_given', true), ['{N} को {R} का उधार दिया'], { names: 'knownSafe' });
F('range_amount', 'dukaan', 'en', rangeAsk('sale'), ['Sold maybe {R} worth today'], {});

/* ---- numbers that are not money ---- */
const trapNU = () => ({ action: NU(), alsoOk: askNoAmt });
F('trap_number', 'dukaan', 'hl', trapNU, ['do minute ruko', 'paanch minute me aata hoon', 'kal subah {H} baje dukaan kholna', '{TAR} tareekh ko dukaan band rahegi', 'shaam {H} baje aana',
  'gate number {H} pe aao', '{QQ} kilo cheeni tol do', 'ek packet Maggi dena', '{H} saal se dukaan chala raha hoon', 'aaj 42 degree garmi hai', 'bus number {H} kab aayegi',
  'do din se bijli nahi hai', 'teen din baad aana', 'char log line me hain', 'das minute me aaunga', 'mera beta {H} saal ka hai', '{N} {H} baje aayenge', '{N} {DD} din baad paise denge',
  '{N} ko {H} baje bulao', '{N} ke ghar {QQ} kilo aata bhej do'], { names: 'trapNames', mods: 'plain' });
F('trap_number', 'dukaan', 'hd', trapNU, ['दो मिनट रुको', '{H} बजे आना', '{TAR} तारीख को दुकान बंद रहेगी', '{QQ} किलो चीनी तौल दो', 'दो दिन से बिजली नहीं है', 'आज 42 डिग्री गर्मी है',
  'दस मिनट में आता हूं', '{N} {H} बजे आएंगे', '{N} {DD} दिन बाद पैसे देंगे'], { names: 'trapNames', mods: 'plain' });
F('trap_number', 'dukaan', 'md', trapNU, ['दोन मिनिट थांबा', '{H} वाजता या', '{TAR} तारखेला दुकान बंद', 'दोन किलो साखर द्या', '{N} {H} वाजता येतील'], { names: 'trapNames', mods: 'plain' });
F('trap_number', 'dukaan', 'ml', trapNU, ['don minute thamba', '{H} vajta ya'], { mods: 'plain' });
F('trap_number', 'dukaan', 'en', trapNU, ['Wait two minutes', 'Come at {H} o clock', 'Shop closed on the {TAR}th', 'Give me 2 kg sugar', 'It is 42 degrees today', 'Bus number {H}', '{N} will come at {H}'], { names: 'trapNames', mods: 'plain' });
F('trap_number', 'dukaan', 'mx', trapNU, ['2 minute wait karo', '{H} baje come karna', '{N} ko {H} baje call karna'], { names: 'trapNames', mods: 'plain' });
F('trap_number', 'ghar', 'hl', trapNU, ['kal {H} baje meeting hai', 'flat number {H}0{H} me jaana hai', 'bachchon ko {H} baje school chhodna hai', 'do din ki chhutti hai'], { mods: 'plain' });
F('trap_number', 'ghar', 'en', trapNU, ['Meeting at {H} tomorrow', 'Flat number {H}0{H}'], { mods: 'plain' });
const myNum = () => ({ action: NU(), alsoOk: [...askNoAmt, { type: 'customer_op', op: 'add', person: null }] });
F('trap_number', 'dukaan', 'hl', myNum, ['mera number {P} hai', 'ye lo mera number {P}'], { mods: 'plain' });
F('trap_number', 'dukaan', 'hd', myNum, ['मेरा नंबर {P} है'], { mods: 'plain' });
F('trap_number', 'dukaan', 'md', myNum, ['माझा नंबर {P} आहे'], { mods: 'plain' });
F('trap_number', 'dukaan', 'en', myNum, ['My number is {P}'], { mods: 'plain' });
// numbers next to the amount that must not be joined to it
const tp = (v) => ({ action: S('payment_received', v.A, v.N.name), alsoOk: v.N.isNew ? askAny : undefined });
F('number_near_amount', 'dukaan', 'hl', tp, ['{N} ne {DD} din pehle {A} diye', '{N} {H} baje {A} de gaye', '{TAR} tareekh ko {N} ne {A} diye', '{N} ne {A} diye {DD} din pehle'], { names: 'trapNames' });
F('number_near_amount', 'dukaan', 'hd', tp, ['{N} ने {DD} दिन पहले {A} दिए', '{TAR} तारीख को {N} ने {A} दिए'], { names: 'trapNames' });
F('number_near_amount', 'dukaan', 'en', tp, ['{N} paid {A} on the {TAR}th', '{N} paid {A} at {H} o clock'], { names: 'trapNames' });
F('number_near_amount', 'dukaan', 'hl', (v) => S('credit_given', v.A, v.N.name), ['{N} ko {QQ} kilo {I} diya {A} ka udhaar', '{N} ko {DD} din pehle {A} udhaar diye the'], { names: 'trapNames' });
F('number_near_amount', 'dukaan', 'hl', (v) => S('sale', v.A), ['{QQ} kilo {I} becha {A} me', '{H} baje tak {A} ki bikri hui', '{PK} packet {I} {A} rupaye me becha'], { noCur: true });
F('number_near_amount', 'dukaan', 'hd', (v) => S('sale', v.A), ['{H} बजे तक {A} की बिक्री हुई'], {});
F('number_near_amount', 'dukaan', 'hl', (v) => OPENING(v.A), ['subah {H} baje galle me {A} the'], { pool: 'galla', mods: 'plain' });
F('number_near_amount', 'ghar', 'hl', (v) => S('expense', v.A, null, { category: 'Travel' }), ['{H} litre petrol {A} ka', 'petrol {H} litre {A} ka dalwaya'], { pool: 'ghar' });
const qtyAsk = (intent) => (v) => ({ action: intent ? ASK('amount', { intent, ...(v.N ? { person: v.N.name } : {}) }) : { type: 'ask', question: 'amount' }, alsoOk: intent ? askNoAmt : [...askNoAmt, NU()] });
F('qty_no_price', 'dukaan', 'hl', qtyAsk(null), ['{N} ko {Q} {I} diya', '{N} ko {QQ} kilo {I} diya'], { names: 'knownSafe' });
F('qty_no_price', 'dukaan', 'hl', qtyAsk('credit_given'), ['{N} ko {Q} {I} udhaar diya', '{N} ne {Q} {I} udhaar liya'], { names: 'knownSafe' });
F('qty_no_price', 'dukaan', 'hl', qtyAsk('sale'), ['{Q} {I} becha', 'abhi {Q} {I} bika'], {});
F('qty_no_price', 'dukaan', 'hl', qtyAsk('purchase'), ['mandi se {Q} {SI} kharida'], {});
F('qty_no_price', 'dukaan', 'hd', qtyAsk('credit_given'), ['{N} को {Q} {I} उधार दिया'], { names: 'knownSafe' });
F('qty_no_price', 'dukaan', 'hd', qtyAsk('sale'), ['{Q} {I} बेचा'], {});
F('qty_no_price', 'dukaan', 'en', qtyAsk('sale'), ['Sold {Q} {I}'], {});

/* ---- replies and chatter with nothing waiting ---- */
const nuAsk = () => ({ action: NU(), alsoOk: askAny });
F('stray_reply', 'dukaan', 'hl', nuAsk, ['haan', 'haan ji', 'nahi', 'theek hai', 'sahi hai', 'galat', 'haan haan', 'ok ok', 'hmm', 'bilkul'], { mods: 'none' });
F('stray_reply', 'dukaan', 'hd', nuAsk, ['हाँ', 'नहीं', 'ठीक है', 'सही है'], { mods: 'none' });
F('stray_reply', 'dukaan', 'md', nuAsk, ['हो', 'नको', 'बरोबर', 'ठीक आहे'], { mods: 'none' });
F('stray_reply', 'dukaan', 'en', nuAsk, ['yes', 'no', 'okay', 'correct', 'wrong'], { mods: 'none' });
F('not_understood', 'dukaan', 'hl', nuAsk, ['aaj mausam accha hai', 'namaste bhaiya', 'dukaan kab khulegi', 'chai pi lo', 'kya chal raha hai', 'bheed bahut hai aaj', 'TV ki awaaz kam karo',
  'mera chashma kahan hai', 'ladke ko bulao', 'light chali gayi', 'aaj Diwali ki safai karni hai', 'kal milte hain', 'Bolo app band karo', 'gaana chalao'], { mods: 'none' });
F('not_understood', 'dukaan', 'hd', nuAsk, ['आज मौसम अच्छा है', 'नमस्ते भैया', 'चाय पी लो', 'लाइट चली गई', 'लड़के को बुलाओ'], { mods: 'none' });
F('not_understood', 'dukaan', 'md', nuAsk, ['आज खूप गर्दी आहे', 'नमस्कार', 'चहा घ्या', 'लाईट गेली'], { mods: 'none' });
F('not_understood', 'dukaan', 'en', nuAsk, ['What is the weather', 'Hello Bolo', 'Turn off the TV', 'Call the boy', 'Good morning'], { mods: 'none' });
F('not_understood', 'ghar', 'hl', nuAsk, ['aaj office jaldi jana hai', 'khana bana kya', 'bachche so gaye', 'kal chhutti hai'], { mods: 'none' });
F('not_understood', 'ghar', 'en', nuAsk, ['Good night', 'Where are my keys'], { mods: 'none' });

/* ------------------------------------------------------------------ */
/* How many clean cases per group (noise variants come on top)          */
/* ------------------------------------------------------------------ */
const GROUP_TARGET = {
  credit: 9500, payment: 9000, sale: 5500, sale_split: 1800, payment_split: 700, multi_item: 1400, purchase: 3000, supplier: 2200, shop_expense: 2200, staff_pay: 1200,
  ghar_spend: 11000, ghar_multi: 3000, ghar_income: 2000, ghar_udhaar: 1500,
  galla_count: 1500, cash_out: 1500, cash_in: 800, opening: 900,
  query_sales: 700, query_upi: 350, query_cash: 150, query_dues: 500, query_person: 1100, query_report: 120, query_brief: 150, query_spend: 1400,
  customer_add: 2200, customer_phone: 1200, customer_delete: 600, customer_show: 600, fix_change: 1700, fix_delete: 1200,
  undo: 200, backup: 80, remind: 800, ask_amount: 1500, ask_person: 700, ask_direction: 1200, correction_amount: 3000, correction_person: 1300,
  range_amount: 300, trap_number: 1400, number_near_amount: 1500, qty_no_price: 900, stray_reply: 60, not_understood: 120,
};
const LANG_SHARE = { hl: 0.33, hd: 0.24, md: 0.1, ml: 0.05, en: 0.15, mx: 0.13 };

/* ------------------------------------------------------------------ */
/* Render one clean case                                               */
/* ------------------------------------------------------------------ */
const SLOT = /\{(\w+)(?::(\w+))?\}/g;
const RANGES_TXT = { hl: ['300-400', '300 se 400', 'teen chaar sau', 'do teen hazaar', '500-600', 'paanch chhe sau'], hd: ['300-400', 'तीन चार सौ', 'दो तीन हजार'], en: ['300 to 400', 'two or three thousand', '500-600'] };
const QQ = { hl: ['do teen', '2-3', 'char paanch', '1-2'], hd: ['दो तीन', '2-3'], md: ['दोन तीन'], en: ['2-3'] , mx: ['2-3'], ml: ['don teen'] };
const DD = { hl: ['2 4', 'do teen', '4 5', '2-3', 'char paanch'], hd: ['2 4', 'दो चार', '4-5'], en: ['2-3', 'two or three'], md: ['२ ४'], ml: ['2 4'], mx: ['2-3'] };

function makeCase(t) {
  const code = t.code, dev = isDevCode(code);
  const slots = new Set([...t.text.matchAll(SLOT)].map((m) => m[1]));
  const fuseSlot = /\{N:/.test(t.text);
  const v = {};
  const meta = { amountForm: null, nameKind: null };
  let pool = t.names || (t.book === 'ghar' ? 'new' : 'any');
  if (pool === 'trapNames') pool = chance(0.6) ? 'knownSafe' : 'new';
  if (fuseSlot && !['fuse', 'fuseKnown'].includes(pool)) pool = 'fuse';
  if (slots.has('N')) v.N = chooseName(pool);
  if (slots.has('N1')) { v.N1 = chance(0.15) ? RAMESH : pick(KNOWN); do v.N2 = chance(0.25) ? pick(NEW) : pick(KNOWN); while (v.N2 === v.N1); }
  const apool = t.pool || ({ payment: 'pay', payment_split: 'split', sale: 'sale', sale_split: 'split', multi_item: 'small', purchase: 'purchase', supplier: 'purchase',
    shop_expense: 'expense', staff_pay: 'expense', fix_change: 'fix', fix_delete: 'fix' }[t.group]) || 'udhaar';
  if (slots.has('A')) v.A = amountFrom(!t.pool && (slots.has('Q') || slots.has('I')) ? 'small' : apool);
  if (slots.has('A1') || slots.has('A2')) { v.A1 = amountFrom(apool); do v.A2 = amountFrom(apool); while (v.A2 === v.A1); }
  if (slots.has('A3')) { do v.A3 = amountFrom(apool); while ([v.A1, v.A2, v.A1 + v.A2].includes(v.A3)); }
  if (slots.has('C')) { v.C = amountFrom('split'); do v.U = amountFrom('split'); while (v.U === v.C); }
  if (slots.has('P')) v.P = phoneDigits();
  if (slots.has('D')) v.D = pick([7, 10, 15, 20, 30, 45, 60]);
  if (slots.has('PER') || slots.has('PERki')) v.PER = pick(PER);
  if (slots.has('CAT')) v.CAT = pick(CATQ);
  if (slots.has('I') || slots.has('I2')) { v.I = pick(ITEMS); do v.I2 = pick(ITEMS); while (v.I2 === v.I); }
  if (slots.has('SI')) v.I = pick(STOCK);
  if (slots.has('X1')) { const xs = GITEM[code].slice().sort(() => rnd() - 0.5); [v.X1, v.X2, v.X3] = xs; }
  const spans = { A: null, N: null, P: null };
  const amt = (n, o = {}) => { const r = renderAmount(n, code, { noCur: t.noCur, ...o }); meta.amountForm ||= r.form; return r.text; };
  const ii = itemIdx(code);
  let text = t.text.replace(SLOT, (_, s, suf) => {
    switch (s) {
      case 'N': { const r = renderName(v.N, code, suf); spans.N = r; meta.nameKind = v.N.ambiguous ? 'ambiguous' : `${v.N.isNew ? 'new' : 'known'}${suf ? '_fused' : r.text !== r.base ? '_honorific' : ''}`; return r.text; }
      case 'N1': return renderName(v.N1, code, suf).text;
      case 'N2': { const r = renderName(v.N2, code, suf); meta.nameKind = 'correction'; return r.text; }
      case 'A': { const x = amt(v.A); spans.A = x; return x; }
      case 'A1': return amt(v.A1, { noCur: true });
      case 'A2': return amt(v.A2);
      case 'A3': return amt(v.A3);
      case 'C': return amt(v.C, { noCur: true });
      case 'U': return amt(v.U, { noCur: true });
      case 'T': return amt(v.C + v.U, { noCur: true });
      case 'MU': return pick(UPIW[code]);
      case 'I': case 'SI': return v.I[ii];
      case 'I2': return v.I2[ii];
      case 'Q': return qtyText(code, v.I || pick(ITEMS));
      case 'V': { const x = pick(VENDORS); return dev ? x[1] : x[0]; }
      case 'P': { const x = phoneClean(v.P); spans.P = x; return x; }
      case 'D': return String(v.D);
      case 'PER': return pick(v.PER[code]);
      case 'PERki': return dev ? v.PER.ki[1] : v.PER.ki[0];
      case 'CAT': return pick(v.CAT[dev ? 'hd' : code === 'en' ? 'en' : 'hl']);
      case 'X': return pick(XW[code]);
      case 'X1': return v.X1; case 'X2': return v.X2; case 'X3': return v.X3;
      case 'R': return pick(RANGES_TXT[code] || RANGES_TXT.hl);
      case 'H': return String(int(2, 11));
      case 'TAR': return String(int(2, 28));
      case 'DD': return pick(DD[code]);
      case 'QQ': return pick(QQ[code]);
      case 'PK': return String(int(2, 6));
      default: throw new Error(`unknown slot ${s} in ${t.text}`);
    }
  });
  // clean variety: a word before / after, as people say it
  const M = t.mods !== 'none' && MODS[t.mods]?.[code];
  if (M && chance(0.45)) text = `${pick(M.pre)} ${text}`;
  if (M && chance(0.3) && !/[?]$/.test(text)) text = `${text} ${pick(M.post)}`;
  if (!dev && chance(0.12)) text = text.toLowerCase();
  else if (!dev && chance(0.5)) text = text[0].toUpperCase() + text.slice(1);

  const res = t.act(v);
  const r = res && res.action ? res : { action: res };
  let { action, alsoOk } = r;
  const meant = action;
  if (v.N?.ambiguous && slots.has('N')) {
    action = CHOOSE_RAMESH();
    alsoOk = t.group === 'ask_direction' ? [{ type: 'ask', question: 'direction' }] : t.group === 'trap_number' || t.group === 'qty_no_price' ? askNoAmt : t.group === 'range_amount' ? askAny : undefined;
  }
  if (!alsoOk && v.N?.isNew && meant.type === 'save' && meant.intent === 'payment_received') alsoOk = askAny; // not in the khata yet
  return { text, action, alsoOk, intent: intentOf(meant) || 'unclear', meta, v, spans, note: r.note };
}

/* ------------------------------------------------------------------ */
/* Recognition noise                                                   */
/* ------------------------------------------------------------------ */
const FILL = { hl: ['haan', 'arre', 'toh', 'bhaiya', 'accha', 'matlab', 'uh', 'umm', 'haan ji', 'arre yaar', 'suno', 'acha toh', 'haan bhai', 'woh'],
  hd: ['हाँ', 'अरे', 'तो', 'भैया', 'अच्छा', 'मतलब', 'सुनो', 'हाँ जी', 'वो'], md: ['अरे', 'हं', 'बरं', 'ऐका', 'म्हणजे'], ml: ['are', 'ha', 'bara', 'aika'],
  en: ['umm', 'uh', 'so', 'okay', 'listen', 'actually'], mx: ['umm', 'arre', 'so', 'haan', 'actually', 'yaar'] };
const MIDFILL = { hl: ['toh', 'uh', 'umm', 'na', 'haan'], hd: ['तो', 'ना', 'हाँ'], md: ['ना', 'हं'], ml: ['na', 'ha'], en: ['uh', 'umm'], mx: ['uh', 'na', 'umm'] };
const CHAT = { hl: ['aur kya haal hai', 'theek hai na', 'jaldi karo bhai', 'chalo', 'bas itna hi', 'aur bolo', 'baaki baad me', 'ruko ek second'],
  hd: ['और क्या हाल है', 'ठीक है ना', 'बस इतना ही', 'चलो'], md: ['बरं का', 'झालं', 'ठीक आहे ना'], ml: ['bara ka', 'jhala', 'theek aahe na'],
  en: ['okay thanks', 'that is all', 'got it?', 'thank you'], mx: ['ok thanks', 'bas itna hi', 'that is all', 'chalo'] };
const CORR_MARK = { hl: ['nahi', 'nahi nahi', 'sorry', 'matlab'], hd: ['नहीं', 'नहीं नहीं', 'सॉरी'], md: ['नाही', 'सॉरी'], ml: ['nahi', 'sorry'], en: ['no', 'sorry'], mx: ['sorry', 'nahi'] };
const PAIRS = [['ko', 'को'], ['ne', 'ने'], ['se', 'से'], ['ka', 'का'], ['ki', 'की'], ['ke', 'के'], ['udhaar', 'उधार'], ['udhar', 'उधार'], ['diya', 'दिया'], ['diye', 'दिए'],
  ['mile', 'मिले'], ['aaye', 'आए'], ['aaj', 'आज'], ['bikri', 'बिक्री'], ['hui', 'हुई'], ['sau', 'सौ'], ['hazaar', 'हज़ार'], ['hazar', 'हजार'], ['rupaye', 'रुपये'], ['likh', 'लिख'],
  ['galle', 'गल्ले'], ['me', 'में'], ['mein', 'में'], ['nikale', 'निकाले'], ['khate', 'खाते'], ['maal', 'माल'], ['saman', 'सामान'], ['kitna', 'कितना'], ['baaki', 'बाकी'],
  ['hai', 'है'], ['hain', 'हैं'], ['Sunita', 'सुनीता'], ['Imran', 'इमरान'], ['Pinky', 'पिंकी'], ['Lakshmi', 'लक्ष्मी'], ['Gupta', 'गुप्ता'], ['ji', 'जी'], ['Ramesh', 'रमेश'],
  ['Patil', 'पाटिल'], ['Sharma', 'शर्मा'], ['bhai', 'भाई'], ['didi', 'दीदी'], ['teen', 'तीन'], ['char', 'चार'], ['paanch', 'पांच'], ['nahi', 'नहीं'], ['cash', 'कैश'],
  ['petrol', 'पेट्रोल'], ['doodh', 'दूध'], ['sabzi', 'सब्जी'], ['salary', 'सैलरी'], ['aur', 'और'], ['wali', 'वाली'], ['wala', 'वाला'], ['entry', 'एंट्री'], ['naya', 'नया'],
  ['grahak', 'ग्राहक'], ['number', 'नंबर'], ['kiya', 'किया'], ['bill', 'बिल'], ['dile', 'दिले'], ['milale', 'मिळाले'], ['aaj', 'आज'], ['de', 'दे'], ['lo', 'लो']];
const L2D = new Map(PAIRS.map(([l, d]) => [l.toLowerCase(), d]));
const D2L = new Map(); for (const [l, d] of PAIRS) if (!D2L.has(d)) D2L.set(d, l);
const HOMO = [[/\bsau\b/i, ['saw', 'so', 'sow', 'sou']], [/\b(hazaar|hazar|hajar|hajaar)\b/i, ['hazard', 'has are', 'hajjar']], [/\bpaanch\b/i, ['punch', 'pach']],
  [/\bnau\b/i, ['now', 'no']], [/\bchhe\b/i, ['she', 'chey']], [/\bdedh\b/i, ['dead', 'ded']], [/\bdhai\b/i, ['dye', 'dhaayi']], [/\blakh\b/i, ['lack', 'luck']],
  [/\bteen\b/i, ['tin', 'theen']], [/\bsaath\b/i, ['saat', 'sath']], [/सौ/, ['सो', 'सोउ']], [/पांच/, ['पंच', 'पाच']], [/हजार|हज़ार/, ['हज़ारा', 'हजारों']]];
const ACCENT = [[/\bthree\b/i, 'tree'], [/\bthousand\b/i, 'tousand'], [/\bthirty\b/i, 'tirty'], [/\bhundred\b/i, 'hunred'], [/\bcredit\b/i, 'credit-u'], [/\bcash\b/i, 'cash-u'],
  [/\bbill\b/i, 'bill-u'], [/\bpayment\b/i, 'payment-u'], [/\bbalance\b/i, 'balance-u'], [/\bfifty\b/i, 'fifty'], [/\bthirteen\b/i, 'tirteen']];
const VERBS = new Set(['diya', 'diye', 'di', 'kiye', 'kiya', 'liya', 'liye', 'mile', 'aaye', 'bheje', 'hui', 'bhara', 'bhari', 'hain', 'nikale', 'daale', 'lautaye', 'gaye', 'becha',
  'दिया', 'दिए', 'दी', 'किए', 'लिया', 'मिले', 'भेजे', 'हुई', 'भरा', 'हैं', 'निकाले', 'आए', 'लौटाए', 'दिले', 'मिळाले', 'केले', 'झाली', 'आहेत', 'paid', 'received', 'dile', 'milale', 'kele']);
const POSTS = [' ko ', ' ne ', ' se ', ' को ', ' ने ', ' से '];
const SAVEISH = new Set(['save', 'cash_out', 'cash_in', 'opening', 'cash_count']);
const NO_NOISE_GROUPS = new Set(['stray_reply', 'not_understood']);

const once = (s, sub) => sub && s.split(sub).length === 2;
const askOr = (list) => list;
/** All noise kinds that apply to this clean case: name -> () => variant | null */
function noiseKinds(c, src) {
  const s = c.sentence, code = src.code, a = c.action, dev = isDevCode(code), K = {};
  const amtText = src.spans.A && once(s, src.spans.A) ? src.spans.A : null;
  const amtVal = src.v.A;
  const nm = src.spans.N && once(s, src.spans.N.text) ? src.spans.N : null;
  const knownName = nm && src.v.N && !src.v.N.isNew;
  const words = s.split(' ');
  const same = (sentence, alsoOk = c.alsoOk, extra = {}) => ({ sentence, action: a, alsoOk, ...extra });
  const protect = (fn) => { // run fn on the sentence with the amount kept as one token
    if (!amtText) return fn(s);
    const out = fn(s.replace(amtText, '\u0001'));
    return out && out.includes('\u0001') ? out.replace('\u0001', amtText) : null;
  };
  const lenient = (extra) => [...(c.alsoOk || []), ...extra];

  K.repeat_sentence = () => same(chance(0.85) ? `${s} ${s}` : `${s} ${s} ${s}`);
  if (!NO_NOISE_GROUPS.has(c.group)) {
    const multiAmt = src.v.A1 !== undefined || src.v.C !== undefined;
    K.filler = () => {
      const f = pick(FILL[code]);
      if (chance(0.7) || words.length < 3 || multiAmt) return same(`${f} ${s}`);
      const out = protect((x) => { const w = x.split(' '); w.splice(int(1, w.length - 1), 0, pick(MIDFILL[code])); return w.join(' '); });
      return out ? same(out) : null;
    };
    K.punctuation = () => same(protect((x) => {
      const w = x.split(' ');
      for (let i = 0; i < w.length - 1; i++) if (!multiAmt && w[i] !== '\u0001' && chance(0.25)) w[i] += pick([',', ',', '.', '...']);
      return w.join(' ') + pick(dev ? ['।', '|', '?', '.'] : ['.', '?', '!', '...']);
    }));
    K.repeat_word = () => {
      const cands = words.map((w, i) => i).filter((i) => /^[\p{L}\p{M}]+$/u.test(words[i]) && !(amtText && amtText.includes(words[i])) && !/^(nahi|sorry|matlab|no|नहीं|नाही|सॉरी|मतलब)$/i.test(words[i]));
      if (!cands.length) return null;
      const i = nm && chance(0.5) ? words.indexOf(nm.text.split(' ')[0]) : pick(cands);
      if (i < 0) return null;
      const w = words.slice(); w.splice(i, 1, Array(int(2, 5)).fill(words[i]).join(' '));
      return same(w.join(' '));
    };
    K.repeat_phrase = () => {
      const out = protect((x) => { const w = x.split(' '); if (w.length < 4) return null; const i = int(0, w.length - 3), n = int(2, 3); return [...w.slice(0, i + n), ...w.slice(i, i + n), ...w.slice(i + n)].join(' '); });
      return out ? same(out, multiAmt ? lenient(askAmt) : c.alsoOk) : null;
    };
    K.cumulative_prefix = () => {
      if (words.length < 4) return null;
      const k1 = int(1, words.length - 3), k2 = int(k1 + 1, words.length - 1);
      const out = `${words.slice(0, k1).join(' ')} ${words.slice(0, k2).join(' ')} ${s}`;
      let cuts = multiAmt;
      if (amtText) {
        const aw = amtText.split(' ').length, st = s.slice(0, s.indexOf(amtText)).split(' ').length - 1;
        cuts = [k1, k2].some((k) => k > st && k < st + aw);
      }
      return same(out, cuts ? lenient(askAmt) : c.alsoOk, cuts ? { note: 'a partial result cut inside the amount' } : {});
    };
    K.glued_word = () => {
      const cands = words.filter((w) => /^[\p{L}\p{M}]{3,}$/u.test(w) && !(amtText && amtText.includes(w)));
      if (!cands.length) return null;
      const w0 = pick(cands);
      return same(s.replace(w0, w0.repeat(int(2, 3))), lenient(askAny));
    };
    K.trailing_chatter = () => same(`${s}${chance(0.5) ? ',' : ''} ${pick(CHAT[code])}`);
  }
  if (amtText && SAVEISH.has(a.type) && !a.splits) {
    const digits = /^\d+$/.test(amtText);
    if (digits && amtVal >= 100) {
      const pre = amtText.slice(0, int(1, Math.min(2, amtText.length - 1)));
      K.split_number_echo = () => same(s.replace(amtText, `${pre} ${amtText}`), lenient(askAmt), { note: 'Android sent the first digits, then the whole number' });
      K.glued_number_echo = () => same(s.replace(amtText, `${pre}${amtText}`), lenient(askAmt), { note: 'first digits glued to the full number; read back, do not trust' });
      K.repeat_number = () => same(s.replace(amtText, `${amtText} ${amtText}`), lenient(askAmt));
      K.digits_glued = () => { const i = s.indexOf(amtText), after = s.slice(i + amtText.length); return after.startsWith(' ') && /^\s[\p{L}]/u.test(after) ? same(s.slice(0, i) + amtText + after.slice(1), lenient(askAny)) : null; };
      if (amtVal >= 1000) K.space_in_number = () => same(s.replace(amtText, chance(0.5) ? indianCommas(amtVal).replace(/,/g, ' ') : `${amtText.slice(0, -3)} ${amtText.slice(-3)}`), lenient(askAmt));
    }
    if (amtVal >= 100 && amtVal < 1e6 && Number.isInteger(amtVal)) { // never two digits: "char aath" means "a few", "paanch paanch" means "5 each"
      K.digit_by_digit = () => {
        const d = String(amtVal);
        const txt = chance(0.3) ? d.split('').join(' ') : spokenDigits(d, code === 'ml' ? 'ml' : code === 'md' ? 'md' : code);
        return same(s.replace(amtText, txt), lenient(askAmt), { note: 'amount said digit by digit' });
      };
    }
    const h = HOMO.filter(([re]) => re.test(amtText));
    if (h.length) K.homophone = () => { const [re, outs] = pick(h); return same(s.replace(amtText, amtText.replace(re, pick(outs))), lenient(askAmt)); };
    const glued = amtText.replace(/\b(ek|do|teen|tin|char|chaar|paanch|panch|chhe|saat|aath|nau|dedh|dhai|sawa)\s+(sau)\b/i, (m, x) => x + pick(['sau', 'so', 'sow']))
      .replace(/(^|\s)(एक|दो|तीन|चार|पांच|पाँच|छह|सात|आठ|नौ|डेढ़|ढाई|सवा)\s+सौ/u, '$1$2सौ')
      .replace(/\b(do|teen|char|paanch|das)\s+(hazaar|hazar|hajar)\b/i, (m, x, y) => (chance(0.5) ? x + y : m));
    if (glued !== amtText) K.glued_hundreds = () => same(s.replace(amtText, glued));
    if (/\d/.test(amtText) && dev) K.dev_digits = () => same(devDigits(s));
    if (!['correction_amount', 'range_amount'].includes(c.group)) {
      K.mid_correction = () => {
        let wrong; do wrong = amountFrom('udhaar'); while (wrong === amtVal);
        return same(s.replace(amtText, `${wrong} ${pick(CORR_MARK[code])} ${amtText}`), c.alsoOk, { note: 'speaker corrects the amount mid-sentence' });
      };
    }
    if (a.type === 'save' || a.type === 'cash_out' || a.type === 'cash_in') {
      const rest = s.replace(amtText, ' ').replace(/\s+/g, ' ').trim();
      if (rest.split(' ').length >= 2 && !/\d/.test(rest.replace(/\{|\}/g, ''))) {
        const lab = src.v.N?.ambiguous ? CHOOSE_RAMESH() : a.type === 'save' ? ASK('amount', { intent: a.intent, ...(a.person ? { person: a.person } : {}) }) : ASK('amount', { intent: a.type });
        K.dropped_amount = () => ({ sentence: rest, action: lab, alsoOk: askAny });
      }
    }
  }
  if (knownName) {
    const word = Object.keys(MIS).find((w) => nm.text.includes(w));
    if (word) {
      K.name_misspell = () => same(s.replace(word, pick(MIS[word])), lenient(askAny));
      if (SPLIT[word]) K.name_split = () => same(s.replace(word, pick(SPLIT[word])), lenient(askAny));
    }
  }
  if (nm && SAVEISH.has(a.type)) {
    const p = POSTS.find((x) => s.includes(`${nm.text}${x}`));
    if (p) K.dropped_post = () => same(s.replace(`${nm.text}${p}`, `${nm.text} `), lenient(askAny));
    else if (nm.text !== nm.base && /(la|ne|kadun|ला|ने|कडून)$/.test(nm.text) && !nm.text.includes(' ')) K.dropped_post = () => same(s.replace(nm.text, nm.base), lenient(askAny));
  }
  if (SAVEISH.has(a.type) && words.length >= 4 && VERBS.has(words[words.length - 1]) && !(amtText && words[words.length - 1] === amtText)) {
    K.dropped_verb = () => same(words.slice(0, -1).join(' '), lenient(askAny));
  }
  if (!NO_NOISE_GROUPS.has(c.group)) {
    const ws = s.split(' ');
    const conv = dev ? (w) => D2L.get(w) : (w) => L2D.get(w.toLowerCase());
    const idx = ws.map((w, i) => (conv(w) && !(amtText && amtText.split(' ').includes(w)) ? i : -1)).filter((i) => i >= 0);
    if (idx.length >= 2) K.wrong_script = () => { const w = ws.slice(); for (const i of idx) if (chance(0.5)) w[i] = conv(w[i]); const out = w.join(' '); return out === s ? null : same(out, lenient(askAny)); };
  }
  if (code === 'en' || code === 'mx') {
    const acc = ACCENT.filter(([re]) => re.test(s));
    if (acc.length) K.accent_english = () => { let out = s; for (const [re, r] of acc) if (chance(0.7)) out = out.replace(re, r); if (amtText && chance(0.4)) out = out.replace(amtText, `${amtText} only`); return out === s ? null : same(out, lenient(askAmt)); };
  }
  if (src.spans.P && once(s, src.spans.P)) {
    const d = src.v.P;
    K.phone_pauses = () => same(s.replace(src.spans.P, phonePauses(d)), c.alsoOk, { note: 'phone number said with pauses' });
    K.phone_spoken = () => same(s.replace(src.spans.P, phoneSpoken(d, code)), c.alsoOk, { note: 'phone number said digit by digit in words' });
  }
  return K;
}

/* ------------------------------------------------------------------ */
/* Build                                                               */
/* ------------------------------------------------------------------ */
const scriptOf = (s) => { const d = /[\u0900-\u097F]/.test(s), l = /[A-Za-z]/.test(s); return d && l ? 'mixed' : d ? 'dev' : 'latin'; };
function finish(c) {
  const o = { id: c.id, sentence: c.sentence, book: c.book, lang: c.lang, script: scriptOf(c.sentence), group: c.group, intent: c.intent || intentOf(c.action) || 'unclear', noise: c.noise || null };
  if (c.tpl) o.tpl = c.tpl;
  if (c.amountForm) o.amountForm = c.amountForm;
  if (c.nameKind) o.nameKind = c.nameKind;
  o.action = c.action;
  o.response = exampleResponse(c.action);
  if (c.alsoOk && c.alsoOk.length) o.alsoOk = [...new Map(c.alsoOk.map((x) => [JSON.stringify(x), x])).values()];
  if (c.note) o.note = c.note;
  o.source = c.source;
  return o;
}

export function build() {
  const cases = [];
  const bySent = new Map(); // book|sentence -> label
  const bySkel = new Map(); // book|skeleton -> { lab, n }
  const conflicts = [];
  const norm = (s) => s.toLowerCase().replace(/[\s]+/g, ' ').trim();
  const keep = (c, { force = false } = {}) => {
    const k = `${c.book}|${norm(c.sentence)}`;
    const lab = JSON.stringify(c.action);
    if (bySent.has(k)) { if (bySent.get(k) !== lab) conflicts.push([c.sentence, bySent.get(k), lab, c.source]); return false; }
    const sk = `${c.book}|${skeleton(c.sentence)}`;
    const prev = bySkel.get(sk);
    if (!force && prev && (prev.lab !== lab || prev.n >= 2)) return false; // differs only by amount: keep the set varied
    bySent.set(k, lab);
    bySkel.set(sk, { lab: prev?.lab || lab, n: (prev?.n || 0) + 1 });
    cases.push(c);
    return true;
  };

  // the hand-written core first: it wins every tie
  hand.forEach((h, i) => keep({ ...h, id: `sh${String(i + 1).padStart(4, '0')}`, source: 'stress-hand', intent: h.intent || intentOf(h.action) || 'unclear' }, { force: true }));
  const handN = cases.length;
  if (handN !== hand.length) throw new Error(`hand set has ${hand.length - handN} duplicate sentences`);

  // clean generated cases
  const byGroup = {};
  for (const t of TEMPLATES) ((byGroup[t.group] ||= {})[t.code] ||= []).push(t);
  const sources = [];
  let gid = 0;
  for (const [group, byCode] of Object.entries(byGroup)) {
    const target = GROUP_TARGET[group] || 300;
    const codes = Object.keys(byCode);
    const shareSum = codes.reduce((x, k) => x + LANG_SHARE[k], 0);
    for (const code of codes) {
      const list = byCode[code];
      const per = Math.max(3, Math.ceil((target * LANG_SHARE[code]) / shareSum / list.length));
      for (const t of list) {
        let made = 0;
        for (let tries = 0; made < per && tries < per * 8; tries++) {
          const r = makeCase(t);
          const c = { id: `sg${String(++gid).padStart(6, '0')}`, sentence: r.text, book: t.book, lang: LANG[code], group, tpl: t.id, action: r.action, alsoOk: r.alsoOk,
            intent: r.intent, amountForm: r.meta.amountForm, nameKind: r.meta.nameKind, note: r.note, source: 'stress-gen', noise: null };
          if (keep(c)) { made++; sources.push([c, { ...r, code }]); }
        }
      }
    }
  }
  // noise: most clean cases get one misheard version, some get two; kinds are balanced
  const used = {};
  let nid = 0;
  for (const [c, src] of sources) {
    const n = chance(0.9) ? (chance(0.3) ? 2 : 1) : 0;
    if (!n) continue;
    const K = noiseKinds(c, src);
    let done = 0;
    for (let tries = 0; tries < 6 && done < n; tries++) {
      const kinds = Object.keys(K).sort((x, y) => (used[x] || 0) - (used[y] || 0));
      if (!kinds.length) break;
      const kind = kinds[Math.floor(rnd() * Math.min(3, kinds.length))];
      const x = K[kind]();
      delete K[kind];
      if (!x || !x.sentence || x.sentence === c.sentence) continue;
      const nc = { ...c, id: `sn${String(++nid).padStart(6, '0')}`, sentence: x.sentence.replace(/\s+/g, ' ').trim(), noise: kind, action: x.action,
        alsoOk: x.alsoOk, note: x.note || c.note };
      if (keep(nc)) { used[kind] = (used[kind] || 0) + 1; done++; }
    }
  }
  return { cases: cases.map(finish), conflicts, handN };
}

/** Round-robin over (group, language, noise kind) buckets. */
export function stratified(cases, size) {
  const r2 = sfc32(7, 11, 13, 17);
  const buckets = new Map();
  for (const c of cases) { const k = `${c.group}|${c.lang}|${c.noise || 'clean'}`; (buckets.get(k) || buckets.set(k, []).get(k)).push(c); }
  const lists = [...buckets.values()].map((l) => { const a = l.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r2() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; });
  const out = [];
  for (let round = 0; out.length < size; round++) {
    let added = false;
    for (const l of lists) if (round < l.length && out.length < size) { out.push(l[round]); added = true; }
    if (!added) break;
  }
  return out;
}

const countBy = (cases, f) => { const o = {}; for (const c of cases) { const k = f(c) ?? 'none'; o[k] = (o[k] || 0) + 1; } return Object.fromEntries(Object.entries(o).sort((a, b) => b[1] - a[1])); };

if (/stress-source\.js$/.test(process.argv[1] || '')) {
  const t0 = Date.now();
  const { cases, conflicts, handN } = build();
  if (conflicts.length) {
    console.error(`${conflicts.length} sentences got two different labels:`);
    for (const c of conflicts.slice(0, 30)) console.error(`  [${c[3]}] ${c[0]}\n    ${c[1]}\n    ${c[2]}`);
    process.exit(1);
  }
  const jsonl = (list) => list.map((c) => JSON.stringify(c)).join('\n') + '\n';
  writeFileSync(join(HERE, 'stress.jsonl'), jsonl(cases));
  writeFileSync(join(HERE, 'stress-sample-3000.jsonl'), jsonl(stratified(cases, 3000)));
  const summary = {
    total: cases.length, hand: handN, generated: cases.length - handN, clean: cases.filter((c) => !c.noise).length, noisy: cases.filter((c) => c.noise).length,
    templates: TEMPLATES.length, byBook: countBy(cases, (c) => c.book), byLang: countBy(cases, (c) => c.lang), byScript: countBy(cases, (c) => c.script),
    byGroup: countBy(cases, (c) => c.group), byNoise: countBy(cases, (c) => c.noise || 'clean'), byAmountForm: countBy(cases, (c) => c.amountForm || 'none'),
    byNameKind: countBy(cases, (c) => c.nameKind || 'none'), byIntent: countBy(cases, (c) => c.intent),
  };
  writeFileSync(join(HERE, 'stress-summary.json'), JSON.stringify(summary, null, 1) + '\n');
  console.log(`${cases.length} cases (${handN} hand-written, ${summary.clean} clean, ${summary.noisy} misheard) from ${TEMPLATES.length} frames in ${Date.now() - t0} ms`);
}
