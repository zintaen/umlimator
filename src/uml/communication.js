import { apply } from '../core/apply.js';
import { copyOf, usedIds, jsonText, labelOr, elName, isGone } from '../core/model.js';
import { ownNodes, registerDiagramType } from '../core/registry.js';
import { esc, fit, textW, trimDash, widest } from '../core/text.js';
import { SHAPE, r2 } from '../draw/shapes.js';
import { rowsFor, settlePins, untangle } from '../layout/layered.js';
import { layoutTyped } from '../typed/layout.js';
import { leaveIssues, overlapIssues, routeAudit, throughIssues } from '../layout/audit.js';
import { brLines } from '../typed/draw.js';
import './frame.js'; // SHAPE.lifeline, the head a lifeline is drawn with
import { IA_GONE, interactionWalk, messageNumbers, replyCallFor, INTERACTION_RULES, interactionProblems, interactionGone, interactionCounts } from './interaction.js';
import { umlViewMemo } from './class.js';

/* ---------- the communication diagram, uml.communication (work package 3.5, notes/stage-3.md §6) ----------
   Lifelines joined by connectors; messages are model edges, and the view's `edges` lists the connectors, then the messages
   in time order (model.md row 12). A view is laid out by layoutTyped, like a class view: lifelines are classifier heads,
   connectors the lines, a self connector a loop. The messages on one connector are a stack (S7): a node of the layered
   graph, as wide as its widest row and 16 px tall per message, with its connector split in two through it; after the
   layout the two halves are one connector again and the stack is one `message-row` node per message, its number (S8, from
   src/uml/interaction.js), its text and a small arrow toward its receiver. Ships in lib/umlimator-all.js only. */

const CM_OBJ = x => x !== null && typeof x === 'object' && !Array.isArray(x), CM_ARR = x => (Array.isArray(x) ? x : []);
const CM_HAS = x => x != null && x !== '' && !(typeof x === 'string' && x.trim() === ''); // text of only spaces shows nothing, as "" (audit 52)
const CM_SORTS = ['call', 'async', 'reply', 'create', 'delete'];
const CM_ROW = { h: 16, px: 11, arrow: 16, pad: 5, max: 280, lh: 13 }; // a message row: its height, font, arrow's room, padding, widest stack, each line more
const CM_STACK = '\u0000'; // a stack's id and its connector's halves': the connector's id after it, never a model id
const cmEdgeIdx = umlViewMemo((model, view) => {
  const m = new Map();
  for (const e of CM_ARR(view && view.edges)) if (CM_OBJ(e) && !m.has(e.id)) m.set(e.id, e);
  for (const e of CM_ARR(model && model.edges)) if (CM_OBJ(e) && !m.has(e.id)) m.set(e.id, e);
  return m;
});

/* ---- the view read: lifelines, connectors and messages, each message on the connector that carries it ---- */
function cmBuild(model) {
  const ns = CM_ARR(model && model.nodes), es = CM_ARR(model && model.edges), vs = CM_ARR(model && model.views);
  const N = new Map(), nodePath = new Map(), E = new Map(), edgePath = new Map(), walkById = new Map(), viewIdx = new Map();
  for (let i = 0; i < ns.length; i++) {
    const n = ns[i];
    if (CM_OBJ(n) && typeof n.id === 'string') {
      if (!N.has(n.id)) N.set(n.id, n);
      if (!nodePath.has(n.id)) nodePath.set(n.id, `nodes[${i}]`);
    }
  }
  for (let i = 0; i < es.length; i++) {
    const e = es[i];
    if (CM_OBJ(e)) {
      if (!walkById.has(e.id)) walkById.set(e.id, [e, `edges[${i}]`]);
      if (typeof e.id === 'string') {
        if (!E.has(e.id)) E.set(e.id, e);
        if (!edgePath.has(e.id)) edgePath.set(e.id, `edges[${i}]`);
      }
    }
  }
  for (let i = 0; i < vs.length; i++) {
    const v = vs[i];
    if (!viewIdx.has(v)) viewIdx.set(v, i);
  }
  return { ns, es, vs, N, nodePath, E, edgePath, walkById, viewIdx };
}
const CM_CTX_SEEN = new WeakMap(), CM_NULL_VIEW = Symbol('null-view');
function cmCtx(model, view) {
  if (!CM_OBJ(model)) return cmBuild(model);
  const ns = Array.isArray(model.nodes) ? model.nodes : null, es = Array.isArray(model.edges) ? model.edges : null, vs = Array.isArray(model.views) ? model.views : null;
  const nn = ns ? ns.length : 0, en = es ? es.length : 0, vn = vs ? vs.length : 0;
  const n0 = nn ? ns[0] : undefined, nLast = nn ? ns[nn - 1] : undefined, e0 = en ? es[0] : undefined, eLast = en ? es[en - 1] : undefined;
  const vk = CM_OBJ(view) ? view : CM_NULL_VIEW, c = CM_CTX_SEEN.get(model);
  if (c && c.nodes === ns && c.edges === es && c.views === vs && c.nn === nn && c.en === en && c.vn === vn
    && c.n0 === n0 && c.nLast === nLast && c.e0 === e0 && c.eLast === eLast && !c.seen.has(vk)) {
    c.seen.add(vk); return c.ctx;
  }
  const ctx = cmBuild(model);
  CM_CTX_SEEN.set(model, { nodes: ns, edges: es, views: vs, nn, en, vn, n0, nLast, e0, eLast, seen: new Set([vk]), ctx });
  return ctx;
}
function commIndex(model, view, ctx = null) {
  let N = ctx ? ctx.N : null, E = ctx ? ctx.E : null;
  if (!N) { N = new Map(); CM_ARR(model && model.nodes).forEach(n => { if (CM_OBJ(n) && typeof n.id === 'string' && !N.has(n.id)) N.set(n.id, n); }); }
  if (!E) { E = new Map(); CM_ARR(model && model.edges).forEach(e => { if (CM_OBJ(e) && typeof e.id === 'string' && !E.has(e.id)) E.set(e.id, e); }); }
  const ids = [...new Set(CM_ARR(view && view.nodeIds).filter(id => N.has(id)))], shown = new Set(ids);
  const list = [...new Set(CM_ARR(view && view.edges).map(x => (typeof x === 'string' ? E.get(x) : x)))].filter(e => CM_OBJ(e) && typeof e.id === 'string'); // listed twice: once
  const pair = (a, b) => [a, b].sort().join(CM_STACK), joins = e => shown.has(e.from) && shown.has(e.to);
  const connectors = list.filter(e => e.type === 'uml.Connector' && joins(e)), carrier = new Map(), on = new Map();
  connectors.forEach(c => { const k = pair(c.from, c.to); if (!carrier.has(k)) carrier.set(k, c); on.set(c.id, []); });
  const messages = list.filter(e => e.type === 'uml.Message');
  messages.forEach(m => { const c = joins(m) && carrier.get(pair(m.from, m.to)); if (c) on.get(c.id).push(m); });
  return { N, E, ids, shown, connectors, messages, on, carrierOf: (a, b) => carrier.get(pair(a, b)) || null };
}

const cmNameOf = x => (x ? elName(x) : '');
const cmPropsOf = x => (CM_OBJ(x && x.props) ? x.props : {});
const cmSortOf = m => (CM_SORTS.includes(cmPropsOf(m).sort) ? cmPropsOf(m).sort : 'call'); // any other is drawn as a call (the shared sort rule)
const cmStereoOf = n => CM_ARR(cmPropsOf(n).stereotypes).filter(CM_HAS).map(String);
// a lifeline's head text: "api : ShopApi", or the name alone
const cmHeadText = n => cmNameOf(n) + (CM_HAS(cmPropsOf(n).represents) ? ' : ' + cmPropsOf(n).represents : '');
const CM_KEYWORD = { create: '«create»', delete: '«destroy»' };
// a message's «stereotypes» (audit 19), then its sort's keyword, then its label
const cmMsgPre = m => cmStereoOf(m).map(t => `«${t}»`).join(' '), cmMsgSay = m => [cmMsgPre(m), m.label].filter(CM_HAS).join(' ');
const cmRowText = (m, num) => { const t = [cmMsgPre(m), CM_KEYWORD[cmSortOf(m)], m.label].filter(CM_HAS).join(' '); return `${num ?? '?'}${t ? ': ' + t : ''}`; }; // "1.1.3: «create» new(order)"; a message with no text, its number
const cmRowW = t => Math.ceil(Math.min(CM_ROW.max, widest(brLines(t), l => textW(l, CM_ROW.px)) + CM_ROW.arrow + 2 * CM_ROW.pad + 2));
// a row's height: a text the author broke (a Mermaid <br>, F2's Shift+Enter) a line each (audit 22)
const cmRowH = t => CM_ROW.h + (brLines(t).length - 1) * CM_ROW.lh;
const cmPlural = (k, w) => `${k} ${k === 1 ? w : w + 's'}`;
// numbers in their order: 1 < 1.1 < 1.1.2 < 1.2 < 2
const cmByNumberFallback = (a, b) => { const p = String(a).split('.').map(Number), q = String(b).split('.').map(Number);
  for (let i = 0; i < Math.max(p.length, q.length); i++) { const d = (p[i] ?? -1) - (q[i] ?? -1); if (d) return d; } return 0; };
function cmByNumber(a, b) {
  const sa = String(a), sb = String(b), la = sa.length, lb = sb.length;
  let ia = 0, ib = 0;
  while (ia < la || ib < lb) {
    if (ia >= la) return -1;
    if (ib >= lb) return 1;
    let va = 0, vb = 0;
    const sa0 = ia, sb0 = ib;
    while (ia < la) { const c = sa.charCodeAt(ia); if (c === 46) break; if (c < 48 || c > 57) return cmByNumberFallback(sa, sb); va = va * 10 + (c - 48); ia++; }
    while (ib < lb) { const c = sb.charCodeAt(ib); if (c === 46) break; if (c < 48 || c > 57) return cmByNumberFallback(sa, sb); vb = vb * 10 + (c - 48); ib++; }
    if (ia === sa0 || ib === sb0 || (ia < la && ia + 1 === la) || (ib < lb && ib + 1 === lb) || ia - sa0 > 15 || ib - sb0 > 15) return cmByNumberFallback(sa, sb);
    if (va !== vb) return va - vb;
    if (ia < la) ia++;
    if (ib < lb) ib++;
  }
  return 0;
}
function cmSortByNum(items, numOf) {
  if (items.length < 2) return items.slice();
  const entries = [];
  for (let i = 0; i < items.length; i++) {
    const s = numOf(items[i]);
    if (typeof s !== 'string' || !s.length) return items.slice().sort((a, b) => cmByNumber(numOf(a), numOf(b)));
    entries.push({ item: items[i], s, pos: 0 });
  }
  const out = [], stack = [entries];
  while (stack.length) {
    const grp = stack.pop();
    if (grp.length === 1) { out.push(grp[0].item); continue; }
    const done = [], rest = [];
    let single = true, firstVal = -1;
    for (let i = 0; i < grp.length; i++) {
      const e = grp[i], s = e.s, n = s.length;
      let p = e.pos;
      if (p >= n) { done.push(e); continue; }
      const start = p;
      let v = 0;
      while (p < n) {
        const c = s.charCodeAt(p);
        if (c === 46) break;
        if (c < 48 || c > 57) return items.slice().sort((a, b) => cmByNumber(numOf(a), numOf(b)));
        v = v * 10 + (c - 48);
        p++;
      }
      if (p === start || (p < n && p + 1 === n) || p - start > 15) return items.slice().sort((a, b) => cmByNumber(numOf(a), numOf(b)));
      e.pos = p < n ? p + 1 : n;
      e.val = v;
      if (rest.length === 0) firstVal = v;
      else if (v !== firstVal) single = false;
      rest.push(e);
    }
    for (let i = 0; i < done.length; i++) out.push(done[i].item);
    if (!rest.length) continue;
    if (single) { stack.push(rest); continue; }
    const buckets = new Map();
    for (let i = 0; i < rest.length; i++) {
      const e = rest[i];
      let b = buckets.get(e.val);
      if (!b) buckets.set(e.val, b = []);
      b.push(e);
    }
    const keys = [...buckets.keys()].sort((a, b) => a - b);
    for (let i = keys.length - 1; i >= 0; i--) stack.push(buckets.get(keys[i]));
  }
  return out;
}

/* ---- a message row: its number and text, and an arrow toward the receiver (filled for a call or a delete, open for async
   and create, dashed and open for a reply). n.dir: right, left, down or up ---- */
const CM_ARROW_TURN = { right: 0, down: 90, left: 180, up: 270 };
function cmArrowOf(sort, cx, cy, dir) {
  const head = sort === 'call' || sort === 'delete' ? `<path d="M${r2(cx + 1)} ${r2(cy - 3.5)}L${r2(cx + 6)} ${r2(cy)}L${r2(cx + 1)} ${r2(cy + 3.5)}Z" fill="var(--um-text)"/>`
    : `<path d="M${r2(cx + 1.5)} ${r2(cy - 3.5)}L${r2(cx + 6)} ${r2(cy)}L${r2(cx + 1.5)} ${r2(cy + 3.5)}" fill="none"/>`;
  return `<g class="mr-arrow" stroke="var(--um-text)" stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round" transform="rotate(${CM_ARROW_TURN[dir] || 0} ${r2(cx)} ${r2(cy)})">`
    + `<path d="M${r2(cx - 6)} ${r2(cy)}H${r2(cx + 5)}"${sort === 'reply' ? ' stroke-dasharray="2.2 1.8"' : ''}/>${head}</g>`;
}
SHAPE['message-row'] = {
  draw(n) {
    const { x, y, w, h } = n, t = String(n.label ?? ''), ls = brLines(t), cy = y + h / 2, ty = cy - (ls.length - 1) * CM_ROW.lh / 2; // the arrow by the first line
    return `<g class="node message-row" data-id="${esc(n.id)}" data-shape="message-row" data-sort="${esc(n.sort)}" tabindex="-1" role="img" aria-label="${esc(n.aria || 'Message ' + t)}">`
      + `<rect x="${r2(x)}" y="${r2(y)}" width="${r2(w)}" height="${r2(h)}" class="mr-back" fill="var(--um-stage-bg)"/>${cmArrowOf(n.sort, x + CM_ROW.pad + 6, ty, n.dir)}`
      + ls.map((l, i) => `<text x="${r2(x + CM_ROW.pad + CM_ROW.arrow)}" y="${r2(ty + i * CM_ROW.lh + 3.8)}" fill="var(--um-text)" style="font:500 ${CM_ROW.px}px var(--um-sans, sans-serif)">${esc(fit(l, CM_ROW.px, w - CM_ROW.arrow - 2 * CM_ROW.pad))}</text>`).join('') + '</g>';
  },
};

/* ---- the legend: the connector, then each kind of message the view draws ---- */
const CM_LEGEND = [['call', 'Call', 'waits for its reply'], ['async', 'Async', 'sent without waiting'], ['reply', 'Reply', 'the answer to a call'],
  ['create', 'Create', '«create»: makes its receiver'], ['delete', 'Delete', '«destroy»: ends its receiver']];
const cmLegendItem = (svg, name, says) => `<span class="lgi" title="${esc(name + ' — ' + says)}"><svg class="lgs" viewBox="0 0 28 16" aria-hidden="true">${svg}</svg><b>${esc(name)}</b><span>${esc(says)}</span></span>`;
const cmLegendOf = sorts => [cmLegendItem('<path d="M2 8H26" stroke="var(--um-muted)" stroke-width="1.4"/>', 'Connector', 'a link messages are sent along'),
  ...CM_LEGEND.filter(([s]) => sorts.has(s)).map(([s, name, says]) => cmLegendItem(cmArrowOf(s, 14, 8, 'right'), name, says))];

/* ---- the view laid out: { model, view, memo } ----
   The lifelines and the stacks are ranked as the map ranks its cards (longest paths, cycles broken depth first, columns
   ordered by untangle and rows by rowsFor, src/layout/layered.js): the lifelines are ranked first, without the stacks, and
   then each link runs from its earlier lifeline to its later one, a stack between the two, so a connector's halves leave
   its stack on opposite sides and its rows' arrows point both ways. A lifeline no connector reaches goes in a row under the rest. A view's
   pins (`layout`, by lifeline) win, in the same columns and rows, which a drag or Alt + arrows on a lifeline writes; a
   node a pin would cover moves down. The host's ranking (`pos`) is not used: it has no place for a stack */
// each node's column: the longest path to it over the links, cycles broken depth first; fwd, the links kept. tight: each node
// in the column after its nearest sender's instead, and after its stacks' (commGeo's second try, audit 79)
function cmRank(ids, links, tight = false) {
  const outs = new Map(ids.map(id => [id, []])), back = new Set(), st = new Map();
  links.forEach((l, k) => outs.get(l[0]).push(k));
  const dfs = u => { const fr = [[u, 0]]; st.set(u, 1); // a stack of frames, not recursion: a chain of any length
    while (fr.length) { const f = fr[fr.length - 1], ks = outs.get(f[0]); if (f[1] === ks.length) { fr.pop(); st.set(f[0], 2); continue; }
      const k = ks[f[1]++], v = links[k][1]; if (st.get(v) === 1) back.add(k); else if (!st.has(v)) { st.set(v, 1); fr.push([v, 0]); } } };
  [...ids.filter(id => !links.some(l => l[1] === id)), ...ids].forEach(id => { if (!st.has(id)) dfs(id); });
  const fwd = links.filter((l, k) => !back.has(k)), rank = Object.create(null);
  ids.forEach(id => { rank[id] = 0; });
  for (let it = 0, more = true; more && it <= ids.length; it++) { more = false; fwd.forEach(([a, b]) => { if (rank[b] < rank[a] + 1) { rank[b] = rank[a] + 1; more = true; } }); }
  if (tight) { const ins = new Map(ids.map(id => [id, []])); fwd.forEach(([a, b]) => ins.get(b).push(a));
    [...ids].sort((a, b) => rank[a] - rank[b]).forEach(id => { const p = ins.get(id), st = p.filter(a => a[0] === CM_STACK), q = p.filter(a => a[0] !== CM_STACK);
      if (p.length) rank[id] = Math.max(q.length ? Math.min(...q.map(a => rank[a])) + 1 : 0, ...st.map(a => rank[a] + 1)); }); } // a stack's lifeline stays after it
  return { rank, fwd };
}
// each lifeline's distance over the connectors (either way) from the first of its group in ids
function cmHops(ids, pairs) {
  const nb = new Map(ids.map(id => [id, []])), rank = Object.create(null);
  pairs.forEach(([a, b]) => { nb.get(a).push(b); nb.get(b).push(a); });
  ids.forEach(id => { if (id in rank) return; rank[id] = 0; for (let q = [id], i = 0; i < q.length; i++) nb.get(q[i]).forEach(v => { if (!(v in rank)) { rank[v] = rank[q[i]] + 1; q.push(v); } }); });
  return rank;
}
function cmPlace(ids, links, pins, tight = false) {
  const { rank, fwd } = cmRank(ids, links, tight), lined = new Set(links.flatMap(l => l));
  const seen = Object.create(null); links.forEach(l => l.forEach(id => { seen[id] ??= Object.keys(seen).length; }));
  const at = Object.create(null), cols = [];
  ids.filter(id => lined.has(id)).forEach(id => (cols[rank[id]] ||= []).push(id));
  const mains = cols.filter(Boolean).map(c => c.sort((a, b) => seen[a] - seen[b])), ranks = mains.map(c => rank[c[0]]);
  untangle(mains, fwd);
  const row = rowsFor(mains, fwd);
  mains.forEach((c, k) => c.forEach(id => { at[id] = [ranks[k], row[id]]; }));
  const loose = ids.filter(id => !lined.has(id)), per = Math.max(2, mains.length), under = Math.max(-1, ...Object.values(at).map(p => p[1])) + 1;
  loose.forEach((id, k) => { at[id] = [k % per, under + Math.floor(k / per)]; });
  if (pins.size) { // pinned first (two on one cell: the later to the nearest free one, settlePins), then each other node at its place or the nearest free one below it
    const S = settlePins([...pins], {}, () => []); ids.forEach(id => { if (pins.has(id)) pins.set(id, S[id]); });
    const taken = [...pins.values()], free = (c, r) => !taken.some(([c2, r2]) => c2 === c && Math.abs(r2 - r) < 1);
    ids.forEach(id => { if (pins.has(id)) { at[id] = pins.get(id); return; } let [c, r] = at[id]; while (!free(c, r)) r++; at[id] = [c, r]; taken.push([c, r]); });
  }
  return at;
}
function commGeo({ model, view, memo }) {
  const I = commIndex(model, view), nums = messageNumbers(model, view), L = CM_OBJ(view.layout) ? view.layout : {};
  const pins = new Map(I.ids.filter(id => Object.hasOwn(L, id) && Array.isArray(L[id]) && L[id].length === 2 && L[id].every(Number.isFinite)).map(id => [id, L[id]]));
  const heads = I.ids.map(id => { const n = I.N.get(id), d = { id, label: cmHeadText(n), type: n.type || 'uml.Lifeline', kind: 'file', shape: 'lifeline', stereotypes: cmStereoOf(n),
    aria: `Lifeline ${cmHeadText(n)}${cmStereoOf(n).length ? ` (${cmStereoOf(n).join(', ')})` : ''}` };
    return { ...d, ...SHAPE.lifeline.size(d) }; });
  const conAria = c => `Connector ${c.from === c.to ? `from ${cmNameOf(I.N.get(c.from))} to itself` : `between ${cmNameOf(I.N.get(c.from))} and ${cmNameOf(I.N.get(c.to))}`}, ${cmPlural(I.on.get(c.id).filter(m => isGone(c) || !isGone(m)).length, 'message')}`; // the model after's count on the diff page (audit 56)
  const pairs = I.connectors.filter(c => c.from !== c.to).map(c => { const f = (I.on.get(c.id)[0] || c).from; return [f, f === c.from ? c.to : c.from]; });
  // the nodes and lines laid out, each link the way rank gives it: a stack ranked after both its lifelines leaves both halves
  // on one side, its arrows the same way and one half back across the picture
  const build = rank => {
    const onward = (a, b) => (rank[a] <= rank[b] ? [a, b] : [b, a]);
    const nodes = heads.map(n => ({ ...n })), edges = [], links = [], stacks = new Map();
    I.connectors.forEach(c => {
      const ms = I.on.get(c.id), plain = { id: c.id, _id: c.id, type: c.type, from: c.from, to: c.to, end: { from: 'none', to: 'none' }, aria: conAria(c) };
      if (!ms.length) { edges.push(plain); if (c.from !== c.to) links.push(onward(c.from, c.to)); return; }
      const [s, t] = onward(c.from, c.to), texts = ms.map(m => cmRowText(m, nums.get(m.id))), id = CM_STACK + c.id;
      const st = { id, label: '', name: `the messages on ${cmNameOf(I.N.get(c.from))}–${cmNameOf(I.N.get(c.to))}`, kind: 'file', w: Math.max(...texts.map(cmRowW)), h: texts.reduce((a, t) => a + cmRowH(t), 0) }; // name: what a warning calls it
      nodes.push(st); stacks.set(c.id, { st, ms, texts, s, t });
      links.push([s, id], ...(s === t ? [] : [[id, t]]));
      edges.push({ ...plain, id: id + CM_STACK + 'a', from: s, to: id }, { ...plain, id: id + CM_STACK + 'b', from: id, to: t });
    });
    return { nodes, edges, links, stacks };
  };
  // each link's way, from the lifelines ranked alone (the longest path to each)
  const B = build(cmRank(I.ids, pairs).rank), ids = B.nodes.map(n => n.id), C = build(cmHops(I.ids, pairs));
  // a view of up to 30 cards that check() finds problems in is laid out twice more: each lifeline in the column
  // after its nearest sender (cmRank's tight), not its farthest; and each in the column of its distance over the connectors
  // from the first one, either way, the links' ways from that (a ring of four drawn as a diamond, not two columns joined by an
  // X); the one with the fewest problems and no more crossings kept. A line from the first of three linked lifelines to the
  // third ran round the second's bottom and across the second's own line to the third (audit 79). Which one is chosen with
  // no pins; a view with pins is laid out the chosen way, its pins kept: one pin (a drag, Alt + arrows) on a view a retry
  // drew sent it back to the first way, the other lifelines to other columns and the crossing back (audit 80)
  const told = h => { const is = [...overlapIssues(h, ''), ...routeAudit(h, ''), ...throughIssues(h, ''), ...leaveIssues(h, '')], k = is.filter(x => / cross$/.test(x)).length; return [k, is.length]; };
  // (a try with a stack not in a column between its two lifelines' is skipped: its halves would leave it on one side)
  const between = (T, at) => [...T.stacks.values()].every(({ st, s, t }) => s === t || (at[s][0] - at[st.id][0]) * (at[t][0] - at[st.id][0]) < 0);
  const tries = [B, C], placed = (k, P) => cmPlace(ids, tries[k].links, new Map(P), true);
  const choose = M => { const at0 = cmPlace(ids, B.links, new Map()); let best = cmLay(B.nodes, B.edges, B.stacks, at0, I, nums, view, M), won = -1;
    if (B.nodes.length > 30) return [best, won];
    let a = told(best); if (!a[1]) return [best, won];
    const own = new Set([JSON.stringify(ids.map(id => at0[id]))]);
    tries.forEach((T, k) => { const at = placed(k, []), sig = JSON.stringify(ids.map(id => at[id])) + (k ? JSON.stringify(T.links) : ''); if (own.has(sig) || !a[1] || !between(T, at)) return; own.add(sig);
      const m = M && ((M.cmTries ||= {})[k] ||= {}); if (m) m.noSwap = M.noSwap; const h = cmLay(T.nodes, T.edges, T.stacks, at, I, nums, view, m), b = told(h);
      if (b[0] <= a[0] && b[1] < a[1]) { best = h; a = b; won = k; } });
    return [best, won]; };
  if (!pins.size) return choose(memo)[0];
  const free = memo && (memo.cmFree ||= {}); if (free) free.noSwap = memo.noSwap;
  const [, won] = choose(free), T = won < 0 ? B : tries[won], at = won < 0 ? cmPlace(ids, B.links, pins) : placed(won, pins);
  if (won >= 0 && !between(T, at)) return cmLay(B.nodes, B.edges, B.stacks, cmPlace(ids, B.links, pins), I, nums, view, memo);
  return cmLay(T.nodes, T.edges, T.stacks, at, I, nums, view, memo);
}
function cmLay(nodes, edges, stacks, at, I, nums, view, memo) {
  nodes.forEach(n => { [n.col, n.row] = at[n.id]; });
  // a self connector's loop through its stack, which the router would leave crossing itself. Three ways, in the layout's own
  // axes (which a view laid out down turns): in the same row, straight into the stack's near side and back over the top into
  // the lifeline's (under the bottom when the stack sits lower than the lifeline: a lifeline centred between it and another
  // stack sent the loop over the top, round the whole picture and across the other connector, audit 73), else from the
  // lifeline's top or bottom into the stack's near side and from the stack's side facing the lifeline into the lifeline's far
  // one; then two parallel lines between the lifeline's side facing the stack and the stack's near side; then back the other
  // way round. The first is kept unless a loop crosses or shares a line with another connector and a later way has fewer
  // such (then fewer problems in all): another connector into the same side of the lifeline can leave no room for the first.
  // A way whose loop runs far from its lifeline and stack, or meets another line end to end, loses too: laid out down, the
  // first way could take a loop round another lifeline and onto that one's own loop, crossing nothing (audit 74)
  const loops = [...stacks.values()].filter(({ st, s, t }) => s === t && at[s][0] !== at[st.id][0]).map(({ st, s }) => {
    const [c, r] = at[s], [c2, r2] = at[st.id], [near, far] = c2 > c ? ['left', 'right'] : ['right', 'left'], [up, down] = r2 < r ? ['top', 'bottom'] : ['bottom', 'top'];
    const back = r2 > r ? 'bottom' : 'top', other = back === 'top' ? 'bottom' : 'top';
    return { a: edges.find(e => e.to === st.id), b: edges.find(e => e.from === st.id), ways: Math.abs(r2 - r) < 1
      ? [[far, near, back, back], [far, near, near, far], [far, near, other, other]] : [[up, near, down, far], [far, near, near, far], [up, near, near, up]] };
  });
  // no port repair: on the stress fixture it saves a fifth of a layout, which a message edit pays (§10), for 13 crossings, not 11
  const run = (k, m) => { loops.forEach(({ a, b, ways }, i) => { const v = ways[Array.isArray(k) ? k[i] : k]; Object.assign(a, { fromSide: v[0], toSide: v[1] }); Object.assign(b, { fromSide: v[2], toSide: v[3] }); });
    return cmFinish(layoutTyped({ nodes, edges, direction: view.direction === 'down' ? 'down' : 'right', gap: 64, rgap: 40, repair: false, reroute: false }, m), I, stacks, nums, view); }; // no rip-up pass: P1 on a shared CI runner
  let best = run(0, memo);
  if (loops.length) {
    const ids = new Set(loops.map(l => l.a._id)), mine = h => h.edges.filter(e => ids.has(e.id));
    // a shared line weighs three crossings: two lines on one track read as one (audit 75: the loops' ways were chosen on
    // the loops' own problems, so a way that put two other connectors on one track was kept); [5]: some line is shared
    const shares = x => x.endsWith(' share a line'), weigh = a => a.reduce((k, x) => k + (shares(x) ? 3 : 1), 0);
    const score = h => { const all = routeAudit({ edges: h.edges }, ''); return [mine(h).reduce((k, e) => k + cmKnots(e.pts, cmBox(h, e)), 0), weigh(routeAudit({ edges: h.edges }, '', new Set(mine(h)))),
      mine(h).reduce((k, e) => k + cmFar(h, e), 0), mine(h).reduce((k, e) => k + cmMeets(h, e), 0), weigh(all), all.some(shares) ? 1 : 0]; };
    const better = (q, n) => { const i = q.findIndex((v, j) => v !== n[j]); return i >= 0 && q[i] < n[i]; };
    let n = score(best);
    // each other way laid out with a memo of its own, kept on the view's (memo.cmWays), so a redraw of an unchanged view repaints it
    const bad = q => q[0] || q[1] || q[2] || q[3] || q[5], lay = k => { const m = memo && ((memo.cmWays ||= {})[k] ||= {}); if (m) m.noSwap = memo.noSwap; return run(k, m); };
    let way = loops.map(() => 0);
    for (let k = 1; k < 3 && bad(n); k++) { const h = lay(k), q = score(h); if (better(q, n)) { best = h; n = q; way = loops.map(() => k); } }
    // then, while a loop still strays, crosses or knots, one loop's other ways at a time, the rest kept, never straying
    // further: two loops can each need a different way (audit 74). The loops in trouble first, then the others (one moved
    // aside can make room); at most four more layouts, so a view of many loops that stay crossed pays a few, not two a loop
    const worse = (h, e) => !e || cmKnots(e.pts, cmBox(h, e)) + cmFar(h, e) + cmMeets(h, e) + routeAudit({ edges: h.edges }, '', new Set([e])).length > 0;
    const near = new Set(); if (n[5]) { const refs = []; routeAudit({ edges: best.edges }, '', null, refs).forEach((x, j) => { if (shares(x)) for (const e of refs[j]) near.add(e.from).add(e.to); }); }
    const sick = loops.length > 1 && bad(n) ? loops.map(l => (worse(best, best.edges.find(e => e.id === l.a._id)) ? 2 : near.has(l.a.from) ? 1 : 0)) : [];
    const order = [...sick.keys()].sort((i, j) => sick[j] - sick[i]);
    for (let o = 0, left = 4; o < order.length && left > 0 && bad(n); o++) { const i = order[o];
      for (let k = 0; k < 3 && left > 0 && bad(n); k++) { const w = way.map((v, j) => (j === i ? k : v)); if (k === way[i] || w.every(v => v === w[0])) continue;
        left--; const h = lay(w), q = score(h); if (better(q, n) && q[2] <= n[2] && q[3] <= n[3]) { best = h; n = q; way = w; } } }
  }
  return best;
}

// a line's two runs crossing (not meeting end to end), axis-aligned
const cmCrosses = P => P.slice(1).some((b, i) => P.slice(i + 3).some((d, k) => { const a = P[i], c = P[i + k + 2], h = a[1] === b[1];
  if (h === (c[1] === d[1])) return false;
  const [A, B, C, D] = h ? [a, b, c, d] : [c, d, a, b];
  return C[0] > Math.min(A[0], B[0]) && C[0] < Math.max(A[0], B[0]) && A[1] > Math.min(C[1], D[1]) && A[1] < Math.max(C[1], D[1]); }));
// the points where a line's runs cross each other outside box b (its stack), axis-aligned: a self connector's loop tied in a knot
const cmKnots = (P, b) => P.slice(1).reduce((k, q, i) => k + P.slice(i + 3).filter((d, j) => { const p = P[i], c = P[i + j + 2], h = p[1] === q[1];
  if (h === (c[1] === d[1])) return false;
  const [A, B, C, D] = h ? [p, q, c, d] : [c, d, p, q], x = C[0], y = A[1];
  return x > Math.min(A[0], B[0]) && x < Math.max(A[0], B[0]) && y > Math.min(C[1], D[1]) && y < Math.max(C[1], D[1]) && !(b && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h); }).length, 0);
// the box a connector's stack fills in the finished geometry: its rows
const cmBox = (g, e) => { const rs = (e.stack || []).map(id => g.byId[id]).filter(Boolean); if (!rs.length) return null;
  const y = Math.min(...rs.map(r => r.y)); return { x: rs[0].x, y, w: rs[0].w, h: Math.max(...rs.map(r => r.y + r.h)) - y }; };
// a self connector's loop that strays: 1 when it runs over 40 px past the box of its lifeline and stack
const cmFar = (g, e) => { const own = [g.byId[e.from], cmBox(g, e)].filter(Boolean); if (!own.length) return 0;
  const x0 = Math.min(...own.map(n => n.x)) - 40, y0 = Math.min(...own.map(n => n.y)) - 40, x1 = Math.max(...own.map(n => n.x + n.w)) + 40, y1 = Math.max(...own.map(n => n.y + n.h)) + 40;
  return +!e.pts.every(([x, y]) => x >= x0 && x <= x1 && y >= y0 && y <= y1); };
// the other lines a line meets end to end at a point on no card: two loops drawn as one line between their stacks
const cmMeets = (g, e) => { const on = ([x, y]) => g.nodes.some(n => x >= n.x && x <= n.x + n.w && y >= n.y && y <= n.y + n.h);
  const mine = new Set(e.pts.filter(p => !on(p)).map(p => p.join())); return g.edges.filter(f => f !== e && f.pts.some(p => mine.has(p.join()))).length; };
// a loop's two ends on one side of its node, each with the first run along it, change places: x on a top or bottom, y on a side
const cmSwapEnds = (P, side) => { const v = side === 'T' || side === 'B' ? 0 : 1, n = P.length, Q = P.map(r => [...r]), x = P[0][v], y = P[n - 1][v];
  if (P[1][v] !== x || P[n - 2][v] !== y) return P;
  Q[0][v] = Q[1][v] = y; Q[n - 1][v] = Q[n - 2][v] = x; return cmCrosses(Q) ? P : Q; };

/* The laid-out graph as it is drawn, a new object (layoutTyped's memo keeps the one it returned): each stack replaced by its
   rows, each connector's halves joined through its stack, geo.order, the slots and the legend */
function cmFinish(g, I, stacks, nums, view) {
  const byId = Object.create(null), order = [...I.ids];
  g.nodes.forEach(n => { if (n.id[0] !== CM_STACK) byId[n.id] = { ...n }; });
  // the rows counted and placed among the messages drawn, in the view's order, as describe() counts them (audit 42; sequence, audit 41)
  // on the diff page over the live ones only, as the model after the change counts them; a removed one is said by its number (audit 48)
  const rows = new Set([...stacks.values()].flatMap(S => S.ms.map(m => m.id))), drawn = I.messages.filter(m => rows.has(m.id) && !IA_GONE(m));
  const E = new Map(g.edges.map(e => [e.id, e])), edges = [], total = drawn.length, place = new Map(drawn.map((m, k) => [m.id, k + 1]));
  I.connectors.forEach(c => {
    const S = stacks.get(c.id);
    if (!S) { const e = E.get(c.id); if (e) edges.push({ ...e, s: byId[e.from], t: byId[e.to] }); return; }
    const a = E.get(CM_STACK + c.id + CM_STACK + 'a'), b = E.get(CM_STACK + c.id + CM_STACK + 'b'), box = g.byId[S.st.id];
    if (!a || !b || !box) return;
    const p = a.pts[a.pts.length - 1], q = b.pts[0], across = a.ts === 'L' || a.ts === 'R';
    const mid = p[0] === q[0] || p[1] === q[1] ? [] : across ? [[box.x + box.w / 2, p[1]], [box.x + box.w / 2, q[1]]] : [[p[0], box.y + box.h / 2], [q[0], box.y + box.h / 2]];
    let pts = [...a.pts, ...mid, ...b.pts];
    if (S.s === S.t && a.fs === b.ts && cmCrosses(pts)) pts = cmSwapEnds(pts, a.fs); // a self connector's loop that crosses itself: its two ports swapped
    const turn = S.s !== c.from; // drawn from the connector's own from to its to
    edges.push({ ...a, id: c.id, _id: c.id, from: c.from, to: c.to, s: byId[c.from], t: byId[c.to], pts: turn ? pts.reverse() : pts, p1: turn ? b.p2 : a.p1, p2: turn ? a.p1 : b.p2,
      fs: turn ? b.ts : a.fs, ts: turn ? a.fs : b.ts, lbl: null, stack: S.ms.map(m => m.id) });
    // a row's arrow points the way its connector leaves the stack toward the message's receiver
    const way = (u, v) => { const dx = v[0] - u[0], dy = v[1] - u[1]; return Math.abs(dx) >= Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down'; };
    const out = pts => pts.find(r => r[0] !== pts[0][0] || r[1] !== pts[0][1]) || pts[0], fwd = way(q, out(b.pts)), bwd = way(p, out([...a.pts].reverse()));
    let top = box.y; // each row as tall as its lines (cmRowH)
    S.ms.forEach((m, k) => { const from = cmNameOf(I.N.get(m.from)), to = cmNameOf(I.N.get(m.to)), num = nums.get(m.id), sort = cmSortOf(m), rh = cmRowH(S.texts[k]);
      const row = { id: m.id, type: 'uml.Message', shape: 'message-row', kind: 'file', k: box.k, label: S.texts[k], num, sort, dir: m.from === S.s ? fwd : bwd,
        x: box.x, y: top, w: box.w, h: rh, col: box.col, row: box.row + k / S.ms.length,
        aria: `Message ${place.has(m.id) ? `${place.get(m.id)} of ${total}, ` : ''}${num}: ${from} to ${to}${cmMsgSay(m) ? ', ' + cmMsgSay(m) : ''}, ${sort}${sort === 'reply' && CM_HAS(cmPropsOf(m).replyTo) && nums.has(cmPropsOf(m).replyTo) ? ' to ' + nums.get(cmPropsOf(m).replyTo) : ''}` };
      top += rh; byId[row.id] = row; });
  });
  // reading order (S13): lifelines in the layout's order, left to right and top to bottom, then the message rows by number.
  // The nodes are drawn in it too, so a screen reader that reads the picture in document order reads it so. geo.order, the
  // key rings' order and so Tab's, has the connectors between the lifelines and the rows: a connector is selected by its ring
  order.sort((a, b) => byId[a].x - byId[b].x || byId[a].y - byId[b].y);
  order.push(...cmSortByNum(I.messages.filter(m => byId[m.id]), m => nums.get(m.id)).map(m => m.id));
  const heads = order.slice(0, I.ids.length), mid = n => ({ x: n.x + n.w / 2, y: n.y + n.h / 2 });
  // the slots (src/typed/edit.js): one after each lifeline, its index in nodeIds (N adds there), and one after each row,
  // named by `after` (L from a message adds after it; a row dropped on a row takes its place)
  const slots = [...heads.map(id => ({ index: CM_ARR(view.nodeIds).indexOf(id) + 1, after: id, parent: null, lifeline: true, ...mid(byId[id]) })),
    ...order.slice(I.ids.length).map(id => ({ after: id, parent: null, ...mid(byId[id]) }))];
  return { ...g, nodes: order.map(id => byId[id]), edges, byId, order: [...heads, ...edges.map(e => e.id), ...order.slice(I.ids.length)], slots,
    legend: cmLegendOf(new Set(I.messages.filter(m => byId[m.id]).map(cmSortOf))) };
}

/* ---- validators: message-link, and the rules both interaction types share (src/uml/interaction.js). Each problem:
   { level, rule, path, message, ids } ---- */
const CM_EXT_CMT = ['uml.Package', 'uml.Profile', 'sysml.Requirement'];
const CM_EXT_PKG = ['uml.Package', 'uml.Profile'];
const CM_RULES = {
  'message-link': 'a connector of the view joins a message\'s two lifelines; a self-message needs a self connector',
  'communication-kinds': 'a communication diagram has no owner boxes',
  ...INTERACTION_RULES,
};
function commProblems(model, view) {
  if (!CM_OBJ(view)) return [];
  const ctx = cmCtx(model, view), vi = ctx.viewIdx.has(view) ? ctx.viewIdx.get(view) : -1;
  const wVi = vi >= 0 ? vi : CM_ARR(model && model.views).findIndex(v => CM_OBJ(v) && v.id === view.id);
  const I = commIndex(model, view, ctx), w = interactionWalk(model, view, ctx.walkById, wVi), out = [];
  const at = vi >= 0 ? `views[${vi}]` : 'views[0]', vNodePath = new Map(), vEdgePath = new Map();
  CM_ARR(view.nodes).forEach((n, i) => { if (CM_OBJ(n) && typeof n.id === 'string' && !vNodePath.has(n.id)) vNodePath.set(n.id, `${at}.nodes[${i}]`); });
  CM_ARR(view.edges).forEach((e, i) => { if (CM_OBJ(e) && typeof e.id === 'string' && !vEdgePath.has(e.id)) vEdgePath.set(e.id, `${at}.edges[${i}]`); });
  I.ids.forEach(id => { const n = I.N.get(id); if (!n || n.parent == null) return;
    const p = I.N.get(n.parent), okExt = p && !I.shown.has(n.parent) && ((n.type === 'uml.Comment' && CM_EXT_CMT.includes(p.type)) || (n.type === 'uml.Package' && CM_EXT_PKG.includes(p.type)));
    if (!okExt) out.push({ level: 'error', rule: 'communication-kinds', path: (ctx.nodePath.get(id) || vNodePath.get(id) || at) + '.parent', ids: [id, n.parent],
      message: `communication-kinds: ${cmHeadText(n) || id} has parent ${jsonText(n.parent)}: a communication diagram has no owner boxes` }); });
  [...I.connectors, ...I.messages].forEach(e => { if (e.parent != null)
    out.push({ level: 'error', rule: 'communication-kinds', path: (ctx.edgePath.get(e.id) || vEdgePath.get(e.id) || at) + '.parent', ids: [e.id, e.parent],
      message: `communication-kinds: ${e.id} has parent ${jsonText(e.parent)}: a communication diagram has no owner boxes` }); });
  w.occ.forEach(o => { if (!o.message || I.carrierOf(o.from, o.to) && I.shown.has(o.from) && I.shown.has(o.to)) return;
    const gone = [o.from, o.to].filter(id => !I.shown.has(id)), nm = `${o.id}${CM_HAS(o.el.label) ? ` ("${o.el.label}")` : ''}`;
    out.push({ level: 'error', rule: 'message-link', path: o.path, ids: [o.id, o.from, o.to], message: `message-link: ${nm} runs from ${o.from} to ${o.to}, `
      + (gone.length ? `and ${gone.join(' and ')} ${gone.length > 1 ? 'are' : 'is'} not a lifeline of view ${view.id}` : `and no connector of view ${view.id} joins them`) }); });
  return [...out, ...interactionProblems(model, view, w)];
}

/* ---- describe(): the view in words, each lifeline with its links, then the messages by number ---- */
function commDescribe(model, viewId) {
  const v = CM_ARR(model && model.views).find(x => CM_OBJ(x) && x.id === viewId); if (!v) throw new Error(`umlimator: no view ${jsonText(viewId)}`);
  const I = commIndex(model, v), nums = messageNumbers(model, v), nm = id => cmNameOf(I.N.get(id) || { id });
  const drawn = cmSortByNum(I.messages.filter(m => I.carrierOf(m.from, m.to)), m => nums.get(m.id));
  const out = [`${labelOr(v.title, v.id)}: a communication diagram of ${cmPlural(I.ids.length, 'lifeline')}, ${cmPlural(I.connectors.length, 'connector')} and ${cmPlural(drawn.length, 'message')}.`];
  const linked = new Map();
  const addLink = (id, label) => { let s = linked.get(id); if (!s) linked.set(id, s = new Set()); s.add(label); };
  for (const c of I.connectors) {
    if (c.from === c.to) addLink(c.from, 'itself');
    else { addLink(c.from, nm(c.to)); addLink(c.to, nm(c.from)); }
  }
  I.ids.forEach(id => { const n = I.N.get(id), st = cmStereoOf(n), links = linked.has(id) ? [...linked.get(id)] : [];
    out.push(`Lifeline ${cmHeadText(n)}${st.length ? ` (${st.join(', ')})` : ''}${links.length ? '; linked to ' + links.join(', ') : '; linked to nothing'}.`); });
  drawn.forEach(m => { const s = cmSortOf(m), r = cmPropsOf(m).replyTo;
    out.push(`${nums.get(m.id)}: ${nm(m.from)} to ${nm(m.to)}${cmMsgSay(m) ? ', ' + cmMsgSay(m) : ''}, ${s}${s === 'reply' && nums.has(r) ? ' to ' + nums.get(r) : ''}.`); });
  return out.join('\n');
}

/* ---- editing (notes/stage-3.md §5.1, §6.4): each hook returns commands, null to leave the gesture to the default, or
   { error } for the hint line, and never a transaction that breaks a rule (S5) ---- */
// an id no element of the model has: the base, else the base and the first number free ('m10', 'api-payments-2')
function cmFreshId(model, base) {
  const used = new Set(); usedIds(model, used);
  const b = String(base).replace(/->+/g, '-') || 'el', next = k => (b === 'm' ? b + k : k === 1 ? b : `${b}-${k}`); // ids never hold "->" (M2)
  let k = 1; while (used.has(next(k))) k++;
  return next(k);
}
// where `at` puts a message in view.edges: { index }, { after: id }, or none or a lifeline's slot (the end); never among the
// connectors
function cmMessageIndex(view, at) {
  const list = CM_ARR(view.edges), idOf = x => (typeof x === 'string' ? x : CM_OBJ(x) ? x.id : null);
  let i = list.length;
  if (CM_OBJ(at) && at.lifeline) return i;
  if (CM_OBJ(at) && Number.isInteger(at.index)) i = at.index;
  else if (CM_OBJ(at) && at.after != null && list.some(x => idOf(x) === at.after)) i = list.findIndex(x => idOf(x) === at.after) + 1;
  return Math.max(0, Math.min(list.length, i));
}

// the commands, or { error } naming the first rule they would break that the view does not break already (S5); all: in every
// communication view, for commands that delete from the model
// a view's index with its own lifelines (remove gets the model as it is: registry.js), audit 24
const cmIx = (model, v) => commIndex(ownNodes(model, v).model, v);
function cmGuard(model, view, commands, all) {
  const key = p => p.view + ' ' + p.rule + ' ' + p.ids.join(' ');
  const errs = m => CM_ARR(m.views).filter(v => CM_OBJ(v) && (v.id === view.id || all && v.diagram === 'uml.communication'))
    // as validate() asks: with the view's own lifelines (audit 24)
    .flatMap(v => COMM_TYPE.validate(m, v).filter(p => p.level === 'error').map(p => ({ ...p, view: v.id })));
  let now; try { now = apply(model, commands); } catch (e) { return { error: String(e.message) }; }
  const was = new Set(errs(model).map(key)), bad = errs(now).find(p => !was.has(key(p)));
  return bad ? { error: bad.message } : commands;
}

/* connect(model, view, from, to, at, line): line, the picked entry of `lines`. A connector is added among the connectors;
   a message at `at`, with a connector in the same transaction when none joins its lifelines, and a reply answers the
   latest unanswered call from its receiver to its sender */
function commConnect(model, view, from, to, at, line) {
  if (!CM_OBJ(view)) return null;
  const I = commIndex(model, view), type = CM_OBJ(line) && line.type === 'uml.Message' ? 'uml.Message' : 'uml.Connector';
  if (!I.shown.has(from) || !I.shown.has(to)) return { error: 'Connect two lifelines of this view' };
  const cons = CM_ARR(view.edges).filter(x => { const e = typeof x === 'string' ? I.E.get(x) : x; return CM_OBJ(e) && e.type === 'uml.Connector'; }).length; // connectors first, then messages
  const link = id => ({ op: 'add', element: { id, type: 'uml.Connector', from, to }, view: view.id, index: cons });
  if (type === 'uml.Connector') return I.carrierOf(from, to) ? { error: `${from === to ? `${from} is linked to itself` : `${from} and ${to} are linked`} already` } : [link(cmFreshId(model, from === to ? `${from}-self` : `${from}-${to}`))];
  const props = { ...(CM_OBJ(line.props) ? copyOf(line.props) : {}) }, i = Math.max(cons, cmMessageIndex(view, at));
  if (props.sort === 'reply') { const c = replyCallFor(model, view, from, to, { index: i }); if (c) props.replyTo = c; }
  const id = cmFreshId(model, 'm'), out = [{ op: 'add', element: { id, type: 'uml.Message', from, to, ...(Object.keys(props).length ? { props } : {}) }, view: view.id, index: i }];
  if (!I.carrierOf(from, to)) out.push(link(cmFreshId(model, from === to ? `${from}-self` : `${from}-${to}`))); // added after, at the connectors' end: the message moves one down with it
  return cmGuard(model, view, out); // a message before its lifeline's create, or after its delete
}

/* moveTo(model, view, id, at): a message one place earlier or later in time ({ by: [dx, dy] }: Alt + Up/Down), or onto
   another row ({ id }, or a row's slot: the row it was dropped on, whose place it takes; or { index } in view.edges; a
   lifeline's slot, nothing); { error } when the new order breaks a rule. On a lifeline: null, and the gesture sets a pin as on a class view */
function commMoveTo(model, view, id, at) {
  if (!CM_OBJ(view)) return null;
  const I = commIndex(model, view), list = CM_ARR(view.edges), idOf = x => (typeof x === 'string' ? x : CM_OBJ(x) ? x.id : null);
  // the messages drawn (each on its connector's stack): a step lands on the next row, never on one the view does not draw (audit 42)
  const drawn = new Set([...I.on.values()].flat().map(m => m.id));
  const ms = list.map((x, i) => [idOf(x), i]).filter(([x]) => drawn.has(x)), k = ms.findIndex(([x]) => x === id);
  if (k < 0) return null;
  let to = k;
  if (CM_OBJ(at) && at.lifeline) return [];
  if (CM_OBJ(at) && at.after != null && at.id == null) at = { id: at.after }; // a row's slot
  if (CM_OBJ(at) && Array.isArray(at.by)) to = k + Math.sign(+at.by[1] || 0);
  else if (CM_OBJ(at) && at.id != null) to = ms.findIndex(([x]) => x === at.id);
  else if (CM_OBJ(at) && Number.isInteger(at.index)) { to = ms.filter(([, i]) => i < at.index).length; if (to > k) to--; }
  if (to < 0 || to >= ms.length || to === k) return [];
  return cmGuard(model, view, [{ op: 'move', id, view: view.id, index: ms[to][1] }]); // a reply before its call, a create or delete out of its place
}

/* add(model, view, entry, label, at): the palette's lifeline, at `at.index` in nodeIds (a lifeline's slot: after the selected
   lifeline), else last (no slot, or a row's, which has no index) */
/* rename (F2) on a message row: the field holds its drawn text (cmRowText), "<number>: «stereotypes» «create» label"; the
   number, the stereotypes (set in the panel) and the sort's keyword are not its label, so they come off and the rest is set
   as the label (audits 15, 19). Anything else: null */
function commRename(model, view, id, text) {
  const m = commIndex(model, view).messages.find(x => x.id === id); if (!m) return null;
  const num = String(messageNumbers(model, view).get(id) ?? '?'), kw = CM_KEYWORD[cmSortOf(m)];
  let t = String(text ?? '').trim();
  // the drawn number: "1: …", or, on a row with no text (drawn "1"), "1 …"; on a row with text, "1 more book" is the user's (audit 19)
  if (t === num || t.startsWith(num + ':') || (cmRowText(m, num) === num && t.startsWith(num + ' '))) t = t.slice(num.length).replace(/^:/, '').trim();
  const pre = cmMsgPre(m); if (pre && t.startsWith(pre)) t = t.slice(pre.length).trim();
  if (kw && (t === kw || t.startsWith(kw + ' '))) t = t.slice(kw.length).trim();
  return t === String(m.label ?? '') ? [] : [{ op: 'set', id, path: 'label', value: t || undefined }];
}
function commAdd(model, view, entry, label, at) {
  if (!CM_OBJ(view) || !CM_OBJ(entry) || entry.type !== 'uml.Lifeline') return null;
  const id = cmFreshId(model, trimDash(String(label ?? '').trim().toLowerCase().replace(/[^\p{L}\p{N}_$-]+/gu, '-')) || 'lifeline');
  return [{ op: 'add', element: { id, type: 'uml.Lifeline', label: String(label ?? '') }, view: view.id, ...(CM_OBJ(at) && Number.isInteger(at.index) ? { index: at.index } : {}) }];
}

/* remove(model, view, ids, fromModel): Delete hides from this view, Shift + Delete deletes from the model. A connector takes
   the messages it carries with it when no other connector joins their lifelines in that view, deleted from every communication
   view that has no other connector for them; a hidden call takes its replies in this view (a deleted one does by refs). A
   lifeline takes its connectors and messages (apply() does), said on the hint line ({ commands, say }). { error } when what is left breaks a rule */
function commRemove(model, view, ids, fromModel) {
  if (!CM_OBJ(view)) return null;
  const I = cmIx(model, view), idOf = x => (typeof x === 'string' ? x : CM_OBJ(x) ? x.id : null);
  const views = fromModel ? CM_ARR(model && model.views).filter(v => CM_OBJ(v) && v.diagram === 'uml.communication') : [view];
  // a line or lifeline in the view's own lists lives in this view only: hiding it is deleting it (audit 21), as the canvas's Delete does
  const own = new Map([...CM_ARR(view.nodes), ...CM_ARR(view.edges)].filter(x => CM_OBJ(x) && typeof x.id === 'string').map(x => [x.id, x]));
  const start = [...new Set(CM_ARR(ids).filter(id => I.shown.has(id) || I.E.has(id) || own.has(id)))];
  const allEdges = [], edgeById = new Map();
  const addE = e => { if (CM_OBJ(e) && typeof e.id === 'string') { allEdges.push(e); if (!edgeById.has(e.id)) edgeById.set(e.id, e); } };
  own.forEach(x => { if (x.from != null || x.to != null) addE(x); });
  CM_ARR(model && model.edges).forEach(addE);
  (fromModel ? CM_ARR(model && model.views) : [view]).forEach(v => { if (v !== view) CM_ARR(v && v.edges).forEach(addE); });
  const delCmd = new Set(start.filter(id => fromModel || own.has(id))), gone = new Set(delCmd);
  const expandGone = () => {
    for (let more = true; more;) {
      more = false;
      for (const e of allEdges) {
        if (gone.has(e.id)) continue;
        if (gone.has(e.from) || gone.has(e.to) || (e.type === 'uml.Message' && gone.has(cmPropsOf(e).replyTo))) {
          gone.add(e.id); more = true;
        }
      }
    }
  };
  const ixOf = (v, filterGone, extra) => (!filterGone ? cmIx(model, v) : cmIx(model, {
    ...v,
    nodeIds: CM_ARR(v.nodeIds).filter(id => !gone.has(id) && !(extra && extra.has(id))),
    ...(Array.isArray(v.nodes) ? { nodes: v.nodes.filter(n => !CM_OBJ(n) || (!gone.has(n.id) && !(extra && extra.has(n.id)))) } : {}),
    edges: CM_ARR(v.edges).filter(x => { const xid = idOf(x); return !gone.has(xid) && !(extra && extra.has(xid)); }),
  }));
  const carried = (w, m) => { const L = ixOf(w, true); return L.messages.some(x => x.id === m.id) && !!L.carrierOf(m.from, m.to); };
  const ownIn = (v, id) => CM_ARR(v.nodes).some(x => CM_OBJ(x) && x.id === id) || CM_ARR(v.edges).some(x => CM_OBJ(x) && x.id === id);
  const hides = [], hid = new Set();
  if (fromModel) {
    for (let more = true; more;) {
      more = false;
      expandGone();
      const addedDel = [];
      for (const cid of [...gone]) {
        const ce = edgeById.get(cid);
        if (!ce || ce.type !== 'uml.Connector') continue;
        for (const v of views) {
          const on = ixOf(v, false).on.get(cid); if (!on) continue;
          const left = ixOf(v, true);
          for (const m of on) {
            if (gone.has(m.id) || delCmd.has(m.id) || left.carrierOf(m.from, m.to)) continue;
            if (ownIn(v, m.id) || !views.some(w => w !== v && carried(w, m))) {
              delCmd.add(m.id); addedDel.push(m.id); more = true;
            }
          }
        }
      }
      for (const id of addedDel) gone.add(id);
    }
    for (const cid of gone) {
      const ce = edgeById.get(cid);
      if (!ce || ce.type !== 'uml.Connector') continue;
      for (const v of views) {
        const on = ixOf(v, false).on.get(cid); if (!on) continue;
        const left = ixOf(v, true);
        for (const m of on) {
          if (gone.has(m.id) || left.carrierOf(m.from, m.to)) continue;
          // Shift + Delete: a message another communication view lists and still carries on its own connector stays in the model,
          // taken out of this view only (audit 28)
          const k = v.id + '\u0000' + m.id;
          if (!hid.has(k)) { hid.add(k); hides.push({ op: 'hide', id: m.id, view: v.id }); }
        }
      }
    }
  } else {
    expandGone();
    const hideSet = new Set(start.filter(id => !own.has(id) && !gone.has(id)));
    const checkedCons = new Set();
    for (let more = true; more;) {
      more = false;
      const addedDel = [];
      const mark = m => {
        if (own.has(m.id)) { if (!delCmd.has(m.id)) { delCmd.add(m.id); addedDel.push(m.id); more = true; } }
        else if (!hideSet.has(m.id)) { hideSet.add(m.id); more = true; }
      };
      let left;
      for (const id of [...delCmd, ...hideSet]) {
        const ce = edgeById.get(id);
        if (!ce || ce.type !== 'uml.Connector' || checkedCons.has(id)) continue;
        checkedCons.add(id);
        left ||= ixOf(view, true, hideSet);
        for (const m of I.on.get(id) || []) {
          if (!gone.has(m.id) && !left.carrierOf(m.from, m.to)) mark(m);
        }
      }
      for (const id of [...hideSet]) {
        for (const m of I.messages) {
          if (cmPropsOf(m).replyTo === id && !gone.has(m.id)) mark(m);
        }
      }
      if (addedDel.length) {
        const g0 = gone.size;
        addedDel.forEach(d => gone.add(d));
        expandGone();
        if (gone.size !== g0) checkedCons.clear();
      }
    }
    for (const id of hideSet) if (!gone.has(id)) hides.push({ op: 'hide', id, view: view.id });
  }
  const out = [...hides, ...[...delCmd].map(id => ({ op: 'delete', id }))];
  return cmSaid(model, view, ids, fromModel, I, fromModel ? cmGuard(model, view, out, true) : out);
}
// the messages a connector or a lifeline took (its own, or by apply()'s cascade), said on the hint line: { commands, say }
function cmSaid(model, view, ids, fromModel, I, r) {
  const ownE = CM_ARR(view && view.edges).filter(CM_OBJ), ownMap = new Map(ownE.filter(e => typeof e.id === 'string').map(e => [e.id, e]));
  const edgeOf = id => ownMap.get(id) || I.E.get(id);
  const what = CM_ARR(ids).filter(id => I.shown.has(id) || (edgeOf(id) && edgeOf(id).type === 'uml.Connector'));
  if (!Array.isArray(r) || !what.length) return r;
  let next; try { next = apply(model, r); } catch { return r; }
  // Shift + Delete: what the core's cascade took from every view, a sequence view's own messages and a timing view's changes and
  // their constraints too, counted as the sequence and timing hints count them (interaction.js, audit 34)
  const G = fromModel ? interactionGone(model, next) : null, also = G ? interactionCounts({ change: G.change.length, constraint: G.constraint.length }) : '';
  const left = new Set(fromModel ? [] : cmIx(next, CM_ARR(next.views).find(v => CM_OBJ(v) && v.id === view.id)).messages.map(m => m.id));
  const took = (fromModel ? G.message : I.messages.filter(m => !left.has(m.id))).filter(m => !CM_ARR(ids).includes(m.id));
  // the connectors a lifeline took with it (apply()'s cascade, or its hide), the selected ones named already (audit 35)
  const leftC = new Set(fromModel ? [] : cmIx(next, CM_ARR(next.views).find(v => CM_OBJ(v) && v.id === view.id)).connectors.map(c => c.id));
  const tookC = (fromModel ? G.connector : I.connectors.filter(c => !leftC.has(c.id))).filter(c => !CM_ARR(ids).includes(c.id));
  if (!took.length && !tookC.length && !also) return r;
  const q = x => JSON.stringify(cmNameOf(x)), nm = id => cmNameOf(I.N.get(id) || { id });
  // a connector named by its ends, as who() names one; one another view held as its own, counted
  const cname = c => jsonText(nm(c.from) + '–' + nm(c.to));
  const who = xs => xs.map(id => (I.shown.has(id) ? 'lifeline ' + q(I.N.get(id)) : `connector ${cname(edgeOf(id))}`)).join(', ');
  // said as done: what the view holds as its own is deleted by Delete too, not hidden (audit 25, as timing's audit 24); a message by what became of it
  const nv = CM_ARR(next.views).find(v => CM_OBJ(v) && v.id === view.id) || {}, still = new Set([...CM_ARR(next.edges), ...CM_ARR(nv.edges)].filter(CM_OBJ).map(e => e.id));
  const deleted = id => r.some(c => CM_OBJ(c) && c.op === 'delete' && c.id === id);
  // a message or connector of the model or of this view is named; the ones other views held as their own are counted (audit 34, audit 88)
  const here = new Set([...I.messages, ...I.connectors, ...CM_ARR(model.edges), ...ownE].filter(CM_OBJ).map(m => m.id)), named = ms => ms.filter(m => here.has(m.id)), far = ms => ms.length - named(ms).length;
  const part = (verb, xs, ms, cs) => { const its = xs.length === 1 ? 'its' : 'their';
    const m = !ms.length ? '' : `${cmPlural(ms.length, 'message')}${named(ms).length ? ': ' + named(ms).map(q).join(', ') : ''}${named(ms).length && far(ms) ? `, and ${far(ms)} in other views` : ''}`;
    const c = !cs.length ? '' : `${cmPlural(cs.length, 'connector')}${named(cs).length ? ' (' + named(cs).map(cname).join(', ') + (far(cs) ? `, and ${far(cs)} in other views` : '') + ')' : ''}`;
    if (!xs.length) return m || c ? [`${verb} ${[c, m].filter(Boolean).join(' and ')}`] : [];
    return [`${verb} ${who(xs)}${c ? `, ${its} ${c}` : ''}${m ? ` and ${its} ${m}` : ''}`]; };
  const gone = took.filter(m => !still.has(m.id)), kept = took.filter(m => still.has(m.id)), goneC = tookC.filter(c => !still.has(c.id)), keptC = tookC.filter(c => still.has(c.id));
  const said = [...part('Deleted', what.filter(deleted), gone, goneC), ...part('hid', what.filter(id => !deleted(id)), kept, keptC)].join('; ') + (also ? `, and ${also}` : '');
  return { commands: r, say: said.charAt(0).toUpperCase() + said.slice(1) };
}

/* owner(model, view, id, parent): communication diagrams have no container owners; allow null to clear malformed parents */
function commOwner(model, view, id, parent) {
  const V = CM_OBJ(view) ? view : CM_ARR(model && model.views).find(v => CM_OBJ(v) && v.id === view);
  const find = (xs, ys) => [...CM_ARR(xs), ...CM_ARR(ys)].find(x => CM_OBJ(x) && x.id === id);
  const node = find(V && V.nodes, model && model.nodes), edge = !node ? find(V && V.edges, model && model.edges) : null;
  const x = node || edge;
  if (!x) return null;
  if ((x.parent ?? null) === (parent ?? null)) return [];
  if (parent == null) return null;
  return { error: `communication-kinds: ${node ? cmHeadText(node) || node.id : edge.id} has no owner in a communication diagram` };
}

/* ---- the type ---- */
const CM_SORT = { key: 'sort', label: 'Sort', kind: 'enum', options: CM_SORTS };
const COMM_TYPE = registerDiagramType('uml.communication', {
  untyped: 'Lifeline', word: () => 'Lifeline', // every element it shows is a lifeline, as named, whatever its type (audit 30)
  title: 'communication diagram',
  behaviour: true, // behaviour with no main flow, as the state machine's (validate(), audit 68)
  // the kinds of line it draws: any other a view lists is not drawn, which validate() says (src/core/model.js, audit 28)
  drawsOnly: ['uml.Connector', 'uml.Message'],
  listedEdges: true, // draws only view.edges when given, none when omitted
  elements: [{ type: 'uml.Lifeline', label: 'Lifeline' }],
  lines: [{ type: 'uml.Connector', label: 'Connector' }, ...[['call', 'Call'], ['async', 'Async'], ['reply', 'Reply'], ['create', 'Create'], ['delete', 'Delete']]
    .map(([sort, label]) => ({ type: 'uml.Message', label, props: { sort } }))],
  props: {
    'uml.Lifeline': [{ key: 'represents', label: 'Represents', kind: 'text' }, { key: 'stereotypes', label: 'Stereotypes', kind: 'list' }],
    'uml.Message': [CM_SORT, { key: 'replyTo', label: 'Reply to', kind: 'text', drawn: false }, { key: 'stereotypes', label: 'Stereotypes', kind: 'list' }],
    'uml.Connector': [],
  },
  // a connector is drawn with no text (its messages are): no Name field (audit 21)
  unnamed: ['uml.Connector'],
  refs: { 'uml.Message': { 'props.replyTo': 'cascade' } }, // a reply goes with its call
  layout: Object.assign(commGeo, { rank: false }), // commGeo ranks its own lifelines: the host passes only the pins
  // the host ranks a typed view's lifelines before commGeo runs (context.js autoPos), and commGeo ranks its own, with the
  // stacks. Connectors turned round make the messages along them close cycles, which that ranking passes over: a third of
  // its time on the stress fixture; layout.rank false (above) now skips that ranking
  rankFlip: e => e.type === 'uml.Connector',
  member: { holds: () => false }, // nothing here draws members: the panel offers no Members rows (audit 18)
  validate: commProblems,
  rules: CM_RULES,
  describe: commDescribe,
  // the PDF's Lines row of a message: «stereotypes», then its label, as the picture writes it after its number (audit 20)
  text: (model, view, id) => { const e = cmEdgeIdx(model, view).get(id); return e && e.type === 'uml.Message' ? cmMsgSay(e) || null : null; },
  edits: { connect: commConnect, moveTo: commMoveTo, add: commAdd, remove: commRemove, rename: commRename, owner: commOwner },
});

export { COMM_TYPE, commGeo, commProblems, commDescribe, commConnect, commMoveTo, commAdd, commRemove, commRename, cmRank };
