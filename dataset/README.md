# Bolo test set

Sentences written the way Chrome speech recognition returns them, each with the action Bolo should take and the kind of reply it should give. Used to measure Bolo and to find what to fix next.

| File | What it is |
|---|---|
| `generate.js` | Builds the generated set from templates (seeded, so every run gives the same file) |
| `gold-source.js` → `gold.jsonl` | About 400 sentences written and checked one by one |
| `bolo-dataset.jsonl` | The generated set, one case per line (about 26 MB). Not in git: run `npm run dataset` to make it |
| `sample-2000.jsonl` | 2,000 cases picked evenly across situation × language × clean/misheard |
| `real-voice.jsonl` | Real sentences from the app's Voice log (created on the first import) |
| `summary.json` | Counts by intent, language, situation, kind of mishearing, way of saying the amount |
| `results.json` | Last benchmark: scores, breakdowns, intent confusion, top failing patterns |
| `improve-report.md` | What to fix next, ranked by sentences it would unlock |
| `history.json` | Scores over time, with the parser commit |
| `known-issues.js` | Parser bugs found while building the set, each checked by hand |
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

`npm test` runs only the gold set (with a 90% floor), not the full benchmark.

To view: open `docs/dataset.html` in a browser. It reads `docs/dataset-data.js`, which `npm run bench` writes.

## One case

```json
{"id":"g000123","sentence":"Sunita didi ko dedh sau udhaar diya","book":"dukaan","lang":"hinglish","script":"latin",
 "group":"credit","intent":"credit_given","noise":null,"tpl":"credit.hinglish.0","amountForm":"fraction","nameKind":"known_honorific",
 "action":{"type":"save","intent":"credit_given","amount":150,"person":"Sunita"},
 "response":{"kind":"confirm","example":"Sunita, 150 udhaar. Sahi?"}}
```

- `action.type`: `save`, `cash_out`, `cash_in`, `opening`, `cash_count`, `answer_query`, `customer_op`, `fix_entry`, `undo`, `backup`, `remind`, `ask`, `not_understood`.
- Only the fields present in `action` are checked. `null` means "must be empty" (for example `person: null` on a sale). Mode, splits, category and period are checked only where the sentence says them. Category is checked only in Ghar mode, because Dukaan mode never shows it.
- `alsoOk`: other answers that also count as right. Used where the sentence is genuinely unclear (mostly misheard speech), where asking a question is fine.
- `response.kind`: `confirm` (read back, wait for "haan"), `ask`, `answer`, `done`, `not_understood`. Only the kind is compared, never the wording.
- `intent` is what the user meant. For "Ramesh ko 500 udhaar diya" it is `credit_given`, while the right action is to ask which Ramesh.

All cases run against the same khata: Ramesh Patil, Ramesh Sharma, Sunita, Imran, Pinky, Gupta Ji, Lakshmi. A real-voice case brings its own customer list.

## How the generated labels are made

Each template is a sentence with slots and a function that builds the answer from the values put in: `'{N} ko {A} udhaar diya'` with Sunita and 150 gives `save credit_given 150 Sunita`. The parser is never run to make a label. If two templates produce the same sentence with different answers, generation stops with an error.

The values vary: known and new names, honorifics, two-word names, Marathi endings (सुनीताला, इमरानने, पिंकीकडून); amounts as digits, Indian commas, Hindi number words, sau / hazaar / lakh, dedh / dhai / sawa / saade / paune, 2k, Marathi दीडशे, English words; filler words at the start (haan, arre, toh, bhaiya); items, units, suppliers, UPI and cash words.

About one in seven sentences also gets a misheard version, marked in `noise`: `saw_for_sau`, `name_split` ("in Ram" for Imran), `name_spelling`, `dropped_word`, `dropped_amount` (the right action becomes "ask the amount"), `punctuation`. `repeated_words` (Android resends words: "Sunita Sunita ko 300", the sentence twice, "SabziSabzi") and `glued_hundreds` ("charso", "चारसौ") come from real phone tests. The gold set adds `mixed_number` ("12 sau").

## What the numbers mean, and their limits

- **Action right**: the action type and every labelled field match. **Core**: only the type, intent, amount and person. **Reply kind**: confirm / ask / answer / done / not understood.
- The score is for the offline parser and the app's decision rules (`public/js/parser.js` + `public/js/decide.js`, a copy of `route()` / `needQuestion()` from `app.js`). No AI model or cloud speech is used. The report also says how many failing sentences the app *would* send to the AI or cloud fallback.
- These are typed transcripts, not audio. They measure understanding, not hearing.
- Generated labels are right by construction, but the set is only as varied as its templates, and templates repeat. Read the generated score as "how well Bolo handles these sentence shapes", not as accuracy on real shops.
- Some templates were written knowing the parser would miss them (Marathi phrasing, English word order). That is on purpose: they show where Bolo still needs work. The parser was not changed to raise any number here.
- The gold set is the number to quote. The real voice log, once it has a few hundred sentences, is the most honest number of all.
