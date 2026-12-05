import { apply } from '../core/apply.js';
import { aKind, everyOwn, registerDiagramType, idTable } from '../core/registry.js';
import { esc, fit, trimDash } from '../core/text.js';
import { SHAPE, boxOut, portsOn, r2 } from '../draw/shapes.js';
import { labelW } from '../layout/layered.js';
import { laneBands, laneRows } from '../layout/lanes.js';
import { layoutTyped } from '../typed/layout.js';
import { brLines, goneIn, liveLine } from '../typed/draw.js';
import './class.js'; // SHAPE.note, a comment's
import { snKindName } from './structure.js';
import { frame } from './frame.js';
import { flBuild, FLOW_RULES, flowOf, flowProblems, flowLabel, flowRename, flowStereo, viewFlows } from './flow.js';
import { copyOf, usedIds, jsonText, labelOr, elName } from '../core/model.js';
import { LINE_SAYS, commentConnect, commentLinkProblems, umlModelMemo, umlViewMemo } from './class.js'; // the "Line" key's words, for a line of another kind (audit 28)

/* ---------- the activity diagram, uml.activity (work package 4.5, notes/stage-4.md §9) ----------
   Control nodes, actions and flows from src/uml/flow.js; the send and accept signals, the object node, the data store and
   the call behaviour action's rake here, each a look over flow.js's rounded box. Partitions are lanes (§5): each node's row
   is moved into its lane's run of rows (laneRows) before layoutTyped, and the bands are found after it (laneBands). A
   partition is left out of the layout and added back to a new geometry as a node on its band's header strip, so it is
   selected, renamed and deleted as a node; the bands are kept in geo.bands and drawn in the type's `under` layer. The
   header room laneBands asks for is made by moving the bands and the bounds back by its shift, not the nodes forward, so
   nothing layoutTyped returned is copied or changed (§2.4). Flows are "name [guard]" (§7.3), cut at 280 px, with an
   open arrowhead; laid out with repair: false and reroute: false (§17, §20 #13) and a row gap of 64 px (§5.2). Ships in
   lib/umlimator-all.js only. */

const AC_OBJ = x => x !== null && typeof x === 'object' && !Array.isArray(x), AC_ARR = x => (Array.isArray(x) ? x : []);
const AC_HAS = x => x != null && String(x).trim() !== '', AC_PART = x => (AC_HAS(x) ? String(x).trim() : undefined);
const AC = { rgap: 64, gap: 64, cut: 280, sig: 14, rake: 10, line: 'var(--um-muted)' };
const AC_FLOWS = ['uml.ControlFlow', 'uml.ObjectFlow'], AC_LINES = [...AC_FLOWS, 'uml.CommentLink'];
const AC_OBJECTS = ['uml.ObjectNode', 'uml.DataStoreNode'], AC_CONTROL = ['uml.DecisionNode', 'uml.MergeNode', 'uml.ForkNode', 'uml.JoinNode'];
const AC_OBJ_SET = new Set(AC_OBJECTS), AC_CTRL_SET = new Set(AC_CONTROL);
// each node type: its shape and its word (accessible names, the PDF)
const AC_LOOK = {
  'uml.InitialNode': ['initial', 'Initial node'], 'uml.ActivityFinalNode': ['final', 'Activity final'], 'uml.FlowFinalNode': ['flow-final', 'Flow final'],
  'uml.Action': ['rounded', 'Action'], 'uml.CallBehaviorAction': ['call', 'Call behaviour action'], 'uml.SendSignalAction': ['send', 'Send signal action'],
  'uml.AcceptEventAction': ['accept', 'Accept event action'], 'uml.DecisionNode': ['diamond', 'Decision'], 'uml.MergeNode': ['diamond', 'Merge'],
  'uml.ForkNode': ['bar', 'Fork'], 'uml.JoinNode': ['bar', 'Join'], 'uml.ObjectNode': ['object', 'Object node'], 'uml.DataStoreNode': ['object', 'Data store'],
  'uml.ActivityPartition': ['partition', 'Partition'], 'uml.Comment': ['note', 'Comment'],
};
const AC_NODES = Object.keys(AC_LOOK).filter(t => t !== 'uml.ActivityPartition' && t !== 'uml.Comment'); // what a flow may end on
const AC_NODE_SET = new Set(AC_NODES);
// another kind in words, as the use case view says one: "Data type", "Element" for no type (audit 28)
// a type of no notation as written ("toString", audit 26)
const acLook = x => (Object.hasOwn(AC_LOOK, x.type) ? AC_LOOK[x.type] : ['rounded', !x.type || String(x.type).includes('.') ? snKindName(x.type) : String(x.type)]);

/* ---- the activity's own shapes, each a look over SHAPE.rounded (flow.js): its text drawn in `body` (part of the node's
   box), its outline replaced by `path`, and `extra` drawn over it ---- */
const acOver = (shape, n, body, path, extra = '') => { const m = { ...n, ...body }, s = SHAPE.rounded.draw(m);
  return s.split(SHAPE.rounded.out(m)).join(path).replace('class="node rounded"', `class="node ${shape}"`).replace('data-shape="rounded"', `data-shape="${shape}"`).replace(/<\/g>$/, extra + '</g>'); };
const acGrow = (n, d) => ({ x: n.x - d, y: n.y - d, w: n.w + 2 * d, h: n.h + 2 * d });
// send: a convex pentagon, its point on the right; accept: a concave one, its notch on the left (UML 2.5.1 §16.3.4)
const sigOut = concave => (n, d = 0) => { const { x, y, w, h } = acGrow(n, d), cy = y + h / 2, k = AC.sig;
  return concave ? `M${r2(x)} ${r2(y)}H${r2(x + w)}V${r2(y + h)}H${r2(x)}L${r2(x + k)} ${r2(cy)}Z` : `M${r2(x)} ${r2(y)}H${r2(x + w - k)}L${r2(x + w)} ${r2(cy)}L${r2(x + w - k)} ${r2(y + h)}H${r2(x)}Z`; };
const sigIn = concave => (n, s, t) => { const k = AC.sig, b = n.h / 2, u = Math.min(1, Math.abs(t - n.y - b) / b);
  if (concave) return s === 'L' ? k * (1 - u) : 0;
  return s === 'R' ? k * u : (s === 'T' || s === 'B') && t > n.x + n.w - k ? b * Math.min(1, (t - n.x - n.w + k) / k) : 0; };
const signal = concave => ({ size: n => { const s = SHAPE.rounded.size(n); return { w: s.w + AC.sig, h: s.h }; }, out: sigOut(concave), inset: sigIn(concave),
  draw: n => acOver(concave ? 'accept' : 'send', n, concave ? { x: n.x + AC.sig, w: n.w - AC.sig } : { w: n.w - AC.sig }, sigOut(concave)(n)) });
SHAPE.send = signal(false); SHAPE.accept = signal(true);
// an object node: a rectangle, its name (a data store's «datastore» over it)
SHAPE.object = { size: n => SHAPE.rounded.size(n), out: boxOut(0), inset: () => 0, draw: n => acOver('object', n, {}, boxOut(0)(n)) };
// a call behaviour action: the rounded box, its name above UML's rake at its bottom right
SHAPE.call = { size: n => { const s = SHAPE.rounded.size(n); return { w: s.w, h: s.h + AC.rake }; }, out: SHAPE.rounded.out, inset: SHAPE.rounded.inset,
  draw(n) { const x = n.x + n.w - 14, y = n.y + n.h - 5;
    return acOver('call', n, { h: n.h - AC.rake }, SHAPE.rounded.out(n), `<path d="M${r2(x)} ${r2(y - 10)}V${r2(y)}M${r2(x - 5)} ${r2(y)}V${r2(y - 5)}H${r2(x + 5)}V${r2(y)}" class="n-det ac-rake" fill="none" stroke="${AC.line}" stroke-width="1.3"/>`); } };
for (const k of ['send', 'accept', 'object', 'call']) { const S = SHAPE[k]; S.face = n => [n.y, n.y + n.h]; S.ports = (n, side, j = 1) => portsOn(S, n, side, j); }
// a partition: its name on its band's header strip (n: the strip), over a transparent area 24 px across to hit
// its lines where the author broke it, each across the strip (audit 22)
const AC_PH = 22, AC_PL = 13; // a header strip with one line (laneBands' 22), and each line more
SHAPE.partition = {
  draw(n) { const flat = n.w >= n.h, ls = brLines(n.label).map(l => fit(l, 11, (flat ? n.w : n.h) - 12)), cx = n.x + n.w / 2, cy = n.y + n.h / 2;
    const hit = flat ? [n.x, n.y - 1, n.w, n.h + 2] : [n.x - 1, n.y, n.w + 2, n.h];
    return `<g class="node partition" data-id="${esc(n.id)}" data-shape="partition" tabindex="-1" role="img" aria-label="${esc(n.aria || 'Partition ' + (n.label ?? ''))}">`
      + `<rect x="${r2(hit[0])}" y="${r2(hit[1])}" width="${r2(hit[2])}" height="${r2(hit[3])}" class="fl-hit" fill="transparent"/>`
      + ls.map((t, i) => `<text x="${r2(cx)}" y="${r2(cy + 4 + (i - (ls.length - 1) / 2) * AC_PL)}" text-anchor="middle" class="c-name" fill="var(--um-text)" style="font:600 11px var(--um-sans, sans-serif)"${flat ? '' : ` transform="rotate(-90 ${r2(cx)} ${r2(cy)})"`}>${esc(t)}</text>`).join('') + '</g>'; },
};

/* ---- the view read: its nodes, its partitions and the lane each node is drawn in, its lines ---- */
function actBuild(model) {
  const ns = AC_ARR(model && model.nodes), es = AC_ARR(model && model.edges), vs = AC_ARR(model && model.views);
  const N = new Map(), E = new Map(), path = new Map(), nIdx = new Map(), edgeIdx = new Map(), acLinesByEnd = new Map(), views = new Map(), viewIdx = new Map();
  const addEnd = (id, pair) => { let a = acLinesByEnd.get(id); if (!a) acLinesByEnd.set(id, a = []); a.push(pair); };
  for (let i = 0; i < ns.length; i++) {
    const n = ns[i];
    if (AC_OBJ(n) && typeof n.id === 'string' && !N.has(n.id)) { N.set(n.id, n); path.set(n.id, `nodes[${i}]`); nIdx.set(n.id, i); }
  }
  for (let i = 0; i < es.length; i++) {
    const e = es[i];
    if (!edgeIdx.has(e)) edgeIdx.set(e, i);
    if (AC_OBJ(e) && typeof e.id === 'string' && !E.has(e.id)) {
      E.set(e.id, e);
      path.set(e.id, `edges[${i}]`);
      if (AC_LINES.includes(e.type)) { const pair = [e, i]; addEnd(e.from, pair); if (e.to !== e.from) addEnd(e.to, pair); }
    }
  }
  for (let i = 0; i < vs.length; i++) {
    const w = vs[i];
    if (!viewIdx.has(w)) viewIdx.set(w, i);
    if (AC_OBJ(w) && !views.has(w.id)) views.set(w.id, w);
  }
  const cyc = new Set(), stMap = new Map();
  for (const id0 of N.keys()) {
    if (stMap.has(id0)) continue;
    const pStack = [];
    let p = id0;
    while (p != null && N.has(p) && !stMap.has(p)) { stMap.set(p, 1); pStack.push(p); p = N.get(p).parent; }
    if (p != null && stMap.get(p) === 1) {
      const idx = pStack.indexOf(p);
      for (let k = idx; k < pStack.length; k++) cyc.add(pStack[k]);
    }
    for (let k = 0; k < pStack.length; k++) stMap.set(pStack[k], 2);
  }
  return { N, E, path, nIdx, edgeIdx, acLinesByEnd, views, viewIdx, cyc, fl: flBuild(model) };
}
const ACT_CTX_SEEN = new WeakMap(), ACT_NULL_VIEW = Symbol('null-view');
function actCtx(model, view) {
  if (!AC_OBJ(model)) return actBuild(model);
  const ns = Array.isArray(model.nodes) ? model.nodes : null, es = Array.isArray(model.edges) ? model.edges : null, vs = Array.isArray(model.views) ? model.views : null;
  const nn = ns ? ns.length : 0, en = es ? es.length : 0, vn = vs ? vs.length : 0;
  const n0 = nn ? ns[0] : undefined, nLast = nn ? ns[nn - 1] : undefined, e0 = en ? es[0] : undefined, eLast = en ? es[en - 1] : undefined;
  const vk = AC_OBJ(view) ? view : ACT_NULL_VIEW, c = ACT_CTX_SEEN.get(model);
  if (c && c.nodes === ns && c.edges === es && c.views === vs && c.nn === nn && c.en === en && c.vn === vn
    && c.n0 === n0 && c.nLast === nLast && c.e0 === e0 && c.eLast === eLast && !c.seen.has(vk)) {
    c.seen.add(vk); return c.ctx;
  }
  const ctx = actBuild(model);
  ACT_CTX_SEEN.set(model, { nodes: ns, edges: es, views: vs, nn, en, vn, n0, nLast, e0, eLast, seen: new Set([vk]), ctx });
  return ctx;
}
function actIndex(model, view, ctx = null) {
  let N, E, path, cyc;
  if (ctx) { ({ N, E, path, cyc } = ctx); }
  else {
    N = new Map(); E = new Map(); path = new Map(); cyc = new Set();
    AC_ARR(model && model.nodes).forEach((n, k) => { if (AC_OBJ(n) && typeof n.id === 'string' && !N.has(n.id)) { N.set(n.id, n); path.set(n.id, `nodes[${k}]`); } });
    AC_ARR(model && model.edges).forEach((e, k) => { if (AC_OBJ(e) && typeof e.id === 'string' && !E.has(e.id)) { E.set(e.id, e); path.set(e.id, `edges[${k}]`); } });
    const stMap = new Map();
    for (const id0 of N.keys()) {
      if (stMap.has(id0)) continue;
      const pStack = []; let p = id0;
      while (p != null && N.has(p) && !stMap.has(p)) { stMap.set(p, 1); pStack.push(p); p = N.get(p).parent; }
      if (p != null && stMap.get(p) === 1) for (let k = pStack.indexOf(p); k < pStack.length; k++) cyc.add(pStack[k]);
      for (let k = 0; k < pStack.length; k++) stMap.set(pStack[k], 2);
    }
  }
  const ids = [...new Set(AC_ARR(view && view.nodeIds).filter(id => N.has(id)))], shown = new Set(ids);
  // a call behaviour action unfolded in place (src/map/context.js unfold): a box holding its activity's nodes, in the call's
  // lane, the call's lines ending on its border (notes/milestone-2.md §6.3, audit 6); a partition
  // its activity brought in is no lane of this view, so what it holds sits in the box's lane (audit 7)
  const boxes = AC_ARR(view && view.containers).filter(b => AC_OBJ(b) && b.unfolds != null && N.has(b.id) && !shown.has(b.id)), boxIds = new Set(boxes.map(b => b.id)), inBox = new Map();
  boxes.forEach(b => { AC_ARR(b.nodeIds).forEach(i => inBox.set(i, b.id)); if (boxIds.has(b.parent)) inBox.set(b.id, b.parent); });
  const isPart = id => N.has(id) && N.get(id).type === 'uml.ActivityPartition', parts = ids.filter(id => isPart(id) && !inBox.has(id)), lanes = new Set(parts);
  // the nearest shown partition above an element (§9.2), or null; cycle nodes resolved lazily per queried node
  const upMemo = new Map();
  const upCycNode = id => {
    if (upMemo.has(id)) return upMemo.get(id);
    let cur = (N.get(id) || {}).parent, ans = null;
    while (cur != null && cur !== id) {
      if (lanes.has(cur)) { ans = cur; break; }
      cur = (N.get(cur) || {}).parent;
    }
    upMemo.set(id, ans);
    return ans;
  };
  const up = id => {
    if (upMemo.has(id)) return upMemo.get(id);
    if (cyc.has(id)) return upCycNode(id);
    const pStack = [];
    let ans = null, p = (N.get(id) || {}).parent;
    while (p != null && N.has(p)) {
      if (lanes.has(p)) { ans = p; break; }
      if (upMemo.has(p)) { ans = upMemo.get(p); break; }
      if (cyc.has(p)) { ans = upCycNode(p); break; }
      pStack.push(p);
      p = N.get(p).parent;
    }
    for (let k = 0; k < pStack.length; k++) upMemo.set(pStack[k], ans);
    upMemo.set(id, ans);
    return ans;
  };
  // a lane's own owner lane, or null at the top: a lane whose chain of shown owners comes back to it is at the top (laneRows')
  const upCyc = new Set(), uSt = new Map();
  for (const id0 of parts) {
    if (uSt.has(id0)) continue;
    const path = [];
    let l = id0;
    while (l != null && !uSt.has(l)) { uSt.set(l, 1); path.push(l); l = up(l); }
    if (l != null && uSt.get(l) === 1) for (let k = path.indexOf(l); k < path.length; k++) upCyc.add(path[k]);
    for (let k = 0; k < path.length; k++) uSt.set(path[k], 2);
  }
  const outer = id => (upCyc.has(id) ? null : up(id));
  const boxMemo = new Map();
  const boxLane = b => {
    if (boxMemo.has(b)) return boxMemo.get(b);
    const path = [], seen = new Set();
    let x = b, ans = null;
    while (x != null && !seen.has(x)) {
      const u = up(x);
      if (u != null) { ans = u; break; }
      if (!inBox.has(x)) break;
      if (boxMemo.has(x)) { ans = boxMemo.get(x); break; }
      seen.add(x); path.push(x); x = inBox.get(x);
    }
    for (let k = 0; k < path.length; k++) boxMemo.set(path[k], ans);
    boxMemo.set(b, ans);
    return ans;
  };
  const laneMemo = new Map();
  const laneOf = id => {
    if (laneMemo.has(id)) return laneMemo.get(id);
    const res = lanes.has(id) || (N.get(id) || {}).type === 'uml.Comment' ? null : boxLane(id);
    laneMemo.set(id, res);
    return res;
  };
  const drawn = ids.filter(id => !isPart(id)), on = new Set([...drawn, ...boxes.map(b => b.id)]);
  let lines;
  if (Array.isArray(view && view.edges)) {
    lines = [...new Set(view.edges.map(x => (typeof x === 'string' ? E.get(x) : x)))].filter(e => AC_OBJ(e) && typeof e.id === 'string' && on.has(e.from) && on.has(e.to));
  } else if (ctx) {
    const hit = [], seenIdx = new Set();
    for (const id of on) {
      const ps = ctx.acLinesByEnd.get(id);
      if (!ps) continue;
      for (const p of ps) if (on.has(p[0].from) && on.has(p[0].to) && !seenIdx.has(p[1])) { seenIdx.add(p[1]); hit.push(p); }
    }
    hit.sort((a, b) => a[1] - b[1]);
    lines = hit.map(([e]) => e);
  } else {
    lines = [...E.values()].filter(e => AC_LINES.includes(e.type) && on.has(e.from) && on.has(e.to));
  }
  const n = new Map(), under = p => n.get(p) || 0; // the nodes under each lane, at any depth, counted in one pass
  // on the diff page not one diff() drew back removed, so a partition says the model after's count (audit 55), nor one taken out
  // of the view (audit 56)
  const gone = goneIn(view, id => N.get(id));
  for (const id of drawn) if (!gone(id)) { const l = laneOf(id); if (l != null) n.set(l, under(l) + 1); }
  const indeg = new Map();
  for (const l of parts) indeg.set(l, 0);
  for (const l of parts) { const p = outer(l); if (p != null && indeg.has(p)) indeg.set(p, indeg.get(p) + 1); }
  const q = [];
  for (const [l, d] of indeg) if (d === 0) q.push(l);
  for (let i = 0; i < q.length; i++) {
    const l = q[i], p = outer(l);
    if (p != null) {
      const c = under(l);
      if (c) n.set(p, under(p) + c);
      if (indeg.has(p)) { const d = indeg.get(p) - 1; indeg.set(p, d); if (d === 0) q.push(p); }
    }
  }
  const views = ctx ? ctx.views : null;
  let viewsMap = views;
  const viewById = id => { if (!viewsMap) { viewsMap = new Map(); for (const w of AC_ARR(model && model.views)) if (AC_OBJ(w) && !viewsMap.has(w.id)) viewsMap.set(w.id, w); } return viewsMap.get(id); };
  // an unfolded call's box: its title a line each where the author broke it (svgOf, 14 px apart), its header room grown for them (audit 23)
  return { N, E, path, ids, shown, parts, drawn, lines, up, laneOf, isPart, under, gone, viewById, boxes: boxes.map(b => ({ id: b.id, label: acName(N.get(b.id)), title: acName(N.get(b.id)),
      ...(brLines(acName(N.get(b.id))).length > 1 ? { head: (brLines(acName(N.get(b.id))).length - 1) * 14 } : {}),
      nodeIds: AC_ARR(b.nodeIds).filter(i => on.has(i)), ...(inBox.has(b.id) ? { parent: inBox.get(b.id) } : {}), aria: `Call behaviour ${acName(N.get(b.id))}, unfolded` })),
    // a name the author broke (a Mermaid <br>): its header strip as wide as its lines (laneBands, audit 22)
    lanes: parts.map((id, order) => { const k = brLines(acStLabel(N.get(id))).length; return { id, parent: outer(id), order, ...(k > 1 ? { head: AC_PH + (k - 1) * AC_PL } : {}) }; }) };
}
const acName = elName;
const acProps = x => (AC_OBJ(x && x.props) ? x.props : {});
const acStereo = x => AC_ARR(acProps(x).stereotypes).filter(AC_HAS).map(String);
// a diamond's or a partition's drawn name, its stereotypes first: their shapes draw no «…» row of their own (audit 16)
const acStLabel = x => [...acStereo(x).map(t => `«${t}»`), acName(x)].join(' ');
const acPlural = (k, w, ws = w + 's') => `${k} ${k === 1 ? w : ws}`;
// a node with no label is named as drawn (audit 38): an action or object node, or a decision or merge diamond, by its id, as
// elName draws it ("Merge stock-ready, 2 entries": the diamond draws its id, audit 39); a glyph or a fork or join bar by its word
const AC_GLYPHS = ['initial', 'final', 'flow-final', 'bar'], acById = x => !AC_HAS(x.label) && !AC_GLYPHS.includes(acLook(x)[0]);
// a node as a line's end names it: its label, else as drawn (an action's id), else its word ("merge")
const acCalled = x => (x ? (AC_HAS(x.label) ? String(x.label) : acById(x) ? acName(x) : acLook(x)[1].toLowerCase()) : '?');
const acViewName = (model, id, I) => { const v = I ? I.viewById(id) : AC_ARR(model && model.views).find(w => AC_OBJ(w) && w.id === id); return v ? String(labelOr(v.title, v.id)) : null; }; // a view titled "" by its id (audit 33)

// incident flow & line maps cached on I for I.lines so acNodeName, actGeo, and actDescribe stay linear
const acByNode = (I, lines) => {
  if (lines === I.lines && I._byNode) return I._byNode;
  const outAll = new Map(), inCount = new Map(), outCount = new Map(), outFlow = new Map(), inFlow = new Map(), outLive = new Map(), inLive = new Map();
  const bump = (m, k) => m.set(k, (m.get(k) || 0) + 1), push = (m, k, e) => { let a = m.get(k); if (!a) m.set(k, a = []); a.push(e); };
  for (const e of lines) {
    push(outAll, e.from, e); bump(outCount, e.from); bump(inCount, e.to);
    if (AC_FLOWS.includes(e.type)) {
      bump(outFlow, e.from); bump(inFlow, e.to);
      if (!I.gone || liveLine(e, I.gone)) { bump(outLive, e.from); bump(inLive, e.to); }
    }
  }
  const res = { outAll, inCount, outCount, outFlow, inFlow, outLive, inLive };
  if (lines === I.lines) I._byNode = res;
  return res;
};

// accessible names (§14): "Action Take the next order from the queue, in Order worker"; "Decision All books in stock?, 2 exits"
function acNodeName(model, I, x, lines) {
  // the flows the model after draws, on the diff page (audit 56); a node itself removed counts all it had, the model before's
  const all = !I.gone || I.gone(x.id), by = acByNode(I, lines);
  const [, word] = acLook(x), st = acStereo(x), lane = I.laneOf(x.id);
  const outs = (all ? by.outFlow : by.outLive).get(x.id) || 0, ins = (all ? by.inFlow : by.inLive).get(x.id) || 0;
  if (x.type === 'uml.Comment') return 'Comment: ' + acName(x);
  if (x.type === 'uml.ActivityPartition') return `Partition ${acName(x)}${st.length ? ` (${st.join(', ')})` : ''}, ${acPlural(I.under(x.id), 'node')}`;
  const named = !AC_GLYPHS.includes(acLook(x)[0]) && AC_HAS(x.label) ? ' ' + String(x.label).trim() : acById(x) ? ' ' + acName(x) : '';
  const count = { __proto__: null, 'uml.DecisionNode': acPlural(outs, 'exit'), 'uml.MergeNode': acPlural(ins, 'entry', 'entries'), 'uml.ForkNode': acPlural(outs, 'branch', 'branches'), 'uml.JoinNode': acPlural(ins, 'branch', 'branches') }[x.type];
  const opens = x.type === 'uml.CallBehaviorAction' ? `opens ${acViewName(model, x.opensView, I) ?? 'no view'}` : null;
  return [`${word}${named}${st.length ? ` (${st.join(', ')})` : ''}`, count, opens, lane != null ? `in ${acName(I.N.get(lane))}` : null].filter(Boolean).join(', ');
}
const AC_LINE_WORDS = { 'uml.ControlFlow': ['Control flow', 'the next step, once the one before ends'], 'uml.ObjectFlow': ['Object flow', 'an object or data passed on'], 'uml.CommentLink': ['Comment link', 'what a comment is about'] };
// a listed line of another kind by its own kind, "Dependency", as the structural views say it; no type: "Line" (audit 28)
const acOtherWord = e => (e.type == null || e.type === '' ? 'Line' : snKindName(e.type));
function acLineName(I, e) {
  const [word] = Object.hasOwn(AC_LINE_WORDS, e.type) ? AC_LINE_WORDS[e.type] : [acOtherWord(e)], g = AC_PART(acProps(e).guard), nm = AC_PART(e.label);
  const st = flowStereo(e).join(' ');
  return `${word} from ${acCalled(I.N.get(e.from))} to ${acCalled(I.N.get(e.to))}${st ? ', ' + st : ''}${nm ? `, named ${nm}` : ''}${g ? `, guard ${g}` : ''}`;
}

/* ---- the legend: each line kind and each control glyph the view draws (1.9's legendItem form) ---- */
const acKey = (svg, name, says) => `<span class="lgi" title="${esc(name + ' — ' + says)}"><svg class="lgs" viewBox="0 0 28 16" aria-hidden="true"><g stroke="var(--um-muted)" stroke-width="1.4" stroke-linejoin="round" fill="none">${svg}</g></svg><b>${esc(name)}</b><span>${esc(says)}</span></span>`;
const AC_ARROW = '<path d="M2 8H25"/><path d="M17 3L26 8L17 13"/>';
const AC_KEYS = [
  ['uml.ControlFlow', AC_ARROW], ['uml.ObjectFlow', AC_ARROW], ['uml.CommentLink', '<path d="M2 8H26" stroke-dasharray="3 2"/>'],
  ['uml.InitialNode', '<circle cx="14" cy="8" r="5" fill="var(--um-text)" stroke="var(--um-text)"/>', 'Initial node', 'where the activity starts'],
  ['uml.ActivityFinalNode', '<circle cx="14" cy="8" r="6"/><circle cx="14" cy="8" r="3" fill="var(--um-text)" stroke="none"/>', 'Activity final', 'ends the whole activity'],
  ['uml.FlowFinalNode', '<circle cx="14" cy="8" r="6"/><path d="M10 4L18 12M18 4L10 12"/>', 'Flow final', 'ends its own branch only'],
  ['uml.ForkNode', '<path d="M14 2V14" stroke="var(--um-text)" stroke-width="4"/>', 'Fork', 'splits the flow into branches that run at once'],
  ['uml.JoinNode', '<path d="M14 2V14" stroke="var(--um-text)" stroke-width="4"/>', 'Join', 'waits for every branch, then goes on'],
  ['uml.DecisionNode', '<path d="M14 2L21 8L14 14L7 8Z"/>', 'Decision', 'takes the one exit whose guard holds'],
  ['uml.MergeNode', '<path d="M14 2L21 8L14 14L7 8Z"/>', 'Merge', 'goes on with whichever flow arrives'],
];
// a listed line of another kind: drawn plain, never with a flow's arrow, and keyed "Line" with that plain swatch (audit 28)
const acOther = e => !AC_LINES.includes(e.type);
const acLegend = (types, edges) => [...AC_KEYS.filter(([t]) => types.has(t)).map(([t, svg, name, says]) => (AC_LINE_WORDS[t] ? acKey(svg, ...AC_LINE_WORDS[t]) : acKey(svg, name, says))),
  ...(edges.some(acOther) ? [acKey('<path d="M2 8H26"/>', 'Line', LINE_SAYS)] : [])];

/* A node's row across the flow is an order among its lane's nodes in its column (laneRows): one with no node of its lane
   on that side in its column keeps its row whatever its pin says, so the canvas's Alt + an arrow across the lanes writes no
   pin there and says this (audit 64: each press was an undo step that moved nothing) */
function actKeeps(model, view, id, geo, by) {
  const I = actIndex(model, view), by0 = AC_OBJ(geo) && AC_OBJ(geo.byId) ? geo.byId : {}, at = x => (Object.hasOwn(by0, x) ? by0[x] : null), n = at(id);
  if (!by || !I.lanes.length || !I.drawn.includes(id) || !n || !Number.isFinite(n.col) || !Number.isFinite(n.row)) return null;
  const s = Math.sign(by[1]), l = I.laneOf(id);
  if (!s || I.drawn.some(x => x !== id && I.laneOf(x) === l && at(x) && at(x).col === n.col && Math.sign(at(x).row - n.row) === s)) return null;
  const who = acName(I.N.get(id)), alone = !I.drawn.some(x => x !== id && I.laneOf(x) === l && at(x) && at(x).col === n.col);
  return `${who} is ${alone ? 'the only node' : `the ${s < 0 ? 'first' : 'last'} node`} ${l == null ? 'outside the partitions' : `of ${acName(I.N.get(l))}`} here: `
    + (l == null ? 'the Owner field puts it in a partition' : 'the Owner field moves it to another partition');
}

/* Unpinned nodes within the same (col, lane) cell: keep each cell's assigned row slots and reorder unpinned contiguous
   runs between pins when doing so strictly reduces edge crossings (or vertical edge span at equal crossings) */
function acUntangleLanes(P, I, view) {
  const L = AC_OBJ(view && view.layout) ? view.layout : {}, pinned = id => Object.hasOwn(L, id) && Array.isArray(L[id]);
  const drawnSet = new Set(I.drawn), cells = new Map();
  for (const id of I.drawn) {
    const p = P[id], lane = I.laneOf(id), key = lane == null ? p[0] + '\u0000' : p[0] + '\u0001' + lane;
    let g = cells.get(key); if (!g) cells.set(key, g = { col: p[0], ids: [] }); g.ids.push(id);
  }
  const runs = [];
  for (const g of cells.values()) {
    if (g.ids.length < 2) continue;
    g.ids.sort((a, b) => P[a][1] - P[b][1]);
    const slots = g.ids.map(id => P[id][1]);
    for (let i = 0; i < g.ids.length;) {
      if (pinned(g.ids[i])) { i++; continue; }
      let j = i; while (j < g.ids.length && !pinned(g.ids[j])) j++;
      if (j - i > 1) runs.push({ col: g.col, ids: g.ids, slots, i, j });
      i = j;
    }
  }
  if (!runs.length) return;
  const edges = [];
  for (const e of I.lines) if (e.from !== e.to && drawnSet.has(e.from) && drawnSet.has(e.to)) edges.push([e.from, e.to]);
  if (edges.length < 2) return;
  const adj = new Map(); for (const id of I.drawn) adj.set(id, []);
  for (const [u, v] of edges) { adj.get(u).push(v); adj.get(v).push(u); }
  const cross = (a, b, c, d) => {
    if (a === c || a === d || b === c || b === d) return 0;
    const p1 = P[a], p2 = P[b], p3 = P[c], p4 = P[d];
    if (Math.max(p1[0], p2[0]) <= Math.min(p3[0], p4[0]) || Math.max(p3[0], p4[0]) <= Math.min(p1[0], p2[0])) return 0;
    if (Math.max(p1[1], p2[1]) <= Math.min(p3[1], p4[1]) || Math.max(p3[1], p4[1]) <= Math.min(p1[1], p2[1])) return 0;
    const s1 = (p2[0] - p1[0]) * (p3[1] - p1[1]) - (p2[1] - p1[1]) * (p3[0] - p1[0]);
    const s2 = (p2[0] - p1[0]) * (p4[1] - p1[1]) - (p2[1] - p1[1]) * (p4[0] - p1[0]);
    const s3 = (p4[0] - p3[0]) * (p1[1] - p3[1]) - (p4[1] - p3[1]) * (p1[0] - p3[0]);
    const s4 = (p4[0] - p3[0]) * (p2[1] - p3[1]) - (p4[1] - p3[1]) * (p2[0] - p3[0]);
    return s1 * s2 < 0 && s3 * s4 < 0 ? 1 : 0;
  };
  const score = () => {
    let x = 0, thru = 0, span = 0;
    for (let i = 0; i < edges.length; i++) {
      const [u, v] = edges[i], pu = P[u], pv = P[v];
      span += Math.abs(pu[1] - pv[1]);
      if (pu[1] === pv[1] && Math.abs(pu[0] - pv[0]) > 1) {
        const lo = Math.min(pu[0], pv[0]), hi = Math.max(pu[0], pv[0]);
        for (const id of I.drawn) if (id !== u && id !== v && P[id][1] === pu[1] && P[id][0] > lo && P[id][0] < hi) thru++;
      }
      for (let j = i + 1; j < edges.length; j++) x += cross(u, v, edges[j][0], edges[j][1]);
    }
    return [x, thru, span];
  };
  const better = (a, b) => a[0] !== b[0] ? a[0] < b[0] : a[1] !== b[1] ? a[1] < b[1] : a[2] < b[2];
  const snap = () => Object.fromEntries(runs.flatMap(r => r.ids.slice(r.i, r.j).map(id => [id, P[id][1]])));
  const applySnap = s => { for (const [id, y] of Object.entries(s)) P[id][1] = y; };
  const orig = snap(), origScore = score(); let best = orig, bestScore = origScore;
  const slopeKey = (id, col, midY, side) => {
    const ks = [];
    for (const nb of adj.get(id)) {
      const dx = P[nb][0] - col;
      if (side ? dx * side <= 0 : dx === 0) continue;
      ks.push((P[nb][1] - midY) / Math.max(1, Math.abs(dx)));
    }
    if (!ks.length && side) return slopeKey(id, col, midY, 0);
    if (!ks.length) return P[id][1];
    ks.sort((a, b) => a - b);
    return ks.length % 2 ? ks[(ks.length - 1) >> 1] : (ks[ks.length / 2 - 1] + ks[ks.length / 2]) / 2;
  };
  const sweepList = [...runs].sort((a, b) => a.col - b.col);
  for (let pass = 0; pass < 8; pass++) {
    const dir = pass % 2 ? -1 : 1, list = pass % 2 ? [...sweepList].reverse() : sweepList;
    let moved = false;
    for (const r of list) {
      const sub = r.ids.slice(r.i, r.j), midY = (r.slots[r.i] + r.slots[r.j - 1]) / 2;
      const keyed = sub.map((id, k) => ({ id, k, key: slopeKey(id, r.col, midY, dir) }))
        .sort((a, b) => a.key - b.key || a.k - b.k);
      for (let k = 0; k < keyed.length; k++) if (keyed[k].id !== r.ids[r.i + k]) { moved = true; r.ids[r.i + k] = keyed[k].id; P[keyed[k].id][1] = r.slots[r.i + k]; }
    }
    const sc = score(); if (better(sc, bestScore)) { best = snap(); bestScore = sc; }
    if (!moved) break;
  }
  applySnap(best);
  if (I.drawn.length <= 25 && edges.length <= 60) {
    for (let it = 0; it < 4; it++) {
      let swapped = false;
      for (const r of sweepList) for (let a = r.i; a < r.j; a++) for (let b = a + 1; b < r.j; b++) {
        const u = r.ids[a], v = r.ids[b], yu = P[u][1], yv = P[v][1];
        P[u][1] = yv; P[v][1] = yu; r.ids[a] = v; r.ids[b] = u;
        const sc = score();
        if (better(sc, bestScore)) { bestScore = sc; best = snap(); swapped = true; }
        else { P[u][1] = yu; P[v][1] = yv; r.ids[a] = u; r.ids[b] = v; }
      }
      if (!swapped) break;
    }
  }
  if (better(bestScore, origScore)) applySnap(best); else applySnap(orig);
}

/* ---- the view laid out: { model, view, pos, memo } (§9.1, §5) ---- */
function actGeo({ model, view, pos, memo }) {
  const I = actIndex(model, view), down = view.direction === 'down';
  const at = id => (Object.hasOwn(pos || {}, id) && Array.isArray(pos[id]) ? pos[id] : [0, 0]);
  const P = I.lanes.length ? laneRows(Object.fromEntries(I.drawn.map(id => [id, at(id)])), I.laneOf, I.lanes) : null; // each lane a run of rows
  if (P) acUntangleLanes(P, I, view);
  const by = acByNode(I, I.lines), bar = id => acLook(I.N.get(id))[0] === 'bar';
  const nodes = I.drawn.map(id => { const x = I.N.get(id), [shape] = acLook(x), [col, row] = P ? P[id] : at(id), st = acStereo(x);
    const d = { id, label: ['initial', 'final', 'flow-final', 'bar'].includes(shape) ? '' : shape === 'diamond' ? acStLabel(x) : acName(x), type: x.type, kind: 'file', shape, aria: acNodeName(model, I, x, I.lines), col, row, saysOpens: x.type === 'uml.CallBehaviorAction',
      stereotypes: x.type === 'uml.DataStoreNode' ? ['datastore', ...st] : st, ...(shape === 'bar' ? { busy: Math.max(by.outCount.get(id) || 0, by.inCount.get(id) || 0), down } : {}) };
    return { ...d, ...SHAPE[shape].size(d) }; });
  // a bar's lines enter on the side facing the flow's start and leave on the other (§4.1): left and right in the layout's
  // own axes, which a view laid out down turns to top and bottom
  const edges = I.lines.map(e => { const note = e.type === 'uml.CommentLink', label = note ? '' : flowLabel(e);
    return { id: e.id, _id: e.id, type: e.type, from: e.from, to: e.to, ...(label ? { label, cut: AC.cut } : {}), end: note ? { from: 'none', to: 'none', dashed: true } : acOther(e) ? { from: 'none', to: 'none' } : { from: 'none', to: 'open' },
      aria: acLineName(I, e), ...(bar(e.from) ? { fromSide: 'right' } : {}), ...(bar(e.to) ? { toSide: 'left' } : {}), ...(AC_OBJ(e.style) || typeof e.style === 'string' ? { style: e.style } : {}) }; });
  // a typed view's router makes no room for a label (labelRoom is a map's): with guards to draw, the columns are spread by the
  // widest label and 40 px for its stubs laid out right, as the class type does, and by 48 px laid out down, where a label
  // lies across its line. ponytail: one gap for every column; a gap per column needs labelRoom for typed views (the core's)
  const wide = edges.some(e => e.label) ? (down ? 48 : Math.ceil(Math.max(...edges.filter(e => e.label).map(labelW))) + 40) : 0;
  const g = layoutTyped({ nodes, edges, ...(I.boxes.length ? { containers: I.boxes } : {}), direction: down ? 'down' : 'right', gap: AC.gap + wide, rgap: AC.rgap, repair: false, reroute: false, sideSwap: true }, memo); // sideSwap: layered.js, audit 70
  return acFinish(model, g, I, down);
}

/* The laid-out graph as it is drawn, a new object (layoutTyped's memo keeps the one it returned, §2.4): the bands, the
   partitions on their headers, geo.order, the slots and the legend */
function acFinish(model, g, I, down) {
  let bands = [], bounds = g.bounds;
  if (I.lanes.length) { const L = laneBands(g, I.lanes, I.laneOf, down, AC.rgap), back = b => ({ ...b, x: r2(b.x - L.shift.x), y: r2(b.y - L.shift.y) });
    bands = L.bands.map(b => ({ ...back(b), head: back(b.head) })); bounds = back(L.bounds); }
  // a header is aside, off the columns, at the first node's column and row: the canvas reads a drop's column and row from the
  // nodes when every one has them (render.js gridView, hintAt)
  const byId = idTable(g.byId), { col = 0, row = 0 } = g.nodes[0] || {};
  const heads = bands.map(b => { const x = I.N.get(b.id); // k: the 'file' kind's, as layoutTyped gives the nodes, so a view of partitions only draws
    return (byId[b.id] = { id: b.id, label: acStLabel(x), type: x.type, kind: 'file', k: 'file', shape: 'partition', aside: true, col, row, aria: acNodeName(model, I, x, I.lines), ...b.head }); });
  // reading order (§14): a partition, then its nested partitions, then its own nodes by rank; then the nodes in no lane by
  // rank; then the lines. The nodes are drawn in it, then the headers, so the canvas's first node is a laid-out one
  const rank = (a, b) => byId[a].col - byId[b].col || byId[a].row - byId[b].row, order = [];
  const kids = new Map(), own = new Map(), at = (m, k) => m.get(k) || m.set(k, []).get(k);
  I.lanes.forEach(l => at(kids, l.parent).push(l.id)); I.drawn.forEach(id => at(own, I.laneOf(id)).push(id));
  const topKids = at(kids, null), st = []; // a stack, not recursion: [p] stands for p's own nodes, after its nested lanes
  for (let i = topKids.length - 1; i >= 0; i--) st.push(topKids[i]);
  while (st.length) { const p = st.pop(); if (Array.isArray(p)) order.push(...at(own, p[0]).sort(rank));
    else { order.push(p); st.push([p]); const ks = at(kids, p); for (let i = ks.length - 1; i >= 0; i--) st.push(ks[i]); } }
  order.push(...at(own, null).sort(rank));
  const mid = n => ({ x: n.x + n.w / 2, y: n.y + n.h / 2 });
  const types = new Set([...g.edges.map(e => e.type), ...I.drawn.map(id => I.N.get(id).type)]);
  return { ...g, nodes: [...order.filter(id => !I.isPart(id)), ...I.parts].map(id => byId[id]), byId, bounds, bands, partitions: heads.map(h => h.id), order: [...order, ...g.edges.map(e => e.id)],
    // the slots (src/typed/edit.js): one per node and one per partition's header, so the palette's add hears what is selected
    slots: [...I.drawn.map(id => ({ after: id, parent: I.laneOf(id), ...mid(byId[id]) })), ...heads.map(h => ({ after: h.id, parent: h.id, ...mid(h) }))], legend: acLegend(types, g.edges) };
}

/* the bands (§5.3), under the lines: each band's outline and the line closing its header strip */
function actDraw(g) {
  const bs = AC_ARR(g.bands);
  if (!bs.length) return { under: '', over: '' };
  return { under: '<g class="ac-lanes">' + bs.map(b => { const h = b.head, flat = h.w >= h.h;
    return frame(b.x, b.y, b.w, b.h) + `<path class="ac-head" d="${flat ? `M${r2(h.x)} ${r2(h.y + h.h)}H${r2(h.x + h.w)}` : `M${r2(h.x + h.w)} ${r2(h.y)}V${r2(h.y + h.h)}`}" stroke="${AC.line}" stroke-width="1.2"/>`; }).join('') + '</g>', over: '' };
}

/* ---- validators (§9.3): the shared flow rules (flow.js), then the activity's own. Each problem: { level, rule, path,
   message, ids } ---- */
const ACT_RULES = {
  ...FLOW_RULES,
  'object-flow': 'an object flow has an object node or a data store at one end, or reaches one through decisions, merges, forks and joins; a control flow has none at either end',
  'partition-owner': 'a partition\'s owner is a partition or none; a node\'s owner is a partition or none; a comment has no owner',
  'in-lane': 'on a view that shows a partition, every node is in one',
  'calls-view': 'a call behaviour action opens an activity view of the model',
  'comment-link': 'a comment link the view draws has a comment at one end, at least',
};
function actProblems(model, view) {
  const ctx = actCtx(model, view), I = actIndex(model, view, ctx), flows = viewFlows(model, view, ctx.fl);
  const out = [...flowProblems(model, view, AC_NODES, flows, ctx.fl)];
  const say = (rule, path, ids, msg, level = 'warning') => out.push({ level, rule, path, ids, message: `${rule}: ${msg}` });
  const q = id => { const x = I.N.get(id); return x && AC_HAS(x.label) ? `${id} ("${x.label}")` : id; };
  // the model's flows and the view's own, as flowProblems weighs them (viewFlows, audit 22)
  // an object flow reaches an object node or a data store through decisions, merges, forks and joins, whose flows carry its
  // tokens on as object flows (UML 2.5.1 15.3, 15.4.3.1; audit 28)
  const objOut = new Map();
  const pushObj = (a, b) => { let list = objOut.get(a); if (!list) objOut.set(a, list = []); list.push(b); };
  for (const [e] of flows) if (e.type === 'uml.ObjectFlow') { pushObj(e.from, e.to); pushObj(e.to, e.from); }
  // multi-source traversal from all object/datastore endpoints across control nodes only: exact undirected reachability in O(V + F)
  const good = new Set(), st = [];
  for (const id of objOut.keys()) { const x = I.N.get(id); if (x && AC_OBJ_SET.has(x.type)) { good.add(id); st.push(id); } }
  while (st.length) {
    const nbs = objOut.get(st.pop());
    if (!nbs) continue;
    for (const nb of nbs) {
      if (good.has(nb)) continue;
      const x = I.N.get(nb);
      if (x && AC_CTRL_SET.has(x.type)) { good.add(nb); st.push(nb); }
    }
  }
  for (const [e, path] of flows) { const id = e.id;
    if (e.type === 'uml.ObjectFlow') { if (!good.has(e.from) && !good.has(e.to)) say('object-flow', path, [id, e.from, e.to], `object flow ${id} joins ${q(e.from)} and ${q(e.to)}, neither an object node nor a data store`); }
    else if (e.type === 'uml.ControlFlow') { const objs = [e.from, e.to].filter(x => I.N.has(x) && AC_OBJ_SET.has(I.N.get(x).type));
      if (objs.length) say('object-flow', path, [id, ...objs], `control flow ${id} ends on ${objs.map(q).join(' and ')}: a flow to or from an object node is an object flow`); } }
  const shownOrdered = view ? [...I.shown].filter(id => I.N.has(id)).sort((a, b) => ctx.nIdx.get(a) - ctx.nIdx.get(b)) : [...I.N.keys()];
  for (const id of shownOrdered) {
    const x = I.N.get(id); if (x.parent == null || !I.N.has(x.parent)) continue;
    const p = I.N.get(x.parent);
    if (x.type === 'uml.Comment') {
      const okExt = (!view || !I.shown.has(x.parent)) && ['uml.Package', 'uml.Profile', 'sysml.Requirement'].includes(p.type);
      if (!okExt) say('partition-owner', `${I.path.get(id)}.parent`, [id, p.id], `${q(id)} is owned by ${q(p.id)}, ${aKind(ACT_TYPE, p)}: a comment is in no lane and has no owner`, 'error');
    } else if ((AC_NODE_SET.has(x.type) || x.type === 'uml.ActivityPartition') && p.type !== 'uml.ActivityPartition') say('partition-owner', `${I.path.get(id)}.parent`, [id, p.id], `${q(id)} is owned by ${q(p.id)}, ${aKind(ACT_TYPE, p)}, not a partition`, 'error');
  }
  for (const id of shownOrdered) {
    const x = I.N.get(id); if (x.type !== 'uml.CallBehaviorAction') continue;
    const v = I.viewById(x.opensView);
    if (!v || v.diagram !== 'uml.activity') say('calls-view', I.path.get(id), [id], `${q(id)} ${x.opensView == null ? 'opens no view' : `opens ${jsonText(x.opensView)}, which is ${v ? 'not an activity view' : 'no view of the model'}`}`);
  }
  const vi = view ? (ctx.viewIdx.get(view) ?? -1) : -1;
  if (view && I.parts.length) {
    I.drawn.forEach(id => { if (I.N.get(id).type !== 'uml.Comment' && I.laneOf(id) == null) say('in-lane', `views[${vi}].nodeIds`, [id, view.id], `${q(id)} is in no partition view ${jsonText(view.id)} shows: it is drawn after the lanes`); }); }
  // a comment link the view draws with no comment at either end: connect refuses one (audit 45), and a hand-written one is said (audit 47)
  if (view) {
    const cLinks = I.lines.filter(e => e.type === 'uml.CommentLink');
    if (cLinks.length) {
      const ves = AC_ARR(view.edges);
      let vesIdx;
      const at = e => { if (ctx.edgeIdx.has(e)) return `edges[${ctx.edgeIdx.get(e)}]`;
        if (!vesIdx) { vesIdx = new Map(); for (let i = 0; i < ves.length; i++) if (!vesIdx.has(ves[i])) vesIdx.set(ves[i], i); }
        if (vesIdx.has(e)) return `views[${vi}].edges[${vesIdx.get(e)}]`;
        return I.path.get(e.id) || 'edges'; };
      out.push(...commentLinkProblems(cLinks.map(e => [e, at(e)]), id => (I.N.get(id) || {}).type, id => JSON.stringify(I.N.has(id) && AC_HAS(I.N.get(id).label) ? String(I.N.get(id).label) : String(id))));
    }
  }
  return out;
}

/* ---- describe(): the view in words: its partitions, then from each initial node each node once with the flows out of it,
   then the nodes no flow reaches ---- */
function actDescribe(model, viewId) {
  const v = AC_ARR(model && model.views).find(x => AC_OBJ(x) && x.id === viewId); if (!v) throw new Error(`umlimator: no view ${jsonText(viewId)}`);
  const I = actIndex(model, v), flows = I.lines.filter(e => AC_FLOWS.includes(e.type)), by = acByNode(I, I.lines), seen = new Set(), walk = [];
  const flowOut = new Map(); for (const e of flows) { let a = flowOut.get(e.from); if (!a) flowOut.set(e.from, a = []); a.push(e); }
  const visit = s => { const q = [s]; for (let k = 0; k < q.length; k++) { const id = q[k]; if (seen.has(id)) continue; seen.add(id); walk.push(id); const es = flowOut.get(id); if (es) for (const e of es) q.push(e.to); } };
  I.drawn.filter(id => I.N.get(id).type === 'uml.InitialNode').forEach(visit); I.drawn.forEach(visit);
  // a listed line of another kind: counted apart and said by its kind, never as a flow ("then"), as BPMN says one (audit 28)
  const other = I.lines.filter(acOther).length;
  const out = [`${labelOr(v.title, v.id)}: an activity diagram of ${acPlural(I.drawn.length, 'node')}, ${acPlural(flows.length, 'flow')}${other ? ', ' : ' and '}${acPlural(I.parts.length, 'partition')}${other ? ` and ${acPlural(other, 'other line')}` : ''}.`];
  I.parts.forEach(p => out.push(acNodeName(model, I, I.N.get(p), I.lines) + '.'));
  walk.forEach(id => { const x = I.N.get(id), said = (by.outAll.get(id) || []).map(e => { const g = AC_PART(acProps(e).guard), nm = AC_PART(e.label);
    return e.type === 'uml.CommentLink' ? `about ${acCalled(I.N.get(e.to))}` : acOther(e) ? `${acOtherWord(e).toLowerCase()} to ${acCalled(I.N.get(e.to))}${nm ? ` (${nm})` : ''}` : `then ${acCalled(I.N.get(e.to))}${flowStereo(e).length ? ' ' + flowStereo(e).join(' ') : ''}${nm ? ` (${nm})` : ''}${g ? ` [${g}]` : ''}${e.type === 'uml.ObjectFlow' ? ', an object flow' : ''}`; });
    out.push(acNodeName(model, I, x, I.lines) + (said.length ? '; ' + said.join('; ') : '') + '.'); });
  return out.join('\n');
}

/* ---- editing (§9.4, §12.1): each hook returns commands, null to leave the gesture to the default, or { error } for the
   hint line, and never a transaction that breaks a rule (S5) ---- */
function acFreshId(model, base) {
  const used = new Set(); usedIds(model, used);
  const b = trimDash(String(base).toLowerCase().replace(/->/g, '-').replace(/[^\p{L}\p{N}_$-]+/gu, '-')) || 'node'; // ids never hold "->" (M2)
  let k = 1; while (used.has(k === 1 ? b : `${b}-${k}`)) k++;
  return k === 1 ? b : `${b}-${k}`;
}
// the commands, or { error } naming the first error they bring that the view does not have already
function acGuard(model, view, commands) {
  const key = p => p.rule + ' ' + p.ids.join(' '), errs = m => actProblems(m, AC_ARR(m.views).find(v => AC_OBJ(v) && v.id === view.id)).filter(p => p.level === 'error');
  let now; try { now = apply(model, commands); } catch (e) { return { error: String(e.message) }; }
  const was = new Set(errs(model).map(key)), bad = errs(now).find(p => !was.has(key(p)));
  return bad ? { error: bad.message } : commands;
}
// connect: a flow of the kind picked; a decision's second exit gets the guard else when neither has one
function actConnect(model, view, from, to, at, line) {
  if (AC_OBJ(line) && line.type === 'uml.CommentLink') return commentConnect(model, view, from, to, line); // from the comment (audit 45)
  if (!AC_OBJ(view) || !AC_OBJ(line) || !AC_FLOWS.includes(line.type)) return null;
  // the decision's exits as decision-guards counts them (flowProblems): the model's flows and the view's own (audit 21)
  const I = actIndex(model, view), x = I.N.get(from), own = AC_ARR(view.edges).filter(e => AC_OBJ(e) && !I.E.has(e.id));
  const outs = [...I.E.values(), ...own].filter(e => AC_FLOWS.includes(e.type) && e.from === from);
  const props = { ...(AC_OBJ(line.props) ? copyOf(line.props) : {}) };
  if (x && x.type === 'uml.DecisionNode' && outs.length === 1 && !AC_HAS(props.guard) && AC_PART(acProps(outs[0]).guard) !== 'else') props.guard = 'else';
  return acGuard(model, view, [{ op: 'add', element: { id: acFreshId(model, `${from}-${to}`), type: line.type, from, to, ...(Object.keys(props).length ? { props } : {}) }, view: view.id }]);
}
// moveTo: a partition's header moves nothing (§5.3); a node dropped in another band changes lane, its pin removed; within
// its own band, or by Alt + arrows, null: a pin, which is an order inside the lane (§5.2)
function actMoveTo(model, view, id, at) {
  if (!AC_OBJ(view)) return null;
  const I = actIndex(model, view); if (I.isPart(id)) return [];
  if ((I.N.get(id) || {}).type === 'uml.Comment') return null; // a comment is in no lane (add, in-lane): a pin
  const bands = AC_ARR(AC_OBJ(at) && AC_OBJ(at.geo) ? at.geo.bands : null);
  if (!I.shown.has(id) || !Array.isArray(at && at.pt) || !bands.length) return null;
  const [x, y] = at.pt, hit = bands.filter(b => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h).sort((a, b) => b.depth - a.depth)[0], to = hit ? hit.id : null;
  if (to === I.laneOf(id)) return null;
  const L = view.layout;
  return [{ op: 'reparent', id, parent: to }, ...(AC_OBJ(L) && Object.hasOwn(L, id) ? [{ op: 'set', view: view.id, path: ['layout', id], value: undefined }] : [])];
}
// add: a node in the partition selected, else in the lane of the node selected (its slot's parent); a call behaviour action asks which activity view it opens (S18)
function actAdd(model, view, entry, label, at) {
  if (!AC_OBJ(view) || !AC_OBJ(entry) || !Object.hasOwn(AC_LOOK, entry.type)) return null;
  const N = new Map(AC_ARR(model.nodes).filter(AC_OBJ).map(n => [n.id, n])), part = AC_ARR(AC_OBJ(at) ? at.sel : null).find(id => (N.get(id) || {}).type === 'uml.ActivityPartition');
  const lane = part ?? (AC_OBJ(at) && at.parent != null && (N.get(at.parent) || {}).type === 'uml.ActivityPartition' && AC_ARR(at.sel).includes(at.after) ? at.parent : null);
  const t = AC_PART(label), el = { id: acFreshId(model, t || AC_LOOK[entry.type][1]), type: entry.type, ...(t ? { label: t } : {}), ...(lane != null && entry.type !== 'uml.Comment' ? { parent: lane } : {}) };
  const make = opens => [{ op: 'add', element: { ...el, ...(opens != null ? { opensView: opens } : {}) }, view: view.id }];
  if (entry.type !== 'uml.CallBehaviorAction') return make();
  const vs = AC_ARR(model.views).filter(v => AC_OBJ(v) && v.diagram === 'uml.activity');
  return { pick: vs.map(v => String(labelOr(v.title, v.id))), then: i => make(vs[i].id) };
}
// remove: Shift + Delete on a partition keeps what it holds, which goes to the partition's own owner (S10). Delete hides a
// partition of the model; one the view holds as its own is deleted by Delete too, so it keeps what it holds as Shift + Delete does (audit 25)
function actRemove(model, view, ids, fromModel) {
  if (!AC_OBJ(view)) return null;
  // the view's own partitions and what they hold too (remove gets the model as it is: registry.js), audit 24; and every other
  // view's own nodes, which apply() deletes with a model partition in any view: each kept too (audit 52)
  const N = new Map(AC_ARR(everyOwn(model, view).model.nodes).filter(AC_OBJ).map(n => [n.id, n])), gone = new Set(AC_ARR(ids));
  const own = new Set(), put = x0 => { for (const s = [x0], seen = new Set(); s.length;) { const x = s.pop(); if (AC_OBJ(x) && typeof x.id === 'string' && !seen.has(x)) { seen.add(x); own.add(x.id); for (const y of AC_ARR(x.members)) s.push(y); } } }; // as the canvas's Delete reads them
  [...AC_ARR(view.nodes), ...AC_ARR(view.edges)].forEach(put);
  const del = fromModel ? gone : new Set([...gone].filter(id => own.has(id))), parts = [...del].filter(id => (N.get(id) || {}).type === 'uml.ActivityPartition'), partSet = new Set(parts);
  if (!parts.length) return null;
  const keepMemo = new Map();
  const keep = p0 => {
    if (keepMemo.has(p0)) return keepMemo.get(p0);
    const path = [], seen = new Set();
    let p = p0, res = null, hitCyc = false;
    while (p != null && del.has(p)) {
      if (keepMemo.has(p)) { res = keepMemo.get(p); break; }
      if (seen.has(p)) { hitCyc = true; break; }
      seen.add(p); path.push(p); p = (N.get(p) || {}).parent;
    }
    if (!hitCyc && !(p != null && del.has(p))) res = p != null && N.has(p) && !del.has(p) ? p : null;
    if (!hitCyc) for (let i = 0; i < path.length; i++) keepMemo.set(path[i], res);
    return res;
  };
  const cyc = new Set(), cState = new Map();
  for (const id0 of N.keys()) {
    if (cState.has(id0)) continue;
    const path = []; let p = id0;
    for (; p != null && N.has(p) && !cState.has(p); p = N.get(p).parent) { cState.set(p, 1); path.push(p); }
    if (p != null && cState.get(p) === 1) for (let k = path.indexOf(p); k < path.length; k++) cyc.add(path[k]);
    for (let k = 0; k < path.length; k++) cState.set(path[k], 2);
  }
  // the rest of a Delete as the canvas's: a model element is hidden, a model line only from a view that lists its lines, the subject never
  const reparents = [...N.values()].filter(n => !del.has(n.id) && partSet.has(n.parent)).map(n => ({ op: 'reparent', id: n.id, parent: cyc.has(n.id) ? null : keep(n.parent) }));
  const delCascade = new Set(del);
  const allEdges = [...AC_ARR(model.edges), ...AC_ARR(view.edges)].filter(AC_OBJ);
  const vnKids = new Map(), edgeByEnd = new Map();
  for (const n of AC_ARR(view.nodes)) if (AC_OBJ(n) && typeof n.id === 'string' && n.parent != null && !partSet.has(n.parent)) {
    let a = vnKids.get(n.parent); if (!a) vnKids.set(n.parent, a = []); a.push(n.id);
  }
  for (const e of allEdges) if (typeof e.id === 'string') {
    if (e.from != null) { let a = edgeByEnd.get(e.from); if (!a) edgeByEnd.set(e.from, a = []); a.push(e.id); }
    if (e.to != null) { let a = edgeByEnd.get(e.to); if (!a) edgeByEnd.set(e.to, a = []); a.push(e.id); }
  }
  const dq = [...delCascade];
  for (let i = 0; i < dq.length; i++) {
    const d = dq[i];
    for (const cid of vnKids.get(d) || []) if (!delCascade.has(cid)) { delCascade.add(cid); dq.push(cid); }
    for (const eid of edgeByEnd.get(d) || []) if (!delCascade.has(eid)) delCascade.add(eid);
  }
  const lines = new Set(AC_ARR(model.edges).filter(AC_OBJ).map(e => e.id)), rest = fromModel ? [] : [...gone].filter(id => !del.has(id) && !delCascade.has(id) && id !== view.subject && (!lines.has(id) || Array.isArray(view.edges)));
  return [...reparents, ...rest.map(id => ({ op: 'hide', id, view: view.id })), ...[...del].map(id => ({ op: 'delete', id }))];
}
// rename: F2 on a flow reads "name [guard]" (§7.2) and sets each part that changed; on anything else, null (set label)
function actRename(model, view, id, text) {
  const e = flowOf(model, view, id); // the view's own flow too (audit 19)
  if (!e || !AC_FLOWS.includes(e.type)) return null;
  return flowRename(e, text);
}
// owner: only a partition (or none) may own a node or partition; a comment has no owner (clearing a malformed parent is allowed)
function actOwner(model, view, id, parent) {
  const N = new Map();
  AC_ARR(model && model.nodes).forEach(n => { if (AC_OBJ(n) && typeof n.id === 'string' && !N.has(n.id)) N.set(n.id, n); });
  AC_ARR(AC_OBJ(view) && view.nodes).forEach(n => { if (AC_OBJ(n) && typeof n.id === 'string' && !N.has(n.id)) N.set(n.id, n); });
  const x = N.get(id); if (!x || x.from != null) return null;
  if ((x.parent ?? null) === (parent ?? null)) return [];
  const q = y => (AC_HAS(y.label) ? `${y.id} ("${y.label}")` : y.id);
  if (x.type === 'uml.Comment') return parent == null ? null : { error: `partition-owner: ${q(x)} is a comment and has no owner: a comment is in no lane` };
  if (parent == null) return null;
  const p = N.get(parent); if (!p) return { error: `No owner ${jsonText(parent)}` };
  if ((AC_NODE_SET.has(x.type) || x.type === 'uml.ActivityPartition') && p.type !== 'uml.ActivityPartition') return { error: `partition-owner: ${q(x)} cannot be owned by ${q(p)}, ${aKind(ACT_TYPE, p)}, not a partition` };
  return null;
}
// the Owner field: every partition of the model, by its name from the top
function actOwners(model, x) {
  if (!AC_OBJ(x) || x.from != null) return null;
  if (x.type === 'uml.Comment') return x.parent != null ? [] : null;
  if (!(AC_NODES.includes(x.type) || x.type === 'uml.ActivityPartition')) return null;
  const N = new Map(AC_ARR(model.nodes).filter(AC_OBJ).map(n => [n.id, n])), full = id => { const out = [], seen = new Set(); for (let p = id; p != null && N.has(p) && !seen.has(p); p = N.get(p).parent) { seen.add(p); out.unshift(acName(N.get(p))); } return out.join('::'); };
  return [...N.values()].filter(n => n.type === 'uml.ActivityPartition').map(n => ({ id: n.id, label: full(n.id) }));
}

/* Layout by business flow (docs/diagrams/notes/layout-flow.md section 7.2, section 12 step 10), read only in a view with
   arrange "flow": a control or object flow is a flow line and a comment link a dependency; the initial node first, a final
   node last, an object node (or data store) that only one action reads or writes in the band under the flow. Each by the
   view's flows, read once a view */
const actFlowRole = e => (AC_OBJ(e) && e.type === 'uml.CommentLink' ? 'dep' : 'branch');
const AC_ACTIONS = ['uml.Action', 'uml.CallBehaviorAction', 'uml.SendSignalAction', 'uml.AcceptEventAction'], AC_NEAR = new WeakMap();
function actZoneOf(x, model, view) {
  if (!AC_OBJ(x) || !AC_OBJ(view)) return null;
  if (x.type === 'uml.InitialNode') return 'first';
  if (x.type === 'uml.ActivityFinalNode' || x.type === 'uml.FlowFinalNode') return 'last';
  if (!AC_OBJECTS.includes(x.type)) return null;
  let by = AC_NEAR.get(view); if (!by || by.model !== model) { const I = actIndex(model, view); by = { model, near: new Map() }; AC_NEAR.set(view, by);
    I.lines.filter(e => AC_FLOWS.includes(e.type) && e.from !== e.to).forEach(e => [[e.from, e.to], [e.to, e.from]].forEach(([a, b]) => { const y = I.N.get(b);
      if (y && AC_ACTIONS.includes(y.type)) { const s = by.near.get(a) || new Set(); s.add(b); by.near.set(a, s); } })); }
  const near = by.near.get(x.id);
  return near && near.size === 1 ? 'under' : null;
}

/* ---- the type ---- */
const AC_ST = { key: 'stereotypes', label: 'Stereotypes', kind: 'list' }, AC_GUARD = { key: 'guard', label: 'Guard', kind: 'text' };
const acWordIdx = umlModelMemo(model => {
  const N = new Map();
  AC_ARR(model && model.nodes).forEach(n => { if (AC_OBJ(n) && n.id != null && !N.has(n.id)) N.set(n.id, n); });
  return N;
});
const acPdfIdx = umlViewMemo((model, view) => actIndex(model, view));
const ACT_TYPE = registerDiagramType('uml.activity', {
  title: 'activity diagram',
  elements: [['Action', 'Action'], ['InitialNode', 'Initial', false], ['ActivityFinalNode', 'Activity final', false], ['FlowFinalNode', 'Flow final', false],
    ['DecisionNode', 'Decision'], ['MergeNode', 'Merge'], ['ForkNode', 'Fork', false], ['JoinNode', 'Join', false], ['CallBehaviorAction', 'Call behaviour', true, 'uml.activity'],
    ['SendSignalAction', 'Send signal'], ['AcceptEventAction', 'Accept event'], ['ObjectNode', 'Object node'], ['DataStoreNode', 'Data store'], ['ActivityPartition', 'Partition'], ['Comment', 'Comment']]
    .map(([t, label, name, opens]) => ({ type: 'uml.' + t, label, ...(name === false ? { name: false } : {}), ...(opens ? { opens } : {}) })),
  lines: [{ type: 'uml.ControlFlow', label: 'Control flow' }, { type: 'uml.ObjectFlow', label: 'Object flow' }, { type: 'uml.CommentLink', label: 'Comment link' }],
  // Stereotypes on every element but a glyph with no text (initial, final, a bar), which draws none (audit 16)
  props: { ...Object.fromEntries(Object.keys(AC_LOOK).map(t => [t, ['initial', 'final', 'flow-final', 'bar'].includes(AC_LOOK[t][0]) ? [] : [AC_ST]])), 'uml.Comment': [], 'uml.ControlFlow': [AC_GUARD, AC_ST], 'uml.ObjectFlow': [AC_GUARD, AC_ST], 'uml.CommentLink': [] },
  layout: Object.assign(actGeo, { keepsRow: actKeeps }), // the canvas's Alt + an arrow writes no row the lanes override
  flowRole: actFlowRole,
  zoneOf: actZoneOf,
  draw: actDraw,
  owners: actOwners,
  member: { holds: () => false }, // nothing here draws members: the panel offers no Members rows (audit 18)
  validate: actProblems,
  rules: ACT_RULES,
  describe: actDescribe,
  unfolds: true, // a call behaviour action unfolds its activity in place (notes/milestone-2.md §6.3): a box, laid out as a block
  boxes: (model, view) => actIndex(model, view).boxes,
  edits: { connect: actConnect, moveTo: actMoveTo, add: actAdd, remove: actRemove, rename: actRename, owner: actOwner },
  // the PDF's tables (§15): a node's kind, and its partition
  word: (model, id) => { const x = acWordIdx(model).get(id); return x && (Object.hasOwn(AC_LOOK, x.type) || !x.type) ? acLook(x)[1] : null; }, // no type (or ""): "Element", as named (audits 28, 29)
  rows: (model, view, id) => { const I = acPdfIdx(model, view), l = I.N.has(id) ? I.laneOf(id) : null; return l != null ? [`in ${acName(I.N.get(l))}`] : null; },
});

export { ACT_TYPE, ACT_RULES, actFlowRole, actZoneOf, AC_NODES, actGeo, actProblems, actDescribe, actConnect, actMoveTo, actAdd, actRemove, actRename, actOwner, actOwners };
