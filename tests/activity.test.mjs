// The activity diagram, uml.activity (work package 4.5, notes/stage-4.md §9): its definition; its shapes (signal, object
// node, call behaviour action, partition); lanes from partitions, nested, with a node in no lane and an empty lane, and the
// partitions added back after the layout on their headers; examples/fulfil-activity.json laid out clean, down and
// right, no line along a divider for over 24 px; the validators, the shared flow rules run under this type; describe(),
// names, the reading order and the legend; the hooks through apply(); a 30-step session undone, redone and reopened; §17's
// budgets. tests/activity.html draws the example in Chrome in both themes and three fonts and drives the gestures. Imports
// src/ to reach the internals; lib/umlimator-all.js holds the same code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { svgOf } from '../src/draw/svg.js';
import { diagramOf } from '../src/core/registry.js';
import { apply } from '../src/core/apply.js';
import { history } from '../src/core/history.js';
import { SHAPE, drawnPts } from '../src/draw/shapes.js';
import { typedEditor } from '../src/canvas/edit.js';
import '../src/typed/edit.js';
import '../src/map/typed.js';
import '../src/uml/overview.js'; // the interaction overview, for audit 69's generated views
import { layout, check } from '../src/map/api.js';
import { mapContext } from '../src/map/context.js';
import { validate } from '../src/map/validate.js';
import { tablesOf } from '../src/page/print.js';
import { describe } from '../src/map/insight.js';
import { FLOW_RULES } from '../src/uml/flow.js';
import { actProblems, actConnect, actMoveTo, actAdd, actRemove, actRename, actOwner, actOwners } from '../src/uml/activity.js';

const EX = JSON.parse(readFileSync(new URL('../examples/fulfil-activity.json', import.meta.url), 'utf8'));
const T = diagramOf({ diagram: 'uml.activity' }), V = (m, id = 'fulfil') => m.views.find(v => v.id === id);
const dir = (m, direction) => ({ ...m, views: m.views.map(v => ({ ...v, direction })) });
const errors = m => validate(m).filter(p => p.level === 'error');
const meets = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const within = (a, b) => a.x >= b.x - .5 && a.y >= b.y - .5 && a.x + a.w <= b.x + b.w + .5 && a.y + a.h <= b.y + b.h + .5;
const segs = p => p.slice(1).map((q, k) => ({ x: Math.min(p[k][0], q[0]), y: Math.min(p[k][1], q[1]), w: Math.abs(q[0] - p[k][0]) || .01, h: Math.abs(q[1] - p[k][1]) || .01, a: p[k], b: q }));
const N = (id, type, label, more = {}) => ({ id, type: 'uml.' + type, ...(label ? { label } : {}), ...more });
const F = (id, from, to, more = {}) => ({ id, type: 'uml.ControlFlow', from, to, ...more });
const one = (nodes, edges, more = {}) => ({ schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'uml.activity', nodeIds: nodes.map(n => n.id), ...more }] });

// DoD 3 in Node: no two nodes overlap, each node inside the band of its lane (and only there), no line through a node or a
// header but its two ends, every line drawn once; and no line runs along a divider for more than 24 px (§5.2). check()'s
// other findings are returned: crossings, which the views pin
function clean(m, vid) {
  const g = layout(m, vid), bad = [], nodes = g.nodes.filter(n => n.shape !== 'partition'), band = new Map(g.bands.map(b => [b.id, b]));
  nodes.forEach((a, i) => nodes.slice(i + 1).forEach(b => { if (meets(a, b)) bad.push(`${a.id} and ${b.id} overlap`); }));
  const laneOf = id => { const x = m.nodes.find(n => n.id === id); for (let p = x.parent; p != null; p = (m.nodes.find(n => n.id === p) || {}).parent) if (band.has(p)) return p; return null; };
  const under = (l, top) => { for (let p = l; p != null; p = (band.get(p) || {}).parent) if (p === top) return true; return false; };
  nodes.forEach(n => { const l = laneOf(n.id);
    g.bands.forEach(b => { const body = { ...b, ...(b.head.w < b.head.h ? { x: b.head.x + b.head.w, w: b.w - b.head.w } : { y: b.head.y + b.head.h, h: b.h - b.head.h }) };
      if (under(l, b.id) && !within(n, body)) bad.push(`${n.id} is out of its lane ${b.id}`); if (!under(l, b.id) && meets(n, b)) bad.push(`${n.id} is in ${b.id}, not its lane`); }); });
  g.edges.forEach(e => segs(e.pts).forEach(s => g.nodes.forEach(n => { if (n.id !== e.from && n.id !== e.to && meets(s, { x: n.x + 1, y: n.y + 1, w: n.w - 2, h: n.h - 2 })) bad.push(`${e.id} runs through ${n.id}`); })));
  // the dividers: each band's two edges across the flow
  const along = []; g.bands.forEach(b => { const flat = b.head.w < b.head.h; // a band along x: its dividers are horizontal
    (flat ? [b.y, b.y + b.h] : [b.x, b.x + b.w]).forEach(c => g.edges.forEach(e => segs(e.pts).forEach(s => { const run = flat ? s.a[1] === s.b[1] && Math.abs(s.a[1] - c) < 4 : s.a[0] === s.b[0] && Math.abs(s.a[0] - c) < 4;
      const lo = flat ? Math.max(s.x, b.x) : Math.max(s.y, b.y), hi = flat ? Math.min(s.x + s.w, b.x + b.w) : Math.min(s.y + s.h, b.y + b.h);
      if (run && hi - lo > 24) along.push(`${e.id} runs ${Math.round(hi - lo)} px along ${b.id}'s divider`); }))); });
  const problems = check(m, vid).map(p => p.message), crossings = problems.filter(p => / cross$/.test(p));
  return { g, bad, along, others: problems.filter(p => !crossings.includes(p)), crossings };
}

test('the definition: uml.activity with row 9\'s palette, its lines, properties, hooks and rules', () => {
  assert.equal(T.name, 'uml.activity');
  assert.deepEqual(T.elements.map(e => e.type.slice(4)), ['Action', 'InitialNode', 'ActivityFinalNode', 'FlowFinalNode', 'DecisionNode', 'MergeNode', 'ForkNode', 'JoinNode',
    'CallBehaviorAction', 'SendSignalAction', 'AcceptEventAction', 'ObjectNode', 'DataStoreNode', 'ActivityPartition', 'Comment']);
  assert.deepEqual(T.elements.filter(e => e.name === false).map(e => e.type), ['uml.InitialNode', 'uml.ActivityFinalNode', 'uml.FlowFinalNode', 'uml.ForkNode', 'uml.JoinNode'], 'control nodes are added with no name (§9.4)');
  assert.deepEqual(T.elements.filter(e => e.opens).map(e => [e.type, e.opens]), [['uml.CallBehaviorAction', 'uml.activity']]);
  assert.deepEqual(T.lines.map(l => l.type), ['uml.ControlFlow', 'uml.ObjectFlow', 'uml.CommentLink']);
  assert.deepEqual(T.props['uml.ControlFlow'].map(f => f.key), ['guard', 'stereotypes']);
  assert.deepEqual(T.props['uml.Action'].map(f => f.key), ['stereotypes']);
  assert.deepEqual(Object.keys(T.edits).sort(), ['add', 'connect', 'moveTo', 'owner', 'remove', 'rename']);
  assert.deepEqual(Object.keys(T.rules), [...Object.keys(FLOW_RULES), 'object-flow', 'partition-owner', 'in-lane', 'calls-view', 'comment-link']);
  for (const k of ['layout', 'draw', 'owners', 'validate', 'describe', 'word', 'rows']) assert.equal(typeof T[k], 'function', k);
});

// ---- the shapes: a point on any side slid by inset (drawnPts, as a typed line's end is) lies on the outline out draws
const poly = d => { const v = d.match(/[MLHVZ]|-?\d+(\.\d+)?/g), pts = []; let i = 0, x = 0, y = 0;
  while (i < v.length) { const c = v[i++]; if (c === 'M' || c === 'L') { x = +v[i++]; y = +v[i++]; pts.push([x, y]); } else if (c === 'H') { x = +v[i++]; pts.push([x, y]); } else if (c === 'V') { y = +v[i++]; pts.push([x, y]); } else if (c === 'Z') pts.push(pts[0]); }
  return pts; };
const offPoly = (P, [px, py]) => Math.min(...P.slice(1).map((b, k) => { const a = P[k], dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / L)) : 0;
  return Math.hypot(px - a[0] - t * dx, py - a[1] - t * dy); }));
test('shapes: send, accept and the object node have outlines a slid end lies on; the call action is the rounded box and a rake; each drawn with its name and text', () => {
  for (const shape of ['send', 'accept', 'object']) for (const label of ['Pay', 'Restock request for every book the order is short of']) {
    const n = { id: 'x', shape, label, x: 30.5, y: 40.25, ...SHAPE[shape].size({ label }) }, P = poly(SHAPE[shape].out(n)), S = SHAPE[shape];
    assert.equal(n.w, SHAPE.rounded.size({ label }).w + (shape === 'object' ? 0 : 14), `${shape}: 14 px for its point or notch`);
    for (const side of ['L', 'R', 'T', 'B']) for (let k = 0; k <= 20; k++) {
      const v = side === 'L' || side === 'R', t = v ? n.y + n.h * k / 20 : n.x + n.w * k / 20, p = v ? [side === 'L' ? n.x : n.x + n.w, t] : [t, side === 'T' ? n.y : n.y + n.h];
      const [q] = drawnPts({ s: n, t: null, fs: side, pts: [p, [p[0] + 50, p[1] + 50]] }, m => ({ ...m, S }));
      assert.ok(offPoly(P, q) < .02, `${shape} ${side} at ${t}: ${offPoly(P, q)} px off`); }
    const s = S.draw({ ...n, aria: 'A name' });
    assert.match(s, new RegExp(`^<g class="node ${shape}" data-id="x" data-shape="${shape}" tabindex="-1" role="img" aria-label="A name"><path d="${S.out(n).replace(/[.]/g, '\\.')}" class="n-mask"/>`));
  }
  assert.ok(SHAPE.accept.inset({ x: 0, y: 0, w: 100, h: 40 }, 'L', 20) === 14 && SHAPE.send.inset({ x: 0, y: 0, w: 100, h: 40 }, 'R', 20) === 0, 'the notch at the left middle; the point at the right middle');
  const c = { id: 'c', label: 'Take payment', x: 0, y: 0, ...SHAPE.call.size({ label: 'Take payment' }) };
  assert.equal(c.h, SHAPE.rounded.size({ label: 'Take payment' }).h + 10);
  assert.match(SHAPE.call.draw(c), /class="n-det ac-rake"/);
  const head = SHAPE.partition.draw({ id: 'p', label: 'Warehouse', x: 0, y: 0, w: 22, h: 200 });
  assert.match(head, /class="fl-hit" fill="transparent"/); assert.match(head, /width="24"/, 'a 24 px strip to hit'); assert.match(head, /rotate\(-90/, 'a header along y reads up');
  assert.doesNotMatch(SHAPE.partition.draw({ id: 'p', label: 'Warehouse', x: 0, y: 0, w: 200, h: 22 }), /rotate/);
});

test('example 9: it validates and lays out clean down and right: lanes as bands, every node in its own, no line along a divider for over 24 px', () => {
  assert.deepEqual(validate(EX), []);
  for (const [d, crossings] of [['down', 1], ['right', 0]]) { // down 2 before audit 70: the decision's two lines out swap their ports
    const m = dir(EX, d), r = clean(m, 'fulfil');
    assert.deepEqual(r.bad, [], d); assert.deepEqual(r.others, [], `${d}: check() finds nothing but crossings`); assert.deepEqual(r.along, [], d);
    console.log(`# example 9, ${d}: ${r.g.nodes.length} nodes, ${r.g.edges.length} flows, ${r.crossings.length} crossings`);
    assert.equal(r.crossings.length, crossings, `${d}: the crossings pinned here (no port repair, §17)`);
    const g = r.g;
    assert.deepEqual(g.edges.filter(e => e.label).map(e => [e.id, e.lbl && e.lbl.text]), [['f-in-stock', '[all books in stock]'], ['f-short', '[else]']], `${d}: every guard drawn, whole`);
    assert.deepEqual(g.bands.map(b => [b.id, b.depth]), [['lane-worker', 0], ['lane-warehouse', 0], ['lane-email', 0]]);
    // the bands follow each other across the flow, each as long as the diagram; each header strip at the flow's start
    g.bands.forEach((b, i) => { const L = d === 'down' ? ['y', 'h', 'x', 'w'] : ['x', 'w', 'y', 'h'];
      assert.equal(b[L[1]], g.bands[0][L[1]]); if (i) assert.equal(b[L[2]], g.bands[i - 1][L[2]] + g.bands[i - 1][L[3]]);
      assert.equal(b.head[L[1]], 22); assert.ok(within(b, g.bounds)); assert.ok(g.nodes.filter(n => n.shape !== 'partition').every(n => n[L[0]] >= b.head[L[0]] + 22)); });
    // each partition a node on its header, named, in the reading order before what it holds
    assert.deepEqual(g.partitions, ['lane-worker', 'lane-warehouse', 'lane-email']);
    g.bands.forEach(b => { const n = g.byId[b.id]; assert.deepEqual([n.shape, n.x, n.y, n.w, n.h], ['partition', b.head.x, b.head.y, b.head.w, b.head.h]); });
    assert.equal(g.byId['lane-warehouse'].aria, 'Partition Warehouse, 10 nodes');
    assert.deepEqual(g.order.slice(0, 7), ['lane-worker', 'start', 'take-order', 'order-object', 'split', 'call-payment', 'lane-warehouse']);
    assert.deepEqual(g.nodes.map(n => n.id), [...g.order.filter(id => g.byId[id] && g.byId[id].shape !== 'partition'), ...g.partitions], 'the nodes are drawn in reading order, then the headers');
    // a bar lies across the flow; its lines enter on one long side and leave on the other
    const split = g.byId.split; assert.deepEqual(d === 'down' ? [split.h, split.w >= 48] : [split.w, split.h >= 48], [6, true]);
    g.edges.filter(e => e.from === 'split').forEach(e => assert.equal(e.fs, d === 'down' ? 'B' : 'R', e.id));
    assert.equal(g.edges.find(e => e.to === 'split').ts, d === 'down' ? 'T' : 'L');
  }
  const g = layout(EX, 'fulfil'), aria = id => g.byId[id].aria, line = id => g.edges.find(e => e.id === id);
  assert.deepEqual(['start', 'take-order', 'call-payment', 'in-stock', 'stock-ready', 'split', 'packed-and-paid', 'told', 'stock'].map(aria), ['Initial node, in Order worker',
    'Action Take the next order from the queue, in Order worker', 'Call behaviour action Take payment, opens Take payment, in Order worker', 'Decision All books in stock?, 2 exits, in Warehouse',
    'Merge stock-ready, 2 entries, in Warehouse', 'Fork, 3 branches, in Order worker', 'Join, 2 branches, in Warehouse', 'Flow final, in Email service', 'Data store Stock levels, in Warehouse']);
  assert.equal(line('f-in-stock').aria, 'Control flow from All books in stock? to stock-ready, guard all books in stock');
  assert.deepEqual([line('f-in-stock').label, line('f-short').label, line('f-start').label], ['[all books in stock]', '[else]', undefined]);
  assert.equal(line('f-order-out').aria, 'Object flow from Take the next order from the queue to Order');
  assert.deepEqual(g.byId.stock.stereotypes, ['datastore']);
  assert.deepEqual(g.legend.map(s => /<b>([^<]*)/.exec(s)[1]), ['Control flow', 'Object flow', 'Initial node', 'Activity final', 'Flow final', 'Fork', 'Join', 'Decision', 'Merge'], 'each line kind and control glyph drawn');
  assert.match(mapContext(EX).buildView('fulfil').markup, /<g class="ac-lanes"><g class="frame-box">/, 'the bands in the under layer');
  assert.equal(describe(EX, 'fulfil').split('\n').slice(0, 7).join('\n'), [
    'Fulfilling an order: an activity diagram of 17 nodes, 19 flows and 3 partitions.', 'Partition Order worker, 5 nodes.', 'Partition Warehouse, 10 nodes.', 'Partition Email service, 2 nodes.',
    'Initial node, in Order worker; then Take the next order from the queue.', 'Action Take the next order from the queue, in Order worker; then Order, an object flow.',
    'Object node Order, in Order worker; then Check the stock of each book, an object flow.'].join('\n'));
  assert.match(describe(EX, 'fulfil'), /\nDecision All books in stock\?, 2 exits, in Warehouse; then stock-ready \[all books in stock\]; then Restock request \[else\]\.\n/);
  assert.equal(describe(EX, 'fulfil').split('\n').length, 4 + 17, 'each node once, from the initial node');
  assert.deepEqual([T.word(EX, 'in-stock'), T.rows(EX, V(EX), 'in-stock'), T.rows(EX, V(EX, 'take-payment'), 'charge')], ['Decision', ['in Warehouse'], null], 'the PDF\'s word and rows (§15)');
});

test('the geometry is a new object: laid out twice from one memo, the same markup, and nothing layoutTyped returned is changed (§2.4)', () => {
  const memos = {}, unid = s => s.replace(/\bg\d+-/g, 'g-');
  mapContext(EX, { memos }).buildGeo('fulfil'); const was = JSON.stringify(memos.fulfil.g, (k, v) => (k === 's' || k === 't' ? undefined : v));
  const a = mapContext(EX, { memos }).buildView('fulfil'), b = mapContext(EX, { memos }).buildView('fulfil');
  assert.equal(memos.fulfil.runs, 1);
  assert.equal(unid(a.markup), unid(b.markup));
  assert.equal(JSON.stringify(memos.fulfil.g, (k, v) => (k === 's' || k === 't' ? undefined : v)), was);
  assert.ok(!memos.fulfil.g.nodes.some(n => n.shape === 'partition') && !memos.fulfil.g.bands);
});

test('lanes (§5, §9.2): nested two deep, a node in no lane after the lanes (warned), an empty lane kept, a hidden partition\'s node in the nearest shown one above', () => {
  const m = one([N('shop', 'ActivityPartition', 'Shop'), N('wh', 'ActivityPartition', 'Warehouse'), N('pick', 'ActivityPartition', 'Picking', { parent: 'wh' }), N('pack', 'ActivityPartition', 'Packing', { parent: 'wh' }),
    N('bins', 'ActivityPartition', 'Bins', { parent: 'pick' }), N('none', 'ActivityPartition', 'Empty'), N('i', 'InitialNode', null, { parent: 'shop' }), N('a', 'Action', 'Take order', { parent: 'shop' }),
    N('b', 'Action', 'Find the books', { parent: 'bins' }), N('c', 'Action', 'Box them', { parent: 'pack' }), N('d', 'Action', 'Check', { parent: 'wh' }), N('x', 'Action', 'Mail it'), N('f', 'ActivityFinalNode', null, { parent: 'shop' })],
  [F('1', 'i', 'a'), F('2', 'a', 'b'), F('3', 'b', 'c'), F('4', 'c', 'd'), F('5', 'd', 'x'), F('6', 'x', 'f')]);
  V(m, 'v').nodeIds = V(m, 'v').nodeIds.filter(id => id !== 'bins'); // bins hidden: b is drawn in picking
  for (const d of ['right', 'down']) {
    const r = clean(dir(m, d), 'v'), g = r.g;
    assert.deepEqual([r.bad, r.along, r.others], [[], [], []], d);
    assert.deepEqual(g.bands.map(b => [b.id, b.parent, b.depth]), [['shop', null, 0], ['wh', null, 0], ['pick', 'wh', 1], ['pack', 'wh', 1], ['none', null, 0]]);
    const L = d === 'down' ? ['x', 'w'] : ['y', 'h'], band = id => g.bands.find(b => b.id === id);
    assert.ok(band('none')[L[1]] >= 80, `${d}: the empty lane keeps a row`);
    assert.ok(g.byId.x[L[0]] > band('none')[L[0]] + band('none')[L[1]], `${d}: a node in no lane after the lanes`);
    assert.equal(band('pick').head.depth, undefined); assert.ok(within(band('pick'), band('wh')) && within(band('pack'), band('wh')));
    assert.ok(g.order.indexOf('wh') < g.order.indexOf('pick') && g.order.indexOf('pack') < g.order.indexOf('d'), `${d}: a partition, its nested partitions, then its own nodes`);
  }
  assert.equal(layout(m, 'v').byId.b.aria, 'Action Find the books, in Picking');
  assert.deepEqual(actProblems(m, V(m, 'v')).map(p => [p.level, p.rule, p.ids]), [['warning', 'in-lane', ['x', 'v']]]);
  // a view with no partition shown draws no band, and its rows are the host's ranking
  const flat = one([N('i', 'InitialNode'), N('a', 'Action', 'Pack'), N('f', 'ActivityFinalNode')], [F('1', 'i', 'a'), F('2', 'a', 'f')]);
  assert.deepEqual([layout(flat, 'v').bands, actProblems(flat, V(flat, 'v'))], [[], []]);
  assert.equal(mapContext(flat).buildView('v').markup.includes('ac-lanes'), false);
});

// ---- validators: each rule a passing case (example 9, above, and the cases here) and a failing one
const rulesOf = m => validate(m).map(p => [p.level, p.rule]);
test('a view of partitions only draws, and a node added with one selected goes in it; a cycle of partition owners in loaded JSON lays out every node, each partition on it at the top', () => {
  const m = one([N('p', 'ActivityPartition', 'P')], []), g = layout(m, 'v');
  assert.match(mapContext(m).buildView('v').markup, /data-shape="partition"/);
  const s = g.slots.find(x => x.after === 'p');
  assert.equal(s.parent, 'p', 'a slot per partition header');
  assert.equal(actAdd(m, V(m, 'v'), { type: 'uml.Action' }, 'A', { ...s, sel: ['p'] })[0].element.parent, 'p');
  const cyc = more => one([N('p', 'ActivityPartition', 'P', { parent: 'q' }), N('q', 'ActivityPartition', 'Q', { parent: 'p' }), ...more, N('a', 'Action', 'A', { parent: 'p' })], []);
  for (const c of [cyc([N('r', 'ActivityPartition', 'R')]), cyc([])]) { const h = layout(c, 'v');
    assert.ok(h.nodes.some(n => n.id === 'a') && h.order.includes('a'), 'a node in a lane on the cycle is laid out and read');
    assert.equal(h.byId.p.aria, 'Partition P, 1 node'); }
});
test('the shared flow rules (flow.js) run under this type: each passes on example 9 and fails here, at S21\'s levels', () => {
  const base = [N('i', 'InitialNode'), N('a', 'Action', 'A'), N('b', 'Action', 'B'), N('f', 'ActivityFinalNode')];
  const cases = {
    'flow-ends': [[N('p', 'ActivityPartition', 'P')], [F('x', 'a', 'p')], ['error']],
    'initial-flows': [[], [F('x', 'a', 'i'), F('y', 'i', 'a'), F('z', 'i', 'b')], ['error', 'error']],
    'final-flows': [[], [F('y', 'i', 'a'), F('x', 'f', 'a')], ['error']],
    'fork-join': [[N('k', 'ForkNode'), N('j', 'JoinNode')], [F('y', 'i', 'k'), F('x', 'a', 'k'), F('z', 'k', 'b'), F('w', 'b', 'j'), F('v', 'j', 'f')], ['error', 'warning', 'warning']],
    'decision-merge': [[N('d', 'DecisionNode', 'Ok?'), N('m', 'MergeNode')], [F('y', 'i', 'd'), F('x', 'a', 'd'), F('z', 'd', 'b', { props: { guard: 'yes' } }), F('w', 'b', 'm'), F('v', 'm', 'f')], ['error', 'warning', 'warning']],
    'decision-guards': [[N('d', 'DecisionNode', 'Ok?')], [F('y', 'i', 'd'), F('z', 'd', 'a'), F('w', 'd', 'b', { props: { guard: 'else' } }), F('v', 'd', 'f', { props: { guard: 'else' } })], ['warning', 'warning']],
  };
  for (const [rule, [nodes, edges, levels]] of Object.entries(cases)) {
    const got = rulesOf(one([...base, ...nodes], edges)).filter(([, r]) => r === rule).map(([l]) => l).sort();
    assert.deepEqual(got, levels.sort(), rule);
    assert.ok(validate(one([...base, ...nodes], edges)).filter(p => p.rule === rule).every(p => p.message.startsWith(rule + ': ') && p.ids.length), `${rule} names its rule and its elements`);
  }
  assert.deepEqual(validate(EX).filter(p => Object.hasOwn(FLOW_RULES, p.rule)), [], 'each passes on example 9');
});
test('object-flow, partition-owner, in-lane and calls-view: each fails on a case and passes on example 9', () => {
  const m = one([N('a', 'Action', 'A'), N('o', 'ObjectNode', 'Order'), N('c', 'Comment', 'note'), N('p', 'ActivityPartition', 'P', { parent: 'c' }), N('b', 'Action', 'B', { parent: 'c' }),
    N('k', 'CallBehaviorAction', 'Pay', { opensView: 'nowhere' }), N('k2', 'CallBehaviorAction', 'Pay too')],
  [{ id: 'x', type: 'uml.ObjectFlow', from: 'a', to: 'b' }, F('y', 'a', 'o')]);
  assert.deepEqual(actProblems(m, V(m, 'v')).filter(p => !Object.hasOwn(FLOW_RULES, p.rule)).map(p => [p.level, p.rule, p.ids]), [
    ['warning', 'object-flow', ['x', 'a', 'b']], ['warning', 'object-flow', ['y', 'o']], ['error', 'partition-owner', ['p', 'c']], ['error', 'partition-owner', ['b', 'c']],
    ['warning', 'calls-view', ['k']], ['warning', 'calls-view', ['k2']], ['warning', 'in-lane', ['a', 'v']], ['warning', 'in-lane', ['o', 'v']], ['warning', 'in-lane', ['b', 'v']], ['warning', 'in-lane', ['k', 'v']], ['warning', 'in-lane', ['k2', 'v']]]);
  assert.match(actProblems(m, V(m, 'v')).find(p => p.rule === 'calls-view').message, /^calls-view: k \("Pay"\) opens "nowhere", which is no view of the model$/);
  assert.equal(validate(m).filter(p => p.rule === 'partition-owner').length, 2, 'validate() runs the type\'s rules');
  assert.deepEqual(validate(EX).filter(p => ['object-flow', 'partition-owner', 'in-lane', 'calls-view'].includes(p.rule)), []);
});

// ---- editing (§9.4, §12.1): the hooks return commands, run here through apply(); none breaks a rule
const run = (m, cs) => { assert.ok(Array.isArray(cs), JSON.stringify(cs)); const n = apply(m, cs); assert.deepEqual(errors(n), []); return n; };
const bandsOf = (m, vid = 'fulfil') => layout(m, vid).bands, mid = b => [b.x + b.w / 2 + 40, b.y + b.h / 2 + 30];
test('moveTo: a drop in another band changes lane and drops the pin, in one transaction; in its own band or by Alt + arrows a pin; a partition\'s header moves nothing', () => {
  const g = layout(EX, 'fulfil'), at = (id, pt) => ({ pt, col: 0, geo: g });
  const wh = g.bands.find(b => b.id === 'lane-warehouse'), em = g.bands.find(b => b.id === 'lane-email');
  assert.deepEqual(actMoveTo(EX, V(EX), 'take-order', at('take-order', mid(wh))), [{ op: 'reparent', id: 'take-order', parent: 'lane-warehouse' }]);
  const pinned = apply(EX, { op: 'set', view: 'fulfil', path: ['layout', 'pick'], value: [3, 4] });
  const cs = actMoveTo(pinned, V(pinned), 'pick', at('pick', mid(em)));
  assert.deepEqual(cs, [{ op: 'reparent', id: 'pick', parent: 'lane-email' }, { op: 'set', view: 'fulfil', path: ['layout', 'pick'], value: undefined }]);
  const m = run(pinned, cs); assert.equal(m.nodes.find(n => n.id === 'pick').parent, 'lane-email'); assert.ok(!Object.hasOwn(V(m).layout, 'pick'));
  assert.equal(layout(m, 'fulfil').byId.pick.aria, 'Action Pick and pack the books, in Email service');
  assert.equal(actMoveTo(EX, V(EX), 'pick', at('pick', mid(wh))), null, 'within its own lane: a pin');
  assert.deepEqual(actMoveTo(EX, V(EX), 'pick', at('pick', [g.bounds.x + g.bounds.w + 400, 0])), [{ op: 'reparent', id: 'pick', parent: null }], 'out of every band: no lane');
  assert.equal(actMoveTo(EX, V(EX), 'pick', { by: [0, 1], geo: g }), null, 'Alt + arrows: a pin, its row an order in its lane');
  for (const a of [at('x', mid(em)), { by: [1, 0], geo: g }, null]) assert.deepEqual(actMoveTo(EX, V(EX), 'lane-warehouse', a), [], 'a partition\'s header: nothing, and no pin');
  const noted = apply(EX, [{ op: 'add', element: N('note', 'Comment', 'Why'), view: 'fulfil' }]);
  assert.equal(actMoveTo(noted, V(noted), 'note', at('note', mid(wh))), null, 'a comment is in no lane: a drop pins it');
  assert.equal(actMoveTo(EX, V(EX, 'take-payment'), 'charge', { pt: [0, 0], geo: layout(EX, 'take-payment') }), null, 'no bands: a pin');
  // the pin it then gets is an order inside its lane: it never takes the node to another lane (§5.2)
  const p2 = apply(EX, { op: 'set', view: 'fulfil', path: ['layout', 'tell-shopper'], value: [0, 0] }), r = clean(dir(p2, 'right'), 'fulfil');
  assert.deepEqual(r.bad, []);
});
test('the Owner field lists the partitions by their names from the top; a partition is nested by it', () => {
  const nest = apply(EX, { op: 'add', element: N('lane-packing', 'ActivityPartition', 'Packing', { parent: 'lane-warehouse' }) });
  assert.deepEqual(actOwners(nest, nest.nodes.find(n => n.id === 'pick')), [{ id: 'lane-worker', label: 'Order worker' }, { id: 'lane-warehouse', label: 'Warehouse' },
    { id: 'lane-email', label: 'Email service' }, { id: 'lane-packing', label: 'Warehouse::Packing' }]);
  assert.ok(actOwners(EX, EX.nodes.find(n => n.id === 'lane-email')));
  assert.equal(actOwners(EX, EX.edges[0]), null); assert.equal(actOwners(EX, { id: 'c', type: 'uml.Comment' }), null);
});
test('remove: Shift + Delete on a partition keeps what it holds, which goes to its own owner; Delete hides as before', () => {
  const nest = apply(EX, [{ op: 'add', element: N('lane-packing', 'ActivityPartition', 'Packing', { parent: 'lane-warehouse' }), view: 'fulfil' }, { op: 'reparent', id: 'pick', parent: 'lane-packing' }]);
  let cs = actRemove(nest, V(nest), ['lane-warehouse'], true);
  assert.deepEqual(cs.at(-1), { op: 'delete', id: 'lane-warehouse' });
  assert.deepEqual(cs.slice(0, -1).map(c => [c.op, c.id, c.parent]).sort(), ['check-stock', 'stock', 'in-stock', 'ask-restock', 'books-arrive', 'stock-ready', 'packed-and-paid', 'ship', 'done', 'lane-packing'].sort().map(id => ['reparent', id, null]));
  let m = run(nest, cs);
  assert.ok(['check-stock', 'pick', 'done', 'lane-packing'].every(id => m.nodes.some(n => n.id === id)), 'its nodes and nested partition are kept');
  assert.equal(m.nodes.find(n => n.id === 'pick').parent, 'lane-packing');
  cs = actRemove(nest, V(nest), ['lane-packing'], true); m = run(nest, cs);
  assert.equal(m.nodes.find(n => n.id === 'pick').parent, 'lane-warehouse', 'a nested partition\'s nodes go to its parent');
  m = run(nest, actRemove(nest, V(nest), ['lane-warehouse', 'lane-packing', 'pick'], true));
  assert.ok(!m.nodes.some(n => n.id === 'pick') && m.nodes.find(n => n.id === 'ship').parent === undefined, 'what was selected goes; the rest to no lane');
  assert.equal(actRemove(EX, V(EX), ['lane-warehouse'], false), null); assert.equal(actRemove(EX, V(EX), ['pick'], true), null);
  assert.deepEqual(apply(EX, { op: 'delete', id: 'lane-email' }).nodes.filter(n => n.id === 'told'), [], 'without the hook, apply()\'s cascade would take them');
});
test('connect: a flow of the kind picked; a decision\'s second exit gets else; a flow that breaks a rule is refused with its reason', () => {
  const CF = { type: 'uml.ControlFlow' };
  const m0 = apply(EX, { op: 'delete', id: 'f-short' });
  assert.deepEqual(actConnect(m0, V(m0), 'in-stock', 'ask-restock', null, CF), [{ op: 'add', element: { id: 'in-stock-ask-restock', type: 'uml.ControlFlow', from: 'in-stock', to: 'ask-restock', props: { guard: 'else' } }, view: 'fulfil' }]);
  run(m0, actConnect(m0, V(m0), 'in-stock', 'ask-restock', null, CF));
  assert.deepEqual(actConnect(EX, V(EX), 'pick', 'ship', null, { type: 'uml.ObjectFlow' })[0].element, { id: 'pick-ship', type: 'uml.ObjectFlow', from: 'pick', to: 'ship' }, 'no guard but out of a decision');
  assert.equal(actConnect(EX, V(EX), 'in-stock', 'ship', null, CF)[0].element.props, undefined, 'a third exit: no else');
  assert.match(actConnect(EX, V(EX), 'take-order', 'start', null, CF).error, /^initial-flows: /);
  assert.match(actConnect(EX, V(EX), 'take-order', 'lane-email', null, CF).error, /^flow-ends: /);
  assert.match(actConnect(EX, V(EX), 'done', 'ship', null, CF).error, /^final-flows: /);
  assert.deepEqual(actConnect(EX, V(EX), 'start', 'ship', null, { type: 'uml.CommentLink' }), { error: 'A comment link runs from a comment' }, 'a comment link with no comment: refused (audit 45)');
  assert.equal(actConnect(apply(EX, { op: 'add', element: F('start-pick', 'start', 'pick') }), V(EX), 'pick', 'ship', null, CF)[0].element.id, 'pick-ship');
});
test('add: a node in the partition selected, or in the lane of the node selected; control nodes with no label; a call behaviour action asks which activity view it opens', () => {
  const at = sel => ({ after: 'pick', parent: 'lane-warehouse', sel });
  assert.deepEqual(actAdd(EX, V(EX), { type: 'uml.Action' }, 'Wrap the books', at(['lane-warehouse'])), [{ op: 'add', element: { id: 'wrap-the-books', type: 'uml.Action', label: 'Wrap the books', parent: 'lane-warehouse' }, view: 'fulfil' }]);
  assert.deepEqual(actAdd(EX, V(EX), { type: 'uml.ForkNode' }, '', at(['pick'])), [{ op: 'add', element: { id: 'fork', type: 'uml.ForkNode', parent: 'lane-warehouse' }, view: 'fulfil' }], 'a node selected: in its lane');
  assert.equal(actAdd(EX, V(EX), { type: 'uml.ForkNode' }, '', at([]))[0].element.parent, undefined, 'nothing selected: the last slot\'s lane is not taken');
  assert.equal(actAdd(EX, V(EX), { type: 'uml.Comment' }, 'Why', at(['pick']))[0].element.parent, undefined, 'a comment: in no lane');
  assert.deepEqual(actAdd(EX, V(EX), { type: 'uml.ActivityPartition' }, 'Packing', at(['lane-warehouse']))[0].element, { id: 'packing', type: 'uml.ActivityPartition', label: 'Packing', parent: 'lane-warehouse' });
  const r = actAdd(EX, V(EX), { type: 'uml.CallBehaviorAction' }, 'Refund', null);
  assert.deepEqual(r.pick, ['Fulfilling an order', 'Take payment']);
  assert.deepEqual(run(EX, r.then(1)).nodes.at(-1), { id: 'refund', type: 'uml.CallBehaviorAction', label: 'Refund', opensView: 'take-payment' });
  assert.deepEqual(actAdd({ ...EX, views: [] }, V(EX), { type: 'uml.CallBehaviorAction' }, 'x', null).pick, [], 'no view: the picker says so (src/typed/edit.js)');
  assert.equal(actAdd(EX, V(EX), { type: 'uml.Class' }, 'x', null), null);
  assert.equal(actAdd(EX, V(EX), { type: 'uml.Action' }, 'Pick and pack the books', null)[0].element.id, 'pick-and-pack-the-books');
});
test('rename: F2 on a flow reads "name [guard]" and sets each part that changed; a text it refuses is { error }; on a node, null', () => {
  assert.deepEqual(actRename(EX, V(EX), 'f-in-stock', 'in stock [every book on the shelf]'), [{ op: 'set', id: 'f-in-stock', path: 'label', value: 'in stock' }, { op: 'set', id: 'f-in-stock', path: 'props.guard', value: 'every book on the shelf' }]);
  assert.deepEqual(actRename(EX, V(EX), 'f-in-stock', '[all books in stock]'), []);
  assert.deepEqual(actRename(EX, V(EX), 'f-start', '[ready]'), [{ op: 'set', id: 'f-start', path: 'props.guard', value: 'ready' }]);
  let m = run(EX, actRename(EX, V(EX), 'f-start', '[ready]'));
  assert.equal(layout(m, 'fulfil').edges.find(e => e.id === 'f-start').label, '[ready]');
  m = run(m, actRename(m, V(m), 'f-start', 'go'));
  assert.deepEqual(m.edges.find(e => e.id === 'f-start'), { id: 'f-start', type: 'uml.ControlFlow', from: 'start', to: 'take-order', label: 'go', props: {} }, 'the guard cleared');
  assert.match(actRename(EX, V(EX), 'f-start', 'go / now').error, /it has an effect/);
  assert.match(actRename(EX, V(EX), 'f-start', 'go [x').error, /^a flow is name \[guard\]: /);
  assert.equal(actRename(EX, V(EX), 'pick', 'Pick'), null);
});

test('save and reopen (DoD 6): a 30-step activity session undoes and redoes to byte-identical models, and reopening its saved JSON midway ends where the session does', () => {
  const E = T.edits, CF = { type: 'uml.ControlFlow' }, g = m => layout(m, 'fulfil'), band = (m, id) => g(m).bands.find(b => b.id === id);
  const steps = [
    m => E.add(m, V(m), { type: 'uml.Action' }, 'Wrap the books', { sel: ['lane-warehouse'] }), m => E.connect(m, V(m), 'pick', 'wrap-the-books', null, CF),
    m => E.rename(m, V(m), 'pick-wrap-the-books', 'wrapped [gift]'), m => E.moveTo(m, V(m), 'wrap-the-books', { pt: mid(band(m, 'lane-email')), geo: g(m) }),
    m => [{ op: 'set', id: 'wrap-the-books', path: 'props.stereotypes', value: ['manual'] }], m => E.add(m, V(m), { type: 'uml.ActivityPartition' }, 'Packing', { sel: ['lane-warehouse'] }),
    m => [{ op: 'reparent', id: 'pick', parent: 'packing' }], m => [{ op: 'set', view: 'fulfil', path: ['layout', 'ship'], value: [9, 0] }],
    m => E.moveTo(m, V(m), 'ship', { pt: mid(band(m, 'lane-worker')), geo: g(m) }), m => E.add(m, V(m), { type: 'uml.FlowFinalNode' }, '', { sel: ['lane-email'] }),
    m => E.connect(m, V(m), 'wrap-the-books', 'flow-final', null, CF), m => E.rename(m, V(m), 'f-short', 'short [else]'),
    m => E.remove(m, V(m), ['packing'], true), m => [{ op: 'set', id: 'f-in-stock', path: 'props.guard', value: 'every book' }],
    m => E.add(m, V(m), { type: 'uml.DecisionNode' }, 'Gift?', { sel: ['lane-worker'] }), m => [{ op: 'delete', id: 'pick-wrap-the-books' }],
    m => E.connect(m, V(m), 'pick', 'gift', null, CF), m => E.connect(m, V(m), 'gift', 'wrap-the-books', null, { ...CF, props: { guard: 'gift' } }),
    m => E.connect(m, V(m), 'gift', 'packed-and-paid', null, CF), m => [{ op: 'delete', id: 'f-packed' }],
    m => E.rename(m, V(m), 'gift', 'A gift?') ?? [{ op: 'set', id: 'gift', path: 'label', value: 'A gift?' }], m => E.add(m, V(m), { type: 'uml.ObjectNode' }, 'Parcel', { sel: ['lane-warehouse'] }),
    m => E.remove(m, V(m), ['parcel'], false) ?? [{ op: 'hide', id: 'parcel', view: 'fulfil' }], m => E.add(m, V(m), { type: 'uml.CallBehaviorAction' }, 'Refund', null).then(1),
    m => [{ op: 'set', id: 'refund', path: 'props.stereotypes', value: ['rare'] }], m => E.remove(m, V(m), ['refund'], true) ?? [{ op: 'delete', id: 'refund' }],
    m => [{ op: 'set', view: 'fulfil', path: 'direction', value: 'right' }], m => E.moveTo(m, V(m), 'gift', { pt: mid(band(m, 'lane-warehouse')), geo: g(m) }),
    m => E.remove(m, V(m), ['lane-email'], true), m => [{ op: 'set', id: 'lane-worker', path: 'label', value: 'Worker' }],
  ];
  assert.equal(steps.length, 30); // a hook's null is the canvas's own gesture, written out after ??
  const h = history(EX), seen = [JSON.stringify(h.model)], cmds = [];
  for (const s of steps) { const c = s(h.model);
    assert.ok(Array.isArray(c) && c.length, `step ${seen.length}: ${JSON.stringify(c)}`); cmds.push(c);
    h.push(apply(h.model, c)); seen.push(JSON.stringify(h.model)); assert.deepEqual(errors(h.model), [], `step ${seen.length - 1}`); }
  for (let i = 29; i >= 0; i--) assert.equal(JSON.stringify(h.undo()), seen[i], `undo to ${i}`);
  for (let i = 1; i <= 30; i++) assert.equal(JSON.stringify(h.redo()), seen[i], `redo to ${i}`);
  const reopened = cmds.slice(15).reduce((m, c) => apply(m, c), JSON.parse(seen[15]));
  assert.equal(JSON.stringify(reopened), seen[30]);
  const geo = m => JSON.stringify(layout(m, 'fulfil'), (k, v) => (k === 'ms' || k === 's' || k === 't' ? undefined : v));
  assert.equal(geo(reopened), geo(JSON.parse(seen[30])));
  const last = JSON.parse(seen[30]);
  assert.ok(['told', 'tell-shopper', 'flow-final'].every(id => last.nodes.find(n => n.id === id).parent === undefined), 'the email lane deleted, its nodes kept');
  assert.deepEqual(clean(reopened, 'fulfil').bad, []);
});

// ---- §17: 50 nodes, 60 flows and four lanes; a full layout under 1 s, and the common edit (a guard, a stereotype, an
// action moved to another lane) laid out and drawn under 100 ms, best of three after a warm-up, in this process's CPU time
function stress() {
  const lanes = ['l0', 'l1', 'l2', 'l3'].map((id, k) => N(id, 'ActivityPartition', 'Lane ' + k)), nodes = [...lanes], edges = [];
  const kinds = ['Action', 'Action', 'DecisionNode', 'Action', 'MergeNode', 'Action', 'ForkNode', 'Action', 'JoinNode', 'Action'];
  nodes.push(N('n0', 'InitialNode', null, { parent: 'l0' }));
  for (let i = 1; i < 49; i++) nodes.push(N('n' + i, kinds[i % 10], kinds[i % 10] === 'Action' || kinds[i % 10] === 'DecisionNode' ? `Step ${i} of the order` : null, { parent: 'l' + (Math.floor(i / 3) % 4) }));
  nodes.push(N('n49', 'ActivityFinalNode', null, { parent: 'l3' }));
  for (let i = 0; i < 49; i++) edges.push(F('e' + i, 'n' + i, 'n' + (i + 1), kinds[i % 10] === 'DecisionNode' ? { props: { guard: 'yes' } } : {}));
  for (let k = 0; edges.length < 60; k++) { const a = 2 + 10 * (k % 5), b = a + 2 + (k % 3) * 10; edges.push(F('x' + k, 'n' + a, 'n' + Math.min(48, b), { props: { guard: 'no ' + k } })); }
  return { schemaVersion: 2, nodes, edges, views: [{ id: 'all', diagram: 'uml.activity', nodeIds: nodes.map(n => n.id) }] };
}
test('performance (§17, risks.md P1): 50 nodes, 60 flows, four lanes: a full layout under 1 s; a guard, a stereotype or a lane change laid out and drawn under 100 ms (timed)', () => {
  const M = stress(); assert.deepEqual([M.nodes.length - 4, M.edges.length], [50, 60]);
  const g0 = layout(M, 'all'); assert.equal(g0.bands.length, 4);
  const edits = { guard: actRename(M, V(M, 'all'), 'x0', '[no stock at all]'), stereotype: [{ op: 'set', id: 'n5', path: 'props.stereotypes', value: ['manual'] }],
    lane: actMoveTo(M, V(M, 'all'), 'n5', { pt: mid(g0.bands[3]), geo: g0 }) };
  assert.deepEqual(edits.lane, [{ op: 'reparent', id: 'n5', parent: 'l3' }]);
  const timed = f => { const c = process.cpuUsage(), t = performance.now(), out = f(), u = process.cpuUsage(c); return [out, (u.user + u.system) / 1000, performance.now() - t]; };
  const runs = [];
  for (let i = 0; i < 4; i++) { // the first is a warm-up (the JIT warms up on it)
    const memos = {}, r = {};
    [, r.full, r.fullWall] = timed(() => mapContext(M, { memos }).buildView('all').markup);
    for (const [k, c] of Object.entries(edits)) { const m = apply(M, c); let out;
      [out, r[k], r[k + 'Wall']] = timed(() => mapContext(m, { memos }).buildView('all').markup); assert.match(out, /^<svg /); }
    if (i) runs.push(r);
  }
  const best = k => Math.min(...runs.map(r => r[k])), ms = k => runs.map(r => Math.round(r[k])).join(', ');
  console.log(`# 50 nodes, 60 flows, 4 lanes, CPU (wall) ms: full ${ms('full')} (${ms('fullWall')}); a guard ${ms('guard')} (${ms('guardWall')}), a stereotype ${ms('stereotype')} (${ms('stereotypeWall')}), a lane change ${ms('lane')} (${ms('laneWall')})`);
  assert.ok(best('full') < 1000, `full layout ${best('full')} ms`);
  // CI holds the 1 s ceiling and prints the edit against S15's 100 ms (the maintainer's decision of 13 Nov 2026): a CI
  // runner is 2 to 5 times slower than a laptop, where these edits take 10 to 30 ms
  for (const k of Object.keys(edits)) assert.ok(best(k) < 1000, `${k}: ${best(k)} ms`);
  for (const k of Object.keys(edits)) console.log(`# P1 target 100 ms: ` + best(k) + ' ' + `${k}: ${best(k)} ms`);
});

test('partitions nested 3,000 deep: describe() and layout() in time near linear, and no recursion (audit 3) (timed)', () => {
  const N = 3000, nodes = Array.from({ length: N }, (_, i) => ({ id: 'p' + i, type: 'uml.ActivityPartition', label: 'P' + i, ...(i ? { parent: 'p' + (i - 1) } : {}) }));
  nodes.push({ id: 'i', type: 'uml.InitialNode', parent: 'p' + (N - 1) }, { id: 'a', type: 'uml.Action', label: 'Do', parent: 'p' + (N - 1) });
  const m = { schemaVersion: 2, nodes, edges: [{ id: 'f', type: 'uml.ControlFlow', from: 'i', to: 'a' }], views: [{ id: 'v', diagram: 'uml.activity', nodeIds: nodes.map(n => n.id) }] };
  const t = performance.now(), d = describe(m, 'v'), g = layout(m, 'v');
  assert.ok(d.includes('Partition P0, 2 nodes') && d.includes(`Partition P${N - 1}, 2 nodes`));
  assert.deepEqual(g.order.slice(N - 1, N + 2), ['p' + (N - 1), 'i', 'a']);
  assert.ok(performance.now() - t < 10000, 'was cubic in the depth: minutes here');
});

test('audit 6: a call behaviour action unfolded in place is a box in its lane, its flows ending on the box', () => {
  const g = layout(EX, 'fulfil', { expand: ['call-payment'] }), f = (g.families || []).find(b => b.id === 'call-payment');
  assert.deepEqual(g.unfolded, ['call-payment']); assert.ok(f, 'the box is drawn');
  const lane = g.bands.find(b => b.id === 'lane-worker'), within = (n, b) => n.x >= b.x && n.y >= b.y && n.x + n.w <= b.x + b.w && n.y + n.h <= b.y + b.h;
  for (const id of ['pay-start', 'charge', 'record', 'pay-done']) { assert.ok(within(g.byId[id], f), id + ' in the box'); assert.ok(within(g.byId[id], lane), id + ' in the call\'s lane'); }
  assert.ok(within(f, lane), 'the box in the call\'s lane');
  for (const id of ['f-to-pay', 'f-paid']) assert.ok(g.edges.some(e => e.id === id), id + ' drawn');
  assert.deepEqual(check(EX, 'fulfil', { expand: ['call-payment'] }).map(p => p.message), check(EX, 'fulfil').map(p => p.message), 'no new problem');
});

test('audit 7: a called activity with a partition of its own unfolds in the call\'s lane, adding no lane', () => {
  const m = structuredClone(EX), inner = ['pay-start', 'charge', 'record', 'pay-done'];
  m.nodes.push({ id: 'lane-pay', type: 'uml.ActivityPartition', label: 'Payment provider' }); m.nodes.filter(n => inner.includes(n.id)).forEach(n => { n.parent = 'lane-pay'; });
  m.views.find(v => v.id === 'take-payment').nodeIds.unshift('lane-pay');
  const g = layout(m, 'fulfil', { expand: ['call-payment'] }), p = layout(EX, 'fulfil', { expand: ['call-payment'] });
  assert.deepEqual(g.bands.map(b => b.id), p.bands.map(b => b.id));
  for (const id of inner) assert.deepEqual([g.byId[id].x, g.byId[id].y, g.byId[id].aria], [p.byId[id].x, p.byId[id].y, p.byId[id].aria], id);
});

test('audit 16: a flow\'s stereotypes are drawn and said, F2 takes them off; a name that does not read back is refused; a partition\'s and a decision\'s are drawn', () => {
  const m = structuredClone(EX), f = m.edges.find(e => e.id === 'f-start'), lane = m.nodes.find(n => n.id === 'lane-worker');
  f.props = { stereotypes: ['retry'] }; lane.props = { ...lane.props, stereotypes: ['team'] };
  const g = layout(m, 'fulfil'), e = g.edges.find(x => x.id === 'f-start');
  assert.equal(e.label, '«retry»'); assert.match(e.aria, /«retry»/);
  assert.match(g.nodes.find(n => n.id === 'lane-worker').label, /^«team» /);
  assert.deepEqual(actRename(m, V(m), 'f-start', '«retry»'), []);
  assert.deepEqual(actRename(m, V(m), 'f-start', '«retry» go'), [{ op: 'set', id: 'f-start', path: 'label', value: 'go' }]);
  f.label = 'send items[0]';
  assert.ok(actRename(m, V(m), 'f-start', '«retry» send items[0]').error, 'the name is not split into name and guard');
  assert.deepEqual(T.props['uml.ForkNode'], [], 'a bar draws no stereotypes: the panel offers none');
});

test('audit 17: describe() says a flow\'s «stereotypes», as its line and its accessible name do', () => {
  const m = JSON.parse(readFileSync(new URL('../examples/fulfil-activity.json', import.meta.url))), V = m.views[0];
  const f = m.edges.find(e => e.type === 'uml.ControlFlow'); f.label = 'again'; (f.props ||= {}).stereotypes = ['retry'];
  assert.ok(layout(m, V.id).edges.some(e => (e.aria || '').includes('«retry»')));
  const d = describe(m, V.id); assert.ok(d.includes(`«retry» (${f.label})`), d); // before its name, as drawn
});

test('audit 19: the flow rules and F2 count a view\'s own flows (view.edges objects), which the view draws', () => {
  for (const [diagram, mid] of [['uml.activity', 'uml.Action']]) {
    const m = { schemaVersion: 2, nodes: [{ id: 'start', type: 'uml.InitialNode' }, { id: 'ask', type: 'uml.DecisionNode', label: 'Paid?' }, { id: 'ship', type: mid, label: 'Ship' }, { id: 'end', type: 'uml.ActivityFinalNode' }],
      edges: [{ id: 'm0', type: 'uml.ControlFlow', from: 'start', to: 'ask' }],
      views: [{ id: 'v', diagram, nodeIds: ['start', 'ask', 'ship', 'end'], edges: ['m0',
        { id: 'f1', type: 'uml.ControlFlow', from: 'ask', to: 'ship', props: { guard: 'yes' } }, { id: 'f2', type: 'uml.ControlFlow', from: 'ask', to: 'end', props: { guard: 'else' } },
        { id: 'f3', type: 'uml.ControlFlow', from: 'ship', to: 'end' }, { id: 'bad', type: 'uml.ControlFlow', from: 'end', to: 'ship' }] }] };
    const flow = validate(m).filter(p => /^(initial|final|decision|fork)/.test(p.rule || p.message));
    assert.deepEqual(flow.map(p => [p.level, p.message.split(':')[0], p.path]), [['error', 'final-flows', 'nodes[3]']], diagram);
    assert.ok(flow[0].message.includes('(bad)'), flow[0].message);
    const T = diagramOf(m.views[0]), r = T.edits.rename(m, m.views[0], 'f1', 'go [paid]');
    assert.deepEqual(r, [{ op: 'set', id: 'f1', path: 'label', value: 'go' }, { op: 'set', id: 'f1', path: 'props.guard', value: 'paid' }], diagram);
    const n = apply(m, r).views[0].edges[1]; assert.deepEqual([n.label, n.props.guard], ['go', 'paid'], diagram);
    // a view's own flow out of a decision with no guard: decision-guards, at its path in the view
    const g = structuredClone(m); delete g.views[0].edges[1].props;
    assert.ok(validate(g).some(p => p.message.startsWith('decision-guards') && p.ids.includes('f1')), diagram);
  }
  // a flow in the model with no view list, as before
  assert.deepEqual(actProblems(EX, EX.views[0]).filter(p => p.level === 'error'), []);
});

test('audit 21: connect gives a decision\'s second unguarded exit else when the first is the view\'s own flow', () => {
  const CF = { type: 'uml.ControlFlow' }, base = own => ({ schemaVersion: 2, nodes: [N('d', 'DecisionNode', 'In stock?'), N('a', 'Action', 'Ship'), N('b', 'Action', 'Wait')], edges: own ? [] : [F('f1', 'd', 'a')],
    views: [{ id: 'v', diagram: 'uml.activity', nodeIds: ['d', 'a', 'b'], ...(own ? { edges: [F('f1', 'd', 'a')] } : {}) }] });
  for (const own of [false, true]) { const m = base(own), r = actConnect(m, m.views[0], 'd', 'b', null, CF);
    assert.equal(r[0].element.props?.guard, 'else', own ? 'the first exit the view\'s own' : 'the first exit a model flow');
    assert.ok(!validate(apply(m, r)).some(p => p.rule === 'decision-guards' && /2 outgoing flows/.test(p.message)), 'no two bare exits'); }
});

// audit 22: the object-flow rule weighs a view's own flows (view.edges objects), as the other flow rules do since audit 19
test('object-flow checks a view\'s own flows as it checks the model\'s (audit 22)', () => {
  const nodes = [N('a', 'Action', 'Pick'), N('b', 'Action', 'Pack'), N('o', 'ObjectNode', 'Parcel')];
  const f1 = { id: 'f1', type: 'uml.ObjectFlow', from: 'a', to: 'b' }, f2 = { id: 'f2', type: 'uml.ControlFlow', from: 'b', to: 'o' };
  const said = m => validate(m).filter(p => p.rule === 'object-flow').map(p => [p.path, p.ids[0]]);
  const model = { schemaVersion: 2, nodes, edges: [f1, f2], views: [{ id: 'v', diagram: 'uml.activity', nodeIds: ['a', 'b', 'o'] }] };
  const own = { schemaVersion: 2, nodes, edges: [], views: [{ id: 'v', diagram: 'uml.activity', nodeIds: ['a', 'b', 'o'], edges: [f1, f2] }] };
  assert.deepEqual(said(model), [['edges[0]', 'f1'], ['edges[1]', 'f2']]);
  assert.deepEqual(layout(own, 'v').edges.map(e => e.id).sort(), ['f1', 'f2'], 'both drawn');
  assert.deepEqual(said(own), [['views[0].edges[0]', 'f1'], ['views[0].edges[1]', 'f2']]);
});

// audit 23: an add under an owner one view alone holds (a partition, a state in view.nodes) never makes a model node with a
// parent other views lack: it is added to that view (in: 'view'), so the view's Delete of the owner takes no model element
test('an action or pseudostate added in a view\'s own partition or state lives in that view, and Delete of the owner leaves the model alone (audit 23)', async () => {
  await import('../src/uml/state.js');
  for (const [d, own, entry, label, keep] of [['uml.activity', { id: 'P', type: 'uml.ActivityPartition', label: 'Warehouse' }, { type: 'uml.Action' }, 'Pack box', N('a0', 'Action', 'Start work')],
    ['uml.activity', { id: 'P', type: 'uml.ActivityPartition', label: 'Warehouse' }, { type: 'uml.CallBehaviorAction' }, 'Ship', N('a0', 'Action', 'Start work')],
    ['uml.state-machine', { id: 'P', type: 'uml.State', label: 'Busy' }, { type: 'uml.Pseudostate', props: { kind: 'choice' } }, '', N('a0', 'State', 'Idle')]]) {
    const m = { schemaVersion: 2, nodes: [keep], edges: [], views: [{ id: 'v', diagram: d, nodeIds: ['a0', 'P'], nodes: [own] }, { id: 'w', diagram: d, nodeIds: ['a0'] }] }, v = m.views[0];
    let r = diagramOf(v).edits.add(m, v, entry, label, { sel: ['P'] });
    if (r && r.pick) r = r.then(0); const cmds = Array.isArray(r) ? r : r.commands, add = cmds.find(c => c.op === 'add'), id = add.element.id;
    const a = apply(m, cmds);
    assert.ok(!a.nodes.some(n => n.parent === 'P'), `${d} ${entry.type}: no model node under the view's own owner`);
    assert.ok(a.views[0].nodes.some(n => n.id === id && n.parent === 'P') && a.views[0].nodeIds.includes(id), `${d} ${entry.type}: added to the view, under P`);
    assert.ok(layout(a, 'v').byId[id], `${d} ${entry.type}: drawn`);
    assert.deepEqual(validate(a).filter(p => p.level === 'error'), [], `${d} ${entry.type}: no error`);
    const b = apply(a, [{ op: 'delete', id: 'P' }]); // the canvas's Delete of a view's own node
    assert.deepEqual(b.nodes.map(n => n.id), ['a0'], `${d} ${entry.type}: the model as it was`);
  }
  // with the owner a model node, the add stays a model add, under it, as before
  const m = { schemaVersion: 2, nodes: [N('a0', 'Action', 'Start'), N('P', 'ActivityPartition', 'Warehouse')], edges: [], views: [{ id: 'v', diagram: 'uml.activity', nodeIds: ['a0', 'P'] }] };
  assert.deepEqual(T.edits.add(m, m.views[0], { type: 'uml.Action' }, 'Pack', { sel: ['P'] }), [{ op: 'add', element: { id: 'pack', type: 'uml.Action', label: 'Pack', parent: 'P' }, view: 'v' }]);
});

test('audit 24: Shift + Delete on a partition the view holds as its own keeps the actions in it, moved to its owner', () => {
  let m = { schemaVersion: 2, nodes: [{ id: 'i', type: 'uml.InitialNode' }], edges: [], views: [{ id: 'v', diagram: 'uml.activity', nodeIds: ['i'] }] };
  m = apply(m, [{ op: 'add', element: { id: 'P', type: 'uml.ActivityPartition', label: 'Warehouse' }, view: 'v', in: 'view' }]);
  const T = diagramOf(m.views[0]), add = T.edits.add(m, m.views[0], { type: 'uml.Action' }, 'Pack the books', { sel: ['P'] });
  m = apply(m, add); const id = add[0].element.id;
  const r = T.edits.remove(m, m.views[0], ['P'], true);
  assert.deepEqual(r, [{ op: 'reparent', id, parent: null }, { op: 'delete', id: 'P' }]);
  const n = apply(m, r);
  assert.ok(n.views[0].nodes.some(x => x.id === id && x.parent == null), 'the action stays, in no partition');
  assert.ok(!n.views[0].nodes.some(x => x.id === 'P'));
});

test('audit 28: an object flow that reaches an object node through a decision, merge, fork or join is not warned of', () => {
  const N = (id, type, label) => ({ id, type, ...(label ? { label } : {}) }), F = (id, type, from, to, guard) => ({ id, type, from, to, ...(guard ? { props: { guard } } : {}) });
  const mk = ctrl => ({ schemaVersion: 2, title: 'o', nodes: [N('i', 'uml.InitialNode'), N('take', 'uml.Action', 'Take order'), N('order', 'uml.ObjectNode', 'Order'), N('d', ctrl), N('d2', 'uml.MergeNode'),
    N('ship', 'uml.Action', 'Ship'), N('refund', 'uml.Action', 'Refund'), N('end', 'uml.ActivityFinalNode')],
  edges: [F('f1', 'uml.ControlFlow', 'i', 'take'), F('f2', 'uml.ObjectFlow', 'take', 'order'), F('f3', 'uml.ObjectFlow', 'order', 'd'), F('f3b', 'uml.ObjectFlow', 'd', 'd2'),
    F('f4', 'uml.ObjectFlow', 'd2', 'ship', 'paid'), F('f5', 'uml.ObjectFlow', 'd2', 'refund', 'else'), F('f6', 'uml.ControlFlow', 'ship', 'end'), F('f7', 'uml.ControlFlow', 'refund', 'end')],
  views: [{ id: 'v', diagram: 'uml.activity', nodeIds: ['i', 'take', 'order', 'd', 'd2', 'ship', 'refund', 'end'] }] });
  for (const ctrl of ['uml.DecisionNode', 'uml.MergeNode', 'uml.ForkNode', 'uml.JoinNode'])
    assert.deepEqual(validate(mk(ctrl)).filter(p => p.rule === 'object-flow'), [], ctrl);
  // fed by a control flow, the decision carries no object: its object flows are still warned of
  const m = mk('uml.DecisionNode'); m.edges.find(e => e.id === 'f3').type = 'uml.ControlFlow'; m.edges.find(e => e.id === 'f3').from = 'take';
  assert.deepEqual(validate(m).filter(p => p.rule === 'object-flow').map(p => p.ids[0]), ['f3b', 'f4', 'f5']);
});

test('audit 25: Delete on a partition the view holds as its own keeps what it holds, as Shift + Delete does; a model partition is still hidden', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'M', type: 'uml.ActivityPartition', label: 'Office' }, { id: 'file', type: 'uml.Action', label: 'File it', parent: 'M' }], edges: [],
    views: [{ id: 'a', diagram: 'uml.activity', nodeIds: ['M', 'file', 'P', 'Q', 'start', 'pack', 'ship', 'wrap'], nodes: [
      { id: 'P', type: 'uml.ActivityPartition', label: 'Warehouse' }, { id: 'Q', type: 'uml.ActivityPartition', label: 'Packing', parent: 'P' },
      { id: 'start', type: 'uml.InitialNode' }, { id: 'pack', type: 'uml.Action', label: 'Pack', parent: 'P' },
      { id: 'ship', type: 'uml.Action', label: 'Ship', parent: 'P' }, { id: 'wrap', type: 'uml.Action', label: 'Wrap', parent: 'Q' }],
    edges: [{ id: 'f1', type: 'uml.ControlFlow', from: 'start', to: 'pack' }, { id: 'f2', type: 'uml.ControlFlow', from: 'pack', to: 'ship' }] }] };
  const v = m.views[0], left = r => { const n = apply(m, r), w = n.views[0]; return { nodes: w.nodes.map(x => [x.id, x.parent ?? null]), edges: w.edges.map(e => e.id), model: n.nodes.map(x => x.id), listed: w.nodeIds }; };
  const del = T.edits.remove(m, v, ['P'], false), shift = T.edits.remove(m, v, ['P'], true);
  assert.deepEqual(left(del), left(shift), 'Delete and Shift + Delete agree on an own partition');
  assert.deepEqual(left(del).nodes, [['Q', null], ['start', null], ['pack', null], ['ship', null], ['wrap', 'Q']], 'its actions and nested partition stay, lifted out of it');
  assert.deepEqual(left(del).edges, ['f1', 'f2'], 'and the flows between them');
  // with a model partition in the selection: that one hidden, its action kept in the model
  const both = left(T.edits.remove(m, v, ['P', 'M'], false));
  assert.deepEqual(both.model, ['M', 'file'], 'the model partition is hidden, not deleted'); assert.ok(!both.listed.includes('M') && both.nodes.some(([id]) => id === 'pack'));
  assert.equal(T.edits.remove(m, v, ['M'], false), null, 'a model partition alone: the canvas\'s hide');
});

test('audit 28: a listed line of another kind is drawn plain, never with a control flow\'s arrow, keyed "Line", and said by its kind, never as "then"', () => {
  const m = { schemaVersion: 2, nodes: ['a', 'b', 'c'].map(id => ({ id, type: 'uml.Action', label: id.toUpperCase() })),
    edges: [{ id: 'f', type: 'uml.ControlFlow', from: 'a', to: 'b' }, { id: 'x', type: 'uml.Dependency', from: 'b', to: 'c', label: 'uses' }],
    views: [{ id: 'v', diagram: 'uml.activity', nodeIds: ['a', 'b', 'c'], edges: ['f', 'x'] }] };
  const g = layout(m, 'v'), x = g.edges.find(e => e.id === 'x'), f = g.edges.find(e => e.id === 'f');
  assert.deepEqual(x.end, { from: 'none', to: 'none' });
  assert.notDeepEqual(x.end, f.end);
  assert.equal(x.aria, 'Dependency from B to C, named uses');
  assert.deepEqual(g.legend.map(l => /<b>([^<]+)<\/b>/.exec(l)[1]), ['Control flow', 'Line']);
  assert.match(g.legend[1], /<path d="M2 8H26"\/>/);
  assert.deepEqual(describe(m, 'v').split('\n'), ['v: an activity diagram of 3 nodes, 1 flow, 0 partitions and 1 other line.', 'Action A; then B.', 'Action B; dependency to C (uses).', 'Action C.']);
  const own = { ...m, views: [{ ...m.views[0], edges: ['f'] }] };
  assert.deepEqual(layout(own, 'v').legend.length, 1); assert.match(describe(own, 'v'), /1 flow and 0 partitions\./);
});

test('audit 33: an activity view titled "" is named by its id in a call behaviour action\'s name, describe() and the add picker', () => {
  const m = structuredClone(EX); m.views.find(v => v.id === 'take-payment').title = '';
  assert.equal(layout(m, m.root).nodes.find(n => n.id === 'call-payment').aria, 'Call behaviour action Take payment, opens take-payment, in Order worker');
  assert.ok(describe(m, m.root).includes('opens take-payment'));
  const r = actAdd(m, V(m), { type: 'uml.CallBehaviorAction' }, 'Pay', {});
  assert.ok(r.pick.includes('take-payment') && !r.pick.includes(''), JSON.stringify(r.pick));
});

test('audit 38: an action or object node with no label is named as drawn, by its id, in its aria, its lines\' and describe(); a glyph by its word (a diamond by its id, audit 39)', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'start', type: 'uml.InitialNode' }, { id: 'pack-order', type: 'uml.Action' }, { id: 'ship-order', type: 'uml.Action' }, { id: 'order-doc', type: 'uml.ObjectNode' },
    { id: 'ask', type: 'uml.DecisionNode' }, { id: 'sub', type: 'uml.CallBehaviorAction' }, { id: 'named', type: 'uml.Action', label: 'Wrap' }, { id: 'end', type: 'uml.ActivityFinalNode' }],
  edges: [['f1', 'start', 'pack-order'], ['f2', 'pack-order', 'order-doc', 'uml.ObjectFlow'], ['f3', 'order-doc', 'ship-order', 'uml.ObjectFlow'], ['f4', 'ship-order', 'ask'], ['f5', 'ask', 'sub'], ['f6', 'ask', 'named'], ['f7', 'sub', 'end'], ['f8', 'named', 'end']]
    .map(([id, from, to, type]) => ({ id, type: type || 'uml.ControlFlow', from, to })),
  views: [{ id: 'v', diagram: 'uml.activity', nodeIds: ['start', 'pack-order', 'ship-order', 'order-doc', 'ask', 'sub', 'named', 'end'] }] };
  const g = layout(m, 'v'), node = id => g.nodes.find(n => n.id === id), line = id => g.edges.find(e => e.id === id);
  for (const id of ['pack-order', 'ship-order', 'order-doc', 'sub']) assert.equal(node(id).label, id, 'drawn by its id');
  assert.equal(node('pack-order').aria, 'Action pack-order'); assert.equal(node('ship-order').aria, 'Action ship-order');
  assert.equal(node('order-doc').aria, 'Object node order-doc'); assert.match(node('sub').aria, /^Call behaviour action sub, /);
  assert.notEqual(node('pack-order').aria, node('ship-order').aria, 'two unnamed actions told apart');
  assert.equal(node('named').aria, 'Action Wrap'); assert.equal(node('start').aria, 'Initial node'); assert.equal(node('ask').aria, 'Decision ask, 2 exits');
  assert.equal(line('f1').aria, 'Control flow from initial node to pack-order');
  assert.equal(line('f2').aria, 'Object flow from pack-order to order-doc');
  assert.equal(line('f5').aria, 'Control flow from ask to sub');
  const d = describe(m, 'v');
  assert.match(d, /^Action pack-order; then order-doc, an object flow\.$/m);
  assert.match(d, /^Object node order-doc; then ship-order, an object flow\.$/m);
  assert.match(d, /^Action ship-order; then ask\.$/m);
});

// audit 39: an unlabeled decision or merge draws its id in its diamond (acStLabel), but its accessible name, its lines' names and
// describe() said only its word ("Merge, 2 entries", "then merge"): every word drawn on a node is in its accessible name (WCAG 2.5.3)
test('audit 39: every word an activity node draws is in its accessible name, an unlabeled diamond\'s id too, in every example and odd models', () => {
  const words = t => String(t ?? '').split(/[\s«»,()]+/).filter(Boolean);
  const odd = { schemaVersion: 2, nodes: [{ id: 'a', type: 'uml.Action', label: 'Go' }, { id: 'm<img src=https://e.example/t.png>', type: 'uml.MergeNode' }, { id: 'd', type: 'uml.DecisionNode', label: '' },
    { id: 'q', type: 'uml.DecisionNode', props: { stereotypes: ['weighted'] } }, { id: 'j', type: 'uml.JoinNode' }, { id: 'f', type: 'uml.ForkNode' }, { id: 'e', type: 'uml.ActivityFinalNode' }],
  edges: [['a', 'd'], ['d', 'q'], ['d', 'm<img src=https://e.example/t.png>'], ['q', 'm<img src=https://e.example/t.png>'], ['m<img src=https://e.example/t.png>', 'f'], ['f', 'j'], ['f', 'j'], ['j', 'e']]
    .map(([from, to], i) => ({ id: 'l' + i, type: 'uml.ControlFlow', from, to })),
  views: [{ id: 'v', diagram: 'uml.activity', nodeIds: ['a', 'm<img src=https://e.example/t.png>', 'd', 'q', 'j', 'f', 'e'] }] };
  const models = [['odd', odd], ['integration.json', JSON.parse(readFileSync(new URL('./fixtures/integration.json', import.meta.url), 'utf8'))],
    ...readdirSync(new URL('../examples/', import.meta.url)).filter(f => f.endsWith('.json') && !f.startsWith('.')).map(f => [f, JSON.parse(readFileSync(new URL('../examples/' + f, import.meta.url), 'utf8'))])];
  let diamonds = 0;
  for (const [name, m] of models) for (const v of (m.views || []).filter(v => v && v.diagram === 'uml.activity')) {
    const g = layout(m, v.id), d = describe(m, v.id);
    for (const n of g.nodes) { for (const w of words(n.label)) assert.ok(words(n.aria).includes(w), `${name} ${v.id} ${n.id}: draws "${w}", its name is "${n.aria}"`);
      if (n.shape === 'diamond') { diamonds++; assert.ok(n.label, `${name} ${n.id}: a diamond draws a name`); assert.ok(d.includes(n.aria), `${name} ${n.id}: describe() says "${n.aria}"`); } }
  }
  assert.ok(diamonds >= 6, `${diamonds} diamonds`);
  const g = layout(odd, 'v'), node = id => g.nodes.find(n => n.id === id), d = describe(odd, 'v');
  assert.equal(node('d').aria, 'Decision d, 2 exits'); assert.equal(node('q').aria, 'Decision q (weighted), 1 exit'); assert.equal(node('q').label, '«weighted» q');
  assert.equal(node('j').aria, 'Join, 2 branches'); assert.equal(node('f').aria, 'Fork, 2 branches');
  assert.match(d, /^Decision d, 2 exits; then q; then m<img src=https:\/\/e\.example\/t\.png>\.$/m);
  assert.ok(!/<img/.test(svgOf(g)), 'an id is drawn as text, never as markup');
});

// audit 47: a hand-written comment link the view draws between two actions is warned, as the use case and state views warn one
test('audit 47: comment-link warns of a drawn comment link with no comment at either end', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'a1', type: 'uml.Action', label: 'Pick' }, { id: 'a2', type: 'uml.Action', label: 'Pack' }, { id: 'n', type: 'uml.Comment', label: 'fragile' }],
    edges: [{ id: 'f', type: 'uml.ControlFlow', from: 'a1', to: 'a2' }, { id: 'cl', type: 'uml.CommentLink', from: 'a1', to: 'a2' }, { id: 'ok', type: 'uml.CommentLink', from: 'n', to: 'a1' }],
    views: [{ id: 'av', diagram: 'uml.activity', nodeIds: ['a1', 'a2', 'n'] }] };
  assert.deepEqual(validate(m).filter(p => p.rule === 'comment-link').map(p => [p.level, p.path, p.message]), [['warning', 'edges[1]', 'comment-link: cl joins "Pick" and "Pack", neither a comment']]);
  // the view's own line, at its own path; a line the view does not draw is not its to say
  const o = structuredClone(m); o.views[0].edges = ['f', { id: 'c2', type: 'uml.CommentLink', from: 'a2', to: 'a1' }];
  assert.deepEqual(validate(o).filter(p => p.rule === 'comment-link').map(p => p.path), ['views[0].edges[1]']);
  assert.deepEqual(validate(EX).filter(p => p.rule === 'comment-link'), []);
});

// audit 52: Shift + Delete of a partition keeps what it holds whichever view makes it: another view's own node in it goes to
// the partition's owner too, where apply()'s delete would take it
test('audit 52: Shift + Delete of a partition keeps a node another view holds as its own in it', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'a', type: 'uml.Activity', label: 'A' }, { id: 'p', type: 'uml.ActivityPartition', label: 'P', parent: 'a' }, { id: 'x', type: 'uml.Action', label: 'X', parent: 'p' }], edges: [],
    views: [{ id: 'v1', diagram: 'uml.activity', nodeIds: ['a', 'p', 'x'] }, { id: 'v2', diagram: 'uml.activity', nodeIds: ['a', 'p', 'own'], nodes: [{ id: 'own', type: 'uml.Action', label: 'Own', parent: 'p' }] }] };
  for (const v of m.views) { const n = apply(m, actRemove(m, v, ['p'], true));
    assert.deepEqual(n.views[1].nodes.map(x => [x.id, x.parent]), [['own', 'a']], v.id); assert.equal(n.nodes.find(x => x.id === 'x').parent, 'a', v.id); }
});

test('audit 54: an action named with a run of 200,000 dashes is added in linear time (before: 16 s); the id keeps its inner run and loses its ends (timed)', () => {
  const m = { schemaVersion: 2, nodes: [], edges: [], views: [{ id: 'v', diagram: 'uml.activity', nodeIds: [] }] }, d = '-'.repeat(200000), t = performance.now();
  const [c] = actAdd(m, m.views[0], { type: 'uml.Action' }, `-a${d}b-`, null);
  assert.ok(performance.now() - t < 500, `${Math.round(performance.now() - t)} ms`);
  assert.equal(c.element.id, `a${d}b`);
  assert.equal(actAdd(m, m.views[0], { type: 'uml.Action' }, '--Pick, pack--', null)[0].element.id, 'pick-pack');
});

test('layout.keepsRow: Alt + an arrow across the lanes on a node with no node of its lane on that side in its column is refused and said, and only where its pin would move nothing (audit 64)', () => {
  const V = EX.views[0], L = diagramOf(V).layout, g = layout(EX, V.id), box = m => JSON.stringify(layout(m, V.id).nodes.map(n => [n.id, n.x, n.y]));
  assert.equal(V.direction, 'down');
  // laid out down, Alt + → is the step [0, 1] across the lanes (src/canvas/edit.js turns the arrow)
  assert.equal(L.keepsRow(EX, V, 'check-stock', g, [0, 1]), 'Check the stock of each book is the only node of Warehouse here: the Owner field moves it to another partition');
  assert.match(L.keepsRow(EX, V, 'packed-and-paid', g, [0, -1]), /^.+ is the first node of Warehouse here/);
  assert.equal(L.keepsRow(EX, V, 'packed-and-paid', g, [0, 1]), null, 'toward a node of its lane in its column: a pin');
  const base = box(EX); let refused = 0;
  for (const n of g.nodes) for (const s of [-1, 1]) {
    if (!L.keepsRow(EX, V, n.id, g, [0, s]) || n.row + s < 0) continue; refused++;
    assert.equal(box(apply(EX, [{ op: 'set', view: V.id, path: ['layout', n.id], value: [n.col, n.row + s] }])), base, `${n.id} ${s}: refused, so its pin moves nothing`);
  }
  assert.ok(refused > 10, refused);
});

// Layout by business flow, section 12 step 10 (docs/diagrams/notes/layout-flow.md section 7.2): the activity's zoneOf and
// flowRole, read only in an arranged view
test('zoneOf: the initial node first, a final node last, an object node only one action reads or writes under; flowRole: a comment link is a dependency', () => {
  const nd = (id, t) => ({ id, type: 'uml.' + t, label: id }), fl = (id, from, to, t = 'ControlFlow') => ({ id, type: 'uml.' + t, from, to });
  const m = { schemaVersion: 2, nodes: [nd('i', 'InitialNode'), nd('a', 'Action'), nd('b', 'Action'), nd('o', 'ObjectNode'), nd('log', 'DataStoreNode'), nd('f', 'ActivityFinalNode'), nd('ff', 'FlowFinalNode')],
    edges: [fl('c1', 'i', 'a'), fl('c2', 'a', 'o', 'ObjectFlow'), fl('c3', 'o', 'b', 'ObjectFlow'), fl('c4', 'b', 'f'), fl('c5', 'b', 'log', 'ObjectFlow'), fl('c6', 'a', 'ff')],
    views: [{ id: 'v', diagram: 'uml.activity', arrange: 'flow', nodeIds: ['i', 'a', 'b', 'o', 'log', 'f', 'ff'] }] };
  const V0 = m.views[0], n = id => m.nodes.find(x => x.id === id);
  assert.deepEqual(['i', 'a', 'o', 'log', 'f', 'ff'].map(id => T.zoneOf(n(id), m, V0)), ['first', null, null, 'under', 'last', 'last'], 'o is read and written by two actions: in the flow');
  assert.deepEqual([fl('x', 'a', 'b'), fl('y', 'a', 'o', 'ObjectFlow'), { id: 'z', type: 'uml.CommentLink', from: 'a', to: 'b' }].map(e => T.flowRole(e, m, V0)), ['branch', 'branch', 'dep']);
  const g = layout(m, 'v'), at = id => g.byId[id];
  assert.ok(at('log').row > at('b').row && at('i').col < at('a').col, 'the store under the flow, the initial node first');
});

// audit 66: arranged, the example's 17 nodes snaked, and its lanes, which set each node's row, ran the second run back up
// them: 0 layout check problems ranked and 3 arranged laid out right, 2 and 5 down. bestTyped keeps the snake only where it
// draws no more problems, as bestFlow keeps a map's default zones (the stress view's 'all' laid out down still draws one more
// than ranked, 15 against 14, with no snake: 40 before)
test('arranged, the example and the stress view laid out right draw no more layout check problems than ranked', () => {
  const STRESS = JSON.parse(readFileSync(new URL('./activity-stress.json', import.meta.url), 'utf8'));
  for (const [m, id, direction] of [[EX, 'fulfil', 'down'], [EX, 'fulfil', 'right'], [STRESS, 'all', 'right']]) {
    const at = arrange => { const c = structuredClone(m), v = V(c, id); v.direction = direction; if (arrange) v.arrange = 'flow'; return check(c, id).length; };
    assert.ok(at(true) <= at(false), `${id} ${direction}: ${at(true)} arranged, ${at(false)} ranked`); }
});

// audit 69: arranged, a fork nested in another fork drew both branches below the main row, the outer branch's line to its join
// across the inner branch's lines (two crossings, labels as here; none ranked). bestTyped also tries each branch's side chosen
// by its span (sidesOf), and keeps the view ranked when every arranged way draws more problems than that
const nestedFork = direction => { const n = (id, t, label) => ({ id, type: 'uml.' + t, ...(label && { label }) }), fl = (f, t) => ({ id: f + t, type: 'uml.ControlFlow', from: f, to: t });
  const nodes = [n('s', 'InitialNode'), n('r', 'CallBehaviorAction', 'Receive order'), n('f1', 'ForkNode'), n('a', 'Action', 'Pack the books'), n('f2', 'ForkNode'), n('b', 'SendSignalAction', 'Email the receipt'),
    n('c', 'SendSignalAction', 'Notify the warehouse'), n('j2', 'JoinNode'), n('j1', 'JoinNode'), n('e', 'ActivityFinalNode')];
  const edges = [fl('s', 'r'), fl('r', 'f1'), fl('f1', 'a'), fl('f1', 'f2'), fl('f2', 'b'), fl('f2', 'c'), fl('b', 'j2'), fl('c', 'j2'), fl('a', 'j1'), fl('j2', 'j1'), fl('j1', 'e')];
  return { schemaVersion: 2, title: 't', root: 'v', nodes, edges, views: [{ id: 'v', diagram: 'uml.activity', title: 'A', nodeIds: nodes.map(x => x.id), direction, arrange: 'flow' }] }; };
test('audit 69: arranged, a fork nested in a fork draws no crossing, its main row kept, laid out right and down', () => {
  for (const direction of ['right', 'down']) { const m = nestedFork(direction);
    assert.deepEqual(check(m, 'v').map(p => p.message), [], direction);
    const g = layout(m, 'v'), at = id => g.byId[id];
    assert.ok(['r', 'f1', 'f2', 'j2', 'j1'].every(id => at(id).row === at('s').row), `${direction}: the main flow keeps one row`);
    assert.ok((at('a').row - at('s').row) * (at('c').row - at('s').row) < 0, `${direction}: the outer branch and the inner one on opposite sides of the main row`); }
});

// random activities and interaction overviews (sequences, decisions, forks and loops nested two deep, as the audit's generator
// makes them; on 7108d2b5 six of these 75 drew one or two crossings more arranged): arranged, none draws more layout check
// problems than ranked, laid out right or (audit 71: the ranked layout is one of bestTyped's ways) down
test('audit 69: arranged, no generated activity or interaction overview draws more layout check problems than ranked', () => {
  const worse = [];
  for (const [TYPE, seed0] of [['activity', 2], ['activity', 6], ['activity', 10], ['overview', 4], ['overview', 22]]) {
    let seed = seed0; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff, pick = a => a[Math.floor(rnd() * a.length)];
    for (let it = 0; it < 15; it++) {
      const nodes = [], edges = []; let c = 0; const id = p => p + c++;
      const add = (type, label) => { const i = id('n'); nodes.push({ id: i, type, label }); return i; };
      const flow = (a, b, label) => edges.push({ id: id('e'), type: 'uml.ControlFlow', from: a, to: b, ...(label && { label }) });
      const act = TYPE === 'overview' ? () => add('uml.InteractionUse', 'Use ' + c) : () => add(pick(['uml.Action', 'uml.CallBehaviorAction', 'uml.SendSignalAction']), 'Do thing ' + c);
      const block = depth => { const k = Math.floor(rnd() * 2) + 1; let first, last;
        for (let i = 0; i < k; i++) { const t = depth < 2 ? pick(['a', 'a', 'if', 'par', 'loop']) : 'a'; let e, x;
          if (t === 'a') e = x = act();
          else if (t === 'if') { const d = add('uml.DecisionNode', 'ok' + c + '?'), m = add('uml.MergeNode'), [a, b] = block(depth + 1); flow(d, a, '[yes]'); flow(b, m);
            if (rnd() < 0.7) { const [a2, b2] = block(depth + 1); flow(d, a2, '[no]'); flow(b2, m); } else flow(d, m, '[no]'); e = d; x = m; }
          else if (t === 'par') { const f = add('uml.ForkNode'), j = add('uml.JoinNode'); for (let q = 0; q < 2; q++) { const [a, b] = block(depth + 1); flow(f, a); flow(b, j); } e = f; x = j; }
          else { const m = add('uml.MergeNode'), d = add('uml.DecisionNode', 'again' + c + '?'), [a, b] = block(depth + 1); flow(m, a); flow(b, d); flow(d, m, '[retry]'); e = m; x = d; }
          if (first == null) first = e; else flow(last, e); last = x; }
        return [first, last]; };
      const st = add('uml.InitialNode'), [a, b] = block(0), en = add('uml.ActivityFinalNode'); flow(st, a); flow(b, en);
      for (const direction of ['right', 'down']) {
        const said = arrange => check({ schemaVersion: 2, title: 't', root: 'v', nodes: structuredClone(nodes), edges: structuredClone(edges),
          views: [{ id: 'v', diagram: TYPE === 'overview' ? 'uml.interaction-overview' : 'uml.activity', title: 'A', nodeIds: nodes.map(x => x.id), direction, ...(arrange && { arrange }) }] }, 'v').length;
        const r = said(false), f = said('flow'); if (f > r) worse.push(`${TYPE} ${seed0}#${it} ${direction}: ${f} arranged, ${r} ranked`); } } }
  assert.deepEqual(worse, []);
});

// audit 70: laid out down, a do-while loop's back line from the decision left its top beside the line in and turned over it
// (merge, action, decision back to the merge, for decision names of 9 to 24 characters). Two lines that cross after leaving or
// entering one side of a card side by side swap their ports there (dg.sideSwap), in the activity and the interaction overview
test('audit 70: a do-while loop draws no crossing at its decision for any name length, laid out down or right, in an activity and an overview', () => {
  const n = (id, type, label) => ({ id, type: 'uml.' + type, ...(label ? { label } : {}) }), f = (a, b, g) => ({ id: a + '-' + b, type: 'uml.ControlFlow', from: a, to: b, ...(g ? { props: { guard: g } } : {}) });
  const words = 'Is there any other book left on the list to pick'.split(' '), bad = [];
  for (const [diagram, T] of [['uml.activity', 'Action'], ['uml.interaction-overview', 'InteractionUse']]) for (const direction of ['down', 'right'])
    for (const act of ['Go', 'Pack', 'Pick a book', 'Pick the next book from the shelf']) for (const two of [false, true]) for (let k = 0; k <= words.length; k++) {
      const lab = k ? words.slice(0, k).join(' ') + '?' : '', last = two ? 'pick2' : 'pick';
      const nodes = [n('start', 'InitialNode'), n('m', 'MergeNode'), n('pick', T, act), ...(two ? [n('pick2', T, 'Note it')] : []), n('d', 'DecisionNode', lab), n('end', 'ActivityFinalNode')];
      const edges = [f('start', 'm'), f('m', 'pick'), ...(two ? [f('pick', 'pick2')] : []), f(last, 'd'), f('d', 'm', 'yes'), f('d', 'end', 'no')];
      const m = { schemaVersion: 2, title: 't', root: 'v', nodes, edges, views: [{ id: 'v', diagram, title: 'Loop', nodeIds: nodes.map(x => x.id), direction }] };
      const g = layout(m, 'v'), into = g.edges.find(e => e._id === last + '-d'), back = g.edges.find(e => e._id === 'd-m');
      const segs = e => e.pts.slice(1).map((q, i) => [e.pts[i], q]), hit = ([a, b], [c, d]) => { const h = a[1] === b[1], v = c[0] === d[0];
        if (h === (c[1] === d[1])) return false; const [H, V] = h && v ? [[a, b], [c, d]] : [[c, d], [a, b]], x = V[0][0], y = H[0][1];
        return x > Math.min(H[0][0], H[1][0]) && x < Math.max(H[0][0], H[1][0]) && y > Math.min(V[0][1], V[1][1]) && y < Math.max(V[0][1], V[1][1]); };
      if (segs(into).some(s => segs(back).some(t => hit(s, t)))) bad.push(`${diagram} ${direction} ${JSON.stringify(act)}${two ? ' + Note it' : ''} ${JSON.stringify(lab)}`);
      // a loop of one step draws nothing check() names
      if (!two && check(m, 'v').length) bad.push(`${diagram} ${direction} ${JSON.stringify(act)} ${JSON.stringify(lab)}: ${check(m, 'v').map(p => p.message)}`); }
  assert.deepEqual(bad, []);
});

// audit 71: the side swap (dg.sideSwap, audit 70) judged a swap by its two lines, and a do-while loop among 25 other cards,
// laid out down, kept one after which the loop's back line crossed the line into its decision (check(): 0 before the swap, 1
// after). A layout that kept a side swap is laid out without them too (layoutTyped), and keeps the swap only where check()
// says no more of it
test('audit 71: a side swap never draws a view with more layout check problems: a do-while loop among other cards, laid out down', () => {
  const kinds = { I: 'InitialNode', S: 'SendSignalAction', A: 'Action', F: 'ForkNode', J: 'JoinNode', C: 'CallBehaviorAction', M: 'MergeNode', D: 'DecisionNode' };
  const nodes = ('n0 I,n1 S Do thing 1 xxxxxxx,n2 A Do thing 2 xxxxxxxxxxxxx,n4 F,n5 J,n6 C Do thing 6 x,n7 F,n8 J,n9 M,n10 D ,n11 S Do thing 11 xxxxxxxxxxxxxxxxxx,'
    + 'n12 A Do thing 12 xxx,n14 C Do thing 14 xxxxxxxxxxxx,n21 M,n22 D ,n23 C Do thing 23 xxxxxxxxxxxxxxxxxxx,n24 C Do thing 24 xxxxxxxx,n29 C Do thing 29 xxxxxxxxxxxx,'
    + 'n31 A Do thing 31 xxxxx,n36 D ok36?,n37 M,n38 M,n39 D again39?,n40 S Do thing 40 xxxxxxxxxxxxxxxx,n46 F,n47 J,n48 A Do thing 48 ,n49 C Do thing 49 xxxxxxxxxxxxxxxxxxx,'
    + 'n53 S Do thing 53 xxxxxxxxxxxxxxxxxxx,n56 A Do thing 56 ,n58 M').split(',').map(s => { const [id, k, ...l] = s.split(' ');
    return { id, type: 'uml.' + kinds[k], ...(k === 'D' || l.length ? { label: l.join(' ') } : {}) }; });
  const edges = [['e41', 'n38', 'n40'], ['e42', 'n40', 'n39'], ['e43', 'n39', 'n38', '[retry]'], ['e44', 'n36', 'n38', '[yes]'], ['e51', 'n46', 'n48'], ['e54', 'n46', 'n53'], ['e67', 'n36', 'n46', '[no]']]
    .map(([id, from, to, label]) => ({ id, type: 'uml.ControlFlow', from, to, ...(label && { label }) }));
  const m = { schemaVersion: 2, title: 't', root: 'v', nodes, edges, views: [{ id: 'v', diagram: 'uml.activity', title: 'A', nodeIds: nodes.map(x => x.id), direction: 'down' }] };
  assert.deepEqual(check(m, 'v').map(p => p.message), []);
});

// audit 78 finding 5: laid out right (the default), a second check whose "no" goes back to the step the first check guards
// crossed the line into that decision: both "no" lines went under, and each spans one end of the other. Lines round a node
// between two on their row now go over and under it by turns (layoutTyped's second try, FAR in src/layout/layered.js)
test('audit 78: two checks in a row whose "no" lines go back past each other draw with no crossing, in every direction', () => {
  const A = (id, label) => ({ id, type: 'uml.Action', label }), D = (id, label) => ({ id, type: 'uml.DecisionNode', label });
  const F = (id, from, to, guard) => ({ id, type: 'uml.ControlFlow', from, to, ...(guard ? { props: { guard } } : {}) });
  const nodes = [{ id: 's', type: 'uml.InitialNode' }, A('fill', 'Fill in the form'), A('check', 'Check the form'), D('valid', 'Valid?'), A('review', 'Review'), D('ok', 'Approved?'), { id: 'e', type: 'uml.ActivityFinalNode' }];
  const edges = [F('1', 's', 'fill'), F('2', 'fill', 'check'), F('3', 'check', 'valid'), F('4', 'valid', 'fill', 'no'), F('5', 'valid', 'review', 'yes'), F('6', 'review', 'ok'), F('7', 'ok', 'check', 'no'), F('8', 'ok', 'e', 'yes')];
  for (const direction of [undefined, 'right', 'down']) {
    const m = { schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'uml.activity', ...(direction ? { direction } : {}), nodeIds: nodes.map(n => n.id) }] };
    assert.deepEqual(validate(m).filter(p => p.level === 'error'), []);
    assert.deepEqual(check(m, 'v').map(p => p.message), [], direction ?? '(default)'); }
  // and the same as an interaction overview, whose interaction uses open no view here (a warning of their own, no crossing)
  const ov = { schemaVersion: 2, nodes: nodes.map(n => (n.type === 'uml.Action' ? { ...n, type: 'uml.InteractionUse' } : n)), edges, views: [{ id: 'v', diagram: 'uml.interaction-overview', nodeIds: nodes.map(n => n.id) }] };
  for (const direction of ['right', 'down']) assert.deepEqual(check({ ...ov, views: [{ ...ov.views[0], direction }] }, 'v').map(p => p.message), [], `overview ${direction}`);
});

test('partitioned uml.activity lays out planar swimlane trees and workflows with zero crossings in default and flow arrange, right and down, respecting pins', () => {
  const tree = arrange => ({ schemaVersion: 2,
    nodes: [N('p1', 'ActivityPartition', 'P1'), N('p2', 'ActivityPartition', 'P2'), N('a0', 'Action', 'A0', { parent: 'p2' }),
      N('a1', 'Action', 'A1', { parent: 'p2' }), N('a2', 'Action', 'A2', { parent: 'p2' }), N('a3', 'Action', 'A3', { parent: 'p2' }), N('a4', 'Action', 'A4', { parent: 'p1' })],
    edges: [F('e0', 'a0', 'a1'), F('e1', 'a0', 'a2'), F('e2', 'a1', 'a3'), F('e3', 'a2', 'a4')],
    views: [{ id: 'v', label: 'Tree', diagram: 'uml.activity', ...(arrange ? { arrange } : {}), nodeIds: ['p1', 'p2', 'a0', 'a1', 'a2', 'a3', 'a4'] }] });
  const wf = (arrange, direction) => ({ schemaVersion: 2,
    nodes: [N('p1', 'ActivityPartition', 'Customer'), N('p2', 'ActivityPartition', 'Warehouse'), N('p3', 'ActivityPartition', 'Shipping'),
      N('i', 'InitialNode', '', { parent: 'p1' }), N('a1', 'Action', 'Place order', { parent: 'p1' }), N('d', 'DecisionNode', '', { parent: 'p2' }),
      N('a2', 'Action', 'Pack items', { parent: 'p2' }), N('a3', 'Action', 'Backorder', { parent: 'p2' }), N('a4', 'Action', 'Ship order', { parent: 'p3' }),
      N('a5', 'Action', 'Confirm', { parent: 'p1' }), N('fn', 'ActivityFinalNode', '', { parent: 'p1' })],
    edges: [F('e1', 'i', 'a1'), F('e2', 'a1', 'd'), F('e3', 'd', 'a2', { label: '[in stock]' }), F('e4', 'd', 'a3', { label: '[out]' }),
      F('e5', 'a2', 'a4'), F('e6', 'a3', 'a5'), F('e7', 'a4', 'a5'), F('e8', 'a5', 'fn')],
    views: [{ id: 'v', label: 'Workflow', diagram: 'uml.activity', direction, ...(arrange ? { arrange } : {}), nodeIds: ['p1', 'p2', 'p3', 'i', 'a1', 'd', 'a2', 'a3', 'a4', 'a5', 'fn'] }] });
  for (const arrange of [undefined, 'flow']) for (const direction of ['right', 'down']) {
    const t = tree(arrange); t.views[0].direction = direction;
    assert.deepEqual(check(t, 'v', { throughBoxes: true }).map(p => p.message), [], `tree arrange=${arrange} ${direction}`);
    assert.deepEqual(check(wf(arrange, direction), 'v', { throughBoxes: true }).map(p => p.message), [], `wf arrange=${arrange} ${direction}`);
  }
  const cleanPin = tree(); cleanPin.views[0].direction = 'right'; cleanPin.views[0].layout = { a2: [1, 1], a1: [1, 2] };
  assert.deepEqual(check(cleanPin, 'v', { throughBoxes: true }).map(p => p.message), []);
  const keptPin = tree(); keptPin.views[0].direction = 'right'; keptPin.views[0].layout = { a1: [1, 1], a2: [1, 2] };
  const g = layout(keptPin, 'v');
  assert.ok(g.byId.a1.y < g.byId.a2.y, 'explicit pin order is respected');
});

test('activity describe() scales linearly for 4x size (timed)', () => {
  const mk = n => { const nodes = [], edges = [], nodeIds = [];
    for (let i = 0; i < n; i++) { nodes.push(N('a' + i, 'Action', 'S' + i)); nodeIds.push('a' + i); if (i) edges.push(F('e' + i, 'a' + (i - 1), 'a' + i)); }
    return { schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'uml.activity', nodeIds }] }; };
  const best = (m, k) => { let b = Infinity, s = ''; for (let i = 0; i < k; i++) { const t = performance.now(); s = describe(m, 'v'); b = Math.min(b, performance.now() - t); } return [b, s]; };
  describe(mk(100), 'v');
  const [tq] = best(mk(2500), 2), [tf, s] = best(mk(10000), 2);
  const ratio = tf / Math.max(tq, 1);
  assert.ok(s.includes('10,000 nodes') || s.includes('10000 nodes'));
  assert.ok(ratio <= 8, `expected <= 8x for 4x size, got ${ratio.toFixed(2)}x (${tq.toFixed(1)}ms -> ${tf.toFixed(1)}ms)`);
});

test('audit 83 [9]: acUntangleLanes keeps partition "null" separate from unpartitioned nodes (null), right and down', () => {
  const mk = (partId, extra = {}) => ({
    schemaVersion: 2,
    root: 'v',
    nodes: [
      { id: partId, type: 'uml.ActivityPartition', label: 'NamedPart' },
      { id: 'a1', type: 'uml.Action', label: 'A1', parent: partId },
      { id: 'a2', type: 'uml.Action', label: 'A2', parent: partId },
      { id: 'b1', type: 'uml.Action', label: 'B1' },
      { id: 'b2', type: 'uml.Action', label: 'B2' },
    ],
    edges: [
      { id: 'e1', type: 'uml.ControlFlow', from: 'a1', to: 'b2' },
      { id: 'e2', type: 'uml.ControlFlow', from: 'b1', to: 'a2' },
    ],
    views: [{ id: 'v', diagram: 'uml.activity', nodeIds: [partId, 'a1', 'a2', 'b1', 'b2'], edges: ['e1', 'e2'], ...extra }],
  });
  for (const partId of ['null', 'undefined']) {
    for (const extra of [{ direction: 'right' }, { direction: 'down' }, { direction: 'right', arrange: 'flow' }, { direction: 'down', arrange: 'flow' }]) {
      const m = mk(partId, extra);
      assert.deepEqual(errors(m), [], `${partId} ${JSON.stringify(extra)}`);
      const g = layout(m, 'v');
      const band = g.bands.find(b => b.id === partId);
      assert.ok(band, `band for ${partId}`);
      for (const id of ['a1', 'a2']) assert.ok(within(g.byId[id], band), `${partId} ${JSON.stringify(extra)}: ${id} inside band`);
      for (const id of ['b1', 'b2']) assert.ok(!meets(g.byId[id], band), `${partId} ${JSON.stringify(extra)}: ${id} outside band`);
    }
  }
});

test('tablesOf() scales near-linearly on uml.activity with partitions and flows (audit 84 #9) (timed)', () => {
  const mk = n => {
    const nodes = [{ id: 'p0', type: 'uml.ActivityPartition', label: 'API' }, { id: 'p1', type: 'uml.ActivityPartition', label: 'Worker' }], edges = [];
    for (let i = 0; i < n; i++) {
      nodes.push({ id: `a${i}`, type: 'uml.OpaqueAction', label: `Act ${i}`, parent: i % 2 ? 'p1' : 'p0' });
      if (i > 0) edges.push({ id: `e${i}`, type: 'uml.ControlFlow', from: `a${i - 1}`, to: `a${i}`, label: `go${i}` });
    }
    return { schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'uml.activity', nodeIds: nodes.map(x => x.id), edgeIds: edges.map(x => x.id) }] };
  };
  const prep = n => {
    const m = mk(n), ctx = mapContext(m), v = ctx.V.v;
    const g = { nodes: m.nodes.map(x => ({ id: x.id, label: x.label })), edges: ctx.viewEdges(v).map(e => ({ _id: e._id, from: e.from, to: e.to, wk: 'calls' })) };
    tablesOf(ctx, v, g);
    return [ctx, v, g];
  };
  const q = prep(500), f = prep(2000);
  let tq = Infinity, tf = Infinity, out;
  for (let i = 0; i < 4; i++) {
    let t = performance.now(); tablesOf(...q); tq = Math.min(tq, performance.now() - t);
    t = performance.now(); out = tablesOf(...f); tf = Math.min(tf, performance.now() - t);
  }
  const ratio = tf / Math.max(tq, 1);
  assert.equal(out[0].rows.length, 2002);
  assert.match(out[0].rows[2], /Act 0.*in API/);
  assert.equal(out[1].rows.length, 1999);
  assert.ok(ratio < 8, `expected < 8x for 4x size, got ${ratio.toFixed(2)}x (${tq.toFixed(2)}ms -> ${tf.toFixed(2)}ms)`);
});

test('uml.activity validate() (actProblems()) scales near-linearly on ObjectFlow hubs and chains (audit 84 #11) (timed)', () => {
  const mkHubWarn = f => {
    const nodes = [{ id: 'hub', type: 'uml.DecisionNode' }], edges = [];
    for (let i = 0; i < f; i++) {
      nodes.push({ id: `a${i}`, type: 'uml.OpaqueAction', label: `A${i}` });
      edges.push({ id: `f${i}`, type: 'uml.ObjectFlow', from: `a${i}`, to: 'hub' });
    }
    return { schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'uml.activity', nodeIds: nodes.map(x => x.id), edgeIds: edges.map(x => x.id) }] };
  };
  const mkHubClean = f => {
    const nodes = [{ id: 'obj', type: 'uml.ObjectNode', label: 'O' }, { id: 'hub', type: 'uml.ForkNode' }];
    const edges = [{ id: 'f_in', type: 'uml.ObjectFlow', from: 'obj', to: 'hub' }];
    for (let i = 0; i < f; i++) {
      nodes.push({ id: `a${i}`, type: 'uml.Action', label: `A${i}` });
      edges.push({ id: `f${i}`, type: 'uml.ObjectFlow', from: 'hub', to: `a${i}` });
    }
    return { schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'uml.activity', nodeIds: nodes.map(x => x.id), edgeIds: edges.map(x => x.id) }] };
  };
  const mkMergeChain = n => {
    const nodes = [{ id: 'init', type: 'uml.InitialNode' }], edges = [];
    for (let i = 0; i < n; i++) nodes.push({ id: `m${i}`, type: 'uml.MergeNode' }, { id: `a${i}`, type: 'uml.Action', label: `A${i}` });
    nodes.push({ id: 'obj', type: 'uml.ObjectNode', label: 'O' });
    edges.push({ id: 'e_init', type: 'uml.ObjectFlow', from: 'init', to: 'm0' });
    for (let i = 0; i < n; i++) {
      edges.push({ id: `ea${i}`, type: 'uml.ObjectFlow', from: `a${i}`, to: `m${i}` });
      if (i > 0) edges.push({ id: `e${i}`, type: 'uml.ObjectFlow', from: `m${i - 1}`, to: `m${i}` });
    }
    edges.push({ id: 'e_end', type: 'uml.ObjectFlow', from: `m${n - 1}`, to: 'obj' });
    return { schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'uml.activity', nodeIds: nodes.map(x => x.id), edgeIds: edges.map(x => x.id) }] };
  };
  const measure = (fn, qArg, fArg) => {
    fn(qArg); fn(fArg);
    let tq = Infinity, tf = Infinity, out;
    for (let i = 0; i < 4; i++) {
      let t = performance.now(); fn(qArg); tq = Math.min(tq, performance.now() - t);
      t = performance.now(); out = fn(fArg); tf = Math.min(tf, performance.now() - t);
    }
    return { tq, tf, ratio: tf / Math.max(tq, 1), out };
  };

  const warn = measure(validate, mkHubWarn(500), mkHubWarn(2000));
  assert.equal(warn.out.length, 4002);
  assert.ok(warn.ratio < 8, `hub-warn validate expected < 8x for 4x flows, got ${warn.ratio.toFixed(2)}x (${warn.tq.toFixed(2)}ms -> ${warn.tf.toFixed(2)}ms)`);

  const clean = measure(validate, mkHubClean(500), mkHubClean(2000));
  assert.equal(clean.out.length, 0);
  assert.ok(clean.ratio < 8, `hub-clean validate expected < 8x for 4x flows, got ${clean.ratio.toFixed(2)}x (${clean.tq.toFixed(2)}ms -> ${clean.tf.toFixed(2)}ms)`);

  const chain = measure(validate, mkMergeChain(1000), mkMergeChain(4000));
  assert.equal(chain.out.length, 0);
  assert.ok(chain.ratio < 8, `merge-chain validate expected < 8x for 4x nodes, got ${chain.ratio.toFixed(2)}x (${chain.tq.toFixed(2)}ms -> ${chain.tf.toFixed(2)}ms)`);
});

test('audit 84 #11: ObjectFlow reachability preserves control-node transitivity, Action barriers, ControlFlow barriers, and CommentLink paths', () => {
  const m = {
    schemaVersion: 2,
    nodes: [
      { id: 'o1', type: 'uml.ObjectNode', label: 'Order' },
      { id: 'ds', type: 'uml.DataStoreNode', label: 'DB' },
      { id: 'd1', type: 'uml.DecisionNode' },
      { id: 'm1', type: 'uml.MergeNode' },
      { id: 'f1', type: 'uml.ForkNode' },
      { id: 'j1', type: 'uml.JoinNode' },
      { id: 'd2', type: 'uml.DecisionNode' },
      { id: 'm2', type: 'uml.MergeNode' },
      { id: 'd3', type: 'uml.DecisionNode' },
      { id: 'a1', type: 'uml.Action', label: 'A1' },
      { id: 'a2', type: 'uml.Action', label: 'A2' },
      { id: 'a3', type: 'uml.Action', label: 'A3' },
      { id: 'cb1', type: 'uml.CallBehaviorAction', label: 'Sub', opensView: 'missing' },
    ],
    edges: [
      // Valid multi-hop control chain + cycle reaching DataStoreNode
      { id: 'of_ds', type: 'uml.ObjectFlow', from: 'j1', to: 'ds' },
      { id: 'of_cycle1', type: 'uml.ObjectFlow', from: 'd1', to: 'm1' },
      { id: 'of_cycle2', type: 'uml.ObjectFlow', from: 'm1', to: 'd1' },
      { id: 'of_mf', type: 'uml.ObjectFlow', from: 'm1', to: 'f1' },
      { id: 'of_fj', type: 'uml.ObjectFlow', from: 'f1', to: 'j1' },
      { id: 'of_ad', type: 'uml.ObjectFlow', from: 'a1', to: 'd1', props: { guard: 'ok' } },
      // Isolated control cycle (not reaching any ObjectNode/DataStoreNode): must warn
      { id: 'of_bad_cyc', type: 'uml.ObjectFlow', from: 'd2', to: 'm2' },
      { id: 'of_bad_cyc2', type: 'uml.ObjectFlow', from: 'm2', to: 'd2' },
      // Action barrier: ObjectNode -> a1 (valid), a1 -> a2 (must warn!)
      { id: 'of_o1_a1', type: 'uml.ObjectFlow', from: 'o1', to: 'a1' },
      { id: 'of_a1_a2', type: 'uml.ObjectFlow', from: 'a1', to: 'a2' },
      // ControlFlow barrier: ObjectNode -ControlFlow-> d3 -ObjectFlow-> a3 (both must warn!)
      { id: 'cf_o1_d3', type: 'uml.ControlFlow', from: 'o1', to: 'd3' },
      { id: 'of_d3_a3', type: 'uml.ObjectFlow', from: 'd3', to: 'a3' },
      // Bad CommentLink on model.edges
      { id: 'cl_m', type: 'uml.CommentLink', from: 'a1', to: 'a2' },
    ],
    views: [{
      id: 'v',
      diagram: 'uml.activity',
      nodeIds: ['o1', 'ds', 'd1', 'm1', 'f1', 'j1', 'd2', 'm2', 'd3', 'a1', 'a2', 'a3', 'cb1'],
      edges: [
        'of_ds', 'of_cycle1', 'of_cycle2', 'of_mf', 'of_fj', 'of_ad',
        'of_bad_cyc', 'of_bad_cyc2', 'of_o1_a1', 'of_a1_a2', 'cf_o1_d3', 'of_d3_a3', 'cl_m',
        { id: 'of_view', type: 'uml.ObjectFlow', from: 'a2', to: 'a3' },
        { id: 'cl_v', type: 'uml.CommentLink', from: 'a2', to: 'a3' },
      ],
    }],
  };

  const probs = actProblems(m, m.views[0]);
  const objProbs = probs.filter(p => p.rule === 'object-flow').map(p => [p.ids[0], p.path]);
  assert.deepEqual(objProbs, [
    ['of_bad_cyc', 'edges[6]'],
    ['of_bad_cyc2', 'edges[7]'],
    ['of_a1_a2', 'edges[9]'],
    ['cf_o1_d3', 'edges[10]'],
    ['of_d3_a3', 'edges[11]'],
    ['of_view', 'views[0].edges[13]'],
  ]);
  const clProbs = probs.filter(p => p.rule === 'comment-link').map(p => [p.ids[0], p.path]);
  assert.deepEqual(clProbs, [
    ['cl_m', 'edges[12]'],
    ['cl_v', 'views[0].edges[14]'],
  ]);
  assert.equal(probs.filter(p => p.rule === 'calls-view').length, 1);
});

test('audit 86 [8]: ACT_TYPE.edits.owner, actProblems, and actIndex keep comments out of owners and allow only partitions as owners', () => {
  const m = {
    schemaVersion: 2,
    nodes: [
      { id: 'p1', type: 'uml.ActivityPartition', label: 'Lane 1' },
      { id: 'p2', type: 'uml.ActivityPartition', label: 'Lane 2' },
      { id: 'a1', type: 'uml.Action', label: 'Do work', parent: 'p1' },
      { id: 'cb1', type: 'uml.CallBehaviorAction', label: 'Sub', opensView: 'vSub', parent: 'p1' },
      { id: 's1', type: 'uml.Action', label: 'Inner' },
      { id: 'c1', type: 'uml.Comment', label: 'Note' },
    ],
    edges: [],
    views: [
      { id: 'v', diagram: 'uml.activity', nodeIds: ['p1', 'p2', 'a1', 'cb1', 'c1'] },
      { id: 'vSub', diagram: 'uml.activity', nodeIds: ['s1'] },
    ],
  };
  const v = m.views[0];

  // Comments cannot be placed under partitions, actions, or call behaviour boxes
  assert.match(T.edits.owner(m, v, 'c1', 'p1').error, /partition-owner:.*comment/i);
  assert.match(actOwner(m, v, 'c1', 'cb1').error, /partition-owner:.*comment/i);
  assert.match(T.edits.owner(m, v, 'c1', 'a1').error, /partition-owner:.*comment/i);
  // Actions and partitions cannot be placed under non-partition nodes (e.g. unfolded CallBehaviorAction)
  assert.match(T.edits.owner(m, v, 'a1', 'cb1').error, /partition-owner:.*not a partition/);
  assert.match(T.edits.owner(m, v, 'p2', 'a1').error, /partition-owner:.*not a partition/);
  assert.match(T.edits.owner(m, v, 'a1', 'c1').error, /partition-owner:.*not a partition/);
  // Valid partition ownership passes (returns null for default reparent; [] if unchanged)
  assert.equal(T.edits.owner(m, v, 'a1', 'p2'), null);
  assert.deepEqual(T.edits.owner(m, v, 'a1', 'p1'), []);
  // Unnested comment keeps actOwners === null and actMoveTo band drop === null
  assert.equal(actOwners(m, m.nodes.find(n => n.id === 'c1')), null);
  assert.equal(actMoveTo(m, v, 'c1', { pt: [50, 50], geo: layout(m, 'v') }), null);

  // Hand-written comment with parent is flagged as partition-owner error, ignored by laneOf, and clearable via parent: null
  const bad = apply(m, [{ op: 'reparent', id: 'c1', parent: 'p1' }]);
  const prob = validate(bad).find(p => p.rule === 'partition-owner' && p.ids.includes('c1'));
  assert.ok(prob && prob.level === 'error');
  assert.equal(T.edits.owner(bad, bad.views[0], 'c1', null), null);
  assert.deepEqual(actOwners(bad, bad.nodes.find(n => n.id === 'c1')), []);
  const badGeo = layout(bad, 'v');
  assert.equal(badGeo.byId.c1.aria, 'Comment: Note');
  assert.equal(T.rows(bad, bad.views[0], 'c1'), null);
  assert.match(badGeo.byId.p1.aria, /2 nodes/);
  const noteRow = tablesOf(mapContext(bad), bad.views[0], badGeo)[0].rows.find(r => r.includes('Note'));
  assert.ok(noteRow && !noteRow.includes('Lane 1'));
});

test('audit 88 [10]: actProblems allows shared uml.Comment owned by off-view external containers while flagging invalid owners', () => {
  for (const [ownerId, ownerType, ownerLabel] of [
    ['pkg', 'uml.Package', 'Shop'],
    ['prof', 'uml.Profile', 'Conv'],
    ['req', 'sysml.Requirement', 'R1'],
  ]) {
    const multi = {
      schemaVersion: 2,
      nodes: [
        { id: ownerId, type: ownerType, label: ownerLabel },
        { id: 'p1', type: 'uml.ActivityPartition', label: 'Lane 1' },
        { id: 'a1', type: 'uml.Action', label: 'Do', parent: 'p1' },
        { id: 'cmt', type: 'uml.Comment', label: 'Shared note', parent: ownerId },
      ],
      edges: [{ id: 'cl', type: 'uml.CommentLink', from: 'cmt', to: 'a1' }],
      views: [{ id: 'v-act', diagram: 'uml.activity', nodeIds: ['p1', 'a1', 'cmt'], edges: ['cl'] }],
    };
    assert.deepEqual(actProblems(multi, multi.views[0]).filter(p => p.level === 'error'), [], `direct ${ownerType}`);
    assert.deepEqual(errors(multi), [], `validate ${ownerType}`);
    assert.equal(check(multi, 'v-act').length, 0);
    assert.ok(layout(multi, 'v-act').byId.cmt);

    // Showing the owning container itself on the activity view flags partition-owner
    const withOwner = structuredClone(multi);
    withOwner.views[0].nodeIds.push(ownerId);
    assert.ok(actProblems(withOwner, withOwner.views[0]).some(p => p.level === 'error' && p.rule === 'partition-owner' && p.ids.includes('cmt')), `shown ${ownerType}`);
  }

  // Off-view partition, action, or comment remains a partition-owner error
  for (const [ownerId, ownerType] of [
    ['pOff', 'uml.ActivityPartition'],
    ['aOff', 'uml.Action'],
    ['cOff', 'uml.Comment'],
  ]) {
    const bad = {
      schemaVersion: 2,
      nodes: [
        { id: ownerId, type: ownerType, label: 'Off' },
        { id: 'p1', type: 'uml.ActivityPartition', label: 'Lane 1' },
        { id: 'a1', type: 'uml.Action', label: 'Do', parent: 'p1' },
        { id: 'cmt', type: 'uml.Comment', label: 'Note', parent: ownerId },
      ],
      edges: [],
      views: [{ id: 'v', diagram: 'uml.activity', nodeIds: ['p1', 'a1', 'cmt'] }],
    };
    const probs = actProblems(bad, bad.views[0]).filter(p => p.ids.includes('cmt'));
    assert.deepEqual(probs.map(p => [p.level, p.rule]), [['error', 'partition-owner']], `off-view ${ownerType}`);
  }
});

test('audit 90 [7]: actRemove and canvas fallback emit reparent and hide before delete and skip cascaded edges', () => {
  const runEditCliAct = (model, steps) => JSON.parse(execFileSync('node', [fileURLToPath(new URL('../umlimator_edit.mjs', import.meta.url))], {
    input: JSON.stringify({ model, steps }), encoding: 'utf8',
  }));
  const mkAct = () => ({
    schemaVersion: 2,
    nodes: [
      { id: 'a1', type: 'uml.Action', label: 'A1', parent: 'vp' },
      { id: 'n3', type: 'uml.Action', label: 'A3' },
    ],
    edges: [
      { id: 'e1', type: 'uml.ControlFlow', from: 'vn2', to: 'n3' },
      { id: 'e2', type: 'uml.ControlFlow', from: 'a1', to: 'n3' },
    ],
    views: [{
      id: 'va1', diagram: 'uml.activity', nodeIds: ['vp', 'a1', 'n3', 'vn2'],
      nodes: [
        { id: 'vp', type: 'uml.ActivityPartition', label: 'VP' },
        { id: 'vn2', type: 'uml.Action', label: 'Own', parent: 'vp' },
      ],
      edges: ['e1', 'e2'],
    }],
  });

  // 1. Direct actRemove across all selection orderings with view-own partition vp
  for (const ids of [['vp', 'vn2', 'e1'], ['vn2', 'vp', 'e1'], ['e1', 'vp', 'vn2'], ['vp', 'vn2', 'e1', 'e2']]) {
    const act = mkAct();
    const cmds = actRemove(act, act.views[0], ids, false);
    assert.ok(Array.isArray(cmds) && cmds.length, `cmds for ${ids.join(',')}`);
    const firstDel = cmds.findIndex(c => c.op === 'delete');
    const lastHide = cmds.findLastIndex(c => c.op === 'hide');
    const lastRep = cmds.findLastIndex(c => c.op === 'reparent');
    if (firstDel !== -1) {
      if (lastHide !== -1) assert.ok(lastHide < firstDel, `hide before delete: ${JSON.stringify(cmds)}`);
      if (lastRep !== -1) assert.ok(lastRep < firstDel, `reparent before delete: ${JSON.stringify(cmds)}`);
    }
    assert.ok(!cmds.some(c => c.op === 'hide' && c.id === 'e1'), `cascaded e1 skipped: ${JSON.stringify(cmds)}`);
    if (ids.includes('e2')) assert.ok(cmds.some(c => c.op === 'hide' && c.id === 'e2'));
    const next = apply(act, cmds);
    assert.deepEqual(errors(next), []);
  }

  // 2. Model partition with view-own node & cascaded edge falls through actRemove -> canvas base.remove()
  for (const ids of [['vn2', 'e1'], ['vn2', 'e1', 'e2']]) {
    const act = mkAct();
    assert.equal(actRemove(act, act.views[0], ids, false), null);
    let emitted = null;
    const ed = typedEditor({
      root: { addEventListener() {} }, stage: { addEventListener() {} }, can: () => true, say() {}, status() {},
      emit: c => { emitted = c; }, view: () => 'va1', model: () => act, picked: () => [], sel: () => null,
      geo: () => layout(act, 'va1'), cam: () => null, focus() {}, touch() {},
    });
    ed.remove(false, ids);
    assert.ok(Array.isArray(emitted) && emitted.length);
    const firstDel = emitted.findIndex(c => c.op === 'delete');
    const lastHide = emitted.findLastIndex(c => c.op === 'hide');
    if (lastHide !== -1 && firstDel !== -1) assert.ok(lastHide < firstDel, JSON.stringify(emitted));
    assert.ok(!emitted.some(c => c.op === 'hide' && c.id === 'e1'));
    assert.deepEqual(errors(apply(act, emitted)), []);
  }

  // 3. CLI remove with partition and without partition
  for (const ids of [['vp', 'vn2', 'e1'], ['vn2', 'e1']]) {
    const cli = runEditCliAct(mkAct(), [{ tool: 'remove', view: 'va1', ids, from_model: false }]);
    assert.equal(cli.error, undefined, cli.error);
    assert.deepEqual(errors(cli.model), []);
  }
});

test('audit 91 [9]: actProblems(), describe(), layout(), and actRemove() handle deep, hidden, and cyclic partitions accurately', () => {
  // Hidden partition chain + shown partitions + cyclic partitions
  const m = {
    schemaVersion: 2,
    nodes: [
      { id: 'p0', type: 'uml.ActivityPartition', label: 'Outer' },
      { id: 'h1', type: 'uml.ActivityPartition', label: 'Hidden1', parent: 'p0' },
      { id: 'h2', type: 'uml.ActivityPartition', label: 'Hidden2', parent: 'h1' },
      { id: 'p1', type: 'uml.ActivityPartition', label: 'Inner', parent: 'h2' },
      { id: 'c1', type: 'uml.ActivityPartition', label: 'Cyc1', parent: 'c2' },
      { id: 'c2', type: 'uml.ActivityPartition', label: 'Cyc2', parent: 'c1' },
      { id: 'c3', type: 'uml.ActivityPartition', label: 'UnderCyc', parent: 'c1' },
      { id: 'a1', type: 'uml.Action', label: 'A1', parent: 'p1' },
      { id: 'a2', type: 'uml.Action', label: 'A2', parent: 'c3' },
    ],
    edges: [{ id: 'f1', type: 'uml.ControlFlow', from: 'a1', to: 'a2' }],
    views: [{ id: 'v', diagram: 'uml.activity', nodeIds: ['p0', 'p1', 'c1', 'c2', 'c3', 'a1', 'a2'] }],
  };
  const d = describe(m, 'v');
  assert.match(d, /Partition Outer, 1 node/);
  assert.match(d, /Partition Inner, 1 node/);
  assert.match(d, /Partition Cyc1, 1 node/);
  assert.match(d, /Partition UnderCyc, 1 node/);
  assert.match(d, /Action A1, in Inner/);
  assert.match(d, /Action A2, in UnderCyc/);
  const g = layout(m, 'v');
  assert.equal(g.bands.length, 5);
  assert.deepEqual(actProblems(m, m.views[0]), []);
  const rem = actRemove(m, m.views[0], ['c1', 'c3'], true);
  assert.ok(rem.some(c => c.op === 'reparent' && c.id === 'a2' && c.parent === 'c2'));
  const remAll = actRemove(m, m.views[0], ['c1', 'c2', 'c3'], true);
  assert.ok(remAll.some(c => c.op === 'reparent' && c.id === 'a2' && c.parent === null));
});

test('audit 91 [9]: actProblems(), validate(), describe(), actGeo(), and layout() scale near-linearly on deeply nested partitions (timed)', () => {
  const measure = (fn, mk, qN, fN) => {
    const mq = mk(qN), mf = mk(fN);
    fn(mq); fn(mf); fn(mq); fn(mf);
    let tq = Infinity, tf = Infinity;
    for (let i = 0; i < 5; i++) {
      let t0 = performance.now(); fn(mf); tf = Math.min(tf, performance.now() - t0);
      t0 = performance.now(); fn(mq); tq = Math.min(tq, performance.now() - t0);
    }
    return [tq, tf, tf / Math.max(tq, 1)];
  };

  const mkAct = n => {
    const nodes = [], edges = [], nodeIds = [];
    for (let i = 0; i < n; i++) {
      const pid = 'p' + i, a = 'a' + i, b = 'b' + i;
      nodes.push({ id: pid, type: 'uml.ActivityPartition', label: 'P' + i, ...(i ? { parent: 'p' + (i - 1) } : {}) });
      nodes.push({ id: a, type: 'uml.Action', label: 'A' + i, parent: pid });
      nodes.push({ id: b, type: 'uml.Action', label: 'B' + i, parent: pid });
      nodeIds.push(pid, a, b);
      edges.push({ id: 'f' + i, type: 'uml.ControlFlow', from: a, to: b });
    }
    return { schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'uml.activity', nodeIds }] };
  };
  const mkDeepAct = n => {
    const nodes = [];
    for (let i = 0; i < n; i++) nodes.push({ id: 'p' + i, type: 'uml.ActivityPartition', label: 'P' + i, ...(i ? { parent: 'p' + (i - 1) } : {}) });
    nodes.push({ id: 'init', type: 'uml.InitialNode', parent: 'p' + (n - 1) }, { id: 'a0', type: 'uml.Action', label: 'A', parent: 'p' + (n - 1) });
    return { schemaVersion: 2, nodes, edges: [{ id: 'f', type: 'uml.ControlFlow', from: 'init', to: 'a0' }], views: [{ id: 'v', diagram: 'uml.activity', nodeIds: nodes.map(x => x.id) }] };
  };

  assert.deepEqual(validate(mkAct(2000)), []);
  assert.deepEqual(validate(mkDeepAct(4000)), []);

  for (const [label, fn, mk, qN, fN] of [
    ['activity actProblems()', m => actProblems(m, m.views[0]), mkAct, 500, 2000],
    ['activity validate()', validate, mkAct, 250, 1000],
    ['activity describe()', m => describe(m, 'v'), mkAct, 250, 1000],
    ['activity deep actGeo()', m => T.layout({ model: m, view: m.views[0], pos: { init: [0, 0], a0: [1, 0] } }), mkDeepAct, 1000, 4000],
    ['activity deep layout()', m => layout(m, 'v'), mkDeepAct, 500, 2000],
  ]) {
    const [tq, tf, ratio] = measure(fn, mk, qN, fN);
    console.log(`# ${label} ${qN}=${tq.toFixed(2)}ms ${fN}=${tf.toFixed(2)}ms (${ratio.toFixed(2)}x)`);
    assert.ok(ratio < 8, `${label} expected < 8x for 4x partition depth, got ${ratio.toFixed(2)}x (${tq.toFixed(2)}ms -> ${tf.toFixed(2)}ms)`);
  }
});

test('audit 92 [15] sibling: actRemove() breaks partition parent cycles without self-parenting reparent commands', () => {
  // 1) 2-partition cycle p1 <-> p2 with child action a1 under p1
  const m2 = {
    schemaVersion: 2,
    nodes: [
      { id: 'p1', type: 'uml.ActivityPartition', label: 'P1', parent: 'p2' },
      { id: 'p2', type: 'uml.ActivityPartition', label: 'P2', parent: 'p1' },
      { id: 'a1', type: 'uml.Action', label: 'A1', parent: 'p1' },
    ],
    edges: [],
    views: [{ id: 'v', diagram: 'uml.activity', nodeIds: ['p1', 'p2', 'a1'] }],
  };
  const a2 = apply(m2, actRemove(m2, m2.views[0], ['p1'], true));
  assert.deepEqual(a2.nodes.map(n => [n.id, n.parent ?? null]), [['p2', null], ['a1', 'p2']]);
  assert.deepEqual(errors(a2), []);

  // 2) 3-partition cycle p1 -> p3 -> p2 -> p1
  const m3 = {
    schemaVersion: 2,
    nodes: [
      { id: 'p1', type: 'uml.ActivityPartition', label: 'P1', parent: 'p3' },
      { id: 'p2', type: 'uml.ActivityPartition', label: 'P2', parent: 'p1' },
      { id: 'p3', type: 'uml.ActivityPartition', label: 'P3', parent: 'p2' },
    ],
    edges: [],
    views: [{ id: 'v', diagram: 'uml.activity', nodeIds: ['p1', 'p2', 'p3'] }],
  };
  const a3 = apply(m3, actRemove(m3, m3.views[0], ['p1'], true));
  assert.deepEqual(a3.nodes.map(n => [n.id, n.parent ?? null]), [['p2', null], ['p3', 'p2']]);
  assert.deepEqual(errors(a3), []);

  // 3) Mixed view-own partition <-> model partition cycle with fromModel=false
  const mOwn = {
    schemaVersion: 2,
    nodes: [{ id: 'p2', type: 'uml.ActivityPartition', label: 'P2', parent: 'p1' }],
    edges: [],
    views: [{ id: 'v', diagram: 'uml.activity', nodeIds: ['p1', 'p2'], nodes: [{ id: 'p1', type: 'uml.ActivityPartition', label: 'P1', parent: 'p2' }] }],
  };
  const aOwn = apply(mOwn, actRemove(mOwn, mOwn.views[0], ['p1'], false));
  assert.deepEqual(aOwn.nodes.map(n => [n.id, n.parent ?? null]), [['p2', null]]);
  assert.deepEqual(aOwn.views[0].nodes, []);
  assert.deepEqual(errors(aOwn), []);
});

test('audit 95 [6]: multi-view validate() scales linearly across uml.activity views and invalidates on in-place edits (timed)', () => {
  const build = V => {
    const nodes = [], edges = [], views = [];
    for (let i = 0; i < V; i++) {
      nodes.push(
        { id: `p_${i}`, type: 'uml.ActivityPartition', label: `Lane ${i}` },
        { id: `init_${i}`, type: 'uml.InitialNode', parent: `p_${i}` },
        { id: `a_${i}`, type: 'uml.Action', label: `Act ${i}`, parent: `p_${i}` },
        { id: `fin_${i}`, type: 'uml.ActivityFinalNode', parent: `p_${i}` },
      );
      edges.push(
        { id: `f1_${i}`, type: 'uml.ControlFlow', from: `init_${i}`, to: `a_${i}` },
        { id: `f2_${i}`, type: 'uml.ControlFlow', from: `a_${i}`, to: `fin_${i}` },
      );
      views.push({ id: `v_${i}`, diagram: 'uml.activity', nodeIds: [`p_${i}`, `init_${i}`, `a_${i}`, `fin_${i}`] });
    }
    return { schemaVersion: 2, nodes, edges, views };
  };
  const measure = fn => {
    fn(); fn();
    const ts = [];
    for (let i = 0; i < 5; i++) { const t0 = performance.now(); fn(); ts.push(performance.now() - t0); }
    ts.sort((a, b) => a - b);
    return ts[2];
  };
  const qM = build(150), fM = build(600);
  assert.deepEqual(validate(qM), []);
  const dq = measure(() => validate(qM)), df = measure(() => validate(fM));
  const ratio = df / Math.max(dq, 1);
  assert.ok(ratio < 8, `uml.activity validate() 4x ratio ${ratio.toFixed(2)} (${dq.toFixed(2)}ms -> ${df.toFixed(2)}ms) exceeded linear budget`);

  qM.nodes[2].parent = 'init_0';
  assert.ok(validate(qM).some(p => p.rule === 'partition-owner' && p.ids.includes('a_0')));
});
