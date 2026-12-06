// When to pay for the cloud. Pure functions, so the rules are tested in Node.

/** How well the parser understood one reading of a sentence. Higher is better. */
export function score(r) {
  if (!r) return -1;
  return r.confidence + (r.person?.id ? 0.15 : 0) + (r.candidates?.length ? 0.1 : 0) - (r.person?.isNew ? 0.05 : 0) + (r.intent === 'unclear' ? -0.3 : 0);
}

/**
 * Should this sentence also go to cloud speech-to-text? Only when Chrome's reading looks wrong:
 * nothing understood, a missing amount/name/direction (often a misheard word), or a money entry
 * naming someone who is not a customer yet (often a misheard customer name).
 */
export function needsCloud(r) {
  if (!r) return true;
  if (r.intent === 'unclear') return true;
  if (r.question && ['amount', 'person', 'direction'].includes(r.question.type)) return true;
  if (r.person?.isNew && ['credit_given', 'payment_received', 'fix'].includes(r.intent)) return true;
  return r.confidence < 0.6;
}

/** Per-device daily cap on cloud calls, kept in localStorage. Returns { ok, used }. */
export function takeCloudCredit(storage, kind, limit, now = Date.now()) {
  const day = new Date(now).toISOString().slice(0, 10);
  const key = `bolo.cloud.${kind}`;
  let x;
  try { x = JSON.parse(storage?.getItem(key) || 'null'); } catch { x = null; }
  if (!x || x.day !== day) x = { day, used: 0 };
  if (x.used >= limit) return { ok: false, used: x.used };
  x.used++;
  try { storage?.setItem(key, JSON.stringify(x)); } catch { /* private mode */ }
  return { ok: true, used: x.used };
}

/** Calls left today for this phone (does not use one up). */
export function cloudCreditLeft(storage, kind, limit, now = Date.now()) {
  const day = new Date(now).toISOString().slice(0, 10);
  let x;
  try { x = JSON.parse(storage?.getItem(`bolo.cloud.${kind}`) || 'null'); } catch { x = null; }
  return Math.max(0, limit - (x?.day === day ? x.used : 0));
}
