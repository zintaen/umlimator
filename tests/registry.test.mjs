// Diagram types (work package 1.3): the map is the default type, a view's `diagram` picks its type, and a type this
// release does not draw comes out as plain cards with a warning.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { layout, validate } from '../lib/umlimator.js';
import { registerDiagramType, diagramOf } from '../src/core/registry.js';
import '../src/map/typed.js'; // registers the map in this (source) copy of the registry
import { targets } from '../docs/diagrams/examples/check.mjs'; // the 28, those moved to examples/ too

const read = p => JSON.parse(readFileSync(new URL(p, import.meta.url)));
const said = f => { const w = [], keep = console.warn; console.warn = m => w.push(String(m)); try { return [f(), w]; } finally { console.warn = keep; } };

test('a view with no diagram is a map and takes today\'s path: a version-2 model without typed views draws as version 1', () => {
  for (const f of readdirSync(new URL('../bench/models/', import.meta.url)).filter(f => f.endsWith('.json'))) {
    const m = read('../bench/models/' + f), v2 = { ...m, schemaVersion: 2 };
    const geo = (x, id) => { const { ms, ...g } = layout(x, id); return { ...g, rounds: ms && ms.rounds }; }; // the time each phase took varies
    for (const v of m.views) assert.deepEqual(geo(v2, v.id), geo(m, v.id), `${f} ${v.id}`);
    assert.deepEqual(validate(v2), validate(m), f);
  }
});

test('a typed view whose diagram is not drawn yet shows its nodes as plain cards, lines to members drawn to their owners, with a warning (M13)', () => {
  const m = { schemaVersion: 2,
    nodes: [{ id: 'order', type: 'uml.Class', label: 'Order', members: [{ id: 'order.lines', type: 'uml.Property', label: 'lines' }] },
      { id: 'line', type: 'uml.Class', label: 'Line' }, { id: 'note', type: 'uml.Comment', label: 'a note' }],
    edges: [{ id: 'has', type: 'uml.Association', from: 'order.lines', to: 'line', label: 'has' }],
    views: [{ id: 'plain', diagram: 'uml.class', nodeIds: ['order', 'line', 'note'], edges: ['has'] }] };
  const before = JSON.stringify(m), [g, w] = said(() => layout(m, 'plain'));
  assert.deepEqual(g.nodes.map(n => n.id).sort(), ['line', 'note', 'order']);
  assert.deepEqual(g.edges.map(e => [e.from, e.to]), [['order', 'line']]);
  assert.ok(w.some(x => /view "plain": diagram "uml\.class" is not drawn by this release/.test(x)), w.join('\n'));
  assert.equal(JSON.stringify(m), before); // the host's model is never touched
  assert.deepEqual(validate(m).map(p => `${p.level} ${p.path}`), ['warning views[0].diagram']);
});

test('the 28 target examples lay out as plain cards, and validate() finds no error in them, only diagrams not drawn yet', () => {
  const files = targets();
  assert.equal(files.length, 28);
  for (const [f, url] of files) {
    const m = JSON.parse(readFileSync(url));
    for (const v of m.views) said(() => assert.ok(layout(m, v.id).nodes.length || !(v.nodeIds || []).length, `${f} ${v.id}`));
    for (const p of validate(m)) assert.ok(p.level === 'warning' && /^views\[\d+\]\.diagram$/.test(p.path), `${f}: ${p.level} ${p.path} ${p.message}`);
  }
});

test('validate() on version 2 runs the typed core\'s checks on typed parts and the map\'s on the rest; version 1 is checked as before', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'a', type: 'uml.Class', members: [{ id: 'a.x', type: 'uml.Property' }] }, { id: 'card' }],
    edges: [{ id: 'e', type: 'uml.Dependency', from: 'a.x', to: 'ghost' }, { from: 'card', to: 'nowhere' }],
    views: [{ id: 'd', diagram: 'uml.class', nodeIds: ['a', 'zz'] }, { id: 'map', nodeIds: ['card', 'yy'] }] };
  assert.deepEqual(validate(m).map(p => `${p.level} ${p.path}`).sort(), [
    'error edges[0].to', 'error edges[1].to', 'error views[0].nodeIds[1]', 'error views[1].nodeIds[1]', 'warning views[0].diagram']);
  // a version-1 model's own `type` and `diagram` fields mean nothing to umlimator: the map's checks, as before
  const v1 = { nodes: [{ id: 'a', type: 'service' }], edges: [{ from: 'a', to: 'b', type: 'x' }], views: [{ id: 'v', diagram: 'mine', nodeIds: ['a', 'c'] }] };
  assert.deepEqual(validate(v1).map(p => `${p.level} ${p.path}`).sort(), ['error edges[0].to', 'error views[0].nodeIds[1]']);
  const [g] = said(() => layout(v1, 'v'));
  assert.deepEqual(g.nodes.map(n => n.id), ['a']);
});

test('the registry: the map is the default, names are <notation>.<kind>, a name is registered once', () => {
  assert.equal(diagramOf({ id: 'v' }).name, 'map');
  assert.equal(diagramOf({ id: 'v', diagram: 'map' }).name, 'map');
  assert.equal(diagramOf({ id: 'v', diagram: 'uml.nothing' }), null);
  const t = registerDiagramType('test.kind', { title: 'a test' });
  assert.equal(diagramOf({ diagram: 'test.kind' }), t);
  assert.ok(Object.isFrozen(t));
  assert.throws(() => registerDiagramType('test.kind'), /registered already/);
  assert.throws(() => registerDiagramType('Test Kind'), TypeError);
  assert.throws(() => registerDiagramType('map'), /registered already/);
});

test('a model newer than this release is refused when drawn, not drawn wrongly (F6); other values draw as a map', () => {
  const m = { schemaVersion: 3, nodes: [{ id: 'a' }], views: [{ id: 'v', nodeIds: ['a'] }] };
  assert.throws(() => layout(m, 'v'), /schemaVersion 3 is newer than this release reads/);
  for (const v of [0, 1.5, -1, '3', null]) assert.deepEqual(layout({ ...m, schemaVersion: v }, 'v').nodes.map(n => n.id), ['a'], String(v));
});

// from the review of #160
test('a map view of a version-2 model draws the model\'s lines as they are, whatever typed views the model also has', () => {
  const base = { schemaVersion: 2, nodes: [{ id: 'order', type: 'uml.Class', members: [{ id: 'order.lines', type: 'uml.Property' }] }, { id: 'line', type: 'uml.Class' }],
    edges: [{ id: 'has', type: 'uml.Association', from: 'order.lines', to: 'line' }] };
  const lines = (views, id) => said(() => layout({ ...base, views }, id))[0].edges.map(e => [e.from, e.to]);
  for (const map of [{ id: 'm', nodeIds: ['order', 'line'] }, { id: 'm', nodeIds: ['order', 'line'], edges: ['has'] }]) {
    const alone = lines([map], 'm');
    assert.deepEqual(lines([map, { id: 'c', diagram: 'uml.class', nodeIds: ['order', 'line'] }], 'm'), alone);
    assert.deepEqual(lines([map, { id: 'c', diagram: 'uml.class', nodeIds: ['order', 'line'] }], 'c'), [['order', 'line']]); // the plain view's own copy
  }
});

test('a view whose diagram is "map" is checked as a map, and an id used twice is said once', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'a' }], views: [{ id: 'v', diagram: 'map', nodeIds: ['a', 'b'], nodes: [{ id: 'b' }], edges: [{ from: 'a', to: 'b' }] }] };
  assert.deepEqual(validate(m), []);
  const twice = { schemaVersion: 2, nodes: [{ id: 'a', type: 'uml.Class' }, { id: 'a', type: 'uml.Class' }], views: [{ id: 'v', nodeIds: ['a'] }] };
  assert.deepEqual(validate(twice).map(p => `${p.level} ${p.path}`), ['error nodes[1].id']);
});

test('a type\'s boxes and owners (2.1, notes/stage-2.md §4.2, §8): kept on its definition; asked for a version-2 view of the type only', async () => {
  const { layout: srcLayout } = await import('../src/map/api.js');
  const asked = [], boxes = (m, v) => { asked.push(v.id); return [{ id: 'p', label: 'P', nodeIds: ['a'] }]; }, owners = () => [];
  const T = registerDiagramType('test.boxed', { boxes, owners, layout: ({ view, pos }) => ({ nodes: view.nodeIds.filter(i => i !== 'p').map(id => ({ id, col: pos[id][0], row: pos[id][1] })), edges: [], families: [] }) });
  // wrapped (audit 23): a view's own nodes read as the model's; the hooks answer as given
  assert.equal(typeof T.boxes, 'function'); assert.deepEqual(T.owners(), []);
  const m = { nodes: [{ id: 'p' }, { id: 'a', parent: 'p' }], views: [{ id: 'v', diagram: 'test.boxed', nodeIds: ['p', 'a'] }, { id: 'm', nodeIds: ['p', 'a'] }] };
  srcLayout(m, 'v'); srcLayout({ ...m, schemaVersion: 2 }, 'm');
  assert.deepEqual(asked, [], 'a version-1 model is a map, and a map view never asks');
  assert.deepEqual(srcLayout({ ...m, schemaVersion: 2 }, 'v').nodes.map(n => [n.id, n.col, n.row]), [['a', 0, 0]], 'the box takes no slot');
  assert.ok(asked.length && asked.every(v => v === 'v'));
});

// 3.4 (notes/stage-3.md §5.1, Q9): what the canvas hooks add to the core, and the slot src/typed/edit.js fills
test('3.4: a type with layout.pins false is laid out with no pins and no ranking: its run gets pos {}, and autoPos never runs', async () => {
  const { mapContext } = await import('../src/map/context.js'), seen = [];
  const run = (model, view, { pos }) => { seen.push(pos); return { nodes: [], edges: [], groups: [], byId: {}, bounds: { x: 0, y: 0, w: 10, h: 10 }, map: false }; };
  registerDiagramType('test.nopins', { layout: { run, pins: false } }); registerDiagramType('test.pins', { layout: { run } });
  const m = { schemaVersion: 2, nodes: [{ id: 'a' }, { id: 'b' }], edges: [{ id: 'ab', from: 'a', to: 'b' }],
    views: [{ id: 'n', diagram: 'test.nopins', nodeIds: ['a', 'b'], layout: { a: [4, 4] } }, { id: 'p', diagram: 'test.pins', nodeIds: ['a', 'b'] }] };
  const ctx = mapContext(m, {}); ctx.buildGeo('n'); ctx.buildGeo('p');
  assert.deepEqual(seen[0], {}); assert.equal(ctx.layoutCache.n, undefined, 'no ranking for pins false');
  assert.deepEqual(Object.keys(seen[1]).sort(), ['a', 'b']); assert.ok(ctx.layoutCache.p, 'a type that takes pins is ranked, as before');
});

test('3.4: a class view\'s lines have key rings after its classes, each named by the type (e.aria); a map\'s are named as before', async () => {
  await import('../src/uml/class.js');
  const { mapContext } = await import('../src/map/context.js'), { esc } = await import('../src/core/text.js'), m = read('../examples/sales-classes.json');
  for (const v of m.views) {
    const { g, markup } = mapContext(m, {}).buildView(v.id), keys = markup.slice(markup.indexOf('<g class="keys">'));
    const rings = [...keys.matchAll(/<g class="um-key line-key" data-i="(\d+)" tabindex="0" role="button" aria-pressed="false" aria-label="([^"]*)">/g)];
    assert.ok(g.edges.length && !g.map, v.id);
    assert.deepEqual(rings.map(r => [+r[1], r[2]]), g.edges.map((e, i) => [i, esc(e.aria)]), v.id);
    assert.ok(markup.indexOf('<g class="nodes">') < markup.indexOf('<g class="keys">'), v.id);
  }
  const map = read('./fixtures/integration.json'), { markup } = mapContext(map, {}).buildView('overview'); // the rider shop
  assert.match(markup, /aria-label="Line from [^"]+ to [^"]+"/);
});

test('3.4: src/typed/edit.js fills TYPED.edit, which typedEditor calls when it is there; only lib/umlimator-all.js holds it', async () => {
  const { TYPED } = await import('../src/core/registry.js');
  await import('../src/typed/edit.js');
  assert.equal(typeof TYPED.edit, 'function');
  assert.match(readFileSync(new URL('../src/canvas/edit.js', import.meta.url), 'utf8'), /if \(TYPED\.edit\) TYPED\.edit\(I, /);
  const lib = f => readFileSync(new URL('../lib/' + f, import.meta.url), 'utf8');
  assert.ok(!lib('umlimator.js').includes('TYPED.edit = ') && lib('umlimator-all.js').includes('TYPED.edit = '));
});

// 3.5 (risks.md P1): a type whose layout reads no ranked position gets the view's pins alone, and the view is never ranked
test('3.5: a type with layout.rank false gets pos as the view\'s pins (or {}), and autoPos never runs; pins and all are kept', async () => {
  const { mapContext } = await import('../src/map/context.js'), seen = [];
  const run = (model, view, { pos }) => { seen.push(pos); return { nodes: [], edges: [], groups: [], byId: {}, bounds: { x: 0, y: 0, w: 10, h: 10 }, map: false }; };
  registerDiagramType('test.norank', { layout: { run, rank: false } });
  const m = { schemaVersion: 2, nodes: [{ id: 'a' }, { id: 'b' }], edges: [{ id: 'ab', from: 'a', to: 'b' }],
    views: [{ id: 'n', diagram: 'test.norank', nodeIds: ['a', 'b'], layout: { a: [4, 4] } }, { id: 'e', diagram: 'test.norank', nodeIds: ['a', 'b'] }] };
  const ctx = mapContext(m, {}); ctx.buildGeo('n'); ctx.buildGeo('e');
  assert.deepEqual(seen, [{ a: [4, 4] }, {}], 'the pin as given, b not filled in by a ranking');
  assert.equal(ctx.layoutCache.n, undefined); assert.equal(ctx.layoutCache.e, undefined, 'no ranking for rank false');
});

test('withOwnNodes wraps rankFlip and memoizes view.nodes merge per (model, view) (audit 83)', () => {
  const seen = new Set();
  let calls = 0;
  const checkModel = (m, need) => {
    calls++;
    seen.add(m);
    assert.ok(Array.isArray(m.nodes) && m.nodes.some(n => n.id === need), 'view.nodes merged into model');
  };
  const T = registerDiagramType('test.ownrank', {
    flowRole: (e, m, view) => { if (view) checkModel(m, 'u'); return 'branch'; },
    zoneOf: (n, m, view) => { if (view) checkModel(m, 'u'); return n.type === 'person' ? 'first' : null; },
    rankFlip: (e, m, view) => { if (view) checkModel(m, 'u'); const p = new Set(m.nodes.filter(n => n.type === 'person').map(n => n.id)); return p.has(e.to) && !p.has(e.from); },
  });
  const m = {
    schemaVersion: 2,
    nodes: [{ id: 's', type: 'sys', label: 'S' }],
    edges: [{ id: 'e', from: 's', to: 'u' }, { id: 'e2', from: 'u', to: 's' }],
    views: [{ id: 'v', diagram: 'test.ownrank', nodeIds: ['s', 'u'], nodes: [{ id: 'u', type: 'person', label: 'U' }] }],
  };
  const v = m.views[0], vClone = { ...v };
  assert.equal(T.rankFlip(m.edges[0], m, v), true, 'rankFlip sees person in view.nodes');
  assert.equal(T.rankFlip(m.edges[1], m, v), false);
  assert.equal(T.rankFlip(m.edges[0], m, vClone), true, 'shallow view clone sharing view.nodes reuses merge');
  assert.equal(T.flowRole(m.edges[0], m, v), 'branch');
  assert.equal(T.zoneOf(v.nodes[0], m, v), 'first');
  assert.equal(T.zoneOf(m.nodes[0], m, v), null);
  assert.equal(calls, 6);
  assert.equal(seen.size, 1, 'identical merged model object returned across hooks and view copies');
  // Calling rankFlip without view still passes raw model safely without throwing
  assert.equal(diagramOf({ diagram: 'test.ownrank' }).rankFlip(m.edges[0], m), false);
});
