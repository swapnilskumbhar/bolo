// Voice commands that run the app (commands.js). The Devanagari sentences are what the on-device
// recognizer (Vosk small Hindi) really wrote for each command spoken by a Hindi voice.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readCommand, withOpenCustomer } from '../public/js/commands.js';
import { cases, holdout, customers as evalCustomers } from './eval-cases.js';
import { build, goldCases } from '../dataset/generate.js';
import { CUSTOMERS } from '../dataset/common.js';

const customers = [{ id: 'a', name: 'Ramesh Patil' }, { id: 'b', name: 'Ramesh Sharma' }, { id: 's', name: 'Sunita' }, { id: 'i', name: 'Imran' }];
const shops = [{ id: 'm', name: 'Sharma Kirana', active: true }, { id: 'g', name: 'Gupta Store' }];
const cmd = (t, tab = 'home') => readCommand(t, { customers, shops, tab });
const is = (t, want, tab) => { const r = cmd(t, tab); assert.ok(r, `"${t}" was not understood`); for (const k of Object.keys(want)) assert.deepEqual(r[k], want[k], `${t}: ${k}`); };

test('screens, filters and search', () => {
  is('खाता खोला', { do: 'khata' });
  is('khata kholo', { do: 'khata' });
  is('कल की एंट्री दिखाओ', { do: 'entries', period: 'yesterday', kind: 'all' });
  is('सिर्फ उधार की एंट्री दिखाओ', { do: 'entries', kind: 'credit_given' });
  is('सिर्फ बाकी वाले दिखाओ', { do: 'khata', show: 'due' });
  is('पुराना बाकी पहले दिखाओ', { do: 'khata', sort: 'old' });
  is('सुनीता को ढूंढो', { do: 'search', q: 'sunita', where: 'khata' });
  is('500 wali entry dhoondo', { do: 'search', q: '500', where: 'entries' });
  is('पिछले महीने का रिकॉर्ड दिखाओ', { do: 'month', step: 'last' });
  is('नवम्बर का रिकॉर्ड दिखाओ', { do: 'month', month: 10 });
  is('वापस जाओ', { do: 'back' });
  is('खून पर जाओ', { do: 'screen', tab: 'home' }); // "home par jao" as the recognizer hears it
  is('और दिखाओ', { do: 'more' });
  is('सब दिखाओ', { do: 'entries' }, 'entries');
});

test('real speech from a phone: "entry" misheard, and a week said as 7 days', () => {
  for (const t of ['कल के अंतर देखा', 'कल के अंदर दिखा', 'कल कैंटर दिखा']) is(t, { do: 'entries', period: 'yesterday' });
  is('पिछले सात दिन की एंट्री दिखाओ', { do: 'entries', period: 'week', kind: 'all' });
  is('पिछले सात दिन के इंट्री दिखा', { do: 'entries', period: 'week' });
  is('pichle 7 din ki udhaar entry dikhao', { do: 'entries', period: 'week', kind: 'credit_given' });
  assert.equal(cmd('Kal ki bikri dikhao'), null); // a question: the parser answers with the amount
});

test('customers, entries, shops and settings', () => {
  is('इमरान का नाम इमरान खान करो', { do: 'rename', name: 'Imran Khan' });
  is('इमरान का नाम बदलो', { do: 'rename', name: '' });
  is('सुनीता को इमरान में जोड़ो', { do: 'merge', from: [{ id: 's', name: 'Sunita' }], into: [{ id: 'i', name: 'Imran' }] });
  assert.equal(cmd('Ramesh ko Sunita mein jodo').from.length, 2); // Bolo then asks which Ramesh
  is('आखिरी एंट्री यूपीआई कर दो', { do: 'entry-fix', last: true, mode: 'upi' });
  is('आखिरी एंट्री इमरान के नाम करो', { do: 'entry-fix', to: [{ id: 'i', name: 'Imran' }] });
  is('हटाई हुई एंट्री वापस लाओ', { do: 'restore' });
  is('गुप्ता स्टॉल खोलो', { do: 'shop-open', id: 'g' });
  is('नई दुकान गुप्ता स्टॉर जोड़ो', { do: 'shop-add', name: 'Gupta Store' });
  is('ऑटो से चालू करो', { do: 'setting', key: 'auto', on: true });
  is('घर का खाता खोला', { do: 'book', book: 'ghar' });
  is('sab mita do', { do: 'wipe' }); // refused out loud; never taken for "undo"
});

test('"hata" or "delete" in a sentence never deletes the wrong thing', () => {
  // The parser would read each of these as "undo" and remove the last entry without asking.
  for (const t of ['haan sab mita do', 'arre poora khata mita do', 'भैया सब मिटा दो', 'saari entry hata do', 'Delete everything', 'सगळं पुसून टाका']) is(t, { do: 'wipe' });
  for (const t of ['galti se hata diya, wapas lao', 'galti se delete ho gaya wapas lao', 'hatai hui entry wapas lao']) is(t, { do: 'restore' });
  assert.equal(cmd('Last wala hata do'), null); // undo is still undo
  assert.equal(cmd('theek hai'), null);
});

test('questions about Bolo itself, at any time', () => {
  for (const t of ['बोलो क्या है', 'आप कौन हो', 'कौन हो', 'आप क्या करते हैं', 'क्या करते हो', 'बोलो क्या करता है', 'यह क्या करता है', 'यह क्या है', 'अपने बारे में बताओ', 'आपका नाम क्या है',
    'What is Bolo?', 'Who are you', 'Aap kaun ho?', 'aap kya karte ho']) is(t, { do: 'who' });
  is('आप क्या कर सकते हो', { do: 'help' });
  for (const t of ['Sunita kaun hai', 'kaun baaki hai', 'kya hua', 'Bolo Sunita ko 500 udhaar', 'haan', 'kya hai', 'Mukesh ka hisaab kya hai']) assert.notEqual(cmd(t)?.do, 'who', t);
});

test('titles and words said around a command', () => {
  is('haan khata kholo', { do: 'khata' });
  is('Sunita didi ko dhoondo', { do: 'search', q: 'sunita', where: 'khata' });
  is('Sunita didi ka naam Sunita Devi karo', { do: 'rename', name: 'Sunita Devi' });
  is('सेटिंग उघडा', { do: 'settings' });
});

test('an open customer page gives "iska / isko" a meaning', () => {
  assert.equal(withOpenCustomer('isko 500 udhaar diya', 'Imran'), 'Imran ko 500 udhaar diya');
  assert.equal(cmd(withOpenCustomer('इसका नाम बदलो', 'Imran')).do, 'rename');
});

test('commands that belong to the money parser stay with it', () => {
  for (const t of ['Sunita ka hisaab dikhao', 'Naya khata kholo Sayali ke naam se', 'Sunita ka naam hata do', 'record dikhao', 'Dukaan band', 'Last wala hata do',
    'Entry karo, Yusuf ko 3800 udhaar', 'Auto ke 80 diye', 'Imran ko parchi bhej do', 'Kiska baaki hai dikhao']) assert.equal(cmd(t), null, t);
});

test('no money sentence is ever taken for an app command', () => {
  const tabs = ['home', 'khata', 'entries', 'report'];
  const check = (text, list) => { for (const tab of tabs) assert.equal(readCommand(text, { customers: list, shops, tab }), null, `${tab}: ${text}`); };
  for (const c of [...cases, ...holdout]) check(c[0], evalCustomers);
  const money = (c) => c.intent !== 'app_command'; // the gold group "app" also holds near-misses, which stay in this check
  for (const c of goldCases().filter(money)) check(c.sentence, CUSTOMERS);
  for (const [i, c] of build().cases.filter(money).entries()) if (i % 10 === 0) check(c.sentence, CUSTOMERS);
});

test('"home page par jao", as the phone writes it', () => {
  for (const t of ['होम पेज पर जाएं', 'होम पेज पर जाओ', 'होमपेज पर जाओ', 'home page pe jao']) assert.deepEqual(readCommand(t, { customers: [], book: 'dukaan', tab: 'khata' }), { do: 'screen', tab: 'home' }, t);
});

test('"main kya bol sakta hoon", "kaunse actions hain": opens the list of what can be said', () => {
  const ctx = { customers: [{ id: 'c1', name: 'Sunita' }], shops: [], book: 'dukaan', tab: 'home' };
  for (const t of ['Mai kya bol sakta hu', 'Mai kya kar sakta hu', 'Konse actions hai', 'मैं क्या बोल सकता हूं', 'मैं क्या कर सकता हूँ', 'मैं यहाँ क्या कर सकता हूं', 'कौन सी एक्शन है',
    'कौन कौन से एक्शन है', 'क्या क्या एक्शन हैं', 'ऐक्शन दिखाओ', 'कौन सी कमान है', 'मुझे क्या बोलना है', 'मैं क्या बोल सकता हूं था', 'मैं क्या बोल सकता हूं आगे', 'मैं क्या बोल सकता हूं है']) assert.deepEqual(readCommand(t, ctx), { do: 'help' }, t);
  for (const t of ['Sunita kya kar sakti hai', 'Sunita ko kya bola', 'kya kharcha hua', 'aaj kya kiya', 'kaun sa grahak hai', 'kamaan 200 ki li', 'Sunita ko 300 udhaar diya']) assert.notDeepEqual(readCommand(t, ctx), { do: 'help' }, t);
  for (const t of ['aap kaun ho', 'आप कौन हैं वह']) assert.deepEqual(readCommand(t, ctx), { do: 'who' }, t);
});

test('"naam badalkar Mukesh Jadhav karo": "badalkar" is not part of the name', () => {
  assert.equal(readCommand('मुकेश का नाम बदलकर मुकेश जाधव करो', { customers: [{ id: '1', name: 'Mukesh' }], shops: [], book: 'dukaan', tab: 'home' }).name, 'Mukesh Jadhav');
});
