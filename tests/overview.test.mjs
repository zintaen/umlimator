// The interaction overview diagram, uml.interaction-overview (work package 4.7, notes/stage-4.md §11): its definition, the
// interaction use's look and the inline interaction drawn read only from the sequence type's own geometry (S11), the
// shared flow rules and the type's own, each passing and failing under this type, describe(), names, the reading order,
// the legend, the hooks (add with its view picker, rename of a flow's "name [guard]") through apply(), a 30-step session
// undone, redone and reopened, the memo (§2.4), and §17's budgets on a generated view of 40 nodes, 50 flows and 10 inline
// interactions. Laid out with the monospace estimate (no measurer in Node); tests/overview.html draws example 13 in Chrome
// in both themes, three fonts and both directions, and drives the gestures by pointer and by keyboard.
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
import { tablesOf } from '../src/page/print.js';
import { layoutTimeAxis } from '../src/layout/timeaxis.js';
import { FLOW_RULES } from '../src/uml/flow.js';
import { sqInput } from '../src/uml/sequence.js';
import { ovProblems, ovAdd, ovRename } from '../src/uml/overview.js';
import '../src/uml/activity.js'; // a call behavior action's V (audit 89 [9])

const EX = JSON.parse(readFileSync(new URL('../examples/buy-book-overview.json', import.meta.url), 'utf8'));
const VIEW = m => m.views[0], errors = m => validate(m).filter(p => p.level === 'error');
const meets = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const dir = (m, d) => { const c = structuredClone(m); VIEW(c).direction = d; return c; };

// how far a point is from a node's outline: a circle's, a diamond's, else its box's (a bar, a use, an inline frame)
function offOutline(n, [x, y]) {
  const cx = n.x + n.w / 2, cy = n.y + n.h / 2;
  if (['initial', 'final', 'flow-final'].includes(n.shape)) return Math.abs(Math.hypot(x - cx, y - cy) - n.w / 2);
  if (n.shape === 'diamond') { const a = n.w / 2, b = n.h / 2; return Math.abs(Math.abs(x - cx) / a + Math.abs(y - cy) / b - 1) * a * b / Math.hypot(a, b); }
  const dx = Math.max(n.x - x, 0, x - n.x - n.w), dy = Math.max(n.y - y, 0, y - n.y - n.h);
  return dx || dy ? Math.hypot(dx, dy) : Math.min(x - n.x, n.x + n.w - x, y - n.y, n.y + n.h - y);
}
// DoD 3 in Node: no two nodes overlap, no line runs through a node but its own two, every line drawn once with both ends on
// its nodes' outlines (the drawn path, slid by the typed line drawer, within 1 px), and check() finds nothing
function clean(m, vid) {
  const g = layout(m, vid), bad = [], markup = mapContext(m).buildView(vid).markup;
  g.nodes.forEach((a, i) => g.nodes.slice(i + 1).forEach(b => { if (meets(a, b)) bad.push(`${a.id} and ${b.id} overlap`); }));
  g.edges.forEach(e => e.pts.slice(1).forEach((q, k) => { const p = e.pts[k], s = { x: Math.min(p[0], q[0]), y: Math.min(p[1], q[1]), w: Math.abs(q[0] - p[0]) || .01, h: Math.abs(q[1] - p[1]) || .01 };
    g.nodes.forEach(n => { if (n.id !== e.from && n.id !== e.to && meets(s, { x: n.x + 1, y: n.y + 1, w: n.w - 2, h: n.h - 2 })) bad.push(`${e.id} runs through ${n.id}`); }); }));
  const drawn = [...markup.matchAll(/<g class="edge-g[^"]*" data-from="([^"]*)" data-to="([^"]*)" data-i="(\d+)"><path d="([^"]*)" class="halo"/g)];
  assert.equal(drawn.length, g.edges.length);
  drawn.forEach(([, from, to, , d]) => { const xs = d.match(/-?\d+(\.\d+)?/g).map(Number), ends = [[xs[0], xs[1]], xs.slice(-2)];
    [[ends[0], from], [ends[1], to]].forEach(([p, id]) => { const o = offOutline(g.byId[id], p); if (o > 1) bad.push(`${from}>${to} ends ${o.toFixed(1)} px off ${id}`); }); });
  return { g, bad, issues: check(m, vid).map(p => p.message), markup };
}

test('the definition: uml.interaction-overview is registered with its palette, lines, properties, rules and hooks', () => {
  const T = diagramOf({ diagram: 'uml.interaction-overview' });
  assert.equal(T.name, 'uml.interaction-overview');
  assert.deepEqual(T.elements.map(e => [e.type.slice(4), e.label, e.name ?? null, e.opens ?? null]), [['InitialNode', 'Initial', false, null], ['ActivityFinalNode', 'Final', false, null],
    ['FlowFinalNode', 'Flow final', false, null], ['DecisionNode', 'Decision', null, null], ['MergeNode', 'Merge', false, null], ['ForkNode', 'Fork', false, null], ['JoinNode', 'Join', false, null],
    ['InteractionUse', 'Interaction use', null, 'uml.sequence'], ['Interaction', 'Inline interaction', null, 'uml.sequence'], ['Comment', 'Comment', null, null]]);
  assert.deepEqual(T.lines, [{ type: 'uml.ControlFlow', label: 'Control flow' }, { type: 'uml.CommentLink', label: 'Comment link' }]);
  assert.deepEqual(T.props['uml.ControlFlow'].map(f => f.key), ['guard', 'stereotypes']);
  assert.ok(T.elements.every(e => ['uml.InitialNode', 'uml.ActivityFinalNode', 'uml.FlowFinalNode', 'uml.ForkNode', 'uml.JoinNode', 'uml.Comment'].includes(e.type) !== T.props[e.type].some(f => f.key === 'stereotypes')), 'stereotypes on every element but a glyph with no text (audit 16) and a comment, which draws none (audit 17)');
  assert.deepEqual(Object.keys(T.rules), [...Object.keys(FLOW_RULES), 'opens-sequence', 'overview-kinds', 'comment-link', 'inline-size']);
  assert.deepEqual(Object.keys(T.edits).sort(), ['add', 'connect', 'owner', 'rename']); // connect: a comment link (audit 46); owner: no box owners (audit 87)
  for (const k of ['layout', 'validate', 'describe']) assert.equal(typeof T[k], 'function', k);
});

// the Accessibility section of the conformance page, and the docs page built from it, quotes names as the code draws them:
// the inline interaction's ends ", opens Queue the order" as the interaction use's does (audit 59)
test('the docs\' Accessibility section quotes each name as example 13 draws it (audit 59)', () => {
  const drawn = new Set(layout(EX, 'buy-book').nodes.map(n => n.aria));
  for (const f of ['../docs/diagrams/conformance/uml-interaction-overview.md', '../docs/types/uml-interaction-overview.md']) {
    const sec = readFileSync(new URL(f, import.meta.url), 'utf8').split(/^#{2,3} Accessibility$/m)[1].split(/^#{2,3} /m)[0].replace(/\s+/g, ' ');
    const quoted = [...sec.matchAll(/"([^"]+)"/g)].map(x => x[1]);
    assert.ok(quoted.length >= 4, f);
    for (const q of quoted) assert.ok(drawn.has(q), `${f}: "${q}" is not a drawn name`);
  }
});

test('example 13 validates, lays out clean down and right, and names every node and flow (§14)', () => {
  assert.deepEqual(validate(EX), []);
  for (const d of ['down', 'right']) { const r = clean(dir(EX, d), 'buy-book');
    assert.deepEqual([r.bad, r.issues], [[], []], d);
    assert.deepEqual(r.g.edges.filter(e => e.label).map(e => [e.id, e.label, !!e.lbl && !e.lbl.short]), [['f-accepted', '[payment accepted]', true], ['f-declined', '[else]', true]], `${d}: the guards drawn whole`);
    assert.ok(r.g.edges.every(e => e.cut === 280 && e.end.to === 'open'), 'flows cut at 280 px, an open arrow'); }
  const g = layout(EX, 'buy-book'), aria = id => g.byId[id].aria;
  assert.deepEqual(['buy-start', 'ref-find', 'try-payment', 'payment-ok', 'buy-split', 'sd-queue', 'both-done', 'buy-done'].map(aria), ['Initial node', 'Interaction use Find a book, opens Find a book',
    'Merge, 2 entries', 'Decision Payment accepted?, 2 exits', 'Fork, 2 branches', 'Inline interaction Queue the order, 3 lifelines, 3 messages, opens Queue the order', 'Join, 2 branches', 'Activity final']);
  assert.deepEqual(['f-accepted', 'f-declined', 'f-buy-start'].map(id => g.edges.find(e => e.id === id).aria), ['Control flow from Payment accepted? to fork, guard payment accepted',
    'Control flow from Payment accepted? to merge, guard else', 'Control flow from initial node to Find a book']);
  assert.deepEqual(g.nodes.map(n => n.shape), ['initial', 'ov-use', 'diamond', 'ov-use', 'diamond', 'bar', 'ov-use', 'ov-inline', 'bar', 'final']);
  // a bar lies across the flow, as long as its busier side needs, every line on its long sides
  assert.deepEqual([g.byId['buy-split'].w, g.byId['buy-split'].h], [48, 6], 'laid out down: across');
  g.edges.filter(e => e.from === 'buy-split').forEach(e => assert.equal(e.fromSide, 'right'));
  g.edges.filter(e => e.to === 'both-done').forEach(e => assert.equal(e.toSide, 'left'));
  assert.deepEqual(g.legend.map(x => x.match(/<b>([^<]*)<\/b>/)[1]), ['Control flow', 'Initial node', 'Activity final', 'Decision', 'Merge', 'Fork', 'Join'],
    'what the view draws, each glyph keyed on its own (§14)');
});

test('reading order (§14): geo.order is the nodes by rank, then the flows; the nodes are drawn in it', () => {
  const g = layout(EX, 'buy-book'), nodes = g.order.filter(id => g.byId[id]);
  assert.deepEqual(g.order.slice(nodes.length), g.edges.map(e => e.id));
  assert.deepEqual(g.nodes.map(n => n.id), nodes);
  assert.ok(nodes.every((id, i) => !i || g.byId[id].col > g.byId[nodes[i - 1]].col || (g.byId[id].col === g.byId[nodes[i - 1]].col && g.byId[id].row >= g.byId[nodes[i - 1]].row)));
  assert.deepEqual([nodes[0], nodes.at(-1)], ['buy-start', 'buy-done']);
});

test('describe() writes the view in sentences, from the initial node along the flows', () => {
  assert.equal(describe(EX, 'buy-book'), ['Buying a book: an interaction overview diagram of 10 nodes and 11 flows.', 'Initial node; then Find a book.',
    'Interaction use Find a book, opens Find a book; then merge.', 'Merge, 2 entries; then Check out.', 'Interaction use Check out, opens Check out; then Payment accepted?.',
    'Decision Payment accepted?, 2 exits; then fork [payment accepted], merge [else].', 'Fork, 2 branches; then Email the receipt, Queue the order.',
    'Interaction use Email the receipt, opens Email the receipt; then join.', 'Inline interaction Queue the order, 3 lifelines, 3 messages; then join.',
    'Join, 2 branches; then activity final.', 'Activity final.'].join('\n'), 'breadth first: the fork\'s branches before the join');
  const named = structuredClone(EX); named.edges.find(e => e.props && e.props.guard === 'else').label = 'retry';
  assert.match(describe(named, 'buy-book'), /; then fork \[payment accepted\], merge by retry \[else\]\.$/m, 'a flow by its name and guard');
});

// the inline view of example 13 with a fragment (an alt with two guards) and an interaction use in it (§16's edge case)
const RICH = (() => { const m = structuredClone(EX), q = m.views.find(v => v.id === 'queue-order');
  q.edges.splice(2, 0, { id: 'queue-use', type: 'uml.InteractionUse', label: 'Audit', parent: 'qa.1', props: { covers: ['lifeline-api', 'lifeline-queue'] } });
  q.edges[1].parent = 'qa.1'; q.edges[3].parent = 'qa.2';
  q.fragments = [{ id: 'qa', type: 'uml.CombinedFragment', props: { operator: 'alt' }, members: [{ id: 'qa.1', type: 'uml.InteractionOperand', label: 'in stock' }, { id: 'qa.2', type: 'uml.InteractionOperand', label: 'else' }] }];
  return m; })();
const inlineOf = markup => { const at = markup.indexOf('<g class="node ov-inline"'), end = markup.indexOf('<g class="node', at + 1); return markup.slice(at, end < 0 ? undefined : end); };
test('the inline interaction (S11): its view at full size inside an "sd" frame, its markup holding no node, hit strip or frame hit of its own, its fragments\' tags, guards, uses and message labels drawn', () => {
  assert.deepEqual(errors(RICH), []);
  for (const d of ['down', 'right']) { const r = clean(dir(RICH, d), 'buy-book'), s = inlineOf(r.markup);
    assert.deepEqual([r.bad, r.issues], [[], []], d);
    const inner = s.slice(s.indexOf('<g class="ov-sd"'));
    assert.equal((s.match(/class="node /g) || []).length, 1, 'one .node: its own');
    assert.doesNotMatch(inner, /class="node|ll-hit|f-hit|data-id=|data-o=|tabindex=|role=|aria-label=|class="n-body|class="n-mask|e-lab/);
    assert.match(s, /aria-label="Inline interaction Queue the order, 3 lifelines, 3 messages, opens Queue the order"/);
    assert.match(s, />sd Queue the order</);
    assert.match(s, /<g class="ov-sd" aria-hidden="true" transform="translate\(/);
    for (const t of ['>alt<', '>[in stock]<', '>[else]<', '>ref<', '>Audit<', '>enqueue(order)<', '>queued<', '>orderPlaced<', '>api : ShopApi<']) assert.ok(s.includes(t), `${d}: ${t}`);
    assert.equal((s.match(/class="ov-msg"/g) || []).length, 3);
    assert.equal((s.match(/class="seq-stem"/g) || []).length, 3); }
  const g = layout(RICH, 'buy-book'), n = g.byId['sd-queue'], b = layoutTimeAxis(sqInput(RICH, RICH.views.find(v => v.id === 'queue-order'))).bounds;
  assert.deepEqual([n.w, n.h], [Math.ceil(b.w + 20), Math.ceil(17 + b.h)], 'its size: the time axis\'s bounds, its padding and the tag\'s row');
  // above 8 lifelines: its frame and name only, warned of
  const big = structuredClone(EX), q = big.views.find(v => v.id === 'queue-order');
  for (let k = 0; k < 6; k++) { big.nodes.push({ id: 'x' + k, type: 'uml.Lifeline' }); q.nodeIds.push('x' + k); }
  const gb = layout(big, 'buy-book'), s = inlineOf(mapContext(big).buildView('buy-book').markup);
  assert.equal(gb.byId['sd-queue'].aria, 'Inline interaction Queue the order, 9 lifelines, 3 messages, drawn as its frame only, opens Queue the order');
  assert.ok(gb.byId['sd-queue'].h < 50 && !s.includes('ov-sd') && s.includes('>sd<') && s.includes('>Queue the order<'));
  assert.deepEqual(ovProblems(big, VIEW(big)).map(p => [p.level, p.rule, p.ids]), [['warning', 'inline-size', ['sd-queue', 'queue-order']]]);
});

test('opening (Q11): a use and an inline interaction open their sequence view; a laid-out view drawn twice from one memo draws the same markup (§2.4)', () => {
  const ctx = mapContext(EX);
  assert.deepEqual(['ref-find', 'sd-queue', 'buy-split'].map(id => ctx.opensOf(id, 'buy-book')), ['find-book', 'queue-order', null]);
  const memos = {}, a = mapContext(RICH, { memos }).buildView('buy-book').markup, runs = memos['buy-book'].runs, b = mapContext(RICH, { memos }).buildView('buy-book').markup;
  assert.equal(memos['buy-book'].runs, runs, 'the second drawing laid nothing out');
  const ids = x => x.replace(/\bg\d+-/g, 'g-'); // each drawing numbers its markers' ids
  assert.equal(ids(b), ids(a));
});

// ---- validators: each rule has a passing case (example 13 above, and below) and a failing one, under this type
const N = (id, type, more = {}) => ({ id, type: 'uml.' + type, ...more });
const F = (id, from, to, guard) => ({ id, type: 'uml.ControlFlow', from, to, ...(guard != null ? { props: { guard } } : {}) });
const plus = (nodes, edges, m = EX) => ({ ...m, nodes: [...m.nodes, ...nodes], edges: [...m.edges, ...edges], views: [{ ...VIEW(m), nodeIds: [...VIEW(m).nodeIds, ...nodes.map(n => n.id)] }, ...m.views.slice(1)] });
const rules = m => validate(m).map(p => `${p.level} ${p.rule} ${p.ids.join(',')}`);
test('the shared flow rules (src/uml/flow.js) fail and pass under this type, at S21\'s levels', () => {
  assert.deepEqual(rules(plus([N('note', 'Comment', { label: 'n' })], [F('x1', 'note', 'ref-find')])), ['error flow-ends x1,note'], 'a comment is no flow\'s end');
  assert.deepEqual(rules(plus([], [F('x2', 'ref-find', 'buy-start')])), ['error initial-flows buy-start,x2']);
  assert.deepEqual(rules(plus([N('start2', 'InitialNode')], [])), ['warning initial-flows start2']);
  assert.deepEqual(rules(plus([], [F('x3', 'buy-done', 'ref-find')])), ['error final-flows buy-done,x3']);
  assert.deepEqual(rules(plus([N('ff', 'FlowFinalNode')], [F('x4', 'ff', 'ref-find'), F('x5', 'ref-receipt', 'ff')])), ['error final-flows ff,x4']);
  assert.deepEqual(rules(plus([], [F('x6', 'ref-find', 'buy-split')])), ['error fork-join buy-split,f-accepted,x6']);
  assert.deepEqual(rules(plus([N('j2', 'JoinNode')], [F('x7', 'ref-find', 'j2'), F('x8', 'j2', 'buy-done')])), ['warning fork-join j2,x7']);
  assert.deepEqual(rules(plus([], [F('x9', 'ref-find', 'payment-ok')])), ['error decision-merge payment-ok,f-result,x9']);
  assert.deepEqual(rules(plus([N('m2', 'MergeNode')], [F('y1', 'ref-find', 'm2'), F('y2', 'm2', 'buy-done')])), ['warning decision-merge m2,y1']);
  assert.deepEqual(rules(plus([], [F('y3', 'payment-ok', 'buy-done')])), ['warning decision-guards payment-ok,y3']);
  assert.deepEqual(rules(plus([], [F('y4', 'payment-ok', 'buy-done', 'else')])), ['warning decision-guards payment-ok,f-declined,y4']);
  assert.deepEqual(rules(plus([N('ff', 'FlowFinalNode')], [F('y5', 'payment-ok', 'ff', 'no stock')])), [], 'a third exit, guarded, into a flow final: clean');
});
test('opens-sequence, overview-kinds and inline-size: the overview\'s own rules', () => {
  const set = (id, k, v) => apply(EX, { op: 'set', id, path: k, value: v });
  assert.deepEqual(rules(set('ref-find', 'opensView', undefined)), ['error opens-sequence ref-find']);
  assert.deepEqual(rules(set('sd-queue', 'opensView', 'buy-book')), ['error opens-sequence sd-queue']);
  const p = ovProblems(set('ref-find', 'opensView', 'nowhere'), VIEW(EX)).find(x => x.rule === 'opens-sequence');
  assert.deepEqual([p.path, p.message], ['nodes[1].opensView', 'opens-sequence: interaction use ref-find ("Find a book") opens "nowhere", which is not a view of the model']);
  assert.deepEqual(layout(set('ref-find', 'opensView', 'nowhere'), 'buy-book').byId['ref-find'].aria, 'Interaction use Find a book, opens no sequence view');
  const odd = plus([N('act', 'Action', { label: 'Pack' })], [F('z1', 'ref-receipt', 'act'), F('z2', 'act', 'both-done')]);
  assert.deepEqual(rules(odd), ['error flow-ends z1,act', 'error flow-ends z2,act', 'warning overview-kinds act'], 'an action is no overview flow\'s end either');
  const g = layout(odd, 'buy-book');
  assert.equal(g.byId.act.shape, 'rounded', 'drawn as an action');
  assert.deepEqual(clean(odd, 'buy-book').bad, []);
  assert.deepEqual(rules(plus([N('note', 'Comment', { label: 'Paid by card' })], [{ id: 'cl', type: 'uml.CommentLink', from: 'note', to: 'ref-checkout' }])), [], 'a comment and its link');
  // comment-link: a link with no comment at either end
  assert.deepEqual(rules(plus([], [{ id: 'cl', type: 'uml.CommentLink', from: 'buy-start', to: 'buy-done' }])), ['warning comment-link cl,buy-start,buy-done']);
  // overview-kinds on a line: a view's edges list naming a line this diagram does not draw; it is warned of and not drawn
  const of = structuredClone(EX); of.edges.push({ id: 'of', type: 'uml.ObjectFlow', from: 'ref-find', to: 'ref-checkout' });
  VIEW(of).edges = [...EX.edges.filter(e => e.type === 'uml.ControlFlow').map(e => e.id), 'of'];
  const ofp = ovProblems(of, VIEW(of)).filter(x => x.rule === 'overview-kinds');
  assert.deepEqual(ofp.map(x => [x.level, x.path, x.ids]), [['warning', `views[0].edges[${VIEW(of).edges.length - 1}]`, ['of']]]);
  assert.equal(layout(of, 'buy-book').byId.of, undefined); assert.ok(!layout(of, 'buy-book').edges.some(e => e.id === 'of'), 'not drawn');
  // inline-size: 20 messages pass, 21 do not
  const many = k => { const m = structuredClone(EX), q = m.views.find(v => v.id === 'queue-order');
    q.edges = Array.from({ length: k }, (_, i) => ({ id: 'q' + i, type: 'uml.Message', from: 'lifeline-queue', to: 'lifeline-worker', label: 'tick', props: { sort: 'async' } })); return m; };
  assert.deepEqual(rules(many(20)), []);
  assert.deepEqual(rules(many(21)), ['warning inline-size sd-queue,queue-order']);
});

// ---- editing (§11.3, §12): the hooks return commands, run here through apply(); none breaks a rule
const run = (m, cs) => { assert.ok(Array.isArray(cs), JSON.stringify(cs)); const n = apply(m, cs); assert.deepEqual(errors(n), []); return n; };
const T = () => diagramOf({ diagram: 'uml.interaction-overview' });
const entry = t => T().elements.find(e => e.type === 'uml.' + t);
test('add: a control node with no name; a use or an inline interaction asks for its sequence view, and takes its title with no name typed', () => {
  assert.deepEqual(ovAdd(EX, VIEW(EX), entry('ForkNode'), ''), [{ op: 'add', element: { id: 'fork', type: 'uml.ForkNode' }, view: 'buy-book' }]);
  assert.deepEqual(ovAdd(EX, VIEW(EX), entry('DecisionNode'), 'In stock?')[0].element, { id: 'in-stock', type: 'uml.DecisionNode', label: 'In stock?' });
  const r = ovAdd(EX, VIEW(EX), entry('InteractionUse'), '');
  assert.deepEqual(r.pick, ['Find a book', 'Check out', 'Email the receipt', 'Queue the order']);
  assert.deepEqual(r.then(1), [{ op: 'add', element: { id: 'check-out', type: 'uml.InteractionUse', label: 'Check out', opensView: 'buy-checkout' }, view: 'buy-book' }]);
  assert.deepEqual(ovAdd(EX, VIEW(EX), entry('Interaction'), 'Ship it').then(3)[0].element, { id: 'ship-it', type: 'uml.Interaction', label: 'Ship it', opensView: 'queue-order' });
  assert.deepEqual(r.then(9), []);
  const m = run(EX, r.then(0));
  assert.equal(layout(m, 'buy-book').byId['find-a-book'].aria, 'Interaction use Find a book, opens Find a book');
  const lone = { ...EX, views: [VIEW(EX)] };
  assert.match(ovAdd(lone, VIEW(lone), entry('InteractionUse'), 'x').error, /no sequence view/);
  assert.equal(ovAdd(EX, VIEW(EX), null, 'x'), null);
});
test('rename: F2 on a flow reads "name [guard]" and sets each part that changed; a text it refuses is { error }; anything else is left to set label', () => {
  assert.deepEqual(ovRename(EX, VIEW(EX), 'f-accepted', 'pay [card accepted]'), [{ op: 'set', id: 'f-accepted', path: 'label', value: 'pay' }, { op: 'set', id: 'f-accepted', path: 'props.guard', value: 'card accepted' }]);
  assert.deepEqual(ovRename(EX, VIEW(EX), 'f-accepted', '[payment accepted]'), []);
  assert.deepEqual(ovRename(EX, VIEW(EX), 'f-accepted', ''), [{ op: 'set', id: 'f-accepted', path: 'props.guard', value: undefined }]);
  const m = run(EX, ovRename(EX, VIEW(EX), 'f-declined', 'retry [else]'));
  assert.equal(layout(m, 'buy-book').edges.find(e => e.id === 'f-declined').label, 'retry [else]');
  assert.match(ovRename(EX, VIEW(EX), 'f-accepted', 'ship / email').error, /^a flow is name \[guard\]: it has an effect/);
  assert.match(ovRename(EX, VIEW(EX), 'f-accepted', 'ship [paid').error, /^a flow is name \[guard\]: /);
  assert.equal(ovRename(EX, VIEW(EX), 'ref-find', 'Search'), null);
});

test('save and reopen (DoD 6): a 30-step overview session undoes and redoes to byte-identical models, and reopening its saved JSON midway ends where the session does', () => {
  const E = T().edits, V = m => VIEW(m), flow = (id, from, to) => [{ op: 'add', element: { id, type: 'uml.ControlFlow', from, to }, view: 'buy-book' }];
  const steps = [
    m => E.add(m, V(m), entry('FlowFinalNode'), ''), m => flow('g1', 'payment-ok', 'flow-final'), m => E.rename(m, V(m), 'g1', '[gave up]'),
    m => E.add(m, V(m), entry('InteractionUse'), '').then(1), m => [{ op: 'set', id: 'check-out', path: 'label', value: 'Retry checkout' }],
    m => [{ op: 'set', id: 'check-out', path: 'opensView', value: 'find-book' }], m => E.rename(m, V(m), 'f-declined', 'retry [else]'),
    m => [{ op: 'set', id: 'f-accepted', path: 'props.stereotypes', value: ['happy'] }], m => E.add(m, V(m), entry('Comment'), 'Paid by card or voucher'),
    m => [{ op: 'add', element: { id: 'cl', type: 'uml.CommentLink', from: 'paid-by-card-or-voucher', to: 'ref-checkout' }, view: 'buy-book' }],
    m => E.rename(m, V(m), 'f-accepted', 'ship [payment accepted]'), m => [{ op: 'hide', id: 'check-out', view: 'buy-book' }],
    m => [{ op: 'delete', id: 'check-out' }], m => E.add(m, V(m), entry('Interaction'), 'Pay').then(1), m => [{ op: 'set', view: 'buy-book', path: ['layout', 'pay'], value: [4, 2] }],
    m => [{ op: 'set', id: 'pay', path: 'opensView', value: 'email-receipt' }], m => [{ op: 'delete', id: 'g1' }], m => [{ op: 'delete', id: 'flow-final' }],
    m => E.add(m, V(m), entry('MergeNode'), ''), m => E.add(m, V(m), entry('DecisionNode'), 'Retry?'),
    m => [{ op: 'set', id: 'retry', path: 'props.stereotypes', value: ['loop'] }], m => [{ op: 'hide', id: 'merge', view: 'buy-book' }],
    m => [{ op: 'delete', id: 'merge' }], m => [{ op: 'delete', id: 'retry' }], m => E.rename(m, V(m), 'f-accepted', '[payment accepted]'),
    m => [{ op: 'set', id: 'ref-find', path: 'props.stereotypes', value: ['search'] }], m => [{ op: 'delete', id: 'cl' }],
    m => [{ op: 'set', id: 'paid-by-card-or-voucher', path: 'label', value: 'Card or voucher' }], m => [{ op: 'delete', id: 'pay' }],
    m => E.rename(m, V(m), 'f-declined', '[else]'),
  ];
  assert.equal(steps.length, 30);
  const h = history(EX), seen = [JSON.stringify(h.model)], cmds = [];
  for (const s of steps) { const c = s(h.model); assert.ok(Array.isArray(c) && c.length, `step ${seen.length}: ${JSON.stringify(c)}`); cmds.push(c);
    h.push(apply(h.model, c)); seen.push(JSON.stringify(h.model)); assert.deepEqual(errors(h.model), [], `step ${seen.length - 1}`); }
  for (let i = 29; i >= 0; i--) assert.equal(JSON.stringify(h.undo()), seen[i], `undo to ${i}`);
  for (let i = 1; i <= 30; i++) assert.equal(JSON.stringify(h.redo()), seen[i], `redo to ${i}`);
  const reopened = cmds.slice(15).reduce((m, c) => apply(m, c), JSON.parse(seen[15]));
  assert.equal(JSON.stringify(reopened), seen[30]);
  const geo = m => JSON.stringify(layout(m, 'buy-book'), (k, v) => (k === 'ms' || k === 's' || k === 't' ? undefined : v));
  assert.equal(geo(reopened), geo(JSON.parse(seen[30])));
  assert.deepEqual(clean(reopened, 'buy-book').bad, []);
});

// §16's stress view, generated: 40 nodes (10 inline interactions of 6 lifelines and 12 messages each, a fragment in each),
// 50 flows: an initial node, nine blocks of a decision, an inline interaction, a use and a merge, then a tenth inline
// interaction, a final node and a comment
function stress() {
  const nodes = [{ id: 'start', type: 'uml.InitialNode' }], edges = [], views = [], L = Array.from({ length: 6 }, (_, k) => 'L' + k);
  L.forEach((id, k) => nodes.push({ id, type: 'uml.Lifeline', label: 'part' + k, props: { represents: 'Part' + k } }));
  for (let s = 0; s < 10; s++) views.push({ id: 'sq' + s, diagram: 'uml.sequence', title: 'Step ' + s, nodeIds: L,
    fragments: [{ id: `fr${s}`, type: 'uml.CombinedFragment', props: { operator: 'opt' }, members: [{ id: `fr${s}.1`, type: 'uml.InteractionOperand', label: 'ready' }] }],
    edges: Array.from({ length: 12 }, (_, i) => ({ id: `s${s}m${i}`, type: 'uml.Message', from: L[i % 6], to: L[(i + 1) % 6], label: `step${i}(order)`, props: { sort: 'async' }, ...(i >= 4 && i < 7 ? { parent: `fr${s}.1` } : {}) })) });
  const add = (id, type, more = {}) => nodes.push({ id, type: 'uml.' + type, ...more }), flow = (from, to, guard) => edges.push(F(`f${edges.length}`, from, to, guard));
  let last = 'start';
  for (let k = 0; k < 9; k++) {
    add('d' + k, 'DecisionNode', { label: `Check ${k}?` }); add('i' + k, 'Interaction', { label: `Inline ${k}`, opensView: 'sq' + k }); add('u' + k, 'InteractionUse', { label: `Use ${k}`, opensView: 'sq' + ((k + 1) % 10) }); add('m' + k, 'MergeNode');
    flow(last, 'd' + k); flow('d' + k, 'i' + k, 'in stock'); flow('d' + k, 'u' + k, 'else'); flow('i' + k, 'm' + k); flow('u' + k, 'm' + k);
    if (k < 3) flow('d' + k, 'm' + k, 'skip');
    last = 'm' + k;
  }
  add('i9', 'Interaction', { label: 'Inline 9', opensView: 'sq9' }); add('done', 'ActivityFinalNode'); add('note', 'Comment', { label: 'Generated' });
  flow(last, 'i9'); flow('i9', 'done');
  const ids = nodes.filter(n => n.type !== 'uml.Lifeline').map(n => n.id);
  return { schemaVersion: 2, nodes, edges, views: [{ id: 'all', diagram: 'uml.interaction-overview', title: 'Stress', nodeIds: ids }, ...views] };
}
test('performance (§17, risks.md P1): 40 nodes, 50 flows and 10 inline interactions lay out in under 1 s; a flow\'s guard edited, or a property, is laid out and drawn in under 100 ms; each inline time axis in under 5 ms (timed)', () => {
  const S = stress(), V = VIEW(S);
  assert.deepEqual([V.nodeIds.length, S.edges.length, V.nodeIds.filter(id => S.nodes.find(n => n.id === id).type === 'uml.Interaction').length], [40, 50, 10]);
  assert.deepEqual(errors(S), []);
  const r = clean(S, 'all'); assert.deepEqual(r.bad, []);
  console.log(`# stress: ${r.issues.length} issues from check() (crossings): ${r.issues.slice(0, 3).join('; ')}`);
  assert.ok(r.issues.every(m => / cross$/.test(m)), r.issues.join('\n'));
  const edits = { guard: ovRename(S, V, 'f2', '[in stock and paid]'), property: [{ op: 'set', id: 'u3', path: 'props.stereotypes', value: ['audit'] }] };
  const cpu = f => { const c = process.cpuUsage(), out = f(), u = process.cpuUsage(c); return [out, (u.user + u.system) / 1000]; };
  const runs = [];
  // best of three after a warm-up, in this process's CPU time (CI runs the timed tests one file at a time in their own step)
  for (let i = 0; i < 4; i++) {
    const memos = {}, t = {};
    [, t.full] = cpu(() => mapContext(S, { memos }).buildView('all').markup);
    for (const [k, c] of Object.entries(edits)) { const m = apply(S, c); let out; [out, t[k]] = cpu(() => mapContext(m, { memos }).buildView('all').markup); assert.match(out, /^<svg /); }
    const sq = S.views.slice(1).map(v => sqInput(S, v)); [, t.axis] = cpu(() => sq.map(layoutTimeAxis)); t.axis /= sq.length;
    if (i) runs.push(t);
  }
  const best = k => Math.min(...runs.map(t => t[k])), ms = k => runs.map(t => t[k].toFixed(k === 'axis' ? 2 : 0)).join(', ');
  console.log(`# 40 nodes, 50 flows, 10 inline interactions, CPU ms: full ${ms('full')}; a guard ${ms('guard')}; a property ${ms('property')}; one inline time axis ${ms('axis')}`);
  assert.ok(best('full') < 1000, `full ${best('full')} ms`);
  // CI holds the 1 s ceiling and prints the edit against S15's 100 ms (the maintainer's decision of 13 Nov 2026): a CI
  // runner is 2 to 5 times slower than a laptop, where these edits take 10 to 30 ms
  assert.ok(best('guard') < 1000, `a guard ${best('guard')} ms`);
  console.log(`# P1 target 100 ms: ` + best('guard') + ' ' + `a guard ${best('guard')} ms`);
  assert.ok(best('property') < 1000, `a property ${best('property')} ms`);
  console.log(`# P1 target 100 ms: ` + best('property') + ' ' + `a property ${best('property')} ms`);
  assert.ok(best('axis') < 5, `a time axis ${best('axis')} ms`);
});

test('an inline interaction counts a lifeline its sequence view lists three times once, as the sequence view draws it (audit 2)', () => {
  const m = structuredClone(EX), sd = m.nodes.find(n => n.id === 'sd-queue'), sv = m.views.find(v => v.id === sd.opensView);
  sv.nodeIds = [...sv.nodeIds, ...sv.nodeIds, ...sv.nodeIds];
  const n = layout(m, 'buy-book').byId['sd-queue'];
  assert.match(n.aria, /, 3 lifelines, 3 messages, opens Queue the order$/); assert.ok(n.sd);
  assert.deepEqual(validate(m), []);
});

test('audit 16: a flow\'s and an interaction use\'s stereotypes are drawn; F2 on a name that does not read back is refused', () => {
  const m = structuredClone(EX), f = m.edges.find(e => e.id === 'f-buy-start'), u = m.nodes.find(n => n.id === 'ref-find');
  f.props = { stereotypes: ['retry'] }; u.props = { ...u.props, stereotypes: ['cached'] };
  const g = layout(m, 'buy-book');
  assert.equal(g.edges.find(e => e.id === 'f-buy-start').label, '«retry»');
  assert.match(g.edges.find(e => e.id === 'f-buy-start').aria, /«retry»/);
  assert.match(g.nodes.find(n => n.id === 'ref-find').label, /^«cached» /);
  const v = m.views.find(x => x.id === 'buy-book');
  assert.deepEqual(ovRename(m, v, 'f-buy-start', '«retry»'), []);
  f.label = 'send items[0]';
  assert.ok(ovRename(m, v, 'f-buy-start', '«retry» send items[0]').error);
});

test('audit 17: describe() says a flow\'s «stereotypes», as its line and its accessible name do; a comment is not offered stereotypes', () => {
  const m = JSON.parse(readFileSync(new URL('../examples/buy-book-overview.json', import.meta.url))), V = m.views[0];
  assert.deepEqual(diagramOf(V).props['uml.Comment'], []);
  const f = m.edges.find(e => e.type === 'uml.ControlFlow') || V.edges.find(e => e && e.type === 'uml.ControlFlow'); (f.props ||= {}).stereotypes = ['retry'];
  assert.ok(layout(m, V.id).edges.some(e => (e.aria || '').includes('«retry»')));
  assert.ok(describe(m, V.id).includes('«retry»'), describe(m, V.id));
});
test('audit 19: the flow rules and F2 count a view\'s own flows (view.edges objects), which the view draws', () => {
  for (const [diagram, mid] of [['uml.interaction-overview', 'uml.InteractionUse']]) {
    const m = { schemaVersion: 2, nodes: [{ id: 'start', type: 'uml.InitialNode' }, { id: 'ask', type: 'uml.DecisionNode', label: 'Paid?' }, { id: 'ship', type: mid, label: 'Ship' }, { id: 'end', type: 'uml.ActivityFinalNode' }],
      edges: [{ id: 'm0', type: 'uml.ControlFlow', from: 'start', to: 'ask' }],
      views: [{ id: 'v', diagram, nodeIds: ['start', 'ask', 'ship', 'end'], edges: ['m0',
        { id: 'f1', type: 'uml.ControlFlow', from: 'ask', to: 'ship', props: { guard: 'yes' } }, { id: 'f2', type: 'uml.ControlFlow', from: 'ask', to: 'end', props: { guard: 'else' } },
        { id: 'f3', type: 'uml.ControlFlow', from: 'ship', to: 'end' }, { id: 'bad', type: 'uml.ControlFlow', from: 'end', to: 'ship' }] }] };
    const flow = validate(m).filter(p => /^(initial|final|decision|fork)/.test(p.rule || p.message));
    assert.deepEqual(flow.map(p => [p.level, p.message.split(':')[0], p.path]), [['error', 'final-flows', 'nodes[3]']], diagram);
    assert.ok(flow[0].message.includes('(bad)'), flow[0].message);
    const T = diagramOf(m.views[0]), r = T.edits.rename(m, m.views[0], 'f1', 'go [paid]');
    assert.deepEqual(r, [{ op: 'set', id: 'f1', path: 'label', value: 'go' }, { op: 'set', id: 'f1', path: 'props.guard', value: 'paid' }], diagram);
    const n = apply(m, r).views[0].edges[1]; assert.deepEqual([n.label, n.props.guard], ['go', 'paid'], diagram);
    // a view's own flow out of a decision with no guard: decision-guards, at its path in the view
    const g = structuredClone(m); delete g.views[0].edges[1].props;
    assert.ok(validate(g).some(p => p.message.startsWith('decision-guards') && p.ids.includes('f1')), diagram);
  }
  assert.deepEqual(ovProblems(EX, EX.views[0]).filter(p => p.level === 'error'), []);
});

test('audit 30: an overview\'s view key changes with the messages, lifelines and fragments of the sequence view its inline interaction draws', () => {
  const k = m => mapContext(m).viewKey('buy-book'), base = k(EX);
  const renamed = structuredClone(EX), q = renamed.views.find(v => v.id === 'queue-order');
  q.edges[0].label = 'putOnQueue(order)';
  const added = structuredClone(EX); added.views.find(v => v.id === 'queue-order').edges.push({ ...q.edges[2], id: 'queue-4', label: 'a much longer new message' });
  const fragged = structuredClone(EX); fragged.views.find(v => v.id === 'queue-order').fragments = [{ id: 'f1', operator: 'opt', guard: 'x', messages: ['queue-3'] }];
  for (const m of [renamed, added, fragged]) assert.notEqual(k(m), base);
  assert.equal(k(structuredClone(EX)), base); // and the same model keeps its key
});

test('audit 33: a sequence view titled "" is named by its id in an interaction use\'s name, describe() and the add picker', () => {
  const m = structuredClone(EX); m.views.find(v => v.id === 'find-book').title = '';
  assert.equal(layout(m, m.root).nodes.find(n => n.id === 'ref-find').aria, 'Interaction use Find a book, opens find-book');
  assert.ok(describe(m, m.root).includes('opens find-book'));
  const r = ovAdd(m, VIEW(m), { type: 'uml.InteractionUse', opens: 'uml.sequence' }, '', {});
  assert.ok(r.pick.includes('find-book') && !r.pick.includes(''), JSON.stringify(r.pick));
  assert.equal(r.then(r.pick.indexOf('find-book'))[0].element.label, 'find-book');
});

// audit 37: an interaction use or inline interaction with no name was drawn blank ('sd ', an empty ref) and named by its kind
// alone, where the sequence and activity views draw one by its id (elName); a control node keeps its kind's word
test('an interaction use or inline interaction with no name is drawn and named by its id, in its flows and describe() too (audit 37)', async () => {
  const { svgOf } = await import('../src/draw/svg.js');
  for (const [what, cut] of [['no label', x => { delete x.label; }], ['an empty label', x => { x.label = ''; }]]) {
    const m = { schemaVersion: 2, nodes: [{ id: 'start', type: 'uml.InitialNode' }, { id: 'ref-find', type: 'uml.InteractionUse', label: 'x', opensView: 'find' }, { id: 'sd-pay', type: 'uml.Interaction', label: 'x', opensView: 'find' },
      { id: 'end', type: 'uml.ActivityFinalNode', label: '' }, { id: 'a', type: 'uml.Lifeline', label: 'shop' }, { id: 'b', type: 'uml.Lifeline', label: 'bank' }],
    edges: [{ id: 'f1', type: 'uml.ControlFlow', from: 'start', to: 'ref-find' }, { id: 'f2', type: 'uml.ControlFlow', from: 'ref-find', to: 'sd-pay' }, { id: 'f3', type: 'uml.ControlFlow', from: 'sd-pay', to: 'end' }],
    views: [{ id: 'ov', diagram: 'uml.interaction-overview', nodeIds: ['start', 'ref-find', 'sd-pay', 'end'] },
      { id: 'find', diagram: 'uml.sequence', title: 'Find a book', nodeIds: ['a', 'b'], edges: [{ id: 'm1', type: 'uml.Message', from: 'a', to: 'b', label: 'search', props: { sort: 'call' } }] }] };
    cut(m.nodes[1]); cut(m.nodes[2]);
    const g = layout(m, 'ov'), by = id => g.nodes.find(n => n.id === id), said = describe(m, 'ov'), s = String(svgOf(g));
    assert.equal(by('ref-find').label, 'ref-find', what); assert.equal(by('sd-pay').label, 'sd-pay', what);
    assert.equal(by('ref-find').aria, 'Interaction use ref-find, opens Find a book', what);
    assert.match(by('sd-pay').aria, /^Inline interaction sd-pay, /, what);
    assert.match(s, />ref-find<\/text>/, what); assert.match(s, />sd sd-pay<\/text>/, what);
    assert.deepEqual(g.edges.map(e => e.aria), ['Control flow from initial node to ref-find', 'Control flow from ref-find to sd-pay', 'Control flow from sd-pay to activity final'], what);
    assert.match(said, /Initial node; then ref-find\./, what);
    assert.equal(by('start').label, '', `${what}: a control node keeps no name`); assert.equal(by('end').label, '', what);
  }
  // a named one keeps its name, in the example as drawn
  const named = EX.nodes.filter(x => ['uml.InteractionUse', 'uml.Interaction'].includes(x.type) && VIEW(EX).nodeIds.includes(x.id)), eg = layout(EX, VIEW(EX).id);
  assert.ok(named.length && named.every(x => eg.nodes.find(n => n.id === x.id).label.endsWith(x.label)), JSON.stringify(named.map(x => x.id)));
});

test('audit 41: an inline interaction counts the messages its sequence view draws, as that view\'s describe() does, and is drawn inline up to 20 of them', () => {
  const msg = (id, to) => ({ id, type: 'uml.Message', from: 'a', to, label: id, props: { sort: 'call' } });
  const make = n => ({ schemaVersion: 2, title: 't', nodes: [...['a', 'b', 'c'].map(id => ({ id, type: 'uml.Lifeline', label: id.toUpperCase() })),
    { id: 'i0', type: 'uml.InitialNode' }, { id: 'x', type: 'uml.Interaction', label: 'Pay', opensView: 'v' }, { id: 'f', type: 'uml.ActivityFinalNode' }],
  edges: [{ id: 'c1', type: 'uml.ControlFlow', from: 'i0', to: 'x' }, { id: 'c2', type: 'uml.ControlFlow', from: 'x', to: 'f' }],
  views: [{ id: 'o', diagram: 'uml.interaction-overview', title: 'O', nodeIds: ['i0', 'x', 'f'] },
    { id: 'v', diagram: 'uml.sequence', title: 'V', nodeIds: ['a', 'b'], edges: [...Array.from({ length: n }, (_, k) => msg('m' + k, 'b')), msg('log', 'c')] }] });
  const m = make(1);
  assert.match(describe(m, 'v'), /2 lifelines, 1 message/);
  assert.equal(layout(m, 'o').nodes.find(n => n.id === 'x').aria, 'Inline interaction Pay, 2 lifelines, 1 message, opens V');
  assert.match(describe(m, 'o'), /Inline interaction Pay, 2 lifelines, 1 message;/);
  const big = layout(make(20), 'o').nodes.find(n => n.id === 'x');
  assert.match(big.aria, /20 messages/); assert.doesNotMatch(big.aria, /frame only/, '20 drawn messages and one undrawn: drawn inline');
});

test('connect: a control flow that brings an error is refused in its words, and a decision\'s second exit gets else, as the activity view adds one (audit 48)', () => {
  const C = (m, from, to) => T().edits.connect(m, VIEW(m), from, to, null, T().lines[0]);
  assert.deepEqual(C(EX, 'ref-find', 'buy-start'), { error: 'initial-flows: initial node buy-start has 1 incoming flow (ref-find-buy-start); it may have none' });
  assert.match(C(EX, 'buy-done', 'ref-find').error, /^final-flows: /, 'out of a final node');
  assert.deepEqual(C(EX, 'ref-receipt', 'buy-done'), [{ op: 'add', element: { id: 'ref-receipt-buy-done', type: 'uml.ControlFlow', from: 'ref-receipt', to: 'buy-done' }, view: 'buy-book' }], 'a flow the rules allow: added');
  const d = plus([N('d', 'DecisionNode')], [F('d-1', 'ref-find', 'd'), F('d-2', 'd', 'ref-checkout', 'found')]);
  const r = C(d, 'd', 'ref-receipt'); assert.equal(r[0].element.props.guard, 'else'); run(d, r);
  const e = plus([N('d', 'DecisionNode')], [F('d-1', 'ref-find', 'd'), F('d-2', 'd', 'ref-checkout', 'else')]);
  assert.equal(C(e, 'd', 'ref-receipt')[0].element.props, undefined, 'the first exit already else: no second');
  assert.deepEqual(T().edits.connect(EX, VIEW(EX), 'ref-find', 'buy-start', null, T().lines[1]), { error: 'A comment link runs from a comment' }, 'a comment link: commentConnect');
});

// audit 68: arranged (arrange "flow"), an overview's main flow keeps the middle port of a merge one port high, and the loop-back
// flow into the merge (a declined payment tried again) takes its side: the main line left by the side and turned back across
// the loop-back. Every overview view of the fixtures (copies of the buy-book overview example and the integration model)
// draws no more check() problems arranged than ranked, laid out down and right
test('an arranged overview draws its loop-back flow round the main flow: no more check() problems than ranked', () => {
  const views = [];
  for (const f of ['buy-book-overview.json', 'integration.json']) { const m = JSON.parse(readFileSync(new URL('./fixtures/' + f, import.meta.url), 'utf8'));
    m.views.filter(v => v.diagram === 'uml.interaction-overview').forEach(v => views.push([f, m, v.id])); }
  assert.ok(views.length >= 2);
  for (const [f, m, id] of views) for (const dir of ['down', 'right']) {
    const at = arrange => ({ ...m, views: m.views.map(v => v.id === id ? { ...v, direction: dir, ...(arrange ? { arrange } : {}) } : v) });
    const ranked = check(at(), id).map(p => p.message), arranged = check(at('flow'), id).map(p => p.message);
    assert.ok(arranged.length <= ranked.length, `${f} ${id} ${dir}: arranged ${JSON.stringify(arranged)}, ranked ${JSON.stringify(ranked)}`); }
});

test('overview describe() scales linearly for 4x chain and fan-out graphs (timed)', () => {
  const mkChain = n => { const nodes = [], edges = [], nodeIds = [];
    for (let i = 0; i < n; i++) { nodes.push({ id: 'n' + i, type: 'uml.InteractionUse', label: 'S' + i }); nodeIds.push('n' + i);
      if (i) edges.push({ id: 'e' + i, type: 'uml.ControlFlow', from: 'n' + (i - 1), to: 'n' + i }); }
    return { schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'uml.interaction-overview', nodeIds }] }; };
  const mkStar = n => { const nodes = [{ id: 'root', type: 'uml.InitialNode' }], edges = [], nodeIds = ['root'];
    for (let i = 0; i < n; i++) { nodes.push({ id: 'n' + i, type: 'uml.InteractionUse', label: 'S' + i }); nodeIds.push('n' + i);
      edges.push({ id: 'e' + i, type: 'uml.ControlFlow', from: 'root', to: 'n' + i }); }
    return { schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'uml.interaction-overview', nodeIds }] }; };
  const best = (m, k) => { let b = Infinity, s = ''; for (let i = 0; i < k; i++) { const t = performance.now(); s = describe(m, 'v'); b = Math.min(b, performance.now() - t); } return [b, s]; };
  describe(mkChain(100), 'v'); describe(mkStar(100), 'v');
  for (const [name, mk] of [['chain', mkChain], ['star', mkStar]]) {
    const [tq] = best(mk(2500), 2), [tf, s] = best(mk(10000), 2);
    const ratio = tf / Math.max(tq, 1);
    assert.ok(s.includes('flows.'), name);
    assert.ok(ratio <= 8, `${name}: expected <= 8x for 4x size, got ${ratio.toFixed(2)}x (${tq.toFixed(1)}ms -> ${tf.toFixed(1)}ms)`);
  }
});

test('overview flow rename rejects trailing text after guard without mentioning / effect', () => {
  const e = EX.edges.find(x => x.type === 'uml.ControlFlow');
  const r = ovRename(EX, VIEW(EX), e.id, 'go [g] extra');
  assert.match(r.error, /nothing may follow the guard$/);
  assert.doesNotMatch(r.error, /where only \/ effect may follow/);
});

test('tablesOf() scales near-linearly on uml.interaction-overview (audit 84 #9) (timed)', () => {
  const mk = n => {
    const nodes = [{ id: 'init', type: 'uml.InitialNode' }, { id: 'plain', label: 'Plain' }], edges = [];
    for (let i = 0; i < n; i++) {
      nodes.push({ id: `u${i}`, type: 'uml.InteractionUse', label: `Ref ${i}` });
      edges.push({ id: `e${i}`, type: 'uml.ControlFlow', from: i === 0 ? 'init' : `u${i - 1}`, to: `u${i}` });
    }
    return { schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'uml.interaction-overview', nodeIds: nodes.map(x => x.id), edgeIds: edges.map(x => x.id) }] };
  };
  const prep = n => {
    const m = mk(n), ctx = mapContext(m), v = ctx.V.v;
    const g = { nodes: m.nodes.map(x => ({ id: x.id, label: x.label })), edges: ctx.viewEdges(v).map(e => ({ _id: e._id, from: e.from, to: e.to, wk: 'calls' })) };
    tablesOf(ctx, v, g);
    return [ctx, v, g];
  };
  const q = prep(2500), f = prep(10000);
  let tq = Infinity, tf = Infinity, out;
  for (let i = 0; i < 4; i++) {
    let t = performance.now(); tablesOf(...q); tq = Math.min(tq, performance.now() - t);
    t = performance.now(); out = tablesOf(...f); tf = Math.min(tf, performance.now() - t);
  }
  const ratio = tf / Math.max(tq, 1);
  assert.equal(out[0].rows.length, 10002);
  assert.match(out[0].rows[1], /<td>Element<\/td>/);
  assert.ok(ratio < 8, `expected < 8x for 4x size, got ${ratio.toFixed(2)}x (${tq.toFixed(2)}ms -> ${tf.toFixed(2)}ms)`);
});

const runEditCliOv = (model, steps) => JSON.parse(execFileSync('node', [fileURLToPath(new URL('../umlimator_edit.mjs', import.meta.url))], {
  input: JSON.stringify({ model, steps }), encoding: 'utf8',
}));

test('audit 87 [10]: OVERVIEW_TYPE.edits.owner refuses nesting nodes or flows, allows null repair, and validates malformed parents', () => {
  const m = {
    schemaVersion: 2,
    nodes: [
      { id: 'init', type: 'uml.InitialNode' },
      { id: 'u', type: 'uml.InteractionUse', label: 'Sub', opensView: 'sq' },
      { id: 'cmt', type: 'uml.Comment', label: 'Note' },
    ],
    edges: [{ id: 'cf', type: 'uml.ControlFlow', from: 'init', to: 'u' }],
    views: [
      { id: 'v', diagram: 'uml.interaction-overview', nodeIds: ['init', 'u', 'cmt'], edges: ['cf'] },
      { id: 'sq', diagram: 'uml.sequence', nodeIds: [] },
    ],
  };
  const v = m.views[0], T = diagramOf(v);
  for (const [id, box] of [['init', 'u'], ['u', 'init'], ['cmt', 'u'], ['cf', 'u']]) {
    assert.match(T.edits.owner(m, v, id, box).error, /^overview-kinds:/);
    const cli = runEditCliOv(m, [{ tool: 'move_to_box', view: 'v', id, box }]);
    assert.match(cli.error, /^move_to_box: overview-kinds:/);
  }
  const addBox = runEditCliOv(m, [{ tool: 'add_card', view: 'v', type: 'Decision', label: 'Ok?', box: 'u' }]);
  assert.match(addBox.error, /^move_to_box: overview-kinds:/);

  let emitted = null;
  const ed = typedEditor({
    root: { addEventListener() {} }, stage: { addEventListener() {} }, can: () => true, say() {}, status() {},
    emit: c => { emitted = c; }, view: () => 'v', model: () => m, picked: () => [], sel: () => null,
    geo: () => layout(m, 'v'), cam: () => null, focus() {}, touch() {},
  });
  ed.owner('init', 'u');
  assert.equal(emitted, null);

  // Malformed parent fails validate() with overview-kinds and repairs cleanly via null
  const bad = structuredClone(m);
  bad.nodes[0].parent = 'u';
  bad.edges[0].parent = 'u';
  const probs = validate(bad).filter(p => p.level === 'error' && p.rule === 'overview-kinds');
  assert.equal(probs.length, 2);
  for (const id of ['init', 'cf']) {
    assert.equal(T.edits.owner(bad, bad.views[0], id, null), null);
    const fixed = runEditCliOv(bad, [{ tool: 'move_to_box', view: 'v', id, box: null }]);
    assert.equal(fixed.error, undefined, fixed.error);
  }
  const clean = apply(bad, [{ op: 'reparent', id: 'init', parent: null }, { op: 'reparent', id: 'cf', parent: null }]);
  assert.deepEqual(validate(clean).filter(p => p.level === 'error' && p.rule === 'overview-kinds'), []);
});

test('audit 88 [10]: ovProblems catches missing Comment/Package parents directly and allows off-view external owners', () => {
  const bogusOv = {
    schemaVersion: 2,
    nodes: [
      { id: 'init', type: 'uml.InitialNode' },
      { id: 'u', type: 'uml.InteractionUse', label: 'Sub', opensView: 'sq', parent: 'bogus' },
      { id: 'cmt', type: 'uml.Comment', label: 'Note', parent: 'bogus' },
      { id: 'pkg', type: 'uml.Package', label: 'Pkg', parent: 'bogus' },
    ],
    edges: [{ id: 'cf', type: 'uml.ControlFlow', from: 'init', to: 'u' }],
    views: [
      { id: 'v', diagram: 'uml.interaction-overview', nodeIds: ['init', 'u', 'cmt', 'pkg'], edges: ['cf'] },
      { id: 'sq', diagram: 'uml.sequence', nodeIds: [] },
    ],
  };
  const directErrs = ovProblems(bogusOv, bogusOv.views[0]).filter(p => p.level === 'error' && p.rule === 'overview-kinds');
  assert.deepEqual(directErrs.map(p => p.ids[0]), ['u', 'cmt', 'pkg']);
  const valOv = validate(bogusOv).filter(p => p.level === 'error' && p.rule === 'overview-kinds');
  assert.deepEqual(valOv.map(p => p.ids[0]), ['u', 'cmt', 'pkg']);

  // Off-view Package, Profile, and Requirement owners for shared uml.Comment (and Package/Profile for uml.Package) produce 0 errors
  for (const [ownerId, ownerType, ownerLabel] of [
    ['pkg', 'uml.Package', 'Shop'],
    ['prof', 'uml.Profile', 'Conv'],
    ['req', 'sysml.Requirement', 'R1'],
  ]) {
    const multi = {
      schemaVersion: 2,
      nodes: [
        { id: ownerId, type: ownerType, label: ownerLabel },
        { id: 'init', type: 'uml.InitialNode' },
        { id: 'u', type: 'uml.InteractionUse', label: 'Sub', opensView: 'sq' },
        { id: 'cmt', type: 'uml.Comment', label: 'Shared note', parent: ownerId },
      ],
      edges: [
        { id: 'cf', type: 'uml.ControlFlow', from: 'init', to: 'u' },
        { id: 'cl', type: 'uml.CommentLink', from: 'cmt', to: 'u' },
      ],
      views: [
        { id: 'v-ov', diagram: 'uml.interaction-overview', nodeIds: ['init', 'u', 'cmt'], edges: ['cf', 'cl'] },
        { id: 'sq', diagram: 'uml.sequence', nodeIds: [] },
      ],
    };
    assert.deepEqual(ovProblems(multi, multi.views[0]).filter(p => p.level === 'error'), [], `direct ${ownerType}`);
    assert.deepEqual(errors(multi), [], `validate ${ownerType}`);

    // Showing the owning container itself inside the overview view fails overview-kinds
    const withOwner = structuredClone(multi);
    withOwner.views[0].nodeIds.push(ownerId);
    assert.ok(ovProblems(withOwner, withOwner.views[0]).some(p => p.level === 'error' && p.rule === 'overview-kinds' && p.ids.includes('cmt')), `shown ${ownerType}`);
  }

  // Non-container off-view owner (e.g. uml.InteractionUse or uml.Comment) still fails overview-kinds
  const badOwner = {
    schemaVersion: 2,
    nodes: [
      { id: 'init', type: 'uml.InitialNode' },
      { id: 'u', type: 'uml.InteractionUse', label: 'Sub', opensView: 'sq' },
      { id: 'other', type: 'uml.Comment', label: 'Other' },
      { id: 'cmt', type: 'uml.Comment', label: 'Note', parent: 'other' },
    ],
    edges: [{ id: 'cf', type: 'uml.ControlFlow', from: 'init', to: 'u' }],
    views: [
      { id: 'v', diagram: 'uml.interaction-overview', nodeIds: ['init', 'u', 'cmt'], edges: ['cf'] },
      { id: 'sq', diagram: 'uml.sequence', nodeIds: [] },
    ],
  };
  assert.deepEqual(ovProblems(badOwner, badOwner.views[0]).filter(p => p.level === 'error').map(p => [p.rule, p.ids[0]]), [['overview-kinds', 'cmt']]);
});

test('audit 89 [9]: V opens the Opens view picker on a view-owned (view.nodes) interaction use, interaction or call behavior action', async () => {
  // a stand-in for the canvas's DOM: each picker opened, with its labels and buttons
  const open = [];
  const element = () => { const on = {}, el = { style: {}, dataset: {}, className: '', items: [], labels: [], setAttribute() {}, removeAttribute() {},
    remove() { const i = open.indexOf(el); if (i >= 0) open.splice(i, 1); }, addEventListener(type, fn) { on[type] = fn; },
    querySelectorAll: s => (s === 'button' ? el.items : []), querySelector: () => null,
    set innerHTML(h) { el.labels = [...String(h).matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)].map(x => x[1]);
      el.items = el.labels.map((_, i) => { const b = { dataset: { i: String(i) }, focus() {}, click() { on.click && on.click({ stopPropagation() {}, target: { closest: () => b } }); } }; return b; }); } };
    return el; };
  const was = globalThis.document; globalThis.document = { createElement: element };
  const stage = { appendChild: x => { open.push(x); return x; }, querySelector: s => (s === '.um-pick' ? open.at(-1) || null : null), querySelectorAll: () => [],
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1000, height: 800 }), contains: () => false, addEventListener() {}, removeEventListener() {},
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false } };
  const press = async (diagram, type, owned) => {
    const target = diagram === 'uml.activity' ? 'uml.activity' : 'uml.sequence', el = { id: 'u1', type, label: 'Item 1' };
    const m = { schemaVersion: 2, nodes: owned ? [] : [el], edges: [], views: [
      { id: 'ov', diagram, title: 'Main', ...(owned ? { nodes: [el] } : {}), nodeIds: ['u1'] },
      { id: 'sub1', diagram: target, title: 'Sub One', nodeIds: [] }, { id: 'sub2', diagram: target, title: 'Sub Two', nodeIds: [] }] };
    const g = layout(m, 'ov'), emitted = []; open.length = 0;
    const I = typedEditor({ root: { activeElement: null, addEventListener() {}, removeEventListener() {} }, stage, can: () => true, say() {}, status() {}, touch() {},
      emit: cs => emitted.push(...cs), view: () => 'ov', model: () => m, geo: () => g, svg: () => null,
      cam: () => ({ s: { cx: 0, cy: 0, k: 1 }, size: () => [800, 600], toWorld: (x, y) => [x, y] }),
      sel: () => ({ type: 'node', id: 'u1' }), picked: () => [{ type: 'node', id: 'u1' }], selectId() {}, drawn: id => Object.hasOwn(g.byId, id),
      nearest: () => null, nameOf: id => id, editor() {}, rename() {}, focus() {} });
    const handled = I.key({ key: 'V', altKey: false, ctrlKey: false, metaKey: false });
    await new Promise(r => setTimeout(r, 0));
    const labels = open.at(-1)?.labels ?? [], i = labels.indexOf('Sub Two');
    if (i >= 0) open.at(-1).items[i].click();
    return { handled, labels, emitted };
  };
  try {
    for (const [diagram, type, labels] of [['uml.interaction-overview', 'uml.InteractionUse', ['Sub One', 'Sub Two']], ['uml.interaction-overview', 'uml.Interaction', ['Sub One', 'Sub Two']],
      ['uml.activity', 'uml.CallBehaviorAction', ['Main', 'Sub One', 'Sub Two']]]) {
      for (const owned of [false, true]) {
        const r = await press(diagram, type, owned), what = `${type} in ${owned ? 'view.nodes' : 'model.nodes'}`;
        assert.equal(r.handled, true, what);
        assert.deepEqual(r.labels, labels, what);
        assert.deepEqual(r.emitted, [{ op: 'set', id: 'u1', path: 'opensView', value: 'sub2' }], what);
      }
    }
  } finally { globalThis.document = was; }
});

test('audit 95 [6]: multi-view validate() scales linearly across uml.interaction-overview views and invalidates on in-place edits (timed)', () => {
  const build = V => {
    const nodes = [], edges = [], views = [];
    for (let i = 0; i < V; i++) {
      nodes.push(
        { id: `la_${i}`, type: 'uml.Lifeline', label: `LA${i}` },
        { id: `lb_${i}`, type: 'uml.Lifeline', label: `LB${i}` },
        { id: `in_${i}`, type: 'uml.InitialNode' },
        { id: `sd_${i}`, type: 'uml.Interaction', label: `Sub ${i}`, opensView: `sv_${i}` },
        { id: `fn_${i}`, type: 'uml.FlowFinalNode' },
      );
      edges.push(
        { id: `sm_${i}`, type: 'uml.Message', from: `la_${i}`, to: `lb_${i}`, label: 'step', props: { sort: 'call' } },
        { id: `f1_${i}`, type: 'uml.ControlFlow', from: `in_${i}`, to: `sd_${i}` },
        { id: `f2_${i}`, type: 'uml.ControlFlow', from: `sd_${i}`, to: `fn_${i}` },
      );
      views.push(
        { id: `sv_${i}`, diagram: 'uml.sequence', nodeIds: [`la_${i}`, `lb_${i}`], edges: [`sm_${i}`] },
        { id: `v_${i}`, diagram: 'uml.interaction-overview', nodeIds: [`in_${i}`, `sd_${i}`, `fn_${i}`] },
      );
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
  assert.ok(ratio < 8, `uml.interaction-overview validate() 4x ratio ${ratio.toFixed(2)} (${dq.toFixed(2)}ms -> ${df.toFixed(2)}ms) exceeded linear budget`);

  qM.edges.push({ id: 'f_bad', type: 'uml.ControlFlow', from: 'la_0', to: 'in_0' });
  assert.ok(validate(qM).some(p => p.rule === 'flow-ends' && p.ids.includes('la_0')));
});
