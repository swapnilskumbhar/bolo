// Names the on-device recognizer can't hear, learned from corrections, and other fixes from a real phone's
// voice log (12 Dec 2026). The name in it has been changed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { misheardName, nameSpan, canLearn, applyLearned, fixHeard } from '../public/js/learn.js';
import { parse, splitEntries } from '../public/js/parser.js';
import { readCommand } from '../public/js/commands.js';
import { createStore } from '../public/js/store.js';

const customers = [{ id: 'm', name: 'Mukesh' }, { id: 'h', name: 'Harshita' }, { id: 's', name: 'Sunita' }];

test('a corrected name is found in what was heard', () => {
  assert.equal(misheardName('नया ग्राहक भरोसा था', 'नया ग्राहक Harshita', 'Harshita'), 'भरोसा था');
  assert.equal(misheardName('साक्षरता का पाँच सौ रुपये उधार है', 'Harshita का पाँच सौ रुपये उधार है', 'Harshita'), 'साक्षरता');
  assert.equal(misheardName('Mukesh ko 500 udhaar', 'Mukesh ko 600 udhaar', 'Mukesh'), null); // the amount was wrong, not the name
  assert.equal(nameSpan('हर सुविधा को पाँच सौ'), 'हर सुविधा');
  assert.equal(nameSpan('नया ग्राहक भरोसा था'), 'भरोसा था');
});

test('ordinary words and other customers are never learned as a name', () => {
  for (const p of ['पाँच सौ', 'चाय', 'खर्चा', 'उधार', 'Mukesh', 'खर्च होता', '500', 'Harshita']) assert.equal(canLearn(p, customers, 'h'), false, p);
  assert.equal(canLearn('भरोसा था', customers, 'h'), true);
});

test('learned names are put back, saved with the customer, and can be forgotten', () => {
  const s = createStore(null);
  s.clearAll();
  const { customer } = s.addCustomer('Harshita');
  s.learnName(customer.id, 'साक्षरता');
  const said = applyLearned('साक्षरता का पाँच सौ रुपये उधार है', s.customers());
  const r = parse(said, { customers: s.customers() });
  assert.deepEqual([r.intent, r.amount, r.person.id], ['credit_given', 500, customer.id]);
  assert.equal(applyLearned('मुझे भरोसा है', s.customers()), 'मुझे भरोसा है');
  s.forgetName(customer.id, 'साक्षरता');
  assert.equal(applyLearned('साक्षरता का', s.customers()), 'साक्षरता का');
});

test('several entries said without a pause stay apart, and a lost amount is asked for', () => {
  const parts = splitEntries('हर सुविधा को पक्ष रुपए उधार सुनीता को दो हज़ार रुपए उधार मुकेश को पाँच सौ रुपये उधार', { customers });
  assert.deepEqual(parts.map((p) => [p.result.person?.name, p.result.amount]), [['Har Suvidha', null], ['Sunita', 2000], ['Mukesh', 500]]);
});

test('questions and commands heard right but not understood before', () => {
  for (const t of ['मुकेश का हिसाब क्या है', 'मुकेश का सब क्या है', 'Sunita ka khata']) assert.equal(parse(t, { customers }).query?.type, 'person_balance', t);
  assert.notEqual(parse('Sunita ne pura hisaab kar diya', { customers }).intent, 'query');
  assert.equal(readCommand('कुल मिलाकर कितने ग्राहक हैं हमारे पास', { customers }).do, 'khata');
  assert.equal(fixHeard('मैया ग्राहक सुरेश'), 'नया ग्राहक सुरेश');
});

test('"parchi bhejo" as the phone writes it', () => {
  for (const t of ['मुकेश को पर भेजा था', 'जय को पर्ची बेचो', 'जय को पर्ची बेचा', 'मुकेश को पर अच्छी पेचों भी', 'रमेश पाटिल को पर भेजा', 'सुनीता को पर चेक भेज दो', 'सुनीता को पर बेच दो']) assert.match(fixHeard(t), /^\S+( \S+)? को पर्ची भेजो$/, t);
  for (const t of ['मुकेश को दो सौ भेजा', 'मुकेश को पैसे भेजा था', 'मुकेश को दो सौ रुपये पर भेजा', 'पेट्रोल पर दो सौ', 'मुकेश को माल बेचा']) assert.equal(fixHeard(t), t);
});

test('"hisaab" heard as "hissa"', () => {
  assert.equal(fixHeard('मुकेश का हिस्सा था'), 'मुकेश का हिसाब बताओ');
  assert.equal(fixHeard('मुकेश का हिस्सा पाँच सौ'), 'मुकेश का हिस्सा पाँच सौ');
});
