// The API reference (docs/api/*.md) against the types it documents: every name lib/*.d.ts exports appears on some page
// (each diagram type's own vocabulary on its Diagrams page, docs/types/<type>.md, whose "How to write it" part is
// tools/types.md's section), every exported function's signature is quoted as the .d.ts has it, and every relative link
// and anchor resolves.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..'), api = join(root, 'docs/api');
const read = p => readFileSync(p, 'utf8');
const pages = Object.fromEntries(readdirSync(api).filter(f => f.endsWith('.md')).map(f => [f, read(join(api, f))]));
const types = read(join(root, 'tools/types.md'));   // the "How to write it" parts of the type pages
const all = [...Object.values(pages), types].join('\n');
const dts = readdirSync(join(root, 'lib')).filter(f => f.endsWith('.d.ts')).map(f => read(join(root, 'lib', f)));

test('the API reference has its seven pages', () => {
  assert.deepEqual(Object.keys(pages).sort(), ['apply-and-commands.md', 'element-and-plugins.md', 'events-and-state.md', 'index.md',
    'model-and-schema.md', 'render.md', 'typed-diagrams.md']);
});

test('every name lib/*.d.ts exports appears on some API page or type page', () => {
  const names = dts.flatMap(s => [...s.matchAll(/^export\s+(?:declare\s+)?(?:function|interface|type|class|const)\s+(\w+)/gm)].map(m => m[1]));
  assert.ok(names.length > 100, `only ${names.length} exports found`);
  const missing = [...new Set(names)].filter(n => !new RegExp(`\\b${n}\\b`).test(all));
  assert.deepEqual(missing, [], `not in docs/api/*.md or tools/types.md: ${missing.join(', ')}`);
});

test('every exported function of lib/umlimator.d.ts is quoted with its signature as the .d.ts has it', () => {
  const sigs = [...read(join(root, 'lib/umlimator.d.ts')).matchAll(/^export (function .+;)$/gm)].map(m => m[1]);
  assert.ok(sigs.length >= 19, `only ${sigs.length} functions found`);
  const stale = sigs.filter(s => !all.includes(s));
  assert.deepEqual(stale, [], 'a signature on the API pages differs from lib/umlimator.d.ts');
});

test('a Handle method whose doc comment says it resolves true is typed Promise<boolean>, and is quoted on the API pages as the .d.ts has it (audit 15)', () => {
  const d = read(join(root, 'lib/umlimator.d.ts')), handle = d.slice(d.indexOf('export interface Handle'), d.indexOf('\n}', d.indexOf('export interface Handle')));
  const members = [...handle.matchAll(/\/\*\*((?:(?!\*\/)[\s\S])*)\*\/\s*\n\s*(\w+\(.*\): .+;)\n/g)];
  assert.ok(members.length > 10, `only ${members.length} methods found`);
  const wrong = members.filter(([, doc, sig]) => /Resolves true/.test(doc) && !/: Promise<boolean>;$/.test(sig)).map(m => m[2]);
  assert.deepEqual(wrong, [], 'resolves true or false, typed otherwise');
  const quoted = members.map(m => m[2]).filter(sig => all.includes('\n' + sig.slice(0, sig.indexOf('(') + 1)) && !all.includes(sig));
  assert.deepEqual(quoted, [], 'a Handle method quoted on the API pages differs from lib/umlimator.d.ts');
});

test('the Element doc comment names every diagram type umlimator/all draws (audit 15)', async () => {
  const { validate } = await import('../lib/umlimator-all.js'), { targets } = await import('../docs/diagrams/examples/check.mjs');
  const line = read(join(root, 'lib/umlimator.d.ts')).split('\n').find(l => l.includes('umlimator/all draws `uml.class`'));
  const types = [...new Set(targets().flatMap(([, url]) => JSON.parse(read(url)).views.map(v => v.diagram)).filter(Boolean))];
  const drawn = types.filter(t => !validate({ schemaVersion: 2, nodes: [], views: [{ id: 'v', title: 'v', diagram: t, nodeIds: [] }] }).some(p => /not drawn/.test(p.message)));
  assert.ok(drawn.length >= 28, `only ${drawn.length} drawn`);
  assert.deepEqual(drawn.filter(t => !line.includes('`' + t + '`')), [], 'drawn, but the comment says plain cards');
});

// a heading's anchor as GitHub and VitePress both make it for the plain headings these pages use; a repeat gets -1, -2
const anchors = md => {
  const seen = {}, out = new Set();
  for (const [, h] of md.replace(/^(```|````)[\s\S]*?^\1/gm, '').matchAll(/^#{1,6} (.+)$/gm)) {
    const own = /\{#([\w-]+)\}$/.exec(h);   // an id the heading sets ({#model})
    if (own) { out.add(own[1]); continue; }
    const base = h.replace(/`/g, '').trim().toLowerCase().replace(/[^\w\- ]/g, '').replace(/ /g, '-');
    out.add(seen[base] ? `${base}-${seen[base]}` : base); seen[base] = (seen[base] || 0) + 1;
  }
  return out;
};

test('every relative link on the API pages names a file that exists, and an anchor that heading makes', () => {
  const broken = [];
  for (const [f, md] of Object.entries(pages)) {
    const text = md.replace(/^(```|````)[\s\S]*?^\1/gm, '');
    for (const [, href] of text.matchAll(/\]\(([^)\s]+)\)/g)) {
      if (/^[a-z]+:/.test(href)) continue;
      const [path, hash] = href.split('#'), target = path ? resolve(api, path) : join(api, f);
      if (!existsSync(target)) { broken.push(`${f}: ${href} (no file)`); continue; }
      if (hash && target.endsWith('.md') && !anchors(read(target)).has(hash)) broken.push(`${f}: ${href} (no heading)`);
    }
  }
  assert.deepEqual(broken, []);
});

test('audit 20: every prop the sequence, communication and timing panels offer on a message is declared in its .d.ts props and listed on its type page (tools/types.md)', async () => {
  const { diagramOf } = await import('../src/core/registry.js'); await import('../src/map/typed.js');
  for (const f of ['sequence', 'communication', 'timing']) await import(`../src/uml/${f}.js`);
  const d = read(join(root, 'lib/umlimator.d.ts')), doc = types;
  for (const [diagram, name] of [['uml.sequence', 'UmlMessageProps'], ['uml.communication', 'UmlMessageProps'], ['uml.timing', 'UmlTimingMessageProps']]) {
    const keys = diagramOf({ diagram }).props['uml.Message'].map(f => f.key), decl = (d.match(new RegExp(`interface ${name} \\{([^}]*)\\}`)) || [])[1] || '';
    const row = doc.split('\n').find(l => l.startsWith(`| \`${name}\` |`)) || '';
    assert.deepEqual(keys.filter(k => !new RegExp(`\\b${k}\\?:`).test(decl)), [], `${diagram}: not in ${name}`);
    assert.deepEqual(keys.filter(k => !row.includes(`\`${k}\``)), [], `${diagram}: not in the ${name} row`); }
});

test('audit 22: drift()\'s page says what an entry with one end that is no name does, as drift() does it', async () => {
  const { drift } = await import('../lib/umlimator.js');
  const model = { nodes: [{ id: 'api', label: 'API' }], edges: [], views: [{ id: 'v', nodeIds: ['api'] }] };
  for (const o of [{ from: 'ghost', to: null }, { from: 'ghost', to: {} }, { parent: 'ghost', child: true, callCount: 3 }, { from: 'ghost' }])
    assert.deepEqual(drift(model, [o]).counts, { carried: 0, undrawn: 0, idle: 0, unknown: 0, unmatched: ['ghost'] }, JSON.stringify(o));
  const page = pages['apply-and-commands.md'];
  assert.ok(!/is skipped, and names no service|An entry with no end names none/.test(page), 'the page says such an entry is skipped whole');
  assert.match(page, /other end, when it is a name with no card, is still listed in `counts\.unmatched`/);
  assert.match(page, /\| `counts\.unmatched` \|[^\n]*the other end of its entry is still listed/);
});

test('audit 24: delete\'s rows say that a model element under a node one view alone holds is kept and lifted, as apply() does it', async () => {
  const { apply } = await import('../lib/umlimator-all.js');
  const m = { schemaVersion: 2, nodes: [{ id: 'M', type: 'uml.ActivityPartition', label: 'Shop' }, { id: 'x', type: 'uml.Action', label: 'Pack', parent: 'P' }], edges: [],
    views: [{ id: 'v', diagram: 'uml.activity', nodeIds: ['M', 'P', 'x'], nodes: [{ id: 'P', type: 'uml.ActivityPartition', label: 'Floor', parent: 'M' }] }, { id: 'w', diagram: 'uml.activity', nodeIds: ['M', 'x'] }] };
  assert.equal(apply(m, { op: 'delete', id: 'P' }).nodes.find(n => n.id === 'x').parent, 'M', 'kept, under its nearest owner left');
  assert.throws(() => apply(m, [{ op: 'add', element: { id: 'y', type: 'uml.Action', label: 'Y' } }, { op: 'reparent', id: 'y', parent: 'P' }]), /lives in view "v" only/);
  const row = (page, cell) => (page.split('\n').find(l => l.startsWith(cell)) || '');
  assert.match(row(pages['apply-and-commands.md'], '| `delete` |'), /kept: it moves to its nearest owner left, else to none/);
  assert.match(row(pages['apply-and-commands.md'], '| `reparent` |'), /under it throws, and `validate\(\)` warns/);
  assert.match(row(read(join(root, 'docs/use/editing.md')), '| `delete` (Shift + Delete) |'), /except a model element under a node only this view holds: it moves to its nearest owner left/);
});

// audit 26: render.md said render() replaced the container's content and destroy() left it empty; render() appends the
// map's element after what the container holds (mountPage(document.body) needs that) and destroy() removes that element
// alone. tests/embed.html checks the behaviour in a browser
test('render.md says render() appends the map\'s element and destroy() removes it alone', () => {
  const r = pages['render.md'];
  assert.doesNotMatch(r, /earlier content is replaced|leaves it empty|container is left empty|shadow root on the container/);
  assert.match(r, /The map's element is appended after what it already holds/); assert.match(r, /`destroy\(\)` removes only the map's element/);
  assert.match(r, /removes\s+the map's element \(whatever else the container holds stays\)/);
});

// audit 29: what Geometry declares an edge always has, every view's layout() gives it (a typed view's lines have no weight or wk)
test('every field Geometry declares required on an edge or a node is on every line and card layout() returns, in every example view', async () => {
  const { layout } = await import('../lib/umlimator-all.js');
  const d = read(join(root, 'lib/umlimator.d.ts')), g = d.slice(d.indexOf('export interface Geometry'), d.indexOf('\n}', d.indexOf('export interface Geometry')));
  const fields = kind => { let body = g.slice(g.indexOf(`${kind}: {`) + kind.length + 3); body = body.slice(0, body.indexOf('}[];'));
    for (let b = ''; b !== body;) { b = body; body = body.replace(/\{[^{}]*\}/g, ''); } // the fields of the line or card itself, not those of its label box
    return [...body.matchAll(/(?:^|;)\s*(\w+)(\??):/g)].filter(m => !m[2]).map(m => m[1]); };
  const need = { edges: fields('edges'), nodes: fields('nodes') };
  assert.deepEqual(need, { edges: ['from', 'to', 'ids', 'pts'], nodes: ['id', 'x', 'y', 'w', 'h'] });
  const md = read(join(root, 'docs/api/render.md')), mg = md.slice(md.indexOf('interface Geometry'), md.indexOf('\n}', md.indexOf('interface Geometry')));
  assert.equal(mg.replace(/^export /, ''), g.replace(/^export /, ''), 'render.md quotes Geometry as the .d.ts has it');
  const missing = new Set(), warn = console.warn; console.warn = () => {};
  try { for (const f of readdirSync(join(root, 'examples')).filter(f => f.endsWith('.json') && !f.startsWith('.')).sort().concat(['../tests/class-minimal.json'])) { const m = JSON.parse(read(join(root, 'examples', f)));
    for (const v of (m.views || []).filter(v => v && v.id)) { const out = layout(m, v.id);
      for (const k of ['edges', 'nodes']) out[k].forEach(x => need[k].forEach(n => { if (x[n] === undefined) missing.add(`${v.diagram || 'map'} ${k}.${n}`); })); } } } finally { console.warn = warn; }
  assert.deepEqual([...missing], []);
});

// audit 29: the MapView edges row names each typed view that leaves out a listed line of another kind
test('the edges row of model-and-schema.md names every typed view that does not draw a listed line of another kind', async () => {
  const { layout } = await import('../lib/umlimator-all.js');
  const row = (pages['model-and-schema.md'].match(/^\| `edges` \| The lines it draws.*$/m) || [''])[0];
  const word = { 'uml.state-machine': 'state machine', 'sysml.requirement': 'requirement', 'uml.sequence': 'sequence', 'uml.timing': 'timing', 'uml.communication': 'communication',
    'uml.interaction-overview': 'interaction overview', mindmap: 'mindmap', gcp: 'cloud', azure: 'cloud', aws: 'cloud', 'c4.dynamic': 'C4 dynamic' };
  const types = { 'uml.class': 'uml.Class', 'uml.package': 'uml.Package', 'uml.object': 'uml.InstanceSpecification', 'uml.use-case': 'uml.UseCase', 'uml.component': 'uml.Component',
    'uml.deployment': 'uml.Node', 'sysml.block-definition': 'sysml.Block', 'sysml.requirement': 'sysml.Requirement', er: 'er.Entity', flowchart: 'flow.Process', dfd: 'dfd.Process',
    'uml.activity': 'uml.Action', 'uml.state-machine': 'uml.State', 'c4.context': 'c4.SoftwareSystem', 'c4.container': 'c4.Container', 'c4.dynamic': 'c4.Container',
    'c4.deployment': 'c4.DeploymentNode', bpmn: 'bpmn.Task', gcp: 'gcp.Product', azure: 'azure.Service', mindmap: 'mindmap.Topic', 'uml.sequence': 'uml.Lifeline',
    'uml.communication': 'uml.Lifeline', 'uml.timing': 'uml.Lifeline', 'uml.interaction-overview': 'uml.InteractionUse' };
  const left = [], warn = console.warn; console.warn = () => {};
  try { for (const [d, t] of Object.entries(types)) { const own = ['uml.package', 'uml.component', 'uml.class', 'uml.use-case', 'uml.deployment', 'uml.object', 'sysml.block-definition'].includes(d);
    const m = { schemaVersion: 2, nodes: [{ id: 'a', type: t, label: 'A' }, { id: 'b', type: t, label: 'B', ...(d === 'mindmap' ? { parent: 'a' } : {}) }],
      edges: [{ id: 'x', type: own ? 'er.Relationship' : 'uml.Dependency', from: 'a', to: 'b', label: 'xx' }], views: [{ id: 'v', diagram: d, nodeIds: ['a', 'b'], edges: ['x'] }] };
    if (!layout(m, 'v').edges.some(e => e.id === 'x' || e._id === 'x' || (e.ids || []).includes('x'))) left.push(d); } } finally { console.warn = warn; }
  assert.ok(left.includes('uml.state-machine') && left.length > 5, left.join(', '));
  assert.deepEqual(left.filter(d => !word[d] || !row.includes(word[d])), [], 'a view that leaves the line out, which the row does not name');
});

test('every model field the map-repo skill tells the agent to set is in one of the two references it names for every field (audit 36)', () => {
  const skill = read(join(root, 'plugins/umlimator/skills/map-repo/SKILL.md'));
  const schema = read(join(root, 'engine/references/schema.md')), types = read(join(root, 'lib/umlimator.d.ts'));
  assert.match(skill, /Every field: `engine\/references\/schema\.md` \(Map model\) and `lib\/umlimator\.d\.ts`/);
  const block = skill.match(/```jsonc\n([\s\S]*?)```/)[1];
  const rows = skill.split('\n').filter(l => l.startsWith('| ')).map(l => l.split(' | ').slice(1).join(' | '));
  const fields = new Set([...block.matchAll(/"(\w+)":/g), ...rows.flatMap(r => [...r.matchAll(/`"?([a-z]\w*)"?(?::[^`]*)?`/gi)])].map(m => m[1]));
  for (const f of ['fromSide', 'toSide', 'gap', 'rgap', 'loop', 'layout']) assert.ok(fields.has(f), `the skill no longer names ${f}`);
  const named = f => new RegExp(`\`${f}\\b|"${f}"`).test(schema) || new RegExp(`\\b${f}\\??:`).test(types);
  assert.deepEqual([...fields].filter(f => !named(f)), [], 'fields the skill sets that neither schema.md nor lib/umlimator.d.ts names');
});

test('audit 43: risks.md M11 and C10 and the diff Action guide say a map view\'s reorder reads "moves", as diff() says it', async () => {
  const { diff } = await import('../lib/umlimator.js');
  const a = { nodes: ['a', 'b', 'c', 'd', 'e'].map(id => ({ id, label: id.toUpperCase() })), edges: [], views: [{ id: 'v', title: 'V', nodeIds: ['a', 'b', 'c', 'd', 'e'] }] };
  const b = structuredClone(a); b.views[0].nodeIds = ['b', 'a', 'c', 'd', 'e'];
  assert.deepEqual([diff(a, b).summary, diff(a, b).views], [['moves B to the start in the view V'], ['v']]);
  const c = structuredClone(a); c.views[0].nodeIds = ['e', 'd', 'c', 'b', 'a'];
  assert.match(diff(a, c).summary.join(), /^reorders \d+ cards in the view V$/);
  const risks = read(join(root, 'docs/diagrams/risks.md')), guide = read(join(root, 'docs/use/github-action.md'));
  const row = id => risks.split('\n').find(l => l.startsWith(`| ${id} |`));
  assert.doesNotMatch(row('M11'), /Maps are diffed as before/);
  assert.match(row('M11'), /a map's included, reads "moves `X` after `Y`" \(or "to the start"\), or "reorders `N` cards"/);
  assert.match(row('C10'), /a view's cards in a new order read "moves `X` after `Y`" or "reorders `N` cards" on a map too/);
  assert.match(guide, /cards in a new order read "moves X after Y" or "moves X to the start", or "reorders N cards"/);
});

// audit 63: the history() section said `limit` capped the models kept; push() keeps `limit` steps back plus the model now.
// The page's own example, history(model, N) allows K undos, is run against the real history()
test('the history() section says what `limit` caps, and its example holds', async () => {
  const { history } = await import('../lib/umlimator.js'), page = pages['apply-and-commands.md'];
  assert.ok(!/caps how many models/.test(page), 'history(): `limit` caps steps back, not models');
  const ex = /`history\(model, (\d+)\)` allows (\w+) undos/.exec(page);
  assert.ok(ex, 'the history() section gives an example of `limit`');
  const words = { one: 1, two: 2, three: 3, four: 4, five: 5 }, limit = Number(ex[1]), said = words[ex[2]] ?? Number(ex[2]);
  const h = history({ n: 0 }, limit); for (let i = 1; i <= limit + 3; i++) h.push({ n: i });
  let undos = 0; while (h.canUndo) { h.undo(); undos++; }
  assert.equal(undos, said, `history(model, ${limit}) allows ${undos} undos, the page says ${said}`);
});

test('mountPage options.docs is declared in lib/umlimator.d.ts and documented in docs/api/render.md (audit 83 #34)', () => {
  const dts = read(join(root, 'lib/umlimator.d.ts'));
  const md = read(join(root, 'docs/api/render.md'));
  const dtsLine = dts.split('\n').find(l => l.includes('function mountPage('));
  assert.ok(dtsLine && /\bdocs\?\s*:\s*string\b/.test(dtsLine), `mountPage in lib/umlimator.d.ts must declare docs?: string: ${dtsLine}`);
  const secStart = md.indexOf('## mountPage');
  const sec = secStart >= 0 ? md.slice(secStart) : '';
  assert.ok(/\bdocs\b/.test(sec) && /mountPage\([^)]*docs\?\s*:\s*string/.test(sec), 'docs/api/render.md mountPage section must document options.docs');
});

test('lib/umlimator.d.ts does not retain stale (unreleased) markers on shipped fields (audit 83 #37)', () => {
  const dts = read(join(root, 'lib/umlimator.d.ts'));
  assert.ok(!/\(unreleased\)/.test(dts), 'shipped 0.46.1 fields associationClass and BpmnElementProps.default should not say (unreleased)');
});

test('api-docs relative paths resolve from repo root when cwd differs (audit 84 #39)', () => {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const out = execFileSync(process.execPath, ['--test', '--test-reporter=spec', '--test-name-pattern=\\(audit 83 #', fileURLToPath(import.meta.url)], { cwd: tmpdir(), env, encoding: 'utf8' });
  assert.match(out, /\bpass 2\b/);
});

test('UmlPresent.collapsed in lib/umlimator.d.ts, lib/umlimator.schema.json, and docs/api/typed-diagrams.md covers every shipped compartment (audit 84 #15)', async () => {
  const { layout } = await import('../lib/umlimator-all.js');
  const warn = console.warn; console.warn = () => {};
  const cases = [
    [{ schemaVersion: 2, nodes: [
      { id: 'c', type: 'uml.Class', label: 'C', members: [{ id: 'c.a', type: 'uml.Property', label: 'id' }, { id: 'c.o', type: 'uml.Operation', label: 'save' }] },
      { id: 'e', type: 'uml.Enumeration', label: 'E', members: [{ id: 'e.l', type: 'uml.EnumerationLiteral', label: 'NEW' }] },
    ], views: [{ id: 'v', diagram: 'uml.class', nodeIds: ['c', 'e'] }] }, 'v', [['c', 'attributes'], ['c', 'operations'], ['e', 'literals']]],
    [{ schemaVersion: 2, nodes: [
      { id: 'i', type: 'uml.InstanceSpecification', label: 'o', props: { classifier: 'Order' }, members: [{ id: 'i.s', type: 'uml.Slot', label: 'total', props: { value: '10' } }] },
    ], views: [{ id: 'v', diagram: 'uml.object', nodeIds: ['i'] }] }, 'v', [['i', 'slots']]],
    [{ schemaVersion: 2, nodes: [
      { id: 's', type: 'uml.State', label: 'Idle', props: { entry: 'go' } },
    ], views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds: ['s'] }] }, 'v', [['s', 'activities']]],
    [{ schemaVersion: 2, nodes: [
      { id: 't', type: 'er.Entity', label: 'book', members: [
        { id: 't.k', type: 'er.Column', label: 'id', props: { primaryKey: true, dataType: 'int' } },
        { id: 't.c', type: 'er.Column', label: 'title', props: { dataType: 'text' } },
      ] },
    ], views: [{ id: 'v', diagram: 'er', nodeIds: ['t'] }] }, 'v', [['t', 'keys'], ['t', 'columns']]],
    [{ schemaVersion: 2, nodes: [
      { id: 'r', type: 'sysml.Requirement', label: 'Range', props: { reqId: 'R1', text: 'Need' } },
    ], views: [{ id: 'v', diagram: 'sysml.requirement', nodeIds: ['r'] }] }, 'v', [['r', 'requirement']]],
    [{ schemaVersion: 2, nodes: [
      { id: 'vt', type: 'sysml.ValueType', label: 'Energy', props: { unit: 'Wh', quantityKind: 'energy' } },
      { id: 'blk', type: 'sysml.Block', label: 'Bike', members: [
        { id: 'b.p', type: 'sysml.PartProperty', label: 'frame' },
        { id: 'b.r', type: 'sysml.ReferenceProperty', label: 'rider' },
        { id: 'b.v', type: 'sysml.ValueProperty', label: 'mass' },
        { id: 'b.c', type: 'sysml.ConstraintProperty', label: 'eq' },
        { id: 'b.o', type: 'uml.Operation', label: 'ride' },
        { id: 'b.pt', type: 'sysml.Port', label: 'pwr' },
        { id: 'b.f', type: 'sysml.FlowProperty', label: 'in dc', props: { direction: 'in' } },
        { id: 'b.x', type: 'uml.Property', label: 'misc' },
      ] },
      { id: 'cb', type: 'sysml.ConstraintBlock', label: 'Eq', members: [{ id: 'cb.a', type: 'sysml.ConstraintParameter', label: 'x' }] },
    ], views: [{ id: 'v', diagram: 'sysml.block-definition', nodeIds: ['vt', 'blk', 'cb'] }] }, 'v', [
      ['vt', 'quantity'], ['blk', 'parts'], ['blk', 'references'], ['blk', 'values'], ['blk', 'constraints'],
      ['blk', 'operations'], ['blk', 'ports'], ['blk', 'flow properties'], ['blk', 'other members'], ['cb', 'parameters'],
    ]],
    [{ schemaVersion: 2, nodes: [
      { id: 'prof', type: 'uml.Profile', label: 'P' },
      { id: 'st', type: 'uml.Stereotype', label: 'own', parent: 'prof', members: [{ id: 'st.t', type: 'uml.Property', label: 'tag', props: { valueType: 'String' } }] },
      { id: 'mc', type: 'uml.MetaclassReference', label: 'Class', parent: 'prof' },
      { id: 'pkg', type: 'uml.Package', label: 'App' },
      { id: 'ord', type: 'uml.Class', label: 'Order', parent: 'pkg', props: { stereotypes: ['own'], tags: { own: { tag: 'v' } } },
        members: [{ id: 'ord.m', type: 'uml.Property', label: 'id', props: { stereotypes: ['own'] } }] },
    ], edges: [
      { id: 'ext', type: 'uml.Extension', from: 'st', to: 'mc' },
      { id: 'app', type: 'uml.ProfileApplication', from: 'pkg', to: 'prof' },
    ], views: [{ id: 'v', diagram: 'uml.profile', nodeIds: ['ord'] }] }, 'v', [['ord', '«own»'], ['ord', 'members']]],
  ];
  const fixedKeys = [];
  let hasTagComp = false;
  try {
    for (const [base, vid, checks] of cases) {
      const g0 = layout(base, vid);
      for (const [id, comp] of checks) {
        const m1 = structuredClone(base);
        m1.views[0].present = { [id]: { collapsed: [comp] } };
        const g1 = layout(m1, vid);
        assert.ok(g1.byId[id].h < g0.byId[id].h, `${base.views[0].diagram} ${id} collapsed ${comp} lowers height (${g1.byId[id].h} < ${g0.byId[id].h})`);
        if (comp.startsWith('«') && comp.endsWith('»')) hasTagComp = true;
        else fixedKeys.push(comp);
      }
    }
  } finally { console.warn = warn; }
  assert.ok(hasTagComp);
  const dts = read(join(root, 'lib/umlimator.d.ts'));
  const dtsMatch = /export (interface UmlPresent \{[^\n]*\}|interface UmlPresent \{\n[\s\S]*?\n\})/.exec(dts);
  assert.ok(dtsMatch, 'lib/umlimator.d.ts declares UmlPresent');
  const docMatch = /```ts\n(interface UmlPresent \{[\s\S]*?\})\n```/.exec(pages['typed-diagrams.md']);
  assert.ok(docMatch, 'docs/api/typed-diagrams.md documents UmlPresent');
  assert.equal(docMatch[1], dtsMatch[1], 'docs/api/typed-diagrams.md quotes UmlPresent verbatim from lib/umlimator.d.ts');
  for (const src of [dtsMatch[1], docMatch[1]]) {
    const lits = new Set([...src.matchAll(/'([^']+)'/g)].map(m => m[1]));
    const missing = fixedKeys.filter(k => !lits.has(k));
    assert.deepEqual(missing, [], `UmlPresent.collapsed missing keys: ${missing.join(', ')}`);
    assert.ok(/`«\$\{string\}»`/.test(src), 'UmlPresent.collapsed includes `«${string}»` for profile stereotype tag compartments');
  }
  const schema = JSON.parse(read(join(root, 'lib/umlimator.schema.json')));
  const col = schema.$defs.view.properties.present.anyOf[0].additionalProperties.anyOf[0].properties.collapsed;
  assert.ok(col && typeof col.description === 'string', 'schema collapsed property exists');
  for (const k of fixedKeys) {
    assert.ok(col.description.includes(`'${k}'`), `schema collapsed description mentions '${k}'`);
    assert.ok(Array.isArray(col.items?.examples) && col.items.examples.includes(k), `schema collapsed items.examples includes '${k}'`);
  }
  assert.match(col.description, /«name»/, 'schema collapsed description mentions stereotype tag compartments');
});

test('audit 91 [23]: docs/api/render.md focus guidance recommends handle.focus() and documents .umlimator / <umlimator-map> delegation rather than container.focus()', async () => {
  const { render } = await import('../lib/umlimator.js');
  const saved = Object.fromEntries(['CSSStyleSheet', 'requestAnimationFrame', 'cancelAnimationFrame', 'document', 'window', 'HTMLElement', 'getComputedStyle', 'matchMedia', 'innerWidth']
    .map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  const VOID = new Set(['path', 'rect', 'line', 'circle', 'polygon', 'polyline', 'input', 'hr', 'img', 'br', 'i', 'use']);
  const unesc = s => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const parseHTML = (h, doc, Elem) => {
    const root = new Elem('div', doc), st = [root]; let last = 0;
    for (const m of String(h).matchAll(/<\/?([A-Za-z][A-Za-z0-9:-]*)([^>]*?)(\/?)>/g)) {
      if (m.index > last && st.length) st.at(-1)._text += unesc(String(h).slice(last, m.index));
      last = m.index + m[0].length;
      if (m[0].startsWith('</')) { if (st.length > 1) st.pop(); continue; }
      const el = new Elem(m[1], doc);
      for (const a of m[2].matchAll(/([A-Za-z0-9:-]+)\s*=\s*"([^"]*)"/g)) el.setAttribute(a[1], unesc(a[2]));
      st.at(-1).appendChild(el);
      if (!m[3] && !VOID.has(m[1].toLowerCase())) st.push(el);
    }
    return root.children;
  };
  class ClassList { constructor() { this.s = new Set(); } add(...xs) { xs.forEach(x => this.s.add(x)); } remove(...xs) { xs.forEach(x => this.s.delete(x)); }
    toggle(x, f) { const on = f !== undefined ? !!f : !this.s.has(x); on ? this.s.add(x) : this.s.delete(x); return on; } contains(x) { return this.s.has(x); } }
  class Elem {
    constructor(t, doc) {
      this.tagName = String(t).toUpperCase(); this.ownerDocument = doc; this.attrs = new Map(); this.children = [];
      this.parentNode = null; this.classList = new ClassList(); this.dataset = {}; this.shadowRoot = null; this.shadowOpts = null;
      this.clientWidth = 900; this.clientHeight = 600; this._text = ''; this._html = '';
      this.style = { cssText: '', setProperty() {}, removeProperty() {}, getPropertyValue: () => '' };
    }
    getContext() { return null; }
    addEventListener() {}
    removeEventListener() {}
    attachShadow(opts) { const s = new Elem('#shadow', this.ownerDocument); s.host = this; s.activeElement = null; s.delegatesFocus = !!opts?.delegatesFocus; this.shadowOpts = opts; return (this.shadowRoot = s); }
    setAttribute(k, v) {
      this.attrs.set(k, String(v));
      if (k === 'id') this.id = String(v);
      if (k === 'class') this.classList.s = new Set(String(v).split(/\s+/).filter(Boolean));
      if (k.startsWith('data-')) this.dataset[k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = String(v);
    }
    getAttribute(k) { return this.attrs.get(k) ?? null; }
    removeAttribute(k) { this.attrs.delete(k); }
    set className(v) { this.setAttribute('class', v); }
    get className() { return this.getAttribute('class') || ''; }
    set textContent(v) { this._text = String(v ?? ''); this.children = []; }
    get textContent() { return this._text + this.children.map(c => c.textContent).join(''); }
    set innerHTML(h) { this._html = String(h); this.children = []; parseHTML(h, this.ownerDocument, Elem).forEach(c => this.appendChild(c)); }
    get innerHTML() { return this._html; }
    get firstChild() { return this.children[0] || null; }
    get firstElementChild() { return this.children[0] || null; }
    get lastElementChild() { return this.children.at(-1) || null; }
    appendChild(c) { if (c && typeof c !== 'string') { if (c.parentNode) c.remove(); c.parentNode = this; this.children.push(c); } return c; }
    insertAdjacentHTML(pos, h) {
      const kids = parseHTML(h, this.ownerDocument, Elem);
      if (pos === 'afterbegin') { kids.forEach(c => { c.parentNode = this; }); this.children.unshift(...kids); }
      else if (pos === 'beforeend') kids.forEach(c => this.appendChild(c));
      else if ((pos === 'beforebegin' || pos === 'afterend') && this.parentNode) {
        const i = this.parentNode.children.indexOf(this) + (pos === 'afterend' ? 1 : 0);
        kids.forEach(c => { c.parentNode = this.parentNode; });
        this.parentNode.children.splice(i, 0, ...kids);
      }
    }
    remove() { if (this.parentNode) { this.parentNode.children = this.parentNode.children.filter(c => c !== this); this.parentNode = null; } }
    closest(sel) { for (let p = this; p; p = p.parentNode) if (p.matches(sel)) return p; return null; }
    contains(el) { return el === this || this.children.some(c => c.contains?.(el)); }
    getRootNode() { let p = this; while (p.parentNode) p = p.parentNode; return p; }
    focus() { const r = this.getRootNode(); if (r !== this.ownerDocument && r.host) { r.activeElement = this; this.ownerDocument.activeElement = r.host; } else if (this.getAttribute('tabindex') != null || this.tagName === 'BUTTON') { this.ownerDocument.activeElement = this; } }
    getBoundingClientRect() { return { left: 0, top: 0, width: 900, height: 600, right: 900, bottom: 600 }; }
    matches(sel) {
      return sel.split(',').some(p => {
        const parts = p.trim().split(/\s+/).filter(Boolean);
        if (!parts.length) return false;
        const one = (el, s) => {
          const cls = [...s.matchAll(/\.([A-Za-z0-9_-]+)/g)].map(m => m[1]), attrs = [...s.matchAll(/\[([^=\]]+)(?:="([^"]*)")?\]/g)];
          const tag = s.match(/^[A-Za-z][A-Za-z0-9-]*/)?.[0], id = s.match(/#([A-Za-z0-9_-]+)/)?.[1];
          return (!tag || el.tagName === tag.toUpperCase()) && (!id || el.id === id)
            && cls.every(c => el.classList.contains(c)) && attrs.every(([, k, v]) => v !== undefined ? el.getAttribute(k) === v : el.attrs.has(k));
        };
        if (!one(this, parts.at(-1))) return false;
        let cur = this.parentNode;
        for (let i = parts.length - 2; i >= 0; i--) {
          while (cur && !one(cur, parts[i])) cur = cur.parentNode;
          if (!cur) return false;
          cur = cur.parentNode;
        }
        return true;
      });
    }
    querySelectorAll(sel) { const out = []; const walk = n => { for (const c of n.children) { if (c.matches(sel)) out.push(c); walk(c); } }; walk(this); return out; }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  }
  try {
    const doc = { body: null, documentElement: null, activeElement: null, addEventListener() {}, removeEventListener() {}, createElement: t => new Elem(t, doc), createElementNS: (_, t) => new Elem(t, doc) };
    doc.body = new Elem('body', doc); doc.documentElement = new Elem('html', doc);
    Object.assign(globalThis, {
      CSSStyleSheet: class { replaceSync() {} }, requestAnimationFrame: () => 1, cancelAnimationFrame: () => {},
      document: doc, window: globalThis, HTMLElement: Elem, getComputedStyle: () => ({ backgroundColor: '#fff', fontFamily: 'sans-serif', getPropertyValue: () => '' }),
      matchMedia: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }), innerWidth: 1200,
    });
    const before = doc.createElement('button'); doc.body.appendChild(before);
    const container = doc.createElement('div'); doc.body.appendChild(container);
    const model = { nodes: [{ id: 'a', label: 'Alpha' }, { id: 'b', label: 'Beta' }], edges: [{ id: 'e1', from: 'a', to: 'b', label: 'calls' }], views: [{ id: 'v', nodeIds: ['a', 'b'], containers: [{ id: 'bx', label: 'Box', nodeIds: ['a'] }] }] };
    const handle = render(container, model);
    assert.equal(container.shadowRoot, null, 'render() does not attach a shadow root to container');
    const host = container.firstElementChild;
    assert.ok(host && host.className === 'umlimator', 'render() appends a .umlimator host element inside container');
    assert.equal(host.shadowOpts?.delegatesFocus, true, 'the .umlimator host element attaches shadow DOM with delegatesFocus: true');
    before.focus();
    container.focus();
    assert.equal(doc.activeElement, before, 'container.focus() on a plain div leaves focus outside the map');
    assert.equal(host.shadowRoot.activeElement, null, 'container.focus() does not move focus into the shadow root');
    handle.select({ type: 'node', id: 'b', view: 'v' });
    handle.focus();
    assert.equal(host.shadowRoot.activeElement?.dataset.id, 'b', 'handle.focus() focuses the selected card');
    handle.select({ type: 'edge', ids: ['e1'], view: 'v' });
    handle.focus();
    assert.ok(host.shadowRoot.activeElement?.classList.contains('line-key'), 'handle.focus() focuses the selected line');
    handle.select({ type: 'container', id: 'bx', view: 'v' });
    handle.focus();
    assert.ok(host.shadowRoot.activeElement?.classList.contains('stage'), 'handle.focus() with a box selected focuses the map stage');
    handle.select(null);
    handle.focus();
    assert.ok(host.shadowRoot.activeElement?.classList.contains('stage'), 'handle.focus() with nothing selected focuses the map stage');
    handle.destroy();
  } finally {
    for (const [k, d] of Object.entries(saved)) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; }
  }
  const renderMd = pages['render.md'];
  const focusSec = renderMd.slice(renderMd.indexOf('### focus'), renderMd.indexOf('### on'));
  assert.doesNotMatch(focusSec, /so `container\.focus\(\)` lands|container\.focus\(\) lands/);
  assert.match(focusSec, /`handle\.focus\(\)`/);
  assert.match(focusSec, /\.umlimator/);
  assert.match(focusSec, /<umlimator-map>/);
  assert.match(focusSec, /delegates focus/);
});

test('audit 92 [24]: UmlTimingLifelineProps in lib/umlimator.d.ts, tools/types.md, and docs/types/uml-timing.md omits tags, matching TM_TYPE and valid timing models', async () => {
  const { diagramOf } = await import('../src/core/registry.js');
  await import('../src/map/typed.js');
  await import('../src/uml/timing.js');
  const { validate, layout, describe } = await import('../lib/umlimator-all.js');

  const keys = diagramOf({ diagram: 'uml.timing' }).props['uml.Lifeline'].map(f => f.key);
  assert.deepEqual(keys, ['represents', 'states', 'stereotypes']);

  const validTiming = {
    schemaVersion: 2,
    nodes: [
      { id: 'p', type: 'uml.Profile', label: 'Prof' },
      { id: 'mc', type: 'uml.MetaclassReference', label: 'Lifeline', parent: 'p' },
      { id: 'st', type: 'uml.Stereotype', label: 'Timed', parent: 'p', members: [{ id: 'st.r', type: 'uml.Property', label: 'rate', props: { valueType: 'String' } }] },
      { id: 'l', type: 'uml.Lifeline', label: 'Clock', props: { represents: 'Timer', states: ['Idle', 'Tick'], stereotypes: ['Timed'], tags: { Timed: { rate: '10Hz' } } } },
    ],
    edges: [{ id: 'ex', type: 'uml.Extension', from: 'st', to: 'mc' }],
    views: [{ id: 'v', diagram: 'uml.timing', nodeIds: ['l'], edges: [], timeline: { changes: [{ id: 'c1', lifeline: 'l', at: 0, state: 'Idle' }] } }],
  };
  assert.equal(validate(validTiming).filter(p => p.level === 'error').length, 0);
  const g = layout(validTiming, 'v');
  assert.ok(!JSON.stringify(g).includes('10Hz') && !JSON.stringify(g).includes('rate'));
  assert.ok(!describe(validTiming, 'v').includes('10Hz'));

  const nestedTiming = structuredClone(validTiming);
  nestedTiming.nodes.push({ id: 'pkg', type: 'uml.Package', label: 'Pkg' });
  nestedTiming.nodes.find(n => n.id === 'l').parent = 'pkg';
  nestedTiming.edges.push({ id: 'ap', type: 'uml.ProfileApplication', from: 'pkg', to: 'p' });
  assert.ok(validate(nestedTiming).some(p => p.level === 'error' && p.rule === 'timing-kinds'));

  const dtsText = read(join(root, 'lib/umlimator.d.ts'));
  const decl = (dtsText.match(/export interface UmlTimingLifelineProps \{([^}]*)\}/) || [])[1] || '';
  for (const k of keys) assert.ok(new RegExp(`\\b${k}\\?:`).test(decl), `UmlTimingLifelineProps missing ${k}`);
  assert.doesNotMatch(decl, /\btags\b/, 'UmlTimingLifelineProps in lib/umlimator.d.ts must not declare tags');

  const toolsRow = types.split('\n').find(l => l.startsWith('| `UmlTimingLifelineProps` |')) || '';
  const generatedRow = read(join(root, 'docs/types/uml-timing.md')).split('\n').find(l => l.startsWith('| `UmlTimingLifelineProps` |')) || '';
  assert.equal(generatedRow, toolsRow, 'docs/types/uml-timing.md row matches tools/types.md');
  for (const k of keys) assert.ok(toolsRow.includes('`' + k + '`'), `tools/types.md missing ${k}`);
  assert.doesNotMatch(toolsRow, /`tags`/, 'tools/types.md UmlTimingLifelineProps row must not list tags');
  assert.doesNotMatch(generatedRow, /`tags`/, 'docs/types/uml-timing.md UmlTimingLifelineProps row must not list tags');
});

test('audit 92 [25]: MapView.diffMarks in lib/umlimator.d.ts, lib/umlimator.schema.json, docs/api/model-and-schema.md, and docs/api/apply-and-commands.md documents marks, gone.{type,tie}, and listed', async () => {
  const { diff: diffCore, describe: describeCore } = await import('../lib/umlimator.js');
  const { diff: diffAll, layout: layoutAll, validate: validateAll } = await import('../lib/umlimator-all.js');

  const mapBefore = {
    nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }, { id: 'c', label: 'C' }],
    edges: [{ id: 'e1', from: 'a', to: 'b', label: 'calls' }, { id: 'e2', from: 'b', to: 'c', label: 'reads' }],
    views: [{ id: 'v1', nodeIds: ['a', 'b', 'c'], edges: ['e1', 'e2'] }],
  };
  const mapAfter = { ...mapBefore, views: [{ id: 'v1', nodeIds: ['a', 'b'], edges: ['e1', 'e2'] }] };
  const mapDiff = diffCore(mapBefore, mapAfter);
  assert.deepEqual(mapDiff.model.views[0].diffMarks?.listed, ['e2']);
  assert.equal(describeCore(mapDiff.model, 'v1'), describeCore(mapAfter, 'v1'));

  const tieBefore = {
    schemaVersion: 2,
    nodes: [
      { id: 'a', type: 'uml.Class', label: 'Customer' },
      { id: 'b', type: 'uml.Class', label: 'Order' },
      { id: 'd', type: 'uml.Class', label: 'Invoice' },
      { id: 'ac', type: 'uml.Class', label: 'Membership', props: { associationClass: 'assoc1' } },
    ],
    edges: [
      { id: 'assoc1', type: 'uml.Association', from: 'a', to: 'b', label: 'enrolls' },
      { id: 'assoc2', type: 'uml.Association', from: 'a', to: 'd', label: 'bills' },
    ],
    views: [{ id: 'v1', diagram: 'uml.class', nodeIds: ['a', 'b', 'd', 'ac'], edges: ['assoc1', 'assoc2'] }],
  };
  const listedTypedAfter = { ...tieBefore, views: [{ id: 'v1', diagram: 'uml.class', nodeIds: ['a', 'b', 'ac'], edges: ['assoc1', 'assoc2'] }] };
  assert.deepEqual(diffAll(tieBefore, listedTypedAfter).model.views[0].diffMarks?.listed, ['assoc2']);
  const tieCleared = structuredClone(tieBefore);
  delete tieCleared.nodes[3].props;
  const clearedDiff = diffAll(tieBefore, tieCleared);
  assert.deepEqual(validateAll(clearedDiff.model), []);
  const goneClear = clearedDiff.model.views[0].diffMarks?.gone || [];
  assert.equal(goneClear.length, 1);
  assert.deepEqual(goneClear[0], { id: 'association-class:ac', type: 'tie.AssociationClass', from: 'a', to: 'ac', tie: 'assoc1' });
  assert.ok(layoutAll(clearedDiff.model, 'v1').edges.some(e => e.type === 'tie.AssociationClass' && e.change === 'removed'));

  const tieRepointed = structuredClone(tieBefore);
  tieRepointed.nodes[3].props.associationClass = 'assoc2';
  const repointDiff = diffAll(tieBefore, tieRepointed);
  const goneRepoint = repointDiff.model.views[0].diffMarks?.gone || [];
  assert.equal(goneRepoint.length, 1);
  assert.equal(goneRepoint[0].type, 'tie.AssociationClass');
  assert.equal(goneRepoint[0].tie, 'assoc1');
  assert.equal(goneRepoint[0].to, 'ac');
  assert.equal(goneRepoint[0].from, 'a');

  const schema = JSON.parse(read(join(root, 'lib/umlimator.schema.json')));
  const dmSchema = schema.$defs.view.properties.diffMarks;
  assert.ok(dmSchema && dmSchema.properties);
  assert.deepEqual(Object.keys(dmSchema.properties).sort(), ['gone', 'listed', 'marks']);
  assert.equal(dmSchema.properties.listed.type, 'array');
  assert.equal(dmSchema.properties.listed.items?.type, 'string');
  const goneProps = dmSchema.properties.gone.items.properties;
  assert.deepEqual(Object.keys(goneProps).sort(), ['from', 'id', 'label', 'tie', 'to', 'type']);
  assert.equal(goneProps.type.type, 'string');
  assert.ok(Array.isArray(goneProps.type.examples) && goneProps.type.examples.includes('tie.AssociationClass'));
  assert.equal(goneProps.tie.type, 'string');
  assert.doesNotMatch(dmSchema.description, /^Written by diff\(\) on a typed view\b/i);
  assert.match(dmSchema.description, /\blisted\b/);
  assert.match(dmSchema.description, /tie\.AssociationClass/);

  const dtsText = read(join(root, 'lib/umlimator.d.ts'));
  const mvBlock = dtsText.slice(dtsText.indexOf('export interface MapView'), dtsText.indexOf('\n}', dtsText.indexOf('export interface MapView')) + 2);
  const dmStart = mvBlock.indexOf('diffMarks?:');
  const dmDoc = mvBlock.slice(mvBlock.lastIndexOf('/**', dmStart), mvBlock.indexOf('\n', dmStart));
  assert.doesNotMatch(dmDoc, /Written by diff\(\) on a typed view\b/i);
  assert.match(dmDoc, /\blisted\?:\s*string\[\]/);
  assert.match(dmDoc, /\btype\?:\s*(?:'tie\.AssociationClass'|string\b)/);
  assert.match(dmDoc, /\btie\?:\s*string\b/);

  const modelMd = pages['model-and-schema.md'];
  const mvSec = modelMd.slice(modelMd.indexOf('## MapView'), modelMd.indexOf('\n## ', modelMd.indexOf('## MapView') + 4));
  const mvTs = mvSec.match(/```ts\n(interface MapView \{[\s\S]*?\})\n```/)[1];
  assert.match(mvTs, /\bdiffMarks\?:[^\n]*\blisted\?:\s*string\[\]/);
  assert.match(mvTs, /\bdiffMarks\?:[^\n]*\btie\?:\s*string\b/);
  assert.match(mvTs, /\bdiffMarks\?:[^\n]*\btype\?:[^\n]*tie\.AssociationClass/);
  const dmRow = mvSec.split('\n').find(l => l.startsWith('| `diffMarks` |')) || '';
  assert.ok(dmRow, 'model-and-schema.md MapView table has a diffMarks row');
  assert.match(dmRow, /`marks`/);
  assert.match(dmRow, /`gone`/);
  assert.match(dmRow, /`listed`/);
  assert.match(dmRow, /tie\.AssociationClass/);
  assert.match(dmRow, /`tie`/);

  const applyMd = pages['apply-and-commands.md'];
  assert.match(applyMd, /tie\.AssociationClass/);
  assert.match(applyMd, /diffMarks\.listed/);
});
