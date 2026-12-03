// scraper.js - injecté dans la page LinkedIn via chrome.scripting.executeScript.
// Fonction AUTONOME (aucune dépendance externe) : lit le DOM, ne décide de rien.
// IMPORTANT : on utilise innerText sur les éléments VIVANTS (jamais sur un clone détaché,
// sinon les sauts de ligne disparaissent et les paragraphes se collent).
function scrapeSavedPosts() {
  const clean = s => String(s || '').replace(/\s+/g, ' ').trim();
  const scaffold = document.querySelector('.scaffold-finite-scroll__content')
    || document.querySelector('main') || document.body;

  // 1. Conteneurs de posts (3 niveaux de repli)
  const containers = [];
  const seen = new Set();
  const add = el => { if (el && el !== scaffold && !seen.has(el)) { seen.add(el); containers.push(el); } };
  let layer = 'header.mb3.ml4';
  scaffold.querySelectorAll('div.display-flex.mb3.ml4').forEach(h => {
    const p = h.parentElement;
    if (p && p.children.length >= 2 && !p.closest('nav')) add(p);
  });
  if (!containers.length) {
    layer = 'entity-result';
    scaffold.querySelectorAll('[class*="entity-result__content-container"]').forEach(add);
  }
  if (!containers.length) {
    layer = 'climb9';
    scaffold.querySelectorAll('a[href*="/in/"], a[href*="/company/"]').forEach(a => {
      if (a.closest('nav') || !clean(a.innerText)) return;
      let el = a;
      for (let i = 0; i < 9 && el && el.parentElement; i++) el = el.parentElement;
      add(el);
    });
  }

  const badName = t => !t || t.length < 2 || t.length > 90
    || /^[•·]/.test(t)
    || /^\d+(er|e|nd|rd|th|st)?\+?$/.test(t)
    || /^(voir|view|see|suivre|follow)\b/i.test(t)
    || /^(le )?(statut|status)\b/i.test(t)
    || /\b(joignable|en ligne|hors ligne|online|offline|reachable|available)$/i.test(t) && /statut|status/i.test(t);

  // 2. Auteur : plusieurs stratégies indépendantes des classes CSS hachées
  function findAuthor(container, header) {
    if (header) {
      for (const sp of header.querySelectorAll('span[aria-hidden="true"]')) {
        const t = clean(sp.innerText || sp.textContent);
        if (!badName(t)) return { name: t, src: 'span' };
      }
    }
    const all = container.innerText || '';
    const m = all.match(/Voir le profil de\s+([^\n]+)/i) || all.match(/View\s+([^\n]+?)[’']s\s+profile/i);
    if (m) {
      const t = clean(m[1]);
      if (!badName(t)) return { name: t, src: 'regex' };
    }
    const lines = ((header && header.innerText) || all).split('\n').map(clean);
    for (const l of lines) if (!badName(l)) return { name: l, src: 'line' };
    const a = container.querySelector('a[href*="/in/"], a[href*="/company/"]');
    if (a) {
      const t = clean(a.getAttribute('aria-label') || '') || clean((a.innerText || '').split('\n')[0]);
      if (!badName(t)) return { name: t, src: 'link' };
    }
    return { name: '', src: 'none' };
  }

  const POST_LINK = /urn(:|%3A)li(:|%3A)(activity|share|ugcPost)|activity-\d{10,}|\/feed\/update\//i;
  const IMG_SKIP = /profile-|company-logo|ghost|\/logo|emoji|reaction|spinner/i;
  const RELDATE = /(\d+)\s*(mois|min|mo|sem|ans|an|yr|h|j|d|w|y)\b\.?/i;

  const items = [];
  for (const container of containers) {
    try {
      const header = container.querySelector('div.display-flex.mb3.ml4') || container.children[0] || null;
      const body = container.querySelector('[class*="content-inner-contain"]') || container.children[1] || null;
      const li = container.closest('li');
      const card = (li && li.querySelectorAll('div.display-flex.mb3.ml4').length <= 1) ? li : container;

      // Auteur
      const au = findAuthor(container, header);

      // Texte (élément vivant -> sauts de ligne conservés)
      let text = body ? (body.innerText || '') : '';
      if (text.trim().length < 3) {
        const hdr = header ? (header.innerText || '') : '';
        text = (container.innerText || '').replace(hdr, '');
      }

      // Lien du post
      const anchors = Array.from(card.querySelectorAll('a[href]'));
      let url = '';
      for (const a of anchors) { if (POST_LINK.test(a.href)) { url = a.href; break; } }
      if (!url) for (const a of anchors) { if (/\/posts\/|\/pulse\//.test(a.href)) { url = a.href; break; } }
      if (!url) {
        const m = card.outerHTML.match(/urn:li:(activity|share|ugcPost):\d{10,}/);
        if (m) url = 'https://www.linkedin.com/feed/update/' + m[0] + '/';
      }

      // Images du post (hors avatars/logos), meilleure source du srcset si présent
      const images = [];
      const seenImg = new Set();
      card.querySelectorAll('img').forEach(img => {
        const cands = [];
        const ss = img.getAttribute('srcset');
        if (ss) ss.split(',').forEach(s => { const p = s.trim().split(/\s+/); if (p[0]) cands.push({ u: p[0], w: parseInt(p[1], 10) || 0 }); });
        cands.sort((a, b) => b.w - a.w);
        const list = cands.map(c => c.u).concat([img.currentSrc, img.src, img.getAttribute('data-delayed-url')]);
        const u = list.find(x => x && /^https:\/\/media\.licdn\.com\/dms\/image/.test(x) && !IMG_SKIP.test(x));
        if (!u) return;
        const k = u.split('?')[0];
        if (seenImg.has(k)) return;
        seenImg.add(k);
        images.push(u);
      });

      const hdrText = header ? (header.innerText || '') : '';
      const rel = (hdrText.match(RELDATE) || [''])[0];

      items.push({
        author: au.name,
        authorSource: au.src,
        text,
        url,
        images: images.slice(0, 4),
        hasVideo: !!card.querySelector('video'),
        relDate: rel,
        diag: au.name ? '' : clean(container.innerText).slice(0, 200)
      });
    } catch (e) {
      items.push({ author: '', authorSource: 'error', text: '', url: '', images: [], hasVideo: false, relDate: '', diag: String(e && e.message) });
    }
  }
  return { items, layer, total: containers.length };
}
