// Voice in and voice out, hybrid plan:
//  - Hearing: Chrome's free speech recognition (Web Speech API) first. While it listens we also
//    record the audio, so if Chrome fails or the app is unsure, the same audio can go to a paid
//    cloud model without asking the shopkeeper to repeat.
//  - Speaking: the phone's own voice (free). A cloud voice only when asked for (the morning
//    briefing) or when the phone has no voice for the language.

const Rec = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;

export const canListen = () => !!Rec;
export const canSpeak = () => 'speechSynthesis' in globalThis;
export const canRecord = () => !!(globalThis.MediaRecorder && globalThis.navigator?.mediaDevices?.getUserMedia);

/* ------------------------------ recording ------------------------------ */

const MIME = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];

/**
 * Record from the mic. Returns { done: Promise<{ blob, mime, ms, voiced } | null>, stop() }.
 * `voiced` says whether anything louder than background noise was heard, so silence is never paid for.
 * With `autoStop`, recording stops by itself after `silenceMs` of quiet once speech was heard.
 */
export function startRecorder({ autoStop = false, silenceMs = 1500, maxMs = 20000, onLevel = null } = {}) {
  let stopFn = () => {};
  const done = (async () => {
    if (!canRecord()) return null;
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); } catch { return null; }
    const mime = MIME.find((m) => MediaRecorder.isTypeSupported?.(m)) || '';
    let rec;
    try { rec = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 24000 } : undefined); } catch { stream.getTracks().forEach((t) => t.stop()); return null; }
    const chunks = [];
    rec.ondataavailable = (e) => { if (e.data?.size) chunks.push(e.data); };
    // Loudness meter: tells speech from silence, and drives auto-stop.
    let ctx, timer, voiced = false, quietSince = 0, floor = 0.01;
    const t0 = Date.now();
    try {
      ctx = new (globalThis.AudioContext || globalThis.webkitAudioContext)();
      const an = ctx.createAnalyser();
      an.fftSize = 1024;
      ctx.createMediaStreamSource(stream).connect(an);
      const buf = new Float32Array(an.fftSize);
      timer = setInterval(() => {
        an.getFloatTimeDomainData(buf);
        let sum = 0;
        for (const v of buf) sum += v * v;
        const rms = Math.sqrt(sum / buf.length);
        if (Date.now() - t0 < 300) floor = Math.max(floor, rms); // first moment = room noise
        const loud = rms > Math.max(0.02, floor * 2.2);
        onLevel?.(rms);
        if (loud) { voiced = true; quietSince = 0; } else if (!quietSince) quietSince = Date.now();
        if (autoStop && voiced && quietSince && Date.now() - quietSince > silenceMs) stopFn();
        if (Date.now() - t0 > maxMs) stopFn();
      }, 80);
    } catch { voiced = true; /* no meter: assume speech */ }
    const finished = new Promise((resolve) => { rec.onstop = resolve; });
    stopFn = () => { if (rec.state !== 'inactive') rec.stop(); };
    rec.start(250);
    await finished;
    clearInterval(timer);
    stream.getTracks().forEach((t) => t.stop());
    ctx?.close().catch(() => {});
    const type = rec.mimeType || mime || 'audio/webm';
    return { blob: new Blob(chunks, { type }), mime: type.split(';')[0], ms: Date.now() - t0, voiced };
  })();
  return { done, stop: () => stopFn() };
}

/* ------------------------------ listening (Chrome, free) ------------------------------ */

/**
 * Listen once. Calls onInterim(text) while the user talks and resolves with the final text.
 * Rejects with an Error whose .code is no-speech | not-allowed | network | aborted | audio-capture | unsupported.
 * With `record: true` the audio is recorded at the same time; `promise.recording` resolves with it.
 */
export function listenOnce({ lang = 'hi-IN', onInterim = () => {}, onStart = () => {}, silenceMs = 1500, maxMs = 20000, record = false } = {}) {
  let rec;
  const recorder = record ? startRecorder({ maxMs: maxMs + 1000 }) : null;
  const promise = new Promise((resolve, reject) => {
    if (!Rec) { const e = new Error('Speech recognition not supported'); e.code = 'unsupported'; recorder?.stop(); reject(e); return; }
    rec = new Rec();
    rec.lang = lang;
    rec.interimResults = true;
    // Keep listening through short pauses ("Aaj 4500 ki bikri… 3000 cash…"); we stop
    // ourselves after `silenceMs` of quiet once something has been heard.
    rec.continuous = true;
    rec.maxAlternatives = 4;
    let finalText = '';
    let segments = []; // final segments, each a list of alternative transcripts
    let settled = false;
    let silence = null;
    const hardStop = setTimeout(() => { try { rec.stop(); } catch { /* stopped */ } }, maxMs);
    rec.onstart = onStart;
    rec.onresult = (ev) => {
      let interim = '';
      segments = [];
      finalText = '';
      for (let i = 0; i < ev.results.length; i++) {
        const r = ev.results[i];
        if (r.isFinal) {
          finalText += r[0].transcript;
          segments.push(Array.from(r, (a) => a.transcript));
        } else interim += r[0].transcript;
      }
      onInterim((finalText + ' ' + interim).trim());
      clearTimeout(silence);
      silence = setTimeout(() => { try { rec.stop(); } catch { /* stopped */ } }, interim ? silenceMs + 700 : silenceMs);
    };
    // Other readings of the sentence: swap one segment for each of its alternatives.
    const alternatives = () => {
      const top = segments.map((s) => s[0]);
      const out = [top.join(' ')];
      segments.forEach((s, i) => s.slice(1).forEach((alt) => out.push(top.map((t, j) => (j === i ? alt : t)).join(' '))));
      return [...new Set(out.map((t) => t.replace(/\s+/g, ' ').trim()).filter(Boolean))].slice(0, 8);
    };
    const cleanup = () => { clearTimeout(silence); clearTimeout(hardStop); recorder?.stop(); };
    rec.onerror = (ev) => {
      if (settled) return;
      if (ev.error === 'no-speech' && finalText.trim()) return; // we already have words; onend resolves
      settled = true;
      cleanup();
      const e = new Error(ev.error || 'speech error');
      e.code = ev.error === 'service-not-allowed' ? 'not-allowed' : ev.error;
      reject(e);
    };
    rec.onend = () => {
      if (settled) return;
      settled = true;
      cleanup();
      if (finalText.trim()) { promise.alternatives = alternatives(); resolve(finalText.replace(/\s+/g, ' ').trim()); }
      else { const e = new Error('no speech'); e.code = 'no-speech'; reject(e); }
    };
    try { rec.start(); } catch (err) { settled = true; cleanup(); err.code = 'busy'; reject(err); }
  });
  promise.recording = recorder ? recorder.done : Promise.resolve(null);
  promise.stop = () => { try { rec?.stop(); } catch { /* already stopped */ } };
  promise.abort = () => { try { rec?.abort(); } catch { /* already stopped */ } recorder?.stop(); };
  return promise;
}

/* ------------------------------ cloud speech-to-text ------------------------------ */

/** Send a recording to the server's /api/stt. Returns the text, or null on any failure. */
export async function cloudTranscribe(url, recording, { lang = 'hi-IN', names = [], timeoutMs = 9000 } = {}) {
  if (!url || !recording?.voiced || recording.blob.size < 1500) return null;
  try {
    const res = await fetch(url, {
      method: 'POST', body: recording.blob, signal: AbortSignal.timeout(timeoutMs),
      headers: { 'Content-Type': recording.mime, 'x-lang': lang, 'x-duration-ms': String(Math.min(recording.ms, 20000)),
        'x-names': encodeURIComponent(names.slice(0, 60).join(',')) },
    });
    if (!res.ok) return null;
    const j = await res.json();
    return String(j.text || '').trim() || null;
  } catch { return null; }
}

/* ------------------------------ speaking ------------------------------ */

let voices = [];
function loadVoices() { voices = globalThis.speechSynthesis?.getVoices() || []; }
if (canSpeak()) { loadVoices(); globalThis.speechSynthesis.onvoiceschanged = loadVoices; }

function pickVoice(lang) {
  const want = lang === 'mr-IN' ? ['mr-IN', 'hi-IN', 'en-IN'] : lang === 'en-IN' ? ['en-IN', 'hi-IN'] : ['hi-IN', 'en-IN'];
  for (const l of want) {
    const v = voices.find((x) => x.lang?.replace('_', '-') === l);
    if (v) return v;
  }
  return null;
}

/** Does this phone have its own voice for the language? (If not, Hindi comes out in an English accent.) */
export function hasLocalVoice(lang = 'hi-IN') {
  if (!canSpeak()) return false;
  const base = lang === 'en-IN' ? ['en-IN', 'hi-IN'] : ['hi-IN', 'mr-IN'];
  return voices.some((v) => base.includes(v.lang?.replace('_', '-')));
}

const cloud = { url: null, audio: null, clips: new Map() };
/** Point speaking at the server's /api/tts (null turns the cloud voice off). */
export function setCloudVoice(url) { cloud.url = url || null; }

function speakLocal(text, lang) {
  return new Promise((resolve) => {
    if (!canSpeak() || !text) { resolve(); return; }
    const s = globalThis.speechSynthesis;
    s.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const v = pickVoice(lang);
    if (v) { u.voice = v; u.lang = v.lang; } else u.lang = lang;
    u.rate = 0.98;
    let done = false;
    const finish = () => { if (!done) { done = true; resolve(); } };
    u.onend = finish;
    u.onerror = finish;
    // Some browsers never fire onend; don't hang the voice loop.
    setTimeout(finish, Math.min(15000, 1500 + text.length * 90));
    s.speak(u);
  });
}

async function speakCloud(text, lang) {
  const key = `${lang}|${text}`;
  let url = cloud.clips.get(key);
  if (!url) {
    const res = await fetch(cloud.url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, lang }), signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`tts ${res.status}`);
    url = URL.createObjectURL(await res.blob());
    cloud.clips.set(key, url); // replies like "Sahi hai?" repeat a lot: play them from memory
    if (cloud.clips.size > 60) { const [k, u] = cloud.clips.entries().next().value; URL.revokeObjectURL(u); cloud.clips.delete(k); }
  }
  await new Promise((resolve, reject) => {
    const a = new Audio(url);
    cloud.audio = a;
    a.onended = resolve;
    a.onerror = () => reject(new Error('play failed'));
    a.play().catch(reject);
    setTimeout(resolve, Math.min(20000, 2000 + text.length * 110));
  });
}

/**
 * Speak text; resolves when done. cloud: 'never' | 'auto' (only if the phone has no voice for the
 * language) | 'prefer' (use the cloud voice when it is set up, e.g. the morning briefing).
 * Any cloud failure falls back to the phone's voice.
 */
export async function speak(text, lang = 'hi-IN', { cloud: mode = 'auto' } = {}) {
  if (!text) return;
  stopSpeaking();
  const useCloud = cloud.url && (mode === 'prefer' || (mode === 'auto' && !hasLocalVoice(lang)));
  if (useCloud) {
    try { await speakCloud(text, lang); return; } catch { /* fall back to the phone voice */ }
  }
  await speakLocal(text, lang);
}

export const stopSpeaking = () => {
  try { globalThis.speechSynthesis?.cancel(); } catch { /* ignore */ }
  try { if (cloud.audio) { cloud.audio.pause(); cloud.audio = null; } } catch { /* ignore */ }
};
