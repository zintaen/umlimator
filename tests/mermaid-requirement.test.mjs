// The Mermaid requirementDiagram reader and writer (notes/milestone-3.md §12, M3.6): read(write(model)) equals the model on
// the subset, ids included, for example 16 without its comment, 500 generated models and models whose names hold each
// character Mermaid cannot read bare; the file with every construct on Mermaid's requirement page gives the pinned report,
// the page's copy from an element among its skipped lines, and a model check.mjs passes (risks.md R1, R4); same source, same
// ids (R3); each row of §12.2 and each untrusted comment; malformed input reported, never thrown (R2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readMermaidRequirement as read, writeMermaidRequirement as write } from '../src/readers/mermaid-requirement.js';
import { validate } from '../lib/umlimator-all.js';
import { check } from '../docs/diagrams/examples/check.mjs';

const json = p => JSON.parse(readFileSync(new URL(p, import.meta.url)));
const every = readFileSync(new URL('import/requirement.mmd', import.meta.url), 'utf8');

// the model as one requirement view shows it, which is what Mermaid's text carries: its requirements, blocks and test
// cases, their containment, the six relationships between them, and of the view its id, title, direction and nodes
const SHOWN = ['sysml.Requirement', 'sysml.Block', 'sysml.TestCase'];
function project(m, viewId) {
  const v = m.views.find(x => x.id === viewId), nodes = m.nodes.filter(n => v.nodeIds.includes(n.id) && SHOWN.includes(n.type)), ids = new Set(nodes.map(n => n.id));
  const title = v.title ?? m.title;
  return { schemaVersion: 2, ...(title ? { title } : {}), root: v.id, nodes, edges: m.edges.filter(e => e.type.startsWith('sysml.') && ids.has(e.from) && ids.has(e.to)),
    views: [{ id: v.id, diagram: 'sysml.requirement', ...(title ? { title } : {}), ...(v.direction ? { direction: v.direction } : {}), nodeIds: v.nodeIds.filter(id => ids.has(id)) }] };
}
// order is not meaning for nodes, lines or a view's nodes
const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const canon = m => ({ ...m, nodes: [...m.nodes].sort(byId), edges: [...m.edges].sort(byId), views: m.views.map(v => ({ ...v, nodeIds: [...v.nodeIds].sort() })) });
// the two notes a read gives once per file, whatever it holds: they say what Mermaid's text is, not what this text lost
const ONCE = /kept under ext\.mermaid|^Markdown in quoted text/;
const core = m => validate(m).filter(p => p.level === 'error' && !p.rule); // no core error (one with no rule: a dangling end, an id twice, a cycle, ...)
const lines = r => r.report.map(x => `${x.line} ${x.status}: ${x.message}`);

test('read(write(model)) is example 16 without its comment, and nothing is reported', () => {
  const m = json('../examples/ebike-requirements.json'), text = write(m), back = read(text);
  assert.deepEqual(back.report, [], text);
  assert.deepEqual(canon(back.model), canon(project(m, 'requirements')), text);
  assert.ok(project(m, 'requirements').nodes.length === 15 && project(m, 'requirements').edges.length === 9);
  // the writer's text is Mermaid's: a quoted name, a field quoted, containment, a relationship, an id it would not derive
  assert.match(text, /\n {2}%% id: assist\n {2}requirement "Pedal assistance" \{\n {4}id: "EB-1\.1"\n {4}text: "The motor shall assist the rider only while the rider is pedalling\."\n {2}\}\n/);
  assert.match(text, /\n {2}element Battery \{\n {4}type: Block\n {2}\}\n/);
  assert.match(text, /\n {2}"Cargo bike specification" - contains -> "Delivery range"\n/);
  assert.match(text, /\n {2}Battery - satisfies -> "Battery capacity"\n/);
  assert.match(text, /\n {2}%% id: capacity-from-range\n {2}"Battery capacity" - derives -> "Delivery range"\n/);
  // a comment and its link are not written, and said so
  assert.match(text, /\n {2}%% not written: why-500 \(uml\.Comment\)\n {2}%% not written: why-500-link \(uml\.CommentLink\)\n$/);
  assert.deepEqual(core(back.model), []);
  assert.deepEqual(check(back.model, 'sysml.requirement'), []);
});

// a seeded generator of models in the subset (proposal.md §8.2)
function rng(seed) { return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function pick(r, a) { return a[Math.floor(r() * a.length)]; }
// every character Mermaid cannot read in a bare name (§12.3), and the grammar's words
const HOSTILE = [' ', '-', '<', '>', '{', '}', ':', '%%', '"', '\n', '\r\n', '=', ':::'];
const NAMES = ['Range', 'test_req', 'two words', 'a-b', 'x<y', 'p>q', '{braced}', 'c:d', '50%% off', 'q"uote', 'two\nlines', '__proto__', 'constructor', 'requirement', 'element',
  'contains', 'Style', 'Ünit', ' padded ', '', '"', 'a->b', 'cls:::x', 'x = 1', 'direction LR', '**bold**', 'r\r', 'Range'];
const IDS = ['req', 'r-1', 'Range', 'a.b', 'Ünit', '__proto__', 'constructor', 'requirements', 'element', 'x y', 'Range-2'];
const TEXT = ['the text.', 'q"uoted', 'two\nlines', '', ' padded ', 'a - b -> c', '{ braces }', '%% not a comment', 'Ünïcode ❤', 'direction LR', 'id: 3', 'a\r\nb'];
const REQIDS = ['1', 'EB-1.2', 'a b', '/x', '.5', '__proto__', '1.2.3', 'x:y', '%%', 'a/b'];
const KINDS = ['functionalRequirement', 'interfaceRequirement', 'performanceRequirement', 'physicalRequirement', 'designConstraint'];
const RELS = { 'sysml.DeriveReqt': 'derives', 'sysml.Copy': 'copies', 'sysml.Satisfy': 'satisfies', 'sysml.Verify': 'verifies', 'sysml.Refine': 'refines', 'sysml.Trace': 'traces' };
const keeps = id => typeof id === 'string' && id !== '' && !/[\r\n]/.test(id) && id.trim() === id && !id.includes('->');
function generate(seed) {
  const r = rng(seed), maybe = (p, x) => (r() < p ? x : undefined), used = new Set(), nodes = [], edges = [];
  const take = (base, other) => { const id = keeps(base) && !used.has(base) && r() < 0.8 ? base : other; used.add(id); return id; };
  const clean = o => Object.fromEntries(Object.entries(o).filter(([, x]) => x !== undefined));
  for (let k = 0, n = 1 + Math.floor(r() * 9); k < n; k++) {
    const kind = pick(r, ['sysml.Requirement', 'sysml.Requirement', 'sysml.Requirement', 'sysml.Block', 'sysml.TestCase']), label = pick(r, NAMES);
    const id = take(pick(r, [label, label.replace(/[^\p{L}\p{N}_.-]+/gu, '-'), ...IDS]), `N${k}`);
    // a parent written before it: a requirement's a requirement or an element; an element's an element
    const owners = nodes.filter(o => kind === 'sysml.Requirement' || o.type !== 'sysml.Requirement'), parent = owners.length ? maybe(0.4, pick(r, owners).id) : undefined;
    if (kind === 'sysml.Requirement') {
      const props = clean({ reqId: maybe(0.7, pick(r, REQIDS)), text: maybe(0.7, pick(r, TEXT)), risk: maybe(0.4, pick(r, ['low', 'medium', 'high'])),
        verifyMethod: maybe(0.4, pick(r, ['analysis', 'inspection', 'test', 'demonstration'])), stereotypes: maybe(0.4, [pick(r, KINDS)]) });
      nodes.push(clean({ id, type: kind, label, parent, props: Object.keys(props).length ? props : undefined }));
    } else {
      const types = kind === 'sysml.TestCase' ? ['test suite', 'Testing', 'TEST plan', 'test-bench'] : ['simulation', 'word doc', 'Block-like', 'a:b', 'x/y'];
      const me = clean({ type: maybe(0.5, pick(r, types)), docref: maybe(0.4, pick(r, ['reqs/x', 'http://a-b', 'x y', '__proto__'])) });
      nodes.push(clean({ id, type: kind, label, parent, ext: Object.keys(me).length ? { mermaid: me } : undefined }));
    }
  }
  const reqs = nodes.filter(n => n.type === 'sysml.Requirement');
  for (let k = 0, n = Math.floor(r() * nodes.length * 1.5); k < n && reqs.length; k++) {
    const type = pick(r, Object.keys(RELS)), both = type === 'sysml.DeriveReqt' || type === 'sysml.Copy', toReq = both || type === 'sysml.Satisfy' || type === 'sysml.Verify';
    const from = pick(r, both ? reqs : nodes).id, to = pick(r, toReq ? reqs : nodes).id;
    edges.push({ id: take(pick(r, [`${from}-${RELS[type]}-${to}`, 'e1', 'link', 'Range']), `E${k}`), type, from, to });
  }
  const title = maybe(0.6, pick(r, ['Requirements', 'Reqs: bike', "It's here"]));
  const view = clean({ id: pick(r, ['requirements', 'reqs', 'vé w']), diagram: 'sysml.requirement', title, direction: maybe(0.6, pick(r, ['down', 'right'])), nodeIds: nodes.map(n => n.id).sort(() => r() - 0.5) });
  return clean({ schemaVersion: 2, title, root: view.id, nodes: nodes.sort(() => r() - 0.5), edges, views: [view] });
}

// Mermaid's own parser is not run here (it is not a dependency, and tests never fetch): these tests check this reader on
// the writer's text, and the writer keeps to what Mermaid 12.3.0's page shows (a name quoted unless it is a word)
test('read(write(model)) equals the model, for 500 generated models in the subset', () => {
  let hints = 0, names = 0, texts = 0, quoted = 0, contains = 0;
  for (let seed = 1; seed <= 500; seed++) {
    const m = generate(seed), text = write(m), back = read(text);
    hints += text.split('%% id:').length - 1; names += text.split('%% name:').length - 1; texts += text.split('%% text:').length - 1;
    quoted += (text.match(/^ {2}\w+ "/gm) || []).length; contains += text.split(' - contains -> ').length - 1;
    assert.doesNotMatch(text, /%% not written/, `seed ${seed}\n${text}`);
    // a generated copy's ends keep their own texts: its copy-text line is the reader's, tested on its own below
    assert.deepEqual(back.report.filter(x => !ONCE.test(x.message) && !x.message.endsWith('(copy-text): read as written')), [], `seed ${seed}\n${text}`);
    assert.deepEqual(canon(back.model), canon(project(m, m.root)), `seed ${seed}\n${text}`);
  }
  assert.ok(hints > 1000 && names > 300 && texts > 100 && quoted > 1000 && contains > 300, `${hints} ids, ${names} names, ${texts} texts, ${quoted} quoted, ${contains} contains`);
});

test('a name holding a character Mermaid cannot read bare is written quoted, or whole in %% name:, and reads back equal', () => {
  for (const c of HOSTILE) {
    const R = (id, label, more) => ({ id, type: 'sysml.Requirement', label, ...more });
    const m = { schemaVersion: 2, root: 'requirements', nodes: [R('a', `a${c}b`), R('b', `${c}`, { parent: 'a' }), R('c', `${c}${c}`, { props: { text: `t${c}` } }), { id: 'd', type: 'sysml.Block', label: `d${c}` }],
      edges: [{ id: 'd-satisfies-a', type: 'sysml.Satisfy', from: 'd', to: 'a' }, { id: 'x', type: 'sysml.DeriveReqt', from: 'c', to: 'b' }],
      views: [{ id: 'requirements', diagram: 'sysml.requirement', nodeIds: ['a', 'b', 'c', 'd'] }] };
    const text = write(m), back = read(text), what = JSON.stringify(c);
    assert.deepEqual(back.report, [], `${what}\n${text}`);
    assert.deepEqual(canon(back.model), canon(m), `${what}\n${text}`);
    // the writer's names: quoted (the quote and line breaks taken out, the label then whole in %% name:)
    const lost = /["\r\n]/.test(c);
    assert.equal(text.includes(`requirement "a${c}b" {`), !lost, `${what}\n${text}`);
    assert.equal(text.includes(`%% name: ${JSON.stringify(`a${c}b`)}`), lost, `${what}\n${text}`);
  }
  // a name that is one of the grammar's words is quoted; a word that is not, bare
  const words = write({ nodes: ['requirement', 'contains', 'Style', 'class', 'Range_1.2'].map(id => ({ id, type: 'sysml.Block', label: id })) });
  assert.deepEqual(words.match(/element .* \{/g), ['element "requirement" {', 'element "contains" {', 'element "Style" {', 'element "class" {', 'element Range_1.2 {']);
});

test("a file with every construct on Mermaid's requirement page gives the pinned report (R1, R4), and a model check.mjs passes", () => {
  const r = read(every), { model } = r;
  assert.deepEqual(lines(r), [
    "3 skipped: front matter config: Mermaid's configuration is not read",
    '11 skipped: accTitle: accessibility text is not read',
    '12 skipped: accDescr: accessibility text is not read',
    "59 approximated: test_entity: an element's type and docref are kept under ext.mermaid and not drawn, as every other element's",
    // the page's own copy, from an element: SysML's copy runs between requirements, so it is skipped (§12.1)
    '80 skipped: test_entity2 - copies -> test_req: a copy runs from a requirement to a requirement (copy-ends)',
    '83 approximated: Markdown in quoted text is kept as written, its marks and all',
    '94 skipped: style: styling is not read',
    '96 skipped: classDef: styling is not read',
    '98 skipped: class: styling is not read',
    '99 skipped: :::important on styled_req: styling is not read',
    '140 skipped: test_entity - satisfies -> test_entity2: a satisfy runs to a requirement (satisfy-ends)',
    '141 skipped: test_req6 - derives -> test_entity: a deriveReqt runs from a requirement to a requirement (derive-ends)',
    '142 skipped: test_req - contains -> test_entity: what a requirement contains is a requirement (requirement-nested)',
    '143 skipped: test_req2 - contains -> test_req4: test_req4 is contained by test_req3 already, and an element has one owner',
    '144 skipped: test_req4 - contains -> test_req: it would close a cycle of containment',
    '145 skipped: test_req - satisfies -> nowhere: nowhere is not defined',
    "146 skipped: allocates: no relationship of Mermaid's requirement diagram is called that",
    '147 skipped: test_req is defined twice: the first (line 17) is kept',
    "150 skipped: goal g1: goal is no kind of Mermaid's requirement diagram: its block is not read",
    "155 approximated: dup_fields's id is given twice: the last is kept",
    '156 skipped: "source: someone" in dup_fields\'s block is not a field of a requirement',
    "157 approximated: dup_fields's risk severe is none of low, medium, high: kept as written",
    '159 skipped: %% id: a->b breaks the id rule (not empty, no "->"): arrow_hint takes its own',
    '162 skipped: %% id: cut-off is taken: taken_hint takes its own',
    "165 skipped: %% text: not json is not a JSON string: the field's own text is kept",
    '169 skipped: %% name: 42 is not a JSON string: the name is kept',
    '172 skipped: %% text: "on an element" is above no requirement: not read',
    '175 skipped: %% id: nothing-below is above no definition or relationship: not read',
    '176 approximated: direction RL is drawn left to right',
    '177 skipped: "test_req -> test_req2" is not understood',
    "180 approximated: open's { (line 178) is never closed: read to the end",
  ]);
  const v = model.views[0], node = id => model.nodes.find(n => n.id === id), edge = id => model.edges.find(e => e.id === id);
  assert.equal(model.title, "Every construct on Mermaid's requirement page");
  assert.deepEqual([v.id, v.diagram, v.title, v.direction], ['requirements', 'sysml.requirement', model.title, 'right']); // RL, read as LR, is the last
  assert.deepEqual(v.nodeIds, model.nodes.map(n => n.id));
  assert.deepEqual(v.nodeIds, ['test_req', 'test_req2', 'test_req3', 'test_req4', 'test_req5', 'test_req6', 'test_entity', 'test_entity2', 'test_entity3', '__test_req7__', 'styled_req',
    'Range', 'Range-copy', 'Range-ride', 'Battery', 'cut-off', 'dup_fields', 'arrow_hint', 'taken_hint', 'bad_text', 'bad_name', 'text_on_element', 'open']);
  // the six kinds, the first a requirement and the others its stereotypes; risk and method lowercased
  assert.deepEqual(node('test_req').props, { reqId: '1', text: 'the test text.', risk: 'high', verifyMethod: 'test' });
  assert.deepEqual(['test_req2', 'test_req3', 'test_req4', 'test_req5', 'test_req6'].map(id => node(id).props.stereotypes[0]),
    ['functionalRequirement', 'performanceRequirement', 'interfaceRequirement', 'physicalRequirement', 'designConstraint']);
  assert.deepEqual(node('Range').props, { reqId: 'EB-1.2', text: 'A full charge shall give at least 60 km of assisted riding.', risk: 'high', verifyMethod: 'test' });
  assert.deepEqual(node('__test_req7__').props.text, '*italicized text* **bold text**');
  // elements: a block, a test case by its type, type and docref kept under ext.mermaid; the writer's types not kept
  assert.deepEqual([node('test_entity').type, node('test_entity').ext], ['sysml.Block', { mermaid: { type: 'simulation' } }]);
  assert.deepEqual([node('test_entity2').type, node('test_entity2').ext], ['sysml.Block', { mermaid: { type: 'word doc', docref: 'reqs/test_entity' } }]);
  assert.deepEqual([node('test_entity3').type, node('test_entity3').ext], ['sysml.TestCase', { mermaid: { type: 'test suite', docref: 'github.com/all_the_tests' } }]);
  assert.deepEqual([node('Range-ride'), node('Battery')], [{ id: 'Range-ride', type: 'sysml.TestCase', label: 'Range ride' }, { id: 'Battery', type: 'sysml.Block', label: 'Battery' }]);
  // containment as parent; the second container and the cycle skipped
  assert.deepEqual(model.nodes.filter(n => n.parent).map(n => [n.id, n.parent]), [['test_req3', 'test_req'], ['test_req4', 'test_req3']]);
  // relationships forward and backward, tail to head, each id derived but the hinted one
  assert.deepEqual(model.edges.map(e => [e.id, e.type, e.from, e.to]), [
    ['test_entity-satisfies-test_req2', 'sysml.Satisfy', 'test_entity', 'test_req2'], ['test_req-traces-test_req2', 'sysml.Trace', 'test_req', 'test_req2'],
    ['test_req4-derives-test_req5', 'sysml.DeriveReqt', 'test_req4', 'test_req5'], ['test_req5-refines-test_req6', 'sysml.Refine', 'test_req5', 'test_req6'],
    ['test_entity3-verifies-test_req5', 'sysml.Verify', 'test_entity3', 'test_req5'], ['test_entity-satisfies-test_req6', 'sysml.Satisfy', 'test_entity', 'test_req6'],
    ['test_req5-derives-test_req6', 'sysml.DeriveReqt', 'test_req5', 'test_req6'], ['Range-copy-copies-Range', 'sysml.Copy', 'Range-copy', 'Range'],
    ['Range-ride-verifies-Range', 'sysml.Verify', 'Range-ride', 'Range'], ['Battery-satisfies-Range', 'sysml.Satisfy', 'Battery', 'Range'],
    ['cut-off-satisfied', 'sysml.Satisfy', 'Battery', 'cut-off']]);
  assert.ok(!edge('test_entity2-copies-test_req'));
  // the hints: an id, a name and a text whole; a bad one not applied
  assert.deepEqual(node('cut-off'), { id: 'cut-off', type: 'sysml.Requirement', label: 'Assistance "cut-off"', props: { reqId: 'EB-1.1.1', text: 'Assistance shall stop\nat 25 km/h.' } });
  assert.deepEqual([node('bad_text').props.text, node('bad_name').label, node('arrow_hint').label, node('taken_hint').label], ['kept', 'bad_name', 'arrow_hint', 'taken_hint']);
  assert.deepEqual(node('dup_fields').props, { reqId: '12', risk: 'severe' });
  assert.deepEqual(node('open').props, { reqId: '13' });
  assert.ok(!node('g1') && !node('test_req-2'));
  assert.deepEqual(core(model), []);
  assert.deepEqual(check(model, 'sysml.requirement'), []);
  // what was read is written back whole, but for a risk Mermaid's grammar has no word for, which is named
  const back = write(model), lost = structuredClone(model);
  delete lost.nodes.find(n => n.id === 'dup_fields').props.risk;
  assert.deepEqual(back.split('\n').filter(l => l.includes('not written')).map(l => l.trim()), ["%% not written: dup_fields: risk severe, which is none of Mermaid's low, medium, high"]);
  assert.deepEqual(canon(read(back).model), canon(lost));
});

test('the same source read twice gives the same ids (R3); an id is the name, a slug of it, or the next free', () => {
  const ids = m => [...m.nodes.map(n => n.id), ...m.edges.map(e => e.id)];
  assert.deepEqual(ids(read(every).model), ids(read(every).model));
  assert.equal(new Set(ids(read(every).model)).size, ids(read(every).model).length);
  const a = read('requirementDiagram\nrequirement "A b" {\n}\nrequirement "A-b" {\n}\nelement "A  b!" {\n}\nelement a->b {\n}\nelement "Ünit 2" {\n}\nelement "" {\n}\nelement "!!!" {\n}\n'
    + '"A b" - traces -> "A-b"\n"A b" - traces -> "A-b"\n');
  // "A b" slugs to A-b, which "A-b" itself, a name that is an id, takes first only when it comes first; "a->b" is no name
  // (a bare name stops at -), "" none at all
  assert.deepEqual(a.model.nodes.map(n => [n.id, n.label]), [['A-b', 'A b'], ['A-b-2', 'A-b'], ['A-b-3', 'A  b!'], ['Ünit-2', 'Ünit 2'], ['element', '!!!']]);
  assert.deepEqual(a.model.edges.map(e => e.id), ['A-b-traces-A-b-2', 'A-b-traces-A-b-2-2']);
  assert.deepEqual(lines(a), ['8 skipped: "element a->b {" is not understood', '12 skipped: "element "" {" is not understood']);
});

test('each untrusted comment: a bad, clashing or stray %% id:, and %% text: or %% name: that is not a JSON string, is reported and not applied', () => {
  const r = read('%% id: __proto__\nrequirementDiagram\n%% id: constructor\nrequirement a {\n}\n%% id: constructor\nrequirement b {\n}\n%% id: \nelement c {\n}\n%% id: x->y\na - traces -> b\n'
    + '%% text: {"x": 1}\n%% name: "Bee"\nrequirement d {\ntext: own\n}\n%% text: [\n%% name: "ok"\nelement e {\n}\n%% id: z\n%% text: "zz"\nb - contains -> a\n%% name: "stray"\n');
  assert.deepEqual(lines(r), [
    '6 skipped: %% id: constructor is taken: b takes its own',
    '9 skipped: %% id:  breaks the id rule (not empty, no "->"): c takes its own',
    '12 skipped: %% id: x->y breaks the id rule (not empty, no "->"): a - traces -> b takes its own',
    "14 skipped: %% text: {\"x\": 1} is not a JSON string: the field's own text is kept",
    '19 skipped: %% text: [ is above no requirement: not read',
    '23 skipped: %% id: z is above a contains, which is a parent, not an element: not read',
    '24 skipped: %% text: "zz" is above no requirement: not read',
    '26 skipped: %% name: "stray" is above no definition: not read',
  ]);
  // __proto__ and constructor are ordinary ids; the view takes its hint
  assert.deepEqual([r.model.views[0].id, r.model.root], ['__proto__', '__proto__']);
  assert.deepEqual(r.model.nodes.map(n => [n.id, n.label, n.parent, n.props && n.props.text]), [['constructor', 'a', 'b', undefined], ['b', 'b', undefined, undefined],
    ['c', 'c', undefined, undefined], ['d', 'Bee', undefined, 'own'], ['e', 'ok', undefined, undefined]]);
  assert.deepEqual(r.model.edges.map(e => e.id), ['constructor-traces-b']);
  assert.equal(Object.getPrototypeOf(r.model.nodes[0]), Object.prototype);
  assert.deepEqual(canon(read(write(r.model)).model), canon(r.model));
});

test('§12.2: an unclosed block, a field twice, an unknown kind or field, an undefined name, a second container and a cycle are each skipped or read on, and reported', () => {
  const r = read('requirementDiagram\nrequirement a {\nid: 1\nid: 2\nowner: me\n}\nwish w {\nid: 3\n}\nelement b {\n}\nelement c {\n}\nb - contains -> a\nc - contains -> a\n'
    + 'a - traces -> ghost\nrequirement p {\n}\nrequirement q {\n}\nrequirement s {\n}\np - contains -> q\nq - contains -> s\ns - contains -> p\nq - contains -> q\nrequirement open {\nid: 4\n');
  assert.deepEqual(lines(r), [
    "4 approximated: a's id is given twice: the last is kept",
    '5 skipped: "owner: me" in a\'s block is not a field of a requirement',
    "7 skipped: wish w: wish is no kind of Mermaid's requirement diagram: its block is not read",
    '15 skipped: c - contains -> a: a is contained by b already, and an element has one owner',
    '16 skipped: a - traces -> ghost: ghost is not defined',
    '25 skipped: s - contains -> p: it would close a cycle of containment',
    '26 skipped: q - contains -> q: q is contained by p already, and an element has one owner',
    "29 approximated: open's { (line 27) is never closed: read to the end",
  ]);
  assert.deepEqual(r.model.nodes.map(n => [n.id, n.parent ?? null]), [['a', 'b'], ['b', null], ['c', null], ['p', null], ['q', 'p'], ['s', 'q'], ['open', null]]);
  assert.deepEqual(r.model.nodes[0].props, { reqId: '2' });
  // a cycle in the file's order loses its last contains, whichever element the pass starts from
  const ring = read('requirementDiagram\nrequirement x {\n}\nrequirement y {\n}\nrequirement z {\n}\ny - contains -> z\nz - contains -> x\nx - contains -> y\nx - contains -> x\n');
  assert.deepEqual(lines(ring), ['10 skipped: x - contains -> y: it would close a cycle of containment', '11 skipped: x - contains -> x: x is contained by z already, and an element has one owner']);
  // a copy between requirements whose texts differ is read and reported, so copy-text's error is not met silently
  const copy = read('requirementDiagram\nrequirement a {\ntext: one\n}\nrequirement b {\ntext: two\n}\nrequirement c {\ntext: two\n}\nb - copies -> a\nb - copies -> c\n');
  assert.deepEqual([lines(copy), copy.model.edges.map(e => e.id)], [["11 approximated: b - copies -> a: b's text is not a's, which a copy's client has (copy-text): read as written"], ['b-copies-a', 'b-copies-c']]);
  const self = read('requirementDiagram\nrequirement x {\n}\nx - contains -> x\nx - derives -> x\n');
  assert.deepEqual([lines(self), self.model.edges.map(e => e.id)], [['4 skipped: x - contains -> x: it would close a cycle of containment'], ['x-derives-x']]);
  for (const m of [r.model, ring.model, self.model]) assert.deepEqual(core(m), []);
});

test('a containment chain 10,000 deep is read, and validated by the core, with no recursion', () => {
  const n = 10000, text = 'requirementDiagram\n' + Array.from({ length: n }, (_, k) => `requirement r${k} {\n}`).join('\n') + '\n' + Array.from({ length: n - 1 }, (_, k) => `r${k} - contains -> r${k + 1}`).join('\n');
  const { model, report } = read(text);
  assert.deepEqual([report, model.nodes.length, model.nodes.at(-1).parent], [[], n, `r${n - 2}`]);
  assert.deepEqual(core(model), []);
});

test('text over the size limit is refused; the deepest chain under it, 10,000 requirements with 10,000 relationships, and hostile lines read in under a second (§12.2, R2) (timed)', t => {
  const big = read('requirementDiagram\n' + 'x'.repeat(1 << 20));
  assert.deepEqual([big.model.nodes, big.report.map(x => x.status)], [[], ['skipped']]);
  assert.match(big.report[0].message, /over the limit of 1048576/);
  // the deepest containment chain that fits under the limit: each element defined, then each contains
  const depth = 22000, chain = 'requirementDiagram\n' + Array.from({ length: depth }, (_, k) => `element e${k} {\n}`).join('\n') + '\n' + Array.from({ length: depth - 1 }, (_, k) => `e${k} - contains -> e${k + 1}`).join('\n');
  const many = 'requirementDiagram\n' + Array.from({ length: 10000 }, (_, k) => `requirement r${k} {\nid: R-${k}\ntext: "number ${k} of the set."\n}`).join('\n') + '\n'
    + Array.from({ length: 10000 }, (_, k) => `r${k} - ${['traces', 'derives', 'refines', 'copies'][k % 4]} -> r${(k * 7919) % 10000}`).join('\n');
  assert.ok(chain.length <= 1 << 20 && chain.length > 0.85 * (1 << 20), `chain: ${chain.length}`);
  assert.ok(many.length <= 1 << 20 && many.length > 850000, `many: ${many.length}`);
  const hostile = [
    ['the deepest chain under the limit', chain], ['10,000 requirements and 10,000 relationships', many],
    ['a line of 1,000,000 dashes', 'requirementDiagram\na ' + '-'.repeat(1000000)],
    ['a line of 500,000 quotes', 'requirementDiagram\n' + '"'.repeat(500000)],
    ['a name of 900,000 characters', 'requirementDiagram\nrequirement ' + 'n'.repeat(900000) + ' {\n}'],
    ['300,000 :::', 'requirementDiagram\na' + ':::'.repeat(300000)],
    ['60,000 unclosed blocks', 'requirementDiagram\n' + 'requirement a {\n'.repeat(60000)],
    ['300,000 stray }', 'requirementDiagram\n' + '}\n'.repeat(300000)],
    ['20,000 hints taken', 'requirementDiagram\n' + Array.from({ length: 20000 }, (_, k) => `%% id: x\nelement e${k} {\n}`).join('\n')],
    ['Markdown marks 300,000 long', 'requirementDiagram\nrequirement a {\ntext: "' + '* '.repeat(300000) + '"\n}'],
    ['a ring of 15,000 contains', 'requirementDiagram\n' + Array.from({ length: 15000 }, (_, k) => `element e${k} {\n}\ne${k} - contains -> e${(k + 1) % 15000}`).join('\n')],
    ['names of the prototype', 'requirementDiagram\nrequirement __proto__ {\nid: constructor\n}\nelement constructor {\ntype: hasOwnProperty\n}\nconstructor - satisfies -> __proto__\nvalueOf - traces -> __proto__\n'],
  ];
  // in this process's CPU time, a slow run tried twice more, its best kept: CI runs the timed tests one file at a time, and
  // a cold or busy runner is several times slower than the work
  const cpu = f => { const c = process.cpuUsage(), out = f(), u = process.cpuUsage(c); return [out, (u.user + u.system) / 1000]; };
  const best = f => { let [out, ms] = cpu(f); for (let i = 0; i < 2 && ms >= 1000; i++) ms = Math.min(ms, cpu(f)[1]); return [out, ms]; };
  for (const [what, h] of hostile) {
    assert.ok(h.length <= 1 << 20, `${what}: ${h.length}`);
    const [r, readMs] = best(() => read(h)), writeMs = best(() => write(r.model))[1];
    t.diagnostic(`${what}: read ${readMs.toFixed(0)} ms, write ${writeMs.toFixed(0)} ms (target and ceiling 1000 ms each)`);
    assert.ok(readMs < 1000, `${what}: read ${readMs} ms`);
    assert.ok(writeMs < 1000, `${what}: write ${writeMs} ms`);
  }
  const deep = read(chain).model;
  assert.deepEqual([deep.nodes.length, deep.nodes.at(-1).parent], [depth, `e${depth - 2}`]);
  const wide = read(many);
  // each copy runs between different texts: read, and reported for copy-text
  // 2,500 of them: the report lists 1,000, then counts the rest in one (audit 30)
  assert.deepEqual([wide.model.nodes.length, wide.model.edges.length, wide.report.length], [10000, 10000, 1001]);
  assert.ok(wide.report.slice(0, -1).every(x => x.status === 'approximated' && x.message.endsWith('(copy-text): read as written')));
  assert.deepEqual(wide.report.at(-1), { line: '', status: 'skipped', message: '1500 more items like these: not listed' });
  assert.equal(read(hostile[10][1]).report.length, 1); // the ring loses one contains
  const proto = read(hostile.at(-1)[1]);
  assert.deepEqual(proto.model.nodes.map(n => [n.id, n.type]), [['__proto__', 'sysml.Requirement'], ['constructor', 'sysml.Block']]);
  assert.deepEqual([proto.model.edges.map(e => e.id), lines(proto).slice(1)], [['constructor-satisfies-__proto__'], ['9 skipped: valueOf - traces -> __proto__: valueOf is not defined']]);
});

test('malformed input is reported, never thrown, and what was read is written back whole', () => {
  for (const x of [null, 42, {}, '', 'erDiagram\nA ||--o{ B : x', '---\ntitle: x\n', 'requirementDiagram\nrequirement a {\nid', 'requirementDiagram\n"\n""\n{\n}\n- x -> y\na <-\na - \na - traces\na - traces ->\n'
    + 'a <- traces -\n:::\na:::\nrequirement {\nrequirement "" {\nelement a b {\nrequirement a:::b c {\n%% id:\n%% name:\n%% text:\nstyle\nclass\ndirection\ndirection up\naccDescr {\n']) {
    const r = read(x);
    assert.ok(Array.isArray(r.report) && r.model.schemaVersion === 2, String(x));
  }
  assert.deepEqual(read('erDiagram\nA ||--o{ B : x').report, [{ line: 1, status: 'skipped', message: 'not a Mermaid requirementDiagram: nothing read' }]);
  // every prefix of the every-construct file, and the file with characters broken at random
  const r = rng(7);
  for (let k = 0; k < every.length; k += 7) read(every.slice(0, k));
  for (let k = 0; k < 300; k++) {
    const chars = [...every];
    for (let j = 0; j < 20; j++) chars[Math.floor(r() * chars.length)] = pick(r, ['{', '}', '"', '-', '<-', '->', ':', ':::', '\n', '%% id: x\n', '%% name: "n"\n', '%% text: 1\n', 'contains', 'copies', 'element ', 'requirement ', '=', '']);
    const out = read(chars.join(''));
    assert.ok(Array.isArray(out.report));
    assert.deepEqual(core(out.model), [], chars.join(''));
    assert.deepEqual(check(out.model, 'sysml.requirement'), [], chars.join(''));
    const text = write(out.model);
    if (!text.includes('%% not written')) assert.deepEqual(canon(read(text).model), canon(out.model), chars.join(''));
  }
});

test('the writer names in comments what it cannot write, and the reader passes over them', () => {
  const m = { schemaVersion: 2, nodes: [
    { id: 'r', type: 'sysml.Requirement', label: 'R', parent: 'pkg', props: { reqId: 'a"b', text: { n: 7 } /* an object; a number is written as its text (audit 33) */, risk: 'x\ny', stereotypes: ['designConstraint', 'functionalRequirement', 'other'], source: 'me' }, ext: { a: 1 } },
    { id: 'b', type: 'sysml.Block', label: 'B', props: { stereotypes: ['block'] }, ext: { mermaid: { type: 'test bench', docref: ' x ', other: 1 } } },
    { id: 't', type: 'sysml.TestCase', ext: { mermaid: { type: 'Block' } } }, { id: 'pkg', type: 'uml.Package', label: 'P' }, { id: 'n', type: 'uml.Comment', label: 'note' }],
  edges: [{ id: 'b-satisfies-r', type: 'sysml.Satisfy', from: 'b', to: 'r', label: 'why' }, { id: 'l', type: 'uml.CommentLink', from: 'n', to: 'r' }, { id: 'a->z', type: 'sysml.Trace', from: 'b', to: 'r' }],
  views: [{ id: 'v', diagram: 'sysml.requirement', direction: 'up', nodeIds: ['r', 'b', 't', 'pkg', 'n', 'r'] }] };
  const text = write(m, 'v');
  assert.deepEqual(text.split('\n').filter(l => l.includes('not written')).map(l => l.trim()), [
    '%% not written: r: listed twice in the view, written once', '%% not written: v: direction up: written as Mermaid\'s LR, as it is drawn', '%% not written: pkg (uml.Package)', '%% not written: n (uml.Comment)',
    '%% not written: r: property source', '%% not written: r: ext', '%% not written: r: stereotype functionalRequirement', '%% not written: r: stereotype other',
    '%% not written: r: reqId a"b, which Mermaid\'s quotes cannot hold', '%% not written: r: text {"n":7}, which is not text', '%% not written: r: risk x\\ny, which is none of Mermaid\'s low, medium, high',
    '%% not written: b: property stereotypes', '%% not written: b: ext, but for ext.mermaid.type and docref', '%% not written: b: ext.mermaid.type test bench, which the reader would not read back as a block',
    '%% not written: b: ext.mermaid.docref  x', '%% not written: t: no label, read as its name', '%% not written: t: ext.mermaid.type Block, which the reader would not read back as a test case',
    '%% not written: r: parent pkg, which is not written', '%% not written: b-satisfies-r: label', '%% not written: l (uml.CommentLink)', '%% not written: a->z (sysml.Trace)']);
  assert.match(text, /\n {2}%% id: r\n {2}designConstraint R \{\n {2}\}\n {2}%% id: b\n {2}element B \{\n {4}type: Block\n {2}\}\n {2}element t \{\n {4}type: TestCase\n {2}\}\n/);
  const back = read(text);
  assert.deepEqual(back.report, []);
  assert.deepEqual(back.model.nodes.map(n => [n.id, n.type]), [['r', 'sysml.Requirement'], ['b', 'sysml.Block'], ['t', 'sysml.TestCase']]);
  assert.deepEqual(back.model.edges.map(e => e.id), ['b-satisfies-r']);
  assert.equal(write(m, 'nope'), '%% not written: view nope, which the model does not have\n');
  const classes = json('../examples/sales-classes.json');
  assert.equal(write(classes), '%% not written: the model, which has no sysml.requirement view\n');
  assert.match(write(classes, classes.views[0].id), /^%% not written: view .*, not a sysml\.requirement one\n$/);
});

test('the writer keeps to Mermaid\'s strings: a value bare only with a word character first, no empty quotes, the rest named', () => {
  const R = (id, more) => ({ id, type: 'sysml.Requirement', label: id, ...more });
  const m = { schemaVersion: 2, title: 'Model', root: 'other', nodes: [R('a', { props: { reqId: '/x', text: '' } }), R('b', { props: { reqId: '.5', risk: 'severe', verifyMethod: 'Test' } }),
    R('c', { props: { reqId: '', stereotypes: [] } }), R('d', { props: {} }), { id: 'e', type: 'sysml.Block', label: 'e', ext: { mermaid: { type: 'Block' } } }],
  edges: [], views: [{ id: 'v', diagram: 'sysml.requirement', title: 'View', nodeIds: ['a', 'b', 'c', 'd', 'e'], edges: [] }] };
  const text = write(m, 'v');
  assert.match(text, /\n {2}%% text: ""\n {2}requirement a \{\n {4}id: "\/x"\n {2}\}\n {2}requirement b \{\n {4}id: "\.5"\n {2}\}\n/);
  assert.doesNotMatch(text, / {4}\w+: ""|: severe\n|: Test\n/);
  assert.deepEqual(text.split('\n').filter(l => l.includes('not written')).map(l => l.trim()), [
    "%% not written: the model's title Model, read back as the view's", "%% not written: the model's root other, read back as the view's id",
    "%% not written: b: risk severe, which is none of Mermaid's low, medium, high", "%% not written: b: verifyMethod Test, which is none of Mermaid's analysis, inspection, test, demonstration",
    '%% not written: c: stereotypes, an empty list', '%% not written: c: reqId "", which Mermaid cannot write empty', '%% not written: d: props, which are empty',
    '%% not written: e: ext.mermaid.type Block, which the reader reads back as none']);
  assert.deepEqual(read(text).model.nodes.find(n => n.id === 'a').props, { reqId: '/x', text: '' });
});

test('a view direction "constructor" is named not written and written LR, as it is drawn (audit 12), not a function\'s source (audit 2)', () => {
  const text = write({ schemaVersion: 2, nodes: [{ id: 'r', type: 'sysml.Requirement', label: 'R' }], views: [{ id: 'v', diagram: 'sysml.requirement', direction: 'constructor', nodeIds: ['r'] }] }, 'v');
  assert.deepEqual(text.split('\n').filter(l => /direction/.test(l)).map(l => l.trim()), ['direction LR', '%% not written: v: direction constructor: written as Mermaid\'s LR, as it is drawn']);
});

// audit 32: a label, text or other value that is no text was named in a note as JavaScript writes it, "[object Object]"
// or "x,y"; each is now quoted as validate() quotes it
test('a value that is no text is named in a not-written note as JSON, not as [object Object] (audit 32)', async () => {
  const { writeMermaidRequirement } = await import('../src/readers/mermaid-requirement.js');
  const notes = (props, label) => writeMermaidRequirement({ schemaVersion: 2, nodes: [{ id: 'r1', type: 'sysml.Requirement', label, props }],
    views: [{ id: 'v', diagram: 'sysml.requirement', nodeIds: ['r1'] }] }, 'v').split('\n').filter(l => l.includes('not written')).map(l => l.trim());
  assert.deepEqual(notes({ reqId: '1', text: 't' }, { a: 1 }), ['%% not written: r1: label {"a":1}, which is not text']);
  assert.deepEqual(notes({ reqId: '1', text: 't' }, ['x', 'y']), ['%% not written: r1: label ["x","y"], which is not text']);
  assert.deepEqual(notes({ reqId: '1', text: { b: 2 }, risk: ['High'], stereotypes: [{ c: 3 }] }, 'R'),
    ['%% not written: r1: stereotype {"c":3}', '%% not written: r1: text {"b":2}, which is not text', '%% not written: r1: risk ["High"], which is none of Mermaid\'s low, medium, high']);
});

// audit 33: a reqId or text that is a number (or true) is drawn as its text, id = "101", but the writer left both out, the
// reqId with a note that Mermaid's quotes cannot hold it
test('a reqId or text that is a number or true is written as its text and read back as it, as the view draws it (audit 33)', () => {
  const model = props => ({ schemaVersion: 2, nodes: [{ id: 'r1', type: 'sysml.Requirement', label: 'Range', props }], edges: [], views: [{ id: 'v', diagram: 'sysml.requirement', nodeIds: ['r1'] }] });
  for (const [props, want] of [[{ reqId: 101, text: 42 }, { reqId: '101', text: '42' }], [{ reqId: 1.5, text: true }, { reqId: '1.5', text: 'true' }], [{ reqId: -3, text: 0 }, { reqId: '-3', text: '0' }]]) {
    const t = write(model(props), 'v');
    assert.doesNotMatch(t, /not written/, t);
    assert.deepEqual(read(t).model.nodes.find(n => n.id === 'r1').props, want, t);
  }
  assert.match(write(model({ reqId: 101, text: 42 }), 'v'), /\n {4}id: 101\n {4}text: "42"\n/);
});

// audit 34: the writer wrote a satisfy, verify, derive or copy, or a contains, whose ends its own reader refuses (§6.3's
// errors), with no note; the reader dropped the line, so a write and read lost it silently. Each is now named, not written
test('a relationship or a containment whose ends the reader refuses is named as not written, and every line written reads back (audit 34)', () => {
  const R = (id, label) => ({ id, type: 'sysml.Requirement', label, props: { reqId: id, text: 't' } }), B = (id, label) => ({ id, type: 'sysml.Block', label });
  const E = (id, type, from, to) => ({ id, type, from, to });
  const model = { schemaVersion: 2, nodes: [B('frame', 'Frame'), B('fork', 'Fork'), R('r1', 'Weight'), R('r2', 'Mass'), { ...R('r3', 'Nested'), parent: 'frame' }, { ...B('tc', 'Probe'), type: 'sysml.TestCase', parent: 'r2' }],
    edges: [E('e1', 'sysml.Satisfy', 'frame', 'fork'), E('e2', 'sysml.DeriveReqt', 'r1', 'frame'), E('e3', 'sysml.Copy', 'frame', 'r1'), E('e4', 'sysml.Verify', 'tc', 'fork'),
      E('ok1', 'sysml.Satisfy', 'frame', 'r1'), E('ok2', 'sysml.DeriveReqt', 'r2', 'r1'), E('ok3', 'sysml.Trace', 'frame', 'fork')],
    views: [{ id: 'v', diagram: 'sysml.requirement', nodeIds: ['frame', 'fork', 'r1', 'r2', 'r3', 'tc'] }] };
  const t = write(model, 'v'), notes = t.split('\n').filter(l => l.includes('not written')).map(l => l.trim());
  // a block may contain a requirement (r3), a requirement contains only requirements (tc)
  assert.deepEqual(notes, ['%% not written: tc: parent r2: what a requirement contains is a requirement (requirement-nested)',
    '%% not written: e1: a satisfy runs to a requirement (satisfy-ends)', '%% not written: e2: a deriveReqt runs from a requirement to a requirement (derive-ends)',
    '%% not written: e3: a copy runs from a requirement to a requirement (copy-ends)', '%% not written: e4: a verify runs to a requirement (verify-ends)'], t);
  const back = read(t);
  assert.deepEqual(back.report.filter(r => r.status === 'skipped'), [], t);
  assert.deepEqual(back.model.edges.map(e => e.id).sort(), ['ok1', 'ok2', 'ok3']);
  // the stress fixture's views: nothing written that the reader skips
  const stress = json('requirement-stress.json');
  for (const v of stress.views) { const w = write(stress, v.id); assert.deepEqual(read(w).report.filter(r => r.status === 'skipped'), [], v.id); }
});

// audit 35: the writer wrote every contains of a cycle of parents (a requirement its own parent too), and its reader then
// dropped the last one with "it would close a cycle of containment", so a write and read changed the model with no note
test('a containment that would close a cycle of parents is named as not written, the last in the text as the reader drops it; the rest reads back (audit 35)', () => {
  const R = (id, parent) => ({ id, type: 'sysml.Requirement', label: id.toUpperCase(), ...(parent ? { parent } : {}), props: { reqId: id, text: 't' } });
  const B = (id, parent) => ({ id, type: 'sysml.Block', label: id.toUpperCase(), ...(parent ? { parent } : {}) });
  const cases = [
    [[R('a', 'b'), R('b', 'a')], ['b: parent a'], [['a', 'b'], ['b', undefined]]],
    [[R('a', 'a')], ['a: parent a'], [['a', undefined]]],
    [[R('a', 'c'), R('b', 'a'), R('c', 'b')], ['c: parent b'], [['a', 'c'], ['b', 'a'], ['c', undefined]]],
    // two cycles, a tail into one, and a chain with none: each cycle loses one contains, nothing else
    [[R('t', 'p'), R('p', 'q'), R('q', 'p'), B('x', 'y'), B('y', 'x'), R('z', 'x'), R('w'), R('u', 'w')], ['q: parent p', 'y: parent x'],
      [['t', 'p'], ['p', 'q'], ['q', undefined], ['x', 'y'], ['y', undefined], ['z', 'x'], ['w', undefined], ['u', 'w']]],
  ];
  for (const [nodes, cut, parents] of cases) {
    const m = { schemaVersion: 2, nodes, edges: [], views: [{ id: 'v', diagram: 'sysml.requirement', nodeIds: nodes.map(n => n.id) }] };
    const t = write(m, 'v'), notes = t.split('\n').filter(l => l.includes('not written')).map(l => l.trim());
    assert.deepEqual(notes, cut.map(c => `%% not written: ${c}: it would close a cycle of containment`), t);
    const back = read(t);
    assert.deepEqual(back.report.filter(r => r.status === 'skipped'), [], t);
    assert.deepEqual(back.model.nodes.map(n => [n.id, n.parent]), parents, t);
    assert.equal(write(back.model, back.model.views[0].id), write(read(write(back.model, back.model.views[0].id)).model, back.model.views[0].id), 'stable');
  }
});

// audit 36: a contains that closed a cycle was dropped only after every element had taken its first container, so a later
// container of the same element was refused as "contained by <the dropped owner> already" and the element kept no parent
test('a contains skipped for closing a cycle leaves its element free for a later container, and no report names an owner the model drops (audit 36)', () => {
  const r = read('requirementDiagram\nrequirement a {\n}\nrequirement b {\n}\nrequirement c {\n}\na - contains -> b\nb - contains -> a\nc - contains -> a\n');
  assert.deepEqual(lines(r), ['9 skipped: b - contains -> a: it would close a cycle of containment']);
  assert.deepEqual(r.model.nodes.map(n => [n.id, n.parent ?? null]), [['a', 'c'], ['b', 'a'], ['c', null]]);
  const self = read('requirementDiagram\nrequirement a {\n}\nrequirement b {\n}\nelement e {\n}\na - contains -> b\nb - contains -> a\na - contains -> a\ne - contains -> a\nb - contains -> b\n');
  assert.deepEqual(lines(self), ['9 skipped: b - contains -> a: it would close a cycle of containment', '10 skipped: a - contains -> a: it would close a cycle of containment',
    '12 skipped: b - contains -> b: b is contained by a already, and an element has one owner']);
  assert.deepEqual(self.model.nodes.map(n => [n.id, n.parent ?? null]), [['a', 'e'], ['b', 'a'], ['e', null]]);
  // every "contained by X already" names the parent the model keeps
  for (const m of [r, self]) for (const x of m.report) { const k = /: (\S+) is contained by (\S+) already/.exec(x.message); if (k) assert.equal(m.model.nodes.find(n => n.id === k[1]).parent, k[2]); }
  for (const m of [r.model, self.model]) { assert.deepEqual(core(m), []); assert.deepEqual(read(write(m, m.views[0].id)).report.filter(x => x.status === 'skipped'), []); }
});

test('entity codes (#lt; #quot; #35;) in names and field values read as their characters, a bad one as U+FFFD, said; the writer writes a # that would read as one as #35; (audit 48)', () => {
  const r = read('requirementDiagram\n  requirement "brake #lt;2#gt;" {\n    id: "R#35;1"\n    text: "stop in #lt; 2 s, #quot;hard#quot; braking #amp; #1;"\n  }\n  element "pad #quot;A#quot;" {\n    type: Block\n  }\n  "pad #quot;A#quot;" - satisfies -> "brake #lt;2#gt;"\n');
  assert.deepEqual(r.model.nodes.map(n => [n.label, n.props]), [['brake <2>', { reqId: 'R#1', text: 'stop in < 2 s, "hard" braking & \uFFFD' }], ['pad "A"', undefined]]);
  assert.equal(r.model.edges.length, 1);
  assert.deepEqual(r.report, [{ line: 4, status: 'approximated', message: '#1; names no character SVG or XML can hold: read as U+FFFD' }]);
  // a label, id or text holding what reads as a code round-trips; #99999999; (over six digits) is no code
  const m = { schemaVersion: 2, nodes: [{ id: 'a', type: 'sysml.Requirement', label: 'x #lt; y #35; #99999999; z', props: { reqId: 'R #amp; 1', text: 'a #quot;b#quot; #1; c' } },
    { id: 'b', type: 'sysml.Block', label: 'B#gt;' }], edges: [{ id: 'e', type: 'sysml.Satisfy', from: 'b', to: 'a' }], views: [{ id: 'requirements', diagram: 'sysml.requirement', nodeIds: ['a', 'b'] }] };
  const t = write(m), back = read(t);
  assert.match(t, /"x #35;lt; y #35;35; #99999999; z"/);
  assert.deepEqual([back.model.nodes, back.model.edges, back.report], [m.nodes, m.edges, []]);
});

test('a "string" (a name, a field\'s value) runs over line breaks to its closing quote, as Mermaid\'s qString (audit 49)', () => {
  const r = read('requirementDiagram\nrequirement "Log\n orders" {\n  id: 1\n  text: "The system shall\n  log every order"\n  risk: high\n}\nelement e {\n  type: "x\ny"\n}\ne - satisfies -> "Log\n orders"\n');
  assert.deepEqual(r.model.nodes.map(n => [n.id, n.label, n.props ?? null, n.ext ?? null]), [['Log-orders', 'Log\n orders', { reqId: '1', text: 'The system shall\n  log every order', risk: 'high' }, null],
    ['e', 'e', null, { mermaid: { type: 'x\ny' } }]]);
  assert.deepEqual(r.model.edges.map(e => [e.from, e.to, e.type]), [['e', 'Log-orders', 'sysml.Satisfy']]);
  assert.deepEqual(lines(r), ["9 approximated: e: an element's type and docref are kept under ext.mermaid and not drawn, as every other element's"]);
  // no closing quote after it: the line read as before
  const open = read('requirementDiagram\nrequirement r {\n  text: "never closed\n  risk: high\n}\n');
  assert.deepEqual([open.model.nodes[0].props, lines(open)], [{ text: '"never closed', risk: 'high' }, []]);
});

test('a field\'s value holding a line feed is written in quotes over its lines and read back, as Mermaid\'s qString reads it (audit 50)', () => {
  // Mermaid 12.3.0's parser reads this as setNewElementType("simulation\nmodel") and setNewElementDocRef("spec\nv2")
  const r = read('requirementDiagram\nelement e {\ntype: "simulation\nmodel"\ndocref: "spec\nv2"\n}\n');
  assert.deepEqual(r.model.nodes[0].ext, { mermaid: { type: 'simulation\nmodel', docref: 'spec\nv2' } });
  const t = write(r.model);
  assert.doesNotMatch(t, /not written/, t);
  assert.deepEqual(read(t).model.nodes[0].ext, r.model.nodes[0].ext);
  const model = reqId => ({ schemaVersion: 2, nodes: [{ id: 'r1', type: 'sysml.Requirement', label: 'R', props: { reqId } }], edges: [], views: [{ id: 'v', diagram: 'sysml.requirement', nodeIds: ['r1'] }] });
  for (const reqId of ['a\nb', 'a\n  b c', '\na', 'a\n', 'a\n}\nb', 'x%%\ny']) {
    const w = write(model(reqId), 'v');
    assert.doesNotMatch(w, /not written/, w);
    assert.equal(read(w).model.nodes[0].props.reqId, reqId, w);
  }
  // a carriage return (a line's \r the reader drops) or a line that starts %% (Mermaid takes it out as a comment): not written
  for (const reqId of ['a\r\nb', 'a\n%% c', 'a\n  %%c']) assert.match(write(model(reqId), 'v'), /not written: r1: reqId .*which Mermaid's quotes cannot hold/s, reqId);
});

test('a %% comment line inside a "string" over lines is taken out, as Mermaid\'s cleanupComments does before it parses, its quotes not counted, and said (audit 51)', () => {
  const r = read('requirementDiagram\n  requirement r {\n    id: 1\n    text: "first\n    %% reviewer: "drop" this\n\n    %% two\n    second"\n  }\n');
  assert.deepEqual(r.model.nodes[0].props, { reqId: '1', text: 'first\n    second' });
  assert.deepEqual(r.report.map(x => [x.line, x.status, x.message]), [[5, 'approximated', 'a %% line inside a "string" is a comment to Mermaid, which takes it out first: not read']]);
});

test('audit 54: a requirement whose name holds a run of 200,000 dashes and a space is read in linear time (before: 16 s), its id keeping the run (timed)', () => {
  const d = '-'.repeat(200000), t = performance.now(), r = read(`requirementDiagram\nrequirement "a${d}b x-" {\nid: 1\n}\n`);
  assert.ok(performance.now() - t < 1000, `${Math.round(performance.now() - t)} ms`);
  assert.equal(r.model.nodes[0].id, `a${d}b-x`);
});

test('audit 84 [28]: writeMermaidRequirement reports distinct missing-id inline view.edges individually and deduplicates duplicate string-id model.edges', () => {
  const nodes = [
    { id: 'A', type: 'sysml.Block', label: 'A' },
    { id: 'B', type: 'sysml.Requirement', label: 'B', props: { reqId: 'R1', text: 't1' } },
    { id: 'X', type: 'sysml.Block', label: 'X' },
    { id: 'Y', type: 'sysml.Requirement', label: 'Y', props: { reqId: 'R2', text: 't2' } },
  ];

  // 1) array view.edges with two distinct missing-id inline objects must not collapse as "listed twice"
  const inlineMissing = write({
    schemaVersion: 2,
    nodes: nodes.slice(0, 2),
    edges: [],
    views: [{
      id: 'v',
      diagram: 'sysml.requirement',
      nodeIds: ['A', 'B'],
      edges: [{ type: 'other.Edge', from: 'A', to: 'B' }, { type: 'sysml.Satisfy', from: 'A', to: 'B' }],
    }],
  });
  assert.doesNotMatch(inlineMissing, /listed twice/, inlineMissing);
  assert.deepEqual(inlineMissing.split('\n').filter(l => l.includes('not written')).map(l => l.trim()), [
    '%% not written: undefined (other.Edge)',
    '%% not written: undefined (sysml.Satisfy)',
  ]);

  // 2) array view.edges repeating a string id keeps "listed twice in the view, written once"
  const dupListed = write({
    schemaVersion: 2,
    nodes: nodes.slice(0, 2),
    edges: [{ id: 'e1', type: 'sysml.Satisfy', from: 'A', to: 'B' }],
    views: [{ id: 'v', diagram: 'sysml.requirement', nodeIds: ['A', 'B'], edges: ['e1', 'e1'] }],
  });
  assert.match(dupListed, /%% not written: e1: listed twice in the view, written once/, dupListed);
  assert.equal(dupListed.split('\n').filter(l => l.includes('A - satisfies -> B')).length, 1, dupListed);

  // 3) omitted view.edges with duplicate string ids deduplicates cleanly
  const dupModel = write({
    schemaVersion: 2,
    nodes: nodes.slice(0, 2),
    edges: [
      { id: 'e1', type: 'sysml.Satisfy', from: 'A', to: 'B' },
      { id: 'e1', type: 'sysml.Satisfy', from: 'A', to: 'B' },
    ],
    views: [{ id: 'v', diagram: 'sysml.requirement', nodeIds: ['A', 'B'] }],
  });
  assert.equal(dupModel.split('\n').filter(l => l.includes('A - satisfies -> B')).length, 1, dupModel);
  assert.deepEqual(dupModel.split('\n').filter(l => l.includes('not written')).map(l => l.trim()), [
    '%% not written: e1 (sysml.Satisfy)',
  ]);
  const back = read(dupModel);
  assert.deepEqual(back.report, [], dupModel);
  assert.equal(back.model.edges.length, 1);

  const dupAfterOther = write({
    schemaVersion: 2,
    nodes,
    edges: [
      { id: 'dup', type: 'other.Edge', from: 'A', to: 'B' },
      { id: 'dup', type: 'sysml.Satisfy', from: 'A', to: 'B' },
      { id: 'off', type: 'sysml.Satisfy', from: 'X', to: 'Y' },
      { id: 'off', type: 'sysml.Satisfy', from: 'A', to: 'B' },
    ],
    views: [{ id: 'v', diagram: 'sysml.requirement', nodeIds: ['A', 'B'] }],
  });
  assert.doesNotMatch(dupAfterOther, /A - satisfies -> B/, dupAfterOther);
  assert.deepEqual(dupAfterOther.split('\n').filter(l => l.includes('not written')).map(l => l.trim()), [
    '%% not written: dup (other.Edge)',
    '%% not written: dup (sysml.Satisfy)',
    '%% not written: off (sysml.Satisfy)',
  ]);

  // 4) omitted view.edges with multiple missing-id edges reports each individually
  const omittedMissing = write({
    schemaVersion: 2,
    nodes: nodes.slice(0, 2),
    edges: [{ type: 'other.Edge', from: 'A', to: 'B' }, { type: 'sysml.Satisfy', from: 'A', to: 'B' }],
    views: [{ id: 'v', diagram: 'sysml.requirement', nodeIds: ['A', 'B'] }],
  });
  assert.deepEqual(omittedMissing.split('\n').filter(l => l.includes('not written')).map(l => l.trim()), [
    '%% not written: undefined (other.Edge)',
    '%% not written: undefined (sysml.Satisfy)',
  ]);
});

test('audit 85 [25]: readMermaidRequirement handles standalone CR and mixed CR/CRLF/LF line endings', () => {
  const lf = '---\ntitle: Req CR\n---\nrequirementDiagram\n  requirement R1 {\n    id: "1"\n    text: "line 1\nline 2"\n  }\n  element E1 {\n    type: block\n  }\n  E1 - satisfies -> R1';
  const base = read(lf);
  for (const input of [lf.replaceAll('\n', '\r'), lf.split('\n').map((l, k) => l + (k % 2 ? '\r' : '\r\n')).join('')]) {
    const got = read(input);
    assert.deepEqual(got.model, base.model);
    assert.deepEqual(got.report, base.report);
  }
});

test('audit 86 [15]: writeMermaidRequirement survives Proxy models, prototype getters, and unprobed Proxy traps', () => {
  const proxyBomb = new Proxy({}, { get() { throw new Error('proxy boom'); } });
  class BadNode { get id() { throw new Error('node id boom'); } }
  class BadView { constructor(d) { this._d = d; } get diagram() { return this._d; } get id() { throw new Error('view id boom'); } }
  const idProxy = new Proxy({}, { get(t, k) { if (k === 'id') throw new Error('id proxy boom'); return t[k]; } });
  const unprobedProps = new Proxy({}, {
    get(t, k) { if (k === 'verifyMethod') throw new Error('verify boom'); return t[k]; },
  });
  let reads = 0;
  const secondReadProxy = new Proxy({ id: 'R1', type: 'sysml.Requirement', label: 'R1', props: { reqId: 'R1', text: 't' } }, {
    get(t, k) { if (k === 'label' && ++reads > 1) throw new Error('second read boom'); return t[k]; },
  });

  assert.equal(typeof write(proxyBomb), 'string');
  assert.equal(typeof write({ schemaVersion: 2, nodes: [new BadNode()], edges: [], views: [{ id: 'v', diagram: 'sysml.requirement', nodeIds: [] }] }), 'string');
  assert.equal(typeof write({ schemaVersion: 2, nodes: [], edges: [], views: [new BadView('sysml.requirement')] }), 'string');

  for (const hostile of [new BadNode(), idProxy]) {
    const out = write({ schemaVersion: 2, nodes: [{ id: 'OK', type: 'sysml.Requirement', label: 'OK', props: { reqId: 'R1', text: 't' } }, hostile], edges: [], views: [{ id: 'v', diagram: 'sysml.requirement', nodeIds: ['OK'] }] });
    assert.match(out, /requirement OK/);
  }
  const scrubbed = write({ schemaVersion: 2, nodes: [{ id: 'R1', type: 'sysml.Requirement', label: 'R1', props: unprobedProps }], edges: [], views: [{ id: 'v', diagram: 'sysml.requirement', nodeIds: ['R1'] }] });
  assert.match(scrubbed, /requirement R1/);
  const caught = write({ schemaVersion: 2, nodes: [secondReadProxy], edges: [], views: [{ id: 'v', diagram: 'sysml.requirement', nodeIds: ['R1'] }] });
  assert.match(caught, /^%% not written: the model \(second read boom\)/);
});

test('audit 88 [21]: readMermaidRequirement preserves trailing spaces and tabs before newline in multiline quoted values', () => {
  const model = {
    schemaVersion: 2,
    root: 'v',
    nodes: [
      { id: 'r1', type: 'sysml.Requirement', label: 'r1', props: { reqId: 'a \n  b', text: 'first\t\n  second', risk: 'low', verifyMethod: 'test' } },
      { id: 'r2', type: 'sysml.Requirement', label: 'r2', props: { reqId: ' \n ', text: ' \t\n ', risk: 'low', verifyMethod: 'test' } },
      { id: 'e1', type: 'sysml.Block', label: 'e1', ext: { mermaid: { type: 't  \n  2', docref: 'd\t \n  2' } } },
    ],
    edges: [],
    views: [{ id: 'v', diagram: 'sysml.requirement', nodeIds: ['r1', 'r2', 'e1'] }],
  };
  const txt = write(model);
  assert.doesNotMatch(txt, /%% not written:/, txt);
  const back = read(txt);
  assert.deepEqual(back.report.filter(r => !ONCE.test(r.message)), [], txt);
  assert.equal(back.model.nodes.find(n => n.id === 'r1').props.reqId, 'a \n  b');
  assert.equal(back.model.nodes.find(n => n.id === 'r1').props.text, 'first\t\n  second');
  assert.equal(back.model.nodes.find(n => n.id === 'r2').props.reqId, ' \n ');
  assert.equal(back.model.nodes.find(n => n.id === 'r2').props.text, ' \t\n ');
  assert.deepEqual(back.model.nodes.find(n => n.id === 'e1').ext.mermaid, { type: 't  \n  2', docref: 'd\t \n  2' });

  // Unclosed multiline quote falls back to single-line trimmed read as before (audit 49)
  const unclosed = read('requirementDiagram\n  requirement R1 {\n    text: "open  \n    risk: high\n  }\n');
  assert.deepEqual(unclosed.report, []);
  assert.deepEqual(unclosed.model.nodes[0].props, { text: '"open', risk: 'high' });
});

test('audit 90 [20]: writeMermaidRequirement quotes non-text objects with jsonText across direction and sibling %% not written: diagnostics', () => {
  const o = { a: 1 };
  const m = { schemaVersion: 2, title: o, root: ['r'],
    nodes: [{ id: 'A', type: 'sysml.Requirement', label: 'A', props: { reqId: '1', text: 'one', risk: 'low', verifyMethod: 'test' } }],
    edges: [],
    views: [{ id: 'v', diagram: 'sysml.requirement', title: 'View', direction: o, nodeIds: ['A'] }] };
  const out = write(m, 'v');
  assert.doesNotMatch(out, /\[object Object\]/, out);
  for (const line of [
    "the model's title {\"a\":1}, read back as the view's",
    "the model's root [\"r\"], read back as the view's id",
    "v: direction {\"a\":1}: written as Mermaid's LR, as it is drawn",
  ]) assert.ok(out.includes(`%% not written: ${line}\n`), `${line}\n${out}`);
  const arrDir = write({ schemaVersion: 2, nodes: [{ id: 'A', type: 'sysml.Requirement', label: 'A' }],
    views: [{ id: 'v', diagram: 'sysml.requirement', direction: ['down'], nodeIds: ['A'] }] }, 'v');
  assert.ok(arrDir.includes("%% not written: v: direction [\"down\"]: written as Mermaid's LR, as it is drawn\n"), arrDir);
  assert.equal(write({ views: [{ id: 'v', diagram: o }] }, 'v'), '%% not written: view v, a {"a":1} view, not a sysml.requirement one\n');
  const back = read(out);
  assert.deepEqual(back.report, []);
  assert.ok(!JSON.stringify(back.model).includes('object Object'));
});
