// Hinglish -> Devanagari for the Android app's on-device Hindi voice (public/js/translit.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toDevanagari, wordToDevanagari } from '../public/js/translit.js';

const LATIN = /[A-Za-z]/;

test('read-backs come out fully in Devanagari', () => {
  const cases = {
    'Sunita, 300 udhaar. Sahi hai?': 'सुनिता, 300 उधार. सही है?',
    'Theek se sunai nahi diya. Ek baar phir boliye.': 'ठीक से सुनाई नहीं दिया. एक बार फिर बोलिए.',
    'Naye grahak ka naam boliye ya likhiye.': 'नए ग्राहक का नाम बोलिए या लिखिए.',
    'Imran ka number save ho gaya.': 'इमरान का नंबर सेव हो गया.',
  };
  for (const [hi, want] of Object.entries(cases)) assert.equal(toDevanagari(hi), want);
});

test('sound rules for words not in the dictionary', () => {
  assert.equal(wordToDevanagari('diya'), 'दिया'); // final a is long
  assert.equal(wordToDevanagari('sahi'), 'सही'); // final i is long
  assert.equal(wordToDevanagari('batao'), 'बताओ'); // a before a vowel is long
  assert.equal(wordToDevanagari('hua'), 'हुआ'); // a after a vowel
  assert.equal(wordToDevanagari('koi'), 'कोई');
  assert.equal(wordToDevanagari('logon'), 'लोगों'); // nasal ending
  assert.equal(wordToDevanagari('sun'), 'सुन'); // but not after a plain u
  assert.equal(wordToDevanagari('bikri'), 'बिक्री'); // consonants join
  assert.equal(wordToDevanagari('rehta'), 'रह्ता'); // eh before a consonant is ah
  assert.equal(wordToDevanagari('sunai'), 'सुनाई');
});

test('acronyms are spelled, amounts get rupees, emoji are dropped', () => {
  assert.equal(toDevanagari('UPI se'), 'यूपीआई से');
  assert.equal(toDevanagari('Kul ₹1,200 baaki'), 'कुल 1200 रुपये बाकी');
  assert.equal(toDevanagari('Zomato pe 2k gaye'), 'ज़ोमैटो पे 2 हज़ार गए');
  assert.equal(toDevanagari('✓ Likh diya 🙏'), 'लिख दिया');
});

test('Devanagari, digits and punctuation pass through', () => {
  assert.equal(toDevanagari('सुनीता को 460 दिए?'), 'सुनीता को 460 दिए?');
  assert.equal(toDevanagari(''), '');
  assert.equal(toDevanagari(null), '');
});

test('no Roman letters are left for any word the app says', () => {
  const sample = 'Aaj ka haal: kal ki bikri, kiska baaki hai, galle mein kitna cash, Sunita wali entry hata do, backup bhejo, '
    + 'Kaunse Ramesh? Patil ya Sharma? Aapne diye ya aapko mile? WhatsApp pe parchi bhej di. Mahine ka record PDF.';
  assert.doesNotMatch(toDevanagari(sample), LATIN);
});
