// The Mermaid sequenceDiagram reader and writer (notes/stage-3.md §8, 3.6): read(write(model)) equals the model on the
// subset, ids included, for example 11 and 500 generated models; the file with every construct on Mermaid's sequence page
// gives the pinned report (risks.md R1, R4); same source, same ids (R3); a size limit, and malformed input reported,
// never thrown (R2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readMermaidSequence as read, writeMermaidSequence as write } from '../src/readers/mermaid-sequence.js';
import { validate } from '../lib/umlimator-all.js';

const json = p => JSON.parse(readFileSync(new URL(p, import.meta.url)));
const every = readFileSync(new URL('import/sequence.mmd', import.meta.url), 'utf8');

// the model as one sequence view shows it, which is what Mermaid's text carries: its lifelines, and of the view its id,
// title, lifelines, occurrences and fragments (not its layout, nor a parent)
function project(m, viewId) {
  const v = m.views.find(x => x.id === viewId), ids = new Set(v.nodeIds), title = v.title ?? m.title;
  return { schemaVersion: 2, ...(title ? { title } : {}), root: v.id, nodes: m.nodes.filter(n => ids.has(n.id)), edges: [],
    views: [{ id: v.id, diagram: 'uml.sequence', ...(title ? { title } : {}), nodeIds: v.nodeIds, edges: v.edges, ...(v.fragments?.length ? { fragments: v.fragments } : {}) }] };
}
// order is meaning for lifelines and occurrences (model.md §1 rule 8), not for the model's nodes or the view's fragments
const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const canon = m => ({ ...m, nodes: [...m.nodes].sort(byId), views: m.views.map(v => (v.fragments ? { ...v, fragments: [...v.fragments].sort(byId) } : v)) });

test('read(write(model)) is example 11, ids included, and nothing is reported', () => {
  const m = json('../examples/checkout-sequence.json'), text = write(m), back = read(text);
  assert.deepEqual(back.report, [], text);
  assert.deepEqual(canon(back.model), canon(project(m, 'checkout-sequence')), text);
  // the writer's text is Mermaid's: the main bars by + and -, the use as a note, the created lifeline where it is created
  assert.match(text, /lifeline-api->>\+lifeline-payments: charge\(total\)\n/);
  assert.match(text, /lifeline-payments-->>-lifeline-api: declined\n/);
  assert.match(text, / {4}%% use: f3\n {4}Note over lifeline-api,receipt: ref Send receipt email\n/);
  assert.match(text, / {4}%% represents: Receipt\n {4}create participant receipt as receipt : Receipt\n/);
});

// a seeded generator of models in the subset (proposal.md §8.2)
function rng(seed) { return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const OPS = ['alt', 'opt', 'loop', 'par', 'break'];
function generate(seed) {
  const r = rng(seed), pick = a => a[Math.floor(r() * a.length)], maybe = (p, x) => (r() < p ? x : undefined), used = new Set();
  const take = (base, other) => { const id = base && !used.has(base) && r() < 0.8 ? base : other; used.add(id); return id; };
  const clean = o => Object.fromEntries(Object.entries(o).filter(([, x]) => x !== undefined));
  const NAMES = ['api', 'payments', 'Two words!', 'end', 'x-ray', 'card-payment', 'Ünit', 'loop', 'a_b', 'alt-1', 'shop.web', 'L_end', 'Note'];
  const lifeline = k => {
    const id = take(pick(NAMES), `L${k}`), props = clean({ represents: maybe(0.4, pick(['ShopApi', 'pkg::Type', 'A : B', ' T '])), stereotypes: maybe(0.2, ['actor']) });
    return clean({ id, type: 'uml.Lifeline', label: pick([id, id, 'Label with spaces', 'colon: inside', 'Quotes "and" <angles>', 'two\nlines', 'semi;colon #1', ' padded ', ' ']), props: Object.keys(props).length ? props : undefined });
  };
  const upfront = Array.from({ length: 1 + Math.floor(r() * 5) }, (_, k) => lifeline(k)), pool = Array.from({ length: Math.floor(r() * 3) }, (_, k) => lifeline(10 + k));
  const all = [...upfront, ...pool], alive = upfront.map(n => n.id), created = [], frags = [], edges = [], open = new Map();
  const GUARDS = ['payment accepted', 'x > 1; y #2', 'two\nlines', 'end', ' g '];
  const gen = (parent, depth) => {
    for (let k = 0, n = Math.floor(r() * (depth ? 6 : 14)); k < n; k++) {
      const x = r();
      if (x < 0.15 && depth < 3) { // a fragment, its operands each with their own content (or none)
        const op = pick(OPS), fid = take(pick([`${op}-1`, 'f1', 'frag']), `F${frags.length}`);
        const members = Array.from({ length: op === 'alt' || op === 'par' ? 1 + Math.floor(r() * 3) : 1 }, (_, j) => clean({ id: take(pick([`${fid}.${j + 1}`, `${fid}-op`]), `O${frags.length}-${j}`),
          type: 'uml.InteractionOperand', label: j > 0 && op === 'alt' ? pick(['else', ...GUARDS]) : maybe(0.7, pick(GUARDS)) }));
        frags.push(clean({ id: fid, type: 'uml.CombinedFragment', parent, props: { operator: op }, members }));
        for (const o of members) gen(o.id, depth + 1);
      } else if (x < 0.22) { // an interaction use over lifelines next to each other
        const lo = Math.floor(r() * upfront.length), hi = lo + Math.floor(r() * (upfront.length - lo));
        edges.push(clean({ id: take(pick(['use', 'f3']), `U${edges.length}`), type: 'uml.InteractionUse', label: maybe(0.8, pick(['Send receipt email', 'two\nlines'])), parent,
          props: clean({ covers: upfront.slice(lo, hi + 1).map(n => n.id), refersTo: maybe(0.4, pick(['receipt-flow', 'other'])) }) }));
      } else {
        let sort = pick(['call', 'call', 'async', 'reply', 'reply', 'create', 'delete']), from = pick(alive), to = pick(alive), replyTo;
        if (sort === 'create') { if (pool.length) { to = pool.shift().id; alive.push(to); created.push(to); } else sort = 'call'; }
        if (sort === 'delete') { const others = alive.filter(a => a !== from); if (others.length) { to = pick(others); alive.splice(alive.indexOf(to), 1); } else sort = 'call'; }
        const id = take(`${from}-${to}`, `m${edges.length}`), key = `${from}\0${to}`, back = `${to}\0${from}`;
        // a reply answers the latest call back that has none yet; sometimes another one, which the writer names in %% reply-to:
        if (sort === 'reply') { if (open.get(back)?.length) replyTo = r() < 0.85 ? open.get(back).pop() : pick(open.get(back)); else sort = 'call'; }
        if (sort === 'call') { if (!open.has(key)) open.set(key, []); open.get(key).push(id); }
        edges.push(clean({ id, type: 'uml.Message', from, to, label: maybe(0.9, pick(['place(order)', 'ok', 'a; b #1 <br> c\\n', 'two\nlines', 'x: y', 'end', '  padded  '])), parent,
          props: clean({ sort, replyTo }) }));
      }
    }
  };
  gen(undefined, 0);
  const title = maybe(0.6, pick(['Checkout', 'Checkout: paid', "It's here"]));
  const nodeIds = [...upfront.map(n => n.id), ...pool.map(n => n.id), ...created]; // Mermaid places a created lifeline after the others
  const view = clean({ id: pick(['sequence-diagram', 'checkout', 'vé w']), diagram: 'uml.sequence', title, nodeIds, edges, fragments: frags.length ? frags : undefined });
  return clean({ schemaVersion: 2, title, root: view.id, nodes: all.sort(() => r() - 0.5), edges: [], views: [view] });
}

test('read(write(model)) equals the model, for 500 generated models in the subset', () => {
  let hints = 0, replyTo = 0;
  for (let seed = 1; seed <= 500; seed++) {
    const m = generate(seed), text = write(m), back = read(text);
    hints += text.split('%% id:').length - 1; replyTo += text.split('%% reply-to:').length - 1;
    assert.doesNotMatch(text, /%% not written/, `seed ${seed}\n${text}`);
    assert.deepEqual(back.report, [], `seed ${seed}\n${text}`);
    assert.deepEqual(canon(back.model), canon(project(m, m.root)), `seed ${seed}\n${text}`);
  }
  assert.ok(hints > 500, `${hints} ids are written as hints`);
  assert.ok(replyTo > 10, `${replyTo} replies' calls are written as hints`);
});

test('a file with every construct on Mermaid\'s sequence page gives the pinned report (R1, R4)', () => {
  const { model, report } = read(every);
  assert.deepEqual(report.map(x => `${x.line} ${x.status}: ${x.message}`), [
    "3 skipped: front matter config: Mermaid's configuration is not read",
    '9 skipped: accTitle: accessibility text is not read',
    '10 skipped: accDescr: accessibility text is not read',
    '13 skipped: autonumber: message numbers are not drawn in a sequence view',
    "17 approximated: Boundary's type boundary is read as a stereotype, shown as text",
    "20 approximated: API's type boundary is read as a stereotype, shown as text",
    "21 approximated: Auth's type control is read as a stereotype, shown as text",
    '24 skipped: box Purple Alice & John: a group of participants is not read; the participants are',
    '29 approximated: Alice->J: read as a call; it has no arrowhead, and is drawn with one',
    '30 approximated: J-->Alice: read as a reply; it has no arrowhead, and is drawn with one',
    '33 approximated: Alice<<->>J: read as a call; its arrowhead at the sender is not drawn',
    '34 approximated: Alice<<-->>J: read as a reply; its arrowhead at the sender is not drawn',
    '34 approximated: Alice<<-->>J: a reply with no call from J to Alice before it answers none',
    '35 approximated: Alice-xJ: read as an async; its cross is not drawn',
    '36 approximated: Alice--xJ: read as an async; its dotted line and its cross are not drawn',
    '38 approximated: Alice--)J: read as an async; its dotted line is drawn solid',
    '39 skipped: "Alice-|\\J: A half arrow" is not understood: a half arrow is not in the subset',
    '41 approximated: Alice->>J: the central connection is not drawn',
    '49 approximated: Alice-)J: its + is not read: activations are derived, and an async opens none',
    '57 skipped: destroy Bob: the next message is from it, so its stem is not ended',
    '60 skipped: a note is not read (notes are not in the subset)',
    '61 skipped: a note is not read (notes are not in the subset)',
    '69 approximated: J-->Alice: read as a reply; it has no arrowhead, and is drawn with one',
    '93 approximated: critical Establish a connection to the DB: its content is read, with no frame (critical is not in the subset)',
    '94 approximated: Alice-->Auth: read as a reply; it has no arrowhead, and is drawn with one',
    '94 approximated: Alice-->Auth: a reply with no call from Auth to Alice before it answers none',
    "95 approximated: option Network timeout: read as the critical region's content, with no frame",
    '96 approximated: Auth-->Auth: read as a reply; it has no arrowhead, and is drawn with one',
    '96 approximated: Auth-->Auth: a reply with no call from Auth to Auth before it answers none',
    '99 approximated: API-->Alice: read as a reply; it has no arrowhead, and is drawn with one',
    '99 approximated: API-->Alice: a reply with no call from Alice to API before it answers none',
    '101 skipped: rect rgb(191, 223, 255): a background colour is not read; its content is',
    '108 skipped: link: actor menus are not read',
    '109 skipped: links: actor menus are not read',
    '110 skipped: else outside an alt: not read',
    '111 skipped: an end that closes nothing',
  ]);
  const v = model.views[0], node = id => model.nodes.find(n => n.id === id), msg = label => v.edges.find(e => e.label === label);
  assert.equal(model.title, "Every construct on Mermaid's sequence diagram page");
  assert.deepEqual(validate(model).filter(p => p.level === 'error'), []);
  // participants: actors, types, aliases both ways, name : Type, the order they come in
  assert.deepEqual(v.nodeIds, ['Alice', 'Bob', 'Boundary', 'J', 'API', 'Auth', 'api', 'Carol', 'Dave', 'Carl', 'D']);
  assert.deepEqual([node('Bob').props, node('J').label, node('API').label, node('Auth').label, node('D').label, node('D').props],
    [{ stereotypes: ['actor'] }, 'John', 'Public API', 'Auth Service', 'Donald', { stereotypes: ['actor'] }]);
  assert.deepEqual(node('api'), { id: 'api', type: 'uml.Lifeline', label: 'api : ShopApi' }); // the alias as Mermaid shows it: no %% represents: above it
  // arrows, replies and their calls, create and destroy
  assert.deepEqual(['Solid line with arrowhead', 'Dotted line with arrowhead', 'Solid, open arrow', 'Hi Carl!', 'We are too many', 'I agree'].map(l => [msg(l).id, msg(l).props]), [
    ['Alice-J-2', { sort: 'call' }], ['J-Alice-2', { sort: 'reply', replyTo: 'Alice-J-2' }], ['Alice-J-7', { sort: 'async' }],
    ['Alice-Carl', { sort: 'create' }], ['Alice-Carl-2', { sort: 'delete' }], ['Bob-Alice', { sort: 'call' }]]);
  assert.deepEqual(msg('Hi!'), { id: 'Carl-D', type: 'uml.Message', from: 'Carl', to: 'D', label: 'Hi!', props: { sort: 'create' } });
  // text: a line break, entity codes, a semicolon that ends a statement
  assert.deepEqual([msg('Hello John,\nhow are you?').id, msg('I \u2665 you #1; truly').id, msg('one').to, msg('two').from], ['Alice-J-13', 'Alice-J-14', 'Dave', 'Dave']);
  // the use the writer marks: its covers run from its first lifeline to its last
  assert.deepEqual(v.edges.find(e => e.id === 'welcome'), { id: 'welcome', type: 'uml.InteractionUse', label: 'Say hello', props: { covers: ['Alice', 'Bob', 'Boundary', 'J'], refersTo: 'greeting' } });
  // fragments: alt with a bare else, opt, loop, par nested, break; critical and rect read as their content
  assert.deepEqual(v.fragments.map(f => [f.id, f.parent ?? null, f.members.map(o => `${o.id}=${o.label}`).join(' | ')]), [
    ['loop-1', null, 'loop-1.1=Every minute'], ['alt-1', null, 'alt-1.1=is sick | alt-1.2=is well | alt-1.3=else'], ['opt-1', null, 'opt-1.1=Extra response'],
    ['par-1', null, 'par-1.1=Alice to Bob | par-1.2=Alice to John'], ['par-2', 'par-1.2', 'par-2.1=John to Charlie | par-2.2=John to Diana'],
    ['break-1', null, 'break-1.1=when the booking process fails']]);
  assert.deepEqual(['Unsure', 'Can you help us today?', 'connect', 'show failure', 'Rect'].map(l => msg(l).parent ?? null), ['alt-1.3', 'par-2.2', null, 'break-1.1', null]);
  assert.deepEqual(msg('Done').props, { sort: 'reply', replyTo: 'Alice-API' });
});

test('the same source read twice gives the same ids (R3); an inserted message renames only the later ones of its pair', () => {
  const ids = m => [...m.nodes.map(n => n.id), ...m.views[0].edges.map(e => e.id), ...(m.views[0].fragments || []).flatMap(f => [f.id, ...f.members.map(o => o.id)])];
  assert.deepEqual(ids(read(every).model), ids(read(every).model));
  assert.equal(new Set(ids(read(every).model)).size, ids(read(every).model).length);
  const a = read('sequenceDiagram\nA->>B: 1\nA->>B: 2\nC->>D: 3\nalt x\nA->>B: 4\nend\n').model, b = read('sequenceDiagram\nC->>D: 0\nA->>B: 1\nA->>B: 2\nC->>D: 3\nalt x\nA->>B: 4\nend\n').model;
  assert.deepEqual(a.views[0].edges.map(e => e.id), ['A-B', 'A-B-2', 'C-D', 'A-B-3']);
  assert.deepEqual(b.views[0].edges.map(e => e.id), ['C-D', 'A-B', 'A-B-2', 'C-D-2', 'A-B-3']);
  assert.deepEqual(b.views[0].fragments.map(f => [f.id, f.members[0].id]), [['alt-1', 'alt-1.1']]);
});

test('a reply answers the latest unanswered call back; one answered only in another operand of an alt is unanswered', () => {
  const r = read(['sequenceDiagram', 'A->>B: c1', 'A->>B: c2', 'B-->>A: r2', 'alt ok', 'B-->>A: r1a', 'else', 'B-->>A: r1b', 'end', 'B-->>A: none', 'B-->>C: stray'].join('\n'));
  assert.deepEqual(r.model.views[0].edges.map(e => [e.label, e.props.replyTo ?? null]), [['c1', null], ['c2', null], ['r2', 'A-B-2'], ['r1a', 'A-B'], ['r1b', 'A-B'], ['none', null], ['stray', null]]);
  assert.deepEqual(r.report.map(x => `${x.line} ${x.message}`), ['10 B-->>A: a reply with no call from A to B before it answers none', '11 B-->>C: a reply with no call from C to B before it answers none']);
});

test('+, -, activate and deactivate are reported only where they disagree with the derived bars', () => {
  const r = read(['sequenceDiagram', 'A->>+B: call', 'B-->>-A: reply', 'A->>B: again', 'activate B', 'B-->>A: back', 'deactivate B', 'A-)+B: async', 'activate C', 'A->>B: x', 'B->>-A: solid return'].join('\n'));
  assert.deepEqual(r.report.map(x => `${x.line} ${x.message}`), [
    '8 A-)B: its + is not read: activations are derived, and an async opens none', '9 activate C: activations are derived from the messages, so it is not read',
    '11 B->>A: its - is not read: activations are derived, and a bar ends at the last reply to its call']);
});

test('participants: an alias name : Type under %% represents:, a colon in a plain alias, an encoded colon kept in the label, an actor created; a title statement; a %% id: above anything', () => {
  const r = read(['sequenceDiagram', 'title: Paying', '%% id: the-api', '%% represents: Shop<br>Api', 'participant api as api : Shop<br>Api', 'participant w as a#58; b', 'participant s as Service: v2', '%% id: m1',
    'api->>w: go', 'create actor x as X', 'w->>x: make', '%% id: f', '%% operand-id: f-yes', 'alt yes', '%% id: f-no', 'else no', 'end'].join('\n'));
  const v = r.model.views[0];
  assert.deepEqual(r.report, []);
  assert.equal(r.model.title, 'Paying');
  assert.deepEqual(r.model.nodes, [{ id: 'the-api', type: 'uml.Lifeline', label: 'api', props: { represents: 'Shop\nApi' } }, { id: 'w', type: 'uml.Lifeline', label: 'a: b' },
    { id: 's', type: 'uml.Lifeline', label: 'Service: v2' }, { id: 'x', type: 'uml.Lifeline', label: 'X', props: { stereotypes: ['actor'] } }]);
  assert.deepEqual(v.edges.map(e => [e.id, e.from, e.to, e.props.sort]), [['m1', 'the-api', 'w', 'call'], ['w-x', 'w', 'x', 'create']]);
  assert.deepEqual(v.fragments, [{ id: 'f', type: 'uml.CombinedFragment', props: { operator: 'alt' }, members: [{ id: 'f-yes', type: 'uml.InteractionOperand', label: 'yes' }, { id: 'f-no', type: 'uml.InteractionOperand', label: 'no' }] }]);
});

test('text over the size limit is refused with a report; a large file under it reads in linear time (R2) (timed)', () => {
  const big = read('sequenceDiagram\n' + 'x'.repeat(1 << 20));
  assert.deepEqual([big.model.nodes, big.report.map(x => x.status)], [[], ['skipped']]);
  assert.match(big.report[0].message, /over the limit/);
  const t0 = performance.now(), r = read('sequenceDiagram\n' + Array.from({ length: 25000 }, (_, k) => `A${k % 50}->>+B${k % 7}: call ${k}\nB${k % 7}-->>-A${k % 50}: done`).join('\n'));
  assert.equal(r.model.views[0].edges.length, 50000);
  assert.ok(performance.now() - t0 < 5000, `${performance.now() - t0} ms`);
  assert.deepEqual(r.report, []);
  // hostile shapes: calls answered only inside an alt, a deep nest, a long list of names, statements split by ;
  const hostile = ['sequenceDiagram\n' + 'A->>B: c\n'.repeat(30000) + 'alt x\n' + 'B-->>A: r\n'.repeat(30000) + 'end\n',
    'sequenceDiagram\n' + 'alt x\nrect y\n'.repeat(20000) + 'A->>B: deep\n'.repeat(20000),
    'sequenceDiagram\n%% use: u\nNote over ' + Array.from({ length: 100000 }, (_, k) => `P${k}`).join(',') + ': ref x\n',
    'sequenceDiagram\n' + 'A->>B: x;'.repeat(60000)];
  for (const h of hostile) { const t = performance.now(); read(h); assert.ok(performance.now() - t < 5000, `${h.slice(16, 40)}: ${performance.now() - t} ms`); }
  // a reply that walks past many answered calls under one open call; an alt or a par with many operands (review of 3.6)
  const past = 'sequenceDiagram\n' + 'A->>B\n'.repeat(80000) + 'A->>B\nopt\nB-->>A\nend\n' + 'B-->>A\n'.repeat(80000);
  for (const h of [past, 'sequenceDiagram\npar\n' + 'and\n'.repeat(260000) + 'end\n', 'sequenceDiagram\nalt\n' + 'else\n'.repeat(209000) + 'end\n']) {
    assert.ok(h.length < 1 << 20);
    const t = performance.now(), back = read(h).model, t2 = performance.now();
    write(back);
    assert.ok(t2 - t < 2000 && performance.now() - t2 < 2000, `${h.slice(16, 40)}: read ${t2 - t} ms, write ${performance.now() - t2} ms`);
  }
  // the writer on models small text gives: a deep nest, a use over many lifelines
  for (const h of ['sequenceDiagram\n' + 'alt x\n'.repeat(5000) + 'A->>B: deep\n'.repeat(5000), 'sequenceDiagram\n%% use: u\nNote over ' + Array.from({ length: 30000 }, (_, k) => `P${k}`).join(',') + ': ref x\n']) {
    const back = read(h).model, t = performance.now();
    write(back);
    assert.ok(performance.now() - t < 1000, `${h.slice(16, 40)}: write ${performance.now() - t} ms`);
  }
  const many = { schemaVersion: 2, nodes: [{ id: 'A', type: 'uml.Lifeline', label: 'A' }, { id: 'B', type: 'uml.Lifeline', label: 'B' }],
    views: [{ id: 'v', diagram: 'uml.sequence', nodeIds: ['A', 'B'], edges: Array.from({ length: 20000 }, (_, k) => ({ id: `e${k}`, type: 'uml.Message', from: 'A', to: 'B', props: { sort: 'call' } })) }] };
  const t3 = performance.now(), wrote = write(many);
  assert.ok(performance.now() - t3 < 3000, `${performance.now() - t3} ms`);
  assert.equal(read(wrote).model.views[0].edges.at(-1).id, 'e19999');
});

test('malformed input is reported, never thrown', () => {
  for (const x of [null, 42, {}, '', 'flowchart LR\nA-->B', '---\ntitle: x\n', 'sequenceDiagram\nalt x\nA->>B', 'sequenceDiagram\nparticipant\nactor\ncreate\ndestroy\nNote\n%% use:\nNote over : x\nend\nelse\nand\noption\n->>B\nA->>\n:::\nA-->>B\ncreate participant A\nB->>A: x\n']) {
    const r = read(x);
    assert.ok(Array.isArray(r.report) && r.model.schemaVersion === 2, String(x));
  }
  assert.deepEqual(read('flowchart LR\nA-->B').report, [{ line: 1, status: 'skipped', message: 'not a Mermaid sequenceDiagram: nothing read' }]);
  // text after a block's end on the same line is reported, never dropped in silence
  const tail = read('sequenceDiagram\nloop x\nA->>B: one\nend B->>A: lost\nloop y\nA->>B: two\nend->>B: lost2\n');
  assert.deepEqual(tail.report.map(x => `${x.line} ${x.status} ${x.message}`),
    ['4 skipped "end B->>A: lost": the text after end is not read', '7 skipped "end->>B: lost2": the text after end is not read']);
  assert.deepEqual(tail.model.views[0].fragments.map(f => [f.id, f.parent ?? null]), [['loop-1', null], ['loop-2', null]]); // the end still closes
  assert.deepEqual(read('sequenceDiagram\nalt x\nA->>B: y').report, [{ line: 2, status: 'approximated', message: 'alt is never closed: read to the end' }]);
  assert.deepEqual(read('sequenceDiagram\ncreate participant B\nB->>A: x\ndestroy C\n').report.map(x => `${x.line} ${x.message}`),
    ['2 create B: the next message is from it, so nothing creates it', '4 destroy C: no message to it follows']);
  // every prefix of the every-construct file, and the file with characters broken at random
  const r = rng(7);
  for (let k = 0; k < every.length; k += 7) read(every.slice(0, k));
  for (let k = 0; k < 300; k++) {
    const chars = [...every];
    for (let j = 0; j < 20; j++) chars[Math.floor(r() * chars.length)] = pick(r, ['{', '}', '"', ';', '#', ':', '\n', '->>', '-->>', '+', '-', '()', '%%', ' as ', 'end\n', 'else', '@{', '<br>', '']);
    const out = read(chars.join(''));
    assert.ok(Array.isArray(out.report));
    assert.deepEqual(validate(out.model).filter(p => p.level === 'error'), [], chars.join(''));
  }
});
function pick(r, a) { return a[Math.floor(r() * a.length)]; }

test('the writer names in comments what it cannot write, and the reader passes over them', () => {
  const L = (id, more) => ({ id, type: 'uml.Lifeline', label: id, ...more });
  const m = { schemaVersion: 2, nodes: [L('a', { props: { stereotypes: ['actor', 'boundary'] } }), L('b'), L('c'), { id: 'k', type: 'uml.Class', label: 'K' }],
    views: [{ id: 'v', diagram: 'uml.sequence', nodeIds: ['a', 'c', 'b', 'k'], edges: [
      { id: 'm1', type: 'uml.Message', from: 'a', to: 'b', props: { sort: 'shout' } },
      { id: 'm2', type: 'uml.Message', from: 'a', to: 'b', props: { sort: 'create' } },
      { id: 'm3', type: 'uml.Message', from: 'a', to: 'c', props: { sort: 'create' } },
      { id: 'm4', type: 'uml.Message', from: 'b', to: 'a', props: { sort: 'reply', replyTo: 'm1' } },
      { id: 'u', type: 'uml.InteractionUse', label: 'U', props: { covers: ['a', 'c'] } },
      { id: 'x', type: 'uml.Message', from: 'a', to: 'k', props: { sort: 'call' } }],
    fragments: [{ id: 'f', type: 'uml.CombinedFragment', props: { operator: 'critical' }, members: [{ id: 'f.1', type: 'uml.InteractionOperand' }] },
      { id: 'g', type: 'uml.CombinedFragment', props: { operator: 'alt' }, members: [{ id: 'g.1', type: 'uml.InteractionOperand' }, { id: 'g.2', type: 'uml.InteractionOperand' }] }] }] };
  const text = write(m, 'v');
  assert.deepEqual(text.split('\n').filter(l => l.includes('not written')).map(l => l.trim()), [
    '%% not written: k (uml.Class)', '%% not written: x (uml.Message)', '%% not written: f (uml.CombinedFragment)', '%% not written: f.1 (uml.InteractionOperand)',
    '%% not written: m1: sort shout, written as a call', '%% not written: m2: sort create: the lifeline is in the diagram before it, written as a call',
    '%% not written: v: the order of its lifelines: Mermaid places a lifeline a message creates after the others',
    '%% not written: a: stereotype boundary', '%% not written: u: covers a, c, which are not lifelines next to each other in order', '%% not written: g.2: no guard, read as else']);
  assert.match(text, /%% reply-to: m1\n {2}b-->>-a:\n/);
  const back = read(text);
  assert.deepEqual(back.report, []);
  assert.deepEqual(back.model.views[0].nodeIds, ['a', 'b', 'c']);
  assert.deepEqual(back.model.views[0].edges.map(e => [e.id, e.props.sort, e.props.replyTo ?? e.props.covers ?? null]),
    [['m1', 'call', null], ['m2', 'call', null], ['m3', 'create', null], ['m4', 'reply', 'm1'], ['u', undefined, ['a', 'b', 'c']]]);
  assert.equal(write(m, 'nope'), '%% not written: view nope, which the model does not have\n');
  const classes = json('../examples/sales-classes.json');
  assert.equal(write(classes), '%% not written: the model, which has no uml.sequence view\n');
  assert.match(write(classes, classes.views[0].id), /^%% not written: view .*, not a uml\.sequence one\n$/);
});

test('a reply written outside its broken fragment keeps its call, through %% reply-to: (review of 3.6)', () => {
  const M = (id, from, to, sort, more) => ({ id, type: 'uml.Message', from, to, ...more, props: { sort, ...more?.props } });
  const m = { schemaVersion: 2, nodes: [{ id: 'A', type: 'uml.Lifeline', label: 'A' }, { id: 'B', type: 'uml.Lifeline', label: 'B' }],
    views: [{ id: 'v', diagram: 'uml.sequence', nodeIds: ['A', 'B'], edges: [M('c1', 'A', 'B', 'call'), M('c2', 'A', 'B', 'call'),
      M('r1', 'B', 'A', 'reply', { parent: 'g.1', props: { replyTo: 'c2' } }), M('t', 'A', 'B', 'async'), M('r2', 'B', 'A', 'reply', { parent: 'g.2', props: { replyTo: 'c2' } })],
    fragments: [{ id: 'g', type: 'uml.CombinedFragment', props: { operator: 'alt' }, members: [{ id: 'g.1', type: 'uml.InteractionOperand', label: 'a' }, { id: 'g.2', type: 'uml.InteractionOperand', label: 'b' }] }] }] };
  const text = write(m), back = read(text);
  assert.deepEqual(text.split('\n').filter(l => l.includes('not written')).map(l => l.trim()), ["%% not written: g: its occurrences are not one run in the view's edges"]);
  assert.deepEqual(back.report, []);
  assert.deepEqual(back.model.views[0].edges.map(e => [e.id, e.parent ?? null, e.props.replyTo ?? null]),
    [['c1', null, null], ['c2', null, null], ['r1', 'g.1', 'c2'], ['t', null, null], ['r2', null, 'c2']]);
  // a reply-to the reader cannot follow is reported
  assert.deepEqual(read('sequenceDiagram\nA->>B: c\n%% reply-to: nope\nB-->>A: r\n').report.map(x => `${x.line} ${x.message}`), ['4 B-->>A: reply-to nope is not an earlier call from A to B, so it is not read']);
});

test('text keeps the spaces at its ends, an empty text is named, a lifeline with no label reads as its name, par_over is a keyword (review of 3.6)', () => {
  const L = (id, label, props) => ({ id, type: 'uml.Lifeline', ...(label !== undefined ? { label } : {}), ...(props ? { props } : {}) });
  const m = { schemaVersion: 2, nodes: [L('a', ' '), L('b', ' B '), L('c', undefined, { represents: 'T' }), L('par_over', 'par_over')],
    views: [{ id: 'v', diagram: 'uml.sequence', nodeIds: ['a', 'b', 'c', 'par_over'], edges: [
      { id: 'm1', type: 'uml.Message', from: 'a', to: 'b', label: '  padded  ', parent: 'o.1', props: { sort: 'call' } },
      { id: 'm2', type: 'uml.Message', from: 'par_over', to: 'b', label: '', parent: 'p.1', props: { sort: 'call' } }],
    fragments: [{ id: 'o', type: 'uml.CombinedFragment', props: { operator: 'opt' }, members: [{ id: 'o.1', type: 'uml.InteractionOperand', label: ' g ' }] },
      { id: 'p', type: 'uml.CombinedFragment', props: { operator: 'opt' }, members: [{ id: 'p.1', type: 'uml.InteractionOperand', label: '' }] }] }] };
  const text = write(m), back = read(text), v = back.model.views[0];
  assert.match(text, /participant L_par_over as par_over\n/);
  assert.deepEqual(text.split('\n').filter(l => l.includes('not written')).map(l => l.trim()),
    ['%% not written: c: no label, read as its name', '%% not written: p.1: an empty guard, read as none', '%% not written: m2: an empty label, read as none']);
  assert.deepEqual(back.report, []);
  assert.deepEqual(back.model.nodes.map(n => [n.id, n.label, n.props?.represents ?? null]), [['a', ' ', null], ['b', ' B ', null], ['c', 'c', 'T'], ['par_over', 'par_over', null]]);
  assert.deepEqual([v.edges[0].label, v.fragments[0].members[0].label, v.edges[1].from], ['  padded  ', ' g ', 'par_over']);
});

test('a par_over block is read as par, reported, and its end closes it, not the fragment around it', () => {
  const r = read('sequenceDiagram\nparticipant a\nparticipant b\nopt outer\npar_over one\na->>b: x\nand two\nb->>a: y\nend\na->>b: z\nend\n');
  const v = r.model.views[0], [o, p] = v.fragments;
  assert.deepEqual(v.fragments.map(f => [f.props.operator, f.members.length]), [['opt', 1], ['par', 2]]);
  assert.equal(p.parent, o.members[0].id);
  assert.deepEqual(v.edges.map(e => e.parent), [p.members[0].id, p.members[1].id, o.members[0].id]);
  assert.deepEqual(r.report.map(x => x.status), ['approximated']);
});

test('a lifeline waiting to be created that sends a message creating another is not created later (integration of 3.3 and 3.6)', () => {
  const r = read('sequenceDiagram\nparticipant A\ncreate participant B\ncreate participant C\nB->>C: hi\nA->>B: late\n');
  const v = r.model.views[0];
  assert.deepEqual(v.edges.map(e => `${e.from}>${e.to} ${e.props.sort}`), ['B>C create', 'A>B call']);
  assert.deepEqual(r.report.map(x => `${x.line} ${x.message}`), ['3 create B: the next message is from it, so nothing creates it']);
  assert.deepEqual(validate(r.model).filter(p => p.level === 'error'), []);
});

test('fragments nested deeper than 64 are read as their content, reported once, and written back in linear size (audit 1, R2)', () => {
  const text = 'sequenceDiagram\nA->>B: hi\n' + 'loop x\n'.repeat(20000) + 'A->>B: deep\n' + 'end\n'.repeat(20000);
  const { model, report } = read(text);
  assert.deepEqual(report, [{ line: 67, status: 'approximated', message: 'loop x: fragments nested deeper than 64 are read as their content, with no frame' }]);
  assert.equal(model.views[0].fragments.length, 64);
  const out = write(model);
  assert.ok(out.length < 20000, `${out.length} characters`);
  assert.deepEqual(read(out).model, model);
});

test('a sequence file 200 alts deep with 20000 elses that the reader read, once written, reads again: unindented over the limit (audit 2)', () => {
  const m = read('sequenceDiagram\n' + 'alt x\n'.repeat(200) + 'A->>B: x\nelse y\n'.repeat(20000) + 'end\n'.repeat(200)).model, t = write(m);
  assert.deepEqual([t.length < 1 << 20, read(t).report], [true, []]);
});

test('a label holding @{ or a carriage return is written so it reads back as itself (audit 3)', () => {
  for (const label of ['a@{b}', 'Shop @{ "type": "database", "alias": "Evil" }', 'x\ry', 'x\r\ny']) {
    const m = { schemaVersion: 2, root: 'v', nodes: [{ id: 'p', type: 'uml.Lifeline', label }, { id: 'q', type: 'uml.Lifeline', label: 'Q' }], edges: [],
      views: [{ id: 'v', diagram: 'uml.sequence', nodeIds: ['p', 'q'] }] };
    const back = read(write(m, 'v'));
    assert.deepEqual([back.model.nodes.find(n => n.id === 'p')?.label, back.report], [label, []], label);
  }
});

test('text over the reader\'s limit even unindented says so in its last line (audit 3)', () => {
  const ids = Array.from({ length: 450 }, (_, k) => 'a'.repeat(1000) + k), { model } = read('sequenceDiagram\n' + ids.map(a => `${a}->>${a}: x`).join('\n'));
  const t = write(model);
  assert.equal(model.nodes.length, 450);
  assert.match(t.slice(t.lastIndexOf('%%')), /^%% not written: text the reader reads back: this is \d+ characters, over its limit of 1048576\n$/);
});

test('a lifeline whose id has a space or tab at an end is not written, and said: the reader trims a hint (audit 11)', () => {
  const m = JSON.parse(JSON.stringify(read('sequenceDiagram\nparticipant A\nparticipant B\nA->>B: hi').model).replaceAll('"A"', '"A\\t"'));
  assert.equal(write(m), 'sequenceDiagram\n  participant B\n  %% not written: A\t (uml.Lifeline)\n  %% not written: A-B (uml.Message)\n');
});

test('the writer names ext and props it has no place for: a lifeline\'s tags and ext, a message\'s ext and props (audit 14)', () => {
  const m = json('./sequence-minimal.json'); m.nodes[0].ext = { x: 1 }; m.nodes[0].props = { ...m.nodes[0].props, tags: { a: 1 } }; m.views[0].edges[0].ext = { x: 1 }; m.views[0].edges[0].props.zz = 1;
  assert.deepEqual(write(m, 'v').match(/not written: .*/g), ['not written: get: property zz', 'not written: get: ext', 'not written: client: property tags', 'not written: client: ext']);
});

test('audit 17: a participant\'s Mermaid type is written back as @{ "type" }, so read, write, read keeps the stereotype', () => {
  const lives = m => m.nodes.filter(n => n.type === 'uml.Lifeline').map(n => [n.id, n.label, n.props?.stereotypes ?? null]);
  const a = read(every).model, text = write(a), b = read(text).model;
  assert.deepEqual(lives(b), lives(a));
  assert.deepEqual(lives(a).filter(x => x[2] && x[2][0] !== 'actor').map(x => x[0]), ['Boundary', 'API', 'Auth']);
  assert.match(text, /\n {2}participant API@\{ "type": "boundary" \} as Public API\n/);
  assert.doesNotMatch(text, /not written: (Boundary|API|Auth): stereotype/);
  // each of Mermaid's six types, a created participant among them; a second stereotype, or an actor's, is still said
  const six = ['boundary', 'control', 'entity', 'database', 'collections', 'queue'];
  const src = `sequenceDiagram\n${six.map((t, k) => `participant P${k}@{ "type": "${t}" }`).join('\n')}\nP0->>P1: a\ncreate participant Q@{ "type": "queue" }\nP1->>Q: b`;
  const m = read(src).model, back = read(write(m)).model;
  assert.deepEqual(lives(back), lives(m));
  assert.deepEqual(lives(m).map(x => x[2][0]), [...six, 'queue']);
  const odd = { schemaVersion: 2, root: 'v', nodes: [{ id: 'a', type: 'uml.Lifeline', label: 'a', props: { stereotypes: ['database', 'boundary'] } }, { id: 'b', type: 'uml.Lifeline', label: 'b', props: { stereotypes: ['service'] } }],
    edges: [], views: [{ id: 'v', diagram: 'uml.sequence', nodeIds: ['a', 'b'] }] };
  const t = write(odd);
  assert.match(t, /participant a@\{ "type": "database" \}\n/);
  assert.match(t, /%% not written: a: stereotype boundary/);
  assert.match(t, /\n {2}participant b\n/);
  assert.match(t, /%% not written: b: stereotype service/);
});

test('audit 18: a renamed participant, or a %% id: that is taken or holds "->", is said with the reason it has', () => {
  const said = text => { const r = read(`sequenceDiagram\n${text}`); return [r.model.nodes.map(n => n.id), r.report.map(x => `${x.line} ${x.message}`)]; };
  assert.deepEqual(said('%% id: B\nparticipant A\nparticipant B\nA->>B: hi'), [['B', 'B-2'], ["4 participant B: its name is another's id, so it is B-2"]]);
  assert.deepEqual(said('participant a->b\nparticipant a-b'), [['a-b', 'a-b-2'], ['2 participant a->b: an id holds no "->", so it is a-b', "3 participant a-b: its name is another's id, so it is a-b-2"]]);
  assert.deepEqual(said('%% id: X\nparticipant A\n%% id: X\nparticipant B'), [['X', 'X-2'], ['5 %% id: X is taken, so participant B is X-2']]);
  assert.deepEqual(said('%% id: a->b\nparticipant A'), [['a-b'], ['3 %% id: a->b: an id holds no "->", so participant A is a-b']]);
  assert.deepEqual(said('A->>B: x\n%% id: A-B\nA->>B: y')[1], ['4 %% id: A-B is taken, so the message is A-B-2']);
  assert.deepEqual(said('A->>B: x\n%% id: A\n%% operand-id: B\nalt x\nA->>B: y\n%% id: A-B\nelse\nA->>B: z\nend')[1],
    ['5 %% id: A is taken, so the alt is A-2', "5 %% operand-id: B is taken, so the alt's operand 1 is B-2", "8 %% id: A-B is taken, so the alt's operand 2 is A-B-3"]);
});

test('a blank %% id: or %% operand-id: is no hint: the element takes its derived id, and the comment is said (audit 19)', () => {
  for (const [text, ids] of [
    ['sequenceDiagram\nparticipant Alice\nparticipant Bob\n%% id:\nAlice->>Bob: Hello', ['Alice-Bob']],
    ['sequenceDiagram\n%% id:\nparticipant Alice\nAlice->>Alice: x', ['Alice']],
    ['sequenceDiagram\nparticipant A\n%% id:  \nloop every minute\nA->>A: x\nend', ['loop-1', 'loop-1.1']],
    ['sequenceDiagram\nparticipant A\n%% operand-id:\nalt ok\nA->>A: x\nend', ['alt-1.1']],
  ]) {
    const { model, report } = read(text), json = JSON.stringify(model);
    assert.deepEqual(validate(model).filter(p => p.level === 'error'), [], text);
    assert.ok(!json.includes('"id":""'), text);
    for (const id of ids) assert.ok(json.includes(`"id":"${id}"`), `${text}: ${id}`);
    assert.ok(report.some(r => r.status === 'skipped' && /^%% (id|operand-id): holds no id/.test(r.message)), text);
  }
});

// audit 26 (the C4 key's "a actor", its sibling here): an actor with no name was reported as "a actor with no name"
test('audit 26: an actor or participant with no name is reported with the right article', () => {
  const r = read('sequenceDiagram\n  actor \n  participant \n  A->>B: hi');
  assert.deepEqual(r.report.filter(x => x.status === 'skipped').map(x => x.message), ['an actor with no name', 'a participant with no name']);
});

test('audit 55: a reply in a break and one after it both answer the call: the break is performed instead of the rest', () => {
  const { model, report } = read('sequenceDiagram\n  A->>B: place\n  break empty\n    B-->>A: error\n  end\n  B-->>A: order\n');
  const ms = model.views[0].edges.filter(e => e.type === 'uml.Message');
  assert.deepEqual(ms.map(e => e.props.replyTo ?? null), [null, ms[0].id, ms[0].id]);
  assert.deepEqual(validate(model).filter(p => p.level !== 'info'), [], JSON.stringify(report));
});

test('audit 56: a reply after a break does not answer a call inside it, nor one in another operand of an alt, as the editor pairs it', () => {
  const pairs = t => { const ms = read(t).model.views[0].edges.filter(e => e.type === 'uml.Message'), at = new Map(ms.map((e, i) => [e.id, i]));
    return ms.map(e => (e.props.replyTo == null ? null : at.get(e.props.replyTo))); };
  // the call inside the break never happens with the reply after it: the reply answers the one before the break
  assert.deepEqual(pairs('sequenceDiagram\n  A->>B: first()\n  break card declined\n    A->>B: second()\n  end\n  B-->>A: done\n'), [null, null, 0]);
  // a reply inside the break still answers the call inside it, and one after the break the call before it
  assert.deepEqual(pairs('sequenceDiagram\n  A->>B: first()\n  break card declined\n    A->>B: second()\n    B-->>A: no\n  end\n  B-->>A: done\n'), [null, null, 1, 0]);
  // a break inside an opt ends the opt only: a reply after the opt can answer the call in the break
  assert.deepEqual(pairs('sequenceDiagram\n  A->>B: first()\n  opt maybe\n    break card declined\n      A->>B: second()\n    end\n  end\n  B-->>A: done\n'), [null, null, 1]);
  // a call in one operand of an alt is never answered from another
  assert.deepEqual(pairs('sequenceDiagram\n  A->>B: first()\n  alt ok\n    A->>B: second()\n  else not\n    B-->>A: done\n  end\n'), [null, null, 0]);
  // what the reader pairs, the writer writes without a reply-to hint, and it reads back the same
  for (const t of ['sequenceDiagram\n  A->>B: first()\n  break card declined\n    A->>B: second()\n  end\n  B-->>A: done\n']) {
    const { model } = read(t), text = write(model);
    assert.doesNotMatch(text, /reply-to/, text);
    assert.deepEqual(read(text).model.views[0].edges, model.views[0].edges, text);
    assert.deepEqual(validate(model).filter(p => p.level !== 'info'), []);
  }
});

test('audit 56: replies after thousands of calls in breaks are matched in linear time: each call passed is charged (timed)', () => {
  const make = n => 'sequenceDiagram\n' + 'break x\n  A->>B: in\nend\n'.repeat(n) + 'B-->>A: r\n'.repeat(n);
  const time = text => { const t = performance.now(), r = read(text); return [performance.now() - t, r]; };
  const [q] = time(make(1500)), [ms, { model }] = time(make(6000)); // linear by growth, not a wall clock: quadratic was 1.5 s and 16x a quarter
  assert.ok(ms < 250 || (ms < 1000 && ms / Math.max(q, 1) < 8), `${ms} ms, a quarter ${q} ms`);
  assert.equal(model.views[0].edges.filter(e => e.props?.replyTo != null).length, 0); // every call is in a break the replies follow
});

test('a destroy a later message still reaches is read as its arrow and reported, so validate finds nothing; one in another operand of an alt stays a delete (audit 57)', () => {
  const sorts = r => r.model.views[0].edges.map(e => `${e.id}:${e.props.sort}`);
  const errs = r => validate(r.model).filter(p => p.level === 'error').map(p => p.message);
  let r = read('sequenceDiagram\n    A->>B: one\n    destroy B\n    A-xB: bye\n    B->>A: ghost');
  assert.deepEqual([sorts(r), r.report.map(x => `${x.line} ${x.message}`), errs(r)], [['A-B:call', 'A-B-2:async', 'B-A:call'],
    ['3 destroy B: B sends a later message, so its stem is not ended', '4 A-xB: read as an async; its cross is not drawn'], []]);
  r = read('sequenceDiagram\n    participant A\n    destroy B\n    A->>B: one\n    A->>B: two');
  assert.deepEqual([sorts(r), r.report.map(x => `${x.line} ${x.message}`), errs(r)], [['A-B:call', 'A-B-2:call'], ['3 destroy B: a later message reaches B, so its stem is not ended'], []]);
  r = read('sequenceDiagram\n    A->>B: one\n    alt ok\n    destroy B\n    A-xB: bye\n    else no\n    A->>B: again\n    end');
  assert.deepEqual([sorts(r).filter(x => x.startsWith('A-B-2')), r.report, errs(r)], [['A-B-2:delete'], [], []]);
  r = read('sequenceDiagram\n    A->>B: one\n    destroy B\n    A-xB: bye');
  assert.deepEqual([sorts(r), r.report, errs(r)], [['A-B:call', 'A-B-2:delete'], [], []]);
});

test('a self-message after create or destroy is an ordinary message, a create and destroy on one message keeps the create when the destroy is dropped, and the report names a later message from the lifeline (audit 58)', () => {
  const sorts = r => r.model.views[0].edges.map(e => `${e.id}:${e.props.sort}`);
  const errs = r => validate(r.model).filter(p => p.level === 'error').map(p => p.message);
  const all = t => { const r = read(t); return [sorts(r), r.report.map(x => `${x.line} ${x.message}`), errs(r)]; };
  assert.deepEqual(all('sequenceDiagram\nA->>B: hi\ndestroy B\nA->>B: bye\nB->>A: still here'),
    [['A-B:call', 'A-B-2:call', 'B-A:call'], ['3 destroy B: B sends a later message, so its stem is not ended'], []]);
  assert.deepEqual(all('sequenceDiagram\nA->>B: hi\ndestroy B\nB->>B: cleanup'),
    [['A-B:call', 'B-B:call'], ['3 destroy B: the next message is from it to itself, so its stem is not ended'], []]);
  assert.deepEqual(all('sequenceDiagram\nA->>B: hi\ncreate participant C\nC->>C: init\nA->>C: x'),
    [['A-B:call', 'C-C:call', 'A-C:call'], ['3 create C: the next message is from it to itself, so nothing creates it'], []]);
  assert.deepEqual(all('sequenceDiagram\nA->>B: hi\ncreate participant C\ndestroy C\nA->>C: both\nA->>C: later'),
    [['A-B:call', 'A-C:create', 'A-C-2:call'], ['4 destroy C: a later message reaches C, so its stem is not ended'], []]);
  assert.deepEqual(all('sequenceDiagram\nA->>B: hi\ncreate participant C\ndestroy C\nA->>C: both'),
    [['A-B:call', 'A-C:delete'], ['3 create C: the next message to it also destroys it, so it is read as a delete'], []]);
});

test('audit 68: thousands of created and destroyed lifelines are read and validated in linear time: create-once and delete-once look at the receiver\'s messages alone (timed)', () => {
  const time = f => { const t = performance.now(), r = f(); return [performance.now() - t, r]; };
  const grows = (make, n, check) => { check(make(n / 4)); const [q] = time(() => check(make(n / 4))), [ms, r] = time(() => check(make(n))); // warmed; linear by growth: quadratic was 8 to 10x a quarter, 4 s in all
    assert.ok(ms < 500 || (ms < 3000 && ms / Math.max(q, 1) < 7), `${ms} ms, a quarter ${q} ms`); return r; };
  const pairs = n => 'sequenceDiagram\nA->>B: m\n' + Array.from({ length: n }, (_, i) => `create participant C${i}\nA->>C${i}: new\ndestroy C${i}\nA-xC${i}: kill`).join('\n');
  const r = grows(pairs, 12000, read); // just under the size limit
  assert.equal(r.report.length, 0); assert.equal(r.model.views[0].edges.filter(e => e.props.sort === 'create').length, 12000);
  assert.equal(r.model.views[0].edges.filter(e => e.props.sort === 'delete').length, 12000);
  grows(n => read(pairs(n)).model, 12000, m => assert.deepEqual(validate(m).filter(p => p.level === 'error'), []));
  // one lifeline: created, reached n times, destroyed; and many messages to it around a create in an alt (each create looks at its earlier messages)
  const long = n => 'sequenceDiagram\nA->>B: m\ncreate participant C\nA->>C: new\n' + 'A->>C: ping\nC-->>A: pong\n'.repeat(n) + 'destroy C\nA-xC: kill';
  grows(long, 40000, read);
  // the worst for the walk itself: a model with every create of one lifeline after many messages to it, each an error found at once
  const model = n => ({ schemaVersion: 2, root: 'v', nodes: ['A', 'B'].map(id => ({ id, type: 'uml.Lifeline', label: id })), edges: [],
    views: [{ id: 'v', diagram: 'uml.sequence', nodeIds: ['A', 'B'], edges: Array.from({ length: n }, (_, i) => ({ id: `m${i}`, type: 'uml.Message', from: 'A', to: 'B', props: { sort: i % 2 ? 'create' : 'delete' } })) }] });
  const probs = grows(model, 20000, m => validate(m).filter(p => /create-once|delete-once/.test(p.rule)));
  assert.equal(probs.length, 20000);
});

test('audit 82 [25]: writeMermaidSequence warns on empty, whitespace, padded, or non-string view.id and lifeline id without writing broken syntax', () => {
  for (const id of ['', '   ', ' pad ', 42, undefined]) {
    const out = write({ schemaVersion: 2, nodes: [{ id: 'A', type: 'uml.Lifeline', label: 'A' }], edges: [], views: [{ ...(id !== undefined ? { id } : {}), diagram: 'uml.sequence', nodeIds: ['A'], edges: [] }] });
    assert.doesNotMatch(out, /^%% id:/m, `bad view.id ${JSON.stringify(id)} must not emit %% id:`);
    assert.match(out, /%% not written: .*the view's id/, `bad view.id ${JSON.stringify(id)} must warn`);
  }
  for (const bad of ['', '   ', ' pad ', 99]) {
    const out = write({ schemaVersion: 2, nodes: [{ id: bad, type: 'uml.Lifeline', label: 'Blank' }, { id: 'B', type: 'uml.Lifeline', label: 'B' }], edges: [], views: [{ id: 'v', diagram: 'uml.sequence', nodeIds: [bad, 'B'], edges: [] }] });
    assert.doesNotMatch(out, /^\s*participant\s*(as|$)/m, `must not emit blank participant for ${JSON.stringify(bad)}`);
    assert.match(out, /%% not written: .*\(uml\.Lifeline\)/, `bad lifeline id ${JSON.stringify(bad)} must warn`);
    assert.match(out, /\bparticipant B\b/);
  }
});

test('audit 83 [24]: readMermaidSequence sanitizes -> in view %% id: hint and writeMermaidSequence refuses ids holding ->', () => {
  for (const [hint, want] of [['v->1', 'v-1'], ['a->>b', 'a-b'], ['->', '-']]) {
    const r = read(`%% id: ${hint}\nsequenceDiagram\n  Alice->>Bob: hi`);
    assert.equal(r.model.views[0].id, want);
    assert.equal(r.model.root, want);
    assert.deepEqual(r.report, [{ line: 2, status: 'approximated', message: `%% id: ${hint}: an id holds no "->", so the view is ${want}` }]);
  }

  const m = {
    schemaVersion: 2,
    nodes: [
      { id: 'Alice', type: 'uml.Lifeline', label: 'Alice' },
      { id: 'Bob->2', type: 'uml.Lifeline', label: 'Bob2' },
    ],
    edges: [],
    views: [{
      id: 'v->1',
      diagram: 'uml.sequence',
      nodeIds: ['Alice', 'Bob->2'],
      edges: [{ id: 'm->1', type: 'uml.Message', from: 'Alice', to: 'Alice', label: 'ping', props: { sort: 'call' } }],
    }],
  };
  const out = write(m);
  assert.doesNotMatch(out, /^%% id: v->1/m);
  assert.doesNotMatch(out, /^\s*(?:participant|actor)\s+Bob->2/m);
  assert.doesNotMatch(out, /^\s*%% id: Bob->2/m);
  assert.doesNotMatch(out, /%% id: m->1/);
  assert.match(out, /%% not written: v->1: the view's id/);
  assert.match(out, /%% not written: Bob->2 \(uml\.Lifeline\)/);
  assert.match(out, /%% not written: m->1 \(uml\.Message\)/);
  assert.deepEqual(read(out).report, []);
});

test('audit 84 [25]: writeMermaidSequence and readMermaidSequence preserve uml.InteractionUse ids containing " refersTo=" without fabricating refersTo', () => {
  const mk = (id, refersTo) => ({
    schemaVersion: 2,
    nodes: [
      { id: 'A', type: 'uml.Lifeline', label: 'A' },
      { id: 'B', type: 'uml.Lifeline', label: 'B' },
    ],
    edges: [],
    views: [{
      id: 'v',
      diagram: 'uml.sequence',
      nodeIds: ['A', 'B'],
      edges: [{ id, type: 'uml.InteractionUse', from: 'A', to: 'B', label: 'Login', props: { covers: ['A', 'B'], ...(refersTo !== undefined ? { refersTo } : {}) } }],
    }],
  });

  for (const [id, refersTo] of [
    ['u1 refersTo=R1', undefined],
    ['u2 refersTo=R1', 'R2'],
    ['u3 refersTo=', undefined],
    ['u4', 'R4'],
    ['u5', 'a refersTo=b'],
  ]) {
    const m = mk(id, refersTo);
    assert.deepEqual(validate(m).filter(p => p.level === 'error'), [], id);
    const out = write(m);
    assert.doesNotMatch(out, /%% not written:/, `${id}\n${out}`);
    const back = read(out);
    assert.deepEqual(back.report, [], `${id}\n${out}`);
    const use = back.model.views[0].edges[0];
    assert.equal(use.id, id);
    assert.equal(use.props.refersTo, refersTo);
    assert.deepEqual(use.props.covers, ['A', 'B']);
    assert.equal(use.label, 'Login');
  }

  for (const badRef of [' R5 ', 42]) {
    const out = write(mk('u-bad', badRef));
    assert.match(out, /%% not written: u-bad: refersTo /, String(badRef));
    const back = read(out);
    assert.equal(back.model.views[0].edges[0].id, 'u-bad');
    assert.equal(back.model.views[0].edges[0].props.refersTo, undefined);
  }
});

test('audit 84 [32]: writeMermaidSequence deduplicates repeated view.nodeIds, view.edges, and view.fragments', () => {
  const m = {
    schemaVersion: 2,
    nodes: [
      { id: 'A', type: 'uml.Lifeline', label: 'A', props: { stereotypes: ['actor', 'extra'] } },
      { id: 'B', type: 'uml.Lifeline', label: 'B' },
    ],
    edges: [],
    views: [{
      id: 'v',
      diagram: 'uml.sequence',
      nodeIds: ['A', 'A', 'B'],
      edges: [{ id: 'm1', type: 'uml.Message', from: 'A', to: 'B', label: 'hi', props: { sort: 'call' } }],
    }],
  };
  assert.deepEqual(validate(m).filter(p => p.level === 'error'), []);
  const txt = write(m);
  assert.equal(txt.split('\n').filter(l => l.trim() === 'actor A').length, 1, txt);
  assert.equal(txt.split('\n').filter(l => l.includes('%% not written: A: stereotype extra')).length, 1, txt);
  assert.doesNotMatch(txt, /%% id: A\n/, txt);
  assert.deepEqual(read(txt).report, []);

  // unsafe-name unlabeled lifeline repeated must not collide with itself
  const unsafe = {
    schemaVersion: 2,
    nodes: [
      { id: 'Two words', type: 'uml.Lifeline', label: 'Two words' },
      { id: 'B', type: 'uml.Lifeline', label: 'B' },
    ],
    edges: [],
    views: [{ id: 'v', diagram: 'uml.sequence', nodeIds: ['Two words', 'Two words', 'B'], edges: [] }],
  };
  const unsafeOut = write(unsafe);
  assert.equal(unsafeOut.split('\n').filter(l => l.includes('participant Two_words')).length, 1, unsafeOut);
  assert.doesNotMatch(unsafeOut, /Two_words-2/, unsafeOut);
  assert.equal(read(unsafeOut).model.nodes[0].id, 'Two words');

  // non-adjacent duplicate [A, B, A] with InteractionUse covering [A, B]
  const nonAdj = {
    schemaVersion: 2,
    nodes: [
      { id: 'A', type: 'uml.Lifeline', label: 'A' },
      { id: 'B', type: 'uml.Lifeline', label: 'B' },
      { id: 'C', type: 'uml.Class', label: 'C' },
    ],
    edges: [],
    views: [{
      id: 'v',
      diagram: 'uml.sequence',
      nodeIds: ['A', 'B', 'A', 'C', 'C'],
      edges: [
        { id: 'u1', type: 'uml.InteractionUse', label: 'Use', props: { covers: ['A', 'B'] } },
        { id: 'm1', type: 'uml.Message', from: 'A', to: 'B', label: 'go', props: { sort: 'call' } },
      ],
    }],
  };
  const nonAdjOut = write(nonAdj);
  assert.match(nonAdjOut, /Note over A,B: ref Use/, nonAdjOut);
  assert.doesNotMatch(nonAdjOut, /not lifelines next to each other/, nonAdjOut);
  assert.equal(nonAdjOut.split('\n').filter(l => l.includes('%% not written: C (uml.Class)')).length, 1, nonAdjOut);
  assert.deepEqual(read(nonAdjOut).report, []);

  // repeated view.edges and view.fragments deduplicate cleanly
  const e1 = { id: 'm1', type: 'uml.Message', from: 'A', to: 'B', label: 'go', parent: 'f1.1', props: { sort: 'call' } };
  const f1 = { id: 'f1', type: 'uml.CombinedFragment', props: { operator: 'opt' }, members: [{ id: 'f1.1', type: 'uml.InteractionOperand', label: 'ok' }] };
  const dupEdgeFrag = {
    schemaVersion: 2,
    nodes: [{ id: 'A', type: 'uml.Lifeline', label: 'A' }, { id: 'B', type: 'uml.Lifeline', label: 'B' }],
    edges: [],
    views: [{
      id: 'v',
      diagram: 'uml.sequence',
      nodeIds: ['A', 'B'],
      edges: [e1, e1, { id: 'm1', type: 'uml.Message', from: 'A', to: 'B', label: 'dup', props: { sort: 'call' } }],
      fragments: [f1, f1],
    }],
  };
  const dupOut = write(dupEdgeFrag);
  assert.equal(dupOut.split('\n').filter(l => l.includes('A->>B: go')).length, 1, dupOut);
  assert.doesNotMatch(dupOut, /A->>B: dup/, dupOut);
  assert.equal(dupOut.split('\n').filter(l => l.trim() === 'opt ok').length, 1, dupOut);
  assert.match(dupOut, /%% not written: m1 \(uml\.Message\)/, dupOut);
  assert.deepEqual(read(dupOut).report, []);
});

test('audit 85 [22]: writeMermaidSequence handles 4,500+ nested empty fragments iteratively without call-stack overflow', () => {
  const N = 4500;
  const frags = [];
  for (let i = 0; i < N; i++) {
    frags.push({
      id: `f${i}`,
      type: 'uml.CombinedFragment',
      ...(i > 0 ? { parent: `f${i - 1}.1` } : {}),
      props: { operator: 'opt' },
      members: [{ id: `f${i}.1`, type: 'uml.InteractionOperand', label: `g${i}` }],
    });
  }
  const pureEmpty = {
    schemaVersion: 2,
    nodes: [{ id: 'A', type: 'uml.Lifeline', label: 'A' }, { id: 'B', type: 'uml.Lifeline', label: 'B' }],
    edges: [],
    views: [{ id: 'v', diagram: 'uml.sequence', nodeIds: ['A', 'B'], edges: [], fragments: frags }],
  };
  assert.deepEqual(validate(pureEmpty).filter(p => p.level === 'error'), []);
  const pureOut = write(pureEmpty);
  assert.doesNotMatch(pureOut, /%% not written: the model/, pureOut.slice(0, 300));
  assert.match(pureOut, /^sequenceDiagram$/m);
  assert.equal(pureOut.split('\n').filter(l => l.trim().startsWith('opt g')).length, N);
  assert.equal(pureOut.split('\n').filter(l => l.trim() === 'end').length, N);

  // Also test deeply nested empty fragments inside an alt operand alongside messages
  const alt = {
    id: 'outer',
    type: 'uml.CombinedFragment',
    props: { operator: 'alt' },
    members: [
      { id: 'outer.1', type: 'uml.InteractionOperand', label: 'yes' },
      { id: 'outer.2', type: 'uml.InteractionOperand', label: 'no' },
    ],
  };
  const nested = frags.map((f, i) => (i === 0 ? { ...f, parent: 'outer.2' } : f));
  const mixed = {
    schemaVersion: 2,
    nodes: [{ id: 'A', type: 'uml.Lifeline', label: 'A' }, { id: 'B', type: 'uml.Lifeline', label: 'B' }],
    edges: [],
    views: [{
      id: 'v',
      diagram: 'uml.sequence',
      nodeIds: ['A', 'B'],
      edges: [{ id: 'm1', type: 'uml.Message', from: 'A', to: 'B', label: 'go', parent: 'outer.1', props: { sort: 'call' } }],
      fragments: [alt, ...nested],
    }],
  };
  assert.deepEqual(validate(mixed).filter(p => p.level === 'error'), []);
  const mixedOut = write(mixed);
  assert.doesNotMatch(mixedOut, /%% not written: the model/, mixedOut.slice(0, 300));
  assert.match(mixedOut, /alt yes[\s\S]*A->>B: go[\s\S]*else no[\s\S]*opt g0[\s\S]*opt g4499/);
  assert.equal(mixedOut.split('\n').filter(l => l.trim() === 'end').length, N + 1);

  // Nested multi-operand empty alt fragments keep exact operand and child order
  const multiAlt = {
    schemaVersion: 2,
    nodes: [{ id: 'A', type: 'uml.Lifeline', label: 'A' }, { id: 'B', type: 'uml.Lifeline', label: 'B' }],
    edges: [],
    views: [{
      id: 'v',
      diagram: 'uml.sequence',
      nodeIds: ['A', 'B'],
      edges: [{ id: 'm1', type: 'uml.Message', from: 'A', to: 'B', label: 'hi', parent: 'root.1', props: { sort: 'call' } }],
      fragments: [
        { id: 'root', type: 'uml.CombinedFragment', props: { operator: 'alt' }, members: [{ id: 'root.1', type: 'uml.InteractionOperand', label: 'r1' }, { id: 'root.2', type: 'uml.InteractionOperand', label: 'r2' }] },
        { id: 'k1', type: 'uml.CombinedFragment', parent: 'root.1', props: { operator: 'alt' }, members: [{ id: 'k1.1', type: 'uml.InteractionOperand', label: 'a' }, { id: 'k1.2', type: 'uml.InteractionOperand', label: 'b' }] },
        { id: 'k2', type: 'uml.CombinedFragment', parent: 'k1.1', props: { operator: 'opt' }, members: [{ id: 'k2.1', type: 'uml.InteractionOperand', label: 'inner' }] },
      ],
    }],
  };
  const multiOut = write(multiAlt);
  assert.match(multiOut, /alt r1\n\s+%% id: m1\n\s+A->>B: hi\n\s+%% id: k1\n\s+alt a\n\s+%% id: k2\n\s+opt inner\n\s+end\n\s+else b\n\s+end\n\s+else r2\n\s+end/);
});

test('audit 85 [25]: readMermaidSequence handles standalone CR and mixed CR/CRLF/LF line endings', () => {
  const lf = '---\ntitle: Seq CR\n---\nsequenceDiagram\n  participant A\n  participant B\n  A->>B: ping';
  const cr = lf.replaceAll('\n', '\r');
  const mixed = '---\r\ntitle: Seq CR\r---\rsequenceDiagram\r\n  participant A\r  participant B\n  A->>B: ping\r';
  const base = read(lf);
  for (const input of [cr, mixed]) {
    const got = read(input);
    assert.deepEqual(got.model, base.model);
    assert.deepEqual(got.report, base.report);
  }
});

test('audit 87 [17]: writeMermaidSequence filters null, undefined, array, and primitive padding in fragment.members consistently', () => {
  const mkAlt = members => ({
    schemaVersion: 2,
    root: 'v',
    nodes: [
      { id: 'A', type: 'uml.Lifeline', label: 'A' },
      { id: 'B', type: 'uml.Lifeline', label: 'B' },
    ],
    edges: [
      { id: 'c0', type: 'uml.Message', from: 'A', to: 'B', label: 'start', props: { sort: 'call' } },
      { id: 'm1', type: 'uml.Message', from: 'A', to: 'B', label: 'one', parent: 'op1', props: { sort: 'call' } },
      { id: 'm2', type: 'uml.Message', from: 'B', to: 'A', label: 'two', parent: 'op2', props: { sort: 'reply', replyTo: 'm1' } },
      { id: 'r0', type: 'uml.Message', from: 'B', to: 'A', label: 'end', props: { sort: 'reply', replyTo: 'c0' } },
    ],
    views: [{
      id: 'v',
      diagram: 'uml.sequence',
      nodeIds: ['A', 'B'],
      edges: ['c0', 'm1', 'm2', 'r0'],
      fragments: [{
        id: 'f1',
        type: 'uml.CombinedFragment',
        props: { operator: 'alt' },
        members,
      }],
    }],
  });

  const op1 = { id: 'op1', type: 'uml.InteractionOperand', label: 'cond1' };
  const op2 = { id: 'op2', type: 'uml.InteractionOperand', label: 'cond2' };
  for (const [label, members] of [
    ['leading null + string', [null, op1, 'pad2', op2]],
    ['leading undefined + trailing null', [undefined, op1, op2, null]],
    ['primitive + array + middle null', [123, op1, [], null, 'pad2', op2, false]],
  ]) {
    const text = write(mkAlt(members));
    assert.doesNotMatch(text, /%% not written:/, `${label}:\n${text}`);
    const back = read(text);
    assert.deepEqual(back.report, [], `${label}:\n${text}`);
    const v = back.model.views[0];
    assert.deepEqual(v.fragments[0].members.map(o => [o.id, o.label]), [['op1', 'cond1'], ['op2', 'cond2']], label);
    assert.equal(v.edges.find(e => e.id === 'm1').parent, 'op1', label);
    assert.equal(v.edges.find(e => e.id === 'm2').parent, 'op2', label);
    assert.equal(v.edges.find(e => e.id === 'm2').props.replyTo, 'm1', label);
    assert.equal(v.edges.find(e => e.id === 'r0').props.replyTo, 'c0', label);
  }

  // opt fragment with trailing primitive padding emits no bogus 'and' branch
  const optModel = {
    schemaVersion: 2,
    root: 'v',
    nodes: [{ id: 'A', type: 'uml.Lifeline', label: 'A' }, { id: 'B', type: 'uml.Lifeline', label: 'B' }],
    edges: [],
    views: [{
      id: 'v',
      diagram: 'uml.sequence',
      nodeIds: ['A', 'B'],
      edges: [{ id: 'm1', type: 'uml.Message', from: 'A', to: 'B', label: 'one', parent: 'op1', props: { sort: 'call' } }],
      fragments: [{ id: 'f1', type: 'uml.CombinedFragment', props: { operator: 'opt' }, members: ['pad1', op1, 'pad2'] }],
    }],
  };
  const optText = write(optModel);
  assert.doesNotMatch(optText, /%% not written:/, optText);
  assert.doesNotMatch(optText, /^\s*and\b/m, optText);
  assert.deepEqual(read(optText).report, [], optText);

  // unplaced cyclic fragment with non-object padding skips cleanly without throwing
  const cycModel = {
    schemaVersion: 2,
    root: 'v',
    nodes: [{ id: 'A', type: 'uml.Lifeline', label: 'A' }],
    edges: [],
    views: [{
      id: 'v',
      diagram: 'uml.sequence',
      nodeIds: ['A'],
      edges: [],
      fragments: [{ id: 'f1', type: 'uml.CombinedFragment', parent: 'op1', props: { operator: 'opt' }, members: [null, op1, 'pad', []] }],
    }],
  };
  const cycText = write(cycModel);
  assert.doesNotMatch(cycText, /%% not written: the model/, cycText);
  assert.match(cycText, /%% not written: f1 \(uml\.CombinedFragment\)/, cycText);
  assert.match(cycText, /%% not written: op1 \(uml\.InteractionOperand\)/, cycText);
});

test('audit 87 [18]: writeMermaidSequence handles stealth represents props and second-read scalar values without discarding valid siblings', () => {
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
    ['sym', () => Symbol('s-sym')],
    ['nullProto', () => Object.create(null)],
    ['throwProxy', () => new Proxy({}, { get() { throw new Error('s-proxy'); } })],
  ]) {
    const mStealth = {
      schemaVersion: 2,
      nodes: [
        { id: 'OK', type: 'uml.Lifeline', label: 'OK' },
        { id: 'Bad', type: 'uml.Lifeline', label: 'Bad', props: stealth({}, 'represents', vf) },
      ],
      edges: [],
      views: [{ id: 'v', diagram: 'uml.sequence', nodeIds: ['OK', 'Bad'] }],
    };
    const out = write(mStealth);
    assert.match(out, /participant OK/, `${vn} stealth represents`);
    assert.doesNotMatch(out, /%% not written: the model/, `${vn} stealth represents:\n${out}`);
  }

  for (const [vn, vf] of [
    ['toString1', () => ({ toString: 1 })],
    ['sym', () => Symbol('sr-sym')],
    ['nullProto', () => Object.create(null)],
  ]) {
    const mSecond = {
      schemaVersion: 2,
      nodes: [
        { id: 'OK', type: 'uml.Lifeline', label: 'OK' },
        secondRead({ id: 'Bad', type: 'uml.Lifeline', label: 'Bad', props: secondRead({}, 'represents', vf) }, 'label', vf),
      ],
      edges: [],
      views: [{
        id: 'v',
        diagram: 'uml.sequence',
        nodeIds: ['OK', 'Bad'],
        edges: [
          { id: 'm1', type: 'uml.Message', from: 'OK', to: 'Bad', label: 'hi', props: secondRead({ sort: 'call' }, 'sort', vf) },
          { id: 'm2', type: 'uml.Message', from: 'Bad', to: 'OK', label: 're', props: secondRead({ sort: 'reply', replyTo: 'missing' }, 'replyTo', vf) },
        ],
      }],
    };
    const out2 = write(mSecond);
    assert.match(out2, /participant OK/, `${vn} secondRead`);
    assert.doesNotMatch(out2, /%% not written: the model/, `${vn} secondRead:\n${out2}`);
  }
});

test('audit 88 [20]: cyclic/missing fragment parents, duplicate operand ids, and invalid delete sorts are reported accurately', () => {
  const L = id => ({ id, type: 'uml.Lifeline', label: id });

  // (a1) Mutual fragment parent cycle with occurrences cuts a parent and names the cycle
  const mutual = {
    schemaVersion: 2,
    root: 'v',
    nodes: [L('A'), L('B')],
    edges: [],
    views: [{
      id: 'v',
      diagram: 'uml.sequence',
      nodeIds: ['A', 'B'],
      edges: [{ id: 'm1', type: 'uml.Message', from: 'A', to: 'B', label: 'hi', parent: 'f1.1', props: { sort: 'call' } }],
      fragments: [
        { id: 'f1', type: 'uml.CombinedFragment', parent: 'f2.1', props: { operator: 'opt' }, members: [{ id: 'f1.1', type: 'uml.InteractionOperand', label: '1' }] },
        { id: 'f2', type: 'uml.CombinedFragment', parent: 'f1.1', props: { operator: 'opt' }, members: [{ id: 'f2.1', type: 'uml.InteractionOperand', label: '2' }] },
      ],
    }],
  };
  const mutualTxt = write(mutual);
  assert.match(mutualTxt, /%% not written: f2: parent f1\.1, which is in a cycle of parents/, mutualTxt);
  assert.deepEqual(read(mutualTxt).report, [], mutualTxt);

  // (a2) Multi-operand self-cycle (f1.parent = f1.2) cuts the cycle rather than blaming occurrence run order
  const selfMulti = {
    schemaVersion: 2,
    root: 'v',
    nodes: [L('A'), L('B')],
    edges: [],
    views: [{
      id: 'v',
      diagram: 'uml.sequence',
      nodeIds: ['A', 'B'],
      edges: [
        { id: 'm1', type: 'uml.Message', from: 'A', to: 'B', label: 'one', parent: 'f1.1', props: { sort: 'call' } },
        { id: 'm2', type: 'uml.Message', from: 'B', to: 'A', label: 'two', parent: 'f1.2', props: { sort: 'async' } },
      ],
      fragments: [{
        id: 'f1',
        type: 'uml.CombinedFragment',
        parent: 'f1.2',
        props: { operator: 'alt' },
        members: [
          { id: 'f1.1', type: 'uml.InteractionOperand', label: 'yes' },
          { id: 'f1.2', type: 'uml.InteractionOperand', label: 'no' },
        ],
      }],
    }],
  };
  const selfTxt = write(selfMulti);
  assert.match(selfTxt, /%% not written: f1: parent f1\.2, which is in a cycle of parents/, selfTxt);
  assert.doesNotMatch(selfTxt, /not one run/, selfTxt);
  const selfBack = read(selfTxt);
  assert.deepEqual(selfBack.report, [], selfTxt);
  assert.deepEqual(selfBack.model.views[0].edges.map(e => [e.id, e.parent]), [['m1', 'f1.1'], ['m2', 'f1.2']]);

  // (a3) Missing/non-operand non-null parent on message or placed fragment warns clearly
  const missingParent = {
    schemaVersion: 2,
    root: 'v',
    nodes: [L('A'), L('B')],
    edges: [],
    views: [{
      id: 'v',
      diagram: 'uml.sequence',
      nodeIds: ['A', 'B'],
      edges: [
        { id: 'm1', type: 'uml.Message', from: 'A', to: 'B', label: 'hi', parent: 'ghost', props: { sort: 'call' } },
        { id: 'm2', type: 'uml.Message', from: 'B', to: 'A', label: 're', parent: 'f1.1', props: { sort: 'async' } },
      ],
      fragments: [{ id: 'f1', type: 'uml.CombinedFragment', parent: 'deadOp', props: { operator: 'opt' }, members: [{ id: 'f1.1', type: 'uml.InteractionOperand', label: 'x' }] }],
    }],
  };
  const missTxt = write(missingParent);
  assert.match(missTxt, /%% not written: m1: parent ghost, which is not an operand in this view/, missTxt);
  assert.match(missTxt, /%% not written: f1: parent deadOp, which is not an operand in this view/, missTxt);
  assert.deepEqual(read(missTxt).report, [], missTxt);

  // (b) Duplicate InteractionOperand id across fragments keeps first owner, warns, and omits duplicate hint
  const dupOp = {
    schemaVersion: 2,
    root: 'v',
    nodes: [L('A'), L('B')],
    edges: [],
    views: [{
      id: 'v',
      diagram: 'uml.sequence',
      nodeIds: ['A', 'B'],
      edges: [
        { id: 'm1', type: 'uml.Message', from: 'A', to: 'B', label: 'hi', parent: 'op1', props: { sort: 'call' } },
        { id: 'm2', type: 'uml.Message', from: 'B', to: 'A', label: 'yo', parent: 'op2', props: { sort: 'async' } },
      ],
      fragments: [
        { id: 'f1', type: 'uml.CombinedFragment', props: { operator: 'opt' }, members: [{ id: 'op1', type: 'uml.InteractionOperand', label: 'g1' }] },
        {
          id: 'f2',
          type: 'uml.CombinedFragment',
          props: { operator: 'alt' },
          members: [
            { id: 'op1', type: 'uml.InteractionOperand', label: 'g2' },
            { id: 'op2', type: 'uml.InteractionOperand', label: 'g3' },
            { id: 'op2', type: 'uml.InteractionOperand', label: 'g4' },
          ],
        },
      ],
    }],
  };
  const dupTxt = write(dupOp);
  assert.match(dupTxt, /%% not written: op1: duplicate operand id, written as /, dupTxt);
  assert.match(dupTxt, /%% not written: op2: duplicate operand id, written as /, dupTxt);
  assert.equal((dupTxt.match(/%% operand-id: op1\b/g) || []).length, 1, dupTxt);
  assert.equal((dupTxt.match(/%% id: op2\b/g) || []).length, 1, dupTxt);
  const dupBack = read(dupTxt);
  assert.deepEqual(dupBack.report, [], dupTxt);
  assert.equal(dupBack.model.views[0].edges.find(e => e.id === 'm1').parent, 'op1');
  assert.equal(dupBack.model.views[0].edges.find(e => e.id === 'm2').parent, 'op2');
  assert.equal(dupBack.model.views[0].fragments[0].id, 'f1');

  // (c1) Delete before later message and self-delete fall back to async without destroy; apart alt-branch delete stays valid
  const delModel = {
    schemaVersion: 2,
    root: 'v',
    nodes: [L('A'), L('B'), L('C')],
    edges: [],
    views: [{
      id: 'v',
      diagram: 'uml.sequence',
      nodeIds: ['A', 'B', 'C'],
      edges: [
        { id: 'mSelf', type: 'uml.Message', from: 'A', to: 'A', label: 'self', props: { sort: 'delete' } },
        { id: 'mDelEarly', type: 'uml.Message', from: 'A', to: 'B', label: 'bye', props: { sort: 'delete' } },
        { id: 'mAfter', type: 'uml.Message', from: 'A', to: 'B', label: 'hi', props: { sort: 'call' } },
        { id: 'mDelApart', type: 'uml.Message', from: 'A', to: 'C', label: 'drop', parent: 'alt1.1', props: { sort: 'delete' } },
        { id: 'mCallApart', type: 'uml.Message', from: 'A', to: 'C', label: 'keep', parent: 'alt1.2', props: { sort: 'call' } },
      ],
      fragments: [{
        id: 'alt1',
        type: 'uml.CombinedFragment',
        props: { operator: 'alt' },
        members: [
          { id: 'alt1.1', type: 'uml.InteractionOperand', label: 'fail' },
          { id: 'alt1.2', type: 'uml.InteractionOperand', label: 'ok' },
        ],
      }],
    }],
  };
  const delTxt = write(delModel);
  assert.doesNotMatch(delTxt, /destroy A/, delTxt);
  assert.doesNotMatch(delTxt, /destroy B/, delTxt);
  assert.match(delTxt, /destroy C\n\s*%% id: mDelApart/, delTxt);
  assert.match(delTxt, /%% not written: mSelf: sort delete: a lifeline does not delete itself, written as an async/, delTxt);
  assert.match(delTxt, /%% not written: mDelEarly: sort delete: a later message reaches B, written as an async/, delTxt);
  assert.doesNotMatch(delTxt, /%% not written: mDelApart/, delTxt);
  const delBack = read(delTxt);
  assert.deepEqual(delBack.report, [], delTxt);
  assert.deepEqual(
    delBack.model.views[0].edges.map(e => [e.id, e.props.sort]),
    [['mSelf', 'async'], ['mDelEarly', 'async'], ['mAfter', 'call'], ['mDelApart', 'delete'], ['mCallApart', 'call']],
  );
  assert.deepEqual(validate(delBack.model), []);
});

test('audit 89 [18]: writeMermaidSequence writes no [object Object]: a label, guard or represents that is not text is said', () => {
  const o = { a: 1 };
  const m = { schemaVersion: 2, nodes: [
    { id: 'A', type: 'uml.Lifeline', label: o, props: { represents: o } },
    { id: 'B', type: 'uml.Lifeline', label: 'B', props: { represents: ['x'] } },
    { id: 'C', type: 'uml.Lifeline', label: 7 }],
    edges: [{ id: 'm1', type: 'uml.Message', from: 'A', to: 'B', label: o, parent: 'f1.1', props: { sort: 'call' } },
      { id: 'm2', type: 'uml.Message', from: 'B', to: 'A', label: 5, parent: 'f2.1', props: { sort: 'async' } },
      { id: 'm3', type: 'uml.Message', from: 'B', to: 'A', label: 'x', parent: 'f2.2', props: { sort: 'async' } },
      { id: 'u1', type: 'uml.InteractionUse', label: o, props: { covers: ['A', 'B'] } }],
    views: [{ id: 'v', diagram: 'uml.sequence', nodeIds: ['A', 'B', 'C'], edges: ['m1', 'm2', 'm3', 'u1'],
      fragments: [{ id: 'f1', type: 'uml.CombinedFragment', props: { operator: 'opt' }, members: [{ id: 'f1.1', type: 'uml.InteractionOperand', label: o }] },
        { id: 'f2', type: 'uml.CombinedFragment', props: { operator: 'alt' }, members: [{ id: 'f2.1', type: 'uml.InteractionOperand', label: ['g'] }, { id: 'f2.2', type: 'uml.InteractionOperand', label: 'ok' }] }] }] };
  const out = write(m);
  assert.doesNotMatch(out, /object Object|^ *alt ./m, out);
  for (const line of ['m1: label {"a":1}, which is not text', 'u1: label {"a":1}, which is not text', 'f1.1: guard {"a":1}, which is not text',
    'f2.1: guard ["g"], which is not text', 'A: represents {"a":1}, which is not text', 'A: label {"a":1}, which is not text, read as its name',
    'B: represents ["x"], which is not text']) assert.ok(out.includes(`%% not written: ${line}\n`), `${line}\n${out}`);
  assert.match(out, /^ {2}participant C as 7$/m, out);
  assert.match(out, /^ {4}B-\)A: 5$/m, out);
  const back = read(out);
  assert.deepEqual(back.report, []);
  assert.ok(!JSON.stringify(back.model).includes('object Object'));
});

test('audit 90 [20]: writeMermaidSequence quotes non-text objects with jsonText across replyTo and sibling %% not written: diagnostics', () => {
  const o = { a: 1 };
  const m = { schemaVersion: 2, nodes: [
    { id: 'A', type: 'uml.Lifeline', label: 'A', props: { stereotypes: [o, 'extra'] } },
    { id: 'B', type: 'uml.Lifeline', label: 'B' }],
    edges: [
      { id: 'm0', type: 'uml.Message', from: 'B', to: 'A', label: 'call0', props: { sort: 'call' } },
      { id: 'm1', type: 'uml.Message', from: 'A', to: 'B', label: 'hi', props: { sort: 'reply', replyTo: o } },
      { id: 'c0', type: 'uml.Message', from: 'A', to: 'B', label: 'call1', props: { sort: 'call' } },
      { id: 'm2', type: 'uml.Message', from: 'B', to: 'A', label: 're', parent: o, props: { sort: 'reply', replyTo: ['c'] } },
      { id: 'm3', type: 'uml.Message', from: 'A', to: 'B', label: 's1', props: { sort: o } },
      { id: 'm4', type: 'uml.Message', from: 'A', to: 'B', label: 's2', props: { sort: 'bogus' } },
      { id: 'u1', type: 'uml.InteractionUse', label: 'use', props: { covers: ['A', 'B'], refersTo: o } }],
    views: [{ id: 'v', diagram: 'uml.sequence', nodeIds: ['A', 'B'], edges: ['m0', 'm1', 'c0', 'm2', 'm3', 'm4', 'u1'],
      fragments: [{ id: 'f1', type: 'uml.CombinedFragment', parent: o, props: { operator: 'opt' }, members: [{ id: 'f1.1', type: 'uml.InteractionOperand', label: 'ok' }] }] }] };
  const out = write(m);
  assert.doesNotMatch(out, /\[object Object\]/, out);
  for (const line of [
    'A: stereotype {"a":1}',
    'A: stereotype extra',
    'm1: replyTo {"a":1}, which is not an earlier call the reply goes back along',
    'm2: parent {"a":1}, which is not an operand in this view',
    'm2: replyTo ["c"], which is not an earlier call the reply goes back along',
    'm3: sort {"a":1}, written as a call',
    'm4: sort bogus, written as a call',
    'u1: refersTo {"a":1}',
    'f1: parent {"a":1}, which is not an operand in this view',
  ]) assert.ok(out.includes(`%% not written: ${line}\n`), `${line}\n${out}`);
  assert.equal(write({ views: [{ id: 'v', diagram: o }] }, 'v'), '%% not written: view v, a {"a":1} view, not a uml.sequence one\n');
  const back = read(out);
  assert.deepEqual(back.report, []);
  assert.ok(!JSON.stringify(back.model).includes('object Object'));
});
