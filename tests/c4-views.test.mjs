// C4's dynamic and deployment views, c4.dynamic and c4.deployment (work package M2.7, notes/milestone-2.md §7.5.2, §7.5.3,
// §5.1): the two definitions, 23-c4.json's two views laid out right and down, numbered steps reordered by Alt + arrows,
// a step by connect, deployment nodes as nested boxes, instances drawn as their container, a deleted container taking its
// instances (refs), the scope rules, names, reading order, the key, describe(), the PDF's tables, the editing hooks, and a
// 30-step session saved and reopened. tests/c4-views.html draws them in a browser and edits them by pointer and keyboard.
// Imports src/ to reach the internals; lib/umlimator-all.js holds the same code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { diagramOf } from '../src/core/registry.js';
import { apply } from '../src/core/apply.js';
import { history } from '../src/core/history.js';
import { SHAPE } from '../src/draw/shapes.js';
import '../src/map/typed.js';
import { layout, check } from '../src/map/api.js';
import { mapContext } from '../src/map/context.js';
import { validate } from '../src/map/validate.js';
import { describe } from '../src/map/insight.js';
import { svgOf } from '../src/draw/svg.js';
import '../src/c4/views.js';

const C4 = JSON.parse(readFileSync(new URL('../examples/bookshop-c4.json', import.meta.url)));
const DYN = diagramOf({ diagram: 'c4.dynamic' }), DEP = diagramOf({ diagram: 'c4.deployment' }), STATIC = diagramOf({ diagram: 'c4.container' });
const V = id => C4.views.findIndex(v => v.id === id), DV = 'c4-placing-an-order', PV = 'c4-deployment';
const meets = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inside = (o, f) => o.x >= f.x && o.y >= f.y && o.x + o.w <= f.x + f.w && o.y + o.h <= f.y + f.h;
const withDir = (m, vid, direction) => { const c = structuredClone(m); c.views.find(v => v.id === vid).direction = direction; return c; };
const said = f => { const w = [], keep = console.warn; console.warn = m => w.push(String(m)); try { return [f(), w]; } finally { console.warn = keep; } };
const ours = m => validate(m).filter(p => /^c4-/.test(p.rule ?? ''));
const Rel = (id, from, to, label, technology) => ({ id, type: 'c4.Relationship', from, to, ...(label ? { label } : {}), ...(technology ? { props: { technology } } : {}) });
const names = g => g.legend.map(l => /<b>([^<]+)<\/b>/.exec(l)[1]);
// each line's drawn path's two ends, from the markup, and how far each is from its element's outline (tests/c4.test.mjs)
const ends = markup => [...markup.matchAll(/<g class="edge-g[^"]*" data-from="([^"]*)" data-to="([^"]*)" data-i="(\d+)">[\s\S]*?<path d="([^"]*)" class="edge/g)]
  .map(([, from, to, , d]) => { const v = d.match(/-?\d+(\.\d+)?/g).map(Number); return { from, to, a: v.slice(0, 2), b: v.slice(-2) }; });
function offOutline(n, [x, y]) {
  const d = { L: Math.abs(x - n.x), R: Math.abs(x - n.x - n.w), T: Math.abs(y - n.y), B: Math.abs(y - n.y - n.h) }, near = (lo, v, hi) => v >= lo - 1 && v <= hi + 1;
  let best = Infinity;
  for (const s of ['L', 'R', 'T', 'B']) { const t = s === 'L' || s === 'R' ? y : x; if (!(s === 'L' || s === 'R' ? near(n.y, y, n.y + n.h) : near(n.x, x, n.x + n.w))) continue;
    const k = SHAPE.c4.inset(n, s, t); if (k == null) continue; best = Math.min(best, Math.abs(d[s] - k)); }
  return best;
}

test('the definitions: c4.dynamic and c4.deployment, each its own; the static type\'s palette and hooks on the dynamic view, the deployment view\'s own; c4-steps added to the rules', () => {
  assert.deepEqual([DYN.name, DEP.name], ['c4.dynamic', 'c4.deployment']);
  assert.notEqual(DYN.layout, STATIC.layout); assert.notEqual(DEP.layout, DYN.layout);
  assert.deepEqual(DYN.elements, STATIC.elements); assert.deepEqual(DYN.props, STATIC.props);
  assert.deepEqual(Object.keys(DYN.edits), ['add', 'key', 'rename', 'connect', 'owner', 'moveTo']); // owner: the static views' (audit 76)
  assert.deepEqual(DEP.elements.map(e => [e.type, e.label, e.name ?? true]), [['c4.DeploymentNode', 'Deployment node', true], ['c4.ContainerInstance', 'Container instance', false], ['uml.Comment', 'Comment', true]]);
  assert.deepEqual(DEP.lines.map(e => e.type), ['c4.Relationship', 'uml.CommentLink']);
  assert.deepEqual(DEP.props['c4.DeploymentNode'].map(f => f.key), ['description', 'technology']);
  assert.deepEqual(DEP.props['c4.ContainerInstance'].map(f => f.key), ['container']);
  assert.deepEqual(Object.keys(DEP.edits), ['add', 'key', 'rename', 'connect', 'owner']); // connect: a comment link (audit 46); owner: the static views' (audit 76)
  for (const T of [DYN, DEP]) for (const k of ['layout', 'validate', 'describe', 'boxes', 'owners', 'word', 'rows', 'text']) assert.equal(typeof T[k], 'function', `${T.name} ${k}`);
  assert.deepEqual(Object.keys(DYN.rules), [...Object.keys(STATIC.rules), 'c4-steps']);
  assert.deepEqual(Object.keys(DEP.rules), [...Object.keys(STATIC.rules), 'c4-steps', 'c4-box-line']);
  assert.deepEqual(DEP.refs, { 'c4.ContainerInstance': { 'props.container': 'cascade named' } });
  assert.deepEqual(STATIC.refs, undefined, 'the static type is as M2.6 left it');
});

const pinned = (m, vid) => { const kinds = {}; check(m, vid).map(p => p.message).forEach(p => { const k = / cross$/.test(p) ? 'cross' : / lies on edge /.test(p) ? 'label on a line' : / shows$/.test(p) ? 'label cut to its step' : p; kinds[k] = (kinds[k] || 0) + 1; });
  return Object.entries(kinds).map(([k, n]) => `${n} ${k}`); };
test('23-c4.json\'s dynamic and deployment views lay out right and down: every line routed, no overlap, ends on outlines, boxes holding what they hold; the crossings and labels on lines pinned', () => {
  const want = { [`${DV} right`]: ['2 cross'], [`${DV} down`]: ['3 cross', '1 label on a line', '2 label cut to its step'], [`${PV} right`]: ['1 cross'], [`${PV} down`]: ['1 cross'] }, got = {};
  for (const vid of [DV, PV]) for (const direction of ['right', 'down']) {
    const m = withDir(C4, vid, direction), [g, warned] = said(() => layout(m, vid)), tag = `${vid} ${direction}`;
    assert.deepEqual(warned, [], `${tag}: drawn, every line routed`);
    for (const p of g.nodes) for (const q of g.nodes) assert.ok(p === q || !meets(p, q), `${tag}: ${p.id} and ${q.id} overlap`);
    for (const f of g.families || []) for (const id of f.nodeIds) assert.ok(inside(g.byId[id], f), `${tag}: ${id} inside ${f.id}`);
    const { markup } = mapContext(m).buildView(vid), off = ends(markup).flatMap(({ from, to, a, b }) => [[from, a], [to, b]].map(([id, p]) => [id, offOutline(g.byId[id], p)]).filter(([, d]) => d > 1));
    assert.deepEqual(off, [], `${tag}: ends on outlines`);
    got[tag] = pinned(m, vid);
  }
  console.log(`# M2.7 23-c4.json check(): ${JSON.stringify(got)}`);
  assert.deepEqual(got, want, 'no overlap, overflow or line through a node; the crossings and labels on lines pinned (repair and reroute off, §11)');
});

test('audit 23: check() names a dynamic view\'s step whose label had no room and is cut to its number, as on a map (laid out down: steps 1 and 8)', () => {
  const m = withDir(C4, DV, 'down'), g = layout(m, DV), cut = g.edges.filter(e => e.lbl && e.lbl.short);
  assert.deepEqual(cut.map(e => [e.step, e.lbl.text]), [[1, '1'], [8, '8']]);
  assert.deepEqual(check(m, DV).map(p => p.message).filter(s => / shows$/.test(s)),
    cut.map(e => `view ${DV}: label "${e.label}" has no room on edge ${e.s.label}→${e.t.label}: only its step ${e.step} shows`));
  assert.deepEqual(check(withDir(C4, DV, 'right'), DV).map(p => p.message).filter(s => / shows$/.test(s)), [], 'right: every label whole');
});

test('the dynamic view (§7.5.2): each step numbered by its place, "k · description [technology]" (the layout\'s step), over the elements it shows; no line implied; people first', () => {
  const g = layout(C4, DV);
  assert.equal(g.nodes.length, 9); assert.equal((g.families || []).length, 0, 'its subject is not listed: no boundary');
  assert.deepEqual(g.edges.map(e => [e.id, e.step, e.label]), C4.views[V(DV)].edges.map((id, k) => [id, k + 1, `${C4.edges.find(e => e.id === id).label} [${C4.edges.find(e => e.id === id).props.technology}]`]));
  assert.deepEqual(g.edges.map(e => e.lbl.text.split(' · ')[0]), g.edges.map(e => String(e.step)), 'each label drawn with its number before it');
  assert.match(svgOf(g), />1 · Fills a basket and checks out in \[HTTPS\]</);
  assert.ok(!g.edges.some(e => e.implied), 'only steps are drawn');
  assert.equal(g.byId['c4-shopper'].sh, 'person'); assert.equal(g.byId['c4-payments'].ext, true);
  assert.ok(g.byId['c4-shopper'].col < g.byId['c4-mail'].col, 'a step into a person ranked as from them (M2.6\'s rankFlip)');
  // a step whose end is not shown is not drawn; a step listed twice is drawn once; the numbers are those drawn, 1, 2, 3 (S13)
  const m = structuredClone(C4); m.views[V(DV)].nodeIds = m.views[V(DV)].nodeIds.filter(id => id !== 'c4-payments'); m.views[V(DV)].edges.push('c4-api-db');
  assert.deepEqual(layout(m, DV).edges.map(e => e.step), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  // listing its subject draws the boundary; a step to the boundary is not drawn
  const b = structuredClone(C4); b.views[V(DV)].nodeIds.unshift('c4-bookshop'); b.views[V(DV)].edges.unshift('c4-shopper-bookshop');
  const h = layout(b, DV);
  assert.deepEqual(h.families.map(f => f.title), ['Bookshop [Software System]']);
  assert.equal(h.edges.length, 10); assert.equal(h.edges[0].step, 1);
  // a view with no steps draws no line
  const none = structuredClone(C4); delete none.views[V(DV)].edges;
  assert.deepEqual(layout(none, DV).edges, []);
});

test('the deployment view (§7.5.3): deployment nodes nest as solid boxes titled "<name> [Deployment Node: technology]"; an instance drawn as its container; a node holding nothing shown as the map\'s node shape', () => {
  const g = layout(C4, PV), f = new Map(g.families.map(x => [x.id, x]));
  assert.deepEqual(g.families.map(x => [x.id, x.title, x.parent ?? null, x.shape]), [
    ['c4-device', 'User\'s device [Deployment Node: Laptop, tablet or phone]', null, 'c4-node'], ['c4-browser', 'Web browser [Deployment Node: Chrome, Firefox, Safari or Edge]', 'c4-device', 'c4-node'],
    ['c4-web-host', 'Web server [Deployment Node: Ubuntu 24.04 LTS]', null, 'c4-node'], ['c4-docker', 'Docker Compose [Deployment Node: Docker Engine 27]', 'c4-web-host', 'c4-node'],
    ['c4-db-host', 'Database server [Deployment Node: Ubuntu 24.04 LTS]', null, 'c4-node'], ['c4-postgres', 'PostgreSQL [Deployment Node: PostgreSQL 16]', 'c4-db-host', 'c4-node']]);
  assert.ok(inside(f.get('c4-browser'), f.get('c4-device')) && inside(f.get('c4-postgres'), f.get('c4-db-host')));
  const api = g.byId['c4-api-1'];
  assert.deepEqual([api.label, api.tag, api.desc, api.sh, api.shape], ['Shop API', '[Container: Python, FastAPI]', 'Catalogue, basket, checkout and accounts as a JSON API.', 'box', 'c4']);
  assert.equal(api.aria, 'Instance of container Shop API, Python, FastAPI: Catalogue, basket, checkout and accounts as a JSON API.');
  const s = svgOf(g);
  assert.match(s, /<rect class="family-box"[^>]*rx="6" fill="none" stroke="var\(--um-muted\)" stroke-width="1.4"\/><text class="family-title"[^>]*>Docker Compose<\/text><text class="family-title"[^>]*>\[Deployment Node: Docker Engine 27\]</);
  assert.ok(!/family-title[^>]*>[^<]*…</.test(s), 'every box as wide as its title: none cut');
  assert.ok(!/family-box[^>]*stroke-dasharray/.test(s), 'solid: a dashed box is a boundary');
  // the container's shape and external tone carry over; a node holding nothing shown is the map's node
  const m = structuredClone(C4); m.nodes.find(n => n.id === 'c4-db').props.shape = 'cylinder'; m.nodes.find(n => n.id === 'c4-db').props.external = true;
  m.views[V(PV)].nodeIds = m.views[V(PV)].nodeIds.filter(id => id !== 'c4-storefront-1');
  const h = layout(m, PV);
  assert.deepEqual([h.byId['c4-db-1'].sh, h.byId['c4-db-1'].ext, h.byId['c4-db-1'].kind], ['cylinder', true, 'external']);
  assert.deepEqual([h.byId['c4-browser'].sh, h.byId['c4-browser'].tag, h.byId['c4-browser'].aria], ['node', '[Deployment Node: Chrome, Firefox, Safari or Edge]', 'Deployment node Web browser, Chrome, Firefox, Safari or Edge']);
  assert.ok(!h.families.some(x => x.id === 'c4-browser'), 'holding nothing shown: a node, not a box');
  // relationships are the model's: none derived from the containers'; one whose instance is not shown is lifted to its node (§5.2)
  assert.deepEqual(g.edges.map(e => e.id), ['c4-storefront-1-api-1', 'c4-api-1-db-1', 'c4-api-1-queue-1', 'c4-worker-1-queue-1', 'c4-worker-1-db-1']);
  const lift = structuredClone(C4); lift.views[V(PV)].nodeIds = lift.views[V(PV)].nodeIds.filter(id => id !== 'c4-db-1' && id !== 'c4-queue-1');
  assert.deepEqual(layout(lift, PV).edges.filter(e => e.implied).map(e => [e.id, e.label]), [['c4-api-1->c4-postgres', 'Reads from and writes to [+1]'], ['c4-worker-1->c4-postgres', 'Claims paid orders from [+1]']]);
});

test('the layout is not edited after layoutTyped: each view drawn twice from one memo gives the same markup', () => {
  for (const vid of [DV, PV]) {
    const memos = {}, unid = s => s.replace(/\bg\d+-/g, 'g-'), first = mapContext(C4, { memos }).buildView(vid), pts = JSON.stringify(memos[vid].g.edges.map(e => e.pts));
    assert.equal(unid(mapContext(C4, { memos }).buildView(vid).markup), unid(first.markup), vid);
    assert.equal(memos[vid].runs, 1, vid); assert.equal(JSON.stringify(memos[vid].g.edges.map(e => e.pts)), pts, vid);
  }
});

// ---- steps reordered by key (§7.5.2), a step by connect
test('steps reordered: Alt + Down, Up, Right and Left on a selected step move it one place (move { id, view, index }), the numbers follow, undone byte-identical; a card or a step at an end: the canvas\'s own or nothing', () => {
  const v = C4.views[V(DV)], mv = (id, by) => DYN.edits.moveTo(C4, v, id, { by });
  assert.deepEqual(mv('c4-api-db', [0, 1]), [{ op: 'move', id: 'c4-api-db', view: DV, index: 4 }]);
  assert.deepEqual(mv('c4-api-db', [0, -1]), [{ op: 'move', id: 'c4-api-db', view: DV, index: 2 }]);
  assert.deepEqual(mv('c4-api-db', [1, 0]), mv('c4-api-db', [0, 1])); assert.deepEqual(mv('c4-api-db', [-1, 0]), mv('c4-api-db', [0, -1]));
  assert.deepEqual(mv('c4-shopper-storefront', [0, -1]), []); assert.deepEqual(mv('c4-worker-db', [0, 1]), []);
  assert.equal(mv('c4-api', [0, 1]), null, 'a card: its pin, as before');
  assert.equal(DYN.edits.moveTo(C4, v, 'c4-api-db', null), null, 'a line dropped where there is no slot');
  assert.deepEqual(DYN.edits.moveTo(C4, v, 'c4-api-db', { index: 0 }), [{ op: 'move', id: 'c4-api-db', view: DV, index: 0 }]);
  const h = history(C4), was = JSON.stringify(h.model);
  h.push(apply(h.model, mv('c4-api-db', [0, 1])));
  assert.deepEqual(h.model.views[V(DV)].edges.slice(2, 6), ['c4-api-payments', 'c4-api-queue', 'c4-api-db', 'c4-worker-queue']);
  const num = id => layout(h.model, DV).edges.find(e => e.id === id).step;
  assert.equal(num('c4-api-db'), 5); assert.equal(num('c4-api-queue'), 4);
  assert.equal(JSON.stringify(h.undo()), was);
  // a comment link between steps does not count as a place
  const n = structuredClone(C4); n.nodes.push({ id: 'note', type: 'uml.Comment', label: 'Paid first' }); n.edges.push({ id: 'nl', type: 'uml.CommentLink', from: 'note', to: 'c4-api' });
  n.views[V(DV)].nodeIds.push('note'); n.views[V(DV)].edges.splice(3, 0, 'nl');
  assert.deepEqual(DYN.edits.moveTo(n, n.views[V(DV)], 'c4-api-payments', { by: [0, 1] }), [{ op: 'move', id: 'c4-api-payments', view: DV, index: 4 }]);
  assert.deepEqual(apply(n, DYN.edits.moveTo(n, n.views[V(DV)], 'c4-api-payments', { by: [0, 1] })).views[V(DV)].edges.slice(2, 6), ['nl', 'c4-api-db', 'c4-api-payments', 'c4-api-queue']);
  assert.deepEqual(layout(n, DV).edges.filter(e => e.type === 'uml.CommentLink').map(e => [e.id, e.label]), [['nl', undefined]]);
  // numbers are derived among the steps drawn (S13): a step listed twice or not drawn takes no number and no place
  const g = structuredClone(C4); g.views[V(DV)].edges = ['c4-shopper-storefront', 'c4-storefront-api', 'c4-shopper-storefront', 'c4-worker-mail', 'c4-api-db'];
  g.views[V(DV)].nodeIds = g.views[V(DV)].nodeIds.filter(id => id !== 'c4-mail');
  assert.deepEqual(layout(g, DV).edges.map(e => [e.id, e.step]), [['c4-shopper-storefront', 1], ['c4-storefront-api', 2], ['c4-api-db', 3]]);
  assert.equal(DYN.text(g, g.views[V(DV)], 'c4-api-db'), '3 · Reads and writes books, baskets and orders in [SQL]');
  assert.deepEqual(DYN.edits.moveTo(g, g.views[V(DV)], 'c4-api-db', { by: [0, -1] }), [{ op: 'move', id: 'c4-api-db', view: DV, index: 1 }]);
  assert.equal(DYN.edits.moveTo(g, g.views[V(DV)], 'c4-worker-mail', { by: [0, -1] }), null, 'not drawn: no step to move');
});

test('connect on a dynamic view: a relationship the model has between the two, not yet a step, is added as the last step; else the canvas\'s add (a new relationship, listed last); a comment link the canvas\'s', () => {
  const v = C4.views[V(DV)], line = { type: 'c4.Relationship', label: 'Relationship' };
  assert.deepEqual(DYN.edits.connect(C4, v, 'c4-shopper', 'c4-storefront', null, line), null, 'a step already: a new relationship');
  const m = structuredClone(C4); m.views[V(DV)].edges = m.views[V(DV)].edges.filter(id => id !== 'c4-api-db');
  const r = DYN.edits.connect(m, m.views[V(DV)], 'c4-api', 'c4-db', null, line);
  assert.deepEqual(r, [{ op: 'set', view: DV, path: 'edges', value: [...m.views[V(DV)].edges, 'c4-api-db'] }]);
  assert.deepEqual([layout(apply(m, r), DV).edges.at(-1).step, layout(apply(m, r), DV).edges.at(-1).label], [10, 'Reads and writes books, baskets and orders in [SQL]']);
  assert.deepEqual(DYN.edits.connect(m, m.views[V(DV)], 'c4-api', 'c4-db', null, { type: 'uml.CommentLink' }), { error: 'A comment link runs from a comment' }); // no comment at either end (audit 46)
  assert.equal(DYN.edits.connect(m, m.views[V(DV)], 'c4-db', 'c4-api', null, line), null, 'no relationship that way');
  // the canvas's add on a view that lists its lines lists the new one last: a new step
  const added = apply(C4, [{ op: 'add', element: Rel('new', 'c4-mail', 'c4-courier', 'Tells'), view: DV }]);
  assert.deepEqual([layout(added, DV).edges.at(-1).step, layout(added, DV).edges.at(-1).label], [11, 'Tells']);
  // audit 8: a view that lists no steps yet: the new relationship is listed too, so it is step 1, drawn
  const s = structuredClone(C4), sv = s.views[V(DV)]; delete sv.edges; s.edges = s.edges.filter(e => !(e.from === 'c4-api' && e.to === 'c4-db'));
  const first = apply(s, DYN.edits.connect(s, sv, 'c4-api', 'c4-db', null, line));
  assert.deepEqual(layout(first, DV).edges.map(e => [e.from, e.to, e.step]), [['c4-api', 'c4-db', 1]]);
  // audit 10: a comment link on such a view is listed too, so it is drawn and described
  const n = structuredClone(s); n.nodes.push({ id: 'note', type: 'uml.Comment', label: 'Retries on 503' }); n.views[V(DV)].nodeIds.push('note');
  const linked = apply(n, DYN.edits.connect(n, n.views[V(DV)], 'note', 'c4-api', null, { type: 'uml.CommentLink' }));
  assert.deepEqual(linked.views[V(DV)].edges, ['link1']);
  assert.deepEqual(layout(linked, DV).edges.map(e => e.id), ['link1']); assert.match(describe(linked, DV), /Retries on 503/);
});

test('F2 on a step (rename): its drawn text, number and technology, read back as its description; text typed without them is the description; a relationship that is no step, the canvas\'s', () => {
  const v = C4.views[V(DV)], r = (id, t) => DYN.edits.rename(C4, v, id, t);
  assert.deepEqual(r('c4-api-payments', 'Charges cards with [HTTPS]'), [], 'unchanged: nothing');
  assert.deepEqual(r('c4-api-payments', '3 · Charges cards with [HTTPS]'), [], 'its number typed before it: nothing');
  assert.deepEqual(r('c4-api-payments', '3. Charges the card with [HTTPS]'), [{ op: 'set', id: 'c4-api-payments', path: 'label', value: 'Charges the card with' }]);
  assert.deepEqual(r('c4-api-payments', 'Bills'), [{ op: 'set', id: 'c4-api-payments', path: 'label', value: 'Bills' }]);
  assert.deepEqual(r('c4-api-payments', 'Bills [SOAP]'), [{ op: 'set', id: 'c4-api-payments', path: 'label', value: 'Bills [SOAP]' }], 'another technology is text');
  assert.deepEqual(r('c4-api-payments', '3.'), [{ op: 'set', id: 'c4-api-payments', path: 'label', value: undefined }]);
  assert.equal(r('c4-bookshop-mail', 'x'), null); assert.equal(r('c4-api', 'x'), null);
});

test('deleting a container deletes its instances (refs: props.container, cascade), with their relationships, from every view; hiding it from a view does not', () => {
  const m = apply(C4, [{ op: 'delete', id: 'c4-worker' }]);
  assert.ok(!m.nodes.some(n => n.id === 'c4-worker' || n.id === 'c4-worker-1'));
  assert.ok(!m.edges.some(e => [e.from, e.to].includes('c4-worker-1')));
  assert.ok(!m.views[V(PV)].nodeIds.includes('c4-worker-1'));
  assert.deepEqual(validate(m).filter(p => p.level === 'error'), []);
  assert.deepEqual(layout(m, PV).edges.map(e => e.id), ['c4-storefront-1-api-1', 'c4-api-1-db-1', 'c4-api-1-queue-1']);
  // the instance's own node kept, and one deleted in the same transaction passed over
  assert.ok(m.nodes.some(n => n.id === 'c4-docker'));
  assert.deepEqual(apply(C4, [{ op: 'delete', id: 'c4-worker-1' }, { op: 'delete', id: 'c4-worker' }]).nodes.map(n => n.id), m.nodes.map(n => n.id));
  const hid = apply(C4, [{ op: 'hide', id: 'c4-worker', view: 'c4-containers' }]);
  assert.ok(hid.nodes.some(n => n.id === 'c4-worker-1'));
});

// ---- §5.1: the views' rules, each with a passing and a failing case
const BREAKS = {
  'c4-steps': [m => { m.views[V(DV)].edges.push('c4-nowhere'); return ['c4-nowhere']; }, 'error'],
  'c4-level': [m => { m.views[V(PV)].nodeIds.push('c4-api'); return ['c4-api']; }, 'error'],
  'c4-subject': [m => { m.views[V(PV)].subject = 'c4-api'; return ['c4-api']; }, 'error'],
  'c4-label': [m => { delete m.edges.find(e => e.id === 'c4-api-1-db-1').label; return ['c4-api-1-db-1', 'c4-api-1', 'c4-db-1']; }, 'warning'],
  'c4-title': [m => { delete m.views[V(PV)].title; return []; }, 'warning'],
  'c4-box-line': [m => { m.edges.push(Rel('sd', 'c4-storefront-1', 'c4-docker', 'Calls')); return ['sd', 'c4-docker']; }, 'warning'],
};
test('validators: 23-c4.json breaks no rule in its two views; each rule fails on a model that breaks it, naming its rule and its elements, at its level', () => {
  assert.deepEqual(ours(C4), []);
  for (const [rule, [broke, level]] of Object.entries(BREAKS)) {
    const m = structuredClone(C4), ids = broke(m), got = ours(m);
    assert.deepEqual(got.map(p => p.rule), [rule], `${rule}: ${JSON.stringify(got)}`);
    assert.match(got[0].message, new RegExp('^' + rule + ': ')); assert.equal(got[0].level, level, rule); assert.deepEqual([...got[0].ids].sort(), [...ids].sort(), rule);
  }
  const msg = (f, m = structuredClone(C4)) => { f(m); return ours(m).map(p => `${p.level} ${p.path} ${p.message}`); }, d = `views[${V(DV)}]`, p = `views[${V(PV)}]`;
  // c4-steps: written in the view, twice, not shown
  assert.deepEqual(msg(m => m.views[V(DV)].edges.push(Rel('inl', 'c4-api', 'c4-db', 'Writes'))), [`error ${d}.edges[10] c4-steps: step inl is written in the view: a step names a relationship of the model`]);
  assert.deepEqual(msg(m => m.views[V(DV)].edges.push('c4-api-db')), [`error ${d}.edges[10] c4-steps: c4-api-db is a step twice: each relationship is one step`]);
  assert.deepEqual(msg(m => { m.views[V(DV)].nodeIds = m.views[V(DV)].nodeIds.filter(id => id !== 'c4-mail'); }), [
    `warning ${d}.edges[7] c4-steps: c4-worker-mail, from "Order worker" to "Email service", is not drawn: the view does not show "Email service"`,
    `warning ${d}.edges[8] c4-steps: c4-mail-shopper, from "Email service" to "Shopper", is not drawn: the view does not show "Email service"`]);
  // c4-level at the subject's level: a software system's as a container view, a container's as a component view, none as a landscape
  assert.deepEqual(msg(m => m.views[V(DV)].nodeIds.push('c4-catalogue')).slice(0, 2), [`error ${d}.nodeIds[9] c4-level: "Catalogue", a component, is not drawn in a dynamic view of "Bookshop"`,
    `warning ${d}.edges[1] c4-steps: c4-storefront-api, from "Storefront" to "Shop API", is not drawn: the view draws "Shop API" as a boundary`]);
  assert.deepEqual(msg(m => { m.views[V(DV)].subject = 'c4-api'; m.views[V(DV)].nodeIds.push('c4-catalogue'); }).filter(x => / c4-(level|subject): /.test(x)), [], 'a container\'s components at its level');
  assert.deepEqual(msg(m => { delete m.views[V(DV)].subject; }), ['c4-storefront', 'c4-api', 'c4-db', 'c4-queue', 'c4-worker'].map(id => `error ${d}.nodeIds[${C4.views[V(DV)].nodeIds.indexOf(id)}] c4-level: "${C4.nodes.find(n => n.id === id).label}", a container, is not drawn in a dynamic view`));
  assert.deepEqual(msg(m => { m.views[V(DV)].subject = 'c4-shopper'; }), [`error ${d}.subject c4-subject: its subject "Shopper" is a person: a dynamic view zooms into a software system, a container or nothing`, ...msg(m => { delete m.views[V(DV)].subject; })]);
  // the deployment view: a static element; an instance of another system's container when it has a subject; a subject that is no software system
  assert.deepEqual(msg(m => m.views[V(PV)].nodeIds.push('c4-shopper')), [`error ${p}.nodeIds[11] c4-level: "Shopper", a person, is not drawn in a deployment view`]);
  assert.deepEqual(msg(m => { m.views[V(PV)].subject = 'c4-bookshop'; }), []);
  assert.deepEqual(msg(m => { m.nodes.push({ id: 'pc', type: 'c4.Container', label: 'Gateway', parent: 'c4-payments', props: { description: 'Card API.', technology: 'Go' } }, { id: 'pc-1', type: 'c4.ContainerInstance', label: 'Gateway', parent: 'c4-docker', props: { container: 'pc' } });
    m.views[V(PV)].subject = 'c4-bookshop'; m.views[V(PV)].nodeIds.push('pc-1'); }), [`error ${p}.nodeIds[11] c4-level: "Gateway", an instance of "Gateway", is not drawn in a deployment view of "Bookshop": "Gateway" is not one of its containers`]);
  assert.deepEqual(msg(m => { m.views[V(PV)].subject = 'c4-api'; }), [`error ${p}.subject c4-subject: its subject "Shop API" is a container: a deployment view is of a software system or of all`]);
  // the model's rules hold in these views too, said once
  assert.deepEqual(msg(m => { m.nodes.find(n => n.id === 'c4-db-1').props.container = 'c4-catalogue'; }).map(x => x.split(' c4-')[1].split(':')[0]), ['instance']);
  // c4-steps: a step written in the view that is no relationship; a view listing no step
  assert.deepEqual(msg(m => m.views[V(DV)].edges.push({})), [`error ${d}.edges[10] c4-steps: step null is written in the view and is no relationship: a step names a relationship of the model`]);
  assert.deepEqual(msg(m => { delete m.views[V(DV)].edges; }), [`warning ${d}.edges c4-steps: view "${DV}" lists no step: a dynamic view draws its steps alone`]);
  // c4-box-line: an instance hidden while its node still holds something shown: its relationships are not drawn, and said so;
  // with the node holding nothing shown they are lifted onto it (no warning)
  const hide = ids => m => { m.views[V(PV)].nodeIds = m.views[V(PV)].nodeIds.filter(id => !ids.includes(id)); };
  assert.deepEqual(msg(hide(['c4-db-1'])), [
    `warning edges[${C4.edges.findIndex(e => e.id === 'c4-api-1-db-1')}] c4-box-line: c4-api-1-db-1, from "Shop API" to "Database", is not drawn: the view draws "PostgreSQL" as a box, which no line ends on`,
    `warning edges[${C4.edges.findIndex(e => e.id === 'c4-worker-1-db-1')}] c4-box-line: c4-worker-1-db-1, from "Order worker" to "Database", is not drawn: the view draws "PostgreSQL" as a box, which no line ends on`]);
  assert.deepEqual(msg(hide(['c4-db-1', 'c4-queue-1'])), []);
  // audit 16: the same relationship written inline in the view is not drawn either, and said so
  assert.deepEqual(msg(m => { hide(['c4-db-1'])(m); const k = m.edges.findIndex(e => e.id === 'c4-api-1-db-1'); m.views[V(PV)].edges = [...(m.views[V(PV)].edges || []), ...m.edges.splice(k, 1)]; })
    .filter(x => x.includes('c4-api-1-db-1')), [`warning ${p}.edges[${(C4.views[V(PV)].edges || []).length}] c4-box-line: c4-api-1-db-1, from "Shop API" to "Database", is not drawn: the view draws "PostgreSQL" as a box, which no line ends on`]);
  // the dynamic view's own c4-label, c4-description and c4-technology, as on a static view
  assert.deepEqual(msg(m => { delete m.edges.find(e => e.id === 'c4-api-queue').label; }).map(x => x.split(' ').slice(0, 3).join(' ')), ['warning edges[11].label c4-label:']);
});

// ---- names, the key, describe(), the PDF
// the Accessibility section of the conformance page, and the docs page built from it, quotes names as the code draws them,
// ", opens Shop API: components" included; a name the docs cut short with "…" is checked up to the cut (audit 59)
test('the docs\' Accessibility section quotes each name as the example\'s views draw it (audit 59)', () => {
  const drawn = C4.views.flatMap(v => { const g = layout(C4, v.id); return [...g.nodes, ...g.edges].map(x => x.aria).concat([...svgOf(g).matchAll(/aria-label="([^"]*)"/g)].map(x => x[1].replace(/&amp;/g, '&'))); });
  for (const f of ['../docs/diagrams/conformance/c4.md', '../docs/types/c4.md']) {
    const sec = readFileSync(new URL(f, import.meta.url), 'utf8').split(/^#{2,3} Accessibility$/m)[1].split(/^#{2,3} /m)[0].replace(/\s+/g, ' ');
    const quoted = [...sec.matchAll(/"([^"]+)"/g)].map(x => x[1]);
    assert.ok(quoted.length >= 3, f);
    for (const q of quoted) assert.ok(q.endsWith('…') ? drawn.some(d => d.startsWith(q.slice(0, -1))) : drawn.includes(q), `${f}: "${q}" is not a drawn name`);
  }
});

test('names, reading order and the key (A1): steps named by number; boxes then what they hold; each view\'s key', () => {
  const g = layout(C4, DV);
  assert.equal(g.edges[0].aria, 'Step 1: Relationship from Shopper to Storefront: Fills a basket and checks out in [HTTPS]');
  assert.match(svgOf(g), /<title>Step 10: Relationship from Order worker to Database: Marks orders as fulfilled in \[SQL\]<\/title>/);
  assert.deepEqual(names(g), ['Person', 'Container', 'External software system', 'Relationship']);
  const h = layout(C4, PV);
  assert.deepEqual(h.order.slice(0, 6), ['c4-device', 'c4-browser', 'c4-storefront-1', 'c4-web-host', 'c4-docker', 'c4-api-1']);
  assert.equal(h.order.length, 11 + 5);
  assert.equal(h.families.find(f => f.id === 'c4-docker').aria, 'Deployment node Docker Compose, Docker Engine 27, a box holding 2 container instances');
  assert.match(svgOf(h),  /class="family" data-family="c4-docker" data-parent="c4-web-host" role="img" aria-label="Deployment node Docker Compose, Docker Engine 27, a box holding 2 container instances"/);
  assert.deepEqual(names(h), ['Deployment node', 'Container instance', 'Relationship']);
  const m = structuredClone(C4); m.nodes.find(n => n.id === 'c4-db').props.shape = 'cylinder';
  assert.deepEqual(names(layout(m, PV)), ['Deployment node', 'Container instance', 'Container instance, cylinder', 'Relationship']);
});

test('describe(): each view in sentences, what it holds in reading order, then each step or relationship', () => {
  const d = describe(C4, DV).split('\n');
  assert.equal(d[0], 'Placing an order: a C4 dynamic diagram of 9 elements and 10 steps.');
  assert.equal(d[1], 'Person Shopper: Browses the catalogue, buys books and tracks orders.');
  assert.equal(d[10], 'Step 1: Relationship from Shopper to Storefront: Fills a basket and checks out in [HTTPS].');
  assert.equal(d.length, 1 + 9 + 10);
  // audit 4: a comment link the dynamic view draws is named too, after the steps
  const n = structuredClone(C4), nv = n.views[V(DV)]; n.nodes.push({ id: 'note1', type: 'uml.Comment', label: 'Card details stay out' });
  n.edges.push({ id: 'cl1', type: 'uml.CommentLink', from: 'note1', to: 'c4-api' }); nv.nodeIds.push('note1'); nv.edges.push('cl1');
  assert.match(describe(n, DV), /\nComment link from [^\n]*Shop API[^\n]*\.$/);
  const e = describe(C4, PV).split('\n');
  assert.equal(e[0], 'Bookshop: production deployment: a C4 deployment diagram of 11 elements and 5 relationships.');
  assert.deepEqual(e.slice(1, 4), ['Deployment node User\'s device, Laptop, tablet or phone, a box holding 1 deployment node.', 'Deployment node Web browser, Chrome, Firefox, Safari or Edge, a box holding 1 container instance.',
    'Instance of container Storefront, TypeScript, React: The shop in the browser: catalogue, basket and checkout, and the admin pages for staff.']);
  assert.equal(e.length, 1 + 11 + 5);
  assert.throws(() => DEP.describe(C4, 'nowhere'), /no view "nowhere"/);
});

test('the PDF\'s tables (§9): a step\'s number before its text; a deployment node\'s technology and description; an instance\'s container, its technology and description', () => {
  const dv = C4.views[V(DV)], pv = C4.views[V(PV)];
  assert.equal(DYN.text(C4, dv, 'c4-api-payments'), '3 · Charges cards with [HTTPS]');
  assert.equal(DYN.text(C4, dv, 'c4-bookshop-mail'), 'Sends order confirmations with [HTTPS]', 'not a step: its text alone');
  assert.equal(DEP.text(C4, pv, 'c4-api-1-db-1'), 'Reads from and writes to [SQL, port 5432, private network]');
  assert.deepEqual(['c4-device', 'c4-api-1', 'c4-api'].map(id => DEP.word(C4, id)), ['Deployment node', 'Container instance', 'Container']);
  assert.deepEqual(DEP.rows(C4, pv, 'c4-web-host'), ['Ubuntu 24.04 LTS', 'The web tier\'s server.']);
  assert.deepEqual(DEP.rows(C4, pv, 'c4-api-1'), ['Instance of Shop API', 'Python, FastAPI', 'Catalogue, basket, checkout and accounts as a JSON API.']);
  assert.deepEqual(DEP.rows(C4, pv, 'c4-api'), STATIC.rows(C4, pv, 'c4-api')); assert.equal(DEP.rows(C4, pv, 'nowhere'), null);
});

// ---- editing (§7.5): the deployment view's hooks
test('the deployment view\'s hooks: the palette\'s instance picks its container and goes into the first node holding no other; T on an instance picks its container; the Owner field offers deployment nodes', () => {
  const v = C4.views[V(PV)], r = DEP.edits.add(C4, v, { type: 'c4.ContainerInstance' }, '');
  assert.deepEqual(r.pick, ['Storefront', 'Shop API', 'Order worker', 'Database', 'Order queue']);
  assert.deepEqual(r.then(1), [{ op: 'add', element: { id: 'c4-api-instance', type: 'c4.ContainerInstance', label: 'Shop API', parent: 'c4-browser', props: { container: 'c4-api' } }, view: PV }]);
  const m = apply(C4, r.then(1));
  assert.deepEqual(ours(m), []); assert.ok(layout(m, PV).families.find(f => f.id === 'c4-browser').nodeIds.includes('c4-api-instance'));
  assert.equal(DEP.edits.add(m, v, { type: 'c4.ContainerInstance' }, 'API 2').then(1)[0].element.id, 'c4-api-instance-2');
  assert.equal(DEP.edits.add(m, v, { type: 'c4.ContainerInstance' }, 'API 2').then(1)[0].element.label, 'API 2');
  assert.equal(DEP.edits.add(C4, v, { type: 'c4.DeploymentNode' }, 'Cache host'), null, 'a deployment node: the canvas\'s add');
  assert.deepEqual(DEP.edits.add(C4, { ...v, nodeIds: [] }, { type: 'c4.ContainerInstance' }, ''), { error: 'Add a deployment node first: an instance runs on one' });
  // audit 10: on a view of a software system, only its containers (c4-level rejects any other's instance)
  const crm = structuredClone(C4); crm.nodes.push({ id: 'crm', type: 'c4.SoftwareSystem', label: 'CRM' }, { id: 'crm-db', type: 'c4.Container', label: 'CRM database', parent: 'crm' });
  assert.ok(DEP.edits.add(crm, v, { type: 'c4.ContainerInstance' }, '').pick.includes('CRM database'), 'no subject: every container');
  const sv = { ...v, subject: 'c4-bookshop' };
  assert.deepEqual(DEP.edits.add(crm, sv, { type: 'c4.ContainerInstance' }, '').pick, r.pick); assert.deepEqual(DEP.edits.key(crm, sv, ['c4-db-1'], 'T').pick, r.pick);
  assert.deepEqual(DEP.edits.add(crm, { ...v, subject: 'crm', nodeIds: v.nodeIds }, { type: 'c4.ContainerInstance' }, '').pick, ['CRM database']);
  assert.deepEqual(DEP.edits.add(crm, { ...v, subject: 'c4-mail' }, { type: 'c4.ContainerInstance' }, ''), { error: 'The view\'s system has no container to deploy' });
  const t = DEP.edits.key(C4, v, ['c4-db-1'], 'T');
  assert.deepEqual(t.pick, r.pick);
  // its label follows, the new container's name; a stale one too (audit 13: it shows nowhere on the view)
  assert.deepEqual(t.then(4), [{ op: 'set', id: 'c4-db-1', path: 'props.container', value: 'c4-queue' }, { op: 'set', id: 'c4-db-1', path: 'label', value: 'Order queue' }]); assert.deepEqual(t.then(3), []);
  const own = apply(C4, [{ op: 'set', id: 'c4-db-1', path: 'label', value: 'Replica' }]);
  assert.deepEqual(DEP.edits.key(own, v, ['c4-db-1'], 'T').then(4), [{ op: 'set', id: 'c4-db-1', path: 'props.container', value: 'c4-queue' }, { op: 'set', id: 'c4-db-1', path: 'label', value: 'Order queue' }]);
  // audit 13, 14: a container renamed, by F2 on any view (the canvas's set label) or by the Name field, takes the label of each
  // instance named as it was (apply(), by refs: named); one named otherwise keeps its own; the problems name an instance as drawn
  assert.equal(STATIC.edits.rename(C4, C4.views[V('c4-containers')], 'c4-api', 'Catalogue API'), null);
  assert.equal(DYN.edits.rename(C4, C4.views[V('c4-placing-an-order')], 'c4-api', 'Catalogue API'), null);
  const named = apply(apply(C4, { op: 'set', id: 'c4-db-1', path: 'label', value: 'Replica' }), [{ op: 'set', id: 'c4-api', path: 'label', value: 'Catalogue API' }, { op: 'set', id: 'c4-db', path: 'label', value: 'Store' }]);
  assert.deepEqual(['c4-api-1', 'c4-db-1'].map(id => named.nodes.find(n => n.id === id).label), ['Catalogue API', 'Replica']);
  const ren = apply(C4, [{ op: 'set', id: 'c4-api', path: 'label', value: 'Catalogue API' }, { op: 'delete', id: 'c4-storefront-1-api-1' }, { op: 'add', element: { id: 'sa', type: 'c4.Relationship', from: 'c4-storefront-1', to: 'c4-api-1' } }]);
  assert.ok(DEP.validate(ren, ren.views[V(PV)]).some(p => p.message === 'c4-label: sa, from "Storefront" to "Catalogue API", has no description'));
  // an instance is named as drawn, its container's name, on its lines and in describe() too (audit 12); F2 on it is refused
  const sf = C4.nodes.find(n => n.type === 'c4.ContainerInstance' && C4.edges.some(e => e.from === n.id)), sv2 = apply(C4, [{ op: 'set', id: sf.id, path: 'props.container', value: 'c4-api' }, { op: 'set', id: sf.id, path: 'label', value: 'Replica' }]);
  const lines = layout(sv2, PV).edges.filter(e => e.from === sf.id).map(e => e.aria);
  assert.ok(lines.length && lines.every(a => a.startsWith('Relationship from Shop API to ')), lines.join('; '));
  assert.ok(!/Replica/.test(describe(sv2, PV)));
  assert.deepEqual(DEP.edits.rename(C4, v, sf.id, 'X'), { error: 'An instance is named as its container: T picks another container' });
  assert.equal(DEP.edits.key(C4, v, ['c4-docker'], 'T'), null); assert.equal(DEP.edits.key(C4, v, ['c4-docker'], 'D'), null);
  assert.deepEqual(DEP.owners(C4, C4.nodes.find(n => n.id === 'c4-api-1')).map(o => o.id), ['c4-device', 'c4-browser', 'c4-web-host', 'c4-docker', 'c4-db-host', 'c4-postgres']);
  // a deployment node: not itself nor a node inside it
  assert.deepEqual(DEP.owners(C4, C4.nodes.find(n => n.id === 'c4-docker')).map(o => o.id), ['c4-device', 'c4-browser', 'c4-web-host', 'c4-db-host', 'c4-postgres']);
  assert.deepEqual(DEP.owners(C4, C4.nodes.find(n => n.id === 'c4-web-host')).map(o => o.id), ['c4-device', 'c4-browser', 'c4-db-host', 'c4-postgres']);
  // the instance's id is free of every id in the model, a relationship's too
  const taken = structuredClone(C4); taken.edges.push(Rel('c4-api-instance', 'c4-api', 'c4-db', 'Reads'));
  const ops = DEP.edits.add(taken, taken.views[V(PV)], { type: 'c4.ContainerInstance' }, '').then(1);
  assert.equal(ops[0].element.id, 'c4-api-instance-2'); assert.ok(apply(taken, ops).nodes.some(x => x.id === 'c4-api-instance-2'));
  assert.deepEqual(DEP.owners(C4, C4.nodes.find(n => n.id === 'c4-api')), STATIC.owners(C4, C4.nodes.find(n => n.id === 'c4-api')));
  // the dynamic view: add at its subject's level (a container owned by the software system; a component, as on a container view, refused: audit 23)
  const dv = C4.views[V(DV)], add = DYN.edits.add(C4, dv, { type: 'c4.Container' }, 'Search');
  assert.deepEqual(add, [{ op: 'add', element: { id: 'container1', type: 'c4.Container', label: 'Search', parent: 'c4-bookshop' }, view: DV }]);
  assert.deepEqual(ours(apply(C4, add)).filter(p => p.level === 'error'), []);
  assert.match(DYN.edits.add(C4, dv, { type: 'c4.Component' }, 'X').error, /^This view shows people, software systems and containers: /);
  assert.match(DYN.edits.add(C4, { ...dv, subject: undefined }, { type: 'c4.Container' }, 'X').error, /^This view shows people and software systems: /);
  assert.equal(DYN.edits.add(C4, { ...dv, subject: 'c4-api' }, { type: 'c4.Component' }, 'X')[0].element.parent, 'c4-api');
  // the dynamic view: D and T as on a static view
  assert.deepEqual(DYN.edits.key(C4, C4.views[V(DV)], ['c4-worker'], 'T').pick, ['Person', 'Software system', 'Container', 'Component']);
});

test('save and reopen (DoD 6): a 30-step session across both views undoes and redoes to byte-identical models, and reopening its saved JSON midway ends where the session does', () => {
  const steps = [];
  for (let i = 0; i < 5; i++) steps.push(
    [{ op: 'add', element: { id: `n${i}`, type: 'c4.DeploymentNode', label: `Host ${i}`, props: { technology: 'Linux' } }, view: PV }],
    [{ op: 'add', element: { id: `i${i}`, type: 'c4.ContainerInstance', label: 'Shop API', parent: `n${i}`, props: { container: 'c4-api' } }, view: PV }],
    [{ op: 'add', element: Rel(`r${i}`, `i${i}`, 'c4-db-1', 'Reads from', 'SQL') }],
    [{ op: 'set', id: `n${i}`, path: 'props.description', value: `Host number ${i}.` }],
    [[{ op: 'move', id: 'c4-api-db', view: DV, index: 4 }], [{ op: 'move', id: 'c4-api-db', view: DV, index: 3 }], [{ op: 'set', view: DV, path: 'edges', value: [...C4.views[V(DV)].edges.filter(id => id !== 'c4-worker-db'), 'c4-worker-db'] }]][i % 3],
    [[{ op: 'hide', id: `i${i}`, view: PV }], [{ op: 'delete', id: `n${i}` }], [{ op: 'set', id: `i${i}`, path: 'props.container', value: 'c4-worker' }]][i % 3]);
  assert.equal(steps.length, 30);
  const h = history(C4), seen = [JSON.stringify(h.model)];
  for (const s of steps) { h.push(apply(h.model, s)); seen.push(JSON.stringify(h.model)); assert.deepEqual(validate(h.model).filter(p => p.level === 'error'), [], `step ${seen.length - 1}`); }
  for (let i = 29; i >= 0; i--) assert.equal(JSON.stringify(h.undo()), seen[i], `undo to ${i}`);
  for (let i = 1; i <= 30; i++) assert.equal(JSON.stringify(h.redo()), seen[i], `redo to ${i}`);
  const reopened = steps.slice(15).reduce((m, s) => apply(m, s), JSON.parse(seen[15]));
  assert.equal(JSON.stringify(reopened), seen[30]);
  for (const vid of [DV, PV]) {
    const memos = {}, unid = s => s.replace(/\bg\d+-/g, 'g-'), draw = (m, o) => unid(mapContext(m, o).buildView(vid).markup);
    let session; for (let i = 1; i <= 30; i++) session = draw(JSON.parse(seen[i]), { memos });
    assert.ok(memos[vid].runs > 1, vid);
    assert.equal(session, draw(reopened), vid);
    assert.equal(describe(reopened, vid), describe(JSON.parse(seen[30]), vid));
  }
});

test('audit 1: a dynamic view draws an element of a type C4 has no word for; an inline step with no id is named by its place', () => {
  for (const t of ['c4.Containr', 'uml.Class', undefined]) {
    const m = { schemaVersion: 2, nodes: [{ id: 'p', type: 'c4.Person', label: 'P', props: { description: 'd' } }, { id: 'x', ...(t ? { type: t } : {}), label: 'X' }],
      edges: [Rel('r', 'p', 'x', 'uses')], views: [{ id: 'v', diagram: 'c4.dynamic', title: 'V', nodeIds: ['p', 'x'], edges: ['r'] }] };
    assert.ok(layout(m, 'v').legend.length, `drawn with ${t}`);
    assert.ok(validate(m).some(p => p.rule === 'c4-level'), 'validate says what is wrong');
  }
  const m = { schemaVersion: 2, nodes: [{ id: 'p', type: 'c4.Person', label: 'P', props: { description: 'd' } }, { id: 's', type: 'c4.SoftwareSystem', label: 'S', props: { description: 'd' } }],
    edges: [Rel('r', 'p', 's', 'uses')], views: [{ id: 'v', diagram: 'c4.dynamic', title: 'D', nodeIds: ['p', 's'], edges: ['r', { type: 'c4.Relationship', from: 'p', to: 's' }] }] };
  assert.deepEqual(validate(m).filter(p => p.rule === 'c4-steps').map(p => p.message), ['c4-steps: step at edges[1] is written in the view: a step names a relationship of the model']);
});

test('audit 3: F2 on a step keeps a description that starts with the step\'s number and a dot, as in a decimal', () => {
  const v = C4.views[V(DV)], r = t => DYN.edits.rename(C4, v, 'c4-api-payments', t);
  assert.deepEqual(r('3.5 TB export nightly'), [{ op: 'set', id: 'c4-api-payments', path: 'label', value: '3.5 TB export nightly' }]);
  assert.deepEqual(r('3. 5 TB export'), [{ op: 'set', id: 'c4-api-payments', path: 'label', value: '5 TB export' }], 'a typed number and a space: cut');
});

test('F2 on a static or deployment relationship (rename): the technology F2 shows is not put into its label; anything but a relationship, the canvas\'s', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'u', type: 'c4.Person', label: 'User' }, { id: 's', type: 'c4.SoftwareSystem', label: 'Shop' }],
    edges: [{ id: 'r', type: 'c4.Relationship', from: 'u', to: 's', label: 'Uses', props: { technology: 'JSON/HTTPS' } }],
    views: [{ id: 'v', diagram: 'c4.context', title: 'T', subject: 's', nodeIds: ['u', 's'] }] };
  const field = layout(m, 'v').edges.find(e => e.id === 'r').label; assert.equal(field, 'Uses [JSON/HTTPS]');
  for (const D of [STATIC, DEP]) {
    assert.deepEqual(D.edits.rename(m, m.views[0], 'r', field), [], 'unchanged: nothing');
    const cmds = D.edits.rename(m, m.views[0], 'r', field.replace('Uses', 'Calls')); assert.deepEqual(cmds, [{ op: 'set', id: 'r', path: 'label', value: 'Calls' }]);
    assert.equal(layout(apply(m, cmds), 'v').edges.find(e => e.id === 'r').label, 'Calls [JSON/HTTPS]');
    assert.equal(D.edits.rename(m, m.views[0], 'u', 'x'), null);
  }
});

test('an element whose type is an Object.prototype name: an unknown type, its tag "[constructor]"; validate() of a dynamic or deployment view reports, never throws', () => {
  for (const t of ['constructor', 'toString']) {
    const m = { schemaVersion: 2, nodes: [{ id: 's', type: 'c4.SoftwareSystem', label: 'S' }, { id: 'x', type: t, label: 'X' }], edges: [],
      views: [{ id: 'c', diagram: 'c4.context', subject: 's', nodeIds: ['s', 'x'] }, { id: 'd', diagram: 'c4.dynamic', subject: 'x', nodeIds: ['s', 'x'], edges: [] },
        { id: 'p', diagram: 'c4.deployment', subject: 'x', nodeIds: ['s', 'x'] }] };
    for (const v of ['c', 'd', 'p']) assert.equal(layout(m, v).byId.x.tag, `[${t}]`, v);
    const p = validate(m).map(x => x.rule); assert.ok(p.includes('c4-subject'), p);
  }
});

test('audit 7: a dynamic view\'s c4-level message keeps a subject named with $\' as written', () => {
  const d = { description: 'd', technology: 't' }, m = { schemaVersion: 2, nodes: [{ id: 'sys', type: 'c4.SoftwareSystem', label: 'Shop', props: { description: 'd' } },
    { id: 'api', type: 'c4.Container', label: "Price$'s API", parent: 'sys', props: d }, { id: 'cmp', type: 'c4.Component', label: 'Pricer', parent: 'api', props: d },
    { id: 'web', type: 'c4.Container', label: 'Web', parent: 'sys', props: d }, { id: 'other', type: 'c4.Component', label: 'Stray', parent: 'web', props: d }],
    edges: [{ id: 'r1', type: 'c4.Relationship', from: 'cmp', to: 'other', label: 'calls' }],
    views: [{ id: 'dyn', diagram: 'c4.dynamic', title: 'Dyn', subject: 'api', nodeIds: ['api', 'cmp', 'other'], edges: ['r1'] }] };
  const s = validate(m).map(p => p.message).filter(x => x.startsWith('c4-level'));
  assert.ok(s.some(x => x.endsWith('in a dynamic view of "Price$\'s API"')), s);
});

test('audit 17: a Structurizr dynamic view at container level draws its implied steps between the containers it shows', async () => {
  const { readStructurizr } = await import('../src/readers/structurizr.js');
  const { model } = readStructurizr(JSON.parse(readFileSync(new URL('import/structurizr.json', import.meta.url), 'utf8')).every);
  // steps 2, 3 and 4 are Structurizr's implied relationships (Web app -> API ...): drawn, not swapped for component-level ones
  assert.deepEqual(layout(model, 'placing-an-order').edges.map(e => [e._id, e.step]),
    [['shops', 1], ['shop.web-shop.api', 2], ['shop.api-shop.db', 3], ['shop.api-payments', 4], ['shop.api-shop.bus', 5]]);
  assert.match(describe(model, 'placing-an-order'), /^Shop: dynamic: a C4 dynamic diagram of 7 elements and 5 steps\.\nSoftware system Shop/);
  assert.match(describe(model, 'placing-an-order'), /\nStep 2: Relationship from Web app to API: Places orders through \[JSON\/HTTPS\]\./);
  // the one step that names a component-level relationship directly is still not drawn, and validate() says so
  assert.deepEqual(validate(model).filter(p => p.rule === 'c4-steps').map(p => p.ids), [['shop.web-shop.api.orders', 'shop.api.orders']]);
  // a minimal workspace: its one implied step is kept as the model's relationship and drawn
  const ws = { name: 'Shop', model: {
    people: [{ id: '1', name: 'Customer', relationships: [{ id: '10', sourceId: '1', destinationId: '3', description: 'Shops in' }] }],
    softwareSystems: [{ id: '2', name: 'Shop', containers: [
      { id: '3', name: 'Web app', relationships: [{ id: '11', sourceId: '3', destinationId: '5', description: 'Orders through' },
        { id: '12', sourceId: '3', destinationId: '4', description: 'Orders through', linkedRelationshipId: '11' }] },
      { id: '4', name: 'API', components: [{ id: '5', name: 'Orders' }] }] }] },
    views: { dynamicViews: [{ key: 'checkout', elementId: '2', elements: [{ id: '1' }, { id: '3' }, { id: '4' }], relationships: [{ id: '10', order: '1' }, { id: '12', order: '2' }] },
      // the same implied step in a component-level view of the API, which draws Orders: the relationship it is implied by
      { key: 'inside', elementId: '4', elements: [{ id: '3' }, { id: '5' }], relationships: [{ id: '12', order: '1' }] }] } };
  const r = readStructurizr(ws);
  assert.deepEqual(r.model.views.map(v => v.edges), [['customer-web-app', 'web-app-api'], ['web-app-orders']]);
  assert.deepEqual(layout(r.model, 'checkout').edges.map(e => e._id), ['customer-web-app', 'web-app-api']);
  assert.deepEqual(layout(r.model, 'inside').edges.map(e => e._id), ['web-app-orders']);
  assert.ok(!r.report.some(x => x.path === 'model' && /implied/.test(x.message)), 'the one implied relationship is read');
});

test('audit 18: the deployment view\'s describe() header counts a comment link on its own, not as a relationship', () => {
  const m = structuredClone(C4), d = m.views[V(PV)], inst = d.nodeIds.find(id => m.nodes.find(n => n.id === id).type === 'c4.ContainerInstance');
  const before = describe(C4, PV).split('\n')[0];
  m.nodes.push({ id: 'note1', type: 'uml.Comment', label: 'Prices in EUR' });
  m.edges.push({ id: 'note1-link', type: 'uml.CommentLink', from: 'note1', to: inst }); d.nodeIds.push('note1');
  const head = describe(m, PV).split('\n')[0];
  assert.equal(head, before.replace(/(\d+) elements and (\d+) relationships\./, (_, n, r) => `${+n + 1} elements and ${r} relationships, and 1 comment link.`));
});

// audit 23: a comment link is drawn dashed with no head in every C4 view; the key names it, as the ER, flowchart and data flow
// keys do, so it is never taken for the dashed implied relationship. A view with none keys none
test('the static, dynamic and deployment keys name the comment link they draw (audit 23)', () => {
  const N = [{ id: 'u', type: 'c4.Person', label: 'User', props: { description: 'd' } }, { id: 's', type: 'c4.SoftwareSystem', label: 'Shop', props: { description: 'd' } }, { id: 'n', type: 'uml.Comment', label: 'Busy at noon' },
    { id: 'dn', type: 'c4.DeploymentNode', label: 'Server' }, { id: 'c', type: 'c4.Container', parent: 's', label: 'API', props: { technology: 'Go' } }, { id: 'i', type: 'c4.ContainerInstance', parent: 'dn', props: { container: 'c' } }];
  const m = { schemaVersion: 2, nodes: N, edges: [Rel('r', 'u', 's', 'buys'), { id: 'cl', type: 'uml.CommentLink', from: 'n', to: 's' }, { id: 'cl2', type: 'uml.CommentLink', from: 'n', to: 'i' }],
    views: [{ id: 'l', diagram: 'c4.landscape', title: 'L', nodeIds: ['u', 's', 'n'] }, { id: 'd', diagram: 'c4.dynamic', title: 'D', nodeIds: ['u', 's', 'n'], edges: ['r', 'cl'] },
      { id: 'p', diagram: 'c4.deployment', title: 'P', nodeIds: ['dn', 'i', 'n'] }] };
  for (const v of ['l', 'd', 'p']) { const g = layout(m, v);
    assert.ok(g.edges.some(e => e.type === 'uml.CommentLink' && e.end.dashed), `${v}: a comment link is drawn dashed`);
    assert.ok(names(g).includes('Comment link'), `${v}: the key names it (${names(g).join(' | ')})`);
    const item = g.legend.find(l => l.includes('<b>Comment link</b>')); assert.match(item, /stroke-dasharray/); assert.doesNotMatch(item, /M17 4L26 8L17 12/, `${v}: no arrowhead`);
    const bare = structuredClone(m); bare.edges = bare.edges.filter(e => e.type !== 'uml.CommentLink'); bare.views.forEach(x => { if (x.edges) x.edges = ['r']; });
    assert.ok(!names(layout(bare, v)).includes('Comment link'), `${v}: none drawn, none keyed`); }
});

test('audit 23: N on a dynamic view refuses an element its level does not show (with no subject, a landscape\'s: a container or a component), not added owned by nothing', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 's', type: 'c4.SoftwareSystem', label: 'Shop', props: { description: 'd' } }, { id: 'c', type: 'c4.Container', label: 'API', parent: 's' }], edges: [],
    views: [{ id: 'dyn', diagram: 'c4.dynamic', title: 'Steps', nodeIds: ['s'] }, { id: 'dyn2', diagram: 'c4.dynamic', title: 'Steps', subject: 's', nodeIds: ['c'] }] };
  const D = diagramOf(m.views[0]), add = (vi, type) => D.edits.add(m, m.views[vi], { type }, 'X');
  assert.deepEqual(add(0, 'c4.Container'), { error: 'This view shows people and software systems: a container is added on a container view' });
  assert.deepEqual(add(0, 'c4.Component'), { error: 'This view shows people and software systems: a component is added on a component view' });
  assert.equal(add(0, 'c4.Person'), null, 'the default add');
  assert.deepEqual(add(1, 'c4.Component'), { error: 'This view shows people, software systems and containers: a component is added on a component view' });
  assert.equal(add(1, 'c4.Container')[0].element.parent, 's');
});

test('audit 24: no palette add on a static or dynamic view leaves an error: a container on a component view goes under the subject\'s system, one with nothing to own it is refused', () => {
  const m = structuredClone(C4), comp = m.views.find(v => v.diagram === 'c4.component');
  m.views.push({ id: 'dyn-api', diagram: 'c4.dynamic', title: 'Inside the API', subject: comp.subject, nodeIds: [...comp.nodeIds], edges: [] });
  const errs = x => validate(x).filter(p => p.level === 'error').map(p => p.message), was = errs(m);
  for (const v of m.views.filter(v => /^c4\.(landscape|context|container|component|dynamic)$/.test(v.diagram))) { const T = diagramOf(v);
    for (const entry of T.elements.filter(e => /^c4\./.test(e.type))) { const r = T.edits.add(m, v, entry, 'Cache');
      if (r && r.error) continue; // refused on the hint line
      const cmds = r || [{ op: 'add', element: { id: 'added1', type: entry.type, label: 'Cache' }, view: v.id }], mm = apply(m, cmds);
      assert.deepEqual(errs(mm.model || mm).filter(e => !was.includes(e)), [], `${v.id}: ${entry.label} added`); } }
  const T = diagramOf(comp), r = T.edits.add(m, comp, T.elements.find(e => e.type === 'c4.Container'), 'Cache');
  assert.equal(r[0].element.parent, C4.nodes.find(n => n.id === comp.subject).parent, 'a container on a component view: its subject\'s software system');
  const bare = { ...comp, id: 'bare', subject: undefined }; m.views.push(bare);
  assert.match(String(T.edits.add(m, bare, T.elements.find(e => e.type === 'c4.Container'), 'Cache').error), /owned by a software system/, 'no subject: refused');
});

test('audit 24: D on an element one view alone holds is refused, not zoomed into a view that cannot reach it; a subject that names nothing is said so', () => {
  for (const [t, parent] of [['c4.SoftwareSystem'], ['c4.Container', 'c4-bookshop']]) {
    const m = structuredClone(C4), v = m.views.find(x => x.diagram === (parent ? 'c4.container' : 'c4.context'));
    let mm = apply(m, [{ op: 'add', in: 'view', view: v.id, element: { id: 'own1', type: t, label: 'Own', ...(parent ? { parent } : {}), props: { description: 'd', technology: 't' } } }]); mm = mm.model || mm;
    const r = diagramOf(v).edits.key(mm, mm.views.find(x => x.id === v.id), ['own1'], 'd');
    assert.match(String(r && r.error), /Own lives in this view only/, `${t}: D refused`);
  }
  const m = structuredClone(C4), comp = m.views.find(v => v.diagram === 'c4.component'); comp.subject = 'gone';
  const p = validate(m).find(x => x.rule === 'c4-subject' && x.ids.includes('gone'));
  assert.match(p.message, /its subject "gone" names no element: a component view/);
  assert.ok(!validate(m).some(x => / a nothing/.test(x.message)), 'never "a nothing"');
});

test('audit 24: a kind from another family on a C4 view is named in words: tag, accessible name, describe() and validate()', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'shop', type: 'c4.SoftwareSystem', label: 'Shop' }, { id: 'pay', type: 'uml.UseCase', label: 'Pay' }, { id: 'money', type: 'uml.DataType', label: 'Money' }],
    edges: [{ id: 'e1', type: 'c4.Relationship', from: 'shop', to: 'pay', label: 'uses' }], views: [{ id: 'ctx', diagram: 'c4.context', subject: 'shop', nodeIds: ['shop', 'pay', 'money'] },
      { id: 'dep', diagram: 'c4.deployment', title: 'Live', nodeIds: ['pay'] }] };
  const g = layout(m, 'ctx'), n = id => g.nodes.find(x => x.id === id);
  assert.deepEqual([n('pay').tag, n('pay').aria, n('money').tag, n('money').aria], ['[Use case]', 'Use case Pay', '[Data type]', 'Data type Money']);
  assert.match(describe(m, 'ctx'), /\nUse case Pay\.\nData type Money\./);
  const said = validate(m).map(p => p.message);
  assert.ok(said.includes('c4-level: "Pay", a use case, is not drawn in a context view'), said.join('\n'));
  assert.ok(said.includes('c4-level: "Money", a data type, is not drawn in a context view'));
  assert.ok(said.some(x => x.includes('joins "Shop", a software system, and "Pay", a use case')));
  assert.ok(said.includes('c4-level: "Pay", a use case, is not drawn in a deployment view'), 'the deployment view: not "a nothing"');
});

test('audit 24: a comment link to what a container, component or deployment view draws as a box is not drawn, and validate() says so', () => {
  for (const vid of ['c4-containers', 'c4-components', 'c4-deployment']) {
    const m = structuredClone(C4), v = m.views.find(x => x.id === vid), box = layout(m, vid).families[0].id;
    m.nodes.push({ id: 'n1', type: 'uml.Comment', label: 'About the box' }); m.edges.push({ id: 'n1-l', type: 'uml.CommentLink', from: 'n1', to: box });
    v.nodeIds.push('n1'); if (Array.isArray(v.edges)) v.edges.push('n1-l');
    assert.ok(!layout(m, vid).edges.some(e => e.id === 'n1-l'), `${vid}: a line ends on an element, never on a box`);
    const p = validate(m).filter(x => x.rule === 'c4-note-box');
    assert.equal(p.length, 1, `${vid}: said once`);
    assert.equal(p[0].level, 'warning'); assert.deepEqual(p[0].ids, ['n1-l', box]);
    assert.match(p[0].message, /^c4-note-box: n1-l, from "About the box" to "[^"]+", is not drawn: the view draws "[^"]+" as a box, which no line ends on$/);
  }
  assert.ok(!validate(C4).some(p => p.rule === 'c4-note-box'), 'the example: nothing to say');
});

test('audit 27: c4-steps says each end a step lacks, joined by "and", as both are missing; the deployment view counts and keys a listed line of another kind as itself', () => {
  const m = structuredClone(C4), dv = m.views.find(v => v.id === DV), rel = m.edges.find(e => e.type === 'c4.Relationship' && !dv.nodeIds.includes(e.from) && !dv.nodeIds.includes(e.to));
  dv.edges.push(rel.id);
  const p = validate(m).find(x => x.rule === 'c4-steps' && x.ids.includes(rel.id));
  const q = id => JSON.stringify(m.nodes.find(n => n.id === id).label ?? id);
  assert.ok(p.message.endsWith(`the view does not show ${q(rel.from)} and does not show ${q(rel.to)}`), p.message);
  const d = structuredClone(C4), pv = d.views.find(v => v.id === PV), ids = pv.nodeIds.filter(id => d.nodes.find(n => n.id === id).type === 'c4.ContainerInstance');
  const before = describe(d, PV).split('\n')[0];
  d.edges.push({ id: 'assoc27', type: 'uml.Association', from: ids[0], to: ids[1] }); pv.edges = [...(Array.isArray(pv.edges) ? pv.edges : d.edges.filter(e => e.type === 'c4.Relationship' || e.type === 'uml.CommentLink').map(e => e.id)), 'assoc27'];
  assert.equal(describe(d, PV).split('\n')[0], before.replace(/\.$/, ', and 1 other line.'), 'the relationships counted as before, the association apart');
  assert.ok(layout(d, PV).legend.some(s => /<b>Line<\/b>/.test(s)), 'keyed');
  assert.ok(!layout(C4, PV).legend.some(s => /<b>Line<\/b>/.test(s)));
});

test('audit 30: a dynamic view\'s describe() header counts the comment links it draws, as the static views\' headers do', () => {
  const P = (id, type, label, more = {}) => ({ id, type, label, props: { description: 'd', technology: 't' }, ...more });
  const m = { schemaVersion: 2, nodes: [P('u', 'c4.Person', 'Shopper'), P('s', 'c4.SoftwareSystem', 'Shop'), P('w', 'c4.Container', 'Web', { parent: 's' }), { id: 'n', type: 'uml.Comment', label: 'Peak load at noon' }],
    edges: [{ id: 'r1', type: 'c4.Relationship', from: 'u', to: 'w', label: 'Browses' }, { id: 'cl', type: 'uml.CommentLink', from: 'n', to: 'w' }],
    views: [{ id: 'dyn', diagram: 'c4.dynamic', title: 'Browsing', subject: 's', nodeIds: ['u', 'w', 'n'], edges: ['r1', 'cl'] }] };
  assert.deepEqual(layout(m, 'dyn').edges.map(e => e.id).sort(), ['cl', 'r1'], 'both drawn');
  const d = describe(m, 'dyn').split('\n');
  assert.equal(d[0], 'Browsing: a C4 dynamic diagram of 3 elements, 1 step and 1 comment link.');
  assert.ok(d.includes('Comment link from Peak load at noon to Web.'), d.join('\n'));
  m.views[0].edges = ['r1'];
  assert.equal(describe(m, 'dyn').split('\n')[0], 'Browsing: a C4 dynamic diagram of 3 elements and 1 step.', 'with none, as before');
});

test('audit 41: a story step selecting an implied line ("a->b") is checked against what the view draws: one a direct line replaced, or a mistyped one, names no line', () => {
  const m = JSON.parse(readFileSync(new URL('./c4-stress.json', import.meta.url))), vid = 'ec-landscape', id = 'ec-user->ec-sys';
  assert.ok(layout(m, vid).edges.some(e => e._id === id && e.implied), 'the view draws the implied line');
  const steps = (mm, ...sel) => { const c = structuredClone(mm); c.stories = [{ id: 's', title: 'S', steps: sel.map(([view, select]) => ({ view, select })) }];
    return validate(c).filter(p => p.path.startsWith('stories')).map(p => `${p.level} ${p.path}: ${p.message}`); };
  assert.deepEqual(steps(m, [vid, id]), [], 'drawn: no problem');
  const direct = structuredClone(m); direct.edges.push(Rel('direct', 'ec-user', 'ec-sys', 'Calls'));
  assert.ok(!layout(direct, vid).edges.some(e => e._id === id), 'a direct relationship takes the implied line\'s place');
  assert.deepEqual(steps(direct, [vid, id]), [`warning stories[0].steps[0].select: "${id}" names no line: the step shows nothing for it`]);
  // hostile ids: a mistyped pair, an Object.prototype key, a highlight list; a map view of the same model names no line "a->b" either
  assert.deepEqual(steps(m, [vid, 'nothing->nowhere'], [vid, '__proto__->constructor']), ['nothing->nowhere', '__proto__->constructor'].map((x, k) => `warning stories[0].steps[${k}].select: "${x}" names no line: the step shows nothing for it`));
  const hl = structuredClone(m); hl.stories = [{ id: 's', title: 'S', steps: [{ view: vid, highlight: [id, 'ec-sys->ec-user'] }] }];
  assert.deepEqual(validate(hl).filter(p => p.path.startsWith('stories')).map(p => p.path), ['stories[0].steps[0].highlight[1]']);
  const map = { nodes: [{ id: 'a' }, { id: 'b' }], edges: [{ from: 'a', to: 'b' }], views: [{ id: 'v', nodeIds: ['a', 'b'] }], stories: [{ id: 's', title: 'S', steps: [{ view: 'v', select: 'a->b#0' }, { view: 'v', select: 'a->b' }] }] };
  assert.deepEqual(validate(map).filter(p => p.path.startsWith('stories')).map(p => p.path), ['stories[0].steps[1].select']);
});

// audit 45: a deployment node's description is drawn on it as a leaf, never on a box: one that is not text is said "drawn as" only
// when some view draws the node as a leaf, else "not drawn"
test('audit 45: a deployment node\'s description that is not text is said drawn only where a view draws the node as a leaf', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'S', type: 'c4.SoftwareSystem', label: 'S' }, { id: 'c', type: 'c4.Container', label: 'C', parent: 'S', props: { description: 'd', technology: 't' } },
    { id: 'dn', type: 'c4.DeploymentNode', label: 'Host', props: { description: { note: 'big VM' }, technology: 'Ubuntu' } }, { id: 'ci', type: 'c4.ContainerInstance', parent: 'dn', props: { container: 'c' } }],
  edges: [], views: [{ id: 'd', diagram: 'c4.deployment', title: 'Box', nodeIds: ['dn', 'ci'] }] };
  const said = x => validate(x).filter(p => p.path === 'nodes[2].props.description').map(p => p.message);
  assert.ok(!svgOf(layout(m, 'd')).includes('[object Object]'));
  assert.deepEqual(said(m), ['description {"note":"big VM"} is not text: not drawn, and the panel shows it as "[object Object]"'], 'a box only');
  const leaf = structuredClone(m); leaf.views.push({ id: 'l', diagram: 'c4.deployment', title: 'Leaf', nodeIds: ['dn'] });
  assert.ok(svgOf(layout(leaf, 'l')).includes('[object Object]'));
  assert.deepEqual(said(leaf), ['description {"note":"big VM"} is not text: drawn as "[object Object]"'], 'a leaf in one view: drawn there');
});

// audit 46: depLeaf (the description's drawn hook) ran a depPic per deployment view for every shown node, text or not, so
// validate() went quadratic (1000 nodes in 4 views: 8 ms without descriptions, 3.3 s with them). It is asked only of a value
// that is not text now, and works each view out once a validate() run
test('audit 46: validate() asks the deployment description\'s drawn hook only of a value that is not text, and keeps its wording', () => {
  const field = DEP.props['c4.DeploymentNode'].find(f => f.key === 'description'), real = field.drawn; let calls = 0;
  field.drawn = (...a) => { calls++; return real(...a); };
  try {
    const mk = (N, V, desc) => { const nodes = []; for (let i = 0; i < N; i++) nodes.push({ id: 'n' + i, type: 'c4.DeploymentNode', label: 'Node ' + i, ...(i % 10 ? { parent: 'n' + (i - i % 10) } : {}), props: { technology: 'linux', description: desc(i) } });
      return { schemaVersion: 2, nodes, edges: [], views: Array.from({ length: V }, (_, k) => ({ id: 'd' + k, diagram: 'c4.deployment', title: 'Deploy', nodeIds: nodes.map(n => n.id) })) }; };
    validate(mk(400, 3, () => 'a server')); assert.equal(calls, 0, 'a text description never needs the drawn question');
    // hostile values: a list, an object that closes a tag, a URL; a box (n0, n10, ...) is "not drawn", a leaf "drawn as"
    calls = 0; const m = mk(60, 3, i => (i % 3 === 0 ? ['x'] : i % 3 === 1 ? { a: '"><image href="https://track.example/p.gif"/>' } : 'https://track.example/ok'));
    const said = validate(m).filter(p => /props\.description$/.test(p.path));
    assert.equal(said.length, 40); assert.equal(calls, 40 * 3, 'once a value that is not text, a view that lists it');
    said.forEach(p => { const i = +/nodes\[(\d+)\]/.exec(p.path)[1]; assert.match(p.message, i % 10 ? /: drawn as / : /: not drawn, and the panel shows it as /, p.path); });
    assert.ok(!svgOf(layout(m, 'd0')).includes('track.example/p.gif"/>'), 'the hostile text stays text');
  } finally { field.drawn = real; }
});

test('audit 82: c4.deployment validate() scales near-linearly for 4x size (<= 16x), across unshown and shown-box relationships (timed)', () => {
  const mkUnshown = n => {
    const nodes = Array.from({ length: n + 2 }, (_, i) => ({ id: 'c' + i, type: 'c4.DeploymentNode', label: 'Node ' + i }));
    const edges = Array.from({ length: n }, (_, i) => ({ id: 'r' + i, type: 'c4.Relationship', from: 'c' + n, to: 'c' + (n + 1), label: 'uses' }));
    return { schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'c4.deployment', title: 'V', nodeIds: nodes.slice(0, n).map(e => e.id) }] };
  };
  const mkBoxLine = n => {
    const nodes = [
      { id: 'sys', type: 'c4.SoftwareSystem', label: 'Sys' },
      { id: 'con', type: 'c4.Container', label: 'App', parent: 'sys', props: { description: 'd', technology: 't' } },
      { id: 'box', type: 'c4.DeploymentNode', label: 'Box' },
      { id: 'ci', type: 'c4.ContainerInstance', parent: 'box', props: { container: 'con' } },
    ];
    for (let i = 0; i < n; i++) nodes.push({ id: 'c' + i, type: 'c4.DeploymentNode', label: 'Node ' + i });
    const edges = Array.from({ length: n }, (_, i) => ({ id: 'r' + i, type: 'c4.Relationship', from: 'box', to: 'c' + i }));
    return { schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'c4.deployment', title: 'V', nodeIds: ['box', 'ci', ...Array.from({ length: n }, (_, i) => 'c' + i)] }] };
  };
  const mkDeepChain = n => {
    const nodes = Array.from({ length: n }, (_, i) => ({ id: 'c' + i, type: 'c4.DeploymentNode', label: 'Node ' + i }));
    for (let k = 0; k < 50; k++) nodes.push({ id: 'u' + k, type: 'c4.DeploymentNode', label: 'U' + k, ...(k ? { parent: 'u' + (k - 1) } : {}) });
    nodes.push({ id: 'uEnd', type: 'c4.DeploymentNode', label: 'UEnd', parent: 'u49' });
    const edges = Array.from({ length: n }, (_, i) => ({ id: 'r' + i, type: 'c4.Relationship', from: 'u49', to: 'uEnd', label: 'uses' }));
    return { schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'c4.deployment', title: 'V', nodeIds: Array.from({ length: n }, (_, i) => 'c' + i) }] };
  };
  const best = (m, k) => { let b = Infinity, out = []; for (let i = 0; i < k; i++) { const t = performance.now(); out = validate(m); b = Math.min(b, performance.now() - t); } return [b, out]; };
  validate(mkUnshown(300)); validate(mkBoxLine(300)); validate(mkDeepChain(300));
  for (const [name, mk, q, wantBox] of [['unshown', mkUnshown, 2000, 0], ['boxLine', mkBoxLine, 2000, 8000], ['deepChain', mkDeepChain, 2000, 0]]) {
    const [tq] = best(mk(q), 3), [tf, out] = best(mk(4 * q), 2), ratio = tf / Math.max(tq, 1);
    assert.equal(out.filter(p => p.rule === 'c4-box-line').length, wantBox, name);
    assert.ok(ratio <= 8, `${name}: expected <= 8x for 4x size, got ${ratio.toFixed(2)}x (${tq.toFixed(1)}ms -> ${tf.toFixed(1)}ms)`);
  }
});

test('audit 82: depPic().ids behaves as an array while c4-box-line, c4-label, c4-note-box, and inline view.edges keep exact paths and messages', async () => {
  const { depPic } = await import('../src/c4/views.js');
  const m = { schemaVersion: 2,
    nodes: [
      { id: 'sys', type: 'c4.SoftwareSystem', label: 'Sys' },
      { id: 'con', type: 'c4.Container', label: 'App', parent: 'sys', props: { description: 'd', technology: 't' } },
      { id: 'box', type: 'c4.DeploymentNode', label: 'Box' },
      { id: 'ci', type: 'c4.ContainerInstance', parent: 'box', props: { container: 'con' } },
      { id: 'leaf', type: 'c4.DeploymentNode', label: 'Leaf' },
      { id: 'note', type: 'uml.Comment', label: 'Note' },
    ],
    edges: [Rel('r0', 'ci', 'leaf'), Rel('r1', 'box', 'leaf')],
    views: [{ id: 'v', diagram: 'c4.deployment', title: 'Dep', nodeIds: ['box', 'ci', 'leaf', 'note'],
      edges: ['r0', 'r1', Rel('inl', 'box', 'leaf'), Rel('inl2', 'ci', 'leaf'), { id: 'nl', type: 'uml.CommentLink', from: 'note', to: 'box' }] }] };
  const dp = depPic(m, m.views[0]);
  assert.ok(Array.isArray(dp.ids));
  assert.equal(dp.ids.includes('box'), true);
  assert.equal(dp.ids.includes('box', 1), false);
  assert.equal(dp.ids.includes('leaf', 1), true);
  assert.deepEqual(Object.keys(dp.ids), ['0', '1', '2', '3']);
  assert.equal(JSON.stringify(dp.ids), '["box","ci","leaf","note"]');
  const probs = ours(m).map(p => `${p.rule}:${p.path}`);
  assert.deepEqual(probs.sort(), ['c4-box-line:edges[1]', 'c4-box-line:views[0].edges[2]', 'c4-label:edges[0].label', 'c4-label:views[0].edges[3].label', 'c4-note-box:views[0].edges[4]']);
});

test('audit 83: c4.dynamic rankFlip respects c4.Person in view.nodes', () => {
  const base = {
    schemaVersion: 2,
    nodes: [{ id: 'sys', type: 'c4.SoftwareSystem', label: 'App', props: { description: 'Main app' } }],
    edges: [],
    views: [{ id: 'v', title: 'Dynamic', diagram: 'c4.dynamic', direction: 'right', nodeIds: ['sys'], edges: [] }],
  };
  const m = apply(base, [
    { op: 'add', element: { id: 'user', type: 'c4.Person', label: 'User', props: { description: 'Reader' } }, view: 'v', in: 'view' },
    { op: 'add', element: { id: 'r1', type: 'c4.Relationship', label: 'notifies', from: 'sys', to: 'user' }, view: 'v' },
  ]);
  assert.deepEqual(validate(m), []);
  assert.equal(DYN.rankFlip(m.edges[0], m, m.views[0]), true);
  const g = layout(m, 'v');
  assert.equal(g.byId.user.col, 0);
  assert.ok(g.byId.user.col < g.byId.sys.col);
});

test('audit 83: c4.dynamic validate() and dynProblems() scale near-linearly for 4x size across relationships and comment links (timed)', async () => {
  const { dynProblems } = await import('../src/c4/views.js');
  const makeDyn = n => {
    const nodes = Array.from({ length: 20 }, (_, i) => ({ id: `s${i}`, type: 'c4.SoftwareSystem', label: 'S', props: { description: 'd' } }));
    const edges = [], ve = [];
    for (let i = 0; i < n; i++) {
      const id = `r${i}`;
      edges.push({ id, type: 'c4.Relationship', label: 'g', from: `s${i % 20}`, to: `s${(i + 1) % 20}` });
      ve.push(id);
    }
    return { schemaVersion: 2, nodes, edges, views: [{ id: 'v', title: 'T', diagram: 'c4.dynamic', nodeIds: nodes.map(x => x.id), edges: ve }] };
  };
  const makeNotes = (n, diffMarked) => {
    const nodes = [{ id: 's0', type: 'c4.SoftwareSystem', label: 'S0', props: { description: 'd' } }, { id: 'c0', type: 'uml.Comment', label: 'N' }];
    const edges = [{ id: 'r0', type: 'c4.Relationship', label: 'g', from: 's0', to: 's0' }], ve = ['r0'];
    for (let i = 0; i < n; i++) {
      const id = `nl${i}`;
      edges.push({ id, type: 'uml.CommentLink', from: 'c0', to: 's0' });
      ve.push(diffMarked ? { id, change: 'removed' } : id);
    }
    return { schemaVersion: 2, nodes, edges, views: [{ id: 'v', title: 'T', diagram: 'c4.dynamic', nodeIds: ['s0', 'c0'], edges: ve }] };
  };
  const best = (fn, k) => { let b = Infinity, out; for (let i = 0; i < k; i++) { const t = performance.now(); out = fn(); b = Math.min(b, performance.now() - t); } return [b, out]; };
  assert.deepEqual(validate(makeDyn(300)), []);
  dynProblems(makeNotes(200, true), makeNotes(200, true).views[0]);
  for (const [name, mk, q, run, wantLen] of [
    ['dyn validate rels', makeDyn, 3000, m => validate(m), 0],
    ['dynProblems rels', makeDyn, 3000, m => dynProblems(m, m.views[0]), 0],
    ['dynProblems notes', n => makeNotes(n, false), 1500, m => dynProblems(m, m.views[0]), 0],
    ['dynProblems diff notes', n => makeNotes(n, true), 1500, m => dynProblems(m, m.views[0]), 0],
  ]) {
    const [tq] = best(() => run(mk(q)), 3), [tf, out] = best(() => run(mk(4 * q)), 2), ratio = tf / Math.max(tq, 1);
    assert.equal(out.length, wantLen, name);
    assert.ok(ratio <= 8, `${name}: expected <= 8x for 4x size, got ${ratio.toFixed(2)}x (${tq.toFixed(1)}ms -> ${tf.toFixed(1)}ms)`);
  }
});

test('audit 84 #14: deep C4 DeploymentNode chains scale sub-quadratically across validate, depProblems, describe, and owner edits (timed)', async () => {
  const { c4Index, c4Lines } = await import('../src/c4/c4.js');
  const { depPic, depProblems, depOwners } = await import('../src/c4/views.js');
  const mkChain = d => {
    const nodes = [
      { id: 'sys', type: 'c4.SoftwareSystem', label: 'S', props: { description: 'd' } },
      { id: 'c', type: 'c4.Container', label: 'C', parent: 'sys', props: { technology: 'Node', description: 'd' } },
    ];
    for (let i = 0; i < d; i++) nodes.push({ id: `n${i}`, type: 'c4.DeploymentNode', label: `N${i}`, ...(i ? { parent: `n${i - 1}` } : {}), props: { description: 'd' } });
    for (let i = 0; i < d; i++) nodes.push({ id: `inst${i}`, type: 'c4.ContainerInstance', label: 'C', parent: `n${i}`, props: { container: 'c' } });
    const edges = [];
    for (let i = 1; i < d; i++) edges.push({ id: `r${i}`, type: 'c4.Relationship', from: `inst${i - 1}`, to: `inst${i}`, label: 'calls' });
    return {
      schemaVersion: 2,
      nodes,
      edges,
      views: [{ id: 'v', title: 'Dep', diagram: 'c4.deployment', subject: 'sys', nodeIds: ['n0', `inst${d - 1}`, 'n1', 'inst1'] }],
    };
  };
  const best = (fn, k) => { let b = Infinity, out; for (let i = 0; i < k; i++) { const t = performance.now(); out = fn(); b = Math.min(b, performance.now() - t); } return [b, out]; };
  validate(mkChain(40));
  describe(mkChain(40), 'v');
  depOwners(mkChain(40), mkChain(40).nodes[2]);
  for (const [name, q, run, wantLen] of [
    ['validate deep chain', 500, m => validate(m), 0],
    ['depProblems deep chain', 500, m => depProblems(m, m.views[0]), 0],
    ['describe deep chain', 400, m => describe(m, 'v'), null],
    ['c4Lines deep lifted', 400, m => c4Lines(m, m.views[0], depPic(m, m.views[0])), null],
  ]) {
    const [tq] = best(() => run(mkChain(q)), 3);
    const [tf, out] = best(() => run(mkChain(4 * q)), 2);
    if (wantLen != null) assert.equal(out.length, wantLen, name);
    const ratio = tf / Math.max(tq, 1);
    assert.ok(ratio <= 8, `${name}: expected <= 8x for 4x size, got ${ratio.toFixed(2)}x (${tq.toFixed(1)}ms -> ${tf.toFixed(1)}ms)`);
  }

  // Correctness on cyclic parent pair + deep chain c4-relationship/c4-box-line checks
  const cyc = {
    schemaVersion: 2,
    nodes: [
      { id: 'sys', type: 'c4.SoftwareSystem', label: 'S', props: { description: 'd' } },
      { id: 'c', type: 'c4.Container', label: 'C', parent: 'sys', props: { technology: 'JS', description: 'd' } },
      { id: 'da', type: 'c4.DeploymentNode', label: 'A', parent: 'db', props: { description: 'd' } },
      { id: 'db', type: 'c4.DeploymentNode', label: 'B', parent: 'da', props: { description: 'd' } },
      { id: 'dc', type: 'c4.DeploymentNode', label: 'C', props: { description: 'd' } },
      { id: 'ia', type: 'c4.ContainerInstance', label: 'C', parent: 'da', props: { container: 'c' } },
    ],
    edges: [
      { id: 'rc', type: 'c4.Relationship', from: 'da', to: 'ia', label: 'hosts' },
      { id: 'rbox', type: 'c4.Relationship', from: 'dc', to: 'da', label: 'calls' },
    ],
    views: [{ id: 'v', title: 'Cyc', diagram: 'c4.deployment', nodeIds: ['da', 'dc', 'ia'], edges: ['rc', 'rbox'] }],
  };
  assert.ok(validate(cyc).some(p => p.rule === 'c4-relationship'), 'cycle ancestor relationship must still report c4-relationship');
  assert.ok(depProblems(cyc, cyc.views[0]).some(p => p.rule === 'c4-box-line'), 'box-line warning still fires on cycle-backed box');
  assert.equal(c4Index(cyc).holds('db', 'ia'), true);
  assert.equal(c4Index(cyc).holds('ia', 'da'), false);
});

test('audit 86 [11]: c4.deployment lifts person and robot portTop on a copy so high side line ends land on outlines', async () => {
  const lib = await import('../lib/umlimator-all.js');
  const unid = s => s.replace(/\bg\d+-/g, 'g-');
  const mkDep = ({ shape, direction, count, compact = false, external = false, distinct = false, implied = false, missingContainer = false }) => {
    const nodes = [
      { id: 'sys', type: 'c4.SoftwareSystem', label: 'Shop', props: { description: 'Shop system' } },
      { id: 'c1', type: 'c4.Container', parent: 'sys', label: 'Worker', props: compact ? { shape, ...(external ? { external } : {}) } : { description: 'Runs jobs', technology: 'Go', shape, ...(external ? { external } : {}) } },
      { id: 'c2', type: 'c4.Container', parent: 'sys', label: 'API', props: compact ? {} : { description: 'Handles requests', technology: 'HTTP' } },
      { id: 'dn1', type: 'c4.DeploymentNode', label: 'Host 1', props: { description: 'Worker host' } },
      {
        id: 'i1', type: 'c4.ContainerInstance', parent: 'dn1', label: 'Worker',
        props: missingContainer ? { container: 'missing-c', shape, ...(external ? { external } : {}) } : { container: 'c1' },
      },
    ];
    const viewNodes = ['dn1', 'i1'];
    const edges = [];
    if (implied) {
      nodes.push({ id: 'dn_imp', type: 'c4.DeploymentNode', label: 'Edge Host', props: { description: 'Edge host' } });
      nodes.push({ id: 'i_imp', type: 'c4.ContainerInstance', parent: 'dn_imp', label: 'API', props: { container: 'c2' } });
      nodes.push({ id: 'dn2', type: 'c4.DeploymentNode', label: 'Host 2', props: { description: 'API host' } });
      nodes.push({ id: 'i2', type: 'c4.ContainerInstance', parent: 'dn2', label: 'API', props: { container: 'c2' } });
      viewNodes.push('dn_imp', 'dn2', 'i2');
      edges.push({ id: 'd_imp', type: 'c4.Relationship', from: 'i_imp', to: 'i1', label: 'implied call' });
      for (let k = 0; k < count - 1; k++) edges.push({ id: `d${k}`, type: 'c4.Relationship', from: 'i2', to: 'i1', label: `msg ${k}` });
    } else if (distinct) {
      for (let k = 0; k < count; k++) {
        const dnid = `dn_c${k}`, iid = `ic${k}`;
        nodes.push({ id: dnid, type: 'c4.DeploymentNode', label: `Caller Host ${k}`, props: { description: `Host ${k}` } });
        nodes.push({ id: iid, type: 'c4.ContainerInstance', parent: dnid, label: 'API', props: { container: 'c2' } });
        viewNodes.push(dnid, iid);
        edges.push({ id: `d${k}`, type: 'c4.Relationship', from: iid, to: 'i1', label: `call ${k}` });
      }
    } else {
      nodes.push({ id: 'dn2', type: 'c4.DeploymentNode', label: 'Host 2', props: { description: 'API host' } });
      nodes.push({ id: 'i2', type: 'c4.ContainerInstance', parent: 'dn2', label: 'API', props: { container: 'c2' } });
      viewNodes.push('dn2', 'i2');
      for (let k = 0; k < count; k++) edges.push({ id: `d${k}`, type: 'c4.Relationship', from: 'i2', to: 'i1', label: `msg ${k}` });
    }
    return {
      schemaVersion: 2,
      title: 'Deployment portTop check',
      nodes,
      edges,
      views: [{ id: 'dep', diagram: 'c4.deployment', direction, title: 'Dep', nodeIds: viewNodes }],
    };
  };

  const cases = [
    ['robot right (5 edges)', { shape: 'robot', direction: 'right', count: 5 }, true],
    ['person down (6 edges, compact, external)', { shape: 'person', direction: 'down', count: 6, compact: true, external: true }, true],
    ['robot down (6 edges, compact)', { shape: 'robot', direction: 'down', count: 6, compact: true }, true],
    ['robot right (5 distinct callers)', { shape: 'robot', direction: 'right', count: 5, distinct: true }, true],
    ['robot right (4 direct + 1 implied)', { shape: 'robot', direction: 'right', count: 5, implied: true }, true],
    ['robot right (missing container fallback)', { shape: 'robot', direction: 'right', count: 5, missingContainer: true }, false],
  ];

  for (const [label, opts, expectValid] of cases) {
    const m = mkDep(opts);
    if (expectValid) assert.deepEqual(validate(m), [], `${label}: expected valid model`);

    const g = layout(m, 'dep');
    const i1 = g.byId.i1;
    assert.ok(Number.isFinite(i1.portTop) && i1.portTop < i1.y + 14, `${label}: expected portTop < y + 14, got ${i1.portTop} vs y=${i1.y}`);
    for (const e of g.edges) {
      if (g.byId[e.from]) assert.equal(e.s, g.byId[e.from], `${label}: e.s must match lifted node`);
      if (g.byId[e.to]) assert.equal(e.t, g.byId[e.to], `${label}: e.t must match lifted node`);
    }

    const memos = {};
    const first = mapContext(m, { memos }).buildView('dep');
    const second = mapContext(m, { memos }).buildView('dep');
    assert.equal(memos.dep.runs, 1, `${label}: memo runs`);
    assert.equal(unid(second.markup), unid(first.markup), `${label}: deterministic cached markup`);
    assert.ok(memos.dep.g.nodes.every(n => n.portTop === undefined), `${label}: layoutTyped memo nodes remain untouched`);

    const off = ends(first.markup)
      .flatMap(({ from, to, a, b }) => [[from, a], [to, b]].map(([id, p]) => [id, offOutline(g.byId[id], p)]))
      .filter(([, dist]) => dist > 1);
    assert.deepEqual(off, [], `${label}: every SVG line end sits on its outline`);

    const lg = lib.layout(m, 'dep');
    assert.ok(Number.isFinite(lg.byId.i1.portTop) && lg.byId.i1.portTop < lg.byId.i1.y + 14, `${label}: lib portTop lifted`);
    for (const e of lg.edges) {
      if (lg.byId[e.from]) assert.equal(e.s, lg.byId[e.from], `${label}: lib e.s must match lifted node`);
      if (lg.byId[e.to]) assert.equal(e.t, lg.byId[e.to], `${label}: lib e.t must match lifted node`);
    }
    const libOff = ends(svgOf(lg))
      .flatMap(({ from, to, a, b }) => [[from, a], [to, b]].map(([id, p]) => [id, offOutline(lg.byId[id], p)]))
      .filter(([, dist]) => dist > 1);
    assert.deepEqual(libOff, [], `${label}: lib SVG line ends sit on outlines`);
  }

  // Verify shared vLift helper also keeps c4.dynamic lifting robot/person without mutating memo
  for (const [label, shape, direction, count, compact, expectLift] of [
    ['dynamic robot right', 'robot', 'right', 5, false, true],
    ['dynamic person down', 'person', 'down', 6, true, false],
  ]) {
    const dynM = {
      schemaVersion: 2,
      nodes: [
        { id: 'sys', type: 'c4.SoftwareSystem', label: 'Shop', props: { description: 'Shop' } },
        { id: 'c1', type: 'c4.Container', parent: 'sys', label: 'Target', props: compact ? { shape } : { description: 'Target', technology: 'Go', shape } },
        { id: 'c2', type: 'c4.Container', parent: 'sys', label: 'Caller', props: compact ? {} : { description: 'Caller', technology: 'Go' } },
      ],
      edges: Array.from({ length: count }, (_, k) => ({ id: `r${k}`, type: 'c4.Relationship', from: 'c2', to: 'c1', label: `step ${k}` })),
      views: [{ id: 'dyn', diagram: 'c4.dynamic', subject: 'sys', direction, title: 'Dyn', nodeIds: ['c1', 'c2'], edges: Array.from({ length: count }, (_, k) => `r${k}`) }],
    };
    const dg = layout(dynM, 'dyn');
    if (expectLift) assert.ok(Number.isFinite(dg.byId.c1.portTop) && dg.byId.c1.portTop < dg.byId.c1.y + 14, `${label}: portTop lifted`);
    const memos = {};
    const { markup } = mapContext(dynM, { memos }).buildView('dyn');
    assert.ok(memos.dyn.g.nodes.every(n => n.portTop === undefined), `${label}: memo untouched`);
    const dynOff = ends(markup)
      .flatMap(({ from, to, a, b }) => [[from, a], [to, b]].map(([id, p]) => [id, offOutline(dg.byId[id], p)]))
      .filter(([, dist]) => dist > 1);
    assert.deepEqual(dynOff, [], `${label}: SVG line ends sit on outlines`);
  }
});

test('audit 87 [13]: c4.dynamic excludes implied edges while collapsed c4.deployment includes implied relationships in autoPos', () => {
  assert.equal(DYN.impliedEdges, undefined);
  assert.equal(DYN.boxEdges, undefined);
  assert.equal(typeof DEP.impliedEdges, 'function');

  const dynModel = {
    schemaVersion: 2,
    nodes: [
      { id: 'p', type: 'c4.Person', label: 'User', props: { description: 'User' } },
      { id: 's', type: 'c4.SoftwareSystem', label: 'Shop', props: { description: 'Shop' } },
      { id: 'c1', type: 'c4.Container', parent: 's', label: 'Web', props: { description: 'Web', technology: 'JS' } },
    ],
    edges: [{ id: 'r1', type: 'c4.Relationship', from: 'p', to: 'c1', label: 'uses' }],
    views: [{ id: 'dyn', title: 'Dyn', diagram: 'c4.dynamic', direction: 'right', nodeIds: ['p', 's'], edges: [] }],
  };
  const dynGeoRes = layout(dynModel, 'dyn');
  assert.equal(dynGeoRes.byId.p.col, 0);
  assert.equal(dynGeoRes.byId.s.col, 0);
  assert.equal(mapContext(dynModel).storyFlow('dyn').main, null);

  const depModel = {
    schemaVersion: 2,
    nodes: [
      { id: 'dn1', type: 'c4.DeploymentNode', label: 'Edge', props: { technology: 'CDN' } },
      { id: 'ci1', type: 'c4.ContainerInstance', parent: 'dn1', props: { container: 'c1' } },
      { id: 'dn2', type: 'c4.DeploymentNode', label: 'App Tier', props: { technology: 'VM' } },
      { id: 'ci2', type: 'c4.ContainerInstance', parent: 'dn2', props: { container: 'c2' } },
      { id: 'dn3', type: 'c4.DeploymentNode', label: 'Data Tier', props: { technology: 'RDS' } },
      { id: 'ci3', type: 'c4.ContainerInstance', parent: 'dn3', props: { container: 'c3' } },
      { id: 'sys', type: 'c4.SoftwareSystem', label: 'Shop', props: { description: 'Shop' } },
      { id: 'c1', type: 'c4.Container', parent: 'sys', label: 'Proxy', props: { description: 'Proxy', technology: 'Nginx' } },
      { id: 'c2', type: 'c4.Container', parent: 'sys', label: 'API', props: { description: 'API', technology: 'Node' } },
      { id: 'c3', type: 'c4.Container', parent: 'sys', label: 'DB', props: { description: 'DB', technology: 'PG' } },
    ],
    edges: [
      { id: 're1', type: 'c4.Relationship', from: 'ci1', to: 'ci2', label: 'forwards' },
      { id: 're2', type: 'c4.Relationship', from: 'ci2', to: 'ci3', label: 'queries' },
    ],
    views: [{ id: 'dep', title: 'Dep', diagram: 'c4.deployment', direction: 'right', nodeIds: ['dn1', 'dn2', 'dn3'] }],
  };
  const depGeoRes = layout(depModel, 'dep');
  assert.equal(depGeoRes.byId.dn1.col, 0);
  assert.equal(depGeoRes.byId.dn2.col, 1);
  assert.equal(depGeoRes.byId.dn3.col, 2);
  assert.deepEqual(depGeoRes.edges.map(e => e.id).sort(), ['dn1->dn2', 'dn2->dn3']);
});

test('audit 92 [11]: dynConnect rejects invalid C4 relationship endpoints with and without view.edges while allowing valid steps and CommentLink', () => {
  const baseNodes = [
    { id: 'u', type: 'c4.Person', label: 'User', props: { description: 'User' } },
    { id: 'sys', type: 'c4.SoftwareSystem', label: 'Shop', props: { description: 'Shop' } },
    { id: 'c1', type: 'c4.Container', label: 'API', parent: 'sys', props: { description: 'API', technology: 'Node' } },
    { id: 'c2', type: 'c4.Container', label: 'DB', parent: 'sys', props: { description: 'DB', technology: 'PG' } },
    { id: 'dn', type: 'c4.DeploymentNode', label: 'VM' },
    { id: 'ci', type: 'c4.ContainerInstance', label: 'API 1', parent: 'dn', props: { container: 'c1' } },
    { id: 'note', type: 'uml.Comment', label: 'Note' },
    { id: 'raw', label: 'Raw' },
    { id: 't1', type: 'er.Table', label: 'T', members: [{ id: 'col_pk', type: 'er.Column', label: 'id' }] },
  ];
  for (const withEdges of [true, false]) {
    const m = {
      schemaVersion: 2,
      nodes: structuredClone(baseNodes),
      edges: [
        Rel('r_valid', 'c1', 'c2', 'queries'),
        Rel('r_bad_existing', 'sys', 'c1', 'invalid'),
      ],
      views: [{
        id: 'vdyn', diagram: 'c4.dynamic', title: 'Dyn', subject: 'sys',
        nodeIds: ['u', 'c1', 'c2', 'note'],
        nodes: [{ id: 'note_own', type: 'uml.Comment', label: 'Own' }, { id: 'c_own', type: 'c4.Container', label: 'Worker', parent: 'sys' }],
        ...(withEdges ? { edges: [] } : {}),
      }],
    };
    const v = m.views[0];
    for (const [from, to, why] of [
      ['note', 'c1', 'comment from'],
      ['c1', 'note', 'comment to'],
      ['note_own', 'c1', 'view.nodes comment'],
      ['sys', 'c1', 'existing invalid owner-part pair'],
      ['c1', 'dn', 'static to deploy'],
      ['u', 'ci', 'static to instance'],
      ['raw', 'c1', 'untyped'],
      ['col_pk', 'c1', 'nested member'],
      ['c1', 'missing_id', 'missing target'],
    ]) {
      const err = DYN.edits.connect(m, v, from, to, null, { type: 'c4.Relationship' });
      assert.ok(err && typeof err.error === 'string' && err.error.length > 0, `withEdges=${withEdges} (${why})`);
    }
    const ok = DYN.edits.connect(m, v, 'c1', 'c2', null, { type: 'c4.Relationship' });
    assert.deepEqual(ok, [{ op: 'set', view: 'vdyn', path: 'edges', value: ['r_valid'] }], `withEdges=${withEdges} reuses valid model rel`);
    assert.equal(DYN.edits.connect(m, v, 'c_own', 'c2', null, { type: 'c4.Relationship' })?.error, undefined);
    const cl = DYN.edits.connect(m, v, 'c1', 'note', null, { type: 'uml.CommentLink' });
    assert.deepEqual(cl, withEdges
      ? [{ op: 'add', element: { id: 'commentlink1', type: 'uml.CommentLink', from: 'note', to: 'c1' }, view: 'vdyn' }]
      : [{ op: 'add', element: { id: 'link1', type: 'uml.CommentLink', from: 'note', to: 'c1' } }, { op: 'set', view: 'vdyn', path: 'edges', value: ['link1'] }]);
  }
});

test('audit 92 [13]: c4.dynamic and c4.deployment validate() report c4-relationship on nested member and box endpoints', () => {
  const m = {
    schemaVersion: 2,
    nodes: [
      { id: 'sys', type: 'c4.SoftwareSystem', label: 'Shop', props: { description: 'Shop' } },
      { id: 'c1', type: 'c4.Container', label: 'API', parent: 'sys', props: { description: 'API', technology: 'Node' } },
      { id: 'dn1', type: 'c4.DeploymentNode', label: 'VM', props: { technology: 'Linux' } },
      { id: 'ci1', type: 'c4.ContainerInstance', parent: 'dn1', props: { container: 'c1' } },
      { id: 't1', type: 'er.Table', label: 'Orders', members: [{ id: 'col_pk', type: 'er.Column', label: 'id' }] },
    ],
    edges: [
      Rel('r_dyn_mem', 'c1', 'col_pk', 'writes'),
      Rel('r_dep_mem', 'ci1', 'col_pk', 'writes'),
    ],
    views: [
      { id: 'vdyn', diagram: 'c4.dynamic', title: 'Dyn', subject: 'sys', nodeIds: ['c1'], edges: ['r_dyn_mem'], containers: [{ id: 'dbox', label: 'Box', nodeIds: ['c1'] }] },
      { id: 'vdep', diagram: 'c4.deployment', title: 'Dep', nodeIds: ['dn1', 'ci1'], edges: ['r_dep_mem', Rel('r_dep_box', 'ci1', 'pbox', 'pings')], containers: [{ id: 'pbox', label: 'Zone', nodeIds: ['dn1'] }] },
    ],
  };
  const errs = validate(m).filter(p => p.rule === 'c4-relationship').map(p => p.ids[0]);
  for (const id of ['r_dyn_mem', 'r_dep_mem', 'r_dep_box']) assert.ok(errs.includes(id), `expected ${id} in ${JSON.stringify(errs)}`);
});

test('c4.dynamic with omitted view.edges ignores model edges in layout, diff, and storyFromDiff; listed view.edges still diffs', async () => {
  const { diff } = await import('../src/map/diff.js');
  const { storyFromDiff } = await import('../src/map/stories.js');
  const dyn1 = {
    schemaVersion: 2,
    nodes: [
      { id: 's1', type: 'c4.SoftwareSystem', label: 'Shop', props: { description: 'Shop' } },
      { id: 'a', type: 'c4.Container', label: 'API', parent: 's1', props: { description: 'API', technology: 'Node' } },
      { id: 'w', type: 'c4.Container', label: 'Worker', parent: 's1', props: { description: 'Worker', technology: 'Go' } },
    ],
    edges: [Rel('r1', 'a', 'w', 'Enqueues')],
    views: [{ id: 'dyn', title: 'Dyn', diagram: 'c4.dynamic', subject: 's1', nodeIds: ['s1', 'a', 'w'] }],
  };
  const dyn2 = structuredClone(dyn1);
  dyn2.edges = [];
  const g1 = layout(dyn1, 'dyn'), g2 = layout(dyn2, 'dyn');
  assert.equal(g1.edges.length, 0);
  assert.equal(g2.edges.length, 0);
  assert.deepEqual(g1.nodes.map(n => [n.id, n.x, n.y]), g2.nodes.map(n => [n.id, n.x, n.y]));
  const dOmit = diff(dyn1, dyn2);
  assert.deepEqual(dOmit.views, []);
  assert.equal(dOmit.diffMarks, undefined);
  assert.throws(() => storyFromDiff(dyn1, dyn2, 'dyn'), /shows no change/);

  // Listing r1 in view.edges still detects the removal
  const listed1 = structuredClone(dyn1); listed1.views[0].edges = ['r1'];
  assert.deepEqual(diff(listed1, dyn2).views, ['dyn']);
});

test('c4.deployment implied relationship label falls back past unlabelled relationships (c4ImpliedProps)', () => {
  const m = {
    schemaVersion: 2,
    nodes: [
      { id: 's', type: 'c4.SoftwareSystem', label: 'Shop', props: { description: 'Shop' } },
      { id: 'c1', type: 'c4.Container', label: 'Web', parent: 's', props: { description: 'UI', technology: 'TS' } },
      { id: 'c2', type: 'c4.Container', label: 'API', parent: 's', props: { description: 'API', technology: 'Node' } },
      { id: 'n1', type: 'c4.DeploymentNode', label: 'Client', props: { description: 'Browser', technology: 'Chrome' } },
      { id: 'n2', type: 'c4.DeploymentNode', label: 'Server', props: { description: 'Host', technology: 'Linux' } },
      { id: 'i1a', type: 'c4.ContainerInstance', label: 'Web A', parent: 'n1', props: { container: 'c1' } },
      { id: 'i1b', type: 'c4.ContainerInstance', label: 'Web B', parent: 'n1', props: { container: 'c1' } },
      { id: 'i2a', type: 'c4.ContainerInstance', label: 'API A', parent: 'n2', props: { container: 'c2' } },
      { id: 'i2b', type: 'c4.ContainerInstance', label: 'API B', parent: 'n2', props: { container: 'c2' } },
    ],
    edges: [
      Rel('r1', 'i1a', 'i2a'),
      Rel('r2', 'i1b', 'i2b', 'Uses'),
    ],
    views: [{ id: 'dep', title: 'Dep', diagram: 'c4.deployment', nodeIds: ['n1', 'n2'] }],
  };
  const g = layout(m, 'dep');
  assert.equal(g.edges[0].label, 'Uses [+1]');
});

test('audit 94 [7]: dynProblems() honors DYN_DEF.listedEdges when view.edges is omitted or non-array', async () => {
  const { dynProblems } = await import('../src/c4/views.js');
  const baseNodes = [
    { id: 'sys', type: 'c4.SoftwareSystem', label: 'Shop', props: { description: 'Shop' } },
    { id: 'a', type: 'c4.Container', label: 'API', parent: 'sys', props: { description: 'API', technology: 'Node' } },
    { id: 'b', type: 'c4.Container', label: 'DB', parent: 'sys', props: { description: 'DB', technology: 'PG' } },
    { id: 'note', type: 'uml.Comment', label: 'Note' },
  ];
  const baseEdges = [
    { id: 'r_nolab', type: 'c4.Relationship', from: 'a', to: 'b' },
    { id: 'r_lab', type: 'c4.Relationship', from: 'a', to: 'b', label: 'Calls' },
    { id: 'cl_box', type: 'uml.CommentLink', from: 'note', to: 'sys' },
    { id: 'cl_ok', type: 'uml.CommentLink', from: 'note', to: 'a' },
  ];

  for (const edgeField of [undefined, null, 'r_nolab', 42, { bad: 1 }]) {
    const view = {
      id: 'dyn',
      title: 'Flow',
      diagram: 'c4.dynamic',
      subject: 'sys',
      nodeIds: ['sys', 'a', 'b', 'note'],
      ...(edgeField === undefined ? {} : { edges: edgeField }),
    };
    const m = { schemaVersion: 2, nodes: baseNodes, edges: baseEdges, views: [view] };
    const vp = validate(m).filter(p => p.rule === 'c4-label' || p.rule === 'c4-note-box');
    const dp = dynProblems(m, view).filter(p => p.rule === 'c4-label' || p.rule === 'c4-note-box');
    assert.deepEqual(vp, [], `validate unexpected warnings for edges=${String(edgeField)}`);
    assert.deepEqual(dp, [], `dynProblems unexpected warnings for edges=${String(edgeField)}`);
  }

  // Contrast: explicitly listed view.edges DO get validated (while unlisted model edges stay ignored)
  const listedView = {
    id: 'dyn',
    title: 'Flow',
    diagram: 'c4.dynamic',
    subject: 'sys',
    nodeIds: ['sys', 'a', 'b', 'note'],
    edges: ['r_nolab'],
  };
  const mListed = { schemaVersion: 2, nodes: baseNodes, edges: baseEdges, views: [listedView] };
  assert.deepEqual(dynProblems(mListed, listedView).map(p => p.rule), ['c4-label']);
  assert.equal(validate(mListed).filter(p => p.rule === 'c4-note-box').length, 0);

  const mNoteBox = { schemaVersion: 2, nodes: baseNodes, edges: baseEdges, views: [{ ...listedView, edges: ['r_lab', 'cl_box'] }] };
  assert.deepEqual(dynProblems(mNoteBox, mNoteBox.views[0]).map(p => p.rule), ['c4-note-box']);
});

test('audit 94 [10]: dynAdd() refuses unowned Container and Component when dynamic view subject is invalid', async () => {
  const { execFileSync } = await import('node:child_process');
  const baseNodes = [
    { id: 'sys', type: 'c4.SoftwareSystem', label: 'Shop', props: { description: 'Shop' } },
    { id: 'c1', type: 'c4.Container', label: 'API', parent: 'sys', props: { description: 'API', technology: 'Node' } },
    { id: 'k1', type: 'c4.Component', label: 'Auth', parent: 'c1', props: { description: 'Auth', technology: 'TS' } },
    { id: 'p1', type: 'c4.Person', label: 'User', props: { description: 'User' } },
    { id: 'dn1', type: 'c4.DeploymentNode', label: 'Host' },
  ];

  for (const subj of [undefined, 'missing', 'p1', 'dn1', 'k1', '', 123, { bad: 1 }]) {
    const view = {
      id: 'dyn',
      title: 'Dyn',
      diagram: 'c4.dynamic',
      ...(subj === undefined ? {} : { subject: subj }),
      nodeIds: ['sys', 'p1'],
    };
    const m = { schemaVersion: 2, nodes: baseNodes, edges: [], views: [view] };
    for (const type of ['c4.Container', 'c4.Component']) {
      const r = DYN.edits.add(m, view, { type }, 'Extra');
      assert.ok(r && typeof r.error === 'string', `DYN.edits.add must refuse ${type} when subject=${JSON.stringify(subj)}`);
      const cli = JSON.parse(execFileSync(process.execPath, ['umlimator_edit.mjs'], {
        input: JSON.stringify({ model: m, steps: [{ tool: 'add_card', view: 'dyn', type, label: 'Extra' }] }),
        encoding: 'utf8',
      }));
      assert.equal(typeof cli.error, 'string', `umlimator_edit.mjs must refuse ${type} when subject=${JSON.stringify(subj)}`);
    }
    // Non-owned static element still falls through cleanly
    assert.equal(DYN.edits.add(m, view, { type: 'c4.Person' }, 'Admin'), null);
  }

  // Contrast: valid subjects still add owned children cleanly
  const vSys = { id: 'dv_s', title: 'Dyn', diagram: 'c4.dynamic', subject: 'sys', nodeIds: ['sys', 'c1'] };
  const addC = DYN.edits.add({ schemaVersion: 2, nodes: baseNodes, edges: [], views: [vSys] }, vSys, { type: 'c4.Container' }, 'Worker');
  assert.equal(addC[0].element.parent, 'sys');
  const vCon = { id: 'dv_c', title: 'Dyn', diagram: 'c4.dynamic', subject: 'c1', nodeIds: ['c1', 'k1'] };
  const addK = DYN.edits.add({ schemaVersion: 2, nodes: baseNodes, edges: [], views: [vCon] }, vCon, { type: 'c4.Component' }, 'Router');
  assert.equal(addK[0].element.parent, 'c1');
});

test('audit 94 [9]: multi-view C4 validation (c4Problems, dynProblems, depProblems, validate) caches per-model indexes linearly across views (timed)', async () => {
  const { c4Problems } = await import('../src/c4/c4.js');
  const { dynProblems, depProblems } = await import('../src/c4/views.js');

  const buildSingle = (diagram, count) => {
    const nodes = [], edges = [], views = [];
    if (diagram === 'c4.deployment') {
      nodes.push({ id: 'sys', type: 'c4.SoftwareSystem', label: 'Sys', props: { description: 'Sys' } });
      for (let i = 0; i < count; i++) {
        nodes.push(
          { id: `dn_${i}`, type: 'c4.DeploymentNode', label: `Host ${i}` },
          { id: `c_${i}`, type: 'c4.Container', label: `C ${i}`, parent: 'sys', props: { description: 'C', technology: 'JS' } },
          { id: `ci_${i}`, type: 'c4.ContainerInstance', parent: `dn_${i}`, props: { container: `c_${i}` } },
          { id: `com_${i}`, type: 'uml.Comment', label: `Note ${i}` }
        );
        edges.push(
          { id: `r_${i}`, type: 'c4.Relationship', from: `ci_${i}`, to: `ci_${(i + 1) % count}`, label: 'calls' },
          { id: `cl_${i}`, type: 'uml.CommentLink', from: `com_${i}`, to: `ci_${i}` }
        );
        views.push({ id: `v_${i}`, title: `Dep ${i}`, diagram, nodeIds: [`dn_${i}`, `ci_${i}`, `dn_${(i + 1) % count}`, `ci_${(i + 1) % count}`, `com_${i}`] });
      }
    } else {
      for (let i = 0; i < count; i++) {
        nodes.push(
          { id: `sys_${i}`, type: 'c4.SoftwareSystem', label: `Sys ${i}`, props: { description: 'S' } },
          { id: `c_${i}`, type: 'c4.Container', label: `C ${i}`, parent: `sys_${i}`, props: { description: 'C', technology: 'JS' } },
          { id: `k_${i}`, type: 'c4.Component', label: `K ${i}`, parent: `c_${i}`, props: { description: 'K', technology: 'TS' } },
          { id: `com_${i}`, type: 'uml.Comment', label: `Note ${i}` }
        );
        edges.push(
          { id: `r_${i}`, type: 'c4.Relationship', from: `k_${i}`, to: `k_${(i + 1) % count}`, label: 'calls' },
          { id: `cl_${i}`, type: 'uml.CommentLink', from: `com_${i}`, to: `c_${i}` }
        );
        if (diagram === 'c4.dynamic') views.push({ id: `v_${i}`, title: `Dyn ${i}`, diagram, subject: `sys_${i}`, nodeIds: [`sys_${i}`, `c_${i}`, `com_${i}`], edges: [`r_${i}`, `cl_${i}`] });
        else if (diagram === 'c4.component') views.push({ id: `v_${i}`, title: `Com ${i}`, diagram, subject: `c_${i}`, nodeIds: [`c_${i}`, `k_${i}`, `sys_${(i + 1) % count}`] });
        else if (diagram === 'c4.container') views.push({ id: `v_${i}`, title: `Con ${i}`, diagram, subject: `sys_${i}`, nodeIds: [`sys_${i}`, `c_${i}`, `sys_${(i + 1) % count}`] });
        else views.push({ id: `v_${i}`, title: `Stat ${i}`, diagram, ...(diagram === 'c4.context' ? { subject: `sys_${i}` } : {}), nodeIds: [`sys_${i}`, `sys_${(i + 1) % count}`, `com_${i}`] });
      }
    }
    return { schemaVersion: 2, nodes, edges, views };
  };

  const buildMixedOwn = count => {
    const nodes = [], edges = [], views = [];
    for (let i = 0; i < count; i++) {
      nodes.push(
        { id: `p_${i}`, type: 'c4.Person', label: `User ${i}`, props: { description: 'U' } },
        { id: `sys_${i}`, type: 'c4.SoftwareSystem', label: `Sys ${i}`, opensView: `vc_${i}`, props: { description: 'S' } },
        { id: `c_${i}`, type: 'c4.Container', label: `App ${i}`, parent: `sys_${i}`, opensView: `vk_${i}`, props: { description: 'A', technology: 'Node' } },
        { id: `c2_${i}`, type: 'c4.Container', label: `DB ${i}`, parent: `sys_${i}`, props: { description: 'D', technology: 'PG' } },
        { id: `k_${i}`, type: 'c4.Component', label: `Comp ${i}`, parent: `c_${i}`, props: { description: 'K', technology: 'TS' } },
        { id: `dn_${i}`, type: 'c4.DeploymentNode', label: `Host ${i}` },
        { id: `ci_${i}`, type: 'c4.ContainerInstance', parent: `dn_${i}`, props: { container: `c_${i}` } }
      );
      edges.push(
        { id: `r1_${i}`, type: 'c4.Relationship', from: `p_${i}`, to: `c_${i}`, label: 'uses' },
        { id: `r2_${i}`, type: 'c4.Relationship', from: `k_${i}`, to: `c2_${i}`, label: 'queries' }
      );
      views.push(
        { id: `vs_${i}`, title: `Ctx ${i}`, diagram: 'c4.context', subject: `sys_${i}`, nodeIds: [`p_${i}`, `sys_${i}`], nodes: [{ id: `vn1_${i}`, type: 'uml.Comment', label: `Note ${i}` }] },
        { id: `vc_${i}`, title: `Con ${i}`, diagram: 'c4.container', subject: `sys_${i}`, nodeIds: [`sys_${i}`, `c_${i}`, `c2_${i}`, `p_${i}`] },
        { id: `vk_${i}`, title: `Com ${i}`, diagram: 'c4.component', subject: `c_${i}`, nodeIds: [`c_${i}`, `k_${i}`, `c2_${i}`] },
        { id: `vd_${i}`, title: `Dyn ${i}`, diagram: 'c4.dynamic', subject: `sys_${i}`, nodeIds: [`p_${i}`, `c_${i}`, `c2_${i}`], edges: [`r1_${i}`, `r2_${i}`] },
        { id: `vp_${i}`, title: `Dep ${i}`, diagram: 'c4.deployment', nodeIds: [`dn_${i}`, `ci_${i}`], nodes: [{ id: `vn2_${i}`, type: 'uml.Comment', label: `Note2 ${i}` }] }
      );
    }
    return { schemaVersion: 2, nodes, edges, views };
  };

  const measure = fn => {
    fn(); fn();
    const t0 = performance.now();
    fn();
    return performance.now() - t0;
  };

  for (const dg of ['c4.landscape', 'c4.context', 'c4.container', 'c4.component', 'c4.dynamic', 'c4.deployment']) {
    const q = buildSingle(dg, 250), f = buildSingle(dg, 1000);
    const dq = measure(() => validate(q)), df = measure(() => validate(f));
    const ratio = df / Math.max(dq, 1);
    assert.ok(ratio < 9, `${dg} 4x validate() ratio ${ratio.toFixed(2)} (${dq.toFixed(2)}ms -> ${df.toFixed(2)}ms) exceeds linear budget`);
  }

  const mq = buildMixedOwn(80), mf = buildMixedOwn(320);
  const mdq = measure(() => validate(mq)), mdf = measure(() => validate(mf));
  const mRatio = mdf / Math.max(mdq, 1);
  assert.ok(mRatio < 9.5, `mixed+view.nodes 4x validate() ratio ${mRatio.toFixed(2)} (${mdq.toFixed(2)}ms -> ${mdf.toFixed(2)}ms) exceeds linear budget`);

  // Cache invalidates cleanly on in-place mutations and matches direct per-view helpers
  const mut = buildMixedOwn(2);
  mut.edges.push({ id: 'r_bad', type: 'c4.Relationship', from: 'k_0', to: 'ci_0', label: 'bad' });
  assert.equal(validate(mut).filter(p => p.rule === 'c4-relationship' && p.ids.includes('r_bad')).length, 1);
  mut.nodes.push({ id: 'c_orphan', type: 'c4.Container', label: 'Orphan', props: { description: 'O', technology: 'X' } });
  assert.ok(validate(mut).some(p => p.rule === 'c4-owner' && p.ids.includes('c_orphan')));
  mut.views[4].nodes.push({ id: 'c_local_orphan', type: 'c4.Component', label: 'LocalOrphan' });
  assert.ok(validate(mut).some(p => p.rule === 'c4-owner' && p.ids.includes('c_local_orphan')));
  assert.ok(c4Problems(mut, mut.views[1]).some(p => p.rule === 'c4-owner' && p.ids.includes('c_orphan')));
  assert.ok(dynProblems(mut, mut.views[3]).some(p => p.rule === 'c4-relationship' && p.ids.includes('r_bad')));
  assert.ok(depProblems(mut, mut.views[4]).some(p => p.rule === 'c4-relationship' && p.ids.includes('r_bad')));
});

test('audit 95 [7]: c4.deployment keeps self-loop c4.Relationship and uml.CommentLink when view.edges is omitted and degF > degT', () => {
  const m = {
    schemaVersion: 2,
    nodes: [
      { id: 'sys', type: 'c4.SoftwareSystem', label: 'Shop' },
      { id: 'api', type: 'c4.Container', label: 'API', parent: 'sys', props: { description: 'API', technology: 'Go' } },
      { id: 'd1', type: 'c4.DeploymentNode', label: 'Primary', props: { technology: 'VM' } },
      { id: 'd2', type: 'c4.DeploymentNode', label: 'Replica', props: { technology: 'VM' } },
      { id: 'i1', type: 'c4.ContainerInstance', label: 'API 1', parent: 'd1', props: { container: 'API' } },
      { id: 'c', type: 'uml.Comment', label: 'Ping loop' },
    ],
    edges: [
      { id: 'ed1', type: 'c4.Relationship', from: 'd2', to: 'i1', label: 'Replicates', props: { technology: 'TLS' } },
      { id: 'ed_loop', type: 'c4.Relationship', from: 'd2', to: 'd2', label: 'Health probe', props: { technology: 'Local' } },
      { id: 'ed_unlabelled', type: 'c4.Relationship', from: 'i1', to: 'i1' },
      { id: 'cl_out', type: 'uml.CommentLink', from: 'c', to: 'd2' },
      { id: 'cl_loop', type: 'uml.CommentLink', from: 'c', to: 'c' },
    ],
    views: [{ id: 'dep', diagram: 'c4.deployment', subject: 'sys', nodeIds: ['d1', 'd2', 'i1', 'c'] }],
  };
  const g = layout(m, 'dep');
  const ids = new Set(g.edges.map(e => e.id));
  assert.ok(ids.has('ed_loop'), 'degF > degT self-loop laid out');
  assert.ok(ids.has('ed_unlabelled'), 'lone instance self-loop laid out');
  assert.ok(ids.has('cl_loop'), 'degF > degT comment self-loop laid out');
  assert.match(svgOf(g), /Health probe/);
  assert.match(describe(m, 'dep'), /Health probe/);
  const errs = validate(m).filter(p => p.rule === 'c4-label').flatMap(p => p.ids);
  assert.ok(errs.includes('ed_unlabelled'), 'validate() flags unlabelled deployment self-loop');
});
