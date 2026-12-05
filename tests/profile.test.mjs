// The profile diagram, uml.profile (work package 6.3, notes/stage-6.md §4): the type's definition; the class type's look with
// the new keywords, the extension's filled triangle, «apply» and {required}; a profile as a package (a box, its title, the
// Owner field, owner-kinds, holdsLine) on the profile, class and package views; tag compartments from appliedOf; the
// validators, generalization-kinds with the stereotype kind among the classifiers; describe(), names, reading order, the
// legend, the PDF's rows and words; the editing hooks; a 30-step session saved and reopened; P1 (§12). tests/profile.html
// draws it in a browser and edits it by pointer and keyboard. Imports src/ to reach the internals; lib/umlimator-all.js
// holds the same code. The example is an inline copy of docs/diagrams/examples/07-profile.json with its tags keyed by
// stereotype (decision 21), so 6.6's move and revision break nothing here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { diagramOf } from '../src/core/registry.js';
import { diff } from '../src/map/diff.js';
import { apply } from '../src/core/apply.js';
import { history } from '../src/core/history.js';
import '../src/map/typed.js';
import { layout, check } from '../src/map/api.js';
import { mapContext } from '../src/map/context.js';
import { validate } from '../src/map/validate.js';
import { describe } from '../src/map/insight.js';
import { tablesOf } from '../src/page/print.js';
import { svgOf } from '../src/draw/svg.js';
import { classProblems } from '../src/uml/class.js';
import { ownerChoices, ownerProblems } from '../src/uml/owners.js';
import '../src/uml/package.js';
import { STY_RULES } from '../src/uml/stereotypes.js';
import { PR_RULES, prProblems } from '../src/uml/profile.js';

const T = diagramOf({ diagram: 'uml.profile' });
const N = (id, type, label, parent, more = {}) => ({ id, type: 'uml.' + type, label, ...(parent ? { parent } : {}), ...more });
const L = (id, type, from, to, more = {}) => ({ id, type: 'uml.' + type, from, to, ...more });
const P = (id, label, valueType, more = {}) => N(id, 'Property', label, null, { props: { valueType, ...more } });
const by = (m, id) => m.nodes.find(n => n.id === id);
const unid = s => s.replace(/\bg\d+-/g, 'g-');
const PROFILE = { schemaVersion: 2, title: 'Bookshop: modelling conventions', root: 'profile',
  nodes: [
    N('conventions', 'Profile', 'BookshopConventions'),
    N('mc-class', 'MetaclassReference', 'Class', 'conventions'), N('mc-property', 'MetaclassReference', 'Property', 'conventions'),
    N('entity', 'Stereotype', 'entity', 'conventions', { members: [P('entity.table', 'table', 'String')] }),
    N('aggregate-root', 'Stereotype', 'aggregateRoot', 'conventions', { members: [P('aggregate-root.boundedContext', 'boundedContext', 'String')] }),
    N('owned', 'Stereotype', 'owned', 'conventions', { members: [P('owned.team', 'team', 'String')] }),
    N('column', 'Stereotype', 'column', 'conventions', { members: [P('column.name', 'name', 'String', { multiplicity: '0..1' }), P('column.indexed', 'indexed', 'Boolean', { default: 'false' })] }),
    N('sales', 'Package', 'sales'),
    N('order', 'Class', 'Order', 'sales', { props: { stereotypes: ['aggregateRoot', 'owned'], tags: { aggregateRoot: { table: 'orders', boundedContext: 'sales' }, owned: { team: 'checkout' } } },
      members: [N('order.placedAt', 'Property', 'placedAt', null, { props: { visibility: 'private', valueType: 'Instant', stereotypes: ['column'], tags: { column: { name: 'placed_at', indexed: 'true' } } } })] }),
  ],
  edges: [
    L('entity-extends-class', 'Extension', 'entity', 'mc-class'), L('owned-extends-class', 'Extension', 'owned', 'mc-class', { props: { isRequired: true } }),
    L('column-extends-property', 'Extension', 'column', 'mc-property'), L('root-is-entity', 'Generalization', 'aggregate-root', 'entity'),
    L('sales-applies-conventions', 'ProfileApplication', 'sales', 'conventions'),
  ],
  views: [{ id: 'profile', diagram: 'uml.profile', title: 'Bookshop conventions profile', parent: null, direction: 'down',
    nodeIds: ['conventions', 'mc-class', 'mc-property', 'entity', 'aggregate-root', 'owned', 'column', 'sales', 'order'] }] };
const V = PROFILE.views[0];
const withDir = (m, direction) => { const c = structuredClone(m); c.views[0].direction = direction; return c; };

test('the definition: uml.profile is registered with its palette, its four lines, its properties, its rules and its hooks', () => {
  assert.equal(T.name, 'uml.profile');
  assert.deepEqual(T.elements.map(e => [e.type, e.label]), [['uml.Profile', 'Profile'], ['uml.Stereotype', 'Stereotype'], ['uml.MetaclassReference', 'Metaclass'], ['uml.Enumeration', 'Enumeration'], ['uml.Package', 'Package'], ['uml.Comment', 'Comment']]);
  assert.deepEqual(T.lines.map(e => [e.type, e.label]), [['uml.Extension', 'Extension'], ['uml.Generalization', 'Generalization'], ['uml.ProfileApplication', 'Profile application'], ['uml.CommentLink', 'Comment link']]);
  assert.deepEqual(T.props['uml.Extension'], [{ key: 'isRequired', label: 'Required', kind: 'bool' }]);
  assert.deepEqual(T.props['uml.Stereotype'], [{ key: 'isAbstract', label: 'Abstract', kind: 'bool' }]);
  assert.deepEqual(T.props['uml.Profile'].map(f => f.key), ['stereotypes']);
  for (const k of ['layout', 'validate', 'describe', 'boxes', 'owners', 'word', 'rows', 'rankFlip']) assert.equal(typeof T[k], 'function', k);
  assert.deepEqual(Object.keys(T.edits), ['add', 'connect', 'rename', 'field', 'owner']); // field: the Name field's clash check (audit 40); owner: a stereotype's drop (audit 44)
  for (const r of [...Object.keys(PR_RULES), ...Object.keys(STY_RULES), 'generalization-kinds', 'owner-kinds']) assert.ok(Object.hasOwn(T.rules, r), r);
  assert.deepEqual(Object.keys(PR_RULES), ['profile-owns', 'stereotype-names', 'extension-ends', 'application-ends', 'metaclass-known']);
  assert.ok(T.rankFlip({ type: 'uml.Extension' }) && T.rankFlip({ type: 'uml.Generalization' }) && !T.rankFlip({ type: 'uml.ProfileApplication' }));
  assert.deepEqual(['uml.Stereotype', 'uml.Enumeration', 'uml.Class', 'uml.MetaclassReference', 'uml.Profile'].map(t => T.member.holds({ type: t })), [true, true, false, false, false]);
});

test('07-profile.json (inline, tags keyed by stereotype) validates clean and lays out clean, down and right; down when the view says nothing; drawn twice from one memo, the same markup', () => {
  assert.deepEqual(validate(PROFILE), []);
  for (const d of ['down', 'right']) { const m = withDir(PROFILE, d); assert.deepEqual(check(m, 'profile'), [], d); assert.equal(layout(m, 'profile').direction ?? d, d); }
  const plain = structuredClone(PROFILE); delete plain.views[0].direction;
  const g = layout(plain, 'profile'), at = id => g.byId[id];
  assert.ok(at('mc-class').y + at('mc-class').h < at('entity').y && at('entity').y + at('entity').h < at('aggregate-root').y, 'down: the metaclass above the stereotype, the general above its specialization');
  assert.equal(unid(svgOf(g)), unid(svgOf(layout(PROFILE, 'profile'))), 'down by default');
  const memos = {}, first = mapContext(PROFILE, { memos }).buildView('profile'), nodes = JSON.stringify(memos.profile.g.nodes);
  const second = mapContext(PROFILE, { memos }).buildView('profile');
  assert.equal(memos.profile.runs, 1); assert.equal(unid(second.markup), unid(first.markup)); assert.equal(JSON.stringify(memos.profile.g.nodes), nodes, 'the geometry is not edited after the layout');
});

test('drawing (§4.1): a profile a box with «profile»; stereotypes «stereotype» with their tag definitions; metaclasses «metaclass» with no compartment; an extension\'s filled triangle and {required}; «apply»; an element\'s tag compartments and its members that apply one', () => {
  const g = layout(PROFILE, 'profile'), s = svgOf(g), fam = id => g.families.find(f => f.id === id);
  assert.equal(fam('conventions').title, '«profile» BookshopConventions'); assert.equal(fam('conventions').aria, 'Profile BookshopConventions, holding 6 elements');
  assert.equal(fam('sales').title, 'sales');
  const n = id => g.byId[id];
  assert.deepEqual(n('entity').stereotypes, ['stereotype']); assert.deepEqual(n('entity').compartments.map(c => [c.name, c.members.map(m => m.label)]), [['attributes', ['table']]]);
  assert.deepEqual(n('mc-class').stereotypes, ['metaclass']); assert.deepEqual(n('mc-class').compartments, []);
  assert.deepEqual(n('order').compartments.map(c => c.members.map(m => m.label)), [['«aggregateRoot»', 'table = orders', 'boundedContext = sales'], ['«owned»', 'team = checkout'],
    ['«column» - placedAt: Instant {name = placed_at, indexed = true}']]);
  assert.match(s, /class="c-row"[^>]*>table = orders<\/text>/);
  const edge = id => g.edges.find(e => e.id === id);
  assert.deepEqual(edge('entity-extends-class').end, { from: 'none', to: 'filled-triangle' });
  assert.equal(edge('owned-extends-class').label, '{required}'); assert.equal(edge('entity-extends-class').label, undefined);
  assert.deepEqual(edge('sales-applies-conventions').end, { from: 'none', to: 'open', dashed: true }); assert.equal(edge('sales-applies-conventions').label, '«apply»');
  assert.match(s, /<marker id="[^"]*-filled-triangle-[^"]*"[^>]*><path d="M0 0L13 7L0 14Z" fill="(?!var\(--um-stage-bg\))/, 'the triangle filled with the line\'s colour');
  assert.deepEqual(g.legend.map(l => /<b>([^<]+)<\/b>/.exec(l)[1]), ['Generalization', 'Extension', 'Profile application']);
  assert.match(g.legend[1], /<path d="M16 3L26 8L16 13Z" fill="var\(--um-muted\)"\/><\/g><\/svg><b>Extension</, 'the extension\'s glyph, a filled triangle');
  // a default drawn, a required tag missing as ?, an optional one unset left out; a required stereotype supplied by the tool gets a compartment
  const m = structuredClone(PROFILE); by(m, 'order').props.tags = { aggregateRoot: { boundedContext: 'sales' } }; delete by(m, 'order').members[0].props.tags;
  m.nodes.push(N('line', 'Class', 'OrderLine', 'sales')); m.views[0].nodeIds.push('line');
  const h = layout(m, 'profile');
  assert.deepEqual(h.byId.order.compartments.map(c => c.members.map(x => x.label)), [['«aggregateRoot»', 'table = ?', 'boundedContext = sales'], ['«owned»', 'team = ?'], ['«column» - placedAt: Instant {indexed = false}']]);
  assert.deepEqual(h.byId.line.compartments.map(c => c.members.map(x => x.label)), [['«owned»', 'team = ?']], 'the required «owned», supplied');
  assert.deepEqual(h.byId.line.stereotypes, [], 'drawn over the name: stored stereotypes only');
});

test('names (A1), the reading order and describe(): each stereotype\'s extensions and tags, each element\'s stereotypes, required ones too, and tags', () => {
  const g = layout(PROFILE, 'profile'), s = svgOf(g);
  assert.equal(g.byId.owned.aria, 'Stereotype owned, extends Class {required}, team: String');
  assert.equal(g.byId['aggregate-root'].aria, 'Stereotype aggregateRoot, a kind of «entity», boundedContext: String');
  assert.equal(g.byId['mc-class'].aria, 'Metaclass Class, extended by «entity», extended by «owned»');
  assert.equal(g.byId.order.aria, 'Class Order: «aggregateRoot» table = orders, boundedContext = sales; «owned» required team = checkout; - placedAt: Instant: «column» name = placed_at, indexed = true');
  assert.match(s, /data-shape="classifier" tabindex="-1" role="img" aria-label="Stereotype owned, extends Class \{required\}, team: String"/, 'the drawn node says it');
  assert.equal(g.edges.find(e => e.id === 'owned-extends-class').aria, 'Extension from owned to Class: {required}');
  assert.deepEqual(g.order, ['conventions', 'mc-class', 'mc-property', 'entity', 'aggregate-root', 'owned', 'column', 'sales', 'order', ...PROFILE.edges.map(e => e.id)]);
  const d = describe(PROFILE, 'profile').split('\n');
  assert.equal(d[0], 'Bookshop conventions profile: a profile diagram of 9 elements and 5 lines.');
  assert.equal(d[1], 'Profile BookshopConventions, holding 6 elements.');
  assert.equal(d[4], 'Stereotype entity, extends Class, table: String.');
  assert.equal(d.at(-1), 'Profile application from sales to BookshopConventions: «apply».');
  assert.equal(d.length, 1 + 9 + 5);
  const ab = structuredClone(PROFILE); by(ab, 'entity').props = { isAbstract: true }; delete ab.views[0].nodeIds.splice(ab.views[0].nodeIds.indexOf('order'), 1);
  assert.equal(layout(ab, 'profile').byId.entity.aria, 'Stereotype entity (abstract), extends Class, table: String');
});

test('an open package\'s and an enumeration\'s stereotypes and tags (§4.1, §4.4): a box\'s title over its name, the required ones too, its tags in its name and describe(); an enumeration\'s tag compartments over its literals, drawn as said', () => {
  const m = structuredClone(PROFILE);
  m.nodes.push(N('layer', 'Stereotype', 'layer', 'conventions', { members: [P('layer.tier', 'tier', 'String')] }), N('mc-package', 'MetaclassReference', 'Package', 'conventions'),
    N('coded', 'Stereotype', 'coded', 'conventions', { members: [P('coded.code', 'code', 'String')] }), N('mc-enum', 'MetaclassReference', 'Enumeration', 'conventions'),
    N('tier', 'Enumeration', 'Tier', 'sales', { props: { stereotypes: ['coded'], tags: { coded: { code: 'T' } } }, members: [N('tier.a', 'EnumerationLiteral', 'A')] }));
  m.edges.push(L('layer-ext', 'Extension', 'layer', 'mc-package', { props: { isRequired: true } }), L('coded-ext', 'Extension', 'coded', 'mc-enum'));
  by(m, 'sales').props = { tags: { layer: { tier: 'web' } } }; m.views[0].nodeIds.push('layer', 'mc-package', 'coded', 'mc-enum', 'tier');
  const g = layout(m, 'profile'), sales = g.families.find(f => f.id === 'sales'), want = 'Package sales, holding 2 elements: «layer» required tier = web';
  assert.equal(sales.title, '«layer» sales', 'the required «layer», supplied, over the name'); assert.equal(sales.aria, want);
  assert.equal(T.boxes(m, m.views[0]).find(b => b.id === 'sales').aria, want);
  assert.ok(describe(m, 'profile').split('\n').includes(want + '.'));
  assert.deepEqual(g.byId.tier.compartments.map(c => c.members.map(x => x.label)), [['«coded»', 'code = T'], ['A']]);
  assert.equal(g.byId.tier.aria, 'Enumeration Tier: «coded» code = T; A', 'its tags, then the literal drawn under them (audit 27)');
  assert.match(svgOf(g), /class="c-row"[^>]*>code = T<\/text>/, 'the compartment the name says is drawn');
  assert.deepEqual(validate(m), []);
});

test('the PDF\'s tables (§9): a profile\'s, a stereotype\'s and a metaclass\'s word and rows; any element\'s stereotypes and tags; null where the class rows serve', () => {
  assert.deepEqual(['conventions', 'entity', 'mc-class', 'order', 'sales', 'nowhere'].map(id => T.word(PROFILE, id)), ['Profile', 'Stereotype', 'Metaclass', null, null, null]);
  const ab = structuredClone(PROFILE); by(ab, 'entity').props = { isAbstract: true }; assert.equal(T.word(ab, 'entity'), 'Stereotype (abstract)');
  assert.deepEqual(T.rows(PROFILE, V, 'conventions'), ['metaclass Class', 'metaclass Property', '«entity»', '«aggregateRoot»', '«owned»', '«column»', 'applied to sales']);
  assert.deepEqual(T.rows(PROFILE, V, 'owned'), ['extends Class {required}', 'team: String']);
  assert.deepEqual(T.rows(PROFILE, V, 'aggregate-root'), ['a kind of «entity»', 'boundedContext: String']);
  assert.deepEqual(T.rows(PROFILE, V, 'mc-property'), ['extended by «column»']);
  assert.deepEqual(T.rows(PROFILE, V, 'order'), ['«aggregateRoot» table = orders, boundedContext = sales', '«owned» required team = checkout', '- placedAt: Instant: «column» name = placed_at, indexed = true']);
  assert.equal(T.rows(PROFILE, V, 'sales'), null); assert.equal(T.rows(PROFILE, V, 'nowhere'), null);
});

// ---- §4.2: validators, each with a passing and a failing case
const BREAKS = {
  'profile-owns': m => { by(m, 'column').parent = 'sales'; return ['column', 'sales']; },
  'stereotype-names': m => { m.nodes.push(N('entity2', 'Stereotype', 'Entity', 'conventions')); return ['entity', 'entity2']; },
  'extension-ends': m => { m.edges.push(L('bad', 'Extension', 'mc-class', 'entity')); return ['bad', 'mc-class', 'entity']; },
  'application-ends': m => { m.edges.push(L('bad', 'ProfileApplication', 'order', 'conventions')); return ['bad', 'order', 'conventions']; },
  'metaclass-known': m => { by(m, 'mc-property').label = 'Propertie'; by(m, 'order').members[0].props.stereotypes = []; delete by(m, 'order').members[0].props.tags; return ['mc-property']; },
};
test('validators (§4.2): the example breaks none; each rule fails on a model that breaks it, naming its rule and its elements, at its level, through validate() too', () => {
  assert.deepEqual(T.validate(PROFILE, V), []);
  for (const [rule, broke] of Object.entries(BREAKS)) {
    const m = structuredClone(PROFILE), ids = broke(m), got = prProblems(m);
    assert.deepEqual(got.map(p => p.rule), [rule], `${rule}: ${JSON.stringify(got)}`);
    const [p] = got;
    assert.match(p.message, new RegExp('^' + rule + ': '));
    assert.equal(p.level, rule === 'metaclass-known' ? 'warning' : 'error', rule);
    assert.deepEqual([...p.ids].sort(), [...ids].sort(), rule);
    assert.ok(validate(m).some(q => q.rule === rule && q.path === p.path), `${rule}: in validate()`);
  }
  assert.equal(prProblems(Object.assign(structuredClone(PROFILE), { nodes: [...PROFILE.nodes, N('entity2', 'Stereotype', 'Entity', 'conventions')] }))[0].message, 'stereotype-names: "Entity" and "entity" are one name in "BookshopConventions" (entity, entity2)');
  // two profiles of one label, which Profile::name could not tell apart; one name in two profiles is fine
  const two = structuredClone(PROFILE); two.nodes.push(N('p2', 'Profile', 'BookshopConventions'), N('e2', 'Stereotype', 'entity', 'p2'));
  assert.deepEqual(prProblems(two).map(p => [p.rule, p.ids]), [['stereotype-names', ['conventions', 'p2']]]);
  const ok = structuredClone(PROFILE); ok.nodes.push(N('p2', 'Profile', 'Other'), N('e2', 'Stereotype', 'entity', 'p2')); assert.deepEqual(prProblems(ok), []);
  // a metaclass reference with no owner; an application from a profile (a package) passes; extension-ends names "nothing" for a lost end
  const lost = structuredClone(PROFILE); delete by(lost, 'mc-property').parent; lost.nodes.push(N('p2', 'Profile', 'Other')); lost.edges.push(L('pp', 'ProfileApplication', 'p2', 'conventions'), L('x', 'Extension', 'entity', 'gone'));
  assert.deepEqual(prProblems(lost).map(p => p.message), ['profile-owns: metaclass "Property" is owned by no profile', 'extension-ends: x runs from "entity" (stereotype) to "gone" (nothing): from a stereotype to a metaclass']);
  // a profile applying itself
  const self = structuredClone(PROFILE); self.edges.push(L('pp', 'ProfileApplication', 'conventions', 'conventions'));
  assert.deepEqual(prProblems(self).map(p => [p.message, p.ids]), [['application-ends: pp runs from "BookshopConventions" (profile) to "BookshopConventions" (profile): from a package to a profile other than itself', ['pp', 'conventions']]]);
  // the abstract metaclasses of the table are known
  for (const name of ['Classifier', 'Element', 'NamedElement', 'Component', 'Lifeline']) { const m = structuredClone(PROFILE); by(m, 'mc-property').label = name; by(m, 'order').members[0].props.stereotypes = []; delete by(m, 'order').members[0].props.tags;
    assert.deepEqual(prProblems(m), [], name); }
});

test('generalization-kinds (§4.2, Q2): a stereotype is a classifier kind of its own, so a stereotype specializes a stereotype, and no other kind', () => {
  assert.deepEqual(classProblems(PROFILE), []);
  for (const k of ['uml.Class', 'uml.Interface', 'uml.Enumeration', 'uml.DataType', 'uml.PrimitiveType', 'uml.MetaclassReference', 'uml.Package']) for (const [a, b] of [['uml.Stereotype', k], [k, 'uml.Stereotype']]) {
    const got = classProblems({ nodes: [{ id: 'x', type: a }, { id: 'y', type: b }], edges: [{ id: 'g', type: 'uml.Generalization', from: 'x', to: 'y' }] });
    assert.deepEqual(got.map(p => [p.rule, p.ids]), [['generalization-kinds', ['g', 'x', 'y']]], a + ' → ' + b); }
  // in a class view of the same model, as the atlas will have (Q2)
  const m = structuredClone(PROFILE); m.views.push({ id: 'c', diagram: 'uml.class', nodeIds: ['order'] });
  assert.deepEqual(validate(m), []);
});

test('a profile is a package to the class, package and object views (§4.1): a box with «profile», its title and name, owner-kinds, holdsLine, the Owner field; the lines\' looks and words', () => {
  const m = structuredClone(PROFILE); m.nodes.push(N('level', 'Enumeration', 'Level', 'conventions'));
  m.views.push({ id: 'pk', diagram: 'uml.package', nodeIds: ['conventions', 'sales', 'level'] }, { id: 'pk2', diagram: 'uml.package', nodeIds: ['conventions', 'sales'] },
    { id: 'cl', diagram: 'uml.class', nodeIds: ['entity', 'mc-class', 'conventions', 'level'], edges: ['entity-extends-class', 'sales-applies-conventions'] });
  assert.deepEqual(ownerProblems(m), [], 'an enumeration owned by a profile is owned by a package');
  assert.deepEqual(validate(m).filter(p => !['line-inside'].includes(p.rule)), []);
  const g = layout(m, 'pk');
  assert.equal(g.families.find(f => f.id === 'conventions').title, '«profile» BookshopConventions');
  assert.equal(g.edges.find(e => e.id === 'sales-applies-conventions').label, '«apply»', 'a package view with no lines listed draws the application');
  assert.deepEqual(check(m, 'pk'), []);
  const closed = layout(m, 'pk2');
  assert.deepEqual(closed.byId.conventions.stereotypes, ['profile']); assert.equal(closed.byId.conventions.shape, 'package');
  assert.equal(closed.byId.conventions.aria, 'Profile BookshopConventions (closed)');
  assert.match(describe(m, 'pk2'), /^Package sales \(closed\); applies BookshopConventions\.$/m);
  const c = layout(m, 'cl');
  assert.deepEqual(c.byId.entity.stereotypes, ['stereotype']); assert.deepEqual(c.byId['mc-class'].compartments, []);
  assert.deepEqual(c.edges.map(e => [e.id, e.end.to]), [['entity-extends-class', 'filled-triangle']], 'a line from a box to what it holds is not drawn');
  // holdsLine: a line from a profile box to its stereotype is one the box holds
  const inside = structuredClone(m); inside.edges.push(L('dep', 'Dependency', 'conventions', 'entity')); inside.views.find(v => v.id === 'cl').edges.push('dep');
  assert.ok(validate(inside).some(p => p.rule === 'line-inside' && p.ids.includes('dep')));
  // the Owner field: packages and profiles for a class; profiles only for a stereotype or a metaclass
  assert.deepEqual(ownerChoices(m, by(m, 'order')).map(o => o.id), ['conventions', 'sales']);
  assert.deepEqual(ownerChoices(m, by(m, 'entity')).map(o => o.id), ['conventions']);
  assert.deepEqual(ownerChoices(m, by(m, 'mc-class')).map(o => o.label), ['BookshopConventions']);
  assert.equal(ownerChoices(m, m.edges[0]), null);
});

// ---- §4.3: editing
test('add (§4.3): a stereotype, a metaclass or an enumeration goes into the profile selected, or the one holding what is selected, else the view\'s first; none: said; a metaclass not in the table offers the nearest names', () => {
  const at = sel => ({ sel }), E = t => ({ type: 'uml.' + t });
  const m = structuredClone(PROFILE); m.nodes.push(N('p2', 'Profile', 'Other')); m.views[0].nodeIds.push('p2');
  assert.deepEqual(T.edits.add(m, m.views[0], E('Stereotype'), 'audited', at(['p2'])), [{ op: 'add', element: { id: 'stereotype1', type: 'uml.Stereotype', label: 'audited', parent: 'p2' }, view: 'profile' }]);
  assert.equal(T.edits.add(m, m.views[0], E('Stereotype'), 'x', at(['entity']))[0].element.parent, 'conventions', 'the profile holding the stereotype selected');
  assert.equal(T.edits.add(m, m.views[0], E('Enumeration'), 'Level', at(['order']))[0].element.parent, 'conventions', 'the view\'s first');
  assert.equal(T.edits.add(m, m.views[0], E('Enumeration'), 'Level', null)[0].element.parent, 'conventions');
  assert.deepEqual(T.edits.add(m, m.views[0], E('MetaclassReference'), 'Component', null), [{ op: 'add', element: { id: 'metaclass1', type: 'uml.MetaclassReference', label: 'Component', parent: 'conventions' }, view: 'profile' }]);
  const r = T.edits.add(m, m.views[0], E('MetaclassReference'), 'Clas', at(['p2']));
  assert.equal(r.pick[0], 'Class'); assert.equal(r.pick.length, 6);
  assert.deepEqual(r.then(0), [{ op: 'add', element: { id: 'metaclass1', type: 'uml.MetaclassReference', label: 'Class', parent: 'p2' }, view: 'profile' }]);
  assert.equal(T.edits.add(m, m.views[0], E('MetaclassReference'), 'operation', null).pick[0], 'Operation', 'either case');
  for (const t of ['Profile', 'Package', 'Comment']) assert.equal(T.edits.add(m, m.views[0], E(t), 'x', null), null, t);
  for (const no of [undefined, '']) assert.deepEqual(T.edits.add(m, m.views[0], E('MetaclassReference'), no, null), [{ op: 'add', element: { id: 'metaclass1', type: 'uml.MetaclassReference', parent: 'conventions' }, view: 'profile' }], 'no name: added unnamed');
  const none = { schemaVersion: 2, nodes: [N('s', 'Package', 's')], edges: [], views: [{ id: 'v', diagram: 'uml.profile', nodeIds: ['s'] }] };
  assert.deepEqual(T.edits.add(none, none.views[0], E('Stereotype'), 'x', null), { error: 'Add a profile first' });
  // what add gives applies and validates, and is drawn in the profile's box
  const n = apply(m, T.edits.add(m, m.views[0], E('Stereotype'), 'audited', at(['conventions'])));
  assert.deepEqual(validate(n), []); assert.ok(layout(n, 'profile').families.find(f => f.id === 'conventions').nodeIds.includes('stereotype1'));
});

test('connect (§4.3): an extension from a stereotype to a metaclass, an application from a package to a profile, a generalization between stereotypes; any other is refused in the rule\'s words', () => {
  const c = (from, to, t) => T.edits.connect(PROFILE, V, from, to, null, { type: 'uml.' + t });
  assert.equal(c('column', 'mc-class', 'Extension'), null); assert.deepEqual(c('sales', 'conventions', 'ProfileApplication'), { error: 'sales applies BookshopConventions already' }); // audit 68
  const bare = structuredClone(PROFILE); bare.edges = bare.edges.filter(e => e.id !== 'sales-applies-conventions');
  assert.equal(T.edits.connect(bare, bare.views[0], 'sales', 'conventions', null, { type: 'uml.ProfileApplication' }), null, 'a package that does not apply it yet');
  assert.deepEqual(c('conventions', 'conventions', 'ProfileApplication'), { error: 'A profile application runs from a package to a profile other than itself' });
  const two = structuredClone(PROFILE); two.nodes.push(N('p2', 'Profile', 'Other'));
  assert.equal(T.edits.connect(two, V, 'p2', 'conventions', null, { type: 'uml.ProfileApplication' }), null, 'a profile is a package');
  assert.equal(c('owned', 'entity', 'Generalization'), null); assert.deepEqual(c('order', 'entity', 'CommentLink'), { error: 'A comment link runs from a comment' }); // no comment at either end (audit 44)
  assert.deepEqual(c('mc-class', 'column', 'Extension'), { error: 'An extension runs from a stereotype to a metaclass' });
  assert.deepEqual(c('column', 'order', 'Extension'), { error: 'An extension runs from a stereotype to a metaclass' });
  assert.deepEqual(c('order', 'conventions', 'ProfileApplication'), { error: 'A profile application runs from a package to a profile' });
  assert.deepEqual(c('sales', 'entity', 'ProfileApplication'), { error: 'A profile application runs from a package to a profile' });
  assert.deepEqual(c('order', 'entity', 'Generalization'), { error: 'A generalization here joins two stereotypes' });
  // the line the default then adds validates; isRequired and isAbstract are set as the panel's bool fields set them
  const m = apply(PROFILE, [{ op: 'add', element: L('ext1', 'Extension', 'column', 'mc-class'), view: 'profile' }, { op: 'set', id: 'ext1', path: 'props.isRequired', value: true }]);
  assert.deepEqual(validate(m).filter(p => p.level === 'error'), []);
  assert.ok(layout(m, 'profile').byId.order.compartments.some(c => c.members[0].label === '«column»'), '«column», now required on Class, is supplied to Order');
  const a = apply(PROFILE, [{ op: 'set', id: 'entity', path: 'props.isAbstract', value: true }]);
  assert.deepEqual(validate(a), [], 'Order applies the specialization, not «entity»');
  assert.match(svgOf(layout(a, 'profile')), /class="c-name"[^>]*font:italic 600[^>]*data-o="entity"/, 'an abstract stereotype\'s name in italics');
});

test('members (§4.3): a stereotype\'s tag definitions in the class type\'s member syntax, through member.add and member.edit; an enumeration\'s literals', () => {
  const M = T.member, st = by(PROFILE, 'entity');
  assert.deepEqual(M.add('schema: String [0..1] = public', st), { type: 'uml.Property', label: 'schema', props: { valueType: 'String', multiplicity: '0..1', default: 'public' } });
  assert.equal(M.add('LOW', { type: 'uml.Enumeration' }).type, 'uml.EnumerationLiteral');
  assert.equal(M.print(st.members[0]), 'table: String');
  const m = apply(PROFILE, M.edit(st.members[0], 'table: String [0..1]').commands);
  assert.deepEqual(by(m, 'entity').members[0].props, { valueType: 'String', multiplicity: '0..1' });
  assert.deepEqual(validate(m), []);
  const n = apply(PROFILE, [{ op: 'add', element: { id: 'entity.schema', ...M.add('schema: Integer', st) }, owner: 'entity' }]);
  assert.deepEqual(validate(n).map(p => p.rule), ['tag-required'], 'Order\'s «aggregateRoot» inherits the new required tag, and sets none: warned');
  assert.deepEqual(M.edit(st.members[0], 'table String'), { error: '"table String" is not a member: "String" is left over: write name: Type [multiplicity] = default' });
});

test('tags edited (§5.7) redraw the compartment: a tag set through the panel\'s path, one emptied', () => {
  const m = apply(PROFILE, [{ op: 'set', id: 'order', path: ['props', 'tags', 'owned', 'team'], value: 'fulfilment' }]);
  assert.deepEqual(layout(m, 'profile').byId.order.compartments[1].members.map(x => x.label), ['«owned»', 'team = fulfilment']);
  const e = apply(PROFILE, [{ op: 'set', id: 'order', path: ['props', 'tags', 'owned', 'team'], value: undefined }]);
  assert.deepEqual(layout(e, 'profile').byId.order.compartments[1].members.map(x => x.label), ['«owned»', 'team = ?']);
  assert.deepEqual(validate(e).map(p => p.rule), ['tag-required']);
});

test('save and reopen (DoD 6): a 30-step session undoes and redoes to byte-identical models, and reopening its saved JSON midway ends where the session does', () => {
  const steps = [];
  for (let i = 0; i < 5; i++) steps.push(
    [{ op: 'add', element: N(`s${i}`, 'Stereotype', `audited${i}`, 'conventions', { members: [P(`s${i}.by`, 'by', 'String', { multiplicity: '0..1' })] }), view: 'profile' }],
    [{ op: 'add', element: N(`m${i}`, 'MetaclassReference', ['Component', 'Operation', 'Package', 'Interface', 'Association'][i], 'conventions'), view: 'profile' }],
    [{ op: 'add', element: L(`x${i}`, 'Extension', `s${i}`, `m${i}`), view: 'profile' }],
    [{ op: 'add', element: L(`g${i}`, 'Generalization', `s${i}`, 'entity'), view: 'profile' }],
    [[{ op: 'set', id: `x${i}`, path: 'props.isRequired', value: true }], [{ op: 'set', id: 'order', path: ['props', 'tags', 'owned', 'team'], value: `team ${i}` }], [{ op: 'set', id: `s${i}`, path: 'label', value: `renamed${i}` }]][i % 3],
    [[{ op: 'hide', id: `s${i}`, view: 'profile' }], [{ op: 'delete', id: `m${i}` }], [{ op: 'set', id: `s${i}`, path: 'props.isAbstract', value: true }]][i % 3]);
  assert.equal(steps.length, 30);
  const h = history(PROFILE), seen = [JSON.stringify(h.model)];
  for (const s of steps) { h.push(apply(h.model, s)); seen.push(JSON.stringify(h.model)); assert.deepEqual(validate(h.model).filter(p => p.level === 'error'), [], `step ${seen.length - 1}`); }
  for (let i = 29; i >= 0; i--) assert.equal(JSON.stringify(h.undo()), seen[i], `undo to ${i}`);
  for (let i = 1; i <= 30; i++) assert.equal(JSON.stringify(h.redo()), seen[i], `redo to ${i}`);
  const reopened = steps.slice(15).reduce((m, s) => apply(m, s), JSON.parse(seen[15]));
  assert.equal(JSON.stringify(reopened), seen[30]);
  const memos = {}, draw = (m, o) => unid(mapContext(m, o).buildView('profile').markup);
  let session; for (let i = 1; i <= 30; i++) session = draw(JSON.parse(seen[i]), { memos });
  assert.ok(memos.profile.runs > 1);
  assert.equal(session, draw(reopened));
  assert.equal(describe(reopened, 'profile'), describe(JSON.parse(seen[30]), 'profile'));
});

// §11, §12: 3 profiles, 40 stereotypes, 50 metaclass references and applied elements, 60 lines: per profile 3 metaclasses and
// 13 or 14 stereotypes (a chain of generalizations), each extending one; 41 classes in 3 packages, each applying the profile
// of its package and one or two of its stereotypes with a tag
const STRESS = (() => {
  const nodes = [], edges = [], ids = [], metas = ['Class', 'Property', 'Classifier'];
  for (let p = 0; p < 3; p++) { nodes.push(N(`p${p}`, 'Profile', `Profile${p}`), N(`pk${p}`, 'Package', `package${p}`)); edges.push(L(`a${p}`, 'ProfileApplication', `pk${p}`, `p${p}`));
    metas.forEach((t, k) => nodes.push(N(`p${p}m${k}`, 'MetaclassReference', t, `p${p}`))); }
  for (let s = 0; s < 40; s++) { const p = s % 3, prev = s - 3;
    nodes.push(N(`s${s}`, 'Stereotype', `stereo${s}`, `p${p}`, { members: [P(`s${s}.t`, `tag${s}`, s % 2 ? 'Integer' : 'String', { multiplicity: '0..1' })] }));
    edges.push(L(`x${s}`, 'Extension', `s${s}`, `p${p}m${s % 2 ? 2 : 0}`));
    if (prev >= 0 && edges.filter(e => e.type === 'uml.Generalization').length < 17) edges.push(L(`g${s}`, 'Generalization', `s${s}`, `s${prev}`)); }
  for (let c = 0; c < 41; c++) { const p = c % 3, s = p + 3 * (c % 13);
    nodes.push(N(`c${c}`, 'Class', `Class${c}`, `pk${p}`, { props: { stereotypes: [`stereo${s}`], tags: { [`stereo${s}`]: { [`tag${s}`]: s % 2 ? String(c) : `value ${c}` } } } })); ids.push(`c${c}`); }
  return { schemaVersion: 2, nodes, edges, views: [{ id: 'all', diagram: 'uml.profile', nodeIds: nodes.map(n => n.id) }] };
})();
test('P1 (§12): on 3 profiles, 40 stereotypes, 50 metaclass references and applied elements and 60 lines, a full layout, a tag value set and a stereotype added, laid out and drawn under CI\'s 1 s ceiling, the 100 ms target printed (CPU, best of seven) (timed)', () => {
  assert.equal(STRESS.nodes.filter(n => n.type === 'uml.Stereotype').length, 40); assert.equal(STRESS.nodes.filter(n => ['uml.MetaclassReference', 'uml.Class'].includes(n.type)).length, 50);
  assert.equal(STRESS.edges.length, 60); assert.deepEqual(validate(STRESS), []);
  const timed = f => { const c = process.cpuUsage(); f(); const u = process.cpuUsage(c); return (u.user + u.system) / 1000; };
  const memos = {}, draw = m => mapContext(m, { memos }).buildView('all');
  draw(STRESS);
  const runs = [0, 1, 2, 3, 4, 5, 6].map(k => { const r = { full: timed(() => mapContext(STRESS).buildView('all')),
    tag: timed(() => draw(apply(STRESS, [{ op: 'set', id: 'c4', path: ['props', 'tags', 'stereo4', 'tag4'], value: 'x'.repeat(4 + k) }]))),
    stereo: timed(() => draw(apply(STRESS, [{ op: 'set', id: 'c7', path: 'props.stereotypes', value: ['stereo7', `stereo${[1, 4, 10, 13, 16, 19, 22][k]}`] }]))) };
    return r; });
  const best = k => Math.min(...runs.map(r => r[k]));
  assert.ok(best('full') < 1000, `full layout ${best('full')} ms`);
  assert.ok(best('tag') < 1000, `a tag value ${best('tag')} ms`); assert.ok(best('stereo') < 1000, `a stereotype added ${best('stereo')} ms`);
  console.log(`# P1 target 100 ms: a tag value set ${best('tag').toFixed(1)} ms, a stereotype added ${best('stereo').toFixed(1)} ms; full layout ${best('full').toFixed(1)} ms`);
});

test('validate() of a 3,000-deep stereotype chain listed most specialized first: tag definitions gathered without recursion (audit 2)', () => {
  const nodes = [{ id: 'P', type: 'uml.Profile', label: 'P' }, { id: 'pk', type: 'uml.Package', label: 'pk' }, { id: 'mc', type: 'uml.MetaclassReference', label: 'Class', parent: 'P' }];
  const edges = [{ id: 'app', type: 'uml.ProfileApplication', from: 'pk', to: 'P' }, { id: 'ex', type: 'uml.Extension', from: 's0', to: 'mc' }];
  for (let i = 2999; i >= 0; i--) nodes.push({ id: 's' + i, type: 'uml.Stereotype', label: 'S' + i, parent: 'P' });
  for (let i = 1; i < 3000; i++) edges.push({ id: 'g' + i, type: 'uml.Generalization', from: 's' + i, to: 's' + (i - 1) });
  assert.deepEqual(validate({ schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'uml.profile', nodeIds: ['P'] }] }), []);
});
test('audit 9: a closed package on a profile view draws the required stereotype its profile supplies', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'P', type: 'uml.Profile', label: 'Arch' },
    { id: 'mod', type: 'uml.Stereotype', label: 'module', parent: 'P', members: [{ id: 'team', type: 'uml.Property', label: 'team', props: { valueType: 'String', default: 'core' } }] },
    { id: 'pk', type: 'uml.MetaclassReference', label: 'Package', parent: 'P' }, { id: 'app', type: 'uml.Package', label: 'app' }, { id: 'cat', type: 'uml.Package', label: 'catalog', parent: 'app' }],
  edges: [{ id: 'ext', type: 'uml.Extension', from: 'mod', to: 'pk', props: { isRequired: true } }, { id: 'ap', type: 'uml.ProfileApplication', from: 'app', to: 'P' }],
  views: [{ id: 'v', diagram: 'uml.profile', nodeIds: ['P', 'mod', 'pk', 'cat'] }] };
  const n = layout(m, 'v').nodes.find(x => x.id === 'cat');
  assert.equal(n.shape, 'package'); assert.deepEqual(n.stereotypes, ['module']); assert.match(n.aria, /«module» required team = core/);
});
test('audit 9: member-kinds: a profile and a metaclass reference hold no members, as a package', () => {
  for (const t of ['uml.Profile', 'uml.MetaclassReference']) {
    const m = { schemaVersion: 2, nodes: [{ id: 'P', type: t, label: 'Arch', members: [{ id: 'P.a', type: 'uml.Property', label: 'version' }] }], edges: [] };
    assert.deepEqual(classProblems(m).map(p => p.rule), ['member-kinds'], t);
  }
});

test('audit 17: a member\'s standard or unresolved stereotypes stay in its row and its PDF row; its profile ones are written once', () => {
  const m = structuredClone(PROFILE), x = by(m, 'order').members[0];
  x.props.stereotypes = ['document', 'column', 'BookshopConventions::column', 'nowhere'];
  const g = layout(m, 'profile'), rows = g.byId.order.compartments.at(-1).members.map(r => r.label);
  assert.deepEqual(rows, ['«column» «document» «nowhere» - placedAt: Instant {name = placed_at, indexed = true}']);
  assert.match(T.rows(m, m.views[0], 'order').at(-1), /^«document» «nowhere» - placedAt: Instant: «column» name = placed_at/);
  assert.match(describe(m, 'profile'), /«document» «nowhere» - placedAt/);
});

test('audit 19: New member on a stereotype refuses an operation, which the profile view never draws; a tag and an enumeration\'s rows are read as before', async () => {
  const { readFileSync } = await import('node:fs');
  const m = JSON.parse(readFileSync(new URL('../examples/bookshop-profile.json', import.meta.url))), T = diagramOf(m.views[0]);
  const st = m.nodes.find(n => n.type === 'uml.Stereotype');
  const r = T.member.add('validate(): Boolean', st);
  assert.ok(r.error && /a stereotype's row is a tag/.test(r.error), JSON.stringify(r));
  assert.deepEqual(T.member.add('sla: Integer [0..1]', st), { type: 'uml.Property', label: 'sla', props: { valueType: 'Integer', multiplicity: '0..1' } });
  const en = { id: 'e', type: 'uml.Enumeration' };
  assert.equal(T.member.add('LOW', en).type, 'uml.EnumerationLiteral');
  assert.equal(T.member.add('rank(): Integer', en).type, 'uml.Operation', 'an enumeration keeps the class type\'s rows');
});

test('audit 20: the palette refuses a stereotype or an enumeration named as one the profile has (stereotype-names, classifier-names); another profile, a new name and no name are added', async () => {
  const { readFileSync } = await import('node:fs');
  const m = JSON.parse(readFileSync(new URL('../examples/bookshop-profile.json', import.meta.url))), v = m.views[0], E = t => T.elements.find(e => e.type === 'uml.' + t), at = { sel: ['conventions'] };
  for (const name of ['Entity', 'entity', 'AggregateRoot'])
    assert.deepEqual(T.edits.add(m, v, E('Stereotype'), name, at), { error: `BookshopConventions has a stereotype ${name.charAt(0).toLowerCase() + name.slice(1)} already: names meet with the first letter in either case` });
  assert.deepEqual(T.edits.add(m, v, E('Enumeration'), 'entity', at), { error: 'BookshopConventions has a classifier named entity already' });
  const m2 = apply(m, T.edits.add(m, v, E('Enumeration'), 'Level', at)), v2 = m2.views[0];
  assert.deepEqual(T.edits.add(m2, v2, E('Enumeration'), 'Level', at), { error: 'BookshopConventions has a classifier named Level already' });
  assert.ok(Array.isArray(T.edits.add(m2, v2, E('Stereotype'), 'level', at)), 'a stereotype named as an enumeration in another case: no rule meets');
  for (const [type, name] of [['Stereotype', 'audited'], ['Stereotype', ''], ['Enumeration', ''], ['MetaclassReference', 'Class']]) {
    const c = T.edits.add(m, v, E(type), name, at); assert.ok(Array.isArray(c), `${type} ${JSON.stringify(name)}`);
    assert.deepEqual(validate(apply(m, c)).filter(p => p.level === 'error'), [], `${type} ${JSON.stringify(name)}`); }
});

test('audit 25: an extension and a profile application the view draws as its own lines mean what model lines do: no problem, the same names and rows', async () => {
  const { readFileSync } = await import('node:fs');
  const base = JSON.parse(readFileSync(new URL('./profile-minimal.json', import.meta.url)));
  const own = structuredClone(base); own.views[0].edges = own.edges; own.edges = [];
  const said = m => ({ problems: validate(m), describe: describe(m, 'v'), aria: layout(m, 'v').nodes.map(n => [n.id, n.aria]),
    rows: m.nodes.map(n => [n.id, T.rows(m, m.views[0], n.id)]) });
  assert.deepEqual(said(own), said(base));
  assert.deepEqual(said(own).problems, []);
  assert.ok(said(own).describe.includes('extended by «entity»') && said(own).describe.includes('table = orders'), said(own).describe);
  // only the extension as the view's own: the stereotype still extends Class
  const ext = structuredClone(base); ext.views[0].edges = [ext.edges.shift()];
  assert.deepEqual(validate(ext), []);
});

test('audit 26: an extension or an application one profile view draws as its own line is said by every profile view\'s rows and names, as the compartments and validate() take it', async () => {
  const { readFileSync } = await import('node:fs');
  const m = JSON.parse(readFileSync(new URL('../examples/bookshop-profile.json', import.meta.url)));
  const ext = m.edges.find(e => e.id === 'owned-extends-class'), app = m.edges.find(e => e.id === 'sales-applies-conventions');
  m.edges = m.edges.filter(e => e !== ext && e !== app);
  const A = m.views[0]; A.edges = [...m.edges.map(e => e.id), ext, app];
  const B = { ...A, id: 'b', title: 'B' }; delete B.edges; m.views.push(B);
  assert.deepEqual(validate(m), []);
  const owned = m.nodes.find(n => n.type === 'uml.Stereotype' && n.label === 'owned').id, prof = app.to;
  for (const v of [A, B]) {
    const d = describe(m, v.id).split('\n');
    assert.match(d.find(l => l.startsWith('Stereotype owned')), /extends Class \{required\}/, v.id);
    assert.match(d.find(l => l.startsWith('Class Order')), /«owned» required/, `${v.id}: the compartment, as before`);
    assert.ok(T.rows(m, v, owned).includes('extends Class {required}'), `${v.id}: the stereotype's row`);
    assert.ok(T.rows(m, v, prof).some(r => /applied to sales/.test(r)), `${v.id}: the profile's row`);
  }
});

// audit 27: the PDF's rows fell back to the class rows when an element had no stereotype, listing a plain class's members,
// which the view does not draw; and a stereotyped enumeration's row dropped the literals the view draws
test('audit 27: the PDF rows and describe() say what the profile view draws: a plain class no members, an enumeration its literals', () => {
  const m = structuredClone(PROFILE), cls = (id, label, extra) => N(id, 'Class', label, 'sales', { ...extra, members: [P(id + '.total', 'total', 'Money'), N(id + '.pay', 'Operation', 'pay')] });
  m.nodes.push(cls('invoice', 'Invoice'), N('coded', 'Stereotype', 'coded', 'conventions'), N('mc-enum', 'MetaclassReference', 'Enumeration', 'conventions'),
    N('kind', 'Enumeration', 'Kind', 'sales', { props: { stereotypes: ['coded'] }, members: [N('kind.a', 'EnumerationLiteral', 'RETAIL'), N('kind.b', 'EnumerationLiteral', 'TRADE')] }),
    N('plain', 'Enumeration', 'Plain', 'sales', { members: [N('plain.a', 'EnumerationLiteral', 'ONE')] }));
  m.edges.push(L('coded-ext', 'Extension', 'coded', 'mc-enum')); m.views[0].nodeIds.push('invoice', 'coded', 'mc-enum', 'kind', 'plain');
  const g = layout(m, 'profile'), drawn = svgOf(g);
  assert.doesNotMatch(drawn, />total: Money<|>\+? ?pay\(\)</, 'the plain class\'s members are not drawn');
  assert.deepEqual(T.rows(m, V, 'invoice'), ['«owned» required team = ?'], 'so the PDF lists none, only the required «owned» it draws');
  assert.ok(describe(m, 'profile').split('\n').includes('Class Invoice: «owned» required team = ?.'));
  const iface = structuredClone(m); by(iface, 'invoice').type = 'uml.Interface'; // no stereotype at all: an empty row, not the class rows
  assert.deepEqual(T.rows(iface, V, 'invoice'), []);
  for (const t of ['RETAIL', 'TRADE', 'ONE']) assert.match(drawn, new RegExp(`>${t}</`), t);
  assert.deepEqual(T.rows(m, V, 'kind'), ['«coded»', 'RETAIL', 'TRADE']);
  assert.deepEqual(T.rows(m, V, 'plain'), ['ONE']);
  assert.ok(describe(m, 'profile').split('\n').includes('Enumeration Kind: «coded»; RETAIL; TRADE.'));
  assert.equal(T.rows(m, V, 'sales'), null, 'a closed package with no stereotype keeps its own rows');
});

test('audit 29: another UML kind in a profile view is drawn with its kind\'s keyword, as it is named and as the class view draws it', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'c', type: 'uml.Component', label: 'Billing' }, { id: 'a', type: 'uml.Actor', label: 'Clerk' }, { id: 'k', type: 'uml.Class', label: 'Plain' }],
    edges: [], views: [{ id: 'v', diagram: 'uml.profile', nodeIds: ['c', 'a', 'k'] }] };
  const g = layout(m, 'v'), st = id => g.nodes.find(n => n.id === id).stereotypes;
  assert.deepEqual([st('c'), st('a'), st('k')], [['component'], ['actor'], []]);
  assert.match(svgOf(g), /«component»/);
});

test('audit 31: a tag value JSON cannot write (a BigInt inside, or a cycle) is drawn and said as jsonText() writes it, not a throw', () => {
  const mk = v => ({ schemaVersion: 2, nodes: [N('p', 'Profile', 'Orm'), N('st', 'Stereotype', 'entity', 'p', { members: [N('st.t', 'Property', 'table', null, { props: { valueType: 'String' } })] }),
    N('mc', 'MetaclassReference', 'Class', 'p'), N('pk', 'Package', 'shop'), N('o', 'Class', 'Order', 'pk', { props: { stereotypes: ['entity'], tags: { entity: { table: v } } } })],
  edges: [L('x', 'Extension', 'st', 'mc'), L('ap', 'ProfileApplication', 'pk', 'p')], views: [{ id: 'v', diagram: 'uml.profile', nodeIds: ['p', 'st', 'mc', 'pk', 'o'] }] });
  const cyc = { a: 1 }; cyc.self = cyc;
  for (const [v, text] of [[{ n: 10n }, 'table = {"n":10n}'], [cyc, 'table = {"a":1,"self":"[cycle]"}'], [{ a: 1 }, 'table = {"a":1}']]) {
    const m = mk(v);
    assert.ok(layout(m, 'v').nodes.some(n => n.id === 'o'), text);
    assert.ok(describe(m, 'v').split('\n').includes(`Class Order: «entity» ${text}.`), text);
    assert.ok(T.rows(m, m.views[0], 'o').includes(`«entity» ${text}`), text);
  }
});

test('audit 32: an enumeration\'s accessible name, describe() and PDF Members list what its box draws, in drawn order: the literals first, no port or member of no type', () => {
  const m = { schemaVersion: 2, title: 't', nodes: [{ id: 'k', type: 'uml.Enumeration', label: 'Shop', members: [{ id: 'k.a', type: 'uml.Property', label: 'name', props: { valueType: 'String' } },
    { id: 'k.o', type: 'uml.Operation', label: 'run' }, { id: 'k.l', type: 'uml.EnumerationLiteral', label: 'RED' }, { id: 'k.p', type: 'uml.Port', label: 'api' }, { id: 'k.x', label: 'untyped' }] }],
  edges: [], views: [{ id: 'v', diagram: 'uml.profile', nodeIds: ['k'] }] };
  const n = layout(m, 'v').nodes.find(x => x.id === 'k'), drawn = n.compartments.flatMap(c => c.members.map(x => x.label));
  assert.deepEqual(drawn, ['RED', 'name', 'run']);
  assert.equal(n.aria, 'Enumeration Shop: RED; name: String; run()');
  assert.match(describe(m, 'v'), /Enumeration Shop: RED; name: String; run\(\)/);
  const ctx = mapContext(m), [els] = tablesOf(ctx, ctx.V.v, ctx.buildGeo('v')), row = els.rows.find(r => r.includes('<b>Shop</b>'));
  assert.match(row, /<p>RED<\/p><p>name: String<\/p><p>run\(\)<\/p><\/td>/); assert.doesNotMatch(row, /api|untyped/);
});

// audit 40: the palette refused a stereotype named as one its profile has (audit 20), but F2 and the Name field renamed one to
// it, and validate() then said stereotype-names and classifier-names, errors; both are refused in the add's words now
test('audit 40: F2 and the Name field refuse renaming a stereotype or a classifier to a name its owner has, as the add does', async () => {
  const { readFileSync } = await import('node:fs');
  const m = JSON.parse(readFileSync(new URL('../examples/bookshop-profile.json', import.meta.url))), v = m.views[0];
  m.nodes.push(N('line', 'Class', 'Line', 'sales'));
  const errs = x => validate(x).filter(p => p.level === 'error').map(p => p.message);
  assert.deepEqual(errs(m), []);
  const st = { error: 'BookshopConventions has a stereotype entity already: names meet with the first letter in either case' };
  assert.deepEqual(T.edits.add(m, v, { type: 'uml.Stereotype' }, 'entity', { sel: ['entity'] }), st, 'the add, as before');
  assert.deepEqual(T.edits.rename(m, v, 'aggregate-root', 'entity'), st);
  assert.deepEqual(T.edits.rename(m, v, 'aggregate-root', 'Entity'), st, 'the first letter in either case');
  assert.deepEqual(T.edits.field(m, v, 'aggregate-root', 'label', 'entity'), st);
  assert.deepEqual(T.edits.rename(m, v, 'line', 'Order'), { error: 'sales has a classifier named Order already' });
  assert.deepEqual(T.edits.field(m, v, 'line', 'label', 'Order'), { error: 'sales has a classifier named Order already' });
  // let through, each leaving validate() clean: a new name, a stereotype's own name in the other case, another field
  for (const [id, name] of [['aggregate-root', 'aggregate'], ['entity', 'Entity'], ['line', 'OrderLine'], ['conventions', 'Shop']]) {
    assert.equal(T.edits.rename(m, v, id, name), null, `${id} -> ${name}`); assert.equal(T.edits.field(m, v, id, 'label', name), null);
    assert.deepEqual(errs(apply(m, [{ op: 'set', id, path: 'label', value: name }])), [], `${id} -> ${name}`); }
  assert.equal(T.edits.field(m, v, 'aggregate-root', 'props.isAbstract', true), null);
});

test('audit 41: F2, the Name field and Add refuse a profile named as another, and an element of no type renamed to a sibling classifier\'s name', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'P', type: 'uml.Profile', label: 'Audit' }, { id: 'Q', type: 'uml.Profile', label: 'Other' },
    { id: 's2', type: 'uml.Stereotype', label: 'owned', parent: 'P' }, { id: 'mc', type: 'uml.MetaclassReference', label: 'Class', parent: 'P' },
    { id: 'e1', type: 'uml.Enumeration', label: 'Level', parent: 'P' }, { id: 'u', label: 'Thing', parent: 'P' }],
  edges: [], views: [{ id: 'v', diagram: 'uml.profile', nodeIds: ['P', 'Q', 's2', 'mc', 'e1', 'u'] }] };
  const v = m.views[0], both = (id, s) => [T.edits.rename(m, v, id, s), T.edits.field(m, v, id, 'label', s)];
  for (const r of both('Q', 'Audit')) assert.deepEqual(r, { error: 'The model has a profile named Audit already' });
  for (const r of both('u', 'Level')) assert.deepEqual(r, { error: 'Audit has a classifier named Level already' });
  for (const r of both('e1', 'Thing')) assert.deepEqual(r, { error: 'Audit has a classifier named Thing already' });
  assert.deepEqual(T.edits.add(m, v, { type: 'uml.Profile' }, 'Audit', { sel: [] }), { error: 'The model has a profile named Audit already' });
  // what validate() takes: a metaclass or a stereotype to a classifier's name, a profile renamed to its own name, a new name
  for (const [id, s] of [['mc', 'Level'], ['s2', 'Class'], ['P', 'Audit'], ['Q', 'Billing'], ['u', 'Gadget']]) assert.equal(T.edits.field(m, v, id, 'label', s), null, `${id} -> ${s}`);
  assert.equal(T.edits.add(m, v, { type: 'uml.Profile' }, 'Billing', { sel: [] }), null, 'a new name: the default adds it');
  // an element of no type the view does not show is no class here
  const h = structuredClone(m); h.views[0].nodeIds = h.views[0].nodeIds.filter(id => id !== 'u');
  assert.equal(T.edits.field(h, h.views[0], 'e1', 'label', 'Thing'), null);
});

// audit 44: a stereotype or a metaclass dropped out of its profile (on the stage, into a plain package) is refused on the hint
// line, as the Owner field offers profiles only; into another profile it moves; any other element's drop is the default
test('a stereotype or metaclass dropped anywhere but a profile is refused, the drop and the Owner field alike (audit 44)', async () => {
  const { typedEditor } = await import('../src/canvas/edit.js'); await import('../src/typed/edit.js');
  const m = { schemaVersion: 2, nodes: [N('prof', 'Profile', 'Persist'), N('ent', 'Stereotype', 'Entity', 'prof'), N('mc', 'MetaclassReference', 'Class', 'prof'), N('p2', 'Profile', 'Other'),
    N('app', 'Package', 'App'), N('ord', 'Class', 'Order', 'app', { props: { stereotypes: ['entity'] } })],
    edges: [L('x', 'Extension', 'ent', 'mc'), L('pa', 'ProfileApplication', 'app', 'prof')], views: [{ id: 'v', diagram: 'uml.profile', nodeIds: ['prof', 'ent', 'mc', 'p2', 'app', 'ord'] }] };
  const run = (id, into, how = 'drop') => { const got = [], status = [];
    const I = typedEditor({ root: { addEventListener() {} }, stage: { addEventListener() {} }, can: () => true, say() {}, status: s => status.push(s), emit: c => got.push(c), view: () => 'v', model: () => m, picked: () => [], sel: () => null,
      geo: () => ({ byId: {}, nodes: [] }), cam: () => null, focus() {}, touch() {} });
    if (how === 'drop') I.drop({ id, x: 0, y: 0, w: 100, h: 40, col: 0, row: 0 }, { x: 500, y: 500, col: 3, row: 3 }, into, m.nodes.find(n => n.id === id).parent ?? null); else I.owner(id, into);
    return { cmds: got.flat(), status }; };
  for (const [id, word] of [['ent', 'stereotype'], ['mc', 'metaclass']]) for (const into of [null, 'app']) for (const how of ['drop', 'owner']) {
    const r = run(id, into, how); assert.deepEqual(r.cmds, [], `${how} ${id} into ${into}`); assert.deepEqual(r.status, [`A ${word} is owned by a profile`]); }
  const moved = run('ent', 'p2'); assert.deepEqual(moved.cmds, [{ op: 'reparent', id: 'ent', parent: 'p2' }]); assert.deepEqual(moved.status, []);
  assert.ok(!validate(apply(m, moved.cmds)).some(p => p.rule === 'profile-owns'));
  assert.deepEqual(run('ord', null).cmds, [{ op: 'reparent', id: 'ord', parent: null }], 'a class: the default');
  // the class and package views guard it too: a stereotype the view shows
  for (const d of ['uml.class', 'uml.package']) assert.deepEqual(diagramOf({ diagram: d }).edits.owner(m, { ...m.views[0], diagram: d }, 'ent', 'app'), { error: 'A stereotype is owned by a profile' });
});

// audit 46: the same refusal in every view that draws the profile's box, not only the profile, class and package views: the
// object, component, deployment, use case, composite, state machine and activity views (a moveTo's default drop included)
test('a stereotype dragged out of its profile is refused in every UML view, the drop and the Owner field alike (audit 46)', async () => {
  const { typedEditor } = await import('../src/canvas/edit.js'); await import('../src/typed/edit.js');
  const kinds = ['uml.object', 'uml.component', 'uml.deployment', 'uml.use-case', 'uml.composite-structure', 'uml.state-machine', 'uml.activity', 'uml.communication', 'uml.timing', 'uml.information-flow', 'uml.interaction-overview'];
  for (const d of kinds) {
    const m = { schemaVersion: 2, nodes: [N('pr', 'Profile', 'P'), N('pk', 'Package', 'Pk'), N('s', 'Stereotype', 'entity', 'pr'), N('p2', 'Profile', 'Q')], edges: [],
      views: [{ id: 'v', diagram: d, nodeIds: ['pr', 'pk', 's', 'p2'] }] };
    const run = (into, how) => { const got = [], status = [];
      const I = typedEditor({ root: { addEventListener() {} }, stage: { addEventListener() {} }, can: () => true, say() {}, status: x => status.push(x), emit: c => got.push(c), view: () => 'v', model: () => m, picked: () => [], sel: () => null,
        geo: () => ({ byId: {}, nodes: [] }), cam: () => null, focus() {}, touch() {} });
      if (how === 'drop') I.drop({ id: 's', x: 0, y: 0, w: 100, h: 40, col: 0, row: 0 }, { x: 500, y: 500, col: 3, row: 3 }, into, 'pr'); else I.owner('s', into);
      return { cmds: got.flat(), status }; };
    for (const into of [null, 'pk']) for (const how of ['drop', 'owner']) assert.deepEqual(run(into, how), { cmds: [], status: ['A stereotype is owned by a profile'] }, `${d} ${how} into ${into}`);
    assert.deepEqual(run('p2', 'owner').cmds, [{ op: 'reparent', id: 's', parent: 'p2' }], `${d}: into another profile, the default`); }
});

// audit 44: a comment link drawn from an element to a comment, on the class, package and profile views, is added from the
// comment; with no comment at either end, refused as the block view refuses it; a generalization generalization-kinds calls an
// error is refused on the class view
test('connect: a comment link drawn to a comment is added from it, and a generalization between kinds is refused (audit 44)', () => {
  for (const d of ['uml.class', 'uml.package', 'uml.profile']) {
    const pr = d === 'uml.profile', m = { schemaVersion: 2, nodes: [N('p', pr ? 'Profile' : 'Package', 'P'), N('a', pr ? 'Stereotype' : 'Class', 'A', 'p'), N('b', pr ? 'Stereotype' : 'Class', 'B', 'p'), N('k', 'Comment', 'note'), N('k2', 'Comment', 'other'), { id: 'commentlink1', type: 'uml.Comment', label: 'taken' }],
      edges: [], views: [{ id: 'v', diagram: d, nodeIds: ['p', 'a', 'b', 'k', 'k2', 'commentlink1'] }] }, D = diagramOf(m.views[0]), c = (f, t) => D.edits.connect(m, m.views[0], f, t, null, { type: 'uml.CommentLink' });
    const r = c('a', 'k'); assert.deepEqual(r, [{ op: 'add', element: { id: 'commentlink2', type: 'uml.CommentLink', from: 'k', to: 'a' }, view: 'v' }], d);
    assert.deepEqual(validate(apply(m, r)).filter(p => p.level === 'error'), [], d);
    assert.equal(c('k', 'a'), null, `${d}: from a comment, the default`); assert.equal(c('k', 'k2'), null);
    assert.deepEqual(c('a', 'b'), { error: 'A comment link runs from a comment' }, d); }
  const C = diagramOf({ diagram: 'uml.class' }), m = { schemaVersion: 2, nodes: [N('p', 'Package', 'P'), N('a', 'Class', 'A', 'p'), N('a2', 'Class', 'A2', 'p'), N('i', 'Interface', 'I', 'p'), N('k', 'Comment', 'note'), { id: 'u', label: 'Untyped' }, { id: 'blk', type: 'sysml.Block', label: 'Blk' }],
    edges: [], views: [{ id: 'v', diagram: 'uml.class', nodeIds: ['p', 'a', 'a2', 'i', 'k', 'u', 'blk'] }] }, g = (f, t) => C.edits.connect(m, m.views[0], f, t, null, { type: 'uml.Generalization' });
  assert.deepEqual(g('a', 'i'), { error: 'A generalization joins two classifiers of one kind, not a class and an interface' });
  assert.deepEqual(g('a', 'p'), { error: 'A generalization joins two classifiers of one kind, not a class and a package' });
  assert.deepEqual(g('k', 'a'), { error: 'A generalization joins two classifiers of one kind, not a comment and a class' });
  for (const [f, t] of [['a', 'a2'], ['u', 'a'], ['a', 'blk']]) { assert.equal(g(f, t), null, `${f} to ${t}`); } // an untyped one is a class; another notation's end is its own
});

// audit 46: every other view whose palette offers a comment link does the same: drawn to a comment, added from it; with no
// comment at either end, refused (use case, state machine, interaction overview, DFD, ER, flowchart, SysML requirement, the C4 views)
test('connect: a comment link with no comment at either end is refused in every view that offers one (audit 46)', async () => {
  for (const f of ['../src/uml/usecase.js', '../src/uml/state.js', '../src/uml/overview.js', '../src/dfd/dfd.js', '../src/er/er.js', '../src/flowchart/flowchart.js', '../src/sysml/requirement.js', '../src/c4/c4.js', '../src/c4/views.js']) await import(f);
  const kinds = { 'uml.use-case': 'uml.UseCase', 'uml.state-machine': 'uml.State', 'uml.interaction-overview': 'uml.InteractionUse', dfd: 'dfd.Process', er: 'er.Entity', flowchart: 'flow.Process', 'sysml.requirement': 'sysml.Requirement',
    'c4.landscape': 'c4.SoftwareSystem', 'c4.context': 'c4.SoftwareSystem', 'c4.container': 'c4.Container', 'c4.component': 'c4.Component', 'c4.dynamic': 'c4.Container', 'c4.deployment': 'c4.DeploymentNode' };
  for (const [d, t] of Object.entries(kinds)) {
    const m = { schemaVersion: 2, nodes: [{ id: 'a', type: t, label: 'A' }, { id: 'b', type: t, label: 'B' }, N('k', 'Comment', 'note')], edges: [], views: [{ id: 'v', diagram: d, nodeIds: ['a', 'b', 'k'], edges: [] }] };
    const D = diagramOf(m.views[0]); assert.ok(D.lines.some(l => l.type === 'uml.CommentLink'), `${d} offers a comment link`);
    const c = (f, to) => D.edits.connect(m, m.views[0], f, to, null, { type: 'uml.CommentLink' });
    assert.deepEqual(c('a', 'b'), { error: 'A comment link runs from a comment' }, d);
    assert.deepEqual(c('a', 'k'), [{ op: 'add', element: { id: 'commentlink1', type: 'uml.CommentLink', from: 'k', to: 'a' }, view: 'v' }], d);
    assert.equal(c('k', 'a'), null, `${d}: from a comment, the default`); }
  // a dynamic view that lists no steps yet: the link, from the comment, and the list of it
  const m = { schemaVersion: 2, nodes: [{ id: 'a', type: 'c4.Container', label: 'A' }, N('k', 'Comment', 'note')], edges: [], views: [{ id: 'v', diagram: 'c4.dynamic', nodeIds: ['a', 'k'] }] };
  assert.deepEqual(diagramOf(m.views[0]).edits.connect(m, m.views[0], 'a', 'k', null, { type: 'uml.CommentLink' }),
    [{ op: 'add', element: { id: 'link1', type: 'uml.CommentLink', from: 'k', to: 'a' } }, { op: 'set', view: 'v', path: 'edges', value: ['link1'] }]);
});

// audit 45: a stereotype or a classifier moved (a drop, the Owner field) into an owner whose kin holds its name is refused in the
// words an add or a rename takes (stereotype-names, classifier-names); a move that clashes with nothing is the default
test('a stereotype or classifier moved into an owner that holds its name is refused, the drop and the Owner field alike (audit 45)', async () => {
  const { typedEditor } = await import('../src/canvas/edit.js'); await import('../src/typed/edit.js');
  const m = { schemaVersion: 2, nodes: [N('p1', 'Profile', 'One'), N('s1', 'Stereotype', 'Entity', 'p1'), N('p2', 'Profile', 'Two'), N('s2', 'Stereotype', 'entity', 'p2'), N('s3', 'Stereotype', 'Audit', 'p1'),
    N('app', 'Package', 'App'), N('c1', 'Class', 'Order', 'app'), N('c2', 'Class', 'Order'), N('c3', 'Class', 'Line')],
    edges: [], views: [{ id: 'v', diagram: 'uml.profile', nodeIds: ['p1', 's1', 'p2', 's2', 's3', 'app', 'c1', 'c2', 'c3'] }] };
  const run = (id, into, how) => { const got = [], status = [];
    const I = typedEditor({ root: { addEventListener() {} }, stage: { addEventListener() {} }, can: () => true, say() {}, status: s => status.push(s), emit: c => got.push(c), view: () => 'v', model: () => m, picked: () => [], sel: () => null,
      geo: () => ({ byId: {}, nodes: [] }), cam: () => null, focus() {}, touch() {} });
    if (how === 'drop') I.drop({ id, x: 0, y: 0, w: 100, h: 40, col: 0, row: 0 }, { x: 500, y: 500, col: 3, row: 3 }, into, m.nodes.find(n => n.id === id).parent ?? null); else I.owner(id, into);
    return { cmds: got.flat(), status }; };
  for (const how of ['drop', 'owner']) {
    assert.deepEqual(run('s1', 'p2', how), { cmds: [], status: ['Two has a stereotype entity already: names meet with the first letter in either case'] }, how);
    assert.deepEqual(run('c1', null, how), { cmds: [], status: ['The model has a classifier named Order already'] }, how);
    assert.deepEqual(run('c2', 'app', how), { cmds: [], status: ['App has a classifier named Order already'] }, how);
    const ok = run('s3', 'p2', how); assert.deepEqual(ok.cmds, [{ op: 'reparent', id: 's3', parent: 'p2' }], how);
    assert.deepEqual(validate(apply(m, ok.cmds)).filter(p => /names/.test(p.message)), [], how);
    assert.deepEqual(run('c3', 'app', how).cmds, [{ op: 'reparent', id: 'c3', parent: 'app' }], how); }
  assert.deepEqual(run('s1', 'app', 'owner').status, ['A stereotype is owned by a profile'], 'the kind is said first');
});

// audit 47: a moveTo hook's own reparent is asked of TYPED.owns too: a stereotype dropped into a composite state or a partition
test('a stereotype dropped into a state or a partition by a moveTo hook is refused (audit 47)', async () => {
  const { typedEditor } = await import('../src/canvas/edit.js'); await import('../src/typed/edit.js'); await import('../src/uml/state.js'); await import('../src/uml/activity.js');
  const { layout } = await import('../src/map/api.js');
  const cases = [
    [{ schemaVersion: 2, nodes: [N('prof', 'Profile', 'Shop'), N('st', 'Stereotype', 'audited', 'prof'), N('S', 'State', 'Busy'), N('S2', 'State', 'Inner', 'S'), N('k', 'State', 'Idle')], edges: [],
      views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds: ['S', 'S2', 'st', 'prof', 'k'] }] }, 'S', 'k'],
    [{ schemaVersion: 2, nodes: [N('prof', 'Profile', 'Shop'), N('st', 'Stereotype', 'audited', 'prof'), N('P1', 'ActivityPartition', 'Clerk'), N('P2', 'ActivityPartition', 'Store'),
      N('a1', 'Action', 'Pick', 'P1'), N('a2', 'Action', 'Pack', 'P2'), N('a3', 'Action', 'Wrap', 'P1')], edges: [L('f', 'ControlFlow', 'a1', 'a2')],
      views: [{ id: 'v', diagram: 'uml.activity', nodeIds: ['P1', 'P2', 'a1', 'a2', 'a3', 'prof', 'st'] }] }, 'P2', 'a3']];
  for (const [m, into, other] of cases) {
    const g = layout(m, 'v'), B = g.byId[into] || (g.families || []).find(f => f.id === into) || (g.bands || []).find(b => b.id === into), D = m.views[0].diagram;
    const run = id => { const got = [], status = [];
      const I = typedEditor({ root: { addEventListener() {} }, stage: { addEventListener() {} }, can: () => true, say() {}, status: x => status.push(x), emit: c => got.push(c), view: () => 'v', model: () => m, picked: () => [], sel: () => null,
        geo: () => g, cam: () => null, focus() {}, touch() {} });
      const n = g.byId[id]; I.drop(n, { x: B.x + B.w / 2, y: B.y + B.h / 2 }, into, m.nodes.find(x => x.id === id).parent ?? null);
      return { cmds: got.flat(), status }; };
    assert.ok(diagramOf({ diagram: D }).edits.moveTo, D);
    assert.deepEqual(run('st'), { cmds: [], status: ['A stereotype is owned by a profile'] }, D);
    // anything else the hook moves as before
    assert.ok(run(other).cmds.some(c => c.op === 'reparent' && c.id === other && c.parent === into), D);
  }
});

// audit 58: Alt + Down on Order (in package sales) in the shipped profile example pinned it a column over, and the sales box,
// grown to reach it, lay over the profile beside it: a tall row reaches over the half row after it, which the cells do not
// see, so the drawn picture is checked and the pin moved to the nearest cell that clears it (pinsClear, src/map/context.js)
test('a class pinned out of its package\'s column keeps every box clear of the others (audit 58)', () => {
  const bad = (m, v) => check(m, v).map(p => p.message).filter(s => /lies over|overlap/.test(s));
  const g = JSON.parse(readFileSync(new URL('../examples/types/uml-profile.json', import.meta.url)));
  for (const vid of ['conventions-view', 'conventions-right']) for (const [id, p] of [['order', [1, 4]], ['payments', [1, 3]]]) {
    const m = structuredClone(g); m.views.find(x => x.id === vid).layout = { [id]: p };
    assert.deepEqual(bad(m, vid), [], `${vid}: ${id} pinned at [${p}]`); }
  const two = { schemaVersion: 2, root: 'v', nodes: ['Alpha', 'Beta', 'Gamma'].map(l => ({ id: l.toLowerCase(), type: 'uml.Class', label: l })), edges: [],
    views: [{ id: 'v', diagram: 'uml.profile', nodeIds: ['alpha', 'beta', 'gamma'], layout: { alpha: [1, 0], beta: [1, 0] } }] };
  assert.deepEqual(bad(two, 'v'), [], 'two pins on one cell');
});

test('audit 68: a second application of a profile a package applies already counts once, so its stereotypes stay resolved, and connect refuses it', () => {
  const viewOf = m => m.views[0], lines = d => d.split('\n').filter(l => !/Profile application|a profile diagram of/.test(l)); // the second line itself is drawn and said
  // resolution: a duplicate model line, or a model line and a view's own one, read as one application
  const say = m => [layout(m, V.id).nodes.map(n => n.aria).join('\n'), lines(describe(m, V.id)), validate(m).filter(p => /stereotype|tag/.test(p.rule)).map(p => p.message)];
  const want = say(PROFILE);
  assert.match(want[0], /«aggregateRoot»/, 'the example draws stereotypes');
  const dup = structuredClone(PROFILE); dup.edges.push(L('sales-applies-conventions-2', 'ProfileApplication', 'sales', 'conventions'));
  const mixed = structuredClone(PROFILE); viewOf(mixed).edges = [...(viewOf(mixed).edges || []), L('own-app-2', 'ProfileApplication', 'sales', 'conventions')];
  assert.deepEqual(say(dup), want, 'no stereotype is ambiguous with itself');
  const [aria, , probs] = say(mixed); assert.deepEqual([aria, probs], [want[0], want[2]], 'a view\'s own line (which draws that view\'s lines alone) counts once too');
  // connect: refused against a model line (the connect test above), and against a view's own line
  const own = structuredClone(PROFILE); own.edges = own.edges.filter(e => e.id !== 'sales-applies-conventions');
  viewOf(own).edges = [L('own-app', 'ProfileApplication', 'sales', 'conventions')];
  assert.deepEqual(T.edits.connect(own, viewOf(own), 'sales', 'conventions', null, { type: 'uml.ProfileApplication' }), { error: 'sales applies BookshopConventions already' });
});

test('audit 78: a class, package or profile view refuses a stereotype into a profile holding one of its name in either first-letter case, as rule stereotype-names keys them, and its Owner field leaves that profile out', async () => {
  await import('../src/uml/class.js');
  const m = { schemaVersion: 2, nodes: [N('p1', 'Profile', 'Web'), N('p2', 'Profile', 'Data'), N('p3', 'Profile', 'Misc'), N('s1', 'Stereotype', 'Entity', 'p1'), N('s2', 'Stereotype', 'entity', 'p2'),
    N('s3', 'Stereotype', 'Entity', 'p3'), N('s4', 'Stereotype', 'eNtity', 'p3')], edges: [],
  views: ['uml.class', 'uml.package', 'uml.profile'].map(d => ({ id: d, diagram: d, nodeIds: ['p1', 'p2', 'p3', 's1', 's2', 's3', 's4'] })) };
  const errs = x => validate(x).filter(p => p.level === 'error').map(p => p.rule);
  assert.deepEqual(errs(m), []);
  for (const v of m.views) { const D = diagramOf(v);
    assert.deepEqual(D.edits.owner(m, v, 's2', 'p1'), { error: 'Web has a stereotype entity already: names meet with the first letter in either case' }, v.id);
    assert.deepEqual(D.edits.owner(m, v, 's1', 'p2'), { error: 'Data has a stereotype entity already: names meet with the first letter in either case' }, v.id);
    assert.deepEqual(D.edits.owner(m, v, 's2', 'p3'), { error: 'Misc has a stereotype entity already: names meet with the first letter in either case' }, `${v.id}: an exact name too`);
    assert.equal(D.edits.owner(m, v, 's4', 'p1'), null, `${v.id}: eNtity is another name (only the first letter meets either case)`);
    assert.deepEqual(D.owners(m, by(m, 's2'), v).map(o => o.id), ['p2'], v.id);
    assert.deepEqual(D.owners(m, by(m, 's4'), v).map(o => o.id), ['p1', 'p2', 'p3'], v.id); }
  assert.ok(errs(apply(m, [{ op: 'reparent', id: 's2', parent: 'p1' }])).includes('stereotype-names'), 'what the hook keeps away');
  assert.deepEqual(errs(apply(m, [{ op: 'reparent', id: 's4', parent: 'p1' }])), [], 'what it lets through');
});

test('tablesOf() scales near-linearly on uml.profile with stereotypes, extensions and profiles (timed)', () => {
  const make = n => {
    const nodes = [], edges = [], nodeIds = [], groups = Math.floor(n / 3);
    for (let i = 0; i < groups; i++) {
      const pid = 'pr' + i, sid = 'st' + i, mid = 'mt' + i;
      nodes.push(
        { id: pid, type: 'uml.Profile', label: 'Prof' + i },
        { id: sid, type: 'uml.Stereotype', label: 'Tag' + i, parent: pid },
        { id: mid, type: 'uml.MetaclassReference', label: 'Class', parent: pid },
      );
      edges.push(
        { id: 'ext' + i, type: 'uml.Extension', from: sid, to: mid },
        { id: 'app' + i, type: 'uml.ProfileApplication', from: pid, to: pid },
      );
      nodeIds.push(pid, sid, mid);
    }
    return { schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'uml.profile', nodeIds }] };
  };
  const run = n => {
    const m = make(n), ctx = mapContext(m), v = ctx.V.v;
    const g = { nodes: m.nodes.map(x => ({ id: x.id, label: x.label })), edges: ctx.viewEdges(v) };
    const t0 = performance.now();
    const ts = tablesOf(ctx, v, g);
    return [performance.now() - t0, ts];
  };
  run(30);
  const [tq] = run(600), [tf, tsf] = run(2400);
  const ratio = tf / Math.max(tq, 1);
  console.log(`# profile tablesOf 600=${tq.toFixed(1)}ms 2400=${tf.toFixed(1)}ms (${ratio.toFixed(2)}x)`);
  assert.equal(tsf[0].rows.length, 2400);
  assert.ok(tsf[0].rows[0].includes('«Tag0»') && tsf[0].rows[1].includes('extends Class') && tsf[0].rows[2].includes('extended by «Tag0»'));
  assert.ok(ratio < 8, `expected near-linear growth (< 8x for 4x), got ${ratio.toFixed(2)}x (${tq.toFixed(1)}ms -> ${tf.toFixed(1)}ms)`);
});

test('audit 84 #6: uml.profile boxes(), describe(), touches(), and layout() scale sub-quadratically (timed)', () => {
  const T = diagramOf({ diagram: 'uml.profile' });
  const best = (mk, q, f, fn, k = 3) => {
    fn(mk(Math.min(25, q)));
    let bq = Infinity, bf = Infinity, outQ, outF;
    for (let i = 0; i < k; i++) {
      const mq = mk(q); const t0 = performance.now(); outQ = fn(mq); bq = Math.min(bq, performance.now() - t0);
      const mf = mk(f); const t1 = performance.now(); outF = fn(mf); bf = Math.min(bf, performance.now() - t1);
    }
    return [bq, bf, bf / Math.max(bq, 1), outQ, outF];
  };
  const mkFlatBoxes = n => {
    const nodes = [{ id: 'p0', type: 'uml.Profile', label: 'P0' }, { id: 'mc', type: 'uml.Class', label: 'Package', parent: 'p0' }], edges = [], nodeIds = [];
    for (let i = 0; i < n; i++) {
      nodes.push({ id: `s${i}`, type: 'uml.Stereotype', label: `S${i}`, parent: 'p0' });
      edges.push({ id: `ex${i}`, type: 'uml.Extension', from: `s${i}`, to: 'mc', props: { isRequired: true } });
      nodes.push({ id: `pkg${i}`, type: 'uml.Package', label: `Pkg${i}` }, { id: `c${i}`, type: 'uml.Class', label: `C${i}`, parent: `pkg${i}` });
      edges.push({ id: `ap${i}`, type: 'uml.ProfileApplication', from: `pkg${i}`, to: 'p0' });
      nodeIds.push(`pkg${i}`, `c${i}`);
    }
    return { schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'uml.profile', nodeIds }] };
  };
  const mkChain = (n, withPkgs, sharedTop = false) => {
    const nodes = [
      { id: 'p0', type: 'uml.Profile', label: 'P0' },
      { id: 'mc', type: 'uml.MetaclassReference', label: withPkgs ? 'Package' : 'Class', parent: 'p0' },
      ...(withPkgs ? [] : [{ id: 'root', type: 'uml.Package', label: 'Root' }]),
    ];
    const edges = withPkgs ? [] : [{ id: 'ap_root', type: 'uml.ProfileApplication', from: 'root', to: 'p0' }], nodeIds = [];
    for (let i = 0; i < n; i++) {
      nodes.push({ id: `s${i}`, type: 'uml.Stereotype', label: `S${i}`, parent: 'p0' });
      edges.push(i > 0 ? { id: `g${i}`, type: 'uml.Generalization', from: `s${i}`, to: `s${i - 1}` } : { id: 'ex0', type: 'uml.Extension', from: 's0', to: 'mc' });
    }
    const cCount = sharedTop === 'touches' ? 4 : n;
    for (let i = 0; i < cCount; i++) {
      const stIdx = sharedTop ? Math.max(0, n - 1 - (i % 4)) : i;
      if (withPkgs) {
        nodes.push({ id: `pkg${i}`, type: 'uml.Package', label: `Pkg${i}`, props: { stereotypes: [`S${stIdx}`] } }, { id: `c${i}`, type: 'uml.Class', label: `C${i}`, parent: `pkg${i}` });
        edges.push({ id: `ap${i}`, type: 'uml.ProfileApplication', from: `pkg${i}`, to: 'p0' });
        nodeIds.push(`pkg${i}`, `c${i}`);
      } else {
        nodes.push({ id: `c${i}`, type: 'uml.Class', label: `C${i}`, parent: 'root', props: { stereotypes: [`S${stIdx}`] } });
        nodeIds.push(`c${i}`);
      }
    }
    return { schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'uml.profile', nodeIds }] };
  };
  const [fbQ, fbF, fbR, , fbOut] = best(mkFlatBoxes, 100, 400, m => T.boxes(m, m.views[0]));
  const [fdQ, fdF, fdR, , fdOut] = best(mkFlatBoxes, 100, 400, m => describe(m, 'v'));
  const [cbQ, cbF, cbR, , cbOut] = best(n => mkChain(n, true), 50, 200, m => T.boxes(m, m.views[0]));
  const [cdQ, cdF, cdR] = best(n => mkChain(n, true), 50, 200, m => describe(m, 'v'));
  const [ctQ, ctF, ctR, , ctOut] = best(n => mkChain(n, false, 'touches'), 250, 1000, m => T.touches(m, m.views[0]));
  const [clQ, clF, clR, , clOut] = best(n => mkChain(n, false, true), 100, 400, m => layout(m, 'v'));
  console.log(`# profile flat-boxes=${fbQ.toFixed(1)}->${fbF.toFixed(1)}ms(${fbR.toFixed(1)}x) flat-desc=${fdQ.toFixed(1)}->${fdF.toFixed(1)}ms(${fdR.toFixed(1)}x) chain-boxes=${cbQ.toFixed(1)}->${cbF.toFixed(1)}ms(${cbR.toFixed(1)}x) chain-desc=${cdQ.toFixed(1)}->${cdF.toFixed(1)}ms(${cdR.toFixed(1)}x) touches=${ctQ.toFixed(1)}->${ctF.toFixed(1)}ms(${ctR.toFixed(1)}x) layout=${clQ.toFixed(1)}->${clF.toFixed(1)}ms(${clR.toFixed(1)}x)`);
  assert.equal(fbOut.length, 400);
  assert.ok(fbOut[0].reads.includes('p0') && fbOut[0].reads.includes('s399') && !fbOut[0].reads.includes('pkg0'));
  assert.equal(cbOut.length, 200);
  assert.ok(fdOut.includes('0 lines') && fdOut.includes('Pkg399'));
  assert.ok(ctOut.includes('g999') && ctOut.includes('ex0') && clOut.nodes.length === 400 && clOut.byId.c399.reads.includes('ex0'));
  assert.ok(fbR < 8, `flat boxes ratio ${fbR.toFixed(2)}x (${fbQ.toFixed(1)}->${fbF.toFixed(1)}ms)`);
  assert.ok(fdR < 8, `flat describe ratio ${fdR.toFixed(2)}x (${fdQ.toFixed(1)}->${fdF.toFixed(1)}ms)`);
  assert.ok(cbR < 12, `chain boxes ratio ${cbR.toFixed(2)}x (${cbQ.toFixed(1)}->${cbF.toFixed(1)}ms)`);
  assert.ok(cdR < 12, `chain describe ratio ${cdR.toFixed(2)}x (${cdQ.toFixed(1)}->${cdF.toFixed(1)}ms)`);
  assert.ok(ctR < 6, `touches ratio ${ctR.toFixed(2)}x (${ctQ.toFixed(1)}->${ctF.toFixed(1)}ms)`);
  assert.ok(clR < 15, `chain layout ratio ${clR.toFixed(2)}x (${clQ.toFixed(1)}->${clF.toFixed(1)}ms)`);

  // Edge correctness: removed stereotypes/extensions excluded from reads; dangling extension target retained
  const edgeModel = {
    schemaVersion: 2,
    nodes: [
      { id: 'p0', type: 'uml.Profile', label: 'P0' },
      { id: 's1', type: 'uml.Stereotype', label: 'S1', parent: 'p0', members: [{ id: 't1', type: 'uml.Property', label: 'tag1' }, { id: 'tDel', type: 'uml.Property', label: 'tagDel', change: 'removed' }] },
      { id: 'sDel', type: 'uml.Stereotype', label: 'SDel', parent: 'p0', change: 'removed' },
      { id: 'pkg', type: 'uml.Package', label: 'Pkg' },
      { id: 'c', type: 'uml.Class', label: 'C', parent: 'pkg', props: { appliedStereotypes: ['P0::S1'] } },
    ],
    edges: [
      { id: 'ex1', type: 'uml.Extension', from: 's1', to: 'danglingMeta' },
      { id: 'ap1', type: 'uml.ProfileApplication', from: 'pkg', to: 'p0' },
    ],
    views: [{ id: 'v', diagram: 'uml.profile', nodeIds: ['pkg', 'c'] }],
  };
  const gEdge = layout(edgeModel, 'v'), bPkg = T.boxes(edgeModel, edgeModel.views[0])[0], nC = gEdge.byId.c;
  assert.ok(bPkg.reads.includes('danglingMeta') && !bPkg.reads.includes('sDel') && !bPkg.reads.includes('tDel'));
  assert.ok(nC.reads.includes('danglingMeta') && nC.reads.includes('t1') && !nC.reads.includes('tDel') && !nC.reads.includes('c'));
});

test('audit 84 #5: uml.Profile is owned by packages/profiles across owners() and owner-kinds validation', async () => {
  await Promise.all([
    import('../src/uml/class.js'),
    import('../src/uml/object.js'),
    import('../src/sysml/blocks.js'),
  ]);
  const m = {
    schemaVersion: 2,
    nodes: [
      { id: 'pkg1', type: 'uml.Package', label: 'Pkg1' },
      { id: 'pkg2', type: 'uml.Package', label: 'Sub', parent: 'pkg1' },
      { id: 'prof1', type: 'uml.Profile', label: 'Prof1' },
      { id: 'prof2', type: 'uml.Profile', label: 'Sub' },
      { id: 'cls1', type: 'uml.Class', label: 'NotAPkg' },
      { id: 'st1', type: 'uml.Stereotype', label: 'Tag', parent: 'prof1' },
      { id: 'blk1', type: 'sysml.Block', label: 'Blk1' },
    ],
    edges: [{ id: 'app1', type: 'uml.ProfileApplication', from: 'pkg1', to: 'prof1' }],
    views: [
      { id: 'vp', diagram: 'uml.profile', nodeIds: ['pkg1', 'pkg2', 'prof1', 'prof2', 'cls1', 'st1'] },
      { id: 'vk', diagram: 'uml.package', nodeIds: ['pkg1', 'pkg2', 'prof1', 'prof2', 'cls1'] },
      { id: 'vc', diagram: 'uml.class', nodeIds: ['pkg1', 'pkg2', 'prof1', 'prof2', 'cls1'] },
      { id: 'vo', diagram: 'uml.object', nodeIds: ['pkg1', 'pkg2', 'prof1', 'prof2', 'cls1'] },
      { id: 'vb', diagram: 'sysml.block-definition', nodeIds: ['pkg1', 'pkg2', 'prof1', 'prof2', 'blk1'] },
    ],
  };

  assert.deepEqual(ownerChoices(m, by(m, 'prof1')).map(o => o.id), ['pkg1', 'pkg2', 'prof1', 'prof2']);
  assert.equal(ownerChoices(m, m.edges[0]), null);

  for (const v of m.views) {
    const D = diagramOf(v);
    assert.deepEqual(D.owners(m, by(m, 'prof1'), v).map(o => o.id), ['pkg1', 'pkg2', 'prof1', 'prof2'], v.diagram);
    // sibling package name clash in pkg1 (pkg2 is also named 'Sub') is omitted for prof2 and refused by edits.owner
    assert.deepEqual(D.owners(m, by(m, 'prof2'), v).map(o => o.id), ['pkg2', 'prof1', 'prof2'], `${v.diagram}: clash excluded`);
    assert.deepEqual(D.edits.owner(m, v, 'prof2', 'pkg1'), { error: 'Pkg1 has a package named Sub already' }, v.diagram);
    assert.equal(D.edits.owner(m, v, 'prof1', 'pkg1'), null, v.diagram);
  }

  // Non-package owners emit owner-kinds warnings across views and ownerProblems()
  for (const [parent, viewId, word] of [
    ['cls1', 'vp', 'a class'],
    ['st1', 'vp', 'a stereotype'],
    ['cls1', 'vk', 'a class'],
    ['cls1', 'vc', 'a class'],
    ['cls1', 'vo', 'a class'],
    ['blk1', 'vb', 'a block'],
  ]) {
    const bad = structuredClone(m);
    by(bad, 'prof1').parent = parent;
    const direct = ownerProblems(bad, bad.views.find(v => v.id === viewId), []);
    assert.ok(direct.some(p => p.rule === 'owner-kinds' && p.level === 'warning' && p.ids.includes('prof1') && p.ids.includes(parent) && p.message.includes(word)), `${viewId} ${parent}`);
    const probs = validate(bad).filter(p => p.rule === 'owner-kinds' && p.ids.includes('prof1'));
    assert.ok(probs.length >= 1 && probs.every(p => p.level === 'warning' && p.path === 'nodes[2].parent'), `${viewId} ${parent} validate`);
  }

  // Package or Profile parents produce no owner-kinds warning
  for (const okParent of ['pkg1', 'prof2']) {
    const good = structuredClone(m);
    by(good, 'prof1').parent = okParent;
    assert.deepEqual(validate(good).filter(p => p.rule === 'owner-kinds'), [], okParent);
  }
});

test('audit 86 [3]: uml.profile add, rename, and Name field refuse duplicate sibling uml.Package names and uml.Profile-vs-uml.Package clashes', async () => {
  const { spawnSync } = await import('node:child_process');
  const m = {
    schemaVersion: 2,
    nodes: [
      N('pkg1', 'Package', 'Pkg'),
      N('pkg2', 'Package', 'Other'),
      N('prof1', 'Profile', 'Prof1'),
      N('innerPkg', 'Package', 'InnerPkg', 'pkg1'),
      N('inner2', 'Package', 'InnerTwo', 'pkg1'),
      N('innerProf', 'Profile', 'InnerProf', 'pkg1'),
      N('otherPkg', 'Package', 'InnerPkg', 'pkg2'),
      N('stereo1', 'Stereotype', 'tag', 'prof1'),
    ],
    edges: [],
    views: [{ id: 'vp', diagram: 'uml.profile', nodeIds: ['pkg1', 'pkg2', 'prof1', 'innerPkg', 'inner2', 'innerProf', 'otherPkg', 'stereo1'] }],
  };
  const v = m.views[0];
  const cl = diagramOf({ diagram: 'uml.class' });

  // Direct edits.add on uml.profile matches package-names and stereotype-names across root and nested boxes
  assert.deepEqual(T.edits.add(m, v, { type: 'uml.Package' }, 'Pkg', {}), { error: 'The model has a package named Pkg already' });
  assert.deepEqual(T.edits.add(m, v, { type: 'uml.Package' }, 'Prof1', {}), { error: 'The model has a package named Prof1 already' });
  assert.deepEqual(T.edits.add(m, v, { type: 'uml.Package' }, 'InnerPkg', { box: 'pkg1' }), { error: 'Pkg has a package named InnerPkg already' });
  assert.deepEqual(T.edits.add(m, v, { type: 'uml.Package' }, 'InnerProf', { box: 'pkg1' }), { error: 'Pkg has a package named InnerProf already' });
  assert.deepEqual(T.edits.add(m, v, { type: 'uml.Profile' }, 'InnerProf', {}), { error: 'The model has a profile named InnerProf already' });
  assert.deepEqual(T.edits.add(m, v, { type: 'uml.Profile' }, 'InnerPkg', { box: 'pkg1' }), { error: 'Pkg has a package named InnerPkg already' });
  assert.equal(T.edits.add(m, v, { type: 'uml.Package' }, 'InnerProf', { box: 'pkg2' }), null);
  assert.equal(T.edits.add(m, v, { type: 'uml.Package' }, '   ', {}), null);

  // Direct edits.rename and edits.field refuse duplicate Package and Package-vs-Profile clashes while allowing same/unique names
  for (const [id, next, expected] of [
    ['pkg2', 'Pkg', 'The model has a package named Pkg already'],
    ['pkg2', 'Prof1', 'The model has a package named Prof1 already'],
    ['prof1', 'Pkg', 'The model has a package named Pkg already'],
    ['inner2', 'InnerPkg', 'Pkg has a package named InnerPkg already'],
    ['inner2', 'InnerProf', 'Pkg has a package named InnerProf already'],
    ['innerProf', 'InnerPkg', 'Pkg has a package named InnerPkg already'],
    ['innerProf', 'Prof1', 'The model has a profile named Prof1 already'],
  ]) {
    assert.deepEqual(T.edits.rename(m, v, id, next), { error: expected }, `rename ${id} -> ${next}`);
    assert.deepEqual(T.edits.field(m, v, id, 'label', next), { error: expected }, `field string ${id} -> ${next}`);
    assert.deepEqual(T.edits.field(m, v, id, ['label'], next), { error: expected }, `field path ${id} -> ${next}`);
    assert.deepEqual(cl.edits.rename(m, v, id, next), { error: expected }, `class parity ${id} -> ${next}`);
  }
  assert.equal(T.edits.rename(m, v, 'pkg2', 'Other'), null);
  assert.equal(T.edits.field(m, v, 'pkg2', 'label', 'FreshPkg'), null);
  assert.equal(T.edits.field(m, v, 'prof1', 'label', 'FreshProf'), null);
  assert.equal(T.edits.field(m, v, 'pkg2', 'stereotypes', ['entity']), null);

  // umlimator_edit.mjs integration refuses palette add, F2 rename, and Name field edits with duplicate names
  const edit = step => JSON.parse(spawnSync(process.execPath, [new URL('../umlimator_edit.mjs', import.meta.url).pathname], {
    input: JSON.stringify({ model: m, steps: [step] }),
    encoding: 'utf8',
  }).stdout);
  assert.match(edit({ tool: 'add_card', view: 'vp', type: 'Package', label: 'Pkg' }).error, /The model has a package named Pkg already/);
  assert.match(edit({ tool: 'add_card', view: 'vp', type: 'Package', label: 'Prof1' }).error, /The model has a package named Prof1 already/);
  assert.match(edit({ tool: 'add_card', view: 'vp', type: 'Package', label: 'InnerPkg', box: 'pkg1' }).error, /Pkg has a package named InnerPkg already/);
  assert.match(edit({ tool: 'add_card', view: 'vp', type: 'Package', label: 'InnerProf', box: 'pkg1' }).error, /Pkg has a package named InnerProf already/);
  assert.match(edit({ tool: 'rename', view: 'vp', id: 'pkg2', label: 'Prof1' }).error, /The model has a package named Prof1 already/);
  assert.match(edit({ tool: 'set_field', view: 'vp', id: 'prof1', path: 'label', value: 'Pkg' }).error, /The model has a package named Pkg already/);
  const okStep = edit({ tool: 'add_card', view: 'vp', type: 'Package', label: 'FreshNested', box: 'pkg1' });
  assert.equal(okStep.error, undefined);
  assert.equal(validate(okStep.model).filter(p => p.rule === 'package-names').length, 0);
});

test('audit 89 [6]: uml.profile PDF rows and stereotyped member rows omit default in parameter directions via rowMember', () => {
  const m = {
    schemaVersion: 2,
    nodes: [
      { id: 'P', type: 'uml.Profile', label: 'P' },
      { id: 'S', type: 'uml.Stereotype', label: 'audit', parent: 'P', members: [
        { id: 'S.op', type: 'uml.Property', label: 'tag', props: { valueType: 'String' } },
      ] },
      { id: 'MC', type: 'uml.MetaclassReference', label: 'Operation', parent: 'P' },
      { id: 'pk', type: 'uml.Package', label: 'App' },
      { id: 'C', type: 'uml.Class', label: 'Svc', parent: 'pk', members: [
        { id: 'C.op1', type: 'uml.Operation', label: 'run', props: { visibility: 'public', parameters: [{ direction: 'in', name: 'a', valueType: 'Int' }, { direction: 'out', name: 'b', valueType: 'Str' }], returnType: 'Bool', stereotypes: ['audit'] } },
        { id: 'C.op2', type: 'uml.Operation', label: 'ping', props: { visibility: 'public', parameters: [{ direction: 'in', name: 'x', valueType: 'Str' }], returnType: 'Void' } },
      ] },
      { id: 'E', type: 'uml.Enumeration', label: 'Mode', parent: 'pk', members: [
        { id: 'E.lit', type: 'uml.EnumerationLiteral', label: 'FAST' },
        { id: 'E.op', type: 'uml.Operation', label: 'ping', props: { visibility: 'public', parameters: [{ direction: 'in', name: 'x', valueType: 'Str' }], returnType: 'Void' } },
      ] },
    ],
    edges: [
      { id: 'ext', type: 'uml.Extension', from: 'S', to: 'MC' },
      { id: 'app', type: 'uml.ProfileApplication', from: 'pk', to: 'P' },
    ],
    views: [{ id: 'vp', diagram: 'uml.profile', nodeIds: ['P', 'S', 'MC', 'pk', 'C', 'E'] }],
  };
  const rows = T.rows(m, m.views[0], 'C'), eRows = T.rows(m, m.views[0], 'E');
  assert.ok(rows.includes('+ run(a: Int, out b: Str): Bool: «audit» tag = ?'), JSON.stringify(rows));
  assert.ok(eRows.includes('+ ping(x: Str): Void'), JSON.stringify(eRows));
  assert.ok(!rows.concat(eRows).some(r => /\bin (?:a: Int|x: Str)/.test(r)), JSON.stringify([rows, eRows]));
  assert.equal(layout(m, 'vp').byId.C.compartments.at(-1).members[0].label, '«audit» + run(a: Int, out b: Str): Bool {tag = ?}');
});

test('Finding [2]: uml.Profile with applied stereotypes includes stereotype and tag rows in prRows, tablesOf, aria, and describe', () => {
  const m = {
    schemaVersion: 2,
    nodes: [
      N('meta', 'Profile', 'Meta'),
      N('dom', 'Stereotype', 'domain', 'meta', { members: [P('dt', 'team', 'String', { multiplicity: '0..1' })] }),
      N('mcP', 'MetaclassReference', 'Profile', 'meta'),
      N('pkg', 'Package', 'Org'),
      N('subP', 'Profile', 'Web', 'pkg', { props: { stereotypes: ['domain'], tags: { domain: { team: 'core' } } } }),
      N('subSt', 'Stereotype', 'route', 'subP'),
    ],
    edges: [
      L('e1', 'Extension', 'dom', 'mcP'),
      L('pa', 'ProfileApplication', 'pkg', 'meta'),
    ],
    views: [
      { id: 'vOpen', diagram: 'uml.profile', nodeIds: ['meta', 'dom', 'mcP', 'pkg', 'subP', 'subSt'] },
      { id: 'vClosed', diagram: 'uml.profile', nodeIds: ['meta', 'dom', 'mcP', 'pkg', 'subP'] },
    ],
  };
  assert.deepEqual(validate(m), []);
  assert.deepEqual(T.rows(m, m.views[0], 'subP'), ['«domain» team = core', '«route»']);
  const gOpen = layout(m, 'vOpen'), gClosed = layout(m, 'vClosed'), ctx = mapContext(m);
  const webRow = tablesOf(ctx, ctx.V.vOpen, gOpen)[0].rows.find(r => r.includes('<b>Web</b>'));
  assert.equal(webRow, '<tr><td><b>Web</b></td><td>Profile</td><td><p>«domain» team = core</p><p>«route»</p></td></tr>');
  assert.deepEqual(gClosed.byId.subP.stereotypes, ['profile', 'domain']);
  assert.equal(gClosed.byId.subP.aria, 'Profile Web (closed), «domain» team = core, «route»');
  assert.ok(describe(m, 'vClosed').includes('Profile Web (closed), «domain» team = core, «route».'));
});

test('audit 91 [7]: prAdd honors at.box and at.parent for Stereotype, MetaclassReference, and Enumeration including uml.Package', async () => {
  const { execFileSync } = await import('node:child_process');
  const { resolve } = await import('node:path');
  const edit = (model, step) => JSON.parse(execFileSync(process.execPath, [resolve('umlimator_edit.mjs')], {
    input: JSON.stringify({ model, steps: [step] }),
    encoding: 'utf8',
  }));

  const m = {
    schemaVersion: 2,
    nodes: [
      N('p1', 'Profile', 'P1'),
      N('s1', 'Stereotype', 'Foo', 'p1'),
      N('e1', 'Enumeration', 'Color', 'p1'),
      N('p2', 'Profile', 'P2'),
      N('pkg', 'Package', 'Pkg'),
      N('cls', 'Class', 'Cls', 'p1'),
    ],
    edges: [],
    views: [{ id: 'vp', diagram: 'uml.profile', nodeIds: ['p1', 's1', 'e1', 'p2', 'pkg', 'cls'] }],
  };
  const v = m.views[0], E = t => ({ type: 'uml.' + t });

  // at.box and at.parent override at.sel and view.nodeIds[0] for Stereotype, MetaclassReference, and Enumeration
  for (const at of [{ box: 'p2' }, { parent: 'p2' }, { sel: ['p1'], box: 'p2' }, { sel: ['p1'], parent: 'p2' }]) {
    assert.deepEqual(T.edits.add(m, v, E('Stereotype'), 'Foo', at), [{ op: 'add', element: { id: 'stereotype1', type: 'uml.Stereotype', label: 'Foo', parent: 'p2' }, view: 'vp' }]);
    assert.deepEqual(T.edits.add(m, v, E('MetaclassReference'), 'Class', at), [{ op: 'add', element: { id: 'metaclass1', type: 'uml.MetaclassReference', label: 'Class', parent: 'p2' }, view: 'vp' }]);
    assert.deepEqual(T.edits.add(m, v, E('Enumeration'), 'Color', at), [{ op: 'add', element: { id: 'enumeration1', type: 'uml.Enumeration', label: 'Color', parent: 'p2' }, view: 'vp' }]);
  }
  const fuzzy = T.edits.add(m, v, E('MetaclassReference'), 'Clas', { box: 'p2' });
  assert.equal(fuzzy.pick[0], 'Class');
  assert.equal(fuzzy.then(0)[0].element.parent, 'p2');

  // Canvas slots pass parent: null without box: still resolves via at.sel / view.nodeIds
  assert.equal(T.edits.add(m, v, E('Stereotype'), 'Bar', { sel: ['p2'], parent: null })[0].element.parent, 'p2');

  // Stereotype and MetaclassReference reject non-profile boxes before checking p1 clashes; missing owner rejected cleanly
  for (const bad of ['pkg', 'cls']) {
    assert.equal(T.edits.add(m, v, E('Stereotype'), 'Foo', { box: bad }).error, 'A stereotype is owned by a profile');
    assert.equal(T.edits.add(m, v, E('MetaclassReference'), 'Class', { box: bad }).error, 'A metaclass is owned by a profile');
  }
  assert.equal(T.edits.add(m, v, E('Stereotype'), 'Foo', { box: 'missing' }).error, 'No owner "missing"');

  // Enumeration accepts uml.Package (checking clashes in pkg, not p1) and rejects non-package/non-profile boxes
  const addEnumPkg = T.edits.add(m, v, E('Enumeration'), 'Color', { box: 'pkg' });
  assert.deepEqual(addEnumPkg, [{ op: 'add', element: { id: 'enumeration1', type: 'uml.Enumeration', label: 'Color', parent: 'pkg' }, view: 'vp' }]);
  assert.deepEqual(validate(apply(m, addEnumPkg)), []);
  assert.equal(T.edits.add(m, v, E('Enumeration'), 'Color', { box: 'cls' }).error, 'owner-kinds: "Color" cannot be owned by "Cls", a class: not a package');

  const pkgHasColor = structuredClone(m);
  pkgHasColor.nodes[4].parent = 'p1';
  pkgHasColor.nodes[2].parent = 'pkg';
  assert.equal(T.edits.add(pkgHasColor, pkgHasColor.views[0], E('Enumeration'), 'Color', { box: 'pkg' }).error, 'Pkg has a classifier named Color already');

  // umlimator_edit.mjs integration: Package Enumeration works even when p1 has Color or no profile is in vp.nodeIds
  const cliEnum = edit(m, { tool: 'add_card', view: 'vp', type: 'Enumeration', label: 'Color', box: 'pkg' });
  assert.equal(cliEnum.error, undefined);
  assert.deepEqual(validate(cliEnum.model), []);
  assert.equal(cliEnum.model.nodes.find(n => n.label === 'Color' && n.parent === 'pkg')?.type, 'uml.Enumeration');

  const noProfM = { schemaVersion: 2, nodes: [N('pkg', 'Package', 'Pkg')], edges: [], views: [{ id: 'vp', diagram: 'uml.profile', nodeIds: ['pkg'] }] };
  const cliNoProf = edit(noProfM, { tool: 'add_card', view: 'vp', type: 'Enumeration', label: 'Color', box: 'pkg' });
  assert.equal(cliNoProf.error, undefined);
  assert.equal(cliNoProf.model.nodes.find(n => n.label === 'Color')?.parent, 'pkg');

  assert.match(edit(m, { tool: 'add_card', view: 'vp', type: 'Stereotype', label: 'Foo', box: 'pkg' }).error, /A stereotype is owned by a profile/);
  assert.match(edit(m, { tool: 'add_card', view: 'vp', type: 'Metaclass', label: 'Class', box: 'pkg' }).error, /A metaclass is owned by a profile/);
  assert.match(edit(m, { tool: 'add_card', view: 'vp', type: 'Enumeration', label: 'Color', box: 'cls' }).error, /owner-kinds:/);
});

test('audit 92 [4]: profile diff omits deleted stereotypes, profile applications, extensions, generalizations, and tags on staying elements', () => {
  const mk = () => ({
    schemaVersion: 2,
    nodes: [
      { id: 'prof', type: 'uml.Profile', label: 'Conv' },
      { id: 'mc', type: 'uml.MetaclassReference', label: 'Class', parent: 'prof' },
      { id: 'stBase', type: 'uml.Stereotype', label: 'tracked', parent: 'prof', members: [
        { id: 'tOwner', type: 'uml.Property', label: 'owner', props: { valueType: 'String', multiplicity: '0..1' } },
      ] },
      { id: 'stEnt', type: 'uml.Stereotype', label: 'entity', parent: 'prof', members: [
        { id: 'tTbl', type: 'uml.Property', label: 'table', props: { valueType: 'String', multiplicity: '0..1' } },
      ] },
      { id: 'stOwned', type: 'uml.Stereotype', label: 'owned', parent: 'prof', members: [
        { id: 'tTeam', type: 'uml.Property', label: 'team', props: { valueType: 'String', multiplicity: '0..1' } },
      ] },
      { id: 'sales', type: 'uml.Package', label: 'sales' },
      { id: 'ord', type: 'uml.Class', label: 'Order', parent: 'sales', props: { stereotypes: ['entity'], tags: { entity: { table: 'orders' }, owned: { team: 'core' } } } },
      { id: 'legacy', type: 'uml.Class', label: 'Legacy', parent: 'sales', props: { stereotypes: ['entity'], tags: { entity: { table: 'legacy' } } } },
    ],
    edges: [
      { id: 'pa', type: 'uml.ProfileApplication', from: 'sales', to: 'prof' },
      { id: 'extEnt', type: 'uml.Extension', from: 'stEnt', to: 'mc' },
      { id: 'extOwned', type: 'uml.Extension', from: 'stOwned', to: 'mc', props: { isRequired: true } },
      { id: 'gen', type: 'uml.Generalization', from: 'stEnt', to: 'stBase' },
    ],
    views: [{ id: 'vp', diagram: 'uml.profile', nodeIds: ['prof', 'mc', 'stBase', 'stEnt', 'stOwned', 'sales', 'ord', 'legacy'] }],
  });
  const aria = (m, id) => { const g = layout(m, 'vp'); return (g.byId[id] || g.families.find(f => f.id === id))?.aria; };
  const svgAria = (s, id) => new RegExp(`data-id="${id}"[^>]*aria-label="([^"]*)"`).exec(s)?.[1]?.replace(/, (?:changed|added|removed)$/, '');
  const comps = (m, id) => (layout(m, 'vp').byId[id].compartments || []).map(c => c.name);
  const pdfRows = m => tablesOf(mapContext(m), m.views[0], layout(m, 'vp'))[0].rows.map(r => r.replace(/<[^>]+>/g, ''));

  // 1) Delete stereotype entity (+ clear ord's explicit usage) & delete legacy class: ord matches after; removed legacy keeps before tags
  const m1After = apply(mk(), [
    { op: 'delete', id: 'stEnt' },
    { op: 'delete', id: 'legacy' },
    { op: 'set', id: 'ord', path: ['props', 'stereotypes'], value: undefined },
    { op: 'set', id: 'ord', path: ['props', 'tags'], value: { owned: { team: 'core' } } },
  ]);
  const d1 = diff(mk(), m1After).model;
  assert.deepEqual(validate(d1), []);
  assert.deepEqual(comps(d1, 'ord'), comps(m1After, 'ord'));
  const s1A = svgOf(layout(m1After, 'vp')), s1D = svgOf(layout(d1, 'vp'));
  assert.equal(svgAria(s1D, 'ord'), svgAria(s1A, 'ord'));
  assert.ok(!s1D.includes('table = orders'));
  assert.ok(!aria(d1, 'prof').includes('«entity»'));
  assert.ok(aria(d1, 'legacy').includes('«entity»') && aria(d1, 'legacy').includes('table = legacy'));
  assert.ok(!describe(d1, 'vp').includes('table = orders'));
  assert.ok(pdfRows(d1).every(r => !r.includes('table = orders')));
  assert.deepEqual(diagramOf({ diagram: 'uml.profile' }).rows(d1, d1.views[0], 'ord'), diagramOf({ diagram: 'uml.profile' }).rows(m1After, m1After.views[0], 'ord'));

  // 2) Delete ProfileApplication: ord & sales match after
  const m2After = apply(mk(), [
    { op: 'delete', id: 'pa' },
    { op: 'set', id: 'ord', path: ['props', 'stereotypes'], value: undefined },
    { op: 'set', id: 'ord', path: ['props', 'tags'], value: undefined },
    { op: 'set', id: 'legacy', path: ['props', 'stereotypes'], value: undefined },
    { op: 'set', id: 'legacy', path: ['props', 'tags'], value: undefined },
  ]);
  const d2 = diff(mk(), m2After).model;
  assert.deepEqual(validate(d2), []);
  assert.deepEqual(comps(d2, 'ord'), comps(m2After, 'ord'));
  assert.equal(aria(d2, 'ord'), aria(m2After, 'ord'));
  assert.ok(!aria(d2, 'prof').includes('applied to sales'));

  // 3) Delete required Extension: mc and stOwned and ord match after
  const m3After = apply(mk(), [
    { op: 'delete', id: 'extOwned' },
    { op: 'set', id: 'ord', path: ['props', 'tags'], value: { entity: { table: 'orders' } } },
  ]);
  const d3 = diff(mk(), m3After).model;
  assert.deepEqual(validate(d3), validate(m3After));
  assert.deepEqual(validate(d3), []);
  assert.deepEqual(comps(d3, 'ord'), comps(m3After, 'ord'));
  assert.equal(aria(d3, 'mc'), aria(m3After, 'mc'));
  assert.equal(aria(d3, 'stOwned'), aria(m3After, 'stOwned'));
  assert.equal(aria(d3, 'ord'), aria(m3After, 'ord'));

  // 4) Delete Generalization between stereotypes: stEnt loses inherited owner tag & "a kind of «tracked»"
  const m4After = apply(mk(), [{ op: 'delete', id: 'gen' }]);
  const d4 = diff(mk(), m4After).model;
  assert.deepEqual(validate(d4), []);
  assert.equal(aria(d4, 'stEnt'), aria(m4After, 'stEnt'));
  assert.equal(aria(d4, 'ord'), aria(m4After, 'ord'));
  assert.ok(!svgOf(layout(d4, 'vp')).includes('owner ='));
});

test('audit 94 [5]: stereotype and metaclass ownerRequired omits "none" when owned across UML and SysML types offering owners', async () => {
  const { typedEditor } = await import('../src/canvas/edit.js');
  await import('../src/uml/class.js');
  await import('../src/uml/object.js');
  await import('../src/uml/composite.js');
  await import('../src/sysml/blocks.js');
  await import('../src/sysml/internal.js');
  await import('../src/sysml/parametric.js');

  const expectedDiagrams = [
    'uml.profile', 'uml.class', 'uml.package', 'uml.object', 'uml.composite-structure',
    'sysml.block-definition', 'sysml.internal-block', 'sysml.parametric',
  ];
  for (const diagram of expectedDiagrams) {
    assert.deepEqual(diagramOf({ diagram }).ownerRequired, ['uml.Stereotype', 'uml.MetaclassReference'], diagram);
  }

  const makeEl = tag => {
    const el = {
      tagName: tag.toUpperCase(), _html: '', children: [], dataset: {}, style: {}, hidden: false, attributes: {},
      setAttribute(k, v) { this.attributes[k] = v; }, removeAttribute(k) { delete this.attributes[k]; },
      addEventListener() {}, removeEventListener() {}, appendChild(c) { this.children.push(c); return c; }, remove() {},
      querySelector(s) { const k = s.match(/^\.([\w-]+)$/); return k ? this.children.find(c => (c.className || '').split(/\s+/).includes(k[1])) || null : null; },
      querySelectorAll: () => [], contains: () => false,
      set innerHTML(h) {
        this._html = h;
        if (tag === 'aside') for (const [, cls] of h.matchAll(/<section class="([^"]+)"/g)) {
          const sec = makeEl('section'); sec.className = cls; this.children.push(sec);
        }
      },
      get innerHTML() { return this._html; },
    };
    return el;
  };
  const prevDoc = globalThis.document;
  globalThis.document = { createElement: makeEl };
  try {
    const base = {
      schemaVersion: 2,
      nodes: [
        N('prof', 'Profile', 'Conv'),
        N('st', 'Stereotype', 'entity', 'prof'),
        N('mc', 'MetaclassReference', 'Class', 'prof'),
        N('loose', 'Stereotype', 'loose'),
        { id: 'subj', type: 'sysml.Block', label: 'Subj' },
        { id: 'csubj', type: 'uml.Class', label: 'CSubj' },
      ],
      edges: [],
      views: [{ id: 'v', diagram: 'uml.profile', nodeIds: ['prof', 'st', 'mc', 'loose'] }],
    };
    for (const diagram of expectedDiagrams) {
      const m = structuredClone(base);
      m.views[0].diagram = diagram;
      if (diagram === 'uml.composite-structure') m.views[0].subject = 'csubj';
      if (diagram === 'sysml.internal-block' || diagram === 'sysml.parametric') m.views[0].subject = 'subj';
      const D = diagramOf(m.views[0]);
      for (const ownedId of ['st', 'mc']) {
        assert.ok(D.edits.owner(m, m.views[0], ownedId, null)?.error, `${diagram} refuses null owner for ${ownedId}`);
        const host = makeEl('div'), stDiv = makeEl('div'); host.appendChild(stDiv);
        const emitted = [];
        const ed = typedEditor({
          root: host, stage: stDiv, can: () => true, model: () => m, view: () => 'v',
          sel: () => ({ type: 'node', id: ownedId, view: 'v' }),
          picked: () => [{ type: 'node', id: ownedId, view: 'v' }],
          geo: () => ({ byId: {}, nodes: [], edges: [] }), cam: () => ({ s: { cx: 0, cy: 0, k: 1 } }), toWorld: (x, y) => [x, y],
          emit: c => { emitted.push(c); return true; }, status() {}, say() {}, drawn: () => true, touch() {},
        });
        ed.mount();
        const selHtml = host.querySelector('.um-editor')?.querySelector('.um-props')?.innerHTML.match(/<select[^>]*data-owner[\s\S]*?<\/select>/)?.[0] || '';
        assert.doesNotMatch(selHtml, /<option value="">none<\/option>/, `${diagram} ${ownedId} hides "none"`);
        assert.match(selHtml, /<option value="prof" selected>Conv<\/option>/, `${diagram} ${ownedId} shows owner`);
        assert.equal(ed.owner(ownedId, null), false);
        assert.deepEqual(emitted, []);
      }

      // Unowned malformed stereotype still offers "none" so its owner field isn't silently misbound
      const hostLoose = makeEl('div'), stLoose = makeEl('div'); hostLoose.appendChild(stLoose);
      const edLoose = typedEditor({
        root: hostLoose, stage: stLoose, can: () => true, model: () => m, view: () => 'v',
        sel: () => ({ type: 'node', id: 'loose', view: 'v' }),
        picked: () => [{ type: 'node', id: 'loose', view: 'v' }],
        geo: () => ({ byId: {}, nodes: [], edges: [] }), cam: () => ({ s: { cx: 0, cy: 0, k: 1 } }), toWorld: (x, y) => [x, y],
        emit: () => true, status() {}, say() {}, drawn: () => true, touch() {},
      });
      edLoose.mount();
      const looseHtml = hostLoose.querySelector('.um-editor')?.querySelector('.um-props')?.innerHTML.match(/<select[^>]*data-owner[\s\S]*?<\/select>/)?.[0] || '';
      assert.match(looseHtml, /<option value=""[^>]*>none<\/option>/, `${diagram} unowned still shows "none"`);
    }
  } finally {
    globalThis.document = prevDoc;
  }
});

test('audit 95 [3]: uml.profile validate() scales near-linearly across many views and invalidates cache on in-place edits (timed)', () => {
  const mk = n => ({
    schemaVersion: 2,
    nodes: [
      { id: 'prof', type: 'uml.Profile', label: 'Prof' },
      ...Array.from({ length: n }, (_, i) => ({ id: `st${i}`, type: 'uml.Stereotype', parent: 'prof', label: `s${i}` })),
    ],
    edges: [],
    views: Array.from({ length: n }, (_, i) => ({ id: `v${i}`, diagram: 'uml.profile', nodeIds: ['prof', `st${i}`] })),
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
  console.log(`# profile multi-view validate 300=${tq.toFixed(1)}ms 1200=${tf.toFixed(1)}ms (${ratio.toFixed(2)}x)`);
  assert.ok(ratio < 8, `expected near-linear profile validate (< 8x for 4x), got ${ratio.toFixed(2)}x (${tq.toFixed(1)}ms -> ${tf.toFixed(1)}ms)`);

  const mut = mk(4);
  assert.deepEqual(validate(mut), []);
  mut.nodes[2].label = mut.nodes[1].label;
  assert.equal(validate(mut).filter(p => p.rule === 'stereotype-names').length, 1);
});
