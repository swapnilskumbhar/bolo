# Bolo · bol ke hisaab

**A voice-first money book for small shops and households in India.**
Say *"Ramesh ko 460 udhaar diya"* or *"Sunita ne 200 Paytm kiye"*. Bolo reads the entry back ("…Sahi hai?"), and you say *haan* to save it.

Theme: **Livelihoods and small business**.

**Demo video:** https://youtu.be/snQg3j3Lyqk

**Live demo:** https://swapnilskumbhar.github.io/bolo/ (open in Chrome; works on a phone too). The live site runs Bolo's offline parser; the optional AI route needs the Docker/Node server below. Every push to `main` runs the tests and redeploys through GitHub Actions ([workflow](.github/workflows/deploy.yml)).

---

## Run it (one command, no keys needed)

```bash
git clone https://github.com/swapnilskumbhar/bolo.git
cd bolo
docker compose up --build
```

Open **http://localhost:3000** in **Chrome** (desktop or Android).

- No `.env` file or API key is needed. The main screen and every feature work offline with Bolo's own rule-based parser.
- Browsers only allow the microphone on `localhost` or `https`. If you open the app on another device by its IP address, use the text box or the 🔢 button screen instead.
- If you have no mic, tap the example chips or type the same sentences. They go through the same parser.

### Optional AI parser
Copy `.env.example` to `.env` and set **either** `ANTHROPIC_API_KEY` **or** `OPENAI_API_KEY`. Sentences the offline parser is unsure about (below 0.7 confidence for typed text, 0.85 for speech) are then sent to the AI model with a strict JSON schema: Claude Haiku 5.5 or an OpenAI model (default `gpt-4o-mini`).

- With a key set, the status pill says **"✨ AI on · Claude"** or **"✨ AI on · OpenAI"**.
- Without a key, the pill says **"AI key not set · offline parser"** and everything runs on the offline parser.

| Variable | Needed? | Default | What it does |
|---|---|---|---|
| `ANTHROPIC_API_KEY` | No | empty | Uses Claude for unclear sentences |
| `BOLO_MODEL` | No | `claude-haiku-5-5` | Claude model |
| `OPENAI_API_KEY` | No | empty | Uses OpenAI for unclear sentences |
| `OPENAI_MODEL` | No | `gpt-4o-mini` | OpenAI model (must support structured outputs) |
| `AI_PROVIDER` | No | empty (prefers Anthropic) | Set `anthropic` or `openai` if both keys are present |
| `PORT` | No | `3000` | Port inside the container |

---

## Try these (Dukaan mode)

| Say | What happens |
|---|---|
| Ramesh ko 460 udhaar diya | Two customers are named Ramesh, so Bolo asks: "Kaunse Ramesh? Patil ya Sharma?" |
| Sunita ne 200 Paytm kiye | Payment received by UPI. "Ab 50 baaki rahega." |
| Imran ke 500 cash aa gaye | Imran owed 300, so 200 is kept as advance |
| Aaj 4500 ki bikri, 3000 cash 1500 PhonePe | Split sale; only the cash part goes to the drawer |
| Tamatar 3 crate 1200 | Stock purchase with quantity and unit |
| Sunita ko 500, sorry 600 udhaar diya | Mid-sentence correction: 600 is saved |
| Imran 500 | Direction is unclear, so Bolo asks: "Aapne diye ya aapko mile?" |
| Galle mein kitna cash hona chahiye? | Cash expected in the drawer today |
| Kiska 15 din se zyada baaki hai? | Overdue dues, each with a WhatsApp reminder button |
| Mahine ka record banao | Monthly record (sales, purchases, dues), printable as PDF |
| Last wala hata do | Undo |
| Naya grahak Raju, number 98765 43210 | Adds a customer with a WhatsApp number (read back digit by digit first) |
| Imran ka number 91234 56780 hai | Saves a customer's number, so 📲 reminders open their chat directly |
| Sunita ka hisaab dikhao | Opens Sunita's page: balance, number and every entry |
| Imran ko parchi bhej do | The WhatsApp parchi for Imran's latest udhaar or payment (asks for the number if there isn't one) |
| Sunita ka khata band karo | Removes a customer (refused while money is still due or held as advance) |

| Galle mein 3150 hain | **Galla milan:** compares the counted cash with what the entries say should be in the drawer ("₹250 kam hai") and tracks shortfalls through the week |
| Aaj ka haal batao | **Morning briefing**, spoken: yesterday's sales, whose dues to collect today, and the last cash shortfall. It also shows once a day when the app opens. |
| Sunita wali entry 300 nahi 350 thi | **Fix an old entry** by voice: finds Sunita's ₹300 entry, reads it back, changes it to ₹350 on "haan" |
| Imran wala 500 hata do | Deletes that one entry (with a "Wapas lao" button in case it was the wrong one) |
| Galle se 500 nikale | Cash taken out of the drawer (for home or the bank): the galla goes down, sales and spends don't change |
| Subah galle mein 2000 the | Sets the morning cash in the drawer |
| Backup bhejo | Opens the backup card: send the khata file to yourself on WhatsApp |

**The app itself, by voice** (the mic is on every screen; anything that changes the khata is read back first):

| Say | What happens |
|---|---|
| Khata kholo · Kal ki entry dikhao · Pichle mahine ka record dikhao · Wapas jao | Opens that screen, filtered |
| Sirf baaki wale dikhao · Purana baaki pehle dikhao · Sunita ko dhoondo | Filters, sorts, searches |
| Imran ka naam Imran Khan karo · Rames ko Ramesh Patil mein jodo | Renames a customer, joins a duplicate |
| Last entry UPI kar do · Last entry Imran ke naam karo · Hatai hui entry wapas lao | Fixes how an entry was filed, brings one back |
| Dukaan badlo · Ghar ka khata kholo · Lagataar sunna chalu karo · Kya kya bol sakta hoon? | Shops, books, settings, help |
| Isko 500 udhaar diya | With a customer's page open, "isko" is that customer |

Wiping the whole khata or deleting a shop always needs a tap.

**Digital parchi:** after every udhaar or payment is saved, one tap sends the customer a WhatsApp receipt ("₹460 udhaar likha gaya. Kul baaki ₹860"), so both sides have the same record.

**Screens:** the bar at the bottom switches between 🎙️ **Bolo** (talk, today's numbers, settings), 📒 **Khata**, 🧾 **Entries** and 📄 **Record**, each a full screen. Khata and Entries have search (Latin or Devanagari: "sunita" finds "सुनीता"), filters (baaki / advance / saaf; aaj / kal / 7 din / mahina; udhaar / jama / bikri…), sorting, and show 50 at a time, so long lists stay quick. Record can step back through past months. Android's back button closes an open sheet, then returns to Bolo.

**Customers (Khata screen):** "➕ Naya grahak" adds one by hand. Tap a name to:
- ✏️ **Badlo**: edit the name or number.
- 🔀 **Jodo**: merge a misheard duplicate ("Rames") into the right customer, moving all their entries.
- 🗑️ **Hatao**: remove the customer. Customers with past entries are archived, so old totals stay correct. Saying the same name again later brings them back.

Duplicate names are caught by sound, so "Suneeta" counts as "Sunita".

**Fix any entry:** tap any entry (Entries tab, or inside a customer's page) to change the amount, type, customer or cash/UPI, or to delete it. Deleted entries can be brought back from the toast. Balances, the galla and reports follow automatically, because they are always worked out from the entries.

**Backup:** data lives on the phone, so the 💾 Backup box at the bottom sends the whole khata as one file (share sheet → WhatsApp to yourself, or Drive). "Backup se wapas lao" loads it on a new phone; a wrong or damaged file changes nothing. "Excel (CSV)" exports every entry for a CA or a loan application. The morning card reminds you when the last backup is more than 7 days old.

**Ghar (personal) mode:** "Aaj 500 ke momos khaye, Zomato pe 2k gaye aur auto ke 80" is saved as three spends totalling 2,580. "Is mahine Zomato pe kitna gaya?" also compares the total with last month.

At the confirm step, say **haan / theek hai / sahi hai** to save, **nahi** to cancel, or **"nahi, 600"** to fix just the amount.

---

## Voice: the hybrid plan (free first, paid only when needed)

| | Free, always first | Paid, only when needed |
|---|---|---|
| **Hearing** | Chrome speech recognition | The same recording goes to cloud speech-to-text (OpenAI `gpt-4o-mini-transcribe` or Sarvam) only if Chrome fails, or the sentence looks misheard: nothing understood, the amount/name/direction missing, or an unknown name. The shopkeeper never repeats themselves. |
| **Speaking** | The phone's own voice | A cloud voice (Google Standard, Sarvam Bulbul or OpenAI) for the morning briefing, and on phones with no Hindi voice. Repeated phrases are cached. |
| **Understanding** | Bolo's offline parser | An AI model only for sentences the parser is unsure of. |

Cost for a busy shop (40 entries a day): about **₹13–20 a month**. The cost math is in the chat history; the server logs each hour's usage and estimated cost.

**Safety limits:**
- Each phone gets at most 80 cloud hearings a day.
- The server has daily caps (`STT_DAILY_LIMIT_SECONDS`, `TTS_DAILY_LIMIT_CHARS`) and per-IP rate limits.
- Silent recordings are never sent.
- If any cloud call fails, Bolo falls back to the free path.

**Phones that can't share the mic:** some phones can't give the mic to Chrome and the recorder at the same time. Bolo notices this and stops recording in parallel on that phone. When a sentence looks misheard, it asks "Ek baar phir boliye" and sends that second try to the cloud.

**No Chrome speech recognition** (Firefox, some iPhones): if cloud hearing is set up, Bolo records and uses the cloud directly.

**Spending less, without hearing worse:**
- **Speaks less.** "Chhote jawab" (on by default) speaks a short read-back ("Sunita, 300 udhaar. Sahi?"); the card still shows the full sentence. After saving there's a "ting" and a buzz instead of a spoken sentence.
- **Optional ⚡ auto-save.** An entry Bolo is sure about saves itself 3 seconds after the read-back, unless the shopkeeper says "nahi" or taps ✗. This never applies to new customers, very large amounts, or AI-read sentences.
- **Pays for less audio.** Before upload, silence at the start and end is cut and long pauses are shortened to 0.3 s, sent as 16 kHz mono. In a test, an 8.6 s recording was sent as 3.6 s with the same transcript. Press-and-hold the mic to stop listening the moment you let go.
- **Sends fewer sentences to the cloud.** Only when the cloud is likely to fix them:
  - nothing was understood;
  - a number was said but no amount came out;
  - there's no name;
  - a "new" name sounds like an existing customer ("in Ram" ~ "Imran").

  Bolo doesn't call the cloud when the speaker just left something out ("Imran 500": which way?); asking is free. If the cloud rarely changes anything on a phone, that phone stops calling it except when nothing was understood.
- **Calls the AI only when the parser is stuck.** That means nothing understood, or a missing amount or name. There's also a cap of 100 AI calls per phone per day. Clear sentences never reach it.

Set the keys in `.env` (see `.env.example`). With only an OpenAI key, both hearing and speaking use OpenAI. The status pill shows **☁️ Sunna** (cloud hearing on) and **☁️ Awaaz** (cloud voice on).

## How accurate is it?

`npm run eval` runs the parser over sentences written the way Chrome returns Indian speech: Devanagari for Hindi and Marathi, English words in Devanagari (यूपीआई, क्रेट, पेमेंट), Hindi number words, mid-sentence corrections, filler words.

| Set | Sentences | Fully right (intent + amount + person) |
|---|---|---|
| Main set (`test/eval-cases.js`) | 118 | 118 (100%), after tuning on it; it was 65% before |
| Held-out set, written after tuning (`npm run eval -- --holdout`) | 32 | 30 (94%) on the first run; the 2 misses were general bugs, since fixed |

These are typed transcripts, not audio, so they measure the parser, not speech recognition. To measure real speech: use the app by voice for a while, tap **🎙️ Voice log** at the bottom, and run `npm run eval -- bolo-voice-log-<date>.json`. Each sentence is scored against what the user finally confirmed. The download also counts how many entries were right the first time.

## What makes it work for its users

- **Speaks their language.** The parser handles:
  - Hinglish, Hindi in Devanagari (which is what Chrome returns for `hi-IN`), and Marathi suffixes ("Sunitala 200 udhar dile", "Imranne 500 dile", "Pinkikadun 100 milale").
  - Every Hindi number word from 1 to 99 (पच्चीस सौ = 2,500, पचहत्तर = 75), plus *dedh, dhai, sawa, saade, paune, sau, hazaar, lakh, 2k* and Marathi *दीडशे*.
  - Who the money went to: a "-wala" (Parle wale, doodh wale) is a supplier, a helper's pay is a shop expense, and money sent to family at home is a spend, not udhaar.
  - Corrections of the person as well as the amount: "Sunita ko nahi, Imran ko 300".
- **Never saves silently.** Every entry is read back and must be confirmed.
- **Safety checks:**
  - Bolo asks which way the money went when that's unclear.
  - Amounts over 10× the usual get a warning ("52,000 ya 5,200?").
  - Similar names get a follow-up question.
- **A mistake is fixed, not repeated.** What Bolo heard stays on screen until it is saved: tap it, fix the wrong word (or pick another of the recognizer's guesses), and it is read again. The name and the amount on the card can be tapped and changed too.
- **It learns names it can't hear.** Names outside the speech model's vocabulary always come out wrong. Correct one once and, after the "haan", Bolo remembers how it sounds (`public/js/learn.js`). Kept on the phone with the customer; tap ✕ on the customer's page to forget it.
- **Works when voice fails.** When nothing is heard twice in a row, or with no internet, a big-button screen opens: icon → number pad → name → cash/UPI.
- **Cheap phones.** No framework and no build step, under 100 KB of JS in total. All data stays on the phone in `localStorage`.
- **Money insights:**
  - Cash expected in the drawer (galla)
  - Cash vs UPI split
  - Overdue dues, oldest unpaid credit first
  - WhatsApp reminder links
  - Monthly record that can serve as income proof for a loan
  - Category spends with a month-on-month alert

## How it works

```
Chrome mic (Web Speech API, hi-IN / mr-IN / en-IN)
   → public/js/parser.js     offline parser: Devanagari→Latin, number words, intents, names, cash/UPI, corrections
   → (optional) POST /api/parse → server.js → Claude Haiku 5.5 or OpenAI, JSON schema output, only for low-confidence sentences
   → confirm card + spoken read-back (speechSynthesis) → "haan" / "nahi, 600"
   → public/js/store.js      ledger; balances, drawer cash and dues are derived from entries, so undo is exact
```

| File | Purpose |
|---|---|
| `public/js/parser.js` | Rule-based voice parser (no network) |
| `public/js/store.js` | Ledger, dues, drawer cash, monthly report |
| `public/js/app.js` | Voice loop, follow-up questions, confirm card, button fallback, screens |
| `public/js/speech.js` | Speech recognition and speech output wrappers |
| `server.js` | Static server, `/api/health`, optional `/api/parse` (AI), `/api/stt` and `/api/tts` (cloud voice), all rate-limited |
| `lib/voice.js` | Cloud speech providers (OpenAI, Sarvam, Google), daily budget, phrase cache |
| `public/js/hybrid.js` | When to pay for the cloud (tested) |
| `test/` | Parser, ledger and accuracy tests: `npm test` |
| `scripts/eval.js` | Accuracy report: `npm run eval` |

## Development without Docker

```bash
npm install
npm test      # parser + ledger tests
npm start     # http://localhost:3000
```

## Known limits (prototype)
- On the website, voice needs an internet connection (Chrome's recognition and the cloud both run online). The button screen works offline. The Android app hears and speaks on the phone, with no internet at all (see `native/README.md`).
- Recording alongside Chrome is tested on desktop Chrome. On Android phones it is designed to fall back automatically if the mic can't be shared, but this hasn't been checked on a real phone yet.
- Sarvam and Google voice providers are built against their public APIs but not yet tested with real keys. OpenAI is tested.
- Data is kept on one device. There is no automatic sync: use 💾 Backup to move it or keep a copy.
- Demo data is pre-loaded (Ramesh Patil, Ramesh Sharma, Sunita, Imran). Use "Demo data reset" at the bottom to start over.
