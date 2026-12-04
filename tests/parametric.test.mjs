// SysML's parametric diagram, sysml.parametric (work package M3.5, notes/milestone-3.md §9, §13): the type's definition,
// 19-parametric.json drawn in its frame through M3.1's projection, every parameter on its constraint property's border, a
// constraint block subject's parameters on its frame, a constraint property's rounded corners and expression, names, reading
// order, the legend, describe(), each rule of §9 passing and failing, the editing hooks on the projection mapped back to
// SysML's types (a binding drawn from the canvas carries ends.to.part), a 30-step session saved and reopened, the PDF's
// words, rows and line text, and the common edits' time. tests/parametric.html draws it in a browser and edits it by pointer
// and keyboard. Imports src/ to reach the internals; lib/umlimator-all.js holds the same code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { diagramOf } from '../src/core/registry.js';
import { apply } from '../src/core/apply.js';
import { history } from '../src/core/history.js';
import '../src/map/typed.js';
import { layout, check } from '../src/map/api.js';
import { mapContext } from '../src/map/context.js';
import { validate } from '../src/map/validate.js';
import { describe } from '../src/map/insight.js';
import { tablesOf } from '../src/page/print.js';
import { textW } from '../src/core/text.js';
import { SYS_PAR_GEO } from '../src/sysml/parametric.js';

const M19 = JSON.parse(readFileSync(new URL('sysml-targets.json', import.meta.url)))['19-parametric'];
const T = diagramOf({ diagram: 'sysml.parametric' }), VID = 'range-analysis', V = M19.views[0];
const node = (m, id) => m.nodes.find(n => n.id === id), mem = (m, id) => m.nodes.flatMap(n => n.members || []).find(x => x.id === id);
const withDir = (m, direction) => { const c = structuredClone(m); c.views[0].direction = direction; return c; };
const errors = m => validate(m).filter(p => p.level === 'error');
const run = (m, r) => apply(m, Array.isArray(r) ? r : r.commands);
const ownerOf = (g, id) => g.byId[id] || g.families.find(f => f.id === id);
const onBorder = (g, n) => { const o = ownerOf(g, n.owner), cx = n.x + n.w / 2, cy = n.y + n.h / 2;
  return { L: Math.abs(cx - o.x), R: Math.abs(cx - o.x - o.w), T: Math.abs(cy - o.y), B: Math.abs(cy - o.y - o.h) }[n.side] < .01; };
const bind = (id, from, to, ends) => ({ id, type: 'sysml.BindingConnector', from, to, ...(ends ? { props: { ends } } : {}) });
// 19 with a constraint block built from others (§9): RangeModel's own parameters on its frame, bound through its constraint
// properties u and r, and a constraint block with parameters only (still a frame)
function nested() {
  const m = structuredClone(M19), p = (id, t) => ({ id: `range-model.${id}`, type: 'sysml.ConstraintParameter', label: id, props: { valueType: t } });
  m.nodes.push({ id: 'range-model', type: 'sysml.ConstraintBlock', label: 'RangeModel', members: [p('capacity', 'Energy'), p('share', 'Real'), p('range', 'Distance'), p('consumption', 'EnergyPerDistance'),
    { id: 'range-model.u', type: 'sysml.ConstraintProperty', label: 'u', props: { valueType: 'UsableEnergy' } }, { id: 'range-model.r', type: 'sysml.ConstraintProperty', label: 'r', props: { valueType: 'RangeEquation' } }] });
  m.edges.push(bind('n-capacity', 'range-model.capacity', 'usable-energy.capacity', { to: { part: 'range-model.u' } }), bind('n-share', 'range-model.share', 'usable-energy.share', { to: { part: 'range-model.u' } }),
    bind('n-usable', 'usable-energy.usable', 'range-equation.energy', { from: { part: 'range-model.u' }, to: { part: 'range-model.r' } }),
    bind('n-range', 'range-model.range', 'range-equation.range', { to: { part: 'range-model.r' } }), bind('n-consumption', 'range-model.consumption', 'range-equation.consumption', { to: { part: 'range-model.r' } }));
  m.views.push({ id: 'model', diagram: 'sysml.parametric', title: 'Range model', subject: 'range-model', nodeIds: ['range-model'] },
    { id: 'bare', diagram: 'sysml.parametric', subject: 'range-equation', nodeIds: ['range-equation'] });
  return m;
}
const NEST = nested();

test('the definition: sysml.parametric with its palette, two lines, its properties, the cascade on a constraint property, its hooks', () => {
  assert.equal(T.name, 'sysml.parametric');
  assert.deepEqual(T.elements.map(e => [e.type, e.label]), [['sysml.ConstraintProperty', 'Constraint property'], ['sysml.ValueProperty', 'Value property'], ['uml.Comment', 'Comment']]);
  assert.deepEqual(T.lines.map(e => [e.type, e.label]), [['sysml.BindingConnector', 'Binding'], ['uml.CommentLink', 'Comment link']]);
  assert.deepEqual(T.props['sysml.ConstraintProperty'].map(f => f.key), ['valueType', 'multiplicity', 'stereotypes']);
  assert.deepEqual(T.props['sysml.ConstraintBlock'].map(f => f.key), ['constraint', 'stereotypes']);
  assert.deepEqual(T.refs, { 'sysml.BindingConnector': { 'props.ends.from.part': 'cascade', 'props.ends.to.part': 'cascade' } });
  assert.equal(T.layout.rank, false);
  for (const k of ['layout', 'validate', 'describe', 'word', 'rows', 'text']) assert.equal(typeof T[k], 'function', k);
  assert.equal(typeof T.owners, 'function', 'owners');
  assert.deepEqual(Object.keys(T.edits).sort(), ['add', 'connect', 'field', 'member', 'moveTo', 'owner', 'remove', 'rename']);
  assert.deepEqual(Object.keys(T.rules), ['subject-kind', 'binding-ends', 'binding-parameter', 'binding-types', 'parameter-bound', 'connector-drawn', 'present-values', 'value-type', 'constraint-type']);
  assert.deepEqual(['sysml.Block', 'sysml.ConstraintBlock', 'sysml.InterfaceBlock'].map(t => T.member.holds({ type: t })), [true, true, false]);
});

test('19-parametric.json draws clean in its frame, right and down: properties inside, every parameter centred on its constraint property\'s border, its name in the frame, validates with no problem', () => {
  assert.deepEqual(validate(M19), []); assert.deepEqual(validate(NEST), []);
  for (const direction of ['right', 'down']) {
    const d = withDir(M19, direction), g = layout(d, VID), F = g.families.find(f => f.id === 'ebike');
    assert.deepEqual(check(d, VID), [], `${direction}: no overlap, no crossing, no line through a node`);
    assert.deepEqual([F.shape, F.title], ['sysml-frame', 'par [Block] CargoBike [Cargo bike range]'], direction);
    node(M19, 'ebike').members.forEach(x => { const b = g.byId[x.id];
      assert.ok(b.x >= F.x && b.y >= F.y && b.x + b.w <= F.x + F.w && b.y + b.h <= F.y + F.h, `${direction}: ${x.id} in the frame`); });
    const ports = g.nodes.filter(n => n.shape === 'port');
    assert.equal(ports.length, 9, direction);
    ports.forEach(n => { assert.equal(g.byId[n.owner].shape, 'sysml-constraint', n.id); assert.ok(onBorder(g, n), `${direction}: ${n.id} on ${n.owner}'s border`);
      const b = n.nameBox; assert.ok(b && b.x >= F.x && b.y >= F.y && b.x + b.w <= F.x + F.w && b.y + b.h <= F.y + F.h, `${direction}: ${n.id}'s name in the frame`); });
    const all = [F, ...g.nodes, ...ports.map(n => n.nameBox)], B = g.bounds;
    assert.ok(all.every(b => b.x >= B.x && b.y >= B.y && b.x + b.w <= B.x + B.w && b.y + b.h <= B.y + B.h), `${direction}: the bounds hold the frame and the names`);
    assert.deepEqual(['usable', 'empty', 'laden'].map(k => g.byId['ebike.' + k].expr), ['{usable = capacity * share}', '{range = energy / consumption}', '{range = energy / consumption}']);
    assert.equal(g.edges.length, 8);
  }
  assert.equal(mem(M19, 'ebike.empty').type, 'sysml.ConstraintProperty', 'the model is not edited');
});

test('a constraint block subject: its parameters on its frame, its constraint properties inside, bindings to the frame\'s parameters drawn; one with parameters only is still a frame', () => {
  for (const direction of ['right', 'down']) {
    const d = withDir(NEST, direction); d.views.unshift(d.views.splice(1, 1)[0]); d.views[0].direction = direction;
    const g = layout(d, 'model'), F = g.families.find(f => f.id === 'range-model');
    // nothing is found, down too: the frame is laid out for its SysML header, so its parameters on its top sit right of it and
    // their lines keep clear of it (audit 76; down, two lines crossed it)
    assert.deepEqual(check(d, 'model'), [], direction);
    assert.deepEqual([F.shape, F.title, F.aria], ['sysml-frame', 'par [ConstraintBlock] RangeModel [Range model]', 'Parametric diagram of constraint block RangeModel: Range model']);
    for (const p of ['capacity', 'share', 'consumption', 'range']) { const n = g.byId['range-model.' + p]; assert.equal(n.owner, 'range-model'); assert.ok(onBorder(g, n), `${direction}: ${p} on the frame`); }
    assert.deepEqual(g.nodes.filter(n => n.shape === 'sysml-constraint').map(n => n.id), ['range-model.u', 'range-model.r']);
    assert.equal(g.nodes.filter(n => n.shape === 'port').length, 4 + 6);
    assert.equal(g.edges.length, 5);
    assert.ok(!g.byId['ebike.empty'], 'only the subject\'s members');
  }
  const b = layout(NEST, 'bare'), F = b.families.find(f => f.id === 'range-equation');
  assert.equal(F.shape, 'sysml-frame'); assert.equal(F.title, 'par [ConstraintBlock] RangeEquation');
  ['range', 'energy', 'consumption'].forEach(p => assert.ok(onBorder(b, b.byId['range-equation.' + p]), p));
});

test('a constraint property\'s shape: rounded corners, its name over its expression, each cut to the box', () => {
  const { markup } = mapContext(M19).buildView(VID);
  assert.match(markup, /<g class="node part constraint" data-id="ebike.empty"[^>]*aria-label="Constraint empty: RangeEquation \{range = energy \/ consumption\}, in CargoBike, 3 parameters">/);
  assert.equal((markup.match(/rx="10" class="n-body"/g) || []).length, 3, 'three constraint properties, rounded');
  // sized by the composite type from its name and its parameters (§17): the example's expressions are cut, whole in the name
  assert.match(markup, /class="c-expr"[^>]*>\{range = energy \/ cons…<\/text>/);
  const long = structuredClone(M19); node(long, 'range-equation').props.constraint = ('range = ' + 'energy / consumption + '.repeat(5)).padEnd(120, 'x').slice(0, 120); // 120 characters
  assert.equal(node(long, 'range-equation').props.constraint.length, 120);
  const g = layout(long, VID), n = g.byId['ebike.empty'], cut = /class="c-expr"[^>]*>([^<]*)<\/text>/.exec(mapContext(long).buildView(VID).markup)[1];
  assert.ok(cut.endsWith('…') && cut.length < 30, cut); assert.equal(n.w, layout(M19, VID).byId['ebike.empty'].w, 'sized by its name, not its expression (§17)');
});

test('names, reading order, legend and describe() (§13)', () => {
  const g = layout(M19, VID), by = g.byId, E = Object.fromEntries(g.edges.map(e => [e.id, e.aria]));
  assert.equal(g.families[0].aria, 'Parametric diagram of block CargoBike: Cargo bike range');
  assert.equal(by['ebike.emptyRange'].aria, 'Value emptyRange: Distance, in CargoBike');
  assert.equal(by['ebike.empty->range-equation.range'].aria, 'Parameter range: Distance of empty');
  assert.equal(E['bind-empty-range'], 'Binding from value emptyRange to parameter range of empty');
  assert.equal(E['bind-usable-empty'], 'Binding from parameter usable of usable to parameter energy of empty');
  assert.equal(layout(NEST, 'model').byId['range-model.range'].aria, 'Parameter range: Distance of RangeModel');
  assert.equal(layout(NEST, 'model').edges.find(e => e.id === 'n-range').aria, 'Binding from parameter range of RangeModel to parameter range of r');
  assert.equal(g.order[0], 'ebike'); assert.deepEqual(g.order.slice(-8), M19.edges.map(e => e.id));
  assert.deepEqual(g.legend.map(s => s.match(/<b>(.*?)<\/b>/)[1]), ['Binding']);
  const said = describe(M19, VID).split('\n');
  assert.equal(said[0], 'Cargo bike range: a parametric diagram of 19 elements and 8 lines.');
  assert.equal(said[1], 'Parametric diagram of block CargoBike: Cargo bike range.');
  assert.equal(said.length, 1 + 19 + 8); assert.equal(said.at(-1), 'Binding from value ladenRange to parameter range of laden.');
  const b = structuredClone(M19); b.views[0].nodeIds.push('range-equation');
  assert.ok(describe(b, VID).split('\n').some(l => l.startsWith('Constraint block RangeEquation')), 'a constraint block\'s card: not "Class"');
});

test('the layout is not edited after layoutTyped: drawn twice from one memo, the same markup', () => {
  const memos = {}, unid = s => s.replace(/\bg\d+-/g, 'g-');
  const first = mapContext(M19, { memos }).buildView(VID), second = mapContext(M19, { memos }).buildView(VID);
  assert.equal(unid(second.markup), unid(first.markup)); assert.equal(unid(mapContext(M19).buildView(VID).markup), unid(first.markup));
  assert.match(first.markup, /class="c-expr"/);
});

/* ---- validators (§9): each rule passes 19 (and the nested model) and fails on a model that breaks it, naming its rule and
   elements, at its level ---- */
// a part's port side as Alt + arrows write it (present.<part>.ports.<port>.side), then misspelled: ignored, so said (audit 48)
const misSide = m => { const v = m.views[0], g = layout(m, v.id);
  for (const p of g.nodes.filter(n => n.shape === 'port' && String(n.id).includes('->'))) for (const by of [[-1, 0], [1, 0]]) { const r = T.edits.moveTo(m, v, p.id, { by, geo: g });
    if (!Array.isArray(r)) continue; let o = v; const path = r[0].path; for (const k of path.slice(0, -1)) o = o[k] ??= {}; o[path.at(-1)] = 'Top'; return; }
  throw new Error('no port to move'); };
const RULE_CASES = {
  'subject-kind': [m => { m.views[0].subject = 'ebike.empty'; }, 'error'],
  'binding-ends': [m => { m.edges.find(e => e.id === 'bind-empty-range').props.ends.to.part = 'ebike.emptyRange'; }, 'error'],
  'binding-parameter': [m => { m.edges.find(e => e.id === 'bind-empty-range').to = 'usable-energy.share'; }, 'error'],
  'binding-types': [m => { m.nodes.push({ id: 'distance', type: 'sysml.ValueType', label: 'Distance' }, { id: 'energy', type: 'sysml.ValueType', label: 'Energy' });
    m.edges.push(bind('mixed', 'ebike.batteryCapacity', 'range-equation.range', { to: { part: 'ebike.empty' } })); }, 'warning'],
  'parameter-bound': [m => { m.edges = m.edges.filter(e => e.id !== 'bind-empty-range'); }, 'warning'],
  'connector-drawn': [m => { m.views[0].subject = 'range-model'; m.views[0].nodeIds = ['range-model']; m.edges.push(bind('loop', 'range-model.capacity', 'range-model.range')); }, 'warning'],
  'present-values': [misSide, 'warning'],
  // the block definition view's two, said with a parametric view only (audit 20)
  'value-type': [m => { mem(m, 'ebike.emptyRange').props.valueType = 'RangeEquation'; }, 'warning'],
  'constraint-type': [m => { delete mem(m, 'ebike.empty').props.valueType; }, 'error'],
};
test('validators: each rule passes the examples and fails on a model that breaks it, at its level', () => {
  assert.deepEqual(Object.keys(RULE_CASES), Object.keys(T.rules));
  for (const [rule, [breakIt, level]] of Object.entries(RULE_CASES)) { const m = structuredClone(NEST); breakIt(m);
    const got = validate(m).filter(p => p.rule === rule);
    assert.equal(got.length, 1, `${rule}: ${JSON.stringify(validate(m))}`); assert.equal(got[0].level, level, rule);
    assert.ok(got[0].message.startsWith(rule + ': ') && got[0].ids.length, rule); }
  // a view with no subject: a warning; a binding through a value property, or to a value of another block, refused in words
  const none = structuredClone(M19); delete none.views[0].subject;
  assert.deepEqual(validate(none).filter(p => p.rule === 'subject-kind').map(p => p.level), ['warning']);
  const m = structuredClone(M19); RULE_CASES['binding-ends'][0](m);
  // audit 10: both its ends are now on emptyRange, one through a port: not drawn, and said
  assert.deepEqual(validate(m).map(p => [p.rule, p.path, p.message]), [['connector-drawn', 'edges[6]', 'connector-drawn: bind-empty-range runs from "emptyRange" to itself through its ports, which this view does not draw: no line runs from a box or a part to itself'], ['binding-ends', 'edges[6].props.ends.to.part', 'binding-ends: bind-empty-range\'s to end goes through "emptyRange", not a constraint property of "CargoBike": a binding reaches a parameter through a constraint property'],
    ['parameter-bound', 'nodes[2].members[0]', 'parameter-bound: parameter "range" of "empty" has no binding: nothing gives it a value']]);
  const o = structuredClone(M19); o.nodes.push({ id: 'other', type: 'sysml.Block', label: 'Other', members: [{ id: 'other.v', type: 'sysml.ValueProperty', label: 'v' }] });
  o.edges.push(bind('far', 'other.v', 'range-equation.range', { to: { part: 'ebike.empty' } }));
  assert.deepEqual(validate(o).map(p => [p.rule, p.path]), [['binding-ends', 'edges[8].from']]);
  // two values bound; a parameter bound twice; one type specializing the other: passing
  const ok = structuredClone(M19); ok.edges.push(bind('vv', 'ebike.emptyRange', 'ebike.ladenRange'), bind('twice', 'ebike.ladenRange', 'range-equation.range', { to: { part: 'ebike.empty' } }));
  ok.nodes.push({ id: 'distance', type: 'sysml.ValueType', label: 'Distance' }, { id: 'length', type: 'sysml.ValueType', label: 'Length' });
  mem(ok, 'ebike.ladenRange').props.valueType = 'Length'; ok.edges.push({ id: 'g', type: 'uml.Generalization', from: 'length', to: 'distance' });
  assert.deepEqual(validate(ok), []);
  ok.edges.pop(); assert.deepEqual(validate(ok).map(p => [p.rule, p.ids[0]]), [['binding-types', 'bind-laden-range'], ['binding-types', 'vv'], ['binding-types', 'twice']]);
});

/* ---- editing (§9): the composite type's hooks on the projection, mapped back ---- */
test('connect: a binding drawn from the canvas is a sysml.BindingConnector carrying ends.to.part, from a value or from the parameter\'s end; a comment link to a parameter refused', () => {
  const want = { id: 'connector', type: 'sysml.BindingConnector', from: 'ebike.emptyRange', to: 'range-equation.consumption', props: { ends: { to: { part: 'ebike.laden' } } } };
  const line = T.lines[0];
  for (const [a, b] of [['ebike.emptyRange', 'ebike.laden->range-equation.consumption'], ['ebike.laden->range-equation.consumption', 'ebike.emptyRange']]) {
    const r = T.edits.connect(M19, V, a, b, null, line);
    assert.deepEqual(r, [{ op: 'add', element: want, view: VID }], `${a} to ${b}`); }
  const m = run(M19, T.edits.connect(M19, V, 'ebike.emptyRange', 'ebike.laden->range-equation.consumption', null, line));
  assert.deepEqual(errors(m), []); assert.ok(layout(m, VID).edges.some(e => e.id === 'connector'));
  const pp = T.edits.connect(M19, V, 'ebike.empty->range-equation.energy', 'ebike.laden->range-equation.energy', null, line)[0].element;
  assert.deepEqual(pp.props.ends, { from: { part: 'ebike.empty' }, to: { part: 'ebike.laden' } }, 'parameter to parameter');
  assert.equal(T.edits.connect(M19, V, 'ebike.emptyRange', 'ebike.ladenRange', null, line), null, 'value to value: the default');
  assert.match(T.edits.connect(M19, V, 'ebike.empty->range-equation.range', 'ebike.empty', null, line).error, /pick a parameter of empty/, 'to a constraint property\'s box: refused');
  assert.ok(T.edits.connect(M19, V, 'ebike.empty->range-equation.range', 'ebike.emptyRange', null, T.lines[1]).error);
});
test('add: a constraint property and a value property into the subject by their palette entries; no value property in a constraint block', () => {
  const E = l => T.elements.find(e => e.label === l);
  assert.deepEqual(T.edits.add(M19, V, E('Constraint property'), 'city : RangeEquation', null), [{ op: 'add', element: { id: 'ebike.city', type: 'sysml.ConstraintProperty', label: 'city', props: { valueType: 'RangeEquation' } }, owner: 'ebike' }]);
  assert.equal(T.edits.add(M19, V, E('Value property'), 'mass : Mass', null)[0].element.type, 'sysml.ValueProperty');
  const m = run(M19, T.edits.add(M19, V, E('Constraint property'), 'city : RangeEquation', null)), g = layout(m, VID);
  assert.equal(g.byId['ebike.city'].shape, 'sysml-constraint'); assert.equal(g.nodes.filter(n => n.owner === 'ebike.city').length, 3, 'its parameters');
  assert.deepEqual(validate(m).map(p => p.rule), ['parameter-bound', 'parameter-bound', 'parameter-bound']);
  assert.match(T.edits.add(NEST, NEST.views[1], E('Value property'), 'x : Real', null).error, /no value property/);
  assert.equal(T.edits.add(M19, V, E('Comment'), 'note', null), null);
});
test('remove, rename, moveTo and member rows on the projection: SysML\'s types back, in SysML\'s words', () => {
  let r = T.edits.remove(M19, V, ['ebike.empty'], false);
  assert.deepEqual(r.commands, [{ op: 'delete', id: 'ebike.empty' }]); assert.match(r.say, /property empty of CargoBike and its 3 lines/);
  const m = run(M19, r); assert.ok(!m.edges.some(e => ['bind-usable-empty', 'bind-empty-consumption', 'bind-empty-range'].includes(e.id)), 'its bindings go with it (refs)');
  assert.deepEqual(errors(m), []);
  r = T.edits.remove(M19, V, ['ebike.empty->range-equation.range'], false);
  assert.deepEqual(r.commands, [{ op: 'delete', id: 'bind-empty-range' }]); assert.match(r.say, /the 1 binding through empty to its parameter range/);
  assert.deepEqual(T.edits.rename(M19, V, 'ebike.empty', 'city : RangeEquation'), [{ op: 'set', id: 'ebike.empty', path: 'label', value: 'city' }]);
  assert.deepEqual(T.edits.rename(M19, V, 'ebike.empty->range-equation.range', 'distance').commands, [{ op: 'set', id: 'range-equation.range', path: 'label', value: 'distance' }]);
  const geo = layout(M19, VID), side = geo.byId['ebike.empty->range-equation.range'].side, by = { L: [1, 0], R: [-1, 0], T: [0, 1], B: [0, -1] }[side];
  assert.equal(T.edits.moveTo(M19, V, 'ebike.empty->range-equation.range', { by, geo })[0].path.join('.'), 'present.ebike.empty.ports.range-equation.range.side');
  assert.deepEqual(T.edits.member(M19, V, 'ebike', null, 'city : RangeEquation'), [{ op: 'add', element: { id: 'ebike.city', type: 'sysml.ConstraintProperty', label: 'city', props: { valueType: 'RangeEquation' } }, owner: 'ebike' }]);
  assert.equal(T.edits.member(M19, V, 'ebike', null, 'mass : Real')[0].element.type, 'sysml.ValueProperty');
  assert.deepEqual(T.edits.member(M19, V, 'range-equation', null, 'param speed : Speed'), [{ op: 'add', element: { id: 'range-equation.speed', type: 'sysml.ConstraintParameter', label: 'speed', props: { valueType: 'Speed' } }, owner: 'range-equation' }]);
  assert.deepEqual(T.edits.member(M19, V, 'range-equation', 'range-equation.range', 'param range : Length'), [{ op: 'set', id: 'range-equation.range', path: 'props.valueType', value: 'Length' }]);
  assert.match(T.edits.member(M19, V, 'ebike', 'ebike.empty', 'param empty : RangeEquation').error, /keeps its member's kind/);
  assert.match(T.edits.member(M19, V, 'ebike', null, 'param x : Real').error, /belongs to a constraint block/, 'a param row on a block: no port added');
  // a property row's kind is its type's, as a new row's is: a retype across it, by the row or by F2, refused (audit 20)
  for (const [id, t] of [['ebike.emptyRange', 'emptyRange : RangeEquation'], ['ebike.empty', 'empty : Distance'], ['ebike.empty', 'empty2 : Real'], ['ebike.empty', 'empty']]) {
    assert.match(T.edits.member(M19, V, 'ebike', id, t).error, /^A row keeps its member's kind: /, t);
    if (t.includes(':')) assert.match(T.edits.rename(M19, V, id, t).error, /^A row keeps its member's kind: /, `F2 ${t}`); }
  assert.deepEqual(T.edits.member(M19, V, 'ebike', 'ebike.empty', 'empty : UsableEnergy'), [{ op: 'set', id: 'ebike.empty', path: 'props.valueType', value: 'UsableEnergy' }], 'another constraint block');
  assert.deepEqual(T.edits.member(M19, V, 'ebike', 'ebike.emptyRange', 'emptyRange : Real'), [{ op: 'set', id: 'ebike.emptyRange', path: 'props.valueType', value: 'Real' }]);
  // a port row adds no port this view never draws, new or over a value property's row (audit 14)
  for (const [id, t] of [[null, 'port zz : Real'], [null, 'Full Port zz : Real'], ['ebike.empty', 'proxy port empty : RangeEquation']]) assert.match(T.edits.member(M19, V, 'ebike', id, t).error, /constraint or value property/, t);
  assert.match(T.edits.member(M19, V, 'range-equation', null, 'x : Real').error, /holds parameters/, 'a plain row on a constraint block: refused');
  // the composite type's words said in SysML's: a parameter, a binding, a constraint property
  assert.equal(T.edits.rename(M19, V, 'ebike.empty->range-equation.range', 'dist : Length').say, 'Renamed RangeEquation\'s parameter: every constraint property of that type shows it');
  // the arrow toward the side it is on: said; another arrow names the side it goes to (audit 64: one along its side was refused)
  const own = { L: [-1, 0], R: [1, 0], T: [0, -1], B: [0, 1] }[side], along = { L: [0, 1], R: [0, 1], T: [1, 0], B: [1, 0] }[side];
  assert.match(T.edits.moveTo(M19, V, 'ebike.empty->range-equation.range', { by: own, geo }).error, /^The parameter is on its owner's \w+ side already/);
  assert.equal(T.edits.moveTo(M19, V, 'ebike.empty->range-equation.range', { by: along, geo })[0].value, { L: 'bottom', R: 'bottom', T: 'right', B: 'right' }[side]);
  assert.match(T.edits.member(M19, V, 'range-equation', 'range-equation.range', 'param range : Length [2]').error, /^A parameter is param name : Type$/);
  assert.deepEqual(node(M19, 'range-equation').members.map(T.member.print), ['param range : Distance', 'param energy : Energy', 'param consumption : EnergyPerDistance']);
  assert.equal(T.member.print(mem(M19, 'ebike.empty')), 'empty : RangeEquation');
  assert.ok(T.member.add('x', node(M19, 'ebike')).error && T.member.edit(mem(M19, 'ebike.empty'), 'x').error);
});
test('save and reopen (DoD 6): a 30-step session undoes and redoes to byte-identical models, and reopening its saved JSON midway ends where the session does', () => {
  const E = l => T.elements.find(e => e.label === l), steps = [];
  for (let i = 0; i < 5; i++) { const w = steps.reduce((m, s) => apply(m, s), M19), v = w.views[0];
    const cp = T.edits.add(w, v, E('Constraint property'), `c${i} : RangeEquation`, null), cid = cp[0].element.id, w2 = apply(w, cp);
    const val = T.edits.add(w2, w2.views[0], E('Value property'), `v${i} : Distance`, null), vid = val[0].element.id, w3 = apply(w2, val);
    const b = T.edits.connect(w3, w3.views[0], vid, `${cid}->range-equation.range`, null, T.lines[0]).map(x => ({ ...x, element: { ...x.element, id: `b${i}` } }));
    steps.push(cp, val, b, T.edits.rename(w3, w3.views[0], cid, `r${i} : RangeEquation`),
      [{ op: 'set', view: VID, path: ['present', cid, 'ports', 'range-equation.energy', 'side'], value: 'bottom' }],
      i % 2 ? T.edits.remove(w3, w3.views[0], [vid], false).commands : T.edits.member(w3, w3.views[0], 'ebike', vid, `v${i} : Length`));
  }
  assert.equal(steps.length, 30);
  const h = history(M19), seen = [JSON.stringify(h.model)];
  for (const s of steps) { h.push(apply(h.model, s)); seen.push(JSON.stringify(h.model)); assert.deepEqual(errors(h.model), [], `step ${seen.length - 1}`); }
  assert.ok(!seen[30].includes('uml.Connector') && !seen[30].includes('uml.Property') && !seen[30].includes('uml.Port'), 'SysML\'s types only');
  for (let i = 29; i >= 0; i--) assert.equal(JSON.stringify(h.undo()), seen[i], `undo to ${i}`);
  for (let i = 1; i <= 30; i++) assert.equal(JSON.stringify(h.redo()), seen[i], `redo to ${i}`);
  const reopened = steps.slice(15).reduce((m, s) => apply(m, s), JSON.parse(seen[15]));
  assert.equal(JSON.stringify(reopened), seen[30]);
  const flat = g => JSON.stringify(g, (k, v) => (k === 'ms' ? undefined : v));
  assert.equal(flat(layout(reopened, VID)), flat(layout(JSON.parse(seen[30]), VID)));
  assert.equal(describe(reopened, VID), describe(JSON.parse(seen[30]), VID));
});

test('the PDF (§13): words, rows, a binding\'s ends as its line text', () => {
  assert.deepEqual(['ebike.empty', 'ebike.emptyRange', 'range-equation.range', 'ebike', 'range-equation', 'nope'].map(id => T.word(M19, id)),
    ['Constraint', 'Value', 'Parameter', 'Block', 'Constraint block', null]);
  assert.deepEqual(T.rows(M19, V, 'ebike.empty'), ['empty: RangeEquation', '{range = energy / consumption}']);
  assert.deepEqual(T.rows(M19, V, 'range-equation.range'), ['Distance']);
  assert.deepEqual(T.rows(M19, V, 'range-equation'), ['{range = energy / consumption}', 'param range : Distance', 'param energy : Energy', 'param consumption : EnergyPerDistance']);
  // its bindings are Lines rows, not member rows too (audit 18, as the internal block view since audit 17)
  assert.deepEqual(T.rows(M19, V, 'ebike').slice(8), ['laden : RangeEquation']);
  assert.deepEqual(['bind-empty-range', 'bind-usable-empty', 'nope'].map(id => T.text(M19, V, id)), ['emptyRange to range of empty', 'usable of usable to energy of empty', null]);
  const ctx = mapContext(M19), tables = tablesOf(ctx, ctx.V[VID], ctx.buildGeo(VID)), cards = tables.find(t => t.cls === 'cards');
  const lines = tables.find(t => t.cls === 'lines');
  assert.equal(lines.rows.filter(r => r.includes('emptyRange to range of empty')).length, 1, lines.rows.join('\n'));
  assert.equal(lines.rows.length, 8);
  // each binding's ends as the picture names them, not by member id (audit 32)
  const ends = lines.rows.map(r => r.replace(/<\/td>.*$/, '').replace(/<[^>]+>/g, ''));
  assert.ok(ends.includes('batteryCapacity : Energy → usable : UsableEnergy'), ends.join('\n'));
  assert.ok(!ends.some(r => /ebike\./.test(r)), ends.join('\n'));
  assert.ok(!cards.rows.some(r => /Binding from/.test(r)), cards.rows.join('\n'));
  // a constraint block as the subject: its nested binding is a Lines row too, and its rows hold none
  const nc = mapContext(NEST), nt = tablesOf(nc, nc.V.model, nc.buildGeo('model'));
  assert.ok(nt.find(t => t.cls === 'lines').rows.filter(r => r.includes('Binding connector')).length === 5, JSON.stringify(nt));
  assert.ok(!nt.find(t => t.cls === 'cards').rows.some(r => /Binding from/.test(r)), JSON.stringify(nt));
});

/* ---- P1 (§14): 16 constraint properties, 48 parameters, 30 value properties, 60 bindings; a binding added and a constraint
   property's type changed ---- */
function stress() {
  const m = { schemaVersion: 2, nodes: [{ id: 's', type: 'sysml.Block', label: 'Big', members: [] }], edges: [], views: [{ id: 'all', diagram: 'sysml.parametric', subject: 's', nodeIds: ['s'] }] };
  for (let k = 0; k < 4; k++) m.nodes.push({ id: `k${k}`, type: 'sysml.ConstraintBlock', label: `Eq${k}`, props: { constraint: 'a = b + c' }, members: ['a', 'b', 'c'].map(p => ({ id: `k${k}.${p}`, type: 'sysml.ConstraintParameter', label: p })) });
  for (let i = 0; i < 16; i++) m.nodes[0].members.push({ id: `s.c${i}`, type: 'sysml.ConstraintProperty', label: `c${i}`, props: { valueType: `Eq${i % 4}` } });
  for (let i = 0; i < 30; i++) m.nodes[0].members.push({ id: `s.v${i}`, type: 'sysml.ValueProperty', label: `v${i}`, props: { valueType: 'Real' } });
  for (let i = 0; m.edges.length < 60; i++) { const c = i % 16, p = ['a', 'b', 'c'][Math.floor(i / 16) % 3];
    m.edges.push(bind(`b${i}`, `s.v${(i * 7) % 30}`, `k${c % 4}.${p}`, { to: { part: `s.c${c}` } })); }
  return m;
}
const cpu = f => { const c = process.cpuUsage(); f(); const u = process.cpuUsage(c); return (u.user + u.system) / 1000; };
test('P1 (§14): 16 constraint properties, 48 parameters, 30 values, 60 bindings: a binding added and a constraint property\'s type changed, each laid out and drawn, and a full layout under 1 s in CI, the edits\' times against the 100 ms target printed (CPU, best of seven after a warm-up; the maintainer\'s decision of 13 Nov 2026) (timed)', () => {
  const M = stress(), memos = {}, draw = m => mapContext(m, { memos }).buildView('all').markup;
  assert.equal(M.edges.length, 60); const g = layout(M, 'all');
  assert.deepEqual([g.nodes.filter(n => n.shape === 'sysml-constraint').length, g.nodes.filter(n => n.shape === 'port').length, g.nodes.filter(n => n.shape === 'part').length], [16, 48, 30]);
  const add = k => apply(M, [{ op: 'add', element: bind(`x${k}`, `s.v${k}`, 'k0.a', { to: { part: 's.c0' } }) }]);
  const type = k => apply(M, [{ op: 'set', id: 's.c1', path: 'props.valueType', value: `Eq${2 + (k % 2)}` }]);
  draw(M); draw(add(20)); draw(type(20)); // the warm-up
  const runs = Array.from({ length: 7 }, (_, k) => { const was = memos.all.runs, a = add(k), t = type(k);
    const r = { full: cpu(() => mapContext(M).buildView('all')), add: cpu(() => draw(a)), type: cpu(() => draw(t)) };
    assert.equal(memos.all.runs, was + 2, 'each edit lays the view out again'); return r; });
  const best = k => Math.min(...runs.map(r => r[k]));
  for (const k of ['full', 'add', 'type']) assert.ok(best(k) < 1000, `${k} ${best(k)} ms`);
  console.log(`# P1 parametric: a binding added ${best('add').toFixed(1)} ms, a constraint property's type changed ${best('type').toFixed(1)} ms (target 100 ms), full layout ${best('full').toFixed(1)} ms`);
});

test('the type ships in lib/umlimator-all.js only (risks.md C5)', () => {
  const all = readFileSync(new URL('../lib/umlimator-all.js', import.meta.url), 'utf8'), core = readFileSync(new URL('../lib/umlimator.js', import.meta.url), 'utf8');
  for (const k of ["registerDiagramType('sysml.parametric'", 'function SYS_PAR_GEO(']) { assert.ok(all.includes(k), k); assert.ok(!core.includes(k), k); }
});

test('audit 4: the hint line\'s SysML words leave the element names as written', () => {
  const m = structuredClone(M19); mem(m, 'ebike.batteryCapacity').label = 'spare part count'; mem(m, 'ebike.empty').label = 'port connector';
  assert.match(T.edits.remove(m, m.views[0], ['ebike.batteryCapacity'], true).say, /^Deleted property spare part count of CargoBike/);
  assert.match(T.edits.remove(m, m.views[0], ['ebike.empty'], false).say, /property port connector of CargoBike and its 3 lines/);
});

test('audit 8: a constraint block with no label is named by its id: bindings to its parameters pass binding-parameter', () => {
  const m = JSON.parse(readFileSync(new URL('parametric-minimal.json', import.meta.url))), cb = m.nodes.find(n => n.type === 'sysml.ConstraintBlock'), old = cb.label;
  for (const n of m.nodes) for (const x of n.members || []) if (x.props && x.props.valueType === old) x.props.valueType = cb.id;
  delete cb.label;
  assert.deepEqual(validate(m).map(p => p.message), []);
});

test('binding-types names value types with no label by their id (audit 9)', () => {
  const m = JSON.parse(readFileSync(new URL('./parametric-minimal.json', import.meta.url), 'utf8'));
  m.nodes.push({ id: 'Wh', type: 'sysml.ValueType' }, { id: 'km', type: 'sysml.ValueType' });
  m.nodes[0].members[0].props.valueType = 'Wh'; m.nodes[1].members[0].props.valueType = 'km';
  const msg = validate(m).filter(p => p.rule === 'binding-types').map(p => p.message);
  assert.equal(msg.length, 1); assert.match(msg[0], /of type Wh to .* of type km/);
});

test('audit 15: "port : Integer" is a value property named port; "param : Real" with no name is refused', () => {
  assert.deepEqual(T.edits.member(M19, V, 'ebike', null, 'port : Integer')[0].element, { id: 'ebike.port', type: 'sysml.ValueProperty', label: 'port', props: { valueType: 'Integer' } });
  assert.ok(T.edits.member(M19, V, 'usable-energy', null, 'param : Real').error);
});

test('audit 18: a constraint property with no type: binding-parameter says it has none, never "a parameter of null"', () => {
  const m = run(M19, [{ op: 'set', id: 'ebike.empty', path: 'props.valueType', value: undefined }]);
  const said = validate(m).filter(p => p.rule === 'binding-parameter').map(p => p.message);
  assert.ok(said.length >= 1, said.join('\n'));
  for (const s of said) { assert.ok(!/null/.test(s), s); assert.match(s, /is not a parameter of "empty", which has no type: type it by a constraint block/); }
  // a type set but naming no constraint block keeps its quoted name
  const named = validate(run(M19, [{ op: 'set', id: 'ebike.empty', path: 'props.valueType', value: 'Nothing' }])).filter(p => p.rule === 'binding-parameter');
  assert.ok(named.length && named.every(p => /a parameter of "Nothing", the type of "empty"/.test(p.message)), named.map(p => p.message).join('\n'));
});

test('audit 23: a view\'s own binding (view.edges object) is drawn, named, described and checked as a model one: no arrowhead', () => {
  const c = M19.edges.find(e => e.id === 'bind-capacity'), own = structuredClone(M19);
  own.edges = own.edges.filter(e => e.id !== c.id); own.views[0].edges = M19.edges.map(e => (e.id === c.id ? structuredClone(c) : e.id));
  const pick = g => g.edges.map(e => [e.id, e.type, e.label, e.aria, e.end, e.pts]);
  assert.deepEqual(pick(layout(own, VID)), pick(layout(M19, VID)), 'the same picture');
  assert.equal(describe(own, VID), describe(M19, VID));
  assert.equal(T.text(own, own.views[0], c.id), T.text(M19, M19.views[0], c.id));
  const j = own.views[0].edges.findIndex(x => typeof x === 'object');
  own.views[0].edges[j].props.ends.to.part = 'ebike.batteryCapacity'; const m = structuredClone(M19); m.edges.find(e => e.id === c.id).props.ends.to.part = 'ebike.batteryCapacity';
  const at = x => validate(x).filter(p => (p.ids || []).includes(c.id)).map(p => [p.rule, p.path]);
  const want = at(m), k = `edges[${M19.edges.indexOf(c)}]`;
  assert.ok(want.some(([r]) => r === 'binding-ends'), 'the model line: said');
  assert.deepEqual(at(own), want.map(([r, p]) => [r, p.replace(k, `views[0].edges[${j}]`)]), 'the own line: said alike, at its own path');
});

// audit 76: the composite geometry laid the subject's box out for UML's title (the constraint block's name), the frame then drew
// SysML's longer header over it: laid out down, or after one Alt + Up on a frame parameter, a parameter sat on the frame's top
// under the header and its line ran down through it. The box is laid out for the header now: each parameter on the top sits right
// of the drawn tag, and no line crosses the header, right and down, after an Alt + arrow on each frame parameter and value
const tagEnd = f => f.x + textW(String(f.title), 11) + 14; // the pentagon tag as frameTag draws it (src/uml/frame.js)
const clearOfHead = (g, f) => g.edges.filter(e => e.pts.some(([x, y], i) => i && (([a, b]) => Math.max(a, x) > f.x && Math.min(a, x) < tagEnd(f) && Math.max(b, y) > f.y + 1 && Math.min(b, y) < f.y + 26)(e.pts[i - 1]))).map(e => e.id);
test('audit 76: a frame parameter on the frame\'s top sits right of the SysML header, and no line crosses the header, right and down, after any Alt + arrow', () => {
  const E = JSON.parse(readFileSync(new URL('fixtures/sysml-parametric-frame.json', import.meta.url))), vid = 'delivery-frame';
  let edits = 0;
  for (const dir of ['right', 'down']) {
    const m0 = structuredClone(E); m0.views.find(v => v.id === vid).direction = dir;
    const v0 = m0.views.find(v => v.id === vid), g0 = layout(m0, vid);
    const ms = [[m0, 'as shipped'], ...g0.nodes.filter(n => n.owner === 'delivery-range' || n.owner === 'delivery-range.usable' || n.owner === 'delivery-range.round').flatMap(n => [[-1, 0], [1, 0], [0, -1], [0, 1]].map(by => {
      const r = T.edits.moveTo(m0, v0, n.id, { by, geo: g0 }), c = r && (Array.isArray(r) ? r : r.commands); return c && c.length ? [apply(m0, c), `${n.id} ${by}`] : null; }).filter(Boolean))];
    for (const [m, what] of ms) { const g = layout(m, vid), F = g.families.find(f => f.id === 'delivery-range'), k = `${dir}, ${what}`; edits++;
      assert.equal(F.title, 'par [ConstraintBlock] DeliveryRange [DeliveryRange, a constraint block as the frame]');
      assert.deepEqual(check(m, vid).filter(p => / header crossed by /.test(p.message)).map(p => p.message), [], k);
      assert.deepEqual(clearOfHead(g, F), [], k);
      g.nodes.filter(n => n.owner === 'delivery-range' && n.side === 'T').forEach(n => assert.ok(n.x > tagEnd(F), `${k}: ${n.id} at ${n.x}, the tag ends at ${tagEnd(F)}`)); }
  }
  assert.ok(edits > 20, String(edits));
});

test('audit 25: a view whose parameter names move inside the frame keeps the layout\'s margin round it, as one where none moves', () => {
  const margin = (m, vid, dir) => { if (dir) { m = structuredClone(m); m.views.find(x => x.id === vid).direction = dir; }
    const g = layout(m, vid), F = g.families[0], B = g.bounds; return [F.x - B.x, F.y - B.y, B.x + B.w - F.x - F.w, B.y + B.h - F.y - F.h]; };
  const S = JSON.parse(readFileSync(new URL('parametric-stress.json', import.meta.url))), E = JSON.parse(readFileSync(new URL('../examples/ebike-range.json', import.meta.url)));
  const ref = margin(S, 'edge-cases', 'right'); // no name moves
  assert.ok(ref.every(x => x >= 36), String(ref));
  for (const [m, vid, dir] of [[E, 'range-analysis'], [S, 'edge-cases', 'down'], [S, 'ec-constraint-block']]) { const got = margin(m, vid, dir);
    assert.ok(got.every(x => x >= Math.min(...ref)), `${vid} ${dir || ''}: ${got}`); }
});

test('audit 28: a listed line of another kind is keyed as it is drawn (a dependency, dashed with an open arrow), after the binding', () => {
  const m = { schemaVersion: 2, nodes: ['a', 'b', 'c'].map(id => ({ id, type: 'sysml.ConstraintProperty', label: id.toUpperCase() })),
    edges: [{ id: 'o', type: 'uml.Connector', from: 'a', to: 'b' }, { id: 'x', type: 'uml.Dependency', from: 'b', to: 'c', label: 'uses' }],
    views: [{ id: 'v', diagram: 'sysml.parametric', nodeIds: ['a', 'b', 'c'], edges: ['o', 'x'] }] };
  const g = layout(m, 'v');
  assert.deepEqual(g.edges.find(e => e.id === 'x').end, { from: 'none', to: 'open', dashed: true });
  assert.deepEqual(g.legend.map(l => /<b>([^<]+)<\/b>/.exec(l)[1]), ['Binding', 'Dependency']);
  assert.deepEqual(layout({ ...m, views: [{ ...m.views[0], edges: ['o'] }] }, 'v').legend.map(l => /<b>([^<]+)<\/b>/.exec(l)[1]), ['Binding']);
});

test('audit 30: binding-types reads a generalization a block definition view draws as its own line, as one of the model', () => {
  const ok = structuredClone(M19); ok.edges.push(bind('vv', 'ebike.emptyRange', 'ebike.ladenRange'));
  ok.nodes.push({ id: 'distance', type: 'sysml.ValueType', label: 'Distance' }, { id: 'length', type: 'sysml.ValueType', label: 'Length' });
  mem(ok, 'ebike.ladenRange').props.valueType = 'Length'; mem(ok, 'ebike.emptyRange').props.valueType = 'Distance';
  const before = validate(ok).filter(p => p.rule === 'binding-types' && p.ids[0] === 'vv').length;
  assert.equal(before, 1, 'Length and Distance unrelated: vv warned');
  ok.views.push({ id: 'bdd', diagram: 'sysml.block-definition', nodeIds: ['distance', 'length'], edges: [{ id: 'g', type: 'uml.Generalization', from: 'length', to: 'distance' }] });
  assert.deepEqual(validate(ok).filter(p => p.rule === 'binding-types' && p.ids[0] === 'vv'), [], 'Length is a kind of Distance, in the block definition view');
});

// audit 36: SYS_PAR_NAME was elName, so a constraint or value property with no name was drawn ': RangeEq' / ': Real' but its
// accessible name, describe(), its parameters' and bindings' names and the PDF called it by its id, as internal.js did before audit 17
test('an unnamed constraint or value property is named as drawn, ": RangeEq", in its accessible name, describe(), its parameters, its bindings and the PDF (audit 36)', () => {
  const base = JSON.parse(readFileSync(new URL('parametric-minimal.json', import.meta.url)));
  for (const [what, cut] of [['no label', x => { delete x.label; }], ['an empty label', x => { x.label = ''; }]]) {
    const m = structuredClone(base); cut(mem(m, 'bike.eq')); cut(mem(m, 'bike.energy'));
    const g = layout(m, 'v'), aria = id => g.byId[id].aria, said = describe(m, 'v');
    assert.equal(aria('bike.eq'), 'Constraint : RangeEq {r = e / 7}, in CargoBike, 2 parameters', what);
    assert.equal(aria('bike.energy'), 'Value : Real, in CargoBike', what);
    assert.ok(g.nodes.filter(n => n.shape === 'port' && n.owner === 'bike.eq').every(n => / of : RangeEq$/.test(n.aria)), what);
    assert.equal(g.edges.find(e => e.id === 'bind-e').aria ?? g.byId['bind-e']?.aria, 'Binding from value : Real to parameter e of : RangeEq', what);
    assert.ok(!/bike\.(eq|energy)/.test(said), `${what}: ${said}`);
    const c = mapContext(m), [, lines] = tablesOf(c, c.V.v, c.buildGeo('v'));
    assert.ok(lines.rows.some(r => r.includes('<td>: Real to e of : RangeEq</td>')), what);
    // with neither name nor type, the id
    const bare = structuredClone(m); delete mem(bare, 'bike.energy').props;
    assert.equal(layout(bare, 'v').byId['bike.energy'].aria, 'Value bike.energy, in CargoBike', what);
  }
  // a named one keeps its name
  assert.equal(layout(base, 'v').byId['bike.eq'].aria, 'Constraint eq: RangeEq {r = e / 7}, in CargoBike, 2 parameters');
});

// audit 37: SYS_PAR_SAID named every unnamed member by its id, so the subject's PDF row listed 'bike.eq : RangeEq' where the
// picture, its own row and every name say ': RangeEq'; the id stays for a property with neither name nor type, as SYS_PAR_TEXT
test('the subject\'s row lists an unnamed typed property as drawn, ": RangeEq", in rows() and the PDF (audit 37)', () => {
  const base = JSON.parse(readFileSync(new URL('parametric-minimal.json', import.meta.url)));
  for (const [what, cut] of [['no label', x => { delete x.label; }], ['an empty label', x => { x.label = ''; }]]) {
    const m = structuredClone(base); cut(mem(m, 'bike.eq')); cut(mem(m, 'bike.energy'));
    const rows = T.rows(m, m.views[0], 'bike');
    assert.deepEqual(rows, [': Real', 'range : Real', ': RangeEq'], what);
    const c = mapContext(m), [cards] = tablesOf(c, c.V.v, c.buildGeo('v'));
    assert.ok(cards.rows.some(r => r.includes('<p>: RangeEq</p>') && r.includes('<p>: Real</p>')) && !cards.rows.some(r => /bike\.(eq|energy) :/.test(r)), `${what}: ${cards.rows.join('\n')}`);
    // with neither name nor type, the id
    const bare = structuredClone(m); delete mem(bare, 'bike.energy').props;
    assert.equal(T.rows(bare, bare.views[0], 'bike')[0], 'bike.energy', what);
  }
  assert.deepEqual(T.rows(base, base.views[0], 'bike'), ['energy : Real', 'range : Real', 'eq : RangeEq']);
});

// audit 78: a constraint block with parameters and no constraint property (its frame a card): a parameter with no line moved to
// the frame's top by Alt + Up sat on the SysML tag. It sits right of it now, the frame growing for it, right and down
test('audit 78: a parameter with no line on the frame\'s top sits right of the SysML header, right and down', () => {
  for (const dir of ['right', 'down']) for (const n of [1, 2]) {
    const ps = ['d', 'e', 'f'].slice(0, n + 1).map(l => ({ id: `eq.${l}`, type: 'sysml.ConstraintParameter', label: l, props: { valueType: 'Real' } }));
    let m = { schemaVersion: 2, nodes: [{ id: 'eq', type: 'sysml.ConstraintBlock', label: 'Range', members: ps }], views: [{ id: 'v', diagram: 'sysml.parametric', title: 'Range equation', subject: 'eq', nodeIds: ['eq'], direction: dir }] };
    for (const p of ps.slice(0, n)) { const r = T.edits.moveTo(m, m.views[0], p.id, { by: [0, -1], geo: layout(m, 'v') }); m = apply(m, Array.isArray(r) ? r : r.commands); }
    const g = layout(m, 'v'), F = g.families.find(f => f.shape === 'sysml-frame'), top = g.nodes.filter(x => x.owner === 'eq' && x.side === 'T'), k = `${dir}, ${n}`;
    assert.equal(top.length, n, k);
    top.forEach(x => { assert.ok(x.x > tagEnd(F), `${k}: ${x.id} at ${x.x}, the tag ends at ${tagEnd(F)}`); assert.ok(x.x + x.w <= F.x + F.w, `${k}: ${x.id} past the frame`); });
    assert.deepEqual(check(m, 'v'), [], k); }
});

test('internal binding connectors stay inside the SysML parametric frame in right and down', () => {
  const m = { schemaVersion: 2, root: 'v',
    nodes: [
      { id: 'sub', type: 'sysml.Block', label: 'Sub', members: [
        { id: 'sub.v0', type: 'sysml.ValueProperty', label: 'v0', props: { valueType: 'Real' } },
        { id: 'sub.v1', type: 'sysml.ValueProperty', label: 'v1', props: { valueType: 'Real' } },
        { id: 'sub.c0', type: 'sysml.ConstraintProperty', label: 'c0', props: { valueType: 'Eq0' } },
        { id: 'sub.c1', type: 'sysml.ConstraintProperty', label: 'c1', props: { valueType: 'Eq1' } },
      ] },
      { id: 'eq0', type: 'sysml.ConstraintBlock', label: 'Eq0', props: { constraint: 'y = x' }, members: [
        { id: 'eq0.x', type: 'sysml.ConstraintParameter', label: 'x', props: { valueType: 'Real' } },
        { id: 'eq0.y', type: 'sysml.ConstraintParameter', label: 'y', props: { valueType: 'Real' } },
      ] },
      { id: 'eq1', type: 'sysml.ConstraintBlock', label: 'Eq1', props: { constraint: 'z = w' }, members: [
        { id: 'eq1.w', type: 'sysml.ConstraintParameter', label: 'w', props: { valueType: 'Real' } },
        { id: 'eq1.z', type: 'sysml.ConstraintParameter', label: 'z', props: { valueType: 'Real' } },
      ] },
    ],
    edges: [
      { id: 'b0', type: 'sysml.BindingConnector', from: 'sub.v1', to: 'eq1.w', props: { ends: { to: { part: 'sub.c1' } } } },
      { id: 'b1', type: 'sysml.BindingConnector', from: 'eq1.w', to: 'eq0.x', props: { ends: { from: { part: 'sub.c1' }, to: { part: 'sub.c0' } } } },
      { id: 'b2', type: 'sysml.BindingConnector', from: 'eq1.z', to: 'eq0.y', props: { ends: { from: { part: 'sub.c1' }, to: { part: 'sub.c0' } } } },
      { id: 'b3', type: 'sysml.BindingConnector', from: 'sub.v0', to: 'eq1.z', props: { ends: { to: { part: 'sub.c1' } } } },
    ],
    views: [{ id: 'v', diagram: 'sysml.parametric', subject: 'sub', nodeIds: ['sub'] }] };
  for (const dir of ['down', 'right']) {
    const c = structuredClone(m); c.views[0].direction = dir;
    const g = layout(c, 'v'), f = g.families.find(x => x.shape === 'sysml-frame');
    const bad = g.edges.filter(e => e.pts.some(p => p[0] < f.x - 0.5 || p[0] > f.x + f.w + 0.5 || p[1] < f.y - 0.5 || p[1] > f.y + f.h + 0.5));
    assert.deepEqual(bad.map(e => [e.id, e.pts]), [], `${dir}: frame=[${f.x},${f.y},${f.w},${f.h}]`);
  }
});

test('portless value property wired to two parameters on one constraint property routes with zero crossings, right and down', () => {
  for (const vid of ['sub.v1', 'sub.a1']) for (const dir of ['right', 'down']) {
    const m = { schemaVersion: 2, root: 'v',
      nodes: [
        { id: 'sub', type: 'sysml.Block', label: 'Sub', members: [
          { id: vid, type: 'sysml.ValueProperty', label: 'v1', props: { valueType: 'Real' } },
          { id: 'sub.eq', type: 'sysml.ConstraintProperty', label: 'eq', props: { valueType: 'Eq' } },
        ] },
        { id: 'eq', type: 'sysml.ConstraintBlock', label: 'Eq', members: [
          { id: 'eq.x', type: 'sysml.ConstraintParameter', label: 'x', props: { valueType: 'Real' } },
          { id: 'eq.y', type: 'sysml.ConstraintParameter', label: 'y', props: { valueType: 'Real' } },
        ] },
      ],
      edges: [
        { id: 'b1', type: 'sysml.BindingConnector', from: vid, to: 'eq.y', props: { ends: { to: { part: 'sub.eq' } } } },
        { id: 'b2', type: 'sysml.BindingConnector', from: vid, to: 'eq.x', props: { ends: { to: { part: 'sub.eq' } } } },
      ],
      views: [{ id: 'v', diagram: 'sysml.parametric', title: 'Par', direction: dir, subject: 'sub', nodeIds: ['sub', vid, 'sub.eq'] }] };
    assert.deepEqual(check(m, 'v').map(p => p.message), [], `${vid} ${dir}`);
  }
});

test('audit 83 [18]: Parametric describe() matches layout aria order and SYS_PAR_NAMES keeps off-frame labels inside the frame', () => {
  const fromGeo = (m, vid) => {
    const v = m.views.find(x => x.id === vid), g = SYS_PAR_GEO({ model: m, view: v, pos: v.layout || {}, memo: {} });
    const lines = new Set(g.edges.map(e => e.id)), said = new Map([...g.families, ...g.nodes, ...g.edges].map(x => [x.id, x.aria]));
    const ids = g.order.filter(id => said.has(id));
    return [`${v.title || v.id}: a parametric diagram of ${ids.filter(id => !lines.has(id)).length} ${ids.filter(id => !lines.has(id)).length === 1 ? 'element' : 'elements'} and ${ids.filter(id => lines.has(id)).length} ${ids.filter(id => lines.has(id)).length === 1 ? 'line' : 'lines'}.`,
      ...ids.map(id => said.get(id) + '.')].join('\n');
  };
  assert.equal(describe(M19, VID), fromGeo(M19, VID));
  const N = nested();
  for (const vid of ['model', 'bare']) assert.equal(describe(N, vid), fromGeo(N, vid), vid);
  const extra = {
    schemaVersion: 2,
    nodes: [
      { id: 's', type: 'sysml.Block', label: 'Sub', members: [{ id: 's.v', type: 'sysml.ValueProperty', label: 'v', props: { valueType: 'Real' } }] },
      { id: 'cb', type: 'sysml.ConstraintBlock', label: 'CB', props: { constraint: 'x = 1' }, members: [{ id: 'cb.x', type: 'sysml.ConstraintParameter', label: 'x' }] },
      { id: 'note', type: 'uml.Comment', label: 'c' },
    ],
    edges: [{ id: 'cl', type: 'uml.CommentLink', from: 'note', to: 'cb' }],
    views: [{ id: 'v', diagram: 'sysml.parametric', subject: 's', nodeIds: ['s', 'cb', 'note'] }],
  };
  assert.equal(describe(extra, 'v'), fromGeo(extra, 'v'));
  const off = layout(N, 'model');
  const F = off.families.find(f => f.id === 'range-model');
  off.nodes.filter(n => n.shape === 'port' && n.owner === 'range-model' && n.nameBox).forEach(n => {
    assert.ok(n.nameBox.x >= F.x && n.nameBox.y >= F.y && n.nameBox.x + n.nameBox.w <= F.x + F.w && n.nameBox.y + n.nameBox.h <= F.y + F.h, n.id);
  });
});

test('audit 83 [18]: Parametric describe(), layout(), validate(), and tablesOf() scale near-linearly (timed)', () => {
  const mkPar = (n, { edges = true, unbound = false } = {}) => ({
    schemaVersion: 2,
    id: 'm',
    title: 'm',
    nodes: [
      { id: 's', type: 'sysml.Block', label: 'S', members: [
        ...Array.from({ length: n }, (_, i) => ({ id: `v${i}`, type: 'sysml.ValueProperty', label: `v${i}`, props: { valueType: 'VTSub' } })),
        ...Array.from({ length: n }, (_, i) => ({ id: `c${i}`, type: 'sysml.ConstraintProperty', label: `c${i}`, props: { valueType: 'Eq' } })),
      ] },
      { id: 'eq', type: 'sysml.ConstraintBlock', label: 'Eq', props: { constraint: 'a = b' }, members: [
        { id: 'pa', type: 'sysml.ConstraintParameter', label: 'a', props: { valueType: 'VTBase' } },
        ...(unbound ? [{ id: 'pb', type: 'sysml.ConstraintParameter', label: 'b', props: { valueType: 'VTBase' } }] : []),
      ] },
      { id: 'vtsub', type: 'sysml.ValueType', label: 'VTSub' },
      { id: 'vtmid', type: 'sysml.ValueType', label: 'VTMid' },
      { id: 'vtbase', type: 'sysml.ValueType', label: 'VTBase' },
    ],
    edges: [
      { id: 'g1', type: 'uml.Generalization', from: 'vtsub', to: 'vtmid' },
      { id: 'g2', type: 'uml.Generalization', from: 'vtmid', to: 'vtbase' },
      ...(edges ? Array.from({ length: n }, (_, i) => ({ id: `e${i}`, type: 'sysml.BindingConnector', from: `v${i}`, to: 'pa', props: { ends: { to: { part: `c${i}` } } } })) : []),
    ],
    views: [{ id: 'v', title: 'V', diagram: 'sysml.parametric', subject: 's', nodeIds: ['s'] }],
  });
  const mkOffNames = n => ({
    schemaVersion: 2,
    id: 'moff',
    title: 'moff',
    nodes: [
      {
        id: 'cb',
        type: 'sysml.ConstraintBlock',
        label: 'Eq',
        props: { constraint: 'y = x' },
        members: [
          ...Array.from({ length: n }, (_, i) => ({ id: `qp${i}`, type: 'sysml.ConstraintParameter', label: `param_${i}`, props: { valueType: 'Real' } })),
          { id: 'cp0', type: 'sysml.ConstraintProperty', label: 'a', props: { valueType: 'Sub' } },
          { id: 'cp1', type: 'sysml.ConstraintProperty', label: 'b', props: { valueType: 'Sub' } },
        ],
      },
      { id: 'sub', type: 'sysml.ConstraintBlock', label: 'Sub', props: { constraint: 'z = 0' } },
    ],
    edges: [],
    views: [{
      id: 'v',
      title: 'V',
      diagram: 'sysml.parametric',
      subject: 'cb',
      nodeIds: ['cb'],
      layout: { cp0: [0, 0], cp1: [0, 3] },
      present: Object.fromEntries(Array.from({ length: n }, (_, i) => [`qp${i}`, { side: 'top' }])),
    }],
  });
  const interleavedMed = (mkQ, mkF, fn, runs = 3) => {
    const q = mkQ(), f = mkF();
    fn(q); fn(f);
    const tq = [], tf = [];
    let outF;
    for (let i = 0; i < runs; i++) {
      let t = performance.now(); outF = fn(f); tf.push(performance.now() - t);
      t = performance.now(); fn(q); tq.push(performance.now() - t);
    }
    const med = a => [...a].sort((x, y) => x - y)[a.length >> 1];
    const mq = med(tq), mf = med(tf);
    return [mq, mf, mf / Math.max(mq, 0.5), outF];
  };
  const [dq, df, dRatio, dOut] = interleavedMed(() => mkPar(300), () => mkPar(1200), m => describe(m, 'v'), 5);
  assert.ok(dOut.split('\n').length > 4800);
  assert.ok(dRatio <= 8, `PAR describe 300->1200: ${dq.toFixed(2)}ms -> ${df.toFixed(2)}ms (${dRatio.toFixed(2)}x)`);

  const [vq, vf, vRatio, vOut] = interleavedMed(() => mkPar(1000, { unbound: true }), () => mkPar(4000, { unbound: true }), m => validate(m), 5);
  assert.equal(vOut.length, 4000);
  assert.ok(vRatio <= 8, `PAR validate 1000->4000: ${vq.toFixed(2)}ms -> ${vf.toFixed(2)}ms (${vRatio.toFixed(2)}x)`);
  assert.deepEqual(validate(mkPar(30)), []);

  const [lq, lf, lRatio, lOut] = interleavedMed(() => mkPar(400, { edges: false }), () => mkPar(1600, { edges: false }), m => layout(m, 'v'), 3);
  assert.equal(lOut.nodes.filter(n => n.shape === 'port').length, 1600);
  assert.ok(lRatio <= 8, `PAR layout noEdge 400->1600: ${lq.toFixed(2)}ms -> ${lf.toFixed(2)}ms (${lRatio.toFixed(2)}x)`);
  assert.equal(layout(mkPar(200), 'v').edges.length, 200);

  const [nq, nf, nRatio, nOut] = interleavedMed(() => mkOffNames(100), () => mkOffNames(400), m => SYS_PAR_GEO({ model: m, view: m.views[0], pos: {}, memo: {} }), 3);
  const frameF = nOut.families.find(f => f.id === 'cb');
  assert.ok(nOut.nodes.some(x => x.shape === 'port' && x.nameBox && x.nameBox.y >= frameF.y + 28));
  assert.ok(nRatio <= 8, `SYS_PAR_NAMES off-frame 100->400: ${nq.toFixed(2)}ms -> ${nf.toFixed(2)}ms (${nRatio.toFixed(2)}x)`);

  const runTables = m => {
    const ctx = mapContext(m), v = ctx.V.v;
    const es = m.edges.filter(e => e.type === 'sysml.BindingConnector').map(e => ({ _id: e.id, id: e.id, from: e.from, to: e.props.ends.to.part, wk: 'calls' }));
    return tablesOf(ctx, v, { nodes: [{ id: 's', label: 'S' }], edges: es });
  };
  const [tq, tf, tRatio, tOut] = interleavedMed(() => mkPar(300), () => mkPar(1200), runTables, 3);
  assert.equal(tOut[1].rows.length, 1200);
  assert.ok(tRatio <= 8, `PAR tablesOf 300->1200: ${tq.toFixed(2)}ms -> ${tf.toFixed(2)}ms (${tRatio.toFixed(2)}x)`);
});

test('audit 90 [12]: sysml.parametric edits.owner, owners, and add(box) refuse reparenting into block or constraint-block subject frames and boxed members', async () => {
  const { execFileSync } = await import('node:child_process');
  const { resolve } = await import('node:path');
  await import('../src/typed/edit.js');
  const { typedEditor } = await import('../src/canvas/edit.js');
  const m = structuredClone(NEST);
  m.nodes.push(
    { id: 'prof', type: 'uml.Profile', label: 'P' },
    { id: 'st', type: 'uml.Stereotype', label: 'eq', parent: 'prof' },
    { id: 'other', type: 'sysml.Block', label: 'Other' },
    { id: 'pkg', type: 'uml.Package', label: 'Pkg' },
    { id: 'cmt', type: 'uml.Comment', label: 'note' },
    { id: 'cmtBad', type: 'uml.Comment', label: 'bad', parent: 'ebike' },
  );
  const v = m.views[0];
  v.nodeIds.push('other', 'pkg', 'cmt', 'cmtBad');
  const mv = m.views.find(x => x.id === 'model');
  mv.nodeIds.push('cmt');

  assert.equal(typeof T.owners, 'function');
  assert.equal(T.owners(m, node(m, 'cmt'), v), null);
  assert.deepEqual(T.owners(m, node(m, 'cmtBad'), v), []);
  assert.deepEqual(T.owners(m, node(m, 'st'), v), [{ id: 'prof', label: 'P' }]);
  assert.equal(T.owners(m, m.edges[0], v), null);

  for (const [vidArg, name] of [[v, 'viewObj'], [VID, 'viewId'], [undefined, 'noView']]) {
    for (const box of ['ebike', 'ebike.usable', 'ebike.emptyRange', 'ebike.empty->range-equation.range', 'range-equation.range', 'other', 'pkg']) {
      assert.match(T.edits.owner(m, vidArg, 'cmt', box)?.error || '', /cannot be owned by/, `${name}: cmt -> ${box}`);
    }
    assert.match(T.edits.owner(m, vidArg, 'other', 'ebike')?.error || '', /cannot be owned by/, `${name}: other -> ebike`);
    assert.match(T.edits.owner(m, vidArg, 'ebike', 'other')?.error || '', /cannot be owned by/, `${name}: ebike -> other`);
    assert.match(T.edits.owner(m, vidArg, 'cmt', 'noSuch')?.error || '', /^No owner /, `${name}: noSuch`);
    assert.match(T.edits.owner(m, vidArg, 'ebike.usable', 'ebike')?.error || '', /member or parameter/, `${name}: member`);
    assert.match(T.edits.owner(m, vidArg, 'ebike.empty->range-equation.range', 'ebike')?.error || '', /member or parameter/, `${name}: param`);
    assert.match(T.edits.owner(m, vidArg, m.edges[0].id, 'ebike')?.error || '', /line/, `${name}: edge`);
    assert.match(T.edits.owner(m, vidArg, 'st', 'ebike')?.error || '', /profile/, `${name}: st -> ebike`);
    assert.equal(T.edits.owner(m, vidArg, 'st', 'prof'), null, `${name}: st -> prof`);
    assert.equal(T.edits.owner(m, vidArg, 'cmtBad', null), null, `${name}: clear malformed parent`);
  }
  for (const box of ['range-model', 'range-model.u', 'range-model.capacity']) {
    assert.match(T.edits.owner(m, mv, 'cmt', box)?.error || '', /cannot be owned by/, `constraint-block subject: cmt -> ${box}`);
  }

  const E = l => T.elements.find(e => e.label === l);
  assert.ok(Array.isArray(T.edits.add(m, v, E('Constraint property'), 'city : RangeEquation', { box: 'ebike' })));
  assert.ok(Array.isArray(T.edits.add(m, v, E('Value property'), 'mass : Mass', { box: 'ebike' })));
  assert.match(T.edits.add(m, v, E('Constraint property'), 'city : RangeEquation', { box: 'ebike.usable' })?.error || '', /^Properties belong in CargoBike/);
  assert.match(T.edits.add(m, v, E('Value property'), 'mass : Mass', { box: 'ebike.emptyRange' })?.error || '', /^Properties belong in CargoBike/);

  const makeEl = tag => ({
    tagName: tag.toUpperCase(), _html: '', children: [], dataset: {}, style: {}, hidden: false,
    setAttribute() {}, removeAttribute() {}, addEventListener() {}, removeEventListener() {},
    appendChild(c) { this.children.push(c); return c; }, remove() {},
    querySelector(s) { const k = s.match(/^\.([\w-]+)$/); return k ? this.children.find(c => (c.className || '').split(/\s+/).includes(k[1])) || null : null; },
    querySelectorAll: () => [], contains: () => false,
    set innerHTML(h) { this._html = h; if (tag === 'aside') for (const [, cls] of h.matchAll(/<section class="([^"]+)"/g)) { const sec = makeEl('section'); sec.className = cls; this.children.push(sec); } },
    get innerHTML() { return this._html; },
  });
  const prevDoc = globalThis.document;
  globalThis.document = { createElement: makeEl };
  try {
    const propsHtmlFor = selId => {
      const host = makeEl('div'), st = makeEl('div'); host.appendChild(st);
      typedEditor({
        root: host, stage: st, can: () => true, model: () => m, view: () => VID,
        sel: () => ({ type: 'node', id: selId, view: VID }), picked: () => [{ type: 'node', id: selId, view: VID }],
        geo: () => layout(m, VID), cam: () => ({ s: { cx: 0, cy: 0, k: 1 } }), toWorld: (x, y) => [x, y],
        emit() {}, status() {}, say() {}, drawn: () => true, touch() {},
      }).mount();
      return host.querySelector('.um-editor')?.querySelector('.um-props')?.innerHTML || '';
    };
    assert.doesNotMatch(propsHtmlFor('cmt'), /data-owner/);
    assert.match(propsHtmlFor('cmtBad'), /<select data-f="owner" data-owner>.*<option value="">none<\/option>.*<option value="ebike" selected>CargoBike<\/option>/);
    assert.match(propsHtmlFor('st'), /<select data-f="owner" data-owner>.*<option value="prof" selected>P<\/option>/);

    const host = makeEl('div'), st = makeEl('div'); host.appendChild(st);
    const emitted = [], statuses = [];
    const ed = typedEditor({
      root: host, stage: st, can: () => true, model: () => m, view: () => VID,
      sel: () => null, picked: () => [], geo: () => layout(m, VID),
      cam: () => ({ s: { cx: 0, cy: 0, k: 1 } }), toWorld: (x, y) => [x, y],
      emit: c => emitted.push(...c), status: s => statuses.push(s), say() {}, drawn: () => true, touch() {},
    });
    assert.equal(ed.drop({ id: 'cmt', col: 0, row: 0, y: 0, h: 40 }, { col: 1, row: 1, x: 50, y: 50 }, 'ebike', null), false);
    assert.deepEqual(emitted, []);
    assert.match(statuses.at(-1) || '', /cannot be owned by/);
  } finally {
    globalThis.document = prevDoc;
  }

  const edit = steps => JSON.parse(execFileSync(process.execPath, [resolve('umlimator_edit.mjs')], { input: JSON.stringify({ model: m, steps }), encoding: 'utf8' }));
  for (const [viewId, box] of [[VID, 'ebike'], [VID, 'ebike.usable'], [VID, 'ebike.emptyRange'], [VID, 'other'], ['model', 'range-model'], ['model', 'range-model.u']]) {
    assert.match(edit([{ tool: 'add_card', view: viewId, type: 'uml.Comment', label: 'noteBox', box }]).error || '', /cannot be owned by/, `add Comment ${viewId} -> ${box}`);
    assert.match(edit([{ tool: 'move_to_box', view: viewId, id: 'cmt', box }]).error || '', /cannot be owned by/, `move cmt ${viewId} -> ${box}`);
  }
  assert.match(edit([{ tool: 'add_card', view: VID, type: 'Constraint property', label: 'city : RangeEquation', box: 'ebike.usable' }]).error || '', /Properties belong in CargoBike/);
  assert.match(edit([{ tool: 'add_card', view: VID, type: 'Value property', label: 'mass : Mass', box: 'ebike.emptyRange' }]).error || '', /Properties belong in CargoBike/);
  const cleared = edit([{ tool: 'move_to_box', view: VID, id: 'cmtBad', box: null }]);
  assert.equal(cleared.error, undefined, cleared.error);
  assert.equal(node(cleared.model, 'cmtBad').parent, undefined);
  const okCon = edit([{ tool: 'add_card', view: VID, type: 'Constraint property', label: 'city : RangeEquation', box: 'ebike' }]);
  assert.equal(okCon.error, undefined, okCon.error);
  assert.equal(mem(okCon.model, 'ebike.city')?.type, 'sysml.ConstraintProperty');
  const okVal = edit([{ tool: 'add_card', view: VID, type: 'Value property', label: 'mass : Mass', box: 'ebike' }]);
  assert.equal(okVal.error, undefined, okVal.error);
  assert.equal(mem(okVal.model, 'ebike.mass')?.type, 'sysml.ValueProperty');
});

test('audit 90 [13]: sysml.parametric edits.field enforces SYS_PAR_KEEP across string, array, and props paths', async () => {
  const { execFileSync } = await import('node:child_process');
  const { resolve } = await import('node:path');
  await import('../src/typed/edit.js');
  const { typedEditor } = await import('../src/canvas/edit.js');
  const m = structuredClone(M19);
  m.nodes.push({ id: 'mass-vt', type: 'sysml.ValueType', label: 'Mass' });
  const v = m.views[0];

  // Cross-kind retyping refused identically to edits.member and edits.rename
  for (const path of ['props.valueType', ['props', 'valueType']]) {
    for (const cb of ['UsableEnergy', 'RangeEquation']) {
      const r = T.edits.field(m, v, 'ebike.emptyRange', path, cb);
      assert.match(r?.error || '', /^A row keeps its member's kind: value emptyRange is typed by no constraint block/, `${JSON.stringify(path)} -> ${cb}`);
    }
    for (const val of ['Mass', 'Distance', 'Real', 'CargoBike', '', undefined]) {
      const r = T.edits.field(m, v, 'ebike.usable', path, val);
      assert.match(r?.error || '', /^A row keeps its member's kind: constraint property usable is typed by a constraint block/, `${JSON.stringify(path)} -> ${String(val)}`);
    }
  }
  assert.match(T.edits.field(m, v, 'ebike.emptyRange', 'props', { valueType: 'UsableEnergy' })?.error || '', /^A row keeps its member's kind:/);
  assert.match(T.edits.field(m, v, 'ebike.usable', 'props', { multiplicity: '1' })?.error || '', /^A row keeps its member's kind:/);
  assert.match(T.edits.field(m, undefined, 'ebike.emptyRange', 'props.valueType', 'UsableEnergy')?.error || '', /^A row keeps its member's kind:/);

  // Same-kind edits, ConstraintParameter edits, multiplicity, and label edits still pass
  assert.equal(T.edits.field(m, v, 'ebike.usable', 'props.valueType', 'RangeEquation'), null);
  assert.equal(T.edits.field(m, v, 'ebike.usable', ['props', 'valueType'], 'RangeEquation'), null);
  assert.equal(T.edits.field(m, v, 'ebike.emptyRange', 'props.valueType', 'Real'), null);
  assert.equal(T.edits.field(m, v, 'ebike.emptyRange', 'props.valueType', undefined), null);
  assert.equal(T.edits.field(m, v, 'ebike.emptyRange', 'props.multiplicity', '0..1'), null);
  assert.equal(T.edits.field(m, v, 'range-equation.range', 'props.valueType', 'Length'), null);
  assert.equal(T.edits.field(m, v, 'ebike.usable', 'label', 'usable2'), null);

  // typedEditor.I.field refuses cross-kind retype without emitting
  const emitted = [], statuses = [];
  const ed = typedEditor({
    root: { addEventListener() {} }, stage: { addEventListener() {} }, can: () => true,
    model: () => m, view: () => VID, picked: () => [], sel: () => null,
    geo: () => ({ byId: {}, nodes: [] }), cam: () => null,
    emit: c => emitted.push(...c), status: s => statuses.push(s), say() {}, focus() {}, touch() {},
  });
  const set = (id, path, value) => ed.field(id, path, value, () => { emitted.push({ op: 'set', id, path, value }); return true; });
  assert.equal(set('ebike.emptyRange', 'props.valueType', 'UsableEnergy'), false);
  assert.equal(set('ebike.usable', 'props.valueType', 'Mass'), false);
  assert.deepEqual(emitted, []);
  assert.equal(statuses.length, 2);
  assert.ok(statuses.every(s => /^A row keeps its member's kind:/.test(s)));
  assert.equal(set('ebike.usable', 'props.valueType', 'RangeEquation'), true);
  assert.equal(emitted.length, 1);

  // umlimator_edit.mjs set_field refuses cross-kind retype and allows same-kind retype
  const edit = steps => JSON.parse(execFileSync(process.execPath, [resolve('umlimator_edit.mjs')], { input: JSON.stringify({ model: m, steps }), encoding: 'utf8' }));
  for (const path of ['props.valueType', ['props', 'valueType']]) {
    assert.match(edit([{ tool: 'set_field', view: VID, id: 'ebike.emptyRange', path, value: 'UsableEnergy' }]).error || '', /^set_field: A row keeps its member's kind:/);
    assert.match(edit([{ tool: 'set_field', view: VID, id: 'ebike.usable', path, value: 'Mass' }]).error || '', /^set_field: A row keeps its member's kind:/);
  }
  assert.match(edit([{ tool: 'set_field', view: VID, id: 'ebike.usable', path: 'props.valueType' }]).error || '', /^set_field: A row keeps its member's kind:/);
  const okCon = edit([{ tool: 'set_field', view: VID, id: 'ebike.empty', path: 'props.valueType', value: 'UsableEnergy' }]);
  assert.equal(okCon.error, undefined, okCon.error);
  assert.equal(mem(okCon.model, 'ebike.empty').props.valueType, 'UsableEnergy');
  const okVal = edit([{ tool: 'set_field', view: VID, id: 'ebike.emptyRange', path: 'props.valueType', value: 'Real' }]);
  assert.equal(okVal.error, undefined, okVal.error);
  assert.equal(mem(okVal.model, 'ebike.emptyRange').props.valueType, 'Real');
});

test('audit 93 [2] sibling: sysml.parametric remove, rename, owner, and describe guard arrow-containing IDs', () => {
  const m = {
    schemaVersion: 2,
    nodes: [
      { id: 'blk', type: 'sysml.Block', label: 'Bike', members: [{ id: 'cp1', type: 'sysml.ConstraintProperty', label: 'eq', props: { valueType: 'Eq' } }] },
      {
        id: 'eq', type: 'sysml.ConstraintBlock', label: 'Eq',
        members: [
          { id: 'pm1', type: 'sysml.ConstraintParameter', label: 'x' },
          { id: 'sub->pm1', type: 'sysml.ConstraintParameter', label: 'frameParam' },
        ],
      },
      { id: 'ghost->pm1', type: 'uml.Comment', label: 'hello' },
    ],
    edges: [],
    views: [
      { id: 'vpar', diagram: 'sysml.parametric', subject: 'blk', nodeIds: ['blk', 'ghost->pm1'] },
      { id: 'veq', diagram: 'sysml.parametric', subject: 'eq', nodeIds: ['eq', 'ghost->pm1'] },
    ],
  };
  const v = m.views[0];
  for (const id of ['v1->pm1', 'ghost->pm1']) {
    assert.equal(T.edits.remove(m, v, [id], false), null, `remove(false) ${id}`);
    assert.equal(T.edits.remove(m, v, [id], true), null, `remove(true) ${id}`);
    assert.equal(T.edits.rename(m, v, id, 'New'), null, `rename ${id}`);
  }
  assert.equal(T.edits.owner(m, v, 'blk', 'v1->pm1').error, 'No owner "v1->pm1"');
  const desc = describe(m, 'vpar');
  assert.match(desc, /Comment: hello\./);
  assert.equal((desc.match(/Parameter x of eq\./g) || []).length, 1);

  const descEq = describe(m, 'veq');
  assert.match(descEq, /Comment: hello\./);
  assert.match(descEq, /Parameter frameParam of Eq\./);
  assert.equal((descEq.match(/Parameter x of Eq\./g) || []).length, 1);
});
