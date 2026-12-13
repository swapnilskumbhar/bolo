// Bolo rule-based voice parser.
// Turns one spoken sentence (Hinglish, Hindi in Devanagari, some Marathi and English)
// into a structured money entry. No network and no API key needed.
// Pure functions only, so the same file runs in the browser and in Node tests.

/* ------------------------------------------------------------------ */
/* 1. Devanagari -> Latin (speech recognition in hi-IN returns Hindi)  */
/* ------------------------------------------------------------------ */
const DEV_DIGITS = '०१२३४५६७८९';
const VOWELS = { 'अ': 'a', 'आ': 'aa', 'इ': 'i', 'ई': 'ee', 'उ': 'u', 'ऊ': 'oo', 'ऋ': 'ri', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au', 'ऑ': 'o', 'ॲ': 'e' };
const MATRAS = { 'ा': 'aa', 'ि': 'i', 'ी': 'ee', 'ु': 'u', 'ू': 'oo', 'ृ': 'ri', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ॉ': 'o', 'ॅ': 'e' };
const CONS = {
  'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'n', 'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'n',
  'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n', 'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n',
  'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm', 'य': 'y', 'र': 'r', 'ल': 'l', 'ळ': 'l', 'व': 'v',
  'श': 'sh', 'ष': 'sh', 'स': 's', 'ह': 'h',
  'क़': 'k', 'ख़': 'kh', 'ग़': 'g', 'ज़': 'z', 'ड़': 'r', 'ढ़': 'rh', 'फ़': 'f', 'य़': 'y',
};
const NUKTA_CONS = { 'क': 'k', 'ख': 'kh', 'ग': 'g', 'ज': 'z', 'ड': 'r', 'ढ': 'rh', 'फ': 'f', 'य': 'y' };
const VIRAMA = '्', NUKTA = '़', ANUSVARA = 'ं', CHANDRA = 'ँ', VISARGA = 'ः';

const isCons = (ch) => ch !== undefined && CONS[ch] !== undefined;
const isDevLetter = (ch) => ch !== undefined && (isCons(ch) || VOWELS[ch] !== undefined || MATRAS[ch] !== undefined ||
  ch === VIRAMA || ch === NUKTA || ch === ANUSVARA || ch === CHANDRA || ch === VISARGA);

// Does the consonant at index j carry a vowel (matra or inherent 'a' mid-word)?
function consHasVowel(ch, j) {
  let k = j + 1;
  if (ch[k] === NUKTA) k++;
  const nx = ch[k];
  if (nx === VIRAMA) return false;
  if (MATRAS[nx] !== undefined) return true;
  return isDevLetter(nx);
}

// English number words that the on-device recognizer (Vosk) writes in Devanagari: "नाइन एट सेवन"
// for a phone number, "फाइव हंड्रेड" for 500. Read as the English words the number lexicon knows.
const DEV_ENGLISH_NUMS = Object.fromEntries(Object.entries({
  zero: 'जीरो ज़ीरो', one: 'वन', two: 'टू', three: 'थ्री', four: 'फोर फ़ोर', five: 'फाइव फ़ाइव फाईव', six: 'सिक्स',
  seven: 'सेवन', eight: 'एट एइट', nine: 'नाइन', ten: 'टेन', eleven: 'इलेवन', twelve: 'ट्वेल्व', thirteen: 'थर्टीन',
  fourteen: 'फोर्टीन', fifteen: 'फिफ्टीन', sixteen: 'सिक्सटीन', seventeen: 'सेवनटीन', eighteen: 'एटीन', nineteen: 'नाइनटीन',
  twenty: 'ट्वेंटी ट्वेन्टी', thirty: 'थर्टी', forty: 'फोर्टी', fifty: 'फिफ्टी', sixty: 'सिक्सटी', seventy: 'सेवेंटी सेवनटी',
  eighty: 'एटी', ninety: 'नाइंटी नाइन्टी', hundred: 'हंड्रेड हन्ड्रेड', thousand: 'थाउजेंड थाउज़ेंड थाउसेंड थाउजंड',
  double: 'डबल', triple: 'ट्रिपल',
}).flatMap(([en, devs]) => devs.split(' ').map((d) => [d, en])));

export function transliterate(text) {
  text = String(text).replace(/[\u0900-\u097F]+/g, (w) => DEV_ENGLISH_NUMS[w] ?? w);
  const ch = [...String(text)];
  let out = '';
  let syl = 0; // syllables written in the current word (for schwa deletion)
  for (let i = 0; i < ch.length; i++) {
    const c = ch[i];
    const d = DEV_DIGITS.indexOf(c);
    if (d >= 0) { out += d; syl = 0; continue; }
    if (VOWELS[c] !== undefined) { out += VOWELS[c]; syl++; continue; }
    if (isCons(c)) {
      // व joined to a consonant sounds "w": स्वप्निल -> Swapnil, अश्विनी -> Ashwini.
      let base = c === 'व' && ch[i - 1] === VIRAMA ? 'w' : CONS[c];
      let j = i + 1;
      if (ch[j] === NUKTA) { base = NUKTA_CONS[c] ?? base; j++; }
      const nx = ch[j];
      if (nx === VIRAMA) { out += base; i = j; continue; }
      if (MATRAS[nx] !== undefined) { out += base + MATRAS[nx]; i = j; syl++; continue; }
      i = j - 1;
      if (!isDevLetter(nx)) { out += base; syl++; continue; } // word end: no schwa
      if (nx === ANUSVARA || nx === CHANDRA || nx === VISARGA) { out += base + 'a'; syl++; continue; }
      if (syl > 0 && isCons(nx) && consHasVowel(ch, j)) { out += base; continue; } // बिकरी -> bikri
      out += base + 'a'; syl++; continue;
    }
    if (c === ANUSVARA || c === CHANDRA) { out += 'n'; continue; }
    if (c === VISARGA) { out += 'h'; continue; }
    if (MATRAS[c] !== undefined) { out += MATRAS[c]; continue; }
    if (c === VIRAMA || c === NUKTA) continue;
    if (c === '।' || c === '॥') { out += ' . '; syl = 0; continue; }
    out += c; syl = 0;
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* 2. Canonical spelling so "udhaar/udhar/उधार" all look the same      */
/* ------------------------------------------------------------------ */
export function canon(w) {
  let s = String(w).toLowerCase();
  s = s.replace(/aa+/g, 'a').replace(/eee+/g, 'ei').replace(/ee+/g, 'i').replace(/ii+/g, 'i').replace(/oo+/g, 'u').replace(/uu+/g, 'u')
    .replace(/w/g, 'v').replace(/z/g, 'j').replace(/ph/g, 'f').replace(/q/g, 'k').replace(/chh/g, 'ch')
    .replace(/([bcdfghjklmnprstvy])\1+/g, '$1');
  // Devanagari verb endings -ए come out as "die/lie/kie/aae/chukaae"; spell them like "diye/liye/kiye/aaye/chukaye".
  s = s.replace(/([^aeiouy])ie$/, '$1iye').replace(/ae$/, 'aye');
  if (s.length > 2) s = s.replace(/y$/, 'i');
  return s;
}

// Lexicons may mix Latin and Devanagari spellings; both end up in the same canonical form.
const L = (s) => new Set(s.split(/\s+/).filter(Boolean).map((w) => canon(transliterate(w))));

/* ------------------------------------------------------------------ */
/* 3. Lexicons                                                         */
/* ------------------------------------------------------------------ */
const NUM_WORDS = {
  ek: 1, one: 1, do: 2, two: 2, teen: 3, tin: 3, three: 3, char: 4, chaar: 4, four: 4, paanch: 5, panch: 5, five: 5,
  chhe: 6, chhah: 6, six: 6, saat: 7, seven: 7, aath: 8, eight: 8, nau: 9, nine: 9, das: 10, ten: 10,
  gyarah: 11, gyara: 11, eleven: 11, barah: 12, twelve: 12, terah: 13, thirteen: 13, chaudah: 14, fourteen: 14, pandrah: 15, fifteen: 15,
  sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  solah: 16, satrah: 17, atharah: 18, unnis: 19, bees: 20, twenty: 20, pachees: 25, pachis: 25, tees: 30, thirty: 30,
  chalis: 40, chaalis: 40, forty: 40, pachaas: 50, pachas: 50, fifty: 50, sixty: 60, sattar: 70, seventy: 70,
  assi: 80, eighty: 80, nabbe: 90, ninety: 90,
};
// Hindi has a separate word for every number up to 100. Chrome writes them in Devanagari,
// so each one is listed in Devanagari and in common Latin spellings.
const HINDI_NUMS = [
  'एक', 'दो', 'तीन', 'चार', 'पांच पाँच', 'छह छः छे', 'सात', 'आठ', 'नौ', 'दस', 'ग्यारह', 'बारह', 'तेरह', 'चौदह', 'पंद्रह पन्द्रह',
  'सोलह', 'सत्रह', 'अठारह अट्ठारह', 'उन्नीस', 'बीस', 'इक्कीस ikkis', 'बाईस bais', 'तेईस teis', 'चौबीस chaubis', 'पच्चीस pachchis',
  'छब्बीस chhabbis', 'सत्ताईस sattais', 'अट्ठाईस atthais', 'उनतीस untis', 'तीस', 'इकतीस ikattis iktis', 'बत्तीस battis', 'तैंतीस taintis tetis',
  'चौंतीस chauntis', 'पैंतीस paintis', 'छत्तीस chhattis', 'सैंतीस saintis', 'अड़तीस artis adtis', 'उनतालीस untalis', 'चालीस', 'इकतालीस iktalis',
  'बयालीस bayalis', 'तैंतालीस taintalis', 'चवालीस chavalis', 'पैंतालीस paintalis', 'छियालीस chhiyalis', 'सैंतालीस saintalis', 'अड़तालीस artalis adtalis',
  'उनचास unchas', 'पचास', 'इक्यावन ikyavan', 'बावन bavan', 'तिरेपन tirepan', 'चौवन chauvan', 'पचपन pachpan', 'छप्पन chhappan',
  'सत्तावन sattavan', 'अट्ठावन atthavan', 'उनसठ unsath', 'साठ saath', 'इकसठ iksath', 'बासठ basath', 'तिरसठ tirsath', 'चौंसठ chaunsath',
  'पैंसठ painsath', 'छियासठ chhiyasath', 'सड़सठ sarsath sadsath', 'अड़सठ arsath adsath', 'उनहत्तर unhattar', 'सत्तर', 'इकहत्तर ikhattar', 'बहत्तर bahattar',
  'तिहत्तर tihattar', 'चौहत्तर chauhattar', 'पचहत्तर pachhattar', 'छिहत्तर chhihattar', 'सतहत्तर sathattar', 'अठहत्तर athhattar', 'उन्यासी unyasi',
  'अस्सी', 'इक्यासी ikyasi', 'बयासी bayasi', 'तिरासी tirasi', 'चौरासी chaurasi', 'पचासी pachasi', 'छियासी chhiyasi', 'सत्तासी sattasi',
  'अट्ठासी atthasi', 'नवासी navasi', 'नब्बे', 'इक्यानवे ikyanve', 'बानवे banve', 'तिरानवे tiranve', 'चौरानवे chauranve', 'पचानवे pachanve',
  'छियानवे chhiyanve', 'सत्तानवे sattanve', 'अट्ठानवे atthanve', 'निन्यानवे ninyanve',
];
// Marathi hundreds said as one word: दीडशे (150), अडीचशे (250), दोनशे (200)...
const MARATHI_NUMS = { 'एकशे ekshe': 100, 'सव्वाशे savvashe': 125, 'पावणेदोनशे': 175, 'साडेतीनशे': 350, 'दीडशे didshe': 150, 'अडीचशे adichshe': 250, 'शंभर shambhar': 100, 'दोनशे donshe': 200, 'तीनशे tinshe': 300,
  'चारशे charshe': 400, 'पाचशे pachshe': 500, 'सहाशे sahashe': 600, 'सातशे satshe': 700, 'आठशे athshe': 800, 'नऊशे naushe': 900 };
// Marathi words that differ from Hindi (दोन 2, पाच 5, सहा 6, दहा 10, वीस 20, पन्नास 50, ऐंशी 80, नव्वद 90).
const MARATHI_SMALL = { 'अकरा akra': 11, 'बारा': 12, 'तेरा': 13, 'चौदा chauda': 14, 'पंधरा pandhra': 15, 'सोळा sola': 16, 'सतरा satra sattra': 17, 'अठरा athra': 18, 'एकोणीस ekonis': 19,
  'एकवीस ekvis': 21, 'बावीस bavis': 22, 'तेवीस tevis': 23, 'चोवीस chovis': 24, 'पंचवीस panchvis': 25, 'सव्वीस savvis': 26, 'सत्तावीस sattavis': 27, 'अठ्ठावीस aththavis': 28, 'एकोणतीस ekontis': 29,
  'पस्तीस pastis': 35, 'पंचेचाळीस': 45, 'पंचावन्न': 55, 'साठ': 60, 'पासष्ट': 65, 'सत्तर': 70, 'पंच्याहत्तर panchyahattar': 75, 'पंच्याऐंशी': 85, 'पंच्याण्णव': 95, 'दोन don': 2, 'पाच pach': 5, 'सहा saha': 6, 'नऊ': 9, 'दहा daha': 10, 'वीस vis': 20, 'चाळीस': 40, 'पन्नास pannas': 50, 'ऐंशी ainshi': 80, 'नव्वद navvad': 90 };
// Hundreds glued into one word by recognition: "charso", "paanchsau", "चारसौ".
const GLUED_HUNDREDS = [['ek एक', 1], ['do दो', 2], ['teen tin तीन', 3], ['char chaar चार', 4], ['paanch panch पांच पाँच', 5],
  ['chhe छह', 6], ['saat सात', 7], ['aath आठ', 8], ['nau नौ', 9]];
const NUM = new Map(Object.entries(NUM_WORDS).map(([k, v]) => [canon(k), v]));
// How speech recognition mishears number words: 'punch sau', 'tree hundred', 'she sau', 'baees'.
for (const [w, v] of [['unchalis', 39], ['unchaalis', 39], ['athara', 18], ['athaara', 18], ['chautis', 34], ['chaunthis', 34], ['nabbay', 90], ['nabbe', 90], ['navve', 90], ['teyis', 23], ['teis', 23],
  ['pichattar', 75], ['pichhattar', 75], ['pachattar', 75], ['chhiyasi', 86], ['bahattar', 72], ['pentalis', 45], ['paintalis', 45], ['tetalis', 43], ['tentalis', 43], ['punch', 5], ['tree', 3], ['she', 6], ['baees', 22], ['bayees', 22], ['tees', 30], ['satra', 17], ['sattra', 17], ['unees', 19], ['ikkees', 21]]) if (!NUM.has(canon(w))) NUM.set(canon(w), v);
for (const w of L('pacchis pachchees pacchees pachiss')) if (!NUM.has(w)) NUM.set(w, 25);
for (const [words, v] of GLUED_HUNDREDS) for (const w of words.split(' ')) for (const h of /[a-z]/.test(w) ? ['so', 'sau', 'saw', 'sow'] : ['सौ', 'सो']) {
  for (const k of L(w + h)) if (!NUM.has(k)) NUM.set(k, v * 100);
}
// 'dohazaar', 'charhajar', 'तीनहजार': thousands glued into one word.
for (const [words, v] of GLUED_HUNDREDS) for (const w of words.split(' ')) for (const h of /[a-z]/.test(w) ? ['hazaar', 'hazar', 'hajar', 'hajaar'] : ['हजार', 'हज़ार']) {
  for (const k of L(w + h)) if (!NUM.has(k)) NUM.set(k, v * 1000);
}
HINDI_NUMS.forEach((words, i) => { for (const w of L(words)) if (!NUM.has(w)) NUM.set(w, i + 1); });
for (const [words, v] of Object.entries(MARATHI_NUMS)) for (const w of L(words)) NUM.set(w, v);
for (const [words, v] of Object.entries(MARATHI_SMALL)) for (const w of L(words)) if (!NUM.has(w)) NUM.set(w, v);
// Words that are numbers only when followed by sau/hazaar/a unit ("likh do" is not 2).
const NEEDS_CONTEXT = L('do ek one chhe saat aath sat saath did adich don punch tree she bara');
// 'saw', 'sow', 'sao': how English recognition often writes 'sau'.
const MULT = new Map([['sau', 100], ['so', 100], ['saw', 100], ['sow', 100], ['sao', 100], ['hundred', 100], ['hajar', 1000], ['hazar', 1000], ['hazaar', 1000], ['hajaar', 1000], ['hazard', 1000], ['hazara', 1000], ['hajara', 1000], ['hazaron', 1000], ['hajaron', 1000], ['hajarom', 1000], ['hazarom', 1000], ['hunred', 100], ['hundered', 100], ['hundredd', 100], ['tousand', 1000], ['thousend', 1000], ['tausand', 1000], ['sou', 100], ['sow', 100],
  ['thousand', 1000], ['k', 1000], ['lakh', 100000], ['lac', 100000], ['lakhs', 100000], ['crore', 1e7], ['karod', 1e7]]
  .map(([k, v]) => [canon(k), v]));
const FRAC = new Map([['dedh', 1.5], ['derh', 1.5], ['dhai', 2.5], ['dhaai', 2.5], ['adha', 0.5], ['aadha', 0.5], ['half', 0.5],
  ['दीड', 1.5], ['अडीच', 2.5]].map(([k, v]) => [canon(transliterate(k)), v]));
const MOD = new Map([['sawa', 0.25], ['sava', 0.25], ['saade', 0.5], ['sade', 0.5], ['sarhe', 0.5], ['saadhe', 0.5], ['paune', -0.25], ['pone', -0.25]]
  .map(([k, v]) => [canon(k), v]));

const UNITS = L('kilo kilos kg kgs kilogram gram grams gm litre litres liter liters ltr crate crates karet packet packets paket pakit pakeet pack packs dozen darjan darzan पाकीट पॅकेट ' +
  'piece pieces pcs pc plate plates box boxes dabba dabbe bori bora peti carton cartons cartoon bottle bottles botal cup glass jodi pair bundle gaddi bag bags sack sacks thaila tray ' +
  'क्रेट किलो केजी ग्राम लीटर पैकेट दर्जन पेटी बोरी डिब्बा डब्बा बोतल कार्टन बंडल ट्रे पीस प्लेट बॉक्स');
const WHOLESALE_UNITS = L('crate crates karet bori bora peti carton cartoon bundle gaddi tray क्रेट पेटी बोरी कार्टन');
const CURRENCY = L('rs rupay rupaye rupaya rupaiya rupaiye rupye rupae rupees rupee rupiya rupiye rupya rupe');
const TIME_UNITS = L('din dino days day mahine mahina month months hafte hafta week weeks saal ghante baje minute');

const CASH = L('cash kesh kaish nakad nagad nakadi haath rokh rokda रोख रोकड कैश केश नकद नगद');
const UPI = L('upi paytm petiem petm paytem phonepe fonpe fonepe gpay googlepay bhim scan scanner qr online transfer neft imps ' +
  'यूपीआई पेटीएम फोनपे फ़ोनपे गूगलपे जीपे ऑनलाइन स्कैन');
const UPI_PHRASES = ['google pay', 'google pe', 'gugal pe', 'gugal pay', 'phone pe', 'phone pay', 'fone pe', 'fon pe', 'fon pay', 'net banking'].map((p) => p.split(' ').map(canon).join(' '));

const CREDIT_STRONG = L('udhar udhaar udhari udhaari likh likho likhdo likhlo likhna khata khate khatey credit ' +
  'chadha chadhao chadhado chadhana चढ़ा चढ़ाओ चढ़ाना चढ़ादो account खात्यावर खात्यात लिहा लिहून लिही lent usne उसने');
// Udhaar coming back: "udhaar ke 1500 wapas kiye", "paid back".
const RETURN = L('wapas vapas lautaye lautaya lauti lauta lautaa chukaya chukaye chukayi chuka returned back repaid परत लौटाए वापस');
const CREDIT_WEAK = L('baki baaki bakaya pending due dues owe owes owed बाकी');
const PAY_IN = L('mile mila mili mil aaye aaya aayi aai aaee aye aagaye aagaya aagayi jama chukaya chukaye chukayi chuka chukta lautaye lautaya ' +
  'wapas vapas lauta lautaa लौटा vasool vasul wasool wasul वसूल received receive recieved returned cleared got credited came मिळाले मिळाली आले आली आला');
const PAY_IN_PHRASES = ['aa gaye', 'aa gaya', 'aa gayi', 'aa gae', 'aa gai', 'aa gaya hai', 'de gaya', 'de gaye', 'de gayi', 'de gae']
  .map((p) => p.split(' ').map(canon).join(' '));
const GIVE = L('diya diye di de dedo dediya dediye deke dena diyela dile dila dili gave give given');
const SEND = L('bheja bheje bheji bhej bhejdiya bhejdiye pathavle sent send transferred पाठवले');
const DID = L('kiye kiya kar kardiye kardiya kiyela kele keli kela');
const SALE = L('becha beche bechi bech bik bika bike biki bikri bikree sale sales sold sell vikle vikla vikli vikri dhandha dhanda धंदा सेल विक्री');
const PURCHASE = L('kharida kharide kharidi kharid kharidna purchase purchased bought mandi stock wholesale supplier ghetle maal ' +
  'distributor agency dealer company होलसेल सप्लायर डिस्ट्रीब्यूटर एजेंसी डीलर कंपनी');
// "Parle wale ko 2400 diye": a "-wala" is someone the shop buys from, not a customer.
const VENDOR_MARK = L('wala wale wali vala vale vali walya valya walyala वाल्या वाल्याला वाल्याकडून');
// Money the shop takes as goods: "maal liya", "150 ki li".
const TOOK = L('liya liye li lie lee mangaya mangaye mangvaya');
const EXPENSE = L('kharch kharcha kharche kharchi kharcha khaya khaye khayi khai piya piye pi laga lage lagi gaye gaya gayi gai gae ' +
  'spent spend bill kiraya rent bhada fees bhara bhare bhari paid safai cleaning');
// "saamaan gaya / maal nikla" = goods went out (sale); "maal aaya / maal liya" = stock came in (purchase).
const GOODS = L('saman samaan saamaan maal stock');
const GOODS_OUT = L('gaya gaye gayi gai gae gya nikla nikle nikli nikal nikala chala chale bika bike biki bik');
const GOODS_IN = L('aaya aaye aayi aya aye aagaya aagaye liya liye li mangaya mangaye mangvaya mangwaya utra utara laya laye layi lae bhara bhare bhari came aala aale aanla आला आले आणला');
const QUERY = L('kitna kitne kitni kiti kaun kon kiska kiske kiski kisne kiske kis batao bata dikhao how much what which who kaunsa कोण कोणाचे कोणाचा कोणाला कोणी');
const UNDO = L('hata hatao hatado hatana mita mitao mitado undo cancel delete remove कैंसल टाका रद्द');
const REMIND = L('yaad reminder reminders remind whatsapp tagada रिमाइंडर रिमाइन्डर आठवण');
// "Imran ko parchi bhej do": the WhatsApp receipt for a customer's latest udhaar or payment.
const PARCHI = L('parchi parchee parchiyan rasid raseed receipt reciept रसीद पर्ची परची रिसीट पावती');
const REPORT = L('report record statement loan pdf रिपोर्ट रिकॉर्ड');
const CORRECTION = L('sorry sori matlab galat actually balki mean');
const NEG = L('nahi nahin nai na no nako');
// Household income (Ghar mode): "salary aayi 50000", "tankhwah mili".
const SALARY = L('salary salari sailri sailree selri selary saileri tankhwah tankhwa tankha tanka pagar pagaar vetan सैलरी तनख्वाह पगार वेतन');
const INCOME = new Set([...SALARY, ...L('income kamai bonus incentive byaj interest intrest intarest aamdani amdani amdni आमदनी बोनस credited')]);
// Money that comes home on its own: rent from a tenant, pension, freelance pay, FD interest.
const HOME_INCOME = L('kiraya kiraye kiraaya kirae kiraya rent bhada bhade bhadyache bhadyacha pension penshan pension freelance fd byaj vyaj dividend refund cashback ' +
  'किराया किराए किराये भाड्याचे भाडे पेंशन पेन्शन फ्रीलांस ब्याज व्याज');
for (const w of HOME_INCOME) INCOME.add(w);
// Managing customers by voice: "Naya grahak Raju, number 98...", "Imran ka number ...", "Raju ko hata do", "Sunita ka hisaab dikhao".
const CUST = L('grahak graahak grahaak customer party');
const ADD_WORDS = L('naya naye nayi new add jodo jod jodna banao create नवीन navin');
const PHONE_WORDS = L('number nambar numbar nanbar mobile mobail phone contact');
const REMOVE = L('hata hatao hatado hatana mita mitao mitado delete remove nikalo band टाका टाक');
const SHOW = L('dikhao dikha dikhado kholo khol open show दाखवा दाखव');
const ACCOUNT_WORDS = L('khata khate khaata account खाता खाते');
const OPEN_ACCOUNT = L('kholo khol kholna kholdo open ughda ughada ughad उघडा उघड');
// Words said around a sentence that are never part of a name.
const FILLER = L('zara jara jaldi jaldise lagech turant thanks thank please plz pls bas itna itnahi hi ok okay theek thik chalo bolo suno dekho listen samjhe samjha haan haa accha achha acha arre are yaar ' +
  'ज़रा जरा जल्दी लगेच प्लीज़ प्लीज बस ठीक चलो सुनो देखो बघा समझे');
const ABOUT = L('ka ki ke kya hai he hain sab pura poora abhi ab total');
const DETAIL = L('hisab hisaab khata details detail entries record account हिशोब हिशेब');
// End-of-day cash count ("galle mein 3150 hain") and the morning briefing ("aaj ka haal batao").
const GALLA = L('galla galle gala gale gali galli drawer till गल्ला गल्ल्यात गल्ल्यातून गल्ल्याला गल्ल्यामध्ये');
const COUNT = L('gin gina gine gini ginti ginke ginliye count counted counting milan milao मोजले मोजली मोजून');
const BRIEF = L('haal hal briefing summary saransh khabar समरी');
// Cash taken out of / put into the drawer, and the morning float.
const TAKE_OUT = L('nikale nikala nikali nikalo nikal nikaale nikaala uthaye uthaya nikle took take taken out withdrew withdraw काढले काढली काढून');
const PUT_IN = L('dale dala dali daale daala dalo rakhe rakha rakhi jode joda put added kept टाकले टाकली ठेवले ठेवली');
const BANK_HOME = L('bank ghar home बैंक घर');
const OPENING = L('subah shuru opening start started savere morning सकाळी');
// Fixing an old entry: "Sunita wali entry 300 nahi 350 thi", "Imran ki entry hata do".
const ENTRY = L('entry entri entries एंट्री इंट्री');
const CHANGE = L('badlo badal badla badli badaldo change edit sudharo sudhar');
const LAST = L('last pichli pichla pichhli pichhla aakhri akhri शेवटची शेवटचा शेवटचे मागची मागचा मागील');
const BACKUP = L('backup bakup bekap बैकअप');

const HONORIFIC = L('bhai ji bhaiya didi aunty aunti anti आंटी uncle sahab saheb seth bhabhi chacha kaka tai mausi dada madam sir');
const STRONG_POST = L('ne ko');
const WEAK_POST = L('ka ke ki se la na kade kadun chi che cha chya sathi s');

// Category words for spends (also used to stop items being read as names).
const CATEGORY_WORDS = {
  'Food': 'food momos momo momoj samosa chai coffee khana khane nashta lunch dinner breakfast pizza burger biryani thali dosa idli vada pav ' +
    'chaat golgappe panipuri maggi chips icecream mithai sweets juice colddrink lassi paratha roti sandwich roll chowmein noodles ' +
    'samose samosey vadapav vadapaav chaha nashta naashta चहा नाश्ता समोसे समोसा चाय खाना वडापाव पिज़्ज़ा',
  'Food delivery': 'zomato jomato zomaito swiggy svigi',
  'Travel': 'fare auto oto rickshaw riksha uber ola rapido cab taxi petrol diesel bus metro train ticket toll parking scooty पेट्रोल डीज़ल ओला ऑटो टिकट टोल',
  'Bills': 'bijli light electricity recharge mobile wifi internet kiraya rent gas cylinder pani water emi dth bill bil ' +
    'लाइट लाईट बिजली रिचार्ज किराया भाडे भाडं वीज gharbhada gharbhade bhada bhaada घरभाडे भाड़ा सिलेंडर गैस बिल',
  'Shopping': 'amazon flipkart myntra meesho kapde kapda shirt shoes jeans saree कपड़े कपडे साड़ी जूते',
  'Groceries': 'vegetable vegetables sabzi sabji bhaji bhajipala ration kirana doodh milk blinkit zepto bigbasket atta chawal dal rashan grocery groceries भाजी किराणा दूध राशन आलू सब्ज़ी सब्जी',
  'Health': 'dawai dawa davai medicine doctor doktar daktar dactor hospital aspatal haspatal chemist clinic test aushadh अस्पताल हॉस्पिटल दवाई दवा डॉक्टर औषध दवाखाना',
  'Education': 'school schul skul tuition tution coaching college kitab kitabe books uniform fee fees class classes kitaben pustak shala स्कूल ट्यूशन कोचिंग कॉलेज किताब किताबें फी फीस क्लास क्लासची शाळा शाळेची पुस्तक',
  'Staff': 'helper helpar naukar ladka ladke larka larke chhotu staff worker karigar kamwali kaamwali maid driver watchman chaukidar ' +
    'chowkidar mistri dhobi boy shopboy kamgar kamgara bai baai bais बाई  कामगार कामगारा हेल्पर नौकर लड़का लड़के कामवाली ड्राइवर चौकीदार कारीगर',
  'Family': 'mummy mummi mammi mumma mom papa pappa daddy beta beti bachche bachcho bachon behen bahen wife biwi patni husband ' +
    'bete betey abbu ammi amma maa babanna aaji aajoba bhau beta बेटे बाबांना आजी आजोबा नानी दादी ' +
    'nani dadi aai mata baba आई बाबा नाना मम्मी पापा बेटा बेटी बच्चों बच्चे बहन बीवी पत्नी पति नानी दादी',
};
// "Ordered food on Zomato" is food delivery; "mummy ki dawai" is health, not family.
const pickCat = (list) => { const cs = list.filter(Boolean); return cs.find((c) => c === 'Food delivery') || cs.find((c) => c !== 'Family') || cs[0] || null; };
const CATEGORY = new Map();
for (const [cat, words] of Object.entries(CATEGORY_WORDS)) for (const w of L(words)) CATEGORY.set(w, cat);
const ITEM_WORDS = L('tamatar pyaz pyaaz aloo gobhi bhindi mirchi adrak lehsun dhaniya cheeni chini sugar tel oil sabun soap biscuit bread ' +
  'anda ande paneer dahi ghee namak masala surf detergent toothpaste shampoo cigarette gutka pan saman samaan maal cheez ' +
  'mandi bazar market dukan dukaan shop bank ghar office atm galla galle gala namkeen namkin biskut polythene polithin thaili ' +
  'बिस्कुट नमकीन चीनी आटा चावल दाल टमाटर प्याज आलू तेल साबुन पॉलिथीन थैली');

const COMMON = L('aaj aj kal abhi maine mene mai main mein me mujhe mujhko humne hum hamne ham ye yeh wo woh vo voh aur and bhi toh to ' +
  'hai hain he tha the thi ho hua hue hui hota hona chahiye chahie liya liye li le lo lena wala wale wali pe par the a an is was of for in on ' +
  'at by with my i it rs sab sabko sabka sabhi total please plz paisa paise paisay pesa payment raqam rakam usne usko unko unhone apne apna ' +
  'mera meri hamara hamari tera aapka aap tum kuch thoda jyada zyada kam upar niche ka ke ki ko ne se phir fir then plus ani tatha hisab ' +
  'hisaab last pichla pichli wala entry abhi abhi kitna kaise kya dilao dila bhejo bhej message msg hai kar karo karna diye gaye aaj ' +
  'today yesterday this week is iss us uss ye saare sare bas sirf only and or ya pura pure poore poora full gaya ek baar men mai mein me main ' +
  'saman samaan saamaan maal cheez nikla nikle nikli nikal utra mangaya ' +
  'haan han haa hanji haanji hmm subah shaam sham raat dopahar savere tak baad baadme pement denge dega degi dungi dunga arre are ' +
  'पेमेंट सुबह शाम रात दोपहर अरे झाला झाली झाले umm um uh hmmm okay ok so well acha accha achha theek thik goods worth ' +
  'the day by from for into ki has money everyone everybody all galti galati suno suniye dekho dekhiye ऐका बरं bara baran achha achcha walon valon');

const STOP = new Set([...COMMON, ...UNITS, ...CURRENCY, ...TIME_UNITS, ...CASH, ...UPI, ...CREDIT_STRONG, ...CREDIT_WEAK, ...PAY_IN,
  ...GIVE, ...SEND, ...DID, ...SALE, ...PURCHASE, ...EXPENSE, ...QUERY, ...UNDO, ...REMIND, ...REPORT, ...CORRECTION, ...NEG,
  ...HONORIFIC, ...STRONG_POST, ...WEAK_POST, ...NUM.keys(), ...MULT.keys(), ...FRAC.keys(), ...MOD.keys(),
  ...INCOME, ...CUST, ...ADD_WORDS, ...PHONE_WORDS, ...REMOVE, ...SHOW, ...VENDOR_MARK, ...TOOK, ...TAKE_OUT, ...PUT_IN, ...OPENING,
  ...ENTRY, ...CHANGE, ...LAST, ...BACKUP, ...L('dilao gae gai aa a naam')]);
// Filler and 'yaad rakhna / note kar lo' are never item names either.
for (const w of [...FILLER, ...L('yaad yad rakhna rakho rakhiye rakh lena lo note kar karo karlo nond nondh kara')]) STOP.add(w);
const NOT_A_NAME = new Set([...STOP, ...CATEGORY.keys(), ...ITEM_WORDS, ...GALLA, ...COUNT, ...BRIEF, ...BANK_HOME, ...SHOW, ...DETAIL,
  ...L('mahine mahina month mahinyat kal yesterday kaal hafte hafta week aathvadyat'), ...FILLER, ...HOME_INCOME, ...L('naam account khata khate')]);

const P_MONTH = L('mahine mahina month mahinyat महिन्यात महीने');
const P_YESTERDAY = L('kal yesterday kaal काल कल');
const P_WEEK = L('hafte hafta week aathvadyat आठवड्यात हफ्ते हफ़्ते');
const CONJ = L('aur and plus phir fir then ani tatha');

/* ------------------------------------------------------------------ */
/* 4. Tokens                                                           */
/* ------------------------------------------------------------------ */
const DEV_SUFFIXES = ['कडून', 'कडे', 'च्या', 'साठी', 'ने', 'ला', 'चा', 'ची', 'चे'];
function splitDevSuffix(text) {
  return String(text || '').split(/(\s+)/).map((w) => {
    if (!/[ऀ-ॿ]/.test(w)) return w;
    const whole = canon(transliterate(w));
    if (NOT_A_NAME.has(whole) || GALLA.has(whole) || VENDOR_MARK.has(whole) || NUM.has(whole) || PARCHI.has(whole)) return w; // पर्ची is not पर + ची
    for (const suf of DEV_SUFFIXES) {
      if (!w.endsWith(suf)) continue;
      const stem = w.slice(0, -suf.length);
      const sc = canon(transliterate(stem));
      if (sc.length < 3 && !CATEGORY.has(sc)) continue;
      return `${stem} ${suf}`;
    }
    return w;
  }).join('');
}

export function normalize(text) {
  text = splitDevSuffix(text);
  // Words that were spoken/written in Devanagari, so new names can be spelled the usual way ("राहुल" -> "Rahul", not "Raahul").
  const dev = new Set(String(text || '').split(/\s+/).filter((w) => /[ऀ-ॿ]/.test(w))
    .map((w) => transliterate(w).toLowerCase().replace(/[^a-z]/g, '')).filter(Boolean));
  let s = transliterate(String(text || '')).toLowerCase();
  const question = /\?/.test(s);
  s = s.replace(/₹/g, ' rs ').replace(/\brs\b\.?/g, ' rs ').replace(/\binr\b/g, ' rs ');
  let prev;
  do { prev = s; s = s.replace(/(\d),(\d{2,3})(?!\d)/, '$1$2'); } while (s !== prev);
  s = s.replace(/(\d)([a-z])/g, '$1 $2').replace(/([a-z])(\d)/g, '$1 $2');
  s = s.replace(/(^|[^\d])\.|\.(?!\d)/g, '$1 , ').replace(/[,;!?|:]/g, ' , ').replace(/[^a-z0-9.\s,]/g, ' ');
  const tokens = s.split(/\s+/).filter(Boolean).map((raw) => (raw === ',' ? { type: 'sep', raw, c: ',' } : { type: 'word', raw: dev.has(raw) ? plainSpelling(raw) : raw, c: canon(raw), dev: dev.has(raw) }));
  // Marathi "आईला" (to mother) is not "aai" (came).
  tokens.forEach((t, i) => { if (t.c === 'ai' && t.dev && POST_MAP[tokens[i + 1]?.c]) t.c = 'mata'; });
  // "google pay", "phone pe" -> one UPI word
  for (let i = 0; i < tokens.length - 1; i++) {
    if (UPI_PHRASES.includes(`${tokens[i].c} ${tokens[i + 1].c}`)) {
      tokens.splice(i, 2, { type: 'word', raw: `${tokens[i].raw} ${tokens[i + 1].raw}`, c: 'upi' });
    }
  }
  const glue = new Set([...STRONG_POST, ...WEAK_POST, ...HONORIFIC]);
  const kept = tokens.filter((t, i) => !(t.type === 'sep' && tokens[i - 1]?.type === 'word' && tokens[i + 1]?.type === 'word' && glue.has(tokens[i + 1].c) && !NEG.has(tokens[i - 1].c)));
  return { tokens: kept, question };
}

/** "suneetaa" -> "sunita": how names are usually written in English letters. */
const plainSpelling = (w) => w.replace(/aa+/g, 'a').replace(/ee+/g, 'i').replace(/oo+/g, 'u');

const isDigits = (c) => /^\d+(\.\d+)?$/.test(c);
function plainValue(t) {
  if (!t || t.type !== 'word') return null;
  if (isDigits(t.c)) return parseFloat(t.c);
  if (NUM.has(t.c)) return NUM.get(t.c);
  if (FRAC.has(t.c)) return FRAC.get(t.c);
  return null;
}
// English units only ("sixty seven"); Hindi "bees do" is not 22.
const NUM_HINDI_UNIT = L('do ek teen tin char chaar paanch panch chhe saat aath nau');
function hasNumContext(toks, j) {
  const n = toks[j + 1];
  return !!n && n.type === 'word' && (MULT.has(n.c) || UNITS.has(n.c) || CURRENCY.has(n.c) || n.c === 'rs');
}

// Reads one number phrase starting at i: "do hazaar paanch sau", "dedh sau", "2 k", "saade teen hazaar".
function readNumber(toks, i) {
  let j = i;
  let mod = 0, hasMod = false, modUsed = false;
  if (toks[j]?.type === 'word' && MOD.has(toks[j].c)) { mod = MOD.get(toks[j].c); hasMod = true; j++; }
  let total = 0, cur = null, lastPlain = false, consumed = false, lastMult = Infinity;
  while (j < toks.length) {
    const t = toks[j];
    if (t.type !== 'word') break;
    const v = plainValue(t);
    if (v !== null) {
      // English "sixty seven": a tens word followed by a unit word.
      if (lastPlain && cur >= 20 && cur < 100 && cur % 10 === 0 && v < 10 && Number.isInteger(v) && /^[a-z]+$/.test(t.c) && !NUM_HINDI_UNIT.has(t.c)) { cur += v; j++; continue; }
      // A hundreds word then the rest: "charso pacchis", "charshe pannas" (425, 450).
      // Also glued thousands: "dohazaar paanchsau" (2500), "do hazaar saatsow unchaas" (2749).
      const place = cur >= 100 ? (cur % 1000 === 0 ? 1000 : cur % 100 === 0 ? 100 : 0) : 0;
      if (lastPlain && place && v >= 10 && v < place && Number.isInteger(v) && !/\d/.test(toks[j - 1].c + t.c)) { cur += v; j++; continue; }
      if (lastPlain) break;
      // "char sau saath": once sau/hazaar has been said, "saath" is 60, not "with".
      const kaAfter = ['ka', 'ki', 'ke'].includes(toks[j + 1]?.c) && !['ke', 'ki'].includes(toks[j - 1]?.c) && v >= 6;
      if (NEEDS_CONTEXT.has(t.c) && !hasNumContext(toks, j) && !kaAfter && !(lastMult < Infinity && cur === null && v < lastMult && v >= 10)) break;
      // "4 hazaar 4425": the full number said again right after its start.
      if (consumed && cur === null && lastMult >= 1000 && isDigits(t.c) && v >= total && v < total + lastMult && !hasMod) { total = 0; cur = v; lastPlain = true; j++; continue; }
      if (consumed && cur === null && v >= lastMult) break;
      // "saade nauso": the half goes on the hundreds (950), not on the whole number.
      if (hasMod && !modUsed && v >= 100 && v < 1000 && v % 100 === 0 && !/\d/.test(t.c)) { cur = v + mod * 100; modUsed = true; lastPlain = true; consumed = true; j++; continue; }
      cur = v; lastPlain = true; consumed = true; j++; continue;
    }
    // English "seven hundred and fifty".
    if (t.c === 'and' && consumed && cur === null && lastMult < Infinity && plainValue(toks[j + 1]) !== null && plainValue(toks[j + 1]) < lastMult &&
      !MULT.has(toks[j + 2]?.c)) { j++; continue; }
    const m = MULT.get(t.c);
    if (m && (consumed || hasMod || !['so', 'k', 'sav', 'sov', 'sao'] // canonical forms of so, k, saw, sow, sao
      .includes(t.c))) {
      if (m >= lastMult) break;
      let coef = cur ?? 1;
      if (hasMod && !modUsed) { coef += mod; modUsed = true; }
      total += coef * m; cur = null; lastPlain = false; lastMult = m; consumed = true; j++; continue;
    }
    break;
  }
  if (!consumed) return null;
  let value = total + (cur ?? 0);
  if (hasMod && !modUsed) value += mod;
  return { value: Math.round(value * 100) / 100, len: j - i };
}

function numberize(tokens) {
  const out = [];
  for (let i = 0; i < tokens.length;) {
    // "do teen hazaar", "teen chaar sau", "4 5 din": two neighbouring numbers said as a guess.
    const a = plainValue(tokens[i]), b = plainValue(tokens[i + 1]);
    if (Number.isInteger(a) && Number.isInteger(b) && a >= 1 && a <= 9 && (b === a + 1 || b === a + 2) && tokens[i].type === 'word' &&
      (MULT.has(tokens[i + 2]?.c) || UNITS.has(tokens[i + 2]?.c) || TIME_UNITS.has(tokens[i + 2]?.c) || !isDigits(tokens[i].c))) {
      const r = readNumber(tokens, i + 1);
      if (r) {
        const scale = r.value / b;
        out.push({ type: 'num', value: r.value, low: a * scale, range: true, raw: tokens.slice(i, i + 1 + r.len).map((t) => t.raw).join(' '), c: '#' });
        i += 1 + r.len; continue;
      }
    }
    const r = tokens[i].type === 'word' ? readNumber(tokens, i) : null;
    if (r) {
      out.push({ type: 'num', value: r.value, raw: tokens.slice(i, i + r.len).map((t) => t.raw).join(' '), c: '#' });
      i += r.len;
    } else { out.push(tokens[i]); i++; }
  }
  // "300-400", "300 se 400", "500 ya 600": a range is a guess, not an amount.
  for (let i = 0; i < out.length - 1; i++) {
    const x = out[i];
    if (x.type !== 'num' || x.range || ['from', 'se'].includes(out[i - 1]?.c)) continue; // "from 800 to 900" is a change
    const mid = out[i + 1]?.type === 'word' && ['se', 'to', 'ya', 'or', 'ki', 'yaa', 'kinva', 'kiwa'].includes(out[i + 1].c) ? 1 : 0;
    const y = out[i + 1 + mid];
    if (y?.type === 'num' && !y.range && y.value > x.value && y.value <= x.value * 2 && x.value >= (mid ? 10 : 1) && (mid || x.value >= 10 || TIME_UNITS.has(out[i + 2]?.c) || UNITS.has(out[i + 2]?.c))) {
      out.splice(i, 2 + mid, { type: 'num', value: y.value, low: x.value, range: true, raw: `${x.raw}-${y.raw}`, c: '#' });
    }
  }
  // Numbers that are not money: dates, times, temperatures, gate/bus numbers.
  out.forEach((t, i) => {
    if (t.type !== 'num') return;
    const n = out[i + 1], p = out[i - 1];
    if ((n?.type === 'word' && NOT_MONEY_AFTER.has(n.c)) || (n?.c === 'o' && out[i + 2]?.c === 'clock') ||
      (p?.type === 'word' && NOT_MONEY_BEFORE.has(p.c)) || (p?.c === 'the' && out[i - 2]?.c === 'on')) t.notMoney = true;
  });
  return out;
}
const NOT_MONEY_AFTER = L('tareekh tarikh tareek tarik tarakh tarkhe tarkhela tarkhla date th st nd rd baje bajkar bajke bajta oclock clock am pm degree degrees digri ' +
  'तारीख तारखेला तारखे बजे वाजता वाजले डिग्री');
const NOT_MONEY_BEFORE = L('gate bus platform room flat ward plot gali seat table');
for (const w of NOT_MONEY_AFTER) NOT_A_NAME.add(w);

// "Ramesh ko 500, sorry 600" -> drop 500. Returns index in the new list where the correction starts.
function applyCorrection(toks) {
  let marker = -1;
  const nameLike = (x) => x?.type === 'word' && /^[a-z]+$/.test(x.c) && x.c.length >= 2 && !NOT_A_NAME.has(x.c);
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (t.type !== 'word') continue;
    let n = i + 1;
    while (toks[n]?.type === 'sep') n++;
    let p = i - 1;
    while (toks[p]?.type === 'word' && HONORIFIC.has(toks[p].c)) p--;
    if (CORRECTION.has(t.c)) marker = i;
    else if (NEG.has(t.c) && (toks[n]?.type === 'num' || (NEG.has(toks[n]?.c) && toks.slice(n + 1).some((x) => x.type === 'num')))) marker = i;
    else if (NEG.has(t.c) && i > 0 && nameLike(toks[p]) && toks.slice(n).some(nameLike)) marker = i;
    // "…udhaar, nahi nahi Pinky ko", "…to Lakshmi, no, to Imran": the name after "nahi" replaces the first one.
    else if (NEG.has(t.c) && i > 1 && (() => { let q = n; while (toks[q] && (NEG.has(toks[q].c) || toks[q].type === 'sep' || toks[q].c === 'to')) q++; return nameLike(toks[q]) && (STRONG_POST.has(toks[q + 1]?.c) || HONORIFIC.has(toks[q + 1]?.c) || toks[n]?.c === 'to' || toks[q - 1]?.c === 'to'); })()) marker = i;
    // "Sunita ko nahi, Imran ko 300": the person is being corrected.
    else if (NEG.has(t.c) && i > 1 && ['ko', 'ne', 'ka', 'ke', 'ki', 'se', 'la'].includes(toks[i - 1]?.c) && toks[i - 2]?.type === 'word' &&
      toks.slice(i + 1).some((x) => x.type === 'word' && !NEG.has(x.c))) marker = i;
  }
  if (marker < 0) return { toks, corrAt: -1 };
  const before = toks.slice(0, marker);
  let after = toks.slice(marker + 1);
  while (after[0] && (NEG.has(after[0].c) || CORRECTION.has(after[0].c) || after[0].type === 'sep')) after = after.slice(1);
  if (after.some((t) => t.type === 'num')) {
    for (let k = before.length - 1; k >= 0; k--) if (before[k].type === 'num') { before.splice(k, 1); break; }
  }
  while (before.length && NEG.has(before[before.length - 1].c)) before.pop();
  return { toks: [...before, ...after], corrAt: before.length };
}

function classifyNums(toks) {
  toks.forEach((t, i) => {
    if (t.type !== 'num') return;
    const n = toks[i + 1];
    if (n?.type === 'word' && UNITS.has(n.c)) { t.kind = 'qty'; t.unit = n.raw; }
    else if (n?.type === 'word' && TIME_UNITS.has(n.c)) { t.kind = 'days'; t.unit = n.raw; }
    else if (t.notMoney) t.kind = 'other';
    else if (t.range) t.kind = 'range';
    else t.kind = 'amount';
  });
  // "2 doodh 60" -> 2 is a quantity when a bigger amount follows.
  const amounts = toks.filter((t) => t.type === 'num' && t.kind === 'amount');
  toks.forEach((t, i) => {
    if (t.type !== 'num' || t.kind !== 'amount' || amounts.length < 2) return;
    const n = toks[i + 1];
    if (t.value < 20 && Number.isInteger(t.value) && n?.type === 'word' && (ITEM_WORDS.has(n.c) || CATEGORY.has(n.c)) &&
      amounts.some((a) => a !== t && a.value > t.value)) { t.kind = 'qty'; t.unit = null; }
  });
}

/* ------------------------------------------------------------------ */
/* 5. Names                                                            */
/* ------------------------------------------------------------------ */
export function nameKey(w) {
  const s = canon(w).replace(/x/g, 'ks').replace(/sh/g, 's').replace(/th/g, 't').replace(/dh/g, 'd').replace(/bh/g, 'b').replace(/kh/g, 'k')
    .replace(/gh/g, 'g').replace(/jh/g, 'j').replace(/ch/g, 'c');
  return s[0] + s.slice(1).replace(/[aeiou]/g, '');
}
function lev(a, b) {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  }
  return dp[a.length][b.length];
}
function similar(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  return Math.min(a.length, b.length) >= 4 && a[0] === b[0] && lev(a, b) <= 1;
}
const SUFFIX_POST = [['kadun', 'se'], ['kdun', 'se'], ['kade', 'ka'], ['kde', 'ka'], ['chya', 'ka'], ['sathi', 'ko'], ['ne', 'ne'], ['la', 'ko'], ['na', 'ko'], ['ko', 'ko'],
  ['che', 'ka'], ['chi', 'ka'], ['cha', 'ka'], ['ka', 'ka'], ['ke', 'ka'], ['ki', 'ka'], ['ji', null]];
const titleCase = (s) => s.replace(/\b[a-z]/g, (m) => m.toUpperCase());

function customerParts(c) {
  let parts = c.name.trim().split(/\s+/);
  const real = parts.filter((p) => !HONORIFIC.has(canon(p)));
  if (real.length) parts = real;
  return { first: nameKey(parts[0]), last: parts.length > 1 ? nameKey(parts[parts.length - 1]) : null };
}

const POST_MAP = { la: 'ko', sathi: 'ko', kadun: 'se', kdun: 'se', kade: 'ka', kde: 'ka', chya: 'ka', cha: 'ka', chi: 'ka', che: 'ka' };
function postAfter(toks, k) {
  while (toks[k]?.type === 'word' && HONORIFIC.has(toks[k].c)) k++;
  const t = toks[k];
  return t?.type === 'word' ? POST_MAP[t.c] || t.c : null;
}
// A Marathi ending fused onto a typed name: "Rahulla", "Rahulkadun", "Patilchya".
const LATIN_SUFFIX = [['kadun', 'se'], ['kdun', 'se'], ['kade', 'ka'], ['chya', 'ka'], ['sathi', 'ko'], ['la', 'ko'], ['ne', 'ne']];
function stripLatinSuffix(raw) {
  for (const [suf, post] of LATIN_SUFFIX) {
    if (raw.endsWith(suf) && raw.length - suf.length >= (suf === 'ne' ? 4 : 3)) {
      const stem = raw.slice(0, -suf.length);
      if (!NOT_A_NAME.has(canon(stem))) return { stem, post };
    }
  }
  return null;
}

function matchKnown(toks, i, customers) {
  const t = toks[i];
  const tryStem = (stem) => {
    const k = nameKey(stem);
    if (k.length < 2) return { firstHits: [], lastHits: [] };
    const firstHits = customers.filter((c) => similar(k, customerParts(c).first));
    const lastHits = customers.filter((c) => customerParts(c).last && similar(k, customerParts(c).last));
    return { firstHits, lastHits };
  };
  let suffixPost = null;
  let { firstHits, lastHits } = tryStem(t.c);
  if (!firstHits.length && !lastHits.length) {
    for (const [suf, post] of SUFFIX_POST) {
      if (t.c.endsWith(suf) && t.c.length - suf.length >= 3) {
        const stem = t.c.slice(0, -suf.length);
        let r = tryStem(stem);
        // "imraanne" is spelled "imrane" once doubled letters merge, so also try giving the letter back.
        if (!r.firstHits.length && !r.lastHits.length && t.raw.replace(/aa/g, 'a').endsWith(suf[0] + suf)) r = tryStem(stem + suf[0]);
        if (r.firstHits.length || r.lastHits.length) { ({ firstHits, lastHits } = r); suffixPost = post; break; }
      }
    }
  }
  if (!firstHits.length && !lastHits.length) return null;
  if (STOP.has(t.c)) {
    const exact = (c) => c.name.split(/\s+/).some((p) => canon(p) === t.c);
    firstHits = firstHits.filter(exact); lastHits = lastHits.filter(exact);
    if (!firstHits.length && !lastHits.length) return null;
  }
  // "imraanne" (Marathi: Imran + ne) sounds like "Imran" already; still read the "ne".
  if (!suffixPost && firstHits.length) {
    const first = canon(firstHits[0].name.split(/\s+/)[0]);
    for (const [suf, post] of SUFFIX_POST) {
      if (post && t.c !== first && t.c.endsWith(suf) && t.c.length - suf.length >= first.length - 1) { suffixPost = post; break; }
    }
  }
  const next = toks[i + 1];
  if (firstHits.length && next?.type === 'word') {
    const lastOk = (c, w) => customerParts(c).last && similar(nameKey(w), customerParts(c).last);
    let full = firstHits.filter((c) => lastOk(c, next.c));
    let post2 = null;
    if (!full.length) {
      for (const [suf, post] of SUFFIX_POST) {
        if (!post || !next.c.endsWith(suf) || next.c.length - suf.length < 3) continue;
        const stem = next.c.slice(0, -suf.length);
        full = firstHits.filter((c) => lastOk(c, stem) || (next.raw.endsWith(suf[0] + suf) && lastOk(c, stem + suf[0])));
        if (full.length) { post2 = post; break; }
      }
    }
    if (full.length) return { idx: i, span: 2, matches: full, post: post2 ?? postAfter(toks, i + 2), known: true };
  }
  const matches = firstHits.length ? firstHits : lastHits;
  return { idx: i, span: 1, matches, post: suffixPost ?? postAfter(toks, i + 1), known: true };
}

// Speech recognition can split a name in two: "Lak shmi", "Gup taji", "र मेश", "पा टिल". Join the two
// pieces back when together they are a customer's name and neither piece is a word of its own.
function joinSplitNames(toks, customers) {
  if (!customers.length) return toks;
  const out = [];
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i], u = toks[i + 1];
    const alpha = (x) => x?.type === 'word' && /^[a-z]+$/.test(x.c);
    if (alpha(t) && alpha(u) && (t.c.length <= 4 || u.c.length <= 4) && !(NOT_A_NAME.has(t.c) && t.c.length > 2) && !NOT_A_NAME.has(u.c)) {
      let joined = t.c + u.c, ji = false;
      if (joined.endsWith('ji') && joined.length > 5) { joined = joined.slice(0, -2); ji = true; }
      const k = nameKey(joined);
      const alone = (x) => customers.some((c) => similar(nameKey(x.c), customerParts(c).first) || (customerParts(c).last && similar(nameKey(x.c), customerParts(c).last)));
      const hit = customers.some((c) => similar(k, customerParts(c).first) || (customerParts(c).last && similar(k, customerParts(c).last)));
      if (hit && !alone(t) && !alone(u)) {
        out.push({ ...t, raw: joined, c: canon(joined) });
        if (ji) out.push({ type: 'word', raw: 'ji', c: canon('ji') });
        i++; continue;
      }
    }
    out.push(t);
  }
  return out;
}

function findPersons(toks, customers) {
  const out = [];
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (t.type !== 'word' || !/^[a-z]+$/.test(t.c) || t.c.length < 2) continue;
    const hit = customers.length ? matchKnown(toks, i, customers) : null;
    if (hit && !(STOP.has(t.c) && hit.matches.length > 1)) { out.push(hit); i += hit.span - 1; continue; }
    if (NOT_A_NAME.has(t.c)) continue;
    const prevUsed0 = out.length && out[out.length - 1].idx + out[out.length - 1].span > i - 1;
    const prevName = (k) => {
      const p = toks[k];
      return p?.type === 'word' && /^[a-z]+$/.test(p.c) && p.c.length >= 2 && !NOT_A_NAME.has(p.c) && !prevUsed0 ? p : null;
    };
    const fused = stripLatinSuffix(t.raw);
    if (fused && /^[a-z]+$/.test(fused.stem)) {
      const p = prevName(i - 1);
      out.push({ idx: p ? i - 1 : i, span: p ? 2 : 1, matches: [], newName: titleCase(p ? `${p.raw} ${fused.stem}` : fused.stem), post: fused.post, known: false, weak: !STRONG_POST.has(fused.post) });
      continue;
    }
    // English: "Got 800 from Vijay Kumar", "Add 500 to Geeta's account".
    const before = toks[i - 1];
    const post0 = postAfter(toks, i + 1);
    if (before?.type === 'word' && !before.dev && ['from', 'to', 'for'].includes(before.c) && !STRONG_POST.has(post0)) {
      const nx2 = toks[i + 1];
      const two = nx2?.type === 'word' && /^[a-z]+$/.test(nx2.c) && nx2.c.length >= 2 && !NOT_A_NAME.has(nx2.c);
      out.push({ idx: i, span: two ? 2 : 1, matches: [], newName: titleCase(two ? `${t.raw} ${nx2.raw}` : t.raw), post: before.c === 'from' ? 'se' : 'ko', known: false, weak: true });
      if (two) i++;
      continue;
    }
    const nx = toks[i + 1];
    const honor = nx?.type === 'word' && HONORIFIC.has(nx.c);
    const post = postAfter(toks, i + 1);
    if (honor || (post && STRONG_POST.has(post))) {
      let raw = t.raw, idx = i;
      const prev = toks[i - 1];
      const prevUsed = out.length && out[out.length - 1].idx + out[out.length - 1].span > i - 1;
      if (prev?.type === 'word' && /^[a-z]+$/.test(prev.c) && !NOT_A_NAME.has(prev.c) && !prevUsed) { raw = `${prev.raw} ${t.raw}`; idx = i - 1; }
      out.push({ idx, span: i - idx + 1, matches: [], newName: titleCase(raw), post, known: false });
    } else if (post && WEAK_POST.has(post)) {
      const p = prevName(i - 1);
      out.push({ idx: p ? i - 1 : i, span: p ? 2 : 1, matches: [], newName: titleCase(p ? `${p.raw} ${t.raw}` : t.raw), post, known: false, weak: true });
    }
  }
  return out;
}

const PAY_LATER = L('denge dega degi dunga dungi denga देंगे देगा देगी');
const PAY_EN = L('paid gave sent returned cleared transferred');
const LEAD_OK = new Set([...PAY_EN, ...CREDIT_STRONG, ...GIVE, ...TAKE_OUT, ...CASH, ...UPI, ...PAY_IN, ...SEND, ...DID, ...FILLER, ...L('on by in lo do karo back note it got you')]);
/**
 * A name said with no postposition: "Salma 850", "Vijay Kumar paid 500", "likh lo Farhan 750",
 * "Gave Farhan goods worth 560 on credit". One or two unknown words right before an amount or an English pay verb,
 * or right after a credit / give verb.
 */
function leadingName(toks) {
  const ok = (x) => x?.type === 'word' && /^[a-z]+$/.test(x.c) && x.c.length >= 3 && !NOT_A_NAME.has(x.c);
  const content = toks.map((t, i) => [t, i]).filter(([t]) => t.type === 'num' || (t.type === 'word' && !COMMON.has(t.c) && !HONORIFIC.has(t.c) && !CURRENCY.has(t.c)));
  const unknown = content.filter(([t]) => ok(t));
  if (!unknown.length || unknown.length > 2) return null;
  const other = content.filter(([t]) => t.type === 'word' && !ok(t));
  if (!other.every(([t]) => LEAD_OK.has(t.c))) return null;
  const [first, firstIdx] = unknown[0];
  const two = unknown.length === 2 && unknown[1][1] === firstIdx + 1;
  if (unknown.length === 2 && !two) return null;
  const endIdx = firstIdx + (two ? 1 : 0);
  let k = endIdx + 1;
  while (toks[k]?.type === 'word' && HONORIFIC.has(toks[k].c)) k++;
  const nx = toks[k];
  const pv = toks[firstIdx - 1];
  const afterVerb = pv?.type === 'word' && (CREDIT_STRONG.has(pv.c) || GIVE.has(pv.c) || ['lo', 'do', 'karo'].includes(pv.c) && CREDIT_STRONG.has(toks[firstIdx - 2]?.c));
  if (!(nx?.type === 'num' || (nx?.type === 'word' && (PAY_EN.has(nx.c) || TAKE_OUT.has(nx.c))) || afterVerb)) return null;
  const raw = two ? `${first.raw} ${toks[endIdx].raw}` : first.raw;
  const post = nx?.type === 'word' && PAY_EN.has(nx.c) ? 'ne' : null;
  return { idx: firstIdx, span: endIdx - firstIdx + 1, matches: [], newName: titleCase(raw), post, known: false, weak: false, bare: true };
}

/** Could this word be (part of) a name? False for words Bolo already gives a meaning. */
export const isNameWord = (w) => { const c = canon(transliterate(w)); return /^[a-z]+$/.test(c) && !NOT_A_NAME.has(c) && !NUM.has(c); };

/** Map a free-text name (from the AI or a typed answer) to a customer list. */
export function resolvePersonName(name, customers) {
  if (!name) return null;
  const { tokens } = normalize(name);
  const words = tokens.filter((t) => t.type === 'word');
  const persons = findPersons([...words, { type: 'word', raw: 'ko', c: 'ko' }], customers);
  const m = persons.find((p) => p.known) || null;
  if (m) {
    if (m.matches.length === 1) return { id: m.matches[0].id, name: m.matches[0].name };
    return { ambiguous: true, candidates: m.matches.map((c) => ({ id: c.id, name: c.name })) };
  }
  return { id: null, name: titleCase(words.map((w) => w.raw).join(' ')), isNew: true };
}

/* ------------------------------------------------------------------ */
/* 6. Main parse                                                       */
/* ------------------------------------------------------------------ */
const INTENT_LABEL = {
  sale: 'Bikri', purchase: 'Kharida', credit_given: 'Udhaar diya', payment_received: 'Paise mile', expense: 'Kharcha', income: 'Aamdani',
  cash_out: 'Galle se nikale', cash_in: 'Galle mein dale', opening: 'Subah ka galla',
};

function modeOf(t) {
  if (t?.type !== 'word') return null;
  if (CASH.has(t.c) || GALLA.has(t.c)) return 'cash'; // 'galle me' in a split is the cash part
  if (UPI.has(t.c)) return 'upi';
  return null;
}

/** Pull a 10-digit Indian mobile number out of the sentence ("98765 43210", "+91-98765-43210"). */
export function findPhone(text) {
  const s = transliterate(String(text || ''));
  for (const m of s.matchAll(/\+?\d[\d\s-]{8,16}\d/g)) {
    let d = m[0].replace(/\D/g, '');
    if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
    else if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
    if (/^[6-9]\d{9}$/.test(d)) return { phone: d, rest: `${s.slice(0, m.index)} ${s.slice(m.index + m[0].length)}` };
  }
  return null;
}

// iPhone dictation can glue a number word to digits: "Panch0", "पांच00". Read the word as its digit
// and keep the digits after it: "Panch00" -> 500, "Panch0" -> 50.
function fixMixedNumbers(text) {
  return String(text || '').replace(/(^|\s)([\p{L}\p{M}]+)(\d+)(?=\s|$|[,.!?])/gu, (m, sp, word, digits) => {
    const v = NUM.get(canon(transliterate(word)));
    return Number.isInteger(v) && v >= 1 && v <= 9 ? `${sp}${v}${digits}` : m;
  });
}

// Numbers said in pieces. Runs before anything else reads the sentence.
//  - Digit by digit: "five zero zero zero", "6 5 0", "ek do zero", "two five double zero" -> one number.
//    Joined only when it is clearly digit by digit (3+ digits, or a zero in it), so "do teen kilo"
//    (2-3 kilo) and "2 4 din" stay as they are.
//  - Spaces inside a number: "1 25 000", "12 500" -> 125000, 12500.
//  - An echo of the start of the number: "4 4425", "12 1250" -> 4425, 1250. When it could be either
//    ("3 300": 300 said twice, or 3300?) the number is dropped, so Bolo asks the amount.
const ZERO_WORDS = L('zero shunya shoonya sunya shunya shuny शून्य जीरो झिरो');
const DOUBLE = new Map([...[...L('double dabal dubble डबल')].map((w) => [w, 2]), ...[...L('triple tripal ट्रिपल')].map((w) => [w, 3])]);
function digitOf(w, prevDigit) {
  if (/^\d$/.test(w)) return w;
  if (/^[०-९]$/.test(w)) return String(DEV_DIGITS.indexOf(w));
  const c = canon(transliterate(w.replace(/[.,!?।]+$/u, '')));
  if (ZERO_WORDS.has(c) || (c === 'oh' && prevDigit)) return '0';
  if (/[ऀ-ॿ]/.test(w) && WEAK_POST.has(c)) return null; // Marathi "चे" (of) is not "chhe" (6)
  const v = NUM.get(c);
  return Number.isInteger(v) && v >= 1 && v <= 9 ? String(v) : null;
}
export function fixSpokenNumbers(text) {
  // 'aath has are' is how English recognition hears 'aath hazaar'.
  text = String(text || '').replace(/(\S+)\s+has\s+are\b/giu, (m, w) => (/\d/.test(w) || NUM.has(canon(transliterate(w))) ? w + ' hazaar' : m));
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const out = [];
  for (let i = 0; i < words.length;) {
    // a run of single digits, with "double"/"triple" repeating the next one
    let j = i, digits = '', count = 0, zero = false;
    while (j < words.length) {
      const rep = DOUBLE.get(canon(transliterate(words[j])));
      const d = digitOf(words[rep ? j + 1 : j] || '', count > 0);
      if (d === null) break;
      digits += d.repeat(rep || 1); count += rep || 1; zero ||= d === '0'; j += rep ? 2 : 1;
      if (/[,!?।]$/u.test(words[j - 1])) break; // a pause mark ends the run
    }
    const next = canon(transliterate(words[j] || ''));
    // "ek ek ek" with nothing else is a word said again, not 111
    const sameAgain = !zero && new Set(digits).size === 1 && !words.slice(i, j).some((w) => DOUBLE.has(canon(transliterate(w))));
    if (count >= 2 && (count >= 3 || zero) && !sameAgain && !UNITS.has(next) && !TIME_UNITS.has(next) && !MULT.has(next) && !/^0/.test(digits)) {
      out.push(digits + (/[,!?।]$/u.test(words[j - 1]) ? words[j - 1].slice(-1) : '')); i = j; continue;
    }
    out.push(words[i]); i++;
  }
  // number groups split by spaces, and echoes
  const res = [];
  for (let i = 0; i < out.length; i++) {
    const a = out[i];
    if (!/^\d{1,3}$/.test(a)) { res.push(a); continue; }
    const b = out[i + 1] || '';
    if (/^\d+$/.test(b) && b.length > a.length && b.startsWith(a) && b.length >= 4) { res.push(b); i++; continue; } // "4 4425"
    // "1 25 000", "12 500", "12 00": trailing groups of 3 (or Indian 2s before a 3)
    let k = i + 1, joined = a;
    while (/^\d{2,3}$/.test(out[k] || '') && out[k] !== out[k - 1] && (out[k].length === 3 || /^\d{3}$/.test(out[k + 1] || '') || out[k] === '00')) { joined += out[k]; k++; }
    if (k > i + 1) {
      const first = out[i + 1];
      if (first.startsWith(a) && first.length === 3 && k === i + 2 && first !== '000' && !/^0/.test(first)) { res.push(''); i = k - 1; continue; } // "3 300": unclear
      res.push(joined); i = k - 1; continue;
    }
    res.push(a);
  }
  return res.filter(Boolean).join(' ');
}

// Android Chrome sometimes sends the same words again and again: "Aruna Aruna Aruna 300",
// "Vejitebalsvejitebals 300", or "Aruna 300 Aruna 300". Read each repeat once, so one entry
// never turns into two (double money).
const wordKey = (w) => w.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');
export function collapseRepeats(text) {
  let words = String(text || '').split(/\s+/).filter(Boolean)
    .map((w) => (/\d/.test(w) ? w : w.replace(/^([\p{L}\p{M}]{3,}?)\1+$/iu, '$1')));
  let changed = true;
  while (changed) {
    changed = false;
    for (let n = Math.floor(words.length / 2); n >= 1 && !changed; n--) {
      for (let i = 0; i + 2 * n <= words.length; i++) {
        let same = true;
        for (let k = 0; k < n && same; k++) same = wordKey(words[i + k]) === wordKey(words[i + n + k]) && wordKey(words[i + k]) !== '';
        if (same) { words = [...words.slice(0, i + n), ...words.slice(i + 2 * n)]; changed = true; break; }
      }
    }
  }
  return words.join(' ');
}

// Join the pieces speech recognition gave us. Some phones send each piece as "everything so
// far" or send a piece twice, so drop the parts we already have.
export function mergePieces(pieces) {
  let acc = [];
  for (const piece of pieces) {
    const w = String(piece || '').split(/\s+/).filter(Boolean);
    if (!w.length) continue;
    const a = acc.map(wordKey), b = w.map(wordKey);
    const has = (x, y) => { // is y found in x as a run of words?
      for (let i = 0; i + y.length <= x.length; i++) if (y.every((v, k) => v === x[i + k])) return true;
      return false;
    };
    if (b.length >= a.length && a.every((v, k) => v === b[k])) { acc = w; continue; } // "so far" piece
    if (b.length >= 2 && has(a, b)) continue; // already have it (one word alone may be a real repeat)
    // A number heard in parts: "4" then "4425". Keep the full number only.
    const last = acc[acc.length - 1] || '';
    if (/^\d+$/.test(last) && /^\d+$/.test(w[0]) && w[0].length > last.length && w[0].startsWith(last)) acc = acc.slice(0, -1);
    const c = acc.map(wordKey);
    let k = Math.min(c.length, b.length);
    while (k > 0 && !b.slice(0, k).every((v, j) => v === c[c.length - k + j])) k--;
    acc = [...acc, ...w.slice(k)];
  }
  return collapseRepeats(acc.join(' '));
}

/**
 * Several entries in one breath: "Sunita ko 300 udhaar, Imran ne 500 diye aur chai 20 kharcha".
 * Returns [{ text, result }, …] when the sentence holds two or more separate entries, else null.
 * A part stands on its own only if it names a customer with an amount, or says a clear money word
 * with an amount. Anything else stays with the part before it, so "4500 ki bikri, 3000 cash 1500 UPI"
 * and "momos 500, Zomato 2k, auto 80" are still one entry each, and corrections are never split.
 */
/**
 * On-device speech has no commas: "Sunita ko 300 udhaar Imran ne 500 diye". Once a customer has been named
 * (name + ko / ne / se), the next "name + ko / ne / se" starts another entry. Without this, the amounts were added up
 * and the total was put against the first name.
 */
function splitAtNames(part, customers) {
  const w = part.split(/\s+/).filter(Boolean), c = w.map((x) => canon(transliterate(x)));
  const post = (i) => ['ko', 'ne', 'se'].includes(c[i]);
  const known = (i) => customers.some((p) => p.name.split(/\s+/).some((x) => nameKey(x) === nameKey(w[i])));
  const name = (i) => i < w.length && !post(i) && !NOT_A_NAME.has(c[i]) && !NUM.has(c[i]) && /^[a-z]{3,}$/.test(c[i]);
  const out = [];
  let from = 0, named = false;
  for (let i = 0; i < w.length; i++) {
    const at = name(i) && post(i + 1) ? 1 : name(i) && name(i + 1) && post(i + 2) && !known(i + 1) ? 2
      : known(i) && i + 1 < w.length && (known(i + 1) || HONORIFIC.has(c[i + 1])) && post(i + 2) ? 2 : 0;
    if (!at) continue;
    if (named) { out.push(w.slice(from, i).join(' ')); from = i; }
    named = true;
    i += at;
  }
  out.push(w.slice(from).join(' '));
  return out;
}
const SPLIT_AT = /\s*(?:[,;।]|\s(?:aur|and|phir|fir|then|ani|aani|aur phir|आणि|और|फिर|अणि)\s)\s*/i;
const MONEY_INTENTS = ['sale', 'purchase', 'credit_given', 'payment_received', 'expense', 'income', 'cash_out', 'cash_in'];
export function splitEntries(text, ctx = {}) {
  const whole = parse(text, ctx);
  if (whole.corrected || ['customer', 'fix', 'query', 'remind', 'parchi', 'undo', 'backup'].includes(whole.intent)) return null;
  const parts = collapseRepeats(fixSpokenNumbers(String(text || ''))).split(SPLIT_AT).map((s) => s.trim()).filter(Boolean)
    .flatMap((s) => { const p = splitAtNames(s, ctx.customers || []); return p.map((x) => ({ s: x, byName: p.length > 1 })); });
  if (parts.length < 2) return null;
  const look = ({ s, byName }) => {
    const r = parse(s, ctx);
    const who = !!(r.person || r.candidates);
    return {
      s, r,
      // Cut out by its name, it is an entry of its own even if its amount was lost (Bolo asks for it). Joined to the
      // next part, it would take the next customer's money.
      person: who && !r.corrected && (r.amount != null || (byName && ['credit_given', 'payment_received'].includes(r.intent))),
      // a clear sale / kharcha / payment of its own, not a guess from a bare amount
      money: !who && r.amount != null && MONEY_INTENTS.includes(r.intent) && r.confidence >= 0.9,
    };
  };
  // Join parts that can't stand alone to the part before them (or the first one after, at the start).
  const segs = [];
  let carry = [];
  for (const x of parts.map(look)) {
    if (x.person || x.money) { segs.push({ texts: [...carry, x.s], ...x }); carry = []; }
    else if (segs.length) segs[segs.length - 1].texts.push(x.s);
    else carry.push(x.s);
  }
  if (segs.length < 2) return null;
  // Neighbouring kharcha / sale parts with no customer are items of one entry ("momos 500, auto 80").
  const merged = [];
  for (const x of segs) {
    const prev = merged[merged.length - 1];
    if (prev && !prev.person && !x.person && prev.r.intent === x.r.intent) prev.texts.push(...x.texts);
    else merged.push({ ...x, texts: [...x.texts] });
  }
  if (merged.length < 2) return null;
  return merged.map((x) => { const t = x.texts.join(', '); return { text: t, result: parse(t, ctx) }; });
}

/**
 * The same steps parse() takes, kept one by one, so the "how it works" page can show them.
 * Returns the text after each clean-up, the tokens (numbers marked), the person found, and the result.
 */
export function trace(text, ctx = {}) {
  const heard = String(text || '');
  const numbersFixed = fixSpokenNumbers(fixMixedNumbers(heard));
  const cleaned = collapseRepeats(numbersFixed);
  const phoneHit = findPhone(cleaned);
  const { tokens } = normalize(phoneHit ? phoneHit.rest : cleaned);
  const toks = applyCorrection(numberize(joinSplitNames(tokens, ctx.customers || []))).toks;
  classifyNums(toks);
  const marked = toks.map((t) => (t.type === 'num' ? { kind: t.kind, value: t.value, low: t.low ?? null, raw: t.raw } : { kind: t.type, raw: t.raw }));
  return { heard, numbersFixed, cleaned, phone: phoneHit?.phone || null, tokens: marked, result: parse(text, ctx) };
}

export function parse(text, ctx = {}) {
  text = collapseRepeats(fixSpokenNumbers(fixMixedNumbers(text)));
  const book = ctx.mode === 'ghar' ? 'ghar' : 'dukaan';
  const customers = ctx.customers || [];
  const phoneHit = findPhone(text);
  const { tokens, question: hasQ } = normalize(phoneHit ? phoneHit.rest : text);
  let toks = numberize(joinSplitNames(tokens, customers));
  const rawAmounts = toks.filter((t) => t.type === 'num' && !t.notMoney && !t.range && !UNITS.has(toks[toks.indexOf(t) + 1]?.c)).map((t) => t.value);
  const corr = applyCorrection(toks);
  toks = corr.toks;
  classifyNums(toks);

  // Merge two-word phrases ("google pay", "aa gaye") into single markers.
  const words = toks.filter((t) => t.type === 'word');
  const S = ` ${words.map((t) => t.c).join(' ')} `;
  const has = (set) => words.some((t) => set.has(t.c));
  const phrase = (list) => list.some((p) => S.includes(` ${p} `));
  const nums = toks.filter((t) => t.type === 'num');
  const amountsAll = nums.filter((t) => t.kind === 'amount');

  const result = {
    text: String(text || ''), book, intent: 'unclear', person: null, candidates: null, items: [], amount: null,
    mode: null, splits: null, category: null, query: null, question: null, confidence: 0.2, corrected: corr.corrAt >= 0, source: 'rules',
  };

  // Pick the person mention: strong over weak, after a correction if there is one.
  const mentions = findPersons(toks, customers);
  const pickFrom = (list) => {
    if (!list.length) return null;
    if (corr.corrAt >= 0) { const after = list.filter((m) => m.idx >= corr.corrAt); if (after.length) return after[0]; }
    return list[0];
  };
  if (!mentions.length) {
    const lead = leadingName(toks);
    if (lead) mentions.push(lead);
  }
  // After "nahi / no / sorry", the name said next wins, strong or weak.
  const afterCorr = corr.corrAt >= 0 ? mentions.filter((m) => m.idx >= corr.corrAt) : [];
  if (afterCorr.length && afterCorr.length < mentions.length) { mentions.length = 0; mentions.push(...afterCorr.map((m) => ({ ...m, weak: false }))); }
  let mention = pickFrom(mentions.filter((m) => !m.weak));
  const weakMention = pickFrom(mentions.filter((m) => m.weak));
  const personTokenIdx = new Set();
  const usePerson = (m) => {
    if (!m) return;
    for (let k = m.idx; k < m.idx + m.span; k++) personTokenIdx.add(k);
    if (m.known && m.matches.length === 1) result.person = { id: m.matches[0].id, name: m.matches[0].name };
    else if (m.known) result.candidates = m.matches.map((c) => ({ id: c.id, name: c.name }));
    else result.person = { id: null, name: m.newName, isNew: true };
  };

  const hasUpi = has(UPI);

  const anyMention = mention || weakMention;
  const noAmount = amountsAll.length === 0;

  if (has(BACKUP) && noAmount) { result.intent = 'backup'; result.confidence = 0.95; return result; }

  /* ---------- fixing an old entry ---------- */
  // Marathi "टाका" alone is "put"; only "काढून टाका" removes.
  const putOnly = words.some((t, k) => t.c === 'taka' && !['kadhun', 'kadun', 'kadhoon'].includes(words[k - 1]?.c));
  const removeWord = (has(UNDO) || has(REMOVE)) && !(putOnly && !words.some((t) => (UNDO.has(t.c) || REMOVE.has(t.c)) && t.c !== 'taka'));
  // "Entry karo, Yusuf ko 3800 udhaar": "make an entry", not "change an entry".
  const MAKE = ['kar', 'karo', 'karna', 'kardo', 'karlo', 'kariye', 'kijiye', 'karde', 'kara', 'kar do', 'kr', 'kro'];
  const makeEntry = toks.some((t, k) => t.type === 'word' && ENTRY.has(t.c) && (MAKE.includes(toks[k + 1]?.c) || !toks[k + 1] || toks[k + 1].type === 'sep'));
  const entryFix = has(ENTRY) && !(makeEntry && !has(CHANGE) && !has(LAST) && corr.corrAt < 0);
  const fixDelete = removeWord && (has(ENTRY) ? !!anyMention || rawAmounts.length > 0 : rawAmounts.length > 0 && (!!anyMention || has(VENDOR_MARK)));
  const fixChange = !removeWord && (entryFix || (has(CHANGE) && !has(GALLA))) && rawAmounts.length > 0 && !has(ADD_WORDS);
  if (fixDelete || fixChange) {
    result.intent = 'fix';
    if (anyMention) usePerson(anyMention);
    result.fix = fixDelete
      ? { op: 'delete', oldAmount: rawAmounts[0] ?? null, newAmount: null, last: has(LAST) || !anyMention }
      : { op: 'change', oldAmount: rawAmounts.length > 1 ? rawAmounts[0] : null, newAmount: rawAmounts[rawAmounts.length - 1], last: has(LAST) || !anyMention };
    result.confidence = 0.9;
    return result;
  }

  /* ---------- managing customers ---------- */
  let custOp = null;
  if (phoneHit && noAmount && (anyMention || has(PHONE_WORDS) || has(CUST) || has(ADD_WORDS))) custOp = anyMention?.known ? 'phone' : 'add';
  else if (has(ADD_WORDS) && has(CUST) && noAmount) custOp = 'add';
  // 'naya khata kholo Sayali ke naam se', 'Create an account for Jaspal'
  else if (noAmount && has(ADD_WORDS) && words.some((t) => ACCOUNT_WORDS.has(t.c)) && (has(OPEN_ACCOUNT) || words.some((t) => t.c === 'create'))) custOp = 'add';
  else if (anyMention && noAmount && has(REMOVE) && !has(ENTRY)) custOp = 'delete';
  else if (anyMention?.known && noAmount && has(SHOW) && (has(DETAIL) || has(CUST))) custOp = 'show';
  if (custOp) {
    result.intent = 'customer';
    result.customer = { op: custOp, phone: phoneHit?.phone || null };
    if (anyMention) usePerson(anyMention);
    else {
      // "Naya grahak Raju Yadav": the name is whatever is left that is not a command word.
      const name = words.filter((t) => /^[a-z]+$/.test(t.c) && !NOT_A_NAME.has(t.c)).slice(0, 3).map((t) => t.raw).join(' ');
      if (name) result.person = { id: null, name: titleCase(name), isNew: true };
    }
    if (custOp === 'add' && result.person?.id) result.customer.exists = true;
    result.confidence = result.person || result.candidates ? 0.9 : 0.6;
    return result;
  }

  /* ---------- end-of-day cash count ---------- */
  const moneyVerb = has(SALE) || has(PURCHASE) || has(EXPENSE) || has(GIVE) || has(SEND) || (has(PAY_IN) && !has(COUNT)) || has(CREDIT_STRONG) || (has(GOODS_OUT) && !has(COUNT));
  const takenOut = !has(COUNT) && words.some((t) => ['se', 'nikale', 'nikala', 'nikali', 'nikalo', 'nikal', 'liye', 'liya', 'diye', 'dale', 'dala', 'daale'].includes(t.c));
  const inDrawer = words.some((t) => ['mein', 'men', 'me', 'main', 'hai', 'hain', 'he', 'in', 'is', 'has', 'have', 'ahet', 'ahe', 'aahet', 'aahe'].includes(t.c)) ||
    words.some((t) => ['galyat', 'galyamadhye'].includes(t.c));
  const openingCash = has(OPENING) && has(CASH) && !moneyVerb;
  if (amountsAll.length === 1 && !anyMention && (has(GALLA) || openingCash) && !has(QUERY) && !has(COUNT)) {
    const galla = (intent) => { result.intent = intent; result.amount = amountsAll[0].value; result.confidence = 0.9; return result; };
    // Which side of the drawer the money is on: "galle se / गल्ल्यातून / from the drawer" is out,
    // "galle me / गल्ल्यात / in the galla" is in. "galle se 6560 bank me daale" is cash going out.
    const gi = toks.findIndex((t) => t.type === 'word' && GALLA.has(t.c));
    const gNext = toks[gi + 1]?.c, gPrev = toks[gi - 1]?.c, gWord = toks[gi]?.c || '';
    const fromDrawer = gNext === 'se' || gPrev === 'from' || /(tun|toon|madhun)$/.test(gWord);
    const intoDrawer = ['me', 'mein', 'main', 'men', 'madhe', 'madhye'].includes(gNext) || ['in', 'into'].includes(gPrev) || /yat$/.test(gWord);
    const putVerb = has(PUT_IN) || words.some((t, k) => ['daal', 'dal'].includes(t.c) && /^(di|de|do)/.test(words[k + 1]?.c || '')) ||
      (intoDrawer && words.some((t) => t.c === 'add'));
    if (fromDrawer && !has(SALE) && !moneyVerb) return galla('cash_out');
    if (fromDrawer && has(BANK_HOME) && !has(SALE)) return galla('cash_out');
    if (intoDrawer && putVerb && !has(SALE) && !has(OPENING)) return galla('cash_in'); // 'subah galle me 2000 rakhe the' is the opening float
    // "Galle se 500 nikale", "bank mein 10000 jama kiye galle se": cash leaves the drawer without a sale or a spend.
    if (has(TAKE_OUT) || (words.some((t) => t.c === 'se') && !moneyVerb && !has(PUT_IN) && !has(OPENING))) return galla('cash_out');
    // "Subah galle mein 2000 the": the morning float.
    if (has(OPENING) && !has(SALE)) return galla('opening');
    // "Galle mein 1000 chhutte dale", "ghar se laake galle mein daale": cash put in.
    if (has(PUT_IN)) return galla('cash_in');
    if (has(BANK_HOME) && !has(SALE)) return galla('cash_out');
  }
  if (amountsAll.length === 1 && !anyMention && !moneyVerb && !takenOut && !has(QUERY) && ((has(GALLA) && (inDrawer || has(COUNT))) || (has(COUNT) && has(CASH)))) {
    result.intent = 'cash_count';
    result.amount = amountsAll[0].value;
    result.confidence = 0.9;
    return result;
  }

  /* ---------- commands and questions ---------- */
  if (removeWord && has(UNDO)) { result.intent = 'undo'; result.confidence = 0.95; return result; }
  // Before reminders, so "WhatsApp pe parchi bhejo" is a parchi. With an amount it is an entry instead.
  if (has(PARCHI) && noAmount) {
    result.intent = 'parchi';
    usePerson(mention || weakMention);
    result.confidence = 0.9;
    return result;
  }
  // "yaad dilao" is a reminder; "yaad rakhna" at the end of an entry only means "note it".
  const remindHit = words.some((t, k) => REMIND.has(t.c) && (t.c !== 'yad' && t.c !== 'yaad' || /^dil/.test(words[k + 1]?.c || '')));
  if (remindHit) {
    result.intent = 'remind';
    usePerson(mention || weakMention);
    result.query = { all: words.some((t) => ['sab', 'sabko', 'sabhi', 'sare', 'sabka', 'everyone', 'everybody', 'al'].includes(t.c)) || !(mention || weakMention) };
    result.confidence = 0.9;
    return result;
  }
  // End of the day: "din ka hisaab", "shaam ka hisaab", "दिवसाचा हिशोब", "dukaan band", "close the day".
  if (noAmount && /\b(din|sham|rat|dinbhar|divas|divasacha|divsacha)\b.*\b(hisab|hishob|hisob|hishab|summary|report)\b|\bduka?n band\b|\bclose (the )?da[iy]\b|\bend of (the )?da[iy]\b|\bdin khatam\b/.test(S)) {
    result.intent = 'query';
    result.query = { type: 'brief', period: 'today', night: true, category: null, days: null };
    result.confidence = 0.9;
    return result;
  }
  const chatter = amountsAll.length > 0 && words.some((t) => ['hal', 'haal'].includes(t.c));
  const loanGiven = words.some((t) => t.c === 'loan') && (has(GIVE) || has(CREDIT_STRONG)) && amountsAll.length > 0;
  // "Mukesh ka hisaab kya hai", "Sunita ka khata": asking about a customer, with no "kitna" or "batao" in it.
  // Nothing else may be in the sentence: "Sunita ne poora hisaab kar diya" is a payment.
  const aboutPerson = noAmount && anyMention?.known && (has(DETAIL) || words.some((t) => t.c === 'kya')) && words.every((t) => {
    const at = toks.indexOf(t);
    return (at >= anyMention.idx && at < anyMention.idx + anyMention.span) || DETAIL.has(t.c) || ABOUT.has(t.c) || HONORIFIC.has(t.c) || FILLER.has(t.c);
  });
  // "Is mahine ka hisaab", "aaj ka hisaab": a question with no "kitna" or "batao". Only today, yesterday, this week or this month.
  const aboutPeriod = noAmount && !anyMention && /^(?:mera |apna |pura |poora )?(?:aaj|aj|kal|is (?:mahine|mahina|month|hafte|hafta|week)) (?:ka|ki|ke) (?:pura |poora |sara |total )?(?:hisab|hisaab|hisob|hishob|kharcha|kharch|bikri|amdni|amdani|aamdani)(?: (?:kya |kitna |kitni )?(?:hai|he|tha|thi|dikha|dekha|dikhao|batao))?$/.test(words.filter((t) => !FILLER.has(t.c)).map((t) => t.c).join(' '));
  const queryish = aboutPerson || aboutPeriod || has(QUERY) || (has(REPORT) && !loanGiven) || (has(BRIEF) && !chatter) || (hasQ && amountsAll.length === 0);
  if (queryish) {
    result.intent = 'query';
    const days = nums.find((t) => t.kind === 'days');
    const period = has(P_MONTH) ? 'month' : /\b(sat|saat|7) din\b/.test(S) ? 'week' : has(P_YESTERDAY) ? 'yesterday' : has(P_WEEK) ? 'week' : 'today';
    let type;
    const cat = words.map((t) => CATEGORY.get(t.c)).find(Boolean) ||
      (words.some((t) => ['khane', 'khana', 'food', 'khaane'].includes(t.c)) ? 'Food' : null);
    if (has(BRIEF)) type = 'brief';
    else if (has(REPORT)) type = 'report';
    else if (has(GALLA) || words.some((t) => ['cash', 'nakad', 'nagad'].includes(t.c))) type = 'cash';
    else if (hasUpi) type = 'upi';
    else if (mention || weakMention) { type = 'person_balance'; usePerson(mention || weakMention); }
    else if (has(CREDIT_WEAK) || has(CREDIT_STRONG) || words.some((t) => ['kiska', 'kiske', 'kiski', 'kaun', 'kon', 'kisne'].includes(t.c))) type = 'dues';
    else if (book === 'ghar' && has(INCOME)) type = 'income';
    else if (words.some((t) => ['kamaya', 'kamai', 'kamae', 'kamaye', 'kamayi', 'income', 'earning', 'munafa', 'profit'].includes(t.c)) || has(SALE)) type = 'today';
    else if (has(EXPENSE) || cat) type = 'spend';
    else type = book === 'ghar' ? 'spend' : 'today';
    result.query = { type, period, category: cat, days: days ? days.value : null };
    result.confidence = 0.85;
    return result;
  }

  /* ---------- money entries ---------- */
  const post = mention?.post || null;
  let intent = null;
  let guessed = false;
  const personVerbNe = post === 'ne' && (has(GIVE) || has(SEND) || has(DID) || has(PAY_IN));
  const goodsMove = !mention && !weakMention && has(GOODS) ? (has(GOODS_IN) ? 'purchase' : has(GOODS_OUT) ? 'sale' : null) : null;
  // "customer ne 340 ka saman liya": a customer buying is a sale.
  const customerBought = !anyMention && has(CUST) && (has(TOOK) || has(GOODS) || has(PURCHASE));
  // English word order: "Imran paid 500", "Sunita gave 200".
  const paidAt = words.findIndex((t) => PAY_EN.has(t.c) || ['got'].includes(t.c));
  const englishPaid = mention && paidAt >= 0 && toks.indexOf(words[paidAt]) > mention.idx && toks[mention.idx - 1]?.c !== 'to';
  // "Parle wale ko 2400 diye", "distributor ko payment kiya": paying someone the shop buys from.
  const vendorAt = words.findIndex((t, k) => VENDOR_MARK.has(t.c) && k > 0 && !COMMON.has(words[k - 1].c));
  const vendorThing = vendorAt > 0 ? words[vendorAt - 1] : null;
  const vendor = !anyMention && (vendorAt > 0 || has(PURCHASE)) && (has(GIVE) || has(SEND) || has(DID) || words.some((t) => ['pement', 'payment', 'paid'].includes(t.c)) ||
    (vendorAt > 0 && !has(SALE) && !has(PAY_IN) && !has(EXPENSE)));
  const staffOrFamily = words.some((t) => ['Staff', 'Family'].includes(CATEGORY.get(t.c)));
  // "gas cylinder 1100 ka aaya", "bijli ka bill aaya": a bill arriving is a spend, not money coming in.
  const billCat = has(INCOME) ? null : pickCat(words.map((t) => CATEGORY.get(t.c)).filter((c) => c !== 'Family'));
  // "maal diya, paise baad mein denge": goods now, money later.
  const payLater = words.some((t) => t.c === 'bad' || t.c === 'baad') && has(PAY_LATER);
  // 'salary credit ho gayi' is money coming in, not udhaar.
  const creditIn = has(INCOME) && words.some((t, k) => t.c === 'credit' && /^(ho|hu|hogay|hogai|hoga)/.test(words[k + 1]?.c || ''));
  // 'bikri likho', 'sale likh do': likho only means 'write it down' when another money word is there.
  const LIKH = L('likh likho likhdo likhlo likhna liha lihа');
  const otherMoney = has(SALE) || has(PURCHASE) || has(EXPENSE) || has(PAY_IN) || has(INCOME);
  const creditStrong = words.some((t) => CREDIT_STRONG.has(t.c) && !(LIKH.has(t.c) && otherMoney));
  if ((creditStrong || loanGiven) && has(RETURN) && anyMention && !has(GIVE)) intent = 'payment_received';
  else if (((creditStrong || loanGiven) && !creditIn) || (payLater && anyMention)) intent = 'credit_given';
  else if (personVerbNe || englishPaid) intent = 'payment_received';
  else if (customerBought) intent = 'sale';
  else if (vendor) {
    const cat = vendorThing && CATEGORY.get(vendorThing.c);
    intent = book === 'ghar' || EXPENSE.has(vendorThing?.c) || ['Travel', 'Bills', 'Health', 'Food delivery', 'Staff', 'Education', 'Family'].includes(cat) ? 'expense' : 'purchase';
  } else if (goodsMove) intent = goodsMove;
  else if ((has(PAY_IN) || phrase(PAY_IN_PHRASES)) && !(mention || weakMention) && billCat) intent = book === 'ghar' || billCat !== 'Groceries' ? 'expense' : 'purchase';
  else if (has(PAY_IN) || phrase(PAY_IN_PHRASES)) intent = (mention || weakMention) ? 'payment_received' : 'sale';
  // "Sent 500 to Sunita", "Gave 200 to Imran": money given to a customer.
  else if (mention && toks[mention.idx - 1]?.c === 'to' && !toks[mention.idx - 1]?.dev && (has(GIVE) || has(SEND))) intent = 'credit_given';
  else if (!mention && weakMention?.post === 'se' && !has(GIVE) && !has(SEND) && !has(SALE) && !has(PURCHASE) && !has(EXPENSE) && !has(TOOK) && !has(CREDIT_WEAK))
    intent = 'payment_received';
  else if ((mention || weakMention) && (post === 'ko' || weakMention?.post === 'la') && (has(GIVE) || has(SEND))) intent = 'credit_given';
  else if (has(SALE)) intent = 'sale';
  else if (has(PURCHASE)) intent = 'purchase';
  else if (has(CREDIT_WEAK) && (mention || weakMention)) intent = 'credit_given';
  else if (has(EXPENSE) || (!mention && (has(GIVE) || has(DID) || has(SEND)))) intent = 'expense';
  else if (book === 'dukaan' && !anyMention && has(TOOK)) intent = 'purchase';
  else if (words.some((t) => CATEGORY.has(t.c)) && !mention) intent = 'expense';
  // At home there are no sales: money coming in (salary, bonus, "paise aaye") is income.
  if (book === 'ghar' && intent === 'purchase') intent = 'expense';
  if (book === 'ghar' && !(mention || weakMention)) {
    if (has(INCOME) && !staffOrFamily && !has(GIVE) && !has(SEND) && (has(PAY_IN) || phrase(PAY_IN_PHRASES) || creditIn || !has(EXPENSE))) intent = 'income';
    // 'bike me 300 ka petrol': a thing bought, not something sold.
    else if (intent === 'sale') intent = billCat || words.some((t) => CATEGORY.has(t.c) && !PAY_IN.has(t.c) && !['Family', 'Staff'].includes(CATEGORY.get(t.c))) ? 'expense' : 'income';
  }

  if (intent === 'credit_given' || intent === 'payment_received') usePerson(mention || weakMention);
  else if (mention && !intent) usePerson(mention);

  /* items, amounts, payment modes */
  const segs = [];
  let cur = [];
  toks.forEach((t, i) => {
    if (t.type === 'sep' || (t.type === 'word' && CONJ.has(t.c))) { if (cur.length) segs.push(cur); cur = []; return; }
    cur.push(i);
  });
  if (cur.length) segs.push(cur);
  const segOf = new Map();
  segs.forEach((s, si) => s.forEach((i) => segOf.set(i, si)));

  let amtIdx = toks.map((t, i) => (t.type === 'num' && t.kind === 'amount' ? i : -1)).filter((i) => i >= 0);
  // "4500 ki bikri, 3000 cash 1500 PhonePe": a stated total equal to the sum of the rest is dropped.
  if (amtIdx.length >= 3) {
    const vals = amtIdx.map((i) => toks[i].value);
    const sum = vals.reduce((a, b) => a + b, 0);
    const k = vals.findIndex((v) => Math.abs(v * 2 - sum) < 0.01);
    if (k >= 0) amtIdx = amtIdx.filter((_, j) => j !== k);
  }

  const modeNear = (i) => {
    const si = segOf.get(i);
    let best = null, bestD = Infinity;
    toks.forEach((t, k) => {
      if (segOf.get(k) !== si) return;
      const m = modeOf(t);
      if (!m) return;
      const d = k > i ? k - i : (i - k) + 2.5; // prefer the word just after the amount
      if (d < bestD && !amtIdx.some((a) => a !== i && (k > i ? a > i && a < k : a < i && a > k))) { best = m; bestD = d; }
    });
    return best;
  };

  const itemWordsIn = (from, to) => {
    const w = [];
    for (let k = from; k <= to; k++) {
      const t = toks[k];
      if (!t || t.type !== 'word' || personTokenIdx.has(k)) continue;
      if (STOP.has(t.c) || !/^[a-z]+$/.test(t.c) || t.c.length < 2) continue;
      if (mention && k >= mention.idx && k < mention.idx + mention.span) continue;
      w.push(t);
    }
    return w;
  };
  const qtyIn = (from, to) => {
    for (let k = from; k <= to; k++) if (toks[k]?.type === 'num' && toks[k].kind === 'qty') return toks[k];
    return null;
  };
  // Words that describe each amount: after it when followed by "ka/ke/ki", else before it.
  const claimFor = (pos, n) => {
    const i = amtIdx[pos];
    const si = segOf.get(i);
    const seg = segs[si];
    const segStart = seg[0], segEnd = seg[seg.length - 1];
    const prevAmt = pos > 0 && segOf.get(amtIdx[pos - 1]) === si ? amtIdx[pos - 1] : segStart - 1;
    const nextAmt = pos < n - 1 && segOf.get(amtIdx[pos + 1]) === si ? amtIdx[pos + 1] : segEnd + 1;
    let k = i + 1;
    while (toks[k]?.type === 'word' && (CURRENCY.has(toks[k].c))) k++;
    const forward = toks[k]?.type === 'word' && ['ka', 'ke', 'ki'].includes(toks[k].c);
    const range = forward ? [i + 1, nextAmt - 1] : [prevAmt + 1, i - 1];
    let words2 = itemWordsIn(range[0], range[1]);
    let qty = qtyIn(range[0], range[1]);
    if (!words2.length) { words2 = itemWordsIn(forward ? prevAmt + 1 : i + 1, forward ? i - 1 : nextAmt - 1); qty = qty || qtyIn(prevAmt + 1, nextAmt - 1); }
    return { words: words2, qty };
  };
  const catOf = (ws) => pickCat(ws.map((t) => CATEGORY.get(t.c)));
  const makeItem = (ws, qty, amount) => ({
    name: ws.length ? titleCase(ws.map((t) => t.raw).join(' ')) : null,
    qty: qty ? qty.value : null, unit: qty ? qty.unit : null, amount, category: catOf(ws),
  });

  if (amtIdx.length >= 2) {
    const modes = amtIdx.map(modeNear);
    if (modes.every(Boolean) && new Set(modes).size >= 2 && intent !== 'expense') {
      result.splits = amtIdx.map((i, k) => ({ mode: modes[k], amount: toks[i].value }));
      result.amount = result.splits.reduce((a, s) => a + s.amount, 0);
      const ws = itemWordsIn(0, toks.length - 1);
      if (ws.length) result.items = [makeItem(ws, qtyIn(0, toks.length - 1), result.amount)];
    } else {
      const claims = amtIdx.map((_, p) => claimFor(p, amtIdx.length));
      const distinct = claims.every((c) => c.words.length) && new Set(claims.map((c) => c.words.map((w) => w.c).join(' '))).size === claims.length;
      if (distinct) {
        result.items = amtIdx.map((i, p) => makeItem(claims[p].words, claims[p].qty, toks[i].value));
        result.amount = result.items.reduce((a, it) => a + it.amount, 0);
      }
    }
  }
  if (result.amount === null && amtIdx.length) {
    const marked = amtIdx.find((i) => CURRENCY.has(toks[i + 1]?.c) || CURRENCY.has(toks[i - 1]?.c));
    const i = marked ?? amtIdx[0];
    result.amount = toks[i].value;
    const ws = itemWordsIn(0, toks.length - 1);
    const qty = qtyIn(0, toks.length - 1);
    if (ws.length || qty) result.items = [makeItem(ws, qty, result.amount)];
  }
  if (!result.splits) {
    const allModes = toks.map(modeOf).filter(Boolean);
    if (allModes.length) result.mode = allModes[allModes.length - 1];
  }
  if (result.splits) result.mode = 'split';

  /* decide intent when no verb was said */
  if (!intent) {
    if (result.person || result.candidates) {
      intent = null; // money direction unknown: ask
    } else if (result.amount !== null) {
      guessed = true;
      if (book === 'ghar') intent = 'expense';
      else if (result.items.some((it) => it.unit && WHOLESALE_UNITS.has(canon(it.unit)))) intent = 'purchase';
      else if (result.items.some((it) => it.category)) intent = 'expense';
      else intent = 'sale';
    }
  }
  if (intent === 'expense' && book === 'dukaan' && !anyMention && !has(GIVE) && !has(SEND) && !has(DID) && !has(SALARY) &&
    !words.some((t) => EXPENSE.has(t.c) && !GOODS_OUT.has(t.c)) && !words.some((t) => CATEGORY.has(t.c)) && result.items.some((it) => it.name)) {
    intent = 'sale'; // in a shop, "biscuit aur namkeen 60 ka gaya" means it was sold
  }
  if (intent === 'income') { result.items = []; result.category = has(SALARY) ? 'Salary' : 'Aamdani'; }
  if (intent === 'expense' || intent === 'purchase') {
    const big = [...result.items].sort((a, b) => (b.amount || 0) - (a.amount || 0))[0];
    const anyCat = pickCat(words.map((t) => CATEGORY.get(t.c)));
    result.category = big?.category || anyCat || (intent === 'expense' ? (book === 'ghar' ? (has(ITEM_WORDS) ? 'Groceries' : 'Other') : 'Dukaan kharcha') : 'Stock');
  }

  result.intent = intent || 'unclear';

  /* follow-up questions */
  if (!intent && (result.person || result.candidates) && result.amount !== null) {
    result.question = { type: 'direction', text: 'Aapne diye ya aapko mile?', options: ['Udhaar diya', 'Paise mile'] };
  } else if (result.candidates) {
    const first = result.candidates[0].name.split(' ')[0];
    const rest = result.candidates.map((c) => c.name.split(' ').slice(1).join(' ') || c.name);
    result.question = { type: 'choose_person', text: `Kaunse ${first}? ${rest.join(' ya ')}?`, options: result.candidates.map((c) => c.name) };
  } else if ((intent === 'credit_given' || intent === 'payment_received') && !result.person) {
    result.question = { type: 'person', text: intent === 'credit_given' ? 'Kisko udhaar diya? Naam boliye.' : 'Kisse paise mile? Naam boliye.' };
  } else if (intent && result.amount === null) {
    result.question = { type: 'amount', text: 'Kitne rupaye?' };
  }

  if (result.intent === 'unclear') result.confidence = result.question ? 0.5 : 0.2;
  else if (result.question) result.confidence = 0.55;
  else result.confidence = guessed ? 0.65 : 0.92;
  result.label = INTENT_LABEL[result.intent] || null;
  return result;
}

/* ------------------------------------------------------------------ */
/* 7. Small helpers used by the voice loop                             */
/* ------------------------------------------------------------------ */
const YES = L('haan han ha haa ho hoy hau theek thik sahi yes yeah yep ok okay okk bilkul kardo save done correct hanji haanji barobar chalega');
const NO = L('nahi nahin nai na no galat mat nako cancel wrong');

/** "haan" -> yes, "nahi 600" -> no + rest "600". */
export function yesNo(text) {
  const { tokens } = normalize(text);
  const words = tokens.filter((t) => t.type === 'word');
  if (!words.length) return { answer: null, rest: '' };
  const first = words[0].c;
  const pair = words.length > 1 ? `${first} ${words[1].c}` : '';
  if (pair === 'kar do' || pair === 'thik hai' || pair === 'sahi hai') return { answer: 'yes', rest: '' };
  if (YES.has(first)) {
    const rest = words.slice(1).filter((w) => !YES.has(w.c) && !['hai', 'ji'].includes(w.c));
    if (!rest.length || rest.every((w) => STOP.has(w.c))) return { answer: 'yes', rest: '' };
  }
  if (NO.has(first)) return { answer: 'no', rest: words.slice(1).filter((w) => !NO.has(w.c)).map((w) => w.raw).join(' ') };
  // A short reply ending in "sahi hai" / "theek hai" with no "nahi" in it: "bilkul sahi hai", and
  // "haan sahi hai" when the on-device recognizer hears the short "haan" as "aap" ("आप सही है").
  const last2 = words.slice(-2).map((w) => w.c).join(' ');
  if (words.length <= 4 && (last2 === 'sahi hai' || last2 === 'thik hai') && !words.some((w) => NO.has(w.c))) return { answer: 'yes', rest: '' };
  return { answer: null, rest: text };
}

/** First amount in a short answer like "chhe sau" or "600 rupaye". */
export function readAmount(text) {
  const toks = numberize(normalize(text).tokens);
  const n = toks.find((t) => t.type === 'num');
  return n ? n.value : null;
}

export function readMode(text) {
  const { tokens } = normalize(text);
  if (tokens.some((t) => UPI.has(t.c))) return 'upi';
  if (tokens.some((t) => CASH.has(t.c))) return 'cash';
  return null;
}

/** Pick one of the options from a short spoken answer ("Patil wale", "doosra", "mile"). */
export function matchOption(text, options) {
  const { tokens } = normalize(text);
  const keys = tokens.filter((t) => t.type === 'word').map((t) => nameKey(t.c));
  for (let i = 0; i < options.length; i++) {
    const optKeys = options[i].split(/\s+/).map(nameKey);
    if (optKeys.some((k) => keys.some((x) => similar(x, k)))) return i;
  }
  const c = tokens.map((t) => t.c);
  if (c.some((w) => ['pehla', 'pahla', 'first', 'ek'].includes(w))) return 0;
  if (c.some((w) => ['dusra', 'second', 'do'].includes(w))) return 1;
  return -1;
}

/** Direction answer: did the user give money or get it? */
export function readDirection(text) {
  const { tokens } = normalize(text);
  const has = (set) => tokens.some((t) => set.has(t.c));
  const S = ` ${tokens.map((t) => t.c).join(' ')} `;
  if (has(CREDIT_STRONG) || has(GIVE) || has(SEND)) return 'credit_given';
  if (has(PAY_IN) || PAY_IN_PHRASES.some((p) => S.includes(` ${p} `))) return 'payment_received';
  return null;
}

export const formatINR = (n) => (n === null || n === undefined ? '' : Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 }));
