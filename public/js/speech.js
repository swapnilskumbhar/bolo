// Voice in and voice out, hybrid plan:
//  - Hearing: Chrome's free speech recognition (Web Speech API) first. While it listens we also
//    record the audio, so if Chrome fails or the app is unsure, the same audio can go to a paid
//    cloud model without asking the shopkeeper to repeat.
//  - Speaking: the phone's own voice (free). A cloud voice only when asked for (the morning
//    briefing) or when the phone has no voice for the language.

import { mergePieces } from './parser.js';

const Rec = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;

// Inside the Android app (Capacitor, ../native), hearing and speaking use Android's own engines,
// which can work without internet when the phone has the language pack. The website is unchanged.
const CAP = globalThis.Capacitor;
export const isNative = () => !!CAP?.isNativePlatform?.();
const NativeSR = isNative() ? CAP.registerPlugin('SpeechRecognition') : null;
const NativeTTS = isNative() ? CAP.registerPlugin('TextToSpeech') : null;

export const canListen = () => !!NativeSR || !!Rec;
// iPhone/iPad Safari: recognition is less reliable (continuous mode repeats words, and after a stop
// or abort it sometimes never fires onend). We guard against both below.
const NAV = globalThis.navigator || {};
const IOS = /iP(hone|ad|od)/.test(NAV.userAgent || '') || (NAV.platform === 'MacIntel' && NAV.maxTouchPoints > 1);
export const isIOS = () => IOS;

/* Debug log: open the app with ?debug to see what the mic and voice are doing, on the phone itself. */
const DEBUG = /[?&]debug\b/.test(globalThis.location?.search || '');
const t0dbg = Date.now();
// iPhone test switches: ?nospeak (no voice read-back at all), ?onerec (reuse one recognizer).
const FLAG = (k) => new RegExp('[?&]' + k + '(=|&|$)').test(globalThis.location?.search || '');
const NOSPEAK = FLAG('nospeak');
const ONEREC = FLAG('onerec');
let sharedRec = null;
export function dbg(msg) {
  if (!DEBUG) return;
  const line = ((Date.now() - t0dbg) / 1000).toFixed(1) + 's ' + msg;
  const box = globalThis.document?.getElementById('dbg');
  if (box) { box.textContent = (line + '\n' + box.textContent).slice(0, 4000); }
}
export const canSpeak = () => !!NativeTTS || 'speechSynthesis' in globalThis;
// In the Android app the recognizer owns the mic, so no parallel recording for the cloud.
export const canRecord = () => !NativeSR && !!(globalThis.MediaRecorder && globalThis.navigator?.mediaDevices?.getUserMedia);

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
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1, sampleRate: 16000 } }); } catch { return null; }
    const mime = MIME.find((m) => MediaRecorder.isTypeSupported?.(m)) || '';
    let rec;
    try { rec = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 16000 } : undefined); } catch { stream.getTracks().forEach((t) => t.stop()); return null; }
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
// quickStop(text) may return a shorter wait (ms) for what was heard so far: a plain "haan" needs no
// 1.5 s of silence before Bolo acts. Without it, the usual silence rule applies.
/**
 * listenOnce for the Android app: Android's SpeechRecognizer through the Capacitor plugin.
 * Same promise shape as the web version (resolves the text, .alternatives, .stop(), .abort()).
 * The plugin reports live text as "partialResults"; the final words come just after it says
 * "stopped", so we wait a moment for them before finishing.
 */
function listenNative({ lang, onInterim, onStart, silenceMs, maxMs, quickStop }) {
  let stopNow = () => {}, abortNow = () => {};
  const promise = new Promise((resolve, reject) => {
    let heard = '', alts = [], settled = false, silence = null, grace = null, ended = false;
    const handles = [];
    const cleanup = () => { clearTimeout(silence); clearTimeout(hard); clearTimeout(grace); handles.forEach((h) => h?.remove?.()); };
    const finish = (code) => {
      if (settled) return;
      settled = true;
      cleanup();
      dbg('native mic: done "' + heard + '"' + (code ? ' ' + code : ''));
      if (!code && heard.trim()) { promise.alternatives = alts; resolve(heard.trim()); return; }
      const e = new Error(code || 'no speech'); e.code = code || 'no-speech'; reject(e);
    };
    const endSoon = (ms) => { clearTimeout(grace); grace = setTimeout(() => finish(), ms); };
    stopNow = () => { ended = true; NativeSR.stop().catch(() => {}); endSoon(900); };
    abortNow = () => { NativeSR.stop().catch(() => {}); finish('aborted'); };
    const hard = setTimeout(stopNow, maxMs);
    (async () => {
      try {
        const perm = await NativeSR.checkPermissions();
        if (perm.speechRecognition !== 'granted' && (await NativeSR.requestPermissions()).speechRecognition !== 'granted') return finish('not-allowed');
        handles.push(await NativeSR.addListener('partialResults', (d) => {
          const m = (d?.matches || []).filter(Boolean);
          if (!m.length || settled) return;
          heard = mergePieces([m[0]]); alts = m; onInterim(heard);
          if (ended) return endSoon(150); // the final words, after the recognizer stopped
          clearTimeout(silence);
          silence = setTimeout(stopNow, quickStop?.(heard) ?? silenceMs);
        }));
        handles.push(await NativeSR.addListener('listeningState', (d) => {
          if (d?.status === 'started') onStart();
          if (d?.status === 'stopped') { ended = true; endSoon(900); }
        }));
        await NativeSR.start({ language: lang, maxResults: 4, partialResults: true, popup: false });
        dbg('native mic: started ' + lang);
      } catch (err) {
        const msg = String(err?.message || err);
        dbg('native mic: error ' + msg);
        finish(/permission/i.test(msg) ? 'not-allowed' : 'busy');
      }
    })();
  });
  promise.recording = Promise.resolve(null);
  promise.stop = () => stopNow();
  promise.abort = () => abortNow();
  return promise;
}

export function listenOnce({ lang = 'hi-IN', onInterim = () => {}, onStart = () => {}, silenceMs = 1500, maxMs = 20000, record = false, quickStop = null } = {}) {
  if (NativeSR) return listenNative({ lang, onInterim, onStart, silenceMs, maxMs, quickStop });
  let rec;
  let stopNow = () => {}, abortNow = () => {};
  const recorder = record ? startRecorder({ maxMs: maxMs + 1000 }) : null;
  const promise = new Promise((resolve, reject) => {
    if (!Rec) { const e = new Error('Speech recognition not supported'); e.code = 'unsupported'; recorder?.stop(); reject(e); return; }
    rec = IOS && ONEREC ? (sharedRec ||= new Rec()) : new Rec();
    rec.lang = lang;
    rec.interimResults = true;
    // Keep listening through short pauses ("Aaj 4500 ki bikri… 3000 cash…"); we stop
    // ourselves after `silenceMs` of quiet once something has been heard.
    rec.continuous = !IOS; // Safari's continuous mode repeats words; one phrase at a time there
    rec.maxAlternatives = 4;
    let finalText = '';
    let interimText = ''; // words already on screen that Chrome has not made final yet
    let segments = []; // final segments, each a list of alternative transcripts
    let settled = false;
    let silence = null;
    let started = false, endGuard = null;
    // If the browser never says it ended (seen on iPhone), end it ourselves so the mic never stays stuck.
    stopNow = () => { try { rec.stop(); } catch { /* stopped */ } if (!endGuard) endGuard = setTimeout(() => finish(null), 1200); };
    abortNow = () => {
      try { rec.abort(); } catch { /* stopped */ }
      setTimeout(() => { if (settled) return; settled = true; cleanup(); const e = new Error('aborted'); e.code = 'aborted'; reject(e); }, 800);
    };
    const hardStop = setTimeout(stopNow, maxMs);
    // Started but never came alive (mic busy, or Safari refused a start without a tap).
    const startGuard = setTimeout(() => {
      if (started || settled) return;
      dbg('mic: never started (5s guard)');
      settled = true; cleanup();
      try { rec.abort(); } catch { /* stopped */ }
      const e = new Error('recognition did not start'); e.code = 'busy'; reject(e);
    }, 5000);
    rec.onstart = () => { started = true; clearTimeout(startGuard); dbg('mic: started'); onStart(); };
    rec.onresult = (ev) => {
      let interim = '';
      segments = [];
      for (let i = 0; i < ev.results.length; i++) {
        const r = ev.results[i];
        if (r.isFinal) segments.push(Array.from(r, (a) => a.transcript));
        else interim += ' ' + r[0].transcript;
      }
      // Android can resend earlier words in every piece; mergePieces keeps each word once.
      finalText = mergePieces(segments.map((s) => s[0]));
      interimText = interim.trim();
      const heard = mergePieces([finalText, interimText]);
      onInterim(heard);
      clearTimeout(silence);
      const quick = quickStop?.(heard);
      silence = setTimeout(stopNow, quick ?? (interim ? silenceMs + 700 : silenceMs));
    };
    // Other readings of the sentence: swap one segment for each of its alternatives.
    const alternatives = () => {
      const top = segments.map((s) => s[0]);
      const out = [mergePieces(top)];
      segments.forEach((s, i) => s.slice(1).forEach((alt) => out.push(mergePieces(top.map((t, j) => (j === i ? alt : t))))));
      return [...new Set(out.map((t) => t.replace(/\s+/g, ' ').trim()).filter(Boolean))].slice(0, 8);
    };
    const cleanup = () => { clearTimeout(silence); clearTimeout(hardStop); clearTimeout(startGuard); clearTimeout(endGuard); recorder?.stop(); };
    rec.onerror = (ev) => {
      dbg('mic: error ' + ev.error + (settled ? ' (ignored)' : ''));
      if (settled) return;
      if (ev.error === 'no-speech' && (finalText.trim() || interimText.trim())) return; // we already have words; onend resolves
      settled = true;
      cleanup();
      const e = new Error(ev.error || 'speech error');
      e.code = ev.error === 'service-not-allowed' ? 'not-allowed' : ev.error;
      reject(e);
    };
    function finish(ev) {
      dbg('mic: ' + (ev ? 'onend' : 'end forced by guard') + (settled ? ' (ignored)' : '') + ' text="' + finalText.trim() + '"');
      if (settled) return;
      settled = true;
      cleanup();
      // iPhone can keep the mic open after onend, which mutes our voice and starves the next listen.
      if (IOS && !ONEREC) { try { rec.abort(); } catch { /* already closed */ } }
      // Stopped before Chrome made the last words final (a pause inside a phone number, or a quick
      // "haan"): keep what was already on screen instead of saying "Kuch sunai nahi diya".
      if (interimText.trim()) { finalText = mergePieces([finalText, interimText]); segments.push([interimText]); }
      if (finalText.trim()) { promise.alternatives = alternatives(); resolve(finalText.replace(/\s+/g, ' ').trim()); }
      else { const e = new Error('no speech'); e.code = 'no-speech'; reject(e); }
    }
    rec.onend = finish;
    dbg('mic: start() lang=' + lang + ' continuous=' + rec.continuous);
    try { rec.start(); } catch (err) { dbg('mic: start() threw ' + err.message); settled = true; cleanup(); err.code = 'busy'; reject(err); }
  });
  promise.recording = recorder ? recorder.done : Promise.resolve(null);
  promise.stop = () => stopNow();
  promise.abort = () => { abortNow(); recorder?.stop(); };
  return promise;
}

/* ------------------------------ paying for less audio ------------------------------ */

/**
 * Cloud speech is billed per second of audio. Cut the silence before and after the words,
 * shorten long pauses in the middle to 0.3 s, and send 16 kHz mono (all speech models need).
 * Returns a new recording { blob (WAV), mime, ms, voiced, originalMs }, or null if no speech is left.
 * Pure array work in `trimSilence`, so it is tested in Node.
 */
export function trimSilence(samples, rate, { frameMs = 20, padMs = 150, maxGapMs = 300 } = {}) {
  const frame = Math.max(1, Math.round((rate * frameMs) / 1000));
  const n = Math.ceil(samples.length / frame);
  const rms = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    const end = Math.min(samples.length, (i + 1) * frame);
    for (let j = i * frame; j < end; j++) sum += samples[j] * samples[j];
    rms[i] = Math.sqrt(sum / Math.max(1, end - i * frame));
  }
  const sorted = Array.from(rms).sort((a, b) => a - b);
  const floor = sorted[Math.floor(sorted.length * 0.2)] || 0; // quietest fifth = room noise
  const thr = Math.max(0.012, floor * 2.5);
  const loud = Array.from(rms, (v) => v > thr);
  // Keep a little padding around speech so word starts and ends are not clipped.
  const pad = Math.round(padMs / frameMs);
  const keep = loud.map((_, i) => loud.slice(Math.max(0, i - pad), i + pad + 1).some(Boolean));
  if (!keep.some(Boolean)) return null;
  const maxGap = Math.round(maxGapMs / frameMs);
  const first = keep.indexOf(true), last = keep.lastIndexOf(true);
  const out = [];
  let gap = 0;
  for (let i = first; i <= last; i++) {
    if (keep[i]) gap = 0; else if (++gap > maxGap) continue; // long pause: keep only its first 0.3 s
    out.push(samples.subarray(i * frame, Math.min(samples.length, (i + 1) * frame)));
  }
  const total = out.reduce((a, c) => a + c.length, 0);
  const res = new Float32Array(total);
  let o = 0;
  for (const c of out) { res.set(c, o); o += c.length; }
  return res;
}

/** 16-bit PCM WAV from mono samples. */
export function wavBytes(samples, rate) {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const w = (o, str) => { for (let i = 0; i < str.length; i++) v.setUint8(o + i, str.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i])) * 0x7fff, true);
  return new Uint8Array(buf);
}

export async function compactRecording(recording) {
  const AC = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
  if (!recording?.blob || !AC) return recording;
  try {
    const RATE = 16000;
    const decoded = await new AC(1, 1, RATE).decodeAudioData(await recording.blob.arrayBuffer());
    // Mix down and resample to 16 kHz mono.
    const off = new AC(1, Math.ceil(decoded.duration * RATE), RATE);
    const src = off.createBufferSource();
    src.buffer = decoded;
    src.connect(off.destination);
    src.start();
    const mono = (await off.startRendering()).getChannelData(0);
    const trimmed = trimSilence(mono, RATE);
    if (!trimmed || trimmed.length < RATE * 0.25) return null; // under a quarter second of speech: nothing to send
    return { blob: new Blob([wavBytes(trimmed, RATE)], { type: 'audio/wav' }), mime: 'audio/wav', ms: Math.round((trimmed.length / RATE) * 1000), voiced: true, originalMs: recording.ms };
  } catch {
    return recording; // could not decode here: send it as it is
  }
}

/* ------------------------------ cloud speech-to-text ------------------------------ */

/** Send a recording to the server's /api/stt. Returns the text, or null on any failure. */
export async function cloudTranscribe(url, recording, { lang = 'hi-IN', names = [], timeoutMs = 9000 } = {}) {
  if (!url || !recording?.voiced || recording.blob.size < 1500) return null;
  recording = await compactRecording(recording); // pay only for the seconds with speech in them
  if (!recording) return null;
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

/**
 * iPhone Safari stays silent unless the first speech starts inside a tap. Call this from the first
 * tap: it speaks nothing (volume 0) and plays a silent clip, which unlocks both voices for the page.
 */
let voiceWorked = false, unlockTries = 0;
export function unlockAudio(ev) {
  if (voiceWorked || unlockTries >= 20) return;
  unlockTries++;
  dbg('voice: unlock on ' + (ev?.type || '?'));
  try {
    if (canSpeak()) {
      const u = new SpeechSynthesisUtterance(' ');
      u.volume = 0;
      globalThis.speechSynthesis.speak(u);
    }
  } catch { /* ignore */ }
  try {
    const a = new Audio('data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=');
    a.play().catch(() => {});
  } catch { /* ignore */ }
}

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

async function speakLocal(text, lang) {
  if (!canSpeak() || !text) return;
  const s = globalThis.speechSynthesis;
  // Safari drops an utterance queued right after cancel(), and right after the mic closes the
  // iPhone is still switching from recording to playback. Give it a moment.
  if (IOS) { if (s.speaking || s.pending) { s.cancel(); await pause(120); } await pause(500); loadVoices(); }
  else s.cancel();
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text);
    const v = pickVoice(lang);
    if (v) { u.voice = v; u.lang = v.lang; } else u.lang = lang;
    u.rate = 0.98;
    let done = false;
    const finish = () => { if (!done) { done = true; resolve(); } };
    u.onstart = () => { voiceWorked = true; dbg('voice: playing'); };
    u.onend = () => { dbg('voice: ended'); finish(); };
    u.onerror = (e) => { dbg('voice: error ' + (e?.error || '')); finish(); };
    // Some browsers never fire onend; don't hang the voice loop.
    setTimeout(() => { if (!done) dbg('voice: no end event, timed out'); finish(); }, Math.min(15000, 1500 + text.length * 90));
    dbg('voice: speak "' + text.slice(0, 30) + '" voice=' + (v ? v.name : 'none') + ' voices=' + voices.length + ' speaking=' + s.speaking + ' paused=' + s.paused);
    if (s.paused) s.resume(); // iPhone can leave the queue paused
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
  if (NOSPEAK) { dbg('voice: skipped (?nospeak)'); return; }
  stopSpeaking();
  // Android app: the phone's own text-to-speech engine (works offline with the Hindi voice installed).
  if (NativeTTS) {
    try { dbg('voice: native "' + text.slice(0, 30) + '"'); await NativeTTS.speak({ text, lang, rate: 1.0, pitch: 1.0, volume: 1.0, category: 'playback' }); return; }
    catch (e) { dbg('voice: native failed ' + (e?.message || e)); return; }
  }
  const useCloud = cloud.url && (mode === 'prefer' || (mode === 'auto' && !hasLocalVoice(lang)));
  if (useCloud) {
    try { dbg('voice: cloud "' + text.slice(0, 30) + '"'); await speakCloud(text, lang); dbg('voice: cloud done'); return; } catch (e) { dbg('voice: cloud failed ' + e.message); }
  }
  await speakLocal(text, lang);
}

export const stopSpeaking = () => {
  try { NativeTTS?.stop().catch(() => {}); } catch { /* ignore */ }
  try { globalThis.speechSynthesis?.cancel(); } catch { /* ignore */ }
  try { if (cloud.audio) { cloud.audio.pause(); cloud.audio = null; } } catch { /* ignore */ }
};
