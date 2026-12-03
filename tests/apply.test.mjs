// Commands (work package 1.6): apply() runs a transaction on a copy and returns the new model; references() lists what
// names an element; history() undoes and redoes to byte-identical models.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { apply, references, history, validate } from '../lib/umlimator.js';

const read = p => JSON.parse(readFileSync(new URL(p, import.meta.url)));
const errors = m => validate(m).filter(p => p.level === 'error');
const frozen = x => { if (x && typeof x === 'object') { Object.values(x).forEach(frozen); Object.freeze(x); } return x; };
const run = (m, c) => apply(frozen(structuredClone(m)), c); // every command here runs on a deep-frozen model
const base = () => ({ schemaVersion: 2,
  nodes: [
    { id: 'sales', type: 'uml.Package', label: 'sales' },
    { id: 'order', type: 'uml.Class', label: 'Order', parent: 'sales', members: [{ id: 'order.total', type: 'uml.Property', label: 'total' }, { id: 'order.lines', type: 'uml.Property', label: 'lines' }] },
    { id: 'line', type: 'uml.Class', label: 'Line', parent: 'sales' },
    { id: 'customer', type: 'uml.Class', label: 'Customer' },
  ],
  edges: [
    { id: 'has', type: 'uml.Association', from: 'order.lines', to: 'line', props: { ends: { to: { multiplicity: '*' } } } },
    { id: 'buys', type: 'uml.Association', from: 'customer', to: 'order' },
  ],
  views: [
    { id: 'd', diagram: 'uml.class', nodeIds: ['sales', 'order', 'line', 'customer'], edges: ['has', 'buys'],
      layout: { order: [0, 0], line: [1, 0] }, present: { order: { rows: 4 }, 'order.total': { rows: 1 } } },
    { id: 'map', nodeIds: ['customer', 'order'], nodeOverrides: { order: { sublabel: 'the order' } }, tour: ['customer', 'order'],
      containers: [{ id: 'box', label: 'box', nodeIds: ['order'] }] },
  ],
  stories: [{ id: 's', steps: [{ view: 'd', select: 'order', highlight: ['order', 'line'], tour: ['customer', 'order'], camera: { card: 'order' } },
    { view: 'map', select: 'order' }] }],
  lenses: [{ id: 'l', pick: { id: 'order' } }, { id: 'l2', pick: { id: ['order', 'line'] } }],
  rules: [{ id: 'r', from: { id: 'customer' }, to: { id: 'order' } }],
});

test('apply() runs a command on a copy: the model given is never changed', () => {
  const out = run(base(), { op: 'set', id: 'order', path: 'label', value: 'Purchase order' });
  assert.equal(out.nodes[1].label, 'Purchase order');
  assert.deepEqual(errors(base()), []);
});

test('set: a field of an element or a view by a path; a list of keys for a key with a dot; undefined removes it; objects only', () => {
  let m = run(base(), [
    { op: 'set', id: 'order.total', path: 'props.visibility', value: '+' },
    { op: 'set', view: 'd', path: ['present', 'order.total', 'collapsed'], value: ['operations'] },
    { op: 'set', id: 'has', path: 'props.ends.to.multiplicity', value: '1..*' },
  ]);
  assert.deepEqual(m.nodes[1].members[0].props, { visibility: '+' });
  assert.deepEqual(m.views[0].present['order.total'], { rows: 1, collapsed: ['operations'] });
  assert.equal(m.edges[0].props.ends.to.multiplicity, '1..*');
  m = run(m, [{ op: 'set', id: 'order.total', path: 'props.visibility', value: undefined }, { op: 'set', id: 'line', path: 'props.nothing.here', value: undefined }]);
  assert.deepEqual(m.nodes[1].members[0].props, {});
  assert.equal(m.nodes[2].props, undefined);
  for (const bad of [
    { op: 'set', id: 'order', path: 'id', value: 'x' }, { op: 'set', id: 'order', path: 'parent', value: 'order' },
    { op: 'set', id: 'has', path: 'from', value: 'line' }, { op: 'set', id: 'order', path: 'members', value: [] },
    { op: 'set', view: 'd', path: 'id', value: 'x' }, { op: 'set', id: 'order', path: '__proto__.x', value: 1 },
    { op: 'set', id: 'order', path: '', value: 1 }, { op: 'set', id: 'order', path: { a: 1 }, value: 1 },
    { op: 'set', id: 'order', path: 'label.x', value: 1 }, { op: 'set', view: 'd', path: 'nodeIds.0', value: 'x' },
    { op: 'set', id: 'order', view: 'd', path: 'title', value: 'x' },
    { op: 'set', id: 'ghost', path: 'label', value: 'x' }, { op: 'set', view: 'nope', path: 'title', value: 'x' }, { op: 'jump' }, null])
    assert.throws(() => run(base(), bad), Error, JSON.stringify(bad));
});

test('a transaction is all or nothing: a command that fails leaves the model as it was', () => {
  const m = base(), before = JSON.stringify(m);
  assert.throws(() => apply(m, [{ op: 'set', id: 'order', path: 'label', value: 'X' }, { op: 'delete', id: 'ghost' }]), /"ghost" is not an element/);
  assert.equal(JSON.stringify(m), before);
});

test('add: a node shown in a view at a place, a line listed in it, a member at a place; ids are new and never positional', () => {
  const m = run(base(), [
    { op: 'add', element: { id: 'product', type: 'uml.Class', label: 'Product' }, view: 'd', index: 0 },
    { op: 'add', element: { id: 'of', type: 'uml.Association', from: 'line', to: 'product' }, view: 'd' },
    { op: 'add', element: { id: 'order.id', type: 'uml.Property', label: 'id' }, owner: 'order', index: 0 },
  ]);
  assert.equal(m.nodes.at(-1).id, 'product');
  assert.deepEqual(m.views[0].nodeIds, ['product', 'sales', 'order', 'line', 'customer']);
  assert.deepEqual(m.views[0].edges.at(-1), 'of');
  assert.deepEqual(m.nodes[1].members.map(x => x.id), ['order.id', 'order.total', 'order.lines']);
  assert.deepEqual(errors(m), []);
  for (const [bad, said] of [
    [{ element: { id: 'order' } }, /used already/], [{ element: { id: 'n', members: [{ id: 'order.total' }] } }, /used already/],
    [{ element: { id: 'n', members: [{ id: 'q' }, { id: 'q' }] } }, /used already/], [{ element: { id: 'n', members: [null] } }, /needs an id/],
    [{ element: { id: 'n', members: [{ id: 'x->y' }] } }, /contains "->"/], [{ element: { id: 'a->b' } }, /contains "->"/],
    [{ element: { id: 'x' }, owner: 'ghost' }, /not an element/], [{ element: { id: 'x' }, owner: 'has' }, /holds no members/],
    [{ element: { id: 'x' }, to: 'order' }, /is `owner`/], [{ element: { id: 'x' }, owner: 'order', index: 1.5 }, /whole number/]])
    assert.throws(() => run(base(), { op: 'add', ...bad }), said, JSON.stringify(bad));
});

test('move: a member to another place or owner, keeping its id and lines; an element to another place in a view\'s order', () => {
  let m = run(base(), { op: 'move', id: 'order.lines', index: 0 });
  assert.deepEqual(m.nodes[1].members.map(x => x.id), ['order.lines', 'order.total']);
  m = run(base(), { op: 'move', id: 'order.lines', owner: 'line' });
  assert.deepEqual([m.nodes[1].members.map(x => x.id), m.nodes[2].members.map(x => x.id)], [['order.total'], ['order.lines']]);
  assert.equal(m.edges[0].from, 'order.lines');
  m = run(base(), [{ op: 'move', id: 'customer', view: 'd', index: 0 }, { op: 'move', id: 'buys', view: 'd', index: 0 }]);
  assert.deepEqual([m.views[0].nodeIds, m.views[0].edges], [['customer', 'sales', 'order', 'line'], ['buys', 'has']]);
  assert.throws(() => run(base(), { op: 'move', id: 'order', index: 0 }), /not a member/);
  assert.throws(() => run(base(), { op: 'move', id: 'line', view: 'map', index: 0 }), /not in view/);
  const deep = { ...base(), nodes: [{ id: 'a', type: 'x.A', members: [{ id: 'a.b', type: 'x.B', members: [{ id: 'a.b.c', type: 'x.C' }] }] }] };
  assert.throws(() => run(deep, { op: 'move', id: 'a.b', owner: 'a.b.c' }), /inside itself/);
});

test('hide takes an element out of one view with all that view says of it; the model and the other views keep it (E5)', () => {
  const m = run(base(), { op: 'hide', id: 'order', view: 'd' });
  assert.deepEqual(m.views[0], { id: 'd', diagram: 'uml.class', nodeIds: ['sales', 'line', 'customer'], edges: [], layout: { line: [1, 0] }, present: {} });
  assert.deepEqual(m.stories[0].steps[0], { view: 'd', highlight: ['line'], tour: ['customer'] });
  assert.deepEqual(m.stories[0].steps[1], { view: 'map', select: 'order' }); // a step on another view keeps it
  assert.deepEqual([m.nodes[1].id, m.edges.length, m.views[1]], [base().nodes[1].id, 2, base().views[1]]);
  const h = run(base(), { op: 'hide', id: 'order', view: 'map' });
  assert.deepEqual(h.views[1], { id: 'map', nodeIds: ['customer'], nodeOverrides: {}, tour: ['customer'], containers: [{ id: 'box', label: 'box', nodeIds: [] }] });
  assert.deepEqual(errors(h), []);
  assert.deepEqual(run(base(), { op: 'hide', id: 'has', view: 'd' }).views[0].edges, ['buys']);
  assert.throws(() => run(base(), { op: 'hide', id: 'buys', view: 'map' }), /shows every line between its cards/);
  assert.throws(() => run(base(), { op: 'hide', id: 'order.total', view: 'd' }), /a member, shown with its owner/);
  const seq = { schemaVersion: 2, nodes: [{ id: 'a', type: 'uml.Lifeline' }, { id: 'b', type: 'uml.Lifeline' }],
    views: [{ id: 's', diagram: 'uml.sequence', nodeIds: ['a', 'b'], edges: [{ id: 'm1', type: 'uml.Message', from: 'a', to: 'b' }] }] };
  assert.throws(() => run(seq, { op: 'hide', id: 'm1', view: 's' }), /lives only in view "s": delete it/);
  assert.deepEqual(run(seq, { op: 'hide', id: 'b', view: 's' }).views[0].edges, []); // a message to a hidden lifeline goes with it
  // from the re-review of #161: a story step naming a message that left with its lifeline; a move whose cycle runs through
  // a parent; a node with a field named to is not a line; move takes a view or an owner
  const told = { ...seq, stories: [{ id: 's', steps: [{ view: 's', select: 'm1', highlight: ['m1'] }] }] };
  const t2 = run(told, { op: 'hide', id: 'a', view: 's' });
  assert.deepEqual([t2.stories[0].steps[0], errors(t2)], [{ view: 's', highlight: [] }, []]);
  const st = { schemaVersion: 2, nodes: [{ id: 'S', type: 'uml.State', members: [{ id: 'R', type: 'uml.Region' }] }, { id: 'T', type: 'uml.State', parent: 'R' }], views: [{ id: 'v', nodeIds: ['S', 'T'] }] };
  assert.throws(() => run(st, { op: 'move', id: 'R', owner: 'T' }), /inside itself/);
  const n = { nodes: [{ id: 'a' }, { id: 'n', to: 'a' }], views: [{ id: 'v', nodeIds: ['a', 'n'] }] };
  assert.deepEqual(run(n, { op: 'delete', id: 'a' }).nodes, [{ id: 'n', to: 'a' }]);
  assert.throws(() => run(base(), { op: 'move', id: 'order.lines', owner: 'line', view: 'd', index: 0 }), /not both/);
});

test('delete takes out the element, its members, what it owns, the lines to them, and everything that names them (M4)', () => {
  const m0 = base();
  assert.deepEqual(references(m0, 'order').map(r => `${r.kind} ${r.path.join('/')}`).sort(), [
    'end edges/1/to', 'lens lenses/0/pick/id', 'lens lenses/1/pick/id/0', 'override views/1/nodeOverrides/order',
    'pin views/0/layout/order', 'present views/0/present/order', 'rule rules/0/to/id',
    'story stories/0/steps/0/camera', 'story stories/0/steps/0/highlight/0', 'story stories/0/steps/0/select', 'story stories/0/steps/0/tour/1',
    'story stories/0/steps/1/select', 'view views/0/nodeIds/1', 'view views/1/containers/0/nodeIds/0', 'view views/1/nodeIds/1', 'view views/1/tour/1']);
  const m = run(m0, { op: 'delete', id: 'order' });
  assert.deepEqual(m.nodes.map(n => n.id), ['sales', 'line', 'customer']);
  assert.deepEqual(m.edges, []); // has (from order's member) and buys (to order)
  assert.deepEqual(m.views[0], { id: 'd', diagram: 'uml.class', nodeIds: ['sales', 'line', 'customer'], edges: [], layout: { line: [1, 0] }, present: {} });
  assert.deepEqual(m.stories[0].steps, [{ view: 'd', highlight: ['line'], tour: ['customer'] }, { view: 'map' }]);
  assert.deepEqual(m.lenses.map(l => l.pick), [{ id: [] }, { id: ['line'] }]); // a lens that picked only order now picks nothing
  assert.deepEqual(m.rules[0].to, { id: [] });
  assert.deepEqual(errors(m), []);
  // a member with a dot in its id, and one with brackets: paths are lists of keys, never parsed back from text
  const d = run(base(), { op: 'delete', id: 'order.total' });
  assert.deepEqual([d.nodes[1].members.map(x => x.id), d.views[0].present], [['order.lines'], { order: { rows: 4 } }]);
  const odd = { nodes: [{ id: 'a[1]' }, { id: 'b.c' }], edges: [{ from: 'a[1]', to: 'b.c' }], views: [{ id: 'v', nodeIds: ['a[1]', 'b.c'], layout: { 'a[1]': [0, 0], 'b.c': [1, 0] } }] };
  assert.deepEqual(run(odd, { op: 'delete', id: 'b.c' }), { nodes: [{ id: 'a[1]' }], edges: [], views: [{ id: 'v', nodeIds: ['a[1]'], layout: { 'a[1]': [0, 0] } }] });
  // a package takes what it owns; a message whose operand goes stays, outside it
  assert.deepEqual(run(base(), { op: 'delete', id: 'sales' }).nodes.map(n => n.id), ['customer']);
  const seq = { schemaVersion: 2, nodes: [{ id: 'a', type: 'uml.Lifeline' }, { id: 'b', type: 'uml.Lifeline' }],
    views: [{ id: 's', diagram: 'uml.sequence', nodeIds: ['a', 'b'], edges: [{ id: 'm1', type: 'uml.Message', from: 'a', to: 'b', parent: 'op' }],
      fragments: [{ id: 'f', type: 'uml.CombinedFragment', members: [{ id: 'op', type: 'uml.InteractionOperand' }] }] }] };
  const s = run(seq, { op: 'delete', id: 'f' });
  assert.deepEqual([s.views[0].fragments, s.views[0].edges], [[], [{ id: 'm1', type: 'uml.Message', from: 'a', to: 'b' }]]);
  // a line on a line goes with it, listed or not; a view opened from a deleted card is a view of its own after
  const onLine = { schemaVersion: 2, nodes: [{ id: 'a', type: 'uml.Class' }, { id: 'b', type: 'uml.Class' }, { id: 'n', type: 'uml.Comment' }],
    edges: [{ id: 'ab', type: 'uml.Association', from: 'a', to: 'b' }, { id: 'link', type: 'uml.CommentLink', from: 'n', to: 'ab' }, { from: 'n', to: 'ab' }],
    views: [{ id: 'v', diagram: 'uml.class', nodeIds: ['a', 'b', 'n'], edges: ['ab', 'link'] }, { id: 'inside', parent: 'a', nodeIds: ['b'] }] };
  const o = run(onLine, { op: 'delete', id: 'a' });
  assert.deepEqual([o.edges, o.views[0].edges, o.views[1].parent], [[], [], undefined]);
  // a parent that is also a view's id names that view: deleting the card of that id keeps it (audit 10, the integration fixture's trips)
  const twin = { nodes: [{ id: 'trips' }, { id: 'b' }], views: [{ id: 'main', nodeIds: ['trips', 'b'] }, { id: 'trips', parent: 'main', nodeIds: ['b'] }, { id: 'end', parent: 'trips', nodeIds: ['b'] }] };
  assert.deepEqual(run(twin, { op: 'delete', id: 'trips' }).views.map(v => v.parent), [undefined, 'main', 'trips']);
  // a step's select and highlight as Refs: listed by references() and taken by delete; validate() checks them (audit 10)
  const reffed = { nodes: [{ id: 'a' }, { id: 'b' }], edges: [{ id: 'ab', from: 'a', to: 'b' }], views: [{ id: 'main', nodeIds: ['a', 'b'] }],
    stories: [{ id: 's', steps: [{ view: 'main', select: { type: 'node', id: 'b', view: 'main' }, highlight: [{ type: 'edge', ids: ['ab'], view: 'main' }, 'a'] }] }] };
  assert.deepEqual(references(reffed, 'ab').map(r => r.path.join('/')), ['stories/0/steps/0/highlight/0']);
  assert.deepEqual(references(reffed, 'b').filter(r => r.kind === 'story').map(r => r.path.join('/')), ['stories/0/steps/0/select']);
  assert.deepEqual(run(reffed, { op: 'delete', id: 'b' }).stories[0].steps[0], { view: 'main', highlight: ['a'] });
  assert.deepEqual(validate({ ...reffed, views: [{ id: 'main', nodeIds: ['a'] }], edges: [] }).filter(p => p.level === 'error').map(p => p.path),
    ['stories[0].steps[0].select', 'stories[0].steps[0].highlight[0]']);
  // a line without an id goes with its card
  assert.deepEqual(run({ nodes: [{ id: 'a' }, { id: 'b' }], edges: [{ from: 'a', to: 'b' }, { from: 'b', to: 'b' }], views: [{ id: 'v', nodeIds: ['a', 'b'] }] }, { op: 'delete', id: 'a' }).edges, [{ from: 'b', to: 'b' }]);
  // a selection deletes in one transaction, though the first delete took a line the second names (E2)
  assert.deepEqual(run(base(), [{ op: 'delete', id: 'order' }, { op: 'delete', id: 'buys' }, { op: 'delete', id: 'line' }]).nodes.map(n => n.id), ['sales', 'customer']);
});

test('delete and hide leave a model that validates, for every element in every view of every example and target example', () => {
  const files = ['./fixtures/integration.json', ...readdirSync(new URL('../examples/', import.meta.url)).filter(f => f.endsWith('.json')).map(f => '../examples/' + f),
    ...readdirSync(new URL('../docs/diagrams/examples/', import.meta.url)).filter(f => /^\d\d-.*\.json$/.test(f)).map(f => '../docs/diagrams/examples/' + f)];
  let deleted = 0, hidden = 0;
  for (const f of files) {
    const m = read(f);
    assert.deepEqual(errors(m), [], f);
    const ids = [...m.nodes.flatMap(function all(x) { return [x.id, ...(x.members || []).flatMap(all)]; }), ...(m.edges || []).map(e => e.id),
      ...m.views.flatMap(v => [...(v.nodes || []).map(n => n.id), ...(v.edges || []).filter(e => e && typeof e === 'object').map(e => e.id), ...(v.fragments || []).flatMap(function all(x) { return [x.id, ...(x.members || []).flatMap(all)]; })])].filter(Boolean);
    for (const id of ids) { deleted++; assert.deepEqual(errors(apply(m, { op: 'delete', id })), [], `${f}: delete ${id}`); }
    const shared = new Set(m.nodes.map(n => n.id)); // a card of one view only is deleted, not hidden
    for (const v of m.views) for (const id of (v.nodeIds || []).filter(i => shared.has(i))) { hidden++;
      if (id === v.subject) { assert.throws(() => apply(m, { op: 'hide', id, view: v.id }), /is the subject of view/); continue; } // audit 17: refused
      assert.deepEqual(errors(apply(m, { op: 'hide', id, view: v.id })), [], `${f}: hide ${id} in ${v.id}`); }
  }
  assert.ok(deleted > 400 && hidden > 300, `${deleted} deleted, ${hidden} hidden`);
});

test('reparent moves an element to a new owner, or out with null; never into itself, onto a line, or out of the members it is one of', () => {
  let m = run(base(), { op: 'reparent', id: 'customer', parent: 'sales' });
  assert.equal(m.nodes[3].parent, 'sales');
  m = run(m, { op: 'reparent', id: 'order', parent: null });
  assert.equal(m.nodes[1].parent, undefined);
  assert.throws(() => run(base(), { op: 'reparent', id: 'sales', parent: 'order' }), /inside itself/);
  assert.throws(() => run(base(), { op: 'reparent', id: 'order', parent: 'order.total' }), /inside itself/);
  assert.throws(() => run(base(), { op: 'reparent', id: 'line', parent: 'has' }), /not an owner/);
  assert.throws(() => run(base(), { op: 'reparent', id: 'order.total', parent: 'line' }), /move it to another owner with move/);
  assert.throws(() => run(base(), { op: 'reparent', id: 'order' }), /or null for none/);
});

test('a 30-step script of every command undoes and redoes, through history(), to byte-identical models', () => {
  const steps = [];
  for (let i = 0; i < 5; i++) steps.push(
    { op: 'add', element: { id: `c${i}`, type: 'uml.Class', label: `C${i}` }, view: 'd' },
    { op: 'add', element: { id: `c${i}.a`, type: 'uml.Property', label: 'a' }, owner: `c${i}` },
    { op: 'add', element: { id: `e${i}`, type: 'uml.Association', from: `c${i}.a`, to: i ? `c${i - 1}` : 'order' }, view: 'd' },
    { op: 'set', id: `c${i}`, path: 'props.isAbstract', value: i % 2 === 0 },
    i % 2 ? { op: 'delete', id: `c${i - 1}` } : { op: 'reparent', id: `c${i}`, parent: 'sales' },
    [{ op: 'move', id: `c${i}`, view: 'd', index: 0 }, { op: 'hide', id: 'line', view: 'd' }, { op: 'move', id: 'order.lines', index: 0 }][i % 3]);
  assert.equal(steps.length, 30);
  const h = history(base()), seen = [JSON.stringify(h.model)];
  for (const s of steps) { h.push(run(h.model, s)); seen.push(JSON.stringify(h.model)); }
  for (let i = 29; i >= 0; i--) assert.equal(JSON.stringify(h.undo()), seen[i], `undo to ${i}`);
  for (let i = 1; i <= 30; i++) assert.equal(JSON.stringify(h.redo()), seen[i], `redo to ${i}`);
  assert.deepEqual(errors(h.model), []);
  assert.equal(JSON.stringify(apply(base(), steps)), seen[30]); // one transaction of all 30 gives the same bytes
});

test('addView adds a view at the end or at an index, a copy of the one given; validate() says what it lacks (milestone 2 §6.2)', () => {
  const v = { id: 'level', diagram: 'uml.class', nodeIds: ['order'], parent: 'd', title: 'Order' };
  let m = run(base(), { op: 'addView', view: v });
  assert.deepEqual(m.views.map(x => x.id), ['d', 'map', 'level']);
  assert.deepEqual(m.views[2], v); assert.notEqual(m.views[2], v);
  m = run(base(), { op: 'addView', view: { id: 'first' }, index: 0 });
  assert.deepEqual(m.views.map(x => x.id), ['first', 'd', 'map']);
  assert.deepEqual(run({ schemaVersion: 2, nodes: [] }, { op: 'addView', view: { id: 'only' } }).views, [{ id: 'only' }]); // a model with no views gains its list
  assert.deepEqual(errors(run(base(), { op: 'addView', view: v })), []);
});

test('addView refuses a view whose id is taken, or that is not an object with a string id; the transaction with it goes', () => {
  assert.throws(() => run(base(), { op: 'addView', view: { id: 'map' } }), /addView: view "map" is there already/);
  for (const view of [undefined, null, 'level', [], { id: 3 }, {}]) assert.throws(() => run(base(), { op: 'addView', view }), /addView: a view is an object with a string id/);
  assert.throws(() => run(base(), [{ op: 'addView', view: { id: 'level' } }, { op: 'addView', view: { id: 'level' } }]), /"level" is there already/);
  assert.throws(() => run(base(), { op: 'addView', view: { id: 'x' }, index: 1.5 }), /not a whole number/);
  assert.throws(() => run(base(), { op: 'addViews' }), /\(set, add, move, hide, delete, reparent, addView\)/);
});

test('a level made in one transaction (addView, add, set opensView) undoes and redoes, through history(), to byte-identical models', () => {
  const h = history(base()), before = JSON.stringify(h.model);
  h.push(run(h.model, [{ op: 'addView', view: { id: 'order-level', diagram: 'uml.class', parent: 'd', title: 'Order' } },
    { op: 'add', element: { id: 'order-part', type: 'uml.Class', label: 'Part' }, view: 'order-level' },
    { op: 'set', id: 'order', path: 'opensView', value: 'order-level' }]));
  const after = JSON.stringify(h.model);
  assert.deepEqual(h.model.views[2].nodeIds, ['order-part']);
  assert.equal(JSON.stringify(h.undo()), before);
  assert.equal(JSON.stringify(h.redo()), after);
});

// A deep parent chain (milestone 4a §2.4, work package 4a.2): delete takes what an element owns with a stack, not
// recursion, and takes the gone out of each list in one pass, so 20,000 levels delete and a flat root does not go
// quadratic. A topic here is a plain package: the core is what is tested
const topics = (n, parentOf) => ({ schemaVersion: 2,
  nodes: Array.from({ length: n }, (_, i) => ({ id: 't' + i, type: 'uml.Package', ...(i ? { parent: 't' + parentOf(i) } : {}) })),
  views: [{ id: 'v', diagram: 'uml.package', nodeIds: Array.from({ length: n }, (_, i) => 't' + i) }] });
const chain = n => topics(n, i => i - 1), flat = n => topics(n, () => 0);

test('delete down a parent chain 20,000 deep takes all of it, and from the middle leaves what is above (4a.2)', () => {
  const m = run(chain(20000), { op: 'delete', id: 't0' });
  assert.deepEqual([m.nodes, m.views[0].nodeIds], [[], []]);
  const mid = run(chain(20000), { op: 'delete', id: 't10000' });
  assert.deepEqual([mid.nodes.length, mid.nodes.at(-1).id, mid.views[0].nodeIds.length], [10000, 't9999', 10000]);
  const f = run(flat(20000), { op: 'delete', id: 't0' });
  assert.deepEqual([f.nodes, f.views[0].nodeIds], [[], []]);
});

test('delete keeps the order of what stays in a list, and an element with a duplicate id that is not the one indexed (4a.2)', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'a', type: 'uml.Package' }, { id: 'b', type: 'uml.Class', parent: 'a' }, { id: 'c', type: 'uml.Class' },
    { id: 'd', type: 'uml.Class', parent: 'a', members: [{ id: 'd.x', type: 'uml.Property' }] }, { id: 'e', type: 'uml.Class' }, { id: 'b', type: 'uml.Class', label: 'twin' }],
    views: [{ id: 'v', diagram: 'uml.class', nodeIds: ['a', 'b', 'c', 'd', 'e'], nodes: [{ id: 'own', type: 'uml.Class', parent: 'a' }, { id: 'keep', type: 'uml.Class' }] }] };
  const out = run(m, { op: 'delete', id: 'a' });
  assert.deepEqual(out.nodes, [{ id: 'c', type: 'uml.Class' }, { id: 'e', type: 'uml.Class' }, { id: 'b', type: 'uml.Class', label: 'twin' }]);
  assert.deepEqual([out.views[0].nodes, out.views[0].nodeIds], [[{ id: 'keep', type: 'uml.Class' }], ['c', 'e']]);
  const mem = run(m, { op: 'delete', id: 'd.x' });
  assert.deepEqual(mem.nodes[3], { id: 'd', type: 'uml.Class', parent: 'a', members: [] });
});

test('delete of a 20,000-topic chain\'s root and of a flat 20,000-topic root under CI\'s 1 s, printed against 100 ms; a flat 100,000 under 1 s (CPU, best of five, after a warm-up) (timed)', () => {
  const timed = f => { const c = process.cpuUsage(); f(); const u = process.cpuUsage(c); return (u.user + u.system) / 1000; };
  const best = m => { apply(m, { op: 'delete', id: 't0' }); return Math.min(...Array.from({ length: 5 }, () => timed(() => apply(m, { op: 'delete', id: 't0' })))); };
  const c = best(chain(20000)), f = best(flat(20000)), big = best(flat(100000)); // one splice each was 0.1 s at 20,000, tens of seconds here
  for (const ms of [c, f, big]) assert.ok(ms < 1000, `${ms} ms`);
  console.log(`# P1 target 100 ms: delete of a 20,000 chain ${c} ms, of a flat 20,000 root ${f} ms (a flat 100,000: ${big} ms)`);
});

// §2.4: what stays under a gone chain finds its owner once, and lines to lines cascade in one pass, whatever their order
test('delete of a 20,000 chain under 5,000 view fragments, and of a card under 3,000 lines each to the next, listed last first, under CI\'s 1 s (CPU, best of five) (timed)', () => {
  const timed = f => { const c = process.cpuUsage(); f(); const u = process.cpuUsage(c); return (u.user + u.system) / 1000; };
  const best = (m, id) => Math.min(...Array.from({ length: 5 }, () => timed(() => apply(m, { op: 'delete', id }))));
  const deep = chain(20000); deep.views[0].fragments = Array.from({ length: 5000 }, (_, i) => ({ id: `f${i}`, type: 'uml.Comment', parent: 't19999' }));
  const lines = { schemaVersion: 2, nodes: [{ id: 'a', type: 'uml.Class' }, { id: 'b', type: 'uml.Class' }],
    edges: Array.from({ length: 3000 }, (_, i) => ({ id: `e${2999 - i}`, type: 'uml.Dependency', from: i === 2999 ? 'a' : `e${2998 - i}`, to: 'b' })) };
  const d = apply(deep, { op: 'delete', id: 't0' }), l = apply(lines, { op: 'delete', id: 'a' });
  assert.deepEqual([d.nodes.length, d.views[0].fragments.length, d.views[0].fragments.some(f => 'parent' in f), l.edges], [0, 5000, false, []]);
  const f = best(deep, 't0'), e = best(lines, 'a');
  for (const ms of [f, e]) assert.ok(ms < 1000, `${ms} ms`);
  console.log(`# P1 ceiling 1 s: a 20,000 chain under 5,000 fragments ${f} ms; 3,000 lines to lines in reverse ${e} ms`);
});

test('audit 11: delete clears a story step that names a line with no id it took ("b->c#0"), and validate() warns of a name that has no line', () => {
  const m = { nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }], edges: [{ id: 'ab', from: 'a', to: 'b' }, { from: 'b', to: 'c' }], views: [{ id: 'v', nodeIds: ['a', 'b', 'c'] }],
    stories: [{ id: 's', steps: [{ view: 'v', select: { type: 'edge', ids: ['b->c#0'] }, highlight: ['b->c#0', 'ab'] }] }] };
  assert.deepEqual(validate(m), []);
  const m2 = apply(m, { op: 'delete', id: 'c' });
  assert.deepEqual(m2.stories[0].steps[0], { view: 'v', highlight: ['ab'] });
  const stale = structuredClone(m); stale.edges.pop();
  assert.deepEqual(validate(stale).map(p => [p.level, p.path]), [['warning', 'stories[0].steps[0].select'], ['warning', 'stories[0].steps[0].highlight[0]']]);
});

test('audit 12: delete renames a story step\'s name of a line with no id whose place moved ("a->b#1" to "a->b#0"); hide clears one it took', () => {
  const m = { nodes: [{ id: 'a' }, { id: 'b' }], edges: [{ id: 'L1', from: 'a', to: 'b' }, { from: 'a', to: 'b', label: 'x' }, { from: 'a', to: 'b', label: 'y' }],
    views: [{ id: 'v', nodeIds: ['a', 'b'] }], stories: [{ id: 's', steps: [{ view: 'v', select: 'a->b#1', highlight: [{ type: 'edge', ids: ['a->b#2'] }] }] }] };
  assert.deepEqual(validate(m), []);
  assert.deepEqual(apply(m, { op: 'delete', id: 'L1' }).stories[0].steps[0], { view: 'v', select: 'a->b#0', highlight: [{ type: 'edge', ids: ['a->b#1'] }] });
  const h = { nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }], edges: [{ from: 'a', to: 'b' }],
    views: [{ id: 'v', nodeIds: ['a', 'b', 'c'], edges: [{ from: 'b', to: 'c' }, { id: 'own2', from: 'a', to: 'c' }] }],
    stories: [{ id: 's', steps: [{ view: 'v', select: 'b->c#0', highlight: ['b->c#0', 'own2'] }] }] };
  const h2 = apply(h, { op: 'hide', id: 'c', view: 'v' });
  assert.deepEqual([h2.stories[0].steps[0], validate(h2)], [{ view: 'v', highlight: [] }, []]);
});

test('audit 13: a name of a line with no id counts in its own list: a delete in one view\'s list renames that view\'s steps and keys only, and validate() checks a step against the list its view draws', () => {
  const m = { nodes: [{ id: 'a' }, { id: 'b' }], edges: [{ from: 'a', to: 'b', label: 'm0' }, { from: 'a', to: 'b', label: 'm1' }], views: [
    { id: 'v1', nodeIds: ['a', 'b'], edges: [{ id: 's1', from: 'a', to: 'b' }, { from: 'a', to: 'b', label: 'browse' }, { from: 'a', to: 'b', label: 'buy' }], present: { 'a->b#2': { hidden: true } } },
    { id: 'v2', nodeIds: ['a', 'b'], edges: [{ from: 'a', to: 'b', label: 'ping' }, { from: 'a', to: 'b', label: 'pong' }], present: { 'a->b#1': { hidden: true } } },
    { id: 'v3', nodeIds: ['a', 'b'] }],
    stories: [{ id: 's', steps: [{ view: 'v1', select: 'a->b#1' }, { view: 'v1', select: 'a->b#2' }, { view: 'v2', select: 'a->b#1' }, { view: 'v3', select: 'a->b#1' }] }] };
  const n = apply(m, { op: 'delete', id: 's1' });
  assert.deepEqual(n.stories[0].steps.map(s => s.select), ['a->b#0', 'a->b#1', 'a->b#1', 'a->b#1'], 'browse and buy follow on v1; v2 and the model\'s lines keep their names');
  assert.deepEqual([n.views[0].present, n.views[1].present], [{ 'a->b#1': { hidden: true } }, { 'a->b#1': { hidden: true } }]);
  assert.deepEqual(validate({ ...m, stories: [{ id: 's', steps: [{ view: 'v2', select: 'a->b#2' }, { view: 'v3', select: 'a->b#2' }] }] }).map(p => p.path),
    ['stories[0].steps[0].select', 'stories[0].steps[1].select'], 'a->b#2 is a line of v1 only');
});

test('audit 17: hide refuses a view\'s subject (or what owns it), which would leave the view without one', () => {
  const c4 = JSON.parse(readFileSync(new URL('../examples/bookshop-c4.json', import.meta.url)));
  assert.throws(() => apply(c4, { op: 'hide', id: 'c4-api', view: 'c4-components' }), /"c4-api" is the subject of view "c4-components": change the view's subject, or delete it from the model \(no command deletes a view\)/);
  assert.throws(() => apply(c4, { op: 'hide', id: 'c4-bookshop', view: 'c4-containers' }), /is the subject of view "c4-containers"/);
  const os = JSON.parse(readFileSync(new URL('../examples/order-service-structure.json', import.meta.url))), v = os.views[0];
  assert.throws(() => apply(os, { op: 'hide', id: v.subject, view: v.id }), /is the subject of view/);
  const m = { schemaVersion: 2, nodes: [{ id: 'S', type: 'uml.Component', members: [{ id: 'S.p', type: 'uml.Property' }] }, { id: 'x', type: 'uml.Component' }],
    views: [{ id: 'v', diagram: 'uml.composite-structure', subject: 'S.p', nodeIds: ['S', 'x'] }] };
  assert.throws(() => apply(m, { op: 'hide', id: 'S', view: 'v' }), /"S.p" is the subject of view "v"/);
  assert.deepEqual(apply(m, { op: 'hide', id: 'x', view: 'v' }).views[0].subject, 'S.p'); // another card: the subject stays
});

test('audit 21: apply() edits a model with a value no text is read from ({"toString": 1} as a line end, a type) as validate() reads it: delete and hide work, nothing else changes', () => {
  const m = JSON.parse('{"nodes":[{"id":"a","label":"A"},{"id":"b","label":"B"},{"id":"c","label":"C"}],"edges":[{"id":"ab","from":"a","to":"b"},{"from":{"toString":1},"to":"b"},{"from":"a","to":"b"}],"views":[{"id":"v","nodeIds":["a","b","c"],"edges":["ab","a->b#0"]}]}');
  const del = apply(m, { op: 'delete', id: 'c' }), hid = apply(m, { op: 'hide', id: 'c', view: 'v' });
  assert.deepEqual([del.nodes.map(n => n.id), del.edges], [['a', 'b'], m.edges]);
  assert.deepEqual(hid.views[0].nodeIds, ['a', 'b']);
  assert.deepEqual(hid.views[0].edges, ['ab', 'a->b#0'], 'the view\'s lines, a positional one too, as they were');
  assert.deepEqual(apply(m, { op: 'delete', id: 'a' }).edges, [m.edges[1]], 'its lines go with a card; the line with no readable end stays as it was');
  // every typed example: a type, a member's type, a label or an end no text is read from, then each command on its first elements
  const bad = () => JSON.parse('{"toString":1}'), thrown = [];
  for (const f of ['bookshop-schema.json', 'bookshop-timing.json', 'bookshop-c4.json', 'order-states.json', 'bookshop-components.json']) {
    const base = read('../examples/' + f), ids = []; JSON.stringify(base, (k, v) => { if (k === 'id' && typeof v === 'string' && ids.length < 8) ids.push(v); return v; });
    const spots = [x => { x.nodes[0].type = bad(); }, x => { const n = x.nodes.find(y => Array.isArray(y.members) && y.members.length); if (n) n.members[0].type = bad(); },
      x => { if (x.edges && x.edges[0]) { x.edges[0].type = bad(); x.edges[0].from = bad(); } }, x => { x.nodes[1].label = bad(); }];
    for (const spot of spots) { const h = structuredClone(base); spot(h);
      for (const id of ids) for (const c of [{ op: 'delete', id }, { op: 'hide', id, view: base.views[0].id }, { op: 'set', id, path: 'label', value: 'Z' }])
        try { apply(h, c); } catch (e) { if (/primitive/.test(e.message)) thrown.push(`${f} ${JSON.stringify(c)}: ${e.message}`); } }
  }
  assert.deepEqual(thrown, []);
});

// audit 24: registry.js ownGuard's rule (a model node never has a parent other views lack) is kept by apply() itself and said
// by validate(): a host's apply(), an import or a model saved before audit 23 no longer puts a model element under a node one
// view alone holds without a word, where deleting that node then lifts it into new errors
test('audit 24: apply() refuses a model element, or another view\'s own one, under a node one view alone holds; validate() warns of a saved one', async () => {
  const L = await import('../lib/umlimator-all.js');
  let m = { schemaVersion: 2, nodes: [{ id: 'A', type: 'uml.Class', label: 'Order' }], edges: [],
    views: [{ id: 'v1', diagram: 'uml.class', nodeIds: ['A'] }, { id: 'v2', diagram: 'uml.class', nodeIds: ['A'] }] };
  m = L.apply(m, [{ op: 'add', in: 'view', view: 'v1', element: { id: 'P', type: 'uml.Package', label: 'sales' } }, { op: 'add', in: 'view', view: 'v2', element: { id: 'Q', type: 'uml.Package', label: 'other' } }]);
  const refused = /"P" lives in view "v1" only/;
  assert.throws(() => L.apply(m, { op: 'reparent', id: 'A', parent: 'P' }), refused);
  assert.throws(() => L.apply(m, { op: 'add', view: 'v1', element: { id: 'B', type: 'uml.Class', label: 'Line', parent: 'P' } }), refused);
  assert.throws(() => L.apply(m, { op: 'reparent', id: 'Q', parent: 'P' }), /"Q", an element of view "v2"/);
  assert.throws(() => L.apply(m, { op: 'add', in: 'view', view: 'v2', element: { id: 'C', type: 'uml.Class', label: 'C', parent: 'P' } }), refused);
  // what stays allowed: v1's own under v1's own, and a model owner for anything
  const ok = L.apply(m, [{ op: 'add', in: 'view', view: 'v1', element: { id: 'D', type: 'uml.Class', label: 'D', parent: 'P' } }, { op: 'reparent', id: 'P', parent: 'A' }]);
  assert.deepEqual(L.validate(ok).filter(p => /lives in view/.test(p.message)), []);
  // a model saved with one (before audit 23, or written by hand): a warning at the element's parent, naming the view
  const saved = structuredClone(m); saved.nodes[0].parent = 'P'; saved.views[1].nodes[0].parent = 'P';
  assert.deepEqual(L.validate(saved).filter(p => /lives in view/.test(p.message)).map(p => [p.level, p.path]), [['warning', 'nodes[0].parent'], ['warning', 'views[1].nodes[0].parent']]);
  // every example: a node of its own added to a typed view, then a model node the view draws put under it
  let n24 = 0;
  for (const f of ['../tests/fixtures/integration.json', ...readdirSync(new URL('../examples/', import.meta.url)).filter(f => f.endsWith('.json') && !f.startsWith('.')).map(f => '../examples/' + f)]) {
    const x = read(f); if (x.schemaVersion !== 2) continue;
    assert.deepEqual(L.validate(x).filter(p => /lives in view/.test(p.message)), [], `${f} as shipped`);
    for (const v of x.views) { if (!v || v.diagram == null || v.diagram === 'map') continue;
      const n = (x.nodes || []).find(n => n && typeof n.id === 'string' && typeof n.type === 'string' && (v.nodeIds || []).includes(n.id)); if (!n) continue;
      let y; try { y = L.apply(x, { op: 'add', in: 'view', view: v.id, element: { id: 'own24', type: n.type, label: 'Own' } }); } catch { continue; }
      if (!(y.views.find(w => w.id === v.id).nodes || []).some(o => o.id === 'own24')) continue;
      assert.throws(() => L.apply(y, { op: 'reparent', id: n.id, parent: 'own24' }), new RegExp(`"own24" lives in view "${v.id}" only`), `${f} ${v.id}`);
      y.nodes.find(z => z.id === n.id).parent = 'own24'; n24++;
      assert.ok(L.validate(y).some(p => p.level === 'warning' && p.message.startsWith(`parent "own24" lives in view "${v.id}" only`)), `${f} ${v.id}: warned`);
    }
  }
  assert.ok(n24 >= 20, `${n24} views tried`);
});

// audit 27: a host's model may hold a function (audit 24: copyOf keeps it as it is), and so may a command or the props of
// the palette entry a canvas edit copies; each was copied with structuredClone, which threw a DOMException ("could not be cloned")
test('audit 27: a function in a command\'s value, a new element or view, or a palette entry\'s props is kept as it is, not thrown on', async () => {
  const { diagramOf } = await import('../src/core/registry.js');
  for (const x of ['uml/activity', 'uml/sequence', 'uml/timing', 'uml/communication', 'c4/c4', 'c4/views', 'bpmn/process']) await import(`../src/${x}.js`);
  const hook = () => 1, m = () => ({ nodes: [{ id: 'a', label: 'A' }], views: [{ id: 'v', nodeIds: ['a'] }] });
  assert.equal(run(m(), { op: 'set', id: 'a', path: 'props.on', value: { hook } }).nodes[0].props.on.hook, hook);
  assert.equal(run(m(), { op: 'add', element: { id: 'b', label: 'B', hook } }).nodes[1].hook, hook);
  assert.equal(run(m(), { op: 'addView', view: { id: 'w', nodeIds: [], hook } }).views[1].hook, hook);
  const ex = p => read(p), edit = (model, vid, name, ...args) => { const v = model.views.find(w => w.id === vid); return diagramOf(v).edits[name](model, v, ...args); };
  const hooked = cmds => { assert.ok(Array.isArray(cmds), JSON.stringify(cmds)); return cmds.some(c => c.element && c.element.props && c.element.props.hook === hook); };
  const c4 = ex('../examples/bookshop-c4.json'), dv = c4.views.find(v => v.id === 'c4-placing-an-order'); delete dv.edges; // a dynamic view with no list of its lines yet
  for (const [what, cmds] of [
    ['activity', edit(ex('./activity-minimal.json'), 'v', 'connect', 'work', 'end', null, { type: 'uml.ControlFlow', props: { hook } })],
    ['sequence', edit(ex('./sequence-minimal.json'), 'v', 'connect', 'client', 'server', null, { type: 'uml.Message', props: { sort: 'call', hook } })],
    ['communication', edit(ex('./communication-minimal.json'), 'v', 'connect', 'client', 'server', null, { type: 'uml.Message', props: { sort: 'call', hook } })],
    ['timing', edit(ex('../examples/bookshop-timing.json'), 'one-charge', 'connect', 'lifeline-worker', 'lifeline-payments', { parent: 'lifeline-payments', t: 200 }, { type: 'uml.Message', props: { sort: 'async', hook } })],
    ['c4 dynamic', edit(c4, 'c4-placing-an-order', 'connect', 'c4-db', 'c4-api', null, { type: 'c4.Relationship', label: 'Relationship', props: { hook } })],
    ['bpmn', edit(ex('../examples/bookshop-order-to-shipment.json'), 'order-to-shipment', 'add', { type: 'bpmn.Task', label: 'Task', props: { hook } }, 'Gift wrap', { sel: [] })]])
    assert.ok(hooked(cmds), what);
});

test('audit 32: hide takes the view\'s own lines to what it hides for good, so a later delete of one in the same transaction is passed over', () => {
  for (const [d, t, lt] of [['uml.activity', 'uml.Action', 'uml.ControlFlow'], ['uml.state-machine', 'uml.State', 'uml.Transition'], ['uml.use-case', 'uml.UseCase', 'uml.Include']]) {
    const m = { schemaVersion: 2, root: 'v', nodes: [{ id: 'a', type: t, label: 'A' }, { id: 'b', type: t, label: 'B' }], edges: [],
      views: [{ id: 'v', diagram: d, parent: null, nodeIds: ['a', 'b'], edges: [{ id: 'e', type: lt, from: 'a', to: 'b' }] }] };
    const hideFirst = apply(m, [{ op: 'hide', id: 'a', view: 'v' }, { op: 'delete', id: 'e' }]), deleteFirst = apply(m, [{ op: 'delete', id: 'e' }, { op: 'hide', id: 'a', view: 'v' }]);
    assert.deepEqual(hideFirst, deleteFirst, d);
    assert.deepEqual(hideFirst.views[0].edges, [], d); assert.deepEqual(hideFirst.views[0].nodeIds, ['b'], d);
  }
  // a model line the view lists by id stays in the model: a later delete of it still deletes it
  const m = { schemaVersion: 2, root: 'v', nodes: [{ id: 'a', type: 'uml.Action' }, { id: 'b', type: 'uml.Action' }], edges: [{ id: 'f', type: 'uml.ControlFlow', from: 'a', to: 'b' }],
    views: [{ id: 'v', diagram: 'uml.activity', parent: null, nodeIds: ['a', 'b'], edges: ['f'] }] };
  assert.deepEqual(apply(m, [{ op: 'hide', id: 'a', view: 'v' }, { op: 'delete', id: 'f' }]).edges, []);
  assert.throws(() => apply(m, [{ op: 'delete', id: 'nope' }]), /"nope" is not an element/);
});

// audit 35: move { id, owner } put a model element's member under a node one view alone holds, which reparent and add refuse
// (it left the other views that show its owner, and went with that node); the edit hooks' guard (registry.js ownGuard) refuses
// it too. validate() says nothing more: a model line to a view's own node is valid (audit 22), and a member is its owner's
test('audit 35: a model member is never moved under a node one view alone holds', async () => {
  const { registerDiagramType } = await import('../src/core/registry.js');
  const base = () => ({ schemaVersion: 2, nodes: [{ id: 'A', type: 'uml.Class', label: 'A', members: [{ id: 'a1', type: 'uml.Property', label: 'x' }, { id: 'a2', type: 'uml.Property', label: 'y' }] }, { id: 'C', type: 'uml.Class', label: '' }],
    edges: [{ id: 'e', type: 'uml.Dependency', from: 'C', to: 'a1' }],
    views: [{ id: 'v', diagram: 'uml.class', nodeIds: ['A', 'B', 'C'], nodes: [{ id: 'B', type: 'uml.Class', label: '', members: [{ id: 'b1', type: 'uml.Property', label: 'z', members: [] }] }] },
      { id: 'w', diagram: 'uml.class', nodeIds: ['A', 'C'] }] });
  for (const [id, owner] of [['a1', 'B'], ['a1', 'b1'], ['a2', 'B'], ['__proto__', 'B']]) {
    const m = base(); if (id === '__proto__') m.nodes[0].members.push({ id, type: 'uml.Property' });
    assert.throws(() => apply(m, { op: 'move', id, owner }), new RegExp(`^Error: move: "${owner}" lives in view "v" only: "${id}", an element of the model, cannot go under it$`));
    assert.deepEqual(m, (() => { const b = base(); if (id === '__proto__') b.nodes[0].members.push({ id, type: 'uml.Property' }); return b; })(), 'the model given is untouched');
  }
  // what stays allowed: a model member to another model owner, a view's own member among its view's, a reorder
  assert.deepEqual(apply(base(), { op: 'move', id: 'a1', owner: 'C' }).nodes[1].members.map(x => x.id), ['a1']);
  assert.deepEqual(apply(base(), { op: 'move', id: 'b1', owner: 'B', index: 0 }).views[0].nodes[0].members.map(x => x.id), ['b1']);
  assert.deepEqual(apply(base(), { op: 'move', id: 'a2', index: 0 }).nodes[0].members.map(x => x.id), ['a2', 'a1']);
  // the hooks' guard: a type's hook that moves a model member under the view's own node is said (by its id: B is labelled ""), not emitted
  const T = registerDiagramType('test.audit35-move', { edits: { member: (model, view, id, owner) => [{ op: 'move', id, owner }] } }), m = base();
  assert.deepEqual(T.edits.member(m, m.views[0], 'a1', 'B'), { error: 'B lives in this view only: an element of the model cannot go under it' });
  assert.deepEqual(T.edits.member(m, m.views[0], 'b1', 'B'), [{ op: 'move', id: 'b1', owner: 'B' }], 'the view\'s own member stays its own');
  assert.deepEqual(T.edits.member(m, m.views[0], 'a1', 'C'), [{ op: 'move', id: 'a1', owner: 'C' }]);
});

test('audit 36: hide takes the steps on that view off the model lines to the element, which the view draws no more; validate() says a step naming such a line', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'a', type: 'uml.Class', label: 'A' }, { id: 'b', type: 'uml.Class', label: 'B' }, { id: 'n', type: 'uml.Comment', label: 'note' }],
    edges: [{ id: 'e', type: 'uml.Association', from: 'a', to: 'b' }, { id: 'about', type: 'uml.CommentLink', from: 'n', to: 'e' }],
    views: [{ id: 'v', diagram: 'uml.class', nodeIds: ['a', 'b', 'n'] }, { id: 'w', diagram: 'uml.class', nodeIds: ['a', 'b'] }],
    stories: [{ id: 's', title: 'S', steps: [{ view: 'v', select: 'e', caption: 'the line' }, { view: 'v', highlight: ['a', 'e', 'about'], caption: 'hl' },
      { view: 'w', select: 'e', caption: 'in w' }, { view: 'v', select: { type: 'edge', ids: ['e'], view: 'v' }, caption: 'a Ref' }] }] };
  assert.deepEqual(errors(m), []);
  const r = apply(m, [{ op: 'hide', id: 'b', view: 'v' }]);
  assert.deepEqual(r.stories[0].steps, [{ view: 'v', caption: 'the line' }, { view: 'v', highlight: ['a'], caption: 'hl' }, { view: 'w', select: 'e', caption: 'in w' }, { view: 'v', caption: 'a Ref' }]);
  assert.deepEqual(r.edges, m.edges, 'the model keeps its lines');
  assert.deepEqual(errors(r), []);
  // the model before the fix's hide: a step selecting or highlighting a line to a card its view does not show
  const left = structuredClone(m); left.views[0].nodeIds = ['a', 'n'];
  assert.deepEqual(errors(left).map(p => p.path + ' ' + p.message), [
    'stories[0].steps[0].select "e" is no line of view "v": its end "b" is not one of the view\'s cards',
    'stories[0].steps[1].highlight[1] "e" is no line of view "v": its end "b" is not one of the view\'s cards',
    'stories[0].steps[1].highlight[2] "about" is no line of view "v": its end "e" is no line of the view', // audit 37: a line to a line it does not draw
    'stories[0].steps[3].select "e" is no line of view "v": its end "b" is not one of the view\'s cards']);
  // a line the view lists of its own, and a line between two of its cards, are its lines
  const own = structuredClone(left); own.views[0].edges = [{ id: 'e', type: 'uml.Association', from: 'a', to: 'n' }, 'about']; // a list names every line it draws (audit 37)
  assert.ok(!errors(own).some(p => p.path.startsWith('stories')), JSON.stringify(errors(own)));
});

test('audit 36: a hostile model: hide and validate() read lines and steps that are no objects, ends that are no ids and ids named for Object\'s keys', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'a', type: 'uml.Class', label: 'A' }, { id: 'b', type: 'uml.Class', label: 'B' }, { id: 'constructor', type: 'uml.Class' }],
    edges: [null, 5, 'e', { id: 'x', type: 'uml.Association', from: {}, to: 'b' }, { id: '__proto__', type: 'uml.Association', from: 'a', to: 'b' },
      { id: 'toString', type: 'uml.Association', from: 'constructor', to: '__proto__' }, { id: 'y', type: 'uml.Association', from: ['b'], to: 'a' }],
    views: [{ id: 'v', diagram: 'uml.class', nodeIds: ['a', 'b', 'constructor'] }],
    stories: [{ id: 's', title: 'S', steps: [null, { view: 'v', select: '__proto__', highlight: ['toString', 'x', 'y', 'hasOwnProperty', 7, null], caption: 'c' }] }] };
  const r = apply(m, [{ op: 'hide', id: 'b', view: 'v' }]);
  assert.deepEqual(r.stories[0].steps[1], { view: 'v', highlight: ['y', 'hasOwnProperty', 7, null], caption: 'c' }); // '__proto__' to b, 'toString' to it, 'x' to b: gone
  assert.equal(Object.getPrototypeOf(r.stories[0].steps[1]), Object.prototype);
  assert.doesNotThrow(() => validate(r)); assert.doesNotThrow(() => validate(m));
  const left = structuredClone(m); left.views[0].nodeIds = ['a', 'constructor'];
  assert.ok(validate(left).some(p => p.path === 'stories[0].steps[1].select' && /no line of view "v": its end "b"/.test(p.message)));
});

test('audit 37: hide takes a view\'s own line to a line that leaves with the card, whatever order the view lists them in', () => {
  const C = id => ({ id, type: 'uml.Class', label: id }), K = (id, to) => ({ id, type: 'uml.CommentLink', from: 'N', to });
  const m = { schemaVersion: 2, nodes: [C('A'), C('B'), C('C')],
    edges: [{ id: 'L1', type: 'uml.Association', from: 'A', to: 'B' }, { id: 'L2', type: 'uml.Association', from: 'B', to: 'C' }],
    views: [{ id: 'v', diagram: 'uml.class', nodeIds: ['A', 'B', 'N', 'C'], nodes: [{ id: 'N', type: 'uml.Comment', label: 'note' }], edges: [K('n2', 'n1'), K('n1', 'L1'), K('n3', 'L2'), 'L1', 'L2'] }],
    stories: [{ id: 's', title: 'S', steps: [{ view: 'v', highlight: ['n1', 'n2', 'n3', 'L2'], caption: 'c' }] }] };
  assert.deepEqual(errors(m), []);
  for (const flip of [false, true]) { const x = structuredClone(m); if (flip) x.views[0].edges.reverse();
    const r = run(x, [{ op: 'hide', id: 'A', view: 'v' }]);
    assert.deepEqual(r.views[0].edges.map(y => typeof y === 'string' ? y : y.id).sort(), ['L2', 'n3'], `listed ${flip ? 'last' : 'first'}: n1, to L1, and n2, to n1, go with L1`);
    assert.deepEqual(r.stories[0].steps[0].highlight, ['n3', 'L2']);
    assert.deepEqual(errors(r), []);
    // a delete of one of them later in the transaction finds it gone (audit 32)
    assert.doesNotThrow(() => run(x, [{ op: 'hide', id: 'A', view: 'v' }, { op: 'delete', id: 'n2' }])); }
  // a map view (the audit's repro): the note line listed before the line it ends on goes with it
  const mv = { version: 1, nodes: [{ id: 'A', label: 'A' }, { id: 'B', label: 'B' }, { id: 'N', label: 'note' }], edges: [{ id: 'L1', from: 'A', to: 'B' }],
    views: [{ id: 'v', nodeIds: ['A', 'B', 'N'], edges: [{ id: 'n1', from: 'N', to: 'L1' }, 'L1'] }] };
  for (const flip of [false, true]) { const x = structuredClone(mv); if (flip) x.views[0].edges.reverse();
    const r = run(x, [{ op: 'hide', id: 'A', view: 'v' }]); assert.deepEqual(r.views[0].edges, []); assert.deepEqual(errors(r), []); }
  // a typed class view: its own comment link to the association, listed first
  const t = { schemaVersion: 2, nodes: [{ id: 'a', type: 'uml.Class', label: 'Order' }, { id: 'b', type: 'uml.Class', label: 'Line' }],
    edges: [{ id: 'e', type: 'uml.Association', from: 'a', to: 'b' }],
    views: [{ id: 'v', diagram: 'uml.class', nodeIds: ['a', 'b', 'n'], nodes: [{ id: 'n', type: 'uml.Comment', label: 'note' }], edges: [{ id: 'about', type: 'uml.CommentLink', from: 'n', to: 'e' }, 'e'] }] };
  assert.deepEqual(run(t, [{ op: 'hide', id: 'b', view: 'v' }]).views[0].edges, []);
  // hostile: a view's own line with no id, ends that are no text, a ring of lines to lines, ids named for Object's keys
  const h = { version: 1, nodes: [{ id: 'A', label: 'A' }, { id: 'B', label: 'B' }, { id: 'constructor', label: 'c' }],
    edges: [{ id: '__proto__', from: 'A', to: 'B' }],
    views: [{ id: 'v', nodeIds: ['A', 'B', 'constructor'], edges: [null, 7, { from: 'constructor', to: '__proto__' }, { id: 'r1', from: 'r2', to: '__proto__' }, { id: 'r2', from: 'r1', to: 'constructor' }, { id: 'x', from: {}, to: ['A'] }, '__proto__'] }] };
  const hr = run(h, [{ op: 'hide', id: 'A', view: 'v' }]);
  assert.deepEqual(hr.views[0].edges, [null, 7, { id: 'x', from: {}, to: ['A'] }]);
});

test('audit 37: validate() says a story step names a model line the view\'s edges list leaves out, or a line to a line it does not draw', () => {
  const C = (id, label) => ({ id, type: 'uml.Class', label }), A = (id, from, to) => ({ id, type: 'uml.Association', from, to }), K = (id, to) => ({ id, type: 'uml.CommentLink', from: 'n', to });
  const m = { schemaVersion: 2, nodes: [C('a', 'A'), C('b', 'B'), C('c', 'C'), { id: 'n', type: 'uml.Comment', label: 'note' }],
    edges: [A('ab', 'a', 'b'), A('bc', 'b', 'c'), K('on-ab', 'ab'), K('on-bc', 'bc'), K('ring', 'ring')],
    views: [{ id: 'v', diagram: 'uml.class', nodeIds: ['a', 'b', 'c', 'n'], edges: ['bc', 'on-ab', 'on-bc'] }, { id: 'w', diagram: 'uml.class', nodeIds: ['a', 'b', 'n'] }],
    stories: [{ id: 's', title: 'S', steps: [{ view: 'v', select: 'ab', caption: '1' }, { view: 'v', highlight: ['bc', 'on-ab', 'on-bc', 'ring'], caption: '2' },
      { view: 'w', highlight: ['ab', 'on-ab', 'on-bc'], caption: '3' }, { view: 'v', select: { type: 'edge', ids: ['ab'], view: 'v' }, caption: '4' }] }] };
  assert.deepEqual(errors(m).map(p => p.path + ' ' + p.message), [
    'stories[0].steps[0].select "ab" is no line of view "v": the view\'s edges list leaves it out',
    'stories[0].steps[1].highlight[1] "on-ab" is no line of view "v": its end "ab" is no line of the view',
    'stories[0].steps[1].highlight[3] "ring" is no line of view "v": the view\'s edges list leaves it out',
    'stories[0].steps[2].highlight[2] "on-bc" is no line of view "w": its end "bc" is no line of the view',
    'stories[0].steps[3].select "ab" is no line of view "v": the view\'s edges list leaves it out']);
  // a view's own line by that id, or the line listed, is its line
  const own = structuredClone(m); own.views[0].edges.push('ab', 'ring'); own.views[1].nodeIds.push('c');
  assert.deepEqual(errors(own), []);
});

test('hide clears positional edge refs on omitted view.edges, and validate() flags dangling positional step refs', async () => {
  const { validate: validateAll, apply: applyAll } = await import('../lib/umlimator-all.js');
  const m = {
    schemaVersion: 2,
    nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }, { id: 'c', label: 'C' }],
    edges: [
      { from: 'a', to: 'b', label: 'call' },
      { from: 'b', to: 'c', label: 'keep' },
    ],
    views: [
      { id: 'v', nodeIds: ['a', 'b', 'c'], present: { 'a->b#0': { color: 'green' }, 'b->c#0': { color: 'amber' } } },
      { id: 'w', nodeIds: ['a', 'b', 'c'], present: { 'a->b#0': { color: 'slate' } } },
    ],
    stories: [{
      id: 's',
      title: 'S',
      steps: [
        { view: 'v', title: '1', select: 'a->b#0', highlight: ['a->b#0', 'b->c#0'] },
        { view: 'v', title: '2', select: { type: 'edge', ids: ['a->b#0'], view: 'v' }, highlight: [{ type: 'edge', ids: ['a->b#0'], view: 'v' }] },
        { view: 'w', title: '3', select: 'a->b#0', highlight: ['a->b#0'] },
      ],
    }],
  };
  assert.deepEqual(errors(m), []);
  const h = run(m, [{ op: 'hide', id: 'a', view: 'v' }]);
  assert.deepEqual(h.edges, m.edges);
  assert.deepEqual(h.views[0].present, { 'b->c#0': { color: 'amber' } });
  assert.deepEqual(h.views[1].present, { 'a->b#0': { color: 'slate' } });
  assert.deepEqual(h.stories[0].steps, [
    { view: 'v', title: '1', highlight: ['b->c#0'] },
    { view: 'v', title: '2', highlight: [] },
    { view: 'w', title: '3', select: 'a->b#0', highlight: ['a->b#0'] },
  ]);
  assert.deepEqual(validate(h), []);

  // pre-hide model with "a" missing from view "v": validate() rejects dangling positional refs
  const left = structuredClone(m); left.views[0].nodeIds = ['b', 'c'];
  assert.deepEqual(errors(left).map(p => `${p.path} ${p.message}`), [
    'stories[0].steps[0].select "a->b#0" is no line of view "v": its end "a" is not one of the view\'s cards',
    'stories[0].steps[0].highlight[0] "a->b#0" is no line of view "v": its end "a" is not one of the view\'s cards',
    'stories[0].steps[1].select "a->b#0" is no line of view "v": its end "a" is not one of the view\'s cards',
    'stories[0].steps[1].highlight[0] "a->b#0" is no line of view "v": its end "a" is not one of the view\'s cards',
  ]);

  // cascading line-to-line edge (typed comment link to an id-ed association, unnamed positional link)
  const tc = {
    schemaVersion: 2,
    nodes: [{ id: 'a', type: 'uml.Class', label: 'A' }, { id: 'b', type: 'uml.Class', label: 'B' }, { id: 'n', type: 'uml.Comment', label: 'Note' }],
    edges: [{ id: 'e1', type: 'uml.Association', from: 'a', to: 'b' }, { type: 'uml.CommentLink', from: 'n', to: 'e1' }],
    views: [{ id: 'v', diagram: 'uml.class', nodeIds: ['a', 'b', 'n'], present: { 'n->e1#0': { rows: 1 } } }],
    stories: [{ id: 's', title: 'S', steps: [{ view: 'v', select: 'n->e1#0', highlight: ['n->e1#0'] }] }],
  };
  const th = applyAll(tc, { op: 'hide', id: 'a', view: 'v' });
  assert.deepEqual(th.views[0].present, {});
  assert.deepEqual(th.stories[0].steps, [{ view: 'v', highlight: [] }]);
  const tLeft = structuredClone(tc); tLeft.views[0].nodeIds = ['b', 'n'];
  assert.deepEqual(errors(tLeft).filter(p => p.path.startsWith('stories')).map(p => `${p.path} ${p.message}`), [
    'stories[0].steps[0].select "n->e1#0" is no line of view "v": its end "e1" is no line of the view',
    'stories[0].steps[0].highlight[0] "n->e1#0" is no line of view "v": its end "e1" is no line of the view',
  ]);
  assert.deepEqual(validateAll(tLeft).filter(p => p.path.startsWith('stories')).map(p => `${p.level} ${p.path}`), [
    'error stories[0].steps[0].select',
    'error stories[0].steps[0].highlight[0]',
  ]);

  // nonexistent positional name still warns; inline un-ided edge whose endpoint card is not in view errors
  const wModel = {
    nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }, { id: 'c', label: 'C' }],
    edges: [],
    views: [{ id: 'v', nodeIds: ['b', 'c'], edges: [{ from: 'a', to: 'b' }] }],
    stories: [{ id: 's', title: 'S', steps: [{ view: 'v', select: 'b->c#0', highlight: ['a->b#0'] }] }],
  };
  assert.deepEqual(validate(wModel).filter(p => p.path.startsWith('stories')).map(p => `${p.level} ${p.path}`), [
    'warning stories[0].steps[0].select',
    'error stories[0].steps[0].highlight[0]',
  ]);

  // typed view omitting edges with an un-ided untyped edge it does not draw: validate() errors rather than returning []
  const tv = {
    schemaVersion: 2,
    nodes: [{ id: 'a', type: 'uml.Class', label: 'A' }, { id: 'b', type: 'uml.Class', label: 'B' }],
    edges: [{ from: 'a', to: 'b' }],
    views: [{ id: 'v', diagram: 'uml.class', nodeIds: ['a', 'b'] }],
    stories: [{ id: 's', title: 'S', steps: [{ view: 'v', select: 'a->b#0' }] }],
  };
  assert.ok(validateAll(tv).some(p => p.level === 'error' && p.path === 'stories[0].steps[0].select' && /does not draw it/.test(p.message)));

  // hostile: node sharing a positional-looking id stays in nodeIds/layout/tour/camera, and a self-cycle on a->b#0 terminates
  const hostile = {
    nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }, { id: 'a->b#0', label: 'Node' }],
    edges: [null, { from: {}, to: 'a' }, { from: 'a', to: 'b' }, { from: 'a->b#0', to: 'a->b#0' }],
    views: [{ id: 'v', nodeIds: ['a', 'b', 'a->b#0'], layout: { 'a->b#0': [0, 0] }, tour: ['a->b#0'], present: { 'a->b#0': { color: 'green' } } }],
    stories: [{ id: 's', title: 'S', steps: [{ view: 'v', select: 'a->b#0', tour: ['a->b#0'], camera: { card: 'a->b#0' } }] }],
  };
  const hr = run(hostile, [{ op: 'hide', id: 'a', view: 'v' }]);
  assert.deepEqual(hr.views[0].nodeIds, ['b', 'a->b#0']);
  assert.deepEqual(hr.views[0].layout, { 'a->b#0': [0, 0] });
  assert.deepEqual(hr.views[0].present, {});
  assert.deepEqual(hr.stories[0].steps[0], { view: 'v', tour: ['a->b#0'], camera: { card: 'a->b#0' } });
});

test('references(), delete and hide walk stories[].chapters[].steps[] including Ref objects and positional edge names', async () => {
  const { apply: applyAll, validate: validateAll, references: refsAll } = await import('../lib/umlimator-all.js');
  const mkMap = () => ({
    nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }, { id: 'c', label: 'C' }],
    edges: [
      { id: 'e1', from: 'a', to: 'b', label: 'first' },
      { from: 'a', to: 'b', label: 'second' },
      { from: 'a', to: 'b', label: 'third' },
      { from: 'b', to: 'c', label: 'link' },
    ],
    views: [{ id: 'v1', title: 'V1', nodeIds: ['a', 'b', 'c'] }],
    stories: [{
      id: 's1',
      title: 'Main',
      steps: [{ view: 'v1', select: 'a->b#1', tour: ['a', 'c'], camera: { card: 'c' } }],
      chapters: [{
        id: 'ch1',
        title: 'Branch',
        at: 0,
        steps: [
          { view: 'v1', select: 'a->b#1', highlight: ['b->c#0', { type: 'edge', ids: ['a->b#1', 'b->c#0'] }], tour: ['a', 'c'], camera: { card: 'c' } },
          { view: 'v1', select: 'c', highlight: [{ type: 'node', id: 'c' }, { type: 'edge', ids: ['a->b#1'] }, 'b'] },
        ],
      }],
    }],
  });

  for (const [ap, val, rf] of [[apply, validate, references], [applyAll, validateAll, refsAll]]) {
    const m = mkMap();
    assert.deepEqual(val(m), []);
    const cPaths = rf(m, 'c').map(r => r.path.join('.'));
    assert.ok(cPaths.includes('stories.0.chapters.0.steps.0.tour.1'), cPaths.join(', '));
    assert.ok(cPaths.includes('stories.0.chapters.0.steps.0.camera'), cPaths.join(', '));
    assert.ok(cPaths.includes('stories.0.chapters.0.steps.1.select'), cPaths.join(', '));
    assert.ok(cPaths.includes('stories.0.chapters.0.steps.1.highlight.0'), cPaths.join(', '));

    const delC = ap(m, { op: 'delete', id: 'c' });
    assert.deepEqual(val(delC), []);
    assert.deepEqual(delC.stories[0].chapters[0].steps[0], { view: 'v1', select: 'a->b#1', highlight: [], tour: ['a'] });
    assert.deepEqual(delC.stories[0].chapters[0].steps[1], { view: 'v1', highlight: [{ type: 'edge', ids: ['a->b#1'] }, 'b'] });

    const hideC = ap(m, { op: 'hide', id: 'c', view: 'v1' });
    assert.deepEqual(val(hideC), []);
    assert.deepEqual(hideC.stories[0].chapters[0].steps[0], { view: 'v1', select: 'a->b#1', highlight: [], tour: ['a'] });
    assert.deepEqual(hideC.stories[0].chapters[0].steps[1], { view: 'v1', highlight: [{ type: 'edge', ids: ['a->b#1'] }, 'b'] });

    const delE1 = ap(m, { op: 'delete', id: 'e1' });
    assert.deepEqual(val(delE1), []);
    assert.equal(delE1.stories[0].steps[0].select, 'a->b#0');
    assert.equal(delE1.stories[0].chapters[0].steps[0].select, 'a->b#0');
    assert.deepEqual(delE1.stories[0].chapters[0].steps[0].highlight[1].ids, ['a->b#0', 'b->c#0']);
    assert.deepEqual(delE1.stories[0].chapters[0].steps[1].highlight[1].ids, ['a->b#0']);
  }

  const typed = {
    schemaVersion: 2,
    nodes: [{ id: 'a', type: 'uml.Class', label: 'A' }, { id: 'b', type: 'uml.Class', label: 'B' }, { id: 'c', type: 'uml.Class', label: 'C' }],
    edges: [{ id: 'e1', type: 'uml.Association', from: 'a', to: 'b' }, { id: 'e2', type: 'uml.Association', from: 'b', to: 'c' }],
    views: [{ id: 'v1', diagram: 'uml.class', title: 'V1', nodeIds: ['a', 'b', 'c'] }],
    stories: [{
      id: 's1',
      steps: [{ view: 'v1', select: 'a', tour: ['a', 'b'] }],
      chapters: [{ id: 'ch1', at: 0, steps: [{ view: 'v1', select: 'c', highlight: [{ type: 'edge', ids: ['e1', 'e2'] }, { type: 'node', id: 'a' }], camera: { card: 'c' } }] }],
    }],
  };
  assert.deepEqual(validateAll(typed), []);
  const th = applyAll(typed, { op: 'hide', id: 'c', view: 'v1' });
  assert.deepEqual(validateAll(th), []);
  assert.deepEqual(th.stories[0].chapters[0].steps[0], { view: 'v1', highlight: [{ type: 'node', id: 'a' }] });
});

test('audit 88 [0]: references(), delete, and hide clean up container and badge StoryRefs and emptied containers across map and typed views', async () => {
  const { apply: applyAll, references: referencesAll, validate: validateAll } = await import('../lib/umlimator-all.js');
  const errs = (m, v = validateAll) => v(m).filter(p => p.level === 'error');

  // 1. Typed uml.package: direct delete/hide of package clears container & badge refs across steps, chapters, and view tours
  const mPkg = {
    schemaVersion: 2, title: 't',
    nodes: [
      { id: 'pkg', label: 'P', what: 'w', type: 'uml.Package' },
      { id: 'c1', label: 'C1', what: 'w', type: 'uml.Class', parent: 'pkg' },
      { id: 'c2', label: 'C2', what: 'w', type: 'uml.Class' },
    ],
    edges: [],
    views: [
      { id: 'v1', title: 'V1', diagram: 'uml.package', nodeIds: ['pkg', 'c1', 'c2'], tour: [{ type: 'container', id: 'pkg' }, { type: 'badge', container: 'pkg' }, 'c2'] },
      { id: 'v2', title: 'V2', diagram: 'uml.package', nodeIds: ['pkg', 'c1', 'c2'], tour: [{ type: 'container', id: 'pkg' }] },
    ],
    stories: [{
      id: 's1', title: 'S1',
      steps: [
        { view: 'v1', highlight: [{ type: 'container', id: 'pkg' }, { type: 'badge', container: 'pkg' }, 'c2'], tour: ['pkg', 'c2'], select: { type: 'badge', container: 'pkg' }, camera: { card: { type: 'container', id: 'pkg' } } },
        { view: 'v2', highlight: [{ type: 'container', id: 'pkg' }, { type: 'badge', container: 'pkg' }] },
      ],
      chapters: [{
        id: 'ch1', title: 'Ch1',
        steps: [
          { view: 'v1', highlight: [{ type: 'badge', container: 'pkg' }, 'pkg'], select: { type: 'container', id: 'pkg' }, camera: { card: { type: 'badge', container: 'pkg' } } },
        ],
      }],
    }],
  };
  assert.deepEqual(errs(mPkg), []);
  const pkgRefs = referencesAll(mPkg, 'pkg');
  assert.equal(pkgRefs.some(r => JSON.stringify(r.path) === JSON.stringify(['stories', 0, 'steps', 0, 'highlight', 0])), true);
  assert.equal(pkgRefs.some(r => JSON.stringify(r.path) === JSON.stringify(['stories', 0, 'steps', 0, 'select'])), true);
  assert.equal(pkgRefs.some(r => JSON.stringify(r.path) === JSON.stringify(['stories', 0, 'steps', 0, 'camera'])), true);
  assert.equal(pkgRefs.some(r => JSON.stringify(r.path) === JSON.stringify(['stories', 0, 'chapters', 0, 'steps', 0, 'highlight', 0])), true);
  assert.equal(pkgRefs.some(r => JSON.stringify(r.path) === JSON.stringify(['stories', 0, 'chapters', 0, 'steps', 0, 'camera'])), true);

  const afterDelPkg = applyAll(mPkg, { op: 'delete', id: 'pkg' });
  assert.deepEqual(errs(afterDelPkg), []);
  assert.deepEqual(afterDelPkg.views[0].tour, ['c2']);
  assert.deepEqual(afterDelPkg.stories[0].steps[0], { view: 'v1', highlight: ['c2'], tour: ['c2'] });

  // Emptying pkg by hiding c1 in v1 ONLY: pkg stops being a container box in v1, so container/badge refs clear in v1,
  // while bare card ref 'pkg' in chapter stays valid and v2 remains untouched!
  const afterHideC1V1 = applyAll(mPkg, { op: 'hide', id: 'c1', view: 'v1' });
  assert.deepEqual(errs(afterHideC1V1), []);
  assert.deepEqual(afterHideC1V1.views[0].tour, ['c2']);
  assert.deepEqual(afterHideC1V1.views[1].tour, [{ type: 'container', id: 'pkg' }]);
  assert.deepEqual(afterHideC1V1.stories[0].steps[0], { view: 'v1', highlight: ['c2'], tour: ['pkg', 'c2'] });
  assert.deepEqual(afterHideC1V1.stories[0].steps[1], { view: 'v2', highlight: [{ type: 'container', id: 'pkg' }, { type: 'badge', container: 'pkg' }] });
  assert.deepEqual(afterHideC1V1.stories[0].chapters[0].steps[0], { view: 'v1', highlight: ['pkg'] });

  // Emptying pkg by reparenting c1 out of pkg also cleans container/badge refs across steps & chapters
  const afterReparent = applyAll(mPkg, { op: 'reparent', id: 'c1', parent: null });
  assert.deepEqual(errs(afterReparent), []);
  assert.deepEqual(afterReparent.stories[0].steps[0], { view: 'v1', highlight: ['c2'], tour: ['pkg', 'c2'] });
  assert.deepEqual(afterReparent.stories[0].chapters[0].steps[0], { view: 'v1', highlight: ['pkg'] });

  // 2. Map view nested containers: hiding/deleting the sole held card empties inner AND outer boxes
  const mMap = {
    schemaVersion: 2, title: 't',
    nodes: [{ id: 'a', label: 'A', what: 'w' }, { id: 'b', label: 'B', what: 'w' }],
    edges: [],
    views: [{
      id: 'v1', title: 'V1', nodeIds: ['a', 'b'],
      containers: [
        { id: 'outer', label: 'Outer' },
        { id: 'inner', label: 'Inner', parent: 'outer', nodeIds: ['a'] },
      ],
      tour: ['outer', 'inner', 'b'],
    }],
    stories: [{
      id: 's1', title: 'S1',
      steps: [{ view: 'v1', highlight: [{ type: 'container', id: 'outer' }, { type: 'badge', container: 'inner' }, 'b'], camera: { card: { type: 'container', id: 'inner' } } }],
      chapters: [{ id: 'c1', title: 'C', steps: [{ view: 'v1', select: { type: 'container', id: 'outer' } }] }],
    }],
  };
  assert.deepEqual(errs(mMap, validate), []);
  assert.equal(references(mMap, 'inner').some(r => r.path[0] === 'stories'), true);
  for (const cmd of [{ op: 'delete', id: 'a' }, { op: 'hide', id: 'a', view: 'v1' }]) {
    const out = apply(mMap, cmd);
    assert.deepEqual(errs(out, validate), []);
    assert.deepEqual(out.views[0].tour, ['b']);
    assert.deepEqual(out.stories[0].steps[0], { view: 'v1', highlight: ['b'] });
    assert.deepEqual(out.stories[0].chapters[0].steps[0], { view: 'v1' });
  }

  // 3. uml.state-machine uml.Region (member of comp): deleting r1 collapses 2 regions down to 1 (removing r1 and r2 boxes), and hiding s1 stays valid
  const mState = {
    schemaVersion: 2, title: 't',
    nodes: [
      { id: 'comp', label: 'Comp', what: 'w', type: 'uml.State', members: [
        { id: 'r1', label: 'R1', type: 'uml.Region' },
        { id: 'r2', label: 'R2', type: 'uml.Region' },
      ] },
      { id: 's1', label: 'S1', what: 'w', type: 'uml.State', parent: 'r1' },
      { id: 's2', label: 'S2', what: 'w', type: 'uml.State', parent: 'r2' },
    ],
    edges: [],
    views: [{ id: 'v1', title: 'V1', diagram: 'uml.state-machine', nodeIds: ['comp', 's1', 's2'] }],
    stories: [{ id: 'st', title: 'St', steps: [{ view: 'v1', highlight: [{ type: 'container', id: 'r1' }, { type: 'badge', container: 'r2' }, 's2'] }] }],
  };
  assert.deepEqual(errs(mState), []);
  assert.equal(referencesAll(mState, 'r1').some(r => JSON.stringify(r.path) === JSON.stringify(['stories', 0, 'steps', 0, 'highlight', 0])), true);
  const afterDelR1 = applyAll(mState, { op: 'delete', id: 'r1' });
  assert.deepEqual(errs(afterDelR1), []);
  assert.deepEqual(afterDelR1.stories[0].steps[0], { view: 'v1', highlight: ['s2'] });
  const afterHideS1 = applyAll(mState, { op: 'hide', id: 's1', view: 'v1' });
  assert.deepEqual(errs(afterHideS1), []);

  // 4. uml.composite-structure boxIds cleanup (no T.boxes hook on CS_TYPE)
  const mCs = {
    schemaVersion: 2, title: 't',
    nodes: [
      { id: 'sys', label: 'Sys', what: 'w', type: 'uml.Class', members: [{ id: 'p1', label: 'p1', type: 'uml.Property' }] },
      { id: 'collab', label: 'Collab', what: 'w', type: 'uml.Collaboration', members: [{ id: 'r1', label: 'r1', type: 'uml.Property' }] },
    ],
    edges: [],
    views: [{ id: 'v1', title: 'V1', diagram: 'uml.composite-structure', subject: 'sys', nodeIds: ['sys', 'collab'] }],
    stories: [{ id: 'st', title: 'St', steps: [{ view: 'v1', highlight: [{ type: 'container', id: 'collab' }, { type: 'badge', container: 'sys' }] }] }],
  };
  assert.deepEqual(errs(mCs), []);
  const afterHideCollab = applyAll(mCs, { op: 'hide', id: 'collab', view: 'v1' });
  assert.deepEqual(errs(afterHideCollab), []);
  assert.deepEqual(afterHideCollab.stories[0].steps[0], { view: 'v1', highlight: [{ type: 'badge', container: 'sys' }] });
  const afterDelP1 = applyAll(mCs, { op: 'delete', id: 'p1' });
  assert.deepEqual(errs(afterDelP1), []);
  assert.deepEqual(afterDelP1.stories[0].steps[0], { view: 'v1', highlight: [{ type: 'container', id: 'collab' }] });
  const afterDelRole = applyAll(mCs, { op: 'delete', id: 'r1' });
  assert.deepEqual(errs(afterDelRole), []);
  assert.deepEqual(afterDelRole.stories[0].steps[0], { view: 'v1', highlight: [{ type: 'badge', container: 'sys' }] });

  // 5. Hostile id/ref shapes (prototype names and throwing toString) do not throw
  const mHostile = {
    schemaVersion: 2, title: 't',
    nodes: [{ id: '__proto__', label: 'P', what: 'w', type: 'uml.Package' }, { id: 'c1', label: 'C', what: 'w', type: 'uml.Class', parent: '__proto__' }],
    edges: [],
    views: [{ id: 'v1', title: 'V', diagram: 'uml.package', nodeIds: ['__proto__', 'c1'] }],
    stories: [{ id: 's', title: 'S', steps: [{ view: 'v1', highlight: [{ type: 'container', id: '__proto__' }, { type: 'badge', container: { toString() { throw new Error('boom'); } } }] }] }],
  };
  assert.doesNotThrow(() => referencesAll(mHostile, '__proto__'));
  assert.doesNotThrow(() => applyAll(mHostile, { op: 'delete', id: '__proto__' }));
});

test('audit 89 [0]: add, reparent, move and set that make a card a drawn box turn its node and badge StoryRefs into its box\'s and drop its chip Refs', async () => {
  const { apply: applyAll, validate: validateAll } = await import('../lib/umlimator-all.js');
  const errs = m => validateAll(m).filter(p => p.level === 'error');
  const cardRefs = id => [{ type: 'badge', node: id, index: 0 }, { type: 'chip', node: id, index: 0 }, id];
  const boxRefs = id => [{ type: 'badge', container: id, index: 0 }, id];
  // 1. uml.package: P, a leaf card, becomes a box by add (model and in 'view') and by reparent; v2, where P stays a card, keeps its Refs
  const pkg = {
    schemaVersion: 2, title: 't',
    nodes: [
      { id: 'P', type: 'uml.Package', label: 'Pkg', badges: ['v1'], verbs: [{ label: 'call' }] },
      { id: 'C1', type: 'uml.Class', label: 'C1' },
      { id: 'C2', type: 'uml.Class', label: 'C2' },
    ],
    edges: [{ id: 'e1', type: 'uml.Dependency', from: 'P', to: 'C2' }],
    views: [
      { id: 'v1', diagram: 'uml.package', title: 'Main', nodeIds: ['P', 'C1', 'C2'] },
      { id: 'v2', diagram: 'uml.package', title: 'Other', nodeIds: ['P', 'C2'] },
    ],
    stories: [{
      id: 's1', title: 'Walk',
      steps: [
        { view: 'v1', select: { type: 'node', id: 'P', view: 'v1' }, highlight: cardRefs('P') },
        { view: 'v1', select: { type: 'badge', node: 'P', index: 0 } },
        { view: 'v1', select: { type: 'chip', node: 'P', index: 0 }, highlight: [{ type: 'node', id: 'C2' }] },
        { view: 'v2', select: { type: 'node', id: 'P' }, highlight: cardRefs('P') },
      ],
      chapters: [{ id: 'ch', title: 'Ch', at: 0, steps: [{ view: 'v1', highlight: [{ type: 'node', id: 'P' }] }] }],
    }],
  };
  assert.deepEqual(errs(pkg), []);
  for (const cmd of [
    { op: 'add', view: 'v1', element: { id: 'Cn', type: 'uml.Class', label: 'New', parent: 'P' } },
    { op: 'add', in: 'view', view: 'v1', element: { id: 'Cn', type: 'uml.Class', label: 'New', parent: 'P' } },
    { op: 'reparent', id: 'C1', parent: 'P' },
    [{ op: 'add', element: { id: 'Cn', type: 'uml.Class', label: 'New', parent: 'P' } }, { op: 'set', view: 'v1', path: 'nodeIds', value: ['P', 'C1', 'C2', 'Cn'] }],
  ]) {
    const out = applyAll(pkg, cmd), at = JSON.stringify(cmd);
    assert.deepEqual(errs(out), [], at);
    assert.deepEqual(out.stories[0].steps, [
      { view: 'v1', select: { type: 'container', id: 'P', view: 'v1' }, highlight: boxRefs('P') },
      { view: 'v1', select: { type: 'badge', container: 'P', index: 0 } },
      { view: 'v1', highlight: [{ type: 'node', id: 'C2' }] },
      { view: 'v2', select: { type: 'node', id: 'P' }, highlight: cardRefs('P') },
    ], at);
    assert.deepEqual(out.stories[0].chapters[0].steps[0], { view: 'v1', highlight: [{ type: 'container', id: 'P' }] }, at);
  }
  // 2. reparent from one package to another: the one it leaves empties (its box Refs go), the one it joins turns into a box
  const two = {
    schemaVersion: 2, title: 't',
    nodes: [{ id: 'P0', type: 'uml.Package', label: 'P0' }, { id: 'P1', type: 'uml.Package', label: 'P1', badges: ['b'] },
      { id: 'C1', type: 'uml.Class', label: 'C1', parent: 'P0' }],
    edges: [],
    views: [{ id: 'v1', diagram: 'uml.package', title: 'V', nodeIds: ['P0', 'P1', 'C1'] }],
    stories: [{ id: 's', title: 'S', steps: [{ view: 'v1', select: { type: 'node', id: 'P1' }, highlight: [{ type: 'container', id: 'P0' }, ...cardRefs('P1')] }] }],
  };
  assert.deepEqual(errs(two), []);
  const moved = applyAll(two, { op: 'reparent', id: 'C1', parent: 'P1' });
  assert.deepEqual(errs(moved), []);
  assert.deepEqual(moved.stories[0].steps[0], { view: 'v1', select: { type: 'container', id: 'P1' }, highlight: boxRefs('P1') });
  // 3. uml.deployment: a device a node Ref selects becomes a box
  const dep = {
    schemaVersion: 2, title: 't',
    nodes: [{ id: 'D', type: 'uml.Device', label: 'Server' }, { id: 'A1', type: 'uml.Artifact', label: 'app.jar' }],
    edges: [],
    views: [{ id: 'v1', diagram: 'uml.deployment', title: 'Dep', nodeIds: ['D', 'A1'], tour: [{ type: 'node', id: 'D' }, 'A1'] }],
    stories: [{ id: 's1', title: 'S', steps: [{ view: 'v1', select: { type: 'node', id: 'D' } }] }],
  };
  assert.deepEqual(errs(dep), []);
  const dOut = applyAll(dep, { op: 'reparent', id: 'A1', parent: 'D' });
  assert.deepEqual(errs(dOut), []);
  assert.deepEqual(dOut.stories[0].steps[0], { view: 'v1', select: { type: 'container', id: 'D' } });
  assert.deepEqual(dOut.views[0].tour, [{ type: 'container', id: 'D' }, 'A1']);
  // 4. uml.composite-structure: a collaboration with no roles gains one by add with owner, or by move to a new owner
  const cs = {
    schemaVersion: 2, title: 't',
    nodes: [
      { id: 'sys', label: 'Sys', type: 'uml.Class', members: [{ id: 'p1', label: 'p1', type: 'uml.Property' }] },
      { id: 'collab', label: 'Collab', type: 'uml.Collaboration', members: [{ id: 'r1', label: 'r1', type: 'uml.Property' }] },
      { id: 'collab2', label: 'Collab2', type: 'uml.Collaboration', badges: ['x'], verbs: [{ label: 'go' }] },
    ],
    edges: [],
    views: [{ id: 'v1', title: 'V1', diagram: 'uml.composite-structure', subject: 'sys', nodeIds: ['sys', 'collab', 'collab2'] }],
    stories: [{ id: 's', title: 'S', steps: [{ view: 'v1', select: { type: 'node', id: 'collab2' }, highlight: cardRefs('collab2') }] }],
  };
  assert.deepEqual(errs(cs), []);
  for (const cmd of [{ op: 'add', owner: 'collab2', element: { id: 'r2', label: 'r2', type: 'uml.Property' } }, { op: 'move', id: 'r1', owner: 'collab2', index: 0 }]) {
    const out = applyAll(cs, cmd);
    assert.deepEqual(errs(out), [], cmd.op);
    assert.deepEqual(out.stories[0].steps[0], { view: 'v1', select: { type: 'container', id: 'collab2' }, highlight: boxRefs('collab2') }, cmd.op);
  }
  // 5. a command that makes no box leaves every Ref as it was
  const same = applyAll(pkg, { op: 'add', view: 'v1', element: { id: 'Cn', type: 'uml.Class', label: 'New' } });
  assert.deepEqual(same.stories, pkg.stories);
});
