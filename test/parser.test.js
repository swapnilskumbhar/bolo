import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse, transliterate, yesNo, readAmount, matchOption, readDirection, mergePieces, collapseRepeats, splitEntries } from '../public/js/parser.js';

const customers = [
  { id: 'c1', name: 'Ramesh Patil' },
  { id: 'c2', name: 'Ramesh Sharma' },
  { id: 'c3', name: 'Sunita' },
  { id: 'c4', name: 'Imran' },
];
const P = (t, mode = 'dukaan') => parse(t, { mode, customers });

test('transliterates spoken Hindi', () => {
  assert.equal(transliterate('रमेश'), 'ramesh');
  assert.equal(transliterate('बिकरी'), 'bikree');
  assert.equal(transliterate('इमरान'), 'imraan');
  assert.equal(transliterate('कितना'), 'kitnaa');
  assert.equal(transliterate('५००'), '500');
});

test('credit with ambiguous name asks which Ramesh', () => {
  const r = P('Ramesh ko 460 udhaar diya');
  assert.equal(r.intent, 'credit_given');
  assert.equal(r.amount, 460);
  assert.equal(r.question.type, 'choose_person');
  assert.deepEqual(r.question.options, ['Ramesh Patil', 'Ramesh Sharma']);
});

test('full name resolves the person', () => {
  const r = P('Ramesh Patil ko 460 udhaar diya');
  assert.equal(r.person.id, 'c1');
  assert.equal(r.question, null);
});

test('payment by Paytm', () => {
  const r = P('Sunita ne 200 Paytm kiye');
  assert.equal(r.intent, 'payment_received');
  assert.equal(r.person.id, 'c3');
  assert.equal(r.amount, 200);
  assert.equal(r.mode, 'upi');
});

test('payment in cash, "aa gaye"', () => {
  const r = P('Imran ke 500 rupaye cash aa gaye');
  assert.equal(r.intent, 'payment_received');
  assert.equal(r.person.id, 'c4');
  assert.equal(r.amount, 500);
  assert.equal(r.mode, 'cash');
});

test('Devanagari input from hi-IN recognition', () => {
  const r = P('इमरान के 500 रुपये आ गए');
  assert.equal(r.intent, 'payment_received');
  assert.equal(r.person.id, 'c4');
  assert.equal(r.amount, 500);
  const r2 = P('सुनीता को 300 उधार दिया');
  assert.equal(r2.intent, 'credit_given');
  assert.equal(r2.person.id, 'c3');
  assert.equal(r2.amount, 300);
});

test('split sale with stated total', () => {
  const r = P('Aaj 4500 ki bikri, 3000 cash 1500 PhonePe');
  assert.equal(r.intent, 'sale');
  assert.equal(r.amount, 4500);
  assert.deepEqual(r.splits, [{ mode: 'cash', amount: 3000 }, { mode: 'upi', amount: 1500 }]);
});

test('split sale with aur', () => {
  const r = P('3000 cash aur 1500 google pay se becha');
  assert.equal(r.intent, 'sale');
  assert.equal(r.amount, 4500);
  assert.equal(r.splits.length, 2);
});

test('purchase with quantity and unit, no verb', () => {
  const r = P('Tamatar 3 crate 1200');
  assert.equal(r.intent, 'purchase');
  assert.equal(r.amount, 1200);
  assert.equal(r.items[0].name, 'Tamatar');
  assert.equal(r.items[0].qty, 3);
});

test('personal spends, many items', () => {
  const r = P('Aaj 500 rs ke momos khaye, zomato pe 2k gaye aur auto ke 80', 'ghar');
  assert.equal(r.intent, 'expense');
  assert.equal(r.amount, 2580);
  assert.deepEqual(r.items.map((i) => [i.name, i.amount, i.category]), [
    ['Momos', 500, 'Food'], ['Zomato', 2000, 'Food delivery'], ['Auto', 80, 'Travel'],
  ]);
});

test('goods going out is a sale, goods coming in is a purchase', () => {
  const r = P('49000 का सामान गया है अभी कैश में');
  assert.equal(r.intent, 'sale');
  assert.equal(r.amount, 49000);
  assert.equal(r.mode, 'cash');
  assert.deepEqual(r.items, []);
  assert.equal(P('aaj 2000 ka maal nikla').intent, 'sale');
  assert.equal(P('maal aaya 5000').intent, 'purchase');
  assert.equal(P('mandi se maal liya 3000').intent, 'purchase');
  assert.equal(P('zomato pe 2k gaye', 'ghar').intent, 'expense');
});

test('Indian number words', () => {
  assert.equal(P('petrol dedh hazaar', 'ghar').amount, 1500);
  assert.equal(P('dhai sau ki chai', 'ghar').amount, 250);
  assert.equal(P('sawa sau ka samosa', 'ghar').amount, 125);
  assert.equal(P('saade teen hazaar ka kiraya', 'ghar').amount, 3500);
  assert.equal(P('do hazaar paanch sau ki bikri').amount, 2500);
  assert.equal(P('1,200 ka maal kharida').amount, 1200);
  assert.equal(readAmount('chhe sau'), 600);
});

test('mid-sentence correction', () => {
  const r = P('Sunita ko 500 sorry 600 udhaar diya');
  assert.equal(r.amount, 600);
  assert.equal(r.intent, 'credit_given');
  const r2 = P('Imran ne 300 nahi 350 diye');
  assert.equal(r2.amount, 350);
  assert.equal(r2.intent, 'payment_received');
});

test('unknown money direction asks', () => {
  const r = P('Imran 500');
  assert.equal(r.intent, 'unclear');
  assert.equal(r.question.type, 'direction');
});

test('new customer name', () => {
  const r = P('Raju bhai ko 250 udhaar');
  assert.equal(r.intent, 'credit_given');
  assert.equal(r.person.name, 'Raju');
  assert.equal(r.person.isNew, true);
});

test('missing amount asks', () => {
  const r = P('Sunita ko udhaar diya');
  assert.equal(r.question.type, 'amount');
});

test('queries', () => {
  assert.equal(P('Galle mein kitna cash hona chahiye?').query.type, 'cash');
  assert.equal(P('Aaj kitna kamaya?').query.type, 'today');
  const d = P('Kiska 15 din se zyada baaki hai?');
  assert.equal(d.query.type, 'dues');
  assert.equal(d.query.days, 15);
  const s = P('Is mahine khane pe kitna gaya?', 'ghar');
  assert.equal(s.query.type, 'spend');
  assert.equal(s.query.period, 'month');
  assert.equal(s.query.category, 'Food');
  const b = P('Sunita ka kitna baaki hai');
  assert.equal(b.query.type, 'person_balance');
  assert.equal(b.person.id, 'c3');
  assert.equal(P('mahine ka record banao').query.type, 'report');
});

test('undo and remind', () => {
  assert.equal(P('Last wala hata do').intent, 'undo');
  const r = P('Imran ko WhatsApp pe yaad dilao');
  assert.equal(r.intent, 'remind');
  assert.equal(r.person.id, 'c4');
});

test('Marathi suffixes', () => {
  const r = P('Sunitala 200 udhar dile');
  assert.equal(r.intent, 'credit_given');
  assert.equal(r.person.id, 'c3');
});

test('yes / no / partial fix', () => {
  assert.equal(yesNo('haan').answer, 'yes');
  assert.equal(yesNo('haan sahi hai').answer, 'yes');
  assert.equal(yesNo('theek hai').answer, 'yes');
  // The on-device recognizer (Vosk) heard a phone's "haan sahi hai" as "आप सही है".
  assert.equal(yesNo('आप सही है').answer, 'yes');
  assert.equal(yesNo('bilkul sahi hai').answer, 'yes');
  assert.equal(yesNo('nahi sahi hai').answer, 'no');
  const n = yesNo('nahi 600');
  assert.equal(n.answer, 'no');
  assert.equal(n.rest, '600');
  assert.equal(matchOption('Patil wale', ['Ramesh Patil', 'Ramesh Sharma']), 0);
  assert.equal(matchOption('sharma', ['Ramesh Patil', 'Ramesh Sharma']), 1);
  assert.equal(readDirection('maine udhaar diya'), 'credit_given');
  assert.equal(readDirection('mujhe mile'), 'payment_received');
});

test('customer commands by voice', () => {
  const add = P('Naya grahak Raju, number 98765 43210');
  assert.equal(add.intent, 'customer');
  assert.equal(add.customer.op, 'add');
  assert.equal(add.person.name, 'Raju');
  assert.equal(add.customer.phone, '9876543210');
  const hi = P('नया ग्राहक राजू नंबर 98765 43210');
  assert.equal(hi.customer.op, 'add');
  assert.equal(hi.customer.phone, '9876543210');
  assert.equal(P('Naya grahak Raju Yadav').person.name, 'Raju Yadav');
  const ph = P('Imran ka number +91-98765-43210 hai');
  assert.equal(ph.customer.op, 'phone');
  assert.equal(ph.person.id, 'c4');
  const del = P('Sunita ka khata band karo');
  assert.equal(del.customer.op, 'delete');
  assert.equal(del.person.id, 'c3');
  assert.equal(P('Ramesh ko hata do').candidates.length, 2);
  const show = P('Sunita ka hisaab dikhao');
  assert.equal(show.customer.op, 'show');
  // These must keep their old meaning.
  assert.equal(P('Last wala hata do').intent, 'undo');
  assert.equal(P('Sunita ka kitna baaki hai').intent, 'query');
  assert.equal(P('Ramesh Patil ko 460 udhaar diya').intent, 'credit_given');
});

test('cash count and briefing sentences', () => {
  const c = P('Galle mein 3150 hain');
  assert.equal(c.intent, 'cash_count');
  assert.equal(c.amount, 3150);
  assert.equal(P('गल्ले में तीन हज़ार एक सौ पचास हैं').amount, 3150);
  assert.equal(P('Cash count 2800').intent, 'cash_count');
  assert.notEqual(P('Galle se 500 nikale').intent, 'cash_count');
  assert.equal(P('Galle mein kitna cash hona chahiye?').query.type, 'cash');
  assert.equal(P('Aaj ka haal batao').query.type, 'brief');
});

test('Ghar: money coming in is income, not a sale', () => {
  const r = P('ab salary 2,50,000 aayi', 'ghar');
  assert.equal(r.intent, 'income');
  assert.equal(r.amount, 250000);
  assert.equal(r.category, 'Salary');
  assert.deepEqual(r.items, []);
  assert.equal(P('अब सैलरी 250000 आई', 'ghar').intent, 'income');
  assert.equal(P('bonus mila 5000', 'ghar').intent, 'income');
  assert.equal(P('zomato pe 2k gaye', 'ghar').intent, 'expense');
  assert.equal(P('Aaj 4500 ki bikri').intent, 'sale'); // shop book unchanged
});

test('Devanagari -ए verbs and yes-words do not become item names', () => {
  const cs = [{ id: 'h', name: 'Harshad' }, { id: 's', name: 'Svapnil' }];
  const Q = (t) => parse(t, { mode: 'dukaan', customers: cs });
  const a = Q('स्वप्निल को 7200 हां दिए');
  assert.equal(a.intent, 'credit_given');
  assert.deepEqual(a.items, []);
  assert.equal(Q('हर्षद ने 15000 दिए').intent, 'payment_received');
  assert.equal(Q('हर्षद ने 3000 चुकाए').intent, 'payment_received');
  const d = Q('डॉक्टर को 5200 दिए');
  assert.notEqual(d.intent, 'credit_given');
  assert.equal(d.person, null);
});

// Bugs found by the 67k-sentence benchmark (dataset/improve-report.md).
test('benchmark bugs stay fixed', () => {
  const cs = [{ id: 'c1', name: 'Ramesh Patil' }, { id: 'c2', name: 'Ramesh Sharma' }, { id: 'c3', name: 'Sunita' },
    { id: 'c4', name: 'Imran' }, { id: 'c5', name: 'Pinky' }, { id: 'c6', name: 'Gupta Ji' }, { id: 'c7', name: 'Lakshmi' }];
  const Q = (t, mode = 'dukaan') => parse(t, { mode, customers: cs });
  // "ji" / "haan ji" is never the customer Gupta Ji
  assert.equal(Q('Haan ji last wala hata do').intent, 'undo');
  assert.equal(Q('haan ji Pinky ko 6000 udhaar diya').person.name, 'Pinky');
  assert.equal(Q('आज 2000 चा धंदा झाला').intent, 'sale');
  assert.equal(Q('Gupta ji ko 500 udhaar').person.name, 'Gupta Ji');
  // numbers
  assert.equal(Q('ramesh sharma ko char sau saath udhaar diya').amount, 460);
  assert.equal(Q('गीता का तेईस उधार लिखो').amount, 23);
  assert.equal(Q('Counted the drawer, sixty seven hundred rupees').amount, 6700);
  assert.equal(Q('सीमा जोशीच्या खात्यावर पाच हजार पाचशे लिहा').amount, 5500);
  assert.equal(Q('दीपकला आठ हजार चे सामान उधार दिले').amount, 8000);
  // "sent" is not Sunita
  assert.equal(Q('Sent 3000 to papa', 'ghar').intent, 'expense');
  // drawer in English and Marathi
  assert.equal(Q('Took 2000 out of the drawer').intent, 'cash_out');
  assert.equal(Q('गल्ल्यातून 1000 काढले').intent, 'cash_out');
  assert.equal(Q('गल्ल्यात 4800 आहेत').intent, 'cash_count');
  assert.equal(Q('Put 500 change in the drawer').intent, 'cash_in');
  assert.equal(Q('ghar se laake galle mein 900 daale').intent, 'cash_in');
  assert.equal(Q('opening cash 1500').intent, 'opening');
  // Marathi endings on names
  let r = Q('राहुलला 4700 उधारी दिली');
  assert.equal(r.intent, 'credit_given'); assert.equal(r.person.name, 'Rahul');
  assert.equal(Q('रमेश शर्माला दीडशे उधार दिले').person.name, 'Ramesh Sharma');
  assert.equal(Q('Rahulkadun 900 milale').intent, 'payment_received');
  // corrections
  r = Q('Sunita nahi, Pinky ne 100 diye');
  assert.equal(r.intent, 'payment_received'); assert.equal(r.person.name, 'Pinky');
  assert.equal(Q('Lakshmi ko 1000 nahi, 1500 udhaar diya').amount, 1500);
  assert.equal(Q('Imran paid 380, no, 15').amount, 15);
  // a new name with no postposition asks which way
  assert.equal(Q('Rahul 500').question.type, 'direction');
  // English periods
  assert.equal(Q('How much did I sell yesterday').query.period, 'yesterday');
  assert.equal(Q('How much came on UPI this week').query.period, 'week');
});

test('repeated speech pieces from Android are read once (no double money)', () => {
  assert.equal(mergePieces(['Aruna 300', 'Aruna 300']), 'Aruna 300');
  assert.equal(mergePieces(['Aruna', 'Aruna Aruna', 'Aruna Aruna Aruna 300']), 'Aruna 300');
  assert.equal(mergePieces(['4', '4425', '4425']), '4425');
  assert.equal(mergePieces(['Ramesh ko 500', 'udhaar']), 'Ramesh ko 500 udhaar');
  assert.equal(mergePieces(['Ramesh ko 300 Suresh ko', '300']), 'Ramesh ko 300 Suresh ko 300');
  assert.equal(collapseRepeats('Vejitebalsvejitebalsvejitebals 300 Vejitebals 300'), 'Vejitebals 300');
  assert.equal(P('Aruna Aruna Aruna 300 Aruna 300 udhaar').amount, 300);
  const g = P('Vejitebalsvejitebals 300 Vejitebals 300 kharcha', 'ghar');
  assert.equal(g.items.length, 1);
  assert.equal(g.items[0].amount, 300);
});

test('hundreds glued into one word: charso pacchis', () => {
  assert.equal(P('4 hajar charso pacchis bikri').amount, 4425);
  assert.equal(P('चार हजार चारसौ पच्चीस की बिक्री').amount, 4425);
  assert.equal(P('पेट्रोल आठशे चे भरले', 'ghar').amount, 800);
});

test('numbers said in pieces: digit by digit, spaces, echoes', () => {
  assert.equal(P('Sunita ko five zero zero zero udhaar').amount, 5000);
  assert.equal(P('Sunita ko paanch shunya shunya shunya udhaar').amount, 5000);
  assert.equal(P('two five double zero ki sale').amount, 2500);
  assert.equal(P('Sunita ko 1 25 000 udhaar').amount, 125000);
  assert.equal(P('aaj 4 4425 ki bikri').amount, 4425);
  assert.equal(P('aaj 4 hazaar 4425 ki bikri').amount, 4425);
  assert.equal(P('Sunita ko do teen kilo cheeni 90 udhaar').amount, 90); // a range of kilos, not 23
  assert.equal(P('dohazaar paanchsau ki bikri').amount, 2500);
  assert.equal(P('Pinky ko punch sau udhaar').amount, 500);
  const phone = P('Swapnil ka number add karo eight nine nine eight eight zero six eight three four');
  assert.equal(phone.intent, 'customer');
  assert.equal(phone.customer.phone, '8998806834');
});

test('numbers that are not money, and ranges', () => {
  assert.equal(P('Sunita ne 12 tareekh ko 500 diye').amount, 500);
  assert.notEqual(P('aaj 42 degree garmi hai').intent, 'sale');
  assert.equal(P('Sunita ko 300-400 ka saman diya udhaar').amount, null);
  assert.equal(P('Change Sunita\'s entry from 300 to 330').fix.newAmount, 330);
});

test('openers and endings do not change the meaning', () => {
  assert.equal(P('Entry karo, Imran ko 3800 ka udhaar').intent, 'credit_given');
  assert.equal(P('Sunita ko 300 udhaar likho yaad rakhna').intent, 'credit_given');
  assert.equal(P('Sunita ko yaad dilao').intent, 'remind');
  assert.equal(P('Sunita ko 300 udhaar likho aur kya haal hai').intent, 'credit_given');
  assert.equal(P('bikri likho 1 hazaar charso').intent, 'sale');
});

test('home income, family and corrections of the person', () => {
  assert.equal(P('kiraye ke 8000 aaye', 'ghar').intent, 'income');
  assert.equal(P('salary 50000 credit ho gayi', 'ghar').intent, 'income');
  const b = P('Bete ko 500 pocket money di', 'ghar');
  assert.equal(b.intent, 'expense');
  assert.equal(b.person, null);
  assert.equal(P('Imran ne udhaar ke 1500 wapas kiye').intent, 'payment_received');
  assert.equal(P('Sunita ko 400 udhaar, nahi nahi Pinky ko').person?.name, 'Pinky');
  assert.equal(P('galle se 6560 bank me daale').intent, 'cash_out');
});

test('several entries in one breath are split; one entry stays one', () => {
  const S = (t, mode = 'dukaan') => splitEntries(t, { mode, customers });
  const a = S('Sunita ko 300 udhaar, Imran ne 500 diye aur chai 20 kharcha');
  assert.equal(a.length, 3);
  assert.deepEqual(a.map((x) => [x.result.intent, x.result.amount]), [['credit_given', 300], ['payment_received', 500], ['expense', 20]]);
  assert.equal(a[1].result.person.name, 'Imran');
  // the extra words stay with their entry
  assert.equal(S('Sunita ko 300 udhaar, 2 kilo cheeni aur Imran ne 500 diye')[0].text, 'Sunita ko 300 udhaar, 2 kilo cheeni');
  // not split: one sale with a cash/UPI split, one home expense with items, a correction, an English number
  assert.equal(S('Aaj 4500 ki bikri, 3000 cash 1500 PhonePe'), null);
  assert.equal(S('Aaj 500 ke momos khaye, Zomato pe 2k gaye aur auto ke 80', 'ghar'), null);
  assert.equal(S('Sunita ko 400 udhaar, nahi nahi Imran ko 400 udhaar'), null);
  assert.equal(S('seven hundred and fifty rupees credit to Sunita'), null);
  assert.equal(S('Sunita ko 300 udhaar'), null);
});

test('end of the day phrases open the day summary', () => {
  for (const s of ['din ka hisaab', 'shaam ka hisaab batao', 'दिन का हिसाब', 'dukaan band kar raha hoon', 'close the day']) {
    const r = P(s);
    assert.equal(r.intent, 'query', s);
    assert.equal(r.query.night, true, s);
  }
  assert.equal(P('kiska 15 din se zyada baaki hai').query.night, undefined);
});

test('English number words written in Devanagari (the on-device recognizer, Vosk)', () => {
  const customers = [{ id: 'c4', name: 'Imran' }, { id: 'c3', name: 'Sunita' }];
  assert.equal(parse('इमरान ने फाइव हंड्रेड दिए', { customers }).amount, 500);
  assert.equal(parse('सुनीता को टू थाउजेंड उधार दिया', { customers }).amount, 2000);
  assert.equal(parse('इमरान का नंबर नाइन एट सेवन सिक्स फाइव फोर थ्री टू वन जीरो है', { customers }).customer.phone, '9876543210');
  assert.equal(transliterate('नाइन एट डबल सेवन'), 'nine eight double seven');
});

test('"parchi bhej do": the receipt for a customer, not an entry', () => {
  const customers = [{ id: 'c4', name: 'Imran' }, { id: 'c3', name: 'Sunita' }, { id: 'c1', name: 'Ramesh Patil' }, { id: 'c2', name: 'Ramesh Sharma' }];
  const p = (s) => parse(s, { customers });
  assert.equal(p('Imran ko parchi bhej do').intent, 'parchi');
  assert.equal(p('Imran ko parchi bhej do').person.id, 'c4');
  assert.equal(p('इमरान को पर्ची भेज दो').person.id, 'c4'); // पर्ची is not split into पर + ची
  assert.equal(p('सुनीताची पर्ची पाठवा').person.id, 'c3');
  assert.equal(p('Sunita ki raseed bhejo').intent, 'parchi');
  assert.equal(p('Imran ko WhatsApp pe parchi bhejo').intent, 'parchi'); // not a reminder
  assert.equal(p('parchi bhejo').person, null); // no name: the latest entry
  assert.equal(p('Ramesh ko parchi bhejo').candidates.length, 2); // asks which Ramesh
  assert.equal(p('Imran ko reminder bhejo').intent, 'remind');
  assert.notEqual(p('Imran ko 500 ki parchi').intent, 'parchi'); // with an amount it is not the command
});

test('"is mahine ka hisaab", "aaj ka hisaab": a question without "kitna" or "batao"', () => {
  const p = (t, book) => parse(t, { mode: book, customers: [{ id: "c1", name: "Mukesh" }] });
  for (const [t, period] of [['इस महीने का हिसाब', 'month'], ['आज का हिसाब', 'today'], ['is mahine ka pura hisaab', 'month'], ['kal ka hisaab', 'yesterday']]) {
    for (const book of ['ghar', 'dukaan']) { const r = p(t, book); assert.equal(r.intent, 'query', t); assert.equal(r.query.period, period, t); }
  }
  assert.notEqual(p('pichhle mahine ka hisaab', 'ghar').intent, 'query'); // not answered with this month's numbers
  assert.equal(p('aaj ka hisaab 500', 'dukaan').intent === 'query', false);
});

test('aamdani at home: an entry with an amount, a question about income without one', () => {
  const r = parse('पचास हजार रुपए की आमदनी है', { mode: 'ghar', customers: [] });
  assert.equal(r.intent, 'income'); assert.equal(r.amount, 50000);
  const q = parse('इस महीने की आमदनी कितनी है', { mode: 'ghar', customers: [] });
  assert.equal(q.query.type, 'income'); assert.equal(q.query.period, 'month');
});

test('"is mahine ka kharcha", "aaj ki bikri", "saat din ka kharcha dikhao": questions, not entries', () => {
  const q = (t, mode) => parse(t, { mode, customers: [] });
  for (const t of ['इस महीने का खर्चा', 'इस महीने का खर्चा थी']) { const r = q(t, 'ghar'); assert.equal(r.query?.type, 'spend', t); assert.equal(r.query.period, 'month', t); }
  assert.equal(q('आज की बिक्री', 'dukaan').query?.type, 'today');
  assert.equal(q('सात दिन का खर्चा दिखाओ', 'ghar').query?.period, 'week');
  for (const [t, n] of [['aaj ka kharcha 500', 500], ['आज की बिक्री तीन हजार', 3000]]) { const r = q(t, 'dukaan'); assert.notEqual(r.intent, 'query', t); assert.equal(r.amount, n, t); }
  assert.equal(q('इंटरेस्ट दो लाख रुपए आ गया', 'ghar').intent, 'income');
});
