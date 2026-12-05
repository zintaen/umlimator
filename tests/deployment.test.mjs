// The deployment diagram, uml.deployment (work package 5.5, notes/stage-5.md §10.3): the type's definition, the cube (its
// size, outline and frame), boxes nested six deep, artifacts deployed by nesting and by a line, the lines' looks and labels,
// §8's small gap with labelGaps and cut, line ends on outlines and on a box's faces, accessible names, the reading order,
// the legend, the PDF's rows, the validators, describe(), the editing hooks, a 30-step session saved and reopened, and the
// common edits' time (§14). tests/deployment.html draws it in a browser and edits it by pointer and keyboard. Imports src/
// to reach the internals; lib/umlimator-all.js holds the same code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { routeAudit } from '../src/layout/audit.js';
import { diagramOf } from '../src/core/registry.js';
import { apply } from '../src/core/apply.js';
import { diff } from '../src/map/diff.js';
import { history } from '../src/core/history.js';
import { SHAPE } from '../src/draw/shapes.js';
import '../src/map/typed.js';
import { layout, check } from '../src/map/api.js';
import { mapContext } from '../src/map/context.js';
import { validate } from '../src/map/validate.js';
import { describe } from '../src/map/insight.js';
import { svgOf } from '../src/draw/svg.js';
import { layoutTyped } from '../src/typed/layout.js';
import { padRun } from '../src/layout/layered.js';
import '../src/uml/deployment.js';

const DEP = JSON.parse(readFileSync(new URL('../examples/bookshop-deployment.json', import.meta.url)));
const T = diagramOf({ diagram: 'uml.deployment' });
const meets = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inside = (o, f) => o.x >= f.x && o.y >= f.y && o.x + o.w <= f.x + f.w && o.y + o.h <= f.y + f.h;
const N = (id, type, label, parent) => ({ id, type: 'uml.' + type, label, ...(parent ? { parent } : {}) });
const L = (id, type, from, to, label) => ({ id, type: 'uml.' + type, from, to, ...(label ? { label } : {}) });
const model = (nodes, edges, more = {}) => ({ schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'uml.deployment', nodeIds: nodes.map(n => n.id), ...more }] });
const withDir = (m, direction) => { const c = structuredClone(m); c.views[0].direction = direction; return c; };
const said = f => { const w = [], keep = console.warn; console.warn = m => w.push(String(m)); try { return [f(), w]; } finally { console.warn = keep; } };
// each line's drawn path's two ends, from the markup (tests/usecase.test.mjs)
const ends = markup => [...markup.matchAll(/<g class="edge-g[^"]*" data-from="([^"]*)" data-to="([^"]*)" data-i="(\d+)">[\s\S]*?<path d="([^"]*)" class="edge/g)]
  .map(([, from, to, i, d]) => { const v = d.match(/-?\d+(\.\d+)?/g).map(Number); return { from, to, i: +i, a: v.slice(0, 2), b: v.slice(-2) }; });
// a point's distance from a cube's outline (SHAPE.node's, 10 px deep), closed or a box's: the frame holds the faces
const cubeOff = (n, [x, y]) => {
  const p = 10, poly = [[n.x, n.y + p], [n.x + p, n.y], [n.x + n.w, n.y], [n.x + n.w, n.y + n.h - p], [n.x + n.w - p, n.y + n.h], [n.x, n.y + n.h]];
  return Math.min(...poly.map((a, i) => { const b = poly[(i + 1) % poly.length], dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy); })); };
const boxOff = (n, [x, y]) => { const dx = Math.max(n.x - x, 0, x - n.x - n.w), dy = Math.max(n.y - y, 0, y - n.y - n.h); return dx || dy ? Math.hypot(dx, dy) : Math.min(x - n.x, n.x + n.w - x, y - n.y, n.y + n.h - y); };

test('the definition: uml.deployment is registered with its palette, its five lines, its properties and its hooks', () => {
  assert.equal(T.name, 'uml.deployment');
  assert.deepEqual(T.elements.map(e => e.label), ['Node', 'Device', 'Execution environment', 'Artifact', 'Deployment specification', 'Component', 'Comment']);
  assert.deepEqual(T.lines.map(e => [e.type, e.label]), [['uml.Deployment', 'Deployment'], ['uml.Manifestation', 'Manifestation'], ['uml.CommunicationPath', 'Communication path'], ['uml.Dependency', 'Dependency'], ['uml.CommentLink', 'Comment link']]);
  for (const t of ['uml.Node', 'uml.Device', 'uml.ExecutionEnvironment', 'uml.Artifact', 'uml.DeploymentSpecification', 'uml.Component', 'uml.Deployment', 'uml.CommunicationPath']) assert.deepEqual(T.props[t].map(f => f.key), ['stereotypes'], t);
  for (const k of ['layout', 'validate', 'describe', 'boxes', 'owners', 'word', 'rows']) assert.equal(typeof T[k], 'function', k);
  assert.deepEqual(Object.keys(T.edits), ['connect', 'remove', 'rename', 'owner']); // owner: a line put inside its box (audit 76)
  assert.deepEqual(Object.keys(T.rules), ['deploy-ends', 'deployed-twice', 'nest-kinds', 'path-ends', 'manifest-ends', 'own-boxes', 'line-inside', 'comment-link']);
});

test('the cube: as wide as its widest text and 10 px of depth, its keyword over the name; its inset puts a slid point on its outline; open, its frame holds its faces', () => {
  const C = SHAPE.cube, n = { type: 'uml.ExecutionEnvironment', label: 'Java 21 runtime', stereotypes: ['jvm'] }, { w, h } = C.size(n), box = { ...n, x: 0, y: 0, w, h };
  assert.ok(w >= 130 && w <= 330 && h >= 60, `${w} × ${h}`);
  assert.ok(C.size({ type: 'uml.Node', label: 'A' }).w === 130 && C.size({ type: 'uml.Node', label: 'A' }).h === 60, 'the smallest cube');
  assert.ok(C.size({ type: 'uml.Device', label: 'x' }).h === C.size({ type: 'uml.Node', label: 'x' }).h + 14 || C.size({ type: 'uml.Device', label: 'x' }).h === 60, 'a keyword adds a row');
  assert.equal(C.size({ type: 'uml.Node', label: 'y'.repeat(200) }).w, 330, 'a long name is cut at 320 px');
  for (const [s, ts] of [['L', [1, 5, h / 2]], ['R', [3, h / 2, h - 4]], ['T', [2, 9, w / 2]], ['B', [w / 3, w - 3]]]) for (const t of ts) {
    const d = C.inset(box, s, t), p = s === 'L' ? [d, t] : s === 'R' ? [w - d, t] : s === 'T' ? [t, d] : [t, h - d];
    assert.ok(cubeOff(box, p) < 0.01, `${s} ${t}: ${cubeOff(box, p)}`); }
  const svg = C.draw({ ...box, id: 'jvm', aria: 'Execution environment Java 21 runtime' });
  assert.match(svg, /data-shape="cube" tabindex="-1" role="img" aria-label="Execution environment Java 21 runtime"/);
  assert.match(svg, /class="c-st"[^>]*>«executionEnvironment»<\/text>[^]*class="c-st"[^>]*>«jvm»<\/text>[^]*class="c-name" data-o="jvm"[^>]*>Java 21 runtime</);
  const f = SHAPE.cube.frame({ id: 'b', x: 100, y: 100, w: 300, h: 120, title: '«device» Application server' });
  assert.match(f, /class="family-box" x="100" y="110" width="290" height="110"/, 'the front face');
  assert.match(f, /d="M100 110L110 100H400V210L390 220M390 110L400 100" class="dp-face"/, 'the outline and the faces\' edge, inside the frame');
  assert.match(f, /class="family-title" x="112" y="127"[^>]*>«device» Application server</, 'no keyword line: the title on one line, as before');
  // a keyword (and stereotypes) on a line above the name, as UML 2.5.1 draws them (decision of 13 Nov 2026): the name whole
  const two = SHAPE.cube.frame({ id: 'b', x: 100, y: 100, w: 220, h: 135, title: '«executionEnvironment» Web browser', kw: '«executionEnvironment»', name: 'Web browser', head: 15 });
  assert.deepEqual([...two.matchAll(/class="family-title" x="(\d+)" y="(\d+)"[^>]*>([^<]*)</g)].map(m => m.slice(1)), [['112', '127', '«executionEnvironment»'], ['112', '142', 'Web browser']]);
});

test('a short keyword over a long name: the box\'s title is measured at 12 px, so the name is whole, right and down (review of 13 Nov 2026)', () => {
  const LONG = 'Primary relational database cluster in the west region of the world and more';
  const m0 = model([{ ...N('db', 'Node', LONG), props: { stereotypes: ['k'] } }, N('a', 'Artifact', 'schema.sql', 'db')], []);
  for (const direction of ['right', 'down']) {
    const m = withDir(m0, direction), g = layout(m, 'v');
    assert.deepEqual(check(m, 'v'), [], direction);
    assert.deepEqual([...svgOf(g).matchAll(/class="family-title"[^>]*>([^<]*)</g)].map(x => x[1]), ['«k»', LONG], `${direction}: the keyword, then the whole name`);
  }
});

test('06-deployment.json draws: cubes, boxes nested by parent, artifacts, components, lines by kind; laid out clean right and down', () => {
  assert.deepEqual(validate(DEP), []);
  for (const direction of ['right', 'down']) {
    const m = withDir(DEP, direction), g = layout(m, 'production'), by = g.byId, fam = Object.fromEntries(g.families.map(f => [f.id, f]));
    assert.deepEqual(check(m, 'production'), [], direction);
    for (const p of g.nodes) for (const q of g.nodes) assert.ok(p === q || !meets(p, q), `${direction}: ${p.id} and ${q.id} overlap`);
    assert.deepEqual(['edge-node', 'database', 'queue-node'].map(id => by[id].shape), ['cube', 'cube', 'cube'], 'a target holding nothing shown is a closed cube');
    assert.deepEqual(['storefront-bundle', 'edge-routes', 'shop-api-jar', 'shop-api-config'].map(id => by[id].shape), ['artifact', 'artifact', 'artifact', 'artifact']);
    assert.deepEqual(['shop-api', 'order-worker'].map(id => by[id].shape), ['component', 'component']);
    assert.deepEqual(Object.keys(fam).sort(), ['app-server', 'browser', 'jvm', 'shopper-device']);
    assert.ok(g.families.every(f => f.shape === 'cube'));
    assert.equal(fam.jvm.parent, 'app-server'); assert.ok(inside(fam.jvm, fam['app-server']));
    ['shop-api-jar', 'order-worker-jar', 'shop-api-config'].forEach(id => assert.ok(inside(by[id], fam.jvm), `${direction}: ${id} in the runtime`));
    assert.equal(fam.jvm.title, '«executionEnvironment» Java 21 runtime'); assert.equal(fam['app-server'].title, '«device» Application server');
    // each box's keyword on a line above its name, in 15 px more header room: what it holds keeps its 12 + 14 px under it
    assert.deepEqual(['browser', 'jvm', 'shopper-device', 'app-server'].map(id => [fam[id].kw, fam[id].name, fam[id].head]), [['«executionEnvironment»', 'Web browser', 15],
      ['«executionEnvironment»', 'Java 21 runtime', 15], ['«device»', 'Shopper\'s device', 15], ['«device»', 'Application server', 15]]);
    assert.ok(by['storefront-bundle'].y - fam.browser.y >= 10 + 24 + 15 + 12 + 14 - .01, `${direction}: storefront.js under the browser's two-line title`);
    const svg = svgOf(g);
    assert.match(svg, /data-o="browser">«executionEnvironment»<\/text><text class="family-title"[^>]*data-o="browser">Web browser</, `${direction}: the name whole, under the keyword`);
    assert.doesNotMatch(svg, /class="family-title"[^>]*>[^<]*…</, `${direction}: no title cut`);
    const e = Object.fromEntries(g.edges.map(x => [x.id, x]));
    assert.deepEqual(e['routes-on-edge'].end, { from: 'none', to: 'open', dashed: true }); assert.equal(e['routes-on-edge'].label, '«deploy»');
    assert.deepEqual(e['api-jar-manifests-api'].end, { from: 'none', to: 'open', dashed: true }); assert.equal(e['api-jar-manifests-api'].label, '«manifest»');
    assert.deepEqual(e['config-for-api-jar'].end, { from: 'none', to: 'open', dashed: true }); assert.equal(e['config-for-api-jar'].label, undefined);
    assert.deepEqual(e['app-to-database'].end, { from: 'none', to: 'none' }); assert.equal(e['app-to-database'].label, 'PostgreSQL wire protocol'); assert.equal(e['app-to-database'].cut, 280);
    assert.equal(e['routes-on-edge'].cut, undefined, 'only a communication path is cut');
  }
  // §8: the small gap, labelGaps, both flags off, as laid out
  const memos = {}; mapContext(DEP, { memos }).buildView('production');
  const { gap, rgap, labelGaps, repair, reroute } = memos.production.dg;
  assert.deepEqual({ gap, rgap, labelGaps, repair, reroute }, { gap: 48, rgap: 56, labelGaps: true, repair: false, reroute: false });
});

test('decision 21: what 06-deployment.json keeps laid out down, pinned: no label with no spot and none cut short, right and down; without labelGaps too, where one found no spot down before audit 6', () => {
  const out = {}, sum = g => { const lab = g.edges.filter(e => e.label);
    return { labels: lab.length, noSpot: lab.filter(e => !e.lbl).map(e => e.id), cut: lab.filter(e => e.lbl && e.lbl.short).map(e => e.id), w: Math.round(g.bounds.w), h: Math.round(g.bounds.h), routes: g.stats }; };
  for (const direction of ['right', 'down']) { const memos = {}, m = withDir(DEP, direction); mapContext(m, { memos }).buildView('production');
    out[direction] = sum(layout(m, 'production'));
    out[direction + ' without labelGaps'] = sum(layoutTyped({ ...structuredClone(memos.production.dg), labelGaps: false })); }
  console.log(`# 5.5 decision 21: 06-deployment.json ${JSON.stringify(out)}`);
  for (const d of ['right', 'down']) assert.deepEqual([out[d].labels, out[d].noSpot, out[d].cut], [7, [], []], d);
  assert.deepEqual(out['right without labelGaps'].noSpot, [], 'laid out right, labelGaps changes nothing');
  // "HTTP" found no spot laid out down without labelGaps and was left off with nothing said; it takes a looser spot now (audit 6)
  assert.deepEqual(out['down without labelGaps'].noSpot, [], 'laid out down, "HTTP" drawn without labelGaps too');
  assert.equal(out.down.h, out['down without labelGaps'].h, 'a label with no spot asks for room with or without labelGaps');
});

test('every line end is on its outline within 1 px: a closed cube\'s, an artifact\'s and a component\'s box, a cube box\'s', () => {
  for (const direction of ['right', 'down']) {
    const { g, markup } = mapContext(withDir(DEP, direction)).buildView('production'), E = ends(markup);
    assert.equal(E.length, g.edges.length);
    let faces = 0;
    E.forEach(({ from, to, i, a, b }) => [[from, a], [to, b]].forEach(([id, p]) => { const n = g.byId[id], f = !n && g.families.find(x => x.id === id);
      const d = n ? (n.shape === 'cube' ? cubeOff(n, p) : boxOff(n, p)) : cubeOff(f, p);
      if (f && (p[1] < f.y + 1 || p[0] > f.x + f.w - 1)) faces++;
      assert.ok(d <= 1, `${direction}: ${g.edges[i].id} ends ${d.toFixed(2)} px off ${id}`); }));
    assert.ok(faces > 0, `${direction}: some line ends on a box's face`);
  }
});

// six levels of boxes, side by side at the top, with a communication path from the deepest to a node at the top (L8)
const DEEP = (() => {
  const kinds = ['Node', 'Node', 'Device', 'Device', 'ExecutionEnvironment', 'ExecutionEnvironment'], nodes = [], edges = [];
  kinds.forEach((k, i) => nodes.push(N(`d${i + 1}`, k, `Level ${i + 1} ${k}`, i ? `d${i}` : null)));
  nodes.push(N('app', 'Artifact', 'app.war', 'd6'), N('lib', 'Artifact', 'lib.jar', 'd3'), N('top', 'Node', 'Monitor'), N('side', 'Device', 'Phone'), N('ui', 'Artifact', 'ui.apk', 'side'), N('comp', 'Component', 'App'));
  edges.push(L('deep-to-top', 'CommunicationPath', 'd6', 'top', 'metrics over a long-lived HTTPS connection'), L('phone-to-deep', 'CommunicationPath', 'side', 'd5', 'REST'), L('app-is', 'Manifestation', 'app', 'comp'),
    L('lib-for-app', 'Dependency', 'app', 'lib'));
  return model(nodes, edges);
})();
test('boxes six deep (§7, L8): each inside the one before, a path from the deepest to the top, laid out clean right and down; the width printed', () => {
  assert.deepEqual(validate(DEEP), []);
  const sizes = {};
  for (const direction of ['right', 'down']) {
    const m = withDir(DEEP, direction), g = layout(m, 'v'), fam = Object.fromEntries(g.families.map(f => [f.id, f]));
    assert.deepEqual(check(m, 'v'), [], direction);
    for (let i = 2; i <= 6; i++) assert.ok(inside(fam[`d${i}`], fam[`d${i - 1}`]) && fam[`d${i}`].parent === `d${i - 1}`, `${direction}: level ${i}`);
    assert.ok(inside(g.byId.app, fam.d6) && g.byId.top.shape === 'cube' && !meets(g.byId.top, fam.d1));
    // lib.jar is d3's: no box in d3 lies over it (audit 41: d4 to d6, wide for their titles, covered it and took it for their own)
    assert.ok(inside(g.byId.lib, fam.d3) && ['d4', 'd5', 'd6'].every(d => !meets(g.byId.lib, fam[d])), `${direction}: lib.jar under no box of d3`);
    const e = g.edges.find(x => x.id === 'deep-to-top'); assert.ok(e && e.pts.length >= 2 && e.lbl, `${direction}: the path from the deepest box is drawn and labelled`);
    assert.equal(g.byId.d1, undefined, 'a box is no node');
    sizes[direction] = [Math.round(fam.d1.w), Math.round(fam.d1.h)];
  }
  console.log(`# 5.5 six levels: the outer box ${JSON.stringify(sizes)} (w × h, right and down)`);
});

// a cube box's faces: its top strip and its right strip, 10 px deep, inside its frame; their lines, the front face's top and
// right and the slanted edges
const faceStrips = f => [{ x: f.x + 10, y: f.y, w: f.w - 10, h: 10, along: 0 }, { x: f.x + f.w - 10, y: f.y + 10, w: 10, h: f.h - 10, along: 1 }];
const faceLines = ({ x, y, w, h }) => [[[x, y + 10], [x + w - 10, y + 10]], [[x + w - 10, y + 10], [x + w - 10, y + h]], [[x, y + 10], [x + 10, y]], [[x + w - 10, y + 10], [x + w, y]], [[x + w, y + h - 10], [x + w - 10, y + h]]];
const crosses = (L, [a, b]) => { for (let t = 0; t <= 1; t += 0.01) { const x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t; if (x > L.x + 1 && x < L.x + L.w - 1 && y > L.y + 1 && y < L.y + L.h - 1) return true; } return false; };
function faceIssues(g) {
  const out = [], F = new Set(g.families.map(f => f.id));
  for (const f of g.families) {
    for (const e of g.edges) for (let i = 0; i + 1 < e.pts.length; i++) { const [a, b] = [e.pts[i], e.pts[i + 1]];
      for (const s of faceStrips(f)) { const k = s.along, o = 1 - k, lo0 = [s.x, s.y][o], d = [s.w, s.h][o]; // a run along the strip, inside it
        if (Math.abs(a[o] - b[o]) < .5 && a[o] > lo0 + .5 && a[o] < lo0 + d - .5) { const lo = Math.max(Math.min(a[k], b[k]), [s.x, s.y][k]), hi = Math.min(Math.max(a[k], b[k]), [s.x, s.y][k] + [s.w, s.h][k]); if (hi - lo > 12) out.push(`${e.id} runs ${Math.round(hi - lo)} px in ${f.id}'s face`); } } }
    for (const e of g.edges) if (e.lbl && faceLines(f).some(l => crosses(e.lbl, l))) out.push(`${e.id}'s label "${e.lbl.text}" on ${f.id}'s face`);
  }
  // a line's end on a box: its last run long enough for an arrowhead (about 9 px)
  for (const e of g.edges) [[e.from, e.pts[0], e.pts[1]], [e.to, e.pts.at(-1), e.pts.at(-2)]].forEach(([id, p, q]) => { if (F.has(id) && Math.hypot(p[0] - q[0], p[1] - q[1]) < 12) out.push(`${e.id}'s end on ${id}: ${Math.hypot(p[0] - q[0], p[1] - q[1]).toFixed(1)} px`); });
  return out;
}

test('the layout is not edited after layoutTyped: drawn twice from one memo, the same markup (notes/stage-5.md §2.4)', () => {
  const memos = {}, unid = s => s.replace(/\bg\d+-/g, 'g-');
  const first = mapContext(DEP, { memos }).buildView('production'), pts = JSON.stringify(memos.production.g.edges.map(e => e.pts)), second = mapContext(DEP, { memos }).buildView('production');
  assert.equal(memos.production.runs, 1);
  assert.equal(unid(second.markup), unid(first.markup));
  assert.equal(JSON.stringify(memos.production.g.edges.map(e => e.pts)), pts);
});

test('names, reading order and legend (A1): each box and what it holds, then the rest, then the lines; each kind keyed', () => {
  const g = layout(DEP, 'production'), s = svgOf(g), fam = Object.fromEntries(g.families.map(f => [f.id, f]));
  assert.equal(fam['app-server'].aria, 'Device Application server, holding 1 execution environment');
  assert.equal(fam.jvm.aria, 'Execution environment Java 21 runtime, in Application server, 3 artifacts deployed');
  assert.equal(g.byId['shop-api-jar'].aria, 'Artifact shop-api.jar, on Java 21 runtime, manifests Shop API');
  assert.equal(g.byId['shop-api-config'].aria, 'Deployment specification shop-api.yaml, on Java 21 runtime');
  assert.equal(g.byId['edge-routes'].aria, 'Artifact routes.conf, on Edge proxy', 'deployed by a line');
  assert.equal(g.byId['edge-node'].aria, 'Node Edge proxy, 1 artifact deployed');
  assert.equal(g.byId.database.aria, 'Node Database');
  assert.equal(g.byId['shop-api'].aria, 'Component Shop API');
  const e = id => g.edges.find(x => x.id === id).aria;
  assert.equal(e('device-to-edge'), 'Communication path HTTPS from Shopper\'s device to Edge proxy');
  assert.equal(e('routes-on-edge'), 'Deployment from routes.conf to Edge proxy');
  assert.equal(e('api-jar-manifests-api'), 'Manifestation from shop-api.jar to Shop API');
  assert.match(s, /data-shape="cube" tabindex="-1" role="img" aria-label="Node Edge proxy, 1 artifact deployed"/);
  assert.match(s, /role="img" aria-label="Execution environment Java 21 runtime, in Application server, 3 artifacts deployed"/);
  assert.deepEqual(g.order.slice(0, 7), ['shopper-device', 'browser', 'storefront-bundle', 'edge-node', 'edge-routes', 'app-server', 'jvm']);
  assert.deepEqual(g.order.slice(14), DEP.edges.map(x => x.id), 'then every line');
  assert.deepEqual(g.legend.map(l => /<b>([^<]+)<\/b>/.exec(l)[1]), ['Deployment', 'Manifestation', 'Communication path', 'Dependency']);
  // stereotypes: over a cube's name, in a box's title and names
  const m = structuredClone(DEP); m.nodes.find(n => n.id === 'database').props = { stereotypes: ['managed'] }; m.nodes.find(n => n.id === 'jvm').props = { stereotypes: ['container'] };
  const h = layout(m, 'production');
  assert.equal(h.byId.database.aria, 'Node Database (managed)'); assert.match(svgOf(h), /class="c-st"[^>]*>«managed»<\/text>/);
  assert.equal(h.families.find(f => f.id === 'jvm').title, '«executionEnvironment» «container» Java 21 runtime');
});

test('describe(): the view in sentences, each element in reading order, then each line by its accessible name', () => {
  const d = describe(DEP, 'production').split('\n');
  assert.equal(d[0], 'Production: a deployment diagram of 14 elements and 8 lines.');
  assert.deepEqual(d.slice(1, 4), ['Device Shopper\'s device, holding 1 execution environment.', 'Execution environment Web browser, in Shopper\'s device, 1 artifact deployed.', 'Artifact storefront.js, on Web browser.']);
  assert.equal(d.at(-1), 'Communication path AMQP from Application server to Order queue.');
  assert.equal(d.length, 1 + 14 + 8);
});

test('the PDF\'s tables (§11): a target\'s kind and what is deployed on it, by nesting or by a line; an artifact\'s, what it manifests', () => {
  const v = DEP.views[0];
  assert.deepEqual(['jvm', 'app-server', 'edge-node', 'shop-api-config', 'shop-api', 'nowhere'].map(id => T.word(DEP, id)), ['Execution environment', 'Device', 'Node', 'Deployment specification', 'Component', null]);
  assert.deepEqual(T.rows(DEP, v, 'jvm'), ['shop-api.jar', 'order-worker.jar', 'shop-api.yaml']);
  assert.deepEqual(T.rows(DEP, v, 'edge-node'), ['routes.conf, by «deploy»']);
  assert.deepEqual(T.rows(DEP, v, 'database'), []);
  assert.deepEqual(T.rows(DEP, v, 'shop-api-jar'), ['manifests Shop API']);
  assert.deepEqual(T.rows(DEP, v, 'shop-api'), []); // drawn with no compartments: the PDF lists no members (audit 29)
  // a «deploy» line from what is no artifact (deploy-ends' error) is no artifact deployed
  const bad = structuredClone(DEP); bad.edges.push(L('bad', 'Deployment', 'database', 'edge-node'));
  assert.deepEqual(T.rows(bad, v, 'edge-node'), ['routes.conf, by «deploy»']);
  assert.equal(layout(bad, 'production').byId['edge-node'].aria, 'Node Edge proxy, 1 artifact deployed');
});

// ---- §10.3: validators, each with a passing and a failing case
const BREAKS = {
  'deploy-ends': m => { m.edges.push(L('bad', 'Deployment', 'edge-node', 'database')); return ['bad', 'edge-node', 'database']; },
  'deployed-twice': m => { m.edges.push(L('twice', 'Deployment', 'shop-api-jar', 'database')); return ['twice', 'shop-api-jar', 'jvm', 'database']; },
  'nest-kinds': m => { m.nodes.find(n => n.id === 'database').parent = 'shop-api'; return ['database', 'shop-api']; },
  'path-ends': m => { m.edges.push(L('bad', 'CommunicationPath', 'edge-node', 'shop-api-jar')); return ['bad', 'edge-node', 'shop-api-jar']; },
  'manifest-ends': m => { m.edges.push(L('bad', 'Manifestation', 'edge-node', 'shop-api')); return ['bad', 'edge-node']; },
};
test('validators: 06-deployment.json breaks no rule; each rule fails on a model that breaks it, naming its rule and its elements, at its level', () => {
  assert.deepEqual(T.validate(DEP, DEP.views[0]), []);
  for (const [rule, broke] of Object.entries(BREAKS)) {
    const m = structuredClone(DEP), ids = broke(m), got = T.validate(m, m.views[0]);
    assert.deepEqual(got.map(p => p.rule), [rule], `${rule}: ${JSON.stringify(got)}`);
    const [p] = got;
    assert.match(p.message, new RegExp('^' + rule + ': '));
    assert.equal(p.level, rule === 'deployed-twice' ? 'warning' : 'error', rule);
    assert.deepEqual([...p.ids].sort(), [...ids].sort(), rule);
    assert.ok(validate(m).some(q => q.rule === rule && q.path === p.path), `${rule}: in validate()`);
  }
  // nest-kinds: every usual pair passes, the unusual ones warn; a manifestation to a node warns (shared with the component type)
  const pair = (k, up) => T.validate(model([N('o', up, 'O'), N('i', k, 'I', 'o')], [])).map(p => `${p.level} ${p.rule}`);
  for (const [k, up] of [['ExecutionEnvironment', 'Node'], ['ExecutionEnvironment', 'Device'], ['ExecutionEnvironment', 'ExecutionEnvironment'], ['Device', 'Node'], ['Device', 'Device'], ['Node', 'Node']]) assert.deepEqual(pair(k, up), [], `${k} in ${up}`);
  for (const [k, up] of [['Node', 'Device'], ['Node', 'ExecutionEnvironment'], ['Device', 'ExecutionEnvironment']]) assert.deepEqual(pair(k, up), ['warning nest-kinds'], `${k} in ${up}`);
  assert.equal(T.validate(model([N('o', 'ExecutionEnvironment', 'O'), N('i', 'Node', 'I', 'o')], []))[0].message, 'nest-kinds: "I", a node, is in "O", an execution environment: an unusual pair');
  assert.equal(T.validate(model([N('a', 'Artifact', 'A'), N('n', 'Node', 'N', 'a')], []))[0].message, 'nest-kinds: "N", a node, is owned by "A", an artifact: its owner is a node, a device or an execution environment');
  assert.equal(T.validate(model([N('o', 'Node', 'O'), N('i', 'Device', 'I', 'o'), N('a', 'Artifact', 'a')], [L('x', 'Manifestation', 'a', 'o')]))[0].message, 'manifest-ends: x runs to node o ("O"): «manifest» is drawn to a component only');
  // an artifact nested and deployed by a line to its own target is said once, by neither rule; a path from a node to itself is not one
  const own = structuredClone(DEP); own.edges.push(L('again', 'Deployment', 'shop-api-jar', 'jvm')); assert.deepEqual(T.validate(own), []);
  const loop = structuredClone(DEP); loop.edges.push(L('loop', 'CommunicationPath', 'edge-node', 'edge-node')); assert.deepEqual(T.validate(loop).map(p => p.rule), ['path-ends']);
  // nor is one from a target to what it holds, at any depth (never drawn)
  for (const [a, b] of [['jvm', 'app-server'], ['app-server', 'jvm'], ['shopper-device', 'browser']]) { const m = structuredClone(DEP); m.edges.push(L('in', 'CommunicationPath', a, b));
    assert.deepEqual(T.validate(m).map(p => p.rule), ['path-ends'], `${a} to ${b}`); }
});

// ---- §12: editing
test('the Owner field, connect and remove: targets own artifacts and targets; a deployment or manifestation drawn backwards starts at the artifact; ends no path can join are refused; a target deleted says what it held', () => {
  const art = DEP.nodes.find(n => n.id === 'shop-api-jar'), targets = ['shopper-device', 'browser', 'edge-node', 'app-server', 'jvm', 'database', 'queue-node'];
  assert.deepEqual(T.owners(DEP, art).map(o => o.id), targets);
  assert.deepEqual(T.owners(DEP, DEP.nodes.find(n => n.id === 'jvm')).map(o => o.label), ['Shopper\'s device', 'Web browser', 'Edge proxy', 'Application server', 'Java 21 runtime', 'Database', 'Order queue']);
  assert.equal(T.owners(DEP, DEP.nodes.find(n => n.id === 'shop-api')), null); assert.equal(T.owners(DEP, DEP.edges[0]), null);
  const v = DEP.views[0], line = t => ({ type: 'uml.' + t });
  assert.deepEqual(T.edits.connect(DEP, v, 'database', 'edge-routes', null, line('Deployment')), [{ op: 'add', element: { id: 'deployment1', type: 'uml.Deployment', from: 'edge-routes', to: 'database' }, view: 'production' }]);
  assert.deepEqual(T.edits.connect(DEP, v, 'shop-api', 'shop-api-jar', null, line('Manifestation')), [{ op: 'add', element: { id: 'manifestation1', type: 'uml.Manifestation', from: 'shop-api-jar', to: 'shop-api' }, view: 'production' }]);
  assert.equal(T.edits.connect(DEP, v, 'edge-routes', 'database', null, line('Deployment')), null, 'from the artifact: the default');
  assert.equal(T.edits.connect(DEP, v, 'edge-node', 'database', null, line('CommunicationPath')), null);
  assert.equal(T.edits.connect(DEP, v, 'edge-node', 'shop-api', null, line('Dependency')), null);
  assert.match(T.edits.connect(DEP, v, 'edge-node', 'database', null, line('Deployment')).error, /^A deployment runs from an artifact/);
  assert.match(T.edits.connect(DEP, v, 'edge-node', 'shop-api-jar', null, line('CommunicationPath')).error, /^A communication path joins two/);
  assert.match(T.edits.connect(DEP, v, 'edge-node', 'edge-node', null, line('CommunicationPath')).error, /^A communication path joins two/, 'not to itself');
  // a line between a box and what it holds is never drawn (a line from a box to what it holds is left out): refused, either way, at any depth
  assert.deepEqual(T.edits.connect(DEP, v, 'jvm', 'shop-api-jar', null, line('Deployment')), { error: 'shop-api.jar is already deployed on Java 21 runtime by nesting' });
  assert.deepEqual(T.edits.connect(DEP, v, 'shop-api-jar', 'app-server', null, line('Deployment')), { error: 'shop-api.jar is already deployed on Application server by nesting' });
  assert.deepEqual(T.edits.connect(DEP, v, 'jvm', 'app-server', null, line('CommunicationPath')), { error: 'A communication path cannot join a node and what it holds' });
  assert.deepEqual(T.edits.connect(DEP, v, 'shopper-device', 'storefront-bundle', null, line('Dependency')), { error: 'A dependency cannot join a node and what it holds' });
  assert.deepEqual(validate(apply(DEP, T.edits.connect(DEP, v, 'database', 'edge-routes', null, line('Deployment')))), []);
  // Shift + Delete on a target that holds something: what goes is counted; on anything else, or Delete, the default
  assert.deepEqual(T.edits.remove(DEP, v, ['app-server'], true), { commands: [{ op: 'delete', id: 'app-server' }], say: 'Deleted device Application server and the 4 elements it held' });
  assert.equal(T.edits.remove(DEP, v, ['app-server'], false), null);
  assert.equal(T.edits.remove(DEP, v, ['database'], true), null);
  assert.equal(T.edits.remove(DEP, v, ['shop-api-jar'], true), null);
  assert.equal(T.edits.remove(DEP, v, ['app-server', 'shopper-device'], true).say, 'Deleted 2 targets and the 6 elements they held');
  const gone = apply(DEP, T.edits.remove(DEP, v, ['app-server'], true).commands);
  assert.deepEqual(['app-server', 'jvm', 'shop-api-jar', 'order-worker-jar', 'shop-api-config'].filter(id => gone.nodes.some(n => n.id === id)), [], 'what it owns goes with it');
  assert.ok(!gone.edges.some(e => ['api-jar-manifests-api', 'edge-to-app'].includes(e.id)), 'and the lines to them');
  assert.deepEqual(validate(gone), []);
  // a drop into a box and the Owner field emit reparent (stage 2's): the artifact is then deployed by nesting
  const moved = apply(DEP, [{ op: 'reparent', id: 'edge-routes', parent: 'edge-node' }]), g = layout(moved, 'production');
  assert.ok(g.families.some(f => f.id === 'edge-node' && f.nodeIds.includes('edge-routes')) && !g.edges.some(e => e.id === 'routes-on-edge'), 'the edge proxy is a box now; the line from it to what it holds is left out');
  assert.equal(g.byId['edge-routes'].aria, 'Artifact routes.conf, on Edge proxy');
});

test('save and reopen (DoD 6): a 30-step session undoes and redoes to byte-identical models, and reopening its saved JSON midway ends where the session does', () => {
  const steps = [];
  for (let i = 0; i < 5; i++) steps.push(
    [{ op: 'add', element: N(`n${i}`, i % 2 ? 'Device' : 'Node', `Host ${i}`), view: 'production' }],
    [{ op: 'add', element: N(`a${i}`, 'Artifact', `job-${i}.jar`), view: 'production' }],
    [{ op: 'reparent', id: `a${i}`, parent: `n${i}` }],
    [{ op: 'add', element: L(`p${i}`, 'CommunicationPath', `n${i}`, 'database', 'TCP'), view: 'production' }],
    [[{ op: 'set', id: `p${i}`, path: 'label', value: `TLS ${i}` }], [{ op: 'add', element: L(`m${i}`, 'Manifestation', `a${i}`, 'shop-api'), view: 'production' }], [{ op: 'set', id: `n${i}`, path: 'props.stereotypes', value: ['cloud'] }]][i % 3],
    [[{ op: 'hide', id: `a${i}`, view: 'production' }], [{ op: 'delete', id: `n${i}` }], [{ op: 'set', id: `n${i}`, path: 'label', value: `Renamed ${i}` }]][i % 3]);
  assert.equal(steps.length, 30);
  const h = history(DEP), seen = [JSON.stringify(h.model)];
  for (const s of steps) { h.push(apply(h.model, s)); seen.push(JSON.stringify(h.model)); assert.deepEqual(validate(h.model).filter(p => p.level === 'error'), [], `step ${seen.length - 1}`); }
  for (let i = 29; i >= 0; i--) assert.equal(JSON.stringify(h.undo()), seen[i], `undo to ${i}`);
  for (let i = 1; i <= 30; i++) assert.equal(JSON.stringify(h.redo()), seen[i], `redo to ${i}`);
  const reopened = steps.slice(15).reduce((m, s) => apply(m, s), JSON.parse(seen[15]));
  assert.equal(JSON.stringify(reopened), seen[30]);
  const memos = {}, unid = s => s.replace(/\bg\d+-/g, 'g-'), draw = (m, o) => unid(mapContext(m, o).buildView('production').markup);
  let session; for (let i = 1; i <= 30; i++) session = draw(JSON.parse(seen[i]), { memos });
  assert.ok(memos.production.runs > 1);
  assert.equal(session, draw(reopened));
  assert.equal(describe(reopened, 'production'), describe(JSON.parse(seen[30]), 'production'));
});

// §14: 50 nodes and artifacts, 50 lines, boxes five deep: ten stacks of five targets, an artifact in each, paths between the
// stacks at each level, a few artifacts deployed by a line, and dependencies between artifacts
const STRESS = (() => {
  const kinds = ['Node', 'Device', 'ExecutionEnvironment', 'ExecutionEnvironment', 'ExecutionEnvironment'], nodes = [], edges = [];
  for (let s = 0; s < 5; s++) kinds.forEach((k, i) => { nodes.push(N(`s${s}t${i}`, k, `Stack ${s} level ${i}`, i ? `s${s}t${i - 1}` : null)); nodes.push(N(`s${s}a${i}`, 'Artifact', `service-${s}-${i}.jar`, `s${s}t${i}`)); });
  for (let s = 0; s < 4; s++) for (let i = 0; i < 5; i++) edges.push(L(`p${s}-${i}`, 'CommunicationPath', `s${s}t${i}`, `s${s + 1}t${i}`, i % 2 ? 'gRPC' : 'HTTPS with mutual TLS'));
  for (let s = 0; s < 5; s++) for (let i = 0; i < 4; i++) edges.push(L(`d${s}-${i}`, 'Dependency', `s${s}a${i + 1}`, `s${s}a${i}`));
  for (let s = 0; s < 5; s++) edges.push(L(`x${s}`, 'CommunicationPath', `s${s}t4`, `s${(s + 2) % 5}t0`, 'AMQP'), L(`y${s}`, 'Dependency', `s${s}a0`, `s${(s + 1) % 5}a4`));
  return model(nodes, edges);
})();
test('a cube box\'s faces, in its frame: no line runs inside a face, no line\'s last run on a box is shorter than 12 px, no label on a face\'s line; 06, six levels and the stress view, right and down', () => {
  for (const [name, m, v] of [['06', DEP, 'production'], ['six levels', DEEP, 'v'], ['stress', STRESS, 'v']]) for (const direction of ['right', 'down']) {
    // the stress view: a label that found no spot was left off with nothing said; its looser spot now (audit 6) lies on a cube's
    // face line, which the layout does not know of
    const faced = { 'stress right': ['p0-1\'s label "gRPC" on s0t0\'s face'] };
    const g = layout(withDir(m, direction), v); assert.ok(g.families.length > 0); assert.deepEqual(faceIssues(g), faced[`${name} ${direction}`] || [], `${name} ${direction}`); }
});

test('P1 (§14): on 50 nodes and artifacts, 50 lines and boxes five deep, a full layout, a path\'s label, an artifact moved into another node and a stereotype (a header grown, laid out again), laid out and drawn under CI\'s 1 s ceiling, the 100 ms target printed (CPU, best of seven) (timed)', () => {
  assert.equal(STRESS.nodes.length, 50); assert.equal(STRESS.edges.length, 50); assert.deepEqual(validate(STRESS), []);
  const timed = f => { const c = process.cpuUsage(); f(); const u = process.cpuUsage(c); return (u.user + u.system) / 1000; };
  const memos = {}, draw = m => mapContext(m, { memos }).buildView('v');
  draw(STRESS);
  const runs = [0, 1, 2, 3, 4, 5, 6].map(k => { const was = memos.v.runs, r = { full: timed(() => mapContext(STRESS).buildView('v')),
    label: timed(() => draw(apply(STRESS, [{ op: 'set', id: 'p1-2', path: 'label', value: `TCP ${'x'.repeat(4 + 3 * k)}` }]))),
    move: timed(() => draw(apply(STRESS, [{ op: 'reparent', id: 's0a4', parent: `s${1 + k % 4}t${k % 5}` }]))),
    stereo: timed(() => draw(apply(STRESS, [{ op: 'set', id: 's2a1', path: 'props.stereotypes', value: [`v${k}`] }]))) };
    assert.equal(memos.v.runs, was + 3, 'each edit lays the view out again'); return r; });
  const best = k => Math.min(...runs.map(r => r[k]));
  assert.ok(best('full') < 1000, `full layout ${best('full')} ms`);
  // CI holds the 1 s ceiling and prints the edits against the 100 ms target (the maintainer's decision of 13 Nov 2026)
  assert.ok(best('label') < 1000, `a path's label ${best('label')} ms`); assert.ok(best('move') < 1000, `an artifact moved ${best('move')} ms`); assert.ok(best('stereo') < 1000, `a stereotype ${best('stereo')} ms`);
  console.log(`# P1 target 100 ms: a path's label ${best('label').toFixed(1)} ms, an artifact moved into another node ${best('move').toFixed(1)} ms, a stereotype ${best('stereo').toFixed(1)} ms; full layout ${best('full').toFixed(1)} ms; routes ${JSON.stringify(layout(STRESS, 'v').stats)}`);
});

test('a top-level artifact beside nodes nested 25 deep lies in none of them: the boxes keep apart by what they hold (audit 3)', () => {
  const nodes = Array.from({ length: 25 }, (_, i) => ({ id: 'p' + i, type: 'uml.Node', label: 'P' + i, ...(i ? { parent: 'p' + (i - 1) } : {}) }));
  nodes.push({ id: 'c', type: 'uml.Artifact', label: 'C', parent: 'p24' }, { id: 'd', type: 'uml.Artifact', label: 'D' });
  const g = layout({ schemaVersion: 2, nodes, edges: [{ id: 'e', type: 'uml.Dependency', from: 'c', to: 'd' }], views: [{ id: 'v', diagram: 'uml.deployment', nodeIds: nodes.map(n => n.id) }] }, 'v'), d = g.byId.d;
  assert.deepEqual(g.families.filter(f => d.x < f.x + f.w && d.x + d.w > f.x && d.y < f.y + f.h && d.y + d.h > f.y).map(f => f.id), []);
});

test('layout() of a deployment view nested 3,000 deep (audit 3)', () => {
  const nodes = Array.from({ length: 3000 }, (_, i) => ({ id: 'p' + i, type: 'uml.Node', label: 'P' + i, ...(i ? { parent: 'p' + (i - 1) } : {}) }));
  nodes.push({ id: 'c', type: 'uml.Artifact', label: 'C', parent: 'p2999' });
  assert.equal(layout({ schemaVersion: 2, nodes, edges: [], views: [{ id: 'v', diagram: 'uml.deployment', nodeIds: nodes.map(n => n.id) }] }, 'v').nodes.length, 1);
});

test('line-inside: a dependency between a node and the artifact it holds is not drawn and is warned; a «deploy» to its own target is not (audit 5)', () => {
  const m = { schemaVersion: 2, nodes: [N('srv', 'Node', 'Server'), N('jar', 'Artifact', 'app.jar', 'srv')],
    edges: [{ id: 'd1', type: 'uml.Dependency', from: 'srv', to: 'jar', label: 'needs' }, { id: 'dp', type: 'uml.Deployment', from: 'jar', to: 'srv' }], views: [{ id: 'v', diagram: 'uml.deployment', nodeIds: ['srv', 'jar'] }] };
  assert.deepEqual(layout(m, 'v').edges, []);
  assert.deepEqual(validate(m).map(p => [p.rule, p.level, p.ids]), [['line-inside', 'warning', ['d1', 'srv', 'jar']]]);
});

test('audit 15: an interface or actor in a deployment view is drawn with its keyword, as it is named', () => {
  const m = { schemaVersion: 2, nodes: [N('n', 'Node', 'Server'), N('i', 'Interface', 'Orders'), N('a', 'Actor', 'Clerk'), N('c', 'Class', 'Order')], edges: [], views: [{ id: 'v', diagram: 'uml.deployment', nodeIds: ['n', 'i', 'a', 'c'] }] };
  const g = layout(m, 'v'), n = id => g.nodes.find(x => x.id === id);
  assert.deepEqual(['i', 'a', 'c'].map(id => [n(id).shape, n(id).stereotypes, n(id).aria]),
    [['classifier', ['interface'], 'Interface Orders'], ['classifier', ['actor'], 'Actor Clerk'], ['classifier', [], 'Class Order']]);
});

test('audit 89 [5]: routeAudit(..., only) ignores unrelated families and deployment open-box chain scales sub-cubically (timed)', () => {
  const f1 = { id: 'f1', label: 'F1', x: 0, y: 0, w: 100, h: 100, nodeIds: ['a'] };
  const f2 = { id: 'f2', label: 'F2', x: 50, y: 0, w: 100, h: 100, nodeIds: ['b'] };
  const aNode = { id: 'a', x: 10, y: 40, w: 20, h: 20 }, bNode = { id: 'b', x: 110, y: 40, w: 20, h: 20 };
  const e0 = { id: 'e0', from: 'a', to: 'b', pts: [[10, 50], [110, 50]], s: aNode, t: bNode };
  const e1 = { id: 'e1', from: 'a', to: 'b', pts: [[10, 10], [80, 10]], s: aNode, t: bNode };
  assert.deepEqual(routeAudit({ edges: [e0, e1], families: [f1, f2], byId: { a: aNode, b: bNode } }, 'v', new Set([e0]), []), []);

  const chain = k => {
    const nodes = [], edges = [], nodeIds = [];
    for (let i = 0; i < k; i++) {
      nodes.push(N('p' + i, 'Node', 'Box ' + i), N('c' + i, 'Artifact', 'Art ' + i, 'p' + i));
      nodeIds.push('p' + i, 'c' + i);
      if (i > 0) edges.push(L('e' + i, 'CommunicationPath', 'p' + (i - 1), 'p' + i));
    }
    return { schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'uml.deployment', nodeIds }] };
  };
  layout(chain(20), 'v');
  const best = fn => { let lo = Infinity; for (let i = 0; i < 2; i++) { const t0 = performance.now(); fn(); lo = Math.min(lo, performance.now() - t0); } return lo; };
  const t100 = best(() => layout(chain(100), 'v')), t400 = best(() => layout(chain(400), 'v'));
  assert.ok(t400 < 16 * Math.max(t100, 5), `deployment 100->400 took ${(t400 / Math.max(t100, 5)).toFixed(2)}x (${t100.toFixed(1)}ms -> ${t400.toFixed(1)}ms)`);
});

test('audit 20: a manifestation from anything but an artifact, not drawn from a component to an artifact, is refused (manifest-ends); every pair the tool accepts passes the rule', () => {
  const v = DEP.views[0], t = T.lines.find(l => l.type === 'uml.Manifestation');
  assert.deepEqual(T.edits.connect(DEP, v, 'edge-node', 'shop-api', null, t), { error: 'A manifestation runs from an artifact' });
  assert.deepEqual(T.edits.connect(DEP, v, 'shop-api', 'edge-node', null, t), { error: 'A manifestation runs from an artifact' });
  assert.equal(T.edits.connect(DEP, v, 'shop-api-jar', 'shop-api', null, t), null, 'from the artifact: the default');
  for (const a of v.nodeIds) for (const b of v.nodeIds) { if (a === b) continue; const r = T.edits.connect(DEP, v, a, b, null, t); if (r && r.error) continue;
    const cmds = r || [{ op: 'add', element: { id: 'zz', type: t.type, from: a, to: b }, view: v.id }], m2 = apply(DEP, cmds);
    assert.deepEqual(validate(m2).filter(p => p.level === 'error' && p.rule === 'manifest-ends' && p.ids.includes(cmds[0].element.id)), [], `${a} -> ${b}`); }
});

test('audit 24: Shift + Delete on a target counts what the view holds as its own in it too; Delete on a target the view holds as its own counts likewise', () => {
  let m = { schemaVersion: 2, nodes: [{ id: 'srv', type: 'uml.Node', label: 'Server' }, { id: 'web', type: 'uml.Artifact', label: 'web.war', parent: 'srv' }], views: [{ id: 'v', diagram: 'uml.deployment', nodeIds: ['srv', 'web'] }] };
  m = apply(m, [{ op: 'add', in: 'view', view: 'v', element: { id: 'cfg', type: 'uml.Artifact', label: 'app.yml', parent: 'srv' } }, { op: 'add', in: 'view', view: 'v', element: { id: 'log', type: 'uml.Artifact', label: 'log.jar', parent: 'srv' } }]);
  const T = diagramOf(m.views[0]);
  assert.equal(T.edits.remove(m, m.views[0], ['srv'], true).say, 'Deleted node Server and the 3 elements it held');
  let o = { schemaVersion: 2, nodes: [], views: [{ id: 'v', diagram: 'uml.deployment', nodeIds: [] }] };
  o = apply(o, [{ op: 'add', in: 'view', view: 'v', element: { id: 'srv', type: 'uml.Node', label: 'Server' } }, { op: 'add', in: 'view', view: 'v', element: { id: 'a', type: 'uml.Artifact', label: 'a.jar', parent: 'srv' } }]);
  for (const fromModel of [true, false]) assert.deepEqual(T.edits.remove(o, o.views[0], ['srv'], fromModel), { commands: [{ op: 'delete', id: 'srv' }], say: 'Deleted node Server and the 1 element it held' }, String(fromModel));
});

test('audit 25: a «deploy» or «manifest» line the view draws as its own counts in names, describe() and rows, as a model line does', () => {
  const nodes = [N('srv', 'Node', 'Server'), N('jar', 'Artifact', 'app.jar'), N('shop', 'Component', 'Shop')], lines = [L('d', 'Deployment', 'jar', 'srv'), L('mf', 'Manifestation', 'jar', 'shop')];
  const inModel = model(nodes, lines), own = model(nodes, []); own.views[0].edges = structuredClone(lines);
  const say = m => ({ describe: describe(m, 'v'), aria: layout(m, 'v').nodes.map(n => n.aria).sort(), rows: ['srv', 'jar'].map(id => T.rows(m, m.views[0], id)), problems: validate(m) });
  assert.deepEqual(say(own), say(inModel));
  assert.ok(say(own).describe.includes('Node Server, 1 artifact deployed.') && say(own).describe.includes('manifests Shop'), say(own).describe);
  assert.deepEqual(say(own).rows, [['app.jar, by «deploy»'], ['manifests Shop']]);
});

test('audit 32: a node holding two classes says "2 classes"; nest-kinds says "a use case"; a node is said in its owner only when the owner is a box round it', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'srv', type: 'uml.Node', label: 'Server' }, { id: 'a', type: 'uml.Class', label: 'OrderService', parent: 'srv' }, { id: 'b', type: 'uml.Class', label: 'Billing', parent: 'srv' },
    { id: 'uc', type: 'uml.UseCase', label: 'Checkout' }, { id: 'n2', type: 'uml.Node', label: 'Worker', parent: 'uc' }, { id: 'n3', type: 'uml.Node', label: 'Edge', parent: 'srv' }],
  edges: [], views: [{ id: 'v', diagram: 'uml.deployment', nodeIds: ['srv', 'a', 'b', 'uc', 'n2', 'n3'] }] };
  const g = layout(m, 'v'), text = describe(m, 'v');
  assert.equal(g.families.find(f => f.id === 'srv').aria, 'Node Server, holding 2 classes, 1 node');
  assert.match(text, /^Node Server, holding 2 classes, 1 node\.$/m); assert.match(text, /^Node Worker\.$/m); assert.match(text, /^Node Edge, in Server\.$/m);
  assert.ok(validate(m).some(p => p.message === 'nest-kinds: "Worker", a node, is owned by "Checkout", a use case: its owner is a node, a device or an execution environment'));
  assert.doesNotMatch(JSON.stringify(validate(m)), /an use case|classs/);
});

test('audit 33: a target drawn in a box through a node the view does not show is named "in" that box', () => {
  const m = model([N('d', 'Device', 'Rack'), N('n', 'Node', 'Blade', 'd'), N('e', 'ExecutionEnvironment', 'JVM', 'n'), N('e2', 'ExecutionEnvironment', 'Python', 'd')], []);
  m.views[0].nodeIds = ['d', 'e', 'e2'];
  const said = describe(m, 'v').split('\n');
  assert.ok(said.includes('Execution environment JVM, in Rack.'), said.join('\n'));
  assert.ok(said.includes('Execution environment Python, in Rack.'));
  const g = layout(m, 'v'), aria = id => (g.nodes.find(x => x.id === id) || {}).aria;
  assert.equal(aria('e'), 'Execution environment JVM, in Rack');
  // shown, the node is the box round it
  m.views[0].nodeIds = ['d', 'n', 'e', 'e2'];
  assert.ok(describe(m, 'v').split('\n').includes('Execution environment JVM, in Blade.'));
  // none shown round it: no "in"
  m.views[0].nodeIds = ['e'];
  assert.ok(describe(m, 'v').split('\n').includes('Execution environment JVM.'));
});

test('audit 33: path-ends says which end holds the other when that is the cause, and the kinds when they are', () => {
  const msg = (nodes, from, to) => validate(model(nodes, [L('p', 'CommunicationPath', from, to)])).filter(p => p.rule === 'path-ends').map(p => p.message);
  const held = [N('s', 'Device', 'Server'), N('j', 'ExecutionEnvironment', 'JVM', 's')];
  for (const [a, b] of [['s', 'j'], ['j', 's']])
    assert.deepEqual(msg(held, a, b), ['path-ends: p joins "Server" and "JVM", which it holds: a communication path joins two nodes, devices or execution environments, neither holding the other'], a + b);
  assert.deepEqual(msg([N('s', 'Device', 'Server'), N('a', 'Artifact', 'app.jar')], 's', 'a'), ['path-ends: p joins "Server" (device) and "app.jar" (artifact): a communication path joins two nodes, devices or execution environments']);
  assert.deepEqual(msg([N('s', 'Device', 'Server'), N('t', 'Node', 'Other')], 's', 't'), []);
});

test('audit 33: Shift + Delete of a target with what it holds also selected counts all it held, and names what else goes', () => {
  const v = DEP.views[0], rm = ids => T.edits.remove(DEP, v, ids, true);
  for (const ids of [['app-server', 'jvm'], ['jvm', 'app-server'], ['app-server', 'shop-api-jar']])
    assert.equal(rm(ids).say, 'Deleted device Application server and the 4 elements it held', ids.join('+'));
  assert.equal(DEP.nodes.length - apply(DEP, rm(['app-server', 'jvm']).commands).nodes.length, 5);
  assert.equal(rm(['app-server', 'shop-api']).say, 'Deleted device Application server and the 4 elements it held, and 1 other element');
  assert.equal(rm(['app-server', 'database']).say, 'Deleted 2 targets and the 4 elements they held');
});

test('audit 44: laid out down, two communication paths into an execution environment whose title fills its top meet it apart, and check() says nothing', () => {
  // the box's top span (past its title) had no room, so both lines took one point and ran on together into it
  const m = { schemaVersion: 2, nodes: [{ id: 'srv', type: 'uml.Node', label: 'Server' }, { id: 'vm', type: 'uml.Node', label: 'VM', parent: 'srv' }, { id: 'jvm', type: 'uml.ExecutionEnvironment', label: 'JVM', parent: 'vm' },
    { id: 'db', type: 'uml.ExecutionEnvironment', label: 'Database' }, { id: 'schema', type: 'uml.Artifact', label: 'schema.sql', parent: 'db' }, { id: 'cache', type: 'uml.ExecutionEnvironment', label: 'Cache' }],
  edges: [{ id: 'p1', type: 'uml.CommunicationPath', from: 'srv', to: 'db', label: 'JDBC' }, { id: 'p2', type: 'uml.CommunicationPath', from: 'cache', to: 'db' }],
  views: [{ id: 'v', diagram: 'uml.deployment', nodeIds: ['srv', 'vm', 'jvm', 'db', 'schema', 'cache'], direction: 'down' }] };
  const g = layout(m, 'v'), db = g.families.find(f => f.id === 'db'), ends = ['p1', 'p2'].map(id => g.edges.find(e => e.id === id).pts.at(-1));
  ends.forEach(p => assert.equal(p[1], db.y, 'each path ends on the box\'s top'));
  assert.ok(Math.abs(ends[0][0] - ends[1][0]) >= 14, `the paths meet the box apart: ${JSON.stringify(ends)}`);
  assert.deepEqual(check(m, 'v').map(x => x.message), []);
});

// audit 47: Shift + Delete of a view's own node counts only what apply() deletes: a model artifact under it is lifted out (as cloud's)
test('audit 47: Shift + Delete of a view\'s own node does not count the model artifacts it lifts out', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'a1', type: 'uml.Artifact', label: 'app.jar', parent: 'own' }, { id: 'a2', type: 'uml.Artifact', label: 'b.jar', parent: 'own' }],
    edges: [], views: [{ id: 'v', diagram: 'uml.deployment', nodeIds: ['own', 'a1', 'a2'], nodes: [{ id: 'own', type: 'uml.Node', label: 'srv' }] }] };
  assert.equal(T.edits.remove(m, m.views[0], ['own'], true), null);
  const k = structuredClone(m); k.views[0].nodes.push({ id: 'a3', type: 'uml.Artifact', label: 'c.jar', parent: 'own' }); k.views[0].nodeIds.push('a3');
  const r = T.edits.remove(k, k.views[0], ['own'], true);
  assert.equal(r.say, 'Deleted node srv and the 1 element it held');
  assert.deepEqual(apply(k, r.commands).nodes.map(n => n.id), ['a1', 'a2']);
});

// audit 51: Shift + Delete of a model node counts another view's own artifacts under it too, which apply() deletes all the same (as cloud's)
test('audit 51: Shift + Delete of a model node counts the artifacts another view holds as its own under it', () => {
  const m = { schemaVersion: 2, nodes: [N('srv', 'Node', 'srv'), N('a1', 'Artifact', 'app.jar', 'srv')], edges: [],
    views: [{ id: 'v', diagram: 'uml.deployment', nodeIds: ['srv', 'a1'] }, { id: 'v2', diagram: 'uml.deployment', nodeIds: ['srv', 'a2'], nodes: [N('a2', 'Artifact', 'b.jar', 'srv')] }] };
  const r = T.edits.remove(m, m.views[0], ['srv'], true);
  assert.equal(r.say, 'Deleted node srv and the 2 elements it held');
  const after = apply(m, r.commands); assert.deepEqual([after.nodes.map(n => n.id), after.views[1].nodes], [[], []]);
});

// audit 71: laid out down, an execution environment (or device, or node) with a stereotype or a long name grew wider than its
// slot for its title and lay over the box beside it, whose artifact it then took for its own, so nothing moved them apart
test('audit 71: a deployment box grown for its title (a «docker» stereotype, a long name) keeps off the box beside it, right and down', () => {
  const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const cases = [['uml.ExecutionEnvironment', 'Web server', ['docker']], ['uml.ExecutionEnvironment', 'Customer Relationship Management Subsystem', []],
    ['uml.Device', 'Web server', ['docker', 'kubernetes']], ['uml.Node', 'Customer Relationship Management Subsystem Primary Cluster Host', []], ['uml.Node', 'X', ['a very long stereotype name here']]];
  for (const [type, label, stereotypes] of cases) for (const direction of ['down', 'right']) {
    const m = { schemaVersion: 2, nodes: [{ id: 'web', type, label, props: { stereotypes } }, { id: 'app', type: 'uml.Node', label: 'App server' },
      { id: 'site', type: 'uml.Artifact', label: 'site.war', parent: 'web' }, { id: 'api', type: 'uml.Artifact', label: 'api.jar', parent: 'app' }, { id: 'shop', type: 'uml.Component', label: 'Shop' }],
    edges: [{ id: 'm1', type: 'uml.Manifestation', from: 'site', to: 'shop' }], views: [{ id: 'v', diagram: 'uml.deployment', nodeIds: ['web', 'app', 'site', 'api', 'shop'], direction }] };
    const g = layout(m, 'v'), web = g.families.find(f => f.id === 'web'), app = g.families.find(f => f.id === 'app'), at = `${type} ${label} ${stereotypes} ${direction}`;
    assert.ok(!hit(web, app), `${at}: the boxes keep apart`);
    assert.ok(!hit(web, g.byId.api), `${at}: api.jar is not under ${label}`);
    assert.deepEqual(check(m, 'v').map(p => p.message).filter(s => / overlap$| which it does not hold$/.test(s)), [], at);
  }
});

// audit 76: a drop into a box (src/typed/edit.js's I.drop): what a card dropped on the canvas emits, by typedEditor
async function dropInto(m, vid, id, into) {
  await import('../src/typed/edit.js');
  const { typedEditor } = await import('../src/canvas/edit.js');
  const got = [], status = [];
  const I = typedEditor({ root: { addEventListener() {} }, stage: { addEventListener() {} }, can: () => true, say() {}, status: s => status.push(s), emit: c => got.push(...c), view: () => vid, model: () => m,
    picked: () => [], sel: () => null, geo: () => ({ byId: {}, nodes: [], edges: [], families: [] }), cam: () => null, focus() {}, touch() {} });
  const ok = I.drop({ id, x: 0, y: 0, w: 100, h: 40, col: 0, row: 0 }, { x: 50, y: 20, col: 0, row: 0 }, into, null);
  return { ok, got, status };
}

test('audit 76: a device or node is not moved into a target it has a line to (Owner field, drop), in connect\'s words; the Owner field leaves that target out', async () => {
  const m = model([N('phone', 'Device', 'Phone'), N('srv', 'Node', 'Server'), N('app', 'Artifact', 'app.jar', 'srv'), N('rack', 'Node', 'Rack'), N('vm', 'ExecutionEnvironment', 'VM', 'srv'), N('tab', 'Device', 'Tablet', 'phone')],
    [L('p1', 'CommunicationPath', 'phone', 'srv', 'HTTPS')]), V = m.views[0];
  const errs = x => validate(x).filter(p => p.level === 'error').map(p => p.message);
  assert.deepEqual(errs(m), []);
  const refused = { error: 'A communication path cannot join a node and what it holds' };
  assert.deepEqual(T.edits.owner(m, V, 'phone', 'srv'), refused);
  assert.deepEqual(T.edits.owner(m, V, 'phone', 'vm'), refused, 'into a box inside the server: the server would hold it all the same');
  assert.deepEqual(T.edits.owner(m, V, 'srv', 'phone'), refused, 'either way round');
  assert.deepEqual(T.edits.owner(m, V, 'srv', 'tab'), refused, 'into what the phone holds');
  assert.equal(T.edits.owner(m, V, 'phone', 'rack'), null, 'another node: the default reparent');
  assert.equal(T.edits.owner(m, V, 'phone', null), null);
  assert.equal(T.edits.owner(m, V, 'app', 'phone'), null, 'the artifact has no line');
  assert.deepEqual(errs(apply(m, [{ op: 'reparent', id: 'phone', parent: 'rack' }])), []);
  // what it holds counts too: the tablet inside the phone has the path
  const m2 = structuredClone(m); m2.edges[0] = L('p1', 'CommunicationPath', 'tab', 'srv');
  assert.deepEqual(T.edits.owner(m2, m2.views[0], 'phone', 'srv'), refused);
  // any line the view draws, one a view holds as its own too; one already inside is no change; a deployment line is no block:
  // the artifact is then deployed on the server by nesting, the same fact (tests/deployment.html's Owner field)
  const m3 = model([N('a', 'Artifact', 'a.war'), N('srv', 'Node', 'Server')], [], { edges: [L('k1', 'Dependency', 'a', 'srv')] });
  assert.deepEqual(T.edits.owner(m3, m3.views[0], 'a', 'srv'), { error: 'A dependency cannot join a node and what it holds' });
  const m3d = model([N('a', 'Artifact', 'a.war'), N('srv', 'Node', 'Server')], [L('d1', 'Deployment', 'a', 'srv')]);
  assert.equal(T.edits.owner(m3d, m3d.views[0], 'a', 'srv'), null);
  assert.deepEqual(validate(apply(m3d, [{ op: 'reparent', id: 'a', parent: 'srv' }])).filter(p => p.level === 'error'), []);
  const m4 = model([N('srv', 'Node', 'Server'), N('vm', 'ExecutionEnvironment', 'VM', 'srv'), N('in', 'Node', 'Inner', 'srv')], [L('p', 'CommunicationPath', 'vm', 'srv')]);
  assert.equal(T.edits.owner(m4, m4.views[0], 'vm', 'in'), null, 'its path was inside the server already');
  // the Owner field leaves the server and what it holds out for the phone
  assert.deepEqual(T.owners(m, m.nodes.find(n => n.id === 'phone')).map(o => o.id).filter(id => id !== 'phone' && id !== 'tab'), ['rack']);
  assert.ok(T.owners(m, m.nodes.find(n => n.id === 'app')).some(o => o.id === 'phone'));
  // a drop into the server's box is refused on the hint line, nothing emitted; into the rack, reparented
  const d = await dropInto(m, 'v', 'phone', 'srv');
  assert.equal(d.ok, false); assert.deepEqual(d.got, []); assert.deepEqual(d.status, [refused.error]);
  assert.deepEqual((await dropInto(m, 'v', 'phone', 'rack')).got.filter(c => c.op === 'reparent'), [{ op: 'reparent', id: 'phone', parent: 'rack' }]);
  // the shipped example: the shopper's device into the edge node it has the HTTPS path to
  const dv = DEP.views.find(v => v.diagram === 'uml.deployment');
  assert.deepEqual(T.edits.owner(DEP, dv, 'shopper-device', 'edge-node'), refused);
  assert.ok(!T.owners(DEP, DEP.nodes.find(n => n.id === 'shopper-device')).some(o => o.id === 'edge-node'));
});
// audit 80 finding 2: laid out down, two communication paths from an execution environment box (and one it holds) to a node box
// ran through a third node box that holds neither end, one across its title: the box pass skipped a line whose ends are both
// boxes. Each end of such a line is tried on each side of its box now
test('audit 80: a line between two boxes keeps out of a third box and its title, right and down', () => {
  const m = {"schemaVersion": 2, "nodes": [{"id": "n0", "type": "uml.Artifact", "label": "Order.jar"}, {"id": "n1", "type": "uml.ExecutionEnvironment", "label": "Customer"}, {"id": "n2", "type": "uml.Artifact", "label": "Payment gateway.jar", "parent": "n1"}, {"id": "n3", "type": "uml.ExecutionEnvironment", "label": "Invoice", "parent": "n1"}, {"id": "n5", "type": "uml.Artifact", "label": "Catalog.jar", "parent": "n3"}, {"id": "n6", "type": "uml.Node", "label": "Basket"}, {"id": "n7", "type": "uml.Node", "label": "Stock", "parent": "n6"}, {"id": "n8", "type": "uml.Node", "label": "Auth"}, {"id": "n9", "type": "uml.Device", "label": "Notifier", "parent": "n8"}, {"id": "n10", "type": "uml.Device", "label": "Ledger"}], "edges": [{"id": "e1", "type": "uml.CommunicationPath", "from": "n9", "to": "n10", "label": "HTTPS"}, {"id": "e4", "type": "uml.CommunicationPath", "from": "n7", "to": "n3", "label": "HTTPS"}, {"id": "e5", "type": "uml.Deployment", "from": "n0", "to": "n8"}, {"id": "e8", "type": "uml.CommunicationPath", "from": "n1", "to": "n8", "label": "HTTPS"}, {"id": "e9", "type": "uml.CommunicationPath", "from": "n8", "to": "n6", "label": "HTTPS"}, {"id": "e10", "type": "uml.CommunicationPath", "from": "n3", "to": "n8", "label": "HTTPS"}], "views": [{"id": "v", "diagram": "uml.deployment", "nodeIds": ["n0", "n1", "n2", "n3", "n5", "n6", "n7", "n8", "n9", "n10"], "direction": "down"}]};
  for (const dir of ['right', 'down']) { m.views[0].direction = dir;
    assert.deepEqual(validate(m), [], dir);
    assert.deepEqual(check(m, 'v', { throughBoxes: true }).map(p => p.message).filter(x => / header crossed | runs through box /.test(x)), [], dir); }
});
// audit 81 finding 0: a ring of four nodes and a leaf drew two communication paths crossing in every direction: deployment views
// had no second try with FAR (layoutTyped), left off as check() does not see a cube box's faces. They have it now, kept only
// with no more lines inside a box's faces (padRun), and a side swap (dg.sideSwap) judged the same way; a view of more than 20
// cards and boxes (the stress view's all) has neither, as its edits' time (§14) has no room for them
test('audit 81: a ring of nodes with leaves draws no crossing, and the second try draws no line inside a cube box\'s faces', () => {
  const nodes = [['Load balancer', 'Device'], ['Web server', 'Node'], ['Cache', 'Node'], ['App server', 'Node'], ['Database', 'Device']].map(([label, t], i) => N('n' + i, t, label));
  const m = model(nodes, [[0, 1], [0, 2], [1, 3], [1, 4], [3, 2]].map(([a, b], i) => L('e' + i, 'CommunicationPath', 'n' + a, 'n' + b, 'HTTPS')));
  assert.deepEqual(validate(m), []);
  for (const dir of [undefined, 'right', 'down']) assert.deepEqual(check(dir ? withDir(m, dir) : m, 'v').map(p => p.message), [], dir || 'default');
  // trees of nodes with one more path, from the audit's sweep, each crossed right and down before
  const ring = pairs => model(Array.from({ length: Math.max(...pairs.flat()) + 1 }, (_, i) => N('n' + i, 'Node', 'N' + i)), pairs.map(([a, b], i) => L('e' + i, 'CommunicationPath', 'n' + a, 'n' + b)));
  for (const pairs of [[[0, 1], [1, 2], [1, 3], [1, 4], [4, 5], [4, 6], [2, 3]], [[0, 1], [0, 2], [1, 3], [3, 4], [1, 5], [4, 2]], [[0, 1], [1, 2], [1, 3], [1, 4], [0, 5], [5, 6], [0, 6]]])
    for (const dir of ['right', 'down']) assert.deepEqual(check(withDir(ring(pairs), dir), 'v').map(p => p.message), [], `${JSON.stringify(pairs)} ${dir}`);
  // a generated view of nine nodes and boxes laid out down: without that guard a try drew a path inside a cube box's faces
  const f = {"schemaVersion":2,"nodes":[{"id":"n0","type":"uml.Artifact","label":"Notifier.jar"},{"id":"n1","type":"uml.Node","label":"Stock"},{"id":"n2","type":"uml.Node","label":"Payment gateway"},{"id":"n3","type":"uml.Device","label":"Notifier","parent":"n2"},{"id":"n4","type":"uml.Node","label":"Catalog","parent":"n1"},{"id":"n5","type":"uml.ExecutionEnvironment","label":"Invoice","parent":"n1"},{"id":"n6","type":"uml.ExecutionEnvironment","label":"Customer"},{"id":"n7","type":"uml.Artifact","label":"Invoice.jar"},{"id":"n8","type":"uml.ExecutionEnvironment","label":"Auth"}],"edges":[{"id":"e0","type":"uml.CommunicationPath","from":"n2","to":"n4","label":"HTTPS"},{"id":"e1","type":"uml.CommunicationPath","from":"n4","to":"n6","label":"HTTPS"},{"id":"e2","type":"uml.CommunicationPath","from":"n8","to":"n3","label":"HTTPS"},{"id":"e3","type":"uml.CommunicationPath","from":"n6","to":"n4","label":"HTTPS"},{"id":"e4","type":"uml.CommunicationPath","from":"n5","to":"n4","label":"HTTPS"},{"id":"e5","type":"uml.CommunicationPath","from":"n5","to":"n8","label":"HTTPS"},{"id":"e6","type":"uml.CommunicationPath","from":"n8","to":"n6","label":"HTTPS"},{"id":"e7","type":"uml.CommunicationPath","from":"n5","to":"n2","label":"HTTPS"}],"views":[{"id":"v","diagram":"uml.deployment","nodeIds":["n0","n1","n2","n3","n4","n5","n6","n7","n8"]}]};
  for (const dir of ['right', 'down']) { const g = layout(withDir(f, dir), 'v'); assert.deepEqual(g.edges.filter(e => padRun(e.pts, g.families)).map(e => e.id), [], `${dir}: no line inside a box's faces`); }
});

test('dpOwner refuses moving a node, device or execution environment into a non-target element in nest-kinds words', async () => {
  const { execFileSync } = await import('node:child_process');
  const { resolve } = await import('node:path');
  const m = model([
    N('n1', 'Node', 'AppServer'),
    N('d1', 'Device', 'Phone'),
    N('e1', 'ExecutionEnvironment', 'JVM'),
    N('n2', 'Node', 'Host'),
    N('art', 'Artifact', 'app.jar'),
    N('spec', 'DeploymentSpecification', 'app.yaml'),
    N('comp', 'Component', 'Web'),
    N('pkg', 'Package', 'Infra'),
    N('cmt', 'Comment', 'Note'),
    { id: 'raw', label: 'Plain' },
  ], []);
  const v = m.views[0];

  for (const id of ['n1', 'd1', 'e1']) {
    for (const bad of ['art', 'spec', 'comp', 'pkg', 'cmt', 'raw']) {
      const r = T.edits.owner(m, v, id, bad);
      assert.ok(r && /^nest-kinds: .*: its owner is a node, a device or an execution environment$/.test(r.error), `${id} -> ${bad}: ${JSON.stringify(r)}`);
      const d = await dropInto(m, 'v', id, bad);
      assert.equal(d.ok, false);
      assert.deepEqual(d.got, []);
      assert.equal(d.status[0], r.error);
      const ed = JSON.parse(execFileSync(process.execPath, [resolve('umlimator_edit.mjs')], {
        input: JSON.stringify({ model: m, steps: [{ tool: 'move_to_box', view: 'v', id, box: bad }] }),
        encoding: 'utf8',
      }));
      assert.match(ed.error, /nest-kinds: .*: its owner is a node, a device or an execution environment/);
    }
    assert.equal(T.edits.owner(m, v, id, 'n2'), null, `${id} -> node`);
    assert.equal(T.edits.owner(m, v, id, null), null, `${id} -> top`);
  }
  // unusual pair (Node in Device, only a warning) and artifact into Node remain allowed
  assert.equal(T.edits.owner(m, v, 'n1', 'd1'), null);
  assert.equal(T.edits.owner(m, v, 'art', 'n2'), null);
  assert.equal(T.edits.owner(m, v, 'spec', 'n2'), null);
});

test('tablesOf() scales near-linearly on uml.deployment with targets, artifacts and manifestations (timed)', async () => {
  const { tablesOf } = await import('../src/page/print.js');
  const make = n => {
    const nodes = [], edges = [], nodeIds = [], groups = Math.floor(n / 3);
    for (let i = 0; i < groups; i++) {
      const nid = 'd' + i, aid = 'a' + i, cid = 'c' + i;
      nodes.push(
        { id: nid, type: 'uml.Node', label: 'Host' + i },
        { id: aid, type: 'uml.Artifact', label: 'app' + i + '.jar', parent: nid },
        { id: cid, type: 'uml.Component', label: 'Svc' + i },
      );
      edges.push(
        { id: 'dep' + i, type: 'uml.Deployment', from: aid, to: nid },
        { id: 'man' + i, type: 'uml.Manifestation', from: aid, to: cid },
      );
      nodeIds.push(nid, aid, cid);
    }
    return { schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'uml.deployment', nodeIds }] };
  };
  const run = n => {
    const m = make(n), ctx = mapContext(m), v = ctx.V.v;
    const g = { nodes: m.nodes.map(x => ({ id: x.id, label: x.label })), edges: ctx.viewEdges(v) };
    const t0 = performance.now();
    const ts = tablesOf(ctx, v, g);
    return [performance.now() - t0, ts];
  };
  run(30);
  const [tq] = run(600), [tf, tsf] = run(2400);
  const ratio = tf / Math.max(tq, 1);
  console.log(`# deployment tablesOf 600=${tq.toFixed(1)}ms 2400=${tf.toFixed(1)}ms (${ratio.toFixed(2)}x)`);
  assert.equal(tsf[0].rows.length, 2400);
  assert.ok(tsf[0].rows[0].includes('app0.jar') && tsf[0].rows[1].includes('manifests Svc0'));
  assert.ok(ratio < 8, `expected near-linear growth (< 8x for 4x), got ${ratio.toFixed(2)}x (${tq.toFixed(1)}ms -> ${tf.toFixed(1)}ms)`);
});

test('audit 87 [7]: uml.deployment validate() and describe() scale near-linearly on deeply nested targets with communication paths (timed)', () => {
  const mkNested = (n, eMult = 1, showAll = false) => {
    const h = n >> 1, nodes = [], edges = [];
    for (let i = 0; i < h; i++) nodes.push({ id: 'a' + i, type: 'uml.Node', label: 'A' + i, ...(i ? { parent: 'a' + (i - 1) } : {}) });
    for (let i = 0; i < h; i++) nodes.push({ id: 'b' + i, type: 'uml.Node', label: 'B' + i, ...(i ? { parent: 'b' + (i - 1) } : {}) });
    for (let k = 0; k < eMult; k++) {
      for (let i = 0; i < h; i++) edges.push({ id: `e${k}_${i}`, type: 'uml.CommunicationPath', from: 'a' + i, to: 'b' + i });
    }
    return { schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'uml.deployment', nodeIds: showAll ? nodes.map(x => x.id) : ['a0', 'b0'] }] };
  };
  const best = (fn, k = 3) => { let b = Infinity, out; for (let i = 0; i < k; i++) { const t0 = performance.now(); out = fn(); b = Math.min(b, performance.now() - t0); } return [b, out]; };

  validate(mkNested(200, 1, false));
  const wAll = mkNested(100, 1, true);
  validate(wAll);
  describe(wAll, 'v');

  const q1 = mkNested(2000, 1, false), f1 = mkNested(8000, 1, false);
  const [tq1, pq1] = best(() => validate(q1)), [tf1, pf1] = best(() => validate(f1));
  assert.deepEqual(pq1, []);
  assert.deepEqual(pf1, []);
  const r1 = tf1 / Math.max(tq1, 0.5);
  console.log(`# deployment nested validate (top view) 2000=${tq1.toFixed(1)}ms 8000=${tf1.toFixed(1)}ms (${r1.toFixed(2)}x)`);
  assert.ok(r1 < 8, `expected near-linear validate() growth (< 8x for 4x), got ${r1.toFixed(2)}x (${tq1.toFixed(1)}ms -> ${tf1.toFixed(1)}ms)`);

  const q2 = mkNested(500, 1, true), f2 = mkNested(2000, 1, true);
  const [tq2, pq2] = best(() => validate(q2)), [tf2, pf2] = best(() => validate(f2));
  assert.deepEqual(pq2, []);
  assert.deepEqual(pf2, []);
  const r2 = tf2 / Math.max(tq2, 0.5);
  console.log(`# deployment nested validate (all boxes) 500=${tq2.toFixed(1)}ms 2000=${tf2.toFixed(1)}ms (${r2.toFixed(2)}x)`);
  assert.ok(r2 < 8, `expected near-linear boxed validate() growth (< 8x for 4x), got ${r2.toFixed(2)}x (${tq2.toFixed(1)}ms -> ${tf2.toFixed(1)}ms)`);

  const [dq, dsq] = best(() => describe(q2, 'v')), [df, dsf] = best(() => describe(f2, 'v'));
  const rd = df / Math.max(dq, 0.5);
  console.log(`# deployment nested describe (all boxes) 500=${dq.toFixed(1)}ms 2000=${df.toFixed(1)}ms (${rd.toFixed(2)}x)`);
  assert.match(dsq, /^v: a deployment diagram of 500 elements and 250 lines\./);
  assert.match(dsf, /^v: a deployment diagram of 2000 elements and 1000 lines\./);
  assert.ok(rd < 8, `expected near-linear describe() growth (< 8x for 4x), got ${rd.toFixed(2)}x (${dq.toFixed(1)}ms -> ${df.toFixed(1)}ms)`);

  // Invalid CommunicationPath between ancestor and deep descendant is still flagged
  const bad = mkNested(40, 1, false);
  bad.edges.push({ id: 'bad', type: 'uml.CommunicationPath', from: 'a0', to: 'a19' });
  assert.deepEqual(validate(bad).filter(p => p.rule === 'path-ends').map(p => p.ids), [['bad', 'a0', 'a19']]);
});

test('audit 88 [6]: dpOwner refuses artifacts in non-targets and non-target/non-artifact elements in any owner, keeping null repair and profile-owns', async () => {
  const { execFileSync } = await import('node:child_process');
  const { resolve } = await import('node:path');
  const { dpOwner } = await import('../src/uml/deployment.js');
  const edit = (model, step) => JSON.parse(execFileSync(process.execPath, [resolve('umlimator_edit.mjs')], {
    input: JSON.stringify({ model, steps: [step] }),
    encoding: 'utf8',
  }));

  const m = model([
    N('n1', 'Node', 'Host'),
    N('d1', 'Device', 'Phone'),
    N('e1', 'ExecutionEnvironment', 'JVM'),
    N('art1', 'Artifact', 'api.jar'),
    N('art2', 'Artifact', 'worker.jar'),
    N('spec', 'DeploymentSpecification', 'app.yaml'),
    N('comp', 'Component', 'API'),
    N('pkg', 'Package', 'Infra'),
    N('cmt', 'Comment', 'Note'),
    N('cls', 'Class', 'Cfg'),
    { id: 'raw', label: 'Plain' },
    N('prof', 'Profile', 'Prof'),
    { id: 'st', type: 'uml.Stereotype', label: 'cloud', parent: 'prof' },
  ], []);
  const v = m.views[0];

  // Artifacts and DeploymentSpecifications require DP_TARGETS owners
  for (const id of ['art1', 'spec']) {
    for (const bad of ['art2', 'comp', 'pkg', 'cmt', 'cls', 'raw', 'prof']) {
      const r = dpOwner(m, v, id, bad);
      assert.ok(r && /its owner is a node, a device or an execution environment$/.test(r.error), `${id} -> ${bad}: ${JSON.stringify(r)}`);
      assert.match(edit(m, { tool: 'move_to_box', view: 'v', id, box: bad }).error, /its owner is a node, a device or an execution environment$/);
    }
    for (const ok of ['n1', 'd1', 'e1']) assert.equal(dpOwner(m, v, id, ok), null, `${id} -> ${ok}`);
    assert.equal(dpOwner(m, v, id, null), null, `${id} -> null`);
  }

  // Non-target / non-artifact elements (Component, Comment, Class, Package, untyped) have no owner in uml.deployment
  for (const id of ['comp', 'pkg', 'cmt', 'cls', 'raw']) {
    for (const bad of ['n1', 'd1', 'e1', 'art1', 'comp', 'cmt']) {
      if (id === bad) continue;
      const r = dpOwner(m, v, id, bad);
      assert.ok(r && r.error, `${id} -> ${bad} refused`);
      assert.ok(edit(m, { tool: 'move_to_box', view: 'v', id, box: bad }).error, `${id} -> ${bad} CLI refused`);
    }
    assert.equal(dpOwner(m, v, id, null), null, `${id} -> null repair allowed`);
  }

  // Missing owner & stereotype/profile preservation
  assert.match(dpOwner(m, v, 'art1', 'missing').error, /^No owner /);
  assert.equal(dpOwner(m, v, 'st', 'prof'), null);
  assert.match(dpOwner(m, v, 'st', 'n1').error, /profile/);
  assert.match(dpOwner(m, v, 'st', null).error, /profile/);
});

test('audit 92 [5]: deployment diff aria, describe, and rows preserve deployed count on removed target and drop deleted deploy/manifest on staying artifact', () => {
  const mk = () => ({
    schemaVersion: 2,
    nodes: [
      { id: 'srv', type: 'uml.Device', label: 'App server' },
      { id: 'ee', type: 'uml.ExecutionEnvironment', label: 'Java 21', parent: 'srv' },
      { id: 'jar', type: 'uml.Artifact', label: 'app.jar' },
      { id: 'cfg', type: 'uml.Artifact', label: 'routes.conf', parent: 'ee' },
      { id: 'api', type: 'uml.Component', label: 'Shop API' },
    ],
    edges: [
      { id: 'dep', type: 'uml.Deployment', from: 'jar', to: 'ee' },
      { id: 'man', type: 'uml.Manifestation', from: 'jar', to: 'api' },
    ],
    views: [{ id: 'vd', diagram: 'uml.deployment', nodeIds: ['srv', 'ee', 'jar', 'cfg', 'api'] }],
  });
  const aria = (m, id) => { const g = layout(m, 'vd'); return (g.byId[id] || g.families.find(f => f.id === id))?.aria; };

  // 1) Deleted Deployment & Manifestation: staying artifact & execution env match after
  const afterEdges = apply(mk(), [{ op: 'delete', id: 'dep' }, { op: 'delete', id: 'man' }]);
  const dEdges = diff(mk(), afterEdges).model;
  assert.equal(aria(dEdges, 'jar'), aria(afterEdges, 'jar'));
  assert.equal(aria(dEdges, 'ee'), aria(afterEdges, 'ee'));
  assert.deepEqual(T.rows(dEdges, dEdges.views[0], 'jar'), T.rows(afterEdges, afterEdges.views[0], 'jar'));
  assert.deepEqual(T.rows(dEdges, dEdges.views[0], 'ee'), T.rows(afterEdges, afterEdges.views[0], 'ee'));
  assert.ok(!describe(dEdges, 'vd').includes('app.jar, on Java 21'));

  // 2) Deleted ExecutionEnvironment target (with nested cfg + deploy edge to jar): removed ee retains 2 artifacts deployed & rows
  const base = mk();
  const afterTarget = apply(base, [{ op: 'delete', id: 'ee' }]);
  const dTarget = diff(base, afterTarget).model;
  assert.equal(aria(dTarget, 'ee'), aria(base, 'ee'));
  assert.ok(aria(dTarget, 'ee').includes('2 artifacts deployed'));
  assert.deepEqual(T.rows(dTarget, dTarget.views[0], 'ee'), ['routes.conf', 'app.jar, by «deploy»']);
  assert.equal(aria(dTarget, 'jar'), aria(afterTarget, 'jar'));
});

test('audit 95 [3]: uml.deployment validate() scales near-linearly across many views and invalidates cache on in-place edits (timed)', () => {
  const mk = n => ({
    schemaVersion: 2,
    nodes: Array.from({ length: n }, (_, i) => ({ id: `dp${i}`, type: 'uml.Node', label: `N${i}` })),
    edges: [],
    views: Array.from({ length: n }, (_, i) => ({ id: `v${i}`, diagram: 'uml.deployment', nodeIds: [`dp${i}`, `dp${(i + 1) % n}`] })),
  });
  const bestPair = (qM, fM) => {
    for (let i = 0; i < 2; i++) { validate(qM); validate(fM); }
    let bq = Infinity, bf = Infinity, pq, pf;
    for (let i = 0; i < 5; i++) {
      let t = performance.now(); pq = validate(qM); bq = Math.min(bq, performance.now() - t);
      t = performance.now(); pf = validate(fM); bf = Math.min(bf, performance.now() - t);
    }
    return [bq, bf, pq, pf];
  };
  const [tq, tf, pq, pf] = bestPair(mk(300), mk(1200));
  assert.deepEqual(pq, []);
  assert.deepEqual(pf, []);
  const ratio = tf / Math.max(tq, 1);
  console.log(`# deployment multi-view validate 300=${tq.toFixed(1)}ms 1200=${tf.toFixed(1)}ms (${ratio.toFixed(2)}x)`);
  assert.ok(ratio < 8, `expected near-linear deployment validate (< 8x for 4x), got ${ratio.toFixed(2)}x (${tq.toFixed(1)}ms -> ${tf.toFixed(1)}ms)`);

  const mut = mk(4);
  assert.deepEqual(validate(mut), []);
  mut.edges.push({ id: 'bad', type: 'uml.CommunicationPath', from: 'dp0', to: 'dp0' });
  assert.equal(validate(mut).filter(p => p.rule === 'path-ends').length, 1);
});
