// What the AI model is told and the shape it must answer in. Used by server.js and by the Bolo AI app (ai-direct.js).
export const SYSTEM = `You turn one short spoken sentence from an Indian shop owner or household into a money-book entry.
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

export const SCHEMA = {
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

export const userText = ({ text, book, customers }) =>
  `Book: ${book === 'ghar' ? 'household spends' : 'shop'}\nKnown customers: ${customers.join(', ') || '(none)'}\nSentence: ${text}`;
