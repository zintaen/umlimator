import { everyOwn, ownGuard, registerDiagramType } from '../core/registry.js';
import { brLines, wrapLines } from '../core/text.js';
import { SHAPE } from '../draw/shapes.js';
import { labelW, pinCells, rowsFor, untangle } from '../layout/layered.js';
import { goneLines, layoutTyped } from '../typed/layout.js';
import { commentConnect, drawnLines, legendItem, lineRename } from '../uml/class.js'; // and SHAPE.note, a comment's look
import { PROFILE_OWNED, holdsLine, ownerChoices, ownersOn, placeTabs } from '../uml/owners.js';
import { SYS_FRAME, SYS_FRAME_EMPTY, SYS_FRAME_RENAME, SYS_HEAD, SYS_TABLE } from './sysml.js';
import { isGone, usedIds, jsonText, labelOr, elName, propTextProblems } from '../core/model.js';

/* ---------- the requirement diagram, sysml.requirement (work package M3.2, notes/milestone-3.md §6, §13) ----------
   Requirements, test cases, blocks, packages and comments in a SysML frame (§5): a requirement is the classifier with
   «requirement» over its name and one compartment, `requirement`, of its id, its text wrapped at 224 px, its risk and verify
   method; a requirement owned by a shown requirement is joined to it by a derived line with a crosshair at the owner, never
   stored (§6.2); one owned by a package is drawn in the package's box. The six relationships are dashed lines with an open
   arrow at the supplier and their keyword (§6.3). The type ranks itself (layout.rank false): a relationship's supplier and a
   containment's owner first, each box a block of its own in the box holding it. Laid out by layoutTyped, repair and reroute
   off. Top-level names carry RQ_ (one scope in lib/umlimator-all.js). Ships in lib/umlimator-all.js only. */

const RQ_OBJ = x => x !== null && typeof x === 'object' && !Array.isArray(x), RQ_ARR = x => (Array.isArray(x) ? x : []);
const RQ_HAS = x => x != null && String(x).trim() !== '';
const RQ_PROPS = x => (RQ_OBJ(x && x.props) ? x.props : {});
const RQ = 'sysml.Requirement', RQ_TC = 'sysml.TestCase', RQ_PKG = 'uml.Package', RQ_LINK = 'uml.CommentLink';
// the six relationships (§6.3), each with its word, how a supplier and a client name each other, and the legend's words
const RQ_REL = {
  'sysml.DeriveReqt': ['Derive', 'derives', 'derived from', 'derived from the requirement it points to'],
  'sysml.Satisfy': ['Satisfy', 'satisfied by', 'satisfies', 'meets the requirement it points to'],
  'sysml.Verify': ['Verify', 'verified by', 'verifies', 'checks the requirement it points to'],
  'sysml.Refine': ['Refine', 'refined by', 'refines', 'makes the one it points to more precise'],
  'sysml.Trace': ['Trace', 'traced from', 'traced to', 'is related to the one it points to'],
  'sysml.Copy': ['Copy', 'copied by', 'copies', 'a read-only copy of the requirement it points to'] };
const RQ_LINES = [...Object.keys(RQ_REL), RQ_LINK];
const RQ_WORD = { __proto__: null, [RQ]: 'Requirement', [RQ_TC]: 'Test case', 'sysml.Block': 'Block', [RQ_PKG]: 'Package', 'uml.Comment': 'Comment' };
const RQ_RISK = ['low', 'medium', 'high'], RQ_METHOD = ['analysis', 'inspection', 'test', 'demonstration'];
const rqName = elName;
const rqStereo = x => RQ_ARR(RQ_PROPS(x).stereotypes).filter(RQ_HAS).map(String);
const rqPlural = (k, w) => `${k} ${k === 1 ? w : w + 's'}`;
// a containment line's geometry id, <owner>-><child>: no element id holds '->' (model.md rule 5)
const rqCid = (owner, child) => `${owner}->${child}`;

/* ---- the model read ---- */
// view: a requirement view whose own lines (view.edges objects of its kinds, which rqLines draws) are read as the model's are,
// at their own paths; one a model element's id (or an earlier own line's) takes is that one. That view's alone: validate()
// asks once a view, describe() and the rows of one (audit 23, as ucProblems since audit 20)
function rqIndex(model, view) {
  const at = new Map(), path = new Map(), lines = [], put = (x, p) => { if (RQ_OBJ(x) && typeof x.id === 'string' && !at.has(x.id)) { at.set(x.id, x); path.set(x.id, p); return true; } return false; };
  RQ_ARR(model && model.nodes).forEach((n, i) => put(n, `nodes[${i}]`));
  RQ_ARR(model && model.edges).forEach((e, i) => { if (put(e, `edges[${i}]`)) lines.push(e); });
  const vi = RQ_OBJ(view) && view.diagram === 'sysml.requirement' ? RQ_ARR(model && model.views).indexOf(view) : -1;
  if (vi >= 0) RQ_ARR(view.edges).forEach((e, j) => { if (RQ_OBJ(e) && RQ_LINES.includes(e.type) && put(e, `views[${vi}].edges[${j}]`)) lines.push(e); });
  const ty = id => (at.get(id) || {}).type, is = (id, t) => at.has(id) && ty(id) === t;
  const q = id => (at.has(id) ? `${(RQ_WORD[ty(id)] || 'element').toLowerCase()} ${jsonText(rqName(at.get(id)))}` : JSON.stringify(String(id)));
  const rels = lines.filter(e => Object.hasOwn(RQ_REL, e.type) && at.has(e.from) && at.has(e.to));
  return { at, path, ty, is, q, rels, lines };
}
// what an element's relations say of it (§13): its containment, then each relationship, as its rows and describe() read them
function rqSayMaps(I) {
  if (I._say) return I._say;
  const kids = new Map(), rels = new Map();
  I.at.forEach(y => {
    if (y.type === RQ && y.from == null && y.parent != null) {
      let a = kids.get(y.parent); if (!a) kids.set(y.parent, a = []); a.push(y);
    }
  });
  I.rels.forEach(e => {
    let a = rels.get(e.to); if (!a) rels.set(e.to, a = []); a.push(e);
    if (e.from !== e.to) { let b = rels.get(e.from); if (!b) rels.set(e.from, b = []); b.push(e); }
  });
  return (I._say = { kids, rels });
}
function rqSays(I, id) {
  const x = I.at.get(id), out = [], nm = k => rqName(I.at.get(k)), { kids, rels } = rqSayMaps(I);
  if (x.type === RQ && I.is(x.parent, RQ)) out.push(`contained in ${nm(x.parent)}`);
  if (x.type === RQ) (kids.get(id) || []).forEach(y => out.push(`contains ${nm(y.id)}`));
  // a relationship's own text, as drawn after its keyword, in brackets: "derived from B (because of law X)" (audit 28)
  (rels.get(id) || []).forEach(e => {
    const [, sup, cli] = RQ_REL[e.type], own = rqOwnText(e), t = own ? ` (${own})` : '';
    if (e.to === id) out.push(`${sup} ${nm(e.from)}${t}`);
    if (e.from === id) out.push(`${cli} ${nm(e.to)}${t}`);
  });
  return out;
}

/* ---- the classifier's drawing input (§6.1): the requirement compartment's rows, its text wrapped at 224 px ---- */
const RQ_WRAP = 224, RQ_PX = 11; // the classifier's row font
// a break the author put in the text breaks the line there, as flowWrap's (audit 27)
function rqWrap(t) {
  const out = [];
  // a line breaks between words, between two ideographs (Chinese, Japanese), and inside a word wider than 224 px (audit 58: cut there)
  brLines(t).forEach(par => wrapLines(par, RQ_PX, RQ_WRAP).forEach(l => out.push(l[0])));
  return out;
}
const rqRows = x => { const p = RQ_PROPS(x);
  return [...(RQ_HAS(p.reqId) ? [`id = "${p.reqId}"`] : []), ...(RQ_HAS(p.text) ? rqWrap(`text = "${p.text}"`) : []), ...(RQ_HAS(p.risk) ? [`risk = ${p.risk}`] : []), ...(RQ_HAS(p.verifyMethod) ? [`verifyMethod = ${p.verifyMethod}`] : [])]
    .map(label => ({ type: 'sysml.row', label })); };
// an element's accessible name (§13): "Requirement Pedal assistance, EB-1.1: The motor shall assist the rider only while the rider is pedalling"
function rqAria(x) {
  if (x.type === 'uml.Comment') { const st = rqStereo(x); return `Comment${st.length ? ` (${st.join(', ')})` : ''}: ${rqName(x)}`; }
  const p = RQ_PROPS(x), st = rqStereo(x);
  return `${RQ_WORD[x.type] || String(x.type || 'Element').split('.').pop()} ${rqName(x)}${st.length ? ` (${st.join(', ')})` : ''}${x.type === RQ ? `${RQ_HAS(p.reqId) ? ', ' + p.reqId : ''}${RQ_HAS(p.text) ? ': ' + p.text : ''}` : ''}`;
}
const rqKind = (I, id) => `${(RQ_WORD[I.ty(id)] || 'element').toLowerCase()} ${rqName(I.at.get(id) || { id })}`;
const rqOwnText = e => [...rqStereo(e).map(t => `«${t}»`), e.label].filter(RQ_HAS).join(' ');
const rqLabel = e => [Object.hasOwn(RQ_REL, e.type) ? `«${SYS_TABLE[e.type].st}»` : '', ...rqStereo(e).map(t => `«${t}»`), e.label].filter(RQ_HAS).join(' ');
// the view's relationships and comment links whose ends it shows (not the frame's package); a view's own edges list is filtered by type too
const rqLines = (model, view, pic, shown) => drawnLines(model, view, RQ_LINES).lines.filter(({ e, from, to }) => RQ_LINES.includes(e.type) && shown.has(from) && shown.has(to) && !holdsLine(pic, from, to));
// a line's name, then what is drawn on it after its keyword (its «stereotypes» and label), as every typed view names a line (audit 28)
const rqLineName = (I, e) => `${(RQ_REL[e.type] || ['Comment link'])[0]} from ${rqKind(I, e.from)} to ${rqKind(I, e.to)}${rqOwnText(e) ? ': ' + rqOwnText(e) : ''}`;

/* ---- the frame and its boxes (§5.1): every node in the frame; a package that holds something shown a box in it; a package
   subject is the frame, not a box or a card of its own ---- */
function rqBoxes(model, view) {
  const pic = ownersOn(model, view, { qualify: false }), h = SYS_HEAD(model, view), sid = h.el ? h.el.id : null;
  const ids = pic.ids.filter(id => !pic.open.has(id) && id !== sid), frame = SYS_FRAME(model, view, ids.filter(id => pic.owner(id) == null || pic.owner(id) === sid));
  const boxes = pic.boxes.filter(b => b.id !== sid).map(b => ({ ...b, parent: b.parent == null || b.parent === sid ? frame.id : b.parent }));
  return { pic, frame, boxes, ids, sid };
}

/* ---- the ranking (§6.1): in each box (the frame first), its cards and the boxes it holds, each box a block as many columns
   and rows as it needs, are ranked by the links between them (a box by what it holds), then ordered and given rows as the
   layered layout's own (untangle, rowsFor); what no link reaches goes in rows under the rest. links: [first, then] ---- */
function rqRank(frame, boxes, links) {
  const kids = new Map(), cards = new Map([[frame.id, frame.nodeIds], ...boxes.map(b => [b.id, b.nodeIds])]), home = new Map();
  boxes.forEach(b => { let a = kids.get(b.parent); if (!a) kids.set(b.parent, a = []); a.push(b.id); });
  cards.forEach((ids, g) => ids.forEach(id => home.set(id, g)));
  // each box placed after the boxes it holds, and flattened, with no recursion: packages from an import can nest deep
  const done = new Map(), order = [frame.id], boxSeen = new Set([frame.id]);
  for (let i = 0; i < order.length; i++) for (const b of kids.get(order[i]) || []) if (!boxSeen.has(b)) { boxSeen.add(b); order.push(b); }
  // group each link [a, b] once by its lowest common ancestor box g in O(B + C + L log D)
  const buckets = new Map();
  if (links.length) {
    const nodes = [], idx = new Map(), parList = [], depList = [];
    const addNode = (id, pIdx, d) => { const k = nodes.length; nodes.push(id); idx.set(id, k); parList.push(pIdx); depList.push(d); };
    addNode(frame.id, 0, 0);
    for (const g of order) { const gi = idx.get(g), d = depList[gi] + 1; for (const b of kids.get(g) || []) if (!idx.has(b)) addNode(b, gi, d); }
    for (const g of order) { const gi = idx.get(g), d = depList[gi] + 1; for (const id of cards.get(g) || []) if (home.get(id) === g && !idx.has(id)) addNode(id, gi, d); }
    const M = nodes.length, par = new Int32Array(M), dep = new Int32Array(M);
    let maxD = 0;
    for (let i = 0; i < M; i++) { par[i] = parList[i]; if ((dep[i] = depList[i]) > maxD) maxD = dep[i]; }
    const push = (g, u, v) => { let a = buckets.get(g); if (!a) buckets.set(g, a = []); a.push([nodes[u], nodes[v]]); };
    if (maxD <= 32 || links.length <= 4) {
      for (const [a, b] of links) {
        if (a === b) continue;
        let ui = idx.get(a), vi = idx.get(b);
        if (ui === undefined || vi === undefined) continue;
        let du = dep[ui], dv = dep[vi];
        while (du > dv) { ui = par[ui]; du--; }
        while (dv > du) { vi = par[vi]; dv--; }
        if (ui === vi) continue;
        while (par[ui] !== par[vi]) { ui = par[ui]; vi = par[vi]; }
        push(nodes[par[ui]], ui, vi);
      }
    } else {
      let LOG = 1;
      while ((1 << LOG) <= maxD) LOG++;
      const jump = [par];
      for (let k = 1; k < LOG; k++) {
        const prev = jump[k - 1], cur = new Int32Array(M);
        for (let i = 0; i < M; i++) cur[i] = prev[prev[i]];
        jump.push(cur);
      }
      const lift = (u, steps) => { for (let k = 0; steps > 0; k++, steps >>= 1) if (steps & 1) u = jump[k][u]; return u; };
      for (const [a, b] of links) {
        if (a === b) continue;
        let ui = idx.get(a), vi = idx.get(b);
        if (ui === undefined || vi === undefined) continue;
        const du = dep[ui], dv = dep[vi];
        if (du > dv) ui = lift(ui, du - dv);
        else if (dv > du) vi = lift(vi, dv - du);
        if (ui === vi) continue;
        for (let k = LOG - 1; k >= 0; k--) {
          const ju = jump[k][ui], jv = jump[k][vi];
          if (ju !== jv) { ui = ju; vi = jv; }
        }
        push(nodes[par[ui]], ui, vi);
      }
    }
  }
  const place = g => {
    const subs = new Map((kids.get(g) || []).map(b => [b, done.get(b)])), items = [...(cards.get(g) || []), ...subs.keys()], sz = id => subs.get(id) || { w: 1, h: 1, at: null };
    const ls = buckets.get(g) || [];
    const outs = new Map(items.map(id => [id, []])), st = new Map(), back = new Set(), rank = new Map(items.map(id => [id, 0]));
    ls.forEach((l, k) => outs.get(l[0]).push(k));
    const dfs = s => { const path = [[s, 0]]; st.set(s, 1); // depth first with its own stack, so a long chain of links does not overflow
      while (path.length) { const top = path.at(-1), ks = outs.get(top[0]); if (top[1] === ks.length) { st.set(top[0], 2); path.pop(); continue; }
        const k = ks[top[1]++], v = ls[k][1]; if (st.get(v) === 1) back.add(k); else if (!st.has(v)) { st.set(v, 1); path.push([v, 0]); } } };
    items.forEach(id => { if (!st.has(id)) dfs(id); });
    const fwd = ls.filter((l, k) => !back.has(k));
    const indeg = new Map(items.map(id => [id, 0])), adj = new Map(items.map(id => [id, []]));
    fwd.forEach(([a, b]) => { adj.get(a).push(b); indeg.set(b, indeg.get(b) + 1); });
    const q = items.filter(id => indeg.get(id) === 0);
    for (let i = 0; i < q.length; i++) {
      const a = q[i], ra = rank.get(a) + 1;
      adj.get(a).forEach(b => { if (rank.get(b) < ra) rank.set(b, ra); const d = indeg.get(b) - 1; indeg.set(b, d); if (d === 0) q.push(b); });
    }
    const lined = new Set(ls.flat()), cols = []; items.filter(id => lined.has(id)).forEach(id => (cols[rank.get(id)] ||= []).push(id));
    const mains = cols.filter(Boolean), h = id => sz(id).h; untangle(mains, fwd, h); const row = rowsFor(mains, fwd, h), at = new Map();
    let x = 0; mains.forEach(c => { c.forEach(id => at.set(id, [x, row[id]])); x += Math.max(...c.map(id => sz(id).w)); });
    let under = Math.max(0, ...[...at].map(([id, [, r]]) => r + h(id))), cx = 0, band = 0; const W = Math.max(2, x);
    items.filter(id => !lined.has(id)).forEach(id => { const { w, h: hh } = sz(id); if (cx && cx + w > W) { under += band; cx = 0; band = 0; } at.set(id, [cx, under]); cx += w; band = Math.max(band, hh); });
    return { w: Math.max(1, ...[...at].map(([id, [c]]) => c + sz(id).w)), h: Math.max(1, ...[...at].map(([id, [, r]]) => r + h(id))), at, subs };
  };
  order.reverse().forEach(g => done.set(g, place(g)));
  const pos = Object.create(null), q = [[done.get(frame.id), 0, 0]];
  while (q.length) { const [P, c0, r0] = q.pop(); if (typeof P === 'string') pos[P] = [c0, r0]; else [...P.at].reverse().forEach(([id, [c, r]]) => q.push([P.subs.get(id) || id, c0 + c, r0 + r])); }
  return pos;
}

/* ---- the view laid out ---- */
const RQ_LOOK = { open: { from: 'none', to: 'open', dashed: true }, link: { from: 'none', to: 'none', dashed: true }, contain: { from: 'none', to: 'crosshair' } };
function rqGeo({ model, view, pos: pins, memo }) {
  const I = rqIndex(model), { pic, frame, boxes, ids, sid } = rqBoxes(model, view), shown = new Set(ids), present = RQ_OBJ(view.present) ? view.present : {};
  // the lines: the view's relationships and comment links (rqLines), then each containment
  const lines = rqLines(model, view, pic, shown);
  const owned = ids.filter(id => I.is(id, RQ) && I.is(I.at.get(id).parent, RQ) && shown.has(I.at.get(id).parent));
  const rqOwn = (o, k) => { try { return RQ_OBJ(o) && Object.hasOwn(o, k) ? o[k] : undefined; } catch { return undefined; } };
  const nodes = ids.map(id => { const x = I.at.get(id), pv = rqOwn(present, id), pr = RQ_OBJ(pv) ? pv : {}, st = rqStereo(x);
    const kw = { __proto__: null, [RQ]: 'requirement', [RQ_TC]: 'testCase', 'sysml.Block': 'block' }[x.type];
    const shape = x.type === 'uml.Comment' ? { shape: 'note', label: [...st.map(t => `«${t}»`), rqName(x)].join(' ') } : x.type === RQ_PKG ? { shape: 'package', stereotypes: st }
      : { shape: 'classifier', stereotypes: [...(kw ? [kw] : []), ...st], compartments: x.type === RQ ? [{ name: 'requirement', members: rqRows(x) }] : [], collapsed: RQ_ARR(pr.collapsed), ...(Number.isFinite(pr.rows) ? { rows: pr.rows } : {}), ariaOwn: rqAria(x) };
    const d = { id, label: rqName(x), type: x.type || 'sysml.Block', kind: 'file', aria: rqAria(x), ...shape };
    return { ...d, ...SHAPE[d.shape].size(d) }; });
  const edges = [...lines.map(({ e, from, to }) => ({ id: e.id, _id: e.id, type: e.type, from, to, label: rqLabel(e) || undefined, end: RQ_LOOK[e.type === RQ_LINK ? 'link' : 'open'], aria: rqLineName(I, e), ...(RQ_OBJ(e.style) || typeof e.style === 'string' ? { style: e.style } : {}) })),
    ...owned.map(id => { const o = I.at.get(id).parent; return { id: rqCid(o, id), _id: rqCid(o, id), type: 'containment', from: id, to: o, end: RQ_LOOK.contain, aria: `Containment of ${rqKind(I, id)} in ${rqKind(I, o)}` }; })];
  // a containment the model before a diff drew and this one does not (audit 47: a requirement moved to another owner): drawn
  // back, as diff() says in view.diffMarks, removed, from the child to its old owner, when the view still draws both
  edges.push(...goneLines(view, shown, new Set(edges.map(e => e.id))).map(x => ({ id: x.id, _id: x.id, type: 'containment', from: x.from, to: x.to, end: RQ_LOOK.contain,
    aria: `Containment of ${rqKind(I, x.from)} in ${rqKind(I, x.to)}` })));
  // ranked: a relationship's supplier, a containment's owner and what a comment is about first; a pin wins, and a card on its cell goes down a row
  const at = rqRank(frame, boxes, [...lines.map(({ e, from, to }) => [to, from]), ...owned.map(id => [I.at.get(id).parent, id])]);
  const pinOf = id => (RQ_OBJ(pins) && Object.hasOwn(pins, id) && Array.isArray(pins[id]) && pins[id].length === 2 && pins[id].every(Number.isFinite) ? pins[id] : null);
  // the pins settled among the boxes as the component view's are (pinCells, src/layout/layered.js): one that would sit in a box it
  // is not in, or grow its own box over a card it does not hold, goes to the nearest clean slot (audit 59: the gallery's Payment
  // gateway Alt + Down twice, the Payments package over the Checkout walk-through); buildGeo's pinsClear (src/map/context.js) checks the picture
  const up = x => { const a = []; for (let k = 0, y = pic.owner(x); y != null && y !== sid && k <= ids.length + boxes.length; k++, y = pic.owner(y)) if (pic.open.has(y)) a.push(y); return a; };
  pinCells(at, ids.filter(id => pinOf(id) && Object.hasOwn(at, id)).map(id => [id, pinOf(id)]), up, ids);
  nodes.forEach(n => { [n.col, n.row] = at[n.id]; });
  const down = view.direction == null || view.direction === 'down', wide = down ? 0 : Math.max(0, ...edges.filter(e => e.label).map(labelW)); // down by default (§6.1); a direction neither right nor down is drawn right, as the core warns (audit 12); laid out right, the class type's room for labels
  const g = placeTabs(layoutTyped({ nodes, edges, containers: [frame, ...boxes], direction: down ? 'down' : 'right', gap: 96 + (wide ? Math.ceil(wide) + 40 : 0), rgap: 56, repair: false, reroute: false, shutBoxes: 2 }, memo));
  // a new object: what layoutTyped returned is not edited (§2.4; a closed package's tab is placed once, as the class type's).
  // The reading order: the cards by their places, top to bottom, then left to right, then the lines. Slots at each card and box, so the palette's add hears what is selected
  const order = [...g.nodes].sort((a, b) => (down ? a.col - b.col || a.row - b.row : a.row - b.row || a.col - b.col)).map(n => n.id);
  return { ...g, legend: rqLegend(g.edges), order: [...order, ...g.edges.map(e => e.id)], slots: [...g.nodes, ...RQ_ARR(g.families)].map(n => ({ after: n.id, parent: null, x: n.x + n.w / 2, y: n.y + n.h / 2 })) };
}
// the legend: each relationship drawn, then containment and the comment link
const rqLegend = edges => [...Object.keys(RQ_REL).filter(t => edges.some(e => e.type === t)).map(t => legendItem('open', true, `${RQ_REL[t][0]} «${SYS_TABLE[t].st}»`, RQ_REL[t][3])),
  ...(edges.some(e => e.type === 'containment') ? [legendItem('crosshair', false, 'Containment', 'the requirement at the crosshair holds the other')] : []),
  ...(edges.some(e => e.type === RQ_LINK) ? [legendItem('none', true, 'Comment link', 'what a comment is about')] : [])];

/* ---- validators (§6.3): SysML's constraints errors, what is usual a warning. Each problem: { level, rule, path, message, ids } ---- */
const RQ_RULES = {
  'requirement-owner': 'a requirement\'s owner is a requirement or a package',
  'requirement-nested': 'what a requirement owns is a requirement',
  'requirement-members': 'a requirement has no members: no attributes, operations or ports',
  'requirement-general': 'no generalization touches a requirement',
  'requirement-association': 'no association has a requirement at an end',
  'requirement-typing': 'no property, port or parameter is typed by a requirement',
  'requirement-id': 'no two requirements share an id',
  'requirement-text': 'a requirement has a text',
  'derive-ends': 'a deriveReqt runs from a requirement to a requirement',
  'derive-cycle': 'no requirement is derived from itself through a chain',
  'copy-ends': 'a copy runs from a requirement to a requirement',
  'copy-text': 'a copy\'s client has its supplier\'s text',
  'satisfy-ends': 'a satisfy runs to a requirement',
  'verify-ends': 'a verify runs to a requirement',
  'satisfy-from': 'a satisfy runs from an element that is not a requirement',
  'verify-from': 'a verify runs from a test case',
  'refine-ends': 'one end of a refine is a requirement',
  'trace-ends': 'one end of a trace is a requirement',
  'risk-value': 'a requirement\'s risk is low, medium or high',
  'verify-method': 'a requirement\'s verify method is analysis, inspection, test or demonstration',
};
// a relationship's ends broken (§6.3's errors): the rule, or null. The connect gesture refuses what this refuses
const rqEnds = (I, t, from, to) => (t === 'sysml.DeriveReqt' && !(I.is(from, RQ) && I.is(to, RQ)) ? 'derive-ends' : t === 'sysml.Copy' && !(I.is(from, RQ) && I.is(to, RQ)) ? 'copy-ends'
  : t === 'sysml.Satisfy' && !I.is(to, RQ) ? 'satisfy-ends' : t === 'sysml.Verify' && !I.is(to, RQ) ? 'verify-ends' : null);
function rqProblems(model, view) {
  const I = rqIndex(model, view), out = [], say = (level, rule, path, ids, msg) => out.push({ level, rule, path, ids: [...new Set(ids.filter(x => x != null))], message: `${rule}: ${msg}` });
  const liveAt = id => { const x = I.at.get(id); return x && !isGone(x) ? x : undefined; };
  const liveIs = (id, t) => { const x = liveAt(id); return !!x && x.type === t; };
  // a name that labels a block or a value type too types by that (bdd reads it so): only a requirement's name alone is one
  const types = new Set([...I.at.values()].filter(x => !isGone(x) && ['sysml.Block', 'sysml.InterfaceBlock', 'sysml.ConstraintBlock', 'sysml.ValueType', 'uml.Class', 'uml.DataType'].includes(x.type)).map(rqName));
  const reqs = [...I.at.values()].filter(x => !isGone(x) && x.type === RQ && x.from == null), byName = new Map(reqs.filter(r => !types.has(rqName(r))).map(r => [rqName(r), r.id])), ids = new Map();
  RQ_ARR(model && model.nodes).forEach((x, i) => { if (!RQ_OBJ(x) || isGone(x) || I.at.get(x.id) !== x) return; const path = `nodes[${i}]`, p = RQ_PROPS(x);
    if (x.type === RQ && x.parent != null && liveAt(x.parent) && !liveIs(x.parent, RQ) && !liveIs(x.parent, RQ_PKG)) say('warning', 'requirement-owner', `${path}.parent`, [x.id, x.parent], `${I.q(x.id)} is owned by ${I.q(x.parent)}, not a requirement or a package`);
    if (x.type !== RQ && x.type !== 'uml.Comment' && liveIs(x.parent, RQ)) say('error', 'requirement-nested', `${path}.parent`, [x.id, x.parent], `${I.q(x.id)} is owned by ${I.q(x.parent)}: what a requirement owns is a requirement`);
    RQ_ARR(x.members).forEach((m, j) => { if (!RQ_OBJ(m) || isGone(m)) return; const t = RQ_PROPS(m).valueType, k = typeof t === 'string' ? t.replace(/^~/, '').trim() : null;
      if (k != null && byName.has(k)) say('error', 'requirement-typing', `${path}.members[${j}].props.valueType`, [m.id, byName.get(k)], `${jsonText(rqName(m))} of ${I.q(x.id)} is typed by ${I.q(byName.get(k))}: a requirement types nothing`); });
    if (x.type !== RQ) return;
    const liveMem = RQ_ARR(x.members).filter(m => !RQ_OBJ(m) || !isGone(m));
    if (liveMem.length) say('error', 'requirement-members', `${path}.members`, [x.id], `${I.q(x.id)} has ${rqPlural(liveMem.length, 'member')}: a requirement has none`);
    if (RQ_HAS(p.reqId)) { const k = String(p.reqId).trim(); if (ids.has(k)) say('warning', 'requirement-id', `${path}.props.reqId`, [ids.get(k), x.id], `${I.q(ids.get(k))} and ${I.q(x.id)} share the id ${k}`); else ids.set(k, x.id); }
    if (!RQ_HAS(p.text)) say('warning', 'requirement-text', path, [x.id], `${I.q(x.id)} has no text`);
    out.push(...propTextProblems(x, path, ['reqId', 'text'])); // drawn, named and printed as text (audit 40)
    if (RQ_HAS(p.risk) && !RQ_RISK.includes(p.risk)) say('warning', 'risk-value', `${path}.props.risk`, [x.id], `${I.q(x.id)}'s risk is ${jsonText(p.risk)}, not low, medium or high`);
    if (RQ_HAS(p.verifyMethod) && !RQ_METHOD.includes(p.verifyMethod)) say('warning', 'verify-method', `${path}.props.verifyMethod`, [x.id], `${I.q(x.id)}'s verify method is ${jsonText(p.verifyMethod)}, not analysis, inspection, test or demonstration`); });
  const derives = new Map();
  I.lines.forEach(e => { if (isGone(e) || !liveAt(e.from) || !liveAt(e.to)) return; const path = I.path.get(e.id), ends = [e.id, e.from, e.to], runs = `${e.id} runs from ${I.q(e.from)} to ${I.q(e.to)}`;
    if ((e.type === 'uml.Generalization' || e.type === 'uml.Association') && (I.is(e.from, RQ) || I.is(e.to, RQ))) say('error', e.type === 'uml.Generalization' ? 'requirement-general' : 'requirement-association', path, ends, `${runs}: a requirement takes part in no ${e.type === 'uml.Generalization' ? 'generalization' : 'association'}`);
    if (!Object.hasOwn(RQ_REL, e.type)) return;
    const bad = rqEnds(I, e.type, e.from, e.to);
    if (bad) say('error', bad, path, ends, `${runs}: ${RQ_RULES[bad]}`);
    if (e.type === 'sysml.Copy' && !bad && String(RQ_PROPS(I.at.get(e.from)).text ?? '') !== String(RQ_PROPS(I.at.get(e.to)).text ?? '')) say('error', 'copy-text', path, ends, `${I.q(e.from)} copies ${I.q(e.to)} with another text: a copy's text is its supplier's`);
    if (e.type === 'sysml.Satisfy' && I.is(e.from, RQ)) say('warning', 'satisfy-from', path, ends, `${runs}: what satisfies a requirement is usually a block, not a requirement`);
    if (e.type === 'sysml.Verify' && !I.is(e.from, RQ_TC)) say('warning', 'verify-from', path, ends, `${runs}: what verifies a requirement is usually a test case`);
    if ((e.type === 'sysml.Refine' || e.type === 'sysml.Trace') && !I.is(e.from, RQ) && !I.is(e.to, RQ)) say('warning', e.type === 'sysml.Refine' ? 'refine-ends' : 'trace-ends', path, ends, `${runs}: neither end is a requirement`);
    if (e.type === 'sysml.DeriveReqt' && !bad) { let a = derives.get(e.from); if (!a) derives.set(e.from, a = []); a.push([e.to, e.id, path]); } });
  // a derive cycle: said once, at the line that closes it, naming every requirement on it
  const st = new Map();
  const walk = s => { const at = [[s, 0]]; st.set(s, 1); // depth first with its own stack, as rqRank's dfs, so a long derive chain does not overflow
    while (at.length) { const top = at.at(-1), es = derives.get(top[0]) || []; if (top[1] === es.length) { st.set(top[0], 2); at.pop(); continue; }
      const [to, eid, path] = es[top[1]++];
      if (st.get(to) === 1) { const loop = at.slice(at.findIndex(f => f[0] === to)).map(f => f[0]); say('warning', 'derive-cycle', path, [...loop, eid], `${[...loop, to].map(I.q).join(' → ')} derives a requirement from itself (${eid})`); } else if (!st.has(to)) { st.set(to, 1); at.push([to, 0]); } } };
  [...derives.keys()].forEach(id => { if (!st.has(id)) walk(id); });
  return out;
}

/* ---- describe(): the view in sentences, the frame first, each element in reading order with what its relations say ---- */
function rqDescribe(model, viewId) {
  const v = RQ_ARR(model && model.views).find(x => RQ_OBJ(x) && x.id === viewId); if (!v) throw new Error(`umlimator: no view ${jsonText(viewId)}`);
  const I = rqIndex(model, v), { ids, pic } = rqBoxes(model, v), shown = new Set(ids), h = SYS_HEAD(model, v);
  const lines = rqLines(model, v, pic, shown).length;
  const owned = ids.filter(id => I.is(id, RQ) && I.is(I.at.get(id).parent, RQ) && shown.has(I.at.get(id).parent)).length;
  return [`${labelOr(v.title, v.id)}: a requirement diagram (${h.title}) of ${rqPlural(ids.length, 'element')} and ${rqPlural(lines + owned, 'line')}.`,
    ...ids.map(id => { const s = rqSays(I, id); return rqAria(I.at.get(id)).replace(/\.$/, '') + (s.length ? '; ' + s.join('; ') : '') + '.'; })].join('\n');
}

/* ---- editing (§6.4) ---- */
const rqNewId = (model, base) => { const used = new Set(); usedIds(model, used);
  let k = 1; while (used.has(base + k)) k++; return base + k; };
// add: a requirement into the requirement or package selected, else the frame's package, else none; the rest the canvas's
function rqAdd(model, view, entry, label, at) {
  if (entry.type !== RQ) return null;
  const I = rqIndex(model), into = RQ_ARR(at && at.sel).find(id => I.is(id, RQ) || I.is(id, RQ_PKG)) ?? (SYS_HEAD(model, view).el || {}).id;
  return { commands: [{ op: 'add', element: { id: rqNewId(model, 'requirement'), type: RQ, ...(label ? { label } : {}), ...(into != null ? { parent: into } : {}) }, view: view.id }],
    say: `Requirement added${into != null ? ` in ${rqName(I.at.get(into))}` : ''} with no id: F2 with "EB-2 ${label || 'Name'}" sets its id and name` };
}
// connect: Containment re-owns the first in the second; a relationship whose ends break §6.3's errors is refused in the rule's
// words; a copy takes its supplier's text in the same transaction; anything else the canvas's
function rqConnect(model, view, from, to, at, line) {
  const I = rqIndex(model, view), t = RQ_OBJ(line) ? line.type : null;
  if (t === RQ_LINK) return commentConnect(model, view, from, to, line); // from the comment (audit 46)
  if (t === 'containment') { if (!I.is(from, RQ) || !(I.is(to, RQ) || I.is(to, RQ_PKG))) return { error: 'Containment runs from a requirement to the requirement or package that holds it' };
    for (let p = to, k = 0; p != null && k < 1e4; p = (I.at.get(p) || {}).parent, k++) if (p === from) return { error: `${rqName(I.at.get(to))} is inside ${rqName(I.at.get(from))}: it cannot hold it` };
    return [{ op: 'reparent', id: from, parent: to }]; }
  if (!Object.hasOwn(RQ_REL, t)) return null;
  const bad = rqEnds(I, t, from, to); if (bad) return { error: `${bad}: ${RQ_RULES[bad]}` };
  // a copy sets its client's text: refused when another copy holds that text (copies it, or is copied from it)
  const txt = id => String(RQ_PROPS(I.at.get(id)).text ?? ''), tied = t === 'sysml.Copy' && txt(from) !== txt(to)
    && I.rels.find(e => e.type === 'sysml.Copy' && (e.from === from || e.to === from) && I.is(e.from, RQ) && I.is(e.to, RQ));
  if (tied) return { error: `copy-text: ${I.q(from)} ${tied.from === from ? 'copies ' + I.q(tied.to) : 'is copied by ' + I.q(tied.from)}, whose text it keeps: ${RQ_RULES['copy-text']}` };
  return [{ op: 'add', element: { id: rqNewId(model, t.split('.').pop().toLowerCase()), type: t, from, to }, view: view.id },
    ...(t === 'sysml.Copy' ? [{ op: 'set', id: from, path: 'props.text', value: RQ_PROPS(I.at.get(to)).text }] : [])];
}
// F2: on a requirement, "EB-1.2 Range" sets its id and name together (a first word holding a digit and no space); on a frame
// that is no element, the view's title (§5.1); anything else the canvas's
function rqRename(model, view, id, text) {
  const f = SYS_FRAME_RENAME(view, id, text); if (f) return f;
  const e = rqIndex(model, view).at.get(id); if (e && RQ_LINES.includes(e.type)) return lineRename(rqLabel)(model, view, id, text); // «keyword» «stereotypes» off
  const m = /^(\S*\d\S*)\s+(\S[\s\S]*)$/.exec(String(text).trim());
  return rqIndex(model).is(id, RQ) && m ? [{ op: 'set', id, path: 'label', value: m[2].trim() }, { op: 'set', id, path: 'props.reqId', value: m[1] }] : null;
}
rqRename.empty = SYS_FRAME_EMPTY; // an emptied F2 on the frame removes the view's title (audit 21)
// owner: the Owner field's choice, a drop into a box (src/typed/edit.js) and MCP move_to_box, refused where requirement-nested
// would call the new owner an error (a test case or block in a requirement), as the containment gesture refuses it; else the
// default (audit 79); and where requirement-owner would warn of it (a requirement in a block or a test case), as the containment
// gesture refuses that too (audit 81)
function rqOwner(model, view, id, parent) {
  const I = rqIndex(model, view), x = I.at.get(id);
  if (!x || x.from != null || (x.parent ?? null) === (parent ?? null) || parent == null) return null;
  const p = I.at.get(parent);
  if (!p) return { error: `No owner ${jsonText(parent)}` };
  if (p.from != null) return { error: `${I.q(id)} cannot be owned by ${jsonText(parent)}: it is a line` };
  for (let q = parent, seen = new Set(); q != null && !seen.has(q); q = I.at.get(q)?.parent) {
    if (q === id) return { error: `${I.q(id)} cannot be owned by ${parent === id ? 'itself' : I.q(parent)}` };
    seen.add(q);
  }
  const g = ownGuard(model, [{ op: 'reparent', id, parent }]);
  if (g && g.error) return g;
  if (x.type !== RQ && x.type !== 'uml.Comment' && p.type === RQ) return { error: `requirement-nested: ${RQ_RULES['requirement-nested']}` };
  if (x.type === RQ && p.type !== RQ && p.type !== RQ_PKG) return { error: `requirement-owner: ${RQ_RULES['requirement-owner']}` };
  const allowReq = x.type === RQ || x.type === 'uml.Comment';
  if (p.type !== RQ_PKG && !(allowReq && p.type === RQ)) return { error: `${I.q(id)} cannot be owned by ${I.q(parent)}: ${allowReq ? 'its owner is a requirement or a package' : 'its owner is a package'}` };
  return null;
}
// owners: the Owner field's choices, matching rqOwner() and rqProblems() (uml.Package for all nodes; sysml.Requirement
// additionally for sysml.Requirement and uml.Comment), excluding self and descendants
function rqOwners(model, x) {
  if (!RQ_OBJ(x) || x.from != null) return null;
  if (PROFILE_OWNED.includes(x.type)) return ownerChoices(model, x);
  const I = rqIndex(model), kids = new Map();
  for (const [id, n] of I.at) {
    if (n.from != null) continue;
    const p = n.parent;
    if (p != null && p !== id && I.at.has(p) && I.at.get(p).from == null) {
      let a = kids.get(p); if (!a) kids.set(p, a = []); a.push(id);
    }
  }
  const bad = new Set(), st = typeof x.id === 'string' ? [x.id] : [];
  if (st.length) bad.add(x.id);
  for (let i = 0; i < st.length; i++) for (const c of kids.get(st[i]) || []) if (!bad.has(c)) { bad.add(c); st.push(c); }
  const fullMemo = new Map(), full = id => {
    if (fullMemo.has(id)) return fullMemo.get(id);
    const chain = [], seen = new Set();
    let p = id, base = '';
    while (p != null && I.at.has(p) && I.at.get(p).from == null && !seen.has(p)) {
      if (fullMemo.has(p)) { base = fullMemo.get(p); break; }
      seen.add(p); const e = I.at.get(p); chain.push([p, rqName(e)]); p = e.parent;
    }
    const hitCyc = p != null && I.at.has(p) && I.at.get(p).from == null && seen.has(p);
    let cur = base;
    for (let i = chain.length - 1; i >= 0; i--) { cur = cur ? `${cur}::${chain[i][1]}` : chain[i][1]; if (!hitCyc) fullMemo.set(chain[i][0], cur); }
    return cur;
  };
  const allowReq = x.type === RQ || x.type === 'uml.Comment', out = [];
  for (const n of I.at.values()) {
    if (n.from == null && (n.type === RQ_PKG || (allowReq && n.type === RQ)) && !bad.has(n.id)) out.push({ id: n.id, label: full(n.id) });
  }
  return out;
}
// Delete or Shift + Delete on a containment line (§6.2): the child goes to its owner's nearest surviving owner, so one in a
// package stays in it. Shift + Delete (or Delete on a view's own) on a requirement or a package (§6.4): what it holds goes to
// its nearest owner left, then it is deleted (the core's delete would take it along). Anything else, and Delete on a model card, the canvas's
function rqRemove(model, view, ids, fromModel) {
  // the core hands remove the model as it is (registry.js): the view's own requirements read here too, so what one holds
  // goes to its owner and its containment line is cut, as a model one's (audit 24); every other view's own too, which apply()
  // deletes under a model requirement in any view, so each is kept and counted (audit 52, as clRemove)
  if (!RQ_ARR(ids).length) return null;
  const V = RQ_OBJ(view) ? view : RQ_ARR(model && model.views).find(v => RQ_OBJ(v) && v.id === view);
  const rawNodes = new Set(RQ_ARR(model && model.nodes).filter(RQ_OBJ).map(n => n.id));
  const rawEdges = new Set(RQ_ARR(model && model.edges).filter(RQ_OBJ).map(e => e.id));
  const own = new Set(), mem = new Set(), ownerView = new Map();
  const walkMem = x0 => { for (const s = [...RQ_ARR(x0 && x0.members)], seen = new Set(); s.length;) { const m = s.pop(); if (RQ_OBJ(m) && typeof m.id === 'string' && !seen.has(m)) { seen.add(m); mem.add(m.id); RQ_ARR(m.members).forEach(y => s.push(y)); } } };
  RQ_ARR(model && model.nodes).forEach(walkMem);
  if (RQ_OBJ(V)) [...RQ_ARR(V.nodes), ...RQ_ARR(V.edges)].forEach(x0 => {
    for (const s = [x0], seen = new Set(); s.length;) { const x = s.pop();
      if (!RQ_OBJ(x) || typeof x.id !== 'string' || seen.has(x)) continue; seen.add(x);
      if (!rawNodes.has(x.id) && !rawEdges.has(x.id)) own.add(x.id);
      if (x !== x0) mem.add(x.id);
      RQ_ARR(x.members).forEach(y => s.push(y)); }
  });
  RQ_ARR(model && model.views).forEach(w => {
    if (!RQ_OBJ(w)) return;
    [...RQ_ARR(w.nodes), ...RQ_ARR(w.edges)].forEach(x0 => {
      for (const s = [x0], seen = new Set(); s.length;) { const x = s.pop();
        if (!RQ_OBJ(x) || typeof x.id !== 'string' || seen.has(x)) continue; seen.add(x);
        if (!rawNodes.has(x.id) && !rawEdges.has(x.id) && !ownerView.has(x.id)) ownerView.set(x.id, w);
        RQ_ARR(x.members).forEach(y => s.push(y)); }
    });
  });
  const I = rqIndex(RQ_OBJ(V) ? everyOwn(model, V).model : model, V), cut = [], rest = [], seenIds = new Set();
  for (const id of ids) { if (seenIds.has(id)) continue; seenIds.add(id);
    const k = String(id).indexOf('->'), o = String(id).slice(0, k), c = String(id).slice(k + 2);
    if (k > 0 && I.at.has(o) && I.is(c, RQ) && I.at.get(c).parent === o) cut.push([c, o]); else rest.push(id); }
  if (!cut.length && !rest.some(id => (fromModel || own.has(id)) && (I.is(id, RQ) || I.is(id, RQ_PKG)))) return null;
  const holdsSubj = id => { if (!RQ_OBJ(V) || V.subject == null || own.has(id)) return false;
    for (const s = [I.at.get(id)], seen = new Set(); s.length;) { const x = s.pop();
      if (!RQ_OBJ(x) || seen.has(x)) continue; seen.add(x); if (x.id === V.subject) return true; RQ_ARR(x.members).forEach(m => s.push(m)); }
    return false; };
  const dels = [], ownLineDels = [], hides = [], hidIds = [], notices = [];
  let edgeNotice = false;
  for (const id of rest) {
    if (fromModel || own.has(id)) {
      if (own.has(id) && (I.at.get(id) || {}).from != null) ownLineDels.push(id);
      dels.push(id);
    } else if (RQ_OBJ(V)) {
      if (holdsSubj(id)) notices.push(`kept ${I.at.has(id) ? rqName(I.at.get(id)) : id}, ${id === V.subject ? 'the' : 'which holds the'} view's subject: change the view's subject, or Shift + Delete deletes it`);
      else if (rawEdges.has(id) && !Array.isArray(V.edges)) edgeNotice = true;
      else if (I.at.has(id) && !mem.has(id)) { hides.push({ op: 'hide', id, view: V.id }); hidIds.push(id); }
    }
  }
  const gone = new Set(dels), canHold = (cid, pid) => !ownerView.has(pid) || ownerView.get(cid) === ownerView.get(pid);
  const cyc = new Set(), cState = new Map();
  for (const id0 of I.at.keys()) {
    if (cState.has(id0)) continue;
    const path = []; let p = id0;
    for (; p != null && I.at.has(p) && !cState.has(p); p = I.at.get(p).parent) { cState.set(p, 1); path.push(p); }
    if (p != null && cState.get(p) === 1) for (let k = path.indexOf(p); k < path.length; k++) cyc.add(path[k]);
    for (let k = 0; k < path.length; k++) cState.set(path[k], 2);
  }
  const left = (cid, p) => { if (cyc.has(cid)) return null;
    const seen = new Set([cid]); while (p != null && (gone.has(p) || !canHold(cid, p)) && !seen.has(p)) { seen.add(p); p = (I.at.get(p) || {}).parent; }
    return p != null && I.at.has(p) && !gone.has(p) && canHold(cid, p) && !seen.has(p) ? p : null; };
  const cutActive = cut.filter(([c]) => !gone.has(c)), cutChild = new Set(cutActive.map(([c]) => c));
  const kept = [...I.at.values()].filter(x => x.from == null && !gone.has(x.id) && !cutChild.has(x.id) && gone.has(x.parent) && (I.is(x.parent, RQ) || I.is(x.parent, RQ_PKG)));
  const commands = [
    ...ownLineDels.map(id => ({ op: 'delete', id })),
    ...cutActive.map(([c, o]) => ({ op: 'reparent', id: c, parent: left(c, I.at.get(o).parent) })),
    ...kept.map(x => ({ op: 'reparent', id: x.id, parent: left(x.id, x.parent) })),
    ...hides,
    ...dels.filter(id => !ownLineDels.includes(id)).map(id => ({ op: 'delete', id })),
  ];
  const nm = id => (I.at.has(id) ? rqName(I.at.get(id)) : String(id));
  const cutSay = cutActive.map(([c, o]) => `${rqName(I.at.get(c))} is no longer contained in ${rqName(I.at.get(o))}`);
  const keptSay = kept.length ? [`${rqPlural(kept.length, 'element')} kept, moved to the owner`] : [];
  const delSay = cut.length && dels.length ? [`deleted ${dels.map(nm).join(', ')}`] : [];
  const hidSay = cut.length && hidIds.length ? [`hid ${hidIds.map(nm).join(', ')}`] : [];
  const extra = [...delSay, ...hidSay, ...(edgeNotice ? ['this view shows every line between its cards: Shift + Delete deletes the line'] : []), ...notices];
  const sayParts = [...cutSay, ...keptSay, ...(!cutSay.length && !keptSay.length && extra.length ? [extra[0].replace(/^[a-z]/, c => c.toUpperCase()), ...extra.slice(1)] : extra)];
  return { commands, say: sayParts.join('; ') || null };
}

// memoize read-only PDF index helpers per model or (model, view), handling untouched models and withOwnNodes shallow clones
function rqModelMemo(make) {
  const byModel = new WeakMap(), byViews = new WeakMap();
  return model => {
    const ns = RQ_OBJ(model) && Array.isArray(model.nodes) ? model.nodes : null;
    const es = RQ_OBJ(model) && Array.isArray(model.edges) ? model.edges : null;
    const vs = RQ_OBJ(model) && Array.isArray(model.views) ? model.views : null;
    const nn = ns ? ns.length : 0, en = es ? es.length : 0, n0 = nn ? ns[0] : undefined, nMid = nn ? ns[nn >> 1] : undefined, nLast = nn ? ns[nn - 1] : undefined;
    if (RQ_OBJ(model)) {
      const c = byModel.get(model);
      if (c && c.nodes === ns && c.edges === es && c.views === vs && c.nn === nn && c.en === en) return c.val;
    }
    if (vs) {
      const c = byViews.get(vs);
      if (c && c.own && c.edges === es && c.nn === nn && c.en === en && c.n0 === n0 && c.nMid === nMid && c.nLast === nLast) return c.val;
    }
    const own = !!vs && vs.some(v => RQ_OBJ(v) && Array.isArray(v.nodes) && v.nodes.length > 0);
    const entry = { nodes: ns, edges: es, views: vs, nn, en, n0, nMid, nLast, own, val: make(model) };
    if (RQ_OBJ(model)) byModel.set(model, entry);
    if (own && vs) byViews.set(vs, entry);
    return entry.val;
  };
}
function rqViewMemo(make) {
  const byView = new WeakMap(), byModel = rqModelMemo(m => make(m, null));
  return (model, view) => {
    if (!RQ_OBJ(view)) return byModel(model);
    const ns = RQ_OBJ(model) && Array.isArray(model.nodes) ? model.nodes : null;
    const es = RQ_OBJ(model) && Array.isArray(model.edges) ? model.edges : null;
    const vs = RQ_OBJ(model) && Array.isArray(model.views) ? model.views : null;
    const nn = ns ? ns.length : 0, en = es ? es.length : 0, n0 = nn ? ns[0] : undefined, nLast = nn ? ns[nn - 1] : undefined;
    const vn = Array.isArray(view.nodes) ? view.nodes : null, vnl = vn ? vn.length : 0;
    const ve = Array.isArray(view.edges) ? view.edges : null, vel = ve ? ve.length : 0;
    const vi = Array.isArray(view.nodeIds) ? view.nodeIds : null, vil = vi ? vi.length : 0;
    const c = byView.get(view);
    if (c && c.en === en && c.vn === vn && c.vnl === vnl && c.ve === ve && c.vel === vel && c.vi === vi && c.vil === vil
      && (vnl > 0 ? (c.model === model || (c.views === vs && c.edges === es && c.nn === nn && c.n0 === n0 && c.nLast === nLast))
        : (c.model === model && c.nodes === ns && c.edges === es && c.views === vs && c.nn === nn && c.vnl === 0))) return c.val;
    const entry = { model, nodes: ns, edges: es, views: vs, nn, en, n0, nLast, vn, vnl, ve, vel, vi, vil, val: make(model, view) };
    byView.set(view, entry);
    return entry.val;
  };
}
const rqWordIdx = rqModelMemo(m => rqIndex(m)), rqViewIdx = rqViewMemo((m, v) => rqIndex(m, v));

const RQ_STEREO = { key: 'stereotypes', label: 'Stereotypes', kind: 'list' };
const RQ_TYPE = registerDiagramType('sysml.requirement', {
  title: 'requirement diagram',
  // the kinds of line it draws: any other a view lists is not drawn, which validate() says (src/core/model.js, audit 28)
  drawsOnly: RQ_LINES,
  elements: [[RQ, 'Requirement'], [RQ_TC, 'Test case'], ['sysml.Block', 'Block'], [RQ_PKG, 'Package'], ['uml.Comment', 'Comment']].map(([type, label]) => ({ type, label })),
  // Containment is no model element: the connect gesture re-owns (its type names no element type)
  lines: [{ type: 'containment', label: 'Containment' }, ...Object.entries(RQ_REL).map(([type, [label]]) => ({ type, label })), { type: RQ_LINK, label: 'Comment link' }],
  props: { [RQ]: [{ key: 'reqId', label: 'Id', kind: 'text' }, { key: 'text', label: 'Text', kind: 'text' }, { key: 'risk', label: 'Risk', kind: 'enum', options: RQ_RISK },
    { key: 'verifyMethod', label: 'Verify method', kind: 'enum', options: RQ_METHOD }, RQ_STEREO],
  [RQ_TC]: [RQ_STEREO], 'sysml.Block': [RQ_STEREO], [RQ_PKG]: [RQ_STEREO], 'uml.Comment': [RQ_STEREO], ...Object.fromEntries(Object.keys(RQ_REL).map(t => [t, [RQ_STEREO]])), [RQ_LINK]: [] },
  layout: Object.assign(rqGeo, { rank: false }), // rqGeo ranks the view itself, containment among its links: the host passes only the pins
  boxes: (model, view) => { const B = rqBoxes(model, view); return [B.frame, ...B.boxes]; },
  owners: rqOwners,
  ownerRequired: PROFILE_OWNED,
  validate: rqProblems,
  rules: RQ_RULES,
  describe: rqDescribe,
  edits: { add: rqAdd, connect: rqConnect, rename: rqRename, remove: rqRemove, owner: rqOwner },
  // the PDF's tables (§13): an element's kind; a requirement's id, text whole, risk, verify method and relations; a test case's and a block's relations; a line's keyword
  word: (model, id) => { const x = rqWordIdx(model).at.get(id); return x && x.from == null && Object.hasOwn(RQ_WORD, x.type) && x.type !== 'uml.Comment' ? RQ_WORD[x.type] : x && x.from == null && !x.type ? 'Element' : null; }, // no type: "Element", as named (audit 29)
  rows: (model, view, id) => { const I = rqViewIdx(model, view), x = I.at.get(id); if (!x || ![RQ, RQ_TC, 'sysml.Block'].includes(x.type)) return null; const p = RQ_PROPS(x);
    return [...[['id', p.reqId], ['text', p.text], ['risk', p.risk], ['verify method', p.verifyMethod]].filter(([, v]) => RQ_HAS(v)).map(([k, v]) => `${k}: ${v}`), ...rqSays(I, id)]; },
  text: (model, view, id) => { const e = rqViewIdx(model, view).at.get(id); return e && Object.hasOwn(RQ_REL, e.type) ? rqLabel(e) : null; },
});

export { RQ_TYPE, RQ_RULES, rqGeo, rqProblems, rqDescribe, rqAdd, rqConnect, rqRename, rqRemove, rqOwner, rqOwners, rqWrap, rqRank };
