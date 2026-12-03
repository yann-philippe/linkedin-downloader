// popup.js - LinkedIn Saved Posts -> PDF (v1.2.0)
// Dépend de : lib/common.js (PostLib), lib/pdf.js (PdfLib), lib/scraper.js (scrapeSavedPosts)

const $ = id => document.getElementById(id);
const SCHEMA = 2;
let stored = {}; // id -> post

const SCRAPE_HTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg> Récupérer les nouveaux posts';
const EXPORT_HTML = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg> Générer les PDF';

function log(msg, type) {
  const area = $('log-area');
  area.style.display = 'block';
  const line = document.createElement('div');
  line.className = 'log-line ' + (type || 'info');
  line.textContent = '› ' + msg;
  area.appendChild(line);
  area.scrollTop = area.scrollHeight;
}

function setProgress(pct, text) {
  $('progress-area').style.display = 'block';
  $('progress-fill').style.width = pct + '%';
  $('progress-pct').textContent = Math.round(pct) + '%';
  if (text) $('progress-text').textContent = text;
}

function showStats(lastSync) {
  $('total-count').textContent = Object.keys(stored).length;
  if (lastSync) {
    $('last-sync').textContent = new Date(lastSync).toLocaleDateString('fr-FR', {
      day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
    });
  }
  $('btn-export').disabled = Object.keys(stored).length === 0;
}

async function persist() {
  await chrome.storage.local.set({ posts: stored, lastSync: Date.now(), schema: SCHEMA });
}

// ── INIT ────────────────────────────────────────────────────────────────────

async function init() {
  const d = await chrome.storage.local.get(['posts', 'lastSync', 'schema']);
  if (d.schema !== SCHEMA) {
    // Ancien format (IDs aléatoires, dates approximatives, texte collé) : on repart propre.
    const all = await chrome.storage.local.get(null);
    const rm = Object.keys(all).filter(k => k === 'posts' || k.indexOf('img:') === 0);
    if (rm.length) await chrome.storage.local.remove(rm);
    await chrome.storage.local.set({ schema: SCHEMA });
    stored = {};
    if (d.posts && Object.keys(d.posts).length) {
      log('Nouveau format de base : anciens posts effacés. Chargez la page jusqu\'en bas puis relancez la récupération.', 'info');
    }
  } else {
    stored = d.posts || {};
  }
  $('new-count').textContent = '0';
  showStats(d.lastSync);

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const ok = tab && tab.url && tab.url.indexOf('linkedin.com/my-items/saved-posts') >= 0;
  if (!ok) {
    $('wrong-page-msg').style.display = 'block';
    $('btn-scrape').disabled = true;
    $('status-card').style.display = 'none';
  }
}

// ── IMAGES (fetch depuis le popup : host_permissions lève le CORS) ──────────

// Tente des variantes plus grandes du même visuel, puis l'originale (miniature).
function imageCandidates(url) {
  const out = [];
  const m = url.match(/\/((?:feedshare|image)-shrink)_(\d+)(?:_\d+)?\//);
  if (m) {
    for (const v of ['2048_1536', '1280', '800']) {
      const u = url.replace(m[0], '/' + m[1] + '_' + v + '/');
      if (u !== url) out.push({ u, variant: v });
    }
  }
  out.push({ u: url, variant: 'orig' });
  return out;
}

async function fetchBlob(u, withCookies) {
  const modes = withCookies ? ['omit', 'include'] : ['omit'];
  for (const cred of modes) {
    try {
      const r = await fetch(u, { credentials: cred });
      if (r.ok) return await r.blob();
      if (r.status !== 403) return null;
    } catch (e) { return null; }
  }
  return null;
}

async function toJpeg(blob) {
  const bmp = await createImageBitmap(blob);
  if (bmp.width < 60 || bmp.height < 60) { if (bmp.close) bmp.close(); return null; }
  const MAX = 1800;
  const s = Math.min(1, MAX / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * s));
  const h = Math.max(1, Math.round(bmp.height * s));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bmp, 0, 0, w, h);
  if (bmp.close) bmp.close();
  return { b64: c.toDataURL('image/jpeg', 0.9).split(',')[1], w, h };
}

async function fetchBestImage(url) {
  const cands = imageCandidates(url);
  for (let i = 0; i < cands.length; i++) {
    const last = i === cands.length - 1;
    const blob = await fetchBlob(cands[i].u, last);
    if (!blob) continue;
    try {
      const jpg = await toJpeg(blob);
      if (jpg) { jpg.variant = cands[i].variant; return jpg; }
    } catch (e) { /* format illisible : candidat suivant */ }
  }
  return null;
}

// ── RÉCUPÉRATION ────────────────────────────────────────────────────────────

$('btn-scrape').addEventListener('click', async () => {
  $('btn-scrape').disabled = true;
  $('btn-scrape').innerHTML = '<div class="spinner"></div> Récupération…';
  $('log-area').innerHTML = '';
  $('result-card').style.display = 'none';
  try {
    setProgress(5, 'Lecture de la page…');
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const res = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: scrapeSavedPosts });
    const out = res && res[0] && res[0].result;
    if (!out) throw new Error('Aucun résultat du script de lecture');
    log('Détection : ' + out.total + ' posts (' + out.layer + ')');

    // Normalisation + tri nouveaux / à réparer
    const now = new Date();
    const byId = new Map();
    const srcCount = {};
    let unknown = 0, sample = '';
    for (const raw of out.items) {
      srcCount[raw.authorSource] = (srcCount[raw.authorSource] || 0) + 1;
      const p = PostLib.normalizePost(raw, now);
      if (p.author === PostLib.UNKNOWN) { unknown++; if (!sample) sample = raw.diag || ''; }
      if (!byId.has(p.id)) byId.set(p.id, p);
    }
    log('Auteurs trouvés via : ' + Object.keys(srcCount).map(k => k + ' ' + srcCount[k]).join(', '));
    if (unknown) {
      log(unknown + ' auteur(s) inconnu(s). Extrait du 1er : « ' + sample + ' »', 'err');
    }

    const todo = [];
    for (const p of byId.values()) {
      const old = stored[p.id];
      if (!old) todo.push({ p, isNew: true });
      else if ((PostLib.isBadAuthor(old.author) && p.author !== PostLib.UNKNOWN) || (!old.imgDone && p.images.length)) {
        todo.push({ p, isNew: false });
      }
    }
    if (!todo.length) {
      setProgress(100, 'Rien de nouveau');
      log('Aucun nouveau post, rien à réparer.', 'info');
      $('new-count').textContent = '0';
    }

    let nNew = 0, nFixed = 0, hd = 0, thumb = 0, fail = 0;
    for (let i = 0; i < todo.length; i++) {
      const p = todo[i].p;
      setProgress(10 + 85 * i / todo.length, 'Post ' + (i + 1) + ' / ' + todo.length);
      p.imgKeys = [];
      p.imgDone = true;
      for (let k = 0; k < p.images.length; k++) {
        const img = await fetchBestImage(p.images[k]);
        if (!img) { fail++; p.imgDone = false; continue; }
        const key = 'img:' + p.id + ':' + k;
        await chrome.storage.local.set({ [key]: { b64: img.b64, w: img.w, h: img.h } });
        p.imgKeys.push(key);
        if (img.variant === 'orig') thumb++; else hd++;
      }
      stored[p.id] = p;
      if (todo[i].isNew) nNew++; else nFixed++;
      if (i % 10 === 9) await persist();
    }
    if (todo.length) {
      await persist();
      setProgress(100, 'Récupération terminée');
      log(nNew + ' nouveau(x), ' + nFixed + ' réparé(s)', 'ok');
      if (hd + thumb + fail) log('Images : ' + hd + ' HD, ' + thumb + ' miniature(s), ' + fail + ' échec(s)', fail ? 'err' : 'ok');
    }
    $('new-count').textContent = String(nNew + nFixed);
    showStats(Date.now());
  } catch (e) {
    log('Erreur : ' + e.message, 'err');
    console.error(e);
  }
  $('btn-scrape').disabled = false;
  $('btn-scrape').innerHTML = SCRAPE_HTML;
});

// ── EXPORT PDF ──────────────────────────────────────────────────────────────

function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

$('btn-export').addEventListener('click', async () => {
  const posts = Object.values(stored);
  if (!posts.length) { log('Aucun post en base. Faites d\'abord une récupération.', 'err'); return; }
  $('btn-export').disabled = true;
  $('btn-export').innerHTML = '<div class="spinner" style="border-top-color:#1c1c1c;border-color:rgba(0,0,0,0.2)"></div> Génération…';
  $('log-area').innerHTML = '';
  $('result-card').style.display = 'none';

  const byYear = {};
  for (const p of posts) (byYear[p.year] = byYear[p.year] || []).push(p);
  const years = Object.keys(byYear).sort((a, b) => (a === 'Inconnue' ? 9999 : +a) - (b === 'Inconnue' ? 9999 : +b));
  log(posts.length + ' posts, ' + years.length + ' année(s) : ' + years.join(', '));

  let count = 0;
  for (let yi = 0; yi < years.length; yi++) {
    const year = years[yi];
    const list = byYear[year].sort((a, b) => ((a.date || '') < (b.date || '') ? 1 : -1));
    setProgress(10 + 85 * yi / years.length, 'Génération ' + year + ' (' + list.length + ' posts)…');
    try {
      const keys = list.reduce((acc, p) => acc.concat(p.imgKeys || []), []);
      const images = keys.length ? await chrome.storage.local.get(keys) : {};
      const blob = PdfLib.buildPdf({ year, posts: list, images });
      download(blob, 'LinkedIn_SavedPosts_' + year + '.pdf');
      log('✓ LinkedIn_SavedPosts_' + year + '.pdf (' + Math.round(blob.size / 1024) + ' Ko)', 'ok');
      count++;
      await sleep(400);
    } catch (e) {
      log('✗ ' + year + ' : ' + e.message, 'err');
      console.error(e);
    }
  }

  setProgress(100, 'PDF générés');
  $('result-card').style.display = 'block';
  $('result-text').textContent = posts.length + ' posts exportés en ' + count + ' fichier(s) PDF.';
  const yl = $('years-list');
  yl.innerHTML = '';
  for (const y of years) {
    const tag = document.createElement('span');
    tag.className = 'year-tag';
    tag.textContent = y + ' (' + byYear[y].length + ')';
    yl.appendChild(tag);
  }
  $('btn-export').disabled = false;
  $('btn-export').innerHTML = EXPORT_HTML;
});

// ── EFFACER ─────────────────────────────────────────────────────────────────

$('btn-clear').addEventListener('click', async e => {
  e.preventDefault();
  if (!confirm('Supprimer toutes les données locales ? Cette action est irréversible.')) return;
  await chrome.storage.local.clear();
  await chrome.storage.local.set({ schema: SCHEMA });
  stored = {};
  $('total-count').textContent = '0';
  $('new-count').textContent = '0';
  $('last-sync').textContent = 'jamais';
  $('btn-export').disabled = true;
  log('Données effacées.', 'ok');
});

init();
