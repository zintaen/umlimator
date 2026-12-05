// The PDF's tables per type (work package 4.9, notes/stage-4.md §15, R9): a type's `word(model, id)` is an element's kind
// and its `rows(model, view, id)` what is listed in place of its members; a typed view's first table is headed "Elements".
// Imports src/ to reach print.js's tables (tablesOf), which printDoc pours into the PDF's columns.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { registerDiagramType } from '../src/core/registry.js';
import '../src/map/typed.js';
import '../src/uml/class.js';
import '../src/uml/object.js';
import '../src/uml/package.js';
import '../src/uml/deployment.js';
// every other type too, for the integration fixture's typed views (step 3 of the one-model plan)
import '../src/typed/layout.js';
import '../src/typed/draw.js';
import '../src/uml/sequence.js';
import '../src/uml/communication.js';
import '../src/uml/usecase.js';
import '../src/uml/activity.js';
import '../src/uml/state.js';
import '../src/uml/overview.js';
import '../src/uml/component.js';
import '../src/uml/composite.js';
import '../src/uml/profile.js';
import '../src/uml/timing.js';
import '../src/uml/information.js';
import '../src/er/er.js';
import '../src/flowchart/flowchart.js';
import '../src/dfd/dfd.js';
import '../src/c4/c4.js';
import '../src/c4/views.js';
import '../src/mindmap/mindmap.js';
import '../src/cloud/cloud.js';
import '../src/bpmn/process.js';
import '../src/sysml/requirement.js';
import '../src/sysml/blocks.js';
import '../src/sysml/internal.js';
import '../src/sysml/parametric.js';
import { layout } from '../src/map/api.js';
import { mapContext } from '../src/map/context.js';
import { printDoc, tablesOf } from '../src/page/print.js';
import { render } from '../src/canvas/render.js';

const read = p => JSON.parse(readFileSync(new URL(p, import.meta.url)));
// the geometry the tables read: the cards drawn, their steps and opened views, the lines drawn and their kinds (a typed view's
// tables list only what its type draws: audits 15, 29)
const NONE = { nodes: ['placed', 'plain', 'empty', 'nil', 'text'].map(id => ({ id })), edges: ['go', 'back', 'none'].map(_id => ({ _id })) };
const cells = row => [...row.matchAll(/<td>(.*?)<\/td>/g)].map(m => m[1]);

const seen = [];
registerDiagramType('test.print', {
  word: (model, id) => model.nodes.find(n => n.id === id).props?.kind, // none: the type word, as before
  rows: (model, view, id) => { seen.push([model.title, view.id, id]); const r = { plain: undefined, empty: [], nil: null, text: 'not a list' }; return id in r ? r[id] : ['entry / reserve the books', 'in <Warehouse>']; }, // all but a list: the members
});
const M = { schemaVersion: 2, title: 'print test',
  nodes: [{ id: 'placed', type: 'test.State', label: 'Placed', props: { kind: 'Initial pseudostate' }, members: [{ id: 'placed.r', type: 'test.Region', label: 'never listed' }] },
    ...['plain', 'empty', 'nil', 'text'].map(id => ({ id, type: 'test.State', label: id, members: [{ id: id + '.r', type: 'test.Region', label: 'its member' }] }))],
  edges: [{ id: 'go', type: 'test.Transition', from: 'placed', to: 'plain', label: 'pay' }],
  views: [{ id: 'sm', diagram: 'test.print', nodeIds: ['placed', 'plain', 'empty', 'nil', 'text'], edges: ['go'] }] };

test('a type\'s word and rows: the element\'s kind and what is listed for it, escaped; with none, the type word and its members', () => {
  const ctx = mapContext(M), [els, lines] = tablesOf(ctx, ctx.V.sm, NONE);
  assert.match(els.title, /^Elements <span>5<\/span>$/);
  assert.equal(els.head, '<th>Card</th><th>Kind</th><th>Members</th>'); // the header row as R8's, which tests/cli.py reads
  assert.deepEqual(els.rows.map(cells), [['<b>Placed</b>', 'Initial pseudostate', '<p>entry / reserve the books</p><p>in &lt;Warehouse&gt;</p>'],
    ['<b>plain</b>', 'State', '<p>its member</p>'], ['<b>empty</b>', 'State', ''], ['<b>nil</b>', 'State', '<p>its member</p>'], ['<b>text</b>', 'State', '<p>its member</p>']]);
  assert.deepEqual(seen, ['placed', 'plain', 'empty', 'nil', 'text'].map(id => ['print test', 'sm', id])); // the model, the view and the element's id
  assert.deepEqual(lines.rows.map(cells), [['<i class="w" style="border-color:var(--um-w-calls)"></i>Placed → plain', 'pay', 'Transition']]);
});

// What printDoc listed before 4.9, for the examples drawn today: pinned as one hash a file over its views' tables, those
// of a typed view with their old heading, "Cards". A change to one of these examples or to the tables changes its hash.
const PINNED = {
  'integration.json': '8e1ff49bb32ff6b4', 'integration-c4.json': 'c7f6f8f4e268c695', 'monorepo.json': '4e2638724ead87d6', 'shapes.json': '49fdf9fb182b383b',
  'sales-classes.json': 'cea8962c5cc55d53', 'order-objects.json': '67b4d8e36a4b59c5', 'bookshop-packages.json': '61f60b0985090f3d', // 6.7: the profile's row and its application's
}; // audit 1: a typed view's element by its drawn name (catalog::Book, ada : Customer), so sales-classes and order-objects changed
// integration.json (tests/fixtures/, the integration fixture, a moped share) changed when the rider shop's three views
// (overview, api, checkout, from bookshop.json) joined it, and again when its typed views joined it (step 3): the tables of
// all its 49 views, the trips map's fare, lifecycle and trip API and the fleet map's battery monitor and rebalance planner now
// opening typed views; and again in step 4: the dock feed, demand and rider help views joined it (52 views), and the fleet
// map's dock listener and demand forecast open two of them. Step 4 also took out the files the model replaced (bookshop,
// clinic, weather, assistant, states) and pinned the clinic's successor, integration-c4.json, the import of
// tests/fixtures/integration.dsl. Both changed again when they left examples/ for tests/fixtures/ and their ids and labels
// were renamed

test('a typed view\'s tables name each element as drawn: two Order classes shown without their packages are sales::Order and wholesale::Order (audit 1)', () => {
  const m = read('../examples/bookshop-packages.json'), ids = m.nodes.filter(n => n.label === 'Order').map(n => n.id);
  m.views.push({ id: 'two', diagram: 'uml.package', nodeIds: ids });
  const ctx = mapContext(m), names = tablesOf(ctx, ctx.V.two, ctx.buildGeo('two'))[0].rows.map(r => /<b>(.*?)<\/b>/.exec(r)[1]);
  assert.deepEqual(names.sort(), ['sales::Order', 'wholesale::Order']);
});

test('maps\' tables are unchanged; a class, object or package view\'s are unchanged but for the heading, "Elements", and drawn names', () => {
  const got = {};
  for (const f of Object.keys(PINNED)) {
    const ctx = mapContext(read((f.startsWith('integration') ? './fixtures/' : '../examples/') + f)), all = ctx.views.map(v => {
      const ts = tablesOf(ctx, v, ctx.buildGeo(v.id)), typed = (v.diagram ?? 'map') !== 'map';
      assert.match(ts[0].title, typed ? /^Elements / : /^Cards /, `${f} ${v.id}`);
      return ts.filter(t => t.rows.length).map(t => ({ ...t, title: t.title.replace(/^Elements /, 'Cards ') })); // as printDoc pours them
    });
    got[f] = createHash('sha256').update(JSON.stringify(all)).digest('hex').slice(0, 16);
  }
  assert.deepEqual(got, PINNED);
});

// The lines table (milestone 2 §9, S17): a type's text(model, view, id) is what a line says, shown before its label
const said = [];
registerDiagramType('test.printtext', { text: (model, view, id) => { said.push([model.title, view.id, id]); return { go: 'conveys <Order>', back: '' }[id]; } });
test('a type\'s text is a line\'s Label cell, escaped; with none from it, the line\'s label; a type without text shows label', () => {
  const m = structuredClone(M); m.edges.push({ id: 'back', type: 'test.Transition', from: 'plain', to: 'placed', label: 'refund' }, { id: 'none', type: 'test.Transition', from: 'empty', to: 'nil', label: 'ship' });
  m.views[0].edges.push('back', 'none'); m.views.push({ ...m.views[0], id: 'sm2', diagram: 'test.printtext' });
  const ctx = mapContext(m), label = v => tablesOf(ctx, ctx.V[v], NONE)[1].rows.map(r => cells(r)[1]);
  assert.deepEqual(label('sm2'), ['conveys &lt;Order&gt;', 'refund', 'ship']);
  assert.deepEqual(said, [['print test', 'sm2', 'go'], ['print test', 'sm2', 'back'], ['print test', 'sm2', 'none']]);
  assert.deepEqual(label('sm'), ['pay', 'refund', 'ship']); // test.print gives no text
});

test('no conformance note says a typed view\'s table heading reads "Cards": it reads "Elements" (audit 1)', () => {
  const dir = new URL('../docs/diagrams/conformance/', import.meta.url);
  const stale = readdirSync(dir).filter(f => /heading (still )?says "Cards"/.test(readFileSync(new URL(f, dir), 'utf8')));
  assert.deepEqual(stale, []);
});

test('a typed view\'s Lines table lists the lines its type draws, not every model line between its elements (audit 2)', () => {
  const C = (id, label, more = {}) => ({ id, type: 'uml.Class', label, ...more });
  for (const m of [
    { schemaVersion: 2, nodes: [C('a', 'A'), C('b', 'B')], edges: [{ id: 'x', type: 'uml.Association', from: 'a', to: 'b' }], views: [{ id: 'v', diagram: 'uml.package', nodeIds: ['a', 'b'] }] },
    { schemaVersion: 2, nodes: [{ id: 'p', type: 'uml.Package', label: 'p' }, C('a', 'A', { parent: 'p' })], edges: [{ id: 'x', type: 'uml.Dependency', from: 'p', to: 'a' }], views: [{ id: 'v', diagram: 'uml.class', nodeIds: ['p', 'a'] }] },
    { schemaVersion: 2, nodes: [C('a', 'A'), C('b', 'B'), { id: 'o', type: 'uml.InstanceSpecification', label: 'o', props: { classifier: 'A' } }], edges: [{ id: 'x', type: 'uml.Association', from: 'a', to: 'b' }], views: [{ id: 'v', diagram: 'uml.object', nodeIds: ['a', 'b', 'o'] }] },
    { schemaVersion: 2, nodes: [{ id: 'n', type: 'uml.Node', label: 'Server' }, { id: 'j', type: 'uml.Artifact', label: 'app.jar', parent: 'n' }], edges: [{ id: 'x', type: 'uml.Deployment', from: 'j', to: 'n' }], views: [{ id: 'v', diagram: 'uml.deployment', nodeIds: ['n', 'j'] }] }]) {
    const g = layout(m, 'v'), ctx = mapContext(m);
    assert.deepEqual(g.edges, [], m.views[0].diagram);
    assert.deepEqual(tablesOf(ctx, ctx.V.v, g)[1].rows, [], m.views[0].diagram);
  }
});

test('no conformance note says Tab stops on a box: a box is reached through the outline of elements, as in the package note (audit 2)', () => {
  const dir = new URL('../docs/diagrams/conformance/', import.meta.url);
  const stale = readdirSync(dir).filter(f => /Tab\s+reads\s+(each box and|a box,|the subject and|the actors, then each subject and)/.test(readFileSync(new URL(f, dir), 'utf8')));
  assert.deepEqual(stale, []);
});

test('the Lines table lists a line drawn to a member\'s owner: an association from a property, a comment on one (audit 3)', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'order', type: 'uml.Class', label: 'Order', members: [{ id: 'order.customer', type: 'uml.Property', label: 'customer' }] },
    { id: 'customer', type: 'uml.Class', label: 'Customer' }, { id: 'note', type: 'uml.Comment', label: 'kept by id' }],
  edges: [{ id: 'ref', type: 'uml.Association', from: 'order.customer', to: 'customer', label: 'refers to' }, { id: 'about', type: 'uml.CommentLink', from: 'note', to: 'order.customer' },
    { id: 'plain', type: 'uml.Dependency', from: 'order', to: 'customer' }], views: [{ id: 'v', diagram: 'uml.class', nodeIds: ['order', 'customer', 'note'] }] };
  const ctx = mapContext(m), lines = tablesOf(ctx, ctx.V.v, ctx.buildGeo('v'))[1], text = lines.rows.map(r => r.replace(/<[^>]+>/g, ''));
  assert.match(lines.title, /<span>3<\/span>/); assert.ok(text.includes('Order → Customerrefers toAssociation') && text.some(t => t.startsWith('kept by id → Order')), text);
});

test('audit 8: an open package is named in the tables as it is drawn, by its qualified name', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'sales', type: 'uml.Package', label: 'sales' }, { id: 'orders', type: 'uml.Package', label: 'orders', parent: 'sales' },
    { id: 'Order', type: 'uml.Class', label: 'Order', parent: 'orders' }, { id: 'billing', type: 'uml.Package', label: 'billing', parent: 'sales' }],
    edges: [{ id: 'imp', type: 'uml.PackageImport', from: 'billing', to: 'orders' }], views: [{ id: 'v', diagram: 'uml.package', nodeIds: ['orders', 'Order', 'billing'] }] };
  const ctx = mapContext(m), [els, lines] = tablesOf(ctx, ctx.V.v, ctx.buildGeo('v')), text = t => t.rows.map(r => r.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
  assert.deepEqual(text(els), ['sales::orders Package', 'Order Class', 'sales::billing Package']);
  assert.deepEqual(text(lines), ['sales::billing → sales::orders Package import']);
});

test('audit 29: the PDF prints what the view draws: type "" is no type, its Kind "Element" as named; a class drawn with no compartments lists no members', async () => {
  for (const f of ['component', 'composite', 'activity', 'information', 'usecase', 'state', 'overview']) await import(`../src/uml/${f}.js`);
  for (const f of ['internal', 'parametric', 'requirement']) await import(`../src/sysml/${f}.js`);
  const text = (m, i = 0) => { const ctx = mapContext(m); return tablesOf(ctx, ctx.V.v, ctx.buildGeo('v'))[i].rows.map(r => r.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()); };
  for (const diagram of ['uml.component', 'uml.deployment', 'uml.composite-structure', 'uml.activity', 'uml.information-flow', 'uml.use-case', 'uml.state-machine', 'uml.interaction-overview', 'sysml.internal-block', 'sysml.parametric', 'sysml.requirement'])
    for (const type of [undefined, '']) { const m = { schemaVersion: 2, nodes: [{ id: 'u', ...(type !== undefined ? { type } : {}), label: 'Plain' }], edges: [], views: [{ id: 'v', diagram, nodeIds: ['u'] }] };
      assert.equal(layout(m, 'v').nodes.find(n => n.id === 'u').aria, 'Element Plain', `${diagram} ${JSON.stringify(type)}`);
      assert.deepEqual(text(m), ['Plain Element'], `${diagram} ${JSON.stringify(type)}: the Kind, as its accessible name`); }
  const money = { id: 'money', type: 'uml.Class', label: 'Money', members: [{ id: 'amt', type: 'uml.Property', label: 'amount', props: { valueType: 'Int' } }, { id: 'add', type: 'uml.Operation', label: 'add' }] };
  for (const diagram of ['uml.component', 'uml.composite-structure', 'uml.deployment', 'uml.package', 'uml.information-flow'])
    assert.deepEqual(text({ schemaVersion: 2, nodes: [money], edges: [], views: [{ id: 'v', diagram, nodeIds: ['money'] }] }), ['Money Class'], diagram);
  const ifM = {
    schemaVersion: 2,
    nodes: [
      money,
      { id: 'mailer', type: 'uml.Interface', label: 'Mailer', members: [{ id: 'send', type: 'uml.Operation', label: 'send' }] },
      { id: 'gw', type: 'uml.Component', label: 'Gateway', members: [{ id: 'port', type: 'uml.Port', label: 'rides' }] },
      { id: 'pay', type: 'uml.Class', label: 'Payment', members: [{ id: 'ref', type: 'uml.Property', label: 'ref' }] },
    ],
    edges: [{ id: 'f1', type: 'uml.InformationFlow', from: 'money', to: 'gw', props: { conveyed: ['pay'] } }],
    views: [
      { id: 'cls', diagram: 'uml.class', nodeIds: ['money', 'mailer', 'gw', 'pay'] },
      { id: 'v', diagram: 'uml.information-flow', nodeIds: ['money', 'mailer', 'gw', 'pay'] },
    ],
  };
  const clsCtx = mapContext(ifM);
  const clsRows = tablesOf(clsCtx, clsCtx.V.cls, clsCtx.buildGeo('cls'))[0].rows.map(r => r.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
  assert.deepEqual(clsRows, ['Money Class amount: Int add()', 'Mailer Interface send()', 'Gateway Component', 'Payment Class ref']);
  assert.deepEqual(text(ifM), ['Money Class', 'Mailer Interface', 'Gateway Component', 'Payment Class Money → Gateway']);
  // an interface as a ball draws no compartment; as a box, its operations and attributes
  const I = { id: 'i', type: 'uml.Interface', label: 'Pay', members: [{ id: 'op', type: 'uml.Operation', label: 'pay' }] }, cv = present => ({ schemaVersion: 2, nodes: [I], edges: [], views: [{ id: 'v', diagram: 'uml.component', nodeIds: ['i'], ...present }] });
  assert.deepEqual(text(cv({})), ['Pay Interface pay()']);
  assert.deepEqual(text(cv({ present: { i: { as: 'ball' } } })), ['Pay Interface']);
});


// audit 30: one rule for an element or a line of no type, of type "", or of a type of no notation, in every type: what the
// view draws and calls it (its accessible name) is what describe(), the PDF's Kind and validate()'s words say. Every type src/
// registers, read from the sources so a new one is held to it too
test('audit 30: in every type, an element or line of no type (or "", or of no notation) is drawn, named, described, printed and warned of alike', async () => {
  const build = readFileSync(new URL('../tools/build.mjs', import.meta.url), 'utf8');
  for (const f of [...build.matchAll(/'([a-z0-9]+\/[a-z0-9-]+)'/g)].map(m => m[1])) await import(`../src/${f}.js`);
  const { diagramOf } = await import('../src/core/registry.js'), { validate } = await import('../src/map/validate.js'), { describe } = await import('../src/map/insight.js');
  const src = p => readdirSync(new URL(`../src/${p}/`, import.meta.url)).map(f => readFileSync(new URL(`../src/${p}/${f}`, import.meta.url), 'utf8')).join('\n');
  const { C4_TYPES } = await import('../src/c4/c4.js'), { C4_VIEW_TYPES } = await import('../src/c4/views.js');
  const names = [...new Set([...readdirSync(new URL('../src/', import.meta.url)).flatMap(d => [...src(d).matchAll(/registerDiagramType\('([a-z0-9.-]+)'/g)].map(m => m[1])), ...[...C4_TYPES, ...C4_VIEW_TYPES].map(T => T.name)])]
    .filter(d => d !== 'map' && diagramOf({ diagram: d }));
  assert.ok(names.length >= 30, names.join());
  const an = w => (/^[aeiou]/i.test(w) ? 'an ' : 'a ') + w, drawnAs = w => (w === 'Line' ? 'a plain line' : an(w.toLowerCase()));
  const bad = [], warn = console.warn; console.warn = () => {};
  try {
    for (const d of names) {
      const say = (what, ok, got) => { if (!ok) bad.push(`${d} ${what}: ${JSON.stringify(got)}`); }, seen = {};
      for (const type of [undefined, '', 'fooBar']) {
        const has = type === undefined ? {} : { type }, q = JSON.stringify(type);
        const not = eg => (type === undefined ? `has no <notation>.<Name> type (${eg})` : `type ${q} is not <notation>.<Name> (${eg})`); // no type: not "type undefined" (audit 31)
        const m = { schemaVersion: 2, nodes: [{ id: 'x', label: 'Thing', ...has, members: [{ id: 'mm', label: 'zork', ...has }] }, { id: 'a', label: 'A' }, { id: 'b', label: 'B' }], edges: [],
          views: [{ id: 'v', diagram: d, title: 'V', nodeIds: ['x', 'a', 'b'], edges: [{ id: 'e', from: 'a', to: 'b', label: 'qux', ...has }] }] };
        const g = layout(m, 'v'), n = g.nodes.find(y => y.id === 'x'), e = g.edges.find(y => y.id === 'e' || (y.ids || []).includes('e'));
        const ps = validate(m), at = p => (ps.find(y => y.path === p) || {}).message, ctx = mapContext(m), [els, lines] = tablesOf(ctx, ctx.V.v, ctx.buildGeo('v'));
        const row = els.rows.find(r => r.includes('<b>Thing</b>')), k = row && cells(row)[1], desc = describe(m, 'v'), lr = lines.rows[0], lk = lr && cells(lr).at(-1);
        // the element: its kind as its name starts, in the PDF and describe(); "" as no type; validate() says what is drawn
        const word = n && typeof n.aria === 'string' && n.aria.includes(' Thing') ? n.aria.slice(0, n.aria.indexOf(' Thing')) : null;
        if (type !== 'fooBar') seen.node ??= n && n.aria; else say('node of no notation: its PDF Kind as named', !n || word === k, [n && n.aria, k]);
        if (type === '') say('"" node: as no type', (n && n.aria) === seen.node, [n && n.aria, seen.node]);
        if (type !== 'fooBar' && !n) { say(`${q} node not drawn: not printed nor described`, !row && !/Thing/.test(desc), desc);
          if (type === '') say('"" node: warned not drawn', at('nodes[0].type') === 'type "" is not <notation>.<Name> (uml.Class): not drawn', at('nodes[0].type')); }
        else if (type !== 'fooBar') { say(`${q} node: PDF Kind as named`, !!word && k === word, [n.aria, k]); say(`${q} node: described as named`, !!word && new RegExp(`\\b${word}`, 'i').test(desc) && /Thing/.test(desc), desc);
          if (type === '') say('"" node: warned drawn as named', at('nodes[0].type') === `type "" is not <notation>.<Name> (uml.Class): drawn as ${an(String(word).toLowerCase())}`, at('nodes[0].type')); }
        // the member: no view draws one of no kind, and validate() says so
        if (type !== 'fooBar') { say(`${q} member not drawn`, !JSON.stringify(g).includes('zork'), 'zork'); say(`${q} member: warned not drawn`, at('nodes[0].members[0].type') === `${not('uml.Property')}: not drawn`, at('nodes[0].members[0].type')); }
        // the line: its kind as its name starts ("Line", "Data flow"), in the PDF's Lines and validate()'s words; of no notation, as
        // written, or "Line" where a view names every kind it does not know so (a class view, BPMN)
        const lw = e && typeof e.aria === 'string' ? e.aria.slice(0, Math.min(...[' qux', ' from'].map(w => e.aria.indexOf(w)).filter(i => i > 0))) : null;
        if (type !== 'fooBar') seen.line ??= e && e.aria;
        if (type === '') say('"" line: as no type', (e && e.aria) === seen.line, [e && e.aria, seen.line]);
        if (!e) say(`${q} line not drawn: warned so`, at('views[0].edges[0].type') === `${not('uml.Dependency')}: not drawn`, at('views[0].edges[0].type'));
        else { say(`${q} line: PDF Kind as named`, lk === lw || type === 'fooBar' && lw === 'Line' && lk === 'fooBar', [e.aria, lk]);
          say(`${q} line: warned drawn as named`, at('views[0].edges[0].type') === `${not('uml.Dependency')}: drawn as ${drawnAs(type === 'fooBar' && lw === 'fooBar' ? 'Line' : lw)}`, [at('views[0].edges[0].type'), e.aria]); }
      }
    }
  } finally { console.warn = warn; }
  assert.deepEqual(bad, []);
});

test('tablesOf includes inline view.edges whose endpoints are ports or members and keeps view-scoped lineIds (audit 83 #4)', () => {
  const mkInline = (diagram, v1Edges, v2Edges) => diagram === 'uml.composite-structure' ? ({
    schemaVersion: 2,
    title: 'Inline composite edges',
    nodes: [{
      id: 'sys', type: 'uml.Component', label: 'System', line: 1,
      members: [
        { id: 'pSys', type: 'uml.Port', label: 'in' },
        { id: 'partA', type: 'uml.Property', label: 'a' },
        { id: 'partB', type: 'uml.Property', label: 'b' },
      ],
    }],
    edges: [{ id: 'shared-edge', type: 'uml.Connector', from: 'partA', to: 'partB', label: 'shared' }],
    views: [
      { id: 'v1', title: 'V1', diagram, subject: 'sys', nodeIds: ['sys'], edges: v1Edges },
      { id: 'v2', title: 'V2', diagram, subject: 'sys', nodeIds: ['sys'], edges: v2Edges },
    ],
  }) : ({
    schemaVersion: 2,
    title: 'Inline typed edges',
    nodes: [
      { id: 'c1', label: 'Orders', type: diagram === 'uml.class' ? 'uml.Class' : 'uml.Component', members: diagram === 'uml.class' ? [{ id: 'c1.a1', type: 'uml.Property', label: 'id' }] : [{ id: 'p1', type: 'uml.Port', label: 'out' }], line: 1 },
      { id: 'c2', label: 'Billing', type: diagram === 'uml.class' ? 'uml.Class' : 'uml.Component', members: diagram === 'uml.class' ? [{ id: 'c2.a2', type: 'uml.Property', label: 'orderId' }] : [{ id: 'p2', type: 'uml.Port', label: 'in' }], line: 2 },
    ],
    edges: [{ id: 'shared-edge', type: 'uml.Dependency', from: 'c1', to: 'c2', label: 'shared' }],
    views: [
      { id: 'v1', title: 'V1', diagram, nodeIds: ['c1', 'c2'], edges: v1Edges },
      ...(v2Edges ? [{ id: 'v2', title: 'V2', diagram, nodeIds: ['c1', 'c2'], edges: v2Edges }] : []),
    ],
  });
  for (const diagram of ['uml.component', 'uml.composite-structure', 'uml.class']) {
    const endA = diagram === 'uml.class' ? 'c1.a1' : diagram === 'uml.composite-structure' ? 'pSys' : 'p1';
    const endB = diagram === 'uml.class' ? 'c2.a2' : diagram === 'uml.composite-structure' ? 'partA' : 'p2';
    const endB2 = diagram === 'uml.composite-structure' ? 'partB' : endB;
    const eType = diagram === 'uml.class' ? { type: 'uml.Association' } : { type: 'uml.Connector', props: { kind: 'assembly' } };
    const M = mkInline(diagram, [
      { id: 'inline-e', ...eType, from: endA, to: endB, label: 'inline-link' },
      'shared-edge',
    ], [
      { id: 'inline-e', ...eType, from: endA, to: endB2, label: 'inline-link-2' },
    ]);
    const X = mapContext(M), v1 = X.views[0], v2 = X.views[1];
    const g1 = X.buildGeo('v1'), g2 = X.buildGeo('v2');
    const t1 = tablesOf(X, v1, g1), t2 = tablesOf(X, v2, g2);
    const lines1 = t1[1].rows.map(r => r.replace(/<[^>]+>/g, ''));
    assert.ok(lines1.some(r => r.includes('inline-link')), `${diagram}: inline edge to port/member must appear in Lines table: ${JSON.stringify(lines1)}`);
    assert.ok(lines1.some(r => r.includes('shared')), `${diagram}: referenced D.edge must appear in Lines table: ${JSON.stringify(lines1)}`);
    assert.equal(t1.lineIds.length, 2);
    assert.ok(t1.lineIds.some(id => id.startsWith('v1\0')), `${diagram}: inline v.edge must be view-scoped with v1\\0`);
    assert.ok(t1.lineIds.includes('shared-edge'), `${diagram}: D.edges string ref must stay unprefixed`);
    assert.ok(t2.lineIds.some(id => id.startsWith('v2\0')), `${diagram}: inline v.edge must be view-scoped with v2\\0`);
    assert.notEqual(t1.lineIds.find(id => id.startsWith('v1\0')), t2.lineIds.find(id => id.startsWith('v2\0')));
  }
});

test('audit 84 #12: M2 tablesOf renders expected Element kinds, member rows, and line text across er, flowchart, dfd, uml.information-flow, and c4.* (including inline edges and view.nodes)', () => {
  const m = {
    schemaVersion: 2,
    nodes: [
      { id: 't1', type: 'er.Entity', label: 'Orders', members: [{ id: 't1.id', type: 'er.Column', label: 'id', props: { dataType: 'int', primaryKey: true } }] },
      { id: 't2', type: 'er.Entity', label: 'Items', members: [{ id: 't2.oid', type: 'er.Column', label: 'oid', props: { dataType: 'int', foreignKey: true, references: 't1.id' } }] },
      { id: 'fc1', type: 'flow.Decision', label: 'Ok?' },
      { id: 'fc2', type: 'flow.Process', label: 'Run' },
      { id: 'dp1', type: 'dfd.Process', label: 'Intake', props: { number: '1' }, opensView: 'dfd_v' },
      { id: 'ds1', type: 'dfd.DataStore', label: 'Ledger', props: { number: 'D1' } },
      { id: 'if1', type: 'uml.Class', label: 'Sender' },
      { id: 'if2', type: 'uml.Class', label: 'Receiver' },
      { id: 'item1', type: 'uml.InformationItem', label: 'Payload' },
      { id: 'sys', type: 'c4.SoftwareSystem', label: 'Shop', props: { description: 'Store' } },
      { id: 'c1', type: 'c4.Container', parent: 'sys', label: 'API', props: { technology: 'Node', description: 'HTTP API' } },
      { id: 'c2', type: 'c4.Container', parent: 'sys', label: 'DB', props: { technology: 'PG', description: 'Data' } },
      { id: 'dn1', type: 'c4.DeploymentNode', label: 'Web Host', props: { technology: 'Linux', description: 'VM' } },
      { id: 'ci1', type: 'c4.ContainerInstance', parent: 'dn1', label: 'API', props: { container: 'c1' } },
    ],
    edges: [
      { id: 'er_r', type: 'er.Relationship', from: 't1', to: 't2', label: 'has', props: { identifying: false, ends: { from: { multiplicity: '1' }, to: { multiplicity: '0..*' } } } },
      { id: 'fc_e', type: 'flow.Flow', from: 'fc1', to: 'fc2' },
      { id: 'dfd_e', type: 'dfd.DataFlow', from: 'dp1', to: 'ds1', label: 'save' },
      { id: 'if_e', type: 'uml.InformationFlow', from: 'if1', to: 'if2', label: 'send', props: { conveyed: ['item1'] } },
      { id: 'c4_r', type: 'c4.Relationship', from: 'c1', to: 'c2', label: 'reads', props: { technology: 'SQL' } },
    ],
    views: [
      { id: 'er_v', diagram: 'er', title: 'ER', nodeIds: ['t1', 't2'], edges: ['er_r'] },
      { id: 'fc_v', diagram: 'flowchart', title: 'FC', nodeIds: ['fc1', 'fc2'], edges: [{ id: 'fc_inline', type: 'flow.Flow', from: 'fc1', to: 'fc2' }] },
      { id: 'dfd_v', diagram: 'dfd', title: 'Level 1', nodeIds: ['dp1', 'ds1'], edges: ['dfd_e'] },
      { id: 'if_v', diagram: 'uml.information-flow', title: 'IF', nodeIds: ['if1', 'if2', 'item1'], edges: ['if_e'] },
      { id: 'c4c_v', diagram: 'c4.container', title: 'C4C', subject: 'sys', nodeIds: ['sys', 'c1', 'c2'], edges: ['c4_r'] },
      { id: 'c4dyn_v', diagram: 'c4.dynamic', title: 'C4D', subject: 'sys', nodeIds: ['c1', 'c2', 'c3'], edges: ['c4_r'], nodes: [{ id: 'c3', type: 'c4.Container', parent: 'sys', label: 'Edge Worker', props: { technology: 'Deno', description: 'Edge' } }] },
      { id: 'c4dep_v', diagram: 'c4.deployment', title: 'C4Dep', nodeIds: ['dn1', 'ci1'], edges: [] },
    ],
  };
  const ctx = mapContext(m);
  const txt = vid => {
    const v = ctx.V[vid], g = layout(m, vid);
    const [els, lines] = tablesOf(ctx, v, g);
    return { els: els.rows.map(cells).map(cs => cs.map(c => c.replace(/<[^>]+>/g, ''))), lines: lines.rows.map(cells).map(cs => cs.map(c => c.replace(/<[^>]+>/g, ''))) };
  };
  const erT = txt('er_v');
  assert.ok(erT.els.some(r => r[1] === 'Table' && r[2].includes('FK Orders.id')));
  assert.ok(erT.lines.some(r => r[1].includes('has: 1 to 0..*, non-identifying')));
  const fcT = txt('fc_v');
  assert.ok(fcT.els.some(r => r[1] === 'Decision'));
  assert.ok(fcT.lines.some(r => r[1].includes('an exit of Ok? with no label')));
  const dfdT = txt('dfd_v');
  assert.ok(dfdT.els.some(r => r[1] === 'Process' && r[2].includes('number 1') && r[2].includes('opens level Level 1')));
  assert.ok(dfdT.els.some(r => r[1] === 'Data store' && r[2].includes('number D1')));
  const ifT = txt('if_v');
  assert.ok(ifT.els.some(r => r[1] === 'Information item' && r[2].includes('Sender → Receiver')));
  assert.ok(ifT.lines.some(r => r[1].includes('send: Payload')));
  const c4cT = txt('c4c_v');
  assert.ok(c4cT.els.some(r => r[1] === 'Container' && r[2].includes('HTTP API')));
  assert.ok(c4cT.lines.some(r => r[1].includes('reads [SQL]')));
  const c4dT = txt('c4dyn_v');
  assert.ok(c4dT.els.some(r => r[0].includes('Edge Worker') && r[2].includes('Edge')));
  assert.ok(c4dT.lines.some(r => r[1].includes('1 · reads [SQL]')));
  const c4depT = txt('c4dep_v');
  assert.ok(c4depT.els.some(r => r[1] === 'Container instance' && r[2].includes('Instance of API')));
});

test('audit 84 #12: M2 tablesOf scales sub-quadratically across er, flowchart, dfd, uml.information-flow, c4.container, c4.dynamic, and c4.deployment (timed)', () => {
  const best = (fn, k) => { let b = Infinity, out; for (let i = 0; i < k; i++) { const t = performance.now(); out = fn(); b = Math.min(b, performance.now() - t); } return [b, out]; };
  const mkG = m => ({
    nodes: m.nodes.map((x, i) => ({ id: x.id, label: x.label, x: i * 10, y: 0, w: 60, h: 40 })),
    edges: m.edges.map(e => ({ _id: e.id, from: e.from, to: e.to })),
    families: [],
    bands: [],
  });
  const builders = {
    er(n) {
      const nodes = [], edges = [];
      for (let i = 0; i < n; i++) {
        nodes.push({ id: `e${i}`, type: 'er.Entity', label: `E${i}`, members: [{ id: `k${i}`, type: 'er.Column', label: 'id', props: { dataType: 'int', primaryKey: true } }] });
        if (i > 0) edges.push({ id: `r${i}`, type: 'er.Relationship', from: `e${i - 1}`, to: `e${i}`, props: { ends: { from: { multiplicity: '1' }, to: { multiplicity: '0..*' } } } });
      }
      return { schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'er', nodeIds: nodes.map(x => x.id), edges: edges.map(x => x.id) }] };
    },
    flowchart(n) {
      const nodes = [], edges = [];
      for (let i = 0; i < n; i++) {
        nodes.push({ id: `n${i}`, type: i % 2 ? 'flow.Decision' : 'flow.Process', label: `P${i}` });
        if (i > 0) edges.push({ id: `e${i}`, type: 'flow.Flow', from: `n${i - 1}`, to: `n${i}`, label: i % 2 ? 'go' : '' });
      }
      return { schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'flowchart', nodeIds: nodes.map(x => x.id), edges: edges.map(x => x.id) }] };
    },
    dfd(n) {
      const nodes = [], edges = [];
      for (let i = 0; i < n; i++) {
        nodes.push({ id: `n${i}`, type: 'dfd.Process', label: `P${i}`, props: { number: String(i + 1) } });
        if (i > 0) edges.push({ id: `e${i}`, type: 'dfd.DataFlow', from: `n${i - 1}`, to: `n${i}`, label: 'd' });
      }
      return { schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'dfd', nodeIds: nodes.map(x => x.id), edges: edges.map(x => x.id) }] };
    },
    'uml.information-flow'(n) {
      const nodes = [], edges = [];
      for (let i = 0; i < n; i++) {
        nodes.push({ id: `n${i}`, type: 'uml.Class', label: `C${i}` });
        if (i > 0) edges.push({ id: `e${i}`, type: 'uml.InformationFlow', from: `n${i - 1}`, to: `n${i}`, props: { conveyed: [] } });
      }
      return { schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'uml.information-flow', nodeIds: nodes.map(x => x.id), edges: edges.map(x => x.id) }] };
    },
    'c4.container'(n) {
      const nodes = [{ id: 'sys', type: 'c4.SoftwareSystem', label: 'Sys', props: { description: 'd' } }], edges = [];
      for (let i = 0; i < n; i++) {
        nodes.push({ id: `n${i}`, type: 'c4.Container', parent: 'sys', label: `C${i}`, props: { technology: 'JS', description: 'd' } });
        if (i > 0) edges.push({ id: `e${i}`, type: 'c4.Relationship', from: `n${i - 1}`, to: `n${i}`, label: 'calls' });
      }
      return { schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'c4.container', subject: 'sys', nodeIds: nodes.map(x => x.id), edges: edges.map(x => x.id) }] };
    },
    'c4.dynamic'(n) {
      const nodes = [], edges = [];
      for (let i = 0; i < n; i++) {
        nodes.push({ id: `n${i}`, type: 'c4.Container', label: `C${i}`, props: { technology: 'JS', description: 'd' } });
        if (i > 0) edges.push({ id: `e${i}`, type: 'c4.Relationship', from: `n${i - 1}`, to: `n${i}`, label: 'calls' });
      }
      return { schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'c4.dynamic', nodeIds: nodes.map(x => x.id), edges: edges.map(x => x.id) }] };
    },
    'c4.deployment'(n) {
      const nodes = [{ id: 'dn', type: 'c4.DeploymentNode', label: 'Node' }], edges = [];
      for (let i = 0; i < n; i++) {
        nodes.push({ id: `c${i}`, type: 'c4.Container', label: `C${i}`, props: { technology: 'JS', description: 'd' } });
        nodes.push({ id: `i${i}`, type: 'c4.ContainerInstance', parent: 'dn', label: `C${i}`, props: { container: `c${i}` } });
        if (i > 0) edges.push({ id: `e${i}`, type: 'c4.Relationship', from: `i${i - 1}`, to: `i${i}`, label: 'calls' });
      }
      const nodeIds = ['dn', ...Array.from({ length: n }, (_, i) => `i${i}`)];
      return { schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'c4.deployment', nodeIds, edges: edges.map(x => x.id) }] };
    },
  };
  for (const [mode, q] of [['er', 400], ['flowchart', 1500], ['dfd', 400], ['uml.information-flow', 450], ['c4.container', 500], ['c4.dynamic', 500], ['c4.deployment', 400]]) {
    const w = builders[mode](40); tablesOf(mapContext(w), w.views[0], mkG(w));
    const m1 = builders[mode](q), m2 = builders[mode](4 * q);
    const c1 = mapContext(m1), c2 = mapContext(m2), g1 = mkG(m1), g2 = mkG(m2);
    const [tq] = best(() => tablesOf(c1, m1.views[0], g1), 3);
    const [tf, out] = best(() => tablesOf(c2, m2.views[0], g2), 2);
    assert.equal(out[1].rows.length, 4 * q - 1, mode);
    const ratio = tf / Math.max(tq, 1);
    assert.ok(ratio <= 8, `${mode}: expected <= 8x for 4x size, got ${ratio.toFixed(2)}x (${tq.toFixed(1)}ms -> ${tf.toFixed(1)}ms)`);
  }
});

test('audit 85 [4]: tablesOf().cardIds excludes undrawn elements on typed views and matches Elements table rows', () => {
  const mm = {
    schemaVersion: 2,
    nodes: [
      { id: 't1', type: 'mindmap.Topic', label: 'Root' },
      { id: 't2', type: 'mindmap.Topic', parent: 't1', label: 'Leaf' },
      { id: 'c1', type: 'uml.Class', label: 'UndrawnClass' },
    ],
    edges: [],
    views: [{ id: 'mm', diagram: 'mindmap', title: 'Mindmap', nodeIds: ['t1', 't2', 'c1'] }],
  };
  const mmCtx = mapContext(mm), mmT = tablesOf(mmCtx, mmCtx.V.mm, layout(mm, 'mm'));
  assert.deepEqual(mmT.cardIds, ['t1', 't2']);
  assert.equal(mmT[0].rows.length, 2);

  const tm = {
    schemaVersion: 2,
    nodes: [
      { id: 'l1', type: 'uml.Lifeline', label: 'Client' },
      { id: 'l2', type: 'uml.Lifeline', label: 'Server' },
      { id: 'c1', type: 'uml.Class', label: 'UndrawnClass' },
    ],
    edges: [],
    views: [{ id: 'tm', diagram: 'uml.timing', title: 'Timing', nodeIds: ['l1', 'l2', 'c1'] }],
  };
  const tmCtx = mapContext(tm), tmT = tablesOf(tmCtx, tmCtx.V.tm, layout(tm, 'tm'));
  assert.deepEqual(tmT.cardIds, ['l1', 'l2']);
  assert.equal(tmT[0].rows.length, 2);

  const pkg = {
    schemaVersion: 2,
    nodes: [
      { id: 'p', type: 'uml.Package', label: 'sales' },
      { id: 'a', type: 'uml.Class', label: 'Order', parent: 'p' },
    ],
    edges: [],
    views: [{ id: 'pk', diagram: 'uml.package', nodeIds: ['p', 'a'] }],
  };
  const pkCtx = mapContext(pkg), pkT = tablesOf(pkCtx, pkCtx.V.pk, layout(pkg, 'pk'));
  assert.deepEqual(pkT.cardIds, ['p', 'a']);

  const mp = {
    nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }],
    edges: [],
    views: [{ id: 'v', nodeIds: ['a', 'a', 'b', 'missing'] }],
  };
  const mpCtx = mapContext(mp), mpT = tablesOf(mpCtx, mpCtx.V.v, layout(mp, 'v'));
  assert.deepEqual(mpT.cardIds, ['a', 'b']);
});

test('audit 87 [32]: #pdf=1 footer uses --um-muted (not --um-dim) and meets WCAG AA 4.5:1 in light and dark themes', () => {
  const m = { title: 'Contrast Check', nodes: [{ id: 'a', label: 'Alpha' }, { id: 'b', label: 'Beta' }], edges: [{ from: 'a', to: 'b', label: 'calls' }], views: [{ id: 'v', title: 'Main', nodeIds: ['a', 'b'] }] };
  const ctx = mapContext(m);
  const mkNode = (parent = null) => {
    const el = {
      parentNode: parent,
      children: [],
      classList: { add() {}, toggle() {} },
      dataset: {},
      style: {},
      textContent: '',
      clientWidth: 1000,
      clientHeight: 650,
      offsetHeight: 24,
      viewBox: { baseVal: { width: 200, height: 100 } },
      get firstElementChild() { return this.children[0] || null; },
      get lastElementChild() { return this.children[this.children.length - 1] || null; },
      get nextElementSibling() { const cs = this.parentNode?.children || []; return cs[cs.indexOf(this) + 1] || null; },
      get rows() { return this.children; },
      append(...xs) { xs.forEach(x => { x.parentNode = this; this.children.push(x); }); },
      remove() { const cs = this.parentNode?.children; if (cs) { const i = cs.indexOf(this); if (i >= 0) cs.splice(i, 1); } },
      removeAttribute() {},
      setAttribute() {},
      getBoundingClientRect() { return { bottom: this._bottom ?? 100 }; },
      querySelector(sel) {
        if (sel === '.body') return this.children[0] || (this.append(mkNode(this)), this.children[0]);
        if (sel === 'tbody') return this._tbody || (this._tbody = mkNode(this));
        if (sel === '.pn') return this._pn || (this._pn = mkNode(this));
        return null;
      },
      querySelectorAll() { return []; },
      insertAdjacentHTML(_where, html) {
        if (html.includes('<section class="sheet"')) {
          const sec = mkNode(this);
          sec.append(mkNode(sec));
          this.append(sec);
        } else if (html.includes('class="cols"')) {
          const colsEl = mkNode(this);
          const n = +(html.match(/--n:(\d+)/)?.[1] || 1);
          for (let i = 0; i < n; i++) { const c = mkNode(colsEl); c._bottom = 500; colsEl.append(c); }
          this.append(colsEl);
        } else if (html.includes('<figure>')) {
          const fig = mkNode(this), svgEl = mkNode(fig), lg = mkNode(this);
          fig.append(svgEl);
          this.append(fig, lg);
        } else {
          this.append(mkNode(this));
        }
      },
    };
    return el;
  };
  let bodyHtml = '';
  const mainEl = mkNode();
  const prevDoc = globalThis.document;
  globalThis.document = {
    title: '',
    body: {
      removeAttribute() {},
      set innerHTML(v) { bodyHtml = v; },
      get innerHTML() { return bodyHtml; },
    },
    getElementById(id) { return id === 'um-pdf' ? mainEl : null; },
  };
  try {
    printDoc({ ctx: () => ctx, standalone: () => '<svg viewBox="0 0 200 100"></svg>' }, m, new URLSearchParams('pdf=1'));
  } finally {
    globalThis.document = prevDoc;
  }
  const footerRule = bodyHtml.match(/#um-pdf footer \{[^}]*\}/)?.[0] || '';
  assert.match(footerRule, /color:\s*var\(--um-muted\)/);
  assert.doesNotMatch(footerRule, /--um-dim/);

  const css = readFileSync(new URL('../lib/umlimator-theme.css', import.meta.url), 'utf8');
  const hex = (block, name) => block.match(new RegExp(`${name}:\\s*(#[0-9a-f]{6})`, 'i'))[1];
  const lum = h => { const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ratio = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
  const lightBlock = css.slice(css.indexOf(':root,'), css.indexOf(':root { --um-tint'));
  const darkBlock = css.slice(css.indexOf(':root[data-theme="dark"]'));
  for (const [label, block] of [['light', lightBlock], ['dark', darkBlock]]) {
    const r = ratio(hex(block, '--um-muted'), hex(block, '--um-bg'));
    assert.ok(r >= 4.5, `${label} --um-muted on --um-bg contrast must be >= 4.5, got ${r.toFixed(2)}`);
  }
});

// Local DOM/SVG shim for testing real render(), toSVG(), drawMarks() and printDoc() in Node.
function withSvgDomShim(fn) {
  const keys = ['CSSStyleSheet', 'XMLSerializer', 'requestAnimationFrame', 'cancelAnimationFrame', 'document', 'window', 'HTMLElement', 'getComputedStyle', 'location', 'history', 'localStorage', 'matchMedia', 'innerWidth', 'addEventListener', 'removeEventListener'];
  const saved = Object.fromEntries(keys.map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  const VOID = new Set(['input', 'hr', 'img', 'br']);
  const escXml = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const unesc = s => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const parseHTML = h => {
    const root = new Elem('div'), st = [root];
    const re = /<\/?([A-Za-z][A-Za-z0-9:-]*)([^>]*?)(\/?)>|([^<]+)/g;
    for (const m of String(h).matchAll(re)) {
      if (m[4] !== undefined) { const t = m[4]; if (t.trim() && st[st.length - 1]) st[st.length - 1]._text += unesc(t); continue; }
      if (m[0].startsWith('</')) { if (st.length > 1 && st[st.length - 1].tagName === m[1].toUpperCase()) st.pop(); continue; }
      const el = new Elem(m[1]);
      for (const a of m[2].matchAll(/([A-Za-z0-9:-]+)\s*=\s*"([^"]*)"/g)) el.setAttribute(a[1], unesc(a[2]));
      st[st.length - 1].appendChild(el);
      if (!m[3] && !VOID.has(m[1].toLowerCase())) st.push(el);
    }
    return root.children;
  };
  const listeners = () => ({ addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; } });
  const doc = {
    body: null, documentElement: null, title: '', activeElement: null, defaultView: globalThis,
    createElement: t => new Elem(t), createElementNS: (ns, t) => new Elem(t, ns),
    getElementById: id => doc.body.querySelector('#' + id), ...listeners(),
  };
  class ClassList {
    constructor() { this.s = new Set(); }
    add(...xs) { xs.forEach(x => this.s.add(x)); }
    remove(...xs) { xs.forEach(x => this.s.delete(x)); }
    toggle(x, f) { const on = f !== undefined ? !!f : !this.s.has(x); on ? this.s.add(x) : this.s.delete(x); return on; }
    contains(x) { return this.s.has(x); }
  }
  const matchSimple = (el, part) => {
    part = part.trim(); if (!part) return false;
    const cls = [...part.matchAll(/\.([A-Za-z0-9_-]+)/g)].map(m => m[1]);
    const attrs = [...part.matchAll(/\[([^=\]]+)(?:="([^"]*)")?\]/g)];
    const tag = part.match(/^[A-Za-z][A-Za-z0-9-]*/)?.[0], id = part.match(/#([A-Za-z0-9_-]+)/)?.[1];
    return (!tag || el.tagName === tag.toUpperCase()) && (!id || el.id === id)
      && cls.every(c => el.classList.contains(c))
      && attrs.every(([, k, v]) => v !== undefined ? el.getAttribute(k) === v : el.attrs.has(k));
  };
  class Elem {
    constructor(t, ns = null) {
      this.tagName = String(t).toUpperCase(); this.namespaceURI = ns; this.ownerDocument = doc;
      this.attrs = new Map(); this.children = []; this.parentNode = null; this.classList = new ClassList();
      this.dataset = {}; this.shadowRoot = null; this._text = ''; this._html = '';
      this.clientWidth = 900; this.clientHeight = 600;
      const styles = new Map();
      this.style = { cssText: '', setProperty: (k, v) => styles.set(k, v), removeProperty: k => styles.delete(k), getPropertyValue: k => styles.get(k) || '', _map: styles };
      Object.assign(this, listeners());
    }
    getContext() { return null; }
    attachShadow() { const s = new Elem('#shadow'); s.host = this; s.activeElement = null; return (this.shadowRoot = s); }
    setAttribute(k, v) {
      this.attrs.set(k, String(v));
      if (k === 'id') this.id = String(v);
      if (k === 'class') this.classList.s = new Set(String(v).split(/\s+/).filter(Boolean));
      if (k.startsWith('data-')) this.dataset[k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = String(v);
    }
    getAttribute(k) { return this.attrs.get(k) ?? null; }
    hasAttribute(k) { return this.attrs.has(k); }
    removeAttribute(k) { this.attrs.delete(k); if (k === 'class') this.classList.s.clear(); }
    get attributes() { return [...this.attrs.entries()].map(([name, value]) => ({ name, value })); }
    set className(v) { this.setAttribute('class', v); }
    get className() { return this.getAttribute('class') || ''; }
    set textContent(v) { this._text = String(v ?? ''); this.children = []; }
    get textContent() { return this._text + this.children.map(c => c.textContent).join(''); }
    set innerHTML(h) { this._html = String(h); this._text = ''; this.children = []; parseHTML(h).forEach(c => this.appendChild(c)); }
    get innerHTML() { return this._html; }
    get firstChild() { return this.children[0] || null; }
    get firstElementChild() { return this.children[0] || null; }
    get lastElementChild() { return this.children.at(-1) || null; }
    get nextElementSibling() { if (!this.parentNode) return null; const ch = this.parentNode.children, i = ch.indexOf(this); return i >= 0 ? ch[i + 1] || null : null; }
    get childNodes() { return this.children; }
    get rows() { return this.children; }
    get offsetHeight() { return 16; }
    get viewBox() { const vb = (this.getAttribute('viewBox') || '0 0 100 100').trim().split(/\s+/).map(Number); return { baseVal: { x: vb[0] || 0, y: vb[1] || 0, width: vb[2] || 100, height: vb[3] || 100 } }; }
    get childElementCount() { return this.children.length; }
    append(...xs) { xs.forEach(x => this.appendChild(x)); }
    appendChild(c) { if (c && typeof c !== 'string') { if (c.parentNode) c.remove(); c.parentNode = this; this.children.push(c); } return c; }
    insertBefore(c, ref) { if (!ref) return this.appendChild(c); const i = this.children.indexOf(ref); c.parentNode = this; this.children.splice(i < 0 ? 0 : i, 0, c); return c; }
    insertAdjacentHTML(pos, h) {
      const kids = parseHTML(h);
      if (pos === 'afterbegin') { kids.forEach(c => { c.parentNode = this; }); this.children.unshift(...kids); }
      else if (pos === 'beforeend') kids.forEach(c => this.appendChild(c));
      else if (pos === 'afterend' && this.parentNode) { const i = this.parentNode.children.indexOf(this); kids.forEach(c => { c.parentNode = this.parentNode; }); this.parentNode.children.splice(i + 1, 0, ...kids); }
    }
    remove() { if (!this.parentNode) return; this.parentNode.children = this.parentNode.children.filter(c => c !== this); this.parentNode = null; }
    closest(sel) { for (let p = this; p; p = p.parentNode) if (p.matches && p.matches(sel)) return p; return null; }
    cloneNode(deep) {
      const c = new Elem(this.tagName, this.namespaceURI);
      for (const [k, v] of this.attrs) c.setAttribute(k, v);
      for (const [k, v] of this.style._map) c.style.setProperty(k, v);
      c._text = this._text;
      if (deep) this.children.forEach(k => c.appendChild(k.cloneNode(true)));
      return c;
    }
    getBoundingClientRect() { const h = this.classList.contains('col') ? 600 : 10; return { left: 0, top: 0, width: 900, height: h, right: 900, bottom: h }; }
    matches(sel) {
      return sel.split(',').some(chain => {
        const parts = chain.trim().split(/\s+/).filter(Boolean);
        if (!parts.length || !matchSimple(this, parts.at(-1))) return false;
        let p = this.parentNode;
        for (let i = parts.length - 2; i >= 0; i--) { while (p && !matchSimple(p, parts[i])) p = p.parentNode; if (!p) return false; p = p.parentNode; }
        return true;
      });
    }
    querySelectorAll(sel) {
      const out = [];
      const walk = n => { for (const c of n.children) { if (c.matches(sel)) out.push(c); walk(c); } };
      walk(this); return out;
    }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
    toXml(isRoot = false) {
      const tag = this.tagName.toLowerCase();
      const attrs = [...this.attrs.entries()];
      if (tag === 'svg' && isRoot && !this.attrs.has('xmlns')) attrs.push(['xmlns', 'http://www.w3.org/2000/svg']);
      const st = [...this.style._map.entries()].map(([k, v]) => `${k}: ${v}`).join('; ');
      if (st) attrs.push(['style', st]);
      const open = `<${tag}${attrs.map(([k, v]) => ` ${k}="${escXml(v)}"`).join('')}>`;
      if (!this.children.length && !this._text) return `${open}</${tag}>`;
      return `${open}${this._text ? escXml(this._text) : ''}${this.children.map(c => c.toXml(false)).join('')}</${tag}>`;
    }
  }
  doc.body = new Elem('body'); doc.documentElement = new Elem('html');
  Object.assign(globalThis, {
    CSSStyleSheet: class { replaceSync() {} },
    XMLSerializer: class { serializeToString(el) { return el.toXml(true); } },
    requestAnimationFrame: () => 1, cancelAnimationFrame: () => {},
    document: doc, window: globalThis, HTMLElement: Elem,
    getComputedStyle: () => ({ backgroundColor: '#ffffff', fontFamily: 'sans-serif', textTransform: 'none', getPropertyValue: () => '' }),
    location: { href: 'http://localhost/', search: '', hash: '', pathname: '/' },
    history: { replaceState() {}, pushState() {} }, localStorage: { getItem: () => null, setItem() {} },
    matchMedia: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }), innerWidth: 1440,
    addEventListener() {}, removeEventListener() {},
  });
  return Promise.resolve(fn(doc, parseHTML)).finally(() => {
    for (const [k, d] of Object.entries(saved)) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; }
  });
}

test('audit 87 [30]: standalone() / toSVG() and #pdf=1 printDoc preserve role="img" on [aria-label] nodes and frames', async () => {
  await withSvgDomShim((doc, parseHTML) => {
    const models = [
      ['map', {
        title: 'Map Role',
        nodes: [
          { id: 'gw', label: 'Gateway', badges: [{ text: '核心' }], opensView: 'sub' },
          { id: 'db', label: 'DB' },
          { id: 's1', label: 'Leaf' },
        ],
        edges: [{ id: 'e1', from: 'gw', to: 'db' }],
        views: [
          { id: 'v', title: 'Main', nodeIds: ['gw', 'db'], containers: [{ id: 'grp', label: 'Box', badge: 'TAG', nodeIds: ['gw'] }] },
          { id: 'sub', title: 'Sub', parent: 'v', nodeIds: ['s1'] },
        ],
      }],
      ['uml.activity', {
        title: 'Activity Role',
        nodes: [
          { id: 'lane', type: 'uml.ActivityPartition', label: 'Buyer' },
          { id: 'st', type: 'uml.InitialNode', parent: 'lane' },
          { id: 'a1', type: 'uml.Activity', label: 'Pay', parent: 'lane' },
          { id: 'fn', type: 'uml.ActivityFinalNode', parent: 'lane' },
        ],
        edges: [
          { id: 'f1', type: 'uml.ControlFlow', from: 'st', to: 'a1' },
          { id: 'f2', type: 'uml.ControlFlow', from: 'a1', to: 'fn' },
        ],
        views: [{ id: 'v', type: 'uml.activity', title: 'Act', nodeIds: ['lane', 'st', 'a1', 'fn'] }],
      }],
      ['uml.state-machine', {
        title: 'State Role',
        nodes: [
          { id: 'comp', type: 'uml.State', label: 'Processing' },
          { id: 'reg', type: 'uml.Region', label: 'Main', parent: 'comp' },
          { id: 'i0', type: 'uml.InitialPseudostate', parent: 'reg' },
          { id: 's1', type: 'uml.State', label: 'Queued', parent: 'reg' },
          { id: 's2', type: 'uml.FinalState', parent: 'reg' },
        ],
        edges: [
          { id: 't1', type: 'uml.Transition', from: 'i0', to: 's1' },
          { id: 't2', type: 'uml.Transition', from: 's1', to: 's2' },
        ],
        views: [{ id: 'v', type: 'uml.state-machine', title: 'SM', nodeIds: ['comp', 'reg', 'i0', 's1', 's2'] }],
      }],
    ];

    const checkSvg = (svgStr, label) => {
      const parsed = parseHTML(svgStr)[0];
      assert.equal(parsed.tagName, 'SVG', `${label}: expected root <svg>`);
      assert.equal(parsed.getAttribute('role'), 'img', `${label}: root <svg> has role="img"`);
      const labelled = parsed.querySelectorAll('[aria-label]');
      assert.ok(labelled.length >= 1, `${label}: expected [aria-label] descendants, got ${labelled.length}`);
      for (const el of labelled) {
        assert.equal(el.getAttribute('role'), 'img', `${label}: element with aria-label="${el.getAttribute('aria-label')}" must keep role="img"`);
      }
      assert.equal(parsed.querySelectorAll('[tabindex]').length, 0, `${label}: no tabindex in standalone SVG`);
      assert.equal(parsed.querySelectorAll('[aria-pressed]').length, 0, `${label}: no aria-pressed in standalone SVG`);
      const bareRole = parsed.querySelectorAll('[role]').filter(el => !el.hasAttribute('aria-label'));
      assert.equal(bareRole.length, 0, `${label}: no element keeps role without aria-label`);
    };

    for (const [kind, m] of models) {
      const host = doc.createElement('div');
      doc.body.appendChild(host);
      const h = render(host, m, { view: 'v', on: { click() {} } });
      const svgOut = h.toSVG();
      checkSvg(svgOut, `${kind}.toSVG`);

      // Drive real #pdf=1 printDoc() with X.standalone producing h.toSVG()
      const ctx = mapContext(m);
      printDoc({ ctx: () => ctx, standalone: (scale, vid) => h.toSVG({ scale, view: vid }) }, m, new URLSearchParams('pdf=1'));
      const pdfSvgs = doc.getElementById('um-pdf').querySelectorAll('figure svg');
      assert.ok(pdfSvgs.length >= 1, `${kind} #pdf=1: expected at least 1 figure SVG`);
      pdfSvgs.forEach((s, i) => checkSvg(s.toXml(true), `${kind}.pdf[${i}]`));
      h.destroy(); host.remove();
    }
  });
});

test('audit 87 [1]: drawMarks() uses measured tabW and boxTitleW for CJK/emoji overlay badges and box titles', async () => {
  await withSvgDomShim(doc => {
    const isWide = ch => /[\u3000-\u9FFF\uAC00-\uD7AF\uFF00-\uFFEF]|\p{Extended_Pictographic}/u.test(ch);
    const fakeMeasure = (text, font) => {
      const px = +(String(font).match(/([\d.]+)px/)?.[1] || 11);
      let w = 0;
      for (const ch of String(text || '')) w += isWide(ch) ? px * 1.15 : px * 0.62;
      return w;
    };
    const m = {
      title: 'CJK DrawMarks',
      nodes: [{ id: 'a', label: 'Gateway' }, { id: 'b', label: 'Worker' }],
      edges: [{ id: 'e1', from: 'a', to: 'b' }],
      views: [{ id: 'v', title: 'V', nodeIds: ['a', 'b'], containers: [{ id: 'bx', label: '核心业务身份认证系统', nodeIds: ['a', 'b'] }] }],
    };
    for (const opt of [{ measure: fakeMeasure }, { measure: false }]) {
      const host = doc.createElement('div');
      doc.body.appendChild(host);
      const h = render(host, m, opt);
      h.overlay('cjk', {
        nodes: { a: { badge: { text: '核心模块', tone: 'amber' } }, b: { badge: { text: '🔴重要', tone: 'rose' } } },
        edges: { e1: { label: 'ERR' } },
      });
      const sr = host.firstElementChild.shadowRoot;
      const widths = Object.fromEntries(sr.querySelectorAll('.um-tab').map(g => [
        g.querySelector('text').textContent,
        +g.querySelector('rect').getAttribute('width'),
      ]));
      assert.ok(widths['核心模块'] > 44, `expected CJK .um-tab width > 44 (${opt.measure ? 'measured' : 'unmeasured'}), got ${widths['核心模块']}`);
      assert.ok(widths['🔴重要'] > 42, `expected emoji .um-tab width > 42 (${opt.measure ? 'measured' : 'unmeasured'}), got ${widths['🔴重要']}`);
      h.destroy(); host.remove();
    }
  });
});

test('audit 95 [0]: hostMeasure falls back to sans-serif when --um-sans is unset, and styles/typed SVGs include font fallbacks', async () => {
  const { hostMeasure } = await import('../src/core/text.js?hostMeasure=95a');
  const { STYLES, PAGE_STYLES } = await import('../src/canvas/styles.js');
  const fontsUsed = [];
  const savedDoc = globalThis.document, savedCs = globalThis.getComputedStyle;
  try {
    globalThis.document = {
      createElement: () => ({ getContext: () => ({ measureText: s => ({ width: s.length * 7 }), set font(v) { fontsUsed.push(v); } }) }),
    };
    globalThis.getComputedStyle = () => ({ fontFamily: 'Times', getPropertyValue: () => '' });
    const m = hostMeasure({});
    assert.equal(typeof m, 'function');
    m('Orders API', 13);
    assert.equal(fontsUsed[0], '600 13px sans-serif');
  } finally {
    globalThis.document = savedDoc; globalThis.getComputedStyle = savedCs;
  }
  assert.doesNotMatch(STYLES, /var\(--um-(?:sans|mono)\)/);
  assert.doesNotMatch(PAGE_STYLES, /var\(--um-(?:sans|mono)\)/);
  const srcPdf = readFileSync(new URL('../src/page/print.js', import.meta.url), 'utf8');
  assert.doesNotMatch(srcPdf, /var\(--um-(?:sans|mono)\)/);
  const mCls = {
    schemaVersion: 2,
    nodes: [{ id: 'c1', type: 'uml.Class', label: 'Order', compartments: [{ name: 'attributes', members: [{ type: 'uml.Property', label: 'id' }] }] }],
    edges: [],
    views: [{ id: 'v', diagram: 'uml.class', nodeIds: ['c1'] }],
  };
  const svg = mapContext(mCls).buildView('v').markup;
  assert.match(svg, /var\(--um-sans, sans-serif\)/);
  assert.doesNotMatch(svg, /var\(--um-(?:sans|mono)\)/);
});
