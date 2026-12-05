// The BPMN XML adapter (notes/milestone-4b.md §12, 4b.4): read(write(model)) equals the model for the BPMN example and
// 500 generated models, ids included; tests/import/descriptive.bpmn (every row of Table 2.1 and the extras) and
// weakened.bpmn read with their reports pinned (R1); the diagram interchange written from given geometry, as moddle reads
// it back; hostile files, many references among them, read or refused in under a second each, never thrown (R2).
//
// bpmn-moddle is never a dependency (D8): CI installs bpmn-moddle@10.3.1 and its four dependencies, each pinned
// (decision 24), with --no-save in a scratch folder named by UMLIMATOR_BPMN_MODDLE. Without it, the tests that need it
// say they skipped, except in CI, where the first test fails:
//   npm install --no-save --prefix /tmp/moddle bpmn-moddle@10.3.1 moddle@8.2.1 moddle-xml@12.3.2 min-dash@5.1.0 saxen@11.2.0
//   UMLIMATOR_BPMN_MODDLE=/tmp/moddle npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { readBpmnXml as read, writeBpmnXml as write } from '../src/readers/bpmn-xml.js';
import { validate } from '../lib/umlimator-all.js';

const folder = process.env.UMLIMATOR_BPMN_MODDLE || process.cwd();
let BpmnModdle = null, why = '';
try { ({ BpmnModdle } = await import(pathToFileURL(createRequire(path.join(folder, 'x')).resolve('bpmn-moddle')))); } catch (e) { why = e.message.split('\n')[0]; }
const needs = { skip: !BpmnModdle && `bpmn-moddle is not in ${folder}: set UMLIMATOR_BPMN_MODDLE to a folder that has it (${why})` };
const file = p => readFileSync(new URL(p, import.meta.url), 'utf8');
const example = JSON.parse(file('../examples/bookshop-order-to-shipment.json'));

// order is not meaning for nodes, lines or a view's nodes (a pool's lanes keep theirs)
const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const canon = m => ({ ...m, nodes: [...m.nodes].sort(byId), edges: [...m.edges].sort(byId), views: m.views.map(v => ({ ...v, nodeIds: [...v.nodeIds].sort() })) });
const R5 = { line: '', status: 'skipped', message: 'positions and sizes in the diagram interchange are not kept: umlimator lays each view out (R5)' };
const roundTrip = async m => { const w = await write(m, m.root, null, BpmnModdle()); return [w, await read(w.xml, BpmnModdle())]; };

test('bpmn-moddle is found where UMLIMATOR_BPMN_MODDLE says; in CI its absence fails', t => {
  if (!BpmnModdle && !process.env.CI) return t.skip(needs.skip);
  assert.ok(BpmnModdle, `CI installs bpmn-moddle and names its folder in UMLIMATOR_BPMN_MODDLE: ${needs.skip}`);
});

test('the adapter imports nothing and package.json names no bpmn-moddle (D8)', () => {
  assert.doesNotMatch(file('../src/readers/bpmn-xml.js'), /^\s*import\b|\bimport\(|\brequire\(/m);
  assert.doesNotMatch(file('../package.json'), /moddle/);
});

test('read(write(model)) is the BPMN example, ids included; the writer reports nothing, the reader only positions', needs, async () => {
  const [w, back] = await roundTrip(example);
  assert.deepEqual(w.report, []);
  assert.deepEqual(back.report, [R5]);
  assert.deepEqual(canon(back.model), canon(example));
  // BPMN as a modelling tool writes it: pools with their processes, a black-box pool with none, lanes naming their
  // flow nodes, a collapsed sub-process whose own diagram is its view, data associations both ways
  assert.match(w.xml, /<bpmn:participant id="bp-bookshop" name="Bookshop" processRef="bp-bookshop-process" \/>/);
  assert.match(w.xml, /<bpmn:participant id="bp-payment-provider" name="Payment provider" \/>/);
  assert.match(w.xml, /<bpmn:lane id="bp-sales" name="Sales">\s+<bpmn:flowNodeRef>order-received<\/bpmn:flowNodeRef>/);
  assert.match(w.xml, /<bpmn:boundaryEvent id="payment-timeout" name="No answer in 2 minutes" attachedToRef="bp-take-payment">\s+<bpmn:timerEventDefinition \/>/);
  assert.match(w.xml, /<bpmndi:BPMNShape id="pick-pack_di" bpmnElement="pick-pack" isExpanded="false">/);
  assert.match(w.xml, /<bpmndi:BPMNDiagram id="pick-and-pack" name="Pick and pack">\s+<bpmndi:BPMNPlane id="pick-and-pack-plane" bpmnElement="pick-pack">/);
  assert.match(w.xml, /<bpmn:dataInputAssociation id="d-order-in">\s+<bpmn:sourceRef>bp-order<\/bpmn:sourceRef>/);
  assert.match(w.xml, /<bpmn:startEvent id="order-received" name="Order received">\s+<bpmn:dataOutputAssociation id="d-order-out">/);
});

// a seeded model in the subset: pools (black-box ones among them) with nested lanes, every node and line type, sub-
// processes nested and opened in views of their own, groups, documentation, and ids and names XML must escape
function generated(seed) {
  let s = seed;
  const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648, pick = a => a[Math.floor(rnd() * a.length)], some = p => rnd() < p;
  let k = 0;
  const id = () => `${pick(['n', '1n', 'n x', 'né', 'n<&>"\'', '_n', 'n.n', '__proto__', 'n\n', '中'])}${k++}`;
  const text = () => pick(['Take payment', 'a "quoted" <name> & more', 'two\nlines', 'Ünïcödé 中文 😀', "it's", '  spaced  ']);
  const named = () => (some(.8) ? { label: text() } : {}), doc = () => (some(.2) ? { documentation: text() } : {});
  const nodes = [], edges = [], pools = [], lanes = [], subs = [];
  const node = (type, parent, props = {}) => { const n = { id: id(), type, ...named(), ...(parent ? { parent } : {}) }; props = { ...props, ...doc() };
    if (Object.keys(props).length) n.props = props; nodes.push(n); return n; };
  for (let p = Math.floor(rnd() * 4); p > 0; p--) {
    const pool = node('bpmn.Participant', null, some(.3) ? { processRef: `proc${k}` } : {});
    pools.push(pool);
    const ms = []; // pre-order, as a lane set reads back
    const lane = (up, depth) => { const m = { id: id(), type: 'bpmn.Lane', ...named(), ...(up ? { parent: up } : {}) }, d = doc();
      if (d.documentation) m.props = d; ms.push(m); lanes.push(m); if (depth < 2) for (let c = Math.floor(rnd() * 3); c > 0; c--) lane(m.id, depth + 1); };
    for (let c = Math.floor(rnd() * 3); c > 0; c--) lane(null, 0);
    if (ms.length) pool.members = ms;
  }
  const holders = () => [null, ...pools.map(p => p.id), ...lanes.map(l => l.id), ...subs.map(x => x.id)];
  const flow = [], acts = [];
  for (let c = 1 + Math.floor(rnd() * 14); c > 0; c--) {
    const kind = pick(['Task', 'Task', 'SubProcess', 'CallActivity', 'StartEvent', 'EndEvent', 'IntermediateCatchEvent', 'IntermediateThrowEvent', 'BoundaryEvent', 'ExclusiveGateway', 'ParallelGateway']);
    const parent = pick(holders()), defs = { StartEvent: ['none', 'message', 'timer'], EndEvent: ['none', 'message', 'terminate'], IntermediateCatchEvent: ['message', 'timer'], IntermediateThrowEvent: ['none', 'message'], BoundaryEvent: ['message', 'timer'] };
    if (kind === 'BoundaryEvent' && !acts.length) continue;
    const def = kind in defs && pick(defs[kind]); // a default left out at times: the reader fills it in (filled)
    const props = kind === 'Task' ? (some(.8) ? { taskType: pick(['none', 'user', 'service']) } : {}) : kind === 'CallActivity' && some(.5) ? { calledElement: text() }
      : def ? { ...(def === 'none' && some(.5) ? {} : { definition: def }), ...(kind === 'BoundaryEvent' ? { attachedTo: pick(acts).id, ...(some(.7) ? { cancelActivity: some(.5) } : {}) } : {}) } : {};
    const n = node(`bpmn.${kind}`, parent, props);
    flow.push(n);
    if (['Task', 'SubProcess', 'CallActivity'].includes(kind)) acts.push(n);
    if (kind === 'SubProcess') subs.push(n);
  }
  const top = () => pick([null, ...pools.map(p => p.id)]), data = [], notes = [], groups = [];
  for (let c = Math.floor(rnd() * 3); c > 0; c--) data.push(node('bpmn.DataObject', top()));
  for (let c = Math.floor(rnd() * 3); c > 0; c--) data.push(node('bpmn.DataStoreReference', top(), some(.6) ? { dataStoreRef: pick(['Stock', 'CRM']) } : {}));
  for (let c = Math.floor(rnd() * 3); c > 0; c--) notes.push(node('bpmn.TextAnnotation', top()));
  for (let c = Math.floor(rnd() * 3); c > 0; c--) groups.push(node('bpmn.Group', top()));
  for (const n of [...flow, ...data, ...notes, ...pools]) if (groups.length && some(.3)) n.props = { ...n.props, categoryValueRef: [...new Set([pick(groups).id, pick(groups).id])] };
  const line = (type, from, to, props = {}) => { const e = { id: id(), type, from: from.id, to: to.id, ...(type.endsWith('Flow') ? named() : {}) };
    props = { ...props, ...doc() }; if (Object.keys(props).length) e.props = props; edges.push(e); };
  for (let c = Math.floor(rnd() * 12); c > 0 && flow.length; c--) line('bpmn.SequenceFlow', pick(flow), pick(flow));
  // a none end or throw event a message flow leaves, or a none start event one arrives at, is a message one: the reader
  // reads it so and says it (audit 44)
  const msgEnd = (x, kinds) => { if (kinds.includes(x.type) && (x.props?.definition ?? 'none') === 'none') x.props = { ...x.props, definition: 'message' }; return x; };
  for (let c = Math.floor(rnd() * 4); c > 0 && pools.length; c--) { const a = pick([...flow, ...pools]), b = pick([...flow, ...pools]);
    line('bpmn.MessageFlow', msgEnd(a, ['bpmn.EndEvent', 'bpmn.IntermediateThrowEvent']), msgEnd(b, ['bpmn.StartEvent'])); }
  for (const n of notes) if (some(.7)) line('bpmn.Association', n, pick([...flow, ...data, ...notes]), some(.5) ? { direction: pick(['one', 'both']) } : {});
  const into = flow.filter(n => ['bpmn.Task', 'bpmn.SubProcess', 'bpmn.CallActivity', 'bpmn.EndEvent', 'bpmn.IntermediateThrowEvent'].includes(n.type));
  const outOf = flow.filter(n => ['bpmn.Task', 'bpmn.SubProcess', 'bpmn.CallActivity', 'bpmn.StartEvent', 'bpmn.IntermediateCatchEvent', 'bpmn.BoundaryEvent'].includes(n.type));
  for (const d of data) {
    if (into.length && some(.6)) line('bpmn.DataAssociation', d, pick(into));
    if (outOf.length && some(.6)) line('bpmn.DataAssociation', pick(outOf), d);
  }
  // views: the top one, and one inside some sub-processes, which opens it; every node in a view
  const root = { id: id(), diagram: 'bpmn', ...(some(.7) ? { title: text() } : {}), parent: null, nodeIds: nodes.filter(() => some(.8)).map(n => n.id) };
  const views = [root];
  for (const sp of subs) if (some(.5)) {
    const v = { id: id(), diagram: 'bpmn', ...(some(.5) ? { title: text() } : {}), parent: null, subject: sp.id, nodeIds: nodes.filter(n => n.parent === sp.id && some(.8)).map(n => n.id) };
    views.push(v); sp.opensView = v.id;
  }
  for (const n of nodes) if (!views.some(v => v.nodeIds.includes(n.id))) root.nodeIds.push(n.id);
  for (const v of views) if (v.subject) v.parent = (views.find(w => w !== v && w.nodeIds.includes(v.subject)) || {}).id ?? null;
  return { schemaVersion: 2, ...(some(.5) ? { title: text() } : {}), root: root.id, nodes, edges, views };
}

// the defaults the reader writes out (row 24: a task's kind none, an event's definition none, cancelActivity true)
const DEFAULTS = { 'bpmn.Task': { taskType: 'none' }, 'bpmn.StartEvent': { definition: 'none' }, 'bpmn.EndEvent': { definition: 'none' },
  'bpmn.IntermediateThrowEvent': { definition: 'none' }, 'bpmn.BoundaryEvent': { cancelActivity: true } };
const filled = m => ({ ...m, nodes: m.nodes.map(n => (DEFAULTS[n.type] ? { ...n, props: { ...DEFAULTS[n.type], ...n.props } } : n)) });

// a generated model split by validate(): its lines BPMN refuses for their scope (a sequence flow across pools or sub-processes,
// a message flow inside one pool or to no pool, an association with no text annotation, data joined across pools) or their
// ends (a sequence flow into a start or boundary event or out of an end event, a message flow at a gateway or a timer start),
// which the reader keeps under ext.bpmn and says (audits 65 and 80), and the model without them
const scopeRules = /^(sequence-scope|sequence-ends|message-scope|message-ends|data-ends): /;
const scoped = m => { const bad = new Set(validate(m).filter(p => scopeRules.test(p.message)).map(p => /^edges\[(\d+)\]$/.exec(p.path)).filter(Boolean).map(x => +x[1]));
  return [{ ...m, edges: m.edges.filter((e, i) => !bad.has(i)) }, m.edges.filter((e, i) => bad.has(i))]; };

test('read(write(model)) equals the model, its defaults filled in, for 500 generated models in the subset', needs, async () => {
  let left = 0, saidUndrawn = 0;
  for (let seed = 1; seed <= 500; seed++) {
    const [m] = scoped(generated(seed)), [w, back] = await roundTrip(m);
    left += m.nodes.filter(n => DEFAULTS[n.type] && Object.keys(DEFAULTS[n.type]).some(k => !(n.props && k in n.props))).length;
    assert.deepEqual(w.report, [], `seed ${seed}`);
    // a line the diagram keeps and does not draw (a message flow between two pools, a line from a boundary event to its own
    // activity) is said, and nothing else (audit 27)
    const by = new Map(m.nodes.map(n => [n.id, n])), on = x => (x.type === 'bpmn.BoundaryEvent' && x.props && x.props.attachedTo) || null;
    const undrawn = m.edges.filter(e => { const a = by.get(e.from), b = by.get(e.to); return (e.type === 'bpmn.MessageFlow' && a.type === 'bpmn.Participant' && b.type === 'bpmn.Participant')
      || ((on(a) || on(b)) && (on(a) || a.id) === (on(b) || b.id)); }).map(e => e.id);
    assert.deepEqual(back.report.filter(x => x !== R5 && x.message !== R5.message), back.report.filter(x => undrawn.includes(x.line) && x.status === 'weakened' && /: kept, not drawn/.test(x.message)), `seed ${seed}\n${w.xml}`);
    assert.deepEqual(back.report.filter(x => x.status === 'weakened').map(x => x.line).sort(), undrawn.sort(), `seed ${seed}`);
    saidUndrawn += undrawn.length;
    assert.deepEqual(canon(back.model), canon(filled(m)), `seed ${seed}\n${w.xml}`);
  }
  assert.ok(saidUndrawn > 20, saidUndrawn); // the generated models hold such lines often enough to test the report
  assert.ok(left > 100, left); // the generated models leave defaults out often enough to test the filling
});

test('an id that is not an XML name is written escaped, the model\'s id in umlimator:id; a view\'s id apart from the nodes\'', needs, async () => {
  const m = { schemaVersion: 2, root: 'a', nodes: [{ id: '1 a', type: 'bpmn.Task', props: { taskType: 'none' } }, { id: '_1_20_a', type: 'bpmn.Task', props: { taskType: 'none' } },
    { id: 'a', type: 'bpmn.Group' }], edges: [], views: [{ id: 'a', diagram: 'bpmn', parent: null, nodeIds: ['1 a', '_1_20_a', 'a'] }] };
  const [w, back] = await roundTrip(m);
  assert.match(w.xml, /<bpmn:task id="_1_20_a-2" umlimator:id="1 a" \/>/);
  assert.match(w.xml, /<bpmn:task id="_1_20_a" \/>/);
  assert.match(w.xml, /<bpmndi:BPMNDiagram id="_a" umlimator:id="a">/);
  assert.deepEqual(canon(back.model), canon(m));
});

test('tests/import/descriptive.bpmn: every row of Table 2.1 and the extras, read as the note maps them, and the report pinned (R1, R3)', needs, async () => {
  const xml = file('import/descriptive.bpmn'), { model, report } = await read(xml, BpmnModdle());
  assert.deepEqual(report, [{ line: 'Message_return', status: 'skipped', message: 'Message outside the subset: kept under ext.bpmn, not read' }, R5]);
  assert.deepEqual(model.ext, { bpmn: { skipped: [{ element: { $type: 'bpmn:Message', id: 'Message_return', name: 'Return request' } }] } });
  const node = id => model.nodes.find(n => n.id === id), edge = id => model.edges.find(e => e.id === id);
  assert.equal(model.title, 'Returns');
  // participant (a black-box pool, and one with its process named); laneSet, nested, an empty lane among them
  assert.deepEqual(node('customer'), { id: 'customer', type: 'bpmn.Participant', label: 'Customer' });
  assert.deepEqual(node('shop').props, { processRef: 'Process_returns' });
  assert.deepEqual(node('shop').members, [{ id: 'desk', type: 'bpmn.Lane', label: 'Returns desk', props: { documentation: 'Staffed 9 to 5' } },
    { id: 'desk-front', type: 'bpmn.Lane', label: 'Front', parent: 'desk' }, { id: 'desk-back', type: 'bpmn.Lane', label: 'Back', parent: 'desk' },
    { id: 'store', type: 'bpmn.Lane', label: 'Store room' }]);
  assert.deepEqual(['check-date', 'in-time', 'slow', 'form', 'opened'].map(id => node(id).parent), ['desk-front', 'desk', 'store', 'shop', 'inspect']);
  // tasks, sub-processes expanded and collapsed, call activity, data, annotation, group, documentation
  assert.deepEqual(['refuse', 'check-date', 'photograph'].map(id => node(id).props.taskType), ['none', 'user', 'service']);
  assert.deepEqual(node('check-date').props, { taskType: 'user', documentation: 'Against the delivery date on the order', categoryValueRef: ['group-checks'] });
  assert.deepEqual([node('inspect').opensView, node('restock').opensView], [undefined, 'restock-view']);
  assert.deepEqual(node('tell-customer'), { id: 'tell-customer', type: 'bpmn.CallActivity', label: 'Refund the customer', parent: 'desk', props: { calledElement: 'Refund' } });
  assert.deepEqual(node('form'), { id: 'form', type: 'bpmn.DataObject', label: 'Return form', parent: 'shop' });
  assert.deepEqual(node('crm'), { id: 'crm', type: 'bpmn.DataStoreReference', parent: 'shop', props: { dataStoreRef: 'Customer records' } });
  assert.deepEqual([node('note-policy').label, node('group-checks').label], ['30 days from delivery', 'Checks']);
  // events by kind and definition (Table 2.1; the extras of S1 and decision 21); gateways
  const ev = id => [node(id).type.slice(5), node(id).props.definition];
  assert.deepEqual(['nightly', 'request-in', 'opened', 'refunded', 'refused', 'tidied', 'reply-in', 'no-reply', 'chase', 'noted'].map(ev), [
    ['StartEvent', 'timer'], ['StartEvent', 'message'], ['StartEvent', 'none'], ['EndEvent', 'message'], ['EndEvent', 'terminate'], ['EndEvent', 'none'],
    ['IntermediateCatchEvent', 'message'], ['IntermediateCatchEvent', 'timer'], ['IntermediateThrowEvent', 'message'], ['IntermediateThrowEvent', 'none']]);
  assert.deepEqual([node('slow').props, node('late').props], [{ definition: 'timer', attachedTo: 'inspect', cancelActivity: true }, { definition: 'message', attachedTo: 'inspect', cancelActivity: false }]);
  assert.deepEqual([node('in-time').type, node('split').type], ['bpmn.ExclusiveGateway', 'bpmn.ParallelGateway']);
  // flows, associations both kinds
  assert.deepEqual(edge('f-yes'), { id: 'f-yes', type: 'bpmn.SequenceFlow', from: 'in-time', to: 'split', label: 'yes' });
  assert.deepEqual([edge('m-request'), edge('m-refund').to], [{ id: 'm-request', type: 'bpmn.MessageFlow', from: 'customer', to: 'request-in', label: 'Return request' }, 'customer']);
  assert.deepEqual(edge('a-policy'), { id: 'a-policy', type: 'bpmn.Association', from: 'note-policy', to: 'check-date', props: { direction: 'one' } });
  assert.deepEqual(['d-form-out', 'd-form-in', 'd-crm-write'].map(id => [edge(id).from, edge(id).to]), [['request-in', 'form'], ['form', 'check-date'], ['inspect', 'crm']]);
  assert.equal(model.edges.length, 32);
  // views: a diagram each, the expanded sub-process's contents in the first, the collapsed one's in its own
  assert.deepEqual(model.views.map(v => [v.id, v.title, v.parent, v.subject, v.nodeIds.length]), [['returns', 'Returns', null, undefined, 30], ['restock-view', 'Restock', 'returns', 'restock', 3]]);
  assert.equal(model.root, 'returns');
  assert.deepEqual((await read(xml, BpmnModdle())).model, model); // the same file, the same ids (R3)
});

test('tests/import/weakened.bpmn: conditions, send and receive tasks and a timer\'s time read as plain, each reported weakened and kept; the default read as props.default', needs, async () => {
  const { model, report } = await read(file('import/weakened.bpmn'), BpmnModdle());
  const w = (line, message) => ({ line, status: 'weakened', message: `${message}: kept under ext.bpmn, read as plain` });
  assert.deepEqual(report, [{ line: 'approve', status: 'skipped', message: 'process approve, in no pool: its elements are read in no pool, its id not kept' }, w('wait-form', 'a receive task'), w('ask-manager', 'a send task'),
    w('an-hour', 'a timer\'s timeDuration'), w('f-short', 'a condition'),
    { line: '', status: 'skipped', message: 'no diagram interchange: every element is in one view, process' }]);
  const node = id => model.nodes.find(n => n.id === id), edge = id => model.edges.find(e => e.id === id);
  assert.deepEqual([node('wait-form').props, node('wait-form').ext, node('ask-manager').ext], [{ taskType: 'none' }, { bpmn: { task: 'receive' } }, { bpmn: { task: 'send' } }]);
  assert.deepEqual([node('days').ext, node('days').props, edge('f-short').ext, edge('f-long').ext, node('an-hour').ext], [undefined, { default: 'f-long' }, { bpmn: { condition: '${days <= 3}' } }, undefined, { bpmn: { timer: { timeDuration: 'PT1H' } } }]);
  // what gateway-flows and flow-start (4b.3) read: the gateway keeps both flows out, each task its flow in
  assert.deepEqual(model.edges.filter(e => e.from === 'days').map(e => [e.type, e.to, e.label]), [['bpmn.SequenceFlow', 'approve-short', 'up to 3'], ['bpmn.SequenceFlow', 'ask-manager', 'more']]);
  assert.ok(['wait-form', 'approve-short', 'ask-manager'].every(t => model.edges.some(e => e.to === t && e.type === 'bpmn.SequenceFlow')));
  // written plain, and the writer says what it leaves
  const back = await write(model, 'process', null, BpmnModdle());
  assert.doesNotMatch(back.xml, /conditionExpression|sendTask|receiveTask|timeDuration/);
  assert.match(back.xml, /<bpmn:exclusiveGateway id="days" name="How many days\?" default="f-long" \/>/); // the default written back
  assert.deepEqual(back.report.map(x => `${x.line}: ${x.message}`), ['wait-form: what it keeps under ext.bpmn: not written',
    'ask-manager: what it keeps under ext.bpmn: not written', 'an-hour: what it keeps under ext.bpmn: not written', 'f-short: what it keeps under ext.bpmn: not written']);
});

test('the diagram interchange is written from the geometry given, and moddle reads it back; other views on a plain grid', needs, async () => {
  const geo = { nodes: [{ id: 'bp-bookshop', x: 10, y: 300, w: 900, h: 400 }, { id: 'bp-sales', x: 40, y: 300, w: 870, h: 200 }, { id: 'bp-take-payment', x: 120, y: 340, w: 100, h: 64 },
    { id: 'payment-timeout', x: 154, y: 388, w: 32, h: 32 }, { id: 'not-paid', x: 300, y: 352, w: 40, h: 40 }],
  edges: [{ id: 'f-timeout', pts: [[170, 420], [170, 440], [320, 440], [320, 392]] }] };
  const { xml, report } = await write(example, 'order-to-shipment', geo, BpmnModdle());
  assert.deepEqual(report, []);
  const { rootElement: defs, warnings } = await BpmnModdle().fromXML(xml);
  assert.deepEqual(warnings, []);
  const [main, inner] = defs.diagrams, shapes = d => new Map(d.plane.planeElement.filter(x => x.$type === 'bpmndi:BPMNShape').map(x => [x.bpmnElement.id, x]));
  const box = x => { const b = x.bounds; return { x: b.x, y: b.y, w: b.width, h: b.height }; };
  for (const g of geo.nodes) assert.deepEqual(box(shapes(main).get(g.id)), { x: g.x, y: g.y, w: g.w, h: g.h }, g.id);
  const edge = main.plane.planeElement.find(x => x.bpmnElement && x.bpmnElement.id === 'f-timeout');
  assert.deepEqual(edge.waypoint.map(p => [p.x, p.y]), geo.edges[0].pts);
  assert.deepEqual(['bp-shopper', 'bp-bookshop', 'bp-sales', 'bp-warehouse'].map(id => shapes(main).get(id).isHorizontal), [true, true, true, true]);
  assert.equal(shapes(main).get('pick-pack').isExpanded, false);
  assert.equal(main.plane.bpmnElement.$type, 'bpmn:Collaboration');
  assert.equal(inner.plane.bpmnElement.id, 'pick-pack');
  // a shape no geometry gives, and every shape of another view, sits on the grid; a line between shapes has two points
  assert.deepEqual(box(shapes(inner).get('picking-starts')), { x: 40, y: 40, w: 36, h: 36 });
  assert.deepEqual(box(shapes(inner).get('pick-books')), { x: 220, y: 40, w: 100, h: 80 });
  assert.deepEqual(inner.plane.planeElement.find(x => x.bpmnElement.id === 'f-pick').waypoint.map(p => [p.x, p.y]), [[58, 58], [270, 80]]);
  assert.equal(main.plane.planeElement.filter(x => x.$type === 'bpmndi:BPMNEdge').length, 26); // every line of the view but the sub-process's own
  // an expanded sub-process: the view lists what it holds
  const open = { ...example, views: [{ ...example.views[0], nodeIds: [...example.views[0].nodeIds, 'picking-starts'] }] };
  const opened = await BpmnModdle().fromXML((await write(open, 'order-to-shipment', null, BpmnModdle())).xml);
  assert.equal(shapes(opened.rootElement.diagrams[0]).get('pick-pack').isExpanded, true);
});

test('the writer reports what it does not write: other diagrams, ext.bpmn, a line BPMN has no place for, a field outside row 24', needs, async () => {
  const m = { schemaVersion: 2, root: 'v', ext: { bpmn: { skipped: [{ element: { $type: 'bpmn:Message' } }] } },
    nodes: [{ id: 'c', type: 'uml.Class' }, { id: 's', type: 'bpmn.StartEvent', props: { definition: 'terminate', colour: 'red' }, kind: 'x' },
      { id: 't', type: 'bpmn.Task', props: { taskType: 'none' } }, { id: 'd', type: 'bpmn.DataObject' }, { id: 'u', type: 'bpmn.Mystery' }],
    edges: [{ id: 'e1', type: 'bpmn.DataAssociation', from: 'd', to: 's' }, { id: 'e2', type: 'bpmn.MessageFlow', from: 's', to: 't' },
      { id: 'e3', type: 'bpmn.Association', from: 't', to: 'd', label: 'x' }, { id: 'e4', type: 'bpmn.SequenceFlow', from: 's', to: 'gone' }],
    views: [{ id: 'v', diagram: 'bpmn', parent: null, nodeIds: ['s', 't', 'd'], direction: 'down' }, { id: 'w', diagram: 'uml.class', nodeIds: ['c'] }] };
  const { xml, report } = await write(m, 'v', null, BpmnModdle());
  assert.deepEqual(report.map(x => `${x.line}: ${x.message}`), [': elements of other diagrams (1): not written', ': views of other diagrams (1): not written',
    ': what the model keeps under ext.bpmn (elements a reader skipped): not written', 's: kind: not written', 's: props.colour: not written',
    's: the definition terminate, which a StartEvent may not take: not written', 'u: bpmn.Mystery, outside the subset: not written',
    'e1: a data association against BPMN\'s direction (data-ends): not written', 'e2: a message flow in a model with no participant: not written',
    'e3: label, which BPMN gives no association: not written', 'e4: bpmn.SequenceFlow whose target is not written: not written', 'v: the view\'s direction: not written']);
  assert.ok(report.every(x => x.status === 'skipped'));
  assert.match(xml, /<bpmn:startEvent id="s" \/>/);
});

test('audit 44: a call activity\'s calledElement, a data store\'s dataStoreRef or a documentation that is not text is reported as not written, never dropped without a word', needs, async () => {
  for (const odd of [{ name: 'Pick and pack' }, ['Orders', '<x/>'], 7, true, { href: 'https://zq.invalid/' }]) {
    const m = structuredClone(example), node = id => m.nodes.find(n => n.id === id);
    node('bp-ship').props.calledElement = odd; node('bp-stock').props = { dataStoreRef: odd }; node('bp-bookshop').props = { documentation: odd };
    const [w] = await roundTrip(m);
    assert.deepEqual(w.report.map(x => `${x.line}: ${x.message}`), ['bp-bookshop: props.documentation, which is not text: not written',
      'bp-ship: props.calledElement, which is not text: not written', 'bp-stock: props.dataStoreRef, which is not text: not written'], JSON.stringify(odd));
    assert.doesNotMatch(w.xml, /calledElement=|dataStoreRef=|zq\.invalid|\[object Object\]/);
  }
  // text is written as before, and an empty one is none
  const m = structuredClone(example); m.nodes.find(n => n.id === 'bp-stock').props = { dataStoreRef: 'Orders' }; m.nodes.find(n => n.id === 'bp-ship').props.calledElement = '';
  const [w] = await roundTrip(m); assert.deepEqual(w.report, []); assert.match(w.xml, /dataStoreRef="/); assert.doesNotMatch(w.xml, /calledElement=/);
});

test('the writer reports what a reader would read back otherwise, and writes a cycle of lanes at the top (§12.5)', needs, async () => {
  const pool = (id, props, members) => ({ id, type: 'bpmn.Participant', ...(props ? { props } : {}), ...(members ? { members } : {}) });
  const task = (id, more = {}) => ({ id, type: 'bpmn.Task', props: { taskType: 'none' }, ...more });
  const m = { schemaVersion: 2, root: 'w', nodes: [
    pool('P', null, [{ id: 'L1', type: 'bpmn.Lane', parent: 'L2' }, { id: 'L2', type: 'bpmn.Lane', parent: 'L1' }, { id: 'L3', type: 'bpmn.Lane', parent: 'L1' }]),
    pool('Q', { processRef: 'X' }), pool('R', { processRef: 'X' }), pool('S', { processRef: 'S-process-2' }), pool('T', { processRef: 'T-process' }),
    task('t', { parent: 'L1', props: { taskType: 'none', calledElement: 'x', attachedTo: 't', processRef: 'y', definition: 'none', dataStoreRef: 'z', cancelActivity: false } }),
    { id: 'g', type: 'bpmn.ExclusiveGateway', props: { taskType: 'user' } }, { id: 'grp', type: 'bpmn.Group', parent: 'L3', props: { categoryValueRef: ['grp'] } },
    { id: 'sp', type: 'bpmn.SubProcess' }, { id: 'sq', type: 'bpmn.SubProcess', opensView: 'v' }, task('lost')],
  edges: [{ id: 'f', type: 'bpmn.SequenceFlow', from: 't', to: 'g', props: { categoryValueRef: ['grp'] } }],
  views: [{ id: 'v', diagram: 'bpmn', parent: null, nodeIds: ['P', 'Q', 'R', 'S', 'T', 't', 'g', 'grp', 'sp', 'sq', 'L1'] },
    { id: 'w', diagram: 'bpmn', parent: null, nodeIds: [] }, { id: 'in-sp', diagram: 'bpmn', parent: 'w', subject: 'sp', nodeIds: [] },
    { id: 'in-t', diagram: 'bpmn', parent: 'v', subject: 't', nodeIds: [] }] };
  const many = Array.from({ length: 1200 }, (_, k) => task(`k${k}`, { props: { taskType: 'none', colour: 'red' } }));
  const [w, back] = await roundTrip(m), at = x => `${x.line}: ${x.message}`;
  assert.deepEqual(w.report.map(at), [
    't: props.calledElement: not written', 't: props.attachedTo: not written', 't: props.processRef: not written', 't: props.definition: not written',
    't: props.dataStoreRef: not written', 't: props.cancelActivity: not written', 'g: props.taskType: not written', 'grp: props.categoryValueRef: not written',
    'L1: parent L2, which leads round to this lane (written at the top of its pool): not written', 'L2: parent L1, which leads round to this lane (written at the top of its pool): not written',
    'R: props.processRef X, an id already taken (written as X-2): not written', 'S: props.processRef S-process-2, which a reader takes for S-process made unique: not written',
    'grp: parent L3, a lane, which BPMN gives no Group (written in its pool): not written', 'f: props.categoryValueRef: not written',
    'v: the view\'s node L1, which is no element written: not written', 'in-sp: the view\'s parent w (a reader takes v from its subject): not written',
    'in-t: the view\'s subject t, which is no sub-process written: not written', 'in-t: the view\'s parent v (a reader takes null from its subject): not written',
    'sp: opensView none (a reader takes in-sp, the first view with it as subject): not written', 'sq: opensView v (a reader takes null, the first view with it as subject): not written',
    'lost: in no view (a reader puts it in the first, w): not written']);
  // the root's diagram first; the lanes of a cycle at the top of their pool, their flow nodes named, L3 under L1
  assert.equal(back.model.root, 'w');
  assert.deepEqual(back.model.nodes.find(n => n.id === 'P').members, [{ id: 'L1', type: 'bpmn.Lane' }, { id: 'L3', type: 'bpmn.Lane', parent: 'L1' }, { id: 'L2', type: 'bpmn.Lane' }]);
  assert.deepEqual(['t', 'grp'].map(id => back.model.nodes.find(n => n.id === id).parent), ['L1', 'P']);
  assert.doesNotMatch(w.xml, /undefined/);
  // the writer's report, as the reader's, lists BX_MAX items and counts the rest in one
  const big = await write({ schemaVersion: 2, root: 'v', nodes: many, edges: [], views: [{ id: 'v', diagram: 'bpmn', parent: null, nodeIds: many.map(n => n.id) }] }, 'v', null, BpmnModdle());
  assert.deepEqual([big.report.length, big.report.at(-1).message], [1001, '200 more items like these: not listed']);
});

test('the reader says what it does not read: a host not read, a sub-process\'s lanes, an activity\'s own data, a line\'s groups', needs, async () => {
  const { model, report } = await read(`<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" id="d" targetNamespace="x">
    <category id="c"><categoryValue id="cv" value="G" /></category>
    <process id="p"><adHocSubProcess id="ah" /><boundaryEvent id="b" attachedToRef="ah"><timerEventDefinition /></boundaryEvent>
      <task id="t"><ioSpecification id="io" /><property id="pr" /></task><task id="u" />
      <sequenceFlow id="f" sourceRef="t" targetRef="u" categoryValueRef="cv" /><group id="g" categoryValueRef="cv" />
      <subProcess id="sp"><laneSet id="ls"><lane id="l" /></laneSet></subProcess></process></definitions>`, BpmnModdle());
  assert.deepEqual(report.map(x => `${x.line} ${x.status}: ${x.message}`), ['p skipped: process p, in no pool: its elements are read in no pool, its id not kept', 'ah skipped: AdHocSubProcess outside the subset: kept under ext.bpmn, not read',
    'io skipped: InputOutputSpecification outside the subset: kept under ext.bpmn, not read', 'pr skipped: Property outside the subset: kept under ext.bpmn, not read',
    'ls skipped: LaneSet of a sub-process: kept under ext.bpmn, not read', 'b skipped: BoundaryEvent whose host ah is not read: kept under ext.bpmn, not read',
    'f skipped: its groups (categoryValueRef, which row 24 gives no line): kept under ext.bpmn, not read', ' skipped: no diagram interchange: every element is in one view, process']);
  assert.equal(model.nodes.find(n => n.id === 'b'), undefined);
  assert.deepEqual(model.edges[0].ext, { bpmn: { categoryValueRef: ['cv'] } });
  assert.deepEqual(model.ext.bpmn.skipped.map(x => [x.parent, x.element.id]), [[undefined, 'ah'], ['t', 'io'], ['t', 'pr'], ['sp', 'ls'], [undefined, 'b']]);
});

// audit 63: a boundary event whose host is not read (a scriptTask, a gateway, none) was kept with no attachedTo, which validate()
// takes for an error: it is kept whole under ext.bpmn, what was said of it as read unsaid, and its lines go as lines to an end not read
test('a boundary event whose host is not read is kept under ext.bpmn, its lines too, and the model is valid', needs, async () => {
  const { model, report } = await read(`<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:x="urn:x" id="d" targetNamespace="x">
    <process id="p"><startEvent id="s" /><scriptTask id="calc" /><task id="t" /><exclusiveGateway id="g" /><endEvent id="e" />
      <boundaryEvent id="slow" name="Too slow" attachedToRef="calc" x:foo="1"><extensionElements><x:y /></extensionElements><timerEventDefinition><timeDuration>PT1H</timeDuration></timerEventDefinition></boundaryEvent>
      <boundaryEvent id="gb" attachedToRef="g"><messageEventDefinition /></boundaryEvent><boundaryEvent id="lost"><timerEventDefinition /></boundaryEvent>
      <boundaryEvent id="ok" attachedToRef="t"><timerEventDefinition /></boundaryEvent>
      <sequenceFlow id="f1" sourceRef="s" targetRef="t" /><sequenceFlow id="f2" sourceRef="slow" targetRef="e" /><sequenceFlow id="f3" sourceRef="ok" targetRef="e" /></process></definitions>`, BpmnModdle());
  assert.deepEqual(model.nodes.map(n => n.id), ['s', 't', 'g', 'e', 'ok']);
  assert.deepEqual(model.nodes.find(n => n.id === 'ok').props, { definition: 'timer', cancelActivity: true, attachedTo: 't' });
  assert.deepEqual(model.edges.map(e => e.id), ['f1', 'f3']);
  assert.deepEqual(model.ext.bpmn.skipped.map(x => [x.parent, x.element.id]), [[undefined, 'calc'], [undefined, 'slow'], [undefined, 'gb'], [undefined, 'lost'], [undefined, 'f2']]);
  assert.deepEqual(report.filter(x => !/no pool|interchange/.test(x.message)).map(x => `${x.line}: ${x.message}`), ['calc: ScriptTask outside the subset: kept under ext.bpmn, not read',
    'slow: BoundaryEvent whose host calc is not read: kept under ext.bpmn, not read', 'gb: BoundaryEvent whose host g is not read: kept under ext.bpmn, not read',
    'lost: BoundaryEvent on no host: kept under ext.bpmn, not read', 'f2: SequenceFlow whose source is not read: kept under ext.bpmn, not read']);
  assert.deepEqual(validate(model).filter(p => p.level === 'error'), []);
});

test('neither function throws: no moddle, not text, a moddle that throws, a model that is not one', async () => {
  const none = { line: '', status: 'skipped', message: 'no bpmn-moddle instance given (npm install bpmn-moddle@10.3.1): nothing read' };
  assert.deepEqual(await read('<definitions/>', null), { model: { schemaVersion: 2, nodes: [], edges: [], views: [] }, report: [none] });
  assert.deepEqual((await read(42, {})).report, [{ line: '', status: 'skipped', message: 'not text: nothing read' }]);
  const boom = { fromXML: async () => { throw new RangeError('Maximum call stack size exceeded'); }, create: () => { throw new Error('no'); } };
  assert.deepEqual((await read('<x/>', boom)).report, [{ line: '', status: 'skipped', message: 'the file could not be read (Maximum call stack size exceeded): nothing read' }]);
  assert.deepEqual(await write({ nodes: [{ id: 't', type: 'bpmn.Task' }] }, null, null, boom), { xml: '', report: [{ line: '', status: 'skipped', message: 'the model (no): not written' }] });
  assert.deepEqual((await write({}, null, null, undefined)).report, [{ line: '', status: 'skipped', message: 'no bpmn-moddle instance given (npm install bpmn-moddle@10.3.1): not written' }]);
  assert.equal((await read(`<definitions>${' '.repeat(1 << 20)}</definitions>`, boom)).report[0].message, `over ${1 << 20} characters: nothing read (R2)`);
});

// in this process's CPU time, a slow run tried twice more, its best kept (a cold or busy runner is several times slower)
const cpu = async f => { const c = process.cpuUsage(), out = await f(), u = process.cpuUsage(c); return [out, (u.user + u.system) / 1000]; };
const best = async f => { let [out, ms] = await cpu(f); for (let i = 0; i < 2 && ms >= 1000; i++) ms = Math.min(ms, (await cpu(f))[1]); return [out, ms]; };
const NS = 'xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" id="defs" targetNamespace="http://example.com/bpmn/hostile"';

test('hostile files are read or refused in under a second each, and never throw (R2) (timed)', needs, async () => {
  const hostile = Object.fromEntries(readdirSync(new URL('import/hostile/', import.meta.url)).map(f => [f, file(`import/hostile/${f}`)]));
  const flows = n => Array.from({ length: n }, (_, k) => `<sequenceFlow id="f${k}" sourceRef="a" targetRef="b" />`).join('');
  hostile['over-1-mib (made here)'] = `<definitions ${NS}><process id="p">${' '.repeat(1 << 20)}</process></definitions>`;
  hostile['10000-levels (made here)'] = `<definitions ${NS}><process id="p">${Array.from({ length: 10000 }, (_, k) => `<subProcess id="s${k}">`).join('')}${'</subProcess>'.repeat(10000)}</process></definitions>`;
  const many = `<definitions ${NS}><process id="p"><task id="a" /><task id="b" />${flows(18500)}</process></definitions>`;
  hostile['many-references (made here)'] = many;
  // as many diagrams as sub-processes, each one's plane, and one diagram showing them all: just under 1 MiB, linear
  const n = 7300, subs = Array.from({ length: n }, (_, k) => `<subProcess id="s${k}" />`).join('');
  hostile['many-views (made here)'] = `<definitions ${NS} xmlns:di="http://www.omg.org/spec/BPMN/20100524/DI"><process id="p">${subs}</process>${Array.from({ length: n }, (_, k) =>
    `<di:BPMNDiagram id="d${k}"><di:BPMNPlane bpmnElement="s${k}" /></di:BPMNDiagram>`).join('')}<di:BPMNDiagram id="all"><di:BPMNPlane bpmnElement="p">${Array.from({ length: n }, (_, k) =>
    `<di:BPMNShape bpmnElement="s${k}" />`).join('')}</di:BPMNPlane></di:BPMNDiagram></definitions>`;
  assert.ok(hostile['many-views (made here)'].length < 1 << 20 && hostile['many-views (made here)'].length > 0.9 * (1 << 20));
  assert.ok(many.length < 1 << 20 && many.length > 0.9 * (1 << 20), many.length);
  const said = {};
  for (const [name, xml] of Object.entries(hostile)) {
    const [r, ms] = await best(() => read(xml, BpmnModdle()));
    console.log(`${name}: ${ms.toFixed(0)} ms CPU (target and ceiling 1000 ms)`);
    assert.ok(ms < 1000, `${name}: ${ms} ms`);
    assert.ok(r.report.length <= 1001);
    said[name] = r;
  }
  const msgs = name => said[name].report.map(x => `${x.line} ${x.status}: ${x.message}`);
  assert.deepEqual(msgs('over-1-mib (made here)'), [` skipped: over ${1 << 20} characters: nothing read (R2)`]);
  assert.deepEqual(msgs('entities.bpmn'), [' skipped: unparsable content ]>: non-whitespace outside of root node: not read', 'p skipped: process p, in no pool: its elements are read in no pool, its id not kept', ' skipped: no diagram interchange: every element is in one view, process']);
  assert.deepEqual(said['entities.bpmn'].model.nodes.map(n => n.label), ['&e;', 'Plain']); // never expanded
  assert.deepEqual(msgs('dangling.bpmn'), ['b skipped: unresolved reference <nowhere>: not read', 'f skipped: unresolved reference <nowhere>: not read',
    's skipped: unresolved reference <ghost>: not read', 'p skipped: process p, in no pool: its elements are read in no pool, its id not kept', 'b skipped: BoundaryEvent on no host: kept under ext.bpmn, not read',
    'f skipped: SequenceFlow whose target is not read: kept under ext.bpmn, not read', R5.line + ' skipped: ' + R5.message]);
  assert.deepEqual(msgs('no-di.bpmn'), ['p skipped: process p, in no pool: its elements are read in no pool, its id not kept', ' skipped: no diagram interchange: every element is in one view, process']);
  assert.deepEqual(said['no-di.bpmn'].model.views, [{ id: 'process', diagram: 'bpmn', parent: null, nodeIds: ['s', 't', 'e'] }]);
  assert.deepEqual(msgs('unknown-namespace.bpmn'), [' skipped: unparsable content <x:settings> detected: not read', ' skipped: unparsable content <x:robot> detected: not read',
    ' skipped: the attribute x:flavour: not read', 'p skipped: process p, in no pool: its elements are read in no pool, its id not kept', 'p skipped: the attribute x:owner: not read', 't skipped: the attribute x:retries: not read',
    't skipped: ExtensionElements (an extension): kept under ext.bpmn, not read', ' skipped: no diagram interchange: every element is in one view, process']);
  const deep = said['10000-levels (made here)'];
  assert.ok(deep.model.nodes.length === 10000 || deep.report.some(x => /could not be read/.test(x.message)), deep.report.slice(0, 3));
  const lots = said['many-references (made here)'];
  assert.deepEqual([lots.model.nodes.length, lots.model.edges.length], [2, 18500]);
  const views = said['many-views (made here)'].model.views;
  assert.deepEqual([views.length, views[0].parent, views[0].subject, views.at(-1).id], [7301, 'all', 's0', 'all']);
});

test('500 elements are read and written in time, each way (P1) (timed)', needs, async () => {
  const nodes = [{ id: 'pool', type: 'bpmn.Participant', members: [{ id: 'l1', type: 'bpmn.Lane' }, { id: 'l2', type: 'bpmn.Lane' }] }], edges = [];
  for (let k = 0; k < 250; k++) nodes.push({ id: `t${k}`, type: 'bpmn.Task', label: `Task ${k}`, parent: k % 2 ? 'l1' : 'l2', props: { taskType: 'none' } });
  for (let k = 1; k < 250; k++) edges.push({ id: `f${k}`, type: 'bpmn.SequenceFlow', from: `t${k - 1}`, to: `t${k}` });
  const m = { schemaVersion: 2, root: 'v', nodes, edges, views: [{ id: 'v', diagram: 'bpmn', parent: null, nodeIds: nodes.map(n => n.id) }] };
  const moddle = BpmnModdle();
  await write(m, 'v', null, moddle); // warm-up
  const [w, writeMs] = await best(() => write(m, 'v', null, moddle));
  const [r, readMs] = await best(() => read(w.xml, moddle));
  console.log(`500 elements: written in ${writeMs.toFixed(0)} ms, read in ${readMs.toFixed(0)} ms CPU (target 100 ms, ceiling 1000 ms)`);
  assert.ok(writeMs < 1000 && readMs < 1000, `${writeMs} ${readMs}`);
  assert.deepEqual(canon(r.model), canon(m));
});

test('an extension on the definitions, a collaboration, a process, a lane or a line is reported and kept (audit 1)', needs, async () => {
  const x = '<extensionElements><x:prop xmlns:x="urn:x" k="v"/></extensionElements>';
  const { model, report } = await read(`<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" id="d">${x}
    <collaboration id="c">${x}<participant id="pool" processRef="p"/></collaboration>
    <process id="p">${x}<laneSet id="ls"><lane id="lane">${x}<flowNodeRef>a</flowNodeRef></lane></laneSet>
      <task id="a"/><task id="b"/><sequenceFlow id="f" sourceRef="a" targetRef="b">${x}</sequenceFlow></process></definitions>`, BpmnModdle());
  assert.deepEqual(report.filter(r => /extension/.test(r.message)).length, 5);
  assert.deepEqual(model.ext.bpmn.skipped.map(s => s.parent ?? null), [null, null, 'lane', 'pool', 'f']);
});

test('an umlimator:id holding "->" is read with "-" and said; a blank one is the file\'s id (audit 1)', needs, async () => {
  const { model, report } = await read(`<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:u="https://zintaen.github.io/umlimator/bpmn" id="d">
    <process id="p"><task id="t1" u:id="a->b"/><task id="t2" u:id=" "/><sequenceFlow id="f" u:id="b->>c" sourceRef="t1" targetRef="t2"/></process></definitions>`, BpmnModdle());
  assert.deepEqual([model.nodes.map(n => n.id), model.edges.map(e => e.id)], [['a-b', 't2'], ['b-c']]);
  assert.equal(report.filter(r => r.status === 'weakened').length, 2);
});

test('the writer reports an empty label, a model.ext key but bpmn, and a lane whose parent is in another pool, written at the top of its own (audit 1, backlog 4b.4)', needs, async () => {
  const m = { schemaVersion: 2, root: 'v', ext: { camunda: { x: 1 } },
    nodes: [{ id: 'p1', type: 'bpmn.Participant', label: 'A', members: [{ id: 'l1', type: 'bpmn.Lane', label: 'L1' }] },
      { id: 'p2', type: 'bpmn.Participant', label: 'B', members: [{ id: 'l2', type: 'bpmn.Lane', label: 'L2', parent: 'l1' }] },
      { id: 't', type: 'bpmn.Task', label: '', parent: 'l2', props: { taskType: 'none' } }],
    edges: [], views: [{ id: 'v', diagram: 'bpmn', parent: null, nodeIds: ['p1', 'p2', 't'] }] };
  const [w, back] = await roundTrip(m);
  assert.deepEqual(w.report.map(x => `${x.line}: ${x.message}`), [': what the model keeps under ext.camunda: not written', 't: an empty label, which a reader reads as none: not written',
    'l2: parent l1, which is no lane of its pool (written at the top of its pool): not written']);
  assert.equal(back.model.nodes.find(n => n.id === 't').parent, 'l2');
});

test('sub-processes nested 3,000 deep are written unindented, in linear size, and read back (audit 1, R2)', needs, async () => {
  const nodes = Array.from({ length: 3000 }, (_, k) => ({ id: `s${k}`, type: 'bpmn.SubProcess', ...(k ? { parent: `s${k - 1}` } : {}) }));
  const w = await write({ schemaVersion: 2, root: 'v', nodes, edges: [], views: [{ id: 'v', diagram: 'bpmn', parent: null, nodeIds: nodes.map(n => n.id) }] }, 'v', null, BpmnModdle());
  assert.ok(w.xml.length < 1 << 20, `${w.xml.length} characters`);
  assert.equal((await read(w.xml, BpmnModdle())).model.nodes.length, 3000);
});

test('a taskType or direction outside row 24 ("constructor" among them) is reported, the rest written; a data input association\'s second source is said and kept (audit 2)', needs, async () => {
  for (const [k, v] of [['taskType', 'toString'], ['taskType', 'constructor'], ['direction', 'constructor'], ['direction', 'foo']]) {
    const m = { schemaVersion: 2, root: 'v', nodes: [{ id: 't', type: 'bpmn.Task', label: 'Pack', ...(k === 'taskType' ? { props: { taskType: v } } : {}) }, { id: 'n', type: 'bpmn.TextAnnotation', label: 'note' }],
      edges: [{ id: 'a', type: 'bpmn.Association', from: 'n', to: 't', ...(k === 'direction' ? { props: { direction: v } } : {}) }], views: [{ id: 'v', diagram: 'bpmn', parent: null, nodeIds: ['t', 'n'] }] };
    const [w, back] = await roundTrip(m);
    assert.deepEqual([w.report.map(x => `${x.line}: ${x.message}`), back.model.nodes.length, back.model.edges[0].props], [[`${k === 'taskType' ? 't' : 'a'}: props.${k} ${v}: not written`], 2, undefined], `${k} ${v}`);
  }
  const { model, report } = await read(`<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" id="d"><process id="p"><dataObjectReference id="a" dataObjectRef="o"/>
    <dataObjectReference id="b" dataObjectRef="o"/><dataObject id="o"/><task id="t"><dataInputAssociation id="da"><sourceRef>a</sourceRef><sourceRef>b</sourceRef></dataInputAssociation></task></process></definitions>`, BpmnModdle());
  assert.deepEqual([model.edges.map(e => `${e.from}-${e.to}`), report[1].message, model.ext.bpmn.skipped[0].parent], [['a-t'], 'its sources after the first (b): kept under ext.bpmn, not read', 't']);
  // audit 17: kept, with its references (moddle's non-enumerable properties) as ids
  assert.deepEqual(model.ext.bpmn.skipped[0].element, { $type: 'bpmn:DataInputAssociation', id: 'da', sourceRef: ['a', 'b'] });
});

test('audit 17: what is kept under ext.bpmn keeps its references as ids and a foreign extension\'s children, attributes and bodies', needs, async () => {
  const flows = await read(`<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" id="d"><process id="p"><laneSet id="ls"><lane id="l"><flowNodeRef>s</flowNodeRef></lane></laneSet><startEvent id="s"/><task id="t"/>
    <inclusiveGateway id="g" default="f2"/><sequenceFlow id="f1" sourceRef="s" targetRef="g"/><sequenceFlow id="f2" sourceRef="g" targetRef="t"/></process></definitions>`, BpmnModdle());
  const kept = Object.fromEntries(flows.model.ext.bpmn.skipped.map(x => [x.element.id, x.element]));
  assert.deepEqual(kept.g, { $type: 'bpmn:InclusiveGateway', id: 'g', default: 'f2' });
  assert.deepEqual(kept.f1, { $type: 'bpmn:SequenceFlow', id: 'f1', sourceRef: 's', targetRef: 'g' });
  assert.deepEqual(kept.f2, { $type: 'bpmn:SequenceFlow', id: 'f2', sourceRef: 'g', targetRef: 't' });
  const ext = await read(`<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:camunda="http://camunda.org/schema/1.0/bpmn" id="d"><process id="p">
    <serviceTask id="t"><extensionElements><camunda:inputOutput><camunda:inputParameter name="amount">\${total}</camunda:inputParameter></camunda:inputOutput><camunda:properties><camunda:property name="retries" value="3"/></camunda:properties></extensionElements></serviceTask></process></definitions>`, BpmnModdle());
  assert.deepEqual(ext.model.ext.bpmn.skipped, [{ parent: 't', element: { $type: 'bpmn:ExtensionElements', values: [
    { $type: 'camunda:inputOutput', $children: [{ $type: 'camunda:inputParameter', name: 'amount', $body: '${total}' }] },
    { $type: 'camunda:properties', $children: [{ $type: 'camunda:property', name: 'retries', value: '3' }] }] } }]);
});

test('a BPMN attribute outside the subset, set off its default, is reported once per name; isExecutable is passed over (audit 3)', needs, async () => {
  const { report } = await read('<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" id="d" targetNamespace="x"><process id="p" isExecutable="true">'
    + '<task id="t" startQuantity="3" isForCompensation="true"/><task id="u" isForCompensation="true" startQuantity="1"/><dataObject id="o" isCollection="true"/></process></definitions>', BpmnModdle());
  assert.deepEqual(report.filter(r => r.line !== '').map(r => `${r.line} ${r.message}`), [
    'p process p, in no pool: its elements are read in no pool, its id not kept', 't the attribute startQuantity="3": not read, here or elsewhere in the file', 't the attribute isForCompensation="true": not read, here or elsewhere in the file',
    'o the attribute isCollection="true": not read, here or elsewhere in the file']);
});

test('a lane naming another process\'s flow node, and a second pool on one process, are reported; nothing moves pools (audit 5)', needs, async () => {
  const D = b => `<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" id="d" targetNamespace="x">${b}</definitions>`;
  const parents = m => Object.fromEntries(m.nodes.filter(n => n.type === 'bpmn.Task').map(n => [n.id, n.parent]));
  const a = await read(D('<collaboration id="c"><participant id="A" processRef="p"/><participant id="B" processRef="q"/></collaboration>'
    + '<process id="p"><laneSet><lane id="L"><flowNodeRef>t2</flowNodeRef></lane></laneSet><task id="t1"/></process><process id="q"><task id="t2"/></process>'), BpmnModdle());
  assert.deepEqual([parents(a.model), a.report.filter(r => r.line !== '').map(r => `${r.line} ${r.message}`)], [{ t1: 'A', t2: 'B' }, ['L flowNodeRef t2: a flow node of another process, left in its own']]);
  const b = await read(D('<collaboration id="c"><participant id="A" processRef="p"/><participant id="B" processRef="p"/></collaboration><process id="p"><task id="t"/></process>'), BpmnModdle());
  assert.deepEqual([parents(b.model), b.report.filter(r => r.line !== '').map(r => `${r.line} ${r.message}`)], [{ t: 'A' }, ["B its process p is also A's: its content is read into A"]]);
});

test('audit 8: a character XML 1.0 cannot hold (U+000B, a control character, a lone surrogate) is written as a space, said once per element', needs, async () => {
  const m = { schemaVersion: 2, root: 'v', nodes: [{ id: 't', type: 'bpmn.Task', label: 'Pay\u000bnow\uD800', props: { documentation: 'see\u0002note' } }, { id: 'a\u0001b', type: 'bpmn.Task', label: 'Ship' }],
    edges: [], views: [{ id: 'v', diagram: 'bpmn', nodeIds: ['t', 'a\u0001b'] }] };
  const w = await write(m, 'v', null, BpmnModdle());
  assert.doesNotMatch(w.xml, /[^\t\n\r\x20-퟿-�\u{10000}-\u{10FFFF}]/u);
  assert.deepEqual(w.report.map(r => `${r.line} ${r.status}`), ['t weakened', 'a\u0001b weakened']);
});

test('a blank id is said: the reader reads a blank umlimator:id as none (audit 11)', needs, async () => {
  const m = { schemaVersion: 2, root: 'v', nodes: [{ id: ' ', type: 'bpmn.Task', label: 'T' }, { id: 'e', type: 'bpmn.EndEvent' }],
    edges: [{ id: 'f', type: 'bpmn.SequenceFlow', from: ' ', to: 'e' }], views: [{ id: 'v', diagram: 'bpmn', nodeIds: [' ', 'e'] }] };
  const [w] = await roundTrip(m);
  assert.deepEqual(w.report.map(x => `${x.line}: ${x.message}`), [' : a blank id, which a reader reads as none: not written']);
});

test('an association with a pool or a group is kept and said not drawn, as describe() says; one from a note to itself is drawn (audit 28)', needs, async () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" id="d" targetNamespace="x">
  <collaboration id="c">
    <participant id="P" name="Customer" /><participant id="Q" name="Shop" processRef="pr" />
    <textAnnotation id="N"><text>an outside party</text></textAnnotation><association id="A1" sourceRef="P" targetRef="N" />
    <textAnnotation id="N2"><text>the shop</text></textAnnotation><association id="A2" sourceRef="Q" targetRef="N2" />
  </collaboration>
  <process id="pr">
    <laneSet id="ls"><lane id="L1" name="Desk"><flowNodeRef>t</flowNodeRef></lane></laneSet>
    <task id="t" name="Ship"/>
    <textAnnotation id="N3"><text>the desk</text></textAnnotation><association id="A3" sourceRef="L1" targetRef="N3" />
    <group id="G" categoryValueRef="cv"/>
    <textAnnotation id="N4"><text>a group note</text></textAnnotation><association id="A4" sourceRef="N4" targetRef="G" />
    <textAnnotation id="N5"><text>itself</text></textAnnotation><association id="A5" sourceRef="N5" targetRef="N5" />
    <textAnnotation id="N6"><text>the task</text></textAnnotation><association id="A6" sourceRef="t" targetRef="N6" />
  </process>
  <category id="cat"><categoryValue id="cv" value="Fast"/></category>
</definitions>`;
  const r = await read(xml, BpmnModdle());
  assert.deepEqual(r.model.edges.map(e => [e.id, e.type]), [['A1', 'bpmn.Association'], ['A2', 'bpmn.Association'], ['A4', 'bpmn.Association'], ['A5', 'bpmn.Association'], ['A6', 'bpmn.Association']]);
  assert.deepEqual(r.report.filter(x => x !== R5 && x.message !== R5.message).map(x => [x.line, x.status, x.message]).sort((a, b) => (a[0] < b[0] ? -1 : 1)), [
    ['', 'skipped', 'no diagram interchange: every element is in one view, process'],
    ['A3', 'skipped', 'Association whose source is not read: kept under ext.bpmn, not read'],
    ['A1', 'weakened', 'an association with a pool: kept, not drawn'],
    ['A2', 'weakened', 'an association with a pool: kept, not drawn'],
    ['A4', 'weakened', 'an association with a group: kept, not drawn'],
  ].sort((a, b) => (a[0] < b[0] ? -1 : 1)));
});

// audit 27: a categoryValueRef that is a lone id (or any non-list) threw in the writer's placing loop, and the whole model
// went unwritten; validate() says it is ignored, and the writer writes the model, leaves the groups out and says so
test('audit 27: a categoryValueRef that is not a list is reported, the model written all the same', needs, async () => {
  for (const ref of ['g', { 0: 'g' }, 7]) {
    const m = { schemaVersion: 2, root: 'v', nodes: [{ id: 's', type: 'bpmn.StartEvent', props: { definition: 'none' } }, { id: 't', type: 'bpmn.Task', label: 'Pack', props: { taskType: 'none', categoryValueRef: ref } },
      { id: 'g', type: 'bpmn.Group', label: 'Grp' }], edges: [{ id: 'f', type: 'bpmn.SequenceFlow', from: 's', to: 't' }], views: [{ id: 'v', diagram: 'bpmn', parent: null, nodeIds: ['s', 't', 'g'] }] };
    const [w, back] = await roundTrip(m);
    assert.deepEqual(w.report, [{ line: 't', status: 'skipped', message: 'props.categoryValueRef, which is not a list of group ids: not written' }], JSON.stringify(ref));
    const { categoryValueRef, ...rest } = m.nodes[1].props;
    assert.deepEqual(canon(back.model), canon({ ...m, nodes: [m.nodes[0], { ...m.nodes[1], props: rest }, m.nodes[2]] }), JSON.stringify(ref));
  }
  const pool = { schemaVersion: 2, root: 'v', nodes: [{ id: 'p', type: 'bpmn.Participant', label: 'Shop', members: 'lane' }], edges: [], views: [{ id: 'v', diagram: 'bpmn', parent: null, nodeIds: ['p'] }] };
  assert.notEqual((await write(pool, 'v', null, BpmnModdle())).xml, '', 'a pool\'s members that are no list: no lanes, written');
});

// audit 27: the writer wrote XML over the reader's 1 MiB limit and said nothing, so the file it wrote read back as nothing;
// it writes unindented when that fits, else writes and reports it, as the Mermaid writers do
test('audit 27: XML over the reader\'s limit is written unindented when that fits, else reported', needs, async () => {
  const flat = k => ({ schemaVersion: 2, root: 'v', nodes: Array.from({ length: k }, (_, i) => ({ id: `t${i}`, type: 'bpmn.Task', label: `Task ${i}`, props: { taskType: 'none' } })),
    edges: Array.from({ length: k - 1 }, (_, i) => ({ id: `f${i + 1}`, type: 'bpmn.SequenceFlow', from: `t${i}`, to: `t${i + 1}` })), views: [{ id: 'v', diagram: 'bpmn', parent: null, nodeIds: Array.from({ length: k }, (_, i) => `t${i}`) }] });
  const [fits, back] = await roundTrip(flat(2500));
  assert.deepEqual(fits.report, []); assert.ok(fits.xml.length <= 1 << 20 && !/\n  </.test(fits.xml), 'unindented, under the limit');
  assert.equal(back.model.nodes.length, 2500, 'and read back');
  const over = await write(flat(3200), 'v', null, BpmnModdle());
  assert.ok(over.xml.length > 1 << 20);
  assert.deepEqual(over.report, [{ line: '', status: 'skipped', message: `the XML is ${over.xml.length} characters, over the reader's limit of 1048576: a reader reads none of it` }]);
});

// audit 27: a message flow between two pools, and a line from a boundary event to its own activity, imported with no word:
// the diagram keeps each and draws neither (§8.3); the reader says so (check() too: tests/bpmn.test.mjs)
test('audit 27: the reader says a line the diagram keeps and does not draw', needs, async () => {
  const pools = '<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" id="d"><bpmn:collaboration id="c"><bpmn:participant id="a" name="Bank"/>'
    + '<bpmn:participant id="b" name="Customer"/><bpmn:messageFlow id="m1" name="statement" sourceRef="a" targetRef="b"/></bpmn:collaboration></bpmn:definitions>';
  assert.deepEqual((await read(pools, BpmnModdle())).report.filter(r => r.line), [{ line: 'm1', status: 'weakened', message: 'a message flow between two pools: kept, not drawn (it needs an activity or event at one end)' }]);
  const loop = '<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" id="d"><bpmn:process id="p"><bpmn:startEvent id="s"/><bpmn:task id="call"/>'
    + '<bpmn:boundaryEvent id="retry" attachedToRef="call"><bpmn:timerEventDefinition/></bpmn:boundaryEvent><bpmn:endEvent id="e"/><bpmn:sequenceFlow id="f1" sourceRef="s" targetRef="call"/>'
    + '<bpmn:sequenceFlow id="f2" sourceRef="call" targetRef="e"/><bpmn:sequenceFlow id="f3" sourceRef="retry" targetRef="call"/></bpmn:process></bpmn:definitions>';
  assert.deepEqual((await read(loop, BpmnModdle())).report.filter(r => r.line), [{ line: 'p', status: 'skipped', message: 'process p, in no pool: its elements are read in no pool, its id not kept' }, { line: 'f3', status: 'weakened', message: 'a line from a boundary event to its own activity: kept, not drawn' }]);
  const one = pools.replace('<bpmn:participant id="b" name="Customer"/>', '<bpmn:participant id="b" name="Customer" processRef="pb"/>').replace('targetRef="b"', 'targetRef="t"')
    .replace('</bpmn:collaboration>', '</bpmn:collaboration><bpmn:process id="pb"><bpmn:task id="t"/></bpmn:process>');
  assert.deepEqual((await read(one, BpmnModdle())).report.filter(r => r.line), [], 'a message flow to a task is drawn: nothing said');
});

// audit 31: moddle drops a second element with an id the file already gave, and its warning names the id and the cause only
// past its first line, which the report cut: said by that id, and a warning's cause kept
test('audit 31: a second element with an id already given is said by that id; a moddle warning keeps its cause', needs, async () => {
  const x = '<?xml version="1.0"?><bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" id="defs"><bpmn:process id="p">'
    + '<bpmn:startEvent id="s"/><bpmn:task id="Task_1" name="Check order"/><bpmn:task id="Task_1" name="Ship order"/><bpmn:endEvent id="e"/>'
    + '<bpmn:sequenceFlow id="f1" sourceRef="s" targetRef="Task_1"/><bpmn:sequenceFlow id="f2" sourceRef="Task_1" targetRef="e"/></bpmn:process></bpmn:definitions>';
  const r = await read(x, BpmnModdle());
  assert.deepEqual(r.model.nodes.map(n => n.label ?? n.id), ['s', 'Check order', 'e']);
  assert.deepEqual(r.report[0], { line: 'Task_1', status: 'skipped', message: 'a second element with the id Task_1 (bpmn:task): not read' });
  // a duplicate sequence flow too, by its own id and kind
  const f = await read(x.replace('<bpmn:sequenceFlow id="f2"', '<bpmn:sequenceFlow id="f1"').replace('<bpmn:task id="Task_1" name="Ship order"/>', ''), BpmnModdle());
  assert.deepEqual(f.report[0], { line: 'f1', status: 'skipped', message: 'a second element with the id f1 (bpmn:sequenceFlow): not read' });
});

// audit 32: a process in no pool (bpmn.io starts every diagram with one, Process_1) lost its id and name, and two such
// processes were read into one, each with nothing said; the model has no place for them (the writer writes one process for
// what is in no pool, §12.3), so each is said
test('audit 32: a process in no pool is said when its id or name is not kept, and a second one read into the first', needs, async () => {
  const D = b => `<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" id="defs" targetNamespace="x">${b}</bpmn:definitions>`;
  const one = await read(D('<bpmn:process id="Process_1" name="Order handling"><bpmn:startEvent id="s"/><bpmn:task id="t" name="Ship"/><bpmn:sequenceFlow id="f" sourceRef="s" targetRef="t"/></bpmn:process>'), BpmnModdle());
  assert.deepEqual(one.report.filter(r => r.line), [{ line: 'Process_1', status: 'skipped', message: 'process Process_1 ("Order handling"), in no pool: its elements are read in no pool, its id and name not kept' }]);
  const two = await read(D('<bpmn:process id="orders"><bpmn:callActivity id="o" calledElement="returns"/></bpmn:process><bpmn:process id="returns"><bpmn:task id="r"/></bpmn:process>'), BpmnModdle());
  assert.deepEqual(two.report.filter(r => r.line).map(r => `${r.line} ${r.message}`), ['orders process orders, in no pool: its elements are read in no pool, its id not kept',
    'returns process returns, a second in no pool: read into one process with orders, its id not kept']);
  // the process the writer makes for what is in no pool reads back with nothing said
  const back = await read((await write(one.model, one.model.views[0].id, null, BpmnModdle())).xml, BpmnModdle());
  assert.deepEqual(back.report.filter(r => r.line), []);
});

test('audit 43: a character reference above U+FFFF is read as its character, one XML cannot hold as U+FFFD and said; CDATA and comments are left', needs, async () => {
  const xml = names => `<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" id="d"><process id="p">${names.map((n, k) => `<task id="t${k}" name="${n}"/>`).join('')}</process></definitions>`;
  const r = await read(xml(['Ship &#x1F4E6;', 'Ship &#128230;', 'Ship \u{1F4E6}', '&#x10000;&#x0001f4e6;&#65;&#x9;', '&#0;&#x110000;&#99999999999999999999;&#xD800;&#0;']), BpmnModdle());
  assert.deepEqual(r.model.nodes.map(n => n.label), ['Ship \u{1F4E6}', 'Ship \u{1F4E6}', 'Ship \u{1F4E6}', '\u{10000}\u{1F4E6}A\t', '�'.repeat(5)]);
  assert.deepEqual(r.report.filter(x => x.status === 'weakened').map(x => x.message), ['&#0;', '&#x110000;', '&#99999999999999999999;', '&#xD800;']
    .map(ref => `the character reference ${ref} names no character XML can hold: read as U+FFFD`));
  // a reference inside documentation's CDATA is text as written; an unclosed comment ends the scan, and nothing throws
  const doc = await read('<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" id="d"><process id="p"><task id="t" name="&#x1F4E6;"><documentation><![CDATA[&#x1F4E6;]]></documentation></task></process></definitions>', BpmnModdle());
  assert.equal(doc.model.nodes[0].label, '\u{1F4E6}');
  assert.equal(doc.model.nodes[0].props.documentation, '&#x1F4E6;');
  for (const junk of ['<!--' + '&#x1F4E6;'.repeat(1000), '<![CDATA['.repeat(5000), '<?'.repeat(5000) + '&#1114112;', '&#' + '9'.repeat(5000) + ';'])
    assert.ok(Array.isArray((await read(junk, BpmnModdle())).report), junk.slice(0, 20));
});

test('audit 45: a text annotation, and every other label, that is a number or true is written as its text; the export is not lost', needs, async () => {
  const L = (k, v) => ({ schemaVersion: 2, nodes: [{ id: 'p', type: 'bpmn.Participant', label: k === 'pool' ? v : 'Shop', members: [{ id: 'l', type: 'bpmn.Lane', label: k === 'lane' ? v : 'Desk' }] },
    { id: 's', type: 'bpmn.StartEvent', label: k === 'event' ? v : 'Go', parent: 'l' }, { id: 't', type: 'bpmn.Task', label: k === 'task' ? v : 'Pack', parent: 'l' },
    { id: 'a', type: 'bpmn.TextAnnotation', label: k === 'note' ? v : 'Note', parent: 'p' }, { id: 'g', type: 'bpmn.Group', label: k === 'group' ? v : 'Grp' }],
    edges: [{ id: 'f', type: 'bpmn.SequenceFlow', from: 's', to: 't', label: k === 'flow' ? v : 'go' }, { id: 'x', type: 'bpmn.Association', from: 'a', to: 't' }],
    views: [{ id: 'v', diagram: 'bpmn', title: k === 'view' ? v : 'V', nodeIds: ['p', 's', 't', 'a', 'g'] }] });
  for (const v of [48, 0, -1.5, true, false]) for (const k of ['note', 'pool', 'lane', 'event', 'task', 'group', 'flow', 'view']) {
    const w = await write(L(k, v), 'v', null, BpmnModdle());
    assert.ok(w.xml.length > 500, `${k} ${v}: ${JSON.stringify(w.report)}`); assert.deepEqual(w.report, [], `${k} ${v}`);
    const back = (await read(w.xml, BpmnModdle())).model, all = [...back.nodes, ...back.nodes.flatMap(n => n.members || []), ...back.edges];
    assert.ok([...all.map(n => n.label), ...back.views.map(x => x.title)].includes(String(v)), `${k} ${v} read back as its text`);
  }
  // hostile: a label whose toString throws, and one that would close the element, write the rest; the second is escaped
  const bad = await write(L('note', { toString() { throw new Error('no'); } }), 'v', null, BpmnModdle());
  assert.ok(bad.xml.includes('name="Pack"'), JSON.stringify(bad.report));
  const tag = await write(L('note', '</bpmn:text><bpmn:task id="evil"/>'), 'v', null, BpmnModdle());
  assert.doesNotMatch(tag.xml, /<bpmn:task id="evil"/); assert.match(tag.xml, /&lt;\/bpmn:text>|&lt;\/bpmn:text&gt;/);
});

test('audit 45: a model title that is a number or true is written as its text; one that is not text is said', needs, async () => {
  const m = title => ({ ...example, title });
  for (const t of [2024, 0, true]) { const w = await write(m(t), example.root, null, BpmnModdle());
    assert.deepEqual(w.report, []); assert.equal((await read(w.xml, BpmnModdle())).model.title, String(t)); }
  for (const t of [{ x: 1 }, ['a'], { toString() { throw new Error('no'); } }]) { const w = await write(m(t), example.root, null, BpmnModdle());
    assert.ok(w.xml.length > 500); assert.deepEqual(w.report, [{ line: '', status: 'skipped', message: 'the model title, which is not text: not written' }]); }
  assert.deepEqual((await write(m('Orders'), example.root, null, BpmnModdle())).report, []);
});

test('audit 45: a pool\'s process name and documentation are said when not kept; a process in no pool says its documentation too', needs, async () => {
  const D = b => `<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" id="defs" targetNamespace="x">${b}</bpmn:definitions>`;
  const pooled = (attrs, inner = '') => D(`<bpmn:collaboration id="c"><bpmn:participant id="Shop" name="Shop" processRef="Process_1"/></bpmn:collaboration><bpmn:process id="Process_1"${attrs}>${inner}<bpmn:startEvent id="s"/><bpmn:task id="t" name="Pack"/><bpmn:sequenceFlow id="f" sourceRef="s" targetRef="t"/></bpmn:process>`);
  const said = async x => (await read(x, BpmnModdle())).report.filter(r => r.line).map(r => `${r.line} ${r.message}`);
  assert.deepEqual(await said(pooled(' name="Order handling"', '<bpmn:documentation>How orders are handled</bpmn:documentation>')), ['Shop process Process_1 ("Order handling"), Shop\'s: its name and documentation not kept']);
  assert.deepEqual(await said(pooled(' name="Order handling"')), ['Shop process Process_1 ("Order handling"), Shop\'s: its name not kept']);
  assert.deepEqual(await said(pooled('', '<bpmn:documentation>How</bpmn:documentation>')), ['Shop process Process_1, Shop\'s: its documentation not kept']);
  assert.deepEqual(await said(pooled('', '<bpmn:documentation></bpmn:documentation>')), [], 'an empty documentation is nothing lost');
  assert.deepEqual(await said(pooled('')), []);
  // hostile: a name that is markup is said as text, the model holds no trace of it
  const h = await read(pooled(' name="&lt;img src=x onerror=alert(1)&gt;"'), BpmnModdle());
  assert.deepEqual(h.report.filter(r => r.line).map(r => r.message), ['process Process_1 ("<img src=x onerror=alert(1)>"), Shop\'s: its name not kept']);
  assert.doesNotMatch(JSON.stringify(h.model), /onerror/);
  // a process in no pool: its documentation said with its id and name
  assert.deepEqual(await said(D('<bpmn:process id="Process_1" name="Order handling"><bpmn:documentation>How</bpmn:documentation><bpmn:task id="t"/></bpmn:process>')),
    ['Process_1 process Process_1 ("Order handling"), in no pool: its elements are read in no pool, its id, name and documentation not kept']);
  assert.deepEqual(await said(D('<bpmn:process id="process"><bpmn:documentation>How</bpmn:documentation><bpmn:task id="t"/></bpmn:process>')),
    ['process process process, in no pool: its elements are read in no pool, its documentation not kept']); // its id kept: the view is process-2 (audit 48)
  // the example read back from its own export still says nothing of its processes
  const back = await read((await write(example, example.root, null, BpmnModdle())).xml, BpmnModdle());
  assert.deepEqual(back.report.filter(r => /process/.test(r.message) && r.line), []);
});

// audit 44: bpmn-js lets a user draw a message flow into a none start event or out of a none end or throw event, and the
// reader kept the event none, so validate() gave message-ends errors and the report said nothing: the event is read as a
// message one and said; an event with another definition, or a message one, is left as it is
test('audit 44: a none event a message flow leaves or arrives at is read as a message event and said', needs, async () => {
  const D = (ev, flows) => '<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" id="d"><bpmn:collaboration id="c">'
    + '<bpmn:participant id="shop" name="Shop" processRef="ps"/><bpmn:participant id="cust" name="Customer" processRef="pc"/>' + flows + '</bpmn:collaboration>'
    + '<bpmn:process id="pc"><bpmn:startEvent id="cs"/><bpmn:task id="send" name="Place order"/><bpmn:endEvent id="ce"/><bpmn:sequenceFlow id="c1" sourceRef="cs" targetRef="send"/><bpmn:sequenceFlow id="c2" sourceRef="send" targetRef="ce"/></bpmn:process>'
    + `<bpmn:process id="ps">${ev}<bpmn:task id="t" name="Pack"/><bpmn:sequenceFlow id="s1" sourceRef="got" targetRef="t"/><bpmn:sequenceFlow id="s2" sourceRef="t" targetRef="sent"/></bpmn:process></bpmn:definitions>`;
  const none = '<bpmn:startEvent id="got" name="Order received"/><bpmn:endEvent id="sent" name="Confirmed"/>';
  const flows = '<bpmn:messageFlow id="m1" sourceRef="send" targetRef="got"/><bpmn:messageFlow id="m2" sourceRef="sent" targetRef="send"/>';
  const errors = m => validate(m).filter(v => v.level === 'error').map(v => v.message);
  const r = await read(D(none, flows), BpmnModdle());
  assert.deepEqual(errors(r.model), []);
  assert.deepEqual(r.report.filter(x => x.line), [{ line: 'got', status: 'weakened', message: 'a none start event the message flow m1 arrives at: read as a message start event' },
    { line: 'sent', status: 'weakened', message: 'a none end event the message flow m2 leaves: read as a message end event' }]);
  assert.deepEqual(['got', 'sent'].map(id => r.model.nodes.find(n => n.id === id).props), [{ definition: 'message' }, { definition: 'message' }]);
  // an intermediate throw event, and a none start event two message flows arrive at, said once
  const thr = await read(D('<bpmn:startEvent id="got"/><bpmn:intermediateThrowEvent id="sent"/>', flows + '<bpmn:messageFlow id="m3" sourceRef="ce" targetRef="got"/>').replace('<bpmn:endEvent id="ce"/>', '<bpmn:endEvent id="ce"><bpmn:messageEventDefinition/></bpmn:endEvent>'), BpmnModdle());
  assert.deepEqual(thr.report.filter(x => x.line).map(x => `${x.line} ${x.message}`), ['got a none start event the message flow m1 arrives at: read as a message start event',
    'sent a none intermediate throw event the message flow m2 leaves: read as a message intermediate throw event']);
  assert.ok(!errors(thr.model).some(e => e.startsWith('message-ends')), errors(thr.model).join('; '));
  // a message event, or one with no message flow, is read as written and nothing said; a message flow into a timer start,
  // which BPMN refuses, is kept under ext.bpmn and said (audit 80; it was left for validate() to name)
  const msg = await read(D('<bpmn:startEvent id="got"><bpmn:messageEventDefinition/></bpmn:startEvent><bpmn:endEvent id="sent"><bpmn:messageEventDefinition/></bpmn:endEvent>', flows), BpmnModdle());
  assert.deepEqual(msg.report.filter(x => x.line), []);
  assert.deepEqual((await read(D(none, ''), BpmnModdle())).model.nodes.filter(n => n.props && n.props.definition === 'message'), []);
  const timer = await read(D('<bpmn:startEvent id="got"><bpmn:timerEventDefinition/></bpmn:startEvent><bpmn:endEvent id="sent"/>', '<bpmn:messageFlow id="m1" sourceRef="send" targetRef="got"/>'), BpmnModdle());
  assert.equal(timer.model.nodes.find(n => n.id === 'got').props.definition, 'timer');
  assert.ok(!timer.model.edges.some(e => e.id === 'm1'));
  assert.deepEqual(timer.report.filter(x => x.line === 'm1').map(x => x.message), ['MessageFlow arriving at the timer start event got (message-ends: a message flow arrives at a pool, an activity or a message start, catch or boundary event): kept under ext.bpmn, not read']);
  assert.deepEqual(errors(timer.model), []);
  // what it reads writes and reads back as it is, with nothing more said
  const back = await read((await write(r.model, r.model.views[0].id, null, BpmnModdle())).xml, BpmnModdle());
  assert.deepEqual(back.report.filter(x => x.line), []);
  assert.deepEqual(canon(back.model), canon(r.model));
});

// audit 46: a process in no pool says its id is not kept only where the writer does not write it back ("process", else the next
// free id); a collaboration's and a lane set's name and documentation, which the model has no place for, are said
test('audit 46: a process in no pool says its id lost only when the writer would not write it again; a collaboration and a lane set say their name', needs, async () => {
  const D = b => `<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:dc="http://www.omg.org/spec/DD/20100524/DC" id="defs" targetNamespace="x">${b}</bpmn:definitions>`;
  const DI = id => `<bpmndi:BPMNDiagram id="D1"><bpmndi:BPMNPlane id="PL" bpmnElement="${id}"><bpmndi:BPMNShape id="t_di" bpmnElement="t"><dc:Bounds x="0" y="0" width="100" height="80"/></bpmndi:BPMNShape></bpmndi:BPMNPlane></bpmndi:BPMNDiagram>`;
  const proc = async (id, more = '', di = true) => { const r = await read(D(`<bpmn:process id="${id}"${more}><bpmn:task id="t" name="T"/></bpmn:process>${di ? DI(id) : ''}`), BpmnModdle());
    const w = await write(r.model, undefined, undefined, BpmnModdle());
    return [r.report.filter(x => /^process /.test(x.message)).map(x => x.message), w.xml.match(/<bpmn:process id="([^"]*)"/)[1]]; };
  // written back as "process": its name said, not its id
  assert.deepEqual(await proc('process', ' name="Order handling"'), [['process process ("Order handling"), in no pool: its elements are read in no pool, its name not kept'], 'process']);
  assert.deepEqual(await proc('process'), [[], 'process']);
  // "process-3" is written back "process": said
  assert.deepEqual(await proc('process-3'), [['process process-3, in no pool: its elements are read in no pool, its id not kept'], 'process']);
  // no diagram interchange: the view takes the next free of "process" that is not the process's own id, so either is kept (audit 48)
  assert.deepEqual(await proc('process-2', '', false), [[], 'process-2']);
  assert.deepEqual(await proc('process', '', false), [[], 'process']);
  // a collaboration's name and documentation, a lane set's and a child lane set's name
  const c = await read(D(`<bpmn:collaboration id="c1" name="Collab name"><bpmn:documentation>collab doc</bpmn:documentation><bpmn:participant id="pa" processRef="pp"/></bpmn:collaboration>
    <bpmn:process id="pp"><bpmn:laneSet id="ls" name="LaneSet name"><bpmn:lane id="la" name="Desk"><bpmn:flowNodeRef>t</bpmn:flowNodeRef><bpmn:childLaneSet id="cls" name="Inner"><bpmn:lane id="lb"/></bpmn:childLaneSet></bpmn:lane></bpmn:laneSet><bpmn:task id="t"/></bpmn:process>`), BpmnModdle());
  assert.deepEqual(c.report.filter(x => /^(collaboration|lane set) /.test(x.message)).map(x => `${x.line} ${x.status}: ${x.message}`), ['c1 skipped: collaboration c1 ("Collab name"): its name and documentation not kept',
    'ls skipped: lane set ls ("LaneSet name"): its name not kept', 'cls skipped: lane set cls ("Inner") in lane la: its name not kept']);
  // the writer's own collaboration and lane sets, read back, say nothing
  const back = await read((await write(c.model, c.model.views[0].id, null, BpmnModdle())).xml, BpmnModdle());
  assert.deepEqual(back.report.filter(x => /^(collaboration|lane set|process) /.test(x.message)), []);
});

test('audit 48: with no diagram interchange the view takes no id the writer writes back (a processRef, the process in no pool); a raw character XML cannot hold is U+FFFD, said', needs, async () => {
  const D = b => `<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" id="defs" targetNamespace="x">${b}</bpmn:definitions>`;
  const pool = '<bpmn:collaboration id="c"><bpmn:participant id="bank" name="Bank" processRef="process"/></bpmn:collaboration>';
  for (const [xml, view, procs, said = []] of [
    [D(`${pool}<bpmn:process id="process"><bpmn:task id="t" name="Ship"/></bpmn:process>`), 'process-2', ['process']],
    // an empty pool's process "process" and one in no pool, "process-2": the view is process-3, so both ids are written back
    [D(`${pool}<bpmn:process id="process"/><bpmn:process id="process-2"><bpmn:task id="t" name="Ship"/></bpmn:process>`), 'process-3', ['process', 'process-2']],
    // a task holds "process": the view is process-2, the process in no pool written process-3, its id lost and said as such
    [D('<bpmn:process id="p"><bpmn:task id="process" name="Ship"/></bpmn:process>'), 'process-2', ['process-3'], ['process p, in no pool: its elements are read in no pool, its id not kept']],
  ]) {
    const r = await read(xml, BpmnModdle()), w = await write(r.model, undefined, undefined, BpmnModdle());
    assert.equal(r.model.views[0].id, view);
    assert.deepEqual(r.report.filter(x => /^process /.test(x.message)).map(x => x.message), said);
    assert.deepEqual(w.report, []);
    assert.deepEqual([...w.xml.matchAll(/<bpmn:process id="([^"]*)"/g)].map(m => m[1]), procs);
    if (xml.includes('bank')) assert.match(w.xml, /processRef="process"/);
  }
  // a raw C0 control, U+FFFF or a lone surrogate in the text: U+FFFD, said once, as a reference to one is (audit 47)
  for (const c of ['\x01', '\x1b', '\uffff', '\ud800']) {
    const r = await read(D(`<bpmn:process id="p"><bpmn:task id="t" name="Ship${c}order"/></bpmn:process>`), BpmnModdle());
    assert.equal(r.model.nodes.find(n => n.id === 't').label, 'Ship\uFFFDorder', JSON.stringify(c));
    assert.deepEqual(r.report.filter(x => x.status === 'weakened').map(x => x.message), [`the character U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}, which SVG or XML cannot hold, is read as U+FFFD`]);
  }
  const fine = await read(D('<bpmn:process id="p"><bpmn:task id="t" name="a\tb \u{1F4E6}"/></bpmn:process>'), BpmnModdle());
  assert.deepEqual(fine.report.filter(x => x.status === 'weakened'), []);
});

test('audit 64: a boundary event dropped for a host not read takes back all it kept and linked, and a once-said attribute moves to the next element read with it', needs, async () => {
  const doc = body => `<?xml version="1.0"?><definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" id="d" targetNamespace="x"><process id="p">${body}</process></definitions>`;
  const kept = '<task id="t"/><boundaryEvent id="ok" attachedToRef="t" parallelMultiple="true"><timerEventDefinition/></boundaryEvent>';
  const said = r => r.report.filter(x => /parallelMultiple/.test(x.message)).map(x => `${x.line}: ${x.message}`);
  const want = ['ok: the attribute parallelMultiple="true": not read, here or elsewhere in the file'];
  assert.deepEqual(said(await read(doc(kept), BpmnModdle())), want, 'alone');
  // a dropped event (its host a script task, not read) first: the line is said at the kept one, where the dropped one's was
  const lost = '<scriptTask id="calc"/><boundaryEvent id="lost" attachedToRef="calc" parallelMultiple="true"><timerEventDefinition/></boundaryEvent>';
  const r = await read(doc(lost + kept), BpmnModdle()), lines = r.report.map(x => x.line);
  assert.deepEqual(said(r), want, 'with a dropped event first');
  assert.ok(lines.indexOf('ok') < lines.indexOf('lost'), 'in the dropped event\'s place');
  assert.deepEqual(r.model.nodes.find(n => n.id === 'ok').props.attachedTo, 't');
  // two dropped ones and no kept one: nothing to say it at, so nothing said of it but the events kept
  assert.deepEqual(said(await read(doc(lost + lost.replaceAll('lost', 'lost2').replace('calc"/>', 'calc2"/>').replace('"calc"', '"calc2"')), BpmnModdle())), []);
  // a dropped event's output set, data output, marker and data association are inside its own entry, kept once, none
  // under a parent the model does not have; nor is its association said as a line of its own
  const es = '<subProcess id="es" triggeredByEvent="true"/><dataObjectReference id="dr" dataObjectRef="o"/><dataObject id="o"/>'
    + '<boundaryEvent id="b" attachedToRef="es" parallelMultiple="true"><outputSet id="os"/><dataOutput id="do1"/><dataOutputAssociation id="da"><targetRef>dr</targetRef></dataOutputAssociation><messageEventDefinition/></boundaryEvent>';
  const b = await read(doc(es + kept), BpmnModdle()), sk = b.model.ext.bpmn.skipped;
  assert.deepEqual(said(b), want);
  assert.deepEqual(sk.filter(s => s.parent === 'b').map(s => s.element.id), [], 'no entry under the dropped event');
  assert.deepEqual(sk.filter(s => s.element.id === 'b').length, 1);
  assert.deepEqual(sk.map(s => s.element.id).filter(id => ['os', 'do1', 'da'].includes(id)), [], 'its parts only inside it');
  assert.deepEqual(b.report.filter(x => ['os', 'do1', 'da', 'b'].includes(x.line)).map(x => x.message), ['BoundaryEvent whose host es is not read: kept under ext.bpmn, not read']);
  assert.deepEqual(validate(b.model).filter(p => p.level === 'error'), []);
});

// audit 65: a sequence flow across pools, a message flow inside one pool or to a process in no pool, and an association with
// no text annotation were read as given, nothing said, and the model read failed validate(); each is kept under ext.bpmn and said
test('audit 65: a line BPMN refuses for its scope is kept under ext.bpmn and said, so the model read passes validate()', needs, async () => {
  const mk = (collab, procs) => `<?xml version="1.0" encoding="UTF-8"?><bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" id="d" targetNamespace="http://x">${collab}${procs}</bpmn:definitions>`;
  const two = '<bpmn:process id="P1"><bpmn:task id="t1"/><bpmn:task id="t2"/></bpmn:process><bpmn:process id="P2"><bpmn:task id="t3"/></bpmn:process>';
  const cases = [
    [mk('<bpmn:collaboration id="c"><bpmn:participant id="a" processRef="P1"/><bpmn:participant id="b" processRef="P2"/><bpmn:messageFlow id="m1" sourceRef="t1" targetRef="t2"/></bpmn:collaboration>', two), 'm1', 'MessageFlow inside one pool (a sequence flow joins it)'],
    [mk('<bpmn:collaboration id="c"><bpmn:participant id="a" processRef="P1"/><bpmn:participant id="b" processRef="P2"/><bpmn:messageFlow id="m1" sourceRef="a" targetRef="t1"/></bpmn:collaboration>', two), 'm1', 'MessageFlow inside one pool (a sequence flow joins it)'],
    [mk('<bpmn:collaboration id="c"><bpmn:participant id="a" processRef="P1"/><bpmn:messageFlow id="m1" sourceRef="t1" targetRef="t3"/></bpmn:collaboration>', two), 'm1', 'MessageFlow with an end in no pool'],
    [mk('<bpmn:collaboration id="c"><bpmn:participant id="a" processRef="P1"/><bpmn:participant id="b" processRef="P2"/></bpmn:collaboration>', two.replace('<bpmn:task id="t2"/>', '<bpmn:task id="t2"/><bpmn:sequenceFlow id="f" sourceRef="t1" targetRef="t3"/>')), 'f', 'SequenceFlow across pools (a message flow joins pools)'],
    [mk('', '<bpmn:process id="P1"><bpmn:task id="t1"/><bpmn:subProcess id="s"><bpmn:task id="t2"/></bpmn:subProcess><bpmn:sequenceFlow id="f" sourceRef="t1" targetRef="t2"/></bpmn:process>'), 'f', 'SequenceFlow across sub-processes'],
    [mk('', '<bpmn:process id="P1"><bpmn:task id="t1"/><bpmn:task id="t2"/><bpmn:association id="as" sourceRef="t1" targetRef="t2"/></bpmn:process>'), 'as', 'Association with no text annotation at either end'],
    [mk('<bpmn:collaboration id="c"><bpmn:participant id="a" processRef="P1"/><bpmn:participant id="b" processRef="P2"/></bpmn:collaboration>', '<bpmn:process id="P1"><bpmn:dataObjectReference id="d1" dataObjectRef="o"/><bpmn:dataObject id="o"/></bpmn:process><bpmn:process id="P2"><bpmn:task id="t3"><bpmn:dataOutputAssociation id="da"><bpmn:targetRef>d1</bpmn:targetRef></bpmn:dataOutputAssociation></bpmn:task></bpmn:process>'), 'da', 'DataOutputAssociation from data of one pool to another pool (data stays in its pool)'],
  ];
  for (const [xml, id, why] of cases) {
    const { model, report } = await read(xml, BpmnModdle());
    assert.ok(!model.edges.some(e => e.id === id), `${id}: ${why}`);
    assert.ok(report.some(x => x.line === id && x.status === 'skipped' && x.message === `${why}: kept under ext.bpmn, not read`), JSON.stringify(report));
    assert.ok(model.ext.bpmn.skipped.some(x => x.element.id === id), why);
    assert.deepEqual(validate(model).filter(p => p.level === 'error'), [], why);
  }
  // the lines in scope stay: a pool's message flow to another pool's task, a sequence flow in one pool across its lanes, a note's association
  const ok = mk('<bpmn:collaboration id="c"><bpmn:participant id="a" processRef="P1"/><bpmn:participant id="b" processRef="P2"/><bpmn:messageFlow id="m1" sourceRef="a" targetRef="t3"/></bpmn:collaboration>',
    '<bpmn:process id="P1"><bpmn:laneSet id="ls"><bpmn:lane id="L1"><bpmn:flowNodeRef>t1</bpmn:flowNodeRef></bpmn:lane><bpmn:lane id="L2"><bpmn:flowNodeRef>t2</bpmn:flowNodeRef></bpmn:lane></bpmn:laneSet><bpmn:task id="t1"/><bpmn:task id="t2"/><bpmn:sequenceFlow id="f" sourceRef="t1" targetRef="t2"/><bpmn:textAnnotation id="n"/><bpmn:association id="as" sourceRef="t1" targetRef="n"/></bpmn:process><bpmn:process id="P2"><bpmn:task id="t3"/></bpmn:process>');
  const r = await read(ok, BpmnModdle());
  assert.deepEqual(r.model.edges.map(e => e.id).sort(), ['as', 'f', 'm1']);
  assert.deepEqual(validate(r.model).filter(p => p.level === 'error'), []);
  // the generated models with such lines kept: each is said and left out, and no other line goes
  let said = 0;
  for (let seed = 1; seed <= 500; seed++) {
    const m = generated(seed), [, bad] = scoped(m), back = await read((await write(m, m.root, null, BpmnModdle())).xml, BpmnModdle());
    const ids = new Set(back.model.edges.map(e => e.id));
    for (const e of bad) { assert.ok(!ids.has(e.id), `seed ${seed}: ${e.id}`); said++; } // said by its id in the file (an XML name)
    assert.equal(back.report.filter(x => x.status === 'skipped' && / (across|inside one pool|with an end in no pool|with no text annotation|from data of one pool)|\((sequence|message|data)-ends: /.test(x.message)).length, bad.length, `seed ${seed}`);
    assert.deepEqual([...ids].sort(), m.edges.filter(e => !bad.includes(e)).map(e => e.id).sort(), `seed ${seed}`);
    assert.deepEqual(validate(back.model).filter(p => scopeRules.test(p.message)), [], `seed ${seed}`);
  }
  assert.ok(said > 100, said);
});

// audit 65: an attribute named toString on an element kept under ext.bpmn (or on a foreign element inside one) was kept as a
// key, and validate() left the object out with an error; it is left out and said, the other attributes kept
test('audit 65: an attribute named toString on an element kept under ext.bpmn is left out and said; the model read passes validate()', needs, async () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?><bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:c="http://c" id="d" targetNamespace="http://x">
  <bpmn:process id="P"><bpmn:task id="t"><bpmn:extensionElements><c:foo toString="x" a="1"><c:bar toString="y" b="2"/></c:foo></bpmn:extensionElements></bpmn:task>
  <bpmn:inclusiveGateway id="g" toString="x" valueOf="y" constructor="z"/></bpmn:process></bpmn:definitions>`;
  const { model, report } = await read(xml, BpmnModdle());
  assert.deepEqual(validate(model).filter(p => p.level === 'error'), []);
  assert.deepEqual(model.ext.bpmn.skipped.map(x => x.element), [
    { $type: 'bpmn:ExtensionElements', values: [{ $type: 'c:foo', a: '1', $children: [{ $type: 'c:bar', b: '2' }] }] },
    { $type: 'bpmn:InclusiveGateway', id: 'g', $attrs: { valueOf: 'y', constructor: 'z' } }]);
  assert.deepEqual(report.filter(x => /toString/.test(x.message) && /not kept/.test(x.message)).map(x => [x.line, x.message]), [
    ['t', 'the attribute toString, a name no model key holds: not kept'], ['g', 'the attribute toString, a name no model key holds: not kept']]);
});

// a default flow (an exclusive gateway's or an activity's `default`) is props.default, the flow's id, and written back as
// `default`; one that is no sequence flow out of it read is kept under ext.bpmn and said, so the model read passes validate()
test('a gateway\'s and an activity\'s default flow read as props.default and written back (round trip); one not out of it said', needs, async () => {
  const doc = body => `<?xml version="1.0"?><definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" id="d" targetNamespace="x"><process id="p">${body}</process></definitions>`;
  const flows = '<startEvent id="s"/><task id="t" default="t-e"/><exclusiveGateway id="g" default="g-b"/><task id="b"/><endEvent id="e"/>'
    + '<sequenceFlow id="s-t" sourceRef="s" targetRef="t"/><sequenceFlow id="t-g" sourceRef="t" targetRef="g"/><sequenceFlow id="t-e" sourceRef="t" targetRef="e"/>'
    + '<sequenceFlow id="g-b" name="else" sourceRef="g" targetRef="b"/><sequenceFlow id="g-e" name="done" sourceRef="g" targetRef="e"/><sequenceFlow id="b-e" sourceRef="b" targetRef="e"/>';
  const { model, report } = await read(doc(flows), BpmnModdle()), node = id => model.nodes.find(n => n.id === id);
  assert.deepEqual([node('t').props, node('g').props, node('g').ext], [{ taskType: 'none', default: 't-e' }, { default: 'g-b' }, undefined]);
  assert.deepEqual(report.filter(x => !/no pool|interchange/.test(x.message)), []);
  assert.deepEqual(validate(model).filter(p => p.level === 'error'), []);
  const [w, back] = await roundTrip({ ...model, root: model.views[0].id });
  assert.deepEqual(w.report, []);
  assert.match(w.xml, /<bpmn:task id="t" default="t-e" \/>/);
  assert.match(w.xml, /<bpmn:exclusiveGateway id="g" default="g-b" \/>/);
  assert.deepEqual([back.model.nodes.find(n => n.id === 't').props, back.model.nodes.find(n => n.id === 'g').props], [{ taskType: 'none', default: 't-e' }, { default: 'g-b' }]);
  // a default that is another node's flow: kept under ext.bpmn and said; the model read passes validate()
  const odd = await read(doc(flows.replace('default="g-b"', 'default="s-t"')), BpmnModdle()), g = odd.model.nodes.find(n => n.id === 'g');
  assert.deepEqual([g.props, g.ext], [undefined, { bpmn: { default: 's-t' } }]);
  assert.deepEqual(odd.report.filter(x => x.line === 'g').map(x => x.message), ['a default flow, s-t, that is no sequence flow out of it read: kept under ext.bpmn, read as plain']);
  assert.deepEqual(validate(odd.model).filter(p => p.rule === 'default-flow'), []);
  // the writer says a props.default that is no sequence flow out of its node, and writes no default
  const bad = structuredClone(model); bad.nodes.find(n => n.id === 'g').props.default = 's-t';
  const wb = await write(bad, model.views[0].id, null, BpmnModdle());
  assert.deepEqual(wb.report.map(x => `${x.line}: ${x.message}`), ['g: props.default s-t, which is no sequence flow out of it: not written']);
  assert.doesNotMatch(wb.xml, /exclusiveGateway id="g" default/);
});

test('audit bh1: sub-processes nested over 64 deep and lanes nested 64 deep are read flat from there, said once, every element kept', needs, async () => {
  const H = '<?xml version="1.0"?><definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" id="d"><collaboration id="c"><participant id="P" processRef="p"/></collaboration><process id="p">';
  for (const n of [64, 65, 200, 3000]) {
    const K = Math.min(n, 99), lanes = Array.from({ length: K }, (_, i) => `<lane id="l${i}"><childLaneSet id="cs${i}">`).join('') + '<lane id="last"><flowNodeRef>t</flowNodeRef></lane>' + '</childLaneSet></lane>'.repeat(K);
    const xml = H + `<laneSet id="ls">${lanes}</laneSet>` + Array.from({ length: n }, (_, i) => `<subProcess id="s${i}">`).join('') + '<task id="t"/>' + '</subProcess>'.repeat(n) + '</process></definitions>';
    const { model, report } = await read(xml, BpmnModdle()), byId = new Map(model.nodes.map(x => [x.id, x]));
    const lanesIn = model.nodes.find(x => x.id === 'P').members || [], lane = new Map(lanesIn.map(x => [x.id, x]));
    const depth = (id, M) => { let d = 0; for (let x = M.get(id); x && x.parent != null && M.has(x.parent); x = M.get(x.parent)) d++; return d; };
    assert.equal(model.nodes.filter(x => x.type === 'bpmn.SubProcess').length, n, `${n}: every sub-process kept`);
    assert.ok(byId.has('t') && Math.max(...model.nodes.map(x => depth(x.id, byId))) <= 65, `${n}: at most 64 sub-processes deep, and one more in the last`);
    assert.ok(Math.max(...lanesIn.map(x => depth(x.id, lane))) <= 63, `${n}: lanes at most 64 deep`);
    const flat = report.filter(r => r.status === 'approximated');
    assert.deepEqual(flat.map(r => r.message), [
      ...(K >= 64 ? ['lane l63 is nested 64 deep: the lanes it holds are read flat from there'] : []),
      ...(n > 64 ? ['sub-process s64 is nested over 64 deep: what it holds is read flat from there'] : [])], `${n}: said once each`);
    assert.deepEqual(validate(model).filter(p => p.level === 'error'), [], `${n}: the model read validates`);
  }
});

// audit 80: a line whose ends BPMN refuses (a sequence flow into a start or boundary event, out of an end event, to data or a
// note, in a sub-process too; a message flow at a gateway, a start event or a timer start; a data association with no data
// end) was read as written and the model failed validate(), nothing said: kept under ext.bpmn and said, as audit 65's are
test('audit 80: a line whose ends BPMN refuses is kept under ext.bpmn and said, so the model read passes validate()', needs, async () => {
  const { model, report } = await read(file('fixtures/bpmn-refused-ends.bpmn'), BpmnModdle());
  const refused = { x1: 'sequence-ends', x2: 'sequence-ends', x3: 'sequence-ends', x4: 'sequence-ends', x5: 'sequence-ends', x6: 'sequence-ends',
    x7: 'message-ends', x8: 'message-ends', x9: 'message-ends', x10: 'message-ends', x11: 'data-ends' };
  for (const [id, rule] of Object.entries(refused)) {
    assert.ok(!model.edges.some(e => e.id === id), id);
    assert.equal(report.filter(x => x.line === id && x.status === 'skipped' && x.message.includes(`(${rule}: `) && x.message.endsWith(': kept under ext.bpmn, not read')).length, 1, `${id}: ${JSON.stringify(report)}`);
    assert.ok(model.ext.bpmn.skipped.some(x => x.element.id === id), id);
  }
  assert.ok(report.some(x => x.line === 'x8' && x.message.startsWith('MessageFlow arriving at the timer start event s2 ')), JSON.stringify(report));
  assert.ok(report.some(x => x.line === 'x6' && x.message.startsWith('SequenceFlow into the start event ss ')), JSON.stringify(report));
  assert.deepEqual(validate(model).filter(p => p.level === 'error'), []);
  // the lines BPMN takes stay: a message flow between activities and into a message start, data out of a task, the flows
  assert.deepEqual(model.edges.map(e => e.id).sort(), ['f0', 'f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'h0', 'h1', 'h2', 'ok1', 'ok2', 'ok3']);
  // a none start or end event at a message flow is still read as a message one (audit 44), not refused
  const none = file('fixtures/bpmn-refused-ends.bpmn').replace('<messageFlow id="x10" sourceRef="s" targetRef="u" />', '<messageFlow id="y" sourceRef="e" targetRef="u" />');
  const r = await read(none, BpmnModdle());
  assert.ok(r.model.edges.some(e => e.id === 'y'));
  assert.equal(r.model.nodes.find(n => n.id === 'e').props.definition, 'message');
  assert.deepEqual(validate(r.model).filter(p => p.level === 'error'), []);
});

// audit 80: a flow node named by two lanes neither inside the other (BPMN's lane partition refuses it) was read into the first,
// the other dropped with nothing said: still read there, and the other lanes said
test('audit 80: a flow node in two lanes of one lane set is read in the first and the other lane said', needs, async () => {
  const { model, report } = await read(file('fixtures/bpmn-two-lanes.bpmn'), BpmnModdle());
  assert.deepEqual(model.nodes.filter(n => n.type !== 'bpmn.Participant').map(n => `${n.id}:${n.parent}`), ['s:L', 't:L', 'v:L1', 'w:L1', 'e:M']);
  assert.deepEqual(report.filter(x => x.line), [
    { line: 't', status: 'approximated', message: 't is in lanes L and M: read in L (a flow node is in one lane of a lane set)' },
    { line: 'v', status: 'approximated', message: 'v is in lanes L1 and M: read in L1 (a flow node is in one lane of a lane set)' }]);
  assert.deepEqual(validate(model).filter(p => p.level === 'error'), []);
});

test('audit 82 [26]: writeBpmnXml warns and preserves cyclic sub-processes, validates boundary event attachedTo, and skips blank/non-text umlimator:id', needs, async () => {
  // 1) cyclic bpmn.SubProcess nodes + self-parent sub-process must not be dropped from XML
  const cyc = {
    schemaVersion: 2,
    root: 'v',
    nodes: [
      { id: 'sp1', type: 'bpmn.SubProcess', label: 'SP1', parent: 'sp2' },
      { id: 'sp2', type: 'bpmn.SubProcess', label: 'SP2', parent: 'sp1' },
      { id: 'sp3', type: 'bpmn.SubProcess', label: 'SP3', parent: 'sp3' },
      { id: 't1', type: 'bpmn.Task', label: 'T1', parent: 'sp1' },
    ],
    edges: [],
    views: [{ id: 'v', diagram: 'bpmn', parent: null, nodeIds: ['sp1', 'sp2', 'sp3', 't1'] }],
  };
  const wCyc = await write(cyc, undefined, null, BpmnModdle());
  for (const id of ['sp1', 'sp2', 'sp3', 't1']) assert.match(wCyc.xml, new RegExp(`id="${id}"`), `${id} must be written in XML`);
  assert.ok(wCyc.report.some(r => r.line === 'sp1' && /leads round/.test(r.message)), JSON.stringify(wCyc.report));
  assert.ok(wCyc.report.some(r => r.line === 'sp2' && /leads round/.test(r.message)), JSON.stringify(wCyc.report));
  assert.ok(wCyc.report.some(r => r.line === 'sp3' && /leads round/.test(r.message)), JSON.stringify(wCyc.report));
  const rCyc = await read(wCyc.xml, BpmnModdle());
  assert.deepEqual(new Set(rCyc.model.nodes.map(n => n.id)), new Set(['sp1', 'sp2', 'sp3', 't1']));

  // 2) boundary event attachedTo missing, nonexistent, or non-activity must warn and omit attachedToRef
  const beModel = {
    schemaVersion: 2,
    root: 'v',
    nodes: [
      { id: 'st', type: 'bpmn.StartEvent', label: 'Start' },
      { id: 'beMissing', type: 'bpmn.BoundaryEvent', label: 'Missing', props: { definition: 'timer' } },
      { id: 'beGhost', type: 'bpmn.BoundaryEvent', label: 'Ghost', props: { definition: 'timer', attachedTo: 'nope' } },
      { id: 'beEvent', type: 'bpmn.BoundaryEvent', label: 'OnEvent', props: { definition: 'timer', attachedTo: 'st' } },
    ],
    edges: [],
    views: [{ id: 'v', diagram: 'bpmn', parent: null, nodeIds: ['st', 'beMissing', 'beGhost', 'beEvent'] }],
  };
  const wBe = await write(beModel, undefined, null, BpmnModdle());
  assert.doesNotMatch(wBe.xml, /attachedToRef=/, 'must not attach boundary event to non-activity');
  for (const id of ['beMissing', 'beGhost', 'beEvent']) {
    assert.ok(wBe.report.some(r => r.line === id && /attachedTo/.test(r.message)), `missing warning for ${id}: ${JSON.stringify(wBe.report)}`);
  }

  // 3) blank or non-string view.id and node id must warn and not write empty/whitespace/coerced umlimator:id
  for (const [kind, vid, msgRe] of [['empty', '', /blank id/], ['spaces', '   ', /blank id/], ['number', 42, /not text/]]) {
    const wVid = await write({ schemaVersion: 2, nodes: [{ id: 't1', type: 'bpmn.Task', label: 'T' }], edges: [], views: [{ id: vid, diagram: 'bpmn', parent: null, nodeIds: ['t1'] }] }, undefined, null, BpmnModdle());
    assert.doesNotMatch(wVid.xml, /umlimator:id=/, `${kind} view.id must not emit umlimator:id`);
    assert.ok(wVid.report.some(r => msgRe.test(r.message)), `${kind} view.id must warn: ${JSON.stringify(wVid.report)}`);
  }
  const wNodeBlank = await write({ schemaVersion: 2, nodes: [{ id: '  ', type: 'bpmn.Task', label: 'T' }], edges: [], views: [{ id: 'v', diagram: 'bpmn', parent: null, nodeIds: ['  '] }] }, undefined, null, BpmnModdle());
  assert.doesNotMatch(wNodeBlank.xml, /umlimator:id=/, 'blank node id must not emit whitespace umlimator:id');
  assert.ok(wNodeBlank.report.some(r => /blank id/.test(r.message)));
});

test('audit 83 [22]: writeBpmnXml survives unreadable ids/fields/geo without discarding valid XML and emits string report lines', needs, async () => {
  const badObj = () => JSON.parse('{"toString":1}');
  const sym = Symbol('s');
  const cases = [
    ['node.id badObj', { schemaVersion: 2, root: 'v', views: [{ id: 'v', diagram: 'bpmn', nodeIds: ['ok'] }], nodes: [{ id: 'ok', type: 'bpmn.Task', label: 'OK' }, { id: badObj(), type: 'bpmn.Task', label: 'Bad' }], edges: [] }, null],
    ['member.id badObj', { schemaVersion: 2, root: 'v', views: [{ id: 'v', diagram: 'bpmn', nodeIds: ['p'] }], nodes: [{ id: 'p', type: 'bpmn.Participant', label: 'OK', members: [{ id: badObj(), type: 'bpmn.Lane', label: 'L' }] }], edges: [] }, null],
    ['edge.id badObj', { schemaVersion: 2, root: 'v', views: [{ id: 'v', diagram: 'bpmn', nodeIds: ['a', 'b'] }], nodes: [{ id: 'a', type: 'bpmn.StartEvent', label: 'OK' }, { id: 'b', type: 'bpmn.EndEvent', label: 'E' }], edges: [{ id: badObj(), type: 'bpmn.SequenceFlow', from: 'a', to: 'b' }] }, null],
    ['view.id badObj', { schemaVersion: 2, root: 'v', views: [{ id: badObj(), diagram: 'bpmn', nodeIds: ['ok'] }, { id: 'v', diagram: 'bpmn', nodeIds: ['ok'] }], nodes: [{ id: 'ok', type: 'bpmn.Task', label: 'OK' }], edges: [] }, null],
    ['opensView badObj', { schemaVersion: 2, root: 'v', views: [{ id: 'v', diagram: 'bpmn', nodeIds: ['sp'] }], nodes: [{ id: 'sp', type: 'bpmn.SubProcess', label: 'OK', opensView: badObj() }], edges: [] }, null],
    ['BoundaryEvent attachedTo Symbol', { schemaVersion: 2, root: 'v', views: [{ id: 'v', diagram: 'bpmn', nodeIds: ['ok', 'be'] }], nodes: [{ id: 'ok', type: 'bpmn.Task', label: 'OK' }, { id: 'be', type: 'bpmn.BoundaryEvent', label: 'BE', props: { definition: 'timer', attachedTo: sym } }], edges: [] }, null],
    ['BoundaryEvent attachedTo badObj', { schemaVersion: 2, root: 'v', views: [{ id: 'v', diagram: 'bpmn', nodeIds: ['ok', 'be'] }], nodes: [{ id: 'ok', type: 'bpmn.Task', label: 'OK' }, { id: 'be', type: 'bpmn.BoundaryEvent', label: 'BE', props: { definition: 'timer', attachedTo: badObj() } }], edges: [] }, null],
    ['non-array geo.nodes and geo.edges', { schemaVersion: 2, root: 'v', views: [{ id: 'v', diagram: 'bpmn', nodeIds: ['ok'] }], nodes: [{ id: 'ok', type: 'bpmn.Task', label: 'OK' }], edges: [] }, { nodes: { ok: { x: 0, y: 0, w: 100, h: 80 } }, edges: 'bad' }],
    ['Array node.id + BX_BAD char', { schemaVersion: 2, root: 'v', views: [{ id: 'v', diagram: 'bpmn', nodeIds: ['ok'] }], nodes: [{ id: ['a', 'b'], type: 'bpmn.Task', label: 'Arr\u0001' }, { id: 'ok', type: 'bpmn.Task', label: 'OK' }], edges: [] }, null],
    ['sibling badObj/Symbol props and view refs', { schemaVersion: 2, root: 'v', views: [{ id: 'v', diagram: 'bpmn', subject: badObj(), parent: sym, nodeIds: ['ok', badObj(), sym] }], nodes: [
      { id: 'ok', type: 'bpmn.Task', label: 'OK', props: { taskType: badObj() } },
      { id: 'ev', type: 'bpmn.StartEvent', label: 'EV', props: { definition: sym } },
      { id: 'an', type: 'bpmn.TextAnnotation', label: 'Note' },
      { id: sym, type: 'bpmn.SubProcess', label: 'Cyc', parent: sym },
      { id: 'p', type: 'bpmn.Participant', label: 'P', members: [{ id: badObj(), type: 'bpmn.Lane', label: 'L1', parent: sym }] },
    ], edges: [{ id: 'as1', type: 'bpmn.Association', from: 'ok', to: 'an', props: { direction: badObj() } }] }, null],
  ];

  for (const [label, m, geo] of cases) {
    const w = await write(m, 'v', geo, BpmnModdle());
    assert.ok(w.xml.includes('OK'), `${label}: expected valid XML with OK (got xmlLen=${w.xml.length}, report=${JSON.stringify(w.report)})`);
    assert.ok(w.report.every(r => typeof r.line === 'string' && typeof r.message === 'string'), `${label}: non-string report fields: ${JSON.stringify(w.report)}`);
    const back = await read(w.xml, BpmnModdle());
    assert.ok(back.model.nodes.some(n => n.label === 'OK'), `${label}: round-trip read failed to recover OK`);
  }

  // null model does not throw
  const wNull = await write(null, 'v', null, BpmnModdle());
  assert.ok(typeof wNull.xml === 'string' && wNull.report.every(r => typeof r.line === 'string'));
});

test('audit 84 [31]: writeBpmnXml excludes BX_LOOSE non-FlowNode elements from lane flowNodeRef', needs, async () => {
  const pool = {
    id: 'P1',
    type: 'bpmn.Participant',
    label: 'Pool',
    members: [
      { id: 'L1', type: 'bpmn.Lane', label: 'Outer' },
      { id: 'L2', type: 'bpmn.Lane', label: 'Inner', parent: 'L1' },
    ],
  };
  const validModel = {
    schemaVersion: 2,
    nodes: [
      pool,
      { id: 'T1', type: 'bpmn.Task', label: 'Work', parent: 'L2', props: { taskType: 'none' } },
      { id: 'A1', type: 'bpmn.TextAnnotation', label: 'Note', parent: 'L2' },
      { id: 'G1', type: 'bpmn.Group', label: 'Group', parent: 'L1' },
    ],
    edges: [],
    views: [{ id: 'v', diagram: 'bpmn', nodeIds: ['P1', 'T1', 'A1', 'G1'] }],
  };
  assert.deepEqual(validate(validModel).filter(p => p.level === 'error'), []);
  const wValid = await write(validModel, 'v', null, BpmnModdle());
  assert.deepEqual(wValid.xml.match(/<bpmn:flowNodeRef>[^<]+<\/bpmn:flowNodeRef>/g) || [],
    ['<bpmn:flowNodeRef>T1</bpmn:flowNodeRef>', '<bpmn:flowNodeRef>T1</bpmn:flowNodeRef>'], wValid.xml);

  const looseInLane = {
    schemaVersion: 2,
    nodes: [
      ...validModel.nodes,
      { id: 'D1', type: 'bpmn.DataObject', label: 'Doc', parent: 'L2' },
      { id: 'S1', type: 'bpmn.DataStoreReference', label: 'Store', parent: 'L1' },
    ],
    edges: [],
    views: [{ id: 'v', diagram: 'bpmn', nodeIds: ['P1', 'T1', 'A1', 'G1', 'D1', 'S1'] }],
  };
  const w = await write(looseInLane, 'v', null, BpmnModdle());
  const refs = w.xml.match(/<bpmn:flowNodeRef>[^<]+<\/bpmn:flowNodeRef>/g) || [];
  assert.deepEqual(refs, ['<bpmn:flowNodeRef>T1</bpmn:flowNodeRef>', '<bpmn:flowNodeRef>T1</bpmn:flowNodeRef>'], w.xml);
  for (const id of ['A1', 'G1', 'D1', 'S1']) {
    assert.ok(w.report.some(r => r.line === id && /written in its pool/.test(r.message)), `expected warning for ${id}: ${JSON.stringify(w.report)}`);
    assert.match(w.xml, new RegExp(`id="${id}"`), `${id} must still be written in process`);
  }

  const back = await read(w.xml, BpmnModdle());
  assert.deepEqual(validate(back.model).filter(p => p.level === 'error'), []);
  assert.equal(back.model.nodes.find(n => n.id === 'T1')?.parent, 'L2');
  for (const id of ['A1', 'G1', 'D1', 'S1']) {
    assert.equal(back.model.nodes.find(n => n.id === id)?.parent, 'P1', `${id} recovered in pool P1`);
  }
});

test('audit 85 [24]: writeBpmnXml reports falsy props.definition ("", false, 0) and falsy props.processRef (false, 0) instead of coercing them', needs, async () => {
  for (const kind of ['StartEvent', 'EndEvent', 'IntermediateThrowEvent', 'IntermediateCatchEvent', 'BoundaryEvent']) {
    const allowsNone = kind === 'StartEvent' || kind === 'EndEvent' || kind === 'IntermediateThrowEvent';
    for (const bad of ['', false, 0, NaN]) {
      const m = {
        schemaVersion: 2,
        root: 'v',
        nodes: [
          { id: 't', type: 'bpmn.Task', label: 'Work', props: { taskType: 'none' } },
          {
            id: 'ev',
            type: `bpmn.${kind}`,
            label: 'Ev',
            props: { definition: bad, ...(kind === 'BoundaryEvent' ? { attachedTo: 't' } : {}) },
          },
        ],
        edges: [],
        views: [{ id: 'v', diagram: 'bpmn', parent: null, nodeIds: ['t', 'ev'] }],
      };
      const w = await write(m, 'v', null, BpmnModdle());
      const want = `the definition ${bad === '' ? '' : String(bad)}, which a ${kind} may not take: not written`;
      assert.deepEqual(w.report, [{ line: 'ev', status: 'skipped', message: want }], `${kind} def=${String(bad)}`);
      assert.doesNotMatch(w.xml, /EventDefinition/, `${kind} def=${String(bad)} writes no eventDefinition`);
      const back = await read(w.xml, BpmnModdle());
      const evBack = back.model.nodes.find(n => n.id === 'ev');
      if (allowsNone) assert.equal(evBack?.props?.definition, 'none', `${kind} def=${String(bad)} reads back as none`);
      else assert.equal(evBack, undefined, `${kind} without definition is skipped on read`);
    }

    for (const undef of [undefined, null]) {
      const m = {
        schemaVersion: 2,
        root: 'v',
        nodes: [
          { id: 't', type: 'bpmn.Task', label: 'Work', props: { taskType: 'none' } },
          {
            id: 'ev',
            type: `bpmn.${kind}`,
            label: 'Ev',
            props: { ...(undef === null ? { definition: null } : {}), ...(kind === 'BoundaryEvent' ? { attachedTo: 't' } : {}) },
          },
        ],
        edges: [],
        views: [{ id: 'v', diagram: 'bpmn', parent: null, nodeIds: ['t', 'ev'] }],
      };
      const w = await write(m, 'v', null, BpmnModdle());
      if (allowsNone) assert.deepEqual(w.report, [], `${kind} def=${String(undef)} defaults cleanly`);
      else assert.deepEqual(w.report, [{ line: 'ev', status: 'skipped', message: `the definition none, which a ${kind} may not take: not written` }], `${kind} def=${String(undef)}`);
    }
  }

  // valid definitions still round-trip cleanly without reports
  const validEv = {
    schemaVersion: 2,
    root: 'v',
    nodes: [
      { id: 's', type: 'bpmn.StartEvent', label: 'S', props: { definition: 'message' } },
      { id: 't', type: 'bpmn.Task', label: 'T', props: { taskType: 'none' } },
      { id: 'ic', type: 'bpmn.IntermediateCatchEvent', label: 'IC', props: { definition: 'timer' } },
      { id: 'be', type: 'bpmn.BoundaryEvent', label: 'BE', props: { definition: 'timer', attachedTo: 't' } },
      { id: 'e', type: 'bpmn.EndEvent', label: 'E', props: { definition: 'terminate' } },
    ],
    edges: [],
    views: [{ id: 'v', diagram: 'bpmn', parent: null, nodeIds: ['s', 't', 'ic', 'be', 'e'] }],
  };
  const [wValid, backValid] = await roundTrip(validEv);
  assert.deepEqual(wValid.report, []);
  assert.equal(backValid.model.nodes.find(n => n.id === 's')?.props?.definition, 'message');
  assert.equal(backValid.model.nodes.find(n => n.id === 'e')?.props?.definition, 'terminate');

  // sibling: falsy non-text props.processRef (false, 0) warns on both populated and empty pools, while '' stays unset
  for (const withChild of [true, false]) {
    for (const bad of [false, 0, true, 1]) {
      const m = {
        schemaVersion: 2,
        root: 'v',
        nodes: [
          { id: 'P1', type: 'bpmn.Participant', label: 'Pool', props: { processRef: bad } },
          ...(withChild ? [{ id: 'T1', type: 'bpmn.Task', label: 'Work', parent: 'P1', props: { taskType: 'none' } }] : []),
        ],
        edges: [],
        views: [{ id: 'v', diagram: 'bpmn', parent: null, nodeIds: withChild ? ['P1', 'T1'] : ['P1'] }],
      };
      const w = await write(m, 'v', null, BpmnModdle());
      assert.deepEqual(w.report, [{ line: 'P1', status: 'skipped', message: 'props.processRef, which is not an XML name: not written' }], `withChild=${withChild} processRef=${String(bad)}`);
    }
    const mEmpty = {
      schemaVersion: 2,
      root: 'v',
      nodes: [
        { id: 'P1', type: 'bpmn.Participant', label: 'Pool', props: { processRef: '' } },
        ...(withChild ? [{ id: 'T1', type: 'bpmn.Task', label: 'Work', parent: 'P1', props: { taskType: 'none' } }] : []),
      ],
      edges: [],
      views: [{ id: 'v', diagram: 'bpmn', parent: null, nodeIds: withChild ? ['P1', 'T1'] : ['P1'] }],
    };
    const wEmpty = await write(mEmpty, 'v', null, BpmnModdle());
    assert.deepEqual(wEmpty.report, [], `withChild=${withChild} processRef="" stays unset`);
    if (!withChild) assert.doesNotMatch(wEmpty.xml, /processRef=/, 'black-box pool stays black-box for empty processRef');
  }
});

test('audit 86 [16]: writeBpmnXml skips throwing Proxy and prototype-getter siblings without discarding valid BPMN XML', needs, async () => {
  const proxyBomb = new Proxy({}, { get() { throw new Error('proxy boom'); } });
  const ownKeysProxy = new Proxy({ id: 'bad', type: 'bpmn.Task' }, { ownKeys() { throw new Error('ownKeys boom'); } });
  const propsOwnKeysProxy = new Proxy({}, { ownKeys() { throw new Error('props ownKeys boom'); } });
  class BadTask { get type() { return 'bpmn.Task'; } get id() { throw new Error('task id boom'); } }
  class BadLane { get type() { return 'bpmn.Lane'; } get id() { throw new Error('lane id boom'); } }
  const enumLabelThrow = { id: 't_lbl', type: 'bpmn.Task', get label() { throw new Error('label boom'); } };
  const enumPropThrow = { id: 't_prop', type: 'bpmn.Task', label: 'WithProp', props: { get g() { throw new Error('prop g boom'); } } };
  const propsProxyTask = { id: 't_ppx', type: 'bpmn.Task', label: 'WithPropsProxy', props: propsOwnKeysProxy };

  const siblingCases = [
    ['sibling Proxy node', { schemaVersion: 2, root: 'v', nodes: [{ id: 'ok', type: 'bpmn.Task', label: 'OK' }, proxyBomb], edges: [], views: [{ id: 'v', diagram: 'bpmn', nodeIds: ['ok'] }] }, null],
    ['sibling BadTask getter', { schemaVersion: 2, root: 'v', nodes: [{ id: 'ok', type: 'bpmn.Task', label: 'OK' }, new BadTask()], edges: [], views: [{ id: 'v', diagram: 'bpmn', nodeIds: ['ok'] }] }, null],
    ['sibling BadLane getter', { schemaVersion: 2, root: 'v', nodes: [{ id: 'P', type: 'bpmn.Participant', label: 'P', members: [{ id: 'L1', type: 'bpmn.Lane', label: 'L1' }, new BadLane()] }, { id: 'ok', type: 'bpmn.Task', label: 'OK', parent: 'L1' }], edges: [], views: [{ id: 'v', diagram: 'bpmn', nodeIds: ['P', 'ok'] }] }, null],
    ['sibling ownKeys Proxy node', { schemaVersion: 2, root: 'v', nodes: [{ id: 'ok', type: 'bpmn.Task', label: 'OK' }, ownKeysProxy], edges: [], views: [{ id: 'v', diagram: 'bpmn', nodeIds: ['ok'] }] }, null],
    ['sibling throwing label getter', { schemaVersion: 2, root: 'v', nodes: [{ id: 'ok', type: 'bpmn.Task', label: 'OK' }, enumLabelThrow], edges: [], views: [{ id: 'v', diagram: 'bpmn', nodeIds: ['ok', 't_lbl'] }] }, null],
    ['sibling throwing props getter', { schemaVersion: 2, root: 'v', nodes: [{ id: 'ok', type: 'bpmn.Task', label: 'OK' }, enumPropThrow, propsProxyTask], edges: [], views: [{ id: 'v', diagram: 'bpmn', nodeIds: ['ok', 't_prop', 't_ppx'] }] }, null],
    ['throwing geo Proxy', { schemaVersion: 2, root: 'v', nodes: [{ id: 'ok', type: 'bpmn.Task', label: 'OK' }], edges: [], views: [{ id: 'v', diagram: 'bpmn', nodeIds: ['ok'] }] }, proxyBomb],
  ];

  for (const [label, m, geo] of siblingCases) {
    const w = await write(m, 'v', geo, BpmnModdle());
    assert.ok(w.xml.includes('OK'), `${label}: expected valid XML with OK (report=${JSON.stringify(w.report)})`);
    assert.ok(w.report.every(r => typeof r.line === 'string' && typeof r.message === 'string'), `${label}: string report fields`);
    const back = await read(w.xml, BpmnModdle());
    assert.ok(back.model.nodes.some(n => n.label === 'OK'), `${label}: round-trip failed`);
  }

  // BadLane case still keeps the valid sibling lane L1
  const laneRes = await write(siblingCases[2][1], 'v', null, BpmnModdle());
  assert.ok(laneRes.xml.includes('L1'), 'valid sibling lane L1 must be kept');

  // Top-level throwing Proxy model does not throw uncaught
  const rootRes = await write(proxyBomb, 'v', null, BpmnModdle());
  assert.equal(rootRes.xml, '');
  assert.ok(rootRes.report.some(r => /the model/.test(r.message)));
});

test('audit 87 [19]: writeBpmnXml drops unreadable optional geo Proxies and preserves prototype-getter, non-enumerable, and stealth Proxy fields in bxSnap', needs, async () => {
  const validModel = {
    schemaVersion: 2,
    root: 'v',
    nodes: [{ id: 'OK', type: 'bpmn.Task', label: 'OK' }],
    edges: [],
    views: [{ id: 'v', diagram: 'bpmn', nodeIds: ['OK'] }],
  };

  // Case A: optional geo is ownKeys-throwing Proxy, revoked Proxy, getPrototypeOf-throwing Proxy, or has revoked nested nodes/edges
  const ownKeysGeo = new Proxy({}, { ownKeys() { throw new Error('geo-ownKeys'); } });
  const getProtoGeo = new Proxy({}, { getPrototypeOf() { throw new Error('geo-proto'); } });
  const { proxy: revokedGeo, revoke } = Proxy.revocable({}, {});
  revoke();
  const { proxy: revokedArr, revoke: revokeArr } = Proxy.revocable([], {});
  revokeArr();

  for (const [label, g] of [
    ['ownKeys Proxy geo', ownKeysGeo],
    ['getPrototypeOf Proxy geo', getProtoGeo],
    ['revoked Proxy geo', revokedGeo],
    ['nested revoked geo.nodes + ownKeys geo.edges', { nodes: revokedArr, edges: ownKeysGeo }],
  ]) {
    const w = await write(validModel, 'v', g, BpmnModdle());
    assert.ok(w.xml.includes('id="OK"'), `${label}: expected valid XML with OK (report=${JSON.stringify(w.report)})`);
    assert.deepEqual(w.report, [], `${label}: expected empty report`);
    const back = await read(w.xml, BpmnModdle());
    assert.ok(back.model.nodes.some(n => n.id === 'OK'), `${label}: round-trip failed`);
  }

  // GeoProto custom prototype getters for nodes/edges/x/y/w/h/pts are preserved into DI
  class GeoNodeProto {
    get id() { return 'OK'; }
    get x() { return 120; }
    get y() { return 240; }
    get w() { return 140; }
    get h() { return 88; }
  }
  class GeoEdgeProto {
    get id() { return 'f1'; }
    get pts() { return [[120, 284], [300, 284]]; }
  }
  class GeoProto {
    get nodes() { return [new GeoNodeProto()]; }
    get edges() { return [new GeoEdgeProto()]; }
  }
  const geoModel = {
    schemaVersion: 2,
    root: 'v',
    nodes: [{ id: 'OK', type: 'bpmn.Task', label: 'OK' }, { id: 'T2', type: 'bpmn.Task', label: 'T2' }],
    edges: [{ id: 'f1', type: 'bpmn.SequenceFlow', from: 'OK', to: 'T2' }],
    views: [{ id: 'v', diagram: 'bpmn', nodeIds: ['OK', 'T2'] }],
  };
  const wGeo = await write(geoModel, 'v', new GeoProto(), BpmnModdle());
  assert.deepEqual(wGeo.report, []);
  const { rootElement: defsGeo } = await BpmnModdle().fromXML(wGeo.xml);
  const pe = defsGeo.diagrams[0].plane.planeElement;
  const okShape = pe.find(x => x.$type === 'bpmndi:BPMNShape' && x.bpmnElement.id === 'OK');
  assert.deepEqual([okShape.bounds.x, okShape.bounds.y, okShape.bounds.width, okShape.bounds.height], [120, 240, 140, 88]);
  const f1Edge = pe.find(x => x.$type === 'bpmndi:BPMNEdge' && x.bpmnElement.id === 'f1');
  assert.deepEqual(f1Edge.waypoint.map(p => [p.x, p.y]), [[120, 284], [300, 284]]);

  // Case B: EdgeProto, ModelProto, ViewProto, NodeProto, PropsProto, non-enumerable getters, and stealth Proxy
  class ExtProto { get bpmn() { return { condition: 'x > 0' }; } }
  class EdgeProto {
    get from() { return 't1'; }
    get to() { return 't2'; }
    get ext() { return new ExtProto(); }
  }
  const edge = Object.assign(new EdgeProto(), { id: 'e1', type: 'bpmn.SequenceFlow' });
  const siblingThrow = new Proxy({}, { get(t, k) { if (k === 'id') throw new Error('sib'); return t[k]; } });

  for (const [label, nodes, expectReport] of [
    ['EdgeProto with get ext() alone', [{ id: 't1', type: 'bpmn.Task', label: 'T1' }, { id: 't2', type: 'bpmn.Task', label: 'T2' }], ['e1: what it keeps under ext.bpmn: not written']],
    ['EdgeProto alongside throwing sibling Proxy', [{ id: 't1', type: 'bpmn.Task', label: 'T1' }, { id: 't2', type: 'bpmn.Task', label: 'T2' }, siblingThrow], ['an element that throws when read (sib): not written', 'e1: what it keeps under ext.bpmn: not written']],
  ]) {
    const w = await write({ schemaVersion: 2, root: 'v', nodes, edges: [edge], views: [{ id: 'v', diagram: 'bpmn', nodeIds: ['t1', 't2'] }] }, 'v', null, BpmnModdle());
    assert.ok(w.xml.includes('id="e1"'), `${label}: e1 missing from XML\n${w.xml}`);
    assert.deepEqual(w.report.map(r => `${r.line ? r.line + ': ' : ''}${r.message}`), expectReport, label);
  }

  class ViewProto {
    get id() { return 'subV'; }
    get diagram() { return 'bpmn'; }
    get title() { return 'Sub View'; }
    get subject() { return 'sp'; }
    get parent() { return 'mainV'; }
    get nodeIds() { return ['st', 'en']; }
  }
  class SubPropsProto { get default() { return 'f1'; } get documentation() { return 'Sub doc'; } }
  class SubProto {
    get id() { return 'sp'; }
    get type() { return 'bpmn.SubProcess'; }
    get label() { return 'Sub'; }
    get opensView() { return 'subV'; }
    get props() { return new SubPropsProto(); }
  }
  class ModelProto {
    get root() { return 'mainV'; }
    get title() { return 'Proto Model'; }
    get nodes() {
      return [
        new SubProto(),
        { id: 'st', type: 'bpmn.StartEvent', label: 'S', parent: 'sp' },
        { id: 'en', type: 'bpmn.EndEvent', label: 'E', parent: 'sp' },
      ];
    }
    get edges() { return [{ id: 'f1', type: 'bpmn.SequenceFlow', from: 'sp', to: 'sp' }]; }
    get views() { return [{ id: 'mainV', diagram: 'bpmn', parent: null, nodeIds: ['sp'] }, new ViewProto()]; }
  }
  const nonEnumEdge = { id: 'f2', type: 'bpmn.SequenceFlow' };
  Object.defineProperty(nonEnumEdge, 'from', { get() { return 'st'; } });
  Object.defineProperty(nonEnumEdge, 'to', { get() { return 'en'; } });
  const stealthEdge = new Proxy({ id: 'f3', type: 'bpmn.SequenceFlow' }, {
    ownKeys(t) { return Reflect.ownKeys(t); },
    get(t, k) { if (k === 'from') return 'st'; if (k === 'to') return 'en'; return t[k]; },
  });
  const protoM = new ModelProto();
  const wProto = await write({
    schemaVersion: 2,
    root: protoM.root,
    title: protoM.title,
    nodes: [...protoM.nodes, siblingThrow],
    edges: [nonEnumEdge, stealthEdge],
    views: protoM.views,
  }, 'mainV', null, BpmnModdle());
  for (const id of ['sp', 'st', 'en', 'f2', 'f3', 'mainV', 'subV']) {
    assert.ok(wProto.xml.includes(`id="${id}"`), `missing ${id} in XML`);
  }
  assert.match(wProto.xml, /name="Proto Model"/);
  assert.match(wProto.xml, /<bpmn:documentation>Sub doc<\/bpmn:documentation>/);
  assert.match(wProto.xml, /name="Sub View"/);
  const wFullProto = await write(new ModelProto(), 'mainV', null, BpmnModdle());
  assert.match(wFullProto.xml, /id="sp"/);
  assert.match(wFullProto.xml, /id="subV"/);
  assert.match(wFullProto.xml, /default="f1"/);
  assert.deepEqual(wFullProto.report, []);
});

test('audit 87 [20]: writeBpmnXml reports invalid non-null Participant parents and missing/non-container node parents once each', needs, async () => {
  // 1) Nested or invalid Participant parents warn and write all pools at top level
  const mPool = {
    schemaVersion: 2,
    root: 'v',
    nodes: [
      { id: 'p1', type: 'bpmn.Participant', label: 'P1', parent: 'p2' },
      { id: 'p2', type: 'bpmn.Participant', label: 'P2' },
      { id: 'p3', type: 'bpmn.Participant', label: 'P3', parent: 'p3' },
      { id: 'p4', type: 'bpmn.Participant', label: 'P4', parent: '' },
    ],
    edges: [],
    views: [{ id: 'v', diagram: 'bpmn', parent: null, nodeIds: ['p1', 'p2', 'p3', 'p4'] }],
  };
  const [wPool, backPool] = await roundTrip(mPool);
  assert.deepEqual(wPool.report.map(r => `${r.line}: ${r.message}`), [
    'p1: parent p2, which BPMN gives no Participant (written at the top level): not written',
    'p3: parent p3, which BPMN gives no Participant (written at the top level): not written',
    'p4: parent , which BPMN gives no Participant (written at the top level): not written',
  ]);
  assert.deepEqual(backPool.model.nodes.map(n => [n.id, n.parent ?? null]), [['p1', null], ['p2', null], ['p3', null], ['p4', null]]);

  // 2) Missing, unwritten, and non-container parents on flow nodes (including BoundaryEvent) and BX_LOOSE nodes
  const mNodes = {
    schemaVersion: 2,
    root: 'v',
    nodes: [
      { id: 'P', type: 'bpmn.Participant', label: 'Pool', members: [{ id: 'L1', type: 'bpmn.Lane', label: 'Lane' }] },
      { id: 't1', type: 'bpmn.Task', label: 'T1', parent: 'ghost', props: { taskType: 'none' } },
      { id: 't2', type: 'bpmn.Task', label: 'T2', parent: 'L1', props: { taskType: 'none' } },
      { id: 't3', type: 'bpmn.Task', label: 'T3', parent: 't2', props: { taskType: 'none' } },
      { id: 'be', type: 'bpmn.BoundaryEvent', label: 'BE', parent: 't2', props: { definition: 'timer', attachedTo: 't2' } },
      { id: 'sp', type: 'bpmn.SubProcess', label: 'SP', parent: 't2' },
      { id: 'd1', type: 'bpmn.DataObject', label: 'D1', parent: 'ghost' },
      { id: 'd2', type: 'bpmn.DataObject', label: 'D2', parent: 't2' },
      { id: 'a1', type: 'bpmn.TextAnnotation', label: 'A1', parent: 't2' },
      { id: 'g1', type: 'bpmn.Group', label: 'G1', parent: 'mys' },
      { id: 'mys', type: 'bpmn.Mystery', label: 'Mys' },
      { id: 't4', type: 'bpmn.Task', label: 'T4', parent: 't5', props: { taskType: 'none' } },
      { id: 't5', type: 'bpmn.Task', label: 'T5', parent: 't5', props: { taskType: 'none' } },
    ],
    edges: [
      { id: 'f1', type: 'bpmn.SequenceFlow', from: 't3', to: 't2' },
      { id: 'ass1', type: 'bpmn.Association', from: 'a1', to: 't3' },
    ],
    views: [{ id: 'v', diagram: 'bpmn', parent: null, nodeIds: ['P', 't1', 't2', 't3', 'be', 'sp', 'd1', 'd2', 'a1', 'g1', 't4', 't5'] }],
  };
  const [wNodes, backNodes] = await roundTrip(mNodes);
  assert.deepEqual(wNodes.report.map(r => `${r.line}: ${r.message}`), [
    't5: parent t5, which leads round to this element (written at the top of its process): not written',
    'mys: bpmn.Mystery, outside the subset: not written',
    't1: parent ghost, which is no element written (written at the top of its process): not written',
    't3: parent t2, a Task, which is no container (written outside it): not written',
    'be: parent t2, a Task, which is no container (written outside it): not written',
    'sp: parent t2, a Task, which is no container (written outside it): not written',
    'd1: parent ghost, which is no element written (written at the top of its process): not written',
    'd2: parent t2, a Task, which is no container (written outside it): not written',
    'a1: parent t2, a Task, which is no container (written outside it): not written',
    'g1: parent mys, which is no element written (written at the top of its process): not written',
    't4: parent t5, a Task, which is no container (written outside it): not written',
  ]);
  // t3 and d2 inside t2 (which is in P/L1) sit in P's process (not L1's flowNodeRef)
  assert.equal(backNodes.model.nodes.find(n => n.id === 't3').parent, 'P');
  assert.equal(backNodes.model.nodes.find(n => n.id === 'd2').parent, 'P');
  assert.equal(backNodes.model.nodes.find(n => n.id === 't1').parent, undefined);

  // Valid Participant / Lane / SubProcess parents still report nothing
  const mValid = {
    schemaVersion: 2,
    root: 'v',
    nodes: [
      { id: 'P', type: 'bpmn.Participant', label: 'Pool', members: [{ id: 'L1', type: 'bpmn.Lane', label: 'Lane' }] },
      { id: 'sp', type: 'bpmn.SubProcess', label: 'SP', parent: 'L1' },
      { id: 't1', type: 'bpmn.Task', label: 'T1', parent: 'sp', props: { taskType: 'none' } },
      { id: 'd1', type: 'bpmn.DataObject', label: 'D1', parent: 'P' },
      { id: 'd2', type: 'bpmn.DataObject', label: 'D2', parent: 'sp' },
      { id: 'a1', type: 'bpmn.TextAnnotation', label: 'A1', parent: 'P' },
    ],
    edges: [],
    views: [{ id: 'v', diagram: 'bpmn', parent: null, nodeIds: ['P', 'sp', 't1', 'd1', 'd2', 'a1'] }],
  };
  assert.deepEqual((await write(mValid, 'v', null, BpmnModdle())).report, []);
});

test('audit 88 [23]: writeBpmnXml scales linearly across large pools, nested lanes, subprocesses, and colliding ids (timed)', async () => {
  const stubModdle = {
    create(type) { return { $type: type, $attrs: {}, $descriptor: { properties: [] } }; },
    async toXML() { return { xml: '<definitions/>' }; },
  };
  const cases = [
    ['flat sibling lanes', n => ({
      schemaVersion: 2,
      root: 'v1',
      nodes: [{ id: 'p1', type: 'bpmn.Participant', label: 'P1', members: Array.from({ length: n }, (_, i) => ({ id: `l${i}`, type: 'bpmn.Lane', label: `l${i}` })) }],
      edges: [],
      views: [{ id: 'v1', diagram: 'bpmn', nodeIds: ['p1'] }],
    })],
    ['nested lanes', n => ({
      schemaVersion: 2,
      root: 'v1',
      nodes: [{ id: 'p1', type: 'bpmn.Participant', label: 'P1', members: Array.from({ length: n }, (_, i) => ({ id: `l${i}`, type: 'bpmn.Lane', label: `l${i}`, ...(i ? { parent: `l${i - 1}` } : {}) })) }],
      edges: [],
      views: [{ id: 'v1', diagram: 'bpmn', nodeIds: ['p1'] }],
    })],
    ['pools + 1 lane each', n => {
      const nodes = Array.from({ length: n }, (_, i) => ({ id: `p${i}`, type: 'bpmn.Participant', label: `P${i}`, members: [{ id: `l${i}`, type: 'bpmn.Lane', label: `l${i}` }] }));
      return { schemaVersion: 2, root: 'v1', nodes, edges: [], views: [{ id: 'v1', diagram: 'bpmn', nodeIds: nodes.map(x => x.id) }] };
    }],
    ['flat subprocesses', n => {
      const nodes = Array.from({ length: n }, (_, i) => ({ id: `sp${i}`, type: 'bpmn.SubProcess', label: `sp${i}` }));
      return { schemaVersion: 2, root: 'v1', nodes, edges: [], views: [{ id: 'v1', diagram: 'bpmn', nodeIds: nodes.map(x => x.id) }] };
    }],
    ['deep task holder chain', n => {
      const nodes = [
        { id: 'P', type: 'bpmn.Participant', label: 'P' },
        ...Array.from({ length: n }, (_, i) => ({ id: `t${i}`, type: 'bpmn.Task', label: `t${i}`, parent: i ? `t${i - 1}` : 'P', props: { taskType: 'none' } })),
      ];
      return { schemaVersion: 2, root: 'v1', nodes, edges: [], views: [{ id: 'v1', diagram: 'bpmn', nodeIds: nodes.map(x => x.id) }] };
    }],
    ['colliding group value ids', n => {
      const nodes = Array.from({ length: n }, (_, i) => ({ id: i ? 'T-2' : 'T', type: 'bpmn.Group', label: `G${i}` }));
      return { schemaVersion: 2, root: 'v1', nodes, edges: [], views: [{ id: 'v1', diagram: 'bpmn', nodeIds: [] }] };
    }],
  ];

  const measure = async m => {
    await write(m, 'v1', null, stubModdle);
    let best = Infinity;
    for (let k = 0; k < 3; k++) {
      const t0 = performance.now();
      const res = await write(m, 'v1', null, stubModdle);
      best = Math.min(best, performance.now() - t0);
      assert.ok(res.xml.length > 0);
    }
    return best;
  };

  for (const [label, mk] of cases) {
    const quarter = await measure(mk(1500));
    const full = await measure(mk(6000));
    assert.ok(full < 12 * Math.max(quarter, 2), `${label}: four times size took ${(full / Math.max(quarter, 2)).toFixed(1)}x (${quarter.toFixed(1)}ms vs ${full.toFixed(1)}ms)`);
  }
});

test('audit 88 [23]: writeBpmnXml preserves lane cycle topology, SubProcess expansion, and multi-view edges with moddle', needs, async () => {
  const m = {
    schemaVersion: 2,
    root: 'v1',
    nodes: [
      { id: 'P', type: 'bpmn.Participant', label: 'Pool', members: [
        { id: 'L3', type: 'bpmn.Lane', label: 'L3', parent: 'L1' },
        { id: 'L1', type: 'bpmn.Lane', label: 'L1', parent: 'L2' },
        { id: 'L2', type: 'bpmn.Lane', label: 'L2', parent: 'L1' },
        { id: 'L0', type: 'bpmn.Lane', label: 'L0' },
      ] },
      { id: 'spExp', type: 'bpmn.SubProcess', label: 'Expanded', parent: 'P' },
      { id: 'spCol', type: 'bpmn.SubProcess', label: 'Collapsed', parent: 'P', opensView: 'v2' },
      { id: 'tInExp', type: 'bpmn.Task', label: 'InExp', parent: 'spExp', props: { taskType: 'none' } },
      { id: 'tInCol', type: 'bpmn.Task', label: 'InCol', parent: 'spCol', props: { taskType: 'none' } },
      { id: 'tOuter1', type: 'bpmn.Task', label: 'O1', parent: 'L3', props: { taskType: 'none' } },
      { id: 'tOuter2', type: 'bpmn.Task', label: 'O2', parent: 'L0', props: { taskType: 'none' } },
    ],
    edges: [
      { id: 'fOuter', type: 'bpmn.SequenceFlow', from: 'tOuter1', to: 'tOuter2' },
      { id: 'fSub', type: 'bpmn.SequenceFlow', from: 'tInExp', to: 'tInExp' },
      { id: 'fCol', type: 'bpmn.SequenceFlow', from: 'tInCol', to: 'tInCol' },
    ],
    views: [
      { id: 'v1', diagram: 'bpmn', parent: null, nodeIds: ['P', 'spExp', 'spCol', 'tInExp', 'tOuter1', 'tOuter2'] },
      { id: 'v2', diagram: 'bpmn', parent: 'v1', subject: 'spCol', nodeIds: ['tInCol'] },
    ],
  };
  const [w, back] = await roundTrip(m);
  assert.deepEqual(w.report.map(r => `${r.line}: ${r.message}`), [
    'L1: parent L2, which leads round to this lane (written at the top of its pool): not written',
    'L2: parent L1, which leads round to this lane (written at the top of its pool): not written',
  ]);
  const members = back.model.nodes.find(n => n.id === 'P').members;
  assert.deepEqual(members, [
    { id: 'L1', type: 'bpmn.Lane', label: 'L1' },
    { id: 'L3', type: 'bpmn.Lane', label: 'L3', parent: 'L1' },
    { id: 'L2', type: 'bpmn.Lane', label: 'L2' },
    { id: 'L0', type: 'bpmn.Lane', label: 'L0' },
  ]);
  const { rootElement: defs } = await BpmnModdle().fromXML(w.xml);
  const v1Shapes = defs.diagrams[0].plane.planeElement;
  assert.equal(v1Shapes.find(x => x.bpmnElement.id === 'spExp').isExpanded, true);
  assert.equal(v1Shapes.find(x => x.bpmnElement.id === 'spCol').isExpanded, false);
  assert.deepEqual(v1Shapes.filter(x => x.$type === 'bpmndi:BPMNEdge').map(x => x.bpmnElement.id), ['fOuter', 'fSub']);
  assert.deepEqual(defs.diagrams[1].plane.planeElement.filter(x => x.$type === 'bpmndi:BPMNEdge').map(x => x.bpmnElement.id), ['fCol']);
});

test('audit 91 [16]: dropped boundary events preserve report, onceOf, firstLost.at, skipped, pending, and tagged order alongside fallback view collisions', needs, async () => {
  const mk = (di, body) => `<?xml version="1.0"?><definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:d="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:x="urn:x" id="defs" targetNamespace="x">
    <category id="cat"><categoryValue id="cv" value="Grp"/></category>
    <process id="p0" name="Loose">${body}</process>${di}</definitions>`;
  const body = '<scriptTask id="calc"/><task id="t"/><dataObjectReference id="dr" dataObjectRef="o"/><dataObject id="o"/><group id="g" categoryValueRef="cv"/>'
    + '<boundaryEvent id="b1" attachedToRef="calc" parallelMultiple="true" categoryValueRef="cv"><outputSet id="os1"/><dataOutput id="do1"/><property id="pr1"/><dataOutputAssociation id="da1"><targetRef>dr</targetRef></dataOutputAssociation><timerEventDefinition/></boundaryEvent>'
    + '<boundaryEvent id="bKeep" attachedToRef="t" parallelMultiple="true" categoryValueRef="cv"><timerEventDefinition/></boundaryEvent>'
    + '<boundaryEvent id="b2"><messageEventDefinition/></boundaryEvent>';
  const diFull = Array.from({ length: 4 }, (_, i) => `<d:BPMNDiagram id="${i === 0 ? 'process' : `process-${i + 1}`}"><d:BPMNPlane/></d:BPMNDiagram>`).join('');
  const r1 = await read(mk(diFull, body), BpmnModdle());
  assert.deepEqual(validate(r1.model).filter(p => p.level === 'error'), []);
  assert.deepEqual(r1.model.nodes.map(n => n.id), ['t', 'dr', 'bKeep', 'g']);
  assert.deepEqual(r1.model.nodes.find(n => n.id === 'bKeep').props, { definition: 'timer', cancelActivity: true, attachedTo: 't', categoryValueRef: ['g'] });
  assert.deepEqual(r1.model.edges, []);
  assert.deepEqual(r1.model.ext.bpmn.skipped.map(s => [s.parent, s.element.id]), [[undefined, 'calc'], [undefined, 'b1'], [undefined, 'b2']]);
  assert.equal(r1.report[0].line, 'p0');
  assert.match(r1.report[0].message, /process p0 \("Loose"\), in no pool: .*its id and name not kept/);
  const lines = r1.report.map(x => `${x.line}:${x.message}`);
  const okIdx = lines.findIndex(s => s.startsWith('bKeep:the attribute parallelMultiple="true"'));
  const b1Idx = lines.findIndex(s => s.startsWith('b1:BoundaryEvent whose host calc is not read'));
  assert.ok(okIdx > 0 && b1Idx > okIdx, JSON.stringify(lines));

  // when "process-3" is free between "process-2" and "process-4", fallback process id is "process-3"
  const diGap = '<d:BPMNDiagram id="process"><d:BPMNPlane/></d:BPMNDiagram><d:BPMNDiagram id="process-2"><d:BPMNPlane/></d:BPMNDiagram><d:BPMNDiagram id="process-4"><d:BPMNPlane/></d:BPMNDiagram>';
  const r2 = await read(mk(diGap, '<task id="t"/>').replace('id="p0"', 'id="process-3"'), BpmnModdle());
  assert.deepEqual(r2.report.filter(x => x.line === 'process-3').map(x => x.message), ['process process-3 ("Loose"), in no pool: its elements are read in no pool, its name not kept']);

  // droppedReport keeps effective report length at BX_MAX (1000) so skip() replaces dropped foreign lines
  const manyTasks = Array.from({ length: 500 }, (_, i) => `<task id="t${i}" x:k="1"/>`).join('');
  const manyBes = Array.from({ length: 600 }, (_, i) => `<boundaryEvent id="b${i}" x:k="1"><timerEventDefinition/></boundaryEvent>`).join('');
  const rCap = await read(mk('', manyTasks + manyBes), BpmnModdle());
  assert.equal(rCap.report.length, 1001);
  assert.equal(rCap.report.filter(x => x.line.startsWith('t') && x.message.includes('the attribute x:k')).length, 500);
  assert.equal(rCap.report.filter(x => x.line.startsWith('b') && x.message.includes('BoundaryEvent on no host')).length, 500);
  assert.equal(rCap.report[1000].message, '202 more items like these: not listed');
});

test('audit 91 [16]: readBpmnXml scales linearly for dropped boundary events and colliding fallback process views (timed)', needs, async () => {
  const D = 'xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:d="http://www.omg.org/spec/BPMN/20100524/DI" id="d" targetNamespace="x"';
  const measure = async fn => {
    await fn();
    await fn();
    let best = Infinity, out;
    for (let k = 0; k < 4; k++) {
      const t0 = performance.now();
      out = await fn();
      best = Math.min(best, performance.now() - t0);
    }
    return [best, out];
  };

  // 1) Dropped boundary events + tasks / properties / associations (parsed once by BpmnModdle to isolate readBpmnXml)
  const mkBETask = (nb, nt) => `<definitions ${D}><process id="p">${
    Array.from({ length: nb }, (_, i) => `<boundaryEvent id="b${i.toString(36)}"><timerEventDefinition/></boundaryEvent>`).join('')
  }${Array.from({ length: nt }, (_, i) => `<task id="t${i.toString(36)}"/>`).join('')}</process></definitions>`;
  const mkBEProp = n => `<definitions ${D}><process id="p">${
    Array.from({ length: n }, (_, i) => `<boundaryEvent id="b${i.toString(36)}"><timerEventDefinition/><property id="p${i.toString(36)}"/><dataOutputAssociation id="a${i.toString(36)}"/></boundaryEvent>`).join('')
  }</process></definitions>`;
  const mk1BEProps = n => `<definitions ${D}><process id="p"><boundaryEvent id="b0"><timerEventDefinition/>${
    Array.from({ length: n }, (_, i) => `<property id="p${i.toString(36)}"/>`).join('')
  }</boundaryEvent></process></definitions>`;

  for (const [label, qXml, fXml, checkFn] of [
    ['dropped BEs + tasks', mkBETask(2000, 5000), mkBETask(8000, 20000), r => r.model.nodes.length === 20000 && r.model.ext.bpmn.skipped.length === 8000],
    ['dropped BEs + properties + associations', mkBEProp(2200), mkBEProp(8800), r => r.model.nodes.length === 0 && r.model.ext.bpmn.skipped.length === 8800],
    ['1 dropped BE + many properties', mk1BEProps(10000), mk1BEProps(40000), r => r.model.nodes.length === 0 && r.model.ext.bpmn.skipped[0].element.properties.length === 40000],
  ]) {
    assert.ok(fXml.length <= (1 << 20), `${label} exceeds BX_LIMIT: ${fXml.length}`);
    const qParsed = await BpmnModdle().fromXML(qXml), fParsed = await BpmnModdle().fromXML(fXml);
    const [qMs] = await measure(() => read(qXml, { async fromXML() { return qParsed; } }));
    const [fMs, fOut] = await measure(() => read(fXml, { async fromXML() { return fParsed; } }));
    assert.ok(checkFn(fOut), `${label}: unexpected model shape`);
    assert.ok(fMs < 8.5 * Math.max(qMs, 2), `${label}: 4x size took ${(fMs / Math.max(qMs, 2)).toFixed(2)}x (${qMs.toFixed(2)}ms vs ${fMs.toFixed(2)}ms)`);
  }

  // 2) Colliding fallback process view IDs with real BpmnModdle() inside BX_LIMIT
  const mkViews = n => `<definitions ${D}><process id="p0"><task id="t1"/></process>${
    Array.from({ length: n }, (_, i) => `<d:BPMNDiagram id="${i === 0 ? 'process' : `process-${i + 1}`}"/>`).join('')
  }</definitions>`;
  const qViews = mkViews(7000), fViews = mkViews(28000);
  assert.ok(fViews.length <= (1 << 20));
  const [qvMs] = await measure(() => read(qViews, BpmnModdle()));
  const [fvMs, fvOut] = await measure(() => read(fViews, BpmnModdle()));
  assert.equal(fvOut.model.views.length, 28000);
  assert.ok(fvOut.report[0].message.includes('its id not kept'));
  assert.ok(fvMs < 8.5 * Math.max(qvMs, 2), `fallback views: 4x size took ${(fvMs / Math.max(qvMs, 2)).toFixed(2)}x (${qvMs.toFixed(2)}ms vs ${fvMs.toFixed(2)}ms)`);
});

test('audit 92 [21]: bxNeedsCopy() and bxSnap() handle hidden and throwing Proxy array indices beyond index 0 in model and geo', needs, async () => {
  // 1) model.nodes Proxy with ownKeys omitting index 1, nodes[1] throwing
  for (const [label, keys] of [['omits index 1', ['0', 'length']], ['omits all indices', ['length']]]) {
    const nodesProxy = new Proxy(
      [{ id: 't1', type: 'bpmn.Task', label: 'KeepMe' }, { id: 't2', type: 'bpmn.Task', label: 'Bad' }],
      {
        ownKeys: () => keys,
        getOwnPropertyDescriptor: (t, k) => Reflect.getOwnPropertyDescriptor(t, k),
        get(t, k, r) {
          if (k === '1') throw new Error('NODES[1] BOOM');
          return Reflect.get(t, k, r);
        },
      },
    );
    const w = await write({ schemaVersion: 2, root: 'v', nodes: nodesProxy, edges: [], views: [{ id: 'v', diagram: 'bpmn', nodeIds: ['t1'] }] }, 'v', null, BpmnModdle());
    assert.ok(w.xml.includes('KeepMe'), `${label}: KeepMe dropped (${JSON.stringify(w.report)})`);
    assert.ok(w.report.some(r => r.message.includes('NODES[1] BOOM')), `${label}: ${JSON.stringify(w.report)}`);
  }

  // 2) geo.edges[0].pts Proxy with throwing pts[1] falls back to valid DI without losing model export
  const validModel = {
    schemaVersion: 2,
    root: 'v',
    nodes: [{ id: 't1', type: 'bpmn.Task', label: 'KeepMe' }, { id: 't2', type: 'bpmn.Task', label: 'Next' }],
    edges: [{ id: 'e1', type: 'bpmn.SequenceFlow', from: 't1', to: 't2' }],
    views: [{ id: 'v', diagram: 'bpmn', nodeIds: ['t1', 't2'] }],
  };
  const ptsThrowProxy = new Proxy([[0, 0], [100, 100]], {
    ownKeys: () => ['0', 'length'],
    getOwnPropertyDescriptor: (t, k) => Reflect.getOwnPropertyDescriptor(t, k),
    get(t, k, r) {
      if (k === '1') throw new Error('PTS[1] BOOM');
      return Reflect.get(t, k, r);
    },
  });
  const wGeoThrow = await write(validModel, 'v', {
    nodes: [{ id: 't1', x: 0, y: 0, w: 100, h: 80 }, { id: 't2', x: 200, y: 0, w: 100, h: 80 }],
    edges: [{ id: 'e1', pts: ptsThrowProxy }],
  }, BpmnModdle());
  assert.ok(wGeoThrow.xml.includes('KeepMe') && wGeoThrow.xml.includes('Next'));
  assert.deepEqual(wGeoThrow.report, []);
  const { rootElement: defsThrow } = await BpmnModdle().fromXML(wGeoThrow.xml);
  const edgeDI = defsThrow.diagrams[0].plane.planeElement.find(x => x.$type === 'bpmndi:BPMNEdge');
  assert.equal(edgeDI.waypoint.length, 2, 'valid fallback waypoints when pts[1] throws');

  // 3) Hidden valid elements in Proxy model.nodes (with sibling getter or ModelProto) and hidden valid geo pts[1] are preserved
  const hiddenNodes = new Proxy([{ id: 't1', type: 'bpmn.Task', label: 'KeepMe' }], {
    ownKeys: () => ['length'],
    getOwnPropertyDescriptor: (t, k) => (k === '0' ? undefined : Reflect.getOwnPropertyDescriptor(t, k)),
    get: (t, k, r) => Reflect.get(t, k, r),
  });
  const wTitle = await write({ schemaVersion: 2, root: 'v', get title() { throw new Error('title boom'); }, nodes: hiddenNodes, edges: [], views: [{ id: 'v', diagram: 'bpmn', nodeIds: ['t1'] }] }, 'v', null, BpmnModdle());
  assert.ok(wTitle.xml.includes('KeepMe'), JSON.stringify(wTitle.report));
  assert.ok(!wTitle.report.some(r => /no element written/.test(r.message)), JSON.stringify(wTitle.report));

  class ModelProto {
    get root() { return 'v'; }
    get nodes() { return hiddenNodes; }
    get edges() { return []; }
    get views() { return [{ id: 'v', diagram: 'bpmn', nodeIds: ['t1'] }]; }
  }
  const wProto = await write(new ModelProto(), 'v', null, BpmnModdle());
  assert.ok(wProto.xml.includes('KeepMe'));
  assert.deepEqual(wProto.report, []);

  const ptsHiddenValid = new Proxy([[10, 20], [310, 40]], {
    ownKeys: () => ['0', 'length'],
    getOwnPropertyDescriptor: (t, k) => (k === '1' ? undefined : Reflect.getOwnPropertyDescriptor(t, k)),
    get: (t, k, r) => Reflect.get(t, k, r),
  });
  const wGeoValid = await write(validModel, 'v', {
    nodes: [{ id: 't1', x: 0, y: 0, w: 100, h: 80 }, { id: 't2', x: 300, y: 0, w: 100, h: 80 }],
    edges: [{ id: 'e1', pts: ptsHiddenValid }],
  }, BpmnModdle());
  const { rootElement: defsValid } = await BpmnModdle().fromXML(wGeoValid.xml);
  const wp = defsValid.diagrams[0].plane.planeElement.find(x => x.$type === 'bpmndi:BPMNEdge').waypoint;
  assert.deepEqual(wp.map(p => [p.x, p.y]), [[10, 20], [310, 40]]);
});

test('write rejects huge sparse arrays and huge Proxies cleanly without hanging, while keeping small holey arrays (audit 93)', needs, async () => {
  const { spawnSync } = await import('node:child_process');
  const rootUrl = new URL('..', import.meta.url).href;
  const moddleDir = process.env.UMLIMATOR_BPMN_MODDLE || process.cwd();
  const child = `
    import assert from 'node:assert/strict';
    import { createRequire } from 'node:module';
    import path from 'node:path';
    const root = process.argv[1];
    const moddleDir = process.argv[2];
    const req = createRequire(path.join(moddleDir, 'x.js'));
    const { BpmnModdle } = req('bpmn-moddle');
    const { writeBpmnXml } = await import(new URL('src/readers/bpmn-xml.js', root).href);

    const mkSparse = (n, first, tail) => {
      const a = [];
      a.length = n;
      if (first !== undefined) a[0] = first;
      if (tail !== undefined) a[n - 2] = tail;
      return a;
    };
    const mkProxy = (n, first) => new Proxy(first !== undefined ? [first] : [], {
      get(t, k, r) { return k === 'length' ? n : Reflect.get(t, k, r); },
      getOwnPropertyDescriptor(t, k) {
        return k === 'length'
          ? { value: n, writable: true, enumerable: false, configurable: false }
          : Reflect.getOwnPropertyDescriptor(t, k);
      },
      ownKeys: () => first !== undefined ? ['0', 'length'] : ['length'],
    });

    const t1 = { id: 't1', type: 'bpmn.Task', label: 'KeepTask' };
    const t2 = { id: 't2', type: 'bpmn.Task', label: 'NextTask' };

    // 1) Huge sparse arrays & huge Proxy in model.nodes / model.edges / views[].nodeIds / members
    for (const [label, bad] of [
      ['nodes-0xffffffff', mkSparse(0xffffffff, t1)],
      ['nodes-1e7', mkSparse(1e7, t1)],
      ['nodes-1e6-empty', mkSparse(1e6)],
      ['nodes-tail', mkSparse(0xffffffff, undefined, t1)],
      ['nodes-proxy', mkProxy(1e9, t1)],
    ]) {
      const m = { schemaVersion: 2, root: 'v', nodes: bad, edges: [], views: [{ id: 'v', diagram: 'bpmn', nodeIds: ['t1'] }] };
      const r = await writeBpmnXml(m, 'v', null, new BpmnModdle());
      assert.equal(typeof r.xml, 'string', label);
      assert.ok(r.report.some(x => x.message.includes('(array too large)')), label + ': ' + JSON.stringify(r.report));
    }

    // 2) Nested sparse arrays in BX_COLL elements (Participant.members) and Array element in model.nodes
    const rMembers = await writeBpmnXml({
      schemaVersion: 2, root: 'v',
      nodes: [t1, { id: 'p1', type: 'bpmn.Participant', label: 'P', members: mkSparse(0xffffffff, 't1') }],
      edges: [], views: [{ id: 'v', diagram: 'bpmn', nodeIds: ['p1', 't1'] }],
    }, 'v', null, new BpmnModdle());
    assert.ok(rMembers.xml.includes('KeepTask'));
    assert.ok(rMembers.report.some(x => x.message.includes('(array too large)')));

    const rElem = await writeBpmnXml({
      schemaVersion: 2, root: 'v',
      nodes: [mkSparse(0xffffffff, 'bad'), t1],
      edges: [], views: [{ id: 'v', diagram: 'bpmn', nodeIds: ['t1'] }],
    }, 'v', null, new BpmnModdle());
    assert.ok(rElem.xml.includes('KeepTask'));
    assert.ok(rElem.report.some(x => x.message.includes('(array too large)')));

    // 3) Huge sparse arrays in geo.nodes, geo.edges, and geo.edges[0].pts fallback cleanly while keeping model nodes
    const validModel = { schemaVersion: 2, root: 'v', nodes: [t1, t2], edges: [{ id: 'e1', from: 't1', to: 't2', kind: 'sequence' }], views: [{ id: 'v', diagram: 'bpmn', nodeIds: ['t1', 't2'] }] };
    const rGeo = await writeBpmnXml(validModel, 'v', {
      nodes: mkSparse(0xffffffff, { id: 't1', x: 0, y: 0, w: 100, h: 80 }),
      edges: mkSparse(1e7, { id: 'e1', pts: mkSparse(0xffffffff, [0, 0]) }),
    }, new BpmnModdle());
    assert.ok(rGeo.xml.includes('KeepTask') && rGeo.xml.includes('NextTask'));
    assert.deepEqual(rGeo.report, []);

    // 4) Huge sparse viewId in bxTxt does not hang or throw RangeError
    const rView = await writeBpmnXml(validModel, mkSparse(0xffffffff, 'v'), null, new BpmnModdle());
    assert.equal(typeof rView.xml, 'string');

    // 5) Normal small holey sparse array still exports all present nodes
    const rSmall = await writeBpmnXml({
      schemaVersion: 2, root: 'v',
      nodes: [t1, , t2],
      edges: [], views: [{ id: 'v', diagram: 'bpmn', nodeIds: ['t1', 't2'] }],
    }, 'v', null, new BpmnModdle());
    assert.ok(rSmall.xml.includes('KeepTask') && rSmall.xml.includes('NextTask'));
    assert.equal(rSmall.report.some(x => x.message.includes('(array too large)')), false);
  `;
  const run = spawnSync(process.execPath, ['--input-type=module', '-e', child, rootUrl, moddleDir], { timeout: 6000, env: process.env, encoding: 'utf8' });
  assert.equal(run.status, 0, `bpmn sparse guard failed (status=${run.status}, signal=${run.signal}, err=${run.error?.message}):\n${run.stderr}`);
});

test('audit 94 [19]: every BpmnModdle() test passes needs and skips cleanly when UMLIMATOR_BPMN_MODDLE is unset', async () => {
  const { spawnSync } = await import('node:child_process');
  const src = file('./bpmn-xml.test.mjs');
  for (const block of src.split(/(?=^test\()/m)) {
    if (!block.startsWith('test(')) continue;
    const header = block.slice(0, block.indexOf('\n'));
    if (header.includes('bpmn-moddle is found') || header.includes('audit 94 [19]')) continue;
    if (/\bBpmnModdle\(\)/.test(block)) assert.match(header, /,\s*needs\s*,/, `missing needs guard on: ${header}`);
  }
  const env = { ...process.env };
  delete env.UMLIMATOR_BPMN_MODDLE;
  delete env.CI;
  const testPath = path.resolve(new URL(import.meta.url).pathname);
  const run = spawnSync(process.execPath, ['--test', '--test-name-pattern=^audit 92 \\[21\\]:', testPath], { env, encoding: 'utf8', timeout: 6000 });
  assert.equal(run.status, 0, `expected audit 92 [21] to skip cleanly without UMLIMATOR_BPMN_MODDLE:\n${run.stdout}\n${run.stderr}`);
});

test('writeBpmnXml enforces the 65,536-hole cap on sparse Proxy arrays across bxTooBig, bxNeedsCopy, bxSnap, and bxText (audit 94 [16])', needs, async () => {
  const { spawnSync } = await import('node:child_process');
  const rootUrl = new URL('..', import.meta.url).href;
  const moddleDir = process.env.UMLIMATOR_BPMN_MODDLE || process.cwd();
  const child = `
    import assert from 'node:assert/strict';
    import { createRequire } from 'node:module';
    import path from 'node:path';
    const root = process.argv[1];
    const moddleDir = process.argv[2];
    const req = createRequire(path.join(moddleDir, 'x.js'));
    const { BpmnModdle } = req('bpmn-moddle');
    const { writeBpmnXml } = await import(new URL('src/readers/bpmn-xml.js', root).href);

    const mkSparse = (n, first) => {
      const a = [];
      a.length = n;
      if (first !== undefined) a[0] = first;
      return a;
    };
    const mkProxy = (n, keys = ['length'], first) => new Proxy(mkSparse(n, first), { ownKeys: () => keys });

    const t1 = { id: 't1', type: 'bpmn.Task', label: 'KeepTask' };
    const t2 = { id: 't2', type: 'bpmn.Task', label: 'NextTask' };
    const base = { schemaVersion: 2, root: 'v', nodes: [t1, t2], edges: [{ id: 'e1', type: 'bpmn.SequenceFlow', from: 't1', to: 't2' }], views: [{ id: 'v', diagram: 'bpmn', nodeIds: ['t1', 't2'] }] };

    // 1) Sparse Proxy nodes <= 1,000,000 stops at ~65,537 probes instead of walking 1M elements
    let gets = 0;
    const countedNodes = new Proxy(mkSparse(1_000_000), {
      get(t, k, r) { gets++; return Reflect.get(t, k, r); },
    });
    const rNodes = await writeBpmnXml({ ...base, nodes: countedNodes }, 'v', null, new BpmnModdle());
    assert.ok(gets < 100, 'should stop before probing 65,536+ elements, saw gets=' + gets);
    assert.ok(rNodes.report.some(r => r.message.includes('nodes (array too large)')), JSON.stringify(rNodes.report));
    assert.equal(rNodes.report.some(r => r.message.includes('elements of other diagrams (1000000)')), false);

    // 2) Sparse Proxy in label / title / members / nodeIds / element / geo / viewId / root is dropped cleanly without 999,999 commas
    const sp = mkProxy(1_000_000);
    const amp = new Proxy([], {
      get: (t, k, r) => (k === 'length' ? 1_000_000 : /^\\d+$/.test(String(k)) ? 0 : Reflect.get(t, k, r)),
      has: (t, k) => (/^\\d+$/.test(String(k)) ? true : Reflect.has(t, k)),
      ownKeys: () => ['length'],
    });
    for (const badLabel of [sp, amp]) {
      const rLab = await writeBpmnXml({ ...base, nodes: [{ id: 't1', type: 'bpmn.Task', label: badLabel }, t2] }, 'v', null, new BpmnModdle());
      assert.ok(rLab.xml.includes('NextTask'));
      assert.equal(rLab.xml.includes(',,,,'), false);
      assert.ok(rLab.xml.length < 5000, 'unexpected XML amplification len=' + rLab.xml.length);
      assert.ok(rLab.report.some(r => r.line === 't1' && r.message.includes('(array too large)')), JSON.stringify(rLab.report));
    }

    const rElem = await writeBpmnXml({ ...base, nodes: [sp, t1] }, 'v', null, new BpmnModdle());
    assert.ok(rElem.xml.includes('KeepTask') && rElem.report.some(r => r.message.includes('nodes[0] (array too large)')));

    const rTitle = await writeBpmnXml({ ...base, title: sp, views: [{ id: 'v', diagram: 'bpmn', title: sp, nodeIds: ['t1', 't2'] }] }, 'v', null, new BpmnModdle());
    assert.ok(rTitle.xml.includes('KeepTask') && rTitle.xml.length < 5000);
    assert.ok(rTitle.report.some(r => r.message.includes('title (array too large)')));

    const rGeo = await writeBpmnXml(base, 'v', { nodes: sp, edges: [{ id: 'e1', pts: sp }] }, new BpmnModdle());
    assert.ok(rGeo.xml.includes('KeepTask') && rGeo.xml.includes('NextTask'));
    assert.deepEqual(rGeo.report, []);

    const rRoot = await writeBpmnXml(sp, 'v', null, new BpmnModdle());
    assert.equal(rRoot.xml, '');
    assert.ok(rRoot.report.some(r => r.message.includes('the model cannot be read')));

    // 3) Exact 65,536-hole boundary parity for Proxy arrays
    const rOk = await writeBpmnXml({ schemaVersion: 2, root: 'v', nodes: mkProxy(65537, ['0', 'length'], t1), edges: [], views: [{ id: 'v', diagram: 'bpmn', nodeIds: ['t1'] }] }, 'v', null, new BpmnModdle());
    assert.ok(rOk.xml.includes('KeepTask'));
    assert.equal(rOk.report.some(r => r.message.includes('(array too large)')), false);

    for (const over of [mkProxy(65537, ['length']), mkProxy(65538, ['0', 'length'], t1)]) {
      const rOver = await writeBpmnXml({ schemaVersion: 2, root: 'v', nodes: over, edges: [], views: [{ id: 'v', diagram: 'bpmn', nodeIds: ['t1'] }] }, 'v', null, new BpmnModdle());
      assert.ok(rOver.report.some(r => r.message.includes('nodes (array too large)')));
    }
  `;
  const run = spawnSync(process.execPath, ['--input-type=module', '-e', child, rootUrl, moddleDir], { timeout: 6000, env: process.env, encoding: 'utf8' });
  assert.equal(run.status, 0, `bpmn sparse proxy guard failed (status=${run.status}, signal=${run.signal}, err=${run.error?.message}):\n${run.stderr}`);
});
