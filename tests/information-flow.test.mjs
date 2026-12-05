// The information flow diagram, uml.information-flow (work package M2.5, notes/milestone-2.md §7.4): the type's definition,
// the information item (a classifier with a filled triangle), 15-information-flow.json laid out clean right and down, line
// ends on outlines, the layout not edited after layoutTyped, accessible names, the reading order, the legend, describe(), the
// PDF's tables and line text (S17), the validators each with a passing and a failing case, conveyed as a declared reference,
// the editing hooks (connect, rename, remove), a 30-step session saved and reopened, and the common edit's time (§11). tests/information-flow.html draws
// it in a browser and edits it by pointer and keyboard. Imports src/ to reach the internals; lib/umlimator-all.js holds the same code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { diagramOf } from '../src/core/registry.js';
import { apply } from '../src/core/apply.js';
import { history } from '../src/core/history.js';
import { SHAPE } from '../src/draw/shapes.js';
import { textW } from '../src/core/text.js';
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
import '../src/uml/information.js';
import '../src/er/er.js';

const IF = JSON.parse(readFileSync(new URL('../examples/order-information-flow.json', import.meta.url)));
const V = 'order-flows';
const T = diagramOf({ diagram: 'uml.information-flow' });
const meets = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const N = (id, type, label) => ({ id, type: 'uml.' + type, label });
const F = (id, from, to, conveyed, label) => ({ id, type: 'uml.InformationFlow', from, to, props: { conveyed }, ...(label ? { label } : {}) });
const model = (nodes, edges) => ({ schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'uml.information-flow', nodeIds: nodes.map(n => n.id) }] });
const withDir = (m, direction) => { const c = structuredClone(m); c.views.forEach(v => { v.direction = direction; }); return c; };
const flow = (m, id) => m.edges.find(e => e.id === id);
// each line's drawn path's two ends, from the markup (tests/deployment.test.mjs)
const ends = markup => [...markup.matchAll(/<g class="edge-g[^"]*" data-from="([^"]*)" data-to="([^"]*)" data-i="(\d+)">[\s\S]*?<path d="([^"]*)" class="edge/g)]
  .map(([, from, to, i, d]) => { const v = d.match(/-?\d+(\.\d+)?/g).map(Number); return { from, to, i: +i, a: v.slice(0, 2), b: v.slice(-2) }; });
// a point's distance from a box's border; an actor's outline is its figure's 24 px column (SHAPE.actor.inset)
const boxOff = (n, [x, y]) => { const dx = Math.max(n.x - x, 0, x - n.x - n.w), dy = Math.max(n.y - y, 0, y - n.y - n.h); return dx || dy ? Math.hypot(dx, dy) : Math.min(x - n.x, n.x + n.w - x, y - n.y, n.y + n.h - y); };
const outline = n => (n.shape === 'actor' ? { x: n.x + (n.w - 24) / 2, y: n.y, w: 24, h: n.h } : n);

test('the definition: uml.information-flow is registered with its palette, its two lines, conveyed a declared reference, its rules and its hooks', () => {
  assert.equal(T.name, 'uml.information-flow');
  assert.deepEqual(T.elements.map(e => [e.type, e.label]), [['uml.Class', 'Class'], ['uml.Interface', 'Interface'], ['uml.Component', 'Component'], ['uml.Actor', 'Actor'], ['uml.InformationItem', 'Information item'], ['uml.Comment', 'Comment']]);
  assert.deepEqual(T.lines.map(e => [e.type, e.label]), [['uml.InformationFlow', 'Information flow'], ['uml.CommentLink', 'Comment link']]);
  assert.deepEqual(T.refs, { 'uml.InformationFlow': { 'props.conveyed': 'drop empties' } });
  for (const k of ['layout', 'validate', 'describe', 'word', 'rows', 'text']) assert.equal(typeof T[k], 'function', k);
  assert.equal(T.validate.length, 1, 'validate(model): run once, not once a view');
  assert.deepEqual(Object.keys(T.edits), ['connect', 'rename', 'remove']);
  assert.deepEqual(Object.keys(T.rules), ['conveyed-some', 'conveyed-kind', 'conveyed-once', 'flow-ends', 'comment-link']);
});

test('the information item: the classifier 32 px wider, a filled triangle at its top right, its name kept clear of it and named by its accessible name', () => {
  const S = SHAPE['information-item'], C = SHAPE.classifier, n = { type: 'uml.InformationItem', label: 'Card details', compartments: [] };
  assert.deepEqual(S.size(n), { w: C.size(n).w + 32, h: C.size(n).h });
  const box = { ...n, id: 'card', x: 10, y: 20, ...S.size(n), aria: 'Information item Card details, conveyed by 2 flows' }, svg = S.draw(box, 'var(--um-muted)', 'var(--um-panel)');
  assert.match(svg, /^<g class="node classifier" data-id="card" data-shape="information-item" tabindex="-1" role="img" aria-label="Information item Card details, conveyed by 2 flows">/);
  const [, x0, y0] = /<path d="M([\d.]+) ([\d.]+)L[^"]*Z" class="if-icon" fill="var\(--um-muted\)"/.exec(svg).map(Number);
  assert.deepEqual([x0, y0], [box.x + box.w - 16, box.y + 6], 'the triangle, 10 px, at the top right');
  assert.match(svg, />Card details<\/text>/, 'the name whole');
  // a long name: cut so its right end stays 24 px clear of the box's right side, centred
  const long = { ...n, label: 'x'.repeat(200) }, L = { ...long, id: 'l', x: 0, y: 0, ...S.size(long) };
  const t = /class="c-name"[^>]*>([^<]*)</.exec(S.draw(L, 'c', 'f'))[1];
  assert.ok(t.endsWith('…') && L.w / 2 + textW(t, 13) / 2 <= L.w - 24 + .5, `${t.length} characters in ${L.w} px`);
});

test('15-information-flow.json draws: an actor, components, items, «flow» lines by what they convey; laid out clean right and down', () => {
  assert.deepEqual(validate(IF), []);
  for (const direction of ['right', 'down']) {
    const m = withDir(IF, direction), g = layout(m, V), by = g.byId;
    assert.deepEqual(check(m, V), [], direction);
    for (const p of g.nodes) for (const q of g.nodes) assert.ok(p === q || !meets(p, q), `${direction}: ${p.id} and ${q.id} overlap`);
    assert.equal(by.shopper.shape, 'actor');
    assert.deepEqual(['storefront-component', 'shop-api', 'payment-provider-component', 'warehouse', 'email-service'].map(id => by[id].shape), Array(5).fill('component'));
    assert.deepEqual(['order-info', 'card-details', 'receipt-info', 'stock-info'].map(id => by[id].shape), Array(4).fill('information-item'));
    const e = Object.fromEntries(g.edges.map(x => [x.id, x]));
    assert.deepEqual(e['flow-shopper-storefront'].end, { from: 'none', to: 'open', dashed: true });
    assert.equal(e['flow-shopper-storefront'].label, '«flow» Order, Card details');
    assert.equal(e['api-email'].label, '«flow» Order, Receipt');
    assert.ok(g.edges.every(x => x.cut === 280 && x.lbl && !x.lbl.short), `${direction}: every label placed whole, cut at 280`);
    // the reply that closes the loop, back over three columns, runs under the rows (laid out right: bottom to bottom)
    assert.deepEqual([e['email-shopper'].fromSide, e['email-shopper'].toSide], ['bottom', 'bottom']);
    assert.ok(!e['warehouse-api'].fromSide, 'a flow back one column keeps the router\'s sides');
  }
  const memos = {}; mapContext(IF, { memos }).buildView(V);
  const { gap, rgap, labelGaps, repair, reroute } = memos[V].dg;
  assert.deepEqual({ gap, rgap, labelGaps, repair, reroute }, { gap: 48, rgap: 56, labelGaps: true, repair: false, reroute: false }, 'S19: both flags off');
});

test('a class, an interface and a comment: the classifier (name only, «interface»), the note; a comment link dashed, no ends; a flow conveying a class', () => {
  const m = model([N('a', 'Class', 'Order'), N('b', 'Interface', 'Payments'), N('i', 'InformationItem', 'Money'), N('c', 'Comment', 'the PSP')],
    [F('f', 'a', 'b', ['a', 'i'], 'pay'), { id: 'k', type: 'uml.CommentLink', from: 'c', to: 'b' }]);
  assert.deepEqual(validate(m), []);
  for (const direction of ['right', 'down']) { const d = withDir(m, direction); assert.deepEqual(check(d, 'v'), [], direction); }
  const g = layout(m, 'v'), s = svgOf(g);
  assert.deepEqual(['a', 'b', 'c'].map(id => g.byId[id].shape), ['if-classifier', 'if-classifier', 'note']);
  assert.match(s, /data-shape="classifier" tabindex="-1" role="img" aria-label="Interface Payments"[^]*?>«interface»<\/text>/);
  assert.equal(g.edges[0].label, '«flow» pay: Order, Money', 'its name, then what it conveys');
  assert.deepEqual(g.edges[1].end, { from: 'none', to: 'none', dashed: true });
  assert.equal(g.edges[1].label, undefined);  // any other kind a view shows carries its keyword, so none passes for a class
  const o = model([N('d', 'DataType', 'Money'), N('e', 'Enumeration', 'Status'), N('p', 'PrimitiveType', 'Cents'), N('u', 'UseCase', 'Buy')], []), og = layout(o, 'v');
  assert.deepEqual(['d', 'e', 'p', 'u'].map(id => og.byId[id].stereotypes), [['dataType'], ['enumeration'], ['primitive'], ['useCase']]);
  assert.deepEqual(g.byId.a.stereotypes, [], 'a class: its name only');
});

test('every line end is on its outline within 1 px: a component\'s box, an actor\'s figure', () => {
  for (const direction of ['right', 'down']) {
    const { g, markup } = mapContext(withDir(IF, direction)).buildView(V), E = ends(markup);
    assert.equal(E.length, g.edges.length);
    E.forEach(({ from, to, i, a, b }) => [[from, a], [to, b]].forEach(([id, p]) => {
      const d = boxOff(outline(g.byId[id]), p); assert.ok(d <= 1, `${direction}: ${g.edges[i].id} ends ${d.toFixed(2)} px off ${id}`); }));
  }
});

test('the layout is not edited after layoutTyped: drawn twice from one memo, the same markup (§2.6)', () => {
  const memos = {}, unid = s => s.replace(/\bg\d+-/g, 'g-');
  const first = mapContext(IF, { memos }).buildView(V), pts = JSON.stringify(memos[V].g.edges.map(e => e.pts)), second = mapContext(IF, { memos }).buildView(V);
  assert.equal(memos[V].runs, 1);
  assert.equal(unid(second.markup), unid(first.markup));
  assert.equal(JSON.stringify(memos[V].g.edges.map(e => e.pts)), pts);
});

test('names, reading order and legend (A1): each element by its kind and what conveys it, each flow by its ends and what it conveys', () => {
  const g = layout(IF, V), s = svgOf(g);
  assert.equal(g.byId.shopper.aria, 'Actor Shopper');
  assert.equal(g.byId['shop-api'].aria, 'Component Shop API');
  assert.equal(g.byId['order-info'].aria, 'Information item Order, conveyed by 4 flows');
  assert.equal(g.byId['card-details'].aria, 'Information item Card details, conveyed by 2 flows');
  const e = id => g.edges.find(x => x.id === id).aria;
  assert.equal(e('flow-shopper-storefront'), 'Information flow from Shopper to Storefront, conveys Order and Card details');
  assert.equal(e('storefront-payments'), 'Information flow from Storefront to Payment provider, conveys Card details');
  assert.match(s, /role="img" aria-label="Information item Order, conveyed by 4 flows"/);
  assert.match(s, /aria-label="Actor Shopper"/);
  assert.deepEqual(g.order, [...IF.views[0].nodeIds, ...IF.edges.map(x => x.id)], 'the view\'s elements in its order, then every line');
  assert.deepEqual(g.legend.map(l => /<b>([^<]+)<\/b>/.exec(l)[1]), ['Information flow']);
  // three conveyed, a name, stereotypes
  const m = structuredClone(IF); Object.assign(flow(m, 'api-email'), { label: 'confirm' }); flow(m, 'api-email').props.conveyed.push('stock-info');
  m.nodes.find(n => n.id === 'warehouse').props = { stereotypes: ['external'] };
  const h = layout(m, V);
  assert.equal(h.edges.find(x => x.id === 'api-email').aria, 'Information flow confirm from Shop API to Email service, conveys Order, Receipt and Stock level');
  assert.equal(h.byId.warehouse.aria, 'Component Warehouse (external)');
});

test('describe(): the view in sentences, each element in reading order, then each line by its accessible name', () => {
  const d = describe(IF, V).split('\n');
  assert.equal(d[0], 'What travels with an order: an information flow diagram of 10 elements and 8 lines.');
  assert.deepEqual(d.slice(1, 3), ['Actor Shopper.', 'Component Storefront.']);
  assert.equal(d.at(-1), 'Information flow from Email service to Shopper, conveys Receipt.');
  assert.equal(d.length, 1 + 10 + 8);
});

test('the PDF (§9, S17): each element\'s kind; an item\'s rows, the flows that convey it; the lines table lists what each flow conveys', () => {
  const v = IF.views[0];
  assert.deepEqual(['shopper', 'shop-api', 'order-info', 'nowhere'].map(id => T.word(IF, id)), ['Actor', 'Component', 'Information item', null]);
  assert.deepEqual(T.rows(IF, v, 'card-details'), ['Shopper → Storefront', 'Storefront → Payment provider']);
  assert.deepEqual(T.rows(IF, v, 'shop-api'), []);
  assert.equal(T.rows(IF, v, 'nowhere'), null);
  const cv = structuredClone(IF); flow(cv, 'api-email').props.conveyed.push('warehouse');
  assert.deepEqual(T.rows(cv, v, 'warehouse'), ['Shop API → Email service'], 'a conveyed component: the flows that convey it');
  assert.equal(T.text(IF, v, 'api-email'), 'Order, Receipt');
  const ctx = mapContext(IF), [els, lines] = tablesOf(ctx, ctx.V[V], layout(IF, V)), cells = r => [...r.matchAll(/<td>(.*?)<\/td>/g)].map(x => x[1]);
  assert.deepEqual(lines.rows.map(r => cells(r)[1]), ['Order, Card details', 'Card details', 'Order', 'Order', 'Stock level', 'Stock level', 'Order, Receipt', 'Receipt']);
  assert.deepEqual(lines.rows.map(r => cells(r)[2]), Array(8).fill('Information flow'));
  assert.ok(els.rows.some(r => cells(r)[1] === 'Information item' && cells(r)[2] === '<p>Shopper → Storefront</p><p>Storefront → Payment provider</p>'), 'the item\'s rows');
  // a flow with a name: the name, then what it conveys
  const m = structuredClone(IF); flow(m, 'api-email').label = 'confirm';
  assert.equal(T.text(m, v, 'api-email'), 'confirm: Order, Receipt');
});

// ---- §7.4: validators, each with a passing and a failing case
const BREAKS = {
  'conveyed-some': m => { flow(m, 'api-warehouse').props.conveyed = []; return ['api-warehouse']; },
  'conveyed-kind': m => { m.nodes.push(N('n1', 'Comment', 'a note')); flow(m, 'api-warehouse').props.conveyed.push('n1'); return ['api-warehouse', 'n1']; },
  'conveyed-once': m => { flow(m, 'api-warehouse').props.conveyed.push('order-info'); return ['api-warehouse', 'order-info']; },
  'flow-ends': m => { m.edges.push(F('bad', 'order-info', 'shop-api', ['card-details'])); return ['bad', 'order-info', 'shop-api']; },
};
test('validators: 15-information-flow.json breaks no rule; each rule fails on a model that breaks it, naming its rule and its elements', () => {
  assert.deepEqual(T.validate(IF), []);
  for (const [rule, broke] of Object.entries(BREAKS)) {
    const m = structuredClone(IF), ids = broke(m), got = T.validate(m);
    assert.deepEqual(got.map(p => p.rule), [rule], `${rule}: ${JSON.stringify(got)}`);
    const [p] = got;
    assert.match(p.message, new RegExp('^' + rule + ': '));
    assert.equal(p.level, 'error', rule);
    assert.deepEqual([...p.ids].sort(), [...ids].sort(), rule);
    assert.ok(validate(m).some(q => q.rule === rule && q.path === p.path), `${rule}: in validate()`);
  }
  // a conveyed id that is gone; conveyed missing; a classifier and an item not shown conveyed (passes); a comment link is no flow
  const gone = structuredClone(IF); flow(gone, 'api-warehouse').props.conveyed = ['order-info', 'parcel'];
  assert.deepEqual(T.validate(gone).map(p => [p.rule, p.path, p.message]), [['conveyed-kind', 'edges[3].props.conveyed[1]', 'conveyed-kind: api-warehouse conveys "parcel", which the model does not hold']]);
  const none = structuredClone(IF); delete flow(none, 'api-warehouse').props;
  assert.deepEqual(T.validate(none).map(p => p.rule), ['conveyed-some']);
  const hidden = structuredClone(IF); hidden.views[0].nodeIds = hidden.views[0].nodeIds.filter(id => id !== 'stock-info'); flow(hidden, 'api-warehouse').props.conveyed.push('warehouse', 'stock-info');
  assert.deepEqual(T.validate(hidden), [], 'an item not shown and a component may be conveyed');
  // UML 2.5.1's convey_classifiers: an actor, a data type, an enumeration or a primitive type is never conveyed
  for (const t of ['Actor', 'DataType', 'Enumeration', 'PrimitiveType']) {
    const m = structuredClone(IF); m.nodes.push(N('k', t, 'K')); flow(m, 'api-warehouse').props.conveyed.push('k');
    assert.deepEqual(T.validate(m).map(p => p.rule), ['conveyed-kind'], t);
  }
  // a type named like an Object member is a kind like any other, never a crash
  for (const t of ['constructor', 'toString', '__proto__']) {
    const m = structuredClone(IF); m.nodes.push({ id: 'x', type: t, label: 'X' }); flow(m, 'api-warehouse').props.conveyed.push('x'); m.edges.push(F('xf', 'x', 'shop-api', ['order-info']));
    assert.deepEqual(T.validate(m).map(p => p.rule), ['conveyed-kind', 'flow-ends'], t);
    assert.match(T.validate(m)[0].message, new RegExp(`a ${t.toLowerCase()}:`));
  }
  const toComment = structuredClone(IF); toComment.nodes.push(N('n1', 'Comment', 'x')); toComment.edges.push(F('c', 'shopper', 'n1', ['order-info']));
  assert.equal(T.validate(toComment)[0].message, 'flow-ends: c runs from "Shopper" (actor) to "x" (comment): a flow joins two classes, interfaces, components or actors');
});

test('conveyed is a declared reference: deleting an item drops it from every flow that conveys it, and a flow left conveying nothing goes too; hiding it changes nothing', () => {
  const m = apply(IF, [{ op: 'delete', id: 'order-info' }]);
  assert.deepEqual(m.edges.map(e => e.props.conveyed), [['card-details'], ['card-details'], ['stock-info'], ['stock-info'], ['receipt-info'], ['receipt-info']]);
  assert.deepEqual(IF.edges.filter(e => !m.edges.some(x => x.id === e.id)).map(e => e.id), ['flow-storefront-api', 'api-warehouse'], 'the two that conveyed it alone go with it (refs: empties, audit 19)');
  assert.deepEqual(T.validate(m), [], 'no flow is left conveying nothing');
  assert.equal(layout(m, V).edges.find(e => e.id === 'api-email').label, '«flow» Receipt');
  const h = apply(IF, [{ op: 'hide', id: 'order-info', view: V }]);
  assert.deepEqual(h.edges.map(e => e.props.conveyed), IF.edges.map(e => e.props.conveyed));
  assert.equal(layout(h, V).edges.find(e => e.id === 'api-email').label, '«flow» Order, Receipt', 'an item not shown is still named');
  // a classifier deleted: its flows go (their ends), and it leaves what conveys it
  const c = structuredClone(IF); flow(c, 'api-warehouse').props.conveyed.push('payment-provider-component');
  const d = apply(c, [{ op: 'delete', id: 'payment-provider-component' }]);
  assert.ok(!d.edges.some(e => e.id === 'storefront-payments')); assert.deepEqual(flow(d, 'api-warehouse').props.conveyed, ['order-info']);
});

// ---- §7.4: editing
test('remove: Shift + Delete on an item takes the flows it leaves conveying nothing, said; a flow conveying more keeps it; Delete, the default', () => {
  const v = IF.views[0], r = T.edits.remove(IF, v, ['order-info'], true);
  assert.deepEqual(r.commands, ['order-info', 'flow-storefront-api', 'api-warehouse'].map(id => ({ op: 'delete', id })));
  assert.equal(r.say, 'Deleted "Order" and the 2 flows that conveyed nothing else: Storefront → Shop API, Shop API → Warehouse');
  const m = apply(IF, r.commands);
  assert.deepEqual(validate(m), [], 'no flow left conveying nothing');
  assert.deepEqual(flow(m, 'api-email').props.conveyed, ['receipt-info'], 'one conveying more keeps the rest');
  assert.equal(T.edits.remove(IF, v, ['order-info'], false), null, 'Delete hides: the default');
  assert.equal(T.edits.remove(IF, v, ['shop-api'], true), null, 'a component: its flows go by their ends, the default');
  assert.equal(T.edits.remove(IF, v, ['api-email'], true), null);
  assert.equal(T.edits.remove(IF, v, ['order-info', 'api-email'], true).say, 'Deleted "Order", the line Shop API → Email service and the 2 flows that conveyed nothing else: Storefront → Shop API, Shop API → Warehouse', 'a line by its ends');
});

test('connect: a flow between two classifiers or actors asks what it conveys, items first; other ends refused; rename sets what it conveys by name', () => {
  const v = IF.views[0], line = { type: 'uml.InformationFlow' };
  const r = T.edits.connect(IF, v, 'shopper', 'shop-api', null, line);
  assert.deepEqual(r.pick, ['Order', 'Card details', 'Receipt', 'Stock level', 'Storefront', 'Shop API', 'Payment provider', 'Warehouse', 'Email service'], 'no actor (convey_classifiers)');
  assert.deepEqual(r.then(2), [{ op: 'add', element: { id: 'flow1', type: 'uml.InformationFlow', from: 'shopper', to: 'shop-api', props: { conveyed: ['receipt-info'] } }, view: V }]);
  assert.deepEqual(validate(apply(IF, r.then(2))), []);
  assert.deepEqual(T.edits.connect(IF, v, 'order-info', 'shop-api', null, line), { error: 'An information flow joins two classes, interfaces, components or actors' });
  assert.deepEqual(T.edits.connect(IF, v, 'shopper', 'shop-api', null, { type: 'uml.CommentLink' }), { error: 'A comment link runs from a comment' }, 'a comment link with no comment: refused (audit 45)');
  const bare = structuredClone(IF); bare.nodes = bare.nodes.filter(n => n.type === 'uml.Actor'); bare.nodes.push(N('c', 'Comment', 'x'));
  assert.deepEqual(T.edits.connect(bare, v, 'shopper', 'shopper', null, line), { error: 'Add an information item for the flow to convey first' }, 'an actor is never conveyed');
  // rename: the text as drawn, «flow» or not, `[name:] names`; each by its name, else its id
  assert.deepEqual(T.edits.rename(IF, v, 'api-email', '«flow» Order, Receipt'), [], 'unchanged: nothing');
  assert.deepEqual(T.edits.rename(IF, v, 'api-email', 'Receipt, Stock level'), [{ op: 'set', id: 'api-email', path: 'props.conveyed', value: ['receipt-info', 'stock-info'] }]);
  assert.deepEqual(T.edits.rename(IF, v, 'api-email', 'confirm: Order, receipt-info'), [{ op: 'set', id: 'api-email', path: 'label', value: 'confirm' }]);
  const named = apply(IF, T.edits.rename(IF, v, 'api-email', 'confirm: Order, Receipt'));
  assert.deepEqual(T.edits.rename(named, v, 'api-email', 'Order'), [{ op: 'set', id: 'api-email', path: 'props.conveyed', value: ['order-info'] }, { op: 'set', id: 'api-email', path: 'label', value: undefined }]);
  assert.deepEqual(T.edits.rename(IF, v, 'api-email', 'Order, Parcel'), { error: 'No information item or classifier is named Parcel' });
  // audit 13: a name typed before the drawn text names the flow only, though an element is named as the drawn list
  const both = apply(IF, [{ op: 'add', element: { id: 'or', type: 'uml.InformationItem', label: 'Order, Receipt' } }]);
  assert.deepEqual(T.edits.rename(both, v, 'api-email', '«flow» confirm: Order, Receipt'), [{ op: 'set', id: 'api-email', path: 'label', value: 'confirm' }]);
  assert.deepEqual(T.edits.rename(IF, v, 'api-email', '«flow» '), { error: 'A flow conveys one element at least' });
  assert.equal(T.edits.rename(IF, v, 'shopper', 'Buyer'), null, 'an element: the default');
  assert.deepEqual(T.edits.rename(IF, v, 'api-email', 'Order, Order, Receipt'), [], 'each element once');
  // names holding `:` or `,`, and a flow's name holding `:`: the text as drawn comes back unchanged, and each reads right
  const odd = structuredClone(IF); odd.nodes.push(N('q', 'InformationItem', 'Billing::Receipt'), N('pdf', 'InformationItem', 'Receipt: PDF'), N('na', 'InformationItem', 'Name, address'), N('p2', 'InformationItem', 'PDF'));
  flow(odd, 'api-email').props.conveyed = ['q', 'pdf', 'na']; flow(odd, 'api-email').label = 'step 1: confirm';
  const drawn = layout(odd, V).edges.find(e => e.id === 'api-email').label;
  assert.equal(drawn, '«flow» step 1: confirm: Billing::Receipt, Receipt: PDF, Name, address');
  assert.deepEqual(T.edits.rename(odd, v, 'api-email', drawn), [], 'Enter on the text as drawn: nothing');
  assert.deepEqual(T.edits.rename(odd, v, 'api-email', 'Receipt: PDF'), [{ op: 'set', id: 'api-email', path: 'props.conveyed', value: ['pdf'] }, { op: 'set', id: 'api-email', path: 'label', value: undefined }], 'the whole text names an element: no name');
  assert.deepEqual(T.edits.rename(odd, v, 'api-email', 'step 2: Name, address, PDF'), [{ op: 'set', id: 'api-email', path: 'props.conveyed', value: ['na', 'p2'] }, { op: 'set', id: 'api-email', path: 'label', value: 'step 2' }]);
});

test('save and reopen (DoD 6): a 30-step session undoes and redoes to byte-identical models, and reopening its saved JSON midway ends where the session does', () => {
  const steps = [];
  for (let i = 0; i < 5; i++) steps.push(
    [{ op: 'add', element: N(`c${i}`, i % 2 ? 'Class' : 'Component', `Service ${i}`), view: V }],
    [{ op: 'add', element: N(`it${i}`, 'InformationItem', `Item ${i}`), view: V }],
    [{ op: 'add', element: F(`f${i}`, `c${i}`, 'shop-api', [`it${i}`]), view: V }],
    [{ op: 'set', id: `f${i}`, path: 'props.conveyed', value: [`it${i}`, 'order-info'] }],
    [[{ op: 'set', id: `f${i}`, path: 'label', value: `step ${i}` }], [{ op: 'hide', id: `it${i}`, view: V }], [{ op: 'set', id: `c${i}`, path: 'props.stereotypes', value: ['external'] }]][i % 3],
    [[{ op: 'delete', id: `it${i}` }], [{ op: 'set', id: `c${i}`, path: 'label', value: `Renamed ${i}` }], [{ op: 'delete', id: `f${i}` }]][i % 3]);
  assert.equal(steps.length, 30);
  const h = history(IF), seen = [JSON.stringify(h.model)];
  for (const s of steps) { h.push(apply(h.model, s)); seen.push(JSON.stringify(h.model)); assert.deepEqual(validate(h.model).filter(p => p.level === 'error'), [], `step ${seen.length - 1}`); }
  for (let i = 29; i >= 0; i--) assert.equal(JSON.stringify(h.undo()), seen[i], `undo to ${i}`);
  for (let i = 1; i <= 30; i++) assert.equal(JSON.stringify(h.redo()), seen[i], `redo to ${i}`);
  const reopened = steps.slice(15).reduce((m, s) => apply(m, s), JSON.parse(seen[15]));
  assert.equal(JSON.stringify(reopened), seen[30]);
  const memos = {}, unid = s => s.replace(/\bg\d+-/g, 'g-'), draw = (m, o) => unid(mapContext(m, o).buildView(V).markup);
  let session; for (let i = 1; i <= 30; i++) session = draw(JSON.parse(seen[i]), { memos });
  assert.ok(memos[V].runs > 1);
  assert.equal(session, draw(reopened));
  assert.equal(describe(reopened, V), describe(JSON.parse(seen[30]), V));
});

// §11: 40 nodes (24 components and classes, 16 items) and 60 flows, each conveying one to three items
const STRESS = (() => {
  const nodes = [], edges = [];
  for (let i = 0; i < 24; i++) nodes.push(N(`s${i}`, i % 3 ? 'Component' : 'Class', `Service ${i}`));
  for (let i = 0; i < 16; i++) nodes.push(N(`i${i}`, 'InformationItem', `Item ${i}`));
  for (let k = 0; k < 60; k++) edges.push(F(`f${k}`, `s${k % 24}`, `s${(k * 7 + 1 + Math.floor(k / 24)) % 24}`, [`i${k % 16}`, ...(k % 3 ? [`i${(k + 5) % 16}`] : []), ...(k % 5 ? [] : [`i${(k + 9) % 16}`])]));
  return model(nodes, edges);
})();
test('P1 (§11): on 40 nodes and 60 flows, a full layout and a conveyed element added (laid out and drawn) under CI\'s 1 s ceiling, the 100 ms target printed (CPU, best of seven) (timed)', () => {
  assert.equal(STRESS.nodes.length, 40); assert.equal(STRESS.edges.length, 60); assert.deepEqual(validate(STRESS), []);
  const timed = f => { const c = process.cpuUsage(); f(); const u = process.cpuUsage(c); return (u.user + u.system) / 1000; };
  const memos = {}, draw = m => mapContext(m, { memos }).buildView('v');
  draw(STRESS);
  const runs = [0, 1, 2, 3, 4, 5, 6].map(k => { const was = memos.v.runs, r = { full: timed(() => mapContext(STRESS).buildView('v')),
    add: timed(() => draw(apply(STRESS, [{ op: 'set', id: 'f7', path: 'props.conveyed', value: ['i7', `i${(k + 8) % 16}`] }]))) };
    assert.equal(memos.v.runs, was + 1, 'the edit lays the view out again: the label grew'); return r; });
  const best = k => Math.min(...runs.map(r => r[k]));
  assert.ok(best('full') < 1000, `full layout ${best('full')} ms`);
  assert.ok(best('add') < 1000, `a conveyed element added ${best('add')} ms`);
  console.log(`# P1 target 100 ms: a conveyed element added ${best('add').toFixed(1)} ms; full layout ${best('full').toFixed(1)} ms; routes ${JSON.stringify(layout(STRESS, 'v').stats)}`);
});

test('audit 1: a name holding $\' or $& is its accessible name as written, the markup whole', () => {
  for (const [label, aria] of [["Price$'", 'Price$&#39;'], ['Cost$&', 'Cost$&amp;'], ['Tax$`', 'Tax$`']]) {
    const m = { schemaVersion: 2, nodes: [N('a', 'Class', label), N('b', 'Actor', 'Shopper'), N('i', 'InformationItem', 'Order')], edges: [F('f', 'b', 'a', ['i'])], views: [{ id: 'v', diagram: 'uml.information-flow', nodeIds: ['a', 'b'] }] };
    const svg = svgOf(layout(m, 'v')), g = svg.slice(svg.indexOf('data-id="a"'), svg.indexOf('>', svg.indexOf('data-id="a"')));
    assert.equal(g.match(/aria-label="([^"]*)"/)[1], `Class ${aria}`);
    assert.equal(g.match(/data-shape=/g).length, 1, label);
  }
});

test('audit 3: F2 with about 10 KB of text that names nothing is refused at once, not after seconds (the parse is bounded) (timed)', () => {
  const t = performance.now(), r = T.edits.rename(IF, IF.views[0], flow(IF, 'api-email').id, 'x:,'.repeat(3200));
  assert.deepEqual(r, { error: 'No information item or classifier is named x:' });
  assert.ok(performance.now() - t < 2000, `${Math.round(performance.now() - t)} ms`); // before: about 25 s
});

test('audit 4: F2 reads back an element whose name has a space at either end, as drawn', () => {
  const m = model([N('a', 'Class', 'A'), N('b', 'Class', 'B'), N('i', 'InformationItem', 'x'), N('j', 'InformationItem', 'Order ')], [F('f', 'a', 'b', ['j'])]);
  assert.deepEqual(T.edits.rename(m, m.views[0], 'f', '«flow» Order '), [], 'unchanged: nothing');
  assert.deepEqual(T.edits.rename(m, m.views[0], 'f', '«flow» x, Order'), [{ op: 'set', id: 'f', path: 'props.conveyed', value: ['i', 'j'] }]);
});

test('F2 that leaves a flow\'s conveyed names as they are keeps what it conveys, when an information item shares a conveyed classifier\'s name', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'a', type: 'uml.Actor', label: 'A' }, { id: 'b', type: 'uml.Class', label: 'B' }, { id: 'Order', type: 'uml.Class', label: 'Order' },
    { id: 'order-item', type: 'uml.InformationItem', label: 'Order' }], edges: [{ id: 'f', type: 'uml.InformationFlow', from: 'a', to: 'b', label: 'place', props: { conveyed: ['Order'] } }],
    views: [{ id: 'v', diagram: 'uml.information-flow', nodeIds: ['a', 'b'] }] };
  const r = t => diagramOf({ diagram: 'uml.information-flow' }).edits.rename(m, m.views[0], 'f', t);
  assert.deepEqual(r('«flow» place: Order'), []);
  assert.deepEqual(r('submit: Order'), [{ op: 'set', id: 'f', path: 'label', value: 'submit' }]);
  assert.deepEqual(r('submit: order-item'), [{ op: 'set', id: 'f', path: 'props.conveyed', value: ['order-item'] }, { op: 'set', id: 'f', path: 'label', value: 'submit' }], 'by id, the item');
});

test('audit 6: F2 on a flow conveying two elements of one name keeps both', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'shop', type: 'uml.Class', label: 'Shop' }, { id: 'store', type: 'uml.Class', label: 'Store' },
    { id: 'sales-order', type: 'uml.InformationItem', label: 'Order' }, { id: 'ship-order', type: 'uml.InformationItem', label: 'Order' }],
  edges: [{ id: 'f', type: 'uml.InformationFlow', from: 'shop', to: 'store', label: 'send', props: { conveyed: ['sales-order', 'ship-order'] } }],
  views: [{ id: 'v', diagram: 'uml.information-flow', nodeIds: ['shop', 'store', 'sales-order', 'ship-order'] }] };
  const drawn = layout(m, 'v').edges.find(e => e.id === 'f').label;
  assert.deepEqual(T.edits.rename(m, m.views[0], 'f', drawn), []);
  assert.deepEqual(T.edits.rename(m, m.views[0], 'f', drawn.replace('send', 'post')), [{ op: 'set', id: 'f', path: 'label', value: 'post' }]);
});

test('audit 6: a component id holding $\' or $& is drawn as written', () => {
  for (const id of ["cost$'s-api", 'a$&b']) {
    const m = { schemaVersion: 2, nodes: [{ id, type: 'uml.Component', label: 'Costs API' }, { id: 'b', type: 'uml.Class', label: 'B' }, { id: 'i', type: 'uml.InformationItem', label: 'Invoice' }],
      edges: [{ id: 'f', type: 'uml.InformationFlow', from: id, to: 'b', props: { conveyed: ['i'] } }], views: [{ id: 'v', diagram: 'uml.information-flow', nodeIds: [id, 'b'] }] };
    const s = svgOf(layout(m, 'v'));
    assert.ok(s.includes(`data-o="${id.replace('&', '&amp;').replace("'", '&#39;')}"`), id); assert.ok(!/="[^"]*</.test(s), id + ': no < inside an attribute');
  }
});

test('audit 12: F2 and Enter on the flow\'s text as drawn changes nothing, though a name holds the comma that joins two conveyed names', () => {
  const m = model([N('shopper', 'Actor', 'Shopper'), N('shop', 'Component', 'Storefront'), N('nm', 'InformationItem', 'Name'), N('ad', 'InformationItem', 'Address'), N('nmad', 'InformationItem', 'Name, Address')],
    [F('f1', 'shopper', 'shop', ['nm', 'ad'])]);
  const text = layout(m, 'v').edges.find(e => e.id === 'f1').label;
  assert.equal(text, '«flow» Name, Address');
  assert.deepEqual(T.edits.rename(m, m.views[0], 'f1', text), []);
  assert.deepEqual(T.edits.rename(m, m.views[0], 'f1', 'Name, Address'), []);
  assert.deepEqual(T.edits.rename(m, m.views[0], 'f1', 'Name'), [{ op: 'set', id: 'f1', path: 'props.conveyed', value: ['nm'] }]);
});

test('a flow written inline in a view conveys as one of the model does: names, rows, text and Shift + Delete (audit 14)', () => {
  const m = { schemaVersion: 2, nodes: [N('a', 'Actor', 'Shopper'), N('s', 'Component', 'Store'), N('o', 'InformationItem', 'Order'), N('p', 'InformationItem', 'Pay')], edges: [],
    views: [{ id: 'v', diagram: 'uml.information-flow', nodeIds: ['a', 's', 'o', 'p'], edges: [F('f', 'a', 's', ['o', 'p'])] }] };
  assert.match(describe(m, 'v'), /Information item Order, conveyed by 1 flow\./);
  assert.deepEqual([T.rows(m, m.views[0], 'o'), T.text(m, m.views[0], 'f')], [['Shopper → Store'], 'Order, Pay']);
  assert.deepEqual(T.edits.remove(m, m.views[0], ['o', 'p'], true).commands.map(c => c.id), ['o', 'p', 'f']);
});

test('audit 21: docs/diagrams/model.md names each declared reference as the type declares it (conveyed is "drop empties", an instance\'s container "cascade named")', async () => {
  await import('../src/c4/views.js'); await import('../src/er/er.js');
  const { propRefs } = await import('../src/core/registry.js');
  const doc = readFileSync(new URL('../docs/diagrams/model.md', import.meta.url), 'utf8');
  for (const [anchor, type, prop] of [['`props.conveyed`', 'uml.InformationFlow', 'props.conveyed'], ['`props.container`', 'c4.ContainerInstance', 'props.container'], ['`references`', 'er.Column', 'props.references']]) {
    const at = doc.indexOf(anchor), said = /declared reference[^`]*(?:`refs`[^`]*)?`([^`]+)`/.exec(doc.slice(at));
    assert.ok(at >= 0 && said, anchor);
    assert.equal(said[1], propRefs(type)[prop], `${type} ${prop}`);
  }
});

test('audit 24: validate() names a kind in words with its article, as the view names it: "an actor", "a data type", "an enumeration", "(use case)"', () => {
  const m = structuredClone(IF), actor = m.nodes.find(n => n.type === 'uml.Actor'), flow = m.edges.find(e => e.type === 'uml.InformationFlow');
  m.nodes.push({ id: 'dt', type: 'uml.DataType', label: 'Money' }, { id: 'en', type: 'uml.Enumeration', label: 'Status' }, { id: 'ii', type: 'uml.InformationItem', label: 'Item' }, { id: 'uc', type: 'uml.UseCase', label: 'Pay' });
  flow.props.conveyed = [...flow.props.conveyed, actor.id, 'dt', 'en', 'uc'];
  m.edges.push({ id: 'f2', type: 'uml.InformationFlow', from: 'dt', to: 'uc', props: { conveyed: ['ii'] } }); m.views[0].nodeIds.push('dt', 'uc', 'ii');
  const said = validate(m).filter(p => p.rule === 'conveyed-kind' || p.rule === 'flow-ends').map(p => p.message.replace(/: (it conveys|a flow joins).*$/, ''));
  assert.deepEqual(said, [`conveyed-kind: ${flow.id} conveys "${actor.label}", an actor`, `conveyed-kind: ${flow.id} conveys "Money", a data type`,
    `conveyed-kind: ${flow.id} conveys "Status", an enumeration`, `conveyed-kind: ${flow.id} conveys "Pay", a use case`, 'flow-ends: f2 runs from "Money" (data type) to "Pay" (use case)']);
  assert.match(describe(m, m.views[0].id), /\nUse case Pay[.:,]/, 'the same words as the view\'s names');
});

// audit 26: a model flow made on view A could convey an item only view A holds (view.nodes), and a model table's column row
// typed on view A could reference a column of a table only it holds: other views then named the item or column by its id
test('audit 26: a model flow conveys no element only this view holds, nor does a model column reference one (ER)', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'shopper', type: 'uml.Actor', label: 'Shopper' }, { id: 'store', type: 'uml.Class', label: 'Storefront' }, { id: 'it0', type: 'uml.InformationItem', label: 'Card' }], edges: [],
    views: [{ id: 'a', diagram: 'uml.information-flow', title: 'A', nodeIds: ['shopper', 'store', 'it0', 'it1'], nodes: [{ id: 'it1', type: 'uml.InformationItem', label: 'Order' }] },
      { id: 'b', diagram: 'uml.information-flow', title: 'B', nodeIds: ['shopper', 'store'] }] };
  const D = diagramOf(m.views[0]), r = D.edits.connect(m, m.views[0], 'shopper', 'store', null, { type: 'uml.InformationFlow' });
  assert.deepEqual(r.pick, ['Card', 'Storefront'], 'the own item Order is not offered');
  const m2 = apply(m, r.then(0));
  assert.deepEqual(layout(m2, 'b').edges.map(e => e.aria), ['Information flow from Shopper to Storefront, conveys Card']);
  assert.deepEqual(D.edits.rename(m2, 'a', 'flow1', 'Order'), { error: 'Order lives in this view only: a flow between model elements conveys a model element' });
  assert.ok(Array.isArray(D.edits.rename(m2, 'a', 'flow1', 'Storefront')), 'a model element is still taken');
  // with only an own item to convey, the picker says why
  const m3 = structuredClone(m); m3.nodes = m3.nodes.filter(n => n.id !== 'it0'); m3.views[0].nodeIds = ['shopper', 'store', 'it1'];
  const only = { ...m3, nodes: m3.nodes.map(n => (n.id === 'store' ? { ...n, type: 'uml.Actor' } : n)) };
  assert.deepEqual(D.edits.connect(only, only.views[0], 'shopper', 'store', null, { type: 'uml.InformationFlow' }), { error: 'Order lives in this view only: a flow between model elements conveys a model element' });
  // a flow from an own element may convey an own item: it is no model flow
  const own = structuredClone(m); own.views[0].nodes.push({ id: 'kiosk', type: 'uml.Actor', label: 'Kiosk' }); own.views[0].nodeIds.push('kiosk');
  assert.ok(D.edits.connect(own, own.views[0], 'kiosk', 'store', null, { type: 'uml.InformationFlow' }).pick.includes('Order'));
  // ER: a model table's FK row naming a column of a table only this view holds is refused; one of an own table is taken
  const er = { schemaVersion: 2, nodes: [{ id: 'order', type: 'er.Entity', label: 'order', members: [{ id: 'order.id', type: 'er.Column', label: 'id', props: { primaryKey: true } }] }], edges: [],
    views: [{ id: 'a', diagram: 'er', title: 'A', nodeIds: ['order', 'cust'], nodes: [{ id: 'cust', type: 'er.Entity', label: 'customer', members: [{ id: 'cust.id', type: 'er.Column', label: 'id', props: { primaryKey: true } }] }] }] };
  const E = diagramOf(er.views[0]);
  assert.match(E.edits.member(er, er.views[0], 'order', null, 'customer_id int FK customer.id').error, /a column of a table this view alone holds/);
  assert.equal(E.edits.member(er, 'a', 'cust', null, 'order_id int FK order.id')[0].element.props.references, 'order.id');
  assert.equal(E.edits.member(er, er.views[0], 'order', null, 'parent_id int FK order.id')[0].element.props.references, 'order.id');
});

test('audit 27: F2 on a flow from an end this view alone holds may add an item this view alone holds, as L offers it; between model ends it is still refused', () => {
  const m = { schemaVersion: 2, nodes: [N('c', 'Component', 'Shop'), N('k', 'Component', 'Bank'), N('b', 'InformationItem', 'Invoice')], edges: [F('mf', 'c', 'k', ['b'])],
    views: [{ id: 'v', diagram: 'uml.information-flow', nodeIds: ['x', 'a', 'c', 'k', 'b'], nodes: [N('x', 'Actor', 'Clerk'), N('a', 'InformationItem', 'Note')] }] };
  const r = T.edits.connect(m, m.views[0], 'x', 'c', null, { type: 'uml.InformationFlow' });
  assert.ok(r.pick.includes('Note'), 'L offers the own item');
  const m2 = apply(m, r.then(r.pick.indexOf('Invoice'))), fid = m2.edges.find(e => e.from === 'x').id;
  assert.deepEqual(T.edits.rename(m2, m2.views[0], fid, 'Invoice, Note'), [{ op: 'set', id: fid, path: 'props.conveyed', value: ['b', 'a'] }]);
  assert.deepEqual(T.edits.rename(m2, m2.views[0], 'mf', 'Invoice, Note'), { error: 'Note lives in this view only: a flow between model elements conveys a model element' });
});

test('audit 28: an information item whose name the author broke draws each line whole, fitted on its own, as a component draws it', () => {
  for (const label of ['Order\nconfirmation', 'Order\r\nconfirmation note']) {
    const m = structuredClone(IF); m.nodes.find(n => n.id === 'order-info').label = label;
    const g = layout(m, V), s = svgOf(g), i = s.indexOf('data-id="order-info"'), item = s.slice(i, s.indexOf('</g>', i));
    assert.deepEqual([...item.matchAll(/<text[^>]*class="c-name"[^>]*>([^<]*)<\/text>/g)].map(x => x[1]), label.split(/\r?\n/), JSON.stringify(label));
  }
});

test('audit 28: a listed line of another kind, drawn plain, is keyed "Line" with that plain swatch; an element with no type is an "Element" in the PDF too', () => {
  const m = { schemaVersion: 2, nodes: [N('s', 'Actor', 'Shopper'), N('p', 'Component', 'Shop'), N('o', 'InformationItem', 'Order'), { id: 'u', label: 'Untyped' }],
    edges: [F('f', 's', 'p', ['o']), { id: 'd', type: 'uml.Dependency', from: 'p', to: 's', label: 'needs' }], views: [{ id: 'v', diagram: 'uml.information-flow', nodeIds: ['s', 'p', 'o', 'u'], edges: ['f', 'd'] }] };
  const g = layout(m, 'v'), d = g.edges.find(e => e.id === 'd');
  assert.deepEqual(d.end, { from: 'none', to: 'none', dashed: false });
  assert.deepEqual(g.legend.map(l => /<b>([^<]+)<\/b>/.exec(l)[1]), ['Information flow', 'Line']);
  assert.match(g.legend[1], /<path d="M2 8H26"\/>/, 'a plain swatch, as the line is drawn');
  assert.equal(layout({ ...m, views: [{ ...m.views[0], edges: ['f'] }] }, 'v').legend.length, 1, 'no other kind: no Line key');
  const ctx = mapContext(m), [els] = tablesOf(ctx, ctx.V.v, g), row = els.rows.map(r => [...r.matchAll(/<td>(.*?)<\/td>/g)].map(x => x[1])).find(c => c[0] === '<b>Untyped</b>');
  assert.equal(row[1], 'Element');
  assert.match(g.nodes.find(n => n.id === 'u').aria, /^Element Untyped/);
});

test('audit 29: the rules call an element with no type "an element", as its accessible name and the PDF do, never "an untyped"', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'a', label: 'Shop' }, N('b', 'Actor', 'Shopper'), N('i', 'InformationItem', 'Order')], edges: [F('f', 'b', 'a', ['a'])],
    views: [{ id: 'v', diagram: 'uml.information-flow', nodeIds: ['a', 'b', 'i'] }] };
  assert.equal(layout(m, 'v').byId.a.aria, 'Element Shop, conveyed by 1 flow');
  const said = validate(m).filter(p => p.rule).map(p => p.message);
  assert.ok(said.includes('conveyed-kind: f conveys "Shop", an element: it conveys information items, classes, interfaces, components and signals'), said.join('\n'));
  assert.ok(said.includes('flow-ends: f runs from "Shopper" (actor) to "Shop" (element): a flow joins two classes, interfaces, components or actors'), said.join('\n'));
  assert.ok(!said.some(s => /untyped/.test(s)), said.join('\n'));
});

test('audit 43: an element of no type, named "Element" and judged no class, is drawn under «element», not as a class', () => {
  const mk = t => ({ schemaVersion: 2, nodes: [N('a', 'Class', 'Shop'), { id: 'b', ...(t ? { type: t } : {}), label: 'Bank' }, N('i', 'InformationItem', 'Payment')],
    edges: [F('f', 'a', 'b', ['i'])], views: [{ id: 'v', diagram: 'uml.information-flow', nodeIds: ['a', 'b', 'i'] }] });
  for (const t of [undefined, '']) {
    const b = layout(mk(t), 'v').byId.b; assert.deepEqual(b.stereotypes, ['element'], JSON.stringify(t)); assert.match(b.aria, /^Element Bank/);
    assert.match(svgOf(layout(mk(t), 'v')), /«element»/);
  }
  assert.deepEqual(layout(mk('uml.Class'), 'v').byId.b.stereotypes, [], 'a class: no keyword, as before');
  assert.deepEqual(layout(mk('uml.Interface'), 'v').byId.b.stereotypes, ['interface']);
});

test('audit 50: validate() warns comment-link on a comment link with no comment at either end that an information flow view draws, as connect refuses it', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'a', type: 'uml.Class', label: 'A' }, { id: 'b', type: 'uml.Class', label: 'B' }, { id: 'n', type: 'uml.Comment', label: 'note' }],
    edges: [{ id: 'cl', type: 'uml.CommentLink', from: 'a', to: 'b' }, { id: 'ok', type: 'uml.CommentLink', from: 'n', to: 'a' }], views: [{ id: 'v', diagram: 'uml.information-flow', nodeIds: ['a', 'b', 'n'] }] };
  assert.deepEqual(T.edits.connect(m, m.views[0], 'a', 'b', {}, { type: 'uml.CommentLink' }), { error: 'A comment link runs from a comment' });
  assert.deepEqual(validate(m).map(p => [p.level, p.rule, p.path, p.ids]), [['warning', 'comment-link', 'edges[0]', ['cl', 'a', 'b']]]);
  assert.equal(validate(m)[0].message, 'comment-link: cl joins "A" and "B", neither a comment');
  // one the view does not draw (an end not shown) is not this view's to judge; a view's own line is judged at its own path
  const hid = structuredClone(m); hid.views[0].nodeIds = ['a', 'n']; assert.deepEqual(validate(hid), []);
  const own = structuredClone(m); own.edges = []; own.views[0].edges = [{ id: 'cl', type: 'uml.CommentLink', from: 'b', to: 'a' }];
  assert.deepEqual(validate(own).map(p => [p.rule, p.path]), [['comment-link', 'views[0].edges[0]']]);
  assert.deepEqual(validate(IF).filter(p => p.rule === 'comment-link'), [], 'the example as before');
});

test('audit 57: a model flow the view\'s edges list gains is counted once on the diff page: the item\'s name, describe() and its PDF row are the model after\'s', () => {
  const after = structuredClone(IF), v = after.views[0];
  v.edges = after.edges.filter(e => e.type === 'uml.InformationFlow').map(e => e.id); // the view lists its flows
  const flows = v.edges.slice(), items = after.nodes.filter(n => n.type === 'uml.InformationItem').map(n => n.id);
  const name = (m, id) => layout(m, v.id).nodes.find(n => n.id === id).aria, said = (m, id) => describe(m, v.id).split('\n').find(l => l.startsWith(name(after, id).split(',')[0] + ','));
  assert.ok(items.length >= 3);
  for (const f of flows) { // each flow put into the list, and taken out of it
    const before = structuredClone(after); before.views[0].edges = flows.filter(x => x !== f);
    for (const [a, b] of [[before, after], [after, before]]) { const d = diff(a, b).model;
      for (const id of items) { assert.equal(name(d, id), name(b, id), `${f}: ${id}`); assert.equal(said(d, id), said(b, id), `${f}: ${id}, describe()`);
        assert.deepEqual(T.rows(d, d.views[0], id), T.rows(b, b.views[0], id), `${f}: ${id}, the PDF row`); } } }
});

test('audit 82: information flow describe() and validate() scale near-linearly for 4x size (<= 16x) (timed)', () => {
  const mkItems = n => {
    const nodes = [], edges = [];
    for (let i = 0; i < n; i++) nodes.push(N('i' + i, 'InformationItem', 'Item' + i));
    nodes.push(N('c1', 'Class', 'C1'), N('c2', 'Class', 'C2'));
    for (let i = 0; i < n; i++) edges.push(F('f' + i, 'c1', 'c2', ['i' + i]));
    return { schemaVersion: 2, nodes, edges, views: [{ id: 'v0', diagram: 'uml.information-flow', title: 'V', nodeIds: nodes.map(e => e.id) }] };
  };
  const mkOneFlow = n => {
    const nodes = [N('c1', 'Class', 'C1'), N('c2', 'Class', 'C2')], conveyed = [];
    for (let i = 0; i < n; i++) { nodes.push(N('i' + i, 'InformationItem', 'Item' + i)); conveyed.push('i' + i); }
    return { schemaVersion: 2, nodes, edges: [F('f0', 'c1', 'c2', conveyed)], views: [{ id: 'v0', diagram: 'uml.information-flow', title: 'V', nodeIds: nodes.map(e => e.id) }] };
  };
  const best = (fn, k) => { let b = Infinity, out; for (let i = 0; i < k; i++) { const t = performance.now(); out = fn(); b = Math.min(b, performance.now() - t); } return [b, out]; };
  describe(mkItems(100), 'v0'); validate(mkOneFlow(100)); describe(mkOneFlow(100), 'v0');
  {
    const q = mkItems(2500), f = mkItems(10000);
    const [tq] = best(() => describe(q, 'v0'), 3), [tf, s] = best(() => describe(f, 'v0'), 2), ratio = tf / Math.max(tq, 1);
    assert.equal(s.split('\n').length, 1 + 10002 + 10000);
    assert.ok(ratio <= 8, `items describe: expected <= 8x for 4x size, got ${ratio.toFixed(2)}x (${tq.toFixed(1)}ms -> ${tf.toFixed(1)}ms)`);
  }
  {
    const q = mkOneFlow(2500), f = mkOneFlow(10000);
    const [dq] = best(() => describe(q, 'v0'), 3), [df, s] = best(() => describe(f, 'v0'), 2), dr = df / Math.max(dq, 1);
    assert.equal(s.split('\n').length, 1 + 10002 + 1);
    assert.ok(dr <= 8, `conveyed describe: expected <= 8x for 4x size, got ${dr.toFixed(2)}x (${dq.toFixed(1)}ms -> ${df.toFixed(1)}ms)`);
    const [vq] = best(() => validate(q), 3), [vf, probs] = best(() => validate(f), 2), vr = vf / Math.max(vq, 1);
    assert.deepEqual(probs, []);
    assert.ok(vr <= 8, `conveyed validate: expected <= 8x for 4x size, got ${vr.toFixed(2)}x (${vq.toFixed(1)}ms -> ${vf.toFixed(1)}ms)`);
  }
});

test('audit 82: information flow describe(), layout(), and rows() handle duplicate conveyed entries, inline flows, and diff models identically', () => {
  const m = { schemaVersion: 2, nodes: [N('a', 'Class', 'A'), N('b', 'Class', 'B'), N('i0', 'InformationItem', 'Order')],
    edges: [F('f1', 'a', 'b', ['i0', 'i0'])], views: [{ id: 'v', diagram: 'uml.information-flow', title: 'Dup', nodeIds: ['a', 'b', 'i0'] }] };
  assert.equal(layout(m, 'v').byId.i0.aria, 'Information item Order, conveyed by 1 flow');
  assert.match(describe(m, 'v'), /Information item Order, conveyed by 1 flow\./);
  assert.deepEqual(T.rows(m, m.views[0], 'i0'), ['A → B']);
  assert.deepEqual(validate(m).map(p => p.rule), ['conveyed-once']);
  const inl = { schemaVersion: 2, nodes: [N('a', 'Class', 'A'), N('b', 'Class', 'B'), N('i0', 'InformationItem', 'Order')],
    edges: [], views: [{ id: 'v', diagram: 'uml.information-flow', title: 'Inl', nodeIds: ['a', 'b', 'i0'], edges: [F('f1', 'a', 'b', ['i0'])] }] };
  assert.match(describe(inl, 'v'), /Information item Order, conveyed by 1 flow\./);
  assert.deepEqual(T.rows(inl, inl.views[0], 'i0'), ['A → B']);
});

test('audit 84 #16: IF_TYPE.rows returns [] (not null) for unconveyed elements in shared multi-view models', () => {
  const m = {
    schemaVersion: 2,
    nodes: [
      { id: 'c1', type: 'uml.Class', label: 'Order', members: [{ id: 'p1', type: 'uml.Property', label: 'total' }, { id: 'o1', type: 'uml.Operation', label: 'submit' }] },
      { id: 'i1', type: 'uml.Interface', label: 'Mailer', members: [{ id: 'o2', type: 'uml.Operation', label: 'send' }] },
      { id: 'k1', type: 'uml.Component', label: 'Gateway', members: [{ id: 'pt1', type: 'uml.Port', label: 'api' }] },
      { id: 'x1', type: 'uml.Class', label: 'Invoice' },
    ],
    edges: [{ id: 'f1', type: 'uml.InformationFlow', from: 'c1', to: 'i1', props: { conveyed: ['x1'] } }],
    views: [
      { id: 'cls', diagram: 'uml.class', nodeIds: ['c1', 'i1', 'k1'] },
      { id: 'ifv', diagram: 'uml.information-flow', nodeIds: ['c1', 'i1', 'k1', 'x1'] },
    ],
  };
  const v = m.views[1];
  for (const id of ['c1', 'i1', 'k1']) assert.deepEqual(T.rows(m, v, id), [], id);
  assert.deepEqual(T.rows(m, v, 'x1'), ['Order → Mailer']);
  assert.equal(T.rows(m, v, 'missing'), null);
  assert.equal(T.rows(m, v, 'f1'), null);
});

test('audit 85 #15: IF_TYPE.rows, IF_TYPE.text, and tablesOf resolve cross-view view.nodes labels without canvas bleed', () => {
  const m = {
    schemaVersion: 2,
    nodes: [
      N('r1', 'Class', 'RootSender'),
      N('r2', 'Class', 'RootReceiver'),
      N('iRoot', 'InformationItem', 'RootItem'),
    ],
    edges: [
      F('fMixed', 'r1', 'vnB', ['iRoot'], 'cross'),
    ],
    views: [
      { id: 'v1', diagram: 'uml.information-flow', title: 'Main', nodeIds: ['r1', 'r2', 'iRoot'] },
      {
        id: 'v2',
        diagram: 'uml.information-flow',
        title: 'Local',
        nodes: [
          N('vnA', 'Class', 'LocalAlpha'),
          N('vnB', 'Actor', 'LocalBeta'),
          N('vnItem', 'InformationItem', 'LocalPayload'),
          N('r1', 'Class', 'ShadowedOtherName'),
        ],
        nodeIds: ['vnA', 'vnB', 'vnItem', 'r1'],
        edges: [
          F('fLocal', 'vnA', 'vnB', ['vnItem'], 'sync'),
          F('fRootToLocal', 'r1', 'vnA', ['iRoot']),
        ],
      },
    ],
  };

  const [v1, v2] = m.views;
  // rows() on v1 must resolve LocalAlpha and LocalBeta from v2.nodes instead of raw ids
  assert.deepEqual(T.rows(m, v1, 'iRoot'), ['RootSender → LocalBeta', 'RootSender → LocalAlpha']);
  assert.deepEqual(T.rows(m, v2, 'vnItem'), ['LocalAlpha → LocalBeta']);

  // text() must resolve LocalPayload from v2.nodes across views without leaking 'vnItem'
  assert.equal(T.text(m, v1, 'fLocal'), 'sync: LocalPayload');
  assert.equal(T.text(m, v2, 'fLocal'), 'sync: LocalPayload');
  assert.equal(T.text(m, v1, 'fMixed'), 'cross: RootItem');
  assert.equal(T.text(m, v2, 'fRootToLocal'), 'RootItem');

  // tablesOf must display human labels, never raw ids vnA / vnB / vnItem
  const ctx = mapContext(m), cells = r => [...r.matchAll(/<td>(.*?)<\/td>/g)].map(x => x[1]);
  const [e1] = tablesOf(ctx, ctx.V.v1, ctx.buildGeo('v1'));
  const iRow = e1.rows.map(cells).find(c => c[0] === '<b>RootItem</b>');
  assert.ok(iRow[2].includes('RootSender → LocalBeta'), iRow[2]);
  assert.ok(iRow[2].includes('RootSender → LocalAlpha'), iRow[2]);
  assert.ok(!iRow[2].includes('vnB') && !iRow[2].includes('vnA'), iRow[2]);
  const [e2, l2] = tablesOf(ctx, ctx.V.v2, ctx.buildGeo('v2'));
  const vnRow = e2.rows.map(cells).find(c => c[0] === '<b>LocalPayload</b>');
  assert.equal(vnRow[2], '<p>LocalAlpha → LocalBeta</p>');
  const fLocalRow = l2.rows.map(cells).find(c => c[0].includes('LocalAlpha → LocalBeta'));
  assert.equal(fLocalRow[1], 'sync: LocalPayload');

  // Canvas isolation: v1 layout must NOT bleed v2.nodes onto v1, and root node label wins on v1
  const g1 = layout(m, 'v1');
  assert.deepEqual(g1.nodes.map(n => n.id), ['r1', 'r2', 'iRoot']);
  assert.equal(g1.byId.r1.label, 'RootSender');
});

test('audit 91 [10]: ifRename parses multi-colon/comma inputs linearly without surrogate corruption (timed)', async () => {
  const { performance } = await import('node:perf_hooks');
  const m = {
    schemaVersion: 2,
    nodes: [
      N('a', 'Class', 'A'),
      N('b', 'Class', 'B'),
      N('i1', 'InformationItem', 'Order'),
      N('i2', 'InformationItem', 'Order'),
      N('i3', 'InformationItem', 'a: b, c'),
    ],
    edges: [F('f', 'a', 'b', ['i1'])],
    views: [{ id: 'v', diagram: 'uml.information-flow', nodeIds: ['a', 'b', 'i1', 'i2', 'i3'] }],
  };
  const v = m.views[0];
  // Correctness across surrogate pairs, duplicate names, and multi-comma colon names
  assert.deepEqual(T.edits.rename(m, v, 'f', '😀: Order'), [{ op: 'set', id: 'f', path: 'label', value: '😀' }]);
  assert.deepEqual(T.edits.rename(m, v, 'f', 'step: a: b, c, Order, Order'), [
    { op: 'set', id: 'f', path: 'props.conveyed', value: ['i3', 'i1', 'i2'] },
    { op: 'set', id: 'f', path: 'label', value: 'step' },
  ]);

  const best = (fn, k) => {
    let b = Infinity, out;
    for (let i = 0; i < k; i++) { const t = performance.now(); out = fn(); b = Math.min(b, performance.now() - t); }
    return [b, out];
  };
  // >= 2 warmups before measuring
  T.edits.rename(m, v, 'f', 'x:,'.repeat(400));
  T.edits.rename(m, v, 'f', 'x:'.repeat(400) + ', Order, '.repeat(100));

  for (const [label, q, mk, expectOk] of [
    ['invalid colon+comma', 12800, n => 'x:,'.repeat(n), false],
    ['valid colon+comma', 8000, n => 'x:'.repeat(n) + ', ' + 'Order, '.repeat(n), true],
  ]) {
    const sq = mk(q), sf = mk(4 * q);
    const [tq] = best(() => T.edits.rename(m, v, 'f', sq), 3);
    const [tf, res] = best(() => T.edits.rename(m, v, 'f', sf), 2);
    if (expectOk) assert.ok(Array.isArray(res), `${label}: expected commands`);
    else assert.deepEqual(res, { error: 'No information item or classifier is named x:' }, label);
    const ratio = tf / Math.max(tq, 1);
    assert.ok(ratio <= 8 && tf < 1000, `${label}: expected <= 8x and < 1s, got ${ratio.toFixed(2)}x (${tq.toFixed(1)}ms -> ${tf.toFixed(1)}ms)`);
  }
});

test('audit 91 [13]: ifRemove includes view.nodes endpoints and resolves local item names in cascade commands and say hints', () => {
  // 1. Flow endpoint lives in view.nodes while conveyed item is in model.nodes
  const mLocalEnd = {
    schemaVersion: 2,
    nodes: [N('b', 'Class', 'B'), N('it', 'InformationItem', 'Item')],
    edges: [],
    views: [{
      id: 'v', title: 'IF', diagram: 'uml.information-flow', nodeIds: ['a', 'b', 'it'],
      nodes: [N('a', 'Class', 'A')],
      edges: [F('f', 'a', 'b', ['it'])],
    }],
  };
  assert.deepEqual(T.edits.remove(mLocalEnd, mLocalEnd.views[0], ['it'], true), {
    commands: [{ op: 'delete', id: 'it' }, { op: 'delete', id: 'f' }],
    say: 'Deleted "Item" and the 1 flow that conveyed nothing else: A → B',
  });
  assert.deepEqual(T.edits.remove(mLocalEnd, mLocalEnd.views[0], ['a'], true), null, 'endpoint deleted: flow goes with its end');

  // 2. Conveyed item lives in view.nodes (both Shift+Delete and Delete)
  const mLocalItem = {
    schemaVersion: 2,
    nodes: [N('a', 'Class', 'A'), N('b', 'Class', 'B')],
    edges: [],
    views: [{
      id: 'v', title: 'IF', diagram: 'uml.information-flow', nodeIds: ['a', 'b', 'it'],
      nodes: [N('it', 'InformationItem', 'LocalItem')],
      edges: [F('f', 'a', 'b', ['it'])],
    }],
  };
  for (const fromModel of [true, false]) {
    assert.deepEqual(T.edits.remove(mLocalItem, mLocalItem.views[0], ['it'], fromModel), {
      commands: [{ op: 'delete', id: 'it' }, { op: 'delete', id: 'f' }],
      say: 'Deleted "LocalItem" and the 1 flow that conveyed nothing else: A → B',
    });
  }

  // 3. Flow endpoint lives in another view's view.nodes
  const mMulti = {
    schemaVersion: 2,
    nodes: [N('b', 'Class', 'B'), N('it', 'InformationItem', 'Item')],
    edges: [],
    views: [
      { id: 'v1', title: 'IF1', diagram: 'uml.information-flow', nodeIds: ['b', 'it'] },
      {
        id: 'v2', title: 'IF2', diagram: 'uml.information-flow', nodeIds: ['a', 'b', 'it'],
        nodes: [N('a', 'Class', 'A2')],
        edges: [F('f2', 'a', 'b', ['it'])],
      },
    ],
  };
  assert.deepEqual(T.edits.remove(mMulti, mMulti.views[0], ['it'], true), {
    commands: [{ op: 'delete', id: 'it' }, { op: 'delete', id: 'f2' }],
    say: 'Deleted "Item" and the 1 flow that conveyed nothing else: A2 → B',
  });
});

test('audit 92 [12]: ifRemove handles mixed plain-Delete selections of view-owned items and model elements without dropping cascades', () => {
  const mk = (extraEdges = [], viewMore = {}) => ({
    schemaVersion: 2,
    nodes: [N('c1', 'Class', 'C1'), N('c2', 'Class', 'C2'), N('c3', 'Class', 'C3'), N('itKeep', 'InformationItem', 'Keep')],
    edges: [F('f1', 'c1', 'c2', ['itOwn']), ...extraEdges],
    views: [{
      id: 'v', title: 'IF', diagram: 'uml.information-flow',
      nodeIds: ['c1', 'c2', 'c3', 'itKeep', 'itOwn'],
      nodes: [N('itOwn', 'InformationItem', 'OwnItem')],
      ...viewMore,
    }],
  });

  // A: [itOwn, c3] hides c3, deletes itOwn + emptied f1; typedEditor and CLI apply cleanly
  const mA = mk();
  const rA = T.edits.remove(mA, mA.views[0], ['itOwn', 'c3'], false);
  assert.deepEqual(rA, {
    commands: [{ op: 'hide', id: 'c3', view: 'v' }, { op: 'delete', id: 'itOwn' }, { op: 'delete', id: 'f1' }],
    say: 'Deleted "OwnItem" and the 1 flow that conveyed nothing else: C1 → C2; hid "C3"',
  });
  const afterA = apply(mA, rA.commands);
  assert.ok(afterA.nodes.some(n => n.id === 'c3'), 'c3 stays in model.nodes');
  assert.deepEqual(afterA.views[0].nodeIds, ['c1', 'c2', 'itKeep']);
  assert.equal(afterA.edges.length, 0);

  let emitted = null, statusMsg = '';
  const ed = typedEditor({
    root: { addEventListener() {} }, stage: { addEventListener() {} }, can: () => true,
    say() {}, status: s => { statusMsg = s; }, emit: c => { emitted = c; return true; },
    view: () => 'v', model: () => mA, picked: () => [], sel: () => null,
    geo: () => layout(mA, 'v'), cam: () => null, focus() {}, touch() {},
  });
  assert.equal(ed.remove(false, ['itOwn', 'c3']), true);
  assert.deepEqual(emitted, rA.commands);
  assert.equal(statusMsg, rA.say);

  const cli = JSON.parse(execFileSync('node', [fileURLToPath(new URL('../umlimator_edit.mjs', import.meta.url))], {
    input: JSON.stringify({ model: mA, steps: [{ tool: 'remove', view: 'v', ids: ['itOwn', 'c3'], fromModel: false }] }),
    encoding: 'utf8',
  }));
  assert.equal(cli.error, undefined, `CLI remove failed: ${cli.error}`);
  assert.equal(cli.model.edges.length, 0);
  assert.ok(cli.model.nodes.some(n => n.id === 'c3'));
  assert.ok(!cli.model.views[0].nodeIds.includes('c3'));

  // B: mixed selection with kept conveyed model item [itOwn, itKeep] does NOT cascade f2 (which still conveys itKeep)
  const mB = mk([F('f2', 'c1', 'c3', ['itOwn', 'itKeep'])]);
  const rB = T.edits.remove(mB, mB.views[0], ['itOwn', 'itKeep'], false);
  assert.deepEqual(rB.commands, [{ op: 'hide', id: 'itKeep', view: 'v' }, { op: 'delete', id: 'itOwn' }, { op: 'delete', id: 'f1' }]);
  const afterB = apply(mB, rB.commands);
  assert.deepEqual(afterB.edges.map(e => [e.id, e.props.conveyed]), [['f2', ['itKeep']]]);

  // C: inline edge on view.edges connected to c3 [itOwn, c3] applies hide before delete cleanly
  const mC = {
    schemaVersion: 2,
    nodes: [N('c1', 'Class', 'C1'), N('c3', 'Class', 'C3')],
    edges: [],
    views: [{
      id: 'v', title: 'IF', diagram: 'uml.information-flow',
      nodeIds: ['c1', 'c3', 'itOwn'],
      nodes: [N('itOwn', 'InformationItem', 'OwnItem')],
      edges: [F('f_in', 'c1', 'c3', ['itOwn'])],
    }],
  };
  const rC = T.edits.remove(mC, mC.views[0], ['itOwn', 'c3'], false);
  assert.equal(rC.commands[0].op, 'hide');
  const afterC = apply(mC, rC.commands);
  assert.deepEqual(afterC.views[0].edges, []);
  assert.ok(afterC.nodes.some(n => n.id === 'c3'));

  // D: un-hideable model edge when !Array.isArray(view.edges) does not throw, and view.subject is kept
  const mD = mk([F('f_keep', 'c1', 'c3', ['itKeep'])], { subject: 'c3' });
  const rD = T.edits.remove(mD, mD.views[0], ['itOwn', 'f_keep', 'c3'], false);
  assert.deepEqual(rD.commands, [{ op: 'delete', id: 'itOwn' }, { op: 'delete', id: 'f1' }]);
  const afterD = apply(mD, rD.commands);
  assert.deepEqual(afterD.edges.map(e => e.id), ['f_keep']);
  assert.match(rD.say, /kept "C3"/);
});

test('audit 94 [8]: ifProblems avoids duplicate missing-ID flow-ends errors and resolves non-node endpoints via extraEnds', async () => {
  const { ifProblems } = await import('../src/uml/information.js');
  const m = {
    schemaVersion: 2,
    nodes: [
      { id: 'c1', type: 'uml.Component', label: 'API' },
      { id: 'c2', type: 'uml.Component', label: 'Billing' },
      { id: 'tbl', type: 'er.Entity', label: 'Orders' },
      { id: 'col', type: 'er.Column', parent: 'tbl', label: 'total' },
      { id: 'cls', type: 'uml.Class', label: 'Order', members: [{ id: 'mem1', type: 'uml.Property', label: 'amount' }] },
      { id: 'prop', type: 'uml.Property', parent: 'cls', label: 'status' },
      { id: 'assoc', type: 'uml.Association', from: 'cls', to: 'c1' },
      { id: 'item', type: 'uml.InformationItem', label: 'OrderPlaced' },
      { id: 'note', type: 'uml.Comment', label: 'Audit' },
    ],
    edges: [
      { id: 'f_ok', type: 'uml.InformationFlow', from: 'c1', to: 'c2', props: { conveyed: ['item'] } },
      { id: 'f_both_miss', type: 'uml.InformationFlow', from: 'ghost_a', to: 'ghost_b', props: { conveyed: ['item'] } },
      { id: 'f_half_miss', type: 'uml.InformationFlow', from: 'c1', to: 'ghost_c', props: { conveyed: ['item'] } },
      { id: 'f_col_prop', type: 'uml.InformationFlow', from: 'col', to: 'prop', props: { conveyed: ['item'] } },
      { id: 'f_mem', type: 'uml.InformationFlow', from: 'mem1', to: 'c2', props: { conveyed: ['item'] } },
      { id: 'f_other_box', type: 'uml.InformationFlow', from: 'box_shared', to: 'c2', props: { conveyed: ['item'] } },
    ],
    views: [
      {
        id: 'if1',
        title: 'IF 1',
        diagram: 'uml.information-flow',
        nodeIds: ['c1', 'c2', 'item', 'tbl', 'col', 'cls', 'prop'],
        edges: [
          'f_ok', 'f_both_miss', 'f_half_miss', 'f_col_prop', 'f_mem', 'f_other_box',
          { id: 'f_inline_miss', type: 'uml.InformationFlow', from: 'ghost_inline', to: 'c2', props: { conveyed: ['item'] } },
          { id: 'f_inline_frag', type: 'uml.InformationFlow', from: 'frag1', to: 'c2', props: { conveyed: ['item'] } },
          { id: 'f_inline_edge', type: 'uml.InformationFlow', from: 'e_seq', to: 'c2', props: { conveyed: ['item'] } },
          { id: 'f_inline_box', type: 'uml.InformationFlow', from: 'box_shared', to: 'c1', props: { conveyed: ['item'] } },
          { id: 'f_bad_node', type: 'uml.InformationFlow', from: 'note', to: 'c1', props: { conveyed: ['item'] } },
        ],
        containers: [{ id: 'box_shared', title: 'Zone IF1', nodeIds: ['c1'] }],
      },
      {
        id: 'seq1',
        title: 'Seq',
        diagram: 'uml.sequence',
        nodeIds: ['c1', 'c2'],
        edges: [{ id: 'e_seq', type: 'uml.Message', from: 'c1', to: 'c2', label: 'send' }],
        fragments: [{ id: 'frag1', type: 'uml.CombinedFragment', operator: 'opt' }],
        containers: [{ id: 'box_shared', title: 'Zone Seq', nodeIds: ['c2'] }],
      },
      {
        id: 'if2',
        title: 'IF 2',
        diagram: 'uml.information-flow',
        nodeIds: ['c1', 'c2', 'item'],
        edges: [{ id: 'f_if2_miss', type: 'uml.InformationFlow', from: 'e_info_miss', to: 'c1', props: { conveyed: ['item'] } }],
        nodes: [{ id: 'local_cls', type: 'uml.Class', label: 'LocalClass', members: [{ id: 'local_mem', label: 'lm' }] }],
        containers: [{ id: 'box_shared', title: 'Zone IF2', nodeIds: ['c2'] }],
      },
    ],
  };

  // Validate both full validate(m) and direct ifProblems(m)
  const vp = validate(m);
  const dp = ifProblems(m);

  // 1) Missing IDs never produce duplicate flow-ends errors with "(nothing)"
  assert.deepEqual(dp.filter(p => p.message.includes('(nothing)')), []);
  assert.deepEqual(vp.filter(p => p.rule === 'flow-ends' && p.message.includes('(nothing)')), []);
  for (const missId of ['f_both_miss', 'f_half_miss', 'f_inline_miss', 'f_if2_miss']) {
    assert.equal(vp.filter(p => p.rule === 'flow-ends' && p.ids.includes(missId)).length, 0, `${missId} must not duplicate missing-ID error`);
  }
  assert.ok(vp.some(p => /ghost_a/.test(p.message)), 'core missing-ID check still reports missing endpoints');
  assert.ok(vp.some(p => /e_info_miss/.test(p.message)), 'core missing-ID check still reports e_info_miss');

  // 2) Non-node endpoints resolve via extraEnds with real labels & kinds
  const colMsg = dp.find(p => p.rule === 'flow-ends' && p.ids.includes('f_col_prop'))?.message;
  assert.match(colMsg, /^flow-ends: f_col_prop runs from "total" \(column\) to "status" \(property\):/);
  const memMsg = dp.find(p => p.rule === 'flow-ends' && p.ids.includes('f_mem'))?.message;
  assert.match(memMsg, /^flow-ends: f_mem runs from "amount" \(property\) to "Billing" \(component\):/);
  const fragMsg = dp.find(p => p.rule === 'flow-ends' && p.ids.includes('f_inline_frag'))?.message;
  assert.match(fragMsg, /\(combined fragment\)/);
  const edgeMsg = dp.find(p => p.rule === 'flow-ends' && p.ids.includes('f_inline_edge'))?.message;
  assert.match(edgeMsg, /"send" \(message\)/);
  // Inline edge uses its own view's container box title ("Zone IF1"), not seq1's or if2's
  const boxInlineMsg = dp.find(p => p.rule === 'flow-ends' && p.ids.includes('f_inline_box'))?.message;
  assert.match(boxInlineMsg, /^flow-ends: f_inline_box runs from "Zone IF1" \(box\) to "API" \(component\):/);
  // Invalid top-level node & valid flow still behave cleanly
  const badNodeMsg = dp.find(p => p.rule === 'flow-ends' && p.ids.includes('f_bad_node'))?.message;
  assert.match(badNodeMsg, /^flow-ends: f_bad_node runs from "Audit" \(comment\) to "API" \(component\):/);
  assert.equal(dp.filter(p => p.ids.includes('f_ok')).length, 0);

  // 3) Model flow referencing a member inside view.nodes still resolves under validate(m)
  const mViewMem = {
    schemaVersion: 2,
    nodes: [{ id: 'c1', type: 'uml.Component', label: 'API' }, { id: 'item', type: 'uml.InformationItem', label: 'Payload' }],
    edges: [{ id: 'f_vm', type: 'uml.InformationFlow', from: 'local_mem', to: 'c1', props: { conveyed: ['item'] } }],
    views: [
      { id: 'if1', title: 'IF', diagram: 'uml.information-flow', nodeIds: ['c1', 'item'], edges: ['f_vm'] },
      { id: 'cview', title: 'Cls', diagram: 'uml.class', nodeIds: ['local_cls'], nodes: [{ id: 'local_cls', type: 'uml.Class', label: 'Local', members: [{ id: 'local_mem', label: 'lm' }] }] },
    ],
  };
  const vmMsg = validate(mViewMem).find(p => p.rule === 'flow-ends' && p.ids.includes('f_vm'))?.message;
  assert.match(vmMsg, /^flow-ends: f_vm runs from "lm" \(member\) to "API" \(component\):/);
});
