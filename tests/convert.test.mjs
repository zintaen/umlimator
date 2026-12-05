// The helpers (work package 3.7, notes/stage-3.md §7), in Node on the sources: example 11 with { f1: 'f1-paid' } gives
// example 12 except for ids; a numbered view (tests/fixtures/integration.json's api, the rider shop's, one with no edges list) and a trace give views
// that validate with no error; no derived id contains "->"; a second run replaces the view; the reports.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validate } from '../src/map/validate.js';
import { otlpSpans } from '../src/map/insight.js';
import { messageNumbers, interactionProblems } from '../src/uml/interaction.js';
import '../src/uml/sequence.js';
import '../src/uml/communication.js'; // empty until 3.5 (#187) merges; then validate() below runs its message-link rule too
import { sequenceFromView, communicationFromView, sequenceFromSpans } from '../src/uml/convert.js';

const read = p => JSON.parse(readFileSync(new URL(p, import.meta.url)));
const EX11 = read('../examples/checkout-sequence.json'), EX12 = read('../examples/checkout-communication.json');
const errors = m => validate(m).filter(p => p.level === 'error');
const view = (m, id) => m.views.find(v => v.id === id);
// every id an element of the model has
const allIds = m => [...m.nodes, ...m.edges, ...m.views.flatMap(v => [v, ...(v.nodes || []), ...(v.edges || []).filter(e => typeof e === 'object')])].map(x => x.id).filter(id => id != null);

test('example 11 with { f1: "f1-paid" } gives example 12, except for ids', () => {
  const before = structuredClone(EX11), { model, report } = communicationFromView(EX11, 'checkout-sequence', { operands: { f1: 'f1-paid' }, view: 'checkout-communication' });
  assert.deepEqual(EX11, before, 'the model passed in is not changed');
  assert.deepEqual(report, [{ id: 'f3', status: 'skipped', message: 'interaction use f3 is left out' }]);
  // ids: a message by its place (example 12's cm<n>), a connector by its ends (example 12 names a self connector <a>-self)
  const P = 'checkout-communication.', name = new Map(EX12.edges.map(e => [e.type === 'uml.Message' ? `${P}m${e.id.slice(2)}` : `${P}${e.from}-${e.to}`, e.id]));
  const back = x => name.get(x) ?? x, un = e => ({ ...e, id: back(e.id), ...(e.props && e.props.replyTo ? { props: { ...e.props, replyTo: back(e.props.replyTo) } } : {}) });
  assert.equal(name.size, EX12.edges.length);
  assert.deepEqual(model.edges.map(un), EX12.edges);
  assert.deepEqual(model.nodes, EX12.nodes);
  assert.deepEqual(model.views[0], EX11.views[0], 'the sequence view stays, the communication view comes after it');
  assert.deepEqual(model.views.slice(1).map(v => ({ ...v, edges: v.edges.map(back) })), EX12.views);
  // model.md row 12, structurally (the type itself is 3.5's): no error, every message on a connector joining its ends,
  // the shared rules clean, and §6.3's numbers
  assert.deepEqual(errors(model), []);
  const v = model.views[1], byId = new Map(model.edges.map(e => [e.id, e])), listed = v.edges.map(id => byId.get(id));
  const links = listed.filter(e => e.type === 'uml.Connector'), msgs = listed.filter(e => e.type === 'uml.Message');
  assert.equal(listed.findIndex(e => e.type === 'uml.Message'), links.length, 'connectors first, then messages');
  msgs.forEach(m => assert.ok(links.some(c => (c.from === m.from && c.to === m.to) || (c.from === m.to && c.to === m.from)), `${m.id} has a connector`));
  assert.deepEqual(interactionProblems(model, v), []);
  assert.deepEqual([...messageNumbers(model, v).values()], ['1', '1.1', '1.1.1', '1.1.2', '1.1.2.1', '1.1.3', '1.1.4', '1.1.5', '1.2']);
  assert.ok(allIds(model).every(id => !id.includes('->')));
});

test('a sequence view: the first operand by default, another by options.operands, par and a missing operand reported', () => {
  const dflt = communicationFromView(EX11, 'checkout-sequence', { view: 'checkout-sequence' }).model;
  assert.deepEqual(dflt, communicationFromView(EX11, 'checkout-sequence', { operands: { f1: 'f1-paid' }, view: 'checkout-sequence' }).model);
  const { model, report } = communicationFromView(EX11, 'checkout-sequence', { operands: { f1: 'f1-declined' } }), v = view(model, 'checkout-sequence.communication');
  assert.equal(model.views.length, 2, 'a new id: the view comes last');
  assert.equal(v.title, 'Checkout: else');
  assert.deepEqual(v.edges.filter(id => /\.m\d+$/.test(id)).map(id => model.edges.find(e => e.id === id).label), ['checkout()', 'place(order)', 'validate(order)', 'charge(total)', 'declined', 'result', 'confirmation page']);
  assert.deepEqual(report, []);
  assert.deepEqual(errors(model), []);
  assert.deepEqual(communicationFromView(EX11, 'checkout-sequence', { operands: { f1: 'nope' } }).report[0],
    { id: 'f1', status: 'approximated', message: 'alt f1 has no operand "nope": its first is taken' });
  const par = structuredClone(EX11); par.views[0].fragments[0].props.operator = 'par';
  const p = communicationFromView(par, 'checkout-sequence');
  assert.deepEqual(p.report.map(r => [r.id, r.status]), [['f1', 'approximated'], ['f3', 'skipped']]);
  assert.equal(view(p.model, 'checkout-sequence.communication').edges.filter(id => /\.m\d+$/.test(id)).length, 10, "par: both operands' messages, one after another");
});

test("the numbered view in tests/fixtures/integration.json's rider shop gives a sequence view and a communication view that validate with no error", () => {
  const bk = read('./fixtures/integration.json'), before = structuredClone(bk);
  const s = sequenceFromView(bk, 'api'), v = view(s.model, 'api.sequence');
  assert.deepEqual(bk, before);
  assert.deepEqual(errors(s.model), []);
  assert.deepEqual(s.report, []);
  assert.deepEqual([v.diagram, v.parent, v.nodeIds[0], v.edges[0]], ['uml.sequence', 'overview', 'api.sequence.shoppers',
    { id: 'api.sequence.m1', type: 'uml.Message', from: 'api.sequence.shoppers', to: 'api.sequence.api', label: 'checks out', props: { sort: 'call' } }]);
  assert.equal(v.edges.length, 5, "the view's lines, in their order");
  const c = communicationFromView(bk, 'api'), cv = view(c.model, 'api.communication');
  assert.deepEqual(errors(c.model), []);
  assert.equal(cv.edges[0], 'api.communication.shoppers-api', 'a connector by its cards');
  [s.model, c.model].forEach(m => assert.ok(allIds(m).every(id => !id.includes('->'))));
});

test('a numbered view with no edges list: the order the core numbers in; a step that is not that number is reported', () => {
  const m = { nodes: [{ id: 'a', label: 'Web' }, { id: 'b' }, { id: 'c' }, { id: 'x' }],
    edges: [{ from: 'a', to: 'b', label: 'asks' }, { from: 'b', to: 'c', step: '2a' }, { from: 'a', to: 'x' }, { from: 'c', to: 'b', step: 3 }],
    views: [{ id: 'v', render: 'sequence', nodeIds: ['a', 'b', 'c'] }] };
  const { model, report } = sequenceFromView(m, 'v', { view: 'seq' }), v = view(model, 'seq');
  assert.deepEqual(errors(model), []);
  assert.deepEqual(v.nodeIds, ['seq.a', 'seq.b', 'seq.c']);
  assert.equal(model.nodes.find(n => n.id === 'seq.a').label, 'Web');
  assert.deepEqual(v.edges.map(e => [e.id, e.from, e.to]), [['seq.m1', 'seq.a', 'seq.b'], ['seq.m2', 'seq.b', 'seq.c'], ['seq.m3', 'seq.c', 'seq.b']]);
  assert.deepEqual(report.map(r => [r.id, r.status]), [['seq.m2', 'approximated']]);
  assert.ok(allIds(model).every(id => !id.includes('->')));
});

test('a trace goes through its numbered view; overlapping calls are said in the caption', () => {
  const fx = read('./fixtures/integration.json'), spans = otlpSpans(read('./fixtures/traces/ride-end.json')), match = read('./fixtures/traces/match.json');
  const { model } = sequenceFromSpans(fx, spans, { view: 'ride-end', match }), v = view(model, 'ride-end');
  assert.deepEqual(errors(model), []);
  assert.equal(v.diagram, 'uml.sequence');
  assert.equal(v.edges.length, 8);
  assert.ok(allIds(model).every(id => !id.includes('->')));
  const m = { nodes: [{ id: 'web' }, { id: 'api' }, { id: 'db' }], views: [{ id: 'v', nodeIds: ['web', 'api', 'db'] }] };
  const S = [{ id: '1', service: 'web', start: 0, end: 100 }, { id: '2', parent: '1', service: 'api', start: 5, end: 50 },
    { id: '3', parent: '2', service: 'db', start: 10, end: 20 }, { id: '4', parent: '1', service: 'db', start: 30, end: 60 }];
  const t = view(sequenceFromSpans(m, S).model, 'trace');
  assert.equal(sequenceFromSpans(m, S).model.schemaVersion, 2); // m has no schemaVersion: the helper upgrades it
  assert.ok(t.caption.endsWith('2 calls overlapped in the trace and are drawn one after another.'), t.caption); // 2 and 4
  assert.ok(!view(sequenceFromSpans(m, S.slice(0, 3)).model, 'trace').caption.includes('overlapped'), 'a call inside another: no overlap');
});

// audit 65: the overlap count tested every pair of calls and walked up the parents for each, so a deep chain of nested calls
// across two services (every pair overlaps and is related) took n³: 1,200 spans 29 s. Timed by growth against a quarter
test('overlapping calls are counted in near-linear time on deep, wide and looping traces, and as a pairwise count would (audit 65) (timed)', () => {
  const m = { nodes: [{ id: 'A' }, { id: 'B' }, { id: 'C' }], views: [{ id: 'v', nodeIds: ['A', 'B', 'C'] }] };
  const said = S => { const r = /(\d+) calls overlapped/.exec(view(sequenceFromSpans(m, S).model, 'trace').caption || ''); return r ? +r[1] : 0; };
  const shapes = {
    deep: n => Array.from({ length: n }, (_, i) => ({ id: String(i), ...(i ? { parent: String(i - 1) } : {}), service: 'AB'[i % 2], start: i, end: 2 * n - i })),
    // a deep chain under one span, the chain's calls overlapping a call outside it, and parents in a loop
    side: n => [...Array.from({ length: n }, (_, i) => ({ id: String(i), parent: String(i ? i - 1 : n - 1), service: 'AB'[i % 2], start: i, end: 2 * n - i })),
      { id: 'x', service: 'C', start: 0, end: 1 }, { id: 'y', parent: 'x', service: 'A', start: n, end: n + 1 }],
    wide: n => [{ id: 'r', service: 'A', start: 0, end: 2 * n }, ...Array.from({ length: n }, (_, i) => ({ id: String(i), parent: 'r', service: 'BC'[i % 2], start: i, end: i + n }))],
  };
  for (const [name, make] of Object.entries(shapes)) {
    const time = n => { const S = make(n), t = performance.now(); said(S); return performance.now() - t; };
    const q = time(300), ms = time(1200); // cubic was 0.1 s and 25 s here, about 70x a quarter
    assert.ok(ms < 250 || (ms < 3000 && ms / Math.max(q, 1) < 8), `${name}: ${Math.round(ms)} ms, a quarter ${Math.round(q)} ms`);
  }
  assert.equal(said(shapes.deep(50)), 0, 'a chain of calls each inside the one before: none overlaps');
  assert.equal(said(shapes.side(50)), 51, 'every call of the looping chain overlaps y, which is no relative of theirs, and y overlaps them');
  assert.equal(said(shapes.wide(50)), 50, 'siblings overlap each other');
  // as the pairwise count reads them: a span with no relative overlapping, a parent that comes after its child, a loop of two
  const S = [{ id: '1', service: 'A', start: 0, end: 100 }, { id: '2', parent: '1', service: 'B', start: 5, end: 50 }, { id: '3', parent: '1', service: 'C', start: 40, end: 60 },
    { id: '4', parent: '5', service: 'A', start: 45, end: 47 }, { id: '5', parent: '4', service: 'B', start: 46, end: 48 }, { id: '6', parent: '2', service: 'A', start: 200, end: 300 }];
  assert.equal(said(S), 4); // 2 and 3 overlap; 4 and 5 are each above the other, both overlap 2 and 3; 6 overlaps none
});

test('running a helper again with the same options.view replaces that view and the lifelines only it listed', () => {
  const m = { nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }], edges: [{ id: 'e1', from: 'a', to: 'b' }, { id: 'e2', from: 'b', to: 'c' }],
    views: [{ id: 'one', render: 'sequence', nodeIds: ['a', 'b'] }, { id: 'two', render: 'sequence', nodeIds: ['b', 'c'] }] };
  const once = communicationFromView(m, 'one', { view: 'out' }).model;
  assert.deepEqual(communicationFromView(once, 'one', { view: 'out' }).model, once, 'the same again: the same model');
  const other = communicationFromView(once, 'two', { view: 'out' }).model;
  assert.deepEqual(other.nodes.map(n => n.id), ['a', 'b', 'c', 'out.b', 'out.c']);
  assert.deepEqual(other.edges.map(e => e.id), ['e1', 'e2', 'out.b-c', 'out.m1']);
  assert.deepEqual(errors(other), []);
  assert.throws(() => sequenceFromView(m, 'nope'), /no view "nope"/);
  assert.throws(() => sequenceFromView(EX11, 'checkout-sequence'), /not a numbered view/);
});

test('derived ids stay unique: cards with "-", a card m<n>, cards "a->b" and "a-b"; guards of untaken alts and inherited keys', () => {
  const nv = (ids, lines) => ({ nodes: ids.map(id => ({ id })), edges: lines.map(([from, to]) => ({ from, to })), views: [{ id: 'v', render: 'sequence', nodeIds: ids }] });
  const unique = m => { const ids = allIds(m); assert.equal(new Set(ids).size, ids.length, ids.join(' ')); assert.deepEqual(errors(m).filter(p => !p.message.startsWith('id "a->b"')), []); }; // the source's own card
  [nv(['a-b', 'c', 'a', 'b-c'], [['a-b', 'c'], ['a', 'b-c']]), nv(['m1', 'b'], [['m1', 'b']]), nv(['a->b', 'a-b'], [['a->b', 'a-b']])]
    .forEach(m => { unique(sequenceFromView(m, 'v', { view: 's' }).model); unique(communicationFromView(m, 'v', { view: 's' }).model); });
  const ex = structuredClone(EX11), cv = ex.views[0], msg = cv.edges.find(e => e.parent === 'f1-declined');
  cv.fragments.push({ id: 'f4', type: 'uml.CombinedFragment', parent: 'f1-declined', props: { operator: 'alt' },
    members: [{ id: 'retry', type: 'uml.InteractionOperand', label: 'retry' }, { id: 'give-up', type: 'uml.InteractionOperand', label: 'give up' }] });
  cv.edges.push({ ...msg, id: 'm99', parent: 'retry', props: { sort: 'call' } });
  assert.equal(view(communicationFromView(ex, 'checkout-sequence', { operands: { f1: 'f1-paid' } }).model, 'checkout-sequence.communication').title, 'Checkout: payment accepted');
  const proto = structuredClone(EX11); proto.views[0].fragments.find(f => f.id === 'f1').id = '__proto__';
  assert.deepEqual(communicationFromView(proto, 'checkout-sequence').report.filter(r => r.id === '__proto__'), []);
});

test('audit 21: sequenceFromSpans() reads hostile spans and options as sequenceFromTrace() does: no throw, match a table by name', () => {
  const bad = () => JSON.parse('{"toString":1}');
  const m = { schemaVersion: 2, nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], edges: [], views: [{ id: 'v', nodeIds: ['a', 'b'] }] };
  const spans = [{ id: '1', service: 'svc', start: 0, end: 10 }, { id: bad(), parent: '1', service: 'b', start: 1, end: 3 }, { id: '3', parent: '1', service: 'b', start: 2, end: 4, name: bad() }];
  const r = sequenceFromSpans(m, spans, { match: { svc: 'a', toString: 'a' }, view: bad() }), v = r.model.views.find(x => x.id === 'trace');
  assert.ok(v && v.edges.length === 2, JSON.stringify(v && v.edges));
});

test('audit 24: communicationFromView takes a sequence view\'s own lifelines along: the model\'s when the source stays, the new view\'s when it takes its place', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'A', type: 'uml.Lifeline', label: 'shop' }], edges: [],
    views: [{ id: 'v', diagram: 'uml.sequence', nodeIds: ['A', 'B'], nodes: [{ id: 'B', type: 'uml.Lifeline', label: 'bank' }], edges: [{ id: 'm1', type: 'uml.Message', from: 'A', to: 'B', label: 'pay', props: { sort: 'call' } }] }] };
  const a = communicationFromView(m, 'v').model;
  assert.deepEqual(validate(a).filter(p => p.level !== 'info'), []);
  assert.ok(a.nodes.some(n => n.id === 'B') && !a.views[0].nodes, 'B is the model\'s, both views list it');
  const b = communicationFromView(m, 'v', { view: 'v' }).model;
  assert.deepEqual(validate(b).filter(p => p.level !== 'info'), []);
  assert.deepEqual([b.nodes.map(n => n.id), b.views[0].nodes.map(n => n.id)], [['A'], ['B']]);
});

test('audit 25: sequenceFromSpans() into a view it made before takes the lifelines only that view listed with it, as cmd_trace does', () => {
  const m = { schemaVersion: 2, root: 'root', nodes: [{ id: 'web', kind: 'frontend', label: 'web' }, { id: 'api', kind: 'service', label: 'api' }, { id: 'db', kind: 'database', label: 'db' }], edges: [], views: [{ id: 'root', nodeIds: ['web', 'api', 'db'] }] };
  const S = [{ id: '1', service: 'web', start: 0, end: 100 }, { id: '2', parent: '1', service: 'api', start: 10, end: 90 }, { id: '3', parent: '2', service: 'db', start: 20, end: 30 }];
  const one = sequenceFromSpans(m, S).model, two = sequenceFromSpans(one, S.slice(0, 2)).model;
  const lifelines = x => x.nodes.filter(n => n.type === 'uml.Lifeline').map(n => n.id).sort();
  assert.ok(lifelines(one).length === 3, JSON.stringify(lifelines(one)));
  assert.deepEqual(lifelines(two), [...view(two, 'trace').nodeIds].filter(id => lifelines(one).includes(id)).sort(), 'no lifeline left that no view lists');
  const listed = new Set(two.views.flatMap(v => v.nodeIds || [])), msgs = new Set(two.views.flatMap(v => (v.edges || []).map(e => (typeof e === 'string' ? e : e.id))));
  assert.deepEqual(two.nodes.filter(n => n.type === 'uml.Lifeline' && !listed.has(n.id)), []);
  assert.deepEqual(two.edges.filter(e => ['uml.Message', 'uml.Connector'].includes(e.type) && !msgs.has(e.id)), []);
  assert.deepEqual(errors(two), []);
  // a lifeline another view lists stays
  const kept = structuredClone(one); kept.views.push({ id: 'other', diagram: 'uml.sequence', nodeIds: lifelines(one) });
  assert.deepEqual(lifelines(sequenceFromSpans(kept, S.slice(0, 2)).model), lifelines(one));
});

test('audit 93 [7]: communicationFromView and sequenceFromView produce arrow-free derived ids for lifelines starting with ">"', () => {
  // 1. uml.sequence views with target lifelines starting with '>' / '>>' / '>>>' and trailing '-' on sender
  for (const [from, to, wantEdge] of [
    ['a', '>b', 'v1.communication.a-b'],
    ['a', '>>b', 'v1.communication.a-b'],
    ['a', '>>>b', 'v1.communication.a-b'],
    ['a-', '>b', 'v1.communication.a--b'],
    ['>a', '>b', 'v1.communication.>a-b'],
    ['>b', '>b', 'v1.communication.>b-b'],
  ]) {
    const m = {
      schemaVersion: 2,
      nodes: [
        { id: from, type: 'uml.Lifeline', label: 'A' },
        ...(from === to ? [] : [{ id: to, type: 'uml.Lifeline', label: 'B' }]),
      ],
      edges: [{ id: 'm1', type: 'uml.Message', from, to, label: 'go', props: { sort: 'call' } }],
      views: [{ id: 'v1', diagram: 'uml.sequence', nodeIds: from === to ? [from] : [from, to], edges: ['m1'] }],
    };
    assert.deepEqual(errors(m), [], `${from} -> ${to} input valid`);
    const conv = communicationFromView(m, 'v1');
    assert.ok(allIds(conv.model).every(id => !id.includes('->')), JSON.stringify(allIds(conv.model)));
    assert.deepEqual(errors(conv.model), []);
    assert.ok(conv.model.edges.some(e => e.type === 'uml.Connector' && e.id === wantEdge), JSON.stringify(conv.model.edges));
  }

  // Self-message on '>b' must also sanitize '->' between '>b' and '>b'
  {
    const mSelf = {
      schemaVersion: 2,
      nodes: [{ id: '>b', type: 'uml.Lifeline', label: 'B' }],
      edges: [{ id: 'm1', type: 'uml.Message', from: '>b', to: '>b', label: 'loop', props: { sort: 'call' } }],
      views: [{ id: 'v1', diagram: 'uml.sequence', nodeIds: ['>b'], edges: ['m1'] }],
    };
    const convSelf = communicationFromView(mSelf, 'v1');
    assert.ok(allIds(convSelf.model).every(id => !id.includes('->')));
    assert.deepEqual(errors(convSelf.model), []);
  }

  // 2. View-owned lifeline '>b' replaced in-place with options.view = 'v1' and collision with existing 'v1.a-b'
  {
    const mOwn = {
      schemaVersion: 2,
      nodes: [{ id: 'a', type: 'uml.Lifeline', label: 'A' }],
      edges: [],
      views: [{
        id: 'v1',
        diagram: 'uml.sequence',
        nodeIds: ['a', '>b'],
        nodes: [{ id: '>b', type: 'uml.Lifeline', label: 'B' }],
        edges: [{ id: 'm1', type: 'uml.Message', from: 'a', to: '>b', label: 'go', props: { sort: 'call' } }],
      }],
    };
    const convOwn = communicationFromView(mOwn, 'v1', { view: 'v1' });
    assert.ok(allIds(convOwn.model).every(id => !id.includes('->')));
    assert.deepEqual(errors(convOwn.model), []);
    assert.equal(convOwn.model.edges.find(e => e.type === 'uml.Connector').id, 'v1.a-b');

    const mClash = structuredClone(mOwn);
    mClash.views[0].nodeIds.push('v1.a-b');
    mClash.views[0].nodes.push({ id: 'v1.a-b', type: 'uml.Lifeline', label: 'C' });
    const convClash = communicationFromView(mClash, 'v1', { view: 'v1' });
    assert.ok(allIds(convClash.model).every(id => !id.includes('->')));
    assert.deepEqual(errors(convClash.model), []);
    assert.equal(convClash.model.edges.find(e => e.type === 'uml.Connector').id, 'v1.a-b~2');
  }

  // 3. Numbered views (schemaVersion 1 and 2) with '>' / '->>' / '-->' targets
  for (const [ver, from, to] of [
    [undefined, 'a', '>b'],
    [2, 'a', '>b'],
    [2, 'a-', '>b'],
    [undefined, 'a', '->>b'],
    [undefined, 'a', '-->b'],
  ]) {
    const mNum = {
      ...(ver ? { schemaVersion: ver } : {}),
      nodes: [{ id: from, label: 'A' }, { id: to, label: 'B' }],
      edges: [{ id: 'e1', from, to, label: 'go' }],
      views: [{ id: 'v1', render: 'sequence', nodeIds: [from, to], edges: ['e1'] }],
    };
    const seqOut = sequenceFromView(mNum, 'v1');
    const commOut = communicationFromView(mNum, 'v1');
    const derived = m => [...m.nodes.filter(n => n.type === 'uml.Lifeline'), ...m.edges.filter(e => ['uml.Message', 'uml.Connector'].includes(e.type))].map(x => x.id);
    for (const out of [seqOut, commOut]) {
      assert.ok(derived(out.model).every(id => !id.includes('->')), JSON.stringify(derived(out.model)));
      assert.deepEqual(errors(out.model).filter(p => p.path !== 'nodes[1].id'), []);
      if (!to.includes('->')) assert.deepEqual(errors(out.model), []);
    }
  }
});

test('audit 94 [6]: sequenceFromView, communicationFromView, and sequenceFromSpans avoid overwriting existing elements and emit unique IDs', () => {
  // 1. sequenceFromView(): preserves unrelated cards, model edges, inline view elements, and same-view cards with target prefix
  const mSeq = {
    schemaVersion: 2,
    nodes: [
      { id: 'c1', label: 'Web' },
      { id: 'c2', label: 'DB' },
      { id: 'seq.c1', kind: 'service', label: 'ImportantServiceCard' },
      { id: 'seq.c1~2', kind: 'service', label: 'AlsoTaken' },
    ],
    edges: [
      { id: 'e1', from: 'c1', to: 'c2', label: 'query' },
      { id: 'seq.m1', from: 'c1', to: 'seq.c1', label: 'ImportantEdge' },
      { id: 'seq.m1~2', type: 'uml.Dependency', from: 'c1', to: 'c2', label: 'dep' },
    ],
    views: [
      { id: 'arch', nodeIds: ['c1', 'c2', 'seq.c1', 'seq.c1~2'], edges: ['e1', 'seq.m1', 'seq.m1~2'] },
      { id: 'v', render: 'sequence', nodeIds: ['c1', 'c2'], edges: ['e1'] },
    ],
  };
  const s1 = sequenceFromView(mSeq, 'v', { view: 'seq' }).model;
  assert.deepEqual(errors(s1), []);
  assert.deepEqual(s1.nodes.find(n => n.id === 'seq.c1'), { id: 'seq.c1', kind: 'service', label: 'ImportantServiceCard' });
  assert.deepEqual(s1.nodes.find(n => n.id === 'seq.c1~2'), { id: 'seq.c1~2', kind: 'service', label: 'AlsoTaken' });
  assert.deepEqual(s1.edges.find(e => e.id === 'seq.m1'), { id: 'seq.m1', from: 'c1', to: 'seq.c1', label: 'ImportantEdge' });
  assert.deepEqual(view(s1, 'seq').nodeIds, ['seq.c1~3', 'seq.c2']);
  assert.deepEqual(view(s1, 'seq').edges.map(e => [e.id, e.from, e.to]), [['seq.m1~3', 'seq.c1~3', 'seq.c2']]);

  // Existing typed view holding inline seq.c1 / seq.m1 must remain untouched and valid
  const mOtherTyped = {
    schemaVersion: 2,
    nodes: [{ id: 'c1', label: 'Web' }, { id: 'c2', label: 'DB' }],
    edges: [{ id: 'e1', from: 'c1', to: 'c2', label: 'query' }],
    views: [
      { id: 'v', render: 'sequence', nodeIds: ['c1', 'c2'], edges: ['e1'] },
      {
        id: 'other',
        diagram: 'uml.sequence',
        nodeIds: ['seq.c1'],
        nodes: [{ id: 'seq.c1', type: 'uml.Lifeline', label: 'OtherLifeline' }],
        edges: [{ id: 'seq.m1', type: 'uml.Message', from: 'seq.c1', to: 'seq.c1', label: 'otherMsg', props: { sort: 'call' } }],
      },
    ],
  };
  const sOther = sequenceFromView(mOtherTyped, 'v', { view: 'seq' }).model;
  assert.deepEqual(errors(sOther), []);
  assert.deepEqual(view(sOther, 'seq').nodeIds, ['seq.c1~2', 'seq.c2']);
  assert.equal(view(sOther, 'seq').edges[0].id, 'seq.m1~2');
  assert.equal(view(sOther, 'other').nodes[0].label, 'OtherLifeline');

  // Same-view card named 'seq.c1' before 'c1' must not be overwritten
  const mOrder = {
    schemaVersion: 2,
    nodes: [{ id: 'seq.c1', label: 'CardSeqC1' }, { id: 'c1', label: 'Web' }],
    edges: [{ id: 'e1', from: 'seq.c1', to: 'c1', label: 'go' }],
    views: [{ id: 'v', render: 'sequence', nodeIds: ['seq.c1', 'c1'], edges: ['e1'] }],
  };
  const sOrder = sequenceFromView(mOrder, 'v', { view: 'seq' }).model;
  assert.deepEqual(errors(sOrder), []);
  assert.deepEqual(sOrder.nodes.find(n => n.id === 'seq.c1'), { id: 'seq.c1', label: 'CardSeqC1' });
  assert.deepEqual(view(sOrder, 'seq').nodeIds, ['seq.seq.c1', 'seq.c1~2']);

  // Replacing source view in place ({ view: 'v' }) when model already has 'v.c1' / 'v.m1'
  const mSelfTarget = {
    schemaVersion: 2,
    nodes: [{ id: 'c1', label: 'Web' }, { id: 'c2', label: 'DB' }, { id: 'v.c1', kind: 'service', label: 'KeepMe' }],
    edges: [{ id: 'e1', from: 'c1', to: 'c2', label: 'go' }, { id: 'v.m1', from: 'c1', to: 'v.c1', label: 'KeepEdge' }],
    views: [
      { id: 'arch', nodeIds: ['c1', 'c2', 'v.c1'], edges: ['v.m1'] },
      { id: 'v', render: 'sequence', nodeIds: ['c1', 'c2'], edges: ['e1'] },
    ],
  };
  const sSelf = sequenceFromView(mSelfTarget, 'v', { view: 'v' }).model;
  assert.deepEqual(errors(sSelf), []);
  assert.deepEqual(sSelf.nodes.find(n => n.id === 'v.c1'), { id: 'v.c1', kind: 'service', label: 'KeepMe' });
  assert.deepEqual(sSelf.edges.find(e => e.id === 'v.m1'), { id: 'v.m1', from: 'c1', to: 'v.c1', label: 'KeepEdge' });
  assert.deepEqual(view(sSelf, 'v').nodeIds, ['v.c1~2', 'v.c2']);
  assert.equal(view(sSelf, 'v').edges[0].id, 'v.m1~2');

  // 2. communicationFromView(): preserves colliding edges, fragments, and nodes (from uml.sequence and from numbered views)
  const mComm = {
    schemaVersion: 2,
    nodes: [{ id: 'a', type: 'uml.Lifeline', label: 'A' }, { id: 'b', type: 'uml.Lifeline', label: 'B' }],
    edges: [
      { id: 'm1', type: 'uml.Message', from: 'a', to: 'b', label: 'go', props: { sort: 'call' } },
      { id: 'm2', type: 'uml.Message', from: 'b', to: 'a', label: 'ok', props: { sort: 'reply', replyTo: 'm1' } },
      { id: 'comm.a-b', from: 'a', to: 'b', label: 'ExistingMapEdge' },
      { id: 'comm.m1', type: 'uml.Dependency', from: 'a', to: 'b', label: 'ExistingDep' },
    ],
    views: [
      {
        id: 's',
        diagram: 'uml.sequence',
        nodeIds: ['a', 'b'],
        fragments: [{ id: 'comm.m2', type: 'uml.CombinedFragment', props: { operator: 'opt' }, members: [{ id: 'op1', type: 'uml.InteractionOperand', label: 'x' }] }],
        edges: ['m1', 'm2'],
      },
      { id: 'mapv', nodeIds: ['a', 'b'], edges: ['comm.a-b', 'comm.m1'] },
    ],
  };
  const c1 = communicationFromView(mComm, 's', { view: 'comm' }).model;
  assert.deepEqual(errors(c1), []);
  assert.deepEqual(c1.edges.find(e => e.id === 'comm.a-b'), { id: 'comm.a-b', from: 'a', to: 'b', label: 'ExistingMapEdge' });
  assert.deepEqual(c1.edges.find(e => e.id === 'comm.m1'), { id: 'comm.m1', type: 'uml.Dependency', from: 'a', to: 'b', label: 'ExistingDep' });
  assert.deepEqual(view(c1, 'comm').edges, ['comm.a-b~2', 'comm.m1~2', 'comm.m2~2']);
  const c1Reply = c1.edges.find(e => e.id === 'comm.m2~2');
  assert.equal(c1Reply.props.replyTo, 'comm.m1~2', 'replyTo follows collision-avoided message ID');

  // communicationFromView() on a numbered view keeps report IDs aligned with collision-avoided edge IDs
  const mCommNum = {
    schemaVersion: 2,
    nodes: [
      { id: 'a', label: 'A' },
      { id: 'b', label: 'B' },
      { id: 'comm.a', kind: 'service', label: 'KeepCard' },
    ],
    edges: [
      { id: 'e1', from: 'a', to: 'b', label: 'go', step: '9' },
      { id: 'comm.m1', from: 'a', to: 'comm.a', label: 'KeepLine' },
      { id: 'comm.a~2-b', from: 'a', to: 'b', label: 'KeepConn' },
    ],
    views: [
      { id: 'arch', nodeIds: ['a', 'b', 'comm.a'], edges: ['comm.m1', 'comm.a~2-b'] },
      { id: 'nv', render: 'sequence', nodeIds: ['a', 'b'], edges: ['e1'] },
    ],
  };
  const cNum = communicationFromView(mCommNum, 'nv', { view: 'comm' });
  assert.deepEqual(errors(cNum.model), []);
  assert.deepEqual(cNum.model.nodes.find(n => n.id === 'comm.a'), { id: 'comm.a', kind: 'service', label: 'KeepCard' });
  assert.deepEqual(cNum.model.edges.find(e => e.id === 'comm.m1'), { id: 'comm.m1', from: 'a', to: 'comm.a', label: 'KeepLine' });
  assert.deepEqual(cNum.model.edges.find(e => e.id === 'comm.a~2-b'), { id: 'comm.a~2-b', from: 'a', to: 'b', label: 'KeepConn' });
  assert.deepEqual(view(cNum.model, 'comm').nodeIds, ['comm.a~2', 'comm.b']);
  assert.deepEqual(view(cNum.model, 'comm').edges, ['comm.a~2-b~2', 'comm.m1~2']);
  assert.equal(cNum.report[0].id, 'comm.m1~2', 'report id matches collision-avoided message edge');
  // Re-running replaces only comm's own lifelines and edges
  assert.deepEqual(communicationFromView(cNum.model, 'nv', { view: 'comm' }).model, cNum.model);

  // communicationFromView() replacing a uml.sequence view in place while another view shares an edge ID
  const mCommInPlace = {
    schemaVersion: 2,
    nodes: [{ id: 'a', type: 'uml.Lifeline', label: 'A' }],
    edges: [{ id: 'v.a-b', type: 'uml.Connector', from: 'a', to: 'a', label: 'OtherConn' }],
    views: [
      {
        id: 'v',
        diagram: 'uml.sequence',
        nodeIds: ['a', 'b'],
        nodes: [{ id: 'b', type: 'uml.Lifeline', label: 'B' }],
        edges: [{ id: 'm1', type: 'uml.Message', from: 'a', to: 'b', label: 'pay', props: { sort: 'call' } }],
      },
      { id: 'other', diagram: 'uml.communication', nodeIds: ['a'], edges: ['v.a-b'] },
    ],
  };
  const cInPlace = communicationFromView(mCommInPlace, 'v', { view: 'v' }).model;
  assert.deepEqual(errors(cInPlace), []);
  assert.equal(cInPlace.edges.find(e => e.id === 'v.a-b').label, 'OtherConn');
  assert.deepEqual(view(cInPlace, 'v').edges, ['v.a-b~2', 'v.m1']);

  // 3. sequenceFromSpans(): preserves unrelated cards, edges, and shared-prefix lifelines in other views
  const mSpans = {
    schemaVersion: 2,
    nodes: [
      { id: 's1', kind: 'service', label: 'Web' },
      { id: 's2', kind: 'database', label: 'Auth' },
      { id: 'tr.s1', kind: 'service', label: 'AlreadyHere' },
    ],
    edges: [{ id: 'tr.m1', from: 's1', to: 's2', label: 'alreadyHereEdge' }],
    views: [{ id: 'arch', nodeIds: ['s1', 's2', 'tr.s1'], edges: ['tr.m1'] }],
  };
  const spans = [
    { id: 'sp1', service: 's1', name: 'req', start: 0, end: 10 },
    { id: 'sp2', parent: 'sp1', service: 's2', name: 'auth', start: 1, end: 5 },
  ];
  const sp1 = sequenceFromSpans(mSpans, spans, { view: 'tr' }).model;
  assert.deepEqual(errors(sp1), []);
  assert.deepEqual(sp1.nodes.find(n => n.id === 'tr.s1'), { id: 'tr.s1', kind: 'service', label: 'AlreadyHere' });
  assert.deepEqual(sp1.edges.find(e => e.id === 'tr.m1'), { id: 'tr.m1', from: 's1', to: 's2', label: 'alreadyHereEdge' });
  assert.deepEqual(view(sp1, 'tr').nodeIds, ['tr.s1~2', 'tr.s2']);
  assert.equal(view(sp1, 'tr').edges[0].id, 'tr.m1~2');
  // Re-running sequenceFromSpans on the created trace view is idempotent
  assert.deepEqual(sequenceFromSpans(sp1, spans, { view: 'tr' }).model, sp1);

  // Another uml.sequence view already owns trace.s1 / trace.m1 before 'trace' exists
  const mSharedOther = {
    schemaVersion: 2,
    nodes: [
      { id: 's1', kind: 'service', label: 'Web' },
      { id: 's2', kind: 'database', label: 'Auth' },
      { id: 'trace.s1', type: 'uml.Lifeline', label: 'CustomWebLabel', props: { represents: 'WebController' } },
    ],
    edges: [{ id: 'trace.m1', type: 'uml.Message', from: 'trace.s1', to: 'trace.s1', label: 'otherMsg', props: { sort: 'call' } }],
    views: [
      { id: 'arch', nodeIds: ['s1', 's2'] },
      { id: 'other', diagram: 'uml.sequence', nodeIds: ['trace.s1'], edges: ['trace.m1'] },
    ],
  };
  const spShared = sequenceFromSpans(mSharedOther, spans).model;
  assert.deepEqual(errors(spShared), []);
  assert.deepEqual(spShared.nodes.find(n => n.id === 'trace.s1'), { id: 'trace.s1', type: 'uml.Lifeline', label: 'CustomWebLabel', props: { represents: 'WebController' } });
  assert.deepEqual(view(spShared, 'trace').nodeIds, ['trace.s1~2', 'trace.s2']);
  assert.equal(view(spShared, 'trace').edges[0].id, 'trace.m1~2');

  // If 'tr' previously held a uml.communication view (not uml.sequence), sequenceFromSpans preserves its lifelines/edges
  const mPrevComm = {
    schemaVersion: 2,
    nodes: [
      { id: 's1', kind: 'service', label: 'Web' },
      { id: 's2', kind: 'database', label: 'Auth' },
      { id: 'tr.s1', type: 'uml.Lifeline', label: 'OldCommLife' },
    ],
    edges: [{ id: 'tr.m1', type: 'uml.Message', from: 'tr.s1', to: 'tr.s1', label: 'oldCommMsg', props: { sort: 'call' } }],
    views: [
      { id: 'arch', nodeIds: ['s1', 's2'] },
      { id: 'tr', diagram: 'uml.communication', nodeIds: ['tr.s1'], edges: ['tr.m1'] },
    ],
  };
  const spPrevComm = sequenceFromSpans(mPrevComm, spans, { view: 'tr' }).model;
  assert.deepEqual(errors(spPrevComm), []);
  assert.equal(spPrevComm.nodes.find(n => n.id === 'tr.s1').label, 'OldCommLife');
  assert.deepEqual(view(spPrevComm, 'tr').nodeIds, ['tr.s1~2', 'tr.s2']);
  assert.equal(view(spPrevComm, 'tr').edges[0].id, 'tr.m1~2');

  // Shared edge in model.edges listed by another view stays untouched when replacing existing uml.sequence view
  const mSharedEdge = {
    schemaVersion: 2,
    nodes: [
      { id: 's1', kind: 'service', label: 'Web' },
      { id: 's2', kind: 'database', label: 'Auth' },
      { id: 'tr.s1', type: 'uml.Lifeline', label: 'Web' },
      { id: 'tr.s2', type: 'uml.Lifeline', label: 'Auth' },
    ],
    edges: [{ id: 'tr.m1', type: 'uml.Message', from: 'tr.s1', to: 'tr.s2', label: 'sharedMsg', props: { sort: 'call' } }],
    views: [
      { id: 'arch', nodeIds: ['s1', 's2'] },
      { id: 'tr', diagram: 'uml.sequence', nodeIds: ['tr.s1', 'tr.s2'], edges: ['tr.m1'] },
      { id: 'other', diagram: 'uml.sequence', nodeIds: ['tr.s1', 'tr.s2'], edges: ['tr.m1'] },
    ],
  };
  const spSharedEdge = sequenceFromSpans(mSharedEdge, spans, { view: 'tr' }).model;
  assert.deepEqual(errors(spSharedEdge), []);
  assert.equal(spSharedEdge.edges.find(e => e.id === 'tr.m1').label, 'sharedMsg');
  assert.deepEqual(view(spSharedEdge, 'tr').nodeIds, ['tr.s1', 'tr.s2']);
  assert.equal(view(spSharedEdge, 'tr').edges[0].id, 'tr.m1~2');

  // Replacing a uml.communication view from a numbered view while another uml.sequence view shares a lifeline avoids overwriting it
  const mCommShared = {
    schemaVersion: 2,
    nodes: [
      { id: 'a', label: 'A' },
      { id: 'b', label: 'B' },
      { id: 'comm.a', type: 'uml.Lifeline', label: 'SharedKeep' },
    ],
    edges: [{ id: 'e1', from: 'a', to: 'b', label: 'go' }],
    views: [
      { id: 'nv', render: 'sequence', nodeIds: ['a', 'b'], edges: ['e1'] },
      { id: 'comm', diagram: 'uml.communication', nodeIds: ['comm.a'], edges: [] },
      { id: 'other', diagram: 'uml.sequence', nodeIds: ['comm.a'], edges: [] },
    ],
  };
  const cShared = communicationFromView(mCommShared, 'nv', { view: 'comm' }).model;
  assert.deepEqual(errors(cShared), []);
  assert.equal(cShared.nodes.find(n => n.id === 'comm.a').label, 'SharedKeep');
  assert.deepEqual(view(cShared, 'comm').nodeIds, ['comm.a~2', 'comm.b']);

  // Collisions with member IDs, container IDs, rule IDs, timeline IDs, and schemaVersion 1 models
  const mExtraIds = {
    schemaVersion: 2,
    nodes: [
      { id: 'a', label: 'A', members: [{ id: 'out.a', type: 'uml.Property', label: 'p' }] },
      { id: 'b', label: 'B' },
    ],
    edges: [{ id: 'e1', from: 'a', to: 'b', label: 'go' }],
    rules: [{ id: 'out.a-b', title: 'R', from: { id: 'a' } }],
    views: [
      { id: 'nv', render: 'sequence', nodeIds: ['a', 'b'], edges: ['e1'], containers: [{ id: 'out.m1', label: 'Box', nodeIds: ['a'] }] },
      { id: 'tm', diagram: 'uml.timing', nodeIds: ['a'], timeline: { changes: [{ id: 'out.a~2', lifeline: 'a', at: 0, state: 'On' }] } },
    ],
  };
  const cExtra = communicationFromView(mExtraIds, 'nv', { view: 'out' }).model;
  assert.deepEqual(errors(cExtra).filter(p => p.path !== 'nodes[0].members[0].type' && !p.path.includes('timeline')), []);
  assert.deepEqual(view(cExtra, 'out').nodeIds, ['out.a~3', 'out.b']);
  assert.deepEqual(view(cExtra, 'out').edges, ['out.a~3-b', 'out.m1~2']);

  // Schema version 1 input upgrades cleanly without overwriting existing v1 cards/edges
  const mV1 = {
    nodes: [{ id: 'c1', label: 'Web' }, { id: 'c2', label: 'DB' }, { id: 'seq.c1', label: 'V1Card' }],
    edges: [{ id: 'e1', from: 'c1', to: 'c2', label: 'q' }, { id: 'seq.m1', from: 'c1', to: 'seq.c1', label: 'V1Edge' }],
    views: [{ id: 'arch', nodeIds: ['c1', 'c2', 'seq.c1'], edges: ['seq.m1'] }, { id: 'v', render: 'sequence', nodeIds: ['c1', 'c2'], edges: ['e1'] }],
  };
  const sV1 = sequenceFromView(mV1, 'v', { view: 'seq' }).model;
  assert.equal(sV1.schemaVersion, 2);
  assert.deepEqual(errors(sV1), []);
  assert.equal(sV1.nodes.find(n => n.id === 'seq.c1').label, 'V1Card');
  assert.equal(sV1.edges.find(e => e.id === 'seq.m1').label, 'V1Edge');
  assert.deepEqual(view(sV1, 'seq').nodeIds, ['seq.c1~2', 'seq.c2']);
  assert.equal(view(sV1, 'seq').edges[0].id, 'seq.m1~2');
});

test('audit 95 [4]: cvUsed preserves shared sequence lifelines on view replacement without overwrites or edge-ID collisions', () => {
  // 1. Replacing a uml.sequence view from communicationFromView preserves a surviving lifeline and edge shared with a sibling view, plus unrelated edges
  const mCommFromSeq = {
    schemaVersion: 2,
    nodes: [
      { id: 'c1', type: 'uml.Lifeline', label: 'KeepA' },
      { id: 'c2', type: 'uml.Lifeline', label: 'DropB' },
      { id: 's2', type: 'uml.Lifeline', label: 'LocalB' },
      { id: 'seq.c1', type: 'uml.Lifeline', label: 'ForeignCard' },
    ],
    edges: [
      { id: 'seq.m1', type: 'uml.Message', from: 'c1', to: 's2', label: 'ForeignEdge', props: { sort: 'call' } },
      { id: 'msg1', type: 'uml.Message', from: 'c1', to: 'c2', label: 'old', props: { sort: 'call' } },
    ],
    views: [
      { id: 'src', diagram: 'uml.sequence', nodeIds: ['c1', 'c2'], edges: ['msg1'] },
      { id: 'seq', diagram: 'uml.sequence', nodeIds: ['c1', 's2'], edges: ['seq.m1'] },
      { id: 'sib', diagram: 'uml.sequence', nodeIds: ['c1', 's2'], edges: ['seq.m1'] },
    ],
  };
  const r1 = communicationFromView(mCommFromSeq, 'src', { view: 'seq' }).model;
  assert.deepEqual(errors(r1), []);
  assert.equal(r1.nodes.find(n => n.id === 'seq.c1').label, 'ForeignCard');
  assert.equal(r1.edges.find(e => e.id === 'seq.m1').label, 'ForeignEdge');
  assert.equal(r1.nodes.find(n => n.id === 'c1').label, 'KeepA');
  assert.equal(view(r1, 'seq').edges.find(id => id.startsWith('seq.m1')), 'seq.m1~2');

  // 2. Replacing a uml.sequence view whose lifeline is shared with a sibling uml.communication view and has extra lifeline metadata must mint a fresh ID
  const mSeqRep = {
    schemaVersion: 2,
    nodes: [
      { id: 'n1', label: 'Client' },
      { id: 'n2', label: 'API' },
      { id: 'seq.n1', type: 'uml.Lifeline', label: 'Client', props: { represents: 'ClientSvc' } },
    ],
    edges: [{ id: 'e1', from: 'n1', to: 'n2', label: 'req' }],
    views: [
      { id: 'mapv', render: 'sequence', nodeIds: ['n1', 'n2'], edges: ['e1'] },
      { id: 'seq', diagram: 'uml.sequence', nodeIds: ['seq.n1'], edges: [] },
      { id: 'sibComm', diagram: 'uml.communication', nodeIds: ['seq.n1'], edges: [] },
    ],
  };
  const r2 = sequenceFromView(mSeqRep, 'mapv', { view: 'seq' }).model;
  assert.deepEqual(errors(r2), []);
  assert.equal(r2.nodes.find(n => n.id === 'seq.n1').props.represents, 'ClientSvc');
  assert.deepEqual(view(r2, 'seq').nodeIds, ['seq.n1~2', 'seq.n2']);

  // 3. Re-running sequenceFromView onto a sequence view whose lifelines already share with another sequence view reuses simple identical lifelines
  const mSeqReuse = {
    schemaVersion: 2,
    nodes: [
      { id: 'a', label: 'Alpha' },
      { id: 'b', label: 'Beta' },
      { id: 'seq.a', type: 'uml.Lifeline', label: 'Alpha' },
    ],
    edges: [{ id: 'e1', from: 'a', to: 'b', label: 'call' }],
    views: [
      { id: 'num', render: 'sequence', nodeIds: ['a', 'b'], edges: ['e1'] },
      { id: 'seq', diagram: 'uml.sequence', nodeIds: ['seq.a'], edges: [] },
      { id: 'sibSeq', diagram: 'uml.sequence', nodeIds: ['seq.a'], edges: [] },
    ],
  };
  const r3 = sequenceFromView(mSeqReuse, 'num', { view: 'seq' }).model;
  assert.deepEqual(errors(r3), []);
  assert.deepEqual(view(r3, 'seq').nodeIds, ['seq.a', 'seq.b']);

  // 4. sequenceFromSpans with shared lifeline across two sequence views + conflicting edge ID seq.m1 preserves existing seq.m1 and shared lifeline with extra props
  const spans = [
    { id: 'sp1', service: 's1', name: 'req', start: 0, end: 10 },
    { id: 'sp2', parent: 'sp1', service: 's2', name: 'auth', start: 1, end: 5 },
  ];
  const mSpansShared = {
    schemaVersion: 2,
    nodes: [
      { id: 's1', kind: 'service', label: 'Web' },
      { id: 's2', kind: 'database', label: 'Auth' },
      { id: 'tr.s1', type: 'uml.Lifeline', label: 'Web', props: { represents: 'WebPod' } },
      { id: 'tr.s2', type: 'uml.Lifeline', label: 'Auth' },
    ],
    edges: [{ id: 'tr.m1', type: 'uml.Message', from: 'tr.s1', to: 'tr.s2', label: 'keepEdge', props: { sort: 'call' } }],
    views: [
      { id: 'arch', nodeIds: ['s1', 's2'] },
      { id: 'tr', diagram: 'uml.sequence', nodeIds: ['tr.s1', 'tr.s2'], edges: ['tr.m1'] },
      { id: 'otherSeq', diagram: 'uml.sequence', nodeIds: ['tr.s1', 'tr.s2'], edges: ['tr.m1'] },
    ],
  };
  const r4 = sequenceFromSpans(mSpansShared, spans, { view: 'tr' }).model;
  assert.deepEqual(errors(r4), []);
  assert.equal(r4.nodes.find(n => n.id === 'tr.s1').props.represents, 'WebPod');
  assert.equal(r4.edges.find(e => e.id === 'tr.m1').label, 'keepEdge');
  assert.deepEqual(view(r4, 'tr').nodeIds, ['tr.s1~2', 'tr.s2']);
  assert.equal(view(r4, 'tr').edges[0].id, 'tr.m1~2');
});
