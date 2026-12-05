// Unfolding in place (#71): layout(model, view, { expand }) in Node. node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { layout, check } from '../lib/umlimator.js';
import * as all from '../lib/umlimator-all.js';

const read = p => JSON.parse(readFileSync(new URL(p, import.meta.url)));
const SHOP = read('../bench/models/u21.json'), PRINT = read('../bench/models/s16.json');
const lines = g => g.edges.map(e => `${e.from}>${e.to}`);
const ids = g => g.edges.flatMap(e => e.ids);

test('every card that unfolds in the integration fixture unfolds with a clean layout check', () => {
  let n = 0;
  for (const f of ['integration']) {
    const m = read(`./fixtures/${f}.json`);
    // the fixture's typed views are drawn by the full bundle, as the page draws them, where a card opening a view of
    // another type opens it and never unfolds; every view
    const { layout: L, check: C } = f === 'integration' ? all : { layout, check }, views = m.views;
    for (const v of views) for (const card of L(m, v.id).nodes.filter(x => x.opens || x.kids)) {
      if (!L(m, v.id, { expand: [card.id] }).unfolded.length) continue;
      assert.deepEqual(C(m, v.id, { expand: [card.id] }).map(i => i.message), [], `${f} ${v.id} with ${card.id} unfolded`); n++;
    }
  }
  // the fixture: context's mopedshare, system's trips and fleet, and fleet's dock-listener and forecast (demand, the numbered
  // inner view): five, all the model has. The rider shop's api never unfolds, as every card of its view is on overview
  // already. help has no opener on purpose: unfolded in place (tried from a Rider help card on system in step 4's review),
  // its Tone check and Redact, which only send, route over the help bot and cross or detour as the font's widths change
  // (CI's Chrome crossed where Node and a Mac did not), so it is reached through its parent link only
  assert.ok(n >= 5, `unfolded ${n}`);
});

test("the card becomes a box of its inner view's own cards, in the box it was in; the inner view's boxes come along", () => {
  const g = layout(SHOP, 'shop', { expand: ['orders'] }), box = g.families.find(f => f.id === 'orders');
  assert.deepEqual(g.unfolded, ['orders']);
  assert.ok(!g.nodes.some(n => n.id === 'orders'), 'the card is gone');
  assert.equal(box.label, 'Order service'); assert.equal(box.unfolds, 'orders');
  assert.deepEqual(box.nodeIds, ['o-api', 'o-repo']);
  assert.deepEqual(g.families.find(f => f.id === 'o-core').nodeIds, ['o-cart', 'o-checkout']);
  assert.equal(g.families.find(f => f.id === 'o-core').parent, 'orders');
  assert.equal(layout(SHOP, 'teams', { expand: ['orders'] }).families.find(f => f.id === 'orders').parent, 'sales');
});

test("this view's lines to the card move onto the cards inside the inner view joins to that neighbour, all of them, else end on the box", () => {
  const g = layout(SHOP, 'shop', { expand: ['orders'] }), L = lines(g), I = ids(g);
  assert.ok(L.includes('web>o-api') && !I.includes('s2'), 'web → orders is web → Order API');
  assert.ok(L.includes('o-cart>stock') && L.includes('o-repo>stock') && !I.includes('s4'), 'two cards inside reach the stock database: two lines');
  assert.ok(L.includes('o-repo>warehouse') && !I.includes('s10'));
  assert.ok(L.includes('orders>mail') && I.includes('s5'), 'the inner view has no line to the mail service: this one ends on the box');
  assert.ok(L.includes('o-api>o-cart') && L.includes('o-checkout>o-repo'), "the inner view's own lines inside");
  assert.ok(!L.some(l => l.includes('buyers>o-')), 'nothing the inner view does not draw');
});

test('a line drawn both ways stays a pair on the box unless the inner view joins that neighbour to one card both ways', () => {
  const g = layout(SHOP, 'shop', { expand: ['warehouse'] }), I = ids(g);
  assert.ok(I.includes('s7') && I.includes('s8') && !I.includes('w1') && !I.includes('w4'), 'moves (to Stock API) and low stock (from Stock alerts): split, so both stay');
  assert.ok(lines(g).includes('w-pick>stock') && !I.includes('s6'));
  assert.deepEqual(check(SHOP, 'shop', { expand: ['warehouse'] }).map(i => i.message), []);
});

test('the rest of the picture keeps its places: earlier columns stay, later ones move right, those under the card move down', () => {
  const g0 = layout(SHOP, 'teams'), g = layout(SHOP, 'teams', { expand: ['orders'] }), at = (G, id) => G.nodes.find(n => n.id === id);
  assert.deepEqual([at(g, 'web').col, at(g, 'web').row], [at(g0, 'web').col, at(g0, 'web').row]);
  assert.ok(at(g, 'payments').col > at(g0, 'payments').col && at(g, 'payments').row === at(g0, 'payments').row);
  assert.ok(at(g, 'ops').row > at(g0, 'ops').row, 'the card under it in its column moves down');
  assert.deepEqual(check(SHOP, 'teams', { expand: ['orders'] }).map(i => i.message), []);
});

test('a card inside an unfolded box unfolds too, whatever order they are named in', () => {
  const g = layout(SHOP, 'shop', { expand: ['o-checkout', 'orders'] });
  assert.deepEqual(g.unfolded, ['orders', 'o-checkout']);
  assert.equal(g.families.find(f => f.id === 'o-checkout').parent, 'o-core');
  assert.ok(lines(g).includes('o-api>c-tax') && lines(g).includes('c-fraud>payments'));
});

test('what does not unfold: a card on a numbered view, a view not loaded, a card with no cards of its own inside', () => {
  assert.deepEqual(layout(SHOP, 'shop', { expand: ['reports', 'buyers', 'nope'] }).unfolded, []);
  assert.deepEqual(layout(PRINT, 'job', { expand: ['pay'] }).unfolded, [], 'on a numbered view: its own steps would be numbered again');
  const book = read('./fixtures/integration.json');
  assert.deepEqual(layout(book, 'overview', { expand: ['api'] }).unfolded, [], 'every card of its numbered view is on the overview already');
  assert.equal(layout(SHOP, 'shop').unfolded, undefined, 'no expand, no unfolded');
});

test('a numbered inner view unfolds with its run order: each line keeps its number, a step back stays a loop back (#82)', () => {
  const g = layout(PRINT, 'site', { expand: ['pay'] }), at = l => g.edges.find(e => `${e.from}>${e.to}` === l);
  assert.deepEqual(g.unfolded, ['pay']);
  assert.deepEqual(['p-charge>p-check', 'p-check>bank', 'p-check>p-retry', 'p-retry>p-charge', 'p-charge>p-ledger'].map(l => at(l).step), [1, 2, 3, 4, 5]);
  assert.equal(at('p-check>bank').lbl.step, 2, 'the number is drawn on the line');
  assert.ok(!at('pay>bank'), "this view's line to the bank moves onto the fraud check, the numbered view's step 2");
  assert.ok(at('p-retry>p-charge').back && !at('p-charge>p-check').back, 'trying again loops back, as the numbered view reads it');
  assert.deepEqual(layout(SHOP, 'shop', { expand: ['catalog'] }).edges.filter(e => e.step).map(e => [e.from, e.to, e.step, !!e.back]), [['k-import', 'k-index', 1, false], ['web', 'k-index', 2, true]]);
  assert.deepEqual(check(PRINT, 'site', { expand: ['pay'] }).map(i => i.message), []);
});

test("a numbered view drawn around the card brings its lanes as boxes, in order, and the card's own steps go on the cards they reach (#82)", () => {
  const g = layout(PRINT, 'site', { expand: ['job'] }), card = id => g.nodes.find(n => n.id === id), lanes = g.families.filter(f => f.parent === 'job');
  assert.deepEqual(lanes.map(f => [f.label, f.nodeIds]), [['Plan', ['crop']], ['Print', ['colour', 'printer']], ['Check', ['qa']], ['Ship', ['pack']]]);
  assert.ok(lanes.every((f, i) => !i || f.x > lanes[i - 1].x + lanes[i - 1].w), 'left to right');
  assert.deepEqual(['crop', 'colour', 'printer', 'qa', 'pack'].map(i => card(i).step), ['1', '3', null, '5', '6'], "the print job's own steps (it is the box now)");
  assert.equal(g.edges.find(e => e.from === 'colour').step, 4);
  assert.ok(lines(g).includes('crop>store') && lines(g).includes('pack>courier') && !lines(g).includes('job>store'), 'its lines out move onto the cards inside');
  assert.deepEqual(check(PRINT, 'site', { expand: ['job'] }).map(i => i.message), []);
  assert.deepEqual(check(PRINT, 'site', { expand: ['job', 'pay'] }).map(i => i.message), []);
});

test('on a numbered card, a numbered view unfolds under its number: 4.1, 4.2; elsewhere it keeps 1, 2 (#82)', () => {
  // the integration fixture's nightly forecast (demand, numbered) opened from step 4 of a five-step process laid over the model here
  const fx = read('./fixtures/integration.json'), S = ['collect', 'check', 'store', 'forecast', 'plan'];
  fx.nodes.push(...S.map(s => ({ id: `st-${s}`, label: s, kind: 'backend', ...(s === 'forecast' ? { opensView: 'demand' } : {}) })));
  fx.edges.push(...S.slice(1).map((s, i) => ({ id: `st-p${i + 1}`, from: `st-${S[i]}`, to: `st-${s}`, kind: 'feeds' })));
  fx.views.push({ id: 'stages', title: 'Stages', render: 'process', stepIds: S.map(s => `st-${s}`), nodeIds: S.map(s => `st-${s}`) });
  const g = all.layout(fx, 'stages', { expand: ['st-forecast'] }), card = id => g.nodes.find(n => n.id === id), step = (a, b) => g.edges.find(e => e.from === a && e.to === b);
  assert.deepEqual(['warehouse', 'weather-feed', 'model-registry', 'planner'].map(i => step('forecast', i).step), ['4.1', '4.2', '4.3', '4.4'], 'the Forecast stage is step 4 of the process');
  const flags = step('planner', 'ops-console');
  assert.ok(flags.step === '4.5' && flags.lbl.step === '4.5' && flags.lbl.sw > 16, 'a longer number gets a wider mark on its line');
  assert.equal(card('st-plan').step, 5, "the process's own steps keep theirs");
  assert.deepEqual(all.check(fx, 'stages', { expand: ['st-forecast'] }).map(i => i.message), []);
  const m = { nodes: [{ id: 'a', label: 'Asker' }, { id: 'b', label: 'Builder', opensView: 'b' }, { id: 'b1', label: 'Planner' }, { id: 'b2', label: 'Runner', opensView: 'b2' }, { id: 'c1', label: 'Fetcher' }, { id: 'c2', label: 'Writer' }],
    views: [{ id: 'top', nodeIds: ['a', 'b'], edges: [{ from: 'a', to: 'b', label: 'asks' }] },
      { id: 'b', parent: 'top', render: 'sequence', nodeIds: ['b', 'b1', 'b2'], edges: [{ from: 'b', to: 'b1', label: 'plans' }, { from: 'b', to: 'b2', label: 'runs' }] },
      { id: 'b2', parent: 'b', render: 'sequence', nodeIds: ['b2', 'c1', 'c2'], edges: [{ from: 'b2', to: 'c1', label: 'fetches' }, { from: 'c1', to: 'c2', label: 'writes' }] }] };
  const n = layout(m, 'top', { expand: ['b', 'b2'] });
  assert.deepEqual([...n.nodes.map(x => x.step ?? null), ...n.edges.map(e => e.step ?? null)], [null, '1', '2.1', null, null, '2.2'], 'Runner, step 2 of Builder, numbers its own under 2');
});

test('a second card unfolds without drawing the first again, in either order (#98)', () => {
  for (const cards of [['orders', 'warehouse'], ['warehouse', 'orders']]) {
    const g = layout(SHOP, 'shop', { expand: cards }), ids = g.nodes.map(n => n.id), boxes = g.families.map(f => f.id);
    assert.deepEqual(g.unfolded, cards);
    assert.equal(new Set([...ids, ...boxes]).size, ids.length + boxes.length, `${cards}: each card once, as a card or as its box`);
    assert.ok(!g.families.find(f => f.id === 'warehouse').nodeIds.includes('orders') && !g.families.find(f => f.id === 'orders').nodeIds.includes('warehouse'));
  }
});

test("port repair counts a detour, as the layout check does: unfolding u21's Catalog no longer sends Web shop's lines round the map", () => {
  assert.deepEqual(check(SHOP, 'shop', { expand: ['catalog'] }).map(i => i.message).filter(s => /detour/.test(s)), []);
});

test('unfolding leaves the model alone and lays out the same every time', () => {
  const before = JSON.stringify(SHOP), a = layout(SHOP, 'shop', { expand: ['orders'] }), b = layout(SHOP, 'shop', { expand: ['orders'] });
  assert.equal(JSON.stringify(SHOP), before);
  assert.deepEqual(a.nodes.map(n => [n.id, n.x, n.y]), b.nodes.map(n => [n.id, n.x, n.y]));
});

// the bench's geometry hash (bench/bench.py, #bench=1), as tests/layout.test.mjs computes it
const hash = g => {
  const sig = JSON.stringify([g.nodes.map(n => [n.id, n.x, n.y, n.w, n.h]), g.edges.map(e => [e.from, e.to, e.pts, e.lbl ? [e.lbl.x, e.lbl.y] : null])]);
  let h = 2166136261; for (let k = 0; k < sig.length; k++) h = Math.imul(h ^ sig.charCodeAt(k), 16777619) >>> 0;
  return h.toString(16);
};
test('layout() unfolds every benchmark view the bench unfolds exactly as the browser did (bench/expected.json)', () => {
  const expected = read('../bench/expected.json').results, models = Object.fromEntries(readdirSync(new URL('../bench/models/', import.meta.url)).map(f => [f.replace('.json', ''), read('../bench/models/' + f)]));
  const keys = Object.keys(expected).filter(k => k.includes('+'));
  for (const k of keys) { const [name, rest] = k.split('/'), [view, ...cards] = rest.split('+');
    assert.deepEqual([hash(layout(models[name], view, { expand: cards }))], expected[k].hashes, k); }
  assert.ok(keys.length >= 4, `checked ${keys.length}`);
});

// A typed card opening a view of its own kind (milestone 2 §6.3, S8): it opens, unless its type says unfolds: true, which
// the activity type says. Laid out from src/, which registers the types (lib/umlimator.js holds none).
test('a class card opening a class view opens and never unfolds; a call behaviour action still unfolds its activity, in shape', async () => {
  for (const f of ['map/typed', 'typed/layout', 'typed/draw', 'uml/class', 'uml/activity']) await import(`../src/${f}.js`);
  const { layout: typedLayout } = await import('../src/map/api.js'), { mapContext } = await import('../src/map/context.js');
  const m = read('../examples/sales-classes.json'); // Q5: a class view inner holding a class the domain view does not show
  m.views.push({ id: 'inner', diagram: 'uml.class', nodeIds: ['card'] }); m.nodes.find(n => n.id === 'customer').opensView = 'inner';
  const g = typedLayout(m, 'domain', { expand: ['customer'] });
  assert.deepEqual(g.unfolded, []);
  assert.equal(g.nodes.find(n => n.id === 'customer').shape, 'classifier', 'the card stays a classifier');
  assert.ok(!g.families.some(f => f.id === 'customer'));
  assert.equal(mapContext(m).unfoldable('customer', 'domain'), null);
  const a = read('../examples/fulfil-activity.json'), u = typedLayout(a, 'fulfil', { expand: ['call-payment'] }), plain = typedLayout(a, 'fulfil');
  assert.deepEqual(u.unfolded, ['call-payment']);
  assert.equal(mapContext(a).unfoldable('call-payment', 'fulfil'), 'take-payment');
  const inner = a.views.find(v => v.id === 'take-payment').nodeIds.filter(id => u.nodes.some(n => n.id === id));
  assert.ok(inner.length, 'its activity\'s nodes are drawn in the box');
  const own = typedLayout(a, 'take-payment'); // each drawn as its own view draws it, not as a map's box
  inner.forEach(id => assert.equal(u.nodes.find(n => n.id === id).shape, own.nodes.find(n => n.id === id).shape, `${id} keeps its shape`));
  assert.ok(plain.nodes.some(n => n.id === 'call-payment'));
});

// A view that says diagram: 'map' is a map (src/core/model.js), so its cards unfold as they do with no diagram field
test("a map whose views say diagram: 'map' unfolds as one that says nothing, in the core and with the types", async () => {
  const m = { ...structuredClone(SHOP), schemaVersion: 2 }; m.views.forEach(v => { v.diagram = 'map'; });
  const plain = { ...structuredClone(SHOP), schemaVersion: 2 };
  assert.deepEqual(layout(plain, 'shop', { expand: ['orders'] }).unfolded, ['orders']);
  assert.deepEqual(layout(m, 'shop', { expand: ['orders'] }).unfolded, ['orders']);
  for (const f of ['map/typed', 'typed/layout', 'typed/draw']) await import(`../src/${f}.js`);
  const { layout: typedLayout } = await import('../src/map/api.js');
  assert.deepEqual(typedLayout(m, 'shop', { expand: ['orders'] }).unfolded, ['orders']);
});

test('keepHub() invalidates unfolded hub cache and updates lane sub-boxes on lane rename, card move, lanes: false, and undo', async () => {
  const { mapContext } = await import('../src/map/context.js');
  const s16 = read('../bench/models/s16.json');
  const rename = structuredClone(s16);
  rename.views.find(v => v.id === 'job').lanes[0].title = 'Prepare';
  const moveCard = structuredClone(s16);
  const mv = moveCard.views.find(v => v.id === 'job');
  mv.lanes[0].nodeIds = [];
  mv.lanes[1].nodeIds = ['crop', 'colour', 'printer'];
  const noLanes = structuredClone(s16);
  noLanes.views.find(v => v.id === 'job').lanes = false;

  const c0 = mapContext(s16, { expand: { site: ['job'] } });
  const key0 = c0.viewKey('site');
  const laneLabels = c => c.buildView('site').g.families.filter(f => f.parent === 'job').map(f => f.label);
  assert.deepEqual(laneLabels(c0), ['Plan', 'Print', 'Check', 'Ship']);

  const cRen = mapContext(rename, { expand: { site: ['job'] }, prev: c0.planCache, memos: c0.memos });
  assert.notEqual(cRen.viewKey('site'), key0);
  assert.deepEqual(laneLabels(cRen), ['Prepare', 'Print', 'Check', 'Ship']);

  const cUndo = mapContext(s16, { expand: { site: ['job'] }, prev: cRen.planCache, memos: cRen.memos });
  assert.deepEqual(laneLabels(cUndo), ['Plan', 'Print', 'Check', 'Ship']);

  const cMove = mapContext(moveCard, { expand: { site: ['job'] }, prev: c0.planCache, memos: c0.memos });
  assert.deepEqual(laneLabels(cMove), ['Print', 'Check', 'Ship']);

  const cOff = mapContext(noLanes, { expand: { site: ['job'] }, prev: c0.planCache, memos: c0.memos });
  assert.deepEqual(laneLabels(cOff), []);
  assert.deepEqual(layout(noLanes, 'site', { expand: ['job'], stableFrom: s16 }).families.filter(f => f.parent === 'job'), []);
});
