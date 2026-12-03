// critical(), whatIf() and sequenceFromTrace(), and validate() on lenses, owners and budgets (#94, #95, #96), with no browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { critical, whatIf, sequenceFromTrace, otlpSpans, validate, check, rules } from '../lib/umlimator.js';
// the integration fixture holds typed views since step 3 of the one-model plan: the full bundle validates them, as the page draws them
import { validate as validateAll } from '../lib/umlimator-all.js';

const read = p => JSON.parse(readFileSync(new URL(p, import.meta.url)));
const fx = read('./fixtures/integration.json');
const brief = refs => refs.map(r => (r.type === 'node' || r.type === 'container' ? r.id : r.ids.join('+')) + (r.distance != null ? '@' + r.distance : ''));

test('critical() finds the path with the highest total, by latency or cost, from a card, between two, or anywhere', () => {
  const slow = critical(fx, 'trips', { from: 'rider-app' });
  assert.deepEqual([brief(slow.refs), slow.total], [['rider-app', 'trip-api', 'lifecycle', 'fare', 'payments', 't1', 't4', 't5', 't11'], 585]);
  assert.deepEqual(critical(fx, 'trips', { from: 'rider-app', by: 'cost' }).total, 30);
  const dock = critical(fx, 'trips', { from: 'rider-app', to: 'stations' });
  assert.deepEqual([brief(dock.refs), dock.total], [['rider-app', 'trip-api', 'unlock', 'stations', 't1', 't2', 't3'], 535]);
  assert.equal(critical(fx, 'trips').total, 585, 'from and to left out: any card to any card');
  assert.deepEqual(critical(fx, 'trips', { from: 'payments' }), { refs: [], total: 0 }, 'a card no line leaves');
  assert.deepEqual(critical(fx, 'trips', { from: 'stations', to: 'rider-app' }), { refs: [], total: 0 }, 'against the lines');
  assert.deepEqual(critical(fx, 'trips', { from: 'ghost' }), { refs: [], total: 0 });
  assert.throws(() => critical(fx, 'nope'), /no view/);
});

test('critical() never comes back to a card, counts a line with no budget as 0, and takes the larger of two parallel lines', () => {
  const m = { nodes: ['a', 'b', 'c', 'd'].map(id => ({ id })), views: [{ id: 'v', nodeIds: ['a', 'b', 'c', 'd'] }],
    edges: [{ id: 'ab', from: 'a', to: 'b', latency: 10 }, { id: 'bc', from: 'b', to: 'c', latency: 5 }, { id: 'ca', from: 'c', to: 'a', latency: 100 },
      { id: 'bd', from: 'b', to: 'd' }, { id: 'cd', from: 'c', to: 'd', latency: 1 }, { id: 'cd2', from: 'c', to: 'd', latency: 7, cost: 2 }, { id: 'aa', from: 'a', to: 'a', latency: 999 }] };
  const r = critical(m, 'v', { from: 'a', to: 'd' });
  assert.deepEqual([brief(r.refs), r.total], [['a', 'b', 'c', 'd', 'ab', 'bc', 'cd2'], 22], 'the loop back to a and the line from a to itself are never taken');
  assert.deepEqual(brief(critical(m, 'v', { from: 'b' }).refs), ['b', 'c', 'a', 'bc', 'ca'], 'from b, the loop to a is the slowest way out');
  assert.deepEqual([critical(m, 'v', { from: 'a', by: 'cost' }).total, critical({ ...m, edges: m.edges.map(({ latency, ...e }) => e) }, 'v', { from: 'a', to: 'd' }).total], [2, 0]);
  assert.equal(critical({ ...m, edges: [{ from: 'a', to: 'b', cost: 0.1 }, { from: 'b', to: 'c', cost: 0.2 }] }, 'v', { by: 'cost' }).total, 0.3, 'no float noise in the total');
});

test('whatIf() lights what loses its way to the cards taken out (backward, nearest first), and nothing else', () => {
  const before = structuredClone(fx), w = whatIf(fx, 'trips', { remove: ['pricing'] });
  assert.deepEqual(Object.keys(w), ['unreachable'], 'no broken rules: taking cards out never adds a line or a cycle');
  assert.deepEqual(brief(w.unreachable), ['pricing@0', 'fare@1', 'lifecycle@2', 'trip-api@3', 'rider-app@4', 't6@1', 't5@2', 't4@3', 't1@4']);
  assert.deepEqual(fx, before, 'the model is left as it is');
  assert.deepEqual(brief(whatIf(fx, 'trips', { remove: ['pricing', 'trip-repo'] }).unreachable),
    ['pricing@0', 'trip-repo@0', 'fare@1', 'lifecycle@1', 'trip-api@2', 'rider-app@3', 't6@1', 't7@1', 't5@2', 't4@2', 't1@3'], 'two cards: each thing at its distance from the nearest');
  assert.deepEqual(whatIf(fx, 'trips', { remove: ['ghost'] }), { unreachable: [] });
});

test("sequenceFromTrace(): the integration fixture's ride-end trace becomes its numbered view, which validates and checks clean", () => {
  const trace = read('./fixtures/traces/ride-end.json'), match = read('./fixtures/traces/match.json'), before = structuredClone(fx);
  const out = sequenceFromTrace(fx, otlpSpans(trace), { view: 'ride-end', match, title: 'A ride ends, from its trace' });
  assert.deepEqual(out.views.find(v => v.id === 'ride-end'), fx.views.find(v => v.id === 'ride-end'), 'umlimator.py trace wrote the view the fixture keeps');
  assert.deepEqual(out.views.map(v => v.id), fx.views.map(v => v.id), 'a view with that id is replaced where it is');
  assert.deepEqual(fx, before);
  assert.deepEqual(validateAll(out), []);
  assert.deepEqual(check(out, 'ride-end'), []);
  const fresh = sequenceFromTrace({ ...fx, views: fx.views.filter(v => v.id !== 'ride-end') }, otlpSpans(trace), { match });
  const v = fresh.views[fresh.views.length - 1];
  assert.deepEqual([v.id, v.title, v.parent, v.render, v.edges.length], ['trace', 'trace', 'trips', 'sequence', 8], 'a new view comes last, under the view that shows most of its cards');
  const root = sequenceFromTrace(fx, otlpSpans(trace), { view: 'context', match }).views.find(v => v.id === 'context');
  assert.equal(root.parent, undefined, 'audit 6: a view replaced is never put under itself or a view below it (a parent cycle)');
});

test('sequenceFromTrace() matches services as replay() does, orders steps by time, and leaves out work inside one card', () => {
  const m = { nodes: [{ id: 'web', label: 'Web' }, { id: 'api', label: 'Orders API' }, { id: 'db', label: 'DB' }], views: [{ id: 'v', nodeIds: ['web', 'api', 'db'] }] };
  const spans = [{ id: '1', service: 'web', start: 0, end: 900, name: 'checkout' }, { id: '2', parent: '1', service: 'orders api', start: 5, end: 1500, name: 'POST /orders' },
    { id: '3', parent: '2', service: 'postgres', start: 30, end: 34.5 }, { id: '4', parent: '2', service: 'orders api', start: 10, end: 20, name: 'validate' },
    { id: '5', parent: '2', service: 'cache', start: 12, end: 13 }, { id: '6', parent: '5', service: 'db', start: 12, end: 13 }, { id: '0', service: 'web', start: 'x', end: 1 }];
  const v = sequenceFromTrace(m, spans, { view: 'checkout', match: { postgres: 'db' } }).views[1];
  assert.deepEqual(v.edges.map(e => [e.from, e.to, e.label, e.sublabel]), [['web', 'api', 'POST /orders', '1.5 s'], ['api', 'db', '4.5 ms', undefined]]);
  assert.deepEqual([v.nodeIds, v.parent, v.caption], [['web', 'api', 'db'], 'v', 'From a trace: 2 calls between cards, in time order, each with its duration. No card for cache.']);
  assert.deepEqual(sequenceFromTrace(m, [], { view: 'none' }).views[1].edges, [], 'no spans: a view with no steps');
});

test('validate() checks lenses, owners and budgets; owner works in rules too', () => {
  const m = { nodes: [{ id: 'a', kind: 'frontend', owner: 'web' }, { id: 'b', owner: 7 }],
    edges: [{ id: 'e', from: 'a', to: 'b', latency: -3, cost: '2' }],
    views: [{ id: 'v', nodeIds: ['a', 'b'] }],
    rules: [{ id: 'r', from: { owner: 'web' }, to: { owner: 'nobody' } }],
    lenses: [{ id: 'l', title: 'Web', pick: { owner: 'web', line: ['feeds', 'wires'], not: { line: 'calls' } }, color: 'teams' }, { id: 'l' }, { title: 'no id' }, 'x'] };
  assert.deepEqual(validate(m).map(p => `${p.level} ${p.path}`).sort(), [
    'error lenses[1].id', 'error lenses[2].id', 'error lenses[3]',
    'warning edges[0].cost', 'warning edges[0].latency', 'warning lenses[0].color', 'warning lenses[0].pick.line[1]', 'warning lenses[0].pick.not.line',
    'warning nodes[1].owner', 'warning rules[0].to.owner',
  ]);
  assert.deepEqual(validate({ ...m, lenses: 'none' }).filter(p => p.path.startsWith('lenses')).map(p => p.path), ['lenses']);
  assert.deepEqual(rules({ ...m, rules: [{ id: 'r', from: { owner: 'web' } }] }).map(b => b.targets[0].ids), [['e']]);
  assert.deepEqual(validateAll(fx), []);
});

test('audit 4: on a typed view reach() and paths() follow the lines as drawn, a line from a member (a port) from the card it is drawn on', async () => {
  const A = await import('../lib/umlimator-all.js'), ex = f => JSON.parse(readFileSync(new URL(`../examples/${f}.json`, import.meta.url)));
  const m = ex('bookshop-components'), ids = r => r.flatMap(x => x.type === 'node' || x.type === 'container' ? [x.id] : x.ids);
  assert.ok(ids(A.reach(m, 'components', 'shop-api', { depth: 1 })).includes('i-orders'));
  assert.ok(ids(A.paths(m, 'components', 'shop-api', 'i-orders')).includes('api-provides-orders'));
  assert.ok(ids(A.reach(m, 'components', 'i-orders', { backward: true, depth: 1 })).includes('shop-api'));
  assert.ok(ids(A.reach(ex('ebike-structure'), 'inside-ebike', 'ebike.battery')).includes('ebike.dock'));
});

test('otlpSpans() skips what a malformed export holds that is no list or object (audit 14)', () => {
  for (const d of [{ resourceSpans: 5 }, { resourceSpans: [null] }, { resourceSpans: [{ scopeSpans: [{ spans: [null] }] }] }, { resourceSpans: [{ scopeSpans: [null, { spans: 3 }] }] }]) assert.deepEqual(otlpSpans(d), [], JSON.stringify(d));
  assert.equal(otlpSpans({ resourceSpans: [{ scopeSpans: [{ spans: [null, { spanId: 's', name: 'n', startTimeUnixNano: '1000000', endTimeUnixNano: '2000000' }] }] }] }).length, 1);
});

test('otlpSpans() skips attributes that are no list, and a name that is no string (audit 15)', () => {
  const sp = { spanId: 's', name: { x: 1 }, startTimeUnixNano: '1000000', endTimeUnixNano: '2000000' };
  for (const attributes of [{ 'service.name': 'api' }, 'api', 5, [null, { key: 'service.name', value: null }]])
    assert.deepEqual(otlpSpans({ resourceSpans: [{ resource: { attributes }, scopeSpans: [{ spans: [sp] }] }] }).map(s => [s.service, s.name]), [[null, null]], JSON.stringify(attributes));
});

test('audit 21: sequenceFromTrace() reads match as a table by name: a service named toString is one more entry, and a value that is no name none', () => {
  const model = { nodes: [{ id: 'api', label: 'API' }, { id: 'db', label: 'Database' }], edges: [{ id: 'e', from: 'api', to: 'db' }], views: [{ id: 'v', nodeIds: ['api', 'db'] }] };
  const spans = [{ id: '1', service: 'checkout-svc', start: 0, end: 10 }, { id: '2', parent: '1', service: 'pg-main', name: 'q', start: 1, end: 5 }, { id: '3', parent: '2', service: 'toString', name: 'r', start: 2, end: 3 }];
  const steps = match => { const v = sequenceFromTrace(model, spans, { match, title: JSON.parse('{"toString":1}') }).views.at(-1); return [v.edges.map(e => [e.from, e.to, e.label]), v.caption, v.title]; };
  assert.deepEqual(steps({ 'checkout-svc': 'api', 'pg-main': 'db', toString: 'api' }),
    [[['api', 'db', 'q'], ['db', 'api', 'r']], 'From a trace: 2 calls between cards, in time order, each with its duration.', 'trace']);
  assert.deepEqual(steps({ 'checkout-svc': 'api', 'pg-main': 'db', toString: { toString: 1 } }),
    [[['api', 'db', 'q']], 'From a trace: 1 call between cards, in time order, each with its duration. No card for toString.', 'trace']);
  // a service that is no name (an object, one with a toString key) is no service: never "No card for undefined"
  const odd = [{ id: '1', service: 'api', start: 0, end: 10 }, { id: '2', parent: '1', service: { a: 1 }, start: 1, end: 5 }, { id: '3', parent: '1', service: JSON.parse('{"toString":1}'), start: 1, end: 5 }];
  assert.equal(sequenceFromTrace(model, odd).views.at(-1).caption, 'From a trace: 0 calls between cards, in time order, each with its duration.');
});

test('audit 22: describe() says a label\'s line break as a space, one sentence per line, on every example view of every type', async () => {
  const { describe: say } = await import('../lib/umlimator-all.js'), { readdirSync } = await import('node:fs');
  // each label's first space a line break (BPMN's, a cloud's, a requirement's, C4's, DFD's, a flowchart's ...), \n, \r\n and U+2028
  const broken = (x, br) => Array.isArray(x) ? x.map(y => broken(y, br)) : x && typeof x === 'object'
    ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, (k === 'label' || k === 'title') && typeof v === 'string' ? v.replace(' ', br) : broken(v, br)])) : x;
  let views = 0;
  // every example, and the integration fixture (its views of every type, which the examples held until it left them)
  for (const f of [...readdirSync(new URL('../examples/', import.meta.url)).filter(f => f.endsWith('.json') && !f.startsWith('.')).map(f => `../examples/${f}`), './fixtures/integration.json']) {
    const m = read(f); if (!Array.isArray(m.views)) continue;
    for (const v of m.views) { const was = say(m, v.id); views++;
      for (const br of ['\n', '\r\n', ' ', ' \n ']) assert.equal(say(broken(m, br), v.id), was, `${f} ${v.id} ${JSON.stringify(br)}`); }
  }
  assert.ok(views > 60, `${views} views`);
  // an id that holds a line break still names its element
  const m = { schemaVersion: 2, nodes: [{ id: 'a\nb', label: 'Two\nlines' }, { id: 'c', label: 'C' }], edges: [{ from: 'a\nb', to: 'c', label: 'x\ny' }], views: [{ id: 'v', nodeIds: ['a\nb', 'c'] }] };
  assert.match(say(m, 'v'), /Two lines calls C \("x y"\)/);
});

test('audit 36: critical() follows a chain of thousands of cards: walked on a stack of its own, not by recursion', () => {
  // 2,500 cards in one chain, latency 1 on each line: the recursion overflowed the call stack near 2,200
  const k = 2500, ids = Array.from({ length: k }, (_, i) => 'n' + i);
  const m = { schemaVersion: 2, nodes: ids.map(id => ({ id })), edges: ids.slice(1).map((id, i) => ({ id: 'e' + i, from: ids[i], to: id, latency: 1 })), views: [{ id: 'v', nodeIds: ids }] };
  const r = critical(m, 'v', { from: 'n0' });
  assert.equal(r.total, k - 1);
  assert.deepEqual(r.refs.filter(x => x.type === 'node').map(x => x.id), ids);
  assert.equal(r.refs.filter(x => x.type === 'edge').length, k - 1);
  assert.equal(critical(m, 'v', { from: 'n0', to: 'n9' }).total, 9);
  // the same path as before on a view that loops back: a card is never met twice
  const c = { schemaVersion: 2, nodes: ['a', 'b', 'c', 'd'].map(id => ({ id })), edges: [{ from: 'a', to: 'b', latency: 2 }, { from: 'b', to: 'c', latency: 3 }, { from: 'c', to: 'a', latency: 9 }, { from: 'b', to: 'd', latency: 4 }, { from: 'c', to: 'd', latency: 1 }], views: [{ id: 'v', nodeIds: ['a', 'b', 'c', 'd'] }] };
  assert.equal(critical(c, 'v', { from: 'a' }).total, 6);
  assert.equal(critical(c, 'v').total, 15);
  assert.deepEqual(critical(c, 'v', { from: 'b', to: 'a' }).refs.filter(x => x.type === 'node').map(x => x.id), ['b', 'c', 'a']);
});

test('audit 41: sequenceFromTrace() and drift() name their new lines with ids the model does not hold, so what they return validates', async () => {
  const { drift } = await import('../lib/umlimator.js');
  const errs = m => validate(m).filter(p => p.level === 'error').map(p => p.path + ': ' + p.message);
  const spans = [{ id: 'a', service: 'web', start: 0, end: 10 }, { id: 'b', parent: 'a', service: 'api', name: 'GET', start: 1, end: 9 }, { id: 'c', parent: 'b', service: 'db', name: 'q', start: 2, end: 5 }];
  const base = (edges, more = []) => ({ version: 1, title: 't', nodes: [{ id: 'web', label: 'web' }, { id: 'api', label: 'api' }, { id: 'db', label: 'db' }, ...more], edges, views: [{ id: 'v', title: 'V', nodeIds: ['web', 'api', 'db'] }] });
  // a line, a card and a nested id named as the trace's lines would be, and the ids after them taken too
  for (const m of [base([{ id: 'trace-1', from: 'web', to: 'api' }]), base([{ id: 'trace-1', from: 'web', to: 'api' }, { id: 'trace-1-2', from: 'api', to: 'db' }]),
    base([], [{ id: 'trace-2', label: 'x' }]), base([{ id: 'e', from: 'web', to: 'api', props: { id: 'trace-1' } }])]) {
    assert.deepEqual(errs(m), [], JSON.stringify(m.edges));
    const out = sequenceFromTrace(m, spans), lines = out.views.at(-1).edges.map(e => e.id);
    assert.equal(new Set(lines).size, 2); assert.deepEqual(errs(out), [], lines.join(' '));
  }
  assert.deepEqual(sequenceFromTrace(base([{ id: 'trace-1', from: 'web', to: 'api' }]), spans).views.at(-1).edges.map(e => e.id), ['trace-1-2', 'trace-2']);
  // the view it replaces gives its own lines' ids back: run twice, the ids are as the first time
  const once = sequenceFromTrace(base([]), spans); assert.deepEqual(sequenceFromTrace(once, spans).views.at(-1).edges.map(e => e.id), ['trace-1', 'trace-2']);
  // drift(): a model line already named "drift:a->b", and two pairs that both read "x->y->z"
  const d = { version: 1, title: 't', nodes: ['a', 'b', 'c', 'x', 'y->z', 'x->y', 'z'].map(id => ({ id, label: id })), edges: [{ id: 'drift:a->b', from: 'b', to: 'c' }],
    views: [{ id: 'v', title: 'V', nodeIds: ['a', 'b', 'c', 'x', 'y->z', 'x->y', 'z'], edges: ['drift:a->b'] }] };
  assert.deepEqual(errs(d), []);
  const got = drift(d, [{ from: 'a', to: 'b', count: 3 }, { from: 'x', to: 'y->z', count: 1 }, { from: 'x->y', to: 'z', count: 1 }]).model;
  assert.deepEqual(errs(got), []); assert.deepEqual(got.edges.map(e => e.id), ['drift:a->b', 'drift:a->b-2', 'drift:x->y->z', 'drift:x->y->z-2']);
});

// a ladder of `L` layers, two cards each, every card linked to both of the next layer (`back`: and each to both of the layer
// before, so the lines loop): 2^L paths from a0, which every path walked depth first tried one by one (audit bh1)
const ladder = (L, back = false) => { const nodes = [], edges = [];
  for (let i = 0; i < L; i++) for (const s of ['a', 'b']) nodes.push({ id: `${s}${i}`, label: `${s}${i}` });
  for (let i = 0; i + 1 < L; i++) for (const s of ['a', 'b']) for (const t of ['a', 'b']) {
    edges.push({ id: `${s}${i}-${t}${i + 1}`, from: `${s}${i}`, to: `${t}${i + 1}`, latency: 1, cost: s === t ? 1 : 2 });
    if (back) edges.push({ id: `${t}${i + 1}-${s}${i}`, from: `${t}${i + 1}`, to: `${s}${i}`, latency: 1 }); }
  return { schemaVersion: 2, nodes, edges, views: [{ id: 'v', nodeIds: nodes.map(n => n.id) }] }; };
const timeOf = f => { let best = Infinity; for (let k = 0; k < 3; k++) { const t = performance.now(); f(); best = Math.min(best, performance.now() - t); } return best; };

test('audit bh1: critical() on a ladder of cards whose lines never loop finds the longest path in time linear in the lines (timed)', { timeout: 120000 }, () => {
  const run = L => () => { const m = ladder(L), r = critical(m, 'v', { from: 'a0' }), c = critical(m, 'v', { by: 'cost' });
    assert.equal(r.total, L - 1); assert.equal(c.total, 2 * (L - 1)); assert.equal(r.approximate, undefined);
    // the first of the longest paths depth first meets: along each card's first line
    assert.deepEqual(r.refs.filter(x => x.type === 'node').map(x => x.id), Array.from({ length: L }, (_, i) => 'a' + i));
    assert.equal(critical(m, 'v', { from: 'a0', to: `b${L - 1}` }).total, L - 1); };
  const quarter = timeOf(run(100)), full = timeOf(run(400)); // 2^100 paths: the walk of every path never ended
  assert.ok(full < 12 * Math.max(quarter, 2), `four times the cards took ${(full / Math.max(quarter, 2)).toFixed(1)} times as long (${quarter.toFixed(0)} ms, ${full.toFixed(0)} ms)`);
});

test('audit bh1: critical() on a ladder whose lines loop stops after a budget of steps, the best path it has marked approximate (timed)', { timeout: 120000 }, () => {
  const run = L => () => { const m = ladder(L, true), r = critical(m, 'v', { from: 'a0' }), ids = r.refs.filter(x => x.type === 'node').map(x => x.id);
    assert.equal(r.approximate, true); assert.ok(r.total >= L - 1, 'at least the longest path with the loops left out');
    assert.equal(new Set(ids).size, ids.length, 'never comes back to a card'); assert.equal(ids[0], 'a0'); };
  const quarter = timeOf(run(40)), full = timeOf(run(160));
  assert.ok(full < 12 * Math.max(quarter, 2), `four times the cards took ${(full / Math.max(quarter, 2)).toFixed(1)} times as long (${quarter.toFixed(0)} ms, ${full.toFixed(0)} ms)`);
  // a small view whose lines loop is still walked whole: the exact path, not marked
  const r = critical(ladder(5, true), 'v', { from: 'a0' }); assert.equal(r.approximate, undefined); assert.equal(r.total, 8);
});

test('audit 84 #0: critical() reads latency, cost, and change on inline view.edges in typed views', async () => {
  const A = await import('../lib/umlimator-all.js');
  const seq = {
    schemaVersion: 2,
    title: 'Checkout',
    root: 'seq',
    nodes: [
      { id: 'u', type: 'uml.Lifeline', label: 'Client' },
      { id: 'c', type: 'uml.Lifeline', label: 'Cache' },
      { id: 'd', type: 'uml.Lifeline', label: 'DB' },
    ],
    edges: [],
    views: [{
      id: 'seq',
      diagram: 'uml.sequence',
      title: 'Checkout sequence',
      nodeIds: ['u', 'c', 'd'],
      edges: [
        { id: 'fast', type: 'uml.Message', from: 'u', to: 'd', label: 'fast', latency: 5, cost: 1, props: { sort: 'call' } },
        { id: 'hop1', type: 'uml.Message', from: 'u', to: 'c', label: 'hop 1', latency: 100, cost: 20, props: { sort: 'call' } },
        { id: 'hop2', type: 'uml.Message', from: 'c', to: 'd', label: 'hop 2', latency: 120, cost: 30, props: { sort: 'call' } },
        { id: 'dead', type: 'uml.Message', from: 'u', to: 'd', label: 'removed', latency: 999, cost: 999, change: 'removed', props: { sort: 'call' } },
      ],
    }],
  };
  assert.deepEqual(validateAll(seq).filter(p => p.level === 'error'), []);
  const seqLat = A.critical(seq, 'seq', { from: 'u', to: 'd', by: 'latency' });
  assert.deepEqual([brief(seqLat.refs), seqLat.total], [['u', 'c', 'd', 'hop1', 'hop2'], 220]);
  const seqCost = A.critical(seq, 'seq', { from: 'u', to: 'd', by: 'cost' });
  assert.deepEqual([brief(seqCost.refs), seqCost.total], [['u', 'c', 'd', 'hop1', 'hop2'], 50]);
  assert.equal(A.critical(seq, 'seq').total, 220);

  const fcInline = {
    schemaVersion: 2,
    title: 'Flow',
    root: 'fc',
    nodes: [
      { id: 's', type: 'flow.Terminator', label: 'Start' },
      { id: 'a', type: 'flow.Decision', label: 'Route?' },
      { id: 'b', type: 'flow.Process', label: 'Middle' },
      { id: 'c', type: 'flow.Terminator', label: 'End' },
    ],
    views: [{
      id: 'fc',
      diagram: 'flowchart',
      nodeIds: ['s', 'a', 'b', 'c'],
      edges: [
        { id: 'e_in', type: 'flow.Flow', from: 's', to: 'a' },
        { id: 'e_fast', type: 'flow.Flow', from: 'a', to: 'c', label: 'fast', latency: 5, cost: 2 },
        { id: 'e_s1', type: 'flow.Flow', from: 'a', to: 'b', label: 'slow1', latency: 80, cost: 15 },
        { id: 'e_s2', type: 'flow.Flow', from: 'b', to: 'c', label: 'slow2', latency: 90, cost: 25 },
      ],
    }],
  };
  const fcTop = { ...fcInline, edges: fcInline.views[0].edges, views: [{ id: 'fc', diagram: 'flowchart', nodeIds: ['s', 'a', 'b', 'c'] }] };
  assert.deepEqual(validateAll(fcInline), []);
  assert.deepEqual(A.critical(fcInline, 'fc', { from: 'a', to: 'c', by: 'latency' }), A.critical(fcTop, 'fc', { from: 'a', to: 'c', by: 'latency' }));
  assert.equal(A.critical(fcInline, 'fc', { from: 'a', to: 'c', by: 'latency' }).total, 170);
  assert.equal(A.critical(fcInline, 'fc', { by: 'cost' }).total, 40);

  const tm = {
    schemaVersion: 2,
    title: 'Timing',
    nodes: [
      { id: 'l1', type: 'uml.Lifeline', label: 'A', props: { states: ['Idle', 'Busy'] } },
      { id: 'l2', type: 'uml.Lifeline', label: 'B', props: { states: ['Idle', 'Busy'] } },
      { id: 'l3', type: 'uml.Lifeline', label: 'C', props: { states: ['Idle', 'Busy'] } },
    ],
    edges: [],
    views: [{
      id: 'tm',
      diagram: 'uml.timing',
      nodeIds: ['l1', 'l2', 'l3'],
      edges: [
        { id: 'm1', type: 'uml.Message', from: 'l1', to: 'l2', label: 'call', latency: 30, cost: 4, props: { sort: 'call', sentAt: 10, receivedAt: 20 } },
        { id: 'm2', type: 'uml.Message', from: 'l2', to: 'l3', label: 'next', latency: 45, cost: 6, props: { sort: 'async', sentAt: 30, receivedAt: 40 } },
        { id: 'm3', type: 'uml.Message', from: 'l1', to: 'l3', label: 'direct', latency: 10, cost: 1, props: { sort: 'async', sentAt: 50, receivedAt: 60 } },
      ],
      timeline: {
        unit: 'ms',
        changes: [
          { id: 'c1', lifeline: 'l1', at: 0, state: 'Idle' },
          { id: 'c2', lifeline: 'l2', at: 0, state: 'Idle' },
          { id: 'c3', lifeline: 'l3', at: 0, state: 'Idle' },
        ],
      },
    }],
  };
  assert.deepEqual(validateAll(tm), []);
  assert.deepEqual(
    [brief(A.critical(tm, 'tm', { from: 'l1', to: 'l3' }).refs), A.critical(tm, 'tm', { from: 'l1', to: 'l3' }).total],
    [['l1', 'l2', 'l3', 'm1', 'm2'], 75]
  );

  const comp = {
    schemaVersion: 2,
    title: 'Components',
    nodes: [
      { id: 'a', type: 'uml.Component', label: 'A', members: [{ id: 'a.p', type: 'uml.Port', label: 'p' }] },
      { id: 'b', type: 'uml.Component', label: 'B', members: [{ id: 'b.p', type: 'uml.Port', label: 'p' }] },
      { id: 'c', type: 'uml.Component', label: 'C', members: [{ id: 'c.p', type: 'uml.Port', label: 'p' }] },
    ],
    edges: [],
    views: [{
      id: 'cp',
      diagram: 'uml.component',
      nodeIds: ['a', 'b', 'c'],
      edges: [
        { id: 'ab', type: 'uml.Dependency', from: 'a.p', to: 'b.p', latency: 40, cost: 8 },
        { id: 'bc', type: 'uml.Dependency', from: 'b.p', to: 'c.p', latency: 60, cost: 12 },
        { id: 'ac', type: 'uml.Dependency', from: 'a.p', to: 'c.p', latency: 5, cost: 1 },
      ],
    }],
  };
  assert.deepEqual(validateAll(comp), []);
  const compCrit = A.critical(comp, 'cp', { from: 'a', to: 'c', by: 'cost' });
  assert.deepEqual([brief(compCrit.refs), compCrit.total], [['a', 'b', 'c', 'ab', 'bc'], 20]);
});

test('audit 84 #2: whatIf(), reach(), and paths() scale near-linearly on large graphs and remove sets (timed)', { timeout: 120000 }, async () => {
  const { reach, paths } = await import('../lib/umlimator.js');
  const makeDag = n => {
    const nodes = [], edges = [];
    for (let i = 0; i < n; i++) nodes.push({ id: 'n' + i, label: 'N' + i });
    for (let i = 0; i < n - 1; i++) {
      edges.push({ id: 'e' + i, from: 'n' + i, to: 'n' + (i + 1), latency: 5 });
      if (i + 2 < n) edges.push({ id: 'f' + i, from: 'n' + i, to: 'n' + (i + 2), latency: 5 });
    }
    return { title: 'DAG', nodes, edges, views: [{ id: 'v', title: 'V', nodeIds: nodes.map(x => x.id) }] };
  };
  const runWhatIf = n => () => {
    const m = makeDag(n), remove = Array.from({ length: Math.floor(n / 2) }, (_, i) => 'n' + (i * 2));
    const r = whatIf(m, 'v', { remove });
    assert.equal(r.unreachable.length, 3 * n - 6);
  };
  const qWhat = timeOf(runWhatIf(250)), fWhat = timeOf(runWhatIf(1000));
  assert.ok(fWhat < 12 * Math.max(qWhat, 2), `whatIf 4x size took ${(fWhat / Math.max(qWhat, 2)).toFixed(1)}x (${qWhat.toFixed(1)} ms -> ${fWhat.toFixed(1)} ms)`);

  const runRP = n => () => {
    const m = makeDag(n);
    assert.equal(reach(m, 'v', 'n' + (n - 1), { backward: true }).filter(x => x.type === 'node').length, n);
    assert.equal(paths(m, 'v', 'n0', 'n' + (n - 1)).filter(x => x.type === 'node').length, n);
  };
  const qRP = timeOf(runRP(500)), fRP = timeOf(runRP(2000));
  assert.ok(fRP < 12 * Math.max(qRP, 2), `reach/paths 4x size took ${(fRP / Math.max(qRP, 2)).toFixed(1)}x (${qRP.toFixed(1)} ms -> ${fRP.toFixed(1)} ms)`);

  // edge cases: duplicate remove ids, string remove, empty remove, and box endpoints
  const bx = {
    nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }],
    edges: [{ id: 'ab', from: 'a', to: 'b' }, { id: 'bBox', from: 'b', to: 'box' }, { id: 'boxC', from: 'box', to: 'c' }, { id: 'dc', from: 'd', to: 'c' }],
    views: [{ id: 'v', nodeIds: ['a', 'b', 'c', 'd'], containers: [{ id: 'box', label: 'Box', nodeIds: ['d'] }] }],
  };
  // Audit 89 [1]: drawn container box endpoints emit { type: 'container', ... } Refs
  assert.deepEqual(brief(whatIf(bx, 'v', { remove: ['c', 'c'] }).unreachable), ['c@0', 'd@1', 'box@1', 'b@2', 'a@3', 'boxC@1', 'dc@1', 'bBox@2', 'ab@3']);
  assert.deepEqual(whatIf(bx, 'v', { remove: 'd' }), { unreachable: [{ type: 'node', id: 'd', view: 'v', distance: 0 }] });
  assert.deepEqual(whatIf(bx, 'v', { remove: [] }), { unreachable: [] });
  assert.deepEqual(whatIf(bx, 'nope', { remove: [] }), { unreachable: [] });
  assert.throws(() => whatIf(bx, 'nope', { remove: ['ghost'] }), /no view/);
});

test('audit 89 [1]: reach, paths, critical, and whatIf include drawn containers as container Refs and validate in stories', async () => {
  const { reach, paths, whatIf: whatIfAll, validate: valAll } = await import('../lib/umlimator-all.js');
  const mapModel = {
    nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }, { id: 'c', label: 'C' }],
    edges: [{ id: 'e1', from: 'a', to: 'g1', latency: 40 }, { id: 'e2', from: 'g1', to: 'c', latency: 60 }],
    views: [{ id: 'v1', title: 'Map', nodeIds: ['a', 'b', 'c'], containers: [{ id: 'g1', label: 'Group', nodeIds: ['b'] }] }],
  };
  assert.deepEqual(paths(mapModel, 'v1', 'a', 'g1'), [
    { type: 'node', id: 'a', view: 'v1' },
    { type: 'container', id: 'g1', view: 'v1' },
    { type: 'edge', ids: ['e1'], view: 'v1' },
  ]);
  assert.deepEqual(reach(mapModel, 'v1', 'a').slice(0, 3), [
    { type: 'node', id: 'a', view: 'v1', distance: 0 },
    { type: 'container', id: 'g1', view: 'v1', distance: 1 },
    { type: 'node', id: 'c', view: 'v1', distance: 2 },
  ]);
  assert.equal(critical(mapModel, 'v1', { from: 'a' }).total, 100);
  assert.equal(whatIf(mapModel, 'v1', { remove: ['g1'] }).unreachable[0].type, 'container');

  const typed = {
    schemaVersion: 2,
    nodes: [
      { id: 'P', type: 'uml.Package', label: 'Pkg' },
      { id: 'C1', type: 'uml.Class', label: 'C1', parent: 'P' },
      { id: 'D', type: 'uml.Class', label: 'D' },
    ],
    edges: [{ id: 'e1', type: 'uml.Dependency', from: 'D', to: 'P', latency: 20 }],
    views: [{ id: 'v1', title: 'Cls', diagram: 'uml.class', nodeIds: ['P', 'C1', 'D'] }],
  };
  const tp = paths(typed, 'v1', 'D', 'P');
  assert.deepEqual(tp, [{ type: 'node', id: 'D', view: 'v1' }, { type: 'container', id: 'P', view: 'v1' }, { type: 'edge', ids: ['e1'], view: 'v1' }]);
  assert.deepEqual(valAll({ ...typed, stories: [{ id: 's', title: 'S', steps: [{ view: 'v1', caption: 'Pkg step', select: 'P', highlight: tp }] }] }), []);

  const c4 = {
    schemaVersion: 2,
    nodes: [
      { id: 'c4-bookshop', type: 'c4.SoftwareSystem', label: 'Bookshop' },
      { id: 'c4-api', type: 'c4.Container', label: 'API', parent: 'c4-bookshop' },
    ],
    edges: [],
    views: [
      { id: 'c4-context', title: 'Context', diagram: 'c4.context', nodeIds: ['c4-bookshop'] },
      { id: 'c4-containers', title: 'Containers', diagram: 'c4.container', nodeIds: ['c4-bookshop', 'c4-api'] },
    ],
  };
  assert.deepEqual(reach(c4, 'c4-containers', 'c4-bookshop'), [{ type: 'container', id: 'c4-bookshop', view: 'c4-containers', distance: 0 }]);
  assert.deepEqual(reach(c4, 'c4-context', 'c4-bookshop')[0], { type: 'node', id: 'c4-bookshop', view: 'c4-context', distance: 0 });
  assert.deepEqual(whatIfAll(c4, 'c4-containers', { remove: ['c4-bookshop'] }), { unreachable: [{ type: 'container', id: 'c4-bookshop', view: 'c4-containers', distance: 0 }] });
});
