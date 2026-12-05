import { apply } from '../core/apply.js';
import { copyOf, usedIds, jsonText, labelOr, propTextProblems, isGone } from '../core/model.js';
import { goneIn } from '../typed/draw.js';
import { everyOwn, heldBy, registerDiagramType } from '../core/registry.js';
import { esc, linesW, trimDash } from '../core/text.js';
import { SHAPE, r2 } from '../draw/shapes.js';
import { routeAudit } from '../layout/audit.js';
import { laneBands, laneOrder } from '../layout/lanes.js';
import { layoutTyped } from '../typed/layout.js';
import { cpPlace } from '../uml/component.js';
import { boxHead } from '../uml/owners.js';
import { bpmnGroupFrame, bpmnLabelSvg, bpmnLabels, bpmnName } from './notation.js';

/* ---------- the BPMN diagram, bpmn (work package 4b.3, notes/milestone-4b.md §3 to §8, §11) ----------
   model.md row 24 with the note's §3.1: pools (bpmn.Participant) and their lanes (bpmn.Lane members, nested by parent),
   activities, events, gateways, data, annotations and groups; sequence flows, message flows, associations and data
   associations. Drawn with src/bpmn/notation.js's shapes. Laid out by layoutTyped from the type's own ranking: cpPlace
   (src/uml/component.js) over the sequence flows, a boundary event's from its activity, and the message flows that close
   no cycle, an expanded sub-process a block (a box); then a lane pass of the type's own (§8.1) gives each lane its run of
   rows, a block and a pin kept whole, data in the lane of the first flow node it is associated with (decision 23), pools
   apart by an empty row: runs for laneBands (src/layout/lanes.js). A message flow to a pool goes to an invisible 2 px
   anchor in the empty row beside it (§7.2), its end slid onto the pool's border on the copy. A boundary event leaves the
   layout: its lines are its activity's, with fromPort (toPort), its side and portMin 32, the activity grown 16 px on each
   side that holds one (§6.2); on the copy the activity is drawn at its own size and the event a 32 px circle centred on its
   border, a node with its activity as owner. Pools, lanes and groups are left out of the layout and added back on the
   copy, as are the labels of events, gateways and data, outside their shapes (bpmnLabels). Nothing layoutTyped returned
   is changed (stage 4 §2.4). Laid out with repair: false and reroute: false (S16). Ships in lib/umlimator-all.js only. */

const BZ_OBJ = x => x !== null && typeof x === 'object' && !Array.isArray(x), BZ_ARR = x => (Array.isArray(x) ? x : []);
const BZ_HAS = x => x != null && String(x).trim() !== '', BZ_OWN = (o, k) => { try { return BZ_OBJ(o) && Object.hasOwn(o, k) ? o[k] : undefined; } catch { return undefined; } };
const BZ_EMPTY = Object.freeze([]), BZ_EMPTY_SET = new Set();
// memoize read-only PDF index/pic helpers per model or (model, view), handling both untouched models and withOwnNodes shallow clones
function bzModelMemo(make) {
  const byModel = new WeakMap(), byViews = new WeakMap();
  const tailSig = (ns, nn, maxOwn) => {
    const start = Math.max(0, nn - maxOwn), len = nn - start, out = [];
    const step = len <= 16 ? 1 : Math.ceil(len / 16);
    for (let i = start; i < nn; i += step) out.push([i, ns[i]]);
    if (len > 0 && out[out.length - 1][0] !== nn - 1) out.push([nn - 1, ns[nn - 1]]);
    return out;
  };
  return model => {
    const ns = BZ_OBJ(model) && Array.isArray(model.nodes) ? model.nodes : null;
    const es = BZ_OBJ(model) && Array.isArray(model.edges) ? model.edges : null;
    const vs = BZ_OBJ(model) && Array.isArray(model.views) ? model.views : null;
    const nn = ns ? ns.length : 0, en = es ? es.length : 0, n0 = nn ? ns[0] : undefined, nMid = nn ? ns[nn >> 1] : undefined, nLast = nn ? ns[nn - 1] : undefined;
    if (BZ_OBJ(model)) {
      const c = byModel.get(model);
      if (c && c.nodes === ns && c.edges === es && c.views === vs && c.nn === nn && c.en === en && c.n0 === n0 && c.nMid === nMid && c.nLast === nLast) return c.val;
    }
    if (vs) {
      const c = byViews.get(vs);
      if (c && c.ownCount > 0 && c.edges === es && c.nn === nn && c.en === en && c.n0 === n0 && c.nMid === nMid && c.nLast === nLast
        && (c.ownCount === 1 || (ns && c.tail.every(([i, x]) => ns[i] === x)))) return c.val;
    }
    let ownCount = 0, maxOwn = 0;
    if (vs) for (const v of vs) if (BZ_OBJ(v) && Array.isArray(v.nodes) && v.nodes.length > 0) { ownCount++; maxOwn += v.nodes.length; }
    const entry = { nodes: ns, edges: es, views: vs, nn, en, n0, nMid, nLast, ownCount, tail: ownCount > 1 && ns ? tailSig(ns, nn, maxOwn) : BZ_EMPTY, val: make(model) };
    if (BZ_OBJ(model)) byModel.set(model, entry);
    if (ownCount > 0 && vs) byViews.set(vs, entry);
    return entry.val;
  };
}
function bzViewMemo(make) {
  const byView = new WeakMap(), byModel = bzModelMemo(m => make(m, null));
  return (model, view) => {
    if (!BZ_OBJ(view)) return byModel(model);
    const ns = BZ_OBJ(model) && Array.isArray(model.nodes) ? model.nodes : null;
    const es = BZ_OBJ(model) && Array.isArray(model.edges) ? model.edges : null;
    const vs = BZ_OBJ(model) && Array.isArray(model.views) ? model.views : null;
    const nn = ns ? ns.length : 0, en = es ? es.length : 0, n0 = nn ? ns[0] : undefined, nMid = nn ? ns[nn >> 1] : undefined, nLast = nn ? ns[nn - 1] : undefined;
    const vn = Array.isArray(view.nodes) ? view.nodes : null, vnl = vn ? vn.length : 0;
    const ve = Array.isArray(view.edges) ? view.edges : null, vel = ve ? ve.length : 0;
    const vi = Array.isArray(view.nodeIds) ? view.nodeIds : null, vil = vi ? vi.length : 0;
    const vp = view.present, vd = view.diffMarks;
    const c = byView.get(view);
    if (c && c.en === en && c.vn === vn && c.vnl === vnl && c.ve === ve && c.vel === vel && c.vi === vi && c.vil === vil && c.vp === vp && c.vd === vd
      && (vnl > 0 ? (c.model === model || (c.views === vs && c.edges === es && c.nn === nn && c.n0 === n0 && c.nMid === nMid && c.nLast === nLast))
        : (c.model === model && c.nodes === ns && c.edges === es && c.views === vs && c.nn === nn && c.n0 === n0 && c.nMid === nMid && c.nLast === nLast && c.vnl === 0))) return c.val;
    const entry = { model, nodes: ns, edges: es, views: vs, nn, en, n0, nMid, nLast, vn, vnl, ve, vel, vi, vil, vp, vd, val: make(model, view) };
    byView.set(view, entry);
    return entry.val;
  };
}
const BZ = { gap: 48, rgap: 64, cut: 200, ring: 16, grow: 24 };
const BZ_POOL = 'bpmn.Participant', BZ_LANE = 'bpmn.Lane', BZ_SUB = 'bpmn.SubProcess', BZ_BE = 'bpmn.BoundaryEvent', BZ_GROUP = 'bpmn.Group', BZ_NOTE = 'bpmn.TextAnnotation';
const BZ_SEQ = 'bpmn.SequenceFlow', BZ_MSG = 'bpmn.MessageFlow', BZ_ASSOC = 'bpmn.Association', BZ_DATA_ASSOC = 'bpmn.DataAssociation', BZ_LINES = [BZ_SEQ, BZ_MSG, BZ_ASSOC, BZ_DATA_ASSOC];
const BZ_ACT = ['bpmn.Task', BZ_SUB, 'bpmn.CallActivity'], BZ_GATE = ['bpmn.ExclusiveGateway', 'bpmn.ParallelGateway'], BZ_DATA = ['bpmn.DataObject', 'bpmn.DataStoreReference'];
// two different pools: data in no pool may join an activity or event of any pool, so validate (data-ends), a line drawn
// (bzConnect) and a move (bzReown) refuse one rule (audit 20)
const bzTwoPools = (a, b) => a != null && b != null && a !== b;
const BZ_DEFS = { 'bpmn.StartEvent': ['none', 'message', 'timer'], 'bpmn.EndEvent': ['none', 'message', 'terminate'], 'bpmn.IntermediateCatchEvent': ['message', 'timer'],
  'bpmn.IntermediateThrowEvent': ['none', 'message'], [BZ_BE]: ['message', 'timer'] }; // §3.2, decision 21: a none throw event
const BZ_EVENTS = Object.keys(BZ_DEFS), BZ_FLOW = [...BZ_ACT, ...BZ_EVENTS, ...BZ_GATE], BZ_CATCH = ['bpmn.StartEvent', 'bpmn.IntermediateCatchEvent', BZ_BE];
const BZ_KINDS = [...BZ_FLOW, ...BZ_DATA, BZ_POOL, BZ_LANE, BZ_GROUP, BZ_NOTE]; // the subset's node types (§3.1)
// what may name a default flow (BPMN 2.0.2 10.6.2 and 10.3.1: an exclusive gateway's and an activity's `default`; a
// parallel gateway takes every flow, so has none): props.default, the id of one of its sequence flows out, the one taken
// when no condition on the others holds. It has no condition of its own; drawn with a slash near its source
const BZ_DEFAULTS = [...BZ_ACT, 'bpmn.ExclusiveGateway'];
const BZ_SHAPE = t => (BZ_EVENTS.includes(t) ? 'bpmn-event' : BZ_GATE.includes(t) ? 'bpmn-gateway' : t === 'bpmn.DataObject' ? 'bpmn-data' : t === 'bpmn.DataStoreReference' ? 'bpmn-store' : t === BZ_NOTE ? 'bpmn-note' : 'bpmn-task');
const BZ_OUT = ['bpmn-event', 'bpmn-gateway', 'bpmn-data', 'bpmn-store']; // their names drawn outside (§9.2)
// null-prototype: a side read from the model ('toString', say) finds no inherited value
const BZ_PIN = { __proto__: null, left: 'L', right: 'R', top: 'T', bottom: 'B' }, BZ_NAME = { __proto__: null, L: 'left', R: 'right', T: 'top', B: 'bottom' }, BZ_TURN = { __proto__: null, L: 'T', T: 'L', R: 'B', B: 'R' };
const BZ_V = { __proto__: null, L: [-1, 0], R: [1, 0], T: [0, -1], B: [0, 1] };
const bzProps = x => (BZ_OBJ(x && x.props) ? x.props : {});
const bzLabel = x => String((x ? labelOr(x.label, x.id) : null) ?? ''); // a pool, lane or group labelled "" by its id (audit 34)
const bzPlural = (k, w) => `${k} ${k === 1 ? w : w + 's'}`;
const bzDef = x => (BZ_HAS(bzProps(x).definition) ? String(bzProps(x).definition) : 'none');
const bzDocOf = x => (BZ_HAS(bzProps(x).documentation) ? [String(bzProps(x).documentation).trim()] : []);
const bzRefs = x => BZ_ARR(bzProps(x).categoryValueRef).filter(BZ_HAS).map(String);
// a sequence flow's condition, which the model keeps where the XML reader put it (ext.bpmn.condition, read as plain)
const bzCond = e => { const b = BZ_OBJ(e) && BZ_OBJ(e.ext) && BZ_OBJ(e.ext.bpmn) ? e.ext.bpmn : null; return !!b && Object.hasOwn(b, 'condition'); };
// a node's drawing input (notation.js §9.4): its type, name and the props its look reads
const bzLook = (x, open) => { const p = bzProps(x); return { type: x.type, label: x.label ?? '', shape: open ? 'bpmn-frame' : BZ_SHAPE(x.type),
  ...(BZ_HAS(p.taskType) ? { taskType: p.taskType } : {}), ...(BZ_EVENTS.includes(x.type) ? { definition: bzDef(x) } : {}), ...(x.type === BZ_BE ? { cancelActivity: p.cancelActivity !== false } : {}) }; };
const bzWord = x => bpmnName({ ...bzLook(x), label: '' }).trim();
const bzA = (w, cap) => `${/^[aeiou]/i.test(w) ? (cap ? 'An' : 'an') : cap ? 'A' : 'a'} ${w}`; // "a start event", "an end event"

/* ---- the model read: nodes, lanes (members of a pool), lines; each element's owner up to its pool ---- */
// the items an open box holds, the open boxes in it read through, in order: on a list of its own, not by recursion (audit
// bh1: 3,000 nested sub-processes overflowed the call stack in layout and export)
const bzLeaves = (open, holds) => x => { const out = [], st = [x]; while (st.length) { const y = st.pop(); if (open.has(y)) { const h = holds(y); for (let i = h.length - 1; i >= 0; i--) st.push(h[i]); } else out.push(y); } return out; };
function bzNav(N, L) {
  const el = id => N.get(id) || (L.get(id) || {}).x, ty = id => (el(id) || {}).type;
  // a lane's owner: its parent lane of the same pool, else its pool; a node's: its parent
  const up = id => { if (L.has(id)) { const { x, pool } = L.get(id); return L.has(x.parent) && L.get(x.parent).pool === pool && x.parent !== id ? x.parent : pool; } return (N.get(id) || {}).parent; };
  const chain = id => { const out = [], seen = new Set([id]); for (let p = up(id); p != null && el(p) && !seen.has(p); p = up(p)) { seen.add(p); out.push(p); } return out; };
  // the first owner up id's chain that `is` picks (chain(id).find(is)), worked out once per id: chain() for each call cost
  // n times the depth, and 27,000 nested sub-processes kept validate() busy for minutes (audit bh1). An owner on a loop of
  // parents has the loop's others as its chain; one below a loop, what is above it and the whole loop
  const nearest = is => { const memo = new Map(); return id => { if (memo.has(id)) return memo.get(id);
    const path = [id], seen = new Map([[id, 0]]); let q = up(id), hit = null;
    for (; q != null && el(q); q = up(q)) { if (seen.has(q)) break; if (is(q)) { hit = q; break; } if (memo.has(q)) { hit = memo.get(q); break; } seen.set(q, path.length); path.push(q); }
    let k = path.length; // where a loop starts on the path, if the walk met one
    if (q != null && el(q) && seen.has(q)) { k = seen.get(q); const c = path.slice(k), m = c.length; let next = null;
      for (let j = 2 * m - 1; j >= 0; j--) { if (j < m) memo.set(c[j], next != null && next - j < m ? c[next % m] : null); if (is(c[j % m])) next = j; }
      hit = is(c[0]) ? c[0] : memo.get(c[0]); }
    // an owner never finds itself up its own chain: one on a loop whose owner above already found it there finds none
    for (let i = k - 1; i >= 0; i--) { memo.set(path[i], hit === path[i] ? null : hit); if (is(path[i])) hit = path[i]; }
    return memo.get(id); }; };
  const poolUp = nearest(p => ty(p) === BZ_POOL), laneUp = nearest(p => L.has(p)), levelUp = nearest(p => ty(p) === BZ_SUB || ty(p) === BZ_POOL);
  const poolOf = id => (L.has(id) ? L.get(id).pool : ty(id) === BZ_POOL ? id : poolUp(id) ?? null);
  const laneIn = id => laneUp(id) ?? null;
  // a flow node's process level (sequence-scope): its nearest sub-process, else its pool, else none
  const level = id => levelUp(id) ?? null;
  // an owner whose parents lead back to it (validate's "ends up inside itself"): never drawn open, so nothing nests in a loop.
  // The owners on a loop found once, in one walk up from each element (chain() per owner was n times the depth, audit bh1)
  let loops = null; const looped = id => { if (!loops) { loops = new Set(); const st = new Map();
    for (const s of [...N.keys(), ...L.keys()]) { const path = []; let p = s; for (; p != null && el(p) && !st.has(p); p = up(p)) { st.set(p, 1); path.push(p); }
      if (p != null && st.get(p) === 1) path.slice(path.indexOf(p)).forEach(x => loops.add(x)); path.forEach(x => st.set(x, 2)); } }
    return loops.has(id); };
  // a line's end as its card names it: a pool, lane or group with no name by its id (bzLabel), a flow node by its kind (audit 35:
  // a message flow to an unnamed pool was "from pool", where the pool's card and the PDF say its id)
  const called = id => { const x = el(id); return x ? (BZ_HAS(x.label) ? String(x.label) : [BZ_POOL, BZ_LANE, BZ_GROUP].includes(x.type) ? bzLabel(x) : bzWord(x).toLowerCase()) : String(id); };
  // a line that is its source's default flow: a sequence flow its source (an exclusive gateway or an activity) names as props.default
  const isDefault = e => BZ_OBJ(e) && e.type === BZ_SEQ && typeof e.id === 'string' && BZ_DEFAULTS.includes(ty(e.from)) && bzProps(el(e.from)).default === e.id;
  // each pool's lanes in the model's order, gathered once (a scan of every lane per flow node was n times the lanes)
  let byPool = null; const lanesOf = p => { if (!byPool) { byPool = new Map(); L.forEach((v, id) => { if (!byPool.has(v.pool)) byPool.set(v.pool, []); byPool.get(v.pool).push(id); }); }
    return byPool.get(p) || BZ_EMPTY; };
  return { el, ty, up, chain, poolOf, laneIn, level, looped, called, isDefault, lanesOf };
}
function bzIndex(model, view) {
  const N = new Map(), L = new Map(), E = new Map(), path = new Map();
  const putNode = (n, np) => {
    if (!BZ_OBJ(n) || typeof n.id !== 'string' || N.has(n.id) || L.has(n.id)) return;
    N.set(n.id, n); path.set(n.id, np);
    if (n.type === BZ_POOL) BZ_ARR(n.members).forEach((m, j) => {
      if (BZ_OBJ(m) && m.type === BZ_LANE && typeof m.id === 'string' && !L.has(m.id) && !N.has(m.id)) { L.set(m.id, { x: m, pool: n.id }); path.set(m.id, `${np}.members[${j}]`); }
    });
  };
  BZ_ARR(model && model.nodes).forEach((n, i) => putNode(n, `nodes[${i}]`));
  // with a view, its own nodes (view.nodes objects, as add ... in: 'view' makes them) after the model's: one a model id takes is that one (audit 22)
  const vi = BZ_OBJ(view) ? BZ_ARR(model && model.views).indexOf(view) : -1, at = BZ_OBJ(view) ? (vi >= 0 ? `views[${vi}]` : `views[${BZ_ARR(model && model.views).findIndex(v => BZ_OBJ(v) && v.id === view.id)}]`) : '';
  if (BZ_OBJ(view)) BZ_ARR(view.nodes).forEach((n, j) => putNode(n, `${at}.nodes[${j}]`));
  BZ_ARR(model && model.edges).forEach((e, i) => { if (BZ_OBJ(e) && typeof e.id === 'string' && !E.has(e.id)) { E.set(e.id, e); path.set(e.id, `edges[${i}]`); } });
  // with a view, its own lines too (view.edges objects), which bzPic draws as it draws the model's; one a model line's id
  // takes is that one. Per view, so two views' own lines never meet (audit 21, as stProblems and ucProblems since audit 20)
  if (BZ_OBJ(view)) {
    BZ_ARR(view.edges).forEach((e, j) => { if (BZ_OBJ(e) && typeof e.id === 'string' && BZ_LINES.includes(e.type) && !E.has(e.id)) { E.set(e.id, e); path.set(e.id, `${at}.edges[${j}]`); } }); }
  return { N, L, E, path, ...bzNav(N, L) };
}

/* ---- the view read: its pools and lanes (the bands), boundary events and their activities, expanded sub-processes (boxes),
   the items laid out, the lines and their ends, each item's lane ---- */
function bzPic(model, view) {
  const I = bzIndex(model, view), ids = [...new Set(BZ_ARR(view && view.nodeIds).filter(id => I.N.has(id)))], shown = new Set(ids);
  const pools = ids.filter(id => I.ty(id) === BZ_POOL), poolSet = new Set(pools), groups = ids.filter(id => I.ty(id) === BZ_GROUP);
  const lanes = pools.flatMap((p, k) => [{ id: p, order: k }, ...I.lanesOf(p).map((id, j) => ({ id, parent: I.up(id), order: j }))]), band = new Set(lanes.map(l => l.id));
  const be = new Map(), beByHost = new Map();
  ids.forEach(id => { const h = bzProps(I.N.get(id)).attachedTo;
    if (I.ty(id) === BZ_BE && shown.has(h) && BZ_ACT.includes(I.ty(h))) { be.set(id, h); let a = beByHost.get(h); if (!a) beByHost.set(h, a = []); a.push(id); } });
  const beOf = h => beByHost.get(h) || BZ_EMPTY;
  // each owner looked at once: one already walked had its own owners walked with it (up its chain one at a time: chain()
  // built the whole of it first, n times the depth, audit bh1)
  const open = new Set(), went = new Set(); ids.forEach(id => { if (I.ty(id) !== BZ_POOL && I.ty(id) !== BZ_GROUP && !be.has(id)) for (let p = I.up(id), seen = new Set([id]); p != null && I.el(p) && !seen.has(p); p = I.up(p)) { seen.add(p); if (went.has(p)) break; went.add(p); if (shown.has(p) && I.ty(p) === BZ_SUB && !I.looped(p)) open.add(p); } });
  // the expanded sub-process it is drawn in: the first open one up its chain, kept for each id walked (an open one is in no loop)
  const own = new Map(), owner = id => { if (own.has(id)) return own.get(id); const path = [id]; let p = I.up(id), o = null;
    for (const seen = new Set(path); p != null && I.el(p) && !seen.has(p); p = I.up(p)) { if (open.has(p) || own.has(p)) { o = open.has(p) ? p : own.get(p); break; } seen.add(p); path.push(p); }
    path.forEach(x => own.set(x, o)); return o; };
  const items = ids.filter(id => I.ty(id) !== BZ_POOL && I.ty(id) !== BZ_GROUP && !be.has(id) && !open.has(id)), laid = new Set([...items, ...open]);
  const list = Array.isArray(view && view.edges) ? [...new Set(view.edges.map(x => (typeof x === 'string' ? I.E.get(x) : x)))] : [...I.E.values()].filter(e => BZ_LINES.includes(e.type));
  const both = id => shown.has(id) || (I.L.has(id) && shown.has(I.L.get(id).pool)), said = list.filter(e => BZ_OBJ(e) && BZ_LINES.includes(e.type) && both(e.from) && both(e.to));
  // a listed line of another kind between two things shown: drawn plain where its ends are laid, said as not drawn where not (audit 29)
  const foreign = list.filter(e => BZ_OBJ(e) && typeof e.id === 'string' && !BZ_LINES.includes(e.type) && both(e.from) && both(e.to));
  const end = (id, msg) => (laid.has(id) ? { at: id } : be.has(id) ? { at: be.get(id), port: id } : msg && poolSet.has(id) ? { pool: id } : null);
  // ponytail: a line between two pools, or from a boundary event to its own activity, is not drawn (a rework loop); drawing
  // either needs a route of the type's own
  const lines = list.filter(e => BZ_OBJ(e) && typeof e.id === 'string').map(e => ({ e, f: end(e.from, e.type === BZ_MSG), t: end(e.to, e.type === BZ_MSG) }))
    .filter(l => l.f && l.t && !(l.f.pool && l.t.pool) && !(l.f.at != null && l.f.at === l.t.at && (l.f.port || l.t.port)));
  const bandOf = id => { const l = I.ty(id) === BZ_POOL ? null : I.laneIn(id); if (l != null && band.has(l)) return l; const p = I.poolOf(id); return p != null && band.has(p) ? p : null; };
  // decision 23: data and annotations in the lane of the first flow node they are associated with, else their pool's own run
  const dataOf = ls => { const m = new Map(), adj = new Map();
    for (const l of ls) { if (l.e.type !== BZ_ASSOC && l.e.type !== BZ_DATA_ASSOC) continue;
      if (l.f.at != null && !l.f.port) { let a = adj.get(l.f.at); if (!a) adj.set(l.f.at, a = []); a.push(l.t); }
      if (l.t.at != null && !l.t.port) { let a = adj.get(l.t.at); if (!a) adj.set(l.t.at, a = []); a.push(l.f); } }
    for (const id of items) { if (!BZ_DATA.includes(I.ty(id)) && I.ty(id) !== BZ_NOTE) continue; const p = I.poolOf(id);
      let by; for (const o of adj.get(id) || BZ_EMPTY) { const oa = o && o.at;
        if (oa != null && BZ_FLOW.includes(I.ty(oa)) && bandOf(oa) != null && ((p == null && I.ty(id) === BZ_NOTE) || I.poolOf(oa) === p)) { by = oa; break; } }
      m.set(id, by != null ? { lane: bandOf(by), by } : { lane: p != null && band.has(p) ? p : null }); }
    return m; };
  const dataLane = dataOf(lines);
  const lo = new Map(), laneOf = id => (lo.has(id) ? lo.get(id) : lo.set(id, dataLane.has(id) ? dataLane.get(id).lane : bandOf(id)).get(id));
  // each lane's and pool's element count: what it draws (laneOf, so data and notes too), its nested lanes' with it
  // not one diff() drew back removed: the model after's count on the diff page (audit 55), nor one taken out of the view (audit 56)
  const gone = goneIn(view, I.el);
  // data and a note counted in the lane the model after draws them in: by their live associations alone (audit 56)
  const liveData = dataOf(lines.filter(l => !isGone(l.e) && ![l.f.at, l.t.at].some(a => a != null && gone(a)))), countLane = i => (liveData.has(i) ? liveData.get(i).lane : laneOf(i));
  // a boundary event on an activity taken out stands alone in the model after's view, so it counts there (audit 56)
  const loose = [...be].filter(([b, a]) => gone(a) && !gone(b)).map(([b]) => b);
  const inLane = new Map(); [...items, ...open, ...loose].filter(i => !gone(i)).forEach(i => { const l = countLane(i); if (l != null) [l, ...I.chain(l)].forEach(p => inLane.set(p, (inLane.get(p) || 0) + 1)); });
  const held = new Map(); [...items, ...open].forEach(x => { const o = owner(x); held.has(o) ? held.get(o).push(x) : held.set(o, [x]); });
  const holds = o => held.get(o) || [];
  let gm = null; const EMPTY_GRP = { ids: BZ_EMPTY, set: BZ_EMPTY_SET, live: 0 };
  const groupOf = gid => { if (!gm) { gm = new Map();
    for (const i of ids) { const refs = bzRefs(I.el(i)); if (!refs.length) continue; const seenG = refs.length > 1 ? new Set() : null;
      for (const g of refs) { if (seenG) { if (seenG.has(g)) continue; seenG.add(g); }
        let entry = gm.get(g); if (!entry) gm.set(g, entry = { ids: [], set: new Set(), live: 0 });
        entry.ids.push(i); entry.set.add(i); if (!gone(i)) entry.live++; } } }
    return gm.get(gid) || EMPTY_GRP; };
  let pl = null; const poolLanes = pid => { if (!pl) { pl = new Map();
    for (const l of laneOrder(lanes)) { const p = I.poolOf(l.id); if (l.id === p) continue; let a = pl.get(p); if (!a) pl.set(p, a = []); a.push(l); } }
    return pl.get(pid) || BZ_EMPTY; };
  const boxes = ids.filter(id => open.has(id)).map(id => { const x = I.N.get(id), o = owner(id);
    return boxHead({ id, label: bzLabel(x), title: bzLabel(x), nodeIds: holds(id).filter(k => !open.has(k)), ...(o != null ? { parent: o } : {}), shape: 'bpmn-frame', aria: bpmnName(bzLook(x, true)) }); });
  return { I, ids, shown, pools, groups, lanes, band, be, beOf, open, owner, items, lines, said, foreign, laneOf, dataLane, holds, boxes, inLane, gone, groupOf, poolLanes };
}

// accessible names (§9.4): "Service task Take payment, in Sales"; "Timer boundary event No answer, on Take payment"; "Pool
// Bookshop, 2 lanes, 17 elements"; "Lane Sales of Bookshop, 12 elements"; "Group Dispatch, round 3 elements"
function bzNodeName(P, id) {
  const { I } = P, x = I.el(id); if (!x) return String(id);
  // the model after's counts on the diff page (audits 55, 56): its live lanes, live elements, a group's live members
  if (x.type === BZ_POOL) { const ls = I.lanesOf(id).filter(l => !isGone(I.el(l))).length, k = P.inLane.get(id) || 0;
    return `Pool ${bzLabel(x)}${ls ? ', ' + bzPlural(ls, 'lane') : ''}${!ls && !k ? ', a black box' : ', ' + bzPlural(k, 'element')}`; }
  if (I.L.has(id)) return `Lane ${bzLabel(x)} of ${bzLabel(I.el(I.L.get(id).pool))}, ${bzPlural(P.inLane.get(id) || 0, 'element')}`;
  if (x.type === BZ_GROUP) return `Group ${bzLabel(x)}, round ${bzPlural(P.groupOf(id).live, 'element')}`;
  const name = bpmnName(bzLook(x, P.open.has(id))), lane = P.laneOf(id);
  if (P.be.has(id)) return `${name}, on ${I.called(P.be.get(id))}`;
  return name + (lane != null ? `, in ${bzLabel(I.el(lane))}` : '');
}
const BZ_LINE_WORD = { [BZ_SEQ]: 'Sequence flow', [BZ_MSG]: 'Message flow', [BZ_ASSOC]: 'Association', [BZ_DATA_ASSOC]: 'Data association' };
const bzLineName = (I, e) => `${(Object.hasOwn(BZ_LINE_WORD, e.type) && BZ_LINE_WORD[e.type]) || 'Line'} from ${I.called(e.from)} to ${I.called(e.to)}${BZ_HAS(e.label) ? `, named ${String(e.label).trim()}` : ''}${I.isDefault(e) ? ', the default flow' : ''}`;
// each line kind's ends (§7.1): a sequence flow's filled arrow; a message flow dashed, an open circle at its source and a
// hollow triangle at its target; an association dotted, open arrowheads by its direction; a data association dotted
const bzEnds = (e, dflt) => { if (e.type === BZ_MSG) return { from: 'circle', to: 'triangle', dashed: true };
  if (e.type === BZ_ASSOC) { const d = bzProps(e).direction; return { from: d === 'both' ? 'open' : 'none', to: d === 'one' || d === 'both' ? 'open' : 'none', dashed: 'dot' }; }
  // a listed line of another kind (a uml.Dependency): plain, never a sequence flow's filled arrow (audit 28)
  return e.type === BZ_DATA_ASSOC ? { from: 'none', to: 'open', dashed: 'dot' } : e.type === BZ_SEQ ? { from: dflt ? 'slash' : 'none', to: 'arrow' } : { from: 'none', to: 'none' }; }; // a default flow: a slash near its source

/* ---- the legend: each line kind drawn ---- */
const BZ_KEYS = [[BZ_SEQ, '<path d="M2 8H17"/><path d="M17 4L26 8L17 12Z" fill="var(--um-muted)"/>', 'the order of steps in one pool'],
  [BZ_MSG, '<circle cx="5" cy="8" r="3" fill="var(--um-stage-bg)"/><path d="M8 8H16" stroke-dasharray="3 2"/><path d="M16 3L26 8L16 13Z" fill="var(--um-stage-bg)"/>', 'a message between pools'],
  [BZ_ASSOC, '<path d="M2 8H26" stroke-dasharray="1 2"/>', 'a note or link to an element'], [BZ_DATA_ASSOC, '<path d="M2 8H25" stroke-dasharray="1 2"/><path d="M17 4L26 8L17 12" fill="none"/>', 'data read or written']];
const BZ_DEFAULT_KEY = ['Default flow', '<path d="M2 8H17"/><path d="M5 4L10 12"/><path d="M17 4L26 8L17 12Z" fill="var(--um-muted)"/>', 'taken when no other way out\'s condition holds'];
const bzLegend = (types, dflt) => [...BZ_KEYS.filter(([t]) => types.has(t)).map(([t, svg, says]) => `<span class="lgi" title="${esc(BZ_LINE_WORD[t] + ' — ' + says)}"><svg class="lgs" viewBox="0 0 28 16" aria-hidden="true"><g stroke="var(--um-muted)" stroke-width="1.4" stroke-linejoin="round" fill="none">${svg}</g></svg><b>${esc(BZ_LINE_WORD[t])}</b><span>${esc(says)}</span></span>`),
  ...(dflt ? [BZ_DEFAULT_KEY].map(([w, svg, says]) => `<span class="lgi" title="${esc(w + ' — ' + says)}"><svg class="lgs" viewBox="0 0 28 16" aria-hidden="true"><g stroke="var(--um-muted)" stroke-width="1.4" stroke-linejoin="round" fill="none">${svg}</g></svg><b>${esc(w)}</b><span>${esc(says)}</span></span>`) : []),
  // a line of another kind, drawn plain (bzEnds): "Line" with that plain swatch, as the other typed views key it (audit 28)
  ...([...types].some(t => !BZ_LINES.includes(t)) ? [`<span class="lgi" title="${esc('Line — ' + BZ_OTHER_SAYS)}"><svg class="lgs" viewBox="0 0 28 16" aria-hidden="true"><g stroke="var(--um-muted)" stroke-width="1.4" stroke-linejoin="round" fill="none"><path d="M2 8H26"/></g></svg><b>Line</b><span>${BZ_OTHER_SAYS}</span></span>`] : [])];
const BZ_OTHER_SAYS = 'a kind of line this view does not draw as its own';

/* ---- the view laid out: { model, view, pos, memo } (§5, §6, §7.2, §8) ---- */
/* The lane pass sets what a pin would: data drawn beside its flow node takes no pin at all, an item with no other item of its lane
   in its columns keeps its row whatever its pin says, and a step the ranking and the lane pass settle back (the first or last
   item of a lane's rows stepped outward) moves nothing. The canvas's Alt + an arrow writes no pin there and says
   this (keepsRank, keepsRow), where it wrote one that moved nothing (audits 64 and 65) */
function bzKeeps(model, view, id, geo, d) {
  const P = bzPic(model, view), by = BZ_OBJ(geo) && BZ_OBJ(geo.byId) ? geo.byId : {}, top = P.holds(null), n = by[id];
  if (!P.lanes.length || !top.includes(id) || !Object.hasOwn(by, id) || !Array.isArray(d) || !(d[0] || d[1])) return null;
  // the pin the canvas would write, laid out (the ranking and the lane pass, bzCells) against the pins as they are, on the grid
  // as the host puts them (onGrid): a pin's row also feeds the ranking, so whether it moves anything is asked, never assumed
  // (audit 65: the first or last item of a lane's rows stepped outward, or one the lane pass settles back, wrote a pin that
  // moved nothing). A cell a pin names already is the canvas's to step over: not asked
  const lim = BZ_ARR(view.nodeIds).length + 64, grid = x => Math.max(-lim, Math.min(lim, x || 0));
  const L = Object.fromEntries(Object.entries(BZ_OBJ(view.layout) ? view.layout : {}).filter(([, p]) => Array.isArray(p) && typeof p[0] === 'number' && typeof p[1] === 'number').map(([k, p]) => [k, [grid(p[0]), grid(p[1])]]));
  const c = n && n.col + d[0], r = n && n.row + d[1];
  if (!Number.isFinite(c) || !Number.isFinite(r) || Object.values(L).some(p => p[0] === c && Math.abs(p[1] - r) < 1)) return null;
  const flat = o => Object.keys(o || {}).sort().map(k => `${k}\u0000${o[k]}`).join('\u0001'); // a map's entries in key order, a cell as "col,row"
  const F = bzFlow(model, view, P); let now, then; try { now = bzCells(P, L, F); then = bzCells(P, { ...L, [id]: [c, r] }, F); } catch { return null; }
  if (!['at', 'runs', 'spans'].every(k => flat(now[k]) === flat(then[k]))) return null;
  // why, said: data beside its flow node, an item alone in its lane's columns, or one its lane stacks back
  const beside = x => (P.dataLane.get(x) || {}).by, b = beside(id);
  if (b != null) return `${P.I.called(id)} is drawn beside ${P.I.called(b)}, the flow node it is associated with`;
  if (!d[1]) return `${P.I.called(id)} keeps its column: the flows into and out of it rank it there`;
  const leaves = bzLeaves(P.open, P.holds), cols = x => leaves(x).map(i => (Object.hasOwn(by, i) ? by[i].col : NaN)).filter(Number.isFinite);
  const mine = cols(id), l = P.laneOf(id), lane = l == null ? 'no lane' : P.I.called(l), c0 = Math.min(...mine), c1 = Math.max(...mine);
  return top.some(x => x !== id && beside(x) == null && P.laneOf(x) === l && cols(x).some(k => k >= c0 && k <= c1))
    ? `${P.I.called(id)} keeps its place in ${lane}: the lane stacks its items in their columns from its first row; the Owner field, or a drag into another lane, moves it to another lane`
    : `${P.I.called(id)} is the only item of ${lane} here: the Owner field, or a drag into another lane, moves it to another lane`;
}
/* each item's cell [col, row] (at) as the view draws it, from the pins: ranked (cpPlace), then the lane pass; with each lane's run
   of rows and each pool's (spans). bzGeo draws from it, and bzKeeps asks it whether a step's pin would move anything (audit 65) */
/* Layout by business flow (docs/diagrams/notes/layout-flow.md sections 6.1 and 7.2, section 12 step 10), read only in a view
   with arrange "flow". The main flow: from a start event (the one whose flow is longest), each step its default flow
   (props.default, an exclusive gateway's or an activity's) when that leads to an item not yet on it, else the first sequence
   flow out (in the view's order of lines) to an item not yet on it, until an end event. An association or a data association
   is a dependency (it ranks nothing: cpPlace never ranked one), a sequence flow on the main flow is main; a start event goes
   first and an end event last (in the main flow's pool, and not one a message flow meets, which keeps the message's column:
   moved, it crossed more lines in tests/bpmn-stress.json), data objects and data stores under, which the lane pass draws
   beside their flow node already. The main flow's items hold one row in cpPlace's ranking (its anchors); the lane pass then
   stacks each lane's items from its first row as before, so a main flow that changes lanes changes rows, and a branch item
   alone in its column may take the main row there (kept free, it crossed more lines in tests/bpmn-stress.json) */
const BZ_MAINS = new WeakMap();
function bzMain(model, view, P0) {
  let c = BZ_MAINS.get(view); if (c && c.model === model) return c.main;
  const P = P0 || bzPic(model, view), seq = P.lines.filter(l => l.e.type === BZ_SEQ && l.f.at != null && l.t.at != null && l.f.at !== l.t.at);
  const seqOut = new Map();
  for (const l of seq) { if (l.f.port) continue; let a = seqOut.get(l.f.at); if (!a) seqOut.set(l.f.at, a = []); a.push(l); }
  // an activity's step is its own flow out: a boundary event's (l.f.port) is an exception path, whatever the edge order (audit 66)
  const walk = start => { const ids = [], lines = new Set();
    for (let cur = start, seen = new Set(); cur != null && !seen.has(cur);) { seen.add(cur); ids.push(cur); if (P.I.ty(cur) === 'bpmn.EndEvent') break;
      const d = BZ_DEFAULTS.includes(P.I.ty(cur)) ? bzProps(P.I.el(cur)).default : null, outs = seqOut.get(cur) || BZ_EMPTY;
      const l = (d != null && outs.find(x => x.e.id === d && !seen.has(x.t.at))) || outs.find(x => !seen.has(x.t.at)); if (!l) break; lines.add(l.e.id); cur = l.t.at; }
    return { ids, lines }; };
  // the start event whose path is longest (the first of equals): a collaboration's main process, not a customer's two steps
  const main = P.items.filter(id => P.I.ty(id) === 'bpmn.StartEvent').map(walk).reduce((a, b) => (b.ids.length > a.ids.length ? b : a), { ids: [], lines: new Set() });
  BZ_MAINS.set(view, { model, main }); return main;
}
const bzFlowRole = (e, model, view) => !BZ_OBJ(e) ? null : e.type === BZ_ASSOC || e.type === BZ_DATA_ASSOC ? 'dep' : BZ_OBJ(view) && e.type === BZ_SEQ && bzMain(model, view).lines.has(e.id) ? 'main' : 'branch';
const bzZoneOf = x => !BZ_OBJ(x) ? null : x.type === 'bpmn.StartEvent' ? 'first' : x.type === 'bpmn.EndEvent' ? 'last' : BZ_DATA.includes(x.type) ? 'under' : null;
// an arranged view's main items and zones, for cpPlace (bzCells); null in any other view
function bzFlow(model, view, P) {
  if (!BZ_OBJ(view) || view.arrange !== 'flow') return null;
  const M = bzMain(model, view, P), on = new Set(M.ids), ov = BZ_OBJ(view.nodeOverrides) ? view.nodeOverrides : {}, zone = Object.create(null), ZS = ['first', 'flow', 'last', 'under'];
  // zones in the main flow's pool only (or in no pool): another pool's end event is not drawn past this one's flow
  const pool = M.ids.length ? P.I.poolOf(M.ids[0]) : undefined;
  const msg = new Set(P.lines.filter(l => l.e.type === BZ_MSG).flatMap(l => [l.f.at, l.t.at])); // an event a message flow meets keeps its column: the message's
  P.items.forEach(id => { if (!M.ids.length || P.I.poolOf(id) !== pool) return; const x = P.I.el(id) || {}, o = BZ_OBJ(ov[id]) ? ov[id] : {}, own = ZS.includes(o.zone) ? o.zone : ZS.includes(x.zone) ? x.zone : null;
    const z = own || (view.zones === false ? null : bzZoneOf(x)); if (!msg.has(id) && (z === 'first' && (!on.has(id) || M.ids[0] === id) || z === 'last' && (!on.has(id) || M.ids.at(-1) === id))) zone[id] = z; });
  const under = Object.create(null); P.lines.filter(l => (l.e.type === BZ_DATA_ASSOC || l.e.type === BZ_ASSOC) && l.f.at != null && l.t.at != null).forEach(l => [[l.f.at, l.t.at], [l.t.at, l.f.at]].forEach(([a, b]) => {
    if (a !== b && BZ_DATA.includes(P.I.ty(a)) && !(view.zones === false && !ZS.includes((BZ_OBJ(ov[a]) ? ov[a] : {}).zone))) (under[a] ||= []).push(b); }));
  return { anchor: on, zone, under, role: l => (l.e ? bzFlowRole(l.e, model, view) : 'branch') };
}
function bzCells(P, pins, F) {
  const { open, lines } = P, pic = { open, holds: P.holds, owner: P.owner }, leaves = bzLeaves(open, P.holds);
  // ranked: the sequence flows (a boundary event's from its activity), then each message flow between laid-out items that closes no cycle
  const links = [], adj = new Map(), firstEdge = new Map();
  const addAdj = (a, b) => { let s = adj.get(a); if (!s) adj.set(a, s = new Set()); s.add(b); };
  for (const l of lines) {
    if (l.f.at == null || l.t.at == null) continue;
    let toMap = firstEdge.get(l.f.at); if (!toMap) firstEdge.set(l.f.at, toMap = new Map());
    if (!toMap.has(l.t.at)) toMap.set(l.t.at, l.e);
    if (l.e.type === BZ_SEQ) { links.push([l.f.at, l.t.at]); addAdj(l.f.at, l.t.at); }
  }
  const reach = (a, b) => { const seen = new Set([a]), q = [a]; while (q.length) { const u = q.pop(); if (u === b) return true; for (const t of adj.get(u) || BZ_EMPTY_SET) if (!seen.has(t)) { seen.add(t); q.push(t); } } return false; };
  for (const l of lines) { if (l.e.type === BZ_MSG && l.f.at != null && l.t.at != null && !reach(l.t.at, l.f.at)) { links.push([l.f.at, l.t.at]); addAdj(l.f.at, l.t.at); } }
  const placed = cpPlace(pic, links.map(([a, b]) => ({ f: { at: a }, t: { at: b }, e: firstEdge.get(a)?.get(b) })), pins, F || undefined);
  // the lane pass (§8.1): each lane's top-level items in cpPlace's order, stacked in their columns from the lane's first row,
  // a block whole; data beside the flow node it is associated with; a pool's own items after its lanes; pools apart by an
  // empty row; what is in no pool after them all
  let at = placed, runs = null; const spans = Object.create(null);
  if (P.lanes.length) { at = Object.create(null); runs = Object.create(null); let base = 0;
    const sp = new Map(), span = x => { let s = sp.get(x); if (!s) { const ps = leaves(x).map(id => placed[id]), c = ps.map(q => q[0]), r = ps.map(q => q[1]);
      sp.set(x, s = { c0: Math.min(...c), c1: Math.max(...c), r0: Math.min(...r), h: Math.max(...r) - Math.min(...r) + 1 }); } return s; };
    const by = new Map(); P.holds(null).forEach(x => { const l = P.laneOf(x) ?? '\u0000none'; if (!by.has(l)) by.set(l, []); by.get(l).push(x); });
    const beside = x => (P.dataLane.get(x) || {}).by;
    const stack = (l, least) => { const next = {}, mine = by.get(l) || [];
      mine.filter(x => beside(x) == null).map(x => ({ x, ...span(x) })).sort((u, v) => u.r0 - v.r0 || u.c0 - v.c0).forEach(it => { let r = 0;
        for (let c = it.c0; c <= it.c1; c++) r = Math.max(r, next[c] ?? 0); for (let c = it.c0; c <= it.c1; c++) next[c] = r + it.h;
        leaves(it.x).forEach(id => { at[id] = [placed[id][0], base + r + placed[id][1] - it.r0]; }); });
      mine.filter(x => beside(x) != null).forEach(x => { const c = span(beside(x)).c0, r = next[c] ?? 0; next[c] = r + 1; at[x] = [c, base + r]; });
      const n = Math.max(least, 0, ...Object.values(next)); if (n) { runs[l] = [base, base + n - 1]; base += n; } };
    const ord = laneOrder(P.lanes), kids = new Map(); ord.forEach(l => kids.has(l.parent) ? kids.get(l.parent).push(l) : kids.set(l.parent, [l]));
    // a lane stacked before its lanes, a pool after them; an explicit stack, as lanes from an import can nest deep
    const visit = top => { const q = [[top, 1]]; while (q.length) { const [l, pool] = q.pop(), ks = kids.get(l.id) || [];
      if (pool !== 1) stack(l.id, ks.length ? 0 : 1); if (pool !== 2) { if (pool) q.push([l, 2]); q.push(...ks.map(k => [k, 0]).reverse()); } } };
    ord.filter(l => l.depth === 0).forEach((p, k) => { if (k) { runs['\u0000gap' + k] = [base, base]; base++; } const b0 = base; visit(p); spans[p.id] = [b0, base - 1]; });
    if (by.has('\u0000none')) { runs['\u0000gap'] = [base, base]; base++; stack('\u0000none', 0); } }
  return { at, runs, spans };
}
function bzGeo({ model, view, pos: pins, memo }) {
  const P = bzPic(model, view), { I, items, open, lines, be } = P, down = view.direction === 'down', present = BZ_OBJ(view.present) ? view.present : {};
  const leaves = bzLeaves(open, P.holds), { at, runs, spans } = bzCells(P, pins, bzFlow(model, view, P));
  const rowOf = x => Math.min(...leaves(x).map(id => at[id][1])), colOf = x => Math.min(...leaves(x).map(id => at[id][0]));
  const toward = (me, other) => (other.pool ? (spans[other.pool] || [0])[0] : rowOf(other.at)) < (me.pool ? spans[me.pool][0] : rowOf(me.at));
  // anchors (§7.2): a message flow to or from a pool ends at a 2 px node in the empty row beside it, on the other end's side
  const anchors = new Map();
  lines.forEach(l => { if (!(l.f.pool || l.t.pool)) return; const [me, other, w] = l.f.pool ? [l.f, l.t, 'from'] : [l.t, l.f, 'to'], s = spans[me.pool]; if (!s) return;
    const above = rowOf(other.at) < s[0], row = above ? s[0] - 1 : s[1] + 1, col = colOf(other.at), id = `\u0000${row}|${col}`;
    const k = (anchors.has(id) ? anchors.get(id).k : 0) + 1, len = 2 + 24 * (k - 1); // 24 px along the flow for each line more, so two keep apart (F2)
    anchors.set(id, { id, label: '', k, col, row, w: down ? 2 : len, h: down ? len : 2 }); l.anchor = { id, w, side: above ? 'top' : 'bottom', pool: me.pool, above }; });
  // each boundary event's side (§6.2): pinned, else facing its message flow's pool, else across the flow from its start
  const side = new Map(), far = down ? 'R' : 'B', near = down ? 'L' : 'T', beMsg = new Map();
  if (be.size) for (const l of lines) if (l.e.type === BZ_MSG) { if (l.f.port && !beMsg.has(l.f.port)) beMsg.set(l.f.port, l); if (l.t.port && !beMsg.has(l.t.port)) beMsg.set(l.t.port, l); }
  be.forEach((h, b) => { const pin = BZ_PIN[BZ_OWN(BZ_OWN(present, b), 'side')]; if (pin) return side.set(b, pin);
    const m = beMsg.get(b); side.set(b, m && toward(m.f.port === b ? m.f : m.t, m.f.port === b ? m.t : m.f) ? near : far); });
  const grown = new Map(); be.forEach((h, b) => { if (!grown.has(h)) grown.set(h, new Set()); grown.get(h).add(side.get(b)); });
  // an activity is long enough on each side for its circles: 32 + 8 px each; one with no line takes 96, as the circles with lines are centred on the side and it goes beside them
  const lined = new Set(lines.flatMap(l => [l.f.port, l.t.port]).filter(Boolean));
  const onSide = (h, s) => P.beOf(h).filter(b => side.get(b) === s);
  // and grown 16 px on each side that holds one; on the left or right 16 px more of its own, so its centred name keeps clear of the circles
  const nodes = [...items.map(id => { const x = I.N.get(id), look = bzLook(x, false), d = { id, ...look, kind: 'file', aria: bzNodeName(P, id), col: at[id][0], row: at[id][1] };
    let { w, h } = SHAPE[look.shape].size(d); const G = grown.get(id);
    if (G) { const need = s => 16 + onSide(id, s).reduce((a, b) => a + (lined.has(b) ? 40 : 96), 0); w = Math.max(w, need('T'), need('B')); h = Math.max(h, need('L'), need('R')); G.forEach(s => { if (s === 'L' || s === 'R') w += 2 * BZ.ring; else h += BZ.ring; }); }
    return { ...d, w, h }; }), ...[...anchors.values()].map(({ k, ...n }) => n)];
  const lay = s => BZ_NAME[down ? BZ_TURN[s] : s]; // a picture's side as layoutTyped takes it: laid out down, turned
  const edges = lines.map(l => { const e = l.e, label = BZ_HAS(e.label) ? String(e.label).trim() : '', o = { id: e.id, _id: e.id, type: e.type, from: l.f.at ?? l.anchor.id, to: l.t.at ?? l.anchor.id,
    ...(label ? { label, cut: BZ.cut } : {}), end: bzEnds(e, I.isDefault(e) && !l.f.port), aria: bzLineName(I, e), ...(BZ_OBJ(e.style) || typeof e.style === 'string' ? { style: e.style } : {}) };
    const rank = [l.f, l.t].map(me => (me.port ? onSide(me.at, side.get(me.port)).indexOf(me.port) : null));
    [['from', l.f], ['to', l.t]].forEach(([w, me]) => { if (me.port) Object.assign(o, { [w + 'Port']: me.port, [w + 'Side']: lay(side.get(me.port)) }); });
    if (l.f.port || l.t.port) Object.assign(o, l.f.port && l.t.port ? { portRank: rank, portMin: [32, 32] } : { portRank: rank[l.f.port ? 0 : 1], portMin: 32 });
    if (l.anchor) o[l.anchor.w + 'Side'] = l.anchor.side;
    // a message flow between activities leaves and enters on the sides toward the other pool (§7.3)
    else if (e.type === BZ_MSG && P.lanes.length && I.poolOf(l.f.at) !== I.poolOf(l.t.at)) { const dn = toward(l.f, l.t); if (!l.f.port) o.fromSide = dn ? 'top' : 'bottom'; if (!l.t.port) o.toSide = dn ? 'bottom' : 'top'; }
    return o; });
  const childGrown = new Set(P.boxes.filter(c => c.parent != null && grown.has(c.id)).map(c => c.parent));
  const boxes = P.boxes.map(b => {
    const G = grown.get(b.id), cg = childGrown.has(b.id);
    if (!G && !cg) return b;
    if (!G) return { ...b, pad: 36, titlePx: 12 };
    const ring = { L: G.has('L') ? BZ.ring : 0, R: G.has('R') ? BZ.ring : 0, T: G.has('T') ? BZ.ring : 0, B: G.has('B') ? BZ.ring : 0 };
    const need = s => onSide(b.id, s).reduce((a, id) => a + (lined.has(id) ? 40 : 64), 0);
    const tw = linesW(b.title || b.label || b.id, 12), tClr = tw ? tw + 36 : 20;
    const wNeed = Math.max(need('T') ? tClr + need('T') + 20 : 0, need('B') ? 40 + need('B') : 0);
    const hNeed = need('L') || need('R') ? 40 + (b.head || 0) + Math.max(need('L'), need('R')) + 16 : 0;
    const minW = wNeed ? Math.ceil(ring.L + ring.R + wNeed) : 0;
    const minH = hNeed ? Math.ceil(ring.T + ring.B + hNeed) : 0;
    return { ...b, pad: cg ? 60 : 28, titlePx: 12, ring, ...(minW ? { minW } : {}), ...(minH ? { minH } : {}) };
  });
  const dg = { nodes, edges, ...(boxes.length ? { containers: boxes } : {}), direction: down ? 'down' : 'right', gap: BZ.gap, rgap: BZ.rgap, repair: false, reroute: false };
  let g = layoutTyped(dg, memo), E = edges; // E: the lines g was laid out with
  // a loop back (a sequence flow to an earlier column: a rework loop) that crosses another line leaves its source and comes into
  // its target over the top, or under the bottom, of the flow instead; the view is laid out so once more, on a memo of its own,
  // and that kept when it has fewer issues (audit 38: Fix order back to Check order crossed the gateway's other exit, OK? to
  // Pick). ponytail: two layouts more for each of the first two such lines, so only up to 30 nodes
  const backs = lines.filter(l => l.e.type === BZ_SEQ && !l.f.port && !l.t.port && !l.anchor && l.f.at != null && l.t.at != null && colOf(l.f.at) > colOf(l.t.at)).map(l => l.e.id);
  if (backs.length && nodes.length <= 30) { const refs = [], issues = routeAudit(g, '', null, refs);
    const hot = [...new Set(refs.flatMap((r, k) => issues[k].endsWith(' cross') ? r.map(e => e && e.id).filter(id => backs.includes(id)) : []))].slice(0, 2);
    if (hot.length) { let n = issues.length; const alt = memo ? (memo.bzBack ||= {}) : null;
      hot.forEach(id => ['top', 'bottom'].forEach(w => { const sides = { fromSide: w, toSide: w }; // in the layout's own axes: laid out down, the left and right
        const m = alt ? (alt[id + '|' + w] ||= {}) : null, es = edges.map(e => e.id === id ? { ...e, ...sides } : e), h = layoutTyped({ ...dg, edges: es }, m), k = routeAudit(h, '').length;
        if (k < n) { g = h; n = k; E = es; } })); } }
  // two lines on one run (audit 43: Alt + Left on Take payment's timer left the card note's association on the Charge request
  // message flow under it): a line of such a pair that names no port, no pool and no side of its own leaves, then enters, on
  // each other side in turn, and the layout with the fewest issues is kept, each issue that is not a crossing weighing two, and
  // of two that weigh the same the one with the shorter lines.
  // ponytail: up to two lines, eight layouts each, only up to 30 nodes and only when a run is shared
  const weigh = is => is.reduce((a, t) => a + (t.endsWith(' cross') ? 1 : 2), 0), run = h => h.edges.reduce((a, e) => a + e.pts.slice(1).reduce((b, q, i) => b + Math.abs(q[0] - e.pts[i][0]) + Math.abs(q[1] - e.pts[i][1]), 0), 0);
  if (nodes.length <= 30) { const refs = [], issues = routeAudit(g, '', null, refs), free = id => { const e = E.find(x => x.id === id); return e && !e.fromPort && !e.toPort && !e.fromSide && !e.toSide; };
    const two = [...new Set(refs.flatMap((r, k) => / share a line$/.test(issues[k]) ? r.map(e => e && e.id).filter(free) : []))].slice(0, 2);
    if (two.length) { let n = weigh(issues); const alt = memo ? (memo.bzShare ||= {}) : null, base = E;
      two.forEach(id => ['fromSide', 'toSide'].forEach(k => ['top', 'bottom', 'left', 'right'].forEach(w => {
        const m = alt ? (alt[`${id}|${k}|${w}`] ||= {}) : null, h = layoutTyped({ ...dg, edges: base.map(e => e.id === id ? { ...e, [k]: w } : e) }, m), c = weigh(routeAudit(h, ''));
        if (c < n || c === n && run(h) < run(g)) { g = h; n = c; } }))); } }
  return bzFinish(P, g, { runs, anchors, grown, side, down });
}

// a line's label that lies on another line as drawn: the layout routes a line again after another's label was placed, and a
// line's end sunk 16 px into a side grown for boundary events runs on (0.45.0's known gap: Alt + Up on the example's timer
// put "Payment result" on the Charge request line). Such a label slides along its own line, centred on it as the layout puts
// it, else beside it, to the nearest spot clear of every other line, node, label and pool, lane or box border; with none it stays. A label
// on no other line is never moved, so a picture with none draws as before. edges: as drawn, a line with a moved label copied
// in place (layoutTyped's own objects, which a memo may keep, are never changed); nodes: rectangles a label keeps off;
// frames: rectangles whose borders it keeps off
const bzSegs = P => P.slice(1).map((q, k) => [P[k], q]);
const bzHits = (L, [a, b]) => Math.max(a[0], b[0]) > L.x && Math.min(a[0], b[0]) < L.x + L.w && Math.max(a[1], b[1]) > L.y && Math.min(a[1], b[1]) < L.y + L.h;
const bzMeets = (L, r, k = 0) => L.x < r.x + r.w + k && r.x - k < L.x + L.w && L.y < r.y + r.h + k && r.y - k < L.y + L.h;
const bzAcross = (L, f) => bzMeets(L, f) && !(L.x >= f.x && L.y >= f.y && L.x + L.w <= f.x + f.w && L.y + L.h <= f.y + f.h) && !(f.x >= L.x && f.y >= L.y && f.x + f.w <= L.x + L.w && f.y + f.h <= L.y + L.h);
function bzRelabel(edges, nodes, frames) {
  // as check() reads a label: 1 px in on each side
  const onOther = (e, L) => { const r = { x: L.x + 1, y: L.y + 1, w: L.w - 2, h: L.h - 2 }; return edges.some(o => o !== e && bzSegs(o.pts).some(s => bzHits(r, s))); };
  edges.forEach((e, i) => { const L = e.lbl; if (!L || !Array.isArray(e.pts) || !onOther(e, L)) return;
    // the spots (a label's centre): on a segment, then beside it (4 px off the line, on either side), each set nearest first
    const c0 = [L.x + L.w / 2, L.y + L.h / 2], on = [], beside = [], near = (p, q) => Math.hypot(p[0] - c0[0], p[1] - c0[1]) - Math.hypot(q[0] - c0[0], q[1] - c0[1]);
    bzSegs(e.pts).forEach(([a, b]) => { const v = a[0] === b[0], h = a[1] === b[1]; if (v === h) return; // a slant or a point: no spot
      const k = v ? 1 : 0, half = (v ? L.h : L.w) / 2, off = (v ? L.w : L.h) / 2 + 4;
      for (let t = Math.min(a[k], b[k]) + half + 3; t <= Math.max(a[k], b[k]) - half - 3; t += 2) on.push(v ? [a[0], t] : [t, a[1]]);
      for (let t = Math.min(a[k], b[k]) + 3; t <= Math.max(a[k], b[k]) - 3; t += 2) [-off, off].forEach(d => beside.push(v ? [a[0] + d, t] : [t, a[1] + d])); });
    const spots = [...on.sort(near), ...beside.sort(near)];
    const clear = M => !onOther(e, M) && !nodes.some(n => bzMeets(M, n, 2)) && !frames.some(f => bzAcross(M, f))
      && !edges.some((o, j) => j !== i && o.lbl && bzMeets(M, o.lbl, 2));
    for (const [x, y] of spots) { const M = { ...L, x: r2(x - L.w / 2), y: r2(y - L.h / 2) }; if (clear(M)) { edges[i] = { ...e, lbl: M }; return; } } });
}

/* The laid-out graph as it is drawn, a new object: the bands; the activities at their own size and the boundary circles on
   their borders; the anchors gone and their lines' ends on the pools' borders; the headers, groups and labels outside */
function bzFinish(P, g, { runs, anchors, grown, side, down }) {
  const { I } = P, [A, S] = down ? ['x', 'w'] : ['y', 'h'];
  let bands = [];
  if (P.lanes.length) { const L = laneBands(g, P.lanes, P.laneOf, down, BZ.rgap, runs), back = b => ({ ...b, x: r2(b.x - L.shift.x), y: r2(b.y - L.shift.y) });
    bands = L.bands.map(b => ({ ...back(b), head: back(b.head) }));
    // a pool's outer edges 24 px out, 12 px outside the router's line in the gap beside it, and its lanes' on them (§5.2a)
    // where the empty row between two pools is narrower, each takes half of it less 4 px
    const ps = bands.filter(b => I.ty(b.id) === BZ_POOL).sort((a, b) => a[A] - b[A]), ends = ps.map(p => [p[A], p[A] + p[S]]), poolBands = new Map();
    for (const b of bands) { const pid = I.ty(b.id) === BZ_POOL ? b.id : I.poolOf(b.id); let a = poolBands.get(pid); if (!a) poolBands.set(pid, a = []); a.push(b); }
    ps.forEach((p, k) => { const [lo, hi] = ends[k], g0 = k ? Math.min(BZ.grow, (lo - ends[k - 1][1]) / 2 - 4) : BZ.grow, g1 = k < ps.length - 1 ? Math.min(BZ.grow, (ends[k + 1][0] - hi) / 2 - 4) : BZ.grow;
      (poolBands.get(p.id) || BZ_EMPTY).forEach(b => { const b0 = b[A], b1 = b[A] + b[S];
        [b, b.head].forEach(r => { if (Math.abs(b0 - lo) < .5) { r[A] -= Math.max(0, g0); r[S] += Math.max(0, g0); } if (Math.abs(b1 - hi) < .5) r[S] += Math.max(0, g1); }); }); }); }
  const band = new Map(bands.map(b => [b.id, b]));
  // each activity grown for its boundary events drawn at its own size, a box's frame 16 px in on each side that holds one
  const shrink = n => { if (!grown.has(n.id)) return n; const c = { ...n }; grown.get(n.id).forEach(s => { if (s === 'R' || s === 'L') c.w -= BZ.ring; else c.h -= BZ.ring; if (s === 'L') c.x += BZ.ring; if (s === 'T') c.y += BZ.ring; }); delete c.ring; delete c.minW; delete c.minH; delete c.titlePx; return c; };
  const laid = g.nodes.filter(n => !anchors.has(n.id)).map(shrink), families = (g.families || []).map(shrink), byId = Object.assign(Object.create(null), Object.fromEntries(laid.map(n => [n.id, n])));
  const famById = new Map(families.map(f => [f.id, f])), host = id => byId[id] || famById.get(id);
  // each boundary event a 32 px circle centred on its activity's border: 16 px in from its port's box (§6.2)
  const centre = new Map();
  g.edges.forEach(e => [[e.fromPort, e.fs, e.fpb], [e.toPort, e.ts, e.tpb]].forEach(([p, s, b]) => { if (p != null && b && !centre.has(p) && BZ_V[s]) centre.set(p, [b.x + b.w / 2 - BZ.ring * BZ_V[s][0], b.y + b.h / 2 - BZ.ring * BZ_V[s][1]]); }));
  // one with no line: on its side's free span. ponytail: the activity is sized for the circles, not for the ends of the lines that
  // name no port on that side, which the layout places; where they leave no room it is held at the span's end, marked over
  const over = new Set(), edgeEnds = new Map();
  if (P.be.size > centre.size) for (const e of g.edges) {
    if (e.fromPort == null) { let a = edgeEnds.get(e.from); if (!a) edgeEnds.set(e.from, a = []); a.push([e.fs, e.pts[0]]); }
    if (e.toPort == null) { let a = edgeEnds.get(e.to); if (!a) edgeEnds.set(e.to, a = []); a.push([e.ts, e.pts.at(-1)]); } }
  // one with no line: on its side's free span, 8 px clear of the others, in its order among its activity's
  P.be.forEach((h, b) => { if (centre.has(b) || !host(h)) return; const n = host(h), s = side.get(b), v = s === 'L' || s === 'R', box = P.open.has(h);
    const tw = box && s === 'T' ? linesW(n.title || n.label || n.id, 12) : 0;
    const a0 = box ? (v ? n.y + 56 + (n.head || 0) : n.x + (tw ? tw + 36 : 36)) : (v ? n.y : n.x) + 32;
    const a1 = (v ? n.y + n.h : n.x + n.w) - (box ? 36 : 32);
    // clear of the circles with lines (40 px centre to centre) and of the other lines' ends on that side (24 px)
    const taken = [...P.beOf(h).filter(o => centre.has(o) && side.get(o) === s).map(o => [centre.get(o)[v ? 1 : 0], 40]),
      ...(edgeEnds.get(h) || BZ_EMPTY).filter(([es]) => es === s).map(([, pt]) => [pt[v ? 1 : 0], 24])];
    let t = a0; while (t < a1 && taken.some(([c, k]) => Math.abs(c - t) < k)) t += 4;
    const edge = s === 'L' ? n.x : s === 'R' ? n.x + n.w : s === 'T' ? n.y : n.y + n.h; centre.set(b, v ? [edge, Math.min(t, a1)] : [Math.min(t, a1), edge]); if (t >= a1) over.add(b); });
  const circles = [...P.be.keys()].filter(b => centre.has(b)).map(b => { const x = I.N.get(b), [cx, cy] = centre.get(b), o = host(P.be.get(b));
    return { id: b, ...bzLook(x), k: 'file', kind: 'file', owner: P.be.get(b), side: side.get(b), x: r2(cx - 16), y: r2(cy - 16), w: 32, h: 32, col: o.col ?? 0, row: o.row ?? 0, aria: bzNodeName(P, b), ...(over.has(b) ? { over: true } : {}) }; });
  circles.forEach(c => { byId[c.id] = c; });
  // the headers, aside, at the first node's column and row (activity.js's acFinish)
  const { col = 0, row = 0 } = laid[0] || {};
  const heads = bands.map(b => { const x = I.el(b.id), pool = x.type === BZ_POOL;
    return (byId[b.id] = { id: b.id, label: bzLabel(x), type: x.type, kind: 'file', k: 'file', shape: pool ? 'bpmn-pool' : 'bpmn-lane', aside: true, col, row, aria: bzNodeName(P, b.id), ...b.head }); });
  // the lines: a port's end on its circle, an anchor's slid onto its pool's border
  const lineOf = new Map(P.lines.map(l => [l.e.id, l]));
  // a line that ends on a side grown for boundary events, not at one of them, ends on the activity's own border: 16 px in
  const sunk = (e, w) => { const id = w === 'from' ? e.from : e.to, s = w === 'from' ? e.fs : e.ts; return !e[w + 'Port'] && grown.has(id) && grown.get(id).has(s) ? s : null; };
  const edges = g.edges.map(e => { const l = lineOf.get(e.id), ins = ['from', 'to'].map(w => sunk(e, w)); if (!e.fromPort && !e.toPort && !l.anchor && !ins[0] && !ins[1]) return e;
    const c = { ...e, pts: e.pts.map(p => p.slice()) };
    ins.forEach((s, i) => { if (!s) return; const p = c.pts[i ? c.pts.length - 1 : 0]; p[0] = r2(p[0] - BZ.ring * BZ_V[s][0]); p[1] = r2(p[1] - BZ.ring * BZ_V[s][1]); });
    if (e.fromPort && byId[e.fromPort]) Object.assign(c, { s: byId[e.fromPort], from: e.fromPort }); if (e.toPort && byId[e.toPort]) Object.assign(c, { t: byId[e.toPort], to: e.toPort });
    const b = l.anchor && band.get(l.anchor.pool);
    if (b) { const k = l.anchor.w === 'from' ? 0 : c.pts.length - 1; c.pts[k][down ? 0 : 1] = l.anchor.above ? b[A] : b[A] + b[S]; Object.assign(c, { [l.anchor.w === 'from' ? 's' : 't']: byId[l.anchor.pool], [l.anchor.w]: l.anchor.pool }); }
    return c; });
  bzRelabel(edges, [...laid, ...circles, ...heads], [...families, ...bands]); // edges: bzFinish's own array
  // the reading order (§13): each pool, its lanes, each lane's items by rank (a box's contents after it, an activity's
  // boundary events after it), what is in no pool, the groups, then the lines
  const order = [];
  // on a list of its own, not by recursion, with the boxes and each activity's boundary events looked up, not scanned (audit
  // bh1: 10,000 nested sub-processes overflowed the call stack)
  const fam = new Set(families.map(f => f.id)), ring = new Map(); circles.forEach(c => { if (!ring.has(c.owner)) ring.set(c.owner, []); ring.get(c.owner).push(c.id); });
  const put = top => { for (const st = [top]; st.length;) { const id = st.pop(); if (!byId[id] && !fam.has(id)) continue; order.push(id); (ring.get(id) || []).forEach(c => order.push(c));
    if (P.open.has(id)) { const h = P.holds(id).sort(rankOf); for (let i = h.length - 1; i >= 0; i--) st.push(h[i]); } } };
  // an open box ranks at its contents' least column and row, each id's key worked out once: worked out afresh in every
  // comparison, twice per child, it cost 2^depth calls, and 30 nested sub-processes holding one more item each hung (audit 54)
  const keys = new Map();
  const p = x => { if (keys.has(x)) return keys.get(x); // a box's after what it holds, on a list of its own, not by recursion (audit bh1)
    for (const st = [[x, false]]; st.length;) { const [y, after] = st.pop(); if (keys.has(y)) continue;
      if (byId[y]) keys.set(y, [byId[y].col, byId[y].row]);
      else if (!P.open.has(y)) keys.set(y, [0, 0]);
      else if (!after) { st.push([y, true]); P.holds(y).forEach(z => { if (!keys.has(z)) st.push([z, false]); }); }
      else { const k = [Infinity, Infinity]; for (const z of P.holds(y)) { const q = keys.get(z); if (q[0] < k[0]) k[0] = q[0]; if (q[1] < k[1]) k[1] = q[1]; } keys.set(y, k); } }
    return keys.get(x); };
  const rankOf = (a, b) => { const u = p(a), v = p(b); return u[0] - v[0] || u[1] - v[1]; };
  const byLane = new Map(); for (const x of P.holds(null)) { const l = P.laneOf(x) ?? null; let a = byLane.get(l); if (!a) byLane.set(l, a = []); a.push(x); }
  laneOrder(P.lanes).forEach(l => { order.push(l.id); (byLane.get(l.id) || BZ_EMPTY).slice().sort(rankOf).forEach(put); });
  (byLane.get(null) || BZ_EMPTY).slice().sort(rankOf).forEach(put);
  // the groups (§9.3), round their members drawn, under everything; one round nothing drawn is not drawn
  const drawn = [...laid, ...circles];
  const groups = P.groups.map(gid => { const ms = P.groupOf(gid).set, f = bpmnGroupFrame(bzLabel(I.el(gid)), [...drawn, ...families].filter(n => ms.has(n.id)), drawn.filter(n => !ms.has(n.id)));
    return f && (byId[gid] = { id: gid, label: bzLabel(I.el(gid)), type: BZ_GROUP, kind: 'file', k: 'file', shape: 'bpmn-group', holder: true, aside: true, col, row, ...f, aria: bzNodeName(P, gid) }); }).filter(Boolean);
  order.push(...groups.map(n => n.id), ...edges.map(e => e.id));
  // the names of events, gateways and data, outside their shapes (§9.2)
  const outs = drawn.filter(n => BZ_OUT.includes(n.shape) && BZ_HAS(n.label)).map(n => ({ id: n.id, x: n.x, y: n.y, w: n.w, h: n.h, label: n.label }));
  const labels = bpmnLabels(outs, edges.map(e => e.pts), [...drawn.filter(n => !BZ_OUT.includes(n.shape)), ...heads, ...edges.filter(e => e.lbl).map(e => e.lbl), ...families.map(f => ({ x: f.x, y: f.y, w: f.w, h: 26 })),
    ...bands.flatMap(b => [{ x: b.x, y: b.y, w: b.w, h: 1 }, { x: b.x, y: b.y + b.h - 1, w: b.w, h: 1 }, { x: b.x, y: b.y, w: 1, h: b.h }, { x: b.x + b.w - 1, y: b.y, w: 1, h: b.h }])]); // off the pools' and lanes' borders too
  const all = [g.bounds, ...drawn, ...heads, ...groups, ...labels, ...bands].filter(Boolean), x0 = Math.min(...all.map(r => r.x)) - 16, y0 = Math.min(...all.map(r => r.y)) - 16;
  const bounds = { x: r2(x0), y: r2(y0), w: r2(Math.max(...all.map(r => r.x + r.w)) + 16 - x0), h: r2(Math.max(...all.map(r => r.y + r.h)) + 16 - y0) };
  const groupSet = new Set(groups), headSet = new Set(heads), edgeIds = new Set(edges.map(e => e.id));
  const nodes = [...groups, ...order.filter(id => byId[id] && !groupSet.has(byId[id]) && !headSet.has(byId[id])).map(id => byId[id]), ...heads];
  const mid = n => ({ x: n.x + n.w / 2, y: n.y + n.h / 2 });
  return { ...g, nodes, byId, edges, families, bounds, bands, labels, order: order.filter(id => byId[id] || famById.has(id) || edgeIds.has(id)),
    // the slots (src/typed/edit.js): one per node, header and box, so the palette's add hears what is selected
    slots: [...drawn.map(n => ({ after: n.id, parent: P.laneOf(P.be.get(n.id) ?? n.id), ...mid(n) })), ...heads.map(h => ({ after: h.id, parent: h.id, ...mid(h) })), ...families.map(f => ({ after: f.id, parent: f.id, ...mid(f) }))],
    legend: bzLegend(new Set(edges.map(e => e.type)), edges.some(e => e.end && e.end.from === 'slash')),
    // the lines the view shows and the picture leaves out (§8.3: a message flow between two pools, a line from a boundary
    // event to its own activity), for check(), as describe() says them (audit 27)
    notDrawn: [...P.said, ...P.foreign].filter(e => !lineOf.has(e.id)).map(e => ({ id: e.id, ids: [e.id], what: bzLineName(I, e) })) };
}

/* the pools and lanes (§5.3), under the lines: a pool's outline 1.5 px, a lane's 1 px, each closing its header strip; the
   labels outside, over them */
function bzDraw(g) {
  const under = BZ_ARR(g.bands).map(b => { const h = b.head, flat = h.w >= h.h, w = b.depth ? 1 : 1.5;
    return `<rect class="bz-${b.depth ? 'lane' : 'pool'}" data-o="${esc(b.id)}" x="${r2(b.x)}" y="${r2(b.y)}" width="${r2(b.w)}" height="${r2(b.h)}" fill="none" stroke="var(--um-muted)" stroke-width="${w}"/>`
      + `<path d="${flat ? `M${r2(h.x)} ${r2(h.y + h.h)}H${r2(h.x + h.w)}` : `M${r2(h.x + h.w)} ${r2(h.y)}V${r2(h.y + h.h)}`}" stroke="var(--um-muted)" stroke-width="${w}"/>`; }).join('');
  return { under: under ? `<g class="bz-pools">${under}</g>` : '', over: BZ_ARR(g.labels).map(bpmnLabelSvg).join('') };
}

/* ---- validators (§4). Each problem: { level, rule, path, message, ids }. With a view, what it shows ---- */
const BZ_RULES = {
  'sequence-scope': 'a sequence flow joins two flow nodes of one pool and one level',
  'sequence-ends': 'a sequence flow joins flow nodes; nothing flows into a start or boundary event, nor out of an end event',
  'message-scope': 'a message flow joins two different pools',
  'message-ends': 'a message flow leaves a pool, an activity or a message throw or end event, and arrives at a pool, an activity or a message start, catch or boundary event',
  'event-definition': 'an event\'s definition is one its kind may take; cancelActivity is a boundary event\'s',
  'boundary-host': 'a boundary event is attached to an activity, and lies where it does',
  'boundary-out': 'a boundary event has a sequence flow out',
  'flow-start': 'a process with flow nodes has a start and an end event; each activity has a sequence flow in',
  'gateway-flows': 'a gateway splits or joins; a diverging exclusive gateway names each way out',
  'lane-owner': 'a pool has no owner; a lane is in a lane of its pool or none; a flow node in a lane, pool or sub-process; data in a pool or none',
  'in-lane': 'in a pool with lanes, every flow node is in one',
  'data-ends': 'a data association joins data with an activity or event of its own pool (any pool for data in none) in BPMN\'s direction; an association has a text annotation at one end',
  'group-ref': 'every categoryValueRef names a group',
  'opens-view': 'a collapsed sub-process or a call activity opens a BPMN view, the sub-process\'s own',
  'default-flow': 'an exclusive gateway\'s or an activity\'s default flow is one of its sequence flows out, with no condition',
};
function bzOvGone(view, id) {
  if (!BZ_OBJ(view) || typeof id !== 'string') return false;
  const ov = BZ_OWN(view.nodeOverrides, id);
  if (BZ_OBJ(ov) && isGone(ov)) return true;
  return BZ_OBJ(view.diffMarks) && BZ_OWN(view.diffMarks.marks, id) === 'removed';
}
function bzProblems(model, view) {
  const I = bzIndex(model, view), out = [], shown = new Set(BZ_ARR(view && view.nodeIds).filter(id => !bzOvGone(view, id)));
  let liveN = I.N, liveL = I.L, live = I, hasGone = false;
  for (const n of I.N.values()) if (isGone(n)) { hasGone = true; break; }
  if (!hasGone) for (const r of I.L.values()) if (isGone(r.x)) { hasGone = true; break; }
  if (hasGone) {
    liveN = new Map(); liveL = new Map();
    I.N.forEach((n, id) => { if (!isGone(n)) liveN.set(id, n); });
    I.L.forEach((r, id) => { if (!isGone(r.x) && liveN.has(r.pool)) liveL.set(id, r); });
    live = bzNav(liveN, liveL);
  }
  const seen = id => !view || shown.has(id) || (liveL.has(id) && shown.has(liveL.get(id).pool));
  const say = (level, rule, id, ids, msg, at = '') => out.push({ level, rule, path: (I.path.get(id) || '') + at, ids: ids.filter(x => x != null), message: `${rule}: ${msg}` });
  const q = id => { const x = I.el(id); return x && BZ_HAS(x.label) ? `${id} ("${x.label}")` : String(id); }, ty = live.ty, flow = id => BZ_FLOW.includes(ty(id));
  // a line to what another view alone holds (view.nodes: a connect in that view) is that view's to judge, not this one's,
  // which does not know its end (audit 24)
  const H = heldBy(model), liveH = x => H.has(x) && !isGone(H.get(x)), elsewhere = e => [e.from, e.to].some(x => !live.el(x) && liveH(x));
  const seqs = [...I.E.values()].filter(e => !isGone(e) && e.type === BZ_SEQ && !elsewhere(e)), seqIn = new Map(), seqOut = new Map();
  // each node's flows in and out, gathered once in the model's order: a lookup per node, never a scan of every flow (audit 34)
  seqs.forEach(e => { for (const [m, k] of [[seqOut, e.from], [seqIn, e.to]]) { const l = m.get(k); if (l) l.push(e); else m.set(k, [e]); } });
  const outs = id => seqOut.get(id) || BZ_EMPTY, ins = id => seqIn.get(id) || BZ_EMPTY;
  const msgDef = id => bzDef(live.el(id)) === 'message';
  let viewById = null; const viewOf = vid => { if (!viewById) { viewById = new Map(); BZ_ARR(model.views).forEach(w => { if (BZ_OBJ(w) && !viewById.has(w.id)) viewById.set(w.id, w); }); } return viewById.get(vid); };
  I.E.forEach((e, id) => { if (isGone(e) || !BZ_LINES.includes(e.type) || !(seen(e.from) || seen(e.to)) || elsewhere(e)) return; const ids = [id, e.from, e.to];
    if (e.type === BZ_SEQ) {
      if (!flow(e.from) || !flow(e.to)) say('error', 'sequence-ends', id, ids, `${id} joins ${q(e.from)} and ${q(e.to)}: a sequence flow joins activities, events and gateways`);
      else { if (live.level(e.from) !== live.level(e.to)) say('error', 'sequence-scope', id, ids, `${id} joins ${q(e.from)} and ${q(e.to)}, in ${live.poolOf(e.from) !== live.poolOf(e.to) ? 'different pools: use a message flow' : 'different sub-processes'}`);
        if (ty(e.to) === 'bpmn.StartEvent' || ty(e.to) === BZ_BE) say('error', 'sequence-ends', id, ids, `${id} flows into ${q(e.to)}, a ${bzWord(live.el(e.to)).toLowerCase()}: nothing flows into one`);
        if (ty(e.from) === 'bpmn.EndEvent') say('error', 'sequence-ends', id, ids, `${id} flows out of ${q(e.from)}, an end event: nothing flows out of one`); } }
    if (e.type === BZ_MSG) { const a = live.poolOf(e.from), b = live.poolOf(e.to);
      if (a == null || b == null || a === b) say('error', 'message-scope', id, ids, `${id} joins ${q(e.from)} and ${q(e.to)}, ${a == null || b == null ? 'not both in a pool' : 'in one pool: use a sequence flow'}`);
      const src = [BZ_POOL, ...BZ_ACT].includes(ty(e.from)) || (['bpmn.EndEvent', 'bpmn.IntermediateThrowEvent'].includes(ty(e.from)) && msgDef(e.from));
      const dst = [BZ_POOL, ...BZ_ACT].includes(ty(e.to)) || (BZ_CATCH.includes(ty(e.to)) && msgDef(e.to));
      if (!src) say('error', 'message-ends', id, ids, `${id} leaves ${q(e.from)}: a message flow leaves a pool, an activity or a message throw or end event`);
      if (!dst) say('error', 'message-ends', id, ids, `${id} arrives at ${q(e.to)}: a message flow arrives at a pool, an activity or a message start, catch or boundary event`); }
    if (e.type === BZ_DATA_ASSOC) { const d = [e.from, e.to].filter(x => BZ_DATA.includes(ty(x))), o = [e.from, e.to].find(x => !BZ_DATA.includes(ty(x)));
      if (d.length !== 1 || !(BZ_ACT.includes(ty(o)) || BZ_EVENTS.includes(ty(o)))) say('error', 'data-ends', id, ids, `${id} joins ${q(e.from)} and ${q(e.to)}: a data association joins a data object or store with an activity or an event`);
      else if (BZ_CATCH.includes(ty(o)) && o === e.to) say('error', 'data-ends', id, ids, `${id} runs from ${q(e.from)} to ${q(o)}, a catch event, which only gives data: draw it from the event to the data`);
      else if (['bpmn.EndEvent', 'bpmn.IntermediateThrowEvent'].includes(ty(o)) && o === e.from) say('error', 'data-ends', id, ids, `${id} runs from ${q(o)}, a throw event, which only takes data: draw it from the data to the event`);
      else if (bzTwoPools(live.poolOf(d[0]), live.poolOf(o))) say('error', 'data-ends', id, ids, `${id} joins ${q(d[0])}, data of ${q(live.poolOf(d[0]))}, and ${q(o)} in ${q(live.poolOf(o))}: data stays in the pool (process) of what it is associated with`); }
    if (e.type === BZ_ASSOC && ty(e.from) !== BZ_NOTE && ty(e.to) !== BZ_NOTE) say('error', 'data-ends', id, ids, `${id} joins ${q(e.from)} and ${q(e.to)}: an association has a text annotation at one end`); });
  I.L.forEach(({ x, pool }, id) => { if (isGone(x) || !liveN.has(pool)) return;
    if (seen(id) && x.parent != null && !(liveL.has(x.parent) && liveL.get(x.parent).pool === pool && x.parent !== id))
      say('error', 'lane-owner', id, [id, x.parent], `lane ${q(id)}'s parent ${q(x.parent)} is not a lane of its pool`, '.parent'); });
  // the processes: each pool's flow, each sub-process's, and what is in no pool
  // built from every flow node of the model, not only those the view shows: a view of one stretch of a pool judges the pool's
  // whole process, which has its start and end events though the view leaves them out (audit 31); judged where it shows one
  const procs = new Map(), judged = new Set();
  // the owners of what the view shows, and of every node, gathered once (a scan of both per sub-process was n squared, audit bh1)
  let sh = null, ah = null; const shownHolds = () => sh ??= new Set(BZ_ARR(view && view.nodeIds).filter(nid => !bzOvGone(view, nid)).map(n => (liveN.get(n) || {}).parent)), allHolds = () => ah ??= new Set([...liveN.values()].map(n => n.parent));
  liveN.forEach((x, id) => { if (!flow(id)) return; const k = live.level(id); if (!procs.has(k)) procs.set(k, []); procs.get(k).push(id); if (seen(id)) judged.add(k); });
  liveN.forEach((x, id) => { if (!seen(id)) return; const t = x.type, p = bzProps(x);
    // a kind outside the subset (a typo, another notation's): drawn as a task, so said by its own name, as the typed core says a
    // malformed type (no rule: none of §4's is about it; audit 27)
    if (!BZ_KINDS.includes(t)) out.push({ level: 'warning', path: (I.path.get(id) || '') + '.type', ids: [id], message: t == null || t === '' ? `${q(id)} has no type, so it is no BPMN element umlimator draws: drawn as a task` : `${q(id)} is of type ${jsonText(t)}, which is no BPMN element umlimator draws: drawn as a task` }); // an untyped node has no type, never "undefined" (audit 27)
    if (BZ_EVENTS.includes(t) && !BZ_DEFS[t].includes(bzDef(x))) say('error', 'event-definition', id, [id], `${q(id)} is ${bzA(bzWord({ type: t }).toLowerCase())} with definition "${bzDef(x)}": it takes ${BZ_DEFS[t].join(', ')}`, '.props.definition');
    if (Object.hasOwn(p, 'cancelActivity') && t !== BZ_BE) say('error', 'event-definition', id, [id], `${q(id)} has cancelActivity: only a boundary event has it`, '.props.cancelActivity');
    if (t === BZ_BE) { const h = p.attachedTo;
      if (!BZ_ACT.includes(ty(h))) say('error', 'boundary-host', id, [id, h], `${q(id)} is attached to ${h == null ? 'nothing' : q(h)}: a boundary event is attached to a task, sub-process or call activity`, '.props.attachedTo');
      else if ((x.parent ?? null) !== (liveN.get(h).parent ?? null)) say('warning', 'boundary-host', id, [id, h], `${q(id)} lies in ${x.parent == null ? 'no owner' : q(x.parent)}, its activity ${q(h)} in ${liveN.get(h).parent == null ? 'none' : q(liveN.get(h).parent)}: it is drawn on the activity`, '.parent');
      if (!outs(id).length) say('warning', 'boundary-out', id, [id], `${q(id)} has no sequence flow out: where does the process go when it fires?`); }
    if (BZ_GATE.includes(t)) { const i = ins(id).length, o = outs(id);
      if (i === 1 && o.length === 1) say('warning', 'gateway-flows', id, [id], `${q(id)} has one flow in and one out: a gateway with one exit does nothing`);
      if (t === 'bpmn.ExclusiveGateway' && o.length > 1 && o.some(e => !BZ_HAS(e.label))) say('warning', 'gateway-flows', id, [id, ...o.filter(e => !BZ_HAS(e.label)).map(e => e.id)], `${q(id)} splits the flow: name each way out (${o.filter(e => !BZ_HAS(e.label)).map(e => e.id).join(', ')} has none)`); }
    if (BZ_ACT.includes(t) && !ins(id).length) say('warning', 'flow-start', id, [id], `${q(id)} has no sequence flow in: it never starts`);
    // its default flow (props.default): an exclusive gateway's or an activity's, one of its own sequence flows out, with no condition
    if (Object.hasOwn(p, 'default') && p.default != null) { const d = p.default, e = typeof d === 'string' ? I.E.get(d) : undefined;
      const eGone = e && isGone(e), eGoneOk = eGone && e.type === BZ_SEQ && e.from === id && String(x.change || '').toLowerCase() === 'changed';
      if (!BZ_DEFAULTS.includes(t)) say('error', 'default-flow', id, [id], `${q(id)} names a default flow, which only an exclusive gateway or an activity has${t === 'bpmn.ParallelGateway' ? ': a parallel gateway takes every way out' : ''}`, '.props.default');
      else if (typeof d !== 'string') say('error', 'default-flow', id, [id], `${q(id)}'s default flow is ${jsonText(d)}, not the id of a sequence flow out of it`, '.props.default');
      else if (!e || (eGone && !eGoneOk)) { if (!liveH(d) || (eGone && !eGoneOk)) say('error', 'default-flow', id, [id], `${q(id)}'s default flow ${jsonText(d)} is no line of the model`, '.props.default'); }
      else if (e.type !== BZ_SEQ || e.from !== id) say('error', 'default-flow', id, [id, d], `${q(id)}'s default flow ${q(d)} is no sequence flow out of it`, '.props.default');
      else if (bzCond(e)) say('warning', 'default-flow', id, [id, d], `${q(id)}'s default flow ${q(d)} has a condition: the default flow is the one taken when no other condition holds, so it has none`, '.props.default'); }
    const pa = x.parent;
    if (pa != null && t === BZ_POOL)
      say('error', 'lane-owner', id, [id, pa], `${q(id)}'s parent ${q(pa)} is ${live.el(pa) ? bzA(bzWord(live.el(pa)).toLowerCase()) : 'no element'}: a pool sits at the top level and has no owner`, '.parent');
    if (pa != null && (flow(id) || BZ_DATA.includes(t))) { const ok = BZ_DATA.includes(t) ? ty(pa) === BZ_POOL : liveL.has(pa) || ty(pa) === BZ_POOL || ty(pa) === BZ_SUB;
      if (!ok) say('error', 'lane-owner', id, [id, pa], `${q(id)}'s parent ${q(pa)} is ${live.el(pa) ? bzA(bzWord(live.el(pa)).toLowerCase()) : 'no element'}: ${BZ_DATA.includes(t) ? 'data sits in a pool or none' : 'a flow node sits in a lane, a pool or a sub-process'}`, '.parent'); }
    if (flow(id) && t !== BZ_BE) { const p0 = live.poolOf(id); if (p0 != null && live.level(id) === p0 && live.lanesOf(p0).length && live.laneIn(id) == null) say('warning', 'in-lane', id, [id, p0], `${q(id)} is in pool ${q(p0)}, which has lanes, but in none of them`); }
    bzRefs(x).forEach(r => { const rn = liveN.get(r), raw = !rn && I.N.get(r), ok = rn ? rn.type === BZ_GROUP : raw && isGone(raw) && raw.type === BZ_GROUP && String(x.change || '').toLowerCase() === 'changed';
      if (!ok) say('warning', 'group-ref', id, [id, r], `${q(id)} names ${q(r)} as its group, which is no group`, '.props.categoryValueRef'); });
    // a lone id, not a list, is read as nothing: said, never dropped without a word (audit 26)
    if (p.categoryValueRef != null && !Array.isArray(p.categoryValueRef)) say('warning', 'group-ref', id, [id], `${q(id)}'s categoryValueRef is ${jsonText(p.categoryValueRef)}, not a list of group ids: it is ignored`, '.props.categoryValueRef');
    if ((t === BZ_SUB || t === 'bpmn.CallActivity') && (x.opensView != null || (t === BZ_SUB && view && !shownHolds().has(id) && allHolds().has(id)))) {
      const v = viewOf(x.opensView);
      if (!v || v.diagram !== 'bpmn' || (t === BZ_SUB && v.subject !== id)) say('warning', 'opens-view', id, [id], `${q(id)} ${x.opensView == null ? 'is collapsed and opens no view' : `opens ${jsonText(x.opensView)}, ${!v ? 'no view of the model' : v.diagram !== 'bpmn' ? 'not a BPMN view' : 'whose subject is not it'}`}`, '.opensView'); } });
  procs.forEach((list, k) => { if (!judged.has(k)) return; const f = list.find(seen); // said at the first node the view shows
    if (!list.some(id => ty(id) === 'bpmn.StartEvent')) say('warning', 'flow-start', k ?? f, [k, f].filter(x => x != null), `${k == null ? 'the process in no pool' : q(k)} has no start event`);
    if (!list.some(id => ty(id) === 'bpmn.EndEvent')) say('warning', 'flow-start', k ?? f, [k, f].filter(x => x != null), `${k == null ? 'the process in no pool' : q(k)} has no end event`); });
  // an element's documentation, which describe() and the PDF's rows print, when it is not text (audit 40)
  I.path.forEach((at, id) => { const x = liveN.get(id) || (liveL.get(id) || {}).x || ((e => e && !isGone(e) ? e : null)(I.E.get(id))); if (BZ_OBJ(x) && typeof x.type === 'string' && x.type.startsWith('bpmn.')) out.push(...propTextProblems(x, at, ['documentation'])); });
  return out;
}

/* ---- describe(): the view in words: its pools and lanes, then from each start event each flow node once with what leaves
   it, then the rest, then the groups ---- */
function bzDescribe(model, viewId) {
  const v = BZ_ARR(model && model.views).find(x => BZ_OBJ(x) && x.id === viewId); if (!v) throw new Error(`umlimator: no view ${jsonText(viewId)}`);
  const P = bzPic(model, v), { I } = P, drawn = [...P.items, ...P.open, ...P.be.keys()].filter(id => P.shown.has(id)), seen = new Set(), walk = [];
  const drew = new Set(P.lines.map(l => l.e.id)), fromMap = new Map();
  let flows = 0;
  for (const e of P.said) { if (e.type === BZ_SEQ || e.type === BZ_MSG) flows++; let a = fromMap.get(e.from); if (!a) fromMap.set(e.from, a = []); a.push(e); }
  const from = id => fromMap.get(id) || BZ_EMPTY;
  const visit = s => { if (seen.has(s)) return; const q = [s];
    for (let k = 0; k < q.length; k++) { const id = q[k]; if (seen.has(id)) continue; seen.add(id); walk.push(id);
      for (const b of P.beOf(id)) if (!seen.has(b)) q.push(b);
      for (const e of from(id)) if (e.type === BZ_SEQ && !seen.has(e.to)) q.push(e.to); } };
  drawn.filter(id => I.ty(id) === 'bpmn.StartEvent').forEach(visit); drawn.forEach(visit);
  const doc = x => (BZ_HAS(bzProps(x).documentation) ? ` (${String(bzProps(x).documentation).trim()})` : '');
  // a listed line of another kind, none of BPMN's: counted and said by its accessible name (audit 27), as not drawn where the
  // picture leaves it out (a pool's end: audit 29), as BPMN's own kinds are
  const other = P.foreign;
  // an element of no BPMN type is drawn as a task, so counted with the flow nodes it is listed among (audit 32)
  const out = [`${labelOr(v.title, v.id)}: a BPMN diagram of ${bzPlural(drawn.filter(id => BZ_FLOW.includes(I.ty(id)) || !BZ_KINDS.includes(I.ty(id))).length, 'flow node')}, ${bzPlural(flows, 'flow')}${other.length ? ', ' : ' and '}${bzPlural(P.pools.length, 'pool')}${other.length ? ` and ${bzPlural(other.length, 'other line')}` : ''}.`];
  const word = { [BZ_SEQ]: 'then', [BZ_MSG]: 'message to', [BZ_DATA_ASSOC]: 'data to', [BZ_ASSOC]: 'about' };
  // each element with what leaves it, a pool's message flows too; a line the picture leaves out said as not drawn
  const say = id => { const said = from(id).map(e => `${word[e.type]} ${I.called(e.to)}${BZ_HAS(e.label) ? ` (${String(e.label).trim()})` : ''}${I.isDefault(e) ? ' by default' : ''}${doc(e)}${drew.has(e.id) ? '' : ', not drawn'}`);
    out.push(bzNodeName(P, id) + doc(I.el(id)) + (said.length ? '; ' + said.join('; ') : '') + '.'); };
  laneOrder(P.lanes).forEach(l => say(l.id)); walk.forEach(say); other.forEach(e => out.push(bzLineName(I, e) + (drew.has(e.id) ? '' : ', not drawn') + '.'));
  P.groups.forEach(gid => { const ms = P.groupOf(gid).ids.map(I.called); out.push(`Group ${bzLabel(I.el(gid))}${doc(I.el(gid))}${ms.length ? ': ' + ms.join(', ') : ', round nothing shown: not drawn'}.`); });
  return out.join('\n');
}

/* ---- editing (§11): each hook returns commands, null to leave the gesture to the default, { error } for the hint line, or
   { commands, say }; none emits a transaction that brings an error the model did not have ---- */
function bzFreshId(model, base) {
  const used = new Set(); usedIds(model, used);
  const b = trimDash(String(base).toLowerCase().replace(/->/g, '-').replace(/[^\p{L}\p{N}_$-]+/gu, '-')) || 'element';
  let k = 1; while (used.has(k === 1 ? b : `${b}-${k}`)) k++;
  return k === 1 ? b : `${b}-${k}`;
}
const BZ_KEPT = ['boundary-host', 'in-lane']; // the warnings no gesture brings
function bzGuard(model, view, commands) {
  const views0 = BZ_ARR(model && model.views), vIdx = views0.findIndex(v => v === view || (BZ_OBJ(v) && v.id === view.id));
  const vOwn = new Set(BZ_ARR(view.nodes).filter(n => BZ_OBJ(n) && BZ_ARR(model.nodes).includes(n)).map(n => n.id));
  const errs = m => {
    const base = vOwn.size ? { ...m, nodes: BZ_ARR(m.nodes).filter(n => !BZ_OBJ(n) || !vOwn.has(n.id)) } : m;
    return BZ_ARR(m.views).flatMap((v, vi) => {
      const active = vi === vIdx || (BZ_OBJ(v) && v.id === view.id);
      if (!active && !(BZ_OBJ(v) && v.diagram === 'bpmn')) return [];
      return bzProblems(active ? m : base, v)
        .filter(p => p.level === 'error' || BZ_KEPT.includes(p.rule))
        .map(p => ({ key: `${vi} ${p.rule} ${p.ids.join(' ')}`, message: p.message }));
    });
  };
  let now; try { now = apply(model, commands); } catch (e) { return { error: String(e.message) }; }
  const was = new Set(errs(model).map(e => e.key)), bad = errs(now).find(e => !was.has(e.key));
  return bad ? { error: bad.message } : commands;
}
// connect (§7.1): the kind by the ends, no picker; a flow BPMN forbids refused with the rule's words
function bzConnect(model, view, from, to) {
  if (!BZ_OBJ(view)) return null;
  const I = bzIndex(model, view), a = I.ty(from), b = I.ty(to), w = id => bzWord(I.el(id)).toLowerCase(), add = type => bzGuard(model, view, [{ op: 'add', element: { id: bzFreshId(model, `${from}-${to}`), type, from, to }, view: view.id }]);
  // what the picture leaves out (§8.3) is refused, not drawn as nothing
  if (a === BZ_NOTE || b === BZ_NOTE) { const o = a === BZ_NOTE ? to : from;
    return from === to || I.L.has(o) || [BZ_POOL, BZ_GROUP].includes(I.ty(o)) ? { error: 'A text annotation is linked to an element in the flow: not a pool, a lane, a group or itself' } : add(BZ_ASSOC); }
  if (BZ_DATA.includes(a) || BZ_DATA.includes(b)) { const o = BZ_DATA.includes(a) ? to : from, t = I.ty(o);
    if (!(BZ_ACT.includes(t) || BZ_EVENTS.includes(t))) return { error: 'Data joins an activity or an event' };
    if (BZ_CATCH.includes(t) && o === to) return { error: `${bzA(w(o), true)} only gives data: draw the line from the event to the data` };
    if (['bpmn.EndEvent', 'bpmn.IntermediateThrowEvent'].includes(t) && o === from) return { error: `${bzA(w(o), true)} only takes data: draw the line from the data to the event` };
    if (bzTwoPools(I.poolOf(o === to ? from : to), I.poolOf(o))) return { error: 'Data stays in the pool of what it is associated with' }; // as a move refuses it (bzReown, audit 19) and data-ends says
    return add(BZ_DATA_ASSOC); }
  const pa = I.poolOf(from), pb = I.poolOf(to);
  // an end of no BPMN type, drawn as a task, refused in the validator's words, not as "a task joins no flow" (audit 32)
  const odd = [from, to].find(id => !BZ_KINDS.includes(I.ty(id)));
  if (odd != null) { const t = I.ty(odd); return { error: `${I.called(odd)} ${t == null || t === '' ? 'has no BPMN type' : `is of type ${jsonText(t)}, which umlimator does not draw as BPMN`}: give it a BPMN type to join it` }; }
  if (![...BZ_FLOW, BZ_POOL].includes(a) || ![...BZ_FLOW, BZ_POOL].includes(b)) return { error: `${bzA(!BZ_FLOW.includes(a) && a !== BZ_POOL ? w(from) : w(to), true)} joins no flow` };
  if (a === BZ_POOL && b === BZ_POOL) return { error: 'A message flow between two pools is not drawn: join an activity or event of one of them' };
  if (a === BZ_BE && bzProps(I.el(from)).attachedTo === to) return { error: 'A flow from a boundary event back to its own activity is not drawn: lead it through another step' };
  if (pa != null && pb != null && pa !== pb) { const msg = id => bzDef(I.el(id)) === 'message';
    if (!([BZ_POOL, ...BZ_ACT].includes(a) || (['bpmn.EndEvent', 'bpmn.IntermediateThrowEvent'].includes(a) && msg(from)))) return { error: `A message flow cannot start at ${bzA(w(from))}` };
    if (!([BZ_POOL, ...BZ_ACT].includes(b) || (BZ_CATCH.includes(b) && msg(to)))) return { error: `A message flow cannot end at ${bzA(w(to))}` };
    return add(BZ_MSG); }
  if (a === BZ_POOL || b === BZ_POOL) return { error: 'A sequence flow cannot leave its pool: a message flow joins two pools' };
  if (pa !== pb) return { error: `A sequence flow cannot leave its pool: ${I.called(pa == null ? from : to)} is in no pool` };
  if (I.level(from) !== I.level(to)) return { error: 'A sequence flow stays in its sub-process' };
  return add(BZ_SEQ);
}
// moveTo: a header or a group moves nothing; a boundary event's side by Alt + arrows, its activity by a drop on another's
// border (it goes to that activity's owner); a flow node or data dropped in another lane's band changes lane (its pin
// removed, its boundary events with it), into another pool only with no sequence flows, data only where what it is
// associated with is; within its lane, or by Alt + arrows, null: a pin, an order inside the lane; an annotation, in no
// pool, only pinned. All through bzGuard
const bzOwnerTo = (I, id, p) => ((I.N.get(id).parent ?? null) === (p ?? null) ? [] : [{ op: 'reparent', id, parent: p ?? null }]);
function bzMoveTo(model, view, id, at) {
  if (!BZ_OBJ(view)) return null;
  const I = bzIndex(model, view), x = I.el(id); if (!x) return null;
  if (I.L.has(id) || x.type === BZ_POOL || x.type === BZ_GROUP) return [];
  if (x.type === BZ_NOTE) return null;
  const geo = BZ_OBJ(at) && BZ_OBJ(at.geo) ? at.geo : {}, set = s => [{ op: 'set', view: view.id, path: ['present', id, 'side'], value: BZ_NAME[s] }];
  if (x.type === BZ_BE) { if (Array.isArray(at && at.by)) { const [dx, dy] = at.by, s = dx < 0 ? 'L' : dx > 0 ? 'R' : dy < 0 ? 'T' : dy > 0 ? 'B' : null; return s ? set(s) : null; }
    if (!Array.isArray(at && at.pt)) return null;
    const [px, py] = at.pt, near = [...BZ_ARR(geo.nodes), ...BZ_ARR(geo.families)].filter(n => BZ_OBJ(n) && BZ_ACT.includes(I.ty(n.id)) && px >= n.x - 24 && px <= n.x + n.w + 24 && py >= n.y - 24 && py <= n.y + n.h + 24)
      .map(n => { const d = { L: Math.abs(px - n.x), R: Math.abs(px - n.x - n.w), T: Math.abs(py - n.y), B: Math.abs(py - n.y - n.h) }, s = Object.keys(d).reduce((a, b) => (d[b] < d[a] ? b : a)); return { n, s, d: d[s] }; })
      .filter(o => o.d <= 24).sort((a, b) => a.d - b.d)[0];
    if (!near) return { error: 'Drop a boundary event on an activity\'s border' };
    if (near.n.id === bzProps(x).attachedTo) return set(near.s);
    if (bzBeSeqTargets(model, view, I, id).has(near.n.id)) return { error: 'A flow from a boundary event back to its own activity is not drawn: lead it through another step' };
    return bzGuard(model, view, [{ op: 'set', id, path: 'props.attachedTo', value: near.n.id }, ...bzOwnerTo(I, id, I.N.get(near.n.id).parent), ...set(near.s)]); }
  if (!Array.isArray(at && at.pt) || !BZ_ARR(view.nodeIds).includes(id)) return null;
  const [px, py] = at.pt, bands = BZ_ARR(geo.bands), fams = BZ_ARR(geo.families).filter(f => BZ_OBJ(f) && I.ty(f.id) === BZ_SUB);
  const famIds = new Set(fams.map(f => f.id));
  const curFam = fams.filter(f => BZ_ARR(f.nodeIds).includes(id)).sort((a, b) => a.w * a.h - b.w * b.h)[0]?.id
    ?? I.chain(id).find(p => famIds.has(p)) ?? null;
  const fam = fams.filter(f => f.id !== id && !I.chain(f.id).includes(id) && px >= f.x && px <= f.x + f.w && py >= f.y && py <= f.y + f.h)
    .sort((a, b) => a.w * a.h - b.w * b.h)[0] || null;
  if (!bands.length && !fam && curFam == null) return null;
  const hit = fam ? null : bands.filter(b => px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h).sort((a, b) => b.depth - a.depth)[0];
  const to = fam ? fam.id : hit ? hit.id : (bands.length ? null : view.subject ?? null);
  const data = BZ_DATA.includes(x.type), dest = !fam && data ? (to == null ? null : I.poolOf(to)) : to;
  if (dest === (x.parent ?? null) || (fam && fam.id === curFam) || (!fam && curFam == null && !data && to === I.laneIn(id))) return null;
  return bzReown(model, view, I, id, dest);
}
// sibling BPMN views' inline view.edges and view.nodes BoundaryEvents for a model node (audit 90 [14])
function bzSiblingScope(model, view, I, id) {
  const el = I.el(id), isViewOwn = BZ_OBJ(view) && !!el && BZ_ARR(view.nodes).includes(el);
  const bes = [...I.N.values()].filter(n => n.type === BZ_BE && bzProps(n).attachedTo === id);
  const modelBeIds = bes.filter(n => !BZ_OBJ(view) || !BZ_ARR(view.nodes).includes(n)).map(n => n.id);
  if (isViewOwn) return { bes, otherBes: BZ_EMPTY, modelBeIds, views: BZ_EMPTY, baseModel: model };
  const vOwnIds = new Set(BZ_OBJ(view) ? BZ_ARR(view.nodes).filter(n => BZ_OBJ(n) && BZ_ARR(model && model.nodes).includes(n)).map(n => n.id) : BZ_EMPTY);
  const baseModel = vOwnIds.size ? { ...model, nodes: BZ_ARR(model && model.nodes).filter(n => !BZ_OBJ(n) || !vOwnIds.has(n.id)) } : model;
  const modelNodeIds = new Set(BZ_ARR(baseModel && baseModel.nodes).filter(n => BZ_OBJ(n) && typeof n.id === 'string').map(n => n.id));
  const modelEdgeIds = new Set(BZ_ARR(model && model.edges).filter(e => BZ_OBJ(e) && typeof e.id === 'string').map(e => e.id));
  const otherBes = [], seenOther = new Set(), views = [];
  for (const v of BZ_ARR(model && model.views)) {
    if (!BZ_OBJ(v) || v.diagram !== 'bpmn' || v === view) continue;
    const vBes = [];
    for (const n of BZ_ARR(v.nodes)) {
      if (BZ_OBJ(n) && typeof n.id === 'string' && !modelNodeIds.has(n.id) && !I.L.has(n.id) && n.type === BZ_BE && bzProps(n).attachedTo === id) {
        vBes.push(n);
        if (!I.N.has(n.id) && !seenOther.has(n.id)) { seenOther.add(n.id); otherBes.push(n); }
      }
    }
    const vEdges = [], seenVE = new Set();
    for (const e of BZ_ARR(v.edges)) {
      if (BZ_OBJ(e) && typeof e.id === 'string' && BZ_LINES.includes(e.type) && !modelEdgeIds.has(e.id) && !seenVE.has(e.id)) {
        seenVE.add(e.id); vEdges.push(e);
      }
    }
    if (vBes.length || vEdges.length) views.push({ v, vBes, vEdges });
  }
  return { bes, otherBes, modelBeIds, views, baseModel };
}
// activities targeted by an outgoing sequence flow from boundary event id (attaching there would make the flow undrawn)
function bzBeSeqTargets(model, view, I, id) {
  const out = new Set();
  for (const e of I.E.values()) if (e.type === BZ_SEQ && e.from === id) out.add(e.to);
  for (const { vEdges } of bzSiblingScope(model, view, I, id).views) {
    for (const e of vEdges) if (e.type === BZ_SEQ && e.from === id) out.add(e.to);
  }
  return out;
}
// a flow node or data to a new owner (a lane, a pool, a sub-process, or none), by a drop in a band or the Owner field (audit 18):
// its boundary events with it, its pin removed, another pool refused while it has sequence flows, all through bzGuard
function bzReown(model, view, I, id, dest) {
  const x = I.el(id), data = BZ_DATA.includes(x.type), pool = dest == null ? null : I.poolOf(dest);
  const { bes, otherBes, modelBeIds, views, baseModel } = bzSiblingScope(model, view, I, id);
  const mine = [id, ...bes.map(n => n.id), ...otherBes.map(n => n.id)];
  if (pool !== I.poolOf(id) && ([...I.E.values()].some(e => e.type === BZ_SEQ && (mine.includes(e.from) || mine.includes(e.to)))
    || views.some(({ vBes, vEdges }) => { const vm = [id, ...modelBeIds, ...vBes.map(n => n.id)]; return vEdges.some(e => e.type === BZ_SEQ && (vm.includes(e.from) || vm.includes(e.to))); })))
    return { error: 'Move its sequence flows first: a sequence flow stays in its pool' };
  if (data) {
    const clash = (e, J) => e.type === BZ_DATA_ASSOC && (e.from === id || e.to === id) && bzTwoPools(J.poolOf(e.from === id ? e.to : e.from), pool);
    if ([...I.E.values()].some(e => clash(e, I)) || views.some(({ v, vEdges }) => vEdges.some(e => {
      if (e.type !== BZ_DATA_ASSOC || (e.from !== id && e.to !== id)) return false;
      const other = e.from === id ? e.to : e.from;
      return clash(e, I.el(other) ? I : BZ_ARR(v.nodes).length ? bzIndex(baseModel, v) : I);
    }))) return { error: 'Data stays in the pool of what it is associated with' };
  }
  const L = view.layout;
  return bzGuard(model, view, [{ op: 'reparent', id, parent: dest }, ...bes.flatMap(b => bzOwnerTo(I, b.id, dest)),
    ...otherBes.flatMap(n => ((n.parent ?? null) === (dest ?? null) ? [] : [{ op: 'reparent', id: n.id, parent: dest ?? null }])),
    ...(BZ_OBJ(L) && Object.hasOwn(L, id) ? [{ op: 'set', view: view.id, path: ['layout', id], value: undefined }] : [])]);
}
// owner: the Owner field's choice (parent, null for none), moved as bzReown moves a drop; a boundary event moves with its
// activity, so another owner than its activity's is refused (audit 19: no field is offered, a host's call is said); a lane or
// anything else the field offers is left to the default
function bzOwner(model, view, id, parent) {
  if (!BZ_OBJ(view)) return null;
  const I = bzIndex(model, view), x = I.el(id); if (!x || I.L.has(id)) return null;
  if ((parent ?? null) === (x.parent ?? null)) return [];
  if (x.type === BZ_POOL || x.type === BZ_GROUP || x.type === BZ_NOTE) {
    if (parent != null) return { error: `${x.type === BZ_POOL ? 'A pool' : x.type === BZ_GROUP ? 'A group' : 'A text annotation'} sits at the top level and has no owner` };
    return null;
  }
  if (!(BZ_FLOW.includes(x.type) || BZ_DATA.includes(x.type))) return null;
  if (x.type === BZ_BE) { const a = bzProps(x).attachedTo, act = I.el(a);
    return act && (act.parent ?? null) === (parent ?? null) ? null : { error: `A boundary event moves with its activity${act ? `: move ${bzLabel(act)}` : ''}` }; }
  if (parent != null && !I.el(parent)) return { error: `No owner ${jsonText(parent)}` };
  return bzReown(model, view, I, id, parent ?? null);
}
// add: into the lane, pool or expanded sub-process selected, else the selected node's (a collapsed sub-process's) owner; a lane into the pool selected
// (nested in the lane selected); a boundary event onto the activity selected; data in a pool, never a lane
function bzAdd(model, view, entry, label, at) {
  if (!BZ_OBJ(view) || !BZ_OBJ(entry) || !String(entry.type).startsWith('bpmn.')) return null;
  const I = bzIndex(model, view), sel = BZ_ARR(BZ_OBJ(at) ? at.sel : null), t = entry.type, name = BZ_HAS(label) ? String(label).trim() : '';
  const into = sel.map(id => (I.L.has(id) || I.ty(id) === BZ_POOL || (I.ty(id) === BZ_SUB && bzPic(model, view).open.has(id)) ? id : I.el(id) && BZ_FLOW.includes(I.ty(id)) ? I.el(id).parent : null)).find(p => p != null) ?? null;
  const el = { id: bzFreshId(model, name || entry.label || t.split('.').pop()), type: t, ...(name ? { label: name } : {}), ...(BZ_OBJ(entry.props) ? { props: copyOf(entry.props) } : {}) };
  if (t === BZ_LANE) { const p = sel.map(id => (I.ty(id) === BZ_POOL ? id : I.L.has(id) ? I.L.get(id).pool : null)).find(Boolean);
    if (!p) return { error: 'Select a pool to add a lane to' };
    const parent = sel.find(id => I.L.has(id)), add = { op: 'add', element: { ...el, ...(parent ? { parent } : {}) }, owner: p };
    // the pool's first lane takes the flow nodes it held (boundary events with their activities), so no in-lane warning (BZ_KEPT)
    return I.lanesOf(p).length ? [add] : [add, ...[...I.N.values()].filter(n => n.parent === p && BZ_FLOW.includes(n.type)).map(n => ({ op: 'reparent', id: n.id, parent: el.id }))]; }
  if (t === BZ_BE) { const h = sel.find(id => BZ_ACT.includes(I.ty(id)));
    if (!h) return { error: 'Select an activity to attach a boundary event to' };
    return [{ op: 'add', element: { ...el, ...(I.el(h).parent != null ? { parent: I.el(h).parent } : {}), props: { definition: 'timer', ...el.props, attachedTo: h } }, view: view.id }]; }
  let parent = t === BZ_POOL || t === BZ_NOTE || t === BZ_GROUP ? null : BZ_DATA.includes(t) ? (into == null ? null : I.poolOf(into)) : into;
  // a flow node added into a pool with lanes goes in its first lane holding no lane, so the add brings no in-lane warning (BZ_KEPT)
  const ls = I.ty(parent) === BZ_POOL && BZ_FLOW.includes(t) ? I.lanesOf(parent) : [];
  if (ls.length) parent = ls.find(l => !ls.some(k => I.up(k) === l)) ?? ls[0];
  return [{ op: 'add', element: { ...el, ...(parent != null ? { parent } : {}) }, view: view.id }];
}
// remove: a lane is a member, never hidden: Delete and Shift + Delete delete it, what it held and its nested lanes moved to
// its own owner (S12); Shift + Delete on a pool deletes what it owns with it, said with the count
function bzRemove(model, view, ids, fromModel) {
  if (!BZ_OBJ(view)) return null;
  const I = bzIndex(model, view), idList = BZ_ARR(ids), idSet = new Set(idList);
  const gone = new Set(idList.filter(id => I.L.has(id))), pools = idList.filter(id => I.ty(id) === BZ_POOL), poolSelSet = new Set(pools);
  // Delete hides with an activity its boundary events, and with a sub-process what the view shows in it and on that, as X's
  // collapse does (audit 18): BPMN has no boundary event without its activity, nor a sub-process's node outside it
  const shown = BZ_ARR(view.nodeIds), shownSet = new Set(shown);
  const hosts = fromModel ? [] : idList.filter(id => BZ_ACT.includes(I.ty(id))), hostSet = new Set(hosts), hostHit = new Map();
  const underHost = id => {
    if (!hostSet.size || id == null || !I.el(id)) return false;
    if (hostHit.has(id)) return hostHit.get(id);
    const path = [], seen = new Set();
    let p = id, hit = false;
    for (; p != null && I.el(p) && !seen.has(p); p = I.up(p)) {
      if (hostHit.has(p)) { hit = hostHit.get(p); break; }
      if (hostSet.has(p)) { hit = true; break; }
      seen.add(p); path.push(p);
    }
    for (let i = path.length - 1; i >= 0; i--) hostHit.set(path[i], hit);
    return hit;
  };
  const at = n => bzProps(I.el(n)).attachedTo;
  const bes = shown.filter(n => !idSet.has(n) && I.N.has(n) && (underHost(n) || (I.ty(n) === BZ_BE && underHost(at(n)))));
  const own = new Set([...BZ_ARR(view.nodes), ...BZ_ARR(view.edges)].filter(BZ_OBJ).map(x => x.id));
  const rest = [...idList.filter(id => !gone.has(id)), ...bes], restSet = new Set(rest);
  // a model boundary event on an activity this Delete deletes (one the view alone holds) goes with it by the type's cascade: no
  // hide after that, whether the event was shown or selected too (apply() would find it gone, audits 58 and 59)
  const cut = new Set(fromModel ? [] : rest.filter(n => !own.has(n) && I.ty(n) === BZ_BE && own.has(at(n)) && restSet.has(at(n))));
  if (!gone.size && !(fromModel && pools.length) && !bes.length && !cut.size) return null;
  const cmds = [];
  // a lane's new owner (keepVal) and outermost deleted ancestor (topVal) resolved once in O(|I.L|) (audit 91 [14], audit 92 [14]):
  // keep(id) picks the nearest lane above id not deleted, else its pool (if a cycle keeps it from the pool, lift to the pool)
  const laneState = new Map(), reachesPool = new Map(), keepVal = new Map(), topVal = new Map();
  if (gone.size) {
    for (const startId of I.L.keys()) {
      if (laneState.has(startId)) continue;
      const path = [];
      let p = startId;
      for (; p != null && I.L.has(p) && !laneState.has(p); p = I.up(p)) { laneState.set(p, 1); path.push(p); }
      let k = path.length, reach = false, nextKeep = null, outTop = undefined;
      if (p != null && laneState.get(p) === 1) {
        k = path.indexOf(p);
        const cyc = path.slice(k), m = cyc.length, pool = I.L.get(p).pool;
        let lastGone = undefined, anyGone = false;
        for (let j = 0; j < 2 * m; j++) {
          const c = cyc[j % m];
          if (j >= m) topVal.set(c, lastGone === c ? undefined : lastGone);
          if (gone.has(c)) { lastGone = c; anyGone = true; }
          reachesPool.set(c, false); keepVal.set(c, pool); laneState.set(c, 2);
        }
        nextKeep = pool;
        outTop = anyGone ? (topVal.get(p) ?? p) : undefined;
      } else if (p == null || !I.L.has(p)) {
        reach = true; nextKeep = p;
      } else {
        reach = reachesPool.get(p);
        nextKeep = reach ? (!gone.has(p) ? p : keepVal.get(p)) : I.L.get(p).pool;
        outTop = topVal.get(p) ?? (gone.has(p) ? p : undefined);
      }
      for (let i = k - 1; i >= 0; i--) {
        const u = path[i], pool = I.L.get(u).pool;
        reachesPool.set(u, reach); keepVal.set(u, reach ? nextKeep : pool); topVal.set(u, outTop); laneState.set(u, 2);
        if (reach && !gone.has(u)) nextKeep = u;
        if (outTop === undefined && gone.has(u)) outTop = u;
      }
    }
  }
  const keep = id => (keepVal.has(id) ? keepVal.get(id) : (I.L.get(id) || {}).pool ?? null);
  // the lanes nested under a deleted one move up: apply() cannot reparent a member, so each is deleted and added again
  const moved = gone.size ? [...I.L.keys()].filter(id => !gone.has(id) && topVal.get(id) != null) : [], shift = new Set([...gone, ...moved]);
  // a node selected with its lane is kept for a hide too (audit 12): only Delete from the model lets the lane take it
  // and every other view's own node in one: apply()'s delete takes it in any view, so each is moved too (audit 52, as clRemove)
  const M = shift.size || (fromModel && pools.length) ? everyOwn(model, view) : null;
  let held = [];
  if (shift.size) {
    const other = BZ_ARR(M.model.nodes).slice(M.k).filter(n => !I.N.has(n.id) && !I.L.has(n.id));
    const H = heldBy(model), ownerView = new Map();
    BZ_ARR(model && model.views).forEach(w => { if (!BZ_OBJ(w)) return;
      for (const s = [...BZ_ARR(w.nodes)], seen = new Set(); s.length;) { const x = s.pop();
        if (BZ_OBJ(x) && typeof x.id === 'string' && !seen.has(x) && H.has(x.id) && !ownerView.has(x.id)) { seen.add(x); ownerView.set(x.id, w); BZ_ARR(x.members).forEach(y => s.push(y)); } } });
    const canHold = (nId, pId) => !ownerView.has(pId) || ownerView.get(nId) === ownerView.get(pId);
    held = [...I.N.values(), ...other].filter(n => shift.has(n.parent) && !(fromModel && restSet.has(n.id)));
    held.forEach(n => { const pool = I.L.get(n.parent).pool; cmds.push({ op: 'reparent', id: n.id, parent: canHold(n.id, pool) ? pool : null }); });
    [...gone, ...moved].forEach(id => cmds.push({ op: 'delete', id }));
    // each added again where the outermost deleted lane above it was among its pool's members, so the lanes keep their order
    const byTop = new Map();
    for (const id of moved) { const t = topVal.get(id); let a = byTop.get(t); if (!a) byTop.set(t, a = []); a.push(id); }
    const posByPool = new Map();
    const afterIndex = (pool, id) => {
      let pos = posByPool.get(pool);
      if (!pos) {
        pos = new Map();
        const seenTop = new Set();
        let idx = 0;
        for (const m of BZ_ARR(I.el(pool).members)) {
          if (!BZ_OBJ(m) || !shift.has(m.id)) { if (typeof m === 'string' && !pos.has(m)) pos.set(m, idx); idx++; }
          else { const list = byTop.get(m.id);
            if (list && list.length) {
              if (!seenTop.has(m.id)) { seenTop.add(m.id); for (let j = 0; j < list.length; j++) if (!pos.has(list[j])) pos.set(list[j], idx + j); }
              idx += list.length;
            } }
        }
        posByPool.set(pool, pos);
      }
      return pos.has(id) ? pos.get(id) : -1;
    };
    moved.map(id => [afterIndex(I.L.get(id).pool, id), id]).sort((a, b) => a[0] - b[0]).forEach(([index, id]) => { const { x, pool } = I.L.get(id), p = keep(id), c = copyOf(x);
      delete c.parent; if (p !== pool) c.parent = p; cmds.push({ op: 'add', element: c, owner: pool, index }); });
    held.forEach(n => { const pool = I.L.get(n.parent).pool, p = gone.has(n.parent) ? keep(n.parent) : n.parent; if (canHold(n.id, pool) && p !== pool) cmds.push({ op: 'reparent', id: n.id, parent: p }); });
    held = held.filter(n => canHold(n.id, I.L.get(n.parent).pool));
  }
  // what a deleted pool takes as apply() deletes: every view's own node in it too, not a model node under a view's own one (lifted)
  let ownedCount = null;
  const owned = p => {
    if (!ownedCount) {
      ownedCount = new Map();
      const J = bzIndex(M.model, null), mine = new Set();
      for (const s = [...BZ_ARR(M.model.nodes).slice(M.k)], seen = new Set(); s.length;) { const x = s.pop();
        if (BZ_OBJ(x) && typeof x.id === 'string' && !seen.has(x)) { seen.add(x); mine.add(x.id); BZ_ARR(x.members).forEach(y => s.push(y)); } }
      const upU = new Map(), indeg = new Map(), cnt = new Map();
      const nodesAll = [...J.N.keys(), ...J.L.keys()];
      for (const u of nodesAll) cnt.set(u, J.N.has(u) ? 1 : 0);
      for (const u of nodesAll) {
        // Every lane in a pool's members is deleted with the pool in apply(), even when lane parents form a cycle
        const upId = J.L.has(u) ? J.L.get(u).pool : J.up(u);
        if (upId != null && upId !== u && J.el(upId) && !(mine.has(upId) && !mine.has(u))) {
          upU.set(u, upId); indeg.set(upId, (indeg.get(upId) || 0) + 1);
        }
      }
      const q = [];
      for (const u of nodesAll) if (!indeg.get(u)) q.push(u);
      for (let i = 0; i < q.length; i++) {
        const u = q[i], upId = upU.get(u);
        if (upId != null) {
          cnt.set(upId, cnt.get(upId) + cnt.get(u));
          const d = indeg.get(upId) - 1; indeg.set(upId, d); if (!d) q.push(upId);
        }
      }
      const cycSeen = new Set();
      for (const u of nodesAll) {
        if (!indeg.get(u) || cycSeen.has(u)) continue;
        const cyc = []; let total = 0;
        for (let c = u; c != null && !cycSeen.has(c); c = upU.get(c)) { cycSeen.add(c); cyc.push(c); total += cnt.get(c); }
        for (const c of cyc) cnt.set(c, total);
      }
      for (const u of pools) ownedCount.set(u, (cnt.get(u) || 0) - (J.N.has(u) ? 1 : 0));
    }
    return ownedCount.get(p) || 0;
  };
  // the flow nodes a deleted lane held that land in a pool keeping other lanes: in none of them (in-lane), said (audit 48). Only
  // those this view still shows after the gesture, as in-lane judges them and the user can drag them: not one hidden from it
  // before, nor one this same Delete hides (audit 50)
  const loose = new Map(), liveLane = new Map(), hasLiveLane = p => (liveLane.has(p) ? liveLane.get(p) : liveLane.set(p, I.lanesOf(p).some(l => !gone.has(l))).get(p));
  held.forEach(n => { const pool = I.L.get(n.parent).pool, p = gone.has(n.parent) ? keep(n.parent) : n.parent;
    if (!shownSet.has(n.id) || !fromModel && restSet.has(n.id)) return;
    if (p === pool && !(fromModel && poolSelSet.has(pool)) && BZ_FLOW.includes(I.ty(n.id)) && I.ty(n.id) !== BZ_BE && hasLiveLane(pool)) loose.set(pool, (loose.get(pool) || 0) + 1); });
  // a model line on a view with no edges list is not hidden (apply() refuses it): skipped, as the canvas's Delete does
  const kept = !fromModel && !Array.isArray(view.edges) && rest.some(id => !own.has(id) && I.E.has(id));
  // the view's subject is not hidden (apply() refuses it): skipped, said, as the canvas's Delete does (audit 18)
  const subj = !fromModel && restSet.has(view.subject) && !own.has(view.subject);
  // a view-own line goes first, deleted: a hide or delete of a node after it takes the lines to that node out of the view (audit 22)
  const ownLine = id => own.has(id) && I.E.has(id) && !I.N.has(id);
  cmds.unshift(...rest.filter(ownLine).map(id => ({ op: 'delete', id })));
  const besSet = new Set(bes), dead = rest.filter(n => cut.has(n) || besSet.has(n) && own.has(n)), deadSet = new Set(dead), hid = bes.filter(n => !deadSet.has(n));
  // the hint names what each Delete did: deleted what lived in this view only (and what went with it), hid the rest (audit 58)
  const withH = list => {
    const anc = new Set(), mark = start => { for (let p = start; p != null && !anc.has(p) && I.el(p); p = I.up(p)) anc.add(p); };
    for (const n of list) { mark(n); const a = at(n); if (a != null) mark(a); }
    return `${list.length === 1 && I.ty(list[0]) === BZ_BE ? 'its boundary event ' + bzLabel(I.el(list[0])) : `the ${bzPlural(list.length, 'element')} shown in or on it`} with ${hosts.filter(h => anc.has(h)).map(h => bzLabel(I.el(h))).join(', ')}`;
  };
  rest.forEach(id => { if (ownLine(id) || cut.has(id)) return; if (fromModel || own.has(id) || I.L.has(id)) cmds.push({ op: 'delete', id }); else if (!(kept && I.E.has(id)) && !(subj && id === view.subject)) cmds.push({ op: 'hide', id, view: view.id }); });
  const said = [...(gone.size ? [`Deleted ${gone.size === 1 ? 'lane ' + bzLabel(I.el([...gone][0])) : bzPlural(gone.size, 'lane')} from the model${fromModel ? '' : ': a lane is not hidden from a view'}, keeping what ${gone.size === 1 ? 'it' : 'they'} held`] : []),
    ...[...loose].map(([p, k]) => `${bzPlural(k, 'flow node')} now in no lane of ${bzLabel(I.el(p))}: drag ${k === 1 ? 'it' : 'them'} into a lane`),
    ...(fromModel ? pools.map(p => `deleted pool ${bzLabel(I.el(p))} and the ${bzPlural(owned(p), 'element')} it holds`) : []),
    ...(dead.length ? [`deleted ${withH(dead)}: ${dead.every(n => own.has(n)) ? `${dead.length === 1 ? 'it' : 'they'} lived in this view only` : 'a boundary event goes with its activity'}; undo brings ${dead.length === 1 ? 'it' : 'them'} back`] : []),
    ...(hid.length ? [`hid ${withH(hid)}`] : []),
    ...(kept ? ['this view shows every line between its cards: Shift + Delete deletes the line'] : []),
    ...(subj ? [`kept ${bzLabel(I.el(view.subject))}, the view's subject: change the view's subject, or Shift + Delete deletes it`] : [])];
  return { commands: cmds, say: said.join('; ').replace(/^[a-z]/, c => c.toUpperCase()) };
}
// key (§11, decision 22): A on a boundary event, a picker of its pool's activities; X on a sub-process, expanded or collapsed in the view
function bzKey(model, view, ids, key) {
  if (!BZ_OBJ(view)) return null;
  const I = bzIndex(model, view), id = ids[ids.length - 1], x = I.el(id); if (!x) return null;
  if ((key === 'a' || key === 'A') && x.type === BZ_BE) { const p = I.poolOf(id), shown = new Set(BZ_ARR(view.nodeIds)), to = n => [{ op: 'set', id, path: 'props.attachedTo', value: n.id }, ...bzOwnerTo(I, id, n.parent)];
    // its pool's shown activities it can move to with its lines: the event goes to the activity's owner, and bzGuard keeps those that bring no problem
    // a model event is not offered an activity the view alone holds (registry.js ownGuard, audit 58)
    const own = new Set(BZ_ARR(view.nodes).filter(BZ_OBJ).map(n => n.id)), mineOnly = n => own.has(n.id) && !own.has(id);
    const badTargets = bzBeSeqTargets(model, view, I, id);
    const acts = [...I.N.values()].filter(n => BZ_ACT.includes(n.type) && shown.has(n.id) && I.poolOf(n.id) === p && n.id !== bzProps(x).attachedTo && !badTargets.has(n.id) && !mineOnly(n) && Array.isArray(bzGuard(model, view, to(n))));
    return { pick: acts.map(n => bzLabel(n)), then: i => to(acts[i]) }; }
  if ((key === 'x' || key === 'X') && x.type === BZ_SUB) { const now = BZ_ARR(view.nodeIds), inside = n => I.chain(n).includes(id);
    const shownIn = now.filter(n => inside(n) || (I.ty(n) === BZ_BE && inside(bzProps(I.el(n)).attachedTo)));
    if (shownIn.length) return [{ op: 'set', view: view.id, path: 'nodeIds', value: now.filter(n => !shownIn.includes(n)) }];
    const kids = [...I.N.values()].filter(n => n.parent === id).map(n => n.id), bes = [...I.N.values()].filter(n => n.type === BZ_BE && kids.includes(bzProps(n).attachedTo)).map(n => n.id);
    if (!kids.length) return { error: 'This sub-process holds nothing to show' };
    const k = now.indexOf(id) + 1; return [{ op: 'set', view: view.id, path: 'nodeIds', value: [...now.slice(0, k), ...[...new Set([...kids, ...bes])].filter(n => !now.includes(n)), ...now.slice(k)] }]; }
  return null;
}
// the Owner field: a flow node's lanes, pools and sub-processes; data's pools. A lane's owner is not offered: a member moves by Delete;
// nor is a boundary event's, which lies where its activity does
function bzOwners(model, x, view) {
  if (!BZ_OBJ(x) || x.from != null || !(BZ_FLOW.includes(x.type) || BZ_DATA.includes(x.type)) || x.type === BZ_BE) return null; // a boundary event moves with its activity: no field (audit 19)
  const I = bzIndex(model, view), full = id => [...I.chain(id).reverse(), id].map(p => bzLabel(I.el(p))).join('::'), data = BZ_DATA.includes(x.type);
  // not offered (audit 18), as the drop refuses them: with sequence flows (its own or its boundary events'), an owner at another
  // process level (another pool, in or out of a sub-process); a flow node, a pool with lanes (in-lane). bzOwner guards the rest
  const { bes, otherBes, modelBeIds, views } = bzSiblingScope(model, view, I, x.id);
  const mine = [x.id, ...bes.map(n => n.id), ...otherBes.map(n => n.id)];
  const seq = !data && ([...I.E.values()].some(e => e.type === BZ_SEQ && (mine.includes(e.from) || mine.includes(e.to)))
    || views.some(({ vBes, vEdges }) => { const vm = [x.id, ...modelBeIds, ...vBes.map(n => n.id)]; return vEdges.some(e => e.type === BZ_SEQ && (vm.includes(e.from) || vm.includes(e.to))); }));
  const levelAt = o => ([BZ_SUB, BZ_POOL].includes(I.ty(o)) ? o : I.level(o)), lvl = I.level(x.id);
  const ok = o => (!seq || levelAt(o) === lvl) && (data || I.ty(o) !== BZ_POOL || !I.lanesOf(o).length);
  const lanes = data ? [] : [...I.L.keys()].filter(ok).map(id => ({ id, label: full(id) }));
  return [...[...I.N.values()].filter(n => (n.type === BZ_POOL || (!data && n.type === BZ_SUB && n.id !== x.id && !I.chain(n.id).includes(x.id))) && ok(n.id)).map(n => ({ id: n.id, label: full(n.id) })), ...lanes];
}

/* ---- the type ---- */
const BZ_DOC = { key: 'documentation', label: 'Documentation', kind: 'text' }, BZ_GROUPS = { key: 'categoryValueRef', label: 'Groups', kind: 'list' };
const BZ_DEFAULT = { key: 'default', label: 'Default flow', kind: 'text' }; // the id of one of its sequence flows out
const BZ_EV = t => [BZ_DOC, { key: 'definition', label: 'Definition', kind: 'enum', options: BZ_DEFS[t] }, BZ_GROUPS];
const bzPdfIdx = bzModelMemo(m => bzIndex(m)), bzPdfPic = bzViewMemo((m, v) => bzPic(m, v));
const BZ_TYPE = registerDiagramType('bpmn', {
  untyped: 'Task', // an element of no type (or ""): a task, as named and warned (audit 30)
  title: 'BPMN diagram',
  elements: [['Participant', 'Pool'], ['Lane', 'Lane'], ['Task', 'Task'], ['Task', 'User task', { taskType: 'user' }], ['Task', 'Service task', { taskType: 'service' }], ['SubProcess', 'Sub-process'],
    ['CallActivity', 'Call activity'], ['StartEvent', 'Start', { definition: 'none' }], ['StartEvent', 'Message start', { definition: 'message' }], ['StartEvent', 'Timer start', { definition: 'timer' }],
    ['IntermediateCatchEvent', 'Intermediate catch', { definition: 'message' }], ['IntermediateThrowEvent', 'Intermediate throw', { definition: 'message' }], ['BoundaryEvent', 'Boundary', { definition: 'timer' }],
    ['EndEvent', 'End', { definition: 'none' }], ['EndEvent', 'Message end', { definition: 'message' }], ['EndEvent', 'Terminate end', { definition: 'terminate' }], ['ExclusiveGateway', 'Exclusive gateway'],
    ['ParallelGateway', 'Parallel gateway'], ['DataObject', 'Data object'], ['DataStoreReference', 'Data store'], ['TextAnnotation', 'Text annotation'], ['Group', 'Group']]
    .map(([t, label, props]) => ({ type: 'bpmn.' + t, label, ...(props ? { props } : {}), ...(/Event$|Gateway$/.test(t) ? { name: false } : {}), ...(t === 'SubProcess' || t === 'CallActivity' ? { opens: 'bpmn' } : {}) })),
  // one entry, so the canvas opens no picker of kinds: connect picks the kind by the ends (§7.1, decision 8)
  lines: [{ type: BZ_SEQ, label: 'Flow (sequence, message, association or data association, by its ends)' }],
  props: { [BZ_POOL]: [BZ_DOC, { key: 'processRef', label: 'Process', kind: 'text', drawn: false }], [BZ_LANE]: [BZ_DOC],
    'bpmn.Task': [BZ_DOC, { key: 'taskType', label: 'Task type', kind: 'enum', options: ['none', 'user', 'service'] }, BZ_GROUPS, BZ_DEFAULT], [BZ_SUB]: [BZ_DOC, BZ_GROUPS, BZ_DEFAULT],
    'bpmn.CallActivity': [BZ_DOC, { key: 'calledElement', label: 'Called element', kind: 'text', drawn: false }, BZ_GROUPS, BZ_DEFAULT],
    ...Object.fromEntries(BZ_EVENTS.map(t => [t, BZ_EV(t)])), [BZ_BE]: [...BZ_EV(BZ_BE), { key: 'cancelActivity', label: 'Interrupting', kind: 'bool' }],
    ...Object.fromEntries(BZ_GATE.map(t => [t, [BZ_DOC, BZ_GROUPS, ...(BZ_DEFAULTS.includes(t) ? [BZ_DEFAULT] : [])]])), 'bpmn.DataObject': [BZ_DOC, BZ_GROUPS], 'bpmn.DataStoreReference': [BZ_DOC, { key: 'dataStoreRef', label: 'Data store', kind: 'text', drawn: false }, BZ_GROUPS],
    [BZ_NOTE]: [BZ_DOC, BZ_GROUPS], [BZ_GROUP]: [BZ_DOC], [BZ_SEQ]: [BZ_DOC], [BZ_MSG]: [BZ_DOC], [BZ_ASSOC]: [BZ_DOC, { key: 'direction', label: 'Direction', kind: 'enum', options: ['none', 'one', 'both'] }], [BZ_DATA_ASSOC]: [BZ_DOC] },
  // an activity deleted takes its boundary events with it; a group deleted leaves the elements that named it; a default flow
  // deleted leaves its gateway or activity with none
  refs: Object.fromEntries([...BZ_FLOW, ...BZ_DATA, BZ_NOTE].map(t => [t, { 'props.categoryValueRef': 'drop', ...(t === BZ_BE ? { 'props.attachedTo': 'cascade' } : {}), ...(BZ_DEFAULTS.includes(t) ? { 'props.default': 'drop' } : {}) }])),
  flowRole: bzFlowRole,
  zoneOf: bzZoneOf,
  layout: Object.assign(bzGeo, { rank: false, keepsRank: bzKeeps, keepsRow: bzKeeps }), // bzGeo ranks the view itself (cpPlace): the host passes only the pins
  boxes: (model, view) => bzPic(model, view).boxes,
  draw: bzDraw,
  owners: bzOwners,
  validate: bzProblems,
  rules: BZ_RULES,
  describe: bzDescribe,
  edits: { connect: bzConnect, moveTo: bzMoveTo, add: bzAdd, remove: bzRemove, key: bzKey, owner: bzOwner },
  // the PDF's tables: an element's kind; its lane or activity, and its documentation
  word: (model, id) => { const x = bzPdfIdx(model).el(id); return x && String(x.type).startsWith('bpmn.') ? bzWord(x) : null; },
  rows: (model, view, id) => { const P = bzPdfPic(model, view), x = P.I.el(id); if (!x) return null;
    const r = [...(P.be.has(id) ? [`on ${P.I.called(P.be.get(id))}`] : P.laneOf(id) != null && P.laneOf(id) !== id ? [`in ${bzLabel(P.I.el(P.laneOf(id)))}`] : []), ...bzDocOf(x),
      // a pool's lanes in its row, each with its documentation (a lane has no row of its own)
      ...(x.type === BZ_POOL ? P.poolLanes(id).map(l => [bzLabel(P.I.el(l.id)), ...bzDocOf(P.I.el(l.id))].join(' — ')) : [])];
    return r.length ? r : null; },
  // the PDF's lines table: a line's name, then its documentation; the view's own line too, which bzPic draws (audit 24)
  text: (model, view, id) => { const e = (view ? bzPdfPic(model, view).I : bzPdfIdx(model)).E.get(id), d = e && bzProps(e).documentation;
    return BZ_HAS(d) ? [e.label, d].filter(BZ_HAS).map(t => String(t).trim()).join(' — ') : null; },
});

export { BZ_TYPE, BZ_RULES, bzGeo, bzProblems, bzDescribe, bzConnect, bzMoveTo, bzAdd, bzRemove, bzKey, bzOwners, bzOwner };
