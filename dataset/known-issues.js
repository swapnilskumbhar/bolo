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

  /* ---------- app commands (commands.js), found 2026-12-12 ---------- */
  {
    title: '"Delete everything" and "haan, sab mita do" delete the last entry',
    where: 'commands.js: the wipe rule allows only its own words, so a filler ("haan", "arre", "bhaiya"), "saari" or "everything" makes it return null; parser.js then reads the delete word as undo',
    effect: 'doUndo() runs at once, without asking: the newest entry is gone instead of a refusal.',
    fix: 'Refuse when an "all" word (sab, saari, poora, all, everything) and a delete word come together, whatever else is said; never pass such a sentence on to undo.',
    hits: (c, res) => c.action.do === 'wipe' && res.got.type === 'undo',
  },
  {
    title: '"Galti se hata diya, wapas lao" deletes one more entry',
    where: 'commands.js: the restore rule does not know "se" + "diya" / "gaya" ("hata diya", "delete ho gaya"), so parser.js reads "hata" as undo',
    effect: 'The shopkeeper asks for an entry back and loses another one.',
    fix: 'Treat "wapas lao" as restore whatever comes before it, unless a customer or an amount is named.',
    hits: (c, res) => c.action.do === 'restore' && res.got.type === 'undo',
  },
  {
    title: 'App commands stop working after "haan", "arre", "achha", "ok"',
    where: 'commands.js: only() has no filler words, while parser.js skips them',
    effect: '"Haan khata kholo" asks "Kisko udhaar diya?".',
    fix: 'Drop leading filler words before readCommand() looks at the sentence.',
    hits: (c) => c.group === 'app' && !!c.filler,
  },
  {
    title: '"Didi", "bhai", "ji" after a name hide the customer from app commands',
    where: 'commands.js matchCustomers(): every word must be part of the customer name; the search keeps the honorific in its text',
    effect: '"Sunita didi ka naam badlo" is not understood; "Sunita didi ko dhoondo" searches the entries for "sunita didi" and finds nothing.',
    fix: 'Drop honorifics before matching and from the search text (but keep "Gupta Ji" findable).',
    hits: (c) => c.group === 'app' && !c.filler && /(^|\s)(didi|bhai|bhabhi|aunty|ji|दीदी|भाई|भाभी|आंटी|जी)(?=\s|$)/i.test(c.sentence),
  },
  {
    title: '"Sunita ka khata Imran mein mila do" asks for an udhaar amount',
    where: 'commands.js: the join rule looks for "ko" or "aur" between the names, not "ka khata"',
    effect: 'Joining two customers turns into "Kitne rupaye?" for a new udhaar.',
    fix: 'Also split the names at "ka khata".',
    hits: (c) => c.action.do === 'merge' && /ka khata/i.test(c.sentence),
  },
  {
    title: '"Naam badal ke X karo" saves the name "Ke X"; "naam theek karo" saves "Theek"',
    where: 'commands.js, rename: "ke" and "theek" are not in the words dropped from the new name',
    effect: 'Bolo offers to rename Sunita to "Ke Sunita Devi", or Lakshmi to "Theek". The shopkeeper can still say nahi.',
    fix: 'Drop "ke" after "badal", and treat theek / sahi as "no name given".',
    hits: (c, res) => c.action.do === 'rename' && /^(ke |theek|thik)/i.test(res.got.name || ''),
  },
  {
    title: '"Saari entry dikhao" is read as a saree',
    where: 'commands.js ALL has sara / sare but not "saari"; parser.js then takes "saari" for the Shopping category',
    effect: '"Aaj ki saari entry dikhao" answers with the Shopping spend.',
    fix: 'Add "saari" (सारी) to ALL.',
    hits: (c, res) => res.got.category === 'Shopping' && /(saari|सारी)/i.test(c.sentence),
  },
  {
    title: '"दिसंबर" is not recognised as December',
    where: 'commands.js MONTHS: "दिसंबर" comes out as "disanbar", the pattern expects "disam"',
    effect: 'Bolo opens the current month instead of December. "दिसम्बर" works.',
    fix: 'Let the December pattern take n or m, as the November one does.',
    hits: (c, res) => c.action.do === 'month' && res.got.type !== 'app_command' && /दिसंबर/.test(c.sentence),
  },
];
