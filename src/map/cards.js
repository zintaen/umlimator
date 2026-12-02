import { textW } from '../core/text.js';

/* wire kinds on maps: colour says what the line means; state reads/writes stay light */
const WIRES = [['calls', 'calls', 'runs or invokes it'], ['feeds', 'feeds', 'hands work on'], ['triggers', 'triggers', 'suggests, offers, fires'], ['state', 'state', 'reads or writes a file, board, config'], ['guard', 'guard', 'a hook steps in']];
// a node's badges: `badges` (strings or {text, tone}), else the single `badge`
const badgesOf = n => (Array.isArray(n.badges) && n.badges.length ? n.badges : n.badge ? [n.badge] : [])
  .map(b => b && typeof b === 'object' ? { text: String(b.text ?? ''), tone: b.tone } : { text: String(b ?? '') }).filter(b => b.text);
const toneOf = b => { if (b.tone) return 'var(--um-' + String(b.tone).replace(/[^\w-]/g, '') + ')'; const w = b.text.toUpperCase().split('·')[0].trim();
  return 'var(--um-' + (['BUILT', 'DECIDED'].includes(w) ? 'green' : ['PARTIAL', 'OPEN', 'OPT-IN'].includes(w) ? 'amber' : w === 'NOT BUILT' ? 'rose'
    : ['PROPOSED', 'AGREED', 'TARGET'].includes(w) ? 'accent' : 'slate') + ')'; };
// wide-glyph / emoji-aware width for monospace UI text (.tab-tx 8px + .14em tracking; .family-title 11px) without altering ASCII Node layouts
const WIDE_CHAR = /[\u1100-\u11FF\u2E80-\u303F\u3040-\u30FF\u3100-\u9FFF\uA000-\uA4CF\uA960-\uA97F\uAC00-\uD7FF\uF900-\uFAFF\uFE10-\uFE1F\uFE30-\uFE6F\uFF01-\uFF60\uFFE0-\uFFE6\u{20000}-\u{3FFFF}]/u;
const SKIP_CHAR = /\p{M}|\uFE0F|\uFE0E|\p{Emoji_Modifier}/u, EMOJI_CHAR = /\p{Extended_Pictographic}/u;
const monoSpan = (s, narrow, wide, emo) => {
  let nc = 0, wc = 0, ec = 0, join = false;
  for (const ch of String(s ?? '')) {
    if (ch === '\u200D') { join = true; continue; }
    if (SKIP_CHAR.test(ch)) continue;
    const isEmo = EMOJI_CHAR.test(ch);
    if (join && isEmo) { join = false; continue; }
    join = false;
    if (isEmo) ec++; else if (WIDE_CHAR.test(ch)) wc++; else nc++;
  }
  return [nc * narrow + (wc ? wc * wide : 0) + (ec ? ec * emo : 0), nc + wc + ec];
};
const tabW = t => { const u = String(t ?? '').toUpperCase(), [w, n] = monoSpan(u, 6.4, 10.2, 14.4); return Math.max(w, textW(u, 8) + n * 1.12) + 10; };
const boxTitleW = (s, narrow = 6.7) => Math.max(monoSpan(s, narrow, 12, 17.6)[0], textW(s, 11));
// the tabs on a card's top border, left to right: its badges, else what its kind says (public, external, lane)
const mapTabs = (n, c) => { const b = badgesOf(n); // the text as given: the sheet upper-cases it (#43)
  if (b.length) return b.map((x, i) => ({ text: x.text, fill: toneOf(x), badge: i, w: tabW(x.text) }));
  const t = n.k === 'm-public' ? 'PUBLIC' : n.k === 'm-ext' ? 'EXTERNAL' : n.k === 'm-lane' ? 'LANE' : ''; return t ? [{ text: t, fill: c, w: tabW(t) }] : []; };
const mapNodeW = n => {
  const px = n.emphasis ? 15 : 13, tabs = badgesOf(n);
  const sub = n.sub || n.sublabel || '', chips = (n.verbs || []).reduce((a, v) => a + textW(v, 9.5) + 14, -4); // its chips as svgOf draws them: each verb and 10 px, 4 px apart (#84)
  return Math.min(n.emphasis ? 205 : 386, Math.max(n.emphasis ? 146 : 138,
    Math.ceil(textW(n.label, px) + 70), tabs.length ? Math.ceil(tabs.reduce((a, b) => a + tabW(b.text), 0) + (tabs.length - 1) * 4 + 120) : 0,
    Math.min(386, Math.ceil(Math.max(textW(sub, 10), chips) + 70))));
};

export { WIRES, badgesOf, toneOf, tabW, boxTitleW, mapTabs, mapNodeW };
