// The docs-site plugins (#92), with no Markdown library installed: each is handed a ```umlimator fenced block as its host
// hands it (a markdown-it token, a remark code node) and gives back the <umlimator-map> element.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import markdownIt, { attrs } from '../lib/umlimator-markdown-it.js';
import remark from '../lib/umlimator-remark.js';
import { UmlimatorMap } from '../lib/umlimator-element.js';
import { existsSync, readFileSync, readdirSync } from 'node:fs';

const md = { renderer: { rules: { fence: () => '<pre>the host\'s</pre>' } } };
markdownIt(md);
const fence = (info, content) => md.renderer.rules.fence([{ info, content }], 0, {}, {}, {});
// a code node in a blockquote, through the plugin: what it became
const viaRemark = (lang, value) => { const tree = { type: 'root', children: [{ type: 'blockquote', children: [{ type: 'code', lang, value }] }] }; remark()(tree); return tree.children[0].children[0]; };
// what remark-rehype, or MDX, writes for a node that names an element (data.hName, data.hProperties)
const asHtml = n => `<${n.data.hName}${Object.entries(n.data.hProperties).map(([k, v]) => ` ${k}="${v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')}"`).join('')}></${n.data.hName}>\n`;

test('markdown-it: a block with src and view becomes the element with those attributes; other fences stay the host\'s', () => {
  assert.equal(fence('umlimator', 'src: /maps/shop.json\nview: api\nminimap: true\n'), '<umlimator-map src="/maps/shop.json" view="api" minimap="true"></umlimator-map>\n');
  assert.equal(fence('umlimator {.wide}', 'src: a.json'), '<umlimator-map src="a.json"></umlimator-map>\n');
  assert.equal(fence('umlimator', 'src: a.json\nwheel: ctrl'), '<umlimator-map src="a.json" wheel="ctrl"></umlimator-map>\n'); // a map in a document lets the page scroll
  assert.equal(fence('js', 'let x'), '<pre>the host\'s</pre>');
});

test('an inline model goes into src as a data: URL, minified, after the keys before it', () => {
  const model = { nodes: [{ id: 'a', label: 'Shop & "Co" <b>' }], views: [{ id: 'v', nodeIds: ['a'] }] };
  const out = fence('umlimator', `view: v\n${JSON.stringify(model, null, 2)}\n`), src = out.match(/ src="([^"]*)"/)[1];
  assert.match(out, /^<umlimator-map view="v" src="data:application\/json,[^"<>& ]*"><\/umlimator-map>\n$/);
  assert.equal(decodeURIComponent(src.slice('data:application/json,'.length)), JSON.stringify(model));
});

test('a block the element can\'t use fails the build: an unknown key, a broken model, neither src nor a model, or both', () => {
  assert.throws(() => attrs('veiw: api\nsrc: a.json'), /"veiw: api" is not one of src: view:/);
  assert.throws(() => attrs('{ "nodes": [ }'), SyntaxError);
  assert.throws(() => attrs('view: api'), /either src:/);
  assert.throws(() => attrs('src: a.json\n{ "nodes": [], "views": [] }'), /either src:/);
});

test('remark: the same element, from a node MDX and remark-rehype both turn into it, at any depth', () => {
  const text = 'src: maps/a & b.json\ncontrols: false\nheight: 600';
  assert.equal(asHtml(viaRemark('umlimator', text)), fence('umlimator', text));
  assert.equal(asHtml(viaRemark('umlimator', text)), '<umlimator-map src="maps/a &amp; b.json" controls="false" height="600"></umlimator-map>\n');
  assert.deepEqual(viaRemark('js', 'x'), { type: 'code', lang: 'js', value: 'x' });
});

test('the package exports the element and both plugins; the element\'s module loads in Node (a server render) and defines nothing', () => {
  const req = createRequire(import.meta.url); // a package may resolve its own name through its exports
  for (const [entry, file] of [['element', 'umlimator-element'], ['markdown-it', 'umlimator-markdown-it'], ['remark', 'umlimator-remark']]) {
    assert.match(req.resolve('umlimator/' + entry), new RegExp(`lib[\\\\/]${file}\\.js$`), entry);
  }
  assert.equal(typeof UmlimatorMap, 'function');
  assert.equal(globalThis.customElements, undefined);
});

test('every page in examples/, the gallery the site opens on included, declares its language (axe html-has-lang, audit 2)', () => {
  const dir = new URL('../examples/', import.meta.url);
  const bare = readdirSync(dir).filter(f => f.endsWith('.html') && !/<html lang="[a-z]/.test(readFileSync(new URL(f, dir), 'utf8')));
  assert.deepEqual(bare, []);
});

test('every page in examples/ has a level-one heading to jump to (axe page-has-heading-one, audit 16)', () => {
  const dir = new URL('../examples/', import.meta.url);
  assert.deepEqual(readdirSync(dir).filter(f => f.endsWith('.html') && !/<h1[ >]/.test(readFileSync(new URL(f, dir), 'utf8'))), []);
});

test('every page in examples/ has a main landmark, around its map (axe landmark-one-main, region, audit 17)', () => {
  const dir = new URL('../examples/', import.meta.url);
  assert.deepEqual(readdirSync(dir).filter(f => f.endsWith('.html') && !/<main[ >]/.test(readFileSync(new URL(f, dir), 'utf8'))), []);
});

test('the standalone-page guide claims for its links only what page.js writes to the hash: no selected line or box (audit 16)', () => {
  const guide = readFileSync(new URL('../docs/use/standalone-page.md', import.meta.url), 'utf8');
  assert.doesNotMatch(guide, /Every state the page shows can be linked/);
  assert.match(guide, /A selected line or box is not kept in the link/);
});

// audit 31: the guide's Export row listed SVG, PNG and Record a story; the menu also has Copy link to view and Map model (JSON)
test('audit 31: the standalone-page guide lists every entry of the page\'s Export menu, and says what Map model (JSON) gives back', () => {
  const guide = readFileSync(new URL('../docs/use/standalone-page.md', import.meta.url), 'utf8');
  const menu = readFileSync(new URL('../src/page/page.js', import.meta.url), 'utf8').match(/id="m-export-pop"[^`]*?<\/div>/)[0];
  const entries = [...menu.matchAll(/<button data-x="\w+">([^<]+)<\/button>/g)].map(m => m[1]), row = guide.match(/^\| Export \|(.*)\|$/m)[1];
  assert.ok(entries.length >= 5, menu);
  for (const e of entries) assert.ok(row.includes(e), `the Export row names ${e}`);
  assert.match(guide, /- \*\*Map model \(JSON\)\*\*: the whole model as its file has it/);
});

test('audit 32: the file names the standalone-page guide gives for the Umlimator atlas\'s exports are the ones page.js makes of examples/umlimator-atlas.json', () => {
  const guide = readFileSync(new URL('../docs/use/standalone-page.md', import.meta.url), 'utf8'), src = readFileSync(new URL('../src/page/page.js', import.meta.url), 'utf8');
  const namePart = new Function(src.slice(src.indexOf('function namePart('), src.indexOf('/* ================= the standalone viewer')) + '; return namePart;')();
  const shop = JSON.parse(readFileSync(new URL('../examples/umlimator-atlas.json', import.meta.url), 'utf8')), base = namePart(shop.title);
  const said = guide.match(/- \*\*Map model \(JSON\)\*\*:[^\n]*/)[0];
  assert.ok(said.includes('`' + base + '.json`'), said);
  assert.ok(said.includes('`' + base + '-' + namePart(shop.views[0].id, 60, false) + '.svg`'), said);
  assert.equal(namePart('!!!'), ''); // the guide's map.json: nothing is left, and exportView names it map
});

test('conformance notes and the examples README agree with the code they describe (audit 9)', async () => {
  const { diagramOf } = await import('../src/core/registry.js');
  await import('../src/map/typed.js'); await import('../src/uml/state.js'); await import('../src/uml/object.js');
  const { writeMermaidFlowchart } = await import('../src/readers/mermaid-flowchart.js');
  const doc = p => readFileSync(new URL(p, import.meta.url), 'utf8'), json = p => JSON.parse(doc(p));
  const n = Object.keys(diagramOf({ diagram: 'uml.state-machine' }).rules).length;
  assert.match(doc('../docs/diagrams/conformance/uml-state-machine.md'), new RegExp(`its ${n} rules`));
  const obj = doc('../docs/diagrams/conformance/uml-object.md');
  for (const r of Object.keys(diagramOf({ diagram: 'uml.object' }).rules)) assert.ok(obj.includes('`' + r + '`'), r);
  // the flowchart writer's bracket lines (a process is `id[label]`) are named so in the note
  assert.match(writeMermaidFlowchart(json('../examples/returns-flowchart.json')), /^\s*\S+\[[^/[(]/m);
  assert.match(doc('../docs/diagrams/conformance/flowchart.md'), /Each symbol in Mermaid's bracket form/);
  const views = new Set(json('../examples/sales-classes.json').views.map(v => v.id));
  for (const [, id] of doc('../examples/README.md').matchAll(/sales-classes `([^`]+)`/g)) assert.ok(views.has(id), id);
  for (const [, id] of doc('../examples/README.md').matchAll(/sales-classes `domain` and `([^`]+)`/g)) assert.ok(views.has(id), id);
  for (const [, id] of doc('../examples/README.md').matchAll(/and `([^`]+)`, with its subject/g)) assert.ok(views.has(id), id);
});

test('audit 14: the sequence and communication notes say a self-line is in the PDF\'s lines table, as tablesOf lists it', async () => {
  await Promise.all(['../src/map/typed.js', '../src/uml/sequence.js', '../src/uml/communication.js'].map(p => import(p))); const { mapContext } = await import('../src/map/context.js'), { tablesOf } = await import('../src/page/print.js');
  for (const [f, vid] of [['checkout-sequence', 'checkout-sequence'], ['checkout-communication', 'checkout-communication']]) {
    const ctx = mapContext(JSON.parse(readFileSync(new URL(`../examples/${f}.json`, import.meta.url), 'utf8'))), rows = tablesOf(ctx, ctx.V[vid], ctx.buildGeo(vid))[1].rows.map(r => r.replace(/<[^>]+>/g, ''));
    assert.ok(rows.some(r => /api : ShopApi\s*→\s*api : ShopApi/.test(r)), f);
    const note = readFileSync(new URL(`../docs/diagrams/conformance/uml-${f.split('-')[1]}.md`, import.meta.url), 'utf8');
    assert.doesNotMatch(note, /left out of the lines table/, f); assert.match(note, /listed in the lines table/, f);
  }
});

test('audit 12: the schema names every type laid out down with no direction, and a direction neither right nor down is drawn right, as validate() warns', async () => {
  const { layout } = await import('../lib/umlimator-all.js'), doc = p => readFileSync(new URL(p, import.meta.url), 'utf8');
  const dirs = JSON.parse(doc('../lib/umlimator.schema.json')).$defs.view.properties.direction.description, said = console.warn, seen = new Set(), down = [];
  console.warn = () => {};
  try {
    for (const f of readdirSync(new URL('../examples/', import.meta.url)).filter(f => f.endsWith('.json') && !f.startsWith('.')).sort()) {
      const m = JSON.parse(doc('../examples/' + f));
      for (const v of Array.isArray(m.views) ? m.views : []) { if (!v || !v.diagram || v.diagram === 'map' || seen.has(v.diagram)) continue; seen.add(v.diagram);
        const at = d => { const c = structuredClone(m), w = c.views.find(x => x.id === v.id); if (d) w.direction = d; else delete w.direction; return JSON.stringify(layout(c, v.id).byId); };
        const [none, d, r, l] = [at(), at('down'), at('right'), at('left')];
        if (d === r) continue; // a type that has no direction (a sequence, a timing diagram, a mind map)
        assert.equal(l, r, `${v.diagram}: direction "left" is drawn right`);
        if (none === d) down.push(v.diagram); } }
  } finally { console.warn = said; }
  assert.deepEqual(down.sort(), ['flowchart', 'sysml.block-definition', 'sysml.requirement', 'uml.profile']);
  assert.match(dirs, /down for a flowchart, a profile, a SysML block definition or requirement view/);
});

test('audit 11: the schema names the flowchart\'s default direction; the information flow and structure notes match their rules', async () => {
  const { diagramOf } = await import('../src/core/registry.js');
  await import('../src/map/typed.js'); await import('../src/flowchart/flowchart.js'); await import('../src/uml/component.js'); await import('../src/uml/composite.js'); await import('../src/uml/deployment.js');
  const { layout } = await import('../src/map/api.js');
  const doc = p => readFileSync(new URL(p, import.meta.url), 'utf8'), fc = JSON.parse(doc('../examples/returns-flowchart.json'));
  const dirs = JSON.parse(doc('../lib/umlimator.schema.json')).$defs.view.properties.direction.description;
  const at = d => { const m = structuredClone(fc); m.views.forEach(v => { if (d) v.direction = d; else delete v.direction; }); return JSON.stringify(layout(m, m.views[0].id).byId); };
  assert.equal(at(), at('down'), 'a flowchart with no direction lays out down'); assert.match(dirs, /down for a flowchart/);
  assert.doesNotMatch(doc('../docs/diagrams/conformance/uml-information-flow.md'), /actors and information items/, 'an information item is never a flow end');
  for (const [t, f] of [['uml.component', 'uml-component'], ['uml.deployment', 'uml-deployment'], ['uml.composite-structure', 'uml-composite-structure']]) {
    const note = doc(`../docs/diagrams/conformance/${f}.md`);
    for (const r of Object.keys(diagramOf({ diagram: t }).rules)) assert.ok(note.includes('`' + r + '`'), `${f}: ${r}`);
  }
  assert.match(doc('../docs/diagrams/conformance/uml-composite-structure.md'), /`connector-drawn` \(a connector between two ports of the subject, or of one part/);
  // audit 15: a duration with ends on two lanes sits under the lower one (src/layout/timeruler.js, notes/stage-6.md §6.6)
  assert.match(doc('../docs/diagrams/conformance/uml-timing.md'), /with ends on two lanes, under the lower of the two/);
});

test('audit 14: the cloud notes do not say an icons-only update() keeps the picture (lifted in 0.28.0); AWS is in the editing guide, the examples README and the schema', () => {
  const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
  for (const f of ['gcp', 'azure']) assert.doesNotMatch(read(`../docs/diagrams/conformance/${f}.md`), /changes only the `icons` table keeps/, f);
  const editing = read('../docs/editing.md');
  for (const s of ['AWS (`aws`)', '`aws.Connection`', '`pack fetch aws`']) assert.ok(editing.includes(s), s);
  assert.match(read('../examples/README.md'), /`aws-`/);
  assert.match(JSON.parse(read('../lib/umlimator.schema.json')).properties.iconPacks.description, /"aws"/);
});

test('audit 15: the import and export guide names every Mermaid writer as internal, and says export writes BPMN only', () => {
  const read = p => readFileSync(new URL(p, import.meta.url), 'utf8'), guide = read('../docs/use/import-export.md');
  const words = { class: 'class', sequence: 'sequence', state: 'state machine', requirement: 'requirement', er: 'entity-relationship', flowchart: 'flowchart', mindmap: 'mindmap' };
  const writers = readdirSync(new URL('../src/readers/', import.meta.url)).filter(f => /^mermaid-.*\.js$/.test(f) && /function writeMermaid/.test(read(`../src/readers/${f}`))).map(f => f.slice(8, -3)).sort();
  assert.deepEqual(writers, Object.keys(words).sort());
  const said = guide.slice(guide.indexOf('## Export')).match(/The Mermaid writers \(([^)]*)\) are internal/);
  assert.ok(said, 'the writers are said to be internal');
  for (const w of writers) assert.ok(said[1].includes(words[w]), w);
  assert.match(guide, /`export` writes BPMN XML only/);
});

test('audit 15: a Google Cloud product the pin has no icon of draws its category\'s icon, as the note, the examples README and the gallery say', async () => {
  const read = p => readFileSync(new URL(p, import.meta.url), 'utf8'), packs = JSON.parse(read('../icons/packs.json'));
  for (const id of ['Cloud-DNS', 'Cloud-Load-Balancing', 'Cloud-CDN', 'Pub-Sub']) assert.ok(packs.gcp.category[id], id);
  assert.doesNotMatch(read('../docs/diagrams/conformance/gcp.md'), /draw a glyph/);
  assert.match(read('../docs/diagrams/conformance/gcp.md'), /draw their\s+category's icon/);
  assert.doesNotMatch(read('../examples/README.md'), /The site draws it with no icon pack|Glyphs and full names on the site/);
  assert.doesNotMatch(read('../docs/types/gcp.md'), /a glyph where the pinned pack lacks one/);
});

test('audit 15: the API page states the typed views\' default direction as the schema does', () => {
  const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
  const row = read('../docs/api/typed-diagrams.md').split('\n').find(l => l.startsWith('| `direction` |'));
  assert.match(row, /down for a flowchart, a profile, a SysML block definition or requirement view/);
  assert.match(JSON.parse(read('../lib/umlimator.schema.json')).$defs.view.properties.direction.description, /down for a flowchart, a profile, a SysML block definition or requirement view/);
});

test('audit 53: the API page says a timing view is always drawn right and another direction is a warning, as validate() and the schema do', async () => {
  const read = p => readFileSync(new URL(p, import.meta.url), 'utf8'), { validate } = await import('../lib/umlimator-all.js');
  const row = read('../docs/api/typed-diagrams.md').split('\n').find(l => l.startsWith('| `direction` |'));
  assert.match(row, /A sequence view is always drawn down and a timing view always right; another direction is a warning/);
  const m = JSON.parse(read('../examples/bookshop-timing.json')); m.views[0].direction = 'down';
  assert.ok(validate(m).some(p => /direction "down": a timing diagram is drawn left to right/.test(p.message)), 'validate() warns of down on a timing view');
  assert.match(JSON.parse(read('../lib/umlimator.schema.json')).$defs.view.properties.direction.description, /timing view always right; another direction is a warning/);
});

test('audit 18: the composite note says Delete on the subject is refused; the sequence and communication notes count self-lines on the cover', () => {
  const read = p => readFileSync(new URL(p, import.meta.url), 'utf8'), cs = read('../docs/diagrams/conformance/uml-composite-structure.md');
  assert.doesNotMatch(cs, /hiding it from the view,\s+leaves it|Hiding the subject \(Delete\) keeps/);
  assert.match(cs, /Delete on the subject is refused/);
  for (const f of ['uml-sequence', 'uml-communication']) { const t = read(`../docs/diagrams/conformance/${f}.md`);
    assert.doesNotMatch(t, /left out of the cover's/, f); assert.match(t, /listed in the lines table and counted on the cover/, f); }
  assert.match(read('../docs/editing.md'), /\| a member row \| edit its row; ↑ ↓; ✕; the new row \|/);
});

test('audit 19: the CLI guide says check exits 1 on a broken rule or a failed check, as cmd_check does, and 0 on layout problems alone', () => {
  const guide = readFileSync(new URL('../docs/use/cli.md', import.meta.url), 'utf8'), py = readFileSync(new URL('../umlimator.py', import.meta.url), 'utf8');
  const body = py.slice(py.indexOf('def cmd_check'), py.indexOf('\ndef ', py.indexOf('def cmd_check') + 1)), exits = [...body.matchAll(/sys\.exit\(f?"([^"]*)/g)].map(x => x[1]);
  assert.ok(exits.some(x => /broken rule/.test(x)) && exits.some(x => /reported errors/.test(x)) && !exits.some(x => /crossing|detour|overflow/.test(x)), 'cmd_check exits 1 only on rules and errors');
  const para = guide.split('\n\n').find(p => p.startsWith('`check` reports'));
  assert.ok(para && !/and then exits 1/.test(para), 'no unconditional exit 1');
  assert.match(para, /exits 1 when the model breaks a rule/);
  assert.match(para, /reported with exit 0/);
});

// audit 25: the hide docs said only the subject is refused, and the editing guide that Delete keeps the element; apply()
// refuses an element only that view holds (hiding it would delete it), and the canvas's Delete sends delete for one
test('audit 25: the hide docs say an element only one view holds is refused, as apply() refuses it', async () => {
  const { apply } = await import('../lib/umlimator.js');
  const m = { schemaVersion: 2, nodes: [{ id: 'a', label: 'A' }], edges: [], views: [{ id: 'v', nodeIds: ['a'], nodes: [{ id: 'P', label: 'P' }], edges: [{ id: 'e', from: 'P', to: 'a' }] }] };
  for (const id of ['P', 'e']) assert.throws(() => apply(m, { op: 'hide', id, view: 'v' }), /lives only in view "v": delete it/, id);
  const doc = p => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\s+/g, ' ');
  const api = doc('../docs/api/apply-and-commands.md');
  assert.match(api, /It also refuses an element that lives only in that view \(the view's own node or line/);
  assert.match(api, /\| `hide` \|[^\n]*for an element that lives only in that view/);
  for (const p of ['../docs/use/editing.md', '../docs/editing.md']) assert.match(doc(p), /An element only this view holds \(its own node or line\)[^|]*sends `delete`|So is an element only this view holds \(its own node or line\)[^|]*sends `delete`/i, p);
});

// audit 25: the keyboard guides said one Enter opens a card's view; the canvas selects the focused card on the first Enter
// and opens its view on the next (docs/module-api.md, the design notes), and Esc or Backspace first clears a selection
test('audit 25: the keyboard guides say Enter selects a card, and Enter on the selected card opens its view', () => {
  const doc = p => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\s+/g, ' ');
  const page = doc('../docs/use/standalone-page.md'), views = doc('../docs/maps/views-and-layers.md');
  assert.doesNotMatch(page, /Enter opens a card's view/); assert.doesNotMatch(views, /double-click \(or Enter\) opens it/);
  assert.match(page, /Enter selects the focused card, and Enter on the selected card opens its view\. Esc or Backspace clears the selection, and with nothing selected goes back up/);
  assert.match(views, /double-click \(or Enter on the selected card\) opens it/);
  const render = readFileSync(new URL('../src/canvas/render.js', import.meta.url), 'utf8');
  assert.match(render, /sel && sel\.type === 'node' && sel\.id === id && ctx\.opensOf\(id, cur\)/, 'the canvas opens only a selected card');
});

// audit 26: gcp.md said a product's full name falls back to the id with hyphens as spaces, but the cloud views read
// icons/packs.json's names row first, with no pack fetched too ("Pub/Sub"), and split the id on underscores as well
test('audit 26: each cloud conformance note gives the full-name rule as the cloud views draw it, names row first', async () => {
  const doc = p => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\s+/g, ' ');
  const packs = JSON.parse(readFileSync(new URL('../icons/packs.json', import.meta.url), 'utf8'));
  const { layout } = await import('../lib/umlimator-all.js');
  for (const fam of ['aws', 'gcp', 'azure']) {
    const note = doc(`../docs/diagrams/conformance/${fam}.md`), names = packs[fam].names || {};
    assert.ok(!/hyphens as spaces/.test(note), `${fam}.md: the id is split on hyphens and underscores`);
    assert.ok(/`names` entry[^|]{0,160}?else the id with hyphens and underscores as spaces/.test(note), `${fam}.md: the names row, then the id`);
    for (const [id, name] of Object.entries(names)) {
      assert.ok(note.includes(`"${name}"`), `${fam}.md names ${id}'s spelling "${name}"`);
      // and the views draw it so, with no pack fetched
      const T = { aws: ['aws.Service', 'aws'], gcp: ['gcp.Product', 'gcp'], azure: ['azure.Service', 'azure'] }[fam];
      const m = { schemaVersion: 2, nodes: [{ id: 'x', type: T[0], label: 'X', props: { icon: id } }], edges: [], views: [{ id: 'v', diagram: T[1], nodeIds: ['x'] }] };
      assert.equal(layout(m, 'v').byId.x.name, name, `${fam} ${id}`);
    }
  }
});

// audit 32: the design notes (stage 3's P12, stage 6's S17) still said a message cannot be hidden, after audit 31 made Delete
// hide a model message a sequence or timing view lists by id; the sequence conformance note cited a P12 risks.md does not have
test('audit 32: the design notes say Delete hides a model message the view lists by id, as sqRemove and tmRemove do; conformance citations name the file that holds the row', async () => {
  const { sqRemove } = await import('../src/uml/sequence.js'), { tmRemove } = await import('../src/uml/timing.js');
  const m = d => ({ schemaVersion: 2, root: 'v', nodes: [{ id: 'a', type: 'uml.Lifeline', label: 'a', props: { states: ['I'] } }, { id: 'b', type: 'uml.Lifeline', label: 'b', props: { states: ['I'] } }],
    edges: [{ id: 'c1', type: 'uml.Message', from: 'a', to: 'b', label: 'go', props: { sort: 'async', sentAt: 1, receivedAt: 2 } }], views: [{ id: 'v', diagram: d, parent: null, nodeIds: ['a', 'b'], edges: ['c1'] }] });
  for (const [d, rm] of [['uml.sequence', sqRemove], ['uml.timing', tmRemove]]) assert.deepEqual(rm(m(d), 'v', ['c1'], false).commands, [{ op: 'hide', id: 'c1', view: 'v' }], d);
  const doc = p => readFileSync(new URL(p, import.meta.url), 'utf8');
  const s3 = doc('../docs/diagrams/notes/stage-3.md'), s6 = doc('../docs/diagrams/notes/stage-6.md');
  assert.match(s3, /\| Delete a message or use \|[^\n]*lists by id: Delete `hide`s it from this view/);
  assert.match(s3, /the gesture is to delete it \(P12\)[^\n]*\n\nAmended in audit 31: this holds for a message the view holds\. A model message that the view lists by id is taken out of this view by Delete/);
  assert.match(s6, /\| S17 \|[^\n]*Amended in audit 31: a model message the view lists by id is hidden from this view by Delete/);
  assert.match(s6, /### 8\.3 Hiding \(S17\)[^#]*Amended in audit 31: option \(a\) holds for a change, a constraint and a message the view holds/);
  // each `docs/...` P12-style citation in a conformance note names a file with that row
  for (const f of readdirSync(new URL('../docs/diagrams/conformance/', import.meta.url)).filter(f => f.endsWith('.md')))
    for (const [, p, row] of doc(`../docs/diagrams/conformance/${f}`).matchAll(/`(docs\/[^`]+\.md)` ([A-Z]\d+)\b/g))
      assert.match(doc(`../${p}`), new RegExp(`^\\| ${row} \\|`, 'm'), `${f}: ${p} ${row}`);
});

// audit 33: the editing guide said a deleted BPMN group leaves the categoryValueRef entries that named it; the code drops them, by refs
test('audit 33: the editing guide says a deleted BPMN group is dropped from the categoryValueRef that named it, as the delete does', async () => {
  await import('../src/map/typed.js'); await import('../src/bpmn/process.js');
  const { apply } = await import('../src/core/apply.js');
  const m = JSON.parse(readFileSync(new URL('../examples/bookshop-order-to-shipment.json', import.meta.url), 'utf8')), g = m.nodes.find(n => n.type === 'bpmn.Group');
  const named = mm => mm.nodes.filter(n => (n.props?.categoryValueRef || []).includes(g.id)).map(n => n.id);
  assert.ok(named(m).length >= 2, 'the example has members of the group');
  assert.deepEqual(named(apply(m, [{ op: 'delete', id: g.id }])), []);
  const row = readFileSync(new URL('../docs/editing.md', import.meta.url), 'utf8').match(/^\| delete \|[^\n]*categoryValueRef[^\n]*$/m)[0];
  assert.doesNotMatch(row, /leaves the `categoryValueRef`/);
  assert.match(row, /a deleted group's id is dropped from the `categoryValueRef` of each element that named it/);
});

// audit 33: two conformance notes still said a part in a PDF Lines row is named by its id, after audit 32 named it as drawn
test('audit 33: the composite and internal block notes name a part in a Lines row as drawn, as print.js does', async () => {
  await import('../src/map/typed.js'); await import('../src/uml/composite.js'); await import('../src/sysml/internal.js');
  const { mapContext } = await import('../src/map/context.js'), { tablesOf } = await import('../src/page/print.js');
  const doc = p => readFileSync(new URL(p, import.meta.url), 'utf8');
  const lines = (f, d) => { const mm = JSON.parse(doc(`../examples/${f}`)), ctx = mapContext(mm), v = mm.views.find(x => x.diagram === d);
    return tablesOf(ctx, ctx.V[v.id], ctx.buildGeo(v.id))[1].rows.map(r => r.replace(/<[^>]+>/g, ' ')).join('\n'); };
  for (const [note, f, d, drawn, id] of [['uml-composite-structure.md', 'order-service-structure.json', 'uml.composite-structure', 'checkout : CheckoutFlow [1]', 'order-service.checkout'],
    ['sysml-internal-block.md', 'ebike-structure.json', 'sysml.internal-block', 'battery : Battery [1]', 'ebike.battery']]) {
    const said = doc(`../docs/diagrams/conformance/${note}`), rows = lines(f, d);
    assert.ok(rows.includes(drawn) && !rows.includes(id), `${f}: ${rows}`);
    assert.doesNotMatch(said, /named by its id/, note);
    assert.ok(said.includes(`named as drawn (\`${drawn}\`, since audit 32`), note);
  }
});

// audit 37: the state machine note said five crossings laid out down from audit 26 on, and the component note a line along a
// box's border from audit 21 on; each figure now as check() gives it
test('the state machine and component notes\' layout limits name what check() finds laid out down (audit 37)', async () => {
  await import('../src/map/typed.js'); await import('../src/uml/state.js'); await import('../src/uml/component.js');
  const { check } = await import('../src/map/api.js');
  const doc = p => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\s+/g, ' '), json = p => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
  const turned = (m, vid, direction) => ({ ...m, views: m.views.map(v => (v.id === vid ? { ...v, direction } : v)) }), words = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
  const sm = json('../examples/order-states.json'), crossings = d => check(turned(sm, sm.views[0].id, d), sm.views[0].id).filter(p => / cross$/.test(p.message)).length;
  assert.match(doc('../docs/diagrams/conformance/uml-state-machine.md'), new RegExp(`Example 10 has ${words[crossings('right')]} crossing laid out right \\([^)]*\\) and ${words[crossings('down')]} laid out down`));
  const said = d => check(turned(json('./component-stress.json'), 'all', d), 'all', { throughBoxes: true }).map(p => p.message).filter(p => !/ cross$/.test(p)), boxed = / which holds neither of its ends$/;
  const found = said('down');
  assert.deepEqual(found.filter(p => !boxed.test(p)).map(p => / share a line$/.test(p) ? 'share' : /: header crossed by edge /.test(p) ? 'header' : p).sort(), ['header', 'share']);
  assert.match(doc('../docs/diagrams/conformance/uml-component.md'), /Laid out down: one pair of lines sharing a line and one line across a box's header/);
  // and since audit 71, check() given throughBoxes, the lines through a box that holds neither of their ends, each run and each line counted as the note does
  const runs = d => said(d).filter(p => boxed.test(p)), lines = d => new Set(runs(d).map(p => p.split(' runs through ')[0])).size;
  assert.ok(doc('../docs/diagrams/conformance/uml-component.md').includes(`${runs('right').length} such runs of ${lines('right')} lines laid out right and ${runs('down').length} of ${lines('down')} lines down`), 'the note counts what check() names');
});

// audit 39: the note's count of labels drawn on a looser spot named one on a region's border in the stress file, which check()
// has not named since audit 26 (the Payment region holds the retry loop's label, off its border); each count as check() gives it
test('the state machine note\'s labels on a looser spot are the ones check() names, in example 10 and the stress file (audit 39)', async () => {
  await import('../src/map/typed.js'); await import('../src/uml/state.js');
  const { check } = await import('../src/map/api.js');
  const doc = readFileSync(new URL('../docs/diagrams/conformance/uml-state-machine.md', import.meta.url), 'utf8').replace(/\s+/g, ' '), json = p => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
  const turned = (m, vid, direction) => ({ ...m, views: m.views.map(v => (v.id === vid ? { ...v, direction } : v)) }), words = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
  const said = (m, vid) => ['right', 'down'].flatMap(d => check(turned(m, vid, d), vid).map(p => p.message));
  const ex = json('../examples/order-states.json'), st = json('./state-stress.json'), all = said(st, 'all'), both = [...all, ...said(st, 'edge-cases')];
  const onLine = said(ex, ex.views[0].id).filter(p => / lies on edge /.test(p)).length, border = both.filter(p => /^view [^:]+: label .* sits on the border of /.test(p)).length;
  assert.ok(doc.includes(`(example 10: ${words[onLine]} labels on lines; the stress file: ${border ? `${words[border]} on a region's border, ` : ''}${words[all.filter(p => / lies on edge /.test(p)).length]} on lines in \`all\`)`), 'the note counts what check() names');
});

// audit 47 findings 16 and 21: the released 0.43.0 notes describe 0.43.0 and say what changed since, as main draws and edits
test('audit 47: the 0.43.0 notes do not credit 0.43.0 with the later d.ts and schema, and say the comment link and stereotype gaps as they stand', async () => {
  const doc = readFileSync(new URL('../docs/module-api.md', import.meta.url), 'utf8'), s = doc.slice(doc.indexOf('\n## 0.43.0'), doc.indexOf('\n## ', doc.indexOf('\n## 0.43.0') + 5) >>> 0 || undefined);
  assert.ok(s.length > 1000);
  assert.doesNotMatch(s, /`lib\/umlimator\.d\.ts` and the schema say so/);
  const dts = readFileSync(new URL('../lib/umlimator.d.ts', import.meta.url), 'utf8');
  assert.match(dts, /change\?: 'added' \| 'new' \| 'removed' \| 'changed' \| 'modified'/, 'main\'s d.ts lists them: the note says they came after the release');
  assert.match(s, /The 0\.43\.0 `lib\/umlimator\.d\.ts` and schema still describe a map line's `change` as `added`, `removed` or `changed`/);
  // the views refuse a comment link with no comment at either end now (the requirement view's connect, as the repro drives it)
  const { diagramOf } = await import('../src/core/registry.js'); await import('../src/map/typed.js'); await import('../src/sysml/requirement.js');
  const m = { schemaVersion: 2, nodes: [{ id: 'r1', type: 'sysml.Requirement', label: 'A' }, { id: 'r2', type: 'sysml.Requirement', label: 'B' }], edges: [], views: [{ id: 'v', diagram: 'sysml.requirement', nodeIds: ['r1', 'r2'] }] };
  assert.ok(diagramOf(m.views[0]).edits.connect(m, m.views[0], 'r1', 'r2', null, { type: 'uml.CommentLink' }).error);
  assert.doesNotMatch(s, /(?<!In 0\.43\.0 )the use case, state machine, interaction overview, ER, flowchart, DFD, SysML requirement and all six C4 views still add a comment link/i);
  assert.match(s, /since that release \(#519 to #521\) they refuse one/);
});

// audit 48: the CLI guide's PDF section heads a view page with an example path; it is one the Umlimator atlas's PDF prints,
// the titles of a view's chain (mapContext's chain(), which print.js heads each page with), not a title no view has
test('audit 48: the CLI guide\'s example PDF page heading is a view path of the Umlimator atlas it links', async () => {
  const { mapContext } = await import('../src/map/context.js');
  const guide = readFileSync(new URL('../docs/use/cli.md', import.meta.url), 'utf8').replace(/\s+/g, ' ');
  const said = guide.match(/under its path \("([^"]+)"\)/)[1];
  const atlas = JSON.parse(readFileSync(new URL('../examples/umlimator-atlas.json', import.meta.url), 'utf8')), ctx = mapContext(atlas);
  const paths = atlas.views.map(v => ctx.chain(v.id).map(id => ctx.V[id].title).join(' › '));
  assert.ok(guide.includes('umlimator-atlas.pdf') && paths.includes(said), `${said} is none of: ${paths.join(' | ')}`);
});

// audit 51: the API page and the Action guide quoted "adds Readers between umlimator.py and The module", a sentence diff()
// never writes for the Umlimator atlas (Readers has no line to The module): each quoted "adds <card>..." is what diff()
// says when that card, and its lines, are added to the atlas
test('audit 51: the diff() summary the docs quote is what diff() says for the Umlimator atlas', async () => {
  const { diff } = await import('../lib/umlimator-all.js');
  const after = JSON.parse(readFileSync(new URL('../examples/umlimator-atlas.json', import.meta.url), 'utf8'));
  let n = 0;
  for (const p of ['../docs/api/apply-and-commands.md', '../docs/use/github-action.md']) {
    for (const [, said, label] of readFileSync(new URL(p, import.meta.url), 'utf8').matchAll(/"(adds ([^",]+?)(?:,| between)[^"]*)"/g)) {
      const card = after.nodes.find(x => x.label === label); assert.ok(card, `${p}: ${label}`);
      const before = structuredClone(after);
      before.nodes = before.nodes.filter(x => x.id !== card.id);
      before.edges = before.edges.filter(e => e.from !== card.id && e.to !== card.id);
      for (const v of before.views) if (v.nodeIds) v.nodeIds = v.nodeIds.filter(i => i !== card.id);
      assert.ok(diff(before, after).summary.includes(said), `${p}: "${said}" not in ${JSON.stringify(diff(before, after).summary)}`); n++;
    }
  }
  assert.equal(n, 2);
});

// audit 51: the class conformance note gave the drawn operation as `+ place(at: Date, in qty: Int): Order` and the class
// type's checklist said "in by", but a class draws no `in` (UML's default direction): the note's example is the text the
// class diagram draws for that operation, and the checklist names only directions the type's example draws
test('audit 51: a parameter\'s direction is documented as the class diagram draws it', async () => {
  await import('../src/map/typed.js'); await import('../src/uml/class.js');
  const { layout } = await import('../src/map/api.js'), { svgOf } = await import('../src/draw/svg.js');
  const texts = (m, v) => [...svgOf(layout(m, v), { title: '' }).matchAll(/<text[^>]*>([\s\S]*?)<\/text>/g)].map(x => x[1].replace(/<[^>]+>/g, ''));
  const row = readFileSync(new URL('../docs/diagrams/conformance/uml-class.md', import.meta.url), 'utf8').split('\n').find(l => l.startsWith('| 9.6 Operation, Parameter'));
  const drawn = /`(\+ place\([^`]*)`/.exec(row)[1], out = /`(out was: Money)`/.exec(row)[1];
  const m = { schemaVersion: 2, nodes: [{ id: 'o', type: 'uml.Class', label: 'Order', members: [
    { id: 'o.place', type: 'uml.Operation', label: 'place', props: { visibility: 'public', returnType: 'Order', parameters: [{ name: 'at', valueType: 'Date' }, { name: 'qty', valueType: 'Int', direction: 'in' }] } },
    { id: 'o.undo', type: 'uml.Operation', label: 'undo', props: { visibility: 'public', parameters: [{ name: 'was', valueType: 'Money', direction: 'out' }] } }] }],
    edges: [], views: [{ id: 'v', diagram: 'uml.class', nodeIds: ['o'] }] };
  const t = texts(m, 'v');
  assert.ok(t.includes(drawn), `${drawn} not in ${JSON.stringify(t)}`); assert.ok(t.some(x => x.includes(out)), JSON.stringify(t));
  const types = JSON.parse(readFileSync(new URL('../tools/types.json', import.meta.url), 'utf8')).types['uml-class'];
  const item = JSON.stringify(types).match(/"(Operations with parameters[^"]*)"/)[1];
  const ex = JSON.parse(readFileSync(new URL('../examples/types/uml-class.json', import.meta.url), 'utf8')), et = ex.views.flatMap(v => texts(ex, v.id)).join('\n');
  for (const [, d, name] of item.matchAll(/\b(in|out|inout) (\w+)\b/g)) assert.match(et, new RegExp(`\\b${d} ${name}: `), `${item}: ${d} ${name} is not drawn`);
  assert.match(item, /out was/);
});

// audit 49: the CLI guide's first block renders the Umlimator atlas to page.html, but its stills and check lines still named
// the bookshop's views ('api', 'pic-*'), and both stopped with exit 1. Each --views on a page.html line goes through
// umlimator.py's own pick() on the page that block's render line writes.
test('audit 49: every --views in the CLI guide names views of the page its render line writes', async () => {
  const { spawnSync } = await import('node:child_process'), { mkdtempSync, rmSync, writeFileSync } = await import('node:fs'), { tmpdir } = await import('node:os'), { join } = await import('node:path');
  const root = new URL('..', import.meta.url).pathname, guide = readFileSync(new URL('../docs/use/cli.md', import.meta.url), 'utf8');
  const cmds = [...guide.matchAll(/```bash\n([\s\S]*?)```/g)].flatMap(m => m[1].split('\n')).map(l => l.replace(/\s+#.*$/, '').trim()).filter(l => l.startsWith('python3 umlimator.py'));
  const src = /^python3 umlimator\.py render (\S+) --out page\.html/.exec(cmds.find(l => / --out page\.html\b/.test(l)) || '');
  assert.ok(src, 'a render line writes page.html');
  const specs = cmds.filter(l => /\bpage\.html\b/.test(l) && / --views /.test(l)).map(l => /--views ('[^']*'|\S+)/.exec(l)[1].replace(/^'|'$/g, ''));
  assert.ok(specs.length >= 2, `the guide's --views lines: ${specs}`);
  const dir = mkdtempSync(join(tmpdir(), 'um-cli-')), page = join(dir, 'page.html');
  try {
    // a copy of the model in this test's own folder: render writes its temporary copies beside the model it reads, and in
    // examples/ they would show up in what the suites running beside this one list there
    const model = join(dir, src[1].split('/').pop()); writeFileSync(model, readFileSync(join(root, src[1])));
    const r = spawnSync('python3', ['umlimator.py', 'render', model, '--out', page, '--no-check'], { cwd: root, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    for (const spec of specs) {
      const p = spawnSync('python3', ['-c', 'import sys; sys.path.insert(0, "."); import umlimator; print(umlimator.pick(sys.argv[1], sys.argv[2]))', page, spec], { cwd: root, encoding: 'utf8' });
      assert.equal(p.status, 0, `--views ${spec}: ${p.stderr}`); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// audit 49: since #536 every map line is drawn at one width at rest (src/canvas/styles.js sets --um-ew by weight under
// .hov, .hot and .key-on only), but the d.ts, the schema and the example cards still said a weight is drawn as a width
test('audit 49: the types, the schema and the example texts say a line\'s weight shows on hover, selection and focus, not as its width at rest', () => {
  const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
  const dts = read('../lib/umlimator.d.ts'), mapEdge = dts.slice(dts.indexOf('export interface MapEdge'), dts.indexOf('export interface MapView'));
  assert.match(mapEdge, /weight\?: 1 \| 2 \| 3;/); assert.match(mapEdge, /\n  what\?: string;/); assert.match(mapEdge, /\n  when\?: string;/);
  const w = /How much the line stands for[\s\S]*?\*\//.exec(mapEdge)[0];
  assert.doesNotMatch(w, /drawn as its width/); assert.match(w, /at one width at rest[\s\S]*on hover, selection and keyboard[\s\S]*focus/);
  const schema = JSON.parse(read('../lib/umlimator.schema.json')).$defs.edge.properties.weight.description;
  assert.doesNotMatch(schema, /drawn as its width/); assert.match(schema, /one width at rest; a line of weight 2 or 3 shows its width on hover, selection and keyboard focus/);
  for (const p of ['../tools/types.json', '../examples/bookshop-atlas.json', '../docs/atlas/bookshop.md', '../examples/README.md', '../examples/monorepo.py', '../tests/fixtures/integration/shop.json', '../tests/fixtures/integration.json'])
    assert.doesNotMatch(read(p), /heavier with more imports|weights 1 to 3 as widths|main path drawn heavier/, p);
});

// audit 58 finding 17: destroy() removes the map's element only (docs/api/render.md); the Exports block and step 5 of the
// teardown list say so, as the 0.43.0 note's correction says they do
test('audit 58: module-api.md says destroy() leaves the rest of the container, in the Exports block and the teardown list', () => {
  const doc = readFileSync(new URL('../docs/module-api.md', import.meta.url), 'utf8'), head = doc.slice(0, doc.indexOf('\n## 0.5.0'));
  assert.doesNotMatch(head, /left empty/);
  assert.match(head, /destroy\(\): void; +\/\/ removes the map's element, listeners, observers, timers; the rest of the container stays/);
  assert.match(head, /\n5\. The map's element is removed; anything else in the container stays\./);
});

// audit 60 finding 7: the section after the last release names what a host sees change since, the round 58 and 59 changes
// to an import, a reader, diff() and editing included, and the 0.44.0 note keeps only what 0.44.0 shipped
// audit 62: the opening of the section after the last release said "audits 51 to 59 ... and of audit 60 so far" while the
// section went on to describe audit 61's fixes: it names the rounds up to the last one the section holds
// 0.45.0: that section is now the 0.45.0 release's, the one after the 0.44.0 section, and its opening says the audits it holds
test('audit 62: module-api.md\'s section after 0.44.0 opens with every round it holds, up to the last', () => {
  const doc = readFileSync(new URL('../docs/module-api.md', import.meta.url), 'utf8'), at = h => doc.indexOf('\n## ' + h);
  const from = doc.indexOf('\n## ', at('0.44.0:') + 4), end = doc.indexOf('\n## ', from + 4), after = doc.slice(from, end > 0 ? end : undefined);
  const open = after.split('\n').find(l => /^Audits 51 to/.test(l));
  const rounds = [...after.matchAll(/\baudits? (\d+(?:(?:, | and | to )\d+)*)/g)].flatMap(m => m[1].match(/\d+/g).map(Number)), last = Math.max(...rounds);
  assert.ok(open && last >= 61, 'an opening paragraph and the rounds named');
  assert.match(after.slice(0, after.indexOf('\n', 5)), new RegExp(`fixes from audits 51 to ${last}$`), `the heading names audits 51 to ${last}`);
  assert.match(open, new RegExp(`^Audits 51 to ${last} confirmed \\d+ findings`), `the opening names audits 51 to ${last}`);
  assert.doesNotMatch(open, /so far/);
});

test('audit 60: module-api.md\'s section after 0.44.0 names the behaviour changes of rounds 51 to 59; the 0.44.0 note claims none of them', () => {
  const doc = readFileSync(new URL('../docs/module-api.md', import.meta.url), 'utf8'), at = h => doc.indexOf('\n## ' + h);
  const from = doc.indexOf('\n## ', at('0.44.0:') + 4), end = doc.indexOf('\n## ', from + 4);
  assert.ok(at('0.44.0:') > 0 && from > 0, 'a section after 0.44.0');
  const after = doc.slice(from, end > 0 ? end : undefined).replace(/\s+/g, ' '), rel = doc.slice(at('0.44.0:'), from).replace(/\s+/g, ' ');
  for (const [what, re] of [['the DBML one-to-one foreign key end', /`Ref: a\.id - b\.a_id` gives `b\.a_id` the `foreignKey`/], ['the ER comparison in brackets', /`CHECK \(amount > 0\)`/],
    ['re-pointed lines said per view', /A re-pointed line is said as changed, and as taken out of a view/], ['diffMarks.listed', /`view\.diffMarks\.listed`/],
    ['describe() of a communication view on a diff model', /communication view numbers its messages as the model after does/], ['BPMN Delete of a view-own activity with its boundary event', /Delete of such an activity deletes it and its event/],
    ['the docs pages that moved', /`docs\/guide\/`, `docs\/gallery\/`, `docs\/examples\.md`, `docs\/types\.md` and `examples\/index\.html` are gone/], ['diff models that validate', /The model `diff\(\)` returns passes `validate\(\)`/],
    ['the pins settled', /\(`settlePins`\)/], ['XML-illegal characters', /as U\+FFFD/]])
    assert.match(after, re, what);
  for (let n = 51; n <= 59; n++) assert.match(after, new RegExp(`audits? [^)]*\\b${n}\\b`), `audit ${n} is named`);
  // the map example, the atlas names and the one-sidebar docs came after the 0.44.0 tag (c78fc3e5, ef2c0271)
  assert.doesNotMatch(rel, /`examples\/types\/map\.json` and `docs\/gallery\/map\.md` are gone/);
  assert.match(rel, /Diagrams \(the map and the 28 types\)/);
});

// audit 68: the opening of the section after the last release said "the fixes of audits 63 and 64" while its lines went
// on to audits 65 to 67, and the audit 64 test above accepted any "63 and": the opening names 63 to the last round tagged
// 0.46.0: that section is now the 0.46.0 release's, the one after the 0.45.0 section; its heading and opening name audits
// 64 to the last round its items tag (the release audit, 76, is named only in its opening and its Known gaps)
test('audit 68: module-api.md\'s section after 0.45.0 opens with every round it holds, up to the last', () => {
  const doc = readFileSync(new URL('../docs/module-api.md', import.meta.url), 'utf8');
  const from = doc.indexOf('\n## ', doc.indexOf('\n## 0.45.0:') + 4), end = doc.indexOf('\n## ', from + 4);
  const after = doc.slice(from, end > 0 ? end : undefined), lines = after.split('\n');
  const open = lines.find(l => /^Audits 64 to/.test(l)), rest = lines.filter(l => l !== open && !/^- \*\*Known gaps\.\*\*/.test(l)).join('\n');
  const rounds = [...rest.matchAll(/\baudits? (\d+(?:(?:, | and | to )\d+)*)/g)].flatMap(m => m[1].match(/\d+/g).map(Number)), last = Math.max(...rounds);
  assert.ok(open && last >= 75, 'an opening paragraph and the rounds named');
  assert.match(after.slice(0, after.indexOf('\n', 5)), new RegExp(`fixes from audits 64 to ${last}$`), `the heading names audits 64 to ${last}`);
  assert.match(open, new RegExp(`^Audits 64 to ${last} confirmed \\d+ findings`), `the opening names audits 64 to ${last}`);
});

// audit 64 finding 9: round 63's fixes landed after 0.45.0 was cut (from 9b836c1e) with no line in the release notes, and
// 0.45.0's Known gaps list them as open: the section after the last release names each change a host sees and closes them
// 0.46.0: that section is now the 0.46.0 release's, the one after the 0.45.0 section
test('audit 64: module-api.md\'s section after 0.45.0 names round 63\'s changes and closes 0.45.0\'s open audit 63 items', () => {
  const doc = readFileSync(new URL('../docs/module-api.md', import.meta.url), 'utf8'), at = h => doc.indexOf('\n## ' + h);
  assert.ok(at('0.45.0:') > 0, 'a 0.45.0 section');
  const from = doc.indexOf('\n## ', at('0.45.0:') + 4);
  assert.ok(from > 0, 'a section after 0.45.0');
  const end = doc.indexOf('\n## ', from + 4), after = doc.slice(from, end > 0 ? end : undefined).replace(/\s+/g, ' ');
  assert.match(after, /^ ## 0\.46\.0: fixes from audits 64 to \d+ /);
  for (const [what, re] of [['the audits it holds', /also holds round 63's fixes/], ['0.45.0\'s open items closed', /Audit 63's 5 low findings, open in 0\.45\.0 \(its Known gaps\), are closed/],
    ['the BPMN boundary event on a host not read', /boundary event whose host the reader does not read[^.]*kept whole under `ext\.bpmn\.skipped`/],
    ['the Ingress resource backend', /Ingress resource backend is said as a resource backend/], ['the v1beta1 spec.backend', /`extensions\/v1beta1` `spec\.backend` is read as the default route/],
    ['the use case actor\'s Alt + arrow', /Alt \+ an arrow along the rank axis on an actor[^.]*emits nothing/], ['keepsRank', /`keepsRank\(model, view, id\)`/],
    ['the history() docs', /The `history\(\)` docs say `limit` caps the steps back/], ['the showcase guard', /showcase guard counts each legacy test file's reads/],
    ['the PDF Members rows (audit 64)', /PDF's Members column prints an operation as its box draws it/], ['the BPMN said-once line (audit 64)', /moves to the next element read with that attribute/]])
    assert.match(after, re, what);
});

// audit 82 finding 35: Accessibility section in docs/module-api.md must reflect keyboard-reachable chips when listening for click
test('audit 82: module-api.md Accessibility section does not claim chips are pointer-only', () => {
  const doc = readFileSync(new URL('../docs/module-api.md', import.meta.url), 'utf8');
  const from = doc.indexOf('\n## Accessibility (added after step 6)'), end = doc.indexOf('\n## State', from);
  assert.ok(from > 0 && end > from, 'Accessibility section present');
  const sec = doc.slice(from, end);
  assert.doesNotMatch(sec, /and so are chips/);
  assert.match(sec, /chips/);
});

test('audit 83 [35]: docs/api/typed-diagrams.md arrange/zones support list matches types defining flowRole or zoneOf', async () => {
  const { diagramOf } = await import('../src/core/registry.js');
  await import('../src/map/typed.js');
  await import('../src/uml/overview.js');
  await import('../src/c4/c4.js');
  await import('../src/c4/views.js');
  const { validate } = await import('../src/map/validate.js');
  const ov = diagramOf({ diagram: 'uml.interaction-overview' }), dep = diagramOf({ diagram: 'c4.deployment' });
  assert.equal(typeof ov.flowRole, 'function');
  assert.equal(typeof ov.zoneOf, 'function');
  assert.equal(dep.flowRole, undefined);
  assert.equal(dep.zoneOf, undefined);
  assert.ok(!validate({ schemaVersion: 2, nodes: [{ id: 'a', type: 'uml.InitialNode' }], views: [{ id: 'v', diagram: 'uml.interaction-overview', arrange: 'flow', nodeIds: ['a'] }] }).some(p => /arrange/.test(p.message)));
  assert.ok(validate({ schemaVersion: 2, nodes: [{ id: 'a', type: 'c4.DeploymentNode', label: 'A' }], views: [{ id: 'v', diagram: 'c4.deployment', arrange: 'flow', nodeIds: ['a'] }] }).some(p => /c4\.deployment draws structure/.test(p.message)));
  const row = readFileSync(new URL('../docs/api/typed-diagrams.md', import.meta.url), 'utf8').split('\n').find(l => l.startsWith('| `arrange`, `zones` |'));
  assert.ok(row, 'arrange/zones row present');
  assert.match(row, /C4 except deployment/);
  assert.match(row, /interaction overview/);
});

test('audit 83 [36]: examples/README.md has no stale "Diagram types to come" section pointing to docs/diagrams/examples/', () => {
  const readme = readFileSync(new URL('../examples/README.md', import.meta.url), 'utf8');
  assert.doesNotMatch(readme, /^## Diagram types to come$/m);
  assert.doesNotMatch(readme, /when its stage ships/i);
  assert.doesNotMatch(readme, /One target model per type is in \[`docs\/diagrams\/examples\/`\]/);
  assert.deepEqual(readdirSync(new URL('../docs/diagrams/examples/', import.meta.url)), ['check.mjs']);
  assert.match(readme.replace(/\s+/g, ' '), /28 diagram types\W[^.]*information flow/);
});

test('audit 83 [38]: docs/use/embedding.md matches UmlimatorMap attribute redraw behavior', async () => {
  const { UmlimatorMap } = await import('../lib/umlimator-element.js');
  const elSrc = readFileSync(new URL('../lib/umlimator-element.js', import.meta.url), 'utf8');
  assert.deepEqual(UmlimatorMap.observedAttributes, ['src', 'view', 'minimap', 'controls', 'wheel', 'images', 'height']);
  assert.match(elSrc, /if \(name === 'height'\) this\.style\.height =/);
  const emb = readFileSync(new URL('../docs/use/embedding.md', import.meta.url), 'utf8');
  const row = emb.split('\n').find(l => l.startsWith('| **Attributes** |'));
  assert.ok(row, 'Attributes row present');
  assert.doesNotMatch(row, /`height`[^|]*and `theme`[^|]*\. Changing one draws the map again/);
  assert.match(row, /Changing `src`, `view`, `minimap`, `controls`, `wheel` or `images` draws the map again/);
  assert.match(row, /without redrawing/);
});

test('audit 86 [21, 22]: docs/use/mcp.md tour row documents box stops and matches umlimator_mcp.py and layout()', async () => {
  const { execFileSync } = await import('node:child_process');
  const { layout } = await import('../lib/umlimator-all.js');
  const mcpMd = readFileSync(new URL('../docs/use/mcp.md', import.meta.url), 'utf8');
  const tourRow = mcpMd.split('\n').find(l => l.startsWith('| `tour(cards, view?)` |'));
  assert.ok(tourRow, 'tour(cards, view?) row present');
  assert.doesNotMatch(tourRow, /not as a box that holds cards/);
  assert.match(tourRow, /cards or boxes/);
  assert.match(tourRow, /card or box/);

  // Verify umlimator_mcp.py tool metadata, RIDES/rides() docs, and execution on BPMN SubProcess & map container box stops
  const pyBin = existsSync('/Users/stephencheng/.local/bin/python3.12') ? '/Users/stephencheng/.local/bin/python3.12' : 'python3';
  const pyCheck = JSON.parse(execFileSync(pyBin, ['-c', `
import json, sys, tempfile, inspect
from pathlib import Path
sys.path.insert(0, '.')
import umlimator_mcp as mcp
t = mcp.TOOL['tour']
bp = json.loads(Path('tests/fixtures/bpmn-gallery.json').read_text(encoding='utf-8'))
map_box = {
    'nodes': [{'id': 'a', 'label': 'A'}, {'id': 'b', 'label': 'B'}],
    'edges': [{'id': 'e1', 'from': 'a', 'to': 'box1', 'label': 'calls'}],
    'views': [{'id': 'v', 'nodeIds': ['a', 'b'], 'containers': [{'id': 'box1', 'label': 'Box 1', 'nodeIds': ['b']}]}],
}
keep = (mcp.MODEL, mcp.page, dict(mcp.want))
try:
    with tempfile.TemporaryDirectory() as td:
        p1 = Path(td) / 'bp.json'; p1.write_text(json.dumps(bp), encoding='utf-8')
        mcp.MODEL, mcp.page = p1, (lambda: ('order-to-shipment-expanded', None))
        mcp.want.update(view='order-to-shipment-expanded', highlight=None, tour=None, story=None)
        mcp.call('tour', {'cards': ['fork', 'pick-pack']})
        bp_view = mcp.want['view']

        p2 = Path(td) / 'mb.json'; p2.write_text(json.dumps(map_box), encoding='utf-8')
        mcp.MODEL, mcp.page = p2, (lambda: ('v', None))
        mcp.want.update(view='v', highlight=None, tour=None, story=None)
        mcp.call('tour', {'cards': ['a', 'box1']})
        mb_view = mcp.want['view']
finally:
    mcp.MODEL, mcp.page = keep[:2]
    mcp.want.clear(); mcp.want.update(keep[2])
print(json.dumps({
    'desc': t['description'],
    'cards_desc': t['inputSchema']['properties']['cards']['description'],
    'rides_doc': mcp.rides.__doc__,
    'rides_comment': Path('umlimator_mcp.py').read_text(encoding='utf-8').split('RIDES =', 1)[0].splitlines()[-8:],
    'bp_view': bp_view,
    'mb_view': mb_view,
    'rides_code': mcp.RIDES,
    'bp_model': bp,
    'map_box': map_box,
}))
`], { cwd: new URL('../', import.meta.url), encoding: 'utf8' }));

  assert.match(pyCheck.desc, /cards or boxes/);
  assert.match(pyCheck.cards_desc, /card or box ids/);
  assert.doesNotMatch(pyCheck.rides_doc, /is no stop|Fewer than two cards, a box/);
  assert.doesNotMatch(pyCheck.rides_comment.join('\n'), /is no stop|Fewer than two cards, a box/);
  assert.equal(pyCheck.bp_view, 'order-to-shipment-expanded');
  assert.equal(pyCheck.mb_view, 'v');

  const ridesFn = new Function('u', 'a', pyCheck.rides_code);
  assert.deepEqual(ridesFn({ layout }, [pyCheck.bp_model, ['order-to-shipment-expanded'], ['fork', 'pick-pack']]), { 'order-to-shipment-expanded': null });
  assert.deepEqual(ridesFn({ layout }, [pyCheck.map_box, ['v'], ['a', 'box1']]), { v: null });
});

async function withDomShim(fn) {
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
      this.parentNode = null; this.classList = new ClassList(); this.dataset = {}; this.shadowRoot = null;
      this.clientWidth = 900; this.clientHeight = 600; this._text = ''; this._html = '';
      this.style = { cssText: '', setProperty() {}, removeProperty() {}, getPropertyValue: () => '' };
    }
    getContext() { return null; }
    addEventListener() {}
    removeEventListener() {}
    attachShadow() { const s = new Elem('#shadow', this.ownerDocument); s.host = this; s.activeElement = null; return (this.shadowRoot = s); }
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
    focus() {}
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
    return await fn(doc);
  } finally {
    for (const [k, d] of Object.entries(saved)) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; }
  }
}

test('audit 87 [28, 29]: render.md, model-and-schema.md, stories-lenses-live.md, lib/umlimator.d.ts, and lib/umlimator.schema.json align tour and step docs to cards or boxes, matching validate(), svgOf(), and render()', async () => {
  const { render, validate, layout } = await import('../lib/umlimator-all.js');
  const { svgOf } = await import('../src/draw/svg.js');
  const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');

  // Minimal DOM shim (reduced motion) to drive real render().tour() on boxes and drawn member parts
  await withDomShim(async (doc) => {
    const atlas = JSON.parse(read('./fixtures/atlas-overview.json'));
    const bpmn = JSON.parse(read('./fixtures/bpmn-gallery.json'));
    const comp = JSON.parse(read('./fixtures/uml-composite-structure.json'));
    const ibd = JSON.parse(read('./fixtures/sysml-internal-block.json'));

    const host = doc.createElement('div'); doc.body.appendChild(host);
    // 1. Handle.tour() drives map container box ('handle'), BPMN SubProcess box ('pick-pack'), and drawn member parts
    const hMap = render(host, atlas, { view: 'machines' });
    assert.equal(await hMap.tour(['page', 'handle', 'mapstate']), true);
    const srMap = host.firstElementChild.shadowRoot;
    assert.ok(srMap.querySelectorAll('.um-rings .um-ring').length >= 3, 'all 3 tour stops ringed (2 cards + 1 box)');
    assert.deepEqual(srMap.querySelectorAll('.um-marks .um-tab text').map(t => t.textContent).sort(), ['1', '2', '3']);
    assert.match(srMap.querySelector('.um-live').textContent, /render\(\)'s handle/);
    hMap.destroy();

    const hBpmn = render(host, bpmn, { view: 'order-to-shipment-expanded' });
    assert.equal(await hBpmn.tour(['fork', 'pick-pack', 'bp-join']), true);
    hBpmn.destroy();

    const hComp = render(host, comp, { view: 'inside' });
    assert.equal(await hComp.tour(['order-service.checkout', 'order-service.orders']), true);
    hComp.destroy();

    const hIbd = render(host, ibd, { view: 'inside-ebike' });
    assert.equal(await hIbd.tour(['ebike.battery', 'ebike.controller']), true);
    hIbd.destroy();

    // 2. MapView.tour and StoryStep validate() accept drawn container boxes and drawn member parts (while stepIds remains cards-only and unknown container Refs error), and svgOf() marks .family.tour-stop
    const atlasGood = structuredClone(atlas);
    const mvIdx = atlasGood.views.findIndex(v => v.id === 'machines');
    atlasGood.views[mvIdx].tour = ['page', 'handle', 'mapstate'];
    atlasGood.stories.push({ id: 'box-s', steps: [{ view: 'machines', select: 'handle', highlight: ['page', 'handle'], tour: ['page', 'handle', 'mapstate'], camera: { card: 'handle' } }] });
    assert.deepEqual(validate(atlasGood), []);
    assert.match(svgOf(layout(atlasGood, 'machines')), /<g class="family[^"]*tour-stop"[^>]*data-family="handle"/);

    const atlasStepBad = structuredClone(atlas);
    atlasStepBad.views[mvIdx].stepIds = ['page', 'handle', 'mapstate'];
    atlasStepBad.stories.push({ id: 'bad-ref', steps: [{ view: 'machines', select: { type: 'container', id: 'NOPE' } }] });
    const atlasStepMsgs = validate(atlasStepBad).map(p => `${p.path}: ${p.message}`);
    assert.ok(atlasStepMsgs.includes(`views[${mvIdx}].stepIds[1]: "handle" is not one of the view's cards`), atlasStepMsgs.join('\n'));
    assert.ok(validate(atlasStepBad).some(p => p.level === 'error' && p.path === 'stories[2].steps[0].select'), atlasStepMsgs.join('\n'));

    const compGood = structuredClone(comp);
    compGood.stories = [{ id: 's', steps: [{ view: 'inside', select: 'order-service.checkout', highlight: ['order-service.checkout', 'order-service.pricing'], tour: ['order-service.checkout', 'order-service.pricing'], camera: { card: 'order-service.checkout' } }] }];
    assert.deepEqual(validate(compGood), []);

    const ibdGood = structuredClone(ibd);
    ibdGood.stories = [{ id: 's', steps: [{ view: 'inside-ebike', select: 'ebike.battery', highlight: ['ebike.battery', 'ebike.dock'], tour: ['ebike.battery', 'ebike.dock'], camera: { card: 'ebike.battery' } }] }];
    assert.deepEqual(validate(ibdGood), []);
  });

  // 3. Docs, TS types, and JSON Schema match runtime Handle.tour(), MapView.tour, and StoryStep (cards or boxes)
  const renderMd = read('../docs/api/render.md');
  const renderTourSec = renderMd.slice(renderMd.indexOf('### tour'), renderMd.indexOf('### replay'));
  assert.doesNotMatch(renderTourSec, /pair of cards(?! or boxes)/);
  assert.match(renderTourSec, /each pair of cards or boxes in `path` in turn, flashing each card it reaches/);

  const storiesMd = read('../docs/maps/stories-lenses-live.md');
  const storiesTourBullet = storiesMd.split('\n').find(l => l.includes('`map.tour(path)`'));
  assert.ok(storiesTourBullet);
  assert.doesNotMatch(storiesTourBullet, /pair of cards(?! or boxes)/);
  assert.match(storiesTourBullet, /between each pair of cards or boxes in turn/);
  const storiesStepTourRow = storiesMd.split('\n').find(l => l.startsWith('| `tour` |'));
  assert.match(storiesStepTourRow, /card or box ids/);

  const dts = read('../lib/umlimator.d.ts');
  const handleTourDoc = dts.slice(dts.lastIndexOf('/**', dts.indexOf('tour(path:')), dts.indexOf('tour(path:'));
  assert.doesNotMatch(handleTourDoc, /pair of cards(?! or boxes)|its cards ringed/);
  assert.match(handleTourDoc, /between each pair of cards or boxes in turn/);
  assert.match(handleTourDoc, /its cards or boxes ringed and numbered in turn/);
  const storyStepDoc = dts.slice(dts.lastIndexOf('/**', dts.indexOf('export interface StoryStep')), dts.indexOf('export interface StoryStep'));
  assert.match(storyStepDoc, /tour: card or box ids, the dot's path\./);

  const schema = JSON.parse(read('../lib/umlimator.schema.json'));
  assert.equal(schema.$defs.view.properties.tour.description, 'Cards or boxes a dot rides through, in order.');
  assert.equal(schema.$defs.storyStep.properties.tour.description, 'Card or box ids: the path a dot rides, once the step is shown.');
  const modelMd = read('../docs/api/model-and-schema.md');
  assert.match(modelMd.split('\n').find(l => l.startsWith('| `tour` |')), /Card or box ids: the path the tour dot rides once the step shows\./);
  assert.match(modelMd, /`tour` \(a path of cards or boxes for a dot to ride\)/);

  const mcpMd = read('../docs/use/mcp.md');
  assert.match(mcpMd.split('\n').find(l => l.startsWith('| `connect(')), /on a map view, either end may be a card or a box/);
});

test('audit 91 [24]: docs/module-api.md ## State names only existing repository files and valid state-machine views', async () => {
  const doc = readFileSync(new URL('../docs/module-api.md', import.meta.url), 'utf8');
  const start = doc.indexOf('\n## State\n'), end = doc.indexOf('\n## 0.5.0:', start);
  assert.ok(start > 0 && end > start, '## State section present');
  const sec = doc.slice(start, end);
  assert.doesNotMatch(sec, /\bstates\.json\b/, '## State must not reference retired states.json');
  const refs = [...sec.matchAll(/`((?:lib|docs|examples)\/[\w./-]+\.(?:js|py|json|md)|umlimator(?:_\w+)?\.py)`/g)].map(m => m[1]);
  assert.ok(refs.length >= 4, `expected file refs in ## State, got ${refs.join(', ')}`);
  for (const rel of refs) assert.ok(existsSync(new URL(`../${rel}`, import.meta.url)), `missing file referenced in ## State: ${rel}`);
  const jsonRef = refs.find(r => r.endsWith('.json'));
  assert.ok(jsonRef, '## State names an existing JSON model');
  const atlas = JSON.parse(readFileSync(new URL(`../${jsonRef}`, import.meta.url), 'utf8'));
  const { validate, layout } = await import('../lib/umlimator.js');
  assert.deepEqual(validate(atlas).filter(p => p.level === 'error'), []);
  const viewLine = sec.split('\n').find(l => l.includes(jsonRef)) || '';
  const viewIds = [...viewLine.matchAll(/`([a-z0-9-]+)`/g)].map(m => m[1]);
  assert.ok(viewIds.length >= 6, `expected state-machine view ids on line: ${viewLine}`);
  for (const vid of viewIds) {
    const v = atlas.views.find(x => x.id === vid);
    assert.ok(v, `${jsonRef} has view ${vid}`);
    assert.ok(!v.diagram || v.diagram === 'map', `${vid} is a map view`);
    assert.ok(layout(atlas, vid).nodes.length > 0, `${vid} lays out`);
  }
});

test('audit 91 [25]: lib/umlimator.schema.json credits descriptions match render({ details: true }) panel behavior', async () => {
  const { render, validate } = await import('../lib/umlimator.js');
  const model = {
    title: 'Credits check',
    authors: {
      alice: { name: 'Alice Author' },
      bob: { name: 'Bob Credited' },
      carol: { name: 'Carol Override' },
    },
    nodes: [{ id: 'a', label: 'Service A', author: 'alice', credits: ['bob'] }],
    edges: [],
    views: [{ id: 'v', title: 'Root', nodeIds: ['a'], nodeOverrides: { a: { credits: ['carol'] } } }],
  };
  assert.deepEqual(validate(model), []);

  await withDomShim((doc) => {
    const host = doc.createElement('div'); doc.body.appendChild(host);
    const h = render(host, model, { details: true });
    h.select({ type: 'node', id: 'a', view: 'v' });
    const sr = host.firstElementChild.shadowRoot;
    const panel = sr.querySelector('.panel');
    assert.ok(panel && panel.innerHTML.includes('Alice Author') && panel.innerHTML.includes('@alice'), 'details panel renders node.author');
    assert.ok(!/Bob|bob|Carol|carol/.test(panel.innerHTML), 'details panel does not render node.credits or nodeOverride.credits');
    h.destroy();
  });

  const schema = JSON.parse(readFileSync(new URL('../lib/umlimator.schema.json', import.meta.url), 'utf8'));
  for (const defName of ['node', 'nodeOverride']) {
    const cred = schema.$defs[defName].properties.credits;
    assert.equal(cred.type, 'array');
    assert.equal(cred.items?.type, 'string');
    assert.doesNotMatch(cred.description, /\blisted in the panel\b/i, `${defName}.credits must not claim panel display`);
    assert.match(cred.description, /not read by the renderer|not .*shown in the details panel/i, `${defName}.credits states it is not rendered in the details panel`);
  }
});

test('audit 93 [21]: docs/editing.md qualifies BPMN refused message flows with "both ends pools", matching bzConnect and conformance/bpmn.md', async () => {
  const { diagramOf } = await import('../src/core/registry.js');
  await import('../src/map/typed.js'); await import('../src/bpmn/process.js');
  const { apply, validate, layout } = await import('../lib/umlimator-all.js');
  const fix = JSON.parse(readFileSync(new URL('./fixtures/bookshop-order-to-shipment.json', import.meta.url), 'utf8'));
  const view = fix.views[0], bpm = diagramOf(view);

  // Cross-pool flows where at least one end is an activity or eligible event are accepted and drawn
  for (const [from, to] of [['place-order', 'bp-payment-provider'], ['place-order', 'bp-bookshop'], ['bp-payment-provider', 'cancel-order']]) {
    const cmds = bpm.edits.connect(fix, view, from, to);
    assert.ok(Array.isArray(cmds) && cmds[0].element?.type === 'bpmn.MessageFlow', `${from} -> ${to}`);
    const after = apply(fix, cmds);
    assert.deepEqual(validate(after).filter(p => p.level === 'error'), []);
    assert.ok(layout(after, view.id).edges.some(e => e.id === cmds[0].element.id));
  }
  // Message flows where both ends are pools (bpmn.Participant) are refused
  for (const [from, to] of [['bp-shopper', 'bp-bookshop'], ['bp-shopper', 'bp-payment-provider'], ['bp-payment-provider', 'bp-bookshop']]) {
    assert.deepEqual(bpm.edits.connect(fix, view, from, to), { error: 'A message flow between two pools is not drawn: join an activity or event of one of them' }, `${from} -> ${to}`);
  }

  const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
  const editing = read('../docs/editing.md'), conf = read('../docs/diagrams/conformance/bpmn.md'), types = read('../docs/types/bpmn.md');
  assert.match(editing, /^A message flow between two pools, both ends pools, a flow from a boundary event back to its own activity/m);
  assert.match(conf, /a message flow between two pools, both ends pools,/);
  assert.match(types, /a message flow between two pools, both ends pools,/);
});
