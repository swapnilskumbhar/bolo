// Voice commands that run the app itself (screens, search, filters, settings, shops, renaming, joining
// customers, fixing how an entry was filed). Money sentences and questions belong to parser.js.
//
// readCommand() is pure: text in, { do: ... } or null out. It runs before the money parser, so it must be
// strict: when a sentence has anything it doesn't expect (an amount, an extra name), it returns null.
// test/commands.test.js checks that it stays silent on every sentence of the money test sets.
import { normalize, canon, transliterate, nameKey, readAmount, readMode, findPhone } from './parser.js';

const W = (s) => new Set(s.split(/\s+/).filter(Boolean).map((w) => canon(transliterate(w))));

// "khola / khole / kholen": how the on-device recognizer often writes "kholo".
const OPEN = W('kholo khol khola khole kholen kholiye kholna dikhao dikha dikhaiye dikhana dikhado dekho dekhna dekhni open show jao jana chalo le');
const DO = W('karo kar kardo karna kariye kijiye do de dijiye karke hai hain he ho hona chahiye please zara ab abhi mujhe bhi na ji to toh');
const GLUE = W('the my to by for of la ka ki ke ko mein me men par pe se wala wali wale vala vali vale screen page tab the');
const ENTRY = W('entry entri entries entrij entriyan entriyaan entriyon');
// "Entry" as the on-device recognizer wrote it for a real speaker: कैंटर, अंदर, अंतर, इंट्री. Believed only in
// "<day> ki ___ dikhao", where the worst outcome is opening a list.
const ENTRY_MISHEARD = W('kaintar kentar kantar andar antar ant intri intree enter inter entar lenden len den');
// Said before or after a command, never part of it: "haan, khata kholo", "arre sab mita do".
const FILLER = W('haan han haa arre are bhaiya bhai toh to suno sun accha acha achcha achchha अच्छा बरं ok okay theek chalo bolo dekho yaar please zara jaldi ji');
const HONORIFIC = W('bhai ji bhaiya didi aunty uncle sahab saheb seth bhabhi chacha kaka tai dada madam sir');
// Marathi and English command words, and steady mishearings, said the way the rest of this file expects.
const ALIAS = new Map(Object.entries({ kholo: 'ughda ughad ughada', dikhao: 'dakhva dakhav dakhava', dhundho: 'shodha shodh', piche: 'mage maage', karo: 'kara', nam: 'nav naav name',
  last: 'shevtchi shevatchi shevtcha', sirf: 'phakt fakt fakta', vale: 'aslele', ka: 'che cha chi chya s', jodo: 'joda', lagao: 'lagav', setting: 'siting', sab: 'saglan sagla sagle',
  mitao: 'pusun', karna: 'taka', pichle: 'mag', mahine: 'mahinya', jao: 'go ja', screen: 'skrin skreen', record: 'rekord' })
  .flatMap(([to, from]) => from.split(' ').map((x) => [canon(x), canon(to)])));
const KHATA = W('khata khate khaata account');
const CUST = W('grahak graahak grahako grahakon customer customers party');
const LIST = W('list lists suchi soochi naam names');
const ALL = W('sab sabhi sare saare saara saari poora poori pura puri all');
const ONLY = W('sirf only keval');
const LAST = W('last pichli pichla pichhli aakhri aakhiri akhiri akhri');
const RECORD = W('record rikord report riport');
const FIND = W('dhoondo dhundo dhundho dhoondho dhoondna dhundna dhoond dhundh dhund khojo khoj search sarch talash');
const ON = W('chalu chaalu shuru on lagao start');
const OFF = W('band bandh off stop rok roko');
const CHANGE = W('badalkar badlkar badlo badal badla badle badlen badli badalna badaldo change');
const PUT = W('rakho rakh rakhna rakhdo karo kar kardo karna badlo badal do de change hai hona chahiye');
const JOIN = W('jodo jod joro jor jodna milao mila milado milana merge');
const SHOP = W('dukan dukaan dookan dukanein dukaanen dukane dukanon shop shops store');
const NEW = W('naya nayi naye nai new');
// "Store" as the recognizer writes it: stall, star, stock...
const STORE = W('store stor stol stall star stok stock sthan stoar');
const PERIOD = [['yesterday', W('kal kaal yesterday')], ['today', W('aaj today')], ['week', W('hafte hafta week')], ['month', W('mahine mahina month')]];
const KIND = [['credit_given', W('udhaar udhar')], ['payment_received', W('jama wasooli vasuli')], ['sale', W('bikri bikree sale sales')],
  ['purchase', W('maal kharida kharidi kharid')], ['expense', W('kharcha kharche kharch')], ['galla', W('galla galle')], ['income', W('aamdani')]];
const FILTER_FILL = W('is us iss');
const MONTHS = [/^jan/, /^(feb|farv|pharv|fev)/, /^(march|marc|mar)$/, /^apr/, /^(mai|may)$/, /^jun/, /^jul/, /^(ag|aug)/, /^s[ei][pt]/, /^([ao]kt|oct)/, /^(nov|nav[aeiou]?[mn])/, /^(dec|des|di[sc])/];

const pick = (table, words) => table.find(([, set]) => words.some((w) => set.has(w)))?.[0] || null;
const title = (s) => s.replace(/\b[a-z]/g, (m) => m.toUpperCase());

/** Customers whose name is in these words. The full name wins over a shared first name. */
export function matchCustomers(words, customers) {
  // "Sunita didi" is Sunita; "Gupta Ji" stays Gupta Ji when that is how the khata has it.
  const plain = words.filter((x) => !HONORIFIC.has(x));
  if (plain.length && plain.length < words.length) {
    const exact = matchCustomers.exact(words, customers);
    return exact.length ? exact : matchCustomers(plain, customers);
  }
  const keys = words.map(nameKey);
  const near = (a, b) => a === b && a.length > 0;
  const full = matchCustomers.exact(words, customers);
  if (full.length) return full;
  return customers.filter((c) => { const k = c.name.trim().split(/\s+/).map(nameKey); return keys.length > 0 && keys.every((x) => k.some((y) => near(x, y))); });
}

matchCustomers.exact = (words, customers) => {
  const keys = words.map(nameKey);
  return customers.filter((c) => { const k = c.name.trim().split(/\s+/).map(nameKey); return k.length === keys.length && k.every((x, i) => x === keys[i]); });
};

/**
 * "Bolo kya hai?", "aap kaun ho?", "aap kya karte ho?": asking about Bolo itself. Every word must belong to such a
 * question, so "Sunita kaun hai" or "aap ne kya likha" are left alone. Read before "bolo" is dropped as a filler.
 */
const SELF = W('bolo bolon aap ap tum tu yeh ye yah app aap ka apka aapka aapke tumhara apne apni khud hai hain ho ki ke ka baare bare mein men me what is whats who are you hu ar yu vhat ij व्हाट इज हू आर यू');
const ASKS = W('kaun kon kya karte karta karti karna kaam kam naam nam batao bata bataiye');
const HELP_ASK = /^((bolo|main|mai|men|me|ham|hum|mujhe|hamen|yahan|yaha|ismen|isme|is|ap|app|par|pe|aur) )*kya (kya )?(bol|kar|puchh|puch|pooch|likh|bolna|karna) ?(sakta|sakti|sakte)? ?(hu|hun|hoon|hai|hain|he|ho)?$/;
const HELP_LIST = /^((bolo|yahan|ismen|isme|is|ap|app|par|pe|men|me|mujhe|sab|sare|sabhi|aur) )*((kya|kaun|kon|kaunsa|kaunse|kaunsi|konsa|konse|konsi|si|se|sa) )*(ekshan|aikshan|action|actions|kamand|kaman|comand|comands|command|commands)( (hai|hain|he|ho|dikhao|batao|bataiye|bata|do))*$/;
// The phone's recognizer often adds a stray word at the end: "aap kaun hain vah", "main kya bol sakta hoon tha".
const STRAY = W('tha thi vah voh wo aage age bhi');
function aboutBolo(w) {
  w = [...w];
  while (w.length > 2 && (STRAY.has(w.at(-1)) || (/^(hai|hain)$/.test(w.at(-1)) && /^(hai|hain|hun|hu|ho)$/.test(w.at(-2))))) w.pop();
  const s = w.join(' ');
  if (/^((bolo|bolon|ap|tum|yah|ye) )*(se )?kya kar (sakte|sakta|sakti) (ho|hain|hai)$/.test(s)) return { do: 'help' };
  // "Main kya bol sakta hoon?", "mujhe kya bolna hai?", "kaunse actions hain?": the list of everything that can be said.
  if (HELP_ASK.test(s) || HELP_LIST.test(s)) return { do: 'help' };
  if (!w.every((x) => SELF.has(x) || ASKS.has(x))) return null;
  const has = (re) => w.some((x) => re.test(x));
  if (has(/^(kaun|kon)$/)) return { do: 'who' };
  if (has(/^kya$/) && (has(/^(karte|karta|karti|kam|nam)$/) || has(/^(bolo|bolon|yah|ye|ap|tum)$/)) && w.length >= 3) return { do: 'who' };
  if (has(/^bare$/) && has(/^(batao|bata|bataiye)$/)) return { do: 'who' };
  if (/^(vhat|what) (ij|is) bolo$|^(who|vho|hu|hau) (are|ar) (you|yu)$/.test(s)) return { do: 'who' };
  return null;
}

/** "iska naam badlo", "isko 500 udhaar": while a customer's page is open, "this one" is that customer. */
export function withOpenCustomer(text, name) {
  if (!name) return text;
  return String(text)
    .replace(/(^|\s)(iska|iski|iske|inka|inki|inke|इसका|इसकी|इसके|इनका|इनकी|इनके)(?=\s|$)/i, `$1${name} ka`)
    .replace(/(^|\s)(isko|ise|isse|inko|inhe|inhen|इसको|इसे|इनको|इन्हें)(?=\s|$)/i, `$1${name} ko`)
    .replace(/(^|\s)(isne|inhone|इसने|इन्होंने)(?=\s|$)/i, `$1${name} ne`);
}

/**
 * @param ctx { customers: [{id,name}], shops: [{id,name,active}], book: 'dukaan'|'ghar', tab: 'home'|'khata'|'entries'|'report'|'cats' }
 * @returns {null | { do: string, ... }}
 */
export function readCommand(text, ctx = {}) {
  const { customers = [], shops = [], tab = 'home' } = ctx;
  if (findPhone(String(text || ''))) return null;
  const toks = normalize(text).tokens.filter((t) => t.type === 'word');
  // "खोला" ("kholo", misheard) is cut into "kho" + "la" by the parser's Marathi suffix rule.
  for (let i = toks.length - 2; i >= 0; i--) if (toks[i].c === 'kho' && toks[i + 1].c === 'la') toks.splice(i, 2, { ...toks[i], raw: 'khola', c: 'khola' });
  if (toks.length <= 9) { const about = aboutBolo(toks.map((t) => t.c)); if (about) return about; }
  for (const t of toks) t.c = ALIAS.get(t.c) || t.c;
  while (toks.length > 1 && FILLER.has(toks[0].c) && !matchCustomers([toks[0].c], customers).length) toks.shift();
  while (toks.length > 1 && FILLER.has(toks[toks.length - 1].c)) toks.pop();
  const w = toks.map((t) => t.c);
  if (!w.length || w.length > 14) return null;
  const S = ` ${w.join(' ')} `;
  const has = (...sets) => sets.some((set) => w.some((x) => set.has(x)));
  const only = (...sets) => w.every((x) => sets.some((set) => set.has(x)));
  const known = (i, j) => matchCustomers(w.slice(i, j), customers);
  const rawOf = (from, drop) => toks.slice(from).filter((t) => !drop.some((set) => set.has(t.c))).map((t) => t.raw).join(' ');

  /* ---------- search: the one command that may hold a number ("500 wali entry dhoondo") ---------- */
  if (has(FIND)) {
    const inEntries = has(ENTRY), inKhata = has(CUST, KHATA);
    let q = toks.filter((t) => ![FIND, ENTRY, KHATA, CUST, GLUE, DO, LIST].some((set) => set.has(t.c))).map((t) => t.raw).join(' ').trim();
    if (!q) return { do: 'search', q: '', where: inEntries ? 'entries' : 'khata' };
    const isCustomer = matchCustomers(q.split(' ').map(canon), customers).length > 0;
    // The list holds "Sunita", so "Sunita didi" would find nothing.
    if (isCustomer && !matchCustomers.exact(q.split(' ').map(canon), customers).length) q = q.split(' ').filter((x) => !HONORIFIC.has(canon(x))).join(' ');
    return { do: 'search', q, where: inEntries ? 'entries' : inKhata || isCustomer || tab === 'khata' ? 'khata' : 'entries' };
  }

  // "Pichle saat din ki entry dikhao": the 7 is days, not money.
  if (has(W('din')) && has(ENTRY, ENTRY_MISHEARD) && has(OPEN, W('dekha')) && w.some((x) => x === '7' || x === 'sat')) {
    const rest = w.filter((x) => x !== '7' && ![ENTRY, ENTRY_MISHEARD, OPEN, ONLY, ALL, LIST, DO, GLUE, LAST, W('din pichle saat dekha')].some((set) => set.has(x)));
    const kind = pick(KIND, rest);
    if (rest.every((x) => KIND.some(([, set]) => set.has(x)))) return { do: 'entries', period: 'week', kind: kind || 'all' };
  }

  /* ---------- everything below has no amount in it ---------- */
  // "mila do" / "kar do": that "do" is "do it", not the number 2.
  if (readAmount(String(text).replace(/(^|\s)(do|दो|दे)(?=\s|[.!?]*$)/gi, ' ')) != null) return null;

  if (/ kya kya (bol|kar|kah)| what can i say /.test(S) || (has(W('madad help')) && only(W('madad help'), DO))) return { do: 'help' };

  if (/ kaise (kam|samajh|samjh|sun|chal)/.test(S) || / how .*work/.test(S)) return { do: 'how' };

  // Wiping everything is never done by voice: one misheard "haan" would lose the whole khata.
// Loose on purpose: the parser would read a missed one as "undo" and delete the last entry.
  const wiping = W('mitao mita mitado delete hatao hata hatado clear'), named = customers.some((c) => w.some((x) => matchCustomers([x], [c]).length));
  if (!named && has(wiping) && has(ALL, W('everything sabkuch'))) return { do: 'wipe' };
  // The same for "galti se hata diya, wapas lao": "hata" in it must not delete one more.
  if (!named && has(W('wapas vapas')) && has(W('lao la laana lana laiye chahiye')) && has(wiping, W('hatai hataya hatayi mitai mitaya galti'))) return { do: 'restore' };
  if (/ bring back .*(entri|entry|deleted)/.test(S)) return { do: 'restore' };

  /* ---------- settings ---------- */
  const sw = has(ON) ? true : has(OFF) ? false : null;
  if (sw !== null) {
    if (w.some((x) => /^laga?tar$/.test(x)) && w.some((x) => /^sun/.test(x))) return { do: 'setting', key: 'handsfree', on: sw };
    if (w.some((x) => /^chh?ot[aei]$/.test(x)) && w.some((x) => /^ja[vw]ab$/.test(x))) return { do: 'setting', key: 'short', on: sw };
    // "Auto save" is often heard as "auto se" or "auto seb".
    if (has(W('auto oto automatic')) && only(W('auto oto automatic turn se sev save seb sab'), ON, OFF, DO, GLUE)) return { do: 'setting', key: 'auto', on: sw };
  }
  if (has(W('setting settings seting')) && only(W('setting settings seting'), OPEN, DO, GLUE)) return { do: 'settings' };
  if (has(W('button batan pad keypad')) && only(W('button batan pad keypad number likhna likho likhunga'), OPEN, DO, GLUE)) return { do: 'pad' };

  /* ---------- moving around ---------- */
  if (has(W('wapas vapas')) && has(W('lao la laao laana lana')) &&
    only(W('wapas vapas lao la laana lana hatai hataai hatayi hataya hatayee hui hua huyi delete mitai mitayi jo phir galti'), ENTRY, LAST, DO, GLUE)) return { do: 'restore' };
  if (has(W('wapas vapas peeche piche back')) && only(W('wapas vapas peeche piche back'), W('jao jana chalo lo'), DO, GLUE)) return { do: 'back' };
  if (has(OFF) && only(OFF, DO, W('ise isko yeh ye'), GLUE)) return { do: 'back' };
  // "Home par jao" is often heard as "phone / khoon par jao".
  if (/^(home|hom|phone|phon|fon|khun|khoon|main|bolo) (par|pe|screen|page)( (par|pe))?( (jao|chalo|kholo|dikhao))?$/.test(w.join(' ')) || /^home?$/.test(w.join(' '))) return { do: 'screen', tab: 'home' };
  if (/^(home ?page|hom ?pej|hom ?pez|homepej|homepage|home ?pej)( (par|pe))?( (jao|jaen|jaye|jaaye|jayen|jae|chalo|kholo|dikhao|le chalo))?$/.test(w.join(' '))) return { do: 'screen', tab: 'home' };
  if (has(W('home hom')) && has(W('jao screen')) && only(W('home hom jao screen'), OPEN, DO, GLUE)) return { do: 'screen', tab: 'home' };
  if (/^men (screen|page)/.test(w.join(' '))) return { do: 'screen', tab: 'home' }; // "main screen"
  if (only(W('aur aage zyada'), OPEN, DO) && has(W('aur aage')) && has(OPEN)) return { do: 'more' };

  /* ---------- 🏠 / 🏪 books ---------- */
  const home = W('ghar'), dukan = W('dukan dukaan');
  if ((has(home) !== has(dukan)) && (has(OPEN) || has(W('mode mod'))) && has(KHATA, W('mode mod hisab hisaab')) && !has(NEW) &&
    only(home, dukan, KHATA, OPEN, DO, GLUE, W('mode mod hisab hisaab'))) return { do: 'book', book: has(home) ? 'ghar' : 'dukaan' };

  /* ---------- shops ---------- */
  // "Dukaan band" is the end-of-day summary (parser.js).
  if (has(SHOP) && !has(OFF)) {
    const ni = w.findIndex((x) => x === 'nam');
    if (ni > 0 && SHOP.has(w[ni - 2] || w[ni - 1]) && has(PUT)) return { do: 'shop-rename', name: shopName(rawOf(ni + 1, [PUT, W('ab ko')])) };
    const nw = w.findIndex((x, i) => NEW.has(x) && SHOP.has(w[i + 1]));
    if (nw >= 0 && has(JOIN, OPEN, W('banao add'))) return { do: 'shop-add', name: shopName(rawOf(nw + 2, [JOIN, OPEN, DO, W('banao add naam nam ka ki se')])) };
    if (only(SHOP, OPEN, CHANGE, LIST, ALL, DO, GLUE, W('meri doosri dusri other')) && has(OPEN, CHANGE)) return { do: 'shops' };
  }
  if (shops.length > 1 && (has(OPEN) || has(CHANGE))) {
    const rest = w.filter((x) => ![OPEN, DO, CHANGE, GLUE].some((set) => set.has(x)));
    const cue = rest.some((x) => SHOP.has(x) || STORE.has(x) || x === 'kirana' || x === 'general');
    const main = (name) => name.toLowerCase().split(/\s+/).map(canon).filter((x) => !SHOP.has(x) && !STORE.has(x) && x !== 'kirana' && x !== 'general');
    const said = rest.filter((x) => !SHOP.has(x) && !STORE.has(x) && x !== 'kirana' && x !== 'general').map(nameKey);
    const hit = cue && said.length ? shops.filter((s) => { const k = main(s.name).map(nameKey); return k.length && k.length === said.length && k.every((x, i) => x === said[i]); }) : [];
    // The whole name, as saved, needs no "dukaan" or "store" with it: "Ganesh Medical kholo".
    if (!hit.length && rest.length > 1) hit.push(...matchCustomers.exact(rest, shops));
    if (hit.length === 1) return { do: 'shop-open', id: hit[0].id, name: hit[0].name };
  }

  /* ---------- 📄 record of another month ---------- */
  const month = w.findIndex((x) => MONTHS.some((re) => re.test(x)));
  if (has(RECORD) || tab === 'report' || (month >= 0 && has(W('hisab hisaab')) && has(OPEN) && !named)) {
    const mword = W('mahina mahine month');
    const base = [RECORD, OPEN, DO, GLUE, mword, W('banao batao')];
    if (has(mword) && has(W('pichla pichle pichhle last')) && only(...base, W('pichla pichle pichhle last'))) return { do: 'month', step: tab === 'report' && !has(RECORD) ? 'prev' : 'last' };
    if (has(mword) && has(W('agla agle next')) && only(...base, W('agla agle next'))) return { do: 'month', step: 'next' };
    if (month >= 0 && has(RECORD, W('hisab hisaab')) && w.every((x, i) => i === month || [...base, W('hisab hisaab')].some((set) => set.has(x)))) return { do: 'month', month: MONTHS.findIndex((re) => re.test(w[month])) };
    // "Record dikhao" is a question for parser.js: it opens the same screen and speaks the month's total.
  }
  if (has(W('category categories kategari ketegari kaitegari')) && has(OPEN) && w.length <= 4) return { do: 'screen', tab: 'cats' };

  /* ---------- entries: how one was filed ("last entry UPI kar do", "... Imran ke naam karo") ---------- */
  const ei = w.findIndex((x) => ENTRY.has(x));
  if (ei >= 0) {
    const before = w.slice(0, ei).filter((x) => ![GLUE, LAST, DO, W('is yeh ye us woh wo')].some((set) => set.has(x)));
    const whose = before.length ? matchCustomers(before, customers) : [];
    // "UPI nahi, cash thi": what comes after the "nahi" is right.
    const not = w.indexOf('nahi', ei);
    const after = w.slice((not > 0 && not < w.length - 1 ? not : ei) + 1);
    const verb = after.some((x) => DO.has(x) || CHANGE.has(x) || ['tha', 'thi', 'the'].includes(x));
    if (after.length && verb && (!before.length || whose.length)) {
      const target = { last: !before.length, whose: whose.map((c) => ({ id: c.id, name: c.name })) };
      const ni = after.indexOf('nam');
      if (ni > 0) {
        const to = matchCustomers(after.slice(0, ni).filter((x) => !GLUE.has(x)), customers);
        if (to.length) return { do: 'entry-fix', ...target, to: to.map((c) => ({ id: c.id, name: c.name })) };
      }
      const left = after.filter((x) => ![DO, CHANGE, GLUE, W('tha thi nahi')].some((set) => set.has(x)));
      const mode = left.length === 1 ? readMode(left[0]) : null;
      if (mode) return { do: 'entry-fix', ...target, mode };
      const kind = left.length === 1 ? pick(KIND, left) : null;
      if (kind && kind !== 'galla') return { do: 'entry-fix', ...target, intent: kind };
    }
    if (has(LAST) && has(OPEN) && only(LAST, ENTRY, OPEN, DO, GLUE)) return { do: 'entry-open' };
  }

  /* ---------- 🧾 entries list ---------- */
  const kinds = new Set(KIND.flatMap(([, set]) => [...set])), periods = new Set(PERIOD.flatMap(([, set]) => [...set]));
  if ((ei >= 0 || (tab === 'entries' && has(ONLY))) && has(OPEN, ONLY) && only(ENTRY, OPEN, ONLY, ALL, LIST, DO, GLUE, FILTER_FILL, kinds, periods)) {
    return { do: 'entries', period: pick(PERIOD, w) || 'all', kind: pick(KIND, w) || 'all' };
  }

  if (ei < 0 && has(ENTRY_MISHEARD) && has(periods) && has(OPEN, W('dekha')) && only(ENTRY_MISHEARD, OPEN, DO, GLUE, FILTER_FILL, periods, W('dekha'))) {
    return { do: 'entries', period: pick(PERIOD, w), kind: 'all' };
  }

  /* ---------- 📒 customers: filters and sorting ---------- */
  const due = W('baki baaki baqi udhaar udhar'), adv = W('advance edvans advans'), clear = W('saaf saf clear');
  if (has(due, adv, clear) && has(W('wale vale wala vala'), CUST) && has(OPEN, ONLY) && !has(W('kiska kiske kisne kitna')) && only(due, adv, clear, CUST, OPEN, ONLY, ALL, LIST, DO, GLUE)) {
    return { do: 'khata', show: has(adv) ? 'adv' : has(clear) ? 'clear' : 'due' };
  }
  const first = W('pehle pahle upar first');
  const sortFill = [OPEN, DO, GLUE, CUST, LIST, first, W('lagao rakho sort')];
  if (has(W('naam nam')) && has(W('lagao sort')) && only(...sortFill)) return { do: 'khata', sort: 'name' };
  if (has(first) && has(due) && has(W('purana purane purani')) && only(due, W('purana purane purani'), ...sortFill)) return { do: 'khata', sort: 'old' };
  if (has(first) && has(due) && has(W('zyada jyada bada')) && only(due, W('zyada jyada bada sabse'), ...sortFill)) return { do: 'khata', sort: 'due' };
  // "Kul milakar kitne grahak hain hamare paas?"
  if (has(CUST) && has(W('kitne kitna kitni')) && only(CUST, W('kitne kitna kitni kul total milakar mila kar milake hamare humare mere apne pas paas'), ALL, DO, GLUE)) return { do: 'khata' };
  if (has(OPEN) && !has(NEW) && has(KHATA, CUST) && only(KHATA, CUST, LIST, ALL, OPEN, DO, GLUE)) return { do: 'khata' };
  if ((tab === 'khata' || tab === 'entries') && has(ALL) && has(OPEN) && only(ALL, OPEN, DO)) return { do: tab };

  /* ---------- joining two customers: "Rames ko Ramesh Patil mein jodo" ---------- */
  if (has(JOIN)) {
    const end = w.findIndex((x) => JOIN.has(x));
    const cut = w.findIndex((x, i) => i > 0 && i < end - 1 && (x === 'ko' || x === 'aur' || (x === 'ka' && KHATA.has(w[i + 1]))));
    if (cut > 0) {
      const trim = (a) => a.filter((x) => !GLUE.has(x) && !['khata', 'khate', 'ek'].includes(x));
      const from = matchCustomers(trim(w.slice(0, cut)), customers), into = matchCustomers(trim(w.slice(cut + 1, end)), customers);
      if (from.length && into.length) return { do: 'merge', from: slim(from), into: slim(into) };
    }
  }

  /* ---------- renaming a customer: "Imran ka naam Imran Khan karo" ---------- */
  const ni = w.indexOf('nam');
  if (ni >= 2 && w[ni - 1] === 'ka' && has(PUT, CHANGE) && !has(W('hata hatao hatado mita mitao mitado delete remove nikalo band'))) {
    const who = known(0, ni - 1);
    if (who.length) return { do: 'rename', who: slim(who), name: title(rawOf(ni + 1, [PUT, CHANGE, W('ab ko ke kar karke sahi theek thik likho badlun')])) };
  }
  return null;
}

const slim = (list) => list.map((c) => ({ id: c.id, name: c.name }));
function shopName(raw) {
  const words = raw.split(/\s+/).filter(Boolean);
  if (words.length > 1 && STORE.has(canon(words[words.length - 1]))) words[words.length - 1] = 'store';
  return title(words.join(' '));
}
