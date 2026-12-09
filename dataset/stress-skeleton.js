// The "skeleton" of a sentence: every number (digits, number words in Hindi / Marathi / English, glued forms like
// "charso", currency words) replaced by '#'. Two cases with the same skeleton differ only in how much money they say.
// Used by stress-source.js (to keep amount-only near-duplicates under 3%) and by scripts/stress.js (to report the rate).

const WORDS = `
ek do teen tin char chaar paanch panch pach chhe che chhah saat sat aath ath nau das dus gyarah gyara barah bara terah tera chaudah chauda
pandrah pandra solah sola satrah satra atharah athara unnis unees bees bis ikkis bais baees teis teyis chaubis chaubees pachchis pachis pacchis
pachees chhabbis chabbis sattais atthais athais untis untees tees tis ikattis iktees battis battees taintis tetis chauntis chautis paintis pentis
chhattis chattis saintis adtis artis untalis unchalis chalis chaalis chalees iktalis bayalis beyalis taintalis tetalis chavalis chauvalis
paintalis pentalis chhiyalis saintalis adtalis artalis unchas unchaas pachas pachaas ikyavan ikyawan bavan baawan tirepan trepan chauvan
chauwan pachpan chhappan chappan sattavan sattawan atthavan athawan unsath saath sath iksath basath tirsath tresath chaunsath chausath
painsath pensath chhiyasath sadsath sarsath adsath arsath unhattar sattar ikhattar bahattar tihattar chauhattar pachhattar pichattar
pachattar chhihattar sathattar satattar athhattar athattar unyasi unnasi assi asi ikyasi bayasi tirasi chaurasi pachasi pachaasi chhiyasi
sattasi atthasi navasi nawasi nabbe nabbay ikyanve banve baanve tiranve chauranve pachanve panchanve chhiyanve sattanve atthanve ninyanve
ninnyanve sau so sow sou saw hazaar hazar hajar hajaar hazzar hazard lakh lac laakh lack crore karod karor dedh derh dhai dhaai dhaee sawa
sava savva saade sade saadhe paune pone don daha akra ekonis vees panchvis pastis panchechalis pannas pasashta panchahattar ainshi navvad
shambhar ekshe she did adich paun pavne shunya zero oh double triple
one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty thirty
forty fifty sixty seventy eighty ninety hundred thousand tree tousand hunred hundered tirty and
rupaye rupay rupees rupee rupiya rs bucks only k
एक दो तीन चार पांच पाँच छह छः छे सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह पन्द्रह सोलह सत्रह अठारह अट्ठारह उन्नीस बीस इक्कीस बाईस तेईस
चौबीस पच्चीस छब्बीस सत्ताईस अट्ठाईस उनतीस तीस इकतीस बत्तीस तैंतीस चौंतीस पैंतीस छत्तीस सैंतीस अड़तीस उनतालीस चालीस इकतालीस बयालीस
तैंतालीस चवालीस चौवालीस पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास पचास इक्यावन बावन तिरेपन चौवन पचपन छप्पन सत्तावन अट्ठावन उनसठ साठ
इकसठ बासठ तिरसठ चौंसठ पैंसठ छियासठ सड़सठ अड़सठ उनहत्तर सत्तर इकहत्तर बहत्तर तिहत्तर चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर उन्यासी
उन्नासी अस्सी इक्यासी बयासी तिरासी चौरासी पचासी छियासी सत्तासी अट्ठासी नवासी नब्बे इक्यानवे बानवे तिरानवे चौरानवे पचानवे छियानवे
सत्तानवे अट्ठानवे निन्यानवे सौ सो हज़ार हजार लाख करोड़ डेढ़ डेढ ढाई सवा साढ़े साढे पौने
दोन पाच सहा नऊ दहा अकरा बारा तेरा चौदा पंधरा सोळा सतरा अठरा एकोणीस वीस पंचवीस पस्तीस चाळीस पंचेचाळीस पन्नास पासष्ट पंचाहत्तर ऐंशी नव्वद
शंभर शे एकशे दीड अडीच सव्वा साडे पावणे पाऊण शून्य जीरो ज़ीरो रुपये रुपए रु रु. रुपयांचा
`.split(/\s+/).filter(Boolean);
const NUM = new Set(WORDS.map((w) => w.toLowerCase()));

const DIGITY = /^[₹]?[\d०-९][\d०-९,.\-/]*[kK]?(\/-)?$/;

function isNumWord(t, depth = 0) {
  if (!t) return false;
  if (NUM.has(t) || DIGITY.test(t)) return true;
  if (depth > 3) return false;
  // glued pieces: "charso", "paanchsau", "चारसौ", "साडेतीनशे", "dohazaar"
  for (let i = t.length - 1; i >= 2; i--) {
    const head = t.slice(0, i);
    if (NUM.has(head) && head.length >= 2 && isNumWord(t.slice(i), depth + 1)) return true;
  }
  return false;
}

/** Sentence -> skeleton with every number written as '#'. */
export function skeleton(sentence) {
  const toks = String(sentence).toLowerCase().replace(/[₹]/g, ' ₹').replace(/[,.?!।|"']/g, ' ').split(/\s+/).filter(Boolean);
  const out = [];
  for (let t of toks) {
    t = t.replace(/[\d०-९]+/g, '#');
    const bare = t.replace(/-/g, '');
    const w = t === '#' || /^#+[k]?$/.test(t) || t === '₹' || t === '/-' || isNumWord(bare) || isNumWord(t.replace(/#/g, '')) && /#/.test(t) ? '#' : t;
    if (w === '#' && out[out.length - 1] === '#') continue;
    out.push(w);
  }
  return out.join(' ');
}
