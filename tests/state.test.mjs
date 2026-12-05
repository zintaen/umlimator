// The state machine diagram, uml.state-machine (work package 4.6, notes/stage-4.md §6, §10): the type's definition, its
// shapes (junction, history, terminate, the state with its compartment and decomposition indicator), composite states as
// boxes and their regions stacked with dividers across them, line ends on outlines, accessible names, the reading order,
// the legend, the validators, describe(), the editing hooks (add, rename, member rows, moveTo, the Owner field), a 30-step
// session saved and reopened, and P1's budgets. tests/state-machine.html draws it in a browser and edits it by pointer and
// keyboard. Imports src/ to reach the internals; lib/umlimator-all.js holds the same code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { diagramOf } from '../src/core/registry.js';
import { apply } from '../src/core/apply.js';
import { history } from '../src/core/history.js';
import { SHAPE } from '../src/draw/shapes.js';
import { typedEditor } from '../src/canvas/edit.js';
import '../src/typed/edit.js';
import '../src/map/typed.js';
import { layout, check } from '../src/map/api.js';
import { mapContext } from '../src/map/context.js';
import { validate } from '../src/map/validate.js';
import { describe } from '../src/map/insight.js';
import { svgOf } from '../src/draw/svg.js';
import { tablesOf } from '../src/page/print.js';
import { diff } from '../src/map/diff.js';
import { stActivityRow, stProblems } from '../src/uml/state.js';
import '../src/uml/usecase.js';
import '../src/uml/activity.js';
import '../src/uml/overview.js';
import '../src/uml/communication.js';

const SM = JSON.parse(readFileSync(new URL('../examples/order-states.json', import.meta.url)));
const T = diagramOf({ diagram: 'uml.state-machine' }), V = SM.views[0];
const meets = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inside = (o, f) => o.x >= f.x && o.y >= f.y && o.x + o.w <= f.x + f.w && o.y + o.h <= f.y + f.h;
const withDir = (m, direction) => { const c = structuredClone(m); c.views[0].direction = direction; return c; };
const tr = (id, from, to, props) => ({ id, type: 'uml.Transition', from, to, ...(props ? { props } : {}) });
const node = (m, id) => m.nodes.find(n => n.id === id);
// each line's drawn path's two ends, from the markup (tests/typed-shapes.test.mjs)
const ends = markup => [...markup.matchAll(/<g class="edge-g[^"]*" data-from="([^"]*)" data-to="([^"]*)" data-i="(\d+)">[\s\S]*?<path d="([^"]*)" class="edge/g)]
  .map(([, from, to, i, d]) => { const v = d.match(/-?\d+(\.\d+)?/g).map(Number); return { from, to, i: +i, a: v.slice(0, 2), b: v.slice(-2) }; });
// a point's distance from a node's outline: a circle, a diamond, else its box (a state's corners are 10 px arcs: a point
// on them is within 3 px of the box's border)
const CIRCLES = ['initial', 'final', 'junction', 'history'];
const off = (n, [x, y]) => {
  const cx = n.x + n.w / 2, cy = n.y + n.h / 2;
  if (CIRCLES.includes(n.shape)) return Math.abs(Math.hypot(x - cx, y - cy) - n.w / 2);
  if (n.shape === 'diamond') return Math.abs(Math.abs(x - cx) / (n.w / 2) + Math.abs(y - cy) / (n.h / 2) - 1) * n.w / 2 / Math.SQRT2;
  const dx = Math.max(n.x - x, 0, x - n.x - n.w), dy = Math.max(n.y - y, 0, y - n.y - n.h);
  return dx || dy ? Math.hypot(dx, dy) : Math.min(x - n.x, n.x + n.w - x, y - n.y, n.y + n.h - y); };

test('the definition: uml.state-machine with its palette (kinds and name: false), two lines, §10.3\'s properties and its hooks', () => {
  assert.equal(T.name, 'uml.state-machine');
  assert.deepEqual(T.elements.map(e => e.label), ['State', 'Initial', 'Final state', 'Choice', 'Junction', 'Fork', 'Join', 'Shallow history', 'Deep history', 'Terminate', 'Region', 'Comment']);
  assert.deepEqual(T.elements.filter(e => e.type === 'uml.Pseudostate').map(e => e.props.kind), ['initial', 'choice', 'junction', 'fork', 'join', 'shallowHistory', 'deepHistory', 'terminate']);
  assert.deepEqual(T.elements.filter(e => e.name === false).map(e => e.label), ['Initial', 'Final state', 'Choice', 'Junction', 'Fork', 'Join', 'Shallow history', 'Deep history', 'Terminate', 'Region']);
  assert.deepEqual(T.lines.map(l => l.label), ['Transition', 'Comment link']);
  assert.deepEqual(T.props['uml.State'].map(f => [f.key, f.kind]), [['entry', 'text'], ['do', 'text'], ['exit', 'text'], ['stereotypes', 'list']]);
  assert.deepEqual(T.props['uml.Pseudostate'][0], { key: 'kind', label: 'Kind', kind: 'enum', options: ['initial', 'choice', 'junction', 'fork', 'join', 'shallowHistory', 'deepHistory', 'terminate'] });
  assert.deepEqual(T.props['uml.Transition'].map(f => f.key), ['trigger', 'guard', 'effect', 'stereotypes']);
  for (const k of ['layout', 'validate', 'describe', 'boxes', 'owners']) assert.equal(typeof T[k], 'function', k);
  assert.deepEqual(Object.keys(T.edits).sort(), ['add', 'connect', 'moveTo', 'owner', 'remove', 'rename']); // connect: a comment link (audit 46); owner: the Owner field (audit 77)
  assert.deepEqual(['uml.State', 'uml.Pseudostate', 'uml.FinalState'].map(t => T.member.holds({ type: t })), [true, false, false]);
  assert.equal(Object.keys(T.rules).length, 19); // comment-link (audit 46)
});

test('the shapes: junction, history and terminate; a state\'s compartment, its rows cut by present.rows, hidden by collapsed, and the indicator', () => {
  for (const [k, D] of [['junction', 12], ['history', 24], ['terminate', 20]]) assert.deepEqual(SHAPE[k].size({}), { w: D, h: D }, k);
  // a point slid by inset lies on the circle
  const j = { x: 0, y: 0, w: 24, h: 24 };
  for (const [s, t] of [['L', 5], ['R', 12], ['T', 20], ['B', 3]]) { const d = SHAPE.history.inset(j, s, t), p = s === 'L' ? [d, t] : s === 'R' ? [24 - d, t] : s === 'T' ? [t, d] : [t, 24 - d];
    assert.ok(Math.abs(Math.hypot(p[0] - 12, p[1] - 12) - 12) < 0.01, `${s} ${t}`); }
  assert.match(SHAPE.history.draw({ ...j, id: 'h', deep: true }), />H\*<\/text>/);
  const S = SHAPE.state, plain = S.size({ label: 'Idle' }), rows = S.size({ label: 'Idle', acts: ['entry / a', 'do / b', 'exit / c'] });
  assert.deepEqual(plain, { w: 96, h: 36 });
  assert.equal(rows.h, 2 * 8 + 16 + 8 + 3 * 15);
  assert.equal(S.size({ label: 'Idle', acts: ['entry / a', 'do / b', 'exit / c'], collapsed: ['activities'] }).h, 36, 'collapsed: no compartment');
  assert.equal(S.size({ label: 'Idle', acts: ['entry / a', 'do / b', 'exit / c'], cap: 1 }).h, 2 * 8 + 16 + 8 + 2 * 15, 'one row and "+2 more"');
  assert.match(S.draw({ id: 's', x: 0, y: 0, ...S.size({ label: 'Idle', acts: ['entry / a', 'do / b'], cap: 1 }), label: 'Idle', acts: ['entry / a', 'do / b'], cap: 1 }), /class="c-more"[^>]*>\+1 more</);
  assert.equal(S.size({ label: 'Idle', composite: true }).h, 2 * 8 + 16 + 12, 'the indicator\'s strip');
  assert.match(S.draw({ id: 's', x: 0, y: 0, w: 96, h: 44, label: 'Idle', composite: true }), /class="st-dec"/);
  assert.match(S.frame({ id: 'f', x: 0, y: 0, w: 200, h: 100, title: 'Fulfilling' }), /class="family-box"[^]*rx="10"[^]*class="family-title"[^]*>Fulfilling<[^]*class="st-head"/);
  assert.doesNotMatch(SHAPE.region.frame({ id: 'r', x: 0, y: 0, w: 200, h: 100 }), /st-div|family-title/, 'the first region, unnamed: nothing but its box');
  assert.match(SHAPE.region.frame({ id: 'r', x: 0, y: 0, w: 200, h: 100, label: 'Parcel', div: [0, -16, 200, -16] }), /stroke-dasharray="6 4"[^]*>Parcel</);
});

// the crossings that turning port repair off leaves (notes/stage-4.md §17): pinned
const PINNED = { // a pseudostate is named by its id (audit 5)
  // audit 27: payment-outcome's line into Fulfilling went in at its top, across the whole box and back to its left border from
  // inside; now it keeps out of the box it ends on, into the left border from outside, and crosses prepaid's line there instead
  // audit 36: the payment region grows to hold the retry loop under its header (its top run ran through the header room), and
  // the extra room takes payment-outcome's line into Fulfilling off prepaid's
  // audit 39: payment-outcome's line into Cancelled ran through Fulfilling, which holds neither end; routed again with the box
  // shut to it, it goes round and crosses nothing
  right: [],
  // audit 26: the payment region holds the retry loop and its label (its label no longer on two lines), and one more crossing;
  // audit 39: payment-outcome's line into Cancelled, routed again round Fulfilling, four fewer
  down: ['view order-life: edges payment-outcome→Fulfilling and prepaid→Payment captured cross', 'view order-life: edges Capturing payment→Cancelled and Capturing payment→Payment captured cross',
    // a label that found no spot and was left off with nothing said: drawn now, on a looser spot (audit 6)
    'view order-life: label "cancel requested / refund the payment" lies on edge Capturing payment→Cancelled',
    'view order-life: label "cancel requested / refund the payment" lies on edge Payment captured→ready'],
};
test('order-states.json (example 10) draws: shapes by kind, composites as boxes, regions stacked with dividers across their state, laid out clean right and down', () => {
  assert.deepEqual(validate(SM), []);
  for (const direction of ['right', 'down']) {
    const m = withDir(SM, direction), g = layout(m, 'order-life'), by = g.byId, fam = id => g.families.find(f => f.id === id);
    assert.deepEqual(check(m, 'order-life').map(x => x.message), PINNED[direction], `${direction}: no overlap, no line through a node, only the pinned crossings`);
    for (const p of g.nodes) for (const q of g.nodes) assert.ok(p === q || !meets(p, q), `${direction}: ${p.id} and ${q.id} overlap`);
    assert.deepEqual(['created', 'payment-outcome', 'prepaid', 'ready', 'delivery-history', 'erased', 'delivered', 'placed'].map(id => by[id].shape),
      ['initial', 'diamond', 'bar', 'bar', 'history', 'terminate', 'final', 'state']);
    assert.equal(by.prepaid.w < by.prepaid.h, direction === 'right', `${direction}: the bar lies across the flow`);
    assert.deepEqual(g.families.map(f => [f.id, f.shape]).sort(), [['delivery', 'state'], ['fulfilling', 'state'], ['fulfilling.parcel', 'region'], ['fulfilling.payment', 'region']]);
    const S = fam('fulfilling'), [a, b] = [fam('fulfilling.parcel'), fam('fulfilling.payment')].sort((p, q) => (direction === 'right' ? p.y - q.y : p.x - q.x));
    [a, b].forEach(r => assert.ok(inside(r, S), `${direction}: ${r.id} in its state`));
    // stacked one above the other laid out right, side by side laid out down; stretched across the state; one divider, in the gap
    if (direction === 'right') { assert.ok(b.y >= a.y + a.h); assert.ok(a.x === b.x && a.w === b.w && a.w === S.w - 12, 'stretched across');
      assert.ok(!a.div && b.div[0] === S.x && b.div[2] === S.x + S.w && b.div[1] > a.y + a.h && b.div[1] < b.y, 'the divider across the state, in the gap'); }
    else { assert.ok(b.x >= a.x + a.w); assert.ok(a.y === b.y && a.h === b.h);
      assert.ok(!a.div && b.div[1] === S.y + 24 && b.div[3] === S.y + S.h && b.div[0] > a.x + a.w && b.div[0] < b.x); }
    [['parcel-start', 'picking', 'packed'], ['payment-start', 'capturing', 'captured']].forEach((ids, k) => ids.forEach(id => assert.ok(inside(by[id], [fam('fulfilling.parcel'), fam('fulfilling.payment')][k]), `${direction}: ${id} in its region`)));
    ['delivery-start', 'in-transit', 'out-for-delivery', 'delivery-history'].forEach(id => assert.ok(inside(by[id], fam('delivery')), `${direction}: ${id} in In delivery, its one implicit region`));
    // a bar's lines leave and enter on its long sides
    g.edges.filter(e => e.from === 'prepaid').forEach(e => assert.equal(e.fs, direction === 'right' ? 'R' : 'B'));
    g.edges.filter(e => e.to === 'ready').forEach(e => assert.equal(e.ts, direction === 'right' ? 'L' : 'T'));
    const e = Object.fromEntries(g.edges.map(x => [x.id, x]));
    assert.deepEqual(e['t-capture-retry'].end, { from: 'none', to: 'open' }); assert.equal(e['t-capture-retry'].cut, 280);
    assert.equal(e['t-capture-retry'].label, 'capture failed [attempts < 3] / count the attempt');
    assert.equal(e['t-handed-over'].label, '/ hand the parcel to the carrier');
  }
});

test('every line end is on its shape\'s outline within 1 px (circles, the diamond, a bar, states and composite borders), right and down', () => {
  let slid = 0;
  for (const direction of ['right', 'down']) {
    const { g, markup } = mapContext(withDir(SM, direction)).buildView('order-life'), E = ends(markup);
    assert.equal(E.length, g.edges.length);
    E.forEach(({ from, to, i, a, b }) => [[from, a], [to, b]].forEach(([id, p]) => { const n = g.byId[id] || g.families.find(f => f.id === id), d = n.shape === 'state' || !n.shape ? Math.max(0, off(n, p) - 3) : off(n, p);
      assert.ok(d <= 1, `${direction}: ${g.edges[i].id} ends ${d.toFixed(2)} px off ${id} (${n.shape})`); }));
    slid += E.filter(({ i, a, b }) => String(a) !== String(g.edges[i].pts[0]) || String(b) !== String(g.edges[i].pts.at(-1))).length;
  }
  assert.ok(slid >= 2, `${slid} lines slid onto outlines (a diamond's side away from its vertex)`);
});

test('the layout is not edited after layoutTyped: drawn twice from one memo, the same markup, the memo\'s points the router\'s (§2.4)', () => {
  const memos = {}, unid = s => s.replace(/\bg\d+-/g, 'g-');
  const first = mapContext(SM, { memos }).buildView('order-life'), pts = JSON.stringify(memos['order-life'].g.edges.map(e => e.pts)), fams = JSON.stringify(memos['order-life'].g.families);
  const second = mapContext(SM, { memos }).buildView('order-life');
  assert.equal(memos['order-life'].runs, 1);
  assert.equal(unid(second.markup), unid(first.markup));
  assert.equal(JSON.stringify(memos['order-life'].g.edges.map(e => e.pts)), pts);
  assert.equal(JSON.stringify(memos['order-life'].g.families), fams, 'the regions are stretched on a copy');
  assert.ok(!memos['order-life'].g.families.some(f => f.div), 'no divider in the memo');
});

test('names, reading order and legend (§14): states with their activities, composites and regions, pseudostates in their owner, transitions', () => {
  const g = layout(SM, 'order-life'), s = svgOf(g), fam = id => g.families.find(f => f.id === id);
  assert.equal(g.byId.placed.aria, 'State Placed, entry reserve the books, do poll the payment provider, exit log the payment result, 1 internal transition');
  assert.equal(fam('fulfilling').aria, 'Composite state Fulfilling, 2 regions');
  assert.equal(fam('fulfilling.parcel').aria, 'Region Parcel of Fulfilling, 3 states');
  assert.equal(fam('delivery').aria, 'Composite state In delivery, 4 states');
  assert.equal(g.byId['parcel-start'].aria, 'Initial pseudostate in Parcel');
  assert.equal(g.byId['payment-outcome'].aria, 'Choice'); assert.equal(g.byId.erased.aria, 'Terminate');
  assert.equal(g.byId['delivery-history'].aria, 'Shallow history in In delivery'); assert.equal(g.byId.delivered.aria, 'Final state');
  assert.equal(g.edges.find(e => e.id === 't-capture-retry').aria, 'Transition from Capturing payment to itself: capture failed [attempts < 3] / count the attempt');
  assert.match(s, /role="img" aria-label="Composite state Fulfilling, 2 regions"/);
  assert.match(s, /data-comp="activities"[^]*?>entry \/ reserve the books<\/text>/);
  assert.match(s, /<title>Transition from Capturing payment to itself: capture failed \[attempts &lt; 3\] \/ count the attempt<\/title>/);
  assert.deepEqual(g.order.slice(0, 7), ['created', 'placed', 'payment-outcome', 'prepaid', 'fulfilling', 'fulfilling.parcel', 'parcel-start']);
  assert.deepEqual(g.order.slice(-SM.edges.length), SM.edges.map(e => e.id));
  assert.deepEqual(g.legend.map(l => /<b>([^<]+)<\/b>/.exec(l)[1]), ['Transition', 'Initial', 'Final state', 'Choice', 'Fork or join', 'History', 'Terminate']);
  // a closed composite: its indicator, and its name says so; a pseudostate's label is not drawn but named
  const closed = structuredClone(SM); closed.views[0].nodeIds = closed.views[0].nodeIds.filter(id => !['delivery-start', 'in-transit', 'out-for-delivery', 'delivery-history'].includes(id));
  closed.nodes.find(n => n.id === 'payment-outcome').label = 'Paid?';
  const h = layout(closed, 'order-life');
  assert.equal(h.byId.delivery.aria, 'Composite state In delivery, 4 states, closed'); assert.equal(h.byId.delivery.composite, true);
  assert.match(svgOf(h), /data-id="delivery"[^]*?class="st-dec"/);
  assert.equal(h.byId['payment-outcome'].aria, 'Choice Paid?'); assert.equal(h.byId['payment-outcome'].label, '');
  // a state's rows collapsed by present
  const col = structuredClone(SM); col.views[0].present = { placed: { collapsed: ['activities'] } };
  assert.doesNotMatch(svgOf(layout(col, 'order-life')), /data-id="placed"[^>]*>(?:(?!<\/g><g class="node)[^])*data-comp/);
});

test('describe(): the view in sentences from the top initial pseudostate, in reading order, then each transition', () => {
  const d = describe(SM, 'order-life').split('\n');
  assert.equal(d[0], 'An order\'s life: a state machine diagram of 21 elements and 23 transitions.');
  assert.deepEqual(d.slice(1, 6), ['Initial pseudostate.', 'State Placed, entry reserve the books, do poll the payment provider, exit log the payment result, 1 internal transition.', 'Choice.', 'Fork.', 'Composite state Fulfilling, 2 regions.']);
  assert.equal(d.at(-1), 'Transition from Cancelled to Terminate: after 30 days / erase the shopper\'s details.');
  assert.equal(d.length, 1 + 21 + 2 + 23, 'the elements, the two regions and the transitions');
});

// ---- §10.2: validators, each with a passing and a failing case: [ids, level]
const BREAKS = {
  'transition-ends': m => { m.edges.push(tr('bad', 'placed', 'fulfilling.parcel')); return ['bad', 'fulfilling.parcel']; },
  'owner-kinds': m => { node(m, 'enquiry').parent = 'erased'; return ['enquiry', 'erased']; },
  'initial-one': m => { m.nodes.push({ id: 'x0', type: 'uml.Pseudostate', parent: 'fulfilling.parcel', props: { kind: 'initial' } }); m.edges.push(tr('x0-out', 'x0', 'packed')); return ['parcel-start', 'x0', 'fulfilling.parcel']; },
  'initial-out': m => { m.edges.push(tr('bad', 'packed', 'parcel-start')); return ['parcel-start', 'bad']; },
  'final-out': m => { m.edges.push(tr('bad', 'delivered', 'cancelled')); return ['delivered', 'bad']; },
  'final-kind': m => { node(m, 'delivered').props = { entry: 'wave' }; return ['delivered']; },
  'choice-guards': m => { delete m.edges.find(e => e.id === 't-prepaid').props; return ['payment-outcome', 't-prepaid']; },
  'fork-join': m => { m.edges.push(tr('bad', 'placed', 'prepaid')); return ['prepaid', 't-prepaid', 'bad']; },
  'history-owner': m => { delete node(m, 'delivery-history').parent; return ['delivery-history']; },
  'history-one': m => { m.nodes.push({ id: 'h2', type: 'uml.Pseudostate', parent: 'delivery', props: { kind: 'shallowHistory' } }); return ['delivery-history', 'h2', 'delivery']; },
  'composite-entry': m => { node(m, 'parcel-start').props.kind = 'junction'; m.edges = m.edges.filter(e => e.id !== 't-parcel-start'); m.nodes = m.nodes.filter(n => n.id !== 'parcel-start'); return ['t-authorised', 'fulfilling', 'fulfilling.parcel']; },
  'reserved-trigger': m => { node(m, 'placed').members[0].props.trigger = 'entry'; return ['placed', 'placed.address']; },
  'region-mixed': m => { m.nodes.push({ id: 'loose', type: 'uml.State', label: 'Loose', parent: 'fulfilling' }); return ['fulfilling', 'loose']; },
  'region-cross': m => { m.edges.push(tr('bad', 'picking', 'capturing')); return ['bad', 'fulfilling.parcel', 'fulfilling.payment']; },
  'composite-inner': m => { m.edges.push(tr('bad', 'fulfilling', 'picking')); return ['bad', 'fulfilling', 'picking']; },
  'internal-trigger': m => { delete node(m, 'placed').members[0].props.trigger; return ['placed', 'placed.address']; },
  'pseudo-kind': m => { node(m, 'erased').props.kind = 'stop'; return ['erased']; },
  'label-syntax': m => { m.edges.find(e => e.id === 't-picked').props.trigger = 'all [books'; return ['t-picked']; },
  'comment-link': m => { m.edges.push({ id: 'cl', type: 'uml.CommentLink', from: 'placed', to: 'enquiry' }); return ['cl', 'placed', 'enquiry']; }, // audit 46
};
const WARNS = ['comment-link', 'choice-guards', 'composite-entry', 'region-mixed', 'region-cross', 'composite-inner', 'internal-trigger', 'pseudo-kind', 'label-syntax'];
test('validators: order-states.json (example 10) breaks no rule; each rule fails on a model that breaks it, naming its rule and its elements, at its level', () => {
  assert.deepEqual(T.validate(SM), []);
  assert.deepEqual(Object.keys(BREAKS).sort(), Object.keys(T.rules).sort());
  for (const [rule, broke] of Object.entries(BREAKS)) {
    const m = structuredClone(SM), ids = broke(m), got = T.validate(m);
    assert.deepEqual(got.map(p => p.rule), [rule], `${rule}: ${JSON.stringify(got)}`);
    const [p] = got;
    assert.match(p.message, new RegExp('^' + rule + ': '));
    assert.equal(p.level, WARNS.includes(rule) ? 'warning' : 'error', rule);
    assert.deepEqual([...p.ids].sort(), [...ids].sort(), rule);
    assert.ok(validate(m).some(q => q.rule === rule && q.path === p.path), `${rule}: in validate()`);
  }
  // the levels S21 splits: an initial with no outgoing yet, a fork with one branch, warnings; a fork into one region an error
  const lone = structuredClone(SM); lone.edges = lone.edges.filter(e => e.id !== 't-created');
  assert.deepEqual(T.validate(lone).map(p => [p.rule, p.level]), [['initial-out', 'warning']]);
  const one = structuredClone(SM); one.edges = one.edges.filter(e => e.id !== 't-prepaid-captured');
  assert.deepEqual(T.validate(one).map(p => [p.rule, p.level]), [['fork-join', 'warning']]);
  const same = structuredClone(SM); same.edges.find(e => e.id === 't-prepaid-captured').to = 'packed';
  assert.deepEqual(T.validate(same).map(p => [p.rule, p.level, p.ids]), [['fork-join', 'error', ['prepaid', 'picking', 'packed']]]);
  const guard = structuredClone(SM); guard.edges.find(e => e.id === 't-packed-ready').props = { guard: 'x' };
  assert.deepEqual(T.validate(guard).map(p => [p.rule, p.level]), [['fork-join', 'error']]);
  const elses = structuredClone(SM); elses.edges.find(e => e.id === 't-prepaid').props.guard = 'else';
  assert.deepEqual(T.validate(elses).map(p => [p.rule, p.level]), [['choice-guards', 'warning']]);
  // a local transition (composite to a state it holds) is not drawn, so geo.order and describe() leave it out too (audit 7)
  const inner = structuredClone(SM); BREAKS['composite-inner'](inner);
  assert.ok(!layout(inner, 'order-life').order.includes('bad')); assert.doesNotMatch(describe(inner, 'order-life'), /Fulfilling to Picking/);
  // a state with id "null": its history and one at the top are two owners, not one
  const top = structuredClone(SM); top.nodes.push({ id: 'null', type: 'uml.State', label: 'N' }, { id: 'hn', type: 'uml.Pseudostate', parent: 'null', props: { kind: 'shallowHistory' } }, { id: 'ht', type: 'uml.Pseudostate', props: { kind: 'shallowHistory' } });
  assert.deepEqual(T.validate(top).map(p => p.rule), ['history-owner']);
  // a state owned by its own region (hostile input) still draws
  const loop = structuredClone(SM); node(loop, 'fulfilling').parent = 'fulfilling.parcel';
  assert.ok(layout(loop, 'order-life').nodes.length); assert.match(mapContext(loop).buildView('order-life').markup, /<svg/);
  // a class model is not ours
  assert.deepEqual(T.validate({ nodes: [{ id: 'K', type: 'uml.Class' }], edges: [{ id: 'g', type: 'uml.Generalization', from: 'K', to: 'K' }] }), []);
});

// ---- §10.3: editing
test('F2 on a transition round-trips its parts: one set per part that changed; a text the parser refuses, or a line whose parts do not read back, is { error }', () => {
  const r = (id, t, m = SM) => T.edits.rename(m, V, id, t);
  assert.deepEqual(r('t-capture-retry', 'capture failed [attempts < 3] / count the attempt'), [], 'its own text: nothing changes');
  const c = r('t-capture-retry', 'capture failed [attempts < 5]');
  assert.deepEqual(c, [{ op: 'set', id: 't-capture-retry', path: 'props.guard', value: 'attempts < 5' }, { op: 'set', id: 't-capture-retry', path: 'props.effect', value: undefined }]);
  const m = apply(SM, c), e = m.edges.find(x => x.id === 't-capture-retry');
  assert.deepEqual(e.props, { trigger: 'capture failed', guard: 'attempts < 5' });
  assert.equal(layout(m, 'order-life').edges.find(x => x.id === 't-capture-retry').label, 'capture failed [attempts < 5]');
  assert.deepEqual(r('t-capture-retry', 'evt(a/b) [max(a, b[1]) > 2] / x / y'), ['trigger', 'guard', 'effect'].map((k, i) => ({ op: 'set', id: 't-capture-retry', path: 'props.' + k, value: ['evt(a/b)', 'max(a, b[1]) > 2', 'x / y'][i] })));
  assert.match(r('t-created', 'a [b').error, /is not closed/);
  assert.match(r('t-created', 'a [b] c').error, /after the guard/);
  const bad = structuredClone(SM); bad.edges.find(x => x.id === 't-picked').props.trigger = 'all [books';
  assert.match(r('t-picked', 'all books', bad).error, /properties panel/);
  assert.equal(r('placed', 'Placed again'), null, 'a state: set label, the default');
  // F2 opens the drawn label, «stereotypes» first: they are not read into the trigger
  const st = structuredClone(SM); st.edges.find(x => x.id === 't-capture-retry').props.stereotypes = ['async'];
  const text = layout(st, 'order-life').edges.find(x => x.id === 't-capture-retry').label;
  assert.equal(text, '«async» capture failed [attempts < 3] / count the attempt');
  assert.deepEqual(r('t-capture-retry', text, st), [], 'its own drawn text: nothing changes');
  assert.deepEqual(r('t-capture-retry', '«async» capture lost', st)[0], { op: 'set', id: 't-capture-retry', path: 'props.trigger', value: 'capture lost' });
});

test('member rows: an internal transition by its text, a region as `region <name>`; a row `entry / x` sets the prop (a second replaces the first, said)', () => {
  const M = T.member, it = node(SM, 'placed').members[0];
  assert.equal(M.print(it), 'address changed / update the delivery address');
  assert.equal(M.print({ type: 'uml.Region', label: 'Parcel' }), 'region Parcel');
  assert.deepEqual(M.add('paid [late] / say sorry'), { type: 'uml.InternalTransition', props: { trigger: 'paid', guard: 'late', effect: 'say sorry' } });
  assert.deepEqual(M.add('region Returns'), { type: 'uml.Region', label: 'Returns', props: {} });
  assert.match(M.add('a [b').error, /internal transition is trigger \[guard\] \/ effect/);
  assert.deepEqual(M.edit(it, 'address changed / note it').commands, [{ op: 'set', id: 'placed.address', path: 'props.effect', value: 'note it' }]);
  assert.deepEqual(M.edit({ id: 'fulfilling.parcel', type: 'uml.Region', label: 'Parcel' }, 'region Box').commands, [{ op: 'set', id: 'fulfilling.parcel', path: 'label', value: 'Box' }]);
  // the activity rows, which the panel's New member (and a row edited) hand to stActivityRow first
  assert.deepEqual(stActivityRow(SM, 'cancelled', 'exit / log it'), [{ op: 'set', id: 'cancelled', path: 'props.exit', value: 'log it' }]);
  const again = stActivityRow(SM, 'placed', 'entry / hold the books');
  assert.deepEqual(again, { commands: [{ op: 'set', id: 'placed', path: 'props.entry', value: 'hold the books' }], say: 'entry / hold the books replaces entry / reserve the books' });
  assert.deepEqual(stActivityRow(SM, 'placed', 'do / wait', 'placed.address').commands, [{ op: 'set', id: 'placed', path: 'props.do', value: 'wait' }, { op: 'delete', id: 'placed.address' }], 'an internal transition row rewritten as do / …');
  const m = apply(SM, stActivityRow(SM, 'cancelled', 'exit / log it'));
  assert.equal(node(m, 'cancelled').props.exit, 'log it'); assert.deepEqual(validate(m), []);
  assert.match(layout(m, 'order-life').byId.cancelled.aria, /exit log it/);
  assert.equal(stActivityRow(SM, 'placed', 'paid / thanks'), null, 'any other row: the member hook\'s');
  assert.match(stActivityRow(SM, 'placed', 'entry [x] / y').error, /no guard/);
  assert.match(stActivityRow(SM, 'placed', 'entry').error, /after the \//);
  assert.match(M.add('entry / x').error, /entry activity/, 'without the panel\'s reading: refused, never a reserved trigger');
  assert.equal(stActivityRow(SM, 'fulfilling', 'entry / start', 'fulfilling.parcel'), null, 'a region\'s row: never an activity, so the region and what it holds stay');
  assert.deepEqual(M.add('region changed / log'), { type: 'uml.InternalTransition', props: { trigger: 'region changed', effect: 'log' } }, 'a trigger that starts with region');
});

test('add: a pseudostate with its kind and no name, in the state selected; a region into the selected state, else { error }; anything else the default', () => {
  const add = (e, label, at) => T.edits.add(SM, V, e, label, at), entry = l => T.elements.find(e => e.label === l);
  assert.deepEqual(add(entry('Choice'), ''), [{ op: 'add', element: { id: 'choice1', type: 'uml.Pseudostate', props: { kind: 'choice' } }, view: 'order-life' }]);
  assert.deepEqual(add(entry('Deep history'), '', { sel: ['delivery'] })[0].element, { id: 'deep-history1', type: 'uml.Pseudostate', parent: 'delivery', props: { kind: 'deepHistory' } });
  // audit 14: a state holding substates directly gets a first region for them, the new one beside it, so no region-mixed
  const kids = ['delivery-start', 'in-transit', 'out-for-delivery', 'delivery-history'], rc = add(entry('Region'), 'Returns', { sel: ['delivery'] });
  assert.deepEqual(rc, [{ op: 'add', element: { id: 'delivery.region1', type: 'uml.Region' }, owner: 'delivery' }, ...kids.map(id => ({ op: 'reparent', id, parent: 'delivery.region1' })),
    { op: 'add', element: { id: 'delivery.region2', type: 'uml.Region', label: 'Returns' }, owner: 'delivery' }]);
  assert.deepEqual(validate(apply(SM, rc)).filter(p => p.rule === 'region-mixed'), []);
  assert.deepEqual(add(entry('Region'), '', { sel: ['fulfilling'] }), [{ op: 'add', element: { id: 'fulfilling.region1', type: 'uml.Region' }, owner: 'fulfilling' }], 'a state with regions: one more');
  assert.match(add(entry('Choice'), '', { sel: ['fulfilling'] }).error, /region-mixed.*one of its regions/, 'not directly in a state with regions');
  assert.match(add(entry('Region'), '', { sel: ['created'] }).error, /Select a state/);
  assert.equal(add(entry('State'), 'Idle'), null); assert.equal(add(entry('Final state'), ''), null);
  const m = apply(SM, add(entry('Fork'), ''));
  assert.equal(layout(m, 'order-life').byId.fork1.shape, 'bar');
});

test('a pseudostate\'s kind changed in the panel redraws its shape', () => {
  const memos = {}, draw = m => mapContext(m, { memos }).buildView('order-life');
  assert.match(draw(SM).markup, /data-id="payment-outcome" data-shape="diamond"/);
  for (const [kind, shape] of [['junction', 'junction'], ['deepHistory', 'history'], ['terminate', 'terminate'], ['nonsense', 'junction']]) {
    const m = apply(SM, [{ op: 'set', id: 'payment-outcome', path: 'props.kind', value: kind }]), { g, markup } = draw(m);
    assert.equal(g.byId['payment-outcome'].shape, shape, kind); assert.match(markup, new RegExp(`data-id="payment-outcome" data-shape="${shape}"`)); }
});

test('moveTo: a node dropped into the box of a state with one region goes to that region; anything else the default', () => {
  const m = structuredClone(SM); node(m, 'delivery').members = [{ id: 'delivery.main', type: 'uml.Region' }];
  ['delivery-start', 'in-transit', 'out-for-delivery', 'delivery-history'].forEach(id => { node(m, id).parent = 'delivery.main'; });
  m.views[0].layout = { cancelled: [9, 9] };
  const g = layout(m, 'order-life'), box = g.families.find(f => f.id === 'delivery'), pt = [box.x + box.w / 2, box.y + box.h - 8];
  assert.equal(g.families.filter(f => f.id === 'delivery.main').length, 0, 'a lone region is no box');
  assert.deepEqual(T.edits.moveTo(m, m.views[0], 'cancelled', { pt, geo: g }), [{ op: 'reparent', id: 'cancelled', parent: 'delivery.main' }, { op: 'set', view: 'order-life', path: ['layout', 'cancelled'], value: undefined }]);
  assert.equal(T.edits.moveTo(m, m.views[0], 'in-transit', { pt, geo: g }), null, 'already in it: a pin');
  assert.equal(T.edits.moveTo(m, m.views[0], 'cancelled', { pt: [-500, -500], geo: g }), null, 'outside every box');
  const f = g.families.find(x => x.id === 'fulfilling.parcel');
  assert.deepEqual(T.edits.moveTo(m, m.views[0], 'delivered', { pt: [f.x + 4, f.y + 4], geo: g }), [{ op: 'reparent', id: 'delivered', parent: 'fulfilling.parcel' }], 'into a region\'s own box: to it');
  // audit 77: but cancelled there would make t-capture-given-up (from Capturing payment, in the other region) cross regions
  assert.match(T.edits.moveTo(m, m.views[0], 'cancelled', { pt: [f.x + 4, f.y + 4], geo: g }).error ?? '', /^region-cross: t-capture-given-up /);
  // audit 13: a second initial, or a second history of a kind, dropped into a region is refused, not emitted; nor offered by the Owner field
  const k2 = apply(m, [{ op: 'add', element: { id: 'i2', type: 'uml.Pseudostate', props: { kind: 'initial' } } }, { op: 'add', element: { id: 'h2', type: 'uml.Pseudostate', props: { kind: 'shallowHistory' }, parent: 'fulfilling' } }]);
  ['delivery-start', 'delivery-history'].forEach(id => assert.equal(node(k2, id).parent, 'delivery.main'));
  for (const id of ['i2', 'h2']) {
    assert.match(T.edits.moveTo(k2, k2.views[0], id, { pt, geo: g }).error ?? '', /initial-one|history-one/, id);
    assert.ok(!T.owners(k2, node(k2, id)).some(o => o.id === 'delivery.main'), id); }
  assert.equal(T.edits.moveTo(m, m.views[0], 'cancelled', { by: [0, 1], geo: g }), null, 'Alt + arrows: a pin');
  assert.equal(T.edits.moveTo(m, m.views[0], 'delivery', { pt, geo: g }), null, 'into itself: never its own region');
  assert.deepEqual(validate(apply(m, T.edits.moveTo(m, m.views[0], 'cancelled', { pt, geo: g }))).filter(p => p.level === 'error'), []);
  // audit 14: dropped on a state with regions outside their boxes (its header) is refused; an imported region-mixed state
  // draws its direct substate beside its regions, never inside a region stretched over it
  const fu = g.families.find(x => x.id === 'fulfilling');
  assert.match(T.edits.moveTo(m, m.views[0], 'cancelled', { pt: [fu.x + 6, fu.y + 6], geo: g }).error ?? '', /region-mixed.*one of its regions/);
  const mx = layout(apply(SM, [{ op: 'reparent', id: 'cancelled', parent: 'fulfilling' }]), 'order-life'), c = mx.byId.cancelled;
  for (const r of mx.families.filter(x => x.id.startsWith('fulfilling.'))) assert.ok(c.x >= r.x + r.w || c.x + c.w <= r.x || c.y >= r.y + r.h || c.y + c.h <= r.y, r.id);
  // audit 15: one of two direct substates of an imported region-mixed state dropped into a region lessens the warning: allowed
  const rm = { schemaVersion: 2, nodes: [{ id: 's', type: 'uml.State', label: 'S', members: [{ id: 'r1', type: 'uml.Region' }, { id: 'r2', type: 'uml.Region' }] },
    { id: 'k1', type: 'uml.State', label: 'K1', parent: 's' }, { id: 'k2', type: 'uml.State', label: 'K2', parent: 's' }], edges: [], views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds: ['s', 'k1', 'k2'] }] };
  const rg = { families: [{ id: 's', x: 0, y: 0, w: 400, h: 300 }, { id: 'r1', x: 10, y: 30, w: 180, h: 260 }] };
  assert.deepEqual(T.edits.moveTo(rm, rm.views[0], 'k1', { pt: [50, 100], geo: rg }), [{ op: 'reparent', id: 'k1', parent: 'r1' }]);
  assert.match(T.edits.moveTo(apply(rm, [{ op: 'reparent', id: 'k1', parent: 'r1' }]), rm.views[0], 'k1', { pt: [6, 6], geo: rg }).error ?? '', /region-mixed/, 'back out: refused');
});

test('the Owner field: every state and region by its name from the top; deleting a state takes its regions and what they hold', () => {
  const o = T.owners(SM, node(SM, 'delivered'));
  // a state with regions is no owner, its regions are (audit 14: region-mixed); but where x already is
  assert.deepEqual(o.slice(0, 3), [{ id: 'placed', label: 'Placed' }, { id: 'fulfilling.parcel', label: 'Fulfilling / Parcel' }, { id: 'fulfilling.payment', label: 'Fulfilling / Payment' }]);
  assert.equal(o.length, 9 + 2, 'nine of the ten other states (not out-for-delivery, which t-delivered joins it to: audit 77), two regions');
  const mixed = apply(SM, [{ op: 'reparent', id: 'cancelled', parent: 'fulfilling' }]);
  assert.ok(T.owners(mixed, node(mixed, 'cancelled')).some(x => x.id === 'fulfilling'), 'where it is: kept');
  assert.equal(T.owners(SM, SM.edges[0]), null);
  const of = T.owners(SM, node(SM, 'fulfilling')).map(x => x.id);
  assert.equal(of.length, 13 - 7 - 1, 'not itself, its regions, nor the five states under it, nor cancelled (t-cancel: audit 77)');
  for (const id of ['fulfilling', 'fulfilling.parcel', 'fulfilling.payment', 'picking', 'packed', 'capturing', 'captured']) assert.ok(!of.includes(id), id);
  assert.deepEqual(validate(apply(SM, [{ op: 'reparent', id: 'fulfilling', parent: of.at(-1) }])).filter(p => p.rule === 'owner-kinds'), []);
  // a region deleted from the model says how many elements it held (§10.3); hidden from the view, the default
  const del = T.edits.remove(SM, V, ['fulfilling.parcel'], true);
  assert.deepEqual(del, { commands: [{ op: 'delete', id: 'fulfilling.parcel' }], say: 'Deleted region Parcel and the 3 elements it held' });
  assert.equal(apply(SM, del.commands).nodes.filter(n => ['parcel-start', 'picking', 'packed'].includes(n.id)).length, 0);
  const rm = T.edits.remove(SM, V, ['fulfilling.parcel'], false);
  assert.ok(rm && Array.isArray(rm.commands) && rm.commands.length === 3);
  assert.ok(!rm.commands.some(c => c.id === 'fulfilling.parcel'), 'model region member is not emitted as hide');
  assert.deepEqual(rm.commands, ['parcel-start', 'picking', 'packed'].map(id => ({ op: 'hide', id, view: 'order-life' })));
  assert.deepEqual(apply(SM, rm.commands).views[0].nodeIds.filter(id => ['parcel-start', 'picking', 'packed'].includes(id)), []);
  assert.equal(T.edits.remove(SM, V, ['placed'], true), null);
  const m = apply(SM, [{ op: 'delete', id: 'fulfilling' }]);
  assert.ok(!m.nodes.some(n => ['picking', 'packed', 'capturing', 'captured', 'parcel-start', 'payment-start'].includes(n.id)));
});

test('save and reopen (DoD 6): a 30-step session undoes and redoes to byte-identical models, and reopening its saved JSON midway ends where the session does', () => {
  const steps = [], e = l => T.elements.find(x => x.label === l);
  for (let i = 0; i < 5; i++) steps.push(
    [{ op: 'add', element: { id: `s${i}`, type: 'uml.State', label: `Step ${i}` }, view: 'order-life' }],
    T.edits.add(SM, V, e('Junction'), '').map(c => ({ ...c, element: { ...c.element, id: `j${i}` } })),
    [{ op: 'add', element: tr(`t${i}`, 'cancelled', `s${i}`, { trigger: 'retry' }), view: 'order-life' }, { op: 'add', element: tr(`u${i}`, `s${i}`, `j${i}`), view: 'order-life' }, { op: 'add', element: tr(`w${i}`, `j${i}`, 'placed'), view: 'order-life' }],
    [{ op: 'add', element: { id: `s${i}.it`, type: 'uml.InternalTransition', props: { trigger: 'tick' } }, owner: `s${i}` }],
    [T.edits.rename({ ...SM, edges: [tr(`t${i}`, 'cancelled', `s${i}`, { trigger: 'retry' })] }, V, `t${i}`, `retry [n < ${i}] / count`), [{ op: 'set', id: `s${i}`, path: 'props.entry', value: `go ${i}` }], [{ op: 'reparent', id: `s${i}`, parent: 'delivery' }]][i % 3],
    [[{ op: 'hide', id: `s${i}`, view: 'order-life' }], [{ op: 'delete', id: `s${i}.it` }], [{ op: 'set', id: `s${i}`, path: 'label', value: `Renamed ${i}` }]][i % 3]);
  assert.equal(steps.length, 30);
  const h = history(SM), seen = [JSON.stringify(h.model)];
  for (const s of steps) { h.push(apply(h.model, s)); seen.push(JSON.stringify(h.model)); assert.deepEqual(validate(h.model).filter(p => p.level === 'error'), [], `step ${seen.length - 1}`); }
  for (let i = 29; i >= 0; i--) assert.equal(JSON.stringify(h.undo()), seen[i], `undo to ${i}`);
  for (let i = 1; i <= 30; i++) assert.equal(JSON.stringify(h.redo()), seen[i], `redo to ${i}`);
  const reopened = steps.slice(15).reduce((m, s) => apply(m, s), JSON.parse(seen[15]));
  assert.equal(JSON.stringify(reopened), seen[30]);
  const flat = g => JSON.stringify(g, (k, v) => (k === 'ms' ? undefined : v));
  assert.equal(flat(layout(reopened, 'order-life')), flat(layout(JSON.parse(seen[30]), 'order-life')));
  assert.equal(describe(reopened, 'order-life'), describe(JSON.parse(seen[30]), 'order-life'));
});

/* ---- P1 (S15, §17): 50 states and 60 transitions, composites three deep (two regions at each level), as 4.1's spike built
   them (tests/typed-shapes.test.mjs) but of this type. Wired as a state machine is drawn: each region's states in a chain and
   back, a nested composite entered from its region's state, 16 transitions across composites' borders. Scattered: the same
   states with 60 transitions between states taken 7 apart, most across region borders (the router's worst case) */
function machine(scattered) {
  const nodes = [], regions = [], st = (id, label, parent, more = {}) => { nodes.push({ id, type: 'uml.State', label, ...(parent ? { parent } : {}), ...more }); return id; };
  const comp = (id, parent, depth) => { const rs = ['a', 'b'].map(k => ({ id: `${id}.${k}`, type: 'uml.Region', label: k }));
    st(id, 'Composite ' + id, parent, { members: rs }); regions.push(...rs.map(r => r.id)); if (depth < 3) rs.forEach(r => comp(`${r.id}c`, r.id, depth + 1)); };
  comp('S', null, 1);
  const leafs = regions.filter(r => r.split('.').length === 4), mids = regions.filter(r => !leafs.includes(r));
  let k = 0; leafs.forEach(r => { for (let i = 0; i < 4; i++) st('s' + k++, 'State ' + k, r); }); mids.forEach(r => st('s' + k++, 'State ' + k, r));
  while (nodes.length < 50) st('s' + k++, 'State ' + k, null);
  const simple = nodes.filter(n => !n.members).map(n => n.id), edges = [];
  const line = (a, b) => edges.push(tr('t' + edges.length, a, b, edges.length % 2 ? { trigger: 'evt', guard: 'x > 0', effect: 'act' } : undefined));
  if (scattered) for (let i = 0; edges.length < 60; i++) { const a = simple[i % simple.length], b = simple[(i * 7 + 3) % simple.length]; if (a !== b) line(a, b); }
  else {
    const inR = r => simple.filter(id => nodes.find(n => n.id === id).parent === r), top = inR(undefined);
    leafs.forEach(r => { const l = inR(r); l.slice(1).forEach((b, i) => line(l[i], b)); line(l.at(-1), l[0]); });
    mids.forEach(r => line(inR(r)[0], inR(r + 'c.a')[0] || inR(r + 'c.a.ac.a')[0] || inR(r)[0]));
    top.slice(1).forEach((b, i) => line(top[i], b));
    leafs.forEach((r, i) => { line(inR(r).at(-1), top[i % top.length]); line(top[(i + 1) % top.length], inR(r)[1]); });
    while (edges.length < 60) line(top[edges.length % top.length], inR(leafs[edges.length % 8])[2]);
  }
  return { schemaVersion: 2, nodes, edges, views: [{ id: 'all', diagram: 'uml.state-machine', nodeIds: nodes.map(n => n.id) }] };
}
// CPU time, best of N after a warm-up: even though CI runs the timed tests one file at a time in their own step, CI runners
// are several times slower than a laptop (tests/communication.test.mjs)
const cpu = f => { const c = process.cpuUsage(); f(); const u = process.cpuUsage(c); return (u.user + u.system) / 1000; };
function timeEdit(M, N) {
  const memos = {}, draw = m => mapContext(m, { memos }).buildView('all').markup;
  draw(M); draw(apply(M, [{ op: 'set', id: 't1', path: 'props.trigger', value: 'warm' }])); // the warm-up
  const runs = Array.from({ length: N }, (_, k) => { const was = memos.all.runs, m = apply(M, [{ op: 'set', id: 't1', path: 'props.trigger', value: `capture failed ${'x'.repeat(k + 1)}` }]);
    const r = { full: cpu(() => mapContext(M).buildView('all')), label: cpu(() => draw(m)) };
    assert.equal(memos.all.runs, was + 1, 'a label edit lays the view out again'); return r; });
  return k => Math.min(...runs.map(r => r[k]));
}
test(`P1 (S15): a state machine of 50 states, 60 transitions, composites three deep, wired as drawn: a label edit laid out and drawn and a full layout each under 1 s in CI, the label edit's time against S15's 100 ms printed (CPU, best of seven after a warm-up; the maintainer's decision of 13 Nov 2026) (timed)`, () => {
  const M = machine(false);
  assert.equal(M.nodes.length, 50); assert.equal(M.edges.length, 60); assert.equal(T.boxes(M, M.views[0]).length, 21, '7 composite states and 14 regions are boxes');
  const best = timeEdit(M, 7);
  assert.ok(best('full') < 1000, `full layout ${best('full')} ms`);
  // a CI runner is 2 to 5 times slower than an idle machine, where this edit takes about 87 ms: CI holds the 1 s ceiling
  // and prints the edit against S15's 100 ms; docs/diagrams/conformance records the idle machine's figure
  assert.ok(best('label') < 1000, `a label edit ${best('label')} ms`);
  console.log(`# P1 wired: a label edit ${best('label').toFixed(1)} ms (target 100 ms), full layout ${best('full').toFixed(1)} ms`);
});
test('P1 (the maintainer\'s decision, 13 Nov 2026): the scattered worst case, most transitions across region borders, holds the 1 s budget of edits that move geometry (timed)', () => {
  const M = machine(true), best = timeEdit(M, 3);
  assert.ok(best('label') < 1000, `a label edit ${best('label')} ms`);
  assert.ok(best('full') < 1000, `full layout ${best('full')} ms`);
  if (process.env.ST_TIMES) console.log(`# scattered: full ${best('full')} ms, a label ${best('label')} ms`);
});

test('the PDF\'s tables (§15, decision 18): each element\'s kind by word, a state\'s entry, do and exit, then its internal transitions and regions', () => {
  const ctx = mapContext(SM), [els] = tablesOf(ctx, ctx.V[V.id], ctx.buildGeo(V.id));
  const row = Object.fromEntries(els.rows.map(r => { const [n, k, m] = [...r.matchAll(/<td>(.*?)<\/td>/g)].map(x => x[1]);
    return [n.replace(/<[^>]+>|\s*⤢/g, ''), [k, [...m.matchAll(/<p>(.*?)<\/p>/g)].map(x => x[1])]]; }));
  // a pseudostate or final state, drawn with no name, is named by its kind, as its accessible name, never by its id (audit 30)
  assert.ok(!['created', 'payment-outcome', 'prepaid', 'delivery-history', 'erased', 'delivered'].some(id => row[id]), Object.keys(row).join(', '));
  assert.deepEqual(row['Initial pseudostate'], ['Initial pseudostate', []]);
  assert.deepEqual(row.Choice, ['Choice', []]);
  assert.deepEqual(row.Fork, ['Fork', []]);
  assert.deepEqual(row['Shallow history'], ['Shallow history', []]);
  assert.deepEqual(row.Terminate, ['Terminate', []]);
  assert.deepEqual(row['Final state'], ['Final state', []]);
  assert.deepEqual(row.Placed, ['State', ['entry / reserve the books', 'do / poll the payment provider', 'exit / log the payment result', 'address changed / update the delivery address']]);
  assert.deepEqual(row.Fulfilling, ['Composite state', ['region Parcel', 'region Payment']]);
  assert.deepEqual(row['In delivery'], ['Composite state', []]);
  // a member with a guard reads back whole: trigger [guard] / effect
  const m = structuredClone(SM); node(m, 'placed').members = [{ id: 'it', type: 'uml.InternalTransition', props: { trigger: 'nudge', guard: 'unpaid', effect: 'remind' } }];
  assert.deepEqual(T.rows(m, m.views[0], 'placed').slice(-1), ['nudge [unpaid] / remind']);
  assert.equal(T.word(m, 'nope'), null);
});

test('a member with no string id is reported by validate(), not a throw (audit 1)', () => {
  const m = (members, type = 'uml.State') => ({ schemaVersion: 2, nodes: [{ id: 's', type, label: 'S', members }], edges: [], views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds: ['s'] }] });
  for (const x of [m([{ type: 'uml.InternalTransition', props: { trigger: 'tick' } }]), m([{ id: 7, type: 'uml.InternalTransition', props: { trigger: 'tick' } }]), m([{ type: 'uml.Region' }], 'uml.FinalState')])
    assert.ok(validate(x).length);
});

test('the Owner field stops at a parent that is no element, for every element (audit 1)', () => {
  const o = { schemaVersion: 2, nodes: [{ id: 's1', type: 'uml.State', label: 'Idle', parent: 'gone' }, { id: 's2', type: 'uml.State', label: 'Busy' }], edges: [], views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds: ['s1', 's2'] }] };
  assert.deepEqual(T.owners(o, o.nodes[1]), [{ id: 's1', label: 'Idle' }]);
});

test('a line listed twice in view.edges is drawn and said once: state, activity, use case, overview (audit 4)', () => {
  for (const f of ['order-states', 'fulfil-activity', 'shopping-use-cases', 'buy-book-overview']) {
    const m = JSON.parse(readFileSync(new URL(`../examples/${f}.json`, import.meta.url))), v = m.views[0];
    v.edges = layout(m, v.id).edges.map(e => e.id); const a = describe(m, v.id); v.edges.push(v.edges[0]);
    assert.equal(describe(m, v.id), a, f);
    const ids = layout(m, v.id).edges.map(e => e.id); assert.equal(ids.length, new Set(ids).size, f);
  }
});

test("describe()'s headline counts transitions, not comment links (audit 4)", () => {
  const m = structuredClone(SM), n = describe(m, V.id).split('\n')[0];
  m.nodes.push({ id: 'note1', type: 'uml.Comment', label: 'Paid orders only' }); m.edges.push({ id: 'cl1', type: 'uml.CommentLink', from: 'note1', to: m.edges.find(e => e.type === 'uml.Transition').to });
  if (Array.isArray(m.views[0].nodeIds)) m.views[0].nodeIds.push('note1'); if (Array.isArray(m.views[0].edges)) m.views[0].edges.push('cl1');
  const h = describe(m, V.id).split('\n')[0];
  assert.match(describe(m, V.id), /Comment link from Paid orders only/);
  assert.equal(h.match(/(\d+) transitions/)[1], n.match(/(\d+) transitions/)[1]);
});

test('audit 8: F2 and add never emit an edit that breaks a rule: { error } instead; a pseudostate goes into the state selected', () => {
  assert.match(T.edits.rename(SM, V, 't-created', 'go [ready]').error, /initial-out/);
  assert.match(T.edits.rename(SM, V, 't-prepaid-picking', '[g]').error, /fork-join/);
  const add = (kind, sel) => T.edits.add(SM, V, { type: 'uml.Pseudostate', props: { kind } }, '', { sel });
  assert.match(add('initial', []).error, /initial-one/); assert.match(add('shallowHistory', []).error, /history-owner/);
  const r = add('deepHistory', ['delivery']);
  assert.equal(r[0].element.parent, 'delivery'); assert.deepEqual(validate(apply(SM, r)).filter(p => p.level === 'error'), []);
});

test('audit 17: a region draws and says its «stereotypes»; a pseudostate and a final state, glyphs with no text, are not offered them', () => {
  const m = JSON.parse(readFileSync(new URL('../examples/order-states.json', import.meta.url))), V = m.views[0], T = diagramOf(V);
  assert.deepEqual([T.props['uml.Pseudostate'].map(f => f.key), T.props['uml.FinalState'].map(f => f.key), T.props['uml.Region'].map(f => f.key)], [['kind'], [], ['stereotypes']]);
  const reg = m.nodes.flatMap(n => n.members || []).find(x => x.type === 'uml.Region' && x.label); (reg.props ||= {}).stereotypes = ['audited'];
  const g = layout(m, V.id), f = g.families.find(x => x.id === reg.id), svg = svgOf(g);
  assert.equal(f.rname, `«audited» ${reg.label}`);
  assert.match(f.aria, new RegExp(`^Region ${reg.label} \\(audited\\) of `));
  assert.ok(svg.includes(`>«audited» ${reg.label}</text>`), 'drawn');
  const plain = layout(JSON.parse(readFileSync(new URL('../examples/order-states.json', import.meta.url))), V.id).families.find(x => x.id === reg.id);
  assert.equal(plain.rname, reg.label); // no stereotypes: its name, as before
  const un = { schemaVersion: 2, nodes: [{ id: 'S', type: 'uml.State', label: 'S', members: [{ id: 'S.r', type: 'uml.Region', props: { stereotypes: ['x'] } }, { id: 'S.q', type: 'uml.Region' }] },
    { id: 'a', type: 'uml.State', label: 'A', parent: 'S.r' }, { id: 'b', type: 'uml.State', label: 'B', parent: 'S.q' }], views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds: ['S', 'a', 'b'] }] };
  assert.equal(layout(un, 'v').families.find(x => x.id === 'S.r').rname, '«x»'); // a region with no name: its stereotypes alone
});

test('audit 20: the state machine rules and F2 count a view\'s own transitions (view.edges objects), which the view draws', () => {
  const m = structuredClone(SM), v = m.views[0], t0 = m.edges.find(e => e.from === 'created'), fin = m.nodes.find(n => n.type === 'uml.FinalState');
  const auth = m.edges.find(e => e.id === 't-authorised'), own = { ...structuredClone(auth), id: 'own-auth' };
  m.edges = m.edges.filter(e => e !== t0 && e !== auth);
  v.edges = [...m.edges.map(e => e.id), t0, own, tr('own-from-final', fin.id, 'placed')];
  const g = layout(m, v.id); assert.ok(['t-created', 'own-from-final', 'own-auth'].every(id => g.edges.some(e => (e._id ?? e.id) === id)), 'drawn');
  const errs = validate(m).filter(p => p.level !== 'info');
  assert.deepEqual(errs.map(p => [p.level, p.rule, p.path]), [['error', 'final-out', `nodes[${m.nodes.indexOf(fin)}]`]]);
  assert.ok(errs[0].message.includes('(own-from-final)'), errs[0].message);
  // the same lines in the model: the same problems
  const same = structuredClone(SM); same.edges.push(tr('own-from-final', fin.id, 'placed'));
  assert.deepEqual(validate(same).filter(p => p.level !== 'info').map(p => [p.level, p.rule]), [['error', 'final-out']]);
  // a view's own transition out of a choice with no guard: choice-guards, at its path in the view
  const b = structuredClone(m); delete b.views[0].edges.find(e => e.id === 'own-auth').props;
  const cg = validate(b).filter(p => p.rule === 'choice-guards'); assert.equal(cg.length, 1); assert.ok(cg[0].ids.includes('own-auth'));
  // F2 on the view's own transition reads trigger [guard] / effect
  const r = T.edits.rename(m, v, 'own-auth', 'paid [card ok] / ship');
  assert.deepEqual(r, [{ op: 'set', id: 'own-auth', path: 'props.trigger', value: 'paid' }, { op: 'set', id: 'own-auth', path: 'props.guard', value: 'card ok' }, { op: 'set', id: 'own-auth', path: 'props.effect', value: 'ship' }]);
  const n = apply(m, r), ge = layout(n, v.id).edges.find(e => (e._id ?? e.id) === 'own-auth');
  assert.equal(ge.label, 'paid [card ok] / ship'); assert.equal(n.views[0].edges.find(e => e.id === 'own-auth').label, undefined);
  // the rules the add and move hooks guard with (stGuard): a second transition out of the initial, a view's own, is initial-out
  const two = structuredClone(m); two.views[0].edges.push(tr('own-2', 'created', 'cancelled'));
  assert.ok(validate(two).some(p => p.rule === 'initial-out' && p.level === 'error'));
});

test('audit 21: each view\'s own transitions are checked with that view alone: two views together trip no rule neither has, and an edit in one is not refused for another\'s', () => {
  const st = (id, more = {}) => ({ id, type: 'uml.State', label: id.toUpperCase(), ...more });
  const m = { schemaVersion: 2, nodes: [{ id: 'i', type: 'uml.Pseudostate', props: { kind: 'initial' } }, st('a'), st('b')], edges: [],
    views: [{ id: 'v1', diagram: 'uml.state-machine', nodeIds: ['i', 'a', 'b'], edges: [tr('t1', 'i', 'a')] }, { id: 'v2', diagram: 'uml.state-machine', nodeIds: ['i', 'a', 'b'], edges: [tr('t2', 'i', 'b')] }] };
  assert.deepEqual(validate(m).filter(p => p.level !== 'info').map(p => p.message), [], 'each view draws one transition out of the initial');
  const both = structuredClone(m); both.views[0].edges.push(tr('t3', 'i', 'b'));
  assert.deepEqual(validate(both).filter(p => p.rule === 'initial-out').map(p => p.path), ['nodes[0]'], 'two in one view: initial-out, as before');
  // a fork whose targets view v1 draws in two regions of S; in v2, which draws none of its lines, y moved into x's region is no error of v2's
  const f = { schemaVersion: 2, nodes: [st('S', { members: [{ id: 'r1', type: 'uml.Region' }, { id: 'r2', type: 'uml.Region' }] }), st('x', { parent: 'r1' }), st('y', { parent: 'r2' }),
    { id: 'f', type: 'uml.Pseudostate', props: { kind: 'fork' } }], edges: [],
  views: [{ id: 'v1', diagram: 'uml.state-machine', nodeIds: ['S', 'x', 'y', 'f'], edges: [tr('fx', 'f', 'x'), tr('fy', 'f', 'y')] }, { id: 'v2', diagram: 'uml.state-machine', nodeIds: ['S', 'x', 'y', 'f'], edges: [] }] };
  const at = { pt: [50, 50], geo: { families: [{ id: 'r1', x: 0, y: 0, w: 100, h: 100 }] } };
  assert.deepEqual(T.edits.moveTo(f, f.views[1], 'y', at), [{ op: 'reparent', id: 'y', parent: 'r1' }]);
  assert.match(T.edits.moveTo(f, f.views[0], 'y', at).error, /^fork-join: /, 'in v1, which draws the fork\'s lines: refused');
});

// audit 23: a view's own nodes read as the model's in the PDF's Kind and Members columns (word, rows) and in the panel's
// Owner field (owners), which offers a view's own owner to what that view alone holds, never to a model element
test('word, rows and owners read a view\'s own nodes as the model\'s; a model element is offered no view-own owner (audit 23)', () => {
  const st = [{ id: 'init', type: 'uml.Pseudostate', props: { kind: 'initial' } }, { id: 'comp', type: 'uml.State', label: 'Busy', members: [{ id: 'r1', type: 'uml.Region', label: 'A' }, { id: 'r2', type: 'uml.Region', label: 'B' }] }, { id: 'sub', type: 'uml.State', label: 'Sub', parent: 'r1' }];
  const part = [{ id: 'lane', type: 'uml.ActivityPartition', label: 'Warehouse' }, { id: 'act', type: 'uml.CallBehaviorAction', label: 'Pack', parent: 'lane' }];
  const ask = (d, nodes, own, ids, ownerOf) => { const m = { schemaVersion: 2, nodes, edges: [], views: [{ id: 'v', diagram: d, nodeIds: [...nodes, ...own].map(n => n.id), nodes: own }] }, v = m.views[0], T = diagramOf(v);
    const x = [...nodes, ...own].find(n => n.id === ownerOf), c = mapContext(m), rows = tablesOf(c, c.V.v, c.buildGeo('v'))[0].rows.join('');
    return { ...Object.fromEntries(ids.map(id => [id, [T.word(m, id), T.word(m, id, v), T.rows(m, v, id)]])), owners: [(T.owners(m, x) || []).map(o => o.id), (T.owners(m, x, v) || []).map(o => o.id)], rows }; };
  for (const [d, all, ids, ownerOf] of [['uml.state-machine', st, ['init', 'comp'], 'sub'], ['uml.activity', part, ['act', 'lane'], 'act']]) {
    const model = ask(d, all, [], ids, ownerOf), own = ask(d, [], all, ids, ownerOf);
    assert.deepEqual(own, model, d);
    assert.ok(model.owners[0].length && model.rows.length, d);
  }
  // a model element in the view: the view's own partition is no owner it is offered; the model's is
  const m = { schemaVersion: 2, nodes: [{ id: 'mp', type: 'uml.ActivityPartition', label: 'Shop' }, { id: 'a', type: 'uml.Action', label: 'Pack' }], edges: [],
    views: [{ id: 'v', diagram: 'uml.activity', nodeIds: ['mp', 'a', 'lane', 'oa'], nodes: [{ id: 'lane', type: 'uml.ActivityPartition', label: 'Warehouse' }, { id: 'oa', type: 'uml.Action', label: 'Own' }] }] }, T = diagramOf(m.views[0]);
  assert.deepEqual(T.owners(m, m.nodes[1], m.views[0]).map(o => o.id), ['mp']);
  assert.deepEqual(T.owners(m, m.views[0].nodes[1], m.views[0]).map(o => o.id), ['mp', 'lane']);
});

test('audit 24: two transitions out of a substate and one into the next, a stub\'s length apart, are drawn apart (no shared line)', () => {
  const T = (id, from, to, trigger) => ({ id, type: 'uml.Transition', from, to, ...(trigger ? { props: { trigger } } : {}) });
  const m = { schemaVersion: 2, nodes: [{ id: 'S', type: 'uml.State', label: 'Fulfilling' },
    { id: 'a', type: 'uml.State', label: 'Picking', parent: 'S' }, { id: 'b', type: 'uml.State', label: 'X', parent: 'S' }, { id: 'c', type: 'uml.State', label: 'Packed', parent: 'S' },
    { id: 'w', type: 'uml.State', label: 'Waiting for payment' }, { id: 'd', type: 'uml.State', label: 'Done' }],
    edges: [T('t0', 'a', 'b'), T('t1', 'b', 'c'), T('x0', 'w', 'c', 'e0'), T('x1', 'b', 'd', 'e1'), T('x3', 'b', 'd', 'e3')],
    views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds: ['S', 'a', 'b', 'c', 'w', 'd'] }] };
  assert.deepEqual(check(m, 'v').map(p => p.message).filter(t => !/ cross$/.test(t)), []);
});

test('audit 25: Shift + Delete on a region of a state the view holds as its own says what went with it, as a model state\'s', () => {
  const own = { schemaVersion: 2, root: 'sm', nodes: [{ id: 'a', type: 'uml.State', label: 'A' }], edges: [],
    views: [{ id: 'sm', diagram: 'uml.state-machine', nodeIds: ['a', 's', 'b'], nodes: [
      { id: 's', type: 'uml.State', label: 'S', members: [{ id: 'r1', type: 'uml.Region', label: 'R1' }, { id: 'r2', type: 'uml.Region', label: 'R2' }] },
      { id: 'b', type: 'uml.State', label: 'B', parent: 'r1' }] }] };
  const inModel = { ...own, nodes: [...own.nodes, ...own.views[0].nodes], views: [{ ...own.views[0], nodes: undefined }] };
  const want = { commands: [{ op: 'delete', id: 'r1' }], say: 'Deleted region R1 and the 1 element it held' };
  assert.deepEqual(T.edits.remove(inModel, inModel.views[0], ['r1'], true), want);
  assert.deepEqual(T.edits.remove(own, own.views[0], ['r1'], true), want);
  assert.deepEqual(T.edits.remove(own, own.views[0], ['r1'], false), want, 'Delete deletes an own region too (the canvas\'s), and says so');
  assert.equal(T.edits.remove(own, own.views[0], ['r1', 'a'], false), null, 'with a model state in it: the canvas\'s Delete');
});

test('audit 26: Delete (out of the view) on a composite state takes the states and pseudostates shown within it, said on the hint line', () => {
  const r = T.edits.remove(SM, V, ['delivery'], false), subs = SM.nodes.filter(n => n.parent === 'delivery').map(n => n.id);
  assert.deepEqual(r.commands, ['delivery', ...V.nodeIds.filter(id => subs.includes(id))].map(id => ({ op: 'hide', id, view: V.id })));
  assert.equal(r.say, `Removed In delivery from the view with the ${subs.length} elements it holds`);
  const m = apply(SM, r.commands), g = layout(m, V.id);
  assert.deepEqual(g.nodes.filter(n => subs.includes(n.id)), [], 'no substate is drawn loose at the top');
  // a state of two regions: both regions' states go, at any depth
  const two = T.edits.remove(SM, V, ['fulfilling'], false), within = id => { for (let p = SM.nodes.find(n => n.id === id)?.parent; p; p = SM.nodes.find(n => n.id === p)?.parent ?? SM.nodes.find(n => (n.members || []).some(x => x.id === p))?.id) if (p === 'fulfilling') return true; return false; };
  assert.deepEqual(two.commands.map(c => c.id).slice(1).sort(), V.nodeIds.filter(within).sort());
  assert.ok(two.commands.every(c => c.op === 'hide'));
  // a simple state, and Delete from the model, are the canvas's as before
  assert.equal(T.edits.remove(SM, V, ['placed'], false), null);
  assert.equal(T.edits.remove(SM, V, ['delivery'], true), null);
});

test('audit 26: laid out down, a composite state holds a two-way pair\'s fanned labels and a loop\'s label, so none is set on another line', async () => {
  const { readMermaidState } = await import('../src/readers/mermaid-state.js');
  const on = (m, v) => check(m, v).map(p => p.message).filter(t => /lies on edge/.test(t));
  const kb = readMermaidState(['stateDiagram-v2', '[*] --> Active', 'state Active {', '  [*] --> NumLockOff', '  NumLockOff --> NumLockOn : EvNumLockPressed', '  NumLockOn --> NumLockOff : EvNumLockPressed', '}'].join('\n')).model;
  assert.equal(kb.views[0].direction ?? 'down', 'down', 'Mermaid\'s default');
  assert.deepEqual(on(kb, kb.views[0].id), [], 'Mermaid\'s keyboard example');
  const g = layout(kb, kb.views[0].id), box = g.families.find(f => f.id === 'Active');
  for (const e of g.edges.filter(x => x.lbl)) assert.ok(e.lbl.x >= box.x + 3 && e.lbl.x + e.lbl.w <= box.x + box.w - 3, `${e.id}: its label inside the composite`);
  const os = withDir(SM, 'down');
  assert.deepEqual(on(os, V.id).filter(t => /attempts < 3/.test(t)), [], 'the retry loop\'s label inside its region');
  // laid out right, as before (the room is the down view's alone)
  assert.deepEqual(on(SM, V.id), []);
});

// audit 27: laid out right, a self-loop and a two-way pair with sentence-length labels out of the same state: the pair's
// other line and its label left the outgoing line no clean track, and with reroute off it climbed through the loop
test('audit 28: a kind outside the view\'s own, or no type, is named in words, alike in the drawn box, describe() and the PDF', () => {
  for (const [d, t, own] of [['uml.state-machine', 'uml.State', 'State Idle'], ['uml.use-case', 'uml.UseCase', 'Use case Idle'], ['uml.activity', 'uml.Action', 'Action Idle']]) {
    const m = { schemaVersion: 2, title: 'f', nodes: [{ id: 's', type: t, label: 'Idle' }, { id: 'plain', label: 'Plain' }, { id: 'db', type: 'uml.DataType', label: 'Money' }, { id: 'order', type: 'uml.Class', label: 'Order' }], edges: [],
      views: [{ id: 'v', diagram: d, nodeIds: ['s', 'plain', 'db', 'order'] }] };
    const c = mapContext(m), svg = c.buildView('v').markup, aria = id => (new RegExp(`data-id="${id}"[^>]*aria-label="([^"]*)"`).exec(svg) || [])[1];
    assert.deepEqual(['s', 'plain', 'db', 'order'].map(aria), [own, 'Element Plain', 'Data type Money', 'Class Order'], `${d}: the drawn boxes`);
    assert.deepEqual(describe(m, 'v').split('\n').slice(1).filter(l => !/^Lines?:|^$/.test(l)).slice(0, 4), [own, 'Element Plain', 'Data type Money', 'Class Order'].map(x => x + '.'), `${d}: describe()`);
    const rows = tablesOf(c, c.V.v, c.buildGeo('v'))[0].rows.map(r => r.split('<td>').slice(1).map(x => x.replace(/<[^>]+>/g, '')));
    assert.deepEqual(['Plain', 'Money', 'Order'].map(l => rows.find(r => r[0] === l)[1]), ['Element', 'Data type', 'Class'], `${d}: the PDF's Kind`);
  }
});

test('audit 27: a self-loop beside a two-way pair laid out right (an ordinary Mermaid LR state diagram) crosses nothing', async () => {
  const { readMermaidState } = await import('../src/readers/mermaid-state.js');
  const src = ['stateDiagram-v2', 'direction LR', '[*] --> A', 'A --> B : go there now', 'B --> A : come back here', 'A --> A : self loop label'];
  for (const d of ['LR', 'TB']) {
    const m = readMermaidState(src.join('\n').replace('direction LR', 'direction ' + d)).model, v = m.views[0].id;
    assert.deepEqual(check(m, v), [], d);
    const g = layout(m, v), loop = g.edges.find(e => e.from === e.to), ab = g.edges.find(e => e.from !== e.to && e.label === 'go there now');
    assert.ok(loop && ab, d);
  }
});

test('audit 28: a line of another kind a view lists, which a state machine, requirement, sequence, timing, communication, mindmap or cloud view does not draw, is said by validate()', async () => {
  for (const p of ['sysml/requirement.js', 'uml/sequence.js', 'uml/timing.js', 'uml/communication.js', 'mindmap/mindmap.js', 'cloud/cloud.js', 'uml/class.js']) await import(`../src/${p}`);
  const kinds = { 'uml.state-machine': ['uml.State', 'a state machine diagram'], 'sysml.requirement': ['sysml.Requirement', 'a requirement diagram'], 'uml.sequence': ['uml.Lifeline', 'a sequence diagram'],
    'uml.timing': ['uml.Lifeline', 'a timing diagram'], 'uml.communication': ['uml.Lifeline', 'a communication diagram'], mindmap: ['mindmap.Topic', 'a mindmap'], gcp: ['gcp.Product', 'a Google Cloud diagram'],
    azure: ['azure.Service', 'an Azure diagram'], aws: ['aws.Service', 'an AWS diagram'] };
  for (const [d, [t, said]] of Object.entries(kinds)) {
    const m = { schemaVersion: 2, nodes: [{ id: 'a', type: t, label: 'A', props: { text: 't', reqId: 'R1' } }, { id: 'b', type: t, label: 'B', props: { text: 't', reqId: 'R2' } }],
      edges: [{ id: 'x', type: 'uml.Dependency', from: 'a', to: 'b', label: 'uses' }], views: [{ id: 'v', diagram: d, nodeIds: ['a', 'b'], edges: ['x', { id: 'y', from: 'a', to: 'b' }] }] };
    assert.ok(!layout(m, 'v').edges.some(e => e.id === 'x' || e.id === 'y'), `${d}: not drawn`);
    const ps = validate(m).filter(p => /not drawn$/.test(p.message) && /^views\[0\]\.edges\[\d+\]$/.test(p.path)); // the line's own; its type's says not drawn too (audit 30)
    assert.deepEqual(ps.map(p => [p.level, p.path, p.message]), [['warning', 'views[0].edges[0]', `view "v" lists dependency "x", a line ${said} does not draw: not drawn`],
      ['warning', 'views[0].edges[1]', `view "v" lists "y", a line with no type, which ${said} does not draw: not drawn`]], d);
  }
  // a kind the view draws is no problem; nor is a line of another kind in a view that draws it
  const st = { schemaVersion: 2, nodes: [{ id: 'a', type: 'uml.State', label: 'A' }, { id: 'b', type: 'uml.State', label: 'B' }, { id: 'c', type: 'uml.Class', label: 'C' }],
    edges: [{ id: 't', type: 'uml.Transition', from: 'a', to: 'b' }, { id: 'x', type: 'uml.Dependency', from: 'a', to: 'c' }],
    views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds: ['a', 'b'], edges: ['t'] }, { id: 'w', diagram: 'uml.class', nodeIds: ['c', 'a'], edges: ['x'] }] };
  assert.deepEqual(validate(st).filter(p => /not drawn$/.test(p.message)), []);
});

test('audit 31: a message names a region as region "Parcel", not its name and id quoted as one name; one of no name by its id', () => {
  const m = structuredClone(SM), pick = m.nodes.find(n => /pick/.test(n.id)).id, cap = m.nodes.find(n => /captur/.test(n.id)).id;
  m.edges.push({ id: 'bad', type: 'uml.Transition', from: pick, to: cap });
  const ini = m.nodes.find(n => n.type === 'uml.Pseudostate' && n.props && n.props.kind === 'initial' && /parcel/.test(String(n.parent)));
  m.nodes = m.nodes.filter(n => n !== ini); m.edges = m.edges.filter(e => e.from !== ini.id && e.to !== ini.id); m.views.forEach(v => { v.nodeIds = v.nodeIds.filter(i => i !== ini.id); });
  const said = validate(m).map(p => p.message);
  assert.ok(said.some(s => s.startsWith('composite-entry: ') && s.endsWith(', and region "Parcel" has no initial pseudostate')), JSON.stringify(said));
  assert.ok(said.includes('region-cross: bad joins "Picking" in region "Parcel" and "Capturing payment" in region "Payment", two regions of "Fulfilling"'), JSON.stringify(said));
  assert.ok(!said.some(s => /fulfilling\.p/.test(s)), 'no named region\'s id');
  const u = structuredClone(m), f = u.nodes.find(n => n.id === 'fulfilling'); f.members.find(r => /parcel/.test(r.id)).label = undefined;
  const r = f.members.find(x => /parcel/.test(x.id)).id;
  assert.ok(validate(u).map(p => p.message).some(s => s.includes(`in region ${r} and`)), 'a region of no name by its id');
});

// audit 36: the 32 px a box keeps from a card outside it held one of the card's loops, not two: the second ran inside the
// composite state above it, 2 px from its border. The box holding the card let a third run out through its right side
test('a state with two, three or four self-transitions keeps its loops out of the composite state above it and inside the one that holds it, right and down (audit 36)', () => {
  const N = (id, label, parent) => ({ id, type: 'uml.State', label, ...(parent ? { parent } : {}) }), Tr = (id, from, to, label) => ({ id, type: 'uml.Transition', from, to, ...(label ? { label } : {}) });
  const inside = (p, b) => p[0] > b.x && p[0] < b.x + b.w && p[1] > b.y && p[1] < b.y + b.h;
  for (const k of [1, 2, 3, 4]) for (const direction of ['right', 'down']) {
    const m = { schemaVersion: 2, nodes: [{ id: 'init', type: 'uml.Pseudostate', props: { kind: 'initial' } }, N('s1', 'Working'), N('s3', 'Idle', 's1'), N('s5', 'Busy', 's1'), N('s6', 'Inner', 's5'), N('s7', 'Done')],
      edges: [Tr('t0', 'init', 's1'), ...['tick', 'retry', 'again', 'more'].slice(0, k).map((l, i) => Tr('l' + i, 's3', 's3', l)), Tr('t5', 's6', 's7', 'finish')],
      views: [{ id: 'v', diagram: 'uml.state-machine', direction, nodeIds: ['init', 's1', 's3', 's5', 's6', 's7'] }] };
    const what = `${k} loops, ${direction}`;
    assert.deepEqual(check(m, 'v').map(p => p.message), [], what);
    const g = layout(m, 'v'), busy = g.families.find(f => f.id === 's5'), working = g.families.find(f => f.id === 's1');
    for (const e of g.edges.filter(x => x.from === 's3' && x.to === 's3')) {
      // every corner and the middle of every run: clear of Busy by 8 px, and inside Working
      const pts = e.pts.flatMap((p, j) => (j ? [p, [(p[0] + e.pts[j - 1][0]) / 2, (p[1] + e.pts[j - 1][1]) / 2]] : [p]));
      assert.ok(pts.every(p => !inside(p, { x: busy.x - 8, y: busy.y - 8, w: busy.w + 16, h: busy.h + 16 })), `${what}: ${e.id} ${JSON.stringify(e.pts)} keeps off Busy ${JSON.stringify([busy.x, busy.y, busy.w, busy.h])}`);
      assert.ok(pts.every(p => inside(p, working)), `${what}: ${e.id} stays in Working`);
    }
  }
});

// audit 37: four state machines the round-36 fuzzer found, laid out right. Small models, so each finding is the one named
const st37 = (nodes, edges) => {
  const N = ([id, label, parent]) => ({ id, type: 'uml.State', label, ...(parent ? { parent } : {}) });
  const ns = [{ id: 'init', type: 'uml.Pseudostate', props: { kind: 'initial' } }, ...nodes.map(N)], es = edges.map(([id, from, to, label]) => ({ id, type: 'uml.Transition', from, to, ...(label ? { label } : {}) }));
  return { schemaVersion: 2, nodes: ns, edges: es, views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds: ns.map(n => n.id) }] };
};
const notCross = m => check(m, 'v').map(p => p.message).filter(p => !/ cross$/.test(p));

// a line moved to the bottom of S0 (its right side held three) ran down onto the loop S2, below it, comes into its top by
test('audit 37: a line out of the bottom of a state keeps off the self-transition of the state under it, laid out right', () => {
  const m = st37([['s0', 'S0'], ['s2', 'S2'], ['s4', 'S4'], ['s6', 'S6'], ['s7', 'S7'], ['s8', 'S8'], ['s9', 'S9']],
    [['t0', 'init', 's0'], ['t1', 's9', 's7'], ['t3', 's0', 's8'], ['t4', 's0', 's6'], ['t5', 's2', 's6'], ['t6', 's2', 's2'], ['t9', 's4', 's2'], ['t10', 's7', 's8']]);
  m.nodes.push({ id: 'fin', type: 'uml.FinalState' }); m.views[0].nodeIds.push('fin');
  m.edges.push({ id: 't2', type: 'uml.Transition', from: 's0', to: 'fin' }, { id: 't8', type: 'uml.Transition', from: 's2', to: 'fin' });
  assert.deepEqual(notCross(m), []);
});

// S1 sat 8 px right of S4's loop: the port of S5→S1 on S1's left side lay level with the loop's first run, its stub ended on
// it, and the line was routed over S1, down through its name strip and in at its left side
test('audit 37: a composite state beside a state with a self-transition keeps a stub\'s room from the loop, laid out right', () => {
  const m = st37([['s0', 'S0'], ['s1', 'S1'], ['s2', 'S2', 's1'], ['s4', 'S4'], ['s5', 'S5']],
    [['t1', 's0', 's5', 'e1'], ['t3', 's5', 's1', 'e3'], ['t4', 's5', 's4', 'evt4 [x > 4] / act()'], ['t5', 's4', 's2', 'e5'], ['t8', 's4', 's4', 'e8']]);
  assert.deepEqual(notCross(m), []);
  const g = layout(m, 'v'), s1 = g.families.find(f => f.id === 's1'), loop = g.edges.find(e => e.id === 't8');
  assert.ok(s1.x - Math.max(...loop.pts.map(p => p[0])) >= 32, `S1 at ${s1.x}, the loop to ${Math.max(...loop.pts.map(p => p[0]))}`);
});

// four transitions from a composite state to the state beside it: two went to its top, both up the one track by the box
test('audit 37: four to seven transitions between a composite state and the state beside it each keep a track of their own, laid out right', () => {
  for (const two of [false, true]) for (const k of [4, 5, 6, 7]) {
    const m = st37([['a', 'Idle'], ['a1', 'Inner', 'a'], ['b', 'Busy']], [['t0', 'init', 'a'],
      ...Array.from({ length: k }, (_, i) => ['p' + i, two && i % 2 ? 'b' : 'a', two && i % 2 ? 'a' : 'b', i % 2 ? 'evt' + i + ' [x > 1] / act()' : 'e' + i])]);
    assert.deepEqual(notCross(m), [], `${k}${two ? ', both ways' : ''}`);
  }
});

// a line into S3 crossed S2's left border inside its name strip: the room S5's loop takes moved the box down level with
// S4's port, and the router's last resort ran through the title, which it held no worse than a crossing
test('audit 37: a transition into a nested state enters the composite state below its name, laid out right', () => {
  const m = st37([['s0', 'S0'], ['s1', 'S1'], ['s2', 'S2'], ['s3', 'S3', 's2'], ['s4', 'S4'], ['s5', 'State with a longer name 5', 's2']],
    [['t1', 's3', 's5', 'e1'], ['t2', 's4', 's3', 'evt2 [x > 2] / act()'], ['t5', 's0', 's4', 'e5'], ['t6', 's2', 's4', 'evt6 [x > 6] / act()'], ['t7', 's5', 's5', 'e7'], ['t8', 's1', 's3', 'e8']]);
  m.nodes.shift(); m.views[0].nodeIds.shift();
  assert.deepEqual(notCross(m), []);
});

// audit 38: state machines the round-37 fuzzer and the lanes found. A spur: a run that goes back against the run two before it
// across a step shorter than a stub (the line runs out, steps aside and runs back along itself)
const spur = P => P.slice(3).some((d, i) => { const [a, b, c] = [P[i], P[i + 1], P[i + 2]], u = [Math.sign(b[0] - a[0]), Math.sign(b[1] - a[1])], w = [Math.sign(d[0] - c[0]), Math.sign(d[1] - c[1])];
  return u[0] === -w[0] && u[1] === -w[1] && (u[0] || u[1]) && Math.abs(c[0] - b[0]) + Math.abs(c[1] - b[1]) < 18; });

// the 32 px a box keeps right of a state's loop moved a two-level composite state so that its bottom border lay 3 px over the
// row of S6 and S7; S6→S7, shut in by S7→S6, ran along the border into S7, as the router kept to coming into S7's stub head on
test('audit 38: a transition from a state beside a two-level composite state keeps off the composite\'s border, laid out right', () => {
  const m = st37([['s0', 'S0'], ['s1', 'S1'], ['s2', 'S2', 's1'], ['s3', 'S3'], ['s4', 'S4', 's2'], ['s5', 'S5', 's2'], ['s6', 'S6'], ['s7', 'S7']],
    [['t0', 'init', 's0'], ['t1', 's0', 's6', 'e1'], ['t2', 's7', 's7'], ['t3', 's6', 's7', 'evt3 [x > 3] / act()'], ['t4', 's1', 's6', 'evt4 [x > 4] / act()'], ['t5', 's6', 's6', 'e5'], ['t6', 's4', 's6', 'e6'],
      ['t7', 's3', 's7', 'evt7 [x > 7] / act()'], ['t8', 's6', 's1'], ['t9', 's3', 's3'], ['t10', 's0', 's0'], ['t11', 's5', 's7'], ['t12', 's7', 's6', 'e12'], ['t13', 's6', 's3', 'evt13 [x > 13] / act()']]);
  assert.deepEqual(notCross(m), []);
});

// five or more transitions between a composite state (one to four states in it) or a plain state and the state beside it: two
// shared a track up the gap, or crossed, and one ran out and stepped back along itself. Each now meets the composite level with
// where it runs, and the lines between the pair nest
test('audit 38: five to seven transitions between a composite or a plain state and the state beside it neither cross nor share a line, laid out right', () => {
  for (const inner of [1, 2, 3, 4, 0]) for (const both of [false, true]) for (const k of [5, 6, 7]) {
    const kids = Array.from({ length: inner || 3 }, (_, i) => ['c' + i, 'Inner ' + i, ...(inner ? ['w'] : [])]);
    const m = st37([['w', 'Working'], ...kids, ['d', 'Done']], [['t0', 'init', 'w'],
      ...Array.from({ length: k }, (_, i) => ['x' + i, both && i % 2 ? 'd' : 'w', both && i % 2 ? 'w' : 'd', i % 2 ? 'evt' + i + ' [x > 1] / act()' : 'ev' + i])]);
    const what = `${inner ? inner + ' in the composite' : 'a plain state'}, ${k}${both ? ', both ways' : ''}`;
    assert.deepEqual(check(m, 'v').map(p => p.message), [], what);
    for (const e of layout(m, 'v').edges) assert.ok(!spur(e.pts), `${what}: ${e.id} ${JSON.stringify(e.pts)}`);
  }
});

// laid out down, a composite state's ports on its top went right of its title, and its box was only as wide as the title: the
// line out of the state inside it to the state above crossed the title
test('audit 38: laid out down, a transition out of a composite state with a long name keeps off its name', () => {
  const m = st37([['s0', 'S0'], ['s1', 'State with a longer name 1'], ['s2', 'S2'], ['s3', 'S3', 's1'], ['s4', 'S4']],
    [['t0', 'init', 's0'], ['t1', 's1', 's1'], ['t2', 's3', 's1', 'evt2 [x > 2] / act()'], ['t3', 's0', 's0', 'evt3 [x > 3] / act()'], ['t4', 's3', 's4'], ['t5', 's2', 's3', 'e5'], ['t6', 's4', 's2', 'evt6 [x > 6] / act()'], ['t7', 's0', 's4']]);
  m.views[0].direction = 'down';
  assert.deepEqual(notCross(m), []);
});

// laid out down, S1→S0 and S1→S0 crossed; their ports swapped, and the one moved ran down the track of S3→S4, which has no end in
// common with it: a swap that saves a crossing so is no gain
test('audit 38: laid out down, transitions with no end in common keep off each other\'s track', () => {
  const m = st37([['s0', 'S0'], ['s1', 'State with a longer name 1'], ['s2', 'S2'], ['s3', 'S3'], ['s4', 'State with a longer name 4'], ['s5', 'State with a longer name 5']],
    [['t0', 'init', 's0'], ['t1', 's4', 's0', 'evt1 [x > 1] / act()'], ['t2', 's0', 's5', 'evt2 [x > 2] / act()'], ['t3', 's1', 's3', 'e3'], ['t4', 's3', 's4', 'e4'], ['t5', 's1', 's0', 'e5'], ['t6', 's2', 's2', 'e6'], ['t7', 's0', 's5', 'evt7 [x > 7] / act()'], ['t8', 's1', 's0', 'e8']]);
  m.nodes.push({ id: 'fin', type: 'uml.FinalState' }); m.views[0].nodeIds.push('fin'); m.views[0].direction = 'down';
  assert.deepEqual(notCross(m), []);
});

// laid out down, S2→final had no route and its last resort ran down past the final state's top, along the self-transition of the
// state above it and back up into its top: the end goes to another side of the final state
test('audit 38: laid out down, a last-resort transition into a final state keeps off the self-transition above it and runs no further than the final state', () => {
  const m = st37([['s0', 'State with a longer name 0'], ['s1', 'S1'], ['s2', 'S2'], ['s3', 'S3']],
    [['t0', 'init', 's0'], ['t1', 's2', 's0'], ['t2', 's2', 'fin'], ['t3', 's3', 's2'], ['t4', 's3', 's1'], ['t5', 's0', 'fin'], ['t6', 's0', 's0']]);
  m.nodes.push({ id: 'fin', type: 'uml.FinalState' }); m.views[0].nodeIds.push('fin'); m.views[0].direction = 'down';
  assert.deepEqual(notCross(m), []);
  const g = layout(m, 'v'), fin = g.nodes.find(n => n.id === 'fin'), t2 = g.edges.find(e => e.id === 't2');
  assert.ok(t2.pts.slice(1, -1).every(p => !(p[0] > fin.x - 18 && p[0] < fin.x + fin.w + 18 && p[1] > fin.y + 0.5 && p[1] < fin.y + fin.h + 18) || p === t2.pts.at(-2)), JSON.stringify(t2.pts));
});

// audit 39: round 38's nesting of the lines between one pair, the layout as before it, and state machines its fuzzer found.
// k transitions between Working (a composite of one state) and Done beside it; `both`: every other one back; `also`: more lines
const pair39 = (k, { inner = true, both = false, also = [] } = {}) => st37([['w', 'Working'], ...(inner ? [['c0', 'Inner', 'w']] : []), ['d', 'Done'],
  ...also.flatMap(([, f, t]) => [f, t]).filter(id => id === 'o').slice(0, 1).map(() => ['o', 'Other'])],
[['t0', 'init', 'w'], ...also, ...Array.from({ length: k }, (_, i) => { const back = both && i % 2; return ['e' + i, back ? 'd' : 'w', back ? 'w' : 'd', i % 2 ? 'evt' + i + ' [x > 1] / act()' : 'ev' + i]; })]);

// a third line into Done (from the initial state, from a state beside the pair, from the composite's own state) left the moved
// lines all on one side of Done, and the composite's ports were never set level with them: 5 to 7 crossed 4 to 13 times
test('audit 39: five to eight transitions between a composite state and the state beside it nest though another line ends at that state too, laid out right', () => {
  for (const also of [[['t1', 'init', 'd']], [['t2', 'init', 'o'], ['t3', 'o', 'd']], [['t4', 'c0', 'd']]]) for (const both of [false, true]) for (const k of [5, 6, 7, 8]) {
    const m = pair39(k, { both, also });
    assert.deepEqual(check(m, 'v').map(p => p.message), [], `${also.map(a => a.slice(1).join('->')).join(', ')}: ${k}${both ? ', both ways' : ''}`);
  }
});

// laid out down the composite's ports were never set by turns over and under Done, the lines Done's side could not hold all went
// round one side of it, and the fan took the turn they needed: six to nine crossed once to four times; between two plain states
// the lines into a card that only the other one feeds were routed first, so those one way took the inner tracks
test('audit 39: six to nine transitions between a composite or a plain state and the state beside it nest laid out down, and between two plain states with others in the view', () => {
  // (as the audit wrote them: Done listed before the composite's state, each transition named by its trigger, every third back)
  const pair = (k, inner, extra, direction) => { const nodes = [{ id: 'init', type: 'uml.Pseudostate', props: { kind: 'initial' } }, { id: 'a', type: 'uml.State', label: 'Working' }, { id: 'b', type: 'uml.State', label: 'Done' },
    ...(inner ? [{ id: 'in1', type: 'uml.State', label: 'Inner', parent: 'a' }] : []), ...Array.from({ length: extra }, (_, i) => ({ id: 'x' + i, type: 'uml.State', label: 'Idle ' + i }))];
    const edges = [{ id: 't0', type: 'uml.Transition', from: 'init', to: 'a' }, ...Array.from({ length: k }, (_, i) => ({ id: 'e' + i, type: 'uml.Transition', from: i % 3 === 2 ? 'b' : 'a', to: i % 3 === 2 ? 'a' : 'b', props: { trigger: 'ev' + i } }))];
    return { schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds: nodes.map(n => n.id), direction }] }; };
  for (const k of [5, 6, 7, 8, 9]) for (const [inner, extra, direction] of [[true, 0, 'down'], [true, 2, 'down'], [false, 0, 'down'], [false, 2, 'down'], [false, 0, 'right'], [false, 2, 'right']])
    assert.deepEqual(check(pair(k, inner, extra, direction), 'v').map(p => p.message), [], `${direction}, ${inner ? 'composite' : 'plain'}, ${extra} more, ${k}`);
});

const F39 = JSON.parse(readFileSync(new URL('./state-fuzz39.json', import.meta.url), 'utf8'));
// the layout as before round 38 was judged with its request/reply swap and lost to the nested one; buildGeo would have laid it
// out again without the swap, with one crossing, after the choice was made. Now each is judged as it will be drawn
// (audit 81: the one crossing it kept is gone too, S2→State with a longer name 3's end moved to another side, dg.endSides)
test('audit 39: a state machine round 38 drew with two transitions between one pair crossing draws no worse than before', () => {
  const m = F39['down-3-89'];
  assert.deepEqual(check(m, 'v').map(p => p.message), []);
});

// fuzz state machines that drew a transition across a composite's title, two on one track or one along a box's border: each line
// that does is routed again with every box that holds neither of its ends shut to it, from each side of each end
test('audit 39: fuzz state machines draw no transition across a title, on another\'s track or along a border', () => {
  for (const name of ['down-2-34', 'down-1-97', 'down-1-72', 'right-2-21', 'right-3-19', 'right-3-46']) assert.deepEqual(notCross(F39[name]), [], name);
});

// round 39's turns (lines to a composite level with the card take its top and bottom by turns, though the card has other lines)
// are judged: the view is laid out without them too, and the one check() has less to say of kept (audit 40: laid out right, the
// turns of two transitions into a composite crossed the transitions between its state and the state beside it, twice; 0.41 drew
// it with none)
test('audit 40: a state machine whose turns into a composite would cross other transitions draws with no crossing', () => {
  assert.deepEqual(check(F39['right-11-15'], 'v').map(p => p.message), []);
});

// laid out right, the initial transition ran through a composite that holds neither of its ends and across its region's title:
// the router judged the region where the layout put it, and state.js stretches regions across their state after the layout,
// which moved the title onto the line. Each box is now judged as the type draws it (layoutTyped's drawn)
test('audit 44: a transition past a composite with regions goes round it, clear of the title its region is drawn with', () => {
  const m = F39['right-4-10'], g = layout(m, 'v'), e = g.edges.find(x => x.from === 'init'), s2 = g.families.find(f => f.id === 's2');
  const inside = e.pts.slice(1).some(([x, y], i) => { const [px, py] = e.pts[i]; return Math.max(px, x) > s2.x && Math.min(px, x) < s2.x + s2.w && Math.max(py, y) > s2.y && Math.min(py, y) < s2.y + s2.h; });
  assert.ok(!inside, `init→S0 keeps out of S2: ${JSON.stringify(e.pts)}`);
  assert.deepEqual(notCross(m), []);
});

// laid out right, a flat state's self-transition and its transition to the state over its neighbour: the router found no way
// between the loop and the row above, and the last resort's turn ran on the loop's top run, half a pixel off. The late
// re-route now takes a line the last resort drew on a loop, as it took one drawn on a line into a box
test('audit 44: a transition the last resort drew along a self-transition\'s top run is routed again, clear of it', () => {
  const m = {"schemaVersion":2,"title":"g","root":"v","nodes":[{"id":"i","type":"uml.Pseudostate","props":{"kind":"initial"}},{"id":"s0","type":"uml.State","label":"State 0"},{"id":"s1","type":"uml.State","label":"State 1"},{"id":"s2","type":"uml.State","label":"State 2"},{"id":"s3","type":"uml.State","label":"State 3"},{"id":"s4","type":"uml.State","label":"State 4"},{"id":"s5","type":"uml.State","label":"State 5"}],"edges":[{"id":"t0","type":"uml.Transition","from":"i","to":"s0"},{"id":"t1","type":"uml.Transition","from":"s4","to":"s3","props":{"trigger":"ev0"}},{"id":"t2","type":"uml.Transition","from":"s2","to":"s0","props":{}},{"id":"t3","type":"uml.Transition","from":"s5","to":"s1","props":{}},{"id":"t4","type":"uml.Transition","from":"s4","to":"s1","props":{"trigger":"ev3"}},{"id":"t5","type":"uml.Transition","from":"s5","to":"s5","props":{}},{"id":"t6","type":"uml.Transition","from":"s1","to":"s1","props":{"trigger":"ev5"}},{"id":"t7","type":"uml.Transition","from":"s5","to":"s0","props":{"trigger":"ev6"}},{"id":"t8","type":"uml.Transition","from":"s5","to":"s4","props":{}}],"views":[{"id":"v","diagram":"uml.state-machine","title":"V","parent":null,"direction":"right","nodeIds":["i","s0","s1","s2","s3","s4","s5"]}]};
  const g = layout(m, 'v'), loop = g.edges.find(e => e.id === 't5'), t7 = g.edges.find(e => e.id === 't7'), top = loop.pts[2][1];
  const runs = t7.pts.slice(1).map((p, i) => [t7.pts[i], p]).filter(([a, b]) => a[1] === b[1] && Math.abs(a[1] - top) < 2 && Math.max(a[0], b[0]) > loop.pts[3][0] && Math.min(a[0], b[0]) < loop.pts[2][0]);
  assert.deepEqual(runs, [], `t7 keeps off the loop's top run: ${JSON.stringify(t7.pts)}`);
  assert.deepEqual(notCross(m), []);
});

// audit 47: Shift + Delete of a region of a view's own state counts only what apply() deletes: a model state in it is lifted out
test('audit 47: Shift + Delete of a view\'s own region does not count the model states it lifts out', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'x', type: 'uml.State', label: 'X', parent: 'R' }], edges: [],
    views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds: ['S', 'x', 'y'], nodes: [{ id: 'S', type: 'uml.State', label: 'S', members: [{ id: 'R', type: 'uml.Region', label: 'r' }] }, { id: 'y', type: 'uml.State', label: 'Y', parent: 'R' }] }] };
  const r = T.edits.remove(m, m.views[0], ['R'], true);
  assert.equal(r.say, 'Deleted region r and the 1 element it held');
  const after = apply(m, r.commands); assert.deepEqual([after.nodes.map(n => n.id), after.views[0].nodes.map(n => n.id)], [['x'], ['S']]);
});

// audit 47: comment-link is said by the views that draw the line, never by a use case or state machine view that does not
test('audit 47: a class view\'s comment link is not warned again by use case and state machine views that do not draw it', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'A', type: 'uml.Actor', label: 'Clerk' }, { id: 'U', type: 'uml.UseCase', label: 'Buy' }, { id: 'S', type: 'uml.State', label: 'Idle' },
    { id: 'S2', type: 'uml.State', label: 'Busy' }, { id: 'K1', type: 'uml.Class', label: 'K1' }, { id: 'K2', type: 'uml.Class', label: 'K2' }],
    edges: [{ id: 'as', type: 'uml.Association', from: 'A', to: 'U' }, { id: 'cl', type: 'uml.CommentLink', from: 'K1', to: 'K2' }],
    views: [{ id: 'cv', diagram: 'uml.class', nodeIds: ['K1', 'K2'] }, { id: 'uv', diagram: 'uml.use-case', nodeIds: ['A', 'U'] }, { id: 'sv', diagram: 'uml.state-machine', nodeIds: ['S'] }] };
  const ps = validate(m).filter(p => p.rule === 'comment-link');
  assert.deepEqual(ps.map(p => p.level), ['error'], ps.map(p => p.message).join('; '));
  // a line each view draws is still said, once a view
  const k = structuredClone(m); k.edges.push({ id: 'c2', type: 'uml.CommentLink', from: 'A', to: 'U' }, { id: 'c3', type: 'uml.CommentLink', from: 'S', to: 'S2' }); k.views[2].nodeIds.push('S2');
  assert.deepEqual(validate(k).filter(p => p.rule === 'comment-link' && p.level === 'warning').map(p => p.ids[0]).sort(), ['c2', 'c3']);
});

test('connect: a transition that brings an error (into an initial pseudostate, out of a final state or a terminate, onto a region) is refused in its words; any other added (audit 48)', () => {
  const C = (from, to) => T.edits.connect(SM, V, from, to, null, T.lines[0]);
  assert.deepEqual(C('placed', 'created'), { error: 'initial-out: "Initial pseudostate created" has 1 incoming transition (transition1); it may have none' });
  for (const [f, t, rule] of [['delivered', 'placed', 'final-out'], ['erased', 'placed', 'final-out'], ['placed', 'fulfilling.parcel', 'transition-ends']]) assert.match(C(f, t).error, new RegExp(`^${rule}: `), `${f} -> ${t}`);
  for (const [f, t] of [['placed', 'erased'], ['picking', 'delivery-history']]) { const r = C(f, t);
    assert.deepEqual(r, [{ op: 'add', element: { id: 'transition1', type: 'uml.Transition', from: f, to: t }, view: V.id }]); assert.deepEqual(validate(apply(SM, r)).filter(p => p.level === 'error'), []); }
});

// audit 51: Shift + Delete of a model region counts another view's own states in it too, which apply() deletes all the same (as cloud's)
test('audit 51: Shift + Delete of a model region counts the states another view holds as its own in it', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'S', type: 'uml.State', label: 'S', members: [{ id: 'R', type: 'uml.Region', label: 'r' }] }, { id: 'x', type: 'uml.State', label: 'X', parent: 'R' }], edges: [],
    views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds: ['S', 'x'] }, { id: 'v2', diagram: 'uml.state-machine', nodeIds: ['S', 'y'], nodes: [{ id: 'y', type: 'uml.State', label: 'Y', parent: 'R' }] }] };
  const r = T.edits.remove(m, m.views[0], ['R'], true);
  assert.equal(r.say, 'Deleted region r and the 2 elements it held');
  const after = apply(m, r.commands); assert.deepEqual([after.nodes.map(n => n.id), after.views[1].nodes], [['S'], []]);
});

test('audit 55: a vertex in an unnamed region is said in it as the region\'s own name numbers it, never by the region\'s id', () => {
  const m = { schemaVersion: 2, nodes: [
    { id: 'moving', type: 'uml.State', label: 'Moving', members: [{ id: 'moving.r1', type: 'uml.Region' }, { id: 'moving.r2', type: 'uml.Region', label: 'Sound' }] },
    { id: 'i1', type: 'uml.Pseudostate', parent: 'moving.r1', props: { kind: 'initial' } }, { id: 'slow', type: 'uml.State', label: 'Slow', parent: 'moving.r1' },
    { id: 'i2', type: 'uml.Pseudostate', parent: 'moving.r2', props: { kind: 'initial' } }, { id: 'quiet', type: 'uml.State', label: 'Quiet', parent: 'moving.r2' }],
    edges: [{ id: 't1', type: 'uml.Transition', from: 'i1', to: 'slow' }, { id: 't2', type: 'uml.Transition', from: 'i2', to: 'quiet' }],
    views: [{ id: 'sm', diagram: 'uml.state-machine', nodeIds: ['moving', 'i1', 'slow', 'i2', 'quiet'] }] };
  const g = layout(m, 'sm'), fam = id => g.families.find(f => f.id === id);
  assert.deepEqual([fam('moving.r1').aria, g.byId.i1.aria], ['Region 1 of Moving, 2 states', 'Initial pseudostate in region 1 of Moving']);
  assert.equal(g.byId.i2.aria, 'Initial pseudostate in Sound'); // a named one by its name, as before
  const d = describe(m, 'sm'); assert.match(d, /^Initial pseudostate in region 1 of Moving\.$/m); assert.doesNotMatch(d + [...svgOf(g).matchAll(/aria-label="([^"]*)"/g)].map(x => x[1]).join('\n'), /moving\.r1/);
});

test('audit 57: a composite state removed by Delete or Shift + Delete: its regions drawn back removed count what they held, and the region it sat in counts none of them', () => {
  const name = (m, id) => (layout(m, V.id).families.find(f => f.id === id) || {}).aria;
  // the example as shipped: Fulfilling's regions
  for (const fm of [false, true]) { const r = T.edits.remove(SM, V, ['fulfilling'], fm), d = diff(SM, apply(SM, Array.isArray(r) ? r : r ? r.commands : [{ op: 'delete', id: 'fulfilling' }])).model;
    assert.deepEqual(['fulfilling.parcel', 'fulfilling.payment'].map(id => name(d, id)), ['fulfilling.parcel', 'fulfilling.payment'].map(id => name(SM, id)), `${fm}`); }
  assert.match(name(SM, 'fulfilling.parcel'), /^Region Parcel of Fulfilling, \d states$/);
  // Fulfilling nested in region A of In delivery: region A holds nothing in the model after, and says no count
  const m = structuredClone(SM), dl = m.nodes.find(n => n.id === 'delivery');
  dl.members = [{ id: 'delivery.a', type: 'uml.Region', label: 'A' }, { id: 'delivery.b', type: 'uml.Region', label: 'B' }];
  m.nodes.forEach(n => { if (n.parent === 'delivery') n.parent = 'delivery.b'; }); m.nodes.find(n => n.id === 'fulfilling').parent = 'delivery.a';
  assert.deepEqual(validate(m).filter(p => p.level === 'error'), []);
  assert.equal(name(m, 'delivery.a'), 'Region A of In delivery, 1 state');
  for (const fm of [false, true]) { const r = T.edits.remove(m, m.views[0], ['fulfilling'], fm), after = apply(m, Array.isArray(r) ? r : r ? r.commands : [{ op: 'delete', id: 'fulfilling' }]), d = diff(m, after).model;
    assert.equal(name(d, 'delivery.a'), 'Region A of In delivery', `${fm}`);
    assert.equal(name(d, 'fulfilling.parcel'), name(m, 'fulfilling.parcel'), `${fm}`);
    assert.equal(name(diff(after, m).model, 'delivery.a'), 'Region A of In delivery, 1 state', `${fm}: what comes back is counted`); }
});
test('audit 58: a composite state taken out of the view (kept in the model): its regions are marked removed on the diff page, as when it is deleted', () => {
  const inside = new Set(['fulfilling']), regs = new Set(SM.nodes.find(n => n.id === 'fulfilling').members.map(r => r.id));
  for (let grew = true; grew;) { grew = false; for (const n of SM.nodes) if ((inside.has(n.parent) || regs.has(n.parent)) && !inside.has(n.id)) { inside.add(n.id); grew = true; } }
  const out = structuredClone(SM); out.views[0].nodeIds = out.views[0].nodeIds.filter(id => !inside.has(id));
  for (const [x, y, c] of [[SM, out, 'removed'], [out, SM, 'added']]) { const g = layout(diff(x, y).model, V.id), s = svgOf(g);
    for (const id of regs) { assert.equal(g.families.find(f => f.id === id).change, c, `${id} ${c}`);
      if (c === 'removed') assert.match(s, new RegExp(`data-family="${id.replace('.', '\\.')}"[^>]*aria-label="Region [^"]*, removed" data-change="removed"`)); } }
  // the view as it was: nothing marked
  assert.ok(layout(diff(SM, SM).model, V.id).families.every(f => !f.change));
});

// audit 60: a region's initial pseudostate dropped right of its composite, on a cell (enquiry's) where the composite's regions,
// stacked after the cells are settled, grow over the composite beside it: no pin near it is clean, so the pin is dropped and
// the pseudostate takes a slot as one with no pin does (a copy of the gallery model in tests/fixtures/)
test('audit 60: a pseudostate pinned where its composite would lie over another is drawn with no box over another', () => {
  const g = JSON.parse(readFileSync(new URL('fixtures/order-states.json', import.meta.url))), vid = g.views[0].id, g0 = layout(g, vid), at = g0.byId.enquiry;
  const m = apply(g, [{ op: 'set', view: vid, path: ['layout', 'parcel-start'], value: [at.col, at.row] }]);
  assert.deepEqual(check(m, vid).map(p => p.message).filter(x => /overlap|lies over/.test(x)), []);
});

// audit 61: with that pin in the model (dropped, as above), a drag of a state in the composite's other region to a cell it can
// take was ignored: every pin in the composite that clashed was dropped with it. The pins are dropped one at a time first
test('audit 61: a clean drag in a composite holding a pin that cannot be met is kept', () => {
  const g = JSON.parse(readFileSync(new URL('fixtures/order-states.json', import.meta.url))), vid = g.views[0].id, at = layout(g, vid).byId.enquiry;
  const m1 = apply(g, [{ op: 'set', view: vid, path: ['layout', 'parcel-start'], value: [at.col, at.row] }]);
  const m2 = apply(m1, [{ op: 'set', view: vid, path: ['layout', 'captured'], value: [6, 1] }]), n = layout(m2, vid).byId.captured;
  assert.deepEqual([n.col, n.row], [6, 1]); assert.deepEqual(check(m2, vid).map(p => p.message).filter(x => !/ cross$/.test(x)), []);
});

// audit 61: the Payment region's initial pseudostate dragged right of (or under) its composite kept its pin, and its line ran
// through the region's title and along its border: pinsClear weighs those as check() does, past what the view says with no pin
test('audit 61: a region\'s initial pseudostate pinned outside its composite leaves no line across a title or along a border', () => {
  const g = JSON.parse(readFileSync(new URL('fixtures/order-states.json', import.meta.url))), vid = g.views[0].id;
  for (const q of [[7, 2], [5, 2]]) { const m = apply(g, [{ op: 'set', view: vid, path: ['layout', 'payment-start'], value: q }]);
    assert.deepEqual(check(m, vid).map(p => p.message).filter(x => !/ cross$/.test(x)), [], JSON.stringify(q)); }
});

// audit 71: laid out down, a region with three transitions between its two states fanned them out across the pair, labels and
// all, and grew its box over its sibling region's initial pseudostate; a typed box took any card it lay over for its own
// (layered.js owns), so the two regions were never moved apart (check(): R1 over R2's card, the two regions overlap). A typed
// box holds no card of a sibling box: none of these, nor of generated composites of two or three regions, overlaps another
test('audit 71: regions never overlap, a region with three labelled transitions between two states, laid out each way', () => {
  const T3 = (id, from, to, props) => ({ id, type: 'uml.Transition', from, to, props });
  const nodes = [{ id: 's3', type: 'uml.State', label: 'State s3', members: [{ id: 's3.r1', type: 'uml.Region', label: 'R1' }, { id: 's3.r2', type: 'uml.Region', label: 'R2' }] },
    { id: 's6', type: 'uml.State', label: 'State s6', parent: 's3.r1' }, { id: 's7', type: 'uml.State', label: 'State s7', parent: 's3.r1' },
    { id: 's3.r2i', type: 'uml.Pseudostate', parent: 's3.r2', props: { kind: 'initial' } }];
  const edges = [T3('e12', 's6', 's7', {}), T3('e16', 's7', 's6', { trigger: 'timeout', guard: 'ok' }), T3('e17', 's6', 's7', { trigger: 'timeout', guard: 'ok', effect: 'act' })];
  const view = direction => [{ id: 'v', diagram: 'uml.state-machine', title: 'U', nodeIds: nodes.map(n => n.id), direction }];
  for (const direction of ['down', 'right', 'up', 'left']) assert.deepEqual(check({ schemaVersion: 2, title: 't', root: 'v', nodes, edges, views: view(direction) }, 'v').map(p => p.message), [], direction);
  let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff, pick = a => a[Math.floor(rnd() * a.length)], bad = [];
  const labs = [{}, { trigger: 'timeout', guard: 'ok' }, { trigger: 'timeout', guard: 'ok', effect: 'act' }, { trigger: 'go' }, { trigger: 'a longer trigger name', effect: 'log it' }];
  for (let it = 0; it < 40; it++) {
    const R = 2 + Math.floor(rnd() * 2), ns = [{ id: 's', type: 'uml.State', label: 'S', members: [...Array(R)].map((_, i) => ({ id: 's.r' + i, type: 'uml.Region', label: 'R' + i })) }], es = []; let c = 0;
    for (let r = 0; r < R; r++) { const k = Math.floor(rnd() * 3) + 1, ids = [];
      if (rnd() < 0.6) { ns.push({ id: 'i' + r, type: 'uml.Pseudostate', parent: 's.r' + r, props: { kind: 'initial' } }); ids.push('i' + r); }
      for (let q = 0; q < k; q++) { const id = 'x' + r + q; ns.push({ id, type: 'uml.State', label: 'State ' + id, parent: 's.r' + r }); ids.push(id); }
      const st = ids.filter(i => i[0] === 'x'); if (ids[0][0] === 'i') es.push(T3('e' + c++, ids[0], st[0], {}));
      const m = Math.floor(rnd() * 4); for (let q = 0; q < m && st.length > 1; q++) { const a = pick(st), b = pick(st.filter(x => x !== a)); es.push(T3('e' + c++, a, b, { ...pick(labs) })); } }
    for (const direction of ['down', 'right']) { const m = { schemaVersion: 2, title: 't', root: 'v', nodes: ns, edges: es, views: [{ id: 'v', diagram: 'uml.state-machine', title: 'U', nodeIds: ns.map(n => n.id), direction }] };
      check(m, 'v').filter(p => / overlap$| lies over /.test(p.message)).forEach(p => bad.push(`#${it} ${direction}: ${p.message}`)); } }
  assert.deepEqual(bad, []);
});

// audit 72: audit 71's rule covered only boxes of one parent. Laid out down, two top-level composite states side by side,
// the first with two labelled transitions between the same two states, fanned out across the pair: its box grew over the
// second composite's cards and took them (a box with no parent took any card it lay over), and the two overlapped. So did two
// regions when each held a nested composite: the card's own box was the nested one, not a box beside the region. A typed box
// now holds no card of any box on whose chain a box beside it lies, at any depth and at the top level too
test('audit 72: composite states and regions never overlap, at the top level and nested two and three deep, laid out each way', () => {
  const T3 = (id, from, to, props = {}) => ({ id, type: 'uml.Transition', from, to, props });
  const st = (id, label, parent, members) => ({ id, type: 'uml.State', label, ...(parent && { parent }), ...(members && { members }) });
  const init = (id, parent) => ({ id, type: 'uml.Pseudostate', parent, props: { kind: 'initial' } });
  const views = (nodes, direction) => [{ id: 'v', diagram: 'uml.state-machine', title: 'U', nodeIds: nodes.map(n => n.id), ...(direction && { direction }) }];
  const clean = (nodes, edges, what) => { for (const direction of [undefined, 'down', 'right', 'up', 'left'])
    assert.deepEqual(check({ schemaVersion: 2, title: 't', root: 'v', nodes, edges, views: views(nodes, direction) }, 'v').map(p => p.message).filter(x => !/ cross$/.test(x)), [], `${what} ${direction}`); };
  // two top-level composites
  const top = [st('ordering', 'Ordering'), init('oi', 'ordering'), st('waiting', 'Waiting', 'ordering'), st('cancelled', 'Cancelled', 'ordering'),
    st('shipping', 'Shipping'), init('si', 'shipping'), st('packing', 'Packing', 'shipping')];
  clean(top, [T3('t1', 'oi', 'waiting'), T3('t2', 'waiting', 'cancelled', { trigger: 'timeout', guard: 'unpaid', effect: 'notify' }), T3('t3', 'waiting', 'cancelled', { trigger: 'cancel requested', effect: 'log it' }), T3('t4', 'si', 'packing')], 'top level');
  // two regions, each holding a composite with regions of its own
  const R = (id, label) => ({ id, type: 'uml.Region', label });
  const nested = [st('order', 'Order', null, [R('order.pay', 'Payment'), R('order.ship', 'Fulfilment')]), st('waiting', 'Waiting', 'order.pay'),
    st('auth', 'Authorising', 'order.pay', [R('auth.card', 'Card'), R('auth.fraud', 'Fraud check')]), st('charging', 'Charging', 'auth.card'), st('scoring', 'Scoring', 'auth.fraud'),
    st('shipping', 'Shipping', 'order.ship', [R('shipping.main', 'Main')]), init('ship-start', 'shipping.main')];
  clean(nested, [T3('t1', 'waiting', 'auth', { trigger: 'pay' })], 'nested regions');
  // generated: composites of two or three regions, nested up to three deep, one to three of them at the top level
  let seed = 9; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff, pick = a => a[Math.floor(rnd() * a.length)], bad = [];
  const labs = [{}, { trigger: 'timeout', guard: 'ok' }, { trigger: 'timeout', guard: 'ok', effect: 'act' }, { trigger: 'go' }, { trigger: 'a longer trigger name', effect: 'log it' }];
  for (let it = 0; it < 30; it++) {
    const ns = [], es = []; let c = 0, sid = 0;
    const comp = (parent, depth, regions) => { const id = 'c' + sid++, k = regions ? 2 + Math.floor(rnd() * 2) : 0;
      ns.push(st(id, 'Comp ' + id, parent, k ? [...Array(k)].map((_, i) => R(id + '.r' + i, 'R' + i)) : undefined));
      for (const box of k ? [...Array(k)].map((_, i) => id + '.r' + i) : [id]) { const xs = [];
        if (rnd() < 0.6) { const i = 'i' + sid++; ns.push(init(i, box)); xs.push(i); }
        for (let q = 1 + Math.floor(rnd() * 3); q > 0; q--) xs.push(depth < 2 && rnd() < 0.3 ? comp(box, depth + 1, rnd() < 0.7) : (ns.push(st('x' + sid, 'State x' + sid, box)), 'x' + sid++));
        if (xs.length > 1 && xs[0][0] === 'i') es.push(T3('e' + c++, xs[0], xs[1]));
        const ss = xs.filter(x => x[0] !== 'i'); for (let q = Math.floor(rnd() * 4); q > 0 && ss.length > 1; q--) { const a = pick(ss), b = pick(ss.filter(x => x !== a)); es.push(T3('e' + c++, a, b, { ...pick(labs) })); } }
      return id; };
    for (let q = 1 + Math.floor(rnd() * 3); q > 0; q--) comp(null, 0, rnd() < 0.6);
    for (const direction of ['down', 'right']) { const m = { schemaVersion: 2, title: 't', root: 'v', nodes: ns, edges: es, views: views(ns, direction) };
      check(m, 'v').filter(p => / overlap$| lies over /.test(p.message)).forEach(p => bad.push(`#${it} ${direction}: ${p.message}`)); } }
  assert.deepEqual(bad, []);
});

// audit 77: the Owner field, a drop and move_to_box (edits.owner) refuse a move that brings an error (initial-one,
// history-owner, fork-join) or makes a transition one the view does not draw (composite-inner) or one across two regions
// (region-cross), in the rule's words, as a drop into a box (stMoveTo) does; the Owner field leaves such owners out
async function dropInto(m, vid, id, into, from) {
  await import('../src/typed/edit.js');
  const { typedEditor } = await import('../src/canvas/edit.js');
  const got = [], status = [];
  const I = typedEditor({ root: { addEventListener() {} }, stage: { addEventListener() {} }, can: () => true, say() {}, status: s => status.push(s), emit: c => got.push(...c), view: () => vid, model: () => m,
    picked: () => [], sel: () => null, geo: () => ({ byId: {}, nodes: [], edges: [], families: [] }), cam: () => null, focus() {}, touch() {} });
  const ok = I.drop({ id, x: 0, y: 0, w: 100, h: 40, col: 0, row: 0 }, { x: 50, y: 20, col: 0, row: 0 }, into, from);
  return { ok, got, status };
}
test('audit 77: a move that brings an error or stops a transition being drawn is refused by the Owner field, a drop and move_to_box; the Owner field leaves it out', async () => {
  const tr = (id, from, to) => ({ id, type: 'uml.Transition', from, to });
  const m = { schemaVersion: 2, nodes: [{ id: 'i', type: 'uml.Pseudostate', props: { kind: 'initial' } }, { id: 'a', type: 'uml.State', label: 'A' }, { id: 'c', type: 'uml.State', label: 'C' },
    { id: 'c1', type: 'uml.State', label: 'C1', parent: 'c' }, { id: 'f', type: 'uml.Pseudostate', props: { kind: 'fork' } },
    { id: 'o', type: 'uml.State', label: 'O', members: [{ id: 'r1', type: 'uml.Region' }, { id: 'r2', type: 'uml.Region' }] },
    { id: 'x', type: 'uml.State', label: 'X', parent: 'r1' }, { id: 'y', type: 'uml.State', label: 'Y', parent: 'r2' }, { id: 'z', type: 'uml.State', label: 'Z' },
    { id: 'ci', type: 'uml.Pseudostate', parent: 'c', props: { kind: 'initial' } }, { id: 'h', type: 'uml.Pseudostate', parent: 'c', props: { kind: 'deepHistory' } }],
  edges: [tr('t0', 'i', 'a'), tr('t1', 'a', 'c'), tr('t2', 'c', 'a'), tr('t3', 'a', 'f'), tr('t4', 'f', 'x'), tr('t5', 'f', 'y'), tr('t6', 'ci', 'c1')],
  views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds: ['i', 'a', 'c', 'c1', 'f', 'o', 'x', 'y', 'z', 'ci', 'h'] }] }, V7 = m.views[0];
  const errs = x => validate(x).filter(p => p.level === 'error').map(p => p.message);
  assert.deepEqual(errs(m), []);
  const own = (id, parent) => T.edits.owner(m, V7, id, parent);
  assert.match(own('a', 'c').error ?? '', /^composite-inner: t1 joins "A" and "C", which one holds: it is not drawn$/, 'into a composite it has a transition to');
  assert.match(own('y', 'r1').error ?? '', /^fork-join: the targets of "Fork f" /, 'a fork target into the other region');
  assert.match(own('f', 'r1').error ?? '', /^region-cross: t5 /, 'the fork into one region: its other line crosses');
  assert.match(own('ci', null).error ?? '', /^initial-one: the top has 2 initial pseudostates/, 'an initial to none');
  assert.match(own('h', null).error ?? '', /^history-owner: /, 'a history to none');
  assert.match(own('z', 'o').error ?? '', /region-mixed/, 'directly in a state with regions');
  for (const [id, parent] of [['z', 'c'], ['z', 'r1'], ['c1', null], ['z', null], ['a', null]]) assert.equal(own(id, parent), null, `${id} -> ${parent}: the default`);
  assert.deepEqual(errs(apply(m, [{ op: 'reparent', id: 'z', parent: 'c' }])), []);
  // the Owner field: what it offers is what the hook takes
  const ids = id => T.owners(m, node(m, id), V7).map(o => o.id);
  assert.ok(!ids('a').includes('c') && ids('a').includes('z'), 'A: not into C');
  assert.ok(!ids('y').includes('r1'), 'Y: not into the region of the fork\'s other target');
  for (const n of m.nodes) for (const o of T.owners(m, n, V7)) if (o.id !== n.parent) assert.equal(own(n.id, o.id), null, `${n.id} -> ${o.id} offered`);
  // a drop out of every box asks the owner hook; one into a box, stMoveTo, refuses the same moves
  const d = await dropInto(m, 'v', 'ci', null, 'c');
  assert.equal(d.ok, false); assert.deepEqual(d.got, []); assert.match(d.status[0] ?? '', /^initial-one: /);
  assert.deepEqual((await dropInto(m, 'v', 'c1', null, 'c')).got.filter(c => c.op === 'reparent'), [{ op: 'reparent', id: 'c1', parent: null }]);
  const geo = { families: [{ id: 'c', x: 0, y: 0, w: 200, h: 200 }] };
  assert.match(T.edits.moveTo(m, V7, 'a', { pt: [100, 100], geo }).error ?? '', /^composite-inner: t1 /);
  assert.deepEqual(T.edits.moveTo(m, V7, 'z', { pt: [100, 100], geo }), [{ op: 'reparent', id: 'z', parent: 'c' }]);
  // every state machine view of every example: no Owner choice nor none the hook takes brings an error, a composite-inner or a region-cross
  const files = [...['examples', 'examples/types'].flatMap(d => readdirSync(new URL(`../${d}/`, import.meta.url)).filter(f => f.endsWith('.json')).map(f => `../${d}/${f}`)), '../tests/fixtures/integration.json'];
  let tried = 0, refused = 0;
  for (const f of files) { const x = JSON.parse(readFileSync(new URL(f, import.meta.url)));
    for (const v of (x.views || []).filter(v => v && v.diagram === 'uml.state-machine')) { const key = p => p.rule + ' ' + p.ids.join(' '), bad = p => p.level === 'error' || ['composite-inner', 'region-cross'].includes(p.rule), was = new Set(T.validate(x, v).filter(bad).map(key)); // the view's own rules: validate() asks every view of the atlas
      for (const n of x.nodes.filter(n => (v.nodeIds || []).includes(n.id))) for (const p of [...(T.owners(x, n, v) || []).map(o => o.id), null]) { if ((n.parent ?? null) === p) continue;
        if (p == null && T.edits.owner(x, v, n.id, p)) { refused++; continue; } tried++; // an offered owner is one the hook takes (asked above)
        assert.deepEqual(T.validate(apply(x, [{ op: 'reparent', id: n.id, parent: p }]), v).filter(q => bad(q) && !was.has(key(q))).map(q => q.message), [], `${f} ${n.id} -> ${p}`); } } }
  assert.ok(tried > 500 && refused > 0, `${tried} moves taken, ${refused} refused`);
});

// audit 78 finding 6: two transitions from the last state back to the first (cancel, timeout) crossed the forward transitions
// laid out right and each other laid out down; and two returns each two states back that overlap (State 2 to State 0, State 3
// to State 1) crossed either way, both going over the top. Lines round a state between two on their row now go over and under
// it by turns (layoutTyped's second try, FAR in src/layout/layered.js)
test('audit 78: returns from the last state to the first, and returns two states back that overlap, draw with no crossing, right and down', () => {
  const S = (id, label) => ({ id, type: 'uml.State', label }), Tr = (id, from, to, trigger) => ({ id, type: 'uml.Transition', from, to, ...(trigger ? { props: { trigger } } : {}) });
  const run = (nodes, edges) => ['right', 'down'].map(direction => { const m = { schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'uml.state-machine', direction, nodeIds: nodes.map(n => n.id) }] };
    assert.deepEqual(validate(m).filter(p => p.level === 'error'), [], direction); return [direction, check(m, 'v').map(p => p.message)]; });
  const ns = [{ id: 'i', type: 'uml.Pseudostate', props: { kind: 'initial' } }, S('idle', 'Idle'), S('running', 'Running'), S('paused', 'Paused')];
  const es = [Tr('t0', 'i', 'idle'), Tr('a', 'idle', 'running', 'start'), Tr('b', 'running', 'paused', 'pause'), Tr('c', 'paused', 'idle', 'cancel'), Tr('d', 'paused', 'idle', 'timeout')];
  assert.deepEqual(run(ns, es), [['right', []], ['down', []]], 'Idle, Running, Paused: cancel and timeout back to Idle');
  for (const [k, backs] of [[4, [[2, 0], [3, 1]]], [5, [[3, 1], [4, 2]]], [4, [[3, 1], [2, 0]]], [6, [[4, 2], [3, 1]]]]) {
    const nodes = [{ id: 'i', type: 'uml.Pseudostate', props: { kind: 'initial' } }, ...Array.from({ length: k }, (_, j) => S('s' + j, 'State ' + j)), { id: 'f', type: 'uml.FinalState' }];
    const edges = [Tr('t0', 'i', 's0'), ...Array.from({ length: k - 1 }, (_, j) => Tr('n' + j, 's' + j, 's' + (j + 1), 'next' + j)), Tr('fin', 's' + (k - 1), 'f', 'done'), ...backs.map(([x, y], j) => Tr('b' + j, 's' + x, 's' + y, 'back' + j))];
    assert.deepEqual(run(nodes, edges), [['right', []], ['down', []]], `${k} states, back ${JSON.stringify(backs)}`); }
});

// audit 79 findings 1 and 2: a chain whose last state returns to the first and to the second crossed its two returns, laid out
// right (the outer return found no track below the inner one, the grid's lines merged into the row's gap line) and down (the
// inner return turned between its card and the outer return's run out); and a state with a line to each of two linked states,
// with an initial and a final state, sent the line to the far state over the near one and back under it, across the line to
// the near state. FAR (src/layout/layered.js) keeps a track beside a line that goes round, holds a return's run out until it is
// routed, keeps the lines to level cards in the middle of the side, and moves the line that climbs most for its run
test('audit 79: returns from the last state to the first and the second draw with no crossing, right and down', () => {
  const S = (id, label) => ({ id, type: 'uml.State', label }), Tr = (id, from, to, trigger) => ({ id, type: 'uml.Transition', from, to, ...(trigger ? { props: { trigger } } : {}) });
  const run = (nodes, edges, direction) => { const m = { schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'uml.state-machine', ...(direction ? { direction } : {}), nodeIds: nodes.map(n => n.id) }] };
    assert.deepEqual(validate(m).filter(p => p.level === 'error'), [], direction); return check(m, 'v').map(p => p.message); };
  for (const k of [4, 5, 6, 7, 8, 10]) for (const init of [false, true]) for (const trig of [false, true]) for (const direction of ['right', 'down']) {
    const nodes = [...(init ? [{ id: 'i', type: 'uml.Pseudostate', props: { kind: 'initial' } }] : []), ...Array.from({ length: k }, (_, j) => S('s' + j, 'State ' + j))];
    const edges = [...(init ? [Tr('t0', 'i', 's0')] : []), ...Array.from({ length: k - 1 }, (_, j) => Tr('n' + j, 's' + j, 's' + (j + 1), trig && 'next' + j)),
      Tr('r1', 's' + (k - 1), 's0', trig && 'cancel'), Tr('r2', 's' + (k - 1), 's1', trig && 'retry')];
    assert.deepEqual(run(nodes, edges, direction), [], `${k} states${init ? ', an initial state' : ''}${trig ? ', triggers' : ''}, ${direction}`); }
});
test('audit 79: a state with lines to two linked states, an initial and a final state, draws with no crossing', () => {
  const S = (id, label) => ({ id, type: 'uml.State', label }), Tr = (id, from, to) => ({ id, type: 'uml.Transition', from, to });
  const run = (nodes, edges, direction) => { const m = { schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'uml.state-machine', ...(direction ? { direction } : {}), nodeIds: nodes.map(n => n.id) }] };
    assert.deepEqual(validate(m).filter(p => p.level === 'error'), [], direction); return check(m, 'v').map(p => p.message); };
  const nodes = [{ id: 'i', type: 'uml.Pseudostate', props: { kind: 'initial' } }, S('s0', 's0'), S('s1', 's1'), S('s2', 's2'), { id: 'f', type: 'uml.FinalState' }];
  const edges = [Tr('t0', 'i', 's0'), { ...Tr('a', 's2', 's0'), label: 'ev0' }, { ...Tr('b', 's2', 's1'), label: 'ev1' }, Tr('c', 's1', 's0'), Tr('tf', 's2', 'f')];
  for (const direction of [undefined, 'right', 'down']) assert.deepEqual(run(nodes, edges, direction), [], `s2 to s0 and s1, ${direction || 'own direction'}`);
});

// audit 81: laid out down, a loop back into the first state (Idle, Running, Paused, back to Idle) drew its return across the
// first state's other exit (Idle to Failed): the return came in under Idle round a label, past the exit's port. A line that still
// crosses another has an end tried on each other side of its card (dg.endSides, layered.js), and the layout kept only where check()
// finds less (layoutTyped). Every 4-state machine of 4 labelled transitions besides the initial one, each state reached from it, draws clean each way
test('audit 81: a loop back into the first state past its side exit, and every 4-state machine of 4 transitions, draw with no crossing', () => {
  const machine = (es, direction) => { const ids = [...new Set(es.flat())];
    const nodes = [{ id: 'i', type: 'uml.Pseudostate', props: { kind: 'initial' } }, ...ids.map(n => ({ id: n, type: 'uml.State', label: n }))];
    const edges = [['i', es[0][0]], ...es].map(([f, t], k) => ({ id: 't' + k, type: 'uml.Transition', from: f, to: t, ...(k ? { props: { trigger: 'event ' + k } } : {}) }));
    return { schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds: nodes.map(n => n.id), ...(direction ? { direction } : {}) }] }; };
  const loop = [['Idle', 'Failed'], ['Idle', 'Running'], ['Running', 'Paused'], ['Paused', 'Idle']];
  for (const d of [undefined, 'right', 'down']) assert.deepEqual(check(machine(loop, d), 'v').map(p => p.message), [], String(d));
  const S = ['S0', 'S1', 'S2', 'S3'], pairs = S.flatMap(a => S.filter(b => b !== a).map(b => [a, b])), bad = [];
  const pick = (k, from, cur) => (cur.length === k ? [cur] : pairs.slice(from).flatMap((p, i) => pick(k, from + i + 1, [...cur, p])));
  for (const es of pick(4, 0, [])) { const seen = new Set(['S0']); let grew = true; while (grew) { grew = false; es.forEach(([a, b]) => { if (seen.has(a) && !seen.has(b)) { seen.add(b); grew = true; } }); }
    if (seen.size < 4 || es[0][0] !== 'S0') continue; // every state reached from the initial pseudostate, which goes into S0
    for (const d of [undefined, 'right', 'down']) { const c = check(machine(es, d), 'v'); if (c.length) bad.push(`${d}: ${es.map(e => e.join('>')).join(' ')}: ${c[0].message}`); } }
  assert.deepEqual(bad, []);
});

test('Mermaid stateDiagram-v2 composite substates lay out in <= 16x time for 4x size, TB and LR (timed)', async () => {
  const { performance } = await import('node:perf_hooks');
  const { readMermaidState } = await import('../src/readers/mermaid-state.js');
  const mk = (n, dir) => {
    const lines = ['stateDiagram-v2', ...(dir === 'LR' ? ['  direction LR'] : [])];
    for (let i = 0; i < n; i++) lines.push(`  state S${i} {`, `    s${i}a --> s${i}b`, '  }');
    const r = readMermaidState(lines.join('\n'));
    return { model: r.model, vid: r.model.views[0].id };
  };
  const best = (n, dir, k) => { let b = Infinity, g; for (let i = 0; i < k; i++) { const { model, vid } = mk(n, dir), t = performance.now(); g = layout(model, vid); b = Math.min(b, performance.now() - t); } return [b, g]; };
  for (const [dir, q] of [['TB', 150], ['LR', 100]]) {
    const w = mk(10, dir); layout(w.model, w.vid);
    const [tq] = best(q, dir, 3), [tf, g] = best(4 * q, dir, 2);
    const ratio = tf / Math.max(tq, 1);
    console.log(`# state-${dir} ${q}=${tq.toFixed(1)}ms ${4 * q}=${tf.toFixed(1)}ms (${ratio.toFixed(2)}x)`);
    assert.ok(g.edges.every(e => Array.isArray(e.pts) && e.pts.length >= 2), `${dir}: every edge routed`);
    assert.ok(ratio <= 16, `${dir}: expected <= 16x for 4x size, got ${ratio.toFixed(2)}x (${tq.toFixed(1)}ms -> ${tf.toFixed(1)}ms)`);
  }
});

test('tablesOf() scales near-linearly on uml.state-machine with composite states and transitions (audit 84 #9) (timed)', () => {
  const mk = n => {
    const nodes = [{ id: 'comp', type: 'uml.State', label: 'Session' }, { id: 'p0', type: 'uml.Pseudostate', props: { kind: 'initial' }, parent: 'comp' }];
    const edges = [{ id: 't0', type: 'uml.Transition', from: 'p0', to: 's0' }];
    for (let i = 0; i < n; i++) {
      nodes.push({ id: `s${i}`, type: 'uml.State', label: `State ${i}`, parent: 'comp', props: i === 0 ? { entry: 'init()' } : undefined });
      if (i > 0) edges.push({ id: `t${i}`, type: 'uml.Transition', from: `s${i - 1}`, to: `s${i}`, label: `ev${i}` });
    }
    return { schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds: nodes.map(x => x.id), edgeIds: edges.map(x => x.id) }] };
  };
  const prep = n => {
    const m = mk(n), ctx = mapContext(m), v = ctx.V.v;
    const g = { nodes: m.nodes.map(x => ({ id: x.id, label: x.label })), edges: ctx.viewEdges(v).map(e => ({ _id: e._id, from: e.from, to: e.to, wk: 'calls' })) };
    tablesOf(ctx, v, g);
    return [ctx, v, g];
  };
  const q = prep(500), f = prep(2000);
  let tq = Infinity, tf = Infinity, out;
  for (let i = 0; i < 4; i++) {
    let t = performance.now(); tablesOf(...q); tq = Math.min(tq, performance.now() - t);
    t = performance.now(); out = tablesOf(...f); tf = Math.min(tf, performance.now() - t);
  }
  const ratio = tf / Math.max(tq, 1);
  assert.equal(out[0].rows.length, 2002);
  assert.match(out[0].rows[0], /Composite state/);
  assert.match(out[0].rows[2], /entry \/ init\(\)/);
  assert.equal(out[1].rows.length, 2000);
  assert.ok(ratio < 8, `expected < 8x for 4x size, got ${ratio.toFixed(2)}x (${tq.toFixed(2)}ms -> ${tf.toFixed(2)}ms)`);
});

test('audit 86 [7]: stRemove with fromModel=false hides shown substates of a model region or returns { error } when none are shown', () => {
  const m = {
    schemaVersion: 2,
    nodes: [
      {
        id: 'comp', type: 'uml.State', label: 'Comp',
        members: [
          { id: 'r1', type: 'uml.Region', label: 'R1' },
          { id: 'r2', type: 'uml.Region', label: 'R2' },
          { id: 'rEmpty', type: 'uml.Region', label: 'Empty' },
        ],
      },
      { id: 's1', type: 'uml.State', label: 'S1', parent: 'r1' },
      { id: 's2', type: 'uml.State', label: 'S2', parent: 'r1' },
      { id: 's3', type: 'uml.State', label: 'S3', parent: 'r2' },
    ],
    edges: [{ id: 'e1', type: 'uml.Transition', from: 's1', to: 's2' }],
    views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds: ['comp', 's1', 's2', 's3'], edgeIds: ['e1'] }],
  };
  const view = m.views[0];

  // Selecting only a model region with shown substates hides its substates (never emits hide on r1)
  const r1Only = T.edits.remove(m, view, ['r1'], false);
  assert.deepEqual(r1Only.commands, [{ op: 'hide', id: 's1', view: 'v' }, { op: 'hide', id: 's2', view: 'v' }]);
  assert.match(r1Only.say, /region R1/);
  const afterR1 = apply(m, r1Only.commands);
  assert.deepEqual(afterR1.views[0].nodeIds, ['comp', 's3']);
  assert.ok(afterR1.nodes[0].members.some(x => x.id === 'r1'));

  // Selecting composite state + region emits no hide on r1 and hides composite + all substates cleanly
  const compAndR1 = T.edits.remove(m, view, ['comp', 'r1'], false);
  assert.ok(!compAndR1.commands.some(c => c.id === 'r1'));
  assert.deepEqual(compAndR1.commands.map(c => c.id), ['comp', 's1', 's2', 's3']);
  const afterAll = apply(m, compAndR1.commands);
  assert.deepEqual(afterAll.views[0].nodeIds, []);

  // Model region holding the only explicitly selected substate skips region without failing apply()
  const r2AndS3 = T.edits.remove(m, view, ['r2', 's3'], false);
  assert.deepEqual(r2AndS3.commands, [{ op: 'hide', id: 's3', view: 'v' }]);
  assert.deepEqual(apply(m, r2AndS3.commands).views[0].nodeIds, ['comp', 's1', 's2']);

  // Empty model region (no shown children) returns clear { error } rather than emitting invalid hide
  const emptyErr = T.edits.remove(m, view, ['rEmpty'], false);
  assert.match(emptyErr.error, /Empty.*member of Comp.*Shift \+ Delete/s);

  // Shift + Delete (fromModel=true) still deletes the model region and counts its held elements
  const delR1 = T.edits.remove(m, view, ['r1'], true);
  assert.deepEqual(delR1, { commands: [{ op: 'delete', id: 'r1' }], say: 'Deleted region R1 and the 2 elements it held' });
});

const runEditCliState = (model, steps) => JSON.parse(execFileSync('node', [fileURLToPath(new URL('../umlimator_edit.mjs', import.meta.url))], {
  input: JSON.stringify({ model, steps }), encoding: 'utf8',
}));

test('audit 87 [9]: uml.Comment cannot be nested in uml.State or uml.Region and never turns simple states composite', () => {
  const m = {
    schemaVersion: 2,
    nodes: [
      { id: 's1', type: 'uml.State', label: 'SimpleState' },
      { id: 's0', type: 'uml.State', label: 'Outer', members: [{ id: 'r1', type: 'uml.Region', label: 'R1' }] },
      { id: 'sub', type: 'uml.State', label: 'Sub', parent: 'r1' },
      { id: 'cmt', type: 'uml.Comment', label: 'A note' },
    ],
    edges: [{ id: 'cl1', type: 'uml.CommentLink', from: 'cmt', to: 's1' }],
    views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds: ['s1', 's0', 'sub', 'cmt'], edges: ['cl1'] }],
  };
  const v = m.views[0];
  assert.equal(T.owners(m, m.nodes[3]), null);

  for (const box of ['s1', 'r1', 's0']) {
    assert.match(T.edits.owner(m, v, 'cmt', box).error, /^owner-kinds:.*comment/);
    const cli = runEditCliState(m, [{ tool: 'move_to_box', view: 'v', id: 'cmt', box }]);
    assert.match(cli.error, /^move_to_box: owner-kinds:/);
    const addBox = runEditCliState(m, [{ tool: 'add_card', view: 'v', type: 'Comment', label: 'New note', box }]);
    assert.match(addBox.error, /^move_to_box: owner-kinds:/);
  }
  const g0 = layout(m, 'v'), f0 = g0.families.find(f => f.id === 's0');
  assert.match(T.edits.moveTo(m, v, 'cmt', { pt: [f0.x + 10, f0.y + 10], geo: g0 }).error, /^owner-kinds:/);
  // Multi-region composite state has region families; dropping onto either the region or composite state refuses with owner-kinds (never region-mixed)
  const twoReg = {
    schemaVersion: 2,
    nodes: [
      { id: 's0', type: 'uml.State', label: 'Outer', members: [{ id: 'r1', type: 'uml.Region', label: 'R1' }, { id: 'r2', type: 'uml.Region', label: 'R2' }] },
      { id: 'sub1', type: 'uml.State', label: 'Sub1', parent: 'r1' },
      { id: 'sub2', type: 'uml.State', label: 'Sub2', parent: 'r2' },
      { id: 'cmt', type: 'uml.Comment', label: 'A note' },
    ],
    edges: [],
    views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds: ['s0', 'sub1', 'sub2', 'cmt'] }],
  };
  const g2 = layout(twoReg, 'v'), fs0 = g2.families.find(f => f.id === 's0'), fr1 = g2.families.find(f => f.id === 'r1');
  assert.match(T.edits.moveTo(twoReg, twoReg.views[0], 'cmt', { pt: [fs0.x + 2, fs0.y + 2], geo: g2 }).error, /^owner-kinds:/);
  assert.match(T.edits.moveTo(twoReg, twoReg.views[0], 'cmt', { pt: [fr1.x + 10, fr1.y + 10], geo: g2 }).error, /^owner-kinds:/);

  // Hand-edited nested Comment: flagged with owner-kinds (not region-mixed/composite-entry), simple state stays simple, CommentLink stays drawn
  for (const parent of ['s1', 'r1', 's0']) {
    const bad = structuredClone(m);
    bad.nodes.find(n => n.id === 'cmt').parent = parent;
    const probs = validate(bad).filter(p => p.ids.includes('cmt'));
    assert.deepEqual(probs.map(p => [p.level, p.rule]), [['error', 'owner-kinds']], `parent=${parent}`);
    assert.equal(validate(bad).some(p => p.rule === 'region-mixed'), false);
    assert.equal(T.edits.owner(bad, bad.views[0], 'cmt', null), null);
    assert.deepEqual(T.owners(bad, bad.nodes.find(n => n.id === 'cmt')), []);

    const hidden = structuredClone(bad);
    hidden.views[0].nodeIds = ['s1', 's0', 'sub'];
    assert.equal(validate(hidden).filter(p => p.rule === 'owner-kinds' && p.ids.includes('cmt')).length, 1);

    const g = layout(bad, 'v');
    assert.equal(g.families.some(f => f.id === 's1'), false, `s1 not composite family for parent=${parent}`);
    assert.equal(g.byId.s1.composite, false);
    assert.equal(g.byId.s1.aria, 'State SimpleState');
    assert.ok(g.edges.some(e => e.id === 'cl1'), 'CommentLink stays drawn');
    assert.doesNotMatch(describe(bad, 'v'), /Composite state SimpleState/);
    const ctx = mapContext(bad), [els] = tablesOf(ctx, ctx.V.v, g);
    assert.ok(els.rows.some(r => r.includes('<b>SimpleState</b></td><td>State</td>')));
  }

  // Comment owned in an external package view does not trigger stProblems owner-kinds (hidden or shown)
  for (const [ownerId, ownerType, ownerLabel] of [
    ['pkg', 'uml.Package', 'Pkg'],
    ['prof', 'uml.Profile', 'Conv'],
    ['req', 'sysml.Requirement', 'R1'],
  ]) {
    const multi = {
      schemaVersion: 2,
      nodes: [
        { id: ownerId, type: ownerType, label: ownerLabel },
        { id: 'ext', type: 'uml.Comment', label: 'ExtNote', parent: ownerId },
        { id: 's1', type: 'uml.State', label: 'S1' },
      ],
      edges: [],
      views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds: ['s1'] }],
    };
    assert.deepEqual(stProblems(multi, multi.views[0]).filter(p => p.rule === 'owner-kinds'), [], `hidden ${ownerType}`);

    const shownExt = structuredClone(multi);
    shownExt.views[0].nodeIds.push('ext');
    assert.deepEqual(stProblems(shownExt, shownExt.views[0]).filter(p => p.rule === 'owner-kinds'), [], `shown ${ownerType}`);
    assert.deepEqual(validate(shownExt).filter(p => p.level === 'error'), [], `validate ${ownerType}`);

    const bothShown = structuredClone(shownExt);
    bothShown.views[0].nodeIds.push(ownerId);
    assert.equal(stProblems(bothShown, bothShown.views[0]).filter(p => p.rule === 'owner-kinds' && p.ids.includes('ext')).length, 1, `bothShown ${ownerType}`);
  }

  // Multi-view use-case + behavioural models: moving shared Comment into Package on use-case view leaves 0 errors
  const multiAll = {
    schemaVersion: 2,
    nodes: [
      { id: 'pkg', type: 'uml.Package', label: 'Shop' },
      { id: 'act1', type: 'uml.Actor', label: 'Customer' },
      { id: 'cmt', type: 'uml.Comment', label: 'Shared note' },
      { id: 's0', type: 'uml.State', label: 'Idle' },
      { id: 'a0', type: 'uml.Action', label: 'Do' },
      { id: 'o0', type: 'uml.InitialNode' },
      { id: 'l0', type: 'uml.Lifeline', label: 'L0' },
    ],
    edges: [],
    views: [
      { id: 'v-uc', diagram: 'uml.use-case', nodeIds: ['pkg', 'act1', 'cmt'] },
      { id: 'v-st', diagram: 'uml.state-machine', nodeIds: ['s0', 'cmt'] },
      { id: 'v-act', diagram: 'uml.activity', nodeIds: ['a0', 'cmt'] },
      { id: 'v-ov', diagram: 'uml.interaction-overview', nodeIds: ['o0', 'cmt'] },
      { id: 'v-cm', diagram: 'uml.communication', nodeIds: ['l0', 'cmt'] },
    ],
  };
  const moved = runEditCliState(multiAll, [{ tool: 'move_to_box', view: 'v-uc', id: 'cmt', box: 'pkg' }]);
  assert.equal(moved.error, undefined, moved.error);
  assert.deepEqual(moved.problems.filter(p => p.level === 'error'), []);
  assert.deepEqual(validate(moved.model).filter(p => p.level === 'error'), []);
});

test('audit 87 [11]: stHide excludes view.subject and its member-holders on fromModel=false while hiding other elements cleanly', () => {
  const base = {
    schemaVersion: 2,
    nodes: [
      { id: 's0', type: 'uml.State', label: 'Outer', members: [{ id: 'r1', type: 'uml.Region', label: 'R1' }] },
      { id: 'a', type: 'uml.State', label: 'A', parent: 'r1' },
      { id: 'c', type: 'uml.State', label: 'C' },
    ],
    edges: [],
    views: [{ id: 'v', diagram: 'uml.state-machine', subject: 's0', nodeIds: ['s0', 'a', 'c'] }],
  };
  const v = base.views[0];

  // Composite view.subject selected with another state: only c is hidden, s0 and its substate a stay
  const rBoth = T.edits.remove(base, v, ['s0', 'c'], false);
  assert.deepEqual(rBoth.commands, [{ op: 'hide', id: 'c', view: 'v' }]);
  assert.match(rBoth.say, /kept Outer, the view's subject/);
  assert.deepEqual(apply(base, rBoth.commands).views[0].nodeIds, ['s0', 'a']);

  // CLI remove and typedEditor succeed instead of throwing in apply()
  const cli = runEditCliState(base, [{ tool: 'remove', view: 'v', ids: ['s0', 'c'], from_model: false }]);
  assert.equal(cli.error, undefined, cli.error);
  assert.deepEqual(cli.model.views[0].nodeIds, ['s0', 'a']);
  let emitted = null;
  const ed = typedEditor({
    root: { addEventListener() {} }, stage: { addEventListener() {} }, can: () => true, say() {}, status() {},
    emit: c => { emitted = c; }, view: () => 'v', model: () => base, picked: () => [], sel: () => null,
    geo: () => layout(base, 'v'), cam: () => null, focus() {}, touch() {},
  });
  ed.remove(false, ['s0', 'c']);
  assert.deepEqual(emitted, [{ op: 'hide', id: 'c', view: 'v' }]);
  assert.deepEqual(apply(base, emitted).views[0].nodeIds, ['s0', 'a']);

  // view.subject alone or with model region: open hides r1's shown substates without hiding s0; closed returns empty commands
  const rAlone = T.edits.remove(base, v, ['s0'], false);
  assert.deepEqual(rAlone.commands, []);
  assert.match(rAlone.say, /Kept Outer, the view's subject/);
  const rRegOpen = T.edits.remove(base, v, ['s0', 'r1'], false);
  assert.deepEqual(rRegOpen.commands, [{ op: 'hide', id: 'a', view: 'v' }]);
  assert.match(rRegOpen.say, /kept Outer, the view's subject/);
  assert.deepEqual(apply(base, rRegOpen.commands).views[0].nodeIds, ['s0', 'c']);
  const closed = structuredClone(base);
  closed.views[0].nodeIds = ['s0', 'c'];
  const rRegClosed = T.edits.remove(closed, closed.views[0], ['s0', 'r1'], false);
  assert.deepEqual(rRegClosed.commands, []);
  assert.match(rRegClosed.say, /Outer.*view's subject/s);

  // Region member as view.subject keeps outer state s0 and hides c
  const mRegSubj = structuredClone(base);
  mRegSubj.views[0].subject = 'r1';
  const rHolder = T.edits.remove(mRegSubj, mRegSubj.views[0], ['s0', 'c'], false);
  assert.deepEqual(rHolder.commands, [{ op: 'hide', id: 'c', view: 'v' }]);
  assert.match(rHolder.say, /which holds the view's subject/);

  // Shown substate as view.subject hides s0 cleanly while keeping substate a
  const mSubSubj = structuredClone(base);
  mSubSubj.views[0].subject = 'a';
  const rSub = T.edits.remove(mSubSubj, mSubSubj.views[0], ['s0'], false);
  assert.deepEqual(rSub.commands, [{ op: 'hide', id: 's0', view: 'v' }]);
  assert.match(rSub.say, /kept A, the view's subject/);
  assert.deepEqual(apply(mSubSubj, rSub.commands).views[0].nodeIds, ['a', 'c']);
});

test('audit 89 [8]: ST_TYPE.edits.rename edits uml.InternalTransition members via props.* without writing dead .label', () => {
  const newText = 'address changed / update billing address';
  const cmds = T.edits.rename(SM, V, 'placed.address', newText);
  assert.deepEqual(cmds, [{ op: 'set', id: 'placed.address', path: 'props.effect', value: 'update billing address' }]);
  const cli = runEditCliState(SM, [{ tool: 'rename', id: 'placed.address', label: newText }]);
  assert.equal(cli.error, undefined, cli.error);
  assert.deepEqual(cli.problems, []);
  const mem = node(cli.model, 'placed').members.find(m => m.id === 'placed.address');
  assert.equal(mem.label, undefined);
  assert.deepEqual(mem.props, { trigger: 'address changed', effect: 'update billing address' });
  assert.equal(layout(cli.model, 'order-life').byId.placed.acts.at(-1), newText);

  const stM = structuredClone(SM);
  node(stM, 'placed').members[0].props.stereotypes = ['signal'];
  assert.deepEqual(T.edits.rename(stM, stM.views[0], 'placed.address', '«signal» address changed [paid] / ship it'), [
    { op: 'set', id: 'placed.address', path: 'props.guard', value: 'paid' },
    { op: 'set', id: 'placed.address', path: 'props.effect', value: 'ship it' },
  ]);
  assert.match(T.edits.rename(SM, V, 'placed.address', 'entry / reserve books').error ?? '', /entry activity/);
  const bad = structuredClone(SM); node(bad, 'placed').members[0].props.trigger = 'bad [x';
  assert.match(T.edits.rename(bad, bad.views[0], 'placed.address', 'ok / done').error ?? '', /properties panel/);
});

test('audit 90 [8]: stHide and canvas fallback emit hides before deletes and skip cascaded edges', () => {
  const mkState = () => ({
    schemaVersion: 2,
    nodes: [
      { id: 's1', type: 'uml.State', label: 'S1', members: [{ id: 'r1', type: 'uml.Region', label: 'R1' }] },
      { id: 's2', type: 'uml.State', label: 'S2', parent: 'r1' },
      { id: 's3', type: 'uml.State', label: 'S3' },
    ],
    edges: [
      { id: 't1', type: 'uml.Transition', from: 's2', to: 'vs2', label: 'go' },
      { id: 't2', type: 'uml.Transition', from: 's2', to: 's3', label: 'stay' },
      { id: 'tChild', type: 'uml.Transition', from: 's2', to: 'vsChild', label: 'deep' },
    ],
    views: [{
      id: 'sv', diagram: 'uml.state-machine', nodeIds: ['s1', 's2', 's3', 'vs2', 'vsParent', 'vsChild'],
      nodes: [
        { id: 'vs2', type: 'uml.State', label: 'OwnSub', parent: 'r1' },
        { id: 'vsParent', type: 'uml.State', label: 'OwnComp', parent: 'r1' },
        { id: 'vsChild', type: 'uml.State', label: 'OwnInner', parent: 'vsParent' },
      ],
      edges: ['t1', 't2', 'tChild'],
    }],
  });
  const errorsOf = m => validate(m).filter(p => p.level === 'error');

  // 1. stHide across region/composite/substate/transition orderings
  for (const ids of [['r1', 'vs2', 't1'], ['s1', 'vs2', 't1'], ['vs2', 't1', 's1'], ['r1', 'vs2', 't1', 't2']]) {
    const m = mkState();
    const res = T.edits.remove(m, m.views[0], ids, false);
    assert.ok(res && Array.isArray(res.commands), `commands for ${ids.join(',')}`);
    const cmds = res.commands;
    const firstDel = cmds.findIndex(c => c.op === 'delete');
    const lastHide = cmds.findLastIndex(c => c.op === 'hide');
    if (lastHide !== -1 && firstDel !== -1) assert.ok(lastHide < firstDel, `hide before delete: ${JSON.stringify(cmds)}`);
    assert.ok(!cmds.some(c => c.op === 'hide' && c.id === 't1'), `cascaded t1 skipped: ${JSON.stringify(cmds)}`);
    if (ids.includes('t2')) assert.ok(cmds.some(c => c.op === 'hide' && c.id === 't2'));
    assert.deepEqual(errorsOf(apply(m, cmds)), []);
  }

  // 2. View-own parent -> view-own child cascade skips incident model edge tChild
  {
    const m = mkState();
    const res = T.edits.remove(m, m.views[0], ['r1', 'vsParent', 'tChild'], false);
    assert.ok(!res.commands.some(c => c.op === 'hide' && c.id === 'tChild'));
    assert.deepEqual(errorsOf(apply(m, res.commands)), []);
  }

  // 3. Omitted view.edges does not emit bogus "every line stays" status when model edge is cascade-deleted by view-own node
  {
    const mNoEdges = mkState();
    delete mNoEdges.views[0].edges;
    const res = T.edits.remove(mNoEdges, mNoEdges.views[0], ['r1', 'vs2', 't1'], false);
    assert.doesNotMatch(res.say || '', /every line stays/);
    assert.deepEqual(errorsOf(apply(mNoEdges, res.commands)), []);
  }

  // 4. Canvas base.remove() fallback via typedEditor and CLI when no region/composite is selected
  for (const ids of [['vs2', 't1'], ['vs2', 't1', 't2']]) {
    const m = mkState();
    assert.equal(T.edits.remove(m, m.views[0], ids, false), null);
    let emitted = null;
    const ed = typedEditor({
      root: { addEventListener() {} }, stage: { addEventListener() {} }, can: () => true, say() {}, status() {},
      emit: c => { emitted = c; }, view: () => 'sv', model: () => m, picked: () => [], sel: () => null,
      geo: () => layout(m, 'sv'), cam: () => null, focus() {}, touch() {},
    });
    ed.remove(false, ids);
    assert.ok(Array.isArray(emitted) && emitted.length);
    const firstDel = emitted.findIndex(c => c.op === 'delete');
    const lastHide = emitted.findLastIndex(c => c.op === 'hide');
    if (lastHide !== -1 && firstDel !== -1) assert.ok(lastHide < firstDel, JSON.stringify(emitted));
    assert.ok(!emitted.some(c => c.op === 'hide' && c.id === 't1'));
    assert.deepEqual(errorsOf(apply(m, emitted)), []);
  }

  for (const ids of [['r1', 'vs2', 't1'], ['vs2', 't1']]) {
    const cli = runEditCliState(mkState(), [{ tool: 'remove', view: 'sv', ids, from_model: false }]);
    assert.equal(cli.error, undefined, cli.error);
    assert.deepEqual(errorsOf(cli.model), []);
  }
});

test('audit 91 [8]: stProblems(), describe(), ST_TYPE.boxes(), and stRemove() handle deep orthogonal regions, fork-join, cycles, and cascades', () => {
  // Deep fork-join + region-cross + composite-inner across nested regions
  const mkDeepOrtho = d => {
    const nodes = [], edges = [], nodeIds = [];
    for (let k = 0; k < d; k++) {
      const parent = k ? `r${k - 1}a` : undefined;
      nodes.push({
        id: `s${k}`, type: 'uml.State', label: `S${k}`, ...(parent ? { parent } : {}),
        members: [{ id: `r${k}a`, type: 'uml.Region', label: `R${k}a` }, { id: `r${k}b`, type: 'uml.Region', label: `R${k}b` }],
      });
      nodes.push({ id: `ia${k}`, type: 'uml.Pseudostate', props: { kind: 'initial' }, parent: `r${k}a` });
      nodes.push({ id: `ib${k}`, type: 'uml.Pseudostate', props: { kind: 'initial' }, parent: `r${k}b` });
      nodes.push({ id: `la${k}`, type: 'uml.State', label: `LA${k}`, parent: `r${k}a` });
      nodes.push({ id: `lb${k}`, type: 'uml.State', label: `LB${k}`, parent: `r${k}b` });
      edges.push({ id: `ta${k}`, type: 'uml.Transition', from: `ia${k}`, to: `la${k}` });
      edges.push({ id: `tb${k}`, type: 'uml.Transition', from: `ib${k}`, to: `lb${k}` });
      nodeIds.push(`s${k}`, `ia${k}`, `ib${k}`, `la${k}`, `lb${k}`);
    }
    nodes.push({ id: 'fk', type: 'uml.Pseudostate', props: { kind: 'fork' } });
    nodeIds.push('fk');
    edges.push(
      { id: 'fk0', type: 'uml.Transition', from: 'fk', to: `la${d - 1}` },
      { id: 'fk1', type: 'uml.Transition', from: 'fk', to: `lb${d - 1}` },
    );
    return { schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds }] };
  };
  const deepBadFork = mkDeepOrtho(40);
  // la39 is under r0a..r39a, lb39 is under r39b -> LCA is s39 (r39a vs r39b): valid orthogonal fork
  assert.deepEqual(stProblems(deepBadFork, deepBadFork.views[0]).filter(p => p.rule === 'fork-join'), []);
  // Adding a third branch into r0b (different state s0, not s39) breaks fork-join; cross-region edge warns region-cross
  const bad = structuredClone(deepBadFork);
  bad.edges.push(
    { id: 'fk2', type: 'uml.Transition', from: 'fk', to: 'lb0' },
    { id: 'cross', type: 'uml.Transition', from: 'la39', to: 'lb0' },
    { id: 'inner', type: 'uml.Transition', from: 's0', to: 'la39' },
  );
  const probs = stProblems(bad, bad.views[0]);
  assert.ok(probs.some(p => p.rule === 'fork-join' && p.ids.includes('fk')));
  const rc = probs.find(p => p.rule === 'region-cross' && p.ids.includes('cross'));
  assert.deepEqual(rc && rc.ids, ['cross', 'r0a', 'r0b']);
  assert.ok(probs.some(p => p.rule === 'composite-inner' && p.ids.includes('inner')));
  assert.equal(T.boxes(deepBadFork, deepBadFork.views[0]).length, 120); // 40 states + 80 regions

  // Cyclic parent chain + stHide/stRemove cascade order
  const cyc = {
    schemaVersion: 2,
    nodes: [
      { id: 's1', type: 'uml.State', label: 'S1', parent: 'r2', members: [{ id: 'r1', type: 'uml.Region' }] },
      { id: 's2', type: 'uml.State', label: 'S2', parent: 'r1', members: [{ id: 'r2', type: 'uml.Region' }] },
      { id: 'a', type: 'uml.State', label: 'A', parent: 'r1' },
      { id: 'b', type: 'uml.State', label: 'B', parent: 'r2' },
    ],
    edges: [{ id: 't1', type: 'uml.Transition', from: 'a', to: 's1' }],
    views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds: ['s1', 's2', 'a', 'b'], edges: ['t1'] }],
  };
  assert.ok(stProblems(cyc, cyc.views[0]).some(p => p.rule === 'composite-inner'));
  const rem = T.edits.remove(cyc, cyc.views[0], ['r1'], true);
  assert.match(rem.say, /4 elements/);
  const hideRes = T.edits.remove(deepBadFork, deepBadFork.views[0], ['s0', 's1'], false);
  assert.ok(hideRes && hideRes.commands.length === 200);
});

test('audit 91 [8]: stProblems(), validate(), describe(), ST_TYPE.boxes(), and stRemove() scale near-linearly on deeply nested states and regions (timed)', async () => {
  const { performance } = await import('node:perf_hooks');
  const measure = (fn, mk, qN, fN) => {
    const mq = mk(qN), mf = mk(fN);
    fn(mq); fn(mf); fn(mq); fn(mf);
    let tq = Infinity, tf = Infinity;
    for (let i = 0; i < 5; i++) {
      let t0 = performance.now(); fn(mf); tf = Math.min(tf, performance.now() - t0);
      t0 = performance.now(); fn(mq); tq = Math.min(tq, performance.now() - t0);
    }
    return [tq, tf, tf / Math.max(tq, 1)];
  };

  const mkReg = n => {
    const nodes = [], edges = [], nodeIds = [];
    for (let i = 0; i < n; i++) {
      const cid = 'c' + i, rid = 'r' + i, init = 'i' + i, leaf = 'l' + i;
      nodes.push({ id: cid, type: 'uml.State', label: 'C' + i, ...(i ? { parent: 'r' + (i - 1) } : {}), members: [{ id: rid, type: 'uml.Region', label: 'R' + i }] });
      nodes.push({ id: init, type: 'uml.Pseudostate', props: { kind: 'initial' }, parent: rid });
      nodes.push({ id: leaf, type: 'uml.State', label: 'L' + i, parent: rid });
      nodeIds.push(cid, init, leaf);
      edges.push({ id: 't' + i, type: 'uml.Transition', from: init, to: leaf });
    }
    return { schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds }] };
  };
  const mkNoReg = n => {
    const nodes = [], edges = [], nodeIds = [];
    for (let i = 0; i < n; i++) {
      const cid = 'c' + i, init = 'i' + i, leaf = 'l' + i;
      nodes.push({ id: cid, type: 'uml.State', label: 'C' + i, ...(i ? { parent: 'c' + (i - 1) } : {}) });
      nodes.push({ id: init, type: 'uml.Pseudostate', props: { kind: 'initial' }, parent: cid });
      nodes.push({ id: leaf, type: 'uml.State', label: 'L' + i, parent: cid });
      nodeIds.push(cid, init, leaf);
      edges.push({ id: 't' + i, type: 'uml.Transition', from: init, to: leaf });
    }
    return { schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds }] };
  };
  const mkTwoReg = n => {
    const nodes = [], edges = [], nodeIds = [];
    for (let k = 0; k < n; k++) {
      const parent = k ? 'r' + (k - 1) + 'a' : undefined;
      nodes.push({ id: 's' + k, type: 'uml.State', label: 'S' + k, ...(parent ? { parent } : {}), members: [{ id: 'r' + k + 'a', type: 'uml.Region' }, { id: 'r' + k + 'b', type: 'uml.Region' }] });
      nodes.push({ id: 'i' + k, type: 'uml.Pseudostate', props: { kind: 'initial' }, parent: 'r' + k + 'b' });
      nodes.push({ id: 'l' + k, type: 'uml.State', label: 'L' + k, parent: 'r' + k + 'b' });
      edges.push({ id: 't' + k, type: 'uml.Transition', from: 'i' + k, to: 'l' + k });
      nodeIds.push('s' + k, 'i' + k, 'l' + k);
    }
    return { schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds }] };
  };
  const mkCompNoRegTrans = n => {
    const nodes = [], edges = [], nodeIds = [];
    for (let k = 0; k < n; k++) {
      const parent = k ? 's' + (k - 1) : undefined;
      nodes.push({ id: 's' + k, type: 'uml.State', label: 'S' + k, ...(parent ? { parent } : {}) });
      nodes.push({ id: 'i' + k, type: 'uml.Pseudostate', props: { kind: 'initial' }, parent: 's' + k });
      nodes.push({ id: 'l' + k, type: 'uml.State', label: 'L' + k, parent: 's' + k });
      edges.push({ id: 't' + k, type: 'uml.Transition', from: 'i' + k, to: 'l' + k });
      nodeIds.push('s' + k, 'i' + k, 'l' + k);
      if (k + 1 < n) edges.push({ id: 'e' + k, type: 'uml.Transition', from: 'l' + k, to: 's' + (k + 1), props: { trigger: 'go' + k } });
    }
    return { schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds }] };
  };
  const mkDeepHide = n => {
    const nodes = [], nodeIds = [];
    for (let i = 0; i < n; i++) {
      nodes.push({ id: 's' + i, type: 'uml.State', label: 'S' + i, ...(i ? { parent: 'r' + (i - 1) } : {}), members: [{ id: 'r' + i, type: 'uml.Region' }] });
      nodes.push({ id: 'l' + i, type: 'uml.State', label: 'L' + i, parent: 'r' + i });
      nodeIds.push('s' + i, 'l' + i);
    }
    return { schemaVersion: 2, nodes, edges: [], views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds }] };
  };

  assert.deepEqual(validate(mkReg(1000)), []);
  assert.deepEqual(validate(mkNoReg(1000)), []);
  assert.deepEqual(validate(mkTwoReg(1000)), []);

  for (const [label, fn, mk, qN, fN] of [
    ['state(reg) validate()', validate, mkReg, 250, 1000],
    ['state(reg) describe()', m => describe(m, 'v'), mkReg, 250, 1000],
    ['state(no-reg) stProblems()', m => stProblems(m, m.views[0]), mkNoReg, 500, 2000],
    ['state(no-reg) validate()', validate, mkNoReg, 250, 1000],
    ['state(two-reg) boxes()', m => T.boxes(m, m.views[0]), mkTwoReg, 250, 1000],
    ['state(comp-trans) describe()', m => describe(m, 'v'), mkCompNoRegTrans, 500, 2000],
    ['state(deep-hide) stRemove()', m => T.edits.remove(m, m.views[0], m.views[0].nodeIds.filter((_, i) => i % 2 === 0), false), mkDeepHide, 1000, 4000],
  ]) {
    const [tq, tf, ratio] = measure(fn, mk, qN, fN);
    console.log(`# ${label} ${qN}=${tq.toFixed(2)}ms ${fN}=${tf.toFixed(2)}ms (${ratio.toFixed(2)}x)`);
    assert.ok(ratio < 8, `${label} expected < 8x for 4x depth, got ${ratio.toFixed(2)}x (${tq.toFixed(2)}ms -> ${tf.toFixed(2)}ms)`);
  }
});

test('audit 92 [9]: stHide() reports Deleted for view.nodes deletions and accurately describes mixed hide/delete selections', () => {
  // 1. View-owned composite holding view-owned substates (single, nested, and multi-host)
  const m1 = {
    schemaVersion: 2,
    nodes: [],
    edges: [],
    views: [{
      id: 'v',
      diagram: 'uml.state-machine',
      nodeIds: ['cs_own', 'sub_own'],
      nodes: [
        { id: 'cs_own', type: 'uml.State', label: 'CSOwn' },
        { id: 'sub_own', type: 'uml.State', label: 'SubOwn', parent: 'cs_own' },
      ],
    }],
  };
  assert.deepEqual(validate(m1), []);
  const r1 = T.edits.remove(m1, m1.views[0], ['cs_own'], false);
  assert.deepEqual(r1, {
    commands: [{ op: 'delete', id: 'cs_own' }, { op: 'delete', id: 'sub_own' }],
    say: 'Deleted CSOwn and the 1 element it holds',
  });
  const after1 = apply(m1, r1.commands);
  assert.deepEqual(after1.views[0].nodes, []);
  assert.deepEqual(after1.views[0].nodeIds, []);

  const statuses = [], says = [];
  const ed = typedEditor({
    root: { addEventListener() {} }, stage: { addEventListener() {} }, can: () => true,
    say: s => says.push(s), status: s => statuses.push(s), emit() {}, view: () => 'v', model: () => m1,
    picked: () => [], sel: () => ({ type: 'container', id: 'cs_own', view: 'v' }),
    geo: () => layout(m1, 'v'), cam: () => null, focus() {}, touch() {},
  });
  ed.remove(false, ['cs_own']);
  assert.deepEqual(statuses, ['Deleted CSOwn and the 1 element it holds']);
  assert.deepEqual(says, ['Deleted CSOwn and the 1 element it holds']);

  const cli1 = runEditCliState(m1, [{ tool: 'remove', view: 'v', ids: ['cs_own'], from_model: false }]);
  assert.equal(cli1.error, undefined, cli1.error);
  assert.deepEqual(cli1.steps[0].said, ['Deleted CSOwn and the 1 element it holds']);
  assert.deepEqual(cli1.model.views[0].nodes, []);

  // Two view-owned composites holding nested view-owned substates
  const mMultiOwn = {
    schemaVersion: 2,
    nodes: [],
    edges: [],
    views: [{
      id: 'v',
      diagram: 'uml.state-machine',
      nodeIds: ['c1', 's1', 'c2', 's2'],
      nodes: [
        { id: 'c1', type: 'uml.State', label: 'One' },
        { id: 's1', type: 'uml.State', label: 'Sub1', parent: 'c1' },
        { id: 'c2', type: 'uml.State', label: 'Two' },
        { id: 's2', type: 'uml.State', label: 'Sub2', parent: 'c2' },
      ],
    }],
  };
  assert.deepEqual(T.edits.remove(mMultiOwn, mMultiOwn.views[0], ['c1', 'c2'], false).say, 'Deleted One, Two and the 2 elements they hold');

  // 2. Model composite holding view-owned substate (and mixed model + view-owned substates)
  const m2 = {
    schemaVersion: 2,
    nodes: [{ id: 'cs', type: 'uml.State', label: 'CS' }],
    edges: [],
    views: [{
      id: 'v',
      diagram: 'uml.state-machine',
      nodeIds: ['cs', 'sub_own'],
      nodes: [{ id: 'sub_own', type: 'uml.State', label: 'SubOwn', parent: 'cs' }],
    }],
  };
  assert.deepEqual(validate(m2), []);
  const r2 = T.edits.remove(m2, m2.views[0], ['cs'], false);
  assert.deepEqual(r2.commands, [{ op: 'hide', id: 'cs', view: 'v' }, { op: 'delete', id: 'sub_own' }]);
  assert.equal(r2.say, 'Removed CS from the view and deleted the 1 element it holds');

  const m2Mix = structuredClone(m2);
  m2Mix.nodes.push({ id: 'sub_m', type: 'uml.State', label: 'SubM', parent: 'cs' });
  m2Mix.views[0].nodeIds.push('sub_m');
  const r2Mix = T.edits.remove(m2Mix, m2Mix.views[0], ['cs'], false);
  assert.deepEqual(r2Mix.commands, [
    { op: 'hide', id: 'cs', view: 'v' },
    { op: 'hide', id: 'sub_m', view: 'v' },
    { op: 'delete', id: 'sub_own' },
  ]);
  assert.equal(r2Mix.say, 'Removed CS from the view with the 1 element it holds and deleted the 1 element that lived in this view only');

  // 3. View-owned composite holding model substate (and mixed model + view-owned substates)
  const m3 = {
    schemaVersion: 2,
    nodes: [{ id: 'sub_m', type: 'uml.State', label: 'SubM', parent: 'cs_own' }],
    edges: [],
    views: [{
      id: 'v',
      diagram: 'uml.state-machine',
      nodeIds: ['cs_own', 'sub_m'],
      nodes: [{ id: 'cs_own', type: 'uml.State', label: 'CSOwn' }],
    }],
  };
  const r3 = T.edits.remove(m3, m3.views[0], ['cs_own'], false);
  assert.deepEqual(r3.commands, [{ op: 'hide', id: 'sub_m', view: 'v' }, { op: 'delete', id: 'cs_own' }]);
  assert.equal(r3.say, 'Deleted CSOwn and removed the 1 element it holds from the view');
  assert.equal(apply(m3, r3.commands).nodes[0].id, 'sub_m');

  const m3Mix = structuredClone(m3);
  m3Mix.views[0].nodes.push({ id: 'sub_own', type: 'uml.State', label: 'SubOwn', parent: 'cs_own' });
  m3Mix.views[0].nodeIds.push('sub_own');
  const r3Mix = T.edits.remove(m3Mix, m3Mix.views[0], ['cs_own'], false);
  assert.equal(r3Mix.say, 'Deleted CSOwn and the 1 element it holds, and removed the 1 element it held from the view');

  // 4. Model region holding only view-owned substate, and paired with model region holding model substate
  const m4 = {
    schemaVersion: 2,
    nodes: [{
      id: 'cs', type: 'uml.State', label: 'CS',
      members: [{ id: 'r1', type: 'uml.Region', label: 'R1' }, { id: 'r2', type: 'uml.Region', label: 'R2' }],
    }, { id: 'sub_m', type: 'uml.State', label: 'SubM', parent: 'r2' }],
    edges: [],
    views: [{
      id: 'v',
      diagram: 'uml.state-machine',
      nodeIds: ['cs', 'sub_own', 'sub_m'],
      nodes: [{ id: 'sub_own', type: 'uml.State', label: 'SubOwn', parent: 'r1' }],
    }],
  };
  assert.deepEqual(validate(m4), []);
  const r4 = T.edits.remove(m4, m4.views[0], ['r1'], false);
  assert.deepEqual(r4, { commands: [{ op: 'delete', id: 'sub_own' }], say: 'Deleted the 1 element region R1 holds' });
  assert.equal(T.edits.remove(m4, m4.views[0], ['r1', 'r2'], false).say, 'Removed region R2 from the view with the 1 element it holds; deleted the 1 element region R1 holds');

  // 5. View-owned simple state / edge paired with empty model region (shownLeft and edge-only branches)
  const m5 = {
    schemaVersion: 2,
    nodes: [
      { id: 'cs', type: 'uml.State', label: 'CS', members: [{ id: 'r1', type: 'uml.Region', label: 'R1' }] },
      { id: 's_m', type: 'uml.State', label: 'SM' },
    ],
    edges: [],
    views: [{
      id: 'v',
      diagram: 'uml.state-machine',
      nodeIds: ['cs', 's_m', 's_own'],
      nodes: [{ id: 's_own', type: 'uml.State', label: 'SOwn' }],
      edges: [{ id: 't_own', type: 'uml.Transition', from: 's_own', to: 's_m' }],
    }],
  };
  assert.deepEqual(validate(m5), []);
  assert.deepEqual(T.edits.remove(m5, m5.views[0], ['s_own', 'r1'], false), {
    commands: [{ op: 'delete', id: 's_own' }],
    say: 'Deleted SOwn',
  });
  assert.deepEqual(T.edits.remove(m5, m5.views[0], ['s_own', 's_m', 'r1'], false), {
    commands: [{ op: 'hide', id: 's_m', view: 'v' }, { op: 'delete', id: 's_own' }],
    say: 'Deleted SOwn; removed SM from the view',
  });
  assert.deepEqual(T.edits.remove(m5, m5.views[0], ['t_own', 'r1'], false), {
    commands: [{ op: 'delete', id: 't_own' }],
    say: 'Deleted 1 element',
  });

  // 6. View-owned composite holding own substate alongside unrelated model state and subject-holding view-own composite
  const m6 = structuredClone(m1);
  m6.nodes.push({ id: 's_m', type: 'uml.State', label: 'SM' });
  m6.views[0].nodeIds.push('s_m');
  assert.equal(T.edits.remove(m6, m6.views[0], ['cs_own', 's_m'], false).say, 'Deleted CSOwn and the 1 element it holds; removed SM from the view');

  const m7 = structuredClone(m3);
  m7.views[0].subject = 'sub_m';
  assert.equal(T.edits.remove(m7, m7.views[0], ['cs_own'], false).say, "Deleted CSOwn; kept SubM, the view's subject: change the view's subject, or Shift + Delete deletes it");
});

test('audit 95 [6]: multi-view validate() scales linearly across uml.state-machine views and invalidates on in-place edits (timed)', () => {
  const build = V => {
    const nodes = [], edges = [], views = [];
    for (let i = 0; i < V; i++) {
      nodes.push(
        { id: `init_${i}`, type: 'uml.Pseudostate', parent: `reg_${i}`, props: { kind: 'initial' } },
        { id: `s1_${i}`, type: 'uml.State', label: `S1_${i}`, parent: `reg_${i}` },
        { id: `comp_${i}`, type: 'uml.State', label: `Comp_${i}`, members: [{ id: `reg_${i}`, type: 'uml.Region', label: 'R1' }] },
      );
      edges.push({ id: `t_${i}`, type: 'uml.Transition', from: `init_${i}`, to: `s1_${i}`, props: {} });
      views.push({ id: `v_${i}`, diagram: 'uml.state-machine', nodeIds: [`comp_${i}`, `init_${i}`, `s1_${i}`] });
    }
    return { schemaVersion: 2, nodes, edges, views };
  };
  const measure = fn => {
    fn(); fn();
    const ts = [];
    for (let i = 0; i < 5; i++) { const t0 = performance.now(); fn(); ts.push(performance.now() - t0); }
    ts.sort((a, b) => a - b);
    return ts[2];
  };
  const qM = build(150), fM = build(600);
  assert.deepEqual(validate(qM), []);
  const dq = measure(() => validate(qM)), df = measure(() => validate(fM));
  const ratio = df / Math.max(dq, 1);
  assert.ok(ratio < 8, `uml.state-machine validate() 4x ratio ${ratio.toFixed(2)} (${dq.toFixed(2)}ms -> ${df.toFixed(2)}ms) exceeded linear budget`);

  qM.nodes.push({ id: 'cmt_bad', type: 'uml.Comment', label: 'c', parent: 's1_0' });
  assert.ok(validate(qM).some(p => p.rule === 'owner-kinds' && p.ids.includes('cmt_bad')));
});
