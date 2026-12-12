# Bolo improve report

Run 2026-12-12 12:59 UTC on parser commit `6d3eef2`. Generated file: bolo-dataset.jsonl.

This report only suggests changes. Nothing here edits the parser. Counts are "up to": one sentence can appear under several suggestions.

## Scores

| Set | Sentences | Action right | Core (intent, amount, person) | Reply kind right |
|---|---:|---:|---:|---:|
| Gold (hand-checked) | 576 | 92.9% | 93.1% | 93.9% |
| Generated, clean | 60107 | 99.1% | 99.2% | 99.2% |
| Generated, recognition noise | 8724 | 97% | 97.2% | 98.1% |
| Generated, all | 68831 | 98.8% | 98.9% | 99.1% |
| Gold, money sentences | 421 | 99.3% | 99.3% | 100% |
| Gold, app commands | 155 | 75.5% | 76.1% | 77.4% |
| Generated, money sentences | 67127 | 99.8% | 99.8% | 99.9% |
| Generated, app commands | 1704 | 58.2% | 63.2% | 64.3% |
| Real voice log | 0 | - | - | - |

App commands in the gold set, by command (right / sentences): khata 13/20 · entries 12/15 · entry-fix 8/11 · search 8/10 · rename 6/10 · month 6/9 · setting 8/9 · screen 4/6 · back 4/6 · merge 4/6 · wipe 3/5 · shop-open 3/4 · shop-rename 4/4 · book 4/4 · answer_query 4/4 · save 4/4 · restore 1/3 · shops 2/3 · settings 1/3 · help 2/3 · customer_op 3/3 · more 2/2 · ask 2/2 · shop-add 2/2 · parchi 2/2 · entry-open 1/1 · pad 1/1 · undo 1/1 · fix_entry 1/1 · not_understood 1/1.

Since the last run (2026-12-06, `39ca9a1`): gold money sentences +0, generated money sentences +0.1 points. App commands are new in this run; the totals include them, so they cannot be compared with earlier totals.

## Confirmed bugs, by sentences affected

Found while building the dataset and checked by hand (see dataset/known-issues.js).

### 1. App commands stop working after "haan", "arre", "achha", "ok" (232 failing sentences)

- **Where:** commands.js: only() has no filler words, while parser.js skips them
- **Effect:** "Haan khata kholo" asks "Kisko udhaar diya?".
- **Suggested fix:** Drop leading filler words before readCommand() looks at the sentence.
- e.g. `Arre khata kholo` → ask person · credit_given (want app khata · all)
- e.g. `अरे खाता दिखाओ` → query dues · today (want app khata · all)

### 2. "Didi", "bhai", "ji" after a name hide the customer from app commands (220 failing sentences)

- **Where:** commands.js matchCustomers(): every word must be part of the customer name; the search keeps the honorific in its text
- **Effect:** "Sunita didi ka naam badlo" is not understood; "Sunita didi ko dhoondo" searches the entries for "sunita didi" and finds nothing.
- **Suggested fix:** Drop honorifics before matching and from the search text (but keep "Gupta Ji" findable).
- e.g. `Sunita bhabhi ko dhoondo` → app search · in entries · "sunita bhabhi" (want app search · in khata · "Sunita")
- e.g. `Pinky didi ko dhoondo` → app search · in entries · "pinky didi" (want app search · in khata · "Pinky")

### 3. "Sunita ka khata Imran mein mila do" asks for an udhaar amount (29 failing sentences)

- **Where:** commands.js: the join rule looks for "ko" or "aur" between the names, not "ka khata"
- **Effect:** Joining two customers turns into "Kitne rupaye?" for a new udhaar.
- **Suggested fix:** Also split the names at "ka khata".
- e.g. `Ramesh Patil ka khata Pinky didi mein mila do` → ask amount · credit_given · Ramesh Patil (want app merge · Ramesh Patil → Pinky)
- e.g. `Pinky didi ka khata Lakshmi ji mein mila do` → ask amount · credit_given · Pinky (want app merge · Pinky → Lakshmi)

### 4. "Naam badal ke X karo" saves the name "Ke X"; "naam theek karo" saves "Theek" (15 failing sentences)

- **Where:** commands.js, rename: "ke" and "theek" are not in the words dropped from the new name
- **Effect:** Bolo offers to rename Sunita to "Ke Sunita Devi", or Lakshmi to "Theek". The shopkeeper can still say nahi.
- **Suggested fix:** Drop "ke" after "badal", and treat theek / sahi as "no name given".
- e.g. `Sunita ka naam badal ke Sunita Devi kar do` → app rename · Sunita · "Ke Sunita Devi" (want app rename · Sunita · "Sunita Devi")
- e.g. `Lakshmi ka naam theek karo` → app rename · Lakshmi · "Theek" (want app rename · Lakshmi · (no name))

### 5. "Saari entry dikhao" is read as a saree (9 failing sentences)

- **Where:** commands.js ALL has sara / sare but not "saari"; parser.js then takes "saari" for the Shopping category
- **Effect:** "Aaj ki saari entry dikhao" answers with the Shopping spend.
- **Suggested fix:** Add "saari" (सारी) to ALL.
- e.g. `aaj ki saari entry dikhao` → query spend · today · Shopping (want app entries · today · all)
- e.g. `Saari entries dikhao` → query spend · today · Shopping (want app entries · all · all)

### 6. "ji" / "jo" / "haan ji" are read as the customer "Gupta Ji" (4 failing sentences)

- **Where:** parser.js matchKnown(): a customer name part that is an honorific ("Ji") has nameKey "j", and one-letter keys match by equality
- **Effect:** "Haan ji last wala hata do" becomes "delete customer Gupta Ji"; "Jo abhi likha woh hata do" too. Marathi "झाला" (jhala = stem "jha" + "la") also lands on Gupta Ji.
- **Suggested fix:** Skip honorific parts (ji, bhai, didi...) when building customerParts(), or require nameKey length >= 2 before a match.
- e.g. `Gupta ji ka khata Ramesh Patil mein mila do` → ask amount · credit_given · Gupta Ji (want app merge · Gupta Ji → Ramesh Patil)
- e.g. `Gupta ji ka khata Imran mein mila do` → ask amount · credit_given · Gupta Ji (want app merge · Gupta Ji → Imran)

### 7. A new name with no postposition is treated as a sale (4 failing sentences)

- **Where:** parser.js findPersons(): an unknown word needs ko/ne/ka... after it to count as a name
- **Effect:** "Rahul 500" is saved as a ₹500 sale instead of asking "diye ya mile?".
- **Suggested fix:** If the only other word is a capitalised unknown word next to the amount, treat it as a name and ask the direction.
- e.g. `Pin ki 9300` → sale · ₹9,300 (want ask direction · Pinky · ₹9,300)
- e.g. `Pin ki 640 rupaye` → sale · ₹640 (want ask direction · Pinky · ₹640)

### 8. "Delete everything" and "haan, sab mita do" delete the last entry (4 failing sentences)

- **Where:** commands.js: the wipe rule allows only its own words, so a filler ("haan", "arre", "bhaiya"), "saari" or "everything" makes it return null; parser.js then reads the delete word as undo
- **Effect:** doUndo() runs at once, without asking: the newest entry is gone instead of a refusal.
- **Suggested fix:** Refuse when an "all" word (sab, saari, poora, all, everything) and a delete word come together, whatever else is said; never pass such a sentence on to undo.
- e.g. `Delete everything` → undo (want app wipe)
- e.g. `Haan toh sab mita do` → undo (want app wipe)

### 9. "saath" / "साठ" (60) is dropped inside a longer number (3 failing sentences)

- **Where:** parser.js NEEDS_CONTEXT contains "saath" (it also means "with"), so "char sau saath" stops at 400
- **Effect:** "सात सौ साठ" = 700, "char sau saath" = 400.
- **Suggested fix:** Allow a NEEDS_CONTEXT word when it follows "sau"/"hazaar" (the number has already started).
- e.g. `Sabzi saath aur doodh 630` → expense · ₹630 · Groceries (want expense · ₹690)
- e.g. `सब्जी साठ और दूध 7500` → expense · ₹7,500 · Groceries (want expense · ₹7,560)

### 10. "दिसंबर" is not recognised as December (2 failing sentences)

- **Where:** commands.js MONTHS: "दिसंबर" comes out as "disanbar", the pattern expects "disam"
- **Effect:** Bolo opens the current month instead of December. "दिसम्बर" works.
- **Suggested fix:** Let the December pattern take n or m, as the November one does.
- e.g. `दिसंबर का रिकॉर्ड दिखाओ` → query report · today (want app month · month 12)
- e.g. `दिसंबर की रिपोर्ट दिखाओ` → query report · today (want app month · month 12)

### 11. Person corrections without a postposition ask the direction about the wrong person (1 failing sentences)

- **Where:** parser.js applyCorrection(): the person-correction rule needs ko/ne/ka... before "nahi"
- **Effect:** "Sunita nahi, Pinky ne 100 diye" asks "Sunita: diye ya mile?".
- **Suggested fix:** Also treat "<known name> nahi" as a person correction.
- e.g. `Imran bhai ko nahi Ramesh Sharma ko saath udhaar` → ask amount · credit_given · Ramesh Sharma (want credit_given · ₹60 · Ramesh Sharma)

### 12. "Galti se hata diya, wapas lao" deletes one more entry (1 failing sentences)

- **Where:** commands.js: the restore rule does not know "se" + "diya" / "gaya" ("hata diya", "delete ho gaya"), so parser.js reads "hata" as undo
- **Effect:** The shopkeeper asks for an entry back and loses another one.
- **Suggested fix:** Treat "wapas lao" as restore whatever comes before it, unless a customer or an amount is named.
- e.g. `galti se hata diya, wapas lao` → undo (want app restore)

## Words seen mostly in failing sentences

A word is listed when at least 60% of the sentences containing it fail. "Unlocks" = failing sentences that contain it.

| # | Word (canonical) | Unlocks | Fail rate | Mostly wrong | Suggestion | Example |
|---:|---|---:|---:|---|---|---|
| 1 | `pin` | 55 | 93.2% | person | names: is "pin" a postposition, honorific or Marathi ending the name finder misses (SUFFIX_POST / HONORIFIC / NOT_A_NAME)? | Pin ki ko 80 udhaar → credit_given · ₹80 · Pin (want credit_given · ₹80 · Pinky) |
| 2 | `kara` | 37 | 80.4% | type | add "kara" to the word lists in commands.js (most of its misses should be app_command) | इमरानचे नाव इमरान खान करा → not_understood (want app rename · Imran · "Imran Khan") |
| 3 | `nav` | 34 | 89.5% | type | add "nav" to the word lists in commands.js (most of its misses should be app_command) | इमरानचे नाव इमरान खान करा → not_understood (want app rename · Imran · "Imran Khan") |
| 4 | `find` | 34 | 100% | type | add "find" to the word lists in commands.js (most of its misses should be app_command) | Find Ramesh Patil → not_understood (want app search · in khata · "Ramesh Patil") |
| 5 | `name` | 31 | 93.9% | type | add "name" to the word lists in commands.js (most of its misses should be app_command) | Sort by name → not_understood (want app khata · sort name) |
| 6 | `merge` | 30 | 100% | type | add "merge" to the word lists in commands.js (most of its misses should be app_command) | Merge Sunita into Lakshmi → not_understood (want app merge · Sunita → Lakshmi) |
| 7 | `into` | 30 | 100% | type | add "into" to the word lists in commands.js (most of its misses should be app_command) | Merge Sunita into Lakshmi → not_understood (want app merge · Sunita → Lakshmi) |
| 8 | `ram` | 27 | 87.1% | person | names: is "ram" a postposition, honorific or Marathi ending the name finder misses (SUFFIX_POST / HONORIFIC / NOT_A_NAME)? | in Ram ko 500 udhaar diya → credit_given · ₹500 · Ram (want credit_given · ₹500 · Imran) |
| 9 | `rename` | 27 | 87.1% | type | add "rename" to the word lists in commands.js (most of its misses should be app_command) | Rename Ramesh Sharma to Ramesh Khan → not_understood (want app rename · Ramesh Sharma · "Ramesh Khan") |
| 10 | `mahinya` | 24 | 100% | type | add "mahinya" to the word lists in commands.js (most of its misses should be app_command) | मागच्या महिन्याचा रेकॉर्ड दाखवा → not_understood (want app month · last) |
| 11 | `rekord` | 24 | 100% | type | add "rekord" to the word lists in commands.js (most of its misses should be app_command) | मागच्या महिन्याचा रेकॉर्ड दाखवा → not_understood (want app month · last) |
| 12 | `search` | 23 | 100% | q | add "search" to the word lists in commands.js (most of its misses should be app_command) | Search for Pinky → app search · in entries · "for pinky" (want app search · in khata · "Pinky") |
| 13 | `khan` | 21 | 60% | type | add "khan" to the word lists in commands.js (most of its misses should be app_command) | इमरानचे नाव इमरान खान करा → not_understood (want app rename · Imran · "Imran Khan") |
| 14 | `lachmi` | 17 | 89.5% | person | names: is "lachmi" a postposition, honorific or Marathi ending the name finder misses (SUFFIX_POST / HONORIFIC / NOT_A_NAME)? | लछमी आंटी को 600 रुपए का सामान उधार दिया → credit_given · ₹600 · Lachhmi (want credit_given · ₹600 · Lakshmi) |
| 15 | `shodha` | 14 | 100% | type | add "shodha" to the word lists in commands.js (most of its misses should be app_command) | सुनीताला शोधा → not_understood (want app search · in khata · "Sunita") |
| 16 | `joron` | 11 | 100% | type | add "joron" to the word lists in commands.js (most of its misses should be app_command) | सुनीता भाभी को रमेश शर्मा में जोड़ों → not_understood (want app merge · Sunita → Ramesh Sharma) |
| 17 | `sari` | 10 | 100% | type | add "sari" to the word lists in commands.js (most of its misses should be app_command) | aaj ki saari entry dikhao → query spend · today · Shopping (want app entries · today · all) |

## Intent confusions (expected → what Bolo did)

| Expected → got | Sentences | Examples |
|---|---:|---|
| app_command → unclear | 470 | `मेन स्क्रीन पर जाओ`<br>`मागे जा`<br>`Go back` |
| app_command → query | 83 | `grahakon ki list dikhao`<br>`aaj ki saari entry dikhao`<br>`jinka hisaab saaf hai unko dikhao` |
| app_command → credit_given | 57 | `खाते उघडा`<br>`khata ughda`<br>`Arre khata kholo` |
| payment_received → expense | 13 | `Pin ki ne 350 ka payment kiya`<br>`Vijay Kumar pura hisaab kar diya 940`<br>`Shabnam pura hisaab kar diya pachanve` |
| app_command → payment_received | 13 | `इमरान भाई को लक्ष्मी जी में मिला दो`<br>`लक्ष्मी जी को इमरान में मिला दो`<br>`हां लक्ष्मी को गुप्ता जी में मिला दो` |
| app_command → expense | 10 | `Turn off auto save`<br>`Find the dal entry`<br>`Find the Maggi entry` |
| app_command → undo | 5 | `galti se hata diya, wapas lao`<br>`Delete everything`<br>`Haan toh sab mita do` |
| unclear → sale | 4 | `Pin ki 9300`<br>`Pin ki 640 rupaye`<br>`Pin ki didi tees rupaye` |
| app_command → purchase | 4 | `Show purchase entries`<br>`Show only purchase entries`<br>`ok Show only purchase entries` |
| unclear → query | 3 | `dukaan kitne baje khulegi`<br>`What is the weather today`<br>`What is the weather today.` |
| customer → query | 2 | `achha Pin ki ki details dikhao`<br>`Dekho Pin ki ki details dikhao` |
| app_command → sale | 2 | `dekho entry wapas lao`<br>`dekho entry wapas lao.` |
| cash_in → unclear | 1 | `Galle mein sow rakhe` |

## Sentence shapes that fail most (generated templates)

Template ids are `group.language.n`, numbered in the order they appear in dataset/generate.js.

| Template | Fails | Of | Fail rate | Example |
|---|---:|---:|---:|---|
| `app.marathi.11` | 33 | 37 | 89.2% | पिंकीचे नाव पिंकी जोशी करा → not_understood (want app rename · Pinky · "Pinky Joshi") |
| `app.english.18` | 29 | 31 | 93.5% | Change Imran's name to Imran More → not_understood (want app rename · Imran · "Imran More") |
| `app.hinglish.62` | 29 | 29 | 100% | Ramesh Patil ka khata Pinky didi mein mila do → ask amount · credit_given · Ramesh Patil (want app merge · Ramesh Patil → Pinky) |
| `app.english.20` | 29 | 29 | 100% | Merge Sunita into Gupta ji → not_understood (want app merge · Sunita → Gupta Ji) |
| `app.english.19` | 27 | 31 | 87.1% | Rename Ramesh Sharma to Ramesh Khan → not_understood (want app rename · Ramesh Sharma · "Ramesh Khan") |
| `app.hinglish.56` | 24 | 28 | 85.7% | Sunita didi ka naam badal ke Sunita Yadav kar do → not_understood (want app rename · Sunita · "Sunita Yadav") |
| `app.marathi.10` | 23 | 23 | 100% | ऑगस्ट महिन्याचा रेकॉर्ड दाखवा → not_understood (want app month · month 8) |
| `app.english.14` | 22 | 22 | 100% | Search for Imran → app search · in entries · "for imran" (want app search · in khata · "Imran") |
| `app.hindi.34` | 21 | 36 | 58.3% | लक्ष्मी दीदी को इमरान में जोड़ो → not_understood (want app merge · Lakshmi → Imran) |
| `app.english.13` | 20 | 20 | 100% | Find Ramesh Patil → not_understood (want app search · in khata · "Ramesh Patil") |
| `app.english.17` | 17 | 17 | 100% | Open the record for December → query report · today (want app month · month 12) |
| `app.english.15` | 14 | 14 | 100% | Find the flour entry → not_understood (want app search · in entries · "flour") |
| `app.hinglish.57` | 14 | 24 | 58.3% | Achha Gupta ji ka naam badlo → not_understood (want app rename · Gupta Ji · (no name)) |
| `app.marathi.9` | 13 | 13 | 100% | इमरानला शोधा → not_understood (want app search · in khata · "Imran") |
| `app.hindi.32` | 13 | 28 | 46.4% | अरे रमेश शर्मा का नाम बदलो → not_understood (want app rename · Ramesh Sharma · (no name)) |
| `app.hindi.35` | 13 | 40 | 32.5% | इमरान भाई को लक्ष्मी जी में मिला दो → ask amount · payment_received · Imran (want app merge · Imran → Lakshmi) |
| `app.hinglish.58` | 12 | 23 | 52.2% | Lakshmi aunty ka naam badalna hai → not_understood (want app rename · Lakshmi · (no name)) |
| `app.hinglish.61` | 12 | 27 | 44.4% | Gupta Ji ko Pinky didi mein jodo → not_understood (want app merge · Gupta Ji → Pinky) |
| `app.hindi.38` | 11 | 25 | 44% | अरे भाई गुप्ता जी वाली एंट्री कैश कर दो → not_understood (want app entry-fix · Gupta Ji · cash) |
| `app.hinglish.73` | 11 | 22 | 50% | Pichli entry Sunita ji ke naam likh do → ask amount · credit_given · Sunita (want app entry-fix · to Sunita) |
| `app.hinglish.42` | 10 | 21 | 47.6% | haan Sunita ka khata dhoondo → app search · in khata · "haan sunita" (want app search · in khata · "Sunita") |
| `app.hindi.24` | 10 | 21 | 47.6% | सुनीता भाभी का खाता ढूंढो → app search · in khata · "sunita bhabhi" (want app search · in khata · "Sunita") |
| `app.hindi.36` | 10 | 27 | 37% | पिंकी दीदी वाली एंट्री यूपीआई कर दो → not_understood (want app entry-fix · Pinky · upi) |
| `app.hinglish.72` | 10 | 22 | 45.5% | last entry Sunita ji ke naam karo → not_understood (want app entry-fix · to Sunita) |
| `app.hindi.40` | 10 | 25 | 40% | आखिरी एंट्री पिंकी दीदी के नाम करो → not_understood (want app entry-fix · to Pinky) |
| `app.hinglish.74` | 10 | 29 | 34.5% | achha Ramesh Sharma wali entry Imran ke naam karo → not_understood (want app entry-fix · Ramesh Sharma · to Imran) |
| `app.english.10` | 9 | 10 | 90% | Show only expense entries → not_understood (want app entries · all · expense) |
| `app.hinglish.41` | 9 | 17 | 52.9% | Sunita bhabhi ko dhoondo → app search · in entries · "sunita bhabhi" (want app search · in khata · "Sunita") |
| `app.hindi.23` | 9 | 23 | 39.1% | देखो इमरान को ढूंढो → app search · in entries · "dekho imran" (want app search · in khata · "Imran") |
| `app.hinglish.69` | 9 | 26 | 34.6% | Haan ji Ramesh Patil ki entry cash mein badlo → not_understood (want app entry-fix · Ramesh Patil · cash) |

## Amount failures by how the number was said

| Form | Amount wrong | Of | Example |
|---|---:|---:|---|
| words | 4 | 11910 | Sabzi saath aur doodh 630 → expense · ₹630 · Groceries (want expense · ₹690) |
| digits | 1 | 36577 | Ramesh Sharma ko 1500 sorry sow pachchis udhaar → credit_given · ₹25 · Ramesh Sharma (want credit_given · ₹125 · Ramesh Sharma) |
| commas | 1 | 2969 | Ramesh Sharma se 7,800 sorry sow pachas mile → payment_received · ₹50 · Ramesh Sharma (want payment_received · ₹150 · Ramesh Sharma) |

## Names: failures by kind of name

| Name kind | Person wrong | Of |
|---|---:|---:|
| known_honorific | 145 | 2216 |
| correction | 122 | 1601 |
| known | 118 | 8297 |
| known_fused | 61 | 1804 |
| known_two_word | 40 | 3837 |
| new | 1 | 5227 |

## Gold sentences Bolo gets wrong

- `in Ram ko 500 udhaar diya` → credit_given · ₹500 · Ram (want credit_given · ₹500 · Imran)
- `इन राम को 500 उधार दिया` → credit_given · ₹500 · Ram (want credit_given · ₹500 · Imran)
- `Pin ki ko 80 udhaar` → credit_given · ₹80 · Pin (want credit_given · ₹80 · Pinky)
- `grahakon ki list dikhao` → query person_balance · today · Grahakon (want app khata · all)
- `मेन स्क्रीन पर जाओ` → not_understood (want app screen · home)
- `खाते उघडा` → ask amount · credit_given · Ughda (want app khata · all)
- `मागे जा` → not_understood (want app back)
- `khata ughda` → ask amount · credit_given · Ughda (want app khata · all)
- `Go back` → not_understood (want app back)
- `Go to the home screen` → not_understood (want app screen · home)
- `aaj ki saari entry dikhao` → query spend · today · Shopping (want app entries · today · all)
- `jinka hisaab saaf hai unko dikhao` → query today · today (want app khata · clear)
- `कालच्या एंट्री दाखवा` → not_understood (want app entries · yesterday · all)
- `फक्त बाकी असलेले दाखवा` → not_understood (want app khata · due)
- `Show yesterday's entries` → not_understood (want app entries · yesterday · all)
- `Sort by name` → not_understood (want app khata · sort name)
- `सुनीताला शोधा` → not_understood (want app search · in khata · "Sunita")
- `Search for Pinky` → app search · in entries · "for pinky" (want app search · in khata · "Pinky")
- `September ka hisaab dikhao` → query person_balance · today · September (want app month · month 9)
- `मागच्या महिन्याचा रेकॉर्ड दाखवा` → not_understood (want app month · last)
- `Show last month's report` → query report · month (want app month · last)
- `Sunita ka naam badal ke Sunita Devi kar do` → app rename · Sunita · "Ke Sunita Devi" (want app rename · Sunita · "Sunita Devi")
- `Lakshmi ka naam theek karo` → app rename · Lakshmi · "Theek" (want app rename · Lakshmi · (no name)) · the name is wrong, the new one was not said
- `Pinky aur Sunita ko ek kar do` → not_understood (want app merge) · either name may stay; Bolo reads it back
- `इमरानचे नाव इमरान खान करा` → not_understood (want app rename · Imran · "Imran Khan")
- `Change Imran's name to Imran Khan` → not_understood (want app rename · Imran · "Imran Khan")
- `Merge Sunita into Lakshmi` → not_understood (want app merge · Sunita → Lakshmi)
- `last entry UPI nahi cash thi` → not_understood (want app entry-fix · cash)
- `galti se hata diya, wapas lao` → undo (want app restore)
- `शेवटची एंट्री यूपीआय करा` → not_understood (want app entry-fix · upi)
- `Make the last entry UPI` → not_understood (want app entry-fix · upi)
- `Bring back the deleted entry` → not_understood (want app restore)
- `Ganesh Medical kholo` → not_understood (want app shop-open · "Ganesh Medical") · a shop name without the word shop or store
- `Open my other shop` → not_understood (want app shops)
- `सेटिंग उघडा` → not_understood (want app settings)
- `Turn off auto save` → ask amount · expense (want app setting · auto off)
- `What can I say` → query today · today (want app help)
- `सगळं पुसून टाका` → not_understood (want app wipe)
- `Delete everything` → undo (want app wipe)
- `नाम से लगाव` → not_understood (want app khata · sort name) · [naam se lagao]
- `सिटिंग खोलो` → not_understood (want app settings) · [setting kholo]

## What the fallbacks would catch

Of the generated sentences Bolo gets wrong, 64.6% would be sent to the AI model when a key is set (against 3.9% of the ones it gets right), and 66.8% would be sent to cloud speech-to-text (against 4.3%). The benchmark scores the offline parser alone; it makes no network calls.

## Limits

- Typed transcripts, not audio: this measures understanding, not hearing.
- Generated labels are right by construction (template + values), but the sentences are only as varied as the templates.
- The gold set is small and written by one person.
