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
| Sunita ka khata band karo | Removes a customer (refused while money is still due or held as advance) |

| Galle mein 3150 hain | **Galla milan:** compares the counted cash with what the entries say should be in the drawer ("₹250 kam hai") and tracks shortfalls through the week |
| Aaj ka haal batao | **Morning briefing**, spoken: yesterday's sales, whose dues to collect today, and the last cash shortfall. It also shows once a day when the app opens. |

**Digital parchi:** after every udhaar or payment is saved, one tap sends the customer a WhatsApp receipt ("₹460 udhaar likha gaya. Kul baaki ₹860"), so both sides have the same record.

**Customers (Khata tab):** "➕ Naya grahak" adds one by hand. Tap a name to:
- ✏️ **Badlo**: edit the name or number.
- 🔀 **Jodo**: merge a misheard duplicate ("Rames") into the right customer, moving all their entries.
- 🗑️ **Hatao**: remove the customer. Customers with past entries are archived, so old totals stay correct. Saying the same name again later brings them back.

Duplicate names are caught by sound, so "Suneeta" counts as "Sunita".

**Ghar (personal) mode:** "Aaj 500 ke momos khaye, Zomato pe 2k gaye aur auto ke 80" is saved as three spends totalling 2,580. "Is mahine Zomato pe kitna gaya?" also compares the total with last month.

At the confirm step, say **haan / theek hai / sahi hai** to save, **nahi** to cancel, or **"nahi, 600"** to fix just the amount.

---

## What makes it work for its users

- **Speaks their language.** The parser handles:
  - Hinglish, Hindi in Devanagari (which is what Chrome returns for `hi-IN`), and Marathi suffixes ("Sunitala 200 udhar dile").
  - Indian number words: *dedh, dhai, sawa, saade, paune, sau, hazaar, lakh, 2k*.
- **Never saves silently.** Every entry is read back and must be confirmed.
- **Safety checks:**
  - Bolo asks which way the money went when that's unclear.
  - Amounts over 10× the usual get a warning ("52,000 ya 5,200?").
  - Similar names get a follow-up question.
- **Works when voice fails.** After two misses, or with no internet, a big-button screen opens: icon → number pad → name → cash/UPI.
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
| `server.js` | Static server, `/api/health`, optional `/api/parse` with Anthropic or OpenAI (rate-limited) |
| `test/` | Parser and ledger tests: `npm test` |

## Development without Docker

```bash
npm install
npm test      # parser + ledger tests
npm start     # http://localhost:3000
```

## Known limits (prototype)
- Voice input needs Chrome or another browser that supports the Web Speech API, plus an internet connection for recognition. The button screen works offline.
- Data is kept on one device (no sync or backup yet).
- Demo data is pre-loaded (Ramesh Patil, Ramesh Sharma, Sunita, Imran). Use "Demo data reset" at the bottom to start over.
