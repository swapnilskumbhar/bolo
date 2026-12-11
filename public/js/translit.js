// Hinglish (Roman letters) to Devanagari, for the Android app's on-device Hindi voice.
// That voice (Piper, read through espeak-ng) says Roman words with English sounds: "Sahi hai"
// comes out as "saa-high". Bolo's replies are written in Roman Hinglish, so they are converted
// first: "Sahi hai?" -> "सही है?". Devanagari, digits and punctuation pass through unchanged.
// Pure functions, tested in Node (test/translit.test.js).

// English words and Hindi words whose usual Roman spelling the rules below would get wrong.
const WORDS = {
  // Hindi
  theek: 'ठीक', thik: 'ठीक', haan: 'हाँ', han: 'हाँ', nahi: 'नहीं', nahin: 'नहीं', nhi: 'नहीं',
  hai: 'है', hain: 'हैं', main: 'मैं', mein: 'में', hoon: 'हूँ', hun: 'हूँ', kyun: 'क्यों', kyon: 'क्यों',
  yeh: 'यह', ye: 'ये', woh: 'वह', wo: 'वो', toh: 'तो', kaun: 'कौन', kaunse: 'कौनसे', kaunsa: 'कौनसा',
  lakh: 'लाख', tamatar: 'टमाटर', dukaan: 'दुकान', dukan: 'दुकान', dukaanein: 'दुकानें', chhote: 'छोटे',
  chhota: 'छोटा', baatein: 'बातें', aapka: 'आपका', aapke: 'आपके', aapki: 'आपकी', aapko: 'आपको',
  aapne: 'आपने', aap: 'आप', galla: 'गल्ला', galle: 'गल्ले', patil: 'पाटिल', imran: 'इमरान',
  namaste: 'नमस्ते', dhanyavaad: 'धन्यवाद', rupaye: 'रुपये', rupay: 'रुपये', rs: 'रुपये', paise: 'पैसे',
  thi: 'थी', the: 'थे', tha: 'था', jaye: 'जाए', jayega: 'जाएगा', jayegi: 'जाएगी', jayenge: 'जाएंगे',
  aayega: 'आएगा', aaye: 'आए', gaye: 'गए', naye: 'नए', liye: 'लिए', diye: 'दिए', kiye: 'किए', hue: 'हुए',
  chahiye: 'चाहिए', dijiye: 'दीजिए', kijiye: 'कीजिए', lijiye: 'लीजिए', boliye: 'बोलिए', likhiye: 'लिखिए',
  chuniye: 'चुनिए', kholiye: 'खोलिए', bataiye: 'बताइए', dabaiye: 'दबाइए', chalaiye: 'चलाइए', jodiye: 'जोड़िए',
  jod: 'जोड़', jodo: 'जोड़ो', jodein: 'जोड़ें', thoda: 'थोड़ा', bada: 'बड़ा', padega: 'पड़ेगा', kharida: 'ख़रीदा',
  // Hinglish writes a long "aa" as "a" in these, or uses ट / ड / ड़ where the rules write त / द.
  grahak: 'ग्राहक', khata: 'खाता', khate: 'खाते', khane: 'खाने', khaye: 'खाए', khaya: 'खाया', hat: 'हट', hata: 'हटा',
  hatana: 'हटाना', hatane: 'हटाने', hatao: 'हटाओ', hatayein: 'हटाएं', hatayenge: 'हटाएंगे', 
  wala: 'वाला', wale: 'वाले', wali: 'वाली', walon: 'वालों', wapas: 'वापस', purana: 'पुराना', purane: 'पुराने',
  purani: 'पुरानी', zyada: 'ज़्यादा', jyada: 'ज़्यादा', barabar: 'बराबर', lagataar: 'लगातार', dhyan: 'ध्यान',
  dikhaya: 'दिखाया', dikhao: 'दिखाओ', kuch: 'कुछ', kuchh: 'कुछ', chhod: 'छोड़', jud: 'जुड़', pad: 'पड़',
  dedh: 'डेढ़', dhai: 'ढाई', chalu: 'चालू', upar: 'ऊपर', nikale: 'निकाले', nikala: 'निकाला', lauta: 'लौटा',
  mita: 'मिटा', mitao: 'मिटाओ', kharab: 'ख़राब', awaaz: 'आवाज़', bataya: 'बताया', diwali: 'दिवाली',
  bikri: 'बिक्री', udhar: 'उधार', baki: 'बाकी', galti: 'ग़लती', galat: 'ग़लत', tak: 'तक', hafta: 'हफ़्ता',
  // English
  entry: 'एंट्री', entries: 'एंट्रीज़', cash: 'कैश', paytm: 'पेटीएम', phonepe: 'फ़ोनपे', gpay: 'जीपे',
  whatsapp: 'व्हाट्सऐप', number: 'नंबर', mobile: 'मोबाइल', phone: 'फ़ोन', save: 'सेव', saved: 'सेव',
  backup: 'बैकअप', button: 'बटन', advance: 'एडवांस', balance: 'बैलेंस', file: 'फ़ाइल', excel: 'एक्सेल',
  report: 'रिपोर्ट', record: 'रिकॉर्ड', crate: 'क्रेट', stock: 'स्टॉक', customer: 'कस्टमर', online: 'ऑनलाइन',
  offline: 'ऑफ़लाइन', auto: 'ऑटो', petrol: 'पेट्रोल', zomato: 'ज़ोमैटो', swiggy: 'स्विगी', momos: 'मोमोज़',
  staff: 'स्टाफ़', loan: 'लोन', bank: 'बैंक', total: 'टोटल', sale: 'सेल', delivery: 'डिलीवरी',
  supplier: 'सप्लायर', contact: 'कॉन्टैक्ट', sorry: 'सॉरी', ok: 'ओके', okay: 'ओके', please: 'प्लीज़',
  cancel: 'कैंसल', undo: 'अनडू', delete: 'डिलीट', edit: 'एडिट', share: 'शेयर', mic: 'माइक', app: 'ऐप',
  internet: 'इंटरनेट', cloud: 'क्लाउड', print: 'प्रिंट', kilo: 'किलो', kg: 'किलो', litre: 'लीटर',
  packet: 'पैकेट', box: 'बॉक्स', rent: 'रेंट', bill: 'बिल', light: 'लाइट', recharge: 'रिचार्ज',
  salary: 'सैलरी', shop: 'शॉप', and: 'एंड', amount: 'अमाउंट', digit: 'डिजिट', book: 'बुक',
  morning: 'मॉर्निंग', briefing: 'ब्रीफ़िंग', voice: 'वॉइस', 
};

// Spoken letter names, for acronyms like UPI, PDF, CSV.
const LETTERS = {
  a: 'ए', b: 'बी', c: 'सी', d: 'डी', e: 'ई', f: 'एफ़', g: 'जी', h: 'एच', i: 'आई', j: 'जे', k: 'के', l: 'एल', m: 'एम',
  n: 'एन', o: 'ओ', p: 'पी', q: 'क्यू', r: 'आर', s: 'एस', t: 'टी', u: 'यू', v: 'वी', w: 'डब्ल्यू', x: 'एक्स', y: 'वाई', z: 'ज़ेड',
};

// Longest spellings first.
const CONS = [
  ['chh', 'छ'], ['ksh', 'क्ष'], ['ch', 'च'], ['kh', 'ख'], ['gh', 'घ'], ['jh', 'झ'], ['th', 'थ'], ['dh', 'ध'],
  ['ph', 'फ'], ['bh', 'भ'], ['sh', 'श'], ['k', 'क'], ['g', 'ग'], ['c', 'क'], ['j', 'ज'], ['t', 'त'], ['d', 'द'],
  ['n', 'न'], ['p', 'प'], ['b', 'ब'], ['m', 'म'], ['y', 'य'], ['r', 'र'], ['l', 'ल'], ['v', 'व'], ['w', 'व'],
  ['s', 'स'], ['h', 'ह'], ['f', 'फ़'], ['z', 'ज़'], ['q', 'क'], ['x', 'क्स'],
];
// [spelling, letter at the start of a word or after a vowel, sign after a consonant]
const VOWELS = [
  ['aa', 'आ', 'ा'], ['ai', 'ऐ', 'ै'], ['au', 'औ', 'ौ'], ['ee', 'ई', 'ी'], ['ei', 'ए', 'े'], ['ii', 'ई', 'ी'],
  ['oo', 'ऊ', 'ू'], ['uu', 'ऊ', 'ू'], ['a', 'अ', ''], ['i', 'इ', 'ि'], ['u', 'उ', 'ु'], ['e', 'ए', 'े'], ['o', 'ओ', 'ो'],
];
const HALANT = '्';
// A final n after these vowels is nasal: "hain" -> हैं, "logon" -> लोगों. Not after a/aa/i/ee/u/au ("dukaan", "din", "sun").
const NASAL_AFTER = new Set(['ai', 'ei', 'e', 'o', 'oo', 'uu']);

const startsAt = (w, i, list) => list.find(([s]) => w.startsWith(s, i));

/** One Roman word (letters only) to Devanagari by sound. */
export function wordToDevanagari(word) {
  const lower = word.toLowerCase();
  if (WORDS[lower]) return WORDS[lower];
  // Acronyms: UPI, PDF (all capitals, 2 to 4 letters), said letter by letter.
  if (/^[A-Z]{2,4}$/.test(word)) return [...lower].map((c) => LETTERS[c]).join('');
  // "eh" before a consonant is said "ah": pehle -> पहले, rehta -> रहता, reh -> रह.
  const w = lower.replace(/eh(?![aeiou])/g, 'ah');
  let out = '';
  let afterCons = false; // the last thing written was a consonant still waiting for its vowel
  let lastVowel = null;
  for (let i = 0; i < w.length;) {
    const v = startsAt(w, i, VOWELS);
    if (v) {
      const [sp, full, sign] = v;
      const end = i + sp.length === w.length;
      const beforeVowel = !end && !!startsAt(w, i + sp.length, VOWELS);
      if (afterCons) {
        // Long in Hinglish spelling: a final "a" ("diya", "kitna"), an "a" before another vowel
        // ("batao" -> बताओ), a final "i" ("sahi"), and a final "ai" in longer words ("sunai" -> सुनाई).
        if (sp === 'a' && (end || beforeVowel)) out += 'ा';
        else if (sp === 'i' && end) out += 'ी';
        else if (sp === 'ai' && end && w.length > 3) out += 'ाई';
        else out += sign;
      } else {
        // After a vowel: "hua" -> हुआ, "koi" -> कोई.
        out += end && sp === 'a' && lastVowel ? 'आ' : end && sp === 'i' ? 'ई' : full;
      }
      afterCons = false;
      lastVowel = sp;
      i += sp.length;
      continue;
    }
    const c = startsAt(w, i, CONS);
    if (!c) { i++; continue; }
    const [sp, letter] = c;
    const end = i + sp.length === w.length;
    if (sp === 'n' && end && !afterCons && NASAL_AFTER.has(lastVowel)) { out += 'ं'; i++; continue; }
    if (afterCons) out += HALANT; // two consonants in a row join: "kitna" -> कित्ना, "grahak" -> ग्राहक
    out += letter;
    afterCons = true;
    lastVowel = null;
    i += sp.length;
  }
  return out;
}

/** A whole sentence: Roman words converted, everything else kept. Amounts like ₹1,200 become "1200 रुपये". */
export function toDevanagari(text) {
  return String(text ?? '')
    .replace(/₹\s?([\d,]+(?:\.\d+)?)/g, (_, n) => `${n} रुपये`)
    .replace(/(\d),(?=\d)/g, '$1')
    .replace(/(\d)\s?k\b/gi, (_, d) => `${d} हज़ार`)
    .replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, '') // emoji: nothing to say
    .replace(/[A-Za-z]+/g, (m) => wordToDevanagari(m))
    .replace(/\s+/g, ' ')
    .trim();
}
