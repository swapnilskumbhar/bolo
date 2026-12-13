// The parchi as a picture on screen and a one-page PDF to share. Made on the phone, no library, no internet.

/** A one-page PDF around one JPEG. `jpeg` is a Uint8Array; w and h are the picture's size in pixels. */
export function jpegPdf(jpeg, w, h, pageWidth = 360) {
  const enc = new TextEncoder();
  const pw = pageWidth, ph = Math.round((pageWidth * h) / w);
  const parts = [], offsets = [];
  let size = 0;
  const put = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); size += b.length; };
  const obj = (n, body) => { offsets[n] = size; put(`${n} 0 obj\n`); body.forEach(put); put('\nendobj\n'); };
  const draw = `q ${pw} 0 0 ${ph} 0 0 cm /Im0 Do Q`;
  put('%PDF-1.4\n');
  obj(1, ['<< /Type /Catalog /Pages 2 0 R >>']);
  obj(2, ['<< /Type /Pages /Kids [3 0 R] /Count 1 >>']);
  obj(3, [`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`]);
  obj(4, [`<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`, jpeg, '\nendstream']);
  obj(5, [`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`]);
  const xref = size;
  put(`xref\n0 6\n0000000000 65535 f \n${[1, 2, 3, 4, 5].map((n) => `${String(offsets[n]).padStart(10, '0')} 00000 n \n`).join('')}`);
  put(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

/** Words cut into lines that fit. A single long word is cut too, so nothing runs off the paper. */
export function wrapText(text, fits) {
  const lines = [];
  let line = '';
  for (let word of String(text).split(/\s+/).filter(Boolean)) {
    if (line && fits(`${line} ${word}`)) { line += ` ${word}`; continue; }
    if (line) lines.push(line);
    while (!fits(word) && [...word].length > 1) {
      let n = [...word].length - 1;
      while (n > 1 && !fits([...word].slice(0, n).join(''))) n--;
      lines.push([...word].slice(0, n).join(''));
      word = [...word].slice(n).join('');
    }
    line = word;
  }
  if (line) lines.push(line);
  return lines;
}

/** p: { shop, name, when, label, amount, detail, after, given } -> a canvas, 1080 px wide. */
export function drawParchi(p) {
  const W = 1080, M = 80, FONT = 'system-ui, Roboto, "Noto Sans", "Noto Sans Devanagari", sans-serif';
  const cv = document.createElement('canvas');
  const g = cv.getContext('2d');
  const font = (size, bold) => { g.font = `${bold ? 700 : 400} ${size}px ${FONT}`; };
  const rows = []; // measured first, so the paper is as long as it needs to be
  let y = 0;
  const text = (t, size, { bold = false, color = '#1c2422', gap = 18 } = {}) => {
    font(size, bold);
    for (const line of wrapText(t, (s) => g.measureText(s).width <= W - 2 * M)) {
      y += Math.round(size * 1.25);
      rows.push({ line, size, bold, color, y });
    }
    y += gap;
  };
  const rule = () => { y += 22; rows.push({ rule: true, y }); y += 22; };
  y = 50;
  text(p.shop, 64, { bold: true, color: '#ffffff', gap: 4 });
  text('Parchi', 36, { color: '#d5efe4', gap: 40 });
  const head = y;
  y += 30;
  text(p.name, 56, { bold: true, gap: 4 });
  text(p.when, 36, { color: '#5d6b66' });
  rule();
  text(p.label, 42, { color: '#5d6b66', gap: 0 });
  text(p.amount, 120, { bold: true, color: p.given ? '#b42318' : '#0b6e4f' });
  if (p.detail) text(p.detail, 42);
  rule();
  text(p.after, 54, { bold: true });
  text('Koi galti ho toh bataiye. Dhanyavaad.', 36, { color: '#5d6b66', gap: 50 });
  cv.width = W; cv.height = y; // resizing clears the canvas, so it is painted after this
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, y);
  g.fillStyle = '#0b6e4f'; g.fillRect(0, 0, W, head);
  for (const r of rows) {
    if (r.rule) { g.fillStyle = '#d9e2de'; g.fillRect(M, r.y, W - 2 * M, 3); continue; }
    font(r.size, r.bold);
    g.fillStyle = r.color;
    g.fillText(r.line, M, r.y);
  }
  return cv;
}

/** The canvas as a PDF file. */
export function parchiPdf(cv) {
  const b64 = cv.toDataURL('image/jpeg', 0.92).split(',')[1];
  return new Blob([jpegPdf(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)), cv.width, cv.height)], { type: 'application/pdf' });
}
