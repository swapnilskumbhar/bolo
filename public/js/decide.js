// What Bolo does with one parsed sentence, as a pure function.
// It mirrors route() / needQuestion() / doCustomer() / doFix() in app.js, without the screen, the speech or the ledger,
// so the benchmark (scripts/benchmark.js) can score the app's real decision path in Node.
// app.js does not import this file yet; if it ever does, route() can call decide() and switch on action.type.

export const MONEY_INTENTS = ['sale', 'purchase', 'credit_given', 'payment_received', 'expense', 'income', 'cash_out', 'cash_in'];
export const isMoney = (i) => MONEY_INTENTS.includes(i);

/** Same rules as needQuestion() in app.js. */
export function needQuestion(e) {
  if (e.candidates?.length) {
    const first = e.candidates[0].name.split(' ')[0];
    const rest = e.candidates.map((c) => c.name.split(' ').slice(1).join(' ') || c.name);
    return { type: 'choose_person', text: `Kaunse ${first}? ${rest.join(' ya ')}?`, options: e.candidates.map((c) => c.name) };
  }
  if (!isMoney(e.intent)) {
    if (e.person && e.amount != null) return { type: 'direction', text: 'Aapne diye ya aapko mile?', options: ['Udhaar diya', 'Paise mile'] };
    return null;
  }
  if ((e.intent === 'credit_given' || e.intent === 'payment_received') && !e.person) {
    return { type: 'person', text: e.intent === 'credit_given' ? 'Kisko udhaar diya? Naam boliye.' : 'Kisse paise mile? Naam boliye.' };
  }
  if (e.amount == null) return { type: 'amount', text: 'Kitne rupaye?' };
  return null;
}

const ask = (r, q) => ({
  action: {
    type: 'ask', question: q.type, intent: isMoney(r.intent) ? r.intent : null, amount: r.amount ?? null,
    person: r.person?.name || null, candidates: r.candidates ? r.candidates.map((c) => c.name) : null,
  },
  response: { kind: 'ask', question: q.type, text: q.text },
});

/**
 * One parsed sentence -> { action, response }.
 * action.type: save | cash_out | cash_in | opening | cash_count | answer_query | customer_op | fix_entry | undo | backup | remind | ask | not_understood
 * response.kind: confirm (read back, waits for "haan") | ask (follow-up question) | answer (shows/speaks a result) | done (acts at once) | not_understood
 */
export function decide(r) {
  const withCandidates = () => (r.candidates?.length ? ask(r, needQuestion(r)) : null);
  switch (r.intent) {
    case 'undo': return { action: { type: 'undo' }, response: { kind: 'done' } };
    case 'query': return withCandidates() || {
      action: { type: 'answer_query', query: r.query?.type || 'today', period: r.query?.period || 'today', category: r.query?.category ?? null,
        days: r.query?.days ?? null, person: r.person?.name || null },
      response: { kind: 'answer' },
    };
    case 'remind': return withCandidates() || {
      action: { type: 'remind', person: r.person?.name || null, all: !!r.query?.all }, response: { kind: 'answer' },
    };
    case 'cash_count': return { action: { type: 'cash_count', amount: r.amount }, response: { kind: 'answer' } };
    case 'opening': return { action: { type: 'opening', amount: r.amount }, response: { kind: 'done' } };
    case 'backup': return { action: { type: 'backup' }, response: { kind: 'answer' } };
    case 'fix': {
      const c = withCandidates();
      if (c) return c;
      const f = r.fix || {};
      const action = { type: 'fix_entry', op: f.op, oldAmount: f.oldAmount ?? null, newAmount: f.newAmount ?? null, person: r.person?.name || null, last: !!f.last };
      // doFix(): a name that is not in the khata -> "X naam ka khata nahi mila".
      return { action, response: { kind: r.person && !r.person.id ? 'answer' : 'confirm' } };
    }
    case 'customer': {
      const c = withCandidates();
      if (c) return c;
      // Same op resolution as doCustomer().
      let op = r.customer?.op;
      const p = r.person;
      const phone = r.customer?.phone || null;
      let kind = 'confirm';
      if (op === 'show') kind = 'answer';
      if (op === 'add' && !p?.name) kind = 'ask'; // opens the form: "Naye grahak ka naam boliye"
      if (op === 'add' && p?.id) { if (!phone) { op = 'show'; kind = 'answer'; } else op = 'phone'; }
      if (op === 'phone' && !p?.id) op = 'add';
      if (op === 'delete' && !p?.id) kind = 'answer';
      return { action: { type: 'customer_op', op, person: p?.name || null, phone }, response: { kind } };
    }
    default: break;
  }
  const q = needQuestion(r);
  if (q) return ask(r, q);
  if (!isMoney(r.intent)) return { action: { type: 'not_understood' }, response: { kind: 'not_understood' } };
  if (r.intent === 'cash_out' || r.intent === 'cash_in') return { action: { type: r.intent, amount: r.amount }, response: { kind: 'confirm' } };
  return {
    action: {
      type: 'save', intent: r.intent, amount: r.amount, person: r.person?.name || null, mode: r.mode || null,
      splits: r.splits ? r.splits.map((s) => ({ mode: s.mode, amount: s.amount })) : null, category: r.category || null,
    },
    response: { kind: 'confirm' },
  };
}
