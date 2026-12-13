// Puts the dataset viewer on the website (public/how/dataset.html) after a benchmark:  npm run publish:dataset
// Examples with a 10-digit number are left out: the numbers are random, but one could be somebody's.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const js = readFileSync(join(ROOT, 'docs', 'dataset-data.js'), 'utf8');
const data = JSON.parse(js.slice(js.indexOf('{'), js.lastIndexOf('}') + 1));
const number = (x) => /\d{10}/.test(JSON.stringify(x).replace(/(\d)[ -](?=\d)/g, '$1'));
const hard = JSON.parse(readFileSync(join(ROOT, 'dataset', 'stress-results.json'), 'utf8')); // npm run stress:bench
data.hard = { runAt: hard.runAt, seconds: hard.seconds, ...hard.scores };
const before = data.examples.length;
data.examples = data.examples.filter((r) => !number(r));
data.topFailures = data.topFailures.filter((r) => !number(r));
writeFileSync(join(ROOT, 'public', 'how', 'dataset-data.js'), `window.BOLO_DATA = ${JSON.stringify(data)};\n`);

let html = readFileSync(join(ROOT, 'docs', 'dataset.html'), 'utf8');
html = html.replace(/<body([^>]*)>/, '<body$1>\n<p style="margin:0;padding:12px 16px 0"><a href="index.html#dataset" style="color:#0b6e4f;font:650 15px system-ui,sans-serif;text-decoration:none">‹ Back to How it works</a></p>\n' +
  "<script>window.boloBack = function () { location.href = 'index.html'; return true; };</script>");
writeFileSync(join(ROOT, 'public', 'how', 'dataset.html'), html);
console.log(`${data.examples.length} examples published (${before - data.examples.length} with a phone number left out)`);
