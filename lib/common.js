// common.js - logique pure (aucun accès DOM), testable sous Node.
(function (root) {
  'use strict';

  const UNKNOWN = 'Auteur inconnu';
  const isBadAuthor = a => !a || a === UNKNOWN || /^(le )?(statut|status)\b/i.test(a);

  // Extrait le type et l'ID numérique d'un post depuis une URL (ou un URN).
  function activityInfo(rawUrl) {
    if (!rawUrl) return null;
    let u = String(rawUrl);
    try { u = decodeURIComponent(u); } catch (e) { /* garde la chaîne brute */ }
    let m = u.match(/urn:li:(activity|share|ugcPost):(\d{10,})/);
    if (m) return { kind: m[1], id: m[2] };
    m = u.match(/(activity|share|ugcPost)[-:](\d{10,})/);
    if (m) return { kind: m[1], id: m[2] };
    return null;
  }

  // Les IDs de posts LinkedIn encodent l'horodatage de création (41 bits de poids fort, en ms).
  function dateFromId(id) {
    try {
      const ms = Number(BigInt(id) >> 22n);
      const d = new Date(ms);
      if (d.getUTCFullYear() >= 2008 && ms <= Date.now() + 86400000) return d;
    } catch (e) { /* ignore */ }
    return null;
  }

  // "22 h", "2 j", "1 sem.", "3 mois", "1 an", "2d", "1w", "3mo", "1yr" -> date estimée.
  function relativeToDate(rel, now) {
    const m = String(rel || '').match(/(\d+)\s*(mois|min|mo|sem|ans|an|yr|h|j|d|w|y)\b/i);
    if (!m) return null;
    const n = parseInt(m[1], 10);
    const u = m[2].toLowerCase();
    const d = new Date(now || Date.now());
    if (u === 'min') d.setMinutes(d.getMinutes() - n);
    else if (u === 'h') d.setHours(d.getHours() - n);
    else if (u === 'j' || u === 'd') d.setDate(d.getDate() - n);
    else if (u === 'sem' || u === 'w') d.setDate(d.getDate() - 7 * n);
    else if (u === 'mois' || u === 'mo') d.setMonth(d.getMonth() - n);
    else d.setFullYear(d.getFullYear() - n);
    return d;
  }

  function hash(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
  }

  function cleanText(t) {
    return String(t || '')
      .replace(/\r/g, '')
      .replace(/hashtag\s*#/gi, '#')
      .split('\n')
      .map(l => l.replace(/[ \t]+$/, ''))
      .filter(l => !/^\s*(…|\.\.\.)?\s*(voir plus|see more)\s*$/i.test(l))
      .join('\n')
      .replace(/\s*(…|\.\.\.)\s*(voir plus|see more)\s*$/i, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  // Transforme un item brut du scraper en post stockable (ID stable, URL propre, date exacte).
  function normalizePost(raw, now) {
    now = now || new Date();
    const text = cleanText(raw.text);
    const info = activityInfo(raw.url);
    let id, url, date = null;
    if (info) {
      id = 'a' + info.id;
      url = 'https://www.linkedin.com/feed/update/urn:li:' + info.kind + ':' + info.id + '/';
      date = dateFromId(info.id);
    } else {
      url = String(raw.url || '').split(/[?#]/)[0];
      id = 'h' + hash(text.slice(0, 300) || String(raw.author || ''));
    }
    if (!date) date = relativeToDate(raw.relDate, now);
    return {
      id,
      author: isBadAuthor((raw.author || '').trim()) ? UNKNOWN : raw.author.trim(),
      text,
      images: Array.isArray(raw.images) ? raw.images : [],
      hasVideo: !!raw.hasVideo,
      url,
      date: date ? date.toISOString() : null,
      dateLabel: date ? date.toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' }) : '',
      year: date ? date.getFullYear() : 'Inconnue',
      scrapedAt: now.getTime()
    };
  }

  const api = { UNKNOWN, isBadAuthor, activityInfo, dateFromId, relativeToDate, hash, cleanText, normalizePost };
  root.PostLib = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
