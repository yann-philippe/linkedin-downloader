// pdf.js - générateur PDF autonome (texte sélectionnable, images JPEG, liens cliquables, pagination).
// Aucune dépendance. Polices standard Helvetica (WinAnsi). Testable sous Node.
(function (root) {
  'use strict';

  const W = 595, H = 842, ML = 50, MR = 545, TOP = 52, BOTTOM = 792;
  const BLUE = [10, 102, 194];

  // Largeurs Helvetica, codes 32..126 (1/1000 em)
  const HW = [
    278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
    556, 556, 556, 556, 556, 556, 556, 556, 556, 556,
    278, 278, 584, 584, 584, 556, 1015,
    667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611,
    278, 278, 278, 469, 556, 333,
    556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500,
    334, 260, 334, 584
  ];

  // Unicode -> code WinAnsi (zone 0x80-0x9F)
  const WIN = {
    0x20AC: 0x80, 0x201A: 0x82, 0x0192: 0x83, 0x201E: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87,
    0x02C6: 0x88, 0x2030: 0x89, 0x0160: 0x8A, 0x2039: 0x8B, 0x0152: 0x8C, 0x017D: 0x8E,
    0x2018: 0x91, 0x2019: 0x92, 0x201C: 0x93, 0x201D: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97,
    0x02DC: 0x98, 0x2122: 0x99, 0x0161: 0x9A, 0x203A: 0x9B, 0x0153: 0x9C, 0x017E: 0x9E, 0x0178: 0x9F
  };
  const SPECIAL_W = { 0x80: 556, 0x85: 1000, 0x8C: 1000, 0x91: 222, 0x92: 222, 0x93: 333, 0x94: 333, 0x95: 350, 0x96: 556, 0x97: 1000, 0x99: 1000, 0x9C: 944 };

  function toCode(cp) {
    if (cp === 10) return 10;
    if (cp >= 32 && cp <= 126) return cp;
    if (cp >= 0xA0 && cp <= 0xFF) return cp;
    return WIN[cp] !== undefined ? WIN[cp] : -1;
  }

  const wCache = new Map();
  function codeWidth(code) {
    let w = wCache.get(code);
    if (w !== undefined) return w;
    if (code >= 32 && code <= 126) w = HW[code - 32];
    else if (SPECIAL_W[code]) w = SPECIAL_W[code];
    else if (code >= 0xC0) {
      const base = String.fromCharCode(code).normalize('NFD').charCodeAt(0);
      w = (base >= 32 && base <= 126 && base !== code) ? HW[base - 32] : 556;
    } else w = 556;
    wCache.set(code, w);
    return w;
  }

  // Nettoie un texte : retire emojis/symboles non imprimables, garde la typographie WinAnsi.
  function sanitize(input) {
    const s = String(input == null ? '' : input)
      .replace(/[\u{1D400}-\u{1D7FF}]/gu, c => c.normalize('NFKC'))
      .replace(/[→⇒➜➡➔⮕]/g, '->')
      .replace(/←/g, '<-')
      .replace(/[●▪▫◦‣∙➢►▶❖■]/g, '•')
      .replace(/[  -   　]/g, ' ')
      .replace(/[‐-‒−]/g, '-')
      .replace(/[­​-‍⁠﻿︎️⃣]/g, '')
      .replace(/[\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}]/gu, '')
      .replace(/\p{Extended_Pictographic}/gu, c => (c === '©' || c === '®' || c === '™') ? c : '')
      .replace(/[\t\r]/g, ' ');
    let out = '';
    for (const ch of s) if (toCode(ch.codePointAt(0)) >= 0) out += ch;
    return out;
  }

  function width(s, size, bold) {
    let t = 0;
    for (const ch of s) { const c = toCode(ch.codePointAt(0)); if (c >= 0) t += codeWidth(c); }
    return t * size / 1000 * (bold ? 1.05 : 1);
  }

  function pdfStr(s) {
    let o = '(';
    for (const ch of s) {
      const c = toCode(ch.codePointAt(0));
      if (c < 0 || c === 10) continue;
      if (c === 40 || c === 41 || c === 92) o += '\\' + String.fromCharCode(c);
      else if (c < 32 || c > 126) o += '\\' + c.toString(8).padStart(3, '0');
      else o += String.fromCharCode(c);
    }
    return o + ')';
  }

  // Coupe un paragraphe (sans \n) en lignes tenant dans maxW.
  function wrapLine(para, size, bold, maxW) {
    const lines = [];
    const sp = width(' ', size, bold);
    let cur = '', curW = 0;
    for (const word of para.split(' ')) {
      if (word === '') continue;
      const ww = width(word, size, bold);
      if (cur && curW + sp + ww <= maxW) { cur += ' ' + word; curW += sp + ww; continue; }
      if (cur) { lines.push(cur); cur = ''; curW = 0; }
      if (ww <= maxW) { cur = word; curW = ww; continue; }
      let part = '', pw = 0;
      for (const ch of word) {
        const cwid = width(ch, size, bold);
        if (pw + cwid > maxW && part) { lines.push(part); part = ch; pw = cwid; } else { part += ch; pw += cwid; }
      }
      cur = part; curW = pw;
    }
    if (cur) lines.push(cur);
    return lines;
  }

  const fill = rgb => rgb.map(v => (v / 255).toFixed(3)).join(' ') + ' rg';
  const stroke = rgb => rgb.map(v => (v / 255).toFixed(3)).join(' ') + ' RG';

  class Doc {
    constructor() { this.pages = []; this.cur = null; this.y = TOP; this.label = null; }

    _page(bar) {
      this.cur = { cmds: [], imgs: [], links: [] };
      this.pages.push(this.cur);
      this.y = TOP;
      if (bar) {
        this.rect(0, 0, W, 30, BLUE);
        this.txt(bar, ML, 19, 9, false, [255, 255, 255]);
        this.y = 52;
      }
    }
    page(label) { this.label = label; this._page(label); }
    ensure(h) {
      if (this.y + h > BOTTOM) this._page(this.label ? this.label + ' (suite)' : null);
    }
    rect(x, top, w, h, rgb) {
      this.cur.cmds.push(fill(rgb) + ' ' + x + ' ' + (H - top - h) + ' ' + w + ' ' + h + ' re f');
    }
    hline(top, rgb, wd) {
      this.cur.cmds.push(stroke(rgb) + ' ' + (wd || 0.5) + ' w ' + ML + ' ' + (H - top) + ' m ' + MR + ' ' + (H - top) + ' l S');
    }
    txt(s, x, baseTop, size, bold, rgb) {
      const t = sanitize(s).replace(/\n/g, ' ');
      this.cur.cmds.push(fill(rgb) + ' BT /F' + (bold ? 2 : 1) + ' ' + size + ' Tf ' + x + ' ' + (H - baseTop).toFixed(2) + ' Td ' + pdfStr(t) + ' Tj ET');
    }
    link(x, top, w, h, url) {
      this.cur.links.push({ rect: [x, H - top - h, x + w, H - top], url });
    }
    para(text, o) {
      o = o || {};
      const size = o.size || 10.5, lead = o.lead || 14.5, bold = !!o.bold, rgb = o.rgb || [25, 25, 25];
      for (const raw of sanitize(text).split('\n')) {
        const p = raw.replace(/ {2,}/g, ' ').trim();
        if (!p) { this.y += lead * 0.55; continue; }
        for (const line of wrapLine(p, size, bold, MR - ML)) {
          this.ensure(lead);
          this.txt(line, ML, this.y + size, size, bold, rgb);
          this.y += lead;
        }
      }
    }
    image(key, img) {
      const maxW = MR - ML, maxH = 430;
      const sc = Math.min(maxW / img.w, maxH / img.h, 1);
      const iw = Math.round(img.w * sc), ih = Math.round(img.h * sc);
      this.ensure(ih + 10);
      let idx = this.cur.imgs.indexOf(key);
      if (idx < 0) { this.cur.imgs.push(key); idx = this.cur.imgs.length - 1; }
      this.cur.cmds.push('q ' + iw + ' 0 0 ' + ih + ' ' + ML + ' ' + (H - this.y - ih) + ' cm /Im' + idx + ' Do Q');
      this.y += ih + 10;
    }
  }

  function b64ToBytes(b64) {
    const bin = atob(b64);
    const a = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
    return a;
  }

  // posts : [{author, dateLabel, text, url, hasVideo, images:[urls], imgKeys:[keys]}]
  // images : { key: {b64, w, h} } (JPEG)
  function buildParts(opts) {
    const year = opts.year, posts = opts.posts, images = opts.images || {};
    const doc = new Doc();

    // Couverture + sommaire
    doc.page(null);
    doc.rect(0, 0, W, 190, BLUE);
    doc.txt('Posts LinkedIn sauvegardés', ML, 78, 24, true, [255, 255, 255]);
    doc.txt(String(year), ML, 135, 46, true, [255, 255, 255]);
    doc.txt(posts.length + ' post' + (posts.length > 1 ? 's' : ''), ML, 168, 13, false, [215, 232, 250]);
    doc.txt('Généré le ' + new Date().toLocaleDateString('fr-FR'), ML, 215, 9, false, [130, 130, 130]);
    doc.y = 245;
    doc.txt('Table des matières', ML, doc.y + 15, 15, true, BLUE);
    doc.y += 26;
    doc.hline(doc.y, BLUE, 1);
    doc.y += 12;
    posts.forEach((p, i) => {
      doc.ensure(14);
      const a = (p.author || '').length > 60 ? p.author.slice(0, 57) + '...' : (p.author || '');
      doc.txt((i + 1) + '.  ' + a, ML, doc.y + 9, 9, false, [30, 30, 30]);
      doc.txt(p.dateLabel || '', 430, doc.y + 9, 9, false, [120, 120, 120]);
      doc.y += 14;
    });

    // Un post = une ou plusieurs pages
    posts.forEach((p, i) => {
      doc.page('Post ' + (i + 1) + ' / ' + posts.length + '  -  ' + year);
      doc.para(p.author || 'Auteur inconnu', { size: 15, lead: 19, bold: true, rgb: [0, 0, 0] });
      if (p.dateLabel) doc.para(p.dateLabel, { size: 10, lead: 15, rgb: [110, 110, 110] });
      doc.y += 4;
      doc.hline(doc.y, [215, 215, 215]);
      doc.y += 12;
      doc.para(p.text || '(pas de texte)');
      doc.y += 6;

      const keys = (p.imgKeys || []).filter(k => images[k] && images[k].b64);
      for (const k of keys) doc.image(k, images[k]);
      if ((p.images || []).length > keys.length) {
        doc.para('Image(s) non récupérée(s) : voir le post original.', { size: 9, lead: 13, rgb: [150, 90, 20] });
      }
      if (p.hasVideo) {
        doc.para('Ce post contient une vidéo : à voir sur LinkedIn via le lien ci-dessous.', { size: 9, lead: 13, rgb: [90, 90, 90] });
      }

      if (p.url) {
        doc.ensure(60);
        doc.y += 8;
        doc.hline(doc.y, [215, 215, 215]);
        doc.y += 10;
        doc.txt('Lien du post original :', ML, doc.y + 9, 9, true, [90, 90, 90]);
        doc.y += 15;
        for (const ln of wrapLine(sanitize(p.url), 9, false, MR - ML)) {
          doc.ensure(13);
          doc.txt(ln, ML, doc.y + 9, 9, false, BLUE);
          doc.link(ML, doc.y, width(ln, 9, false), 11, p.url);
          doc.y += 12;
        }
      }
    });

    // Assemblage binaire
    const parts = [];
    const xref = [];
    let off = 0;
    const enc = s => { const a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i) & 255; return a; };
    const put = x => { const a = typeof x === 'string' ? enc(x) : x; parts.push(a); off += a.length; };
    const obj = (id, body) => { xref[id] = off; put(id + ' 0 obj\n' + body + '\nendobj\n'); };

    // IDs : 1 catalogue, 2 pages, 3-4 polices, puis images, puis par page contenu/page/annotations
    let next = 5;
    const imgId = {};
    const usedKeys = [];
    for (const pg of doc.pages) for (const k of pg.imgs) if (!(k in imgId)) { imgId[k] = next++; usedKeys.push(k); }
    const pageInfo = doc.pages.map(pg => {
      const info = { contentId: next++, pageId: next++, annotIds: [] };
      for (let i = 0; i < pg.links.length; i++) info.annotIds.push(next++);
      return info;
    });

    put('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    obj(2, '<< /Type /Pages /Kids [' + pageInfo.map(p => p.pageId + ' 0 R').join(' ') + '] /Count ' + pageInfo.length + ' >>');
    obj(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    obj(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');

    for (const k of usedKeys) {
      const im = images[k];
      const bytes = b64ToBytes(im.b64);
      xref[imgId[k]] = off;
      put(imgId[k] + ' 0 obj\n<< /Type /XObject /Subtype /Image /Width ' + im.w + ' /Height ' + im.h +
        ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + bytes.length + ' >>\nstream\n');
      put(bytes);
      put('\nendstream\nendobj\n');
    }

    doc.pages.forEach((pg, i) => {
      const info = pageInfo[i];
      const stream = pg.cmds.join('\n');
      obj(info.contentId, '<< /Length ' + stream.length + ' >>\nstream\n' + stream + '\nendstream');
      pg.links.forEach((l, j) => {
        obj(info.annotIds[j], '<< /Type /Annot /Subtype /Link /Rect [' + l.rect.map(v => v.toFixed(2)).join(' ') +
          '] /Border [0 0 0] /A << /S /URI /URI ' + pdfStr(l.url) + ' >> >>');
      });
      let xo = '';
      if (pg.imgs.length) xo = ' /XObject << ' + pg.imgs.map((k, n) => '/Im' + n + ' ' + imgId[k] + ' 0 R').join(' ') + ' >>';
      obj(info.pageId, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + W + ' ' + H + '] /Contents ' + info.contentId +
        ' 0 R /Resources << /Font << /F1 3 0 R /F2 4 0 R >>' + xo + ' >>' +
        (info.annotIds.length ? ' /Annots [' + info.annotIds.map(a => a + ' 0 R').join(' ') + ']' : '') + ' >>');
    });

    const xrefOff = off;
    put('xref\n0 ' + next + '\n0000000000 65535 f \n');
    for (let id = 1; id < next; id++) put(String(xref[id] || 0).padStart(10, '0') + ' 00000 n \n');
    put('trailer\n<< /Size ' + next + ' /Root 1 0 R >>\nstartxref\n' + xrefOff + '\n%%EOF');
    return parts;
  }

  function buildPdf(opts) { return new Blob(buildParts(opts), { type: 'application/pdf' }); }

  function buildPdfBytes(opts) {
    const parts = buildParts(opts);
    let n = 0;
    for (const p of parts) n += p.length;
    const out = new Uint8Array(n);
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
  }

  const api = { buildPdf, buildPdfBytes, sanitize, width, wrapLine, HW_LENGTH: HW.length };
  root.PdfLib = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
