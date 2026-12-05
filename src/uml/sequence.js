import { registerDiagramType, diagramOf, idTable } from '../core/registry.js';
import { apply } from '../core/apply.js';
import { esc, textW, widest } from '../core/text.js';
import { SHAPE } from '../draw/shapes.js';
import { layoutTimeAxis } from '../layout/timeaxis.js';
import { brLines } from '../typed/draw.js';
import { frame, tagSize, guardSize, useSize } from './frame.js';
import { IA_GONE, interactionWalk, activationBars, replyCallFor, INTERACTION_RULES, interactionProblems, interactionGone, interactionCounts } from './interaction.js';
import { copyOf, usedIds, jsonText, labelOr, elName } from '../core/model.js';
import { umlViewMemo } from './class.js';

/* ---------- the sequence diagram, uml.sequence (work package 3.3, notes/stage-3.md §4 and §5) ----------
   The subset of notes/stage-3.md §4.1: lifelines (`represents`, «actor» as text), messages inline in the view's `edges`
   (call, async, reply, create, delete), interaction uses inline among them, combined fragments in `fragments` (alt, opt,
   loop, par, break) with their operands as members. The meaning (occurrences, bars, reply matching, the shared rules) is
   src/uml/interaction.js; the geometry is src/layout/timeaxis.js; the shapes are src/uml/frame.js. This file joins them:
   the view as layoutTimeAxis's input, its output as svgOf's geometry with names and a reading order (geo.order, S13), the
   type's layers, its validators, describe(), the legend, and the gesture hooks of §5.1, each a pure function that returns
   commands for apply(), null, or { error }. Ships in lib/umlimator-all.js only. */

const SQ_ARR = x => (Array.isArray(x) ? x : []), SQ_OBJ = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const SQ_HAS = x => x != null && x !== '' && !(typeof x === 'string' && x.trim() === ''); // text of only spaces shows nothing, as "" (audit 52)
const SQ_SORTS = ['call', 'async', 'reply', 'create', 'delete'], SQ_OPS = ['alt', 'opt', 'loop', 'par', 'break'];
const SQ_LABEL = { px: 10.5, pad: 12, h: 16, lh: 13 }; // a message's label as svgOf draws a typed line's: 10.5 px text on a backing
// its box: a text the author broke (a Mermaid <br>) a line each, as svgOf draws a label box tall enough for them (audit 22)
const sqLabelSize = t => { const ls = brLines(t); return { w: Math.ceil(widest(ls, l => textW(l, SQ_LABEL.px)) + SQ_LABEL.pad), h: SQ_LABEL.h + (ls.length - 1) * SQ_LABEL.lh }; };
// how each sort is drawn (src/typed/draw.js's ENDS): a call filled, async, reply and create open, reply and create dashed
const SQ_END = { call: { from: 'none', to: 'arrow' }, async: { from: 'none', to: 'open' }, reply: { from: 'none', to: 'open', dashed: true },
  create: { from: 'none', to: 'open', dashed: true }, delete: { from: 'none', to: 'arrow' } };

const sqView = (model, view) => (SQ_OBJ(view) ? view : SQ_ARR(model && model.views).find(v => SQ_OBJ(v) && v.id === view)) || null;
const sqProps = x => (SQ_OBJ(x && x.props) ? x.props : {});
function sqBuild(model) {
  const ns = SQ_ARR(model && model.nodes), es = SQ_ARR(model && model.edges), vs = SQ_ARR(model && model.views);
  const nodeById = new Map(), nodePath = new Map(), edgeById = new Map(), viewIdx = new Map();
  for (let i = 0; i < ns.length; i++) {
    const n = ns[i];
    if (SQ_OBJ(n) && typeof n.id === 'string' && !nodeById.has(n.id)) {
      nodeById.set(n.id, n);
      nodePath.set(n.id, `nodes[${i}]`);
    }
  }
  for (let i = 0; i < es.length; i++) {
    const e = es[i];
    if (SQ_OBJ(e) && !edgeById.has(e.id)) edgeById.set(e.id, [e, `edges[${i}]`]);
  }
  for (let i = 0; i < vs.length; i++) {
    const v = vs[i];
    if (!viewIdx.has(v)) viewIdx.set(v, i);
  }
  return { ns, es, vs, nodeById, nodePath, edgeById, viewIdx };
}
const SQ_CTX_SEEN = new WeakMap(), SQ_NULL_VIEW = Symbol('null-view');
function sqCtx(model, view) {
  if (!SQ_OBJ(model)) return sqBuild(model);
  const ns = Array.isArray(model.nodes) ? model.nodes : null, es = Array.isArray(model.edges) ? model.edges : null, vs = Array.isArray(model.views) ? model.views : null;
  const nn = ns ? ns.length : 0, en = es ? es.length : 0, vn = vs ? vs.length : 0;
  const n0 = nn ? ns[0] : undefined, nLast = nn ? ns[nn - 1] : undefined, e0 = en ? es[0] : undefined, eLast = en ? es[en - 1] : undefined;
  const vk = SQ_OBJ(view) ? view : SQ_NULL_VIEW, c = SQ_CTX_SEEN.get(model);
  if (c && c.nodes === ns && c.edges === es && c.views === vs && c.nn === nn && c.en === en && c.vn === vn
    && c.n0 === n0 && c.nLast === nLast && c.e0 === e0 && c.eLast === eLast && !c.seen.has(vk)) {
    c.seen.add(vk); return c.ctx;
  }
  const ctx = sqBuild(model);
  SQ_CTX_SEEN.set(model, { nodes: ns, edges: es, views: vs, nn, en, vn, n0, nLast, e0, eLast, seen: new Set([vk]), ctx });
  return ctx;
}
// the view's lifelines by id: a model node, or one of the view's own
function sqHeads(model, view, ctx = null) {
  const vAt = new Map(); SQ_ARR(view && view.nodes).forEach(n => { if (SQ_OBJ(n) && typeof n.id === 'string' && !vAt.has(n.id)) vAt.set(n.id, n); });
  let mAt = ctx ? ctx.nodeById : null;
  if (!mAt) { mAt = new Map(); SQ_ARR(model && model.nodes).forEach(n => { if (SQ_OBJ(n) && typeof n.id === 'string' && !mAt.has(n.id)) mAt.set(n.id, n); }); }
  return [...new Set(SQ_ARR(view && view.nodeIds))].map(id => vAt.get(id) ?? mAt.get(id)).filter(Boolean); // listed twice: one head
}
// a message drawn: both its ends lifelines of the view (H, by id), as sqInput's rows are drawn; one to a lifeline the view does
// not list is not (message-ends says it). An interaction use is. The picture's names, describe(), an overview's inline count
// and paths() count these alone (audits 40, 41)
const sqDrawn = H => o => !o.message || (H.has(o.from) && H.has(o.to));
function sqDrawnMessages(model, view, ctx = null) {
  const H = new Set(sqHeads(model, view, ctx).map(n => n.id));
  const vi = ctx ? (ctx.viewIdx.has(view) ? ctx.viewIdx.get(view) : -1) : null;
  return interactionWalk(model, view, ctx ? ctx.edgeById : null, vi).occ.filter(o => o.message && sqDrawn(H)(o));
}
const sqName = elName;
const sqHeadText = n => sqName(n) + (SQ_HAS(sqProps(n).represents) ? ' : ' + sqProps(n).represents : ''); // "api : ShopApi"
const sqStereo = n => SQ_ARR(sqProps(n).stereotypes).filter(SQ_HAS).map(String);
// a message's drawn text: its «stereotypes», then its label (audit 19); F2 takes the «…» off before it sets the label
const sqMsgPre = el => sqStereo(el).map(t => `«${t}»`).join(' '), sqMsgText = el => [sqMsgPre(el), SQ_HAS(el.label) ? String(el.label) : ''].filter(Boolean).join(' ');
const sqOperator = f => { try { return String(sqProps(f).operator ?? ''); } catch { return ''; } }; // a value with no string form: none (audit 46)

/* The view's structure, read once: the walk (interaction.js), each operand's fragment, each fragment's parent and its
   operands, which operand chain each occurrence lies in, and each fragment's block of occurrences (rows lo to hi) */
function sqIndex(model, view, ctx = null) {
  const vi = ctx ? (ctx.viewIdx.has(view) ? ctx.viewIdx.get(view) : -1) : null;
  const w = interactionWalk(model, view, ctx ? ctx.edgeById : null, vi), once = new Set(), frags = SQ_ARR(view.fragments).filter(f => SQ_OBJ(f) && typeof f.id === 'string' && !once.has(f.id) && once.add(f.id)); // listed twice: the first (the core reports it)
  const F = new Map(frags.map(f => [f.id, f])), opOf = new Map(), opEl = new Map(), fragsByOp = new Map(); // operand id → its fragment
  frags.forEach(f => SQ_ARR(f.members).forEach(o => { if (SQ_OBJ(o) && typeof o.id === 'string' && !opOf.has(o.id)) { opOf.set(o.id, f); opEl.set(o.id, o); } }));
  frags.forEach(f => {
    if (f.parent != null && opOf.has(f.parent)) {
      let a = fragsByOp.get(f.parent);
      if (!a) fragsByOp.set(f.parent, a = []);
      a.push(f);
    }
  });
  // the fragments an occurrence or a fragment lies in, from the innermost out, each with the operand it lies in
  const chain = parent => { const out = [], seen = new Set();
    for (let p = parent; p != null && opOf.has(p);) { const f = opOf.get(p); if (seen.has(f.id)) break; seen.add(f.id); out.push({ f, op: p }); p = f.parent; }
    return out; };
  const onCycle = new Set(), reachesCycle = new Set(), depthMap = new Map(), state = new Map();
  for (const f0 of frags) {
    if (state.has(f0)) continue;
    const path = [];
    let cur = f0;
    while (cur != null && !state.has(cur)) {
      state.set(cur, 1); path.push(cur);
      cur = cur.parent != null && opOf.has(cur.parent) ? opOf.get(cur.parent) : null;
    }
    if (cur != null && state.get(cur) === 1) {
      const idx = path.indexOf(cur);
      for (let k = idx; k < path.length; k++) { onCycle.add(path[k]); reachesCycle.add(path[k]); }
      for (let k = 0; k < idx; k++) reachesCycle.add(path[k]);
      for (const x of path) { state.set(x, 2); depthMap.set(x, chain(x.parent).length); }
    } else if (cur != null && reachesCycle.has(cur)) {
      for (const x of path) { reachesCycle.add(x); state.set(x, 2); depthMap.set(x, chain(x.parent).length); }
    } else {
      let d = cur ? depthMap.get(cur) + 1 : 0;
      for (let k = path.length - 1; k >= 0; k--) {
        const x = path[k]; state.set(x, 2); depthMap.set(x, d++);
      }
    }
  }
  return { w, occ: w.occ, frags, F, opOf, opEl, fragsByOp, onCycle, reachesCycle, depthMap, chain, byId: new Map(w.occ.map(o => [o.id, o])) };
}
function sqSubOps(X, startOps) {
  const inside = new Set(startOps), stack = [...startOps], seenF = new Set();
  while (stack.length) {
    const op = stack.pop();
    for (const cf of X.fragsByOp.get(op) || []) {
      if (seenF.has(cf)) continue;
      seenF.add(cf);
      for (const m of SQ_ARR(cf.members)) {
        if (SQ_OBJ(m) && typeof m.id === 'string' && X.opOf.get(m.id) === cf && !inside.has(m.id)) {
          inside.add(m.id);
          stack.push(m.id);
        }
      }
    }
  }
  return inside;
}
function sqFragOps(X, f) {
  if (X.reachesCycle.size) return new Set([...X.opOf.keys()].filter(op => X.chain(op).some(c => c.f === f)));
  const own = [];
  for (const m of SQ_ARR(f.members)) if (SQ_OBJ(m) && typeof m.id === 'string' && X.opOf.get(m.id) === f) own.push(m.id);
  return sqSubOps(X, own);
}
function sqOpOccs(X, opId) {
  const f = X.opOf.get(opId), sub = f && X.reachesCycle.has(f) ? null : sqSubOps(X, [opId]);
  return sub ? X.occ.filter(o => sub.has(o.parent)) : X.occ.filter(o => X.chain(o.parent).some(c => c.op === opId));
}

/* ---- layout: the view as layoutTimeAxis's input (notes/stage-3.md §3.2), measured with textW in the host's measure ---- */
function sqInput(model, view, X = sqIndex(model, view)) {
  // Array.from: a list's hole (a host's delete edges[i]) is a row of no occurrence, as undefined is; map() kept it a hole (audit 31)
  const heads = sqHeads(model, view), entries = Array.from(SQ_ARR(view.edges)), byI = new Map(X.occ.map(o => [o.i, o])), col = new Map(heads.map((h, j) => [h.id, j]));
  const rows = entries.map((x, i) => { const o = byI.get(i);
    if (!o) return { id: SQ_OBJ(x) ? String(x.id) : String(x), kind: 'none', a: null, b: null, w: 0, h: 0, parent: null }; // the core reports it (src/core/model.js)
    if (!o.message) { const cs = SQ_ARR(sqProps(o.el).covers).filter(id => col.has(id)).sort((a, b) => col.get(a) - col.get(b)); // a use: over what it covers, else every lifeline
      const ends = cs.length ? [cs[0], cs[cs.length - 1]] : heads.length ? [heads[0].id, heads[heads.length - 1].id] : [null, null];
      return { id: o.id, kind: 'span', a: ends[0], b: ends[1], parent: o.parent, ...useSize(sqName(o.el)) }; } // one with no name (or "") drawn by its id, as named (audit 36)
    const t = sqMsgText(o.el);
    return { id: o.id, kind: o.from === o.to ? 'self' : 'line', a: o.from, b: o.to, parent: o.parent, ...(t ? sqLabelSize(t) : { w: 0, h: 0 }) }; });
  // born: a lifeline's first create; again: each later one (create-once: in another operand of an alt), a head drawn at its
  // row too (audit 16); its deletes, each in its own operand of an alt (delete-once): the stem ends at the last,
  // unless a message reaches the lifeline after it (in another operand), and every other is a cross on the stem (audit 10)
  const born = new Map(), again = new Map(), dels = new Map(), last = new Map();
  const pushMap = (map, k, v) => { let a = map.get(k); if (!a) { a = []; map.set(k, a); } a.push(v); };
  X.occ.forEach(o => { if (!o.message) return; [o.from, o.to].forEach(id => last.set(id, Math.max(last.get(id) ?? -1, o.i)));
    if (o.sort === 'create') { if (!born.has(o.to)) born.set(o.to, o.i); else pushMap(again, o.to, o.i); } if (o.sort === 'delete') pushMap(dels, o.to, o.i); });
  const ends = new Map([...dels].map(([id, d]) => [id, d.reduce((a, b) => Math.max(a, b), -Infinity)]).filter(([id, d]) => last.get(id) === d));
  const groups = X.frags.map((f, k) => [f, X.depthMap.get(f) ?? 0, k]).sort((a, b) => a[1] - b[1] || a[2] - b[2]).map(([f]) => ({ id: f.id, parent: f.parent ?? null, tag: tagSize(sqOperator(f)),
    parts: SQ_ARR(f.members).filter(o => SQ_OBJ(o) && typeof o.id === 'string').map(o => ({ id: o.id, guard: guardSize(o.label) })) }));
  const bars = activationBars(model, view).map(b => ({ head: b.head, from: (X.byId.get(b.from) || {}).i, to: (X.byId.get(b.to) || {}).i, depth: b.depth }));
  return { heads: heads.map(n => ({ id: n.id, ...SHAPE.lifeline.size({ label: sqHeadText(n), stereotypes: sqStereo(n) }), born: born.get(n.id) ?? null, ...(again.has(n.id) ? { again: again.get(n.id) } : {}), ends: ends.get(n.id) ?? null, kills: dels.get(n.id) || [] })), rows, groups, bars };
}

/* run(model, view): svgOf's geometry. Nodes: the heads (shape lifeline, with the stem's hit strip), the frames, operands and
   uses (frame.js's shapes); edges: the messages, with their ends and labels; ta: layoutTimeAxis's output, for draw(); slots
   and problems from it; order (S13): heads left to right, then fragments, operands and occurrences in time order */
function sqRun(model, view) {
  const X = sqIndex(model, view), inp = sqInput(model, view, X), o = layoutTimeAxis(inp), heads = sqHeads(model, view), H = new Map(heads.map(n => [n.id, n]));
  // numbered among the messages drawn, as describe() and the PDF's Lines table number them (audit 41)
  // on the diff page over the live ones only, as the model after the change counts them; a removed one is said without a place (audit 51,
  // as the communication view since audit 48)
  const drawn = sqDrawn(H), msgs = X.occ.filter(m => m.message && drawn(m)), M = new Map(msgs.map(m => [m.i, m])), U = new Map(X.occ.filter(u => !u.message).map(u => [u.id, u]));
  const live = msgs.filter(m => !IA_GONE(m.el)), nth = new Map(live.map((m, k) => [m, k + 1])); // by row: two messages of one id (the core reports it) each its own
  const inWhat = parent => { const f = parent != null ? X.opOf.get(parent) : null; if (!f) return ''; const op = X.opEl.get(parent) || {};
    return `, in ${sqOperator(f) || 'fragment'}${SQ_HAS(op.label) ? ', ' + op.label : ''}`; };
  const directCount = new Map(); // what each operand draws (audit 41), the live ones (audit 51)
  X.occ.forEach(m => { if (m.parent != null && drawn(m) && !IA_GONE(m.el)) directCount.set(m.parent, (directCount.get(m.parent) || 0) + 1); });
  const allIds = heads.map(n => n.id);
  const nodes = [
    ...o.heads.map((h, j) => { const n = H.get(h.id), st = sqStereo(n);
      return { ...h, shape: 'lifeline', type: 'uml.Lifeline', label: sqHeadText(n), stereotypes: st, k: 'file', stem: o.stems[j], aria: `Lifeline ${sqHeadText(n)}${st.length ? ` (${st.join(', ')})` : ''}` }; }),
    ...o.frames.flatMap(fr => { const f = X.F.get(fr.id), op = sqOperator(f), ms = SQ_ARR(f.members).filter(SQ_OBJ);
      const mById = new Map(); ms.forEach(x => { if (!mById.has(x.id)) mById.set(x.id, x); });
      return [{ id: fr.id, shape: 'frame', type: 'uml.CombinedFragment', label: op, k: 'file', holder: true, x: fr.x, y: fr.y, w: fr.w, h: fr.h, aria: `Combined fragment ${op}, ${ms.length} ${ms.length === 1 ? 'operand' : 'operands'}` },
        ...fr.parts.map(p => { const m = mById.get(p.id) || {}, k = directCount.get(p.id) || 0;
          return { ...p, shape: 'operand', type: 'uml.InteractionOperand', label: m.label, k: 'file', holder: true, aria: `Operand ${SQ_HAS(m.label) ? m.label + ' ' : ''}of ${op}, ${k} ${k === 1 ? 'occurrence' : 'occurrences'}` }; })]; }),
    ...o.spans.map(s => { const u = U.get(s.id), cs = SQ_ARR(sqProps(u.el).covers).filter(id => H.has(id)), cset = cs.length ? new Set(cs) : null, ids = cset ? allIds.filter(id => cset.has(id)) : allIds;
      return { ...s, shape: 'use', type: 'uml.InteractionUse', label: sqName(u.el), k: 'file', holder: true,
        aria: `Interaction use ${sqName(u.el)}${ids.length ? `, over ${sqName(H.get(ids[0]))}${ids.length > 1 ? ' to ' + sqName(H.get(ids[ids.length - 1])) : ''}` : ''}` }; }),
  ];
  const byId = idTable(Object.fromEntries(nodes.map(n => [n.id, n])));
  const edges = o.lines.map(l => { const m = M.get(l.ri), t = sqMsgText(m.el);
    return { id: m.id, _id: m.id, type: 'uml.Message', from: m.from, to: m.to, s: byId[m.from], t: byId[m.to], pts: l.pts, end: SQ_END[m.sort], sort: m.sort,
      ...(t ? { lbl: { ...l.lbl, text: t }, label: t } : {}),
      aria: `Message${nth.has(m) ? ` ${nth.get(m)} of ${live.length}` : ''}: ${sqName(H.get(m.from))} to ${sqName(H.get(m.to))}${t ? ', ' + t : ''}, ${m.sort}${inWhat(m.parent)}` }; });
  // reading order: by height on the page; at one height a frame before its first operand, both before what they hold
  const rank = { frame: 0, operand: 1 }, at = [...nodes.filter(n => n.shape !== 'lifeline').map(n => [n.id, n.y, rank[n.shape] ?? 2]), ...edges.map(e => [e.id, e.pts[0][1], 2])];
  const order = [...o.heads.map(h => h.id), ...at.sort((a, b) => a[1] - b[1] || a[2] - b[2]).map(x => x[0])];
  return { nodes, edges, groups: [], byId, bounds: o.bounds, map: false, order, slots: o.slots, problems: o.problems, ta: o, legend: sqLegend(edges) };
}

/* draw, all under the lines (notes/stage-3.md §4.2): frame outlines and dividers, then the stems, then each use's box
   (filled, so stems pass behind it), then the bars, deepest last, then a deleted lifeline's cross */
function sqDraw(g, kit) {
  const o = g.ta, r2 = kit.r2;
  if (!o) return { under: '', over: '' };
  const under = '<g class="seq-under">' + o.frames.map(f => frame(f.x, f.y, f.w, f.h, f.dividers.map(d => d.y))).join('')
    + o.stems.map(s => `<path class="seq-stem" d="M${r2(s.x)} ${r2(s.y1)}V${r2(s.y2)}" stroke="var(--um-muted)" stroke-width="1.2" stroke-dasharray="5 4"/>`).join('')
    + o.spans.map(s => `<rect class="seq-use" x="${r2(s.x)}" y="${r2(s.y)}" width="${r2(s.w)}" height="${r2(s.h)}" fill="var(--um-stage-bg)"/>${frame(s.x, s.y, s.w, s.h)}`).join('')
    + o.bars.map(b => `<rect class="seq-bar" x="${r2(b.x)}" y="${r2(b.y)}" width="${r2(b.w)}" height="${r2(b.h)}" fill="var(--um-stage-bg)" stroke="var(--um-text)" stroke-width="1.2"/>`).join('')
    + o.stems.flatMap(s => [...(s.cross ? [s.y2] : []), ...(s.kills || [])].map(y => `<path class="seq-cross" d="M${r2(s.x - 8)} ${r2(y - 8)}l16 16m0 -16l-16 16" stroke="var(--um-text)" stroke-width="2"/>`)).join('') + '</g>';
  return { under, over: '' };
}

/* the legend (pieces.js shows it): each sort of message the view draws */
const SQ_WORDS = { call: ['Call', 'the sender waits for it'], async: ['Async', 'the sender goes on'], reply: ['Reply', 'the answer to a call'],
  create: ['Create', 'creates the lifeline it points to'], delete: ['Delete', 'ends the lifeline it points to (×)'] };
const SQ_TIP = { arrow: '<path d="M17 4L26 8L17 12Z" fill="var(--um-muted)"/>', open: '<path d="M17 4L26 8L17 12" fill="none"/>' };
function sqLegend(edges) {
  const has = new Set(edges.map(e => e.sort));
  return SQ_SORTS.filter(s => has.has(s)).map(s => { const E = SQ_END[s], [name, says] = SQ_WORDS[s];
    return `<span class="lgi" title="${esc(name + ' — ' + says)}"><svg class="lgs" viewBox="0 0 28 16" aria-hidden="true"><g stroke="var(--um-muted)" stroke-width="1.4" stroke-linejoin="round"><path d="M2 8H17"${E.dashed ? ' stroke-dasharray="3 2"' : ''}/>${SQ_TIP[E.to]}</g></svg><b>${esc(name)}</b><span>${esc(says)}</span></span>`; });
}

/* ---- validators (notes/stage-3.md §4.3). Each problem: { level, rule, path, message, ids }; the shared ones are
   interaction.js's ---- */
const SQ_RULES = {
  'parent-operand': 'a lifeline has no owner; an occurrence\'s or a fragment\'s parent is an operand of this view, and no fragment lies inside itself',
  contiguous: 'a fragment\'s occurrences, nested ones included, are one run in edges, operand by operand in members order',
  'message-ends': 'a message joins two lifelines of the view',
  ...INTERACTION_RULES,
  covers: 'an interaction use covers lifelines of the view that are next to each other in nodeIds',
  operator: 'a fragment\'s operator is alt, opt, loop, par or break; opt, loop and break have one operand',
  empty: 'no operand or fragment is empty',
  view: 'a sequence view has no layout pins and is drawn down',
};
function sqProblems(model, view) {
  const out = [], V = sqView(model, view); if (!SQ_OBJ(model) || !V) return out;
  const ctx = sqCtx(model, V), vi = ctx.viewIdx.has(V) ? ctx.viewIdx.get(V) : -1, at = `views[${vi}]`, X = sqIndex(model, V, ctx), heads = sqHeads(model, V, ctx), ids = heads.map(n => n.id), col = new Map(ids.map((id, j) => [id, j])); // the lifelines drawn, left to right: a nodeIds entry that is no element is none (audit 43)
  const say = (rule, path, who, msg, level = 'error') => out.push({ level, rule, path, ids: who.filter(x => x != null), message: `${rule}: ${msg}` });
  const vNodePath = new Map();
  SQ_ARR(V.nodes).forEach((n, i) => { if (SQ_OBJ(n) && typeof n.id === 'string' && !vNodePath.has(n.id)) vNodePath.set(n.id, `${at}.nodes[${i}]`); });
  heads.forEach(h => { if (h.parent != null) say('parent-operand', (ctx.nodePath.get(h.id) || vNodePath.get(h.id) || at) + '.parent', [h.id], `lifeline ${h.id} has parent ${jsonText(h.parent)}: a lifeline has no owner`); });
  const fIdx = new Map(); SQ_ARR(V.fragments).forEach((f, i) => { if (!fIdx.has(f)) fIdx.set(f, i); });
  const fPath = f => `${at}.fragments[${fIdx.get(f) ?? -1}]`;
  // parent-operand: an occurrence's or a fragment's parent; a fragment inside itself
  X.occ.forEach(o => { if (o.parent != null && !X.opOf.has(o.parent)) say('parent-operand', o.path + '.parent', [o.id], `${o.id}'s parent ${jsonText(o.parent)} is not an operand of view ${V.id}`); });
  X.frags.forEach(f => {
    if (f.parent == null) return;
    if (!X.opOf.has(f.parent)) return say('parent-operand', fPath(f) + '.parent', [f.id], `fragment ${f.id}'s parent ${jsonText(f.parent)} is not an operand of view ${V.id}`);
    if (X.onCycle.has(f)) say('parent-operand', fPath(f) + '.parent', [f.id, f.parent], `fragment ${f.id} lies inside itself (its parent ${f.parent})`);
  });
  // contiguous + held: compute bottom-up over acyclic fragments in O(N + G), with exact chain fallback only for cyclic fragments
  const held = new Set(), opCount = new Map(), opMin = new Map(), opMax = new Map(), cycOcc = [];
  for (const o of X.occ) {
    if (o.parent == null || !X.opOf.has(o.parent)) continue;
    const f = X.opOf.get(o.parent);
    if (X.reachesCycle.has(f)) { cycOcc.push(o); continue; }
    held.add(o.parent);
    opCount.set(o.parent, (opCount.get(o.parent) || 0) + 1);
    if (!opMin.has(o.parent)) opMin.set(o.parent, o.r);
    opMax.set(o.parent, o.r);
  }
  let maxD = -1;
  for (const f of X.frags) if (!X.reachesCycle.has(f)) { const d = X.depthMap.get(f); if (d > maxD) maxD = d; }
  const byD = Array.from({ length: maxD + 1 }, () => []);
  for (const f of X.frags) if (!X.reachesCycle.has(f)) byD[X.depthMap.get(f)].push(f);
  const badAcyc = new Map();
  for (let d = maxD; d >= 0; d--) {
    for (const f of byD[d]) {
      let fCount = 0, fMin = Infinity, fMax = -Infinity, prevMax = -1, back = false;
      const seenOp = new Set();
      for (const m of SQ_ARR(f.members)) {
        if (!SQ_OBJ(m) || typeof m.id !== 'string' || seenOp.has(m.id)) continue;
        seenOp.add(m.id);
        if (X.opOf.get(m.id) !== f) continue;
        const c = opCount.get(m.id) || 0;
        if (!c) continue;
        const lo = opMin.get(m.id), hi = opMax.get(m.id);
        if (lo < prevMax) back = true;
        if (hi > prevMax) prevMax = hi;
        fCount += c;
        if (lo < fMin) fMin = lo;
        if (hi > fMax) fMax = hi;
      }
      const split = fCount > 0 && (fMax - fMin + 1 !== fCount);
      if (split || back) badAcyc.set(f, split);
      if (fCount > 0 && f.parent != null && X.opOf.has(f.parent)) {
        const p = f.parent;
        held.add(p);
        opCount.set(p, (opCount.get(p) || 0) + fCount);
        if (!opMin.has(p) || fMin < opMin.get(p)) opMin.set(p, fMin);
        if (!opMax.has(p) || fMax > opMax.get(p)) opMax.set(p, fMax);
      }
    }
  }
  const cycBlock = new Map(), cycBlockOp = new Map();
  for (const o of cycOcc) {
    for (const { f, op } of X.chain(o.parent)) {
      held.add(op);
      if (X.reachesCycle.has(f)) {
        if (!cycBlock.has(f)) { cycBlock.set(f, []); cycBlockOp.set(f, []); }
        cycBlock.get(f).push(o); cycBlockOp.get(f).push(op);
      }
    }
  }
  const badOs = new Map();
  if (badAcyc.size === 1) {
    const [f] = badAcyc.keys();
    const ins = sqFragOps(X, f);
    badOs.set(f, X.occ.filter(o => ins.has(o.parent)));
  } else if (badAcyc.size > 1) {
    for (const f of badAcyc.keys()) badOs.set(f, []);
    for (const o of X.occ) {
      for (let p = o.parent; p != null && X.opOf.has(p);) {
        const f = X.opOf.get(p);
        if (X.reachesCycle.has(f)) break;
        if (badAcyc.has(f)) badOs.get(f).push(o);
        p = f.parent;
      }
    }
  }
  // contiguous: each fragment's occurrences one run, operand by operand
  X.frags.forEach(f => {
    if (X.reachesCycle.has(f)) {
      const os = cycBlock.get(f) || [], bos = cycBlockOp.get(f) || [];
      const opIdx = new Map(); SQ_ARR(f.members).forEach((m, idx) => { const id = SQ_OBJ(m) && m.id; if (!opIdx.has(id)) opIdx.set(id, idx); });
      const k = j => opIdx.get(bos[j]) ?? -1;
      const split = os.some((o, j) => j && o.r !== os[j - 1].r + 1), back = os.some((o, j) => j && k(j) < k(j - 1));
      if (split || back) say('contiguous', fPath(f), [f.id, ...os.map(o => o.id)], `fragment ${f.id}'s occurrences (${os.map(o => o.id).join(', ')}) are ${split ? 'not one run in edges' : 'not in the order of its operands'}`);
    } else if (badAcyc.has(f)) {
      const os = badOs.get(f) || [], split = badAcyc.get(f);
      say('contiguous', fPath(f), [f.id, ...os.map(o => o.id)], `fragment ${f.id}'s occurrences (${os.map(o => o.id).join(', ')}) are ${split ? 'not one run in edges' : 'not in the order of its operands'}`);
    }
  });
  // message-ends
  X.occ.filter(o => o.message).forEach(o => { const off = [o.from, o.to].filter(id => !col.has(id));
    if (off.length) say('message-ends', o.path, [o.id, ...off], `${o.id} runs from ${o.from} to ${o.to}, and ${[...new Set(off)].join(' and ')} ${new Set(off).size > 1 ? 'are not lifelines' : 'is not a lifeline'} of view ${V.id}`); });
  out.push(...interactionProblems(model, V, X.w));
  // covers
  X.occ.filter(o => !o.message).forEach(o => { const cs = SQ_ARR(sqProps(o.el).covers);
    if (!cs.length) return say('covers', o.path + '.props', [o.id], `${o.id} covers no lifeline: drawn across all of them`, 'warning');
    const off = cs.filter(id => !col.has(id)), js = cs.filter(id => col.has(id)).map(id => col.get(id)).sort((a, b) => a - b);
    if (off.length) say('covers', o.path + '.props.covers', [o.id, ...off], `${o.id} covers ${off.join(', ')}, not ${off.length > 1 ? 'lifelines' : 'a lifeline'} of view ${V.id}`);
    else if (js[js.length - 1] - js[0] + 1 !== new Set(js).size) say('covers', o.path + '.props.covers', [o.id, ...cs], `${o.id} covers ${cs.join(', ')}, which are not next to each other in nodeIds`); });
  // operator, empty
  const holds = id => held.has(id);
  X.frags.forEach(f => { const op = sqProps(f).operator, raw = SQ_ARR(f.members), ms = [];
    for (let j = 0; j < raw.length; j++) if (j in raw && SQ_OBJ(raw[j])) ms.push([raw[j], j]);
    // an operator that is not text is said so, with what is drawn, as labelProblem says a label (audit 46)
    if (op != null && typeof op !== 'string' && typeof op !== 'number') say('operator', fPath(f) + '.props.operator', [f.id], `fragment ${f.id} has operator ${jsonText(op)}, which is not text: drawn as ${jsonText(sqOperator(f))}`, 'warning');
    else if (!SQ_OPS.includes(op)) say('operator', fPath(f) + '.props.operator', [f.id], `fragment ${f.id} has ${op === undefined ? 'no operator' : `operator ${jsonText(op)}`}, not one of ${SQ_OPS.join(', ')}: it is drawn by its name`, 'warning');
    else if (['opt', 'loop', 'break'].includes(op) && ms.length !== 1) say('operator', fPath(f) + '.members', [f.id], `fragment ${f.id} is ${op}, which has one operand, not ${ms.length}`, 'warning');
    if (!ms.length || !ms.some(([m]) => holds(m.id))) say('empty', fPath(f), [f.id], `fragment ${f.id} holds nothing: it has no place in time and is drawn at the end of what holds it`, 'warning');
    else ms.forEach(([m, j]) => { if (!holds(m.id)) say('empty', `${fPath(f)}.members[${j}]`, [m.id, f.id], `operand ${m.id} of ${f.id} holds nothing`, 'warning'); }); });
  // view
  if (SQ_OBJ(V.layout) && Object.keys(V.layout).length) say('view', at + '.layout', Object.keys(V.layout), `view ${V.id} pins ${Object.keys(V.layout).join(', ')}: a sequence places its lifelines in nodeIds order, so pins mean nothing`, 'warning');
  if (V.direction != null && V.direction !== 'down') say('view', at + '.direction', [], `view ${V.id} has direction ${jsonText(V.direction)}: a sequence is drawn down`, 'warning');
  return out;
}

/* ---- describe(): the view in words, in time order, nested as it is drawn ---- */
const SQ_VERB = { call: 'calls', async: 'sends to', reply: 'replies to', create: 'creates', delete: 'deletes' };
function sqDescribe(model, viewId) {
  const V = SQ_ARR(model && model.views).find(x => SQ_OBJ(x) && x.id === viewId); if (!V) throw new Error(`umlimator: no view ${jsonText(viewId)}`);
  const X = sqIndex(model, V), heads = sqHeads(model, V), H = new Map(heads.map(n => [n.id, n])), nm = id => (H.has(id) ? sqName(H.get(id)) : String(id));
  // the messages drawn: both ends lifelines of the view, as sqInput's rows are drawn (a message to one the view does not list is
  // not, and message-ends says it), numbered as the PDF's Lines table numbers them; a use over the ones it lists (audit 40)
  const drawn = sqDrawn(H);
  const ms = X.occ.filter(o => o.message && drawn(o)), uses = X.occ.filter(o => !o.message).length, n = new Map(ms.map((m, k) => [m.id, k + 1]));
  const count = (k, w) => `${k} ${k === 1 ? w : w + 's'}`;
  const out = [`${labelOr(V.title, V.id)}: a sequence diagram of ${count(heads.length, 'lifeline')}, ${count(ms.length, 'message')}${uses ? `, ${count(uses, 'interaction use')}` : ''} and ${count(X.frags.length, 'combined fragment')}.`];
  if (heads.length) out.push(`Lifelines, left to right: ${heads.map(h => sqHeadText(h) + (sqStereo(h).length ? ` (${sqStereo(h).join(', ')})` : '')).join('; ')}.`);
  const open = [], openAt = new Map(), pads = [''];
  const padOf = k => { while (pads.length <= k) pads.push(pads[pads.length - 1] + '  '); return pads[k]; };
  // a fragment's or an operand's header written once something drawn under it is reached: one holding only a message the
  // view does not draw is not said to hold it (audit 41)
  X.occ.forEach(o => { if (!drawn(o)) return;
    let k = 0;
    const rev = [];
    if (o.parent != null && X.opOf.has(o.parent) && X.reachesCycle.has(X.opOf.get(o.parent))) {
      const c = X.chain(o.parent).reverse();
      while (k < open.length && k < c.length && open[k].op === c[k].op) k++;
      for (let i = c.length - 1; i >= k; i--) rev.push(c[i]);
    } else {
      for (let p = o.parent; p != null && X.opOf.has(p);) {
        const idx = openAt.get(p);
        if (idx !== undefined) { k = idx + 1; break; }
        const f = X.opOf.get(p);
        rev.push({ f, op: p });
        p = f.parent;
      }
    }
    while (open.length > k) openAt.delete(open.pop().op);
    for (let i = rev.length - 1; i >= 0; i--) {
      const item = rev[i], m = X.opEl.get(item.op) || {};
      out.push(`${padOf(open.length)}${sqOperator(item.f) || 'fragment'}${SQ_HAS(m.label) ? ` [${m.label}]` : ''}:`);
      openAt.set(item.op, open.length);
      open.push(item);
    }
    const pad = padOf(open.length), t = sqMsgText(o.el) ? `: ${sqMsgText(o.el)}` : '';
    if (!o.message) { const cs = SQ_ARR(sqProps(o.el).covers).filter(id => H.has(id)); out.push(`${pad}ref ${jsonText(sqName(o.el))}${cs.length ? ` over ${cs.map(nm).join(', ')}` : ''}.`); return; }
    const to = o.from === o.to ? 'itself' : nm(o.to), call = o.sort === 'reply' && n.has(o.replyTo) ? ` (answers ${n.get(o.replyTo)})` : '';
    out.push(`${pad}${n.get(o.id)}. ${nm(o.from)} ${SQ_VERB[o.sort]} ${to}${call}${t}.`); });
  return out.join('\n');
}

/* ---- paths(): in time order (C10). A path from one lifeline to another is a run of messages, each later than the one
   before and sent from the lifeline it reached; a line is on one when `from` reaches its sender before it and its receiver
   reaches `to` after it. Self-messages are left out, as paths() leaves them ---- */
function sqPaths(model, viewId, from, to) {
  const V = SQ_ARR(model && model.views).find(x => SQ_OBJ(x) && x.id === viewId); if (!V) throw new Error(`umlimator: no view ${jsonText(viewId)}`);
  const ids = sqHeads(model, V).map(h => h.id), ms = sqDrawnMessages(model, V).filter(o => o.from !== o.to); // drawn ones: none through a lifeline the view does not list (audit 41)
  if (!ids.includes(from) || !ids.includes(to)) return [];
  if (from === to) return [{ type: 'node', id: from, view: viewId }]; // the card alone, as paths() on a map gives it
  const got = new Map([[from, -1]]), left = new Map([[to, Infinity]]);
  ms.forEach((m, i) => { if (got.has(m.from) && !got.has(m.to)) got.set(m.to, i); }); // when each lifeline is first reached
  for (let i = ms.length - 1; i >= 0; i--) { const m = ms[i]; if (left.has(m.to) && !left.has(m.from)) left.set(m.from, i); } // its last chance to reach `to`
  const on = ms.filter((m, i) => got.get(m.from) < i && left.get(m.to) > i), at = new Set(on.flatMap(m => [m.from, m.to]));
  return on.length ? [...ids.filter(id => at.has(id)).map(id => ({ type: 'node', id, view: viewId })), ...on.map(m => ({ type: 'edge', ids: [m.id], view: viewId }))] : [];
}

/* ---- the gesture hooks (notes/stage-3.md §5.1, §5.2). Each takes the model and the view (or its id) and returns the
   commands of one transaction, null to leave the gesture to the canvas's default, or { error } for the hint line. A
   transaction that would add an error the model did not have is never returned: { error } names the rule (S5) ---- */
function sqNewId(model, base, more = []) { // the base and the first number free in the model: 'm11', 'f3'
  const used = new Set(more); usedIds(model, used);
  const b = String(base).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'el'; let k = 1; while (['', '.1', '.2'].some(x => used.has(b + k + x))) k++; return b + k; // a fragment's operands free too
}
const sqErr = message => ({ error: message });
const sqErrKey = (p, vKey = null) => `${vKey != null ? vKey + '|' : ''}${p.rule}|${[...p.ids].sort().join()}`;
// fallback when communication/timing modules are not registered (isolated sequence.js unit tests)
function sqSiblingParentCheck(model, v) {
  const out = [], edgeMap = new Map();
  for (const e of SQ_ARR(model && model.edges)) if (SQ_OBJ(e) && typeof e.id === 'string' && !edgeMap.has(e.id)) edgeMap.set(e.id, e);
  const list = [...new Set(SQ_ARR(v.edges).map(x => (typeof x === 'string' ? edgeMap.get(x) : x)))].filter(e => SQ_OBJ(e) && typeof e.id === 'string');
  if (v.diagram === 'uml.timing') {
    for (const m of list) if (m.type === 'uml.Message' && m.parent != null) {
      out.push({ level: 'error', rule: 'timing-kinds', ids: [m.id, m.parent], message: `timing-kinds: message ${m.id} has parent ${jsonText(m.parent)}: a timing diagram has no owner boxes` });
    }
  } else if (v.diagram === 'uml.communication') {
    const shown = new Set(SQ_ARR(v.nodeIds));
    for (const e of list) if (e.parent != null && (e.type === 'uml.Message' || (e.type === 'uml.Connector' && shown.has(e.from) && shown.has(e.to)))) {
      out.push({ level: 'error', rule: 'communication-kinds', ids: [e.id, e.parent], message: `communication-kinds: ${e.id} has parent ${jsonText(e.parent)}: a communication diagram has no owner boxes` });
    }
  }
  return out;
}
function sqTouchesSibling(model, V, commands) {
  const shared = new Set();
  const collect = xs => { for (const q = [...SQ_ARR(xs)], seen = new Set(); q.length;) { const x = q.pop();
    if (!SQ_OBJ(x) || typeof x.id !== 'string' || seen.has(x)) continue;
    seen.add(x); shared.add(x.id);
    for (const m of SQ_ARR(x.members)) q.push(m); } };
  const ownSet = new Set(SQ_ARR(V.nodes).filter(SQ_OBJ));
  collect(SQ_ARR(model.nodes).filter(n => !ownSet.has(n)));
  collect(model.edges);
  return commands.some(c => {
    if (!SQ_OBJ(c)) return true;
    if (c.view != null && c.view !== V.id) return true;
    if (c.op === 'reparent' || c.op === 'delete' || c.op === 'set') return shared.has(c.id) || (c.parent != null && shared.has(c.parent));
    if (c.op === 'move') return c.owner != null && shared.has(c.owner);
    if (c.op === 'add' || c.op === 'hide' || c.op === 'show') return false;
    return true;
  });
}
// the commands, unless they throw or bring an error the view (or any sibling view) did not have
function sqGuard(model, V, commands) {
  if (!Array.isArray(commands) || !commands.length) return commands;
  let next; try { next = apply(model, commands); } catch (x) { return sqErr(String(x && x.message || x)); }
  if (SQ_ARR(model.views).length <= 1 || !sqTouchesSibling(model, V, commands)) {
    const was = new Set(sqProblems(model, V).filter(p => p.level === 'error').map(p => sqErrKey(p)));
    const bad = sqProblems(next, sqView(next, V.id)).find(p => p.level === 'error' && !was.has(sqErrKey(p)));
    return bad ? sqErr(bad.message) : commands;
  }
  const vOwn = new Set(SQ_ARR(V.nodes).filter(n => SQ_OBJ(n) && typeof n.id === 'string' && SQ_ARR(model.nodes).includes(n)).map(n => n.id));
  const errs = m => {
    const base = vOwn.size ? { ...m, nodes: SQ_ARR(m.nodes).filter(n => !SQ_OBJ(n) || !vOwn.has(n.id)) } : m;
    const seen1 = new Set(), out = [];
    SQ_ARR(m.views).forEach((v, vi) => {
      if (!SQ_OBJ(v)) return;
      const active = v.id === V.id;
      let ps;
      if (active) ps = sqProblems(m, v);
      else {
        const T = typeof v.diagram === 'string' ? diagramOf(v) : null;
        if (T && typeof T.validate === 'function') {
          if (T.validate.length < 2) { if (!seen1.has(T)) { seen1.add(T); ps = T.validate(base); } else ps = []; }
          else ps = T.validate(base, v);
        } else if (v.diagram === 'uml.sequence') ps = sqProblems(base, v);
        else if (v.diagram === 'uml.communication' || v.diagram === 'uml.timing') ps = sqSiblingParentCheck(base, v);
        else ps = [];
      }
      const vKey = v.id != null ? String(v.id) : `#${vi}`;
      for (const p of SQ_ARR(ps)) if (SQ_OBJ(p) && p.level === 'error') out.push({ key: sqErrKey(p, vKey), message: p.message });
    });
    return out;
  };
  const was = new Set(errs(model).map(e => e.key));
  const bad = errs(next).find(e => !was.has(e.key));
  return bad ? sqErr(bad.message) : commands;
}
// the slots of a view (layoutTimeAxis's): their index and parent do not hang on any size
const sqSlots = (model, V, X) => layoutTimeAxis(sqInput(model, V, X)).slots;
// an occurrence's or a fragment's run in edges: { lo, hi, ids, parent, inside (the operands in it) }, or { error }
function sqRunOf(X, V, id) {
  const o = X.byId.get(id); if (o) return { lo: o.i, hi: o.i, ids: [o.id], parent: o.parent ?? null, inside: new Set() };
  const f = X.F.get(id); if (!f) return sqErr(`${id} is not a message, an interaction use or a fragment of view ${V.id}`);
  const inside = sqFragOps(X, f), os = X.occ.filter(x => inside.has(x.parent));
  if (os.some((x, j) => j && x.i !== os[j - 1].i + 1)) return sqErr(`fragment ${f.id}'s occurrences are not one run in time: move them together first`);
  return { lo: os.length ? os[0].i : null, hi: os.length ? os[os.length - 1].i : null, ids: os.map(x => x.id), parent: f.parent ?? null, inside };
}
// the commands that put a run at a slot { index, parent }: one move per occurrence it holds, in order, then a reparent
function sqPut(V, id, R, at, el) {
  if (R.inside.has(at.parent)) return sqErr(`${id} cannot move into itself`);
  const t = Number.isInteger(at.index) ? Math.max(0, Math.min(SQ_ARR(V.edges).length, at.index)) : SQ_ARR(V.edges).length, out = [];
  if (R.lo != null) {
    if (t > R.lo && t <= R.hi) return sqErr(`${id} cannot move into itself`);
    if (t > R.hi + 1) R.ids.forEach(x => out.push({ op: 'move', id: x, view: V.id, index: t - 1 }));
    else if (t < R.lo) R.ids.forEach((x, k) => out.push({ op: 'move', id: x, view: V.id, index: t + k }));
  }
  if ((el.parent ?? null) !== (at.parent ?? null)) out.push({ op: 'reparent', id, parent: at.parent ?? null });
  return out;
}

/* connect(model, view, from, to, at, line): a new message from `from` to `to` (the same lifeline: a self-message) at the
   slot `at` ({ index, parent }; null: the end), with the picked entry's props. A reply answers the latest unanswered call
   back along it (interaction.js's replyCallFor) */
function sqConnect(model, view, from, to, at, line) {
  const V = sqView(model, view); if (!V) return null;
  const ids = SQ_ARR(V.nodeIds), props = { ...(SQ_OBJ(line && line.props) ? copyOf(line.props) : {}) };
  if (!ids.includes(from) || !ids.includes(to)) return sqErr(`a message joins two lifelines of view ${V.id}`);
  const sort = SQ_SORTS.includes(props.sort) ? props.sort : (props.sort = 'call');
  if (from === to && (sort === 'create' || sort === 'delete')) return sqErr(`a lifeline does not ${sort} itself`);
  const slot = SQ_OBJ(at) ? at : { index: SQ_ARR(V.edges).length, parent: null };
  if (sort === 'reply') { const c = replyCallFor(model, V, from, to, slot); if (c != null) props.replyTo = c; }
  const element = { id: sqNewId(model, 'm'), type: (line && typeof line.type === 'string' && line.type) || 'uml.Message', from, to, ...(slot.parent != null ? { parent: slot.parent } : {}), props };
  return sqGuard(model, V, [{ op: 'add', element, view: V.id, index: slot.index ?? SQ_ARR(V.edges).length, in: 'view' }]);
}

// a lifeline dropped at x: its place in nodeIds, among the other heads as laid out in the default measure. The canvas passes
// col, its count of heads drawn left of the drop in the host's font, which wins: the two layouts can differ by more than a gap
const sqColAt = (model, V, id, x) => layoutTimeAxis(sqInput(model, V)).heads.filter(h => h.id !== id && h.x + h.w / 2 < x).length;

/* moveTo(model, view, id, at): a message, a use or a fragment to the slot `at`, or one slot up or down with at = { by: [0, ±1] }
   (Alt + Up/Down); a lifeline one place left or right with { by: [±1, 0] } (Alt + Left/Right), or to its place in nodeIds
   with { index }, or to the place nearest a drop's point { pt: [x, y], col } (a drag sideways; col, the canvas's count of
   heads drawn left of pt, when given); an operand one place up or down
   among its fragment's (the member list's Alt + Up/Down), or to its place with { index }: a move of the member, then one
   move per occurrence it holds, so edges follows the new order. A slot the canvas passes (it has a y, or a drop's pt) is
   never read as a place in nodeIds or members. Anything else: null */
function sqMoveTo(model, view, id, at) {
  const V = sqView(model, view); if (!V || !SQ_OBJ(at)) return null;
  const by = Array.isArray(at.by) ? at.by : null, ids = SQ_ARR(V.nodeIds), pt = Array.isArray(at.pt) ? at.pt : null, slot0 = !!pt || Number.isFinite(at.y);
  const place = () => (!slot0 && Number.isInteger(at.index) ? at.index : null);
  // a key press steps past the next lifeline drawn, never an id in nodeIds that draws none (audit 41)
  const step = () => { const hs = sqHeads(model, V).map(n => n.id), p = hs.indexOf(id), k = p < 0 ? null : hs[p + Math.sign(by[0])];
    return p < 0 ? ids.indexOf(id) + Math.sign(by[0]) : k == null ? -1 : ids.indexOf(k); };
  if (ids.includes(id)) { const i = ids.indexOf(id), j = by ? (by[1] ? null : step()) : pt ? (Number.isInteger(at.col) ? at.col : sqColAt(model, V, id, +pt[0])) : place();
    if (j == null) return null; if (j < 0 || j >= ids.length || j === i) return [];
    return sqGuard(model, V, [{ op: 'move', id, view: V.id, index: j }]); }
  const X = sqIndex(model, V);
  if (X.opOf.has(id)) { // an operand among its fragment's operands: { by: [0, ±1] } or { index }; edges follows (contiguous)
    const f = X.opOf.get(id), mem = SQ_ARR(f.members), rawOps = mem.filter(SQ_OBJ), ops = rawOps.map(o => o.id), k = ops.indexOf(id);
    const j = by ? (by[0] ? null : k + Math.sign(by[1])) : place();
    if (j == null) return null; if (j < 0 || j >= ops.length || j === k) return [];
    const R = sqRunOf(X, V, f.id); if (R.error) return R;
    const mine = opId => sqOpOccs(X, opId).map(x => x.i), now = mine(id);
    const out = [{ op: 'move', id, index: mem.indexOf(rawOps[j]) }], past = ops.slice(Math.min(j, k + 1), Math.max(j + 1, k)).flatMap(mine); // what it passes
    const es = SQ_ARR(V.edges);
    if (now.length && past.length) { const ids = now.map(i => (typeof es[i] === 'string' ? es[i] : es[i].id));
      if (j < k) ids.forEach((x, p) => out.push({ op: 'move', id: x, view: V.id, index: past[0] + p }));
      else ids.forEach(x => out.push({ op: 'move', id: x, view: V.id, index: past[past.length - 1] })); }
    return sqGuard(model, V, out); }
  const R = sqRunOf(X, V, id); if (R.error) return R;
  const el = X.byId.has(id) ? X.byId.get(id).el : X.F.get(id);
  let slot = at;
  if (by) { if (!by[1] || by[0]) return null; // sideways: nothing for an occurrence
    if (R.lo == null) return sqErr(`fragment ${id} holds nothing: it has no place in time to move from`);
    // from the run's own slot in its parent (before it going up, after it going down) to the next one that is another place.
    // A fragment that holds nothing but the run is skipped: once the run leaves, it has no place in time (it is drawn at
    // its parent's end), so stepping into it would only step back out
    const all = sqSlots(model, V, X), P = R.parent, mine = new Set(R.ids), gone = new Set(), hasOther = new Set(), q = [];
    for (const o of X.occ) {
      if (!mine.has(o.id) && o.parent != null && X.opOf.has(o.parent)) {
        const pf = X.opOf.get(o.parent);
        if (!hasOther.has(pf)) { hasOther.add(pf); q.push(pf); }
      }
    }
    for (let qi = 0; qi < q.length; qi++) {
      const pf = q[qi];
      if (pf.parent != null && X.opOf.has(pf.parent)) {
        const upF = X.opOf.get(pf.parent);
        if (!hasOther.has(upF)) { hasOther.add(upF); q.push(upF); }
      }
    }
    X.frags.forEach(f => { if (!hasOther.has(f)) SQ_ARR(f.members).forEach(m => SQ_OBJ(m) && gone.add(m.id)); });
    const here = by[1] < 0 ? R.lo : R.hi + 1, k = by[1] < 0 ? all.findIndex(s => s.parent === P && s.index === here) : all.findLastIndex(s => s.parent === P && s.index === here);
    slot = undefined; if (k < 0) return [];
    for (let j = k + Math.sign(by[1]); j >= 0 && j < all.length; j += Math.sign(by[1])) { const s = all[j];
      if (!gone.has(s.parent) && !(s.parent === P && s.index === here)) { slot = s; break; } }
    if (!slot) return []; }
  return sqGuard(model, V, sqPut(V, id, R, slot, el));
}

/* wrap(model, view, ids, kind): a new fragment of operator `kind` round a run of occurrences (and fragments) that share a
   parent and lie next to each other in time: it is added with one operand (an alt with two, the second "else"), and each
   item of the run moves into its first operand */
function sqWrap(model, view, ids, kind) {
  const V = sqView(model, view); if (!V) return null;
  if (!SQ_OPS.includes(kind)) return sqErr(`a fragment's operator is one of ${SQ_OPS.join(', ')}, not ${jsonText(kind)}`);
  const X = sqIndex(model, V), sel = [...new Set(SQ_ARR(ids))]; if (!sel.length) return sqErr('select the messages to wrap first');
  const runs = sel.map(id => [id, sqRunOf(X, V, id)]), bad = runs.find(([, r]) => r.error); if (bad) return bad[1];
  const P = runs[0][1].parent; if (runs.some(([, r]) => r.parent !== P)) return sqErr('what is wrapped lies in one place: these lie in different operands');
  const lo = Math.min(...runs.map(([, r]) => r.lo ?? Infinity)), hi = Math.max(...runs.map(([, r]) => r.hi ?? -Infinity)), items = new Set(sel);
  // each occurrence of the run is selected, or lies in a fragment of P that lies in the run
  for (const o of X.occ.filter(x => x.i >= lo && x.i <= hi)) {
    if (o.parent === P) { if (!items.has(o.id)) return sqErr(`${o.id} lies between what is selected: select it too, or a run with nothing between`); continue; }
    const c = X.chain(o.parent).find(x => (x.f.parent ?? null) === P); if (!c) return sqErr(`${o.id} lies between what is selected, in another place`);
    const r = sqRunOf(X, V, c.f.id); if (r.error || r.lo < lo || r.hi > hi) return sqErr(`fragment ${c.f.id} lies only partly in the run`);
    items.add(c.f.id); }
  const fid = sqNewId(model, 'f'), members = [{ id: `${fid}.1`, type: 'uml.InteractionOperand' }, ...(kind === 'alt' ? [{ id: `${fid}.2`, type: 'uml.InteractionOperand', label: 'else' }] : [])];
  const element = { id: fid, type: 'uml.CombinedFragment', ...(P != null ? { parent: P } : {}), props: { operator: kind }, members };
  return sqGuard(model, V, [{ op: 'add', element, view: V.id, in: 'view' }, ...[...items].map(id => ({ op: 'reparent', id, parent: members[0].id }))]);
}

/* add(model, view, entry, label, at): the palette and N. A lifeline is a model node, placed after the last lifeline selected
   (at.sel, the ids the canvas has selected) or the one `at.after` names, else last, and each use that covers both lifelines
   beside it covers it too; an interaction use goes in the view at the slot `at`, covering the lifelines selected and those
   between them, else `at.covers`, else every lifeline */
function sqAdd(model, view, entry, label, at) {
  const V = sqView(model, view), type = SQ_OBJ(entry) ? entry.type : null; if (!V) return null;
  const ids = SQ_ARR(V.nodeIds), t = SQ_HAS(label) ? String(label) : null, js = SQ_ARR(SQ_OBJ(at) && at.sel).map(x => ids.indexOf(x)).filter(j => j >= 0);
  if (type === 'uml.Lifeline') { const i = js.length ? js[js.length - 1] : SQ_OBJ(at) ? ids.indexOf(at.after) : -1, id = sqNewId(model, t || 'lifeline');
    // a use that covers both its neighbours covers it too, so covers stays next to each other
    const grow = i < 0 || i + 1 >= ids.length ? [] : sqIndex(model, V).occ.filter(o => !o.message && [ids[i], ids[i + 1]].every(x => SQ_ARR(sqProps(o.el).covers).includes(x)))
      .map(o => ({ op: 'set', id: o.id, path: 'props.covers', value: sqProps(o.el).covers.flatMap(x => (x === ids[i] ? [x, id] : [x])) }));
    return sqGuard(model, V, [{ op: 'add', element: { id, type, ...(t ? { label: t } : {}) }, view: V.id, index: i < 0 ? ids.length : i + 1 }, ...grow]); }
  if (type === 'uml.InteractionUse') { const slot = SQ_OBJ(at) && Number.isInteger(at.index) ? at : { index: SQ_ARR(V.edges).length, parent: null };
    const covers = js.length ? ids.slice(Math.min(...js), Math.max(...js) + 1) : SQ_ARR(SQ_OBJ(at) && at.covers).length ? [...at.covers] : [...ids];
    return sqGuard(model, V, [{ op: 'add', element: { id: sqNewId(model, 'ref'), type, ...(t ? { label: t } : {}), ...(slot.parent != null ? { parent: slot.parent } : {}), props: { covers } }, view: V.id, index: slot.index, in: 'view' }]); }
  return null;
}

/* remove(model, view, ids, fromModel): Delete (fromModel false) takes a lifeline out of this view (hide, which takes its
   messages with it, after a set that drops it from each use's covers); Shift + Delete deletes it from the model. A message,
   a use or a fragment lives in the view: either deletes it (a call's replies go with it; a fragment's content stays). An
   operand's content moves to just after its fragment before it goes (S6); the last operand, or all of them at once, takes
   its fragment. With a lifeline among what goes, the commands come as { commands, say }: say, for the hint line, counts the
   messages that go with it */
/* owner(model, view, id, parent): a lifeline has no owner (clearing a malformed parent is left to the default); an operand
   belongs to its fragment; an occurrence or fragment moves to a contiguous slot in the target operand (or outside at top level) */
function sqOwnerSlots(X, V, id, R, parent) {
  const mine = new Set(R.ids), occOf = opId => sqOpOccs(X, opId).filter(o => !mine.has(o.id)), cands = [];
  if (parent == null) {
    const c = X.chain(R.parent), topF = c.length ? c[c.length - 1].f : null, topR = topF ? sqRunOf(X, V, topF.id) : null;
    if (topR && !topR.error && topR.hi != null) cands.push(topR.hi + 1, topR.lo);
    else cands.push(SQ_ARR(V.edges).length);
    return [...new Set(cands)];
  }
  for (let op = parent, seen = new Set(); op != null && X.opOf.has(op);) {
    const inside = occOf(op);
    if (inside.length) { cands.push(inside[inside.length - 1].i + 1, inside[0].i); break; }
    const cf = X.opOf.get(op), ops = SQ_ARR(cf.members).filter(SQ_OBJ).map(m => m.id), pos = ops.indexOf(op);
    if (seen.has(cf)) break;
    seen.add(cf);
    const prev = pos > 0 ? ops.slice(0, pos).flatMap(occOf).sort((a, b) => a.i - b.i) : [];
    const next = pos >= 0 && pos + 1 < ops.length ? ops.slice(pos + 1).flatMap(occOf).sort((a, b) => a.i - b.i) : [];
    if (prev.length) cands.push(prev[prev.length - 1].i + 1);
    if (next.length) cands.push(next[0].i);
    if (prev.length || next.length) break;
    if (R.parent != null && X.opOf.get(R.parent) === cf && R.lo != null) { cands.push(R.lo); break; }
    op = cf.parent;
  }
  if (!cands.length) cands.push(R.lo != null ? R.lo : SQ_ARR(V.edges).length);
  return [...new Set(cands)];
}
function sqOwner(model, view, id, parent) {
  const V = sqView(model, view); if (!V) return null;
  const X = sqIndex(model, V);
  if (X.opOf.has(id)) return sqErr('An operand belongs to its combined fragment');
  if (X.byId.has(id) || X.F.has(id)) {
    const el = X.byId.has(id) ? X.byId.get(id).el : X.F.get(id), p = parent ?? null;
    if ((el.parent ?? null) === p) return [];
    if (p != null && !X.opOf.has(p)) return sqErr(`parent-operand: ${id}'s parent ${jsonText(parent)} is not an operand of view ${V.id}`);
    const R = sqRunOf(X, V, id); if (R.error) return R;
    let firstErr = null;
    for (const index of sqOwnerSlots(X, V, id, R, p)) {
      const cmds = sqPut(V, id, R, { index, parent: p }, el);
      if (!Array.isArray(cmds)) return cmds;
      const guarded = sqGuard(model, V, cmds);
      if (Array.isArray(guarded)) return guarded;
      if (!firstErr) firstErr = guarded;
    }
    return firstErr || sqErr(`parent-operand: ${id} cannot move to ${jsonText(parent)}`);
  }
  const nodes = new Map(); [...SQ_ARR(V.nodes), ...SQ_ARR(model.nodes)].forEach(n => { if (SQ_OBJ(n) && typeof n.id === 'string' && !nodes.has(n.id)) nodes.set(n.id, n); });
  const n = nodes.get(id); if (!n) return null;
  if ((n.parent ?? null) === (parent ?? null)) return [];
  return parent == null ? null : sqErr('parent-operand: a lifeline has no owner');
}

function sqRemove(model, view, ids, fromModel) {
  const V = sqView(model, view); if (!V) return null;
  const X = sqIndex(model, V), lifelines = SQ_ARR(V.nodeIds), sel = new Set(SQ_ARR(ids));
  // every operand of a fragment selected, or the fragment itself too: the fragment goes instead (its content stays, as an unwrap)
  const whole = id => { const f = X.opOf.get(id); return f && (sel.has(f.id) || SQ_ARR(f.members).filter(SQ_OBJ).every(m => sel.has(m.id))) ? f.id : id; };
  const remIds = [...new Set([...sel].map(whole))], rem = new Set(remIds);
  const viewOwnNode = id => SQ_ARR(V.nodes).some(n => SQ_OBJ(n) && n.id === id);
  const modelNode = id => SQ_ARR(model.nodes).some(n => SQ_OBJ(n) && n.id === id);
  const goneNodes = new Set(remIds.filter(id => lifelines.includes(id) || viewOwnNode(id) || modelNode(id)));
  // every occurrence going directly, with its lifeline, or as a reply to one that goes never receives a stale move before its delete/hide
  const goneOcc = new Set();
  for (let more = true; more;) {
    more = false;
    X.occ.forEach(o => {
      if (goneOcc.has(o.id)) return;
      if (rem.has(o.id) || (o.message && (goneNodes.has(o.from) || goneNodes.has(o.to) || goneOcc.has(o.replyTo)))) {
        goneOcc.add(o.id); more = true;
      }
    });
  }
  // a fragment's covers lose every lifeline that goes, in one set: two lifelines of one fragment, or one hidden and one of the view's own
  // deleted, set it once, not each the other's back (audit 25)
  const going = new Set(remIds.filter(id => lifelines.includes(id))), covered = new Set(), off = [];
  const moves = [], sets = [], hides = [], deletes = [], multiOps = [];
  for (const id of remIds) {
    if (lifelines.includes(id) && !fromModel && !viewOwnNode(id)) { // one of the view's own goes by delete
      X.occ.filter(o => !o.message && !goneOcc.has(o.id) && !covered.has(o.id) && SQ_ARR(sqProps(o.el).covers).includes(id)).forEach(o => { covered.add(o.id); sets.push({ op: 'set', id: o.id, path: 'props.covers', value: sqProps(o.el).covers.filter(x => !going.has(x)) }); });
      hides.push({ op: 'hide', id, view: V.id }); continue; }
    const f = X.opOf.get(id);
    if (f && SQ_ARR(f.members).filter(SQ_OBJ).length > 1) { multiOps.push(id); deletes.push({ op: 'delete', id }); continue; }
    // a model message the view lists by id leaves this view only, as Delete takes any element of the model out of a view; it stays in
    // the model and in every other view that lists it. Shift + Delete deletes it; one the view holds lives there, so goes (audit 31)
    if (!f && !fromModel && SQ_ARR(V.edges).includes(id)) { hides.push({ op: 'hide', id, view: V.id }); off.push(id); continue; }
    deletes.push({ op: 'delete', id: f ? f.id : id });
  }
  // move surviving content of removed multi-operand operands innermost-first, before any sets, hides, or deletes run
  if (multiOps.length) {
    multiOps.sort((a, b) => (X.depthMap.get(X.opOf.get(b)) ?? 0) - (X.depthMap.get(X.opOf.get(a)) ?? 0));
    let curM = model, curV = V, curX = X;
    for (const opId of multiOps) {
      const cf = curX.opOf.get(opId); if (!cf) continue;
      const R = sqRunOf(curX, curV, cf.id); if (R.error) return R;
      const mine = sqOpOccs(curX, opId).filter(o => !goneOcc.has(o.id)).map(o => o.id);
      const last = mine.length ? curX.byId.get(mine[mine.length - 1]) : null;
      if (last && last.i !== R.hi) {
        const step = mine.map(x => ({ op: 'move', id: x, view: V.id, index: R.hi }));
        moves.push(...step);
        if (multiOps.length > 1) { curM = apply(curM, step); curV = sqView(curM, V.id); curX = sqIndex(curM, curV); }
      }
    }
  }
  // a call taken off the view takes its replies with it, as its delete does (one the view lists by id leaves it, one it holds goes)
  const offCalls = new Set(off), seenReply = new Set();
  for (let more = true; more;) {
    more = false;
    X.occ.forEach(o => { if (!o.message || sel.has(o.id) || seenReply.has(o.id) || !offCalls.has(sqProps(o.el).replyTo)) return;
      seenReply.add(o.id); more = true;
      if (SQ_ARR(V.edges).includes(o.id)) { hides.push({ op: 'hide', id: o.id, view: V.id }); off.push(o.id); offCalls.add(o.id); }
      else { deletes.push({ op: 'delete', id: o.id }); offCalls.add(o.id); } });
  }
  const out = [...moves, ...sets, ...hides, ...deletes];
  const r = sqGuard(model, V, out), heads = sqHeads(model, V).filter(n => sel.has(n.id)), hs = new Set(heads.map(n => n.id));
  // a message on a lifeline that goes is counted with it, not said again as taken off (audit 32)
  const offSaid = off.filter(id => { const o = X.byId.get(id); return !o || !(hs.has(o.from) || hs.has(o.to)); });
  const took = offSaid.length ? `ook ${offSaid.map(id => sqName(X.byId.get(id) ? X.byId.get(id).el : { id })).join(', ')} off the view (${offSaid.length === 1 ? 'it stays' : 'they stay'} in the model)` : '';
  if (Array.isArray(r) && r.length && took && !heads.length) return { commands: r, say: 'T' + took };
  if (!Array.isArray(r) || !r.length || !heads.length) return r;
  // said as done: a lifeline the view holds as its own is deleted by Delete too, not removed from the view (audit 25, as timing's audit 24)
  const own = id => SQ_ARR(V.nodes).some(x => SQ_OBJ(x) && x.id === id), dels = heads.filter(h => fromModel || own(h.id)), hid = heads.filter(h => !dels.includes(h));
  // the messages counted: this view's on a lifeline that goes, and every other view's a deleted lifeline took (the core's cascade, audit 33)
  const ds = new Set(dels.map(h => h.id)), gone = new Set(X.occ.filter(o => o.message && (hs.has(o.from) || hs.has(o.to))).map(o => o.id));
  // and a timing view's changes of it and their constraints, as the timing and communication hints count them (audit 34)
  // and the connectors it took from every communication view (audit 35)
  const G = ds.size ? interactionGone(model, apply(model, r)) : { message: [], connector: [], change: [], constraint: [] };
  G.message.forEach(e => { if (ds.has(e.from) || ds.has(e.to)) gone.add(e.id); });
  const what = interactionCounts({ message: gone.size, connector: G.connector.length, change: G.change.length, constraint: G.constraint.length }) || 'no message';
  const did = [dels.length && `Deleted ${dels.map(sqName).join(', ')}`, hid.length && `${dels.length ? 'removed' : 'Removed'} ${hid.map(sqName).join(', ')} from the view`].filter(Boolean).join(' and ');
  return { commands: r, say: `${did}, and ${what} with ${heads.length > 1 ? 'them' : 'it'}${took ? '; t' + took : ''}` };
}

/* operands are a fragment's members, edited in the properties panel's member list (src/canvas/edit.js): a guard as text */
const SQ_MEMBER = {
  print: m => String(m.label ?? ''),
  edit: (m, text) => ({ commands: [{ op: 'set', id: m.id, path: 'label', value: String(text).trim() || undefined }] }),
  add: text => ({ type: 'uml.InteractionOperand', label: String(text).trim(), props: {} }),
  holds: n => n.type === 'uml.CombinedFragment',
};

/* ---- the type ---- */
/* rename(model, view, id, text): F2 on a fragment opens on its operator, which its tag draws (its label is drawn nowhere), so
   the text typed is its operator, guarded as the panel's Operator field is; unchanged, nothing (audit 18). Anything else: the default */
function sqRename(model, V, id, text) {
  const X = sqIndex(model, V), o = X.byId.get(id), pre = o && o.message ? sqMsgPre(o.el) : '';
  // a message with «stereotypes»: its field holds them before its label, as drawn; they come off, the rest is its label (audit 19)
  if (pre) { let t = String(text ?? '').trim(); if (t.startsWith(pre)) t = t.slice(pre.length).trim();
    return t === String(o.el.label ?? '') ? [] : [{ op: 'set', id, path: 'label', value: t || undefined }]; }
  const f = X.F.get(id); if (!f) return null;
  const t = String(text ?? '').trim(); if (t === sqOperator(f)) return [];
  if (!SQ_OPS.includes(t)) return sqErr(`a fragment's operator is one of ${SQ_OPS.join(', ')}, not ${jsonText(t)}`);
  return sqGuard(model, V, [{ op: 'set', id, path: 'props.operator', value: t }]);
}

const SEQ_TYPE = registerDiagramType('uml.sequence', {
  untyped: 'Lifeline', word: () => 'Lifeline', // every element it shows is a lifeline, as named, whatever its type (audit 30)
  title: 'sequence diagram',
  // the kinds of line it draws: any other a view lists is not drawn, which validate() says (src/core/model.js, audit 28)
  drawsOnly: ['uml.Message'],
  listedEdges: true, // draws only view.edges when given, none when omitted
  elements: [{ type: 'uml.Lifeline', label: 'Lifeline' }, { type: 'uml.InteractionUse', label: 'Interaction use' }],
  lines: [['Call', 'call'], ['Async', 'async'], ['Reply', 'reply'], ['Create', 'create'], ['Delete', 'delete']].map(([label, sort]) => ({ type: 'uml.Message', label, props: { sort } })),
  items: ['uml.InteractionUse'],
  wraps: SQ_OPS,
  refs: { 'uml.Message': { 'props.replyTo': 'cascade' }, 'uml.InteractionUse': { 'props.covers': 'drop' } },
  props: {
    'uml.Lifeline': [{ key: 'represents', label: 'Represents', kind: 'text' }, { key: 'stereotypes', label: 'Stereotypes', kind: 'list' }],
    'uml.Message': [{ key: 'sort', label: 'Sort', kind: 'enum', options: SQ_SORTS }, { key: 'replyTo', label: 'Reply to', kind: 'text', drawn: false }, { key: 'stereotypes', label: 'Stereotypes', kind: 'list' }],
    'uml.InteractionUse': [{ key: 'refersTo', label: 'Refers to', kind: 'text', drawn: false }, { key: 'covers', label: 'Covers', kind: 'list' }],
    'uml.CombinedFragment': [{ key: 'operator', label: 'Operator', kind: 'enum', options: SQ_OPS }],
  },
  layout: { run: sqRun, pins: false, direction: 'down' },
  // a fragment draws its operator, never its label: no Name field (audit 21; F2 sets the operator, audit 18)
  unnamed: ['uml.CombinedFragment'],
  draw: sqDraw,
  validate: sqProblems,
  rules: SQ_RULES,
  describe: sqDescribe,
  // the PDF's Lines row of a message: its drawn text, «stereotypes» first (audit 20); a view's own message first, as drawn
  text: (model, view, id) => { const e = sqEdgeIdx(model, view).get(id); return e && e.type === 'uml.Message' ? sqMsgText(e) || null : null; },
  paths: sqPaths,
  member: SQ_MEMBER,
  edits: { connect: sqConnect, moveTo: sqMoveTo, wrap: sqWrap, add: sqAdd, remove: sqRemove, rename: sqRename, owner: sqOwner },
});
const sqEdgeIdx = umlViewMemo((model, view) => {
  const m = new Map();
  for (const e of SQ_ARR(view && view.edges)) if (SQ_OBJ(e) && !m.has(e.id)) m.set(e.id, e);
  for (const e of SQ_ARR(model && model.edges)) if (SQ_OBJ(e) && !m.has(e.id)) m.set(e.id, e);
  return m;
});

export { SEQ_TYPE, SQ_RULES, sqDrawnMessages, sqInput, sqRun, sqDraw, sqProblems, sqDescribe, sqPaths, sqConnect, sqMoveTo, sqWrap, sqAdd, sqRemove, sqRename, sqOwner };
