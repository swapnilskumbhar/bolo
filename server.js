// Bolo server: serves the app, plus three optional paid helpers for the hybrid plan:
//   /api/parse  an LLM (Claude or OpenAI) for sentences the offline parser is unsure of
//   /api/stt    cloud speech-to-text, used only when Chrome's free recognition fails or is unsure
//   /api/tts    cloud voice, used only for the morning briefing and on phones without a Hindi voice
// With no keys the app still works fully on free browser speech and the offline parser.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeStt, makeTts, makeBudget, makeCache, estimateCost } from './lib/voice.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public');
const PORT = Number(process.env.PORT) || 3000;
const realKey = (k) => { const v = (k || '').trim(); return v.length > 20 && !/your|placeholder|xxx/i.test(v) ? v : null; };
const ANTHROPIC_KEY = realKey(process.env.ANTHROPIC_API_KEY);
const OPENAI_KEY = realKey(process.env.OPENAI_API_KEY) || realKey(process.env.OPENAI_KEY);
// AI_PROVIDER=anthropic|openai picks one when both keys are set; default prefers Anthropic.
const WANT = (process.env.AI_PROVIDER || '').toLowerCase();

/** provider = { name, model, parse(system, userText, schema) -> object } or null */
let provider = null;
if (ANTHROPIC_KEY && (WANT !== 'openai' || !OPENAI_KEY)) {
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  const client = new Anthropic({ apiKey: ANTHROPIC_KEY, timeout: 12000, maxRetries: 1 });
  const model = process.env.BOLO_MODEL || 'claude-haiku-5-5';
  provider = {
    name: 'anthropic', model,
    async parse(system, user, schema) {
      const msg = await client.messages.create({
        model, max_tokens: 1024, system,
        output_config: { effort: 'low', format: { type: 'json_schema', schema } },
        messages: [{ role: 'user', content: user }],
      });
      if (msg.stop_reason === 'refusal') throw Object.assign(new Error('refused'), { status: 422 });
      return JSON.parse(msg.content.find((b) => b.type === 'text')?.text || 'null');
    },
  };
} else if (OPENAI_KEY) {
  const model = process.env.OPENAI_MODEL || 'gpt-4o-mini';
  const base = (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
  provider = {
    name: 'openai', model,
    async parse(system, user, schema) {
      const res = await fetch(`${base}/chat/completions`, {
        method: 'POST',
        signal: AbortSignal.timeout(12000),
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${OPENAI_KEY}` },
        body: JSON.stringify({
          model,
          // Instructions in the user turn: measured ~2s vs 4-10s as a system message with strict schemas.
          messages: [{ role: 'user', content: `${system}

${user}` }],
          response_format: { type: 'json_schema', json_schema: { name: 'bolo_entry', strict: true, schema } },
        }),
      });
      if (!res.ok) throw Object.assign(new Error(`OpenAI ${res.status}: ${(await res.text()).slice(0, 200)}`), { status: res.status });
      const j = await res.json();
      const m = j.choices?.[0]?.message;
      if (m?.refusal) throw Object.assign(new Error('refused'), { status: 422 });
      return JSON.parse(m?.content || 'null');
    },
  };
}

const stt = makeStt(process.env);
const tts = makeTts(process.env);
const budget = makeBudget({
  sttSeconds: Number(process.env.STT_DAILY_LIMIT_SECONDS) || 3600, // 1 hour of audio a day
  ttsChars: Number(process.env.TTS_DAILY_LIMIT_CHARS) || 60000,
});
const ttsCache = makeCache(300);
// Origins allowed to call the API from another site (e.g. the GitHub Pages copy of the app).
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || '').split(',').map((x) => x.trim()).filter(Boolean);

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.json': 'application/json', '.png': 'image/png', '.ico': 'image/x-icon',
};

const SYSTEM = `You turn one short spoken sentence from an Indian shop owner or household into a money-book entry.
Speech is Hinglish, Hindi (maybe Devanagari), Marathi or Indian English, transcribed by a phone, so expect recognition errors.
Rules:
- intent: sale (shop sold), purchase (shop bought stock), credit_given (udhaar given to a customer), payment_received (a customer paid, "X ne diye", "X ke aa gaye"), expense (money spent), income (household money coming in: salary, bonus; only for the household book), query (a question), undo, unclear.
- "X ko diya/udhaar/likh do" = credit_given. "X ne diye / X se mile / X ke aa gaye / X ne Paytm kiya" = payment_received.
- Amounts in rupees as numbers. Indian words: dedh=1.5x, dhai=2.5x, sawa=+0.25, saade=+0.5, paune=-0.25, sau=100, hazaar=1000, lakh=100000, "2k"=2000.
- If the speaker corrects themselves ("500 sorry 600", "nahi nahi 600"), use the corrected value.
- mode: "upi" for Paytm, PhonePe, GPay, Google Pay, UPI, scan, online; "cash" for cash/nakad; null if not said.
- splits only when the money was split across cash and UPI; otherwise an empty array.
- person_name: the customer's name as said, matched to the known customers list when it is clearly one of them; null if none.
- items: what was bought, sold or spent on, each with its own amount when said separately. category for spends: Food, Food delivery, Travel, Bills, Shopping, Groceries, Health, Other.
- For queries set query_type: cash (cash in drawer), today (earnings/sales), upi, dues (who owes), person_balance, spend, report; period: today, yesterday, week, month.
- confidence 0-1: how sure you are. Never invent an amount or a name that was not said.`;

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['intent', 'person_name', 'amount', 'mode', 'splits', 'items', 'category', 'query_type', 'period', 'confidence'],
  properties: {
    intent: { type: 'string', enum: ['sale', 'purchase', 'credit_given', 'payment_received', 'expense', 'income', 'query', 'undo', 'unclear'] },
    person_name: { type: ['string', 'null'] },
    amount: { type: ['number', 'null'] },
    mode: { type: ['string', 'null'], enum: ['cash', 'upi', null] },
    splits: {
      type: 'array',
      items: { type: 'object', additionalProperties: false, required: ['mode', 'amount'], properties: { mode: { type: 'string', enum: ['cash', 'upi'] }, amount: { type: 'number' } } },
    },
    items: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false, required: ['name', 'qty', 'unit', 'amount', 'category'],
        properties: { name: { type: 'string' }, qty: { type: ['number', 'null'] }, unit: { type: ['string', 'null'] }, amount: { type: ['number', 'null'] }, category: { type: ['string', 'null'] } },
      },
    },
    category: { type: ['string', 'null'] },
    query_type: { type: ['string', 'null'], enum: ['cash', 'today', 'upi', 'dues', 'person_balance', 'spend', 'report', null] },
    period: { type: ['string', 'null'], enum: ['today', 'yesterday', 'week', 'month', null] },
    confidence: { type: 'number' },
  },
};

// Small per-IP limits so a public demo link cannot run up the bill.
const hits = new Map();
function allowed(ip, bucket = 'parse', perMin = 20) {
  const key = `${bucket}:${ip}`;
  const now = Date.now();
  const list = (hits.get(key) || []).filter((t) => now - t < 60000);
  list.push(now);
  hits.set(key, list);
  if (hits.size > 5000) hits.clear();
  return list.length <= perMin;
}
const ipOf = (req) => req.socket.remoteAddress || 'x';

function send(res, status, body, type = 'application/json', extra = {}) {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...extra });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

function readBody(req, limit = 8192, raw = false) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(new Error('too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(raw ? Buffer.concat(chunks) : Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function handleParse(req, res) {
  if (!provider) return send(res, 503, { error: 'key_not_set', message: 'AI key not set. The offline parser is being used.' });
  if (!allowed(ipOf(req))) return send(res, 429, { error: 'rate_limited' });
  let body;
  try { body = JSON.parse(await readBody(req)); } catch { return send(res, 400, { error: 'bad_json' }); }
  const text = String(body.text || '').slice(0, 500).trim();
  if (!text) return send(res, 400, { error: 'empty' });
  const book = body.book === 'ghar' ? 'household spends' : 'shop';
  const customers = Array.isArray(body.customers) ? body.customers.slice(0, 200).map((c) => String(c).slice(0, 60)) : [];
  try {
    const out = await provider.parse(SYSTEM, `Book: ${book}\nKnown customers: ${customers.join(', ') || '(none)'}\nSentence: ${text}`, SCHEMA);
    if (!out) return send(res, 502, { error: 'ai_failed' });
    return send(res, 200, out);
  } catch (err) {
    console.error(`parse failed (${provider.name}):`, err?.status || '', err?.message || err);
    return send(res, err?.status === 422 ? 422 : 502, { error: err?.status === 422 ? 'refused' : 'ai_failed' });
  }
}

/**
 * POST /api/stt  body: raw audio (audio/webm, audio/ogg, audio/mp4...)
 * Headers: x-lang (hi-IN|mr-IN|en-IN), x-duration-ms, x-names (URI-encoded, comma separated customer names).
 */
async function handleStt(req, res) {
  if (!stt) return send(res, 503, { error: 'stt_not_set' });
  if (!allowed(ipOf(req), 'stt', 30)) return send(res, 429, { error: 'rate_limited' });
  const mime = String(req.headers['content-type'] || 'audio/webm').split(';')[0];
  if (!/^audio\//.test(mime)) return send(res, 415, { error: 'not_audio' });
  let audio;
  try { audio = await readBody(req, 1_500_000, true); } catch { return send(res, 413, { error: 'too_large' }); }
  if (audio.length < 1500) return send(res, 400, { error: 'too_short' });
  // Billed by audio length; the client says how long it recorded (capped at 20 s).
  const seconds = Math.min(20, Math.max(1, Number(req.headers['x-duration-ms']) / 1000 || audio.length / 4000));
  if (!budget.canStt(seconds)) return send(res, 429, { error: 'daily_limit' });
  const lang = ['hi-IN', 'mr-IN', 'en-IN'].includes(req.headers['x-lang']) ? req.headers['x-lang'] : 'hi-IN';
  let names = [];
  try { names = decodeURIComponent(String(req.headers['x-names'] || '')).split(',').map((x) => x.trim().slice(0, 40)).filter(Boolean).slice(0, 60); } catch { /* bad header */ }
  const t0 = Date.now();
  try {
    const text = await stt.transcribe({ audio, mime, lang, names });
    budget.addStt(seconds);
    return send(res, 200, { text, provider: stt.name, ms: Date.now() - t0 });
  } catch (err) {
    budget.addStt(seconds, false);
    console.error(`stt failed (${stt.name}):`, err?.message || err);
    return send(res, 502, { error: 'stt_failed' });
  }
}

/** POST /api/tts  { text, lang } -> audio. Same text is served from the cache, free. */
async function handleTts(req, res) {
  if (!tts) return send(res, 503, { error: 'tts_not_set' });
  if (!allowed(ipOf(req), 'tts', 40)) return send(res, 429, { error: 'rate_limited' });
  let body;
  try { body = JSON.parse(await readBody(req, 4096)); } catch { return send(res, 400, { error: 'bad_json' }); }
  const text = String(body.text || '').replace(/\s+/g, ' ').trim().slice(0, 400);
  if (!text) return send(res, 400, { error: 'empty' });
  const lang = ['hi-IN', 'mr-IN', 'en-IN'].includes(body.lang) ? body.lang : 'hi-IN';
  const key = `${tts.name}|${tts.voice}|${lang}|${text}`;
  const hit = ttsCache.get(key);
  if (hit) { budget.addTts(text.length, { cached: true }); return send(res, 200, hit.audio, hit.mime, { 'Cache-Control': 'private, max-age=86400', 'X-Cache': 'hit' }); }
  if (!budget.canTts(text.length)) return send(res, 429, { error: 'daily_limit' });
  try {
    const out = await tts.speak({ text, lang });
    if (!out.audio?.length) throw new Error('empty audio');
    budget.addTts(text.length);
    ttsCache.set(key, out);
    return send(res, 200, out.audio, out.mime, { 'Cache-Control': 'private, max-age=86400', 'X-Cache': 'miss' });
  } catch (err) {
    budget.addTts(text.length, { ok: false });
    console.error(`tts failed (${tts.name}):`, err?.message || err);
    return send(res, 502, { error: 'tts_failed' });
  }
}

function usage() {
  const u = budget.usage();
  return { ...u, estimatedRupees: estimateCost(u, stt, tts), stt: stt ? `${stt.name}:${stt.model}` : null, tts: tts ? `${tts.name}:${tts.voice}` : null };
}

async function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname);
  // A folder with its own page ("/how/") serves that page; "/how" redirects there so relative links work.
  if (rel !== '/' && !path.extname(rel)) {
    const dir = path.normalize(path.join(ROOT, rel.replace(/\/$/, ''), 'index.html'));
    if (dir.startsWith(ROOT) && await readFile(dir).then(() => true, () => false)) {
      if (!rel.endsWith('/')) { res.writeHead(301, { Location: rel + '/' }); return res.end(); }
      rel = rel + 'index.html';
    }
  }
  if (rel === '/' || !path.extname(rel)) rel = '/index.html';
  const file = path.normalize(path.join(ROOT, rel));
  if (!file.startsWith(ROOT)) return send(res, 403, 'Forbidden', 'text/plain');
  try {
    const data = await readFile(file);
    res.writeHead(200, {
      'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(req.method === 'HEAD' ? undefined : data);
  } catch {
    send(res, 404, 'Not found', 'text/plain');
  }
}

const server = http.createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  try {
    if (pathname.startsWith('/api/')) {
      const origin = req.headers.origin;
      if (origin && ALLOWED_ORIGINS.includes(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-lang, x-duration-ms, x-names');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      }
      if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
    }
    if (pathname === '/api/health') {
      return send(res, 200, { ok: true, ai: !!provider, provider: provider?.name || null, model: provider?.model || null,
        stt: stt?.name || null, tts: tts?.name || null });
    }
    if (pathname === '/api/usage') return send(res, 200, usage());
    if (pathname === '/api/parse' && req.method === 'POST') return await handleParse(req, res);
    if (pathname === '/api/stt' && req.method === 'POST') return await handleStt(req, res);
    if (pathname === '/api/tts' && req.method === 'POST') return await handleTts(req, res);
    if (pathname.startsWith('/api/')) return send(res, 404, { error: 'not_found' });
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed', 'text/plain');
    return await serveStatic(req, res, pathname);
  } catch (err) {
    console.error(err);
    send(res, 500, { error: 'server_error' });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Bolo running on http://localhost:${PORT}`);
  console.log(provider ? `AI parser on (${provider.name}: ${provider.model})` : 'AI key not set: using the offline parser only (this is fine).');
  console.log(stt ? `Cloud speech-to-text on, as a fallback (${stt.name}: ${stt.model})` : 'Cloud speech-to-text off: Chrome speech recognition only.');
  console.log(tts ? `Cloud voice on, for the briefing and phones without a Hindi voice (${tts.name}: ${tts.voice})` : 'Cloud voice off: phone voice only.');
});

// Log what the day cost once an hour (only when something was used).
setInterval(() => { const u = usage(); if (u.sttCalls || u.ttsCalls) console.log('usage', JSON.stringify(u)); }, 3600000).unref();
