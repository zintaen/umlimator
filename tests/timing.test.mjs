// The timing type, uml.timing (work package 6.5, notes/stage-6.md §7 to §9), in Node on the sources: its definition, an
// inline copy of 14-timing.json laid out clean (§11's timing predicate) with its names, reading order, legend and
// describe(), the values form, each validator with a passing and a failing model, F2's `@` forms, every gesture hook's
// commands through apply(), a 30-step session undone, redone and reopened, the PDF's rows, the sequence type ignoring a
// lifeline's states, and §12's budgets. tests/timing.html draws it in Chrome and edits it by pointer and keyboard.
// Imports src/ to reach the internals; lib/umlimator-all.js holds the same code.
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
import { sqDescribe } from '../src/uml/sequence.js';
import { TM_TYPE, TM_RULER, tmRowId, tmProblems, tmParse, tmPrint, tmAdd, tmConnect, tmMoveTo, tmRename, tmRemove, tmKeyHook } from '../src/uml/timing.js';

// an inline copy of docs/diagrams/examples/14-timing.json (6.6 moves and revises the file; these tests keep this copy)
const EX = () => ({ schemaVersion: 2, title: 'Bookshop: one charge', root: 'charge',
  nodes: [{ id: 'worker', type: 'uml.Lifeline', label: 'worker', props: { represents: 'OrderWorker', states: ['Idle', 'Waiting for payment', 'Recording payment'] } },
    { id: 'payments', type: 'uml.Lifeline', label: 'payments', props: { represents: 'PaymentProvider', states: ['Idle', 'Authorising', 'Capturing'] } }],
  edges: [],
  views: [{ id: 'charge', diagram: 'uml.timing', title: 'One charge', parent: null, nodeIds: ['worker', 'payments'],
    edges: [{ id: 'm-charge', type: 'uml.Message', from: 'worker', to: 'payments', label: 'charge(total)', props: { sort: 'call', sentAt: 100, receivedAt: 140 } },
      { id: 'm-paid', type: 'uml.Message', from: 'payments', to: 'worker', label: 'paid', props: { sort: 'reply', replyTo: 'm-charge', sentAt: 720, receivedAt: 760 } }],
    timeline: { unit: 'ms',
      changes: [['w-idle', 'worker', 0, 'Idle'], ['w-waiting', 'worker', 100, 'Waiting for payment'], ['w-recording', 'worker', 760, 'Recording payment'], ['w-done', 'worker', 900, 'Idle'],
        ['p-idle', 'payments', 0, 'Idle'], ['p-authorising', 'payments', 140, 'Authorising'], ['p-capturing', 'payments', 480, 'Capturing'], ['p-done', 'payments', 720, 'Idle']]
        .map(([id, lifeline, at, state]) => ({ id, lifeline, at, state })),
      constraints: [{ id: 'c-wait', type: 'uml.DurationConstraint', from: 'w-waiting', to: 'w-recording', label: '{<= 800 ms}' },
        { id: 'c-finished', type: 'uml.TimeConstraint', from: 'w-done', label: '{<= 1000 ms}' }] } }] });
const V = m => m.views[0], TL = m => V(m).timeline, ch = (m, id) => TL(m).changes.find(c => c.id === id), msg = (m, id) => V(m).edges.find(e => e.id === id);
const errors = m => validate(m).filter(p => p.level === 'error');
const rules = m => tmProblems(m, V(m)).map(p => [p.level, p.rule, p.ids]);
const cmdsOf = r => (r && Array.isArray(r.commands) ? r.commands : r);
const run = (m, r) => { const c = cmdsOf(r); assert.ok(Array.isArray(c) && c.length, JSON.stringify(r)); const n = apply(m, c); assert.deepEqual(errors(n), []); return n; };
const LINE = sort => TM_TYPE.lines.find(l => l.props && l.props.sort === sort), DUR = () => TM_TYPE.lines.find(l => l.type === 'uml.DurationConstraint');
const ENTRY = type => TM_TYPE.elements.find(e => e.type === type);
const meets = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const within = (b, B, k = .5) => b.x >= B.x - k && b.y >= B.y - k && b.x + b.w <= B.x + B.w + k && b.y + b.h <= B.y + B.h + k;

/* §11's timing predicate on the type's geometry: steps and state rows in their lanes, every message's ends on its lanes'
   levels within 1 px (a state's row, the band's middle, else the lane's middle), no message label over a step, a value, a
   state row or another label, every constraint's label in its strip, every node in the bounds, and no layout problem */
function unclean(g, m) {
  const o = g.tr, bad = [...g.problems.map(p => p.message)], lane = id => o.lanes.find(l => l.id === id), v = V(m);
  const level = (id, t) => { const l = lane(id), c = TL(m).changes.filter(x => x.lifeline === id && x.at <= t).sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1)).pop(), vals = (v.present || {})[id]?.as === 'values';
    return !c || vals ? l.y + l.h / 2 : l.rows.find(r => r.state === c.state).y; };
  const segs = o.steps.flatMap(s => { const l = lane(s.lane); return s.pts.slice(1).map((q, i) => { const p = s.pts[i], b = { x: Math.min(p[0], q[0]), y: Math.min(p[1], q[1]), w: Math.abs(q[0] - p[0]), h: Math.abs(q[1] - p[1]) };
    if (!within(b, l)) bad.push(`a step of ${s.lane} leaves its lane`); return b; }); });
  const rows = g.nodes.filter(n => n.shape === 'tm-row');
  rows.forEach(r => { const l = lane(r.id.split('->')[0]); if (!within(r, l)) bad.push(`row ${r.id} leaves its lane`); });
  const vals = o.bands.flatMap(b => { const l = lane(b.lane); return b.segs.filter(s => s.text != null).map(s => ({ x: s.x0 + 6, y: l.y + l.h / 2 - 7, w: s.x1 - s.x0 - 12, h: 14 })); });
  g.edges.forEach((e, i) => { const p = msg(m, e.id).props;
    if (Math.abs(e.pts[0][1] - level(e.from, p.sentAt)) > 1) bad.push(`${e.id} starts off ${e.from}'s level`);
    if (Math.abs(e.pts[1][1] - level(e.to, p.receivedAt)) > 1) bad.push(`${e.id} ends off ${e.to}'s level`);
    if (!e.lbl) return;
    [...segs, ...vals, ...rows].forEach(b => { if (meets(e.lbl, b)) bad.push(`${e.id}'s label meets ${b.id || 'a step or a value'}`); });
    g.edges.slice(0, i).forEach(f => { if (f.lbl && meets(e.lbl, f.lbl)) bad.push(`${e.id}'s label meets ${f.id}'s`); });
    g.nodes.filter(n => n.shape === 'tm-mark').forEach(n => { if (meets(e.lbl, n.lbl)) bad.push(`${e.id}'s label meets ${n.id}'s`); }); });
  g.nodes.filter(n => n.shape === 'tm-mark').forEach(n => { const s = o.lanes.find(l => n.lbl.y >= l.strip.y - .01 && n.lbl.y + n.lbl.h <= l.strip.y + l.strip.h + .01); if (!s) bad.push(`${n.id}'s label is in no strip`); });
  g.nodes.forEach(n => { if (!within(n, g.bounds)) bad.push(`${n.id} out of the bounds`); });
  o.lanes.forEach((l, i) => o.lanes.slice(0, i).forEach(k => { if (meets(l, k)) bad.push(`lanes ${l.id} and ${k.id} meet`); }));
  return bad;
}

test('the definition: palette, lines with their sorts and the duration constraint, §8.2\'s properties, a layout of its own with no pins, the hooks, §7.2\'s rules', () => {
  const T = diagramOf({ diagram: 'uml.timing' });
  assert.equal(T, TM_TYPE);
  assert.deepEqual(T.elements.map(e => [e.type, e.label]), [['uml.Lifeline', 'Lifeline'], ['uml.StateInvariant', 'Change'], ['uml.TimeConstraint', 'Time constraint']]);
  assert.deepEqual(T.lines.map(l => [l.type, l.label, l.props && l.props.sort]), [['uml.Message', 'Call', 'call'], ['uml.Message', 'Async', 'async'], ['uml.Message', 'Reply', 'reply'], ['uml.DurationConstraint', 'Duration constraint', undefined]]);
  assert.deepEqual(T.props['uml.Lifeline'].map(f => [f.key, f.kind]), [['represents', 'text'], ['states', 'list'], ['stereotypes', 'list']]);
  assert.deepEqual(T.props['uml.Message'].map(f => [f.key, f.kind]), [['sort', 'enum'], ['replyTo', 'text'], ['stereotypes', 'list']]);
  assert.deepEqual(T.refs, { 'uml.Message': { 'props.replyTo': 'cascade' } });
  assert.deepEqual([typeof T.layout.run, T.layout.pins, typeof T.draw, typeof T.describe, typeof T.rows], ['function', false, 'function', 'function', 'function']);
  assert.deepEqual(Object.keys(T.edits), ['connect', 'moveTo', 'add', 'remove', 'rename', 'key', 'owner']);
  assert.deepEqual(Object.keys(T.rules), ['change-lifeline', 'change-time', 'change-state', 'change-instant', 'message-ends', 'message-times', 'sort', 'reply-call', 'constraint-ends', 'constraint-order', 'timing-kinds', 'view']);
});

test('14-timing.json (an inline copy) lays out clean: two lanes, their state rows, eight changes, two messages with their sorts\' ends, two constraints, the ruler; no problem', () => {
  const m = EX(), g = layout(m, 'charge');
  assert.deepEqual(validate(m), []);
  assert.deepEqual(unclean(g, m), []);
  const by = s => g.nodes.filter(n => n.shape === s).map(n => n.id);
  assert.deepEqual(by('tm-lane'), ['worker', 'payments']);
  assert.deepEqual(by('tm-row'), ['Idle', 'Waiting for payment', 'Recording payment'].map(s => tmRowId('worker', s)).concat(['Idle', 'Authorising', 'Capturing'].map(s => tmRowId('payments', s))));
  assert.deepEqual(by('tm-change').sort(), TL(m).changes.map(c => c.id).sort());
  assert.deepEqual([by('tm-mark'), by('tm-ruler')], [['c-wait', 'c-finished'], [TM_RULER]]);
  assert.deepEqual(g.edges.map(e => [e.id, e.end.to, !!e.end.dashed]), [['m-charge', 'arrow', false], ['m-paid', 'open', true]]);
  assert.deepEqual(g.tr.steps.map(s => s.lane), ['worker', 'payments']);
  // the ruler: one base, 0 to its end, a 1-2-5 step; slots at every minor tick of every lane, with their x and time
  assert.deepEqual([g.tr.scale.t0, g.tr.scale.step], [0, 200]);
  assert.ok(g.slots.length > 20 && g.slots.every(s => Number.isFinite(s.x) && Number.isFinite(s.t) && ['worker', 'payments'].includes(s.parent)));
  assert.deepEqual(g.slots.filter(s => s.parent === 'worker').map(s => s.t).slice(0, 3), [0, 40, 80]);
  // each change's hit box on its upright, 12 px wide
  const wait = g.byId['w-waiting'], [up] = g.tr.steps[0].pts.filter(p => Math.abs(p[0] - (wait.x + 6)) < .01);
  assert.ok(up && wait.w === 12, 'the hit box is centred on its upright');
});

test('the layout is not edited after the ruler: laid out twice from one memo, the same markup; the input as the type measures it', () => {
  const m = EX(), memos = {}, draw = () => mapContext(m, { memos }).buildView('charge').markup.replace(/\bg\d+-/g, 'g-'), a = draw(), b = draw(); // a picture's marker ids count pictures
  assert.equal(a, b);
  assert.match(a, /class="tm-step"/); assert.match(a, /class="node tm-change"/); assert.match(a, /class="node tm-ruler"/);
});

test('names (A1), reading order (lanes, each with its rows and changes in time, then messages by sentAt, constraints, the ruler), legend and describe()', () => {
  const m = EX(), g = layout(m, 'charge'), aria = id => (g.byId[id] || g.edges.find(e => e.id === id)).aria;
  assert.equal(aria('worker'), 'Lifeline worker : OrderWorker, 3 states, 4 changes');
  assert.equal(aria('w-waiting'), 'worker: Waiting for payment from 100 ms');
  assert.equal(aria('m-charge'), 'Call charge(total) from worker at 100 ms to payments at 140 ms');
  assert.equal(aria('c-wait'), 'Duration constraint {<= 800 ms} on worker from 100 ms to 760 ms');
  assert.equal(aria('c-finished'), 'Time constraint {<= 1000 ms} on worker at 900 ms');
  assert.equal(aria(TM_RULER), 'Time ruler, 0 to 900 ms, a tick every 200 ms');
  assert.equal(aria(tmRowId('payments', 'Capturing')), 'State Capturing of payments');
  assert.deepEqual(g.order, ['worker', ...['Idle', 'Waiting for payment', 'Recording payment'].map(s => tmRowId('worker', s)), 'w-idle', 'w-waiting', 'w-recording', 'w-done',
    'payments', ...['Idle', 'Authorising', 'Capturing'].map(s => tmRowId('payments', s)), 'p-idle', 'p-authorising', 'p-capturing', 'p-done', 'm-charge', 'm-paid', 'c-wait', 'c-finished', TM_RULER]);
  assert.deepEqual(g.legend.map(l => l.match(/<b>([^<]*)<\/b>/)[1]), ['Call', 'Reply', 'Duration constraint', 'Time constraint', 'States']);
  assert.equal(describe(m, 'charge'), ['One charge: a timing diagram of 2 lifelines, 8 changes, 2 messages and 2 constraints, in ms.',
    'worker : OrderWorker: Idle from 0 ms; Waiting for payment from 100 ms; Recording payment from 760 ms; Idle from 900 ms.',
    'payments : PaymentProvider: Idle from 0 ms; Authorising from 140 ms; Capturing from 480 ms; Idle from 720 ms.',
    'Call charge(total) from worker at 100 ms to payments at 140 ms.', 'Reply paid from payments at 720 ms to worker at 760 ms.',
    'Duration constraint {<= 800 ms} on worker from 100 ms to 760 ms.', 'Time constraint {<= 1000 ms} on worker at 900 ms.'].join('\n'));
});

test('the values form (present.<id>.as "values"): a band crossed at each change, its value inside, no state rows; messages end on its middle', () => {
  const m = EX(); V(m).present = { payments: { as: 'values' } };
  const g = layout(m, 'charge'), band = g.tr.bands.find(b => b.lane === 'payments');
  assert.deepEqual(validate(m), []); assert.deepEqual(unclean(g, m), []);
  assert.deepEqual(band.segs.map(s => s.text), ['Idle', 'Authorising', 'Capturing', 'Idle']);
  assert.ok(!g.nodes.some(n => n.id.startsWith('payments->')) && g.tr.steps.every(s => s.lane !== 'payments'));
  assert.equal(g.byId.payments.aria, 'Value lifeline payments : PaymentProvider, 4 changes');
  assert.ok(g.legend.some(l => /<b>Values<\/b>/.test(l)));
  assert.match(describe(m, 'charge'), /^payments : PaymentProvider \(values\): Idle from 0 ms;/m);
  assert.match(mapContext(m).buildView('charge').markup, /class="tm-band"[^>]*\/><text[^>]*class="tm-value"[^>]*>Authorising</);
  // a state no list holds is fine there: a value lifeline's states are any text
  const n = apply(m, [{ op: 'set', id: 'p-capturing', path: 'state', value: '42' }]);
  assert.deepEqual(rules(n), []);
});

test('validators: the example breaks no rule; each rule fails on a model that breaks it, naming its rule, its elements and its level', () => {
  assert.deepEqual(rules(EX()), []);
  const bad = (f, want) => { const m = EX(); f(m); assert.deepEqual(rules(m), want); assert.ok(validate(m).some(p => p.rule === want[0][1])); };
  bad(m => { ch(m, 'w-done').lifeline = 'ghost'; }, [['error', 'change-lifeline', ['w-done']]]);
  bad(m => { ch(m, 'w-done').at = '900'; }, [['error', 'change-time', ['w-done']]]);
  bad(m => { msg(m, 'm-charge').props.sentAt = null; }, [['error', 'change-time', ['m-charge']]]);
  bad(m => { ch(m, 'w-done').state = 'Asleep'; }, [['warning', 'change-state', ['w-done', 'worker']]]);
  bad(m => { ch(m, 'w-done').at = 760; }, [['warning', 'change-instant', ['w-recording', 'w-done']]]);
  bad(m => { msg(m, 'm-charge').to = 'nobody'; }, [['error', 'message-ends', ['m-charge', 'nobody']], ['error', 'reply-call', ['m-paid', 'm-charge']]]);
  bad(m => { msg(m, 'm-paid').props.receivedAt = 700; }, [['error', 'message-times', ['m-paid']]]);
  bad(m => { msg(m, 'm-charge').props.sort = 'create'; }, [['warning', 'sort', ['m-charge']]]); // drawn as a call, so m-paid still answers a call
  bad(m => { msg(m, 'm-paid').props.replyTo = 'nothing'; }, [['error', 'reply-call', ['m-paid']]]);
  bad(m => { TL(m).constraints[0].to = 'ghost'; }, [['error', 'constraint-ends', ['c-wait']]]);
  bad(m => { TL(m).constraints[1].to = 'w-idle'; }, [['error', 'constraint-ends', ['c-finished']]]);
  bad(m => { TL(m).constraints[1].type = 'uml.Constraint'; }, [['error', 'constraint-ends', ['c-finished']]]);
  bad(m => { TL(m).constraints[0].type = 'uml.Constraint'; }, [['error', 'constraint-ends', ['c-wait']]]); // audit 1: two good ends, an unknown kind
  bad(m => { Object.assign(TL(m).constraints[0], { from: 'w-recording', to: 'w-waiting' }); }, [['warning', 'constraint-order', ['c-wait', 'w-recording', 'w-waiting']]]);
  // a hidden lifeline keeps its changes, not drawn and not warned (§7.2)
  const h = apply(EX(), { op: 'hide', id: 'payments', view: 'charge' });
  assert.deepEqual(rules(h), []); assert.equal(TL(h).changes.length, 8);
  assert.ok(!layout(h, 'charge').nodes.some(n => n.id.startsWith('p-')));
});

test('F2\'s micro-syntax (§8.1): `text`, `text @ t`, `text @ t1 → t2` (or ->) parse and print back; text with an @ that is no time stays text', () => {
  for (const [text, times] of [['Idle', []], ['Waiting for payment', [100]], ['charge(total)', [100, 140]], ['', [720, 760]], ['a b', [-2.5, 1e3]]]) {
    const s = tmPrint(text, ...times); assert.deepEqual(tmParse(s), { text, times }, s);
  }
  assert.deepEqual(tmParse(' paid@720->760 '), { text: 'paid', times: [720, 760] });
  assert.deepEqual(tmParse('mail me@home'), { text: 'mail me@home', times: [] });
  assert.deepEqual(tmParse('x @ 1 → 2 → 3'), { text: 'x @ 1 → 2 → 3', times: [] });
  assert.deepEqual(tmParse('x @ '), { text: 'x @', times: [] });
  // a text with a line break (drawn on two rows, edited in a textarea) still has its `@ t` read (audit 27)
  assert.deepEqual(tmParse('Waiting\nfor pay @ 120'), { text: 'Waiting\nfor pay', times: [120] });
  assert.deepEqual(tmParse('charge\n(total) @ 200 -> 240'), { text: 'charge\n(total)', times: [200, 240] });
  const b = EX(); b.nodes[0].props.states[1] = 'Waiting\nfor payment'; ch(b, 'w-waiting').state = 'Waiting\nfor payment'; msg(b, 'm-charge').label = 'charge\n(total)';
  let nb = run(b, tmRename(b, V(b), 'w-waiting', 'Waiting\nfor payment @ 120'));
  assert.deepEqual([ch(nb, 'w-waiting').state, ch(nb, 'w-waiting').at, nb.nodes[0].props.states.length], ['Waiting\nfor payment', 120, 3], 'the change moves and no state is added');
  nb = run(b, tmRename(b, V(b), 'm-charge', 'charge\n(total) @ 110 -> 150'));
  assert.deepEqual([msg(nb, 'm-charge').label, msg(nb, 'm-charge').props.sentAt, msg(nb, 'm-charge').props.receivedAt], ['charge\n(total)', 110, 150]);
  const g = layout(EX(), 'charge');
  assert.equal(g.byId['w-waiting'].label, 'Waiting for payment @ 100', 'F2 opens on a change with its printed form');
  assert.equal(g.edges[0].label, 'charge(total) @ 100 → 140', 'and on a message with its');
});

test('rename (F2): a change, a message, a constraint, a lifeline with `name : Type`, a state\'s row with its changes, the ruler\'s unit', () => {
  const m = EX(), V0 = V(m);
  let n = run(m, tmRename(m, V0, 'w-waiting', 'Waiting for payment @ 120'));
  assert.deepEqual([ch(n, 'w-waiting').state, ch(n, 'w-waiting').at], ['Waiting for payment', 120]);
  const r = tmRename(m, V0, 'w-waiting', 'Polling @ 100');
  assert.match(r.say, /added state Polling to worker/); n = run(m, r);
  assert.deepEqual([ch(n, 'w-waiting').state, n.nodes[0].props.states.at(-1)], ['Polling', 'Polling']);
  assert.ok(tmRename(m, V0, 'w-waiting', 'X @ 1 → 2').error && tmRename(m, V0, 'w-waiting', '@ 5').error);
  n = run(m, tmRename(m, V0, 'm-charge', 'charge(sum) @ 110 -> 150'));
  assert.deepEqual([msg(n, 'm-charge').label, msg(n, 'm-charge').props.sentAt, msg(n, 'm-charge').props.receivedAt], ['charge(sum)', 110, 150]);
  n = run(m, tmRename(m, V0, 'm-charge', 'ping @ 130'));
  assert.deepEqual([msg(n, 'm-charge').props.sentAt, msg(n, 'm-charge').props.receivedAt], [130, 130]);
  n = run(m, tmRename(m, V0, 'm-charge', 'charge'));
  assert.deepEqual(msg(n, 'm-charge').props, msg(m, 'm-charge').props, 'a label alone keeps the times');
  assert.match(tmRename(m, V0, 'm-paid', 'paid @ 720 → 700').error, /message-times/);
  n = run(m, tmRename(m, V0, 'c-wait', '{<= 1 s}')); assert.equal(TL(n).constraints[0].label, '{<= 1 s}');
  n = run(m, tmRename(m, V0, 'worker', 'fulfiller : Worker'));
  assert.deepEqual([n.nodes[0].label, n.nodes[0].props.represents], ['fulfiller', 'Worker']);
  n = run(m, tmRename(m, V0, 'worker', 'fulfiller')); assert.equal(n.nodes[0].props.represents, 'OrderWorker');
  n = run(m, tmRename(m, V0, 'worker', 'Shop::Worker')); // '::' is part of the name, not its ' : '
  assert.deepEqual([n.nodes[0].label, n.nodes[0].props.represents], ['Shop::Worker', 'OrderWorker']);
  n = run(m, tmRename(m, V0, tmRowId('worker', 'Idle'), 'Ready'));
  assert.deepEqual(n.nodes[0].props.states, ['Ready', 'Waiting for payment', 'Recording payment']);
  assert.deepEqual(TL(n).changes.filter(c => c.lifeline === 'worker').map(c => c.state), ['Ready', 'Waiting for payment', 'Recording payment', 'Ready']);
  assert.equal(ch(n, 'p-idle').state, 'Idle', 'another lifeline\'s state of that name stays');
  assert.ok(tmRename(m, V0, tmRowId('worker', 'Idle'), 'Recording payment').error);
  n = run(m, tmRename(m, V0, TM_RULER, 's')); assert.equal(TL(n).unit, 's');
  n = run(m, tmRename(m, V0, TM_RULER, '')); assert.ok(!('unit' in TL(n)));
});

test('add: a lifeline; a change a minor tick after the one selected, on a selected lifeline at the first free minor tick from the ruler\'s start (a new state added, said), at a slot; a time constraint; each new id unused', () => {
  const m = EX(), V0 = V(m);
  let n = run(m, tmAdd(m, V0, ENTRY('uml.Lifeline'), 'bank : Bank', null));
  assert.deepEqual([n.nodes[2], V(n).nodeIds.at(-1)], [{ id: 'bank1', type: 'uml.Lifeline', label: 'bank', props: { represents: 'Bank' } }, 'bank1']);
  n = run(m, tmAdd(m, V0, ENTRY('uml.StateInvariant'), 'Recording payment', { sel: ['w-waiting'] }));
  assert.deepEqual(TL(n).changes.at(-1), { id: 'change1', lifeline: 'worker', at: 120, state: 'Recording payment' }, 'the next minor tick (a fifth of 200) after 100');
  const r = tmAdd(m, V0, ENTRY('uml.StateInvariant'), 'Retrying', { sel: ['payments'] });
  assert.match(r.say, /added state Retrying to payments/); n = run(m, r);
  assert.deepEqual([TL(n).changes.at(-1).at, TL(n).changes.at(-1).lifeline, n.nodes[1].props.states.at(-1)], [40, 'payments', 'Retrying']); // p-idle holds 0: the first free minor tick
  n = run(m, tmAdd(m, V0, ENTRY('uml.StateInvariant'), 'Idle', { parent: 'worker', t: 960, index: 4, sel: [] }));
  assert.deepEqual(TL(n).changes.at(-1), { id: 'change1', lifeline: 'worker', at: 960, state: 'Idle' });
  assert.ok(tmAdd(m, V0, ENTRY('uml.StateInvariant'), 'Idle', { sel: [] }).error && tmAdd(m, V0, ENTRY('uml.StateInvariant'), '', { sel: ['worker'] }).error);
  n = run(m, tmAdd(m, V0, ENTRY('uml.TimeConstraint'), '{t <= 200 ms}', { sel: ['w-waiting'] }));
  assert.deepEqual(TL(n).constraints.at(-1), { id: 'time1', type: 'uml.TimeConstraint', from: 'w-waiting', label: '{t <= 200 ms}' });
  assert.ok(tmAdd(m, V0, ENTRY('uml.TimeConstraint'), 'x', { sel: ['worker'] }).error);
  // the id is free in the whole model: a member, a node, a time item and a message already hold change1 to change4
  const busy = EX(); busy.nodes[0].members = [{ id: 'change1', type: 'uml.Property' }]; busy.nodes.push({ id: 'change2', type: 'uml.Class' });
  TL(busy).changes[0].id = 'change3'; V(busy).edges[1].id = 'change4'; V(busy).edges[1].props.replyTo = 'm-charge';
  n = run(busy, tmAdd(busy, V(busy), ENTRY('uml.StateInvariant'), 'Idle', { sel: ['worker'] }));
  assert.equal(TL(n).changes.at(-1).id, 'change5');
  assert.equal(tmAdd(m, V0, { type: 'uml.Comment' }, 'x', null), null, 'any other entry: the default');
});

test('connect: lifeline to lifeline at the slot\'s time; change to change across their times; a reply answers the call back; a duration constraint in time order; refusals said', () => {
  const m = EX(), V0 = V(m);
  let n = run(m, tmConnect(m, V0, 'worker', 'payments', { parent: 'payments', t: 200 }, LINE('async')));
  assert.deepEqual(V(n).edges.at(-1), { id: 'm1', type: 'uml.Message', from: 'worker', to: 'payments', props: { sort: 'async', sentAt: 200, receivedAt: 200 } });
  n = run(m, tmConnect(m, V0, 'w-waiting', 'p-authorising', null, LINE('call')));
  assert.deepEqual(V(n).edges.at(-1).props, { sort: 'call', sentAt: 100, receivedAt: 140 });
  n = run(m, tmConnect(m, V0, 'p-capturing', 'w-recording', null, LINE('reply')));
  assert.deepEqual(V(n).edges.at(-1).props, { sort: 'reply', sentAt: 480, receivedAt: 760, replyTo: 'm-charge' });
  n = run(m, tmConnect(m, V0, 'p-done', 'w-waiting', null, DUR()));
  assert.deepEqual(TL(n).constraints.at(-1), { id: 'duration1', type: 'uml.DurationConstraint', from: 'w-waiting', to: 'p-done' }, 'in time order, across two lanes');
  assert.ok(tmConnect(m, V0, 'worker', 'payments', null, DUR()).error);
  assert.match(tmConnect(m, V0, 'w-recording', 'p-authorising', null, LINE('call')).error, /message-times/);
  assert.match(tmConnect(m, V0, 'p-idle', 'worker', null, LINE('reply')).error, /reply-call/);
  assert.equal(tmConnect(m, V0, 'p-idle', 'worker', null, LINE('reply')).error, 'reply-call: m1 names no call in replyTo: a reply from payments to worker needs a call from worker to payments sent no later', 'by name, never undefined (audit 12)');
  assert.ok(tmConnect(m, V0, TM_RULER, 'worker', null, LINE('call')).error);
});

test('moveTo: a change dropped at a slot\'s time or by Alt + ←/→ a minor tick, Alt + ↑/↓ a state; a message both times; a lifeline its place; else null', () => {
  const m = EX(), V0 = V(m);
  assert.equal(ch(run(m, tmMoveTo(m, V0, 'w-waiting', { parent: 'worker', t: 160, x: 1, y: 1 })), 'w-waiting').at, 160);
  assert.equal(ch(run(m, tmMoveTo(m, V0, 'w-waiting', { by: [1, 0] })), 'w-waiting').at, 120);
  assert.equal(ch(run(m, tmMoveTo(m, V0, 'w-waiting', { by: [-1, 0] })), 'w-waiting').at, 80);
  assert.equal(ch(run(m, tmMoveTo(m, V0, 'p-authorising', { by: [-1, 0] })), 'p-authorising').at, 120, 'off the grid: to the tick before');
  assert.equal(ch(run(m, tmMoveTo(m, V0, 'w-waiting', { by: [0, 1] })), 'w-waiting').state, 'Recording payment');
  assert.equal(ch(run(m, tmMoveTo(m, V0, 'w-waiting', { by: [0, -1] })), 'w-waiting').state, 'Idle');
  assert.deepEqual(tmMoveTo(m, V0, 'w-idle', { by: [0, -1] }), [], 'no state above the first');
  let n = run(m, tmMoveTo(m, V0, 'm-charge', { parent: 'worker', t: 300 }));
  assert.deepEqual([msg(n, 'm-charge').props.sentAt, msg(n, 'm-charge').props.receivedAt], [300, 340]);
  n = run(m, tmMoveTo(m, V0, 'm-charge', { by: [1, 0] }));
  assert.deepEqual([msg(n, 'm-charge').props.sentAt, msg(n, 'm-charge').props.receivedAt], [140, 180]);
  assert.deepEqual(V(run(m, tmMoveTo(m, V0, 'payments', { by: [0, -1] }))).nodeIds, ['payments', 'worker']);
  assert.deepEqual(tmMoveTo(m, V0, 'worker', { by: [0, -1] }), []);
  assert.equal(tmMoveTo(m, V0, 'worker', { by: [1, 0] }), null);
  assert.equal(tmMoveTo(m, V0, 'c-wait', { by: [1, 0] }), null);
});

test('remove (S17): a change, a message or a constraint is deleted, said; Delete hides a lifeline, its messages go with it and its changes stay, said with the count; Shift + Delete deletes it with its changes', () => {
  const m = EX(), V0 = V(m);
  for (const id of ['w-waiting', 'm-paid', 'c-finished']) for (const fromModel of [false, true]) {
    const r = tmRemove(m, V0, [id], fromModel); assert.deepEqual(r.commands, [{ op: 'delete', id }]); assert.match(r.say, /deleted, not hidden/); run(m, r); }
  let r = tmRemove(m, V0, ['worker'], false);
  assert.deepEqual(r.commands, [{ op: 'hide', id: 'worker', view: 'charge' }]);
  assert.equal(r.say, 'Hid worker; deleted its 2 messages; its changes stay in the timeline');
  { // audit 5: only the clauses that hold, for a lifeline with no message and one change or none
    const q = { schemaVersion: 2, nodes: [{ id: 'lamp', type: 'uml.Lifeline', label: 'lamp', props: { states: ['Off', 'On'] } }, { id: 'b', type: 'uml.Lifeline', label: 'b' }], edges: [],
      views: [{ id: 'v', diagram: 'uml.timing', nodeIds: ['lamp', 'b'], timeline: { unit: 's', changes: [{ id: 'c1', lifeline: 'lamp', at: 0, state: 'Off' }], constraints: [] } }] };
    assert.equal(tmRemove(q, 'v', ['lamp'], false).say, 'Hid lamp; its change stays in the timeline');
    assert.equal(tmRemove(q, 'v', ['b'], false).say, 'Hid b'); }
  let n = run(m, r);
  assert.deepEqual([V(n).nodeIds, V(n).edges, TL(n)], [['payments'], [], TL(m)]);
  r = tmRemove(m, V0, ['worker'], true); assert.equal(r.say, 'Deleted worker, 4 changes, 2 messages and 2 constraints');
  n = run(m, r);
  assert.deepEqual([TL(n).changes.map(c => c.lifeline), TL(n).constraints], [Array(4).fill('payments'), []]);
  assert.ok(tmRemove(m, V0, [tmRowId('worker', 'Idle')], false).error && tmRemove(m, V0, [TM_RULER], true).error);
});

test('the review of 6.5: a change never lands unseen on another\'s instant; an unlisted state\'s row is the lowest; a state listed twice is one row; a reply to a call with no sort; lanes are lifelines only; the hint line counts the cascade; rows as drawn; decimal times; name : Type read one way; the ruler named by its times', () => {
  const m = EX(), V0 = V(m);
  // a change added on a lifeline goes at the first free minor tick from the ruler's start (p-idle holds 0)
  let n = run(m, tmAdd(m, V0, ENTRY('uml.StateInvariant'), 'Capturing', { sel: ['payments'] }));
  assert.deepEqual(TL(n).changes.at(-1), { id: 'change1', lifeline: 'payments', at: 40, state: 'Capturing' });
  assert.ok(layout(n, 'charge').byId.change1, 'drawn'); assert.deepEqual(rules(n), []);
  // dropped, stepped or typed onto another change's instant: refused, said
  for (const r of [tmMoveTo(m, V0, 'w-waiting', { t: 0 }), tmRename(m, V0, 'w-waiting', 'Waiting for payment @ 760')]) assert.match(r.error, /^change-instant/);
  // Alt + Up/Down on a change in an unlisted state: its row is below the listed ones
  const u = apply(EX(), [{ op: 'set', id: 'w-waiting', path: 'state', value: 'Zzz' }]);
  assert.deepEqual(tmMoveTo(u, V(u), 'w-waiting', { by: [0, 1] }), []);
  assert.equal(ch(run(u, tmMoveTo(u, V(u), 'w-waiting', { by: [0, -1] })), 'w-waiting').state, 'Recording payment');
  // a message: Alt + Up/Down is used up
  assert.deepEqual(tmMoveTo(m, V0, 'm-charge', { by: [0, 1] }), []);
  // a state listed twice is one row
  const d = apply(EX(), [{ op: 'set', id: 'worker', path: 'props.states', value: ['Idle', 'Idle', 'Waiting for payment', 'Recording payment'] }]);
  const ids = layout(d, 'charge').nodes.map(x => x.id); assert.equal(ids.length, new Set(ids).size);
  // a reply connected to a call with no sort (drawn as a call) is accepted
  const ns = EX(); delete msg(ns, 'm-charge').props.sort;
  const rp = cmdsOf(tmConnect(ns, V(ns), 'payments', 'worker', { t: 800 }, { type: 'uml.Message', props: { sort: 'reply' } }));
  assert.ok(Array.isArray(rp), JSON.stringify(rp)); assert.equal(rp[0].element.props.replyTo, 'm-charge');
  // a node that is no lifeline in nodeIds is no lane
  const cm = EX(); cm.nodes.push({ id: 'note', type: 'uml.Comment', label: 'note' }); V(cm).nodeIds.push('note');
  assert.ok(!layout(cm, 'charge').byId.note);
  // the hint line counts what the cascade takes
  assert.equal(tmRemove(m, V0, ['m-charge'], false).say, 'Deleted 2 messages: a change, a message or a constraint is deleted, not hidden');
  assert.equal(tmRemove(m, V0, ['w-waiting'], false).say, 'Deleted 1 change and 1 constraint: a change, a message or a constraint is deleted, not hidden');
  assert.equal(tmRemove(m, V0, ['worker', 'p-idle'], false).say, 'Hid worker; deleted its 2 messages, and 1 change; its changes stay in the timeline');
  // the PDF's rows leave out a constraint on a hidden lifeline's change, as describe() does
  const hc = EX(); TL(hc).constraints.push({ id: 'x', type: 'uml.DurationConstraint', from: 'w-waiting', to: 'p-capturing' });
  const hh = apply(hc, { op: 'hide', id: 'payments', view: 'charge' });
  assert.ok(!TM_TYPE.rows(hh, V(hh), 'worker').some(t => /payments/.test(t)));
  // times are decimal numbers
  for (const t of ['a @ 0x10', 'a @ 0b11', 'a @ 0o7', 'a @ Infinity']) assert.deepEqual(tmParse(t).times, [], t);
  assert.deepEqual(tmParse('a @ -.5e2').times, [-50]);
  // name : Type: add and F2 read `a : B : C` the same
  assert.equal(cmdsOf(tmAdd(m, V0, ENTRY('uml.Lifeline'), 'a : B : C', {}))[0].element.props.represents, 'B:C');
  assert.equal(cmdsOf(tmRename(m, V0, 'worker', 'a : B : C'))[1].value, 'B:C');
  // the ruler is named by the span of the times, not the room after
  const late = apply(EX(), [{ op: 'set', id: 'w-done', path: 'at', value: 913 }]);
  assert.match(layout(late, 'charge').byId[TM_RULER].aria, /^Time ruler, 0 to 913 ms/);
});

test('key: S on a lifeline turns its values form on and off; any other key, or S on what is not a lifeline, is the canvas\'s', () => {
  const m = EX(), V0 = V(m), on = tmKeyHook(m, V0, ['payments'], 'S');
  assert.deepEqual(on, [{ op: 'set', view: 'charge', path: ['present', 'payments', 'as'], value: 'values' }]);
  const n = run(m, on); assert.equal(V(n).present.payments.as, 'values');
  assert.deepEqual(V(run(n, tmKeyHook(n, V(n), ['payments'], 's'))).present, { payments: {} });
  for (const k of ['F2', 'Delete', 'ArrowUp', 'Enter', 'x']) assert.equal(tmKeyHook(m, V0, ['payments'], k), null, k);
  assert.equal(tmKeyHook(m, V0, ['w-waiting'], 'S'), null);
});

/* ---- a 30-step session through the hooks (DoD 6) ---- */
const S = (f, ...a) => m => f(m, V(m), ...a);
const STEPS = [
  S(tmAdd, ENTRY('uml.Lifeline'), 'bank : Bank', null),
  S(tmAdd, ENTRY('uml.StateInvariant'), 'Open', { sel: ['bank1'] }),
  S(tmAdd, ENTRY('uml.StateInvariant'), 'Closed', { sel: ['change1'] }),
  S(tmMoveTo, 'change2', { by: [1, 0] }),
  S(tmConnect, 'change2', 'p-capturing', null, LINE('async')),
  S(tmRename, 'm1', 'settle @ 480 → 500'),
  S(tmKeyHook, ['bank1'], 'S'),
  S(tmAdd, ENTRY('uml.TimeConstraint'), '{t <= 600}', { sel: ['change2'] }),
  S(tmConnect, 'change1', 'change2', null, DUR()),
  S(tmRename, 'duration1', '{<= 100}'),
  S(tmRename, tmRowId('worker', 'Idle'), 'Ready'),
  S(tmMoveTo, 'w-waiting', { parent: 'worker', t: 120 }),
  S(tmMoveTo, 'm-charge', { by: [-1, 0] }),
  S(tmMoveTo, 'payments', { by: [0, 1] }),
  S(tmRename, TM_RULER, 'milliseconds'),
  S(tmRename, 'c-wait', '{<= 900 ms}'),
  S(tmRemove, ['c-finished'], false),
  S(tmAdd, ENTRY('uml.StateInvariant'), 'Retrying', { sel: ['p-capturing'] }),
  S(tmMoveTo, 'change3', { by: [0, -1] }),
  S(tmKeyHook, ['bank1'], 'S'),
  S(tmRename, 'payments', 'payments : Psp'),
  S(tmConnect, 'worker', 'bank1', { parent: 'bank1', t: 800 }, LINE('call')),
  S(tmConnect, 'bank1', 'worker', { parent: 'worker', t: 840 }, LINE('reply')),
  S(tmRemove, ['m2'], true),
  S(tmMoveTo, 'w-done', { by: [1, 0] }),
  S(tmRename, 'w-done', 'Ready @ 1000'),
  m => [{ op: 'set', view: 'charge', path: 'title', value: 'One charge, edited' }],
  S(tmRemove, ['bank1'], false),
  S(tmMoveTo, 'payments', { by: [0, -1] }),
  S(tmRemove, ['worker'], true),
];
test('a 30-step session through the hooks: each step a transaction that adds no error; undone, redone and reopened, byte-identical', () => {
  assert.equal(STEPS.length, 30);
  const h = history(EX()), seen = [JSON.stringify(h.model)];
  STEPS.forEach((step, k) => { const c = cmdsOf(step(h.model)); assert.ok(Array.isArray(c) && c.length, `step ${k + 1}: ${JSON.stringify(c)}`);
    h.push(run(h.model, c)); seen.push(JSON.stringify(h.model)); });
  const end = seen[30];
  for (let k = 29; k >= 0; k--) assert.equal(JSON.stringify(h.undo()), seen[k], `undo to ${k}`);
  for (let k = 1; k <= 30; k++) assert.equal(JSON.stringify(h.redo()), seen[k], `redo to ${k}`);
  let m = JSON.parse(seen[15]);
  STEPS.slice(15).forEach(step => { m = apply(m, cmdsOf(step(m))); });
  assert.equal(JSON.stringify(m), end);
  assert.deepEqual([V(m).nodeIds, TL(m).changes.some(c => c.lifeline === 'worker'), TL(m).unit], [['payments'], false, 'milliseconds']);
  assert.deepEqual(unclean(layout(m, 'charge'), m), []);
});

test('the PDF\'s tables (§9): a lifeline\'s changes in time order, the messages it sends and the constraints on its changes', () => {
  const m = EX(), ctx = mapContext(m), [els, lines] = tablesOf(ctx, ctx.V.charge, ctx.buildGeo('charge')), row = els.rows.find(r => r.includes('<b>worker : OrderWorker</b>'));
  assert.deepEqual(TM_TYPE.rows(m, 'charge', 'worker'), ['0 ms: Idle', '100 ms: Waiting for payment', '760 ms: Recording payment', '900 ms: Idle', 'charge(total) to payments at 100 ms → 140 ms',
    'Duration constraint {<= 800 ms} on worker from 100 ms to 760 ms', 'Time constraint {<= 1000 ms} on worker at 900 ms']);
  assert.match(row, /<td>Lifeline<\/td>/); assert.match(row, /<p>760 ms: Recording payment<\/p>/);
  assert.equal(lines.rows.length, 2);
  assert.equal(TM_TYPE.rows(m, 'charge', 'w-idle'), null);
});

test('the sequence type ignores a lifeline\'s states: its panel lists no states field and its describe() reads the same (§14)', () => {
  const T = diagramOf({ diagram: 'uml.sequence' }), seq = st => ({ schemaVersion: 2, nodes: ['A', 'B'].map(id => ({ id, type: 'uml.Lifeline', label: id, props: { represents: 'R', ...(st ? { states: ['Idle', 'Busy'] } : {}) } })), edges: [],
    views: [{ id: 's', diagram: 'uml.sequence', nodeIds: ['A', 'B'], edges: [{ id: 'm', type: 'uml.Message', from: 'A', to: 'B', label: 'go', props: { sort: 'call' } }] }] });
  assert.ok(!T.props['uml.Lifeline'].some(f => f.key === 'states'));
  assert.equal(sqDescribe(seq(true), 's'), sqDescribe(seq(false), 's'));
  assert.deepEqual(validate(seq(true)), validate(seq(false)));
});

/* ---- P1 (§12): the timing stress view's size, 12 lifelines, 400 changes, 100 messages, 40 constraints ---- */
function stress() {
  const L = Array.from({ length: 12 }, (_, i) => `L${i}`), states = ['Idle', 'Busy', 'Waiting', 'Done'], changes = [], edges = [], cons = [];
  L.forEach((l, i) => { for (let k = 0; k < (i < 4 ? 34 : 33); k++) changes.push({ id: `${l}-c${k}`, lifeline: l, at: k * 30 + i, state: states[k % 4] }); });
  for (let k = 0; k < 100; k++) { const a = L[k % 12], b = L[(k * 5 + 1) % 12] === a ? L[(k + 1) % 12] : L[(k * 5 + 1) % 12];
    edges.push({ id: `m${k}`, type: 'uml.Message', from: a, to: b, label: `msg${k}`, props: { sort: k % 3 ? 'async' : 'call', sentAt: 10 * k, receivedAt: 10 * k + 7 } }); }
  for (let k = 0; k < 40; k++) { const l = L[k % 12], a = `${l}-c${k % 30}`, b = `${l}-c${k % 30 + 2}`;
    cons.push(k % 4 ? { id: `d${k}`, type: 'uml.DurationConstraint', from: a, to: b, label: `{<= ${k}}` } : { id: `t${k}`, type: 'uml.TimeConstraint', from: a, label: `{t${k}}` }); }
  return { schemaVersion: 2, nodes: L.map(id => ({ id, type: 'uml.Lifeline', label: id, props: { represents: 'Service', states } })), edges: [],
    views: [{ id: 'all', diagram: 'uml.timing', nodeIds: L, edges, timeline: { unit: 'ms', changes, constraints: cons } }] };
}
const cpu = f => { const c = process.cpuUsage(); f(); const u = process.cpuUsage(c); return (u.user + u.system) / 1000; };
test('P1 (§12): 12 lifelines, 400 changes, 100 messages, 40 constraints: a full layout with markup, a change moved one tick, a message renamed and a state added, laid out and drawn, each under 1 s in CI, printed against the 100 ms target (CPU, best of seven after a warm-up) (timed)', () => {
  const M = stress(), draw = m => mapContext(m).buildView('all').markup;
  assert.deepEqual([TL(M).changes.length, V(M).edges.length, TL(M).constraints.length], [400, 100, 40]);
  assert.deepEqual(errors(M), []);
  const edits = { move: m => cmdsOf(tmMoveTo(m, V(m), 'L3-c5', { by: [1, 0] })), rename: m => cmdsOf(tmRename(m, V(m), 'm7', 'renamed')), state: m => cmdsOf(tmAdd(m, V(m), ENTRY('uml.StateInvariant'), 'Fresh', { sel: ['L5-c9'] })) };
  draw(M); Object.values(edits).forEach(e => draw(apply(M, e(M)))); // the warm-up
  const best = f => Math.min(...Array.from({ length: 7 }, () => cpu(f)));
  const t = { full: best(() => draw(M)), ...Object.fromEntries(Object.entries(edits).map(([k, e]) => [k, best(() => draw(apply(M, e(M))))])) };
  for (const [k, v] of Object.entries(t)) assert.ok(v < 1000, `${k} ${v} ms`);
  console.log(`# P1 timing (target 100 ms): a change moved ${t.move.toFixed(1)} ms, a message renamed ${t.rename.toFixed(1)} ms, a state added ${t.state.toFixed(1)} ms; full layout and markup ${t.full.toFixed(1)} ms`);
});

test('the type ships in lib/umlimator-all.js only (risks.md C5)', () => {
  const all = readFileSync(new URL('../lib/umlimator-all.js', import.meta.url), 'utf8'), core = readFileSync(new URL('../lib/umlimator.js', import.meta.url), 'utf8');
  for (const k of ["registerDiagramType('uml.timing'", 'function tmRun(', "SHAPE['tm-lane'] = "]) { assert.ok(all.includes(k), k); assert.ok(!core.includes(k), k); }
});

test('a lifeline listed twice in nodeIds is one lane, drawn once (audit 1)', () => {
  const m = EX(), v = m.views[0]; v.nodeIds.push(v.nodeIds[0]);
  assert.deepEqual(layout(m, v.id).nodes.map(n => n.id), layout(EX(), v.id).nodes.map(n => n.id));
});

test('three changes at one instant: one warning naming all three and the one drawn, the id that sorts last (audit 1)', () => {
  const m = EX(); ch(m, 'w-done').at = 760; ch(m, 'w-waiting').at = 760;
  assert.deepEqual(tmProblems(m, 'charge').filter(p => p.rule === 'change-instant').map(p => [p.ids, p.message]),
    [[['w-waiting', 'w-recording', 'w-done'], 'change-instant: worker changes 3 times at 760 ms (w-waiting, w-recording and w-done): only w-waiting is drawn']]);
});

test('key: S on a lifeline whose id is toString, constructor or __proto__ turns its values form on and off, an own key of present (audit 2)', () => {
  for (const id of ['toString', 'constructor', '__proto__']) {
    const m = JSON.parse(JSON.stringify({ schemaVersion: 2, nodes: [{ id, type: 'uml.Lifeline', label: 'L', props: { states: ['A', 'B'] } }], edges: [],
      views: [{ id: 't', diagram: 'uml.timing', nodeIds: [id], timeline: { changes: [{ id: 'c1', lifeline: id, at: 0, state: 'A' }, { id: 'c2', lifeline: id, at: 10, state: 'B' }] } }] }));
    const n = run(m, tmKeyHook(m, 't', [id], 'S')), P = V(n).present;
    assert.ok(Object.hasOwn(P, id) && P[id].as === 'values', id); assert.equal({}.as, undefined);
    assert.deepEqual(JSON.parse(JSON.stringify(V(run(n, tmKeyHook(n, 't', [id], 'S'))).present)), JSON.parse(`{"${id}":{}}`), id);
  }
});

test("check() on a timing view's slanted messages: a real crossing is said, no false shared line, no label said to lie on a line that passes it by (audit 6)", () => {
  const L = (id, st) => ({ id, type: 'uml.Lifeline', label: id, props: { states: st } }), M = (id, from, to, sentAt, receivedAt, label) => ({ id, type: 'uml.Message', from, to, ...(label ? { label } : {}), props: { sort: 'async', sentAt, receivedAt } });
  const view = (edges, st = ['x']) => ({ schemaVersion: 2, nodes: [L('a', st), L('b', st), L('c', ['x'])], edges: [],
    views: [{ id: 'v', diagram: 'uml.timing', nodeIds: ['a', 'b', 'c'], edges, timeline: { unit: 'ms', changes: ['a', 'b', 'c'].map(l => ({ id: l + '0', lifeline: l, at: 0, state: 'x' })), constraints: [] } }] });
  // a→c and a→b leave a's level at different times and never touch; a→c and c→a cross in an X, as do a→b and c→a
  assert.deepEqual(check(view([M('m1', 'a', 'c', 0, 100), M('m2', 'a', 'b', 50, 60), M('m3', 'c', 'a', 0, 100)]), 'v').map(p => p.message),
    ['view v: edges a→c and c→a cross', 'view v: edges a→b and c→a cross']);
  // "tick" sits inside the long line's bounding box, 30 px off the line
  assert.deepEqual(check(view([M('long', 'a', 'c', 0, 100, 'go'), M('short', 'b', 'b', 80, 80, 'tick')], ['x', 'y']), 'v').map(p => p.message), []);
});

test('audit 6: Alt + arrow on a lifeline moves it in nodeIds, as docs/editing.md says', () => {
  const m = EX(), V0 = V(m), id = V0.nodeIds[0], out = tmMoveTo(m, V0, id, { by: [0, 1] });
  assert.deepEqual(out, [{ op: 'move', id, view: V0.id, index: 1 }]);
  const row = readFileSync(new URL('../docs/editing.md', import.meta.url), 'utf8').split('\n').find(l => l.startsWith('| reorder lifelines | | `Alt + ↑/↓` on a lifeline'));
  assert.ok(row && row.includes('`move` on `nodeIds`'), row);
});

test('audit 8: a message drawn by keyboard from a lifeline to a change is sent at the change\'s time, not refused', () => {
  const m = EX(), V0 = V(m), last = layout(m, 'charge').slots.at(-1); // L from a lifeline: no slot follows it, so the keyboard's is the ruler's end
  assert.deepEqual(V(run(m, tmConnect(m, V0, 'worker', 'p-capturing', last, LINE('async')))).edges.at(-1).props, { sort: 'async', sentAt: 480, receivedAt: 480 });
  assert.deepEqual(V(run(m, tmConnect(m, V0, 'w-recording', 'payments', { parent: 'payments', t: 0 }, LINE('async')))).edges.at(-1).props, { sort: 'async', sentAt: 760, receivedAt: 760 });
});

test('audit 17: a lifeline\'s «stereotypes», offered in the panel, are drawn over its name and said in its accessible name and describe()', async () => {
  const { svgOf } = await import('../src/draw/svg.js');
  const m = JSON.parse(readFileSync(new URL('../examples/bookshop-timing.json', import.meta.url))), V = m.views[0], n = m.nodes.find(x => x.id === V.nodeIds[0]);
  assert.ok(diagramOf(V).props['uml.Lifeline'].some(f => f.key === 'stereotypes'));
  const before = layout(m, V.id).nodes.find(x => x.id === n.id); (n.props ||= {}).stereotypes = ['boundary'];
  const g = layout(m, V.id), lane = g.nodes.find(x => x.id === n.id);
  assert.equal(lane.label, before.label); // F2 edits the name and type, not the stereotypes
  assert.equal(lane.st, '«boundary»'); assert.equal(before.st, undefined);
  assert.equal(lane.aria, before.aria.replace(before.label, `${before.label} (boundary)`));
  const svg = svgOf(g); assert.ok(svg.includes('>«boundary»</text>') && svg.includes(`>${before.label}</text>`), 'drawn: the stereotypes over the name, whole');
  assert.ok(describe(m, V.id).includes(`«boundary» ${before.label}:`));
});

test('audit 19: a message\'s stereotypes are drawn «…» before its label, said in its accessible name, offered in the panel; F2 takes them off', () => {
  const m = JSON.parse(readFileSync(new URL('../examples/bookshop-timing.json', import.meta.url))), V = m.views[0], el = V.edges.find(e => e && e.type === 'uml.Message' && e.label);
  el.props = { ...(el.props || {}), stereotypes: ['secure'] };
  const e = layout(m, V.id).edges.find(x => x._id === el.id);
  assert.ok(e.label.startsWith(`«secure» ${el.label}`), e.label); assert.equal(e.lbl.text, `«secure» ${el.label}`); assert.ok(e.aria.includes(`«secure» ${el.label}`), e.aria);
  assert.ok(mapContext(m).buildView(V.id).markup.includes('«secure»'));
  assert.ok(TM_TYPE.props['uml.Message'].some(f => f.key === 'stereotypes'));
  const r = tmRename(m, V, el.id, e.label);
  assert.ok(Array.isArray(r) && r.some(c => c.path === 'label' && c.value === el.label), JSON.stringify(r));
});

test('audit 24: Delete on a lifeline the view holds as its own says it is deleted, as it is', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'A', type: 'uml.Lifeline', label: 'worker', props: { states: ['Idle', 'Busy'] } }], edges: [],
    views: [{ id: 'v', diagram: 'uml.timing', nodeIds: ['A', 'B'], nodes: [{ id: 'B', type: 'uml.Lifeline', label: 'bank', props: { states: ['Up', 'Down'] } }],
      edges: [], timeline: { unit: 'ms', changes: [{ id: 'c1', lifeline: 'A', at: 0, state: 'Idle' }, { id: 'c2', lifeline: 'B', at: 10, state: 'Up' }], constraints: [] } }] };
  const T = diagramOf(m.views[0]);
  assert.deepEqual(T.edits.remove(m, m.views[0], ['B'], false), { commands: [{ op: 'delete', id: 'B' }], say: 'Deleted bank, 1 change' });
  const both = T.edits.remove(m, m.views[0], ['A', 'B'], false);
  assert.deepEqual(both.commands, [{ op: 'hide', id: 'A', view: 'v' }, { op: 'delete', id: 'B' }]);
  assert.equal(both.say, 'Deleted bank, 1 change; Hid worker; its change stays in the timeline', 'each part of its own lanes (audit 25)');
});

test('audit 25: Delete of an own and a model lifeline together says each part of its own lanes: the deleted one\'s changes go, the hidden one\'s stay', () => {
  const m = JSON.parse(readFileSync(new URL('../examples/bookshop-timing.json', import.meta.url), 'utf8')), v = m.views[0], T = diagramOf(v);
  v.nodes = [m.nodes.splice(m.nodes.findIndex(n => n.id === 'lifeline-payments'), 1)[0]];
  const r = T.edits.remove(m, v, ['lifeline-worker', 'lifeline-payments'], false), n = apply(m, r.commands);
  assert.equal(r.say, 'Deleted payments, 4 changes and 2 messages; Hid worker; its changes stay in the timeline');
  assert.deepEqual(n.views[0].timeline.changes.map(c => c.id), ['w-idle', 'w-waiting', 'w-recording', 'w-done'], 'the changes that stay are worker\'s');
  assert.ok(!r.say.includes('their'), r.say);
});

test('audit 27: a value its author broke is drawn a line each, centred in its segment, and the band grows a line for it', () => {
  const m = EX(); V(m).present = { payments: { as: 'values' } }; ch(m, 'p-authorising').state = 'Auth\norising';
  const g = layout(m, 'charge'), band = g.tr.bands.find(b => b.lane === 'payments'), lane = g.tr.lanes.find(l => l.id === 'payments');
  assert.deepEqual(unclean(g, m), []);
  const one = layout((() => { const o = EX(); V(o).present = { payments: { as: 'values' } }; return o; })(), 'charge');
  assert.equal(band.h, one.tr.bands.find(b => b.lane === 'payments').h + 13, 'the band a line taller');
  assert.equal(lane.h, one.tr.lanes.find(l => l.id === 'payments').h + 13, 'and its lane');
  assert.equal(g.byId['p-authorising'].h, band.h, 'the change\'s hit box spans the band');
  const vals = [...mapContext(m).buildView('charge').markup.matchAll(/<text[^>]*y="([\d.]+)"[^>]*class="tm-value"[^>]*>([^<]*)</g)];
  const a = vals.find(x => x[2] === 'Auth'), b = vals.find(x => x[2] === 'orising');
  assert.ok(a && b, vals.map(x => x[2]).join('|')); assert.ok(!vals.some(x => x[2].includes('\n')), 'no raw line break in a text');
  assert.equal(+b[1] - +a[1], 13, 'a line under the one before');
  const mid = lane.y + lane.h / 2; assert.ok(Math.abs((+a[1] + +b[1]) / 2 - (mid + 4)) < .01, 'centred on the band\'s middle');
});

test('audit 29: a model message the view lists by id is drawn, said and printed, as a sequence view draws one; its reply resolves', () => {
  const m = JSON.parse(readFileSync(new URL('../examples/bookshop-timing.json', import.meta.url), 'utf8')), v = m.views[0], was = structuredClone(m);
  m.edges = [v.edges[0]]; v.edges = [v.edges[0].id, v.edges[1]];
  assert.deepEqual(layout(m, v.id).edges.map(e => e.id), [m.edges[0].id, v.edges[1].id]);
  assert.deepEqual(validate(m), []);
  assert.match(describe(m, v.id).split('\n')[0], / 2 messages /);
  const lines = x => { const ctx = mapContext(x); return tablesOf(ctx, ctx.V[v.id], ctx.buildGeo(v.id))[1].rows; };
  assert.deepEqual(lines(m), lines(was), 'the PDF\'s Lines, as with the message inline');
  // F2 on it sets the model's message
  const r = tmRename(m, v, m.edges[0].id, 'pay @ 3 → 5'), next = apply(m, r);
  assert.equal(next.edges[0].label, 'pay'); assert.equal(next.edges[0].props.sentAt, 3);
});

test('audit 30: hiding a lifeline says a model message the view lists by id leaves the view, not that it is deleted', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'a', type: 'uml.Lifeline', label: 'A', props: { states: ['I'] } }, { id: 'b', type: 'uml.Lifeline', label: 'B', props: { states: ['I'] } }],
    edges: [{ id: 'm1', type: 'uml.Message', from: 'a', to: 'b', label: 'go', props: { sort: 'call', sentAt: 10, receivedAt: 20 } }],
    views: [{ id: 't', diagram: 'uml.timing', nodeIds: ['a', 'b'], edges: ['m1', { id: 'm2', type: 'uml.Message', from: 'b', to: 'a', label: 'back', props: { sort: 'asynch', sentAt: 30, receivedAt: 40 } }],
      timeline: { changes: [{ id: 'c1', lifeline: 'a', at: 0, state: 'I' }, { id: 'c2', lifeline: 'b', at: 0, state: 'I' }] } }] };
  const one = structuredClone(m); one.views[0].edges.pop();
  const r = tmRemove(one, 't', ['b'], false), n = apply(one, r.commands);
  assert.deepEqual([n.edges.map(e => e.id), n.views[0].edges], [['m1'], []], 'the message stays in the model');
  assert.equal(r.say, 'Hid B; took its 1 message off the view (it stays in the model); its change stays in the timeline');
  // a view's own message is deleted with it, the model's only leaves the view: each said as done
  assert.equal(tmRemove(m, 't', ['b'], false).say, 'Hid B; deleted its 1 message; took 1 message off the view (it stays in the model); its change stays in the timeline');
});

test('audit 31: a listed element that is no lifeline (no type, a comment, a class, a typo\'d type) is not drawn, and timing-kinds says so once', () => {
  for (const [odd, said] of [[{}, 'has no type, so it is'], [{ type: '' }, 'has no type, so it is'], [{ type: 'uml.Comment' }, 'is of type "uml.Comment", which is'], [{ type: 'uml.Class' }, 'is of type "uml.Class", which is'], [{ type: 'foo.Bar' }, 'is of type "foo.Bar", which is']]) {
    const m = { schemaVersion: 2, nodes: [{ id: 'a', type: 'uml.Lifeline', label: 'Alpha' }, { id: 'u', label: 'Odd', ...odd }], edges: [],
      views: [{ id: 'v', title: 'V', diagram: 'uml.timing', nodeIds: ['a', 'u', 'u'] }] };
    assert.ok(!layout(m, 'v').nodes.some(n => n.id === 'u'), JSON.stringify(odd));
    assert.deepEqual(validate(m).filter(p => p.rule === 'timing-kinds').map(p => [p.level, p.path, p.message]), [['warning', 'views[0].nodeIds[1]', `timing-kinds: "u" ("Odd") ${said} no lifeline: not drawn`]], JSON.stringify(odd));
  }
  assert.deepEqual(validate(EX()).filter(p => p.rule === 'timing-kinds'), [], 'a view of lifelines says nothing');
});

test('audit 31: Delete on a model message the view lists by id takes it out of this view only, with its reply; Shift + Delete and an inline message still delete', () => {
  const msg = (id, from, to, sort, sentAt, more = {}) => ({ id, type: 'uml.Message', from, to, label: id, props: { sort, sentAt, receivedAt: sentAt + 1, ...more } });
  const mk = () => ({ schemaVersion: 2, nodes: [{ id: 'c', type: 'uml.Lifeline', label: 'client' }, { id: 's', type: 'uml.Lifeline', label: 'server' }],
    edges: [msg('m1', 'c', 's', 'call', 1), msg('m2', 's', 'c', 'reply', 3, { replyTo: 'm1' })],
    views: [{ id: 't', diagram: 'uml.timing', nodeIds: ['c', 's'], edges: ['m1', 'm2', msg('m3', 'c', 's', 'async', 5)], timeline: { unit: 'ms', changes: [], constraints: [] } },
      { id: 'a', diagram: 'uml.sequence', nodeIds: ['c', 's'], edges: ['m1', 'm2'] }] });
  const m = mk(), r = tmRemove(m, 't', ['m1'], false);
  assert.deepEqual(r.commands, [{ op: 'hide', id: 'm1', view: 't' }, { op: 'hide', id: 'm2', view: 't' }]);
  assert.equal(r.say, 'Took 2 messages off the view (they stay in the model)');
  const n = apply(m, r.commands);
  assert.deepEqual(n.edges.map(e => e.id), ['m1', 'm2']);
  assert.deepEqual(n.views[1].edges, ['m1', 'm2'], 'the sequence view keeps them');
  assert.deepEqual(validate(n).filter(p => p.level === 'error'), []);
  assert.equal(tmRemove(mk(), 't', ['m1', 'm3'], false).say, 'Deleted 1 message: a change, a message or a constraint is deleted, not hidden; took 2 messages off the view (they stay in the model)');
  assert.deepEqual(tmRemove(mk(), 't', ['m1'], true).commands, [{ op: 'delete', id: 'm1' }], 'Shift + Delete deletes it from the model');
  assert.deepEqual(tmRemove(mk(), 't', ['m3'], false).commands, [{ op: 'delete', id: 'm3' }], 'one the view holds lives there: hiding it is deleting it');
});

test('audit 32: Delete on a lifeline and a message on it works picked in either order, and a listed message on it is said once', () => {
  const B = JSON.parse(readFileSync(new URL('../examples/bookshop-timing.json', import.meta.url))), v = B.views[0], head = v.nodeIds[0], msg = v.edges.find(e => e.from === head || e.to === head).id;
  const one = tmRemove(B, v, [head, msg], false), two = tmRemove(B, v, [msg, head], false);
  assert.ok(Array.isArray(one.commands), JSON.stringify(one));
  assert.deepEqual(apply(B, one.commands), apply(B, two.commands)); assert.equal(one.say, two.say);
  const m = { schemaVersion: 2, root: 'v1', nodes: [{ id: 'a', type: 'uml.Lifeline', label: 'a', props: { states: ['Idle'] } }, { id: 'b', type: 'uml.Lifeline', label: 'b', props: { states: ['Idle'] } }],
    edges: [{ id: 'c1', type: 'uml.Message', from: 'a', to: 'b', label: 'go', props: { sort: 'async', sentAt: 10, receivedAt: 20 } }, { id: 'c9', type: 'uml.Message', from: 'b', to: 'b', label: 'me', props: { sort: 'async', sentAt: 70, receivedAt: 80 } }],
    views: [{ id: 'v1', diagram: 'uml.timing', parent: null, nodeIds: ['a', 'b'], edges: ['c1', { id: 'c3', type: 'uml.Message', from: 'a', to: 'b', label: 'x', props: { sort: 'async', sentAt: 50, receivedAt: 60 } }, 'c9'],
      timeline: { unit: 'ms', start: 0, end: 100, changes: [{ id: 'k1', lifeline: 'a', at: 0, state: 'Idle' }, { id: 'k2', lifeline: 'b', at: 0, state: 'Idle' }] } }] };
  const want = 'Hid a; deleted its 1 message; took 1 message off the view (it stays in the model); its change stays in the timeline';
  for (const sel of [['a', 'c1'], ['c1', 'a'], ['a', 'c3'], ['c3', 'a'], ['a']]) {
    const r = tmRemove(m, 'v1', sel, false);
    assert.equal(r.say, want, sel.join('+')); assert.deepEqual(apply(m, r.commands).views[0].edges, ['c9'], sel.join('+'));
  }
  assert.equal(tmRemove(m, 'v1', ['a', 'c9'], false).say, `${want}; took 1 message off the view (it stays in the model)`);
});

test('audit 33: F2 on a state\'s row rewrites the lifeline\'s changes in that state in every timing view, not only this one', () => {
  const m = EX(), v2 = JSON.parse(JSON.stringify(V(m)));
  Object.assign(v2, { id: 'again', title: 'Again', edges: [] }); v2.timeline.constraints = []; v2.timeline.changes = v2.timeline.changes.map(c => ({ ...c, id: c.id + '-2' }));
  m.views.push(v2);
  const n = run(m, tmRename(m, 'charge', tmRowId('worker', 'Idle'), 'Resting'));
  assert.deepEqual(n.nodes[0].props.states, ['Resting', 'Waiting for payment', 'Recording payment']);
  for (const v of n.views) assert.deepEqual(v.timeline.changes.filter(c => c.lifeline === 'worker').map(c => c.state), ['Resting', 'Waiting for payment', 'Recording payment', 'Resting'], v.id);
  assert.deepEqual(validate(n).filter(p => p.rule === 'change-state'), [], 'no view draws an extra row');
  assert.deepEqual(n.views[1].timeline.changes.filter(c => c.lifeline === 'payments').map(c => c.state), ['Idle', 'Authorising', 'Capturing', 'Idle'], 'another lifeline\'s Idle stays');
});

test('audit 33: Shift + Delete on a lifeline shown in two timing views counts what the cascade takes from both, and the sequence views\' messages', () => {
  const m = EX(), v2 = JSON.parse(JSON.stringify(V(m)));
  Object.assign(v2, { id: 'again', title: 'Again', edges: [] }); v2.timeline.changes = v2.timeline.changes.map(c => ({ ...c, id: c.id + '-2' }));
  v2.timeline.constraints = [{ id: 'c2', type: 'uml.DurationConstraint', from: 'w-idle-2', to: 'w-waiting-2' }];
  m.views.push(v2);
  const count = x => [x.views.flatMap(v => v.timeline.changes).length, x.views.flatMap(v => v.timeline.constraints).length];
  let r = tmRemove(m, 'charge', ['worker'], true), n = apply(m, r.commands);
  assert.deepEqual([count(m)[0] - count(n)[0], count(m)[1] - count(n)[1]], [8, 3]);
  assert.equal(r.say, 'Deleted worker, 8 changes, 2 messages and 3 constraints');
  // a sequence view of the same lifelines: its messages on worker go too, and are counted
  m.views.push({ id: 'seq', diagram: 'uml.sequence', parent: null, nodeIds: ['worker', 'payments'],
    edges: [{ id: 's1', type: 'uml.Message', from: 'worker', to: 'payments', label: 'ping', props: { sort: 'async' } }] });
  r = tmRemove(m, 'charge', ['worker'], true); n = apply(m, r.commands);
  assert.deepEqual(n.views[2].edges, []);
  assert.equal(r.say, 'Deleted worker, 8 changes, 3 messages and 3 constraints');
  // Delete (hide) is this view's only: the other views keep the lifeline's changes, and the hint is unchanged
  r = tmRemove(m, 'charge', ['worker'], false);
  assert.equal(r.say, 'Hid worker; deleted its 2 messages; its changes stay in the timeline');
});

test('audit 39: describe() and the PDF\'s rows leave out a message, change or constraint with no time, as the picture does, never "at undefined ms"', () => {
  for (const props of [undefined, -1, {}, { sort: 'call' }, { sentAt: 100 }, { sentAt: 'x', receivedAt: 140 }, { sentAt: 100, receivedAt: Infinity }, { sentAt: 100, receivedAt: 1e301 }, { sentAt: { valueOf: 1 }, receivedAt: [140] }]) {
    const m = EX(); if (props === undefined) delete msg(m, 'm-charge').props; else msg(m, 'm-charge').props = props;
    const d = describe(m, 'charge'), svg = layout(m, 'charge').nodes.length >= 0 && mapContext(m).buildGeo('charge');
    assert.doesNotMatch(d, /undefined|NaN|\[object/, JSON.stringify(props));
    assert.doesNotMatch(d, /charge\(total\)/, `${JSON.stringify(props)}: describe() says a message the picture does not draw`);
    assert.ok(!svg.edges.some(e => e.id === 'm-charge'), 'the picture leaves it out');
    assert.match(d, /a timing diagram of 2 lifelines, 8 changes, 1 message and 2 constraints, in ms\./);
    assert.deepEqual(TM_TYPE.rows(m, 'charge', 'worker').filter(r => /undefined|charge/.test(r)), []);
    assert.ok(validate(m).some(p => p.rule === 'change-time'), 'validate() still reports it');
  }
  // a change with no time, and the constraint on it: neither drawn, neither said
  const m = EX(); delete ch(m, 'w-waiting').at;
  const d = describe(m, 'charge');
  assert.doesNotMatch(d, /undefined/); assert.doesNotMatch(d, /Waiting for payment/); assert.doesNotMatch(d, /Duration constraint/);
  assert.match(d, /7 changes, 2 messages and 1 constraint/);
  assert.deepEqual(TM_TYPE.rows(m, 'charge', 'worker').filter(r => /undefined/.test(r)), []);
  // a message to a lifeline the view does not show is not drawn either
  const k = EX(); msg(k, 'm-charge').to = 'nobody';
  assert.doesNotMatch(describe(k, 'charge'), /charge\(total\)/);
  // the clean model says every message, change and constraint
  assert.match(describe(EX(), 'charge'), /8 changes, 2 messages and 2 constraints[\s\S]*Call charge\(total\) from worker at 100 ms to payments at 140 ms\./);
});

// audit 40: of two changes at one instant layoutTimeRuler draws the one whose id sorts last, and a constraint of a kind neither
// time nor duration it draws not at all; describe(), the PDF's rows and the lane's accessible name said every one, and the lane
// counted changes with no number time (or past ±1e300) as well
test('audit 40: describe(), the PDF\'s rows and the lane\'s name say the changes and constraints the picture draws, and only those', () => {
  const TL = (changes, constraints = []) => ({ schemaVersion: 2, title: 't', root: 'v', edges: [],
    nodes: [{ id: 'w', type: 'uml.Lifeline', label: 'worker', props: { states: ['Idle', 'Busy'] } }],
    views: [{ id: 'v', diagram: 'uml.timing', title: 'V', nodeIds: ['w'], edges: [], timeline: { unit: 'ms', changes, constraints } }] });
  const said = m => { const g = layout(m, 'v'), drawn = g.nodes.filter(n => n.shape === 'tm-change').map(n => n.id), marks = g.nodes.filter(n => n.shape === 'tm-mark').map(n => n.id);
    return { drawn, marks, aria: g.nodes.find(n => n.id === 'w').aria, d: describe(m, 'v'), rows: TM_TYPE.rows(m, 'v', 'w') }; };
  // two at one instant (b and c: only c drawn), one with no number time, a constraint of no timing kind
  const a = said(TL([{ id: 'a', lifeline: 'w', at: 0, state: 'Idle' }, { id: 'b', lifeline: 'w', at: 100, state: 'Busy' }, { id: 'c', lifeline: 'w', at: 100, state: 'Idle' }, { id: 'd', lifeline: 'w', at: '5', state: 'Busy' }],
    [{ id: 'k', type: 'uml.Bogus', from: 'a', to: 'b', label: '{x}' }]));
  assert.deepEqual(a.drawn, ['a', 'c']); assert.deepEqual(a.marks, []);
  assert.match(a.d, /a timing diagram of 1 lifeline, 2 changes, 0 messages and 0 constraints, in ms\.\nworker: Idle from 0 ms; Idle from 100 ms\.$/);
  assert.deepEqual(a.rows, ['0 ms: Idle', '100 ms: Idle']);
  assert.equal(a.aria, 'Lifeline worker, 2 states, 2 changes');
  // times that are no number, or past ±1e300: the lane counts the one drawn, as describe() does
  const b = said(TL([{ id: 'c1', lifeline: 'w', at: 0, state: 'Idle' }, { id: 'c2', lifeline: 'w', at: 'soon', state: 'Busy' }, { id: 'c3', lifeline: 'w', at: 1e301, state: 'Idle' }]));
  assert.deepEqual(b.drawn, ['c1']); assert.equal(b.aria, 'Lifeline worker, 2 states, 1 change'); assert.match(b.d, /1 change,/);
  // a duration constraint between two drawn changes, one on a change skipped at its instant (drawn at it): both still said
  const c = said(TL([{ id: 'a', lifeline: 'w', at: 0, state: 'Idle' }, { id: 'b', lifeline: 'w', at: 100, state: 'Busy' }, { id: 'c', lifeline: 'w', at: 100, state: 'Idle' }],
    [{ id: 'k1', type: 'uml.DurationConstraint', from: 'a', to: 'c', label: '{< 1 s}' }, { id: 'k2', type: 'uml.TimeConstraint', from: 'b', label: '{t}' }]));
  assert.deepEqual(c.marks.sort(), ['k1', 'k2']); assert.match(c.d, /2 changes, 0 messages and 2 constraints/);
  // the example: every change and constraint drawn, all said, the lane names as before
  const e = layout(EX(), 'charge'), lanes = e.nodes.filter(n => n.shape === 'tm-lane');
  lanes.forEach(l => assert.equal(Number(/(\d+) changes?$/.exec(l.aria)[1]), e.nodes.filter(n => n.shape === 'tm-change' && EX().views[0].timeline.changes.find(x => x.id === n.id).lifeline === l.id).length, l.aria));
});

// audit 40: change-time called a finite time past ±1e300 "not a number"; it says why the ruler leaves it out
test('audit 40: change-time says a time past ±1e300 is past it and not drawn, and still says a value that is no number is not one', () => {
  const m = EX(); ch(m, 'w-waiting').at = 1e301; msg(m, 'm-charge').props.receivedAt = -2e301;
  const said = validate(m).filter(p => p.rule === 'change-time').map(p => p.message);
  assert.deepEqual(said, ["change-time: change w-waiting's time 1e+301 is past ±1e300: not drawn",
    "change-time: message m-charge's sentAt 100 and receivedAt -2e+301 are not both within ±1e300: not drawn"]);
  const k = EX(); ch(k, 'w-waiting').at = 'soon'; msg(k, 'm-charge').props.receivedAt = 'later';
  assert.deepEqual(validate(k).filter(p => p.rule === 'change-time').map(p => p.message), ["change-time: change w-waiting's time \"soon\" is not a number",
    "change-time: message m-charge's sentAt and receivedAt are not both numbers"]);
  assert.match(TM_TYPE.rules['change-time'], /within ±1e300/);
});

test('audit 41: the PDF\'s rows keep a constraint on the earlier of two changes at one instant, which the ruler draws on the later; Alt+Up/Down steps past the next lane drawn', () => {
  const T = diagramOf({ diagram: 'uml.timing' });
  const m = { schemaVersion: 2, title: 't', nodes: [{ id: 'w', type: 'uml.Lifeline', label: 'worker', props: { states: ['Idle', 'Busy'] } }, { id: 'p', type: 'uml.Lifeline', label: 'payments', props: { states: ['Idle', 'Busy'] } }, { id: 'n', type: 'uml.Comment', label: 'note' }], edges: [],
    views: [{ id: 'v', diagram: 'uml.timing', title: 'V', nodeIds: ['w', 'n', 'p'], edges: [],
      timeline: { unit: 'ms', changes: [{ id: 'a', lifeline: 'w', at: 0, state: 'Idle' }, { id: 'b', lifeline: 'w', at: 100, state: 'Busy' }, { id: 'c', lifeline: 'w', at: 100, state: 'Idle' }],
        constraints: [{ id: 'k', type: 'uml.TimeConstraint', from: 'b', label: '{t=100}' }] } }] };
  assert.match(describe(m, 'v'), /Time constraint \{t=100\} on worker at 100 ms\./);
  assert.deepEqual(T.rows(m, 'v', 'w'), ['0 ms: Idle', '100 ms: Idle', 'Time constraint {t=100} on worker at 100 ms']);
  assert.deepEqual(T.rows(m, 'v', 'p'), [], 'not on another lane');
  // the comment n draws no lane: worker steps past payments, not past n
  const down = T.edits.moveTo(m, 'v', 'w', { by: [0, 1] });
  assert.deepEqual(down, [{ op: 'move', id: 'w', view: 'v', index: 2 }]);
  const after = apply(m, down); assert.deepEqual(layout(after, 'v').nodes.filter(x => x.type === 'uml.Lifeline').map(x => x.id), ['p', 'w']);
  assert.deepEqual(T.edits.moveTo(m, 'v', 'p', { by: [0, -1] }), [{ op: 'move', id: 'p', view: 'v', index: 0 }]);
  assert.deepEqual(T.edits.moveTo(m, 'v', 'p', { by: [0, 1] }), []); assert.deepEqual(T.edits.moveTo(m, 'v', 'w', { by: [0, -1] }), []);
});

// audit 45: a lane's state, the timeline's unit or a change's state that is not text is drawn "[object Object]": said as a label
// is, at its own path, and a change's not as an unlisted state; a number is drawn as written, said nothing
test('audit 45: a state, the unit or a change\'s state that is not text is said as a label is', () => {
  const said = m => validate(m).filter(p => p.level === 'warning').map(p => `${p.path}: ${p.message}`);
  const a = EX(); a.nodes[0].props.states.push({ name: 'Refunding' }, 7);
  assert.deepEqual(said(a), ['nodes[0].props.states[3]: states[3] {"name":"Refunding"} is not text: drawn as "[object Object]"']);
  const u = EX(); TL(u).unit = { u: 'ms' };
  assert.deepEqual(said(u), ['views[0].timeline.unit: unit {"u":"ms"} is not text: drawn as "[object Object]"']);
  const c = EX(); ch(c, 'w-waiting').state = { s: 'Waiting' };
  assert.deepEqual(said(c), ['views[0].timeline.changes[1].state: state {"s":"Waiting"} is not text: drawn as "[object Object]"']);
  // the values form draws no state rows: its states list is not said; a hidden lifeline's states neither
  const v = EX(); v.nodes[0].props.states.push({ name: 'Refunding' }); V(v).present = { worker: { as: 'values' } }; assert.deepEqual(said(v), []);
  const h = EX(); h.nodes[0].props.states.push({ name: 'Refunding' }); V(h).nodeIds = ['payments']; TL(h).changes = TL(h).changes.filter(x => x.lifeline === 'payments'); TL(h).constraints = []; V(h).edges = [];
  assert.deepEqual(said(h), []);
  assert.deepEqual(said(EX()), []);
});

test('audit 50: F2 on a change or a message parses in linear time, a run of spaces too, and a text over 4096 characters is refused (timed)', () => {
  const sp = ' '.repeat(64000);
  for (const s of ['paid' + sp + 'x', 'paid' + sp + '@ 1' + sp + 'x', 'paid @ 1' + sp + '-> 2' + sp + 'x']) {
    const t = performance.now(), r = tmParse(s); assert.ok(performance.now() - t < 250, `${s.length} characters in ${performance.now() - t} ms`); assert.deepEqual(r.times, []); }
  assert.deepEqual(tmParse('paid' + ' '.repeat(5) + '@' + ' '.repeat(5) + '1' + ' '.repeat(5) + '->' + ' '.repeat(5) + '2'), { text: 'paid', times: [1, 2] });
  const m = EX();
  assert.deepEqual(tmRename(m, V(m), 'm-charge', 'charge' + ' '.repeat(5000) + '(total)'), { error: 'a message\'s text is over 4096 characters' });
  assert.deepEqual(tmRename(m, V(m), 'w-waiting', 'Idle' + ' '.repeat(5000) + 'x'), { error: 'a change\'s text is over 4096 characters' });
  assert.ok(Array.isArray(tmRename(m, V(m), 'm-charge', 'x'.repeat(4096))), 'at the cap: renamed');
  assert.deepEqual(tmRename(m, V(m), 'c-wait', '{<= 800 ms}' + ' '.repeat(5000)), [{ op: 'set', id: 'c-wait', path: 'label', value: '{<= 800 ms}' }], 'a constraint\'s label is not capped');
});

test('audit 53: F2 and the palette\'s add on a lifeline find its lone colon in linear time, a run of spaces too (timed)', () => {
  const sp = ' '.repeat(64000), m = EX(), timed = (f, s) => { const t = performance.now(), r = f(s); assert.ok(performance.now() - t < 250, `${s.length} characters in ${performance.now() - t} ms`); return r; };
  timed(s => tmRename(m, V(m), 'worker', s), 'worker' + sp + 'x');
  timed(s => tmAdd(m, V(m), ENTRY('uml.Lifeline'), s, null), 'bank' + sp + 'x');
  assert.deepEqual(timed(s => tmRename(m, V(m), 'worker', s), 'worker' + sp + ':' + sp + 'Shop::Worker' + sp + ': x'),
    [{ op: 'set', id: 'worker', path: 'label', value: 'worker' }, { op: 'set', id: 'worker', path: 'props.represents', value: 'Shop::Worker:x' }]);
  // as before: '::' is part of a name, and `a : B : C` is a, represents B:C
  assert.deepEqual(tmRename(m, V(m), 'worker', 'Shop::w'), [{ op: 'set', id: 'worker', path: 'label', value: 'Shop::w' }]);
  assert.deepEqual(tmRename(m, V(m), 'worker', 'a : B : C'), [{ op: 'set', id: 'worker', path: 'label', value: 'a' }, { op: 'set', id: 'worker', path: 'props.represents', value: 'B:C' }]);
  assert.deepEqual(tmRename(m, V(m), 'worker', 'a :'), [{ op: 'set', id: 'worker', path: 'label', value: 'a' }, { op: 'set', id: 'worker', path: 'props.represents', value: undefined }]);
});

test('audit 52: a timing view says layout pins and a direction other than right, which change nothing, as a sequence view says its own; the core says no "drawn right" for either', () => {
  const tm = JSON.parse(readFileSync(new URL('../examples/types/uml-timing.json', import.meta.url))), sq = JSON.parse(readFileSync(new URL('../examples/types/uml-sequence.json', import.meta.url)));
  const said = (m, f) => { const c = structuredClone(m); f(c.views[0]); return validate(c).filter(p => /direction|pins/.test(p.message)).map(p => p.message); };
  const v = tm.views[0].id, lane = tm.views[0].nodeIds[0];
  assert.deepEqual(said(tm, () => {}), []); assert.deepEqual(said(tm, w => { w.direction = 'right'; }), []);
  for (const d of ['down', 'up', 'left']) assert.deepEqual(said(tm, w => { w.direction = d; }), [`view: view ${v} has direction "${d}": a timing diagram is drawn left to right`], d);
  assert.deepEqual(said(tm, w => { w.layout = { [lane]: [3, 2] }; }), [`view: view ${v} pins ${lane}: a timing diagram places its lifelines in nodeIds order, so pins mean nothing`]);
  for (const d of ['up', 'left', 'right']) assert.deepEqual(said(sq, w => { w.direction = d; }), [`view: view ${sq.views[0].id} has direction "${d}": a sequence is drawn down`], d);
  // a type that has a direction keeps the core's word
  const cl = JSON.parse(readFileSync(new URL('../examples/types/uml-class.json', import.meta.url))); cl.views[0].direction = 'up';
  assert.ok(validate(cl).some(p => p.message === 'direction "up" is not right or down: drawn right'));
  assert.equal(TM_TYPE.rules.view, 'a timing view has no layout pins and is drawn left to right');
});

test('tablesOf() scales near-linearly on uml.timing with lifelines, changes, messages and constraints (audit 84 #9) (timed)', () => {
  const mk = n => {
    const nodes = [], changes = [];
    for (let i = 0; i < n; i++) {
      nodes.push({ id: `l${i}`, type: 'uml.Lifeline', label: `L${i}`, props: { states: ['A', 'B'] } });
      changes.push({ id: `c${i}`, lifeline: `l${i}`, at: 1, state: 'A' });
    }
    changes.push({ id: 'c0_b', lifeline: 'l0', at: 1, state: 'B' }, { id: 'c1_e', lifeline: 'l1', at: 5, state: 'B' });
    const edges = [{ id: 'm0', type: 'uml.Message', from: 'l0', to: 'l1', label: 'ping', props: { sentAt: 1, receivedAt: 5 } }];
    const constraints = [{ id: 'd0', type: 'uml.DurationConstraint', from: 'c0_b', to: 'c1_e', label: '0..4 ms' }];
    return { schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'uml.timing', nodeIds: nodes.map(x => x.id), edges: ['m0'], timeline: { unit: 'ms', changes, constraints } }] };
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
  assert.equal(out[0].rows.length, 2000);
  assert.match(out[0].rows[0], /1 ms: B.*ping to L1 at 1 ms → 5 ms.*0\.\.4 ms/);
  assert.ok(!out[0].rows[0].includes('1 ms: A'), 'same-instant dedup preserved');
  assert.ok(ratio < 8, `expected < 8x for 4x size, got ${ratio.toFixed(2)}x (${tq.toFixed(2)}ms -> ${tf.toFixed(2)}ms)`);
});

test('uml.timing layout(), describe(), and validate() scale near-linearly without messages (audit 84 #10) (timed)', () => {
  const mkNoMsgs = n => {
    const nodes = [], changes = [];
    for (let i = 0; i < n; i++) {
      nodes.push({ id: `l${i}`, type: 'uml.Lifeline', label: `L${i}`, props: { states: ['A', 'B'] } });
      changes.push({ id: `c${i}`, lifeline: `l${i}`, at: 1, state: 'A' });
    }
    return { schemaVersion: 2, nodes, edges: [], views: [{ id: 'v', diagram: 'uml.timing', nodeIds: nodes.map(x => x.id), timeline: { t0: 0, t1: 10, changes } }] };
  };
  const mkWarns = n => {
    const nodes = [{ id: 'x0', type: 'uml.Class', label: 'Bad' }], changes = [], nodeIds = ['x0', 'x0'];
    for (let i = 0; i < n; i++) {
      nodes.push({ id: `l${i}`, type: 'uml.Lifeline', label: `L${i}`, props: { states: ['A'] } });
      nodeIds.push(`l${i}`);
      changes.push({ id: `c${i}`, lifeline: `l${i}`, at: 1, state: 'Missing' });
    }
    const edges = [];
    for (let i = 0; i < n; i++) {
      edges.push({ id: `m${i}`, type: 'uml.Message', from: `l${i % 2}`, to: `l${(i + 1) % 2}`, label: 'r', props: { sort: 'reply', replyTo: 'none', sentAt: 1, receivedAt: 2 } });
    }
    return { schemaVersion: 2, nodes, edges: [], views: [{ id: 'v', diagram: 'uml.timing', nodeIds, edges, timeline: { changes } }] };
  };
  const measure = (fn, qArg, fArg) => {
    fn(qArg); fn(fArg);
    let tq = Infinity, tf = Infinity, out;
    for (let i = 0; i < 4; i++) {
      let t = performance.now(); fn(qArg); tq = Math.min(tq, performance.now() - t);
      t = performance.now(); out = fn(fArg); tf = Math.min(tf, performance.now() - t);
    }
    return { tq, tf, ratio: tf / Math.max(tq, 1), out };
  };
  const q1 = mkNoMsgs(1000), f1 = mkNoMsgs(4000);
  const lay = measure(m => layout(m, 'v'), q1, f1);
  assert.equal(lay.out.nodes.length, 16001);
  assert.equal(lay.out.order.length, 16001);
  assert.ok(lay.ratio < 8, `layout expected < 8x for 4x lifelines, got ${lay.ratio.toFixed(2)}x (${lay.tq.toFixed(2)}ms -> ${lay.tf.toFixed(2)}ms)`);

  const desc = measure(m => describe(m, 'v'), q1, f1);
  assert.match(desc.out.split('\n')[0], /4000 lifelines, 4000 changes, 0 messages and 0 constraints/);
  assert.ok(desc.ratio < 8, `describe expected < 8x for 4x lifelines, got ${desc.ratio.toFixed(2)}x (${desc.tq.toFixed(2)}ms -> ${desc.tf.toFixed(2)}ms)`);

  const q2 = mkWarns(500), f2 = mkWarns(2000);
  const val = measure(m => validate(m), q2, f2);
  assert.equal(val.out.filter(p => p.rule === 'change-state').length, 2000);
  assert.equal(val.out.filter(p => p.rule === 'reply-call').length, 2000);
  assert.ok(val.ratio < 8, `validate expected < 8x for 4x warnings/replies, got ${val.ratio.toFixed(2)}x (${val.tq.toFixed(2)}ms -> ${val.tf.toFixed(2)}ms)`);
});

test('audit 84 #10: tmIndex, layout, describe, tmProblems, and tmRemove preserve semantics across multi-change instants, hidden lifelines, and values form', () => {
  const m = {
    schemaVersion: 2,
    nodes: [
      { id: 'l1', type: 'uml.Lifeline', label: 'A', props: { states: ['Idle', 'Busy'] } },
      { id: 'l2', type: 'uml.Lifeline', label: 'B', props: { states: ['Off', 'On'] } },
      { id: 'hid', type: 'uml.Lifeline', label: 'Hidden', props: { states: ['X'] } },
      { id: 'bad', type: 'uml.Class', label: 'NotLifeline' },
    ],
    edges: [
      { id: 'mc', type: 'uml.Message', from: 'l1', to: 'l2', label: 'go', props: { sort: 'call', sentAt: 1, receivedAt: 3 } },
    ],
    views: [{
      id: 'v',
      diagram: 'uml.timing',
      title: 'Edge Cases',
      nodeIds: ['l1', 'l2', 'bad', 'bad'],
      present: { l2: { as: 'values' } },
      edges: ['mc', { id: 'mr', type: 'uml.Message', from: 'l2', to: 'l1', label: 'bad-reply', props: { sort: 'reply', replyTo: 'missing', sentAt: 4, receivedAt: 5 } }],
      timeline: {
        unit: 'ms',
        changes: [
          { id: 'c1a', lifeline: 'l1', at: 1, state: 'Idle' },
          { id: 'c1b', lifeline: 'l1', at: 1, state: 'Busy' },
          { id: 'c1c', lifeline: 'l1', at: 5, state: 'Extra' },
          { id: 'c2', lifeline: 'l2', at: 2, state: '42' },
          { id: 'ch', lifeline: 'hid', at: 1, state: 'NotListed' },
          { id: 'cb', lifeline: 'l1', at: 'bad', state: 'Idle' },
        ],
        constraints: [
          { id: 'k1', type: 'uml.TimeConstraint', from: 'c1b', label: '{t=1}' },
          { id: 'kh', type: 'uml.TimeConstraint', from: 'ch', label: '{hidden}' },
        ],
      },
    }],
  };

  const g = layout(m, 'v');
  assert.deepEqual(g.order, [
    'l1', tmRowId('l1', 'Idle'), tmRowId('l1', 'Busy'), tmRowId('l1', 'Extra'), 'c1b', 'c1c',
    'l2', 'c2',
    'mc', 'mr',
    'k1', TM_RULER,
  ]);
  assert.ok(g.legend.some(s => s.includes('Call')) && g.legend.some(s => s.includes('Reply')));
  assert.ok(g.legend.some(s => s.includes('States')) && g.legend.some(s => s.includes('Values')));

  const d = describe(m, 'v');
  assert.match(d, /^Edge Cases: a timing diagram of 2 lifelines, 3 changes, 2 messages and 1 constraint, in ms\./);
  assert.match(d, /A: Busy from 1 ms; Extra from 5 ms\./);
  assert.match(d, /B \(values\): 42 from 2 ms\./);
  assert.ok(!d.includes('Hidden'), 'hidden lifeline excluded from describe');

  const probs = tmProblems(m, V(m));
  assert.equal(probs.filter(p => p.rule === 'timing-kinds').length, 1);
  assert.equal(probs.find(p => p.rule === 'change-state').path, 'views[0].timeline.changes[2].state');
  assert.equal(probs.find(p => p.rule === 'change-time').path, 'views[0].timeline.changes[5].at');
  assert.equal(probs.find(p => p.rule === 'reply-call').path, 'views[0].edges[1].props.replyTo');

  const rem = tmRemove(m, V(m), ['l1', 'mc', 'mr'], false);
  assert.ok(rem.commands.some(c => c.op === 'hide' && c.id === 'l1'));
  assert.ok(rem.commands.some(c => c.op === 'hide' && c.id === 'mc'));
  assert.ok(rem.commands.some(c => c.op === 'delete' && c.id === 'mr'));
});

test('audit 85 [8]: layout() handles 130,000 changes and 65,000 constraints without RangeError stack overflow', () => {
  const manyChanges = {
    schemaVersion: 2,
    nodes: [{ id: 'l0', type: 'uml.Lifeline', label: 'L0', props: { states: ['S0', 'S1'] } }],
    edges: [],
    views: [{
      id: 'v',
      diagram: 'uml.timing',
      nodeIds: ['l0'],
      timeline: { changes: Array.from({ length: 130000 }, (_, i) => ({ id: `c${i}`, lifeline: 'l0', at: i, state: i % 2 ? 'S1' : 'S0' })) },
    }],
  };
  const gc = layout(manyChanges, 'v');
  assert.equal(gc.nodes.filter(n => n.shape === 'tm-change').length, 130000);

  const nodes = Array.from({ length: 650 }, (_, j) => ({ id: `l${j}`, type: 'uml.Lifeline', label: `L${j}`, props: { states: ['S0'] } }));
  const changes = [], constraints = [];
  for (let j = 0; j < 650; j++) {
    for (let i = 0; i < 100; i++) {
      const cid = `l${j}c${i}`;
      changes.push({ id: cid, lifeline: `l${j}`, at: i * 10, state: 'S0' });
      constraints.push({ id: `k${j}_${i}`, type: 'uml.TimeConstraint', from: cid, label: 't' });
    }
  }
  const manyCons = {
    schemaVersion: 2,
    nodes,
    edges: [],
    views: [{ id: 'v', diagram: 'uml.timing', nodeIds: nodes.map(n => n.id), timeline: { changes, constraints } }],
  };
  const gk = layout(manyCons, 'v');
  assert.equal(gk.nodes.filter(n => n.shape === 'tm-mark').length, 65000);
});

test('audit 85 [9]: diff() after deleting a timing change or view-own lifeline keeps validate() and layout() error-free', async () => {
  await import('../src/uml/diff.js');
  const { diff } = await import('../src/map/diff.js');
  const m = EX();
  for (const [cid, kid] of [['w-waiting', 'c-wait'], ['w-done', 'c-finished']]) {
    const m2 = apply(m, { op: 'delete', id: cid });
    assert.deepEqual(validate(m2), []);
    const d = diff(m, m2);
    assert.deepEqual(validate(d.model), [], cid);
    const g = layout(d.model, 'charge');
    assert.deepEqual(g.problems, [], cid);
    assert.ok(!g.nodes.some(n => n.id === cid || n.id === kid), cid);
  }
  const own = {
    schemaVersion: 2,
    nodes: [{ id: 'A', type: 'uml.Lifeline', label: 'worker', props: { states: ['Idle'] } }],
    edges: [],
    views: [{
      id: 'v',
      diagram: 'uml.timing',
      nodeIds: ['A', 'B'],
      nodes: [{ id: 'B', type: 'uml.Lifeline', label: 'bank', props: { states: ['Up'] } }],
      edges: [],
      timeline: {
        unit: 'ms',
        changes: [{ id: 'c1', lifeline: 'A', at: 0, state: 'Idle' }, { id: 'c2', lifeline: 'B', at: 10, state: 'Up' }],
        constraints: [{ id: 'k1', type: 'uml.TimeConstraint', from: 'c2', label: '{t}' }],
      },
    }],
  };
  const delOwn = apply(own, { op: 'delete', id: 'B' });
  const dOwn = diff(own, delOwn);
  assert.deepEqual(validate(dOwn.model), []);
  const gOwn = layout(dOwn.model, 'v');
  assert.deepEqual(gOwn.problems, []);
  assert.equal(gOwn.byId.c2.change, 'removed');
  assert.equal(gOwn.byId.k1.change, 'removed');
});

const runEditCliTiming = (model, steps) => JSON.parse(execFileSync('node', [fileURLToPath(new URL('../umlimator_edit.mjs', import.meta.url))], {
  input: JSON.stringify({ model, steps }), encoding: 'utf8',
}));

test('audit 87 [10]: TM_TYPE.edits.owner refuses nesting on timing items, keeps add_card(Change, box=lifeline), and clears malformed parents', () => {
  const m = EX(), v = V(m);
  for (const [id, box] of [['w-waiting', 'payments'], ['c-wait', 'worker'], ['c-finished', 'worker'], ['m-charge', 'worker'], ['payments', 'worker']]) {
    assert.ok(TM_TYPE.edits.owner(m, v, id, box).error, `${id} -> ${box} refused`);
    const cli = runEditCliTiming(m, [{ tool: 'move_to_box', view: 'charge', id, box }]);
    assert.match(cli.error, /^move_to_box: /, `CLI ${id} -> ${box}: ${cli.error}`);
  }
  const addLife = runEditCliTiming(m, [{ tool: 'add_card', view: 'charge', type: 'Lifeline', label: 'Mailer', box: 'worker' }]);
  assert.match(addLife.error, /^move_to_box: /);
  const addChg = runEditCliTiming(m, [{ tool: 'add_card', view: 'charge', type: 'Change', label: 'Idle', box: 'worker' }]);
  assert.equal(addChg.error, undefined, addChg.error);
  assert.equal(V(addChg.model).timeline.changes.at(-1).parent, undefined);

  let emitted = null;
  const ed = typedEditor({
    root: { addEventListener() {} }, stage: { addEventListener() {} }, can: () => true, say() {}, status() {},
    emit: c => { emitted = c; }, view: () => 'charge', model: () => m, picked: () => [], sel: () => null,
    geo: () => layout(m, 'charge'), cam: () => null, focus() {}, touch() {},
  });
  ed.owner('w-waiting', 'payments');
  assert.equal(emitted, null);

  // Hand-edited parent on timing items is flagged by validate() and cleared by box: null
  const bad = EX();
  bad.nodes[1].parent = 'worker';
  V(bad).timeline.changes[0].parent = 'payments';
  V(bad).timeline.constraints[0].parent = 'worker';
  V(bad).edges[0].parent = 'worker';
  const probs = validate(bad).filter(p => p.level === 'error' && p.rule === 'timing-kinds');
  assert.equal(probs.length, 4);
  for (const id of ['payments', 'w-idle', 'c-wait', 'm-charge']) {
    assert.equal(TM_TYPE.edits.owner(bad, V(bad), id, null), null);
    const fixed = runEditCliTiming(bad, [{ tool: 'move_to_box', view: 'charge', id, box: null }]);
    assert.equal(fixed.error, undefined, fixed.error);
  }
});

test('audit 90 [6]: tmRemove emits hides before deletes and skips cascaded model messages on Delete', () => {
  const mkModel = () => ({
    schemaVersion: 2,
    nodes: [
      { id: 'l2', type: 'uml.Lifeline', label: 'Service', props: { states: ['Idle', 'Busy'] } },
      { id: 'l3', type: 'uml.Lifeline', label: 'Store', props: { states: ['Idle'] } },
    ],
    edges: [
      { id: 'msg1', type: 'uml.Message', from: 'l2', to: 'vl1', label: 'ping()', props: { sort: 'call', sentAt: 10, receivedAt: 20 } },
      { id: 'msgRep', type: 'uml.Message', from: 'vl1', to: 'l2', label: 'pong', props: { sort: 'reply', replyTo: 'msg1', sentAt: 30, receivedAt: 40 } },
      { id: 'msgKeep', type: 'uml.Message', from: 'l2', to: 'l3', label: 'log()', props: { sort: 'async', sentAt: 50, receivedAt: 60 } },
      { id: 'm2', type: 'uml.Message', from: 'l3', to: 'l2', label: 'ok', props: { sort: 'reply', replyTo: 'm1', sentAt: 70, receivedAt: 80 } },
    ],
    views: [{
      id: 'tv', diagram: 'uml.timing', nodeIds: ['l2', 'l3', 'vl1'],
      nodes: [{ id: 'vl1', type: 'uml.Lifeline', label: 'Client', props: { states: ['Idle'] } }],
      edges: [
        'msg1', 'msgRep', 'msgKeep',
        { id: 'm1', type: 'uml.Message', from: 'l2', to: 'l3', label: 'doWork()', props: { sort: 'call', sentAt: 65, receivedAt: 68 } },
        'm2',
      ],
      timeline: {
        unit: 'ms',
        changes: [
          { id: 'c-l2', lifeline: 'l2', at: 0, state: 'Idle' },
          { id: 'c-l3', lifeline: 'l3', at: 0, state: 'Idle' },
          { id: 'c-vl1', lifeline: 'vl1', at: 0, state: 'Idle' },
        ],
        constraints: [],
      },
    }],
  });

  // 1. View-own lifeline before/after model message to it + unrelated model message
  for (const ids of [['vl1', 'msg1'], ['msg1', 'vl1'], ['vl1', 'msg1', 'msgKeep']]) {
    const m = mkModel();
    const res = TM_TYPE.edits.remove(m, m.views[0], ids, false);
    assert.equal(res.error, undefined, `TM remove ${ids.join(',')}`);
    const cmds = cmdsOf(res);
    assert.ok(!cmds.some(c => c.op === 'hide' && c.id === 'msg1'), `cascaded msg1 omitted for ${ids.join(',')}`);
    const firstDel = cmds.findIndex(c => c.op === 'delete');
    const lastHide = cmds.findLastIndex(c => c.op === 'hide');
    if (lastHide !== -1 && firstDel !== -1) assert.ok(lastHide < firstDel, `hide before delete: ${JSON.stringify(cmds)}`);
    const next = apply(m, cmds);
    assert.deepEqual(errors(next), []);
    if (ids.includes('msgKeep')) assert.ok(cmds.some(c => c.op === 'hide' && c.id === 'msgKeep'));
  }

  // 2. Inline call + model reply m2 (plus transitive replyTo chain m1 -> m2 -> m3) + unrelated hide
  {
    const m = mkModel();
    const res = TM_TYPE.edits.remove(m, m.views[0], ['m1', 'm2', 'msgKeep'], false);
    const cmds = cmdsOf(res);
    assert.equal(res.error, undefined);
    assert.deepEqual(cmds, [{ op: 'hide', id: 'msgKeep', view: 'tv' }, { op: 'delete', id: 'm1' }]);
    assert.deepEqual(errors(apply(m, cmds)), []);

    const mTrans = mkModel();
    mTrans.edges.push({ id: 'm3', type: 'uml.Message', from: 'l2', to: 'l3', label: 'ack', props: { sort: 'reply', replyTo: 'm2', sentAt: 85, receivedAt: 95 } });
    mTrans.views[0].edges.push('m3');
    const rTrans = tmRemove(mTrans, mTrans.views[0], ['m1', 'm2', 'm3', 'msgKeep'], false);
    const cTrans = cmdsOf(rTrans);
    assert.deepEqual(cTrans, [{ op: 'hide', id: 'msgKeep', view: 'tv' }, { op: 'delete', id: 'm1' }]);
    assert.deepEqual(errors(apply(mTrans, cTrans)), []);
  }

  // 3. Hiding model call mc1 taking view-own reply mr2 which cascades model reply mr3, mixed with unrelated view-own delete
  {
    const mMix = mkModel();
    mMix.edges.push(
      { id: 'mc1', type: 'uml.Message', from: 'l2', to: 'l3', label: 'ask()', props: { sort: 'call', sentAt: 100, receivedAt: 110 } },
      { id: 'mr3', type: 'uml.Message', from: 'l2', to: 'l3', label: 'fin', props: { sort: 'reply', replyTo: 'mr2', sentAt: 130, receivedAt: 140 } },
    );
    mMix.views[0].edges.push('mc1', { id: 'mr2', type: 'uml.Message', from: 'l3', to: 'l2', label: 'mid', props: { sort: 'reply', replyTo: 'mc1', sentAt: 115, receivedAt: 125 } }, 'mr3');
    const res = TM_TYPE.edits.remove(mMix, mMix.views[0], ['vl1', 'mc1', 'mr3'], false);
    const cmds = cmdsOf(res);
    assert.equal(res.error, undefined);
    const firstDel = cmds.findIndex(c => c.op === 'delete');
    const lastHide = cmds.findLastIndex(c => c.op === 'hide');
    assert.ok(lastHide !== -1 && lastHide < firstDel, JSON.stringify(cmds));
    assert.ok(!cmds.some(c => c.op === 'hide' && c.id === 'mr3'));
    assert.deepEqual(errors(apply(mMix, cmds)), []);
  }

  // 4. typedEditor and CLI remove
  const mEd = mkModel();
  let edCmds = null;
  const ed = typedEditor({
    root: { addEventListener() {} }, stage: { addEventListener() {} }, can: () => true, say() {}, status() {},
    emit: c => { edCmds = c; }, view: () => 'tv', model: () => mEd, picked: () => [], sel: () => null,
    geo: () => layout(mEd, 'tv'), cam: () => null, focus() {}, touch() {},
  });
  ed.remove(false, ['vl1', 'msg1', 'msgKeep']);
  assert.ok(Array.isArray(edCmds) && edCmds.length);
  assert.deepEqual(errors(apply(mEd, edCmds)), []);

  const cli = runEditCliTiming(mEd, [{ tool: 'remove', view: 'tv', ids: ['vl1', 'msg1'], from_model: false }]);
  assert.equal(cli.error, undefined, cli.error);
  assert.deepEqual(errors(cli.model), []);
});

test('audit 93 [5]: tmRemove and base canvas remove handle mixed plain-Delete selections containing non-lifeline items', () => {
  const mkMixed = (more = {}) => ({
    schemaVersion: 2,
    nodes: [
      { id: 'a', type: 'uml.Lifeline', label: 'Client', props: { states: ['Idle', 'Busy'] } },
      { id: 'n1', type: 'uml.Comment', label: 'Note' },
      ...(more.nodes || []),
    ],
    edges: more.edges || [],
    views: [{
      id: 'v1',
      diagram: 'uml.timing',
      nodeIds: more.nodeIds || ['a', 'n1'],
      ...(more.viewNodes ? { nodes: more.viewNodes } : {}),
      ...(more.viewEdges !== undefined ? { edges: more.viewEdges } : {}),
      ...(more.subject ? { subject: more.subject } : {}),
      timeline: {
        changes: [{ id: 'c1', lifeline: 'a', at: 1, state: 'Busy' }],
        constraints: [{ id: 'k1', type: 'uml.TimeConstraint', from: 'c1', label: '{<=5}' }],
      },
    }],
  });

  // 1. Change c1 + model uml.Comment n1 in either selection order (fromModel = false)
  for (const sel of [['c1', 'n1'], ['n1', 'c1']]) {
    const m = mkMixed();
    const res = TM_TYPE.edits.remove(m, m.views[0], sel, false);
    assert.ok(res && Array.isArray(res.commands), `expected commands for ${sel.join(',')}`);
    assert.deepEqual(res.commands, [{ op: 'hide', id: 'n1', view: 'v1' }, { op: 'delete', id: 'c1' }]);
    const next = apply(m, res.commands);
    assert.deepEqual(next.views[0].nodeIds, ['a']);
    assert.deepEqual(next.views[0].timeline.changes, []);
    assert.deepEqual(next.views[0].timeline.constraints, []);
    assert.ok(next.nodes.some(n => n.id === 'n1'));
    assert.deepEqual(errors(next), []);
  }

  // 2. Constraint k1 + model uml.Comment n1 (fromModel = false)
  {
    const m = mkMixed();
    const res = tmRemove(m, m.views[0], ['k1', 'n1'], false);
    assert.deepEqual(res.commands, [{ op: 'hide', id: 'n1', view: 'v1' }, { op: 'delete', id: 'k1' }]);
    const next = apply(m, res.commands);
    assert.deepEqual(next.views[0].nodeIds, ['a']);
    assert.deepEqual(next.views[0].timeline.constraints, []);
    assert.equal(next.views[0].timeline.changes.length, 1);
  }

  // 3. Change c1 + non-message edge e1 (listed in view.edges vs unlisted model.edges)
  {
    const mListed = mkMixed({
      edges: [{ id: 'e1', type: 'uml.Dependency', from: 'n1', to: 'a' }],
      viewEdges: ['e1'],
    });
    const rListed = tmRemove(mListed, mListed.views[0], ['c1', 'e1'], false);
    assert.deepEqual(rListed.commands, [{ op: 'hide', id: 'e1', view: 'v1' }, { op: 'delete', id: 'c1' }]);
    const nextListed = apply(mListed, rListed.commands);
    assert.deepEqual(nextListed.views[0].edges, []);
    assert.equal(nextListed.edges.length, 1);

    const mUnlisted = mkMixed({
      edges: [{ id: 'e1', type: 'uml.Dependency', from: 'n1', to: 'a' }],
    });
    const rUnlisted = tmRemove(mUnlisted, mUnlisted.views[0], ['c1', 'e1'], false);
    assert.deepEqual(rUnlisted.commands, [{ op: 'delete', id: 'c1' }]);
    assert.match(rUnlisted.say, /every line between its cards/);
    assert.deepEqual(apply(mUnlisted, rUnlisted.commands).views[0].timeline.changes, []);
  }

  // 4. Change c1 + view-owned uml.Comment in view.nodes + cascaded model edge e1 (fromModel = false)
  {
    const mOwn = mkMixed({
      edges: [{ id: 'e1', type: 'uml.Dependency', from: 'nOwn', to: 'a' }],
      nodeIds: ['a', 'nOwn'],
      viewNodes: [{ id: 'nOwn', type: 'uml.Comment', label: 'Local note' }],
      viewEdges: ['e1'],
    });
    const res = tmRemove(mOwn, mOwn.views[0], ['c1', 'nOwn', 'e1'], false);
    assert.deepEqual(res.commands, [{ op: 'delete', id: 'c1' }, { op: 'delete', id: 'nOwn' }]);
    const next = apply(mOwn, res.commands);
    assert.deepEqual(next.views[0].nodes, []);
    assert.deepEqual(next.edges, []);
    assert.deepEqual(next.views[0].timeline.changes, []);
  }

  // 5. Change c1 + view.subject skips hiding subject while deleting change
  {
    const mSubj = mkMixed({ subject: 'n1' });
    const res = tmRemove(mSubj, mSubj.views[0], ['c1', 'n1'], false);
    assert.deepEqual(res.commands, [{ op: 'delete', id: 'c1' }]);
    assert.match(res.say, /view's subject/);
    const next = apply(mSubj, res.commands);
    assert.deepEqual(next.views[0].nodeIds, ['a', 'n1']);
    assert.deepEqual(next.views[0].timeline.changes, []);
  }

  // 6. Lifeline a + model uml.Comment n1 (fromModel = false) and fromModel = true (Shift+Delete)
  {
    const m = mkMixed();
    const rLife = tmRemove(m, m.views[0], ['a', 'n1'], false);
    assert.deepEqual(rLife.commands, [{ op: 'hide', id: 'a', view: 'v1' }, { op: 'hide', id: 'n1', view: 'v1' }]);
    assert.deepEqual(apply(m, rLife.commands).views[0].nodeIds, []);

    const rModel = tmRemove(m, m.views[0], ['c1', 'n1'], true);
    assert.deepEqual(rModel.commands, [{ op: 'delete', id: 'c1' }, { op: 'delete', id: 'n1' }]);
    assert.match(rModel.say, /Deleted 1 change and 1 constraint.*deleted 1 other element/);
    const nextModel = apply(m, rModel.commands);
    assert.deepEqual(nextModel.nodes.map(n => n.id), ['a']);
    assert.deepEqual(nextModel.views[0].timeline.changes, []);
  }

  // 7. Pure non-timing selection still delegates (returns null)
  {
    const m = mkMixed();
    assert.equal(tmRemove(m, m.views[0], ['n1'], false), null);
    assert.equal(tmRemove(m, m.views[0], ['n1'], true), null);
  }

  // 8. CLI remove and direct typedEditor fallback (including base canvas remove on timeline items)
  {
    const m = mkMixed();
    const cli = runEditCliTiming(m, [{ tool: 'remove', view: 'v1', ids: ['c1', 'n1'] }]);
    assert.equal(cli.error, undefined, cli.error);
    assert.deepEqual(cli.commands, [{ op: 'hide', id: 'n1', view: 'v1' }, { op: 'delete', id: 'c1' }]);
    assert.deepEqual(cli.model.views[0].nodeIds, ['a']);
    assert.deepEqual(cli.model.views[0].timeline.changes, []);

    let cur = structuredClone(m);
    const ed = typedEditor({
      root: { addEventListener() {} }, stage: { addEventListener() {} }, can: () => true, say() {}, status() {},
      emit: cs => { cur = apply(cur, cs); }, view: () => 'v1', model: () => cur,
      picked: () => [{ type: 'node', id: 'c1', view: 'v1' }, { type: 'node', id: 'n1', view: 'v1' }],
      sel: () => null, geo: () => ({ nodes: [], edges: [], byId: {}, slots: [] }), cam: () => null, focus() {}, touch() {},
    });
    ed.remove(false);
    assert.deepEqual(cur.views[0].nodeIds, ['a']);
    assert.deepEqual(cur.views[0].timeline.changes, []);

    // Base canvas remove() directly (on a view without a custom remove hook) deletes timeline.changes & constraints instead of hiding
    const mBase = mkMixed();
    mBase.views[0].diagram = 'test.no-remove-hook';
    let baseCur = structuredClone(mBase), baseCmds = null;
    const edBase = typedEditor({
      root: { addEventListener() {} }, stage: { addEventListener() {} }, can: () => true, say() {}, status() {},
      emit: cs => { baseCmds = cs; baseCur = apply(baseCur, cs); }, view: () => 'v1', model: () => baseCur,
      picked: () => [], sel: () => null, geo: () => ({ nodes: [], edges: [], byId: {}, slots: [] }), cam: () => null, focus() {}, touch() {},
    });
    edBase.remove(false, ['c1', 'k1', 'n1']);
    assert.deepEqual(baseCmds, [{ op: 'hide', id: 'n1', view: 'v1' }, { op: 'delete', id: 'c1' }, { op: 'delete', id: 'k1' }]);
    assert.deepEqual(baseCur.views[0].nodeIds, ['a']);
    assert.deepEqual(baseCur.views[0].timeline.changes, []);
    assert.deepEqual(baseCur.views[0].timeline.constraints, []);
  }
});

test('audit 95 [6]: multi-view validate() scales linearly across uml.timing views and invalidates on in-place edits (timed)', () => {
  const build = V => {
    const nodes = [], edges = [], views = [];
    for (let i = 0; i < V; i++) {
      nodes.push(
        { id: `a_${i}`, type: 'uml.Lifeline', label: `A${i}`, props: { states: ['Idle', 'Run'] } },
        { id: `b_${i}`, type: 'uml.Lifeline', label: `B${i}`, props: { states: ['Off', 'On'] } },
      );
      edges.push(
        { id: `m1_${i}`, type: 'uml.Message', from: `a_${i}`, to: `b_${i}`, label: 'go', props: { sort: 'call', sentAt: 1, receivedAt: 2 } },
        { id: `m2_${i}`, type: 'uml.Message', from: `b_${i}`, to: `a_${i}`, label: 'done', props: { sort: 'reply', replyTo: `m1_${i}`, sentAt: 5, receivedAt: 6 } },
      );
      views.push({
        id: `v_${i}`, diagram: 'uml.timing', nodeIds: [`a_${i}`, `b_${i}`], edges: [`m1_${i}`, `m2_${i}`],
        timeline: {
          unit: 'ms',
          changes: [
            { id: `c1_${i}`, lifeline: `a_${i}`, at: 0, state: 'Idle' },
            { id: `c2_${i}`, lifeline: `a_${i}`, at: 1, state: 'Run' },
            { id: `c3_${i}`, lifeline: `b_${i}`, at: 0, state: 'Off' },
            { id: `c4_${i}`, lifeline: `b_${i}`, at: 2, state: 'On' },
          ],
          constraints: [{ id: `k_${i}`, type: 'uml.DurationConstraint', from: `c2_${i}`, to: `c4_${i}`, label: '1ms' }],
        },
      });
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
  const qM = build(200), fM = build(800);
  assert.deepEqual(validate(qM), []);
  const dq = measure(() => validate(qM)), df = measure(() => validate(fM));
  const ratio = df / Math.max(dq, 1);
  assert.ok(ratio < 8, `uml.timing validate() 4x ratio ${ratio.toFixed(2)} (${dq.toFixed(2)}ms -> ${df.toFixed(2)}ms) exceeded linear budget`);

  qM.edges[0].parent = 'box_bad';
  assert.ok(validate(qM).some(p => p.rule === 'timing-kinds' && p.ids.includes('m1_0')));
});
