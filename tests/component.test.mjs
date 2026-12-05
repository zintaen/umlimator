// The component diagram, uml.component (work package 5.4, notes/stage-5.md §10.1): the type's definition, docs/diagrams/
// examples/05-component.json drawn (its own ranking, boxes, ports on borders, delegations inward, ball and socket), laid out
// clean right and down, line ends on their ports' squares, every port a node of its own (decision 22), a memo's picture the
// same as a fresh one; accessible names, reading order, describe(), the legend, the PDF's rows and words; the validators;
// the editing hooks; a 30-step session saved and reopened; the common edit's time. tests/component.html draws it in a
// browser and edits it by pointer and keyboard. Imports src/ to reach the internals; lib/umlimator-all.js holds the same code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { diagramOf } from '../src/core/registry.js';
import { apply } from '../src/core/apply.js';
import { diff } from '../src/map/diff.js';
import { history } from '../src/core/history.js';
import '../src/map/typed.js';
import { layout, check } from '../src/map/api.js';
import { mapContext } from '../src/map/context.js';
import { validate } from '../src/map/validate.js';
import { describe } from '../src/map/insight.js';
import { tablesOf } from '../src/page/print.js';
import { svgOf } from '../src/draw/svg.js';
import { SHAPE, drawnPts } from '../src/draw/shapes.js';
import '../src/uml/component.js';

const CM = JSON.parse(readFileSync(new URL('../examples/bookshop-components.json', import.meta.url)));
const T = diagramOf({ diagram: 'uml.component' }), V = 'components';
const withDir = (m, direction) => { const c = structuredClone(m); c.views[0].direction = direction; return c; };
const inside = (p, r, m = 0) => p[0] >= r.x - m && p[0] <= r.x + r.w + m && p[1] >= r.y - m && p[1] <= r.y + r.h + m;
const ports = g => Object.values(g.byId).filter(n => n.shape === 'port');
const ownerOf = (g, id) => g.byId[id] || g.families.find(f => f.id === id);
const unid = s => s.replace(/\bg\d+-/g, 'g-');
const E = (id, type, from, to, props) => ({ id, type: 'uml.' + type, from, to, ...(props ? { props } : {}) });

test('the definition: uml.component is registered with its palette, its eight lines, its properties, its own ranking and its hooks', () => {
  assert.equal(T.name, 'uml.component');
  assert.deepEqual(T.elements.map(e => e.label), ['Component', 'Interface', 'Artifact', 'Package', 'Port', 'Comment']);
  assert.deepEqual(T.lines.map(e => [e.label, e.type, e.props && e.props.kind]), [['Realization', 'uml.InterfaceRealization', undefined], ['Component realization', 'uml.ComponentRealization', undefined],
    ['Usage', 'uml.Usage', undefined], ['Assembly', 'uml.Connector', 'assembly'], ['Delegation', 'uml.Connector', 'delegation'], ['Dependency', 'uml.Dependency', undefined],
    ['Manifestation', 'uml.Manifestation', undefined], ['Comment link', 'uml.CommentLink', undefined]]);
  assert.deepEqual(T.props['uml.Port'].map(f => f.key), ['valueType', 'stereotypes']);
  assert.deepEqual(T.props['uml.Connector'][0], { key: 'kind', label: 'Kind', kind: 'enum', options: ['assembly', 'delegation'] });
  assert.equal(T.layout.rank, false, 'the type ranks the view: the host passes the pins');
  for (const k of ['layout', 'validate', 'describe', 'boxes', 'owners', 'word', 'rows']) assert.equal(typeof T[k], 'function', k);
  assert.deepEqual(Object.keys(T.edits).sort(), ['add', 'connect', 'field', 'key', 'member', 'moveTo', 'owner', 'remove', 'rename']); // owner: a move that breaks a connector (audit 76); field: Name clash guard (audit 86)
  assert.deepEqual(Object.keys(T.rules).sort(), ['assembly-ends', 'ball-interface', 'component-owner', 'component-realization-ends', 'delegation-ends', 'line-inside', 'manifest-ends', 'multiplicity', 'own-boxes', 'port-owner', 'present-values', 'provided-ends', 'required-ends', 'comment-link'].sort());
  assert.deepEqual(['uml.Component', 'uml.Interface', 'uml.Artifact'].map(t => T.member.holds({ type: t })), [true, true, false]);
});

for (const direction of ['right', 'down']) test(`05-component.json (${direction}) lays out clean: boxes, ports on their owners' borders, every port line ending on its square`, () => {
  const m = withDir(CM, direction), g = layout(m, V);
  assert.deepEqual(validate(m), []);
  assert.deepEqual(check(m, V), [], 'no overlap (a port is not its owner\'s), no crossing, no line through a node');
  assert.deepEqual(g.stats, { grid: 10 });
  assert.deepEqual(g.families.map(f => [f.id, f.shape]), [['shop-api', 'component']]);
  assert.ok(g.byId['checkout-component'].x - g.families[0].x >= 48 - .01, 'a box with ports has 48 px of padding');
  assert.deepEqual(['storefront-component', 'accounts-component', 'order-worker', 'i-orders', 'i-sign-in', 'shop-api-jar'].map(id => g.byId[id].shape), ['component', 'component', 'component', 'ball', 'classifier', 'artifact']);
  // every port is a node of the picture, on a node as on a box, carrying its owner, which the check passes (decision 22)
  assert.deepEqual(g.nodes.filter(n => n.shape === 'port').map(n => [n.id, n.owner]), [['shop-api.orders', 'shop-api'], ['shop-api.payments', 'shop-api'], ['checkout-component.orders', 'checkout-component'], ['checkout-component.payments', 'checkout-component'], ['payment-provider-component.charges', 'payment-provider-component']]);
  const ps = ports(g); assert.equal(ps.length, 5);
  ps.forEach(p => { const o = ownerOf(g, p.owner), v = p.side === 'L' || p.side === 'R', b = p.side === 'L' ? o.x : p.side === 'R' ? o.x + o.w : p.side === 'T' ? o.y : o.y + o.h;
    assert.ok(Math.abs((v ? p.x : p.y) + 6 - b) < .01, `${p.id} centred on ${o.id}'s border`); });
  // every line from or to a port ends on the square's face within 1 px; a delegation enters its box only at the port
  const sq = Object.fromEntries(ps.map(p => [p.id, p]));
  g.edges.forEach(e => [[e.fromPort, e.pts[0]], [e.toPort, e.pts.at(-1)]].forEach(([id, pt]) => { if (id) assert.ok(inside(pt, sq[id], 1), `${e.id} ends on ${id}: ${pt}`); }));
  assert.deepEqual(g.edges.filter(e => e.inner).map(e => [e.id, e.inner]), [['orders-to-checkout', 'from'], ['checkout-payments-out', 'to']]);
  // each delegation runs straight in: its two ports on one side; the ball's lines end on its circle (radius 8), right on its
  // left and right, laid out down the stem above it and the socket beside it, so neither crosses the name under it
  for (const [a, b] of [['shop-api.orders', 'checkout-component.orders'], ['shop-api.payments', 'checkout-component.payments']]) assert.equal(sq[a].side, sq[b].side);
  const ball = g.byId['i-orders'];
  g.edges.filter(e => e.to === 'i-orders').forEach(e => { const [x, y] = drawnPts(e, n => (n && SHAPE[n.shape] ? { ...n, S: SHAPE[n.shape] } : null)).at(-1); // slid onto the circle, as drawn
    assert.ok(Math.abs(Math.hypot(x - ball.x - ball.w / 2, y - ball.y - 8) - 8) < 1 && y < ball.y + 16, `${e.id} ends on the ball's circle: ${x}, ${y}`); });
  assert.deepEqual(g.edges.filter(e => e.to === 'i-orders').map(e => e.toSide), direction === 'down' ? ['left', 'top'] : ['left', 'right'], 'as laid out: down, the stem above and the socket on the left');
  assert.deepEqual(g.edges.filter(e => e.to === 'i-orders').map(e => [e.id, e.end.to, !!e.end.dashed]), [['api-provides-orders', 'none', false], ['storefront-requires-orders', 'socket', false]], 'stem and socket');
});

// a node's group in the markup, from its opening tag to the </g> that closes it
const groupOf = (s, id) => { const i = s.indexOf(`data-id="${id}"`), a = s.lastIndexOf('<g', i), re = /<g[\s>]|<\/g>/g; re.lastIndex = a;
  for (let d = 0, m; (m = re.exec(s));) if ((d += m[0] === '</g>' ? -1 : 1) === 0) return s.slice(a, re.lastIndex); return null; };
test('drawn: each port a group of its own, after its owner\'s and outside it, so selecting the owner marks none of its ports (decision 22), with names; markup laid out from a memo is a fresh layout\'s, and drawing leaves the memo as it was', () => {
  const s = svgOf(layout(CM, V));
  assert.match(s, /<g class="node port" data-id="checkout-component.orders"[^>]*aria-label="Port orders of Checkout"/);
  for (const [o, p] of [['checkout-component', 'checkout-component.orders'], ['checkout-component', 'checkout-component.payments'], ['payment-provider-component', 'payment-provider-component.charges']]) {
    const own = groupOf(s, o); assert.ok(own && own.startsWith('<g class="node component"'), o); assert.ok(!own.includes(`data-id="${p}"`), `${p} is not drawn in ${o}'s group`);
    assert.ok(s.indexOf(`data-id="${p}"`) > s.indexOf(own) + own.length, `${p} after ${o}`); }
  assert.match(s, /class="port-name"[^>]*>charges</);
  assert.match(s, /marker-end="url\(#[^)]*-socket-/);
  const memos = {}, draw = m => unid(mapContext(m, { memos }).buildView(V).markup), a = draw(CM), was = JSON.stringify(memos[V].g.edges.map(e => e.pts));
  assert.equal(draw(structuredClone(CM)), a); assert.equal(memos[V].runs, 1);
  assert.equal(unid(mapContext(CM).buildView(V).markup), a);
  assert.equal(JSON.stringify(memos[V].g.edges.map(e => e.pts)), was);
});

test('names, reading order, describe(), the legend, and the PDF\'s words and rows', () => {
  const g = layout(CM, V), by = g.byId;
  assert.equal(g.families[0].aria, 'Component Shop API, 2 ports, holding 1 component');
  assert.equal(by['shop-api.orders'].aria, 'Port orders of Shop API, provides Orders');
  assert.equal(by['i-orders'].aria, 'Interface Orders, as a ball, provided by Shop API, required by Storefront');
  assert.equal(by['shop-api-jar'].aria, 'Artifact shop-api.jar, manifests Shop API');
  assert.equal(g.edges.find(e => e.id === 'orders-to-checkout').aria, 'Delegation from orders of Shop API to orders of Checkout');
  assert.deepEqual(g.order.slice(0, 7), ['storefront-component', 'shop-api', 'shop-api.orders', 'shop-api.payments', 'checkout-component', 'checkout-component.orders', 'checkout-component.payments']);
  assert.equal(g.order.length, 9 + 5 + 10);
  const d = describe(CM, V).split('\n');
  assert.equal(d[0], 'Bookshop components: a component diagram of 9 elements and 10 lines.');
  assert.equal(d.length, 1 + 9 + 5 + 10);
  assert.equal(d.at(-3), 'Assembly from payments of Shop API to charges of Payment provider.');
  const legend = g.legend.map(x => x.match(/<b>([^<]*)/)[1]);
  assert.deepEqual(legend, ['Realization', 'Usage', 'Realization', 'Usage', 'Assembly', 'Delegation', 'Dependency', 'Manifestation'], 'stem, socket, then the rectangle\'s');
  assert.deepEqual([T.word(CM, 'shop-api'), T.word(CM, 'i-orders'), T.word(CM, 'shop-api.orders')], ['Component', 'Interface', null]);
  // audit 17: its ports alone; its connectors are rows of the Lines table (audit 3 lists a line drawn to a port's owner), not again here
  assert.deepEqual(T.rows(CM, CM.views[0], 'shop-api'), ['orders, provides Orders', 'payments']);
  assert.deepEqual(T.rows(CM, CM.views[0], 'shop-api-jar'), ['manifests Shop API']);
  const typed = structuredClone(CM); typed.nodes[1].members[0].props = { valueType: 'OrderApi' };
  assert.deepEqual(T.rows(typed, typed.views[0], 'shop-api')[0], 'orders : OrderApi, provides Orders');
  // audit 17: a connector from the component itself to another's port is a Lines row, not a member row too
  const own = structuredClone(CM); own.edges.push({ id: 'sf-orders', type: 'uml.Connector', from: 'storefront-component', to: 'shop-api.orders', label: 'calls', props: { kind: 'assembly' } });
  assert.deepEqual(T.rows(own, own.views[0], 'storefront-component'), []);
});

test('a class on a component view is drawn as a classifier, with no «component»', () => {
  const m = structuredClone(CM); m.nodes.push({ id: 'k', type: 'uml.Class', label: 'OrderService' }); m.edges.push(E('kr', 'ComponentRealization', 'k', 'accounts-component')); m.views[0].nodeIds.push('k');
  assert.deepEqual(T.validate(m, m.views[0]), []);
  const k = layout(m, V).byId.k; assert.equal(k.shape, 'classifier'); assert.deepEqual(k.stereotypes, []);
});

// what no line reaches: packed by size under the lined columns, so a box and a card beside it never overlap, right and down
const LC = (id, extra) => ({ id, type: 'uml.Component', label: id.toUpperCase(), ...extra });
const VIEWS = {
  'a box of two and a card, no line': [[LC('a'), LC('a1', { parent: 'a' }), LC('a2', { parent: 'a' }), LC('b')], []],
  'a box of three, two cards and a lined pair': [[LC('a'), LC('a1', { parent: 'a' }), LC('a2', { parent: 'a' }), LC('a3', { parent: 'a' }), LC('b'), LC('c'), LC('x'), LC('y')], [E('xy', 'Dependency', 'x', 'y')]],
  'three packages each holding a line, none between them': [['p1', 'p2', 'p3'].flatMap(p => [{ id: p, type: 'uml.Package', label: p }, LC(p + 'a', { parent: p }), LC(p + 'b', { parent: p })]), ['p1', 'p2', 'p3'].map(p => E(p + 'd', 'Dependency', p + 'a', p + 'b'))],
  'a ball with one provider and three requirers': [[LC('a'), LC('b'), LC('c'), LC('d'), { id: 'i', type: 'uml.Interface', label: 'Orders' }], [E('r', 'InterfaceRealization', 'a', 'i'), ...['b', 'c', 'd'].map(x => E('u' + x, 'Usage', x, 'i'))]],
};
for (const [name, [nodes, edges]] of Object.entries(VIEWS)) for (const direction of ['right', 'down']) test(`${name} (${direction}) lays out clean`, () => {
  const m = { schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'uml.component', direction, nodeIds: nodes.map(n => n.id), present: { i: { as: 'ball' } } }] };
  assert.deepEqual(check(m, 'v'), []);
  if (!edges.some(e => e.to === 'i')) return;
  // the provider's stem and the requirers' sockets come into the ball from different sides
  const g = layout(m, 'v'), side = id => g.edges.find(e => e.id === id).toSide;
  assert.ok(['ub', 'uc', 'ud'].every(id => side(id) !== side('r')), JSON.stringify(g.edges.map(e => [e.id, e.toSide])));
});

test('pins: a pinned node keeps its place and a node it would cover moves down; present.<port>.side pins a port', () => {
  const m = structuredClone(CM), g0 = layout(m, V); m.views[0].layout = { 'accounts-component': [g0.byId['storefront-component'].col, g0.byId['storefront-component'].row] };
  const g = layout(m, V); assert.deepEqual([g.byId['accounts-component'].col, g.byId['accounts-component'].row], m.views[0].layout['accounts-component']); assert.ok(g.byId['storefront-component'].row > g.byId['accounts-component'].row);
  m.views[0].present['payment-provider-component.charges'] = { side: 'bottom' };
  assert.equal(layout(m, V).byId['payment-provider-component.charges'].side, 'B');
});

// ---- validators, each with a passing and a failing case
const BREAKS = {
  'port-owner': m => { m.nodes.find(n => n.id === 'i-orders').members = [{ id: 'bad', type: 'uml.Port', label: 'x' }]; return ['bad', 'i-orders']; },
  'provided-ends': m => { m.edges.push(E('bad', 'InterfaceRealization', 'shop-api-jar', 'i-orders')); return ['bad', 'shop-api-jar', 'i-orders']; },
  'required-ends': m => { m.edges.push(E('bad', 'Usage', 'storefront-component', 'accounts-component')); return ['bad', 'storefront-component', 'accounts-component']; },
  'ball-interface': m => { m.views[0].present['storefront-component'] = { as: 'ball' }; return ['storefront-component']; },
  'present-values': m => { m.views[0].present['shop-api.orders'] = { side: 'Left' }; return ['shop-api.orders']; }, // audit 47
  'delegation-ends': m => { m.edges.push(E('bad', 'Connector', 'storefront-component', 'accounts-component', { kind: 'delegation' })); return ['bad', 'storefront-component', 'accounts-component']; },
  'assembly-ends': m => { m.edges.push(E('bad', 'Connector', 'shop-api.orders', 'checkout-component.orders', { kind: 'assembly' })); return ['bad', 'shop-api.orders', 'checkout-component.orders']; },
  'manifest-ends': m => { m.edges.push(E('bad', 'Manifestation', 'storefront-component', 'accounts-component')); return ['bad', 'storefront-component']; },
  'component-realization-ends': m => { m.edges.push(E('bad', 'ComponentRealization', 'storefront-component', 'i-orders')); return ['bad', 'storefront-component', 'i-orders']; },
  'component-owner': m => { m.nodes.find(n => n.id === 'accounts-component').parent = 'shop-api-jar'; return ['accounts-component', 'shop-api-jar']; },
};
test('validators: 05-component.json breaks no rule; each rule fails on a model that breaks it, naming its rule and its elements, at its level', () => {
  assert.deepEqual(T.validate(CM, CM.views[0]), []);
  for (const [rule, broke] of Object.entries(BREAKS)) {
    const m = structuredClone(CM), ids = broke(m), got = T.validate(m, m.views[0]).filter(p => p.rule === rule && p.level === (['required-ends', 'ball-interface', 'component-owner', 'present-values'].includes(rule) ? 'warning' : 'error'));
    assert.equal(got.length, 1, `${rule}: ${JSON.stringify(T.validate(m, m.views[0]))}`);
    assert.match(got[0].message, new RegExp('^' + rule + ': '));
    assert.deepEqual([...got[0].ids].sort(), [...ids].sort(), rule);
    assert.ok(validate(m).some(q => q.rule === rule), `${rule}: in validate()`);
  }
  // a view checks what it shows: a broken line between elements it does not show is another view's
  const m = structuredClone(CM); m.nodes.push({ id: 'x', type: 'uml.Component', label: 'X' }, { id: 'y', type: 'uml.Component', label: 'Y' }); m.edges.push(E('xy', 'Connector', 'x', 'y', { kind: 'delegation' }));
  assert.deepEqual(T.validate(m, m.views[0]), []); assert.deepEqual(T.validate(m).map(p => p.rule), ['delegation-ends']);
  // a view that lists its lines checks only those
  const listed = structuredClone(CM); listed.edges.push(E('bad', 'Connector', 'storefront-component', 'accounts-component', { kind: 'delegation' })); listed.views[0].edges = ['api-provides-orders'];
  assert.deepEqual(T.validate(listed, listed.views[0]), []); assert.deepEqual(T.validate(listed).map(p => p.rule), ['delegation-ends']);
  const rules = edit => { const k = structuredClone(CM); edit(k); return T.validate(k, k.views[0]).map(p => p.rule); };
  // a connector with no kind is drawn as an assembly and checked as one
  assert.deepEqual(rules(k => k.edges.push(E('bad', 'Connector', 'shop-api.orders', 'checkout-component.payments'))), ['assembly-ends']);
  assert.deepEqual(rules(k => k.edges.push(E('bad', 'Connector', 'storefront-component', 'i-orders'))), ['assembly-ends']);
  // a delegation from a box with no port at its end is not drawn, so it is flagged
  assert.deepEqual(rules(k => k.edges.push(E('bad', 'Connector', 'shop-api', 'checkout-component', { kind: 'delegation' }))), ['delegation-ends']);
  // a usage with no to: the host's dangling end alone
  assert.deepEqual(rules(k => k.edges.push({ id: 'bad', type: 'uml.Usage', from: 'storefront-component' })), []);
});

// ---- editing (§12)
test('connect: a connector to something inside the other\'s owner is a delegation, else an assembly; other lines are the default', () => {
  const v = CM.views[0], C = { type: 'uml.Connector', label: 'Assembly', props: { kind: 'assembly' } };
  assert.deepEqual(T.edits.connect(CM, v, 'shop-api.orders', 'checkout-component.orders', null, C), [{ op: 'add', element: { id: 'connector1', type: 'uml.Connector', from: 'shop-api.orders', to: 'checkout-component.orders', props: { kind: 'delegation' } }, view: V }]);
  assert.equal(T.edits.connect(CM, v, 'storefront-component', 'payment-provider-component.charges', null, C)[0].element.props.kind, 'assembly');
  assert.equal(T.edits.connect(CM, v, 'storefront-component', 'i-orders', null, { type: 'uml.Usage' }), null);
  assert.deepEqual(validate(apply(CM, T.edits.connect(CM, v, 'checkout-component.orders', 'shop-api.orders', null, C))), []);
  // refused, not added unseen: an element to itself or its own port, two ports of one element, a box to what it holds by no port
  for (const [a, b, says] of [['storefront-component', 'storefront-component', /two elements/], ['checkout-component.orders', 'checkout-component.payments', /two elements/], ['checkout-component', 'checkout-component.orders', /two elements/], ['shop-api', 'checkout-component', /port of the box/], ['checkout-component', 'shop-api', /port of the box/]])
    assert.match(T.edits.connect(CM, v, a, b, null, C).error, says, `${a} to ${b}`);
  assert.equal(T.edits.connect(CM, v, 'shop-api.orders', 'checkout-component', null, C)[0].element.props.kind, 'delegation', 'a box\'s port to what it holds');
});

test('moveTo: a port\'s side by Alt + an arrow, which names the side, or a drop by a border; its own side nothing, as said; anything else the default', () => {
  const v = CM.views[0], geo = layout(CM, V), side = geo.byId['payment-provider-component.charges'].side;
  assert.equal(side, 'L');
  assert.deepEqual(T.edits.moveTo(CM, v, 'payment-provider-component.charges', { by: [1, 0], geo }), [{ op: 'set', view: V, path: ['present', 'payment-provider-component.charges', 'side'], value: 'right' }]);
  // audit 64: Alt + Down or Up on a left port goes to the bottom or top, as a drag does (it was refused, "along its side")
  assert.deepEqual(T.edits.moveTo(CM, v, 'payment-provider-component.charges', { by: [0, 1], geo }), [{ op: 'set', view: V, path: ['present', 'payment-provider-component.charges', 'side'], value: 'bottom' }]);
  assert.equal(T.edits.moveTo(CM, v, 'payment-provider-component.charges', { by: [0, -1], geo })[0].value, 'top');
  const r = T.edits.moveTo(CM, v, 'payment-provider-component.charges', { by: [-1, 0], geo }); assert.deepEqual(r.commands, []); assert.match(r.say, /left side already: its order along the side follows its lines/);
  const o = geo.byId['payment-provider-component'];
  assert.equal(T.edits.moveTo(CM, v, 'payment-provider-component.charges', { pt: [o.x + o.w / 2, o.y + o.h + 3], geo })[0].value, 'bottom');
  assert.equal(T.edits.moveTo(CM, v, 'storefront-component', { by: [1, 0], geo }), null);
  const m = apply(CM, T.edits.moveTo(CM, v, 'payment-provider-component.charges', { by: [1, 0], geo }));
  assert.equal(layout(m, V).byId['payment-provider-component.charges'].side, 'R');
});

test('add: a port into the selected component (or a port\'s owner), refused with none; an interface as a ball or a rectangle, picked', () => {
  const v = CM.views[0], P = { type: 'uml.Port', label: 'Port' };
  assert.deepEqual(T.edits.add(CM, v, P, 'events', { sel: ['checkout-component'] }), [{ op: 'add', element: { id: 'port1', type: 'uml.Port', label: 'events' }, owner: 'checkout-component' }]);
  assert.equal(T.edits.add(CM, v, P, 'x', { sel: ['checkout-component.orders'] })[0].owner, 'checkout-component');
  assert.ok(T.edits.add(CM, v, P, 'x', { sel: ['i-orders'] }).error);
  const r = T.edits.add(CM, v, { type: 'uml.Interface' }, 'Stock', null);
  assert.deepEqual(r.pick, ['Ball', 'Rectangle']);
  const m = apply(CM, r.then(0)); assert.equal(m.views[0].present.interface1.as, 'ball'); assert.equal(layout(m, V).byId.interface1.shape, 'ball');
  assert.deepEqual(r.then(1), [{ op: 'add', element: { id: 'interface1', type: 'uml.Interface', label: 'Stock' }, view: V }]);
  assert.equal(T.edits.add(CM, v, { type: 'uml.Artifact' }, 'a', null), null);
});

test('member rows: on a component a row is a port, name or name : Type; refused when empty of a name; an interface\'s rows are the class type\'s', () => {
  const v = CM.views[0];
  assert.deepEqual(T.edits.member(CM, v, 'checkout-component', null, 'events : EventApi'), [{ op: 'add', element: { id: 'port1', type: 'uml.Port', label: 'events', props: { valueType: 'EventApi' } }, owner: 'checkout-component' }]);
  assert.deepEqual(T.edits.member(CM, v, 'checkout-component', 'checkout-component.orders', 'requests'), [{ op: 'set', id: 'checkout-component.orders', path: 'label', value: 'requests' }, { op: 'set', id: 'checkout-component.orders', path: 'props.valueType', value: undefined }]);
  assert.ok(T.edits.member(CM, v, 'checkout-component', null, ': Type').error);
  assert.deepEqual(T.edits.member(CM, v, 'checkout-component', null, 'a : Map<K : V>')[0].element, { id: 'port1', type: 'uml.Port', label: 'a', props: { valueType: 'Map<K : V>' } }, 'the type is all after the first colon');
  assert.equal(T.edits.member(CM, v, 'i-orders', null, 'list(): Order'), null, 'the panel\'s own');
  assert.equal(T.member.print({ type: 'uml.Port', label: 'orders', props: { valueType: 'OrderApi' } }), 'orders : OrderApi');
  assert.equal(T.member.add('+ list(): Order').type, 'uml.Operation');
  const m = apply(CM, T.edits.member(CM, v, 'checkout-component', null, 'events : EventApi'));
  assert.equal(layout(m, V).byId.port1.aria, 'Port events : EventApi of Checkout');
});

test('B on an interface: a ball, and back; other keys and elements are the canvas\'s. Delete on a port deletes it from the model, as said', () => {
  const v = CM.views[0];
  assert.deepEqual(T.edits.key(CM, v, ['i-orders'], 'b'), [{ op: 'set', view: V, path: ['present', 'i-orders', 'as'], value: undefined }]);
  assert.deepEqual(T.edits.key(CM, v, ['i-sign-in'], 'B'), [{ op: 'set', view: V, path: ['present', 'i-sign-in', 'as'], value: 'ball' }]);
  assert.equal(T.edits.key(CM, v, ['storefront-component'], 'b'), null); assert.equal(T.edits.key(CM, v, ['i-orders'], 'x'), null);
  assert.equal(layout(apply(CM, T.edits.key(CM, v, ['i-orders'], 'b')), V).byId['i-orders'].shape, 'classifier');
  const r = T.edits.remove(CM, v, ['payment-provider-component.charges'], false);
  assert.deepEqual(r.commands, [{ op: 'delete', id: 'payment-provider-component.charges' }]); assert.match(r.say, /Deleted port charges from the model: a port is not hidden/);
  assert.ok(!apply(CM, r.commands).edges.some(e => e.id === 'api-to-provider'), 'its lines go with it');
  assert.equal(T.edits.remove(CM, v, ['storefront-component'], false), null);
  assert.deepEqual(T.owners(CM, CM.nodes.find(n => n.id === 'checkout-component')).map(o => o.id), ['shop-api'], 'nor out of the API its port delegates to (audit 76)');
  assert.ok(!T.owners(CM, CM.nodes.find(n => n.id === 'storefront-component')).some(o => o.id === 'storefront-component'), 'not itself');
  assert.ok(!T.owners(CM, CM.nodes.find(n => n.id === 'shop-api')).some(o => ['shop-api', 'checkout-component'].includes(o.id)), 'nor what it holds');
  // a selection of a port and more: the port deleted, the rest hidden (Delete) or deleted (Shift + Delete), both said
  const mix = T.edits.remove(CM, v, ['shop-api.orders', 'storefront-component'], false);
  assert.deepEqual(mix.commands, [{ op: 'hide', id: 'storefront-component', view: V }, { op: 'delete', id: 'shop-api.orders' }]); assert.match(mix.say, /^Deleted port orders from the model: a port is not hidden from a view; hid 1 element$/);
  assert.deepEqual(T.edits.remove(CM, v, ['shop-api.orders', 'storefront-component'], true).commands, [{ op: 'delete', id: 'shop-api.orders' }, { op: 'delete', id: 'storefront-component' }]);
  assert.equal(T.owners(CM, CM.edges[0]), null);
});

test('save and reopen (DoD 6): a 30-step session undoes and redoes to byte-identical models, and reopening its saved JSON midway ends where the session does', () => {
  const steps = [];
  for (let i = 0; i < 5; i++) steps.push(
    [{ op: 'add', element: { id: `c${i}`, type: 'uml.Component', label: `Part ${i}` }, view: V }],
    [{ op: 'add', element: { id: `c${i}.p`, type: 'uml.Port', label: 'in' }, owner: `c${i}` }],
    [{ op: 'add', element: E(`a${i}`, 'Connector', `c${i}.p`, 'payment-provider-component.charges', { kind: 'assembly' }), view: V }],
    [{ op: 'set', view: V, path: ['present', `c${i}.p`, 'side'], value: 'right' }],
    [[{ op: 'reparent', id: `c${i}`, parent: 'shop-api' }], [{ op: 'set', view: V, path: ['present', 'i-sign-in', 'as'], value: i % 2 ? undefined : 'ball' }], [{ op: 'set', id: `c${i}.p`, path: 'props.valueType', value: 'Api' }]][i % 3],
    [[{ op: 'hide', id: `c${i}`, view: V }], [{ op: 'delete', id: `c${i}.p` }], [{ op: 'set', id: `c${i}`, path: 'label', value: `Renamed ${i}` }]][i % 3]);
  assert.equal(steps.length, 30);
  const h = history(CM), seen = [JSON.stringify(h.model)];
  for (const s of steps) { h.push(apply(h.model, s)); seen.push(JSON.stringify(h.model)); }
  for (let i = 29; i >= 0; i--) assert.equal(JSON.stringify(h.undo()), seen[i], `undo to ${i}`);
  for (let i = 1; i <= 30; i++) assert.equal(JSON.stringify(h.redo()), seen[i], `redo to ${i}`);
  const reopened = steps.slice(15).reduce((m, s) => apply(m, s), JSON.parse(seen[15]));
  assert.equal(JSON.stringify(reopened), seen[30]);
  const memos = {}, draw = (m, o) => unid(mapContext(m, o).buildView(V).markup);
  let session; for (let i = 1; i <= 30; i++) session = draw(JSON.parse(seen[i]), { memos });
  assert.ok(memos[V].runs > 1);
  assert.equal(session, draw(reopened));
  assert.equal(describe(reopened, V), describe(JSON.parse(seen[30]), V));
});

test('P1 (§14): on 50 elements, 60 lines and 54 ports in boxes three deep, a full layout, a port renamed and a component renamed, laid out and drawn, under CI\'s 1 s (CPU, best of seven) (timed)', () => {
  const nodes = [], edges = [];
  for (let b = 0; b < 4; b++) { nodes.push({ id: `b${b}`, type: 'uml.Component', label: `Box ${b}`, members: [{ id: `b${b}.p`, type: 'uml.Port', label: 'in' }] },
    { id: `b${b}i`, type: 'uml.Component', label: `Inner ${b}`, parent: `b${b}`, members: [{ id: `b${b}i.p`, type: 'uml.Port', label: 'in' }] });
    edges.push(E(`d${b}`, 'Connector', `b${b}.p`, `b${b}i.p`, { kind: 'delegation' })); }
  for (let i = 0; i < 34; i++) nodes.push({ id: `c${i}`, type: 'uml.Component', label: `Component number ${i}`, ...(i < 12 ? { parent: `b${i % 4}i` } : {}),
    members: [{ id: `c${i}.a`, type: 'uml.Port', label: 'provides' }, ...(i % 3 ? [] : [{ id: `c${i}.b`, type: 'uml.Port', label: 'requires' }])] });
  for (let i = 0; i < 8; i++) nodes.push({ id: `i${i}`, type: 'uml.Interface', label: `Api${i}` });
  const ports = nodes.flatMap(n => (n.members || []).map(m => m.id)); assert.equal(nodes.length, 50);
  for (let i = 0; i < 34; i++) edges.push(E(`r${i}`, 'InterfaceRealization', `c${i}.a`, `i${i % 8}`));
  for (let i = 0; i < 22; i++) edges.push(E(`u${i}`, 'Usage', `c${(i * 5 + 3) % 34}`, `i${(i + 3) % 8}`));
  assert.equal(edges.length, 60);
  const M = { schemaVersion: 2, nodes, edges, views: [{ id: 'all', diagram: 'uml.component', nodeIds: nodes.map(n => n.id), present: { i0: { as: 'ball' }, i1: { as: 'ball' } } }] };
  assert.equal(ports.length, 54);
  assert.deepEqual(validate(M).filter(p => p.level === 'error'), []);
  const timed = f => { const c = process.cpuUsage(); f(); const u = process.cpuUsage(c); return (u.user + u.system) / 1000; };
  const memos = {}, draw = m => mapContext(m, { memos }).buildView('all');
  draw(M);
  const runs = [0, 1, 2, 3, 4, 5, 6].map(k => ({ full: timed(() => mapContext(M).buildView('all')),
    port: timed(() => draw(apply(M, [{ op: 'set', id: 'c5.a', path: 'label', value: 'p'.repeat(3 + k) }]))),
    comp: timed(() => draw(apply(M, [{ op: 'set', id: 'c7', path: 'label', value: `Renamed ${'x'.repeat(k)}` }]))) }));
  const best = k => Math.min(...runs.map(r => r[k]));
  for (const k of ['full', 'port', 'comp']) assert.ok(best(k) < 1000, `${k} ${best(k)} ms`);
  console.log(`# P1 target 100 ms: a full layout ${best('full')} ms, a port renamed ${best('port')} ms, a component renamed ${best('comp')} ms`);
});

test('layout() of a chain of 3,000 components joined by assemblies: ranked without recursion (audit 2)', () => {
  const nodes = Array.from({ length: 3000 }, (_, i) => ({ id: 'c' + i, type: 'uml.Component', label: 'C' + i }));
  const edges = nodes.slice(1).map((n, i) => ({ id: 'a' + i, type: 'uml.Connector', from: nodes[i].id, to: n.id, props: { kind: 'assembly' } }));
  const g = layout({ schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'uml.component', nodeIds: nodes.map(n => n.id) }] }, 'v');
  assert.ok(g.byId.c2999.x > g.byId.c0.x);
});

test('a port\'s PDF row is its name and type whole, even when the type holds " of <its component>" (audit 2)', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'c', type: 'uml.Component', label: 'Order', members: [{ id: 'p', type: 'uml.Port', label: 'status', props: { valueType: 'List of Orders' } },
    { id: 'q', type: 'uml.Port', label: 'Port Authority feed' }] }], edges: [], views: [{ id: 'v', diagram: 'uml.component', nodeIds: ['c'] }] };
  assert.deepEqual(T.rows(m, m.views[0], 'c'), ['status : List of Orders', 'Port Authority feed']);
});

test('layout() of components nested 3,000 deep: the boxes placed and centred without recursion (audit 3)', () => {
  const nodes = Array.from({ length: 3000 }, (_, i) => ({ id: 'p' + i, type: 'uml.Component', label: 'P' + i, ...(i ? { parent: 'p' + (i - 1) } : {}) }));
  nodes.push({ id: 'c', type: 'uml.Component', label: 'C', parent: 'p2999' }, { id: 'd', type: 'uml.Component', label: 'D' });
  const g = layout({ schemaVersion: 2, nodes, edges: [{ id: 'e', type: 'uml.Dependency', from: 'c', to: 'd' }], views: [{ id: 'v', diagram: 'uml.component', nodeIds: nodes.map(n => n.id) }] }, 'v');
  assert.ok(g.byId.c && g.byId.d);
});

test('a component\'s operation or attribute row is edited as a member, not as a port (audit 3)', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'shop', type: 'uml.Component', label: 'Shop', members: [
    { id: 'shop.place', type: 'uml.Operation', label: 'place', props: { returnType: 'Order' } }, { id: 'shop.api', type: 'uml.Port', label: 'api' }] }],
  edges: [], views: [{ id: 'v', diagram: 'uml.component', nodeIds: ['shop'] }] };
  assert.equal(T.edits.member(m, m.views[0], 'shop', 'shop.place', 'placeOrder(): Order'), null, 'member.edit\'s (memberEdit)');
  assert.deepEqual(T.edits.member(m, m.views[0], 'shop', 'shop.api', 'web : Http')[1], { op: 'set', id: 'shop.api', path: 'props.valueType', value: 'Http' });
});

test('layout() of components nested 1,500 deep marks the padded boxes in one pass up (audit 3) (timed)', () => {
  const N = 1500, nodes = Array.from({ length: N }, (_, i) => ({ id: 'p' + i, type: 'uml.Component', label: 'P' + i, ...(i ? { parent: 'p' + (i - 1) } : {}) }));
  nodes.push({ id: 'c', type: 'uml.Component', label: 'C', parent: 'p' + (N - 1) }, { id: 'd', type: 'uml.Component', label: 'D' });
  const t = performance.now(), g = layout({ schemaVersion: 2, nodes, edges: [{ id: 'e', type: 'uml.Dependency', from: 'c', to: 'd' }], views: [{ id: 'v', diagram: 'uml.component', nodeIds: nodes.map(n => n.id) }] }, 'v');
  assert.equal(g.edges.length, 1);
  assert.ok(performance.now() - t < 10000, 'was cubic in the depth: about a minute and a half here');
});

test("a box owned by a node is titled without the node's name, as its aria and a closed component are (audit 5)", () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'srv', type: 'uml.Node', label: 'AppServer' }, { id: 'shop', type: 'uml.Component', label: 'Shop', parent: 'srv' },
    { id: 'cart', type: 'uml.Component', label: 'Cart', parent: 'shop' }, { id: 'pk', type: 'uml.Package', label: 'lib', parent: 'srv' }, { id: 'a', type: 'uml.Component', label: 'A', parent: 'pk' }],
  edges: [], views: [{ id: 'v', diagram: 'uml.component', nodeIds: ['shop', 'cart', 'pk', 'a'] }] };
  assert.deepEqual(T.boxes(m, m.views[0]).map(b => [b.title, b.aria]), [['Shop', 'Component Shop, holding 1 component'], ['lib', 'Package lib, holding 1 element']]);
});

test('line-inside: a dependency or usage between a component and what it holds, with no port, is not drawn and is warned (audit 5)', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'shop', type: 'uml.Component', label: 'Shop' }, { id: 'cart', type: 'uml.Component', label: 'Cart', parent: 'shop' }, { id: 'I', type: 'uml.Interface', label: 'Pay', parent: 'shop' }],
    edges: [E('d1', 'Dependency', 'shop', 'cart'), E('u1', 'Usage', 'shop', 'I')], views: [{ id: 'v', diagram: 'uml.component', nodeIds: ['shop', 'cart', 'I'] }] };
  assert.deepEqual(layout(m, 'v').edges, []);
  assert.deepEqual(validate(m).map(p => [p.rule, p.level, p.ids]), [['line-inside', 'warning', ['d1', 'shop', 'cart']], ['line-inside', 'warning', ['u1', 'shop', 'I']]]);
});
test('audit 9: a component, deployment or composite structure view warns that its hand-written containers are ignored (own-boxes)', async () => {
  await import('../src/uml/deployment.js'); await import('../src/uml/composite.js');
  for (const n of ['bookshop-components', 'bookshop-deployment', 'order-service-structure']) {
    const m = JSON.parse(readFileSync(new URL(`../examples/${n}.json`, import.meta.url))), v = m.views[0];
    assert.ok(!validate(m).some(p => p.rule === 'own-boxes'), n);
    v.containers = [{ id: 'grp', label: 'My group', nodeIds: v.nodeIds.slice(0, 2) }];
    const p = validate(m).find(x => x.rule === 'own-boxes');
    assert.ok(p && p.level === 'warning' && p.ids.includes(v.id), n); assert.ok(diagramOf(v).rules['own-boxes'], n);
  }
});

test('audit 12: a line names its ends as the picture does, qualified: two components labelled Api read apart', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'a', type: 'uml.Package', label: 'orders' }, { id: 'b', type: 'uml.Package', label: 'billing' },
    { id: 'oa', type: 'uml.Component', label: 'Api', parent: 'a' }, { id: 'ba', type: 'uml.Component', label: 'Api', parent: 'b', members: [{ id: 'ba.p', type: 'uml.Port', label: 'charge' }] },
    { id: 'web', type: 'uml.Component', label: 'Web' }, { id: 'I', type: 'uml.Interface', label: 'Charge' }],
  edges: [E('c1', 'Connector', 'web', 'oa', { kind: 'assembly' }), E('c2', 'Connector', 'web', 'ba', { kind: 'assembly' }), E('r', 'InterfaceRealization', 'ba.p', 'I')],
  views: [{ id: 'v', diagram: 'uml.component', nodeIds: ['oa', 'ba', 'web', 'I'] }] };
  const aria = Object.fromEntries(layout(m, 'v').edges.map(e => [e.id, e.aria]));
  assert.match(aria.c1, /from Web to orders::Api$/);
  assert.match(aria.c2, /from Web to billing::Api$/);
  assert.match(aria.r, /from charge of billing::Api to Charge$/);
  assert.match(describe(m, 'v'), /from Web to billing::Api\./);
});

test('audit 14: a line of a kind the view does not draw is a plain arrow named "Line", not a «dependency»', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'a', type: 'uml.Component', label: 'Base' }, { id: 'b', type: 'uml.Component', label: 'Special' }],
    edges: [{ id: 'g', type: 'uml.Generalization', from: 'b', to: 'a' }], views: [{ id: 'v', diagram: 'uml.component', nodeIds: ['a', 'b'], edges: ['g'] }] };
  const e = layout(m, 'v').edges[0];
  assert.deepEqual([e.end.to, !!e.end.dashed, e.aria], ['arrow', false, 'Line from Special to Base']);
});

test('audit 15: a kind outside the view\'s is drawn as a classifier with its keyword («node», «actor»); a port\'s and a ball\'s stereotypes are drawn and said, an artifact\'s and an interface\'s said', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'c1', type: 'uml.Component', label: 'Shop', members: [{ id: 'p1', type: 'uml.Port', label: 'api', props: { stereotypes: ['rest'] } }] },
    { id: 'i1', type: 'uml.Interface', label: 'Orders', props: { stereotypes: ['remote'] } }, { id: 'i2', type: 'uml.Interface', label: 'Admin', props: { stereotypes: ['local'] } },
    { id: 'f', type: 'uml.Artifact', label: 'shop.jar', props: { stereotypes: ['library'] } }, { id: 'n1', type: 'uml.Node', label: 'Server' }, { id: 'a1', type: 'uml.Actor', label: 'Clerk' }],
  edges: [E('e1', 'InterfaceRealization', 'p1', 'i1')], views: [{ id: 'v', diagram: 'uml.component', nodeIds: ['c1', 'i1', 'i2', 'f', 'n1', 'a1'], present: { i1: { as: 'ball' } } }] };
  const g = layout(m, 'v'), n = id => g.nodes.find(x => x.id === id), svg = String(svgOf(mapContext(m).buildGeo('v')));
  assert.deepEqual([n('n1').shape, n('n1').stereotypes, n('a1').shape, n('a1').stereotypes], ['classifier', ['node'], 'classifier', ['actor']]);
  assert.equal(n('c1').shape, 'component');
  assert.equal(n('p1').aria, 'Port api (rest) of Shop, provides Orders'); assert.match(n('i1').aria, /^Interface Orders \(remote\), as a ball/);
  assert.equal(n('i2').aria, 'Interface Admin (local)'); assert.equal(n('f').aria, 'Artifact shop.jar (library)');
  for (const w of ['«node»', '«actor»', '«rest» api', '«remote» Orders', '«local»', '«library»']) assert.ok(svg.includes(w), w);
  assert.match(describe(m, 'v'), /^Artifact shop\.jar \(library\)\.$/m);
});

test('audit 16: F2 on a component\'s port reads name : Type; a name alone keeps the type', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'P', type: 'uml.Component', label: 'Provider', members: [{ id: 'P.api', type: 'uml.Port', label: 'api', props: { valueType: 'Old' } }] }],
    edges: [], views: [{ id: 'v', diagram: 'uml.component', nodeIds: ['P'] }] };
  const v = m.views[0];
  assert.deepEqual(T.edits.rename(m, v, 'P.api', 'api : Rest'), [{ op: 'set', id: 'P.api', path: 'props.valueType', value: 'Rest' }]);
  assert.deepEqual(T.edits.rename(m, v, 'P.api', 'web'), [{ op: 'set', id: 'P.api', path: 'label', value: 'web' }]);
  assert.ok(T.edits.rename(m, v, 'P.api', ' : X').error);
});

test('audit 17: a manifestation to a component\'s port is laid out, said and checked, the port named as drawn; validate names the port', () => {
  const m = structuredClone(CM); m.edges.find(e => e.id === 'api-jar-manifests-api').to = 'shop-api.orders';
  const g = layout(m, V);
  assert.equal(g.edges.find(e => e.id === 'api-jar-manifests-api').aria, 'Manifestation from shop-api.jar to orders of Shop API');
  assert.match(describe(m, V), /Artifact shop-api\.jar, manifests orders of Shop API\./);
  assert.ok(Array.isArray(check(m, V)));
  assert.deepEqual(T.rows(m, m.views[0], 'shop-api-jar'), ['manifests orders of Shop API']);
  assert.match(validate(m).find(p => p.rule === 'manifest-ends').message, /runs to port shop-api\.orders \("orders"\)/);
  // a line of any kind from or to a port of a shown component, a nested one too: never a throw
  for (const k of ['uml.Manifestation', 'uml.Dependency', 'uml.Usage', 'uml.CommentLink']) for (const [f, t] of [['shop-api-jar', 'checkout-component.orders'], ['shop-api.payments', 'shop-api-jar']]) {
    const x = structuredClone(CM); x.edges.push(E('z', k.slice(4), f, t)); assert.doesNotThrow(() => { layout(x, V); describe(x, V); check(x, V); }, `${k} ${f} -> ${t}`); }
});

test('audit 17: the PDF lists each connector to a port once, in the Lines table, not again under its component', () => {
  const c = mapContext(CM), [els, lines] = tablesOf(c, c.V[V], c.buildGeo(V)), all = [...els.rows, ...lines.rows].join('');
  assert.equal((all.match(/Connector</g) || []).length, 3, 'three connectors: three Lines rows');
  assert.doesNotMatch(els.rows.join(''), /Delegation from|Assembly from/);
});

test('audit 18: the PDF\'s Lines row of a connector names its kind and the ports it joins; the palette\'s Port reads name : Type', () => {
  const c = mapContext(CM), [, lines] = tablesOf(c, c.V[V], c.buildGeo(V)), txt = s => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const rows = lines.rows.map(txt).filter(r => /Connector$/.test(r));
  assert.deepEqual(rows, ['Shop API → Checkout Delegation from orders of Shop API to orders of Checkout Connector',
    'Checkout → Shop API Delegation from payments of Checkout to payments of Shop API Connector',
    'Shop API → Payment provider Assembly from payments of Shop API to charges of Payment provider Connector']);
  assert.equal(T.text(CM, CM.views[0], CM.edges.find(e => e.type !== 'uml.Connector').id), null, 'another line: its label, as before');
  const v = CM.views[0], P = { type: 'uml.Port', label: 'Port' };
  assert.deepEqual(T.edits.add(CM, v, P, 'audit : AuditApi', { sel: ['shop-api'] }), [{ op: 'add', element: { id: 'port1', type: 'uml.Port', label: 'audit', props: { valueType: 'AuditApi' } }, owner: 'shop-api' }]);
  assert.deepEqual(T.edits.add(CM, v, P, 'audit : AuditApi', { sel: ['shop-api'] }), T.edits.member(CM, v, 'shop-api', null, 'audit : AuditApi'), 'as the panel\'s row');
  assert.match(T.edits.add(CM, v, P, ': AuditApi', { sel: ['shop-api'] }).error, /A port has a name/);
  assert.deepEqual(T.edits.add(CM, v, P, '', { sel: ['shop-api'] }), [{ op: 'add', element: { id: 'port1', type: 'uml.Port' }, owner: 'shop-api' }], 'no name: as before');
});

test('audit 19: the Assembly tool refuses an end that is no component nor a component\'s port (an interface, an artifact): assembly-ends would fail at once', () => {
  const m = structuredClone(CM), v = m.views[0], T = diagramOf(v), line = T.lines.find(l => l.label === 'Assembly');
  const iface = m.nodes.find(n => n.type === 'uml.Interface').id, art = m.nodes.find(n => n.type === 'uml.Artifact').id;
  for (const [a, b] of [['storefront-component', iface], ['storefront-component', art], [iface, 'storefront-component']]) {
    const r = T.edits.connect(m, v, a, b, null, line); assert.ok(r && r.error && /joins two components or their ports/.test(r.error), `${a} -> ${b}: ${JSON.stringify(r)}`); }
  const ok = T.edits.connect(m, v, 'storefront-component', 'shop-api', null, line);
  assert.ok(Array.isArray(ok) && ok[0].element.props.kind === 'assembly');
  assert.deepEqual(validate(apply(m, ok)).filter(p => p.level === 'error'), []);
});

test('audit 20: Realization, Component realization and Manifestation never add a line their rule calls an error; a manifestation drawn from the component starts at its artifact', () => {
  const m = structuredClone(CM), v = m.views[0], T = diagramOf(v), I = id => m.nodes.find(n => n.id === id);
  const line = label => T.lines.find(l => l.label === label);
  assert.deepEqual(T.edits.connect(m, v, 'shop-api', 'shop-api-jar', null, line('Manifestation')), [{ op: 'add', element: { id: 'manifestation1', type: 'uml.Manifestation', from: 'shop-api-jar', to: 'shop-api' }, view: 'components' }]);
  assert.equal(T.edits.connect(m, v, 'shop-api-jar', 'shop-api', null, line('Manifestation')), null, 'from the artifact: the default');
  assert.deepEqual(T.edits.connect(m, v, 'storefront-component', 'checkout-component', null, line('Realization')), { error: 'A realization runs from a component, a class or a port to an interface' });
  assert.deepEqual(T.edits.connect(m, v, 'storefront-component', 'i-orders', null, line('Component realization')), { error: 'A component realization runs from a class or a component to a component' });
  assert.equal(T.edits.connect(m, v, 'checkout-component', 'i-orders', null, line('Realization')), null, 'a component to an interface: the default');
  // every pair of ends, ports among them: what the hook (or the canvas default) adds breaks none of the three rules
  const ports = m.nodes.flatMap(n => (n.members || []).filter(x => x.type === 'uml.Port').map(x => x.id)), ends = [...v.nodeIds, ...ports];
  const rules = { 'Realization': 'provided-ends', 'Component realization': 'component-realization-ends', 'Manifestation': 'manifest-ends' };
  let added = 0, refused = 0;
  for (const [label, rule] of Object.entries(rules)) for (const a of ends) for (const b of ends) { if (a === b) continue;
    const t = line(label), r = T.edits.connect(m, v, a, b, null, t); if (r && r.error) { refused++; continue; }
    const cmds = r || [{ op: 'add', element: { id: 'zz', type: t.type, from: a, to: b }, view: v.id }], nid = cmds[0].element.id, m2 = apply(m, cmds); added++;
    assert.deepEqual(validate(m2).filter(p => p.level === 'error' && p.rule === rule && p.ids.includes(nid)).map(p => p.message), [], `${label} ${a} -> ${b} (${I(a) ? I(a).type : 'port'})`); }
  assert.ok(added > 0 && refused > 0);
});

// audit 23: a kind outside the component, deployment, use case or information flow view's own is said in words, as the class
// view and the PDF's Kind column say it: "Use case Pay", "Data type Money", never the type's name "UseCase Pay"
test('a kind outside the view\'s own is said in words in its accessible name and describe() (audit 23)', async () => {
  for (const f of ['deployment', 'usecase', 'information']) await import(`../src/uml/${f}.js`);
  const want = ['Use case Pay', 'Data type Money', 'Execution environment JVM', 'Instance specification ada'];
  for (const d of ['uml.component', 'uml.deployment', 'uml.use-case', 'uml.information-flow']) {
    const nodes = [{ id: 'uc', type: 'uml.UseCase', label: 'Pay' }, { id: 'dt', type: 'uml.DataType', label: 'Money' }, { id: 'ee', type: 'uml.ExecutionEnvironment', label: 'JVM' }, { id: 'is', type: 'uml.InstanceSpecification', label: 'ada' }]
      .filter(n => !(d === 'uml.use-case' && n.id === 'uc')); // the use case view's own: "Use case Pay" already
    const m = { schemaVersion: 2, nodes, edges: [], views: [{ id: 'v', diagram: d, nodeIds: nodes.map(n => n.id) }] }, g = layout(m, 'v'), said = describe(m, 'v').split('\n');
    want.filter(w => nodes.some(n => w.endsWith(' ' + n.label))).forEach(w => {
      assert.ok(g.nodes.some(n => n.aria === w || String(n.aria).startsWith(w + ',')), `${d}: "${w}" (${g.nodes.map(n => n.aria).join(' | ')})`);
      assert.ok(said.some(l => l === w + '.' || l.startsWith(w + ',')), `${d}: describe() says "${w}"`); });
  }
});

test('audit 24: Delete on a port of a component the view holds as its own deletes it, as on a model component\'s', () => {
  let m = { schemaVersion: 2, nodes: [{ id: 'shop', type: 'uml.Component', label: 'Shop', members: [{ id: 'shop.api', type: 'uml.Port', label: 'api' }] }], views: [{ id: 'v', diagram: 'uml.component', nodeIds: ['shop'] }] };
  m = apply(m, { op: 'add', in: 'view', view: 'v', element: { id: 'pay', type: 'uml.Component', label: 'Payments', members: [{ id: 'pay.in', type: 'uml.Port', label: 'in' }] } });
  const T = diagramOf(m.views[0]), r = T.edits.remove(m, m.views[0], ['pay.in'], false);
  assert.deepEqual(r && r.commands, [{ op: 'delete', id: 'pay.in' }]);
  assert.match(r.say, /^Deleted port in from the model/);
  assert.deepEqual(apply(m, r.commands).views[0].nodes[0].members, []);
});

test('audit 28: an element of no type, drawn as a component holding its port, may hold it; the rules name it an element', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'u', label: 'Billing', members: [{ id: 'pt', type: 'uml.Port', label: 'api' }] }, { id: 'k', type: 'uml.Package', label: 'Pk', members: [{ id: 'pt2', type: 'uml.Port', label: 'api2' }] }],
    edges: [], views: [{ id: 'v', diagram: 'uml.component', nodeIds: ['u', 'k'] }] };
  const g = layout(m, 'v');
  assert.deepEqual([g.byId.u.shape, g.byId.pt.shape], ['component', 'port']);
  assert.deepEqual(validate(m).map(p => p.message), ['port-owner: port pt2 ("api2") is a member of package k ("Pk"); a port is a member of a component or a class'], 'a package still may not');
  const c = mapContext(m), rows = tablesOf(c, c.V.v, c.buildGeo('v'))[0].rows.map(r => r.split('<td>').slice(1).map(x => x.replace(/<[^>]+>/g, '')));
  assert.equal(rows.find(r => r[0] === 'Billing')[1], 'Element', 'the PDF\'s Kind, as its accessible name');
  // a view that does not draw it as a component (composite structure) still refuses the port, naming its kind in words
  const cs = { ...m, views: [{ id: 'v', diagram: 'uml.composite-structure', nodeIds: ['u'] }] };
  assert.ok(validate(cs).some(p => p.message === 'port-owner: port pt ("api") is a member of element u ("Billing"); a port is a member of a component or a class'));
});

test('audit 29: an element of no type, drawn as a component holding its ports, is one to the rules and to connect(): an assembly from its port is no error', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'a', label: 'A', members: [{ id: 'a.p', type: 'uml.Port', label: 'p' }] },
    { id: 'b', type: 'uml.Component', label: 'B', members: [{ id: 'b.q', type: 'uml.Port', label: 'q' }] }, { id: 'i', type: 'uml.Interface', label: 'I' }],
    edges: [{ id: 'c1', type: 'uml.Connector', from: 'a.p', to: 'b.q' }, { id: 'r1', type: 'uml.InterfaceRealization', from: 'a', to: 'i' }], views: [{ id: 'v', diagram: 'uml.component', nodeIds: ['a', 'b', 'i'] }] };
  assert.deepEqual(validate(m).filter(p => p.level === 'error'), []);
  const T = diagramOf(m.views[0]), r = T.edits.connect({ ...m, edges: [] }, m.views[0], 'a.p', 'b.q', {}, { type: 'uml.Connector' });
  assert.ok(Array.isArray(r) && r[0].element.props.kind === 'assembly', JSON.stringify(r));
  assert.equal(layout(m, 'v').nodes.find(n => n.id === 'a').aria, 'Element A, 1 port');
  assert.deepEqual(T.rows(m, m.views[0], 'a'), ['p'], 'its ports, as a component\'s');
  // type "" is no type: drawn as a component too (audit 29)
  const e = structuredClone(m); e.nodes[0].type = '';
  assert.equal(layout(e, 'v').nodes.find(n => n.id === 'a').shape, 'component');
});

test('audit 30: an element of no type, which the component view draws as a component, is one to the manifest rule, the palette\'s Port, the member rows and member.holds', () => {
  const T = diagramOf({ diagram: 'uml.component' });
  for (const type of [undefined, '']) {
    const m = { schemaVersion: 2, nodes: [{ id: 'shop', label: 'Shop', ...(type === undefined ? {} : { type }), members: [{ id: 'p1', type: 'uml.Port', label: 'api' }] }, { id: 'jar', type: 'uml.Artifact', label: 'shop.jar' }],
      edges: [{ id: 'mf', type: 'uml.Manifestation', from: 'jar', to: 'shop' }], views: [{ id: 'v', diagram: 'uml.component', nodeIds: ['shop', 'jar'] }] };
    const v = m.views[0], q = JSON.stringify(type);
    assert.deepEqual(validate(m).filter(p => p.rule === 'manifest-ends'), [], `${q}: a manifestation to it is drawn, so no warning`);
    assert.deepEqual(T.edits.add(m, v, { type: 'uml.Port' }, 'web', { sel: ['shop'] }), [{ op: 'add', element: { id: 'port1', type: 'uml.Port', label: 'web' }, owner: 'shop' }], q);
    assert.deepEqual(T.edits.member(m, v, 'shop', null, 'web'), [{ op: 'add', element: { id: 'port1', type: 'uml.Port', label: 'web' }, owner: 'shop' }], q);
    assert.equal(T.member.holds(m.nodes[0]), true, q);
  }
  // a class is still no component to the manifest rule: drawn as a classifier
  const c = { schemaVersion: 2, nodes: [{ id: 'k', type: 'uml.Class', label: 'K' }, { id: 'jar', type: 'uml.Artifact', label: 'j' }], edges: [{ id: 'mf', type: 'uml.Manifestation', from: 'jar', to: 'k' }], views: [{ id: 'v', diagram: 'uml.component', nodeIds: ['k', 'jar'] }] };
  assert.equal(validate(c).filter(p => p.rule === 'manifest-ends').length, 1);
});

test('audit 30: the PDF\'s Members column of a class lists the ports the view draws on its border, as a component\'s does', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'c', type: 'uml.Class', label: 'Order', members: [{ id: 'p', type: 'uml.Port', label: 'api', props: { valueType: 'Rest' } }, { id: 'op', type: 'uml.Operation', label: 'pay' }] },
    { id: 'k', type: 'uml.Component', label: 'Shop', members: [{ id: 'q', type: 'uml.Port', label: 'api', props: { valueType: 'Rest' } }] }, { id: 'i', type: 'uml.Interface', label: 'IPay' }],
    edges: [{ id: 'r', type: 'uml.InterfaceRealization', from: 'p', to: 'i' }], views: [{ id: 'v', diagram: 'uml.component', nodeIds: ['c', 'k', 'i'] }] };
  assert.equal(layout(m, 'v').byId.p.aria, 'Port api : Rest of Order, provides IPay', 'the view draws the class\'s port');
  const c = mapContext(m), rows = tablesOf(c, c.V.v, c.buildGeo('v'))[0].rows.map(r => r.split('<td>').slice(1).map(x => x.replace(/<[^>]+>/g, '').trim()));
  assert.deepEqual(rows.find(r => r[0] === 'Order'), ['Order', 'Class', 'api : Rest, provides IPay'], 'its port, not the operation the box does not draw');
  assert.deepEqual(rows.find(r => r[0] === 'Shop'), ['Shop', 'Component', 'api : Rest']);
  // a class with no ports: an empty cell, as before
  const n = structuredClone(m); n.nodes[0].members = [n.nodes[0].members[1]]; n.edges = [];
  assert.deepEqual(T.rows(n, n.views[0], 'c'), []);
});

test('audit 31: an element of no type, drawn as a component, is a box for a component it owns, as a typed one is; the rule says nothing and the Owner field offers it', () => {
  for (const type of [undefined, '', 'uml.Component']) {
    const m = { schemaVersion: 2, nodes: [{ id: 'u', label: 'Shop', ...(type === undefined ? {} : { type }), members: [{ id: 'u.p', type: 'uml.Port', label: 'api' }] }, { id: 'c', type: 'uml.Component', label: 'Cart', parent: 'u' }],
      edges: [], views: [{ id: 'v', diagram: 'uml.component', nodeIds: ['u', 'c'] }] };
    const g = layout(m, 'v'), word = type ? 'Component' : 'Element';
    assert.deepEqual(g.families.map(f => f.id), ['u'], String(type));
    assert.equal(g.families[0].shape, 'component', String(type));
    assert.ok(describe(m, 'v').split('\n').includes(`${word} Shop, 1 port, holding 1 component.`), String(type));
    assert.deepEqual(validate(m).filter(p => p.rule === 'component-owner'), [], String(type));
    assert.ok(T.owners(m, m.nodes[1]).some(o => o.id === 'u'), String(type));
  }
});

test('audit 31: a class in a component view is named with the ports drawn on its border, as a component is', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 's', type: 'uml.Class', label: 'Shop', members: [{ id: 's.p', type: 'uml.Port', label: 'api' }, { id: 's.q', type: 'uml.Port', label: 'admin' }] }, { id: 'k', type: 'uml.Class', label: 'Plain' }],
    edges: [], views: [{ id: 'v', diagram: 'uml.component', nodeIds: ['s', 'k'] }] };
  const g = layout(m, 'v');
  assert.equal(g.nodes.find(n => n.id === 's').aria, 'Class Shop, 2 ports');
  assert.equal(g.nodes.find(n => n.id === 'k').aria, 'Class Plain');
  assert.ok(describe(m, 'v').split('\n').includes('Class Shop, 2 ports.'));
});

test('audit 31: component-owner writes the owner\'s kind in words with its article: "an artifact", never "a Artifact" or "a undefined"', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'j', type: 'uml.Artifact', label: 'jar' }, { id: 'c', type: 'uml.Component', label: 'Pay', parent: 'j' }, { id: 'i', type: 'uml.Interface', label: 'Api' }, { id: 'd', type: 'uml.Component', label: 'D', parent: 'i' }],
    edges: [], views: [{ id: 'v', diagram: 'uml.component', nodeIds: ['j', 'c', 'i', 'd'] }] };
  assert.deepEqual(validate(m).filter(p => p.rule === 'component-owner').map(p => p.message), [
    'component-owner: "Pay" is owned by "jar", an artifact: a component\'s owner is a component or a package',
    'component-owner: "D" is owned by "Api", an interface: a component\'s owner is a component or a package']);
});

test('audit 33: component-owner judges an element of no type, drawn as a component, as it judges a typed one', () => {
  for (const type of [undefined, '', 'uml.Component']) {
    const m = { schemaVersion: 2, nodes: [{ id: 'i', type: 'uml.Interface', label: 'Orders' }, { id: 'c', ...(type === undefined ? {} : { type }), label: 'Shop', parent: 'i' }, { id: 'k', type: 'uml.Class', label: 'Plain', parent: 'i' }],
      edges: [], views: [{ id: 'v', diagram: 'uml.component', nodeIds: ['i', 'c', 'k'] }] };
    assert.deepEqual(validate(m).filter(p => p.rule === 'component-owner').map(p => p.message),
      ['component-owner: "Shop" is owned by "Orders", an interface: a component\'s owner is a component or a package'], String(type));
    m.nodes[0].type = 'uml.Package';
    assert.deepEqual(validate(m).filter(p => p.rule === 'component-owner'), [], `${type} in a package`);
  }
});

test('audit 34: Shift + Delete of a port with other elements says them, as the deployment hook does', () => {
  const m = JSON.parse(readFileSync(new URL('../examples/bookshop-components.json', import.meta.url), 'utf8')), v = m.views[0];
  const port = m.nodes.flatMap(n => (n.members || []).filter(x => x.type === 'uml.Port'))[0];
  const r = T.edits.remove(m, v, [port.id, 'storefront-component', 'order-worker'], true);
  assert.deepEqual(r.commands.map(c => c.op + ' ' + c.id), [`delete ${port.id}`, 'delete storefront-component', 'delete order-worker']);
  assert.equal(r.say, `Deleted port ${port.label} from the model, and 2 other elements`);
  assert.equal(T.edits.remove(m, v, [port.id, 'storefront-component'], false).say, `Deleted port ${port.label} from the model: a port is not hidden from a view; hid 1 element`);
  assert.equal(T.edits.remove(m, v, [port.id], true).say, `Deleted port ${port.label} from the model`);
});

test('audit 35: Delete on a port with a model line the view cannot hide says the line was kept, as the canvas\'s Delete does', () => {
  const m = JSON.parse(readFileSync(new URL('../examples/bookshop-components.json', import.meta.url), 'utf8')), v = m.views[0];
  assert.ok(!Array.isArray(v.edges), 'the view lists no lines');
  let r = T.edits.remove(m, v, ['shop-api.orders', 'storefront-requires-orders'], false);
  assert.deepEqual(r.commands, [{ op: 'delete', id: 'shop-api.orders' }]);
  assert.equal(r.say, 'Deleted port orders from the model: a port is not hidden from a view; not the line storefront-requires-orders: this view shows every line between its cards, and Shift + Delete deletes it');
  r = T.edits.remove(m, v, ['storefront-requires-orders', 'shop-api.orders', 'worker-needs-api'], false);
  assert.match(r.say, /; not the lines storefront-requires-orders, worker-needs-api: this view shows every line between its cards, and Shift \+ Delete deletes them$/);
  // a line at the deleted port goes with it (the core's cascade): not said kept
  r = T.edits.remove(m, v, ['shop-api.orders', 'api-provides-orders'], false);
  assert.ok(!apply(m, r.commands).edges.some(e => e.id === 'api-provides-orders'));
  assert.equal(r.say, 'Deleted port orders from the model: a port is not hidden from a view');
  // Shift + Delete, or a view listing its lines: unchanged
  assert.equal(T.edits.remove(m, v, ['shop-api.orders', 'storefront-requires-orders'], true).say, 'Deleted port orders from the model, and 1 other element');
  const L = structuredClone(m); L.views[0].edges = L.edges.map(e => e.id);
  assert.equal(T.edits.remove(L, L.views[0], ['shop-api.orders', 'storefront-requires-orders'], false).say, 'Deleted port orders from the model: a port is not hidden from a view; hid 1 element');
});

test('audit 42: validate() says an interface row\'s type, return type or parameter, and a drawn port\'s type, that is not text, as the class view does; a ball draws no rows', () => {
  const op = { id: 'c.op', type: 'uml.Operation', label: 'go', props: { parameters: [{ name: { x: 1 }, valueType: 'T' }], returnType: { y: 2 } } };
  const at = { id: 'c.at', type: 'uml.Property', label: 'size', props: { valueType: { z: 3 } } };
  const said = m => validate(m).filter(p => / is not text/.test(p.message)).map(p => p.path).sort();
  const one = (type, members, more = {}) => ({ schemaVersion: 2, nodes: [{ id: 'c', type, label: 'C', members }], edges: [], views: [{ id: 'v', diagram: 'uml.component', nodeIds: ['c'], ...more }] });
  assert.deepEqual(said(one('uml.Interface', [op, at])), ['nodes[0].members[0].props.parameters[0].name', 'nodes[0].members[0].props.returnType', 'nodes[0].members[1].props.valueType']);
  assert.deepEqual(said(one('uml.Interface', [op, at], { present: { c: { as: 'ball' } } })), [], 'a ball draws no rows');
  assert.deepEqual(said(one('uml.Component', [{ id: 'c.p', type: 'uml.Port', label: 'p', props: { valueType: { w: 1 } } }, op])), ['nodes[0].members[0].props.valueType'], 'a component draws its ports, not its operations');
  assert.deepEqual(said(one('uml.Interface', [{ ...op, props: { parameters: [{ name: 'x', valueType: 'T' }], returnType: 'R' } }])), []);
});

test('a class\'s port: F2 and the palette refuse a name another member of the class holds, as the composite view does; a component\'s are not judged (audit 43)', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'c', type: 'uml.Class', label: 'C', members: [{ id: 'c.p', type: 'uml.Port', label: 'p' }, { id: 'c.q', type: 'uml.Port', label: 'q' }, { id: 'c.n', type: 'uml.Property', label: 'n' }] },
    { id: 'k', type: 'uml.Component', label: 'K', members: [{ id: 'k.p', type: 'uml.Port', label: 'p' }] }], edges: [], views: [{ id: 'v', diagram: 'uml.component', nodeIds: ['c', 'k'] }] };
  const v = m.views[0], said = /^member-names: "C" has a member named "p" already \(c\.p\)/;
  assert.match(T.edits.rename(m, v, 'c.q', 'p').error, said);
  assert.match(T.edits.rename(m, v, 'c.q', 'p : Money').error, said);
  assert.match(T.edits.add(m, v, { type: 'uml.Port' }, 'p', { sel: ['c'] }).error, said);
  assert.match(T.edits.add(m, v, { type: 'uml.Port' }, 'p : T', { sel: ['c.q'] }).error, said); // a port selected: its owner
  // its own name kept with a new type, a free name, and a component's port: allowed, as before
  assert.deepEqual(T.edits.rename(m, v, 'c.p', 'p : Int'), [{ op: 'set', id: 'c.p', path: 'props.valueType', value: 'Int' }]);
  assert.deepEqual(T.edits.rename(m, v, 'c.q', 'r'), [{ op: 'set', id: 'c.q', path: 'label', value: 'r' }]);
  assert.ok(Array.isArray(T.edits.add(m, v, { type: 'uml.Port' }, 'r', { sel: ['c'] })));
  assert.ok(Array.isArray(T.edits.add(m, v, { type: 'uml.Port' }, 'p', { sel: ['k'] })));
  assert.ok(Array.isArray(T.edits.rename(m, v, 'k.p', 'q')));
});

test('audit 52: a port pinned to a side where a line to its component\'s body ends is sized a slot of its own, clear of the next port', () => {
  const m = { schemaVersion: 2, root: 'v', nodes: [
    { id: 'n1', type: 'uml.Component', label: 'Orders', members: [{ id: 'n1.p0', type: 'uml.Port', label: 'admin' }, { id: 'n1.p1', type: 'uml.Port', label: 'api' }] },
    { id: 'n2', type: 'uml.Component', label: 'Web' }],
    edges: [{ id: 'e0', type: 'uml.Connector', from: 'n2', to: 'n1.p1', props: { kind: 'assembly' } }, { id: 'e2', type: 'uml.Connector', from: 'n2', to: 'n1', props: { kind: 'assembly' } }],
    views: [{ id: 'v', diagram: 'uml.component', nodeIds: ['n1', 'n2'], present: { 'n1.p0': { side: 'left' } } }] };
  for (const direction of [undefined, 'down']) { const c = structuredClone(m); if (direction) c.views[0].direction = direction;
    assert.deepEqual(validate(c), []); assert.deepEqual(check(c, 'v'), [], direction || 'right');
    const g = layout(c, 'v'), ports = g.nodes.filter(n => n.shape === 'port');
    assert.equal(ports.length, 2); }
  // a slot longer (56 + 20 px) for the port it held; with no line to the body, nothing grows: as big as its two ports need
  assert.equal(layout(m, 'v').byId.n1.h, 76); const c = structuredClone(m); c.edges.pop(); assert.equal(layout(c, 'v').byId.n1.h, 56);
});

test('audit 53: two lineless ports pinned to a side where four or more lines reach the component\'s body stay clear of each other', () => {
  for (const [np, nl, side, col] of [[2, 4, 'left', 0], [2, 6, 'left', 0], [3, 8, 'right', 2], [2, 12, 'left', 0]]) {
    const ports = Array.from({ length: np }, (_, i) => ({ id: 'c.p' + i, type: 'uml.Port', label: 'p' + i }));
    const others = Array.from({ length: nl }, (_, i) => ({ id: 'o' + i, type: 'uml.Component', label: 'Client' + i }));
    const m = { schemaVersion: 2, nodes: [{ id: 'c', type: 'uml.Component', label: 'Orders', members: ports }, ...others],
      edges: others.map((o, i) => ({ id: 'u' + i, type: 'uml.Usage', from: o.id, to: 'c' })),
      views: [{ id: 'v', diagram: 'uml.component', nodeIds: ['c', ...others.map(o => o.id)], present: Object.fromEntries(ports.map(p => [p.id, { side }])),
        layout: Object.fromEntries([['c', [1, 1]], ...others.map((o, i) => [o.id, [col, i]])]) }] };
    assert.deepEqual(validate(m).filter(p => p.level === 'error'), []);
    assert.deepEqual(check(m, 'v').map(p => p.message).filter(x => /overlap/.test(x)), [], `${np} ports, ${nl} lines`); }
});

// audit 58: a pin on a cell the ranking gives a box's contents (a drag, or Alt + an arrow, on the gallery example) drew the box
// round the pinned card it does not hold; two cards pinned to one cell were drawn one over the other. A pin that would goes to
// the nearest clean slot (settlePins, src/layout/layered.js), and a card a pin moves down keeps its box off what it does not hold
test('a pin on a box\'s cell or on another pin\'s cell: no box over a card it does not hold, no two cards over each other (audit 58)', () => {
  const bad = (m, v) => check(m, v).map(p => p.message).filter(s => /lies over|overlap/.test(s));
  const m = { schemaVersion: 2, root: 'v', nodes: [{ id: 'api', type: 'uml.Component', label: 'Shop API' }, { id: 'a', type: 'uml.Component', label: 'Basket', parent: 'api' },
    { id: 'b', type: 'uml.Component', label: 'Checkout', parent: 'api' }, { id: 'x', type: 'uml.Component', label: 'Payment provider' }],
    edges: [{ id: 'ab', type: 'uml.Connector', from: 'a', to: 'b' }], views: [{ id: 'v', diagram: 'uml.component', nodeIds: ['api', 'a', 'b', 'x'], layout: { x: [1, 0] } }] };
  assert.deepEqual(bad(m, 'v'), []);
  const two = structuredClone(m); two.views[0].layout = { a: [3, 0], x: [3, 0] };
  assert.deepEqual(bad(two, 'v'), [], 'two pins on one cell');
  const g = JSON.parse(readFileSync(new URL('../examples/types/uml-component.json', import.meta.url)));
  for (const [vid, id, p] of [['components', 'payment-provider', [4, 2]], ['components', 'payment-provider', [3, 2]], ['components', 'basket', [4, 1.5]], ['components', 'shop-api-jar', [3, 2]],
    ['components', 'accounts', [1, 1]], ['components', 'order-worker', [0, 0]], ['components-down', 'accounts', [1, 1]], ['components-down', 'order-worker', [0, 0]], ['components-down', 'shop-api-jar', [3, 2]]]) {
    const c = structuredClone(g), v = c.views.find(x => x.id === vid); v.layout = { ...v.layout, [id]: p };
    assert.deepEqual(bad(c, vid), [], `${vid}: ${id} pinned at [${p}]`); }
});

// audit 59: a pin with no clean cell within settlePins' rings kept its cell: Accounts pinned 13 or more columns right of its
// package drew the package over Payments, and three cards of three packages pinned to one cell were drawn on one another
test('a pin with no clean cell near goes in a fresh row under its box (audit 59)', () => {
  const bad = (m, v) => check(m, v).map(p => p.message).filter(s => /lies over|overlap/.test(s));
  const m = { schemaVersion: 2, root: 'v', nodes: [{ id: 'pkg', type: 'uml.Package', label: 'accounts' }, { id: 'a', type: 'uml.Component', label: 'Accounts', parent: 'pkg' },
    { id: 'b', type: 'uml.Component', label: 'Sessions', parent: 'pkg' }, { id: 'c', type: 'uml.Component', label: 'Storefront' }, { id: 'd', type: 'uml.Component', label: 'Payments' }],
  edges: [{ id: 'ab', type: 'uml.Usage', from: 'a', to: 'b' }, { id: 'bc', type: 'uml.Usage', from: 'c', to: 'b' }, { id: 'bd', type: 'uml.Usage', from: 'b', to: 'd' }],
  views: [{ id: 'v', diagram: 'uml.component', nodeIds: ['pkg', 'a', 'b', 'c', 'd'] }] };
  for (const col of [12, 13, 20, 40]) { m.views[0].layout = { a: [col, 0] }; assert.deepEqual(bad(m, 'v'), [], 'Accounts pinned at column ' + col); }
  const nodes = [0, 1, 2].map(k => ({ id: 'p' + k, type: 'uml.Package', label: 'Pkg ' + k })), cards = Array.from({ length: 9 }, (_, i) => ({ id: 'n' + i, type: 'uml.Component', label: 'Element ' + i, parent: 'p' + (i % 3) }));
  const all = { schemaVersion: 2, root: 'v', nodes: [...nodes, ...cards], edges: cards.slice(1).map((n, i) => ({ id: 'e' + i, type: 'uml.Usage', from: 'n' + i, to: n.id })),
    views: [{ id: 'v', diagram: 'uml.component', nodeIds: [...nodes, ...cards].map(n => n.id), layout: Object.fromEntries(cards.map(n => [n.id, [0, 0]])) }] };
  assert.deepEqual(bad(all, 'v'), [], 'nine cards in three packages pinned to one cell');
  // the gallery's accounts package pinned far right drew its box over Sign in
  const g = JSON.parse(readFileSync(new URL('../examples/types/uml-component.json', import.meta.url))), gv = g.views.find(v => (v.nodeIds || []).includes('accounts'));
  for (const col of [21, 28, 40]) { gv.layout = { ...gv.layout, accounts: [col, 2.5] }; assert.deepEqual(bad(g, gv.id), [], 'accounts pinned at column ' + col); }
});

test('audit 64: a comment link with no comment at either end is warned comment-link by the object, component, deployment and composite structure views that draw it', async () => {
  await Promise.all(['object', 'deployment', 'composite'].map(f => import(`../src/uml/${f}.js`)));
  const kinds = { 'uml.object': 'uml.InstanceSpecification', 'uml.component': 'uml.Component', 'uml.deployment': 'uml.Node', 'uml.composite-structure': 'uml.Class' };
  for (const [diagram, type] of Object.entries(kinds)) {
    const m = { schemaVersion: 2, root: 'v', nodes: [{ id: 'a', type, label: 'A' }, { id: 'b', type, label: 'B' }, { id: 'n', type: 'uml.Comment', label: 'note' }],
      edges: [{ id: 'cl', type: 'uml.CommentLink', from: 'a', to: 'b' }, { id: 'ok', type: 'uml.CommentLink', from: 'n', to: 'a' }], views: [{ id: 'v', diagram, nodeIds: ['a', 'b', 'n'] }] };
    assert.ok(layout(m, 'v').edges.some(e => e._id === 'cl'), diagram);
    assert.deepEqual(validate(m).filter(p => p.rule === 'comment-link').map(p => [p.level, p.path, p.ids, p.message]), [['warning', 'edges[0]', ['cl', 'a', 'b'], 'comment-link: cl joins "A" and "B", neither a comment']], diagram);
    assert.ok(Object.hasOwn(diagramOf({ diagram }).rules, 'comment-link'), diagram);
    // a view that does not show both ends does not draw it, and says nothing
    m.views[0].nodeIds = ['a', 'n']; assert.deepEqual(validate(m).filter(p => p.rule === 'comment-link'), [], diagram); }
});

test('audit 64: an interface realized by a component and by its port names the component once, in the component view and the class view', () => {
  const m = { schemaVersion: 2, root: 'c', nodes: [{ id: 'api', type: 'uml.Component', label: 'Api', members: [{ id: 'api.p', type: 'uml.Port', label: 'p' }] }, { id: 'i', type: 'uml.Interface', label: 'Orders' }, { id: 'k', type: 'uml.Class', label: 'K', members: [{ id: 'k.q', type: 'uml.Port', label: 'q' }] }],
    edges: [E('r1', 'InterfaceRealization', 'api.p', 'i'), E('r2', 'InterfaceRealization', 'k.q', 'i'), E('r3', 'InterfaceRealization', 'api', 'i')],
    views: [{ id: 'c', diagram: 'uml.component', nodeIds: ['api', 'i', 'k'] }, { id: 'v', diagram: 'uml.class', nodeIds: ['api', 'i', 'k'] }] };
  assert.equal(layout(m, 'c').byId.i.aria, 'Interface Orders, provided by Api, K');
  assert.ok(describe(m, 'c').split('\n').includes('Interface Orders, provided by Api, K.'));
  assert.ok(describe(m, 'v').split('\n').includes('Component Api, 0 attributes, 0 operations; realizes Orders.'));
  // each line is still drawn and listed
  assert.deepEqual(layout(m, 'c').edges.map(e => e._id).sort(), ['r1', 'r2', 'r3']);
});

// audit 70: a line between two cards outside a component box ran through the box and over its port (Shop holds Cart; Gate's
// port pay requires the Payments ball that Catalog's port provides). The class view's box pass (shutBoxes) now runs here too,
// for a line that ends on a port as well, and a port with no line keeps off where a line crosses its box's border
const A70 = { schemaVersion: 2, nodes: [
  { id: 'shop', type: 'uml.Component', label: 'Shop', members: [{ id: 'shop.in', type: 'uml.Port', label: 'in' }, { id: 'shop.admin', type: 'uml.Port', label: 'admin' }] },
  { id: 'web', type: 'uml.Component', label: 'Web', members: [{ id: 'web.p', type: 'uml.Port', label: 'p' }] },
  { id: 'cart', type: 'uml.Component', label: 'Cart', parent: 'shop', members: [{ id: 'cart.a', type: 'uml.Port', label: 'a' }, { id: 'cart.b', type: 'uml.Port', label: 'b' }] },
  { id: 'gate', type: 'uml.Component', label: 'Gate', members: [{ id: 'gate.in', type: 'uml.Port', label: 'in' }, { id: 'gate.pay', type: 'uml.Port', label: 'pay' }] },
  { id: 'bank', type: 'uml.Component', label: 'Bank', members: [{ id: 'bank.p', type: 'uml.Port', label: 'p' }] },
  { id: 'tax', type: 'uml.Component', label: 'Tax', members: [{ id: 'tax.p', type: 'uml.Port', label: 'p' }] },
  { id: 'ui', type: 'uml.Component', label: 'Ui', members: [] },
  { id: 'cat', type: 'uml.Component', label: 'Catalog', members: [{ id: 'cat.p', type: 'uml.Port', label: 'p' }, { id: 'cat.q', type: 'uml.Port', label: 'q' }] },
  { id: 'orders', type: 'uml.Interface', label: 'Orders' }, { id: 'payments', type: 'uml.Interface', label: 'Payments' }],
edges: [{ id: 'r0', type: 'uml.InterfaceRealization', from: 'tax.p', to: 'orders' }, { id: 'r1', type: 'uml.InterfaceRealization', from: 'cat.q', to: 'payments' },
  { id: 'u1', type: 'uml.Usage', from: 'gate.pay', to: 'payments' }, { id: 'a0', type: 'uml.Connector', from: 'shop', to: 'gate.in', props: { kind: 'assembly' } },
  { id: 'a1', type: 'uml.Connector', from: 'web', to: 'gate.pay', props: { kind: 'assembly' }, label: 'calls' }, { id: 'a2', type: 'uml.Connector', from: 'ui', to: 'shop', props: { kind: 'assembly' }, label: 'calls' }],
views: [{ id: 'v', diagram: 'uml.component', nodeIds: ['shop', 'web', 'cart', 'gate', 'bank', 'tax', 'ui', 'cat', 'orders', 'payments'], present: { orders: { as: 'ball' }, payments: { as: 'ball' } } }] };
// small component views (the audit's sweep): components, some nested, ports, interfaces as balls or boxes, realizations, usages, assemblies
function a70View(seed) {
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648), pick = a => a[Math.floor(rnd() * a.length)];
  const n = 3 + Math.floor(rnd() * 6), nodes = [], edges = [], present = {};
  for (let i = 0; i < n; i++) nodes.push({ id: 'c' + i, type: 'uml.Component', label: 'Comp' + i, ...(i > 1 && rnd() < .3 ? { parent: 'c' + Math.floor(rnd() * i) } : {}),
    members: Array.from({ length: Math.floor(rnd() * 3) }, (_, j) => ({ id: `c${i}.p${j}`, type: 'uml.Port', label: 'p' + j })) });
  const fi = 1 + Math.floor(rnd() * 3); for (let i = 0; i < fi; i++) { nodes.push({ id: 'i' + i, type: 'uml.Interface', label: 'Api' + i }); if (rnd() < .5) present['i' + i] = { as: 'ball' }; }
  const ends = nodes.filter(x => x.type === 'uml.Component').flatMap(c => [c.id, ...c.members.map(m => m.id)]);
  for (let i = 0; i < fi; i++) { edges.push({ id: 'r' + i, type: 'uml.InterfaceRealization', from: pick(ends), to: 'i' + i }); if (rnd() < .8) edges.push({ id: 'u' + i, type: 'uml.Usage', from: pick(ends), to: 'i' + i }); }
  const top = id => id.split('.')[0], chain = id => { const o = []; for (let p = nodes.find(x => x.id === id).parent; p; p = nodes.find(x => x.id === p).parent) o.push(p); return o; };
  for (let j = 0; j < 3; j++) { const a = pick(ends), b = pick(ends); if (top(a) === top(b) || chain(top(a)).includes(top(b)) || chain(top(b)).includes(top(a))) continue;
    edges.push({ id: 'a' + j, type: 'uml.Connector', from: a, to: b, props: { kind: 'assembly' }, ...(rnd() < .4 ? { label: 'calls' } : {}) }); }
  return { schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'uml.component', nodeIds: nodes.map(x => x.id), present, ...(rnd() < .3 ? { direction: 'down' } : {}) }] };
}
test('audit 70: no line runs through a component box that holds neither of its ends, nor over a port', () => {
  assert.deepEqual(validate(A70).filter(p => p.level === 'error'), []);
  const g = layout(A70, 'v'), b = g.families.find(f => f.id === 'shop'), u = g.edges.find(e => e._id === 'u1');
  const inside = u.pts.slice(1).some((q, i) => { const p = u.pts[i]; return Math.max(p[0], q[0]) > b.x + 1 && Math.min(p[0], q[0]) < b.x + b.w - 1 && Math.max(p[1], q[1]) > b.y + 1 && Math.min(p[1], q[1]) < b.y + b.h - 1; });
  assert.ok(!inside, `the usage Gate.pay -> Payments runs inside Shop: ${JSON.stringify(u.pts)}`);
  assert.deepEqual(check(A70, 'v').map(p => p.message).filter(s => / passes through /.test(s)), []);
  // views the sweep drew so: two lines through a box over its port, the rest a line from inside a box over the box's port with no line
  for (const seed of [1291083776, 1240753920, 854915328, 913975296, 1191617280, 2116634624, 1418468352, 1146348544, 380326144, 644896000]) {
    const m = a70View(seed); assert.deepEqual(validate(m).filter(p => p.level === 'error'), [], String(seed));
    assert.deepEqual(check(m, 'v').map(p => p.message).filter(s => / passes through | overlap/.test(s)), [], String(seed)); }
});

test('audit 76: a component is not moved where an assembly or delegation it has would break (Owner field, drop), in the rule\'s words; the Owner field leaves those out', async () => {
  const port = (id, label) => ({ id, type: 'uml.Port', label });
  const m = { schemaVersion: 2, nodes: [
    { id: 'web', type: 'uml.Component', label: 'Web', members: [port('web.out', 'out')] },
    { id: 'pay', type: 'uml.Component', label: 'Payments', members: [port('pay.in', 'in')] },
    { id: 'gw', type: 'uml.Component', label: 'Gateway', parent: 'pay', members: [port('gw.in', 'in')] },
    { id: 'other', type: 'uml.Component', label: 'Other' }, { id: 'pk', type: 'uml.Package', label: 'Shop' }],
  edges: [E('a1', 'Connector', 'web.out', 'pay.in', { kind: 'assembly' }), E('d1', 'Connector', 'pay.in', 'gw.in', { kind: 'delegation' })],
  views: [{ id: 'c', diagram: 'uml.component', nodeIds: ['web', 'pay', 'gw', 'other', 'pk'] }] }, Vw = m.views[0];
  const errs = x => validate(x).filter(p => p.level === 'error').map(p => p.message);
  assert.deepEqual(errs(m), []);
  const assembly = { error: 'An assembly joins two components or their ports, neither inside the other' }, delegation = { error: 'A delegation joins a component\'s port with a component or port inside it' };
  assert.deepEqual(T.edits.owner(m, Vw, 'web', 'pay'), assembly);
  assert.deepEqual(T.edits.owner(m, Vw, 'web', 'gw'), assembly, 'inside Payments all the same');
  assert.deepEqual(T.edits.owner(m, Vw, 'pay', 'web'), assembly, 'either way round');
  assert.deepEqual(T.edits.owner(m, Vw, 'gw', null), delegation, 'out of Payments: its delegation no longer runs inward');
  assert.deepEqual(T.edits.owner(m, Vw, 'gw', 'other'), delegation);
  for (const [id, p] of [['web', 'other'], ['web', 'pk'], ['web', null], ['pay', 'pk'], ['other', 'pay']]) assert.equal(T.edits.owner(m, Vw, id, p), null, `${id} -> ${p}`);
  assert.deepEqual(errs(apply(m, [{ op: 'reparent', id: 'pay', parent: 'pk' }])), [], 'a package is no component: the assembly stands');
  assert.deepEqual(T.owners(m, m.nodes.find(n => n.id === 'web')).map(o => o.id), ['other', 'pk']);
  assert.deepEqual(T.owners(m, m.nodes.find(n => n.id === 'gw')).map(o => o.id), ['pay'], 'only where it is: its delegation');
  // a drop into Payments' box: cpMoveTo gives null for a component, and the owner hook refuses it on the hint line
  await import('../src/typed/edit.js');
  const { typedEditor } = await import('../src/canvas/edit.js');
  const drop = (id, into) => { const got = [], status = [];
    const I = typedEditor({ root: { addEventListener() {} }, stage: { addEventListener() {} }, can: () => true, say() {}, status: s => status.push(s), emit: c => got.push(...c), view: () => 'c', model: () => m,
      picked: () => [], sel: () => null, geo: () => ({ byId: {}, nodes: [], edges: [], families: [] }), cam: () => null, focus() {}, touch() {} });
    return { ok: I.drop({ id, x: 0, y: 0, w: 100, h: 40, col: 0, row: 0 }, { x: 50, y: 20, col: 0, row: 0 }, into, null), got, status }; };
  const d = drop('web', 'pay');
  assert.equal(d.ok, false); assert.deepEqual(d.got, []); assert.deepEqual(d.status, [assembly.error]);
  assert.deepEqual(drop('web', 'other').got.filter(c => c.op === 'reparent'), [{ op: 'reparent', id: 'web', parent: 'other' }]);
  // the shipped example
  assert.deepEqual(T.edits.owner(CM, CM.views.find(v => v.id === V), 'shop-api', 'payment-provider-component'), assembly);
  assert.deepEqual(T.edits.owner(CM, CM.views.find(v => v.id === V), 'checkout-component', 'storefront-component'), delegation);
});

test('audit 78: an interface or package is not moved into a package that holds one of its name (Owner field, drop): refused in the class view\'s words, and the Owner field leaves it out', async () => {
  await import('../src/uml/class.js');
  const m = { schemaVersion: 2, nodes: [{ id: 'billing', type: 'uml.Package', label: 'Billing' }, { id: 'pay1', type: 'uml.Interface', label: 'Payments', parent: 'billing' },
    { id: 'pay2', type: 'uml.Interface', label: 'Payments' }, { id: 'svc', type: 'uml.Component', label: 'Checkout' }, { id: 'other', type: 'uml.Package', label: 'Other' },
    { id: 'k', type: 'uml.Package', label: 'Billing', parent: 'other' }, { id: 'cl', type: 'uml.Class', label: 'Payments', parent: 'other' }],
  edges: [], views: [{ id: 'comp', diagram: 'uml.component', nodeIds: ['billing', 'pay1', 'pay2', 'svc', 'other', 'k', 'cl'] }, { id: 'cls', diagram: 'uml.class', nodeIds: ['billing', 'pay1', 'pay2', 'other', 'k', 'cl'] }] };
  const errs = x => validate(x).filter(p => p.level === 'error').map(p => p.rule), by = id => m.nodes.find(n => n.id === id);
  for (const v of m.views) { const D = diagramOf(v);
    assert.deepEqual(D.edits.owner(m, v, 'pay2', 'billing'), { error: 'Billing has a classifier named Payments already' }, v.id);
    assert.deepEqual(D.edits.owner(m, v, 'pay2', 'other'), { error: 'Other has a classifier named Payments already' }, `${v.id}: an interface and a class of one name`);
    assert.deepEqual(D.edits.owner(m, v, 'k', null), { error: 'The model has a package named Billing already' }, v.id);
    assert.equal(D.edits.owner(m, v, 'k', 'billing'), null, `${v.id}: the default, a package of a name its new owner holds not`);
    assert.deepEqual(D.owners(m, by('pay2'), v).map(o => o.id), ['k'], `${v.id}: not billing nor other, which hold its name`);
    assert.deepEqual(D.owners(m, by('k'), v).map(o => o.id), ['billing', 'other', ...(v.id === 'cls' ? ['k'] : [])], v.id); } // the class view's lists itself, which the page leaves out
  assert.ok(errs(apply(m, [{ op: 'reparent', id: 'pay2', parent: 'billing' }])).includes('classifier-names'), 'what the hook keeps away');
  // this model and a component type's fixture: each owner the field offers, and the top, is accepted only where validate() adds no name error
  for (const [f, EX] of [['the model above', m], ['uml-component.json', JSON.parse(readFileSync(new URL('fixtures/uml-component.json', import.meta.url)))]]) {
    const base = new Set(validate(EX).filter(p => p.level === 'error').map(p => p.message));
    for (const v of EX.views.filter(v => v.diagram === 'uml.component')) for (const x of EX.nodes.filter(n => (v.nodeIds || []).includes(n.id))) { const os = T.owners(EX, x, v); if (!Array.isArray(os)) continue;
      for (const o of [...os, { id: null }]) { if ((x.parent ?? null) === o.id || T.edits.owner(EX, v, x.id, o.id)) continue;
        const fresh = validate(apply(EX, [{ op: 'reparent', id: x.id, parent: o.id }])).filter(p => p.level === 'error' && !base.has(p.message) && /-names$/.test(p.rule));
        assert.deepEqual(fresh, [], `${f} ${v.id}: ${x.id} -> ${o.id}`); } } }
});
// audit 80 finding 1: laid out right, a usage out of a component box (Order) to a ball left the box, and the fold of a notch
// near its start (unhook, src/typed/layout.js) moved a run back inside the box. A fold now draws no line through a card or
// back inside its own box that the route had not
test('audit 80: a line out of a component box to a ball does not run back inside the box, right and down', () => {
  const m = {"schemaVersion":2,"nodes":[{"id":"c0","type":"uml.Component","label":"Order","members":[{"id":"c0.p","type":"uml.Port","label":"api"}]},{"id":"c1","type":"uml.Component","label":"Customer","members":[{"id":"c1.p","type":"uml.Port","label":"api"}],"parent":"c0"},{"id":"c2","type":"uml.Component","label":"Payment gateway"},{"id":"c4","type":"uml.Interface","label":"Shipping"},{"id":"c7","type":"uml.Component","label":"Stock"},{"id":"c8","type":"uml.Interface","label":"Auth"},{"id":"c9","type":"uml.Component","label":"Notifier","members":[{"id":"c9.p","type":"uml.Port","label":"api"}]},{"id":"c10","type":"uml.Component","label":"Ledger"}],"edges":[{"id":"e1","type":"uml.Usage","from":"c10","to":"c4"},{"id":"e2","type":"uml.Connector","from":"c9.p","to":"c1","props":{"kind":"assembly"}},{"id":"e3","type":"uml.Usage","from":"c0","to":"c4"},{"id":"e4","type":"uml.Usage","from":"c9.p","to":"c8"},{"id":"e5","type":"uml.Usage","from":"c10","to":"c8"},{"id":"e6","type":"uml.Usage","from":"c7","to":"c8"},{"id":"e8","type":"uml.Connector","from":"c2","to":"c9.p","props":{"kind":"assembly"}},{"id":"e10","type":"uml.Connector","from":"c9","to":"c7","props":{"kind":"assembly"}}],"views":[{"id":"v","diagram":"uml.component","nodeIds":["c0","c1","c2","c4","c7","c8","c9","c10"],"present":{"c4":{"as":"ball"},"c8":{"as":"ball"}},"direction":"right"}]};
  for (const dir of ['right', 'down']) { m.views[0].direction = dir;
    assert.deepEqual(validate(m), [], dir);
    assert.deepEqual(check(m, 'v').map(p => p.message).filter(x => / runs back inside | passes through card /.test(x)), [], dir); }
});
// audit 81 finding 1: a ring of three components with a leaf (laid out down), or with two leaves (right and by default), took
// the ring's return line round the side a leaf's line leaves by, and the two crossed. Component views take audit 70's side swap
// (dg.sideSwap: two crossing lines out of one side of a card swap their ports), kept only where check() says no more of the
// view, judged against the view laid out without swaps through every other try (FAR's among them)
test('audit 81: a ring of components with leaves draws no crossing, by default, right and down', () => {
  const C = (labels, pairs) => ({ schemaVersion: 2, nodes: labels.map((label, i) => ({ id: 'n' + i, type: 'uml.Component', label })), edges: pairs.map(([a, b], i) => E('e' + i, 'Usage', 'n' + a, 'n' + b)),
    views: [{ id: 'v', diagram: 'uml.component', nodeIds: labels.map((_, i) => 'n' + i) }] });
  const cases = [C(['Storefront', 'Orders', 'Payments', 'Search'], [[0, 1], [1, 2], [0, 3], [2, 0]]), C(['Storefront', 'Orders', 'Payments', 'Search', 'Mailer'], [[0, 1], [1, 2], [0, 3], [1, 4], [2, 0]]),
    // trees of components with one more usage, from the audit's sweep, that crossed before
    C(['N0', 'N1', 'N2', 'N3', 'N4', 'N5', 'N6', 'N7'], [[0, 1], [1, 2], [1, 3], [2, 4], [2, 5], [5, 6], [3, 7], [4, 1]]), C(['N0', 'N1', 'N2', 'N3', 'N4', 'N5'], [[0, 1], [0, 2], [2, 3], [2, 4], [2, 5], [0, 3]]),
    C(['N0', 'N1', 'N2', 'N3', 'N4', 'N5', 'N6', 'N7'], [[0, 1], [1, 2], [0, 3], [0, 4], [3, 5], [2, 6], [3, 7], [2, 0]])];
  cases.forEach((m, k) => { assert.deepEqual(validate(m).filter(p => p.level === 'error'), [], `case ${k}`);
    for (const dir of [undefined, 'right', 'down']) assert.deepEqual(check(dir ? withDir(m, dir) : m, 'v').map(p => p.message), [], `case ${k} ${dir || 'default'}`); });
});
// audit 81 finding 3: the box pass's last round (layered.js, audit 80: a line with an end on a box, each end tried on each side
// of its box) judged a try by crossings, titles crossed and boxes run through summed, and so traded a line through a box for
// three more crossings in this boxed component view. Each is counted alone now: none may rise
test('audit 81: the box pass\'s last round draws no more crossings for a line out of a box, right and down', () => {
  const m = {"schemaVersion":2,"nodes":[{"id":"n0","type":"uml.Component","label":"Order"},{"id":"n1","type":"uml.Component","label":"Payment gateway"},{"id":"n2","type":"uml.Component","label":"Invoice","parent":"n1"},{"id":"n3","type":"uml.Interface","label":"Stock","parent":"n0"},{"id":"n4","type":"uml.Component","label":"Auth","parent":"n0"},{"id":"n5","type":"uml.Component","label":"Notifier","parent":"n1"},{"id":"n6","type":"uml.Component","label":"Ledger"},{"id":"n7","type":"uml.Component","label":"Catalog","parent":"n6"},{"id":"n8","type":"uml.Component","label":"Basket","parent":"n0"},{"id":"n9","type":"uml.Component","label":"Customer","parent":"n5"},{"id":"n10","type":"uml.Component","label":"Shipping","parent":"n8"},{"id":"n11","type":"uml.Component","label":"Audit","parent":"n6"},{"id":"n12","type":"uml.Component","label":"Order12","parent":"n0"}],"edges":[{"id":"e0","type":"uml.Usage","from":"n3","to":"n9"},{"id":"e1","type":"uml.Usage","from":"n7","to":"n1","label":"sends"},{"id":"e3","type":"uml.Usage","from":"n4","to":"n10","label":"sends"},{"id":"e4","type":"uml.Usage","from":"n12","to":"n8"},{"id":"e5","type":"uml.Usage","from":"n12","to":"n3","label":"uses"},{"id":"e6","type":"uml.Usage","from":"n3","to":"n4","label":"sends"},{"id":"e7","type":"uml.Usage","from":"n6","to":"n12","label":"sends"},{"id":"e8","type":"uml.Usage","from":"n5","to":"n8","label":"uses"},{"id":"e9","type":"uml.Usage","from":"n11","to":"n7","label":"places"},{"id":"e10","type":"uml.Usage","from":"n3","to":"n1"},{"id":"e11","type":"uml.Usage","from":"n12","to":"n6"}],"views":[{"id":"v","diagram":"uml.component","nodeIds":["n0","n1","n2","n3","n4","n5","n6","n7","n8","n9","n10","n11","n12"]}]};
  assert.deepEqual(validate(m).filter(p => p.level === 'error'), []);
  for (const dir of ['right', 'down']) { const ps = check(withDir(m, dir), 'v', { throughBoxes: true }).map(p => p.message);
    assert.ok(ps.filter(x => / cross$/.test(x)).length <= 3 && ps.length <= 4, `${dir}: ${ps.join(' | ')}`); }
});

test('cpConnect refuses Dependency and Usage between a component and its own port or sibling ports', async () => {
  const { execFileSync } = await import('node:child_process');
  const { resolve } = await import('node:path');
  const m = {
    schemaVersion: 2,
    nodes: [
      { id: 'c1', type: 'uml.Component', label: 'Comp1', members: [{ id: 'p1', type: 'uml.Port', label: 'p1' }, { id: 'p2', type: 'uml.Port', label: 'p2' }] },
      { id: 'inner', type: 'uml.Component', label: 'Inner', parent: 'c1' },
      { id: 'c2', type: 'uml.Component', label: 'Comp2' },
      { id: 'u1', label: 'Untyped', members: [{ id: 'up1', type: 'uml.Port', label: 'up1' }] },
    ],
    edges: [],
    views: [{ id: 'v', diagram: 'uml.component', nodeIds: ['c1', 'inner', 'c2', 'u1'] }],
  };
  const v = m.views[0], line = label => T.lines.find(l => l.label === label);
  for (const kind of ['Dependency', 'Usage']) {
    for (const [f, t] of [['p1', 'c1'], ['c1', 'p1'], ['p1', 'p2'], ['p1', 'p1'], ['up1', 'u1'], ['up1', 'up1']]) {
      const r = T.edits.connect(m, v, f, t, null, line(kind));
      assert.ok(r && typeof r.error === 'string', `${kind} ${f} -> ${t}: ${JSON.stringify(r)}`);
    }
    assert.equal(T.edits.connect(m, v, 'c1', 'c1', null, line(kind)), null, `${kind} c1 -> c1 (no ports) stays allowed`);
    assert.equal(T.edits.connect(m, v, 'p1', 'c2', null, line(kind)), null, `${kind} p1 -> c2 allowed`);
  }
  const edit = step => JSON.parse(execFileSync(process.execPath, [resolve('umlimator_edit.mjs')], {
    input: JSON.stringify({ model: m, steps: [step] }),
    encoding: 'utf8',
  }));
  for (const type of ['Dependency', 'Usage']) {
    for (const [from, to] of [['p1', 'c1'], ['p1', 'p2'], ['up1', 'u1']]) {
      const res = edit({ tool: 'connect', view: 'v', from, to, type, id: 'e_bad' });
      assert.ok(typeof res.error === 'string' && res.error.length > 0, `${type} ${from} -> ${to}: ${JSON.stringify(res)}`);
    }
  }
  const ok = edit({ tool: 'connect', view: 'v', from: 'p1', to: 'c2', type: 'Dependency', id: 'e_ok' });
  assert.ok(!ok.error && ok.model.edges.some(e => e.id === 'e_ok'));
});

test('tablesOf() scales near-linearly on uml.component with ports and artifacts (timed)', () => {
  const make = (n, own = false) => {
    const nodes = [], edges = [], nodeIds = [], pairs = Math.floor(n / 3);
    for (let i = 0; i < pairs; i++) {
      const c = 'c' + i, ii = 'i' + i, a = 'a' + i, p = `${c}.p`;
      nodes.push(
        { id: c, type: 'uml.Component', label: 'Comp' + i, members: [{ id: p, type: 'uml.Port', label: 'p' }] },
        { id: ii, type: 'uml.Interface', label: 'Api' + i },
        { id: a, type: 'uml.Artifact', label: 'art' + i },
      );
      edges.push(
        { id: 'r' + i, type: 'uml.InterfaceRealization', from: p, to: ii },
        { id: 'm' + i, type: 'uml.Manifestation', from: a, to: c },
      );
      nodeIds.push(c, ii, a);
    }
    return own
      ? { schemaVersion: 2, nodes: [], edges, views: [{ id: 'v', diagram: 'uml.component', nodeIds, nodes }] }
      : { schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'uml.component', nodeIds }] };
  };
  const run = (n, own = false) => {
    const m = make(n, own), ctx = mapContext(m), v = ctx.V.v;
    const g = { nodes: v.nodeIds.map((id, i) => ({ id, label: m.nodes[i]?.label || v.nodes[i].label })), edges: ctx.viewEdges(v) };
    const t0 = performance.now();
    const ts = tablesOf(ctx, v, g);
    return [performance.now() - t0, ts];
  };
  run(60); run(60, true);
  const [tq, tsq] = run(450), [tf, tsf] = run(1800);
  const ratio = tf / Math.max(tq, 1);
  console.log(`# component tablesOf 450=${tq.toFixed(1)}ms 1800=${tf.toFixed(1)}ms (${ratio.toFixed(2)}x)`);
  assert.equal(tsq[0].rows.length, 450);
  assert.equal(tsf[0].rows.length, 1800);
  assert.ok(tsf[0].rows[0].includes('provides Api0') && tsf[0].rows[2].includes('manifests Comp0'));
  assert.ok(ratio < 8, `expected near-linear growth (< 8x for 4x), got ${ratio.toFixed(2)}x (${tq.toFixed(1)}ms -> ${tf.toFixed(1)}ms)`);

  const [, tso] = run(12, true);
  assert.equal(tso[0].rows.length, 12);
  assert.ok(tso[0].rows[0].includes('provides Api0') && tso[0].rows[2].includes('manifests Comp0') && tso[0].rows[0].includes('Component'));
  // cache invalidates cleanly when view.nodes changes in place
  const mMut = make(6, true), ctxMut = mapContext(mMut), vMut = ctxMut.V.v;
  tablesOf(ctxMut, vMut, { nodes: vMut.nodeIds.map((id, i) => ({ id, label: vMut.nodes[i].label })), edges: ctxMut.viewEdges(vMut) });
  const extra = { id: 'extra', type: 'uml.Interface', label: 'ExtraApi' };
  vMut.nodes.push(extra);
  vMut.nodeIds.push('extra');
  ctxMut.N.extra = extra;
  ctxMut.D.edges.push({ _id: 're', id: 're', type: 'uml.InterfaceRealization', from: 'c0.p', to: 'extra' });
  const tsMut = tablesOf(ctxMut, vMut, { nodes: vMut.nodeIds.map(id => ({ id, label: vMut.nodes.find(n => n.id === id).label })), edges: ctxMut.viewEdges(vMut) });
  assert.ok(tsMut[0].rows[0].includes('provides Api0, ExtraApi'));
});

test('audit 86 [5]: uml.component add, rename, and Name field refuse duplicate sibling uml.Package and uml.Interface names', async () => {
  const { spawnSync } = await import('node:child_process');
  const m = {
    schemaVersion: 2,
    nodes: [
      { id: 'pkg1', type: 'uml.Package', label: 'App' },
      { id: 'pkg2', type: 'uml.Package', label: 'Infra' },
      { id: 'prof1', type: 'uml.Profile', label: 'Conv' },
      { id: 'i1', type: 'uml.Interface', label: 'Api' },
      { id: 'iOther', type: 'uml.Interface', label: 'Metrics' },
      { id: 'c1', type: 'uml.Class', label: 'Svc' },
      { id: 'comp1', type: 'uml.Component', label: 'Web' },
      { id: 'u1', label: 'Gateway' },
      { id: 'sub1', type: 'uml.Package', label: 'Sub', parent: 'pkg1' },
      { id: 'sub2', type: 'uml.Package', label: 'Other', parent: 'pkg1' },
      { id: 'i2', type: 'uml.Interface', label: 'Store', parent: 'pkg1' },
      { id: 'c2', type: 'uml.Class', label: 'Repo', parent: 'pkg1' },
      { id: 'comp2', type: 'uml.Component', label: 'Worker', parent: 'pkg1' },
    ],
    edges: [],
    views: [{ id: 'v', diagram: 'uml.component', nodeIds: ['pkg1', 'pkg2', 'prof1', 'i1', 'iOther', 'c1', 'comp1', 'u1', 'sub1', 'sub2', 'i2', 'c2', 'comp2'] }],
  };
  const v = m.views[0];

  assert.equal(typeof T.edits.field, 'function');

  // Direct edits.add refuses duplicate uml.Package and uml.Interface (before Ball/Rectangle picker)
  assert.deepEqual(T.edits.add(m, v, { type: 'uml.Package' }, 'App', {}), { error: 'The model has a package named App already' });
  assert.deepEqual(T.edits.add(m, v, { type: 'uml.Package' }, 'Conv', {}), { error: 'The model has a package named Conv already' });
  assert.deepEqual(T.edits.add(m, v, { type: 'uml.Package' }, 'Sub', { box: 'pkg1' }), { error: 'App has a package named Sub already' });
  assert.deepEqual(T.edits.add(m, v, { type: 'uml.Interface' }, 'Api', {}), { error: 'The model has a classifier named Api already' });
  assert.deepEqual(T.edits.add(m, v, { type: 'uml.Interface' }, 'Svc', {}), { error: 'The model has a classifier named Svc already' });
  assert.deepEqual(T.edits.add(m, v, { type: 'uml.Interface' }, 'Store', { box: 'pkg1' }), { error: 'App has a classifier named Store already' });
  assert.deepEqual(T.edits.add(m, v, { type: 'uml.Interface' }, 'Repo', { box: 'pkg1' }), { error: 'App has a classifier named Repo already' });

  // Non-duplicate Interfaces and Interfaces matching uml.Component / untyped nodes still offer the Ball/Rectangle picker
  for (const okLabel of ['Web', 'Gateway', 'Store', 'Auth']) {
    const res = T.edits.add(m, v, { type: 'uml.Interface' }, okLabel, {});
    assert.ok(res && Array.isArray(res.pick), `expected Ball/Rectangle picker for ${okLabel}`);
  }
  assert.equal(T.edits.add(m, v, { type: 'uml.Package' }, 'Sub', {}), null);
  assert.equal(T.edits.add(m, v, { type: 'uml.Component' }, 'Api', {}), null);

  // Direct edits.rename and edits.field refuse duplicate Package and Interface/Class sibling names
  for (const [id, next, expected] of [
    ['pkg2', 'App', 'The model has a package named App already'],
    ['pkg2', 'Conv', 'The model has a package named Conv already'],
    ['prof1', 'App', 'The model has a package named App already'],
    ['sub2', 'Sub', 'App has a package named Sub already'],
    ['i1', 'Svc', 'The model has a classifier named Svc already'],
    ['iOther', 'Api', 'The model has a classifier named Api already'],
    ['c1', 'Api', 'The model has a classifier named Api already'],
    ['i2', 'Repo', 'App has a classifier named Repo already'],
  ]) {
    assert.deepEqual(T.edits.rename(m, v, id, next), { error: expected }, `rename ${id} -> ${next}`);
    assert.deepEqual(T.edits.field(m, v, id, 'label', next), { error: expected }, `field string ${id} -> ${next}`);
    assert.deepEqual(T.edits.field(m, v, id, ['label'], next), { error: expected }, `field path ${id} -> ${next}`);
  }

  // Allowed renames and field edits: Components, untyped elements, unique names, same name, and non-label fields
  assert.equal(T.edits.rename(m, v, 'i1', 'Web'), null);
  assert.equal(T.edits.rename(m, v, 'i1', 'FreshApi'), null);
  assert.equal(T.edits.rename(m, v, 'comp1', 'Api'), null);
  assert.equal(T.edits.rename(m, v, 'u1', 'Api'), null);
  assert.equal(T.edits.field(m, v, 'i1', 'label', '  Api  '), null);
  assert.equal(T.edits.field(m, v, 'i1', 'stereotypes', ['service']), null);

  // umlimator_edit.mjs integration on uml.component
  const edit = step => JSON.parse(spawnSync(process.execPath, [new URL('../umlimator_edit.mjs', import.meta.url).pathname], {
    input: JSON.stringify({ model: m, steps: [step] }),
    encoding: 'utf8',
  }).stdout);
  assert.match(edit({ tool: 'add_card', view: 'v', type: 'Package', label: 'App' }).error, /The model has a package named App already/);
  assert.match(edit({ tool: 'add_card', view: 'v', type: 'Interface', label: 'Api' }).error, /The model has a classifier named Api already/);
  assert.match(edit({ tool: 'add_card', view: 'v', type: 'Interface', label: 'Store', box: 'pkg1' }).error, /App has a classifier named Store already/);
  assert.match(edit({ tool: 'rename', view: 'v', id: 'pkg2', label: 'App' }).error, /The model has a package named App already/);
  assert.match(edit({ tool: 'rename', view: 'v', id: 'iOther', label: 'Api' }).error, /The model has a classifier named Api already/);
  assert.match(edit({ tool: 'set_field', view: 'v', id: 'iOther', path: 'label', value: 'Svc' }).error, /The model has a classifier named Svc already/);
  assert.match(edit({ tool: 'set_field', view: 'v', id: 'pkg2', path: 'label', value: 'Conv' }).error, /The model has a package named Conv already/);
  const okStep = edit({ tool: 'rename', view: 'v', id: 'iOther', label: 'BillingApi' });
  assert.equal(okStep.error, undefined);
});

test('audit 87 [5]: uml.component edits.field enforces member-names on classifier ports while allowing component ports', async () => {
  const { spawnSync } = await import('node:child_process');
  await import('../src/uml/class.js');
  await import('../src/typed/edit.js');
  const { typedEditor } = await import('../src/canvas/edit.js');
  const m = {
    schemaVersion: 2,
    nodes: [
      {
        id: 'c1', type: 'uml.Class', label: 'Svc',
        members: [
          { id: 'c1.p1', type: 'uml.Port', label: 'in', props: { valueType: 'Req' } },
          { id: 'c1.p2', type: 'uml.Port', label: 'out', props: { valueType: 'Res' } },
          { id: 'c1.cfg', type: 'uml.Property', label: 'cfg', props: { valueType: 'Map' } },
          { id: 'c1.run', type: 'uml.Operation', label: 'run' },
        ],
      },
      {
        id: 'k1', type: 'uml.Component', label: 'Worker',
        members: [
          { id: 'k1.p1', type: 'uml.Port', label: 'in' },
          { id: 'k1.p2', type: 'uml.Port', label: 'out' },
        ],
      },
    ],
    edges: [],
    views: [
      {
        id: 'cp', diagram: 'uml.component', nodeIds: ['c1', 'k1', 'vc'],
        nodes: [{
          id: 'vc', type: 'uml.Class', label: 'ViewCls',
          members: [
            { id: 'vc.p1', type: 'uml.Port', label: 'a' },
            { id: 'vc.p2', type: 'uml.Port', label: 'b' },
          ],
        }],
      },
      { id: 'cls', diagram: 'uml.class', nodeIds: ['c1'] },
    ],
  };
  const cpView = m.views[0];
  assert.deepEqual(validate(m), []);

  const dupErr = 'member-names: "Svc" has a member named "in" already (c1.p1): a classifier\'s members have different names';
  assert.deepEqual(T.edits.rename(m, cpView, 'c1.p2', 'in'), { error: dupErr });
  assert.deepEqual(T.edits.field(m, cpView, 'c1.p2', 'label', 'in'), { error: dupErr });
  assert.deepEqual(T.edits.field(m, cpView, 'c1.p2', ['label'], 'in'), { error: dupErr });
  assert.deepEqual(T.edits.field(m, cpView, 'c1.p2', 'label', '  in  '), { error: dupErr });
  assert.deepEqual(
    T.edits.field(m, cpView, 'c1.p2', 'label', 'cfg'),
    { error: 'member-names: "Svc" has a member named "cfg" already (c1.cfg): a classifier\'s members have different names' },
  );
  assert.deepEqual(
    T.edits.field(m, cpView, 'vc.p2', 'label', 'a'),
    { error: 'member-names: "ViewCls" has a member named "a" already (vc.p1): a classifier\'s members have different names' },
  );

  // Allowed edits: matching an operation (distinct memberKey), same name, unique name, non-label field, or uml.Component ports
  assert.equal(T.edits.field(m, cpView, 'c1.p2', 'label', 'run'), null);
  assert.equal(T.edits.field(m, cpView, 'c1.p2', 'label', 'out'), null);
  assert.equal(T.edits.field(m, cpView, 'c1.p2', 'label', '  out  '), null);
  assert.equal(T.edits.field(m, cpView, 'c1.p2', 'label', 'reply'), null);
  assert.equal(T.edits.field(m, cpView, 'c1.p2', 'props.valueType', 'in'), null);
  assert.equal(T.edits.field(m, cpView, 'c1.p2', ['props', 'valueType'], 'in'), null);
  assert.equal(T.edits.field(m, cpView, 'k1.p2', 'label', 'in'), null);

  // Canvas typedEditor integration
  const status = [], emitted = [];
  const ed = typedEditor({
    can: () => true, say: () => {}, status: s => status.push(s),
    emit: cmds => { emitted.push(...cmds); return true; },
    model: () => m, view: () => 'cp',
    geo: () => ({ nodes: [], edges: [], byId: {} }),
    sel: () => ({ type: 'node', id: 'c1.p2' }),
    picked: () => [], svg: () => null, cam: () => null,
    root: { addEventListener() {} }, stage: { addEventListener() {} }, focus: () => {}, touch: () => {},
  });
  assert.equal(ed.field('c1.p2', 'label', 'in', () => { emitted.push({ op: 'set' }); return true; }), false);
  assert.deepEqual(emitted, []);
  assert.deepEqual(status, [dupErr]);

  // umlimator_edit.mjs integration
  const edit = step => JSON.parse(spawnSync(process.execPath, [new URL('../umlimator_edit.mjs', import.meta.url).pathname], {
    input: JSON.stringify({ model: m, steps: [step] }),
    encoding: 'utf8',
  }).stdout);
  assert.match(edit({ tool: 'rename', view: 'cp', id: 'c1.p2', label: 'in' }).error, /member-names:/);
  assert.match(edit({ tool: 'set_field', view: 'cp', id: 'c1.p2', path: 'label', value: 'in' }).error, /member-names:/);
  assert.match(edit({ tool: 'set_field', view: 'cp', id: 'c1.p2', path: 'label', value: '  in  ' }).error, /member-names:/);
  const okClass = edit({ tool: 'set_field', view: 'cp', id: 'c1.p2', path: 'label', value: 'reply' });
  assert.equal(okClass.error, undefined);
  assert.deepEqual(validate(okClass.model), []);
  const okComp = edit({ tool: 'set_field', view: 'cp', id: 'k1.p2', path: 'label', value: 'in' });
  assert.equal(okComp.error, undefined);
});

test('audit 87 [6]: uml.component validate() and cpOwner() scale near-linearly on deeply nested components with connectors (timed)', () => {
  const mkNested = n => {
    const h = n >> 1, nodes = [], edges = [];
    for (let i = 0; i < h; i++) nodes.push({
      id: 'a' + i, type: 'uml.Component', label: 'A' + i,
      ...(i ? { parent: 'a' + (i - 1) } : {}),
      members: [{ id: 'pa' + i, type: 'uml.Port', label: 'p' }],
    });
    for (let i = 0; i < h; i++) nodes.push({
      id: 'b' + i, type: 'uml.Component', label: 'B' + i,
      ...(i ? { parent: 'b' + (i - 1) } : {}),
      members: [{ id: 'pb' + i, type: 'uml.Port', label: 'p' }],
    });
    for (let i = 0; i < h; i++) edges.push({
      id: 'e' + i, type: 'uml.Connector', from: 'pa' + i, to: 'pb' + i, props: { kind: 'assembly' },
    });
    return { schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'uml.component', nodeIds: nodes.map(x => x.id) }] };
  };
  const best = (fn, k = 3) => { let b = Infinity, out; for (let i = 0; i < k; i++) { const t0 = performance.now(); out = fn(); b = Math.min(b, performance.now() - t0); } return [b, out]; };

  const warm = mkNested(100);
  validate(warm);
  T.edits.owner(warm, warm.views[0], 'a25', 'b0');

  const mQ = mkNested(500), mF = mkNested(2000);
  const [vq, pq] = best(() => validate(mQ)), [vf, pf] = best(() => validate(mF));
  assert.deepEqual(pq, []);
  assert.deepEqual(pf, []);
  const vRatio = vf / Math.max(vq, 0.5);
  console.log(`# component nested validate 500=${vq.toFixed(1)}ms 2000=${vf.toFixed(1)}ms (${vRatio.toFixed(2)}x)`);
  assert.ok(vRatio < 8, `expected near-linear validate() growth (< 8x for 4x), got ${vRatio.toFixed(2)}x (${vq.toFixed(1)}ms -> ${vf.toFixed(1)}ms)`);

  // Invalid assembly connector between ancestor and deep descendant is still flagged
  const bad = mkNested(40);
  bad.edges.push({ id: 'bad', type: 'uml.Connector', from: 'pa0', to: 'pa19', props: { kind: 'assembly' } });
  assert.deepEqual(validate(bad).filter(p => p.rule === 'assembly-ends').map(p => p.ids[0]), ['bad']);

  const oQ = mkNested(250), oF = mkNested(1000);
  const [oq, rq] = best(() => [
    T.edits.owner(oQ, oQ.views[0], 'a1', 'b0'),
    T.edits.owner(oQ, oQ.views[0], 'a1', 'b124'),
  ]);
  const [of, rf] = best(() => [
    T.edits.owner(oF, oF.views[0], 'a1', 'b0'),
    T.edits.owner(oF, oF.views[0], 'a1', 'b499'),
  ]);
  assert.equal(rq[0], null);
  assert.deepEqual(rq[1], { error: 'An assembly joins two components or their ports, neither inside the other' });
  assert.deepEqual(rf, rq);
  const oRatio = of / Math.max(oq, 0.5);
  console.log(`# component nested cpOwner 250=${oq.toFixed(1)}ms 1000=${of.toFixed(1)}ms (${oRatio.toFixed(2)}x)`);
  assert.ok(oRatio < 8, `expected near-linear cpOwner() growth (< 8x for 4x), got ${oRatio.toFixed(2)}x (${oq.toFixed(1)}ms -> ${of.toFixed(1)}ms)`);
});

test('audit 87 [6]: cpPlace() scales near-linearly on deeply nested component hierarchies with links (timed)', async () => {
  const { cpPlace } = await import('../src/uml/component.js');
  const { ownersOn } = await import('../src/uml/owners.js');
  const mkPlace = n => {
    const h = n >> 1, nodes = [], edges = [];
    for (let i = 0; i < h; i++) nodes.push({ id: 'a' + i, type: 'uml.Component', label: 'A' + i, ...(i ? { parent: 'a' + (i - 1) } : {}) });
    for (let i = 0; i < h; i++) nodes.push({ id: 'b' + i, type: 'uml.Component', label: 'B' + i, ...(i ? { parent: 'b' + (i - 1) } : {}) });
    for (let i = 0; i < h; i++) edges.push({ id: 'e' + i, type: 'uml.Connector', from: 'a' + i, to: 'b' + i, props: { kind: 'assembly' } });
    const m = { schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'uml.component', nodeIds: nodes.map(x => x.id) }] };
    const pic = ownersOn(m, m.views[0], { boxTypes: ['uml.Component', 'uml.Package'] });
    const lines = edges.map(e => ({ e, f: { at: e.from, port: null }, t: { at: e.to, port: null }, kind: 'assembly' }));
    return { pic, lines, h };
  };
  const best = (fn, k = 3) => { let b = Infinity, out; for (let i = 0; i < k; i++) { const t0 = performance.now(); out = fn(); b = Math.min(b, performance.now() - t0); } return [b, out]; };

  const w = mkPlace(60);
  cpPlace(w.pic, w.lines);

  const q = mkPlace(125), f = mkPlace(500);
  const [tq, pq] = best(() => cpPlace(q.pic, q.lines));
  const [tf, pf] = best(() => cpPlace(f.pic, f.lines));
  const ratio = tf / Math.max(tq, 0.5);
  console.log(`# component cpPlace 125=${tq.toFixed(1)}ms 500=${tf.toFixed(1)}ms (${ratio.toFixed(2)}x)`);
  assert.ok(ratio < 8, `expected near-linear cpPlace() growth (< 8x for 4x), got ${ratio.toFixed(2)}x (${tq.toFixed(1)}ms -> ${tf.toFixed(1)}ms)`);
  assert.ok(pq['b' + (q.h - 1)][0] > pq['a' + (q.h - 1)][0]);
  assert.ok(pf['b' + (f.h - 1)][0] > pf['a' + (f.h - 1)][0]);

  const big = mkPlace(2000);
  const pBig = cpPlace(big.pic, big.lines);
  assert.ok(pBig['b' + (big.h - 1)][0] > pBig['a' + (big.h - 1)][0]);

  // Verify o.under + o.anchor + o.zone with nested sub-boxes still resolves leaf positions accurately
  const uPic = {
    open: new Set(['sub']),
    holds: g => (g === null ? ['sub', 'end', 'note'] : g === 'sub' ? ['s1', 's2'] : []),
    owner: x => (x === 's1' || x === 's2' ? 'sub' : null),
  };
  const uLines = [{ f: { at: 's1' }, t: { at: 's2' } }, { f: { at: 's2' }, t: { at: 'end' } }];
  const uPos = cpPlace(uPic, uLines, {}, { anchor: new Set(['s1', 's2', 'end']), zone: { end: 'last' }, under: { note: ['s2'] } });
  assert.equal(uPos.note[0], uPos.s2[0]);
  assert.ok(uPos.note[1] > uPos.s2[1]);
});

test('audit 88 [5]: cpOwner enforces component and package owner kinds matching cpOwners, and cpRename checks classifier member-names', async () => {
  const { spawnSync } = await import('node:child_process');
  const { cpOwner } = await import('../src/uml/component.js');
  const edit = (model, step) => JSON.parse(spawnSync(process.execPath, [new URL('../umlimator_edit.mjs', import.meta.url).pathname], {
    input: JSON.stringify({ model, steps: [step] }),
    encoding: 'utf8',
  }).stdout);

  const m = {
    schemaVersion: 2,
    nodes: [
      { id: 'pkg', type: 'uml.Package', label: 'Shop' },
      { id: 'comp1', type: 'uml.Component', label: 'API', members: [{ id: 'comp1.p1', type: 'uml.Port', label: 'in' }, { id: 'comp1.p2', type: 'uml.Port', label: 'out' }] },
      { id: 'comp2', type: 'uml.Component', label: 'Worker' },
      { id: 'raw', label: 'RawComp' },
      { id: 'iface', type: 'uml.Interface', label: 'Orders', members: [{ id: 'iface.m1', type: 'uml.Operation', label: 'list' }, { id: 'iface.m2', type: 'uml.Operation', label: 'get' }] },
      { id: 'art', type: 'uml.Artifact', label: 'api.jar' },
      { id: 'cmt', type: 'uml.Comment', label: 'Note' },
      { id: 'cls', type: 'uml.Class', label: 'Helper', members: [{ id: 'cls.a', type: 'uml.Property', label: 'x' }, { id: 'cls.b', type: 'uml.Property', label: 'y' }] },
      { id: 'prof', type: 'uml.Profile', label: 'Prof' },
      { id: 'st', type: 'uml.Stereotype', label: 'service', parent: 'prof' },
    ],
    edges: [],
    views: [
      { id: 'v', diagram: 'uml.component', nodeIds: ['pkg', 'comp1', 'comp2', 'raw', 'iface', 'art', 'cmt', 'cls', 'prof', 'st'] },
    ],
  };
  const v = m.views[0];

  // Components and untyped nodes: component-owner error for anything other than Component or Package
  for (const id of ['comp1', 'raw']) {
    for (const bad of ['iface', 'art', 'cmt', 'cls', 'prof']) {
      const r = cpOwner(m, v, id, bad);
      assert.ok(r && /^component-owner: .*: a component's owner is a component or a package$/.test(r.error), `${id} -> ${bad}: ${JSON.stringify(r)}`);
      assert.match(edit(m, { tool: 'move_to_box', view: 'v', id, box: bad }).error, /^move_to_box: component-owner:/);
    }
    assert.equal(cpOwner(m, v, id, 'comp2'), null, `${id} -> comp2`);
    assert.equal(cpOwner(m, v, id, 'pkg'), null, `${id} -> pkg`);
    assert.equal(cpOwner(m, v, id, null), null, `${id} -> null`);
  }

  // Interfaces, artifacts, packages, comments, classes: Package owner only (never Component or non-package)
  for (const id of ['iface', 'art', 'pkg', 'cmt', 'cls']) {
    for (const bad of ['comp1', 'raw', 'iface', 'art', 'cmt', 'cls', 'prof']) {
      if (id === bad) continue;
      const r = cpOwner(m, v, id, bad);
      assert.ok(r && /its owner is a package$/.test(r.error), `${id} -> ${bad}: ${JSON.stringify(r)}`);
      assert.match(edit(m, { tool: 'move_to_box', view: 'v', id, box: bad }).error, /its owner is a package$/);
    }
    if (id !== 'pkg') assert.equal(cpOwner(m, v, id, 'pkg'), null, `${id} -> pkg`);
    assert.equal(cpOwner(m, v, id, null), null, `${id} -> null`);
  }

  // Ports, missing parents, and direct stereotype/profile checks
  assert.ok(cpOwner(m, v, 'comp1.p1', 'comp2').error);
  assert.match(cpOwner(m, v, 'comp1', 'missing').error, /^No owner /);
  assert.equal(cpOwner(m, v, 'st', 'prof'), null);
  assert.match(cpOwner(m, v, 'st', 'comp1').error, /profile/);
  assert.match(cpOwner(m, v, 'st', null).error, /profile/);

  // Sibling [4]: cpRename refuses classifier member-names clashes while keeping component ports unrestricted
  assert.match(T.edits.rename(m, v, 'iface.m2', 'list').error, /^member-names:/);
  assert.match(T.edits.rename(m, v, 'cls.b', 'x').error, /^member-names:/);
  assert.deepEqual(T.edits.rename(m, v, 'comp1.p2', 'in'), [{ op: 'set', id: 'comp1.p2', path: 'label', value: 'in' }]);
});

test('audit 91 [4]: cpRemove emits hide before delete and omits cascaded edges from hides and kept-line hints', async () => {
  const { execFileSync } = await import('node:child_process');
  const { resolve } = await import('node:path');
  const edit = (model, step) => JSON.parse(execFileSync(process.execPath, [resolve('umlimator_edit.mjs')], {
    input: JSON.stringify({ model, steps: [step] }),
    encoding: 'utf8',
  }));

  // 1. View listing view.edges: hides precede deletes and cascaded incident model lines are never hidden
  const m1 = {
    schemaVersion: 2,
    nodes: [
      { id: 'c1', type: 'uml.Component', label: 'API', members: [{ id: 'p1', type: 'uml.Port', label: 'orders' }] },
      { id: 'c2', type: 'uml.Component', label: 'Worker' },
      { id: 'i1', type: 'uml.Interface', label: 'Orders' },
    ],
    edges: [
      E('e1', 'InterfaceRealization', 'p1', 'i1'),
      E('e2', 'Usage', 'c2', 'i1'),
    ],
    views: [{ id: 'vc', diagram: 'uml.component', nodeIds: ['c1', 'c2', 'i1'], edges: ['e1', 'e2'] }],
  };
  for (const ids of [['p1', 'e1'], ['e1', 'p1']]) {
    const r = T.edits.remove(m1, m1.views[0], ids, false);
    assert.deepEqual(r.commands, [{ op: 'delete', id: 'p1' }]);
    assert.equal(r.say, 'Deleted port orders from the model: a port is not hidden from a view');
    const after = apply(m1, r.commands);
    assert.equal(after.edges.some(e => e.id === 'e1'), false);
    assert.equal(after.edges.some(e => e.id === 'e2'), true);
    const cli = edit(m1, { tool: 'remove', view: 'vc', ids, from_model: false });
    assert.equal(cli.error, undefined);
    assert.deepEqual(cli.commands, [{ op: 'delete', id: 'p1' }]);
  }

  const rMixed = T.edits.remove(m1, m1.views[0], ['p1', 'e1', 'e2', 'c2'], false);
  assert.deepEqual(rMixed.commands, [
    { op: 'hide', id: 'e2', view: 'vc' },
    { op: 'hide', id: 'c2', view: 'vc' },
    { op: 'delete', id: 'p1' },
  ]);
  assert.equal(rMixed.say, 'Deleted port orders from the model: a port is not hidden from a view; hid 2 elements');
  const mAfterMixed = apply(m1, rMixed.commands);
  assert.equal(mAfterMixed.edges.some(e => e.id === 'e1'), false);
  assert.equal(mAfterMixed.edges.some(e => e.id === 'e2'), true);
  assert.deepEqual(mAfterMixed.views[0].nodeIds, ['c1', 'i1']);
  assert.deepEqual(mAfterMixed.views[0].edges, []);

  // 2. View without view.edges: view-own component and nested view-own child cascade to ports/edges; model child is lifted
  const m2Base = () => ({
    schemaVersion: 2,
    nodes: [
      { id: 'c1', type: 'uml.Component', label: 'C1', members: [{ id: 'p2', type: 'uml.Port', label: 'p2' }] },
      { id: 'i1', type: 'uml.Interface', label: 'I1' },
      { id: 'mChild', type: 'uml.Component', label: 'ModelChild', parent: 'vcOwn', members: [{ id: 'mChild.p', type: 'uml.Port', label: 'mp' }] },
    ],
    edges: [
      E('e3', 'InterfaceRealization', 'vcOwn.p', 'i1'),
      E('e4', 'InterfaceRealization', 'vcChild.p', 'i1'),
      E('e5', 'Usage', 'c1', 'i1'),
      E('e6', 'InterfaceRealization', 'mChild.p', 'i1'),
    ],
    views: [{
      id: 'vc', diagram: 'uml.component', nodeIds: ['c1', 'i1', 'vcOwn', 'vcChild', 'mChild'],
      nodes: [
        { id: 'vcOwn', type: 'uml.Component', label: 'Own', members: [{ id: 'vcOwn.p', type: 'uml.Port', label: 'vp' }] },
        { id: 'vcChild', type: 'uml.Component', label: 'OwnChild', parent: 'vcOwn', members: [{ id: 'vcChild.p', type: 'uml.Port', label: 'cp' }] },
      ],
    }],
  });
  const m2 = m2Base();
  const r2 = T.edits.remove(m2, m2.views[0], ['p2', 'vcOwn', 'e3', 'e4', 'e5', 'e6'], false);
  assert.deepEqual(r2.commands, [{ op: 'delete', id: 'p2' }, { op: 'delete', id: 'vcOwn' }]);
  assert.equal(r2.say, 'Deleted port p2 from the model: a port is not hidden from a view, and 1 other element; not the lines e5, e6: this view shows every line between its cards, and Shift + Delete deletes them');
  const m2After = apply(m2, r2.commands);
  assert.deepEqual(m2After.edges.map(e => e.id), ['e5', 'e6']);
  assert.equal(m2After.nodes.find(n => n.id === 'mChild').parent, undefined);

  // Same selection when view.edges lists all lines: e3/e4 omitted from hides, e5/e6 hidden before deletes
  const m2Listed = m2Base();
  m2Listed.views[0].edges = ['e3', 'e4', 'e5', 'e6'];
  const r2L = T.edits.remove(m2Listed, m2Listed.views[0], ['p2', 'vcOwn', 'e3', 'e4', 'e5', 'e6'], false);
  assert.deepEqual(r2L.commands, [
    { op: 'hide', id: 'e5', view: 'vc' },
    { op: 'hide', id: 'e6', view: 'vc' },
    { op: 'delete', id: 'p2' },
    { op: 'delete', id: 'vcOwn' },
  ]);
  assert.equal(r2L.say, 'Deleted port p2 from the model: a port is not hidden from a view, and 1 other element; hid 2 elements');
  assert.deepEqual(apply(m2Listed, r2L.commands).edges.map(e => e.id), ['e5', 'e6']);
});

test('audit 92 [5]: component diff aria, describe, and tablesOf exclude removed realizations, usages, and manifestations on staying nodes', () => {
  const mk = () => ({
    schemaVersion: 2,
    nodes: [
      { id: 'c1', type: 'uml.Component', label: 'Shop API', members: [{ id: 'p1', type: 'uml.Port', label: 'orders' }] },
      { id: 'c2', type: 'uml.Component', label: 'Storefront', members: [{ id: 'p2', type: 'uml.Port', label: 'req' }] },
      { id: 'i1', type: 'uml.Interface', label: 'Orders' },
      { id: 'art', type: 'uml.Artifact', label: 'shop.jar' },
    ],
    edges: [
      { id: 'rel', type: 'uml.InterfaceRealization', from: 'p1', to: 'i1' },
      { id: 'use', type: 'uml.Usage', from: 'p2', to: 'i1' },
      { id: 'man', type: 'uml.Manifestation', from: 'art', to: 'c1' },
    ],
    views: [{ id: 'vc', diagram: 'uml.component', nodeIds: ['c1', 'c2', 'i1', 'art'], present: { i1: { as: 'ball' } } }],
  });
  const aria = (m, id) => new RegExp(`data-id="${id}"[^>]*aria-label="([^"]*)"`).exec(svgOf(layout(m, 'vc')))?.[1]?.replace(/, (?:changed|added|removed)$/, '');

  const afterDel = apply(mk(), [{ op: 'delete', id: 'rel' }, { op: 'delete', id: 'man' }]);
  const dDel = diff(mk(), afterDel).model;
  assert.equal(aria(dDel, 'p1'), aria(afterDel, 'p1'));
  assert.equal(aria(dDel, 'i1'), aria(afterDel, 'i1'));
  assert.equal(aria(dDel, 'art'), aria(afterDel, 'art'));
  assert.deepEqual(T.rows(dDel, dDel.views[0], 'c1'), T.rows(afterDel, afterDel.views[0], 'c1'));
  assert.deepEqual(T.rows(dDel, dDel.views[0], 'art'), T.rows(afterDel, afterDel.views[0], 'art'));
  assert.ok(!describe(dDel, 'vc').includes('provides Orders'));
  assert.ok(!describe(dDel, 'vc').includes('manifests Shop API'));

  // View hide via diffMarks.marks & nodeOverrides omits hidden edges on staying port
  const afterHide = apply(mk(), [{ op: 'hide', id: 'i1', view: 'vc' }]);
  const dHide = diff(mk(), afterHide).model;
  assert.equal(aria(dHide, 'p1'), aria(afterHide, 'p1'));

  // Removed Artifact still reports its before manifestation
  const afterArt = apply(mk(), [{ op: 'delete', id: 'art' }]);
  const dArt = diff(mk(), afterArt).model;
  assert.equal(aria(dArt, 'art'), 'Artifact shop.jar, manifests Shop API');
  assert.deepEqual(T.rows(dArt, dArt.views[0], 'art'), ['manifests Shop API']);
});

test('audit 95 [3]: uml.component validate() scales near-linearly across many views and invalidates cache on in-place edits (timed)', () => {
  const mk = n => ({
    schemaVersion: 2,
    nodes: Array.from({ length: n }, (_, i) => ({ id: `cp${i}`, type: 'uml.Component', label: `Cp${i}` })),
    edges: [],
    views: Array.from({ length: n }, (_, i) => ({ id: `v${i}`, diagram: 'uml.component', nodeIds: [`cp${i}`, `cp${(i + 1) % n}`] })),
  });
  const bestPair = (qM, fM) => {
    for (let i = 0; i < 2; i++) { validate(qM); validate(fM); }
    let bq = Infinity, bf = Infinity, pq, pf;
    for (let i = 0; i < 5; i++) {
      let t = performance.now(); pq = validate(qM); bq = Math.min(bq, performance.now() - t);
      t = performance.now(); pf = validate(fM); bf = Math.min(bf, performance.now() - t);
    }
    return [bq, bf, pq, pf];
  };
  const [tq, tf, pq, pf] = bestPair(mk(300), mk(1200));
  assert.deepEqual(pq, []);
  assert.deepEqual(pf, []);
  const ratio = tf / Math.max(tq, 1);
  console.log(`# component multi-view validate 300=${tq.toFixed(1)}ms 1200=${tf.toFixed(1)}ms (${ratio.toFixed(2)}x)`);
  assert.ok(ratio < 8, `expected near-linear component validate (< 8x for 4x), got ${ratio.toFixed(2)}x (${tq.toFixed(1)}ms -> ${tf.toFixed(1)}ms)`);

  const mut = mk(4);
  assert.deepEqual(validate(mut), []);
  mut.edges.push({ id: 'bad', type: 'uml.InterfaceRealization', from: 'cp0', to: 'cp1' });
  assert.ok(validate(mut).some(p => p.rule === 'provided-ends'));
});
