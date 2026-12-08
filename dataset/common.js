// Shared by the dataset generator, the gold set, the benchmark and the improve loop.

// The khata every case runs against (unless a case brings its own `customers`).
// Same people as test/eval-cases.js: two Rameshes on purpose, so "Ramesh" alone must be asked about.
export const CUSTOMERS = [
  { id: 'c1', name: 'Ramesh Patil' }, { id: 'c2', name: 'Ramesh Sharma' }, { id: 'c3', name: 'Sunita' },
  { id: 'c4', name: 'Imran' }, { id: 'c5', name: 'Pinky' }, { id: 'c6', name: 'Gupta Ji' }, { id: 'c7', name: 'Lakshmi' },
];
export const RAMESHES = ['Ramesh Patil', 'Ramesh Sharma'];

/* ---------------- label builders (used by generate.js and gold-source.js) ---------------- */
const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
/** A money entry Bolo should read back and save on "haan". */
export const SAVE = (intent, amount, person = null, extra = {}) => {
  if (intent === 'cash_out' || intent === 'cash_in') return { type: intent, amount };
  return clean({ type: 'save', intent, amount, person, ...extra });
};
/** A follow-up question. extra may hold intent / person / amount / candidates to check too. */
export const ASK = (question, extra = {}) => clean({ type: 'ask', question, ...extra });
export const CHOOSE_RAMESH = (extra = {}) => ASK('choose_person', { candidates: RAMESHES, ...extra });
export const QUERY = (query, extra = {}) => clean({ type: 'answer_query', query, ...extra });
export const CUST = (op, person, extra = {}) => clean({ type: 'customer_op', op, person, ...extra });
export const FIX = (op, { oldAmount, newAmount, person = null } = {}) => clean({ type: 'fix_entry', op, oldAmount, newAmount, person });
export const COUNT = (amount) => ({ type: 'cash_count', amount });
export const OPENING = (amount) => ({ type: 'opening', amount });
export const UNDO = () => ({ type: 'undo' });
export const BACKUP = () => ({ type: 'backup' });
export const REMIND = (person, all) => ({ type: 'remind', person: person || null, all });
export const NOT_UNDERSTOOD = () => ({ type: 'not_understood' });

/** The parser intent each action corresponds to (for the confusion table). */
export function intentOf(a) {
  switch (a.type) {
    case 'save': return a.intent;
    case 'cash_out': case 'cash_in': case 'opening': case 'cash_count': case 'undo': case 'backup': case 'remind': return a.type;
    case 'answer_query': return 'query';
    case 'customer_op': return 'customer';
    case 'fix_entry': return 'fix';
    case 'ask': return a.intent || (a.question === 'direction' ? 'unclear' : null);
    default: return 'unclear';
  }
}

export function responseKindOf(a) {
  switch (a.type) {
    case 'save': case 'cash_out': case 'cash_in': case 'fix_entry': return 'confirm';
    case 'customer_op': return a.op === 'show' ? 'answer' : 'confirm';
    case 'ask': return 'ask';
    case 'answer_query': case 'remind': case 'cash_count': case 'backup': return 'answer';
    case 'undo': case 'opening': return 'done';
    default: return 'not_understood';
  }
}

const inr = (n) => (n == null ? '?' : Number(n).toLocaleString('en-IN'));
const QTEXT = {
  amount: 'Kitne rupaye?', direction: 'Aapne diye ya aapko mile?', choose_person: 'Kaunse Ramesh? Patil ya Sharma?',
};
/** A short example of what Bolo says. Only the kind is scored, never the words. */
export function exampleResponse(a) {
  const kind = responseKindOf(a);
  const amt = inr(a.amount);
  let text;
  switch (a.type) {
    case 'save': text = {
      credit_given: `${a.person}, ${amt} udhaar. Sahi?`, payment_received: `${a.person} se ${amt}. Sahi?`, sale: `Bikri ${amt}. Sahi?`,
      purchase: `Kharida ${amt}. Sahi?`, expense: `Kharcha ${amt}. Sahi?`, income: `Aamdani ${amt}. Sahi?`,
    }[a.intent]; break;
    case 'cash_out': text = `Galle se ${amt} nikale. Sahi?`; break;
    case 'cash_in': text = `Galle mein ${amt} dale. Sahi?`; break;
    case 'opening': text = `Theek hai, subah galle mein ${amt} rupaye.`; break;
    case 'cash_count': text = `Galle mein ${amt} hain, hone chahiye the …`; break;
    case 'ask': text = a.question === 'person' ? (a.intent === 'credit_given' ? 'Kisko udhaar diya? Naam boliye.' : 'Kisse paise mile? Naam boliye.')
      : a.question === 'choose_person' ? QTEXT.choose_person : QTEXT[a.question]; break;
    case 'answer_query': text = {
      today: 'Aaj bikri …', upi: 'Aaj UPI pe … aaye.', dues: '… log. Kul …', person_balance: `${a.person} ka … baaki hai.`, cash: 'Galle mein … hona chahiye.',
      spend: 'Is mahine … kharch hue.', report: 'Is mahine bikri …, record neeche.', brief: 'Namaste! Kal bikri …',
    }[a.query] || '…'; break;
    case 'customer_op': text = a.op === 'show' ? `${a.person}: … baaki.` : a.op === 'delete' ? `${a.person} ko khate se hata doon? Sahi hai?`
      : `${a.person}${a.phone ? `, number ${a.phone}` : ''}. Sahi hai?`; break;
    case 'fix_entry': text = a.op === 'delete' ? `${a.person ? `${a.person} ki ` : ''}… wali entry hata doon? Sahi hai?` : `… entry ko ${inr(a.newAmount)} karoon? Sahi hai?`; break;
    case 'undo': text = 'Hata diya.'; break;
    case 'backup': text = 'Backup bhejo button dabaiye.'; break;
    case 'remind': text = a.person ? `${a.person} ka … baaki hai. WhatsApp button dabaiye.` : '… logon ka baaki hai.'; break;
    default: text = 'Samajh nahi aaya. Phir se boliye.';
  }
  return a.type === 'ask' ? { kind, question: a.question, example: text } : { kind, example: text };
}

/* ---------------- comparing an expected action with what Bolo did ---------------- */
const HONOR = new Set(['ji', 'bhai', 'bhaiya', 'didi', 'sahab', 'saheb', 'seth', 'aunty', 'uncle', 'madam', 'sir', 'tai', 'kaka']);
/**
 * Loose spelling key for names, so the same name written two ways counts as equal:
 * "Deepak" = "Dipak", "Farhan" = "Pharhan", "Verma ji" = "Varma", "Lakshmi" = "Laxmi".
 * Each word keeps its first letter and its consonants (like the parser's own nameKey); honorifics are dropped.
 */
export function personKey(name) {
  if (!name) return '';
  return String(name).toLowerCase().split(/\s+/).filter((w) => w && !HONOR.has(w)).map((w) => {
    const s = w.replace(/[^a-z]/g, '').replace(/x/g, 'ks').replace(/ph/g, 'f').replace(/w/g, 'v').replace(/z/g, 'j')
      .replace(/([kgcjtdpbs])h/g, '$1').replace(/([a-z])\1+/g, '$1');
    return s ? s[0] + s.slice(1).replace(/[aeiouy]/g, '') : '';
  }).filter(Boolean).join(' ');
}
const sameAmount = (a, b) => (a == null && b == null) || (a != null && b != null && Math.abs(a - b) < 0.01);
const samePerson = (a, b) => personKey(a) === personKey(b);
const splitKey = (s) => (s || []).map((x) => `${x.mode}:${Math.round(x.amount * 100)}`).sort().join(',');

/**
 * Does the actual action match the expected one? Only fields present in `exp` are checked
 * (a field set to null means "must be empty"). Returns null when it matches, else the first field that differs.
 */
export function mismatch(exp, got) {
  if (exp.type !== got.type) return 'type';
  for (const [k, v] of Object.entries(exp)) {
    if (k === 'type') continue;
    const g = got[k];
    let ok;
    if (k === 'amount' || k === 'oldAmount' || k === 'newAmount') ok = sameAmount(v, g);
    else if (k === 'person') ok = v == null ? !g : samePerson(v, g);
    else if (k === 'splits') ok = splitKey(v) === splitKey(g);
    else if (k === 'candidates') ok = (v || []).slice().sort().join('|') === (g || []).slice().sort().join('|');
    else if (k === 'phone') ok = (v || null) === (g || null);
    else ok = (v ?? null) === (g ?? null);
    if (!ok) return k;
  }
  return null;
}

/** Short human-readable form of an action, for tables and reports. */
export function show(a) {
  if (!a) return '';
  const amt = (n) => (n == null ? '' : `₹${inr(n)}`);
  switch (a.type) {
    case 'save': return [a.intent, amt(a.amount), a.person, a.splits ? a.splits.map((s) => `${s.mode} ${inr(s.amount)}`).join('+') : a.mode, a.category]
      .filter(Boolean).join(' · ');
    case 'cash_out': case 'cash_in': case 'opening': case 'cash_count': return `${a.type} · ${amt(a.amount)}`;
    case 'ask': return ['ask ' + a.question, a.intent, a.person, a.amount != null ? amt(a.amount) : '', a.candidates ? a.candidates.join('/') : ''].filter(Boolean).join(' · ');
    case 'answer_query': return ['query ' + a.query, a.period, a.category, a.days ? `${a.days} din` : '', a.person].filter(Boolean).join(' · ');
    case 'customer_op': return ['customer ' + a.op, a.person, a.phone].filter(Boolean).join(' · ');
    case 'fix_entry': return ['fix ' + a.op, a.person, a.oldAmount != null ? `old ${inr(a.oldAmount)}` : '', a.newAmount != null ? `new ${inr(a.newAmount)}` : ''].filter(Boolean).join(' · ');
    case 'remind': return ['remind', a.person, a.all ? 'all' : ''].filter(Boolean).join(' · ');
    default: return a.type;
  }
}
