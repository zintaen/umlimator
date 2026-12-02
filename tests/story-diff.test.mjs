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
