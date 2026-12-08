// Parser and app bugs found while building the dataset, each confirmed by hand.
// `hits(c, res)` picks the failing cases it explains, so scripts/improve.js can count them on every run.
// Nothing here changes the parser; these are notes for whoever fixes it.
const has = (re) => (c) => re.test(c.sentence);
const gotPerson = (res) => res.got.person || null;

export const knownIssues = [
  {
    title: '"ji" / "jo" / "haan ji" are read as the customer "Gupta Ji"',
    where: 'parser.js matchKnown(): a customer name part that is an honorific ("Ji") has nameKey "j", and one-letter keys match by equality',
    effect: '"Haan ji last wala hata do" becomes "delete customer Gupta Ji"; "Jo abhi likha woh hata do" too. Marathi "झाला" (jhala = stem "jha" + "la") also lands on Gupta Ji.',
    fix: 'Skip honorific parts (ji, bhai, didi...) when building customerParts(), or require nameKey length >= 2 before a match.',
    hits: (c, res) => gotPerson(res) === 'Gupta Ji' && c.action.person !== 'Gupta Ji',
  },
  {
    title: 'English "sent" is matched to the customer Sunita',
    where: 'parser.js: nameKey("sent") = "snt" = nameKey("Sunita"); "sent" is not in any lexicon, so it is not a stop word',
    effect: '"Sent 3000 to papa" asks "Sunita: diye ya mile?"; "Babloo sent 150 on Paytm" goes to Sunita.',
    fix: 'Add sent/send/paid/gave/got/returned/cleared/received to the SEND / PAY_IN lexicons (they then become stop words).',
    hits: (c, res) => /\bsent\b/i.test(c.sentence) && gotPerson(res) === 'Sunita' && c.action.person !== 'Sunita',
  },
  {
    title: 'A correction followed by a comma keeps the first amount',
    where: 'parser.js applyCorrection(): NEG only counts when the very next token is a number; "nahi," / "no," has a separator in between',
    effect: '"Lakshmi ko 1000 nahi, 1500 udhaar diya" saves 1000. "Imran paid 380, no, 15" saves 380.',
    fix: 'Skip separators when looking at the token after nahi/no/नहीं.',
    hits: (c, res) => res.miss === 'amount' && /(nahi|no|नहीं|नाही)\s*,/i.test(c.sentence),
  },
  {
    title: '"saath" / "साठ" (60) is dropped inside a longer number',
    where: 'parser.js NEEDS_CONTEXT contains "saath" (it also means "with"), so "char sau saath" stops at 400',
    effect: '"सात सौ साठ" = 700, "char sau saath" = 400.',
    fix: 'Allow a NEEDS_CONTEXT word when it follows "sau"/"hazaar" (the number has already started).',
    hits: (c, res) => res.miss === 'amount' && /(\bsaath\b|साठ)/i.test(c.sentence),
  },
  {
    title: '"तेईस" (23) is read as 30',
    where: 'parser.js canon(): "तेईस" -> "teees" -> "tis", the same key as "tees" (30), which is registered first',
    effect: '"गीता का तेईस उधार लिखो" saves 30.',
    fix: 'Register Devanagari number words before the Latin ones, or keep a separate exact-match table for Devanagari numbers.',
    hits: (c, res) => res.miss === 'amount' && /तेईस/.test(c.sentence),
  },
  {
    title: 'English period words are never matched (yesterday, today, week)',
    where: 'parser.js query branch compares canonical forms with plain words: canon("yesterday") = "yesterdai", canon("week") = "vik"',
    effect: '"How much did I sell yesterday" answers for today.',
    fix: 'Compare against canon("yesterday") / canon("week") etc., or put the words through L().',
    hits: (c, res) => res.miss === 'period' && c.lang === 'english',
  },
  {
    title: 'Drawer sentences in English and Marathi become sales',
    where: 'parser.js: galla handling needs a GALLA word (galla/galle/drawer) plus Hindi verbs; English "took ... out of", "added ... to", "counted" and Marathi गल्ल्यात / गल्ल्यातून / काढले / टाकले are missing',
    effect: '"Took 2000 out of the drawer" and "गल्ल्यात 4800 आहेत" are saved as sales.',
    fix: 'Add गल्ल्यात/गल्ल्यातून (galyat/galyatun) to GALLA, काढले/took/out to TAKE_OUT, टाकले/added/put to PUT_IN, counted/आहेत to the count path.',
    hits: (c, res) => ['cash_count', 'cash_out', 'cash_in', 'opening'].includes(c.action.type) && res.miss === 'type' && ['english', 'marathi'].includes(c.lang),
  },
  {
    title: '"change" (coins) turns "Put 500 change in the drawer" into an edit of the last entry',
    where: 'parser.js CHANGE lexicon contains "change"; the fix branch runs before the galla branch',
    effect: 'Bolo offers to change the last entry to 500.',
    fix: 'Do not treat "change" as an edit word when a GALLA word or "chhutte" is present.',
    hits: (c, res) => res.got.type === 'fix_entry' && c.action.type === 'cash_in',
  },
  {
    title: '"ghar se laake galle mein 900 daale" is read as cash taken out',
    where: 'parser.js galla branch: BANK_HOME ("ghar") is checked before PUT_IN',
    effect: 'Money brought from home into the drawer is saved as money taken out.',
    fix: 'Check PUT_IN (daale/rakhe) before BANK_HOME, or only use BANK_HOME with "se ... nikale".',
    hits: (c, res) => c.action.type === 'cash_in' && res.got.type === 'cash_out',
  },
  {
    title: 'A new name with no postposition is treated as a sale',
    where: 'parser.js findPersons(): an unknown word needs ko/ne/ka... after it to count as a name',
    effect: '"Rahul 500" is saved as a ₹500 sale instead of asking "diye ya mile?".',
    fix: 'If the only other word is a capitalised unknown word next to the amount, treat it as a name and ask the direction.',
    hits: (c, res) => c.action.type === 'ask' && c.action.question === 'direction' && res.got.type === 'save' && res.got.intent === 'sale',
  },
  {
    title: 'Marathi endings on new names are not split off',
    where: 'parser.js: SUFFIX_POST is only tried for known customers (matchKnown); a new "राहुलला" / "Rahulkadun" is not seen as a name',
    effect: '"राहुलला 4700 उधारी दिली" asks "Kisko udhaar diya?"; "Rahulkadun 900 milale" is saved as a sale.',
    fix: 'In findPersons(), strip la/ne/kadun/cha/chi/che/chya from an unknown word and use the post it gives.',
    hits: (c, res) => c.nameKind === 'new_fused' && res.miss && res.miss !== 'amount',
  },
  {
    title: 'Two-word customers with a Marathi ending ("रमेश पाटीलला") become "which Ramesh?"',
    where: 'parser.js matchKnown(): the surname check compares the whole next word ("patilla") with "patil"',
    effect: 'Bolo asks which Ramesh although the surname was said.',
    fix: 'Strip SUFFIX_POST endings from the surname word too.',
    hits: (c, res) => res.got.type === 'ask' && res.got.question === 'choose_person' && /(Patil|Sharma|पाटील|पाटिल|शर्मा)\S+/i.test(c.sentence) && c.action.type !== 'ask',
  },
  {
    title: 'Person corrections without a postposition ask the direction about the wrong person',
    where: 'parser.js applyCorrection(): the person-correction rule needs ko/ne/ka... before "nahi"',
    effect: '"Sunita nahi, Pinky ne 100 diye" asks "Sunita: diye ya mile?".',
    fix: 'Also treat "<known name> nahi" as a person correction.',
    hits: (c, res) => c.group === 'correction_person' && res.miss,
  },
  {
    title: 'Shop "kharcha" questions answer with household totals (app.js)',
    where: 'app.js answerQuery(): the "spend" branch always calls store.totals(from, to, "ghar")',
    effect: 'In Dukaan mode "aaj dukaan ka kharcha kitna hua" reports the Ghar spend (usually 0). The parser is right; the screen is wrong.',
    fix: 'Use ui.book there (and t.expense + t.purchase for the shop if that is what the owner means).',
    hits: () => false,
    // Fixed: app.js now uses ui.book for spend questions (countAll removed so it drops out of the report).
  },
];
