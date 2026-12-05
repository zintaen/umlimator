// The package diagram, uml.package, and the boxes a class view draws (work package 2.2, notes/stage-2.md §4 to §7, §10):
// which shown package is a box and what it holds, qualified names, lines at a box, the package type's definition, its
// validators, describe(), its views laid out, and a 30-step session saved and reopened. tests/package.html draws it in a
// browser and edits it by pointer and keyboard. Imports src/ to reach the internals; lib/umlimator-all.js holds the same code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { diagramOf } from '../src/core/registry.js';
import { apply } from '../src/core/apply.js';
import { history } from '../src/core/history.js';
import '../src/map/typed.js';
import { layout, check } from '../src/map/api.js';
import { validate } from '../src/map/validate.js';
import { mapContext } from '../src/map/context.js';
import { tablesOf } from '../src/page/print.js';
import { describe } from '../src/map/insight.js';
import { SHAPE } from '../src/draw/shapes.js';
import { svgOf } from '../src/draw/svg.js';
import { ownerProblems, ownersOn, readingOrder, ownerChoices, placeTabs } from '../src/uml/owners.js';
import '../src/uml/package.js';

const read = p => JSON.parse(readFileSync(new URL(p, import.meta.url)));
const EX = read('../examples/bookshop-packages.json');
// the example as stage 2 made it, without the profile and its application 6.7 added for the Bookshop atlas (the last
// test draws those)
const PKG = { ...EX, nodes: EX.nodes.filter(n => n.id !== 'conventions'), edges: EX.edges.filter(e => e.id !== 'sales-applies-conventions'),
  views: [{ ...EX.views[0], nodeIds: EX.views[0].nodeIds.filter(id => id !== 'conventions'), edges: EX.views[0].edges.filter(id => id !== 'sales-applies-conventions') }] };
// the example lists its view's lines (so in the Bookshop atlas the class file's Order → Money «use» stays out of it); these
// tests add lines to the model and draw them by the package diagram's line types: the view with no edges list
const unlisted = () => { const m = structuredClone(PKG); delete m.views[0].edges; return m; };
const T = diagramOf({ diagram: 'uml.package' });
const N = (id, type, label, parent, more = {}) => ({ id, type: 'uml.' + type, label, ...(parent ? { parent } : {}), ...more });
const meets = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inside = (o, f) => o.x > f.x && o.y > f.y && o.x + o.w < f.x + f.w && o.y + o.h < f.y + f.h;

test('the definition: uml.package is registered with its palette, its four lines, its properties and its hooks', () => {
  assert.equal(T.name, 'uml.package');
  assert.deepEqual(T.elements.map(e => e.type), ['uml.Package', 'uml.Class', 'uml.Interface', 'uml.Enumeration', 'uml.DataType', 'uml.PrimitiveType', 'uml.Comment']);
  assert.deepEqual(T.lines.map(e => [e.type, e.label]), [['uml.PackageImport', 'Import'], ['uml.PackageMerge', 'Merge'], ['uml.Dependency', 'Dependency'], ['uml.CommentLink', 'Comment link']]);
  assert.deepEqual(T.props['uml.PackageImport'], [{ key: 'visibility', label: 'Visibility', kind: 'enum', options: ['public', 'private'] }]);
  for (const t of [...T.elements, ...T.lines]) assert.ok(Array.isArray(T.props[t.type]) || t.type === 'uml.Comment', t.type);
  for (const k of ['layout', 'validate', 'describe', 'rankFlip', 'boxes', 'owners']) assert.equal(typeof T[k], 'function', k);
  assert.equal(T.validate.length, 2, 'its rules run per view (line-inside, own-boxes)');
  assert.deepEqual(['uml.Class', 'uml.Package'].map(t => T.member.holds({ type: t })), [false, false], 'a classifier is drawn by its name; its members are edited in a class view');
  assert.deepEqual(Object.keys(T.rules).filter(r => ['import-ends', 'package-names', 'owner-kinds', 'line-inside', 'own-boxes', 'classifier-names'].includes(r)).length, 6);
  const C = diagramOf({ diagram: 'uml.class' });
  for (const k of ['boxes', 'owners']) assert.equal(typeof C[k], 'function', `uml.class gives ${k} too`);
});

// ---- §4.1: which shown package is a box, and what it holds
const OWN = { schemaVersion: 2,
  nodes: [N('a', 'Package', 'a'), N('b', 'Package', 'b', 'a'), N('x', 'Class', 'X', 'b'), N('y', 'Class', 'Y', 'a'), N('empty', 'Package', 'empty'),
    N('hid', 'Package', 'hid'), N('h1', 'Class', 'H1', 'hid'), N('some', 'Package', 'some'), N('s1', 'Class', 'S1', 'some'), N('s2', 'Class', 'S2', 'some'),
    N('pay', 'Package', 'payments'), N('card', 'Package', 'card', 'pay'), N('cp', 'Class', 'CardPayment', 'card'), N('top', 'Class', 'Top'),
    N('outer', 'Class', 'Outer', 'a'), N('inner', 'Class', 'Inner', 'outer')],
  edges: [], views: [{ id: 'v', diagram: 'uml.package', nodeIds: ['a', 'b', 'x', 'y', 'empty', 'hid', 'some', 's1', 'cp', 'top', 'inner'] }] };
test('§4.1: a shown package owning something shown is a box holding exactly that; an empty one, or one whose contents are hidden, is closed', () => {
  const pic = ownersOn(OWN, OWN.views[0]);
  assert.deepEqual(pic.boxes.map(b => [b.id, b.parent ?? null, b.nodeIds]), [['a', null, ['y', 'inner']], ['b', 'a', ['x']], ['some', null, ['s1']]]);
  assert.deepEqual([...pic.open], ['a', 'b', 'some']);
  assert.deepEqual(['x', 'y', 'b', 'empty', 'hid', 'cp', 'top', 'inner'].map(pic.owner), ['b', 'a', 'a', null, null, null, null, 'a'], 'a class owner is skipped (owner-kinds warns of it)');
  assert.deepEqual(pic.boxes.map(b => b.aria), ['Package a, holding 3 elements', 'Package b, holding 1 element', 'Package some, holding 1 element']);
  assert.deepEqual(readingOrder(pic), ['a', 'b', 'x', 'y', 'inner', 'empty', 'hid', 'some', 's1', 'cp', 'top'], 'each box, then what it holds, depth first');
  const g = layout(OWN, 'v');
  assert.deepEqual(g.nodes.map(n => [n.id, n.shape]).filter(([, s]) => s === 'package'), [['empty', 'package'], ['hid', 'package']], 'closed packages are folders');
  assert.deepEqual(g.families.map(f => f.id), ['a', 'b', 'some']);
  const F = Object.fromEntries(g.families.map(f => [f.id, f]));
  g.nodes.forEach(n => ['a', 'b', 'some'].forEach(b => assert.equal(inside(n, F[b]), [...pic.boxes.find(x => x.id === b).nodeIds, ...(b === 'a' ? ['x'] : [])].includes(n.id), `${b} and ${n.id}`)));
  assert.deepEqual(check(OWN, 'v'), []);
});

// ---- §6: qualified names
test('§6: names are qualified from the nearest shown owner, else the subject, else the top; only the drawn name changes', () => {
  const pic = ownersOn(OWN, OWN.views[0]);
  assert.deepEqual(['x', 'cp', 'top', 'inner', 's1', 'b'].map(pic.name), ['X', 'payments::card::CardPayment', 'Top', 'Outer::Inner', 'S1', 'b']);
  const sub = { ...OWN.views[0], subject: 'pay' }, inCard = { ...OWN.views[0], nodeIds: [...OWN.views[0].nodeIds, 'pay'] };
  assert.equal(ownersOn(OWN, sub).name('cp'), 'card::CardPayment', 'from the subject');
  assert.equal(ownersOn(OWN, inCard).name('cp'), 'card::CardPayment', 'inside payments, with card between hidden');
  const g = layout(OWN, 'v'), cp = g.nodes.find(n => n.id === 'cp');
  assert.equal(cp.label, 'payments::card::CardPayment'); assert.equal(cp.aria, 'Class payments::card::CardPayment');
  assert.equal(OWN.nodes.find(n => n.id === 'cp').label, 'CardPayment', 'the model keeps its label');
  // two classes named Order in two packages read apart; a long name widens the class to 320 px, then is cut
  const g2 = layout(PKG, 'packages'), orders = g2.nodes.filter(n => /Order$/.test(n.label));
  assert.deepEqual(layout({ ...PKG, views: [{ id: 'v', diagram: 'uml.class', nodeIds: ['order', 'wholesale-order'] }] }, 'v').nodes.map(n => n.label), ['sales::Order', 'wholesale::Order']);
  assert.ok(orders.length === 2);
  const long = { schemaVersion: 2, nodes: [N('p', 'Package', 'a'.repeat(60)), N('c', 'Class', 'C', 'p')], views: [{ id: 'v', diagram: 'uml.class', nodeIds: ['c'] }] };
  assert.equal(layout(long, 'v').nodes[0].w, 320);
});

// ---- the example, laid out
test('03-package.json draws: open packages as boxes holding their classes, imports, an access and a merge, laid out clean right and down', () => {
  assert.deepEqual(validate(PKG), []);
  for (const direction of ['down', 'right']) {
    const m = structuredClone(PKG); if (direction === 'right') delete m.views[0].direction;
    const g = layout(m, 'packages'), F = Object.fromEntries(g.families.map(f => [f.id, f]));
    assert.deepEqual(check(m, 'packages'), [], direction);
    for (const a of g.nodes) for (const b of g.nodes) assert.ok(a === b || !meets(a, b), `${direction}: ${a.id} and ${b.id} overlap`);
    assert.deepEqual(g.families.map(f => [f.id, f.parent ?? null, f.nodeIds, f.title]), [['shared', null, ['money'], 'shared'], ['catalog', null, ['book'], 'catalog'],
      ['sales', null, ['customer', 'order', 'line', 'status'], 'sales'], ['payments-package', null, ['payable', 'payment'], 'payments'], ['card', 'payments-package', ['card-payment'], 'card'], ['wholesale', null, ['wholesale-order'], 'wholesale']]);
    assert.ok(inside(F.card, F['payments-package']));
    assert.ok(g.nodes.every(n => n.shape === 'classifier' && !n.compartments.length), 'classifiers by their names only');
    const e = Object.fromEntries(g.edges.map(x => [x.id, x]));
    assert.deepEqual(['catalog-imports-shared', 'payments-accesses-shared', 'wholesale-merges-sales', 'sales-needs-payments'].map(k => [e[k].label, e[k].end]),
      [['«import»', { from: 'none', to: 'open', dashed: true }], ['«access»', { from: 'none', to: 'open', dashed: true }], ['«merge»', { from: 'none', to: 'open', dashed: true }], [undefined, { from: 'none', to: 'open', dashed: true }]]);
    assert.ok(g.edges.filter(x => x.label).every(x => x.lbl), `${direction}: every keyword is drawn`);
    // a line to an open package ends on its border
    g.edges.forEach(x => { const t = F[x.to], p = x.pts.at(-1); assert.ok([t.x, t.x + t.w].includes(p[0]) || [t.y, t.y + t.h].includes(p[1]), `${direction}: ${x.id} ends on ${x.to}'s border at ${p}`); });
    assert.equal(e['payments-accesses-shared'].aria, 'Package import from payments to shared: «access»');
    assert.deepEqual(g.legend.map(l => /<b>([^<]+)<\/b>/.exec(l)[1]), ['Dependency', 'Package import', 'Package merge']);
  }
});

test('describe(): the package view in words, each box then what it holds, with its imports, access, merge and dependency', () => {
  assert.deepEqual(describe(PKG, 'packages').split('\n'), ['Bookshop packages: a package diagram of 16 elements and 5 lines.',
    'Package shared, holding 1 element.', 'Data type Money.', 'Package catalog, holding 1 element; imports shared.', 'Class Book.',
    'Package sales, holding 4 elements; imports catalog; depends on payments.', 'Class Customer.', 'Class Order (entity).', 'Class OrderLine.', 'Enumeration OrderStatus.',
    'Package payments, holding 3 elements; accesses shared.', 'Interface Payable.', 'Class Payment.', 'Package card, holding 1 element.', 'Class CardPayment.',
    'Package wholesale, holding 1 element; merges sales.', 'Class Order.']);
  const closed = { ...PKG, views: [{ id: 'v', diagram: 'uml.package', title: 'Two', nodeIds: ['sales', 'payments-package', 'card-payment'] }] };
  assert.deepEqual(describe(closed, 'v').split('\n'), ['Two: a package diagram of 3 elements and 1 line.', 'Package sales (closed); depends on payments.',
    'Package payments, holding 1 element.', 'Class card::CardPayment.']);
});

test('a view with no edges list draws the package diagram\'s line types only; a line it lists of another type is drawn', () => {
  const m = unlisted(); m.edges.push({ id: 'gen', type: 'uml.Generalization', from: 'card-payment', to: 'payment' });
  assert.ok(!layout(m, 'packages').edges.some(e => e.id === 'gen'));
  m.views[0].edges = ['gen', 'sales-needs-payments'];
  assert.deepEqual(layout(m, 'packages').edges.map(e => [e.id, e.end.to]), [['gen', 'triangle'], ['sales-needs-payments', 'open']]);
});

// ---- §7: lines at a box
test('§7: a line between a package and something it holds is not drawn, and warned of; a line from depth 3 to depth 0 crosses each border', () => {
  const m = { schemaVersion: 2, nodes: [N('p', 'Package', 'p'), N('q', 'Package', 'q', 'p'), N('r', 'Package', 'r', 'q'), N('deep', 'Class', 'Deep', 'r'), N('top', 'Class', 'Top')],
    edges: [{ id: 'far', type: 'uml.Dependency', from: 'deep', to: 'top' }, { id: 'own', type: 'uml.Dependency', from: 'p', to: 'deep' }],
    views: [{ id: 'v', diagram: 'uml.package', nodeIds: ['p', 'q', 'r', 'deep', 'top'] }] };
  for (const direction of ['right', 'down']) {
    m.views[0].direction = direction;
    const g = layout(m, 'v'), F = Object.fromEntries(g.families.map(f => [f.id, f]));
    assert.deepEqual(g.edges.map(e => e.id), ['far'], direction);
    assert.deepEqual(check(m, 'v'), [], direction);
    assert.ok(inside(F.r, F.q) && inside(F.q, F.p) && inside(g.byId.deep, F.r) && !inside(g.byId.top, F.p), direction);
  }
  const w = validate(m).filter(p => p.rule === 'line-inside');
  assert.deepEqual(w.map(p => [p.level, p.path, p.ids]), [['warning', 'views[0]', ['own', 'p', 'deep']]]);
  assert.equal(describe(m, 'v').split('\n')[0], 'v: a package diagram of 5 elements and 1 line.');
});

test('§7: a line from an open package to itself is not drawn, and warned of, and describe() leaves it out; on a closed one it is a loop', () => {
  const m = unlisted(); m.edges.push({ id: 'self', type: 'uml.Dependency', from: 'sales', to: 'sales' });
  assert.ok(!layout(m, 'packages').edges.some(e => e.id === 'self'));
  assert.deepEqual(validate(m).filter(p => p.rule === 'line-inside').map(p => [p.ids, p.message]), [[['self', 'sales'], 'line-inside: self, from "sales" to itself, a box, is not drawn in view "packages"']]);
  const d = describe(m, 'packages');
  assert.equal(d.split('\n')[0], 'Bookshop packages: a package diagram of 16 elements and 5 lines.');
  assert.ok(!/depends on sales\b/.test(d), d);
  m.views[0].nodeIds = ['sales', 'catalog'];
  assert.equal(layout(m, 'packages').edges.find(e => e.id === 'self').pts.length, 5, 'closed: a loop');
  assert.deepEqual(validate(m).filter(p => p.rule === 'line-inside'), []);
});

test('an ownership cycle is broken on the picture: an element on it has no owner, one under it is held by the first element of it it meets', () => {
  const m = { schemaVersion: 2, nodes: [N('a', 'Package', 'a', 'b'), N('b', 'Package', 'b', 'a'), N('x', 'Class', 'X', 'a'), N('y', 'Class', 'Y'), N('s', 'Package', 's', 's')],
    edges: [], views: [{ id: 'v', diagram: 'uml.package', nodeIds: ['a', 'b', 'x', 'y', 's'] }] };
  const pic = ownersOn(m, m.views[0]);
  assert.deepEqual(['a', 'b', 'x', 'y', 's'].map(pic.owner), [null, null, 'a', null, null]);
  assert.deepEqual(['a', 'x', 's'].map(pic.full), ['a', 'a::X', 's']);
  assert.deepEqual(check(m, 'v'), []);
  assert.deepEqual(describe(m, 'v').split('\n'), ['v: a package diagram of 5 elements and 0 lines.', 'Package a, holding 1 element.', 'Class X.', 'Package b (closed).', 'Class Y.', 'Package s (closed).']);
});

test('a closed package\'s tab moves off the line ends on its top, and a line ending under it ends on the tab\'s top', () => {
  const m = { schemaVersion: 2, nodes: ['alpha', 'beta', 'gamma', 'library', 'box'].map(id => N(id, 'Package', id)).concat(N('c', 'Class', 'C', 'box')),
    edges: ['alpha', 'beta', 'gamma', 'c'].map((f, i) => ({ id: 'e' + i, type: i < 3 ? 'uml.PackageImport' : 'uml.Dependency', from: f, to: 'library' })),
    views: [{ id: 'v', diagram: 'uml.package', direction: 'down', nodeIds: ['alpha', 'beta', 'gamma', 'library', 'box', 'c'] }] };
  const g = layout(m, 'v'), L = g.byId.library, tx = L.tabX ?? L.x, tw = Math.min(48, Math.round(L.w * .4));
  const ends = g.edges.map(e => e.pts[e.pts.length - 1]);
  assert.ok(ends.every(([x, y]) => (x >= tx && x <= tx + tw) ? y === L.y - 8 : y === L.y && (x <= tx - 6 || x >= tx + tw + 6)), JSON.stringify([tx, ends]));
  assert.ok(ends.some(([, y]) => y === L.y - 8), 'some line ends on the tab');
  assert.match(svgOf(g), new RegExp(`data-id="library"[^]*?<path d="M${tx} ${L.y}V${L.y - 8}H${tx + tw}V${L.y}"`));
  assert.deepEqual(check(m, 'v'), []);
  const once = JSON.stringify(g.edges.map(e => e.pts)), memo = {}, T2 = diagramOf({ diagram: 'uml.package' });
  const run = () => JSON.stringify(T2.layout({ model: m, view: m.views[0], pos: Object.fromEntries(g.nodes.map(n => [n.id, [n.col, n.row]])), memo }).edges.map(e => e.pts));
  assert.equal(run(), run(), 'a memo\'s geometry is moved once');
  assert.ok(once.length > 0);
});

test('a line\'s accessible name qualifies a member\'s owner as it is drawn', () => {
  const m = { schemaVersion: 2, nodes: [N('s', 'Package', 'sales'), N('w', 'Package', 'wholesale'), N('o1', 'Class', 'Order', 's', { members: [{ id: 't1', type: 'uml.Property', label: 'total' }] }),
    N('o2', 'Class', 'Order', 'w', { members: [{ id: 't2', type: 'uml.Property', label: 'total' }] }), N('r', 'Class', 'Report')],
    edges: [{ id: 'd1', type: 'uml.Dependency', from: 'r', to: 't1' }, { id: 'd2', type: 'uml.Dependency', from: 'r', to: 't2' }, { id: 'd3', type: 'uml.Dependency', from: 'r', to: 'o2' }],
    views: [{ id: 'v', diagram: 'uml.class', nodeIds: ['o1', 'o2', 'r'] }] };
  assert.deepEqual(layout(m, 'v').edges.map(e => e.aria), ['Dependency from Report to sales::Order.total', 'Dependency from Report to wholesale::Order.total', 'Dependency from Report to wholesale::Order']);
});

test('ownersOn groups a view by owner once: a view of 8,800 elements reads its boxes and order in linear time (timed)', () => {
  const big = P => { const nodes = []; for (let i = 0; i < P; i++) { nodes.push(N('p' + i, 'Package', 'p' + i)); for (let j = 0; j < 10; j++) nodes.push(N(`c${i}_${j}`, 'Class', 'C' + j, 'p' + i)); }
    return { schemaVersion: 2, nodes, edges: [], views: [{ id: 'v', diagram: 'uml.package', nodeIds: nodes.map(n => n.id) }] }; };
  const time = m => { const t = performance.now(); const pic = ownersOn(m, m.views[0]); assert.equal(readingOrder(pic).length, m.nodes.length); return performance.now() - t; };
  // the best of five runs of each, after a warm-up, so a busy CI runner's pause does not read as quadratic time
  const [small, large] = [big(200), big(800)], best = m => Math.min(...Array.from({ length: 5 }, () => time(m))); time(small); time(large);
  assert.ok(best(large) < 10 * Math.max(2, best(small)), 'about 4x the time for 4x the elements, not 16x or more');
});

// ---- validators: each with a passing and a failing case
const BREAKS = {
  'import-ends': m => { m.edges.push({ id: 'bad', type: 'uml.PackageImport', from: 'sales', to: 'book' }); return ['bad', 'sales', 'book']; },
  'package-names': m => { m.nodes.push(N('sales2', 'Package', 'sales')); return ['sales', 'sales2']; },
  'owner-kinds': m => { m.nodes.find(n => n.id === 'line').parent = 'order'; return ['line', 'order']; },
  'line-inside': m => { m.edges.push({ id: 'in', type: 'uml.Dependency', from: 'payments-package', to: 'card-payment' }); return ['in', 'payments-package', 'card-payment']; },
  'own-boxes': m => { m.views[0].containers = [{ id: 'k', label: 'K', nodeIds: ['money'] }]; return ['packages']; },
};
test('validators: 03-package.json breaks no rule; each rule fails on a model that breaks it, naming its rule and its elements, at its level', () => {
  assert.deepEqual(T.validate(PKG, PKG.views[0]), []);
  for (const [rule, broke] of Object.entries(BREAKS)) {
    const m = unlisted(), ids = broke(m), got = T.validate(m, m.views[0]);
    assert.deepEqual(got.map(p => p.rule), [rule], `${rule}: ${JSON.stringify(got)}`);
    const [p] = got;
    assert.match(p.message, new RegExp('^' + rule + ': '));
    assert.equal(p.level, ['import-ends', 'package-names'].includes(rule) ? 'error' : 'warning', rule);
    assert.deepEqual([...p.ids].sort(), [...ids].sort(), rule);
    assert.ok(validate(m).some(q => q.rule === rule && q.path === p.path), `${rule}: in validate()`);
  }
  // an import to itself (on a box, not drawn either); a merge from a class; a package and a class may share a name in one owner
  for (const [e, rules] of [[{ id: 'self', type: 'uml.PackageImport', from: 'sales', to: 'sales' }, ['import-ends', 'line-inside']], [{ id: 'cm', type: 'uml.PackageMerge', from: 'book', to: 'sales' }, ['import-ends']]]) {
    const m = unlisted(); m.edges.push(e); assert.deepEqual(T.validate(m, m.views[0]).map(p => p.rule), rules, e.id); }
  const pf = unlisted(); pf.nodes.push(N('sales-profile', 'Profile', 'sales')); // audit 5: a profile is a package
  assert.deepEqual(T.validate(pf, pf.views[0]).map(p => [p.rule, p.ids]), [['package-names', ['sales', 'sales-profile']]]);
  const m = structuredClone(PKG); m.nodes.push(N('c2', 'Class', 'sales')); assert.deepEqual(T.validate(m, m.views[0]), []);
  // the class type warns of owners and boxes too; the classifier rules run on a model with only a package view
  const c = structuredClone(PKG); BREAKS['owner-kinds'](c); BREAKS['own-boxes'](c); c.views[0].diagram = 'uml.class';
  assert.deepEqual(validate(c).filter(p => p.rule).map(p => p.rule).sort(), ['own-boxes', 'owner-kinds']);
  const d = structuredClone(PKG); d.nodes.push(N('o2', 'Class', 'Order', 'sales'));
  assert.deepEqual(validate(d).filter(p => p.rule).map(p => p.rule), ['classifier-names']);
});

// ---- the Owner field and the frame
test('the Owner field lists every package by its name from the top, for an element a package may own; a line or member has none', () => {
  assert.deepEqual(ownerChoices(PKG, PKG.nodes.find(n => n.id === 'book')).map(o => `${o.id}=${o.label}`), ['shared=shared', 'catalog=catalog', 'sales=sales', 'payments-package=payments', 'card=payments::card', 'wholesale=wholesale']);
  assert.equal(ownerChoices(PKG, PKG.edges[0]), null);
  assert.equal(ownerChoices(PKG, { id: 'm', type: 'uml.Property' }), null);
  assert.equal(T.owners, diagramOf({ diagram: 'uml.class' }).owners);
});

test('SHAPE.package: an open package\'s frame draws its border with class family-box and its title as family-title; a closed one is a folder, named', () => {
  const g = layout(PKG, 'packages'), s = svgOf(g);
  assert.match(s, /<g class="family" data-family="card" data-parent="payments-package" role="img" aria-label="Package card, holding 1 element"><rect class="family-box" [^>]*stroke="var\(--um-muted\)"\/><path [^>]*class="pk-tab"[^>]*\/><text class="family-title" [^>]*data-t="ft" data-o="card">card<\/text><\/g>/);
  assert.equal((s.match(/class="family-box"/g) || []).length, 6);
  const f = { id: 'p', x: 0, y: 0, w: 60, h: 80, title: '«subsystem» a very long name indeed' };
  assert.match(SHAPE.package.frame(f), /data-o="p">«subs…<\/text>$/, 'cut to the box');
  const closed = layout({ ...PKG, views: [{ id: 'v', diagram: 'uml.class', nodeIds: ['sales', 'shared'] }] }, 'v'), sv = svgOf(closed);
  assert.deepEqual(closed.nodes.map(n => [n.id, n.shape, n.aria]), [['sales', 'package', 'Package sales (closed)'], ['shared', 'package', 'Package shared (closed)']]);
  assert.match(sv, /<g class="node package" data-id="sales" data-shape="package" tabindex="-1" role="img" aria-label="Package sales \(closed\)">/);
  const st = { schemaVersion: 2, nodes: [N('p', 'Package', 'p', null, { props: { stereotypes: ['subsystem'] } })], views: [{ id: 'v', diagram: 'uml.package', nodeIds: ['p'] }] };
  const n = layout(st, 'v').nodes[0]; assert.equal(n.aria, 'Package p (subsystem, closed)'); assert.ok(n.h > SHAPE.package.size({ label: 'p' }).h, 'a stereotype takes a row');
});

test('a pinned class in a box stays in it (a pin far outside its box is §4.3\'s known limit, which the check reports); renaming an open package lays the view out again, a closed one\'s rename is a node\'s', () => {
  const m = structuredClone(PKG); m.views[0].layout = { payment: [2, 4] }; // past CardPayment's box, in its own column
  const g = layout(m, 'packages'), F = Object.fromEntries(g.families.map(f => [f.id, f]));
  assert.ok(inside(g.byId.payment, F['payments-package']) && !inside(g.byId.payment, F.card)); assert.deepEqual(check(m, 'packages'), []);
  // in shared's column: payable, with no pin, goes by its pinned card, so payments keeps off shared (audit 41: it took its own
  // auto-layout place and payments grew over shared)
  m.views[0].layout = { payment: [3, 3] };
  assert.deepEqual(check(m, 'packages'), []); { const G = layout(m, 'packages'), f = id => G.families.find(x => x.id === id); assert.ok(!meets(f('payments-package'), f('shared'))); }
  // both pinned there: Money, with no pin and the first card of shared placed, goes clear of payments (audit 42: it kept its
  // auto-layout place inside payments' cells, and payments grew over shared)
  m.views[0].layout = { payment: [3, 3], payable: [1, 1] }; assert.deepEqual(check(m, 'packages'), []);
  // Money pinned there too, in payments' cells: it goes to the nearest clean slot, so payments no longer grows over shared and
  // its card (audit 58; up to then the check reported both)
  m.views[0].layout = { payment: [3, 3], payable: [1, 1], money: [3, 1.5] };
  assert.deepEqual(check(m, 'packages').map(p => p.message).filter(s => /overlap|lies over/.test(s)), []);
  const memos = {}, run = x => mapContext(x, { memos }).buildGeo('packages');
  run(PKG); run(apply(PKG, [{ op: 'set', id: 'catalog-imports-shared', path: 'props.visibility', value: 'public' }])); // a prop that draws nothing new
  assert.equal(memos.packages.runs, 1);
  const r = run(apply(PKG, [{ op: 'set', id: 'sales', path: 'label', value: 'sales and orders, the whole of them' }]));
  assert.equal(memos.packages.runs, 2, 'the box\'s title is its geometry');
  assert.deepEqual(['title', 'label'].map(k => r.families.find(f => f.id === 'sales')[k]), ['sales and orders, the whole of them', 'sales and orders, the whole of them']);
  const cl = { ...PKG, views: [{ id: 'packages', diagram: 'uml.package', nodeIds: ['sales', 'shared'] }] }, ms = {};
  mapContext(cl, { memos: ms }).buildGeo('packages'); mapContext(apply(cl, [{ op: 'set', id: 'sales', path: 'label', value: 'sales, every order and its lines' }]), { memos: ms }).buildGeo('packages');
  assert.equal(ms.packages.runs, 2, 'a closed package\'s name sizes it, as a class\'s does');
});

// ---- DoD 6: save and reopen
test('save and reopen (DoD 6): a 30-step session on 03-package.json undoes and redoes to byte-identical models, and reopening its saved JSON midway ends where the session does', () => {
  const steps = [];
  for (let i = 0; i < 5; i++) steps.push(
    [{ op: 'add', element: N(`p${i}`, 'Package', `pack${i}`, i % 2 ? 'payments-package' : null), view: 'packages' }],
    [{ op: 'add', element: N(`c${i}`, 'Class', `Thing${i}`, `p${i}`), view: 'packages' }],
    [{ op: 'add', element: { id: `i${i}`, type: 'uml.PackageImport', from: `p${i}`, to: 'shared' }, view: 'packages' }],
    [{ op: 'set', id: `i${i}`, path: ['props', 'visibility'], value: i % 2 ? 'private' : 'public' }],
    [[{ op: 'reparent', id: `c${i}`, parent: 'sales' }], [{ op: 'set', id: `p${i}`, path: 'props.stereotypes', value: ['layer'] }], [{ op: 'add', element: { id: `m${i}`, type: 'uml.PackageMerge', from: `p${i}`, to: 'catalog' }, view: 'packages' }]][i % 3],
    [[{ op: 'hide', id: `c${i}`, view: 'packages' }], [{ op: 'delete', id: `i${i}` }], [{ op: 'reparent', id: 'book', parent: i % 2 ? `p${i}` : 'catalog' }]][i % 3]);
  assert.equal(steps.length, 30);
  const h = history(PKG), seen = [JSON.stringify(h.model)];
  for (const s of steps) { h.push(apply(h.model, s)); seen.push(JSON.stringify(h.model)); assert.deepEqual(validate(h.model).filter(p => p.level === 'error'), [], `step ${seen.length - 1}`); }
  for (let i = 29; i >= 0; i--) assert.equal(JSON.stringify(h.undo()), seen[i], `undo to ${i}`);
  for (let i = 1; i <= 30; i++) assert.equal(JSON.stringify(h.redo()), seen[i], `redo to ${i}`);
  const reopened = steps.slice(15).reduce((m, s) => apply(m, s), JSON.parse(seen[15]));
  assert.equal(JSON.stringify(reopened), seen[30]);
  const flat = g => JSON.stringify(g, (k, v) => (k === 'ms' ? undefined : v));
  assert.equal(flat(layout(reopened, 'packages')), flat(layout(JSON.parse(seen[30]), 'packages')));
  assert.equal(describe(reopened, 'packages'), describe(JSON.parse(seen[30]), 'packages'));
  assert.deepEqual(check(reopened, 'packages'), []);
});

test('the example as 6.7 made it (the Bookshop atlas, decision 18): sales applies the profile BookshopConventions, a closed «profile» folder, by an «apply» line; clean right and down, every keyword drawn', () => {
  assert.deepEqual(validate(EX), []);
  for (const direction of ['down', 'right']) {
    const m = structuredClone(EX); if (direction === 'right') delete m.views[0].direction;
    const g = layout(m, 'packages'), p = g.nodes.find(n => n.id === 'conventions'), e = g.edges.find(x => x.id === 'sales-applies-conventions');
    assert.deepEqual(check(m, 'packages'), [], direction);
    // the view lists the «apply» line third: listed last, catalog's «import» went undrawn (down), and check() said nothing
    assert.ok(g.edges.filter(x => x.label).every(x => x.lbl), `${direction}: every keyword is drawn`);
    assert.deepEqual([p.shape, p.stereotypes, p.aria], ['package', ['profile'], 'Profile BookshopConventions (closed)']);
    assert.deepEqual([e.label, e.end, e.aria, !!e.lbl], ['«apply»', { from: 'none', to: 'open', dashed: true }, 'Profile application from sales to BookshopConventions: «apply»', true]);
    assert.deepEqual(g.legend.map(l => /<b>([^<]+)<\/b>/.exec(l)[1]), ['Dependency', 'Package import', 'Package merge', 'Profile application']);
  }
  const d = describe(EX, 'packages').split('\n');
  assert.deepEqual([d[0], d[5], d.at(-1)], ['Bookshop packages: a package diagram of 17 elements and 6 lines.',
    'Package sales, holding 4 elements; imports catalog; applies BookshopConventions; depends on payments.', 'Profile BookshopConventions (closed).']);
});

test('import-ends: a package may import or merge a profile, a profile being a package (audit 4)', () => {
  const m = { schemaVersion: 2, nodes: [N('sales', 'Package', 'sales'), N('conv', 'Profile', 'Conventions'), N('c', 'Class', 'C')],
    edges: [{ id: 'imp', type: 'uml.PackageImport', from: 'sales', to: 'conv' }, { id: 'bad', type: 'uml.PackageImport', from: 'sales', to: 'c' }], views: [] };
  assert.deepEqual(T.validate(m, { id: 'v', nodeIds: [] }).filter(p => p.rule === 'import-ends').map(p => p.ids[0]), ['bad']);
});

test("the PDF's Elements table lists no members for a classifier drawn by its name (audit 4)", () => {
  const m = { schemaVersion: 2, nodes: [N('o', 'Class', 'Order', null, { members: [{ id: 'o.id', type: 'uml.Property', label: 'id' }] })], edges: [], views: [{ id: 'v', diagram: 'uml.package', nodeIds: ['o'] }] };
  const c = mapContext(m), [els] = tablesOf(c, c.V.v, c.buildGeo('v'));
  assert.ok(!els.rows[0].includes('<p>'), els.rows[0]);
});

test('audit 24: a box whose name the author broke into lines is as wide as its widest line, not as the lines joined (package, component, deployment)', async () => {
  await import('../src/uml/component.js'); await import('../src/uml/deployment.js');
  const lines = ['Fulfilment and returns', 'Warehouse operations', 'Customer care desk', 'Billing and invoices'];
  for (const [d, t, kid] of [['uml.package', 'uml.Package', 'uml.Class'], ['uml.component', 'uml.Component', 'uml.Component'], ['uml.deployment', 'uml.Node', 'uml.Artifact']]) {
    const w = label => layout({ schemaVersion: 2, nodes: [{ id: 'P', type: t, label }, { id: 'A', type: kid, label: 'A', parent: 'P' }], views: [{ id: 'v', diagram: d, nodeIds: ['P', 'A'] }] }, 'v').families[0].w;
    assert.equal(w(lines.join('\n')), w(lines[0]), `${d}: the broken name's box is sized by its widest line`);
  }
});

// audit 27: a dependency out of an open package turned back into the box, ran down inside it and crossed its border again,
// and check() said nothing; the same in the class view and a deployment view's node
test('audit 27: a line out of a box to something outside it keeps out of that box, and check() says when one runs back inside', async () => {
  await import('../src/uml/class.js'); await import('../src/uml/deployment.js');
  const { throughIssues } = await import('../src/layout/audit.js');
  const N = (id, type, label, parent) => ({ id, type, label, ...(parent ? { parent } : {}) }), D = (id, from, to) => ({ id, type: 'uml.Dependency', from, to });
  const pk = d => ({ schemaVersion: 2, nodes: [N('pay', 'uml.Package', 'payments'), N('a1', 'uml.Class', 'Card', 'pay'), N('ord', 'uml.Package', 'orders'), N('l1', 'uml.Package', 'lines'), N('l2', 'uml.Package', 'stock')],
    edges: [D('p5', 'pay', 'ord'), D('p6', 'pay', 'l1'), D('p8', 'ord', 'l1'), D('p9', 'ord', 'l2'), D('p10', 'l1', 'l2')], views: [{ id: 'v', diagram: d, nodeIds: ['pay', 'a1', 'ord', 'l1', 'l2'] }] });
  const H = (id, label, type = 'uml.Node') => ({ id, type, label }), P = (id, from, to, label) => ({ id, type: 'uml.CommunicationPath', from, to, ...(label ? { label } : {}) });
  const dp = { schemaVersion: 2, nodes: [H('pay', 'Payment host'), { id: 'a1', type: 'uml.Artifact', label: 'app.war', parent: 'pay' }, H('ord', 'Order host', 'uml.Device'), H('l1', 'Line host'), H('l2', 'Stock host')],
    edges: [P('p5', 'pay', 'ord'), P('p6', 'pay', 'l1', 'calls api'), P('p7', 'pay', 'l2'), P('p8', 'ord', 'l1', 'calls api'), P('p9', 'ord', 'l2', 'owns'), P('p10', 'l1', 'l2')],
    views: [{ id: 'v', diagram: 'uml.deployment', nodeIds: ['pay', 'a1', 'ord', 'l1', 'l2'] }] };
  const inside = (p, f) => p[0] > f.x + 1 && p[0] < f.x + f.w - 1 && p[1] > f.y + 1 && p[1] < f.y + f.h - 1;
  for (const [tag, m] of [['package', pk('uml.package')], ['class', pk('uml.class')], ['deployment', dp]]) for (const direction of ['right', 'down']) {
    m.views[0].direction = direction;
    const g = layout(m, 'v'), f = g.families.find(x => x.id === 'pay');
    for (const e of g.edges.filter(x => x.from === 'pay' || x.to === 'pay')) {
      const mid = e.pts.slice(1, -1); assert.ok(!mid.some(p => inside(p, f)), `${tag} ${direction}: ${e.id} runs back inside payments: ${JSON.stringify(e.pts)}`);
      for (let k = 2; k < e.pts.length - 1; k++) { const a = e.pts[k - 1], b = e.pts[k];
        assert.ok(!(Math.max(a[0], b[0]) > f.x + 1 && Math.min(a[0], b[0]) < f.x + f.w - 1 && Math.max(a[1], b[1]) > f.y + 1 && Math.min(a[1], b[1]) < f.y + f.h - 1), `${tag} ${direction}: ${e.id} crosses payments' inside`); }
    }
    assert.ok(!check(m, 'v').some(p => /runs back inside/.test(p.message)), `${tag} ${direction}`);
  }
  // what the router cannot avoid, check() says: the old route of p6, turned back into the box (the real check on that geometry)
  const m = pk('uml.package'), g = layout(m, 'v'), e = g.edges.find(x => x.id === 'p6'), f = g.families.find(x => x.id === 'pay');
  const [x0, y0] = e.pts[0], [x9, y9] = e.pts.at(-1), back = [[x0, y0], [x0 + 18, y0], [x0 + 18, y0 + 6], [f.x + f.w - 35, y0 + 6], [f.x + f.w - 35, 51], [x9 - 48, 51], [x9 - 48, y9], [x9, y9]];
  assert.deepEqual(throughIssues({ ...g, edges: g.edges.map(x => x === e ? { ...e, pts: back } : x) }, 'view v'), ['view v: edge payments→lines runs back inside its own box "payments"']);
  assert.deepEqual(throughIssues(g, 'view v'), [], 'the route it draws now keeps out');
});

// audit 59: pins that ignore the packages (every class pinned where it was drawn, then classes moved to another package; classes
// pinned to scattered cells; several pinned to one cell) took seconds a layout to settle (settlePins found each box's cells
// again for every cell it tried, and tried as far as the count of cards) and still drew a card over a card, or a package over
// a card it does not hold, where no clean cell was near: the pin now goes in a fresh row under its box
test('pins that ignore the packages settle clean, in milliseconds (audit 59) (timed)', () => {
  const bad = (m, v) => check(m, v).map(p => p.message).filter(s => /lies over|overlap/.test(s));
  const classes = (N, P, view = 'uml.package', chain = false) => { const nodes = [...Array.from({ length: P }, (_, i) => ({ id: 'p' + i, type: 'uml.Package', label: 'package' + i })),
    ...Array.from({ length: N }, (_, i) => ({ id: 'c' + i, type: 'uml.Class', label: 'Class' + i, parent: 'p' + (i % P) }))];
    return { schemaVersion: 2, nodes, edges: chain ? Array.from({ length: N - 1 }, (_, i) => ({ id: 'e' + i, type: 'uml.Dependency', from: 'c' + i, to: 'c' + (i + 1) })) : [], views: [{ id: 'v', diagram: view, nodeIds: nodes.map(n => n.id) }] }; };
  const timed = (m, ms, what) => { const t = performance.now(); layout(m, 'v'); const dt = performance.now() - t; assert.ok(dt < ms, `${what}: ${Math.round(dt)} ms`); assert.deepEqual(bad(m, 'v'), [], what); };
  // 40 classes in 4 packages, each pinned where it was drawn, then 6 moved to another package (apply reparent, which keeps pins)
  let seed = 11; const R = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648, m = classes(40, 4);
  m.edges = Array.from({ length: 39 }, (_, i) => ({ id: 'e' + i, type: 'uml.Association', from: 'c' + i, to: 'c' + Math.floor(R() * 40) })).filter(e => e.from !== e.to);
  m.views[0].layout = Object.fromEntries(layout(m, 'v').nodes.filter(n => /^c/.test(n.id)).map(n => [n.id, [n.col, n.row]]));
  timed(apply(m, Array.from({ length: 6 }, () => ({ op: 'reparent', id: 'c' + Math.floor(R() * 40), parent: 'p' + Math.floor(R() * 4) }))), 250, 'six classes moved');
  // 60 classes in 4 packages, each pinned to a cell of an 8 by 8 grid at random (was 17 s, with 27 clashes left)
  seed = 5; const cells = []; for (let c = 0; c < 8; c++) for (let r = 0; r < 8; r++) cells.push([c, r]);
  for (let i = cells.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [cells[i], cells[j]] = [cells[j], cells[i]]; }
  const s = classes(60, 4); s.views[0].layout = Object.fromEntries(Array.from({ length: 60 }, (_, i) => ['c' + i, cells[i]])); timed(s, 250, 'scattered pins');
  // 80 classes in 10 packages joined in a chain, 5 pinned to one cell (was 5 to 9 s); 9 classes in 3 packages all on one cell
  const f = classes(80, 10, 'uml.class', true); f.views[0].layout = Object.fromEntries(Array.from({ length: 5 }, (_, i) => ['c' + i, [0, 0]])); timed(f, 1500, 'five on one cell');
  for (const view of ['uml.class', 'uml.package']) { const o = classes(9, 3, view, true); o.views[0].layout = Object.fromEntries(Array.from({ length: 9 }, (_, i) => ['c' + i, [0, 0]])); timed(o, 250, view + ': nine on one cell'); }
});

test('audit 77: a class or package is not moved into an owner that holds one of its name (Owner field, drop): refused in the rules\' words, and the Owner field leaves it out', () => {
  const C = diagramOf({ diagram: 'uml.class' }), m = { schemaVersion: 2, nodes: [N('p', 'Package', 'Shop'), N('q', 'Package', 'Stock'), N('a', 'Class', 'Order'), N('b', 'Class', 'Order', 'p'),
    N('c', 'Interface', 'Cart', 'q'), N('d', 'Class', 'Cart'), N('k', 'Package', 'Shop', 'q'), { id: 'u', label: 'Item', parent: 'q' }, N('e', 'Class', 'Item')],
  edges: [], views: [{ id: 'v', diagram: 'uml.package', nodeIds: ['p', 'q', 'a', 'b', 'c', 'd', 'k', 'u', 'e'] }] }, Vw = m.views[0];
  const errs = x => validate(x).filter(p => p.level === 'error').map(p => p.rule);
  for (const D of [T, C]) {
    assert.deepEqual(D.edits.owner(m, Vw, 'a', 'p'), { error: 'Shop has a classifier named Order already' });
    assert.deepEqual(D.edits.owner(m, Vw, 'b', null), { error: 'The model has a classifier named Order already' });
    assert.deepEqual(D.edits.owner(m, Vw, 'd', 'q'), { error: 'Stock has a classifier named Cart already' }, 'a class and an interface of one name');
    assert.deepEqual(D.edits.owner(m, Vw, 'k', null), { error: 'The model has a package named Shop already' });
    assert.deepEqual(D.edits.owner(m, Vw, 'e', 'q'), { error: 'Stock has a classifier named Item already' }, 'the view draws an element of no type as a class');
    assert.equal(D.edits.owner(m, Vw, 'a', 'q'), null, 'the default');
    assert.equal(D.edits.owner(m, Vw, 'k', 'p'), null, 'a package of a name its new owner has not');
    assert.deepEqual(D.owners(m, m.nodes.find(n => n.id === 'a'), Vw).map(o => o.id), ['q', 'k']);
    assert.deepEqual(D.owners(m, m.nodes.find(n => n.id === 'k'), Vw).map(o => o.id), ['p', 'q', 'k']); } // itself: the field leaves it out
  assert.ok(errs(apply(m, [{ op: 'reparent', id: 'a', parent: 'p' }])).includes('classifier-names'), 'what the hook keeps away');
  assert.ok(errs(apply(m, [{ op: 'reparent', id: 'k', parent: null }])).includes('package-names'));
  // the shipped example: order into wholesale, wholesale-order into sales, refused and not offered
  assert.deepEqual(T.edits.owner(EX, EX.views[0], 'order', 'wholesale'), { error: 'wholesale has a classifier named Order already' });
  assert.deepEqual(T.edits.owner(EX, EX.views[0], 'wholesale-order', 'sales'), { error: 'sales has a classifier named Order already' });
  assert.ok(!T.owners(EX, EX.nodes.find(n => n.id === 'order'), EX.views[0]).some(o => o.id === 'wholesale'));
  const base = new Set(validate(EX).filter(p => p.level === 'error').map(p => p.message));
  for (const v of EX.views) { const D = diagramOf(v); if (!D || !D.owners) continue;
    for (const x of EX.nodes.filter(n => (v.nodeIds || []).includes(n.id))) { const os = D.owners(EX, x, v); if (!Array.isArray(os)) continue;
      const under = id => { for (let p = id; p != null; p = (EX.nodes.find(n => n.id === p) || {}).parent) if (p === x.id) return true; return false; }; // the field leaves these out
      for (const o of [...os.filter(o => !under(o.id)), { id: null }]) { if ((x.parent ?? null) === o.id || D.edits.owner(EX, v, x.id, o.id)) continue;
        const fresh = validate(apply(EX, [{ op: 'reparent', id: x.id, parent: o.id }])).filter(p => p.level === 'error' && !base.has(p.message));
        assert.deepEqual(fresh, [], `${v.id}: ${x.id} -> ${o.id}`); } } }
});

test('package view rename, Name field and add refuse duplicate classifier or package sibling names, while keeping add_card with box working', async () => {
  const { execFileSync } = await import('node:child_process');
  const { resolve } = await import('node:path');
  const T = diagramOf({ diagram: 'uml.package' });
  const m = {
    schemaVersion: 2,
    nodes: [
      { id: 'p1', type: 'uml.Package', label: 'P1' },
      { id: 'p2', type: 'uml.Package', label: 'P2' },
      { id: 'prof', type: 'uml.Profile', label: 'Prof', parent: 'p1' },
      { id: 'sub', type: 'uml.Package', label: 'Sub', parent: 'p1' },
      { id: 'c1', type: 'uml.Class', label: 'C1', parent: 'p1' },
      { id: 'c2', type: 'uml.Class', label: 'C2', parent: 'p1' },
    ],
    edges: [{ id: 'imp', type: 'uml.PackageImport', from: 'p1', to: 'p2', label: 'uses' }],
    views: [{ id: 'vp', diagram: 'uml.package', nodeIds: ['p1', 'p2', 'prof', 'sub', 'c1', 'c2'] }],
  };
  const v = m.views[0];
  assert.deepEqual(T.edits.rename(m, v, 'p1', 'P2'), { error: 'The model has a package named P2 already' });
  assert.deepEqual(T.edits.field(m, v, 'p1', 'label', 'P2'), { error: 'The model has a package named P2 already' });
  assert.deepEqual(T.edits.rename(m, v, 'prof', 'Sub'), { error: 'P1 has a package named Sub already' });
  assert.deepEqual(T.edits.rename(m, v, 'c1', 'C2'), { error: 'P1 has a classifier named C2 already' });
  assert.deepEqual(T.edits.field(m, v, 'c1', ['label'], 'C2'), { error: 'P1 has a classifier named C2 already' });
  assert.deepEqual(T.edits.add(m, v, { type: 'uml.Package' }, 'P1', null), { error: 'The model has a package named P1 already' });
  assert.deepEqual(T.edits.add(m, v, { type: 'uml.Class' }, 'P1', null), null, 'a classifier may share a package name');
  assert.deepEqual(T.edits.rename(m, v, 'imp', 'P2'), [{ op: 'set', id: 'imp', path: 'label', value: 'P2' }]);

  const step = s => JSON.parse(execFileSync(process.execPath, [resolve('umlimator_edit.mjs')], {
    input: JSON.stringify({ model: m, steps: [s] }),
    encoding: 'utf8',
  }));
  assert.match(step({ tool: 'rename', view: 'vp', id: 'p1', label: 'P2' }).error, /The model has a package named P2 already/);
  assert.match(step({ tool: 'add_card', view: 'vp', type: 'uml.Package', label: 'P1' }).error, /The model has a package named P1 already/);
  const okBox = step({ tool: 'add_card', view: 'vp', type: 'Package', label: 'Extra', box: 'p1' });
  assert.deepEqual(okBox.commands[1], { op: 'reparent', id: 'package1', parent: 'p1' });
  assert.deepEqual(validate(okBox.model).filter(p => p.level === 'error'), []);
});

test('audit 84 [4, 19]: uml.package add_card with box succeeds when root holds a same-named class or package', async () => {
  const { execFileSync } = await import('node:child_process');
  const { resolve } = await import('node:path');
  const T = diagramOf({ diagram: 'uml.package' });
  const m = {
    schemaVersion: 2,
    nodes: [
      { id: 'p1', type: 'uml.Package', label: 'Sales' },
      { id: 'subRoot', type: 'uml.Package', label: 'Sub' },
      { id: 'topOrder', type: 'uml.Class', label: 'Order' },
      { id: 'inSub', type: 'uml.Package', label: 'Inner', parent: 'p1' },
      { id: 'inOrder', type: 'uml.Class', label: 'Local', parent: 'p1' },
    ],
    edges: [],
    views: [{ id: 'vp', diagram: 'uml.package', nodeIds: ['p1', 'subRoot', 'topOrder', 'inSub', 'inOrder'] }],
  };
  const v = m.views[0];
  assert.deepEqual(T.edits.add(m, v, { type: 'uml.Class' }, 'Order', { sel: ['p1'] }), { error: 'The model has a classifier named Order already' });
  assert.equal(T.edits.add(m, v, { type: 'uml.Class' }, 'Order', { box: 'p1' }), null);
  assert.equal(T.edits.add(m, v, { type: 'uml.Package' }, 'Sub', { box: 'p1' }), null);
  assert.deepEqual(T.edits.add(m, v, { type: 'uml.Package' }, 'Inner', { box: 'p1' }), { error: 'Sales has a package named Inner already' });

  const step = s => JSON.parse(execFileSync(process.execPath, [resolve('umlimator_edit.mjs')], {
    input: JSON.stringify({ model: m, steps: [s] }),
    encoding: 'utf8',
  }));
  for (const [type, label] of [['Class', 'Order'], ['Package', 'Sub']]) {
    const res = step({ tool: 'add_card', view: 'vp', type, label, box: 'p1' });
    assert.equal(res.error, undefined, `${type} ${label}`);
    assert.deepEqual(res.commands.map(c => c.op), ['add', 'reparent']);
    assert.equal(res.commands[1].parent, 'p1');
    assert.deepEqual(validate(res.model).filter(p => p.level === 'error'), []);
  }
  assert.match(step({ tool: 'add_card', view: 'vp', type: 'Package', label: 'Inner', box: 'p1' }).error, /Sales has a package named Inner already/);
  assert.match(step({ tool: 'add_card', view: 'vp', type: 'Class', label: 'Local', box: 'p1' }).error, /Sales has a classifier named Local already/);
});

test('audit 84 #23: placeTabs places tabs identically across multiple packages, self-loops, hubs, and WeakSet idempotency', async () => {
  await import('../src/sysml/blocks.js');
  // Reference implementation of single-package candidate choice for equivalence checking
  const refTab = (n, ends) => {
    const tw = Math.min(48, Math.round(n.w * 0.4));
    const xs = ends.map(([e, k]) => e.pts[k][0]);
    const over = t => xs.filter(p => p >= t && p <= t + tw).length;
    const near = t => xs.filter(p => p > t - 6 && p < t + tw + 6).length - over(t);
    const [tx] = [n.x, ...xs.flatMap(p => [p + 7, p - 7 - tw])].filter(t => t >= n.x && t <= n.x + n.w - tw)
      .sort((a, b) => near(a) - near(b) || over(a) - over(b) || a - b);
    return tx;
  };
  const g = {
    nodes: [
      { id: 'p1', shape: 'package', x: 100, y: 200, w: 120, h: 50 },
      { id: 'p2', shape: 'package', x: 300, y: 200, w: 120, h: 50 },
      { id: 'c1', shape: 'classifier', x: 500, y: 200, w: 100, h: 50 },
    ],
    edges: [
      // p1 has crowded top endpoints + a side endpoint + an empty-pts edge
      { from: 'c1', to: 'p1', pts: [[550, 200], [110, 200]] },
      { from: 'c1', to: 'p1', pts: [[550, 200], [150, 200]] },
      { from: 'c1', to: 'p1', pts: [[550, 200], [125, 220]] }, // not on top (y !== 200)
      // self-loop on p2 where both endpoints hit top
      { from: 'p2', to: 'p2', pts: [[310, 200], [310, 170], [325, 170], [325, 200]] },
      { from: 'p1', to: 'p2', pts: [] },
    ],
  };
  const snap = structuredClone(g);
  const res = placeTabs(g);
  assert.equal(res, g);
  for (const n of snap.nodes.filter(x => x.shape === 'package')) {
    const ends = snap.edges.flatMap(e => e.pts.length ? [[e, 0, e.from], [e, e.pts.length - 1, e.to]] : [])
      .filter(([e, k, id]) => id === n.id && e.pts[k][1] === n.y);
    const wantTx = refTab(n, ends);
    const got = g.nodes.find(x => x.id === n.id);
    assert.equal(got.tabX ?? got.x, wantTx, n.id);
  }
  // Both ends of p2 self-loop were outside the shifted tab (tab shifts past 325)
  const p2 = g.nodes.find(x => x.id === 'p2');
  assert.ok(p2.tabX > 325);
  assert.deepEqual(g.edges[3].pts[0], [310, 200]);
  assert.deepEqual(g.edges[3].pts[3], [325, 200]);

  // Self-loop where endpoint stays under tab moves to y - 8
  const gUnder = {
    nodes: [{ id: 'p', shape: 'package', x: 0, y: 100, w: 96, h: 40 }],
    edges: [{ from: 'p', to: 'p', pts: [[10, 100], [10, 80], [20, 80], [20, 100]] }],
  };
  // Force tab to stay at 0 by covering every shifted slot too
  gUnder.edges.push({ from: 'p', to: 'p', pts: [[50, 100], [80, 100]] });
  const refU = refTab(gUnder.nodes[0], [[gUnder.edges[0], 0], [gUnder.edges[0], 3], [gUnder.edges[1], 0], [gUnder.edges[1], 1]]);
  placeTabs(gUnder);
  assert.equal(gUnder.nodes[0].tabX ?? gUnder.nodes[0].x, refU);
  // Idempotent on second call (WeakSet TABBED)
  const ptsBefore = JSON.stringify(gUnder.edges.map(e => e.pts));
  placeTabs(gUnder);
  assert.equal(JSON.stringify(gUnder.edges.map(e => e.pts)), ptsBefore);

  // Real closed-package layout in sysml.block-definition and uml.package
  for (const diagram of ['uml.package', 'sysml.block-definition']) {
    const m = {
      schemaVersion: 2,
      nodes: [
        { id: 'a', type: 'uml.Package', label: 'A' },
        { id: 'b', type: 'uml.Package', label: 'B' },
        { id: 'c', type: 'uml.Package', label: 'C' },
      ],
      edges: [
        { id: 'e1', type: 'uml.Dependency', from: 'a', to: 'c' },
        { id: 'e2', type: 'uml.Dependency', from: 'b', to: 'c' },
      ],
      views: [{ id: 'v', diagram, direction: 'down', nodeIds: ['a', 'b', 'c'] }],
    };
    const laid = layout(m, 'v');
    assert.equal(laid.nodes.filter(n => n.shape === 'package').length, 3, diagram);
    assert.deepEqual(check(m, 'v'), [], diagram);
  }
});

test('audit 84 #23: placeTabs scales near-linearly with closed packages and edges, and sub-quadratically on star hubs (timed)', () => {
  const bestOf5 = (mk, qN, fN) => {
    const prep = n => Array.from({ length: 7 }, () => mk(n));
    const qRuns = prep(qN), fRuns = prep(fN);
    placeTabs(qRuns[0]);
    placeTabs(fRuns[0]);
    placeTabs(qRuns[1]);
    placeTabs(fRuns[1]);
    let bq = Infinity, bf = Infinity;
    for (let i = 2; i <= 6; i++) {
      let t = performance.now(); placeTabs(fRuns[i]); bf = Math.min(bf, performance.now() - t);
      t = performance.now(); placeTabs(qRuns[i]); bq = Math.min(bq, performance.now() - t);
    }
    return [bq, bf, bf / Math.max(bq, 1)];
  };

  const [cq, cf, cRatio] = bestOf5(n => ({
    nodes: Array.from({ length: n }, (_, i) => ({ id: 'p' + i, shape: 'package', x: i * 120, y: 0, w: 100, h: 50 })),
    edges: Array.from({ length: n - 1 }, (_, i) => ({ from: 'p' + i, to: 'p' + (i + 1), pts: [[i * 120 + 50, 0], [(i + 1) * 120 + 50, 0]] })),
  }), 4000, 16000);
  console.log(`# placeTabs chain 4000=${cq.toFixed(1)}ms 16000=${cf.toFixed(1)}ms (${cRatio.toFixed(2)}x)`);
  assert.ok(cRatio < 8, `expected near-linear placeTabs chain (< 8x for 4x), got ${cRatio.toFixed(2)}x (${cq.toFixed(1)}ms -> ${cf.toFixed(1)}ms)`);

  const [hq, hf, hRatio] = bestOf5(n => ({
    nodes: [{ id: 'hub', shape: 'package', x: 0, y: 100, w: 320, h: 50 }],
    edges: Array.from({ length: n }, (_, i) => ({ from: 'src' + i, to: 'hub', pts: [[0, 0], [(i * 319) / Math.max(1, n - 1), 100]] })),
  }), 2000, 8000);
  console.log(`# placeTabs hub 2000=${hq.toFixed(1)}ms 8000=${hf.toFixed(1)}ms (${hRatio.toFixed(2)}x)`);
  assert.ok(hRatio < 8, `expected sub-quadratic placeTabs hub (< 8x for 4x), got ${hRatio.toFixed(2)}x (${hq.toFixed(1)}ms -> ${hf.toFixed(1)}ms)`);
});

test('audit 85 #6: describe on uml.package scales near-linearly with packages, nested classifiers, and edges (timed)', () => {
  const mk = n => {
    const nodes = [];
    for (let i = 0; i < n; i++) {
      nodes.push({ id: `p${i}`, type: 'uml.Package', label: `Pkg${i}`, ...(i >= 20 ? { parent: `p${i % 20}` } : {}) });
    }
    const edges = [];
    for (let i = 0; i < n; i++) {
      edges.push({ id: `imp${i}`, type: 'uml.PackageImport', from: `p${i}`, to: `p${(i + 1) % n}` });
      edges.push({ id: `dep${i}`, type: 'uml.Dependency', from: `p${i}`, to: `p${(i + 7) % n}` });
    }
    return { schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'uml.package', title: 'Scale', nodeIds: nodes.map(x => x.id) }] };
  };

  const qM = mk(500), fM = mk(2000);
  describe(qM, 'v');
  describe(fM, 'v');
  let bq = Infinity, bf = Infinity;
  for (let i = 0; i < 5; i++) {
    let t = performance.now(); describe(fM, 'v'); bf = Math.min(bf, performance.now() - t);
    t = performance.now(); describe(qM, 'v'); bq = Math.min(bq, performance.now() - t);
  }
  const ratio = bf / Math.max(bq, 0.5);
  console.log(`# pkg describe 500=${bq.toFixed(1)}ms 2000=${bf.toFixed(1)}ms (${ratio.toFixed(2)}x)`);
  assert.ok(ratio < 6, `expected near-linear uml.package describe (< 6x for 4x), got ${ratio.toFixed(2)}x (${bq.toFixed(1)}ms -> ${bf.toFixed(1)}ms)`);
});

test('audit 91 [8]: ownersOn() and ownerProblems() scale near-linearly across deeply nested packages, members, and removed boxes (timed)', () => {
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

  const mkLines = n => {
    const nodes = [], edges = [], nodeIds = [], lines = [];
    for (let i = 0; i < n; i++) {
      nodes.push({ id: 'p' + i, type: 'uml.Package', label: 'P' + i, ...(i ? { parent: 'p' + (i - 1) } : {}) });
      nodes.push({ id: 'c' + i, type: 'uml.Class', label: 'C' + i, parent: 'p' + i });
      nodeIds.push('p' + i, 'c' + i);
      const e = { id: 'e' + i, type: 'uml.Dependency', from: 'c' + i, to: 'p0' };
      edges.push(e); lines.push({ e, from: 'c' + i, to: 'p0' });
    }
    return { m: { schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'uml.class', nodeIds }] }, lines };
  };
  const mkGoneMem = n => {
    const nodes = [{ id: 'root', type: 'uml.Package', label: 'Root' }], nodeIds = ['root'];
    for (let i = 0; i < n; i++) {
      nodes.push({
        id: 'p' + i, type: 'uml.Package', label: 'P' + i, parent: i ? 'p' + (i - 1) : 'root', change: 'removed',
        members: [{ id: 'm' + i + 'a', type: 'uml.Region' }, { id: 'm' + i + 'b', type: 'uml.Region' }],
      });
      nodes.push({ id: 'c' + i, type: 'uml.Class', label: 'C' + i, parent: 'm' + i + 'b' });
      nodeIds.push('p' + i, 'c' + i);
    }
    return { schemaVersion: 2, nodes, edges: [], views: [{ id: 'v', diagram: 'uml.class', nodeIds }] };
  };

  const probCheck = mkLines(50);
  const probs = ownerProblems(probCheck.m, probCheck.m.views[0], probCheck.lines);
  assert.equal(probs.length, 50);
  const picCheck = ownersOn(mkGoneMem(20), mkGoneMem(20).views[0], { boxTypes: ['uml.Package'], qualify: false, members: ['uml.Region'] });
  assert.equal(picCheck.counted('root').length, 20);

  const [pq, pf, pRatio] = measure(x => ownerProblems(x.m, x.m.views[0], x.lines), mkLines, 500, 2000);
  console.log(`# ownerProblems() 500=${pq.toFixed(2)}ms 2000=${pf.toFixed(2)}ms (${pRatio.toFixed(2)}x)`);
  assert.ok(pRatio < 8, `ownerProblems() expected < 8x for 4x depth, got ${pRatio.toFixed(2)}x (${pq.toFixed(2)}ms -> ${pf.toFixed(2)}ms)`);

  const [gq, gf, gRatio] = measure(m => ownersOn(m, m.views[0], { boxTypes: ['uml.Package'], qualify: false, members: ['uml.Region'] }), mkGoneMem, 500, 2000);
  console.log(`# ownersOn(members+gone) 500=${gq.toFixed(2)}ms 2000=${gf.toFixed(2)}ms (${gRatio.toFixed(2)}x)`);
  assert.ok(gRatio < 8, `ownersOn() expected < 8x for 4x depth, got ${gRatio.toFixed(2)}x (${gq.toFixed(2)}ms -> ${gf.toFixed(2)}ms)`);
});

test('audit 95 [3]: uml.package validate() scales near-linearly across many views and invalidates cache on in-place edits (timed)', () => {
  const mk = n => ({
    schemaVersion: 2,
    nodes: Array.from({ length: n }, (_, i) => ({ id: `p${i}`, type: 'uml.Package', label: `P${i}` })),
    edges: [],
    views: Array.from({ length: n }, (_, i) => ({ id: `v${i}`, diagram: 'uml.package', nodeIds: [`p${i}`, `p${(i + 1) % n}`] })),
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
  console.log(`# package multi-view validate 300=${tq.toFixed(1)}ms 1200=${tf.toFixed(1)}ms (${ratio.toFixed(2)}x)`);
  assert.ok(ratio < 8, `expected near-linear package validate (< 8x for 4x), got ${ratio.toFixed(2)}x (${tq.toFixed(1)}ms -> ${tf.toFixed(1)}ms)`);

  const mut = mk(4);
  assert.deepEqual(validate(mut), []);
  mut.nodes[1].label = mut.nodes[0].label;
  assert.equal(validate(mut).filter(p => p.rule === 'package-names').length, 1);
});
