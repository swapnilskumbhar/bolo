// Cloud voice for the hybrid plan: speech-to-text and text-to-speech providers,
// a daily budget so a bug or a public link can't run up the bill, and a small
// cache so the same phrase is only paid for once.
// Everything takes `fetchImpl` so tests can run without the network.

const LANG2 = { 'hi-IN': 'hi', 'mr-IN': 'mr', 'en-IN': 'en' };
const realKey = (k) => { const v = (k || '').trim(); return v.length > 20 && !/your|placeholder|xxx/i.test(v) ? v : null; };

// Words a shopkeeper says that a general model may not expect. Passed as a hint.
const DOMAIN_WORDS = 'udhaar, khata, galla, hisaab, baaki, jama, bikri, Paytm, PhonePe, GPay, UPI, cash, rupaye, sau, hazaar, dedh, dhai, saade, sawa, paune';

/* ------------------------------ speech to text ------------------------------ */

/**
 * Returns { name, model, transcribe({ audio: Buffer, mime, lang, names }) -> text } or null.
 * STT_PROVIDER picks one; default is the first key found (Sarvam, then OpenAI).
 */
export function makeStt(env, fetchImpl = fetch) {
  const want = (env.STT_PROVIDER || '').toLowerCase();
  const sarvamKey = realKey(env.SARVAM_API_KEY);
  const openaiKey = realKey(env.OPENAI_API_KEY) || realKey(env.OPENAI_KEY);
  if (want === 'off') return null;

  if (sarvamKey && (want === 'sarvam' || !want)) {
    const model = env.SARVAM_STT_MODEL || ''; // empty: Sarvam's current default (saaras:v3)
    return {
      name: 'sarvam', model: model || 'default',
      async transcribe({ audio, mime, lang }) {
        const form = new FormData();
        form.append('file', new Blob([audio], { type: mime }), `speech.${ext(mime)}`);
        form.append('language_code', lang === 'en-IN' ? 'en-IN' : lang === 'mr-IN' ? 'mr-IN' : 'hi-IN');
        if (model) form.append('model', model);
        const res = await fetchImpl('https://api.sarvam.ai/speech-to-text', {
          method: 'POST', headers: { 'api-subscription-key': sarvamKey }, body: form, signal: AbortSignal.timeout(12000),
        });
        if (!res.ok) throw httpError('Sarvam STT', res.status, await res.text());
        const j = await res.json();
        return String(j.transcript || '').trim();
      },
    };
  }
  if (openaiKey && (want === 'openai' || !want)) {
    const model = env.STT_MODEL || 'gpt-4o-mini-transcribe';
    const base = (env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
    return {
      name: 'openai', model,
      async transcribe({ audio, mime, lang, names = [] }) {
        const form = new FormData();
        form.append('file', new Blob([audio], { type: mime }), `speech.${ext(mime)}`);
        form.append('model', model);
        if (LANG2[lang]) form.append('language', LANG2[lang]);
        // Customer names and shop words as a hint, so "Imran" is not heard as "in Ram".
        form.append('prompt', `Indian shop money book. Words: ${DOMAIN_WORDS}. Customers: ${names.slice(0, 60).join(', ')}.`.slice(0, 900));
        form.append('response_format', 'json');
        const res = await fetchImpl(`${base}/audio/transcriptions`, {
          method: 'POST', headers: { Authorization: `Bearer ${openaiKey}` }, body: form, signal: AbortSignal.timeout(12000),
        });
        if (!res.ok) throw httpError('OpenAI STT', res.status, await res.text());
        const j = await res.json();
        return String(j.text || '').trim();
      },
    };
  }
  return null;
}

/* ------------------------------ text to speech ------------------------------ */

/**
 * Returns { name, voice, speak({ text, lang }) -> { audio: Buffer, mime } } or null.
 * TTS_PROVIDER picks one; default: Google (cheapest), then Sarvam, then OpenAI.
 */
export function makeTts(env, fetchImpl = fetch) {
  const want = (env.TTS_PROVIDER || '').toLowerCase();
  const googleKey = realKey(env.GOOGLE_TTS_API_KEY);
  const sarvamKey = realKey(env.SARVAM_API_KEY);
  const openaiKey = realKey(env.OPENAI_API_KEY) || realKey(env.OPENAI_KEY);
  if (want === 'off') return null;

  if (googleKey && (want === 'google' || !want)) {
    const voice = env.GOOGLE_TTS_VOICE || 'hi-IN-Standard-A'; // Standard voices: $4 per million characters
    return {
      name: 'google', voice,
      async speak({ text, lang }) {
        const code = lang === 'mr-IN' ? 'mr-IN' : lang === 'en-IN' ? 'en-IN' : 'hi-IN';
        const res = await fetchImpl(`https://texttospeech.googleapis.com/v1/text:synthesize?key=${encodeURIComponent(googleKey)}`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(10000),
          body: JSON.stringify({ input: { text }, voice: { languageCode: code, ...(code === 'hi-IN' ? { name: voice } : {}) }, audioConfig: { audioEncoding: 'MP3' } }),
        });
        if (!res.ok) throw httpError('Google TTS', res.status, await res.text());
        const j = await res.json();
        return { audio: Buffer.from(j.audioContent || '', 'base64'), mime: 'audio/mpeg' };
      },
    };
  }
  if (sarvamKey && (want === 'sarvam' || !want)) {
    const model = env.SARVAM_TTS_MODEL || 'bulbul:v2'; // v2: ₹15 per 10,000 characters; v3: ₹30
    const speaker = env.SARVAM_TTS_SPEAKER || '';
    return {
      name: 'sarvam', voice: `${model}${speaker ? `/${speaker}` : ''}`,
      async speak({ text, lang }) {
        const res = await fetchImpl('https://api.sarvam.ai/text-to-speech', {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'api-subscription-key': sarvamKey }, signal: AbortSignal.timeout(10000),
          body: JSON.stringify({ text, target_language_code: lang === 'en-IN' ? 'en-IN' : lang === 'mr-IN' ? 'mr-IN' : 'hi-IN', model, ...(speaker ? { speaker } : {}) }),
        });
        if (!res.ok) throw httpError('Sarvam TTS', res.status, await res.text());
        const j = await res.json();
        return { audio: Buffer.from(j.audios?.[0] || '', 'base64'), mime: 'audio/wav' };
      },
    };
  }
  if (openaiKey && (want === 'openai' || !want)) {
    const model = env.TTS_MODEL || 'gpt-4o-mini-tts';
    const voice = env.TTS_VOICE || 'coral';
    const base = (env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
    return {
      name: 'openai', voice: `${model}/${voice}`,
      async speak({ text, lang }) {
        const res = await fetchImpl(`${base}/audio/speech`, {
          method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${openaiKey}` }, signal: AbortSignal.timeout(15000),
          body: JSON.stringify({
            model, voice, input: text, response_format: 'mp3',
            instructions: lang === 'en-IN' ? 'Indian English accent, warm and quick, like a helpful shop assistant.'
              : 'This is Hindi or Hinglish, sometimes written in English letters. Speak it as natural Indian Hindi, warm and quick, like a helpful shop assistant. Say numbers in Hindi.',
          }),
        });
        if (!res.ok) throw httpError('OpenAI TTS', res.status, await res.text());
        return { audio: Buffer.from(await res.arrayBuffer()), mime: 'audio/mpeg' };
      },
    };
  }
  return null;
}

/* ------------------------------ budget, cache, usage ------------------------------ */

/**
 * Daily limits for the whole server (resets at midnight server time).
 * Also counts usage so the owner can see what a day cost.
 */
export function makeBudget({ sttSeconds = 3600, ttsChars = 60000 } = {}, now = () => Date.now()) {
  let day = '';
  let u;
  const roll = () => {
    const d = new Date(now()).toISOString().slice(0, 10);
    if (d !== day) { day = d; u = { day, sttCalls: 0, sttSeconds: 0, sttFailed: 0, ttsCalls: 0, ttsChars: 0, ttsCacheHits: 0, ttsFailed: 0, refused: 0 }; }
    return u;
  };
  return {
    canStt(seconds) { const x = roll(); if (x.sttSeconds + seconds > sttSeconds) { x.refused++; return false; } return true; },
    addStt(seconds, ok = true) { const x = roll(); x.sttCalls++; if (ok) x.sttSeconds += seconds; else x.sttFailed++; },
    canTts(chars) { const x = roll(); if (x.ttsChars + chars > ttsChars) { x.refused++; return false; } return true; },
    addTts(chars, { cached = false, ok = true } = {}) { const x = roll(); if (cached) { x.ttsCacheHits++; return; } x.ttsCalls++; if (ok) x.ttsChars += chars; else x.ttsFailed++; },
    usage() { return { ...roll(), limits: { sttSeconds, ttsChars } }; },
  };
}

/** Least-recently-used cache for spoken phrases ("Sahi hai?", "Likh diya."). */
export function makeCache(max = 300) {
  const m = new Map();
  return {
    get(k) { const v = m.get(k); if (v) { m.delete(k); m.set(k, v); } return v; },
    set(k, v) { m.set(k, v); if (m.size > max) m.delete(m.keys().next().value); },
    get size() { return m.size; },
  };
}

/** Rough per-day cost in rupees, for the logs and /api/usage (₹88 per US$). */
export function estimateCost(u, stt, tts) {
  const usd = 88;
  const sttPerMin = { openai: 0.003 * usd, sarvam: 30 / 60 }[stt?.name] ?? 0;
  // OpenAI TTS is billed per audio minute (about 1.5 US cents); Hindi speech is about 15 characters a second.
  const ttsPerChar = { google: (4 / 1e6) * usd, sarvam: ((tts?.voice || '').includes('v3') ? 30 : 15) / 10000, openai: (0.015 * usd) / 900 }[tts?.name] ?? 0;
  return Math.round(((u.sttSeconds / 60) * sttPerMin + u.ttsChars * ttsPerChar) * 100) / 100;
}

const ext = (mime) => (/webm/.test(mime) ? 'webm' : /ogg/.test(mime) ? 'ogg' : /mp4|m4a|aac/.test(mime) ? 'm4a' : /wav/.test(mime) ? 'wav' : /mpeg|mp3/.test(mime) ? 'mp3' : 'webm');
const httpError = (who, status, body) => Object.assign(new Error(`${who} ${status}: ${String(body).slice(0, 200)}`), { status });
