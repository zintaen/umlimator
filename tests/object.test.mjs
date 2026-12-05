// The object diagram, uml.object (work package 2.3, notes/stage-2.md §9): the type's definition, the slot micro-syntax, the
// instance's look (underlined head, slots, links with roles), boxes and qualified names, its validators, describe(),
// accessible names, the legend, and a 30-step session saved and reopened. tests/object.html draws it in a browser and edits
// it by pointer and keyboard. Imports src/ to reach the internals; lib/umlimator-all.js holds the same code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { diagramOf } from '../src/core/registry.js';
import { apply } from '../src/core/apply.js';
import { history } from '../src/core/history.js';
import '../src/map/typed.js';
import { layout, check } from '../src/map/api.js';
import { validate } from '../src/map/validate.js';
import { mapContext } from '../src/map/context.js';
import { describe } from '../src/map/insight.js';
import { svgOf } from '../src/draw/svg.js';
import { tablesOf } from '../src/page/print.js';
import { objectProblems, parseSlot, printSlot, slotEdit } from '../src/uml/object.js';

const OBJ = JSON.parse(readFileSync(new URL('../examples/order-objects.json', import.meta.url)));
const T = diagramOf({ diagram: 'uml.object' });
const I = (id, label, classifier, slots = [], more = {}) => ({ id, type: 'uml.InstanceSpecification', ...(label != null ? { label } : {}), ...(classifier ? { props: { classifier } } : {}),
  ...(slots.length ? { members: slots.map(([f, v]) => ({ id: `${id}.${f}`, type: 'uml.Slot', label: f, ...(v != null ? { props: { value: v } } : {}) })) } : {}), ...more });
const L = (id, from, to, props, label) => ({ id, type: 'uml.Link', from, to, ...(label ? { label } : {}), ...(props ? { props } : {}) });
const meets = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inside = (o, f) => o.x > f.x && o.y > f.y && o.x + o.w < f.x + f.w && o.y + o.h < f.y + f.h;

test('the definition: uml.object is registered with its palette, its two lines, its properties and its hooks', () => {
  assert.equal(T.name, 'uml.object');
  assert.deepEqual(T.elements.map(e => [e.type, e.label]), [['uml.InstanceSpecification', 'Instance'], ['uml.Comment', 'Comment']]);
  assert.deepEqual(T.lines.map(e => [e.type, e.label]), [['uml.Link', 'Link'], ['uml.CommentLink', 'Comment link']]);
  assert.deepEqual(T.props['uml.InstanceSpecification'].map(f => f.key), ['classifier', 'stereotypes']);
  assert.deepEqual(T.props['uml.Link'].map(f => [f.key, f.path ?? null]), [['association', null], ['ends.from.role', ['ends', 'from', 'role']], ['ends.to.role', ['ends', 'to', 'role']], ['stereotypes', null]]);
  for (const k of ['layout', 'validate', 'describe', 'boxes', 'owners']) assert.equal(typeof T[k], 'function', k);
  assert.equal(T.validate.length, 2);
  assert.deepEqual(['uml.InstanceSpecification', 'uml.Comment', 'uml.Package'].map(t => T.member.holds({ type: t })), [true, false, false]);
  for (const r of ['slot-kinds', 'link-ends', 'instance-of', 'owner-kinds', 'member-names']) assert.ok(T.rules[r], r);
  assert.equal(T.owners, diagramOf({ diagram: 'uml.class' }).owners, 'the Owner field lists packages, as in the class view');
});

// ---- §9.2: the slot micro-syntax
test('slots: feature = value, or feature; print(parse(x)) is stable for every slot of 02-object.json and the fixtures; a line with no name is refused', () => {
  assert.deepEqual(parseSlot('status = placed'), { type: 'uml.Slot', label: 'status', props: { value: 'placed' } });
  assert.deepEqual(parseSlot('  total=34.00 EUR  '), { type: 'uml.Slot', label: 'total', props: { value: '34.00 EUR' } });
  assert.deepEqual(parseSlot('nickname'), { type: 'uml.Slot', label: 'nickname', props: {} });
  assert.deepEqual(parseSlot('Größe = 名前 = x'), { type: 'uml.Slot', label: 'Größe', props: { value: '名前 = x' } }, 'the value is the rest of the line');
  for (const bad of ['', '   ', '= 3', '3d = x', 'a b', 'a =', 'a = ']) assert.match(parseSlot(bad).error, /is not a slot: /, JSON.stringify(bad));
  const slots = [...OBJ.nodes.flatMap(n => n.members || []), { label: 'a', props: { value: '  spaced  ' } }, { label: 'b' }, { label: 'c', props: { value: '= odd' } }, { label: 'note', props: { value: 'x'.repeat(200) } }];
  for (const s of slots) { const once = printSlot(parseSlot(printSlot(s))); assert.equal(printSlot(parseSlot(once)), once, s.label); }
  for (const s of OBJ.nodes.flatMap(n => n.members)) assert.equal(printSlot(parseSlot(printSlot(s))), printSlot(s), s.id);
  assert.equal(T.member.print(OBJ.nodes[1].members[1]), 'total = 34.00 EUR');
  assert.equal(T.member.add('quantity = 3').label, 'quantity');
  // an edit: one transaction setting the label and the props, others kept; a line that does not parse applies nothing (E3)
  const m = { id: 's', type: 'uml.Slot', label: 'x', props: { value: '1', note: 'keep' } };
  assert.deepEqual(slotEdit(m, 'y = 2').commands, [{ op: 'set', id: 's', path: 'label', value: 'y' }, { op: 'set', id: 's', path: 'props', value: { note: 'keep', value: '2' } }]);
  assert.deepEqual(slotEdit(m, 'y').commands[1].value, { note: 'keep' }, 'no value: the value is removed');
  assert.ok(slotEdit(m, '= 2').error);
});

// ---- §9.1: drawing
const MIN = { schemaVersion: 2,
  nodes: [{ id: 'shop', type: 'uml.Package', label: 'shop' }, { id: 'hidden', type: 'uml.Package', label: 'hidden' },
    { id: 'Order', type: 'uml.Class', label: 'Order', members: [{ id: 'Order.total', type: 'uml.Property', label: 'total' }] },
    I('anon', null, 'Order', [['total', '1']]), I('bare', 'thing'), I('empty', 'e', 'Order'), I('novalue', 'nv', 'Order', [['total', null]]),
    I('long', 'long', 'Order', [['total', 'x'.repeat(120)]]), I('inbox', 'boxed', 'Order', [], { parent: 'shop' }), I('far', 'far', 'Order', [], { parent: 'hidden' }),
    I('st', 'st', 'Order', [], { props: { classifier: 'Order', stereotypes: ['snapshot'] } }), { id: 'c', type: 'uml.Comment', label: 'just placed' }],
  edges: [L('named', 'anon', 'bare', null, 'owns'), L('assoc', 'bare', 'empty', { association: 'Holds' }), L('roles', 'empty', 'novalue', { ends: { from: { role: 'whole' }, to: { role: 'part' } } }),
    L('twin', 'empty', 'novalue'), L('self', 'long', 'long', { ends: { to: { role: 'next' } } }), L('in', 'inbox', 'far'), { id: 'cl', type: 'uml.CommentLink', from: 'c', to: 'anon' }],
  views: [{ id: 'v', diagram: 'uml.object', title: 'Minimal', nodeIds: ['shop', 'anon', 'bare', 'empty', 'novalue', 'long', 'inbox', 'far', 'st', 'c'] }] };

test('the instance\'s look: an underlined head, name : Classifier, : Classifier or name; one slots compartment; stereotypes over it; a long value cut', () => {
  const g = layout(MIN, 'v'), n = g.byId;
  assert.deepEqual(['anon', 'bare', 'empty', 'novalue', 'long', 'inbox', 'far', 'st'].map(id => n[id].label),
    [': Order', 'thing', 'e : Order', 'nv : Order', 'long : Order', 'boxed : Order', 'hidden::far : Order', 'st : Order'], 'qualified by the owner the view does not show');
  assert.ok(['anon', 'bare', 'empty', 'st'].every(id => n[id].shape === 'classifier' && n[id].underline));
  assert.deepEqual(n.anon.compartments.map(c => [c.name, c.members.map(m => [m.label, m.props.default])]), [['slots', [['total', '1']]]]);
  assert.deepEqual(n.empty.compartments, [], 'no slots: the head alone');
  assert.deepEqual(n.st.stereotypes, ['snapshot']);
  assert.equal(n.long.w, 320, 'a long value widens the box to 320 px, then is cut');
  assert.equal(n.c.shape, 'note');
  const s = svgOf(g);
  assert.match(s, /class="c-name"[^>]*text-decoration="underline" data-o="anon">: Order<\/text>/);
  assert.match(s, /class="c-row"[^>]*>total = 1<\/text>/);
  assert.match(s, /class="c-row"[^>]*>total<\/text>/, 'a slot with no value: its feature');
  assert.match(s, /data-o="long">long : Order<\/text>[^]*?class="c-row"[^>]*>total = x+…<\/text>/);
  assert.doesNotMatch(svgOf(layout({ schemaVersion: 2, nodes: [{ id: 'k', type: 'uml.Class', label: 'K' }], views: [{ id: 'v', diagram: 'uml.class', nodeIds: ['k'] }] }, 'v')), /underline/, 'a class\'s name is not underlined');
  // the package shown is a box holding its instance
  assert.deepEqual(g.families.map(f => [f.id, f.nodeIds]), [['shop', ['inbox']]]);
  assert.ok(inside(n.inbox, g.families[0]));
});

test('a classifier the view shows (the outline\'s Show adds any model node) is drawn and named as the class view draws it, not as an instance', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'Order', type: 'uml.Class', label: 'Order', members: [{ id: 'Order.total', type: 'uml.Property', label: 'total' }] },
    { id: 'Pay', type: 'uml.Interface', label: 'Pay' }, I('o', 'o', 'Order', [['total', '1']])],
  views: [{ id: 'v', diagram: 'uml.object', nodeIds: ['Order', 'Pay', 'o'] }] };
  const n = layout(m, 'v').byId;
  assert.ok(!n.Order.underline && !n.Pay.underline, 'a classifier\'s name is not underlined');
  assert.equal(n.Order.label, 'Order');
  assert.deepEqual(n.Order.compartments.map(c => [c.name, c.members.map(x => x.label)]), [['attributes', ['total']], ['operations', []]]);
  assert.deepEqual(n.Pay.stereotypes, ['interface']);
  assert.equal(n.Order.aria, 'Class Order, 1 attribute, 0 operations');
  assert.equal(n.Pay.aria, 'Interface Pay, 0 attributes, 0 operations');
  assert.ok(n.o.underline && n.o.aria.startsWith('Instance specification o : Order'), 'the instance beside it is unchanged');
  assert.match(describe(m, 'v'), /^Class Order, 1 attribute, 0 operations\.$/m);
});

test('links: no end marks, the name or else the association on the line, each role by its end; two links between one pair and a link to itself are drawn', () => {
  const g = layout(MIN, 'v'), e = Object.fromEntries(g.edges.map(x => [x.id, x]));
  assert.deepEqual(g.edges.map(x => x.id), ['named', 'assoc', 'roles', 'twin', 'self', 'in', 'cl']);
  assert.deepEqual([e.named.label, e.assoc.label, e.roles.label], ['owns', 'Holds', undefined]);
  assert.deepEqual(e.roles.end, { from: 'none', to: 'none', labels: { from: { role: 'whole' }, to: { role: 'part' } } });
  assert.deepEqual(e.cl.end, { from: 'none', to: 'none', dashed: true });
  assert.notDeepEqual(e.roles.pts, e.twin.pts, 'two links between one pair take two routes');
  assert.ok(e.self.pts.length >= 4, 'a link to itself is a loop');
  assert.equal(e.roles.aria, 'Link from e : Order (whole) to nv : Order (part)');
  assert.equal(e.named.aria, 'Link from : Order to thing: owns');
  assert.equal(e.in.aria, 'Link from boxed : Order to hidden::far : Order');
  assert.match(svgOf(g), /<title>Link from e : Order \(whole\) to nv : Order \(part\)<\/title>/);
  assert.deepEqual(g.legend.map(l => /<b>([^<]+)<\/b>/.exec(l)[1]), ['Link', 'Comment link']);
  // a view with no edges list draws links and comment links only; a listed line of another type is drawn
  const m = structuredClone(MIN); m.edges.push({ id: 'dep', type: 'uml.Dependency', from: 'bare', to: 'anon' });
  assert.ok(!layout(m, 'v').edges.some(x => x.id === 'dep'));
  m.views[0].edges = ['dep']; assert.deepEqual(layout(m, 'v').edges.map(x => x.id), ['dep']);
});

test('02-object.json draws: seven instances and six links, laid out clean down and right, named for a screen reader', () => {
  assert.deepEqual(validate(OBJ), []);
  for (const direction of ['down', 'right']) {
    const m = structuredClone(OBJ); m.views[0].direction = direction;
    const g = layout(m, 'snapshot');
    assert.deepEqual(check(m, 'snapshot'), [], direction);
    for (const a of g.nodes) for (const b of g.nodes) assert.ok(a === b || !meets(a, b), `${direction}: ${a.id} and ${b.id} overlap`);
    assert.equal(g.nodes.length, 7); assert.equal(g.edges.length, 6);
    assert.ok(g.edges.every(e => e.end.from === 'none' && e.end.to === 'none'));
    assert.equal(g.edges.find(e => e.id === 'ada-places-order').lbl != null, true, `${direction}: the link's name is drawn`);
    const s = svgOf(g);
    assert.match(s, /data-id="order-1042" data-shape="classifier" tabindex="-1" role="img" aria-label="Instance specification order1042 : Order, 2 slots"/);
    assert.match(s, /<title>Link from ada : Customer to order1042 : Order \(orders\): places<\/title>/);
  }
  assert.equal(check(MIN, 'v').length, 0, 'the minimal fixture lays out clean');
  const down = structuredClone(MIN); down.views[0].direction = "down"; assert.deepEqual(check(down, "v"), []);
});

test('describe(): each box then what it holds, every instance with its slots and links, in reading order', () => {
  assert.deepEqual(describe(OBJ, 'snapshot').split('\n').slice(0, 3), ['Order 1042, just placed: an object diagram of 7 elements and 6 lines.',
    'Instance specification ada : Customer, 1 slot: email = ada@example.org; linked to order1042 : Order (orders) ("places").',
    'Instance specification order1042 : Order, 2 slots: status = placed, total = 34.00 EUR; linked to ada : Customer ("places"); linked to line1 : OrderLine (lines); linked to line2 : OrderLine (lines); linked to card : CardPayment (payments).']);
  const d = describe(MIN, 'v').split('\n');
  assert.equal(d[0], 'Minimal: an object diagram of 10 elements and 7 lines.');
  assert.deepEqual(d.slice(1, 3), ['Package shop, holding 1 element.', 'Instance specification boxed : Order; linked to hidden::far : Order.']);
  assert.ok(d.includes('Instance specification long : Order, 1 slot: total = ' + 'x'.repeat(120) + '; linked to long : Order (next).'), 'a link to itself, said once');
  assert.ok(d.includes('Instance specification st : Order (snapshot).'));
  assert.ok(d.includes('Comment: just placed; about : Order.'));
});

// ---- §9.3: validators, each with a passing and a failing case
const BREAKS = {
  'slot-kinds': m => { m.nodes[0].members.push({ id: 'ada.op', type: 'uml.Operation', label: 'pay' }); return ['ada', 'ada.op']; },
  'link-ends': m => { m.nodes.push({ id: 'note', type: 'uml.Comment', label: 'n' }); m.edges.push(L('bad', 'ada', 'note')); return ['bad', 'ada', 'note']; },
  'instance-of': m => { m.nodes.push({ id: 'Customer', type: 'uml.Class', label: 'Customer', members: [{ id: 'Customer.name', type: 'uml.Property', label: 'name' }] }); return ['ada', 'ada.email', 'Customer']; },
  'owner-kinds': m => { m.nodes.find(n => n.id === 'line-1').parent = 'order-1042'; return ['line-1', 'order-1042']; },
  'member-names': m => { m.nodes[1].members.push({ id: 'order-1042.status2', type: 'uml.Slot', label: 'status', props: { value: 'paid' } }); return ['order-1042', 'order-1042.status', 'order-1042.status2']; },
};
test('validators: 02-object.json breaks no rule; each rule fails on a model that breaks it, naming its rule and its elements, at its level', () => {
  assert.deepEqual(T.validate(OBJ, OBJ.views[0]), []);
  for (const [rule, broke] of Object.entries(BREAKS)) {
    const m = structuredClone(OBJ), ids = broke(m), got = T.validate(m, m.views[0]);
    assert.deepEqual(got.map(p => p.rule), [rule], `${rule}: ${JSON.stringify(got)}`);
    const [p] = got;
    assert.match(p.message, new RegExp('^' + rule + ': '));
    assert.equal(p.level, ['instance-of', 'owner-kinds'].includes(rule) ? 'warning' : 'error', rule);
    assert.deepEqual([...p.ids].sort(), [...ids].sort(), rule);
    assert.ok(validate(m).some(q => q.rule === rule && q.path === p.path), `${rule}: in validate()`);
  }
  assert.equal(T.validate(Object.assign(structuredClone(OBJ), { nodes: [...OBJ.nodes, { id: 'loose', type: 'uml.Slot', label: 'x' }] }), OBJ.views[0])[0].rule, 'slot-kinds', 'a slot as a node');
  const inPkg = structuredClone(OBJ); inPkg.nodes.push({ id: 'p', type: 'uml.Package', label: 'p', members: [{ id: 'p.s', type: 'uml.Slot', label: 's' }] });
  assert.ok(T.validate(inPkg, inPkg.views[0]).some(p => p.rule === 'slot-kinds' && p.ids.includes('p.s')), 'a slot outside an instance');
});

test('instance-of: by name or qualified name, a general\'s attributes count; a classifier the model holds no or several times is not checked (M8)', () => {
  const base = () => ({ schemaVersion: 2, nodes: [{ id: 'pk', type: 'uml.Package', label: 'shop' },
    { id: 'Party', type: 'uml.Class', label: 'Party', members: [{ id: 'Party.email', type: 'uml.Property', label: 'email' }] },
    { id: 'Cust', type: 'uml.Class', label: 'Customer', parent: 'pk', members: [{ id: 'Cust.name', type: 'uml.Property', label: 'name' }] },
    I('ada', 'ada', 'shop::Customer', [['name', 'Ada'], ['email', 'a@x'], ['age', '36']])],
  edges: [{ id: 'g', type: 'uml.Generalization', from: 'Cust', to: 'Party' }, { id: 'g2', type: 'uml.Generalization', from: 'Party', to: 'Cust' }], views: [{ id: 'v', diagram: 'uml.object', nodeIds: ['ada'] }] });
  const said = m => T.validate(m, m.views[0]).filter(p => p.rule === 'instance-of').map(p => p.ids[1]);
  assert.deepEqual(said(base()), ['ada.age'], 'qualified name; the general\'s email counts; a cycle of generals is walked once');
  const byName = base(); byName.nodes[3].props.classifier = 'Customer'; assert.deepEqual(said(byName), ['ada.age']);
  const none = base(); none.nodes[3].props.classifier = 'Nobody'; assert.deepEqual(said(none), []);
  const two = base(); two.nodes.push({ id: 'C2', type: 'uml.Class', label: 'Customer' }); two.nodes[3].props.classifier = 'Customer'; assert.deepEqual(said(two), []);
  assert.deepEqual(said(Object.assign(base(), { edges: [] })), ['ada.email', 'ada.age']);
});

// ---- DoD 4 and 6: the gestures' commands applied, and a 30-step session saved and reopened
test('save and reopen (DoD 6): a 30-step session on 02-object.json undoes and redoes to byte-identical models, and reopening its saved JSON midway ends where the session does', () => {
  const base = { ...structuredClone(OBJ), nodes: [...structuredClone(OBJ.nodes), { id: 'shop', type: 'uml.Package', label: 'shop' }] };
  const steps = [];
  for (let i = 0; i < 5; i++) steps.push(
    [{ op: 'add', element: I(`o${i}`, `obj${i}`, 'Order'), view: 'snapshot' }],
    [{ op: 'add', element: { id: `o${i}.s`, type: 'uml.Slot', label: 'status', props: { value: 'new' } }, owner: `o${i}` }],
    slotEdit({ id: `o${i}.s`, type: 'uml.Slot', label: 'status', props: { value: 'new' } }, `status = step ${i}`).commands,
    [{ op: 'add', element: L(`k${i}`, `o${i}`, 'ada', { ends: { to: { role: 'buyer' } } }), view: 'snapshot' }],
    [[{ op: 'set', id: `o${i}`, path: 'props.classifier', value: 'CardPayment' }], [{ op: 'reparent', id: `o${i}`, parent: 'shop' }], [{ op: 'set', id: `k${i}`, path: ['props', 'ends', 'from', 'role'], value: 'order' }]][i % 3],
    [[{ op: 'hide', id: `o${i}`, view: 'snapshot' }], [{ op: 'delete', id: `k${i}` }], [{ op: 'set', id: `o${i}`, path: 'label', value: `renamed${i}` }]][i % 3]);
  assert.equal(steps.length, 30);
  const h = history(base), seen = [JSON.stringify(h.model)];
  for (const s of steps) { h.push(apply(h.model, s)); seen.push(JSON.stringify(h.model)); assert.deepEqual(validate(h.model).filter(p => p.level === 'error'), [], `step ${seen.length - 1}`); }
  for (let i = 29; i >= 0; i--) assert.equal(JSON.stringify(h.undo()), seen[i], `undo to ${i}`);
  for (let i = 1; i <= 30; i++) assert.equal(JSON.stringify(h.redo()), seen[i], `redo to ${i}`);
  const reopened = steps.slice(15).reduce((m, s) => apply(m, s), JSON.parse(seen[15]));
  assert.equal(JSON.stringify(reopened), seen[30]);
  const flat = g => JSON.stringify(g, (k, v) => (k === 'ms' ? undefined : v));
  assert.equal(flat(layout(reopened, 'snapshot')), flat(layout(JSON.parse(seen[30]), 'snapshot')));
  assert.equal(describe(reopened, 'snapshot'), describe(JSON.parse(seen[30]), 'snapshot'));
  assert.deepEqual(check(reopened, 'snapshot'), []);
});

test('an object view: Tab reaches every element, then every line (one node-key ring per card, audit 1)', () => {
  const s = mapContext(OBJ).buildView('snapshot').markup, cards = (s.match(/<g class="node[ "]/g) || []).length;
  assert.ok(cards > 0);
  assert.equal((s.match(/node-key/g) || []).length, cards);
});

test('validate() of an object view, an instance of the last of a 5,000-deep generalization chain: its attributes walked without recursion (audit 2)', () => {
  const nodes = Array.from({ length: 5000 }, (_, i) => ({ id: 'c' + i, type: 'uml.Class', label: 'C' + i, members: [{ id: 'c' + i + '.a', type: 'uml.Property', label: 'a' + i }] }));
  const edges = nodes.slice(1).map((n, i) => ({ id: 'g' + i, type: 'uml.Generalization', from: n.id, to: nodes[i].id }));
  nodes.push(I('o', 'o', 'C4999', [['a0', '1']]));
  assert.deepEqual(validate({ schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'uml.object', nodeIds: ['o'] }] }), []);
});

test('a model with only object views gets no class rules but member-names (uml-object.md, audit 3)', () => {
  const m = { schemaVersion: 2, nodes: [I('a', 'a', null, [['x', '1'], ['x', '2']]), I('b', 'b', null, []), { id: 'n', type: 'uml.Comment', label: 'about a' }],
    edges: [{ id: 'g', type: 'uml.Generalization', from: 'a', to: 'b' }, { id: 'c', type: 'uml.CommentLink', from: 'a', to: 'n' }],
    views: [{ id: 'v', diagram: 'uml.object', nodeIds: ['a', 'b', 'n'] }] };
  const rules = validate(m).map(p => p.rule);
  assert.ok(rules.includes('member-names'), rules.join());
  assert.ok(!rules.includes('generalization-kinds') && !rules.includes('comment-link'), rules.join());
  // comment-link is the object view's own rule since audit 64 (a warning on a link it draws with no comment at either end)
  assert.ok(!T.rules['generalization-kinds'] && Object.hasOwn(T.rules, 'comment-link'));
});

test("the PDF prints a classifier's members as the class type does, as the picture draws them (audit 4)", () => {
  assert.equal(T.member.print({ id: 'p', type: 'uml.Operation', label: 'place', props: { returnType: 'Receipt' } }), 'place(): Receipt');
  assert.equal(T.member.print({ id: 'a', type: 'uml.Property', label: 'id', props: { valueType: 'UUID', visibility: 'private' } }), '- id: UUID');
  assert.equal(T.member.print({ id: 's', type: 'uml.Slot', label: 'id', props: { value: '7' } }), 'id = 7');
});

test('audit 8: a profile is drawn and named as a package, closed or open', () => {
  const closed = { schemaVersion: 2, nodes: [{ id: 'P', type: 'uml.Profile', label: 'Persistence' }, I('o', 'o1', 'Order')], edges: [], views: [{ id: 'v', diagram: 'uml.object', nodeIds: ['P', 'o'] }] };
  const p = layout(closed, 'v').byId.P;
  assert.equal(p.shape, 'package'); assert.ok(!p.underline); assert.deepEqual(p.stereotypes, ['profile']); assert.equal(p.aria, 'Profile Persistence (closed)');
  const open = { schemaVersion: 2, nodes: [{ id: 'P', type: 'uml.Profile', label: 'Persistence' }, I('o', 'o1', 'Order', [], { parent: 'P' })], edges: [], views: [{ id: 'v', diagram: 'uml.object', nodeIds: ['P', 'o'] }] };
  assert.ok(describe(open, 'v').includes('Profile Persistence, holding 1 element.'), describe(open, 'v'));
});

test('audit 14: F2 on an instance edits its name alone (an anonymous one opens ": Customer"), on a link its label alone', () => {
  const m = { schemaVersion: 2, nodes: [I('c1', null, 'Customer'), I('c2', 'bo', 'Customer')], edges: [{ ...L('k', 'c1', 'c2', { stereotypes: ['x'], association: 'knows' }) }], views: [{ id: 'v', diagram: 'uml.object', nodeIds: ['c1', 'c2'] }] };
  const g = layout(m, 'v'), F2 = (id, text) => apply(m, T.edits.rename(m, m.views[0], id, text));
  assert.equal(g.nodes.find(n => n.id === 'c1').label, ': Customer');
  const m2 = F2('c1', 'ada : Customer'); assert.equal(m2.nodes[0].label, 'ada'); assert.equal(layout(m2, 'v').nodes.find(n => n.id === 'c1').label, 'ada : Customer');
  assert.deepEqual(T.edits.rename(m, m.views[0], 'c1', ': Customer'), []); // unchanged: still anonymous
  assert.equal(F2('c2', 'bob').nodes[1].label, 'bob');
  assert.equal(g.edges[0].label, '«x» knows'); assert.deepEqual(T.edits.rename(m, m.views[0], 'k', '«x» knows'), []);
  assert.equal(F2('k', '«x» friends').edges[0].label, 'friends');
});

test('audit 14: an element of another kind is drawn and named as its kind, a line of another kind as a directed "Line"', () => {
  const m = { schemaVersion: 2, nodes: [I('o1', 'order1', 'Order'), { id: 'api', type: 'uml.Component', label: 'Shop API' }, { id: 'u', type: 'uml.Actor', label: 'Shopper' }, { id: 'c', type: 'uml.Class', label: 'Order' }],
    edges: [{ id: 'of', type: 'uml.Dependency', from: 'o1', to: 'c', props: { stereotypes: ['instanceOf'] } }], views: [{ id: 'v', diagram: 'uml.object', nodeIds: ['o1', 'api', 'u', 'c'], edges: ['of'] }] };
  const g = layout(m, 'v'), n = id => g.nodes.find(x => x.id === id);
  assert.equal(n('o1').underline, true); assert.ok(!n('api').underline && !n('u').underline);
  assert.match(n('api').aria, /^Component Shop API\b/); assert.match(n('u').aria, /^Actor Shopper\b/);
  assert.deepEqual([g.edges[0].end.to, g.edges[0].aria], ['arrow', 'Line from order1 : Order to Order: «instanceOf»']);
  const d = describe(m, 'v'); assert.match(d, /^Instance specification order1 : Order.*depends on Order/m); assert.doesNotMatch(d, /^Class Order.*(linked to|depends on)/m); // by its verb (audit 26)
});

test('audit 21: the PDF\'s Lines row gives a link\'s label as drawn: its association\'s name when it has none, its «stereotypes» first', () => {
  const m = structuredClone(OBJ), e = m.edges.find(x => x.id === 'ada-places-order'); delete e.label; e.props.association = 'places';
  const row = mm => { const c = mapContext(mm), [, L] = tablesOf(c, c.V.snapshot, c.buildGeo('snapshot')); return L.rows.find(r => r.includes('ada : Customer → order1042 : Order')); };
  assert.match(row(m), /<td>places<\/td><td>Link<\/td>/);
  e.label = 'buys'; e.props.stereotypes = ['online']; assert.match(row(m), /<td>«online» buys<\/td><td>Link<\/td>/);
  delete e.label; delete e.props.association; delete e.props.stereotypes; assert.match(row(m), /<td><\/td><td>Link<\/td>/, 'nothing drawn: an empty cell');
});

// audit 22: describe() says a comment link's drawn text, as the class view does
test('describe() says a comment link\'s label, which the object view draws (audit 22)', () => {
  const m = { schemaVersion: 2, nodes: [I('ada', 'ada', 'Customer'), { id: 'n', type: 'uml.Comment', label: 'A note' }],
    edges: [{ id: 'cl', type: 'uml.CommentLink', from: 'n', to: 'ada', label: 'checked on Friday' }], views: [{ id: 'v', diagram: 'uml.object', nodeIds: ['ada', 'n'] }] };
  assert.ok(svgOf(layout(m, 'v')).includes('checked on Friday'));
  assert.ok(describe(m, 'v').includes('Comment: A note; about ada : Customer ("checked on Friday").'), describe(m, 'v'));
});

test('audit 26: a line of another kind an object view lists is said by its kind\'s verb, not "linked to", and the legend has its "Line"', () => {
  const E = (id, type, from, to) => ({ id, type, from, to });
  const m = { schemaVersion: 2, nodes: [I('a', 'a', 'A'), I('b', 'b')],
    edges: [E('g', 'uml.Generalization', 'a', 'b'), E('s', 'uml.Association', 'b', 'a'), E('d', 'uml.Dependency', 'a', 'b'), E('u', 'uml.Usage', 'b', 'a'), E('f', 'uml.InformationFlow', 'a', 'b'), L('k', 'a', 'b')],
    views: [{ id: 'v', diagram: 'uml.object', nodeIds: ['a', 'b'], edges: ['g', 's', 'd', 'u', 'f', 'k'] }] };
  const d = describe(m, 'v').split('\n');
  assert.equal(d[1], 'Instance specification a : A; a kind of b; associated with b; depends on b; a line to b; linked to b.');
  assert.equal(d[2], 'Instance specification b; associated with a : A; uses a : A; linked to a : A.');
  const g = layout(m, 'v');
  assert.deepEqual(g.legend.map(x => x.match(/<b>([^<]*)<\/b>/)[1]), ['Link', 'Line']);
  assert.equal(g.edges.find(e => e.id === 'd').aria, 'Line from a : A to b', 'the accessible name stays "Line" (audit 14)');
  // a view of links alone says and keys them as before
  const only = { ...m, views: [{ id: 'v', diagram: 'uml.object', nodeIds: ['a', 'b'], edges: ['k'] }] };
  assert.equal(describe(only, 'v').split('\n')[1], 'Instance specification a : A; linked to b.');
  assert.deepEqual(layout(only, 'v').legend.map(x => x.match(/<b>([^<]*)<\/b>/)[1]), ['Link']);
});

// audit 27: the object view's "Line" swatch was the bare stroke "Link" has, though the line is drawn with an arrowhead;
// and the class, package, profile, component, deployment and use case views drew the same arrow with no "Line" entry
test('audit 27: every structural view that draws a line of another kind as "Line" lists it in its legend, its swatch with the arrowhead it is drawn with', async () => {
  for (const f of ['component', 'deployment', 'usecase', 'package', 'profile']) await import(`../src/uml/${f}.js`);
  const sw = s => /<g[^>]*>(.*?)<\/g>/.exec(s)[1], name = s => /<b>([^<]*)<\/b>/.exec(s)[1];
  const o = { schemaVersion: 2, nodes: [{ id: 'a', type: 'uml.InstanceSpecification', label: 'a' }, { id: 'b', type: 'uml.InstanceSpecification', label: 'b' }],
    edges: [{ id: 'k', type: 'uml.Link', from: 'a', to: 'b' }, { id: 'd', type: 'uml.Dependency', from: 'b', to: 'a' }], views: [{ id: 'v', diagram: 'uml.object', nodeIds: ['a', 'b'], edges: ['k', 'd'] }] };
  const g = layout(o, 'v'), link = g.legend.find(s => name(s) === 'Link'), line = g.legend.find(s => name(s) === 'Line');
  assert.equal(g.edges.find(e => e.id === 'd').end.to, 'arrow');
  assert.notEqual(sw(line), sw(link), 'the Line swatch is not the Link swatch');
  assert.match(sw(line), /<path d="M2 8H17"\/><path d="M16 4L26 8L16 12Z" fill="var\(--um-muted\)"\/>/, 'a shorter stroke and a filled arrowhead');
  for (const [d, A] of [['uml.class', 'uml.Class'], ['uml.package', 'uml.Package'], ['uml.profile', 'uml.Class'], ['uml.component', 'uml.Component'], ['uml.deployment', 'uml.Node'], ['uml.use-case', 'uml.UseCase']]) {
    const m = { schemaVersion: 2, nodes: [{ id: 'a', type: A, label: 'A' }, { id: 'b', type: A, label: 'B' }], edges: [{ id: 'x', type: 'uml.Link', from: 'a', to: 'b' }], views: [{ id: 'v', diagram: d, nodeIds: ['a', 'b'], edges: ['x'] }] };
    const h = layout(m, 'v'), e = h.edges.find(x => x.id === 'x');
    assert.deepEqual([e.end.to, e.aria.split(' ')[0]], ['arrow', 'Line'], d);
    const items = h.legend.filter(s => name(s) === 'Line'); assert.equal(items.length, 1, `${d}: one "Line" entry`);
    assert.equal(sw(items[0]).replace(/^.*?(<path d="M2 8H17"\/>)/, '$1'), sw(line), `${d}: the object view's swatch`);
  }
});

test('audit 28: an element of no UML kind, drawn as an instance with its slots, is judged and printed as one', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'u', label: 'order1', members: [{ id: 's', type: 'uml.Slot', label: 'total', props: { value: '3' } }] }, { id: 'k', type: 'uml.InstanceSpecification', label: 'line1' }],
    edges: [{ id: 'l', type: 'uml.Link', from: 'u', to: 'k' }], views: [{ id: 'v', diagram: 'uml.object', nodeIds: ['u', 'k'] }] };
  assert.equal(layout(m, 'v').byId.u.aria, 'Instance specification order1, 1 slot');
  assert.deepEqual(validate(m), [], 'its slot is in an instance, and its link joins two');
  const c = mapContext(m), rows = tablesOf(c, c.V.v, c.buildGeo('v'))[0].rows.map(r => r.split('<td>').slice(1).map(x => x.replace(/<[^>]+>/g, '')));
  assert.equal(rows.find(r => r[0] === 'order1')[1], 'Instance specification', 'the PDF\'s Kind');
  // a uml.Class still holds no slot, and a link to it is still refused
  const cls = { ...m, nodes: [{ ...m.nodes[0], type: 'uml.Class' }, m.nodes[1]] };
  assert.deepEqual(validate(cls).map(p => p.rule).sort(), ['link-ends', 'slot-kinds']);
});

test('audit 28: a type that is not a string, even an array naming a classifier, is drawn as an instance: nothing throws', () => {
  for (const t of [['uml.Class'], ['uml.Package'], 42, {}]) {
    const m = { schemaVersion: 2, nodes: [{ id: 'a', type: t, label: 'Aa' }, { id: 'b', type: 'uml.InstanceSpecification', label: 'Bb' }], edges: [{ id: 'x', type: 'uml.Link', from: 'a', to: 'b' }],
      views: [{ id: 'v', diagram: 'uml.object', nodeIds: ['a', 'b'], edges: ['x'] }] };
    const d = JSON.stringify(t);
    assert.equal(layout(m, 'v').byId.a.aria, 'Instance specification Aa', d);
    assert.match(describe(m, 'v'), /^Instance specification Aa; linked to Bb/m, d);
    assert.deepEqual(check(m, 'v'), [], d);
    assert.deepEqual(validate(m).map(p => p.path), ['nodes[0].type'], `${d}: only the type's own warning, no link-ends`);
  }
});

test('audit 29: an element of no UML kind is drawn, said and edited as an instance specification: its head, its slots, member-names, the panel\'s slot rows, F2', () => {
  const mk = t => ({ schemaVersion: 2, nodes: [{ id: 'o', ...(t ? { type: t } : {}), label: 'order1', props: { classifier: 'Order' },
    members: [{ id: 's1', type: 'uml.Slot', label: 'total', props: { value: '3' } }, { id: 's2', type: 'uml.Slot', label: 'total', props: { value: '4' } }] }],
    edges: [], views: [{ id: 'v', diagram: 'uml.object', nodeIds: ['o'] }] });
  const T = diagramOf({ diagram: 'uml.object' });
  for (const t of ['uml.InstanceSpecification', undefined]) { const m = mk(t), d = `type ${t}`, n = layout(m, 'v').nodes[0];
    assert.equal(n.label, 'order1 : Order', d);
    assert.equal(describe(m, 'v').split('\n')[1], 'Instance specification order1 : Order, 2 slots: total = 3, total = 4.', d);
    assert.deepEqual(validate(m).filter(p => p.rule === 'member-names').map(p => p.path), ['nodes[0].members[1]'], d);
    assert.equal(T.member.holds(m.nodes[0]), true, d);
    assert.deepEqual(T.edits.rename(m, m.views[0], 'o', 'order2 : Order'), [{ op: 'set', id: 'o', path: 'label', value: 'order2' }], d);
    const ctx = mapContext(m); assert.match(tablesOf(ctx, ctx.V.v, ctx.buildGeo('v'))[0].rows[0], /order1 : Order/, d); }
});

test('audit 30: an element of no UML kind the object view shows is an instance to slot-kinds, and the PDF\'s Members list what its box draws', () => {
  for (const type of ['uml.InstanceSpecification', undefined, '', 'acme.Thing']) {
    const m = { schemaVersion: 2, nodes: [{ id: 'o1', label: 'o1', ...(type === undefined ? {} : { type }), members: [{ id: 'p', type: 'uml.Property', label: 'secret', props: { valueType: 'int' } }, { id: 'n', label: 'nameless' }, { id: 's', type: 'uml.Slot', label: 'id', props: { value: '7' } }] }],
      edges: [], views: [{ id: 'v', diagram: 'uml.object', nodeIds: ['o1'] }] }, q = JSON.stringify(type);
    assert.deepEqual(validate(m).filter(p => p.rule === 'slot-kinds').map(p => p.message), ['slot-kinds: "o1" holds p, a property: an instance holds slots only', 'slot-kinds: "o1" holds n, an element of no type: an instance holds slots only'], q);
    const ctx = mapContext(m), row = tablesOf(ctx, ctx.V.v, ctx.buildGeo('v'))[0].rows[0];
    assert.match(row, /<td>Instance specification<\/td><td><p>id = 7<\/p><\/td>/, q);
  }
  // not shown by an object view: no instance there to judge (a class view's untyped class holds its attributes)
  const elsewhere = { schemaVersion: 2, nodes: [{ id: 'c', label: 'C', members: [{ id: 'p', type: 'uml.Property', label: 'a' }] }, { id: 'o', type: 'uml.InstanceSpecification', label: 'o' }], edges: [],
    views: [{ id: 'v', diagram: 'uml.object', nodeIds: ['o'] }, { id: 'k', diagram: 'uml.class', nodeIds: ['c'] }] };
  assert.deepEqual(validate(elsewhere).filter(p => p.rule === 'slot-kinds'), []);
  // a classifier the view shows: its compartments' members, as drawn
  const cls = { schemaVersion: 2, nodes: [{ id: 'k', type: 'uml.Class', label: 'K', members: [{ id: 'a', type: 'uml.Property', label: 'a' }, { id: 'pt', type: 'uml.Port', label: 'pt' }] }], edges: [], views: [{ id: 'v', diagram: 'uml.object', nodeIds: ['k'] }] };
  const cx = mapContext(cls); assert.match(tablesOf(cx, cx.V.v, cx.buildGeo('v'))[0].rows[0], /<td>Class<\/td><td><p>a<\/p><\/td>/);
});

test('audit 30: instance-of reads a generalization a class view draws as its own line: a slot may name an attribute of a general', () => {
  const m = { schemaVersion: 2,
    nodes: [{ id: 'base', type: 'uml.Class', label: 'Base', members: [{ id: 'bid', type: 'uml.Property', label: 'id' }] },
      { id: 'ord', type: 'uml.Class', label: 'Order', members: [{ id: 'tot', type: 'uml.Property', label: 'total' }] },
      { id: 'o1', type: 'uml.InstanceSpecification', label: 'o1', props: { classifier: 'Order' }, members: [{ id: 's1', type: 'uml.Slot', label: 'id', props: { value: '7' } }] }],
    edges: [],
    views: [{ id: 'classes', diagram: 'uml.class', nodeIds: ['base', 'ord'], edges: [{ id: 'g', type: 'uml.Generalization', from: 'ord', to: 'base' }] },
      { id: 'objects', diagram: 'uml.object', nodeIds: ['o1'] }] };
  assert.deepEqual(validate(m), []);
  const n = structuredClone(m); n.edges.push(n.views[0].edges.pop());
  assert.deepEqual(validate(n), [], 'as with the same generalization a model line');
  const x = structuredClone(m); x.views[0].edges = [];
  assert.deepEqual(validate(x).map(p => p.rule), ['instance-of'], 'with none, warned');
});

test('audit 33: slot-kinds writes the member\'s kind in lower case with its article, mid-sentence', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'o', type: 'uml.InstanceSpecification', label: 'order1', members: [{ id: 'o.op', type: 'uml.Operation', label: 'pay' }, { id: 'o.p', type: 'uml.Port', label: 'api' },
    { id: 'o.l', type: 'uml.EnumerationLiteral', label: 'RED' }, { id: 'o.s', type: 'uml.Slot', label: 'id', props: { value: '7' } }] }],
    edges: [], views: [{ id: 'v', diagram: 'uml.object', nodeIds: ['o'] }] };
  assert.deepEqual(validate(m).filter(p => p.rule === 'slot-kinds').map(p => p.message), [
    'slot-kinds: "order1" holds o.op, an operation: an instance holds slots only', 'slot-kinds: "order1" holds o.p, a port: an instance holds slots only',
    'slot-kinds: "order1" holds o.l, an enumeration literal: an instance holds slots only']);
});

// audit 40: a slot added or edited to a feature the instance has a slot for already; a Link from an instance to a comment
test('audit 40: a slot for a feature the instance has one for is refused, and a link joins two instances or is refused', () => {
  const m = structuredClone(OBJ), v = m.views[0], ada = m.nodes.find(x => x.id === 'ada'), o = m.nodes.find(x => x.id === 'order-1042');
  assert.match(T.member.add('email = 5', ada).error, /^member-names: "ada" has a member named "email" already \(ada\.email\)/);
  assert.match(T.member.edit(o.members.find(x => x.id === 'order-1042.status'), 'total = 1', o).error, /^member-names: "order1042" has a member named "total" already \(order-1042\.total\): an instance has one slot for a feature$/);
  assert.deepEqual(T.member.add('phone = 5', ada), { type: 'uml.Slot', label: 'phone', props: { value: '5' } });
  assert.equal(T.member.edit(o.members.find(x => x.id === 'order-1042.status'), 'status = shipped', o).commands.length, 2, 'a slot keeping its feature');
  // connect: a Link between two instances (one of no UML kind is one, as drawn) is the default's; to a comment or a class, refused
  const k = apply(m, [{ op: 'add', element: { id: 'c1', type: 'uml.Comment', label: 'note' }, view: v.id }, { op: 'add', element: { id: 'k1', type: 'uml.Class', label: 'K' }, view: v.id },
    { op: 'add', element: { id: 'u1', label: 'plain' }, view: v.id }]);
  const C = (a, b, type = 'uml.Link') => T.edits.connect(k, v, a, b, null, { type });
  for (const [a, b] of [['ada', 'c1'], ['c1', 'ada'], ['ada', 'k1'], ['ada', 'gone']]) {
    assert.deepEqual(C(a, b), { error: 'A link joins two instance specifications' }, `${a} -> ${b}`);
    assert.ok(validate(apply(k, [{ op: 'add', element: { id: 'x', type: 'uml.Link', from: a, to: b }, view: v.id }])).some(p => p.rule === 'link-ends'), 'link-ends says so');
  }
  assert.equal(C('ada', 'order-1042'), null); assert.equal(C('ada', 'u1'), null);
  assert.equal(C('c1', 'ada', 'uml.CommentLink'), null, 'another line: the default');
});

test('audit 42: validate() says a classifier compartment\'s type, return type or parameter, and a slot\'s value, that is not text, as the class view does', () => {
  const op = { id: 'c.op', type: 'uml.Operation', label: 'go', props: { parameters: [{ name: { x: 1 }, valueType: 'T' }], returnType: { y: 2 } } };
  const at = { id: 'c.at', type: 'uml.Property', label: 'size', props: { valueType: { z: 3 } } };
  const said = m => validate(m).filter(p => / is not text/.test(p.message)).map(p => p.path).sort();
  const m = { schemaVersion: 2, nodes: [{ id: 'c', type: 'uml.Class', label: 'C', members: [op, at, { id: 'c.p', type: 'uml.Port', label: 'p', props: { valueType: { w: 1 } } }] },
    { id: 'o', type: 'uml.InstanceSpecification', label: 'o', props: { classifier: 'C' }, members: [{ id: 'o.s', type: 'uml.Slot', label: 'size', props: { value: { a: 1 } } }, { id: 'o.t', type: 'uml.Slot', label: 'n', props: { value: 3 } }] }],
  edges: [], views: [{ id: 'v', diagram: 'uml.object', nodeIds: ['c', 'o'] }] };
  // a port is drawn in no compartment here, so it is not said
  assert.deepEqual(said(m), ['nodes[0].members[0].props.parameters[0].name', 'nodes[0].members[0].props.returnType', 'nodes[0].members[1].props.valueType', 'nodes[1].members[0].props.value']);
  const off = structuredClone(m); off.views[0].nodeIds = ['o']; off.nodes[1].members[0].props.value = '4';
  assert.deepEqual(said(off), [], 'what the view does not show is not said');
});

test('audit 43: validate() says a drawn instance\'s classifier, a link\'s association and an end\'s role that are not text, at their own paths', () => {
  const O = { z: 3 }, said = m => validate(m).filter(p => / is not text/.test(p.message)).map(p => p.path).sort();
  const m = { schemaVersion: 2, nodes: [{ id: 'a', type: 'uml.InstanceSpecification', label: 'a', props: { classifier: O } }, { id: 'b', type: 'uml.InstanceSpecification', label: 'b', props: { classifier: 'B' } }],
    edges: [{ id: 'l', type: 'uml.Link', from: 'a', to: 'b', props: { association: O, ends: { from: { role: 'x' }, to: { role: O } } } }], views: [{ id: 'v', diagram: 'uml.object', nodeIds: ['a', 'b'] }] };
  assert.deepEqual(said(m), ['edges[0].props.association', 'edges[0].props.ends.to.role', 'nodes[0].props.classifier']);
  assert.match(validate(m).find(p => p.path === 'nodes[0].props.classifier').message, /^classifier \{"z":3\} is not text: drawn as "\[object Object\]"$/);
  const ok = structuredClone(m); ok.nodes[0].props.classifier = 'A'; ok.edges[0].props = { association: 'owns', ends: { to: { role: 7 } } };
  assert.deepEqual(said(ok), [], 'text and numbers are text');
});

// audit 45: a classifier drawn beside instances (object view) or an interface drawn as a box (component view) draws an
// attribute's multiplicity, `[lots]`: judged as the class view judges it (multiplicity), its words and its path
test('a drawn classifier\'s attribute multiplicity is judged as the class view judges it, on the object and component views (audit 45)', async () => {
  await import('../src/uml/component.js');
  for (const [d, t] of [['uml.object', 'uml.Class'], ['uml.component', 'uml.Interface']]) {
    const m = mult => ({ schemaVersion: 2, nodes: [{ id: 'i', type: t, label: 'Api', members: [{ id: 'pr', type: 'uml.Property', label: 'size', props: { valueType: 'Int', ...(mult !== undefined ? { multiplicity: mult } : {}) } }] }], edges: [], views: [{ id: 'v', diagram: d, nodeIds: ['i'] }] });
    const said = mult => validate(m(mult)).filter(p => p.rule === 'multiplicity').map(p => `${p.level} ${p.path} ${p.message}`);
    assert.deepEqual(said({ lo: 1 }), ['error nodes[0].members[0].props.multiplicity multiplicity: "Api".size: [[object Object]] is not a multiplicity (1, *, 0..1, 1..*)'], d);
    assert.deepEqual(said('lots'), ['error nodes[0].members[0].props.multiplicity multiplicity: "Api".size: [lots] is not a multiplicity (1, *, 0..1, 1..*)'], d);
    assert.deepEqual(said('5..2'), ['error nodes[0].members[0].props.multiplicity multiplicity: "Api".size: [5..2] has its lower bound above its upper'], d);
    for (const ok of ['1', '0..*', '*', undefined, '']) assert.deepEqual(said(ok), [], `${d} ${ok}`);
    assert.ok(Object.hasOwn(diagramOf({ diagram: d }).rules, 'multiplicity'), d);
    // with a class view of it too, said once
    const both = m('lots'); both.views.push({ id: 'c', diagram: 'uml.class', nodeIds: ['i'] });
    assert.equal(validate(both).filter(p => p.rule === 'multiplicity').length, 1, d);
  }
  // an interface drawn as a ball draws no rows: nothing said
  const ball = { schemaVersion: 2, nodes: [{ id: 'c', type: 'uml.Component', label: 'C' }, { id: 'i', type: 'uml.Interface', label: 'Api', members: [{ id: 'pr', type: 'uml.Property', label: 'size', props: { multiplicity: 'lots' } }] }],
    edges: [{ id: 'r', type: 'uml.InterfaceRealization', from: 'c', to: 'i' }], views: [{ id: 'v', diagram: 'uml.component', nodeIds: ['c', 'i'], present: { i: { as: 'ball' } } }] };
  assert.deepEqual(validate(ball).filter(p => p.rule === 'multiplicity'), []);
});

test('audit 64: instance-of takes a slot naming a navigable association end of the classifier, and still warns of one naming nothing', () => {
  const m = { schemaVersion: 2, root: 'v', nodes: [
    { id: 'order', type: 'uml.Class', label: 'Order', members: [{ id: 'order.id', type: 'uml.Property', label: 'id' }] }, { id: 'line', type: 'uml.Class', label: 'OrderLine' },
    { id: 'o1', type: 'uml.InstanceSpecification', label: 'o1', props: { classifier: 'Order' }, members: [{ id: 'o1.id', type: 'uml.Slot', label: 'id', props: { value: '7' } }, { id: 'o1.lines', type: 'uml.Slot', label: 'lines', props: { value: 'l1' } }] },
    { id: 'l1', type: 'uml.InstanceSpecification', label: 'l1', props: { classifier: 'OrderLine' }, members: [{ id: 'l1.order', type: 'uml.Slot', label: 'order', props: { value: 'o1' } }] }],
    edges: [{ id: 'a', type: 'uml.Association', from: 'order', to: 'line', props: { ends: { from: { role: 'order', navigable: false }, to: { role: 'lines', multiplicity: '1..*', navigable: true } } } }],
    views: [{ id: 'v', diagram: 'uml.object', nodeIds: ['o1', 'l1'] }] };
  // o1.lines names Order's navigable end; l1.order names an end that is not navigable: still warned
  assert.deepEqual(validate(m).map(p => [p.rule, p.ids]), [['instance-of', ['l1', 'l1.order', 'line']]]);
  delete m.edges[0].props.ends.from.navigable; assert.deepEqual(validate(m), []);
  m.nodes[2].members[1].label = 'items'; assert.deepEqual(validate(m).map(p => [p.rule, p.ids]), [['instance-of', ['o1', 'o1.lines', 'order']]]);
});

// audit 81: laid out right (the default), a ring of instances drew its back link along the row over the ring's other links,
// across one, and two links between one pair, the second out of the order's bottom into the customer's top, crossed the first.
// Instances one slot-row high leave a pair's second link no port on the side that faces; a line that still crosses another has
// an end tried on each other side of its card (dg.endSides, layered.js), kept only where check() finds less (layoutTyped)
test('audit 81: a ring of instances and two links between one pair draw with no crossing, either way; so do trees with one more link', () => {
  const view = (nodes, edges, direction) => ({ schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'uml.object', nodeIds: nodes.map(n => n.id), ...(direction ? { direction } : {}) }] });
  const ring = [I('o', 'order1042', 'Order'), I('c', 'alice', 'Customer'), I('a', 'home', 'Address'), I('x', 'acct7', 'Account'), I('s', 'sess9', 'Session'), I('p', 'pay1', 'Payment')];
  const ringLinks = [['o', 'c'], ['c', 'a'], ['a', 'p'], ['c', 'x'], ['x', 's'], ['s', 'o']].map(([f, t], i) => L('l' + i, f, t));
  const four = [I('o', 'order1042', 'Order'), I('p', 'pay1', 'Payment'), I('c', 'alice', 'Customer'), I('s', 'addr1', 'Address')];
  const pairs = { 'same way': [['o', 'p'], ['o', 'c', 'placedBy'], ['c', 's', 'lives at'], ['o', 'c', 'billedTo']], 'each way': [['o', 'p'], ['o', 'c', 'placedBy'], ['c', 's', 'lives at'], ['c', 'o', 'owns']],
    'no names': [['o', 'p'], ['o', 'c'], ['c', 's'], ['o', 'c']] };
  for (const d of [undefined, 'right', 'down']) {
    assert.deepEqual(check(view(ring, ringLinks, d), 'v').map(p => p.message), [], `ring, ${d}`);
    for (const [k, ls] of Object.entries(pairs)) assert.deepEqual(check(view(four, ls.map(([f, t, n], i) => L('l' + i, f, t, null, n)), d), 'v').map(p => p.message), [], `${k}, ${d}`); }
  // 300 trees of 4 to 8 instances with one more link (no two between one pair), laid out right: 19 crossed before
  let s = 3; const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32, ri = n => Math.floor(rnd() * n), bad = [];
  for (let i = 0; i < 300; i++) { const N = 4 + ri(5), seen = new Set(), es = [], add = (a, b) => { const k = [a, b].sort().join(); if (a === b || seen.has(k)) return false; seen.add(k); es.push([a, b]); return true; };
    for (let j = 1; j < N; j++) add(ri(j), j); for (let t = 0; t < 20 && !add(ri(N), ri(N)); t++);
    const m = view(Array.from({ length: N }, (_, j) => ({ id: 'n' + j, type: 'uml.InstanceSpecification', label: 'N' + j })), es.map(([a, b], j) => L('e' + j, 'n' + a, 'n' + b)));
    if (check(m, 'v').some(p => / cross$/.test(p.message))) bad.push(es.map(e => e.join('-')).join(' ')); }
  assert.deepEqual(bad, []);
});

test('audit 84 #8: obRename() clears label when clearing a stereotyped uml.Link that has props.association', () => {
  const m = {
    schemaVersion: 2,
    nodes: [I('o1', 'a', 'A'), I('o2', 'b', 'B')],
    edges: [
      L('l1', 'o1', 'o2', { stereotypes: ['s'], association: 'places' }, 'old'),
      L('l2', 'o1', 'o2', { stereotypes: ['s'] }, 'old'),
      L('l3', 'o1', 'o2', { stereotypes: ['s1', 's2'], association: 'places' }, 'old'),
      L('l4', 'o1', 'o2', { association: 'places' }, 'old'),
      L('l5', 'o1', 'o2', { stereotypes: ['s'], association: 'places' }),
    ],
    views: [{ id: 'v', diagram: 'uml.object', nodeIds: ['o1', 'o2'] }],
  };
  const v = m.views[0];
  for (const input of ['«s»', '«s» places', '«s»   places', 'places', '']) {
    const cmds = T.edits.rename(m, v, 'l1', input);
    assert.deepEqual(cmds, [{ op: 'set', id: 'l1', path: 'label', value: undefined }], `l1 rename(${JSON.stringify(input)})`);
    const next = apply(m, cmds);
    assert.equal(layout(next, 'v').edges.find(e => e.id === 'l1').label, '«s» places');
  }
  assert.deepEqual(T.edits.rename(m, v, 'l1', '«s» next'), [{ op: 'set', id: 'l1', path: 'label', value: 'next' }]);
  assert.deepEqual(T.edits.rename(m, v, 'l1', 'next'), [{ op: 'set', id: 'l1', path: 'label', value: 'next' }]);
  assert.deepEqual(T.edits.rename(m, v, 'l2', '«s»'), [{ op: 'set', id: 'l2', path: 'label', value: undefined }]);
  assert.deepEqual(T.edits.rename(m, v, 'l3', '«s1» «s2»'), [{ op: 'set', id: 'l3', path: 'label', value: undefined }]);
  assert.deepEqual(T.edits.rename(m, v, 'l3', '«s1» «s2» places'), [{ op: 'set', id: 'l3', path: 'label', value: undefined }]);
  assert.deepEqual(T.edits.rename(m, v, 'l4', 'places'), [{ op: 'set', id: 'l4', path: 'label', value: undefined }]);
  assert.deepEqual(T.edits.rename(m, v, 'l5', '«s»'), []);
  assert.deepEqual(T.edits.rename(m, v, 'l5', '«s» places'), []);
});

test('audit 85 #5 & #6: tablesOf and describe on uml.object scale near-linearly with elements, packages, and links (timed)', () => {
  const mk = n => {
    const nodes = [{ id: 'pkg0', type: 'uml.Package', label: 'Domain' }];
    for (let i = 0; i < n; i++) {
      if (i % 10 === 0) nodes.push({ id: `inst${i}`, type: 'uml.Class', label: `Cls${i}`, parent: 'pkg0',
        props: { isAbstract: true },
        members: [{ id: `inst${i}.a`, type: 'uml.Property', label: 'x', props: { valueType: 'Int' } }] });
      else nodes.push(I(`inst${i}`, `o${i}`, `Cls${i - (i % 10)}`, [['id', String(i)]], { parent: 'pkg0' }));
    }
    const edges = [];
    for (let i = 0; i < n; i++) {
      edges.push(L(`lnkA${i}`, `inst${i}`, `inst${(i + 1) % n}`, { stereotypes: ['trace'], association: `assoc${i}` }));
      edges.push(L(`lnkB${i}`, `inst${i}`, `inst${(i + 7) % n}`, { ends: { to: { role: 'next' } } }, `step${i}`));
    }
    nodes.push({ id: 'pkg1', type: 'uml.Package', label: 'Extra' });
    nodes.push({ id: 'cmt', type: 'uml.Comment', label: 'note' });
    edges.push({ id: 'cl0', type: 'uml.CommentLink', from: 'cmt', to: 'inst0', label: 'see' });
    return { schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'uml.object', title: 'Scale', nodeIds: nodes.map(x => x.id) }] };
  };

  // Correctness spot-check for instance kind, slots, classifier rows, and link text
  const prep = m => { const c = mapContext(m); return [c, c.V.v, c.buildGeo('v')]; };
  const stripHtml = s => s.replace(/<[^>]+>/g, '');
  const small = mk(12);
  const [els, lns] = tablesOf(...prep(small));
  const elemRows = els.rows.map(r => r.split('<td>').slice(1).map(stripHtml));
  const rInst1 = elemRows.find(c => c[0].startsWith('o1'));
  const rInst0 = elemRows.find(c => c[0].startsWith('Cls0'));
  assert.equal(rInst1[1], 'Instance specification');
  assert.equal(rInst1[2], 'id = 1');
  assert.equal(rInst0[1], 'Class');
  assert.equal(rInst0[2], 'x: Int');
  assert.ok(lns.rows.some(r => r.includes('«trace» assoc0')));
  assert.ok(lns.rows.some(r => r.includes('step0')));

  const runTables = args => tablesOf(...args);
  const bestOf5 = (fn, qArg, fArg) => {
    fn(qArg);
    fn(fArg);
    let bq = Infinity, bf = Infinity;
    for (let i = 0; i < 5; i++) {
      let t = performance.now(); fn(fArg); bf = Math.min(bf, performance.now() - t);
      t = performance.now(); fn(qArg); bq = Math.min(bq, performance.now() - t);
    }
    return [bq, bf, bf / Math.max(bq, 0.5)];
  };

  const qM = mk(500), fM = mk(2000);
  const [tq, tf, tRatio] = bestOf5(runTables, prep(qM), prep(fM));
  console.log(`# obj tablesOf 500=${tq.toFixed(1)}ms 2000=${tf.toFixed(1)}ms (${tRatio.toFixed(2)}x)`);
  assert.ok(tRatio < 6, `expected near-linear uml.object tablesOf (< 6x for 4x), got ${tRatio.toFixed(2)}x (${tq.toFixed(1)}ms -> ${tf.toFixed(1)}ms)`);

  const runDesc = m => describe(m, 'v');
  const [dq, df, dRatio] = bestOf5(runDesc, qM, fM);
  console.log(`# obj describe 500=${dq.toFixed(1)}ms 2000=${df.toFixed(1)}ms (${dRatio.toFixed(2)}x)`);
  assert.ok(dRatio < 6, `expected near-linear uml.object describe (< 6x for 4x), got ${dRatio.toFixed(2)}x (${dq.toFixed(1)}ms -> ${df.toFixed(1)}ms)`);
});

test('audit 88 [4]: uml.object obRename and edits.field enforce classifier-names, package-names, stereotype-names, and member-names while keeping instance/link stripping', async () => {
  const { spawnSync } = await import('node:child_process');
  const edit = (model, step) => JSON.parse(spawnSync(process.execPath, [new URL('../umlimator_edit.mjs', import.meta.url).pathname], {
    input: JSON.stringify({ model, steps: [step] }),
    encoding: 'utf8',
  }).stdout);
  assert.equal(typeof T.edits.field, 'function', 'uml.object registers edits.field');

  const m = {
    schemaVersion: 2,
    nodes: [
      { id: 'pkg1', type: 'uml.Package', label: 'Pkg1' },
      { id: 'pkg2', type: 'uml.Package', label: 'Pkg2' },
      { id: 'prof', type: 'uml.Profile', label: 'Prof' },
      { id: 'st1', type: 'uml.Stereotype', label: 'entity', parent: 'prof' },
      { id: 'st2', type: 'uml.Stereotype', label: 'tag', parent: 'prof' },
      { id: 'c1', type: 'uml.Class', label: 'Order', parent: 'pkg1', members: [
        { id: 'c1.a', type: 'uml.Property', label: 'total' },
        { id: 'c1.b', type: 'uml.Property', label: 'tax' },
        { id: 'c1.op1', type: 'uml.Operation', label: 'calc', props: { parameters: [{ name: 'n', valueType: 'Int' }] } },
        { id: 'c1.op2', type: 'uml.Operation', label: 'other', props: { parameters: [{ name: 's', valueType: 'String' }] } },
      ] },
      { id: 'c2', type: 'uml.Class', label: 'Line', parent: 'pkg1' },
      { id: 'o1', type: 'uml.InstanceSpecification', label: 'o1', props: { classifier: 'Order' }, members: [
        { id: 'o1.s1', type: 'uml.Slot', label: 'status', props: { value: 'new' } },
        { id: 'o1.s2', type: 'uml.Slot', label: 'total', props: { value: '10' } },
      ] },
      { id: 'u1', label: 'raw', members: [
        { id: 'u1.s1', type: 'uml.Slot', label: 'alpha', props: { value: '1' } },
        { id: 'u1.s2', type: 'uml.Slot', label: 'beta', props: { value: '2' } },
      ] },
    ],
    edges: [
      { id: 'lk', type: 'uml.Link', from: 'o1', to: 'u1', label: 'items', props: { stereotypes: ['trace'], association: 'OrderItems' } },
    ],
    views: [
      { id: 'v', diagram: 'uml.object', nodeIds: ['pkg1', 'pkg2', 'prof', 'st1', 'st2', 'c1', 'c2', 'o1', 'u1'] },
    ],
  };
  const v = m.views[0];

  // Duplicate classifier, package, profile, and stereotype names refused on rename, field, and CLI steps
  assert.match(T.edits.rename(m, v, 'c2', 'Order').error, /Pkg1 has a classifier named Order already/);
  assert.match(T.edits.field(m, v, 'c2', 'label', 'Order').error, /Pkg1 has a classifier named Order already/);
  assert.match(T.edits.field(m, v, 'c2', ['label'], '  Order  ').error, /Pkg1 has a classifier named Order already/);
  assert.match(edit(m, { tool: 'rename', view: 'v', id: 'c2', label: 'Order' }).error, /classifier named Order already/);
  assert.match(edit(m, { tool: 'set_field', view: 'v', id: 'c2', path: 'label', value: 'Order' }).error, /classifier named Order already/);

  assert.match(T.edits.rename(m, v, 'pkg2', 'Pkg1').error, /The model has a package named Pkg1 already/);
  assert.match(T.edits.field(m, v, 'pkg2', 'label', 'Pkg1').error, /The model has a package named Pkg1 already/);
  assert.match(T.edits.rename(m, v, 'pkg2', 'Prof').error, /The model has a package named Prof already/);
  assert.match(T.edits.rename(m, v, 'st2', 'Entity').error, /Prof has a stereotype entity already/);
  assert.match(T.edits.field(m, v, 'st2', 'label', 'Entity').error, /Prof has a stereotype entity already/);
  assert.match(edit(m, { tool: 'set_field', view: 'v', id: 'pkg2', path: 'label', value: 'Pkg1' }).error, /package named Pkg1 already/);

  // Duplicate slots on typed and untyped instances and duplicate classifier members refused on rename & field
  assert.match(T.edits.rename(m, v, 'o1.s2', 'status').error, /^member-names:/);
  assert.match(T.edits.field(m, v, 'o1.s2', 'label', 'status').error, /^member-names:/);
  assert.match(T.edits.rename(m, v, 'u1.s2', 'alpha').error, /^member-names:/);
  assert.match(T.edits.field(m, v, 'u1.s2', 'label', 'alpha').error, /^member-names:/);
  assert.match(T.edits.rename(m, v, 'c1.b', 'total').error, /^member-names:/);
  assert.match(T.edits.field(m, v, 'c1.b', 'label', 'total').error, /^member-names:/);
  assert.match(edit(m, { tool: 'rename', view: 'v', id: 'o1.s2', label: 'status' }).error, /^rename: member-names:/);
  assert.match(edit(m, { tool: 'set_field', view: 'v', id: 'o1.s2', path: 'label', value: 'status' }).error, /^set_field: member-names:/);

  // Valid edits still work: instance & link label stripping, non-label fields, distinct names, operation overloads
  assert.deepEqual(T.edits.rename(m, v, 'o1', 'o2 : Order'), [{ op: 'set', id: 'o1', path: 'label', value: 'o2' }]);
  assert.deepEqual(T.edits.rename(m, v, 'u1', 'raw2'), [{ op: 'set', id: 'u1', path: 'label', value: 'raw2' }]);
  assert.deepEqual(T.edits.rename(m, v, 'lk', '«trace» lines'), [{ op: 'set', id: 'lk', path: 'label', value: 'lines' }]);
  assert.deepEqual(T.edits.rename(m, v, 'lk', 'OrderItems'), [{ op: 'set', id: 'lk', path: 'label', value: undefined }]);
  assert.equal(T.edits.rename(m, v, 'c1.op2', 'calc'), null, 'distinct parameter signature overload allowed');
  assert.equal(T.edits.field(m, v, 'c1.op2', 'label', 'calc'), null);
  assert.equal(T.edits.field(m, v, 'o1.s2', 'label', 'amount'), null);
  assert.equal(T.edits.field(m, v, 'o1', 'props.classifier', 'Order'), null);
  assert.equal(T.edits.field(m, v, 'c2', 'label', 'Item'), null);
});

test('audit 92 [7]: object validation handles deep chains, diamonds, inheritance cycles, multi-view inline edges, untyped nodes, and in-place mutations accurately', () => {
  const mkC = (id, label, props = [], more = {}) => ({
    id, type: 'uml.Class', label,
    members: props.map((p, k) => ({ id: `${id}.p${k}`, type: 'uml.Property', label: p })),
    ...more,
  });
  const m = {
    schemaVersion: 2,
    nodes: [
      { id: 'pkg', type: 'uml.Package', label: 'Domain' },
      mkC('root', 'Root', ['id'], { parent: 'pkg' }),
      mkC('left', 'Left', ['lProp']),
      mkC('right', 'Right', ['rProp']),
      mkC('join', 'Join', ['jProp']),
      mkC('target', 'AssocTarget', []),
      mkC('cycA', 'CycA', ['aProp']),
      mkC('cycB', 'CycB', ['bProp']),
      I('oJoin', 'oj', 'Join', [['id', '1'], ['lProp', '2'], ['rProp', '3'], ['jProp', '4'], ['roleTo', '5'], ['missing', '6']]),
      I('oCyc', 'oc', 'CycA', [['aProp', '1'], ['bProp', '2'], ['badCyc', '3']]),
      { id: 'u1', label: 'Raw', props: { classifier: 'Join' }, members: [
        { id: 'u1.s', type: 'uml.Slot', label: 'id', props: { value: '1' } },
        { id: 'u1.m', type: 'uml.Property', label: 'attr' },
      ] },
      { id: 'dupCls', type: 'uml.Class', label: 'DupCls', members: [
        { id: 'dupCls.a', type: 'uml.Property', label: 'x' },
        { id: 'dupCls.b', type: 'uml.Property', label: 'x' },
      ] },
      { id: 'cmt', type: 'uml.Comment', label: 'note' },
    ],
    edges: [
      { id: 'g1', type: 'uml.Generalization', from: 'left', to: 'root' },
      { id: 'g2', type: 'uml.Generalization', from: 'right', to: 'root' },
      { id: 'g3', type: 'uml.Generalization', from: 'join', to: 'left' },
      { id: 'g4', type: 'uml.Generalization', from: 'join', to: 'right' },
      { id: 'ga', type: 'uml.Generalization', from: 'cycA', to: 'cycB' },
      { id: 'gb', type: 'uml.Generalization', from: 'cycB', to: 'cycA' },
      { id: 'assoc', type: 'uml.Association', from: 'root', to: 'target', props: { ends: { from: { role: 'hiddenFrom', navigable: false }, to: { role: 'roleTo', navigable: true } } } },
    ],
    views: [
      { id: 'v1', diagram: 'uml.object', nodeIds: ['oJoin', 'oCyc', 'cmt'] },
      {
        id: 'v2', diagram: 'uml.object', nodeIds: ['oJoin', 'u1'],
        edges: [{ id: 'ownLink', type: 'uml.Link', from: 'oJoin', to: 'cmt' }],
      },
    ],
  };

  // Validate both via validate() across multiple views and directly via objectProblems()
  const vProbs = validate(m);
  assert.deepEqual(vProbs.map(p => [p.rule, p.ids]).sort((a, b) => a[0].localeCompare(b[0]) || a[1][0].localeCompare(b[1][0])), [
    ['instance-of', ['oCyc', 'oCyc.badCyc', 'cycA']],
    ['instance-of', ['oJoin', 'oJoin.missing', 'join']],
    ['link-ends', ['ownLink', 'oJoin', 'cmt']],
    ['member-names', ['dupCls', 'dupCls.a', 'dupCls.b']],
    ['slot-kinds', ['u1', 'u1.m']],
  ]);
  assert.deepEqual(objectProblems(m, m.views[0]).map(p => [p.rule, p.ids]), [
    ['instance-of', ['oJoin', 'oJoin.missing', 'join']],
    ['instance-of', ['oCyc', 'oCyc.badCyc', 'cycA']],
  ]);

  // In-place mutation between repeated validate(m) calls must never return stale cached results
  m.nodes.find(n => n.id === 'left').members.push({ id: 'left.missing', type: 'uml.Property', label: 'missing' });
  const afterMutate = validate(m);
  assert.equal(afterMutate.some(p => p.rule === 'instance-of' && p.ids[0] === 'oJoin'), false);
});

test('audit 92 [7]: validate on uml.object deep inheritance chains and multi-view models scales near-linearly (timed)', () => {
  const mkChain = (n, distinctOwners) => {
    const nodes = [], edges = [];
    for (let i = 0; i < n; i++) {
      nodes.push({
        id: `c${i}`, type: 'uml.Class', label: `C${i}`,
        members: i === 0 || distinctOwners ? [{ id: `c${i}.p`, type: 'uml.Property', label: `a${i}` }] : [],
      });
      if (i > 0) edges.push({ id: `g${i}`, type: 'uml.Generalization', from: `c${i}`, to: `c${i - 1}` });
      const cls = distinctOwners ? `C${i}` : `C${n - 1}`;
      const slot = distinctOwners ? `a${i}` : 'a0';
      nodes.push(I(`i${i}`, `inst${i}`, cls, [[slot, String(i)]]));
    }
    return { schemaVersion: 2, nodes, edges, views: [{ id: 'v0', diagram: 'uml.object', nodeIds: nodes.filter(x => x.type === 'uml.InstanceSpecification').map(x => x.id) }] };
  };
  const mkMultiFlat = (n, v) => {
    const nodes = [{ id: 'c0', type: 'uml.Class', label: 'Item', members: [{ id: 'c0.a', type: 'uml.Property', label: 'k' }] }];
    const edges = [], views = [];
    const per = n / v;
    for (let k = 0; k < v; k++) {
      const ids = [];
      for (let j = 0; j < per; j++) {
        const id = `o_${k}_${j}`;
        nodes.push(I(id, id, 'Item', [['k', String(j)]]));
        ids.push(id);
        if (j > 0) edges.push(L(`l_${k}_${j}`, `o_${k}_${j - 1}`, id));
      }
      views.push({ id: `v${k}`, diagram: 'uml.object', nodeIds: ids });
    }
    return { schemaVersion: 2, nodes, edges, views };
  };
  const mkMultiChain = (n, v) => {
    const m = mkChain(n, false), instIds = m.nodes.filter(x => x.type === 'uml.InstanceSpecification').map(x => x.id), per = instIds.length / v;
    m.views = Array.from({ length: v }, (_, k) => ({ id: `v${k}`, diagram: 'uml.object', nodeIds: instIds.slice(k * per, (k + 1) * per) }));
    return m;
  };
  const median = (fn, arg) => {
    fn(arg); fn(arg);
    const ts = [];
    for (let i = 0; i < 5; i++) { const t0 = performance.now(); fn(arg); ts.push(performance.now() - t0); }
    ts.sort((a, b) => a - b);
    return ts[2];
  };
  const ratioOf = (qArg, fArg, name) => {
    const q = median(m => validate(m), qArg), f = median(m => validate(m), fArg);
    const ratio = f / Math.max(q, 1);
    console.log(`# object validate ${name}: ${q.toFixed(1)}ms -> ${f.toFixed(1)}ms (${ratio.toFixed(2)}x)`);
    assert.ok(ratio < 8, `${name}: expected near-linear scaling (< 8x for 4x size), got ${ratio.toFixed(2)}x`);
  };

  assert.deepEqual(validate(mkChain(10, true)), []);
  ratioOf(mkChain(625, false), mkChain(2500, false), 'chain-shared 625->2500');
  ratioOf(mkChain(500, true), mkChain(2000, true), 'chain-distinct 500->2000');
  ratioOf(mkMultiChain(250, 5), mkMultiChain(1000, 20), 'multi-chain 250x5->1000x20');
  ratioOf(mkMultiFlat(500, 10), mkMultiFlat(2000, 40), 'multi-flat 500x10->2000x40');
});

test('audit 93 [3]: obBuildModel and validate preserve raw members[j] indices past strings, non-objects, and sparse holes', () => {
  const sparse = [];
  sparse[0] = 'okString';
  sparse[1] = null;
  sparse[2] = ['not', 'slot'];
  sparse[4] = { id: 'p1', type: 'uml.Property', label: 'x' };
  sparse[5] = { id: 's1', type: 'uml.Slot', label: 'dup = 1' };
  sparse[6] = { id: 's2', type: 'uml.Slot', label: 'dup = 1' };

  const dirty = {
    schemaVersion: 2,
    nodes: [{ id: 'o1', type: 'uml.InstanceSpecification', label: 'inst', members: sparse }],
    edges: [],
    views: [{ id: 'v1', diagram: 'uml.object', nodeIds: ['o1'] }],
  };
  const dirtyPaths = diagramOf({ diagram: 'uml.object' }).validate(dirty).map(e => [e.path, e.rule]);
  assert.ok(dirtyPaths.some(([p, r]) => p === 'nodes[0].members[4]' && r === 'slot-kinds'), `expected nodes[0].members[4] slot-kinds in ${JSON.stringify(dirtyPaths)}`);
  assert.ok(dirtyPaths.some(([p, r]) => p === 'nodes[0].members[6]' && r === 'member-names'), `expected nodes[0].members[6] member-names in ${JSON.stringify(dirtyPaths)}`);
  assert.ok(!dirtyPaths.some(([p, r]) => /^nodes\[0\]\.members\[[0123]\]$/.test(p) && (r === 'slot-kinds' || r === 'member-names')), `unexpected shifted path in ${JSON.stringify(dirtyPaths)}`);

  const untypedSparse = [];
  untypedSparse[0] = null;
  untypedSparse[2] = { id: 'm1', type: 'uml.Property', label: 'badKind' };
  untypedSparse[3] = { id: 'm2', type: 'uml.Slot', label: 'missingAttr = 1' };
  const mixed = {
    schemaVersion: 2,
    nodes: [
      { id: 'c1', type: 'uml.Class', label: 'Box', members: [42, null, { id: 'badSlot', type: 'uml.Slot', label: 'a = 1' }] },
      { id: 'u1', label: 'Untyped', props: { classifier: 'Box' }, members: untypedSparse },
    ],
    edges: [],
    views: [{ id: 'v1', diagram: 'uml.object', nodeIds: ['c1', 'u1'] }],
  };
  const mixedPaths = diagramOf({ diagram: 'uml.object' }).validate(mixed, mixed.views[0]).map(e => [e.path, e.rule]);
  assert.ok(mixedPaths.some(([p, r]) => p === 'nodes[0].members[2]' && r === 'slot-kinds'), `expected nodes[0].members[2] slot-kinds in ${JSON.stringify(mixedPaths)}`);
  assert.ok(mixedPaths.some(([p, r]) => p === 'nodes[1].members[2]' && r === 'slot-kinds'), `expected nodes[1].members[2] slot-kinds in ${JSON.stringify(mixedPaths)}`);
  assert.ok(mixedPaths.some(([p, r]) => p === 'nodes[1].members[3]' && r === 'instance-of'), `expected nodes[1].members[3] instance-of in ${JSON.stringify(mixedPaths)}`);
  assert.ok(!mixedPaths.some(([p]) => /^nodes\[[01]\]\.members\[0\]$/.test(p)), `unexpected shifted path at 0 in ${JSON.stringify(mixedPaths)}`);
});
