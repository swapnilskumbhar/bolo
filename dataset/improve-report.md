# Bolo improve report

Run 2026-12-12 13:07 UTC on parser commit `326b922` (with local changes in public/js). Generated file: bolo-dataset.jsonl.

This report only suggests changes. Nothing here edits the parser. Counts are "up to": one sentence can appear under several suggestions.

## Scores

| Set | Sentences | Action right | Core (intent, amount, person) | Reply kind right |
|---|---:|---:|---:|---:|
| Gold (hand-checked) | 576 | 98.3% | 98.3% | 99% |
| Generated, clean | 60107 | 99.7% | 99.7% | 99.7% |
| Generated, recognition noise | 8724 | 98.1% | 98.2% | 99.1% |
| Generated, all | 68831 | 99.5% | 99.5% | 99.6% |
| Gold, money sentences | 421 | 99.3% | 99.3% | 100% |
| Gold, app commands | 155 | 95.5% | 95.5% | 96.1% |
| Generated, money sentences | 67127 | 99.8% | 99.8% | 99.9% |
| Generated, app commands | 1704 | 87.3% | 87.7% | 88% |
| Real voice log | 0 | - | - | - |

App commands in the gold set, by command (right / sentences): khata 19/20 · entries 15/15 · entry-fix 10/11 · search 10/10 · rename 9/10 · month 9/9 · setting 9/9 · screen 5/6 · back 6/6 · merge 4/6 · wipe 5/5 · shop-open 4/4 · shop-rename 4/4 · book 4/4 · answer_query 4/4 · save 4/4 · restore 3/3 · shops 3/3 · settings 3/3 · help 2/3 · customer_op 3/3 · more 2/2 · ask 2/2 · shop-add 2/2 · parchi 2/2 · entry-open 1/1 · pad 1/1 · undo 1/1 · fix_entry 1/1 · not_understood 1/1.

Since the last run (2026-12-12, `6d3eef2`): gold money sentences +0, generated money sentences +0 points, gold app commands +20, generated app commands +29.1.

## Confirmed bugs, by sentences affected

Found while building the dataset and checked by hand (see dataset/known-issues.js).

### 1. App commands stop working after "haan", "arre", "achha", "ok" (46 failing sentences)

- **Where:** commands.js: only() has no filler words, while parser.js skips them
- **Effect:** "Haan khata kholo" asks "Kisko udhaar diya?".
- **Suggested fix:** Drop leading filler words before readCommand() looks at the sentence.
- e.g. `haan ji bolo screen par jao` → not_understood (want app screen · home)
- e.g. `umm Open the home page` → not_understood (want app screen · home)

### 2. "Didi", "bhai", "ji" after a name hide the customer from app commands (36 failing sentences)

- **Where:** commands.js matchCustomers(): every word must be part of the customer name; the search keeps the honorific in its text
- **Effect:** "Sunita didi ka naam badlo" is not understood; "Sunita didi ko dhoondo" searches the entries for "sunita didi" and finds nothing.
- **Suggested fix:** Drop honorifics before matching and from the search text (but keep "Gupta Ji" findable).
- e.g. `लक्ष्मी आंटी को ढूंढो` → app search · in entries · "lakshmi anti" (want app search · in khata · "Lakshmi")
- e.g. `लक्ष्मी आंटी का खाता ढूंढो` → app search · in khata · "lakshmi anti" (want app search · in khata · "Lakshmi")

### 3. A new name with no postposition is treated as a sale (4 failing sentences)

- **Where:** parser.js findPersons(): an unknown word needs ko/ne/ka... after it to count as a name
- **Effect:** "Rahul 500" is saved as a ₹500 sale instead of asking "diye ya mile?".
- **Suggested fix:** If the only other word is a capitalised unknown word next to the amount, treat it as a name and ask the direction.
- e.g. `Pin ki 9300` → sale · ₹9,300 (want ask direction · Pinky · ₹9,300)
- e.g. `Pin ki 640 rupaye` → sale · ₹640 (want ask direction · Pinky · ₹640)

### 4. "saath" / "साठ" (60) is dropped inside a longer number (3 failing sentences)

- **Where:** parser.js NEEDS_CONTEXT contains "saath" (it also means "with"), so "char sau saath" stops at 400
- **Effect:** "सात सौ साठ" = 700, "char sau saath" = 400.
- **Suggested fix:** Allow a NEEDS_CONTEXT word when it follows "sau"/"hazaar" (the number has already started).
- e.g. `Sabzi saath aur doodh 630` → expense · ₹630 · Groceries (want expense · ₹690)
- e.g. `सब्जी साठ और दूध 7500` → expense · ₹7,500 · Groceries (want expense · ₹7,560)

### 5. Person corrections without a postposition ask the direction about the wrong person (1 failing sentences)

- **Where:** parser.js applyCorrection(): the person-correction rule needs ko/ne/ka... before "nahi"
- **Effect:** "Sunita nahi, Pinky ne 100 diye" asks "Sunita: diye ya mile?".
- **Suggested fix:** Also treat "<known name> nahi" as a person correction.
- e.g. `Imran bhai ko nahi Ramesh Sharma ko saath udhaar` → ask amount · credit_given · Ramesh Sharma (want credit_given · ₹60 · Ramesh Sharma)

## Words seen mostly in failing sentences

A word is listed when at least 60% of the sentences containing it fail. "Unlocks" = failing sentences that contain it.

| # | Word (canonical) | Unlocks | Fail rate | Mostly wrong | Suggestion | Example |
|---:|---|---:|---:|---|---|---|
| 1 | `pin` | 55 | 93.2% | person | names: is "pin" a postposition, honorific or Marathi ending the name finder misses (SUFFIX_POST / HONORIFIC / NOT_A_NAME)? | Pin ki ko 80 udhaar → credit_given · ₹80 · Pin (want credit_given · ₹80 · Pinky) |
| 2 | `find` | 34 | 100% | type | add "find" to the word lists in commands.js (most of its misses should be app_command) | Find Ramesh Patil → not_understood (want app search · in khata · "Ramesh Patil") |
| 3 | `name` | 30 | 90.9% | type | add "name" to the word lists in commands.js (most of its misses should be app_command) | Change Imran's name to Imran Khan → not_understood (want app rename · Imran · "Imran Khan") |
| 4 | `merge` | 30 | 100% | type | add "merge" to the word lists in commands.js (most of its misses should be app_command) | Merge Sunita into Lakshmi → not_understood (want app merge · Sunita → Lakshmi) |
| 5 | `into` | 30 | 100% | type | add "into" to the word lists in commands.js (most of its misses should be app_command) | Merge Sunita into Lakshmi → not_understood (want app merge · Sunita → Lakshmi) |
| 6 | `ram` | 27 | 87.1% | person | names: is "ram" a postposition, honorific or Marathi ending the name finder misses (SUFFIX_POST / HONORIFIC / NOT_A_NAME)? | in Ram ko 500 udhaar diya → credit_given · ₹500 · Ram (want credit_given · ₹500 · Imran) |
| 7 | `rename` | 27 | 87.1% | type | add "rename" to the word lists in commands.js (most of its misses should be app_command) | Rename Ramesh Sharma to Ramesh Khan → not_understood (want app rename · Ramesh Sharma · "Ramesh Khan") |
| 8 | `lachmi` | 17 | 89.5% | person | names: is "lachmi" a postposition, honorific or Marathi ending the name finder misses (SUFFIX_POST / HONORIFIC / NOT_A_NAME)? | लछमी आंटी को 600 रुपए का सामान उधार दिया → credit_given · ₹600 · Lachhmi (want credit_given · ₹600 · Lakshmi) |
| 9 | `joron` | 11 | 100% | type | add "joron" to the word lists in commands.js (most of its misses should be app_command) | सुनीता भाभी को रमेश शर्मा में जोड़ों → not_understood (want app merge · Sunita → Ramesh Sharma) |

## Intent confusions (expected → what Bolo did)

| Expected → got | Sentences | Examples |
|---|---:|---|
| app_command → unclear | 187 | `मेन स्क्रीन पर जाओ`<br>`Pinky aur Sunita ko ek kar do`<br>`Change Imran's name to Imran Khan` |
| payment_received → expense | 13 | `Pin ki ne 350 ka payment kiya`<br>`Vijay Kumar pura hisaab kar diya 940`<br>`Shabnam pura hisaab kar diya pachanve` |
| app_command → query | 8 | `jinka hisaab saaf hai unko dikhao`<br>`What can I say`<br>`Jinka baaki hai unko dikhao` |
| app_command → expense | 7 | `Find the dal entry`<br>`Find the Maggi entry`<br>`okay Find the dal entry` |
| unclear → sale | 4 | `Pin ki 9300`<br>`Pin ki 640 rupaye`<br>`Pin ki didi tees rupaye` |
| app_command → credit_given | 4 | `Show credit entries`<br>`Show only credit entries`<br>`फक्त उधारी वाले दाखवा` |
| app_command → purchase | 4 | `Show purchase entries`<br>`Show only purchase entries`<br>`ok Show only purchase entries` |
| unclear → query | 3 | `dukaan kitne baje khulegi`<br>`What is the weather today`<br>`What is the weather today.` |
| customer → query | 2 | `achha Pin ki ki details dikhao`<br>`Dekho Pin ki ki details dikhao` |
| cash_in → unclear | 1 | `Galle mein sow rakhe` |
| app_command → payment_received | 1 | `इमरान को लक्ष्मी आंटी में मिला दो` |

## Sentence shapes that fail most (generated templates)

Template ids are `group.language.n`, numbered in the order they appear in dataset/generate.js.

| Template | Fails | Of | Fail rate | Example |
|---|---:|---:|---:|---|
| `app.english.18` | 29 | 31 | 93.5% | Change Imran's name to Imran More → not_understood (want app rename · Imran · "Imran More") |
| `app.english.20` | 29 | 29 | 100% | Merge Sunita into Gupta ji → not_understood (want app merge · Sunita → Gupta Ji) |
| `app.english.19` | 27 | 31 | 87.1% | Rename Ramesh Sharma to Ramesh Khan → not_understood (want app rename · Ramesh Sharma · "Ramesh Khan") |
| `app.english.13` | 20 | 20 | 100% | Find Ramesh Patil → not_understood (want app search · in khata · "Ramesh Patil") |
| `app.english.15` | 14 | 14 | 100% | Find the flour entry → not_understood (want app search · in entries · "flour") |
| `app.marathi.10` | 11 | 23 | 47.8% | ऑगस्ट महिन्याचा रेकॉर्ड दाखवा → not_understood (want app month · month 8) |
| `app.english.10` | 9 | 10 | 90% | Show only expense entries → not_understood (want app entries · all · expense) |
| `app.english.9` | 8 | 9 | 88.9% | Show credit entries → ask person · credit_given (want app entries · all · credit_given) |
| `app.hindi.34` | 8 | 36 | 22.2% | सुनीता भाभी को रमेश शर्मा में जोड़ों → not_understood (want app merge · Sunita → Ramesh Sharma) |
| `app.hindi.46` | 6 | 14 | 42.9% | नई दुकान कृष्णा मेडिकल जोड़ो → app shop-add · "Krishna Medikal" (want app shop-add · "Krishna Medical") |
| `app.english.11` | 5 | 5 | 100% | Show entries from this week → not_understood (want app entries · week · all) |
| `app.english.14` | 5 | 22 | 22.7% | Umm Search for Ramesh Sharma → app search · in entries · "umm ramesh sharma" (want app search · in khata · "Ramesh Sharma") |
| `customer_delete.hindi.0` | 4 | 58 | 6.9% | अच्छा इन राम का खाता बंद करो → customer delete · Ram (want customer delete · Imran) |
| `fix_change.hindi.1` | 4 | 136 | 2.9% | लछमी की एंट्री 4500 नहीं 910 रुपये थी → fix change · Lachhmi · old 4,500 · new 910 (want fix change · Lakshmi · old 4,500 · new 910) |
| `payment.hindi.6` | 3 | 168 | 1.8% | इन राम भाई ने पूरा हिसाब कर दिया इकसठ रुपए → payment_received · ₹61 · Ram (want payment_received · ₹61 · Imran) |
| `customer_phone.hinglish.0` | 3 | 135 | 2.2% | achha Pin ki ka number 7399043335 hai → customer add · Pin · 7399043335 (want customer phone · Pinky · 7399043335) |
| `customer_phone.hindi.1` | 3 | 137 | 2.2% | इन राम का मोबाइल नंबर 7481605697 → customer add · Raam · 7481605697 (want customer phone · Imran · 7481605697) |
| `fix_change.hindi.0` | 3 | 136 | 2.2% | तो इन राम वाली एंट्री 970 नहीं 800 रुपए थी → fix change · old 970 · new 800 (want fix change · Imran · old 970 · new 800) |
| `fix_delete.hindi.2` | 3 | 114 | 2.6% | हां जी पिन की वाली 9300 की एंट्री हटा दो → fix delete · Pin · old 9,300 (want fix delete · Pinky · old 9,300) |
| `ask_direction.hinglish.1` | 3 | 287 | 1% | Pin ki 640 rupaye → sale · ₹640 (want ask direction · Pinky · ₹640) |
| `correction_amount.hinglish.5` | 3 | 177 | 1.7% | Pin ki se saat hajar nau sau sorry 2250 mile → payment_received · ₹2,250 · Pin (want payment_received · ₹2,250 · Pinky) |
| `app.marathi.7` | 3 | 3 | 100% | या महिन्यातल्या एंट्री दाखवा → not_understood (want app entries · month · all) |
| `credit.hinglish.3` | 2 | 208 | 1% | Lakshmi didi ka saath likh lo → ask amount · credit_given · Lakshmi (want credit_given · ₹60 · Lakshmi) |
| `credit.marathi.2` | 2 | 210 | 1% | इन रामच्या खात्यावर 460 लिहा → credit_given · ₹460 · Ram (want credit_given · ₹460 · Imran) |
| `credit.english.1` | 2 | 214 | 0.9% | Pin ki took goods worth 240 on credit → credit_given · ₹240 · Pin (want credit_given · ₹240 · Pinky) |
| `payment.hinglish.5` | 2 | 182 | 1.1% | in Ram ne 3500 ka payment kiya → payment_received · ₹3,500 · Ram (want payment_received · ₹3,500 · Imran) |
| `payment.hinglish.6` | 2 | 164 | 1.2% | Vijay Kumar pura hisaab kar diya 940 → expense · ₹940 · Dukaan kharcha (want payment_received · ₹940 · Vijay Kumar) |
| `payment.hindi.13` | 2 | 168 | 1.2% | लछमी से 100 रुपए कैश मिले → payment_received · ₹100 · Lachhmi · cash (want payment_received · ₹100 · Lakshmi · cash) |
| `payment.marathi.2` | 2 | 167 | 1.2% | इन रामने दोन हजार अडीचशे जमा केले → payment_received · ₹2,250 · Ram (want payment_received · ₹2,250 · Imran) |
| `ghar_multi.hinglish.0` | 2 | 209 | 1% | Sabzi saath aur doodh 630 → expense · ₹630 · Groceries (want expense · ₹690) |

## Amount failures by how the number was said

| Form | Amount wrong | Of | Example |
|---|---:|---:|---|
| words | 4 | 11910 | Sabzi saath aur doodh 630 → expense · ₹630 · Groceries (want expense · ₹690) |
| digits | 1 | 36577 | Ramesh Sharma ko 1500 sorry sow pachchis udhaar → credit_given · ₹25 · Ramesh Sharma (want credit_given · ₹125 · Ramesh Sharma) |
| commas | 1 | 2969 | Ramesh Sharma se 7,800 sorry sow pachas mile → payment_received · ₹50 · Ramesh Sharma (want payment_received · ₹150 · Ramesh Sharma) |

## Names: failures by kind of name

| Name kind | Person wrong | Of |
|---|---:|---:|
| known | 88 | 8322 |
| correction | 39 | 1601 |
| known_honorific | 38 | 2255 |
| known_two_word | 21 | 3846 |
| known_fused | 15 | 1803 |
| new | 1 | 5227 |

## Gold sentences Bolo gets wrong

- `in Ram ko 500 udhaar diya` → credit_given · ₹500 · Ram (want credit_given · ₹500 · Imran)
- `इन राम को 500 उधार दिया` → credit_given · ₹500 · Ram (want credit_given · ₹500 · Imran)
- `Pin ki ko 80 udhaar` → credit_given · ₹80 · Pin (want credit_given · ₹80 · Pinky)
- `मेन स्क्रीन पर जाओ` → not_understood (want app screen · home)
- `jinka hisaab saaf hai unko dikhao` → query today · today (want app khata · clear)
- `Pinky aur Sunita ko ek kar do` → not_understood (want app merge) · either name may stay; Bolo reads it back
- `Change Imran's name to Imran Khan` → not_understood (want app rename · Imran · "Imran Khan")
- `Merge Sunita into Lakshmi` → not_understood (want app merge · Sunita → Lakshmi)
- `Make the last entry UPI` → not_understood (want app entry-fix · upi)
- `What can I say` → query today · today (want app help)

## What the fallbacks would catch

Of the generated sentences Bolo gets wrong, 61.3% would be sent to the AI model when a key is set (against 3.9% of the ones it gets right), and 72.3% would be sent to cloud speech-to-text (against 4.2%). The benchmark scores the offline parser alone; it makes no network calls.

## Limits

- Typed transcripts, not audio: this measures understanding, not hearing.
- Generated labels are right by construction (template + values), but the sentences are only as varied as the templates.
- The gold set is small and written by one person.
