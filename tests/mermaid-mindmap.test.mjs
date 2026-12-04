// The Mermaid mindmap reader and writer (notes/milestone-4a.md §8, 4a.5): read(write(model)) equals the model as one
// mindmap view shows it, ids included, for example 25 and 500 generated models; the file with every construct on
// Mermaid's mindmap page gives the pinned report (risks.md R1, R4), a tab counting one as Mermaid 12.3.0's lexer counts
// it; same source, same ids (R3); a size limit, 64 levels, hostile input read in linear time, never a throw (R2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readMermaidMindmap as read, writeMermaidMindmap as write } from '../src/readers/mermaid-mindmap.js';
import { validate } from '../lib/umlimator-all.js';
import { check, targets } from '../docs/diagrams/examples/check.mjs';

const text = p => readFileSync(new URL(p, import.meta.url), 'utf8');
const every = text('import/mindmap.mmd');
const example = JSON.parse(readFileSync(targets().find(([f]) => f === '25-mindmap.json')[1], 'utf8'));

// the model as one mindmap view shows it, which is what Mermaid's text carries: the shown topics, the view's id, title,
// nodes and sides
function project(m, viewId) {
  const v = m.views.find(x => x.id === viewId), ids = new Set(v.nodeIds), title = v.title ?? m.title;
  const present = Object.fromEntries(Object.entries(v.present || {}).filter(([id, p]) => ids.has(id) && p.side).map(([id, p]) => [id, { side: p.side }]));
  return { schemaVersion: 2, ...(title ? { title } : {}), root: v.id, nodes: m.nodes.filter(n => ids.has(n.id)), edges: [],
    views: [{ id: v.id, diagram: 'mindmap', ...(title ? { title } : {}), nodeIds: v.nodeIds, ...(Object.keys(present).length ? { present } : {}) }] };
}
const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const canon = m => ({ ...m, nodes: [...m.nodes].sort(byId) });
const core = m => validate(m).filter(p => p.level === 'error' && !p.rule); // a core error: a dangling parent, an id used twice, ...
const lines = r => r.report.map(x => `${x.line} ${x.status}: ${x.message}`);

test('read(write(model)) is example 25, ids and sides included, and nothing is reported', () => {
  const t = write(example), back = read(t);
  assert.deepEqual(back.report, [], t);
  assert.deepEqual(canon(back.model), canon(project(example, 'mm-plan')), t);
  assert.doesNotMatch(t, /not written/);
  assert.match(t, /^---\ntitle: Opening the bookshop\n---\n%% id: mm-plan\nmindmap\n {2}mm-opening\[Opening the bookshop\]\n {4}%% side: right\n {4}mm-catalogue\[Catalogue\]\n {6}mm-first-titles\[/);
  assert.match(t, /\n {4}%% side: left\n {4}mm-hosting\[Hosting\]\n {6}mm-on-gcp\[On Google Cloud\]\n {6}mm-on-azure\[On Azure\]\n {6}mm-on-aws\[On AWS\]\n$/);
  // ids the reader derives need no form of their own
  const plain = write({ schemaVersion: 2, nodes: [{ id: 'opening', type: 'mindmap.Topic', label: 'Opening' }, { id: 'the-catalogue', type: 'mindmap.Topic', label: 'The catalogue', parent: 'opening' }],
    edges: [], views: [{ id: 'mindmap', diagram: 'mindmap', nodeIds: ['opening', 'the-catalogue'] }] });
  assert.equal(plain, 'mindmap\n  Opening\n    The catalogue\n');
});

// a seeded generator of models in the subset: one root, at most 64 levels, nodeIds in pre-order
function rng(seed) { return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const pick = (r, a) => a[Math.floor(r() * a.length)];
const TEXT = ['Origins', 'Long history', 'Brackets [x] (y) {z}', 'Quotes "and" <angles>', 'two\nlines', 'hash #1 and #35; and #quot;', '<br> kept', '`ticks`', ' padded ', '',
  'mindmap', 'Mindmap ideas', '%% not a comment', ':::not a class', '::icon(no)', '))bang((', 'Ünïcode ❤', 'a, b: c', '-->', 'x', '**bold** _it_', 'three\nlines\nhere', '__proto__'];
const NAMES = ['a', 'root', 'x y', '__proto__', 'constructor', 'mindmap', 'Mind', '%%x', ':::c', 'a(b', 'topic', 'topic-2', 'é', 'a"b', 'a-b', 'origins', 'x', 'x-2', 't', 'hasOwnProperty'];
const SHAPES = ['circle', 'bang', 'hexagon', 'rounded', 'cloud'];
function generate(seed) {
  const r = rng(seed), used = new Set(), nodes = [];
  const take = (base, other) => { const id = base && !used.has(base) && r() < 0.8 ? base : other; used.add(id); return id; };
  const slug = s => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 60).replace(/^-+|-+$/g, '') || 'topic';
  const deep = r() < 0.1, count = deep ? 65 : 1 + Math.floor(r() * 14);
  for (let k = 0; k < count; k++) {
    const label = pick(r, TEXT), n = { id: take(r() < 0.4 ? slug(label) : pick(r, NAMES), `n${used.size}`), type: 'mindmap.Topic', label };
    if (k) { const p = deep ? nodes[k - 1] : pick(r, nodes.filter(x => x.depth < 64)); n.parent = p.id; n.depth = p.depth + 1; } else n.depth = 0;
    const mer = {};
    if (r() < 0.2) mer.shape = pick(r, SHAPES);
    if (r() < 0.15) mer.icon = pick(r, ['fa fa-book', 'mdi mdi-skull-outline']);
    if (r() < 0.15) mer.classes = pick(r, ['urgent', 'urgent large']);
    if (r() < 0.15) mer.markdown = true;
    if (Object.keys(mer).length) n.ext = { mermaid: mer };
    if (r() < 0.1) n.opensView = pick(r, ['checkout', 'a view']);
    nodes.push(n);
  }
  const kids = new Map(), order = [], stack = [nodes[0]];
  for (const n of nodes.slice(1)) { if (!kids.has(n.parent)) kids.set(n.parent, []); kids.get(n.parent).push(n); }
  while (stack.length) { const n = stack.pop(); order.push(n.id); stack.push(...(kids.get(n.id) || []).toReversed()); }
  const sides = [];
  for (const n of kids.get(nodes[0].id) || []) if (r() < 0.5) sides.push([n.id, { side: pick(r, ['left', 'right']) }]);
  const present = Object.fromEntries(sides); // a key __proto__ kept as a key
  const title = r() < 0.6 ? pick(r, ['Plan', 'Plan: a shop', "It's here", '---']) : undefined;
  const view = { id: pick(r, ['mindmap', 'plan', 'mm-plan', 'a b']), diagram: 'mindmap', ...(title ? { title } : {}), nodeIds: order, ...(Object.keys(present).length ? { present } : {}) };
  for (const n of nodes) delete n.depth;
  return { schemaVersion: 2, ...(title ? { title } : {}), root: view.id, nodes: nodes.sort(() => r() - 0.5), edges: [], views: [view] };
}

test('read(write(model)) equals the model, for 500 generated models of at most 64 levels and one root', () => {
  let hints = 0, quoted = 0, bare = 0, md = 0, deep = 0;
  for (let seed = 1; seed <= 500; seed++) {
    const m = generate(seed), t = write(m), back = read(t);
    hints += t.split('%% id:').length - 1; quoted += t.split('["').length - 1; md += t.split('"`').length - 1;
    bare += m.nodes.filter(n => !t.includes(`${n.id}[`)).length; deep += m.nodes.length === 65;
    assert.doesNotMatch(t, /%% not written/, `seed ${seed}\n${t}`);
    // what the model keeps under ext.mermaid is reported as kept, once per kind; nothing else
    assert.deepEqual(back.report.filter(x => !/^(a .+|::icon\(\): an icon|:::classes: a class) is kept, (not )?drawn/.test(x.message)), [], `seed ${seed}\n${t}`);
    assert.deepEqual(canon(back.model), canon(project(m, m.root)), `seed ${seed}\n${t}`);
    assert.deepEqual(core(back.model), [], `seed ${seed}`);
  }
  assert.ok(hints > 300 && quoted > 500 && bare > 300 && md > 200 && deep > 20, `${hints} hints, ${quoted} quoted, ${bare} bare, ${md} Markdown, ${deep} 64 deep`);
});

test("a file with every construct on Mermaid's mindmap page gives the pinned report (R1, R4); a tab counts one", () => {
  const r = read(every), m = r.model;
  assert.deepEqual(lines(r), [
    "4 skipped: front matter config.layout: Mermaid's configuration is not read",
    "9 skipped: a %%{init}%% directive: Mermaid's configuration is not read",
    '11 approximated: a circle (( )) is kept, drawn as a rounded box',
    '14 approximated: ::icon(): an icon is kept, not drawn',
    '29 approximated: a rounded rectangle ( ) is kept, drawn as a rounded box',
    '31 approximated: a bang )) (( is kept, drawn as a rounded box',
    '32 approximated: a cloud ) ( is kept, drawn as a rounded box',
    '33 approximated: a hexagon {{ }} is kept, drawn as a rounded box',
    '38 approximated: :::classes: a class is kept, not drawn',
    '42 approximated: a Markdown string is kept, drawn as plain text',
    '49 skipped: #nope;: an entity Mermaid does not know, kept as written',
    '50 approximated: "Unclosed quote: a quote is not closed, kept as written',
    '62 approximated: unclosed((shape: (( is not closed by )), read as text',
    '63 skipped: trailing: text after the topic is not read',
    '64 approximated: Second root: a second root, which Mermaid refuses: read as a topic with no parent',
  ]);
  const node = id => m.nodes.find(n => n.id === id), v = m.views[0];
  assert.deepEqual([m.title, v.id, v.title, m.root], ["Every construct on Mermaid's mindmap page", 'mindmap', "Every construct on Mermaid's mindmap page", 'mindmap']);
  assert.deepEqual(v.nodeIds, m.nodes.map(n => n.id)); // source order
  assert.deepEqual(check(m, 'mindmap'), []);
  assert.deepEqual(core(m), []);
  // the tree from the indents: a deeper indent of any size is a child; a tab counts one, so six tabs sit under four spaces
  assert.deepEqual(['origins', 'uses', 'creative-techniques', 'six-tabs-level-six', 'six-tabs-and-two-spaces', 'five-spaces-between-the-levels', 'hinted', 'second-root'].map(id => node(id).parent ?? null),
    ['root', 'on-automatic-creation', 'uses', 'unclear-indents', 'six-tabs-level-six', 'unclear-indents', 'root', null]);
  // shapes, icons, classes and Markdown kept under ext.mermaid; [ ] is the topic itself
  assert.deepEqual(['root', 'sq', 'rr', 'ci', 'bg', 'cl', 'hx', 'text-with-no-id', 'rounded-with-no-id'].map(id => node(id).ext?.mermaid.shape ?? null),
    ['circle', null, 'rounded', 'circle', 'bang', 'cloud', 'hexagon', null, 'rounded']);
  assert.deepEqual([node('long-history').ext, node('A').ext, node('B').ext, node('md2').ext], [{ mermaid: { icon: 'fa fa-book' } }, { mermaid: { classes: 'urgent large' } },
    { mermaid: { shape: 'rounded', icon: 'mdi mdi-skull-outline' } }, { mermaid: { markdown: true } }]);
  // text: <br>, Markdown over three lines, quotes and entities; an unknown one and an unclosed quote kept as written
  assert.deepEqual(['on-effectiveness-and-features', 'md', 'q1', 'q2', 'q3', 'q4', 'unclosed-shape', 'after'].map(id => node(id).label),
    ['On effectiveness\nand features', 'The **root** with\na second line\nUnicode works too: 🤓', 'A double quote:" and #hash', 'Angles <b> and & and ♥', 'Unknown #nope; kept',
      '"Unclosed quote', 'unclosed((shape', 'text']);
  // ids: a topic's own, a hint, else its words; a text read twice takes the next free
  assert.deepEqual(['hinted', 'origins-2', 'origins-3', 'text-with-no-id'].map(id => node(id).label), ['Hinted topic', 'Origins', 'Origins', 'Text with no id']);
  assert.deepEqual([v.present, node('left-side').opensView], [{ 'left-side': { side: 'left' } }, 'mindmap']);
  // written back: what it kept, as it came
  const t = write(m), back = read(t);
  assert.match(t, / {2}root\(\(mindmap\)\)\n/);
  assert.match(t, / {6}bg\)\)Bang\(\(\n {6}cl\)Cloud\(\n {6}hx\{\{Hexagon\}\}\n/);
  assert.match(t, / {6}B\(Another\)\n {6}::icon\(mdi mdi-skull-outline\)\n/);
  assert.match(t, / {6}A\[I am a topic\]\n {6}:::urgent large\n/);
  assert.match(t, / {6}md\["`The \*\*root\*\* with\na second line\nUnicode works too: 🤓`"\]\n/);
  assert.match(t, / {6}q1\["A double quote:#quot; and #35;hash"\]\n/);
  assert.match(t, / {4}%% side: left\n {4}%% opens: mindmap\n {4}Left side\n/);
  assert.match(t, /\n%% not written: second-root: a further root, which Mermaid refuses: it and what it holds\n$/);
  assert.deepEqual(back.model.nodes.map(n => n.id), m.nodes.map(n => n.id).filter(id => id !== 'second-root'));
});

test('the same source read twice gives the same ids (R3); an inserted topic renames only the later ones of its text', () => {
  assert.deepEqual(read(every), read(every));
  const ids = s => read(s).model.nodes.map(n => n.id);
  assert.deepEqual(ids('mindmap\n  Plan\n    Idea\n    Other\n    Idea\n'), ['plan', 'idea', 'other', 'idea-2']);
  assert.deepEqual(ids('mindmap\n  Plan\n    Idea\n    New\n    Other\n    Idea\n'), ['plan', 'idea', 'new', 'other', 'idea-2']);
  assert.deepEqual(ids('mindmap\n  Plan\n    Idea\n    Idea\n    Other\n    Idea\n'), ['plan', 'idea', 'idea-2', 'other', 'idea-3']);
  // a topic's own id is taken before text's: a later id[ ] keeps its id, the earlier text moves on
  const r = read('mindmap\n  Plan\n    Idea\n    idea[Named]\n    %% id: idea\n    Hinted\n');
  assert.deepEqual([r.model.nodes.map(n => n.id), lines(r)], [['plan', 'idea-2', 'idea', 'idea-3'], ['5 approximated: %% id: idea is taken, so it is idea-3']]);
});

test('the writer hangs a topic whose parent is hidden from its nearest shown ancestor, as the view draws it', () => {
  const T = (id, label, parent) => ({ id, type: 'mindmap.Topic', label, ...(parent ? { parent } : {}) });
  for (const nodeIds of [['r', 'a1', 'b'], ['a1', 'r', 'b']]) {
    const m = { schemaVersion: 2, nodes: [T('r', 'Root'), T('a', 'A', 'r'), T('a1', 'A1', 'a'), T('b', 'B', 'r')], views: [{ id: 'mindmap', diagram: 'mindmap', nodeIds }] };
    assert.equal(write(m), 'mindmap\n  r[Root]\n    A1\n    B\n');
  }
});

test('the writer names what Mermaid cannot hold and never writes it invalid', () => {
  const T = (id, parent, x = {}) => ({ id, type: 'mindmap.Topic', label: id, ...(parent ? { parent } : {}), ...x });
  const chain = Array.from({ length: 70 }, (_, k) => T(`c${k}`, k ? `c${k - 1}` : null));
  const m = { schemaVersion: 2, nodes: [...chain, T('lone'), T('under-lone', 'lone'), { id: 'card', label: 'x' }, T('p1', 'c0', { props: { a: 1 }, ext: { other: 1, mermaid: { shape: 'star', x: 1 } } })],
    edges: [{ id: 'e', type: 'flow.Flow', from: 'c0', to: 'c1' }], views: [{ id: 'mindmap', diagram: 'mindmap', nodeIds: ['c0', 'p1', ...chain.slice(1).map(n => n.id), 'lone', 'under-lone', 'card'] }] };
  const t = write(m), back = read(t);
  assert.deepEqual(t.split('\n').filter(l => l.startsWith('%% not written')), [
    '%% not written: card (undefined)',
    '%% not written: lone: a further root, which Mermaid refuses: it and what it holds',
    '%% not written: p1: shape star, which Mermaid\'s mindmap does not have',
    '%% not written: p1: its props',
    '%% not written: p1: its ext.other',
    '%% not written: p1: its ext.mermaid.x',
    '%% not written: c65: deeper than 64 levels, so it and what lies below it are written at level 64',
    '%% not written: e (flow.Flow): a mindmap has no lines']);
  // the deep ones hang at level 64, where the reader puts them too
  const parent = id => back.model.nodes.find(n => n.id === id).parent;
  assert.deepEqual(['c64', 'c65', 'c69'].map(parent), ['c63', 'c63', 'c63']);
  assert.deepEqual(lines(back), []); // written at level 64, they are read there, as siblings
  assert.deepEqual([write({}), write(m, 'nope'), write({ views: [{ id: 'f', diagram: 'flowchart' }] }, 'f')],
    ['%% not written: the model, which has no mindmap view\n', '%% not written: view nope, which the model does not have\n', '%% not written: view f, a flowchart view, not a mindmap one\n']);
});

const cpu = f => { const c = process.cpuUsage(), out = f(), u = process.cpuUsage(c); return [out, (u.user + u.system) / 1000]; };
const best = (f, n = 3) => { let [out, ms] = cpu(f); for (let i = 1; i < n; i++) ms = Math.min(ms, cpu(f)[1]); return [out, ms]; };

test('hostile input (§8.2) reads in under a second and never throws; over 1 MiB is refused (R2) (timed)', () => {
  const big = read('mindmap\n  ' + 'x'.repeat(1 << 20));
  assert.deepEqual([big.model.nodes, lines(big)], [[], ['1 skipped: the input is 1048586 characters, over the limit of 1048576: nothing read']]);
  const ladder = c => 'mindmap\n' + Array.from({ length: 1400 }, (_, k) => c.repeat(k) + `t${k}`).join('\n');
  const hostile = {
    'spaces 1,400 deep': ladder(' '), 'tabs 1,400 deep': ladder('\t'),
    '100,000 bare topics with one text': 'mindmap\n  root\n' + '    x\n'.repeat(100000),
    'a 64 KiB line of ( and )': 'mindmap\n  root\n    a' + '()'.repeat(32768), 'a 64 KiB line of (': 'mindmap\n  root\n    ' + '('.repeat(65536),
    'a 64 KiB line of ) and (': 'mindmap\n  root\n    ' + ')('.repeat(32768), 'an unclosed Markdown string': 'mindmap\n  root\n    a["`' + 'x\n'.repeat(100000),
    'unclosed quotes': 'mindmap\n  root\n' + '    a["x]\n'.repeat(80000), 'entities': 'mindmap\n  root\n    a["' + '#nope;#35;'.repeat(50000) + '"]',
  };
  for (const f of ['directives', 'proto', 'unclosed', 'crlf']) hostile[`tests/import/hostile/mindmap-${f}.mmd`] = text(`import/hostile/mindmap-${f}.mmd`);
  let worst = 0, worstWrite = 0;
  for (const [name, h] of Object.entries(hostile)) {
    assert.ok(h.length <= 1 << 20, `${name}: ${h.length}`);
    const [r, ms] = best(() => read(h));
    worst = Math.max(worst, ms);
    assert.ok(ms < 1000 && r.model.schemaVersion === 2 && r.model.nodes.length > 0, `${name}: read in ${ms} ms`);
    assert.ok(!r.report.some(x => /the reader failed/.test(x.message)), `${name}: the reader failed`);
    const w = best(() => write(r.model))[1];
    worstWrite = Math.max(worstWrite, w);
    assert.ok(w < 1000, `${name}: written in ${w} ms`);
  }
  console.log(`# hostile input: the slowest read ${worst.toFixed(0)} ms and the slowest write ${worstWrite.toFixed(0)} ms CPU, best of three (target and ceiling 1000 ms)`);
  // read to 64 levels, deeper lines at 64, one report item; through tabs as through spaces
  for (const c of [' ', '\t']) {
    const r = read(ladder(c)), depth = new Map();
    for (const n of r.model.nodes) depth.set(n.id, n.parent ? depth.get(n.parent) + 1 : 0);
    assert.deepEqual([r.model.nodes.length, Math.max(...depth.values()), depth.get('t1399'), r.model.nodes.find(n => n.id === 't1399').parent, lines(r)],
      [1400, 64, 64, 't63', ['67 approximated: deeper than 64 levels: read at level 64']]);
  }
  // 10,000 lines each a tab deeper hold 50 million characters, since a tab counts one: refused by size first
  assert.equal(10000 * 9999 / 2 > 1 << 20, true);
  const xs = read(hostile['100,000 bare topics with one text']).model.nodes;
  assert.deepEqual([xs.length, xs[1].id, xs[2].id, xs.at(-1).id], [100001, 'x', 'x-2', 'x-100000']);
  const proto = read(hostile['tests/import/hostile/mindmap-proto.mmd']);
  assert.deepEqual(proto.model.nodes.map(n => [n.id, n.label, n.parent ?? null]), [['proto', '__proto__', null], ['constructor', 'constructor', 'proto'],
    ['__proto__', 'hasOwnProperty', 'proto'], ['toString', '__proto__', 'proto'], ['valueOf', 'constructor', 'proto']]);
  assert.deepEqual(core(proto.model), []);
  assert.deepEqual(lines(read(hostile['tests/import/hostile/mindmap-directives.mmd'])), ["2 skipped: a %%{init}%% directive: Mermaid's configuration is not read",
    '4 skipped: #ent;: an entity Mermaid does not know, kept as written', '4 skipped: #99999999;: an entity Mermaid does not know, kept as written',
    '5 approximated: "An unclosed quote: a quote is not closed, kept as written']);
  assert.deepEqual(lines(read(hostile['tests/import/hostile/mindmap-unclosed.mmd'])), ['3 approximated: id((text: (( is not closed by )), read as text',
    '4 approximated: id2{{text}: {{ is not closed by }}, read as text', '5 approximated: ]closing first: ] opens no shape, read as text',
    '6 approximated: x))bang: )) is not closed by ((, read as text', '7 approximated: "["quote: [ is not closed by ], read as text']);
  // an unclosed Markdown string is its one line, read as text; the lines after it are read as they are
  const md = read('mindmap\n  root\n    a["`open\n    b\n    c\n');
  assert.deepEqual([md.model.nodes.map(n => [n.id, n.parent ?? null]), lines(md)],
    [[['root', null], ['a-open', 'root'], ['b', 'root'], ['c', 'root']], ['3 approximated: a["`open: ["` is not closed by `"], read as text']]);
  // 100,000 lines, like the bare topics: enough to show the reader and the writer are linear, with room under the
  // ceiling on a CI runner slower than a laptop (300,000 lines wrote in about half of it on a laptop; audit 48)
  assert.equal(read(hostile['an unclosed Markdown string']).model.nodes.length, 100001);
  // a side on a topic whose id is __proto__ is kept and written back; a carriage return in a label is reported
  const side = read('mindmap\n  root\n    %% side: left\n    __proto__[x]\n');
  assert.deepEqual([Object.entries(side.model.views[0].present), side.report], [[['__proto__', { side: 'left' }]], []]);
  assert.match(write(side.model), /%% side: left\n {4}__proto__\[x\]/);
  assert.match(write({ schemaVersion: 2, nodes: [{ id: 'a', type: 'mindmap.Topic', label: 'a\r\nb' }], edges: [], views: [{ id: 'v', diagram: 'mindmap', nodeIds: ['a'] }] }),
    /%% not written: a: a carriage return in its label, written as a line break/);
  const crlf = read(hostile['tests/import/hostile/mindmap-crlf.mmd']);
  assert.deepEqual([crlf.report, crlf.model.nodes.map(n => [n.id, n.parent ?? null])],
    [[], [['root', null], ['one-tab', 'root'], ['space-then-tab', 'one-tab'], ['two', 'one-tab'], ['four-spaces', 'two']]]);
  // §11: 5,000 topics read and written, against 100 ms
  const m = read('mindmap\n  root\n' + Array.from({ length: 4999 }, (_, k) => '  '.repeat(2 + (k % 8)) + `Topic ${k} [x]`).join('\n')).model;
  const [t, w] = best(() => write(m)), r = best(() => read(t))[1];
  assert.equal(read(t).model.nodes.length, 5000);
  console.log(`# 5,000 topics: read ${r.toFixed(0)} ms, written ${w.toFixed(0)} ms CPU, best of three (target 100 ms, ceiling 1000 ms)`);
  assert.ok(r < 1000 && w < 1000);
});

test('malformed input is reported, never thrown', () => {
  for (const x of [null, 42, {}, '', 'flowchart TD\nA-->B', '---\ntitle: x\n', 'mindmap', 'mindmap\n::icon(x)\n:::c\n', 'mindmap\n  a[\n  ((\n  "`\n  ]\n  %% id:\n  %% side: up\n']) {
    const r = read(x);
    assert.ok(Array.isArray(r.report) && r.model.schemaVersion === 2 && r.model.views[0].diagram === 'mindmap', String(x));
    assert.ok(!r.report.some(y => /the reader failed/.test(y.message)), `${String(x)}: the reader failed`);
  }
  assert.deepEqual(lines(read('flowchart TD\nA-->B')), ['1 skipped: not a Mermaid mindmap: nothing read']);
  assert.deepEqual(lines(read('mindmap\n::icon(x)\n:::c\n  a\n')), ['2 skipped: ::icon(x): no topic above it', '3 skipped: :::c: no topic above it']);
  assert.deepEqual(lines(read('mindmap\n  a\n  %% side: up\n  %% opens: v\n')), ['3 skipped: %% side: up: a side is left or right', '4 skipped: %% opens: v: no topic below it takes it']);
  const arrow = read('%% id: a->b\nmindmap\n  x->y[t]\n');
  assert.deepEqual([arrow.model.root, arrow.model.nodes[0].id, lines(arrow)],
    ['a-b', 'x-y', ['1 approximated: %% id: a->b: an id holds no "->", so the view is a-b', '3 approximated: topic x->y: an id holds no "->", so it is x-y']]);
});

test('#constructor; is an entity Mermaid does not know, kept as written, not Object.prototype\'s (audit 3)', () => {
  const { model, report } = read('mindmap\n  root\n    a["x #constructor; y"]\n');
  assert.deepEqual([model.nodes.find(n => n.id === 'a').label, report.map(r => r.message)], ['x #constructor; y', ['#constructor;: an entity Mermaid does not know, kept as written']]);
});

test('a blank %% opens:, %% id: or %% side: is no hint, and is said (audit 19)', () => {
  for (const k of ['opens', 'id', 'side']) {
    const { model, report } = read(`mindmap\n  root\n    %% ${k}:\n    a`);
    assert.ok(!JSON.stringify(model).match(/"(id|opensView|side)":""/), k);
    assert.equal(model.nodes.find(n => n.label === 'a').opensView, undefined);
    assert.deepEqual(report.map(r => r.message), [`%% ${k}: holds nothing: not read`]);
  }
});

test('audit 24: an id derived from a topic, and a report quoting the source, are never cut between the halves of an astral letter (all seven readers)', async () => {
  for (const n of [58, 59, 60]) { // the letter's first half at the 59th, 60th or 61st unit: a cut at 60 falls inside it once
    const { model } = read('mindmap\n  ' + 'a'.repeat(n) + '\u{1D400}\u{1D401} topic\n');
    assert.ok(model.nodes[0].id.isWellFormed(), `${n}: ${model.nodes[0].id}`);
    assert.ok(model.nodes[0].id.startsWith('a'.repeat(Math.min(n, 59))));
  }
  const L = 'x'.repeat(56) + '\u{1D400} more words here'; // the letter's first half at the 57th unit, where a report's quote is cut
  const bodies = { class: `classDiagram\n  ${L} %% ?? ::`, state: `stateDiagram-v2\n  ${L} --> `, sequence: `sequenceDiagram\n  ${L}`,
    flowchart: `flowchart LR\n  ${L} -->`, er: `erDiagram\n  ${L}`, requirement: `requirementDiagram\n  ${L}`, mindmap: `mindmap\n  root\n${L}` };
  for (const [kind, body] of Object.entries(bodies)) {
    const M = await import(`../src/readers/mermaid-${kind}.js`), rd = Object.values(M).find(f => f.name.startsWith('read'));
    const { report } = rd(body);
    assert.ok(report.length && report.every(r => r.message.isWellFormed() && r.message.includes('x'.repeat(56) + '...')), `${kind}: ${JSON.stringify(report)}`);
  }
});

test('a shape\'s "string" and bare text run over line breaks to the closer, as Mermaid\'s lexer reads them; a stop that is not the closer is read as before (audit 49)', () => {
  const tree = r => r.model.nodes.map(n => [n.id, n.label, n.parent ?? null]);
  const r = read('mindmap\n  root\n    a["first\nsecond"]\n    b\n    c[x\ny]\n    d\n    e((round\n      text))\n    f{{six\nsides}} tail\n');
  assert.deepEqual(tree(r), [['root', 'root', null], ['a', 'first\nsecond', 'root'], ['b', 'b', 'root'], ['c', 'x\ny', 'root'], ['d', 'd', 'root'],
    ['e', 'round\n      text', 'root'], ['f', 'six\nsides', 'root']]);
  assert.deepEqual(lines(r), ['9 approximated: a circle (( )) is kept, drawn as a rounded box', '11 skipped: tail: text after the topic is not read',
    '11 approximated: a hexagon {{ }} is kept, drawn as a rounded box']);
  // read back as written: the line break is <br>
  assert.deepEqual(tree(read(write(r.model))), tree(r));
  // Mermaid refuses these: a ( before the ], a quote closed before something other than ], no closer at all; each read on its line, as before
  assert.deepEqual(tree(read('mindmap\n  root\n    c[x (z\ny]\n')), [['root', 'root', null], ['c-x-z', 'c[x (z', 'root'], ['y', 'y]', null]]);
  assert.deepEqual(tree(read('mindmap\n  root\n    c["x]\n    d["y"]\n')), [['root', 'root', null], ['c', '"x', 'root'], ['d', 'y', 'root']]);
  assert.deepEqual(tree(read('mindmap\n  root\n    c[x\n    d\n')), [['root', 'root', null], ['c-x', 'c[x', 'root'], ['d', 'd', 'root']]);
});

test('a %% comment line inside a shape\'s "string", Markdown string or bare text over lines is taken out, as Mermaid\'s cleanupComments does before it parses, its stops not counted, and said (audit 51)', () => {
  const r = read('mindmap\n  root\n    a["first\n    %% a "] x\n    second"]\n    b["`one\n    %% two`"]\n    three`"]\n    c(x\n    %% y)\n    z)\n');
  assert.deepEqual(r.model.nodes.map(n => [n.label, n.parent ?? null]), [['root', null], ['first\n    second', 'root'], ['one\n    three', 'root'], ['x\n    z', 'root']]);
  assert.deepEqual(r.report.filter(x => x.message.startsWith('a %%')).map(x => [x.line, x.status, x.message]), [[4, 'approximated', 'a %% line inside a "string" is a comment to Mermaid, which takes it out first: not read'], [7, 'approximated', 'a %% line inside a "string" is a comment to Mermaid, which takes it out first: not read'], [10, 'approximated', 'a %% line inside a "string" is a comment to Mermaid, which takes it out first: not read']]);
});

test('(- opens a topic Mermaid draws with no border, as does -) opening a line: read without the dash, said; a rounded topic whose text starts with - is written quoted (audit 54)', () => {
  // Mermaid 12's mindmap lexer: (- and -) are openers, getType gives no border; t(-5 C) is the topic "5 C", w((-z)) a circle "-z"
  const r = read('mindmap\n  root\n    t(-5 C)\n    u(-x)\n    -)y)\n    v(-"q")\n    w((-z))\n');
  assert.deepEqual(r.model.nodes.map(n => [n.id, n.label, n.ext?.mermaid?.shape ?? null]), [['root', 'root', null], ['t', '5 C', null], ['u', 'x', null], ['y', 'y', null], ['v', 'q', null], ['w', '-z', 'circle']]);
  assert.deepEqual(r.report.map(x => [x.line, x.message]), [[3, '(- opens a topic Mermaid draws with no border: read as a plain topic'],
    [5, '-) opens a topic Mermaid draws with no border: read as a plain topic'], [7, 'a circle (( )) is kept, drawn as a rounded box']]);
  const m = { schemaVersion: 2, root: 'mindmap', nodes: [{ id: 'root', type: 'mindmap.Topic', label: 'root' },
    ...['-5 C', '-', '--x-'].map((label, k) => ({ id: `t${k}`, type: 'mindmap.Topic', label, parent: 'root', ext: { mermaid: { shape: 'rounded' } } })),
    ...['-c', '-h', '-b'].map((label, k) => ({ id: `s${k}`, type: 'mindmap.Topic', label, parent: 'root', ext: { mermaid: { shape: ['cloud', 'hexagon', 'bang'][k] } } }))],
  edges: [], views: [{ id: 'mindmap', diagram: 'mindmap', nodeIds: ['root', 't0', 't1', 't2', 's0', 's1', 's2'] }] };
  const out = write(m);
  assert.deepEqual(out.split('\n').slice(2, 8), ['    t0("-5 C")', '    t1("-")', '    t2("--x-")', '    s0)-c(', '    s1{{-h}}', '    s2))-b((']);
  const back = read(out);
  assert.deepEqual(back.model.nodes.map(n => [n.id, n.label, n.ext?.mermaid?.shape]), m.nodes.map(n => [n.id, n.label, n.ext?.mermaid?.shape]));
});

test('audit 82 [22]: unclosed brackets and quotes before a long closer line scan in linear time (timed)', () => {
  const cases = [
    (n, w) => `mindmap\n  root\n${'    node[text\n'.repeat(n)}${' '.repeat(w)})`,
    (n, w) => `mindmap\n  root\n${'    node{{text\n'.repeat(n)}${' '.repeat(w)}}`,
    (n, w) => `mindmap\n  root\n${'    node["text\n'.repeat(n)}${' '.repeat(w)}"`,
  ];
  const measure = (n, w) => {
    const texts = cases.map(fn => fn(n, w));
    let best = Infinity;
    for (let run = 0; run < 3; run++) {
      const t0 = performance.now();
      for (const s of texts) {
        const r = read(s);
        assert.ok(r.model.nodes.length >= n, 'every unclosed line still read');
      }
      best = Math.min(best, performance.now() - t0);
    }
    return best;
  };
  measure(40, 1000);
  const quarter = measure(300, 16000), full = measure(1200, 64000);
  assert.ok(full < 10 * Math.max(quarter, 2), `four times lines and width took ${(full / Math.max(quarter, 2)).toFixed(1)}x (${quarter.toFixed(1)} ms vs ${full.toFixed(1)} ms)`);
  // valid multi-line closers still close cleanly
  const multi = read('mindmap\n  root\n    a["line 1\n    line 2"]\n    b{{hex 1\n    hex 2}}\n');
  assert.deepEqual(multi.model.nodes.map(n => n.label), ['root', 'line 1\n    line 2', 'hex 1\n    hex 2']);
  assert.deepEqual(multi.report, [{ line: 5, status: 'approximated', message: 'a hexagon {{ }} is kept, drawn as a rounded box' }]);
});

test('audit 82 [25]: writeMermaidMindmap warns on empty, whitespace, padded, or non-string view.id and skips omitted view.id', () => {
  const base = id => ({ schemaVersion: 2, nodes: [{ id: 'root', type: 'mindmap.Topic', label: 'Root' }], edges: [], views: [{ ...(id !== undefined ? { id } : {}), diagram: 'mindmap', nodeIds: ['root'] }] });
  for (const id of ['', '  ', ' pad ', 42]) {
    const out = write(base(id));
    assert.doesNotMatch(out, /^%% id:/m, `bad view.id ${JSON.stringify(id)} must not emit %% id:`);
    assert.match(out, /%% not written: .*the view's id/, `bad view.id ${JSON.stringify(id)} must warn`);
  }
  const omitted = write(base(undefined));
  assert.doesNotMatch(omitted, /^%% id:/m);
  assert.doesNotMatch(omitted, /%% not written:/);
});

test('audit 83 [24]: writeMermaidMindmap refuses view.id and topic.id holding -> while keeping opensView', () => {
  const m = {
    schemaVersion: 2,
    nodes: [
      { id: 'root', type: 'mindmap.Topic', label: 'Root', opensView: 'other->view' },
      { id: 't->1', type: 'mindmap.Topic', label: 'Bad', parent: 'root' },
    ],
    edges: [],
    views: [{ id: 'v->1', diagram: 'mindmap', nodeIds: ['root', 't->1'] }],
  };
  const out = write(m);
  assert.doesNotMatch(out, /^%% id: v->1/m);
  assert.doesNotMatch(out, /^\s*t->1\[/m);
  assert.doesNotMatch(out, /^\s*%% id: t->1/m);
  assert.match(out, /%% opens: other->view/);
  assert.match(out, /%% not written: v->1: the view's id/);
  assert.match(out, /%% not written: t->1 \(mindmap\.Topic\)/);
  assert.deepEqual(read(out).report, []);
});

test('audit 85 [23]: writeMermaidMindmap normalizes CR and escapes %% lines in markdown topics', () => {
  const m = {
    schemaVersion: 2,
    nodes: [
      { id: 'root', type: 'mindmap.Topic', label: 'Root' },
      { id: 'cr_topic', type: 'mindmap.Topic', parent: 'root', label: 'line1\rline2', ext: { mermaid: { markdown: true } } },
      { id: 'crlf_topic', type: 'mindmap.Topic', parent: 'root', label: 'line1\r\nline2', ext: { mermaid: { markdown: true } } },
      { id: 'pct_topic', type: 'mindmap.Topic', parent: 'root', label: 'first\n%% secret line\nlast', ext: { mermaid: { markdown: true } } },
      { id: 'indent_pct', type: 'mindmap.Topic', parent: 'root', label: 'first\n  \t%% indented\nlast', ext: { mermaid: { markdown: true } } },
      { id: 'blank_pct', type: 'mindmap.Topic', parent: 'root', label: 'first\n\n%% after blank\nlast', ext: { mermaid: { markdown: true } } },
      { id: 'end_pct', type: 'mindmap.Topic', parent: 'root', label: 'first\n%%', ext: { mermaid: { markdown: true } } },
      { id: 'consec_pct', type: 'mindmap.Topic', parent: 'root', label: 'first\n%%\n%%\nlast', ext: { mermaid: { markdown: true } } },
      { id: 'cr_pct', type: 'mindmap.Topic', parent: 'root', label: 'first\r%% after cr\rlast', ext: { mermaid: { markdown: true } } },
      { id: 'lit_ent', type: 'mindmap.Topic', parent: 'root', label: 'first\n#37;% literal', ext: { mermaid: { markdown: true } } },
    ],
    edges: [],
    views: [{ id: 'v', diagram: 'mindmap', nodeIds: ['root', 'cr_topic', 'crlf_topic', 'pct_topic', 'indent_pct', 'blank_pct', 'end_pct', 'consec_pct', 'cr_pct', 'lit_ent'] }],
  };
  const out = write(m);
  assert.equal(/\r/.test(out), false, 'writeMermaidMindmap must emit no raw CR');
  assert.match(out, /%% not written: cr_topic: a carriage return in its label, written as a line break/);
  assert.match(out, /%% not written: crlf_topic: a carriage return in its label, written as a line break/);
  assert.match(out, /%% not written: cr_pct: a carriage return in its label, written as a line break/);
  assert.doesNotMatch(out, /%% not written: pct_topic/);

  const back = read(out);
  assert.deepEqual(back.report, [{ line: 4, status: 'approximated', message: 'a Markdown string is kept, drawn as plain text' }], out);
  const byId = Object.fromEntries(back.model.nodes.map(n => [n.id, n.label]));
  assert.equal(byId.cr_topic, 'line1\nline2');
  assert.equal(byId.crlf_topic, 'line1\nline2');
  assert.equal(byId.pct_topic, 'first\n%% secret line\nlast');
  assert.equal(byId.indent_pct, 'first\n  \t%% indented\nlast');
  assert.equal(byId.blank_pct, 'first\n\n%% after blank\nlast');
  assert.equal(byId.end_pct, 'first\n%%');
  assert.equal(byId.consec_pct, 'first\n%%\n%%\nlast');
  assert.equal(byId.cr_pct, 'first\n%% after cr\nlast');
  assert.equal(byId.lit_ent, 'first\n#37;% literal');
});

test('audit 85 [25]: readMermaidMindmap handles standalone CR and mixed CR/CRLF/LF line endings', () => {
  const lf = '---\ntitle: Mind CR\n---\nmindmap\n  root\n    child\n    multi["line 1\n    line 2"]\n    md["`a\n    b`"]';
  const cr = lf.replaceAll('\n', '\r');
  const mixed = '---\r\ntitle: Mind CR\r---\rmindmap\r\n  root\r    child\n    multi["line 1\r    line 2"]\r\n    md["`a\r    b`"]\r';
  const base = read(lf);
  for (const input of [cr, mixed]) {
    const got = read(input);
    assert.deepEqual(got.model, base.model);
    assert.deepEqual(got.report, base.report);
  }
});

test('audit 86 [15]: writeMermaidMindmap survives Proxy models, prototype getters, and unprobed Proxy traps', () => {
  const proxyBomb = new Proxy({}, { get() { throw new Error('proxy boom'); } });
  class BadNode { get id() { throw new Error('node id boom'); } }
  class BadView { constructor(d) { this._d = d; } get diagram() { return this._d; } get id() { throw new Error('view id boom'); } }
  const idProxy = new Proxy({}, { get(t, k) { if (k === 'id') throw new Error('id proxy boom'); return t[k]; } });
  const unprobedExt = new Proxy({}, {
    get(t, k) { if (k === 'mermaid') throw new Error('mermaid ext boom'); return t[k]; },
  });
  let reads = 0;
  const secondReadProxy = new Proxy({ id: 'OK', type: 'mindmap.Topic', label: 'OK' }, {
    get(t, k) { if (k === 'label' && ++reads > 1) throw new Error('second read boom'); return t[k]; },
  });

  assert.equal(typeof write(proxyBomb), 'string');
  assert.equal(typeof write({ schemaVersion: 2, nodes: [new BadNode()], edges: [], views: [{ id: 'v', diagram: 'mindmap', nodeIds: [] }] }), 'string');
  assert.equal(typeof write({ schemaVersion: 2, nodes: [], edges: [], views: [new BadView('mindmap')] }), 'string');

  for (const hostile of [new BadNode(), idProxy]) {
    const out = write({ schemaVersion: 2, nodes: [{ id: 'OK', type: 'mindmap.Topic', label: 'OK' }, hostile], edges: [], views: [{ id: 'v', diagram: 'mindmap', nodeIds: ['OK'] }] });
    assert.match(out, /OK/);
  }
  const scrubbed = write({ schemaVersion: 2, nodes: [{ id: 'OK', type: 'mindmap.Topic', label: 'OK', ext: unprobedExt }], edges: [], views: [{ id: 'v', diagram: 'mindmap', nodeIds: ['OK'] }] });
  assert.match(scrubbed, /OK/);
  assert.doesNotMatch(scrubbed, /%% not written: the model/);
  const caught = write({ schemaVersion: 2, nodes: [secondReadProxy], edges: [], views: [{ id: 'v', diagram: 'mindmap', nodeIds: ['OK'] }] });
  assert.match(caught, /^%% not written: the model \(second read boom\)/);
});

test('audit 86 [13]: unclosed or mismatched Markdown topic does not disable subsequent multiline Markdown topics', () => {
  const afterMismatched = read([
    'mindmap',
    '  root',
    '    a("`oops`"',
    '    b("`hello',
    '      world`")',
  ].join('\n'));
  assert.deepEqual(
    afterMismatched.model.nodes.map(n => ({ id: n.id, parent: n.parent ?? null, label: n.label, ext: n.ext })),
    [
      { id: 'root', parent: null, label: 'root', ext: undefined },
      { id: 'a-oops', parent: 'root', label: 'a("`oops`"', ext: undefined },
      { id: 'b', parent: 'root', label: 'hello\n      world', ext: { mermaid: { shape: 'rounded', markdown: true } } },
    ],
  );
  assert.deepEqual(lines(afterMismatched), [
    '3 approximated: a("`oops`": ("` is not closed by `"), read as text',
    '4 approximated: a rounded rectangle ( ) is kept, drawn as a rounded box',
    '4 approximated: a Markdown string is kept, drawn as plain text',
  ]);

  const afterMultilineMissing = read([
    'mindmap',
    '  root',
    '    a("`line1',
    '      line2`"',
    '    b("`hello',
    '      world`")',
  ].join('\n'));
  assert.deepEqual(
    afterMultilineMissing.model.nodes.map(n => ({ id: n.id, parent: n.parent ?? null, label: n.label, ext: n.ext })),
    [
      { id: 'root', parent: null, label: 'root', ext: undefined },
      { id: 'a-line1', parent: 'root', label: 'a("`line1', ext: undefined },
      { id: 'line2', parent: 'a-line1', label: 'line2`"', ext: undefined },
      { id: 'b', parent: 'root', label: 'hello\n      world', ext: { mermaid: { shape: 'rounded', markdown: true } } },
    ],
  );
  assert.deepEqual(lines(afterMultilineMissing), [
    '3 approximated: a("`line1: ("` is not closed by `"), read as text',
    '5 approximated: a rounded rectangle ( ) is kept, drawn as a rounded box',
    '5 approximated: a Markdown string is kept, drawn as plain text',
  ]);

  const shapesAfter = read([
    'mindmap',
    '  root',
    '    a["`bad1',
    '      bad2`")',
    '    b["`hello',
    '      world`"]',
    '    c(("`circle',
    '      two`"))',
    '    d{{"`hex',
    '      two`"}}',
    '    e)"`cloud',
    '      two`"(',
  ].join('\n'));
  const shapeById = Object.fromEntries(shapesAfter.model.nodes.map(n => [n.id, n]));
  assert.deepEqual([shapeById.b.label, shapeById.b.ext], ['hello\n      world', { mermaid: { markdown: true } }]);
  assert.deepEqual([shapeById.c.label, shapeById.c.ext], ['circle\n      two', { mermaid: { shape: 'circle', markdown: true } }]);
  assert.deepEqual([shapeById.d.label, shapeById.d.ext], ['hex\n      two', { mermaid: { shape: 'hexagon', markdown: true } }]);
  assert.deepEqual([shapeById.e.label, shapeById.e.ext], ['cloud\n      two', { mermaid: { shape: 'cloud', markdown: true } }]);

  const withCommentAfter = read([
    'mindmap',
    '  root',
    '    a("`oops`"',
    '    b["`open',
    '      bad`"',
    '    c("`single`"',
    '    d("`first',
    '      %% hidden comment',
    '      second`")',
  ].join('\n'));
  const dNode = withCommentAfter.model.nodes.find(n => n.id === 'd');
  assert.equal(dNode.label, 'first\n      second');
  assert.deepEqual(dNode.ext, { mermaid: { shape: 'rounded', markdown: true } });
  assert.ok(withCommentAfter.report.some(r => r.line === 8 && r.message.startsWith('a %% line inside a "string"')));

  const eofUnclosed = read('mindmap\n  root\n    a["`open\n    b\n    c\n');
  assert.deepEqual(eofUnclosed.model.nodes.map(n => [n.id, n.parent ?? null]), [['root', null], ['a-open', 'root'], ['b', 'root'], ['c', 'root']]);
  assert.deepEqual(lines(eofUnclosed), ['3 approximated: a["`open: ["` is not closed by `"], read as text']);
});

test('audit 86 [13]: repeated unclosed Markdown topics before a mismatched closer scan in linear time (timed)', () => {
  const make = n => 'mindmap\n  root\n' + '    a("`open\n'.repeat(n) + '    x`"]\n';
  const measure = n => {
    const s = make(n);
    let best = Infinity;
    for (let run = 0; run < 3; run++) {
      const t0 = performance.now();
      const r = read(s);
      best = Math.min(best, performance.now() - t0);
      assert.ok(r.model.nodes.length >= n);
    }
    return best;
  };
  measure(50);
  const quarter = measure(1500), full = measure(6000);
  assert.ok(full < 10 * Math.max(quarter, 2), `four times lines took ${(full / Math.max(quarter, 2)).toFixed(1)}x (${quarter.toFixed(1)} ms vs ${full.toFixed(1)} ms)`);
});

test('audit 88 [22]: writeMermaidMindmap reports self-parented and hidden-cycle topics as cyclic instead of writing them as roots', () => {
  const loneSelf = write({
    schemaVersion: 2,
    root: 'v',
    nodes: [{ id: 'self', type: 'mindmap.Topic', label: 'Self', parent: 'self' }],
    edges: [],
    views: [{ id: 'v', diagram: 'mindmap', nodeIds: ['self'] }],
  });
  assert.doesNotMatch(loneSelf, /^\s*self\[Self\]/m, loneSelf);
  assert.match(loneSelf, /%% not written: self: in a cycle of parents, so no root holds it/, loneSelf);

  const mixed = write({
    schemaVersion: 2,
    root: 'v',
    nodes: [
      { id: 'r', type: 'mindmap.Topic', label: 'Root', parent: null },
      { id: 'self', type: 'mindmap.Topic', label: 'Self', parent: 'self' },
      { id: 'c1', type: 'mindmap.Topic', label: 'C1', parent: 'c2' },
      { id: 'c2', type: 'mindmap.Topic', label: 'C2', parent: 'c1' },
      { id: 'shownH', type: 'mindmap.Topic', label: 'ShownH', parent: 'hid1' },
      { id: 'hid1', type: 'mindmap.Topic', label: 'Hid1', parent: 'shownH' },
      { id: 'shownH2', type: 'mindmap.Topic', label: 'ShownH2', parent: 'hidA' },
      { id: 'hidA', type: 'mindmap.Topic', label: 'HidA', parent: 'hidB' },
      { id: 'hidB', type: 'mindmap.Topic', label: 'HidB', parent: 'hidA' },
    ],
    edges: [],
    views: [{ id: 'v', diagram: 'mindmap', nodeIds: ['r', 'self', 'c1', 'c2', 'shownH', 'shownH2'] }],
  });
  assert.match(mixed, /^ {2}r\[Root\]\n/m, mixed);
  for (const id of ['self', 'c1', 'c2', 'shownH', 'shownH2']) {
    assert.match(mixed, new RegExp(`%% not written: ${id}: in a cycle of parents, so no root holds it`), mixed);
    assert.doesNotMatch(mixed, new RegExp(`%% not written: ${id}: a further root`), mixed);
  }
});

test('audit 89 [17]: writeMermaidMindmap escapes %% after Unicode whitespace in markdown topics, so they read back whole', () => {
  const labels = {
    nbsp_end: 'line1\n\u00a0%% comment', emsp_end: 'line1\n\u2003%% comment', ideo_end: 'line1\n\u3000%% comment',
    ls_end: 'line1\n\u2028%% comment', nbsp_middle: 'line1\n\u00a0%% mid\nline3', mixed_ws: 'a\n \u00a0\t\ufeff%% x\nb',
  };
  const ids = Object.keys(labels);
  const m = {
    schemaVersion: 2,
    nodes: [{ id: 'root', type: 'mindmap.Topic', label: 'Root' }, ...ids.map(id => ({ id, type: 'mindmap.Topic', parent: 'root', label: labels[id], ext: { mermaid: { markdown: true } } }))],
    edges: [],
    views: [{ id: 'v', diagram: 'mindmap', nodeIds: ['root', ...ids] }],
  };
  const out = write(m);
  assert.doesNotMatch(out, /\n\s*%%(?! id:| not written:)/, out);
  const back = read(out);
  assert.deepEqual(back.report, [{ line: 4, status: 'approximated', message: 'a Markdown string is kept, drawn as plain text' }], out);
  const byId = Object.fromEntries(back.model.nodes.map(n => [n.id, n.label]));
  for (const id of ids) assert.equal(byId[id], labels[id], id);
});

test('audit 90 [17, 18]: writeMermaidMindmap isolates stealth Proxy ext.mermaid, markdown, and classes without discarding valid sibling topics', () => {
  const stealth = (hidden, valFn) => new Proxy({}, {
    ownKeys: () => [],
    getOwnPropertyDescriptor: () => undefined,
    get: (t, k, r) => (typeof k === 'string' && hidden.includes(k) ? valFn(k) : Reflect.get(t, k, r)),
  });
  const vals = [
    ['throwing', k => { throw new Error(`boom-${k}`); }],
    ['toString1', () => ({ toString: 1 })],
    ['sym', k => Symbol(`sym-${k}`)],
    ['nullProto', () => Object.create(null)],
  ];
  for (const [vn, vf] of vals) {
    for (const [where, mkExt] of [
      ['ext.mermaid', () => stealth(['mermaid'], vf)],
      ['ext.mermaid.markdown', () => ({ mermaid: stealth(['markdown'], vf) })],
      ['ext.mermaid.classes', () => ({ mermaid: stealth(['classes'], vf) })],
    ]) {
      for (const onRoot of [true, false]) {
        const m = {
          schemaVersion: 2,
          nodes: [
            { id: 'Root', type: 'mindmap.Topic', label: 'Root', ...(onRoot ? { ext: mkExt() } : {}) },
            { id: 'Sibling', type: 'mindmap.Topic', label: 'Sibling', parent: 'Root' },
            ...(onRoot ? [] : [{ id: 'Child', type: 'mindmap.Topic', label: 'Child', parent: 'Root', ext: mkExt() }]),
          ],
          edges: [],
          views: [{ id: 'v', diagram: 'mindmap', nodeIds: onRoot ? ['Root', 'Sibling'] : ['Root', 'Sibling', 'Child'] }],
        };
        const out = write(m, 'v');
        assert.match(out, /\bRoot\b/, `${vn} ${where} onRoot=${onRoot}:\n${out}`);
        assert.match(out, /\bSibling\b/, `${vn} ${where} onRoot=${onRoot}:\n${out}`);
        assert.doesNotMatch(out, /%% not written: the model/, `${vn} ${where} onRoot=${onRoot}:\n${out}`);
      }
    }
  }
});

test('audit 90 [20]: writeMermaidMindmap quotes non-text shape objects with jsonText in %% not written: diagnostics', () => {
  const o = { a: 1 };
  const m = { schemaVersion: 2, nodes: [
    { id: 'roota', type: 'mindmap.Topic', label: 'RootA', ext: { mermaid: { shape: o } } },
    { id: 'c1', type: 'mindmap.Topic', label: 'c1', parent: 'roota', ext: { mermaid: { shape: ['cloud'] } } },
    { id: 'c2', type: 'mindmap.Topic', label: 'c2', parent: 'roota', ext: { mermaid: { shape: 42 } } },
    { id: 'c3', type: 'mindmap.Topic', label: 'c3', parent: 'roota', ext: { mermaid: { shape: 'star' } } }],
    edges: [],
    views: [{ id: 'v', diagram: 'mindmap', nodeIds: ['roota', 'c1', 'c2', 'c3'] }] };
  const out = write(m, 'v');
  assert.doesNotMatch(out, /\[object Object\]/, out);
  for (const line of [
    "roota: shape {\"a\":1}, which Mermaid's mindmap does not have",
    "c1: shape [\"cloud\"], which Mermaid's mindmap does not have",
    "c2: shape 42, which Mermaid's mindmap does not have",
    "c3: shape star, which Mermaid's mindmap does not have",
  ]) assert.ok(out.includes(`%% not written: ${line}\n`), `${line}\n${out}`);
  assert.equal(write({ views: [{ id: 'v', diagram: o }] }, 'v'), '%% not written: view v, a {"a":1} view, not a mindmap one\n');
  const back = read(out);
  assert.deepEqual(back.report, []);
  assert.ok(!JSON.stringify(back.model).includes('object Object'));
});

test('audit 92 [20]: writeMermaidMindmap survives stealth Proxy view.present without discarding topics', () => {
  for (const [tag, throwDesc] of [['throwDesc', true], ['nonEnumDesc', false]]) {
    const presentProxy = new Proxy({ child2: { side: 'right' } }, {
      ownKeys: () => ['child2'],
      getOwnPropertyDescriptor(t, k) {
        if (k === 'child1') {
          if (throwDesc) throw new Error('PRESENT STEALTH DESC');
          return { configurable: true, enumerable: false, value: { side: 'left' } };
        }
        return Reflect.getOwnPropertyDescriptor(t, k);
      },
      get(t, k, r) {
        if (k === 'child1') throw new Error('PRESENT STEALTH GET');
        return Reflect.get(t, k, r);
      },
    });
    const m = {
      schemaVersion: 2,
      nodes: [
        { id: 'root', type: 'mindmap.Topic', label: 'Root' },
        { id: 'child1', type: 'mindmap.Topic', label: 'Child 1', parent: 'root' },
        { id: 'child2', type: 'mindmap.Topic', label: 'Child 2', parent: 'root' },
      ],
      edges: [],
      views: [{ id: 'v', diagram: 'mindmap', nodeIds: ['root', 'child1', 'child2'], present: presentProxy }],
    };
    const out = write(m, 'v');
    assert.doesNotMatch(out, /%% not written: the model/, `${tag}:\n${out}`);
    assert.match(out, /Root/, `${tag}:\n${out}`);
    assert.match(out, /Child 1/, `${tag}:\n${out}`);
    assert.match(out, /Child 2/, `${tag}:\n${out}`);
    assert.match(out, /%% side: right/, `${tag} keeps enumerable sibling side:\n${out}`);
  }
});
