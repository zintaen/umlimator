// storyFromDiff (product item 4: a pull request's diff told as a story): a step per card and line diff() marks added, changed
// or removed on a view, along its main flow as it was and is, else in the view's order; captions say what happened. By
// default it plays on the model after (validate() accepts it there), with on: 'diff' on diff()'s model. The CLI's diff
// --story: tests/cli.py; the MCP tool story_from_diff: tests/mcp.py.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as U from '../lib/umlimator-all.js';

const F12 = JSON.parse(readFileSync(new URL('../bench/models/f12.json', import.meta.url), 'utf8'));
const problems = (model, s) => U.validate({ ...model, stories: [s] }).filter(p => p.path.startsWith('stories'));
// a pull request on the order view: a card and its line added off Cart, Shipping renamed, the line Payments ships Shipping
// and the store Ledger removed (with the line that writes it)
const head = (() => { const m = structuredClone(F12);
  m.nodes.push({ id: 'o-fraud', label: 'Fraud check', what: 'Scores the order.' }); m.views.find(v => v.id === 'order').nodeIds.push('o-fraud');
  m.edges.push({ id: 'o-fr', from: 'o-cart', to: 'o-fraud', label: 'asks' });
  m.nodes.find(n => n.id === 'o-ship').label = 'Shipping svc';
  m.edges = m.edges.filter(e => e.id !== 'o-m3' && e.from !== 'o-ledger' && e.to !== 'o-ledger');
  m.nodes = m.nodes.filter(n => n.id !== 'o-ledger');
  m.views.forEach(v => { v.nodeIds = v.nodeIds.filter(i => i !== 'o-ledger'); if (v.layout) delete v.layout['o-ledger']; });
  return m; })();

test('a step per card and line the change marks, along the main flow; captions say added, changed or removed', () => {
  const s = U.storyFromDiff(F12, head, 'order');
  assert.equal(s.id, 'diff-order'); assert.match(s.title, /what changed$/);
  assert.deepEqual(s.steps.map(x => x.caption), [
    '1. Added: Cart asks Fraud check.', '2. Added: Fraud check: Scores the order.', '3. Removed: Refunds writes Ledger.',
    '4. Removed: Ledger, which was joined to Refunds.', '5. Removed: Payments ships Shipping svc.', '6. Changed: Shipping svc, renamed from Shipping.']);
  assert.deepEqual(s.steps[0].tour, ['o-cart', 'o-fraud'], 'an added line is ridden');
  assert.deepEqual(s.steps[0].select, 'o-fr'); assert.deepEqual(s.steps[5].select, 'o-ship');
  // played on the model after: a removed card or line is selected by no step, and the cards it was joined to are lit
  assert.equal(s.steps[3].select, undefined); assert.deepEqual(s.steps[3].highlight, ['o-refund']);
  assert.equal(s.steps[4].select, undefined); assert.deepEqual(s.steps[4].highlight, ['o-pay', 'o-ship']);
  assert.deepEqual(problems(head, s), []);
});

test("on: 'diff' tells it on diff()'s model, selecting the removed cards and lines; id, title and audience are the caller's", () => {
  const s = U.storyFromDiff(F12, head, 'order', { on: 'diff', id: 'pr', title: 'PR 12', audience: 'business' });
  assert.deepEqual([s.id, s.title, s.audience], ['pr', 'PR 12', 'business']);
  assert.deepEqual(s.steps.map(x => x.select), ['o-fr', 'o-fraud', 'o-d3', 'o-ledger', 'o-m3', 'o-ship']);
  assert.deepEqual(problems(U.diff(F12, head).model, s), []);
});

test("a view with no main flow is told in the view's order; a changed card names the fields; no change, or no view, throws", () => {
  const before = { nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B', kind: 'service' }], views: [{ id: 'v', nodeIds: ['a', 'b'] }] };
  const after = { nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'Bee', kind: 'database' }, { id: 'c', label: 'C' }], views: [{ id: 'v', nodeIds: ['c', 'a', 'b'] }] };
  assert.deepEqual(U.storyFromDiff(before, after, 'v').steps.map(x => x.caption), ['1. Added: C.', '2. Changed: Bee, renamed from B (kind).']);
  assert.throws(() => U.storyFromDiff(before, before, 'v'), /view "v" shows no change/);
  assert.throws(() => U.storyFromDiff(before, after, 'nope'), /no view "nope"/);
  const gone = { ...after, views: [{ id: 'w', nodeIds: ['a'] }] };
  assert.throws(() => U.storyFromDiff(after, gone, 'v'), /not in the model after/);
  assert.equal(U.storyFromDiff(after, gone, 'v', { on: 'diff' }).steps.length >= 1, true);
});

test('lib/umlimator.js has storyFromDiff too, and lib/umlimator.d.ts types it', async () => {
  const core = await import('../lib/umlimator.js');
  assert.equal(core.storyFromDiff(F12, head, 'order').steps.length, 6);
  const dts = readFileSync(new URL('../lib/umlimator.d.ts', import.meta.url), 'utf8');
  assert.match(dts, /export function storyFromDiff\(before: MapModel, after: MapModel, viewId: string, options\?: \{ id\?: string; title\?: string; audience\?: string; on\?: 'after' \| 'diff' \}\): Story;/);
});

// audit 68: a line drawn to a box (a package, a component drawn as a frame) is a line the story tells: a package taken out of
// the view is told by the lines to it that go with it, where the story said the view showed no change
test('a box taken out of a view is told by its lines that go with it', () => {
  const m = JSON.parse(readFileSync(new URL('./fixtures/uml-package.json', import.meta.url), 'utf8')), b = structuredClone(m), v = b.views.find(x => x.id === 'packages');
  v.nodeIds = v.nodeIds.filter(id => id !== 'shared');
  const s = U.storyFromDiff(m, b, 'packages', { on: 'diff' }), into = m.edges.filter(e => e.to === 'shared' || e.from === 'shared').map(e => e.id);
  assert.ok(into.length >= 2);
  assert.deepEqual(s.steps.map(x => x.select).filter(x => into.includes(x)).sort(), [...into].filter(id => m.views.find(x => x.id === 'packages').nodeIds.includes(m.edges.find(e => e.id === id)[m.edges.find(e => e.id === id).to === 'shared' ? 'from' : 'to'])).sort());
  assert.ok(s.steps.every(x => /^\d+\. Removed: /.test(x.caption)), s.steps.map(x => x.caption).join('\n'));
});

test('audit 87 [14]: storyFromDiff includes added, changed, and removed typed view boxes (g.families) ordered with held elements and validating cleanly', async () => {
  const core = await import('../lib/umlimator.js');
  const readFix = name => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'));

  // 1. C4 boundary & deployment boxes (c4.SoftwareSystem, c4.Container, c4.DeploymentNode)
  const c4 = readFix('bookshop-c4.json');
  const c4Sys = structuredClone(c4);
  c4Sys.nodes.find(n => n.id === 'c4-bookshop').label = 'Bookshop v2';
  const sSys = U.storyFromDiff(c4, c4Sys, 'c4-containers');
  assert.equal(sSys.steps.length, 1);
  assert.equal(sSys.steps[0].select, 'c4-bookshop');
  assert.deepEqual(sSys.steps[0].highlight, ['c4-bookshop']);
  assert.equal(sSys.steps[0].caption, '1. Changed: Bookshop v2, renamed from Bookshop.');
  assert.deepEqual(problems(c4Sys, sSys), []);
  assert.equal(core.storyFromDiff(c4, c4Sys, 'c4-containers').steps.length, 1);

  const c4Comp = structuredClone(c4);
  c4Comp.nodes.find(n => n.id === 'c4-api').label = 'API v2';
  const sComp = U.storyFromDiff(c4, c4Comp, 'c4-components');
  assert.equal(sComp.steps.length, 1);
  assert.equal(sComp.steps[0].select, 'c4-api');
  assert.equal(sComp.steps[0].caption, '1. Changed: API v2, renamed from Shop API.');
  assert.deepEqual(problems(c4Comp, sComp), []);

  const c4Dep = structuredClone(c4);
  c4Dep.nodes.find(n => n.id === 'c4-docker').label = 'Docker host v2';
  c4Dep.nodes.push({ id: 'c4-edge-host', type: 'c4.DeploymentNode', label: 'Edge Host', what: 'Edge region.' });
  c4Dep.nodes.push({ id: 'c4-edge-app', type: 'c4.ContainerInstance', label: 'Edge App', parent: 'c4-edge-host', props: { instanceOf: 'c4-storefront' } });
  c4Dep.views.find(v => v.id === 'c4-deployment').nodeIds.push('c4-edge-host', 'c4-edge-app');
  const sDep = U.storyFromDiff(c4, c4Dep, 'c4-deployment');
  assert.deepEqual(sDep.steps.map(x => x.select), ['c4-docker', 'c4-edge-host', 'c4-edge-app']);
  assert.equal(sDep.steps[1].caption, '2. Added: Edge Host: Edge region.');
  assert.deepEqual(problems(c4Dep, sDep), []);

  // Sibling container rename + enclosing boundary rename keep both steps, boundary ordered alongside held elements
  const c4Both = structuredClone(c4);
  c4Both.nodes.find(n => n.id === 'c4-bookshop').label = 'Bookshop v2';
  c4Both.nodes.find(n => n.id === 'c4-storefront').label = 'Storefront v2';
  const sBoth = U.storyFromDiff(c4, c4Both, 'c4-containers');
  assert.deepEqual(sBoth.steps.map(x => x.select), ['c4-bookshop', 'c4-storefront']);
  assert.deepEqual(problems(c4Both, sBoth), []);

  // Removed box in c4.container: selected on 'diff', omitted cleanly on 'after'
  const c4Rm = structuredClone(c4);
  const vCont = c4Rm.views.find(v => v.id === 'c4-containers');
  vCont.nodeIds = vCont.nodeIds.filter(id => id !== 'c4-bookshop');
  const sRmDiff = U.storyFromDiff(c4, c4Rm, 'c4-containers', { on: 'diff' });
  assert.deepEqual(sRmDiff.steps.map(x => ({ select: x.select, caption: x.caption })), [{ select: 'c4-bookshop', caption: '1. Removed: Bookshop.' }]);
  assert.deepEqual(problems(U.diff(c4, c4Rm).model, sRmDiff), []);
  const sRmAfter = U.storyFromDiff(c4, c4Rm, 'c4-containers');
  assert.equal(sRmAfter.steps[0].select, undefined);
  assert.equal(sRmAfter.steps[0].caption, '1. Removed: Bookshop.');
  assert.deepEqual(problems(c4Rm, sRmAfter), []);

  // 2. Other typed view boxes, nested members, view-own/nodeOverrides edits, and synthetic ->frame exclusion
  const bpmn = readFix('bpmn-gallery.json'), bpmn2 = structuredClone(bpmn);
  bpmn2.nodes.find(n => n.id === 'pick-pack').label = 'Pick and pack v2';
  const sBpmn = U.storyFromDiff(bpmn, bpmn2, 'order-to-shipment-expanded');
  assert.ok(sBpmn.steps.some(x => x.select === 'pick-pack' && /renamed from Pick and pack/.test(x.caption)), JSON.stringify(sBpmn.steps));
  assert.deepEqual(problems(bpmn2, sBpmn), []);

  const states = readFix('order-states.json'), statesRegion = structuredClone(states);
  statesRegion.nodes.find(n => n.id === 'fulfilling').members[0].label = 'Parcel Delivery';
  const sRegion = U.storyFromDiff(states, statesRegion, 'order-life');
  assert.deepEqual(sRegion.steps.map(x => ({ select: x.select, caption: x.caption })), [{ select: 'fulfilling.parcel', caption: '1. Changed: Parcel Delivery, renamed from Parcel.' }]);
  assert.deepEqual(problems(statesRegion, sRegion), []);

  const statesComp = structuredClone(states);
  statesComp.nodes.find(n => n.id === 'fulfilling').label = 'Fulfilling v2';
  const sFulfill = U.storyFromDiff(states, statesComp, 'order-life');
  assert.deepEqual(sFulfill.steps.map(x => x.select), ['fulfilling']);
  assert.deepEqual(problems(statesComp, sFulfill), []);

  const bdd = readFix('sysml-block-definition.json'), bdd2 = structuredClone(bdd);
  bdd2.nodes.find(n => n.id === 'delivery-fleet').label = 'Delivery Fleet v2';
  const sBdd = U.storyFromDiff(bdd, bdd2, 'ebike-blocks');
  assert.deepEqual(sBdd.steps.map(x => ({ select: x.select, caption: x.caption })), [{ select: 'delivery-fleet', caption: '1. Changed: Delivery Fleet v2, renamed from DeliveryFleet.' }]);
  assert.deepEqual(problems(bdd2, sBdd), []);

  const comp = readFix('uml-composite-structure.json'), comp2 = structuredClone(comp);
  comp2.nodes.find(n => n.id === 'order-service').members.find(m => m.id === 'order-service.checkout').label = 'Checkout v2';
  const sPart = U.storyFromDiff(comp, comp2, 'inside');
  assert.deepEqual(sPart.steps.map(x => x.select), ['order-service.checkout']);
  assert.match(sPart.steps[0].caption, /^1\. Changed: Checkout v2/);
  assert.deepEqual(problems(comp2, sPart), []);

  // Synthetic ->frame box is never emitted when a typed view is removed
  const req = readFix('sysml-requirement.json'), reqRm = structuredClone(req);
  reqRm.views = [{ id: 'empty', nodeIds: [] }];
  const sReqRm = U.storyFromDiff(req, reqRm, req.views[0].id, { on: 'diff' });
  assert.ok(!sReqRm.steps.some(x => String(x.select || x.caption).includes('->frame')), JSON.stringify(sReqRm.steps));
});

test('audit 88 [1]: storyFromDiff covers map view container boxes and container-attached edges (core and all)', async () => {
  const core = await import('../lib/umlimator.js');
  const readFix = name => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'));

  for (const [tag, M] of [['all', U], ['core', core]]) {
    const mBefore = {
      version: 1, title: 'd',
      families: [{ id: 'f', label: 'F', order: 0 }],
      nodes: [{ id: 'a', label: 'A', family: 'f' }, { id: 'b', label: 'B', family: 'f' }, { id: 'c', label: 'C', family: 'f' }],
      views: [{ id: 'v', label: 'V', nodeIds: ['a', 'b', 'c'], containers: [{ id: 'box1', label: 'Box 1', nodeIds: ['a'] }], edges: [] }],
    };

    // 1. Added and removed container-endpoint edge (on: 'after' and on: 'diff')
    const mEdge = structuredClone(mBefore);
    mEdge.views[0].edges.push({ id: 'eBox', from: 'box1', to: 'c', label: 'notifies' });
    const sEdge = M.storyFromDiff(mBefore, mEdge, 'v');
    assert.deepEqual(sEdge.steps.map(x => ({ select: x.select, highlight: x.highlight, tour: x.tour, caption: x.caption })), [
      { select: 'eBox', highlight: ['eBox', 'box1', 'c'], tour: ['box1', 'c'], caption: '1. Added: Box 1 notifies C.' },
    ], `${tag} add edge`);
    assert.deepEqual(problems(mEdge, sEdge), [], `${tag} add edge problems`);

    const sEdgeRmAfter = M.storyFromDiff(mEdge, mBefore, 'v');
    assert.deepEqual(sEdgeRmAfter.steps.map(x => ({ select: x.select, highlight: x.highlight, caption: x.caption })), [
      { select: undefined, highlight: ['box1', 'c'], caption: '1. Removed: Box 1 notifies C.' },
    ], `${tag} rm edge after`);
    assert.deepEqual(problems(mBefore, sEdgeRmAfter), [], `${tag} rm edge after problems`);

    const sEdgeRmDiff = M.storyFromDiff(mEdge, mBefore, 'v', { on: 'diff' });
    assert.deepEqual(sEdgeRmDiff.steps.map(x => ({ select: x.select, highlight: x.highlight, caption: x.caption })), [
      { select: 'eBox', highlight: ['eBox', 'box1', 'c'], caption: '1. Removed: Box 1 notifies C.' },
    ], `${tag} rm edge diff`);
    assert.deepEqual(problems(M.diff(mEdge, mBefore).model, sEdgeRmDiff), [], `${tag} rm edge diff problems`);

    // 2. Renamed container box & non-label container property edit
    const mRen = structuredClone(mBefore);
    mRen.views[0].containers[0].label = 'Renamed Box';
    const sRen = M.storyFromDiff(mBefore, mRen, 'v');
    assert.deepEqual(sRen.steps.map(x => ({ select: x.select, highlight: x.highlight, caption: x.caption })), [
      { select: 'box1', highlight: ['box1'], caption: '1. Changed: Renamed Box, renamed from Box 1.' },
    ], `${tag} rename box`);
    assert.deepEqual(problems(mRen, sRen), [], `${tag} rename box problems`);

    const mTone = structuredClone(mBefore);
    mTone.views[0].containers[0].tone = 'green';
    const sTone = M.storyFromDiff(mBefore, mTone, 'v');
    assert.deepEqual(sTone.steps.map(x => ({ select: x.select, caption: x.caption })), [
      { select: 'box1', caption: '1. Changed: Box 1 (tone).' },
    ], `${tag} tone box`);
    assert.deepEqual(problems(mTone, sTone), [], `${tag} tone box problems`);

    // 3. Added container box holding a card & removed container box
    const mAddBox = structuredClone(mBefore);
    mAddBox.views[0].containers.push({ id: 'box2', label: 'Box 2', nodeIds: ['b'] });
    const sAddBox = M.storyFromDiff(mBefore, mAddBox, 'v');
    assert.deepEqual(sAddBox.steps.map(x => x.select), ['box2', 'b'], `${tag} add box2`);
    assert.match(sAddBox.steps[0].caption, /^1\. Added: Box 2\.$/);
    assert.deepEqual(problems(mAddBox, sAddBox), [], `${tag} add box2 problems`);

    const mRmBox = structuredClone(mEdge);
    mRmBox.views[0].containers = [];
    mRmBox.views[0].edges = [];
    const sRmBoxAfter = M.storyFromDiff(mEdge, mRmBox, 'v');
    assert.ok(sRmBoxAfter.steps.some(x => x.select === undefined && /Removed: Box 1/.test(x.caption) && (x.highlight || []).includes('c')), `${tag} rm box after`);
    assert.deepEqual(problems(mRmBox, sRmBoxAfter), [], `${tag} rm box after problems`);
    const sRmBoxDiff = M.storyFromDiff(mEdge, mRmBox, 'v', { on: 'diff' });
    assert.ok(sRmBoxDiff.steps.some(x => x.select === 'box1' && /Removed: Box 1/.test(x.caption)), `${tag} rm box diff`);
    assert.deepEqual(problems(M.diff(mEdge, mRmBox).model, sRmBoxDiff), [], `${tag} rm box diff problems`);

    // 4. Container edited while its sole card was hidden (box is not drawn in after): must not select undrawn box on 'after'
    const mEmptyAfter = structuredClone(mBefore);
    mEmptyAfter.views[0].nodeIds = ['b', 'c'];
    mEmptyAfter.views[0].containers[0].label = 'EmptyRenamed';
    mEmptyAfter.views[0].containers[0].nodeIds = [];
    const sEmptyAfter = M.storyFromDiff(mBefore, mEmptyAfter, 'v');
    assert.ok(!sEmptyAfter.steps.some(x => x.select === 'box1'), `${tag} emptied box not selected on after`);
    assert.deepEqual(problems(mEmptyAfter, sEmptyAfter), [], `${tag} emptied box problems`);

    // 5. Ignored container fields (title, empty vs undefined label, nodeIds reorder) still match diff() and throw shows no change
    const mTitle = structuredClone(mBefore);
    mTitle.views[0].containers[0].title = 'Ignored';
    assert.throws(() => M.storyFromDiff(mBefore, mTitle, 'v'), /shows no change/);

    // 6. Real multi-box fixture: atlas-overview.json machines view
    const atlas = readFix('atlas-overview.json');
    const atlasRen = structuredClone(atlas);
    atlasRen.views.find(w => w.id === 'machines').containers[0].label = 'Handle API';
    const sAtlasRen = M.storyFromDiff(atlas, atlasRen, 'machines');
    assert.deepEqual(sAtlasRen.steps.map(x => ({ select: x.select, caption: x.caption })), [
      { select: 'handle', caption: "1. Changed: Handle API, renamed from render()'s handle." },
    ], `${tag} atlas machines box rename`);
    assert.deepEqual(problems(atlasRen, sAtlasRen), [], `${tag} atlas machines rename problems`);

    const atlasEdge = structuredClone(atlas);
    atlasEdge.views.find(w => w.id === 'machines').edges.find(e => e.id === 'c6').label = 'all state changes';
    const sAtlasEdge = M.storyFromDiff(atlas, atlasEdge, 'machines');
    assert.equal(sAtlasEdge.steps[0].select, 'c6', `${tag} atlas machines c6 edge`);
    assert.deepEqual(sAtlasEdge.steps[0].tour, ['handle', 'mapstate'], `${tag} atlas machines c6 tour`);
    assert.deepEqual(problems(atlasEdge, sAtlasEdge), [], `${tag} atlas machines c6 problems`);
  }
});

test('audit 88 [9]: storyFromDiff covers uml.timing changes/unit/lifeline-delete and uml.sequence removed/unwrapped fragments', () => {
  const readFix = name => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'));

  // 1. uml.timing on integration.json dock-latch
  const fx = readFix('integration.json');
  const tmEdit = structuredClone(fx);
  tmEdit.views.find(v => v.id === 'dock-latch').timeline.changes[0].state = 'Charging';
  const sTmEdit = U.storyFromDiff(fx, tmEdit, 'dock-latch');
  assert.deepEqual(sTmEdit.steps.map(x => ({ select: x.select, caption: x.caption })), [
    { select: 'w-idle', caption: '1. Changed: Charging @ 0 (state).' },
  ]);
  assert.deepEqual(problems(tmEdit, sTmEdit), []);
  assert.deepEqual(problems(U.diff(fx, tmEdit).model, U.storyFromDiff(fx, tmEdit, 'dock-latch', { on: 'diff' })), []);

  const tmAdd = structuredClone(fx);
  tmAdd.views.find(v => v.id === 'dock-latch').timeline.changes.push({
    id: 'w-extra', type: 'uml.StateInvariant', lifeline: 'lifeline-worker', at: 50, state: 'Paused',
  });
  const sTmAdd = U.storyFromDiff(fx, tmAdd, 'dock-latch');
  assert.deepEqual(sTmAdd.steps.map(x => ({ select: x.select, caption: x.caption })), [
    { select: 'w-extra', caption: '1. Added: Paused @ 50.' },
  ]);
  assert.deepEqual(problems(tmAdd, sTmAdd), []);

  // Delete StateInvariant on staying lifeline (no constraint on w-idle, and cascade-deleted constraint on w-waiting)
  const tmDel = U.apply(fx, [{ op: 'delete', id: 'w-idle' }]);
  const sTmDel = U.storyFromDiff(fx, tmDel, 'dock-latch');
  assert.deepEqual(sTmDel.steps.map(x => ({ select: x.select, highlight: x.highlight, caption: x.caption })), [
    { select: undefined, highlight: ['lifeline-worker'], caption: '1. Removed: Idle @ 0.' },
  ]);
  assert.deepEqual(problems(tmDel, sTmDel), []);
  const sTmDelDiff = U.storyFromDiff(fx, tmDel, 'dock-latch', { on: 'diff' });
  assert.equal(sTmDelDiff.steps[0].select, undefined);
  assert.deepEqual(problems(U.diff(fx, tmDel).model, sTmDelDiff), []);

  const tmDelWithCon = U.apply(fx, [{ op: 'delete', id: 'w-waiting' }]);
  const sTmDelCon = U.storyFromDiff(fx, tmDelWithCon, 'dock-latch');
  assert.ok(sTmDelCon.steps.some(x => x.caption.includes('Waiting for the dock @ 100')), JSON.stringify(sTmDelCon.steps));
  assert.ok(sTmDelCon.steps.some(x => x.caption.includes('{<= 800 ms}')), JSON.stringify(sTmDelCon.steps));
  assert.deepEqual(problems(tmDelWithCon, sTmDelCon), []);
  assert.deepEqual(problems(U.diff(fx, tmDelWithCon).model, U.storyFromDiff(fx, tmDelWithCon, 'dock-latch', { on: 'diff' })), []);

  // Edit, clear, and add timeline.unit
  const tmUnit = structuredClone(fx);
  tmUnit.views.find(v => v.id === 'dock-latch').timeline.unit = 's';
  const sTmUnit = U.storyFromDiff(fx, tmUnit, 'dock-latch');
  assert.deepEqual(sTmUnit.steps.map(x => ({ select: x.select, highlight: x.highlight })), [
    { select: '->ruler', highlight: ['->ruler'] },
  ]);
  assert.match(sTmUnit.steps[0].caption, /^1\. Changed: Time unit.*ms.*s/);
  assert.deepEqual(problems(tmUnit, sTmUnit), []);
  assert.deepEqual(problems(U.diff(fx, tmUnit).model, U.storyFromDiff(fx, tmUnit, 'dock-latch', { on: 'diff' })), []);

  const tmUnitNone = structuredClone(fx);
  delete tmUnitNone.views.find(v => v.id === 'dock-latch').timeline.unit;
  assert.match(U.storyFromDiff(fx, tmUnitNone, 'dock-latch').steps[0].caption, /removed/);
  assert.match(U.storyFromDiff(tmUnitNone, fx, 'dock-latch').steps[0].caption, /Time unit ms/);

  // Combined lifeline rename + StateInvariant edit/add
  const tmMix = structuredClone(fx);
  tmMix.nodes.find(n => n.id === 'lifeline-worker').label = 'Worker2';
  const dlMix = tmMix.views.find(v => v.id === 'dock-latch');
  dlMix.timeline.changes[1].state = 'WaitingNow';
  dlMix.timeline.changes.push({ id: 'd-extra', type: 'uml.StateInvariant', lifeline: 'lifeline-dock', at: 200, state: 'Authorising' });
  const sTmMix = U.storyFromDiff(fx, tmMix, 'dock-latch');
  assert.deepEqual(sTmMix.steps.map(x => x.select), ['lifeline-worker', 'w-waiting', 'd-extra']);
  assert.deepEqual(problems(tmMix, sTmMix), []);

  // Delete lifeline: emits tm-change steps without duplicate tm-row ("Idle.", "Waiting for the dock.") steps
  const tmDelWorker = U.apply(fx, [{ op: 'delete', id: 'lifeline-worker' }]);
  const sDelWorker = U.storyFromDiff(fx, tmDelWorker, 'dock-latch');
  const caps = sDelWorker.steps.map(x => x.caption);
  assert.ok(!caps.some(c => /^\d+\. Removed: (Idle|Waiting for the dock|Recording the release)\.$/.test(c)), caps.join('\n'));
  assert.ok(caps.some(c => c.includes('Idle @ 0')), caps.join('\n'));
  assert.deepEqual(problems(tmDelWorker, sDelWorker), []);
  assert.deepEqual(problems(U.diff(fx, tmDelWorker).model, U.storyFromDiff(fx, tmDelWorker, 'dock-latch', { on: 'diff' })), []);

  // 2. uml.sequence on mcp-sequence.json checkout
  const sq = readFix('mcp-sequence.json');
  const sqWithEmpty = structuredClone(sq);
  sqWithEmpty.views[0].fragments.push({
    id: 'f-nil', type: 'uml.CombinedFragment', props: { operator: 'opt' },
    members: [{ id: 'f-nil-op', type: 'uml.InteractionOperand', label: 'empty' }],
  });
  const sEmptyRm = U.storyFromDiff(sqWithEmpty, sq, 'checkout');
  assert.deepEqual(sEmptyRm.steps.map(x => ({ select: x.select, caption: x.caption })), [
    { select: undefined, caption: '1. Removed: opt fragment.' },
  ]);
  assert.deepEqual(problems(sq, sEmptyRm), []);
  const sEmptyRmDiff = U.storyFromDiff(sqWithEmpty, sq, 'checkout', { on: 'diff' });
  assert.equal(sEmptyRmDiff.steps[0].select, undefined);
  assert.deepEqual(problems(U.diff(sqWithEmpty, sq).model, sEmptyRmDiff), []);

  // Unwrap fragment (delete fragment while unparenting its message)
  const sqUnwrap = structuredClone(sq);
  sqUnwrap.views[0].fragments = sqUnwrap.views[0].fragments.filter(f => f.id !== 'f-empty');
  sqUnwrap.views[0].edges.forEach(e => { if (e.parent === 'f-empty-op') delete e.parent; });
  const sUnwrap = U.storyFromDiff(sq, sqUnwrap, 'checkout');
  assert.equal(sUnwrap.steps.length, 2, JSON.stringify(sUnwrap.steps));
  assert.ok(sUnwrap.steps.some(x => x.select === undefined && /Removed: break fragment/.test(x.caption)), JSON.stringify(sUnwrap.steps));
  assert.ok(sUnwrap.steps.some(x => x.select === 'm3' && /parent/.test(x.caption)), JSON.stringify(sUnwrap.steps));
  assert.deepEqual(problems(sqUnwrap, sUnwrap), []);
  assert.deepEqual(problems(U.diff(sq, sqUnwrap).model, U.storyFromDiff(sq, sqUnwrap, 'checkout', { on: 'diff' })), []);

  // Rename operand inside existing fragment keeps changed fields
  const sqRenOp = structuredClone(sq);
  sqRenOp.views[0].fragments.find(f => f.id === 'f-pay').members[0].label = '[ok]';
  const sRenOp = U.storyFromDiff(sq, sqRenOp, 'checkout');
  assert.deepEqual(sRenOp.steps.map(x => ({ select: x.select, caption: x.caption })), [
    { select: 'f-pay', caption: '1. Changed: alt (members).' },
  ]);
  assert.deepEqual(problems(sqRenOp, sRenOp), []);
});

test('storyFromDiff preserves marks() reads changes on typed edges and classifies hidden+edited edges as removed', () => {
  // 1a. uml.information-flow: renaming conveyed uml.InformationItem marks the flow changed via reads
  const ifA = {
    schemaVersion: 2,
    nodes: [
      { id: 'c1', type: 'uml.Class', label: 'A' },
      { id: 'c2', type: 'uml.Class', label: 'B' },
      { id: 'i1', type: 'uml.InformationItem', label: 'Order' },
    ],
    edges: [{ id: 'f1', type: 'uml.InformationFlow', from: 'c1', to: 'c2', props: { conveyed: ['i1'] } }],
    views: [{ id: 'v', title: 'V', diagram: 'uml.information-flow', nodeIds: ['c1', 'c2'] }],
  };
  const ifB = structuredClone(ifA);
  ifB.nodes[2].label = 'Purchase';
  const sIfAfter = U.storyFromDiff(ifA, ifB, 'v');
  assert.deepEqual(sIfAfter.steps.map(x => ({ select: x.select, caption: x.caption })), [
    { select: 'f1', caption: '1. Changed: A leads to B.' },
  ]);
  assert.deepEqual(problems(ifB, sIfAfter), []);
  const sIfDiff = U.storyFromDiff(ifA, ifB, 'v', { on: 'diff' });
  assert.deepEqual(sIfDiff.steps.map(x => ({ select: x.select, caption: x.caption })), [
    { select: 'f1', caption: '1. Changed: A leads to B.' },
  ]);
  assert.deepEqual(problems(U.diff(ifA, ifB).model, sIfDiff), []);

  // 1b. uml.use-case: renaming referenced uml.ExtensionPoint member marks uml.Extend changed via reads
  const ucA = {
    schemaVersion: 2,
    nodes: [
      { id: 'u1', type: 'uml.UseCase', label: 'Checkout', members: [{ id: 'ep1', type: 'uml.ExtensionPoint', label: 'discount' }] },
      { id: 'u2', type: 'uml.UseCase', label: 'Promo' },
    ],
    edges: [{ id: 'ex1', type: 'uml.Extend', from: 'u2', to: 'u1', props: { extensionPoints: ['ep1'] } }],
    views: [{ id: 'v', title: 'UC', diagram: 'uml.use-case', nodeIds: ['u1', 'u2'] }],
  };
  const ucB = structuredClone(ucA);
  ucB.nodes[0].members[0].label = 'coupon';
  const sUcAfter = U.storyFromDiff(ucA, ucB, 'v');
  assert.equal(sUcAfter.steps[0].select, 'ex1');
  assert.match(sUcAfter.steps[0].caption, /^1\. Changed: /);
  assert.deepEqual(problems(ucB, sUcAfter), []);

  // 1c. c4.context: relabeling a child container relationship updates the implied edge (diffMarks / reads / implied)
  const c4A = {
    schemaVersion: 2,
    nodes: [
      { id: 'p', type: 'c4.Person', label: 'User', props: { description: 'User' } },
      { id: 's', type: 'c4.SoftwareSystem', label: 'Shop', props: { description: 'Shop' } },
      { id: 'c1', type: 'c4.Container', label: 'Web', parent: 's', props: { description: 'Web', technology: 'HTML' } },
      { id: 'c2', type: 'c4.Container', label: 'API', parent: 's', props: { description: 'API', technology: 'Node' } },
    ],
    edges: [
      { id: 'r1', type: 'c4.Relationship', from: 'p', to: 'c1', label: 'Visits' },
      { id: 'r2', type: 'c4.Relationship', from: 'p', to: 'c2', label: 'Calls' },
    ],
    views: [{ id: 'ctx', title: 'Ctx', diagram: 'c4.context', subject: 's', nodeIds: ['p', 's'] }],
  };
  const c4B = structuredClone(c4A);
  c4B.edges[0].label = 'Browses';
  const sC4 = U.storyFromDiff(c4A, c4B, 'ctx');
  assert.match(sC4.steps[0].caption, /^1\. Changed: /);
  assert.deepEqual(problems(c4B, sC4), []);

  // 2. Hidden/removed endpoint + edited incident edge: must be Removed (no broken select on after)
  const hiddenCases = [
    ['er', {
      schemaVersion: 2,
      nodes: [{ id: 'a', type: 'er.Entity', label: 'Customer' }, { id: 'b', type: 'er.Entity', label: 'Order' }],
      edges: [{ id: 'e1', type: 'er.Relationship', from: 'a', to: 'b', label: 'places', props: { identifying: false, ends: { from: { multiplicity: '1' }, to: { multiplicity: '0..*' } } } }],
      views: [{ id: 'v', title: 'Schema', diagram: 'er', nodeIds: ['a', 'b'] }],
    }, m => { m.edges[0].label = 'places-v2'; m.views[0].nodeIds = ['a']; }],
    ['uml.information-flow', {
      schemaVersion: 2,
      nodes: [{ id: 'a', type: 'uml.Class', label: 'A' }, { id: 'b', type: 'uml.Class', label: 'B' }, { id: 'i1', type: 'uml.InformationItem', label: 'Order' }],
      edges: [{ id: 'e1', type: 'uml.InformationFlow', from: 'a', to: 'b', props: { conveyed: ['i1'] } }],
      views: [{ id: 'v', title: 'IF', diagram: 'uml.information-flow', nodeIds: ['a', 'b'] }],
    }, m => { m.nodes[2].label = 'Invoice'; m.views[0].nodeIds = ['a']; }],
    ['uml.sequence', {
      schemaVersion: 2,
      nodes: [{ id: 'a', type: 'uml.Lifeline', label: 'A' }, { id: 'b', type: 'uml.Lifeline', label: 'B' }],
      edges: [{ id: 'e1', type: 'uml.Message', from: 'a', to: 'b', label: 'ping', props: { sort: 'call' } }],
      views: [{ id: 'v', title: 'Seq', diagram: 'uml.sequence', nodeIds: ['a', 'b'], edges: ['e1'] }],
    }, m => { m.edges[0].label = 'pong'; m.views[0].nodeIds = ['a']; }],
    ['c4.dynamic', {
      schemaVersion: 2,
      nodes: [
        { id: 's', type: 'c4.SoftwareSystem', label: 'Shop', props: { description: 'Shop' } },
        { id: 'a', type: 'c4.Container', label: 'API', parent: 's', props: { description: 'API', technology: 'Node' } },
        { id: 'b', type: 'c4.Container', label: 'DB', parent: 's', props: { description: 'DB', technology: 'PG' } },
      ],
      edges: [{ id: 'e1', type: 'c4.Relationship', from: 'a', to: 'b', label: 'Reads' }],
      views: [{ id: 'v', title: 'Dyn', diagram: 'c4.dynamic', subject: 's', nodeIds: ['a', 'b'], edges: ['e1'] }],
    }, m => { m.edges[0].label = 'Queries'; m.views[0].nodeIds = ['a']; }],
    ['map', {
      nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }],
      edges: [{ id: 'e1', from: 'a', to: 'b', label: 'calls' }],
      views: [{ id: 'v', title: 'Map', nodeIds: ['a', 'b'] }],
    }, m => { m.edges[0].label = 'invokes'; m.views[0].nodeIds = ['a']; }],
  ];
  for (const [kind, before, mutate] of hiddenCases) {
    const after = structuredClone(before);
    mutate(after);
    const sAfter = U.storyFromDiff(before, after, 'v', { on: 'after' });
    assert.ok(sAfter.steps.some(x => x.caption.startsWith('1. Removed: ') && x.select === undefined), `${kind} on:after -> ${JSON.stringify(sAfter.steps)}`);
    assert.ok(!sAfter.steps.some(x => /Changed: /.test(x.caption)), `${kind} must not report Changed`);
    assert.deepEqual(problems(after, sAfter), [], `${kind} validate(after)`);
    const sDiff = U.storyFromDiff(before, after, 'v', { on: 'diff' });
    assert.ok(sDiff.steps.some(x => x.caption.startsWith('1. Removed: ') && x.select === 'e1'), `${kind} on:diff -> ${JSON.stringify(sDiff.steps)}`);
    assert.deepEqual(problems(U.diff(before, after).model, sDiff), [], `${kind} validate(diff)`);
  }

  // 3. Map parallel edges: removing one parallel edge while changing the sibling edge preserves Removed vs Changed accurately
  const pA = {
    nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }],
    edges: [{ id: 'e1', from: 'a', to: 'b', label: 'one' }, { id: 'e2', from: 'a', to: 'b', label: 'two' }],
    views: [{ id: 'v', title: 'Parallel', nodeIds: ['a', 'b'] }],
  };
  const pB = {
    nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }],
    edges: [{ id: 'e1', from: 'a', to: 'b', label: 'one-v2' }],
    views: [{ id: 'v', title: 'Parallel', nodeIds: ['a', 'b'] }],
  };
  const sPar = U.storyFromDiff(pA, pB, 'v');
  const caps = sPar.steps.map(s => s.caption);
  assert.ok(caps.some(c => /Changed: .*one-v2/.test(c)), caps);
  assert.ok(caps.some(c => /Removed: .*two/.test(c)), caps);
  assert.deepEqual(problems(pB, sPar), []);
});
