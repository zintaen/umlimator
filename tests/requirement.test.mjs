// The requirement diagram, sysml.requirement (work package M3.2, notes/milestone-3.md §6, §13): the type's definition, an inline
// copy of 16-requirement.json laid out clean down and right in its frame with each owner above (or left of) what it contains,
// a package subject as the frame and a package in it as a box, the requirement compartment's wrapped text, the derived
// containment lines and their crosshair, names, reading order, the legend, describe(), every rule of §6.3 with a passing
// and a failing fixture, the editing hooks (add, connect, rename, remove), the PDF's rows, words and texts, a 30-step session
// saved and reopened, and the common edits' times. tests/requirement.html draws it in a browser and edits it by pointer and
// keyboard. Imports src/ to reach the internals; lib/umlimator-all.js holds the same code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { diagramOf } from '../src/core/registry.js';
import { apply } from '../src/core/apply.js';
import { history } from '../src/core/history.js';
import { typedEditor } from '../src/canvas/edit.js';
import '../src/typed/edit.js';
import '../src/map/typed.js';
import { layout, check } from '../src/map/api.js';
import { mapContext } from '../src/map/context.js';
import { validate } from '../src/map/validate.js';
import { describe } from '../src/map/insight.js';
import { svgOf } from '../src/draw/svg.js';
import { tablesOf } from '../src/page/print.js';
import { SHAPE } from '../src/draw/shapes.js';
import { textW } from '../src/core/text.js';
import { rqWrap, rqRank } from '../src/sysml/requirement.js';

const T = diagramOf({ diagram: 'sysml.requirement' }), V = 'requirements';
const R = (id, label, parent, reqId, text, more = {}) => ({ id, type: 'sysml.Requirement', label, ...(parent ? { parent } : {}), props: { reqId, text }, ...more });
const L = (id, type, from, to) => ({ id, type: 'sysml.' + type, from, to });
const CUT = 'Assistance shall fall away progressively and stop when the bike reaches 25 km/h.';
// an inline copy of docs/diagrams/examples/16-requirement.json (M3.7 moves the file)
const M16 = { schemaVersion: 2, title: 'Cargo e-bike: requirements', root: V, nodes: [
  R('spec', 'Cargo bike specification', null, 'EB-1', 'The cargo e-bike shall carry book orders from the dispatch bay to local customers and return to its dock at the bay.'),
  R('assist', 'Pedal assistance', 'spec', 'EB-1.1', 'The motor shall assist the rider only while the rider is pedalling.'),
  R('cut-off', 'Assistance cut-off', 'assist', 'EB-1.1.1', CUT),
  R('range', 'Delivery range', 'spec', 'EB-1.2', 'A full charge shall give at least 60 km of assisted riding with a full 40 kg payload.'),
  R('docking', 'Docking', 'spec', 'EB-1.3', 'The bike shall lock into its dock at the dispatch bay when it returns and shall charge while it is docked.'),
  R('lock-time', 'Locking time', 'docking', 'EB-1.3.1', 'The dock shall lock the bike within 2 s of the bike being pushed in.'),
  R('capacity', 'Battery capacity', null, 'BAT-1', 'The battery shall store at least 500 Wh.'),
  R('assist-curve', 'Assistance curve', null, 'CTL-1', 'Assistance shall follow pedal torque and shall not exceed 250 W of continuous power.'),
  R('legal-speed', 'Maximum assisted speed', null, 'REG-3', CUT),
  R('availability', 'Full day of deliveries', null, 'OPS-4', 'A bike shall last a full day of delivery rounds on one charge.'),
  { id: 'battery', type: 'sysml.Block', label: 'Battery' }, { id: 'controller', type: 'sysml.Block', label: 'Controller' }, { id: 'dock', type: 'sysml.Block', label: 'Dock' },
  { id: 'range-ride', type: 'sysml.TestCase', label: 'Laden range ride on the test circuit' }, { id: 'roller-test', type: 'sysml.TestCase', label: 'Cut-off speed on the rollers' },
  { id: 'why-500', type: 'uml.Comment', label: '60 km laden at 7 Wh/km takes 420 Wh; 500 Wh keeps 15 % in reserve', props: { stereotypes: ['rationale'] } }],
edges: [L('capacity-from-range', 'DeriveReqt', 'capacity', 'range'), L('curve-refines-assist', 'Refine', 'assist-curve', 'assist'), L('range-traces-availability', 'Trace', 'range', 'availability'),
  L('cut-off-copies-legal-speed', 'Copy', 'cut-off', 'legal-speed'), L('battery-satisfies-capacity', 'Satisfy', 'battery', 'capacity'), L('controller-satisfies-cut-off', 'Satisfy', 'controller', 'cut-off'),
  L('dock-satisfies-lock-time', 'Satisfy', 'dock', 'lock-time'), L('ride-verifies-range', 'Verify', 'range-ride', 'range'), L('rollers-verify-cut-off', 'Verify', 'roller-test', 'cut-off'),
  { id: 'why-500-link', type: 'uml.CommentLink', from: 'why-500', to: 'capacity' }],
views: [{ id: V, diagram: 'sysml.requirement', title: 'Cargo bike requirements', parent: null, direction: 'down',
  nodeIds: ['spec', 'assist', 'cut-off', 'range', 'docking', 'lock-time', 'capacity', 'assist-curve', 'legal-speed', 'availability', 'battery', 'controller', 'dock', 'range-ride', 'roller-test', 'why-500'] }] };
const OWNED = [['spec', 'assist'], ['assist', 'cut-off'], ['spec', 'range'], ['spec', 'docking'], ['docking', 'lock-time']];
const look = (m, direction) => { const c = structuredClone(m); c.views.forEach(v => { v.direction = direction; }); return c; };
const meets = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inside = (a, b) => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
const unid = s => s.replace(/\bg\d+-/g, 'g-');
// a package subject's model: DeliveryFleet holds A (holding B), a block, and the package Regulation (holding C, holding D)
const N = (id, type, label, more = {}) => ({ id, type, label, ...more });
const PKG = { schemaVersion: 2, title: 'T', nodes: [N('eb', 'uml.Package', 'DeliveryFleet'), N('reg', 'uml.Package', 'Regulation', { parent: 'eb' }),
  R('a', 'A', 'eb', 'A-1', 'a'), R('b', 'B', 'a', 'B-1', 'b'), R('c', 'C', 'reg', 'C-1', 'c'), R('d', 'D', 'c', 'D-1', 'd'), N('blk', 'sysml.Block', 'Blk', { parent: 'eb' })],
edges: [L('s', 'Satisfy', 'blk', 'b'), L('t', 'Trace', 'd', 'a')],
views: [{ id: 'v', diagram: 'sysml.requirement', subject: 'eb', title: 'Reqs', nodeIds: ['eb', 'reg', 'a', 'b', 'c', 'd', 'blk'] }] };

test('the definition: sysml.requirement is registered with its palette, its lines (Containment first), its fields, its hooks and the twenty rules of §6.3', () => {
  assert.equal(T.name, 'sysml.requirement');
  assert.deepEqual(T.elements.map(e => [e.type, e.label]), [['sysml.Requirement', 'Requirement'], ['sysml.TestCase', 'Test case'], ['sysml.Block', 'Block'], ['uml.Package', 'Package'], ['uml.Comment', 'Comment']]);
  assert.deepEqual(T.lines.map(e => e.label), ['Containment', 'Derive', 'Satisfy', 'Verify', 'Refine', 'Trace', 'Copy', 'Comment link']);
  assert.deepEqual(T.props['sysml.Requirement'].map(f => [f.key, f.kind, f.options]), [['reqId', 'text', undefined], ['text', 'text', undefined], ['risk', 'enum', ['low', 'medium', 'high']],
    ['verifyMethod', 'enum', ['analysis', 'inspection', 'test', 'demonstration']], ['stereotypes', 'list', undefined]]);
  assert.equal(T.layout.rank, false, 'the type ranks itself, containment among its links (§6.1)');
  for (const k of ['layout', 'boxes', 'validate', 'describe', 'word', 'rows', 'text']) assert.equal(typeof T[k], 'function', k);
  assert.deepEqual(Object.keys(T.edits).sort(), ['add', 'connect', 'owner', 'remove', 'rename']);
  assert.deepEqual(Object.keys(T.rules).sort(), ['copy-ends', 'copy-text', 'derive-cycle', 'derive-ends', 'refine-ends', 'requirement-association', 'requirement-general', 'requirement-id',
    'requirement-members', 'requirement-nested', 'requirement-owner', 'requirement-text', 'requirement-typing', 'risk-value', 'satisfy-ends', 'satisfy-from', 'trace-ends', 'verify-ends', 'verify-from', 'verify-method']);
  assert.ok(!validate(M16).some(p => /not drawn by this release/.test(p.message)), 'the view is drawn by this release');
});

test('16-requirement.json lays out clean down and right in its frame, each owner above (down) or left of (right) what it contains', () => {
  assert.deepEqual(validate(M16), []);
  for (const direction of ['down', 'right']) {
    const m = look(M16, direction), g = layout(m, V), [F] = g.families;
    assert.deepEqual(check(m, V).map(p => p.message), [], direction);
    assert.equal(g.families.length, 1); assert.deepEqual([F.id, F.shape, F.title], ['requirements->frame', 'sysml-frame', 'req [Model] Cargo e-bike: requirements [Cargo bike requirements]']);
    assert.equal(g.nodes.length, 16); g.nodes.forEach(n => assert.ok(inside(n, F), `${direction}: ${n.id} in the frame`));
    for (const p of g.nodes) for (const q of g.nodes) assert.ok(p === q || !meets(p, q), `${direction}: ${p.id} and ${q.id} overlap`);
    for (const [o, c] of OWNED) { const a = g.byId[o], b = g.byId[c]; assert.ok(direction === 'down' ? a.y + a.h < b.y : a.x + a.w < b.x, `${direction}: ${o} before ${c}`); }
    // the relationships' suppliers first too: what satisfies, verifies, derives, refines or is traced comes after
    for (const e of M16.edges.filter(x => x.type !== 'uml.CommentLink')) { const s = g.byId[e.to], c = g.byId[e.from]; assert.ok(direction === 'down' ? s.y < c.y : s.x < c.x, `${direction}: ${e.id}`); }
    console.log(`# 16-requirement.json, ${direction}: ${g.nodes.length} nodes, ${g.edges.length} lines, frame ${Math.round(F.w)} × ${Math.round(F.h)}`);
  }
  assert.equal(layout(look(M16, undefined), V).byId.spec.y < layout(look(M16, undefined), V).byId.assist.y, true, 'down by default (§6.1)');
});

test('a package subject is the frame, not a box or a card; a package it holds is a box in it, holding its requirements and what they contain', () => {
  for (const direction of ['down', 'right']) {
    const m = look(PKG, direction), g = layout(m, 'v'), F = g.families.find(f => f.id === 'eb'), B = g.families.find(f => f.id === 'reg');
    assert.deepEqual(check(m, 'v').map(p => p.message), [], direction);
    assert.deepEqual([F.shape, F.title, F.parent, B.shape, B.parent, B.title], ['sysml-frame', 'req [Package] DeliveryFleet [Reqs]', undefined, 'package', 'eb', 'Regulation']);
    assert.deepEqual(g.nodes.map(n => n.id), ['a', 'b', 'c', 'd', 'blk'], 'no card for either package');
    assert.ok(inside(B, F) && ['c', 'd'].every(id => inside(g.byId[id], B)) && ['a', 'b', 'blk'].every(id => inside(g.byId[id], F) && !meets(g.byId[id], B)), direction);
    assert.deepEqual(g.edges.map(e => [e.id, e.end.to]), [['s', 'open'], ['t', 'open'], ['a->b', 'crosshair'], ['c->d', 'crosshair']]);
  }
  assert.deepEqual(T.boxes(PKG, PKG.views[0]).map(b => [b.id, b.parent ?? null]), [['eb', null], ['reg', 'eb']], 'the canvas drops into the frame and the box');
  assert.deepEqual(validate(PKG), []);
  assert.match(svgOf(layout(PKG, 'v')), /<g class="family" data-family="eb" role="img" aria-label="Requirement diagram of package DeliveryFleet: Reqs">/);
});

test('a requirement: «requirement» over its name, one compartment of its id, its text wrapped at 224 px, its risk and verify method; capped by present.rows, hidden by collapsed', () => {
  const g = layout(M16, V), n = g.byId.spec;
  assert.deepEqual([n.shape, n.stereotypes, n.compartments.map(c => c.name)], ['classifier', ['requirement'], ['requirement']]);
  assert.deepEqual(n.compartments[0].members.map(r => r.label), ['id = "EB-1"', 'text = "The cargo e-bike shall', 'carry book orders from the', 'dispatch bay to local customers', 'and return to its dock at the', 'bay."']);
  const long = 'word '.repeat(120).trim(), rows = rqWrap(`text = "${long}"`);
  assert.ok(rows.length > 10 && rows.every(r => textW(r, 11) <= 224), 'every row within 224 px');
  assert.equal(rows.join(' '), `text = "${long}"`, 'nothing lost');
  const wide = rqWrap('x'.repeat(80)); assert.ok(wide.length > 1 && wide.every(r => textW(r, 11) <= 224) && wide.join('') === 'x'.repeat(80), 'a word wider than 224 px breaks there (audit 58)');
  const m = structuredClone(M16); Object.assign(m.nodes[0].props, { text: long, risk: 'high', verifyMethod: 'test' }); m.nodes[0].props.stereotypes = ['functionalRequirement'];
  const big = layout(m, V).byId.spec, members = big.compartments[0].members.map(r => r.label);
  assert.deepEqual([members.at(-2), members.at(-1)], ['risk = high', 'verifyMethod = test']);
  assert.deepEqual(big.stereotypes, ['requirement', 'functionalRequirement']);
  assert.ok(big.h > n.h + 100 && big.w <= 320, 'a long text makes a tall box, no wider than the classifier allows');
  m.views[0].present = { spec: { rows: 3 } };
  const capped = layout(m, V).byId.spec, s = svgOf({ nodes: [capped], edges: [], groups: [], bounds: { x: 0, y: 0, w: 400, h: 400 }, byId: { spec: capped } });
  assert.match(s, />\+\d+ more<\/text>/); assert.ok(capped.h < big.h);
  m.views[0].present = { spec: { collapsed: ['requirement'] } };
  const shut = layout(m, V).byId.spec; assert.ok(!svgOf({ nodes: [shut], edges: [], groups: [], bounds: { x: 0, y: 0, w: 400, h: 400 }, byId: { spec: shut } }).includes('c-comp'), 'collapsed: no compartment');
  // a test case, a block, a comment's stereotypes first
  assert.deepEqual([g.byId['range-ride'].stereotypes, g.byId['range-ride'].compartments, g.byId.battery.stereotypes, g.byId.battery.compartments], [['testCase'], [], ['block'], []]);
  assert.deepEqual([g.byId['why-500'].shape, g.byId['why-500'].label], ['note', '«rationale» 60 km laden at 7 Wh/km takes 420 Wh; 500 Wh keeps 15 % in reserve']);
  assert.equal(SHAPE.classifier.size(g.byId.spec).h, n.h);
});

test('containment (§6.2): a requirement owned by a shown requirement is joined to it by a derived line, crosshair at the owner, never stored; none when the owner is hidden', () => {
  const g = layout(M16, V), c = g.edges.filter(e => e.type === 'containment');
  assert.deepEqual(c.map(e => [e.id, e.from, e.to, e.end]), OWNED.map(([o, k]) => [`${o}->${k}`, k, o, { from: 'none', to: 'crosshair' }]));
  assert.equal(c[0].aria, 'Containment of requirement Pedal assistance in requirement Cargo bike specification');
  assert.match(svgOf(g), /marker-end="url\(#g\d+-crosshair-d\)"/);
  const hid = apply(M16, [{ op: 'hide', id: 'assist', view: V }]);
  assert.deepEqual(layout(hid, V).edges.filter(e => e.type === 'containment').map(e => e.id), ['spec->range', 'spec->docking', 'docking->lock-time'], 'cut-off\'s owner hidden: no line');
  assert.equal(JSON.stringify(M16.edges).includes('->'), false);
});

test('Delete and Shift + Delete on a containment line re-home the child to its owner\'s owner, said; one in a package stays in it; any other selection is the canvas\'s', () => {
  for (const fromModel of [false, true]) {
    const r = T.edits.remove(M16, M16.views[0], ['assist->cut-off'], fromModel);
    assert.deepEqual(r, { commands: [{ op: 'reparent', id: 'cut-off', parent: 'spec' }], say: 'Assistance cut-off is no longer contained in Pedal assistance' });
    const m = apply(M16, r.commands); assert.equal(m.nodes.find(n => n.id === 'cut-off').parent, 'spec');
    assert.ok(layout(m, V).edges.some(e => e.id === 'spec->cut-off'), 'now contained in the owner\'s owner');
  }
  assert.deepEqual(T.edits.remove(M16, M16.views[0], ['spec->range'], false).commands, [{ op: 'reparent', id: 'range', parent: null }]);
  assert.deepEqual(T.edits.remove(PKG, PKG.views[0], ['a->b'], false).commands, [{ op: 'reparent', id: 'b', parent: 'eb' }], 'into the package');
  for (const ids of [['spec'], ['assist->range'], []]) assert.equal(T.edits.remove(M16, M16.views[0], ids, false), null, String(ids));
  assert.deepEqual(T.edits.remove(M16, M16.views[0], ['assist->cut-off', 'spec'], false), {
    commands: [{ op: 'reparent', id: 'cut-off', parent: 'spec' }, { op: 'hide', id: 'spec', view: V }],
    say: 'Assistance cut-off is no longer contained in Pedal assistance; hid Cargo bike specification',
  });
  for (const ids of [['battery'], ['battery', 'why-500'], ['availability']]) assert.deepEqual(T.edits.remove(M16, M16.views[0], ids, true), ids.includes('availability') ? { commands: [{ op: 'delete', id: 'availability' }], say: null } : null, String(ids));
});
test('Shift + Delete on a requirement or a package deletes it and moves what it holds to its nearest owner left (§6.4); the core alone would take it along', () => {
  const v = M16.views[0], r = T.edits.remove(M16, v, ['assist'], true);
  assert.deepEqual(r, { commands: [{ op: 'reparent', id: 'cut-off', parent: 'spec' }, { op: 'delete', id: 'assist' }], say: '1 element kept, moved to the owner' });
  const m = apply(M16, r.commands); assert.equal(m.nodes.find(n => n.id === 'cut-off').parent, 'spec'); assert.ok(!m.nodes.some(n => n.id === 'assist'));
  assert.ok(!apply(M16, [{ op: 'delete', id: 'assist' }]).nodes.some(n => n.id === 'cut-off'), 'the core\'s delete takes it along');
  assert.deepEqual(T.edits.remove(M16, v, ['spec', 'assist'], true).commands, [{ op: 'reparent', id: 'cut-off', parent: null }, { op: 'reparent', id: 'range', parent: null }, { op: 'reparent', id: 'docking', parent: null },
    { op: 'delete', id: 'spec' }, { op: 'delete', id: 'assist' }]);
  assert.deepEqual(T.edits.remove(PKG, PKG.views[0], ['reg'], true).commands, [{ op: 'reparent', id: 'c', parent: 'eb' }, { op: 'delete', id: 'reg' }], 'a package\'s requirements stay in its owner');
  assert.deepEqual(T.edits.remove(M16, v, ['assist->cut-off', 'docking'], true).commands, [{ op: 'reparent', id: 'cut-off', parent: 'spec' }, { op: 'reparent', id: 'lock-time', parent: 'spec' }, { op: 'delete', id: 'docking' }]);
});

test('names, reading order, legend and describe() (§13): the frame named, each requirement by its id and text, lines by their kind and ends', () => {
  const g = layout(M16, V), s = svgOf(g);
  assert.equal(g.byId.assist.aria, 'Requirement Pedal assistance, EB-1.1: The motor shall assist the rider only while the rider is pedalling.');
  assert.match(s, /data-shape="classifier" tabindex="-1" role="img" aria-label="Requirement Pedal assistance, EB-1.1: The motor shall assist the rider only while the rider is pedalling."/);
  assert.equal(g.byId['range-ride'].aria, 'Test case Laden range ride on the test circuit');
  assert.equal(g.byId['why-500'].aria, 'Comment (rationale): 60 km laden at 7 Wh/km takes 420 Wh; 500 Wh keeps 15 % in reserve');
  assert.equal(g.edges.find(e => e.id === 'controller-satisfies-cut-off').aria, 'Satisfy from block Controller to requirement Assistance cut-off');
  assert.equal(g.edges.find(e => e.id === 'controller-satisfies-cut-off').label, '«satisfy»');
  assert.match(s, /aria-label="Requirement diagram of model Cargo e-bike: requirements: Cargo bike requirements"/);
  // reading order: the cards by their places, top to bottom (down: rank by rank), then left to right, then the lines
  const ys = g.order.slice(0, 16).map(id => g.byId[id]); assert.ok(ys.every((n, i) => !i || ys[i - 1].col < n.col || (ys[i - 1].col === n.col && ys[i - 1].row <= n.row) && ys[i - 1].x < n.x));
  const r = layout(look(M16, 'right'), V), rs = r.order.slice(0, 16).map(id => r.byId[id]); assert.ok(rs.every((n, i) => !i || rs[i - 1].row < n.row || (rs[i - 1].row === n.row && rs[i - 1].x < n.x)), 'right: row by row');
  assert.deepEqual(g.order.slice(16), g.edges.map(e => e.id)); assert.equal(g.byId[g.order[0]].col, 0);
  assert.deepEqual(g.legend.map(l => /<b>([^<]+)<\/b>/.exec(l)[1]), ['Derive «deriveReqt»', 'Satisfy «satisfy»', 'Verify «verify»', 'Refine «refine»', 'Trace «trace»', 'Copy «copy»', 'Containment', 'Comment link']);
  assert.match(g.legend[6], /<path d="M14 8A6 6 0 1 0 26 8/);
  const d = describe(M16, V).split('\n');
  assert.equal(d[0], 'Cargo bike requirements: a requirement diagram (req [Model] Cargo e-bike: requirements [Cargo bike requirements]) of 16 elements and 15 lines.');
  assert.equal(d[3], 'Requirement Assistance cut-off, EB-1.1.1: Assistance shall fall away progressively and stop when the bike reaches 25 km/h; contained in Pedal assistance; copies Maximum assisted speed; satisfied by Controller; verified by Cut-off speed on the rollers.');
  assert.equal(d.length, 17);
});

test('the layout is not edited after layoutTyped: drawn twice from one memo, the same markup (§2.4)', () => {
  const memos = {}, first = mapContext(M16, { memos }).buildView(V), second = mapContext(M16, { memos }).buildView(V);
  assert.equal(memos[V].runs, 1); assert.equal(unid(second.markup), unid(first.markup));
});

test('a view\'s own edges list draws only the type\'s lines; a long chain of links ranks without running out of stack', () => {
  const m = { schemaVersion: 2, title: 'M', nodes: [{ id: 'a', type: 'sysml.Block', label: 'A' }, { id: 'b', type: 'sysml.Block', label: 'B' }],
    edges: [{ id: 'g', type: 'uml.Generalization', from: 'a', to: 'b' }], views: [{ id: 'v', diagram: 'sysml.requirement', nodeIds: ['a', 'b'], edges: ['g'] }] };
  assert.deepEqual(layout(m, 'v').edges, []); assert.match(describe(m, 'v'), /and 0 lines\./);
  const ids = Array.from({ length: 5000 }, (_, i) => 'r' + i), pos = rqRank({ id: 'f', nodeIds: ids }, [], ids.slice(1).map((id, i) => [ids[i], id]));
  assert.deepEqual(pos.r4999, [4999, 0]);
});

test('a pin wins: a card pinned keeps its cell, and one ranked onto it goes down a row', () => {
  const m = structuredClone(M16); m.views[0].layout = { battery: [0, 0] };
  const g = layout(m, V); assert.deepEqual([g.byId.battery.col, g.byId.battery.row], [0, 0]);
  assert.ok(!g.nodes.some(n => n.id !== 'battery' && n.col === 0 && n.row === 0));
  assert.deepEqual(check(m, V).filter(p => /overlap/.test(p.message)), []);
});

// ---- §6.3: every rule, a passing and a failing fixture; a failure names its rule and its elements, at its level
const find = (m, id) => m.nodes.find(n => n.id === id);
const BREAKS = {
  'requirement-owner': [m => { find(m, 'capacity').parent = 'battery'; }, ['capacity', 'battery'], 'warning'],
  'requirement-nested': [m => { find(m, 'battery').parent = 'range'; }, ['battery', 'range'], 'error'],
  'requirement-members': [m => { find(m, 'range').members = [{ id: 'range.x', type: 'uml.Property', label: 'x' }]; }, ['range'], 'error'],
  'requirement-general': [m => { m.edges.push({ id: 'g', type: 'uml.Generalization', from: 'capacity', to: 'range' }); }, ['g', 'capacity', 'range'], 'error'],
  'requirement-association': [m => { m.edges.push({ id: 'as', type: 'uml.Association', from: 'battery', to: 'range' }); }, ['as', 'battery', 'range'], 'error'],
  'requirement-typing': [m => { find(m, 'battery').members = [{ id: 'battery.r', type: 'sysml.ValueProperty', label: 'r', props: { valueType: '~Delivery range' } }]; }, ['battery.r', 'range'], 'error'],
  'requirement-id': [m => { find(m, 'availability').props.reqId = 'BAT-1'; }, ['capacity', 'availability'], 'warning'],
  'requirement-text': [m => { delete find(m, 'availability').props.text; }, ['availability'], 'warning'],
  'derive-ends': [m => { m.edges.push(L('x', 'DeriveReqt', 'battery', 'range')); }, ['x', 'battery', 'range'], 'error'],
  'derive-cycle': [m => { m.edges.push(L('x', 'DeriveReqt', 'range', 'capacity')); }, ['range', 'capacity', 'x'], 'warning'],
  'copy-ends': [m => { m.edges.push(L('x', 'Copy', 'battery', 'legal-speed')); }, ['x', 'battery', 'legal-speed'], 'error'],
  'copy-text': [m => { find(m, 'legal-speed').props.text = 'Assistance shall stop at 25 km/h.'; }, ['cut-off-copies-legal-speed', 'cut-off', 'legal-speed'], 'error'],
  'satisfy-ends': [m => { m.edges.push(L('x', 'Satisfy', 'battery', 'dock')); }, ['x', 'battery', 'dock'], 'error'],
  'verify-ends': [m => { m.edges.push(L('x', 'Verify', 'range-ride', 'dock')); }, ['x', 'range-ride', 'dock'], 'error'],
  'satisfy-from': [m => { m.edges.push(L('x', 'Satisfy', 'assist-curve', 'assist')); }, ['x', 'assist-curve', 'assist'], 'warning'],
  'verify-from': [m => { m.edges.push(L('x', 'Verify', 'battery', 'range')); }, ['x', 'battery', 'range'], 'warning'],
  'refine-ends': [m => { m.edges.push(L('x', 'Refine', 'battery', 'dock')); }, ['x', 'battery', 'dock'], 'warning'],
  'trace-ends': [m => { m.edges.push(L('x', 'Trace', 'range-ride', 'dock')); }, ['x', 'range-ride', 'dock'], 'warning'],
  'risk-value': [m => { find(m, 'range').props.risk = 'severe'; }, ['range'], 'warning'],
  'verify-method': [m => { find(m, 'range').props.verifyMethod = 'guess'; }, ['range'], 'warning'],
};
test('validators: 16 breaks no rule (copy-text passes on it); each rule fails on a model that breaks it, naming its rule and its elements, at its level', () => {
  assert.deepEqual(T.validate(M16), []);
  assert.deepEqual(Object.keys(BREAKS).sort(), Object.keys(T.rules).sort());
  for (const [rule, [broke, ids, level]] of Object.entries(BREAKS)) {
    const m = structuredClone(M16); broke(m); const got = T.validate(m);
    assert.deepEqual(got.map(p => p.rule), [rule], `${rule}: ${JSON.stringify(got)}`);
    assert.match(got[0].message, new RegExp('^' + rule + ': ')); assert.equal(got[0].level, level, rule);
    assert.deepEqual([...got[0].ids].sort(), [...ids].sort(), rule);
    assert.ok(validate(m).some(q => q.rule === rule && q.path === got[0].path), `${rule}: in validate()`);
  }
  // the passing side of the conditional rules: what SysML allows
  const ok = structuredClone(M16);
  Object.assign(find(ok, 'range').props, { risk: 'high', verifyMethod: 'test' }); find(ok, 'capacity').parent = 'assist'; // a requirement in a requirement
  ok.nodes.push(N('pk', 'uml.Package', 'Specs'), N('w', 'uml.Comment', 'about it', { parent: 'range' })); find(ok, 'availability').parent = 'pk'; // in a package; a comment in a requirement
  find(ok, 'battery').members = [{ id: 'battery.c', type: 'sysml.ValueProperty', label: 'c', props: { valueType: 'Energy' } }];
  ok.edges.push(L('r2', 'Refine', 'battery', 'range'), L('t2', 'Trace', 'range', 'dock'), { id: 'g2', type: 'uml.Generalization', from: 'battery', to: 'dock' });
  assert.deepEqual(T.validate(ok), []);
  // a derive to itself is warned once; a missing end is the core's
  const self = structuredClone(M16); self.edges.push(L('x', 'DeriveReqt', 'range', 'range'));
  assert.deepEqual(T.validate(self).map(p => p.message), ['derive-cycle: requirement "Delivery range" → requirement "Delivery range" derives a requirement from itself (x)']);
  // audit 2: a 20,000-long derive chain written forward, closed into a loop, is walked without overflowing the stack
  const K = 20000, chain = { schemaVersion: 2, nodes: Array.from({ length: K }, (_, i) => N('r' + i, 'sysml.Requirement', 'R' + i, { props: { text: 't' } })),
    edges: Array.from({ length: K }, (_, i) => L('d' + i, 'DeriveReqt', 'r' + i, 'r' + ((i + 1) % K))), views: [] };
  assert.deepEqual(T.validate(chain).map(p => [p.rule, p.ids.length]), [['derive-cycle', K + 1]]);
  const gone = structuredClone(M16); gone.edges.push(L('x', 'Satisfy', 'battery', 'nowhere')); assert.deepEqual(T.validate(gone), []);
  const sat = structuredClone(M16); BREAKS['satisfy-ends'][0](sat);
  assert.equal(T.validate(sat)[0].message, 'satisfy-ends: x runs from block "Battery" to block "Dock": a satisfy runs to a requirement');
});

// ---- §6.4: editing hooks (tests/requirement.html drives each by pointer and key)
test('add: a requirement goes into the requirement or package selected, else the frame\'s package, else none, with no id, said; the rest is the canvas\'s', () => {
  const add = (m, sel, label = 'Brakes') => T.edits.add(m, m.views[0], { type: 'sysml.Requirement' }, label, sel && { sel });
  assert.deepEqual(add(M16, ['range']), { commands: [{ op: 'add', element: { id: 'requirement1', type: 'sysml.Requirement', label: 'Brakes', parent: 'range' }, view: V }],
    say: 'Requirement added in Delivery range with no id: F2 with "EB-2 Brakes" sets its id and name' });
  assert.deepEqual(add(M16, ['battery']).commands[0].element, { id: 'requirement1', type: 'sysml.Requirement', label: 'Brakes' });
  assert.deepEqual(add(M16, null).commands[0].element.parent, undefined);
  assert.equal(add(PKG, ['reg']).commands[0].element.parent, 'reg');
  assert.equal(add(PKG, ['blk']).commands[0].element.parent, 'eb', 'the frame\'s package');
  assert.equal(add(PKG, null, '').commands[0].element.label, undefined);
  const m = apply(M16, add(M16, ['range']).commands);
  assert.ok(layout(m, V).edges.some(e => e.id === 'range->requirement1')); assert.deepEqual(T.validate(m).map(p => p.rule), ['requirement-text']);
  for (const t of ['sysml.Block', 'sysml.TestCase', 'uml.Package', 'uml.Comment']) assert.equal(T.edits.add(M16, M16.views[0], { type: t }, 'x', null), null, t);
});

test('connect: Containment re-owns; a relationship breaking §6.3\'s errors is refused in the rule\'s words; a copy takes its supplier\'s text in one transaction', () => {
  const v = M16.views[0], c = (from, to, type) => T.edits.connect(M16, v, from, to, null, { type, label: type });
  assert.deepEqual(c('capacity', 'range', 'containment'), [{ op: 'reparent', id: 'capacity', parent: 'range' }]);
  assert.deepEqual(c('availability', 'pk', 'containment'), { error: 'Containment runs from a requirement to the requirement or package that holds it' });
  assert.deepEqual(c('spec', 'cut-off', 'containment'), { error: 'Assistance cut-off is inside Cargo bike specification: it cannot hold it' });
  assert.deepEqual(c('battery', 'range', 'containment'), { error: 'Containment runs from a requirement to the requirement or package that holds it' });
  assert.deepEqual(c('dock', 'docking', 'sysml.Satisfy'), [{ op: 'add', element: { id: 'satisfy1', type: 'sysml.Satisfy', from: 'dock', to: 'docking' }, view: V }]);
  assert.deepEqual(c('battery', 'dock', 'sysml.Satisfy'), { error: 'satisfy-ends: a satisfy runs to a requirement' });
  assert.deepEqual(c('battery', 'range', 'sysml.DeriveReqt'), { error: 'derive-ends: a deriveReqt runs from a requirement to a requirement' });
  assert.deepEqual(c('range-ride', 'battery', 'sysml.Verify'), { error: 'verify-ends: a verify runs to a requirement' });
  assert.deepEqual(c('battery', 'legal-speed', 'sysml.Copy'), { error: 'copy-ends: a copy runs from a requirement to a requirement' });
  const cp = c('availability', 'range', 'sysml.Copy');
  assert.deepEqual(cp, [{ op: 'add', element: { id: 'copy1', type: 'sysml.Copy', from: 'availability', to: 'range' }, view: V }, { op: 'set', id: 'availability', path: 'props.text', value: 'A full charge shall give at least 60 km of assisted riding with a full 40 kg payload.' }]);
  assert.deepEqual(T.validate(apply(M16, cp)), [], 'copy-text holds by construction');
  // audit 10: a requirement in a copy already keeps its text: a copy that would change it is refused
  assert.deepEqual(c('legal-speed', 'availability', 'sysml.Copy'), { error: 'copy-text: requirement "Maximum assisted speed" is copied by requirement "Assistance cut-off", whose text it keeps: a copy\'s client has its supplier\'s text' });
  assert.deepEqual(c('cut-off', 'availability', 'sysml.Copy'), { error: 'copy-text: requirement "Assistance cut-off" copies requirement "Maximum assisted speed", whose text it keeps: a copy\'s client has its supplier\'s text' });
  assert.equal(c('availability', 'legal-speed', 'sysml.Copy')[0].op, 'add', 'a second copy of the same text: allowed');
  assert.deepEqual(T.validate(apply(M16, c('battery', 'dock', 'sysml.Trace'))).map(p => p.rule), ['trace-ends'], 'a warning is not refused');
  assert.equal(c('why-500', 'range', 'uml.CommentLink'), null, 'the canvas\'s');
  assert.equal(apply(M16, c('capacity', 'range', 'containment')).nodes.find(n => n.id === 'capacity').parent, 'range');
});

test('F2: "EB-1.2 Range" sets a requirement\'s id and name together; plain text, or another element, the canvas\'s; on a frame that is no element, the view\'s title', () => {
  const v = M16.views[0];
  assert.deepEqual(T.edits.rename(M16, v, 'range', 'EB-1.4 Full range'), [{ op: 'set', id: 'range', path: 'label', value: 'Full range' }, { op: 'set', id: 'range', path: 'props.reqId', value: 'EB-1.4' }]);
  for (const [id, t] of [['range', 'Full range'], ['range', 'EB-1.4'], ['battery', 'B-2 Battery pack'], ['range', 'v2']]) assert.equal(T.edits.rename(M16, v, id, t), null, `${id} ${t}`);
  assert.deepEqual(T.edits.rename(M16, v, 'requirements->frame', 'All of it'), [{ op: 'set', view: V, path: 'title', value: 'All of it' }]);
  assert.equal(apply(M16, T.edits.rename(M16, v, 'requirements->frame', 'All of it')).views[0].title, 'All of it');
  assert.equal(layout(apply(M16, T.edits.rename(M16, v, 'requirements->frame', 'All of it')), V).families[0].title, 'req [Model] Cargo e-bike: requirements [All of it]');
});

test('the PDF\'s tables (§13): a requirement\'s id, text whole, risk, verify method and relations; a test case\'s; each word; a line\'s keyword', () => {
  const m = structuredClone(M16); Object.assign(find(m, 'range').props, { risk: 'high', verifyMethod: 'test' });
  assert.deepEqual(T.rows(m, m.views[0], 'range'), ['id: EB-1.2', 'text: A full charge shall give at least 60 km of assisted riding with a full 40 kg payload.', 'risk: high', 'verify method: test',
    'contained in Cargo bike specification', 'derives Battery capacity', 'traced to Full day of deliveries', 'verified by Laden range ride on the test circuit']);
  assert.deepEqual(T.rows(M16, V, 'range-ride'), ['verifies Delivery range']);
  assert.deepEqual(T.rows(M16, V, 'controller'), ['satisfies Assistance cut-off']);
  assert.equal(T.rows(M16, V, 'why-500'), null);
  assert.deepEqual(['spec', 'range-ride', 'dock', 'why-500', 'nowhere', 'capacity-from-range'].map(id => T.word(M16, id)), ['Requirement', 'Test case', 'Block', null, null, null]);
  assert.deepEqual(M16.edges.map(e => T.text(M16, V, e.id)), ['«deriveReqt»', '«refine»', '«trace»', '«copy»', '«satisfy»', '«satisfy»', '«satisfy»', '«verify»', '«verify»', null]);
});

test('save and reopen (DoD 6): a 30-step session undoes and redoes to byte-identical models, and reopening its saved JSON midway ends where the session does', () => {
  const v = M16.views[0], steps = [];
  for (let i = 0; i < 5; i++) steps.push(
    T.edits.add(M16, v, { type: 'sysml.Requirement' }, `Need ${i}`, { sel: ['range'] }).commands.map(c => ({ ...c, element: { ...c.element, id: `n${i}` } })),
    T.edits.rename(M16, v, 'range', `EB-9.${i} Range ${i}`),
    [{ op: 'set', id: `n${i}`, path: 'props.text', value: `The bike shall do thing ${i}.` }],
    [{ op: 'add', element: L(`s${i}`, 'Satisfy', 'battery', `n${i}`), view: V }],
    [[{ op: 'reparent', id: `n${i}`, parent: 'spec' }], [{ op: 'set', id: `n${i}`, path: 'props.risk', value: 'low' }], [{ op: 'set', view: V, path: 'direction', value: i % 2 ? 'down' : 'right' }]][i % 3],
    [[{ op: 'hide', id: `n${i}`, view: V }], [{ op: 'delete', id: `s${i}` }], [{ op: 'reparent', id: `n${i}`, parent: null }]][i % 3]);
  assert.equal(steps.length, 30);
  const h = history(M16), seen = [JSON.stringify(h.model)];
  for (const s of steps) { h.push(apply(h.model, s)); seen.push(JSON.stringify(h.model)); assert.deepEqual(validate(h.model).filter(p => p.level === 'error'), [], `step ${seen.length - 1}`); }
  for (let i = 29; i >= 0; i--) assert.equal(JSON.stringify(h.undo()), seen[i], `undo to ${i}`);
  for (let i = 1; i <= 30; i++) assert.equal(JSON.stringify(h.redo()), seen[i], `redo to ${i}`);
  const reopened = steps.slice(15).reduce((m, s) => apply(m, s), JSON.parse(seen[15]));
  assert.equal(JSON.stringify(reopened), seen[30]);
  const memos = {}; let session; for (let i = 1; i <= 30; i++) session = unid(mapContext(JSON.parse(seen[i]), { memos }).buildView(V).markup);
  assert.equal(session, unid(mapContext(reopened).buildView(V).markup)); assert.equal(describe(reopened, V), describe(JSON.parse(seen[30]), V));
  assert.ok(memos[V].runs > 1);
});

test('P1 (S18): on 50 requirements and 60 relationships, a full layout under 1 s; a text edited, a satisfy added and a containment line deleted, each laid out and drawn (CPU, best of seven) (timed)', () => {
  const nodes = [], edges = [];
  for (let i = 0; i < 50; i++) nodes.push(R(`r${i}`, `Requirement ${i}`, i % 5 ? `r${i - 1 - (i % 5 > 2 ? 1 : 0)}` : null, `R-${i}`, `The system shall meet need number ${i} in full, every day of the year.`));
  for (let i = 0; i < 6; i++) nodes.push({ id: `b${i}`, type: 'sysml.Block', label: `Block ${i}` }, { id: `t${i}`, type: 'sysml.TestCase', label: `Test ${i}` });
  for (let i = 0; i < 20; i++) edges.push(L(`s${i}`, 'Satisfy', `b${i % 6}`, `r${(i * 7) % 50}`), L(`v${i}`, 'Verify', `t${i % 6}`, `r${(i * 11 + 3) % 50}`));
  for (let i = 0; i < 20; i++) edges.push(L(`d${i}`, i % 2 ? 'Trace' : 'DeriveReqt', `r${(i * 5 + 1) % 50}`, `r${(i * 5 + 13) % 50}`));
  const M = { schemaVersion: 2, title: 'stress', nodes, edges, views: [{ id: 'all', diagram: 'sysml.requirement', nodeIds: nodes.map(n => n.id) }] };
  assert.equal(nodes.filter(n => n.type === 'sysml.Requirement').length, 50); assert.equal(edges.length, 60); assert.deepEqual(validate(M).filter(p => p.level === 'error'), []);
  const timed = f => { const c = process.cpuUsage(); f(); const u = process.cpuUsage(c); return (u.user + u.system) / 1000; };
  const memos = {}, draw = m => mapContext(m, { memos }).buildView('all');
  draw(M);
  const runs = [0, 1, 2, 3, 4, 5, 6].map(k => ({ full: timed(() => mapContext(M).buildView('all')),
    text: timed(() => draw(apply(M, [{ op: 'set', id: 'r12', path: 'props.text', value: 'The system shall '.repeat(4 + k) }]))),
    satisfy: timed(() => draw(apply(M, [{ op: 'add', element: L(`sx${k}`, 'Satisfy', 'b0', `r${k + 20}`), view: 'all' }]))),
    unown: timed(() => draw(apply(M, T.edits.remove(M, M.views[0], [`r${5 * k}->r${5 * k + 1}`], false).commands))) }));
  const best = k => Math.min(...runs.map(r => r[k]));
  assert.ok(best('full') < 1000, `full layout ${best('full')} ms`);
  for (const k of ['text', 'satisfy', 'unown']) assert.ok(best(k) < 1000, `${k} ${best(k)} ms`);
  console.log(`# P1 target 100 ms: a text edited ${best('text')} ms, a satisfy added ${best('satisfy')} ms, a containment line deleted ${best('unown')} ms; full layout ${best('full')} ms`);
});

test('audit 1: requirement-typing leaves a property typed by a value type that shares a requirement\'s name', () => {
  const m = { schemaVersion: 2, nodes: [N('speed', 'sysml.ValueType', 'Speed'),
    N('bike', 'sysml.Block', 'Bike', { members: [{ id: 'bike.top', type: 'sysml.ValueProperty', label: 'top', props: { valueType: 'Speed' } }, { id: 'bike.goal', type: 'sysml.ValueProperty', label: 'goal', props: { valueType: 'Fast' } }] }),
    R('rq', 'Speed', null, 'R1', 'The bike shall reach 25 km/h'), R('rq2', 'Fast', null, 'R2', 'It is fast')],
  edges: [], views: [{ id: 'req', diagram: 'sysml.requirement', nodeIds: ['rq', 'rq2'] }] };
  assert.deepEqual(validate(m).filter(p => p.rule === 'requirement-typing').map(p => p.ids), [['bike.goal', 'rq2']], 'only the name a requirement alone holds');
});

test('audit 3: packages nested 3,000 deep lay out (the ranking and the core\'s boxes walk with their own stacks)', () => {
  const nodes = Array.from({ length: 3000 }, (_, i) => N('p' + i, 'uml.Package', 'P' + i, i ? { parent: 'p' + (i - 1) } : {})).concat(R('r', 'R', 'p2999', '1', 't'));
  const m = { schemaVersion: 2, title: 'T', nodes, edges: [], views: [{ id: 'v', diagram: 'sysml.requirement', nodeIds: nodes.map(n => n.id) }] };
  assert.equal(layout(m, 'v').nodes.length, 1);
});

test('audit 4: a frame whose id holds $ keeps it in its title\'s data-o (no replacement pattern)', () => {
  const m = { schemaVersion: 2, title: 'T', nodes: [{ id: "pk$'", type: 'uml.Package', label: 'Pk' }, R('r1', 'R1', "pk$'", '1', 'x')], edges: [],
    views: [{ id: 'v', diagram: 'sysml.requirement', subject: "pk$'", nodeIds: ['r1'] }] };
  assert.match(svgOf(layout(m, 'v')), /<text class="family-title" data-t="ft" data-o="pk\$&#39;" /);
});

test('audit 15: F2 on a relationship line takes its «keyword» off, so the keyword is not drawn twice', () => {
  assert.deepEqual(T.edits.rename(M16, M16.views[0], 'capacity-from-range', '«deriveReqt» battery'), [{ op: 'set', id: 'capacity-from-range', path: 'label', value: 'battery' }]);
});

test('audit 23: a view\'s own line (view.edges object) is checked, described, given rows and text as a model one, at its own path', () => {
  const at = (m, id) => validate(m).filter(p => (p.ids || []).includes(id)).map(p => [p.rule, p.path]);
  const both = line => { const m = structuredClone(M16); m.edges.push(line); const own = structuredClone(M16); own.views[0].edges = [...M16.edges.map(e => e.id), structuredClone(line)]; return [m, own, `edges[${M16.edges.length}]`, `views[0].edges[${M16.edges.length}]`]; };
  // a derive between two blocks: derive-ends; a derive closing a cycle: derive-cycle; a copy with another text: copy-text
  for (const line of [L('own-derive', 'DeriveReqt', 'battery', 'controller'), L('own-cycle', 'DeriveReqt', 'range', 'capacity'), L('own-copy', 'Copy', 'range', 'availability')]) {
    const [m, own, k, j] = both(line), want = at(m, line.id);
    assert.ok(want.length, `${line.id}: the model line is said`);
    assert.deepEqual(at(own, line.id), want.map(([r, p]) => [r, p.replace(k, j)]), `${line.id}: the own line alike, at its own path`);
  }
  // an own satisfy: in describe(), the rows and the line's text, as a model one
  const sat = L('own-sat', 'Satisfy', 'battery', 'assist'), [m, own] = both(sat), v = own.views[0];
  assert.equal(describe(own, V), describe(m, V));
  assert.ok(describe(own, V).includes('Block Battery; satisfies Battery capacity; satisfies Pedal assistance.'));
  assert.deepEqual(T.rows(own, v, 'battery'), T.rows(m, m.views[0], 'battery'));
  assert.deepEqual(T.rows(own, v, 'assist'), T.rows(m, m.views[0], 'assist'));
  assert.equal(T.text(own, v, 'own-sat'), T.text(m, m.views[0], 'own-sat'));
  // both views in the model (audit 24: with v left out, the own line was nowhere and this could not fail)
  assert.ok(!describe({ ...own, views: [v, { ...v, id: 'other', edges: undefined }] }, 'other').includes('satisfies Pedal assistance'), 'another view: its own line is not that view\'s');
});

test('audit 24: Shift + Delete on a requirement the view alone holds keeps what it contains, and Delete on their containment line cuts it, as for the model\'s', () => {
  for (const own of [false, true]) {
    const P = { id: 'p', type: 'sysml.Requirement', label: 'Range', props: { reqId: 'R1', text: 'go far' } }, C = { id: 'c', type: 'sysml.Requirement', label: 'Battery', parent: 'p', props: { reqId: 'R1.1', text: 'big' } };
    const m = { schemaVersion: 2, root: 'v', nodes: own ? [] : [P, C], edges: [], views: [{ id: 'v', diagram: 'sysml.requirement', nodeIds: ['p', 'c'], ...(own ? { nodes: [P, C] } : {}) }] }, v = m.views[0];
    assert.ok(layout(m, 'v').edges.some(e => e.id === 'p->c'), `${own ? 'own' : 'model'}: the containment line is drawn`);
    const del = T.edits.remove(m, v, ['p'], true), left = apply(m, del.commands), all = x => [...x.nodes, ...(x.views[0].nodes || [])];
    assert.deepEqual(all(left).map(x => [x.id, x.parent ?? null]), [['c', null]], `${own ? 'own' : 'model'}: Shift + Delete keeps the sub-requirement`);
    const cut = T.edits.remove(m, v, ['p->c'], false);
    assert.deepEqual(cut.commands, [{ op: 'reparent', id: 'c', parent: null }], `${own ? 'own' : 'model'}: Delete on the line cuts it`);
    assert.deepEqual(all(apply(m, cut.commands)).map(x => [x.id, x.parent ?? null]), [['p', null], ['c', null]]);
  }
});

// audit 27: a break the author put in a requirement's text (\n, \r\n, \r, U+2028) was drawn as a space: rqWrap split on
// white space only; it breaks the row there, as flowWrap does, each part wrapped at 224 px
test('audit 27: a line break in a requirement\'s text breaks its row there', () => {
  for (const br of ['\n', '\r\n', '\r', ' ']) assert.deepEqual(rqWrap(`text = "Assist.${br}Stop at 25."`), ['text = "Assist.', 'Stop at 25."'], JSON.stringify(br));
  const m = { schemaVersion: 2, nodes: [R('n', 'Assist', null, 'N-1', 'Assist.\nStop at 25.')], edges: [], views: [{ id: V, diagram: 'sysml.requirement', nodeIds: ['n'] }] };
  assert.deepEqual(layout(m, V).byId.n.compartments.find(c => c.name === 'requirement').members.map(r => r.label), ['id = "N-1"', 'text = "Assist.', 'Stop at 25."']);
  const long = rqWrap(`text = "${'word '.repeat(60).trim()}\nend"`); assert.equal(long.at(-1), 'end"', 'each part wrapped on its own');
});

test('audit 28: what is drawn on a requirement relationship after its keyword (its label, its «stereotypes») is in its accessible name and in describe()', () => {
  for (const t of ['sysml.DeriveReqt', 'sysml.Satisfy', 'sysml.Verify', 'sysml.Refine', 'sysml.Trace', 'sysml.Copy']) {
    const m = { schemaVersion: 2, nodes: [{ id: 'a', type: 'sysml.Requirement', label: 'A', props: { reqId: '1', text: 't' } }, { id: 'b', type: 'sysml.Requirement', label: 'B', props: { reqId: '2', text: 't' } }],
      edges: [{ id: 'd', type: t, from: 'a', to: 'b', label: 'because of law X', props: { stereotypes: ['legal'] } }], views: [{ id: 'v', diagram: 'sysml.requirement', nodeIds: ['a', 'b'] }] };
    const e = layout(m, 'v').edges.find(x => x.id === 'd');
    assert.ok(e.label.endsWith('«legal» because of law X'), e.label);
    assert.ok(e.aria.endsWith(': «legal» because of law X'), e.aria);
    const said = describe(m, 'v').split('\n');
    assert.ok(said.some(l => l.startsWith('Requirement A') && l.includes('(«legal» because of law X)')), said.join(' | '));
    assert.ok(said.some(l => l.startsWith('Requirement B') && l.includes('(«legal» because of law X)')), said.join(' | '));
    // with nothing drawn after the keyword, nothing is added
    const bare = structuredClone(m); delete bare.edges[0].label; delete bare.edges[0].props;
    assert.doesNotMatch(layout(bare, 'v').edges[0].aria, /:/);
  }
});

// audit 52: Shift + Delete of a requirement keeps what it holds whichever view makes it: another view's own requirement under it
// goes to its nearest owner left too, counted, where apply()'s delete would take it
test('audit 52: Shift + Delete of a requirement keeps another view\'s own requirement under it, moved to the owner', () => {
  const R = (id, parent) => ({ id, type: 'sysml.Requirement', label: id, ...(parent ? { parent } : {}), props: { reqId: id.toUpperCase(), text: 'shall ' + id } });
  const m = { schemaVersion: 2, nodes: [R('top'), R('mid', 'top'), R('kid', 'mid')], edges: [],
    views: [{ id: 'v1', diagram: 'sysml.requirement', nodeIds: ['top', 'mid', 'kid'] }, { id: 'v2', diagram: 'sysml.requirement', nodeIds: ['top', 'mid', 'own'], nodes: [R('own', 'mid')] }] };
  for (const vid of ['v1', 'v2']) { const v = m.views.find(x => x.id === vid), r = diagramOf(v).edits.remove(m, v, ['mid'], true), n = apply(m, r.commands);
    assert.equal(r.say, '2 elements kept, moved to the owner', vid);
    assert.deepEqual(n.views[1].nodes.map(x => [x.id, x.parent]), [['own', 'top']], vid);
    assert.equal(n.nodes.find(x => x.id === 'kid').parent, 'top', vid); }
});

test('audit 55: 150 sub-requirements of one requirement, with and without a derive chain through them, lay out in about linear time (before: 7 s and 20 s; the containment lines into the parent\'s side, too many for its tracks, each fell to the last resort, whose search over a grid of every line before it visited all of it; each line marked that grid cell by cell; and the column order counted crossings pair by pair) (timed)', () => {
  const mk = chain => { const nodes = [{ id: 'r', type: 'sysml.Requirement', label: 'R', props: { reqId: 'R', text: 'x' } }], edges = [];
    for (let i = 0; i < 150; i++) { nodes.push({ id: 'q' + i, type: 'sysml.Requirement', label: 'Req ' + i, parent: 'r', props: { reqId: 'R' + i, text: 'text ' + i } });
      if (chain && i) edges.push({ id: 'd' + i, type: 'sysml.DeriveReqt', from: 'q' + i, to: 'q' + (i - 1) }); }
    return { schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'sysml.requirement', nodeIds: nodes.map(x => x.id) }] }; };
  for (const [chain, cap] of [[false, 4000], [true, 6000]]) { const t = performance.now(), g = layout(mk(chain), 'v'), ms = performance.now() - t;
    assert.ok(ms < cap, `${chain ? 'with' : 'without'} a derive chain: ${Math.round(ms)} ms`);
    assert.equal(g.edges.filter(e => e.pts && e.pts.length >= 2).length, chain ? 299 : 150, 'every line drawn'); }
});

test('audit 58: a requirement text with no spaces (Chinese, a long URL) wraps at 224 px between two characters, nothing lost', () => {
  for (const t of ['为书店开业准备第一批五百种图书并与两家批发商谈好退货条款和付款期限', 'https://example.com/specs/ebike/range/requirements/EB-1/acceptance-criteria/v2']) {
    const rows = rqWrap(`text = "${t}"`);
    assert.ok(rows.length > 1 && rows.every(r => textW(r, 11) <= 224), JSON.stringify(rows));
    assert.equal(rows.join('').replace(/ /g, ''), `text="${t}"`, 'nothing lost');
  }
  const m = { schemaVersion: 2, nodes: [{ id: 'q', type: 'sysml.Requirement', label: '续航', props: { reqId: 'EB-1', text: '为书店开业准备第一批五百种图书并与两家批发商谈好退货条款和付款期限' } }], views: [{ id: 'v', diagram: 'sysml.requirement', nodeIds: ['q'] }] };
  assert.ok(layout(m, 'v').byId.q.compartments[0].members.length > 2, 'the text takes more than one row');
});

// audit 59: in the gallery's requirement view (a copy pinned in tests/fixtures/), Alt + Down twice on Payment gateway (as src/canvas/edit.js pins it, from the
// drawn cell, a down view's axes swapped, a cell another card is pinned to stepped over) stretched the Payments package over
// the Checkout walk-through: rqGeo placed pins by the frame's cells with only a row bump, and pinsClear's tries found no clean cell
test('a pin in a package of the requirement gallery keeps its box off other cards (audit 59)', () => {
  const g = JSON.parse(readFileSync(new URL('fixtures/sysml-requirement.json', import.meta.url))), vid = 'requirements', v = g.views.find(x => x.id === vid);
  const bad = () => check(g, vid).map(p => p.message).filter(s => /lies over|overlap/.test(s));
  for (const [id, d0, n] of [['gateway', [0, 1], 2], ['card-data', [0, 1], 2], ['gateway-api', [1, 0], 2]]) { const keep = structuredClone(v.layout);
    for (let s = 0; s < n; s++) { const h = layout(g, vid), x = h.byId[id], d = h.down ? [d0[1], d0[0]] : d0, L = v.layout || {};
      const onPin = (c, r) => Object.entries(L).some(([k, p]) => k !== id && Array.isArray(p) && p[0] === c && Math.abs(p[1] - r) < 1);
      let c = x.col + d[0], r = x.row + d[1]; for (let i = 0; onPin(c, r) && i < 64; i++) { c += d[0]; r += d[1]; }
      v.layout = { ...L, [id]: [c, r] }; assert.deepEqual(bad(), [], `${id} step ${s + 1}: ${JSON.stringify(v.layout)}`); }
    v.layout = keep; }
});

// audit 61: one pin of Range (Alt + Down on the canvas) in a copy of the gallery model left the «deriveReqt» label no room: pinsClear
// weighs a label not drawn as check() does, past what the view says with no pin
test('audit 61: one pin of a requirement leaves every label drawn', () => {
  const g = JSON.parse(readFileSync(new URL('fixtures/integration.json', import.meta.url))), vid = 'requirements';
  for (const [id, q] of [['range', [2, 3.5]], ['capacity', [1, 3.5]], ['range-ride', [1, 4.5]]]) { const m = apply(g, [{ op: 'set', view: vid, path: ['layout', id], value: q }]);
    assert.deepEqual(check(m, vid).map(p => p.message).filter(x => !/ cross$/.test(x)), [], `${id} ${JSON.stringify(q)}`); }
});

// audit 73: laid out down, a «satisfy» that no strict spot took was put on the first relaxed spot, across another satisfy's last
// run; the reroute round a label could not move that line, its end being behind the label. A late label now takes the first
// relaxed spot clear of every other line when there is one (src/layout/layered.js placeLabel)
test('audit 73: a requirement view laid out down puts no relationship label on another relationship\'s line', () => {
  const Rq = (id, parent) => R(id, 'Requirement ' + id, parent, id.toUpperCase(), 'The system shall ' + id + '.');
  const nodes = [Rq('k0'), Rq('k0a', 'k0'), Rq('k1'), Rq('k1a', 'k1'), Rq('k2'), Rq('k2a', 'k2'), Rq('k3'),
    { id: 'b0', type: 'sysml.Block', label: 'Block b0' }, { id: 't0', type: 'sysml.TestCase', label: 'Test t0' }, { id: 't1', type: 'sysml.TestCase', label: 'Test t1' }];
  const edges = [L('s0', 'Satisfy', 'b0', 'k0'), L('v1', 'Verify', 't1', 'k0'), L('s2', 'Satisfy', 'b0', 'k0a'), L('v3', 'Verify', 't0', 'k0a'), L('s4', 'Satisfy', 'b0', 'k1'),
    L('v5', 'Verify', 't0', 'k1'), L('s6', 'Satisfy', 'b0', 'k1a'), L('v7', 'Verify', 't0', 'k2'), L('s8', 'Satisfy', 'b0', 'k3'), L('v9', 'Verify', 't1', 'k3')];
  const m = { schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'sysml.requirement', direction: 'down', nodeIds: nodes.map(n => n.id) }] };
  assert.deepEqual(check(m, 'v').filter(p => !/ cross$/.test(p.message)).map(p => p.message), []);
  // and a seeded sweep of ordinary views (a parent with two to four children, some nested; blocks satisfy, test cases verify,
  // derives between siblings), right and down: no finding but crossings
  let seed = 2; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>>0) / 2 ** 32, ri = n => Math.floor(rnd() * n), pick = a => a[ri(a.length)], left = [];
  for (let it = 0; it < 120; it++) {
    const ns = [Rq('top')], es = [], kids = [];
    for (let i = 0, nk = 2 + ri(3); i < nk; i++) { ns.push(Rq('k' + i, 'top')); kids.push('k' + i); if (rnd() < .5) { ns.push(Rq('k' + i + 'a', 'k' + i)); kids.push('k' + i + 'a'); } }
    const bs = ['b0', 'b1'].slice(0, 1 + ri(2)), ts = ['t0', 't1'].slice(0, 1 + ri(2)); bs.forEach(b => ns.push({ id: b, type: 'sysml.Block', label: 'Block ' + b })); ts.forEach(t => ns.push({ id: t, type: 'sysml.TestCase', label: 'Test ' + t }));
    let n = 0; for (const k of kids) { if (rnd() < .6) es.push(L('s' + n++, 'Satisfy', pick(bs), k)); if (rnd() < .6) es.push(L('v' + n++, 'Verify', pick(ts), k)); }
    for (let i = 0, nd = ri(3); i < nd; i++) { const a = pick(kids), b = pick(kids); if (a !== b && !a.startsWith(b) && !b.startsWith(a)) es.push(L('d' + n++, 'DeriveReqt', a, b)); }
    const mm = { schemaVersion: 2, nodes: ns, edges: es, views: [{ id: 'v', diagram: 'sysml.requirement', nodeIds: ns.map(x => x.id) }] };
    if (validate(mm).some(p => p.level === 'error')) continue;
    for (const direction of ['right', 'down']) { mm.views[0].direction = direction; left.push(...check(mm, 'v').filter(p => / lies on edge /.test(p.message)).map(p => `${it} ${direction}: ${p.message}`)); }
  }
  assert.deepEqual(left, []);
});

// audit 71: laid out right, the type page's walkthrough -> checkout-pages line ran across the payments package, which holds
// neither of its ends, and check() said nothing: the requirement view takes layered.js's box pass (shutBoxes 2)
test('audit 71: a requirement view routes no line through a package that holds neither of its ends, right and down', () => {
  const g0 = JSON.parse(readFileSync(new URL('fixtures/sysml-requirement.json', import.meta.url)));
  for (const direction of ['right', 'down']) {
    const m = structuredClone(g0); m.views.find(v => v.id === V).direction = direction;
    const g = layout(m, V), F = g.families, byF = new Map(F.map(f => [f.id, f]));
    const ups = id => { const s = new Set([id]); for (const f of F) if ((f.nodeIds || []).includes(id)) for (let x = f; x; x = byF.get(x.parent)) s.add(x.id); for (let x = byF.get(id); x; x = byF.get(x.parent)) s.add(x.id); return s; };
    const through = g.edges.flatMap(e => F.filter(f => !ups(e.from).has(f.id) && !ups(e.to).has(f.id) && e.pts.some((p, k) => k && Math.max(p[0], e.pts[k - 1][0]) > f.x + 1 && Math.min(p[0], e.pts[k - 1][0]) < f.x + f.w - 1
      && Math.max(p[1], e.pts[k - 1][1]) > f.y + 1 && Math.min(p[1], e.pts[k - 1][1]) < f.y + f.h - 1)).map(f => `${e.id} in ${f.id}`));
    assert.deepEqual(through, [], direction);
    assert.deepEqual(check(m, V, { throughBoxes: true }).map(p => p.message).filter(s => / which holds neither of its ends$/.test(s)), [], `${direction}: check()`);
  }
});

// audit 79 finding 6: the Owner field, a drop into a box and MCP move_to_box nested a test case or a block in a requirement,
// which the containment gesture refuses and requirement-nested calls an error: the owner hook refuses it in the rule's words
test('audit 79: a test case or block is not moved into a requirement (Owner field, drop, move_to_box): refused in requirement-nested\'s words; every other owner the hook lets through adds no error', async () => {
  const F = JSON.parse(readFileSync(new URL('fixtures/sysml-requirement.json', import.meta.url))), Vw = F.views.find(v => v.id === V);
  const nested = { error: `requirement-nested: ${T.rules['requirement-nested']}` };
  for (const [id, p] of [['walkthrough', 'checkout-pages'], ['gateway', 'checkout'], ['load-test', 'search-speed'], ['storefront', 'ordering']]) assert.deepEqual(T.edits.owner(F, Vw, id, p), nested, `${id} -> ${p}`);
  for (const [id, p] of [['walkthrough', 'payments'], ['gateway', null], ['checkout-pages', 'checkout'], ['why-three', 'checkout'], ['card-data', 'bookshop']]) assert.equal(T.edits.owner(F, Vw, id, p), null, `${id} -> ${p}`);
  // every element to every owner and none: owner() allows null, uml.Package, and (for Requirement/Comment) sysml.Requirement;
  // every requirement-nested or requirement-owner move is refused in its rule's words, and everything owner() lets through adds no error
  const base = new Set(validate(F).map(p => p.message)), byId = new Map(F.nodes.map(n => [n.id, n]));
  const allowedOwner = (x, o) => o == null || byId.get(o).type === 'uml.Package' || ((x.type === 'sysml.Requirement' || x.type === 'uml.Comment') && byId.get(o).type === 'sysml.Requirement');
  for (const x of F.nodes) for (const o of [...F.nodes.map(n => n.id), null]) { if (o === x.id || (x.parent ?? null) === o) continue;
    let after; try { after = apply(F, [{ op: 'reparent', id: x.id, parent: o }]); } catch { continue; } // inside itself: apply() refuses it
    const fresh = validate(after).filter(p => (p.rule === 'requirement-nested' || p.rule === 'requirement-owner') && !base.has(p.message));
    assert.equal(T.edits.owner(F, Vw, x.id, o) === null, allowedOwner(x, o), `${x.id} -> ${o}`);
    if (fresh.length > 0) assert.ok(T.edits.owner(F, Vw, x.id, o), `${x.id} -> ${o} adds validation error`); }
  // the Owner field and a drop into the requirement's box, through the page's editor
  await import('../src/typed/edit.js');
  const { typedEditor } = await import('../src/canvas/edit.js');
  const ed = () => { const got = [], status = [];
    const I = typedEditor({ root: { addEventListener() {} }, stage: { addEventListener() {} }, can: () => true, say() {}, status: s => status.push(s), emit: c => got.push(...c), view: () => V, model: () => F,
      picked: () => [], sel: () => null, geo: () => ({ byId: {}, nodes: [], edges: [], families: [] }), cam: () => null, focus() {}, touch() {} });
    return { I, got, status }; };
  const d = ed(); assert.equal(d.I.drop({ id: 'walkthrough', x: 0, y: 0, w: 100, h: 40, col: 0, row: 0 }, { x: 50, y: 20, col: 0, row: 0 }, 'checkout-pages', null), false);
  assert.deepEqual(d.got, []); assert.deepEqual(d.status, [nested.error]);
  const f = ed(); f.I.owner('gateway', 'checkout'); assert.deepEqual(f.got, []); assert.deepEqual(f.status, [nested.error]);
  const ok = ed(); ok.I.owner('gateway', 'bookshop'); assert.deepEqual(ok.got.filter(c => c.op === 'reparent'), [{ op: 'reparent', id: 'gateway', parent: 'bookshop' }]);
  // MCP move_to_box (umlimator_edit.mjs, the page's editor)
  const { spawnSync } = await import('node:child_process');
  const mcp = steps => JSON.parse(spawnSync(process.execPath, [new URL('../umlimator_edit.mjs', import.meta.url).pathname], { input: JSON.stringify({ model: F, steps }), encoding: 'utf8' }).stdout);
  assert.equal(mcp([{ tool: 'move_to_box', view: V, id: 'walkthrough', box: 'checkout-pages' }]).error, `move_to_box: ${nested.error}`);
  assert.deepEqual(mcp([{ tool: 'move_to_box', view: V, id: 'checkout-pages', box: 'checkout' }]).commands, [{ op: 'reparent', id: 'checkout-pages', parent: 'checkout' }]);
});

// audit 81 finding 5: the Owner field's path, a drop into a box and MCP move_to_box moved a requirement into a block or a test
// case, which the containment gesture refuses and requirement-owner warns of: the owner hook refuses it in the rule's words
test('audit 81: a requirement is not moved into a block or a test case (Owner field, drop, move_to_box): refused in requirement-owner\'s words; into a requirement or a package it is moved', async () => {
  const F = JSON.parse(readFileSync(new URL('fixtures/sysml-requirement.json', import.meta.url))), Vw = F.views.find(v => v.id === V);
  const owned = { error: `requirement-owner: ${T.rules['requirement-owner']}` };
  assert.equal(owned.error, 'requirement-owner: a requirement\'s owner is a requirement or a package');
  for (const [id, p] of [['ordering', 'storefront'], ['search-speed', 'load-test'], ['card-data', 'gateway'], ['parcel', 'warehouse'], ['checkout-pages', 'walkthrough']]) {
    assert.deepEqual(T.edits.owner(F, Vw, id, p), owned, `${id} -> ${p}`);
    // what validate() would say of it, had it been moved
    assert.ok(validate(apply(F, [{ op: 'reparent', id, parent: p }])).some(x => x.rule === 'requirement-owner' && x.ids[0] === id), `${id} -> ${p}: warned`); }
  for (const [id, p] of [['ordering', 'payments'], ['parcel', 'checkout'], ['card-data', null], ['search-speed', 'bookshop'], ['why-three', 'ordering'], ['why-three', 'payments']]) assert.equal(T.edits.owner(F, Vw, id, p), null, `${id} -> ${p}`);
  assert.deepEqual(T.edits.owner(F, Vw, 'why-three', 'storefront'), { error: 'comment "Each extra page loses about one shopper in ten" cannot be owned by block "Storefront": its owner is a requirement or a package' });
  // a drop into the block's box and the Owner field, through the page's editor
  await import('../src/typed/edit.js');
  const { typedEditor } = await import('../src/canvas/edit.js');
  const ed = () => { const got = [], status = [];
    const I = typedEditor({ root: { addEventListener() {} }, stage: { addEventListener() {} }, can: () => true, say() {}, status: s => status.push(s), emit: c => got.push(...c), view: () => V, model: () => F,
      picked: () => [], sel: () => null, geo: () => ({ byId: {}, nodes: [], edges: [], families: [] }), cam: () => null, focus() {}, touch() {} });
    return { I, got, status }; };
  const d = ed(); assert.equal(d.I.drop({ id: 'ordering', x: 0, y: 0, w: 100, h: 40, col: 0, row: 0 }, { x: 50, y: 20, col: 0, row: 0 }, 'storefront', null), false);
  assert.deepEqual(d.got, []); assert.deepEqual(d.status, [owned.error]);
  const f = ed(); f.I.owner('parcel', 'warehouse'); assert.deepEqual(f.got, []); assert.deepEqual(f.status, [owned.error]);
  const ok = ed(); ok.I.owner('parcel', 'payments'); assert.deepEqual(ok.got.filter(c => c.op === 'reparent'), [{ op: 'reparent', id: 'parcel', parent: 'payments' }]);
  // MCP move_to_box (umlimator_edit.mjs)
  const { spawnSync } = await import('node:child_process');
  const mcp = (model, steps) => JSON.parse(spawnSync(process.execPath, [new URL('../umlimator_edit.mjs', import.meta.url).pathname], { input: JSON.stringify({ model, steps }), encoding: 'utf8' }).stdout);
  assert.equal(mcp(F, [{ tool: 'move_to_box', view: V, id: 'ordering', box: 'storefront' }]).error, `move_to_box: ${owned.error}`);
  assert.deepEqual(mcp(F, [{ tool: 'move_to_box', view: V, id: 'parcel', box: 'payments' }]).commands, [{ op: 'reparent', id: 'parcel', parent: 'payments' }]);
  assert.equal(mcp(F, [{ tool: 'move_to_box', view: V, id: 'gateway-api', box: 'gateway' }]).error, `move_to_box: ${owned.error}`);
});

test('audit 83 [17]: rqDescribe and PDF tables handle nested requirements, non-requirement parents, multi-edges, and self-loops consistently', () => {
  const m = {
    schemaVersion: 2,
    title: 'Req edge cases',
    nodes: [
      R('top', 'Top', null, 'R-0', 'Top text'),
      R('sub', 'Sub', 'top', 'R-1', 'Sub text'),
      { id: 'blk', type: 'sysml.Block', label: 'Blk' },
      R('orphan', 'Orphan', 'blk', 'R-2', 'Under block'),
    ],
    edges: [
      { id: 'd1', type: 'sysml.DeriveReqt', from: 'sub', to: 'top', label: 'law X', props: { stereotypes: ['norm'] } },
      { id: 'd2', type: 'sysml.DeriveReqt', from: 'sub', to: 'sub', label: 'self' },
      { id: 's1', type: 'sysml.Satisfy', from: 'blk', to: 'orphan' },
    ],
    views: [{ id: 'v', title: 'V', diagram: 'sysml.requirement', nodeIds: ['top', 'sub', 'blk', 'orphan'] }],
  };
  const out = describe(m, 'v').split('\n');
  assert.deepEqual(out, [
    'V: a requirement diagram (req [Model] Req edge cases [V]) of 4 elements and 4 lines.',
    'Requirement Top, R-0: Top text; contains Sub; derives Sub («norm» law X).',
    'Requirement Sub, R-1: Sub text; contained in Top; derived from Top («norm» law X); derives Sub (self); derived from Sub (self).',
    'Block Blk; satisfies Orphan.',
    'Requirement Orphan, R-2: Under block; satisfied by Blk.',
  ]);
  const ctx = mapContext(m), [cards, lines] = tablesOf(ctx, ctx.V.v, ctx.buildGeo('v'));
  assert.equal(cards.rows.length, 4);
  assert.equal(lines.rows.length, 3);
  assert.deepEqual(T.rows(m, m.views[0], 'sub'), [
    'id: R-1', 'text: Sub text', 'contained in Top', 'derived from Top («norm» law X)', 'derives Sub (self)', 'derived from Sub (self)',
  ]);
  assert.deepEqual(T.rows(m, m.views[0], 'blk'), ['satisfies Orphan']);
});

test('audit 83 [17]: requirement describe() and tablesOf() scale <= 8x for 4x requirements under 1 MiB (timed)', () => {
  const mkReq = (n, withEdges = true) => ({
    schemaVersion: 2,
    id: 'm',
    title: 'Requirements',
    nodes: Array.from({ length: n }, (_, i) => ({
      id: `r${i}`,
      type: 'sysml.Requirement',
      label: `Req ${i}`,
      ...(i && i % 4 === 0 ? { parent: `r${i - 1}` } : {}),
      props: { reqId: `R-${i}`, text: `Requirement text ${i}` },
    })),
    edges: withEdges
      ? Array.from({ length: n - 1 }, (_, i) => ({ id: `e${i}`, type: 'sysml.DeriveReqt', from: `r${i}`, to: `r${i + 1}`, ...(i % 10 === 0 ? { label: 'note' } : {}) }))
      : [],
    views: [{ id: 'v', title: 'Requirements', diagram: 'sysml.requirement', nodeIds: Array.from({ length: n }, (_, i) => `r${i}`) }],
  });
  const interleavedBest = (mkQ, mkF, fn) => {
    const q = mkQ(), f = mkF();
    fn(q); fn(f);
    let bq = Infinity, bf = Infinity, outF;
    for (let i = 0; i < 4; i++) {
      let t = performance.now(); outF = fn(f); bf = Math.min(bf, performance.now() - t);
      t = performance.now(); fn(q); bq = Math.min(bq, performance.now() - t);
    }
    return [bq, bf, bf / Math.max(bq, 0.5), outF];
  };
  for (const [label, q, f, withEdges] of [
    ['REQ describe with edges 500->2000', 500, 2000, true],
    ['REQ describe with edges 1000->4000', 1000, 4000, true],
    ['REQ describe 0 edges 1000->4000', 1000, 4000, false],
  ]) {
    const [bq, bf, ratio, outF] = interleavedBest(() => mkReq(q, withEdges), () => mkReq(f, withEdges), m => describe(m, 'v'));
    assert.equal(outF.split('\n').length, f + 1);
    assert.ok(ratio <= 8, `${label}: ${bq.toFixed(2)}ms -> ${bf.toFixed(2)}ms (${ratio.toFixed(2)}x)`);
  }
  const runTables = m => { const ctx = mapContext(m), v = ctx.V.v; return tablesOf(ctx, v, { nodes: v.nodeIds.map((id, i) => ({ id, label: m.nodes[i].label })), edges: ctx.viewEdges(v) }); };
  const [tq, tf, tRatio, tOut] = interleavedBest(() => mkReq(500, true), () => mkReq(2000, true), runTables);
  assert.equal(tOut[0].rows.length, 2000);
  assert.ok(tRatio <= 8, `REQ tablesOf 500->2000: ${tq.toFixed(2)}ms -> ${tf.toFixed(2)}ms (${tRatio.toFixed(2)}x)`);
});

const runEditCliReq = (model, steps) => JSON.parse(execFileSync('node', [fileURLToPath(new URL('../umlimator_edit.mjs', import.meta.url))], {
  input: JSON.stringify({ model, steps }), encoding: 'utf8',
}));

test('audit 87 [16]: rqRemove handles mixed containment-edge and element/edge selections in both fromModel modes', () => {
  const mk = () => ({
    schemaVersion: 2,
    nodes: [
      { id: 'spec', type: 'sysml.Requirement', label: 'Spec', props: { reqId: 'R-1', text: 'Parent' } },
      { id: 'assist', type: 'sysml.Requirement', label: 'Assist', parent: 'spec', props: { reqId: 'R-1.1', text: 'Child' } },
      { id: 'cutoff', type: 'sysml.Requirement', label: 'Cutoff', parent: 'assist', props: { reqId: 'R-1.2', text: 'Grandchild' } },
      { id: 'range', type: 'sysml.Requirement', label: 'Range', props: { reqId: 'R-2', text: 'Other' } },
    ],
    edges: [{ id: 'd1', type: 'sysml.DeriveReqt', from: 'range', to: 'assist' }],
    views: [{ id: 'v', diagram: 'sysml.requirement', nodeIds: ['spec', 'assist', 'cutoff', 'range'] }],
  });

  // 1. Mixed containment cut + model requirement on Delete (fromModel=false)
  const m1 = mk(), v1 = m1.views[0];
  const rMixHide = T.edits.remove(m1, v1, ['spec->assist', 'range'], false);
  assert.deepEqual(rMixHide, {
    commands: [{ op: 'reparent', id: 'assist', parent: null }, { op: 'hide', id: 'range', view: 'v' }],
    say: 'Assist is no longer contained in Spec; hid Range',
  });
  const cliHide = runEditCliReq(m1, [{ tool: 'remove', view: 'v', ids: ['spec->assist', 'range'], from_model: false }]);
  assert.equal(cliHide.error, undefined, cliHide.error);
  assert.equal(cliHide.model.nodes.find(n => n.id === 'assist').parent, undefined);
  assert.deepEqual(cliHide.model.views[0].nodeIds, ['spec', 'assist', 'cutoff']);

  // Canvas typedEditor also applies both commands cleanly without throwing in apply()
  let emitted = null;
  const ed = typedEditor({
    root: { addEventListener() {} }, stage: { addEventListener() {} }, can: () => true, say() {}, status() {},
    emit: c => { emitted = c; }, view: () => 'v', model: () => m1, picked: () => [], sel: () => null,
    geo: () => layout(m1, 'v'), cam: () => null, focus() {}, touch() {},
  });
  ed.remove(false, ['spec->assist', 'range']);
  assert.deepEqual(emitted, rMixHide.commands);

  // 2. Mixed containment cut + unhidable model edge (no view.edges list) on fromModel=false skips hide on d1 cleanly
  const rMixEdge = T.edits.remove(m1, v1, ['spec->assist', 'd1'], false);
  assert.deepEqual(rMixEdge.commands, [{ op: 'reparent', id: 'assist', parent: null }]);
  assert.match(rMixEdge.say, /Assist is no longer contained in Spec; this view shows every line/);
  const cliEdge = runEditCliReq(m1, [{ tool: 'remove', view: 'v', ids: ['spec->assist', 'd1'], from_model: false }]);
  assert.equal(cliEdge.error, undefined, cliEdge.error);
  assert.equal(cliEdge.model.nodes.find(n => n.id === 'assist').parent, undefined);

  // 3. Mixed containment cut + view.subject skips hiding subject and reports kept notice
  const mSubj = mk();
  mSubj.views[0].subject = 'spec';
  const rSubj = T.edits.remove(mSubj, mSubj.views[0], ['spec->assist', 'spec'], false);
  assert.deepEqual(rSubj.commands, [{ op: 'reparent', id: 'assist', parent: null }]);
  assert.match(rSubj.say, /Assist is no longer contained in Spec; kept Spec, the view's subject/);

  // 4. Mixed containment cut + view-owned node & edge on fromModel=false
  const mOwn = mk();
  mOwn.views[0].edges = ['d1', { id: 've', type: 'sysml.Trace', from: 'range', to: 'vn' }];
  mOwn.views[0].nodes = [{ id: 'vn', type: 'sysml.Requirement', label: 'OwnReq', props: { reqId: 'O-1', text: 'Own' } }];
  mOwn.views[0].nodeIds.push('vn');
  const rOwn = T.edits.remove(mOwn, mOwn.views[0], ['spec->assist', 'vn', 've'], false);
  assert.deepEqual(rOwn.commands, [{ op: 'delete', id: 've' }, { op: 'reparent', id: 'assist', parent: null }, { op: 'delete', id: 'vn' }]);
  assert.match(rOwn.say, /Assist is no longer contained in Spec; deleted OwnReq, ve/);
  assert.equal(apply(mOwn, rOwn.commands).views[0].nodes.length, 0);

  // 5. Mixed containment cut + sibling deletion on fromModel=true includes deleted item in say
  const rDelRange = T.edits.remove(m1, v1, ['spec->assist', 'range'], true);
  assert.deepEqual(rDelRange.commands, [{ op: 'reparent', id: 'assist', parent: null }, { op: 'delete', id: 'range' }]);
  assert.equal(rDelRange.say, 'Assist is no longer contained in Spec; deleted Range');

  // 6. Both spec->assist and assist selected on fromModel=true skips redundant reparent on assist and keeps cutoff
  const rDelAssist = T.edits.remove(m1, v1, ['spec->assist', 'assist'], true);
  assert.deepEqual(rDelAssist.commands, [{ op: 'reparent', id: 'cutoff', parent: 'spec' }, { op: 'delete', id: 'assist' }]);
  assert.match(rDelAssist.say, /1 element kept, moved to the owner; deleted Assist/);
  assert.equal(apply(m1, rDelAssist.commands).nodes.find(n => n.id === 'cutoff').parent, 'spec');
});

test('audit 88 [14]: Delete (fromModel=false) on a view-owned requirement or package preserves and reparents its children', () => {
  const mkOwn = () => ({
    schemaVersion: 2,
    title: 'OwnDelete',
    nodes: [
      { id: 'r_gp', type: 'sysml.Requirement', label: 'GP', props: { reqId: 'R-0', text: 'GP text' } },
      { id: 'm1', type: 'sysml.Requirement', label: 'ModelParent', props: { reqId: 'R-M', text: 'M text' } },
    ],
    edges: [],
    views: [{
      id: 'v1',
      diagram: 'sysml.requirement',
      title: 'Own',
      nodeIds: ['r_gp', 'm1', 'r1', 'r_child', 'c_child'],
      nodes: [
        { id: 'r1', type: 'sysml.Requirement', label: 'OwnParent', parent: 'r_gp', props: { reqId: 'R-1', text: 'Parent text' } },
        { id: 'r_child', type: 'sysml.Requirement', label: 'OwnChild', parent: 'r1', props: { reqId: 'R-1.1', text: 'Child text' } },
        { id: 'c_child', type: 'uml.Comment', label: 'OwnNote', parent: 'r1' },
      ],
      edges: [],
    }],
  });

  // 1. Direct rqRemove, typedEditor, and CLI remove on view-owned sysml.Requirement holding child req & comment
  const m1 = mkOwn(), v1 = m1.views[0];
  const rReq = T.edits.remove(m1, v1, ['r1'], false);
  assert.deepEqual(rReq, {
    commands: [
      { op: 'reparent', id: 'r_child', parent: 'r_gp' },
      { op: 'reparent', id: 'c_child', parent: 'r_gp' },
      { op: 'delete', id: 'r1' },
    ],
    say: '2 elements kept, moved to the owner',
  });
  const afterReq = apply(m1, rReq.commands);
  assert.deepEqual(validate(afterReq), []);
  assert.deepEqual(afterReq.views[0].nodes.map(n => [n.id, n.parent]), [['r_child', 'r_gp'], ['c_child', 'r_gp']]);

  // Also works when passed view id string instead of view object
  assert.deepEqual(T.edits.remove(m1, 'v1', ['r1'], false), rReq);

  const edCmds = [], edStatus = [];
  const ed = typedEditor({
    root: { addEventListener() {} }, stage: { addEventListener() {} }, can: () => true,
    say() {}, status: s => edStatus.push(s), emit: c => edCmds.push(...c),
    view: () => 'v1', model: () => m1, picked: () => [], sel: () => null,
    geo: () => layout(m1, 'v1'), cam: () => null, focus() {}, touch() {},
  });
  ed.remove(false, ['r1']);
  assert.deepEqual(edCmds, rReq.commands);
  assert.deepEqual(edStatus, ['2 elements kept, moved to the owner']);

  const cliReq = runEditCliReq(m1, [{ tool: 'remove', view: 'v1', ids: ['r1'], from_model: false }]);
  assert.equal(cliReq.error, undefined, cliReq.error);
  assert.deepEqual(cliReq.model.views[0].nodes.map(n => [n.id, n.parent]), [['r_child', 'r_gp'], ['c_child', 'r_gp']]);

  // 2. View-owned uml.Package holding Requirement, Block, TestCase, nested Package, and Comment
  const mPkg = {
    schemaVersion: 2,
    title: 'OwnPkg',
    nodes: [{ id: 'p_gp', type: 'uml.Package', label: 'PkgGP' }],
    edges: [],
    views: [{
      id: 'v1',
      diagram: 'sysml.requirement',
      nodeIds: ['p_gp', 'p_own', 'k_req', 'k_blk', 'k_tc', 'k_pkg', 'k_cmt'],
      nodes: [
        { id: 'p_own', type: 'uml.Package', label: 'OwnPkg', parent: 'p_gp' },
        { id: 'k_req', type: 'sysml.Requirement', label: 'KReq', parent: 'p_own', props: { reqId: 'K-1', text: 'Keep me' } },
        { id: 'k_blk', type: 'sysml.Block', label: 'KBlk', parent: 'p_own' },
        { id: 'k_tc', type: 'sysml.TestCase', label: 'KTc', parent: 'p_own' },
        { id: 'k_pkg', type: 'uml.Package', label: 'KPkg', parent: 'p_own' },
        { id: 'k_cmt', type: 'uml.Comment', label: 'KCmt', parent: 'p_own' },
      ],
      edges: [],
    }],
  };
  const rPkg = T.edits.remove(mPkg, mPkg.views[0], ['p_own'], false);
  assert.equal(rPkg.say, '5 elements kept, moved to the owner');
  const afterPkg = apply(mPkg, rPkg.commands);
  assert.deepEqual(validate(afterPkg), []);
  assert.deepEqual(afterPkg.views[0].nodes.map(n => [n.id, n.parent]), [
    ['k_req', 'p_gp'], ['k_blk', 'p_gp'], ['k_tc', 'p_gp'], ['k_pkg', 'p_gp'], ['k_cmt', 'p_gp'],
  ]);

  // 3. Top-level view-owned requirement (no parent) and leaf view-owned requirement (0 children)
  const mTop = {
    schemaVersion: 2,
    title: 'TopOwn',
    nodes: [],
    edges: [],
    views: [{
      id: 'v1',
      diagram: 'sysml.requirement',
      nodeIds: ['r_top', 'r_sub', 'r_leaf'],
      nodes: [
        { id: 'r_top', type: 'sysml.Requirement', label: 'Top', props: { reqId: 'T-1', text: 'Top' } },
        { id: 'r_sub', type: 'sysml.Requirement', label: 'Sub', parent: 'r_top', props: { reqId: 'T-2', text: 'Sub' } },
        { id: 'r_leaf', type: 'sysml.Requirement', label: 'Leaf', props: { reqId: 'T-3', text: 'Leaf' } },
      ],
    }],
  };
  const afterTop = apply(mTop, T.edits.remove(mTop, mTop.views[0], ['r_top'], false).commands);
  assert.deepEqual(afterTop.views[0].nodes.map(n => [n.id, n.parent ?? null]), [['r_sub', null], ['r_leaf', null]]);
  assert.deepEqual(T.edits.remove(mTop, mTop.views[0], ['r_leaf'], false), { commands: [{ op: 'delete', id: 'r_leaf' }], say: null });

  // 4. Mixed selection [modelParent, viewOwnedChildHolder] on Delete (fromModel=false)
  const mMix = mkOwn();
  mMix.views[0].nodes[0].parent = 'm1';
  const rMix = T.edits.remove(mMix, mMix.views[0], ['m1', 'r1'], false);
  assert.deepEqual(rMix.commands, [
    { op: 'reparent', id: 'r_child', parent: 'm1' },
    { op: 'reparent', id: 'c_child', parent: 'm1' },
    { op: 'hide', id: 'm1', view: 'v1' },
    { op: 'delete', id: 'r1' },
  ]);
  const afterMix = apply(mMix, rMix.commands);
  assert.deepEqual(validate(afterMix), []);
  assert.deepEqual(afterMix.views[0].nodes.map(n => [n.id, n.parent]), [['r_child', 'm1'], ['c_child', 'm1']]);
  assert.equal(afterMix.views[0].nodeIds.includes('m1'), false);

  // 5. Multi-view safety: view-owned requirement in v1 holding view-owned requirement in v2 lifts cross-view child to model owner
  const mCross = {
    schemaVersion: 2,
    title: 'Cross',
    nodes: [{ id: 'm_gp', type: 'sysml.Requirement', label: 'MGP', props: { reqId: 'M-0', text: 'MGP' } }],
    edges: [],
    views: [
      {
        id: 'v1',
        diagram: 'sysml.requirement',
        nodeIds: ['m_gp', 'r_v1', 'r_v1_gp'],
        nodes: [
          { id: 'r_v1_gp', type: 'sysml.Requirement', label: 'V1GP', parent: 'm_gp', props: { reqId: 'V-0', text: 'V1GP' } },
          { id: 'r_v1', type: 'sysml.Requirement', label: 'V1', parent: 'r_v1_gp', props: { reqId: 'V-1', text: 'V1' } },
        ],
      },
      {
        id: 'v2',
        diagram: 'sysml.requirement',
        nodeIds: ['m_gp', 'r_v2'],
        nodes: [{ id: 'r_v2', type: 'sysml.Requirement', label: 'V2', parent: 'r_v1', props: { reqId: 'V-2', text: 'V2' } }],
      },
    ],
  };
  const rCross = T.edits.remove(mCross, mCross.views[0], ['r_v1'], false);
  const afterCross = apply(mCross, rCross.commands);
  assert.deepEqual(afterCross.views[1].nodes.map(n => [n.id, n.parent]), [['r_v2', 'm_gp']]);
});

test('audit 88 [15]: rqRemove reparents cut containment children past all deleted ancestors', () => {
  const mkChain = () => ({
    schemaVersion: 2,
    title: 'Chain',
    nodes: [
      { id: 'root', type: 'sysml.Requirement', label: 'Root', props: { reqId: 'R-0', text: 'Root' } },
      { id: 'gp', type: 'sysml.Requirement', label: 'GP', parent: 'root', props: { reqId: 'R-1', text: 'GP' } },
      { id: 'spec', type: 'sysml.Requirement', label: 'Spec', parent: 'gp', props: { reqId: 'R-1.1', text: 'Spec' } },
      { id: 'assist', type: 'sysml.Requirement', label: 'Assist', parent: 'spec', props: { reqId: 'R-1.1.1', text: 'Assist' } },
      { id: 'cutoff', type: 'sysml.Requirement', label: 'Cutoff', parent: 'assist', props: { reqId: 'R-1.1.1.1', text: 'Cutoff' } },
    ],
    edges: [],
    views: [{ id: 'v', diagram: 'sysml.requirement', nodeIds: ['root', 'gp', 'spec', 'assist', 'cutoff'] }],
  });

  // 1. Cut spec->assist while deleting both spec and gp (fromModel=true)
  const m1 = mkChain(), v1 = m1.views[0];
  const r1 = T.edits.remove(m1, v1, ['spec->assist', 'spec', 'gp'], true);
  assert.deepEqual(r1, {
    commands: [
      { op: 'reparent', id: 'assist', parent: 'root' },
      { op: 'delete', id: 'spec' },
      { op: 'delete', id: 'gp' },
    ],
    say: 'Assist is no longer contained in Spec; deleted Spec, GP',
  });
  const a1 = apply(m1, r1.commands);
  assert.deepEqual(validate(a1), []);
  assert.deepEqual(a1.nodes.map(n => [n.id, n.parent ?? null]), [['root', null], ['assist', 'root'], ['cutoff', 'assist']]);

  // Also test top-level gp (parent: null) via CLI remove and typedEditor Shift+Delete
  const mNull = mkChain();
  mNull.nodes.shift();
  delete mNull.nodes[0].parent;
  mNull.views[0].nodeIds.shift();
  const cliNull = runEditCliReq(mNull, [{ tool: 'remove', view: 'v', ids: ['spec->assist', 'spec', 'gp'], from_model: true }]);
  assert.equal(cliNull.error, undefined, cliNull.error);
  assert.deepEqual(cliNull.model.nodes.map(n => [n.id, n.parent ?? null]), [['assist', null], ['cutoff', 'assist']]);

  const edCmds = [];
  const ed = typedEditor({
    root: { addEventListener() {} }, stage: { addEventListener() {} }, can: () => true,
    say() {}, status() {}, emit: c => edCmds.push(...c),
    view: () => 'v', model: () => mNull, picked: () => [], sel: () => null,
    geo: () => layout(mNull, 'v'), cam: () => null, focus() {}, touch() {},
  });
  ed.remove(true, ['spec->assist', 'spec', 'gp']);
  assert.deepEqual(apply(mNull, edCmds).nodes.map(n => [n.id, n.parent ?? null]), [['assist', null], ['cutoff', 'assist']]);

  // 2. Cut child edge while deleting grandparent (omitting direct parent from selection)
  const m2 = mkChain();
  const r2 = T.edits.remove(m2, m2.views[0], ['assist->cutoff', 'spec'], true);
  assert.deepEqual(r2.commands, [
    { op: 'reparent', id: 'cutoff', parent: 'gp' },
    { op: 'reparent', id: 'assist', parent: 'gp' },
    { op: 'delete', id: 'spec' },
  ]);
  assert.deepEqual(apply(m2, r2.commands).nodes.map(n => [n.id, n.parent ?? null]), [
    ['root', null], ['gp', 'root'], ['assist', 'gp'], ['cutoff', 'gp'],
  ]);

  // 3. Cut spec->assist while deleting only gp (omitting spec from selection)
  const m3 = mkChain();
  const r3 = T.edits.remove(m3, m3.views[0], ['spec->assist', 'gp'], true);
  assert.deepEqual(apply(m3, r3.commands).nodes.map(n => [n.id, n.parent ?? null]), [
    ['root', null], ['spec', 'root'], ['assist', 'root'], ['cutoff', 'assist'],
  ]);

  // 4. Chained cuts alongside ancestor deletions
  const m4 = mkChain();
  const r4 = T.edits.remove(m4, m4.views[0], ['spec->assist', 'assist->cutoff', 'spec', 'gp'], true);
  assert.deepEqual(apply(m4, r4.commands).nodes.map(n => [n.id, n.parent ?? null]), [
    ['root', null], ['assist', 'root'], ['cutoff', 'root'],
  ]);

  // 5. Package-nested ancestor: outerPkg -> innerPkg -> spec -> assist
  const mPkg = {
    schemaVersion: 2,
    title: 'PkgChain',
    nodes: [
      { id: 'outerPkg', type: 'uml.Package', label: 'Outer' },
      { id: 'innerPkg', type: 'uml.Package', label: 'Inner', parent: 'outerPkg' },
      { id: 'spec', type: 'sysml.Requirement', label: 'Spec', parent: 'innerPkg', props: { reqId: 'S-1', text: 'S' } },
      { id: 'assist', type: 'sysml.Requirement', label: 'Assist', parent: 'spec', props: { reqId: 'S-2', text: 'A' } },
    ],
    edges: [],
    views: [{ id: 'v', diagram: 'sysml.requirement', nodeIds: ['outerPkg', 'innerPkg', 'spec', 'assist'] }],
  };
  const aPkg = apply(mPkg, T.edits.remove(mPkg, mPkg.views[0], ['spec->assist', 'spec', 'innerPkg'], true).commands);
  assert.deepEqual(validate(aPkg), []);
  assert.deepEqual(aPkg.nodes.map(n => [n.id, n.parent]), [['outerPkg', undefined], ['assist', 'outerPkg']]);

  // 6. View-owned ancestor chain with fromModel=false
  const mOwn = {
    schemaVersion: 2,
    title: 'OwnChain',
    nodes: [],
    edges: [],
    views: [{
      id: 'v',
      diagram: 'sysml.requirement',
      nodeIds: ['gp', 'spec', 'assist'],
      nodes: [
        { id: 'gp', type: 'sysml.Requirement', label: 'GP', props: { reqId: 'G-1', text: 'GP' } },
        { id: 'spec', type: 'sysml.Requirement', label: 'Spec', parent: 'gp', props: { reqId: 'S-1', text: 'Spec' } },
        { id: 'assist', type: 'sysml.Requirement', label: 'Assist', parent: 'spec', props: { reqId: 'A-1', text: 'Assist' } },
      ],
    }],
  };
  const aOwn = apply(mOwn, T.edits.remove(mOwn, mOwn.views[0], ['spec->assist', 'spec', 'gp'], false).commands);
  assert.deepEqual(validate(aOwn), []);
  assert.deepEqual(aOwn.views[0].nodes.map(n => [n.id, n.parent ?? null]), [['assist', null]]);

  // 7. Cyclic deleted ancestors terminate safely at null without looping
  const mCyc = {
    schemaVersion: 2,
    title: 'Cyc',
    nodes: [
      { id: 'a', type: 'sysml.Requirement', label: 'A', parent: 'b', props: { reqId: '1', text: 'A' } },
      { id: 'b', type: 'sysml.Requirement', label: 'B', parent: 'a', props: { reqId: '2', text: 'B' } },
      { id: 'c', type: 'sysml.Requirement', label: 'C', parent: 'b', props: { reqId: '3', text: 'C' } },
    ],
    edges: [],
    views: [{ id: 'v', diagram: 'sysml.requirement', nodeIds: ['a', 'b', 'c'] }],
  };
  const aCyc = apply(mCyc, T.edits.remove(mCyc, mCyc.views[0], ['b->c', 'a', 'b'], true).commands);
  assert.deepEqual(aCyc.nodes.map(n => [n.id, n.parent ?? null]), [['c', null]]);
});

test('audit 92 [15]: rqRemove() lifts cyclic requirements and packages without self-parenting reparent commands', () => {
  const EDIT = fileURLToPath(new URL('../umlimator_edit.mjs', import.meta.url));
  const runEdit = (model, steps) => JSON.parse(execFileSync(process.execPath, [EDIT], { input: JSON.stringify({ model, steps }), encoding: 'utf8' }));
  const node = (m, id) => m.nodes.find(n => n.id === id);

  // 1) 2-node requirement cycle r1 <-> r2: Shift+Delete r1, Delete r1->r2, Shift+Delete r1->r2
  const m2 = {
    schemaVersion: 2,
    nodes: [R('r1', 'R1', 'r2', '1', 'A'), R('r2', 'R2', 'r1', '2', 'B')],
    edges: [],
    views: [{ id: 'vr', diagram: 'sysml.requirement', nodeIds: ['r1', 'r2'] }],
  };
  const d2 = T.edits.remove(m2, m2.views[0], ['r1'], true);
  assert.deepEqual(d2.commands, [{ op: 'reparent', id: 'r2', parent: null }, { op: 'delete', id: 'r1' }]);
  const a2 = apply(m2, d2.commands);
  assert.deepEqual(a2.nodes.map(n => [n.id, n.parent ?? null]), [['r2', null]]);
  assert.deepEqual(validate(a2), []);

  for (const fm of [false, true]) {
    const c2 = T.edits.remove(m2, m2.views[0], ['r1->r2'], fm);
    assert.deepEqual(c2.commands, [{ op: 'reparent', id: 'r2', parent: null }]);
    const ac2 = apply(m2, c2.commands);
    assert.equal(node(ac2, 'r2').parent, undefined);
    assert.equal(node(ac2, 'r1').parent, 'r2');
    assert.deepEqual(validate(ac2), []);
  }

  // 2) 3-node cycle r1 -> r3 -> r2 -> r1: Shift+Delete r1, Delete r1->r2, and cutting both r1->r2 + r2->r3
  const m3 = {
    schemaVersion: 2,
    nodes: [R('r1', 'R1', 'r3', '1', 'A'), R('r2', 'R2', 'r1', '2', 'B'), R('r3', 'R3', 'r2', '3', 'C')],
    edges: [],
    views: [{ id: 'vr', diagram: 'sysml.requirement', nodeIds: ['r1', 'r2', 'r3'] }],
  };
  const a3del = apply(m3, T.edits.remove(m3, m3.views[0], ['r1'], true).commands);
  assert.deepEqual(a3del.nodes.map(n => [n.id, n.parent ?? null]), [['r2', null], ['r3', 'r2']]);
  assert.deepEqual(validate(a3del), []);

  const a3cut = apply(m3, T.edits.remove(m3, m3.views[0], ['r1->r2'], false).commands);
  assert.deepEqual(a3cut.nodes.map(n => [n.id, n.parent ?? null]), [['r1', 'r3'], ['r2', null], ['r3', 'r2']]);
  assert.deepEqual(validate(a3cut), []);

  const a3cuts = apply(m3, T.edits.remove(m3, m3.views[0], ['r1->r2', 'r2->r3'], false).commands);
  assert.deepEqual(a3cuts.nodes.map(n => [n.id, n.parent ?? null]), [['r1', 'r3'], ['r2', null], ['r3', null]]);
  assert.deepEqual(validate(a3cuts), []);

  // 3) 4-node cycle deleting two ancestors [r1, r4]
  const m4 = {
    schemaVersion: 2,
    nodes: [R('r1', 'R1', 'r4', '1', 'A'), R('r2', 'R2', 'r1', '2', 'B'), R('r3', 'R3', 'r2', '3', 'C'), R('r4', 'R4', 'r3', '4', 'D')],
    edges: [],
    views: [{ id: 'vr', diagram: 'sysml.requirement', nodeIds: ['r1', 'r2', 'r3', 'r4'] }],
  };
  const a4 = apply(m4, T.edits.remove(m4, m4.views[0], ['r1', 'r4'], true).commands);
  assert.deepEqual(a4.nodes.map(n => [n.id, n.parent ?? null]), [['r2', null], ['r3', 'r2']]);
  assert.deepEqual(validate(a4), []);

  // 4) Package <-> Requirement 2-cycle
  const mPkg = {
    schemaVersion: 2,
    nodes: [{ id: 'pk', type: 'uml.Package', label: 'P', parent: 'r1' }, R('r1', 'R1', 'pk', '1', 'A')],
    edges: [],
    views: [{ id: 'vr', diagram: 'sysml.requirement', nodeIds: ['pk', 'r1'] }],
  };
  const aPkg = apply(mPkg, T.edits.remove(mPkg, mPkg.views[0], ['pk'], true).commands);
  assert.deepEqual(aPkg.nodes.map(n => [n.id, n.parent ?? null]), [['r1', null]]);
  assert.deepEqual(validate(aPkg), []);

  // 5) View-own 2-cycle and mixed view-own + model cycle on Delete (fromModel=false)
  const mOwn = {
    schemaVersion: 2,
    nodes: [],
    edges: [],
    views: [{ id: 'vr', diagram: 'sysml.requirement', nodeIds: ['r1', 'r2'], nodes: [R('r1', 'R1', 'r2', '1', 'A'), R('r2', 'R2', 'r1', '2', 'B')] }],
  };
  const aOwn = apply(mOwn, T.edits.remove(mOwn, mOwn.views[0], ['r1'], false).commands);
  assert.deepEqual(aOwn.views[0].nodes.map(n => [n.id, n.parent ?? null]), [['r2', null]]);
  assert.deepEqual(validate(aOwn), []);

  const mMix = {
    schemaVersion: 2,
    nodes: [R('r2', 'R2', 'r1', '2', 'B')],
    edges: [],
    views: [{ id: 'vr', diagram: 'sysml.requirement', nodeIds: ['r1', 'r2'], nodes: [R('r1', 'R1', 'r2', '1', 'A')] }],
  };
  const aMixCut = apply(mMix, T.edits.remove(mMix, mMix.views[0], ['r1->r2'], false).commands);
  assert.equal(node(aMixCut, 'r2').parent, undefined);
  assert.deepEqual(validate(aMixCut), []);
  const aMixDel = apply(mMix, T.edits.remove(mMix, mMix.views[0], ['r1'], false).commands);
  assert.equal(node(aMixDel, 'r2').parent, undefined);
  assert.deepEqual(aMixDel.views[0].nodes, []);
  assert.deepEqual(validate(aMixDel), []);

  // 6) Non-cyclic child r3 hanging off cycle r1 <-> r2: Shift+Delete r1 lifts r2 to null and r3 to r2
  const mTail = {
    schemaVersion: 2,
    nodes: [R('r3', 'R3', 'r1', '3', 'C'), R('r1', 'R1', 'r2', '1', 'A'), R('r2', 'R2', 'r1', '2', 'B')],
    edges: [],
    views: [{ id: 'vr', diagram: 'sysml.requirement', nodeIds: ['r1', 'r2', 'r3'] }],
  };
  const aTail = apply(mTail, T.edits.remove(mTail, mTail.views[0], ['r1'], true).commands);
  assert.deepEqual(aTail.nodes.map(n => [n.id, n.parent ?? null]), [['r3', 'r2'], ['r2', null]]);
  assert.deepEqual(validate(aTail), []);
  const aTailCut = apply(mTail, T.edits.remove(mTail, mTail.views[0], ['r1->r3'], false).commands);
  assert.equal(node(aTailCut, 'r3').parent, 'r2');

  // 7) typedEditor & umlimator_edit.mjs integration
  const got = [];
  let cur = m2;
  const ed = typedEditor({
    root: { addEventListener() {} }, stage: { addEventListener() {} }, can: () => true, say() {}, status() {},
    emit: c => { got.push(...c); cur = apply(cur, c); },
    view: () => 'vr', model: () => cur, picked: () => [{ type: 'edge', ids: ['r1->r2'], view: 'vr' }], sel: () => null,
    geo: () => ({ byId: {}, nodes: [], edges: [], families: [] }), cam: () => null, focus() {}, touch() {},
  });
  ed.remove(false);
  assert.deepEqual(got, [{ op: 'reparent', id: 'r2', parent: null }]);
  assert.deepEqual(validate(cur), []);

  const ed1 = runEdit(m2, [{ tool: 'remove', view: 'vr', ids: ['r1'], from_model: true }]);
  assert.equal(ed1.error, undefined);
  assert.deepEqual(ed1.model.nodes.map(n => [n.id, n.parent ?? null]), [['r2', null]]);
  const ed2 = runEdit(m3, [{ tool: 'remove', view: 'vr', ids: ['r1->r2'], from_model: false }]);
  assert.equal(ed2.error, undefined);
  assert.equal(node(ed2.model, 'r2').parent, undefined);
});

test('audit 94 [13]: RQ_TYPE.owners exposes eligible package and requirement owners for the Properties Owner selector', async () => {
  const lib = await import('../lib/umlimator-all.js');
  assert.equal(typeof T.owners, 'function');
  assert.deepEqual(T.ownerRequired, ['uml.Stereotype', 'uml.MetaclassReference']);

  const m = {
    schemaVersion: 2,
    nodes: [
      { id: 'pkg1', type: 'uml.Package', label: 'Safety' },
      { id: 'pkg2', type: 'uml.Package', label: 'Brakes', parent: 'pkg1' },
      R('r1', 'Stop distance', 'pkg1', 'R-1', 'Stop within 3m'),
      R('r1a', 'Wet stop', 'r1', 'R-1.1', 'Stop within 5m'),
      R('r2', 'Brake torque', null, 'R-2', '40 Nm'),
      { id: 'tc1', type: 'sysml.TestCase', label: 'Brake test', parent: 'pkg1' },
      { id: 'b1', type: 'sysml.Block', label: 'Caliper', parent: 'pkg1' },
      { id: 'c1', type: 'uml.Comment', label: 'Note', parent: 'r1' },
      { id: 'prof', type: 'uml.Profile', label: 'P' },
      { id: 'st', type: 'uml.Stereotype', label: 'ReqExt', parent: 'prof' },
    ],
    edges: [{ id: 'v1', type: 'sysml.Verify', from: 'tc1', to: 'r1' }],
    views: [{ id: 'vr', diagram: 'sysml.requirement', nodeIds: ['pkg1', 'pkg2', 'r1', 'r1a', 'r2', 'tc1', 'b1', 'c1'] }],
  };

  assert.deepEqual(T.owners(m, m.nodes.find(n => n.id === 'r1'), m.views[0]), [
    { id: 'pkg1', label: 'Safety' },
    { id: 'pkg2', label: 'Safety::Brakes' },
    { id: 'r2', label: 'Brake torque' },
  ]);
  assert.deepEqual(T.owners(m, m.nodes.find(n => n.id === 'c1'), m.views[0]), [
    { id: 'pkg1', label: 'Safety' },
    { id: 'pkg2', label: 'Safety::Brakes' },
    { id: 'r1', label: 'Safety::Stop distance' },
    { id: 'r1a', label: 'Safety::Stop distance::Wet stop' },
    { id: 'r2', label: 'Brake torque' },
  ]);
  for (const id of ['tc1', 'b1']) {
    assert.deepEqual(T.owners(m, m.nodes.find(n => n.id === id), m.views[0]), [
      { id: 'pkg1', label: 'Safety' },
      { id: 'pkg2', label: 'Safety::Brakes' },
    ]);
  }
  assert.deepEqual(T.owners(m, m.nodes.find(n => n.id === 'pkg1'), m.views[0]), []);
  assert.deepEqual(T.owners(m, m.nodes.find(n => n.id === 'pkg2'), m.views[0]), [{ id: 'pkg1', label: 'Safety' }]);
  assert.equal(T.owners(m, m.edges[0], m.views[0]), null);
  assert.deepEqual(T.owners(m, m.nodes.find(n => n.id === 'st'), m.views[0]), [{ id: 'prof', label: 'P' }]);

  // Cycle safety in rqOwners
  const mCyc = {
    schemaVersion: 2,
    nodes: [
      { id: 'pa', type: 'uml.Package', label: 'PA', parent: 'pb' },
      { id: 'pb', type: 'uml.Package', label: 'PB', parent: 'pa' },
      R('rx', 'RX', null, 'R-X', 'Text'),
    ],
    edges: [],
    views: [{ id: 'vr', diagram: 'sysml.requirement', nodeIds: ['pa', 'pb', 'rx'] }],
  };
  assert.deepEqual(T.owners(mCyc, mCyc.nodes[2], mCyc.views[0]).map(o => o.id), ['pa', 'pb']);
  assert.deepEqual(T.owners(mCyc, mCyc.nodes[0], mCyc.views[0]), []);

  // Props panel HTML & fixture check
  const renderProps = (mod, viewId, nodeId) => {
    const sections = {};
    const mk = cls => ({ className: cls, hidden: false, _html: '', set innerHTML(v) { this._html = String(v); }, get innerHTML() { return this._html; }, querySelectorAll: () => [], contains: () => false });
    for (const s of ['um-pal', 'um-props', 'um-probs', 'um-els']) sections['.' + s] = mk(s);
    const panel = { className: 'um-editor', setAttribute() {}, addEventListener() {}, remove() {}, querySelector: q => sections[q] || null };
    const prevDoc = globalThis.document;
    globalThis.document = { createElement: () => panel };
    try {
      const root = { addEventListener() {}, removeEventListener() {}, querySelector: () => null, querySelectorAll: () => [], contains: () => false, appendChild() {} };
      const stage = { addEventListener() {}, removeEventListener() {}, querySelector: () => null, querySelectorAll: () => [], parentNode: root };
      const sel = { type: 'node', id: nodeId };
      const ed = typedEditor({
        root, stage, model: () => mod, view: () => viewId, geo: () => ({ nodes: [], edges: [], byId: {} }),
        sel: () => sel, picked: () => [sel], drawn: () => true, can: () => true,
        emit() {}, status() {}, say() {}, nameOf: id => id, focus() {}, touch() {}, nearest: () => null, selectId() {}, editor() {}, rename() {}, svg: () => null,
        cam: () => ({ s: { cx: 0, cy: 0, k: 1 }, size: () => [1000, 800], toWorld: (x, y) => [x, y] }),
      });
      ed.mount();
      ed.paint();
      return sections['.um-props'].innerHTML;
    } finally {
      if (prevDoc === undefined) delete globalThis.document;
      else globalThis.document = prevDoc;
    }
  };
  for (const id of ['r1', 'pkg2', 'tc1', 'b1', 'c1']) {
    const html = renderProps(m, 'vr', id);
    assert.ok(html.includes('data-owner'), `${id} renders Owner <select>`);
  }
  const stHtml = renderProps(m, 'vr', 'st');
  assert.ok(stHtml.includes('data-owner') && !stHtml.includes('<option value="">none</option>'), 'owned stereotype omits none');
  assert.ok(!renderProps(m, 'vr', 'v1').includes('data-owner'), 'edge has no Owner <select>');

  const fix = JSON.parse(readFileSync(new URL('fixtures/sysml-requirement.json', import.meta.url), 'utf8'));
  const fixV = fix.views.find(v => v.diagram === 'sysml.requirement');
  assert.ok(renderProps(fix, fixV.id, fixV.nodeIds[0]).includes('data-owner'), 'typedEditor renders Owner <select> on fixture');
  assert.ok(lib.layout(fix, fixV.id).nodes.length > 0, 'bundle layouts fixture');
});

test('audit 94 [15]: rqRank() buckets links by LCA, handles >64 deep packages, and scales near-linearly (timed)', async () => {
  const { ownersOn } = await import('../src/uml/owners.js');
  const lib = await import('../lib/umlimator-all.js');

  // Functional check: deep >64 nested packages preserve cross-package ranking
  const deepNodes = [];
  for (let i = 0; i < 80; i++) deepNodes.push({ id: `dp${i}`, type: 'uml.Package', label: `DP${i}`, ...(i ? { parent: `dp${i - 1}` } : {}) });
  deepNodes.push(
    R('dr1', 'DR1', 'dp79', 'D-1', 'One'),
    { id: 'otherPkg', type: 'uml.Package', label: 'Other' },
    R('dr2', 'DR2', 'otherPkg', 'D-2', 'Two')
  );
  const deepM = {
    schemaVersion: 2,
    nodes: deepNodes,
    edges: [{ id: 'de1', type: 'sysml.DeriveReqt', from: 'dr2', to: 'dr1' }],
    views: [{ id: 'v', diagram: 'sysml.requirement', nodeIds: deepNodes.map(n => n.id) }],
  };
  const deepPic = ownersOn(deepM, deepM.views[0], { qualify: false });
  const deepFrame = { id: 'v->frame', nodeIds: deepPic.holds(null).filter(id => !deepPic.open.has(id)) };
  const deepBoxes = deepPic.boxes.map(x => ({ ...x, parent: x.parent == null ? deepFrame.id : x.parent }));
  const deepPos = rqRank(deepFrame, deepBoxes, [['dr1', 'dr2']]);
  assert.ok(deepPos.dr1[0] < deepPos.dr2[0], 'link >64 deep orders supplier dr1 before dr2');
  const deepGeo = lib.layout(deepM, 'v');
  assert.ok(deepGeo.byId.dr1.col < deepGeo.byId.dr2.col && deepGeo.byId.dr1.y < deepGeo.byId.dr2.y);

  // Scaling check: flat depth-1 sibling packages (quarter vs full)
  const mkFlat = (b, l) => {
    const m = {
      schemaVersion: 2,
      nodes: [
        ...Array.from({ length: b }, (_, i) => ({ id: `pkg${i}`, type: 'uml.Package', label: `Pkg${i}` })),
        ...Array.from({ length: b }, (_, i) => R(`r${i}`, `R${i}`, `pkg${i}`, `R-${i}`, 'X')),
      ],
      edges: Array.from({ length: l }, (_, i) => ({ id: `d${i}`, type: 'sysml.DeriveReqt', from: `r${(i + 1) % b}`, to: `r${i % b}` })),
      views: [{ id: 'v', diagram: 'sysml.requirement', nodeIds: [...Array.from({ length: b }, (_, i) => `pkg${i}`), ...Array.from({ length: b }, (_, i) => `r${i}`)] }],
    };
    const pic = ownersOn(m, m.views[0], { qualify: false });
    const frame = { id: 'v->frame', nodeIds: pic.holds(null).filter(id => !pic.open.has(id)) };
    const boxes = pic.boxes.map(x => ({ ...x, parent: x.parent == null ? frame.id : x.parent }));
    const links = m.edges.map(e => [e.to, e.from]);
    return { frame, boxes, links };
  };
  const qIn = mkFlat(500, 1000), fIn = mkFlat(2000, 4000);
  for (let w = 0; w < 2; w++) { rqRank(qIn.frame, qIn.boxes, qIn.links); rqRank(fIn.frame, fIn.boxes, fIn.links); }
  let bq = Infinity, bf = Infinity;
  for (let i = 0; i < 4; i++) {
    let t = performance.now(); rqRank(qIn.frame, qIn.boxes, qIn.links); bq = Math.min(bq, performance.now() - t);
    t = performance.now(); rqRank(fIn.frame, fIn.boxes, fIn.links); bf = Math.min(bf, performance.now() - t);
  }
  const ratio = bf / Math.max(bq, 1);
  assert.ok(ratio < 8, `rqRank 4x flat scaling: B=500,L=1000=${bq.toFixed(2)}ms, B=2000,L=4000=${bf.toFixed(2)}ms, ratio=${ratio.toFixed(2)}x`);
});

test('audit 95 [16]: sysml.requirement edits.owner rejects non-package/non-requirement owners, missing/line targets, and cycles, matching owners()', () => {
  const m = {
    schemaVersion: 2,
    nodes: [
      { id: 'pkg', type: 'uml.Package', label: 'Pkg' },
      { id: 'prof', type: 'uml.Profile', label: 'Prof' },
      { id: 'r1', type: 'sysml.Requirement', label: 'Req 1', props: { reqId: 'R1', text: 'T1' } },
      { id: 'r2', type: 'sysml.Requirement', label: 'Req 2', parent: 'r1', props: { reqId: 'R2', text: 'T2' } },
      { id: 'b1', type: 'sysml.Block', label: 'Blk 1' },
      { id: 'tc1', type: 'sysml.TestCase', label: 'TC 1' },
      { id: 'c1', type: 'uml.Comment', label: 'Note 1' },
    ],
    edges: [{ id: 's1', type: 'sysml.Satisfy', from: 'b1', to: 'r1' }],
    views: [
      { id: 'req', diagram: 'sysml.requirement', nodeIds: ['pkg', 'prof', 'r1', 'r2', 'b1', 'tc1', 'c1'] },
      { id: 'req2', diagram: 'sysml.requirement', nodeIds: ['pkg', 'c1', 'b1', 'r1'] },
    ],
  };
  const V0 = m.views[0], V1 = m.views[1];
  // Valid moves accepted (returns null) and match T.owners():
  assert.equal(T.edits.owner(m, V0, 'r1', 'pkg'), null);
  assert.equal(T.edits.owner(m, V0, 'r2', 'pkg'), null);
  assert.equal(T.edits.owner(m, V0, 'b1', 'pkg'), null);
  assert.equal(T.edits.owner(m, V0, 'tc1', 'pkg'), null);
  assert.equal(T.edits.owner(m, V0, 'c1', 'pkg'), null);
  assert.equal(T.edits.owner(m, V0, 'c1', 'r1'), null);
  assert.equal(T.edits.owner(m, V1, 'c1', 'r1'), null);
  assert.equal(T.edits.owner(m, V0, 'r2', null), null);
  assert.deepEqual(T.owners(m, m.nodes.find(n => n.id === 'c1')).map(o => o.id).sort(), ['pkg', 'r1', 'r2']);
  assert.deepEqual(T.owners(m, m.nodes.find(n => n.id === 'b1')).map(o => o.id), ['pkg']);

  // Invalid non-package/non-requirement owners refused, including uml.Profile, missing ID, line ID, and ancestor cycle:
  for (const [id, p] of [
    ['c1', 'b1'], ['c1', 'tc1'], ['c1', 'prof'],
    ['b1', 'tc1'], ['b1', 'c1'], ['b1', 'prof'],
    ['tc1', 'b1'], ['tc1', 'c1'], ['tc1', 'prof'],
    ['pkg', 'b1'], ['pkg', 'c1'], ['pkg', 'prof'],
    ['r1', 'prof'], ['r1', 'missing'], ['b1', 'missing'], ['c1', 'missing'],
    ['c1', 's1'], ['r1', 'r1'], ['r1', 'r2'],
  ]) {
    const res = T.edits.owner(m, V0, id, p);
    assert.ok(res && typeof res.error === 'string' && res.error.length > 0, `${id} -> ${p} should be refused`);
  }
  const c1V1 = T.edits.owner(m, V1, 'c1', 'b1');
  assert.ok(c1V1 && typeof c1V1.error === 'string');

  // End-to-end MCP move_to_box refusal & acceptance on valid owner
  const mcp = steps => JSON.parse(execFileSync(process.execPath, [new URL('../umlimator_edit.mjs', import.meta.url).pathname], { input: JSON.stringify({ model: m, steps }), encoding: 'utf8' }));
  assert.match(mcp([{ tool: 'move_to_box', view: 'req', id: 'c1', box: 'b1' }]).error, /^move_to_box:/);
  assert.match(mcp([{ tool: 'move_to_box', view: 'req', id: 'b1', box: 'tc1' }]).error, /^move_to_box:/);
  assert.deepEqual(mcp([{ tool: 'move_to_box', view: 'req', id: 'c1', box: 'r1' }]).commands, [{ op: 'reparent', id: 'c1', parent: 'r1' }]);
});
