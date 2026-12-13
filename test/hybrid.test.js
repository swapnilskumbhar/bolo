// The hybrid plan's rules: when the cloud is (and is not) paid for, and the server-side providers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parse } from '../public/js/parser.js';
import { needsCloud, needsAI, needsMath, isSure, score, takeCloudCredit, cloudCreditLeft, recordCloudResult, cloudStats, soundsLikeCustomer } from '../public/js/hybrid.js';
import { trimSilence, wavBytes } from '../public/js/speech.js';
import { makeStt, makeTts, makeBudget, makeCache, estimateCost } from '../lib/voice.js';

const customers = [{ id: 'c3', name: 'Sunita' }, { id: 'c4', name: 'Imran' }];
const p = (t) => parse(t, { customers });

test('cloud is skipped when Chrome understood the sentence', () => {
  for (const t of ['Sunita ko 300 udhaar diya', 'Imran ne 500 diye', 'Aaj 4500 ki bikri', 'Galle mein 3150 hain', 'last wala hata do']) {
    assert.equal(needsCloud(p(t)), false, t);
  }
});

test('cloud is used only when it is likely to fix a mishearing', () => {
  const o = { customers };
  assert.equal(needsCloud(p('kuch bhi nahi samjha'), o), true); // nothing understood
  assert.equal(needsCloud(p('Sunita ko teen saal udhaar'), o), true); // a number was said, no amount came out
  assert.equal(needsCloud(p('in ram ko 300 udhaar diya'), o), true); // "new" name sounds like Imran
  assert.equal(needsCloud(p('Raju ko 200 udhaar diya'), o), false); // a genuinely new name
  assert.equal(needsCloud(p('Sunita ko udhaar diya'), o), false); // no amount was said at all: just ask
  assert.equal(needsCloud(p('Sunita 500'), o), false); // direction left out: just ask
  assert.equal(needsCloud(p('haan'), o), false); // one word: nothing more to hear
  assert.ok(score(p('Imran ko 300 udhaar diya')) > score(p('in ram ko 300 udhaar diya')));
  assert.equal(soundsLikeCustomer('Sumita', customers), true); // one sound off
  assert.equal(soundsLikeCustomer('Lakshmi', customers), false);
});

test('a phone where the cloud never helps stops paying for it', () => {
  const m = new Map();
  const st = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
  for (let i = 0; i < 25; i++) recordCloudResult(st, i === 0);
  const stats = cloudStats(st);
  assert.equal(needsCloud(p('in ram ko 300 udhaar diya'), { customers, stats }), false);
  assert.equal(needsCloud(p('kuch bhi nahi samjha'), { customers, stats }), true); // still for "nothing understood"
});

test('AI only when the parser is stuck; auto-save only when sure', () => {
  assert.equal(needsAI(p('Sunita ko 300 udhaar diya')), false);
  assert.equal(needsAI(p('Aaj 900 ki bikri')), false); // a guessed sale still gets the read-back
  assert.equal(needsAI(p('Sunita 500')), false); // one free question settles it
  assert.equal(needsAI(p('Sunita ko udhaar diya')), true);
  assert.equal(needsAI(p('kuch bhi nahi samjha')), true);
  assert.equal(isSure(p('Sunita ko 300 udhaar diya')), true);
  assert.equal(isSure(p('Raju ko 300 udhaar diya')), false); // new customer: always confirm
  assert.equal(isSure({ ...p('Sunita ko 300 udhaar diya'), source: 'ai' }), false);
  assert.equal(p('I saw him').amount, null); // "saw" alone is not 100
  assert.equal(p('Sunita ko teen saw udhaar').amount, 300); // "saw" after a number is "sau"
});

test('per-phone daily cap', () => {
  const m = new Map();
  const st = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
  const day1 = Date.UTC(2026, 11, 6, 10);
  assert.equal(takeCloudCredit(st, 'stt', 2, day1).ok, true);
  assert.equal(takeCloudCredit(st, 'stt', 2, day1).ok, true);
  assert.equal(cloudCreditLeft(st, 'stt', 2, day1), 0);
  assert.equal(takeCloudCredit(st, 'stt', 2, day1).ok, false);
  assert.equal(takeCloudCredit(st, 'stt', 2, day1 + 86400000).ok, true); // new day
});

const KEY = 'sk-test-0123456789abcdefghijklmnop';
function fakeFetch(reply) {
  const calls = [];
  const f = async (url, opts) => { calls.push({ url, opts }); return reply(url, opts); };
  f.calls = calls;
  return f;
}
const ok = (body, bin = false) => ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body), arrayBuffer: async () => (bin ? new Uint8Array([1, 2, 3]).buffer : null) });

test('providers are picked from the keys, and nothing runs without a key', () => {
  assert.equal(makeStt({}), null);
  assert.equal(makeTts({}), null);
  assert.equal(makeStt({ OPENAI_API_KEY: 'your-openai-api-key-here' }), null); // placeholder is not a key
  assert.equal(makeStt({ OPENAI_KEY: KEY }).name, 'openai');
  assert.equal(makeStt({ OPENAI_KEY: KEY, SARVAM_API_KEY: KEY }).name, 'sarvam');
  assert.equal(makeStt({ OPENAI_KEY: KEY, SARVAM_API_KEY: KEY, STT_PROVIDER: 'openai' }).name, 'openai');
  assert.equal(makeStt({ OPENAI_KEY: KEY, STT_PROVIDER: 'off' }), null);
  assert.equal(makeTts({ OPENAI_KEY: KEY, GOOGLE_TTS_API_KEY: KEY }).name, 'google'); // cheapest first
});

test('OpenAI speech-to-text request carries language and customer names', async () => {
  const f = fakeFetch(() => ok({ text: 'इमरान को 300 उधार' }));
  const stt = makeStt({ OPENAI_KEY: KEY }, f);
  const text = await stt.transcribe({ audio: Buffer.alloc(3000), mime: 'audio/webm', lang: 'hi-IN', names: ['Imran', 'Sunita'] });
  assert.equal(text, 'इमरान को 300 उधार');
  const { url, opts } = f.calls[0];
  assert.match(url, /audio\/transcriptions$/);
  assert.equal(opts.body.get('model'), 'gpt-4o-mini-transcribe');
  assert.equal(opts.body.get('language'), 'hi');
  assert.match(opts.body.get('prompt'), /Imran, Sunita/);
});

test('Sarvam and Google requests', async () => {
  const f = fakeFetch((url) => ok(url.includes('speech-to-text') ? { transcript: 'सुनीता को 200' } : url.includes('googleapis') ? { audioContent: 'AQID' } : { audios: ['AQID'] }));
  assert.equal(await makeStt({ SARVAM_API_KEY: KEY }, f).transcribe({ audio: Buffer.alloc(3000), mime: 'audio/webm', lang: 'mr-IN' }), 'सुनीता को 200');
  assert.equal(f.calls[0].opts.headers['api-subscription-key'], KEY);
  assert.equal(f.calls[0].opts.body.get('language_code'), 'mr-IN');
  const g = await makeTts({ GOOGLE_TTS_API_KEY: KEY }, f).speak({ text: 'Sahi hai?', lang: 'hi-IN' });
  assert.deepEqual([...g.audio], [1, 2, 3]);
  assert.equal(JSON.parse(f.calls[1].opts.body).voice.name, 'hi-IN-Standard-A');
  const sv = await makeTts({ SARVAM_API_KEY: KEY }, f).speak({ text: 'Sahi hai?', lang: 'hi-IN' });
  assert.equal(sv.mime, 'audio/wav');
});

test('provider errors surface with the status', async () => {
  const f = fakeFetch(() => ({ ok: false, status: 401, text: async () => 'bad key' }));
  await assert.rejects(makeStt({ OPENAI_KEY: KEY }, f).transcribe({ audio: Buffer.alloc(3000), mime: 'audio/webm', lang: 'hi-IN' }), /401/);
});

test('daily budget, cache and cost estimate', () => {
  let now = Date.UTC(2026, 11, 6, 10);
  const b = makeBudget({ sttSeconds: 10, ttsChars: 100 }, () => now);
  assert.equal(b.canStt(8), true); b.addStt(8);
  assert.equal(b.canStt(8), false); // would pass 10 s
  b.addTts(60); assert.equal(b.canTts(60), false);
  b.addTts(60, { cached: true });
  const u = b.usage();
  assert.equal(u.sttSeconds, 8); assert.equal(u.ttsChars, 60); assert.equal(u.ttsCacheHits, 1); assert.equal(u.refused, 2);
  now += 86400000;
  assert.equal(b.canStt(8), true); // new day
  const c = makeCache(2);
  c.set('a', 1); c.set('b', 2); c.get('a'); c.set('c', 3);
  assert.equal(c.get('b'), undefined); // least recently used went
  assert.equal(c.get('a'), 1);
  // 130 minutes of OpenAI transcription = about ₹34 (the per-shop monthly estimate)
  assert.equal(Math.round(estimateCost({ sttSeconds: 130 * 60, ttsChars: 0 }, { name: 'openai' }, null)), 34);
});

test('silence is cut before paying for audio', () => {
  const rate = 16000;
  const tone = (s) => Float32Array.from({ length: rate * s }, (_, i) => 0.3 * Math.sin(i / 5));
  const quiet = (s) => Float32Array.from({ length: rate * s }, () => (Math.random() - 0.5) * 0.004);
  // 1 s silence, 1 s speech, 2 s pause, 1 s speech, 1.5 s silence = 6.5 s recorded
  const parts = [quiet(1), tone(1), quiet(2), tone(1), quiet(1.5)];
  const all = new Float32Array(parts.reduce((a, p) => a + p.length, 0));
  let o = 0; for (const p of parts) { all.set(p, o); o += p.length; }
  const out = trimSilence(all, rate);
  const secs = out.length / rate;
  assert.ok(secs > 2.2 && secs < 3.0, `kept ${secs.toFixed(2)} s of 6.5 s`); // 2 s speech + padding + one 0.3 s pause
  assert.equal(trimSilence(quiet(2), rate), null); // only silence: nothing is sent
  const wav = wavBytes(out, rate);
  assert.equal(String.fromCharCode(...wav.slice(0, 4)), 'RIFF');
  assert.equal(wav.length, 44 + out.length * 2);
});

test('needsMath: a price for each, not a total', () => {
  for (const t of ['सुनीता को पाँच किलो चावल उधार दिए साठ रुपये किलो', 'सुनीता ने पचास के दो और तीस के तीन पैकेट उधार लिए', 'सुनीता ने एक दर्जन अंडे उधार लिए सात रुपये का एक', 'सुनीता ने बीस बीस के चार पैकेट उधार लिए', 'Sunita ko 5 kilo chawal udhaar, 60 rupaye kilo']) assert.equal(needsMath(t), true, t);
  for (const t of ['सुनीता को तीन सौ उधार दिया', 'आज तीन हजार की बिक्री हुई', 'Sunita ko 2 kilo chawal 350 udhaar diya', 'चाय के दो सौ रुपये', 'सुनीता ने दो सौ रुपये दिए', 'पेट्रोल डेढ़ हजार', 'गल्ले में चार हजार रुपये कैश है', 'Aaj 4500 ki bikri, 3000 cash 1500 PhonePe']) assert.equal(needsMath(t), false, t);
});
