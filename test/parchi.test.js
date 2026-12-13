import test from 'node:test';
import assert from 'node:assert/strict';
import { jpegPdf, wrapText } from '../public/js/parchi.js';

test('the parchi PDF is well formed: every object is where the index says', () => {
  const jpeg = new Uint8Array([0xff, 0xd8, 0, 10, 200, 0xff, 0xd9]);
  const pdf = Buffer.from(jpegPdf(jpeg, 1080, 1200));
  const s = pdf.toString('latin1');
  assert.ok(s.startsWith('%PDF-1.4') && s.trimEnd().endsWith('%%EOF'));
  assert.ok(s.includes('/MediaBox [0 0 360 400]'));
  const at = Number(s.match(/startxref\n(\d+)/)[1]);
  assert.equal(s.slice(at, at + 4), 'xref');
  s.slice(at).match(/\d{10} 00000 n/g).forEach((l, i) => assert.ok(s.slice(Number(l.slice(0, 10))).startsWith(`${i + 1} 0 obj`)));
  assert.ok(pdf.includes(Buffer.from(jpeg)));
});

test('long names and shop names wrap, and no letter is lost', () => {
  const fits = (s) => s.length <= 10;
  assert.deepEqual(wrapText('Sharma Kirana Store', fits), ['Sharma', 'Kirana', 'Store']);
  const cut = wrapText('Venkatanarasimharajuvaripeta ji', fits);
  assert.ok(cut.every(fits));
  assert.equal(cut.join('').replace(/ /g, ''), 'Venkatanarasimharajuvaripetaji');
});
