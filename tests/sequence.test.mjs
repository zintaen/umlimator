// The sequence type, uml.sequence (work package 3.3, notes/stage-3.md §4 and §5), in Node on the sources: its definition,
// example 11 laid out clean with its names and reading order (geo.order), each validator with a passing and a failing
// fixture, describe() and the legend, every gesture hook's commands through apply(), a 30-step session undone, redone and
// reopened, and P1's budget on a stress view. tests/sequence.html draws the same in Chrome.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { diagramOf } from '../src/core/registry.js';
import { apply } from '../src/core/apply.js';
import { history } from '../src/core/history.js';
import { layout } from '../src/map/api.js';
import { validate } from '../src/map/validate.js';
import { describe as describeView } from '../src/map/insight.js';
import { mapContext } from '../src/map/context.js';
import { tablesOf } from '../src/page/print.js';
import { tagSize, guardSize } from '../src/uml/frame.js';
import { SEQ_TYPE, SQ_RULES, sqProblems, sqConnect, sqMoveTo, sqWrap, sqAdd, sqRemove, sqOwner } from '../src/uml/sequence.js';
import { check } from '../docs/diagrams/examples/check.mjs';

const SEQ = JSON.parse(readFileSync(new URL('../examples/checkout-sequence.json', import.meta.url)));
const V = m => m.views[0], ids = list => list.map(x => (typeof x === 'string' ? x : x.id)), at = (m, id) => V(m).edges.find(e => e.id === id);
const errors = m => validate(m).filter(p => p.level === 'error');
const rules = (m, level) => sqProblems(m, V(m)).filter(p => !level || p.level === level).map(p => [p.rule, p.ids]);
const M = (id, from, to, sort, more = {}) => ({ id, type: 'uml.Message', from, to, label: id, ...more, props: { sort, ...(more.props || {}) } });
// a small view: lifelines A, B, C; occurrences and fragments as given
const seq = (edges, fragments = [], more = {}) => ({ schemaVersion: 2, nodes: ['A', 'B', 'C'].map(id => ({ id, type: 'uml.Lifeline', label: id })), edges: [],
  views: [{ id: 'v', diagram: 'uml.sequence', nodeIds: ['A', 'B', 'C'], edges, fragments, ...more }] });
const ALT = (id, ...ops) => ({ id, type: 'uml.CombinedFragment', props: { operator: 'alt' }, members: ops.map(o => ({ id: o, type: 'uml.InteractionOperand', label: o })) });
const FR = (id, op, parent, ...ops) => ({ id, type: 'uml.CombinedFragment', ...(parent ? { parent } : {}), props: { operator: op }, members: ops.map(o => ({ id: o, type: 'uml.InteractionOperand', label: o })) });
// a hook's commands ({ commands, say } too: remove with a lifeline) applied: the model, and it adds no error
const cmdsOf = r => (r && Array.isArray(r.commands) ? r.commands : r);
const run = (m, r) => { const cmds = cmdsOf(r); assert.ok(Array.isArray(cmds) && cmds.length, JSON.stringify(r)); const n = apply(m, cmds); assert.deepEqual(errors(n), []); return n; };

test('the definition: palette, lines with their sorts, items, wraps, refs, a layout of its own with no pins and no key, the hooks', () => {
  const T = diagramOf({ diagram: 'uml.sequence' });
  assert.equal(T, SEQ_TYPE);
  assert.deepEqual(T.elements.map(e => e.type), ['uml.Lifeline', 'uml.InteractionUse']); // never the fragment: add … in: 'view' puts it in fragments
  assert.deepEqual(T.lines.map(l => [l.type, l.label, l.props.sort]), [['uml.Message', 'Call', 'call'], ['uml.Message', 'Async', 'async'], ['uml.Message', 'Reply', 'reply'], ['uml.Message', 'Create', 'create'], ['uml.Message', 'Delete', 'delete']]);
  assert.deepEqual([T.items, T.wraps], [['uml.InteractionUse'], ['alt', 'opt', 'loop', 'par', 'break']]);
  assert.deepEqual(T.refs, { 'uml.Message': { 'props.replyTo': 'cascade' }, 'uml.InteractionUse': { 'props.covers': 'drop' } });
  assert.deepEqual([typeof T.layout.run, T.layout.pins, T.layout.key], ['function', false, undefined]);
  assert.deepEqual(Object.keys(T.edits), ['connect', 'moveTo', 'wrap', 'add', 'remove', 'rename', 'owner']);
  assert.deepEqual(Object.keys(T.rules), ['parent-operand', 'contiguous', 'message-ends', 'reply-call', 'reply-once', 'create-once', 'delete-once', 'sort', 'covers', 'operator', 'empty', 'view']);
  assert.ok(T.member.holds({ type: 'uml.CombinedFragment' }) && !T.member.holds({ type: 'uml.Lifeline' }));
  assert.deepEqual(T.member.edit({ id: 'f1-paid' }, ' paid '), { commands: [{ op: 'set', id: 'f1-paid', path: 'label', value: 'paid' }] });
});

// clean: what holds text never meets (heads, labels, tags, guards, uses), no label lies on a bar, no line runs through a head
function unclean(g, model) {
  const o = g.ta, v = V(model), F = new Map(v.fragments.map(f => [f.id, f])), bad = [];
  const meets = (a, b, k = .5) => a.x + k < b.x + b.w && b.x + k < a.x + a.w && a.y + k < b.y + b.h && b.y + k < a.y + a.h;
  const solid = [...o.heads.map(h => ['head ' + h.id, h]), ...o.lines.filter(l => l.lbl.w).map(l => ['label ' + l.id, l.lbl]), ...o.spans.map(s => ['use ' + s.id, s]),
    ...o.frames.flatMap(f => [['tag ' + f.id, { x: f.x, y: f.y, ...tagSize(F.get(f.id).props.operator) }],
      ...f.parts.map((p, k) => { const s = guardSize(F.get(f.id).members[k].label); return s.w ? ['guard ' + p.id, { x: p.gx, y: p.gy, ...s }] : null; }).filter(Boolean)])];
  solid.forEach(([a, p], i) => solid.slice(i + 1).forEach(([b, q]) => { if (meets(p, q)) bad.push(`${a} meets ${b}`); }));
  o.lines.forEach(l => o.bars.forEach(b => { if (l.lbl.w && meets(l.lbl, b)) bad.push(`label ${l.id} on a bar of ${b.head}`); }));
  o.lines.forEach(l => l.pts.slice(1).forEach((q, k) => { const p = l.pts[k], s = { x: Math.min(p[0], q[0]), y: Math.min(p[1], q[1]), w: Math.abs(q[0] - p[0]) || .01, h: Math.abs(q[1] - p[1]) || .01 };
    o.heads.forEach(h => { if (meets(s, { x: h.x + 1, y: h.y + 1, w: h.w - 2, h: h.h - 2 }, 0)) bad.push(`${l.id} through head ${h.id}`); }); }));
  return [...bad, ...g.problems.map(p => p.message)];
}

test('example 11 lays out clean: five heads, ten messages, two frames and a use; 3.1\'s bars; no problem', () => {
  const g = layout(SEQ, 'checkout-sequence');
  assert.deepEqual(unclean(g, SEQ), []);
  assert.deepEqual([g.map, g.nodes.filter(n => n.shape === 'lifeline').length, g.edges.length, g.ta.frames.map(f => f.id), g.ta.spans.map(s => s.id)], [false, 5, 10, ['f1', 'f2'], ['f3']]);
  assert.deepEqual(g.ta.bars.map(b => [b.head, b.depth]), [['lifeline-storefront', 1], ['lifeline-api', 1], ['lifeline-payments', 1], ['lifeline-api', 2]]);
  assert.equal(g.ta.heads.find(h => h.id === 'receipt').y > g.ta.heads.find(h => h.id === 'lifeline-api').y, true); // created by m6: lowered to its arrow
  // the ends each sort draws (src/typed/draw.js's table), the labels, and a slot per gap and per operand end
  assert.deepEqual(Object.fromEntries(g.edges.map(e => [e.id, [e.end.to, !!e.end.dashed]])), { m1: ['arrow', false], m2: ['arrow', false], m3: ['arrow', false], m4: ['arrow', false],
    m5: ['open', true], m6: ['open', true], m7: ['open', false], m8: ['open', true], m9: ['open', true], m10: ['open', true] });
  assert.deepEqual(g.edges.map(e => e.lbl.text), V(SEQ).edges.filter(e => e.type === 'uml.Message').map(e => e.label));
  assert.equal(g.slots.length, 17); // one per gap between occurrences and per operand end, and one at each end of the interaction
  assert.equal(g.byId.f1.shape, 'frame'); assert.equal(g.byId['f1-declined'].shape, 'operand'); assert.equal(g.byId.f3.shape, 'use');
});

test('reading order (S13): heads left to right, then each fragment before its first operand, each operand before what it holds, in time order', () => {
  assert.deepEqual(layout(SEQ, 'checkout-sequence').order, ['lifeline-shopper', 'lifeline-storefront', 'lifeline-api', 'lifeline-payments', 'receipt', 'm1', 'm2', 'm3', 'm4', 'f1', 'f1-paid', 'm5', 'm6', 'f2', 'f2-notify', 'm7', 'f3', 'f1-declined', 'm8', 'm9', 'm10']);
  // an empty fragment, drawn at its parent's end, is read there
  const m = seq([M('a', 'A', 'B', 'call')], [FR('e', 'opt', null, 'e1')]);
  assert.deepEqual(layout(m, 'v').order, ['A', 'B', 'C', 'a', 'e', 'e1']);
});

test('accessible names (A1): heads, messages with their place and operand, fragments, operands, uses', () => {
  const g = layout(SEQ, 'checkout-sequence'), name = id => (g.byId[id] || g.edges.find(e => e.id === id)).aria;
  assert.equal(name('lifeline-api'), 'Lifeline api : ShopApi');
  assert.equal(name('lifeline-shopper'), 'Lifeline shopper : Shopper (actor)');
  assert.equal(name('m4'), 'Message 4 of 10: api to payments, charge(total), call');
  assert.equal(name('m5'), 'Message 5 of 10: payments to api, paid, reply, in alt, payment accepted');
  assert.equal(name('f1'), 'Combined fragment alt, 2 operands');
  assert.equal(name('f1-paid'), 'Operand payment accepted of alt, 3 occurrences');
  assert.equal(name('f3'), 'Interaction use Send receipt email, over api to receipt');
});

test('draw: outlines, stems, the use\'s box, the bars and a deleted lifeline\'s cross under the lines, in that order (§4.2)', () => {
  const m = seq([M('a', 'A', 'B', 'call'), M('d', 'A', 'B', 'delete'), { id: 'u', type: 'uml.InteractionUse', label: 'More', props: { covers: ['A', 'B'] } }], [], {});
  const { markup } = mapContext(m, {}).buildView('v'), pos = s => markup.indexOf(s);
  assert.ok(pos('class="seq-stem"') < pos('class="seq-use"') && pos('class="seq-use"') < pos('class="seq-bar"') && pos('class="seq-bar"') < pos('<g class="edges">'), markup.slice(0, 2000));
  assert.ok(pos('class="seq-bar"') < pos('class="seq-cross"') && pos('class="seq-cross"') < pos('<g class="edges">') && pos('class="seq-over"') < 0);
  assert.ok(pos('data-shape="lifeline"') > 0 && pos('data-shape="use"') > 0);
  const { markup: ex } = mapContext(SEQ, {}).buildView('checkout-sequence');
  assert.equal((ex.match(/class="frame-box"/g) || []).length, 3); // f1, f2 and the use's outline
  assert.equal((ex.match(/class="seq-bar"/g) || []).length, 4);
});

test('describe(): the view in words, in time order, nested as drawn', () => {
  const d = describeView(SEQ, 'checkout-sequence').split('\n');
  assert.equal(d[0], 'Checkout: a sequence diagram of 5 lifelines, 10 messages, 1 interaction use and 2 combined fragments.');
  assert.ok(d.includes('3. api calls itself: validate(order).'), d);
  assert.ok(d.includes('alt [payment accepted]:') && d.includes('  5. payments replies to api (answers 4): paid.') && d.includes('    7. api sends to storefront: orderPlaced.'), d);
  assert.ok(d.includes('  ref "Send receipt email" over api, payments, receipt.'), d);
  assert.equal(d[d.length - 1], '10. storefront replies to shopper (answers 1): confirmation page.');
});

test('the legend: each sort of message the view draws, in the order of the palette', () => {
  const g = layout(SEQ, 'checkout-sequence');
  assert.deepEqual(g.legend.map(h => /<b>([^<]+)<\/b>/.exec(h)[1]), ['Call', 'Async', 'Reply', 'Create']);
  assert.ok(g.legend[2].includes('stroke-dasharray'));
});

/* ---- validators: each rule with a passing fixture (example 11, and the small view below) and a failing one ---- */
const OK = seq([M('c', 'A', 'B', 'call'), M('r', 'B', 'A', 'reply', { props: { replyTo: 'c' } })]);
test('validators: example 11 and a call with its reply break no rule; validate() joins them', () => {
  assert.deepEqual(rules(SEQ), []);
  assert.deepEqual(rules(OK), []);
  assert.deepEqual(errors(SEQ), []);
  const m = structuredClone(SEQ); at(m, 'm5').parent = 'nowhere';
  assert.ok(validate(m).some(p => p.rule === 'parent-operand' && p.path === 'views[0].edges[4].parent'));
});
const FAILS = {
  'parent-operand': [seq([M('a', 'A', 'B', 'call', { parent: 'f1' })], [ALT('f1', 'o1', 'o2')]), ['a']],
  'parent-operand ': [seq([M('a', 'A', 'B', 'call', { parent: 'o1' })], [{ ...ALT('f1', 'o1'), parent: 'o1' }]), ['f1', 'o1']], // a fragment inside itself
  contiguous: [seq([M('a', 'A', 'B', 'async', { parent: 'o1' }), M('b', 'A', 'B', 'async'), M('c', 'A', 'B', 'async', { parent: 'o1' })], [FR('f1', 'opt', null, 'o1')]), ['f1', 'a', 'c']],
  'contiguous ': [seq([M('a', 'A', 'B', 'async', { parent: 'o2' }), M('b', 'A', 'B', 'async', { parent: 'o1' })], [ALT('f1', 'o1', 'o2')]), ['f1', 'a', 'b']], // operands out of members order
  'message-ends': [seq([M('a', 'A', 'Z', 'call')]), ['a', 'Z']],
  'reply-call': [seq([M('c', 'A', 'B', 'call'), M('r', 'C', 'A', 'reply', { props: { replyTo: 'c' } })]), ['r', 'c']],
  'reply-once': [seq([M('c', 'A', 'B', 'call'), M('r', 'B', 'A', 'reply', { props: { replyTo: 'c' } }), M('s', 'B', 'A', 'reply', { props: { replyTo: 'c' } })]), ['c', 'r', 's']],
  'create-once': [seq([M('a', 'A', 'C', 'async'), M('n', 'A', 'C', 'create')]), ['n', 'C', 'a']],
  'delete-once': [seq([M('d', 'A', 'C', 'delete'), M('a', 'A', 'C', 'async')]), ['d', 'C', 'a']],
  'create-once ': [seq([M('n', 'C', 'C', 'create')]), ['n', 'C']], // a lifeline does not create itself, as the connect hook says (audit 12)
  'delete-once ': [seq([M('d', 'C', 'C', 'delete')]), ['d', 'C']],
  covers: [seq([{ id: 'u', type: 'uml.InteractionUse', label: 'u', props: { covers: ['A', 'C'] } }]), ['u', 'A', 'C']],
  'covers ': [seq([{ id: 'u', type: 'uml.InteractionUse', label: 'u', props: { covers: ['A', 'Q'] } }]), ['u', 'Q']],
};
const WARNS = {
  'reply-call': [seq([M('r', 'B', 'A', 'reply')]), ['r']],
  sort: [seq([M('a', 'A', 'B', 'shout')]), ['a']],
  covers: [seq([{ id: 'u', type: 'uml.InteractionUse', label: 'u' }]), ['u']],
  operator: [seq([M('a', 'A', 'B', 'async', { parent: 'o1' })], [FR('f1', 'neg', null, 'o1')]), ['f1']],
  'operator ': [seq([M('a', 'A', 'B', 'async', { parent: 'o1' })], [FR('f1', 'opt', null, 'o1', 'o2')]), ['f1']],
  empty: [seq([M('a', 'A', 'B', 'async', { parent: 'o1' })], [ALT('f1', 'o1', 'o2')]), ['o2', 'f1']],
  'empty ': [seq([M('a', 'A', 'B', 'async')], [FR('f1', 'loop', null, 'o1')]), ['f1']],
  view: [seq([M('a', 'A', 'B', 'async')], [], { layout: { A: [0, 0] } }), ['A']],
  'view ': [seq([M('a', 'A', 'B', 'async')], [], { direction: 'right' }), []],
};
for (const [k, [m, who]] of Object.entries(FAILS)) test(`validator ${k.trim()}: an error naming its rule and its elements`, () => {
  const p = sqProblems(m, V(m)).filter(x => x.rule === k.trim());
  assert.deepEqual(p.map(x => [x.level, x.ids]), [['error', who]], JSON.stringify(sqProblems(m, V(m))));
  assert.ok(p[0].message.startsWith(k.trim() + ': ') && p[0].path.startsWith('views[0]'));
  assert.ok(errors(m).some(x => x.rule === k.trim())); // and validate() says so
});
for (const [k, [m, who]] of Object.entries(WARNS)) test(`validator ${k.trim()}: a warning naming its rule and its elements`, () => {
  assert.deepEqual(sqProblems(m, V(m)).filter(x => x.rule === k.trim()).map(x => [x.level, x.ids]), [['warning', who]], JSON.stringify(sqProblems(m, V(m))));
});
test('every rule has a failing fixture above, and check.mjs reports the type\'s errors (spike risk 4.8)', () => {
  assert.deepEqual(Object.keys(SQ_RULES).filter(r => ![...Object.keys(FAILS), ...Object.keys(WARNS)].map(k => k.trim()).includes(r)), []);
  assert.deepEqual(check(FAILS.contiguous[0], 'uml.sequence'), ['views[0].fragments[0]: contiguous: fragment f1\'s occurrences (a, c) are not one run in edges']);
  assert.deepEqual(check(WARNS.empty[0], 'uml.sequence'), []); // a warning is not a target example's failure
});

/* ---- the gesture hooks (notes/stage-3.md §5.1, §5.2) ---- */
const LINE = sort => SEQ_TYPE.lines.find(l => l.props.sort === sort);
test('connect: a new message at the end with no slot (L from a lifeline), at a slot with its operand, a reply with its call, a self-message', () => {
  const c = sqConnect(SEQ, V(SEQ), 'lifeline-shopper', 'lifeline-storefront', null, LINE('async'));
  assert.deepEqual(c, [{ op: 'add', element: { id: 'm11', type: 'uml.Message', from: 'lifeline-shopper', to: 'lifeline-storefront', props: { sort: 'async' } }, view: 'checkout-sequence', index: 11, in: 'view' }]);
  assert.equal(V(run(SEQ, c)).edges[11].id, 'm11');
  // into the declined operand, just before m8, at its slot
  const r = sqConnect(SEQ, V(SEQ), 'lifeline-api', 'lifeline-payments', { index: 8, parent: 'f1-declined' }, LINE('async'));
  assert.deepEqual(r[0].element, { id: 'm11', type: 'uml.Message', from: 'lifeline-api', to: 'lifeline-payments', parent: 'f1-declined', props: { sort: 'async' } });
  assert.deepEqual(ids(V(run(SEQ, r)).edges).slice(7, 10), ['f3', 'm11', 'm8']);
  // a reply answers the latest call back along it that nothing answers
  const c2 = run(SEQ, sqConnect(SEQ, V(SEQ), 'lifeline-api', 'lifeline-payments', null, LINE('call'))), r2 = sqConnect(c2, V(c2), 'lifeline-payments', 'lifeline-api', null, LINE('reply'));
  assert.deepEqual(r2[0].element.props, { sort: 'reply', replyTo: 'm11' });
  const s = sqConnect(SEQ, V(SEQ), 'lifeline-api', 'lifeline-api', { index: 3, parent: null }, LINE('call'));
  assert.deepEqual(ids(V(run(SEQ, s)).edges).slice(2, 5), ['m3', 'm11', 'm4']);
});
test('connect refuses what breaks a rule, with the reason for the hint line: a create after the first message, a self-delete, an end off the view', () => {
  assert.match(sqConnect(SEQ, V(SEQ), 'lifeline-api', 'lifeline-payments', null, LINE('create')).error, /^create-once: /);
  assert.match(sqConnect(SEQ, V(SEQ), 'lifeline-api', 'lifeline-payments', { index: 2, parent: null }, LINE('delete')).error, /^delete-once: /);
  assert.match(sqConnect(SEQ, V(SEQ), 'lifeline-api', 'lifeline-api', null, LINE('delete')).error, /does not delete itself/);
  assert.match(sqConnect(SEQ, V(SEQ), 'lifeline-api', 'nobody', null, LINE('call')).error, /two lifelines/);
});
test('moveTo: a message to a slot across operands (E9) is a move then a reparent; one slot by Alt + Up/Down; nothing moves with it', () => {
  const c = sqMoveTo(SEQ, V(SEQ), 'm7', { index: 9, parent: 'f1-declined' });
  assert.deepEqual(c, [{ op: 'move', id: 'm7', view: 'checkout-sequence', index: 8 }, { op: 'reparent', id: 'm7', parent: 'f1-declined' }]);
  const m = run(SEQ, c);
  assert.deepEqual(ids(V(m).edges), ['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'f3', 'm8', 'm7', 'm9', 'm10']);
  // Alt + Down from m6 (the end of f1-paid's own messages): into f2's operand, first; Alt + Up back out
  const d = run(SEQ, sqMoveTo(SEQ, V(SEQ), 'm6', { by: [0, 1] }));
  assert.deepEqual([ids(V(d).edges).slice(4, 7), at(d, 'm6').parent], [['m5', 'm6', 'm7'], 'f2-notify']);
  const u = run(d, sqMoveTo(d, V(d), 'm6', { by: [0, -1] }));
  assert.equal(JSON.stringify(u), JSON.stringify(SEQ));
  // a reply moved above its call, or the first message moved up: refused, or nothing
  assert.match(sqMoveTo(SEQ, V(SEQ), 'm5', { index: 3, parent: null }).error, /^reply-call: /);
  assert.deepEqual(sqMoveTo(SEQ, V(SEQ), 'm1', { by: [0, -1] }), []);
  // the only content of a fragment: Alt + Down steps out past it and on to the end, never back into the empty fragment
  const walk = (m, id, dy) => { const seen = []; for (let k = 0; k < 30; k++) { const c = sqMoveTo(m, V(m), id, { by: [0, dy] }); if (!c.length) return [m, seen];
    m = run(m, c); const e = at(m, id); seen.push([V(m).edges.indexOf(e), e.parent ?? null]); } assert.fail(`${id} never reached the end: ${JSON.stringify(seen)}`); };
  const one = seq([M('a', 'A', 'B', 'async'), M('b', 'A', 'B', 'async', { parent: 'o' })], [FR('f', 'opt', null, 'o')]);
  assert.deepEqual(walk(one, 'b', 1)[1], [[1, null]]);
  const [end, down] = walk(SEQ, 'm7', 1);
  assert.deepEqual(down, [[6, 'f1-paid'], [7, 'f1-paid'], [7, 'f1-declined'], [8, 'f1-declined'], [8, null], [9, null], [10, null]]);
  assert.deepEqual(walk(end, 'm7', -1)[1].at(-1), [0, null]); // and all the way back up
  assert.equal(sqMoveTo(SEQ, V(SEQ), 'm1', { by: [1, 0] }), null); // sideways: not the type's
});
test('moveTo: a fragment moves with everything it holds, one move per occurrence in order, then a reparent; never into itself', () => {
  const c = sqMoveTo(SEQ, V(SEQ), 'f2', { by: [0, -1] }); // up one slot: above m6, still in f1-paid
  assert.deepEqual(c, [{ op: 'move', id: 'm7', view: 'checkout-sequence', index: 5 }]);
  assert.deepEqual(ids(V(run(SEQ, c)).edges).slice(4, 8), ['m5', 'm7', 'm6', 'f3']);
  const out = sqMoveTo(SEQ, V(SEQ), 'f2', { index: 10, parent: null }); // after m9, at the top level
  assert.deepEqual(out, [{ op: 'move', id: 'm7', view: 'checkout-sequence', index: 9 }, { op: 'reparent', id: 'f2', parent: null }]);
  assert.deepEqual(ids(V(run(SEQ, out)).edges).slice(7, 11), ['m8', 'm9', 'm7', 'm10']);
  const f1 = sqMoveTo(SEQ, V(SEQ), 'f1', { index: 10, parent: null }); // the alt after m9: five moves
  assert.deepEqual(f1.map(x => [x.id, x.index]), [['m5', 9], ['m6', 9], ['m7', 9], ['f3', 9], ['m8', 9]]);
  assert.deepEqual(ids(V(run(SEQ, f1)).edges), ['m1', 'm2', 'm3', 'm4', 'm9', 'm5', 'm6', 'm7', 'f3', 'm8', 'm10']);
  assert.match(sqMoveTo(SEQ, V(SEQ), 'f1', { index: 0, parent: null }).error, /^reply-call: /); // above the call its replies answer
  assert.match(sqMoveTo(SEQ, V(SEQ), 'f1', { index: 6, parent: 'f2-notify' }).error, /into itself/);
  assert.match(sqMoveTo(SEQ, V(SEQ), 'f1', { index: 6, parent: null }).error, /into itself/);
});
test('moveTo: a lifeline one place left or right (Alt + Left/Right), or to its place in nodeIds (a drag); never apart from what a use covers', () => {
  assert.deepEqual(sqMoveTo(SEQ, V(SEQ), 'lifeline-api', { by: [1, 0] }), [{ op: 'move', id: 'lifeline-api', view: 'checkout-sequence', index: 3 }]);
  assert.deepEqual(V(run(SEQ, sqMoveTo(SEQ, V(SEQ), 'lifeline-storefront', { by: [-1, 0] }))).nodeIds, ['lifeline-storefront', 'lifeline-shopper', 'lifeline-api', 'lifeline-payments', 'receipt']);
  assert.deepEqual(sqMoveTo(SEQ, V(SEQ), 'receipt', { by: [1, 0] }), []);
  assert.deepEqual(V(run(SEQ, sqMoveTo(SEQ, V(SEQ), 'lifeline-storefront', { index: 0 }))).nodeIds[0], 'lifeline-storefront');
  // f3 covers api, payments and receipt: a move that takes one of them away, or puts another between, is refused
  for (const [id, to] of [['lifeline-api', { by: [-1, 0] }], ['lifeline-api', { index: 0 }], ['lifeline-shopper', { index: 3 }]]) assert.match(sqMoveTo(SEQ, V(SEQ), id, to).error, /^covers: /, `${id} ${JSON.stringify(to)}`);
  assert.equal(sqMoveTo(SEQ, V(SEQ), 'lifeline-api', { by: [0, 1] }), null); // up or down: nothing (pins: false)
  // a head dropped (the canvas's slot and the drop's point): its place among the heads as laid out, never the slot's index
  const xs = layout(SEQ, 'checkout-sequence').nodes.filter(n => n.shape === 'lifeline').map(n => n.x + n.w / 2);
  assert.deepEqual(sqMoveTo(SEQ, V(SEQ), 'lifeline-shopper', { index: 4, y: 300, parent: null, pt: [(xs[1] + xs[2]) / 2, 60] }), [{ op: 'move', id: 'lifeline-shopper', view: 'checkout-sequence', index: 1 }]);
  assert.deepEqual(sqMoveTo(SEQ, V(SEQ), 'lifeline-shopper', { index: 4, y: 300, parent: null, pt: [xs[0] + 20, 60] }), []); // back where it was
  assert.equal(sqMoveTo(SEQ, V(SEQ), 'lifeline-storefront', { index: 0, y: 300, parent: null }), null); // a slot with no point: not a place in nodeIds
  // the canvas's col (the heads it draws left of the drop, in the host's font) wins over pt measured again here
  assert.deepEqual(sqMoveTo(SEQ, V(SEQ), 'lifeline-shopper', { index: 4, y: 300, parent: null, pt: [xs[0] + 20, 60], col: 1 }), [{ op: 'move', id: 'lifeline-shopper', view: 'checkout-sequence', index: 1 }]);
  assert.match(sqMoveTo(SEQ, V(SEQ), 'lifeline-shopper', { index: 4, y: 300, parent: null, pt: [xs[0] + 20, 60], col: 2 }).error, /^covers: /);
});
test('moveTo: an operand up or down among its fragment\'s (the member list), and what it holds moves with it; the member hook adds and renames', () => {
  const c = sqMoveTo(SEQ, V(SEQ), 'f1-declined', { by: [0, -1] });
  assert.deepEqual(c, [{ op: 'move', id: 'f1-declined', index: 0 }, { op: 'move', id: 'm8', view: 'checkout-sequence', index: 4 }]);
  const m = run(SEQ, c);
  assert.deepEqual([ids(V(m).edges), V(m).fragments[0].members.map(o => o.id)], [['m1', 'm2', 'm3', 'm4', 'm8', 'm5', 'm6', 'm7', 'f3', 'm9', 'm10'], ['f1-declined', 'f1-paid']]);
  assert.equal(JSON.stringify(run(m, sqMoveTo(m, V(m), 'f1-declined', { by: [0, 1] }))), JSON.stringify(SEQ)); // and back down
  assert.deepEqual(sqMoveTo(SEQ, V(SEQ), 'f2-notify', { by: [0, 1] }), []); // the only one
  const k = run(SEQ, [{ op: 'add', element: { id: 'f1-late', type: 'uml.InteractionOperand', ...SEQ_TYPE.member.add(' late ') }, owner: 'f1' }]);
  assert.deepEqual([V(k).fragments[0].members[2].label, rules(k, 'warning')], ['late', [['empty', ['f1-late', 'f1']]]]);
  assert.deepEqual(sqMoveTo(k, V(k), 'f1-late', { index: 0 }), [{ op: 'move', id: 'f1-late', index: 0 }]); // an empty operand moves alone
  assert.equal(sqMoveTo(SEQ, V(SEQ), 'f1-declined', { index: 0, y: 200, parent: null, pt: [300, 200] }), null); // an operand dropped: not a reorder
  assert.equal(SEQ_TYPE.member.print(V(SEQ).fragments[0].members[0]), 'payment accepted');
});
test('wrap: a run of one parent becomes a fragment\'s first operand (an alt gets an else); a run with a gap, two parents or no operator is refused', () => {
  const c = sqWrap(SEQ, V(SEQ), ['m9', 'm10'], 'loop');
  assert.deepEqual(c, [{ op: 'add', element: { id: 'f4', type: 'uml.CombinedFragment', props: { operator: 'loop' }, members: [{ id: 'f4.1', type: 'uml.InteractionOperand' }] }, view: 'checkout-sequence', in: 'view' },
    { op: 'reparent', id: 'm9', parent: 'f4.1' }, { op: 'reparent', id: 'm10', parent: 'f4.1' }]);
  assert.deepEqual(ids(V(run(SEQ, c)).fragments), ['f1', 'f2', 'f4']);
  const a = run(SEQ, sqWrap(SEQ, V(SEQ), ['m6', 'f2', 'f3'], 'alt')); // in f1-paid, round the opt
  assert.deepEqual([V(a).fragments[2].parent, V(a).fragments[2].members.map(o => o.label), V(a).fragments[1].parent, at(a, 'm6').parent], ['f1-paid', [undefined, 'else'], 'f4.1', 'f4.1']);
  assert.deepEqual(layout(a, 'checkout-sequence').problems, []);
  assert.match(sqWrap(SEQ, V(SEQ), ['m1', 'm3'], 'opt').error, /m2 lies between/);
  assert.match(sqWrap(SEQ, V(SEQ), ['m4', 'm5'], 'opt').error, /different operands/);
  assert.match(sqWrap(SEQ, V(SEQ), ['m1'], 'neg').error, /operator is one of/);
  assert.match(sqWrap(SEQ, V(SEQ), ['m6', 'm7'], 'opt').error, /different operands/);
});
test('add: a lifeline after the selected one (a model node), an interaction use at a slot covering every lifeline', () => {
  const l = sqAdd(SEQ, V(SEQ), { type: 'uml.Lifeline' }, 'audit', { after: 'lifeline-storefront' });
  assert.deepEqual(l, [{ op: 'add', element: { id: 'audit1', type: 'uml.Lifeline', label: 'audit' }, view: 'checkout-sequence', index: 2 }]);
  const m = run(SEQ, l);
  assert.deepEqual([V(m).nodeIds[2], m.nodes.length], ['audit1', 6]);
  // between two lifelines f3 covers: f3 covers it too
  const c = sqAdd(SEQ, V(SEQ), { type: 'uml.Lifeline' }, 'Api', { after: 'lifeline-api' });
  assert.deepEqual(c[1], { op: 'set', id: 'f3', path: 'props.covers', value: ['lifeline-api', 'api1', 'lifeline-payments', 'receipt'] });
  assert.deepEqual(V(run(SEQ, c)).nodeIds, ['lifeline-shopper', 'lifeline-storefront', 'lifeline-api', 'api1', 'lifeline-payments', 'receipt']);
  assert.equal(sqAdd(SEQ, V(SEQ), { type: 'uml.Lifeline' }, 'x', { after: 'receipt' }).length, 1); // after the last f3 covers: f3 stays
  assert.equal(sqAdd(SEQ, V(SEQ), { type: 'uml.Lifeline' }, null, null)[0].index, 5); // last
  const u = sqAdd(SEQ, V(SEQ), { type: 'uml.InteractionUse' }, 'Log in', { index: 1, parent: null });
  assert.deepEqual(u[0], { op: 'add', element: { id: 'ref1', type: 'uml.InteractionUse', label: 'Log in', props: { covers: ['lifeline-shopper', 'lifeline-storefront', 'lifeline-api', 'lifeline-payments', 'receipt'] } }, view: 'checkout-sequence', index: 1, in: 'view' });
  assert.deepEqual(ids(V(run(SEQ, u)).edges).slice(0, 3), ['m1', 'ref1', 'm2']);
  assert.equal(sqAdd(SEQ, V(SEQ), { type: 'uml.Message' }, 'x', null), null); // not the palette's
  // from the canvas: the selection (at.sel) places a lifeline after the selected one, and a use over the selected lifelines
  assert.equal(sqAdd(SEQ, V(SEQ), { type: 'uml.Lifeline' }, 'audit', { index: 11, y: 900, parent: null, sel: ['lifeline-storefront'] })[0].index, 2);
  assert.deepEqual(sqAdd(SEQ, V(SEQ), { type: 'uml.InteractionUse' }, 'Pay', { index: 11, parent: null, sel: ['lifeline-payments', 'lifeline-storefront'] })[0].element.props.covers, ['lifeline-storefront', 'lifeline-api', 'lifeline-payments']);
});
test('remove: Delete takes a lifeline out of the view with its messages and out of each covers; Shift + Delete deletes it; a message or a fragment is deleted', () => {
  const h = sqRemove(SEQ, V(SEQ), ['receipt'], false);
  assert.deepEqual(h, { commands: [{ op: 'set', id: 'f3', path: 'props.covers', value: ['lifeline-api', 'lifeline-payments'] }, { op: 'hide', id: 'receipt', view: 'checkout-sequence' }], say: 'Removed receipt from the view, and 1 message with it' });
  const m = run(SEQ, h);
  assert.deepEqual([V(m).nodeIds.includes('receipt'), !!at(m, 'm6'), m.nodes.length], [false, false, 5]);
  assert.deepEqual(sqRemove(SEQ, V(SEQ), ['receipt'], true), { commands: [{ op: 'delete', id: 'receipt' }], say: 'Deleted receipt, and 1 message with it' });
  assert.equal(sqRemove(SEQ, V(SEQ), ['lifeline-api'], false).say, 'Removed api from the view, and 8 messages with it');
  assert.deepEqual(ids(V(run(SEQ, sqRemove(SEQ, V(SEQ), ['m4'], false))).edges), ['m1', 'm2', 'm3', 'm6', 'm7', 'f3', 'm9', 'm10']); // a call takes its replies
  const u = run(SEQ, sqRemove(SEQ, V(SEQ), ['f2'], false)); // unwrap: m7 stays, in f1-paid
  assert.deepEqual([ids(V(u).fragments), at(u, 'm7').parent], [['f1'], 'f1-paid']);
});
test('remove: an operand\'s content moves to just after its fragment, then the operand goes (S6); the last operand takes its fragment', () => {
  const m = seq([M('a', 'A', 'B', 'async', { parent: 'o1' }), M('b', 'A', 'B', 'async', { parent: 'o1' }), M('c', 'B', 'C', 'async', { parent: 'o2' }), M('d', 'C', 'A', 'async')], [ALT('f', 'o1', 'o2')]);
  const c = sqRemove(m, V(m), ['o1'], false);
  assert.deepEqual(c, [{ op: 'move', id: 'a', view: 'v', index: 2 }, { op: 'move', id: 'b', view: 'v', index: 2 }, { op: 'delete', id: 'o1' }]);
  const n = run(m, c);
  assert.deepEqual([ids(V(n).edges), at(n, 'a').parent, V(n).fragments[0].members.map(o => o.id)], [['c', 'a', 'b', 'd'], undefined, ['o2']]);
  assert.deepEqual(sqRemove(n, V(n), ['o2'], false), [{ op: 'delete', id: 'f' }]);
  assert.deepEqual(sqRemove(m, V(m), ['o2'], true), [{ op: 'delete', id: 'o2' }]); // the last in order: its content is after the fragment already
  // every operand at once: the fragment goes, and what they held stays where it is, at the top level
  const both = run(m, sqRemove(m, V(m), ['o1', 'o2'], false));
  assert.deepEqual([V(both).fragments, ids(V(both).edges), V(both).edges.map(e => e.parent ?? null)], [[], ['a', 'b', 'c', 'd'], [null, null, null, null]]);
  // example 11's paid operand: its reply would then answer charge beside the declined one, outside the alt: refused
  assert.match(sqRemove(SEQ, V(SEQ), ['f1-paid'], false).error, /^reply-once: /);
});

/* ---- definition of done 6: a 30-step session through the hooks and apply(), undone, redone, and reopened midway ---- */
const STEPS = [
  m => sqAdd(m, V(m), { type: 'uml.Lifeline' }, 'audit', { after: 'lifeline-storefront' }),
  m => sqConnect(m, V(m), 'lifeline-api', 'audit1', null, LINE('call')),
  m => [{ op: 'set', id: 'm11', path: 'label', value: 'record(order)' }],
  m => sqConnect(m, V(m), 'audit1', 'lifeline-api', null, LINE('reply')),
  m => sqMoveTo(m, V(m), 'm3', { by: [0, 1] }),
  m => sqMoveTo(m, V(m), 'm3', { by: [0, -1] }),
  m => sqWrap(m, V(m), ['m11', 'm12'], 'opt'),
  m => [{ op: 'set', id: 'f4.1', path: 'label', value: 'audited' }],
  m => sqAdd(m, V(m), { type: 'uml.InteractionUse' }, 'Archive', null),
  m => [{ op: 'set', id: 'ref1', path: 'props.refersTo', value: 'archive' }],
  m => sqMoveTo(m, V(m), 'f2', { by: [0, -1] }),
  m => sqMoveTo(m, V(m), 'f2', { by: [0, 1] }),
  m => [{ op: 'set', id: 'm7', path: 'label', value: 'orderPlaced(id)' }],
  m => sqMoveTo(m, V(m), 'lifeline-api', { by: [1, 0] }),
  m => sqMoveTo(m, V(m), 'lifeline-api', { by: [-1, 0] }),
  m => sqRemove(m, V(m), ['ref1'], false),
  m => sqConnect(m, V(m), 'lifeline-shopper', 'lifeline-storefront', null, LINE('async')),
  m => sqRemove(m, V(m), ['m13'], false),
  m => sqWrap(m, V(m), ['m7'], 'loop'),
  m => sqRemove(m, V(m), ['f5'], false),
  m => sqAdd(m, V(m), { type: 'uml.Lifeline' }, 'cache', null),
  m => sqConnect(m, V(m), 'lifeline-api', 'cache1', null, LINE('create')),
  m => sqRemove(m, V(m), ['cache1'], false),
  m => sqMoveTo(m, V(m), 'm6', { by: [0, 1] }),
  m => [{ op: 'set', id: 'f1-declined', path: 'label', value: 'payment declined' }],
  m => sqConnect(m, V(m), 'lifeline-storefront', 'lifeline-storefront', null, LINE('call')),
  m => sqRemove(m, V(m), ['audit1'], true),
  m => [{ op: 'set', view: 'checkout-sequence', path: 'title', value: 'Checkout, edited' }],
  m => sqMoveTo(m, V(m), 'm1', { by: [0, 1] }),
  m => sqMoveTo(m, V(m), 'm1', { by: [0, -1] }),
];
test('a 30-step session through the hooks: each step a transaction that adds no error; undone, redone and reopened, byte-identical', () => {
  assert.equal(STEPS.length, 30);
  const h = history(SEQ), seen = [JSON.stringify(SEQ)];
  STEPS.forEach((step, k) => { const c = cmdsOf(step(h.model)); assert.ok(Array.isArray(c) && c.length, `step ${k + 1}: ${JSON.stringify(c)}`);
    h.push(run(h.model, c)); seen.push(JSON.stringify(h.model)); });
  const end = seen[30];
  assert.notEqual(end, seen[0]);
  for (let k = 29; k >= 0; k--) assert.equal(JSON.stringify(h.undo()), seen[k], `undo to ${k}`);
  for (let k = 1; k <= 30; k++) assert.equal(JSON.stringify(h.redo()), seen[k], `redo to ${k}`);
  // saved as JSON after step 15, reopened, and the rest of the session run on what was read
  let m = JSON.parse(seen[15]);
  STEPS.slice(15).forEach(step => { m = apply(m, cmdsOf(step(m))); });
  assert.equal(JSON.stringify(m), end);
  // deleting audit took its messages, so the opt round them is empty: a warning, drawn at the end, and no error
  assert.deepEqual([errors(m), layout(m, 'checkout-sequence').problems.map(p => [p.level, p.ids])], [[], [['warning', ['f4']]]]);
});

/* ---- P1: a stress view (20 lifelines, 200 messages, 10 nested fragments) laid out and drawn as SVG markup under 100 ms ---- */
function stress() {
  const L = Array.from({ length: 20 }, (_, i) => `L${i}`), edges = [], frags = [];
  for (let k = 0; k < 10; k++) frags.push(FR(`f${k}`, k % 2 ? 'opt' : 'loop', k ? `o${k - 1}` : null, `o${k}`));
  const parent = i => { let p = null; for (let k = 0; k < 10; k++) if (i >= 50 + 5 * k && i < 150 - 5 * k) p = `o${k}`; return p; };
  for (let i = 0; i < 200; i += 2) { const a = L[i % 20], b = L[(i * 7 + 3) % 20] === a ? L[(i + 1) % 20] : L[(i * 7 + 3) % 20];
    edges.push(M(`m${i}`, a, b, 'call', parent(i) ? { parent: parent(i) } : {}), M(`m${i + 1}`, b, a, 'reply', { ...(parent(i + 1) ? { parent: parent(i + 1) } : {}), props: { replyTo: `m${i}` } })); }
  return { schemaVersion: 2, nodes: L.map(id => ({ id, type: 'uml.Lifeline', label: id, props: { represents: 'Service' } })), edges: [],
    views: [{ id: 'all', diagram: 'uml.sequence', nodeIds: L, edges, fragments: frags }] };
}
test('P1: a stress view of 20 lifelines, 200 messages and 10 nested fragments lays out and draws as SVG markup in under 100 ms (best of three) (timed)', () => {
  const m = stress();
  assert.deepEqual(sqProblems(m, V(m)).filter(p => p.level === 'error'), []);
  const best = Math.min(...[0, 1, 2].map(() => { const t = performance.now(); mapContext(m, {}).buildView('all'); return performance.now() - t; }));
  const g = layout(m, 'all');
  assert.deepEqual([g.edges.length, g.ta.frames.length, g.problems], [200, 10, []]);
  assert.ok(best < 100, `${best.toFixed(1)} ms`);
});

test('a lifeline listed twice in nodeIds is one head, drawn once (audit 1)', () => {
  const m = structuredClone(SEQ), v = V(m), id = v.nodeIds[0]; v.nodeIds.push(id);
  assert.deepEqual(layout(m, v.id).nodes.map(n => n.id), layout(SEQ, v.id).nodes.map(n => n.id));
});

test('wrap picks a fragment id whose operand ids are free too: another fragment\'s operand f1.1 makes it f2 (audit 1)', () => {
  const Mg = (id, parent) => ({ id, type: 'uml.Message', from: 'A', to: 'B', label: id, ...(parent ? { parent } : {}), props: { sort: 'async' } });
  const m = { schemaVersion: 2, nodes: ['A', 'B'].map(id => ({ id, type: 'uml.Lifeline', label: id })), edges: [],
    views: [{ id: 'v', diagram: 'uml.sequence', nodeIds: ['A', 'B'], edges: [Mg('m0'), Mg('m1', 'f1.1')],
      fragments: [{ id: 'g', type: 'uml.CombinedFragment', props: { operator: 'opt' }, members: [{ id: 'f1.1', type: 'uml.InteractionOperand', label: 'x' }] }] }] };
  const r = sqWrap(m, 'v', ['m0'], 'alt');
  assert.ok(Array.isArray(r), JSON.stringify(r));
  assert.deepEqual(r[0].element.members.map(o => o.id), ['f2.1', 'f2.2']);
});

test('a fragment listed twice, and a message and a use sharing an id: validate() reports the id, layout() draws (audit 2)', () => {
  const two = { schemaVersion: 2, nodes: [{ id: 'a', type: 'uml.Lifeline' }, { id: 'b', type: 'uml.Lifeline' }], edges: [],
    views: [{ id: 's', diagram: 'uml.sequence', nodeIds: ['a', 'b'], edges: [M('m1', 'a', 'b', 'async', { parent: 'f1.1' }), M('m2', 'b', 'a', 'async', { parent: 'f1.1' })],
      fragments: [{ id: 'f1', type: 'uml.CombinedFragment', props: { operator: 'opt' }, members: [{ id: 'f1.1', type: 'uml.InteractionOperand' }] }] }] };
  two.views[0].fragments.push(structuredClone(two.views[0].fragments[0]));
  assert.deepEqual(errors(two).map(p => p.message), ['id "f1" is used twice (also views[0].fragments[0])', 'id "f1.1" is used twice (also views[0].fragments[0].members[0])']);
  const u = { ...two, views: [{ id: 's', diagram: 'uml.sequence', nodeIds: ['a', 'b'], edges: [M('x', 'a', 'b', 'async'), { id: 'x', type: 'uml.InteractionUse', label: 'Pay', props: { covers: ['a', 'b'] } }] }] };
  assert.deepEqual(errors(u).map(p => p.message), ['id "x" is used twice (also views[0].edges[0])']);
  const g = layout(u, 's');
  assert.deepEqual([g.edges.map(e => e.aria), g.nodes.filter(n => n.shape === 'use').map(n => n.aria)], [['Message 1 of 1: a to b, x, async'], ['Interaction use Pay, over a to b']]);
});

test('two messages of one id, one naming no lifeline: layout() draws the other, each line its own message (audit 3)', () => {
  const two = { schemaVersion: 2, nodes: [{ id: 'a', type: 'uml.Lifeline' }, { id: 'b', type: 'uml.Lifeline' }], edges: [] };
  const M = (id, from, to, label) => ({ id, type: 'uml.Message', from, to, label });
  const g = layout({ ...two, views: [{ id: 's', diagram: 'uml.sequence', nodeIds: ['a', 'b'], edges: [M('x', 'a', 'b', 'one'), M('x', 'ghost', 'b', 'two')] }] }, 's');
  assert.deepEqual(g.edges.map(e => e.label), ['one']);
  const h = layout({ ...two, views: [{ id: 's', diagram: 'uml.sequence', nodeIds: ['a', 'b'], edges: [M('x', 'a', 'b', 'one'), M('x', 'b', 'a', 'two')] }] }, 's');
  assert.deepEqual(h.edges.map(e => e.aria), ['Message 1 of 2: a to b, one, call', 'Message 2 of 2: b to a, two, call']);
});
test('audit 9: create-once and delete-once let each operand of one alt create or delete a lifeline, as reply-once does', () => {
  const mk = edges => ({ schemaVersion: 2, nodes: [{ id: 'app', type: 'uml.Lifeline' }, { id: 'sess', type: 'uml.Lifeline' }], edges: [],
    views: [{ id: 'v', diagram: 'uml.sequence', nodeIds: ['app', 'sess'], edges, fragments: [ALT('f', 'f-a', 'f-b')] }] });
  const at = (id, sort, parent) => ({ ...M(id, 'app', 'sess', sort), parent });
  for (const e of [[at('m1', 'delete', 'f-a'), at('m2', 'async', 'f-b')], [at('m1', 'create', 'f-a'), at('m2', 'create', 'f-b')], [at('m1', 'delete', 'f-a'), at('m2', 'delete', 'f-b')]])
    assert.deepEqual(validate(mk(e)).filter(p => /-once$/.test(p.rule)), [], e.map(x => x.props.sort).join(' / '));
  // in one operand they still are errors
  assert.deepEqual(validate(mk([at('m1', 'create', 'f-a'), at('m2', 'create', 'f-a')])).map(p => p.rule).filter(r => /-once$/.test(r)), ['create-once']);
});

test('audit 10: what create-once and delete-once let one alt\'s operands do is drawn so: no message above a head or below the stem\'s end, a cross at each delete', () => {
  const mk = edges => ({ schemaVersion: 2, nodes: [{ id: 'app', type: 'uml.Lifeline' }, { id: 'sess', type: 'uml.Lifeline' }], edges: [],
    views: [{ id: 'v', diagram: 'uml.sequence', nodeIds: ['app', 'sess'], edges: [M('m0', 'app', 'app', 'call'), ...edges], fragments: [ALT('f', 'f-a', 'f-b')] }] });
  const at = (id, sort, parent) => ({ ...M(id, 'app', 'sess', sort), parent });
  // a use in one operand and the create in a later one: the head is at the create, under the use, so an error again
  assert.deepEqual(validate(mk([at('m1', 'call', 'f-a'), at('m2', 'create', 'f-b')])).map(p => p.rule).filter(r => /-once$/.test(r)), ['create-once']);
  for (const [es, kills] of [[[at('m1', 'delete', 'f-a'), at('m2', 'async', 'f-b')], 1], [[at('m1', 'delete', 'f-a'), at('m2', 'delete', 'f-b')], 1], [[at('m1', 'create', 'f-a'), at('m2', 'create', 'f-b')], 0]]) {
    const m = mk(es), g = layout(m, 'v'), s = g.ta.stems.find(x => x.head === 'sess'), h = g.ta.heads.find(x => x.id === 'sess'), why = es.map(x => x.props.sort).join(' / ');
    assert.deepEqual(validate(m).filter(p => /-once$/.test(p.rule)), [], why);
    g.edges.filter(e => e.to === 'sess').forEach(e => { const y = e.pts[e.pts.length - 1][1]; assert.ok(y >= h.y && y <= s.y2 + 0.01, `${why}: ${e.id} at ${y}, the lifeline from ${h.y} to ${s.y2}`); });
    assert.equal((s.kills || []).length, kills, why); assert.equal(s.cross, es[1].props.sort === 'delete', why);
  }
});

test('audit 14: a raw hide of a lifeline drops it from the covers of the view\'s own interaction uses, so the model still validates', () => {
  const after = apply(SEQ, { op: 'hide', id: 'lifeline-api', view: 'checkout-sequence' });
  assert.deepEqual(errors(after), []);
  assert.deepEqual(at(after, 'f3').props.covers, ['lifeline-payments', 'receipt']);
});

test('audit 16: a lifeline created in each operand of an alt gets a head at each create, which ends on it', () => {
  const M = (id, from, to, sort, parent) => ({ id, type: 'uml.Message', from, to, label: id, parent, props: { sort } });
  const m = { schemaVersion: 2, nodes: ['A', 'B'].map(id => ({ id, type: 'uml.Lifeline', label: id })), edges: [],
    views: [{ id: 'v', diagram: 'uml.sequence', nodeIds: ['A', 'B'],
      edges: [M('c1', 'A', 'B', 'create', 'o1'), M('x1', 'A', 'B', 'call', 'o1'), M('c2', 'A', 'B', 'create', 'o2'), M('x2', 'A', 'B', 'call', 'o2')],
      fragments: [{ id: 'f', type: 'uml.CombinedFragment', props: { operator: 'alt' }, members: [{ id: 'o1', type: 'uml.InteractionOperand', label: 'a' }, { id: 'o2', type: 'uml.InteractionOperand', label: 'else' }] }] }] };
  const g = layout(m, 'v'), H = g.ta.heads.find(h => h.id === 'B'), l = id => g.ta.lines.find(x => x.id === id).pts;
  assert.equal(H.again.length, 1);
  assert.equal(l('c2')[1][0], l('c1')[1][0], 'the second create ends on a head edge too');
  assert.equal(l('c2')[1][1], H.again[0] + H.h / 2, 'at its head\'s middle');
  assert.equal(g.nodes.find(n => n.id === 'B').again.length, 1);
});

test('audit 18: F2 on a fragment sets its operator, which its tag draws, guarded; anything not an operator is refused; a lifeline keeps the default', () => {
  const R = SEQ_TYPE.edits.rename, v = V(SEQ), f2 = v.fragments.find(f => f.props.operator === 'opt'), f1 = v.fragments.find(f => f.props.operator === 'alt');
  const c = R(SEQ, v, f2.id, ' loop ');
  assert.deepEqual(c, [{ op: 'set', id: f2.id, path: 'props.operator', value: 'loop' }]);
  const m = apply(SEQ, c); assert.match(describeView(m, v.id), /\n *loop \[shopper is still on the page\]:/); assert.match(describeView(SEQ, v.id), /\n *opt \[shopper is still on the page\]:/); assert.equal(m.views[0].fragments.find(f => f.id === f2.id).label, undefined, 'no undrawn label');
  assert.deepEqual(R(SEQ, v, f2.id, 'opt'), [], 'unchanged: nothing');
  assert.match(R(SEQ, v, f2.id, 'Retry').error, /operator is one of alt, opt, loop, par, break/);
  assert.match(R(SEQ, v, f1.id, 'opt').error, /^reply-once: /, 'an alt with two answers made an opt: the rule it would break');
  assert.equal(R(SEQ, v, v.nodeIds[0], 'X'), null); assert.equal(R(SEQ, v, v.edges[0], 'go()'), null);
});

test('audit 19: a message\'s stereotypes are drawn «…» before its label (its label box sized for them), said in describe() and its accessible name, offered in the panel; F2 takes them off', () => {
  const m = structuredClone(SEQ), v = m.views[0], el = m.edges.find(e => e.type === 'uml.Message' && e.label) || v.edges.find(e => e && e.type === 'uml.Message' && e.label);
  const w0 = layout(SEQ, v.id).edges.find(e => e._id === el.id).lbl.w;
  el.props = { ...(el.props || {}), stereotypes: ['secure'] };
  const e = layout(m, v.id).edges.find(x => x._id === el.id);
  assert.equal(e.label, `«secure» ${el.label}`); assert.ok(e.lbl.w > w0, 'the box holds the keyword'); assert.ok(e.aria.includes(`«secure» ${el.label}`), e.aria);
  assert.ok(describeView(m, v.id).includes(`: «secure» ${el.label}.`));
  assert.ok(SEQ_TYPE.props['uml.Message'].some(f => f.key === 'stereotypes'));
  assert.deepEqual(SEQ_TYPE.edits.rename(m, v, el.id, e.label), [], 'its drawn text back: nothing');
  assert.deepEqual(SEQ_TYPE.edits.rename(m, v, el.id, '«secure» pay()'), [{ op: 'set', id: el.id, path: 'label', value: 'pay()' }]);
  assert.equal(SEQ_TYPE.edits.rename(SEQ, SEQ.views[0], el.id, 'pay()'), null, 'with none: the default, as before');
});

test('audit 20: the PDF\'s Lines row of a message reads its «stereotypes» before its label, as the picture and describe() do', async () => {
  const { tablesOf } = await import('../src/page/print.js');
  const m = structuredClone(SEQ), v = V(m), all = [...v.edges, ...(m.edges || [])].filter(e => e && typeof e === 'object' && e.type === 'uml.Message');
  const msg = all.find(e => e.label), bare = all.find(e => e !== msg && e.label);
  msg.props = { ...(msg.props || {}), stereotypes: ['secure', 'audited'] };
  const rows = () => { const c = mapContext(m); return tablesOf(c, c.V[v.id], c.buildGeo(v.id)).find(t => t.cls === 'lines').rows.join('\n'); };
  const want = `«secure» «audited» ${msg.label}`;
  assert.equal(layout(m, v.id).edges.find(e => e._id === msg.id).label, want, 'drawn');
  assert.ok(rows().includes(`<td>${want}</td>`), rows());
  assert.ok(rows().includes(`<td>${bare.label}</td>`), 'a message with none: its label as before');
});

// audit 22: a line break in a name (a Mermaid <br>, F2's Shift+Enter) starts a new line in every behavioural shape that
// draws a name, as round 21 made an action and a simple state do: never one <text> holding the break, drawn as a space
test('a line break in a name is drawn as a new line in every behavioural view (audit 22)', async () => {
  const { svgOf } = await import('../src/draw/svg.js');
  for (const f of ['usecase', 'activity', 'state', 'communication', 'overview', 'timing']) await import(`../src/uml/${f}.js`);
  const { readMermaidState } = await import('../src/readers/mermaid-state.js'), { readMermaidSequence } = await import('../src/readers/mermaid-sequence.js');
  const NL = String.fromCharCode(10), BR = /[\r\n\u2028\u2029]/;
  const texts = s => [...s.matchAll(/<(text|tspan)(?:[^>"]|"[^"]*")*>([^<]*)<\/\1>/g)].map(x => x[2]); // a line is a text or a tspan
  const lines = (m, vid, ...want) => { const t = texts(svgOf(layout(m, vid)));
    assert.deepEqual(t.filter(x => BR.test(x)), [], `${vid}: no text holds a break`);
    want.forEach(w => assert.ok(t.includes(w), `${vid}: "${w}" on a line of its own (${t.join(' | ')})`)); };
  const st = readMermaidState(['stateDiagram-v2', '[*] --> Shipping', 'state "In<br>delivery" as Shipping {', '  [*] --> Transit', '  Transit --> [*]', '}'].join(NL)).model;
  lines(st, st.views[0].id, 'In', 'delivery');
  const sq = readMermaidSequence(['sequenceDiagram', 'participant W as Order<br>Worker', 'W->>W: retry<br>after 30 s', 'loop every<br>minute', 'W->>W: poll', 'end'].join(NL)).model, sv = sq.views[0].id;
  lines(sq, sv, 'Order', 'Worker', 'retry', 'after 30 s', '[every', 'minute]');
  assert.ok(layout(sq, sv).edges.find(e => e.label === 'retry' + NL + 'after 30 s').lbl.h >= 29, 'the label box holds two lines');
  // the examples, every label's first space a break
  const br = x => { if (Array.isArray(x)) return x.forEach(br); if (x && typeof x === 'object') { if (typeof x.label === 'string' && x.label.includes(' ')) x.label = x.label.replace(' ', NL); Object.values(x).forEach(br); } };
  for (const [f, vid, ...want] of [['shopping-use-cases', 'shopping', 'Online', 'bookshop', 'Payment', 'provider'], ['fulfil-activity', 'fulfil', 'Order', 'worker'],
    ['checkout-sequence', 'checkout-sequence', 'Send', 'receipt email'], ['checkout-communication', 'checkout-communication', '1.2: confirmation', 'page'],
    ['buy-book-overview', 'buy-book', 'Find', 'a book', 'sd Queue', 'the order'], ['bookshop-timing', 'one-charge']]) {
    const m = JSON.parse(readFileSync(new URL(`../examples/${f}.json`, import.meta.url), 'utf8')); br(m.nodes); br(m.edges); m.views.forEach(v => { br(v.edges); br(v.nodes); });
    lines(m, vid, ...want); }
  // a use case and an actor keep their break, not wrapped away as a space; a timing lane's name
  const uc = { schemaVersion: 2, nodes: [{ id: 'a', type: 'uml.Actor', label: 'Store' + NL + 'clerk' }, { id: 'u', type: 'uml.UseCase', label: 'Buy' + NL + 'books' }], edges: [], views: [{ id: 'v', diagram: 'uml.use-case', nodeIds: ['a', 'u'] }] };
  lines(uc, 'v', 'Store', 'clerk', 'Buy', 'books');
  const tm = { schemaVersion: 2, nodes: [{ id: 'l', type: 'uml.Lifeline', label: 'Order' + NL + 'worker', props: { states: ['idle', 'busy'] } }], edges: [], views: [{ id: 'v', diagram: 'uml.timing', nodeIds: ['l'] }] };
  lines(tm, 'v', 'Order', 'worker');
  // audit 23: a state region's name, its room grown for the second line; an unfolded call behaviour's title, its header grown too
  const os = JSON.parse(readFileSync(new URL('../examples/order-states.json', import.meta.url), 'utf8'));
  os.nodes.find(n => n.id === 'fulfilling').members.find(r => r.id === 'fulfilling.parcel').label = 'Parcel' + NL + 'tracking';
  lines(os, 'order-life', 'Parcel', 'tracking');
  assert.ok(layout(os, 'order-life').families.find(f => f.id === 'fulfilling.parcel').head > 0, 'the region\'s room grown');
  const fa = JSON.parse(readFileSync(new URL('../examples/fulfil-activity.json', import.meta.url), 'utf8'));
  fa.nodes.find(n => n.id === 'call-payment').label = 'Take' + NL + 'payment';
  const ga = layout(fa, 'fulfil', { expand: ['call-payment'] }), ta = texts(svgOf(ga));
  assert.deepEqual(ta.filter(x => BR.test(x)), [], 'the unfolded call: no text holds a break');
  ['Take', 'payment'].forEach(w => assert.ok(ta.includes(w), `the unfolded call: "${w}" on a line of its own`));
  assert.ok(ga.families.find(f => f.id === 'call-payment').head > 0, 'the unfolded call\'s header grown');
});

// audit 26: the rows under a name too: a state's entry, exit and internal transition, a use case's extension point, a timing
// state's row, a constraint and the unit, a line each, the row or box grown for them
test('audit 26: a line break in a state activity, an internal transition, an extension point and a timing row, constraint or unit is a new line', async () => {
  const { svgOf } = await import('../src/draw/svg.js');
  for (const f of ['usecase', 'state', 'timing']) await import(`../src/uml/${f}.js`);
  const NL = String.fromCharCode(10), BR = /[\r\n\u2028\u2029]/;
  const texts = s => [...s.matchAll(/<(text|tspan)(?:[^>"]|"[^"]*")*>([^<]*)<\/\1>/g)].map(x => x[2]);
  const lines = (m, ...want) => { const g = layout(m, 'v'), t = texts(svgOf(g));
    assert.deepEqual(t.filter(x => BR.test(x)), [], `${m.views[0].diagram}: no text holds a break`);
    want.forEach(w => assert.ok(t.includes(w), `${m.views[0].diagram}: "${w}" on a line of its own (${t.join(' | ')})`)); return g; };
  const one = { id: 's', type: 'uml.State', label: 'S', props: { entry: 'open the till', exit: 'close the till' }, members: [{ id: 'it', type: 'uml.InternalTransition', props: { trigger: 'coin inserted', effect: 'count' } }] };
  const two = { ...one, props: { entry: 'open' + NL + 'the till', exit: 'close' + NL + 'the till' }, members: [{ id: 'it', type: 'uml.InternalTransition', props: { trigger: 'coin' + NL + 'inserted', effect: 'count' } }] };
  const sm = s => ({ schemaVersion: 2, nodes: [s], edges: [], views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds: ['s'] }] });
  const gs = lines(sm(two), 'entry / open', 'the till', 'exit / close', 'coin', 'inserted / count');
  assert.equal(gs.byId.s.h - layout(sm(one), 'v').byId.s.h, 3 * 15, 'the compartment grows a row for each break');
  const uc = p => ({ schemaVersion: 2, nodes: [{ id: 'u', type: 'uml.UseCase', label: 'Check out', members: [{ id: 'p', type: 'uml.ExtensionPoint', label: p }] }], edges: [], views: [{ id: 'v', diagram: 'uml.use-case', nodeIds: ['u'] }] });
  const gu = lines(uc('payment' + NL + 'chosen'), 'payment', 'chosen');
  assert.ok(gu.byId.u.h > layout(uc('payment chosen'), 'v').byId.u.h, 'the ellipse grows for the second line');
  const tm = (st, lbl, unit) => ({ schemaVersion: 2, nodes: [{ id: 'A', type: 'uml.Lifeline', label: 'worker', props: { states: [st, 'Idle'] } }], edges: [],
    views: [{ id: 'v', diagram: 'uml.timing', nodeIds: ['A'], timeline: { unit, changes: [{ id: 'c1', lifeline: 'A', at: 0, state: st }, { id: 'c2', lifeline: 'A', at: 500, state: 'Idle' }],
      constraints: [{ id: 'k', type: 'uml.DurationConstraint', from: 'c1', to: 'c2', label: lbl }] } }] });
  const flat = layout(tm('Waiting for payment', '{<= 800 ms at most}', 'ms'), 'v'), gt = lines(tm('Waiting for' + NL + 'payment', '{<= 800 ms' + NL + 'at most}', 'milli' + NL + 'seconds'), 'Waiting for', 'payment', '{&lt;= 800 ms', 'at most}', 'milli', 'seconds');
  const row = g => g.nodes.find(n => n.shape === 'tm-row' && /Waiting/.test(n.label)), mark = g => g.nodes.find(n => n.id === 'k');
  assert.ok(row(gt).h > row(flat).h && gt.byId.A.h > flat.byId.A.h, 'the state\'s row and its lane grow for the second line');
  assert.ok(mark(gt).h > mark(flat).h, 'the constraint\'s label box holds two lines');
  const idle = g => g.nodes.find(n => n.shape === 'tm-row' && n.label === 'Idle');
  assert.ok(idle(gt).y >= row(gt).y + row(gt).h, 'the next row sits below the grown one');
});

test('audit 25: Delete on a lifeline the view holds as its own says it is deleted, as it is; a model one is still removed from the view', () => {
  const m = structuredClone(SEQ), v = V(m), T = diagramOf(v);
  v.nodes = [m.nodes.splice(m.nodes.findIndex(n => n.id === 'lifeline-payments'), 1)[0]];
  const r = T.edits.remove(m, v, ['lifeline-payments'], false);
  assert.ok(r.commands.some(c => c.op === 'delete' && c.id === 'lifeline-payments'));
  assert.equal(r.say, 'Deleted payments, and 3 messages with it');
  assert.equal(T.edits.remove(m, v, ['receipt'], false).say, 'Removed receipt from the view, and 1 message with it', 'a model lifeline: as before');
  const mixed = T.edits.remove(m, v, ['lifeline-payments', 'receipt'], false);
  assert.equal(mixed.say, 'Deleted payments and removed receipt from the view, and 4 messages with them');
  // two lifelines one fragment covers: its covers set once, without either (each set had put the other back: refused)
  const two = T.edits.remove(SEQ, V(SEQ), ['lifeline-api', 'lifeline-payments'], false);
  assert.ok(Array.isArray(two.commands), JSON.stringify(two));
  assert.deepEqual(two.commands.filter(c => c.op === 'set'), [{ op: 'set', id: 'f3', path: 'props.covers', value: ['receipt'] }]);
  assert.doesNotThrow(() => apply(m, mixed.commands)); assert.doesNotThrow(() => apply(SEQ, two.commands));
});

// audit 31: a hole in a sequence view's edges (a host's delete edges[i]) crashed layout(), check() and the PDF tables of the view, and of
// an interaction overview that inlines it ("Cannot read properties of undefined (reading 'parent')"): it reads as undefined does
test('audit 31: a hole in a sequence view\'s edges is no step: the view, and an overview inlining it, lay out and check', async () => {
  const L = await import('../lib/umlimator-all.js');
  for (const [f, k] of [['checkout-sequence', 7], ['checkout-sequence', 0], ['buy-book-overview', 1]]) {
    const m = JSON.parse(readFileSync(new URL(`../examples/${f}.json`, import.meta.url))), seq = m.views.filter(v => v.diagram === 'uml.sequence');
    seq.forEach(v => { delete v.edges[Math.min(k, v.edges.length - 1)]; });
    const twin = structuredClone(m); seq.forEach((v, i) => { twin.views[m.views.indexOf(v)].edges[Math.min(k, v.edges.length - 1)] = undefined; });
    for (const v of m.views) {
      const g = L.layout(m, v.id); assert.ok(g.nodes.length, `${f} ${v.id}`);
      assert.deepEqual(g.edges.map(e => e.id), L.layout(twin, v.id).edges.map(e => e.id), `${f} ${v.id}: a hole as undefined`);
      assert.ok(Array.isArray(L.check(m, v.id)), `${f} ${v.id}`); assert.equal(typeof L.describe(m, v.id), 'string');
    }
  }
});

test('audit 31: Delete on a model message the view lists by id takes it out of this view only, with the replies it has; Shift + Delete and an inline message still delete', () => {
  const mk = () => ({ schemaVersion: 2, nodes: [{ id: 'c', type: 'uml.Lifeline', label: 'client' }, { id: 's', type: 'uml.Lifeline', label: 'server' }],
    edges: [M('m1', 'c', 's', 'call', { label: 'get' }), M('m2', 's', 'c', 'reply', { label: 'ok', props: { replyTo: 'm1' } })],
    views: [{ id: 'a', diagram: 'uml.sequence', nodeIds: ['c', 's'], edges: ['m1', 'm2', M('m3', 'c', 's', 'async', { label: 'ping' })] },
      { id: 'k', diagram: 'uml.communication', nodeIds: ['c', 's'], edges: [{ id: 'con', type: 'uml.Connector', from: 'c', to: 's' }, 'm1', 'm2'] }] });
  const m = mk(), r = sqRemove(m, 'a', ['m1'], false);
  assert.deepEqual(r.commands, [{ op: 'hide', id: 'm1', view: 'a' }, { op: 'hide', id: 'm2', view: 'a' }]);
  assert.equal(r.say, 'Took get, ok off the view (they stay in the model)');
  const n = apply(m, r.commands);
  assert.deepEqual(n.edges.map(e => e.id), ['m1', 'm2'], 'the model keeps them');
  assert.deepEqual(n.views[1].edges.slice(1), ['m1', 'm2'], 'and so does the other view');
  assert.deepEqual(ids(n.views[0].edges), ['m3']);
  assert.deepEqual(errors(n), []);
  assert.deepEqual(sqRemove(mk(), 'a', ['m1'], true), [{ op: 'delete', id: 'm1' }], 'Shift + Delete deletes it from the model');
  assert.deepEqual(sqRemove(mk(), 'a', ['m3'], false), [{ op: 'delete', id: 'm3' }], 'one the view holds lives there: hiding it is deleting it');
});

test('audit 32: Delete on a lifeline and a message on it works picked in either order, and a listed message on it is counted once', () => {
  const v = SEQ.views[0], head = v.nodeIds[0], msg = v.edges.find(e => e.from === head || e.to === head).id;
  const one = sqRemove(SEQ, v, [head, msg], false), two = sqRemove(SEQ, v, [msg, head], false);
  assert.ok(Array.isArray(one.commands), JSON.stringify(one));
  assert.deepEqual(apply(SEQ, one.commands), apply(SEQ, two.commands));
  assert.equal(one.say, two.say);
  const m = { schemaVersion: 2, root: 'v1', nodes: [{ id: 'a', type: 'uml.Lifeline', label: 'a' }, { id: 'b', type: 'uml.Lifeline', label: 'b' }],
    edges: [{ id: 'c1', type: 'uml.Message', from: 'a', to: 'b', label: 'go()', props: { sort: 'call' } }, { id: 'c9', type: 'uml.Message', from: 'b', to: 'b', label: 'self()', props: { sort: 'async' } }],
    views: [{ id: 'v1', diagram: 'uml.sequence', parent: null, nodeIds: ['a', 'b'], edges: ['c1', { id: 'c3', type: 'uml.Message', from: 'a', to: 'b', label: 'x()', props: { sort: 'async' } }, 'c9'] }] };
  for (const sel of [['a', 'c1'], ['c1', 'a'], ['a', 'c3'], ['c3', 'a'], ['a']]) {
    const r = sqRemove(m, 'v1', sel, false);
    assert.equal(r.say, 'Removed a from the view, and 2 messages with it', sel.join('+'));
    assert.deepEqual(apply(m, r.commands).views[0].edges, ['c9'], sel.join('+'));
  }
  // a listed message on a lifeline that stays is still said taken off
  assert.equal(sqRemove(m, 'v1', ['a', 'c9'], false).say, 'Removed a from the view, and 2 messages with it; took self() off the view (it stays in the model)');
});

test('audit 33: Shift + Delete on a lifeline shown in two sequence views counts the messages the cascade takes from both', () => {
  const m = JSON.parse(JSON.stringify(SEQ));
  m.views.push({ id: 'pay-again', diagram: 'uml.sequence', title: 'Pay again', parent: null, nodeIds: ['lifeline-api', 'lifeline-payments'],
    edges: [M('p1', 'lifeline-api', 'lifeline-payments', 'call'), M('p2', 'lifeline-payments', 'lifeline-api', 'reply', { props: { replyTo: 'p1' } })] });
  const msgs = x => x.views.flatMap(v => v.edges).filter(e => e && e.type === 'uml.Message').length;
  const r = sqRemove(m, V(m), ['lifeline-payments'], true), n = apply(m, r.commands);
  assert.equal(msgs(m) - msgs(n), 5);
  assert.equal(r.say, 'Deleted payments, and 5 messages with it');
  // Delete only takes it out of this view: the other view's messages stay, and are not counted
  const h = sqRemove(m, V(m), ['lifeline-payments'], false);
  assert.equal(apply(m, h.commands).views[1].edges.length, 2);
  assert.match(h.say, /^Removed payments from the view, and 3 messages with it/);
});

// audit 40: with a lifeline taken out of nodeIds, describe() still said (and numbered) the messages to it, which the picture
// does not draw, by the lifeline's raw id, and a use over it; it says what is drawn, numbered as drawn (as timing, audit 39)
test('audit 40: describe() says only the messages drawn, numbered in order, and a use over the lifelines the view lists', () => {
  const clean = describeView(SEQ, V(SEQ).id);
  assert.match(clean, /a sequence diagram of 5 lifelines, 10 messages, 1 interaction use and 2 combined fragments\./);
  const m = structuredClone(SEQ); V(m).nodeIds = V(m).nodeIds.filter(id => id !== 'lifeline-payments');
  const d = describeView(m, V(m).id), g = layout(m, V(m).id), drawn = g.edges.length;
  assert.equal(drawn, 7);
  assert.match(d, /a sequence diagram of 4 lifelines, 7 messages, 1 interaction use and 2 combined fragments\./);
  assert.doesNotMatch(d, /lifeline-payments|payments/);
  assert.deepEqual([...d.matchAll(/^\s*(\d+)\. /gm)].map(x => Number(x[1])), [1, 2, 3, 4, 5, 6, 7], 'numbered 1 to 7, as drawn');
  assert.match(d, /ref "Send receipt email" over api, receipt\./);
  assert.match(d, /6\. api replies to storefront \(answers 2\): result\./);
  assert.ok(errors(m).some(p => /message-ends/.test(p.message)), 'validate() still says it');
});

test('audit 41: the picture\'s names and describe() count the messages drawn alone: an operand holding only a message to a lifeline the view does not list is not said to hold it', () => {
  const m = { schemaVersion: 2, title: 't', nodes: ['a', 'b', 'c'].map(id => ({ id, type: 'uml.Lifeline', label: id.toUpperCase() })), edges: [],
    views: [{ id: 'v', diagram: 'uml.sequence', title: 'V', nodeIds: ['a', 'gone', 'b'],
      fragments: [{ id: 'f', type: 'uml.CombinedFragment', props: { operator: 'alt' }, members: [{ id: 'o1', label: 'ok' }, { id: 'o2', label: 'else' }] }],
      edges: [{ id: 'm0', type: 'uml.Message', from: 'a', to: 'c', label: 'audit', props: { sort: 'async' } }, { id: 'm1', type: 'uml.Message', from: 'a', to: 'b', label: 'hi', props: { sort: 'call' } },
        { id: 'm3', type: 'uml.Message', from: 'b', to: 'a', label: 'yo', parent: 'o1', props: { sort: 'async' } }, { id: 'm2', type: 'uml.Message', from: 'a', to: 'c', label: 'log', parent: 'o2', props: { sort: 'async' } }] }] };
  const g = layout(m, 'v'), aria = id => [...g.nodes, ...g.edges].find(x => x.id === id).aria;
  assert.equal(aria('m1'), 'Message 1 of 2: A to B, hi, call');
  assert.equal(aria('m3'), 'Message 2 of 2: B to A, yo, async, in alt, ok');
  assert.equal(aria('o1'), 'Operand ok of alt, 1 occurrence');
  assert.equal(aria('o2'), 'Operand else of alt, 0 occurrences');
  const d = describeView(m, 'v');
  assert.match(d, /2 messages/); assert.doesNotMatch(d, /\[else\]/, 'no header with nothing drawn under it'); assert.match(d, /alt \[ok\]:\n {2}2\. B sends to A: yo\./);
  // paths() goes through drawn messages only: none by way of C
  const T = diagramOf({ diagram: 'uml.sequence' }), p = { ...m, views: [{ ...m.views[0], fragments: [], edges: [m.views[0].edges[0], { id: 'm4', type: 'uml.Message', from: 'c', to: 'b', label: 'x', props: { sort: 'call' } }] }] };
  assert.deepEqual(T.paths(p, 'v', 'a', 'b'), []);
  // Alt+Left/Right steps past the next lifeline drawn, not past an id in nodeIds that draws none
  assert.deepEqual(sqMoveTo(m, 'v', 'a', { by: [1, 0] }), [{ op: 'move', id: 'a', view: 'v', index: 2 }]);
  assert.deepEqual(sqMoveTo(m, 'v', 'b', { by: [-1, 0] }), [{ op: 'move', id: 'b', view: 'v', index: 0 }]);
  assert.deepEqual(sqMoveTo(m, 'v', 'b', { by: [1, 0] }), []);
  assert.ok(errors(m).some(p => /message-ends/.test(p.message)), 'validate() still says the undrawn ones');
});

test('audit 43: a nodeIds entry that is no element is no lifeline: covers judges the lifelines drawn, and a message to it is a message-ends error', () => {
  const L = id => ({ id, type: 'uml.Lifeline', label: id });
  const m = { schemaVersion: 2, nodes: [L('a'), L('b'), L('c')], edges: [],
    views: [{ id: 'v', diagram: 'uml.sequence', nodeIds: ['a', 'ghost', 'b', 'c'], edges: [
      { id: 'm1', type: 'uml.Message', from: 'a', to: 'b', label: 'hi', props: { sort: 'call' } },
      { id: 'm2', type: 'uml.Message', from: 'b', to: 'ghost', label: 'lost', props: { sort: 'async' } },
      { id: 'u1', type: 'uml.InteractionUse', label: 'Log', props: { covers: ['a', 'b'] } },
      { id: 'u2', type: 'uml.InteractionUse', label: 'Gap', props: { covers: ['a', 'c'] } }] }] };
  const p = validate(m).filter(x => x.rule === 'covers' || x.rule === 'message-ends').map(x => x.message);
  assert.deepEqual(p, ['message-ends: m2 runs from b to ghost, and ghost is not a lifeline of view v', 'covers: u2 covers a, c, which are not next to each other in nodeIds']);
});

// audit 46: a fragment operator that is not text is said so, with what is drawn, not "drawn by its name"; one with no string
// form draws no operator, and validate() does not throw
test('audit 46: a fragment operator that is not text is said not text, with what the frame draws', () => {
  const m = structuredClone(SEQ), f = V(m).fragments.find(x => x.id === 'f2'); f.props.operator = { kind: 'alt' };
  const p = validate(m).filter(x => x.rule === 'operator').map(x => x.message);
  assert.deepEqual(p, ['operator: fragment f2 has operator {"kind":"alt"}, which is not text: drawn as "[object Object]"']);
  f.props.operator = ['loop'];
  assert.deepEqual(validate(m).filter(x => x.rule === 'operator').map(x => x.message), ['operator: fragment f2 has operator ["loop"], which is not text: drawn as "loop"']);
  f.props.operator = Object.create(null);
  assert.equal(validate(m).filter(x => x.rule === 'operator').length, 1);
  assert.doesNotThrow(() => layout(m, V(m).id));
  f.props.operator = 'alt2';
  assert.match(validate(m).find(x => x.rule === 'operator').message, /operator "alt2", not one of .*: it is drawn by its name$/);
});

test('audit 53: a label holding a character XML cannot hold (U+0008, as Word\'s paste brings) is drawn as U+FFFD, so the SVG is well-formed, and validate() says so at its path', async () => {
  const { svgOf } = await import('../src/draw/svg.js');
  const BAD = /[\0-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]|\p{Cs}/u;
  const m = JSON.parse(readFileSync(new URL('../examples/checkout-sequence.json', import.meta.url), 'utf8'));
  const n = m.nodes.find(x => m.views[0].nodeIds.includes(x.id)), i = m.nodes.indexOf(n); n.label = 'Shop\bper\u0001\uD800\uFFFF';
  const s = svgOf(layout(m, m.views[0].id));
  assert.doesNotMatch(s, BAD, 'no XML-illegal character in the drawn SVG (text, <title>, aria-label)');
  assert.match(s, /Shop\uFFFDper\uFFFD\uFFFD\uFFFD/);
  assert.ok(validate(m).some(p => p.level === 'warning' && p.path === `nodes[${i}].label` && /XML cannot hold.*drawn as U\+FFFD/.test(p.message)), 'validate() warns at the label');
  // a map's card and line too, and a well-formed model says nothing
  const map = { nodes: [{ id: 'a', label: 'a\u0002b' }, { id: 'b', label: 'b' }], edges: [{ from: 'a', to: 'b', label: 'x\u001fy' }], views: [{ id: 'v', nodeIds: ['a', 'b'] }] };
  assert.doesNotMatch(svgOf(layout(map, 'v')), BAD);
  assert.deepEqual(validate(map).filter(p => /XML cannot hold/.test(p.message)).map(p => p.path), ['nodes[0].label', 'edges[0].label']);
  assert.deepEqual(validate(JSON.parse(readFileSync(new URL('../examples/checkout-sequence.json', import.meta.url), 'utf8'))).filter(p => /XML cannot hold/.test(p.message)), []);
});

test('audit 55: a break operand is performed instead of the rest around it, so a reply, a create or a delete in it and another after it are apart', () => {
  const brk = (parent = undefined) => FR('b', 'break', parent, 'b-op');
  const once = m => validate(m).filter(p => /-once$/.test(p.rule)).map(p => p.rule);
  // the early return: an error reply in the break, the normal one after it; at the top level and inside a loop's operand
  const rep = [M('c', 'A', 'B', 'call'), M('r1', 'B', 'A', 'reply', { parent: 'b-op', props: { replyTo: 'c' } }), M('r2', 'B', 'A', 'reply', { props: { replyTo: 'c' } })];
  assert.deepEqual(once(seq(rep, [brk()])), []);
  assert.deepEqual(once(seq([M('c', 'A', 'B', 'call', { parent: 'l-op' }), { ...rep[1] }, { ...rep[2], parent: 'l-op' }], [FR('l', 'loop', null, 'l-op'), brk('l-op')])), []);
  // a delete in the break and a use after it; a create in the break and another after it
  assert.deepEqual(once(seq([M('o', 'A', 'B', 'call'), M('d', 'A', 'B', 'delete', { parent: 'b-op' }), M('u', 'A', 'B', 'async')], [brk()])), []);
  assert.deepEqual(once(seq([M('k1', 'A', 'B', 'create', { parent: 'b-op' }), M('k2', 'A', 'B', 'create')], [brk()])), []);
  // still errors: the second before the break, both in it, or the later one outside the operand round the break
  assert.deepEqual(once(seq([M('c', 'A', 'B', 'call'), M('r2', 'B', 'A', 'reply', { props: { replyTo: 'c' } }), M('r1', 'B', 'A', 'reply', { parent: 'b-op', props: { replyTo: 'c' } })], [brk()])), ['reply-once']);
  assert.deepEqual(once(seq([M('o', 'A', 'B', 'call'), M('d', 'A', 'B', 'delete', { parent: 'b-op' }), M('u', 'A', 'B', 'async', { parent: 'b-op' })], [brk()])), ['delete-once']);
  assert.deepEqual(once(seq([M('o', 'A', 'B', 'call'), M('d', 'A', 'B', 'delete', { parent: 'b-op' }), M('u', 'A', 'B', 'async')], [FR('x', 'opt', null, 'x-op'), brk('x-op')])), ['delete-once']);
  // the editor: a reply drawn after the break answers the call, which the break's reply does not close
  const m = seq(rep.slice(0, 2), [brk()]), g = layout(m, 'v'), slot = g.slots[g.slots.length - 1];
  const r = cmdsOf(sqConnect(m, V(m), 'B', 'A', slot, { type: 'uml.Message', props: { sort: 'reply' } }));
  assert.equal(r[0].element.props.replyTo, 'c');
});

test('hiding a lifeline takes a reply the view holds with its call, as a delete does (audit 66)', () => {
  const L = id => ({ id, type: 'uml.Lifeline', label: id });
  const m = { schemaVersion: 2, nodes: [L('a'), L('b'), L('c')], edges: [],
    views: [{ id: 'v', diagram: 'uml.sequence', nodeIds: ['a', 'b', 'c'], edges: [{ id: 'm1', type: 'uml.Message', from: 'a', to: 'b', label: 'call' },
      { id: 'm2', type: 'uml.Message', from: 'c', to: 'a', label: 'back', props: { sort: 'reply', replyTo: 'm1' } }, { id: 'm3', type: 'uml.Message', from: 'a', to: 'c', label: 'other' }] }] };
  const h = apply(m, [{ op: 'hide', id: 'b', view: 'v' }]);
  assert.deepEqual(h.views[0].edges.map(e => e.id), ['m3']);
  assert.deepEqual(h.views[0].edges, apply(m, [{ op: 'delete', id: 'b' }]).views[0].edges);
  assert.deepEqual(validate(h).filter(p => p.level === 'error'), []);
});

test('audit 82 [10]: sequence validate(), layout(), and describe() handle deeply nested fragments, multi-operand par, and removed messages cleanly', () => {
  // 400 nested opt fragments + 1 async message in the deepest operand
  const D = 400;
  const nestedFrags = Array.from({ length: D }, (_, i) => FR(`f${i}`, 'opt', i ? `o${i - 1}` : null, `o${i}`));
  const nestedM = seq([M('m0', 'A', 'B', 'async', { parent: `o${D - 1}` })], nestedFrags);
  assert.deepEqual(validate(nestedM), []);
  const ng = layout(nestedM, 'v');
  assert.equal(ng.ta.frames.length, D);
  assert.match(describeView(nestedM, 'v'), /1\. A sends to B: m0\./);

  // 200-operand par fragment with removed and live messages
  const ops = Array.from({ length: 200 }, (_, i) => `p${i}`);
  const parEdges = ops.map((op, i) => ({ ...M(`e${i}`, 'A', 'B', 'async', { parent: op }), ...(i === 0 ? { change: 'removed' } : {}) }));
  const parM = seq(parEdges, [FR('par1', 'par', null, ...ops)]);
  assert.deepEqual(validate(parM), []);
  const pg = layout(parM, 'v');
  assert.equal(pg.byId.p0.aria, 'Operand p0 of par, 0 occurrences');
  assert.equal(pg.byId.p1.aria, 'Operand p1 of par, 1 occurrence');
});

test('audit 82 [9]: sequence layout() grows <= 9x (<= 16x) for 4x plain call message count (timed)', () => {
  const interleavedBest = (mkQ, mkF, fn) => {
    const q = mkQ(), f = mkF();
    fn(q); fn(f);
    let bq = Infinity, bf = Infinity, outQ, outF;
    for (let i = 0; i < 2; i++) {
      let t = performance.now(); outF = fn(f); bf = Math.min(bf, performance.now() - t);
      t = performance.now(); outQ = fn(q); bq = Math.min(bq, performance.now() - t);
    }
    return [bq, bf, bf / Math.max(bq, 0.1), outQ, outF];
  };
  const mk = n => ({
    schemaVersion: 2,
    nodes: [{ id: 'a', type: 'uml.Lifeline', label: 'A' }, { id: 'b', type: 'uml.Lifeline', label: 'B' }],
    edges: [],
    views: [{
      id: 'v',
      diagram: 'uml.sequence',
      nodeIds: ['a', 'b'],
      edges: Array.from({ length: n }, (_, i) => M(`m${i}`, 'a', 'b', 'call')),
    }],
  });
  const [bq, bf, ratio, , g] = interleavedBest(() => mk(2500), () => mk(10000), m => layout(m, 'v'));
  assert.deepEqual([g.edges.length, g.ta.bars.length, g.problems], [10000, 10000, []]);
  assert.ok(bf < 60 || (ratio <= 9 && ratio <= 16), `sequence calls layout: 2500=${bq.toFixed(1)}ms 10000=${bf.toFixed(1)}ms (${ratio.toFixed(2)}x)`);
});

test('audit 82 [10]: sequence validate() and layout() grow <= 9x (<= 16x) for 4x combined fragment count (timed)', () => {
  const interleavedBest = (mkQ, mkF, fn) => {
    const q = mkQ(), f = mkF();
    fn(q); fn(f);
    let bq = Infinity, bf = Infinity, outQ, outF;
    for (let i = 0; i < 2; i++) {
      let t = performance.now(); outF = fn(f); bf = Math.min(bf, performance.now() - t);
      t = performance.now(); outQ = fn(q); bq = Math.min(bq, performance.now() - t);
    }
    return [bq, bf, bf / Math.max(bq, 0.1), outQ, outF];
  };
  const mk = (n, sort = 'async') => ({
    schemaVersion: 2,
    nodes: [{ id: 'a', type: 'uml.Lifeline', label: 'A' }, { id: 'b', type: 'uml.Lifeline', label: 'B' }],
    edges: [],
    views: [{
      id: 'v',
      diagram: 'uml.sequence',
      nodeIds: ['a', 'b'],
      edges: Array.from({ length: n }, (_, i) => M(`m${i}`, 'a', 'b', sort, { parent: `o${i}` })),
      fragments: Array.from({ length: n }, (_, i) => FR(`f${i}`, 'opt', null, `o${i}`)),
    }],
  });
  for (const sort of ['async', 'call']) {
    const [vq, vf, vRatio, , vOut] = interleavedBest(() => mk(2500, sort), () => mk(10000, sort), m => validate(m));
    assert.deepEqual(vOut, []);
    assert.ok(vf < 60 || (vRatio <= 9 && vRatio <= 16), `validate (${sort}): 2500=${vq.toFixed(1)}ms 10000=${vf.toFixed(1)}ms (${vRatio.toFixed(2)}x)`);

    const [lq, lf, lRatio, , g] = interleavedBest(() => mk(2500, sort), () => mk(10000, sort), m => layout(m, 'v'));
    assert.deepEqual([g.edges.length, g.ta.frames.length, g.problems], [10000, 10000, []]);
    assert.ok(lf < 60 || (lRatio <= 9 && lRatio <= 16), `layout (${sort}): 2500=${lq.toFixed(1)}ms 10000=${lf.toFixed(1)}ms (${lRatio.toFixed(2)}x)`);
  }
});

test('audit 83 [10]: deeply nested fragments (1000 deep) validate, describe, and lay out cleanly', () => {
  const N = 1000;
  const nodes = Array.from({ length: 10 }, (_, i) => ({ id: 'l' + i, type: 'uml.Lifeline', label: 'L' + i }));
  const fragments = Array.from({ length: N }, (_, i) => FR(`f${i}`, 'opt', i ? `o${i - 1}` : null, `o${i}`));
  const edges = Array.from({ length: N }, (_, i) => M(`m${i}`, `l${i % 9}`, `l${(i + 1) % 10}`, 'call', { parent: `o${i}` }));
  const m = { schemaVersion: 2, root: 'v', nodes, edges: [], views: [{ id: 'v', diagram: 'uml.sequence', nodeIds: nodes.map(x => x.id), fragments, edges }] };
  assert.deepEqual(validate(m), []);
  const g = layout(m, 'v');
  assert.deepEqual([g.ta.frames.length, g.edges.length, g.problems.length], [N, N, 0]);
  const lines = describeView(m, 'v').split('\n');
  assert.equal(lines.length, 2 + 2 * N);
  assert.ok(lines.at(-1).startsWith('  '.repeat(N) + `${N}. `), 'deepest message indented to depth N');

  // invalid edge cases on nested fragments: split, wrong operand order, empty nested, and lasso cycle
  const bad = seq(
    [M('e1', 'A', 'B', 'async', { parent: 'o1' }), M('e2', 'A', 'B', 'async'), M('e3', 'A', 'B', 'async', { parent: 'o0' })],
    [FR('f0', 'alt', null, 'o0', 'o0b'), FR('f1', 'opt', 'o0b', 'o1'), FR('f2', 'opt', 'o0b', 'o2')]
  );
  assert.deepEqual(rules(bad, 'error'), [['contiguous', ['f0', 'e1', 'e3']]]);
  assert.deepEqual(rules(bad, 'warning').map(r => r[0]), ['empty']);

  const back = seq(
    [M('e1', 'A', 'B', 'async', { parent: 'o1' }), M('e2', 'A', 'B', 'async', { parent: 'o0' })],
    [FR('f0', 'alt', null, 'o0', 'o0b'), FR('f1', 'opt', 'o0b', 'o1')]
  );
  assert.deepEqual(rules(back, 'error'), [['contiguous', ['f0', 'e1', 'e2']]]);

  const lasso = seq(
    [M('e1', 'A', 'B', 'async', { parent: 'o0' })],
    [FR('g0', 'opt', 'o1', 'o0'), FR('g1', 'opt', 'o2', 'o1'), FR('g2', 'opt', 'o1', 'o2')]
  );
  assert.deepEqual(rules(lasso, 'error'), [['parent-operand', ['g1', 'o2']], ['parent-operand', ['g2', 'o1']]]);
});

test('audit 83 [10]: sequence validate(), describe(), and layout() scale <= 9x for 4x nested fragment depth (250 -> 1000) (timed)', () => {
  const makeNested = n => {
    const nodes = Array.from({ length: 10 }, (_, i) => ({ id: 'l' + i, type: 'uml.Lifeline', label: 'L' + i }));
    const fragments = Array.from({ length: n }, (_, i) => FR(`f${i}`, 'opt', i ? `o${i - 1}` : null, `o${i}`));
    const edges = Array.from({ length: n }, (_, i) => M(`m${i}`, `l${i % 9}`, `l${(i + 1) % 10}`, 'call', { parent: `o${i}` }));
    return { schemaVersion: 2, root: 'v', nodes, edges: [], views: [{ id: 'v', diagram: 'uml.sequence', nodeIds: nodes.map(x => x.id), fragments, edges }] };
  };
  const interleavedBest = (mkQ, mkF, fn) => {
    const q = mkQ(), f = mkF();
    fn(q); fn(f);
    let bq = Infinity, bf = Infinity, outF;
    for (let i = 0; i < 3; i++) {
      let t = performance.now(); outF = fn(f); bf = Math.min(bf, performance.now() - t);
      t = performance.now(); fn(q); bq = Math.min(bq, performance.now() - t);
    }
    return [bq, bf, bf / Math.max(bq, 0.5), outF];
  };
  const [vq, vf, vRatio, vOut] = interleavedBest(() => makeNested(250), () => makeNested(1000), m => validate(m));
  assert.deepEqual(vOut, []);
  assert.ok(vRatio <= 9, `nested validate: 250=${vq.toFixed(2)}ms 1000=${vf.toFixed(2)}ms (${vRatio.toFixed(2)}x)`);

  const [dq, df, dRatio, dOut] = interleavedBest(() => makeNested(250), () => makeNested(1000), m => describeView(m, 'v'));
  assert.equal(dOut.split('\n').length, 2002);
  assert.ok(dRatio <= 9, `nested describe: 250=${dq.toFixed(2)}ms 1000=${df.toFixed(2)}ms (${dRatio.toFixed(2)}x)`);

  const [lq, lf, lRatio, g] = interleavedBest(() => makeNested(250), () => makeNested(1000), m => layout(m, 'v'));
  assert.deepEqual([g.edges.length, g.ta.frames.length, g.problems], [1000, 1000, []]);
  assert.ok(lRatio <= 9, `nested layout: 250=${lq.toFixed(2)}ms 1000=${lf.toFixed(2)}ms (${lRatio.toFixed(2)}x)`);
});

test('tablesOf() scales near-linearly on uml.sequence with many messages (audit 84 #9) (timed)', () => {
  const mk = n => {
    const nodes = [{ id: 'l1', type: 'uml.Lifeline', label: 'Caller' }, { id: 'l2', type: 'uml.Lifeline', label: 'Callee' }], edges = [];
    for (let i = 0; i < n; i++) edges.push({ id: `m${i}`, type: 'uml.Message', from: 'l1', to: 'l2', label: `call${i}()`, props: i === 0 ? { stereotypes: ['sync'] } : undefined });
    return { schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'uml.sequence', nodeIds: ['l1', 'l2'], edges: edges.map(x => x.id) }] };
  };
  const prep = n => {
    const m = mk(n), ctx = mapContext(m), v = ctx.V.v;
    const g = { nodes: m.nodes.map(x => ({ id: x.id, label: x.label })), edges: ctx.viewEdges(v).map(e => ({ _id: e._id, from: e.from, to: e.to, wk: 'calls' })) };
    tablesOf(ctx, v, g);
    return [ctx, v, g];
  };
  const q = prep(1000), f = prep(4000);
  let tq = Infinity, tf = Infinity, out;
  for (let i = 0; i < 4; i++) {
    let t = performance.now(); tablesOf(...q); tq = Math.min(tq, performance.now() - t);
    t = performance.now(); out = tablesOf(...f); tf = Math.min(tf, performance.now() - t);
  }
  const ratio = tf / Math.max(tq, 1);
  assert.equal(out[1].rows.length, 4000);
  assert.match(out[1].rows[0], /«sync» call0\(\)/);
  assert.ok(ratio < 8, `expected < 8x for 4x size, got ${ratio.toFixed(2)}x (${tq.toFixed(2)}ms -> ${tf.toFixed(2)}ms)`);
});

test('audit 85 [12]: sqMoveTo reorders operands when view.edges holds string edge IDs or mixed entries', () => {
  const sqM = {
    schemaVersion: 2,
    nodes: [{ id: 'a', type: 'uml.Lifeline', label: 'A' }, { id: 'b', type: 'uml.Lifeline', label: 'B' }],
    edges: [
      { id: 'm1', type: 'uml.Message', from: 'a', to: 'b', label: 'one', parent: 'o1', props: { sort: 'async' } },
      { id: 'm2', type: 'uml.Message', from: 'a', to: 'b', label: 'two', parent: 'o2', props: { sort: 'async' } },
    ],
    views: [{
      id: 'v',
      diagram: 'uml.sequence',
      nodeIds: ['a', 'b'],
      edges: ['m1', 'm2'],
      fragments: [{ id: 'f1', type: 'uml.CombinedFragment', props: { operator: 'alt' }, members: [
        { id: 'o1', type: 'uml.InteractionOperand', label: 'x' },
        { id: 'o2', type: 'uml.InteractionOperand', label: 'else' },
      ] }],
    }],
  };
  assert.deepEqual(validate(sqM), []);
  const down = sqMoveTo(sqM, 'v', 'o1', { by: [0, 1] });
  assert.ok(Array.isArray(down), JSON.stringify(down));
  assert.deepEqual(down, [{ op: 'move', id: 'o1', index: 1 }, { op: 'move', id: 'm1', view: 'v', index: 1 }]);
  const after = apply(sqM, down);
  assert.deepEqual(after.views[0].fragments[0].members.map(o => o.id), ['o2', 'o1']);
  assert.deepEqual(after.views[0].edges, ['m2', 'm1']);
  assert.deepEqual(validate(after), []);

  const up = sqMoveTo(after, 'v', 'o1', { by: [0, -1] });
  assert.deepEqual(apply(after, up).views[0].edges, ['m1', 'm2']);
  const byIndex = sqMoveTo(sqM, 'v', 'o1', { index: 1 });
  assert.deepEqual(apply(sqM, byIndex).views[0].edges, ['m2', 'm1']);

  const mixed = structuredClone(sqM);
  mixed.edges.push({ id: 'm1b', type: 'uml.Message', from: 'b', to: 'a', label: 'ack', parent: 'o1', props: { sort: 'async' } });
  mixed.views[0].edges = ['m1', 'm1b', { id: 'm2', type: 'uml.Message', from: 'a', to: 'b', label: 'two', parent: 'o2', props: { sort: 'async' } }];
  mixed.edges = mixed.edges.filter(e => e.id !== 'm2');
  const mvMixed = sqMoveTo(mixed, 'v', 'o1', { by: [0, 1] });
  assert.ok(Array.isArray(mvMixed), JSON.stringify(mvMixed));
  const afterMixed = apply(mixed, mvMixed);
  assert.deepEqual(ids(afterMixed.views[0].edges), ['m2', 'm1', 'm1b']);
  assert.deepEqual(validate(afterMixed), []);
});

test('audit 85 [13]: sqProblems empty warning reports real fragment.members index past non-object entries', () => {
  for (const [badEntry, fragPad] of [[null, false], [[], false], ['str', true]]) {
    const members = [badEntry, { id: 'o1', type: 'uml.InteractionOperand', label: 'a' }, { id: 'o2', type: 'uml.InteractionOperand', label: 'b' }];
    const frag = { id: 'f1', type: 'uml.CombinedFragment', props: { operator: 'alt' }, members };
    const m = {
      schemaVersion: 2,
      nodes: [{ id: 'a', type: 'uml.Lifeline', label: 'A' }, { id: 'b', type: 'uml.Lifeline', label: 'B' }],
      edges: [],
      views: [{
        id: 'v',
        diagram: 'uml.sequence',
        nodeIds: ['a', 'b'],
        edges: [{ id: 'm1', type: 'uml.Message', from: 'a', to: 'b', label: 'hi', parent: 'o1', props: { sort: 'async' } }],
        fragments: fragPad ? [null, frag] : [frag],
      }],
    };
    const fi = fragPad ? 1 : 0;
    const empty = validate(m).filter(p => p.rule === 'empty');
    assert.equal(empty.length, 1);
    assert.equal(empty[0].path, `views[0].fragments[${fi}].members[2]`);
    assert.deepEqual(empty[0].ids, ['o2', 'f1']);
  }
  const mid = {
    schemaVersion: 2,
    nodes: [{ id: 'a', type: 'uml.Lifeline', label: 'A' }, { id: 'b', type: 'uml.Lifeline', label: 'B' }],
    edges: [],
    views: [{
      id: 'v',
      diagram: 'uml.sequence',
      nodeIds: ['a', 'b'],
      edges: [{ id: 'm1', type: 'uml.Message', from: 'a', to: 'b', label: 'hi', parent: 'o1', props: { sort: 'async' } }],
      fragments: [{ id: 'f1', type: 'uml.CombinedFragment', props: { operator: 'alt' }, members: [
        { id: 'o1', type: 'uml.InteractionOperand', label: 'a' },
        null,
        { id: 'o2', type: 'uml.InteractionOperand', label: 'b' },
      ] }],
    }],
  };
  assert.equal(validate(mid).find(p => p.rule === 'empty').path, 'views[0].fragments[0].members[2]');
});

test('audit 86 [6]: sqRemove skips removed, lifeline-cascaded, and reply-cascaded occurrences when removing multi-operand operands and handles nested or fragment+operand selections', () => {
  // Operand + message inside that operand (selected in either order)
  const base = seq(
    [M('m1', 'A', 'B', 'async', { parent: 'o1' }), M('m2', 'A', 'B', 'async', { parent: 'o1' }), M('m3', 'B', 'C', 'async', { parent: 'o2' })],
    [ALT('f1', 'o1', 'o2')],
  );
  for (const sel of [['m1', 'o1'], ['o1', 'm1']]) {
    const res = sqRemove(base, V(base), sel, false);
    const out = apply(base, cmdsOf(res));
    assert.deepEqual(ids(V(out).edges), ['m3', 'm2']);
    assert.equal(at(out, 'm2').parent, undefined);
    assert.deepEqual(errors(out), []);
  }

  // Operand + lifeline whose message lives inside the removed operand + view-own lifeline vs model edge hide order
  const withRef = seq(
    [M('m1', 'A', 'B', 'async', { parent: 'o1' }), M('m2', 'A', 'C', 'async', { parent: 'o1' }),
      { id: 'u1', type: 'uml.InteractionUse', label: 'Ref', parent: 'o1', props: { covers: ['A', 'B'] } },
      M('m3', 'A', 'C', 'async', { parent: 'o2' })],
    [ALT('f1', 'o1', 'o2')],
  );
  const resLife = sqRemove(withRef, V(withRef), ['o1', 'B'], false);
  const outLife = apply(withRef, cmdsOf(resLife));
  assert.deepEqual(ids(V(outLife).edges), ['m3', 'm2', 'u1']);
  assert.deepEqual(at(outLife, 'u1').props.covers, ['A']);
  assert.equal(at(outLife, 'm2').parent, undefined);
  assert.deepEqual(errors(outLife), []);

  // Operand + call whose reply is inside that operand (including transitive reply)
  const callReply = seq(
    [M('c1', 'A', 'B', 'call', { parent: 'o1' }), M('keep', 'A', 'C', 'async', { parent: 'o1' }),
      M('r1', 'B', 'A', 'reply', { parent: 'o1', props: { replyTo: 'c1' } }), M('m2', 'B', 'C', 'async', { parent: 'o2' })],
    [ALT('f1', 'o1', 'o2')],
  );
  const resReply = sqRemove(callReply, V(callReply), ['o1', 'c1'], false);
  const outReply = apply(callReply, cmdsOf(resReply));
  assert.deepEqual(ids(V(outReply).edges), ['m2', 'keep']);
  assert.deepEqual(errors(outReply), []);

  // Nested multi-operand fragments: inner and outer operands removed together in outer-first order
  const nested = seq(
    [M('n1', 'A', 'B', 'async', { parent: 'io1' }), M('n2', 'A', 'B', 'async', { parent: 'io2' }), M('out', 'B', 'C', 'async', { parent: 'oo2' })],
    [ALT('fOut', 'oo1', 'oo2'), FR('fIn', 'alt', 'oo1', 'io1', 'io2')],
  );
  const outNested = apply(nested, cmdsOf(sqRemove(nested, V(nested), ['oo1', 'io1'], false)));
  assert.deepEqual(ids(V(outNested).edges), ['out', 'n2', 'n1']);
  assert.equal(at(outNested, 'n1').parent, undefined);
  assert.equal(V(outNested).fragments.find(f => f.id === 'fIn').parent, undefined);
  assert.deepEqual(errors(outNested), []);

  // Fragment + operand selected together collapses cleanly to fragment unwrap
  const outFragAndOp = apply(base, cmdsOf(sqRemove(base, V(base), ['f1', 'o1'], false)));
  assert.deepEqual(V(outFragAndOp).fragments, []);
  assert.deepEqual(ids(V(outFragAndOp).edges), ['m1', 'm2', 'm3']);

  // View-own lifeline delete + model message hide runs hide before delete so apply() never misses the edge
  const mixed = {
    schemaVersion: 2,
    nodes: [{ id: 'A', type: 'uml.Lifeline', label: 'A' }, { id: 'B', type: 'uml.Lifeline', label: 'B' }],
    edges: [{ id: 'me', type: 'uml.Message', from: 'A', to: 'B', label: 'model', props: { sort: 'async' } }],
    views: [{
      id: 'v', diagram: 'uml.sequence',
      nodeIds: ['A', 'B', 'Cown'],
      nodes: [{ id: 'Cown', type: 'uml.Lifeline', label: 'Cown' }],
      edges: ['me', { id: 'mc', type: 'uml.Message', from: 'Cown', to: 'B', label: 'own', props: { sort: 'async' } }],
      fragments: [],
    }],
  };
  const outMixed = apply(mixed, cmdsOf(sqRemove(mixed, V(mixed), ['Cown', 'me'], false)));
  assert.deepEqual(V(outMixed).edges, []);
  assert.equal(outMixed.edges.length, 1);
  assert.deepEqual(errors(outMixed), []);
});

test('audit 86 [9]: SEQ_TYPE.edits.owner and sqProblems forbid lifelines under operands, reject operand/invalid reparents, and move occurrences/fragments across operands', () => {
  const m = seq(
    [M('m1', 'A', 'B', 'async', { parent: 'o1' }), M('m2', 'B', 'C', 'async', { parent: 'o2' }), M('m3', 'A', 'C', 'async')],
    [ALT('f1', 'o1', 'o2')],
  );
  // Lifeline under operand or another node refused by owner hook & sqOwner
  assert.match(SEQ_TYPE.edits.owner(m, V(m), 'A', 'o1').error, /parent-operand/);
  assert.match(sqOwner(m, V(m), 'C', 'f1').error, /parent-operand/);
  assert.match(SEQ_TYPE.edits.owner(m, V(m), 'o1', 'o2').error, /operand/);
  assert.match(SEQ_TYPE.edits.owner(m, V(m), 'm3', 'A').error, /parent-operand/);
  assert.deepEqual(sqOwner(m, V(m), 'm1', 'o1'), []);

  // Malformed lifeline with parent triggers parent-operand error and can be cleared to null
  const badLife = apply(m, [{ op: 'reparent', id: 'A', parent: 'o1' }]);
  assert.ok(errors(badLife).some(p => p.rule === 'parent-operand' && p.ids.includes('A')));
  assert.equal(sqOwner(badLife, V(badLife), 'A', null), null);
  const fixedLife = apply(badLife, [{ op: 'reparent', id: 'A', parent: null }]);
  assert.deepEqual(errors(fixedLife), []);

  // Valid reparent of occurrence into earlier operand and back to top level keeps contiguous run clean
  const intoOp1 = sqOwner(m, V(m), 'm3', 'o1');
  assert.ok(Array.isArray(intoOp1) && intoOp1.length >= 2);
  const mMovedIn = run(m, intoOp1);
  assert.deepEqual([ids(V(mMovedIn).edges), at(mMovedIn, 'm3').parent], [['m1', 'm3', 'm2'], 'o1']);
  const outToTop = sqOwner(mMovedIn, V(mMovedIn), 'm3', null);
  const mMovedOut = run(mMovedIn, outToTop);
  assert.deepEqual([ids(V(mMovedOut).edges), at(mMovedOut, 'm3').parent], [['m1', 'm2', 'm3'], undefined]);

  // Moving into an empty second operand from earlier sibling jumps after earlier sibling's occurrences
  const oneEmpty = seq(
    [M('m1', 'A', 'B', 'async', { parent: 'o1' }), M('m2', 'A', 'B', 'async', { parent: 'o1' })],
    [ALT('f1', 'o1', 'o2')],
  );
  const toO2 = run(oneEmpty, sqOwner(oneEmpty, V(oneEmpty), 'm1', 'o2'));
  assert.deepEqual([ids(V(toO2).edges), at(toO2, 'm1').parent], [['m2', 'm1'], 'o2']);
});

test('audit 93 [4]: sqProblems() and sqOwner() terminate cleanly with badAcyc.size > 1 and cyclic fragments', () => {
  const sqUrl = new URL('../src/uml/sequence.js', import.meta.url).href;
  const valUrl = new URL('../src/map/validate.js', import.meta.url).href;
  const layUrl = new URL('../src/map/api.js', import.meta.url).href;
  const insUrl = new URL('../src/map/insight.js', import.meta.url).href;
  const code = `
    import { validate } from ${JSON.stringify(valUrl)};
    import { layout } from ${JSON.stringify(layUrl)};
    import { describe } from ${JSON.stringify(insUrl)};
    import { sqProblems, sqOwner } from ${JSON.stringify(sqUrl)};

    const mk = (edges, fragments) => ({
      schemaVersion: 2,
      nodes: [{ id: 'a', type: 'uml.Lifeline', label: 'A' }, { id: 'b', type: 'uml.Lifeline', label: 'B' }],
      edges: [],
      views: [{ id: 'v1', diagram: 'uml.sequence', nodeIds: ['a', 'b'], edges, fragments }],
    });
    const M = (id, parent) => ({ id, type: 'uml.Message', from: 'a', to: 'b', label: id, ...(parent ? { parent } : {}), props: { sort: 'call' } });
    const FR = (id, parent, opId) => ({ id, type: 'uml.CombinedFragment', ...(parent ? { parent } : {}), props: { operator: 'opt' }, members: [{ id: opId, type: 'uml.InteractionOperand', label: opId }] });

    // 1. Self-cycle fragment with occurrence alongside 2 broken acyclic fragments (badAcyc.size === 2)
    const mSelf = mk(
      [M('m1', 'op1'), M('m2', 'op2'), M('m3', 'op1'), M('m4', 'op2'), M('mc', 'opc')],
      [FR('f1', null, 'op1'), FR('f2', null, 'op2'), FR('fc', 'opc', 'opc')],
    );
    const pSelf = sqProblems(mSelf, mSelf.views[0]);
    const vSelf = validate(mSelf);
    const gSelf = layout(mSelf, 'v1');
    const dSelf = describe(mSelf, 'v1');

    // 2. 2-cycle + lasso tail + nested broken acyclic fragments (badAcyc.size === 3) and cyclic non-contiguous occurrences
    const mLasso = mk(
      [
        M('o1', 'in1'), M('a1', 'opA'), M('o2', 'in1'), M('a2', 'opA'),
        M('t1', 'opTail'), M('mid', null), M('c1', 'opc1'), M('t2', 'opTail'), M('c2', 'opc2'),
      ],
      [
        FR('outer', null, 'out1'), FR('inner', 'out1', 'in1'), FR('fA', null, 'opA'),
        FR('fTail', 'opc1', 'opTail'), FR('fc1', 'opc2', 'opc1'), FR('fc2', 'opc1', 'opc2'),
      ],
    );
    const pLasso = sqProblems(mLasso, mLasso.views[0]);

    // 3. badAcyc.size === 1 alongside cyclic fragment
    const mOne = mk(
      [M('m1', 'op1'), M('m2', null), M('m3', 'op1'), M('mc', 'opc')],
      [FR('f1', null, 'op1'), FR('fc', 'opc', 'opc')],
    );
    const pOne = sqProblems(mOne, mOne.views[0]);

    // 4. Sibling sqOwner targeting an empty operand of a self-cyclic or 2-cyclic fragment
    const mOwnSelf = mk([M('m1', null)], [FR('fc', 'opc', 'opc')]);
    const owSelf = sqOwner(mOwnSelf, mOwnSelf.views[0], 'm1', 'opc');
    const mOwnTwo = mk([M('m1', null)], [FR('fc1', 'opc2', 'opc1'), FR('fc2', 'opc1', 'opc2')]);
    const owTwo = sqOwner(mOwnTwo, mOwnTwo.views[0], 'm1', 'opc1');

    console.log(JSON.stringify({
      pSelf: pSelf.map(p => [p.rule, p.ids]),
      vSelfCount: vSelf.filter(p => p.level === 'error').length,
      gEdges: gSelf.edges.length,
      dLines: dSelf.split('\\n').length,
      pLasso: pLasso.map(p => [p.rule, p.ids]),
      pOne: pOne.map(p => [p.rule, p.ids]),
      owSelfDone: Array.isArray(owSelf) || typeof owSelf?.error === 'string',
      owTwoDone: Array.isArray(owTwo) || typeof owTwo?.error === 'string',
    }));
  `;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8', timeout: 3000 });
  assert.equal(r.status, 0, `timedOut=${r.error?.code} signal=${r.signal} stderr=${r.stderr}`);
  const out = JSON.parse(r.stdout);
  assert.deepEqual(out.pSelf, [
    ['parent-operand', ['fc', 'opc']],
    ['contiguous', ['f1', 'm1', 'm3']],
    ['contiguous', ['f2', 'm2', 'm4']],
  ]);
  assert.equal(out.vSelfCount, 4);
  assert.equal(out.gEdges, 5);
  assert.ok(out.dLines >= 6);
  assert.deepEqual(out.pLasso, [
    ['parent-operand', ['fc1', 'opc2']],
    ['parent-operand', ['fc2', 'opc1']],
    ['contiguous', ['outer', 'o1', 'o2']],
    ['contiguous', ['inner', 'o1', 'o2']],
    ['contiguous', ['fA', 'a1', 'a2']],
    ['contiguous', ['fTail', 't1', 't2']],
    ['contiguous', ['fc1', 't1', 'c1', 't2', 'c2']],
    ['contiguous', ['fc2', 't1', 'c1', 't2', 'c2']],
  ]);
  assert.deepEqual(out.pOne, [
    ['parent-operand', ['fc', 'opc']],
    ['contiguous', ['f1', 'm1', 'm3']],
  ]);
  assert.equal(out.owSelfDone, true);
  assert.equal(out.owTwoDone, true);
});

test('audit 95 [5]: sqGuard blocks sqWrap, sqOwner, and sqMoveTo from reparenting shared model edges across sibling views', () => {
  const mkShared = sibView => ({
    schemaVersion: 2,
    nodes: [{ id: 'A', type: 'uml.Lifeline', label: 'A' }, { id: 'B', type: 'uml.Lifeline', label: 'B' }],
    edges: [
      M('m1', 'A', 'B', 'call', { label: 'go()', props: { sentAt: 1, receivedAt: 2 } }),
      M('m2', 'A', 'B', 'async', { label: 'ping()', props: { sentAt: 3, receivedAt: 4 } }),
    ],
    views: [
      { id: 'v1', diagram: 'uml.sequence', nodeIds: ['A', 'B'], edges: ['m1', 'm2'], fragments: [FR('f1', 'opt', null, 'o1')] },
      sibView,
    ],
  });

  // 1. Sibling uml.sequence view sharing m1 refuses sqWrap, sqOwner, sqMoveTo, T.edits.*, and umlimator_edit.mjs move_to_box
  const mSeq = mkShared({ id: 'v2', diagram: 'uml.sequence', nodeIds: ['A', 'B'], edges: ['m1'] });
  assert.match(sqWrap(mSeq, 'v1', ['m1'], 'opt')?.error || '', /parent-operand:/);
  assert.match(sqOwner(mSeq, 'v1', 'm1', 'o1')?.error || '', /parent-operand:/);
  assert.match(sqMoveTo(mSeq, 'v1', 'm1', { index: 0, parent: 'o1' })?.error || '', /parent-operand:/);
  const T = diagramOf(mSeq.views[0]);
  assert.match(T.edits.wrap(mSeq, mSeq.views[0], ['m1'], 'opt')?.error || '', /parent-operand:/);
  assert.match(T.edits.owner(mSeq, mSeq.views[0], 'm1', 'o1')?.error || '', /parent-operand:/);
  assert.match(T.edits.moveTo(mSeq, mSeq.views[0], 'm1', { index: 0, parent: 'o1' })?.error || '', /parent-operand:/);

  const cliEdit = JSON.parse(spawnSync(process.execPath, [new URL('../umlimator_edit.mjs', import.meta.url).pathname], {
    input: JSON.stringify({ model: mSeq, steps: [{ tool: 'move_to_box', view: 'v1', id: 'm1', box: 'o1' }] }),
    encoding: 'utf8',
  }).stdout);
  assert.match(cliEdit.error || '', /parent-operand:/);

  // 2. Sibling uml.communication and uml.timing views sharing m1 refuse fragment reparenting
  const mComm = mkShared({ id: 'c1', diagram: 'uml.communication', nodeIds: ['A', 'B'], edges: [{ id: 'con', type: 'uml.Connector', from: 'A', to: 'B' }, 'm1'] });
  assert.match(sqWrap(mComm, 'v1', ['m1'], 'opt')?.error || '', /communication-kinds:/);
  assert.match(sqOwner(mComm, 'v1', 'm1', 'o1')?.error || '', /communication-kinds:/);
  assert.match(sqMoveTo(mComm, 'v1', 'm1', { index: 0, parent: 'o1' })?.error || '', /communication-kinds:/);

  const mTime = mkShared({ id: 't1', diagram: 'uml.timing', nodeIds: ['A', 'B'], edges: ['m1'],
    timeline: { unit: 'ms', changes: [{ id: 'ch1', lifeline: 'A', at: 0, state: 'S' }, { id: 'ch2', lifeline: 'B', at: 10, state: 'R' }], constraints: [] } });
  assert.match(sqWrap(mTime, 'v1', ['m1'], 'opt')?.error || '', /timing-kinds:/);
  assert.match(sqOwner(mTime, 'v1', 'm1', 'o1')?.error || '', /timing-kinds:/);
  assert.match(sqMoveTo(mTime, 'v1', 'm1', { index: 0, parent: 'o1' })?.error || '', /timing-kinds:/);

  // 3. Reordering shared top-level message in v1 still succeeds; single-view model.edges edits still succeed; bare apply() still permits raw reparent for validate()
  const mvTop = sqMoveTo(mSeq, 'v1', 'm2', { by: [0, -1] });
  assert.ok(Array.isArray(mvTop) && mvTop.length, JSON.stringify(mvTop));
  assert.deepEqual(errors(apply(mSeq, mvTop)), []);

  const mSingle = structuredClone(mSeq);
  mSingle.views = [mSingle.views[0]];
  assert.deepEqual(errors(apply(mSingle, sqWrap(mSingle, 'v1', ['m1'], 'opt'))), []);
  assert.deepEqual(errors(apply(mSingle, sqOwner(mSingle, 'v1', 'm1', 'o1'))), []);

  const rawBad = apply(mSeq, [{ op: 'reparent', id: 'm1', parent: 'o1' }]);
  assert.ok(validate(rawBad).some(p => p.level === 'error' && p.rule === 'parent-operand' && p.ids.includes('m1')));
});

test('audit 95 [6]: multi-view validate() scales linearly across uml.sequence views and invalidates on in-place edits (timed)', () => {
  const build = V => {
    const nodes = [], edges = [], views = [];
    for (let i = 0; i < V; i++) {
      nodes.push({ id: `a_${i}`, type: 'uml.Lifeline', label: `A${i}` }, { id: `b_${i}`, type: 'uml.Lifeline', label: `B${i}` });
      edges.push(
        M(`m1_${i}`, `a_${i}`, `b_${i}`, 'call'),
        M(`m2_${i}`, `b_${i}`, `a_${i}`, 'reply', { props: { replyTo: `m1_${i}` } }),
      );
      views.push({ id: `v_${i}`, diagram: 'uml.sequence', nodeIds: [`a_${i}`, `b_${i}`], edges: [`m1_${i}`, `m2_${i}`] });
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
  assert.deepEqual(errors(qM), []);
  const dq = measure(() => validate(qM)), df = measure(() => validate(fM));
  const ratio = df / Math.max(dq, 1);
  assert.ok(ratio < 8, `uml.sequence validate() 4x ratio ${ratio.toFixed(2)} (${dq.toFixed(2)}ms -> ${df.toFixed(2)}ms) exceeded linear budget`);

  qM.nodes[0].parent = 'o_bad';
  assert.ok(validate(qM).some(p => p.rule === 'parent-operand' && p.ids.includes('a_0')));
});
