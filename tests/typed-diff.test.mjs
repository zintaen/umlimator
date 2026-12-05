// C10 (risks.md C10, M11): diff()'s words for typed models, and paths() on a sequence view in time order, as
// lib/umlimator-all.js gives them (the CLI, the diff Action and the MCP server run it). A reorder where order means
// something reads "moves"; maps diff and walk as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import * as all from '../lib/umlimator-all.js';
import * as core from '../lib/umlimator.js';

const load = f => JSON.parse(readFileSync(new URL('../' + f, import.meta.url)));
const edit = (m, f) => { const x = structuredClone(m); f(x); return x; };
const swap = (l, i, j) => { [l[i], l[j]] = [l[j], l[i]]; };
const seq = load('examples/checkout-sequence.json'), comm = load('examples/checkout-communication.json');

test('a sequence view: a reorder of its messages reads "moves", marks the line moved and names the view', () => {
  const d = all.diff(seq, edit(seq, m => swap(m.views[0].edges, 2, 3)));
  assert.deepEqual(d.summary, ['moves validate(order) after charge(total)']);
  assert.deepEqual(d.views, ['checkout-sequence']);
  assert.deepEqual(d.model.views[0].edges.filter(e => e.edited).map(e => e.id), ['m3']);
  // an interaction use is ordered among the messages too
  const u = all.diff(seq, edit(seq, m => { const E = m.views[0].edges, i = E.findIndex(e => e.id === 'f3'); E.unshift(...E.splice(i, 1)); }));
  assert.deepEqual(u.summary, ['moves Send receipt email to the start']);
});

test('a sequence view: a message into or out of an operand, and its combined fragments added, removed and changed', () => {
  assert.deepEqual(all.diff(seq, edit(seq, m => { m.views[0].edges.find(e => e.id === 'm7').parent = 'f1-declined'; })).summary, ['moves orderPlaced into else']);
  assert.deepEqual(all.diff(seq, edit(seq, m => { delete m.views[0].edges.find(e => e.id === 'm9').parent; m.views[0].edges.find(e => e.id === 'm10').parent = 'f2-notify'; })).summary,
    ['moves confirmation page into shopper is still on the page']);
  const op = all.diff(seq, edit(seq, m => { m.views[0].fragments[1].props.operator = 'loop'; }));
  assert.deepEqual([op.summary, op.views], [['changes the opt fragment (props)'], ['checkout-sequence']]);
  assert.deepEqual(all.diff(seq, edit(seq, m => { m.views[0].fragments.push({ id: 'f9', type: 'uml.CombinedFragment', props: { operator: 'par' }, members: [] }); })).summary, ['adds the par fragment']);
  const back = edit(seq, m => { m.views[0].fragments.pop(); m.views[0].edges.forEach(e => { if (e.parent === 'f2-notify') e.parent = 'f1-paid'; }); });
  assert.deepEqual(all.diff(seq, back).summary, ['moves orderPlaced into payment accepted', 'removes the opt fragment']);
});

test('a communication view: a reorder of its messages (the view\'s edges, which number them) reads "moves", on that view', () => {
  const s = m => { const E = m.views[0].edges, i = E.indexOf('cm3'); swap(E, i, i + 1); }, b = edit(comm, s);
  assert.notEqual(all.describe(comm, 'checkout-communication'), all.describe(b, 'checkout-communication')); // the numbers change
  const d = all.diff(comm, b);
  assert.deepEqual([d.summary, d.views], [['moves validate(order) after charge(total)'], ['checkout-communication']]);
  assert.deepEqual(d.model.edges.filter(e => e.edited).map(e => e.id), ['cm3']);
  // the model's edges order draws nothing, and reads nothing; nor does its connectors' order in the view
  const k = edit(comm, m => { const i = m.edges.findIndex(e => e.id === 'cm3'); swap(m.edges, i, i + 1); });
  assert.equal(all.describe(comm, 'checkout-communication'), all.describe(k, 'checkout-communication'));
  assert.deepEqual(all.diff(comm, k).summary, []);
  assert.deepEqual(all.diff(comm, edit(comm, m => swap(m.views[0].edges, 0, 1))).summary, []);
});

test('an element\'s members reordered read "moves" on every type with members; edited too, "changes" as before', () => {
  const cases = [
    ['examples/sales-classes.json', 'customer', 'moves email after name in Customer'],
    ['examples/order-objects.json', 'order-1042', null],
    ['examples/order-states.json', 'placed', null],
    ['examples/bookshop-components.json', 'shop-api', 'moves orders after payments in Shop API'],
    ['examples/order-service-structure.json', 'order-service', null],
  ];
  for (const [f, id, said] of cases) {
    const m = load(f), n = m.nodes.find(x => x.id === id);
    if (!n.members || n.members.length < 2) n.members = [...(n.members || []), { id: id + '.extra', type: n.members?.[0]?.type || 'uml.Property', label: 'extra' }];
    const got = all.diff(m, edit(m, x => x.nodes.find(y => y.id === id).members.reverse())).summary;
    assert.equal(got.length, n.members.length - 1, `${f}: ${got}`);
    assert.ok(got.every(s => s.startsWith('moves ') && s.endsWith(' in ' + (n.label || id))), `${f}: ${got}`);
    if (said) assert.deepEqual(got, [said]);
  }
  const k = load('examples/sales-classes.json');
  // audit 47: an edited member is said by its name, and the rest's new order still reads "moves"
  assert.deepEqual(all.diff(k, edit(k, m => { const c = m.nodes.find(x => x.id === 'customer'); c.members.reverse(); c.members[0].label = 'fullName'; })).summary, ['moves email after name in Customer', 'renames name to fullName in Customer']);
  // members with no ids: no move can be found, so "changes" as before, as lib/umlimator.js says
  const noIds = edit(k, m => m.nodes.find(x => x.id === 'customer').members.forEach(x => delete x.id)), rev = edit(noIds, m => m.nodes.find(x => x.id === 'customer').members.reverse());
  assert.deepEqual(all.diff(noIds, rev).summary, ['changes Customer (members)']);
  assert.deepEqual(all.diff(noIds, rev).summary, core.diff(noIds, rev).summary);
});

// the integration fixture is schema version 2; a copy without schemaVersion keeps the version-1 path compared on a real map
const fixtures = () => [load('tests/fixtures/integration.json'), edit(load('tests/fixtures/integration.json'), m => { delete m.schemaVersion; })];

test('maps diff as before, and lib/umlimator.js (no typed words) says what it said', () => {
  for (const fx of fixtures()) {
    assert.deepEqual(all.diff(fx, edit(fx, m => m.edges.reverse())).summary, []);
    const b = edit(fx, m => { m.nodes[0].label = 'X'; });
    assert.deepEqual(all.diff(fx, b), core.diff(fx, b));
  }
  assert.deepEqual(core.diff(seq, edit(seq, m => swap(m.views[0].edges, 2, 3))).summary, []);
});

test('paths() on a sequence view runs in time order; on other views as before', () => {
  const ids = r => r.map(x => x.id || x.ids[0]);
  assert.deepEqual(ids(all.paths(seq, 'checkout-sequence', 'lifeline-shopper', 'receipt')),
    ['lifeline-shopper', 'lifeline-storefront', 'lifeline-api', 'lifeline-payments', 'receipt', 'm1', 'm2', 'm4', 'm5', 'm6']);
  assert.deepEqual(all.paths(seq, 'checkout-sequence', 'receipt', 'lifeline-shopper'), []); // receipt sends nothing
  assert.deepEqual(all.paths(seq, 'checkout-sequence', 'lifeline-api', 'lifeline-api'), [{ type: 'node', id: 'lifeline-api', view: 'checkout-sequence' }]); // as on a map
  for (const fx of fixtures()) {
    const v = fx.views[0], [a, b] = v.nodeIds;
    assert.deepEqual(all.paths(fx, v.id, a, b), core.paths(fx, v.id, a, b));
  }
});

test('a sequence view: a removed message comes back in its place, inside its operand, and an interaction use is named by its label (audit 2)', () => {
  const d = all.diff(seq, all.apply(seq, { op: 'delete', id: 'receipt' }));
  assert.deepEqual(d.model.views[0].edges.map(e => e.id ?? e), seq.views[0].edges.map(e => e.id ?? e));
  assert.deepEqual(all.validate(d.model).filter(p => p.level === 'error'), []);
  assert.deepEqual(d.summary, ['removes receipt', 'changes Send receipt email (props)']);
});

test('audit 12: diff() brings a removed message back with its fragment, and removed states with their region, both marked removed', () => {
  const b = edit(seq, x => { const v = x.views[0]; v.fragments = v.fragments.filter(f => f.id !== 'f2'); v.edges = v.edges.filter(e => e.id !== 'm7'); });
  const d = all.diff(seq, b);
  assert.deepEqual([d.model.views[0].fragments.find(f => f.id === 'f2').change, all.validate(d.model).filter(p => p.level === 'error')], ['removed', []]);
  const st = load('examples/order-states.json'), s = all.diff(st, all.apply(st, { op: 'delete', id: 'fulfilling.payment' }));
  assert.deepEqual([s.model.nodes.find(n => n.id === 'fulfilling').members.find(r => r.id === 'fulfilling.payment').change, all.validate(s.model).filter(p => p.level === 'error')], ['removed', []]);
});

test('audit 13: a deleted part or port comes back removed in its owner, so its connectors draw removed; the summary says it went; a deleted attribute is said, not drawn', () => {
  const eb = load('examples/ebike-structure.json'), d = all.diff(eb, all.apply(eb, { op: 'delete', id: 'ebike.battery' }));
  const ebike = d.model.nodes.find(n => n.id === 'ebike'), g = all.layout(d.model, 'inside-ebike');
  assert.deepEqual([d.summary, ebike.members[0].id, ebike.members[0].change, all.validate(d.model).filter(p => p.level === 'error')], [['removes battery from CargoBike'], 'ebike.battery', 'removed', []]);
  assert.deepEqual(g.edges.filter(e => e.from === 'ebike.battery').map(e => e.style), ['removed', 'removed', 'removed']);
  const os = load('examples/order-service-structure.json'), c = all.diff(os, all.apply(os, { op: 'delete', id: 'order-service.pricing' }));
  assert.deepEqual([c.summary, all.layout(c.model, 'internals').edges.filter(e => e.style === 'removed').length], [['removes pricing from OrderService'], 1]);
  const sc = load('examples/sales-classes.json'), a = all.diff(sc, all.apply(sc, { op: 'delete', id: 'customer.email' }));
  assert.deepEqual([a.summary, a.model.nodes.find(n => n.id === 'customer').members.some(x => x.id === 'customer.email')], [['removes email from Customer'], false]);
});

test('audit 18: a line that ends on a port or a part names the view that draws it, and its ends as describe() does', () => {
  const cases = [['examples/bookshop-components.json', 'api-provides-orders', 'components', 'the line from orders of Shop API to Orders'],
    ['examples/bookshop-components.json', 'orders-to-checkout', 'components', 'the line from orders of Shop API to orders of Checkout'],
    ['examples/ebike-structure.json', 'battery-dock-charge', 'inside-ebike', 'the line from charge of battery to charge of dock'],
    ['examples/order-service-structure.json', 'checkout-to-orders', 'internals', 'the line from checkout to orders'],
    ['examples/order-service-structure.json', 'api-to-checkout', 'internals', 'the line from api of OrderService to requests of checkout'],
    ['examples/ebike-range.json', 'bind-usable-empty', 'range-analysis', 'the line from usable of usable to energy of empty']];
  for (const [f, id, view, it] of cases) { const m = load(f);
    const del = all.diff(m, all.apply(m, { op: 'delete', id })), set = all.diff(m, all.apply(m, { op: 'set', id, path: 'label', value: 'Zq' }));
    assert.deepEqual([del.summary, del.views], [[`removes ${it}`], [view]], `${f} ${id}: delete`);
    assert.deepEqual([set.summary, set.views], [[`changes ${it} (label - → Zq)`], [view]], `${f} ${id}: set`); }
  // a view that does not draw that kind of line is not named: the integration fixture's requirement and parametric views of
  // the e-moped (the SysML atlas's, since step 3 of the one-model plan), and its other typed views
  const at = load('tests/fixtures/integration.json');
  assert.deepEqual(all.diff(at, all.apply(at, { op: 'delete', id: 'battery-dock-charge' })).views, ['inside-emoped']);
});

test('audit 18: a C4 dynamic view whose steps are reordered says so and names the view; its steps renumbered are drawn', () => {
  const c4 = load('examples/bookshop-c4.json'), v = c4.views.find(x => x.diagram === 'c4.dynamic');
  const d = all.diff(c4, all.apply(c4, { op: 'move', id: v.edges[0], view: v.id, index: 1 }));
  assert.deepEqual([d.summary, d.views], [[`reorders the steps in the view ${v.title}`], [v.id]]);
  const same = all.diff(c4, all.apply(c4, { op: 'set', view: v.id, path: 'title', value: 'Z' }));
  assert.ok(!same.summary.some(s => /reorders/.test(s)), 'no reorder said when the order stays');
});

// audit 35: diff() named a box, a card's name in a view, a member end and the map's title labelled "" by the empty string,
// where the map draws them by their id (a box, a card whose override is "", a port) or as Map (the title): now by what is drawn
test('audit 35: diff() names what is labelled "" as it is drawn', () => {
  const a = { nodes: [{ id: 'x', label: 'X' }], views: [{ id: 'v', title: 'V', nodeIds: ['x'], containers: [{ id: 'shop', label: '', nodeIds: ['x'] }] }] };
  const b = structuredClone(a); b.views[0].containers[0].label = 'Shop';
  assert.deepEqual(core.diff(a, b).summary, ['renames the box shop to Shop in the view V']);
  assert.deepEqual(core.diff(b, a).summary, ['renames the box Shop to shop in the view V']);
  const t = structuredClone(a); t.views[0].containers[0] = { id: 'shop', title: '', nodeIds: ['x'] }; const t2 = structuredClone(t); t2.views[0].containers[0].nodeIds = [];
  assert.deepEqual(core.diff(t, t2).summary, ['moves X out of shop in the view V']);
  const c = structuredClone(a); c.views[0].nodeOverrides = { x: { label: '' } };
  assert.deepEqual(core.diff(a, c).summary, ['renames X to x in the view V'], 'an override "" draws the card by its id');
  const c2 = structuredClone(c); c2.views[0].layout = { x: [2, 0] };
  assert.deepEqual(core.diff(c, c2).summary, ['moves x in the view V']);
  const P = { schemaVersion: 2, nodes: [{ id: 'S', type: 'uml.Component', label: 'Shop', members: [{ id: 'p', type: 'uml.Port', label: '' }] }, { id: 'T', type: 'uml.Component', label: 'T' }],
    edges: [], views: [{ id: 'cv', diagram: 'uml.component', nodeIds: ['S', 'T'] }] };
  const P2 = structuredClone(P); P2.edges.push({ id: 'e', type: 'uml.Dependency', from: 'p', to: 'T' });
  assert.deepEqual(all.diff(P, P2).summary, ['adds a line from p of Shop to T']);
  for (const [t0, t1, want] of [['', 'Shop', ['titles the map Shop']], ['Shop', '', ['takes the title Shop off the map']], ['', undefined, []], [undefined, '', []], [0, '', ['takes the title 0 off the map']]]) {
    const A = { nodes: [] }, B = { nodes: [] }; if (t0 !== undefined) A.title = t0; if (t1 !== undefined) B.title = t1;
    assert.deepEqual(core.diff(A, B).summary, want, JSON.stringify([t0, t1])); }
  // a line's label "" is no label, as drawn
  const L = { nodes: [{ id: 'a' }, { id: 'b' }], edges: [{ id: 'e', from: 'a', to: 'b', label: '' }] }, L2 = structuredClone(L); L2.edges[0].label = 'calls';
  assert.deepEqual(core.diff(L, L2).summary, ['changes the line from a to b (label - → calls)']);
});

test('audit 39: views lists a typed view that draws a changed element it does not list', () => {
  const at = load('tests/fixtures/integration.json'), rn = (m, id, label) => all.apply(m, { op: 'set', id, path: 'label', value: label }); // the atlases' typed views, since step 3
  // a package's box over the classes a class view lists; a deployed container's name on its instance; an overview's inline lifelines
  for (const [id, view] of [['payments-package', 'domain'], ['payments-package', 'payments-only'], ['c4-api', 'c4-deployment'], ['lifeline-worker', 'hire-overview']]) {
    const after = rn(at, id, 'Zq Renamed'), d = all.diff(at, after);
    assert.ok(all.layout(after, view).nodes.concat(all.layout(after, view).families || []).some(n => JSON.stringify(n).includes('Zq Renamed')), `${view} draws ${id}`);
    assert.ok(d.views.includes(view), `${id}: ${view} in ${JSON.stringify(d.views)}`); }
  // a part's type named by its name, and that type's ports
  const os = load('examples/order-service-structure.json');
  assert.deepEqual(all.diff(os, rn(os, 'checkout-class.requests', 'inbox')).views, ['internals']);
  // an element that only opens a view: its view's title is drawn in its name, the view's cards are not
  const eb = load('tests/fixtures/integration.json');
  assert.deepEqual(all.diff(eb, all.apply(eb, { op: 'delete', id: 'battery-dock-charge' })).views, ['inside-emoped']);
  // a hostile model: an element that names itself, owners in a cycle, a tree 20,000 deep and ids such as __proto__ throw
  // nothing and list only the views that draw the change
  const deep = { id: 'd0', type: 'uml.Class', label: 'D' }; let x = deep; for (let i = 1; i < 20000; i++) { x.members = [{ id: 'd' + i, type: 'uml.Property', label: 'p', props: { valueType: 'toString' } }]; x = x.members[0]; }
  const H = { schemaVersion: 2, nodes: [{ id: '__proto__', type: 'uml.Package', label: 'constructor', parent: 'q' }, { id: 'q', type: 'uml.Package', label: 'Q', parent: '__proto__' },
    { id: 'c', type: 'uml.Class', label: 'C', parent: '__proto__', props: { self: 'c', v: 'cv' } }, deep],
    edges: [], views: [{ id: 'cv', diagram: 'uml.class', nodeIds: ['c'] }, { id: 'dv', diagram: 'uml.class', nodeIds: ['d0'] }, { id: 'pv', diagram: 'uml.package', nodeIds: ['q'] }] };
  const relabel = (i, label) => ({ ...H, nodes: H.nodes.map((n, j) => (j === i ? { ...n, label } : n)) });
  assert.deepEqual(all.diff(H, relabel(1, 'Q2')).views, ['pv']); // audit 47: cv draws c's package, not that package's owner Q: the same picture
  assert.deepEqual(all.diff(H, relabel(0, 'Z')).views, ['cv']); // audit 47: pv draws Q closed, not the package inside it: the same picture
  assert.deepEqual(all.diff(H, relabel(3, 'D2')).views, ['dv']);
});

test('audit 39: a schemaVersion change lists every typed view, which then draws as plain cards or as its type', () => {
  const m = load('tests/state-minimal.json'), b = edit(m, x => { x.schemaVersion = 1; });
  assert.notDeepEqual(all.layout(m, m.views[0].id).nodes.map(n => n.shape), all.layout(b, m.views[0].id).nodes.map(n => n.shape));
  assert.deepEqual(all.diff(m, b).views, m.views.filter(v => v.diagram && v.diagram !== 'map').map(v => v.id));
  assert.deepEqual(all.diff(b, m).views, m.views.filter(v => v.diagram && v.diagram !== 'map').map(v => v.id));
  const map = { nodes: [{ id: 'a' }], views: [{ id: 'v', nodeIds: ['a'] }] };
  assert.deepEqual(core.diff(map, { ...map, schemaVersion: 2 }).views, [], 'a map view draws the same at either version');
});

// audit 47: a flow node moved between lanes names the lane by its label, as a move into the pool or a package does
test('a BPMN task moved into another lane, or out of a lane removed, names the lane by its label', () => {
  const bz = load('examples/bookshop-order-to-shipment.json'), t = bz.nodes.find(n => n.type === 'bpmn.Task' && n.parent === 'bp-sales');
  assert.deepEqual(all.diff(bz, edit(bz, m => { m.nodes.find(n => n.id === t.id).parent = 'bp-warehouse'; })).summary, [`moves ${t.label} into Warehouse`]);
  assert.deepEqual(all.diff(bz, edit(bz, m => { m.nodes.find(n => n.id === t.id).parent = 'bp-bookshop'; })).summary, [`moves ${t.label} into Bookshop`]);
  const pool = bz.nodes.find(n => n.id === 'bp-bookshop'), lanes = pool.members.map(l => l.label);
  assert.ok(lanes.includes('Sales') && lanes.includes('Warehouse'));
  const s = all.diff(bz, edit(bz, m => { const P = m.nodes.find(n => n.id === 'bp-bookshop'); P.members = P.members.filter(l => l.id !== 'bp-warehouse'); m.nodes.forEach(n => { if (n.parent === 'bp-warehouse') n.parent = 'bp-sales'; }); })).summary;
  assert.ok(s.length > 1 && s.slice(1).every(x => x.endsWith(' into Sales')) && !s.some(x => /bp-(sales|warehouse)/.test(x)), s.join('; '));
});

// audit 49: a member moved to another owner is said once, and a shape drawn for it in its old place comes back removed
test('audit 49: a member moved between owners reads only "moves X out of A into B"; a moved port leaves a removed ghost', () => {
  const cl = load('tests/class-minimal.json'), mv = all.diff(cl, edit(cl, m => { const x = m.nodes[0].members.shift(); m.nodes[1].members = [x]; }));
  assert.deepEqual(mv.summary, ['moves total out of Order into OrderLine']);
  const cs = edit(load('tests/composite-minimal.json'), m => { m.edges = []; m.nodes[0].members.push({ id: 's.out', type: 'uml.Port', label: 'out' }); });
  for (const into of ['Engine', 'a class no view draws']) {
    const after = edit(cs, m => { const p = m.nodes[0].members.splice(2, 1)[0];
      if (into === 'Engine') m.nodes[1].members.push(p); else m.nodes.push({ id: 'Z', type: 'uml.Class', label: 'Zed', members: [p] }); });
    const d = all.diff(cs, after), g = all.layout(d.model, 'v'), ghost = g.nodes.filter(n => n.change === 'removed');
    assert.equal(d.summary.filter(s => /\(members\)/.test(s)).length, 0, d.summary.join('; '));
    assert.deepEqual(ghost.map(n => [n.label, n.owner, n.shape]), [['out', 's', 'port']], into);
    assert.notEqual(ghost[0].id, 's.out'); assert.deepEqual(all.validate(d.model), []);
  }
  // deleted, as before: the port itself comes back
  assert.deepEqual(all.layout(all.diff(cs, edit(cs, m => { m.nodes[0].members.splice(2, 1); })).model, 'v').nodes.filter(n => n.change === 'removed').map(n => n.id), ['s.out']);
});

test('audit 49: the object view and an open package box mark a name qualified through a renamed undrawn package', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'p', type: 'uml.Package', label: 'sales' }, { id: 'q', type: 'uml.Package', label: 'orders', parent: 'p' },
    { id: 'c', type: 'uml.Class', label: 'Order', parent: 'p' }, { id: 'o', type: 'uml.InstanceSpecification', label: 'o1', parent: 'p', props: { classifier: 'Order' } }, { id: 'k', type: 'uml.Class', label: 'Line', parent: 'q' }],
  views: [{ id: 'ov', diagram: 'uml.object', nodeIds: ['c', 'o'] }, ...['uml.class', 'uml.package', 'uml.component', 'uml.profile', 'uml.object'].map((diagram, i) => ({ id: 'b' + i, diagram, nodeIds: ['q', 'k'] }))] };
  const d = all.diff(m, edit(m, x => { x.nodes[0].label = 'shop'; })), at = (v, id) => [...all.layout(d.model, v).nodes, ...(all.layout(d.model, v).families || [])].find(n => n.id === id);
  assert.deepEqual(d.summary, ['renames sales to shop']);
  assert.deepEqual(['c', 'o'].map(id => [at('ov', id).label, at('ov', id).change]), [['shop::Order', 'changed'], ['shop::o1 : Order', 'changed']]);
  for (const v of ['b0', 'b1', 'b2', 'b3', 'b4']) { assert.ok(d.views.includes(v), v); assert.equal(at(v, 'q').change, 'changed', v); assert.match(String(at(v, 'q').title), /shop::orders/, v); }
  // a rename that leaves the drawn names as they were marks nothing on them
  const e = all.diff(m, edit(m, x => { x.nodes[2].props = { isAbstract: false }; })), g = all.layout(e.model, 'b0');
  assert.equal([...g.nodes, ...(g.families || [])].find(n => n.id === 'q').change, undefined);
});

test('audit 49: a C4 implied line drawn before and after reads changed when the only relationship behind it is replaced', () => {
  const El = (id, t, label, parent) => ({ id, type: 'c4.' + t, label, ...(parent ? { parent } : {}), props: {} });
  const base = () => ({ schemaVersion: 2, nodes: [El('S', 'SoftwareSystem', 'Shop'), El('T', 'SoftwareSystem', 'Pay'), El('a', 'Container', 'Web', 'S'), El('b', 'Container', 'API', 'S'), El('c', 'Container', 'Gateway', 'T')],
    edges: [{ id: 'r1', type: 'c4.Relationship', from: 'b', to: 'c', label: 'charges' }], views: [{ id: 'ctx', diagram: 'c4.context', title: 'Context', nodeIds: ['S', 'T'] }] });
  const marks = (b, f) => { const a = edit(b, f); return all.layout(all.diff(b, a).model, 'ctx').edges.map(e => [e._id ?? e.id, e.label, e.change]); };
  assert.deepEqual(marks(base(), m => { m.edges = [{ id: 'r2', type: 'c4.Relationship', from: 'a', to: 'c', label: 'pays' }]; }), [['S->T', 'pays', 'changed']]);
  assert.deepEqual(marks(base(), m => { m.edges = [{ id: 'r2', type: 'c4.Relationship', from: 'b', to: 'c', label: 'charges' }]; }), [['S->T', 'charges', undefined]]);
  assert.deepEqual(marks(edit(base(), m => { m.edges = []; }), m => { m.edges = [{ id: 'r2', type: 'c4.Relationship', from: 'a', to: 'c', label: 'pays' }]; }), [['S->T', 'pays', 'added']]);
});

// audit 49: what a typed view draws through another view, or from what it does not list, marked on the diff page
test('audit 49: an inline interaction is marked changed when its sequence view changes through its own messages, fragments or what it shows; a changed message inside it has the edited dot', () => {
  const ov = load('examples/buy-book-overview.json'), sd = m => all.layout(m, 'buy-book').nodes.find(n => n.id === 'sd-queue');
  const q = m => m.views.find(v => v.id === 'queue-order');
  assert.equal(sd(all.diff(ov, ov).model).change, undefined);
  for (const [what, f] of [['relabel', m => { q(m).edges[2].label = 'orderQueued'; }],
    ['add', m => { q(m).edges.push({ id: 'queue-4', type: 'uml.Message', from: 'lifeline-worker', to: 'lifeline-queue', label: 'ack', props: { sort: 'async' } }); }],
    ['fragment', m => { q(m).fragments = [{ id: 'fx', type: 'uml.CombinedFragment', props: { operator: 'opt' }, members: [{ id: 'fx-1', type: 'uml.InteractionOperand', label: 'ok' }] }]; }],
    ['show', m => { q(m).nodeIds.push('lifeline-shopper'); }],
    ['hide', m => { q(m).nodeIds = q(m).nodeIds.filter(id => id !== 'lifeline-api'); q(m).edges = q(m).edges.filter(e => e.from !== 'lifeline-api' && e.to !== 'lifeline-api'); }]]) {
    const d = all.diff(ov, edit(ov, f)), n = sd(d.model);
    assert.deepEqual([d.views.includes('buy-book'), n.change], [true, 'changed'], what);
    if (what === 'relabel') assert.equal((n.sd.markup.match(/class="edited-dot"/g) || []).length, 1); }
});

test('audit 49: a timing view\'s constraints added, changed or removed are marked so, a removed one drawn back', () => {
  const tm = load('examples/bookshop-timing.json'), cs = m => m.views[0].timeline.constraints;
  const marked = b => { const d = all.diff(tm, edit(tm, b)); return all.layout(d.model, d.model.views[0].id).nodes.filter(n => n.change).map(n => [n.id, n.change]); };
  assert.deepEqual(marked(() => {}), []);
  assert.deepEqual(marked(m => { cs(m)[0].label = '{<= 500 ms}'; }), [['c-wait', 'changed']]);
  assert.deepEqual(marked(m => { cs(m).splice(0, 1); }), [['c-wait', 'removed']]);
  assert.deepEqual(marked(m => { cs(m).push({ id: 'c-new', type: 'uml.TimeConstraint', from: 'p-done', label: '{<= 2 s}' }); }), [['c-new', 'added']]);
  const d = all.diff(tm, edit(tm, m => { cs(m).splice(0, 1); }));
  assert.deepEqual([cs(d.model).map(c => c.id), cs(tm).length], [['c-wait', 'c-finished'], 2]);
});

test('audit 49: a BPMN group deleted from the model is drawn back, removed, round the elements that named it', () => {
  const bz = load('examples/bookshop-order-to-shipment.json'), vid = bz.views[0].id, gid = 'dispatch';
  const before = all.layout(bz, vid).nodes.find(n => n.id === gid), d = all.diff(bz, all.apply(bz, { op: 'delete', id: gid }));
  const g = all.layout(d.model, vid).nodes.find(n => n.id === gid);
  assert.ok(before && g, 'drawn');
  assert.deepEqual([g.change, d.summary.includes('removes Dispatch')], ['removed', true]);
  assert.deepEqual(bz.nodes.filter(n => ((n.props || {}).categoryValueRef || []).includes(gid)).map(n => n.id).sort(),
    d.model.nodes.filter(n => ((n.props || {}).categoryValueRef || []).includes(gid)).map(n => n.id).sort());
});

test('audit 49: an internal block view marks the ports whose flow arrows an interface block\'s flow properties turned round', () => {
  const m = load('tests/internal-block-stress.json'), vid = 'edge-cases', flip = x => edit(x, a => a.nodes.find(n => n.label === 'PowerIf').members.filter(y => y.type === 'sysml.FlowProperty')
    .forEach(y => { y.props = { ...y.props, direction: y.props.direction === 'in' ? 'out' : 'in' }; }));
  const ports = g => g.nodes.filter(n => n.shape === 'port'), g0 = all.layout(m, vid), d = all.diff(m, flip(m)), g1 = all.layout(d.model, vid);
  const turned = ports(g1).filter(n => ports(g0).find(o => o.id === n.id).flow !== n.flow);
  assert.ok(turned.length >= 6, turned.length);
  assert.deepEqual(ports(g1).filter(n => n.change).map(n => n.id).sort(), turned.map(n => n.id).sort());
  const doc = all.diff(m, edit(m, a => { const B = a.nodes.find(n => n.label === 'PowerIf'); B.props = { ...B.props, documentation: 'x' }; }));
  assert.deepEqual(ports(all.layout(doc.model, vid)).filter(n => n.change), []);
});

test('audit 51: a profile card whose stereotypes and tags come from an undrawn stereotype or Extension is marked when they change', () => {
  const p = edit(load('examples/bookshop-profile.json'), m => m.views.push({ id: 'only', diagram: 'uml.profile', nodeIds: ['order'] }));
  const st = m => m.nodes.find(n => n.id === 'owned');
  const mark = (b, vid) => { const after = edit(p, b), d = all.diff(p, after), n = all.layout(d.model, vid).nodes.find(x => x.id === 'order');
    return [all.describe(p, vid) !== all.describe(after, vid), d.views.includes(vid), n.change ?? null]; };
  for (const vid of ['only', 'profile']) {
    assert.deepEqual(mark(m => { delete m.edges.find(e => e.id === 'owned-extends-class').props.isRequired; }, vid), [true, true, 'changed'], vid); // «owned» goes
    assert.deepEqual(mark(m => { st(m).label = 'team'; }, vid), [true, true, 'changed'], vid);
    assert.deepEqual(mark(m => { st(m).members[0].label = 'squad'; }, vid), [true, true, 'changed'], vid);
    assert.deepEqual(mark(m => { m.nodes.find(n => n.id === 'entity').members[0].label = 'tbl'; }, vid), [true, true, 'changed'], vid);
    // deleted, it comes back removed: the card drew otherwise before, so it is marked by diff()
    assert.deepEqual(mark(m => { m.edges = m.edges.filter(e => e.id !== 'owned-extends-class'); }, vid), [true, true, 'changed'], vid);
    assert.deepEqual(mark(m => { m.nodes = m.nodes.filter(n => n.id !== 'conventions'); }, vid), [true, true, 'changed'], vid); }
  // an undrawn Extension deleted that the card did not draw from: nothing on it
  assert.deepEqual(mark(m => { m.edges = m.edges.filter(e => e.id !== 'entity-extends-class'); }, 'profile'), [true, true, null]);
  // what the card draws as before marks nothing, and lists no view that shows only it
  assert.deepEqual(mark(m => { m.edges.find(e => e.id === 'entity-extends-class').label = 'x'; }, 'only'), [false, false, null]);
  assert.deepEqual(mark(m => { m.nodes.find(n => n.id === 'aggregate-root').members[0].label = 'ctx'; }, 'only'), [false, false, null]);
});

test('audit 53: a profile card is marked when the metaclass a required Extension reaches is renamed, or an owner leaves the applying package', () => {
  const p = load('examples/bookshop-profile.json');
  const mark = (b, a = p) => { const after = edit(a, b), g = all.layout(all.diff(a, after).model, 'profile'), n = [...g.nodes, ...(g.families || [])];
    return [all.describe(a, 'profile') !== all.describe(after, 'profile'), Object.fromEntries(n.filter(x => x.change).map(x => [x.id, x.change]))]; };
  // the «owned» extension now reaches components: Order loses its «owned» compartment
  assert.deepEqual(mark(m => { m.nodes.find(n => n.id === 'mc-class').label = 'Component'; }), [true, { 'mc-class': 'changed', order: 'changed' }]);
  // a package between Order and the one applying the profile moved out of it: Order leaves the profile's scope
  const nest = edit(p, m => { m.nodes.push({ id: 'shop', type: 'uml.Package', label: 'shop' }); m.nodes.find(n => n.id === 'sales').parent = 'shop';
    m.edges.find(e => e.id === 'sales-applies-conventions').from = 'shop'; });
  assert.deepEqual(mark(m => { delete m.nodes.find(n => n.id === 'sales').parent; }, nest)[1], { order: 'changed', sales: 'changed' });
  // an owner renamed, which the card does not draw: only the owner
  assert.deepEqual(mark(m => { m.nodes.find(n => n.id === 'sales').label = 'Sales'; })[1], { sales: 'changed' });
});

test('audit 51: an interaction overview\'s inline interaction marks a lifeline its sequence view holds as its own, added or removed', () => {
  const ov = load('examples/types/uml-interaction-overview.json'), L = { id: 'audit-log', type: 'uml.Lifeline', label: 'audit' };
  const withIt = own => edit(ov, m => { const q = m.views.find(v => v.id === 'queue-order'); if (own) q.nodes = [L]; else m.nodes.push(L); q.nodeIds.push(L.id); });
  const head = d => { const mk = all.layout(d.model, 'buy-book').nodes.find(n => n.id === 'sd-queue').sd.markup;
    const h = mk.split('<g class="lifeline"').slice(1).find(s => s.slice(0, 900).includes('>audit<')); return h && (/um-green|um-rose/.exec(h.slice(0, 900)) || ['none'])[0]; };
  for (const own of [false, true]) assert.deepEqual([head(all.diff(ov, withIt(own))), head(all.diff(withIt(own), ov))], ['um-green', 'um-rose'], own ? 'view-own' : 'model');
});

test('audit 51: a sequence view on the diff page counts the live messages, as the model after the change does', () => {
  const sq = load('examples/types/uml-sequence.json'), vid = sq.views[0].id, after = edit(sq, m => { m.views[0].edges = m.views[0].edges.filter(e => e.id !== 'm2'); });
  const names = m => all.layout(m, vid).edges.filter(e => e.type === 'uml.Message').map(e => e.aria);
  const page = names(all.diff(sq, after).model), alone = names(after);
  assert.deepEqual(page.filter(a => /^Message \d/.test(a)), alone);
  assert.deepEqual(page.filter(a => !/^Message \d/.test(a)), ['Message: storefront to api, place(order), call']); // the removed one: no place
  // a message added is counted among the live ones
  assert.deepEqual(names(all.diff(after, sq).model), names(sq));
});

test('audit 53: an interaction overview\'s inline interaction on the diff page counts the live lifelines and messages, as the model after the change does', () => {
  const ov = load('examples/buy-book-overview.json'), aria = m => all.layout(m, 'buy-book').nodes.find(n => n.id === 'sd-queue').aria;
  const afters = [edit(ov, m => { m.views.find(v => v.id === 'queue-order').edges.splice(2, 1); }),
    all.apply(ov, [{ op: 'hide', id: 'lifeline-worker', view: 'queue-order' }]), all.apply(ov, [{ op: 'delete', id: 'lifeline-worker' }])];
  assert.deepEqual(afters.map(a => aria(a).match(/\d+ lifelines?, \d+ messages?/)[0]), ['3 lifelines, 2 messages', '2 lifelines, 2 messages', '2 lifelines, 2 messages']);
  for (const a of afters) { assert.equal(aria(all.diff(ov, a).model), aria(a)); assert.equal(aria(all.diff(a, ov).model), aria(ov), 'added ones are counted'); }
});

test('audit 51: an undrawn relationship to an IDEF1X entity that comes or goes marks nothing on it, and lists no view', () => {
  const ent = id => ({ id, type: 'er.Entity', label: id, props: { columns: [{ name: 'id', pk: true }] } });
  const base = qid => ({ schemaVersion: 2, nodes: ['P', 'Q', 'C'].map(ent), edges: [{ id: 'pc', type: 'er.Relationship', from: 'P', to: 'C', props: { identifying: true } },
    { id: 'qc', type: 'er.Relationship', from: 'Q', to: 'C', label: 'refers', props: { identifying: qid } }],
    views: [{ id: 'all', diagram: 'er', nodeIds: ['P', 'Q', 'C'] }, { id: 'idef', diagram: 'er', notation: 'idef1x', nodeIds: ['P', 'C'] }] });
  const run = (a, b) => { const d = all.diff(a, b), C = all.layout(d.model, 'idef').nodes.find(n => n.id === 'C'); return [d.views, C.change ?? null, !!C.dep]; };
  const drop = (m, id) => edit(m, x => { x.edges = x.edges.filter(e => e.id !== id); });
  for (const qid of [false, true]) {
    assert.deepEqual(run(base(qid), drop(base(qid), 'qc')), [['all'], null, true], `removed, identifying ${qid}`);
    assert.deepEqual(run(drop(base(qid), 'qc'), base(qid)), [['all'], null, true], `added, identifying ${qid}`); }
  // the drawn identifying one removed: the child draws independent, marked changed; another identifying one left: as before
  assert.deepEqual(run(base(false), drop(base(false), 'pc')), [['all', 'idef'], 'changed', false]);
  assert.deepEqual(run(base(true), drop(base(true), 'pc')), [['all', 'idef'], null, true]);
  // an undrawn identifying one removed, the only one: the child draws independent
  assert.deepEqual(run(drop(base(true), 'pc'), drop(drop(base(true), 'pc'), 'qc')), [['all', 'idef'], 'changed', false]);
});

test('audit 52: an extension point renamed marks the extend that draws its name changed (its edited dot, ", changed"); a change it does not draw marks nothing', () => {
  const base = load('examples/types/uml-use-case.json'), point = m => m.nodes.find(n => n.id === 'check-out').members.find(x => x.id === 'check-out.payment');
  const after = structuredClone(base); point(after).label = 'pay step';
  const d = all.diff(base, after), e = all.layout(d.model, 'shopping').edges.find(x => x.id === 'voucher-extends-checkout');
  assert.equal(e.change, 'changed'); assert.match(e.label, /\(pay step\)/);
  // a use case's other change, which the extend does not draw, leaves it unmarked
  const other = structuredClone(base); other.nodes.find(n => n.id === 'check-out').props = { ...(other.nodes.find(n => n.id === 'check-out').props || {}), documentation: 'new words' };
  assert.equal(all.layout(all.diff(base, other).model, 'shopping').edges.find(x => x.id === 'voucher-extends-checkout').change ?? null, null);
});

test('audit 54: a typed view whose edges list drops a line: the diff model validates, its removed copy no second element', () => {
  const errs = m => all.validate(m).filter(p => p.level === 'error').map(p => p.path + ' ' + p.message);
  const pk = { schemaVersion: 2, nodes: ['a', 'b', 'c'].map(id => ({ id, type: 'uml.Package', label: id.toUpperCase() })),
    edges: [{ id: 'ab', type: 'uml.PackageImport', from: 'a', to: 'b', members: [{ id: 'ab.note', type: 'uml.Comment' }] }, { id: 'bc', type: 'uml.PackageImport', from: 'b', to: 'c', members: [{ id: 'bc.note', type: 'uml.Comment' }] }],
    views: [{ id: 'p', diagram: 'uml.package', title: 'P', nodeIds: ['a', 'b', 'c'], edges: ['ab', 'bc'] }] };
  const d = all.diff(pk, edit(pk, m => { m.views[0].edges = ['ab']; }));
  assert.equal(d.model.views[0].edges[1].change, 'removed');
  assert.deepEqual(errs(d.model), []);
  // an own line of the same id that is no removed copy (other ends, or not removed) is still a second element
  assert.match(errs(edit(d.model, m => { m.views[0].edges[1].to = 'a'; })).join('\n'), /id "bc" is used twice/);
  assert.match(errs(edit(d.model, m => { delete m.views[0].edges[1].change; })).join('\n'), /id "bc" is used twice/);
  // every typed view of the examples that lists its lines, each line dropped in turn (a C4 dynamic view, a communication view, ...)
  for (const f of ['examples/bookshop-c4.json', 'examples/checkout-communication.json', 'examples/bookshop-packages.json', 'examples/bookshop-atlas.json']) {
    const m = load(f);
    m.views.forEach((v, i) => { if (!v.diagram || v.diagram === 'map' || !Array.isArray(v.edges)) return;
      v.edges.forEach((e, j) => { if (typeof e !== 'string') return; const a = edit(m, x => { x.views[i].edges.splice(j, 1); }), before = new Set(errs(a));
        assert.deepEqual(errs(all.diff(m, a).model).filter(x => !before.has(x)), [], `${f} ${v.id} without ${e}`); }); }); }
});

test('audit 55: a card or a line put back into a view that lists its lines: the diff model validates, its added copy no second element', () => {
  const errs = m => all.validate(m).filter(p => p.level === 'error').map(p => p.path + ' ' + p.message);
  for (const f of ['examples/bookshop-c4.json', 'examples/bookshop-atlas.json', 'tests/fixtures/map-shop.json', 'examples/types/sysml-block-definition.json', 'examples/types/uml-class.json', 'examples/types/uml-communication.json']) {
    const m = load(f);
    m.views.forEach((v, i) => { if (!Array.isArray(v.edges) || !Array.isArray(v.nodeIds)) return;
      const less = [...v.nodeIds.map(id => [`card ${id}`, edit(m, x => { x.views[i].nodeIds = x.views[i].nodeIds.filter(y => y !== id); })]),
        ...v.edges.flatMap((e, j) => typeof e === 'string' ? [[`line ${e}`, edit(m, x => { x.views[i].edges.splice(j, 1); })]] : [])];
      less.forEach(([what, a]) => { const before = new Set([...errs(a), ...errs(m)]);
        assert.deepEqual(errs(all.diff(a, m).model).filter(x => !before.has(x)), [], `${f} ${v.id}: ${what} put back`); }); }); }
  // an own line of the same id that is no added copy (other ends) is still a second element
  const mp = { nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }], edges: [{ id: 'ab', from: 'a', to: 'b' }, { id: 'bc', from: 'b', to: 'c' }], views: [{ id: 'v', nodeIds: ['a', 'b', 'c'], edges: ['ab', 'bc'] }] };
  const d = all.diff(edit(mp, x => { x.views[0].edges = ['ab']; }), mp).model;
  assert.equal(d.views[0].edges[1].change, 'added'); assert.deepEqual(errs(d), []);
  assert.match(errs(edit(d, x => { x.views[0].edges[1].to = 'a'; })).join('\n'), /line id "bc" is used twice/);
});

test('audit 55: on the diff page an owner\'s name counts what it holds as the model after does, not what diff() drew back removed', () => {
  // [example, view, element deleted, owner whose name counts it]: the mindmap topic and cloud groups the audit found, and every
  // other type whose owner names a count (use case subject, C4 boundary and deployment node, BPMN lane and pool, partition,
  // region and composite state, component, composite structure, deployment node and target)
  const cases = [['examples/types/mindmap.json', 'plan', 'order-emails', 'checkout'], ['examples/types/aws.json', 'on-aws', 'nat-b', 'public-b'], ['examples/types/aws.json', 'on-aws', 'db', 'db-sg'],
    ['examples/types/azure.json', 'on-azure', 'az-rg', 'az-subscription'], ['examples/types/uml-use-case.json', 'shopping', 'browse', 'bookshop'], ['examples/types/c4.json', 'containers', 'storefront', 'bookshop'],
    ['examples/bookshop-c4.json', 'c4-deployment', 'c4-storefront-1', 'c4-browser'], ['examples/types/bpmn.json', 'order-to-shipment', 'basket-ready', 'bp-shopper'],
    ['examples/types/bpmn.json', 'order-to-shipment', 'order-received', 'bp-sales'], ['examples/types/uml-activity.json', 'fulfil', 'take-order', 'lane-desk'], ['examples/types/uml-activity.json', 'fulfil', 'take-order', 'lane-shop'],
    ['examples/types/uml-state-machine.json', 'order-life', 'picking', 'fulfilling.parcel'], ['examples/types/uml-state-machine.json', 'order-life', 'in-transit', 'delivery'],
    ['examples/types/uml-component.json', 'components', 'basket', 'shop-api'], ['examples/types/uml-composite-structure.json', 'inside', 'order-events', 'order-service'],
    ['examples/types/uml-deployment.json', 'production', 'browser', 'shopper-device'], ['examples/types/uml-deployment.json', 'production', 'storefront-js', 'browser'], ['examples/types/uml-package.json', 'packages', 'money', 'shared']];
  const name = (m, vid, id) => { const g = all.layout(m, vid), n = g.nodes.find(x => x.id === id) || (g.families || []).find(x => x.id === id);
    return n && n.aria ? n.aria : (all.svgOf(g).match(new RegExp(`data-family="${id}"[^>]*aria-label="([^"]*)"`)) || [])[1]; };
  for (const [f, vid, gone, owner] of cases) {
    const m = load(f), after = all.apply(m, [{ op: 'delete', id: gone }]), was = name(m, vid, owner), now = name(after, vid, owner), why = `${f} ${gone} in ${owner}`;
    assert.ok(was && now && was !== now, `${why}: the count changes (${was} / ${now})`);
    assert.equal(name(all.diff(m, after).model, vid, owner), now, why);
    assert.equal(name(all.diff(after, m).model, vid, owner), was, `${why}: an added one is counted`);
  }
});

test('audit 56: every count a name says on the diff page is the model after\'s: not a port, member, line or card diff() drew back removed, nor a card only taken out of the view; a box taken out counts what it held live in its owner', () => {
  const name = (m, vid, id) => { const g = all.layout(m, vid), n = [...g.nodes, ...(g.families || []), ...g.edges].find(x => x.id === id);
    return n && n.aria ? n.aria : (all.svgOf(g).match(new RegExp(`data-family="${id}"[^>]*aria-label="([^"]*)"`)) || [])[1]; };
  const del = (...ids) => () => ids.map(id => ({ op: 'delete', id })), hide = (view, ...ids) => () => ids.map(id => ({ op: 'hide', id, view }));
  const lines = (...ends) => m => m.edges.filter(e => ends.includes(e.from) || ends.includes(e.to)).map(e => ({ op: 'delete', id: e.id }));
  const also = (a, b) => m => [...a(m), ...b(m)];
  // [example, view, the change, the names it counts in]
  const cases = [
    // component and composite structure ports (finding 3), a collaboration use taken out of the view (4)
    ['examples/types/uml-component.json', 'components', del('shop-api.orders'), ['shop-api']], ['examples/types/uml-component.json', 'components', del('basket.orders'), ['basket']],
    ['examples/types/uml-composite-structure.json', 'inside', del('order-service.api'), ['order-service']], ['examples/types/uml-composite-structure.json', 'inside', del('checkout-flow.requests'), ['order-service.checkout']],
    ['examples/types/uml-composite-structure.json', 'inside', hide('inside', 'order-events'), ['order-service']],
    // a nested package or a deployment node taken out of the view: what it held counts in its owner, as the model after holds it (5)
    ['examples/types/uml-package.json', 'packages', hide('packages', 'card'), ['payments']], ['examples/types/uml-class.json', 'sales', hide('sales', 'card'), ['payments']],
    ['examples/types/uml-deployment.json', 'production', hide('production', 'app-server'), ['datacentre']], ['examples/types/aws.json', 'on-aws', hide('on-aws', 'region'), ['prod']],
    // a composite state's states are the model's: one only taken out of the view still counts (audit 55 counted it out)
    ['examples/types/uml-state-machine.json', 'order-life', hide('order-life', 'in-transit'), ['delivery']],
    // flowchart, data flow and information flow lines (8)
    ['examples/returns-flowchart.json', 'returns', del('resaleable-yes'), ['resaleable']], ['examples/returns-flowchart.json', 'returns', del('join-end'), ['end']],
    ['examples/bookshop-data-flow.json', 'dfd-level-1', del('dfd-basket'), ['dfd-take-order']], ['examples/types/dfd.json', 'level-1', hide('level-1', 'customer'), ['take-order']],
    ['examples/order-information-flow.json', 'order-flows', del('api-email'), ['receipt-info']],
    // activity and interaction overview lines, a partition's nodes, a connector's messages: the same rule
    ['examples/types/uml-activity.json', 'fulfil', hide('fulfil', 'ask-restock'), ['in-stock']], ['examples/types/uml-activity.json', 'fulfil', hide('fulfil', 'start'), ['lane-shop']],
    ['examples/types/uml-interaction-overview.json', 'buy-book', del('try-payment'), ['payment-ok']], ['examples/types/uml-communication.json', 'checkout', del('m-checkout'), ['c-shopper-storefront']],
    // BPMN: a removed lane, a removed group member, a task taken out of the view, a boundary event left alone (9)
    ['examples/types/bpmn.json', 'order-to-shipment', del('bp-picking'), ['bp-bookshop', 'bp-warehouse']], ['examples/types/bpmn.json', 'order-to-shipment', del('courier-pickup'), ['dispatch']],
    ['examples/types/bpmn.json', 'order-to-shipment', hide('order-to-shipment', 'count-stock'), ['bp-picking', 'bp-bookshop']], ['examples/types/bpmn.json', 'order-to-shipment', hide('order-to-shipment', 'bp-take-payment'), ['bp-sales']],
    ['examples/types/bpmn.json', 'order-to-shipment', del('a-note-card'), ['bp-sales']],
    // a mindmap topic taken out of the view, a leaf and one with subtopics (10)
    ['examples/types/mindmap.json', 'plan', hide('plan', 'first-titles'), ['catalogue']], ['examples/types/mindmap.json', 'plan', hide('plan', 'catalogue'), ['opening']],
    // SysML ports and parameters (11)
    ['examples/types/sysml-internal-block.json', 'inside-ebike', also(del('battery.bus'), lines('battery.bus')), ['ebike.battery']],
    ['examples/types/sysml-parametric.json', 'range', also(del('usable-energy.share'), lines('usable-energy.share')), ['ebike.usable']]];
  for (const [f, vid, ops, ids] of cases) {
    const m = load(f), after = all.apply(m, ops(m)), d = all.diff(m, after).model, back = all.diff(after, m).model;
    for (const id of ids) { const was = name(m, vid, id), now = name(after, vid, id), why = `${f} ${vid}: ${id}`;
      assert.ok(was && now, `${why} is named (${was} / ${now})`);
      assert.equal(name(d, vid, id), now, why);
      assert.equal(name(back, vid, id), was, `${why}: what comes back is counted`); }
  }
  // a box that holds only removed cards says no count, as the model after's says none; one itself removed, what it held (7)
  const uc = load('examples/types/uml-use-case.json'), held = uc.nodes.filter(n => n.parent === 'bookshop').map(n => n.id);
  assert.equal(name(all.diff(uc, all.apply(uc, del(...held)())).model, 'shopping', 'bookshop'), 'Subject Online bookshop');
  assert.equal(name(all.diff(uc, all.apply(uc, del('bookshop', ...held)())).model, 'shopping', 'bookshop'), name(uc, 'shopping', 'bookshop'));
  const sm = load('examples/types/uml-state-machine.json'), parcel = sm.nodes.filter(n => n.parent === 'fulfilling.parcel').map(n => n.id);
  assert.equal(name(all.diff(sm, all.apply(sm, del(...parcel)())).model, 'order-life', 'fulfilling.parcel'), 'Region Parcel of Fulfilling');
});

// audit 60's known gap of 0.45.0 (docs/diagrams/notes/typed-repoint.md): in a typed view that lists its lines, a line re-pointed
// while the view stopped listing it, or while its old end left the view, was drawn back removed under the model line's id between
// its old ends, and validate() said the id was used twice. Its copy now has an id of its own, the line's id and "~old"; a view
// that numbers its steps (a C4 dynamic view, whose step names a model relationship) draws none and says it is taken out
test('known gap of 0.45.0: a typed view\'s re-pointed line it stopped listing or lost an end of comes back under a free id, or not at all in a C4 dynamic view; the diff model validates', () => {
  const quiet = f => { const k = console.warn; console.warn = () => {}; try { return f(); } finally { console.warn = k; } };
  const twice = m => quiet(() => all.validate(m)).filter(p => p.level === 'error' && /used twice|needs an id/.test(p.message)).map(p => p.message);
  const files = ['c4-gallery', 'sysml-block-definition', 'uml-class', 'uml-communication', 'uml-deployment', 'uml-package'].map(f => `tests/fixtures/${f}.json`); // copies of the gallery models
  let cases = 0;
  for (const f of files) { const M = load(f);
    M.views.forEach((v, vi) => { if (!Array.isArray(v.edges)) return; const lid = v.edges.find(x => typeof x === 'string' && M.edges.some(e => e.id === x && v.nodeIds.includes(e.to)));
      if (!lid) return; const e = M.edges.find(x => x.id === lid), type = id => (M.nodes.find(n => n.id === id) || {}).type;
      const to = M.nodes.find(n => n.id !== e.to && n.id !== e.from && n.type === type(e.to)); if (!to) return;
      for (const hide of [false, true]) {
        const b = edit(M, x => { x.edges.find(y => y.id === lid).to = to.id; x.views[vi].edges = x.views[vi].edges.filter(y => y !== lid); if (hide) x.views[vi].nodeIds = x.views[vi].nodeIds.filter(y => y !== e.to); });
        const d = quiet(() => all.diff(M, b)), tag = `${f} ${v.id} ${lid}${hide ? ' with its old end hidden' : ''}`; cases++;
        assert.deepEqual(twice(d.model), [], tag);
        const own = d.model.views[vi].edges.filter(x => x && typeof x === 'object' && x.type === e.type && x.from === e.from && x.to === e.to && x.change === 'removed');
        if (v.diagram === 'c4.dynamic') assert.deepEqual(own, [], tag + ': no step of its own');
        else assert.deepEqual(own.map(x => x.id), [`${lid}~old`], tag);
        if (!hide) assert.ok(d.summary.some(s => s.startsWith('takes the line from ') && s.includes(' out of the view ')), tag + ': said');
      } }); }
  assert.ok(cases >= 20, `every view tried (${cases})`);
  // drawn removed between its old ends, under its own id; an id the model holds already is passed over
  const C = load('tests/fixtures/uml-class.json'), B = edit(C, x => { x.edges.find(y => y.id === 'customer-orders').to = 'line'; x.views[0].edges = x.views[0].edges.filter(y => y !== 'customer-orders'); });
  const g = quiet(() => all.layout(all.diff(C, B).model, 'sales'));
  assert.deepEqual(g.edges.filter(x => x.change).map(x => [x.id, x.from, x.to, x.change]), [['customer-orders~old', 'customer', 'order', 'removed']]);
  const held = edit(C, x => { x.nodes.find(n => n.id === 'note-total').id = 'customer-orders~old'; x.edges.forEach(y => { if (y.from === 'note-total') y.from = 'customer-orders~old'; }); x.views.forEach(w => { w.nodeIds = w.nodeIds.map(i => i === 'note-total' ? 'customer-orders~old' : i); }); });
  const d2 = quiet(() => all.diff(held, edit(held, x => { x.edges.find(y => y.id === 'customer-orders').to = 'line'; x.views[0].edges = x.views[0].edges.filter(y => y !== 'customer-orders'); })));
  assert.deepEqual(twice(d2.model), []); assert.ok(d2.model.views[0].edges.some(x => x && x.id === 'customer-orders~old2'));
});

test('a typed model deleted (after null) keeps its schemaVersion and own fields, as one added does: its views draw typed (audit 73)', () => {
  const typed = readdirSync(new URL('fixtures/', import.meta.url)).filter(f => f.endsWith('.json')).map(f => [f, load('tests/fixtures/' + f)]).filter(([, m]) => m.schemaVersion === 2);
  assert.ok(typed.length > 10);
  const own = x => Object.fromEntries(Object.entries(x).filter(([k]) => !['nodes', 'edges', 'views', 'rules', 'stories', 'lenses'].includes(k)));
  for (const [f, m] of typed) {
    const gone = all.diff(m, null), born = all.diff(null, m);
    assert.equal(gone.model.schemaVersion, 2, f); assert.equal(born.model.schemaVersion, 2, f);
    assert.deepEqual(own(gone.model), own(m), f);
    assert.deepEqual(gone.model.views.map(v => v.diagram), m.views.map(v => v.diagram), f);
    assert.ok(gone.model.nodes.every(n => n.change === 'removed'), f);
  }
});

test('audit 85 [9]: diff() omits cascaded timing constraints when their deleted endpoint change stays out of timeline.changes, while keeping direct deletes and deleted lifelines', () => {
  const tm = {
    schemaVersion: 2,
    nodes: [
      { id: 'worker', type: 'uml.Lifeline', label: 'worker', props: { states: ['Idle', 'Waiting', 'Recording'] } },
      { id: 'payments', type: 'uml.Lifeline', label: 'payments', props: { states: ['Idle', 'Charging'] } },
    ],
    edges: [],
    views: [{
      id: 'one-charge',
      diagram: 'uml.timing',
      title: 'One charge',
      nodeIds: ['worker', 'payments'],
      edges: [],
      timeline: {
        unit: 'ms',
        changes: [
          { id: 'w-idle', lifeline: 'worker', at: 0, state: 'Idle' },
          { id: 'w-waiting', lifeline: 'worker', at: 100, state: 'Waiting' },
          { id: 'w-recording', lifeline: 'worker', at: 760, state: 'Recording' },
          { id: 'w-done', lifeline: 'worker', at: 900, state: 'Idle' },
          { id: 'p-idle', lifeline: 'payments', at: 0, state: 'Idle' },
          { id: 'p-charging', lifeline: 'payments', at: 140, state: 'Charging' },
        ],
        constraints: [
          { id: 'c-wait', type: 'uml.DurationConstraint', from: 'w-waiting', to: 'w-recording', label: '{<= 800 ms}' },
          { id: 'c-finished', type: 'uml.TimeConstraint', from: 'w-done', label: '{<= 1000 ms}' },
          { id: 'c-cross', type: 'uml.DurationConstraint', from: 'w-idle', to: 'p-charging', label: '{<= 500 ms}' },
        ],
      },
    }],
  };
  // deleting a change referenced by DurationConstraint or TimeConstraint
  for (const [cid, kid] of [['w-waiting', 'c-wait'], ['w-done', 'c-finished']]) {
    const after = all.apply(tm, { op: 'delete', id: cid });
    const d = all.diff(tm, after);
    assert.deepEqual(all.validate(d.model), [], cid);
    const g = all.layout(d.model, 'one-charge');
    assert.deepEqual(g.problems, [], cid);
    assert.ok(!d.model.views[0].timeline.constraints.some(c => c.id === kid), cid);
    assert.ok(d.views.includes('one-charge'), cid);
  }
  // deleting a constraint directly still restores it marked removed
  const noWait = edit(tm, m => { m.views[0].timeline.constraints.shift(); });
  const dCon = all.diff(tm, noWait);
  assert.deepEqual(all.validate(dCon.model), []);
  assert.equal(all.layout(dCon.model, 'one-charge').byId['c-wait'].change, 'removed');

  // deleting a lifeline that has a non-change nodeOverride still restores its changes and constraints
  const withOv = edit(tm, m => { m.views[0].nodeOverrides = { worker: { label: 'Worker' } }; });
  const dOv = all.diff(withOv, all.apply(withOv, { op: 'delete', id: 'worker' }));
  assert.deepEqual(all.validate(dOv.model), []);
  assert.equal(all.layout(dOv.model, 'one-charge').byId['w-waiting'].change, 'removed');
  assert.equal(all.layout(dOv.model, 'one-charge').byId['c-wait'].change, 'removed');

  // deleting one lifeline AND separately deleting a change on a remaining lifeline sharing a cross-lane constraint
  const both = all.apply(tm, [{ op: 'delete', id: 'worker' }, { op: 'delete', id: 'p-charging' }]);
  const dBoth = all.diff(tm, both);
  assert.deepEqual(all.validate(dBoth.model), []);
  assert.ok(!dBoth.model.views[0].timeline.constraints.some(c => c.id === 'c-cross'));
  assert.equal(all.layout(dBoth.model, 'one-charge').byId['c-wait'].change, 'removed');
});

test('audit 85 [10]: diff() after deleting a referenced uml.ExtensionPoint passes validate() across model, inline, string, and view-own extends', () => {
  const mk = mode => {
    const base = {
      schemaVersion: 2,
      nodes: mode === 'view-own' ? [] : [
        { id: 'u1', type: 'uml.UseCase', label: 'Base', members: [
          { id: 'ep1', type: 'uml.ExtensionPoint', label: 'ext' },
          { id: 'ep2', type: 'uml.ExtensionPoint', label: 'more' },
        ] },
        { id: 'u2', type: 'uml.UseCase', label: 'Extra' },
      ],
      edges: mode === 'model' || mode === 'listed'
        ? [{ id: 'e1', type: 'uml.Extend', from: 'u2', to: 'u1', props: { extensionPoints: ['ep1'] } }]
        : [],
      views: [{
        id: 'v',
        diagram: 'uml.use-case',
        nodeIds: ['u1', 'u2'],
        ...(mode === 'view-own' ? {
          nodes: [
            { id: 'u1', type: 'uml.UseCase', label: 'Base', members: [{ id: 'ep1', type: 'uml.ExtensionPoint', label: 'ext' }] },
            { id: 'u2', type: 'uml.UseCase', label: 'Extra' },
          ],
        } : {}),
        ...(mode === 'listed' ? { edges: ['e1'] }
          : mode === 'inline' || mode === 'view-own' ? { edges: [{ id: 'e1', type: 'uml.Extend', from: 'u2', to: 'u1', props: { extensionPoints: ['ep1'] } }] }
          : {}),
      }],
    };
    return base;
  };
  for (const mode of ['model', 'listed', 'inline', 'view-own']) {
    const a = mk(mode), b = all.apply(a, { op: 'delete', id: 'ep1' });
    assert.deepEqual(all.validate(b), [], mode);
    const d = all.diff(a, b);
    assert.deepEqual(all.validate(d.model), [], `${mode}: diff validates`);
    const e1 = all.layout(d.model, 'v').edges.find(e => e.id === 'e1');
    assert.equal(e1?.change, 'removed', `${mode}: removed extend is laid out`);
    if (mode !== 'view-own') assert.match(e1.label, /\(ext\)/, `${mode}: extend reads point name`);
  }
  const multi = mk('model');
  multi.edges[0].props.extensionPoints = ['ep1', 'ep2'];
  const dMulti = all.diff(multi, all.apply(multi, [{ op: 'delete', id: 'ep1' }, { op: 'delete', id: 'e1' }]));
  assert.deepEqual(all.validate(dMulti.model), []);
});

test('listedEdges types with omitted view.edges ignore unlisted model edges in layout and diff', () => {
  const cases = [
    ['uml.sequence', {
      schemaVersion: 2,
      nodes: [{ id: 'a', type: 'uml.Lifeline', label: 'A' }, { id: 'b', type: 'uml.Lifeline', label: 'B' }],
      edges: [{ id: 'm1', type: 'uml.Message', from: 'a', to: 'b', label: 'hi', props: { sort: 'call' } }],
      views: [{ id: 'v', title: 'Seq', diagram: 'uml.sequence', nodeIds: ['a', 'b'] }],
    }],
    ['uml.communication', {
      schemaVersion: 2,
      nodes: [{ id: 'a', type: 'uml.Lifeline', label: 'A' }, { id: 'b', type: 'uml.Lifeline', label: 'B' }],
      edges: [{ id: 'c1', type: 'uml.Connector', from: 'a', to: 'b' }, { id: 'm1', type: 'uml.Message', from: 'a', to: 'b', label: 'hi', props: { sort: 'call' } }],
      views: [{ id: 'v', title: 'Comm', diagram: 'uml.communication', nodeIds: ['a', 'b'] }],
    }],
    ['uml.timing', {
      schemaVersion: 2,
      nodes: [{ id: 'a', type: 'uml.Lifeline', label: 'A', props: { states: ['Idle', 'Run'] } }, { id: 'b', type: 'uml.Lifeline', label: 'B', props: { states: ['Off', 'On'] } }],
      edges: [{ id: 'm1', type: 'uml.Message', from: 'a', to: 'b', label: 'go', props: { sort: 'call' } }],
      views: [{ id: 'v', title: 'Time', diagram: 'uml.timing', nodeIds: ['a', 'b'] }],
    }],
    ['mindmap', {
      schemaVersion: 2,
      nodes: [{ id: 'a', type: 'mindmap.Topic', label: 'Root' }, { id: 'b', type: 'mindmap.Topic', label: 'Leaf', parent: 'a' }],
      edges: [{ id: 'x1', from: 'a', to: 'b', label: 'extra' }],
      views: [{ id: 'v', title: 'Map', diagram: 'mindmap', nodeIds: ['a', 'b'] }],
    }],
  ];
  for (const [kind, m1] of cases) {
    const m2 = structuredClone(m1); m2.edges = [];
    const g1 = all.layout(m1, 'v'), g2 = all.layout(m2, 'v');
    assert.deepEqual(g1.nodes.map(n => [n.id, n.x, n.y]), g2.nodes.map(n => [n.id, n.x, n.y]), `${kind} layout unaffected`);
    assert.deepEqual(all.diff(m1, m2).views, [], `${kind} diff.views empty when view.edges omitted`);
  }
});

test('audit 94 [3]: validate(diff(m0, m1).model) ignores removed (isGone / diffMarks) edges across UML structural and SysML diagrams', () => {
  const baseAssocs = {
    schemaVersion: 2,
    nodes: [
      { id: 'p1', type: 'uml.Package', label: 'P1' },
      { id: 'c1', type: 'uml.Class', label: 'C1' },
      { id: 'c2', type: 'uml.Class', label: 'C2' },
    ],
    edges: [{ id: 'd1', type: 'uml.Dependency', from: 'p1', to: 'c1' }],
    views: [{ id: 'v', diagram: 'uml.class', nodeIds: ['p1', 'c1'] }],
  };

  const cases = [
    ['class: reverse Generalization (generalization-cycle)', {
      schemaVersion: 2,
      nodes: [{ id: 'c1', type: 'uml.Class', label: 'C1' }, { id: 'c2', type: 'uml.Class', label: 'C2' }],
      edges: [{ id: 'g1', type: 'uml.Generalization', from: 'c1', to: 'c2' }],
      views: [{ id: 'v', diagram: 'uml.class', nodeIds: ['c1', 'c2'] }],
    }, [{ op: 'delete', id: 'g1' }, { op: 'add', element: { id: 'g2', type: 'uml.Generalization', from: 'c2', to: 'c1' }, view: 'v' }]],
    ['class: delete InterfaceRealization + retype', {
      schemaVersion: 2,
      nodes: [{ id: 'c1', type: 'uml.Class', label: 'C1' }, { id: 'i1', type: 'uml.Interface', label: 'I1' }],
      edges: [{ id: 'ir1', type: 'uml.InterfaceRealization', from: 'c1', to: 'i1' }],
      views: [{ id: 'v', diagram: 'uml.class', nodeIds: ['c1', 'i1'] }],
    }, [{ op: 'delete', id: 'ir1' }, { op: 'set', id: 'i1', path: 'type', value: 'uml.Class' }]],
    ['class: delete CommentLink + retype', {
      schemaVersion: 2,
      nodes: [{ id: 'c1', type: 'uml.Class', label: 'C1' }, { id: 'cmt', type: 'uml.Comment', label: 'note' }],
      edges: [{ id: 'l1', type: 'uml.CommentLink', from: 'cmt', to: 'c1' }],
      views: [{ id: 'v', diagram: 'uml.class', nodeIds: ['c1', 'cmt'] }],
    }, [{ op: 'delete', id: 'l1' }, { op: 'set', id: 'cmt', path: 'type', value: 'uml.Class' }]],
    ['owners: delete Dependency + reparent', baseAssocs, [{ op: 'delete', id: 'd1' }, { op: 'reparent', id: 'c1', parent: 'p1' }]],
    ['owners: hide Dependency in view.edges + reparent', {
      ...baseAssocs,
      views: [{ id: 'v', diagram: 'uml.class', nodeIds: ['p1', 'c1'], edges: ['d1'] }],
    }, [{ op: 'hide', id: 'd1', view: 'v' }, { op: 'reparent', id: 'c1', parent: 'p1' }]],
    ['owners: hide card + reparent (diffMarks.marks removed)', baseAssocs, [{ op: 'reparent', id: 'c1', parent: 'p1' }, { op: 'hide', id: 'c1', view: 'v' }]],
    ['object: delete Link + retype', {
      schemaVersion: 2,
      nodes: [{ id: 'o1', type: 'uml.InstanceSpecification', label: 'o1' }, { id: 'o2', type: 'uml.InstanceSpecification', label: 'o2' }],
      edges: [{ id: 'lk1', type: 'uml.Link', from: 'o1', to: 'o2' }],
      views: [{ id: 'v', diagram: 'uml.object', nodeIds: ['o1', 'o2'] }],
    }, [{ op: 'delete', id: 'lk1' }, { op: 'set', id: 'o2', path: 'type', value: 'uml.Class' }]],
    ['object: delete Association/Generalization breaking instance-of', {
      schemaVersion: 2,
      nodes: [
        { id: 'c1', type: 'uml.Class', label: 'C1' },
        { id: 'c2', type: 'uml.Class', label: 'C2', members: [{ id: 'c2.x', type: 'uml.Property', label: 'x' }] },
        { id: 'o1', type: 'uml.InstanceSpecification', label: 'o1', props: { classifier: 'C1' }, members: [{ id: 's1', type: 'uml.Slot', label: 'x', props: { value: '1' } }] },
      ],
      edges: [{ id: 'g1', type: 'uml.Generalization', from: 'c1', to: 'c2' }],
      views: [{ id: 'v', diagram: 'uml.object', nodeIds: ['o1', 'c1', 'c2'] }],
    }, [{ op: 'delete', id: 'g1' }, { op: 'delete', id: 's1' }]],
    ['package: delete PackageImport + retype', {
      schemaVersion: 2,
      nodes: [{ id: 'p1', type: 'uml.Package', label: 'P1' }, { id: 'p2', type: 'uml.Package', label: 'P2' }],
      edges: [{ id: 'i1', type: 'uml.PackageImport', from: 'p1', to: 'p2' }],
      views: [{ id: 'v', diagram: 'uml.package', nodeIds: ['p1', 'p2'] }],
    }, [{ op: 'delete', id: 'i1' }, { op: 'set', id: 'p2', path: 'type', value: 'uml.Class' }]],
    ['component: delete port + reparent', {
      schemaVersion: 2,
      nodes: [
        { id: 'c1', type: 'uml.Component', label: 'C1', members: [{ id: 'p1', type: 'uml.Port', label: 'p1' }] },
        { id: 'c2', type: 'uml.Component', label: 'C2' },
      ],
      edges: [{ id: 'k1', type: 'uml.Connector', from: 'p1', to: 'c2', props: { kind: 'assembly' } }],
      views: [{ id: 'v', diagram: 'uml.component', nodeIds: ['c1', 'c2'] }],
    }, [{ op: 'delete', id: 'p1' }, { op: 'reparent', id: 'c2', parent: 'c1' }]],
    ['component: delete Dependency + reparent (line-inside)', {
      schemaVersion: 2,
      nodes: [{ id: 'c1', type: 'uml.Component', label: 'C1' }, { id: 'c2', type: 'uml.Component', label: 'C2' }],
      edges: [{ id: 'd1', type: 'uml.Dependency', from: 'c1', to: 'c2' }],
      views: [{ id: 'v', diagram: 'uml.component', nodeIds: ['c1', 'c2'] }],
    }, [{ op: 'delete', id: 'd1' }, { op: 'reparent', id: 'c2', parent: 'c1' }]],
    ['deployment: delete CommunicationPath + reparent', {
      schemaVersion: 2,
      nodes: [{ id: 'n1', type: 'uml.Node', label: 'N1' }, { id: 'n2', type: 'uml.Node', label: 'N2' }],
      edges: [{ id: 'cp1', type: 'uml.CommunicationPath', from: 'n1', to: 'n2' }],
      views: [{ id: 'v', diagram: 'uml.deployment', nodeIds: ['n1', 'n2'] }],
    }, [{ op: 'delete', id: 'cp1' }, { op: 'reparent', id: 'n2', parent: 'n1' }]],
    ['deployment: delete Deployment + reparent (deployed-twice)', {
      schemaVersion: 2,
      nodes: [{ id: 'n1', type: 'uml.Node', label: 'N1' }, { id: 'n2', type: 'uml.Node', label: 'N2' }, { id: 'a1', type: 'uml.Artifact', label: 'A1' }],
      edges: [{ id: 'd1', type: 'uml.Deployment', from: 'a1', to: 'n1' }],
      views: [{ id: 'v', diagram: 'uml.deployment', nodeIds: ['n1', 'n2', 'a1'] }],
    }, [{ op: 'delete', id: 'd1' }, { op: 'reparent', id: 'a1', parent: 'n2' }]],
    ['deployment: delete Deployment + retype', {
      schemaVersion: 2,
      nodes: [{ id: 'n1', type: 'uml.Node', label: 'N1' }, { id: 'a1', type: 'uml.Artifact', label: 'A1' }],
      edges: [{ id: 'd1', type: 'uml.Deployment', from: 'a1', to: 'n1' }],
      views: [{ id: 'v', diagram: 'uml.deployment', nodeIds: ['n1', 'a1'] }],
    }, [{ op: 'delete', id: 'd1' }, { op: 'set', id: 'n1', path: 'type', value: 'uml.Artifact' }]],
    ['structure: delete Manifestation + retype', {
      schemaVersion: 2,
      nodes: [{ id: 'a1', type: 'uml.Artifact', label: 'A1' }, { id: 'c1', type: 'uml.Component', label: 'C1' }],
      edges: [{ id: 'mf1', type: 'uml.Manifestation', from: 'a1', to: 'c1' }],
      views: [{ id: 'v', diagram: 'uml.deployment', nodeIds: ['a1', 'c1'] }],
    }, [{ op: 'delete', id: 'mf1' }, { op: 'set', id: 'a1', path: 'type', value: 'uml.Node' }]],
    ['composite: delete Connector + valueType, RoleBinding + unparent', {
      schemaVersion: 2,
      nodes: [
        { id: 's', type: 'uml.Class', label: 'S', members: [
          { id: 'p1', type: 'uml.Property', label: 'p1', props: { valueType: 'T1' } },
          { id: 'p2', type: 'uml.Property', label: 'p2', props: { valueType: 'T1' } },
        ] },
        { id: 't1', type: 'uml.Class', label: 'T1', members: [{ id: 'a', type: 'uml.Port', label: 'a' }, { id: 'b', type: 'uml.Port', label: 'b' }] },
        { id: 't2', type: 'uml.Class', label: 'T2' },
        { id: 'col', type: 'uml.Collaboration', label: 'C', members: [{ id: 'r', type: 'uml.Property', label: 'r' }] },
        { id: 'cu', type: 'uml.CollaborationUse', label: 'u', parent: 's', props: { collaboration: 'C' } },
      ],
      edges: [
        { id: 'k1', type: 'uml.Connector', from: 'a', to: 'b', props: { ends: { from: { part: 'p1' }, to: { part: 'p2' } } } },
        { id: 'rb1', type: 'uml.RoleBinding', from: 'p1', to: 'cu', label: 'r' },
      ],
      views: [{ id: 'v', diagram: 'uml.composite-structure', subject: 's', nodeIds: ['s', 'cu'] }],
    }, [{ op: 'delete', id: 'k1' }, { op: 'set', id: 'p1', path: 'props.valueType', value: 'T2' }, { op: 'delete', id: 'rb1' }, { op: 'reparent', id: 'cu', parent: null }]],
    ['profile: delete Extension, ProfileApplication, reverse stereotype Generalization', {
      schemaVersion: 2,
      nodes: [
        { id: 'p', type: 'uml.Profile', label: 'P' },
        { id: 's1', type: 'uml.Stereotype', label: 'S1', parent: 'p' },
        { id: 's2', type: 'uml.Stereotype', label: 'S2', parent: 'p' },
        { id: 'mc', type: 'uml.MetaclassReference', label: 'Class', parent: 'p' },
        { id: 'pkg', type: 'uml.Package', label: 'AppPkg' },
      ],
      edges: [
        { id: 'ex1', type: 'uml.Extension', from: 's1', to: 'mc' },
        { id: 'g1', type: 'uml.Generalization', from: 's2', to: 's1' },
        { id: 'ap1', type: 'uml.ProfileApplication', from: 'pkg', to: 'p' },
      ],
      views: [{ id: 'v', diagram: 'uml.profile', nodeIds: ['p', 's1', 's2', 'mc', 'pkg'] }],
    }, [
      { op: 'delete', id: 'ex1' }, { op: 'set', id: 'mc', path: 'type', value: 'uml.Class' },
      { op: 'delete', id: 'g1' }, { op: 'add', element: { id: 'g2', type: 'uml.Generalization', from: 's1', to: 's2' }, view: 'v' },
      { op: 'delete', id: 'ap1' }, { op: 'set', id: 'pkg', path: 'type', value: 'uml.Class' },
    ]],
    ['sysml.block-definition: delete Generalization + retype', {
      schemaVersion: 2,
      nodes: [{ id: 'b1', type: 'sysml.Block', label: 'B1' }, { id: 'b2', type: 'sysml.Block', label: 'B2' }],
      edges: [{ id: 'g1', type: 'uml.Generalization', from: 'b1', to: 'b2' }],
      views: [{ id: 'v', diagram: 'sysml.block-definition', nodeIds: ['b1', 'b2'] }],
    }, [{ op: 'delete', id: 'g1' }, { op: 'set', id: 'b2', path: 'type', value: 'sysml.ValueType' }]],
    ['sysml.requirement: delete Copy + retype', {
      schemaVersion: 2,
      nodes: [
        { id: 'r1', type: 'sysml.Requirement', label: 'R1', props: { reqId: 'R-1', text: 'a' } },
        { id: 'r2', type: 'sysml.Requirement', label: 'R2', props: { reqId: 'R-2', text: 'a' } },
      ],
      edges: [{ id: 'c1', type: 'sysml.Copy', from: 'r1', to: 'r2' }],
      views: [{ id: 'v', diagram: 'sysml.requirement', nodeIds: ['r1', 'r2'] }],
    }, [{ op: 'delete', id: 'c1' }, { op: 'set', id: 'r1', path: 'type', value: 'sysml.Block' }]],
    ['sysml.internal-block: delete Connector + change flow direction', {
      schemaVersion: 2,
      nodes: [
        { id: 'sys', type: 'sysml.Block', label: 'Sys', members: [
          { id: 'sys.a', type: 'sysml.PartProperty', label: 'a', props: { valueType: 'A' } },
          { id: 'sys.b', type: 'sysml.PartProperty', label: 'b', props: { valueType: 'B' } },
        ] },
        { id: 'if1', type: 'sysml.InterfaceBlock', label: 'If1', members: [{ id: 'if1.f', type: 'sysml.FlowProperty', label: 'f', props: { direction: 'in' } }] },
        { id: 'ba', type: 'sysml.Block', label: 'A', members: [{ id: 'ba.p', type: 'sysml.Port', label: 'p', props: { kind: 'proxy', valueType: 'If1' } }] },
        { id: 'bb', type: 'sysml.Block', label: 'B', members: [{ id: 'bb.q', type: 'sysml.Port', label: 'q', props: { kind: 'proxy', valueType: '~If1' } }] },
      ],
      edges: [{ id: 'cn1', type: 'sysml.Connector', from: 'ba.p', to: 'bb.q', props: { ends: { from: { part: 'sys.a' }, to: { part: 'sys.b' } } } }],
      views: [{ id: 'v', diagram: 'sysml.internal-block', subject: 'sys', nodeIds: ['sys'] }],
    }, [{ op: 'delete', id: 'cn1' }, { op: 'set', id: 'bb.q', path: 'props.valueType', value: 'If1' }]],
    ['sysml.parametric: delete BindingConnector + replace binding', {
      schemaVersion: 2,
      nodes: [
        { id: 'cb', type: 'sysml.ConstraintBlock', label: 'Eq', props: { constraint: 'y = x' }, members: [
          { id: 'cb.x', type: 'sysml.ConstraintParameter', label: 'x', props: { valueType: 'Real' } },
          { id: 'cb.y', type: 'sysml.ConstraintParameter', label: 'y', props: { valueType: 'Real' } },
        ] },
        { id: 'sys', type: 'sysml.Block', label: 'Sys', members: [
          { id: 'sys.eq', type: 'sysml.ConstraintProperty', label: 'eq', props: { valueType: 'Eq' } },
          { id: 'sys.vx', type: 'sysml.ValueProperty', label: 'vx', props: { valueType: 'Real' } },
          { id: 'sys.vy', type: 'sysml.ValueProperty', label: 'vy', props: { valueType: 'Real' } },
        ] },
      ],
      edges: [
        { id: 'b1', type: 'sysml.BindingConnector', from: 'sys.vx', to: 'cb.x', props: { ends: { to: { part: 'sys.eq' } } } },
        { id: 'b2', type: 'sysml.BindingConnector', from: 'sys.vy', to: 'cb.y', props: { ends: { to: { part: 'sys.eq' } } } },
      ],
      views: [{ id: 'v', diagram: 'sysml.parametric', subject: 'sys', nodeIds: ['sys'] }],
    }, [{ op: 'delete', id: 'b1' }, { op: 'add', element: { id: 'b3', type: 'sysml.BindingConnector', from: 'sys.vx', to: 'cb.x', props: { ends: { to: { part: 'sys.eq' } } } }, view: 'v' }]],
  ];

  for (const [label, m0, ops] of cases) {
    const m1 = all.apply(m0, ops);
    assert.deepEqual(all.validate(m0), [], `${label} m0`);
    assert.deepEqual(all.validate(m1), [], `${label} m1`);
    const d = all.diff(m0, m1);
    assert.deepEqual(all.validate(d.model), [], `${label} diff`);
  }

  // Remaining live broken edges on a diff model are still reported
  const m0 = {
    schemaVersion: 2,
    nodes: [{ id: 'c1', type: 'uml.Class', label: 'C1' }, { id: 'c2', type: 'uml.Class', label: 'C2' }],
    edges: [{ id: 'g1', type: 'uml.Generalization', from: 'c1', to: 'c2' }],
    views: [{ id: 'v', diagram: 'uml.class', nodeIds: ['c1', 'c2'] }],
  };
  const mBad = all.apply(m0, [{ op: 'delete', id: 'g1' }, { op: 'add', element: { id: 'bad', type: 'uml.InterfaceRealization', from: 'c1', to: 'c2' }, view: 'v' }]);
  const dBad = all.diff(m0, mBad);
  assert.deepEqual(all.validate(dBad.model).map(p => [p.rule, p.ids]), [['realization-target', ['bad', 'c1', 'c2']]]);
});

test('audit 95 [2]: validate(diff(m0, m1).model) ignores removed nodes, removed members, and nodeOverrides-hidden untyped nodes across UML structural types', () => {
  const runDiffCase = (label, m0, m1) => {
    assert.deepEqual(all.validate(m0), [], `${label} m0`);
    assert.deepEqual(all.validate(m1), [], `${label} m1`);
    const d = all.diff(m0, m1);
    assert.deepEqual(all.validate(d.model), [], `${label} diff`);
    return d;
  };

  // 1. uml.class: replaced classifier name, deleted literal when retyped Enumeration -> Class, and deleted member in Package
  {
    const m0 = {
      schemaVersion: 2,
      nodes: [
        { id: 'c0', type: 'uml.Class', label: 'Customer', members: [{ id: 'c0.a', type: 'uml.Property', label: 'id' }] },
        { id: 'e0', type: 'uml.Enumeration', label: 'Status', members: [{ id: 'e0.l', type: 'uml.EnumerationLiteral', label: 'OK' }] },
      ],
      edges: [],
      views: [{ id: 'vc', diagram: 'uml.class', nodeIds: ['c0', 'e0'] }],
    };
    const m1 = structuredClone(m0);
    m1.nodes = [
      { id: 'c1', type: 'uml.Class', label: 'Customer' },
      { id: 'e0', type: 'uml.Class', label: 'Status', members: [] },
    ];
    m1.views[0].nodeIds = ['c1', 'e0'];
    runDiffCase('uml.class classifier-names + member-kinds', m0, m1);
  }

  // 2. uml.package: replaced package ID with same name (package-names)
  runDiffCase(
    'uml.package package-names',
    { schemaVersion: 2, nodes: [{ id: 'p0', type: 'uml.Package', label: 'Sales' }], edges: [], views: [{ id: 'vp', diagram: 'uml.package', nodeIds: ['p0'] }] },
    { schemaVersion: 2, nodes: [{ id: 'p1', type: 'uml.Package', label: 'Sales' }], edges: [], views: [{ id: 'vp', diagram: 'uml.package', nodeIds: ['p1'] }] },
  );

  // 3. uml.profile: replaced stereotype/profile ID (stereotype-names) & retyped Profile->Package while deleting Stereotype (profile-owns)
  {
    const m0 = {
      schemaVersion: 2,
      nodes: [
        { id: 'pr', type: 'uml.Profile', label: 'Conv' },
        { id: 's0', type: 'uml.Stereotype', label: 'entity', parent: 'pr' },
        { id: 'mc', type: 'uml.MetaclassReference', label: 'Class', parent: 'pr' },
      ],
      edges: [],
      views: [{ id: 'vf', diagram: 'uml.profile', nodeIds: ['pr', 's0', 'mc'] }],
    };
    const m1Rep = structuredClone(m0);
    m1Rep.nodes[1] = { id: 's1', type: 'uml.Stereotype', label: 'Entity', parent: 'pr' };
    m1Rep.views[0].nodeIds = ['pr', 's1', 'mc'];
    runDiffCase('uml.profile stereotype-names', m0, m1Rep);

    const m1Retype = { schemaVersion: 2, nodes: [{ id: 'pr', type: 'uml.Package', label: 'Conv' }], edges: [], views: [{ id: 'vf', diagram: 'uml.profile', nodeIds: ['pr'] }] };
    runDiffCase('uml.profile profile-owns', m0, m1Retype);
  }

  // 4. uml.component & structure.js: delete Port while retyping owner, and delete Component while retyping Package owner
  runDiffCase(
    'uml.component port-owner + component-owner',
    {
      schemaVersion: 2,
      nodes: [
        { id: 'k', type: 'uml.Component', label: 'Svc', members: [{ id: 'k.p', type: 'uml.Port', label: 'api' }] },
        { id: 'pkg', type: 'uml.Package', label: 'Core' },
        { id: 'sub', type: 'uml.Component', label: 'Worker', parent: 'pkg' },
      ],
      edges: [],
      views: [{ id: 'vk', diagram: 'uml.component', nodeIds: ['k', 'pkg', 'sub'] }],
    },
    {
      schemaVersion: 2,
      nodes: [
        { id: 'k', type: 'uml.Package', label: 'Svc', members: [] },
        { id: 'pkg', type: 'uml.Interface', label: 'Core' },
      ],
      edges: [],
      views: [{ id: 'vk', diagram: 'uml.component', nodeIds: ['k', 'pkg'] }],
    },
  );

  // 5. uml.deployment: delete ExecutionEnvironment while retyping Device -> DeploymentSpecification (nest-kinds)
  runDiffCase(
    'uml.deployment nest-kinds',
    {
      schemaVersion: 2,
      nodes: [
        { id: 'd', type: 'uml.Device', label: 'Box' },
        { id: 'ee', type: 'uml.ExecutionEnvironment', label: 'JVM', parent: 'd' },
      ],
      edges: [],
      views: [{ id: 'vd', diagram: 'uml.deployment', nodeIds: ['d', 'ee'] }],
    },
    {
      schemaVersion: 2,
      nodes: [{ id: 'd', type: 'uml.DeploymentSpecification', label: 'Box' }],
      edges: [],
      views: [{ id: 'vd', diagram: 'uml.deployment', nodeIds: ['d'] }],
    },
  );

  // 6. owners.js: delete child Class while retyping Package -> Class (owner-kinds)
  runDiffCase(
    'owners.js owner-kinds',
    {
      schemaVersion: 2,
      nodes: [{ id: 'pkg', type: 'uml.Package', label: 'P' }, { id: 'c', type: 'uml.Class', label: 'C', parent: 'pkg' }],
      edges: [],
      views: [{ id: 'vc', diagram: 'uml.class', nodeIds: ['pkg', 'c'] }],
    },
    {
      schemaVersion: 2,
      nodes: [{ id: 'pkg', type: 'uml.Class', label: 'P' }],
      edges: [],
      views: [{ id: 'vc', diagram: 'uml.class', nodeIds: ['pkg'] }],
    },
  );

  // 7. uml.object: delete InstanceSpecification + change classifier attr (instance-of), and delete Slot when Class retyped (slot-kinds)
  runDiffCase(
    'uml.object instance-of + slot-kinds',
    {
      schemaVersion: 2,
      nodes: [
        { id: 'cls', type: 'uml.Class', label: 'Order', members: [{ id: 'cls.t', type: 'uml.Property', label: 'total' }] },
        { id: 'o1', type: 'uml.InstanceSpecification', label: 'ord', props: { classifier: 'Order' }, members: [{ id: 'o1.t', type: 'uml.Slot', label: 'total' }] },
        { id: 'o2', type: 'uml.InstanceSpecification', label: 'o2', members: [{ id: 'o2.s', type: 'uml.Slot', label: 'x' }] },
      ],
      edges: [],
      views: [{ id: 'vo', diagram: 'uml.object', nodeIds: ['o1', 'o2'] }],
    },
    {
      schemaVersion: 2,
      nodes: [
        { id: 'cls', type: 'uml.Class', label: 'Order', members: [{ id: 'cls.t', type: 'uml.Operation', label: 'total' }] },
        { id: 'o2', type: 'uml.Class', label: 'o2', members: [] },
      ],
      edges: [],
      views: [{ id: 'vo', diagram: 'uml.object', nodeIds: ['o2'] }],
    },
  );

  // 8. uml.composite-structure: delete part + CollaborationUse while retyping targets, plus deleted subject
  runDiffCase(
    'uml.composite-structure part-type + collaboration-named',
    {
      schemaVersion: 2,
      nodes: [
        { id: 'col', type: 'uml.Collaboration', label: 'Sale', members: [{ id: 'r1', type: 'uml.Property', label: 'buyer' }] },
        { id: 'ctx', type: 'uml.Class', label: 'Store', members: [{ id: 'p1', type: 'uml.Property', label: 'cust', props: { valueType: 'Worker' } }] },
        { id: 'w', type: 'uml.Class', label: 'Worker' },
        { id: 'cu', type: 'uml.CollaborationUse', label: 'sale', parent: 'ctx', props: { collaboration: 'Sale' } },
      ],
      edges: [{ id: 'b1', type: 'uml.RoleBinding', from: 'p1', to: 'cu', label: 'buyer' }],
      views: [{ id: 'v', diagram: 'uml.composite-structure', subject: 'ctx', nodeIds: ['ctx', 'cu', 'col', 'w'] }],
    },
    {
      schemaVersion: 2,
      nodes: [
        { id: 'col', type: 'uml.Class', label: 'Sale' },
        { id: 'ctx', type: 'uml.Class', label: 'Store', members: [] },
        { id: 'w', type: 'uml.Package', label: 'Worker' },
      ],
      edges: [],
      views: [{ id: 'v', diagram: 'uml.composite-structure', subject: 'ctx', nodeIds: ['ctx', 'col', 'w'] }],
    },
  );

  // 9. Untyped nodes hidden via view.nodeOverrides (change: 'removed') do not trigger false class/owner/object rules
  {
    const m0 = {
      schemaVersion: 2,
      nodes: [
        { id: 'h', type: 'uml.Class', label: 'Host' },
        { id: 'u', label: 'Item', parent: 'h', members: [{ id: 'u.a', type: 'uml.Property', label: 'x' }, { id: 'u.b', type: 'uml.Property', label: 'x' }] },
        { id: 'c', type: 'uml.Class', label: 'Item' },
      ],
      edges: [],
      views: [
        { id: 'vc', diagram: 'uml.class', nodeIds: ['u', 'c'], nodeOverrides: { u: { change: 'removed' } } },
        { id: 'vo', diagram: 'uml.object', nodeIds: ['u'], nodeOverrides: { u: { change: 'removed' } } },
      ],
    };
    assert.deepEqual(all.validate(m0), []);
  }

  // 10. Negative checks: live edges/elements referencing removed targets still report errors
  {
    const dangling = {
      schemaVersion: 2,
      nodes: [
        { id: 'p1', type: 'uml.Package', label: 'P1' },
        { id: 'p2', type: 'uml.Package', label: 'P2', change: 'removed' },
        { id: 'mc', type: 'uml.MetaclassReference', label: 'Class', change: 'removed', parent: 'prof' },
        { id: 'prof', type: 'uml.Profile', label: 'Prof' },
        { id: 'st', type: 'uml.Stereotype', label: 's', parent: 'prof' },
        { id: 'art', type: 'uml.Artifact', label: 'a.jar' },
        { id: 'cp', type: 'uml.Component', label: 'Svc', change: 'removed' },
      ],
      edges: [
        { id: 'imp', type: 'uml.PackageImport', from: 'p1', to: 'p2' },
        { id: 'ext', type: 'uml.Extension', from: 'st', to: 'mc' },
        { id: 'man', type: 'uml.Manifestation', from: 'art', to: 'cp' },
      ],
      views: [
        { id: 'vp', diagram: 'uml.package', nodeIds: ['p1'] },
        { id: 'vf', diagram: 'uml.profile', nodeIds: ['prof', 'st'] },
        { id: 'vk', diagram: 'uml.component', nodeIds: ['art'] },
      ],
    };
    const rulesSeen = all.validate(dangling).map(p => p.rule).sort();
    assert.deepEqual(rulesSeen, ['extension-ends', 'import-ends', 'manifest-ends']);
  }
});

test('audit 95 [9]: validate(diff(m0, m1).model) ignores removed edges, nodes, and subjects across er, flowchart, dfd, uml.information-flow, and c4', () => {
  const runDiffCase = (label, m0, m1) => {
    assert.deepEqual(all.validate(m0), [], `${label} m0`);
    assert.deepEqual(all.validate(m1), [], `${label} m1`);
    const d = all.diff(m0, m1);
    assert.deepEqual(all.validate(d.model), [], `${label} diff`);
    return d;
  };

  // 1. er: delete weak entity + identifying relationship & dangling FK column, plus whole view delete
  runDiffCase(
    'er identifying + FK + deleted view',
    {
      schemaVersion: 2,
      nodes: [
        { id: 'ord', type: 'er.Entity', label: 'Order', members: [{ id: 'ord.id', type: 'er.Column', label: 'id', props: { primaryKey: true, dataType: 'int' } }] },
        {
          id: 'item',
          type: 'er.Entity',
          label: 'OrderItem',
          members: [
            { id: 'item.ord_id', type: 'er.Column', label: 'ord_id', props: { primaryKey: true, foreignKey: true, dataType: 'int', references: 'ord.id' } },
            { id: 'item.no', type: 'er.Column', label: 'line_no', props: { primaryKey: true, dataType: 'int' } },
          ],
        },
        { id: 'note', type: 'uml.Comment', label: 'FK note' },
      ],
      edges: [
        { id: 'r_id', type: 'er.Relationship', from: 'ord', to: 'item', props: { identifying: true, ends: { from: { multiplicity: '1' }, to: { multiplicity: '1..*' } } } },
        { id: 'cl', type: 'uml.CommentLink', from: 'note', to: 'item' },
      ],
      views: [
        { id: 've1', diagram: 'er', nodeIds: ['ord', 'item', 'note'] },
        { id: 've2', diagram: 'er', nodeIds: ['ord', 'item'], edges: ['r_id'] },
      ],
    },
    {
      schemaVersion: 2,
      nodes: [{ id: 'ord', type: 'er.Entity', label: 'Order', members: [{ id: 'ord.id', type: 'er.Column', label: 'id', props: { primaryKey: true, dataType: 'int' } }] }],
      edges: [],
      views: [{ id: 've1', diagram: 'er', nodeIds: ['ord'] }],
    },
  );
  // er negative check: removed identifying edge does not hide identifying-key on live entity/relationship
  {
    const m0 = {
      schemaVersion: 2,
      nodes: [
        { id: 'p', type: 'er.Entity', label: 'Parent', members: [{ id: 'p.id', type: 'er.Column', label: 'id', props: { primaryKey: true, dataType: 'int' } }] },
        { id: 'c', type: 'er.Entity', label: 'Child', members: [{ id: 'c.p_id', type: 'er.Column', label: 'p_id', props: { primaryKey: true, foreignKey: true, dataType: 'int', references: 'p.id' } }] },
        { id: 's', type: 'er.Entity', label: 'Sub', members: [{ id: 's.id', type: 'er.Column', label: 'id', props: { primaryKey: true, dataType: 'int' } }, { id: 's.c_id', type: 'er.Column', label: 'c_id', props: { foreignKey: true, dataType: 'int', references: 'c.p_id' } }] },
      ],
      edges: [
        { id: 'id_e', type: 'er.Relationship', from: 'p', to: 'c', props: { identifying: true, ends: { from: { multiplicity: '1' }, to: { multiplicity: '1..*' } } } },
        { id: 'id_live', type: 'er.Relationship', from: 'c', to: 's', props: { identifying: false, ends: { from: { multiplicity: '1' }, to: { multiplicity: '1..*' } } } },
      ],
      views: [{ id: 'v', diagram: 'er', nodeIds: ['p', 'c', 's'] }],
    };
    const m1 = structuredClone(m0);
    m1.edges = [{ id: 'id_live', type: 'er.Relationship', from: 'c', to: 's', props: { identifying: true, ends: { from: { multiplicity: '1' }, to: { multiplicity: '1..*' } } } }];
    m1.nodes[1].members[0].props.foreignKey = false;
    delete m1.nodes[1].members[0].props.references;
    m1.nodes.shift();
    m1.views[0].nodeIds = ['c', 's'];
    const d = all.diff(m0, m1);
    assert.ok(all.validate(d.model).some(p => p.rule === 'identifying-key' && p.ids.includes('id_live')), 'live identifying-key error still fires alongside removed identifying edge');
  }

  // 2. flowchart: delete terminator + decision + flows (reachable, decision-exits, flow-ends, terminator-flows), plus deleted view & hidden node
  {
    const m0 = {
      schemaVersion: 2,
      nodes: [
        { id: 'st', type: 'flow.Terminator', label: 'Start' },
        { id: 'd', type: 'flow.Decision', label: 'OK?' },
        { id: 'p', type: 'flow.Process', label: 'Work' },
        { id: 'en', type: 'flow.Terminator', label: 'End' },
        { id: 'c', type: 'uml.Comment', label: 'Loop' },
      ],
      edges: [
        { id: 'f1', type: 'flow.Flow', from: 'st', to: 'd' },
        { id: 'f2', type: 'flow.Flow', from: 'd', to: 'p', label: 'yes' },
        { id: 'f3', type: 'flow.Flow', from: 'd', to: 'en', label: 'no' },
        { id: 'f4', type: 'flow.Flow', from: 'p', to: 'en' },
        { id: 'cl', type: 'uml.CommentLink', from: 'c', to: 'd' },
      ],
      views: [
        { id: 'vf1', diagram: 'flowchart', nodeIds: ['st', 'd', 'p', 'en', 'c'] },
        { id: 'vf2', diagram: 'flowchart', nodeIds: ['st', 'd', 'p', 'en'], edges: ['f1', 'f2', 'f3', 'f4'] },
      ],
    };
    const m1 = {
      schemaVersion: 2,
      nodes: [
        { id: 'st', type: 'flow.Terminator', label: 'Start' },
        { id: 'p', type: 'flow.Process', label: 'Work' },
        { id: 'en', type: 'flow.Terminator', label: 'End' },
      ],
      edges: [
        { id: 'f1b', type: 'flow.Flow', from: 'st', to: 'p' },
        { id: 'f4', type: 'flow.Flow', from: 'p', to: 'en' },
      ],
      views: [{ id: 'vf1', diagram: 'flowchart', nodeIds: ['st', 'p', 'en'] }],
    };
    runDiffCase('flowchart nodes + flows + deleted view', m0, m1);

    const hidden = {
      schemaVersion: 2,
      nodes: [
        { id: 'st', type: 'flow.Terminator', label: 'Start' },
        { id: 'p', type: 'flow.Process', label: 'Work' },
        { id: 'en', type: 'flow.Terminator', label: 'End' },
        { id: 'h', type: 'flow.Process', label: 'Hidden' },
      ],
      edges: [{ id: 'f', type: 'flow.Flow', from: 'st', to: 'p' }, { id: 'f2', type: 'flow.Flow', from: 'p', to: 'en' }],
      views: [{ id: 'vf', diagram: 'flowchart', nodeIds: ['st', 'p', 'en', 'h'], nodeOverrides: { h: { change: 'removed' } } }],
    };
    assert.deepEqual(all.validate(hidden), [], 'flowchart nodeOverrides removed ignores reachable');
  }

  // 3. dfd: delete process, data store, flows, level-1 child view, and hidden nodes
  runDiffCase(
    'dfd processes + flows + level + balance',
    {
      schemaVersion: 2,
      nodes: [
        { id: 'ext', type: 'dfd.ExternalEntity', label: 'User' },
        { id: 'p1', type: 'dfd.Process', label: 'Intake', props: { number: '1' } },
        { id: 'p2', type: 'dfd.Process', label: 'Audit', props: { number: '1.1' } },
        { id: 'ds', type: 'dfd.DataStore', label: 'Orders', props: { number: 'D1' } },
      ],
      edges: [
        { id: 'df1', type: 'dfd.DataFlow', from: 'ext', to: 'p1', label: 'order' },
        { id: 'df2', type: 'dfd.DataFlow', from: 'p1', to: 'ds', label: 'record' },
        { id: 'df1_1', type: 'dfd.DataFlow', from: 'ext', to: 'p2', label: 'order' },
        { id: 'df2_1', type: 'dfd.DataFlow', from: 'p2', to: 'ds', label: 'record' },
      ],
      views: [
        { id: 'vd0', diagram: 'dfd', props: { level: 0 }, nodeIds: ['ext', 'p1', 'ds'], edges: ['df1', 'df2'] },
        { id: 'vd1', diagram: 'dfd', subject: 'p1', props: { level: 1 }, nodeIds: ['ext', 'p2', 'ds'], edges: ['df1_1', 'df2_1'] },
      ],
    },
    {
      schemaVersion: 2,
      nodes: [
        { id: 'ext', type: 'dfd.ExternalEntity', label: 'User' },
        { id: 'p1', type: 'dfd.Process', label: 'Intake', props: { number: '1' } },
      ],
      edges: [
        { id: 'df1', type: 'dfd.DataFlow', from: 'ext', to: 'p1', label: 'order' },
        { id: 'df3', type: 'dfd.DataFlow', from: 'p1', to: 'ext', label: 'receipt' },
      ],
      views: [{ id: 'vd0', diagram: 'dfd', props: { level: 0 }, nodeIds: ['ext', 'p1'] }],
    },
  );

  // 4. uml.information-flow: delete conveyed class, comment + CommentLink, whole view
  runDiffCase(
    'uml.information-flow flows + comments + deleted view',
    {
      schemaVersion: 2,
      nodes: [
        { id: 'a', type: 'uml.Class', label: 'Sender' },
        { id: 'b', type: 'uml.Class', label: 'Receiver' },
        { id: 'msg', type: 'uml.InformationItem', label: 'Signal' },
        { id: 'c', type: 'uml.Comment', label: 'Async' },
      ],
      edges: [
        { id: 'if1', type: 'uml.InformationFlow', from: 'a', to: 'b', props: { conveyed: ['msg'] } },
        { id: 'cl', type: 'uml.CommentLink', from: 'c', to: 'if1' },
      ],
      views: [
        { id: 'vi1', diagram: 'uml.information-flow', nodeIds: ['a', 'b', 'msg', 'c'] },
        { id: 'vi2', diagram: 'uml.information-flow', nodeIds: ['a', 'b'], edges: ['if1'] },
      ],
    },
    {
      schemaVersion: 2,
      nodes: [
        { id: 'a', type: 'uml.Class', label: 'Sender' },
        { id: 'b', type: 'uml.Class', label: 'Receiver' },
      ],
      edges: [],
      views: [{ id: 'vi1', diagram: 'uml.information-flow', nodeIds: ['a', 'b'] }],
    },
  );

  // 5. c4.container, c4.dynamic, c4.deployment: deleted SoftwareSystem subject, containers, steps, comment links & whole view
  runDiffCase(
    'c4 container + dynamic + deployment deleted subject + steps + views',
    {
      schemaVersion: 2,
      nodes: [
        { id: 'sys', type: 'c4.SoftwareSystem', label: 'Shop', props: { description: 'Store' } },
        { id: 'api', type: 'c4.Container', label: 'API', parent: 'sys', props: { technology: 'Go', description: 'API' } },
        { id: 'db', type: 'c4.Container', label: 'DB', parent: 'sys', props: { technology: 'PG', description: 'DB' } },
        { id: 'ext', type: 'c4.SoftwareSystem', label: 'Pay', props: { description: 'Gateway', external: true } },
        { id: 'u', type: 'c4.Person', label: 'Buyer', props: { description: 'User' } },
        { id: 'dn', type: 'c4.DeploymentNode', label: 'Cloud', props: { technology: 'AWS' } },
        { id: 'dn2', type: 'c4.DeploymentNode', label: 'CacheNode', props: { technology: 'VM' } },
        { id: 'ci', type: 'c4.ContainerInstance', label: 'API 1', parent: 'dn', props: { container: 'api' } },
        { id: 'c', type: 'uml.Comment', label: 'Note' },
      ],
      edges: [
        { id: 'r1', type: 'c4.Relationship', from: 'u', to: 'api', label: 'Calls' },
        { id: 'r2', type: 'c4.Relationship', from: 'api', to: 'db', label: 'SQL' },
        { id: 'r3', type: 'c4.Relationship', from: 'api', to: 'ext', label: 'Pays' },
        { id: 'rd', type: 'c4.Relationship', from: 'dn2', to: 'ci', label: 'Routes' },
        { id: 'cl', type: 'uml.CommentLink', from: 'c', to: 'r2' },
      ],
      views: [
        { id: 'vc', diagram: 'c4.container', title: 'Containers', subject: 'sys', nodeIds: ['u', 'api', 'db', 'ext', 'c'] },
        { id: 'vd', diagram: 'c4.dynamic', title: 'Dynamic', subject: 'sys', nodeIds: ['u', 'api', 'db'], edges: ['r1', 'r2'] },
        { id: 'vd_gone', diagram: 'c4.dynamic', title: 'Gone Dynamic', subject: 'sys', nodeIds: ['u', 'api'], edges: ['r1'] },
        { id: 'vp', diagram: 'c4.deployment', title: 'Deployment', subject: 'sys', nodeIds: ['dn', 'dn2', 'ci'] },
      ],
    },
    {
      schemaVersion: 2,
      nodes: [
        { id: 'ext', type: 'c4.SoftwareSystem', label: 'Pay', props: { description: 'Gateway', external: true } },
        { id: 'u', type: 'c4.Person', label: 'Buyer', props: { description: 'User' } },
        { id: 'dn', type: 'c4.DeploymentNode', label: 'Cloud', props: { technology: 'AWS' } },
        { id: 'dn2', type: 'c4.DeploymentNode', label: 'CacheNode', props: { technology: 'VM' } },
      ],
      edges: [{ id: 's1', type: 'c4.Relationship', from: 'u', to: 'ext', label: 'Visits' }],
      views: [
        { id: 'vc', diagram: 'c4.landscape', title: 'Landscape', nodeIds: ['u', 'ext'] },
        { id: 'vd', diagram: 'c4.dynamic', title: 'Dynamic', nodeIds: ['u', 'ext'], edges: ['s1'] },
        { id: 'vp', diagram: 'c4.deployment', title: 'Deployment', nodeIds: ['dn', 'dn2'] },
      ],
    },
  );

  // 6. Negative check across M2: live invalid/dangling edges still fail while removed siblings are ignored
  {
    const broken = {
      schemaVersion: 2,
      nodes: [
        { id: 'st', type: 'flow.Terminator', label: 'Start' },
        { id: 'en', type: 'flow.Terminator', label: 'End', change: 'removed' },
        { id: 'ext', type: 'dfd.ExternalEntity', label: 'User' },
        { id: 'pr', type: 'dfd.Process', label: 'P', change: 'removed', props: { number: '1' } },
        { id: 'a', type: 'uml.Class', label: 'A' },
        { id: 'b', type: 'uml.Class', label: 'B', change: 'removed' },
        { id: 'sys', type: 'c4.SoftwareSystem', label: 'S' },
        { id: 'c1', type: 'c4.Container', label: 'C1', parent: 'sys', props: { technology: 'Go', description: 'C1' } },
        { id: 'c2', type: 'c4.Container', label: 'C2', parent: 'sys', change: 'removed', props: { technology: 'PG', description: 'C2' } },
      ],
      edges: [
        { id: 'fe', type: 'flow.Flow', from: 'st', to: 'en' },
        { id: 'de', type: 'dfd.DataFlow', from: 'ext', to: 'pr', label: 'x' },
        { id: 'ie', type: 'uml.InformationFlow', from: 'a', to: 'b' },
        { id: 'ce', type: 'c4.Relationship', from: 'c1', to: 'sys', label: 'Calls' },
        { id: 'ce_gone', type: 'c4.Relationship', from: 'c1', to: 'sys', change: 'removed', label: 'Old' },
      ],
      views: [
        { id: 'vf', diagram: 'flowchart', nodeIds: ['st'] },
        { id: 'vd', diagram: 'dfd', nodeIds: ['ext'] },
        { id: 'vi', diagram: 'uml.information-flow', nodeIds: ['a'], edges: ['ie'] },
        { id: 'vc', diagram: 'c4.container', title: 'Containers', subject: 'sys', nodeIds: ['c1'] },
      ],
    };
    const probs = all.validate(broken);
    const seen = new Set(probs.map(p => p.rule));
    assert.ok(seen.has('flow-ends'), `expected flow-ends, got ${[...seen]}`);
    assert.ok(seen.has('dfd-flow-process'), `expected dfd-flow-process, got ${[...seen]}`);
    assert.ok(seen.has('conveyed-some'), `expected conveyed-some, got ${[...seen]}`);
    const c4Rels = probs.filter(p => p.rule === 'c4-relationship').map(p => p.ids[0]);
    assert.deepEqual(c4Rels, ['ce'], `expected only live ce, got ${c4Rels}`);
  }
});

test('audit 95 [13]: validate(diff(m0, m1).model) ignores removed nodes, members, and nodeOverrides in Mindmap and SysML (BDD, Requirement, IBD, Parametric)', () => {
  // 1) Mindmap: deleting a parent + child, a second root, a non-topic, a broken side, and hiding a live parent in nodeOverrides
  {
    const m0 = {
      schemaVersion: 2,
      nodes: [
        { id: 'r1', type: 'mindmap.Topic', label: 'Root 1' },
        { id: 'r2', type: 'mindmap.Topic', label: 'Root 2' },
        { id: 'p', type: 'mindmap.Topic', label: 'Parent', parent: 'r1' },
        { id: 'c', type: 'mindmap.Topic', label: 'Child', parent: 'p' },
        { id: 'keep', type: 'mindmap.Topic', label: 'Kept', parent: 'h' },
        { id: 'h', type: 'mindmap.Topic', label: 'HiddenLive', parent: 'r1' },
        { id: 'nt', type: 'uml.Class', label: 'NonTopic' },
      ],
      edges: [],
      views: [{ id: 'vm', diagram: 'mindmap', nodeIds: ['r1', 'r2', 'p', 'c', 'h', 'keep', 'nt'], present: { p: { side: 'right' }, keep: { side: 'left' } } }],
    };
    const m1 = edit(m0, m => {
      m.nodes = m.nodes.filter(n => !['r2', 'p', 'c', 'nt'].includes(n.id));
      m.views[0].nodeIds = ['r1', 'keep'];
      m.views[0].present = { keep: { side: 'left' } };
    });
    const d = all.diff(m0, m1).model;
    assert.deepEqual(all.validate(d), all.validate(m1));
    assert.deepEqual(all.validate(d), []);

    // Negative checks: live child referencing removed parent STILL reports topic-parent; live non-topic in nodeIds STILL reports mindmap-kinds
    const bad = structuredClone(d);
    bad.nodes.push({ id: 'liveChild', type: 'mindmap.Topic', label: 'Orphan', parent: 'p' });
    bad.nodes.push({ id: 'liveNt', type: 'uml.Class', label: 'LiveNonTopic' });
    bad.views[0].nodeIds.push('liveChild', 'liveNt');
    const badRules = all.validate(bad).filter(x => x.ids.some(id => id === 'liveChild' || id === 'liveNt')).map(x => x.rule).sort();
    assert.deepEqual(badRules, ['mindmap-kinds', 'mindmap-root', 'topic-parent']);
  }

  // 2) SysML Block Definition: deleting InterfaceBlock + changing proxy port to full typed by that deleted name, deleting ConstraintBlock + Property + PartProperty
  {
    const m0 = {
      schemaVersion: 2,
      nodes: [
        { id: 'ib', type: 'sysml.InterfaceBlock', label: 'Power', members: [{ id: 'fp', type: 'sysml.FlowProperty', label: 'v', props: { direction: 'in', valueType: 'Real' } }] },
        { id: 'cb', type: 'sysml.ConstraintBlock', label: 'Law', members: [{ id: 'x', type: 'sysml.ConstraintParameter', label: 'x', props: { valueType: 'Real' } }] },
        { id: 'b2', type: 'sysml.Block', label: 'Cell' },
        {
          id: 'b1', type: 'sysml.Block', label: 'Bike',
          members: [
            { id: 'p1', type: 'sysml.Port', label: 'pwr', props: { kind: 'proxy', valueType: 'Power' } },
            { id: 'cp1', type: 'sysml.ConstraintProperty', label: 'law', props: { valueType: 'Law' } },
            { id: 'part1', type: 'sysml.PartProperty', label: 'cell', props: { valueType: 'Cell' } },
          ],
        },
      ],
      edges: [
        { id: 'a1', type: 'uml.Association', from: 'b1', to: 'b2', props: { ends: { from: { aggregation: 'composite' }, to: { role: 'cell', multiplicity: '1' } } } },
      ],
      views: [{ id: 'vb', diagram: 'sysml.block-definition', nodeIds: ['ib', 'cb', 'b2', 'b1'] }],
    };
    const m1 = edit(m0, m => {
      m.nodes = m.nodes.filter(n => n.id !== 'ib' && n.id !== 'cb' && n.id !== 'b2');
      m.edges = [];
      const bike = m.nodes.find(n => n.id === 'b1');
      bike.members = [
        { id: 'p1', type: 'sysml.Port', label: 'pwr', props: { kind: 'full', valueType: 'Power' } },
        { id: 'vbad', type: 'sysml.ValueProperty', label: 'vbad', props: { valueType: 'Real' } },
      ];
      m.views[0].nodeIds = ['b1'];
    });
    const d = all.diff(m0, m1).model;
    assert.deepEqual(all.validate(d), []);

    // Negative check: live proxy port typed by deleted InterfaceBlock STILL warns port-kind; live ConstraintProperty typed by deleted ConstraintBlock STILL warns constraint-type
    const bad = edit(d, m => {
      const bike = m.nodes.find(n => n.id === 'b1');
      bike.members.find(x => x.id === 'p1').props.kind = 'proxy';
      bike.members.push({ id: 'cpLive', type: 'sysml.ConstraintProperty', label: 'liveLaw', props: { valueType: 'Law' } });
    });
    const rules = all.validate(bad).map(p => p.rule).sort();
    assert.deepEqual(rules, ['constraint-type', 'port-kind']);
  }

  // 3) SysML Requirement: deleting duplicate-id Requirement, Block sharing Requirement name, invalid requirement member, and dangling relations
  {
    const m0 = {
      schemaVersion: 2,
      nodes: [
        { id: 'pkg', type: 'uml.Package', label: 'Reqs' },
        { id: 'r1', type: 'sysml.Requirement', label: 'Speed', parent: 'pkg', props: { reqId: 'R-1', text: 'Fast' } },
        { id: 'r2', type: 'sysml.Requirement', label: 'Range', parent: 'pkg', props: { reqId: 'R-2', text: 'Far' } },
        { id: 'b1', type: 'sysml.Block', label: 'Speed', parent: 'pkg', members: [{ id: 'vp', type: 'sysml.ValueProperty', label: 'target', props: { valueType: 'Speed' } }] },
      ],
      edges: [{ id: 'sat', type: 'sysml.Satisfy', from: 'b1', to: 'r2' }],
      views: [{ id: 'vr', diagram: 'sysml.requirement', nodeIds: ['pkg', 'r1', 'r2', 'b1'] }],
    };
    const m1 = edit(m0, m => {
      m.nodes = m.nodes.filter(n => n.id !== 'r2');
      m.edges = [];
      m.nodes.find(n => n.id === 'r1').props.reqId = 'R-2';
      m.views[0].nodeIds = ['pkg', 'r1', 'b1'];
    });
    const d = all.diff(m0, m1).model;
    assert.deepEqual(all.validate(d), []);

    // Adding another block with invalid member typed to deleted Requirement name checks live vs removed Block type lookup:
    // If Block 'Speed' is deleted leaving Requirement 'Speed' + live ValueProperty ': Speed', diff matches m1 (emits requirement-typing).
    const mBlockGone = edit(m0, m => {
      m.nodes = [
        m.nodes[0],
        m.nodes[1],
        { id: 'b2', type: 'sysml.Block', label: 'Wheel', parent: 'pkg', members: [{ id: 'vp2', type: 'sysml.ValueProperty', label: 'w', props: { valueType: 'Speed' } }] },
      ];
      m.edges = [];
      m.views[0].nodeIds = ['pkg', 'r1', 'b2'];
    });
    const dBG = all.diff(m0, mBlockGone).model;
    assert.deepEqual(all.validate(dBG).map(p => [p.level, p.rule]), all.validate(mBlockGone).map(p => [p.level, p.rule]));
    assert.deepEqual(all.validate(dBG).map(p => p.rule), ['requirement-typing']);
  }

  // 4) SysML Internal Block & Parametric siblings: removing non-inout FlowProperty / ConstraintProperty / ConstraintParameter keeps diff clean
  {
    const m0 = {
      schemaVersion: 2,
      nodes: [
        {
          id: 'ib', type: 'sysml.InterfaceBlock', label: 'Bus',
          members: [
            { id: 'f_in', type: 'sysml.FlowProperty', label: 'sigIn', props: { direction: 'in', valueType: 'Real' } },
            { id: 'f_io', type: 'sysml.FlowProperty', label: 'sigIO', props: { direction: 'inout', valueType: 'Real' } },
          ],
        },
        {
          id: 'cb', type: 'sysml.ConstraintBlock', label: 'Eq',
          members: [
            { id: 'pa', type: 'sysml.ConstraintParameter', label: 'a', props: { valueType: 'Real' } },
            { id: 'pb', type: 'sysml.ConstraintParameter', label: 'b', props: { valueType: 'Real' } },
          ],
          props: { constraint: 'a = b' },
        },
        { id: 'pA', type: 'sysml.Block', label: 'PartA', members: [{ id: 'portA', type: 'sysml.Port', label: 'p', props: { kind: 'proxy', valueType: 'Bus' } }] },
        { id: 'pB', type: 'sysml.Block', label: 'PartB', members: [{ id: 'portB', type: 'sysml.Port', label: 'p', props: { kind: 'proxy', valueType: '~Bus' } }] },
        {
          id: 'sys', type: 'sysml.Block', label: 'Sys',
          members: [
            { id: 'ptA', type: 'sysml.PartProperty', label: 'a', props: { valueType: 'PartA' } },
            { id: 'ptB', type: 'sysml.PartProperty', label: 'b', props: { valueType: 'PartB' } },
            { id: 'vp1', type: 'sysml.ValueProperty', label: 'v1', props: { valueType: 'Real' } },
            { id: 'cp1', type: 'sysml.ConstraintProperty', label: 'eq1', props: { valueType: 'Eq' } },
          ],
        },
      ],
      edges: [
        { id: 'c1', type: 'sysml.Connector', from: 'portA', to: 'portB', props: { ends: { from: { part: 'ptA' }, to: { part: 'ptB' } } } },
        { id: 'bn1', type: 'sysml.BindingConnector', from: 'vp1', to: 'pa', props: { ends: { from: {}, to: { part: 'cp1' } } } },
        { id: 'bn2', type: 'sysml.BindingConnector', from: 'vp1', to: 'pb', props: { ends: { from: {}, to: { part: 'cp1' } } } },
      ],
      views: [
        { id: 'vib', diagram: 'sysml.internal-block', subject: 'sys', nodeIds: ['sys'] },
        { id: 'vpar', diagram: 'sysml.parametric', subject: 'sys', nodeIds: ['sys'] },
      ],
    };
    const m1 = edit(m0, m => {
      // Remove ConstraintBlock parameter 'pb' + binding 'bn2'; change portB to unconjugated while leaving only 'inout' flow property
      m.nodes.find(n => n.id === 'ib').members = m.nodes.find(n => n.id === 'ib').members.filter(x => x.id !== 'f_in');
      m.nodes.find(n => n.id === 'pB').members[0].props.valueType = 'Bus';
      m.nodes.find(n => n.id === 'cb').members = m.nodes.find(n => n.id === 'cb').members.filter(x => x.id !== 'pb');
      m.edges = m.edges.filter(e => e.id !== 'bn2');
    });
    const d = all.diff(m0, m1).model;
    assert.deepEqual(all.validate(m1), []);
    assert.deepEqual(all.validate(d), []);

    // Also verify manually marked removed FlowProperty / InterfaceBlock is ignored by SYS_IB_PROBLEMS
    const dWithGoneFp = edit(d, m => {
      m.nodes.find(n => n.id === 'ib').members.push({ id: 'f_gone', type: 'sysml.FlowProperty', label: 'sigGone', change: 'removed', props: { direction: 'in', valueType: 'Real' } });
    });
    assert.deepEqual(all.validate(dWithGoneFp), []);

    // Negative check: restoring removed ConstraintParameter pb / FlowProperty triggers parameter-bound & port-compatible
    const bad = edit(dWithGoneFp, m => {
      delete m.nodes.find(n => n.id === 'ib').members.find(x => x.id === 'f_gone').change;
      delete m.nodes.find(n => n.id === 'cb').members.find(x => x.id === 'pb').change;
    });
    assert.deepEqual(all.validate(bad).map(p => p.rule).sort(), ['parameter-bound', 'port-compatible']);
  }
});
