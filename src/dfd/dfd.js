import { registerDiagramType } from '../core/registry.js';
import { esc, fit, textW, widest } from '../core/text.js';
import { SHAPE, portsOn, r2 } from '../draw/shapes.js';
import { extraEnds, layoutTyped, typedLines } from '../typed/layout.js';
import { commentConnect, umlModelMemo } from '../uml/class.js'; // SHAPE.note, a comment's look too
import { flowWrap } from '../uml/flow.js';
import '../uml/usecase.js'; // SHAPE.ellipse, Yourdon's process
import { snKindName } from '../uml/structure.js';
import { usedIds, jsonText, labelOr, elName, isGone } from '../core/model.js';
import { goneIn, liveLine } from '../typed/draw.js';

/* ---------- the data flow diagram, dfd (work package M2.4, notes/milestone-2.md §4.3, §6.1, §6.4, §7.3) ----------
   Processes, data stores and external entities, joined by data flows; comments. Two skins on one geometry (§4.3): each
   node is sized for the larger of its Yourdon and its Gane and Sarson look, and its shape's name carries the skin
   (dfd-process-yourdon), so a change of view.notation repaints and lays nothing out (`shape` is no geometry, `notation`
   no view geometry). Numbers are stored (props.number) and checked under their parent process's; a process that opens a
   level (opensView, a dfd view whose parent is the view the process is on) balances against it (§6.4). D on a selected
   process that opens no view makes its level, balanced from the start (§6.1). Laid out by layoutTyped from the host's
   ranking, repair and reroute off (S19). Ships in lib/umlimator-all.js only. */

const DFD_OBJ = x => x !== null && typeof x === 'object' && !Array.isArray(x), DFD_ARR = x => (Array.isArray(x) ? x : []);
const DFD_HAS = x => x != null && String(x).trim() !== '';
// process numbers compared in one fixed locale, made once, as structurizr.js's steps: 2 before 10, and the host's own locale
// (Swedish puts ä after z) not read (audit 71)
const DFD_NUM_ORDER = new Intl.Collator('en', { numeric: true }).compare;
const dfdNum = x => (DFD_OBJ(x && x.props) && DFD_HAS(x.props.number) ? String(x.props.number).trim() : '');
const dfdPlural = (k, w) => `${k} ${k === 1 ? w : w + 's'}`;
const DFD_LINES = ['dfd.DataFlow', 'uml.CommentLink'];
const DFD_KIND = { __proto__: null, 'dfd.Process': 'process', 'dfd.DataStore': 'store', 'dfd.ExternalEntity': 'entity' };
const DFD_WORD = { __proto__: null, 'dfd.Process': 'Process', 'dfd.DataStore': 'Data store', 'dfd.ExternalEntity': 'External entity', 'uml.Comment': 'Comment' };
const dfdSkin = view => (view && view.notation === 'gane-sarson' ? 'gane-sarson' : 'yourdon');

/* ---- the shapes (§4.3): one size for both skins; each draws its number and name inside its box ---- */
const DF = { px: 12, lh: 16, nmax: 160, num: 11, numh: 14, pad: 10, k: 1.42, band: 22, shadow: 4, minW: 96 };
const dfdName = (t, k) => flowWrap(t, DF.px, DF.nmax, k);
const dfdTextW = ls => Math.max(0, widest(ls, l => textW(l, DF.px)));
const dfdText = (x, y, t, px, wt, fill, max, cls, anchor = 'middle', more = '') => `<text x="${r2(x)}" y="${r2(y)}" text-anchor="${anchor}" class="${cls}" fill="${fill}"${more} style="font:${wt} ${px}px var(--um-sans, sans-serif)">${esc(fit(t, px, max))}</text>`;
const dfdNode = (n, kind, inner) => `<g class="node dfd-${kind}" data-id="${esc(n.id)}" data-shape="${n.shape}" tabindex="-1" role="img" aria-label="${esc(n.aria || n.label || '')}">${inner}</g>`;
const dfdBody = (d, c, f) => `<path d="${d}" class="n-mask"/><path d="${d}" class="n-body" fill="${f}" stroke="${c}"/>`;
const dfdRect = (x, y, w, h) => `M${r2(x)} ${r2(y)}H${r2(x + w)}V${r2(y + h)}H${r2(x)}Z`;
const dfdSquare = { out: (n, d = 0) => dfdRect(n.x - d, n.y - d, n.w + 2 * d, n.h + 2 * d), inset: () => 0 };
// name lines centred in the band [y0, y1] of the box, the first with data-o (F2's field goes over it)
const dfdNameSvg = (n, ls, cx, y0, y1, max) => { const y = (y0 + y1) / 2 - ls.length * DF.lh / 2;
  return ls.map((l, i) => dfdText(cx, y + i * DF.lh + 12, l, DF.px, 600, 'var(--um-text)', max, 'c-name', 'middle', i ? '' : ` data-o="${esc(n.id)}"`)).join(''); };

// a process: Yourdon's ellipse round its number over its name (the text block 1.42 times, so its corners fit inside it), or
// Gane and Sarson's rounded rectangle with the number in a band across its top
const dfdProcParts = n => { const num = String(n.number ?? ''), ls = dfdName(n.label, 3), tw = Math.max(dfdTextW(ls), num ? Math.min(DF.nmax, textW(num, DF.num)) : 0), th = (num ? DF.numh : 0) + ls.length * DF.lh;
  return { num, ls, w: Math.ceil(Math.max(DF.minW, tw * DF.k + 16, tw + 2 * DF.pad)), h: Math.ceil(Math.max(56, th * DF.k + 12, DF.band + ls.length * DF.lh + 2 * DF.pad)) }; };
const dfdProcess = skin => ({
  size: n => { const p = dfdProcParts(n); return { w: p.w, h: p.h }; },
  ...(skin === 'yourdon' ? { out: SHAPE.ellipse.out, inset: SHAPE.ellipse.inset } : { out: SHAPE.box.out, inset: SHAPE.box.inset }),
  draw(n, c, f) {
    const { num, ls } = dfdProcParts(n), cx = n.x + n.w / 2;
    if (skin === 'yourdon') { const max = (n.w - 16) / DF.k, y0 = n.y + n.h / 2 - ((num ? DF.numh : 0) + ls.length * DF.lh) / 2;
      return dfdNode(n, 'process', dfdBody(SHAPE.ellipse.out(n), c, f) + (num ? dfdText(cx, y0 + 10.5, num, DF.num, 500, 'var(--um-muted)', max, 'c-st') : '')
        + dfdNameSvg(n, ls, cx, y0 + (num ? DF.numh : 0), n.y + n.h / 2 + ((num ? DF.numh : 0) + ls.length * DF.lh) / 2, max)); }
    const max = n.w - 2 * DF.pad;
    return dfdNode(n, 'process', dfdBody(SHAPE.box.out(n), c, f) + `<path d="M${r2(n.x)} ${r2(n.y + DF.band)}H${r2(n.x + n.w)}" class="n-det" stroke="${c}"/>`
      + (num ? dfdText(cx, n.y + 15, num, DF.num, 500, 'var(--um-muted)', max, 'c-st') : '') + dfdNameSvg(n, ls, cx, n.y + DF.band, n.y + n.h, max));
  },
});
// a data store: Yourdon's two lines with the number before the name, or Gane and Sarson's rectangle open on the right,
// its number in an id box on the left
const dfdStoreParts = n => { const num = String(n.number ?? ''), ls = dfdName(n.label, 2), nw = num ? Math.min(DF.nmax, textW(num, DF.num)) : 0, ib = Math.max(28, Math.ceil(nw) + 12), tw = dfdTextW(ls);
  return { num, ls, nw, ib, w: Math.ceil(Math.max(DF.minW, ib + tw + 2 * DF.pad, nw + 8 + tw + 2 * DF.pad)), h: Math.max(36, ls.length * DF.lh + 16) }; };
const dfdStore = skin => ({
  size: n => { const p = dfdStoreParts(n); return { w: p.w, h: p.h }; },
  ...dfdSquare,
  draw(n, c, f) {
    const { num, ls, nw, ib } = dfdStoreParts(n), { x, y, w, h } = n, mask = `<path d="${dfdRect(x, y, w, h)}" class="n-mask"/>`;
    if (skin === 'yourdon') { const tx = x + DF.pad + (num ? nw + 8 : 0), max = x + w - DF.pad - tx;
      return dfdNode(n, 'store', mask + `<path d="${dfdRect(x, y, w, h)}" fill="${f}" stroke="none"/><path d="M${r2(x)} ${r2(y)}H${r2(x + w)}M${r2(x)} ${r2(y + h)}H${r2(x + w)}" class="n-body" fill="none" stroke="${c}"/>`
        + (num ? dfdText(x + DF.pad, y + h / 2 + 4, num, DF.num, 500, 'var(--um-muted)', nw + 1, 'c-st', 'start') : '') + dfdNameSvg(n, ls, tx + max / 2, y, y + h, max)); }
    const max = w - ib - 2 * DF.pad;
    return dfdNode(n, 'store', mask + `<path d="${dfdRect(x, y, w, h)}" fill="${f}" stroke="none"/><path d="M${r2(x + w)} ${r2(y)}H${r2(x)}V${r2(y + h)}H${r2(x + w)}M${r2(x + ib)} ${r2(y)}V${r2(y + h)}" class="n-body" fill="none" stroke="${c}"/>`
      + (num ? dfdText(x + ib / 2, y + h / 2 + 4, num, DF.num, 500, 'var(--um-muted)', ib - 6, 'c-st') : '') + dfdNameSvg(n, ls, x + ib + DF.pad + max / 2, y, y + h, max));
  },
});
// an external entity: a rectangle; in Gane and Sarson a 4 px shadow inside the box, at its right and bottom
const dfdEntityParts = n => { const ls = dfdName(n.label, 3); return { ls, w: Math.ceil(Math.max(DF.minW, dfdTextW(ls) + 2 * DF.pad + DF.shadow)), h: ls.length * DF.lh + 16 + DF.shadow }; };
const dfdEntity = skin => ({
  size: n => { const p = dfdEntityParts(n); return { w: p.w, h: p.h }; },
  ...dfdSquare,
  draw(n, c, f) {
    const { ls } = dfdEntityParts(n), { x, y, w, h } = n, s = skin === 'yourdon' ? 0 : DF.shadow;
    const body = s ? `<path d="${dfdRect(x, y, w, h)}" class="n-mask"/><path d="${dfdRect(x + s, y + s, w - s, h - s)}" class="n-det" fill="${c}" stroke="${c}"/><path d="${dfdRect(x, y, w - s, h - s)}" class="n-body" fill="${f}" stroke="${c}"/>` : dfdBody(dfdRect(x, y, w, h), c, f);
    return dfdNode(n, 'entity', body + dfdNameSvg(n, ls, x + (w - s) / 2, y, y + h - s, w - s - 2 * DF.pad));
  },
});
for (const skin of ['yourdon', 'gane-sarson']) for (const [kind, make] of [['process', dfdProcess], ['store', dfdStore], ['entity', dfdEntity]]) {
  const S = SHAPE[`dfd-${kind}-${skin}`] = make(skin); S.face = n => [n.y, n.y + n.h]; S.ports = (n, side, k = 1) => portsOn(S, n, side, k); }

/* ---- the model read: its elements, the lines a view draws, its levels ---- */
function dfdIndex(model) {
  const at = new Map(), path = new Map(), views = new Map(), E = new Map(), nodeSet = new Set(), openSet = new Set(), byOpen = new Map(), shownCache = new Map();
  DFD_ARR(model && model.nodes).forEach((x, i) => {
    if (!DFD_OBJ(x)) return;
    nodeSet.add(x.id);
    if (x.type === 'dfd.Process') openSet.add(x.opensView);
    if (typeof x.id === 'string' && !at.has(x.id)) {
      at.set(x.id, x); path.set(x.id, `nodes[${i}]`);
      if (x.type === 'dfd.Process' && !byOpen.has(x.opensView)) byOpen.set(x.opensView, x);
    }
  });
  DFD_ARR(model && model.edges).forEach(e => { if (DFD_OBJ(e) && typeof e.id === 'string' && !E.has(e.id)) E.set(e.id, e); });
  const defLines = [...E.values()].filter(e => DFD_LINES.includes(e.type));
  const defDeg = new Map(), defByRep = new Map();
  for (const e of defLines) {
    if (!nodeSet.has(e.from) || !nodeSet.has(e.to)) continue;
    defDeg.set(e.from, (defDeg.get(e.from) || 0) + 1);
    if (e.to !== e.from) defDeg.set(e.to, (defDeg.get(e.to) || 0) + 1);
  }
  defLines.forEach((e, idx) => {
    if (!nodeSet.has(e.from) || !nodeSet.has(e.to)) return;
    const rep = (defDeg.get(e.from) || 0) <= (defDeg.get(e.to) || 0) ? e.from : e.to;
    let bucket = defByRep.get(rep);
    if (!bucket) defByRep.set(rep, bucket = []);
    bucket.push([idx, e]);
  });
  DFD_ARR(model && model.views).forEach(v => { if (DFD_OBJ(v) && typeof v.id === 'string' && !views.has(v.id)) views.set(v.id, v); });
  const shownOf = v => { if (!DFD_OBJ(v)) return new Set(); let s = shownCache.get(v); if (!s) shownCache.set(v, s = new Set(DFD_ARR(v.nodeIds))); return s; };
  const ty = id => (at.get(id) || {}).type, proc = id => ty(id) === 'dfd.Process';
  const name = id => { const x = at.get(id); if (!x) return String(id); const k = dfdNum(x); return (k ? k + ' ' : '') + elName(x); };
  const q = id => `${(DFD_WORD[ty(id)] || 'element').toLowerCase()} "${name(id)}"`;
  const parentOf = vid => byOpen.get(vid) || null; // the process a view is the level of
  // a level: the view a process opens, its parent view, and its own processes, those it shows and its parent view does not
  const levelCache = new Map();
  const level = p => {
    if (levelCache.has(p)) return levelCache.get(p);
    const v = views.get((at.get(p) || {}).opensView), pv = v && views.get(v.parent), up = shownOf(pv);
    let kids = null;
    const L = v ? { v, pv, up, shown: shownOf(v), get kids() { return (kids ||= DFD_ARR(v.nodeIds).filter(id => proc(id) && id !== p && !up.has(id))); } } : null;
    levelCache.set(p, L);
    return L;
  };
  const I = { at, path, views, E, defLines, defByRep, nodeSet, openSet, shownOf, ty, proc, name, q, level, parentOf };
  // the flows: the data flows, and a line of no family a dfd view lists, which it draws as a data flow (dfdFlow, audit 29)
  const asFlow = new Set(); views.forEach(v => { if (v.diagram === 'dfd' && Array.isArray(v.edges)) dfdLines(model, v, I).forEach(e => { if (dfdFlow(e)) asFlow.add(e); }); });
  I.flows = typedLines(model, v => v.diagram === 'dfd').filter(([e]) => DFD_OBJ(e) && (e.type === 'dfd.DataFlow' || asFlow.has(e)));
  return I;
}
// the lines drawn: those the view lists, or with no list the model's of this type's kinds, between two nodes it shows; on a
// level (a view a process opens) with no list, not those with both ends on its parent view: they are the parent level's,
// and reach the level only through its own processes (Yourdon and DeMarco's levelling)
function dfdLines(model, view, I) {
  const listed = Array.isArray(view.edges);
  if (I) {
    const shown = I.shownOf(view);
    const lv = !listed && view.parent !== view.id && I.openSet.has(view.id);
    const pv = lv && view.parent != null ? (typeof view.parent === 'string' ? I.views.get(view.parent) : DFD_ARR(model.views).find(v => DFD_OBJ(v) && v.id === view.parent)) : null;
    const up = lv && pv ? I.shownOf(pv) : null;
    if (listed) {
      const seen = new Set(), out = [];
      for (const x of view.edges) {
        const e = typeof x === 'string' ? I.E.get(x) : x;
        if (!DFD_OBJ(e) || seen.has(e) || typeof e.id !== 'string') continue;
        seen.add(e);
        if (shown.has(e.from) && shown.has(e.to) && I.nodeSet.has(e.from) && I.nodeSet.has(e.to)) out.push(e);
      }
      return out;
    }
    if (shown.size >= I.defLines.length) {
      return I.defLines.filter(e => shown.has(e.from) && shown.has(e.to) && I.nodeSet.has(e.from) && I.nodeSet.has(e.to) && !(up && up.has(e.from) && up.has(e.to)));
    }
    const hits = [];
    for (const id of shown) {
      const bucket = I.defByRep.get(id);
      if (!bucket) continue;
      for (let j = 0; j < bucket.length; j++) {
        const pair = bucket[j], e = pair[1];
        if (shown.has(e.from) && shown.has(e.to) && !(up && up.has(e.from) && up.has(e.to))) hits.push(pair);
      }
    }
    if (hits.length > 1) {
      let ordered = true;
      for (let j = 1; j < hits.length; j++) if (hits[j][0] < hits[j - 1][0]) { ordered = false; break; }
      if (!ordered) hits.sort((a, b) => a[0] - b[0]);
    }
    return hits.map(h => h[1]);
  }
  const E = new Map(); DFD_ARR(model.edges).forEach(e => { if (DFD_OBJ(e) && typeof e.id === 'string' && !E.has(e.id)) E.set(e.id, e); });
  const shown = new Set(DFD_ARR(view.nodeIds)), list = listed ? [...new Set(view.edges.map(x => (typeof x === 'string' ? E.get(x) : x)))] : [...E.values()].filter(e => DFD_LINES.includes(e.type));
  const lv = !listed && view.parent !== view.id && DFD_ARR(model.nodes).some(x => DFD_OBJ(x) && x.type === 'dfd.Process' && x.opensView === view.id);
  const up = new Set(lv ? DFD_ARR((DFD_ARR(model.views).find(v => DFD_OBJ(v) && v.id === view.parent) || {}).nodeIds) : []);
  // and only between nodes the model holds: a view's id that is no node draws nothing, so describe() reads nothing (audit 25)
  const at = new Set(DFD_ARR(model.nodes).filter(DFD_OBJ).map(x => x.id));
  return list.filter(e => DFD_OBJ(e) && typeof e.id === 'string' && shown.has(e.from) && shown.has(e.to) && at.has(e.from) && at.has(e.to) && !(up.has(e.from) && up.has(e.to)));
}
const dfdShown = (I, v) => [...new Set(DFD_ARR(v.nodeIds))].filter(id => I.at.has(id));
function dfdFlowCounts(I, lines, view) {
  const gone = goneIn(view, k => I.at.get(k)), allIn = new Map(), allOut = new Map(), liveIn = new Map(), liveOut = new Map();
  const bump = (m, id) => m.set(id, (m.get(id) || 0) + 1);
  for (const e of lines) {
    if (!dfdFlow(e) || e.from === e.to) continue;
    bump(allOut, e.from); bump(allIn, e.to);
    if (liveLine(e, gone)) { bump(liveOut, e.from); bump(liveIn, e.to); }
  }
  return id => gone(id) ? [allIn.get(id) || 0, allOut.get(id) || 0] : [liveIn.get(id) || 0, liveOut.get(id) || 0];
}
// accessible names (A1): "Process 1 Take order, opens level 1 Take order, 2 flows in, 2 out"; a flow: "Data flow basket from Customer to 1 Take order"
// view: the flows counted as the model after counts them on the diff page, not one diff() drew back removed nor one to or from
// a card it drew back removed; a card itself removed counts what it had, the model before's (audit 56)
function dfdNodeName(I, id, countsOrLines, view) {
  const x = I.at.get(id); if (x.type === 'uml.Comment') return 'Comment: ' + elName(x);
  const counts = typeof countsOrLines === 'function' ? countsOrLines : dfdFlowCounts(I, countsOrLines, view), [ins, outs] = counts(id);
  const v = x.type === 'dfd.Process' && I.views.get(x.opensView);
  return `${dfdWord(x.type)} ${I.name(id)}${v ? `, opens level ${labelOr(v.title, v.id)}` : ''}, ${dfdPlural(ins, 'flow')} in, ${outs} out`;
}
// a node's kind in words, the word its keyword gives (dfdKeyword): "Element" for none or a dfd kind the view does not know (the
// typo dfd.Entity), so a screen reader does not hear an external entity either (audit 45)
const dfdWord = t => DFD_WORD[t] || (dfdKeyword(t) === 'element' ? 'Element' : snKindName(t));
// a listed line of another family by its own kind, plain, "Association", never "Comment link" (audit 26); one of no family
// (no type, "constructor") a data flow, as audit 9 draws it
const dfdOther = e => typeof e.type === 'string' && e.type.includes('.') && !DFD_LINES.includes(e.type);
// a line drawn as a data flow: one, or one of no family; keyed, counted and checked as one too, as it is drawn (audit 29)
const dfdFlow = e => e.type === 'dfd.DataFlow' || (e.type !== 'uml.CommentLink' && !dfdOther(e));
const dfdLineName = (I, e) => `${dfdOther(e) ? snKindName(e.type) : e.type === 'uml.CommentLink' ? 'Comment link' : 'Data flow'}${DFD_HAS(e.label) ? ' ' + e.label : ''} from ${I.name(e.from)} to ${I.name(e.to)}`;
// reading order: the processes by number, then the stores, the entities and the rest as the view lists them, then the lines
function dfdOrder(I, ids, lines) {
  const rank = id => ['dfd.Process', 'dfd.DataStore', 'dfd.ExternalEntity'].indexOf(I.ty(id)) + 1 || 4, byNum = (a, b) => DFD_NUM_ORDER(dfdNum(I.at.get(a)), dfdNum(I.at.get(b)));
  return [...[...ids].sort((a, b) => rank(a) - rank(b) || (rank(a) === 1 ? byNum(a, b) : 0)), ...lines.map(e => e.id)];
}

/* ---- the legend: each symbol drawn, in the view's skin, and the line kinds ---- */
const DFD_GLYPH = {
  'process-yourdon': '<ellipse cx="14" cy="8" rx="12" ry="6.5" fill="var(--um-panel)"/>', 'process-gane-sarson': '<rect x="3" y="1.5" width="22" height="13" rx="3" fill="var(--um-panel)"/><path d="M3 5.5H25"/>',
  'store-yourdon': '<path d="M2 3H26M2 13H26"/>', 'store-gane-sarson': '<path d="M26 3H2V13H26M8 3V13"/>',
  'entity-yourdon': '<rect x="3" y="2" width="22" height="12" fill="var(--um-panel)"/>', 'entity-gane-sarson': '<rect x="5" y="4" width="21" height="11" fill="var(--um-muted)"/><rect x="3" y="2" width="21" height="11" fill="var(--um-panel)"/>',
  'dfd.DataFlow': '<path d="M2 8H17"/><path d="M17 4L26 8L17 12Z" fill="var(--um-muted)"/>', 'uml.CommentLink': '<path d="M2 8H26" stroke-dasharray="3 2"/>',
};
const DFD_SAYS = { process: 'transforms the data flowing in into the data flowing out', store: 'holds data at rest', entity: 'outside the system: a source or a sink of data',
  'dfd.DataFlow': 'data moving, named by what it carries', 'uml.CommentLink': 'what a comment is about' };
const dfdLegendItem = (glyph, name, says) => `<span class="lgi" title="${esc(name + ' — ' + says)}"><svg class="lgs" viewBox="0 0 28 16" aria-hidden="true"><g stroke="var(--um-muted)" stroke-width="1.4" stroke-linejoin="round" fill="none">${glyph}</g></svg><b>${esc(name)}</b><span>${esc(says)}</span></span>`;
const dfdLegend = (I, ids, lines, skin) => [
  ...['process', 'store', 'entity'].filter(k => ids.some(id => DFD_KIND[I.ty(id)] === k)).map(k => dfdLegendItem(DFD_GLYPH[`${k}-${skin}`], DFD_WORD[Object.keys(DFD_KIND).find(t => DFD_KIND[t] === k)], DFD_SAYS[k])),
  // a node of no DFD kind, drawn as a plain box with its keyword (dfdKeyword), and a comment, drawn as a note: each keyed, as the
  // flowchart and C4 key theirs (audit 44)
  ...(ids.some(id => !DFD_KIND[I.ty(id)] && I.ty(id) !== 'uml.Comment') ? [dfdLegendItem('<rect x="3" y="2" width="22" height="12" fill="var(--um-panel)"/><path d="M9 6H19" stroke-width="1"/>', 'Element', 'a kind this view does not draw as its own')] : []),
  ...(ids.some(id => I.ty(id) === 'uml.Comment') ? [dfdLegendItem('<path d="M4 3H20L24 7V13H4Z"/>', 'Comment', 'a note on the diagram')] : []),
  ...DFD_LINES.filter(t => lines.some(e => (t === 'dfd.DataFlow' ? dfdFlow(e) : e.type === t))).map(t => dfdLegendItem(DFD_GLYPH[t], t === 'dfd.DataFlow' ? 'Data flow' : 'Comment link', DFD_SAYS[t])),
  // a listed line of another family, drawn plain (dfdOther): "Line", as the object and component views key it (audit 27)
  ...(lines.some(dfdOther) ? [dfdLegendItem('<path d="M2 8H26"/>', 'Line', 'a kind of line this view does not draw as its own')] : [])];

/* ---- the view laid out (§7): labels cut at 280 with room made for them (labelGaps); a gap of 64 px, as 48 laid a label of
   22-data-flow.json on a line, down (the note's §7.3, amended) ---- */
// a node of no DFD kind (none, a typo such as dfd.Entity, another notation's): a box headed by its kind's keyword, «element» for
// none or a dfd kind the view does not know, «class» for uml.Class, so it is not read as an external entity (audit 44)
const dfdKeyword = t => (typeof t === 'string' && /^(?!dfd\.)[^.]+\.\w/.test(t) ? t.split('.').pop().replace(/^./, c => c.toLowerCase()) : 'element');
const DFD_END = { __proto__: null, 'dfd.DataFlow': { from: 'none', to: 'arrow' }, 'uml.CommentLink': { from: 'none', to: 'none', dashed: true } };
function dfdGeo({ model, view, pos, memo }) {
  const I = dfdIndex(model), ids = dfdShown(I, view), lines = dfdLines(model, view, I), counts = dfdFlowCounts(I, lines, view), skin = dfdSkin(view), P = id => (pos && Object.hasOwn(pos, id) ? pos[id] : [0, 0]);
  const nodes = ids.map(id => { const x = I.at.get(id), k = DFD_KIND[x.type];
    const d = { id, label: elName(x), type: x.type || 'dfd.Process', kind: 'file', ...(k ? { shape: `dfd-${k}-${skin}`, number: dfdNum(x) } : x.type === 'uml.Comment' ? { shape: 'note' } : { shape: 'classifier', stereotypes: [dfdKeyword(x.type)], compartments: [] }),
      aria: dfdNodeName(I, id, counts, view), saysOpens: !!(x.type === 'dfd.Process' && I.views.get(x.opensView)), col: P(id)[0], row: P(id)[1] };
    return { ...d, ...SHAPE[d.shape].size(d) }; });
  const edges = lines.map(e => ({ id: e.id, _id: e.id, type: e.type, from: e.from, to: e.to, ...(DFD_HAS(e.label) ? { label: String(e.label), cut: 280 } : {}),
    end: dfdOther(e) ? { from: 'none', to: 'none' } : DFD_END[e.type] || DFD_END['dfd.DataFlow'], aria: dfdLineName(I, e), ...(DFD_OBJ(e.style) || typeof e.style === 'string' ? { style: e.style } : {}) }));
  const g = layoutTyped({ nodes, edges, direction: view.direction === 'down' ? 'down' : 'right', gap: 64, rgap: 56, labelGaps: true, repair: false, reroute: false }, memo);
  return { ...g, legend: dfdLegend(I, ids, lines, skin), order: dfdOrder(I, ids, lines) }; // a new object: what layoutTyped returned is never edited (§2.6)
}

/* ---- validators (§6.4, §7.3). Each problem: { level, rule, path, message, ids }; on the whole model, once a type ---- */
const DFD_RULES = {
  'dfd-flow-process': 'a flow has a process at one end at least: no flow between two stores, two entities, or an entity and a store',
  'dfd-process-io': 'a process has a flow in and a flow out',
  'dfd-flow-label': 'a flow to or from a process has a label',
  'dfd-numbers': 'a level\'s processes are numbered under their parent process\'s (1.1, 1.2 under 1); no number is used twice',
  'dfd-balance': 'the flows between a process and the rest of its level match its level\'s flows across the level\'s edge, by label, far end and direction',
  'dfd-level': 'a process opens a dfd view whose parent is a view showing the process; the level is that process\'s alone and does not show it',
  'dfd-notation': 'a dfd view\'s notation is yourdon or gane-sarson',
};
const dfdRead = (o, k) => (DFD_OBJ(o) && typeof k === 'string' && Object.hasOwn(o, k) ? o[k] : null);
const dfdOvGone = (view, id) => {
  if (!DFD_OBJ(view)) return false;
  const ov = dfdRead(view.nodeOverrides, id);
  if (ov && isGone(ov)) return true;
  return DFD_OBJ(view.diffMarks) && dfdRead(view.diffMarks.marks, id) === 'removed';
};
const dfdLineRemoved = (view, e) => isGone(e) || (DFD_OBJ(e) && typeof e.id === 'string' && DFD_OBJ(view) && DFD_OBJ(view.diffMarks) && dfdRead(view.diffMarks.marks, e.id) === 'removed');
function dfdProblems(model) {
  const I = dfdIndex(model), out = [], say = (level, rule, path, ids, msg) => out.push({ level, rule, path, ids: ids.filter(x => x != null), message: `${rule}: ${msg}` });
  const procs = [...I.at.values()].filter(x => !isGone(x) && x.type === 'dfd.Process'), hasIn = new Set(), hasOut = new Set();
  const isProc = id => { const x = I.at.get(id); return !!x && !isGone(x) && x.type === 'dfd.Process'; };
  let extra = null;
  const known = () => (extra ||= extraEnds(model, I.at));
  const qe = (id, K, boxes) => {
    if (I.at.has(id)) return I.q(id);
    const x = K.at.get(id) || boxes.get(id);
    if (!DFD_OBJ(x)) return `element "${String(id)}"`;
    const w = DFD_HAS(x.type) ? (DFD_WORD[x.type] || (String(x.type).includes('.') ? snKindName(x.type) : String(x.type))).toLowerCase()
      : boxes.has(id) && !K.at.has(id) ? 'box'
        : K.mem.has(id) ? 'member'
          : K.edge.has(id) ? 'line'
            : K.frag.has(id) ? 'fragment'
              : 'element';
    return `${w} "${elName(x)}"`;
  };
  I.flows.forEach(([e, path]) => {
    if (isGone(e)) return;
    const bothTop = I.at.has(e.from) && I.at.has(e.to);
    if (bothTop && !isGone(I.at.get(e.from)) && !isGone(I.at.get(e.to)) && e.from !== e.to) { hasOut.add(e.from); hasIn.add(e.to); }
    let K = null, boxes = null;
    if (!bothTop) {
      K = known();
      const vm = /^views\[(\d+)\]\./.exec(path);
      boxes = vm ? (K.viewBoxes.get(+vm[1]) || new Map()) : K.allBoxes;
      const hasEnd = id => I.at.has(id) || K.at.has(id) || boxes.has(id);
      if (!hasEnd(e.from) || !hasEnd(e.to)) return;
    }
    const a = bothTop ? I.q(e.from) : qe(e.from, K, boxes), b = bothTop ? I.q(e.to) : qe(e.to, K, boxes);
    if (!isProc(e.from) && !isProc(e.to)) say('warning', 'dfd-flow-process', path, [e.id, e.from, e.to], `${e.id} runs from ${a} to ${b}: a flow has a process at one end at least`);
    else if (!DFD_HAS(e.label)) say('warning', 'dfd-flow-label', path, [e.id], `${e.id}, from ${a} to ${b}, has no label: a flow is named by the data it carries`); });
  procs.forEach(p => { const miss = [!hasIn.has(p.id) && 'in', !hasOut.has(p.id) && 'out'].filter(Boolean);
    if (miss.length) say('warning', 'dfd-process-io', I.path.get(p.id), [p.id], `${I.q(p.id)} has no flow ${miss.join(' and no flow ')}`); });
  // numbers: none used twice among processes, nor among stores; a level's processes under their parent's
  for (const t of ['dfd.Process', 'dfd.DataStore']) { const by = new Map();
    I.at.forEach(x => { if (!isGone(x) && x.type === t) { const n = dfdNum(x); if (n) { let g = by.get(n); if (!g) by.set(n, g = []); g.push(x.id); } } });
    by.forEach((list, k) => { if (list.length > 1) say('warning', 'dfd-numbers', I.path.get(list[1]), list, `${list.length} ${t === 'dfd.Process' ? 'processes' : 'stores'} are numbered ${k}: ${list.map(id => JSON.stringify(elName(I.at.get(id)))).join(', ')}`); }); }
  const liveShownCache = new Map(), liveShown = v => {
    if (!DFD_OBJ(v)) return new Set();
    let s = liveShownCache.get(v);
    if (!s) liveShownCache.set(v, s = new Set(DFD_ARR(v.nodeIds).filter(id => !isGone(I.at.get(id)) && !dfdOvGone(v, id))));
    return s;
  };
  procs.forEach(p => { const L = I.level(p.id), n = dfdNum(p); if (!L || L.v.diagram !== 'dfd' || !n || I.parentOf(L.v.id) !== p) return;
    const re = new RegExp(`^${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\.\\d+$`);
    L.kids.filter(id => !isGone(I.at.get(id)) && !dfdOvGone(L.v, id) && !re.test(dfdNum(I.at.get(id)))).forEach(id =>
      say('warning', 'dfd-numbers', I.path.get(id), [id, p.id], `${I.q(id)}, on the level of ${I.q(p.id)}, is numbered ${dfdNum(I.at.get(id)) || 'nothing'}: its number is ${n}.1, ${n}.2, …`)); });
  // a level: a dfd view whose parent shows the process; then balanced (§6.4), each pair by label, far end and direction
  const drawnCache = new Map(), drawn = v => { let d = drawnCache.get(v); if (!d) { const s = liveShown(v); drawnCache.set(v, d = dfdLines(model, v, I).filter(e => dfdFlow(e) && !dfdLineRemoved(v, e) && s.has(e.from) && s.has(e.to))); } return d; };
  const key = (e, mine) => { const o = e.from === mine ? e.to : e.from; return [e.from === mine ? 'out' : 'in', o, String(e.label ?? '').trim()]; };
  const outerMap = new Map(), outerOf = (pv, pid) => { let byP = outerMap.get(pv);
    if (!byP) { byP = new Map(); outerMap.set(pv, byP);
      for (const e of drawn(pv)) { if (e.from === e.to) continue;
        for (const end of [e.from, e.to]) { let list = byP.get(end); if (!list) byP.set(end, list = []); list.push([e, key(e, end)]); } } }
    return byP.get(pid) || []; };
  procs.filter(p => p.opensView != null).forEach(p => { const L = I.level(p.id), path = I.path.get(p.id);
    const upLive = L && L.pv ? liveShown(L.pv) : L ? L.up : null, shownLive = L ? liveShown(L.v) : null;
    const first = L && I.parentOf(L.v.id), bad = !L ? `opens "${p.opensView}", which is no view` : L.v.diagram !== 'dfd' ? `opens "${L.v.id}", a ${L.v.diagram || 'map'} view, not a level`
      : L.v === L.pv ? `opens "${L.v.id}", whose parent view is itself` : !upLive.has(p.id) ? `opens "${L.v.id}", whose parent view ${L.pv ? `"${L.pv.id}" does not show it` : `is ${L.v.parent == null ? 'not given' : `"${L.v.parent}", which is no view`}`}`
        : first !== p ? `opens "${L.v.id}", which ${I.q(first.id)} opens already: a level is one process's` : shownLive.has(p.id) ? `opens "${L.v.id}", which shows the process itself: its level shows its parts` : '';
    if (bad) return say('warning', 'dfd-level', path, [p.id, ...(first && first !== p ? [first.id] : [])], `${I.q(p.id)} ${bad}`);
    // the flows each view draws: the process's on its parent view; on the level, those across the edge of its own processes,
    // but to a store the parent view does not show (a local store)
    const kids = new Set(L.kids.filter(id => shownLive.has(id)));
    const outer = outerOf(L.pv, p.id);
    const inner = drawn(L.v).filter(e => { const o = kids.has(e.from) ? e.to : e.from; return kids.has(e.from) !== kids.has(e.to) && o !== p.id && (upLive.has(o) || I.ty(o) !== 'dfd.DataStore'); }).map(e => [e, key(e, kids.has(e.from) ? e.from : e.to)]);
    const buckets = new Map(), head = new Map(), used = new Uint8Array(inner.length);
    inner.forEach(([, k], idx) => { const ks = k.join('\u0001'); let q = buckets.get(ks); if (!q) buckets.set(ks, q = []); q.push(idx); });
    const miss = outer.filter(([, k]) => { const ks = k.join('\u0001'), q = buckets.get(ks), h = head.get(ks) || 0;
      if (q && h < q.length) { used[q[h]] = 1; head.set(ks, h + 1); return false; } return true; });
    const left = inner.filter((_, idx) => !used[idx]);
    if (!miss.length && !left.length) return;
    const said = ([e, [dir, o, l]]) => `"${l}" ${dir === 'in' ? 'in from' : 'out to'} ${I.q(o)} (${e.id})`, lv = `level "${labelOr(L.v.title, L.v.id)}"`;
    // a warning, not an error (the maintainer's decision of 16 Nov 2026): a level out of balance is a modelling issue, and
    // normal partway through an edit, so a delete or hide on one level never leaves an error
    say('warning', 'dfd-balance', path, [p.id, ...miss.map(([e]) => e.id), ...left.map(([e]) => e.id)], `${I.q(p.id)} does not balance with ${lv}: ${[
      miss.length ? `its flow${miss.length > 1 ? 's' : ''} ${miss.map(said).join(', ')} ${miss.length > 1 ? 'have' : 'has'} none at the level` : '',
      left.length ? `the level's flow${left.length > 1 ? 's' : ''} ${left.map(said).join(', ')} ${left.length > 1 ? 'are' : 'is'} not the process's` : ''].filter(Boolean).join('; ')}`); });
  DFD_ARR(model && model.views).forEach((v, i) => { if (DFD_OBJ(v) && v.diagram === 'dfd' && v.notation != null && v.notation !== 'yourdon' && v.notation !== 'gane-sarson')
    say('warning', 'dfd-notation', `views[${i}].notation`, [v.id], `${jsonText(String(v.id))} has notation ${jsonText(String(v.notation))}, drawn as yourdon: write yourdon or gane-sarson`); });
  return out;
}

/* ---- describe(): the view in sentences, each element by its accessible name in reading order, then each line ---- */
function dfdDescribe(model, viewId) {
  const v = DFD_ARR(model && model.views).find(x => DFD_OBJ(x) && x.id === viewId); if (!v) throw new Error(`umlimator: no view ${jsonText(viewId)}`);
  const I = dfdIndex(model), ids = dfdShown(I, v), lines = dfdLines(model, v, I), counts = dfdFlowCounts(I, lines, v), by = new Map(lines.map(e => [e.id, e])), up = I.parentOf(v.id);
  return [`${labelOr(v.title, v.id)}: a data flow diagram${up ? `, the level of ${I.q(up.id)},` : ''} of ${dfdPlural(ids.length, 'element')} and ${dfdPlural(lines.length, 'line')}.`,
    ...dfdOrder(I, ids, lines).map(id => (by.has(id) ? dfdLineName(I, by.get(id)) : dfdNodeName(I, id, counts, v)) + '.')].join('\n');
}

/* ---- editing (§6.1, §7.3) ---- */
const dfdUsed = model => { const used = new Set(); usedIds(model, used); return used; };
// a free id: base, else base-2, base-3, …; numbered (the palette's): base1, base2, …. Taken once given
const dfdFree = (used, base, numbered) => { let k = 1, id = numbered ? base + 1 : base; while (used.has(id)) id = base + (numbered ? '' : '-') + ++k; used.add(id); return id; };
// the next free number of a type after pre: pre1, pre2, …
const dfdFreeNum = (I, type, pre) => { const taken = new Set([...I.at.values()].filter(x => x.type === type).map(dfdNum)); let k = 1; while (taken.has(pre + k)) k++; return pre + k; };
// the next free number: under the view's parent process (1.1, 1.2 under 1), else 1, 2, …; a store's D1, D2, …
function dfdNextNumber(model, view, type) {
  const I = dfdIndex(model), up = type === 'dfd.Process' && I.parentOf(view.id);
  return dfdFreeNum(I, type, type === 'dfd.DataStore' ? 'D' : up && dfdNum(up) ? dfdNum(up) + '.' : '');
}
// the palette's add: a process or a store with the next free number
function dfdAdd(model, view, entry, label) {
  if (!['dfd.Process', 'dfd.DataStore'].includes(entry.type)) return null;
  const id = dfdFree(dfdUsed(model), entry.type === 'dfd.Process' ? 'process' : 'store', true);
  return [{ op: 'add', element: { id, type: entry.type, ...(label ? { label } : {}), props: { number: dfdNextNumber(model, view, entry.type) } }, view: view.id }];
}
/* D on a selected process that opens no view (§6.1): its level, in one transaction. The new view (<id>-level, the next
   free) shows the far ends of the process's flows drawn on this view and one child process, numbered <n>.1 (the next
   free under <n>) and named as its parent; each of those flows is copied with the process's end moved to the child, so the level balances from the start */
function dfdKey(model, view, ids, key) {
  if (key !== 'd' && key !== 'D') return null;
  const I = dfdIndex(model), p = ids.length === 1 && I.proc(ids[0]) ? I.at.get(ids[0]) : null; if (!p) return null;
  if (p.opensView != null) return { error: `${I.q(p.id)} opens "${p.opensView}" already: Enter opens it` };
  // a process this view alone holds (view.nodes): no other view can show it, so no level can be its, as C4's D refuses (audit 31)
  if (DFD_ARR(view && view.nodes).some(x => DFD_OBJ(x) && x.id === p.id)) return { error: `${I.q(p.id)} lives in this view only: no other view can show it` };
  const used = dfdUsed(model), n = dfdNum(p), kn = dfdFreeNum(I, 'dfd.Process', n ? n + '.' : '');
  // a far end this view alone holds (view.nodes) no other view can show: it and its flow stay out, said (audit 25)
  const own = new Set(DFD_ARR(view.nodes).filter(x => DFD_OBJ(x) && I.at.get(x.id) === x).map(x => x.id)), far = e => (e.from === p.id ? e.to : e.from);
  const all = dfdLines(model, view).filter(e => dfdFlow(e) && (e.from === p.id) !== (e.to === p.id)), flows = all.filter(e => !own.has(far(e)));
  const out = [...new Set(all.filter(e => own.has(far(e))).map(far))].map(I.name);
  const vid = dfdFree(used, p.id + '-level'), kid = dfdFree(used, `${p.id}-${kn}`), title = `${n ? n + ' ' : ''}${elName(p)}`;
  return { commands: [
    { op: 'addView', view: { id: vid, diagram: 'dfd', title, parent: view.id, ...(view.notation != null ? { notation: view.notation } : {}), ...(view.direction != null ? { direction: view.direction } : {}),
      nodeIds: [...new Set(flows.map(far))] } },
    { op: 'add', element: { id: kid, type: 'dfd.Process', ...(p.label != null ? { label: p.label } : {}), props: { number: kn } }, view: vid },
    ...flows.map(e => ({ op: 'add', element: { id: dfdFree(used, `${e.id}-${kn}`), type: 'dfd.DataFlow', from: e.from === p.id ? kid : e.from, to: e.to === p.id ? kid : e.to, ...(e.label != null ? { label: e.label } : {}) } })),
    { op: 'set', id: p.id, path: 'opensView', value: vid }],
  say: out.length ? `Made level ${title} with ${dfdPlural(flows.length, 'flow')}; ${out.join(', ')} ${out.length > 1 ? 'live' : 'lives'} in this view only, so ${out.length > 1 ? 'their flows stay' : 'its flow stays'} out: Enter opens it`
    : `Made level ${title}, balanced with ${dfdPlural(flows.length, 'flow')}: Enter opens it` };
}

/* Layout by business flow (docs/diagrams/notes/layout-flow.md section 7.2, section 12 step 10), read only in a view with
   arrange "flow": a flow into or out of a data store is a dependency (it ranks nothing), as is a comment link; an external
   entity that only sends goes first, one that only receives last, a data store in the band under the flow. Each by the view's
   flows (dfdLines), read once a view */
const DFD_TY = new WeakMap();
function dfdTy(model, id) {
  if (!DFD_OBJ(model)) return undefined;
  const ns = DFD_ARR(model.nodes);
  let c = DFD_TY.get(model);
  if (!c || c.nodes !== model.nodes || c.len !== ns.length) {
    const map = new Map();
    for (let i = 0; i < ns.length; i++) {
      const n = ns[i];
      if (DFD_OBJ(n) && !map.has(n.id)) map.set(n.id, n.type);
    }
    c = { nodes: model.nodes, len: ns.length, map };
    DFD_TY.set(model, c);
  }
  return c.map.get(id);
}
const dfdFlowRole = (e, model) => !DFD_OBJ(e) ? null : e.type === 'uml.CommentLink' || [e.from, e.to].some(id => dfdTy(model, id) === 'dfd.DataStore') ? 'dep' : 'branch';
const DFD_ENDS = new WeakMap();
function dfdZoneOf(x, model, view) {
  if (!DFD_OBJ(x) || !DFD_OBJ(view)) return null;
  if (x.type === 'dfd.DataStore') return 'under';
  if (x.type !== 'dfd.ExternalEntity') return null;
  const mNodes = model && model.nodes, mEdges = model && model.edges, mLen = DFD_ARR(mNodes).length, eLen = DFD_ARR(mEdges).length;
  const vnLen = DFD_ARR(view.nodeIds).length, veLen = DFD_ARR(view.edges).length;
  let by = DFD_ENDS.get(view);
  if (!by || by.model !== model || by.mNodes !== mNodes || by.mLen !== mLen || by.mEdges !== mEdges || by.eLen !== eLen || by.vNodes !== view.nodeIds || by.vnLen !== vnLen || by.vEdges !== view.edges || by.veLen !== veLen) {
    by = { model, mNodes, mLen, mEdges, eLen, vNodes: view.nodeIds, vnLen, vEdges: view.edges, veLen, ends: new Map() };
    DFD_ENDS.set(view, by);
    dfdLines(model, view).filter(e => e.type !== 'uml.CommentLink' && e.from !== e.to).forEach(e => [[e.from, 0], [e.to, 1]].forEach(([id, k]) => { const s = by.ends.get(id) || [0, 0]; s[k]++; by.ends.set(id, s); }));
  }
  const [out, inn] = by.ends.get(x.id) || [0, 0];
  return out && !inn ? 'first' : inn && !out ? 'last' : null;
}

const DFD_NUMBER = { key: 'number', label: 'Number', kind: 'text' };
const dfdPdfIdx = umlModelMemo(model => {
  const at = new Map(), views = new Map();
  for (const x of DFD_ARR(model && model.nodes)) if (DFD_OBJ(x) && typeof x.id === 'string' && !at.has(x.id)) at.set(x.id, x);
  for (const v of DFD_ARR(model && model.views)) if (DFD_OBJ(v) && typeof v.id === 'string' && !views.has(v.id)) views.set(v.id, v);
  return { at, views };
});
const DFD_TYPE = registerDiagramType('dfd', {
  untypedLine: 'Data flow', // a line of no notation is drawn, named and counted as a data flow (audits 9, 30)
  title: 'data flow diagram',
  elements: [['dfd.Process', 'Process', 'dfd'], ['dfd.DataStore', 'Data store'], ['dfd.ExternalEntity', 'External entity'], ['uml.Comment', 'Comment']].map(([type, label, opens]) => ({ type, label, ...(opens ? { opens } : {}) })),
  lines: [{ type: 'dfd.DataFlow', label: 'Data flow' }, { type: 'uml.CommentLink', label: 'Comment link' }],
  props: { 'dfd.Process': [DFD_NUMBER], 'dfd.DataStore': [DFD_NUMBER], 'dfd.ExternalEntity': [], 'dfd.DataFlow': [], 'uml.CommentLink': [] },
  layout: dfdGeo,
  flowRole: dfdFlowRole,
  zoneOf: dfdZoneOf,
  validate: dfdProblems,
  rules: DFD_RULES,
  describe: dfdDescribe,
  edits: { add: dfdAdd, key: dfdKey, connect: (model, view, from, to, at, line) => commentConnect(model, view, from, to, line) }, // a comment link (audit 46)
  // the model lines the view draws (validate()'s stories read it, audit 38): a level leaves out its parent level's flows
  drawn: (model, view) => dfdLines(model, view).map(e => e.id),
  // the PDF's tables (§9): an element's kind; a process's number and the level it opens, a store's number
  word: (model, id) => { const x = dfdPdfIdx(model).at.get(id); return x && (Object.hasOwn(DFD_WORD, x.type) || dfdKeyword(x.type) === 'element') ? dfdWord(x.type) : null; }, // none or an unknown dfd kind: "Element", as named (audits 27, 45)
  rows: (model, view, id) => { const I = dfdPdfIdx(model), x = I.at.get(id); if (!x || !['dfd.Process', 'dfd.DataStore'].includes(x.type)) return null;
    const v = x.type === 'dfd.Process' && I.views.get(x.opensView); return [...(dfdNum(x) ? [`number ${dfdNum(x)}`] : []), ...(v ? [`opens level ${labelOr(v.title, v.id)}`] : [])]; },
});

export { DFD_TYPE, DFD_RULES, dfdFlowRole, dfdZoneOf, dfdGeo, dfdProblems, dfdDescribe, dfdAdd, dfdKey };
