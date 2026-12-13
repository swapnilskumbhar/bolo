// Names the speech model cannot hear. The on-device recognizer only ever writes words it knows, so a name
// outside its vocabulary always comes out as something else ("Harshita" as "हर श्रद्धा"), often the same few ways.
// When the shopkeeper corrects one, Bolo remembers that this is how the name sounds to it, for that customer,
// on this phone, and puts the right name in next time before anything else reads the sentence.
import { canon, transliterate, isNameWord, nameKey, parse, readAmount } from './parser.js';

const words = (t) => String(t || '').split(/\s+/).map((w) => w.replace(/^[,.;!?।"“”]+|[,.;!?।"“”]+$/g, '')).filter(Boolean);
const key = (w) => canon(transliterate(w));
const POST = new Set(['ko', 'ne', 'se', 'ka', 'ki', 'ke', 'la', 'che', 'chi', 'cha', 'kadun']);
const CUSTOMER = new Set(['grahak', 'graahak', 'customer'].map(canon));

const sameName = (ws, name) => {
  const a = ws.map(nameKey), b = words(name).map(nameKey);
  return a.length > 0 && (a.join(' ') === b.join(' ') || (a.length === 1 && a[0] === b[0]));
};

/** The words that stood where the name should be: the one stretch that differs between heard and corrected. */
export function misheardName(heard, corrected, name) {
  const a = words(heard), b = words(corrected);
  let i = 0, j = 0;
  while (i < a.length && i < b.length && key(a[i]) === key(b[i])) i++;
  while (j < a.length - i && j < b.length - i && key(a[a.length - 1 - j]) === key(b[b.length - 1 - j])) j++;
  const was = a.slice(i, a.length - j), now = b.slice(i, b.length - j);
  return was.length && sameName(now, name) ? was.join(' ') : null;
}

/** Where the name is in a heard sentence: after "naya grahak", else up to the first ko / ne / se / ka. */
export function nameSpan(heard) {
  const w = words(heard);
  const g = w.findIndex((x) => CUSTOMER.has(key(x)));
  if (g >= 0) return w.slice(g + 1).join(' ') || null;
  const p = w.findIndex((x) => POST.has(key(x)));
  if (p <= 0) return null;
  const span = w.slice(0, p);
  while (span.length && !isNameWord(span[0])) span.shift();
  return span.join(' ') || null;
}

/** Only odd phrases are worth remembering. "Kharcha" or "paanch sau" must keep meaning what it means. */
export function canLearn(phrase, customers, id) {
  const w = words(phrase);
  if (!w.length || w.length > 3 || w.some((x) => /\d/.test(x) || POST.has(key(x)))) return false;
  if (!w.some((x) => isNameWord(x) && key(x).length >= 4)) return false;
  if (readAmount(phrase) != null || parse(phrase, { customers: [] }).intent !== 'unclear') return false;
  const me = customers.find((c) => c.id === id);
  if (me && sameName(w, me.name)) return false; // already understood
  return !customers.some((c) => c.id !== id && sameName(w, c.name));
}

/** Put the real names back: "भरोसा था को 500 उधार" -> "Harshita को 500 उधार". */
export function applyLearned(text, customers) {
  const known = customers.flatMap((c) => (c.heardAs || []).map((p) => ({ k: words(p).map(key), name: c.name }))).sort((a, b) => b.k.length - a.k.length);
  if (!known.length) return text;
  const w = String(text || '').split(/\s+/).filter(Boolean), k = w.map((x) => key(words(x)[0] || x));
  const out = [];
  for (let i = 0; i < w.length;) {
    const hit = known.find((a) => a.k.length && a.k.every((x, j) => x === k[i + j]));
    if (hit) { out.push(hit.name); i += hit.k.length; } else out.push(w[i++]);
  }
  return out.join(' ');
}

/** "Naya grahak" as the on-device recognizer really wrote it: माया / मैया / महिला / मैं या / ना या ग्राहक. */
// "Mukesh ko parchi bhejo" comes out as "मुकेश को पर भेजा था" / "पर्ची बेचो". Only as the whole sentence, with no amount in it.
export const fixHeard = (text) => String(text || '')
  .replace(/^\s*(माया|मैया|महिला|नाया|मैं\s+या|में\s+या|ना\s+या)\s+(ग्राहक)(?=\s|$)/, 'नया $2')
  .replace(/^(\s*\S+(?:\s+\S+)?\s+को)\s+(?:पर्ची|परची|पर|पर\s+अच्छी|पर\s+छी|पर\s+चेक)\s+(?:भेजा|भेजो|भेज|भेजें|बेचा|बेचो|बेच|पेचों)(?:\s+(?:था|है|भी|दो|तो))*\s*$/, '$1 पर्ची भेजो')
  // "Mukesh ka hisaab" heard as "मुकेश का हिस्सा था".
  .replace(/^(\s*\S+(?:\s+\S+)?\s+का)\s+हिस्सा(?:\s+(?:था|थी|है|होना|बोला|बोलो|बताओ))?\s*$/, '$1 हिसाब बताओ');
