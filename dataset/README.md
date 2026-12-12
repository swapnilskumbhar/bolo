# Bolo test set

Sentences written the way speech recognition returns them, each with the action Bolo should take and the kind of reply it should give: money entries, questions, and (since 12 Dec 2026) commands that run the app itself ("khata kholo"). Used to measure Bolo and to find what to fix next.

| File | What it is |
|---|---|
| `generate.js` | Builds the generated set from templates (seeded, so every run gives the same file) |
| `gold-source.js` → `gold.jsonl` | 576 sentences written and checked one by one: 421 about money, 155 in the `app` group |
| `bolo-dataset.jsonl` | The generated set, one case per line (about 69,000 cases: 67,127 about money, 1,704 app commands; 27 MB). Not in git: run `npm run dataset` to make it |
| `sample-2000.jsonl` | 2,000 cases picked evenly across situation × language × clean/misheard |
| `real-voice.jsonl` | Real sentences from the app's Voice log (created on the first import) |
| `summary.json` | Counts by intent, language, situation, kind of mishearing, way of saying the amount |
| `results.json` | Last benchmark: scores, breakdowns, intent confusion, top failing patterns |
| `improve-report.md` | What to fix next, ranked by sentences it would unlock |
| `history.json` | Scores over time, with the parser commit |
| `known-issues.js` | Parser and app-command bugs found while building the set, each checked by hand |
| `common.js` | Customer list, label builders, how actions are compared |

## Commands

```bash
npm run dataset    # regenerate bolo-dataset.jsonl, sample-2000.jsonl, gold.jsonl, summary.json
npm run bench      # score everything -> results.json and docs/dataset-data.js (about 10 s)
npm run bench -- --sample   # only the 2,000-case sample
npm run bench -- --fails    # also print the gold sentences Bolo gets wrong
npm run improve    # bench + improve-report.md + a new line in history.json
npm run improve -- bolo-voice-log-2026-12-10.json   # first add a Voice log from the app
```

`npm test` runs only the gold set, not the full benchmark: at least 98% of the money sentences and 90% of the app commands must be right.

To view: open `docs/dataset.html` in a browser. It reads `docs/dataset-data.js`, which `npm run bench` writes.

## One case

```json
{"id":"g000123","sentence":"Sunita didi ko dedh sau udhaar diya","book":"dukaan","lang":"hinglish","script":"latin",
 "group":"credit","intent":"credit_given","noise":null,"tpl":"credit.hinglish.0","amountForm":"fraction","nameKind":"known_honorific",
 "action":{"type":"save","intent":"credit_given","amount":150,"person":"Sunita"},
 "response":{"kind":"confirm","example":"Sunita, 150 udhaar. Sahi?"}}
```

- `action.type`: `save`, `cash_out`, `cash_in`, `opening`, `cash_count`, `answer_query`, `customer_op`, `fix_entry`, `undo`, `backup`, `remind`, `parchi`, `app_command`, `ask`, `not_understood`.
- Only the fields present in `action` are checked. `null` means "must be empty" (for example `person: null` on a sale). Mode, splits, category and period are checked only where the sentence says them. Category is checked only in Ghar mode, because Dukaan mode never shows it.
- `alsoOk`: other answers that also count as right. Used where the sentence is genuinely unclear (mostly misheard speech), where asking a question is fine.
- `response.kind`: `confirm` (read back, wait for "haan"), `ask`, `answer`, `done`, `refused` (only for wiping everything), `not_understood`. Only the kind is compared, never the wording.
- `intent` is what the user meant. For "Ramesh ko 500 udhaar diya" it is `credit_given`, while the right action is to ask which Ramesh.

All cases run against the same khata: Ramesh Patil, Ramesh Sharma, Sunita, Imran, Pinky, Gupta Ji, Lakshmi. A real-voice case brings its own customer list.

## App commands (group `app`)

Sentences that run the app instead of writing in the khata. They are read by `public/js/commands.js`, which the app asks before the money parser.

```json
{"id":"gold456","sentence":"sirf jama dikhao","book":"dukaan","lang":"hinglish","group":"app","intent":"app_command","tab":"entries",
 "action":{"type":"app_command","do":"entries","kind":"payment_received"},"response":{"kind":"done","example":"… entry mili."}}
```

`action.do` is the command, with the same names as in `commands.js`. As everywhere, only the fields in the label are checked.

| `do` | Fields | Reply kind |
|---|---|---|
| `khata` (customer list) | `show`: all / due / adv / clear; `sort`: name / old / due | `done` |
| `entries` | `period`, `kind` | `done` |
| `search` | `q`, `where`: khata / entries | `done` |
| `month` (record) | `month` (0 = January) or `step`: last / prev / next | `done` |
| `screen`, `book`, `setting` | `tab`; `book`; `key` (auto / short / handsfree) and `on` | `done` |
| `back`, `more`, `settings`, `pad`, `entry-open` | | `done` |
| `help` | | `answer` |
| `rename`, `merge`, `entry-fix` | `person`, `name`; `from`, `into`; `person` (null = the last entry) and `mode`, `intent` or `to` | `confirm` |
| `restore`, `shop-open`, `shop-add`, `shop-rename` | `name` for the shops | `confirm` |
| `rename`, `shop-add`, `shop-rename` with `name: null` | the new name was not said | `ask` |
| `shops` | | `ask` (which shop?) |
| `wipe` ("sab mita do") | | `refused`; never an undo |

- **Where the shopkeeper is.** `tab`: the screen (home if missing). `open`: the customer whose page is open, so "iska naam badlo" means that customer. `shops`: the list of shops (one shop if missing).
- **Names and search words** are compared by sound. A search for "Gupta" counts as right for Gupta Ji. A search for "Sunita didi" does not count for Sunita, because the app would not find her.
- **Near-misses.** 15 of the 155 gold cases are not app commands: "Sunita ka naam hata do" (remove the customer), "record dikhao" (a question), "Dukaan band" (end-of-day summary), "Imran ko parchi bhej do". They sit in the same group because they are easy to confuse. Two more ("Ramesh ka naam badlo") must ask which Ramesh, and one misheard sentence must not be guessed.
- **Misheard commands** (`noise: "misheard_command"`). These are what the app's on-device recognizer (Vosk small Hindi) wrote: "खून पर जाओ" for "home par jao". **They come from a synthetic Hindi voice speaking the commands, not from shopkeepers.** The one exception is "कल के अंतर देखा", heard on a real phone. Real voices in a real shop will be misheard in other ways, and more often.
- **Order.** The benchmark follows the app: `readCommand()` first, then `parse()` and `decide()`. `decideCommand()` in `scripts/benchmark.js` copies the rules of `runCommand()` in `app.js`; if one changes, change the other. It assumes there is an entry to fix or bring back. The app also tries the recognizer's other guesses when it understands nothing; the benchmark scores one sentence at a time and does not.
- Generated app commands are built after all the money sentences, so adding one never changes a money case. Filler words ("haan", "arre") are held to about one in six.

## How the generated labels are made

Each template is a sentence with slots and a function that builds the answer from the values put in: `'{N} ko {A} udhaar diya'` with Sunita and 150 gives `save credit_given 150 Sunita`. The parser is never run to make a label. If two templates produce the same sentence with different answers, generation stops with an error.

The values vary: known and new names, honorifics, two-word names, Marathi endings (सुनीताला, इमरानने, पिंकीकडून); amounts as digits, Indian commas, Hindi number words, sau / hazaar / lakh, dedh / dhai / sawa / saade / paune, 2k, Marathi दीडशे, English words; filler words at the start (haan, arre, toh, bhaiya); items, units, suppliers, UPI and cash words.

About one in seven sentences also gets a misheard version, marked in `noise`: `saw_for_sau`, `name_split` ("in Ram" for Imran), `name_spelling`, `dropped_word`, `dropped_amount` (the right action becomes "ask the amount"), `punctuation`. `repeated_words` (Android resends words: "Sunita Sunita ko 300", the sentence twice, "SabziSabzi") and `glued_hundreds` ("charso", "चारसौ") come from real phone tests. App commands get `misheard_command` or `punctuation`; about half of the Devanagari ones have such a version, because the recognizer writes Devanagari. The gold set adds `mixed_number` ("12 sau").

## What the numbers mean, and their limits

- **Action right**: the action type and every labelled field match. **Core**: only the type, intent, amount and person. **Reply kind**: confirm / ask / answer / done / not understood.
- The score is for the offline readers and the app's decision rules (`public/js/commands.js`, `public/js/parser.js` + `public/js/decide.js`, a copy of `route()` / `needQuestion()` from `app.js`). No AI model or cloud speech is used. The report also says how many failing sentences the app *would* send to the AI or cloud fallback.
- These are typed transcripts, not audio. They measure understanding, not hearing.
- Generated labels are right by construction, but the set is only as varied as its templates, and templates repeat. Read the generated score as "how well Bolo handles these sentence shapes", not as accuracy on real shops.
- Some templates were written knowing the parser would miss them (Marathi phrasing, English word order). That is on purpose: they show where Bolo still needs work. The parser was not changed to raise any number here.
- `results.json` also gives money sentences and app commands apart (`gold_money`, `gold_app`, `generated_money`, `generated_app`). From 12 Dec 2026 the total gold score includes the app commands, so it is lower than before; compare `gold_money` with older runs.
- The gold set is the number to quote, with money and app commands side by side. The real voice log, once it has a few hundred sentences, is the most honest number of all.
