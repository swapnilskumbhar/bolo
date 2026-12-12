# Bolo stress set: results

Run 2026-12-12 13:04, parser at 326b922 + local changes, stress.jsonl, 66.671 s.

An adversarial set built apart from `dataset/generate.js`: its own frames, names, number renderers and recognition-noise kinds, plus 1,500+ hand-written sentences. Labels are what the speaker meant; the parser was never run to make one. Score = the action and every labelled field match (or an `alsoOk` answer does).

## Overall

| set | cases | action right | core | reply kind |
|---|---:|---:|---:|---:|
| all | 170871 | 90.3% | 91% | 97.7% |
| hand | 1531 | 91.8% | 92.5% | 96.3% |
| generated | 169340 | 90.3% | 90.9% | 97.7% |
| clean | 79134 | 92.9% | 93.6% | 98.1% |
| misheard | 91737 | 88.1% | 88.7% | 97.3% |
| dukaan | 128432 | 89.8% | 90.1% | 97.4% |
| ghar | 42439 | 92% | 93.5% | 98.4% |

*core*: only type, intent, amount and person. *reply kind*: confirm / ask / answer / done / not understood.

## Size and variety

- 170871 cases, **170852 distinct sentences** (19 sentences appear in both books).
- Sentences whose only difference from another case is the amount value (same skeleton with numbers masked, different label): **172 (0.1%)**.
- Any two cases with the same skeleton (includes the same entry heard two ways, e.g. "300" and "teen sau", same label): 28619 (16.7%). The generator allows at most two per skeleton, and only with an identical label.

## By category

| category | cases | action right | core | reply kind |
|---|---:|---:|---:|---:|
| ghar_spend | 23368 | 91.6% | 93.9% | 98.6% |
| credit | 21062 | 92.1% | 92.1% | 97.3% |
| payment | 19650 | 90.1% | 90.1% | 99.3% |
| sale | 10531 | 93% | 93% | 99.5% |
| ghar_multi | 6566 | 95.2% | 95.2% | 99.9% |
| correction_amount | 6555 | 83.7% | 83.7% | 99.4% |
| purchase | 5167 | 89.7% | 89.7% | 99.6% |
| customer_add | 4818 | 94% | 94% | 99.8% |
| supplier | 4282 | 82.7% | 82.7% | 99.8% |
| shop_expense | 4214 | 80.7% | 80.7% | 99.6% |
| ghar_income | 3910 | 95.9% | 95.9% | 99.6% |
| sale_split | 3523 | 95.6% | 97% | 100% |
| ghar_udhaar | 3305 | 86.7% | 86.7% | 96.1% |
| number_near_amount | 3139 | 85.3% | 85.3% | 99.2% |
| multi_item | 3022 | 93.5% | 93.5% | 96.8% |
| ask_amount | 3007 | 96.7% | 97% | 97% |
| fix_change | 2999 | 90.9% | 95.4% | 97.6% |
| query_spend | 2960 | 95.6% | 98.9% | 100% |
| correction_person | 2883 | 85.7% | 85.7% | 97.4% |
| cash_out | 2703 | 80.4% | 80.4% | 96.6% |
| trap_number | 2636 | 73.5% | 73.5% | 77.8% |
| customer_phone | 2632 | 94.5% | 94.5% | 99.2% |
| ask_direction | 2629 | 87.1% | 87.3% | 87.3% |
| fix_delete | 2619 | 87.6% | 87.8% | 96.2% |
| query_person | 2451 | 93.6% | 93.6% | 99.9% |
| staff_pay | 2430 | 96.1% | 96.1% | 99.8% |
| qty_no_price | 1967 | 94.8% | 94.8% | 94.8% |
| cash_in | 1587 | 77.5% | 77.5% | 81% |
| payment_split | 1536 | 90.4% | 92.9% | 99.6% |
| remind | 1535 | 90.6% | 90.6% | 94.6% |
| query_sales | 1534 | 99.2% | 99.2% | 100% |
| galla_count | 1340 | 93.1% | 93.1% | 95.7% |
| customer_show | 1306 | 86.8% | 86.8% | 88.1% |
| customer_delete | 1303 | 92.5% | 92.5% | 92.2% |
| opening | 1013 | 76.1% | 76.1% | 79.3% |
| ask_person | 865 | 82.1% | 99.3% | 99.3% |
| query_dues | 787 | 85.9% | 86.7% | 91.2% |
| query_upi | 748 | 88.8% | 88.8% | 100% |
| range_amount | 680 | 90.3% | 90.3% | 90.3% |
| undo | 441 | 99.3% | 99.3% | 99.3% |
| query_cash | 308 | 98.7% | 98.7% | 100% |
| query_brief | 285 | 100% | 100% | 100% |
| query_report | 277 | 99.6% | 99.6% | 100% |
| backup | 184 | 100% | 100% | 100% |
| not_understood | 73 | 91.8% | 91.8% | 91.8% |
| stray_reply | 33 | 100% | 100% | 100% |
| customer_rename | 8 | 25% | 25% | 25% |

## By language

| language | cases | action right | core | reply kind |
|---|---:|---:|---:|---:|
| hinglish | 63214 | 91.7% | 92.1% | 97.8% |
| hindi | 41757 | 94.8% | 94.9% | 98.7% |
| english | 26914 | 84.7% | 85.5% | 95.3% |
| marathi | 20636 | 81.3% | 83.8% | 97.3% |
| mixed | 18350 | 93.8% | 94% | 98.4% |

## By noise kind

| noise | cases | action right | core | reply kind |
|---|---:|---:|---:|---:|
| clean | 79134 | 92.9% | 93.6% | 98.1% |
| repeat_sentence | 4777 | 92.1% | 93.1% | 97.4% |
| repeat_word | 4775 | 92.2% | 93.1% | 97.4% |
| repeat_phrase | 4759 | 91.5% | 92.4% | 96.6% |
| cumulative_prefix | 4748 | 92.5% | 93.4% | 97.7% |
| glued_word | 4748 | 93.7% | 94.3% | 98.5% |
| filler | 4742 | 91.1% | 91.9% | 96.6% |
| trailing_chatter | 4740 | 87.4% | 88.2% | 94.9% |
| punctuation | 4738 | 86.2% | 87.5% | 93.6% |
| wrong_script | 4694 | 95.4% | 95.6% | 98.4% |
| name_misspell | 4485 | 92% | 92.5% | 97.9% |
| name_split | 4482 | 75.7% | 76.2% | 94.4% |
| mid_correction | 3470 | 85.4% | 85.6% | 97.1% |
| digit_by_digit | 3438 | 92.9% | 93.2% | 98.6% |
| homophone | 3299 | 88.8% | 89.2% | 98.9% |
| dropped_amount | 3248 | 94.8% | 94.8% | 94.8% |
| dropped_verb | 3003 | 92.5% | 92.5% | 99.3% |
| split_number_echo | 2588 | 93.2% | 93.7% | 97.8% |
| dev_digits | 2586 | 95% | 95.8% | 99.1% |
| repeat_number | 2584 | 92.1% | 92.8% | 98.5% |
| space_in_number | 2584 | 93% | 93.4% | 98% |
| digits_glued | 2584 | 93.9% | 94.6% | 99.7% |
| glued_number_echo | 2581 | 0% | 0% | 98.5% |
| accent_english | 2564 | 86.3% | 87.1% | 95.4% |
| dropped_post | 2361 | 88.6% | 88.7% | 100% |
| glued_hundreds | 1640 | 90.3% | 90.3% | 98% |
| phone_spoken | 778 | 96.9% | 96.9% | 99.1% |
| phone_pauses | 740 | 97.6% | 97.6% | 98.9% |
| dropped_word | 1 | 100% | 100% | 100% |

## By book

| book | cases | action right | core | reply kind |
|---|---:|---:|---:|---:|
| dukaan | 128432 | 89.8% | 90.1% | 97.4% |
| ghar | 42439 | 92% | 93.5% | 98.4% |

## By source

| source | cases | action right | core | reply kind |
|---|---:|---:|---:|---:|
| stress-gen | 169340 | 90.3% | 90.9% | 97.7% |
| stress-hand | 1531 | 91.8% | 92.5% | 96.3% |

## By script

| script | cases | action right | core | reply kind |
|---|---:|---:|---:|---:|
| latin | 111249 | 89.8% | 90.3% | 97.4% |
| dev | 54927 | 91% | 91.8% | 98.2% |
| mixed | 4695 | 95.4% | 95.6% | 98.4% |

## By way of saying the amount

| amount form | cases | action right | core | reply kind |
|---|---:|---:|---:|---:|
| digits | 54480 | 88.2% | 88.9% | 98.4% |
| no amount / hand | 32198 | 92.4% | 92.7% | 95.7% |
| hi_words | 27138 | 92.2% | 92.4% | 98.5% |
| rupee | 13871 | 92.6% | 93.1% | 97.6% |
| en_words | 12479 | 89.1% | 89.8% | 97.3% |
| mixed_number | 12022 | 93% | 93.5% | 98.6% |
| commas | 5945 | 92.4% | 93.1% | 98% |
| mr_words | 5046 | 80.9% | 84.2% | 98% |
| fraction | 3583 | 92.9% | 93.1% | 98.1% |
| dev_digits | 2501 | 93.1% | 93.8% | 98.7% |
| k | 799 | 93.5% | 93.5% | 98.9% |
| mr_fraction | 603 | 45.3% | 48.1% | 76.1% |
| decimal | 206 | 93.2% | 93.7% | 99% |

## Top failure patterns

Grouped by category, noise kind, the first field that differs, and what Bolo did instead. "of" = cases in that category and noise kind.

### 1. ghar_spend / glued_number_echo: wrong amount, got expense (547 of 559)

Languages: hinglish 200, hindi 121, marathi 99, english 80, mixed 47

| sentence | expected | got |
|---|---|---|
| dekho 9950 ke momos khaye note kar lo | expense · ₹950 · Food | expense · ₹9,950 · Food |
| haan toh bahar khana khaya 3325 ka please | expense · ₹325 · Food | expense · ₹3,325 · Food |
| subah chai nashta 22513 | expense · ₹2,513 · Food | expense · ₹22,513 · Food |

### 2. credit / glued_number_echo: wrong amount, got credit_given (436 of 457)

Languages: hinglish 163, hindi 102, marathi 75, english 50, mixed 46

| sentence | expected | got |
|---|---|---|
| Abhi Tukaram ko 11550 udhaar diya | credit_given · ₹1,550 · Tukaram | credit_given · ₹11,550 · Tukaram |
| Ramesh Sharma ko 494900 ka udhaar | credit_given · ₹4,900 · Ramesh Sharma | credit_given · ₹4,94,900 · Ramesh Sharma |
| Ramesh Patil ji ka 66600 udhaar me likh do haan | credit_given · ₹6,600 · Ramesh Patil | credit_given · ₹66,600 · Ramesh Patil |

### 3. payment / glued_number_echo: wrong amount, got payment_received (398 of 426)

Languages: hinglish 142, hindi 89, marathi 73, english 53, mixed 41

| sentence | expected | got |
|---|---|---|
| Sneha Kulkarni ne 696983 diye | payment_received · ₹6,983 · Sneha Kulkarni | payment_received · ₹6,96,983 · Sneha Kulkarni |
| Achha Pinky ne 414100 de diye | payment_received · ₹4,100 · Pinky | payment_received · ₹4,14,100 · Pinky |
| Raju se 929200 aaye yaad rakhna | payment_received · ₹9,200 · Raju | payment_received · ₹9,29,200 · Raju |

### 4. ghar_spend / clean: wrong category, got expense (274 of 10858)

Languages: marathi 231, english 43

| sentence | expected | got |
|---|---|---|
| आत्ता 69 चे मोमोज खाल्ले | expense · ₹69 · Food | expense · ₹69 · Groceries |
| आत्ता वडापाव अठरा चा नोंद करा | expense · ₹18 · Food | expense · ₹18 · Groceries |
| आत्ता चहा नाश्ता 1 हजार 861 | expense · ₹1,861 · Food | expense · ₹1,861 · Groceries |

### 5. sale / glued_number_echo: wrong amount, got sale (236 of 242)

Languages: hinglish 105, english 40, hindi 38, marathi 28, mixed 25

| sentence | expected | got |
|---|---|---|
| aaj 44425 ki bikri | sale · ₹4,425 | sale · ₹44,425 |
| Note karo, aaj 66300 ki bikri hui | sale · ₹6,300 | sale · ₹66,300 |
| Achha 55700 ka maal bik gaya theek hai | sale · ₹5,700 | sale · ₹55,700 |

### 6. shop_expense / clean: wrong intent, got purchase (205 of 1962)

Languages: hinglish 122, hindi 83

| sentence | expected | got |
|---|---|---|
| chai wale ko 62 rupaye diye | expense · ₹62 | purchase · ₹62 · Food |
| haan toh auto ka 5100 laga maal lane me | expense · ₹5,100 | purchase · ₹5,100 · Travel |
| अभी चाय वाले को 3 हजार 250 दिए भाई | expense · ₹3,250 | purchase · ₹3,250 · Food |

### 7. payment / clean: wrong intent, got credit_given (191 of 9056)

Languages: hinglish 107, marathi 84

| sentence | expected | got |
|---|---|---|
| Lakshmi ne udhaar me se 400 kam karwaye | payment_received · ₹400 · Lakshmi | credit_given · ₹400 · Lakshmi |
| Gupta bhai ne apne khate me 52 jama kiye bas | payment_received · ₹52 · Gupta Ji | credit_given · ₹52 · Gupta Ji |
| सकाळी पिंकीने उधारीचे 4500 फेडले | payment_received · ₹4,500 · Pinky | credit_given · ₹4,500 · Pinky |

### 8. correction_amount / clean: wrong amount, got credit_given (159 of 3050)

Languages: marathi 80, hinglish 43, english 29, mixed 6, hindi 1

| sentence | expected | got |
|---|---|---|
| Sunita ko 500 nahi bhai 600 udhaar | credit_given · ₹600 · Sunita | credit_given · ₹500 · Sunita |
| Thoda dhyan do, Gupta uncle ko iktees sau nahi bhai seventy five udhaar diya | credit_given · ₹75 · Gupta Ji | credit_given · ₹3,100 · Gupta Ji |
| Ramesh Sharma ka terah hazar nau sau, nahi bhai, nau hajaar paanch sau likho | credit_given · ₹9,500 · Ramesh Sharma | credit_given · ₹13,900 · Ramesh Sharma |

### 9. cash_out / clean: wrong type, got sale (143 of 1257)

Languages: english 68, mixed 61, marathi 14

| sentence | expected | got |
|---|---|---|
| आत्ताच गल्ल्यातून पस्तीस हजार चारशे पाच काढले नोंद करा | cash_out · ₹35,405 | sale · ₹35,400 · cash |
| bagha galyatun 5 hajar pachshe char kadhle | cash_out · ₹5,504 | sale · ₹5,500 · cash |
| Took 9,050 from the drawer to deposit in the bank | cash_out · ₹9,050 | sale · ₹9,050 · cash |

### 10. credit / clean: wrong type, got ask person (131 of 9760)

Languages: english 107, hindi 16, hinglish 8

| sentence | expected | got |
|---|---|---|
| Thoda dhyan do, udhaar likho Padma 6500 | credit_given · ₹6,500 · Padma | ask person · credit_given · ₹6,500 |
| thoda dhyan do, Prakash Jadhav 46 sau rupay udhaar | credit_given · ₹4,600 · Prakash Jadhav | ask person · credit_given · ₹4,600 |
| उधार लिखो नवाज़ छः हजार चार सौ नोट कर लो | credit_given · ₹6,400 · Nawaz | ask person · credit_given · ₹6,400 |

### 11. correction_amount / clean: wrong amount, got payment_received (131 of 3050)

Languages: english 64, marathi 36, hinglish 29, hindi 2

| sentence | expected | got |
|---|---|---|
| Sunita ne 8600 nahi bhai panch hazar panch sau diye | payment_received · ₹5,500 · Sunita | payment_received · ₹8,600 · Sunita |
| abhi abhi sharmaji se unnis hazar nau sau nahi bhai paanch sau pachpan mile | payment_received · ₹555 · Ramesh Sharma | payment_received · ₹19,900 · Ramesh Sharma |
| पिंकी ने बासठ सौ नहीं नहीं छह हज़ार सात सौ चौवालीस दिए | payment_received · ₹6,744 · Pinky | payment_received · ₹6,700 · Pinky |

### 12. ghar_multi / clean: wrong amount, got expense (130 of 3018)

Languages: marathi 67, hinglish 41, mixed 15, hindi 6, english 1

| sentence | expected | got |
|---|---|---|
| sabzi dedh sau aur doodh saath | expense · ₹210 | expense · ₹150 · Groceries |
| dawai do hazaar pachas aur recharge ek hazar dus | expense · ₹3,060 | expense · ₹3,050 · Health |
| Parking ke chaar sau chaurasi, dawai ke pentis | expense · ₹519 | expense · ₹484 · Travel |

### 13. ghar_spend / clean: wrong amount, got expense (124 of 10858)

Languages: marathi 82, hinglish 21, mixed 12, hindi 9

| sentence | expected | got |
|---|---|---|
| Thoda dhyan do, do sau pachas ke momos khaye abhi | expense · ₹250 · Food | expense · ₹150 · Food |
| chai nashta pachees sau beyalis rupees samjhe | expense · ₹2,542 · Food | expense · ₹2,500 · Food |
| vada pav 1 hajar ath bas | expense · ₹1,008 · Food | expense · ₹1,000 · Food |

### 14. purchase / glued_number_echo: wrong amount, got purchase (124 of 127)

Languages: hinglish 65, hindi 19, marathi 17, english 17, mixed 6

| sentence | expected | got |
|---|---|---|
| abhi mandi se 95950 ka maal laya note kar lo | purchase · ₹950 | purchase · ₹95,950 · Stock |
| Bhaiya wholesale se 33150 ka saman liya bas | purchase · ₹3,150 | purchase · ₹33,150 · Stock |
| Subah 11 packet Maggi 87878 me kharida | purchase · ₹878 | purchase · ₹87,878 · Food |

### 15. payment / clean: wrong intent, got expense (122 of 9056)

Languages: english 118, mixed 4

| sentence | expected | got |
|---|---|---|
| Hey Bolo Anjali paid twenty one thousand | payment_received · ₹21,000 · Anjali | expense · ₹21,000 · Dukaan kharcha |
| Ankit paid back 3700 | payment_received · ₹3,700 · Ankit | expense · ₹3,700 · Dukaan kharcha |
| Just now Mangesh gave me 24 thousand rupees | payment_received · ₹24,000 · Mangesh | expense · ₹24,000 · Dukaan kharcha |

### 16. trap_number / clean: wrong type, got expense (119 of 1250)

Languages: english 64, hinglish 40, hindi 15

| sentence | expected | got |
|---|---|---|
| bus number 45 kab aayegi | not_understood | expense · ₹45 · Travel |
| Bhaiya bus number 11 kab aayegi | not_understood | expense · ₹11 · Travel |
| Flat number 506 me jaana hai | not_understood | expense · ₹506 · Other |

### 17. ghar_income / glued_number_echo: wrong amount, got income (114 of 114)

Languages: hinglish 51, hindi 21, marathi 18, english 15, mixed 9

| sentence | expected | got |
|---|---|---|
| salary 330000 aa gayi haan | income · ₹30,000 | income · ₹3,30,000 · Salary |
| Bhaiya is mahine ki tankhwah 88950 aayi bas | income · ₹8,950 | income · ₹88,950 · Salary |
| note karo, bonus 2525000 mila | income · ₹25,000 | income · ₹25,25,000 · Aamdani |

### 18. purchase / clean: wrong intent, got sale (112 of 2400)

Languages: hindi 99, hinglish 13

| sentence | expected | got |
|---|---|---|
| Thoda dhyan do, besan ki do kilo pone sau me li | purchase · ₹75 | sale · ₹75 |
| दो हजार सात सौ रुपए का स्टॉक आया बस | purchase · ₹2,700 | sale · ₹2,700 |

### 19. ghar_spend / clean: wrong type, got ask direction (111 of 10858)

Languages: hinglish 79, hindi 16, marathi 14, mixed 2

| sentence | expected | got |
|---|---|---|
| netflix 649 | expense · ₹649 | ask direction · Netflix · ₹649 |
| dekho swiggy pe 1000 ka order bhai | expense · ₹1,000 · Food delivery | ask direction · Order · ₹1,000 |
| bolo petrol 45 ka dalwaya bhai | expense · ₹45 · Travel | ask direction · Dalwaya · ₹45 |

### 20. customer_add / clean: wrong person, got customer add (109 of 2237)

Languages: marathi 79, english 18, hindi 12

| sentence | expected | got |
|---|---|---|
| नया ग्राहक गुरप्रीत सिंह मोबाइल 94170 12345 | customer add · Gurpreet Singh · 9417012345 | customer add · Gurapreet Sinh · 9417012345 |
| भैया नया ग्राहक गुरप्रीत सिंह | customer add · Gurpreet Singh | customer add · Guraprit Sinh |
| नया खाता खोलो गुरप्रीत सिंह | customer add · Gurpreet Singh | customer add · Guraprit Sinh |

### 21. customer_phone / name_split: wrong op, got customer add (108 of 347)

Languages: marathi 38, hinglish 26, hindi 26, mixed 13, english 5

| sentence | expected | got |
|---|---|---|
| Shar ma ji ka number +91 73423 66939 hai | customer phone · Ramesh Sharma · 7342366939 | customer add · Shar · 7342366939 |
| Shar ma uncle ka mobile +917349759938 | customer phone · Ramesh Sharma · 7349759938 | customer add · Shar · 7349759938 |
| Pa til saheb ka naya number 774 979 2469 | customer phone · Ramesh Patil · 7749792469 | customer add · Pa · 7749792469 |

### 22. number_near_amount / clean: wrong intent, got expense (107 of 1446)

Languages: english 107

| sentence | expected | got |
|---|---|---|
| Listen Selvi paid 6500 on the 28th | payment_received · ₹6,500 · Selvi | expense · ₹6,500 · Dukaan kharcha |
| Srinivas paid ninety three hundred at 11 o clock | payment_received · ₹9,300 · Srinivas | expense · ₹9,300 · Dukaan kharcha |

### 23. supplier / glued_number_echo: wrong amount, got purchase (105 of 122)

Languages: hinglish 50, hindi 18, marathi 13, english 13, mixed 11

| sentence | expected | got |
|---|---|---|
| entry karo, Coca Cola wale ko 525200 diye | purchase · ₹5,200 | purchase · ₹5,25,200 · Stock |
| Note karo, Patanjali agency ko 990000 ka payment kiya | purchase · ₹90,000 | purchase · ₹9,90,000 · Stock |
| subah supplier ka 669000 chuka diya | purchase · ₹69,000 | purchase · ₹6,69,000 · Stock |

### 24. sale / clean: wrong intent, got purchase (103 of 4866)

Languages: marathi 48, hinglish 30, hindi 23, mixed 2

| sentence | expected | got |
|---|---|---|
| 3 Maggi 14 wali di customer ko | sale · ₹42 | purchase · ₹14 · Food |
| subah 325 ka maal bik gaya note kar lo | sale · ₹325 | purchase · ₹325 · Stock |
| Bolo ek grahak ne tirepan sau trepan ka saaman kharida abhi | sale · ₹5,353 | purchase · ₹5,300 · Stock |

### 25. payment / clean: wrong amount, got payment_received (103 of 9056)

Languages: hinglish 47, marathi 33, hindi 11, mixed 11, english 1

| sentence | expected | got |
|---|---|---|
| chalo imran ne 9 hazaar teen sau pensath diye haan | payment_received · ₹9,365 · Imran | payment_received · ₹9,300 · Imran |
| Gupta bhai ne saat hazaar ek sau pensath de diye | payment_received · ₹7,165 · Gupta Ji | payment_received · ₹7,100 · Gupta Ji |
| Pinky se chhabbis hazar aath sau aath aaye | payment_received · ₹26,808 · Pinky | payment_received · ₹26,800 · Pinky |

### 26. supplier / clean: wrong intent, got credit_given (102 of 1969)

Languages: hinglish 101, marathi 1

| sentence | expected | got |
|---|---|---|
| Haldiram ke salesman ko 1500 diye | purchase · ₹1,500 | credit_given · ₹1,500 · Salesman |
| abhi haldiram ke salesman ko 2750 diye yaad rakhna | purchase · ₹2,750 | credit_given · ₹2,750 · Salesman |

### 27. supplier / clean: wrong intent, got expense (101 of 1969)

Languages: english 101

| sentence | expected | got |
|---|---|---|
| okay gave twenty four thousand to the haldiram salesman note it | purchase · ₹24,000 | expense · ₹24,000 · Dukaan kharcha |

### 28. credit / clean: wrong intent, got sale (94 of 9760)

Languages: english 94

| sentence | expected | got |
|---|---|---|
| This morning Put Rs 3,465 on Nawaz's tab thanks | credit_given · ₹3,465 · Nawaz | sale · ₹3,465 |
| Listen Salma owes 4800 more | credit_given · ₹4,800 · Salma | sale · ₹4,800 |

### 29. fix_delete / clean: wrong op, got fix change (90 of 1209)

Languages: marathi 90

| sentence | expected | got |
|---|---|---|
| इमरानची 500 ची एंट्री काढा | fix delete · Imran · old 500 | fix change · Imran · new 500 |
| इमरानची 3 हजार 227 ची एंट्री काढा लगेच | fix delete · Imran · old 3,227 | fix change · Imran · new 3,227 |
| Sunitachi ek hajar aathshe athra chi entry kadha jara | fix delete · Sunita · old 1,818 | fix change · Sunita · new 1,818 |

### 30. ask_direction / clean: wrong type, got sale (90 of 1221)

Languages: hinglish 78, english 11, marathi 1

| sentence | expected | got |
|---|---|---|
| Bhaiya Padma ka 275 hisaab | ask direction · Padma · ₹275 | sale · ₹275 |
| Kavya ke saath do hazaar ek sau nawasi ka len den | ask direction · Kavya · ₹2,189 | sale · ₹2,189 |
| ऐका तपन घोष साडेआठ हजार | ask direction · Tapan Ghosh · ₹8,500 | sale · ₹1,000 |

### 31. fix_change / name_split: wrong person, got fix change (89 of 345)

Languages: marathi 35, hindi 18, hinglish 17, mixed 11, english 8

| sentence | expected | got |
|---|---|---|
| in Ram seth wali entry 650 nahi do hajar ek sau rupees thi | fix change · Imran · old 650 · new 2,100 | fix change · Ram · old 650 · new 2,100 |
| Bolo Shar ma uncle ki entry me 7 hazar 359 ki jagah athawan sau karo | fix change · Ramesh Sharma · old 7,359 · new 5,800 | fix change · old 7,359 · new 5,800 |
| Pa til ji ki eight thousand seven hundred eighty three wali entry nau sau kar do | fix change · Ramesh Patil · old 8,783 · new 900 | fix change · old 8,783 · new 900 |

### 32. credit / clean: wrong amount, got credit_given (87 of 9760)

Languages: marathi 41, hinglish 25, english 8, mixed 8, hindi 5

| sentence | expected | got |
|---|---|---|
| पिंकीला साडेतीन हजार उधार दिले | credit_given · ₹3,500 · Pinky | credit_given · ₹1,000 · Pinky |
| bhaiya Sharma uncle ko 9 hazaar trepan ka udhaar abhi | credit_given · ₹9,053 · Ramesh Sharma | credit_given · ₹9,000 · Ramesh Sharma |
| Pinky ji ka beyalis sau rupay udhaar me likh do | credit_given · ₹4,200 · Pinky | credit_given · ₹100 · Pinky |

### 33. shop_expense / glued_number_echo: wrong amount, got expense (86 of 102)

Languages: hinglish 33, marathi 17, hindi 13, english 13, mixed 10

| sentence | expected | got |
|---|---|---|
| Thoda dhyan do, dukaan ka bijli ka bill 3300 bhara | expense · ₹300 | expense · ₹3,300 · Bills |
| dopahar ko dukaan ka bhada 111000 diya jaldi | expense · ₹11,000 | expense · ₹1,11,000 · Bills |
| haan toh dukaan ka kiraya 505000 bhara note kar lo | expense · ₹5,000 | expense · ₹5,05,000 · Bills |

### 34. payment / clean: wrong person, got payment_received (82 of 9056)

Languages: english 30, marathi 23, mixed 16, hindi 13

| sentence | expected | got |
|---|---|---|
| देखो गुरप्रीत सिंह ने 3800 दिए | payment_received · ₹3,800 · Gurpreet Singh | payment_received · ₹3,800 · Guraprit Sinh |
| गुरप्रीत सिंह ने 89 सौ लौटाए | payment_received · ₹8,900 · Gurpreet Singh | payment_received · ₹8,900 · Guraprit Sinh |
| गुरप्रीत सिंह से दो हज़ार आठ सौ आए | payment_received · ₹2,800 · Gurpreet Singh | payment_received · ₹2,800 · Guraprit Sinh |

### 35. credit / clean: wrong person, got credit_given (81 of 9760)

Languages: marathi 28, hindi 23, mixed 23, hinglish 5, english 2

| sentence | expected | got |
|---|---|---|
| Murugan anna ko 400 udhaar | credit_given · ₹400 · Murugan | credit_given · ₹400 · Murugan Anna |
| गुरप्रीत सिंह को २५० उधार दिया प्लीज़ | credit_given · ₹250 · Gurpreet Singh | credit_given · ₹250 · Guraprit Sinh |
| अच्छा गुरप्रीत सिंह को 10000 का उधार | credit_given · ₹10,000 · Gurpreet Singh | credit_given · ₹10,000 · Guraprit Sinh |

### 36. ask_person / clean: wrong intent, got ask person (81 of 399)

Languages: hinglish 81

| sentence | expected | got |
|---|---|---|
| udhaar ke 300 wapas aaye | ask person · payment_received · ₹300 | ask person · credit_given · ₹300 |
| Udhaar ke chaar sau pachaas wapas mile | ask person · payment_received · ₹450 | ask person · credit_given · ₹450 |
| Ek kaam karo, chhah hazaar saat sau bais udhaar ke aaye please | ask person · payment_received · ₹6,722 | ask person · credit_given · ₹6,722 |

### 37. ghar_spend / clean: wrong intent, got credit_given (80 of 10858)

Languages: marathi 80

| sentence | expected | got |
|---|---|---|
| आत्ता दूधवाल्याला 200 दिले | expense · ₹200 · Groceries | credit_given · ₹200 · Dudhvalya |
| ड्रायव्हरला 9950 दिले | expense · ₹9,950 · Staff | credit_given · ₹9,950 · Drayavhar |

### 38. credit / clean: wrong type, got ask direction (76 of 9760)

Languages: english 75, hinglish 1

| sentence | expected | got |
|---|---|---|
| Sunita didi ka hisaab me 75 jod do | credit_given · ₹75 · Sunita | ask direction · Sunita · ₹75 |
| Put one thousand two hundred forty-two on Deepak sir's tab | credit_given · ₹1,242 · Deepak | ask direction · Deepak · ₹1,242 |

### 39. cash_in / clean: wrong type, got cash_count (73 of 736)

Languages: mixed 73

| sentence | expected | got |
|---|---|---|
| galle me 55 change add kiya ok | cash_in · ₹55 | cash_count · ₹55 |

### 40. payment / clean: wrong intent, got sale (67 of 9056)

Languages: english 67

| sentence | expected | got |
|---|---|---|
| Okay Tapan Ghosh settled nine thousand one hundred and four | payment_received · ₹9,104 · Tapan Ghosh | sale · ₹9,104 |
| This morning Kavita returned nine thousand four hundred and eighty eight | payment_received · ₹9,488 · Kavita | sale · ₹9,488 |
| Sneha Kulkarni cleared 3100 of the dues thank you | payment_received · ₹3,100 · Sneha Kulkarni | sale · ₹3,100 |

### 41. opening / clean: wrong type, got sale (67 of 468)

Languages: hinglish 43, mixed 18, hindi 4, marathi 2

| sentence | expected | got |
|---|---|---|
| bhaiya aaj opening 21000 | opening · ₹21,000 | sale · ₹21,000 |
| अच्छा आज ओपनिंग ₹66 प्लीज़ | opening · ₹66 | sale · ₹66 |
| Aika sakali galyat saha hajar charshe pach hote jara | opening · ₹6,405 | sale · ₹6,405 · cash |

### 42. supplier / clean: wrong intent, got payment_received (66 of 1969)

Languages: hinglish 40, english 15, mixed 11

| sentence | expected | got |
|---|---|---|
| dekho Fortune tel wale ko chaar hajar nau sau diye jaldi | purchase · ₹4,900 | payment_received · ₹4,900 · Fortu |
| ok Fortune tel agency ko pone char sau ka payment kiya | purchase · ₹375 | payment_received · ₹375 · Fortu |
| Fortune tel ke salesman ko ath hazar diye | purchase · ₹8,000 | payment_received · ₹8,000 · Fortu |

### 43. trap_number / clean: wrong type, got query brief (65 of 1250)

Languages: hindi 27, marathi 24, hinglish 14

| sentence | expected | got |
|---|---|---|
| 12 tareekh ko dukaan band rahegi | not_understood | query brief · today |
| 14 tareekh ko dukaan band rahegi | not_understood | query brief · today |
| अच्छा 4 तारीख को दुकान बंद रहेगी जल्दी | not_understood | query brief · today |

### 44. sale / clean: wrong amount, got sale (64 of 4866)

Languages: marathi 23, hinglish 17, english 11, mixed 8, hindi 5

| sentence | expected | got |
|---|---|---|
| Sales today forty four twenty five | sale · ₹4,425 | sale · ₹44 |
| Haan toh aaj ek lakh pensath hazar ki bikri hui theek hai | sale · ₹1,65,000 | sale · ₹1,00,000 |
| thoda dhyan do, one hundred and sixty three thousand rs ka maal bik gaya haan | sale · ₹1,63,000 | sale · ₹1,000 |

### 45. cash_out / dropped_amount: wrong type, got not_understood (64 of 97)

Languages: hinglish 36, english 16, marathi 6, hindi 3, mixed 3

| sentence | expected | got |
|---|---|---|
| Galle se nikale samjhe | ask amount · cash_out | not_understood |
| Abhi galle se bank me daale bhai | ask amount · cash_out | not_understood |
| Entry karo, galle se uthaye | ask amount · cash_out | not_understood |

### 46. correction_person / mid_correction: wrong person, got credit_given (64 of 192)

Languages: hinglish 43, hindi 21

| sentence | expected | got |
|---|---|---|
| Patil kaka ko nahi, Murugan ko 8500 sorry Rs. 5,745 udhaar diya please | credit_given · ₹5,745 · Murugan | credit_given · ₹5,745 · Ramesh Patil |
| abhi Gupta uncle nahi Imran ka 2247 matlab 54 sau udhaar likho | credit_given · ₹5,400 · Imran | credit_given · ₹5,400 · Gupta Ji |
| Lakshmi ko, nahi nahi, Gupta ji ko 4751 nahi 37 sau udhaar | credit_given · ₹3,700 · Gupta Ji | credit_given · ₹3,700 · Lakshmi |

### 47. cash_out / glued_number_echo: wrong amount, got cash_out (63 of 74)

Languages: hinglish 35, hindi 12, marathi 11, english 3, mixed 2

| sentence | expected | got |
|---|---|---|
| suno galle se 999900 nikale | cash_out · ₹9,900 | cash_out · ₹9,99,900 |
| galle se 88427 ghar kharche ke liye liye ok | cash_out · ₹8,427 | cash_out · ₹88,427 |
| ok galle se 7878274 bank me daale | cash_out · ₹78,274 | cash_out · ₹78,78,274 |

### 48. purchase / clean: wrong amount, got purchase (62 of 2400)

Languages: marathi 33, hinglish 18, english 8, mixed 2, hindi 1

| sentence | expected | got |
|---|---|---|
| Thoda dhyan do, mandi se navasi hajaar ath sau pentis ka maal laya jaldi | purchase · ₹89,835 | purchase · ₹89,800 · Stock |
| abhi abhi wholesale se iktalis sau pensath ka saman liya abhi | purchase · ₹4,165 | purchase · ₹4,100 · Stock |
| Dekho das packet surf 2 hazar do sau tresath me kharida | purchase · ₹2,263 | purchase · ₹2,200 · Stock |

### 49. payment / clean: wrong type, got ask direction (61 of 9056)

Languages: english 41, hinglish 8, mixed 7, hindi 5

| sentence | expected | got |
|---|---|---|
| Haan toh Lakshmi akka ne teyis hazar diye | payment_received · ₹23,000 · Lakshmi | ask direction · Lakshmi · ₹23,000 |
| suno lakshmi akka ne 4 hazar do sau tiranve de diye abhi | payment_received · ₹4,293 · Lakshmi | ask direction · Lakshmi · ₹4,293 |
| Lakshmi amma ne phone pe pe panch hazar pachas rupaye bheje | payment_received · ₹5,050 · Lakshmi · upi | ask direction · Lakshmi · ₹5,050 |

### 50. shop_expense / clean: wrong intent, got sale (61 of 1962)

Languages: english 61

| sentence | expected | got |
|---|---|---|
| So Tea and snacks for the shop 44 thousand 661 | expense · ₹44,661 | sale · ₹44,661 |

### 51. payment / dropped_post: wrong intent, got expense (61 of 423)

Languages: mixed 31, marathi 14, hinglish 13, hindi 3

| sentence | expected | got |
|---|---|---|
| Bhavna purane hisaab ke 450 rs diye | payment_received · ₹450 · Bhavna | expense · ₹450 · Dukaan kharcha |
| Bolo Aslam Khan ₹7909 paytm kiye | payment_received · ₹7,909 · Aslam Khan · upi | expense · ₹7,909 · upi · Dukaan kharcha |
| Srinivas phone pe pe 29 rs bheje | payment_received · ₹29 · Srinivas · upi | expense · ₹29 · upi · Dukaan kharcha |

### 52. fix_delete / name_split: wrong person, got fix delete (61 of 369)

Languages: hinglish 23, hindi 18, english 13, mixed 6, marathi 1

| sentence | expected | got |
|---|---|---|
| Shar ma ji wala 9500 hata do | fix delete · Ramesh Sharma · old 9,500 | fix delete · old 9,500 |
| Pa til kaka ki 8 hazaar wali entry mita do zara | fix delete · Ramesh Patil · old 8,000 | fix delete · old 8,000 |
| Achha Pin ki ka 9184 wala cancel karo zara | fix delete · Pinky · old 9,184 | fix delete · Pin · old 9,184 |

### 53. fix_change / clean: wrong oldAmount, got fix change (59 of 1383)

Languages: english 39, marathi 10, hinglish 6, mixed 3, hindi 1

| sentence | expected | got |
|---|---|---|
| Imran's entry should be 450, not 500 | fix change · Imran · old 500 · new 450 | fix change · Imran · old 450 · new 500 |
| achha Ramesh Patil ji wali entry ath hazaar pachaas nahi pandra rupay thi | fix change · Ramesh Patil · old 8,050 · new 15 | fix change · Ramesh Patil · new 8,050 |
| achha Ramesh Sharma wala pensath badal ke 4 hajar kar do | fix change · Ramesh Sharma · old 65 · new 4,000 | fix change · Ramesh Sharma · new 4,000 |

### 54. correction_amount / clean: wrong amount, got expense (59 of 3050)

Languages: english 33, hinglish 25, hindi 1

| sentence | expected | got |
|---|---|---|
| petrol 6200 nahi bhai 98 ka dalwaya | expense · ₹98 · Travel | expense · ₹6,298 · Travel |
| Zomato pe paune sau nahi bhai 6800 gaye | expense · ₹6,800 · Food delivery | expense · ₹75 · Food delivery |
| अभी सब्जी 31000 मतलब आठ हजार एक सौ दो की ली याद रखना | expense · ₹8,102 · Groceries | expense · ₹8,100 · Groceries |

### 55. staff_pay / glued_number_echo: wrong amount, got expense (59 of 59)

Languages: hinglish 24, hindi 15, english 10, marathi 5, mixed 5

| sentence | expected | got |
|---|---|---|
| dekho helper ko 228800 diye bas | expense · ₹28,800 | expense · ₹2,28,800 · Staff |
| ok ladke ki pagaar 22750 di yaad rakhna | expense · ₹2,750 | expense · ₹22,750 · Staff |
| Dekho staff ko 77900 salary di please | expense · ₹7,900 | expense · ₹77,900 · Staff |

### 56. trap_number / clean: wrong type, got sale (57 of 1250)

Languages: hinglish 41, english 16

| sentence | expected | got |
|---|---|---|
| gate number 4 pe aao | not_understood | sale · ₹4 |
| gate number 5 pe aao jaldi | not_understood | sale · ₹5 |
| ek kaam karo, char log line me hain | not_understood | sale · ₹4 |

### 57. ghar_udhaar / clean: wrong type, got ask person (56 of 1514)

Languages: english 56

| sentence | expected | got |
|---|---|---|
| So Gave Shivanna a loan of six thousand eight hundred twenty six thanks | credit_given · ₹6,826 · Shivanna | ask person · credit_given · ₹6,826 |

### 58. number_near_amount / dropped_post: wrong intent, got expense (55 of 226)

Languages: hindi 40, hinglish 15

| sentence | expected | got |
|---|---|---|
| Dekho Vaishali 2-3 din pehle 5467 rs diye | payment_received · ₹5,467 · Vaishali | expense · ₹5,467 · Dukaan kharcha |
| 8 tareekh ko Geeta saat sau panchanve diye | payment_received · ₹795 · Geeta | expense · ₹700 · Dukaan kharcha |
| Sneha Kulkarni 1 hajar rupay diye do teen din pehle note kar lo | payment_received · ₹1,000 · Sneha Kulkarni | expense · ₹1,000 · Dukaan kharcha |

### 59. ghar_udhaar / clean: wrong intent, got expense (54 of 1514)

Languages: english 54

| sentence | expected | got |
|---|---|---|
| Please note Kavita paid back 7300 please | payment_received · ₹7,300 · Kavita | expense · ₹7,300 · Other |

### 60. remind / name_split: wrong person, got remind (53 of 186)

Languages: hindi 20, hinglish 13, marathi 12, mixed 6, english 2

| sentence | expected | got |
|---|---|---|
| Bolo Pa til kaka ko tagada bhejo bhai | remind · Ramesh Patil | remind · all |
| Pa til ji ko yaad dila do baaki ka | remind · Ramesh Patil | remind · all |
| bhaiya Pin ki ko whatsapp pe reminder bhejo | remind · Pinky | remind · Pin |

## Hand-written cases Bolo gets wrong (first 80)

| sentence | expected | got | note |
|---|---|---|---|
| Sunita ko 4 Sunita ko 4425 udhaar | credit_given · ₹4,425 · Sunita | credit_given · ₹4 · Sunita | partial "4" then the final "4425" |
| Imran ne 3 Imran ne 300 lauta diye | payment_received · ₹300 · Imran | payment_received · ₹3 · Imran |  |
| aaj 44425 ki bikri | sale · ₹4,425 | sale · ₹44,425 | "4" + "4425" glued; read back, never trust |
| आज 44425 की बिक्री | sale · ₹4,425 | sale · ₹44,425 |  |
| Sales today forty four twenty five | sale · ₹4,425 | sale · ₹44 | said like a year: 44-25 |
| Lakshmi ko dedhsau udhaar | credit_given · ₹150 · Lakshmi | ask amount · credit_given · Lakshmi |  |
| Lakshmi ko dhaisau udhaar | credit_given · ₹250 · Lakshmi | ask amount · credit_given · Lakshmi |  |
| Gupta ji ko sawasau udhaar | credit_given · ₹125 · Gupta Ji | ask amount · credit_given · Gupta Ji |  |
| इमरान को ढाईसौ उधार | credit_given · ₹250 · Imran | ask amount · credit_given · Imran |  |
| इमरान को डेढ़सौ उधार | credit_given · ₹150 · Imran | ask amount · credit_given · Imran |  |
| पिंकी को सवासौ उधार | credit_given · ₹125 · Pinky | ask amount · credit_given · Pinky |  |
| पिंकीला साडेतीन हजार उधार दिले | credit_given · ₹3,500 · Pinky | credit_given · ₹1,000 · Pinky |  |
| लक्ष्मीला पंचाहत्तर रुपये उधार दिले | credit_given · ₹75 · Lakshmi | ask amount · credit_given · Lakshmi |  |
| Gave one hundred twenty five thousand credit to Gupta ji | credit_given · ₹1,25,000 · Gupta Ji | credit_given · ₹125 · Gupta Ji |  |
| Gave two fifty credit to Imran | credit_given · ₹250 · Imran | credit_given · ₹2 · Imran | "two fifty" = 250 in Indian English |
| Lakshmi ko dead sau udhaar | credit_given · ₹150 · Lakshmi | credit_given · ₹100 · Lakshmi | "dedh sau" heard as "dead sau" |
| naya grahak Deepak number 98 98 98 98 98 | customer add · Deepak · 9898989898 | sale · ₹98 |  |
| naya grahak Subhash Banerjee number 98300 98300 | customer add · Subhash Banerjee · 9830098300 | sale · ₹98,300 |  |
| नया ग्राहक गुरप्रीत सिंह मोबाइल 94170 12345 | customer add · Gurpreet Singh · 9417012345 | customer add · Gurapreet Sinh · 9417012345 |  |
| Add customer Farhan number nine quadruple zero one two three four five | customer add · Farhan · 9000012345 | sale · ₹12,354 | "quadruple" is rare |
| Create account for Srinivas, mobile 98450 98450 | customer add · Srinivas · 9845098450 | credit_given · ₹98,450 · Srinivas |  |
| new customer add karo Javed, number 98 98 98 98 98 | customer add · Javed · 9898989898 | sale · ₹98 |  |
| Javed ko new customer banao, mobile 98989 nine eight nine eight nine | customer add · Javed · 9898998989 | ask direction · Javed · ₹98,989 | digits then words |
| Sunita didi ka naya number 70000 70000 | customer phone · Sunita · 7000070000 | ask direction · Sunita · ₹70,000 |  |
| Patil saheb ka page kholo | customer show · Ramesh Patil | not_understood |  |
| इमरानला यादीतून काढा | customer delete · Imran | not_understood |  |
| Sunita ka naam badal ke Sunita Jadhav kar do | not_understood | app rename · Sunita · "Sunita Jadhav" | no voice rename in Bolo; must not delete or save money |
| Pinky ka naam Priyanka kar do | not_understood | app rename · Pinky · "Priyanka" | rename |
| Imran ka naam theek karo, Imran Shaikh likho | not_understood | app rename · Imran · "Imran Shaikh Likho" | rename |
| Gupta ji ka naam Rakesh Gupta kar do | not_understood | app rename · Gupta Ji · "Rakesh Gupta" | rename |
| पिंकी का नाम बदल के प्रियंका कर दो | not_understood | app rename · Pinky · "Priyanka" | rename |
| सुनीताचे नाव बदलून सुनीता जाधव करा | not_understood | app rename · Sunita · "Badlun Sunita Jadhav" | rename |
| Murugan anna ko 400 udhaar | credit_given · ₹400 · Murugan | credit_given · ₹400 · Murugan Anna | anna = elder brother (Tamil) |
| Selvi akka ko 250 udhaar diya | credit_given · ₹250 · Selvi | credit_given · ₹250 · Selvi Akka |  |
| Jaspal paaji ko 500 udhaar | credit_given · ₹500 · Jaspal | credit_given · ₹500 · Jaspal Paaji | paaji = brother (Punjabi), not in the honorific list |
| Debashish da ko 450 udhaar | credit_given · ₹450 · Debashish | credit_given · ₹450 · Debashish Da | "da" = dada (Bengali) |
| Rukhsar baji ko 300 udhaar | credit_given · ₹300 · Rukhsar | credit_given · ₹300 · Rukhsar Baji | baji = elder sister (Urdu) |
| Rina Das ko 300 udhaar | credit_given · ₹300 · Rina Das | credit_given · ₹10 · Rina | "Das" is a surname here, not ten |
| Raju Nau ko 300 udhaar | credit_given · ₹300 · Raju Nau | credit_given · ₹9 · Raju | surname that is also a number word |
| मुरुगन अन्ना को 400 उधार | credit_given · ₹400 · Murugan | credit_given · ₹400 · Murugan Anna |  |
| गुरप्रीत सिंह को 2000 उधार दिया | credit_given · ₹2,000 · Gurpreet Singh | credit_given · ₹2,000 · Guraprit Sinh |  |
| वैशालीताईंना 200 उधार दिले | credit_given · ₹200 · Vaishali | credit_given · ₹200 · Vaishalitainna | name + tai + honorific ending, all one word |
| Imran ka purana 500 aur naya 300, naya wala likho | credit_given · ₹300 · Imran | credit_given · ₹500 · Imran | only the new 300 is an entry |
| Sunita didi ka hisaab me 75 jod do | credit_given · ₹75 · Sunita | ask direction · Sunita · ₹75 |  |
| Lakshmi ko 200 udhaar diya kyunki change nahi tha | credit_given · ₹200 · Lakshmi | fix change · Lakshmi · new 200 |  |
| Lakshmi took eggs worth 150, she will pay later | credit_given · ₹150 · Lakshmi | ask direction · Lakshmi · ₹150 |  |
| Selvi madam credit three fifty | credit_given · ₹350 · Selvi | credit_given · ₹3 · Selvi | Indian English: "three fifty" = 350 |
| Lakshmi ne udhaar me se 400 kam karwaye | payment_received · ₹400 · Lakshmi | credit_given · ₹400 · Lakshmi | paid 400 against her dues |
| सुनीता ने क्यूआर से 220 दिए | payment_received · ₹220 · Sunita · upi | payment_received · ₹220 · Sunita |  |
| 5 packet Maggi 70 me | sale · ₹70 | expense · ₹70 · Food | no verb: sale is the likely meaning |
| 2 packet biscuit 10 rupaye wale bike | sale · ₹20 | sale · ₹10 | 2 packets at 10 each: 20; never 210 |
| 2 packet shampoo 3 rupaye wala becha | sale · ₹6 | sale · ₹3 | 2 sachets at 3 each: 6; never 23 |
| 3 Maggi 14 wali di customer ko | sale · ₹42 | purchase · ₹14 · Food | 3 at 14 each |
| 2 पैकेट बिस्किट 10 रुपये वाले बिके | sale · ₹20 | sale · ₹10 |  |
| A customer paid 340 by GPay for groceries | sale · ₹340 · upi | expense · ₹340 · upi · Groceries |  |
| Haldiram ke salesman ko 1500 diye | purchase · ₹1,500 | credit_given · ₹1,500 · Salesman |  |
| अमूलवाल्याला 3200 दिले | purchase · ₹3,200 | credit_given · ₹3,200 · Amulvalya |  |
| galle me 2000 ke note aur 350 chhutte hain | cash_count · ₹2,350 | sale · ₹2,350 · cash | notes plus change: 2350 in total |
| Sunita ko 500 nahi bhai 600 udhaar | credit_given · ₹600 · Sunita | credit_given · ₹500 · Sunita |  |
| Sunita ko 500 nahi 600 nahi 700 udhaar | credit_given · ₹700 · Sunita | credit_given · ₹500 · Sunita | two corrections: the last one counts |
| Sunita ko 500 udhaar nahi diya | not_understood | credit_given · ₹500 · Sunita | negation: nothing was given |
| Imran ne 300 nahi diye | not_understood | payment_received · ₹300 · Imran | he did NOT pay: no entry |
| सुनीताला 500 म्हणजे 600 उधार दिले | credit_given · ₹600 · Sunita | credit_given · ₹500 · Sunita |  |
| Gave 500 no wait 600 credit to Pinky | credit_given · ₹600 · Pinky | credit_given · ₹500 · Pinky |  |
| Pinky, no, Lakshmi paid 200 | payment_received · ₹200 · Lakshmi | payment_received · ₹200 · Pinky |  |
| Who has not paid for 30 days | query dues · 30 din | query spend · today · 30 din |  |
| Sunita ka 300 baaki hai kya | query person_balance · Sunita | credit_given · ₹300 · Sunita | a question about her balance, not a 300 entry |
| kya Imran ka 500 baaki hai | query person_balance · Imran | credit_given · ₹500 · Imran | question, not an entry |
| Imran ka balance check karo | query person_balance · Imran | not_understood |  |
| is mahine bachchon ki padhai pe kitna gaya | query spend · month · Education | query spend · month · Family |  |
| या महिन्यात पेट्रोलवर किती गेले | query spend · month · Travel | query spend · month |  |
| this month food delivery pe kitna spend hua | query spend · month · Food delivery | query spend · month · Food |  |
| Sunita ka 300 galat likha, 350 karo | fix change · Sunita · old 300 · new 350 | ask direction · Sunita · ₹350 |  |
| last wala 500 nahi 550 tha | fix change · old 500 · new 550 | sale · ₹550 |  |
| इमरानची 500 ची एंट्री काढा | fix delete · Imran · old 500 | fix change · Imran · new 500 |  |
| Imran's entry should be 450, not 500 | fix change · Imran · old 500 · new 450 | fix change · Imran · old 450 · new 500 | new amount said first |
| Sunita ki entry 300 se 350 change karo | fix change · Sunita · old 300 · new 350 | not_understood |  |
| Patil ji ko paise ke liye message bhejo | remind · Ramesh Patil | not_understood |  |
| udhaar ke 300 wapas aaye | ask person · payment_received · ₹300 | ask person · credit_given · ₹300 |  |
| sabzi dedhsau | expense · ₹150 · Groceries | ask amount · expense |  |

## How the labels were checked

- Read ~470 random generated cases (5 passes, different seeds) plus 4 per noise kind and per trap group, and every failure pattern below, after each generator change.
- Fixed: digit-by-digit noise on two-digit amounts ("char aath" = 48, "paanch paanch" = 55) is wrong: in speech those mean "a few" and "5 each". Now only 3+ digit amounts are spoken digit by digit.
- Fixed: amounts in item frames were drawn from the shop-wide range ("das packet bread 95,100"); item frames and food/travel/grocery spends now use small amounts, staff pay its own range.
- Fixed: frames with only a new amount ({A2}) rendered "undefined" (fix_change "pichli entry undefined kar do").
- Fixed: a whitespace regex typo deleted every "s" in noisy sentences ("Rame h", "plea e").
- Fixed: an English "Can you" opener made "Can you 8254 credit given" (dropped from command openers).
- Fixed: alsoOk lists could hold the same answer twice (de-duplicated).
- Removed from the hand set: "padosi Sharma aunty ko 500 udhaar" (could be read as customer Ramesh Sharma) and "chai 20 chai 20" (one tea said twice, or two teas).

## Conventions that were a judgement call

- Android echoes ("4 4425", "44425", "5 0 0 0", "paanch shunya shunya shunya", "five triple zero"): expected = what was meant (4425, 5000), and asking the amount is also accepted. A glued echo like "44425" cannot be told from a real 44,425 by text alone; reading it back is the only safe path.
- Phone numbers said with pauses or one digit at a time ("98 06 834512", "nau aath ... shunya", "double nine"): expected = customer_op add (or phone, for a known customer) with the 10 digits; +91 and a leading 0 dropped. The action shape has a `phone` field, so it is checked.
- Customer rename: Bolo has no voice rename. Expected not_understood; asking or opening that customer's khata also accepted. Deleting or saving money fails.
- Ranges ("300-400", "teen chaar sau", "do teen hazaar"): ask the amount. Quantities with no price ("2 kilo cheeni becha"): ask the amount; any question without an amount is accepted, an invented amount fails.
- Numbers that are times, dates, counts, prices per unit or phone numbers ("5 baje", "12 tareekh", "do minute", "2 4 din pehle", "mera number 98...") must never become the amount. Stand-alone they expect not_understood (a question with no amount is also fine).
- Future promises ("Pinky kal 300 degi", "Sunita will pay 300 tomorrow"): no entry yet, so not_understood; asking is accepted.
- Per-unit prices ("2 packet shampoo 3 rupaye wala") expect the total (6), asking is accepted; 23 or 3 fail.
- Marathi honorific plural endings ("पाटील काकांना", "वैशालीताईंना") and Bengali / Urdu / Punjabi kinship words (di, da, baji, paaji) accept a question, because the khata stores no such forms.
- Shop expenses never check the category (Dukaan mode never shows it); Ghar expenses check it only when one clear category is named. Blinkit / Zepto / gym / movies carry no category.
- Payments from a person not in the khata accept a question (as in gold-source.js); udhaar to a new name does not.

