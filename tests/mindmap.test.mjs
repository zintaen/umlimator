// The mindmap type, mindmap (work package 4a.4, notes/milestone-4a.md §7), in Node on the sources: its definition,
// examples/bookshop-opening-plan.json (target 25) laid out clean (no overlap, text in its topic, no branch curve through a topic,
// sampled every 4 px) with its names, reading order and describe(), the edge cases of §10.1 drawn clean, the branch
// colours and their contrast in both themes, each validator with a passing and a failing model, every gesture hook's
// commands through apply() (N, F2, Alt + arrows, drops, Delete, Shift + Delete, the outline's Show, L refused), a
// 30-step session undone, redone and reopened, the PDF's rows, Shift + Delete down a 20,000-topic chain, and §11's
// budgets. tests/mindmap.html draws it in Chrome and edits it by pointer and keyboard. Imports src/ to reach the
// internals; lib/umlimator-all.js holds the same code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { diagramOf } from '../src/core/registry.js';
import { apply } from '../src/core/apply.js';
import { history } from '../src/core/history.js';
import { typedEditor } from '../src/canvas/edit.js';
import { textW } from '../src/core/text.js';
import '../src/map/typed.js';
import { layout } from '../src/map/api.js';
import { mapContext } from '../src/map/context.js';
import { validate } from '../src/map/validate.js';
import { describe } from '../src/map/insight.js';
import { tablesOf } from '../src/page/print.js';
import { MM_TYPE, MM_INK, mmProblems, mmAdd, mmMoveTo, mmRemove, mmRename, mmConnect, mmShow, mmRows, mmRun } from '../src/mindmap/mindmap.js';

const EX = () => JSON.parse(readFileSync(new URL('../examples/bookshop-opening-plan.json', import.meta.url), 'utf8'));
const V = m => m.views[0], VID = 'mm-plan', T = 'mindmap.Topic';
const errors = m => validate(m).filter(p => p.level === 'error');
const rules = m => mmProblems(m, V(m)).map(p => [p.level, p.rule, p.ids]);
const cmdsOf = r => (r && Array.isArray(r.commands) ? r.commands : r);
const run = (m, r) => { const c = cmdsOf(r); assert.ok(Array.isArray(c) && c.length, JSON.stringify(r)); const n = apply(m, c); assert.deepEqual(errors(n), []); return n; };
const node = (m, id) => m.nodes.find(n => n.id === id);
const meets = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const within = (b, B, k = .5) => b.x >= B.x - k && b.y >= B.y - k && b.x + b.w <= B.x + B.w + k && b.y + b.h <= B.y + B.h + k;
const ENTRY = MM_TYPE.elements[0];
// the children of a topic as drawn: in nodeIds order, among the shown topics whose parent it is
const kids = (m, id) => V(m).nodeIds.filter(k => node(m, k) && node(m, k).parent === id);

/* §10.1's predicate on the type's geometry: no two topics meet, each topic's text inside it (four lines at most, each
   200 px at most, padding kept), every topic in the bounds, no branch curve through a topic but at its two ends (sampled
   every 4 px), and no layout problem */
function unclean(g, { problems = true } = {}) {
  const bad = problems ? g.problems.map(p => p.message) : [];
  g.nodes.forEach((n, i) => {
    if (!within(n, g.bounds)) bad.push(`${n.id} out of the bounds`);
    g.nodes.slice(0, i).forEach(o => { if (meets(n, o)) bad.push(`${n.id} meets ${o.id}`); });
    const px = n.root ? 15 : 13, pad = n.root ? 14 : 10;
    if (n.lines.length > 4 || n.lines.some(l => textW(l, px) > 200.5) || n.tw + 2 * pad > n.w + .5) bad.push(`${n.id}'s text overflows`); });
  g.mm.links.forEach(l => { const [a, b] = l.p1, [c, e] = l.p2, x = (a + c) / 2, k = Math.max(2, Math.ceil((Math.abs(c - a) + Math.abs(e - b)) / 4));
    for (let i = 1; i < k; i++) { const t = i / k, u = 1 - t, X = u * u * u * a + 3 * u * u * t * x + 3 * u * t * t * x + t * t * t * c, Y = u * u * u * b + 3 * u * u * t * b + 3 * u * t * t * e + t * t * t * e;
      g.nodes.forEach(n => { if (X > n.x + .5 && X < n.x + n.w - .5 && Y > n.y + .5 && Y < n.y + n.h - .5) bad.push(`${l.from} to ${l.to} runs through ${n.id}`); }); } });
  return [...new Set(bad)];
}

test('the definition: the palette\'s Topic, no lines, a layout of its own with no pins, draw, the hooks, §7.2\'s rules, the PDF\'s word', () => {
  const D = diagramOf({ diagram: 'mindmap' });
  assert.equal(D, MM_TYPE);
  assert.deepEqual(D.elements, [{ type: T, label: 'Topic' }]);
  assert.deepEqual(D.lines, []);
  assert.deepEqual([typeof D.layout.run, D.layout.pins, typeof D.draw, typeof D.describe, typeof D.rows, D.word(null, 'x')], ['function', false, 'function', 'function', 'function', 'Topic']);
  assert.deepEqual(Object.keys(D.edits), ['connect', 'moveTo', 'add', 'remove', 'rename', 'field', 'owner']); // field: the Name field, pinned as F2 (audit 44); owner: Owner & move_to_box (audit 86)
  assert.deepEqual(Object.keys(D.rules), ['mindmap-root', 'topic-parent', 'side-first', 'mindmap-depth', 'mindmap-kinds']);
});

test('the mindmap example lays out clean: 22 topics, the root at (0, 0), three branches right and three left as pinned, children in nodeIds order, a curve per topic, no problem', () => {
  const m = EX(), g = layout(m, VID);
  assert.deepEqual(validate(m), []);
  assert.deepEqual(unclean(g), []);
  assert.equal(g.nodes.length, 22); assert.deepEqual(g.edges, []); assert.equal(g.mm.links.length, 21);
  assert.deepEqual([g.byId['mm-opening'].x, g.byId['mm-opening'].y, g.byId['mm-opening'].root], [0, 0, true]);
  const first = g.nodes.filter(n => n.depth === 1);
  assert.deepEqual(first.map(n => [n.id, n.side]), [['mm-catalogue', 'right'], ['mm-website', 'right'], ['mm-launch', 'right'], ['mm-warehouse', 'left'], ['mm-legal', 'left'], ['mm-hosting', 'left']]);
  first.forEach(n => assert.ok(n.side === 'right' ? n.x > g.byId['mm-opening'].x + g.byId['mm-opening'].w : n.x + n.w < 0, n.id));
  // siblings top to bottom in nodeIds order; a parent centred on its children
  const ys = ids => ids.map(id => g.byId[id].y);
  for (const p of ['mm-catalogue', 'mm-website', 'mm-checkout', 'mm-legal']) { const k = kids(m, p), y = ys(k); assert.deepEqual(y, [...y].sort((a, b) => a - b), p);
    const c = n => n.y + n.h / 2, lo = c(g.byId[k[0]]), hi = c(g.byId[k.at(-1)]); assert.ok(Math.abs(c(g.byId[p]) - (lo + hi) / 2) < 30, p); }
  // each first-level branch in a colour of the kind palette, its topics and curves with it; the root in the text's
  assert.deepEqual(first.map(n => n.ink), MM_INK);
  assert.ok(g.nodes.every(n => (n.root ? n.ink === null : n.ink === g.byId[n.branch].ink)));
  assert.ok(g.mm.links.every(l => l.ink === g.byId[l.to].ink && l.first === (g.byId[l.to].depth === 1)));
});

test('the picture: branches as curves in the under layer, 2.5 px from the root and 1.5 px below, each in its branch\'s colour; topics drawn in their branch\'s colour; laid out twice from one memo, the same markup', () => {
  const m = EX(), memos = {}, draw = () => mapContext(m, { memos }).buildView(VID).markup.replace(/\bg\d+-/g, 'g-'), a = draw();
  assert.equal(a, draw());
  const curves = [...a.matchAll(/<path class="mm-branch" d="M[^"]*C[^"]*" fill="none" stroke="var\(--um-k-(\w+)\)" stroke-width="([\d.]+)"/g)];
  assert.equal(curves.length, 21);
  assert.equal(curves.filter(c => c[2] === '2.5').length, 6); assert.equal(curves.filter(c => c[2] === '1.5').length, 15);
  assert.ok(a.indexOf('class="mm-under"') < a.indexOf('class="nodes"'), 'under the topics');
  assert.match(a, /<g class="node mm-topic" data-id="mm-checkout"[^>]*aria-label="Topic Checkout, under Website, 2 subtopics"><title>Checkout<\/title><rect[^>]*class="n-mask"\/><rect[^>]*class="n-body" fill="transparent" stroke="var\(--um-k-lane\)"/);
  assert.match(a, /<g class="node mm-topic mm-root" data-id="mm-opening"[^>]*><title>[^<]*<\/title><rect[^>]*\/><rect[^>]*stroke="var\(--um-text\)" stroke-width="2"/);
  assert.match(a, /class="n-label mm-text" fill="var\(--um-text\)" style="font:600 15px var\(--um-sans, sans-serif\)"[^>]*><tspan[^>]*>Opening the bookshop<\/tspan>/);
  // a long topic wraps to two lines of 200 px at most, each its own tspan
  assert.match(a, /data-id="mm-first-titles"[^]*?<tspan[^>]*>Choose the first 500<\/tspan><tspan[^>]*>titles<\/tspan>/);
});

test('names (A1), reading order (the root, its right branches, then its left, each in pre-order), describe() as that outline, the PDF\'s rows', () => {
  const m = EX(), g = layout(m, VID);
  assert.equal(g.byId['mm-opening'].aria, 'Topic Opening the bookshop, the root, 6 subtopics');
  assert.equal(g.byId['mm-checkout'].aria, 'Topic Checkout, under Website, 2 subtopics');
  assert.equal(g.byId['mm-card-payments'].aria, 'Topic Card payments, under Checkout');
  assert.deepEqual(g.order, V(m).nodeIds, 'the example lists its right branches first, in pre-order');
  const L = apply(m, [{ op: 'set', view: VID, path: ['present', 'mm-catalogue', 'side'], value: 'left' }]), o = layout(L, VID).order;
  assert.deepEqual(o.slice(0, 9), ['mm-opening', 'mm-website', 'mm-storefront', 'mm-checkout', 'mm-card-payments', 'mm-order-emails', 'mm-launch', 'mm-newsletter', 'mm-opening-offer']);
  assert.deepEqual(o.slice(9, 12), ['mm-catalogue', 'mm-first-titles', 'mm-wholesalers'], 'a branch moved left reads after the right ones');
  assert.equal(describe(m, VID).split('\n').slice(0, 6).join('\n'), ['Opening the bookshop: a mindmap of 22 topics.', 'Opening the bookshop', '  Catalogue', '    Choose the first 500 titles', '    Agree terms with two wholesalers', '  Website'].join('\n'));
  assert.equal(describe(m, VID).split('\n').length, 23);
  // a topic that opens a view says so, and carries the drill-down mark
  const op = apply(m, [{ op: 'addView', view: { id: 'gcp', diagram: 'uml.class', title: 'On Google Cloud', nodeIds: [] } }, { op: 'set', id: 'mm-on-gcp', path: 'opensView', value: 'gcp' }]);
  const go = layout(op, VID);
  assert.equal(go.byId['mm-on-gcp'].aria, 'Topic On Google Cloud, under Hosting, opens On Google Cloud');
  assert.ok(go.byId['mm-on-gcp'].w === g.byId['mm-on-gcp'].w + 26 && !unclean(go).length);
  assert.match(mapContext(op).buildView(VID).markup, /data-id="mm-on-gcp"[^]*?<g class="open-hint depth-read"><title>Open On Google Cloud/);
  assert.match(describe(op, VID), /^ {4}On Google Cloud \(opens On Google Cloud\)$/m);
  // the PDF: word Topic, rows its depth and its parent
  assert.deepEqual(MM_TYPE.rows(m, VID, 'mm-checkout'), ['Depth 2', 'Under Website']);
  assert.deepEqual(MM_TYPE.rows(m, VID, 'mm-opening'), ['Depth 0', 'The root']);
  assert.equal(MM_TYPE.rows(m, VID, 'nobody'), null);
  const ctx = mapContext(m), [els] = tablesOf(ctx, ctx.V[VID], ctx.buildGeo(VID)), row = els.rows.find(r => r.includes('<b>Checkout</b>'));
  assert.match(row, /<td>Topic<\/td>/); assert.match(row, /<p>Depth 2<\/p><p>Under Website<\/p>/);
});

/* §10.1's edge cases, built here (4a.7 writes the fixture files): a branch of 30 children; every branch on one side; a
   200-character topic; a topic whose parent is hidden; two roots; a side on a second-level topic; a chain 70 deep; a
   topic whose parent is not a topic */
function edgeCases() {
  const nodes = [{ id: 'r', type: T, label: 'Root' }], ids = ['r'], add = (id, parent, label = id) => { nodes.push({ id, type: T, label, ...(parent ? { parent } : {}) }); ids.push(id); };
  ['a', 'b', 'c'].forEach(x => add(x, 'r', `Branch ${x}`));
  for (let i = 0; i < 30; i++) add(`a${i}`, 'a', `Child ${i}`);
  add('long', 'b', 'A topic of two hundred characters, which wraps to four lines of two hundred pixels and is cut with an ellipsis where it does not fit, so that its box never grows past the width the note sets for it, ever.'.padEnd(200, '.'));
  add('gone', 'b', 'Hidden'); add('orphan', 'gone', 'Its parent is hidden'); ids.splice(ids.indexOf('gone'), 1);
  add('second', null, 'A second root'); add('second-kid', 'second');
  let p = 'c'; for (let i = 1; i <= 70; i++) { add(`d${i}`, p, `Level ${i + 2}`); p = `d${i}`; }
  nodes.push({ id: 'note', type: 'uml.Comment', label: 'A note' }); add('stray', 'note', 'Its parent is a note');
  return { schemaVersion: 2, title: 'Edge cases', nodes, edges: [], views: [{ id: 'edge', diagram: 'mindmap', title: 'Edge cases', nodeIds: ids,
    present: { a: { side: 'right' }, b: { side: 'right' }, c: { side: 'right' }, a3: { side: 'left' } } }] };
}

test('§10.1\'s edge cases lay out clean: 30 children, every branch right, a 200-character topic in four lines, a hidden parent, two roots as two trees, a deep chain, a stray topic', () => {
  const m = edgeCases(), g = layout(m, 'edge');
  assert.deepEqual(unclean(g), []);
  assert.ok(g.nodes.filter(n => n.depth === 1).every(n => n.side === 'right'), 'every branch on one side');
  assert.equal(g.byId.a3.side, 'right', 'a side on a second-level topic is ignored');
  const L = g.byId.long; assert.equal(L.lines.length, 4); assert.ok(L.lines[3].endsWith('…') && L.w <= 220, L.lines);
  assert.equal(g.byId.orphan.parent, 'b', 'a topic whose parent is hidden hangs from its nearest shown ancestor');
  assert.equal(g.byId.d70.depth, 71);
  // the second root (and the stray topic, a root too: its parent is no topic) each drawn as its own tree, under the first
  const roots = g.nodes.filter(n => n.root).map(n => n.id), bottom = id => Math.max(...g.nodes.filter(n => n.root ? n.id === id : false).map(n => n.y));
  assert.deepEqual(roots, ['r', 'second', 'stray']);
  const tree = r => g.nodes.filter(n => n.id === r || n.branch && g.order.indexOf(n.id) > g.order.indexOf(r) && g.order.indexOf(n.id) < (g.order.indexOf(roots[roots.indexOf(r) + 1]) >>> 0));
  assert.ok(Math.max(...tree('r').map(n => n.y + n.h)) < g.byId.second.y && g.byId['second-kid'].y + g.byId['second-kid'].h < g.byId.stray.y, bottom('r'));
  assert.deepEqual(rules(m), [['error', 'topic-parent', ['stray']], ['warning', 'mindmap-root', ['r', 'second']], ['warning', 'mindmap-root', ['r', 'stray']],
    ['warning', 'side-first', ['a3']], ['warning', 'mindmap-depth', ['d64']]]);
  assert.match(describe(m, 'edge'), /^Edge cases: a mindmap of 109 topics in 3 trees\./);
});

test('the branch colours: the kind palette\'s six, cycled over first-level branches; each 3:1 or more against the stage and the panel, in both themes (DoD 8)', () => {
  const m = EX(); m.nodes.push({ id: 'mm-seventh', type: T, label: 'Seventh', parent: 'mm-opening' }); V(m).nodeIds.push('mm-seventh');
  assert.deepEqual(layout(m, VID).nodes.filter(n => n.depth === 1).map(n => n.ink), [...MM_INK, MM_INK[0]]);
  assert.deepEqual(MM_INK, ['public', 'lane', 'ext', 'verb', 'board', 'hook']);
  const cssText = readFileSync(new URL('../lib/umlimator-theme.css', import.meta.url), 'utf8');
  const block = start => { const i = cssText.indexOf(start); return cssText.slice(i, cssText.indexOf('}', i)); };
  const vars = b => Object.fromEntries([...b.matchAll(/--um-([\w-]+):\s*([^;]+);/g)].map(x => [x[1], x[2].trim()]));
  const light = vars(block(':root, umlimator-map[theme="light"]')), dark = { ...light, ...vars(block(':root[data-theme="dark"]')) };
  const hex = (t, k) => { let v = t[k]; for (let i = 0; i < 4 && /^var\(--um-([\w-]+)\)$/.test(v); i++) v = t[v.match(/^var\(--um-([\w-]+)\)$/)[1]]; assert.match(v, /^#[0-9a-f]{6}$/i, k); return [1, 3, 5].map(j => parseInt(v.slice(j, j + 2), 16) / 255); };
  const lum = c => { const f = v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  for (const [name, t] of [['light', light], ['dark', dark]]) for (const k of MM_INK) for (const bg of ['stage-bg', 'panel', 'mask']) {
    const r = ratio(hex(t, `k-${k}`), hex(t, bg)); assert.ok(r >= 3, `${name}: --um-k-${k} on --um-${bg} is ${r.toFixed(2)}:1`); }
});

test('validators: the example breaks no rule; each rule fails on a model that breaks it, naming its rule, its elements and its level', () => {
  assert.deepEqual(rules(EX()), []);
  const bad = (f, want) => { const m = EX(); f(m); assert.deepEqual(rules(m), want); assert.ok(validate(m).some(p => p.rule === want[0][1] && p.level === want[0][0])); };
  bad(m => { m.nodes.push({ id: 'note', type: 'uml.Comment', label: 'note' }); node(m, 'mm-bank').parent = 'note'; }, [['error', 'topic-parent', ['mm-bank']], ['warning', 'mindmap-root', ['mm-opening', 'mm-bank']]]);
  bad(m => { m.nodes.push({ id: 'x', type: T, label: 'Extra' }); V(m).nodeIds.push('x'); }, [['warning', 'mindmap-root', ['mm-opening', 'x']]]);
  bad(m => { V(m).present['mm-checkout'] = { side: 'left' }; }, [['warning', 'side-first', ['mm-checkout']]]);
  bad(m => { V(m).present['mm-catalogue'].side = 'up'; }, [['warning', 'side-first', ['mm-catalogue']]]);
  bad(m => { V(m).present['mm-opening'] = { side: 'left' }; }, [['warning', 'side-first', ['mm-opening']]]);
  bad(m => { let p = 'mm-bank'; for (let i = 0; i < 63; i++) { m.nodes.push({ id: `z${i}`, type: T, label: `z${i}`, parent: p }); V(m).nodeIds.push(`z${i}`); p = `z${i}`; } }, [['warning', 'mindmap-depth', ['z62']]]);
  // 64 levels below the root, no warning: a Mermaid write and read keeps it there (MMR_DEEP)
  const ok = EX(); let p = 'mm-bank'; for (let i = 0; i < 62; i++) { ok.nodes.push({ id: `z${i}`, type: T, label: `z${i}`, parent: p }); V(ok).nodeIds.push(`z${i}`); p = `z${i}`; }
  assert.deepEqual(rules(ok), []);
  // a hidden topic's side, and a side on a topic of no view, say nothing; a hidden root's children are the view's root then
  const h = apply(EX(), { op: 'hide', id: 'mm-catalogue', view: VID }); assert.deepEqual(rules(h), []);
  const top = apply(EX(), { op: 'hide', id: 'mm-opening', view: VID });
  // their sides are kept for the root's return, as a hidden topic's are, and say nothing (audit 26); a root of its own with a side still does
  assert.deepEqual(rules(top).map(r => r[1]), ['mindmap-root', 'mindmap-root', 'mindmap-root', 'mindmap-root', 'mindmap-root']);
});

test('add (N, the palette): a child of the topic selected, after its parent\'s last shown descendant, its id from its words; the root when none is selected; a root when no topic is shown', () => {
  const m = EX(), V0 = V(m);
  assert.deepEqual(mmAdd(m, V0, ENTRY, 'Gift cards', { sel: ['mm-checkout'] }), [{ op: 'add', element: { id: 'gift-cards', type: T, label: 'Gift cards', parent: 'mm-checkout' }, view: VID, index: 9 }]);
  let n = run(m, mmAdd(m, V0, ENTRY, 'Gift cards', { sel: ['mm-checkout'] }));
  assert.deepEqual(kids(n, 'mm-checkout'), ['mm-card-payments', 'mm-order-emails', 'gift-cards']);
  n = run(n, mmAdd(n, V(n), ENTRY, 'Gift cards', { sel: [] }));
  assert.deepEqual([node(n, 'gift-cards-2').parent, V(n).nodeIds.at(-1)], ['mm-opening', 'gift-cards-2'], 'the root when none is selected; a second id from the same words');
  const empty = { schemaVersion: 2, nodes: [], edges: [], views: [{ id: 'e', diagram: 'mindmap', nodeIds: [] }] };
  assert.deepEqual(run(empty, mmAdd(empty, 'e', ENTRY, 'Plan', null)).nodes, [{ id: 'plan', type: T, label: 'Plan' }]);
  assert.ok(mmAdd(m, V0, ENTRY, '  ', { sel: [] }).error);
  assert.equal(mmAdd(m, V0, { type: 'uml.Comment' }, 'x', null), null);
});

test('rename (F2): the topic\'s text; an empty text refused; L refused, said', () => {
  const m = EX();
  assert.equal(node(run(m, mmRename(m, V(m), 'mm-checkout', ' Checkout and pay ')), 'mm-checkout').label, 'Checkout and pay');
  assert.ok(mmRename(m, V(m), 'mm-checkout', ' ').error);
  assert.equal(mmRename(m, V(m), 'nobody', 'x'), null);
  assert.equal(mmConnect(m, V(m), 'mm-checkout', 'mm-launch').error, 'A mindmap has no lines; drop a topic on another to move it');
});

test('Alt + arrows: up and down among its siblings; towards the root promotes, after its old parent; away demotes into the sibling before it; a first-level topic across the root changes side; the root says why it stays', () => {
  const m = EX(), V0 = V(m), mv = (id, by) => mmMoveTo(m, V0, id, { by });
  assert.deepEqual(mv('mm-catalogue', [0, 1]), [{ op: 'move', id: 'mm-catalogue', view: VID, index: 4 }]);
  assert.deepEqual(kids(run(m, mv('mm-catalogue', [0, 1])), 'mm-opening').slice(0, 3), ['mm-website', 'mm-catalogue', 'mm-launch']);
  assert.deepEqual(kids(run(m, mv('mm-order-emails', [0, -1])), 'mm-checkout'), ['mm-order-emails', 'mm-card-payments']);
  assert.deepEqual(mv('mm-catalogue', [0, -1]), [], 'the first stays first');
  assert.deepEqual(mv('mm-launch', [0, 1]), [], 'the last on its side stays last: the left side is not its');
  assert.deepEqual(mv('mm-catalogue', [-1, 0]), [{ op: 'set', view: VID, path: ['present', 'mm-catalogue', 'side'], value: 'left' }]);
  assert.deepEqual(mv('mm-legal', [1, 0]), [{ op: 'set', view: VID, path: ['present', 'mm-legal', 'side'], value: 'right' }], 'on the left, → is towards the root');
  assert.match(mv('mm-catalogue', [1, 0]).error, /No topic above Catalogue/);
  let n = run(m, mv('mm-website', [1, 0])); // demote: into Catalogue, last; its side goes
  assert.deepEqual([node(n, 'mm-website').parent, kids(n, 'mm-catalogue'), V(n).present['mm-website']], ['mm-catalogue', ['mm-first-titles', 'mm-wholesalers', 'mm-website'], {}]);
  assert.deepEqual(rules(n), []);
  n = run(m, mv('mm-checkout', [-1, 0])); // promote: under the root, after Website, on Website's side
  assert.deepEqual([node(n, 'mm-checkout').parent, kids(n, 'mm-opening').slice(0, 4), V(n).present['mm-checkout']], ['mm-opening', ['mm-catalogue', 'mm-website', 'mm-checkout', 'mm-launch'], { side: 'right' }]);
  n = run(m, mv('mm-card-payments', [-1, 0]));
  assert.deepEqual([node(n, 'mm-card-payments').parent, kids(n, 'mm-website')], ['mm-website', ['mm-storefront', 'mm-checkout', 'mm-card-payments']]);
  n = run(m, mv('mm-on-azure', [-1, 0])); assert.equal(node(n, 'mm-on-azure').parent, 'mm-on-gcp', 'on the left, ← is away from the root');
  assert.match(mv('mm-opening', [1, 0]).error, /Opening the bookshop is the root: it stays where it is/);
  assert.equal(mv('mm-catalogue', [1, 1]), null);
  // a first-level topic with no side given: the move sets the others' sides as drawn, so none swings across
  const u = EX(); V(u).present = {};
  const g = layout(u, VID), drawn = Object.fromEntries(g.nodes.filter(x => x.depth === 1).map(x => [x.id, x.side]));
  const c = mmMoveTo(u, V(u), 'mm-launch', { by: [0, -1] });
  assert.deepEqual(c.filter(x => x.op === 'set').map(x => [x.path[1], x.value]), Object.entries(drawn));
  const after = layout(apply(u, c), VID); assert.ok(Object.entries(drawn).every(([id, s]) => after.byId[id].side === s));
  // demoted with no side given: the others pinned as drawn, none on the demoted topic, so side-first stays quiet
  const d = mmMoveTo(u, V(u), 'mm-launch', { by: [1, 0] }), dn = apply(u, d), dg = layout(dn, VID);
  assert.ok(!d.some(x => x.op === 'set' && x.path[1] === 'mm-launch'), JSON.stringify(d));
  assert.deepEqual([node(dn, 'mm-launch').parent, mmProblems(dn, V(dn))], ['mm-catalogue', []]);
  assert.ok(Object.entries(drawn).every(([id, s]) => id === 'mm-launch' || dg.byId[id].side === s));
});

test('drops: on a topic, under it, last; between two siblings, there; a first-level topic on the root\'s other half changes side; a topic between two first-level ones takes their side; never under itself', () => {
  const m = EX(), V0 = V(m), g = layout(m, VID), at = id => [g.byId[id].x + g.byId[id].w / 2, g.byId[id].y + g.byId[id].h / 2], drop = (id, pt) => mmMoveTo(m, V0, id, { pt, geo: g });
  assert.deepEqual(drop('mm-courier', at('mm-launch')), [{ op: 'reparent', id: 'mm-courier', parent: 'mm-launch' }, { op: 'move', id: 'mm-courier', view: VID, index: 12 }]);
  assert.deepEqual(kids(run(m, drop('mm-courier', at('mm-launch'))), 'mm-launch'), ['mm-newsletter', 'mm-opening-offer', 'mm-courier']);
  const between = (a, b) => { const A = g.byId[a], B = g.byId[b]; return [A.x + 4, (A.y + A.h + B.y) / 2]; };
  let n = run(m, drop('mm-storefront', between('mm-newsletter', 'mm-opening-offer')));
  assert.deepEqual([node(n, 'mm-storefront').parent, kids(n, 'mm-launch')], ['mm-launch', ['mm-newsletter', 'mm-storefront', 'mm-opening-offer']]);
  n = run(m, drop('mm-order-emails', between('mm-first-titles', 'mm-wholesalers')));
  assert.deepEqual(kids(n, 'mm-catalogue'), ['mm-first-titles', 'mm-order-emails', 'mm-wholesalers']);
  const R = g.byId['mm-opening'];
  assert.deepEqual(drop('mm-legal', [R.x + R.w - 10, R.y + R.h / 2]), [{ op: 'set', view: VID, path: ['present', 'mm-legal', 'side'], value: 'right' }]);
  assert.deepEqual(drop('mm-legal', [R.x + 10, R.y + R.h / 2]), [], 'its own half: nothing');
  n = run(m, drop('mm-shelving', [R.x + R.w - 10, R.y + R.h / 2])); // a deeper topic on the root: first-level, on the half it was dropped on
  assert.deepEqual([node(n, 'mm-shelving').parent, V(n).present['mm-shelving']], ['mm-opening', { side: 'right' }]);
  n = run(m, drop('mm-legal', between('mm-catalogue', 'mm-website')));
  assert.deepEqual([kids(n, 'mm-opening').slice(0, 3), V(n).present['mm-legal']], [['mm-catalogue', 'mm-legal', 'mm-website'], { side: 'right' }]);
  n = run(m, drop('mm-legal', at('mm-checkout'))); // a first-level topic under another: its side goes
  assert.deepEqual([node(n, 'mm-legal').parent, V(n).present['mm-legal']], ['mm-checkout', {}]);
  assert.deepEqual(rules(n), []);
  assert.match(drop('mm-website', at('mm-card-payments')).error, /under one of its own subtopics/);
  assert.deepEqual(drop('mm-checkout', at('mm-website')), [], 'on its own parent: nothing');
  assert.match(drop('mm-checkout', [R.x - 2000, R.y]).error, /Drop a topic on another/);
  // without the canvas's geometry, the type lays the view out itself
  assert.deepEqual(mmMoveTo(m, V0, 'mm-courier', { pt: at('mm-launch') }), drop('mm-courier', at('mm-launch')));
  // a first-level topic dropped under another, no side given anywhere: the other branches pinned as drawn, none swings
  const u = EX(); V(u).present = {}; const ug = layout(u, VID), drawn = ug.nodes.filter(x => x.depth === 1 && x.id !== 'mm-catalogue');
  const uat = ug.byId['mm-checkout'], un = apply(u, mmMoveTo(u, V(u), 'mm-catalogue', { pt: [uat.x + uat.w / 2, uat.y + uat.h / 2], geo: ug })), after = layout(un, VID);
  assert.deepEqual([node(un, 'mm-catalogue').parent, drawn.filter(x => after.byId[x.id].side !== x.side).map(x => x.id), mmProblems(un, V(un))], ['mm-checkout', [], []]);
});

test('Delete hides a topic\'s branch, said with the count; Shift + Delete deletes it, apply() taking its descendants; the outline\'s Show brings back the topic and what was hidden with it', () => {
  const m = EX(), V0 = V(m);
  let r = mmRemove(m, V0, ['mm-checkout'], false);
  assert.deepEqual(r.commands, ['mm-checkout', 'mm-order-emails', 'mm-card-payments'].map(id => ({ op: 'hide', id, view: VID })));
  assert.equal(r.say, 'Hid Checkout and its 2 subtopics: the outline\'s Show, or undo, brings them back');
  const h = run(m, r); assert.deepEqual([h.nodes.length, V(h).nodeIds.length], [22, 19]);
  assert.equal(mmRemove(m, V0, ['mm-checkout', 'mm-card-payments'], false).commands.length, 3, 'a topic under another selected goes with it');
  r = mmRemove(m, V0, ['mm-website'], true);
  assert.deepEqual([r.commands, r.say], [[{ op: 'delete', id: 'mm-website' }], 'Deleted Website and its 4 subtopics']);
  const d = run(m, r); assert.deepEqual([d.nodes.length, V(d).nodeIds.length], [17, 17]);
  assert.equal(mmRemove(m, V0, ['mm-shelving'], true).say, 'Deleted Shelving and a packing table');
  assert.equal(mmRemove(m, V0, ['mm-catalogue', 'mm-legal'], true).say, 'Deleted Catalogue, Legal and money and their 4 subtopics');
  assert.equal(mmRemove(m, V0, ['ghost'], false), null);
  // Show on the hidden topic: it and the two hidden with it, back where they were
  const s = mmShow(h, V(h), 'mm-checkout');
  assert.deepEqual([s.commands, s.say], [[{ op: 'set', view: VID, path: 'nodeIds', value: V(m).nodeIds }], 'Showed Checkout and 2 subtopics hidden with it']);
  // a hidden topic's descendant shown on its own stays (drawn under Website then, so the branch comes back after it); one
  // with nothing hidden under it is shown by the hook too, after its nearest shown ancestor's last shown descendant (audit 15)
  const part = apply(h, { op: 'set', view: VID, path: 'nodeIds', value: [...V(h).nodeIds, 'mm-card-payments'] });
  assert.deepEqual(mmShow(part, V(part), 'mm-checkout').commands[0].value, [...V(h).nodeIds, 'mm-card-payments', 'mm-checkout', 'mm-order-emails']);
  assert.equal(mmShow(h, V(h), 'mm-card-payments').say, 'Showed Card payments');
  // a lone hidden topic whose child was shown on its own and given a side: the side goes, so no side-first (audit 15)
  const lone = { schemaVersion: 2, nodes: [{ id: 'r', type: T, label: 'R' }, { id: 'h', type: T, label: 'H', parent: 'r' }, { id: 'x', type: T, label: 'X', parent: 'h' }, { id: 'y', type: T, label: 'Y', parent: 'r' }],
    edges: [], views: [{ id: 'v', diagram: 'mindmap', nodeIds: ['r', 'x', 'y'], present: { x: { side: 'left' } } }] };
  assert.deepEqual(mmProblems(apply(lone, mmShow(lone, 'v', 'h').commands), 'v').map(p => p.rule), []);
  assert.equal(mmShow(m, V0, 'mm-checkout'), null, 'shown already');
  // a parent cycle among the hidden (which validation reports) ends the walk: each topic once
  const cyc = { schemaVersion: 2, nodes: [{ id: 'r', type: T, label: 'R' }, { id: 'a', type: T, label: 'A', parent: 'b' }, { id: 'b', type: T, label: 'B', parent: 'a' }], edges: [], views: [{ id: 'v', diagram: 'mindmap', nodeIds: ['r'] }] };
  assert.deepEqual(mmShow(cyc, 'v', 'a').commands[0].value, ['r', 'a', 'b']);
  // Show on a topic whose child was shown alone meanwhile (first-level then): the child is not pinned, so no side-first (audit 14)
  let k = { schemaVersion: 2, nodes: [{ id: 'r', type: T, label: 'R' }, { id: 'a', type: T, label: 'A', parent: 'r' }, { id: 'a1', type: T, label: 'A1', parent: 'a' },
    { id: 'a2', type: T, label: 'A2', parent: 'a' }, { id: 'b', type: T, label: 'B', parent: 'r' }], edges: [], views: [{ id: 'v', diagram: 'mindmap', nodeIds: ['r', 'a', 'a1', 'a2', 'b'] }] };
  k = apply(k, cmdsOf(mmRemove(k, 'v', ['a'], false)));
  k = apply(k, { op: 'set', view: 'v', path: 'nodeIds', value: [...k.views[0].nodeIds, 'a1'] });
  k = apply(k, mmShow(k, 'v', 'a').commands);
  assert.deepEqual(mmProblems(k, 'v').map(p => p.rule), []);
});

/* ---- a 30-step session through the hooks (DoD 6) ---- */
const S = (f, ...a) => m => f(m, V(m), ...a);
const side = (m, id) => layout(m, VID).byId[id].side;
const dropOn = (id, on) => m => { const g = layout(m, VID), t = g.byId[on]; return mmMoveTo(m, V(m), id, { pt: [t.x + t.w / 2, t.y + t.h / 2], geo: g }); };
const STEPS = [
  S(mmAdd, ENTRY, 'Gift cards', { sel: ['mm-checkout'] }),
  S(mmRename, 'gift-cards', 'Gift cards and vouchers'),
  S(mmMoveTo, 'mm-catalogue', { by: [0, 1] }),
  S(mmMoveTo, 'mm-checkout', { by: [-1, 0] }),
  S(mmMoveTo, 'mm-legal', { by: [1, 0] }),
  S(mmRemove, ['mm-shelving'], false),
  S(mmAdd, ENTRY, 'Bookmarks', { sel: ['mm-opening-offer'] }),
  S(mmMoveTo, 'bookmarks', { by: [-1, 0] }),
  S(mmRename, 'mm-opening', 'Opening the bookshop in spring'),
  S(mmMoveTo, 'mm-on-azure', { by: [-1, 0] }),
  S(mmRemove, ['mm-courier'], true),
  dropOn('mm-storefront', 'mm-launch'),
  S(mmMoveTo, 'mm-launch', { by: [0, -1] }),
  S(mmAdd, ENTRY, 'Reviews', { sel: [] }),
  m => mmMoveTo(m, V(m), 'reviews', { by: [side(m, 'reviews') === 'right' ? -1 : 1, 0] }),
  S(mmRemove, ['mm-warehouse'], false),
  S(mmShow, 'mm-warehouse'),
  S(mmRename, 'mm-shelving', 'Shelves'),
  S(mmMoveTo, 'mm-company', { by: [0, 1] }),
  dropOn('mm-newsletter', 'mm-website'),
  S(mmRemove, ['mm-hosting'], true),
  S(mmAdd, ENTRY, 'Signage', { sel: ['mm-warehouse'] }),
  S(mmMoveTo, 'signage', { by: [0, -1] }),
  S(mmRename, 'signage', 'Shop signage'),
  m => mmMoveTo(m, V(m), 'mm-company', { by: [side(m, 'mm-company') === 'right' ? -1 : 1, 0] }),
  () => [{ op: 'set', view: VID, path: 'title', value: 'Opening, edited' }],
  S(mmRemove, ['mm-website'], false),
  S(mmAdd, ENTRY, 'Opening party', { sel: ['mm-launch'] }),
  S(mmMoveTo, 'mm-catalogue', { by: [-1, 0] }),
  S(mmRemove, ['mm-launch'], true),
];
test('a 30-step session through the hooks: each step a transaction that adds no error; undone, redone and reopened, byte-identical; laid out clean', () => {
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
  assert.deepEqual(rules(m), []);
  assert.deepEqual(unclean(layout(m, VID)), []);
  assert.deepEqual([node(m, 'mm-opening').label, node(m, 'mm-launch'), node(m, 'mm-shelving').label], ['Opening the bookshop in spring', undefined, 'Shelves']);
});

const cpu = f => { const c = process.cpuUsage(); f(); const u = process.cpuUsage(c); return (u.user + u.system) / 1000; };
const chain = n => ({ schemaVersion: 2, nodes: Array.from({ length: n }, (_, i) => ({ id: `t${i}`, type: T, label: `t${i}`, ...(i ? { parent: `t${i - 1}` } : {}) })), edges: [],
  views: [{ id: 'c', diagram: 'mindmap', nodeIds: Array.from({ length: n }, (_, i) => `t${i}`) }] });
test('Shift + Delete on the root of a 20,000-topic chain: no throw, every topic gone, the count said; Delete hides the chain; under 1 s in CI, printed against the 100 ms target (CPU, best of three) (timed)', () => {
  const m = chain(20000), best = f => Math.min(...Array.from({ length: 3 }, () => cpu(f)));
  let r; const t = best(() => { r = mmRemove(m, 'c', ['t0'], true); }), n = apply(m, r.commands);
  assert.equal(r.say, 'Deleted t0 and its 19999 subtopics');
  assert.deepEqual([n.nodes.length, V(n).nodeIds.length], [0, 0]);
  let h; const u = best(() => { h = mmRemove(m, 'c', ['t10000'], false); });
  assert.equal(h.commands.length, 10001, 'each hide, and t1\'s side pinned');
  const d = best(() => layout(m, 'c'));
  for (const [k, v] of Object.entries({ delete: t, hide: u, layout: d })) assert.ok(v < 1000, `${k} ${v} ms`);
  console.log(`# a 20,000-topic chain (target 100 ms): Shift + Delete on its root ${t.toFixed(1)} ms, Delete half of it ${u.toFixed(1)} ms, its layout ${d.toFixed(1)} ms`);
});

/* ---- P1 (§11): 300 topics, eight levels, six first-level branches ---- */
function stress() {
  const nodes = [{ id: 't0', type: T, label: 'The plan' }], par = i => (i <= 6 ? 0 : i <= 42 ? i - 6 : 1 + (i * 7) % 36);
  for (let i = 1; i < 300; i++) nodes.push({ id: `t${i}`, type: T, label: `Topic ${i}${i % 5 ? '' : ' with a longer text that wraps'}`, parent: `t${par(i)}` });
  return { schemaVersion: 2, nodes, edges: [], views: [{ id: 'all', diagram: 'mindmap', nodeIds: nodes.map(n => n.id) }] };
}
test('P1 (§11): 300 topics in eight levels: a full layout with markup, a topic renamed, added, moved to the other side and promoted, laid out and drawn, each under 1 s in CI, printed against the 100 ms target (CPU, best of seven after a warm-up) (timed)', () => {
  const M = stress(), g = layout(M, 'all'), draw = m => mapContext(m).buildView('all').markup;
  assert.deepEqual([g.nodes.length, Math.max(...g.nodes.map(n => n.depth)) + 1, g.nodes.filter(n => n.depth === 1).length], [300, 8, 6]);
  assert.deepEqual(errors(M), []); assert.deepEqual(unclean(g), []);
  const edits = { rename: m => mmRename(m, 'all', 't77', 'renamed'), add: m => mmAdd(m, 'all', ENTRY, 'New topic', { sel: ['t9'] }),
    side: m => mmMoveTo(m, 'all', 't3', { by: [layout(m, 'all').byId.t3.side === 'right' ? -1 : 1, 0] }), promote: m => mmMoveTo(m, 'all', 't20', { by: [layout(m, 'all').byId.t20.side === 'right' ? -1 : 1, 0] }) };
  const step = e => m => apply(m, cmdsOf(e(m)));
  draw(M); Object.values(edits).forEach(e => draw(step(e)(M))); // the warm-up
  const best = f => Math.min(...Array.from({ length: 7 }, () => cpu(f)));
  const t = { full: best(() => draw(M)), ...Object.fromEntries(Object.entries(edits).map(([k, e]) => [k, best(() => draw(step(e)(M)))])) };
  for (const [k, v] of Object.entries(t)) assert.ok(v < 1000, `${k} ${v} ms`);
  console.log(`# P1 mindmap (target 100 ms): renamed ${t.rename.toFixed(1)} ms, added ${t.add.toFixed(1)} ms, other side ${t.side.toFixed(1)} ms, promoted ${t.promote.toFixed(1)} ms; full layout and markup ${t.full.toFixed(1)} ms`);
});

test('the type ships in lib/umlimator-all.js only (risks.md C5)', () => {
  const all = readFileSync(new URL('../lib/umlimator-all.js', import.meta.url), 'utf8'), core = readFileSync(new URL('../lib/umlimator.js', import.meta.url), 'utf8');
  for (const k of ["registerDiagramType('mindmap'", 'function mmRun(', "SHAPE['mm-topic'] = "]) { assert.ok(all.includes(k), k); assert.ok(!core.includes(k), k); }
});

test('audit 1: topics in a parent cycle have the depth they are drawn at', () => {
  const T = 'mindmap.Topic', m = { schemaVersion: 2, root: 'v', nodes: [{ id: 'x', type: T, parent: 'y' }, { id: 'y', type: T, parent: 'x' }],
    views: [{ id: 'v', type: 'typed', diagram: 'mindmap', nodeIds: ['x', 'y'], present: { y: { side: 'left' } } }] };
  assert.equal(mmRun(m, m.views[0]).byId.y.depth, 1);
  assert.deepEqual(mmRows(m, m.views[0], 'y'), ['Depth 1', 'Under x']);
  assert.deepEqual(mmRows(m, m.views[0], 'x'), ['Depth 0', 'The root'], 'audit 2: the drawn root says so');
  const m2 = { schemaVersion: 2, root: 'v', nodes: [{ id: 'c', type: T, parent: 'x' }, ...m.nodes], views: [{ id: 'v', type: 'typed', diagram: 'mindmap', nodeIds: ['c', 'x', 'y'] }] };
  const g = mmRun(m2, m2.views[0]);
  for (const id of ['c', 'x', 'y']) assert.equal(mmRows(m2, m2.views[0], id)[1], g.byId[id].parent == null ? 'The root' : `Under ${g.byId[id].parent}`, `audit 2: ${id}'s row names its drawn parent`);
  assert.deepEqual(validate(m).filter(p => p.rule === 'side-first'), [], 'y is first-level: its side is read');
});

test('audit 6: on a topic parent cycle, N, Delete and a drop each return', async () => {
  // a hang would stop this file's process: the gestures run in a child, which a timeout ends
  const { spawnSync } = await import('node:child_process');
  const code = `const W = ${JSON.stringify(new URL('../src/', import.meta.url).href)}; await import(W + 'map/typed.js');
    const { mmAdd, mmRemove, mmMoveTo, mmRun } = await import(W + 'mindmap/mindmap.js'), T = 'mindmap.Topic';
    const m = { schemaVersion: 2, root: 'v', nodes: [{ id: 'a', type: T, label: 'A', parent: 'b' }, { id: 'b', type: T, label: 'B', parent: 'a' }, { id: 'c', type: T, label: 'C', parent: 'a' }],
      views: [{ id: 'v', diagram: 'mindmap', nodeIds: ['a', 'b', 'c'] }] }, b = mmRun(m, 'v').byId.b;
    console.log(JSON.stringify([mmAdd(m, 'v', { type: T }, 'new', {}), mmRemove(m, 'v', ['a'], false), mmRemove(m, 'v', ['c', 'b'], false), mmMoveTo(m, 'v', 'c', { pt: [b.x + 2, b.y + 2] })]));`;
  const r = spawnSync(process.execPath, ['--max-old-space-size=200', '--input-type=module', '-e', code], { encoding: 'utf8', timeout: 30000 });
  assert.equal(r.status, 0, r.stderr || 'timed out');
  const [add, hide, hide2, drop] = JSON.parse(r.stdout);
  assert.equal(add.at(-1).element.parent, 'a', 'N with nothing selected: a child of the drawn root');
  assert.deepEqual(hide.commands.filter(c => c.op === 'hide').map(c => c.id).sort(), ['a', 'b', 'c'], 'Delete on the drawn root hides each topic once');
  assert.deepEqual(hide2.commands.filter(c => c.op === 'hide').map(c => c.id).sort(), ['b', 'c']);
  assert.ok(Array.isArray(drop));
});

test('audit 11: Alt + the arrow towards the root puts the topic after its old parent and before the parent\'s next sibling, nodeIds listed level by level', () => {
  const t = (id, parent) => ({ id, type: T, label: id.toUpperCase(), ...(parent ? { parent } : {}) });
  const m = { schemaVersion: 2, nodes: [t('r'), t('a', 'r'), t('a1', 'a'), t('a2', 'a'), t('x', 'a1'), t('y', 'a1')],
    views: [{ id: 'v', diagram: 'mindmap', nodeIds: ['r', 'a', 'a1', 'a2', 'x', 'y'], present: { a: { side: 'right' } } }] };
  assert.deepEqual(kids(run(m, mmMoveTo(m, 'v', 'x', { by: [-1, 0] })), 'a'), ['a1', 'x', 'a2']);
});

test('audit 12: Delete then the outline\'s Show keeps a first-level topic\'s pinned side (core hide drops present: Delete sets it again)', () => {
  const T = 'mindmap.Topic';
  let m = { schemaVersion: 2, nodes: [{ id: 'r', type: T, label: 'Root' }, { id: 'a', type: T, label: 'A', parent: 'r' }, { id: 'b', type: T, label: 'B', parent: 'r' }, { id: 'c', type: T, label: 'C', parent: 'b' }], edges: [],
    views: [{ id: 'v', diagram: 'mindmap', nodeIds: ['r', 'a', 'b', 'c'], present: { a: { side: 'right' }, b: { side: 'right' } } }] };
  assert.equal(mmRun(m, m.views[0]).byId.b.side, 'right');
  m = apply(m, mmRemove(m, 'v', ['b'], false).commands); assert.deepEqual(m.views[0].nodeIds, ['r', 'a']); assert.deepEqual(mmProblems(m, m.views[0]), []);
  m = apply(m, mmShow(m, 'v', 'b').commands);
  assert.equal(mmRun(m, m.views[0]).byId.b.side, 'right');
});

test('audit 13: N, Delete, Shift + Delete and the outline\'s Show leave the other first-level branches on the sides drawn', () => {
  const T = 'mindmap.Topic', ids = ['a', 'b', 'c', 'd'], sides = m => { const g = mmRun(m, m.views[0]); return ids.filter(id => g.byId[id]).map(id => g.byId[id].side); };
  const m = { schemaVersion: 2, nodes: [{ id: 'r', type: T, label: 'Root' }, ...ids.map(id => ({ id, type: T, label: id.toUpperCase(), parent: 'r' }))], edges: [],
    views: [{ id: 'v', diagram: 'mindmap', nodeIds: ['r', ...ids] }] };
  const was = sides(m), keep = (n, gone) => assert.deepEqual(sides(n), was.filter((s, i) => !gone.includes(ids[i])));
  keep(apply(m, mmRemove(m, 'v', ['a'], false).commands), ['a']);
  keep(apply(m, mmRemove(m, 'v', ['a'], true).commands), ['a']);
  let n = m; for (const t of ['x1', 'x2', 'x3']) n = apply(n, mmAdd(n, 'v', { type: T }, t, { sel: ['a'] }));
  keep(n, []);
  // Show: the branches keep the sides they have while a is hidden
  const h = apply(m, [{ op: 'add', element: { id: 'a1', type: T, label: 'A1', parent: 'a' } }, { op: 'hide', id: 'a', view: 'v' }]), hs = sides(h);
  const back = mmRun(apply(h, mmShow(h, 'v', 'a').commands), h.views[0]); assert.deepEqual(['b', 'c', 'd'].map(id => back.byId[id].side), hs);
});

test('audit 21: Delete on a topic in the view\'s own nodes deletes it (it lives in the view only), with an own subtopic; a model topic under it is hidden as before', () => {
  const m = EX(), v = V(m), root = v.nodeIds[0];
  v.nodes = [{ id: 'own-topic', type: T, label: 'Own topic', parent: root }, { id: 'own-kid', type: T, label: 'Own kid', parent: 'own-topic' }];
  v.nodeIds.push('own-topic', 'own-kid'); v.present = { ...(v.present || {}), 'own-topic': { side: 'left' } };
  assert.ok(layout(m, VID).byId['own-topic']);
  const r = mmRemove(m, v, ['own-topic'], false), n = run(m, r);
  assert.deepEqual(cmdsOf(r).filter(c => c.op === 'hide'), [], 'no hide, which apply() refuses for a view-only topic');
  assert.deepEqual(V(n).nodes, []);
  assert.ok(!V(n).nodeIds.includes('own-topic') && !V(n).nodeIds.includes('own-kid'));
  assert.match(r.say, /^Deleted Own topic/);
  // a model topic shown and selected with it is still only hidden
  const t = v.nodeIds[1], r2 = mmRemove(m, v, [t, 'own-topic'], false), n2 = run(m, r2);
  assert.ok(node(n2, t), 'the model topic stays in the model');
  assert.ok(!V(n2).nodeIds.includes(t) && !V(n2).nodeIds.includes('own-topic'));
});

test('audit 22: N under a view-own topic adds a topic of that view; Delete on a view-own topic deletes only what lives in the view, a model topic under it hidden and kept', () => {
  const base = { schemaVersion: 2, nodes: [{ id: 'r', type: T, label: 'Root' }], views: [{ id: 'v1', diagram: 'mindmap', nodeIds: ['r', 'o'], nodes: [{ id: 'o', type: T, label: 'Own', parent: 'r' }] }] };
  // N under the own topic: a topic of this view only, so no model topic has a parent other views lack
  const added = run(base, mmAdd(base, base.views[0], MM_TYPE.elements[0], 'Budget', { sel: ['o'] }));
  assert.deepEqual(added.nodes.map(n => n.id), ['r']);
  assert.deepEqual(added.views[0].nodes.map(n => [n.id, n.parent]), [['o', 'r'], ['budget', 'o']]);
  // a model topic under the own topic (as a host or an older release wrote it), shown here and in a second view, and one hidden here
  const M = structuredClone(base); M.nodes.push({ id: 'm', type: T, label: 'Model', parent: 'o' }, { id: 'h', type: T, label: 'Hidden', parent: 'm' }, { id: 'n', type: T, label: 'Kept', parent: 'o' });
  M.views[0].nodeIds.push('m', 'n'); M.views.push({ id: 'v2', diagram: 'mindmap', nodeIds: ['r', 'm', 'h'] });
  const r = mmRemove(M, M.views[0], ['o'], false), m2 = apply(M, r.commands);
  assert.deepEqual(m2.nodes.map(n => [n.id, n.parent]), [['r', undefined], ['m', 'r'], ['h', 'm'], ['n', 'r']], 'every model topic kept, moved up to the root');
  assert.deepEqual(m2.views[0].nodeIds, ['r']); assert.deepEqual(m2.views[0].nodes, []);
  assert.deepEqual(m2.views[1].nodeIds, ['r', 'm', 'h'], 'the other view loses nothing');
  assert.match(r.say, /deleted 1 topic that lived in this view only, and hid 2 topics, which the outline's Show brings back/);
  assert.ok(mmShow(m2, 'v1', 'm'), 'the outline\'s Show brings it back');
  // all own, or all model: the messages as before
  assert.match(mmRemove(added, added.views[0], ['o'], false).say, /^Deleted Own and its 1 subtopic: they lived in this view only/);
  assert.match(mmRemove(M, M.views[0], ['m'], false).say, /^Hid Model: the outline's Show/);
  // an own topic with no ancestor left: the model topic under it becomes a root
  const top = { schemaVersion: 2, nodes: [{ id: 'm', type: T, label: 'Model', parent: 'o' }], views: [{ id: 'v', diagram: 'mindmap', nodeIds: ['o', 'm'], nodes: [{ id: 'o', type: T, label: 'Own' }] }] };
  assert.deepEqual(apply(top, mmRemove(top, top.views[0], ['o'], false).commands).nodes, [{ id: 'm', type: T, label: 'Model' }]);
});

// audit 23: a model topic never goes under a topic one view alone holds: a drop on one, or Alt + → into one, is refused and
// said, so no other view gets a topic-parent error or a second root; a view's own topic still moves under one
test('audit 23: a model topic dropped on, or demoted into, a view-own topic is refused; a view-own topic moves there', () => {
  const m0 = EX(); m0.views.push({ ...structuredClone(m0.views[0]), id: 'mm-plan-2', title: 'Second view' });
  const m = apply(m0, [{ op: 'add', in: 'view', view: 'mm-plan', element: { id: 'ideas', type: 'mindmap.Topic', label: 'Ideas', parent: 'mm-opening' }, index: 1 },
    { op: 'add', in: 'view', view: 'mm-plan', element: { id: 'spare', type: 'mindmap.Topic', label: 'Spare', parent: 'mm-opening' }, index: 2 }]);
  assert.deepEqual(validate(m).filter(p => p.level === 'error'), []);
  const V = m.views[0], hook = diagramOf(V).edits.moveTo, g = layout(m, 'mm-plan'), at = id => { const n = g.byId[id]; return { pt: [n.x + n.w / 2, n.y + n.h / 2], geo: g }; };
  for (const f of [hook, mmMoveTo]) {
    assert.match(f(m, 'mm-plan', 'mm-wholesalers', at('ideas')).error, /Ideas lives in this view only/, 'a drop');
    const right = g.nodes.filter(n => n.depth === 1 && n.side === 'right').map(n => n.id), below = right.slice(right.indexOf('ideas') + 1).find(id => id !== 'spare'); // its sibling before is a view-own topic
    assert.ok(MM_TYPE && below, 'a model topic below the own one');
    const r = f(m, 'mm-plan', below, { by: [g.byId[below].side === 'right' ? 1 : -1, 0], geo: g });
    assert.ok(r && r.error && /lives in this view only/.test(r.error), JSON.stringify(r));
  }
  // a view-own topic dropped on another: moved, no error
  const r = hook(m, 'mm-plan', 'spare', at('ideas')), a = apply(m, Array.isArray(r) ? r : r.commands);
  assert.equal(a.views[0].nodes.find(n => n.id === 'spare').parent, 'ideas');
  assert.deepEqual(validate(a).filter(p => p.level === 'error' || p.rule === 'mindmap-root'), []);
});

// audit 26: the outline's Show on a root whose first-level topics were shown before it dropped their sides (they swung
// across), and a Show or a drop that takes topics off the first level left their sides (side-first warnings it brought)
test('audit 26: Show keeps a first-level topic\'s side and clears one no longer first-level; a dropped root clears its first-level topics\' sides', () => {
  const T = 'mindmap.Topic', sides = (m, v = 'v') => validate(m).filter(p => p.rule === 'side-first').map(p => p.message);
  let m = { schemaVersion: 2, nodes: [{ id: 'r', type: T, label: 'Root' }, { id: 'a', type: T, label: 'A', parent: 'r' }, { id: 'b', type: T, label: 'B', parent: 'r' }, { id: 'a1', type: T, label: 'A1', parent: 'a' }],
    edges: [], views: [{ id: 'v', diagram: 'mindmap', nodeIds: ['r', 'a', 'a1', 'b'], present: { a: { side: 'left' } } }] };
  const go = r => { m = apply(m, Array.isArray(r) ? r : r.commands); return sides(m); };
  assert.deepEqual(go(mmRemove(m, 'v', ['a'], false)), []); assert.deepEqual(go(mmRemove(m, 'v', ['r'], false)), []);
  assert.deepEqual(go(mmShow(m, 'v', 'a')), [], 'a, back as a root while r is hidden, keeps its side for r\'s return: no warning');
  assert.deepEqual(go(mmShow(m, 'v', 'r')), []);
  assert.equal(m.views[0].present.a.side, 'left');
  assert.deepEqual(layout(m, 'v').nodes.map(n => `${n.id}:${n.depth}:${n.side}`), ['r:0:null', 'a:1:left', 'a1:2:left', 'b:1:right']);
  // a true root shown with a side loses it; a topic shown at depth 2 loses its own
  const lone = { schemaVersion: 2, nodes: [{ id: 'r', type: T, label: 'Root' }, { id: 'x', type: T, label: 'X', parent: 'r' }, { id: 'y', type: T, label: 'Y', parent: 'x' }],
    edges: [], views: [{ id: 'v', diagram: 'mindmap', nodeIds: ['x'], present: { r: { side: 'left' }, y: { side: 'right' } } }] };
  for (const [id, shown] of [['r', ['x']], ['y', ['r', 'x']]]) { lone.views[0].nodeIds = shown; lone.views[0].present = { [id]: { side: 'left' } }; const r = mmShow(lone, 'v', id); assert.ok(r.commands.some(c => c.op === 'set' && String(c.path) === `present,${id},side` && c.value === undefined), id);
    assert.deepEqual(sides(apply(lone, r.commands)), [], id); }
  // a second root dropped on a topic of the first tree: its first-level topics' sides go, none pinned
  const two = { schemaVersion: 2, nodes: [{ id: 'r', type: T, label: 'Root' }, { id: 'a', type: T, label: 'A', parent: 'r' }, { id: 'r2', type: T, label: 'Second' }, { id: 'b', type: T, label: 'B', parent: 'r2' }, { id: 'c', type: T, label: 'C', parent: 'r2' }],
    edges: [], views: [{ id: 'v', diagram: 'mindmap', nodeIds: ['r', 'a', 'r2', 'b', 'c'], present: { b: { side: 'left' } } }] };
  for (const on of ['a', 'r']) { const g = layout(two, 'v'), A = g.byId[on], cmds = mmMoveTo(two, 'v', 'r2', { pt: [A.x + A.w / 4, A.y + A.h / 2], geo: g });
    assert.ok(cmds.some(c => c.op === 'reparent'), on); assert.deepEqual(sides(apply(two, cmds)), [], `dropped on ${on}`);
    assert.ok(!cmds.some(c => c.op === 'set' && Array.isArray(c.path) && ['b', 'c'].includes(c.path[1]) && c.value !== undefined), `no side pinned on r2's topics (${on})`); }
});

test('audit 28: a node a mindmap view lists that is no topic (no type, a typo in its type) is not drawn, and validate() says so, each once', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'r', type: 'mindmap.Topic', label: 'Root' }, { id: 'a', type: 'mindmap.Topic', label: 'A', parent: 'r' },
    { id: 'x', label: 'Untyped idea', parent: 'r' }, { id: 'y', type: 'mindmap.Topc', label: 'Typo idea', parent: 'r' }], edges: [], views: [{ id: 'v', diagram: 'mindmap', nodeIds: ['r', 'a', 'x', 'y', 'x'] }] };
  assert.deepEqual(layout(m, 'v').nodes.map(n => n.id), ['r', 'a']);
  assert.deepEqual(validate(m).filter(p => p.rule === 'mindmap-kinds').map(p => [p.level, p.path, p.ids, p.message]), [
    ['warning', 'views[0].nodeIds[2]', ['x'], 'mindmap-kinds: "x" ("Untyped idea") has no type, so it is no mindmap topic: not drawn'],
    ['warning', 'views[0].nodeIds[3]', ['y'], 'mindmap-kinds: "y" ("Typo idea") is of type "mindmap.Topc", which is no mindmap topic: not drawn']]);
  const ok = structuredClone(m); ok.views[0].nodeIds = ['r', 'a'];
  assert.deepEqual(validate(ok).filter(p => p.rule === 'mindmap-kinds'), [], 'topics only: nothing said');
});

// audit 27: a topic's text split on \n only, so a lone carriage return or U+2028 drew as a space, though the Mermaid writer
// writes either as a line break (and read back, it draws two lines); every break brLines reads breaks a line now
test('audit 27: a topic\'s text breaks at \\r, \\r\\n, U+2028 and U+2029 as at \\n', () => {
  for (const br of ['\n', '\r', '\r\n', ' ', ' ']) {
    const m = { schemaVersion: 2, root: 'v', nodes: [{ id: 'r', type: T, label: 'Root' }, { id: 'a', type: T, parent: 'r', label: `First${br}Second` }], edges: [], views: [{ id: 'v', diagram: 'mindmap', nodeIds: ['r', 'a'] }] };
    assert.deepEqual(mmRun(m, m.views[0]).byId.a.lines, ['First', 'Second'], JSON.stringify(br));
  }
});

// audit 29: the PDF listed every element the view names, a class or an untyped node a mindmap does not draw too, each a "Topic"
test('audit 29: the PDF\'s Elements table lists the topics drawn, each once: a node of another kind, not drawn, is not a Topic row', () => {
  const m = { schemaVersion: 2, title: 'Plan', nodes: [{ id: 'r', type: T, label: 'Root' }, { id: 'a', type: T, label: 'A', parent: 'r' }, { id: 'cls', type: 'uml.Class', label: 'Order' }, { id: 'bare', label: 'Untyped note' }],
    edges: [], views: [{ id: 'v', diagram: 'mindmap', nodeIds: ['r', 'a', 'cls', 'bare', 'a'] }] };
  assert.deepEqual(layout(m, 'v').nodes.map(n => n.id), ['r', 'a']);
  const ctx = mapContext(m), [els] = tablesOf(ctx, ctx.V.v, ctx.buildGeo('v')), names = els.rows.map(r => /<b>(.*?)<\/b>/.exec(r)[1]);
  assert.match(els.title, /^Elements <span>2<\/span>$/);
  assert.deepEqual(names, ['Root', 'A']);
  assert.match(describe(m, 'v'), /^v: a mindmap of 2 topics\./);
  const ex = EX(), ec = mapContext(ex);
  assert.equal(tablesOf(ec, ec.V[VID], ec.buildGeo(VID))[0].rows.length, ex.views[0].nodeIds.length, 'the example as before');
});

test('audit 33: a topic that opens a view titled "" keeps its mark and its note, named by the view\'s id', () => {
  const m = { schemaVersion: 2, edges: [], nodes: [{ id: 'r', type: T, label: 'Root' }, { id: 'a', type: T, label: 'Alpha', parent: 'r', opensView: 'other' }],
    views: [{ id: 'mm', diagram: 'mindmap', title: 'Plan', nodeIds: ['r', 'a'] }, { id: 'other', title: '', nodeIds: [] }] };
  const a = layout(m, 'mm').nodes.find(n => n.id === 'a');
  assert.equal(a.opens, 'other'); assert.equal(a.aria, 'Topic Alpha, under Root, opens other');
  assert.ok(describe(m, 'mm').split('\n').includes('  Alpha (opens other)'), describe(m, 'mm'));
});

// audit 34: a topic labelled "" (the Mermaid reader's a[""]) was drawn empty and named "Topic , under Plan": by its id, as a map's card
test('audit 34: a topic labelled "" is drawn and named by its id, never an empty name', () => {
  const m = { schemaVersion: 2, title: 'T', nodes: [{ id: 'root', type: 'mindmap.Topic', label: 'Plan' }, { id: 'a', type: 'mindmap.Topic', label: '', parent: 'root' }, { id: 'a1', type: 'mindmap.Topic', label: 'Detail', parent: 'a' }, { id: 'z', type: 'mindmap.Topic', label: 0, parent: 'root' }], views: [{ id: 'v', diagram: 'mindmap', nodeIds: ['root', 'a', 'a1', 'z'] }] };
  const g = layout(m, 'v'), by = Object.fromEntries(g.nodes.map(n => [n.id, n]));
  assert.equal(by.a.label, 'a'); assert.equal(by.a.aria, 'Topic a, under Plan, 1 subtopic'); assert.equal(by.a1.aria, 'Topic Detail, under a');
  assert.equal(by.z.label, '0'); // a number is a label, 0 too
  assert.ok(!/ ,|under $|^\s*$/m.test(describe(m, 'v')), describe(m, 'v'));
  // hostile: markup in a label stays text in the picture
  const h = structuredClone(m); h.nodes[1].label = '<img src=x onerror=alert(1)>';
  assert.ok(!mapContext(h).buildView('v').markup.includes('<img'));
});

test('audit 43: a subtopic dropped on another branch, or moved by Alt + arrows, swings no first-level branch, the one dropped on among them', () => {
  for (const keep of [false, true]) {
    let m = EX(); if (!keep) delete V(m).present; // a Mermaid import's map: no side stored
    if (keep) m = run(m, mmAdd(m, V(m), ENTRY, 'Marketing', { sel: [m.nodes.find(n => !n.parent).id] })); // one added since, with no side
    const g = mmRun(m, V(m)), sides = x => Object.fromEntries(mmRun(x, V(x)).nodes.filter(n => n.depth === 1).map(n => [n.id, n.side]));
    const before = sides(m), firsts = Object.keys(before), deep = g.nodes.filter(n => n.depth >= 2);
    const same = (r, what, moved) => { const c = cmdsOf(r); if (!Array.isArray(c) || !c.length) return; const a = sides(apply(m, c));
      for (const k of firsts) if (k !== moved) assert.equal(a[k], before[k], `${keep ? 'kept sides' : 'no sides'}: ${what} swung ${k}`); };
    for (const T of deep) {
      for (const k of firsts) { if (k === T.parent) continue; const t = g.byId[k]; same(mmMoveTo(m, V(m), T.id, { pt: [t.x + t.w / 2, t.y + t.h / 2] }), `${T.id} dropped on ${k}`); }
      const out = T.side === 'right' ? 1 : -1;
      same(mmMoveTo(m, V(m), T.id, { by: [out, 0] }), `Alt + ${out > 0 ? 'Right' : 'Left'} on ${T.id}`); // demote
      same(mmMoveTo(m, V(m), T.id, { by: [-out, 0] }), `Alt + ${out > 0 ? 'Left' : 'Right'} on ${T.id}`, T.id); // promote
    }
  }
});

// audit 44: F2 (and the panel's Name field) on any topic of a map with no side stored pins the first-level topics first, as every
// other gesture does, so a text that changes a band never swings the other branches across
test('a topic renamed, by F2 or the Name field, leaves every first-level topic on its side (audit 44)', () => {
  const M = EX(); delete V(M).present; // as a Mermaid import gives it: no side stored
  const sides = m => Object.fromEntries(mmRun(m, V(m)).nodes.filter(n => n.depth === 1).map(n => [n.id, n.side]));
  const before = sides(M), long = 'a much longer text for this topic, so that it wraps onto four lines of two hundred pixels each and its band grows taller than before it was renamed';
  let checked = 0;
  for (const n of mmRun(M, V(M)).nodes) { if (n.root) continue;
    for (const text of [long, 'x']) for (const how of ['rename', 'field']) {
      const r = how === 'rename' ? mmRename(M, V(M), n.id, text) : MM_TYPE.edits.field(M, V(M), n.id, 'label', text);
      assert.deepEqual(r.at(-1), { op: 'set', id: n.id, path: 'label', value: text });
      assert.deepEqual(sides(apply(M, r)), before, `${how} ${n.id} to ${text.length} characters`); checked++; } }
  assert.ok(checked > 40);
  assert.equal(MM_TYPE.edits.field(M, V(M), 'mm-launch', 'props.note', 'x'), null, 'another field: the default');
  assert.deepEqual(mmRename(EX(), V(EX()), 'mm-launch', 'Launch day').length, 1, 'sides stored: nothing to pin');
});

// audit 52: Shift + Delete of a model topic counts the subtopics another view holds as its own under it, which apply() deletes
// all the same (as cloud's clRemove, audit 51); a model topic under one a view alone holds is lifted, not counted
test('audit 52: Shift + Delete of a model topic counts another view\'s own subtopics under it', () => {
  const T = 'mindmap.Topic', m = { schemaVersion: 2, nodes: [{ id: 'r', type: T, label: 'Root' }, { id: 'a', type: T, label: 'A', parent: 'r' }], edges: [],
    views: [{ id: 'v1', diagram: 'mindmap', nodeIds: ['r', 'a'] }, { id: 'v2', diagram: 'mindmap', nodeIds: ['r', 'a', 'b', 'c'], nodes: [{ id: 'b', type: T, label: 'B', parent: 'a' }, { id: 'c', type: T, label: 'C', parent: 'b' }] }] };
  for (const v of m.views) { const r = mmRemove(m, v, ['a'], true), n = apply(m, r.commands);
    assert.equal(r.say, 'Deleted A and its 2 subtopics', v.id); assert.deepEqual(n.views[1].nodes, [], v.id); }
});

test('audit 58: a topic with no spaces (Chinese, Japanese, a long URL) wraps to its four lines of 200 px between two characters', () => {
  for (const label of ['为书店开业准备第一批五百种图书并与两家批发商谈好退货条款和付款期限', '書店の開店に向けて最初の五百冊を選び、二つの卸売業者と返品条件と支払期限を決める', 'https://example.com/bookshop/opening/plan/first-five-hundred-titles/returns']) {
    const m = { schemaVersion: 2, nodes: [{ id: 'r', type: 'mindmap.Topic', label: 'root' }, { id: 'a', type: 'mindmap.Topic', label, parent: 'r' }], views: [{ id: 'v', diagram: 'mindmap', nodeIds: ['r', 'a'] }] };
    const ls = layout(m, 'v').byId.a.lines;
    assert.ok(ls.length > 1 && ls.every(l => textW(l, 13) <= 200), JSON.stringify(ls));
    assert.equal(ls.join(''), label, 'joined with no space, nothing lost');
  }
  // a Japanese closing mark stays with the character before it
  const ja = layout({ schemaVersion: 2, nodes: [{ id: 'a', type: 'mindmap.Topic', label: '書店の開店に向けて最初の五百冊を選び、二つの卸売業者と返品条件と支払期限を決める' }], views: [{ id: 'v', diagram: 'mindmap', nodeIds: ['a'] }] }, 'v').byId.a.lines;
  assert.ok(ja.every(l => !/^[、。」]/.test(l)), JSON.stringify(ja));
  // English topics wrap as before, at spaces
  const en = layout({ schemaVersion: 2, nodes: [{ id: 'a', type: 'mindmap.Topic', label: 'Choose the first five hundred titles for the shelves' }], views: [{ id: 'v', diagram: 'mindmap', nodeIds: ['a'] }] }, 'v').byId.a.lines;
  assert.equal(en.join(' '), 'Choose the first five hundred titles for the shelves');
});

test('audit 84 #21: mindmap tablesOf() and MM_TYPE.rows() scale near-linearly with and without view.nodes (timed)', () => {
  const mkMM = (n, own = false) => {
    const nodes = [{ id: 'r', type: T, label: 'Root' }], nodeIds = ['r'];
    for (let i = 1; i < n; i++) {
      nodes.push({ id: `t${i}`, type: T, label: `Topic ${i}`, parent: i <= 6 ? 'r' : `t${Math.floor(i / 2)}` });
      nodeIds.push(`t${i}`);
    }
    return own
      ? { schemaVersion: 2, nodes: [], edges: [], views: [{ id: 'v', diagram: 'mindmap', nodeIds, nodes }] }
      : { schemaVersion: 2, nodes, edges: [], views: [{ id: 'v', diagram: 'mindmap', nodeIds }] };
  };
  const best = (mk, q, f, fn, k = 3) => {
    fn(mk(30));
    let bq = Infinity, bf = Infinity, outF;
    for (let i = 0; i < k; i++) {
      const mq = mk(q); const t0 = performance.now(); fn(mq); bq = Math.min(bq, performance.now() - t0);
      const mf = mk(f); const t1 = performance.now(); outF = fn(mf); bf = Math.min(bf, performance.now() - t1);
    }
    return [bq, bf, bf / Math.max(bq, 1), outF];
  };
  for (const own of [false, true]) {
    const [tq, tf, ratio, ts] = best(n => mkMM(n, own), 500, 2000, m => {
      const ctx = mapContext(m), v = ctx.V.v;
      const g = { nodes: v.nodeIds.map(id => ({ id, label: ctx.N[id].label })), edges: [] };
      return tablesOf(ctx, v, g);
    });
    const [rq, rf, rRatio] = best(n => mkMM(n, own), 500, 2000, m => {
      const v = m.views[0];
      return v.nodeIds.map(id => MM_TYPE.rows(m, v, id));
    });
    console.log(`# mindmap own=${own} tablesOf=${tq.toFixed(1)}->${tf.toFixed(1)}ms(${ratio.toFixed(2)}x) direct=${rq.toFixed(1)}->${rf.toFixed(1)}ms(${rRatio.toFixed(2)}x)`);
    assert.equal(ts[0].rows.length, 2000);
    assert.equal(MM_TYPE.rows(mkMM(10, own), 'v', 'r').join(' / '), 'Depth 0 / The root');
    assert.equal(MM_TYPE.rows(mkMM(10, own), 'v', 't1').join(' / '), 'Depth 1 / Under Root');
    assert.ok(ratio < 8, `own=${own} tablesOf ratio ${ratio.toFixed(2)}x`);
    assert.ok(rRatio < 8, `own=${own} MM_TYPE.rows ratio ${rRatio.toFixed(2)}x`);
  }
  assert.deepEqual(validate(mkMM(500, false)), []);

  // Cache invalidates cleanly when view.nodes / nodeIds / model.nodes change in place
  const mMut = mkMM(6, true), ctxMut = mapContext(mMut), vMut = ctxMut.V.v;
  const g0 = { nodes: vMut.nodeIds.map(id => ({ id, label: ctxMut.N[id].label })), edges: [] };
  assert.equal(tablesOf(ctxMut, vMut, g0)[0].rows.length, 6);
  const extra = { id: 'extra', type: T, label: 'Extra Topic', parent: 't1' };
  vMut.nodes.push(extra);
  vMut.nodeIds.push('extra');
  ctxMut.N.extra = extra;
  const g1 = { nodes: vMut.nodeIds.map(id => ({ id, label: ctxMut.N[id].label })), edges: [] };
  const tsMut = tablesOf(ctxMut, vMut, g1);
  assert.equal(tsMut[0].rows.length, 7);
  assert.ok(tsMut[0].rows[6].includes('Under Topic 1'));
});

test('audit 86 [12]: MM_TYPE.edits.owner and mmOwner keep first-level sides pinned, clear non-first-level sides, and guard root, topic-parent, cycle, and view-own invariants', async () => {
  const { mmOwner } = await import('../src/mindmap/mindmap.js');
  assert.equal(typeof mmOwner, 'function');
  assert.equal(typeof MM_TYPE.edits.owner, 'function');

  const EDIT = fileURLToPath(new URL('../umlimator_edit.mjs', import.meta.url));
  const runEdit = (model, steps) => {
    const r = spawnSync(process.execPath, [EDIT], { input: JSON.stringify({ model, steps }), encoding: 'utf8', timeout: 5000 });
    assert.equal(r.status, 0, r.stderr || r.error?.message);
    return JSON.parse(r.stdout);
  };
  const sides = (m, vid = 'v') => Object.fromEntries(layout(m, vid).nodes.filter(n => n.depth === 1).map(n => [n.id, n.side]));
  const topic = (id, label, parent) => ({ id, type: T, label, ...(parent ? { parent } : {}) });

  // 1) Stored present.<id>.side: moving a first-level branch under another topic clears its side (no side-first warning)
  const pinnedModel = {
    schemaVersion: 2,
    nodes: [
      topic('opening', 'Opening the bookshop'),
      topic('catalogue', 'Catalogue', 'opening'),
      topic('first-titles', 'Choose the first 500 titles', 'catalogue'),
      topic('website', 'Website', 'opening'),
      topic('checkout', 'Checkout', 'website'),
      topic('launch', 'Launch', 'opening'),
      topic('newsletter', 'Newsletter', 'launch'),
      topic('warehouse', 'Warehouse', 'opening'),
      topic('legal', 'Legal and money', 'opening'),
      topic('hosting', 'Hosting', 'opening'),
    ],
    edges: [],
    views: [{
      id: 'v', diagram: 'mindmap',
      nodeIds: ['opening', 'catalogue', 'first-titles', 'website', 'checkout', 'launch', 'newsletter', 'warehouse', 'legal', 'hosting'],
      present: {
        catalogue: { side: 'right' }, website: { side: 'right' }, launch: { side: 'right' },
        warehouse: { side: 'left' }, legal: { side: 'left' }, hosting: { side: 'left' },
      },
    }],
  };
  const beforePinned = sides(pinnedModel);
  const c1 = MM_TYPE.edits.owner(pinnedModel, pinnedModel.views[0], 'catalogue', 'launch');
  const m1 = run(pinnedModel, c1);
  assert.equal(node(m1, 'catalogue').parent, 'launch');
  assert.equal(V(m1).present.catalogue?.side, undefined);
  assert.deepEqual(validate(m1), []);
  for (const [k, s] of Object.entries(beforePinned)) if (k !== 'catalogue') assert.equal(sides(m1)[k], s, k);

  // Also via umlimator_edit.mjs move_to_box
  const e1 = runEdit(pinnedModel, [{ tool: 'move_to_box', view: 'v', id: 'catalogue', box: 'launch' }]);
  assert.equal(e1.error, undefined, e1.error);
  assert.deepEqual(e1.problems, []);
  assert.equal(e1.model.views[0].present.catalogue?.side, undefined);

  // 2) Mermaid-style (no present) and partial-present: remaining unpinned first-level topics are pinned so none flips
  for (const partial of [false, true]) {
    const u = structuredClone(pinnedModel);
    if (!partial) delete V(u).present;
    else V(u).present = { catalogue: { side: 'right' }, website: { side: 'right' } };
    const beforeU = sides(u);
    const moved = run(u, mmOwner(u, V(u), 'catalogue', 'launch'));
    assert.deepEqual(validate(moved), []);
    for (const [k, s] of Object.entries(beforeU)) if (k !== 'catalogue') assert.equal(sides(moved)[k], s, `partial=${partial} ${k}`);

    // Promoting depth-2 checkout under root opening pins unpinned branches too
    const promoted = run(u, MM_TYPE.edits.owner(u, V(u), 'checkout', 'opening'));
    assert.deepEqual(validate(promoted), []);
    for (const [k, s] of Object.entries(beforeU)) assert.equal(sides(promoted)[k], s, `promote partial=${partial} ${k}`);
  }

  // 3) parent: null refuses creating a second root (both shown root and hidden root), while clearing broken topic-parent or cycle works
  const rDetached = MM_TYPE.edits.owner(pinnedModel, pinnedModel.views[0], 'catalogue', null);
  assert.match(rDetached.error, /mindmap-root/);
  const eDetached = runEdit(pinnedModel, [{ tool: 'move_to_box', view: 'v', id: 'catalogue', box: null }]);
  assert.match(eDetached.error, /^move_to_box: mindmap-root:/);

  const hiddenRoot = structuredClone(pinnedModel);
  V(hiddenRoot).nodeIds = V(hiddenRoot).nodeIds.filter(id => id !== 'opening');
  assert.match(mmOwner(hiddenRoot, V(hiddenRoot), 'catalogue', null).error, /mindmap-root/);

  const strayModel = {
    schemaVersion: 2,
    nodes: [topic('r', 'Root'), topic('a', 'A', 'r'), { id: 'note', type: 'uml.Comment', label: 'Note' }, topic('stray', 'Stray', 'note')],
    edges: [],
    views: [{ id: 'v', diagram: 'mindmap', nodeIds: ['r', 'a', 'stray'] }],
  };
  const strayCleared = apply(strayModel, MM_TYPE.edits.owner(strayModel, V(strayModel), 'stray', null) ?? [{ op: 'reparent', id: 'stray', parent: null }]);
  assert.equal(node(strayCleared, 'stray').parent, undefined);
  assert.deepEqual(errors(strayCleared), []);

  const cycleModel = {
    schemaVersion: 2,
    nodes: [topic('a', 'A', 'b'), topic('b', 'B', 'a')],
    edges: [],
    views: [{ id: 'v', diagram: 'mindmap', nodeIds: ['a', 'b'], present: { b: { side: 'left' } } }],
  };
  const cycleBroken = apply(cycleModel, mmOwner(cycleModel, V(cycleModel), 'a', null) ?? [{ op: 'reparent', id: 'a', parent: null }]);
  assert.deepEqual([node(cycleBroken, 'a').parent, node(cycleBroken, 'b').parent], [undefined, 'a']);
  assert.deepEqual(validate(cycleBroken), []);

  // 4) Merging a second root under the first root or a deeper topic clears its children's sides without pinning them
  const twoRoots = {
    schemaVersion: 2,
    nodes: [topic('r', 'Root'), topic('a', 'A', 'r'), topic('r2', 'Second'), topic('b', 'B', 'r2'), topic('c', 'C', 'r2')],
    edges: [],
    views: [{ id: 'v', diagram: 'mindmap', nodeIds: ['r', 'a', 'r2', 'b', 'c'], present: { b: { side: 'left' } } }],
  };
  const mergedUnderA = run(twoRoots, mmOwner(twoRoots, V(twoRoots), 'r2', 'a'));
  assert.deepEqual(validate(mergedUnderA), []);
  assert.equal(V(mergedUnderA).present.b?.side, undefined);
  assert.equal(sides(mergedUnderA).a, 'right');

  // 5) Guards: non-topic parent, non-topic node, self/descendant cycle, view-own owner for model topic, and no-op
  assert.match(mmOwner(strayModel, V(strayModel), 'a', 'note').error, /topic-parent/);
  assert.match(mmOwner(strayModel, V(strayModel), 'note', 'r').error, /mindmap-kinds/);
  assert.match(mmOwner(pinnedModel, V(pinnedModel), 'catalogue', 'catalogue').error, /under itself/);
  assert.match(mmOwner(pinnedModel, V(pinnedModel), 'catalogue', 'first-titles').error, /own subtopics/);
  assert.deepEqual(mmOwner(pinnedModel, V(pinnedModel), 'catalogue', 'opening'), []);

  const ownModel = {
    schemaVersion: 2,
    nodes: [topic('r', 'Root'), topic('a', 'A', 'r')],
    edges: [],
    views: [{
      id: 'v', diagram: 'mindmap', nodeIds: ['r', 'a', 'o1', 'o2'],
      nodes: [topic('o1', 'Own 1', 'r'), topic('o2', 'Own 2', 'r')],
    }],
  };
  for (const fn of [MM_TYPE.edits.owner, mmOwner]) {
    assert.match(fn(ownModel, V(ownModel), 'a', 'o1').error, /lives in this view only/);
  }
  const ownMoved = run(ownModel, MM_TYPE.edits.owner(ownModel, V(ownModel), 'o2', 'o1'));
  assert.equal(V(ownMoved).nodes.find(n => n.id === 'o2').parent, 'o1');
  assert.deepEqual(validate(ownMoved), []);
});

test('audit 86 [14]: mmRemove skips view.subject hide when !fromModel and preserves remaining topics and sides', () => {
  const EDIT = fileURLToPath(new URL('../umlimator_edit.mjs', import.meta.url));
  const runEdit = (model, steps) => {
    const r = spawnSync(process.execPath, [EDIT], { input: JSON.stringify({ model, steps }), encoding: 'utf8', timeout: 5000 });
    assert.equal(r.status, 0, r.stderr || r.error?.message);
    return JSON.parse(r.stdout);
  };
  const topic = (id, label, parent) => ({ id, type: T, label, ...(parent ? { parent } : {}) });

  // 1) view.subject with subtopics: skips hiding subject r, hides subtopic a, pins r and b, applies cleanly
  const m = {
    schemaVersion: 2,
    nodes: [topic('root', 'Plan'), topic('r', 'Root', 'root'), topic('a', 'A', 'r'), topic('b', 'B', 'root')],
    edges: [],
    views: [{ id: 'v', diagram: 'mindmap', subject: 'r', nodeIds: ['root', 'r', 'a', 'b'] }],
  };
  const beforeSides = Object.fromEntries(layout(m, 'v').nodes.filter(n => n.depth === 1).map(n => [n.id, n.side]));
  for (const fn of [MM_TYPE.edits.remove, mmRemove]) {
    const res = fn(m, V(m), ['r'], false);
    assert.ok(!res.commands.some(c => c.op === 'hide' && c.id === 'r'), JSON.stringify(res.commands));
    assert.ok(res.commands.some(c => c.op === 'hide' && c.id === 'a'), JSON.stringify(res.commands));
    assert.match(res.say, /Hid A.*kept Root, the view's subject/s);
    const out = apply(m, res.commands);
    assert.deepEqual(V(out).nodeIds, ['root', 'r', 'b']);
    assert.deepEqual(validate(out), []);
    const afterSides = Object.fromEntries(layout(out, 'v').nodes.filter(n => n.depth === 1).map(n => [n.id, n.side]));
    assert.deepEqual(afterSides, beforeSides);
  }

  const edRes = runEdit(m, [{ tool: 'remove', view: 'v', ids: ['r'], from_model: false }]);
  assert.equal(edRes.error, undefined, edRes.error);
  assert.deepEqual(edRes.model.views[0].nodeIds, ['root', 'r', 'b']);

  // 2) Multi-selection ['r', 'b']: hides a and b, skips r, applies cleanly
  const both = MM_TYPE.edits.remove(m, V(m), ['r', 'b'], false);
  assert.ok(!both.commands.some(c => c.op === 'hide' && c.id === 'r'));
  const bothOut = apply(m, both.commands);
  assert.deepEqual(V(bothOut).nodeIds, ['root', 'r']);
  assert.deepEqual(validate(bothOut), []);

  // 3) Subject alone with no subtopics: returns empty commands with kept-subject message (never throws in apply or emits stray pins)
  const leafSubj = {
    schemaVersion: 2,
    nodes: [topic('root', 'Plan'), topic('r', 'Root', 'root'), topic('b', 'B', 'root')],
    edges: [],
    views: [{ id: 'v', diagram: 'mindmap', subject: 'r', nodeIds: ['root', 'r', 'b'] }],
  };
  const emptyRes = MM_TYPE.edits.remove(leafSubj, V(leafSubj), ['r'], false);
  assert.deepEqual(emptyRes.commands, []);
  assert.match(emptyRes.say, /^Kept Root, the view's subject:/);
  assert.deepEqual(apply(leafSubj, emptyRes.commands), leafSubj);
  const edLeaf = runEdit(leafSubj, [{ tool: 'remove', view: 'v', ids: ['r'], from_model: false }]);
  assert.match(edLeaf.error, /^remove: Kept Root, the view's subject:/);

  // 4) fromModel = true (Shift + Delete) still deletes view.subject and its subtopics
  const hard = MM_TYPE.edits.remove(m, V(m), ['r'], true);
  assert.ok(hard.commands.some(c => c.op === 'delete' && c.id === 'r'));
  const hardOut = apply(m, hard.commands);
  assert.deepEqual(hardOut.nodes.map(n => n.id), ['root', 'b']);
  assert.equal(V(hardOut).subject, undefined);

  // 5) View-own topic set as view.subject still deletes on !fromModel; topic holding view.subject as a member is skipped on !fromModel
  const ownSubj = {
    schemaVersion: 2,
    nodes: [topic('root', 'Plan')],
    edges: [],
    views: [{ id: 'v', diagram: 'mindmap', subject: 'o', nodeIds: ['root', 'o'], nodes: [topic('o', 'Own', 'root')] }],
  };
  const ownRes = mmRemove(ownSubj, V(ownSubj), ['o'], false);
  assert.deepEqual(ownRes.commands, [{ op: 'delete', id: 'o' }]);
  assert.deepEqual(V(apply(ownSubj, ownRes.commands)).nodes, []);

  const memSubj = {
    schemaVersion: 2,
    nodes: [topic('root', 'Plan'), { id: 'r', type: T, label: 'Holder', parent: 'root', members: [{ id: 'sub', label: 'Sub' }] }, topic('b', 'B', 'root')],
    edges: [],
    views: [{ id: 'v', diagram: 'mindmap', subject: 'sub', nodeIds: ['root', 'r', 'b'] }],
  };
  const memRes = mmRemove(memSubj, V(memSubj), ['r'], false);
  assert.deepEqual(memRes.commands, []);
  assert.match(memRes.say, /^Kept Holder, which holds the view's subject:/);
});

test('audit 89 [16]: mmKeyMove and mmDrop refuse reparenting that would close a pre-existing model parent cycle', () => {
  const m = {
    schemaVersion: 2,
    root: 'v1',
    nodes: [
      { id: 'a', type: T, label: 'A', parent: 'c' },
      { id: 'b', type: T, label: 'B', parent: 'a' },
      { id: 'c', type: T, label: 'C', parent: 'b' },
      { id: 'd', type: T, label: 'D', parent: 'a' },
      { id: 'e', type: T, label: 'E', parent: 'a' },
    ],
    edges: [],
    views: [{ id: 'v1', diagram: 'mindmap', nodeIds: ['a', 'b', 'c', 'd', 'e'] }],
  };
  const view = m.views[0];
  const g = layout(m, 'v1');
  const kRes = mmMoveTo(m, view, 'c', { by: [-1, 0], geo: g });
  assert.equal(kRes.error, 'A topic cannot go under one of its own subtopics');

  const a = g.byId.a;
  const hitRes = mmMoveTo(m, view, 'c', { pt: [a.x + a.w * 0.75, a.y + a.h / 2], geo: g });
  assert.equal(hitRes.error, 'A topic cannot go under one of its own subtopics');

  const b = g.byId.b;
  assert.deepEqual(mmMoveTo(m, view, 'c', { pt: [b.x + b.w / 2, b.y + b.h / 2], geo: g }), []);

  // Drop c between two first-level siblings under a (between-drop guard)
  const d = g.byId.d, e = g.byId.e;
  const midX = (Math.min(d.x, e.x) + Math.max(d.x + d.w, e.x + e.w)) / 2;
  const midY = (d.y + d.h + e.y) / 2;
  const btwRes = mmMoveTo(m, view, 'c', { pt: [midX, midY], geo: g });
  assert.equal(btwRes.error, 'A topic cannot go under one of its own subtopics');

  assert.equal(MM_TYPE.edits.owner(m, view, 'c', 'a').error, 'A topic cannot go under one of its own subtopics');
});

test('audit 90 [15]: mmField handles undefined, null, and numeric label edits via mmRename with branch-side pinning', () => {
  const EDIT = fileURLToPath(new URL('../umlimator_edit.mjs', import.meta.url));
  const runEdit = (model, steps) => JSON.parse(execFileSyncForTest(model, steps));
  function execFileSyncForTest(model, steps) {
    const r = spawnSync(process.execPath, [EDIT], { input: JSON.stringify({ model, steps }), encoding: 'utf8', timeout: 5000 });
    assert.equal(r.status, 0, r.stderr || r.error?.message);
    return r.stdout;
  }
  const m = {
    schemaVersion: 2,
    nodes: [
      { id: 'root', type: T, label: 'Root' },
      { id: 'b1', type: T, label: 'Long Topic One That Wraps Across Four Lines Here For Branch Height', parent: 'root' },
      { id: 'b2', type: T, label: 'Topic Two', parent: 'root' },
      { id: 'b3', type: T, label: 'Topic Three', parent: 'root' },
    ],
    views: [{ id: 'v', diagram: 'mindmap', subject: 'root', nodeIds: ['root', 'b1', 'b2', 'b3'] }],
  };
  assert.equal(layout(m, 'v').byId.b3.side, 'left');

  for (const path of ['label', ['label']]) {
    for (const val of [undefined, null, '', '   ']) {
      assert.deepEqual(MM_TYPE.edits.field(m, V(m), 'b1', path, val), { error: 'a topic needs its text' }, `${JSON.stringify(path)} ${String(val)}`);
    }
  }

  let cur = m;
  const statuses = [];
  const ed = typedEditor({
    root: { addEventListener() {} }, stage: { addEventListener() {} }, can: () => true,
    say() {}, status: s => statuses.push(s), emit: cs => { cur = apply(cur, cs); return true; },
    view: () => 'v', model: () => cur, picked: () => [], sel: () => null, geo: () => layout(cur, 'v'),
    cam: () => null, focus() {}, touch() {},
  });
  assert.equal(ed.field('b1', 'label', undefined, () => { cur = apply(cur, [{ op: 'set', id: 'b1', path: 'label', value: undefined }]); return true; }), false);
  assert.equal(statuses.at(-1), 'a topic needs its text');
  assert.equal(cur.nodes[1].label, m.nodes[1].label);
  assert.equal(layout(cur, 'v').byId.b3.side, 'left');

  assert.match(runEdit(m, [{ tool: 'set_field', view: 'v', id: 'b1', path: 'label' }]).error, /^set_field: a topic needs its text/);
  assert.match(runEdit(m, [{ tool: 'set_field', view: 'v', id: 'b1', path: 'label', value: null }]).error, /^set_field: a topic needs its text/);

  // Valid string and numeric 0 labels pin first-level branches so b3 stays on left
  const renamed = apply(m, MM_TYPE.edits.field(m, V(m), 'b1', ['label'], 'Short'));
  assert.equal(node(renamed, 'b1').label, 'Short');
  assert.equal(layout(renamed, 'v').byId.b3.side, 'left');

  const zeroed = apply(m, MM_TYPE.edits.field(m, V(m), 'b1', 'label', 0));
  assert.equal(node(zeroed, 'b1').label, 0);
  assert.deepEqual(errors(zeroed), []);
  assert.equal(layout(zeroed, 'v').byId.b3.side, 'left');

  // Non-label paths and non-topics still fall back to null
  assert.equal(MM_TYPE.edits.field(m, V(m), 'b1', 'props.note', null), null);
  const withNote = structuredClone(m);
  withNote.nodes.push({ id: 'n1', type: 'uml.Comment', label: 'Note' });
  withNote.views[0].nodeIds.push('n1');
  assert.equal(MM_TYPE.edits.field(withNote, V(withNote), 'n1', 'label', undefined), null);
});

test('audit 90 [16]: mmRemove(fromModel=true) preserves cycle representatives across cycles and mixed view-own topics', () => {
  const EDIT = fileURLToPath(new URL('../umlimator_edit.mjs', import.meta.url));
  const runEdit = (model, steps) => {
    const r = spawnSync(process.execPath, [EDIT], { input: JSON.stringify({ model, steps }), encoding: 'utf8', timeout: 5000 });
    assert.equal(r.status, 0, r.stderr || r.error?.message);
    return JSON.parse(r.stdout);
  };
  const topic = (id, label, parent) => ({ id, type: T, label, ...(parent != null ? { parent } : {}) });

  // 1) 2-node cycle + child: ['a', 'b'], ['a', 'b', 'c'], ['c', 'b', 'a'], ['root', 'a', 'b']
  const m2 = {
    schemaVersion: 2,
    nodes: [topic('root', 'Root'), topic('a', 'A', 'b'), topic('b', 'B', 'a'), topic('c', 'C', 'a')],
    views: [{ id: 'v', diagram: 'mindmap', subject: 'root', nodeIds: ['root', 'a', 'b', 'c'] }],
  };
  for (const sel of [['a', 'b'], ['a', 'b', 'c'], ['c', 'b', 'a']]) {
    for (const fn of [mmRemove, MM_TYPE.edits.remove]) {
      const r = fn(m2, V(m2), sel, true);
      const delIds = r.commands.filter(c => c.op === 'delete').map(c => c.id);
      assert.equal(delIds.length, 1, JSON.stringify(r));
      assert.ok(r.commands.every(c => c.op === 'delete'), 'no stray present.*.side sets on deleted cycle nodes');
      assert.match(r.say, /^Deleted [AB] and its 2 subtopics$/);
      const out = apply(m2, r.commands);
      assert.deepEqual(out.nodes.map(n => n.id), ['root']);
      assert.deepEqual(V(out).nodeIds, ['root']);
    }
  }
  const cli2 = runEdit(m2, [{ tool: 'remove', view: 'v', ids: ['a', 'b'], from_model: true }]);
  assert.equal(cli2.error, undefined, cli2.error);
  assert.deepEqual(cli2.model.nodes.map(n => n.id), ['root']);

  const withRoot = mmRemove(m2, V(m2), ['root', 'a', 'b'], true);
  assert.deepEqual(withRoot.commands, [{ op: 'delete', id: 'root' }, { op: 'delete', id: 'a' }]);
  assert.equal(withRoot.say, 'Deleted Root, A and their 2 subtopics');
  assert.deepEqual(apply(m2, withRoot.commands).nodes, []);

  // 2) Already-pinned cycle nodes do not emit empty commands
  const pinned2 = structuredClone(m2);
  pinned2.views[0].present = { b: { side: 'right' }, c: { side: 'left' } };
  const pRes = MM_TYPE.edits.remove(pinned2, V(pinned2), ['a', 'b'], true);
  assert.deepEqual(pRes.commands, [{ op: 'delete', id: 'a' }]);
  const pCli = runEdit(pinned2, [{ tool: 'remove', view: 'v', ids: ['a', 'b'], from_model: true }]);
  assert.equal(pCli.error, undefined, pCli.error);
  assert.deepEqual(pCli.model.nodes.map(n => n.id), ['root']);

  // 3) 3-node cycle selecting 2 cycle members
  const m3 = {
    schemaVersion: 2,
    nodes: [topic('root', 'Root'), topic('a', 'A', 'c'), topic('b', 'B', 'a'), topic('c', 'C', 'b')],
    views: [{ id: 'v', diagram: 'mindmap', nodeIds: ['root', 'a', 'b', 'c'] }],
  };
  const r3 = mmRemove(m3, V(m3), ['b', 'c'], true);
  assert.deepEqual(r3.commands, [{ op: 'delete', id: 'b' }]);
  assert.equal(r3.say, 'Deleted B and its 2 subtopics');
  assert.deepEqual(apply(m3, r3.commands).nodes.map(n => n.id), ['root']);

  // 4) Tail into cycle (x -> a <-> b): selecting ['x', 'b'] picks 'b', selecting ['x'] deletes only 'x'
  const mTail = {
    schemaVersion: 2,
    nodes: [topic('root', 'Root'), topic('a', 'A', 'b'), topic('b', 'B', 'a'), topic('x', 'X', 'a')],
    views: [{ id: 'v', diagram: 'mindmap', nodeIds: ['root', 'a', 'b', 'x'] }],
  };
  const rTail = mmRemove(mTail, V(mTail), ['x', 'b'], true);
  assert.deepEqual(rTail.commands, [{ op: 'delete', id: 'b' }]);
  assert.deepEqual(apply(mTail, rTail.commands).nodes.map(n => n.id), ['root']);
  assert.deepEqual(apply(mTail, mmRemove(mTail, V(mTail), ['x'], true).commands).nodes.map(n => n.id), ['root', 'a', 'b']);

  // 5) Two disconnected cycles selected together
  const mTwo = {
    schemaVersion: 2,
    nodes: [topic('a', 'A', 'b'), topic('b', 'B', 'a'), topic('c', 'C', 'd'), topic('d', 'D', 'c')],
    views: [{ id: 'v', diagram: 'mindmap', nodeIds: ['a', 'b', 'c', 'd'] }],
  };
  const rTwo = mmRemove(mTwo, V(mTwo), ['a', 'b', 'c', 'd'], true);
  assert.deepEqual(rTwo.commands, [{ op: 'delete', id: 'a' }, { op: 'delete', id: 'c' }]);
  assert.deepEqual(apply(mTwo, rTwo.commands).nodes, []);

  // 6) Mixed model + view-own cycle: keeps model topic (even when view-own precedes it) so apply() never lifts model topic
  const mMix = {
    schemaVersion: 2,
    nodes: [topic('root', 'Root'), topic('a', 'A', 'b'), topic('p1', 'P1', 'root'), topic('p2', 'P2', 'root')],
    views: [{ id: 'v', diagram: 'mindmap', nodeIds: ['root', 'a', 'b', 'p1', 'p2'], nodes: [topic('b', 'B', 'a')] }],
  };
  const rMix = mmRemove(mMix, V(mMix), ['b', 'a'], true);
  assert.ok(rMix.commands.some(c => c.op === 'delete' && c.id === 'a'));
  assert.ok(!rMix.commands.some(c => c.op === 'delete' && c.id === 'b'));
  assert.equal(rMix.say, 'Deleted A and its 1 subtopic');
  const afterMix = apply(mMix, rMix.commands);
  assert.deepEqual(afterMix.nodes.map(n => n.id), ['root', 'p1', 'p2']);
  assert.deepEqual(V(afterMix).nodes, []);

  const mMixKid = structuredClone(mMix);
  mMixKid.nodes.push(topic('c', 'C', 'b'));
  mMixKid.views[0].nodeIds.push('c');
  const rMixKid = mmRemove(mMixKid, V(mMixKid), ['b', 'a', 'c'], true);
  assert.deepEqual(rMixKid.commands.filter(c => c.op === 'delete').map(c => c.id), ['a', 'c']);
  const afterMixKid = apply(mMixKid, rMixKid.commands);
  assert.deepEqual(afterMixKid.nodes.map(n => n.id), ['root', 'p1', 'p2']);
  assert.deepEqual(V(afterMixKid).nodes, []);
});

test('audit 92 [20]: mindmap validate(), describe(), rows(), and edit hooks survive stealth Proxy view.present', () => {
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
        if (k === 'child1' || k === 'dir' || k === 'root') throw new Error(`PRESENT STEALTH GET ${String(k)}`);
        return Reflect.get(t, k, r);
      },
    });
    const m = {
      schemaVersion: 2,
      nodes: [
        { id: 'root', type: T, label: 'Root' },
        { id: 'child1', type: T, label: 'Child 1', parent: 'root' },
        { id: 'child2', type: T, label: 'Child 2', parent: 'root' },
      ],
      edges: [],
      views: [{ id: 'v', diagram: 'mindmap', nodeIds: ['root', 'child1', 'child2'], present: presentProxy }],
    };
    const ps = validate(m);
    assert.ok(ps.some(p => p.path === 'views[0].present.child1' && /throws/.test(p.message)), `${tag}: ${JSON.stringify(ps)}`);
    assert.ok(!ps.some(p => p.path === ''), `${tag} no catch-all`);
    assert.match(describe(m, 'v'), /Child 1/, `${tag} describe`);
    assert.deepEqual(mmProblems(m, m.views[0]), [], `${tag} direct mmProblems`);
    assert.deepEqual(mmRows(m, m.views[0], 'child1'), ['Depth 1', 'Under Root'], `${tag} direct mmRows`);
    assert.doesNotThrow(() => MM_TYPE.edits.rename(m, m.views[0], 'child1', 'Updated'), `${tag} rename`);
    assert.doesNotThrow(() => MM_TYPE.edits.remove(m, m.views[0], ['child1'], false), `${tag} remove`);
    assert.doesNotThrow(() => MM_TYPE.edits.owner(m, m.views[0], 'child1', 'child2'), `${tag} owner`);
  }
});

test('audit 92 [15] sibling: mmRemove() lifts model topics out of view-own topic cycles without self-parenting reparent commands', () => {
  const topic = (id, label, parent) => ({ id, type: T, label, ...(parent != null ? { parent } : {}) });
  // 1) 2-node mixed cycle o1 (view-own) <-> m2 (model): Delete o1 lifts m2 to null cleanly
  const m2 = {
    schemaVersion: 2,
    nodes: [topic('m2', 'M2', 'o1')],
    edges: [],
    views: [{ id: 'v', diagram: 'mindmap', nodeIds: ['o1', 'm2'], nodes: [topic('o1', 'O1', 'm2')] }],
  };
  const r2 = mmRemove(m2, V(m2), ['o1'], false);
  assert.deepEqual(r2.commands, [{ op: 'reparent', id: 'm2', parent: null }, { op: 'hide', id: 'm2', view: 'v' }, { op: 'delete', id: 'o1' }]);
  const a2 = apply(m2, r2.commands);
  assert.deepEqual(a2.nodes.map(n => [n.id, n.parent ?? null]), [['m2', null]]);
  assert.deepEqual(V(a2).nodes, []);
  assert.deepEqual(errors(a2), []);

  // 2) 3-node mixed cycle o1 (view-own) -> m3 -> m2 -> o1: Delete o1 lifts m2 to null cleanly
  const m3 = {
    schemaVersion: 2,
    nodes: [topic('m2', 'M2', 'o1'), topic('m3', 'M3', 'm2')],
    edges: [],
    views: [{ id: 'v', diagram: 'mindmap', nodeIds: ['o1', 'm2', 'm3'], nodes: [topic('o1', 'O1', 'm3')] }],
  };
  const r3 = mmRemove(m3, V(m3), ['o1'], false);
  const a3 = apply(m3, r3.commands);
  assert.deepEqual(a3.nodes.map(n => [n.id, n.parent ?? null]), [['m2', null], ['m3', 'm2']]);
  assert.deepEqual(V(a3).nodes, []);
  assert.deepEqual(errors(a3), []);
});

test('audit 95 [14]: mmRemove handles mixed topic and non-topic selections without falling back to null', () => {
  const topic = (id, label, parent = null) => ({ id, type: T, label, ...(parent != null ? { parent } : {}) });
  // 1) fromModel=false with model topic + child, unpinned first-level sibling, side preservation, view-own topic lifting child, and model Comment
  const m1 = {
    schemaVersion: 2,
    nodes: [
      topic('r', 'Root', null),
      topic('t1', 'RightTopic', 'r'),
      topic('t1a', 'SubTopic', 't1'),
      topic('t2', 'SiblingTopic', 'r'),
      topic('m_under_o1', 'ModelUnderOwn', 'o1'),
      { id: 'c1', type: 'uml.Comment', label: 'Note 1' },
    ],
    edges: [],
    views: [{
      id: 'v',
      diagram: 'mindmap',
      nodeIds: ['r', 't1', 't1a', 't2', 'o1', 'm_under_o1', 'c1'],
      nodes: [topic('o1', 'OwnTopic', 'r')],
      present: { t1: { side: 'right' } },
    }],
  };
  const r1 = mmRemove(m1, V(m1), ['t1', 'c1', 'o1'], false);
  assert.ok(r1 && Array.isArray(r1.commands), 'mixed selection must not return null');
  assert.ok(r1.commands.some(c => c.op === 'hide' && c.id === 't1'));
  assert.ok(r1.commands.some(c => c.op === 'hide' && c.id === 't1a'), 'subtopic cascades');
  assert.ok(r1.commands.some(c => c.op === 'hide' && c.id === 'c1'), 'non-topic hides');
  assert.ok(r1.commands.some(c => c.op === 'delete' && c.id === 'o1'), 'view-own topic deletes');
  assert.ok(r1.commands.some(c => c.op === 'set' && c.path[1] === 't2' && c.path[2] === 'side'), 'remaining sibling gets pinned');
  assert.ok(r1.commands.some(c => c.op === 'set' && c.path[1] === 't1' && c.path[2] === 'side' && c.value === 'right'), 't1 side restored');
  const a1 = apply(m1, r1.commands);
  assert.equal(a1.nodes.find(n => n.id === 'm_under_o1').parent, 'r', 'model child under view-own topic lifted to r');
  assert.deepEqual(errors(a1), []);

  // 2) Mixed selection where topic is view.subject and non-topic is also view.subject refuses both cleanly
  const mSubj = {
    schemaVersion: 2,
    nodes: [topic('r', 'Root', null), { id: 'c1', type: 'uml.Comment', label: 'Note' }],
    edges: [],
    views: [{ id: 'v', diagram: 'mindmap', subject: 'c1', nodeIds: ['r', 'c1'], present: {} }],
  };
  const rSubj = mmRemove(mSubj, V(mSubj), ['r', 'c1'], false);
  assert.ok(rSubj.commands.some(c => c.op === 'hide' && c.id === 'r'));
  assert.ok(!rSubj.commands.some(c => c.op === 'hide' && c.id === 'c1'));
  assert.match(rSubj.say, /kept Note/);

  // 3) Mixed selection where topic is already hidden still hides shown non-topic
  const mHiddenT = {
    schemaVersion: 2,
    nodes: [topic('r', 'Root', null), topic('th', 'Hidden', 'r'), { id: 'c1', type: 'uml.Comment', label: 'Note' }],
    edges: [],
    views: [{ id: 'v', diagram: 'mindmap', nodeIds: ['r', 'c1'], present: {} }],
  };
  const rHT = mmRemove(mHiddenT, V(mHiddenT), ['th', 'c1'], false);
  assert.deepEqual(rHT.commands, [{ op: 'hide', id: 'c1', view: 'v' }]);

  // 4) fromModel=true with mixed selection deletes topics, independent non-topic, and skips already-cascaded edge/member
  const mDel = {
    schemaVersion: 2,
    nodes: [
      topic('r', 'Root', null),
      topic('t1', 'One', 'r'),
      topic('t1a', 'Child', 't1'),
      { id: 'c1', type: 'uml.Comment', label: 'Note 1' },
      { id: 'c2', type: 'uml.Comment', label: 'UnderT1', parent: 't1' },
    ],
    edges: [{ id: 'e1', type: 'uml.CommentLink', from: 'c1', to: 't1' }],
    views: [{ id: 'v', diagram: 'mindmap', nodeIds: ['r', 't1', 't1a', 'c1', 'c2'], present: {} }],
  };
  const rDel = mmRemove(mDel, V(mDel), ['t1', 'c1', 'c2', 'e1'], true);
  assert.ok(rDel && Array.isArray(rDel.commands));
  const afterDel = apply(mDel, rDel.commands);
  assert.deepEqual(afterDel.nodes.map(n => n.id), ['r']);
  assert.deepEqual(afterDel.edges, []);

  // 5) Non-topic-only selection falls back to null for canvas base handler
  assert.equal(mmRemove(m1, V(m1), ['c1'], false), null);
  assert.equal(mmRemove(m1, V(m1), ['c1'], true), null);
});

test('audit 95 [15]: mmRemove(fromModel=false) computes top topics in linear O(N) time across wide siblings and deep chains (timed)', () => {
  const topic = (id, label, parent = null) => ({ id, type: T, label, ...(parent != null ? { parent } : {}) });
  // Correctness check with hidden intermediate topic & cycle
  const mEq = {
    schemaVersion: 2,
    nodes: [
      topic('r', 'Root', null),
      topic('h', 'HiddenMid', 'r'),
      topic('s1', 'ShownTop', 'h'),
      topic('s2', 'ShownChild', 's1'),
      topic('cA', 'CycA', 'cB'),
      topic('cB', 'CycB', 'cA'),
    ],
    edges: [],
    views: [{ id: 'v', diagram: 'mindmap', nodeIds: ['r', 's1', 's2', 'cA', 'cB'], present: {} }],
  };
  const rEq = mmRemove(mEq, V(mEq), ['h', 's1', 's2', 'cA', 'cB'], false);
  assert.deepEqual(rEq.commands.filter(c => c.op === 'hide').map(c => c.id), ['s1', 's2', 'cA', 'cB']);

  // Scaling check: wide sibling selection (Q=2500 -> F=10000, 4x input size)
  const mkWide = n => {
    const nodes = [topic('r', 'Root', null)];
    for (let i = 0; i < n; i++) nodes.push(topic('t' + i, 'T' + i, 'r'));
    return { m: { schemaVersion: 2, nodes, edges: [], views: [{ id: 'v', diagram: 'mindmap', nodeIds: nodes.map(x => x.id), present: {} }] }, sel: nodes.slice(1).map(x => x.id) };
  };
  const qIn = mkWide(2500), fIn = mkWide(10000);
  for (let w = 0; w < 2; w++) { mmRemove(qIn.m, V(qIn.m), qIn.sel, false); mmRemove(fIn.m, V(fIn.m), fIn.sel, false); }
  let bq = Infinity, bf = Infinity;
  for (let i = 0; i < 4; i++) {
    let t = performance.now(); const rq = mmRemove(qIn.m, V(qIn.m), qIn.sel, false); bq = Math.min(bq, performance.now() - t);
    t = performance.now(); const rf = mmRemove(fIn.m, V(fIn.m), fIn.sel, false); bf = Math.min(bf, performance.now() - t);
    assert.equal(rq.commands.filter(c => c.op === 'hide').length, 2500);
    assert.equal(rf.commands.filter(c => c.op === 'hide').length, 10000);
  }
  const ratio = bf / Math.max(bq, 1);
  assert.ok(ratio < 8, `mmRemove 4x wide sibling scaling: Q=2500=${bq.toFixed(2)}ms, F=10000=${bf.toFixed(2)}ms, ratio=${ratio.toFixed(2)}x`);
});
