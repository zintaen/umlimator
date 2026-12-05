import { aKind, drawnKind, ownNodes, propRefs, registerDiagramType } from '../core/registry.js';
import { esc } from '../core/text.js';
import { SHAPE } from '../draw/shapes.js';
import { pinCells, rowsFor, untangle } from '../layout/layered.js';
import { layoutTyped } from '../typed/layout.js';
import { CLASSIFIERS, RULES, clashes, classAdd, classClash, classMemberClash, classNameField, commentConnect, commentLinkProblems, lineRename, multProblem, memberClash, memberEdit, paramTextProblems, parseMember, printMember, rowMember, treeHolds, umlModelMemo, umlViewMemo } from './class.js'; // an interface's operations; SHAPE.note, a comment's look
import { defOwner, lineInside, lineRemoved, modelLines, ovGone, ownIndex, ownersOn, placeTabs, readingOrder, umlPassMemo } from './owners.js';
import { SN_ARTIFACTS, SN_PRESENT_RULE, SN_SAY, STRUCT_RULES, portFit, sideProblem, portSides, portsHeld, snKindName, snKindWord, structProblems } from './structure.js';
import { usedIds, jsonText, labelOr, elName, propTextProblems, isGone } from '../core/model.js';

/* ---------- the component diagram, uml.component (work package 5.4, notes/stage-5.md §10.1) ----------
   Components (src/uml/structure.js's look), a component or package that holds something shown a box (src/uml/owners.js),
   its ports on its border (§4), interfaces as a ball or as the class type's rectangle (§9.2), artifacts, closed packages and
   comments; realizations, component realizations, usages (a socket at a ball, else «use»), assembly and delegation
   connectors (a delegation from a box's port inward is an inner line, §5), dependencies, manifestations and comment links.
   Laid out by layoutTyped from the type's own ranking (cpPlace), a usage of a ball turned so the ball comes before its requirers: gap 48, labelGaps
   and cut 280 (§8), a box with ports 48 px of padding (§7), repair and reroute off (§14), the class view's box pass on (shutBoxes 2: a line through a box
   holding neither end weighs more than a crossing, audit 70). Every port is a node of the
   picture, with its owner's id (owner), which the layout check passes half inside it (decision 22). Ships in
   lib/umlimator-all.js only. */

const CP_OBJ = x => x !== null && typeof x === 'object' && !Array.isArray(x), CP_ARR = x => (Array.isArray(x) ? x : []);
const CP_HAS = x => x != null && x !== '';
const CP_OWN = (o, k) => { try { return CP_OBJ(o) && Object.hasOwn(o, k) ? o[k] : undefined; } catch { return undefined; } }; // a model's id as a key: 'constructor' is not Object's
const cpProps = x => (CP_OBJ(x && x.props) ? x.props : {});
const cpName = elName;
const cpStereo = x => CP_ARR(cpProps(x).stereotypes).filter(CP_HAS).map(String);
const cpPlural = (k, w) => `${k} ${k === 1 ? w : w + 's'}`;
const CP_LINES = ['uml.InterfaceRealization', 'uml.ComponentRealization', 'uml.Usage', 'uml.Connector', 'uml.Dependency', 'uml.Manifestation', 'uml.CommentLink'];
const CP_SIDE = { L: 'left', R: 'right', T: 'top', B: 'bottom' }, CP_OPP = { L: 'R', R: 'L', T: 'B', B: 'T' }, CP_TURN = { L: 'T', T: 'L', R: 'B', B: 'R' };
const cpPortsOf = n => CP_ARR(n && n.members).filter(m => CP_OBJ(m) && m.type === 'uml.Port' && typeof m.id === 'string');
// the ports a name counts: on the diff page not one diff() drew back removed, as the model after counts them (audit 56)
const cpLivePorts = n => cpPortsOf(n).filter(p => isGone(n) || !isGone(p)).length; // a removed one: all it had, the model before's

/* ---- the model read: every node, every port and its owner, each node's owners up the chain ---- */
function cpIndex(model) {
  const N = new Map(), P = new Map(); // P: port id -> { x, owner }
  CP_ARR(model && model.nodes).forEach(n => { if (CP_OBJ(n) && typeof n.id === 'string' && !N.has(n.id)) N.set(n.id, n); });
  N.forEach(n => cpPortsOf(n).forEach(p => { if (!P.has(p.id) && !N.has(p.id)) P.set(p.id, { x: p, owner: n.id }); }));
  const chain = id => { const out = [], seen = new Set([id]); for (let p = (N.get(id) || {}).parent; p != null && N.has(p) && !seen.has(p); p = N.get(p).parent) { seen.add(p); out.push(p); } return out; };
  const holds = treeHolds(N);
  const comp = id => (P.has(id) ? P.get(id).owner : id); // a port's end: its owner
  // an element of no type is drawn as a component holding its ports (cpGeo), so the rules and connect() judge it as one (audit 29)
  const ty = id => { const n = N.get(comp(id)); return n && !n.type ? 'uml.Component' : (n || {}).type; };
  return { N, P, chain, holds, comp, ty, name: id => (P.has(id) ? `${cpName(P.get(id).x)} of ${cpName(N.get(P.get(id).owner))}` : N.has(id) ? cpName(N.get(id)) : String(id)) };
}
const cpBall = (I, view, id) => (I.N.get(id) || {}).type === 'uml.Interface' && (CP_OWN(CP_OWN(view && view.present, id), 'as') === 'ball');
// what a line is drawn as: its key in the look, the legend and the words
function cpKind(I, view, e) {
  if (e.type === 'uml.InterfaceRealization') return cpBall(I, view, e.to) ? 'stem' : 'realization';
  if (e.type === 'uml.Usage') return cpBall(I, view, e.to) ? 'socket' : 'usage';
  if (e.type === 'uml.Connector') return cpProps(e).kind === 'delegation' ? 'delegation' : 'assembly';
  return { __proto__: null, 'uml.ComponentRealization': 'component-realization', 'uml.Dependency': 'dependency', 'uml.Manifestation': 'manifestation', 'uml.CommentLink': 'comment-link' }[e.type] || 'line'; // a kind outside the view's lines: a plain arrow, "Line", as the class view's (audit 14)
}
// each kind: its ends and stroke (src/typed/draw.js's ENDS), its keyword, its word, and what the legend says of it
const CP_LOOK = {
  stem: [{ from: 'none', to: 'none' }, '', 'Realization', 'provides the interface drawn as a ball (its stem)'],
  socket: [{ from: 'none', to: 'socket' }, '', 'Usage', 'requires the interface: a socket round its ball'],
  realization: [{ from: 'none', to: 'triangle', dashed: true }, '', 'Realization', 'provides the interface it points to'],
  usage: [{ from: 'none', to: 'open', dashed: true }, '«use»', 'Usage', 'requires the one it points to'],
  'component-realization': [{ from: 'none', to: 'triangle', dashed: true }, '', 'Component realization', 'realizes the component it points to'],
  assembly: [{ from: 'none', to: 'none' }, '', 'Assembly', 'joins what one part requires to what another provides'],
  delegation: [{ from: 'none', to: 'open' }, '', 'Delegation', 'passes on, inward or out, what a port takes or needs'],
  dependency: [{ from: 'none', to: 'open', dashed: true }, '', 'Dependency', 'uses the one it points to'],
  manifestation: [{ from: 'none', to: 'open', dashed: true }, '«manifest»', 'Manifestation', 'the artifact is the component\'s file'],
  'comment-link': [{ from: 'none', to: 'none', dashed: true }, '', 'Comment link', 'what a comment is about'],
  line: [{ from: 'none', to: 'arrow' }, '', 'Line', 'a kind of line this view does not draw as its own'],
};

/* ---- the view read: its boxes, its lines, every element's words ---- */
// a name is qualified by its components and packages only: an artifact nested in a node (deployed on it, as the
// deployment view draws it) is not named by the node here (0.22.0, the Bookshop atlas); nor is a box's title (audit 5)
// an element of no type (or "") is a box as a component is, for the components it holds, as it is drawn and named one (audit 31)
const cpKindOf = x => (x && (x.type == null || x.type === '') ? 'uml.Component' : (x || {}).type);
const CP_BOX = { boxTypes: ['uml.Component', 'uml.Package'], qualifyBy: ['uml.Component', 'uml.Package'], kind: cpKindOf, shape: x => (cpKindOf(x) === 'uml.Component' ? 'component' : 'package'),
  word: x => (x.type === 'uml.Component' ? 'Component' : cpKindOf(x) === 'uml.Component' ? snKindName(x.type) : 'Package') };
const CP_WORD = { __proto__: null, 'uml.Component': 'component', 'uml.Interface': 'interface', 'uml.Artifact': 'artifact', 'uml.Package': 'package', 'uml.Comment': 'comment', 'uml.Port': 'port' };
function cpPic(model, view, _ctx = null) {
  const ctx = _ctx || cpCtx(model, view, 1), I = ctx.I, pic = ownersOn(model, view, CP_BOX, ctx.ownIdx), shown = new Set(pic.ids);
  // each line the view lists (or with no list each of this type's kinds) whose ends, a port taken to its owner, it shows
  let list;
  if (Array.isArray(view && view.edges)) {
    list = [...new Set(view.edges.map(x => (typeof x === 'string' ? ctx.E.get(x) : x)))];
  } else {
    const picked = [];
    for (const c of shown) {
      const es = ctx.cpEdgesByComp.get(c);
      if (es) for (const rec of es) if (shown.has(rec.toComp)) picked.push(rec);
    }
    if (picked.length > 1) picked.sort((a, b) => a.ord - b.ord);
    list = picked.map(r => r.e);
  }
  const at = id => (shown.has(id) ? { at: id, port: null } : I.P.has(id) && shown.has(I.P.get(id).owner) ? { at: I.P.get(id).owner, port: id } : null);
  const holds = (b, x) => pic.open.has(b) && I.holds(b, x);
  const lines = [], inside = []; list.forEach(e => { if (!CP_OBJ(e) || typeof e.id !== 'string') return; const f = at(e.from), t = at(e.to); if (!f || !t) return;
    // a line between a box and what it holds leaves the box's port inward (§5); without a port at the box's end it is not drawn (inside: line-inside)
    const inner = holds(f.at, t.at) ? 'from' : holds(t.at, f.at) ? 'to' : null;
    if (inner && !(inner === 'from' ? f : t).port) return void inside.push({ e, from: f.at, to: t.at });
    if (f.at === t.at && (f.port || t.port)) return;
    lines.push({ e, f, t, inner, kind: cpKind(I, view, e) }); });
  const boxes = pic.boxes.map(b => { const x = I.N.get(b.id); if (cpKindOf(x) !== 'uml.Component') return b;
    const s = SN_SAY.component(pic.name(b.id), { stereotypes: cpStereo(x), ports: cpLivePorts(x), holds: pic.counted(b.id).map(id => CP_WORD[(I.N.get(id) || {}).type] || 'element') });
    return { ...b, aria: x.type ? s : snKindName(x.type) + s.slice('Component'.length) }; }); // of no type: "Element Shop, 1 port, holding 1 component", as cpNodeName names it
  return { ...pic, boxes, I, lines, inside };
}
// a line's end as drawn: a port "orders of Shop API" (qualified, audit 12), any other end its drawn name. A line may end on a
// port where the view names only cards (a manifestation, audit 17): pic.name knows nodes alone
const cpEnd = (pic, id) => (pic.I.P.has(id) ? `${cpName(pic.I.P.get(id).x)} of ${pic.name(pic.I.P.get(id).owner)}` : pic.name(id));
const CP_PIC_IDX = new WeakMap();
function cpPicIdx(pic) {
  let idx = CP_PIC_IDX.get(pic); if (idx) return idx;
  const boxBy = new Map(), lineBy = new Map(), byFrom = new Map(), byTo = new Map();
  const put = (m, t, id, l) => { let g = m.get(t); if (!g) m.set(t, g = new Map()); let a = g.get(id); if (!a) g.set(id, a = []); a.push(l); };
  pic.boxes.forEach(b => { if (!boxBy.has(b.id)) boxBy.set(b.id, b); });
  pic.lines.forEach(l => {
    if (!lineBy.has(l.e.id)) lineBy.set(l.e.id, l);
    put(byFrom, l.e.type, l.e.from, l);
    put(byTo, l.e.type, l.e.to, l);
  });
  CP_PIC_IDX.set(pic, idx = { boxBy, lineBy, byFrom, byTo });
  return idx;
}
const cpWordIdx = umlModelMemo(cpIndex), cpViewPic = umlViewMemo((model, view) => cpPic(model, view));
const cpEndGone = (I, pic, id) => { const p = I.P.get(id); return p ? isGone(p.x) || pic.gone(p.owner) : pic.gone(id); };
const cpLineLive = (pic, view, selfGone) => {
  if (selfGone) return () => true;
  const { I } = pic, dm = CP_OBJ(view) && CP_OBJ(view.diffMarks) ? CP_OWN(view.diffMarks, 'marks') : null;
  return l => !isGone(l.e) && CP_OWN(dm, l.e.id) !== 'removed' && !cpEndGone(I, pic, l.e.from) && !cpEndGone(I, pic, l.e.to);
};
// "Port orders of Shop API, provides Orders"; "Interface Orders, as a ball, provided by Shop API, required by Storefront"
function cpNodeName(model, view, pic, id, bare) { // bare: a port without " of <owner>" (the PDF's rows)
  const { I } = pic, idx = cpPicIdx(pic), x = I.N.get(id) || (I.P.get(id) || {}).x;
  const live = cpLineLive(pic, view, cpEndGone(I, pic, id));
  const fromOf = k => (idx.byFrom.get(k)?.get(id) || []).filter(live), toOf = k => (idx.byTo.get(k)?.get(id) || []).filter(live);
  if (!x) return String(id);
  if (I.P.has(id)) { const by = k => fromOf(k).filter(l => I.ty(l.e.to) === 'uml.Interface').map(l => cpName(I.N.get(l.e.to))).filter((n, i, a) => a.indexOf(n) === i);
    return SN_SAY.port(cpName(x), bare ? null : pic.name(I.P.get(id).owner), { valueType: cpProps(x).valueType, stereotypes: cpStereo(x), provides: by('uml.InterfaceRealization'), requires: by('uml.Usage') }); }
  const b = idx.boxBy.get(id); if (b) return b.aria;
  const st = cpStereo(x), owners = k => [...new Set(toOf(k).map(l => pic.name(I.comp(l.e.from))))]; // each once: a component's port and the component realizing one interface (audit 64)
  // an element of no type, drawn as a component: "Element Shop, 1 port", as audit 28 named it, with its ports (audit 29)
  if (x.type === 'uml.Component' || !x.type) { const s = SN_SAY.component(pic.name(id), { stereotypes: st, ports: cpLivePorts(x) }); return x.type ? s : snKindName(x.type) + s.slice('Component'.length); }
  if (x.type === 'uml.Interface') return SN_SAY.iface(pic.name(id), { ball: cpBall(I, view, id), stereotypes: st, providers: owners('uml.InterfaceRealization'), requirers: owners('uml.Usage') });
  if (x.type === 'uml.Artifact') return SN_SAY.artifact(pic.name(id), { stereotypes: st, manifests: fromOf('uml.Manifestation').map(l => cpEnd(pic, l.e.to)) });
  if (x.type === 'uml.Comment') return 'Comment: ' + cpName(x);
  // another kind (a class) with the ports drawn on its border, "Class Shop, 1 port", as a component is named (audit 31)
  return snKindName(x.type) + SN_SAY.component(pic.name(id), { stereotypes: st, ports: cpLivePorts(x) }).slice('Component'.length);
}
const cpLabel = (l, said) => [CP_LOOK[l.kind][1], ...cpStereo(l.e).map(t => `«${t}»`), said ? null : l.e.label].filter(CP_HAS).join(' ');
// "Delegation from orders of Shop API to orders of Checkout"
const cpLineName = (pic, l) => { const t = [...cpStereo(l.e).map(s => `«${s}»`), l.e.label].filter(CP_HAS).join(' ');
  return `${CP_LOOK[l.kind][2]} from ${cpEnd(pic, l.e.from)} to ${cpEnd(pic, l.e.to)}${t ? ': ' + t : ''}`; };
// reading order (§10.1): each box and what it holds, each element's ports after it in members order, then the lines
const cpOrder = pic => [...readingOrder(pic).flatMap(id => [id, ...cpPortsOf(pic.I.N.get(id)).map(p => p.id)]), ...pic.lines.map(l => l.e.id)];

/* ---- the legend: each line kind drawn. ponytail: copies class.js's legend ends, which it does not export ---- */
const CP_ENDS = { none: '', open: '<path d="M17 4L26 8L17 12" fill="none"/>', triangle: '<path d="M16 3L26 8L16 13Z" fill="var(--um-panel)"/>',
  socket: '<path d="M26 2A6 6 0 0 0 26 14" fill="none"/>', ball: '<circle cx="21" cy="8" r="5" fill="var(--um-panel)"/>', arrow: '<path d="M16 4L26 8L16 12Z" fill="var(--um-muted)"/>' };
const cpLegend = kinds => Object.keys(CP_LOOK).filter(k => kinds.has(k)).map(k => { const [L, , name, says] = CP_LOOK[k], end = k === 'stem' ? 'ball' : L.to;
  return `<span class="lgi" title="${esc(name + ' — ' + says)}"><svg class="lgs" viewBox="0 0 28 16" aria-hidden="true"><g stroke="var(--um-muted)" stroke-width="1.4" stroke-linejoin="round"><path d="M2 8H${end === 'none' ? 26 : end === 'ball' ? 16 : end === 'socket' ? 23 : 17}"${L.dashed ? ' stroke-dasharray="3 2"' : ''}/>${CP_ENDS[end]}</g></svg><b>${esc(name)}</b><span>${esc(says)}</span></span>`; });

/* ---- the view laid out (§10.1) ----
   Ranked here, not by the host, whose ranking reads only lines between the view's nodes and so none from a port (Q11): as
   the host ranks a view with boxes (blockPos, src/map/context.js), in one pass. Each box's contents, then the top, are
   ranked by the lines between them (a line to what a box holds is the box's), longest paths with cycles broken depth first,
   a usage of a ball turned so the ball comes before its requirers (provider, ball, socket from left to right); a box is a block of its
   contents' columns and rows; columns ordered by untangle and rows by rowsFor (src/layout/layered.js); what no line reaches
   in rows under its block. A pin (the view's layout, by element) wins where it is clean (settlePins), and a node it would cover moves down */
function cpRank(items, links) {
  const outs = new Map(items.map(id => [id, []])), st = new Map(), fwd = [], hasIn = new Set();
  links.forEach(l => { outs.get(l[0]).push(l); hasIn.add(l[1]); });
  const dfs = u => { const fr = [[u, 0]]; st.set(u, 1); // a stack of frames, not recursion: a chain of any length
    while (fr.length) { const f = fr[fr.length - 1], ls = outs.get(f[0]); if (f[1] === ls.length) { fr.pop(); st.set(f[0], 2); continue; }
      const l = ls[f[1]++]; if (st.get(l[1]) === 1) continue; fwd.push(l); if (!st.has(l[1])) { st.set(l[1], 1); fr.push([l[1], 0]); } } };
  [...items.filter(id => !hasIn.has(id)), ...items].forEach(id => { if (!st.has(id)) dfs(id); });
  const rank = Object.fromEntries(items.map(id => [id, 0])), adj = new Map(items.map(id => [id, []])), deg = new Map(items.map(id => [id, 0]));
  fwd.forEach(([a, b]) => { adj.get(a).push(b); deg.set(b, deg.get(b) + 1); });
  const q = items.filter(id => deg.get(id) === 0);
  for (let h = 0; h < q.length; h++) { const a = q[h], ra = (Object.hasOwn(rank, a) ? rank[a] : 0) + 1;
    for (const b of adj.get(a)) { if (rank[b] < ra) rank[b] = ra; const d = deg.get(b) - 1; deg.set(b, d); if (!d) q.push(b); } }
  return { rank, fwd };
}
/* Group each link [a, b] under its LCA container g as [childOfGHoldingA, childOfGHoldingB]. */
function cpLinkBuckets(links, nodes, parentOf, depth) {
  const buckets = new Map();
  if (!links.length) return buckets;
  const M = nodes.length, idx = new Map();
  for (let i = 0; i < M; i++) idx.set(nodes[i], i);
  const par = new Int32Array(M), dep = new Int32Array(M);
  let maxD = 0;
  for (let i = 1; i < M; i++) {
    const p = idx.get(parentOf.get(nodes[i])), d = depth.get(nodes[i]);
    par[i] = p; dep[i] = d;
    if (d > maxD) maxD = d;
  }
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
    return buckets;
  }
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
  return buckets;
}
/* o (layout-flow.md sections 5.3, 6.3 and 7.3, section 12 step 10), from a type whose arranged view reads the flow: role(line)
   'dep' ranks nothing; anchor, the main flow's items, each the first of its column held at the main row (rowsFor's and
   untangle's anchors); zone, id -> 'first' or 'last', an item in a column before its block's flow or after it; under, id ->
   ids, an item no ranked line reaches, under the items its dependency lines join it to */
function cpPlace(pic, lines, pins, o = {}) {
  const links = lines.filter(l => !l.inner && !(o.role && o.role(l) === 'dep')).map(l => (l.kind === 'socket' ? [l.t.at, l.f.at] : [l.f.at, l.t.at]));
  const done = new Map(), seq = new Set([null]), parentOf = new Map(), depth = new Map([[null, 0]]), nodes = [null], kidsOf = new Map();
  for (const g of seq) { const hs = pic.holds(g), dg = depth.get(g) + 1; kidsOf.set(g, hs); // top down; laid out bottom up: no recursion, boxes nested to any depth
    hs.forEach(x => { if (!parentOf.has(x) && x !== null) { parentOf.set(x, g); depth.set(x, dg); nodes.push(x); } if (pic.open.has(x)) seq.add(x); }); }
  const linkBuckets = cpLinkBuckets(links, nodes, parentOf, depth), rel = new Map(), placedInLined = new Set();
  const block = g => { const items = kidsOf.get(g) || [], size = Object.create(null);
    items.forEach(x => { size[x] = pic.open.has(x) ? done.get(x) : { w: 1, h: 1 }; });
    const L = linkBuckets.get(g) || [], lined = new Set(L.flat()), linedItems = items.filter(x => lined.has(x));
    const { rank, fwd } = cpRank(linedItems, L), cols = [], hh = x => size[x].h, Z = o.zone || {};
    const zoned = linedItems.filter(x => Z[x] === 'first' || Z[x] === 'last'), zonedSet = new Set(zoned), rest = linedItems.filter(x => !zonedSet.has(x));
    if (zoned.length && rest.length) { const f = zoned.some(x => Z[x] === 'first') && rest.some(x => rank[x] === 0) ? 1 : 0;
      rest.forEach(x => { rank[x] += f; }); const last = Math.max(...rest.map(x => rank[x])) + 1; zoned.forEach(x => { rank[x] = Z[x] === 'first' ? 0 : last; }); }
    linedItems.forEach(x => (cols[rank[x]] ||= []).push(x));
    if (zoned.length) cols.splice(0, cols.length, ...cols.filter(c => c && c.length)); // a column zones emptied: none
    let anchor = null; const holds = []; if (o.anchor) { const taken = new Set(); linedItems.forEach(x => { if (!o.anchor.has(x) || taken.has(rank[x])) return; taken.add(rank[x]); (anchor ||= Object.create(null))[x] = 0; });
      // a column between two main items with none of its own holds its place on the main row (the main line runs through it)
      if (anchor) { const rs = [...taken], lo = Math.min(...rs), hi = Math.max(...rs); for (let k = lo + 1; k < hi; k++) if (!taken.has(k) && cols[k]) { const id = '\u0003' + k; holds.push(id); size[id] = { w: 1, h: 1 }; anchor[id] = 0; cols[k].push(id); } } }
    untangle(cols, fwd, hh, undefined, anchor || undefined);
    const heldSet = new Set(holds);
    if (holds.length) cols.forEach(c => { const k = c.findIndex(x => heldSet.has(x)); if (k > 0) c.unshift(...c.splice(k, 1)); }); // a held column's branch items under the main row
    const row = rowsFor(cols, fwd, hh, undefined, anchor || undefined);
    if (holds.length) cols.forEach((c, k) => { cols[k] = c.filter(x => !heldSet.has(x)); });
    if (anchor) { const low = Math.min(0, ...Object.values(row)); if (low < 0) Object.keys(row).forEach(x => { row[x] -= low; }); } // a branch above: the main row moves down
    let c0 = 0, h = 0; cols.forEach(list => { let r0 = 0, w = 0;
      list.forEach(x => { r0 = Math.max(r0, row[x] ?? 0); rel.set(x, [c0, r0]); placedInLined.add(x); r0 += size[x].h; w = Math.max(w, size[x].w); });
      c0 += w; h = Math.max(h, r0); });
    // an under item (o.under: id -> the items its dependency lines join it to) in a band under the lined columns, in the column of
    // the median of those placed here (the later of two middles), stacked when two share one
    const posIn = y => { if (y == null || !depth.has(y) || pic.open.has(y)) return null;
      let cx = 0, cy = 0, cur = y, p = parentOf.get(cur);
      while (cur != null && p !== g) { const r = rel.get(cur); if (!r) return null; cx += r[0]; cy += r[1]; cur = p; p = parentOf.get(cur); }
      if (p !== g || !placedInLined.has(cur)) return null; const r = rel.get(cur); return [cx + r[0], cy + r[1]]; };
    const near = x => (o.under && o.under[x] || []).map(posIn).filter(Boolean).map(p => p[0]).sort((a, b) => a - b);
    const band = o.under ? items.filter(x => !lined.has(x) && size[x].w === 1 && size[x].h === 1 && near(x).length) : [], atCol = Object.create(null);
    band.forEach(x => { const cs = near(x), k = cs[cs.length >> 1]; rel.set(x, [k, h + (atCol[k] = (atCol[k] ?? -1) + 1)]); });
    if (band.length) h += Math.max(...Object.values(atCol)) + 1;
    const bandSet = new Set(band), loose = items.filter(x => !lined.has(x) && !bandSet.has(x)), per = Math.max(2, c0);
    let c = 0, r = h, rh = 0; // packed by size in rows under the lined columns, a row as tall as its tallest
    loose.forEach(x => { if (c && c + size[x].w > per) { r += rh; c = 0; rh = 0; }
      rel.set(x, [c, r]); c += size[x].w; rh = Math.max(rh, size[x].h); c0 = Math.max(c0, c); });
    return { w: c0, h: r + rh }; };
  [...seq].reverse().forEach(g => done.set(g, block(g)));
  const at = Object.create(null), abs = new Map([[null, [0, 0]]]);
  for (const g of seq) { const [gx, gy] = abs.get(g);
    for (const x of kidsOf.get(g) || []) { const [dx, dy] = rel.get(x), p = [gx + dx, gy + dy];
      if (pic.open.has(x)) abs.set(x, p); else at[x] = p; } }
  const P = Object.entries(CP_OBJ(pins) ? pins : {}).filter(([id, p]) => Object.hasOwn(at, id) && Array.isArray(p) && p.length === 2 && p.every(Number.isFinite));
  if (!P.length) return at;
  // the pins settled first (pinCells, src/layout/layered.js: audit 58): none on another pin, nor on or in a box it is not in,
  // nor growing its own box over what it does not hold; a card a pin would then cover moves down, and on to a clean slot
  const up = x => { const a = []; for (let k = 0, y = pic.owner(x); y != null && k <= seq.size; k++, y = pic.owner(y)) if (pic.open.has(y)) a.push(y); return a; };
  return pinCells(at, P, up);
}
function cpGeo({ model, view, pos: pins, memo }) {
  const pic = cpPic(model, view), { I, lines } = pic, down = view.direction === 'down', present = CP_OBJ(view.present) ? view.present : {}, pos = cpPlace(pic, lines, pins);
  const at = new Map(), P = id => { if (at.has(id)) return at.get(id); const p = CP_OWN(pos, id); if (Array.isArray(p)) return p; const k = pic.open.has(id) ? pic.holds(id).map(P).filter(Boolean) : []; // a box: the mean of what it holds
    const r = k.length ? [k.reduce((a, q) => a + q[0], 0) / k.length, k.reduce((a, q) => a + q[1], 0) / k.length] : null; at.set(id, r); return r; };
  readingOrder(pic).reverse().forEach(P); // inner boxes first: no recursion, boxes nested to any depth
  const pos2 = Object.fromEntries(pic.ids.map(id => [id, P(id)]).filter(([, p]) => p));
  // each port's side (§4.2): pinned, else facing its lines' far ends outside it; a port whose only lines run to its owner's
  // owner's ports takes their side, so a delegation runs straight in, and their order: the mean place of their far ends
  const shownPorts = pic.ids.flatMap(id => cpPortsOf(I.N.get(id)).filter(p => I.P.has(p.id) && I.P.get(p.id).owner === id).map((p, k) => ({ p, owner: id, rank: k })));
  const endsByPort = new Map(), addEnd = (pid, entry) => { if (!pid) return; let a = endsByPort.get(pid); if (!a) endsByPort.set(pid, a = []); a.push(entry); };
  lines.forEach(l => { addEnd(l.f.port, [l, 'from', l.f, l.t]); addEnd(l.t.port, [l, 'to', l.t, l.f]); });
  const ends = id => endsByPort.get(id) || [];
  const far = id => ends(id).filter(([l, w, me, o]) => l.inner !== w && !I.holds(o.at, me.at)).map(([, , , o]) => o.at);
  const side = portSides(shownPorts.map(({ p, owner }) => ({ id: p.id, owner, pin: CP_OWN(CP_OWN(present, p.id), 'side'), far: far(p.id) })), pos2, down);
  const follow = Object.create(null); shownPorts.forEach(({ p }) => { if (CP_OWN(CP_OWN(present, p.id), 'side') != null || far(p.id).length) return;
    const up = ends(p.id).find(([l, w, me, o]) => o.port && I.holds(o.at, me.at)); if (up) { side[p.id] = side[up[3].port]; follow[p.id] = up[3].port; } });
  const lay = s => CP_SIDE[down ? CP_TURN[s] : s]; // a picture's side as layoutTyped takes it: laid out down, turned
  const k = id => Math.max(1, ...['out', 'in'].map(w => ends(id).filter(([l, wh]) => (l.inner === wh) === (w === 'in')).length)); // its busiest face
  const fit = portFit(shownPorts.map(({ p, owner }) => ({ id: p.id, owner, lines: k(p.id) })), side);
  const nodes = pic.ids.filter(id => !pic.open.has(id)).map(id => { const n = I.N.get(id), st = cpStereo(n), pr = CP_OWN(present, id) || {};
    const ops = CP_ARR(n.members).filter(m => CP_OBJ(m) && (m.type === 'uml.Operation' || m.type === 'uml.Property'));
    const look = n.type === 'uml.Comment' ? { shape: 'note' } : n.type === 'uml.Package' ? { shape: 'package', stereotypes: st } : n.type === 'uml.Artifact' ? { shape: 'artifact', stereotypes: st }
      : n.type === 'uml.Interface' ? (cpBall(I, view, id) ? { shape: 'ball', stereotypes: st } : { shape: 'classifier', stereotypes: ['interface', ...st], compartments: ops.length ? [{ name: 'operations', members: ops }] : [] })
        : n.type === 'uml.Class' ? { shape: 'classifier', stereotypes: st } : !n.type || n.type === 'uml.Component' ? { shape: 'component', stereotypes: st, keyword: !!CP_OWN(pr, 'keyword') }
          : { shape: 'classifier', stereotypes: [snKindWord(n.type), ...st] }; // another kind: a classifier with its kind's keyword, as it is named (audit 15)
    const d = { id, label: n.type === 'uml.Comment' ? cpName(n) : pic.name(id), ...(n.type !== 'uml.Comment' && pic.via(id).length ? { reads: pic.via(id) } : {}), type: n.type || 'uml.Component', kind: 'file', ...look, aria: cpNodeName(model, view, pic, id), col: (P(id) || [0, 0])[0], row: (P(id) || [0, 0])[1] };
    // a ball is laid out as its circle, so the router ends its lines level with the circle's centre; its name hangs under it in
    // the row gap. ponytail: the layout keeps no room for the name, which a line passing under the ball may cross (§17)
    const s = SHAPE[d.shape].size(d), f = CP_OWN(fit, id); return { ...d, w: Math.max(s.w, f ? f.w : 0), h: d.shape === 'ball' ? 16 : Math.max(s.h, f ? f.h : 0) }; });
  // a box whose ports have lines, or that holds one that does, takes 48 px of padding (§7)
  const lined = new Set(shownPorts.filter(({ p }) => ends(p.id).length).map(x => x.owner));
  const pad = new Set(); lined.forEach(x => { if (pic.open.has(x)) for (let p = x, m = 0; p != null && m <= pic.boxes.length && !pad.has(p); m++, p = pic.owner(p)) pad.add(p); }); // marked up once: nesting to any depth
  const boxes = pic.boxes.map(b => ({ ...b, ...(pad.has(b.id) ? { pad: 48 } : {}) }));
  const ball = (l, w) => { const me = w === 'from' ? l.f : l.t, o = w === 'from' ? l.t : l.f; if (me.port || !cpBall(I, view, me.at)) return {};
    const a = P(me.at) || [0, 0], b = P(o.at) || [0, 0]; // a ball's line on its left or right by the rank ([col, row] holds it first either way) (§9.2); laid out down, a line from
    // before it comes in above and one from after it on the side it comes from, so none crosses the name under the circle
    return { [w + 'Side']: !down ? CP_SIDE[b[0] > a[0] ? 'R' : 'L'] : b[0] < a[0] ? 'left' : lay(b[1] > a[1] ? 'R' : 'L') }; };
  const end = (l, w) => { const me = w === 'from' ? l.f : l.t; if (!me.port) return ball(l, w); const s = side[me.port];
    return { [w + 'Port']: me.port, [w + 'Side']: lay(l.inner === w ? CP_OPP[s] : s) }; };
  const along = id => { const a = (side[id] === 'L' || side[id] === 'R') !== down ? 1 : 0, f = far(id).map(P).filter(Boolean); return f.length ? f.reduce((t, q) => t + q[a], 0) / f.length : 0; };
  const portRank = new Map(shownPorts.map(x => [x.p.id, x.rank]));
  const rank = id => (follow[id] ? along(follow[id]) : portRank.get(id));
  const edges = lines.map(l => { const label = cpLabel(l), r = [l.f.port, l.t.port].map(x => (x ? rank(x) : null));
    return { id: l.e.id, _id: l.e.id, type: l.e.type, from: l.f.at, to: l.t.at, ...end(l, 'from'), ...end(l, 'to'), ...(l.inner ? { inner: l.inner } : {}),
      ...(l.f.port || l.t.port ? { portRank: l.f.port && l.t.port ? r : r[l.f.port ? 0 : 1] } : {}), label: label || undefined, ...(label ? { cut: 280 } : {}),
      end: CP_LOOK[l.kind][0], aria: cpLineName(pic, l), ...(CP_OBJ(l.e.style) || typeof l.e.style === 'string' ? { style: l.e.style } : {}) }; });
  // a view of up to 20 cards and boxes takes the side swap (layoutPass, audit 70), judged by check() (layoutTyped): a ring of three
  // components with a leaf took its return line round the side the leaf's line leaves by, and crossed it (audit 81)
  const run = ns => placeTabs(layoutTyped({ nodes: ns, edges, ...(boxes.length ? { containers: boxes } : {}), direction: down ? 'down' : 'right', gap: 48, rgap: 56, labelGaps: true, repair: false, reroute: false, shutBoxes: 2, ...(ns.length + boxes.length <= 20 ? { sideSwap: true } : {}) }, memo));
  // on a copy (stage 4 §2.4): every port as a node, and its name; a node that could not hold a port with no line grows and is laid
  // out once more while one is still held (portRoom, audit 52; portsHeld, audit 53). ponytail: that view lays out more than once each time, as its memo holds the last layout's key
  const ports = shownPorts.map(({ p, owner }) => ({ id: p.id, owner, side: side[p.id], label: cpName(p), valueType: cpProps(p).valueType, stereotypes: cpStereo(p), aria: cpNodeName(model, view, pic, p.id) }));
  const { d } = portsHeld(nodes, run(nodes), run, ports);
  // a slot after each element (src/typed/edit.js): the palette's add hears the selection through it (cpAdd, at.sel)
  const slots = Object.values(d.byId).map((n, index) => ({ index, x: n.x, y: n.y, after: n.id }));
  return { ...d, slots, legend: cpLegend(new Set(lines.map(l => l.kind))), order: cpOrder(pic) };
}

/* ---- validators (§10.1). Each problem: { level, rule, path, message, ids }. With a view, the lines and elements it shows ---- */
const CP_RULES = {
  ...STRUCT_RULES,
  'provided-ends': 'a realization runs from a component, a class or a port to an interface',
  'required-ends': 'a usage from a component or a port runs to an interface (another is drawn as «use»)',
  'ball-interface': 'a view draws only an interface as a ball',
  'present-values': SN_PRESENT_RULE,
  'delegation-ends': 'a delegation joins a component\'s port with a component or port inside it, at any depth',
  'assembly-ends': 'an assembly joins two components or their ports, neither inside the other',
  'component-realization-ends': 'a component realization runs from a class or a component to a component',
  'component-owner': 'a component\'s owner is a component or a package',
  multiplicity: RULES.multiplicity, // an interface box's attribute's, as the class view's (audit 45)
  'line-inside': 'a line between a box and something it holds, with no port at the box\'s end, is not drawn (a connector: delegation-ends, assembly-ends)',
  'comment-link': 'a comment link the view draws has a comment at one end',
};
// a connector's ends as delegation-ends or assembly-ends asks them (by its kind, an assembly without one): within(a, b), is a's
// component inside b's, given so that a move can be judged before it is made (cpBlocks)
function cpEndsOk(I, e, within) {
  const comp = id => I.ty(id) === 'uml.Component', two = comp(e.from) && comp(e.to) && I.comp(e.from) !== I.comp(e.to);
  if (cpProps(e).kind === 'delegation') return two && (within(e.to, e.from) ? I.P.has(e.from) : within(e.from, e.to) && I.P.has(e.to));
  return two && !within(e.from, e.to) && !within(e.to, e.from);
}
const cpCtx = umlPassMemo(model => {
  const safeM = CP_OBJ(model) ? model : {}, nodes = CP_ARR(safeM.nodes), edges = CP_ARR(safeM.edges);
  const I = cpIndex(safeM), ownIdx = ownIndex(safeM), taken = new Set(), viewIdx = new Map();
  const nodeRecById = new Map();
  nodes.forEach((n, i) => {
    if (!CP_OBJ(n)) return;
    if (n.id != null) taken.add(n.id);
    if (typeof n.id === 'string' && !nodeRecById.has(n.id)) nodeRecById.set(n.id, { n, i });
  });
  const E = new Map(), modelEdgePath = new Map(), modelEdges = [], edgeById = new Map(), edgeByEnd = new Map(), cpEdgesByComp = new Map();
  edges.forEach((e, i) => {
    if (!CP_OBJ(e)) return;
    if (e.id != null) taken.add(e.id);
    const path = `edges[${i}]`;
    if (!modelEdgePath.has(e)) modelEdgePath.set(e, path);
    const isStrId = typeof e.id === 'string';
    if (isStrId && !E.has(e.id)) {
      E.set(e.id, e);
      if (CP_LINES.includes(e.type)) {
        const fromComp = I.comp(e.from), toComp = I.comp(e.to);
        let arr = cpEdgesByComp.get(fromComp); if (!arr) cpEdgesByComp.set(fromComp, arr = []);
        arr.push({ e, toComp, ord: i });
      }
    }
    const rec = { e, path, ord: i };
    modelEdges.push(rec);
    if (isStrId && !edgeById.has(e.id)) edgeById.set(e.id, rec);
    if (!isGone(e)) {
      const fc = I.comp(e.from), tc = I.comp(e.to);
      let a = edgeByEnd.get(fc); if (!a) edgeByEnd.set(fc, a = []); a.push(rec);
      if (tc !== fc) { let b = edgeByEnd.get(tc); if (!b) edgeByEnd.set(tc, b = []); b.push(rec); }
    }
  });
  CP_ARR(safeM.views).forEach((v, i) => { if (CP_OBJ(v) && !viewIdx.has(v)) viewIdx.set(v, i); });
  const liveN = new Map(), liveP = new Map();
  for (const [id, n] of I.N) if (!isGone(n)) liveN.set(id, n);
  for (const [id, r] of I.P) if (!isGone(r.x) && liveN.has(r.owner)) liveP.set(id, r);
  const liveComp = id => (liveP.has(id) ? liveP.get(id).owner : id);
  const liveI = { N: liveN, P: liveP, holds: treeHolds(liveN), comp: liveComp, ty: id => { const n = liveN.get(liveComp(id)); return n && !n.type ? 'uml.Component' : (n || {}).type; } };
  const liveWithin = (a, b) => liveI.holds(liveI.comp(b), liveI.comp(a));
  const badCompOwners = [], badCompById = new Map();
  nodes.forEach((n, i) => {
    if (!CP_OBJ(n) || isGone(n) || drawnKind(CP_TYPE, n) !== 'uml.Component' || n.parent == null || !liveN.has(n.parent)) return;
    // an element or owner of no type is drawn as a component (CP_BOX), so judged as one (audit 33); the kind in words, "an artifact" (audit 31: "a undefined", "a Artifact")
    const p = liveN.get(n.parent);
    if (!['uml.Component', 'uml.Package'].includes(drawnKind(CP_TYPE, p))) {
      const rec = { i, n, p };
      badCompOwners.push(rec);
      let arr = badCompById.get(n.id); if (!arr) badCompById.set(n.id, arr = []);
      arr.push(rec);
    }
  });
  return { I, ownIdx, taken, viewIdx, nodeRecById, E, modelEdgePath, modelEdges, edgeById, edgeByEnd, cpEdgesByComp, liveN, liveP, liveI, liveWithin, badCompOwners, badCompById };
});
function cpProblems(model, view) {
  const ctx = cpCtx(model, view, 0), I = ctx.I, liveI = ctx.liveI, out = [...structProblems(model, view)], say = (level, rule, path, ids, msg) => out.push({ level, rule, path, ids: ids.filter(x => x != null), message: `${rule}: ${msg}` });
  const shown = view ? new Set(CP_ARR(view.nodeIds).filter(id => !ovGone(view, id))) : null, seen = id => !view || shown.has(I.comp(id));
  const listed = view && Array.isArray(view.edges) ? new Set(view.edges.map(x => (CP_OBJ(x) ? x.id : x))) : null;
  const q = id => JSON.stringify(I.name(id));
  let ownerHits = ctx.badCompOwners;
  if (shown) {
    ownerHits = [];
    const seenIdx = new Set();
    for (const id of shown) {
      const arr = ctx.badCompById.get(id);
      if (arr) for (const rec of arr) if (!seenIdx.has(rec.i)) { seenIdx.add(rec.i); ownerHits.push(rec); }
    }
    if (ownerHits.length > 1) ownerHits.sort((a, b) => a.i - b.i);
  }
  for (const { i, n, p } of ownerHits) say('warning', 'component-owner', `nodes[${i}].parent`, [n.id, p.id], `${q(n.id)} is owned by ${q(p.id)}, ${aKind(CP_TYPE, p)}: a component's owner is a component or a package`);

  const checkEdge = (e, path) => {
    const ends = [e.id, e.from, e.to], from = liveI.P.has(e.from) ? 'port' : liveI.ty(e.from), kind = cpProps(e).kind === 'delegation' ? 'delegation' : 'assembly'; // drawn as an assembly without one (cpKind)
    if (e.type === 'uml.InterfaceRealization' && (!['uml.Component', 'uml.Class', 'port'].includes(from) || liveI.P.has(e.to) || liveI.ty(e.to) !== 'uml.Interface'))
      say('error', 'provided-ends', path, ends, `${e.id} runs from ${q(e.from)} to ${q(e.to)}: a realization runs from a component, a class or a port to an interface`);
    if (e.type === 'uml.Usage' && e.to != null && (from === 'port' || from === 'uml.Component') && (liveI.P.has(e.to) || liveI.ty(e.to) !== 'uml.Interface'))
      say('warning', 'required-ends', path, ends, `${e.id} runs from ${q(e.from)} to ${q(e.to)}, not an interface: it is drawn as «use»`);
    if (e.type === 'uml.Connector' && kind === 'delegation' && !cpEndsOk(liveI, e, ctx.liveWithin))
      say('error', 'delegation-ends', path, ends, `${e.id} joins ${q(e.from)} and ${q(e.to)}: a delegation joins a component's port with a component or port inside it`);
    if (e.type === 'uml.Connector' && kind === 'assembly' && !cpEndsOk(liveI, e, ctx.liveWithin))
      say('error', 'assembly-ends', path, ends, `${e.id} joins ${q(e.from)} and ${q(e.to)}: an assembly joins two components or their ports, neither inside the other`);
    if (e.type === 'uml.ComponentRealization' && (liveI.P.has(e.from) || liveI.P.has(e.to) || !['uml.Class', 'uml.Component'].includes(liveI.ty(e.from)) || liveI.ty(e.to) !== 'uml.Component'))
      say('error', 'component-realization-ends', path, ends, `${e.id} runs from ${q(e.from)} to ${q(e.to)}: a component realization runs from a class or a component to a component`);
  };
  const vi = CP_OBJ(view) && ctx.viewIdx.has(view) ? ctx.viewIdx.get(view) : -1;
  const viewOwnPath = new Map();
  if (vi >= 0) {
    const viewTaken = new Set(), baseLen = ctx.modelEdges.length;
    const candidates = [], seenOrd = new Set();
    if (listed) {
      CP_ARR(view.edges).forEach((raw, j) => {
        if (typeof raw === 'string') {
          const rec = ctx.edgeById.get(raw);
          if (rec && !isGone(rec.e) && !seenOrd.has(rec.ord) && (seen(rec.e.from) || seen(rec.e.to))) { seenOrd.add(rec.ord); candidates.push(rec); }
        } else if (CP_OBJ(raw)) {
          if (typeof raw.id === 'string' && !ctx.taken.has(raw.id) && !viewTaken.has(raw.id) && String(raw.type || '').startsWith('uml.')) {
            viewTaken.add(raw.id);
            const path = `views[${vi}].edges[${j}]`;
            if (!viewOwnPath.has(raw)) viewOwnPath.set(raw, [path, baseLen + j]);
            if (!isGone(raw) && (seen(raw.from) || seen(raw.to))) candidates.push({ e: raw, path, ord: baseLen + j });
          } else {
            const rec = typeof raw.id === 'string' ? ctx.edgeById.get(raw.id) : null;
            if (rec && rec.e === raw && !isGone(raw) && !seenOrd.has(rec.ord) && (seen(raw.from) || seen(raw.to))) { seenOrd.add(rec.ord); candidates.push(rec); }
          }
        }
      });
    } else {
      for (const c of shown) {
        const arr = ctx.edgeByEnd.get(c);
        if (arr) for (const rec of arr) if (!seenOrd.has(rec.ord)) { seenOrd.add(rec.ord); candidates.push(rec); }
      }
      CP_ARR(view.edges).forEach((e, j) => {
        if (CP_OBJ(e) && typeof e.id === 'string' && !ctx.taken.has(e.id) && !viewTaken.has(e.id) && String(e.type || '').startsWith('uml.')) {
          viewTaken.add(e.id);
          const path = `views[${vi}].edges[${j}]`;
          if (!viewOwnPath.has(e)) viewOwnPath.set(e, [path, baseLen + j]);
          if (!isGone(e) && (seen(e.from) || seen(e.to))) candidates.push({ e, path, ord: baseLen + j });
        }
      });
    }
    if (candidates.length > 1) candidates.sort((a, b) => a.ord - b.ord);
    for (const { e, path } of candidates) checkEdge(e, path);
  } else {
    for (const { e, path } of ctx.modelEdges) if (!isGone(e)) checkEdge(e, path);
  }
  if (view) { const pic = cpPic(model, view, ctx), nodeRecs = [], seenN = new Set();
    // what the view draws as text, each said when it is not, as the class view says it (audit 42): a drawn port's type, and an
    // interface box's operations and attributes (none as a ball), a type, a default, a return type and the parameters
    for (const id of pic.ids) {
      if (seenN.has(id) || ovGone(view, id)) continue;
      seenN.add(id);
      const r = ctx.nodeRecById.get(id);
      if (r && !isGone(r.n)) nodeRecs.push(r);
    }
    if (nodeRecs.length > 1) nodeRecs.sort((a, b) => a.i - b.i);
    for (const { n, i } of nodeRecs) {
      const box = n.type === 'uml.Interface' && !cpBall(I, view, n.id);
      CP_ARR(n.members).forEach((m, j) => { if (!CP_OBJ(m) || isGone(m)) return; const at = `nodes[${i}].members[${j}]`;
        if (m.type === 'uml.Port' && (I.P.get(m.id) || {}).owner === n.id) out.push(...propTextProblems(m, at, ['valueType']));
        else if (box && (m.type === 'uml.Operation' || m.type === 'uml.Property')) { out.push(...propTextProblems(m, at, ['valueType', 'default', 'returnType']), ...paramTextProblems(m, at));
          // and the multiplicity it draws, `[1..*]`, judged as the class view judges it (audit 45)
          const t = CP_OBJ(m.props) ? m.props.multiplicity : null, p = CP_HAS(t) && multProblem(String(t), `${at}.props.multiplicity`, [m.id], `${q(n.id)}.${m.label}`); if (p) out.push(p); } }); }
    pic.inside.forEach(({ e, from, to }) => { if (!lineRemoved(view, e) && e.type !== 'uml.Connector') out.push(lineInside(view, vi, e, from, to, q)); });
    Object.entries(CP_OBJ(view.present) ? view.present : {}).forEach(([id, p]) => { if (CP_OWN(p, 'as') === 'ball' && (ctx.liveN.get(id) || {}).type !== 'uml.Interface')
      say('warning', 'ball-interface', `views[${vi}].present`, [id], `${q(id)} is not an interface: view ${jsonText(view.id)} does not draw it as a ball`);
    // a value the view reads only as written, misspelled or in another case: ignored, so said (audit 47)
    const as = CP_OWN(p, 'as'); if (as != null && as !== 'ball') say('warning', 'present-values', `views[${vi}].present.${id}.as`, [id], `${q(id)}'s as ${jsonText(as)} is not ball: ignored`);
    if (ctx.liveP.has(id)) { const w = sideProblem(CP_OWN(p, 'side'), `views[${vi}].present.${id}.side`, id, q(id)); if (w) out.push(w); } });
    // a comment link with no comment at either end, of the lines this view draws (connect refuses one), a warning (audit 64)
    const drawnCL = [], seenCL = new Set();
    for (const l of pic.lines) {
      if (seenCL.has(l.e) || lineRemoved(view, l.e)) continue;
      seenCL.add(l.e);
      const mp = ctx.modelEdgePath.get(l.e);
      if (mp !== undefined) drawnCL.push([l.e, mp, ctx.edgeById.get(l.e.id)?.ord ?? 0]);
      else { const own = viewOwnPath.get(l.e); if (own) drawnCL.push([l.e, own[0], own[1]]); }
    }
    if (drawnCL.length > 1) drawnCL.sort((a, b) => a[2] - b[2]);
    if (drawnCL.length) out.push(...commentLinkProblems(drawnCL, liveI.ty, q)); }
  return out;
}

/* ---- describe(): the view in sentences, each element by its accessible name in reading order, then each line ---- */
function cpDescribe(model, viewId) {
  const v = CP_ARR(model && model.views).find(x => CP_OBJ(x) && x.id === viewId); if (!v) throw new Error(`umlimator: no view ${jsonText(viewId)}`);
  const pic = cpPic(model, v), by = new Map(pic.lines.map(l => [l.e.id, l]));
  return [`${labelOr(v.title, v.id)}: a component diagram of ${cpPlural(pic.ids.length, 'element')} and ${cpPlural(pic.lines.length, 'line')}.`,
    ...cpOrder(pic).map(id => (by.has(id) ? cpLineName(pic, by.get(id)) : cpNodeName(model, v, pic, id)) + '.')].join('\n');
}

/* ---- editing (§12) ---- */
const cpNewId = (model, base) => { const used = new Set(); usedIds(model, used);
  let k = 1; while (used.has(base + k)) k++; return base + k; };
// a port's row: `name` or `name : Type`
const cpPortText = t => { const s = String(t ?? ''), k = s.indexOf(':'), [name, type] = (k < 0 ? [s] : [s.slice(0, k), s.slice(k + 1)]).map(x => x.trim()); return name ? { label: name, valueType: type || undefined } : { error: 'A port has a name: name or name : Type' }; };
const cpPortPrint = m => `${m.label ?? ''}${CP_HAS(cpProps(m).valueType) ? ' : ' + cpProps(m).valueType : ''}`;
// connect: a connector between a port (or component) and one inside its owner is a delegation, else an assembly
function cpConnect(model, view, from, to, at, line) {
  if (!CP_OBJ(line)) return null;
  if (line.type === 'uml.CommentLink') return commentConnect(model, view, from, to, line); // from the comment (audit 45)
  const I = cpIndex(model), within = (a, b) => I.holds(I.comp(b), I.comp(a)), t = line.type, port = id => I.P.has(id);
  // a realization, a component realization or a manifestation the rules call an error is refused, said in the rule's words; a
  // manifestation drawn from the component to its artifact is added from the artifact, as the deployment view's (audit 20)
  if (t === 'uml.InterfaceRealization' && (!['uml.Component', 'uml.Class'].includes(I.ty(from)) || port(to) || I.ty(to) !== 'uml.Interface'))
    return { error: 'A realization runs from a component, a class or a port to an interface' };
  if (t === 'uml.ComponentRealization' && (port(from) || port(to) || !['uml.Class', 'uml.Component'].includes(I.ty(from)) || I.ty(to) !== 'uml.Component'))
    return { error: 'A component realization runs from a class or a component to a component' };
  if (t === 'uml.Manifestation') { const art = id => !port(id) && SN_ARTIFACTS.includes(I.ty(id));
    if (!art(from) && art(to) && !port(from) && I.ty(from) === 'uml.Component') return [{ op: 'add', element: { id: cpNewId(model, 'manifestation'), type: t, from: to, to: from }, view: view.id }];
    if (!art(from)) return { error: 'A manifestation runs from an artifact' }; }
  if (I.comp(from) === I.comp(to) && (t === 'uml.Connector' || port(from) || port(to)))
    return { error: t === 'uml.Connector' ? 'A connector joins two elements' : 'A line through a port joins two elements: it cannot join an element to its own port or two ports of one element' };
  if (t !== 'uml.Connector') return null;
  const kind = within(from, to) || within(to, from) ? 'delegation' : 'assembly';
  // an end that is no component nor a component's port (an interface, an artifact): assembly-ends or delegation-ends at once (audit 19)
  if (I.ty(from) !== 'uml.Component' || I.ty(to) !== 'uml.Component') return { error: `${kind === 'delegation' ? 'A delegation' : 'An assembly'} joins two components or their ports` };
  if (kind === 'delegation' && !I.P.has(within(to, from) ? from : to)) return { error: 'Delegate from a port of the box' }; // drawn only from its port (cpPic)
  return [{ op: 'add', element: { id: cpNewId(model, 'connector'), type: 'uml.Connector', from, to, props: { kind } }, view: view.id }];
}
// a port dropped, or Alt + arrows on it: its side, as present.<port>.side (§4.5); an arrow names the side it goes to, so every
// side a drag reaches is reached by keyboard (audit 64: Alt + Up or Down on a left port was refused); the side it is on, said
function cpMoveTo(model, view, id, at) {
  const I = cpIndex(model); if (!I.P.has(id) || !CP_OBJ(at)) return null;
  const g = CP_OBJ(at.geo) ? at.geo : {}, me = CP_OWN(g.byId, id), o = CP_OWN(g.byId, I.P.get(id).owner) || CP_ARR(g.families).find(f => f.id === I.P.get(id).owner);
  let s = null;
  if (Array.isArray(at.by)) { const [dx, dy] = at.by;
    s = dx < 0 ? 'L' : dx > 0 ? 'R' : dy < 0 ? 'T' : dy > 0 ? 'B' : null;
    if (me && s && s === me.side) return { commands: [], say: `The port is on its owner's ${CP_SIDE[s]} side already: its order along the side follows its lines` }; }
  else if (Array.isArray(at.pt) && o) { const [x, y] = at.pt, d = { L: Math.abs(x - o.x), R: Math.abs(x - o.x - o.w), T: Math.abs(y - o.y), B: Math.abs(y - o.y - o.h) };
    s = Object.keys(d).reduce((a, b) => (d[b] < d[a] ? b : a)); }
  return s ? [{ op: 'set', view: view.id, path: ['present', id, 'side'], value: CP_SIDE[s] }] : null;
}
// the palette: a port into the selected component; an interface as a ball or a rectangle, picked
function cpAdd(model, view, entry, label, at) {
  const I = cpIndex(model), sel = CP_ARR(at && at.sel).map(id => (I.P.has(id) ? I.P.get(id).owner : id)).find(id => ['uml.Component', 'uml.Class'].includes(drawnKind(CP_TYPE, I.N.get(id)))); // an element of no type too: drawn as a component (audit 30)
  if (entry.type === 'uml.Port') { if (!sel) return { error: 'Select a component to add a port to' };
    const r = String(label ?? '').trim() ? cpPortText(label) : {}; if (r.error) return r; // `name : Type`, as the panel's row and F2 read it (audit 18)
    // on a class, a name another member holds: refused in member-names' words, as the composite view refuses it (audit 43)
    const no = memberClash(cpClashOwner(I.N.get(sel)), {}, { type: 'uml.Port', label: r.label }); if (no) return no;
    return [{ op: 'add', element: { id: cpNewId(model, 'port'), type: 'uml.Port', ...(r.label ? { label: r.label } : {}), ...(r.valueType ? { props: { valueType: r.valueType } } : {}) }, owner: sel }]; }
  const clash = classAdd(model, view, entry, label, at); if (clash) return clash;
  if (entry.type !== 'uml.Interface') return null;
  const id = cpNewId(model, 'interface'), add = { op: 'add', element: { id, type: 'uml.Interface', ...(label ? { label } : {}) }, view: view.id };
  return { pick: ['Ball', 'Rectangle'], then: i => (i === 0 ? [add, { op: 'set', view: view.id, path: ['present', id, 'as'], value: 'ball' }] : [add]) };
}
// the panel's member rows on a component: a port, `name` or `name : Type` (§12.1). A class has no rows here (member.holds): its ports come from the palette
function cpMember(model, view, owner, id, text) {
  const I = cpIndex(model); if (drawnKind(CP_TYPE, I.N.get(owner)) !== 'uml.Component') return null; // and one of no type, drawn as one (audit 30)
  if (id != null && !I.P.has(id)) return null; // an operation or attribute row: member.edit's (memberEdit)
  const r = cpPortText(text); if (r.error) return r;
  if (id == null) return [{ op: 'add', element: { id: cpNewId(model, 'port'), type: 'uml.Port', label: r.label, ...(r.valueType ? { props: { valueType: r.valueType } } : {}) }, owner }];
  return [{ op: 'set', id, path: 'label', value: r.label }, { op: 'set', id, path: 'props.valueType', value: r.valueType }];
}
// rename: F2 on a port reads `name` or `name : Type`, a name alone keeping its type (F2 opens on the name; audit 16); a line, its label
const cpLineRename = lineRename((e, model, view) => cpLabel({ e, kind: cpKind(cpIndex(model), view, e) }));
function cpRename(model, view, id, text) {
  const I = cpIndex(model), q = I.P.get(id); if (!q) return classClash(model, view, id, text) ?? classMemberClash(model, view, id, text) ?? cpLineRename(model, view, id, text);
  const r = cpPortText(text); if (r.error) return r;
  const no = memberClash(cpClashOwner(I.N.get(q.owner)), q.x, { type: 'uml.Port', label: r.label, props: q.x.props }); if (no) return no; // a class's port: as the composite view (audit 43)
  return [['label', q.x.label, r.label], ['props.valueType', cpProps(q.x).valueType, String(text).includes(':') ? r.valueType : cpProps(q.x).valueType]]
    .filter(([, a, b]) => (a ?? undefined) !== b).map(([path, , value]) => ({ op: 'set', id, path, value }));
}
// Name field on a classifier's port: guard against member-names duplicates just like cpRename (F2)
function cpField(model, view, id, path, value) {
  if ((Array.isArray(path) ? path.join('.') : String(path)) === 'label') {
    const I = cpIndex(model), q = I.P.get(id);
    if (q) {
      const label = typeof value === 'string' ? value.trim() : value;
      return memberClash(cpClashOwner(I.N.get(q.owner)), q.x, { type: 'uml.Port', label, props: q.x.props });
    }
  }
  return classNameField(model, view, id, path, value);
}
// B on an interface: a ball, or back to a rectangle (S11)
function cpKey(model, view, ids, key) {
  if (key !== 'b' && key !== 'B') return null;
  const I = cpIndex(model), its = ids.filter(id => (I.N.get(id) || {}).type === 'uml.Interface'); if (!its.length) return null;
  return its.map(id => ({ op: 'set', view: view.id, path: ['present', id, 'as'], value: cpBall(I, view, id) ? undefined : 'ball' }));
}
// Delete on a port: a member is not hidden, it is deleted from the model, as said (§12.2, S20)
// the rest of a mixed selection as the canvas's default (src/canvas/edit.js): hidden, or deleted when it lives in this view only
function cpRemove(model, view, ids, fromModel) {
  // the ports of the view's own components too (remove gets the model as it is: registry.js), audit 24
  const V = CP_OBJ(view) ? view : CP_ARR(model && model.views).find(w => CP_OBJ(w) && w.id === view);
  if (!V && !fromModel) return null;
  const Vo = V || {}, uniq = [...new Set(CP_ARR(ids))];
  const I = cpIndex(ownNodes(model, Vo).model), ps = uniq.filter(id => I.P.has(id)); if (!ps.length) return null;
  const modelIds = new Set(), own = new Set(), allEls = new Map();
  const putEl = (x0, kind0, ownerId0, isOwn) => {
    for (const q = [[x0, kind0, ownerId0]], seen = new Set(); q.length;) {
      const [x, kind, ownerId] = q.pop();
      if (!CP_OBJ(x) || typeof x.id !== 'string' || seen.has(x)) continue;
      seen.add(x);
      if (isOwn) { if (!modelIds.has(x.id)) own.add(x.id); } else modelIds.add(x.id);
      if (!allEls.has(x.id)) allEls.set(x.id, { x, kind, ownerId });
      for (const y of CP_ARR(x.members)) q.push([y, 'member', x.id]);
    }
  };
  CP_ARR(model && model.nodes).forEach(n => putEl(n, 'node', null, false));
  CP_ARR(model && model.edges).forEach(e => putEl(e, 'edge', null, false));
  CP_ARR(Vo.nodes).forEach(n => putEl(n, 'node', null, true));
  CP_ARR(Vo.edges).forEach(e => putEl(e, 'edge', null, true));
  const lines = new Map(CP_ARR(model && model.edges).filter(CP_OBJ).map(e => [e.id, e]));
  // full cascade closure for deleted ports and view-own elements: lines at a deleted port, member, or held child go with it
  const gone = new Set([...ps, ...uniq.filter(id => !I.P.has(id) && (fromModel || own.has(id)))]);
  const dig = (x, p) => p.split('.').reduce((o, k) => (CP_OBJ(o) ? o[k] : undefined), x);
  for (let more = true; more;) {
    more = false;
    for (const [id, o] of allEls) {
      if (gone.has(id)) continue;
      const x = o.x;
      if ((o.ownerId != null && gone.has(o.ownerId))
        || (x.parent != null && gone.has(x.parent) && (!own.has(x.parent) || own.has(id)))
        || (o.kind === 'edge' && (gone.has(x.from) || gone.has(x.to)))
        || Object.entries(propRefs(x.type)).some(([p, how]) => {
          const val = dig(x, p);
          return (/\bcascade\b/.test(how) && [].concat(val).some(k => gone.has(k)))
            || (/\bempties\b/.test(how) && Array.isArray(val) && val.length && val.every(k => gone.has(k)));
        })) {
        gone.add(id); more = true;
      }
    }
  }
  const dels = [...ps], hides = [], kept = [];
  let more = 0;
  for (const id of uniq) {
    if (I.P.has(id)) continue;
    if (fromModel || own.has(id)) { dels.push(id); more++; }
    else if (gone.has(id)) continue; // cascaded model edge: already deleted by a port or view-own node, never hidden or said kept
    else if (!lines.has(id) || Array.isArray(Vo.edges)) hides.push({ op: 'hide', id, view: Vo.id });
    else kept.push(cpName(lines.get(id)));
  }
  return { commands: [...hides, ...dels.map(id => ({ op: 'delete', id }))],
    say: `Deleted ${ps.length === 1 ? 'port ' + cpName(I.P.get(ps[0]).x) : cpPlural(ps.length, 'port')} from the model${fromModel ? '' : ': a port is not hidden from a view'}${more ? `, and ${cpPlural(more, 'other element')}` : ''}${hides.length ? `; hid ${cpPlural(hides.length, 'element')}` : ''}${kept.length ? `; not the ${kept.length === 1 ? 'line' : 'lines'} ${kept.join(', ')}: this view shows every line between its cards, and Shift + Delete deletes ${kept.length === 1 ? 'it' : 'them'}` : ''}` };
}
// the Owner field: a component's components and packages; an interface's, an artifact's or a comment's packages. An element of
// no type is a component here, as drawn, owned and a box for one (audit 31)
function cpOwners(model, x, view) {
  if (!CP_OBJ(x) || x.from != null || !['uml.Component', 'uml.Interface', 'uml.Artifact', 'uml.Package', 'uml.Comment'].includes(cpKindOf(x))) return null;
  const kinds = cpKindOf(x) === 'uml.Component' ? ['uml.Component', 'uml.Package'] : ['uml.Package'];
  const I = cpIndex(model); // not itself nor what it holds: apply() refuses a move inside itself
  // nor one a connector of it would then break (cpBlocks, audit 76), nor one holding a classifier or package of its name (the
  // class view's clashes: classifier-names, package-names, audit 78)
  const B = cpBlocks(model, x.id), C = clashes(model, view, x.id);
  return CP_ARR(model.nodes).filter(n => CP_OBJ(n) && kinds.includes(cpKindOf(n)) && n.id !== x.id && !I.holds(x.id, n.id) && B(n.id) == null && !C(n.id)).map(n => ({ id: n.id, label: cpName(n) }));
}
// what blocks a new owner for id (null: none): the first connector (the model's, or any view's own: the owner is the model's)
// at id, what it holds or their ports, whose ends delegation-ends or assembly-ends accepts now and would not once id is in
// parent: an assembly then joining a component and one inside it, a delegation no longer from a box to what it holds (audit 76)
function cpBlocks(model, id) {
  const I = cpIndex(model), mine = c => c === id || I.holds(id, c), now = (a, b) => I.holds(I.comp(b), I.comp(a));
  const L = modelLines(model).filter(e => CP_OBJ(e) && e.type === 'uml.Connector' && mine(I.comp(e.from)) !== mine(I.comp(e.to)) && cpEndsOk(I, e, now));
  return parent => {
    if (parent === id || I.holds(id, parent)) return null; // inside itself: apply() refuses it
    const inUp = b => parent != null && (b === parent || I.holds(b, parent));
    return L.find(e => !cpEndsOk(I, e, (a, b) => {
      const ca = I.comp(a), cb = I.comp(b);
      return mine(ca) === mine(cb) ? I.holds(cb, ca) : mine(ca) && inUp(cb);
    })) || null;
  };
}
// owner: the Owner field's choice, and a drop into a box (src/typed/edit.js asks it where moveTo, for a port alone, gives
// null), refused where a connector would break, in its rule's words (audit 76), or where the owner holds a classifier or package
// of its name, as the class view refuses it (clashes, audit 78); else the default reparent
function cpOwner(model, view, id, parent) {
  const d = defOwner(model, view, id, parent); if (d) return d;
  if (parent != null) {
    const I = cpIndex(model), x = I.N.get(id), p = I.N.get(parent);
    if (!x) return I.P.has(id) ? { error: 'A port cannot be moved to another box' } : null;
    if (!p) return { error: `No owner ${jsonText(parent)}` };
    if (!((x.type === 'uml.Stereotype' || x.type === 'uml.MetaclassReference') && p.type === 'uml.Profile')) {
      const kx = cpKindOf(x), kp = cpKindOf(p);
      if (kx === 'uml.Component') {
        if (!['uml.Component', 'uml.Package'].includes(kp)) {
          return { error: `component-owner: ${JSON.stringify(cpName(x))} cannot be owned by ${JSON.stringify(cpName(p))}, ${aKind(CP_TYPE, p)}: a component's owner is a component or a package` };
        }
      } else if (p.type !== 'uml.Package') {
        return { error: `${JSON.stringify(cpName(x))} cannot be owned by ${JSON.stringify(cpName(p))}, ${aKind(CP_TYPE, p)}: its owner is a package` };
      }
    }
  }
  const e = cpBlocks(model, id)(parent);
  if (!e) { const c = clashes(model, view, id)(parent); return c ? { error: c } : null; }
  return { error: cpProps(e).kind === 'delegation' ? 'A delegation joins a component\'s port with a component or port inside it' : 'An assembly joins two components or their ports, neither inside the other' };
}

const cpClashOwner = o => (CP_OBJ(o) && CLASSIFIERS.includes(o.type) ? o : null); // the owners member-names judges (classProblems)
const CP_STEREO = { key: 'stereotypes', label: 'Stereotypes', kind: 'list' };
const CP_TYPE = registerDiagramType('uml.component', {
  untypedAs: 'uml.Component', // an element of no type (or ""): a component, as drawn, edited and judged (audits 28, 30)
  title: 'component diagram',
  elements: [['Component', 'Component'], ['Interface', 'Interface'], ['Artifact', 'Artifact'], ['Package', 'Package'], ['Port', 'Port'], ['Comment', 'Comment']].map(([t, label]) => ({ type: 'uml.' + t, label })),
  lines: [['InterfaceRealization', 'Realization'], ['ComponentRealization', 'Component realization'], ['Usage', 'Usage'], ['Connector', 'Assembly', 'assembly'], ['Connector', 'Delegation', 'delegation'],
    ['Dependency', 'Dependency'], ['Manifestation', 'Manifestation'], ['CommentLink', 'Comment link']].map(([t, label, kind]) => ({ type: 'uml.' + t, label, ...(kind ? { props: { kind } } : {}) })),
  props: {
    'uml.Component': [CP_STEREO], 'uml.Interface': [CP_STEREO], 'uml.Artifact': [CP_STEREO], 'uml.Package': [CP_STEREO], 'uml.Port': [{ key: 'valueType', label: 'Type', kind: 'text' }, CP_STEREO],
    'uml.Connector': [{ key: 'kind', label: 'Kind', kind: 'enum', options: ['assembly', 'delegation'] }, CP_STEREO],
    'uml.InterfaceRealization': [CP_STEREO], 'uml.ComponentRealization': [CP_STEREO], 'uml.Usage': [CP_STEREO], 'uml.Dependency': [CP_STEREO], 'uml.Manifestation': [CP_STEREO], 'uml.CommentLink': [],
  },
  layout: Object.assign(cpGeo, { rank: false }), // cpGeo ranks the view itself (cpPlace): the host passes only the pins
  boxes: (model, view) => cpPic(model, view).boxes,
  owners: cpOwners,
  // a component's rows are its ports (edits.member reads them first); an interface's its operations, as the class type's
  // a row to a name another member of an interface holds: refused in member-names' words, as the class view refuses it (audit
  // 41); a component is no classifier member-names judges, and its ports are cpMember's
  member: { print: m => (m.type === 'uml.Port' ? cpPortPrint(m) : printMember(m)), edit: (m, t, owner) => (m.type === 'uml.Port' ? { error: 'A port is edited on its component' } : memberEdit(m, t, cpClashOwner(owner))),
    add: (t, owner) => { const r = parseMember(String(t ?? '').trim()); return r.error ? r : memberClash(cpClashOwner(owner), {}, r) || r; },
    holds: n => ['uml.Component', 'uml.Interface'].includes(drawnKind(CP_TYPE, n)) }, // and one of no type, drawn as a component (audit 30)
  validate: cpProblems,
  rules: CP_RULES,
  describe: cpDescribe,
  edits: { connect: cpConnect, moveTo: cpMoveTo, add: cpAdd, member: cpMember, key: cpKey, remove: cpRemove, rename: cpRename, field: cpField, owner: cpOwner },
  // the PDF's tables (§11): a component's ports, each with what it provides and requires; an interface's operations; what an artifact manifests
  word: (model, id) => { const x = cpWordIdx(model).N.get(id); return x ? ({ __proto__: null, 'uml.Component': 'Component', 'uml.Interface': 'Interface', 'uml.Artifact': 'Artifact', 'uml.Package': 'Package', 'uml.Comment': 'Comment' }[x.type] || (!x.type ? snKindName(x.type) : null)) : null; }, // no type (or ""): "Element", as its accessible name (audits 28, 29)
  // a connector's Lines row: its kind (delegation or assembly) and the ports it joins, as the picture and describe() give them (audit 18)
  text: (model, view, id) => { const pic = cpViewPic(model, view), l = cpPicIdx(pic).lineBy.get(id); return l && (l.kind === 'assembly' || l.kind === 'delegation') ? cpLineName(pic, l) : null; },
  rows: (model, view, id) => { const pic = cpViewPic(model, view), x = pic.I.N.get(id); if (!x) return null;
    // its connectors are rows of the Lines table, which lists a line drawn to a port's owner (audit 3), so not again here (audit 17)
    const all = pic.gone(id);
    const ports = () => cpPortsOf(x).filter(p => (pic.I.P.get(p.id) || {}).owner === id && (all || !isGone(p))).map(p => cpNodeName(model, view, pic, p.id, 1).slice(5));
    if (x.type === 'uml.Component' || !x.type) return ports(); // no type: drawn as a component, with its ports (audit 29)
    // an interface: the operations and attributes its box draws, none as a ball (audit 29)
    if (x.type === 'uml.Interface') return cpBall(pic.I, view, id) ? [] : CP_ARR(x.members).filter(m => CP_OBJ(m) && (all || !isGone(m)) && (m.type === 'uml.Operation' || m.type === 'uml.Property')).map(rowMember);
    if (x.type === 'uml.Artifact') return (cpPicIdx(pic).byFrom.get('uml.Manifestation')?.get(id) || []).filter(cpLineLive(pic, view, all)).map(l => `manifests ${cpEnd(pic, l.e.to)}`);
    return ports(); }, // any other kind (a class) is drawn with no compartments but with its ports on its border: the PDF prints what the view draws, nothing more (audits 29, 30)
});

export { CP_TYPE, CP_RULES, cpGeo, cpProblems, cpDescribe, cpConnect, cpMoveTo, cpAdd, cpMember, cpKey, cpRemove, cpRank, cpPlace, cpOwner };
