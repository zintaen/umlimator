// The communication diagram, uml.communication (work package 3.5, notes/stage-3.md §6): its definition, the stacks of
// messages on a link (S7) and their numbers (S8), the validators, describe(), the reading order, the editing hooks through
// apply(), a session undone and redone, and §10's budgets. The fixtures are tests/communication-minimal.json and
// communication-stress.json; tests/communication.html draws them in Chrome in both themes and three fonts; here they
// are laid out with the monospace estimate (no measurer in Node).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { diagramOf } from '../src/core/registry.js';
import { apply } from '../src/core/apply.js';
import { history } from '../src/core/history.js';
import { typedEditor } from '../src/canvas/edit.js';
import '../src/typed/edit.js';
import '../src/map/typed.js';
import { layout, check } from '../src/map/api.js';
import { mapContext } from '../src/map/context.js';
import { validate } from '../src/map/validate.js';
import { describe } from '../src/map/insight.js';
import { tablesOf } from '../src/page/print.js';
import { commProblems, commConnect, commMoveTo, commAdd, commRemove, cmRank } from '../src/uml/communication.js';

const block = id => JSON.parse(readFileSync(new URL(`./communication-${id}.json`, import.meta.url), 'utf8'));
const MINIMAL = block('minimal'), STRESS = block('stress');
const EX = JSON.parse(readFileSync(new URL('../examples/checkout-communication.json', import.meta.url), 'utf8'));
const VIEW = m => m.views[0], errors = m => validate(m).filter(p => p.level === 'error');
const meets = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const rowsOf = g => g.nodes.filter(n => n.shape === 'message-row');

// DoD 3 in Node: no two nodes overlap (a lifeline, a message row), no connector runs through a node but its two lifelines and
// its own rows, a connector's rows are one stack it runs into, every connector and every message of the view is drawn
// once. Connectors may cross: check() lists those, and they are returned
function clean(m, vid) {
  const g = layout(m, vid), v = m.views.find(x => x.id === vid), E = new Map(m.edges.map(e => [e.id, e])), bad = [];
  const cons = v.edges.map(id => E.get(id)).filter(e => e.type === 'uml.Connector'), msgs = v.edges.map(id => E.get(id)).filter(e => e.type === 'uml.Message');
  g.nodes.forEach((a, i) => g.nodes.slice(i + 1).forEach(b => { if (meets(a, b)) bad.push(`${a.id} and ${b.id} overlap`); }));
  g.edges.forEach(e => {
    const own = new Set(e.stack || []);
    e.pts.slice(1).forEach((q, k) => { const p = e.pts[k], s = { x: Math.min(p[0], q[0]), y: Math.min(p[1], q[1]), w: Math.abs(q[0] - p[0]) || .01, h: Math.abs(q[1] - p[1]) || .01 };
      g.nodes.forEach(n => { if (n.id !== e.from && n.id !== e.to && !own.has(n.id) && meets(s, { x: n.x + 1, y: n.y + 1, w: n.w - 2, h: n.h - 2 })) bad.push(`${e.id} runs through ${n.id}`); }); });
    if (own.size) { const rs = [...own].map(id => g.byId[id]), x = Math.min(...rs.map(r => r.x)), y = Math.min(...rs.map(r => r.y)), st = { x, y, w: Math.max(...rs.map(r => r.x + r.w)) - x, h: Math.max(...rs.map(r => r.y + r.h)) - y };
      if (rs.some(r => r.x !== x || r.w !== st.w) || st.h !== 16 * rs.length) bad.push(`${e.id}'s rows are not one stack`);
      if (!e.pts.slice(1).some((q, k) => { const p = e.pts[k]; return meets({ x: Math.min(p[0], q[0]) - .5, y: Math.min(p[1], q[1]) - .5, w: Math.abs(q[0] - p[0]) + 1, h: Math.abs(q[1] - p[1]) + 1 }, st); })) bad.push(`${e.id} misses its stack`); }
  });
  assert.deepEqual(g.edges.map(e => e.id).sort(), cons.map(c => c.id).sort(), `${vid}: every connector drawn, once`);
  assert.deepEqual(rowsOf(g).map(n => n.id).sort(), msgs.map(x => x.id).sort(), `${vid}: every message a row, once`);
  const problems = check(m, vid).map(p => p.message), crossings = problems.filter(p => / cross$/.test(p));
  return { g, bad, others: problems.filter(p => !crossings.includes(p)), crossings };
}

test('the definition: uml.communication is registered with its palette, its lines (a connector and one per sort), properties and hooks', () => {
  const T = diagramOf({ diagram: 'uml.communication' });
  assert.equal(T.name, 'uml.communication');
  assert.deepEqual(T.elements, [{ type: 'uml.Lifeline', label: 'Lifeline' }]);
  assert.deepEqual(T.lines.map(l => [l.type, l.label, l.props && l.props.sort]), [['uml.Connector', 'Connector', undefined], ['uml.Message', 'Call', 'call'], ['uml.Message', 'Async', 'async'],
    ['uml.Message', 'Reply', 'reply'], ['uml.Message', 'Create', 'create'], ['uml.Message', 'Delete', 'delete']]);
  assert.deepEqual(Object.keys(T.props).sort(), ['uml.Connector', 'uml.Lifeline', 'uml.Message']);
  assert.deepEqual(T.refs, { 'uml.Message': { 'props.replyTo': 'cascade' } });
  for (const k of ['layout', 'validate', 'describe']) assert.equal(typeof T[k], 'function', k);
  assert.deepEqual(Object.keys(T.edits).sort(), ['add', 'connect', 'moveTo', 'owner', 'remove', 'rename']);
  assert.deepEqual(Object.keys(T.rules), ['message-link', 'communication-kinds', 'reply-call', 'reply-once', 'create-once', 'delete-once', 'sort']);
});

test('example 12: it validates, each connector with messages carries them as a stack of rows numbered as §6.3 says, and describe() reads it', () => {
  assert.deepEqual(validate(EX), []);
  const g = layout(EX, 'checkout-communication'), row = id => g.byId[id];
  assert.deepEqual(['cm1', 'cm2', 'cm3', 'cm4', 'cm5', 'cm6', 'cm7', 'cm8', 'cm9'].map(id => row(id).num), ['1', '1.1', '1.1.1', '1.1.2', '1.1.2.1', '1.1.3', '1.1.4', '1.1.5', '1.2']);
  assert.deepEqual(['cm6', 'cm8'].map(id => row(id).label), ['1.1.3: «create» new(order)', '1.1.5: result']);
  assert.deepEqual(g.edges.map(e => [e.id, e.stack || []]), [['shopper-storefront', ['cm1', 'cm9']], ['storefront-api', ['cm2', 'cm7', 'cm8']], ['api-self', ['cm3']], ['api-payments', ['cm4', 'cm5']], ['api-receipt', ['cm6']]]);
  for (const e of g.edges) e.stack.forEach((id, k) => { const r = row(id), first = row(e.stack[0]); // a stack: one under another, as wide as its widest
    assert.deepEqual([r.x, r.y, r.w, r.h], [first.x, first.y + 16 * k, first.w, 16], id); });
  assert.deepEqual(g.edges.map(e => e.end), g.edges.map(() => ({ from: 'none', to: 'none' })), 'connectors have no arrows');
  // each row's arrow points the way the connector leaves the stack toward its receiver: storefront is right of shopper
  assert.ok(g.byId['lifeline-storefront'].x > g.byId['lifeline-shopper'].x);
  assert.deepEqual(['cm1', 'cm9', 'cm2', 'cm7', 'cm8'].map(id => row(id).dir), ['right', 'left', 'right', 'left', 'left']);
  assert.equal(row('cm4').aria, 'Message 4 of 9, 1.1.2: api to payments, charge(total), call');
  assert.equal(row('cm5').aria, 'Message 5 of 9, 1.1.2.1: payments to api, paid, reply to 1.1.2');
  assert.equal(g.byId['lifeline-shopper'].aria, 'Lifeline shopper : Shopper (actor)');
  assert.deepEqual(g.edges.map(e => e.aria), ['Connector between shopper and storefront, 2 messages', 'Connector between storefront and api, 3 messages', 'Connector from api to itself, 1 message',
    'Connector between api and payments, 2 messages', 'Connector between api and receipt, 1 message']);
  assert.equal(g.legend.length, 5, 'the connector, then call, async, reply and create: the sorts drawn');
  assert.equal(describe(EX, 'checkout-communication'), [
    'Checkout: payment accepted: a communication diagram of 5 lifelines, 5 connectors and 9 messages.',
    'Lifeline shopper : Shopper (actor); linked to storefront.', 'Lifeline storefront : Storefront; linked to shopper, api.',
    'Lifeline api : ShopApi; linked to storefront, itself, payments, receipt.', 'Lifeline payments : PaymentProvider; linked to api.', 'Lifeline receipt : Receipt; linked to api.',
    '1: shopper to storefront, checkout(), call.', '1.1: storefront to api, place(order), call.', '1.1.1: api to api, validate(order), call.', '1.1.2: api to payments, charge(total), call.',
    '1.1.2.1: payments to api, paid, reply to 1.1.2.', '1.1.3: api to receipt, new(order), create.', '1.1.4: api to storefront, orderPlaced, async.', '1.1.5: api to storefront, result, reply to 1.1.',
    '1.2: storefront to shopper, confirmation page, reply to 1.'].join('\n'));
});

test('reading order (S13): geo.order is the lifelines left to right, the connectors, then the message rows by number; the nodes are drawn in it', () => {
  const g = layout(EX, 'checkout-communication'), rows = ['cm1', 'cm2', 'cm3', 'cm4', 'cm5', 'cm6', 'cm7', 'cm8', 'cm9'];
  assert.deepEqual(g.order, ['lifeline-shopper', 'lifeline-storefront', 'lifeline-api', 'lifeline-payments', 'receipt', ...g.edges.map(e => e.id), ...rows]);
  assert.deepEqual(g.edges.map(e => e.id).sort(), VIEW(EX).edges.filter(id => !rows.includes(id)).sort());
  assert.deepEqual(g.nodes.map(n => n.id), g.order.filter(id => g.byId[id]));
  // the slots: after each lifeline its index in nodeIds (N adds there), after each row its id (L adds after it)
  assert.deepEqual(g.slots.map(s => [s.after, s.index ?? null, !!s.lifeline]), [...['lifeline-shopper', 'lifeline-storefront', 'lifeline-api', 'lifeline-payments', 'receipt'].map(id => [id, VIEW(EX).nodeIds.indexOf(id) + 1, true]), ...rows.map(id => [id, null, false])]);
  assert.ok(g.slots.every(s => Number.isFinite(s.x) && Number.isFinite(s.y)));
  const s = layout(STRESS, 'all'), heads = s.order.slice(0, 20), nums = s.order.slice(50).map(id => s.byId[id].num.split('.').map(Number));
  assert.ok(heads.every((id, i) => !i || s.byId[id].x >= s.byId[heads[i - 1]].x), 'lifelines left to right');
  assert.ok(nums.every((n, i) => !i || n.join('.') !== nums[i - 1].join('.') && (() => { const p = nums[i - 1]; for (let k = 0; k < Math.max(n.length, p.length); k++) if ((n[k] ?? -1) !== (p[k] ?? -1)) return (n[k] ?? -1) > (p[k] ?? -1); return false; })()), 'messages by number');
  assert.equal(s.order.length, 250);
});

test('the fixtures (notes/stage-3.md §9) hold every case, validate, and lay out with no overlap and no connector through another element', () => {
  const ec = STRESS.views.find(v => v.id === 'edge-cases'), E = new Map(STRESS.edges.map(e => [e.id, e])), ms = ec.edges.map(id => E.get(id)).filter(e => e.type === 'uml.Message');
  const on = (a, b) => ms.filter(m => (m.from === a && m.to === b));
  assert.ok(on('client', 'server').length >= 2 && on('server', 'client').length >= 2, 'two messages each way on one link (G3)');
  assert.ok(ec.edges.some(id => E.get(id).type === 'uml.Connector' && E.get(id).from === E.get(id).to) && ms.some(m => m.from === m.to), 'a self-message on a self connector');
  assert.equal(on('server', 'store').length + on('store', 'server').length, 6, 'six messages on one link');
  assert.ok(ec.nodeIds.some(id => !ec.edges.some(e => E.get(e).type === 'uml.Connector' && (E.get(e).from === id || E.get(e).to === id))), 'a lifeline with no connector');
  assert.deepEqual([...new Set(ms.map(m => m.props.sort))].sort(), ['async', 'call', 'create', 'delete', 'reply'], 'every sort');
  const all = STRESS.views.find(v => v.id === 'all');
  assert.deepEqual([all.nodeIds.length, all.edges.filter(id => E.get(id).type === 'uml.Connector').length, all.edges.filter(id => E.get(id).type === 'uml.Message').length], [20, 30, 200]);
  assert.deepEqual(validate(MINIMAL), []);
  assert.deepEqual(validate(STRESS), []);
  for (const [m, vid, crossings] of [[MINIMAL, 'v', 0], [EX, 'checkout-communication', 0], [STRESS, 'edge-cases', 0], [STRESS, 'all', 13]]) {
    const r = clean(m, vid);
    assert.deepEqual(r.bad, [], vid);
    assert.deepEqual(r.others, [], `${vid}: check() finds nothing but connectors that cross`);
    console.log(`# ${vid}: ${r.g.nodes.length} nodes (${rowsOf(r.g).length} message rows), ${r.g.edges.length} connectors, ${r.crossings.length} crossings`);
    assert.equal(r.crossings.length, crossings, `${vid}: the crossings stated here`);
  }
  // laid out down, and with a lifeline pinned: as clean
  const down = structuredClone(EX); VIEW(down).direction = 'down';
  assert.deepEqual(clean(down, 'checkout-communication').bad, []);
  const pinned = apply(EX, { op: 'set', view: 'checkout-communication', path: ['layout', 'receipt'], value: [0, 3] }), r = clean(pinned, 'checkout-communication'), g0 = layout(EX, 'checkout-communication');
  assert.deepEqual(r.bad, []);
  assert.deepEqual([r.g.byId.receipt.col, r.g.byId.receipt.row], [0, 3], 'the pin is the lifeline\'s place, in the columns and rows a drag or Alt + arrows reads');
  assert.ok(r.g.byId.receipt.y > g0.byId.receipt.y && r.g.byId.receipt.x < g0.byId.receipt.x);
});

// review of 3.5: a stack between its two lifelines, so a connector's halves leave it on opposite sides and its rows' arrows
// point both ways; no half sent back across the picture; a joined connector that never crosses itself outside its stack
const lifelines = n => Array.from({ length: n }, (_, i) => ({ id: 'L' + i, type: 'uml.Lifeline' }));
const con = (id, from, to) => ({ id, type: 'uml.Connector', from, to });
const view1 = (nodes, edges, extra = {}) => ({ schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'uml.communication', nodeIds: nodes.map(n => n.id), edges: edges.map(e => e.id), ...extra }] });
const crossings = P => { const out = []; P.slice(1).forEach((b, i) => P.slice(i + 3).forEach((d, k) => { const a = P[i], c = P[i + k + 2], h = a[1] === b[1];
  if (h === (c[1] === d[1])) return; const [A, B, C, D] = h ? [a, b, c, d] : [c, d, a, b];
  if (C[0] > Math.min(A[0], B[0]) && C[0] < Math.max(A[0], B[0]) && A[1] > Math.min(C[1], D[1]) && A[1] < Math.max(C[1], D[1])) out.push([C[0], A[1]]); })); return out; };
const outsideStack = (g, e) => { const rs = (e.stack || []).map(id => g.byId[id]), x = rs[0] ? rs[0].x : 0, y = rs[0] ? rs[0].y : 0, h = 16 * rs.length, w = rs[0] ? rs[0].w : 0;
  return crossings(e.pts).filter(([cx, cy]) => !(cx >= x && cx <= x + w && cy >= y && cy <= y + h)); };
test('a stack sits between its two lifelines: rows sent each way point opposite ways, and no connector runs back through another one\'s rows', () => {
  const both = view1(lifelines(3), [con('L1-L2', 'L1', 'L2'), con('L0-L1', 'L0', 'L1'), msg('m3', 'L2', 'L0', 'async'), con('L2-L0', 'L2', 'L0'), msg('m6', 'L2', 'L0', 'async'), msg('m8', 'L0', 'L2', 'call')]);
  both.views[0].edges = ['L1-L2', 'L0-L1', 'L2-L0', 'm3', 'm6', 'm8'];
  assert.deepEqual(validate(both), []);
  let g = layout(both, 'v');
  assert.deepEqual(['m3', 'm6', 'm8'].map(id => g.byId[id].dir), ['left', 'left', 'right'], 'toward L0 (left), toward L2 (right)');
  const st = g.byId.m3; assert.ok(g.byId.L0.x + g.byId.L0.w < st.x && st.x + st.w < g.byId.L2.x, 'the stack between L0 and L2');
  const back = view1(lifelines(4), [msg('m1', 'L0', 'L2', 'call'), con('L0-L2', 'L0', 'L2'), con('L1-L3', 'L1', 'L3'), msg('m3', 'L1', 'L2', 'call'), con('L1-L2', 'L1', 'L2'),
    msg('m4', 'L0', 'L2', 'call'), msg('m6', 'L2', 'L0', 'call'), msg('m8', 'L2', 'L3', 'async'), con('L2-L3', 'L2', 'L3'), con('L3-L0', 'L3', 'L0')]);
  back.views[0].edges = ['L0-L2', 'L1-L3', 'L1-L2', 'L2-L3', 'L3-L0', 'm1', 'm3', 'm4', 'm6', 'm8'];
  assert.deepEqual(validate(back), []);
  const warned = [], warn = console.warn; console.warn = (...a) => warned.push(a.join(' '));
  try { const r = clean(back, 'v'); assert.deepEqual([r.bad, r.others], [[], []]); } finally { console.warn = warn; }
  assert.deepEqual(warned, [], 'the router found a way round every row');
  // a three-lifeline cycle, a fourth message the other way round it, and three sent back: no connector loops round on itself
  const cyc = view1(lifelines(3), [con('ab', 'L0', 'L1'), con('bc', 'L1', 'L2'), con('ca', 'L2', 'L0'), msg('m1', 'L0', 'L1', 'async'), msg('m2', 'L1', 'L2', 'async'), msg('m3', 'L2', 'L0', 'async'), msg('m4', 'L0', 'L2', 'async')]);
  for (const m of [cyc, apply(cyc, ['x1', 'x2'].map(id => ({ op: 'add', element: msg(id, 'L2', 'L0', 'async'), view: 'v' })))]) {
    g = layout(m, 'v');
    g.edges.forEach(e => assert.deepEqual(outsideStack(g, e), [], e.id));
  }
});

test('random views (a seeded sweep of 80, laid out right and down, self-messages among them): no overlap, no connector through another element, rows sent each way point opposite ways, and no connector crosses itself outside its stack', () => {
  let seed = 3; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648, pick = a => a[Math.floor(rnd() * a.length)];
  const warned = [], warn = console.warn; console.warn = (...a) => warned.push(a.join(' '));
  let loops = 0, twoWay = 0;
  try {
    for (let t = 0; t < 80; t++) {
      const ids = lifelines(2 + Math.floor(rnd() * 5));
      let m = view1(ids, [], { direction: rnd() < .3 ? 'down' : 'right' });
      for (let k = 0; k < 14; k++) { const a = pick(ids).id, b = rnd() < .15 ? a : pick(ids).id, cs = commConnect(m, VIEW(m), a, b, null, { type: 'uml.Message', props: { sort: pick(['call', 'async']) } }); if (Array.isArray(cs)) m = apply(m, cs); }
      const r = clean(m, 'v'), E = new Map(m.edges.map(e => [e.id, e]));
      assert.deepEqual([r.bad, r.others], [[], []], `view ${t}`);
      r.g.edges.filter(e => e.stack).forEach(e => {
        const ways = new Map(e.stack.map(id => [E.get(id).from, r.g.byId[id].dir]));
        if (ways.size === 2) { twoWay++; assert.notEqual(...ways.values(), `view ${t}, ${e.id}: a row each way`); }
        loops += e.from === e.to; assert.deepEqual(outsideStack(r.g, e), [], `view ${t}, ${e.id}`);
      });
    }
  } finally { console.warn = warn; }
  console.log(`# sweep: ${twoWay} stacks with rows each way, ${loops} self connectors with messages`);
  assert.deepEqual(warned, []);
  assert.ok(twoWay > 50 && loops > 20);
});

test('a view with no lifelines, or with messages and no connector, lays out and draws', () => {
  for (const v of [{ id: 'v', diagram: 'uml.communication', nodeIds: [], edges: [] }, { id: 'v', diagram: 'uml.communication', nodeIds: ['client', 'server'], edges: ['get', 'got'] }]) {
    const m = { ...MINIMAL, views: [v] }, g = layout(m, 'v');
    assert.deepEqual([g.edges.length, rowsOf(g).length], [0, 0]);
    assert.match(mapContext(m).buildView('v').markup, /^<svg /);
  }
});

// ---- validators: each rule has a passing fixture (example 12, the minimal view, the stress fixture: above) and a failing one
const rulesOf = m => commProblems(m, VIEW(m)).map(p => [p.level, p.rule, p.ids]);
const msg = (id, from, to, sort, more = {}) => ({ id, type: 'uml.Message', from, to, ...(sort === undefined ? {} : { props: { sort, ...more } }) });
const with_ = (edges, extra = {}) => ({ ...MINIMAL, edges: [...MINIMAL.edges, ...edges], views: [{ ...VIEW(MINIMAL), edges: [...VIEW(MINIMAL).edges, ...edges.map(e => e.id)], ...extra }] });
test('message-link: a message needs a connector of the view between its lifelines, a self-message a self connector, and both ends in the view', () => {
  assert.deepEqual(rulesOf(with_([msg('x', 'client', 'client', 'call')])), [['error', 'message-link', ['x', 'client', 'client']]]);
  assert.deepEqual(rulesOf(with_([{ id: 'cs', type: 'uml.Connector', from: 'client', to: 'client' }, msg('x', 'client', 'client', 'call')])), []);
  const hidden = { ...MINIMAL, views: [{ ...VIEW(MINIMAL), edges: ['get', 'got'] }] };
  assert.deepEqual(rulesOf(hidden).map(p => p[1]), ['message-link', 'message-link']);
  const out = { ...MINIMAL, views: [{ ...VIEW(MINIMAL), nodeIds: ['client'] }] }, p = commProblems(out, VIEW(out));
  assert.deepEqual(p.map(x => x.rule), ['message-link', 'message-link']);
  assert.match(p[0].message, /^message-link: get \("get\(id\)"\) runs from client to server, and server is not a lifeline of view v$/);
  assert.equal(p[0].path, 'edges[1]');
  assert.deepEqual(validate(out).filter(x => x.rule === 'message-link').length, 2, 'validate() runs the type\'s rules');
});
test('the shared rules (src/uml/interaction.js): reply-call, reply-once, create-once, delete-once and sort each fail on a fixture', () => {
  assert.deepEqual(rulesOf(with_([msg('r', 'server', 'client', 'reply', { replyTo: 'got' })])), [['error', 'reply-call', ['r', 'got']]]);
  assert.deepEqual(rulesOf(with_([msg('r', 'server', 'client', 'reply')])), [['warning', 'reply-call', ['r']]]);
  assert.deepEqual(rulesOf(with_([msg('r', 'server', 'client', 'reply', { replyTo: 'get' })])), [['error', 'reply-once', ['get', 'got', 'r']]], 'a call has one reply here: there are no operands');
  assert.deepEqual(rulesOf(with_([msg('c', 'client', 'server', 'create')])), [['error', 'create-once', ['c', 'server', 'get']]]);
  assert.deepEqual(rulesOf(with_([msg('d', 'client', 'server', 'delete'), msg('e', 'client', 'server', 'call')])), [['error', 'delete-once', ['d', 'server', 'e']]]);
  assert.deepEqual(rulesOf(with_([msg('s', 'client', 'server', 'ping'), msg('n', 'client', 'server')])).map(p => p.slice(0, 2)), [['warning', 'sort'], ['warning', 'sort']]);
  const g = layout(with_([msg('s', 'client', 'server', 'ping')]), 'v');
  assert.equal(g.byId.s.sort, 'call', 'a sort it does not know is drawn as a call');
});

// ---- editing (§5.1, §6.4): the hooks return commands, run here through apply(); none breaks a rule
const run = (m, cs) => { assert.ok(Array.isArray(cs), JSON.stringify(cs)); const n = apply(m, cs); assert.deepEqual(errors(n), []); return n; };
const order = m => VIEW(m).edges;
test('connect: a connector among the connectors; a message at the end or after one, with its connector when none joins its lifelines', () => {
  const V = VIEW(EX), CALL = { type: 'uml.Message', label: 'Call', props: { sort: 'call' } };
  assert.deepEqual(commConnect(EX, V, 'lifeline-shopper', 'lifeline-api', null, { type: 'uml.Connector' }), [{ op: 'add', element: { id: 'lifeline-shopper-lifeline-api', type: 'uml.Connector', from: 'lifeline-shopper', to: 'lifeline-api' }, view: 'checkout-communication', index: 5 }]);
  assert.deepEqual(commConnect(EX, V, 'lifeline-api', 'lifeline-storefront', null, { type: 'uml.Connector' }), { error: 'lifeline-api and lifeline-storefront are linked already' });
  assert.deepEqual(commConnect(EX, V, 'lifeline-api', 'lifeline-api', null, { type: 'uml.Connector' }), { error: 'lifeline-api is linked to itself already' });
  assert.ok(commConnect(EX, V, 'lifeline-api', 'nobody', null, CALL).error);
  let m = run(EX, commConnect(EX, V, 'lifeline-shopper', 'lifeline-storefront', null, CALL));
  assert.deepEqual(order(m).slice(-2), ['cm9', 'm1']);
  assert.equal(layout(m, 'checkout-communication').byId.m1.num, '2');
  m = run(EX, commConnect(EX, V, 'lifeline-api', 'lifeline-payments', { after: 'cm4' }, { ...CALL, props: { sort: 'async' } }));
  assert.deepEqual(order(m).slice(8, 11), ['cm4', 'm1', 'cm5']);
  assert.equal(layout(m, 'checkout-communication').byId.m1.num, '1.1.3', 'numbered in its place: sent from api\'s activation, after cm4');
  m = run(EX, commConnect(EX, V, 'lifeline-payments', 'lifeline-payments', { index: 0 }, CALL)); // a self-message, with its self connector; never among the connectors
  assert.deepEqual([order(m)[5], order(m)[6]], ['lifeline-payments-self', 'm1']);
  m = run(EX, commConnect(EX, V, 'lifeline-storefront', 'receipt', null, { ...CALL, props: { sort: 'reply' } }));
  assert.deepEqual(m.edges.find(e => e.id === 'm1').props, { sort: 'reply' }, 'no call from receipt to storefront to answer: a reply with no replyTo, which warns');
  m = run(EX, commConnect(EX, V, 'lifeline-payments', 'lifeline-api', { after: 'cm5' }, { ...CALL, props: { sort: 'reply' } }));
  assert.deepEqual(m.edges.find(e => e.id === 'm1').props, { sort: 'reply' }, 'cm4 is answered already');
  const n = apply(EX, { op: 'delete', id: 'cm5' });
  m = run(n, commConnect(n, VIEW(n), 'lifeline-payments', 'lifeline-api', { after: 'cm4' }, { ...CALL, props: { sort: 'reply' } }));
  assert.deepEqual(m.edges.at(-1).props, { sort: 'reply', replyTo: 'cm4' }, 'the latest unanswered call from its receiver to its sender');
});

test('moveTo: Alt + Up/Down moves a message one place in time, a drop onto a row takes that row\'s place; a lifeline is left to the pin', () => {
  const V = VIEW(EX), at = (m, id) => order(m).indexOf(id);
  let m = run(EX, commMoveTo(EX, V, 'cm7', { by: [0, -1] }));
  assert.deepEqual(order(m).slice(8, 12), ['cm4', 'cm5', 'cm7', 'cm6']);
  m = run(EX, commMoveTo(EX, V, 'cm7', { by: [0, 1] }));
  assert.ok(at(m, 'cm7') === at(m, 'cm8') + 1);
  m = run(EX, commMoveTo(EX, V, 'cm9', { id: 'cm7' }));
  assert.deepEqual(order(m).slice(-4), ['cm6', 'cm9', 'cm7', 'cm8']);
  m = run(EX, commMoveTo(EX, V, 'cm6', { id: 'cm8' }));
  assert.deepEqual(order(m).slice(-4), ['cm7', 'cm8', 'cm6', 'cm9'], 'down: after the row it was dropped on');
  m = run(EX, commMoveTo(EX, V, 'cm9', { index: 11 })); // a slot: before the entry at that index of view.edges, m7's
  assert.deepEqual(order(m).slice(-5), ['cm5', 'cm6', 'cm9', 'cm7', 'cm8']);
  m = run(EX, commMoveTo(EX, V, 'cm2', { index: 11 }));
  assert.deepEqual(order(m).slice(5), ['cm1', 'cm3', 'cm4', 'cm5', 'cm6', 'cm2', 'cm7', 'cm8', 'cm9']);
  assert.deepEqual(commMoveTo(EX, V, 'cm1', { by: [0, -1] }), [], 'the first message goes no earlier');
  assert.deepEqual(commMoveTo(EX, V, 'cm9', { by: [0, 1] }), []);
  assert.deepEqual(commMoveTo(EX, V, 'cm4', { by: [1, 0] }), [], 'sideways moves no message');
  // never a transaction that breaks a rule (S5): { error } for the hint line, naming it
  assert.match(commMoveTo(EX, V, 'cm5', { by: [0, -1] }).error, /^reply-call: cm5 \("paid"\) answers "cm4", which is not an earlier call/);
  assert.match(commMoveTo(EX, V, 'cm1', { id: 'cm9' }).error, /^reply-call: cm9/, 'a call moved after its reply');
  const fill = run(EX, commConnect(EX, V, 'lifeline-api', 'receipt', { after: 'cm6' }, { type: 'uml.Message', props: { sort: 'call' } }));
  assert.match(commMoveTo(fill, VIEW(fill), 'cm6', { by: [0, 1] }).error, /^create-once: cm6 \("new\(order\)"\) creates receipt, but m1 reaches it first/);
  assert.match(commConnect(EX, V, 'lifeline-api', 'receipt', { after: 'cm5' }, { type: 'uml.Message', props: { sort: 'call' } }).error, /^create-once: /, 'a message before its receiver\'s create');
  assert.equal(commMoveTo(EX, V, 'lifeline-api', { by: [0, 1] }), null);
  assert.equal(commMoveTo(EX, V, 'api-payments', { by: [0, 1] }), null);
  // the slots the canvas passes: a row's (by its id) takes that row's place, a lifeline's moves no message and starts no message
  // anywhere but last
  assert.deepEqual(commMoveTo(EX, V, 'cm9', { after: 'cm7', y: 0 }), commMoveTo(EX, V, 'cm9', { id: 'cm7' }));
  assert.deepEqual(commMoveTo(EX, V, 'cm9', { index: 2, after: 'lifeline-api', lifeline: true, y: 0 }), []);
  assert.equal(commConnect(EX, V, 'lifeline-shopper', 'lifeline-storefront', { index: 1, after: 'lifeline-shopper', lifeline: true }, { type: 'uml.Message', props: { sort: 'call' } })[0].index, VIEW(EX).edges.length);
  const after = layout(run(EX, commMoveTo(EX, V, 'cm7', { by: [0, -1] })), 'checkout-communication');
  assert.deepEqual(['cm4', 'cm5', 'cm7', 'cm6'].map(id => after.byId[id].num), ['1.1.2', '1.1.2.1', '1.1.3', '1.1.4'], 'numbered again in the new order');
});

test('add: the palette\'s lifeline, last or at an index; remove: a connector takes its messages, a hidden call its replies', () => {
  const V = VIEW(EX);
  let m = run(EX, commAdd(EX, V, { type: 'uml.Lifeline' }, 'Audit log', { index: 2 }));
  assert.deepEqual(VIEW(m).nodeIds.slice(0, 3), ['lifeline-shopper', 'lifeline-storefront', 'audit-log']);
  assert.deepEqual(commAdd(m, VIEW(m), { type: 'uml.Lifeline' }, 'Audit log')[0].element, { id: 'audit-log-2', type: 'uml.Lifeline', label: 'Audit log' });
  assert.equal(commAdd(EX, V, { type: 'uml.Message' }, 'x'), null);
  assert.deepEqual(commRemove(EX, V, ['api-payments'], false), { commands: [{ op: 'hide', id: 'api-payments', view: 'checkout-communication' }, { op: 'hide', id: 'cm4', view: 'checkout-communication' }, { op: 'hide', id: 'cm5', view: 'checkout-communication' }],
    say: 'Hid connector "api–payments" and its 2 messages: "charge(total)", "paid"' });
  assert.equal(commRemove(EX, V, ['api-payments'], true).say, 'Deleted connector "api–payments" and its 2 messages: "charge(total)", "paid"');
  assert.equal(commRemove(EX, V, ['lifeline-payments'], false).say, 'Hid lifeline "payments", its 1 connector ("api–payments") and its 2 messages: "charge(total)", "paid"', 'a lifeline\'s messages, taken by apply(), said');
  m = run(EX, commRemove(EX, V, ['api-payments'], false).commands);
  assert.ok(m.edges.some(e => e.id === 'cm4'), 'hidden, still in the model');
  m = run(EX, commRemove(EX, V, ['api-payments'], true).commands);
  assert.ok(!m.edges.some(e => ['api-payments', 'cm4', 'cm5'].includes(e.id)));
  assert.deepEqual(commRemove(EX, V, ['cm2'], false).map(c => c.id), ['cm2', 'cm8'], 'a call hidden takes its reply');
  run(EX, commRemove(EX, V, ['cm2'], false));
  m = run(EX, commRemove(EX, V, ['cm2'], true));
  assert.ok(!m.edges.some(e => e.id === 'cm8'), 'a call deleted takes its reply (refs)');
  m = run(EX, commRemove(EX, V, ['lifeline-payments'], false).commands);
  assert.ok(!VIEW(m).edges.some(id => ['api-payments', 'cm4', 'cm5'].includes(id)), 'a lifeline hidden takes its connectors and messages');
  run(EX, commRemove(EX, V, ['lifeline-payments', 'api-payments', 'cm4'], true).commands);
  // a connector deleted from the model takes the messages another view carries on it, and none another connector carries there
  const two = { schemaVersion: 2, nodes: [{ id: 'a', type: 'uml.Lifeline' }, { id: 'b', type: 'uml.Lifeline' }],
    edges: [{ id: 'c', type: 'uml.Connector', from: 'a', to: 'b' }, { id: 'c2', type: 'uml.Connector', from: 'b', to: 'a' }, msg('m1', 'a', 'b', 'call'), msg('m2', 'a', 'b', 'async'), msg('m3', 'b', 'a', 'async')],
    views: [{ id: 'v1', diagram: 'uml.communication', nodeIds: ['a', 'b'], edges: ['c', 'm1'] }, { id: 'v2', diagram: 'uml.communication', nodeIds: ['a', 'b'], edges: ['c', 'm2'] },
      { id: 'v3', diagram: 'uml.communication', nodeIds: ['a', 'b'], edges: ['c', 'c2', 'm3'] }] };
  assert.deepEqual(validate(two), []);
  assert.deepEqual(commRemove(two, two.views[0], ['c'], true), { commands: [{ op: 'delete', id: 'c' }, { op: 'delete', id: 'm1' }, { op: 'delete', id: 'm2' }], say: 'Deleted connector "a–b" and its 2 messages: "m1", "m2"' }, 'm3 stays on c2 in v3');
  run(two, commRemove(two, two.views[0], ['c'], true).commands);
  assert.deepEqual(commRemove(two, two.views[0], ['c'], false), { commands: [{ op: 'hide', id: 'c', view: 'v1' }, { op: 'hide', id: 'm1', view: 'v1' }], say: 'Hid connector "a–b" and its 1 message: "m1"' });
});

test('save and reopen (DoD 6): a 30-step communication session undoes and redoes to byte-identical models, and reopening its saved JSON midway ends where the session does', () => {
  const T = diagramOf({ diagram: 'uml.communication' }), E = T.edits, CALL = { type: 'uml.Message', props: { sort: 'call' } }, REPLY = { type: 'uml.Message', props: { sort: 'reply' } };
  const steps = [
    m => E.add(m, VIEW(m), { type: 'uml.Lifeline' }, 'Audit'), m => E.connect(m, VIEW(m), 'lifeline-api', 'audit', { after: 'cm5' }, CALL), m => [{ op: 'set', id: 'm1', path: 'label', value: 'record(payment)' }],
    m => E.connect(m, VIEW(m), 'audit', 'lifeline-api', { after: 'm1' }, REPLY), m => E.moveTo(m, VIEW(m), 'm2', { by: [0, 1] }), m => E.moveTo(m, VIEW(m), 'm2', { by: [0, -1] }),
    m => [{ op: 'set', id: 'audit', path: 'props.represents', value: 'AuditLog' }], m => E.connect(m, VIEW(m), 'audit', 'audit', null, CALL), m => [{ op: 'set', id: 'm3', path: 'label', value: 'flush()' }],
    m => E.moveTo(m, VIEW(m), 'm3', { id: 'm2' }), m => E.remove(m, VIEW(m), ['m3'], false), m => E.connect(m, VIEW(m), 'lifeline-shopper', 'lifeline-storefront', null, CALL),
    m => [{ op: 'set', id: 'm4', path: 'label', value: 'track()' }], m => E.connect(m, VIEW(m), 'lifeline-storefront', 'lifeline-shopper', null, REPLY), m => [{ op: 'set', id: 'cm7', path: 'props.sort', value: 'call' }],
    m => E.moveTo(m, VIEW(m), 'cm7', { by: [0, -1] }), m => E.remove(m, VIEW(m), ['m4'], true), m => [{ op: 'set', view: 'checkout-communication', path: ['layout', 'receipt'], value: [6, 2] }],
    m => E.connect(m, VIEW(m), 'lifeline-api', 'receipt', { after: 'cm6' }, { type: 'uml.Message', props: { sort: 'delete' } }), m => E.moveTo(m, VIEW(m), 'm4', { by: [0, 1] }), // m4 again: deleted at step 17, with its reply
    m => E.add(m, VIEW(m), { type: 'uml.Lifeline' }, 'Spare'), m => E.connect(m, VIEW(m), 'spare', 'audit', null, { type: 'uml.Connector' }), m => E.remove(m, VIEW(m), ['spare-audit'], true),
    m => [{ op: 'set', id: 'spare', path: 'props.stereotypes', value: ['actor'] }], m => E.remove(m, VIEW(m), ['spare'], false), m => E.moveTo(m, VIEW(m), 'cm3', { by: [0, 1] }),
    m => E.connect(m, VIEW(m), 'lifeline-api', 'lifeline-payments', { after: 'cm5' }, { type: 'uml.Message', props: { sort: 'async' } }), m => [{ op: 'set', id: 'm5', path: 'label', value: 'audit()' }],
    m => E.remove(m, VIEW(m), ['api-receipt'], false), m => E.moveTo(m, VIEW(m), 'm5', { id: 'cm1' }),
  ];
  assert.equal(steps.length, 30);
  const h = history(EX), seen = [JSON.stringify(h.model)], cmds = [];
  for (const s of steps) { const r = s(h.model), c = Array.isArray(r) ? r : r && r.commands; assert.ok(Array.isArray(c) && c.length, `step ${seen.length}: ${JSON.stringify(c)}`); cmds.push(c);
    h.push(apply(h.model, c)); seen.push(JSON.stringify(h.model)); assert.deepEqual(errors(h.model), [], `step ${seen.length - 1}`); }
  for (let i = 29; i >= 0; i--) assert.equal(JSON.stringify(h.undo()), seen[i], `undo to ${i}`);
  for (let i = 1; i <= 30; i++) assert.equal(JSON.stringify(h.redo()), seen[i], `redo to ${i}`);
  const reopened = cmds.slice(15).reduce((m, c) => apply(m, c), JSON.parse(seen[15]));
  assert.equal(JSON.stringify(reopened), seen[30]);
  const geo = m => JSON.stringify(layout(m, 'checkout-communication'), (k, v) => (k === 'ms' || k === 's' || k === 't' ? undefined : v));
  assert.equal(geo(reopened), geo(JSON.parse(seen[30])));
  assert.deepEqual(clean(reopened, 'checkout-communication').bad, []);
});

test('performance (§10, risks.md P1): the stress view lays out in under 1 s, and a message added, renamed or reordered is laid out again and drawn (SVG markup) in under 100 ms (timed)', () => {
  // best of five after one warm-up run that is not counted, in this process's CPU time: CI runs the timed tests one file at a
  // time in their own step, but on a busy machine the wall clock counts the time other processes hold the CPU. Both are
  // printed. The process's CPU time also counts V8's own threads (compiling, collecting), which a shared runner slows: of
  // three runs the first two were cold and one busy third failed the budget though the layout's work had not changed
  // (Linux, 18 Nov 2026: about 30 ms warm before and after audit 27; the budget is the maintainer's and stays)
  const V = STRESS.views.find(v => v.id === 'all'), edits = {
    add: commConnect(STRESS, V, 'gateway', 'auth', { after: 'a100' }, { type: 'uml.Message', props: { sort: 'call' } }),
    rename: [{ op: 'set', id: 'a5', path: 'label', value: 'renamed(with, a, longer, label)' }],
    reorder: commMoveTo(STRESS, V, 'a40', { by: [0, -1] }) };
  const timed = f => { const c = process.cpuUsage(), t = performance.now(), out = f(), u = process.cpuUsage(c); return [out, (u.user + u.system) / 1000, performance.now() - t]; };
  const runs = [];
  for (let i = 0; i < 6; i++) { // the first run is cold (the JIT warms up on it) and is dropped below
    const memos = {}, r = {};
    [, r.full, r.fullWall] = timed(() => mapContext(STRESS, { memos }).buildGeo('all'));
    for (const [k, c] of Object.entries(edits)) { const m = apply(STRESS, c), was = memos.all.runs; let out;
      [out, r[k], r[k + 'Wall']] = timed(() => mapContext(m, { memos }).buildView('all').markup);
      assert.equal(memos.all.runs, was + 1, `${k} lays the view out again`); assert.match(out, /^<svg /); }
    if (i) runs.push(r);
  }
  const best = k => Math.min(...runs.map(r => r[k])), ms = k => runs.map(r => Math.round(r[k])).join(', ');
  console.log(`# 20 lifelines, 30 connectors, 200 messages, CPU (wall) ms: full layout ${ms('full')} (${ms('fullWall')}); a message added ${ms('add')} (${ms('addWall')}), renamed ${ms('rename')} (${ms('renameWall')}), reordered ${ms('reorder')} (${ms('reorderWall')})`);
  assert.ok(best('full') < 1000, `full layout ${best('full')} ms`);
  for (const k of Object.keys(edits)) assert.ok(best(k) < 100, `a message ${k}: ${best(k)} ms`);
});

test('the ranking walks a chain of 20,000 lifelines without recursion, one column each; a link back is not kept (audit 1)', () => {
  const ids = Array.from({ length: 20000 }, (_, i) => 'l' + i), links = [...ids.slice(1).map((id, i) => [ids[i], id]), [ids[19999], ids[0]]];
  const { rank, fwd } = cmRank(ids, links);
  assert.equal(rank[ids[19999]], 19999); assert.equal(fwd.length, 19999);
});

test('layout() of a chain of 3,000 lifelines: the host finds its loops without recursion (audit 2)', () => {
  const nodes = Array.from({ length: 3000 }, (_, i) => ({ id: 'n' + i, type: 'uml.Lifeline', label: 'N' + i }));
  const edges = nodes.slice(1).map((n, i) => ({ id: 'e' + i, type: 'uml.Connector', from: nodes[i].id, to: n.id }));
  assert.equal(layout({ schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'uml.communication', nodeIds: nodes.map(n => n.id) }] }, 'v').nodes.filter(n => n.shape === 'lifeline').length, 3000);
});

test('a message the view lists twice is read once: one row, its own number, no false reply-call (audit 3)', () => {
  const m = structuredClone(EX), v = m.views[0], id = v.edges.find(x => (m.edges.find(e => e.id === x) || {}).type === 'uml.Message');
  v.edges.push(id);
  const g = layout(m, v.id), label = m.edges.find(e => e.id === id).label;
  assert.equal(g.nodes.filter(n => n.id === id).length, 1);
  assert.deepEqual(validate(m).filter(p => p.rule === 'reply-call'), []);
  assert.deepEqual(describe(m, v.id).split('\n').filter(l => l.includes(label)).map(l => l.split(':')[0]), ['1']);
});

test('a connector routed through another connector\'s message rows is said by check(), its stack named by its lifelines (audit 14)', () => {
  const L = id => ({ id, type: 'uml.Lifeline', label: id }), C = (id, from, to) => ({ id, type: 'uml.Connector', from, to }), M = (id, from, to, label) => ({ id, type: 'uml.Message', from, to, label, props: { sort: 'async' } });
  const edges = [C('c0', 'b', 'c'), C('c1', 'b', 'a'), C('c2', 'a', 'a'), C('c3', 'c', 'd'), C('c4', 'c', 'c'), M('m0', 'a', 'a', 'go'), M('m1', 'd', 'c', 'go'), M('m2', 'b', 'a', 'place(order)'),
    M('m3', 'c', 'c', 'place(order)'), M('m4', 'b', 'a', 'ok'), M('m5', 'b', 'a', 'go'), M('m6', 'a', 'b', 'ok'), M('m7', 'b', 'a', 'go')];
  const m = { schemaVersion: 2, nodes: ['a', 'b', 'c', 'd'].map(L), edges, views: [{ id: 'v', diagram: 'uml.communication', nodeIds: ['a', 'b', 'c', 'd'], edges: edges.map(e => e.id) }] };
  const warned = [], was = console.warn; console.warn = s => warned.push(String(s));
  try { const g = layout(m, 'v'), c0 = g.edges.find(e => e.id === 'c0'), P = c0.pts;
    const hit = rowsOf(g).filter(r => !c0.stack?.includes(r.id) && P.slice(1).some((q, i) => meets({ x: Math.min(P[i][0], q[0]), y: Math.min(P[i][1], q[1]), w: Math.abs(q[0] - P[i][0]) || .1, h: Math.abs(q[1] - P[i][1]) || .1 }, r)));
    const said = check(m, 'v').filter(p => /passes through/.test(p.message));
    assert.equal(said.length, hit.length, JSON.stringify(said)); // each row a line runs through, said; none, none said
    assert.ok(warned.every(w => !w.includes('\u0000')), JSON.stringify(warned));
  } finally { console.warn = was; }
});

test('F2 on a message row: its drawn number and «create»/«destroy» come off, the rest is the label; unchanged, nothing (audit 15)', () => {
  const T = diagramOf({ diagram: 'uml.communication' }), v = VIEW(EX), rows = rowsOf(layout(EX, v.id));
  for (const r of rows) {
    assert.deepEqual(T.edits.rename(EX, v, r.id, r.label), [], `${r.id}: unchanged`);
    const next = apply(EX, T.edits.rename(EX, v, r.id, r.label + ' later'));
    const was = EX.edges.find(e => e.id === r.id).label;
    assert.equal(next.edges.find(e => e.id === r.id).label, `${was ?? ''} later`.trim(), r.id);
    assert.equal(layout(next, v.id).byId[r.id].label, r.label + ' later', `${r.id}: drawn once`);
  }
  assert.ok(rows.some(r => /«create»/.test(r.label)), 'the example has a create message');
  assert.equal(T.edits.rename(EX, v, v.nodeIds[0], 'x'), null, 'a lifeline: the default');
  const bare = structuredClone(EX), r0 = rows[0]; delete bare.edges.find(e => e.id === r0.id).label;
  const n0 = layout(bare, v.id).byId[r0.id].label; assert.ok(!n0.includes(':'), n0);
  assert.equal(apply(bare, T.edits.rename(bare, v, r0.id, n0 + ' go')).edges.find(e => e.id === r0.id).label, 'go', 'a row with no text: its number off');
});

test('audit 19: F2 on a labelled row keeps a leading word equal to its number; only the drawn "1:" (or a bare row\'s "1 ") comes off', () => {
  const v = EX.views[0], T = diagramOf(v), m = EX.edges.find(e => e.type === 'uml.Message' && e.label), num = layout(EX, v.id).byId[m.id].label.split(':')[0];
  const set = t => T.edits.rename(EX, v, m.id, t);
  assert.deepEqual(set(`${num} more book`), [{ op: 'set', id: m.id, path: 'label', value: `${num} more book` }]);
  assert.deepEqual(set(`${num}: ${num} more book`), [{ op: 'set', id: m.id, path: 'label', value: `${num} more book` }]);
  assert.deepEqual(set(`${num}: ${m.label}`), []);
});

test('audit 19: a message\'s stereotypes are drawn «…» before its label, said in describe() and its accessible name, offered in the panel, and F2 takes them off', () => {
  const x = structuredClone(EX), v = x.views[0], T = diagramOf(v), m = x.edges.find(e => e.type === 'uml.Message' && e.label); m.props = { ...(m.props || {}), stereotypes: ['secure'] };
  const row = layout(x, v.id).byId[m.id];
  assert.ok(row.label.includes(`«secure» ${m.label}`), row.label);
  assert.ok(describe(x, v.id).includes(`«secure» ${m.label}`));
  assert.ok(mapContext(x).buildView(v.id).markup.includes('«secure»'));
  assert.ok(T.props['uml.Message'].some(f => f.key === 'stereotypes'));
  assert.deepEqual(T.edits.rename(x, v, m.id, row.label), [], 'its drawn text back: nothing');
  assert.deepEqual(T.edits.rename(x, v, m.id, row.label.replace(m.label, 'pay()')), [{ op: 'set', id: m.id, path: 'label', value: 'pay()' }]);
});

test('audit 20: the PDF\'s Lines row of a message reads its «stereotypes» before its label, as the picture and describe() do', async () => {
  const { tablesOf } = await import('../src/page/print.js');
  const m = structuredClone(EX), v = VIEW(m), msgs = [...(v.edges || []), ...m.edges].filter(e => e && typeof e === 'object' && e.type === 'uml.Message' && e.label);
  const [msg, bare] = msgs; msg.props = { ...(msg.props || {}), stereotypes: ['secure'] };
  const c = mapContext(m), rows = tablesOf(c, c.V[v.id], c.buildGeo(v.id)).find(t => t.cls === 'lines').rows.join('\n');
  assert.ok(describe(m, v.id).includes(`«secure» ${msg.label}`));
  assert.ok(rows.includes(`<td>«secure» ${msg.label}</td>`), rows);
  assert.ok(rows.includes(`<td>${bare.label}</td>`), 'a message with none: its label as before');
});

test('audit 21: Delete or Shift + Delete on a connector in the view\'s own lines deletes it (it lives in the view only), with the messages it carries', () => {
  const m = structuredClone(EX), v = m.views.find(x => x.diagram === 'uml.communication');
  const c = m.edges.find(e => e.type === 'uml.Connector' && v.edges.includes(e.id));
  m.edges.splice(m.edges.indexOf(c), 1); v.edges[v.edges.indexOf(c.id)] = c;
  assert.ok(layout(m, v.id).edges.some(e => e.id === c.id), 'an own connector is drawn');
  for (const fromModel of [false, true]) {
    const r = commRemove(m, v, [c.id], fromModel), cs = Array.isArray(r) ? r : r.commands;
    assert.deepEqual(cs.filter(x => x.id === c.id), [{ op: 'delete', id: c.id }]);
    const n = apply(m, cs);
    assert.ok(!layout(n, v.id).edges.some(e => e.id === c.id));
    assert.deepEqual(validate(n).filter(p => p.level === 'error'), []);
  }
});

test('audit 24: Delete or Shift + Delete on a connector to a lifeline the view holds as its own takes its messages too', () => {
  const mk = own => ({ schemaVersion: 2, nodes: [{ id: 'A', type: 'uml.Lifeline', label: 'shop' }, ...(own ? [] : [{ id: 'B', type: 'uml.Lifeline', label: 'bank' }])],
    edges: [{ id: 'k', type: 'uml.Connector', from: 'A', to: 'B' }, { id: 'm1', type: 'uml.Message', from: 'A', to: 'B', label: 'pay', props: { sort: 'call' } }],
    views: [{ id: 'v', diagram: 'uml.communication', nodeIds: ['A', 'B'], ...(own ? { nodes: [{ id: 'B', type: 'uml.Lifeline', label: 'bank' }] } : {}), edges: ['k', 'm1'] }] });
  for (const fromModel of [false, true]) {
    const want = (() => { const m = mk(false); return diagramOf(m.views[0]).edits.remove(m, m.views[0], ['k'], fromModel); })();
    const m = mk(true), r = diagramOf(m.views[0]).edits.remove(m, m.views[0], ['k'], fromModel);
    assert.deepEqual(r, want, String(fromModel));
    assert.deepEqual(validate(apply(m, r.commands)).filter(p => p.level === 'error'), [], String(fromModel));
  }
});

test('audit 25: Delete on a lifeline the view holds as its own says it is deleted, as it is; a model one is still hidden', () => {
  const m = structuredClone(EX), v = VIEW(m), T = diagramOf(v);
  v.nodes = [m.nodes.splice(m.nodes.findIndex(n => n.id === 'receipt'), 1)[0]];
  const r = T.edits.remove(m, v, ['receipt'], false);
  assert.deepEqual(r.commands, [{ op: 'delete', id: 'receipt' }]);
  assert.equal(r.say, 'Deleted lifeline "receipt", its 1 connector ("api–receipt") and its 1 message: "new(order)"');
  const both = T.edits.remove(m, v, ['receipt', 'lifeline-shopper'], false);
  assert.match(both.say, /^Deleted lifeline "receipt", its 1 connector \("api–receipt"\) and its 1 message: "new\(order\)"; hid lifeline "shopper", its 1 connector \("shopper–storefront"\) and its \d+ messages?: /, both.say);
  assert.match(T.edits.remove(m, v, ['lifeline-shopper'], false).say, /^Hid lifeline "shopper", its/, 'a model lifeline: as before');
});

test('audit 28: Shift + Delete of a connector keeps in the model a message another view still carries on its own connector', () => {
  const L = id => ({ id, type: 'uml.Lifeline', label: id });
  const m = { schemaVersion: 2, title: 'c', nodes: [L('a'), L('b')],
    edges: [{ id: 'c1', type: 'uml.Connector', from: 'a', to: 'b' }, { id: 'c2', type: 'uml.Connector', from: 'a', to: 'b' },
      { id: 'm', type: 'uml.Message', from: 'a', to: 'b', label: 'ping()', props: { sort: 'call' } }],
    views: [{ id: 'A', diagram: 'uml.communication', nodeIds: ['a', 'b'], edges: ['c1', 'm'] }, { id: 'B', diagram: 'uml.communication', nodeIds: ['a', 'b'], edges: ['c2', 'm'] }] };
  const T = diagramOf(m.views[0]), r = T.edits.remove(m, m.views[0], ['c1'], true), cmds = r.commands || r;
  assert.deepEqual(cmds, [{ op: 'hide', id: 'm', view: 'A' }, { op: 'delete', id: 'c1' }], 'm leaves A only');
  const n = apply(m, cmds);
  assert.deepEqual(n.edges.map(e => e.id), ['c2', 'm']);
  assert.match(describe(n, 'B'), /1 connector and 1 message/);
  assert.deepEqual(validate(n), []);
  // both connectors deleted: no view carries m, so it goes from the model
  const both = T.edits.remove(m, m.views[0], ['c1', 'c2'], true);
  assert.deepEqual(apply(m, both.commands || both).edges, []);
});

test('audit 42: the rows\' names count and place the messages drawn alone, as describe() does, and Alt+Up/Down steps over a message the view does not draw', () => {
  const L = id => ({ id, type: 'uml.Lifeline', label: id.toUpperCase() }), msg = (id, from, to) => ({ id, type: 'uml.Message', from, to, label: id, props: { sort: 'async' } });
  const con = (id, from, to) => ({ id, type: 'uml.Connector', from, to });
  const m = { schemaVersion: 2, nodes: [L('a'), L('b'), L('c')], edges: [con('k1', 'a', 'b'), con('k2', 'a', 'c'), msg('m1', 'a', 'b'), msg('m2', 'a', 'c'), msg('m3', 'a', 'b')],
    views: [{ id: 'v', diagram: 'uml.communication', title: 'V', nodeIds: ['a', 'b'], edges: ['k1', 'k2', 'm1', 'm2', 'm3'] }] }; // m2 runs to c, not shown
  assert.deepEqual(rowsOf(layout(m, 'v')).map(n => n.aria), ['Message 1 of 2, 1: A to B, m1, async', 'Message 2 of 2, 3: A to B, m3, async']);
  assert.match(describe(m, 'v'), /and 2 messages\.$/m);
  const v = VIEW(m), down = commMoveTo(m, v, 'm1', { by: [0, 1] }), up = commMoveTo(m, v, 'm3', { by: [0, -1] });
  assert.deepEqual(down, [{ op: 'move', id: 'm1', view: 'v', index: 4 }]);
  assert.deepEqual(rowsOf(layout(apply(m, down).model ?? apply(m, down), 'v')).map(n => n.id), ['m3', 'm1'], 'the rows change places');
  assert.deepEqual(up, [{ op: 'move', id: 'm3', view: 'v', index: 2 }]);
  assert.deepEqual(commMoveTo(m, v, 'm3', { by: [0, 1] }), [], 'the last row drawn goes no further down');
  // every row drawn: each example's names count every message, 1 of n to n of n
  const g = layout(EX, VIEW(EX).id), rs = rowsOf(g);
  assert.deepEqual(rs.map(n => n.aria.match(/^Message (\d+) of (\d+),/).slice(1).map(Number)).sort((a, b) => a[0] - b[0]), rs.map((_, k) => [k + 1, rs.length]));
});

test('audit 54: a lifeline named with a run of 200,000 dashes is added in linear time (before: 16 s); the id keeps its inner run and loses its ends (timed)', () => {
  const m = { schemaVersion: 2, nodes: [], edges: [], views: [{ id: 'v', diagram: 'uml.communication', nodeIds: [], edges: [] }] }, d = '-'.repeat(200000), t = performance.now();
  const [c] = commAdd(m, m.views[0], { type: 'uml.Lifeline' }, `-a${d}b-`);
  assert.ok(performance.now() - t < 500, `${Math.round(performance.now() - t)} ms`);
  assert.equal(c.element.id, `a${d}b`);
});

test('apply() hide of a call the view lists by id takes its reply with it, so the model still validates (audit 67)', () => {
  const m = JSON.parse(readFileSync(new URL('./fixtures/uml-communication.json', import.meta.url), 'utf8')), base = errors(m).length;
  for (const v of m.views) {
    assert.ok(v.edges.every(y => typeof y === 'string'));
    for (const [call, reply] of [['m-authorise', 'm-approved'], ['m-charge', 'm-paid'], ['m-place', 'm-result'], ['m-checkout', 'm-page']]) {
      const r = apply(m, [{ op: 'hide', id: call, view: v.id }]), rv = r.views.find(x => x.id === v.id);
      assert.ok(!rv.edges.includes(call) && !rv.edges.includes(reply), `${v.id}: hide ${call} leaves ${reply}`);
      assert.equal(errors(r).length, base, `${v.id} ${call}: ${errors(r).map(p => p.message).join('; ')}`);
      // the other view, and the model's lines, keep both
      m.views.filter(x => x !== v).forEach(o => assert.ok(r.views.find(x => x.id === o.id).edges.includes(reply)));
      assert.ok(r.edges.some(e => e.id === reply));
    }
  }
});

// audit 73: a self connector listed after another connector leaving the same lifeline: its loop ran past the next lifeline and
// back over the whole picture, across that connector. Drawn as a small loop beside its own lifeline and its stack, in any
// connector order and every direction; a lifeline whose other connectors come into the side the loop would take tries the
// loop's other ways (two parallel lines between the lifeline and its stack, or round the other way)
test('audit 73: a self connector is a small loop beside its lifeline that crosses nothing, whatever order the connectors are listed in', () => {
  const mk = (names, conns, msgs, direction) => { const cs = conns.map(([a, b], i) => ({ id: 'k' + i, type: 'uml.Connector', from: a, to: b }));
    const ms = msgs.map(([a, b, l], i) => ({ id: 'm' + i, type: 'uml.Message', from: a, to: b, label: l, props: { sort: 'call' } }));
    return { schemaVersion: 2, title: 't', root: 'v', nodes: names.map(id => ({ id, type: 'uml.Lifeline', label: id })), edges: [...cs, ...ms],
      views: [{ id: 'v', diagram: 'uml.communication', title: 'C', nodeIds: names, ...(direction && { direction }), edges: [...cs, ...ms].map(e => e.id) }] }; };
  const cases = [
    [['ctl', 'svc'], [['ctl', 'svc'], ['ctl', 'ctl']], [['ctl', 'svc', 'load()'], ['ctl', 'ctl', 'validate()'], ['svc', 'ctl', 'result']]], // the audit's
    [['client', 'server', 'db'], [['client', 'server'], ['server', 'db'], ['server', 'server']], [['client', 'server', 'request()'], ['server', 'server', 'validate()'], ['server', 'db', 'query()']]],
    [['ctl', 'svc'], [['ctl', 'ctl'], ['ctl', 'svc']], [['ctl', 'svc', 'load()'], ['ctl', 'ctl', 'validate()']]],
    [['l0', 'l1', 'l2'], [['l0', 'l1'], ['l1', 'l1'], ['l2', 'l1']], [['l1', 'l0', 'a()'], ['l1', 'l1', 'b()'], ['l1', 'l2', 'c()']]], // a hub: down, both neighbours into the side the loop took
    [['l0', 'l1', 'l2', 'l3'], [['l1', 'l0'], ['l2', 'l2'], ['l2', 'l1'], ['l2', 'l3']], [['l1', 'l0', 'a()'], ['l2', 'l2', 'b()'], ['l2', 'l3', 'c()']]],
    // audit 74: laid out down, cart's loop listed after cart-db ran round stock and onto stock's own loop, end to end
    [['cart', 'stock', 'db'], [['cart', 'db'], ['stock', 'stock'], ['cart', 'cart']], [['cart', 'db', 'load()'], ['stock', 'stock', 'validate(order)'], ['cart', 'cart', 'validate(order)']]],
    [['cart', 'db'], [['cart', 'db'], ['cart', 'cart']], [['cart', 'db', 'load()'], ['cart', 'cart', 'validate(order)']]],
  ];
  // a point of a loop on no card that another line also passes: two lines drawn as one
  const onCard = (g, [x, y]) => g.nodes.some(n => x >= n.x && x <= n.x + n.w && y >= n.y && y <= n.y + n.h);
  const meets = (g, e) => e.pts.filter(p => !onCard(g, p) && g.edges.some(f => f !== e && f.pts.some(q => q[0] === p[0] && q[1] === p[1])));
  for (const [names, conns, msgs] of cases) for (let k = 0; k < conns.length; k++) for (const dir of [undefined, 'right', 'down']) {
    const order = [...conns.slice(k), ...conns.slice(0, k)], m = mk(names, order, msgs, dir), tag = `${order.map(c => c.join('-')).join(',')} ${dir || 'default'}`;
    assert.deepEqual(check(m, 'v').map(p => p.message), [], tag);
    const g = layout(m, 'v');
    g.edges.filter(e => e.from === e.to).forEach(e => { const own = [g.byId[e.from], ...e.stack.map(id => g.byId[id])], x0 = Math.min(...own.map(n => n.x)), y0 = Math.min(...own.map(n => n.y));
      const x1 = Math.max(...own.map(n => n.x + n.w)), y1 = Math.max(...own.map(n => n.y + n.h));
      assert.ok(e.pts.every(([x, y]) => x >= x0 - 40 && x <= x1 + 40 && y >= y0 - 40 && y <= y1 + 40), `${tag}: ${e.id} keeps beside its lifeline and stack: ${JSON.stringify(e.pts)}`);
      assert.deepEqual(outsideStack(g, e), [], `${tag}: ${e.id} is not tied in a knot`);
      assert.deepEqual(meets(g, e), [], `${tag}: ${e.id} meets no other line end to end`); });
  }
});
// audit 74: each loop's way is chosen on its own when one way for all of them leaves a loop knotted or crossing
test('audit 74: two self connectors that each need a different way both get a small clean loop', () => {
  const m = { schemaVersion: 2, root: 'v', nodes: ['L0', 'L1', 'L2', 'L3'].map(id => ({ id, type: 'uml.Lifeline', label: id })),
    edges: [con('self', 'L1', 'L1'), con('c2', 'L3', 'L3'), con('c1', 'L2', 'L1'), con('o0', 'L3', 'L0'), con('o2', 'L2', 'L3'),
      ...[['m0', 'L1', 'L1', 'validate(order)'], ['m1', 'L3', 'L3', 'validate(order)'], ['m2', 'L2', 'L1', 'call2()'], ['m3', 'L3', 'L0', 'call3()'], ['m4', 'L2', 'L3', 'call4()']]
        .map(([id, from, to, label]) => ({ id, type: 'uml.Message', from, to, label, props: { sort: 'call' } }))] };
  m.views = [{ id: 'v', diagram: 'uml.communication', direction: 'right', nodeIds: m.nodes.map(n => n.id), edges: m.edges.map(e => e.id) }];
  assert.deepEqual(check(m, 'v').map(p => p.message), []);
  const g = layout(m, 'v');
  g.edges.filter(e => e.from === e.to).forEach(e => { const own = [g.byId[e.from], ...e.stack.map(id => g.byId[id])], x0 = Math.min(...own.map(n => n.x)), y0 = Math.min(...own.map(n => n.y));
    const x1 = Math.max(...own.map(n => n.x + n.w)), y1 = Math.max(...own.map(n => n.y + n.h));
    assert.ok(e.pts.every(([x, y]) => x >= x0 - 40 && x <= x1 + 40 && y >= y0 - 40 && y <= y1 + 40), `${e.id} keeps beside its lifeline and stack: ${JSON.stringify(e.pts)}`);
    assert.deepEqual(outsideStack(g, e), [], `${e.id} is not tied in a knot`); });
});
// audit 75: the loops' ways were chosen on the loops' own problems, so a way that left two other connectors on one track
// was kept laid out right (life2-life0 and life1-life2 ran down x=749 together); a shared line now weighs in every way's
// score and sends the search on. Each model: lifelines, then connectors a>b, each with a message unless marked !
test('audit 75: a view with self connectors draws no two connectors on one track, either way round', () => {
  const build = (n, spec, direction) => { const nodes = [...Array(n)].map((_, i) => ({ id: `l${i}`, type: 'uml.Lifeline', label: `life${i}`, props: { represents: `R${i}` } })), edges = [];
    spec.split(' ').forEach((s, k) => { const [, a, b, bare] = s.match(/^(\d)>(\d)(!?)$/); edges.push({ id: `c${k}`, type: 'uml.Connector', from: `l${a}`, to: `l${b}` });
      if (!bare) edges.push({ id: `m${k}`, type: 'uml.Message', from: `l${a}`, to: `l${b}`, label: `msg${k}`, props: { sort: 'call' } }); });
    return { schemaVersion: 2, title: 't', nodes, edges, views: [{ id: 'v', diagram: 'uml.communication', title: 'v', direction, nodeIds: nodes.map(x => x.id), edges: edges.map(e => e.id) }] }; };
  const cases = [[4, '3>1 2>0 2>2 0>3 1>2 1>1 3>3'], [4, '2>2 0>0 1>2! 1>3! 3>3 3>2 0>3 2>0!'], [7, '5>5 0>1 1>1 1>2 4>0 1>3 0>2 2>5! 2>2 4>1!'],
    [4, '0>0 0>2 1>0 3>3 3>2 2>2 3>1 1>2'], [5, '0>1 2>2 3>4 2>4 3>2! 1>1 4>1 1>3']];
  for (const [n, spec] of cases) for (const dir of ['right', 'down']) {
    const m = build(n, spec, dir), tag = `${spec} ${dir}`;
    assert.deepEqual(check(m, 'v').map(p => p.message).filter(x => / share a line$/.test(x)), [], tag);
    assert.equal(JSON.stringify(layout(m, 'v').edges.map(e => e.pts)), JSON.stringify(layout(m, 'v').edges.map(e => e.pts)), `${tag}: the same picture twice`);
  }
  assert.deepEqual(check(build(...cases[0], 'right'), 'v').map(p => p.message), [], 'the reported view is clean');
});
// audit 79 finding 4: a triangle of three lifelines with a fourth off one of them drew the first one's line to the third round
// the second's bottom, 3 px under it, and across the second's own line to the third; a self connector on a lifeline with three
// neighbours crossed one of them. Laid out with each lifeline in the column after its nearest sender, or by its distance
// over the connectors (a ring of four as a diamond), when that has fewer problems. Each model: lifelines, then connectors a-b,
// each with a message from a to b when marked +
test('audit 79: small planar communication views draw no crossing, right and down', () => {
  const build = (n, spec, direction) => { const nodes = [...Array(n)].map((_, i) => ({ id: `l${i}`, type: 'uml.Lifeline', label: `life${i}` })), edges = [];
    spec.split(' ').forEach((s, k) => { const [, a, b, msg] = s.match(/^(\d)-(\d)(\+?)$/); edges.push({ id: `c${k}`, type: 'uml.Connector', from: `l${a}`, to: `l${b}` });
      if (msg) edges.push({ id: `m${k}`, type: 'uml.Message', from: `l${a}`, to: `l${b}`, label: `msg${k}`, props: { sort: 'call' } }); });
    return { schemaVersion: 2, title: 't', nodes, edges, views: [{ id: 'v', diagram: 'uml.communication', title: 'v', direction, nodeIds: nodes.map(x => x.id), edges: edges.map(e => e.id) }] }; };
  const cases = [[4, '0-1 0-2 1-2 1-3'], [4, '0-2 1-1 1-2 1-3'], [4, '0-2 0-3 1-2 1-3'], [4, '0-1 0-3 1-2 1-3'], [4, '0-3 1-1 1-2 1-3'], [4, '0-1+ 0-2 1-2+ 1-3']];
  for (const [n, spec] of cases) for (const dir of ['right', 'down']) {
    const m = build(n, spec, dir), tag = `${spec} ${dir}`;
    assert.deepEqual(check(m, 'v').map(p => p.message), [], tag);
    assert.equal(JSON.stringify(layout(m, 'v').edges.map(e => e.pts)), JSON.stringify(layout(m, 'v').edges.map(e => e.pts)), `${tag}: the same picture twice`);
  }
});
// audit 80 finding 3: a pin on one lifeline (a drag, Alt + arrows, an MCP move) skipped audit 79's retry, so a view a retry
// drew went back to the first way: the other lifelines jumped to other columns and the crossing came back in the saved model.
// The way is chosen with no pins and kept under them: a pin at a lifeline's own slot, or one row lower, moves no other one
// (but one it lands on); at its own slot the view stays clean, one row lower it may cross (audit 81)
test('audit 80: a pin on one lifeline of a view audit 79\'s retry drew leaves the others where they were, and the view clean', () => {
  const build = (names, spec, direction) => { const nodes = names.map((x, i) => ({ id: `l${i}`, type: 'uml.Lifeline', label: x })), edges = [];
    spec.split(' ').forEach((s, k) => { const [, a, b] = s.match(/^(\d)-(\d)$/); edges.push({ id: `c${k}`, type: 'uml.Connector', from: `l${a}`, to: `l${b}` }); });
    return { schemaVersion: 2, title: 't', nodes, edges, views: [{ id: 'v', diagram: 'uml.communication', title: 'v', direction, nodeIds: nodes.map(x => x.id), edges: edges.map(e => e.id) }] }; };
  const at = g => Object.fromEntries(g.nodes.filter(n => /^l\d$/.test(n.id)).map(n => [n.id, [n.col, n.row]]));
  const four = ['life0', 'life1', 'life2', 'life3'], cases = [[['Client', 'Server', 'Cache', 'Store'], '0-2 0-3 1-2 1-3'], [four, '0-1 0-2 1-2 1-3'], [four, '0-2 1-1 1-2 1-3'], [four, '0-1 0-3 1-2 1-3'], [four, '0-3 1-1 1-2 1-3']];
  let tried = 0;
  for (const [names, spec] of cases) for (const dir of ['right', 'down']) {
    const m = build(names, spec, dir), a0 = at(layout(m, 'v'));
    if (check(m, 'v').length) continue; // (a view no retry makes clean is not this test's)
    for (const id of Object.keys(a0)) for (const down of [0, 1]) {
      const m2 = structuredClone(m), pin = [a0[id][0], a0[id][1] + down], tag = `${spec} ${dir}: ${id} pinned at ${pin}`; m2.views[0].layout = { [id]: pin }; tried++;
      const a1 = at(layout(m2, 'v'));
      assert.deepEqual(a1[id], pin, tag);
      Object.keys(a0).filter(x => x !== id && !(a0[x][0] === pin[0] && Math.abs(a0[x][1] - pin[1]) < 1)).forEach(x => assert.deepEqual(a1[x], a0[x], `${tag}: ${x} stays`)); // (one it lands on moves)
      if (!down) assert.deepEqual(check(m2, 'v').map(p => p.message), [], tag);
    }
  }
  assert.ok(tried >= 40, `${tried} pins tried`);
  // the reported one: Store one row lower (one Alt + Down), check() clean
  const m = build(['Client', 'Server', 'Cache', 'Store'], '0-2 0-3 1-2 1-3', 'right'), a0 = at(layout(m, 'v'));
  m.views[0].layout = { l3: [a0.l3[0], a0.l3[1] + 1] };
  assert.deepEqual(check(m, 'v').map(p => p.message), []);
});

// audit 81 finding 6: the docs said a pin one row below a lifeline's own slot keeps a clean view clean. It moves no other
// lifeline, so a crossing the pin itself makes stays: Server pinned one row lower shares Store's row, and Store's line to
// Client crosses Cache's line to Server. The docs now say so; this pins what they say
test('audit 81: a pin one row lower moves no other lifeline but may cross lines the pin itself brings together; a pin at the lifeline\'s own slot keeps a clean view clean', () => {
  const nodes = ['Client', 'Server', 'Cache', 'Store'].map((x, i) => ({ id: `l${i}`, type: 'uml.Lifeline', label: x })), edges = [];
  [[1, 0, 'go1'], [2, 1, 'go2'], [3, 0, 'go3'], [2, 0, null]].forEach(([a, b, msg], k) => { edges.push({ id: `c${k}`, type: 'uml.Connector', from: `l${a}`, to: `l${b}` });
    if (msg) edges.push({ id: `m${k}`, type: 'uml.Message', from: `l${a}`, to: `l${b}`, label: msg, props: { sort: 'call' } }); });
  const m = { schemaVersion: 2, title: 't', nodes, edges, views: [{ id: 'v', diagram: 'uml.communication', title: 'v', direction: 'right', nodeIds: nodes.map(x => x.id), edges: edges.map(e => e.id) }] };
  const at = g => Object.fromEntries(g.nodes.filter(n => /^l\d$/.test(n.id)).map(n => [n.id, [n.col, n.row]])), crossings = x => check(x, 'v').filter(p => / cross/.test(p.message)).length;
  const a0 = at(layout(m, 'v'));
  assert.deepEqual(a0, { l2: [0, 0], l3: [0, 1], l1: [2, 0], l0: [4, 0] }); assert.equal(crossings(m), 0);
  for (const id of Object.keys(a0)) { const own = structuredClone(m); own.views[0].layout = { [id]: a0[id] };
    assert.deepEqual(at(layout(own, 'v')), a0, `${id} at its own slot`); assert.equal(crossings(own), 0, `${id} at its own slot`); }
  const low = structuredClone(m); low.views[0].layout = { l1: [2, 1] };
  assert.deepEqual(at(layout(low, 'v')), { ...a0, l1: [2, 1] }, 'no other lifeline moves');
  assert.equal(crossings(low), 2, 'the crossings the pin makes stay');
});

test('audit 83 [11]: commDescribe preserves exact link list order, self-links, and nested message number ordering', () => {
  const m = {
    schemaVersion: 2,
    root: 'v',
    nodes: [
      { id: 'a', type: 'uml.Lifeline', label: 'A' },
      { id: 'b', type: 'uml.Lifeline', label: 'B' },
      { id: 'c', type: 'uml.Lifeline', label: 'C' },
      { id: 'd', type: 'uml.Lifeline', label: 'D' },
    ],
    edges: [],
    views: [{
      id: 'v',
      diagram: 'uml.communication',
      nodeIds: ['a', 'b', 'c', 'd'],
      edges: [
        { id: 'c1', type: 'uml.Connector', from: 'a', to: 'b' },
        { id: 'c2', type: 'uml.Connector', from: 'a', to: 'a' },
        { id: 'c3', type: 'uml.Connector', from: 'c', to: 'a' },
        { id: 'm1', type: 'uml.Message', from: 'a', to: 'b', label: 'start', props: { sort: 'call' } },
        { id: 'm2', type: 'uml.Message', from: 'b', to: 'a', label: 'ping', props: { sort: 'call' } },
        { id: 'm3', type: 'uml.Message', from: 'a', to: 'a', label: 'work', props: { sort: 'async' } },
        { id: 'm4', type: 'uml.Message', from: 'a', to: 'c', label: 'end', props: { sort: 'async' } },
      ],
    }],
  };
  assert.deepEqual(validate(m), []);
  const lines = describe(m, 'v').split('\n');
  assert.deepEqual(lines.slice(1, 5), [
    'Lifeline A; linked to B, itself, C.',
    'Lifeline B; linked to A.',
    'Lifeline C; linked to A.',
    'Lifeline D; linked to nothing.',
  ]);
  assert.deepEqual(lines.slice(5), [
    '1: A to B, start, call.',
    '1.1: B to A, ping, call.',
    '1.1.1: A to A, work, async.',
    '1.1.2: A to C, end, async.',
  ]);
});

test('audit 83 [11]: commDescribe scales <= 9x for 4x lifelines and connectors (1500 -> 6000) (timed)', () => {
  const makeComm = (n, sort) => {
    const nodes = [{ id: 'l0', type: 'uml.Lifeline', label: 'L0' }];
    const edges = [];
    for (let i = 1; i <= n; i++) {
      nodes.push({ id: 'l' + i, type: 'uml.Lifeline', label: 'L' + i });
      edges.push({ id: 'c' + i, type: 'uml.Connector', from: 'l' + (i - 1), to: 'l' + i });
      edges.push({ id: 'm' + i, type: 'uml.Message', from: 'l' + (i - 1), to: 'l' + i, label: 'hi', props: { sort } });
    }
    return { schemaVersion: 2, root: 'v', nodes, edges: [], views: [{ id: 'v', diagram: 'uml.communication', nodeIds: nodes.map(x => x.id), edges }] };
  };
  const interleavedMed = (mkQ, mkF, fn) => {
    const q = mkQ(), f = mkF();
    fn(q); fn(f);
    const tq = [], tf = [];
    let outF;
    for (let i = 0; i < 5; i++) {
      let t = performance.now(); outF = fn(f); tf.push(performance.now() - t);
      t = performance.now(); fn(q); tq.push(performance.now() - t);
    }
    const med = a => [...a].sort((x, y) => x - y)[a.length >> 1];
    const mq = med(tq), mf = med(tf);
    return [mq, mf, mf / Math.max(mq, 0.5), outF];
  };
  const [aq, af, aRatio, aOut] = interleavedMed(() => makeComm(1500, 'async'), () => makeComm(6000, 'async'), m => describe(m, 'v'));
  assert.equal(aOut.split('\n').length, 1 + 6001 + 6000);
  assert.ok(aRatio <= 9, `comm async describe: 1500=${aq.toFixed(2)}ms 6000=${af.toFixed(2)}ms (${aRatio.toFixed(2)}x)`);

  const makeCallBlocks = n => {
    const nodes = [{ id: 'l0', type: 'uml.Lifeline', label: 'L0' }];
    const edges = [];
    for (let i = 1; i <= n; i++) {
      nodes.push({ id: 'l' + i, type: 'uml.Lifeline', label: 'L' + i });
      edges.push({ id: 'c' + i, type: 'uml.Connector', from: 'l' + (i - 1), to: 'l' + i });
    }
    for (let i = 1; i <= n; ) {
      const blk = Math.min(20, Math.floor((n - i + 1) / 2));
      if (blk === 0) {
        edges.push({ id: 'm' + i, type: 'uml.Message', from: 'l' + (i - 1), to: 'l' + i, label: 'hi', props: { sort: 'async' } });
        i++;
        continue;
      }
      const st = [];
      for (let k = 0; k < blk; k++, i++) {
        const id = 'm' + i;
        st.push([i, id]);
        edges.push({ id, type: 'uml.Message', from: 'l' + (i - 1), to: 'l' + i, label: 'hi', props: { sort: 'call' } });
      }
      for (let k = blk - 1; k >= 0; k--, i++) {
        const [hop, cid] = st[k];
        edges.push({ id: 'm' + i, type: 'uml.Message', from: 'l' + hop, to: 'l' + (hop - 1), label: 'ok', props: { sort: 'reply', replyTo: cid } });
      }
    }
    return { schemaVersion: 2, root: 'v', nodes, edges: [], views: [{ id: 'v', diagram: 'uml.communication', nodeIds: nodes.map(x => x.id), edges }] };
  };
  const [cq, cf, cRatio, cOut] = interleavedMed(() => makeCallBlocks(1500), () => makeCallBlocks(6000), m => describe(m, 'v'));
  assert.equal(cOut.split('\n').length, 1 + 6001 + 6000);
  assert.ok(cRatio <= 9, `comm call/reply describe: 1500=${cq.toFixed(2)}ms 6000=${cf.toFixed(2)}ms (${cRatio.toFixed(2)}x)`);
});

test('tablesOf() scales near-linearly on uml.communication with many messages (audit 84 #9) (timed)', () => {
  const mk = n => {
    const nodes = [{ id: 'l1', type: 'uml.Lifeline', label: 'Caller' }, { id: 'l2', type: 'uml.Lifeline', label: 'Callee' }];
    const edges = [{ id: 'c1', type: 'uml.Connector', from: 'l1', to: 'l2' }];
    for (let i = 0; i < n; i++) edges.push({ id: `m${i}`, type: 'uml.Message', from: i % 2 ? 'l2' : 'l1', to: i % 2 ? 'l1' : 'l2', label: `msg${i}()`, props: { sort: 'call' } });
    return { schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'uml.communication', nodeIds: ['l1', 'l2'], edges: edges.map(x => x.id) }] };
  };
  const prep = n => {
    const m = mk(n), ctx = mapContext(m), v = ctx.V.v;
    const g = { nodes: m.nodes.map(x => ({ id: x.id, label: x.label })), edges: ctx.viewEdges(v).map(e => ({ _id: e._id, from: e.from, to: e.to, wk: 'calls' })) };
    tablesOf(ctx, v, g);
    return [ctx, v, g];
  };
  const q = prep(1000), f = prep(4000);
  let tq = Infinity, tf = Infinity, out;
  for (let i = 0; i < 4; i++) {
    let t = performance.now(); tablesOf(...q); tq = Math.min(tq, performance.now() - t);
    t = performance.now(); out = tablesOf(...f); tf = Math.min(tf, performance.now() - t);
  }
  const ratio = tf / Math.max(tq, 1);
  assert.equal(out[1].rows.length, 4001);
  assert.match(out[1].rows[1], /msg0\(\)/);
  assert.ok(ratio < 8, `expected < 8x for 4x size, got ${ratio.toFixed(2)}x (${tq.toFixed(2)}ms -> ${tf.toFixed(2)}ms)`);
});

const runEditCliComm = (model, steps) => JSON.parse(execFileSync('node', [fileURLToPath(new URL('../umlimator_edit.mjs', import.meta.url))], {
  input: JSON.stringify({ model, steps }), encoding: 'utf8',
}));

test('audit 87 [10]: COMM_TYPE.edits.owner refuses nesting lifelines or edges and clears malformed parents', () => {
  const m = structuredClone(MINIMAL), v = VIEW(m), T = diagramOf(v);
  for (const [id, box] of [['client', 'server'], ['client-server', 'server'], ['get', 'server']]) {
    assert.ok(T.edits.owner(m, v, id, box).error, `${id} -> ${box} refused`);
    const cli = runEditCliComm(m, [{ tool: 'move_to_box', view: v.id, id, box }]);
    assert.match(cli.error, /^move_to_box: /);
  }
  const addBox = runEditCliComm(m, [{ tool: 'add_card', view: v.id, type: 'uml.Lifeline', label: 'Extra', box: 'server' }]);
  assert.match(addBox.error, /^move_to_box: /);

  let emitted = null;
  const ed = typedEditor({
    root: { addEventListener() {} }, stage: { addEventListener() {} }, can: () => true, say() {}, status() {},
    emit: c => { emitted = c; }, view: () => v.id, model: () => m, picked: () => [], sel: () => null,
    geo: () => layout(m, v.id), cam: () => null, focus() {}, touch() {},
  });
  ed.owner('client', 'server');
  assert.equal(emitted, null);

  // Malformed parent triggers validate() error and clears cleanly to null
  const bad = structuredClone(MINIMAL);
  bad.nodes[0].parent = 'server';
  bad.edges[0].parent = 'server';
  const badErrs = errors(bad);
  assert.equal(badErrs.length, 2);
  assert.ok(badErrs.every(p => p.rule === 'communication-kinds' && /^communication-kinds: /.test(p.message)));
  assert.match(T.edits.owner(m, v, 'client', 'server').error, /^communication-kinds: /);
  for (const id of ['client', 'client-server']) {
    assert.equal(T.edits.owner(bad, VIEW(bad), id, null), null);
    const fixed = runEditCliComm(bad, [{ tool: 'move_to_box', view: VIEW(bad).id, id, box: null }]);
    assert.equal(fixed.error, undefined, fixed.error);
  }
  const clean = apply(bad, [{ op: 'reparent', id: 'client', parent: null }, { op: 'reparent', id: 'client-server', parent: null }]);
  assert.deepEqual(errors(clean), []);
});

test('audit 88 [10]: commProblems attaches communication-kinds rule/prefix and allows off-view external Comment owners', () => {
  const T = diagramOf({ diagram: 'uml.communication' });
  const bad = {
    schemaVersion: 2,
    nodes: [
      { id: 'a', type: 'uml.Lifeline', label: 'A', parent: 'b' },
      { id: 'b', type: 'uml.Lifeline', label: 'B' },
    ],
    edges: [
      { id: 'c1', type: 'uml.Connector', from: 'a', to: 'b', parent: 'b' },
      { id: 'm1', type: 'uml.Message', from: 'a', to: 'b', label: 'go()', parent: 'b', props: { sort: 'call' } },
    ],
    views: [{
      id: 'v',
      diagram: 'uml.communication',
      nodeIds: ['a', 'b'],
      edges: ['c1', 'm1', { id: 'c2', type: 'uml.Connector', from: 'a', to: 'a', parent: 'b' }],
    }],
  };
  const direct = commProblems(bad, bad.views[0]);
  assert.equal(direct.length, 4);
  for (const p of direct) {
    assert.equal(p.level, 'error');
    assert.equal(p.rule, 'communication-kinds');
    assert.match(p.message, /^communication-kinds: /);
  }
  const errs = validate(bad).filter(p => p.level === 'error');
  assert.equal(errs.length, 4);
  assert.ok(errs.every(p => p.rule === 'communication-kinds' && /^communication-kinds: /.test(p.message)));
  assert.match(T.edits.owner(bad, bad.views[0], 'b', 'a').error, /^communication-kinds: /);

  // Off-view Package, Profile, and Requirement owners for shared uml.Comment produce no communication-kinds errors
  for (const [ownerId, ownerType, ownerLabel] of [
    ['pkg', 'uml.Package', 'Shop'],
    ['prof', 'uml.Profile', 'Conv'],
    ['req', 'sysml.Requirement', 'R1'],
  ]) {
    const multi = {
      schemaVersion: 2,
      nodes: [
        { id: ownerId, type: ownerType, label: ownerLabel },
        { id: 'a', type: 'uml.Lifeline', label: 'A' },
        { id: 'b', type: 'uml.Lifeline', label: 'B' },
        { id: 'cmt', type: 'uml.Comment', label: 'Shared note', parent: ownerId },
      ],
      edges: [{ id: 'c1', type: 'uml.Connector', from: 'a', to: 'b' }],
      views: [{ id: 'v-cm', diagram: 'uml.communication', nodeIds: ['a', 'b', 'cmt'], edges: ['c1'] }],
    };
    assert.deepEqual(commProblems(multi, multi.views[0]), [], `direct ${ownerType}`);
    assert.deepEqual(errors(multi), [], `validate ${ownerType}`);

    // Showing the container itself on the communication view still fails communication-kinds
    const withOwner = structuredClone(multi);
    withOwner.views[0].nodeIds.push(ownerId);
    const shownProbs = commProblems(withOwner, withOwner.views[0]);
    assert.ok(shownProbs.some(p => p.level === 'error' && p.rule === 'communication-kinds' && p.ids.includes('cmt')), `shown ${ownerType}`);
  }

  // Non-external or missing Comment parent on communication view fails with communication-kinds
  for (const parent of ['b', 'bogus']) {
    const badCmt = {
      schemaVersion: 2,
      nodes: [
        { id: 'a', type: 'uml.Lifeline', label: 'A' },
        { id: 'b', type: 'uml.Lifeline', label: 'B' },
        { id: 'cmt', type: 'uml.Comment', label: 'Note', parent },
      ],
      edges: [{ id: 'c1', type: 'uml.Connector', from: 'a', to: 'b' }],
      views: [{ id: 'v', diagram: 'uml.communication', nodeIds: ['a', 'b', 'cmt'], edges: ['c1'] }],
    };
    const probs = commProblems(badCmt, badCmt.views[0]).filter(p => p.ids.includes('cmt'));
    assert.deepEqual(probs.map(p => [p.level, p.rule]), [['error', 'communication-kinds']], `parent=${parent}`);
    assert.match(probs[0].message, /^communication-kinds: /);
  }
});

test('audit 88 [12]: commRemove and cmSaid summarize view-own uml.Connector removals across messages, lifelines, editor, and CLI', () => {
  const T = diagramOf({ diagram: 'uml.communication' });
  const mkViewOwn = (msgs = [{ id: 'm1', type: 'uml.Message', from: 'a', to: 'b', label: 'hi()', props: { sort: 'call' } }]) => ({
    schemaVersion: 2,
    nodes: [
      { id: 'a', type: 'uml.Lifeline', label: 'A' },
      { id: 'b', type: 'uml.Lifeline', label: 'B' },
    ],
    edges: [],
    views: [{
      id: 'v',
      diagram: 'uml.communication',
      nodeIds: ['a', 'b'],
      edges: [{ id: 'c1', type: 'uml.Connector', from: 'a', to: 'b' }, ...msgs],
    }],
  });

  // 1. View-own connector carrying 1 or 2 view-own messages (fromModel false & true)
  const oneMsg = mkViewOwn();
  for (const fromModel of [false, true]) {
    const res = T.edits.remove(oneMsg, oneMsg.views[0], ['c1'], fromModel);
    assert.deepEqual(res, {
      commands: [{ op: 'delete', id: 'c1' }, { op: 'delete', id: 'm1' }],
      say: 'Deleted connector "A–B" and its 1 message: "hi()"',
    }, `1 msg fromModel=${fromModel}`);
  }
  const twoMsgs = mkViewOwn([
    { id: 'm1', type: 'uml.Message', from: 'a', to: 'b', label: 'hi()', props: { sort: 'call' } },
    { id: 'm2', type: 'uml.Message', from: 'b', to: 'a', label: 'bye()', props: { sort: 'reply', replyTo: 'm1' } },
  ]);
  for (const fromModel of [false, true]) {
    const res = commRemove(twoMsgs, twoMsgs.views[0], ['c1'], fromModel);
    assert.deepEqual(res, {
      commands: [{ op: 'delete', id: 'c1' }, { op: 'delete', id: 'm1' }, { op: 'delete', id: 'm2' }],
      say: 'Deleted connector "A–B" and its 2 messages: "hi()", "bye()"',
    }, `2 msgs fromModel=${fromModel}`);
  }

  // 2. View-own connector with 0 messages returns bare delete command without crashing
  const emptyConn = mkViewOwn([]);
  for (const fromModel of [false, true]) {
    assert.deepEqual(T.edits.remove(emptyConn, emptyConn.views[0], ['c1'], fromModel), [{ op: 'delete', id: 'c1' }]);
  }

  // 3. View-own connector carrying a model-owned message
  const modelMsg = {
    schemaVersion: 2,
    nodes: [
      { id: 'a', type: 'uml.Lifeline', label: 'A' },
      { id: 'b', type: 'uml.Lifeline', label: 'B' },
    ],
    edges: [{ id: 'm1', type: 'uml.Message', from: 'a', to: 'b', label: 'hi()', props: { sort: 'call' } }],
    views: [{
      id: 'v',
      diagram: 'uml.communication',
      nodeIds: ['a', 'b'],
      edges: [{ id: 'c1', type: 'uml.Connector', from: 'a', to: 'b' }, 'm1'],
    }],
  };
  assert.deepEqual(T.edits.remove(modelMsg, modelMsg.views[0], ['c1'], false), {
    commands: [{ op: 'hide', id: 'm1', view: 'v' }, { op: 'delete', id: 'c1' }],
    say: 'Deleted connector "A–B"; hid 1 message: "hi()"',
  });
  assert.deepEqual(T.edits.remove(modelMsg, modelMsg.views[0], ['c1'], true), {
    commands: [{ op: 'delete', id: 'c1' }, { op: 'delete', id: 'm1' }],
    say: 'Deleted connector "A–B" and its 1 message: "hi()"',
  });

  // 4. Cascade when deleting lifeline taking view-own connector, and mixed lifeline + view-own connector
  assert.deepEqual(T.edits.remove(oneMsg, oneMsg.views[0], ['a'], true), {
    commands: [{ op: 'delete', id: 'a' }],
    say: 'Deleted lifeline "A", its 1 connector ("A–B") and its 1 message: "hi()"',
  });
  assert.deepEqual(T.edits.remove(oneMsg, oneMsg.views[0], ['a', 'c1'], false), {
    commands: [{ op: 'hide', id: 'a', view: 'v' }, { op: 'delete', id: 'c1' }, { op: 'delete', id: 'm1' }],
    say: 'Deleted connector "A–B" and its 1 message: "hi()"; hid lifeline "A"',
  });

  // 5. typedEditor status line and CLI remove emit the summary
  const statuses = [];
  const ed = typedEditor({
    root: { addEventListener() {} }, stage: { addEventListener() {} }, can: () => true, say() {},
    status: s => statuses.push(s), emit() {}, view: () => 'v', model: () => oneMsg, picked: () => [], sel: () => null,
    geo: () => layout(oneMsg, 'v'), cam: () => null, focus() {}, touch() {},
  });
  ed.remove(false, ['c1']);
  ed.remove(true, ['c1']);
  assert.deepEqual(statuses, [
    'Deleted connector "A–B" and its 1 message: "hi()"',
    'Deleted connector "A–B" and its 1 message: "hi()"',
  ]);
  for (const fromModel of [false, true]) {
    const cli = runEditCliComm(oneMsg, [{ tool: 'remove', view: 'v', ids: ['c1'], from_model: fromModel }]);
    assert.deepEqual(cli.steps[0].said, ['Deleted connector "A–B" and its 1 message: "hi()"']);
    assert.deepEqual(errors(cli.model), []);
  }
});

test('audit 90 [5]: commRemove handles multi-view Shift+Delete carried() closures and hides before deletes', () => {
  const T = diagramOf({ diagram: 'uml.communication' });

  // 1. Two views carry model call m1 and transitive replies m2 -> m3 across separate connectors
  const multi = {
    schemaVersion: 2,
    nodes: [
      { id: 'A', type: 'uml.Lifeline', label: 'Client' },
      { id: 'B', type: 'uml.Lifeline', label: 'Server' },
      { id: 'C', type: 'uml.Lifeline', label: 'DB' },
    ],
    edges: [
      { id: 'm1', type: 'uml.Message', from: 'A', to: 'B', label: 'req', props: { sort: 'call' } },
      { id: 'm2', type: 'uml.Message', from: 'B', to: 'A', label: 'res', props: { sort: 'reply', replyTo: 'm1' } },
      { id: 'm3', type: 'uml.Message', from: 'A', to: 'B', label: 'ack', props: { sort: 'reply', replyTo: 'm2' } },
      { id: 'mKeep', type: 'uml.Message', from: 'A', to: 'B', label: 'ping', props: { sort: 'async' } },
    ],
    views: [
      { id: 'cv1', diagram: 'uml.communication', nodeIds: ['A', 'B', 'C'], edges: [{ id: 'c1', type: 'uml.Connector', from: 'A', to: 'B' }, 'm1', 'm2', 'm3', 'mKeep'] },
      { id: 'cv2', diagram: 'uml.communication', nodeIds: ['A', 'B', 'C'], edges: [{ id: 'c2', type: 'uml.Connector', from: 'A', to: 'B' }, { id: 'c23', type: 'uml.Connector', from: 'B', to: 'C' }, 'm1', 'm2', 'm3', 'mKeep'] },
    ],
  };

  for (const ids of [['m1', 'c1'], ['c1', 'm1']]) {
    const res = T.edits.remove(multi, multi.views[0], ids, true);
    const cmds = res.commands || res;
    assert.equal(res.error, undefined, `Shift+Delete ${ids.join(',')}`);
    const firstDel = cmds.findIndex(c => c.op === 'delete');
    const lastHide = cmds.findLastIndex(c => c.op === 'hide');
    assert.ok(lastHide !== -1 && lastHide < firstDel, `hide before delete for ${ids.join(',')}: ${JSON.stringify(cmds)}`);
    assert.deepEqual(cmds.filter(c => c.op === 'hide'), [{ op: 'hide', id: 'mKeep', view: 'cv1' }]);
    const next = apply(multi, cmds);
    assert.deepEqual(errors(next), []);
    assert.deepEqual(next.edges.map(e => e.id), ['mKeep']);
  }

  // Lifeline + connector selection skips all cascaded messages (no spurious hide) and validates via CLI & typedEditor
  const rLife = T.edits.remove(multi, multi.views[0], ['A', 'c1'], true);
  assert.equal(rLife.error, undefined);
  assert.deepEqual(rLife.commands, [{ op: 'delete', id: 'A' }, { op: 'delete', id: 'c1' }]);
  assert.deepEqual(errors(apply(multi, rLife.commands)), []);

  // Multi-view lifeline deletion also accounts for sibling view-own node filtering in carried()
  const multiOwnSib = structuredClone(multi);
  multiOwnSib.views[1].edges.push({ id: 'mSib', type: 'uml.Message', from: 'A', to: 'B', label: 'sib', props: { sort: 'async' } });
  const rSib = T.edits.remove(multiOwnSib, multiOwnSib.views[0], ['B', 'c1'], true);
  assert.equal(rSib.error, undefined);
  assert.deepEqual(rSib.commands, [{ op: 'delete', id: 'B' }, { op: 'delete', id: 'c1' }]);
  assert.deepEqual(errors(apply(multiOwnSib, rSib.commands)), []);

  const cliMulti = runEditCliComm(multi, [{ tool: 'remove', view: 'cv1', ids: ['m1', 'c1'], from_model: true }]);
  assert.equal(cliMulti.error, undefined, cliMulti.error);
  assert.deepEqual(errors(cliMulti.model), []);

  let edCmds = null;
  const edMulti = typedEditor({
    root: { addEventListener() {} }, stage: { addEventListener() {} }, can: () => true, say() {}, status() {},
    emit: c => { edCmds = c; }, view: () => 'cv1', model: () => multi, picked: () => [], sel: () => null,
    geo: () => layout(multi, 'cv1'), cam: () => null, focus() {}, touch() {},
  });
  edMulti.remove(true, ['m1', 'c1']);
  assert.ok(Array.isArray(edCmds) && edCmds.length);
  assert.deepEqual(errors(apply(multi, edCmds)), []);

  // 2. Single-view Delete (fromModel=false): inline call with model reply & view-own lifeline with model message + unrelated hide
  const single = {
    schemaVersion: 2,
    nodes: [
      { id: 'A', type: 'uml.Lifeline', label: 'A' },
      { id: 'C', type: 'uml.Lifeline', label: 'C' },
    ],
    edges: [
      { id: 'cAC', type: 'uml.Connector', from: 'A', to: 'C' },
      { id: 'mKeep', type: 'uml.Message', from: 'A', to: 'C', label: 'keep', props: { sort: 'async' } },
      { id: 'mRep1', type: 'uml.Message', from: 'vB', to: 'A', label: 'rep1', props: { sort: 'reply', replyTo: 'mCall' } },
      { id: 'mRep2', type: 'uml.Message', from: 'A', to: 'vB', label: 'rep2', props: { sort: 'reply', replyTo: 'mRep1' } },
    ],
    views: [{
      id: 'cv', diagram: 'uml.communication', nodeIds: ['A', 'vB', 'C'],
      nodes: [{ id: 'vB', type: 'uml.Lifeline', label: 'vB' }],
      edges: [
        { id: 'c1', type: 'uml.Connector', from: 'A', to: 'vB' },
        'cAC',
        { id: 'mCall', type: 'uml.Message', from: 'A', to: 'vB', label: 'call', props: { sort: 'call' } },
        'mRep1', 'mRep2', 'mKeep',
      ],
    }],
  };

  // Deleting inline call cascades mRep1 and mRep2 without emitting hides for them; unrelated mKeep hides before delete
  const rCallKeep = T.edits.remove(single, single.views[0], ['mCall', 'mKeep'], false);
  assert.deepEqual(rCallKeep, [{ op: 'hide', id: 'mKeep', view: 'cv' }, { op: 'delete', id: 'mCall' }]);
  assert.deepEqual(errors(apply(single, rCallKeep)), []);

  // Deleting view-own connector drops mCall and cascades mRep1/mRep2 (never hiding mRep1/mRep2)
  const rConn = T.edits.remove(single, single.views[0], ['c1', 'mKeep'], false);
  assert.deepEqual(rConn.commands, [
    { op: 'hide', id: 'mKeep', view: 'cv' },
    { op: 'delete', id: 'c1' },
    { op: 'delete', id: 'mCall' },
  ]);
  assert.deepEqual(errors(apply(single, rConn.commands)), []);

  // Deleting view-own lifeline + model message + unrelated model message skips cascaded mRep1/mRep2 and hides mKeep first
  const rLifeMix = T.edits.remove(single, single.views[0], ['vB', 'mRep1', 'mKeep'], false);
  assert.equal(rLifeMix.commands[0].op, 'hide');
  assert.equal(rLifeMix.commands[0].id, 'mKeep');
  assert.ok(!rLifeMix.commands.some(c => c.op === 'hide' && (c.id === 'mRep1' || c.id === 'mRep2')));
  assert.deepEqual(errors(apply(single, rLifeMix.commands)), []);

  const cliSingle = runEditCliComm(single, [{ tool: 'remove', view: 'cv', ids: ['vB', 'mRep1'], from_model: false }]);
  assert.equal(cliSingle.error, undefined, cliSingle.error);
  assert.deepEqual(errors(cliSingle.model), []);
});

test('audit 92 [8]: commRemove() preserves carried messages on Delete (fromModel=false) when a parallel connector remains on the view', () => {
  const T = diagramOf({ diagram: 'uml.communication' });

  // Case A: inline k1 + inline m1/m2 (call + reply) alongside remaining model k2
  const modelInline = {
    schemaVersion: 2,
    nodes: [
      { id: 'a', type: 'uml.Lifeline', label: 'A' },
      { id: 'b', type: 'uml.Lifeline', label: 'B' },
    ],
    edges: [{ id: 'k2', type: 'uml.Connector', from: 'b', to: 'a' }],
    views: [{
      id: 'v',
      diagram: 'uml.communication',
      nodeIds: ['a', 'b'],
      edges: [
        { id: 'k1', type: 'uml.Connector', from: 'a', to: 'b' },
        'k2',
        { id: 'm1', type: 'uml.Message', from: 'a', to: 'b', label: 'ping()', props: { sort: 'call' } },
        { id: 'm2', type: 'uml.Message', from: 'b', to: 'a', label: 'pong', props: { sort: 'reply', replyTo: 'm1' } },
      ],
    }],
  };
  assert.deepEqual(validate(modelInline), []);
  for (const fromModel of [false, true]) {
    const cmds = T.edits.remove(modelInline, modelInline.views[0], ['k1'], fromModel);
    assert.deepEqual(cmds, [{ op: 'delete', id: 'k1' }], `inline fromModel=${fromModel}`);
    const next = apply(modelInline, cmds);
    assert.deepEqual(errors(next), []);
    assert.deepEqual(next.views[0].edges.map(x => (typeof x === 'string' ? x : x.id)), ['k2', 'm1', 'm2']);
    assert.deepEqual(layout(next, 'v').edges.find(e => e.id === 'k2').stack, ['m1', 'm2']);
  }

  let edCmds = null;
  const ed = typedEditor({
    root: { addEventListener() {} }, stage: { addEventListener() {} }, can: () => true, say() {}, status() {},
    emit: c => { edCmds = c; }, view: () => 'v', model: () => modelInline, picked: () => [], sel: () => null,
    geo: () => layout(modelInline, 'v'), cam: () => null, focus() {}, touch() {},
  });
  ed.remove(false, ['k1']);
  assert.deepEqual(edCmds, [{ op: 'delete', id: 'k1' }]);
  const cliInline = runEditCliComm(modelInline, [{ tool: 'remove', view: 'v', ids: ['k1'], from_model: false }]);
  assert.equal(cliInline.error, undefined, cliInline.error);
  assert.deepEqual(cliInline.commands, [{ op: 'delete', id: 'k1' }]);
  assert.deepEqual(cliInline.model.views[0].edges.map(x => (typeof x === 'string' ? x : x.id)), ['k2', 'm1', 'm2']);
  assert.deepEqual(errors(cliInline.model), []);

  // Case B: model k1, k2 and model m1/m2; Delete hides only k1 and keeps m1/m2 on k2
  const modelShared = {
    schemaVersion: 2,
    nodes: [
      { id: 'a', type: 'uml.Lifeline', label: 'A' },
      { id: 'b', type: 'uml.Lifeline', label: 'B' },
    ],
    edges: [
      { id: 'k1', type: 'uml.Connector', from: 'a', to: 'b' },
      { id: 'k2', type: 'uml.Connector', from: 'b', to: 'a' },
      { id: 'm1', type: 'uml.Message', from: 'a', to: 'b', label: 'ping()', props: { sort: 'call' } },
      { id: 'm2', type: 'uml.Message', from: 'b', to: 'a', label: 'pong', props: { sort: 'reply', replyTo: 'm1' } },
    ],
    views: [{ id: 'v', diagram: 'uml.communication', nodeIds: ['a', 'b'], edges: ['k1', 'k2', 'm1', 'm2'] }],
  };
  assert.deepEqual(validate(modelShared), []);
  const sharedHide = T.edits.remove(modelShared, modelShared.views[0], ['k1'], false);
  assert.deepEqual(sharedHide, [{ op: 'hide', id: 'k1', view: 'v' }]);
  assert.deepEqual(apply(modelShared, sharedHide).views[0].edges, ['k2', 'm1', 'm2']);
  assert.deepEqual(T.edits.remove(modelShared, modelShared.views[0], ['k1'], true), [{ op: 'delete', id: 'k1' }]);

  // Case C: model k1, k2 with inline view.edges m1 (no spurious delete of inline m1)
  const modelConsInlineMsg = {
    schemaVersion: 2,
    nodes: [
      { id: 'a', type: 'uml.Lifeline', label: 'A' },
      { id: 'b', type: 'uml.Lifeline', label: 'B' },
    ],
    edges: [
      { id: 'k1', type: 'uml.Connector', from: 'a', to: 'b' },
      { id: 'k2', type: 'uml.Connector', from: 'b', to: 'a' },
    ],
    views: [{
      id: 'v',
      diagram: 'uml.communication',
      nodeIds: ['a', 'b'],
      edges: ['k1', 'k2', { id: 'm1', type: 'uml.Message', from: 'a', to: 'b', label: 'ping()', props: { sort: 'call' } }],
    }],
  };
  assert.deepEqual(validate(modelConsInlineMsg), []);
  assert.deepEqual(T.edits.remove(modelConsInlineMsg, modelConsInlineMsg.views[0], ['k1'], false), [{ op: 'hide', id: 'k1', view: 'v' }]);

  // Case D: removing both parallel connectors takes carried messages; removing one explicitly selected message removes only that message
  const bothInline = T.edits.remove(modelInline, modelInline.views[0], ['k1', 'k2'], false);
  assert.deepEqual(bothInline.commands, [{ op: 'hide', id: 'k2', view: 'v' }, { op: 'delete', id: 'k1' }, { op: 'delete', id: 'm1' }, { op: 'delete', id: 'm2' }]);
  assert.deepEqual(errors(apply(modelInline, bothInline.commands)), []);
  const bothShared = T.edits.remove(modelShared, modelShared.views[0], ['k1', 'k2'], false);
  assert.deepEqual(bothShared.commands, [
    { op: 'hide', id: 'k1', view: 'v' },
    { op: 'hide', id: 'k2', view: 'v' },
    { op: 'hide', id: 'm1', view: 'v' },
    { op: 'hide', id: 'm2', view: 'v' },
  ]);
  assert.deepEqual(errors(apply(modelShared, bothShared.commands)), []);
  assert.deepEqual(T.edits.remove(modelInline, modelInline.views[0], ['k1', 'm1'], false), {
    commands: [{ op: 'delete', id: 'k1' }, { op: 'delete', id: 'm1' }],
    say: 'Deleted connector "A–B" and its 1 message: "pong"',
  });
  assert.deepEqual(T.edits.remove(modelInline, modelInline.views[0], ['k1', 'm2'], false), [
    { op: 'delete', id: 'k1' },
    { op: 'delete', id: 'm2' },
  ]);

  // Case E: removing lifeline + connector drops carrier check for that lifeline and hides/deletes cleanly
  const withLife = T.edits.remove(modelInline, modelInline.views[0], ['a', 'k1'], false);
  assert.equal(withLife.commands[0].op, 'hide');
  assert.equal(withLife.commands[0].id, 'a');
  assert.deepEqual(errors(apply(modelInline, withLife.commands)), []);

  // Case F: parallel self-connectors keep self-messages on remaining self-connector
  const selfParallel = {
    schemaVersion: 2,
    nodes: [{ id: 'a', type: 'uml.Lifeline', label: 'A' }],
    edges: [
      { id: 's2', type: 'uml.Connector', from: 'a', to: 'a' },
    ],
    views: [{
      id: 'v',
      diagram: 'uml.communication',
      nodeIds: ['a'],
      edges: [
        { id: 's1', type: 'uml.Connector', from: 'a', to: 'a' },
        's2',
        { id: 'ms', type: 'uml.Message', from: 'a', to: 'a', label: 'tick()', props: { sort: 'async' } },
      ],
    }],
  };
  assert.deepEqual(validate(selfParallel), []);
  assert.deepEqual(T.edits.remove(selfParallel, selfParallel.views[0], ['s1'], false), [{ op: 'delete', id: 's1' }]);

  // Case G: two views (v1 has c only, v2 has c + c2): Delete c hides m in v1 but keeps m on c2 in v2
  const multiView = {
    schemaVersion: 2,
    nodes: [{ id: 'a', type: 'uml.Lifeline', label: 'A' }, { id: 'b', type: 'uml.Lifeline', label: 'B' }],
    edges: [
      { id: 'c', type: 'uml.Connector', from: 'a', to: 'b' },
      { id: 'c2', type: 'uml.Connector', from: 'b', to: 'a' },
      { id: 'm', type: 'uml.Message', from: 'a', to: 'b', label: 'go()', props: { sort: 'async' } },
    ],
    views: [
      { id: 'v1', diagram: 'uml.communication', nodeIds: ['a', 'b'], edges: ['c', 'm'] },
      { id: 'v2', diagram: 'uml.communication', nodeIds: ['a', 'b'], edges: ['c', 'c2', 'm'] },
    ],
  };
  assert.deepEqual(validate(multiView), []);
  assert.deepEqual(T.edits.remove(multiView, multiView.views[0], ['c'], false).commands, [
    { op: 'hide', id: 'c', view: 'v1' },
    { op: 'hide', id: 'm', view: 'v1' },
  ]);
  assert.deepEqual(T.edits.remove(multiView, multiView.views[1], ['c'], false), [{ op: 'hide', id: 'c', view: 'v2' }]);
});

test('audit 93 [6]: cmFreshId and commConnect strip multi-arrow prefixes when target lifeline id starts with ">"', () => {
  const T = diagramOf({ diagram: 'uml.communication' });
  const mk = (from, to, extraEdges = []) => ({
    schemaVersion: 2,
    nodes: [
      { id: from, type: 'uml.Lifeline', label: 'A' },
      ...(from === to ? [] : [{ id: to, type: 'uml.Lifeline', label: 'B' }]),
    ],
    edges: extraEdges,
    views: [{
      id: 'v1',
      diagram: 'uml.communication',
      nodeIds: from === to ? [from] : [from, to],
      edges: extraEdges.map(e => e.id),
    }],
  });

  // 1. Connector between 'a' and '>>b' / '>>>b' / '>b', and 'a-' to '>>b', '>a' to '>>b', self '>>a'
  for (const [from, to, wantId] of [
    ['a', '>>b', 'a-b'],
    ['a', '>>>b', 'a-b'],
    ['a', '>b', 'a-b'],
    ['a-', '>>b', 'a--b'],
    ['>a', '>>b', '>a-b'],
    ['>>a', '>>a', '>>a-self'],
  ]) {
    const m = mk(from, to);
    assert.deepEqual(validate(m), [], `${from} -> ${to} input valid`);
    const cmds = commConnect(m, m.views[0], from, to, null, { type: 'uml.Connector' });
    assert.ok(Array.isArray(cmds), JSON.stringify(cmds));
    assert.equal(cmds[0].element.id, wantId);
    assert.equal(cmds[0].element.id.includes('->'), false);
    const next = apply(m, cmds);
    assert.deepEqual(errors(next), []);
    assert.equal(layout(next, 'v1').edges[0].id, wantId);
  }

  // 2. Collision when 'a-b' already exists falls back to 'a-b-2' without '->'
  {
    const m = mk('a', '>>b', [{ id: 'a-b', type: 'uml.Connector', from: 'a', to: 'a' }]);
    const cmds = T.edits.connect(m, m.views[0], 'a', '>>b', null, { type: 'uml.Connector' });
    assert.equal(cmds[0].element.id, 'a-b-2');
    assert.deepEqual(errors(apply(m, cmds)), []);
  }

  // 3. Message Call without existing connector creates both message and arrow-free connector
  {
    const m = mk('a', '>>b');
    const cmds = commConnect(m, m.views[0], 'a', '>>b', null, { type: 'uml.Message', props: { sort: 'call' } });
    assert.ok(Array.isArray(cmds) && cmds.length === 2, JSON.stringify(cmds));
    assert.deepEqual(cmds.map(c => c.element.id), ['m1', 'a-b']);
    assert.deepEqual(errors(apply(m, cmds)), []);
  }

  // 4. CLI connect for Connector and Call onto '>>b' and '>>>b'
  for (const to of ['>>b', '>>>b']) {
    const m = mk('a', to);
    const cliConn = runEditCliComm(m, [{ tool: 'connect', view: 'v1', from: 'a', to, type: 'Connector' }]);
    assert.equal(cliConn.error, undefined, cliConn.error);
    assert.equal(cliConn.model.edges[0].id, 'a-b');
    assert.deepEqual(errors(cliConn.model), []);

    const cliCall = runEditCliComm(m, [{ tool: 'connect', view: 'v1', from: 'a', to, type: 'Call', label: 'go()' }]);
    assert.equal(cliCall.error, undefined, cliCall.error);
    assert.deepEqual(cliCall.model.edges.map(e => e.id).sort(), ['a-b', 'm1']);
    assert.deepEqual(errors(cliCall.model), []);
  }
});

test('audit 95 [6]: multi-view validate() scales linearly across uml.communication views and invalidates on in-place edits (timed)', () => {
  const build = V => {
    const nodes = [], edges = [], views = [];
    for (let i = 0; i < V; i++) {
      nodes.push({ id: `a_${i}`, type: 'uml.Lifeline', label: `A${i}` }, { id: `b_${i}`, type: 'uml.Lifeline', label: `B${i}` });
      edges.push(
        { id: `con_${i}`, type: 'uml.Connector', from: `a_${i}`, to: `b_${i}` },
        { id: `m1_${i}`, type: 'uml.Message', from: `a_${i}`, to: `b_${i}`, label: 'req', props: { sort: 'call' } },
        { id: `m2_${i}`, type: 'uml.Message', from: `b_${i}`, to: `a_${i}`, label: 'ack', props: { sort: 'reply', replyTo: `m1_${i}` } },
      );
      views.push({ id: `v_${i}`, diagram: 'uml.communication', nodeIds: [`a_${i}`, `b_${i}`], edges: [`con_${i}`, `m1_${i}`, `m2_${i}`] });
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
  assert.ok(ratio < 8, `uml.communication validate() 4x ratio ${ratio.toFixed(2)} (${dq.toFixed(2)}ms -> ${df.toFixed(2)}ms) exceeded linear budget`);

  qM.edges[1].parent = 'box_bad';
  assert.ok(validate(qM).some(p => p.rule === 'communication-kinds' && p.ids.includes('m1_0')));
});
