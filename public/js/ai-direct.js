// The "Bolo AI" app only: asks OpenAI straight from the phone, with the key kept on the phone.
// The normal Bolo app has no bolo-ai.json and no internet permission, so none of this runs there.
import { SYSTEM, SCHEMA, userText } from './ai-prompt.js';

const KEY = 'bolo.ai.key';
export const MODEL = 'gpt-6-luna';
const TIMEOUT = 7000; // then the rules carry on alone

/** Is this the Bolo AI app? Its build adds bolo-ai.json. */
export async function isAiApp() {
  try { return (await (await fetch('bolo-ai.json')).json()).ai === true; } catch { return false; }
}
export const hasKey = (storage) => !!storage.getItem(KEY);
export function setKey(storage, key) { if (key) storage.setItem(KEY, key.trim()); else storage.removeItem(KEY); }

/** One sentence -> the AI's reading of it, or null (no key, no internet, too slow, or an error). */
export async function askOpenAI(storage, { text, book, customers }) {
  const key = storage.getItem(KEY);
  if (!key || navigator.onLine === false) return null;
  const t0 = Date.now();
  try {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST', signal: AbortSignal.timeout(TIMEOUT),
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model: MODEL, reasoning_effort: 'none',
        messages: [{ role: 'user', content: `${SYSTEM}\n\n${userText({ text: text.slice(0, 500), book, customers: customers.slice(0, 200) })}` }],
        response_format: { type: 'json_schema', json_schema: { name: 'bolo_entry', strict: true, schema: SCHEMA } },
      }),
    });
    if (!res.ok) { console.warn('AI', res.status); return null; }
    const out = JSON.parse((await res.json()).choices?.[0]?.message?.content || 'null');
    console.log('AI answered in', Date.now() - t0, 'ms');
    return out;
  } catch (e) { console.warn('AI', e?.name); return null; }
}
