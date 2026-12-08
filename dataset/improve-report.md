# Bolo improve report

Run 2026-12-06 19:54 UTC on parser commit `39ca9a1` (with local changes in public/js). Generated file: bolo-dataset.jsonl.

This report only suggests changes. Nothing here edits the parser. Counts are "up to": one sentence can appear under several suggestions.

## Scores

| Set | Sentences | Action right | Core (intent, amount, person) | Reply kind right |
|---|---:|---:|---:|---:|
| Gold (hand-checked) | 408 | 99.3% | 99.3% | 100% |
| Generated, clean | 58768 | 100% | 100% | 100% |
| Generated, recognition noise | 8113 | 97.8% | 97.8% | 99.6% |
| Generated, all | 66881 | 99.7% | 99.7% | 99.9% |
| Real voice log | 0 | - | - | - |

Since the last run (2026-12-06, `39ca9a1`): gold +0, generated +0, noise +0 points.

## Confirmed bugs, by sentences affected

Found while building the dataset and checked by hand (see dataset/known-issues.js).

### 1. A new name with no postposition is treated as a sale (6 failing sentences)

- **Where:** parser.js findPersons(): an unknown word needs ko/ne/ka... after it to count as a name
- **Effect:** "Rahul 500" is saved as a ₹500 sale instead of asking "diye ya mile?".
- **Suggested fix:** If the only other word is a capitalised unknown word next to the amount, treat it as a name and ask the direction.
- e.g. `Pin ki didi 940` → sale · ₹940 (want ask direction · Pinky · ₹940)
- e.g. `Pin ki paune do hazar` → sale · ₹1,750 (want ask direction · Pinky · ₹1,750)

### 2. "saath" / "साठ" (60) is dropped inside a longer number (3 failing sentences)

- **Where:** parser.js NEEDS_CONTEXT contains "saath" (it also means "with"), so "char sau saath" stops at 400
- **Effect:** "सात सौ साठ" = 700, "char sau saath" = 400.
- **Suggested fix:** Allow a NEEDS_CONTEXT word when it follows "sau"/"hazaar" (the number has already started).
- e.g. `Sabzi saath aur doodh 630` → expense · ₹630 · Groceries (want expense · ₹690)
- e.g. `सब्जी साठ और दूध 7500` → expense · ₹7,500 · Groceries (want expense · ₹7,560)

### 3. Person corrections without a postposition ask the direction about the wrong person (1 failing sentences)

- **Where:** parser.js applyCorrection(): the person-correction rule needs ko/ne/ka... before "nahi"
- **Effect:** "Sunita nahi, Pinky ne 100 diye" asks "Sunita: diye ya mile?".
- **Suggested fix:** Also treat "<known name> nahi" as a person correction.
- e.g. `Imran bhai ko nahi Ramesh Sharma ko saath udhaar` → ask amount · credit_given · Ramesh Sharma (want credit_given · ₹60 · Ramesh Sharma)

## Words seen mostly in failing sentences

A word is listed when at least 60% of the sentences containing it fail. "Unlocks" = failing sentences that contain it.

| # | Word (canonical) | Unlocks | Fail rate | Mostly wrong | Suggestion | Example |
|---:|---|---:|---:|---|---|---|
| 1 | `pin` | 75 | 94.9% | person | names: is "pin" a postposition, honorific or Marathi ending the name finder misses (SUFFIX_POST / HONORIFIC / NOT_A_NAME)? | Pin ki ko 80 udhaar → credit_given · ₹80 · Pin (want credit_given · ₹80 · Pinky) |
| 2 | `ram` | 50 | 87.7% | person | names: is "ram" a postposition, honorific or Marathi ending the name finder misses (SUFFIX_POST / HONORIFIC / NOT_A_NAME)? | in Ram ko 500 udhaar diya → credit_given · ₹500 · Ram (want credit_given · ₹500 · Imran) |
| 3 | `im` | 23 | 88.5% | person | names: is "im" a postposition, honorific or Marathi ending the name finder misses (SUFFIX_POST / HONORIFIC / NOT_A_NAME)? | Im Ran bhai ko 630 udhaar diya → credit_given · ₹630 · Im Ran (want credit_given · ₹630 · Imran) |
| 4 | `ran` | 22 | 88% | person | names: is "ran" a postposition, honorific or Marathi ending the name finder misses (SUFFIX_POST / HONORIFIC / NOT_A_NAME)? | Im Ran bhai ko 630 udhaar diya → credit_given · ₹630 · Im Ran (want credit_given · ₹630 · Imran) |
| 5 | `lachmi` | 21 | 84% | person | names: is "lachmi" a postposition, honorific or Marathi ending the name finder misses (SUFFIX_POST / HONORIFIC / NOT_A_NAME)? | लछमी जी के खाते में 71 लिख दो → credit_given · ₹71 · Lachhmi (want credit_given · ₹71 · Lakshmi) |

## Intent confusions (expected → what Bolo did)

| Expected → got | Sentences | Examples |
|---|---:|---|
| payment_received → expense | 15 | `Deepak pura hisaab kar diya 780`<br>`Raju pura hisaab kar diya 3000`<br>`अनिल यादव पूरा हिसाब कर दिया 860` |
| unclear → sale | 6 | `Pin ki didi 940`<br>`Pin ki paune do hazar`<br>`Im Ran 670` |
| unclear → query | 3 | `dukaan kitne baje khulegi`<br>`What is the weather today`<br>`What is the weather today.` |
| customer → query | 2 | `पिन की का हिसाब दिखाओ`<br>`हां जी पिन की दीदी का हिसाब दिखाओ` |
| fix → undo | 2 | `Bhaiya in Ram wali entry delete karo`<br>`अरे पिन कीची एंट्री काढून टाका` |
| customer → undo | 1 | `Ok Remove Im Ran from the khata` |
| customer → unclear | 1 | `हं इन रामचा हिशोब दाखवा` |

## Sentence shapes that fail most (generated templates)

Template ids are `group.language.n`, numbered in the order they appear in dataset/generate.js.

| Template | Fails | Of | Fail rate | Example |
|---|---:|---:|---:|---|
| `payment.hindi.6` | 9 | 176 | 5.1% | अनिल यादव पूरा हिसाब कर दिया 860 → expense · ₹860 · Dukaan kharcha (want payment_received · ₹860 · Anil Yadav) |
| `credit.hindi.9` | 4 | 210 | 1.9% | इन राम को 16 किलो दाल दिया नौ सौ बीस का उधार → credit_given · ₹920 · Ram (want credit_given · ₹920 · Imran) |
| `credit.marathi.3` | 4 | 203 | 2% | ऐका लछमीला 810 उधारी दिली → credit_given · ₹810 · Lachhmi (want credit_given · ₹810 · Lakshmi) |
| `fix_change.hindi.1` | 4 | 130 | 3.1% | पिन की की एंट्री चार हजार छह सौ नहीं 9000 थी → fix change · Pin · old 4,600 · new 9,000 (want fix change · Pinky · old 4,600 · new 9,000) |
| `correction_amount.hindi.1` | 4 | 173 | 2.3% | अरे भाई इन राम को चार सौ सॉरी 6800 उधार दिया → credit_given · ₹6,800 · Ram (want credit_given · ₹6,800 · Imran) |
| `credit.hinglish.7` | 3 | 209 | 1.4% | Ramesh Sharma ka so pachas udhaar likho → credit_given · ₹50 · Ramesh Sharma (want credit_given · ₹150 · Ramesh Sharma) |
| `credit.hindi.3` | 3 | 199 | 1.5% | पिन की का 86 लिख लो → credit_given · ₹86 · Pin (want credit_given · ₹86 · Pinky) |
| `payment.hinglish.6` | 3 | 173 | 1.7% | Deepak pura hisaab kar diya 780 → expense · ₹780 · Dukaan kharcha (want payment_received · ₹780 · Deepak) |
| `payment.english.1` | 3 | 169 | 1.8% | Received six hundred from Im Ran → payment_received · ₹600 · Im Ran (want payment_received · ₹600 · Imran) |
| `query_person.hinglish.2` | 3 | 87 | 3.4% | Pin ki ke kitne paise baaki hain → query person_balance · today · Pin (want query person_balance · Pinky) |
| `query_person.hindi.0` | 3 | 89 | 3.4% | इन राम का कितना बाकी है → query person_balance · today · Ram (want query person_balance · Imran) |
| `customer_phone.marathi.0` | 3 | 130 | 2.3% | इन रामचा नंबर +91 93267 60225 आहे → customer add · Raamchaa Aahe · 9326760225 (want customer phone · Imran · 9326760225) |
| `fix_change.hinglish.0` | 3 | 137 | 2.2% | Pin ki wali entry 620 nahi 450 thi → fix change · Pin · old 620 · new 450 (want fix change · Pinky · old 620 · new 450) |
| `fix_change.english.0` | 3 | 129 | 2.3% | Change Im Ran bhai's entry from 150 to 4500 → fix change · Im Ran · old 150 · new 4,500 (want fix change · Imran · old 150 · new 4,500) |
| `fix_delete.hindi.0` | 3 | 100 | 3% | पिन की की एंट्री हटा दो → fix delete · Pin (want fix delete · Pinky) |
| `ask_direction.hinglish.0` | 3 | 293 | 1% | Pin ki didi 940 → sale · ₹940 (want ask direction · Pinky · ₹940) |
| `ask_direction.hinglish.1` | 3 | 284 | 1.1% | Pin ki 9700 rupaye → sale · ₹9,700 (want ask direction · Pinky · ₹9,700) |
| `credit.hinglish.1` | 2 | 205 | 1% | Pin ki ko 10 ka saaman udhaar diya → credit_given · ₹10 · Pin (want credit_given · ₹10 · Pinky) |
| `credit.hinglish.3` | 2 | 209 | 1% | Lakshmi didi ka saath likh lo → ask amount · credit_given · Lakshmi (want credit_given · ₹60 · Lakshmi) |
| `credit.hinglish.8` | 2 | 201 | 1% | Haan toh likh lo Pin ki 24 → credit_given · ₹24 · Pin (want credit_given · ₹24 · Pinky) |
| `credit.hinglish.13` | 2 | 207 | 1% | Im Ran ko 5700 ka samaan diya udhaar pe → credit_given · ₹5,700 · Im Ran (want credit_given · ₹5,700 · Imran) |
| `credit.hindi.2` | 2 | 199 | 1% | लछमी जी के खाते में 71 लिख दो → credit_given · ₹71 · Lachhmi (want credit_given · ₹71 · Lakshmi) |
| `credit.hindi.5` | 2 | 205 | 1% | पिन की ने 800 का सामान उधार लिया → credit_given · ₹800 · Pin (want credit_given · ₹800 · Pinky) |
| `credit.hindi.6` | 2 | 210 | 1% | लछमी का सात हज़ार छह सौ उधार लिखो → credit_given · ₹7,600 · Lachhmi (want credit_given · ₹7,600 · Lakshmi) |
| `credit.marathi.2` | 2 | 203 | 1% | लछमीच्या खात्यावर पाचशे लिहा → credit_given · ₹500 · Lachhmi (want credit_given · ₹500 · Lakshmi) |
| `credit.marathi.5` | 2 | 198 | 1% | Pin kila 9500 udhari dili → credit_given · ₹9,500 · Pin Kila (want credit_given · ₹9,500 · Pinky) |
| `credit.english.0` | 2 | 211 | 0.9% | okay Gave 550 credit to Pin ki → credit_given · ₹550 · Pin (want credit_given · ₹550 · Pinky) |
| `credit.english.1` | 2 | 204 | 1% | Pin ki didi took goods worth ninety on credit → credit_given · ₹90 · Pin (want credit_given · ₹90 · Pinky) |
| `payment.hinglish.2` | 2 | 169 | 1.2% | Im Ran ne 790 rupay jama kiye → payment_received · ₹790 · Im Ran (want payment_received · ₹790 · Imran) |
| `payment.hinglish.3` | 2 | 164 | 1.2% | in Ram ka 560 aa gaya → payment_received · ₹560 · Ram (want payment_received · ₹560 · Imran) |

## Amount failures by how the number was said

| Form | Amount wrong | Of | Example |
|---|---:|---:|---|
| words | 5 | 11767 | Sabzi saath aur doodh 630 → expense · ₹630 · Groceries (want expense · ₹690) |

## Names: failures by kind of name

| Name kind | Person wrong | Of |
|---|---:|---:|
| known | 90 | 8043 |
| known_honorific | 41 | 2111 |
| known_fused | 20 | 1732 |
| new | 1 | 5168 |
| correction | 1 | 1380 |

## Gold sentences Bolo gets wrong

- `in Ram ko 500 udhaar diya` → credit_given · ₹500 · Ram (want credit_given · ₹500 · Imran)
- `इन राम को 500 उधार दिया` → credit_given · ₹500 · Ram (want credit_given · ₹500 · Imran)
- `Pin ki ko 80 udhaar` → credit_given · ₹80 · Pin (want credit_given · ₹80 · Pinky)

## What the fallbacks would catch

Of the generated sentences Bolo gets wrong, 4.1% would be sent to the AI model when a key is set (against 4.3% of the ones it gets right), and 51.8% would be sent to cloud speech-to-text (against 4.4%). The benchmark scores the offline parser alone; it makes no network calls.

## Limits

- Typed transcripts, not audio: this measures understanding, not hearing.
- Generated labels are right by construction (template + values), but the sentences are only as varied as the templates.
- The gold set is small and written by one person.
