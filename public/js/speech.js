// Voice in (Web Speech API) and voice out (speechSynthesis). Both are built into
// Chrome on Android and desktop, so no key or paid service is needed.

const Rec = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;

export const canListen = () => !!Rec;
export const canSpeak = () => 'speechSynthesis' in globalThis;

/**
 * Listen once. Calls onInterim(text) while the user talks and resolves with the
 * final text. Rejects with an Error whose .code is no-speech | not-allowed | network | aborted | unsupported.
 */
export function listenOnce({ lang = 'hi-IN', onInterim = () => {}, onStart = () => {}, silenceMs = 1500, maxMs = 20000 } = {}) {
  let rec;
  let promise;
  promise = new Promise((resolve, reject) => {
    if (!Rec) { const e = new Error('Speech recognition not supported'); e.code = 'unsupported'; reject(e); return; }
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
    const cleanup = () => { clearTimeout(silence); clearTimeout(hardStop); };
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
    rec.onerror = (ev) => {
      if (settled) return;
      settled = true;
      const e = new Error(ev.error || 'speech error');
      e.code = ev.error === 'service-not-allowed' ? 'not-allowed' : ev.error;
      reject(e);
    };
    rec.onend = () => {
      if (settled) return;
      settled = true;
      if (finalText.trim()) resolve(finalText.trim());
      else { const e = new Error('no speech'); e.code = 'no-speech'; reject(e); }
    };
    try { rec.start(); } catch (err) { settled = true; err.code = 'busy'; reject(err); }
  });
  promise.stop = () => { try { rec?.stop(); } catch { /* already stopped */ } };
  promise.abort = () => { try { rec?.abort(); } catch { /* already stopped */ } };
  return promise;
}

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

/** Speak text; resolves when done (or right away if speech output is unavailable). */
export function speak(text, lang = 'hi-IN') {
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

export const stopSpeaking = () => { try { globalThis.speechSynthesis?.cancel(); } catch { /* ignore */ } };
