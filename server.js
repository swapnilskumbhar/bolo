// Bolo server: serves the app and an optional /api/parse that asks an LLM
// (Anthropic Claude or OpenAI, whichever key is set) about sentences the offline
// parser is unsure of. With no API key the app still works fully; /api/health
// reports ai:false and the UI shows "AI key not set".
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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

// Small per-IP limit so a public demo link cannot run up the bill.
const hits = new Map();
function allowed(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < 60000);
  list.push(now);
  hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return list.length <= 20;
}

function send(res, status, body, type = 'application/json') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

function readBody(req, limit = 8192) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(new Error('too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function handleParse(req, res) {
  if (!provider) return send(res, 503, { error: 'key_not_set', message: 'AI key not set. The offline parser is being used.' });
  if (!allowed(req.socket.remoteAddress || 'x')) return send(res, 429, { error: 'rate_limited' });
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

async function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname);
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
    if (pathname === '/api/health') return send(res, 200, { ok: true, ai: !!provider, provider: provider?.name || null, model: provider?.model || null });
    if (pathname === '/api/parse' && req.method === 'POST') return await handleParse(req, res);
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
});
