// When to pay for the cloud. Pure functions, so the rules are tested in Node.
import { nameKey } from './parser.js';

/** How well the parser understood one reading of a sentence. Higher is better. */
export function score(r) {
  if (!r) return -1;
  return r.confidence + (r.person?.id ? 0.15 : 0) + (r.candidates?.length ? 0.1 : 0) - (r.person?.isNew ? 0.05 : 0) + (r.intent === 'unclear' ? -0.3 : 0);
}

// Something that sounds like a number was said (digits, Hindi number words, सौ / हज़ार...).
const NUMBERISH = /\d|[०-९]|सौ|हज़ार|हजार|लाख|सो\b|\b(ek|do|teen|tin|char|chaar|paanch|panch|chhe|saat|aath|nau|das|bees|tees|pachas|pachaas|sau|so|saw|sow|hazaar|hazar|hajar|hajaar|thousand|hundred|lakh|dedh|dhai|sawa|saade|sade|paune|k)\b/i;

function lev(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
const keyOf = (name) => String(name || '').toLowerCase().split(/\s+/).filter(Boolean).map(nameKey).join('');

/**
 * A "new" name that sounds close to an existing customer was probably misheard: "Suneeta" ~ "Sunita",
 * or a name split into two words, "in Ram" ~ "Imran" (so the word before the name is tried too).
 */
export function soundsLikeCustomer(name, customers = [], text = '') {
  const words = String(text).toLowerCase().split(/\s+/);
  const at = words.indexOf(String(name || '').toLowerCase().split(/\s+/)[0]);
  const tries = [keyOf(name), at > 0 ? keyOf(words[at - 1] + words[at]) : ''].filter((k) => k.length >= 2);
  return customers.some((c) => {
    const ck = keyOf(c.name), first = nameKey(String(c.name).split(/\s+/)[0].toLowerCase());
    return tries.some((k) => [ck, first].some((x) => x && x !== k && lev(k, x) <= Math.max(1, Math.floor(x.length / 2))));
  });
}

/**
 * Should this sentence also go to cloud speech-to-text? Only when the cloud is likely to fix it:
 *  - nothing understood (and more than one word was said);
 *  - a number was clearly said but no amount came out ("teen saw" for "teen sau");
 *  - a money entry with no name, or a "new" name that sounds like an existing customer.
 * Not when the speaker simply left something out ("Imran 500": which way?), because asking is free.
 * `stats`: if the cloud has rarely changed anything on this phone, only "nothing understood" goes.
 */
export function needsCloud(r, { customers = [], stats = null } = {}) {
  if (!r) return true;
  const words = String(r.text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length < 2) return false; // too little was said for the cloud to hear more
  const q = r.question?.type;
  if (q === 'direction' || q === 'choose_person') return false; // the words were heard; only a detail is missing
  if (r.intent === 'unclear') return true;
  if (stats && stats.tries >= 20 && stats.wins / stats.tries < 0.1) return false;
  if (q === 'amount') return NUMBERISH.test(r.text);
  if (q === 'person') return words.length >= 3;
  if (r.person?.isNew && ['credit_given', 'payment_received', 'fix'].includes(r.intent)) return soundsLikeCustomer(r.person.name, customers, r.text);
  return r.confidence < 0.5;
}

/** Should the AI model look at it? Only when the offline parser can't build an entry or answer by itself. */
export function needsAI(r) {
  if (!r) return false;
  if (['choose_person', 'direction'].includes(r.question?.type)) return false; // one free question settles it
  if (String(r.text || '').trim().split(/\s+/).length < 2) return false;
  return r.intent === 'unclear' || !!r.question;
}

const RATE_NUM = /^(?:\d+|[०-९]+|ek|do|teen|char|chaar|paanch|panch|chhe|chhah|saat|aath|nau|das|barah|pandrah|bees|pachees|tees|chalis|chaalis|pachas|pachaas|saath|sattar|assi|nabbe|sau|एक|दो|तीन|चार|पांच|पाँच|छह|छः|छे|सात|आठ|नौ|दस|बारह|पंद्रह|पन्द्रह|बीस|पच्चीस|तीस|चालीस|पचास|साठ|सत्तर|अस्सी|नब्बे|सौ)$/i;
const RUPEE = /^(?:rupaye|rupay|rupees|rs|रुपये|रुपए|रुपया|रूपये)$/i;
const UNIT = /^(?:kilo|kg|litre|liter|darjan|dozen|packet|piece|किलो|लीटर|दर्जन|पैकेट|पीस)$/i;
/** A price for each ("50 ke do", "saath rupaye kilo", "saat rupaye ka ek", "bees bees ke chaar"): the total must be worked out. */
export function needsMath(text) {
  const w = String(text || '').replace(/[,.।]/g, ' ').split(/\s+/).filter(Boolean);
  return w.some((x, i) => {
    if (!RATE_NUM.test(x)) return false;
    const twice = w[i + 1] === x;
    let k = i + (twice ? 2 : 1);
    const rupee = RUPEE.test(w[k] || '');
    if (rupee) k++;
    if (rupee && UNIT.test(w[k] || '')) return true;
    if (!/^(?:ke|ka|ki|wale|wala|के|का|की|वाले|वाला)$/i.test(w[k] || '')) return false;
    return twice || (RATE_NUM.test(w[k + 1] || '') && !/^(?:sau|सौ)$/i.test(w[k + 1]));
  });
}

/** Sure enough to save by itself after a short countdown (when the user has turned that on). */
export function isSure(e) {
  if (!e || e.source === 'ai' || e.bigCheck || e.candidates?.length || e.person?.isNew) return false;
  if (!['sale', 'purchase', 'credit_given', 'payment_received', 'expense', 'income'].includes(e.intent)) return false;
  return (e.confidence ?? 0) >= 0.9 && e.amount > 0;
}

/** Per-device daily cap on cloud calls, kept in localStorage. Returns { ok, used }. */
export function takeCloudCredit(storage, kind, limit, now = Date.now()) {
  const day = new Date(now).toISOString().slice(0, 10);
  const key = `bolo.cloud.${kind}`;
  let x;
  try { x = JSON.parse(storage?.getItem(key) || 'null'); } catch { x = null; }
  if (!x || x.day !== day) x = { day, used: 0 };
  if (x.used >= limit) return { ok: false, used: x.used };
  x.used++;
  try { storage?.setItem(key, JSON.stringify(x)); } catch { /* private mode */ }
  return { ok: true, used: x.used };
}

/** Calls left today for this phone (does not use one up). */
export function cloudCreditLeft(storage, kind, limit, now = Date.now()) {
  const day = new Date(now).toISOString().slice(0, 10);
  let x;
  try { x = JSON.parse(storage?.getItem(`bolo.cloud.${kind}`) || 'null'); } catch { x = null; }
  return Math.max(0, limit - (x?.day === day ? x.used : 0));
}

/** Remember whether the cloud changed the result, so a phone where it never helps stops paying for it. */
export function recordCloudResult(storage, won) {
  let s;
  try { s = JSON.parse(storage?.getItem('bolo.cloud.stats') || 'null'); } catch { s = null; }
  s ||= { tries: 0, wins: 0 };
  s.tries++; if (won) s.wins++;
  if (s.tries > 60) { s.tries = Math.round(s.tries / 2); s.wins = Math.round(s.wins / 2); } // recent calls count more
  try { storage?.setItem('bolo.cloud.stats', JSON.stringify(s)); } catch { /* private mode */ }
  return s;
}
export function cloudStats(storage) {
  try { return JSON.parse(storage?.getItem('bolo.cloud.stats') || 'null'); } catch { return null; }
}
