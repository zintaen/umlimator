// The Mermaid stateDiagram reader and writer (notes/stage-4.md §13, 4.8): read(write(model)) equals the model on the
// subset, ids included, for example 10 and 500 generated models; the file with every construct on Mermaid's state page
// gives the pinned report (risks.md R1, R4); same source, same ids (R3); §13's collisions; a size limit, hostile input
// read in linear time, and malformed input reported, never thrown (R2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readMermaidState as read, writeMermaidState as write } from '../src/readers/mermaid-state.js';
import { validate } from '../lib/umlimator-all.js';

const json = p => JSON.parse(readFileSync(new URL(p, import.meta.url)));
const every = readFileSync(new URL('import/state.mmd', import.meta.url), 'utf8');

// the model as one state machine view shows it, which is what Mermaid's text carries: its nodes, the lines between them,
// and of the view its id, title, direction and nodes (not its layout, nor a parent)
function project(m, viewId) {
  const v = m.views.find(x => x.id === viewId), ids = new Set(v.nodeIds), title = v.title ?? m.title;
  return { schemaVersion: 2, ...(title ? { title } : {}), root: v.id, nodes: m.nodes.filter(n => ids.has(n.id)), edges: m.edges.filter(e => ids.has(e.from) && ids.has(e.to)),
    views: [{ id: v.id, diagram: 'uml.state-machine', ...(title ? { title } : {}), ...(v.direction === 'down' ? { direction: 'down' } : {}), nodeIds: v.nodeIds }] };
}
// order is not meaning for nodes, lines or a view's nodes; a state's regions keep theirs, and its internal transitions theirs
const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const rank = x => (x.type === 'uml.Region' ? 0 : 1);
const canon = m => ({ ...m, nodes: [...m.nodes].sort(byId).map(n => (n.members ? { ...n, members: [...n.members].sort((a, b) => rank(a) - rank(b)) } : n)),
  edges: [...m.edges].sort(byId), views: m.views.map(v => ({ ...v, nodeIds: [...v.nodeIds].sort() })) });

test('read(write(model)) is example 10, ids included, and nothing is reported', () => {
  const m = json('../examples/order-states.json'), text = write(m), back = read(text);
  assert.deepEqual(back.report, [], text);
  assert.deepEqual(canon(back.model), canon(project(m, 'order-life')), text);
  assert.doesNotMatch(text, /not written/);
  // the writer's text is Mermaid's: regions by --, [*] where its scope's is, a kind Mermaid has no notation for, the crossings warned of
  assert.match(text, / {4}%% region: fulfilling\.parcel Parcel\n/);
  assert.match(text, /\n {4}--\n {4}%% region: fulfilling\.payment Payment\n/);
  assert.match(text, / {4}%% start-id: parcel-start\n {4}%% id: t-parcel-start\n {4}\[\*\] --> picking\n/);
  assert.match(text, / {4}%% id: delivery-history\n {4}%% kind: shallowHistory\n {4}state "H" as delivery_history\n/);
  assert.match(text, / {2}%% warning: Mermaid may not draw this\n {2}%% id: t-prepaid-picking\n {2}prepaid --> picking\n/);
  assert.match(text, /capturing --> capturing : capture failed \[attempts #60; 3\] \/ count the attempt\n/);
  assert.match(text, / {2}placed : entry \/ reserve the books\n/);
  assert.equal(text.split('%% warning:').length - 1, 7);
});

// a seeded generator of models in the subset (proposal.md §8.2)
function rng(seed) { return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function pick(r, a) { return a[Math.floor(r() * a.length)]; }
const TEXT = ['Waiting', 'colon: inside', 'Quotes "and" <angles>', 'two\nlines', 'semi;colon #1', 'go direction LR now', 'back\\slash', '%% not a comment', '50% off', ' padded ', '-- and }', '[*]'];
const TRIGGERS = ['go', 'after 30 days', 'evt(a/b)', 'pay(amount[0])', 'a, b', 'x: y', 'semi;colon', 'Ünïcode', 'two\nlines', 'entry'];
const GUARDS = ['x > 1', 'a[0] > 1', 'max(a, b[1]) > 2', 'else', 'a/b', 'q "quoted" <b>'];
const EFFECTS = ['count the attempt', 'a / b', 'say "hi" <b>', 'two\nlines', 'f(x); g #2', 'x:y'];
function generate(seed) {
  const r = rng(seed), maybe = (p, x) => (r() < p ? x : undefined), used = new Set(), nodes = [], edges = [];
  const take = (base, other) => { const id = base && !used.has(base) && r() < 0.8 ? base : other; used.add(id); return id; };
  const clean = o => Object.fromEntries(Object.entries(o).filter(([, x]) => x !== undefined));
  const NAMES = ['idle', 'Two words', 'start', 'end', 'a-b', 'x.y', 'Ünit', 'note', 'state', 'a_b', 'idle.r1', 'S_x', 'click', 'default', '__proto__', 'constructor', '9lives'];
  const parts = () => clean({ trigger: maybe(0.6, pick(r, TRIGGERS)), guard: maybe(0.4, pick(r, GUARDS)), effect: maybe(0.5, pick(r, EFFECTS)) });
  const scope = (parent, depth) => { // a scope's states and pseudostates, some of them composite
    // one initial and one history of each kind, and no history at the top, which UML refuses and the reader reads as a
    // state (audit 44): another is a junction
    const here = [], once = new Set(), fit = k => { if (!['initial', 'shallowHistory', 'deepHistory'].includes(k)) return k; if (once.has(k) || (!parent && k !== 'initial')) return 'junction'; once.add(k); return k; };
    for (let k = 0, n = 1 + Math.floor(r() * (depth ? 3 : 5)); k < n; k++) {
      const x = r(), base = parent ? `${parent}.` : '';
      if (x < 0.15) here.push(clean({ id: take(pick(r, ['start', `${base}start`, 'init']), `I${used.size}`), type: 'uml.Pseudostate', parent, props: { kind: fit('initial') } }));
      else if (x < 0.27) here.push(clean({ id: take(pick(r, ['end', `${base}end`, 'done']), `F${used.size}`), type: 'uml.FinalState', parent }));
      else if (x < 0.4) {
        const kind = fit(pick(r, ['fork', 'join', 'choice', 'junction', 'shallowHistory', 'deepHistory', 'terminate']));
        here.push(clean({ id: take(pick(r, [kind, 'p', 'h-1']), `P${used.size}`), type: 'uml.Pseudostate', parent, label: ['fork', 'join', 'choice'].includes(kind) ? undefined : maybe(0.2, 'shown'), props: { kind } }));
      } else {
        const id = take(pick(r, NAMES), `S${used.size}`), props = clean(Object.fromEntries(['entry', 'do', 'exit'].map(a => [a, maybe(0.2, pick(r, TEXT.filter(t => t.trim() === t)))])));
        const members = Array.from({ length: r() < 0.25 ? 1 + Math.floor(r() * 2) : 0 }, (_, j) => {
          const p = parts();
          if (!p.trigger || ['entry', 'do', 'exit'].includes(p.trigger)) p.trigger = 'tick';
          return { id: take(pick(r, [`${id}.t${j + 1}`, `${id}.tick`]), `M${used.size}`), type: 'uml.InternalTransition', props: p };
        });
        const st = clean({ id, type: 'uml.State', parent, label: pick(r, [id, ...TEXT]), props: Object.keys(props).length ? props : undefined });
        here.push(st);
        if (depth < 3 && r() < 0.3) { // a composite: its regions, or its substates directly
          const regions = r() < 0.5 ? Array.from({ length: 1 + Math.floor(r() * 3) }, (_, j) => clean({ id: take(pick(r, [`${id}.r${j + 1}`, `${id}.zone`, 'r']).replace(/\s/g, '_'), `R${used.size}`), type: 'uml.Region', label: maybe(0.5, pick(r, TEXT)) })) : [];
          members.unshift(...regions);
          if (regions.length) regions.forEach(g => { if (r() < 0.8) here.push(...scope(g.id, depth + 1)); });
          else here.push(...scope(id, depth + 1));
        }
        if (members.length) st.members = members;
      }
    }
    return here;
  };
  nodes.push(...scope(undefined, 0));
  const ends = nodes.map(n => n.id);
  for (let k = 0, n = Math.floor(r() * nodes.length * 1.5); k < n; k++) {
    const from = pick(r, ends), to = pick(r, ends), p = parts();
    edges.push(clean({ id: take(pick(r, [`${from}-${to}`, 't1', 'go', `${from}-${to}-2`]), `T${k}`), type: 'uml.Transition', from, to, props: Object.keys(p).length ? p : undefined }));
  }
  for (const s of nodes.filter(n => n.type === 'uml.State')) if (r() < 0.2) { // a description, or a note
    const desc = r() < 0.5, c = clean({ id: take(pick(r, ['note-1', 'note-2', 'c']), `C${used.size}`), type: 'uml.Comment', label: pick(r, desc ? ['This is a state description', 'x: y', 'semi;colon', ' padded ', 'two\nlines'] : TEXT), ext: desc ? { mermaid: { description: true } } : undefined });
    nodes.push(c);
    edges.push({ id: take(pick(r, [`${c.id}-link`, 'l']), `L${used.size}`), type: 'uml.CommentLink', from: c.id, to: s.id });
  }
  const title = maybe(0.6, pick(r, ['Order', 'Order: paid', "It's here"]));
  const view = clean({ id: pick(r, ['state-diagram', 'order', 'vé w']), diagram: 'uml.state-machine', title, direction: maybe(0.5, 'down'), nodeIds: nodes.map(n => n.id).sort(() => r() - 0.5) });
  return clean({ schemaVersion: 2, title, root: view.id, nodes: nodes.sort(() => r() - 0.5), edges, views: [view] });
}

test('read(write(model)) equals the model, for 500 generated models in the subset', () => {
  let hints = 0, kinds = 0, warned = 0, regions = 0;
  for (let seed = 1; seed <= 500; seed++) {
    const m = generate(seed), text = write(m), back = read(text);
    hints += text.split('-id:').length + text.split('%% id:').length - 2; kinds += text.split('%% kind:').length - 1;
    warned += text.split('%% warning:').length - 1; regions += text.split('%% region:').length - 1;
    assert.doesNotMatch(text, /%% not written/, `seed ${seed}\n${text}`);
    assert.deepEqual(back.report, [], `seed ${seed}\n${text}`);
    assert.deepEqual(canon(back.model), canon(project(m, m.root)), `seed ${seed}\n${text}`);
  }
  assert.ok(hints > 1000 && kinds > 300 && warned > 300 && regions > 100, `${hints} hints, ${kinds} kinds, ${warned} warnings, ${regions} regions`);
});

test('a file with every construct on Mermaid\'s state page gives the pinned report (R1, R4)', () => {
  const { model, report } = read(every);
  assert.deepEqual(report.map(x => `${x.line} ${x.status}: ${x.message}`), [
    "3 skipped: front matter config: Mermaid's configuration is not read",
    '18 skipped: accTitle: accessibility text is not read',
    '19 skipped: accDescr: accessibility text is not read',
    '78 approximated: note left of State2: the side is not kept',
    '95 approximated: direction LR inside a composite state is not kept: the view has one direction',
    '101 skipped: classDef movement font-style:italic: styles are not read',
    '102 skipped: classDef badBadEvent fill:#f00,color:white,font-weight:bold: styles are not read',
    '103 skipped: Crash:::movement: a style class is not read',
    '104 skipped: Crash:::badBadEvent: a style class is not read',
    '105 skipped: class Still, Moving movement: styles are not read',
    '114 approximated: Placed : entry: a second entry replaces the first',
    '117 approximated: Paid --> Placed: its text is not trigger [guard] / effect: the ( it opens is not closed: it is kept as its trigger',
    '119 approximated: %% kind: shallowHistory: hist would be a history at the top, and only a state or a region holds one: it is read as a state',
    '127 skipped: hide empty description: not read',
    '128 skipped: scale 350 width: not read',
    '139 approximated: %% id: s1 is taken, so s1 --> s1 is s1-s1',
    '141 approximated: %% id: has->arrow: an id holds no "->", so it is has-arrow',
    '142 skipped: a } that closes nothing',
    '143 skipped: "s1 -> s2" is not understood',
    '144 approximated: direction RL is drawn left to right',
    '145 approximated: state Open { is never closed: read to the end',
  ]);
  const v = model.views[0], node = id => model.nodes.find(n => n.id === id), edge = id => model.edges.find(e => e.id === id);
  const links = id => model.edges.filter(e => e.type === 'uml.CommentLink' && e.to === id).map(e => node(e.from));
  assert.equal(model.title, "Every construct on Mermaid's state diagram page");
  assert.equal(v.direction, undefined); // direction RL, read as LR, is the last
  // no core error (one with no rule: a dangling end, a cycle of owners, ...). The state type's UML rules (4.6) may name
  // what Mermaid's own examples do and UML does not allow (a fork into plain states): the reader keeps what the source
  // says, and validate() says so
  const core = m => validate(m).filter(p => p.level === 'error' && !p.rule);
  assert.deepEqual(core(model), []);
  // states: a name, a description as the label, a text after a colon as a description comment
  assert.deepEqual([node('stateId').label, node('s2').label, node('s3').label], ['stateId', 'This is a state description', 's3']);
  assert.deepEqual(links('s3'), [{ id: 'note-1', type: 'uml.Comment', label: 'This is a state description', ext: { mermaid: { description: true } } }]);
  // [*] once per scope, its ids from the scope; composites nested; a transition between two composites' substates
  assert.deepEqual(['start', 'end', 'First.start', 'First.end', 'NamedComposite.start', 'Second.start', 'Third.end'].map(id => [node(id).type, node(id).parent ?? null]), [
    ['uml.Pseudostate', null], ['uml.FinalState', null], ['uml.Pseudostate', 'First'], ['uml.FinalState', 'First'], ['uml.Pseudostate', 'NamedComposite'],
    ['uml.Pseudostate', 'Second'], ['uml.FinalState', 'Third']]);
  assert.deepEqual(['second', 'namedSimple', 'Second', 'deeper', 'Third', 'third'].map(id => node(id).parent), ['First', 'NamedComposite', 'NamedComposite', 'Second', 'Second', 'Third']);
  assert.deepEqual(edge('second-namedSimple'), { id: 'second-namedSimple', type: 'uml.Transition', from: 'second', to: 'namedSimple' });
  assert.equal(links('NamedComposite')[0].label, 'Another Composite');
  // choice, fork and join; guards are triggers' text where they are not in brackets (Mermaid's own example)
  assert.deepEqual(['if_state', 'fork_state', 'join_state'].map(id => node(id).props.kind), ['choice', 'fork', 'join']);
  assert.deepEqual(edge('if_state-False').props, { trigger: 'if n < 0' });
  // notes: a block over several lines (CRLF), the side not kept
  assert.deepEqual(links('State1').map(c => c.label), ['The state with a note', 'Important information! You can write\nnotes.']);
  assert.deepEqual(links('State2').map(c => c.label), ['This is the note to the left.']);
  // concurrency: three regions, each with its own [*]
  assert.deepEqual(node('Active').members, ['Active.r1', 'Active.r2', 'Active.r3'].map(id => ({ id, type: 'uml.Region' })));
  assert.deepEqual(['Active.r1.start', 'Active.r2.start', 'CapsLockOn', 'ScrollLockOff'].map(id => node(id).parent), ['Active.r1', 'Active.r2', 'Active.r2', 'Active.r3']);
  assert.deepEqual(edge('NumLockOff-NumLockOn').props, { trigger: 'EvNumLockPressed' });
  // a comment after a transition, a style class after a name
  assert.ok(edge('Still-Moving') && edge('Moving-Crash') && edge('Crash-end'));
  assert.equal(links('yswsii')[0].label, 'Your state with spaces in it');
  // activities, an internal transition, a second entry, a refused text kept as the trigger
  assert.deepEqual(node('Placed').props, { entry: 'reserve them again', do: 'poll the payment provider', exit: 'log the payment result' });
  assert.deepEqual(node('Placed').members, [{ id: 'Placed.t1', type: 'uml.InternalTransition', props: { trigger: 'address changed', guard: 'not shipped', effect: 'update the address' } }]);
  assert.deepEqual(edge('t-pay').props, { trigger: 'payment', guard: 'ok', effect: 'send the receipt' });
  assert.deepEqual(edge('Paid-Placed'), { id: 'Paid-Placed', type: 'uml.Transition', from: 'Paid', to: 'Placed', props: { trigger: 'refund (pending' }, ext: { mermaid: { label: 'refund (pending' } } });
  // the hints: a kind (a history at the top, which UML refuses, read as a state: audit 44), an id, a region's id and name
  // (with one region the hint makes it one)
  assert.deepEqual(node('hist'), { id: 'hist', type: 'uml.State', label: 'H' });
  assert.deepEqual(node('s-long'), { id: 's-long', type: 'uml.State', label: 'Long name', members: [{ id: 'Long.left', type: 'uml.Region', label: 'Left side' }, { id: 's-long.r2', type: 'uml.Region' }] });
  assert.deepEqual(['l1', 'Long.left.end', 'l2'].map(id => node(id).parent), ['Long.left', 'Long.left', 's-long.r2']);
  assert.deepEqual([edge('s1-s1').from, edge('has-arrow').from], ['s1', 's2']);
  // §13's collisions: Coll's [*] are the next free after its states Coll.start and Coll.end; p-q --> r and p --> q-r
  assert.deepEqual(['Coll.start', 'Coll.end', 'Coll.start-2', 'Coll.end-2'].map(id => [node(id).type, node(id).parent]), [['uml.State', 'Coll'], ['uml.State', 'Coll'], ['uml.Pseudostate', 'Coll'], ['uml.FinalState', 'Coll']]);
  assert.deepEqual(['Coll.start-2-Coll.start', 'Coll.start-Coll.end', 'Coll.end-Coll.end-2', 'p-q-r', 'p-q-r-2'].map(id => [edge(id).from, edge(id).to]),
    [['Coll.start-2', 'Coll.start'], ['Coll.start', 'Coll.end'], ['Coll.end', 'Coll.end-2'], ['p-q', 'r'], ['p', 'q-r']]);
  assert.equal(node('o1').parent, 'Open');
});

test('the same source read twice gives the same ids (R3); an inserted transition renames only the later ones of its pair', () => {
  const ids = m => [...m.nodes.flatMap(n => [n.id, ...(n.members || []).map(x => x.id)]), ...m.edges.map(e => e.id)];
  assert.deepEqual(ids(read(every).model), ids(read(every).model));
  assert.equal(new Set(ids(read(every).model)).size, ids(read(every).model).length);
  const a = read('stateDiagram-v2\nA --> B : 1\nA --> B : 2\nC --> D\nstate X {\nA --> B : 3\n}\n').model;
  const b = read('stateDiagram-v2\nC --> D : 0\nA --> B : 1\nA --> B : 2\nC --> D\nstate X {\nA --> B : 3\n}\n').model;
  assert.deepEqual(a.edges.map(e => e.id), ['A-B', 'A-B-2', 'C-D', 'A-B-3']);
  assert.deepEqual(b.edges.map(e => e.id), ['C-D', 'A-B', 'A-B-2', 'C-D-2', 'A-B-3']);
});

test("§13's collisions: a state named start or end keeps its name; derived ids take the next free; a hint taken or holding -> is reported", () => {
  const r = read('stateDiagram-v2\n[*] --> start\nend --> [*]\nstate X {\n  [*] --> X.start\n}\n');
  assert.deepEqual(r.model.nodes.map(n => n.id), ['start', 'end', 'X', 'X.start', 'start-2', 'end-2', 'X.start-2']);
  assert.deepEqual(r.model.edges.map(e => [e.id, e.from, e.to]), [['start-2-start', 'start-2', 'start'], ['end-end-2', 'end', 'end-2'], ['X.start-2-X.start', 'X.start-2', 'X.start']]);
  assert.deepEqual(r.report, []);
  assert.deepEqual(read('stateDiagram-v2\na-b --> c\na --> b-c\n').model.edges.map(e => e.id), ['a-b-c', 'a-b-c-2']);
  const h = read('stateDiagram-v2\n%% id: b\na --> b\n%% id: x->y\nb --> a\n%% start-id: a\n[*] --> a\n');
  assert.deepEqual(h.model.edges.map(e => e.id), ['a-b', 'x-y', 'start-a']);
  assert.deepEqual(h.report.map(x => `${x.line} ${x.message}`), ['3 %% id: b is taken, so a --> b is a-b', '5 %% id: x->y: an id holds no "->", so it is x-y', '7 %% id: a is taken, so the initial state of the top is start']);
  // a state named in two composites' bodies is kept in the first; one named at the top first moves into the first body
  const two = read('stateDiagram-v2\ns --> t\nstate A {\n  s\n}\nstate B {\n  s --> u\n}\n');
  assert.deepEqual(two.model.nodes.filter(n => ['s', 't', 'u'].includes(n.id)).map(n => [n.id, n.parent ?? null]), [['s', 'A'], ['t', null], ['u', 'B']]);
  assert.deepEqual(two.report.map(x => `${x.line} ${x.message}`), ["7 s is named in A's body and in B's: it is kept in the first"]);
  // the writer names what the reader would not derive, so the round trip keeps them
  const m = { schemaVersion: 2, nodes: [{ id: 'start', type: 'uml.State', label: 'start' }, { id: 'go', type: 'uml.Pseudostate', props: { kind: 'initial' } }, { id: 'end', type: 'uml.FinalState' }],
    edges: [{ id: 'e1', type: 'uml.Transition', from: 'go', to: 'start' }, { id: 'start-end', type: 'uml.Transition', from: 'start', to: 'end' }],
    views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds: ['start', 'go', 'end'] }] };
  const text = write(m);
  assert.match(text, / {2}start\n {2}%% start-id: go\n {2}%% id: e1\n {2}\[\*\] --> start\n {2}start --> \[\*\]\n/); // end and start-end are what the reader derives
  assert.deepEqual(canon(read(text).model), canon({ ...m, root: 'v', views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds: ['start', 'go', 'end'] }] }));
});

test('text over the size limit is refused with a report; hostile input reads in under a second and never throws (R2) (timed)', () => {
  const big = read('stateDiagram-v2\n' + 'x'.repeat(1 << 20));
  assert.deepEqual([big.model.nodes, big.report.map(x => x.status)], [[], ['skipped']]);
  assert.match(big.report[0].message, /over the limit/);
  const nested = 'stateDiagram-v2\n' + 'state s {\n'.repeat(100000), names = 'stateDiagram-v2\n' + Array.from({ length: 60000 }, (_, k) => `state n${k} {`).join('\n');
  const many = 'stateDiagram-v2\n' + Array.from({ length: 50000 }, (_, k) => `a${k % 300}-->b${k % 7}:[k>${k % 9}]/x`).join('\n');
  const hostile = [nested, names, many, 'stateDiagram-v2\n' + '}\n'.repeat(400000), 'stateDiagram-v2\n' + 'state A {\n--\n'.repeat(80000),
    'stateDiagram-v2\nnote right of a\n' + 'x\n'.repeat(400000), 'stateDiagram-v2\na : ' + '('.repeat(4000) + '\nb --> c : ' + '[a'.repeat(400000),
    'stateDiagram-v2\nstate A {\n' + '--\n'.repeat(340000), 'stateDiagram-v2\n' + 'a : e / x\n'.repeat(100000), 'stateDiagram-v2\nstate A {\n' + '[*]-->a\n--\n'.repeat(90000),
    'stateDiagram-v2\n' + Array.from({ length: 30000 }, (_, k) => `state b${k} {\n  b${k + 1}\n}`).join('\n'), 'stateDiagram-v2\nconstructor --> __proto__\n__proto__ : entry / x\nstate hasOwnProperty {\n toString\n}\n'];
  // in this process's CPU time, and a slow run tried twice more, its best kept: even though CI runs the timed tests one file
  // at a time in their own step, a cold or busy CI runner is several times slower than the work (the writer is linear: 90k
  // regions in about 0.3 s)
  const cpu = f => { const c = process.cpuUsage(), out = f(), u = process.cpuUsage(c); return [out, (u.user + u.system) / 1000]; };
  const best = f => { let [out, ms] = cpu(f); for (let i = 0; i < 2 && ms >= 1000; i++) ms = Math.min(ms, cpu(f)[1]); return [out, ms]; };
  for (const h of hostile) {
    assert.ok(h.length <= 1 << 20, `${h.length}`);
    const [r, readMs] = best(() => read(h));
    assert.ok(readMs < 1000, `${h.slice(16, 40)}: read ${readMs} ms`);
    const writeMs = best(() => write(r.model))[1];
    // §13 bounds the read; the write is held to 3 s, linear in the input (about 0.3 s idle, four times that on a CI runner),
    // which a quadratic writer would pass by a hundredfold
    assert.ok(writeMs < 3000, `${h.slice(16, 40)}: write ${writeMs} ms`);
  }
  const deep = read(names), at = id => deep.model.nodes.find(n => n.id === id);
  assert.deepEqual(deep.report.filter(x => !/never closed/.test(x.message)).map(x => `${x.line} ${x.message}`), ['66 state n64 is nested over 64 deep: what it holds is read flat from there']);
  assert.equal(deep.report.length, 65); // and the 64 composites never closed
  assert.deepEqual(['n63', 'n64', 'n59999'].map(id => at(id).parent), ['n62', 'n63', 'n63']);
  assert.equal(read(many).model.edges.length, 50000);
  const unicorn = read(hostile.at(-1)).model;
  assert.deepEqual(unicorn.nodes.map(n => [n.id, n.parent ?? null]), [['constructor', null], ['__proto__', null], ['hasOwnProperty', null], ['toString', 'hasOwnProperty']]);
  assert.deepEqual(unicorn.nodes[1].props, { entry: 'x' });
});

test('malformed input is reported, never thrown', () => {
  for (const x of [null, 42, {}, '', 'flowchart LR\nA-->B', '---\ntitle: x\n', 'stateDiagram-v2\nstate X {\nA --> B', 'stateDiagram\nstate\nstate "x"\nstate "x" as\nnote\nnote left of\n--\n}\n%% region: r\n[*]\n[*] : x\n --> \nA -->\n--> B\n:::\nA : \n%% kind: nope\nstate k\n']) {
    const r = read(x);
    assert.ok(Array.isArray(r.report) && r.model.schemaVersion === 2, String(x));
  }
  assert.deepEqual(read('flowchart LR\nA-->B').report, [{ line: 1, status: 'skipped', message: 'not a Mermaid stateDiagram: nothing read' }]);
  // text after a composite state's } on the same line is reported, never dropped in silence
  assert.deepEqual(read('stateDiagram-v2\nstate A {\n[*] --> X\n} B --> C\n').report.map(x => `${x.line} ${x.status} ${x.message}`),
    ['4 skipped "} B --> C": the text after } is not read']);
  // only a state holds activities, internal transitions and a body; [*] is no state's name; the view's id holds no ->
  const odd = read('stateDiagram-v2\n%% kind: final\nstate F {\n a\n}\nstate K <<fork>>\nK : entry / x\nK : ev / y\n%% kind: initial\ni\ni : do / z\n');
  assert.deepEqual(odd.report.map(x => `${x.line} ${x.message}`), ['3 state F {: F is a final state, which holds nothing: what its body holds is read into the scope around it',
    '7 K : entry: K is a fork pseudostate, which has no activity: not read', '8 K : ev / y: K is a fork pseudostate, which has no internal transition: not read',
    '11 i : do: i is an initial pseudostate, which has no activity: not read']);
  assert.deepEqual(odd.model.nodes.map(n => [n.id, n.parent ?? null, n.props ?? null, n.members ?? null]), [['F', null, null, null], ['a', null, null, null], ['K', null, { kind: 'fork' }, null], ['i', null, { kind: 'initial' }, null]]);
  assert.deepEqual(validate(odd.model).filter(p => p.level === 'error' && !p.rule), []); // no core error (above)
  assert.deepEqual(read('stateDiagram-v2\nstate [*]\nnote right of [*] : x\n').report.map(x => x.message), ['state [*] is not understood', 'note right of [*] : x: names no state']);
  const arrow = read('%% id: a->b\nstateDiagram-v2\n');
  assert.deepEqual([arrow.model.views[0].id, arrow.report.map(x => `${x.line} ${x.message}`)], ['a-b', ['2 %% id: a->b: an id holds no "->", so the view is a-b']]);
  assert.deepEqual(read('stateDiagram-v2\nnote right of a\nnever ended').report, [{ line: 2, status: 'approximated', message: 'a note with no end note: read to the end' }]);
  // every prefix of the every-construct file, and the file with characters broken at random
  const r = rng(7);
  for (let k = 0; k < every.length; k += 7) read(every.slice(0, k));
  for (let k = 0; k < 300; k++) {
    const chars = [...every];
    for (let j = 0; j < 20; j++) chars[Math.floor(r() * chars.length)] = pick(r, ['{', '}', '"', ';', '#', ':', '\n', '-->', '[*]', '--', '%%', ' as ', 'end note\n', 'state ', '<<fork>>', ':::', '<br>', '[', '/', '(', '']);
    const out = read(chars.join(''));
    assert.ok(Array.isArray(out.report));
    assert.deepEqual(validate(out.model).filter(p => p.level === 'error' && !p.rule), [], chars.join('')); // no core error (above)
    write(out.model);
  }
});

test('the writer names in comments what it cannot write, and the reader passes over them', () => {
  // a title that is not text is written as text; a region's empty label is reported
  const v = { id: 'v', diagram: 'uml.state-machine', nodeIds: [] };
  assert.match(write({ schemaVersion: 2, title: 12, nodes: [], edges: [], views: [v] }), /^---\ntitle: "12"\n---\n/);
  const r2 = write({ schemaVersion: 2, nodes: [{ id: 'A', type: 'uml.State', label: 'A', members: [{ id: 'A.r1', type: 'uml.Region', label: '' }, { id: 'A.r2', type: 'uml.Region' }] }], edges: [], views: [{ ...v, nodeIds: ['A'] }] });
  assert.match(r2, /%% not written: A\.r1: an empty label\n/);
  const S = (id, more) => ({ id, type: 'uml.State', label: id, ...more });
  const m = { schemaVersion: 2, nodes: [S('a', { props: { entry: ' padded ', stereotypes: ['x'] } }), S('b', { parent: 'nowhere' }), { id: 'k', type: 'uml.Class', label: 'K' },
    { id: 'f', type: 'uml.Pseudostate', label: 'F', props: { kind: 'fork' } }, { id: 'q', type: 'uml.Pseudostate', props: { kind: 'entryPoint' } },
    { id: 'c1', type: 'uml.Comment', label: 'go / now', ext: { mermaid: { description: true } } }, { id: 'c2', type: 'uml.Comment', label: 'loose' },
    S('i', { members: [{ id: 'i.1', type: 'uml.InternalTransition', props: { guard: 'g' } }, { id: 'i.2', type: 'uml.Operation' }] }), S('n', { label: undefined })],
  edges: [{ id: 't', type: 'uml.Transition', from: 'a', to: 'b', props: { trigger: 'x[', weight: 2 } }, { id: 'u', type: 'uml.Transition', from: 'a', to: 'k' },
    { id: 'l1', type: 'uml.CommentLink', from: 'c1', to: 'a' }, { id: 'd', type: 'uml.Dependency', from: 'a', to: 'b' }],
  views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds: ['a', 'b', 'k', 'f', 'q', 'c1', 'c2', 'i', 'n'] }] };
  const text = write(m, 'v');
  assert.deepEqual(text.split('\n').filter(l => l.includes('not written')).map(l => l.trim()), [
    '%% not written: k (uml.Class)', '%% not written: q (uml.Pseudostate)', '%% not written: b: parent nowhere, not a state in the view: written at the top',
    '%% not written: u (uml.Transition)', '%% not written: d (uml.Dependency)', '%% not written: c2 (uml.Comment)',
    '%% not written: a: entry  padded', '%% not written: a: property stereotypes', '%% not written: c1: its text reads as an activity or a transition, so it is written as a note',
    '%% not written: f: label F', '%% not written: i.1 (uml.InternalTransition)', '%% not written: i.2 (uml.Operation)', '%% not written: n: no label, read as its name',
    '%% not written: t: its label, which does not read back as trigger [guard] / effect', '%% not written: t: property weight']);
  const back = read(text);
  assert.deepEqual(back.report, []);
  assert.deepEqual(back.model.nodes.map(n => n.id).sort(), ['a', 'b', 'c1', 'f', 'i', 'n']);
  assert.equal(write(m, 'nope'), '%% not written: view nope, which the model does not have\n');
  const classes = json('../examples/sales-classes.json');
  assert.equal(write(classes), '%% not written: the model, which has no uml.state-machine view\n');
  assert.match(write(classes, classes.views[0].id), /^%% not written: view .*, not a uml\.state-machine one\n$/);
});

test('an initial or final state that cannot be its scope\'s [*] is written under %% kind:, and a second final state too', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'X', type: 'uml.State', label: 'X' }, { id: 'a', type: 'uml.State', label: 'a', parent: 'X' }, { id: 'top', type: 'uml.State', label: 'top' },
    { id: 'i', type: 'uml.Pseudostate', parent: 'X', props: { kind: 'initial' } }, { id: 'e1', type: 'uml.FinalState' }, { id: 'e2', type: 'uml.FinalState' }, { id: 'lone', type: 'uml.FinalState', label: 'Done' }],
  edges: [{ id: 'x', type: 'uml.Transition', from: 'i', to: 'top' }, { id: 'y', type: 'uml.Transition', from: 'top', to: 'e1' }, { id: 'z', type: 'uml.Transition', from: 'a', to: 'e2' }],
  views: [{ id: 'state-diagram', diagram: 'uml.state-machine', nodeIds: ['X', 'a', 'top', 'i', 'e1', 'e2', 'lone'] }] };
  const text = write(m);
  assert.match(text, / {4}%% kind: initial\n {4}state "●" as i\n/); // its line goes out of X: [*] there would move top into X
  assert.match(text, / {2}%% kind: final\n {2}state "◉" as e2\n/);
  assert.match(text, / {2}%% kind: final\n {2}state "Done" as lone\n/);
  assert.match(text, / {2}%% end-id: e1\n {2}%% id: y\n {2}top --> \[\*\]\n/);
  assert.deepEqual(read(text).report, []);
  assert.deepEqual(canon(read(text).model), canon({ ...m, root: 'state-diagram' }));
});

test('a state file nested 20000 deep that the reader read, once written, reads again: unindented over the limit (audit 2)', () => {
  const m = read('stateDiagram-v2\n' + Array.from({ length: 20000 }, (_, i) => `state s${i} {`).join('\n') + '\nx\n' + '}\n'.repeat(20000)).model;
  const back = read(write(m));
  assert.deepEqual([back.report, back.model.nodes.length], [[], 20001]);
});

test('a carriage return in a label is written as an entity, so it reads back as itself (audit 3)', () => {
  for (const label of ['x\ry', 'x\r\ny']) {
    const t = write({ schemaVersion: 2, root: 'v', nodes: [{ id: 'a', type: 'uml.State', label }], edges: [], views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds: ['a'] }] }, 'v');
    assert.equal(read(t).model.nodes.find(n => n.id === 'a').label, label);
  }
});

test('a transition between two nodes the writer leaves out is named under %% not written, a self transition too (audit 12)', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'Idle', type: 'uml.State', label: 'Idle' }, { id: 'in', type: 'uml.Pseudostate', props: { kind: 'entryPoint' } },
    { id: 'out', type: 'uml.Pseudostate', props: { kind: 'exitPoint' } }, { id: 'Busy ', type: 'uml.State', label: 'Busy' }],
  edges: [{ id: 'in-out', type: 'uml.Transition', from: 'in', to: 'out' }, { id: 'retry', type: 'uml.Transition', from: 'Busy ', to: 'Busy ' }],
  views: [{ id: 'state-machine', diagram: 'uml.state-machine', nodeIds: ['Idle', 'in', 'out', 'Busy '] }] };
  const text = write(m);
  for (const id of ['in-out', 'retry']) assert.match(text, new RegExp(`%% not written: ${id} \\(uml\\.Transition\\)`));
});

// audit 13: a state's :::class on its own line, or before its description, is reported, never read as a note "::class"
test('a :::class on a state statement is skipped and reported; a description after it is the state\'s', () => {
  const { model, report } = read('stateDiagram-v2\n  Moving:::movement\n  Crash:::movement : it broke\n  Moving --> Crash\n');
  assert.deepEqual(report.map(x => `${x.line} ${x.status}: ${x.message}`), ['2 skipped: Moving:::movement: a style class is not read', '3 skipped: Crash:::movement: a style class is not read']);
  assert.deepEqual(model.nodes.filter(n => n.type === 'uml.Comment').map(n => n.label), ['it broke']);
  assert.ok(model.nodes.some(n => n.id === 'Moving' && n.type === 'uml.State'));
});

test('the writer names ext it has no place for: a state\'s, and a transition\'s but for ext.mermaid.label (audit 14)', () => {
  const m = json('./state-minimal.json'); m.nodes[1].ext = { x: 1 }; m.edges[0].ext = { x: 1, mermaid: { label: 'a' } };
  assert.deepEqual(write(m, 'v').match(/not written: .*/g), ['not written: idle: ext', 'not written: t1: ext, but for ext.mermaid.label']);
});

test('a blank %% id:, %% link-id:, %% start-id: or %% end-id: is no hint, and is said (audit 19)', () => {
  const { model, report } = read('stateDiagram-v2\n%% id:\nstate a\n%% link-id:\nnote right of a : n\n%% start-id:\n[*] --> a\n%% end-id:\na --> [*]');
  assert.deepEqual(validate(model).filter(p => p.level === 'error'), []);
  assert.ok(!JSON.stringify(model).includes('"id":""'));
  assert.deepEqual(report.map(r => r.message), ['id', 'link-id', 'start-id', 'end-id'].map(k => `%% ${k}: holds no id: not read`));
});

test('audit 22: each Mermaid writer writes a card only its view holds (view.nodes), as a model one; junk there is passed over', async () => {
  const { apply } = await import('../lib/umlimator-all.js');
  const junk = [7, null, 'x', JSON.parse('{"toString":1}')];
  const cases = [
    ['mindmap', 'Mindmap', { nodes: [{ id: 'root', type: 'mindmap.Topic', label: 'Root' }, { id: 'leaf', type: 'mindmap.Topic', label: 'Leaf', parent: 'draft' }], views: [{ id: 'v', diagram: 'mindmap', nodeIds: ['root', 'leaf'] }] },
      { id: 'draft', type: 'mindmap.Topic', label: 'Draft', parent: 'root' }],
    ['er', 'Er', { nodes: [{ id: 'A', type: 'er.Entity', label: 'A' }], views: [{ id: 'v', diagram: 'er', nodeIds: ['A'], edges: [] }] }, { id: 'Draft', type: 'er.Entity', label: 'Draft' }],
    ['state', 'State', { nodes: [{ id: 'A', type: 'uml.State', label: 'A' }], views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds: ['A'], edges: [] }] }, { id: 'Draft', type: 'uml.State', label: 'Draft' }],
    ['class', 'Class', { nodes: [{ id: 'A', type: 'uml.Class', label: 'A' }], views: [{ id: 'v', diagram: 'uml.class', nodeIds: ['A'] }] }, { id: 'Draft', type: 'uml.Class', label: 'Draft' }],
    ['requirement', 'Requirement', { nodes: [{ id: 'r1', type: 'sysml.Requirement', label: 'R1', props: { reqId: '1', text: 't' } }], views: [{ id: 'v', diagram: 'sysml.requirement', nodeIds: ['r1'] }] },
      { id: 'r2', type: 'sysml.Requirement', label: 'R2', props: { reqId: '2', text: 'u' } }],
    ['sequence', 'Sequence', { nodes: [{ id: 'a', type: 'uml.Lifeline', label: 'a' }], views: [{ id: 'v', diagram: 'uml.sequence', nodeIds: ['a'], edges: [] }] }, { id: 'b', type: 'uml.Lifeline', label: 'b' }],
    ['flowchart', 'Flowchart', { nodes: [{ id: 'a', type: 'flow.Process', label: 'a' }], views: [{ id: 'v', diagram: 'flowchart', nodeIds: ['a'] }] }, { id: 'b', type: 'flow.Process', label: 'b' }]];
  for (const [f, T, base, own] of cases) {
    const mod = await import(`../src/readers/mermaid-${f}.js`), r = apply({ schemaVersion: 2, root: 'v', edges: [], ...base }, [{ op: 'add', in: 'view', view: 'v', element: own }]), m = r.model ?? r;
    assert.deepEqual(m.views[0].nodes.map(n => n.id), [own.id], `${f}: the card is the view's own`);
    assert.deepEqual(validate(m).filter(p => p.level === 'error'), [], f);
    const ids = x => [...x.nodes, ...x.views.flatMap(v => v.nodes || [])].map(n => n.id).sort();
    const text = mod['writeMermaid' + T](m, 'v'), back = mod['readMermaid' + T](text);
    assert.deepEqual(ids(back.model), ids(m), `${f}: read back\n${text}`);
    assert.doesNotMatch(text, /not written/, f);
    m.views[0].nodes.push(...junk, { ...base.nodes[0], label: 'a second' }); // no object, unreadable, and a model card's id: the model's is written
    assert.equal(mod['writeMermaid' + T](m, 'v'), text, `${f}: junk in view.nodes`);
  }
});

test('audit 22: the state writer writes the lines its view draws: none a list leaves out, and the list\'s own', () => {
  const nodes = [{ id: 'A', type: 'uml.State', label: 'A' }, { id: 'B', type: 'uml.State', label: 'B' }], go = { id: 'go', type: 'uml.Transition', from: 'A', to: 'B', props: { trigger: 'go' } };
  const back = { id: 'back', type: 'uml.Transition', from: 'B', to: 'A', props: { trigger: 'back' } };
  const m = (edges, list) => ({ schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds: ['A', 'B'], ...(list === undefined ? {} : { edges: list }) }] });
  const lines = t => read(t).model.edges.map(e => [e.id, e.from, e.to, e.props.trigger]);
  assert.deepEqual(lines(write(m([go, back]))), [['go', 'A', 'B', 'go'], ['back', 'B', 'A', 'back']], 'no list: the model\'s');
  assert.deepEqual(lines(write(m([go, back], []))), [], 'an empty list: none');
  assert.deepEqual(lines(write(m([go, back], ['back', 'nothing', 7, null]))), [['back', 'B', 'A', 'back']], 'a list: those it names');
  assert.deepEqual(lines(write(m([], [go]))), [['go', 'A', 'B', 'go']], 'a line of the view\'s own');
  assert.deepEqual(lines(write(m([go], ['go', { ...go, props: { trigger: 'twice' } }, back]))), [['go', 'A', 'B', 'go'], ['back', 'B', 'A', 'back']], 'an id listed twice: the first');
  for (const x of [m([go], []), m([], [go]), m([go, back], ['back'])]) assert.deepEqual(validate(read(write(x)).model).filter(p => p.level === 'error'), []);
});

test('audit 22: a transition the reader names from its ends holds no "->", when an end\'s name starts with ">" or one ends with "-"', () => {
  for (const [t, ids] of [['Idle --> >Busy', ['Idle-Busy']], ['[*] --> >Busy', ['start-Busy']], ['a- --> >b\n  a- --> >b', ['a--b', 'a--b-2']], ['a-- --> >>b', ['a---b']]]) {
    const r = read(`stateDiagram-v2\n  ${t}\n`), es = r.model.edges.map(e => e.id);
    assert.deepEqual(es, ids, t); assert.deepEqual(r.report, [], t);
    assert.deepEqual(validate(r.model).filter(p => p.level === 'error'), [], t);
    const again = write(r.model); ids.forEach(id => assert.ok(!again.includes(`%% id: ${id}\n`), `${t}: ${id} is the one the reader gives, so no hint\n${again}`));
    assert.deepEqual(read(again).model.edges.map(e => e.id), ids, `${t}: round trip`);
  }
});

// audit 31: a region id with a space was refused even when the writer writes no %% region: hint for it (two or more
// regions, each with the <state>.r<k> id the reader derives), so the composite and its concurrency were lost
test('audit 31: a composite whose id has a space keeps its regions through write and read; a region that needs a hint and has a space is still refused', () => {
  const t = 'stateDiagram-v2\n  %% id: Order placed\n  state "Active" as A_b {\n    x\n    --\n    y\n  }\n  [*] --> A_b\n';
  const a = read(t); assert.deepEqual(a.report, []);
  const w = write(a.model); assert.doesNotMatch(w, /not written/, w); assert.match(w, /state "Active" as Order_placed \{\n {4}x\n {4}--\n {4}y\n {2}\}/);
  assert.deepEqual(read(w).model, a.model);
  for (const id of ['A b', 'A : b', 'A b c']) {
    const model = { schemaVersion: 2, root: 'sm', nodes: [
      { id, type: 'uml.State', label: 'Active', members: [{ id: id + '.r1', type: 'uml.Region' }, { id: id + '.r2', type: 'uml.Region' }] },
      { id: 'x', type: 'uml.State', label: 'x', parent: id + '.r1' }, { id: 'y', type: 'uml.State', label: 'y', parent: id + '.r2' }],
      edges: [], views: [{ id: 'sm', diagram: 'uml.state-machine', nodeIds: [id, 'x', 'y'] }] };
    const out = write(model), back = read(out).model.nodes;
    assert.doesNotMatch(out, /not written/, out);
    assert.deepEqual(back.find(n => n.id === id).members.map(r => r.id), [id + '.r1', id + '.r2'], out);
    assert.deepEqual(['x', 'y'].map(k => back.find(n => n.id === k).parent), [id + '.r1', id + '.r2']);
    // a label needs the hint, which the reader splits at its first space: that region is refused, the two others still written
    const lab = structuredClone(model); lab.nodes[0].members.push({ id: id + '.r3', type: 'uml.Region', label: 'Pay' });
    lab.nodes.push({ id: 'z', type: 'uml.State', label: 'z', parent: id + '.r3' }); lab.views[0].nodeIds.push('z');
    const o2 = write(lab), b2 = read(o2).model.nodes; assert.match(o2, new RegExp(`not written: ${id}: region ${id}\\.r3, whose id the reader cannot carry`), o2);
    assert.deepEqual(['x', 'y', 'z'].map(k => b2.find(n => n.id === k).parent), [id + '.r1', id + '.r2', undefined], o2);
    // with one region left, it needs the hint too: refused, as before
    const one = structuredClone(model); one.nodes[0].members.pop(); one.nodes = one.nodes.filter(n => n.id !== 'y'); one.views[0].nodeIds.pop();
    assert.match(write(one), new RegExp(`not written: ${id}: region ${id}\\.r1, whose id the reader cannot carry`));
  }
});

// audit 44: a %% kind: hint the scope cannot hold (a history at the top, a second initial or history of one kind) was read
// as that pseudostate, and the writer's text for a view that hides a composite but shows its initial put a second initial
// at the top: both read into models validate() rejects, unreported. The reader reads such a hint as a state and says it;
// the writer writes such a pseudostate as a state and says it
test('a kind its scope cannot hold is read, and written, as a state and said, never an invalid model (audit 44)', () => {
  const errors = m => validate(m).filter(v => v.level === 'error').map(v => v.message);
  const said = r => r.report.map(x => `${x.line} ${x.status}: ${x.message}`);
  const top = read('stateDiagram-v2\n%% kind: shallowHistory\nstate H\n[*] --> a\n');
  assert.deepEqual(said(top), ['3 approximated: %% kind: shallowHistory: H would be a history at the top, and only a state or a region holds one: it is read as a state']);
  assert.deepEqual(top.model.nodes.find(n => n.id === 'H'), { id: 'H', type: 'uml.State', label: 'H' });
  assert.deepEqual(errors(top.model), []);
  const two = read('stateDiagram-v2\n[*] --> a\n%% kind: initial\nstate "●" as b\nb --> a\nstate c {\n  %% kind: deepHistory\n  state h1\n  %% kind: deepHistory\n  state "again" as h2\n  %% kind: shallowHistory\n  state h3\n  [*] --> x\n  %% kind: initial\n  state i\n}\n');
  assert.deepEqual(said(two), ['4 approximated: %% kind: initial: b would be a second initial pseudostate at the top: it is read as a state',
    '10 approximated: %% kind: deepHistory: h2 would be a second deepHistory pseudostate in c: it is read as a state',
    '15 approximated: %% kind: initial: i would be a second initial pseudostate in c: it is read as a state']);
  assert.deepEqual(['b', 'h1', 'h2', 'h3', 'i'].map(id => { const n = two.model.nodes.find(x => x.id === id); return [n.type, n.label ?? n.props.kind]; }),
    [['uml.State', '●'], ['uml.Pseudostate', 'deepHistory'], ['uml.State', 'again'], ['uml.Pseudostate', 'shallowHistory'], ['uml.State', '●']]);
  assert.deepEqual(errors(two.model).filter(e => /^(initial-one|history-one|history-owner)/.test(e)), []);
  // a history whose state body a pseudostate held: read as a state too, then what that body held is its own scope
  const nest = read('stateDiagram-v2\n%% kind: shallowHistory\nstate H {\n  [*] --> x\n  %% kind: initial\n  state i\n}\n');
  assert.deepEqual(nest.report.map(x => x.line), [3, 6]);
  assert.deepEqual(errors(nest.model).filter(e => /^(initial-one|history-one|history-owner)/.test(e)), []);
  // the writer: a view that shows a composite's initial and a history but not the composite puts them at the top
  const m = { schemaVersion: 2, root: 'v', nodes: [
    { id: 'start', type: 'uml.Pseudostate', props: { kind: 'initial' } }, { id: 'a', type: 'uml.State', label: 'A' },
    { id: 'c', type: 'uml.State', label: 'C' }, { id: 'c.start', type: 'uml.Pseudostate', parent: 'c', props: { kind: 'initial' } }, { id: 'c.x', type: 'uml.State', parent: 'c', label: 'X' },
    { id: 'c.h', type: 'uml.Pseudostate', parent: 'c', props: { kind: 'deepHistory' } }],
    edges: [{ id: 't1', type: 'uml.Transition', from: 'start', to: 'a' }, { id: 't2', type: 'uml.Transition', from: 'c.start', to: 'c.x' }, { id: 't3', type: 'uml.Transition', from: 'a', to: 'c' }],
    views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds: ['start', 'a', 'c.start', 'c.x', 'c.h'] }] };
  assert.deepEqual(errors(m), []);
  const text = write(m, 'v'), back = read(text);
  assert.match(text, /%% not written: c\.start: it would be a second initial pseudostate at the top: written as a state\n/);
  assert.match(text, /%% not written: c\.h: it would be a history at the top, and only a state or a region holds one: written as a state\n/);
  assert.doesNotMatch(text, /%% kind:/);
  assert.deepEqual(back.report, []);
  assert.deepEqual(errors(back.model), []);
  assert.deepEqual(['c.start', 'c.h'].map(id => back.model.nodes.find(n => n.id === id)), [{ id: 'c.start', type: 'uml.State', label: '●' }, { id: 'c.h', type: 'uml.State', label: 'H*' }]);
  // hostile: a thousand hints at the top, never thrown, never an invalid model
  const many = read('stateDiagram-v2\n' + Array.from({ length: 1000 }, (_, k) => `%% kind: ${['initial', 'shallowHistory', 'deepHistory'][k % 3]}\nstate s${k}\n`).join(''));
  assert.equal(many.report.length, 999);
  assert.deepEqual(errors(many.model).filter(e => /^(initial-one|history-one|history-owner)/.test(e)), []);
});

test('state "description" as name: a description left open runs over line breaks to its closing quote, as Mermaid\'s string; a state\'s : text does not (audit 49)', () => {
  const r = read('stateDiagram-v2\nstate S0 {\n  state "Waiting for\n     payment" as S1\n}\n[*] --> S1\nS1 --> S0\n');
  assert.deepEqual(r.model.nodes.map(n => [n.id, n.label ?? null, n.parent ?? null]), [['S0', 'S0', null], ['S1', 'Waiting for\n     payment', 'S0'], ['start', null, null]]);
  assert.deepEqual([r.model.edges.map(e => [e.from, e.to]), r.report], [[['start', 'S1'], ['S1', 'S0']], []]);
  assert.deepEqual(read('stateDiagram-v2\nstate "never closed\nS1 --> S2\n').report.map(x => x.line), [2]);
});

test('a %% comment line inside a state "description" over lines is taken out, as Mermaid\'s cleanupComments does before it parses, its quotes not counted, and said (audit 51)', () => {
  const r = read('stateDiagram-v2\n  state "first\n  %% a " quote\n  second" as A\n  A --> B\n');
  assert.deepEqual(r.model.nodes.map(n => [n.id, n.label]), [['A', 'first\n  second'], ['B', 'B']]);
  assert.deepEqual(r.report.map(x => [x.line, x.status, x.message]), [[3, 'approximated', 'a %% line inside a "string" is a comment to Mermaid, which takes it out first: not read']]);
});

test('audit 56: a description with no text is not read and said; a comment with no text is written as a note that reads back the same', () => {
  for (const [text, line, name] of [['stateDiagram-v2\n  a :\n  a --> b', 2, 'a'], ['stateDiagram-v2\n  a :   \n  a --> b', 2, 'a'], ['stateDiagram-v2\n  state X {\n    config:\n    a --> b\n  }', 3, 'config']]) {
    const { model, report } = read(text);
    assert.deepEqual(report, [{ line, status: 'skipped', message: `${name} : has no text: not read` }], text);
    assert.ok(!model.nodes.some(n => n.type === 'uml.Comment' || n.id === 'config'), JSON.stringify(model.nodes));
  }
  // a model's comments with no text, one marked a description: written as notes, said only of the description, and stable
  const m = { schemaVersion: 2, root: 'v', nodes: [{ id: 'a', type: 'uml.State', label: 'a' }, { id: 'n', type: 'uml.Comment', ext: { mermaid: { description: true } } }, { id: 'n2', type: 'uml.Comment' }],
    edges: [{ id: 'l', type: 'uml.CommentLink', from: 'n', to: 'a' }, { id: 'l2', type: 'uml.CommentLink', from: 'n2', to: 'a' }], views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds: ['a', 'n', 'n2'] }] };
  const text = write(m, 'v');
  assert.deepEqual(text.split('\n').filter(l => l.includes('not written')).map(l => l.trim()), ['%% not written: n: a description with no text, so it is written as a note']);
  const back = read(text);
  assert.deepEqual(back.report, []);
  assert.deepEqual(back.model.nodes.filter(n => n.type === 'uml.Comment'), [{ id: 'n', type: 'uml.Comment' }, { id: 'n2', type: 'uml.Comment' }]);
  assert.equal(write(back.model, 'v'), text.replace(/ {2}%% not written.*\n/, ''));
});

test('audit 56: a state\'s, a pseudostate\'s, a region\'s and an internal transition\'s keys Mermaid has no place for are said, never dropped', () => {
  const m = { schemaVersion: 2, root: 'v', nodes: [
    { id: 'a', type: 'uml.State', label: 'A', opensView: 'w', what: 'a note', change: 'added', sublabel: 's', stereotype: 'x',
      members: [{ id: 'a.r1', type: 'uml.Region', label: 'R', what: 'r' }, { id: 'a.t1', type: 'uml.InternalTransition', props: { trigger: 'go' }, change: 'removed' }] },
    { id: 'b', type: 'uml.State', label: 'B', parent: 'a.r1' }, { id: 'f', type: 'uml.Pseudostate', props: { kind: 'fork' }, opensView: 'w' },
    { id: 'start', type: 'uml.Pseudostate', props: { kind: 'initial' }, what: 'the start' }],
  edges: [{ id: 'start-a', type: 'uml.Transition', from: 'start', to: 'a' }, { id: 'a-f', type: 'uml.Transition', from: 'a', to: 'f' }],
  views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds: ['a', 'b', 'f', 'start'] }, { id: 'w', diagram: 'uml.state-machine', nodeIds: ['b'] }] };
  const said = write(m, 'v').split('\n').filter(l => l.includes('not written')).map(l => l.trim()).sort();
  assert.deepEqual(said, ['a.r1: what', 'a.t1: change', 'a: change', 'a: opensView', 'a: stereotype', 'a: sublabel', 'a: what', 'f: opensView', 'start: what'].map(x => `%% not written: ${x}`));
  // the Bookshop atlas's order-life view says the link it cannot carry from Placed to the snapshot view
  const atlas = json('../examples/bookshop-atlas.json'), linked = atlas.nodes.filter(n => n.opensView != null && atlas.views.find(v => v.id === 'order-life').nodeIds.includes(n.id));
  assert.ok(linked.length > 0);
  const text = write(atlas, 'order-life');
  for (const n of linked) assert.match(text, new RegExp(`%% not written: ${n.id}: opensView\\n`), text);
});

test('audit 75: of two final states (or initials) one scope could write as [*], the same one is picked on every write -> read cycle, so the text settles', () => {
  const S = (id, x = {}) => ({ id, type: 'uml.State', label: id.toUpperCase(), ...x }), F = (id, x = {}) => ({ id, type: 'uml.FinalState', ...x });
  const I = (id, x = {}) => ({ id, type: 'uml.Pseudostate', props: { kind: 'initial' }, ...x }), T = (id, from, to) => ({ id, type: 'uml.Transition', from, to });
  const machine = (nodes, edges) => ({ schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds: nodes.map(n => n.id) }] });
  const cases = [
    // the report's: end and failed at the top, end listed last
    machine([S('a'), S('b'), S('c'), I('start'), F('end'), F('failed')], [T('t0', 'start', 'a'), T('t1', 'a', 'b'), T('t2', 'b', 'end'), T('t3', 'a', 'c'), T('t4', 'c', 'failed')]),
    // no final has the reader's id: the lowest id wins, whichever order they come in
    machine([S('a'), S('b'), I('i'), F('zed'), F('ok')], [T('t0', 'i', 'a'), T('t1', 'a', 'b'), T('t2', 'a', 'zed'), T('t3', 'b', 'ok')]),
    // in a composite state, the reader's id p.end listed between two others
    machine([S('p'), S('x', { parent: 'p' }), S('y', { parent: 'p' }), I('p1', { parent: 'p' }), F('q', { parent: 'p' }), F('p.end', { parent: 'p' }), F('k', { parent: 'p' })],
      [T('t1', 'p1', 'x'), T('t2', 'x', 'q'), T('t3', 'y', 'p.end'), T('t4', 'y', 'k'), T('t5', 'x', 'y')]),
    // two initials in one scope (one is written as a state and said, so only the [*] choice is checked)
    machine([S('p'), S('x', { parent: 'p' }), S('y', { parent: 'p' }), I('p2', { parent: 'p' }), I('p1', { parent: 'p' })], [T('t0', 'p2', 'x'), T('t1', 'p1', 'y')]),
  ];
  for (const m of cases) {
    const first = write(m), r = read(first), again = write(r.model);
    if (m.nodes.length === 5 && m.nodes[3].id === 'p2') { assert.match(first, /%% start-id: p1\n.*\n\s*\[\*\] --> y/); continue; }
    assert.equal(again, first, `${first}\n---\n${again}`);
    assert.equal(write(read(again).model), first);
    // and the reversed node order writes the same [*] choice
    const back = write({ ...m, nodes: [...m.nodes].reverse() });
    assert.deepEqual(back.split('\n').filter(l => l.includes('[*]')).sort(), first.split('\n').filter(l => l.includes('[*]')).sort());
  }
});

// audit 78: a node written as [*] (an initial pseudostate, a final state) never went through writeNode, so its ext went with no
// word; nor was a note's line checked beyond its ends, so its label, props and ext went too. Each is named now, and a field
// the text does carry still reads back
test('audit 78: what a [*] node or a note\'s line carries that Mermaid has no place for is named in a "%% not written" line, never dropped silently', () => {
  const ex = json('fixtures/state-not-written.json'), vid = 'order-life';
  const get = (m, id) => m.nodes.find(n => n.id === id) || m.edges.find(e => e.id === id);
  const lost = t => t.split('\n').filter(l => l.trim().startsWith('%% not written: ')).map(l => l.trim().slice(16));
  const base = lost(write(ex, vid));
  const fresh = m => lost(write(m, vid)).filter(l => !base.includes(l));
  const cases = [['created', { ext: { tool: { a: 1 } } }, ['created: ext']], ['delivered', { ext: { tool: { a: 1 } } }, ['delivered: ext']],
    ['created', { ext: { mermaid: { label: 'x' } } }, ['created: ext']], ['delivered', { sublabel: 's' }, ['delivered: sublabel']],
    ['hold-note-link', { label: 'see this' }, ['hold-note-link: label']], ['hold-note-link', { props: { k: 1 } }, ['hold-note-link: props']],
    ['hold-note-link', { ext: { tool: 1 } }, ['hold-note-link: ext']], ['hold-note-link', { style: { color: 'red' }, parent: 'x' }, ['hold-note-link: style', 'hold-note-link: parent']]];
  for (const [id, more, want] of cases) { const m = structuredClone(ex); Object.assign(get(m, id), more);
    assert.deepEqual(fresh(m), want, `${id} ${JSON.stringify(more)}`); }
  // all at once, beside a state's ext (said before), and the text still reads back to the same states, lines and note
  const m = structuredClone(ex); cases.forEach(([id, more]) => Object.assign(get(m, id), structuredClone(more))); get(m, 'placed').ext = { tool: 1 };
  const t = write(m, vid), r = read(t);
  assert.deepEqual(lost(t).filter(l => !base.includes(l)).sort(), [...new Set([...cases.flatMap(c => c[2]), 'placed: ext'])].sort());
  assert.ok(get(r.model, 'created') && get(r.model, 'delivered') && get(r.model, 'hold-note-link'), 'read back');
  // the plain fixture says nothing of them: its [*] and its note's line carry nothing more
  assert.deepEqual(base.filter(l => /^(created|delivered|hold-note-link):/.test(l)), []);
});

// audit 79 finding 7: a transition whose label is kept as written (it does not read as trigger [guard] / effect) skipped the loop
// that names its other properties, and an internal transition's props were never looked at past trigger, guard and effect: a
// stereotype (the page's Stereotypes field) went with no word. Each is named now, as on any other transition
test('audit 79: a kept-as-written transition label and an internal transition name the properties they do not write in a "%% not written" line', () => {
  const lost = t => t.split('\n').filter(l => l.trim().startsWith('%% not written: ')).map(l => l.trim().slice(16));
  const src = 'stateDiagram-v2\n  A : ev / act\n  A --> B : refund (pending\n  B --> C : pay\n  C --> D : x [y\n  D : go [ok] / run\n';
  const base = read(src).model;
  assert.deepEqual(lost(write(base)), [], 'nothing more, nothing said');
  const get = (m, id) => m.edges.find(e => e.id === id) || m.nodes.flatMap(n => n.members || []).find(x => x.id === id);
  for (const [id, more] of [['A-B', { stereotypes: ['audited'] }], ['C-D', { stereotypes: ['a'], weight: 2 }], ['B-C', { stereotypes: ['audited'] }], ['A.t1', { stereotypes: ['audited'] }], ['D.t1', { note: 'n' }]]) {
    const m = structuredClone(base), x = get(m, id); assert.ok(x, id); x.props = { ...x.props, ...more };
    const t = write(m);
    assert.deepEqual(lost(t), Object.keys(more).map(k => `${id}: property ${k}`), `${id} ${JSON.stringify(more)}`);
    // the label itself is still written, and reads back to the same trigger
    assert.deepEqual(get(read(t).model, id).props.trigger, x.props.trigger, id); }
});

// audit 81 finding 8: validate() of a state machine with thousands of regions in one composite state was quadratic: ownersOn
// (src/uml/owners.js) filtered and searched the state's members for every region, and the state view's words (src/uml/state.js)
// searched them again for each region's place (2,000 regions 0.24 s, 8,000 2.2 s). Timed by growth against a quarter, the
// quarter's best of two; regions holding a transition each, and unnamed regions holding a lone state each
test('audit 81: validate() of a composite state of 8,000 regions grows near linearly: a quarter-size machine against the full one (timed)', () => {
  const texts = [n => 'stateDiagram-v2\nstate P {\n' + Array.from({ length: n }, (_, i) => `a${i} --> b${i}\n--`).join('\n') + '\n}',
    n => 'stateDiagram-v2\nstate P {\n' + Array.from({ length: n }, (_, i) => `s${i}`).join('\n--\n') + '\n}'];
  for (const [k, text] of texts.entries()) {
    const time = n => { const m = read(text(n)).model, t = performance.now(), out = validate(m); return [performance.now() - t, out, m]; };
    time(500);
    const q = Math.min(time(2000)[0], time(2000)[0]), [ms, , m] = time(8000); // quadratic was about 9x to 16x a quarter, here about 4x
    assert.ok(ms < 200 || ms / Math.max(q, 1) < 8, `machine ${k}: ${Math.round(ms)} ms, a quarter ${Math.round(q)} ms`);
    assert.ok(m.nodes.find(x => x.id === 'P').members.filter(x => x.type === 'uml.Region').length >= 8000, `machine ${k}: the regions read`);
  }
});

test('audit 82 [24]: reopened composite states and reverse-grafted deep trees enforce the 64-level nesting cap without silently losing parents', () => {
  const depthOf = (m, id) => {
    const byId = new Map(m.nodes.map(n => [n.id, n]));
    let d = 0;
    for (let p = byId.get(id)?.parent; p && d < 300; p = byId.get(p)?.parent) d++;
    return d;
  };
  const maxDepth = m => Math.max(...m.nodes.map(n => depthOf(m, n.id)));

  // 1) reopen at depth 63: s64 must trigger cap so s65 and inside stay <= 64 deep and nested under s63
  const reopen64 = [
    'stateDiagram-v2',
    ...Array.from({ length: 64 }, (_, i) => `state s${i} {`),
    '  anchor',
    ...Array.from({ length: 64 }, () => '}'),
    'state s63 {',
    '  state s64 {',
    '    state s65 {',
    '      inside',
    '    }',
    '  }',
    '}',
  ].join('\n');
  const r1 = read(reopen64);
  assert.ok(r1.report.some(x => x.message.includes('over 64 deep')), 'deep reopen must report nesting cap');
  assert.ok(maxDepth(r1.model) <= 64, `reopen depth was ${maxDepth(r1.model)}`);
  const inside1 = r1.model.nodes.find(n => n.id === 'inside');
  assert.equal(inside1?.parent, 's63');
  assert.deepEqual(validate(r1.model).filter(p => p.level === 'error'), []);

  // 2) reopen past MT_WALK (256) where under() previously returned true and orphaned the child at top level
  const deep260 = [
    'stateDiagram-v2',
    ...Array.from({ length: 260 }, (_, i) => `state d${i} {`),
    ...Array.from({ length: 260 }, () => '}'),
    'state d259 {',
    '  deepLeaf',
    '}',
  ].join('\n');
  const r2 = read(deep260);
  assert.ok(r2.report.some(x => x.message.includes('over 64 deep')));
  assert.ok(maxDepth(r2.model) <= 64, `260-deep reopen depth was ${maxDepth(r2.model)}`);
  const leaf2 = r2.model.nodes.find(n => n.id === 'deepLeaf');
  assert.equal(leaf2?.parent, 'd63', 'deepLeaf stays in depth-64 state d63, never orphaned to top');
  assert.deepEqual(validate(r2.model).filter(p => p.level === 'error'), []);

  // 3) reverse-grafting: shallow composite opened first, then placed inside depth 64
  const reverseGraft = [
    'stateDiagram-v2',
    'state rgA {',
    '  rgX --> rgB',
    '  state rgB {',
    '    [*] --> rgY',
    '  }',
    '}',
    ...Array.from({ length: 64 }, (_, i) => `state g${i} {`),
    '  anchor --> rgA',
    ...Array.from({ length: 64 }, () => '}'),
  ].join('\n');
  const r3 = read(reverseGraft);
  assert.ok(r3.report.some(x => x.message.includes('over 64 deep')), 'reverse-graft past 64 must report cap');
  assert.ok(maxDepth(r3.model) <= 64, `reverse-graft depth was ${maxDepth(r3.model)}`);
  assert.equal(r3.model.nodes.find(n => n.id === 'rgB')?.parent, 'g63');
  assert.equal(r3.model.nodes.find(n => n.id === 'rgY')?.parent, 'g63');
  assert.deepEqual(validate(r3.model).filter(p => p.level === 'error'), []);

  // 4) reverse-grafting with multiple [*] / [*] end states deduplicates pseudo-states inside capped g63
  const multiStar = [
    'stateDiagram-v2',
    'state mA {',
    '  [*] --> mX',
    '  mX --> [*]',
    '  state mB {',
    '    [*] --> mY',
    '    mY --> [*]',
    '  }',
    '}',
    ...Array.from({ length: 64 }, (_, i) => `state h${i} {`),
    '  [*] --> mA',
    ...Array.from({ length: 64 }, () => '}'),
  ].join('\n');
  const r4 = read(multiStar);
  assert.ok(r4.report.some(x => x.message.includes('over 64 deep')));
  assert.ok(maxDepth(r4.model) <= 64);
  const in63 = r4.model.nodes.filter(n => n.parent === 'h63');
  assert.equal(in63.filter(n => n.type === 'uml.Pseudostate' && n.props?.kind === 'initial').length, 1);
  assert.equal(in63.filter(n => n.type === 'uml.FinalState').length, 1);
  assert.deepEqual(validate(r4.model).filter(p => p.level === 'error' && p.rule !== 'initial-out'), []);
});

test('audit 82 [25]: writeMermaidState warns on empty, whitespace, padded, or non-string view.id without writing broken %% id:', () => {
  for (const id of ['', '   ', ' pad ', 42, undefined]) {
    const out = write({ schemaVersion: 2, nodes: [{ id: 'S', type: 'uml.State', label: 'S' }], edges: [], views: [{ ...(id !== undefined ? { id } : {}), diagram: 'uml.state-machine', nodeIds: ['S'] }] });
    assert.doesNotMatch(out, /^%% id:/m, `bad view.id ${JSON.stringify(id)} must not emit %% id:`);
    assert.match(out, /%% not written: .*the view's id/, `bad view.id ${JSON.stringify(id)} must warn`);
  }
});

test('audit 83 [23, 24]: writeMermaidState reports skipped edges with missing or duplicate ids and refuses ids holding ->', () => {
  const nodes = [{ id: 'A', type: 'uml.State', label: 'A' }, { id: 'B', type: 'uml.State', label: 'B' }, { id: 'X', type: 'uml.State', label: 'X' }, { id: 'Y', type: 'uml.State', label: 'Y' }];
  // 1) omitted view.edges: multiple id-less edges each emit %% not written:
  const idLess = write({
    schemaVersion: 2, root: 'v',
    views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds: ['A', 'B'] }],
    nodes: nodes.slice(0, 2),
    edges: [
      { type: 'other.Edge', from: 'A', to: 'B' },
      { type: 'uml.Transition', from: 'A', to: 'B', props: { trigger: 'second_idless' } },
    ],
  });
  assert.doesNotMatch(idLess, /second_idless/);
  assert.deepEqual(idLess.split('\n').filter(l => l.includes('not written')).map(l => l.trim()), [
    '%% not written: undefined (other.Edge)',
    '%% not written: undefined (uml.Transition)',
  ]);

  // 2) omitted view.edges: duplicate string ids after off-view or skipped edges emit %% not written:
  const dupAfterOffView = write({
    schemaVersion: 2, root: 'v',
    views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds: ['A', 'B'] }],
    nodes,
    edges: [
      { id: 'dup', type: 'uml.Transition', from: 'X', to: 'Y', props: { trigger: 'off' } },
      { id: 'dup', type: 'uml.Transition', from: 'A', to: 'B', props: { trigger: 'on' } },
    ],
  });
  assert.doesNotMatch(dupAfterOffView, /\bon\b/);
  assert.deepEqual(dupAfterOffView.split('\n').filter(l => l.includes('not written')).map(l => l.trim()), [
    '%% not written: dup (uml.Transition)',
  ]);

  const dupAfterOther = write({
    schemaVersion: 2, root: 'v',
    views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds: ['A', 'B'] }],
    nodes: nodes.slice(0, 2),
    edges: [
      { id: 'dup', type: 'other.Edge', from: 'A', to: 'B' },
      { id: 'dup', type: 'uml.Transition', from: 'A', to: 'B', props: { trigger: 'dup_trans' } },
    ],
  });
  assert.doesNotMatch(dupAfterOther, /dup_trans/);
  assert.deepEqual(dupAfterOther.split('\n').filter(l => l.includes('not written')).map(l => l.trim()), [
    '%% not written: dup (other.Edge)',
    '%% not written: dup (uml.Transition)',
  ]);

  // 3) array view.edges: two inline id-less edges both emit %% not written:, while ['go', 'go'] writes once
  const inlineIdLess = write({
    schemaVersion: 2, root: 'v',
    views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds: ['A', 'B'], edges: [{ type: 'other.Edge', from: 'A', to: 'B' }, { type: 'uml.Transition', from: 'A', to: 'B' }] }],
    nodes: nodes.slice(0, 2),
    edges: [],
  });
  assert.deepEqual(inlineIdLess.split('\n').filter(l => l.includes('not written')).map(l => l.trim()), [
    '%% not written: undefined (other.Edge)',
    '%% not written: undefined (uml.Transition)',
  ]);

  // 4) view.id / node.id / edge.id containing "->" is refused on write so read(write(m)) has empty report
  const arrowView = write({ schemaVersion: 2, nodes: nodes.slice(0, 2), edges: [{ id: 'e->1', type: 'uml.Transition', from: 'A', to: 'B' }], views: [{ id: 'v->1', diagram: 'uml.state-machine', nodeIds: ['A', 'B'] }] });
  assert.doesNotMatch(arrowView, /^%% id: v->1/m);
  assert.doesNotMatch(arrowView, /%% id: e->1/);
  assert.match(arrowView, /%% not written: v->1: the view's id/);
  assert.match(arrowView, /%% not written: e->1 \(uml\.Transition\)/);
  assert.deepEqual(read(arrowView).report, []);
});

test('audit 85 [25]: readMermaidState handles standalone CR and mixed CR/CRLF/LF line endings', () => {
  const lf = '---\ntitle: State CR\n---\nstateDiagram-v2\n  state "One\n  two" as A\n  A --> B : go';
  const base = read(lf);
  for (const input of [lf.replaceAll('\n', '\r'), '---\r\ntitle: State CR\r---\rstateDiagram-v2\r\n  state "One\r  two" as A\r\n  A --> B : go\r']) {
    const got = read(input);
    assert.deepEqual(got.model, base.model);
    assert.deepEqual(got.report, base.report);
  }
});

test('audit 86 [15]: writeMermaidState survives Proxy models, prototype getters, and unprobed Proxy traps', () => {
  const proxyBomb = new Proxy({}, { get() { throw new Error('proxy boom'); } });
  class BadNode { get id() { throw new Error('node id boom'); } }
  class BadView { constructor(d) { this._d = d; } get diagram() { return this._d; } get id() { throw new Error('view id boom'); } }
  const idProxy = new Proxy({}, { get(t, k) { if (k === 'id') throw new Error('id proxy boom'); return t[k]; } });
  let reads = 0;
  const secondReadProxy = new Proxy({ id: 'A', type: 'uml.State', label: 'A' }, {
    get(t, k) { if (k === 'label' && ++reads > 1) throw new Error('second read boom'); return t[k]; },
  });

  assert.equal(typeof write(proxyBomb), 'string');
  assert.equal(typeof write({ schemaVersion: 2, nodes: [new BadNode()], edges: [], views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds: [] }] }), 'string');
  assert.equal(typeof write({ schemaVersion: 2, nodes: [], edges: [], views: [new BadView('uml.state-machine')] }), 'string');

  for (const hostile of [new BadNode(), idProxy]) {
    const out = write({ schemaVersion: 2, nodes: [{ id: 'OK', type: 'uml.State', label: 'OK' }, hostile], edges: [], views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds: ['OK'] }] });
    assert.match(out, /\bOK\b/);
  }
  const caught = write({ schemaVersion: 2, nodes: [secondReadProxy], edges: [], views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds: ['A'] }] });
  assert.match(caught, /^%% not written: the model \(second read boom\)/);
});

test('audit 86 [18]: writeMermaidState flattens states nested over 64 deep and parent cycles identically regardless of node order', () => {
  const mkChain = (orderFn, viewIdsFn = orderFn) => {
    const nodes = Array.from({ length: 70 }, (_, i) => ({
      id: 's' + i,
      type: 'uml.State',
      label: 's' + i,
      ...(i ? { parent: 's' + (i - 1) } : {}),
    }));
    const ordered = orderFn(nodes);
    return {
      schemaVersion: 2,
      root: 'v',
      nodes: ordered,
      edges: [],
      views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds: viewIdsFn(nodes).map(n => n.id) }],
    };
  };
  const warns = txt => txt.split('\n').filter(l => l.includes('%% not written:')).map(l => l.trim()).sort();

  const fwd = mkChain(xs => [...xs]);
  const rev = mkChain(xs => [...xs].reverse());
  const revViewOnly = mkChain(xs => [...xs], xs => [...xs].reverse());
  const mixed = mkChain(xs => [
    ...xs.slice(0, 65),
    xs[66], xs[65], xs[67], xs[69], xs[68],
  ]);

  const baseTxt = write(fwd), baseBack = read(baseTxt);
  assert.deepEqual(validate(fwd).filter(p => p.level === 'error'), []);
  assert.deepEqual(baseBack.report, []);
  assert.equal(warns(baseTxt).length, 5);
  for (let i = 65; i <= 69; i++) {
    assert.equal(baseBack.model.nodes.find(n => n.id === 's' + i).parent, undefined, `s${i} flattened to top`);
  }
  assert.equal(baseBack.model.nodes.find(n => n.id === 's64').parent, 's63');

  for (const m of [rev, revViewOnly, mixed]) {
    assert.deepEqual(validate(m).filter(p => p.level === 'error'), []);
    const txt = write(m), back = read(txt);
    assert.deepEqual(warns(txt), warns(baseTxt));
    assert.deepEqual(back.report, []);
    assert.deepEqual(canon(back.model), canon(baseBack.model));
  }

  // Deep initial pseudostate inside s65 (with top-level start already present)
  const mkDeepStart = revOrder => {
    const nodes = [
      { id: 'start', type: 'uml.Pseudostate', props: { kind: 'initial' } },
      ...Array.from({ length: 67 }, (_, i) => ({
        id: 's' + i, type: 'uml.State', label: 's' + i, ...(i ? { parent: 's' + (i - 1) } : {}),
      })),
      { id: 's65.start', type: 'uml.Pseudostate', parent: 's65', props: { kind: 'initial' } },
    ];
    if (revOrder) nodes.reverse();
    return {
      schemaVersion: 2,
      root: 'v',
      nodes,
      edges: [
        { id: 't0', type: 'uml.Transition', from: 'start', to: 's0' },
        { id: 't1', type: 'uml.Transition', from: 's65.start', to: 's66' },
      ],
      views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds: nodes.map(n => n.id) }],
    };
  };
  const dsFwdTxt = write(mkDeepStart(false)), dsRevTxt = write(mkDeepStart(true));
  assert.deepEqual(warns(dsRevTxt), warns(dsFwdTxt));
  assert.match(dsFwdTxt, /%% not written: s65\.start: parent s65:/);
  assert.match(dsRevTxt, /%% not written: s65\.start: parent s65:/);
  assert.deepEqual(canon(read(dsRevTxt).model), canon(read(dsFwdTxt).model));

  // Deep regions inside s64 and s65
  const mkDeepRegions = revOrder => {
    const nodes = Array.from({ length: 67 }, (_, i) => ({
      id: 's' + i,
      type: 'uml.State',
      label: 's' + i,
      ...(i === 64 || i === 65 ? { members: [{ id: `s${i}.r1`, type: 'uml.Region' }] } : {}),
      ...(i === 65 ? { parent: 's64.r1' } : i === 66 ? { parent: 's65.r1' } : i ? { parent: 's' + (i - 1) } : {}),
    }));
    if (revOrder) nodes.reverse();
    return {
      schemaVersion: 2,
      root: 'v',
      nodes,
      edges: [],
      views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds: nodes.map(n => n.id) }],
    };
  };
  const drFwdTxt = write(mkDeepRegions(false)), drRevTxt = write(mkDeepRegions(true));
  assert.deepEqual(warns(drRevTxt), warns(drFwdTxt));
  assert.equal(warns(drFwdTxt).length, 2);
  assert.deepEqual(canon(read(drRevTxt).model), canon(read(drFwdTxt).model));

  // Parent cycle with descendants (a <-> b, e -> a, d -> e)
  const mkCycle = order => {
    const byName = {
      a: { id: 'a', type: 'uml.State', label: 'a', parent: 'b' },
      b: { id: 'b', type: 'uml.State', label: 'b', parent: 'a' },
      e: { id: 'e', type: 'uml.State', label: 'e', parent: 'a' },
      d: { id: 'd', type: 'uml.State', label: 'd', parent: 'e' },
    };
    const nodes = order.map(k => byName[k]);
    return {
      schemaVersion: 2, root: 'v', nodes, edges: [],
      views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds: [...order] }],
    };
  };
  const cycBaseTxt = write(mkCycle(['a', 'b', 'e', 'd'])), cycBaseBack = read(cycBaseTxt);
  assert.equal(warns(cycBaseTxt).length, 4);
  assert.deepEqual(cycBaseBack.report, []);
  for (const id of ['a', 'b', 'e', 'd']) assert.equal(cycBaseBack.model.nodes.find(n => n.id === id).parent, undefined);
  for (const ord of [['d', 'e', 'b', 'a'], ['e', 'b', 'd', 'a']]) {
    const txt = write(mkCycle(ord)), back = read(txt);
    assert.deepEqual(warns(txt), warns(cycBaseTxt));
    assert.deepEqual(back.report, []);
    assert.deepEqual(canon(back.model), canon(cycBaseBack.model));
  }
});

test('audit 87 [18]: writeMermaidState handles stealth activity props and second-read scalar values without discarding valid siblings', () => {
  const stealth = (base, key, valFn) => new Proxy(base, {
    ownKeys: () => Object.keys(base),
    getOwnPropertyDescriptor: (t, k) => Reflect.getOwnPropertyDescriptor(t, k),
    get: (t, k) => (k === key ? valFn() : Reflect.get(t, k)),
  });
  const secondRead = (base, key, valFn) => {
    let reads = 0;
    return new Proxy(base, {
      get(t, k) {
        if (k === key && ++reads > 1) return valFn();
        return Reflect.get(t, k);
      },
    });
  };

  for (const [vn, vf] of [
    ['toString1', () => ({ toString: 1 })],
    ['sym', () => Symbol('t-sym')],
    ['throwProxy', () => new Proxy({}, { get() { throw new Error('t-proxy'); } })],
  ]) {
    for (const act of ['entry', 'exit', 'do']) {
      const mStealth = {
        schemaVersion: 2,
        nodes: [
          { id: 'OK', type: 'uml.State', label: 'OK' },
          { id: 'Bad', type: 'uml.State', label: 'Bad', props: stealth({}, act, vf) },
        ],
        edges: [],
        views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds: ['OK', 'Bad'] }],
      };
      const out = write(mStealth);
      assert.match(out, /\bOK\b/, `${vn} ${act}`);
      assert.doesNotMatch(out, /%% not written: the model/, `${vn} ${act}:\n${out}`);
    }
  }

  for (const [vn, vf] of [
    ['toString1', () => ({ toString: 1 })],
    ['sym', () => Symbol('sr-sym')],
    ['nullProto', () => Object.create(null)],
  ]) {
    const mSecond = {
      schemaVersion: 2,
      nodes: [
        { id: 'OK', type: 'uml.State', label: 'OK' },
        secondRead({ id: 'Bad', type: 'uml.State', label: 'Bad', parent: 'missing', members: [secondRead({ id: 'Bad.r1', type: 'uml.Region' }, 'id', vf)] }, 'parent', vf),
        secondRead({ id: 'BadLab', type: 'uml.State', label: 'BadLab' }, 'label', vf),
        secondRead({ id: 'C1', type: 'uml.Comment', label: 'note line', ext: { mermaid: { description: true } } }, 'label', vf),
      ],
      edges: [{ id: 'cl1', type: 'uml.CommentLink', from: 'C1', to: 'OK' }],
      views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds: ['OK', 'Bad', 'BadLab', 'C1'] }],
    };
    const out2 = write(mSecond);
    assert.match(out2, /\bOK\b/, `${vn} secondRead`);
    assert.doesNotMatch(out2, /%% not written: the model/, `${vn} secondRead:\n${out2}`);
  }
});

test('audit 88 [21]: readMermaidState preserves trailing whitespace before newline in multiline state descriptions', () => {
  const input = [
    'stateDiagram-v2',
    '  state "line 1  ',
    '    line 2" as S1',
    '  state "tab\t',
    '    next" as S2',
  ].join('\n');
  const back = read(input);
  assert.deepEqual(back.report, []);
  assert.equal(back.model.nodes.find(n => n.id === 'S1').label, 'line 1  \n    line 2');
  assert.equal(back.model.nodes.find(n => n.id === 'S2').label, 'tab\t\n    next');
});

test('audit 89 [18]: writeMermaidState writes no [object Object]: a state, region, note or pseudostate label that is not text is said', () => {
  const o = { a: 1 };
  const m = { schemaVersion: 2, nodes: [
    { id: 'S1', type: 'uml.State', label: o, members: [{ id: 'r1', type: 'uml.Region', label: o }, { id: 'r2', type: 'uml.Region', label: 'two' }] },
    { id: 'S3', type: 'uml.State', label: 'S3', parent: 'r1' },
    { id: 'S4', type: 'uml.State', label: 'S4', parent: 'r2' },
    { id: 'S2', type: 'uml.State', label: ['a'] },
    { id: 'S5', type: 'uml.State', label: 5 },
    { id: 'F1', type: 'uml.FinalState', label: o },
    { id: 'J1', type: 'uml.Pseudostate', label: o, props: { kind: 'junction' } },
    { id: 'H1', type: 'uml.Pseudostate', label: o, props: { kind: 'shallowHistory' } },
    { id: 'K', type: 'uml.Comment', label: o }],
    edges: [{ id: 'l1', type: 'uml.CommentLink', from: 'K', to: 'S2' }, { id: 't1', type: 'uml.Transition', from: 'S2', to: 'F1' }],
    views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds: ['S1', 'S3', 'S4', 'S2', 'S5', 'F1', 'J1', 'H1', 'K'] }] };
  const out = write(m);
  assert.doesNotMatch(out, /object Object|"a"\]? as/, out);
  for (const line of ['S1: label {"a":1}, which is not text, read as its name', 'r1: label {"a":1}, which is not text',
    'S2: label ["a"], which is not text, read as its name', 'K: label {"a":1}, which is not text', 'F1: label {"a":1}, which is not text, read as none',
    'J1: label {"a":1}, which is not text, read as none', 'H1: label {"a":1}, which is not text']) assert.ok(out.includes(`%% not written: ${line}\n`), `${line}\n${out}`);
  assert.match(out, /^ {4}%% region: r1$/m, out);
  assert.match(out, /^ {2}state "5" as S5$/m, out);
  const back = read(out);
  assert.deepEqual(back.report, []);
  assert.ok(!JSON.stringify(back.model).includes('object Object'));
});

test('audit 90 [20]: writeMermaidState quotes non-text objects with jsonText across activity, region, and parent %% not written: diagnostics', () => {
  const o = { a: 1 };
  const m = { schemaVersion: 2, nodes: [
    { id: 'S1', type: 'uml.State', label: 'S1', members: [{ id: o, type: 'uml.Region', label: 'r' }], props: { entry: o, exit: ['x'], do: 42 } },
    { id: 'S2', type: 'uml.State', label: 'S2', parent: o, props: { entry: ' padded' } }],
    edges: [{ id: 't1', type: 'uml.Transition', from: 'S1', to: 'S2' }],
    views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds: ['S1', 'S2'] }] };
  const out = write(m, 'v');
  assert.doesNotMatch(out, /\[object Object\]/, out);
  for (const line of [
    'S1: region {"a":1}, whose id the reader cannot carry',
    'S2: parent {"a":1}, not a state in the view: written at the top',
    'S1: entry {"a":1}',
    'S1: exit ["x"]',
    'S1: do 42',
    'S2: entry  padded',
  ]) assert.ok(out.includes(`%% not written: ${line}\n`), `${line}\n${out}`);
  assert.equal(write({ views: [{ id: 'v', diagram: o }] }, 'v'), '%% not written: view v, a {"a":1} view, not a uml.state-machine one\n');
  const back = read(out);
  assert.deepEqual(back.report, []);
  assert.ok(!JSON.stringify(back.model).includes('object Object'));
});
