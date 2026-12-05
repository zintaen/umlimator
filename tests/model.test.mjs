// validate() and check(): a model's own problems, and the layout check's geometry, with no browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { validate, check, layout, rules, describe } from '../lib/umlimator.js';
import { mapContext } from '../src/map/context.js';
import { fit } from '../src/core/text.js';
// the integration fixture holds typed views: the full bundle validates them, as the page draws them
import { validate as validateAll } from '../lib/umlimator-all.js';

const read = p => JSON.parse(readFileSync(new URL(p, import.meta.url)));
// every example, and the integration fixture and its Structurizr import (models of every type that the examples do not hold), as paths read() takes
const modelFiles = () => [...readdirSync(new URL('../examples/', import.meta.url)).filter(f => f.endsWith('.json')).map(f => `../examples/${f}`), './fixtures/integration.json', './fixtures/integration-c4.json'];

test('validate() finds nothing wrong in the test fixtures and the benchmark models', () => {
  assert.deepEqual(validateAll(read('./fixtures/integration.json')), [], 'integration');
  assert.deepEqual(validate(read('./fixtures/integration-c4.json')), [], 'integration-c4');
  for (const f of ['b10', 'b26', 'b69', 'd24', 'm50']) assert.deepEqual(validate(read(`../bench/models/${f}.json`)), [], f);
});

test('validate() names each error and warning by where it is, and accepts what render() draws (lines to a box, a view loaded later)', () => {
  const bad = { root: 'nope',
    nodes: [{ id: 'a', kind: 'backend' }, { id: 'a' }, { label: 'no id' }, { id: 'b', kind: 'wizard', opensView: 'later' }],
    edges: [{ id: 'e1', from: 'a', to: 'ghost' }, { id: 'e1', from: 'a', to: 'box' }, { id: 'e3', from: 'a', to: 'b', kind: 'zaps', weight: 5, fromSide: 'up' }],
    views: [{ id: 'v', nodeIds: ['a', 'b', 'c'], tour: ['a', 'z'], stepIds: ['q'], browserOrder: ['w'], layout: { zz: [0, 0] },
      edges: ['e1', 'e9', { from: 'a', to: 'box' }, { from: 'a', to: 'far' }],
      containers: [{ id: 'box', nodeIds: ['a', 'x'], parent: 'inner' }, { id: 'inner', parent: 'box' }, { id: 'lost', parent: 'nowhere' }] }] };
  const got = validate(bad).map(p => `${p.level} ${p.path}`).sort();
  assert.deepEqual(got, [
    'error edges[0].to', 'error edges[1].id', 'error nodes[1].id', 'error nodes[2].id', 'error root',
    'error views[0].browserOrder[0]', 'error views[0].containers[0].nodeIds[1]', 'error views[0].containers[0].parent', 'error views[0].containers[1].parent',
    'error views[0].containers[2].parent', 'error views[0].edges[1]', 'error views[0].edges[3].to', 'error views[0].nodeIds[2]',
    'error views[0].stepIds[0]', 'error views[0].tour[1]',
    'warning edges[2].fromSide', 'warning edges[2].kind', 'warning edges[2].weight', 'warning nodes[3].kind', 'warning nodes[3].opensView', 'warning views[0].containers[2]',
    'warning views[0].edges[0]', 'warning views[0].edges[2]', // a line from a card to the box that holds it: no error, but not drawn (audit 11)
    'warning views[0].layout.zz',
  ]);
  assert.match(validate(bad).find(p => p.path === 'views[0].containers[0].parent').message, /inside itself/);
  assert.deepEqual(validate({ nodes: [] }).map(p => p.path), ['views']);
});

test('validate() warns of a line from a card or a box to itself, which no view draws (F1)', () => {
  const m = { nodes: [{ id: 'a' }, { id: 'b' }], edges: [{ from: 'a', to: 'a' }, { from: 'a', to: 'b' }],
    views: [{ id: 'v', nodeIds: ['a', 'b'], edges: [{ from: 'box', to: 'box' }, { from: 'a', to: 'b' }], containers: [{ id: 'box', nodeIds: ['b'] }] }] };
  assert.deepEqual(validate(m).map(p => `${p.level} ${p.path} ${p.message}`), [
    'warning edges[0] a line from "a" to itself: not drawn',
    'warning views[0].edges[0] a line from "box" to itself: not drawn',
  ]);
  assert.equal(layout(m, 'v').edges.length, 1); // the view's own lines: only a -> b is drawn
});

test('check() reports the layout check\'s geometry for a view, naming the lines it is about', () => {
  const cards = ['a', 'b', 'c'].map(id => ({ id, label: id.toUpperCase(), kind: 'backend' }));
  const clean = { nodes: cards, edges: [{ id: 'ab', from: 'a', to: 'b', label: 'calls' }, { id: 'bc', from: 'b', to: 'c' }], views: [{ id: 'v', nodeIds: ['a', 'b', 'c'] }] };
  assert.deepEqual(check(clean, 'v'), []);
  const back = { nodes: cards, edges: [{ id: 'cb', from: 'c', to: 'b' }], views: [{ id: 'v', nodeIds: ['b', 'c'], layout: { b: [0, 0], c: [1, 0] } }] };
  assert.deepEqual(check(back, 'v'), [{ message: 'view v: edge C→B runs right-to-left', targets: [{ type: 'edge', ids: ['cb'], view: 'v' }] }]);
  assert.throws(() => check(clean, 'nope'), /no view/);
});

test('check() names exactly what an issue is about: of two lines that read the same, the one it means (#61)', () => {
  const m = { nodes: [{ id: 'a1', label: 'API', kind: 'backend' }, { id: 'a2', label: 'API', kind: 'backend' }, { id: 'db', label: 'DB', kind: 'database' }],
    edges: [{ id: 'a2db', from: 'a2', to: 'db' }, { id: 'a1db', from: 'a1', to: 'db' }],
    views: [{ id: 'v', nodeIds: ['a1', 'a2', 'db'], layout: { a2: [0, 0], db: [1, 0], a1: [2, 0] } }] };
  assert.deepEqual(check(m, 'v'), [{ message: 'view v: edge API→DB runs right-to-left', targets: [{ type: 'edge', ids: ['a1db'], view: 'v' }] }]);
});

// A deep parent chain (milestone 4a §2.4, work package 4a.2): the cycle check walks each chain once, so validate() of
// 20,000 levels is linear, and says "ends up inside itself" on each element of a cycle, where and in the order it did
const owners = (n, parentOf) => ({ schemaVersion: 2,
  nodes: Array.from({ length: n }, (_, i) => { const p = parentOf(i); return { id: 't' + i, type: 'uml.Package', ...(p != null ? { parent: 't' + p } : {}) }; }),
  views: [{ id: 'v', diagram: 'uml.package', nodeIds: Array.from({ length: n }, (_, i) => 't' + i) }] });
const cycles = m => validate(m).filter(p => /inside itself/.test(p.message)).map(p => p.path);

test('validate() says a cycle on each element of it, in model order, and nothing on a chain that only leads into one (4a.2)', () => {
  // t0 t1 t2 a cycle; t3 hangs from it; t4 its own parent; t5 t6 a chain to t7 t8, a cycle listed after them; t9 apart
  const m = owners(10, i => [2, 0, 1, 0, 4, 6, 7, 8, 7, null][i]);
  assert.deepEqual(cycles(m), ['nodes[0].parent', 'nodes[1].parent', 'nodes[2].parent', 'nodes[4].parent', 'nodes[7].parent', 'nodes[8].parent']);
  assert.deepEqual(cycles(owners(5, i => (i ? i - 1 : null))), []);
  // a cycle through a member and its owner: the node that names the member is said, the member (no parent) is not
  const mem = { schemaVersion: 2, nodes: [{ id: 's', type: 'uml.State', members: [{ id: 'r', type: 'uml.Region' }], parent: 'r' }], views: [] };
  assert.deepEqual(cycles(mem), ['nodes[0].parent']);
});

test('validate() of a 20,000-topic chain, a chain into a cycle and a ring of 20,000 under CI\'s 1 s, printed against 100 ms (CPU, best of five, after a warm-up) (timed)', () => {
  const N = 20000, chain = owners(N, i => (i ? i - 1 : null)), tail = owners(N, i => (i ? i - 1 : 1)), ring = owners(N, i => (i + N - 1) % N);
  assert.deepEqual(cycles(chain), []);
  assert.deepEqual(cycles(tail), ['nodes[0].parent', 'nodes[1].parent']);
  assert.equal(cycles(ring).length, N);
  const timed = f => { const c = process.cpuUsage(); f(); const u = process.cpuUsage(c); return (u.user + u.system) / 1000; };
  const best = m => Math.min(...Array.from({ length: 5 }, () => timed(() => validate(m))));
  const [c, t, r] = [chain, tail, ring].map(best); // each walk to the top was 9.5 s at 20,000
  for (const ms of [c, t, r]) assert.ok(ms < 1000, `${ms} ms`);
  console.log(`# P1 target 100 ms: validate() of a 20,000 chain ${c} ms, a chain into a cycle ${t} ms, a ring of 20,000 ${r} ms`);
});

test('a map view with a box lays out a line to a listed id that is no card: the line is left out, as without the box (backlog M3.3)', () => {
  const m = { nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], edges: [{ from: 'a', to: 'b' }, { from: 'b', to: 'ghost' }],
    views: [{ id: 'v', nodeIds: ['a', 'b', 'ghost'], containers: [{ id: 'box', label: 'Box', nodeIds: ['a'] }] }] };
  assert.ok(validate(m).some(p => p.level === 'error' && /ghost/.test(p.message)));
  assert.equal(layout(m, 'v').edges.length, 1);
});

test('a field that must be a list and is not: validate() says so, and the map draws without it (audit 1)', () => {
  const base = () => ({ nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], edges: [{ from: 'a', to: 'b' }], views: [{ id: 'v', nodeIds: ['a', 'b'] }] });
  for (const [set, path, level] of [[m => { m.nodes[0].verbs = 'GET /orders'; }, 'nodes[0].verbs', 'warning'], [m => { m.views[0].nodeIds = 'a'; }, 'views[0].nodeIds', 'error'],
    [m => { m.views[0].containers = 'box'; }, 'views[0].containers', 'warning'], [m => { m.views[0].intake = 'feed'; }, 'views[0].intake', 'warning']]) {
    const m = base(); set(m);
    assert.ok(validate(m).some(p => p.path === path && p.level === level), path);
    assert.doesNotThrow(() => layout(m, 'v'), path);
  }
});

test('an icon\'s src and an author\'s avatar are escaped in href: an SVG data URL draws, and a model adds no attributes (audit 1)', () => {
  const src = 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg"/>';
  const m = { icons: { logo: { src }, bad: { src: 'x" onerror="alert(1)' } }, authors: { ann: { avatar: 'y" onload="alert(2)' } },
    nodes: [{ id: 'a', label: 'A', icon: 'logo' }, { id: 'b', label: 'B', icon: 'bad', author: 'ann' }], views: [{ id: 'v', nodeIds: ['a', 'b'] }] };
  const s = mapContext(m).buildView('v').markup;
  assert.ok(s.includes('href="data:image/svg+xml;utf8,&lt;svg xmlns=&quot;http://www.w3.org/2000/svg&quot;/&gt;"'));
  assert.ok(!/ on(error|load)="/.test(s));
});

test('a model\'s icon glyph (icons[k].g) draws as inert shapes only: no event attribute, image, use, foreignObject, script or style; Lucide\'s glyphs unchanged (audit 18)', () => {
  const hostile = ['<path d="M2 2h20"/><image href="x" onerror="alert(1)"/>', '<path d="M0 0" onload="alert(2)"/>', '<script>alert(3)</script><circle r="2"/>',
    '<foreignObject><div onclick="alert(4)">x</div></foreignObject>', '<use href="data:image/svg+xml,x#a"/>', '<g onclick="alert(5)"><rect width="2"/></g>',
    '<path d="a" fill="url(http://example.com/x#a)" style="x"/>', '<path d="a" fill="u&#114;l(x)"/>', '<path/onload=alert(6)>', '<path d=">" onload="alert(7)"/>',
    '<!--<path onload=alert(8)>--><rect width="2"/>', '<svg onload="alert(9)"><path d="M1 1"/></svg>', '<g><path d="M1 1"/>', '<path d="M1 1"><animate onbegin="alert(10)"/></path>'];
  const m = { icons: Object.fromEntries(hostile.map((g, i) => ['h' + i, { g }])), nodes: hostile.map((_, i) => ({ id: 'n' + i, label: 'N', icon: 'h' + i })),
    views: [{ id: 'v', nodeIds: hostile.map((_, i) => 'n' + i) }] };
  const s = mapContext(m).buildView('v').markup;
  assert.equal(s.match(/<svg\b/g).length, 1); // the view's own
  assert.ok(!/<(image|use|foreignObject|script|animate|div)\b|\son\w+=|style="x"|url\(|&#114;/i.test(s), s.match(/<(image|use|foreignObject|script|svg|animate)\b.{0,60}|\son\w+=.{0,40}/i)?.[0]);
  assert.ok(s.includes('<path d="M2 2h20"/>') && s.includes('<g><rect width="2"/></g>') && s.includes('<g><path d="M1 1"/></g>'));
  // every line icon the CLI ships (its `icons` table: the SVG's inner markup) draws exactly as written
  const dir = new URL('../icons/', import.meta.url), man = read('../icons/manifest.json');
  const lucide = Object.entries(man).filter(([, e]) => e.source === 'lucide').map(([k, e]) => [k, readFileSync(new URL(e.file, dir), 'utf8').replace(/^[\s\S]*?<svg[^>]*>|<\/svg>\s*$/g, '').trim()]);
  assert.ok(lucide.length > 20);
  const L = { icons: Object.fromEntries(lucide.map(([k, g]) => [k, { g }])), nodes: lucide.map(([k]) => ({ id: k, label: k, icon: k })), views: [{ id: 'v', nodeIds: lucide.map(([k]) => k) }] };
  const t = mapContext(L).buildView('v').markup;
  for (const [k, g] of lucide) assert.ok(t.includes(`stroke-linejoin="round">${g}</g>`), k);
});

test('audit 54: an icon glyph holding a vertical tab, form feed or other character XML forbids draws XML-clean, as validate() says', () => {
  const gs = ['<path d="M2 2\u000bL20 20"/>\u000c<circle cx="12" cy="12" r="4"/>', '<path\u000bd="M1 1"/>', '<rect width="2\u0001"/>\ud800<line x2="3"/>', '<g>\u000c<path d="M1 1"/>\u000b</g>'];
  const m = { icons: Object.fromEntries(gs.map((g, i) => ['h' + i, { g }])), nodes: gs.map((_, i) => ({ id: 'n' + i, label: 'N', icon: 'h' + i })), views: [{ id: 'v', nodeIds: gs.map((_, i) => 'n' + i) }] };
  const s = mapContext(m).buildView('v').markup;
  assert.ok(!/[\0-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]|\p{Cs}/u.test(s), JSON.stringify(s.match(/.{0,30}[\x0b\x0c\x01]/u)?.[0]));
  // the shapes are still drawn: the bad character read as a space, as the path's own white space
  assert.ok(s.includes('<path d="M2 2 L20 20"/>') && s.includes('<circle cx="12" cy="12" r="4"/>') && s.includes('<line x2="3"/>'));
  for (const i of gs.keys()) assert.match(validate(m).find(p => p.path === `icons.h${i}.g`)?.message ?? '', /XML cannot hold.*: read as a space$/, `icons.h${i}.g`);
  // a card's label still says U+FFFD, as it is drawn
  assert.match(validate({ nodes: [{ id: 'a', label: 'A\u000bB' }], views: [{ id: 'v', nodeIds: ['a'] }] }).find(p => p.path === 'nodes[0].label').message, /drawn as U\+FFFD$/);
});

test('audit 55: an icon glyph that names an attribute twice or gives one no value draws each kept attribute once, with a quoted value', () => {
  const gs = [['<path d="M4 4h16" d="M4 12h16"/>', '<path d="M4 4h16"/>'], ['<rect x="4" y="4" width="16" height="16" width/>', '<rect x="4" y="4" width="16" height="16"/>'],
    ['<rect x="4" width height="16"/>', '<rect x="4" height="16"/>'], ['<path d="M0 0" onclick="x" d="M1 1"/>', '<path d="M0 0"/>'],
    ['<path d="url(#x)" d="M2 2"/>', '<path d="M2 2"/>'], ['<circle cx="12" cy="12" r="10"/>', '<circle cx="12" cy="12" r="10"/>']];
  const m = { icons: Object.fromEntries(gs.map(([g], i) => ['h' + i, { g }])), nodes: gs.map((_, i) => ({ id: 'n' + i, label: 'N', icon: 'h' + i })), views: [{ id: 'v', nodeIds: gs.map((_, i) => 'n' + i) }] };
  const s = mapContext(m).buildView('v').markup;
  for (const [g, drawn] of gs) assert.ok(s.includes(drawn), `${g} -> ${drawn}`);
  // no tag in the drawn markup repeats an attribute or holds one without a value
  for (const [, tag] of s.matchAll(/<([^!?/][^>]*?)\/?>/g)) { const names = [...tag.replace(/="[^"]*"/g, '=""').matchAll(/\s([^\s=]+)(=?)/g)];
    assert.ok(names.every(x => x[2] === '='), tag); assert.equal(new Set(names.map(x => x[1])).size, names.length, tag); }
});

test('audit 56: an icon glyph\'s end tag draws without attributes and every attribute value quoted, so the map stays well-formed XML', () => {
  const gs = [['<path d="M4 4h16" stroke-width=2 />', '<path d="M4 4h16" stroke-width="2"/>'], ['<g><path d="M1 1"/></g class="x">', '<g><path d="M1 1"/></g>'],
    ['<circle cx="12" cy="12" r="4"></circle onload="x">', '<circle cx="12" cy="12" r="4"></circle>'], ['<g><path d="M2 2"/></g >', '<g><path d="M2 2"/></g>'],
    ['<path d="M1 1" fill=none stroke=red/>', '<path d="M1 1" fill="none"></path>'], ["<path d='M3 3' />", "<path d='M3 3' />"]];
  const m = { icons: Object.fromEntries(gs.map(([g], i) => ['h' + i, { g }])), nodes: gs.map((_, i) => ({ id: 'n' + i, label: 'N', icon: 'h' + i })), views: [{ id: 'v', nodeIds: gs.map((_, i) => 'n' + i) }] };
  const s = mapContext(m).buildView('v').markup;
  for (const [g, drawn] of gs) assert.ok(s.includes(drawn), `${g} -> ${drawn}`);
  assert.ok(!/<\/[^\s>]+\s+[^>]/.test(s), s.match(/<\/[^\s>]+\s+[^>]{0,30}/)?.[0]); // no end tag holds anything but its name
  for (const [, tag] of s.matchAll(/<([^!?/][^>]*?)\/?>/g)) assert.ok(!/=[^"'\s]/.test(tag), tag); // every value quoted
});

test('a cut label ends on whole characters: never half an emoji (audit 1)', () => {
  const t = fit('\u{1F600}'.repeat(40), 13, 100, true);
  assert.ok(t.endsWith('…') && !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(t), JSON.stringify(t));
});

test('edges that is no list, a view that is no object, a box\'s nodeIds that is no list: validate() says so, and the map draws without it (audit 2)', () => {
  const base = () => ({ nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], edges: [{ from: 'a', to: 'b' }], views: [{ id: 'v', nodeIds: ['a', 'b'], containers: [{ id: 'box', label: 'Box', nodeIds: ['b'] }] }] });
  for (const [set, path] of [[m => { m.views[0].containers[0].nodeIds = 'b'; }, 'views[0].containers[0].nodeIds'], [m => { m.edges = { 0: m.edges[0] }; }, 'edges'], [m => { m.views.push(null); }, 'views[1]']]) {
    const m = base(); set(m);
    assert.ok(validate(m).some(p => p.path === path && p.level === 'error'), path);
    assert.doesNotThrow(() => layout(m, 'v'), path);
  }
});

test('a card\'s author tag ends on whole characters: initials and a long name never cut an emoji in half (audit 2)', () => {
  const lone = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
  for (const author of ['\u{1F680} rocket team', 'team-' + '\u{1F680}'.repeat(30)]) {
    const s = mapContext({ nodes: [{ id: 'a', label: 'Orders', author }], views: [{ id: 'v', nodeIds: ['a'] }] }).buildView('v').markup;
    assert.ok(!lone.test(s), author);
  }
});

test('a map view\'s edges list: a line to a card off the view, and a line listed twice, get a warning; the twice-listed line is drawn once (audit 7)', () => {
  const N = [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }, { id: 'c', label: 'C' }];
  const m = { nodes: N, edges: [{ id: 'ab', from: 'a', to: 'b', label: 'pays' }, { id: 'ac', from: 'a', to: 'c' }],
    views: [{ id: 'v', title: 'V', nodeIds: ['a', 'b'], edges: ['ab', 'ab', 'ac', { from: 'b', to: 'c' }] }] };
  assert.deepEqual(validate(m).map(x => x.path + ' ' + x.message), [
    'views[0].edges[1] "ab" is listed twice: drawn once',
    'views[0].edges[2] "ac" ends on "c", which is not one of the view\'s cards or boxes: not drawn',
    'views[0].edges[3] the line ends on "c", which is not one of the view\'s cards or boxes: not drawn']);
  const g = layout(m, 'v');
  assert.deepEqual(g.edges.map(e => [e.from + '>' + e.to, e.lbl && e.lbl.text]), [['a>b', 'pays']]);
  // audit 8: a listed model line to another view's box is not drawn here either, and says so
  const mb = { nodes: N, edges: [{ id: 'l1', from: 'a', to: 'grp' }],
    views: [{ id: 'v1', nodeIds: ['a', 'b'], containers: [{ id: 'grp', label: 'Group', nodeIds: ['b'] }], edges: ['l1'] }, { id: 'v2', parent: 'v1', nodeIds: ['a', 'b'], edges: ['l1'] }] };
  assert.deepEqual(validate(mb).map(x => x.path + ' ' + x.message), ['views[1].edges[0] "l1" ends on "grp", which is not one of the view\'s cards or boxes: not drawn']);
});

test('a card, box or view whose id is an Object.prototype name lays out, validates and breaks rules as any other id (audit 8, M3)', () => {
  const P = ['toString', 'constructor', '__proto__', 'valueOf'];
  // sequence, hub and flow views with a card named for a prototype key: every card and line drawn, as under the id "orders"
  const card = (c, extra) => ({ nodes: [{ id: 'api', label: 'API', kind: 'public' }, { id: c, label: 'Orders' }, { id: 'pay', label: 'Pay' }, { id: 'mail', label: 'Mail' }, { id: 'log', label: 'Log' }],
    edges: [{ id: 'e1', from: 'api', to: c }, { id: 'e2', from: c, to: 'pay' }, { id: 'e3', from: 'api', to: 'mail' }, { id: 'e4', from: 'api', to: 'log' }, { id: 'e5', from: 'pay', to: c }],
    views: [{ id: 'v', nodeIds: ['api', c, 'pay', 'mail', 'log'], ...extra }] });
  const sig = (m, vid) => { const g = layout(m, vid); return [g.nodes.length, g.edges.map(e => [e.step ?? null, e.back]).join(), check(m, vid).length]; };
  for (const extra of [{}, { render: 'sequence' }, { node: 'api' }]) for (const c of P) assert.deepEqual(sig(card(c, extra), 'v'), sig(card('orders', extra), 'v'), `${JSON.stringify(extra)} ${c}`);
  // a view named for one keeps its plan (the loop back D→B), and unfolds a card
  const flow = vid => ({ nodes: ['a', 'b', 'c', 'd', 'x', 'p', 'q'].map(id => ({ id, label: id.toUpperCase(), ...(id === 'x' ? { opensView: 'inner' } : {}) })),
    edges: [{ id: 'ab', from: 'a', to: 'b' }, { id: 'bc', from: 'b', to: 'c' }, { id: 'cd', from: 'c', to: 'd' }, { id: 'db', from: 'd', to: 'b', label: 'retry' }, { id: 'ax', from: 'a', to: 'x' }, { id: 'pq', from: 'p', to: 'q' }],
    views: [{ id: vid, nodeIds: ['a', 'b', 'c', 'd', 'x'] }, { id: 'inner', parent: vid, nodeIds: ['p', 'q'] }] });
  const vsig = vid => { const m = flow(vid), g = layout(m, vid), u = layout(m, vid, { expand: ['x'] });
    return [g.nodes.map(n => [n.id, n.x, n.y]).join(), g.edges.filter(e => e.back).length, check(m, vid).map(i => i.message.replace(vid, 'V')).join(), u.unfolded.join(), u.nodes.length]; };
  for (const vid of P) assert.deepEqual(vsig(vid), vsig('flow'), vid);
  // validate(): a box named for one is no box used twice, nor a parent that is there, nor a box a card is in already
  for (const b of P) { const m = { nodes: [{ id: 'a', label: 'A' }], views: [{ id: 'v', nodeIds: ['a'], containers: [{ id: b, label: 'B', nodeIds: ['a'] }] }] };
    assert.deepEqual(validate(m), [], b); }
  assert.deepEqual(validate({ nodes: [{ id: 'a', label: 'A' }], views: [{ id: 'v', nodeIds: ['a'], containers: [{ id: 'g', parent: 'toString', nodeIds: ['a'] }] }] }).map(x => x.message), ['"toString" is not a box of this view']);
  assert.deepEqual(validate({ nodes: [{ id: 'toString', label: 'A' }], views: [{ id: 'v', nodeIds: ['toString'], containers: [{ id: 'g', nodeIds: ['toString'] }] }] }), []);
  // rules(): a card named for one keeps its kind and its box
  const ruled = db => rules({ nodes: [{ id: 'web', label: 'Web', kind: 'frontend' }, { id: db, label: 'Orders DB', kind: 'db' }], edges: [{ id: 'l', from: 'web', to: db }],
    views: [{ id: 'v', nodeIds: ['web', db], containers: [{ id: 'data', label: 'Data', nodeIds: [db] }] }],
    rules: [{ id: 'no-db', from: { kind: 'frontend' }, to: { kind: 'db' } }, { id: 'no-data', from: { id: 'web' }, to: { container: 'data' } }] }).map(b => b.rule);
  for (const c of P) assert.deepEqual(ruled(c), ['no-db', 'no-data'], c);
});

test('the layout search render bakes stops on work, not on a clock: a slow machine bakes the same layout (audit 7)', () => {
  const m = JSON.parse(readFileSync(new URL('./fixtures/integration.json', import.meta.url))); // its rider shop's overview, which has no pins
  const run = () => { const c = mapContext(m); c.planOf('overview'); return JSON.stringify(c.optimize('overview')); };
  const fast = run(), now = performance.now, t = now.call(performance);
  performance.now = () => t + (now.call(performance) - t) * 1000; // a machine 1000 times slower, as its clock sees it
  try { assert.equal(run(), fast); } finally { performance.now = now; }
});

test('an entry that is no object in nodes, edges, a view\'s nodes or containers is left out: the view draws, and validate() says so (audit 9)', () => {
  const base = () => ({ nodes: [{ id: 'a' }, { id: 'b' }], edges: [{ id: 'ab', from: 'a', to: 'b' }], views: [{ id: 'v', nodeIds: ['a', 'b'] }] });
  for (const [what, f] of [['a model line', m => m.edges.unshift(null)], ['a card', m => m.nodes.unshift(null)],
    ['a view\'s card', m => { m.views[0].nodes = [null]; }], ['a view\'s box', m => { m.views[0].containers = [null]; }]]) {
    const m = base(); f(m);
    assert.ok(validate(m).some(p => p.level === 'error'), what);
    const g = layout(m, 'v'); assert.equal(g.nodes.length, 2, what); assert.equal(g.edges.length, 1, what); check(m, 'v');
  }
});

test('a view\'s gap or rgap that is no positive number is the default, and validate() warns (audit 9)', () => {
  const at = gap => { const m = { nodes: [{ id: 'a' }, { id: 'b' }], edges: [{ from: 'a', to: 'b' }], views: [{ id: 'v', nodeIds: ['a', 'b'], ...gap }] }; return [layout(m, 'v'), validate(m)]; };
  const [plain] = at({});
  for (const gap of [{ gap: 'wide' }, { gap: {} }, { gap: ['x'] }, { rgap: 'wide' }, { gap: -5 }]) {
    const [g, probs] = at(gap); assert.deepEqual(g.bounds, plain.bounds, JSON.stringify(gap));
    assert.deepEqual(probs.map(p => p.path), [`views[0].${Object.keys(gap)[0]}`], JSON.stringify(gap)); }
  const [huge, hp] = at({ gap: 1e308 }); assert.ok(huge.bounds.w < 3000, huge.bounds.w); assert.match(hp[0].message, /drawn as 2000/);
});

test('audit 11: a map line from a box to a card or box inside it is warned of and left out of what the view says it draws', () => {
  const m = { nodes: [{ id: 'api', label: 'API' }, { id: 'db', label: 'DB' }, { id: 'web', label: 'Web' }],
    edges: [{ id: 'w', from: 'web', to: 'api' }, { id: 'audit', from: 'payments', to: 'db', label: 'writes audit rows' }, { id: 'up', from: 'core', to: 'payments' }],
    views: [{ id: 'main', nodeIds: ['web', 'api', 'db'], containers: [{ id: 'core', label: 'Core', nodeIds: [] }, { id: 'payments', label: 'Payments', parent: 'core', nodeIds: ['api', 'db'] }] }],
    rules: [{ id: 'r', from: { kind: 'script' }, to: { kind: 'store' }, allow: false }] };
  assert.deepEqual(validate(m).map(p => [p.path, p.message]), [
    ['edges[1]', 'joins the box "payments" and "db", which it holds: not drawn in view "main"'],
    ['edges[2]', 'joins the box "core" and "payments", which it holds: not drawn in view "main"']]);
  assert.deepEqual(layout(m, 'main').edges.map(e => e.ids), [['w']]);
  assert.match(describe(m, 'main'), /^main: 3 cards and 1 line\./);
  assert.deepEqual(mapContext(m).viewEdges(mapContext(m).V.main).map(e => e.id), ['w']);
});

test('audit 19: an object with a toString key ({"toString": 1}, valid JSON) is no text: validate() says where and goes on, layout, the drawing and describe() read the rest', async () => {
  const dir = new URL('../src/', import.meta.url), { readdirSync } = await import('node:fs'); // every type registered, as the bundle has them
  for (const f of readdirSync(dir, { recursive: true }).filter(f => f.endsWith('.js') && !/^(page|canvas)[\\/]/.test(f))) await import(new URL(f.replaceAll('\\', '/'), dir));
  const { validate: v, layout: l, svgOf } = { ...(await import('../src/map/validate.js')), ...(await import('../src/map/api.js')), ...(await import('../src/draw/svg.js')) };
  const { describe: d } = await import('../src/map/insight.js'), bad = () => JSON.parse('{"toString":1}');
  const files = modelFiles(), thrown = [];
  for (const f of files) {
    const m = read(f); if (!Array.isArray(m.views)) continue;
    const said = [], todo = [...(m.nodes || []).map((x, i) => [x, `nodes[${i}]`]), ...(m.edges || []).map((x, i) => [x, `edges[${i}]`]),
      ...m.views.flatMap((w, i) => [...(w.nodes || []).map((x, j) => [x, `views[${i}].nodes[${j}]`]), ...(Array.isArray(w.edges) ? w.edges : []).map((x, j) => [x, `views[${i}].edges[${j}]`])])];
    while (todo.length) { const [x, at] = todo.pop(); if (!x || typeof x !== 'object') continue; x.label = bad(); said.push(at + '.label'); if (x.props) { x.props.guard = bad(); said.push(at + '.props.guard'); }
      (x.members || []).forEach((y, j) => todo.push([y, `${at}.members[${j}]`])); }
    m.views[0].title = bad(); said.push('views[0].title');
    let ps; try { ps = v(m); } catch (e) { thrown.push(`${f} validate: ${e.message}`); continue; }
    const errs = new Set(ps.filter(p => p.level === 'error' && /toString/.test(p.message)).map(p => p.path));
    assert.deepEqual(said.filter(p => !errs.has(p)), [], f + ': each one said');
    for (const w of m.views) for (const [k, fn] of [['layout', () => svgOf(l(m, w.id))], ['describe', () => d(m, w.id)]]) try { fn(); } catch (e) { thrown.push(`${f} ${k} ${w.id}: ${e.message}`); }
  }
  assert.deepEqual(thrown, []);
  // a map by id may name a card toString: its layout and override are read, and nothing is said
  const named = { nodes: [{ id: 'toString', label: 'T' }, { id: 'b' }], views: [{ id: 'v', nodeIds: ['toString', 'b'], layout: { toString: [0, 0], b: [1, 0] }, nodeOverrides: { toString: { label: 'Tee' } } }] };
  assert.deepEqual(v(named).filter(p => /toString/.test(p.message)), []);
  assert.equal(l(named, 'v').nodes.find(n => n.id === 'toString').label, 'Tee');
});

test('audit 20: every exported function reads a hostile model (an object with a toString or valueOf key in a label, a title, an id, a rule, a story) as validate() does: none throws', async () => {
  const U = await import('../lib/umlimator-all.js'), { readdirSync } = await import('node:fs');
  const browser = ['render', 'mountPage'], ran = new Set(); // render(): tests/stories.html plays a hostile story
  const call = (name, fn) => { ran.add(name); return fn(); };
  const files = modelFiles(), thrown = [];
  for (const f of files) for (const bad of ['{"toString":1}', '{"valueOf":1}', '{"toString":1,"valueOf":1}', '[{"toString":1}]']) {
    const plain = read(f); if (!Array.isArray(plain.views) || !plain.views.length) continue;
    const m = structuredClone(plain), B = () => JSON.parse(bad), v = m.views[0].id, nodes = m.nodes || [], a = nodes[0] && nodes[0].id, b = nodes[1] && nodes[1].id;
    [...nodes, ...(m.edges || [])].forEach((x, i) => { if (x && typeof x === 'object' && i % 2) x.label = B(); });
    if (nodes[2]) nodes[2].id = B(); // a card whose id is no text
    m.views.forEach(w => { w.title = B(); }); m.title = B();
    m.rules = [{ id: 'r', title: B(), from: a, to: b }, { id: B(), noCycles: true }];
    m.stories = [{ id: 's', title: B(), steps: [{ view: v, caption: B(), duration: B(), camera: { card: a, zoom: B() }, highlight: [a, B()] }] }];
    const spans = [{ id: 's1', service: a, start: 0, end: 5 }, { id: 's2', parent: 's1', service: B(), start: 1, end: 3 }, { id: 's3', parent: 's1', service: b, start: B(), end: 4, name: B() }];
    const otlp = { resourceSpans: [{ resource: { attributes: [{ key: 'service.name', value: { stringValue: B() } }] }, scopeSpans: [{ spans: [{ spanId: B(), startTimeUnixNano: B(), endTimeUnixNano: '9' }] }] }] };
    const observed = [{ from: a, to: b, count: B() }, { from: B(), to: b, count: 1 }, { parent: a, child: B(), callCount: 2 }];
    const runs = {
      migrate: () => U.migrate(m), validate: () => U.validate(m), rules: () => U.rules(m), references: () => U.references(m, a), apply: () => U.apply(m, { op: 'set', id: b, path: 'label', value: 'Q' }),
      history: () => { const h = U.history(m); h.push(plain); h.undo(); return h.model; },
      diff: () => [U.diff(plain, m), U.diff(m, plain), U.diff(m, m)].map(d => d.summary.join()),
      drift: () => U.drift(m, observed, { match: { [a]: B(), x: a } }).counts,
      otlpSpans: () => U.otlpSpans(otlp), sequenceFromTrace: () => U.sequenceFromTrace(m, spans, { match: { [a]: B() } }),
      layout: () => U.layout(m, v), check: () => U.check(m, v), describe: () => U.describe(m, v), paths: () => U.paths(m, v, a, b), reach: () => U.reach(m, v, a),
      critical: () => U.critical(m, v, { from: a }), whatIf: () => U.whatIf(m, v, { remove: [a] }),
      // a view with no main flow is said by a throw that names it, as the docs give it; any other throw fails
      storyFromFlow: () => { try { return U.storyFromFlow(m, v); } catch (e) { if (/has no main flow|has no messages to tell/.test(e.message)) return null; throw e; } },
      // a view that shows no change is said by a throw that names it, as the docs give it; any other throw fails
      storyFromDiff: () => { try { return [U.storyFromDiff(plain, m, v), U.storyFromDiff(m, plain, v, { on: 'diff' })]; } catch (e) { if (/shows no change/.test(e.message)) return null; throw e; } },
    };
    for (const [k, fn] of Object.entries(runs)) try { call(k, fn); } catch (e) { thrown.push(`${f} ${bad} ${k}: ${e.message}`); }
  }
  assert.deepEqual(thrown, []);
  assert.deepEqual(Object.keys(U).filter(k => typeof U[k] === 'function' && !browser.includes(k) && !ran.has(k)), [], 'every exported function is run');
});

test('audit 20: a map by name one level down may hold a key named toString: a stereotype\'s tagged value, a part\'s port; a value with one is still said', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'c', type: 'uml.Class', label: 'Order', props: { tags: { Entity: { toString: 'yes', table: 'orders' }, toString: { a: 1 } } } }],
    views: [{ id: 'v', diagram: 'uml.class', nodeIds: ['c'], present: { c: { ports: { toString: { side: 'left' } } } } }] };
  assert.deepEqual(validate(m).filter(p => /toString/.test(p.message)), []);
  const bad = structuredClone(m); bad.nodes[0].props.tags.Entity.table = { toString: 1 }; bad.views[0].present.c.ports.toString = { toString: 1 };
  assert.deepEqual(validate(bad).filter(p => /toString/.test(p.message)).map(p => p.path).sort(), ['nodes[0].props.tags.Entity.table', 'views[0].present.c.ports.toString']);
});

// audit 24: a host's model may hold what structuredClone refuses (a function, a Symbol, a Proxy) or a value that throws when
// read. unreadable() copied a model with structuredClone once it found a value to leave out, and layout(), apply() and diff()
// copied every model so: each threw a DataCloneError. Now such a value stays as it is (a function by reference), and one that
// throws when read is left out, as a toString that is no function is
test('audit 24: a model holding a function, a Symbol, a Proxy or a getter that throws is read, never thrown on', async () => {
  const L = await import('../lib/umlimator-all.js');
  const mk = (d, T, extra) => { const f = () => 1, m = { schemaVersion: 2, nodes: [{ id: 'a', type: T, label: 'A', props: { onClick: f, tag: Symbol('s') } }, ...extra], edges: [], views: [{ id: 'v', diagram: d, nodeIds: ['a', ...extra.map(n => n.id)] }], root: 'v' }; return [m, f]; };
  const hostile = T => [[], [{ id: 'b', type: T, label: { toString: 1 } }], [{ id: 'b', type: T, label: 'B', props: { p: new Proxy({}, { ownKeys() { throw new Error('trap'); } }) } }],
    [{ id: 'b', type: T, label: 'B', props: { get g() { throw new Error('getter'); } } }], [{ id: 'b', type: T, get label() { throw new Error('label'); } }]];
  const writers = { 'mermaid-class': ['uml.class', 'uml.Class'], 'mermaid-er': ['er', 'er.Entity'], 'mermaid-flowchart': ['flowchart', 'flowchart.Process'], 'mermaid-mindmap': ['mindmap', 'mindmap.Topic'],
    'mermaid-requirement': ['sysml.requirement', 'sysml.Requirement'], 'mermaid-sequence': ['uml.sequence', 'uml.Lifeline'], 'mermaid-state': ['uml.state-machine', 'uml.State'] };
  for (const [file, [d, T]] of Object.entries(writers)) {
    const W = await import(`../src/readers/${file}.js`), write = Object.values(W).find(x => typeof x === 'function' && /^write/.test(x.name));
    hostile(T).forEach((extra, k) => { const what = `${file} #${k}`, [m, f] = mk(d, T, extra);
      assert.equal(typeof write(m), 'string', what);
      const said = L.validate(m); assert.ok(Array.isArray(said), what);
      if (k >= 2) assert.ok(said.some(p => /left out/.test(p.message)), `${what}: said`);
      assert.equal(typeof L.describe(m, 'v'), 'string', what);
      assert.ok(L.layout(m, 'v').nodes.length >= 1, what);
      assert.ok(L.diff(m, m), what);
      const a = L.apply(m, { op: 'set', id: 'a', path: 'label', value: 'A2' }); assert.equal(a.nodes[0].props.onClick, f, `${what}: the function kept`);
      assert.equal(m.nodes[0].label, 'A', `${what}: the host's model unchanged`); });
  }
  // the words: a value that throws is said as one, at its path
  const [m] = mk('uml.class', 'uml.Class', hostile('uml.Class')[3]);
  assert.deepEqual(L.validate(m).filter(p => /throws when it is read/.test(p.message)).map(p => p.path), ['nodes[1].props.g']);
});

// audit 25: copyOf()'s copy by hand (a model structuredClone refuses, one holding a function) made a {} of every object, a
// Date, a Map or a Set too, and wrote each key by assignment: an own "__proto__" key, as JSON.parse gives it, became the
// copy's prototype, and its keys were read through it
test('audit 25: a model holding a function keeps its Dates, Maps and Sets, and an own __proto__ key stays a key', async () => {
  const L = await import('../lib/umlimator-all.js'), when = new Date('2026-01-02T00:00:00Z');
  const mk = () => ({ schemaVersion: 2, nodes: [{ id: 'a', label: 'A', props: { created: new Date(when), tags: new Set(['x']), by: new Map([['k', 1]]), list: [1, , 3] } }], views: [{ id: 'v', nodeIds: ['a'] }] });
  for (const fn of [false, true]) { const m = mk(); if (fn) m.nodes[0].onClick = () => 1;
    const p = L.apply(m, { op: 'set', id: 'a', path: 'label', value: 'Z' }).nodes[0].props, what = fn ? 'with a function' : 'without';
    assert.ok(p.created instanceof Date && +p.created === +when, what); assert.deepEqual([...p.tags], ['x'], what); assert.equal(p.by.get('k'), 1, what);
    assert.equal(p.list.length, 3, what); assert.ok(!(1 in p.list), `${what}: a gap kept`);
    assert.notEqual(p.created, m.nodes[0].props.created, `${what}: a copy`); }
  const f = mk(); f.onOpen = () => 1;
  assert.deepEqual(L.diff(mk(), f).summary, [], 'a function alone is no change');
  const later = mk(); later.onOpen = () => 1; later.nodes[0].props.created = new Date('2027-05-05T00:00:00Z');
  assert.deepEqual(L.diff(mk(), later).summary, ['changes A (props)']);
  // a class's instance, and one structuredClone refuses (a WeakMap): kept as they are
  class Box { constructor() { this.v = 1; } } const weak = new WeakMap(), box = new Box(), w = mk(); w.onOpen = () => 1; w.nodes[0].props.weak = weak; w.nodes[0].props.box = box;
  const pw = L.apply(w, { op: 'set', id: 'a', path: 'label', value: 'Z' }).nodes[0].props; assert.equal(pw.weak, weak); assert.equal(pw.box.v, 1);
  // __proto__: an own key, as JSON.parse writes it, in the copy as in the model, with or without a function
  const json = '{"schemaVersion":2,"nodes":[{"id":"a","label":"A"},{"id":"b","__proto__":{"label":"Injected","type":"x"}}],"views":[{"id":"v","nodeIds":["a","b"]}]}';
  for (const fn of [false, true]) { const m = JSON.parse(json); if (fn) m.onOpen = () => {};
    const b = L.apply(m, { op: 'set', id: 'a', path: 'label', value: 'Z' }).nodes[1], what = fn ? 'with a function' : 'without';
    assert.ok(Object.hasOwn(b, '__proto__'), what); assert.equal(b.label, undefined, what); assert.equal(Object.getPrototypeOf(b), Object.prototype, what);
    assert.equal(JSON.stringify(b), '{"id":"b","__proto__":{"label":"Injected","type":"x"}}', what);
    assert.deepEqual(L.layout(m, 'v').nodes.map(n => n.label).filter(x => x === 'Injected'), [], what); }
  assert.equal({}.label, undefined, 'nothing written to Object.prototype');
});

// audit 25: a value apply() could not read (a Proxy whose keys throw) stood in its model as one shared frozen object: a later
// set into it threw a raw TypeError, and validate() of the result named a "toString" key the host never wrote
test('audit 25: apply() leaves out a value it cannot read; what it returns takes a set and validates clean', async () => {
  const L = await import('../lib/umlimator-all.js');
  const mk = () => ({ schemaVersion: 2, nodes: [{ id: 'a', label: 'A', props: new Proxy({ x: 1 }, { ownKeys() { throw new Error('k'); } }) }, { id: 'b', label: 'B', list: [1, new Proxy({}, { ownKeys() { throw new Error('k'); } }), 3] }], views: [{ id: 'v', nodeIds: ['a', 'b'] }] });
  assert.deepEqual(L.apply(mk(), { op: 'set', id: 'a', path: 'props.y', value: 2 }).nodes[0].props, { y: 2 });
  const out = L.apply(mk(), { op: 'set', id: 'a', path: 'label', value: 'B' });
  assert.equal(Object.hasOwn(out.nodes[0], 'props'), false); assert.deepEqual(out.nodes[1].list, [1, 3]);
  assert.deepEqual(L.validate(out), []);
  assert.deepEqual(L.apply(out, { op: 'set', id: 'a', path: 'props.y', value: 3 }).nodes[0].props, { y: 3 });
  assert.ok(L.validate(mk()).some(p => p.path === 'nodes[0].props'), 'the model itself: said where');
});

// audit 25: describe(), paths(), reach(), critical(), whatIf() and references() read the raw model, and a host's getter that
// threw was thrown out of them; layout() and validate() read it as no value (audit 24). Now all of them do
test('audit 25: describe(), paths(), reach(), critical(), whatIf() and references() read a model whose getter throws', async () => {
  const L = await import('../lib/umlimator-all.js');
  const base = () => ({ schemaVersion: 2, nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], edges: [{ from: 'a', to: 'b', latency: 3 }], views: [{ id: 'v', nodeIds: ['a', 'b'] }] });
  const getRoot = () => new Proxy(base(), { get(t, k) { if (k === 'views') throw new Error('host'); return t[k]; } });
  const typed = () => { const m = { schemaVersion: 2, nodes: [{ id: 'a', type: 'uml.Class', label: 'A' }], views: [{ id: 'v', diagram: 'uml.class', nodeIds: ['a'] }] };
    Object.defineProperty(m.views[0], 'diagram', { get() { throw new Error('host'); }, enumerable: true }); return m; };
  const edge = () => { const m = base(); Object.defineProperty(m.edges[0], 'label', { get() { throw new Error('host'); }, enumerable: true }); return m; };
  const run = { describe: m => L.describe(m, 'v'), paths: m => L.paths(m, 'v', 'a', 'b'), reach: m => L.reach(m, 'v', 'a'), critical: m => L.critical(m, 'v'), whatIf: m => L.whatIf(m, 'v', { remove: 'a' }) };
  for (const [name, f] of Object.entries(run)) {
    assert.throws(() => f(getRoot()), /no view "v"/, `${name}: as layout() says`); assert.throws(() => L.layout(getRoot(), 'v'), /no view "v"/);
    assert.doesNotThrow(() => f(typed()), name); assert.doesNotThrow(() => f(edge()), name);
  }
  assert.equal(L.paths(edge(), 'v', 'a', 'b').length, 3); assert.match(L.describe(edge(), 'v'), /A calls B/);
  assert.deepEqual(L.references(getRoot(), 'a'), [{ path: ['edges', 0, 'from'], kind: 'end' }]);
  assert.deepEqual(L.references(typed(), 'a'), [{ path: ['views', 0, 'nodeIds', 0], kind: 'view' }]);
  assert.deepEqual(L.references(edge(), 'b'), L.references(base(), 'b'));
});

// audit 26: copyOf() structuredClone'd an object that is no plain one (a class's instance) alone and, when that threw (the
// instance held a function), kept the host's object as it was: apply() wrote its set into the host's node (history()'s
// undo gave back the edited model) and layout() wrote an _id into the host's line. Such an object is copied key by key now
test('audit 26: apply(), layout() and diff() never write into a host\'s model of class instances holding functions', async () => {
  const L = await import('../lib/umlimator-all.js');
  class Node { constructor(id, label) { this.id = id; this.label = label; } }
  class Line { constructor(from, to) { this.from = from; this.to = to; } }
  class Secret { #v = 'B'; constructor(id) { this.id = id; } get label() { return this.#v; } } // a getter on the prototype, reading a private field
  const mk = () => { const a = new Node('a', 'A'), e = new Line('a', 'b'), f = () => 1; a.onClick = f; e.onClick = f; a.props = { by: new Map([['k', f]]), seen: new Set([{ f }]), weak: new WeakMap() };
    return { schemaVersion: 2, nodes: [a, new Node('b', 'B'), new Secret('c')], edges: [e], views: [{ id: 'v', nodeIds: ['a', 'b', 'c'] }] }; };
  const snap = m => JSON.stringify(m, (k, v) => (v instanceof Map || v instanceof Set ? [...v] : v));
  const m = mk(), before = snap(m), [a] = m.nodes, [e] = m.edges;
  const h = L.history(m), out = h.push(L.apply(m, [{ op: 'set', id: 'a', path: 'label', value: 'Renamed' }, { op: 'set', id: 'a', path: 'props.x', value: 1 }]));
  assert.equal(snap(m), before, 'the host\'s model unchanged'); assert.equal(a.label, 'A'); assert.equal(a.props.x, undefined);
  const o = out.nodes[0]; assert.notEqual(o, a); assert.equal(o.label, 'Renamed'); assert.equal(o.props.x, 1);
  assert.equal(o.onClick, a.onClick, 'a function kept');
  assert.ok(o.props.by instanceof Map && o.props.by !== a.props.by && o.props.by.get('k') === a.onClick, 'a Map holding a function: copied');
  assert.ok(o.props.seen instanceof Set && [...o.props.seen][0] !== [...a.props.seen][0], 'a Set holding an object: copied');
  assert.equal(o.props.weak, a.props.weak, 'a WeakMap: kept, as its entries cannot be read');
  assert.equal(snap(h.undo()), before, 'undo gives back the model as it was');
  for (const k of ['layout', 'check', 'describe', 'validate']) { const r = k === 'validate' ? L.validate(m) : L[k](m, 'v'); assert.ok(r != null, k); }
  assert.ok(L.diff(m, out).summary.length >= 1); L.diff(out, m);
  assert.equal(snap(m), before, 'layout(), check(), describe(), validate() and diff() wrote nothing');
  assert.deepEqual(Object.keys(e), ['from', 'to', 'onClick'], 'no _id on the host\'s line');
  // a cycle through an instance: kept, in the copy
  const cyc = mk(); cyc.nodes[0].self = cyc.nodes[0]; const c2 = L.apply(cyc, { op: 'set', id: 'a', path: 'label', value: 'Z' }).nodes[0];
  assert.equal(c2.self, c2); assert.equal(cyc.nodes[0].label, 'A');
  // a model with no function: as it was (structuredClone)
  const plain = { nodes: [new Node('a', 'A')], views: [{ id: 'v', nodeIds: ['a'] }] }, p2 = L.apply(plain, { op: 'set', id: 'a', path: 'label', value: 'Z' });
  assert.equal(plain.nodes[0].label, 'A'); assert.equal(p2.nodes[0].label, 'Z');
});

// a host's model built in code may hold what JSON cannot: an object that holds itself, a BigInt (audit 28)
const hostile = m => { const n = m.nodes.find(x => x && typeof x === 'object'); n.props = { ...(n.props || {}), host: n, big: 10n }; return m; };
const typedSources = async () => { const { readdirSync } = await import('node:fs');
  for (const d of ['uml', 'er', 'flowchart', 'dfd', 'c4', 'sysml', 'bpmn', 'mindmap', 'cloud']) for (const f of readdirSync(new URL(`../src/${d}/`, import.meta.url)).sort()) await import(`../src/${d}/${f}`);
  await import('../src/map/typed.js'); return import('../src/core/registry.js'); };

test('audit 28: every type\'s edit hooks pick a fresh id on a model holding a cycle or a BigInt (one id walk, src/core/model.js usedIds)', async () => {
  const { diagramOf } = await typedSources(), { readdirSync } = await import('node:fs');
  const files = [...modelFiles(),
    ...readdirSync(new URL('./', import.meta.url)).filter(f => f.endsWith('-minimal.json')).map(f => `./${f}`)];
  const bad = [], ran = new Set();
  for (const f of files) { const base = read(f); if (base.schemaVersion !== 2) continue;
    for (const v0 of base.views.filter(v => v && v.diagram && v.diagram !== 'map')) { const D = diagramOf(v0), E = D && D.edits; if (!E) continue;
      const m = hostile(structuredClone(base)), v = m.views.find(x => x.id === v0.id), ids = (v.nodeIds || []).filter(id => typeof id === 'string');
      const els = (D.elements || []).slice(0, 4), lines = (D.lines || []).slice(0, 4), a = ids[0], b = ids[1] ?? ids[0];
      const calls = [...els.map(t => ['add', () => E.add(m, v, t, 'New', { sel: [a], t: 1, parent: a })]), ...lines.map(t => ['connect', () => E.connect(m, v, a, b, { t: 1 }, t)]),
        ['member', () => E.member(m, v, a, null, 'spare : Real')], ['key D', () => E.key(m, v, [a], 'D')]];
      for (const [k, call] of calls) { if (typeof E[k.split(' ')[0]] !== 'function') continue; ran.add(k);
        try { call(); } catch (e) { if (/circular|BigInt/i.test(e.message)) bad.push(`${f} ${v.diagram} ${k}: ${e.message.split('\n')[0]}`); } } } }
  assert.deepEqual(bad, []);
  assert.deepEqual([...ran].sort(), ['add', 'connect', 'key D', 'member']); // each hook kind was reached
  // the walk reads the ids JSON.stringify's replacer read, on every example
  const { usedIds } = await import('../src/core/model.js');
  for (const f of files) { const m = read(f), seen = new Set(); JSON.stringify(m, (k, x) => { if (k === 'id' && typeof x === 'string') seen.add(x); return x; });
    assert.deepEqual([...usedIds(m)].sort(), [...seen].sort(), f); }
});

test('audit 28: validate(), apply() and references() read a host\'s member that holds its owner; a shared element is still read at each place', async () => {
  const U = await import('../lib/umlimator-all.js');
  const cls = () => ({ schemaVersion: 2, nodes: [{ id: 'a', type: 'uml.Class', label: 'A', members: [{ id: 'a1', type: 'uml.Property', label: 'x' }] }, { id: 'b', type: 'uml.Class', label: 'B', parent: 'a' }],
    edges: [{ id: 'e', type: 'uml.Association', from: 'a', to: 'b' }], views: [{ id: 'v', diagram: 'uml.class', nodeIds: ['a', 'b'] }] });
  for (const make of [m => { m.nodes[0].members[0].members = [m.nodes[0]]; }, m => { m.nodes[0].members.push(m.nodes[0]); }, m => { const x = { id: 'x', type: 'uml.Property', label: 'loop' }; x.members = [x]; m.nodes[1].members = [x]; }]) {
    const m = cls(); make(m);
    const ps = U.validate(m); assert.ok(ps.some(p => /used twice/.test(p.message)), JSON.stringify(ps));
    assert.equal(U.apply(m, { op: 'set', id: 'b', path: 'label', value: 'Z' }).nodes[1].label, 'Z');
    assert.deepEqual(U.references(m, 'a').map(r => r.path.join('.')).sort(), ['edges.0.from', 'nodes.1.parent', 'views.0.nodeIds.0']);
    U.layout(m, 'v'); U.check(m, 'v'); U.describe(m, 'v'); }
  // an element a host lists twice (no cycle) is read at both places, as before
  const m = cls(), shared = { id: 'p', type: 'uml.Property', label: 'p', props: { type: 'b' } }; m.nodes[0].members.push(shared); m.nodes[1].members = [shared];
  assert.ok(U.validate(m).some(p => p.message.includes('id "p" is used twice')));
});

test('audit 28: describe() names a card at the far end once, with how many lines say the same', () => {
  const m = { nodes: [{ id: 'a', label: 'A', kind: 'service' }, { id: 'b', label: 'B', kind: 'service' }, { id: 'c', label: 'C', kind: 'service' }],
    edges: [{ from: 'a', to: 'b' }, { from: 'a', to: 'b' }, { from: 'a', to: 'c' }, { from: 'a', to: 'b', label: 'x' }, { from: 'a', to: 'b', label: 'x' }, { from: 'a', to: 'b', label: 'y' }], views: [{ id: 'v', nodeIds: ['a', 'b', 'c'] }] };
  const d = describe(m, 'v');
  assert.match(d, /^v: 3 cards and 6 lines\./);
  assert.match(d, /\nA calls B \(2 lines\), C, B \("x", 2 lines\) and B \("y"\)\./, d);
  m.edges = m.edges.slice(0, 1); assert.match(describe(m, 'v'), /\nA calls B\.\n/);
});

// audit 29: a host's BigInt in a map line or view (a weight, a latency, a step, a pin, a gap, a box's tone) is said, not thrown on:
// validate() writes it as 2n, and the map draws it as the warning says; audit 28 had made diff() and the view key read one
test('audit 29: a BigInt in a line or a view: validate() warns of it, and layout(), check() and describe() draw it as the warning says', async () => {
  const U = await import('../lib/umlimator-all.js');
  const base = () => ({ nodes: [{ id: 'a', label: 'A', opensView: 'in', opensCount: 3n }, { id: 'b', label: 'B' }], edges: [{ id: 'ab', from: 'a', to: 'b' }], views: [{ id: 'v', nodeIds: ['a', 'b'] }] });
  const cases = [['weight 2n', m => { m.edges[0].weight = 2n; }, /weight 2n is not 1, 2 or 3: drawn as 1/], ['latency 5n', m => { m.edges[0].latency = 5n; }, /latency 5n is not a number/],
    ['step 1n', m => { m.edges[0].step = 1n; }, /step 1n is not a number/], ['pin [1n, 0n]', m => { m.views[0].layout = { a: [1n, 0n] }; }, /place \[1n,0n\] is not two numbers/],
    ['gap 4000n', m => { m.views[0].gap = 4000n; }, /gap 4000n is not a number/], ['tone 1n', m => { m.views[0].containers = [{ id: 'c', label: 'C', nodeIds: ['a'], tone: 1n }]; }, /tone 1n is not a palette name/],
    ['schemaVersion 1n', m => { m.schemaVersion = 1n; }, /schemaVersion 1n is not a version/], ['a view line weight 3n', m => { m.views[0].edges = [{ from: 'a', to: 'b', weight: 3n }]; }, /weight 3n is not 1, 2 or 3/]];
  for (const [name, f, said] of cases) { const m = base(); f(m);
    const ps = U.validate(m); assert.ok(ps.some(p => said.test(p.message)), `${name}: ${JSON.stringify(ps.map(p => p.message))}`);
    const g = U.layout(m, 'v'); U.check(m, 'v'); U.describe(m, 'v');
    assert.ok(g.edges.every(e => e.weight === 1), `${name}: drawn as 1`);
    assert.equal(g.nodes.find(n => n.id === 'a').kids, 3, `${name}: a BigInt opensCount is a count`); }
  // a timing view's times: a change's at, a message's sentAt (sorted by, where a - b threw)
  const T = read('../examples/bookshop-timing.json'), tv = T.views.find(v => v.timeline), msg = (tv.edges || T.edges).find(e => e && e.props && e.props.sentAt != null);
  tv.timeline.changes[1].at = 5n; msg.props.sentAt = 100n;
  assert.ok(U.validate(T).some(p => /time 5n is not a number/.test(p.message)), JSON.stringify(U.validate(T).map(p => p.message)));
  U.layout(T, tv.id); U.describe(T, tv.id); U.check(T, tv.id);
  // every example, each of its numbers in turn a BigInt (a stride of them, to keep the run short): nothing throws
  const { readdirSync } = await import('node:fs'), bad = [];
  for (const f of modelFiles().sort()) { const m0 = read(f), spots = [];
    const walk = (o, p) => { if (o && typeof o === 'object') for (const k of Object.keys(o)) { if (typeof o[k] === 'number') spots.push([...p, k]); else walk(o[k], [...p, k]); } }; walk(m0, []);
    for (let i = 0; i < spots.length; i += Math.max(1, Math.ceil(spots.length / 12))) { const sp = spots[i], m = structuredClone(m0); let o = m; for (const k of sp.slice(0, -1)) o = o[k];
      o[sp.at(-1)] = BigInt(Math.trunc(o[sp.at(-1)]));
      for (const [n, g] of [['validate', () => U.validate(m)], ...m.views.filter(v => v && v.id).slice(0, 4).map(v => [`layout ${v.id}`, () => U.layout(m, v.id)])]) {
        const warn = console.warn; console.warn = () => {}; try { g(); } catch (e) { bad.push(`${f} ${sp.join('.')}: ${n}() ${e.message}`); } finally { console.warn = warn; } } } }
  assert.deepEqual(bad, []);
});

test('audit 29: a line id that is also a card id is an error (the docs give cards and lines one id space), in a map and in version 2', async () => {
  const U = await import('../lib/umlimator-all.js'), said = m => U.validate(m).filter(p => /is also a card's id/.test(p.message)).map(p => [p.level, p.path]);
  const map = { nodes: [{ id: 'api', label: 'API' }, { id: 'db', label: 'DB' }, { id: 'web', label: 'Web' }], edges: [{ id: 'api', from: 'web', to: 'db' }], views: [{ id: 'v', nodeIds: ['api', 'db', 'web'] }] };
  assert.deepEqual(said(map), [['error', 'edges[0].id']]);
  assert.deepEqual(said({ ...map, schemaVersion: 2 }), [['error', 'edges[0].id']]); // an untyped line in version 2: the map's check
  const own = structuredClone(map); own.edges = []; own.views[0].edges = [{ id: 'db', from: 'web', to: 'api' }, 'nothing'];
  assert.deepEqual(said(own), [['error', 'views[0].edges[0].id']]); // a view's own line too
  const fine = structuredClone(map); fine.edges[0].id = 'reads'; assert.deepEqual(said(fine), []);
  const hostile = structuredClone(map); hostile.nodes.push({ id: '__proto__', label: 'P' }, { id: 'constructor', label: 'C' }); hostile.edges.push({ id: '__proto__', from: 'web', to: 'db' }, { id: 'toString', from: 'web', to: 'db' }, { id: 7, from: 'web', to: 'db' });
  assert.deepEqual(said(hostile), [['error', 'edges[0].id'], ['error', 'edges[1].id']]); // a name on Object.prototype is no card's unless a card has it
});

test('audit 29: a typed line with no type is said to be drawn as a plain line where its view draws one so; a member with none is said not drawn (audit 30)', async () => {
  const U = await import('../lib/umlimator-all.js');
  const m = { schemaVersion: 2, nodes: [{ id: 'a', type: 'flow.Process', label: 'A' }, { id: 'b', type: 'flow.Process', label: 'B', members: [{ id: 'm1', label: 'x' }] }],
    edges: [{ id: 'e', type: 'nope', from: 'a', to: 'b' }], views: [{ id: 'v', diagram: 'flowchart', nodeIds: ['a', 'b'], edges: ['e', { id: 'f', from: 'a', to: 'b' }] }] };
  const at = p => (U.validate(m).find(x => x.path === p) || {}).message;
  assert.equal(at('edges[0].type'), 'type "nope" is not <notation>.<Name> (uml.Dependency): drawn as a plain line');
  assert.equal(at('views[0].edges[1].type'), 'has no <notation>.<Name> type (uml.Dependency): drawn as a plain line'); // not "type undefined" (audit 31)
  assert.equal(at('nodes[1].members[0].type'), 'has no <notation>.<Name> type (uml.Property): not drawn'); // a member of no type: no view draws it (audit 30)
  const g = U.layout(m, 'v'); assert.ok(g.edges.some(e => e.id === 'f' || (e.ids || []).includes('f')), 'the untyped line is drawn, as a line');
});

test('audit 29: a label that is not text (a list, an object, true) is warned of, with what it is drawn as, for a card, a line and a member', async () => {
  const U = await import('../lib/umlimator-all.js');
  for (const [label, shown] of [[{ x: 1 }, '[object Object]'], [['a', 'b'], 'a,b'], [true, 'true']]) {
    const map = U.validate({ nodes: [{ id: 'a', label }, { id: 'b', label: 'B' }], edges: [{ from: 'a', to: 'b', label }], views: [{ id: 'v', nodeIds: ['a', 'b'], nodes: [{ id: 'c', label }] }] })
      .filter(p => p.path.endsWith('.label')).map(p => [p.path, p.message]);
    const msg = `label ${JSON.stringify(label)} is not text: drawn as ${JSON.stringify(shown)}`;
    assert.deepEqual(map, [['nodes[0].label', msg], ['views[0].nodes[0].label', msg], ['edges[0].label', msg]]);
    const typed = U.validate({ schemaVersion: 2, nodes: [{ id: 'a', type: 'uml.Class', label: 'A', members: [{ id: 'm', type: 'uml.Property', label }] }, { id: 'b', type: 'uml.Class', label }],
      edges: [{ id: 'e', type: 'uml.Association', from: 'a', to: 'b', label }], views: [{ id: 'v', diagram: 'uml.class', nodeIds: ['a', 'b'] }] }).filter(p => p.path.endsWith('.label')).map(p => p.path).sort();
    assert.deepEqual(typed, ['edges[0].label', 'nodes[0].members[0].label', 'nodes[1].label']);
    // and that is what the class view names it
    const g = U.layout({ schemaVersion: 2, nodes: [{ id: 'a', type: 'uml.Class', label }], views: [{ id: 'v', diagram: 'uml.class', nodeIds: ['a'] }] }, 'v');
    assert.ok(String(g.nodes[0].aria).includes(shown), g.nodes[0].aria); }
  for (const label of ['A', 42, null, undefined, '']) assert.deepEqual(U.validate({ nodes: [{ id: 'a', label }], views: [{ id: 'v', nodeIds: ['a'] }] }).filter(p => p.path.endsWith('.label')), [], String(label));
});

// audit 30: a view's own line is in the one id space apply(), references() and a lens read. Two views' own lines with one id, or a
// view's own line with a model line's id, were said nothing of, and apply()'s set or delete by that id reached the first line only
test('audit 30: a view\'s own line whose id another view\'s own line or a model line holds is an id used twice', () => {
  const m = { nodes: [{ id: 'web' }, { id: 'api' }, { id: 'db' }], edges: [{ id: 'reads', from: 'api', to: 'db' }],
    views: [{ id: 'shop', nodeIds: ['web', 'api'], edges: [{ id: 'calls', from: 'web', to: 'api', label: 'shop call' }] },
      { id: 'admin', nodeIds: ['api', 'db'], edges: ['reads', { id: 'calls', from: 'db', to: 'api' }, { id: 'reads', from: 'api', to: 'db' }] }] };
  assert.deepEqual(validate(m).map(p => [p.level, p.path, p.message]), [
    ['error', 'views[1].edges[1].id', 'line id "calls" is used twice (also views[0].edges[0])'],
    ['error', 'views[1].edges[2].id', 'line id "reads" is used twice (also edges[0])']]);
  // the same view twice; a line id a hostile host made a number, or __proto__ (an id, never a key of the check's own table)
  const twice = { nodes: [{ id: 'a' }, { id: 'b' }], views: [{ id: 'v', nodeIds: ['a', 'b'], edges: [{ id: '__proto__', from: 'a', to: 'b' }, { id: '__proto__', from: 'b', to: 'a' }, { id: 7, from: 'a', to: 'b' }, { id: 7, from: 'b', to: 'a' }] }] };
  assert.deepEqual(validate(twice).filter(p => p.level === 'error').map(p => p.path), ['views[0].edges[1].id', 'views[0].edges[3].id']);
  // each own line with an id of its own, a view listing a model line by id, and lines with no id (named by position): nothing said
  const fine = { nodes: [{ id: 'a' }, { id: 'b' }], edges: [{ id: 'ab', from: 'a', to: 'b' }],
    views: [{ id: 'v', nodeIds: ['a', 'b'], edges: ['ab', { id: 'ba', from: 'b', to: 'a' }, { from: 'a', to: 'b' }] }, { id: 'w', nodeIds: ['a', 'b'], edges: ['ab', { id: 'ba2', from: 'b', to: 'a' }, { from: 'a', to: 'b' }] }] };
  assert.deepEqual(validate(fine), []);
  // two model lines with one id: said once, as before
  assert.deepEqual(validate({ nodes: [{ id: 'a' }, { id: 'b' }], edges: [{ id: 'x', from: 'a', to: 'b' }, { id: 'x', from: 'b', to: 'a' }], views: [{ id: 'v', nodeIds: ['a', 'b'] }] }).map(p => p.message), ['line id "x" is used twice']);
});

// audit 30: a map card or line labelled 0, a number validate() accepts as drawn as written, was named by its id and its line label dropped
test('audit 30: a map card or line labelled 0 is drawn, described and diffed as "0", not by its id', async () => {
  const U = await import('../lib/umlimator-all.js');
  const m = { nodes: [{ id: 'level-zero', label: 0 }, { id: 'one', label: 1 }], edges: [{ from: 'one', to: 'level-zero', label: 0 }, { from: 'level-zero', to: 'one', label: 1 }],
    views: [{ id: 'v', nodeIds: ['level-zero', 'one'], nodeOverrides: { one: { label: 0 } } }, { id: 'w', nodeIds: ['level-zero', 'one'], edges: [{ id: 'own', from: 'one', to: 'level-zero', label: 0 }] }] };
  assert.deepEqual(U.validate(m), []);
  const g = U.layout(m, 'v');
  assert.deepEqual(g.nodes.map(n => n.label), ['0', '0']);
  assert.equal(g.edges.length, 1); assert.equal(g.edges[0].label, '0 / 1'); // the two-way line: both labels
  const d = U.describe(m, 'v'); assert.ok(d.includes('Cards: 0 (Script), 0 (Script).') && !/level-zero/.test(d), d);
  assert.deepEqual(U.layout(m, 'w').edges.map(e => e.label), ['0']);
  const b = structuredClone(m); b.nodes[0].label = 'zero'; b.nodes.push({ id: 'n', label: 0 }); b.views[0].nodeIds.push('n'); b.edges.push({ from: 'n', to: 'one', label: 0 });
  assert.deepEqual(U.diff(m, b).summary, ['renames 0 to zero', 'adds 0, to 1']);
  // a label of '' or none is named by the id as before
  assert.ok(U.describe({ nodes: [{ id: 'blank', label: '' }, { id: 'none' }], views: [{ id: 'v', nodeIds: ['blank', 'none'] }] }, 'v').includes('Cards: blank (Script), none (Script).'));
});

// audit 30: jsonText() marked a text that starts with NUL with one more NUL, apart from a BigInt's mark, and never took it off again
test('audit 30: jsonText() writes a text that starts with NUL as it is, beside a BigInt or a cycle, and a key as it is', async () => {
  const { jsonText } = await import('../src/core/model.js'), U = await import('../lib/umlimator-all.js');
  const cyc = { a: '\u0000x' }; cyc.self = cyc;
  for (const [v, want] of [[['\u0000a', 1n], '["\\u0000a",1n]'], [{ a: '\u0000x', b: 2n }, '{"a":"\\u0000x","b":2n}'], [cyc, '{"a":"\\u0000x","self":"[cycle]"}'],
    [['\u00002n', 2n, '\u0000\u0000y'], '["\\u00002n",2n,"\\u0000\\u0000y"]'], [{ '\u00001n': 1n, 'k"\u0000\u0000': -3n }, '{"\\u00001n":1n,"k\\"\\u0000\\u0000":-3n}'],
    [['a"\u0000\u0000b', 'x\\', 0n], '["a\\"\\u0000\\u0000b","x\\\\",0n]'], [{ a: '\u0000x' }, '{"a":"\\u0000x"}']]) assert.equal(jsonText(v), want);
  assert.throws(() => U.apply({ nodes: [] }, { op: 'set', id: 'x', path: ['\u0000p', 2n] }), e => e.message === 'set: ["\\u0000p",2n] is not a path of keys');
  assert.deepEqual(U.validate({ nodes: [{ id: 'a' }], views: [{ id: 'v', nodeIds: ['a'], gap: ['\u0000wide', 3n] }] }).map(p => p.message), ['gap ["\\u0000wide",3n] is not a number above 0: ignored']);
});

// audit 30: a label (or any value) that is an object with no prototype, a host's table by language, has no toString for String() to
// call: validate() threw for an ER and a requirement model, and the ER, requirement and state writers threw
test('audit 30: an object with no prototype is read as a plain object: validate(), the writers, layout() and apply() never throw on it', async () => {
  const L = await import('../lib/umlimator-all.js');
  const np = (o = { en: 'Order' }) => Object.assign(Object.create(null), o);
  const writers = { 'mermaid-class': ['uml.class', 'uml.Class'], 'mermaid-er': ['er', 'er.Entity'], 'mermaid-flowchart': ['flowchart', 'flowchart.Process'], 'mermaid-mindmap': ['mindmap', 'mindmap.Topic'],
    'mermaid-requirement': ['sysml.requirement', 'sysml.Requirement'], 'mermaid-sequence': ['uml.sequence', 'uml.Lifeline'], 'mermaid-state': ['uml.state-machine', 'uml.State'] };
  for (const [file, [d, T]] of Object.entries(writers)) {
    const W = await import(`../src/readers/${file}.js`), write = Object.values(W).find(x => typeof x === 'function' && /^write/.test(x.name));
    const props = T === 'sysml.Requirement' ? np({ reqId: '1', text: 't' }) : np({ note: 'n' });
    const m = { schemaVersion: 2, root: 'v', nodes: [{ id: 'a', type: T, label: np(), props }, { id: 'b', type: T, label: 'B' }], edges: [], views: [{ id: 'v', diagram: d, nodeIds: ['a', 'b'] }] };
    assert.equal(typeof write(m), 'string', file);
    const said = L.validate(m);
    assert.ok(said.some(p => p.path === 'nodes[0].label' && p.message === 'label {"en":"Order"} is not text: drawn as "[object Object]"'), `${file}: ${JSON.stringify(said)}`);
    assert.ok(!said.some(p => /left out/.test(p.message)), `${file}: a table with no prototype is no value left out`);
    assert.equal(typeof L.describe(m, 'v'), 'string', file);
    assert.ok(L.layout(m, 'v').nodes.length >= 1, file);
    const a = L.apply(m, { op: 'set', id: 'b', path: 'label', value: 'B2' }); assert.deepEqual({ ...a.nodes[0].props }, { ...props }, `${file}: its props kept`);
  }
  // a map card's label, a model with no prototype at all, and an inherited toString that is no function
  const map = Object.assign(Object.create(null), { nodes: [{ id: 'a', label: np() }, { id: 'b', label: Object.create({ toString: 1 }) }], views: [np({ id: 'v', nodeIds: ['a', 'b'] })] });
  assert.deepEqual(L.validate(map).map(p => p.path), ['nodes[0].label', 'nodes[1].label']);
  assert.deepEqual(L.layout(map, 'v').nodes.map(n => String(n.label)), ['[object Object]', '[object Object]']);
  assert.ok(L.describe(map, 'v').includes('Cards: [object Object] (Script), [object Object] (Script).'), L.describe(map, 'v'));
});

// audit 31: jsonText() wrote NaN and Infinity as null ("change w1's time null is not a number"), and threw on a host's toJSON
// that throws (JSON.stringify ran it again in the fallback): every message names the value the host wrote, and never throws
test('audit 31: messages write NaN and Infinity as written, and a value whose toJSON throws as [unreadable]', async () => {
  const { jsonText } = await import('../src/core/model.js');
  assert.equal(jsonText(NaN), 'NaN'); assert.equal(jsonText(-Infinity), '-Infinity'); assert.equal(jsonText([NaN, 1n, null, 'NaN']), '[NaN,1n,null,"NaN"]');
  assert.equal(jsonText({ a: Infinity }), '{"a":Infinity}'); assert.equal(jsonText('\u0000NaN'), '"\\u0000NaN"'); // a text that reads as the mark stays a text
  assert.equal(jsonText({ a: null, b: 'null' }), '{"a":null,"b":"null"}'); assert.equal(jsonText(null), 'null');
  assert.equal(jsonText({ toJSON() { throw new Error('tj'); } }), '[unreadable]');
  const L = await import('../lib/umlimator-all.js');
  const tm = at => ({ schemaVersion: 2, root: 'charge', nodes: [{ id: 'w', type: 'uml.Lifeline', label: 'worker', props: { states: ['Idle', 'Wait'] } }], edges: [],
    views: [{ id: 'charge', diagram: 'uml.timing', title: 'One', nodeIds: ['w'], timeline: { unit: 'ms', changes: [{ id: 'w0', lifeline: 'w', at: 0, state: 'Idle' }, { id: 'w1', lifeline: 'w', at, state: 'Wait' }], constraints: [] } }] });
  for (const [at, word] of [[NaN, 'NaN'], [Infinity, 'Infinity'], [-Infinity, '-Infinity']]) {
    const said = L.validate(tm(at)).map(p => p.message).filter(s => /w1's time/.test(s));
    assert.deepEqual(said, [`change-time: change w1's time ${word} is not a number`], word); }
  assert.ok(L.validate({ schemaVersion: NaN, nodes: [], views: [{ id: 'v', nodeIds: [] }] }).some(p => p.message === 'schemaVersion NaN is not a version (1 or 2): read as a map (1)'));
});

// audit 31: a host's label (or type, parent, props) that is a Symbol, or whose toString or toJSON throws, made validate(), describe(),
// diff() and the Mermaid writers throw: such a value is left out and said, as one whose toString is no function is
test('audit 31: a Symbol, or a value whose toString or toJSON throws, is left out and said: nothing throws on it', async () => {
  const L = await import('../lib/umlimator-all.js');
  const HOST = { sym: () => Symbol('s'), throwStr: () => ({ toString() { throw new Error('ts'); } }), throwJSON: () => ({ toJSON() { throw new Error('tj'); } }),
    throwPrim: () => ({ [Symbol.toPrimitive]() { throw new Error('tp'); } }), classy: () => new (class { toString() { throw new Error('tc'); } })() };
  const writers = { 'mermaid-class': ['uml.class', 'uml.Class'], 'mermaid-er': ['er', 'er.Entity'], 'mermaid-flowchart': ['flowchart', 'flowchart.Process'], 'mermaid-mindmap': ['mindmap', 'mindmap.Topic'],
    'mermaid-requirement': ['sysml.requirement', 'sysml.Requirement'], 'mermaid-sequence': ['uml.sequence', 'uml.Lifeline'], 'mermaid-state': ['uml.state-machine', 'uml.State'] };
  for (const [hn, hv] of Object.entries(HOST)) {
    for (const [file, [d, T]] of Object.entries(writers)) {
      const W = await import(`../src/readers/${file}.js`), write = Object.values(W).find(x => typeof x === 'function' && /^write/.test(x.name));
      for (const field of ['label', 'type', 'parent', 'props']) {
        const m = { schemaVersion: 2, root: 'v', nodes: [{ id: 'a', type: T, label: 'A' }, { id: 'b', type: T, label: 'B' }], edges: [], views: [{ id: 'v', diagram: d, nodeIds: ['a', 'b'] }] };
        m.nodes[0][field] = field === 'props' ? { note: hv(), stereotypes: hv(), text: hv() } : hv();
        assert.equal(typeof write(m), 'string', `${hn} ${file} ${field}`);
        const said = L.validate(m); assert.ok(Array.isArray(said), `${hn} ${file} ${field}`);
        if (field === 'label') assert.ok(said.some(p => p.path === 'nodes[0].label' && /left out/.test(p.message)), `${hn} ${file}: ${JSON.stringify(said)}`);
        assert.equal(typeof L.describe(m, 'v'), 'string', `${hn} ${file} ${field}`);
        assert.ok(Array.isArray(L.diff(m, { ...m, nodes: [m.nodes[0], { id: 'b', type: T, label: 'B2' }] }).summary), `${hn} ${file} ${field}`);
      }
    }
    const map = { nodes: [{ id: 'a', label: hv() }, { id: 'b', label: 'B' }], edges: [{ id: 'e', from: 'a', to: 'b', label: hv() }], views: [{ id: 'v', nodeIds: ['a', 'b'], title: hv() }] };
    const said = L.validate(map);
    assert.deepEqual(said.filter(p => /left out/.test(p.message)).map(p => [p.path, p.message]), ['edges[0].label', 'nodes[0].label', 'views[0].title']
      .map(p => [p, 'a value no text is read from (a Symbol, or a toString, valueOf, toJSON or Symbol.toPrimitive that throws): left out']), hn);
    assert.ok(L.layout(map, 'v').nodes.some(n => n.id === 'a'), hn);
    assert.ok(L.describe(map, 'v').includes('Cards: a (Script), B (Script).'), hn);
    assert.deepEqual(L.diff(map, { ...map, nodes: [map.nodes[0], { id: 'b', label: 'B2' }] }).summary, ['renames B to B2'], hn);
  }
  // Object's, Array's and Date's own conversions are no host's: a Date, a list and a class's plain instance are read as before
  const fine = { nodes: [{ id: 'a', label: 'A', when: new Date(0) }, { id: 'b', label: 'B', source: ['x'] }], views: [{ id: 'v', nodeIds: ['a', 'b'] }] };
  assert.ok(!L.validate(fine).some(p => /left out/.test(p.message)), JSON.stringify(L.validate(fine)));
});

// audit 31: validate() warned of a card's label that is not text, but not of one in a view's nodeOverrides, a box's label or a view's
// title: each drawn and announced as "[object Object]" with nothing said
test('audit 31: a label that is not text in nodeOverrides, on a box, or a view title that is not text, is warned of', () => {
  const m = { root: 'v', nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], edges: [{ id: 'e', from: 'a', to: 'b' }],
    views: [{ id: 'v', title: { t: 'Shop' }, nodeIds: ['a', 'b'], nodeOverrides: { a: { label: { name: 'Orders' } }, b: { label: 7 } }, containers: [{ id: 'k', label: ['Shop', 'Back office'], nodeIds: ['b'] }] }] };
  assert.deepEqual(validate(m).map(p => [p.level, p.path, p.message]), [
    ['warning', 'views[0].title', 'title {"t":"Shop"} is not text: drawn as "[object Object]"'],
    ['warning', 'views[0].nodeOverrides.a.label', 'label {"name":"Orders"} is not text: drawn as "[object Object]"'],
    ['warning', 'views[0].containers[0].label', 'label ["Shop","Back office"] is not text: drawn as "Shop,Back office"']]);
  const typed = { schemaVersion: 2, nodes: [{ id: 'a', type: 'uml.Class', label: 'A' }], views: [{ id: 'v', diagram: 'uml.class', title: true, nodeIds: ['a'] }] };
  assert.deepEqual(validate(typed).filter(p => p.path === 'views[0].title').map(p => p.message), ['title true is not text: drawn as "true"']);
  const fine = structuredClone(m); fine.views[0].title = 'Shop'; fine.views[0].nodeOverrides.a.label = 'Orders'; fine.views[0].containers[0].label = 'Shop';
  assert.deepEqual(validate(fine), []);
});

// audit 39: a view's caption, description or note that is not text was drawn "[object Object]" in the About box, the PDF and a
// walkthrough's note line, and validate() said nothing
test('audit 39: a view caption, description or note that is not text is warned of; text or a number is not', () => {
  const m = { root: 'v', nodes: [{ id: 'a', label: 'A' }], views: [{ id: 'v', nodeIds: ['a'], caption: { x: 5 }, description: ['<img src=https://e.example/t.png>'], note: { href: 'https://e.example/t.png' } }] };
  assert.deepEqual(validate(m).map(p => [p.level, p.path, p.message]), [
    ['warning', 'views[0].caption', 'caption {"x":5} is not text: drawn as "[object Object]"'],
    ['warning', 'views[0].description', 'description ["<img src=https://e.example/t.png>"] is not text: drawn as "<img src=https://e.example/t.png>"'],
    ['warning', 'views[0].note', 'note {"href":"https://e.example/t.png"} is not text: drawn as "[object Object]"']]);
  const typed = { schemaVersion: 2, nodes: [{ id: 'a', type: 'uml.Class', label: 'A' }], views: [{ id: 'v', diagram: 'uml.class', caption: { x: 5 }, nodeIds: ['a'] }] };
  assert.deepEqual(validate(typed).filter(p => p.path === 'views[0].caption').map(p => p.message), ['caption {"x":5} is not text: drawn as "[object Object]"']);
  const fine = structuredClone(m); Object.assign(fine.views[0], { caption: 'Shop', description: 3, note: null });
  assert.deepEqual(validate(fine), []);
});

// audit 31: a typed view that lists no lines draws only its type's own kinds between its cards, so a model line of no notation is
// not drawn there; the warning said "drawn as a plain line" (an activity, a use case view). A view that lists it draws it plain
test('audit 31: a line of no notation is said not drawn in a typed view that lists no lines, and drawn plain where one lists it', async () => {
  const L = await import('../lib/umlimator-all.js');
  for (const [f, vid, a, b] of [['fulfil-activity', 'fulfil', 'take-order', 'check-stock'], ['shopping-use-cases', 'shopping', 'shopper', 'browse'], ['bookshop-components', 'components'], ['bookshop-data-flow', 'dfd-level-1']])
    for (const type of ['', 'flow']) for (const listed of [false, true]) {
      const m = read(`../examples/${f}.json`), v = m.views.find(x => x.id === vid), [p, q] = a ? [a, b] : v.nodeIds;
      m.edges.push({ id: 'zl', type, from: p, to: q, label: 'odd line' });
      if (listed) v.edges = [...m.edges.filter(e => v.nodeIds.includes(e.from) && v.nodeIds.includes(e.to)).map(e => e.id)]; else delete v.edges;
      const drawn = L.layout(m, vid).edges.some(e => e.id === 'zl' || (e.ids || []).includes('zl'));
      const said = L.validate(m).find(x => x.path === `edges[${m.edges.length - 1}].type`).message;
      assert.equal(drawn, listed, `${f} ${JSON.stringify(type)} ${listed}`);
      assert.equal(/: not drawn$/.test(said), !drawn, `${f} ${JSON.stringify(type)} listed ${listed}: ${said}`); }
  // a block definition diagram draws every model line between its blocks, listed or not
  const bd = { schemaVersion: 2, nodes: [{ id: 'a', type: 'sysml.Block', label: 'A' }, { id: 'b', type: 'sysml.Block', label: 'B' }], edges: [{ id: 'zl', type: '', from: 'a', to: 'b' }], views: [{ id: 'v', diagram: 'sysml.block-definition', nodeIds: ['a', 'b'] }] };
  assert.ok(L.layout(bd, 'v').edges.some(e => e.id === 'zl' || (e.ids || []).includes('zl')));
  assert.equal(L.validate(bd).find(x => x.path === 'edges[0].type').message, 'type "" is not <notation>.<Name> (uml.Dependency): drawn as a plain line');
});

// audit 32: unreadable() ran a host's toString (String(), the string hint) but never its valueOf, which + and == run first (the
// default hint): a value whose valueOf throws, its toString fine, threw out of the class writer's parameters and validate()'s parent
test('audit 32: a value whose valueOf throws (its toString fine) is left out and said: no writer, validate(), describe() or diff() throws on it', async () => {
  const L = await import('../lib/umlimator-all.js'), { writeMermaidClass } = await import('../src/readers/mermaid-class.js');
  const HOST = { valueOf: () => ({ toString() { return 'text'; }, valueOf() { throw new Error('valueOf ran'); } }),
    prim: () => ({ [Symbol.toPrimitive](hint) { if (hint === 'default') throw new Error('default ran'); return 'text'; } }) };
  const writers = { 'mermaid-class': ['uml.class', 'uml.Class'], 'mermaid-er': ['er', 'er.Entity'], 'mermaid-flowchart': ['flowchart', 'flowchart.Process'], 'mermaid-mindmap': ['mindmap', 'mindmap.Topic'],
    'mermaid-requirement': ['sysml.requirement', 'sysml.Requirement'], 'mermaid-sequence': ['uml.sequence', 'uml.Lifeline'], 'mermaid-state': ['uml.state-machine', 'uml.State'] };
  for (const [hn, hv] of Object.entries(HOST)) {
    for (const [file, [d, T]] of Object.entries(writers)) {
      const W = await import(`../src/readers/${file}.js`), write = Object.values(W).find(x => typeof x === 'function' && /^write/.test(x.name));
      for (const field of ['label', 'type', 'parent', 'props']) {
        const m = { schemaVersion: 2, root: 'v', nodes: [{ id: 'a', type: T, label: 'A' }, { id: 'b', type: T, label: 'B', parent: 'a' }], edges: [], views: [{ id: 'v', diagram: d, nodeIds: ['a', 'b'] }] };
        m.nodes[1][field] = field === 'props' ? { note: hv(), stereotypes: hv(), text: hv() } : hv();
        assert.equal(typeof write(m), 'string', `${hn} ${file} ${field}`);
        const said = L.validate(m); assert.ok(Array.isArray(said), `${hn} ${file} ${field}`);
        if (field !== 'props') assert.ok(said.some(p => p.path === `nodes[1].${field}` && /left out/.test(p.message)), `${hn} ${file} ${field}: ${JSON.stringify(said)}`);
        assert.equal(typeof L.describe(m, 'v'), 'string', `${hn} ${file} ${field}`);
        assert.ok(Array.isArray(L.diff(m, { ...m, nodes: [m.nodes[0], { id: 'b', type: T, label: 'B2' }] }).summary), `${hn} ${file} ${field}`);
      }
    }
    // an operation's parameter: its name or direction left out of the written text, and said
    for (const key of ['name', 'direction', 'valueType']) {
      const m = { schemaVersion: 2, root: 'v', nodes: [{ id: 'A', type: 'uml.Class', label: 'A', members: [{ id: 'A.op', type: 'uml.Operation', label: 'op', props: { parameters: [{ name: 'p', direction: 'in', valueType: 'int' }] } }] }],
        edges: [], views: [{ id: 'v', diagram: 'uml.class', nodeIds: ['A'] }] };
      m.nodes[0].members[0].props.parameters[0][key] = hv();
      const text = writeMermaidClass(m); assert.ok(/op\(/.test(text) && !text.includes('text'), `${hn} ${key}: ${text}`);
      assert.ok(L.validate(m).some(p => p.path === `nodes[0].members[0].props.parameters[0].${key}` && /left out/.test(p.message)), `${hn} ${key}`);
    }
    const map = { nodes: [{ id: 'a', label: hv() }, { id: 'b', label: 'B' }], edges: [{ id: 'e', from: 'a', to: 'b', label: hv() }], views: [{ id: 'v', nodeIds: ['a', 'b'], title: hv() }] };
    assert.deepEqual(L.validate(map).filter(p => /left out/.test(p.message)).map(p => p.path), ['edges[0].label', 'nodes[0].label', 'views[0].title'], hn);
    assert.deepEqual(L.diff(map, { ...map, nodes: [map.nodes[0], { id: 'b', label: 'B2' }] }).summary, ['renames B to B2'], hn);
  }
  // a Date, a Number object and a class's plain instance (their valueOf the host's own only in name) are read as before
  const fine = { nodes: [{ id: 'a', label: 'A', when: new Date(0), n: Object(5) }, { id: 'b', label: 'B', source: ['x'] }], views: [{ id: 'v', nodeIds: ['a', 'b'] }] };
  assert.ok(!L.validate(fine).some(p => /left out/.test(p.message)), JSON.stringify(L.validate(fine)));
});

// audit 32: typedProblems named a value it reports with a bare JSON.stringify, which throws on a host's BigInt: validate() threw on
// one in a line's from or to, an element's parent, a view's nodeIds or its diagram, where any other value that is no id is reported
test('audit 32: a BigInt in a line\'s ends, a parent, a view\'s nodeIds or diagram is reported by validate(), which never throws on it', async () => {
  const L = await import('../lib/umlimator-all.js');
  const base = () => ({ schemaVersion: 2, root: 'v', nodes: [{ id: 'a', type: 'flowchart.Process', label: 'A' }, { id: 'b', type: 'flowchart.Process', label: 'B' }],
    edges: [{ id: 'e', type: 'flowchart.Flow', from: 'a', to: 'b' }], views: [{ id: 'v', diagram: 'flowchart', nodeIds: ['a', 'b'] }] });
  for (const [path, set, message] of [['views[0].diagram', m => { m.views[0].diagram = 3n; }, 'diagram 3n is not <notation> or <notation>.<kind> (uml.class)'],
    ['views[0].nodeIds[1]', m => { m.views[0].nodeIds[1] = 3n; }, '3n is not a node'], ['edges[0].from', m => { m.edges[0].from = 3n; }, '3n is not an element or a box'],
    ['edges[0].to', m => { m.edges[0].to = 3n; }, '3n is not an element or a box'], ['nodes[1].parent', m => { m.nodes[1].parent = 3n; }, 'parent 3n is not an element'],
    ['edges[0].props.ends.to.part', m => { m.edges[0].props = { ends: { to: { part: 3n } } }; }, 'part 3n is not an element']]) {
    const m = base(); set(m); let said; assert.doesNotThrow(() => { said = L.validate(m); }, path);
    assert.deepEqual(said.filter(p => p.path === path).map(p => p.message), [message], `${path}: ${JSON.stringify(said)}`);
  }
  // every typed example: a BigInt at each end of its first typed line and as its first element's parent
  for (const f of modelFiles()) {
    const m = read(f); if (m.schemaVersion !== 2) continue;
    const e = (m.edges || []).find(x => x && x.type != null), n = (m.nodes || [])[0];
    if (e) { e.from = 1n; e.to = 2n; } if (n) n.parent = 4n;
    let said; assert.doesNotThrow(() => { said = L.validate(m); }, f);
    if (e) assert.ok(said.some(p => p.message === '1n is not an element or a box') && said.some(p => p.message === '2n is not an element or a box'), f);
    if (n) assert.ok(said.some(p => p.path === 'nodes[0].parent' && p.message === 'parent 4n is not an element'), f);
  }
});

// audit 32: a view titled 0 (a number: validate() takes it, drawn as written) was named by its id wherever `v.title || v.id` named it
test('audit 32: a view titled 0 is named 0 by describe() and diff(), on a map and in every typed view, never by its id', async () => {
  const L = await import('../lib/umlimator-all.js');
  const m = () => ({ nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], edges: [{ from: 'a', to: 'b' }], views: [{ id: 'overview', title: 0, nodeIds: ['a', 'b'] }] });
  assert.deepEqual(L.validate(m()), []);
  assert.equal(L.describe(m(), 'overview').split('\n')[0], '0: 2 cards and 1 line.');
  const out = m(); out.views[0].nodeIds = ['a'];
  assert.deepEqual(L.diff(m(), out).summary, ['takes B out of the view 0']);
  const re = m(); re.views[0].title = 'Zero';
  assert.deepEqual(L.diff(m(), re).summary, ['retitles the view 0 to Zero']);
  assert.deepEqual(L.diff(re, m()).summary, ['retitles the view Zero to 0']);
  const more = m(); more.views.push({ id: 'second', title: 0, nodeIds: ['a'] });
  assert.deepEqual(L.diff(m(), more).summary, ['adds the view 0']); assert.deepEqual(L.diff(more, m()).summary, ['removes the view 0']);
  // title "" (no title) is still named by its id, and a title "0" as written
  const blank = m(); blank.views[0].title = ''; assert.equal(L.describe(blank, 'overview').split('\n')[0], 'overview: 2 cards and 1 line.');
  // every typed view of every example: its describe() opens with its title, 0 too
  for (const f of modelFiles()) {
    const x = read(f); if (x.schemaVersion !== 2) continue;
    for (const v of x.views.filter(v => v.diagram != null && v.diagram !== 'map')) {
      const y = structuredClone(x); y.views.find(w => w.id === v.id).title = 0;
      const first = L.describe(y, v.id).split('\n')[0];
      assert.ok(first.startsWith('0: '), `${f} ${v.id}: ${first}`);
    }
  }
});

// audit 33: audit 32 left out a value whose valueOf or Symbol.toPrimitive throws, but validate() still named only a toString or a
// toJSON as the cause
test('audit 33: a value left out for a throwing valueOf or Symbol.toPrimitive is said with that cause', async () => {
  const L = await import('../lib/umlimator-all.js');
  for (const [hn, hv] of [['valueOf', () => ({ toString() { return 'ok'; }, valueOf() { throw new Error('v'); } })],
    ['toPrimitive', () => ({ [Symbol.toPrimitive]() { throw new Error('p'); } })], ['toString', () => ({ toString() { throw new Error('s'); } })],
    ['toJSON', () => ({ toJSON() { throw new Error('j'); } })], ['Symbol', () => Symbol('s')]]) {
    const said = L.validate({ nodes: [{ id: 'a', label: hv() }], views: [{ id: 'v', nodeIds: ['a'] }] }).find(p => p.path === 'nodes[0].label');
    assert.equal(said && said.message, 'a value no text is read from (a Symbol, or a toString, valueOf, toJSON or Symbol.toPrimitive that throws): left out', hn);
  }
});

// audit 33: a card labelled false is drawn "false" (validate() says so), but its tooltip and its lines' titles and names said its id
test('audit 33: a card labelled false is named "false" in its tooltip and in its lines\' titles and accessible names', async () => {
  const { layout } = await import('../lib/umlimator.js'), { svgOf } = await import('../src/draw/svg.js');
  for (const [lab, word] of [[false, 'false'], [true, 'true'], [0, '0']]) {
    const m = { nodes: [{ id: 'a', label: lab, kind: 'script' }, { id: 'b', label: 'B' }, { id: 'c', label: 'C' }], edges: [{ from: 'a', to: 'b' }, { from: 'c', to: 'a' }], views: [{ id: 'v', title: 'V', nodeIds: ['a', 'b', 'c'] }] };
    const s = svgOf(layout(m, 'v')), titles = s.match(/<title>[^<]*<\/title>/g) || [], arias = s.match(/aria-label="[^"]*"/g) || [];
    assert.ok(titles.some(t => t.startsWith(`<title>${word} · `)), `${word}: ${titles}`);
    assert.ok(!titles.some(t => /<title>a · |\ba →|→ a\b/.test(t)) && !arias.some(t => /\bfrom a to\b|\bto a\b|"a \(/.test(t)), `${word}: ${titles} ${arias}`);
    assert.ok(arias.some(t => t.includes(`from ${word} to B`)) && arias.some(t => t.includes(`from C to ${word}`)), `${word}: ${arias}`);
  }
});

// audit 33: a rule titled 0 (validate() takes a number) was named by its id in rules()' message and in the mark on a line that breaks it
test('audit 33: a rule titled 0 is named "0" in rules() and on the lines that break it', async () => {
  const { rules, validate } = await import('../lib/umlimator.js'), { mapContext } = await import('../src/map/context.js');
  const m = { nodes: [{ id: 'a', label: 'A', kind: 'web' }, { id: 'b', label: 'B', kind: 'db' }], edges: [{ id: 'ab', from: 'a', to: 'b' }],
    views: [{ id: 'v', nodeIds: ['a', 'b'] }], rules: [{ id: 'r1', title: 0, from: { kind: 'frontend' }, to: { kind: 'database' } }, { id: 'r2', title: '', from: { kind: 'frontend' }, to: { kind: 'database' } }] };
  assert.deepEqual(validate(m), []);
  assert.deepEqual(rules(m).map(b => b.message), ['view v: edge A→B breaks rule "0"', 'view v: edge A→B breaks rule "r2"']);
  assert.deepEqual({ ...mapContext(m).brokenIn('v') }, { ab: ['0', 'r2'] });
  // hostile titles: one no text is read from is named by its id; markup stays text
  for (const [t, said] of [[{ toString: 1 }, 'r1'], [Symbol('s'), 'r1'], [{ toString() { return 'x'; }, valueOf() { throw new Error('v'); } }, 'r1'], ['<img src=x onerror=alert(1)>', '<img src=x onerror=alert(1)>']]) {
    const h = { ...m, rules: [{ ...m.rules[0], title: t }] };
    assert.deepEqual(rules(h).map(b => b.message), [`view v: edge A→B breaks rule "${said}"`]);
    assert.deepEqual({ ...mapContext(h).brokenIn('v') }, { ab: [said] });
  }
});

// audit 34: the picture's accessible name was "Diagram" for a view titled 0, "" or none, where the breadcrumb, the page's
// title and describe() name it "0" or by its id
test('audit 34: the drawn SVG is named by the view\'s title, 0 too, else by its id', () => {
  for (const [t, said] of [[0, '0'], ['', 'orders'], [undefined, 'orders'], ['Orders', 'Orders'], ['<b>"x"</b>', '&lt;b&gt;&quot;x&quot;&lt;/b&gt;']]) {
    const m = { nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], edges: [{ from: 'a', to: 'b' }], views: [{ id: 'orders', ...(t === undefined ? {} : { title: t }), nodeIds: ['a', 'b'] }] };
    const s = mapContext(m).buildView('orders').markup;
    assert.equal(/^<svg [^>]*aria-label="([^"]*)"/.exec(s)[1], said, String(t));
  }
});

// audit 34: diff() named a rule, a story and a lens titled 0 by its id, where rules() and the page name it "0"
test('audit 34: diff() names a rule, a story and a lens titled 0 as "0", one titled "" by its id', async () => {
  const { diff } = await import('../lib/umlimator.js');
  for (const [t, r, s, l] of [[0, '0', '0', '0'], ['', 'r1', 'tour', 'len'], [undefined, 'r1', 'tour', 'len'], ['Named', 'Named', 'Named', 'Named']]) {
    const T = t === undefined ? {} : { title: t };
    const base = { nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], edges: [{ id: 'e', from: 'a', to: 'b' }], views: [{ id: 'v', title: 'V', nodeIds: ['a', 'b'] }],
      stories: [{ id: 'tour', ...T, steps: [{ view: 'v', caption: 'one' }] }], lenses: [{ id: 'len', ...T, pick: { id: 'a' } }], rules: [{ id: 'r1', ...T, from: { id: 'a' }, to: { id: 'b' } }] };
    const after = structuredClone(base); after.stories[0].steps[0].caption = 'two'; after.lenses[0].pick = { id: 'b' }; after.rules[0].to = { id: 'a' };
    assert.deepEqual(diff(base, after).summary, [`changes the rule ${r}`, `changes the story ${s}`, `changes the lens ${l}`], String(t));
  }
});

// audit 34: a map, story, lens, rule or lane title that is not text was drawn "[object Object]" (the brand, the page's title,
// the menus, a rule's mark) and validate() said nothing, as it says for a view's title since audit 31
test('audit 34: validate() says a map, story, lens, rule or lane title that is not text', () => {
  const m = { title: { en: 'Shop' }, nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], edges: [{ id: 'e', from: 'a', to: 'b' }],
    views: [{ id: 'v', title: 'V', nodeIds: ['a', 'b'], lanes: [{ title: ['x'], nodeIds: ['a'] }, { label: true, nodeIds: ['b'] }, { title: 3, nodeIds: [] }] }],
    stories: [{ id: 's', title: { en: 'Tour' }, steps: [{ view: 'v' }] }], lenses: [{ id: 'l', title: { toString() { return '<i>x</i>'; } }, pick: { id: 'a' } }],
    rules: [{ id: 'r', title: { en: 'No calls' }, from: { id: 'a' }, to: { id: 'b' } }] };
  const got = validate(m).filter(p => /title|label/.test(p.path)).map(p => `${p.level} ${p.path}: ${p.message}`).sort();
  assert.deepEqual(got, [
    'warning lenses[0].title: title {} is not text: drawn as "<i>x</i>"', 'warning rules[0].title: title {"en":"No calls"} is not text: drawn as "[object Object]"',
    'warning stories[0].title: title {"en":"Tour"} is not text: drawn as "[object Object]"', 'warning title: title {"en":"Shop"} is not text: drawn as "[object Object]"',
    'warning views[0].lanes[0].title: title ["x"] is not text: drawn as "x"', 'warning views[0].lanes[1].label: label true is not text: drawn as "true"']);
  // text and numbers say nothing, nor do the examples
  assert.deepEqual(validate({ ...m, title: 0, views: [{ id: 'v', title: 'V', nodeIds: ['a', 'b'], lanes: [{ title: 'L', nodeIds: ['a'] }] }], stories: [{ id: 's', title: 5, steps: [{ view: 'v' }] }], lenses: [{ id: 'l', title: 'x', pick: { id: 'a' } }], rules: [{ id: 'r', from: { id: 'a' }, to: { id: 'b' } }] }), []);
});

// audit 35: members nested about 2,500 deep overflowed the stack in validate(), apply(), references(), layout(), describe()
// and diff() (canon's JSON.stringify from 2,000): each walk of members is on a stack of its own now, and canon() writes a value
// deeper than JSON.stringify takes with canonDeep, the same text (checked on every example and on hostile values)
test('audit 35: members nested 4,000 deep are read by every core entry point', async () => {
  const U = await import('../lib/umlimator-all.js'), D = 4000;
  for (const diagram of ['uml.class', 'uml.composite-structure', 'uml.state-machine']) {
    const A = { id: 'A', type: 'uml.Class', label: 'A' }; let o = A;
    for (let i = 0; i < D; i++) { const y = { id: 'm' + i, type: 'uml.Property', label: 'p' + i }; o.members = [y]; o = y; }
    o.members = [{ id: 'bad', type: 'uml.Property', label: { en: 'x' } }, { id: 'A', type: 'uml.Property' }]; // said at the bottom: a label not text, an id used twice
    const m = { schemaVersion: 2, nodes: [A, { id: 'B', type: 'uml.Class', label: 'B' }], edges: [{ id: 'e', type: 'uml.Dependency', from: 'B', to: 'm' + (D - 1) }],
      views: [{ id: 'v', diagram, subject: 'A', nodeIds: ['A', 'B'], layout: { ['m' + (D - 2)]: [1, 1] } }] };
    const deep = `nodes[0]${'.members[0]'.repeat(D)}`, ps = U.validate(m).map(p => `${p.level} ${p.path}`);
    assert.ok(ps.includes(`warning ${deep}.members[0].label`) && ps.includes(`error ${deep}.members[1].id`), diagram);
    o.members.pop(); // the id used twice out: what follows reads one id space
    U.check(m, 'v'); U.layout(m, 'v'); assert.equal(typeof U.describe(m, 'v'), 'string', diagram);
    assert.deepEqual(U.references(m, 'm' + (D - 1)).map(r => r.path), [['edges', 0, 'to']]);
    assert.deepEqual(U.references(m, 'bad'), []);
    const set = U.apply(m, { op: 'set', id: 'm' + (D - 1), path: 'label', value: 'z' });
    assert.deepEqual(U.diff(m, set).summary, [`renames p${D - 1} to z in p${D - 2}`], diagram); // as at any depth (audit 47: an edited member by its name)
    const gone = U.apply(m, { op: 'delete', id: 'm5' });
    assert.deepEqual([gone.nodes[0].members[0].members[0].members[0].members[0].members[0].members, gone.edges], [[], []]);
    assert.throws(() => U.apply(m, { op: 'move', id: 'm' + (D - 1), owner: 'm' + (D - 1) }), /would end up inside itself/);
    const N = { id: 'N', type: 'uml.Class' }; let q = N; for (let i = 0; i < D; i++) { const y = { id: 'n' + i, type: 'uml.Property' }; q.members = [y]; q = y; }
    assert.equal(U.apply(m, { op: 'add', element: N }).nodes.length, 3);
    q.members = [{ id: 'm3', type: 'uml.Property' }]; assert.throws(() => U.apply(m, { op: 'add', element: N }), /^Error: add: id "m3" is used already$/);
  }
});

test('audit 35: canonDeep writes what canon writes, on every example and hostile values', async () => {
  const { canon, canonDeep } = await import('../src/core/model.js');
  const files = ['../examples/', './', './fixtures/', '../docs/diagrams/examples/'].flatMap(d => readdirSync(new URL(d, import.meta.url)).filter(f => f.endsWith('.json')).map(f => d + f));
  let n = 0; for (const f of files) { let m; try { m = JSON.parse(readFileSync(new URL(f, import.meta.url))); } catch { continue; } assert.equal(canonDeep(m), canon(m), f); n++; }
  assert.ok(n > 80, String(n));
  const cyc = { a: 1 }; cyc.self = cyc; cyc.list = [cyc, { up: cyc }]; const arr = [1]; arr.push(arr);
  for (const h of [undefined, null, 0, -0, NaN, Infinity, -Infinity, 1e21, 2n, '\u0000x', 'x\u0000', '\ud800', true, Symbol('s'), () => 1, [undefined, () => 1, Symbol('q'), , 3],
    { b: 1, a: 2, 10: 'ten', 9: 'nine' }, new Date(0), new Map([[1, 2]]), Object(5), Object(2n), { toJSON(k) { return 'k=' + k; } }, { x: { toJSON(k) { return [k, 1n]; } } },
    cyc, arr, [cyc, cyc], { u: undefined, f() {}, s: Symbol() }, Object.create(null, { a: { value: 1, enumerable: true } }), JSON.parse('{"__proto__": {"a": 1}}')])
    assert.equal(canonDeep(h), canon(h));
  const bad = { toJSON() { throw new TypeError('no'); } }; assert.throws(() => canonDeep(bad), TypeError); assert.throws(() => canon(bad), TypeError);
  // deeper than JSON.stringify takes: written, and a cycle at the bottom said
  let top = {}, o = top; for (let i = 0; i < 20000; i++) o = o.k = {}; o.back = top;
  assert.ok(canon(top) === '{"k":'.repeat(20000) + '{"back":"[cycle]"}' + '}'.repeat(20000));
});

// audit 40: a prop a typed view draws as text that is not text (a requirement's text, a constraint block's expression, a part's
// multiplicity, a task's documentation) was drawn and printed as "[object Object]" and validate() said nothing; it is said as a
// label that is not text is, a warning at its path, and a text or a number is not
test('audit 40: validate() says a prop drawn as text that is not text, as a label, and nothing of one that is', async () => {
  const L = await import('../lib/umlimator-all.js'), ex = f => JSON.parse(readFileSync(new URL('../examples/' + f, import.meta.url), 'utf8'));
  const said = m => L.validate(m).filter(p => / is not text: drawn as /.test(p.message)).map(p => [p.level, p.path, p.message]);
  const cases = [['ebike-requirements.json', m => m.nodes.find(n => n.type === 'sysml.Requirement'), 'text', { en: 'shall' }],
    ['ebike-requirements.json', m => m.nodes.find(n => n.type === 'sysml.Requirement'), 'reqId', ['EB', 1]],
    ['ebike-range.json', m => m.nodes.find(n => n.type === 'sysml.ConstraintBlock'), 'constraint', { expr: 'r = e / c' }],
    ['ebike-structure.json', m => m.nodes.find(n => n.type === 'sysml.Block' && (n.members || []).length).members[0], 'multiplicity', { lower: 1 }],
    ['bookshop-order-to-shipment.json', m => m.nodes.find(n => n.type === 'bpmn.Task'), 'documentation', { en: 'x' }],
    ['sales-classes.json', m => m.nodes.find(n => n.id === 'customer').members[0], 'valueType', { name: 'Text' }]];
  for (const [f, pick, key, value] of cases) {
    const m = ex(f); assert.deepEqual(said(m), [], `${f} as shipped`);
    const x = pick(m); x.props = { ...(x.props || {}), [key]: value };
    const got = said(m); assert.equal(got.length, 1, `${f} ${key}: ${JSON.stringify(got)}`);
    assert.equal(got[0][0], 'warning'); assert.match(got[0][1], new RegExp(`\\.props\\.${key}$`));
    assert.equal(got[0][2], `${key} ${JSON.stringify(value)} is not text: drawn as ${JSON.stringify(String(value))}`);
    x.props[key] = 7; assert.deepEqual(said(m), [], `${f} ${key}: a number is drawn as written`); }
});

// motion speed: the author's motion.speed, a number from 0.25 to 4, read by the canvas as the map's speed until a host or a
// reader chooses one; validate() says a motion that is not an object, and a speed outside that range or not a number
test('motion speed: validate() says a motion that is not an object and a speed that is not a number from 0.25 to 4', () => {
  const m = { nodes: [{ id: 'a', label: 'A' }], views: [{ id: 'v', title: 'V', nodeIds: ['a'] }] };
  const said = motion => validate({ ...m, motion }).map(p => `${p.level} ${p.path}: ${p.message}`);
  for (const ok of [undefined, null, {}, { speed: 0.25 }, { speed: 1 }, { speed: 1.5 }, { speed: 4 }, { speed: null }]) assert.deepEqual(said(ok), [], JSON.stringify(ok));
  assert.deepEqual(said({ speed: 2, other: true }), []); // other fields are the author's own
  for (const [bad, text] of [[0, '0'], [0.2, '0.2'], [4.5, '4.5'], [-1, '-1'], ['2', '"2"'], [NaN, 'NaN'], [Infinity, 'Infinity'], [true, 'true'], [[2], '[2]'], [{ valueOf: () => 2 }, '{}']])
    assert.deepEqual(said({ speed: bad }), [`warning motion.speed: speed ${text} is not a number from 0.25 to 4: ignored`], String(bad));
  for (const bad of [2, 'fast', [1], true]) assert.deepEqual(said(bad), ['warning motion: motion is an object, { speed }: ignored'], String(bad));
  // the integration fixture has no motion field: it moves at 1x as before (the showcase test checks examples/)
  assert.equal(JSON.parse(readFileSync(new URL('./fixtures/integration.json', import.meta.url))).motion, undefined);
});

// audit cf1: a model's entries left out of a list (unreadable()) are taken out once per list, and a problem's path in the copy
// is said as the model has it in one pass. Before: a splice per entry (quadratic: 40,000 of them 3.8 s) and back() of each
// prefix again for each [n] (2^depth: 24 brackets 2.4 s, 40 days). Timed by growth against a quarter, CPU, best of two
const cpuOf = f => { const c = process.cpuUsage(); f(); const u = process.cpuUsage(c); return (u.user + u.system) / 1000; };
const growth = (make, n, f) => { const q = Math.min(cpuOf(() => f(make(n / 4))), cpuOf(() => f(make(n / 4)))), ms = Math.min(cpuOf(() => f(make(n))), cpuOf(() => f(make(n)))); return [ms, q]; };
test('audit cf1: many entries left out of one list, and a problem path deep in lists, validate and lay out in near linear time (timed)', () => {
  const card = { id: 'a', label: 'A' }, view = { id: 'v', nodeIds: ['a'] };
  const front = n => ({ nodes: [card], views: [view], notes: [...Array(n).fill(0).map(() => ({ toString: 1 })), ...Array(n).fill(0)] });
  const every = n => ({ nodes: [card], views: [view], notes: Array.from({ length: 2 * n }, (_, i) => i % 2 ? 0 : { toString: 1 }) });
  const cards = n => ({ nodes: [...Array(n).fill(0).map(() => ({ toString: 1 })), card], views: [view] });
  for (const [name, make, f] of [['in front', front, validate], ['every other', every, validate], ['cards', cards, m => layout(m, 'v')]]) {
    const [ms, q] = growth(make, 40000, f); // a splice each was over 20x a quarter
    assert.ok(ms < 400 || ms / Math.max(q, 1) < 10, `${name}: ${Math.round(ms)} ms, a quarter ${Math.round(q)} ms`); }
  // nested lists 4 and 26 deep, a card left out (the copy's paths go back through the model's), or an entry left out after each list
  const plain = d => { let x = 'x\u0001'; for (let i = 0; i < d; i++) x = [x]; return { nodes: [card, { toString: 1 }], views: [view], notes: x }; };
  const cutEach = d => { let x = 'x\u0001'; for (let i = 0; i < d; i++) x = ['y', x, { toString: 1 }]; return { nodes: [card], views: [view], notes: x }; };
  for (const [name, make, step] of [['plain', plain, '[0]'], ['cut each', cutEach, '[1]']]) {
    const [ms, q] = growth(make, 26, validate); // 2^26 was minutes
    assert.ok(ms < 400 || ms / Math.max(q, 1) < 10, `${name}: ${Math.round(ms)} ms, a quarter ${Math.round(q)} ms`);
    const said = validate(make(200)).at(-1); assert.equal(said.level, 'warning'); assert.equal(said.path, 'notes' + step.repeat(200)); }
});

test('audit cf1: an entry left out of a list keeps every path as the model has it; a key a host put on a list is left out alone', () => {
  const card = { id: 'a', label: 'A' }, view = { id: 'v', nodeIds: ['a'] }, paths = m => validate(m).map(p => `${p.level} ${p.path}`);
  assert.deepEqual(paths({ nodes: [card], views: [view], notes: [[{ toString: 1 }, 'y', ['x\u0001']], ['z', 'x\u0001', { toString: 1 }], { toString: 1 }] }),
    ['error notes[0][0]', 'error notes[1][2]', 'error notes[2]', 'warning notes[1][1]', 'warning notes[0][2][0]']);
  // a list's own key whose value is left out: before, splice(NaN) took the list's first entry out with it, and card "a" was lost
  const nodes = [card, { toString: 1 }, { id: 'b', label: 'B' }]; nodes.extra = { toString: 1 };
  const m = { nodes, views: [{ id: 'v', nodeIds: ['a', 'b'] }] };
  assert.deepEqual(paths(m), ['error nodes[1]', 'error nodes[extra]']);
  assert.deepEqual(layout(m, 'v').nodes.map(n => n.id).sort(), ['a', 'b']);
  // a hole in a host's list stays a hole
  const holes = [card, { toString: 1 }]; holes[4] = { id: 'b', label: 'B' };
  assert.deepEqual(layout({ nodes: holes, views: [{ id: 'v', nodeIds: ['a', 'b'] }] }, 'v').nodes.map(n => n.id).sort(), ['a', 'b']);
});

test('author and icon names matching Object.prototype keys never resolve prototype functions', async () => {
  const { svgOf } = await import('../src/draw/svg.js');
  const m = {
    nodes: [
      { id: 'a', label: 'CardA', author: 'constructor', icon: 'constructor' },
      { id: 'b', label: 'CardB', author: 'toString', icon: 'toString' },
      { id: 'c', label: 'CardC', author: 'hasOwnProperty' },
      JSON.parse('{"id":"d","label":"CardD","author":"__proto__"}'),
    ],
    edges: [],
    views: [{ id: 'v', nodeIds: ['a', 'b', 'c', 'd'] }],
  };
  assert.deepEqual(validate(m), []);
  const g = layout(m, 'v');
  const svg = svgOf(g, { id: 'test' });
  assert.doesNotMatch(svg, /by Object \(@constructor\)|by toString \(@toString\)|by hasOwnProperty \(@hasOwnProperty\)/);
  assert.ok(svg.includes('<title>@constructor</title>'), svg);
  assert.ok(svg.includes('<title>@toString</title>'), svg);
  assert.equal(g.byId.a.tag.name, '');
  assert.equal(g.byId.b.tag.name, '');

  const ctx = mapContext(m);
  assert.equal(Object.getPrototypeOf(ctx.D.authors), null);
  assert.equal(Object.getPrototypeOf(ctx.D.icons), null);
  assert.equal(ctx.D.authors.constructor, undefined);
  assert.equal(ctx.D.icons.constructor, undefined);
  const k = ctx.viewKey('v');
  assert.ok(!k.includes('"name"'), k);
  assert.equal(ctx.buildView('v').markup.includes('by Object'), false);

  const own = {
    ...structuredClone(m),
    authors: { constructor: { name: 'Ada' } },
  };
  const gOwn = layout(own, 'v');
  assert.equal(gOwn.byId.a.tag.name, 'Ada');
  assert.match(svgOf(gOwn, { id: 'test' }), /by Ada \(@constructor\)/);
});

test('validate() and typedProblems() report true views[i] indices after non-object entries in views', () => {
  const mapBad = {
    nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }],
    edges: [],
    views: [
      null,
      'not-an-object',
      {
        id: '',
        title: { bad: 1 },
        caption: { bad: 1 },
        lanes: [{ label: { bad: 1 }, nodeIds: ['missing'] }],
        nodeIds: ['missingCard'],
        nodes: [{ id: 'own', label: 'Own', w: -5 }],
        layout: { x: 'bad' },
        gap: -1,
      },
    ],
  };
  const mapPaths = validate(mapBad).map(p => `${p.level} ${p.path}`);
  assert.ok(mapPaths.includes('error views[0]'), mapPaths.join(', '));
  assert.ok(mapPaths.includes('error views[1]'), mapPaths.join(', '));
  for (const p of mapPaths) {
    assert.ok(!p.includes('views[0].') && !p.includes('views[1].'), `shifted path in ${p}`);
  }
  for (const want of ['error views[2].id', 'warning views[2].title', 'warning views[2].caption', 'warning views[2].lanes[0].label', 'error views[2].nodeIds[0]', 'warning views[2].layout.x', 'warning views[2].gap']) {
    assert.ok(mapPaths.includes(want), `missing ${want} in ${mapPaths.join(', ')}`);
  }

  const typedBad = {
    schemaVersion: 2,
    nodes: [
      { id: 'c', type: 'uml.Class', label: 'C', parent: 'v1own' },
    ],
    edges: [],
    views: [
      null,
      {
        id: 'v1',
        diagram: 'bad.type',
        nodeIds: ['c', 'nope'],
        nodes: [{ id: 'v1own', type: 'uml.Package', label: 'V1Pkg' }],
        edges: [{ id: 'e1', type: 'uml.Association', from: 'c', to: 'nope' }],
        layout: { missing: [0, 0] },
      },
      {
        id: 'v2',
        diagram: 'uml.class',
        nodeIds: ['c'],
        edges: [{ id: 'e2', type: 'uml.Association', from: 'c', to: 'c', parent: 'v1own' }],
      },
    ],
  };
  const typedAll = validateAll(typedBad);
  const paths = typedAll.map(p => `${p.level} ${p.path}`);
  assert.ok(paths.includes('error views[0]'), paths.join(', '));
  for (const p of paths) assert.ok(!p.includes('views[0].'), `shifted typed path: ${p}`);
  assert.ok(paths.includes('warning views[1].diagram'), paths.join(', '));
  assert.ok(paths.includes('error views[1].nodeIds[1]'), paths.join(', '));
  assert.ok(paths.includes('warning views[1].layout.missing'), paths.join(', '));
  assert.ok(typedAll.some(p => p.path === 'nodes[0].parent' && /view "v1"/.test(p.message)), JSON.stringify(typedAll));
  assert.ok(typedAll.some(p => p.path === 'views[2].edges[0].parent' && /view "v1"/.test(p.message)), JSON.stringify(typedAll));
});

test('audit 85 [21]: unreadable(), textOf(), validate(), and Mermaid writers handle throwing Symbol.toStringTag, Proxy, and hostile arrays without throwing', async () => {
  const { unreadable, textOf } = await import('../src/core/model.js');
  const tagBomb = { get [Symbol.toStringTag]() { throw new Error('boom-tag'); } };
  class TagClass { get [Symbol.toStringTag]() { throw new Error('boom-class-tag'); } }
  const protoTagBomb = new TagClass();
  const throwProxy = new Proxy({}, {
    get(t, k) {
      if (k === Symbol.toStringTag) throw new Error('boom-proxy');
      return Reflect.get(t, k);
    },
  });
  const arrJoinBomb = [1, 2];
  Object.defineProperty(arrJoinBomb, 'join', { get() { throw new Error('boom-join'); } });
  const arrTagBomb = [1, 2];
  Object.defineProperty(arrTagBomb, 'join', { value: undefined });
  Object.defineProperty(arrTagBomb, Symbol.toStringTag, { get() { throw new Error('boom-arr-tag'); } });
  const nullProtoTagBomb = Object.create(null);
  Object.defineProperty(nullProtoTagBomb, Symbol.toStringTag, { get() { throw new Error('boom-null-tag'); } });

  const bombs = [
    ['tagBomb', tagBomb, 'undefined', '(unreadable)'],
    ['protoTagBomb', protoTagBomb, 'undefined', '(unreadable)'],
    ['throwProxy', throwProxy, 'undefined', '(unreadable)'],
    ['arrJoinBomb', arrJoinBomb, 'undefined', '[object Array]'],
    ['arrTagBomb', arrTagBomb, 'undefined', '(unreadable)'],
    ['nullProtoTagBomb', nullProtoTagBomb, '[object Object]', '(unreadable)'],
  ];

  const writers = [
    ['mermaid-class', 'uml.class', 'uml.Class', /class A/],
    ['mermaid-sequence', 'uml.sequence', 'uml.Lifeline', /^sequenceDiagram$/m],
    ['mermaid-state', 'uml.state-machine', 'uml.State', /stateDiagram-v2/],
    ['mermaid-er', 'er', 'er.Entity', /erDiagram/],
    ['mermaid-requirement', 'sysml.requirement', 'sysml.Requirement', /requirementDiagram/],
    ['mermaid-flowchart', 'flowchart', 'flow.Process', /flowchart/],
    ['mermaid-mindmap', 'mindmap', 'mindmap.Topic', /mindmap/],
  ];

  for (const [bname, mkBomb, wantText, wantView] of bombs.map(([n, v, t, w]) => [n, () => v, t, w])) {
    assert.equal(textOf(mkBomb()), wantText, bname);
    const cleaned = unreadable({ nodes: [{ id: 'a', label: mkBomb() }], views: [{ id: 'v', nodeIds: ['a'] }] });
    assert.deepEqual(cleaned.paths, ['nodes[0].label'], bname);
    assert.equal(Object.hasOwn(cleaned.model.nodes[0], 'label'), false, bname);

    for (const [file, diagram, nodeType, want] of writers) {
      const mod = await import(`../src/readers/${file}.js`);
      const write = Object.values(mod).find(fn => typeof fn === 'function' && /^write/.test(fn.name));
      const extra = nodeType === 'sysml.Requirement' ? { props: { reqId: 'R1', text: 'need', stereotypes: [mkBomb()] } }
        : nodeType === 'mindmap.Topic' ? { ext: { mermaid: { shape: mkBomb() } } }
          : nodeType === 'uml.Class' ? { props: { stereotypes: [mkBomb()] } } : {};
      const m = {
        schemaVersion: 2,
        nodes: [{ id: 'A', type: nodeType, label: mkBomb(), ...extra }],
        edges: [],
        views: [{ id: 'v', diagram, nodeIds: ['A'], ...(diagram === 'mindmap' ? { present: { A: { side: mkBomb() } } } : {}) }],
      };
      let problems;
      assert.doesNotThrow(() => { problems = validateAll(m); }, `${bname} ${file} validateAll`);
      assert.ok(problems.some(p => p.path === 'nodes[0].label' && /left out/.test(p.message)), `${bname} ${file}: ${JSON.stringify(problems)}`);
      let out;
      assert.doesNotThrow(() => { out = write(m); }, `${bname} ${file} write`);
      assert.match(out, want, `${bname} ${file} preserved diagram:\n${out}`);
      assert.doesNotMatch(out, /%% not written: the model/, `${bname} ${file} must not discard diagram:\n${out}`);

      let badViewOut;
      assert.doesNotThrow(() => { badViewOut = write(m, mkBomb()); }, `${bname} ${file} bad viewId`);
      assert.equal(badViewOut, `%% not written: view ${wantView}, which the model does not have\n`, `${bname} ${file} viewId`);
    }
  }
});

test('audit 86 [15]: unreadable(), nameTable(), validate(), and all Mermaid writers survive root Proxy, prototype getters, non-enumerable getters, and stealth Proxy nodes/views', async () => {
  const { unreadable, textOf, nameTable } = await import('../src/core/model.js');
  const proxyBomb = new Proxy({}, { get() { throw new Error('proxy boom'); } });
  const selectiveRoot = new Proxy({}, { get(t, k) { if (k === 'views') throw new Error('views proxy boom'); return t[k]; } });
  const { proxy: revokedProxy, revoke } = Proxy.revocable({ nodes: [] }, {});
  revoke();
  class BadNode { get id() { throw new Error('node id boom'); } }
  class BadView { constructor(d) { this._d = d; } get diagram() { return this._d; } get id() { throw new Error('view id boom'); } }
  const idProxy = new Proxy({}, { get(t, k) { if (k === 'id') throw new Error('id proxy boom'); return t[k]; } });
  const nonEnumGetter = Object.defineProperty({}, 'id', { get() { throw new Error('non-enum id boom'); } });
  const rootTagBomb = { get [Symbol.toStringTag]() { throw new Error('root tag boom'); }, nodes: [{ id: 'a', label: 'A' }], views: [{ id: 'v', nodeIds: ['a'] }] };
  const nullProtoTag = Object.create(null);
  Object.defineProperty(nullProtoTag, Symbol.toStringTag, { get() { throw new Error('null tag boom'); } });

  assert.equal(textOf(proxyBomb), 'undefined');
  assert.equal(textOf(nullProtoTag), '[object Object]');
  assert.equal(nameTable(proxyBomb).size, 0);
  assert.equal(nameTable(revokedProxy).size, 0);

  for (const [label, m] of [
    ['proxyBomb root', proxyBomb],
    ['selectiveRoot views', selectiveRoot],
    ['revokedProxy root', revokedProxy],
    ['rootTagBomb', rootTagBomb],
    ['BadNode', { schemaVersion: 2, nodes: [new BadNode()], edges: [], views: [{ id: 'v', diagram: 'uml.class', nodeIds: [] }] }],
    ['BadView', { schemaVersion: 2, nodes: [], edges: [], views: [new BadView('uml.class')] }],
    ['idProxy', { schemaVersion: 2, nodes: [idProxy], edges: [], views: [{ id: 'v', diagram: 'uml.class', nodeIds: [] }] }],
    ['nonEnumGetter', { schemaVersion: 2, nodes: [nonEnumGetter], edges: [], views: [{ id: 'v', diagram: 'uml.class', nodeIds: [] }] }],
  ]) {
    assert.doesNotThrow(() => unreadable(m), `${label} unreadable`);
    let ps;
    assert.doesNotThrow(() => { ps = validateAll(m); }, `${label} validateAll`);
    assert.ok(Array.isArray(ps) && ps.some(p => p.level === 'error'), `${label} reports error`);
  }
  assert.equal(validateAll(rootTagBomb).some(p => p.path === ''), true);

  const writers = [
    ['mermaid-class', 'uml.class', 'uml.Class', /class OK/],
    ['mermaid-sequence', 'uml.sequence', 'uml.Lifeline', /participant OK/],
    ['mermaid-state', 'uml.state-machine', 'uml.State', /\bOK\b/],
    ['mermaid-er', 'er', 'er.Entity', /\bOK\b/],
    ['mermaid-flowchart', 'flowchart', 'flow.Process', /\bOK\b/],
    ['mermaid-requirement', 'sysml.requirement', 'sysml.Requirement', /requirement OK/],
    ['mermaid-mindmap', 'mindmap', 'mindmap.Topic', /OK/],
  ];
  for (const [file, diagram, nodeType, wantOk] of writers) {
    const mod = await import(`../src/readers/${file}.js`);
    const write = Object.values(mod).find(fn => typeof fn === 'function' && /^write/.test(fn.name));
    const okNode = nodeType === 'sysml.Requirement' ? { id: 'OK', type: nodeType, label: 'OK', props: { reqId: 'R1', text: 'need' } } : { id: 'OK', type: nodeType, label: 'OK' };

    for (const [kind, m] of [
      ['proxyBomb', proxyBomb],
      ['revokedProxy', revokedProxy],
      ['BadNode', { schemaVersion: 2, nodes: [new BadNode()], edges: [], views: [{ id: 'v', diagram, nodeIds: [] }] }],
      ['BadView', { schemaVersion: 2, nodes: [], edges: [], views: [new BadView(diagram)] }],
      ['idProxy', { schemaVersion: 2, nodes: [idProxy], edges: [], views: [{ id: 'v', diagram, nodeIds: [] }] }],
    ]) {
      let out;
      assert.doesNotThrow(() => { out = write(m); }, `${file} ${kind}`);
      assert.equal(typeof out, 'string', `${file} ${kind}`);
    }

    for (const [kind, hostile] of [['BadNode sibling', new BadNode()], ['idProxy sibling', idProxy], ['proxyBomb sibling', proxyBomb]]) {
      const m = { schemaVersion: 2, nodes: [okNode, hostile], edges: [], views: [{ id: 'v', diagram, nodeIds: ['OK'] }] };
      let out;
      assert.doesNotThrow(() => { out = write(m); }, `${file} ${kind}`);
      assert.match(out, wantOk, `${file} ${kind} preserves valid sibling:\n${out}`);
    }
  }
});

test('audit 87: unreadable(), validate(), rules(), diff(), and Mermaid writers scrub Symbol, throwing conversion objects, and non-enumerable/prototype/Proxy values on any property', async () => {
  const { unreadable, textOf } = await import('../src/core/model.js');
  const { rules: rulesCore, diff: diffCore } = await import('../lib/umlimator.js');
  const { rules: rulesAll, diff: diffAll } = await import('../lib/umlimator-all.js');

  class ProtoSymbolEdge { get from() { return Symbol('sym-from'); } get to() { return 'a'; } }
  const nonEnumThrowEdge = { to: 'a' };
  Object.defineProperty(nonEnumThrowEdge, 'from', { enumerable: false, get: () => ({ toString() { throw new Error('nonenum-toString-boom'); } }) });
  const nonEnumDataSymEdge = { to: 'a' };
  Object.defineProperty(nonEnumDataSymEdge, 'from', { enumerable: false, value: Symbol('nonenum-data-sym') });
  class ProtoDataEdge {}
  ProtoDataEdge.prototype.from = Symbol('proto-data-sym');
  ProtoDataEdge.prototype.to = 'a';
  const stealthEdge = new Proxy({ to: 'a' }, {
    ownKeys: () => ['to'],
    getOwnPropertyDescriptor: (t, k) => Reflect.getOwnPropertyDescriptor(t, k),
    get: (t, k) => (k === 'from' ? Symbol('stealth-from') : Reflect.get(t, k)),
  });
  const stealthSublabelEdge = new Proxy({ id: 'e1', from: 'a', to: 'a' }, {
    ownKeys: () => ['id', 'from', 'to'],
    getOwnPropertyDescriptor: (t, k) => Reflect.getOwnPropertyDescriptor(t, k),
    get: (t, k) => (k === 'sublabel' ? Symbol('stealth-sublabel') : Reflect.get(t, k)),
  });
  const stealthArr = new Proxy([Symbol('stealth-arr')], {
    ownKeys: () => ['length'],
    getOwnPropertyDescriptor: (t, k) => (k === '0' ? undefined : Reflect.getOwnPropertyDescriptor(t, k)),
    get: (t, k) => Reflect.get(t, k),
  });
  class ProtoBadIdEdge {
    get id() { return { toString() { throw new Error('edge-id-boom'); } }; }
    get from() { return 'a'; }
    get to() { return 'a'; }
  }
  class ProtoBadTitleRule { get title() { return { toString() { throw new Error('rule-title-boom'); } }; } }
  class ProtoBadLabelNode { get label() { return { toString() { throw new Error('node-label-boom'); } }; } }
  const toStrSym = { toString: () => Symbol('toString-sym') };
  const decoratedWM = new WeakMap();
  Object.defineProperty(decoratedWM, 'from', { enumerable: false, get: () => Symbol('wm-sym') });
  class SubclassWM extends WeakMap { get from() { return Symbol('sub-wm-sym'); } }

  assert.equal(textOf(toStrSym), 'undefined');

  const edgeModels = [
    ['ProtoSymbolEdge', { title: 'T', nodes: [{ id: 'a', label: 'A' }], edges: [new ProtoSymbolEdge()], views: [{ id: 'v', nodeIds: ['a'] }] }, 'edges[0].from'],
    ['nonEnumThrowEdge', { title: 'T', nodes: [{ id: 'a', label: 'A' }], edges: [nonEnumThrowEdge], views: [{ id: 'v', nodeIds: ['a'] }] }, 'edges[0].from'],
    ['nonEnumDataSymEdge', { title: 'T', nodes: [{ id: 'a', label: 'A' }], edges: [nonEnumDataSymEdge], views: [{ id: 'v', nodeIds: ['a'] }] }, 'edges[0].from'],
    ['ProtoDataEdge', { title: 'T', nodes: [{ id: 'a', label: 'A' }], edges: [new ProtoDataEdge()], views: [{ id: 'v', nodeIds: ['a'] }] }, 'edges[0].from'],
    ['stealthEdge', { title: 'T', nodes: [{ id: 'a', label: 'A' }], edges: [stealthEdge], views: [{ id: 'v', nodeIds: ['a'] }] }, 'edges[0].from'],
    ['stealthSublabelEdge', { title: 'T', nodes: [{ id: 'a', label: 'A' }], edges: [stealthSublabelEdge], views: [{ id: 'v', nodeIds: ['a'] }] }, 'edges[0].sublabel'],
    ['stealthArr', { title: 'T', nodes: [{ id: 'a', label: 'A' }], edges: stealthArr, views: [{ id: 'v', nodeIds: ['a'] }] }, 'edges[0]'],
    ['ProtoBadIdEdge', { title: 'T', nodes: [{ id: 'a', label: 'A' }], edges: [new ProtoBadIdEdge()], views: [{ id: 'v', nodeIds: ['a'] }] }, 'edges[0].id'],
    ['decoratedWM', { title: 'T', nodes: [{ id: 'a', label: 'A' }], edges: [decoratedWM], views: [{ id: 'v', nodeIds: ['a'] }] }, 'edges[0].from'],
    ['SubclassWM', { title: 'T', nodes: [{ id: 'a', label: 'A' }], edges: [new SubclassWM()], views: [{ id: 'v', nodeIds: ['a'] }] }, 'edges[0].from'],
  ];
  for (const [name, m, wantPath] of edgeModels) {
    const u = unreadable(m);
    assert.ok(u.paths.includes(wantPath), `${name} paths: ${JSON.stringify(u.paths)}`);
    assert.notEqual(u.model, m, `${name} returns sanitized copy`);
    assert.doesNotThrow(() => validate(m), `${name} validate`);
    assert.doesNotThrow(() => validateAll(m), `${name} validateAll`);
    assert.doesNotThrow(() => diffCore(m, m), `${name} diffCore`);
    assert.doesNotThrow(() => diffAll(m, m), `${name} diffAll`);
  }

  const ruleModel = {
    nodes: [{ id: 'a', label: 'A', kind: 'frontend' }, { id: 'b', label: 'B', kind: 'database' }],
    edges: [{ id: 'e', from: 'a', to: 'b' }],
    views: [{ id: 'v', nodeIds: ['a', 'b'] }],
    rules: [Object.assign(new ProtoBadTitleRule(), { id: 'r1', from: { kind: 'frontend' }, to: { kind: 'database' } })],
  };
  assert.ok(unreadable(ruleModel).paths.includes('rules[0].title'));
  assert.equal(rulesCore(ruleModel).length, 1);
  assert.equal(rulesAll(ruleModel).length, 1);

  const writers = [
    ['mermaid-class', 'uml.class', 'uml.Class', /class OK/],
    ['mermaid-sequence', 'uml.sequence', 'uml.Lifeline', /participant OK/],
    ['mermaid-state', 'uml.state-machine', 'uml.State', /\bOK\b/],
    ['mermaid-er', 'er', 'er.Entity', /\bOK\b/],
    ['mermaid-flowchart', 'flowchart', 'flow.Process', /\bOK\b/],
    ['mermaid-requirement', 'sysml.requirement', 'sysml.Requirement', /requirement OK/],
    ['mermaid-mindmap', 'mindmap', 'mindmap.Topic', /OK/],
  ];
  for (const [file, diagram, nodeType, wantOk] of writers) {
    const mod = await import(`../src/readers/${file}.js`);
    const write = Object.values(mod).find(fn => typeof fn === 'function' && /^write/.test(fn.name));
    const okNode = nodeType === 'sysml.Requirement' ? { id: 'OK', type: nodeType, label: 'OK', props: { reqId: 'R1', text: 'need' } } : { id: 'OK', type: nodeType, label: 'OK' };
    for (const [kind, badNode] of [
      ['ProtoBadLabelNode', Object.assign(new ProtoBadLabelNode(), { id: 'Bad', type: nodeType, ...(nodeType === 'sysml.Requirement' ? { props: { reqId: 'R2', text: 'need' } } : {}) })],
      ['toStringReturnsSymbol', { id: 'Bad', type: nodeType, label: toStrSym, ...(nodeType === 'sysml.Requirement' ? { props: { reqId: 'R2', text: 'need' } } : {}) }],
    ]) {
      const m = { schemaVersion: 2, nodes: [okNode, badNode], edges: [], views: [{ id: 'v', diagram, nodeIds: ['OK', 'Bad'] }] };
      const u = unreadable(m);
      assert.ok(u.paths.includes('nodes[1].label'), `${file} ${kind} unreadable`);
      const probs = validateAll(m);
      assert.ok(probs.some(p => p.path === 'nodes[1].label' && /left out/.test(p.message)), `${file} ${kind} validateAll`);
      const out = write(m);
      assert.match(out, wantOk, `${file} ${kind} preserves valid sibling:\n${out}`);
      assert.doesNotMatch(out, /%% not written: the model/, `${file} ${kind} must not discard:\n${out}`);
    }
  }
});

test('audit 87 [18]: unreadable() scrubs stealth-Proxy props and rule/view keys and keeps valid siblings across writers and rules()', async () => {
  const { unreadable } = await import('../src/core/model.js');
  const { rules: rulesCore } = await import('../lib/umlimator.js');
  const { writeMermaidClass } = await import('../src/readers/mermaid-class.js');
  const { writeMermaidSequence } = await import('../src/readers/mermaid-sequence.js');
  const { writeMermaidState } = await import('../src/readers/mermaid-state.js');

  const stealth = (base, key, valFn) => new Proxy(base, {
    ownKeys: () => Object.keys(base),
    getOwnPropertyDescriptor: (t, k) => Reflect.getOwnPropertyDescriptor(t, k),
    get: (t, k) => (k === key ? valFn() : Reflect.get(t, k)),
  });
  const vals = [
    ['toString1', () => ({ toString: 1 })],
    ['sym', () => Symbol('stealth-s')],
    ['throwProxy', () => new Proxy({}, { get() { throw new Error('stealth-boom'); } })],
  ];

  for (const [vn, vf] of vals) {
    for (const [key, propPath] of [
      ['returnType', 'nodes[1].members[0].props.returnType'],
      ['visibility', 'nodes[1].members[0].props.visibility'],
      ['multiplicity', 'nodes[1].members[0].props.multiplicity'],
    ]) {
      const mClass = {
        schemaVersion: 2,
        nodes: [
          { id: 'OK', type: 'uml.Class', label: 'OK' },
          { id: 'Bad', type: 'uml.Class', label: 'Bad', members: [{ id: 'Bad.m', type: key === 'returnType' ? 'uml.Operation' : 'uml.Property', label: 'm', props: stealth({}, key, vf) }] },
        ],
        edges: [],
        views: [{ id: 'v', diagram: 'uml.class', nodeIds: ['OK', 'Bad'] }],
      };
      assert.deepEqual(unreadable(mClass).paths, [propPath], `${vn} ${key}`);
      assert.match(writeMermaidClass(mClass), /class OK/, `${vn} ${key} class`);
      assert.doesNotThrow(() => validateAll(mClass), `${vn} ${key} validateAll`);
    }

    const mEnd = {
      schemaVersion: 2,
      nodes: [{ id: 'OK', type: 'uml.Class', label: 'OK' }, { id: 'B', type: 'uml.Class', label: 'B' }],
      edges: [{ id: 'e1', type: 'uml.Association', from: 'OK', to: 'B', props: { ends: { from: stealth({}, 'role', vf), to: {} } } }],
      views: [{ id: 'v', diagram: 'uml.class', nodeIds: ['OK', 'B'] }],
    };
    assert.deepEqual(unreadable(mEnd).paths, ['edges[0].props.ends.from.role'], `${vn} end role`);
    assert.match(writeMermaidClass(mEnd), /class OK/, `${vn} end role class`);

    const mSeq = {
      schemaVersion: 2,
      nodes: [{ id: 'OK', type: 'uml.Lifeline', label: 'OK' }, { id: 'Bad', type: 'uml.Lifeline', label: 'Bad', props: stealth({}, 'represents', vf) }],
      edges: [],
      views: [{ id: 'v', diagram: 'uml.sequence', nodeIds: ['OK', 'Bad'] }],
    };
    assert.deepEqual(unreadable(mSeq).paths, ['nodes[1].props.represents'], `${vn} represents`);
    assert.match(writeMermaidSequence(mSeq), /participant OK/, `${vn} represents seq`);

    const mState = {
      schemaVersion: 2,
      nodes: [{ id: 'OK', type: 'uml.State', label: 'OK' }, { id: 'Bad', type: 'uml.State', label: 'Bad', props: stealth({}, 'entry', vf) }],
      edges: [],
      views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds: ['OK', 'Bad'] }],
    };
    assert.deepEqual(unreadable(mState).paths, ['nodes[1].props.entry'], `${vn} entry`);
    assert.match(writeMermaidState(mState), /\bOK\b/, `${vn} entry state`);

    for (const key of ['container', 'not']) {
      const mRules = {
        nodes: [{ id: 'a', label: 'A', kind: 'web' }, { id: 'b', label: 'B', kind: 'db' }],
        edges: [{ id: 'e1', from: 'a', to: 'b' }],
        views: [stealth({ id: 'v', nodeIds: ['a', 'b'], containers: [{ id: 'box', nodeIds: ['a'] }] }, 'keepPairs', vf)],
        rules: [
          { id: 'r0', title: 'good', from: { kind: 'frontend' }, to: { kind: 'database' } },
          { id: 'r1', from: stealth({ kind: 'frontend' }, key, vf), to: { kind: 'database' } },
        ],
      };
      const u = unreadable(mRules);
      assert.ok(u.paths.includes(`rules[1].from.${key}`), `${vn} ${key} path: ${u.paths}`);
      assert.ok(u.paths.includes('views[0].keepPairs'), `${vn} keepPairs path: ${u.paths}`);
      assert.ok(rulesCore(mRules).some(r => r.rule === 'r0'), `${vn} ${key} preserves r0`);
    }
  }
});

test('audit 87 [28]: MapView.tour accepts drawn container boxes and marks .family.tour-stop in svgOf(), while stepIds remains cards-only', async () => {
  const { svgOf } = await import('../src/draw/svg.js');
  const m = {
    nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }, { id: 'c', label: 'C' }],
    edges: [{ id: 'e1', from: 'a', to: 'grp' }, { id: 'e2', from: 'grp', to: 'c' }],
    views: [{
      id: 'v',
      nodeIds: ['a', 'b', 'c'],
      containers: [{ id: 'grp', label: 'Group', nodeIds: ['b'] }, { id: 'empty', label: 'Empty', nodeIds: [] }],
      tour: ['a', 'grp', 'c'],
    }],
  };
  const diags = validate(m).filter(p => p.path !== 'views[0].containers[1]');
  assert.deepEqual(diags, []);
  const s = svgOf(layout(m, 'v'));
  assert.match(s, /<g class="family[^"]*tour-stop"[^>]*data-family="grp"/);

  const badEmpty = structuredClone(m);
  badEmpty.views[0].tour = ['a', 'empty'];
  assert.ok(validate(badEmpty).some(p => p.level === 'error' && p.path === 'views[0].tour[1]' && /empty/.test(p.message)));

  const badStep = structuredClone(m);
  badStep.views[0].stepIds = ['a', 'grp', 'c'];
  assert.ok(validate(badStep).some(p => p.level === 'error' && p.path === 'views[0].stepIds[1]' && /"grp" is not one of the view's cards/.test(p.message)));
});

test('audit 89 [11]: unreadable() probes the typed families\' props keys behind a stealth Proxy, so validate() and describe() of ER, DFD, C4 and information flow keep the rest', async () => {
  const { unreadable } = await import('../src/core/model.js');
  const { validate: validateFull, describe: describeAll } = await import('../lib/umlimator-all.js');
  const stealth = (hidden, valFn) => new Proxy({}, {
    ownKeys: () => [],
    getOwnPropertyDescriptor: () => undefined,
    get: (t, k, r) => (typeof k === 'string' && hidden.includes(k) ? valFn(k) : Reflect.get(t, k, r)),
  });
  const vals = [
    ['toString1', () => ({ toString: 1 })],
    ['sym', () => Symbol('stealth-s')],
    ['throwing', k => { throw new Error(`stealth-boom ${k}`); }],
  ];
  const build = vf => ({
    schemaVersion: 2,
    nodes: [
      { id: 'e1', type: 'er.Entity', label: 'A', members: [{ id: 'e1.c', type: 'er.Column', label: 'id', props: stealth(['dataType', 'primaryKey', 'foreignKey', 'references', 'nullable', 'unique'], vf) }] },
      { id: 'e2', type: 'er.Entity', label: 'B' },
      { id: 'd1', type: 'dfd.Process', label: 'P', props: stealth(['number'], vf) },
      { id: 'c1', type: 'c4.Container', label: 'C', props: stealth(['technology', 'external'], vf) },
      { id: 'p1', type: 'c4.Person', label: 'U' },
      { id: 'a1', type: 'uml.Component', label: 'A1' },
      { id: 'a2', type: 'uml.Component', label: 'A2' },
    ],
    edges: [
      { id: 'r_er', type: 'er.Relationship', from: 'e1', to: 'e2', props: stealth(['identifying'], vf) },
      { id: 'f1', type: 'uml.InformationFlow', from: 'a1', to: 'a2', props: stealth(['conveyed'], vf) },
      { id: 'r1', type: 'c4.Relationship', from: 'p1', to: 'c1', label: 'uses', props: stealth(['technology'], vf) },
    ],
    views: [
      { id: 've', diagram: 'er', title: 'ER', nodeIds: ['e1', 'e2'] },
      { id: 'vd', diagram: 'dfd', title: 'DFD', nodeIds: ['d1'] },
      { id: 'vc', diagram: 'c4.container', title: 'C4', nodeIds: ['c1', 'p1'] },
      { id: 'vi', diagram: 'uml.information-flow', title: 'IF', nodeIds: ['a1', 'a2'] },
    ],
  });
  for (const [vn, vf] of vals) {
    const m = build(vf);
    assert.deepEqual(unreadable(m).paths.sort(), [
      'edges[0].props.identifying', 'edges[1].props.conveyed', 'edges[2].props.technology',
      'nodes[0].members[0].props.dataType', 'nodes[0].members[0].props.foreignKey', 'nodes[0].members[0].props.nullable',
      'nodes[0].members[0].props.primaryKey', 'nodes[0].members[0].props.references', 'nodes[0].members[0].props.unique',
      'nodes[2].props.number', 'nodes[3].props.external', 'nodes[3].props.technology',
    ], vn);
    const ps = validateFull(m);
    assert.ok(!ps.some(p => p.path === ''), `${vn}: no catch-all problem: ${JSON.stringify(ps)}`);
    assert.ok(ps.some(p => p.path === 'nodes[3].props.technology'), `${vn}: the field is named`);
    for (const v of ['ve', 'vd', 'vc', 'vi']) {
      let d; assert.doesNotThrow(() => { d = describeAll(m, v); }, `${vn} describe ${v}`);
      assert.equal(typeof d, 'string', `${vn} ${v}`);
    }
    assert.match(describeAll(m, 've'), /\bB\b/, `${vn}: the sibling entity is kept`);
  }
});

test('audit 90 [17, 18]: unreadable() probes itemFlow.item, ext.mermaid/bpmn keys, and sibling item/root keys behind stealth Proxies', async () => {
  const { unreadable } = await import('../src/core/model.js');
  const { validate: validateFull, describe: describeAll, rules: rulesAll } = await import('../lib/umlimator-all.js');
  const { writeMermaidMindmap } = await import('../src/readers/mermaid-mindmap.js');
  const { writeMermaidEr } = await import('../src/readers/mermaid-er.js');
  const { writeMermaidRequirement } = await import('../src/readers/mermaid-requirement.js');
  const { writeMermaidState } = await import('../src/readers/mermaid-state.js');

  const stealth = (base, hidden, valFn) => new Proxy(base, {
    ownKeys: () => Object.keys(base),
    getOwnPropertyDescriptor: (t, k) => Reflect.getOwnPropertyDescriptor(t, k),
    get: (t, k, r) => (typeof k === 'string' && hidden.includes(k) ? valFn(k) : Reflect.get(t, k, r)),
  });
  const vals = [
    ['throwing', k => { throw new Error(`stealth-boom-${k}`); }],
    ['toString1', () => ({ toString: 1 })],
    ['sym', k => Symbol(`stealth-${k}`)],
  ];

  for (const [vn, vf] of vals) {
    // 1. SysML internal-block itemFlow.item
    const mIbd = {
      schemaVersion: 2,
      nodes: [{
        id: 'b1', type: 'sysml.Block', label: 'EBike',
        members: [
          { id: 'p1', type: 'sysml.Port', label: 'p1' },
          { id: 'p2', type: 'sysml.Port', label: 'p2' },
        ],
      }],
      edges: [{ id: 'c1', type: 'sysml.Connector', from: 'p1', to: 'p2', props: { itemFlow: stealth({}, ['item'], vf) } }],
      views: [{ id: 'v', diagram: 'sysml.internal-block', subject: 'b1', nodeIds: ['b1'] }],
    };
    assert.deepEqual(unreadable(mIbd).paths, ['edges[0].props.itemFlow.item'], `${vn} ibd paths`);
    const ibdProbs = validateFull(mIbd);
    assert.ok(!ibdProbs.some(p => p.path === ''), `${vn} ibd no catch-all: ${JSON.stringify(ibdProbs)}`);
    assert.ok(ibdProbs.some(p => p.path === 'edges[0].props.itemFlow.item'), `${vn} ibd field path`);
    let ibdDesc;
    assert.doesNotThrow(() => { ibdDesc = describeAll(mIbd, 'v'); }, `${vn} ibd describe`);
    assert.match(ibdDesc, /EBike/, `${vn} ibd describe keeps subject`);

    // 2. Mermaid ext / ext.mermaid.{markdown,classes,comment,docref}
    const mMm = {
      schemaVersion: 2,
      nodes: [
        { id: 'Root', type: 'mindmap.Topic', label: 'Root', ext: stealth({}, ['mermaid'], vf) },
        { id: 'Sibling', type: 'mindmap.Topic', label: 'Sibling', parent: 'Root', ext: { mermaid: stealth({}, ['markdown', 'classes'], vf) } },
      ],
      edges: [],
      views: [{ id: 'v', diagram: 'mindmap', nodeIds: ['Root', 'Sibling'] }],
    };
    assert.deepEqual(unreadable(mMm).paths.sort(), [
      'nodes[0].ext.mermaid',
      'nodes[1].ext.mermaid.classes',
      'nodes[1].ext.mermaid.markdown',
    ], `${vn} mindmap paths`);
    const mmOut = writeMermaidMindmap(mMm, 'v');
    assert.match(mmOut, /\bRoot\b/, `${vn} mindmap Root`);
    assert.match(mmOut, /\bSibling\b/, `${vn} mindmap Sibling`);
    assert.doesNotMatch(mmOut, /%% not written: the model/, `${vn} mindmap no abort`);

    const mEr = {
      schemaVersion: 2,
      nodes: [
        { id: 'E1', type: 'er.Entity', label: 'E1', members: [{ id: 'E1.id', type: 'er.Column', label: 'id', ext: { mermaid: stealth({}, ['comment'], vf) } }] },
        { id: 'E2', type: 'er.Entity', label: 'E2' },
      ],
      edges: [],
      views: [{ id: 'v', diagram: 'er', nodeIds: ['E1', 'E2'] }],
    };
    assert.deepEqual(unreadable(mEr).paths, ['nodes[0].members[0].ext.mermaid.comment'], `${vn} er paths`);
    const erOut = writeMermaidEr(mEr, 'v');
    assert.match(erOut, /\bE2\b/, `${vn} er keeps E2`);
    assert.doesNotMatch(erOut, /%% not written: the model/, `${vn} er no abort`);

    const mReq = {
      schemaVersion: 2,
      nodes: [
        { id: 'B1', type: 'sysml.Block', label: 'B1', ext: { mermaid: stealth({}, ['docref'], vf) } },
        { id: 'R1', type: 'sysml.Requirement', label: 'R1', props: { reqId: '1', text: 't' } },
      ],
      edges: [],
      views: [{ id: 'v', diagram: 'sysml.requirement', nodeIds: ['B1', 'R1'] }],
    };
    assert.deepEqual(unreadable(mReq).paths, ['nodes[0].ext.mermaid.docref'], `${vn} req paths`);
    const reqOut = writeMermaidRequirement(mReq, 'v');
    assert.match(reqOut, /requirement R1/, `${vn} req keeps R1`);
    assert.doesNotMatch(reqOut, /%% not written: the model/, `${vn} req no abort`);

    const mSt = {
      schemaVersion: 2,
      nodes: [{ id: 'S1', type: 'uml.State', label: 'S1' }, { id: 'S2', type: 'uml.State', label: 'S2' }],
      edges: [{ id: 't1', type: 'uml.Transition', from: 'S1', to: 'S2', ext: stealth({}, ['mermaid'], vf) }],
      views: [{ id: 'v', diagram: 'uml.state-machine', nodeIds: ['S1', 'S2'] }],
    };
    assert.deepEqual(unreadable(mSt).paths, ['edges[0].ext.mermaid'], `${vn} state paths`);
    const stOut = writeMermaidState(mSt, 'v');
    assert.match(stOut, /\bS1\b/, `${vn} state keeps S1`);
    assert.doesNotMatch(stOut, /%% not written: the model/, `${vn} state no abort`);

    // 3. BPMN ext.bpmn on sequence flow and root ext
    const mBpmn = {
      schemaVersion: 2,
      ext: stealth({}, ['bpmn'], vf),
      nodes: [
        { id: 's', type: 'bpmn.StartEvent' },
        { id: 'g', type: 'bpmn.ExclusiveGateway', props: { default: 'f2' } },
        { id: 'e1', type: 'bpmn.EndEvent' },
        { id: 'e2', type: 'bpmn.EndEvent' },
        { id: 'bad', type: 'bpmn.Bogus' },
      ],
      edges: [
        { id: 'f1', type: 'bpmn.SequenceFlow', from: 's', to: 'g' },
        { id: 'f2', type: 'bpmn.SequenceFlow', from: 'g', to: 'e1', ext: stealth({}, ['bpmn'], vf) },
        { id: 'f3', type: 'bpmn.SequenceFlow', from: 'g', to: 'e2' },
      ],
      views: [{ id: 'v', diagram: 'bpmn', nodeIds: ['s', 'g', 'e1', 'e2', 'bad'] }],
    };
    assert.deepEqual(unreadable(mBpmn).paths.sort(), ['edges[1].ext.bpmn', 'ext.bpmn'], `${vn} bpmn paths`);
    const bpmnProbs = validateFull(mBpmn);
    assert.ok(!bpmnProbs.some(p => p.path === ''), `${vn} bpmn no catch-all: ${JSON.stringify(bpmnProbs)}`);
    assert.ok(bpmnProbs.some(p => p.path === 'edges[1].ext.bpmn'), `${vn} bpmn isolates edge ext.bpmn`);
    assert.ok(bpmnProbs.some(p => p.path === 'nodes[1]' && p.rule === 'gateway-flows'), `${vn} bpmn preserves gateway-flows`);
    assert.ok(bpmnProbs.some(p => p.path === 'nodes[4].type'), `${vn} bpmn preserves invalid node type warning`);

    // 4. Sibling item & root keys (present.as, present.ports, timeline.changes.state, rule.views, camera.card, edge.fromSide, meta.root, sourcesBase)
    const mSiblings = stealth({
      schemaVersion: 2,
      meta: stealth({}, ['root'], vf),
      nodes: [
        { id: 'a', label: 'A', kind: 'web' },
        { id: 'b', label: 'B', kind: 'db' },
        { id: 'l1', type: 'uml.Lifeline', label: 'L1' },
      ],
      edges: [stealth({ id: 'e1', from: 'a', to: 'b' }, ['fromSide'], vf)],
      views: [
        { id: 'v', nodeIds: ['a', 'b'], present: { p1: stealth({}, ['ports'], () => ({ pt: stealth({}, ['side'], vf) })), ...(vn !== 'toString1' ? { p2: stealth({}, ['ports'], vf) } : {}) } },
        {
          id: 'vt', diagram: 'uml.timing', nodeIds: ['l1'],
          present: { l1: stealth({}, ['as'], vf) },
          timeline: { changes: [stealth({ id: 'c1', lifeline: 'l1', at: 0 }, ['state'], vf)] },
        },
      ],
      rules: [
        { id: 'r_ok', from: { kind: 'web' }, to: { kind: 'db' } },
        stealth({ id: 'r_bad', from: { kind: 'web' }, to: { kind: 'db' } }, ['views'], vf),
      ],
      stories: [{ id: 's1', steps: [{ view: 'v', camera: stealth({}, ['card'], vf) }] }],
    }, ['sourcesBase'], vf);
    assert.deepEqual(unreadable(mSiblings).paths.sort(), [
      'edges[0].fromSide',
      'meta.root',
      'rules[1].views',
      'sourcesBase',
      'stories[0].steps[0].camera.card',
      'views[0].present.p1.ports.pt.side',
      ...(vn !== 'toString1' ? ['views[0].present.p2.ports'] : []),
      'views[1].present.l1.as',
      'views[1].timeline.changes[0].state',
    ], `${vn} sibling paths`);
    const sibProbs = validateFull(mSiblings);
    assert.ok(!sibProbs.some(p => p.path === ''), `${vn} siblings no catch-all: ${JSON.stringify(sibProbs)}`);
    assert.doesNotThrow(() => describeAll(mSiblings, 'vt'), `${vn} timing describe`);
    assert.ok(rulesAll(mSiblings).some(r => r.rule === 'r_ok'), `${vn} rules keeps r_ok`);
  }

  // Object.create(null) hidden behind stealth Proxy in itemFlow.item must be copied/dropped so SYS_AS_UML never throws TypeError
  const mNullProto = {
    schemaVersion: 2,
    nodes: [{ id: 'b1', type: 'sysml.Block', label: 'B1', members: [{ id: 'p1', type: 'sysml.Port', label: 'p1' }, { id: 'p2', type: 'sysml.Port', label: 'p2' }] }],
    edges: [{ id: 'c1', type: 'sysml.Connector', from: 'p1', to: 'p2', props: { itemFlow: stealth({}, ['item'], () => Object.create(null)) } }],
    views: [{ id: 'v', diagram: 'sysml.internal-block', subject: 'b1', nodeIds: ['b1'] }],
  };
  const uNull = unreadable(mNullProto);
  assert.notEqual(uNull.model, mNullProto);
  assert.doesNotThrow(() => describeAll(mNullProto, 'v'));
  assert.ok(!validateFull(mNullProto).some(p => p.path === ''));
});

test('audit 90 [11]: validate() checks view.parent and view.browserOrder on schemaVersion 2 typed views', async () => {
  const { validate: validateSrc } = await import('../src/map/validate.js');
  const c4 = read('./fixtures/bookshop-c4.json');
  assert.deepEqual(validateAll(c4), []);

  const c4Bad = structuredClone(c4);
  c4Bad.views[1].parent = 'ghost';
  c4Bad.views[1].browserOrder = ['ghost-child'];
  for (const [tag, fn] of [['core', validate], ['all', validateAll], ['src', validateSrc]]) {
    const probs = fn(c4Bad).filter(p => p.path === 'views[1].parent' || p.path.startsWith('views[1].browserOrder'));
    assert.deepEqual(
      probs.map(p => [p.level, p.path, p.message]),
      [
        ['error', 'views[1].parent', 'parent "ghost" is not a view'],
        ['error', 'views[1].browserOrder[0]', '"ghost-child" is not a view'],
      ],
      `${tag} c4 fixture`,
    );
  }

  // Every typed diagram family (and unknown diagram names) enforces view.parent and view.browserOrder, while accepting valid view/card parents & null
  const kinds = ['er', 'flowchart', 'dfd', 'uml.class', 'uml.sequence', 'uml.information-flow', 'c4.container', 'bpmn', 'mindmap', 'future.diagram'];
  for (const diagram of kinds) {
    const bad = {
      schemaVersion: 2,
      nodes: [{ id: 'card', label: 'Card' }],
      edges: [],
      views: [
        { id: 'root', diagram, nodeIds: [] },
        { id: 'child', diagram, parent: 'ghost', browserOrder: ['ghost-child', 'root'], nodeIds: [] },
      ],
    };
    for (const [tag, fn] of [['core', validate], ['all', validateAll]]) {
      const hits = fn(bad).filter(p => p.path === 'views[1].parent' || p.path.startsWith('views[1].browserOrder'));
      assert.deepEqual(
        hits.map(p => [p.level, p.path]),
        [['error', 'views[1].parent'], ['error', 'views[1].browserOrder[0]']],
        `${tag} ${diagram} bad refs`,
      );
    }
    const ok = {
      schemaVersion: 2,
      nodes: [{ id: 'card', label: 'Card' }],
      edges: [],
      views: [
        { id: 'toString', diagram, parent: null, browserOrder: ['child'], nodeIds: [] },
        { id: 'child', diagram, parent: 'toString', nodeIds: [] },
        { id: 'byCard', diagram, parent: 'card', nodeIds: [] },
      ],
    };
    for (const [tag, fn] of [['core', validate], ['all', validateAll]]) {
      const hits = fn(ok).filter(p => /\.parent$|\.browserOrder/.test(p.path));
      assert.deepEqual(hits, [], `${tag} ${diagram} valid refs`);
    }
  }
});

test('audit 91 [0]: views[].lanes rejects non-object entries in validate() and ignores them in deriveLanes(), layout(), check(), describe()', async () => {
  const { layout: layoutAll, check: checkAll, describe: describeAll } = await import('../lib/umlimator-all.js');
  const hubBase = {
    title: 'Hub with invalid lane entries',
    nodes: [
      { id: 'a', label: 'Entry', kind: 'verb' },
      { id: 'b', label: 'Step 1' },
      { id: 'c', label: 'Step 2' },
      { id: 'd', label: 'Step 3' },
    ],
    edges: [
      { id: 'e1', from: 'a', to: 'b', label: '1' },
      { id: 'e2', from: 'a', to: 'c', label: '2' },
      { id: 'e3', from: 'a', to: 'd', label: '3' },
    ],
  };
  const badValues = [null, undefined, 42, 'bad', ['not-an-object']];
  for (const badVal of badValues) {
    const mOnlyBad = {
      ...hubBase,
      views: [{ id: 'v1', title: 'Flow', render: 'sequence', lanes: [badVal], nodeIds: ['a', 'b', 'c', 'd'] }],
    };
    for (const [tag, fn] of [['core', validate], ['all', validateAll]]) {
      const errs = fn(mOnlyBad).filter(p => p.level === 'error');
      assert.deepEqual(errs.map(p => [p.path, p.message]), [['views[0].lanes[0]', 'a lane is an object: left out']], `${tag} bad=${JSON.stringify(badVal)}`);
    }
    for (const [tag, fn] of [['core-layout', m => layout(m, 'v1')], ['all-layout', m => layoutAll(m, 'v1')], ['core-check', m => check(m, 'v1')], ['all-check', m => checkAll(m, 'v1')], ['describe', m => describe(m, 'v1')], ['describe-all', m => describeAll(m, 'v1')]]) {
      assert.doesNotThrow(() => fn(mOnlyBad), `${tag} only-bad=${JSON.stringify(badVal)}`);
    }
  }

  // Mixed array: keeps valid lane alongside invalid entries + checks non-array l.nodeIds + explicit lane validation warnings
  const mMixed = {
    ...hubBase,
    views: [{
      id: 'v1',
      title: 'Mixed Flow',
      render: 'sequence',
      nodeIds: ['a', 'b', 'c', 'd'],
      lanes: [null, 'bad', ['arr'], { title: 'Phase 1', nodeIds: ['b', 'c', 'missing'] }, { title: 'BadIds', nodeIds: 'b' }],
    }],
  };
  const mixedProbs = validate(mMixed);
  assert.deepEqual(
    mixedProbs.filter(p => p.path.startsWith('views[0].lanes')).map(p => [p.level, p.path]),
    [
      ['error', 'views[0].lanes[0]'],
      ['error', 'views[0].lanes[1]'],
      ['error', 'views[0].lanes[2]'],
      ['warning', 'views[0].lanes[3].nodeIds[2]'],
    ],
  );
  const gMixed = layout(mMixed, 'v1');
  assert.ok(gMixed.lanes.some(l => l.title === 'Phase 1'), 'keeps valid Phase 1 lane after filtering non-object entries');
  assert.doesNotThrow(() => mapContext(structuredClone(mMixed)).buildView('v1'));

  // Non-hub view with malformed lanes + explicit v.lanes = false must stay valid
  const mNonHub = {
    title: 'Plain seq',
    nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }],
    edges: [{ id: 'e1', from: 'a', to: 'b', label: 'calls' }],
    views: [
      { id: 'v1', render: 'sequence', nodeIds: ['a', 'b'], lanes: [null, { label: 'Run', nodeIds: ['a', 'b'] }] },
      { id: 'v2', render: 'sequence', nodeIds: ['a', 'b'], lanes: false },
    ],
  };
  assert.deepEqual(validate(mNonHub).map(p => p.path), ['views[0].lanes[0]']);
  assert.doesNotThrow(() => layout(mNonHub, 'v1'));
  const mHubFalse = { ...hubBase, views: [{ id: 'v1', render: 'sequence', nodeIds: ['a', 'b', 'c', 'd'], lanes: false }] };
  assert.deepEqual(validate(mHubFalse), []);
  assert.ok(/^Steps?\b/.test(layout(mHubFalse, 'v1').lanes[0]?.title || ''), 'lanes: false falls back from explicit lanes to step groups');
});

test('audit 91 [1]: views[].intake ignores non-object entries across layoutGraph(), layout(), check(), describe() and storyFromFlow()', async () => {
  const { layout: layoutAll, check: checkAll, describe: describeAll, storyFromFlow } = await import('../lib/umlimator-all.js');
  const { layoutGraph } = await import('../src/layout/layered.js');
  const nodes = [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }];
  const edges = [{ id: 'e1', from: 'a', to: 'b', label: 'calls' }];

  for (const badVal of [null, undefined, 42, 'bad', ['arr']]) {
    const mBad = { title: 'Bad intake', nodes, edges, views: [{ id: 'v1', nodeIds: ['a', 'b'], intake: [badVal] }] };
    assert.ok(validate(mBad).some(p => p.level === 'error' && p.path === 'views[0].intake[0].to'));
    const g = layout(mBad, 'v1');
    assert.equal(g.intake.length, 0, `bad=${JSON.stringify(badVal)} produces 0 intake badges`);
    assert.doesNotThrow(() => layoutAll(mBad, 'v1'));
    assert.doesNotThrow(() => check(mBad, 'v1'));
    assert.doesNotThrow(() => checkAll(mBad, 'v1'));
    assert.doesNotThrow(() => describe(mBad, 'v1'));
    assert.doesNotThrow(() => describeAll(mBad, 'v1'));
    assert.doesNotThrow(() => storyFromFlow(mBad, 'v1'));
    assert.doesNotThrow(() => mapContext(structuredClone(mBad)).buildView('v1'));
  }

  const mMixed = {
    title: 'Mixed intake',
    nodes,
    edges,
    views: [{ id: 'v1', nodeIds: ['a', 'b'], intake: [null, undefined, 7, 'x', [], { to: 'a', label: 'Webhook' }, { to: 'ghost', label: 'Ghost' }] }],
  };
  const gMixed = layout(mMixed, 'v1');
  assert.deepEqual(gMixed.intake.map(i => [i.to, i.label]), [['a', 'Webhook']]);
  assert.doesNotThrow(() => storyFromFlow(mMixed, 'v1'));

  const direct = layoutGraph({ nodes, edges, intake: [null, 'bad', [], { to: 'a', label: 'Direct' }] }, true);
  assert.deepEqual(direct.intake.map(i => [i.to, i.label]), [['a', 'Direct']]);
});

test('audit 91 [3]: svgOf() emits unique avatar clipPath IDs when distinct node IDs sanitize identically or repeat', async () => {
  const { svgOf } = await import('../src/draw/svg.js');
  const redPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==';
  const bluePng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVQI12NgYPgPAAEDAQAIicDTAAAAAElFTkSuQmCC';
  const m = {
    title: 'Colliding avatar IDs',
    authors: {
      u1: { name: 'Ada', avatar: redPng },
      u2: { name: 'Bob', avatar: bluePng },
    },
    nodes: [
      { id: 'a.b', label: 'Dot', author: 'u1' },
      { id: 'a_b', label: 'Under', author: 'u2' },
      { id: 'a:b', label: 'Colon', author: 'u1' },
      { id: 'a/b', label: 'Slash', author: 'u2' },
      { id: 'a b', label: 'Space', author: 'u1' },
    ],
    edges: [],
    views: [{ id: 'v1', nodeIds: ['a.b', 'a_b', 'a:b', 'a/b', 'a b'] }],
  };
  assert.deepEqual(validate(m), []);
  const g = layout(m, 'v1');
  const s1 = svgOf(g), s2 = svgOf(g);
  const clipIds1 = [...s1.matchAll(/<clipPath id="([^"]+)"/g)].map(x => x[1]);
  const usedIds1 = [...s1.matchAll(/clip-path="url\(#([^)]+)\)"/g)].map(x => x[1]);
  const clipIds2 = [...s2.matchAll(/<clipPath id="([^"]+)"/g)].map(x => x[1]);
  assert.equal(clipIds1.length, 5);
  assert.equal(new Set(clipIds1).size, 5, `duplicate clipPath ids in single SVG: ${clipIds1.join(', ')}`);
  assert.deepEqual(usedIds1, clipIds1, 'every avatar image binds its own clipPath id');
  assert.ok(clipIds1.every(cid => !clipIds2.includes(cid)), 'consecutive svgOf() calls do not collide');

  // Same node ID listed twice in a view's nodeIds also gets distinct clipPath IDs
  const mDup = { ...m, views: [{ id: 'v1', nodeIds: ['a.b', 'a.b', 'a_b'] }] };
  const sDup = svgOf(layout(mDup, 'v1'));
  const dupClipIds = [...sDup.matchAll(/<clipPath id="([^"]+)"/g)].map(x => x[1]);
  assert.equal(new Set(dupClipIds).size, dupClipIds.length);
  assert.ok(dupClipIds.length >= 2);
});

test('audit 92 [10]: unreadable() probes edge.of behind stealth Proxy across C4 views so validate() and describe() never crash', async () => {
  const { unreadable } = await import('../src/core/model.js');
  const { describe: describeAll, layout: layoutAll } = await import('../lib/umlimator-all.js');
  const stealthOf = (edge, valFn) => new Proxy(edge, {
    ownKeys: t => Reflect.ownKeys(t),
    getOwnPropertyDescriptor: (t, k) => Reflect.getOwnPropertyDescriptor(t, k),
    get: (t, k, r) => (k === 'of' ? valFn() : Reflect.get(t, k, r)),
  });
  const vals = [
    ['throw', () => { throw new Error('BOOM_OF'); }],
    ['toString1', () => ({ toString: 1 })],
    ['sym', () => Symbol('of-s')],
    ['nestedBad', () => [{ from: 'u1', to: 'sys', label: { toString: 1 } }]],
  ];
  for (const [vn, vf] of vals) {
    const m = {
      schemaVersion: 2,
      nodes: [
        { id: 'u1', type: 'c4.Person', label: 'User', props: { description: 'u' } },
        { id: 'sys', type: 'c4.SoftwareSystem', label: 'Shop', props: { description: 's' } },
        { id: 'api', type: 'c4.Container', label: 'API', parent: 'sys', props: { description: 'a', technology: 'Node' } },
        { id: 'db', type: 'c4.Container', label: 'DB', parent: 'sys', props: { description: 'd', technology: 'PG' } },
        { id: 'ctrl', type: 'c4.Component', label: 'Ctrl', parent: 'api', props: { description: 'c', technology: 'TS' } },
        { id: 'svc', type: 'c4.Component', label: 'Svc', parent: 'api', props: { description: 'v', technology: 'TS' } },
        { id: 'dn1', type: 'c4.DeploymentNode', label: 'AWS', props: { technology: 'Cloud' } },
        { id: 'dn2', type: 'c4.DeploymentNode', label: 'RDS', props: { technology: 'Cloud' } },
        { id: 'ci1', type: 'c4.ContainerInstance', label: 'API1', parent: 'dn1', props: { container: 'api' } },
        { id: 'ci2', type: 'c4.ContainerInstance', label: 'DB1', parent: 'dn2', props: { container: 'db' } },
      ],
      edges: [
        stealthOf({ id: 'r_ctx', type: 'c4.Relationship', from: 'u1', to: 'sys', label: 'visits' }, vf),
        stealthOf({ id: 'r_con', type: 'c4.Relationship', from: 'api', to: 'db', label: 'reads' }, vf),
        stealthOf({ id: 'r_cmp', type: 'c4.Relationship', from: 'ctrl', to: 'svc', label: 'calls' }, vf),
        stealthOf({ id: 'r_dep', type: 'c4.Relationship', from: 'ci1', to: 'ci2', label: 'queries' }, vf),
      ],
      views: [
        { id: 'v_land', diagram: 'c4.landscape', title: 'Land', nodeIds: ['u1', 'sys'] },
        { id: 'v_ctx', diagram: 'c4.context', title: 'Context', subject: 'sys', nodeIds: ['u1', 'sys'] },
        { id: 'v_con', diagram: 'c4.container', title: 'Container', subject: 'sys', nodeIds: ['api', 'db'] },
        { id: 'v_cmp', diagram: 'c4.component', title: 'Component', subject: 'api', nodeIds: ['ctrl', 'svc'] },
        { id: 'v_dyn', diagram: 'c4.dynamic', title: 'Dynamic', subject: 'sys', nodeIds: ['api', 'db'], edges: ['r_con'] },
        { id: 'v_dep', diagram: 'c4.deployment', title: 'Deploy', nodeIds: ['dn1', 'dn2', 'ci1', 'ci2'] },
      ],
    };
    const u = unreadable(m);
    assert.equal(u.paths.length, 4, `${vn}: ${u.paths}`);
    assert.ok(u.paths.every(p => /\.of/.test(p)), `${vn}: ${u.paths}`);
    const ps = validateAll(m);
    assert.ok(!ps.some(p => p.path === ''), `${vn}: no catch-all: ${JSON.stringify(ps)}`);
    assert.ok(ps.some(p => /\.of/.test(p.path)), `${vn}: reports .of path`);
    for (const v of m.views) {
      let text;
      assert.doesNotThrow(() => { text = describeAll(m, v.id); }, `${vn} describe ${v.id}`);
      assert.equal(typeof text, 'string');
      assert.doesNotThrow(() => layoutAll(m, v.id), `${vn} layout ${v.id}`);
    }
  }
});

test('audit 92 [19]: unreadable() and copyOf() probe and copy Proxy arrays past index 7 across validate(), describe(), and Mermaid writers', async () => {
  const { unreadable, copyOf } = await import('../src/core/model.js');
  const { describe: describeAll } = await import('../lib/umlimator-all.js');
  const hideFrom = (items, hideAt, extra = []) => {
    const arr = [...items, ...extra];
    const hidden = new Set(hideAt.map(String));
    const keys = [];
    for (let i = 0; i < arr.length; i++) if (!hidden.has(String(i))) keys.push(String(i));
    keys.push('length');
    return new Proxy(arr, {
      ownKeys: () => keys,
      getOwnPropertyDescriptor: (t, k) => (hidden.has(k) ? undefined : Reflect.getOwnPropertyDescriptor(t, k)),
      get: (t, k, r) => (typeof k === 'string' && typeof t[k] === 'function' && /^\d+$/.test(k) ? t[k]() : Reflect.get(t, k, r)),
    });
  };
  const ok8 = Array.from({ length: 8 }, (_, i) => ({ id: `N${i}`, type: 'uml.Class', label: `N${i}` }));
  for (const [vn, badFn] of [
    ['throw', () => () => { throw new Error('ARRAY[8] BOOM'); }],
    ['toString1', () => ({ toString: 1 })],
    ['sym', () => Symbol('arr8')],
  ]) {
    const nodes = hideFrom(ok8, [8, 9], [badFn(), { id: 'N9', type: 'uml.Class', label: { bad: 1 } }]);
    const m = { schemaVersion: 2, nodes, edges: [], views: [{ id: 'v', diagram: 'uml.class', nodeIds: [...ok8.map(n => n.id), 'N9'] }] };
    const u = unreadable(m);
    assert.deepEqual(u.paths, ['nodes[8]'], `${vn} paths`);
    assert.equal(u.model.nodes.length, 9, `${vn} keeps N0..N7 and N9`);
    assert.equal(u.back('nodes[8].label'), 'nodes[9].label', `${vn} back maps shifted index`);
    const ps = validateAll(m);
    assert.ok(ps.some(p => p.path === 'nodes[8]'), `${vn} isolated nodes[8]: ${JSON.stringify(ps)}`);
    assert.ok(ps.some(p => p.path === 'nodes[9].label'), `${vn} preserves shifted path: ${JSON.stringify(ps)}`);
    assert.ok(!ps.some(p => p.path === ''), `${vn} no catch-all`);
    assert.match(describeAll(m, 'v'), /\bN0\b/, `${vn} describe keeps N0`);
  }

  // Index 15 hidden in nested member array + hidden valid elements 0..7 in copyOf()
  const hiddenValid = hideFrom(ok8, [0, 1, 2, 3, 4, 5, 6, 7], [{ toString: 1 }]);
  assert.equal(copyOf(hiddenValid).length, 9);
  const mHid = { schemaVersion: 2, nodes: hiddenValid, edges: [], views: [{ id: 'v', diagram: 'uml.class', nodeIds: ok8.map(n => n.id) }] };
  const uHid = unreadable(mHid);
  assert.deepEqual(uHid.paths, ['nodes[8]']);
  assert.equal(uHid.model.nodes.length, 8);
  assert.deepEqual(validateAll(mHid).map(p => p.path), ['nodes[8]']);

  // All 7 Mermaid writers preserve N0..N7 when index >= 8 is a throwing hidden Proxy element
  const writers = [
    ['mermaid-class', 'uml.class', 'uml.Class', {}, /class N0/],
    ['mermaid-sequence', 'uml.sequence', 'uml.Lifeline', {}, /participant N0/],
    ['mermaid-state', 'uml.state-machine', 'uml.State', {}, /\bN0\b/],
    ['mermaid-er', 'er', 'er.Entity', {}, /\bN0\b/],
    ['mermaid-flowchart', 'flowchart', 'flow.Process', {}, /\bN0\b/],
    ['mermaid-requirement', 'sysml.requirement', 'sysml.Requirement', { props: { reqId: 'R1', text: 'need' } }, /requirement N0/],
  ];
  for (const [file, diagram, nodeType, extra, wantOk] of writers) {
    const mod = await import(`../src/readers/${file}.js`);
    const write = Object.values(mod).find(fn => typeof fn === 'function' && /^write/.test(fn.name));
    const ok = Array.from({ length: 8 }, (_, i) => ({ id: `N${i}`, type: nodeType, label: `N${i}`, ...extra }));
    const m = { schemaVersion: 2, nodes: hideFrom(ok, [8], [() => { throw new Error('ARRAY[8] BOOM'); }]), edges: [], views: [{ id: 'v', diagram, nodeIds: ok.map(n => n.id) }] };
    const out = write(m);
    assert.match(out, wantOk, `${file}:\n${out}`);
    assert.doesNotMatch(out, /%% not written: the model/, `${file}:\n${out}`);
  }
  const { writeMermaidMindmap } = await import('../src/readers/mermaid-mindmap.js');
  const mmOk = [{ id: 'N0', type: 'mindmap.Topic', label: 'N0' }, ...Array.from({ length: 7 }, (_, i) => ({ id: `N${i + 1}`, type: 'mindmap.Topic', label: `N${i + 1}`, parent: 'N0' }))];
  const mmOut = writeMermaidMindmap({ schemaVersion: 2, nodes: hideFrom(mmOk, [8], [() => { throw new Error('ARRAY[8] BOOM'); }]), edges: [], views: [{ id: 'v', diagram: 'mindmap', nodeIds: mmOk.map(n => n.id) }] });
  assert.match(mmOut, /\bN0\b/);
  assert.doesNotMatch(mmOut, /%% not written: the model/);

  // Guard absurdly huge Proxy array length without hanging
  const hugeProxy = new Proxy([], { get: (t, k, r) => (k === 'length' ? 0xffffffff : Reflect.get(t, k, r)) });
  const mHuge = { nodes: hugeProxy, views: [{ id: 'v', nodeIds: [] }] };
  assert.ok(unreadable(mHuge).paths.includes('nodes'));
  assert.doesNotThrow(() => validate(mHuge));
});

test('audit 92 [20]: unreadable() probes stealth Proxy BY_ID maps (present, layout, nodeOverrides, authors, icons, tags) and preserves siblings', async () => {
  const { unreadable } = await import('../src/core/model.js');
  const { describe: describeAll } = await import('../lib/umlimator-all.js');
  const stealthMap = (base, hiddenKey, valFn, throwDesc = true) => new Proxy(base, {
    ownKeys: t => Reflect.ownKeys(t),
    getOwnPropertyDescriptor: (t, k) => (k === hiddenKey ? (throwDesc ? (() => { throw new Error(`DESC_${k}`); })() : undefined) : Reflect.getOwnPropertyDescriptor(t, k)),
    get: (t, k, r) => (k === hiddenKey ? valFn() : Reflect.get(t, k, r)),
  });
  for (const [vn, vf] of [
    ['throw', () => { throw new Error('STEALTH_MAP_BOOM'); }],
    ['sym', () => Symbol('map-sym')],
  ]) {
    const m = {
      schemaVersion: 2,
      authors: stealthMap({}, 'alice', vf, false),
      icons: stealthMap({}, 'aws/lambda', vf, false),
      nodes: [
        { id: 'root', type: 'mindmap.Topic', label: 'Root', author: 'alice', props: { icon: 'lambda', stereotypes: ['Entity'], tags: stealthMap({}, 'Entity', vf, false) } },
        { id: 'child1', type: 'mindmap.Topic', label: 'Child 1', parent: 'root' },
        { id: 'child2', type: 'mindmap.Topic', label: 'Child 2', parent: 'root' },
      ],
      edges: [{ id: 'e1', type: 'uml.Dependency', from: 'root', to: 'child1' }],
      views: [{
        id: 'v',
        diagram: 'mindmap',
        nodeIds: ['root', 'child1', 'child2'],
        present: stealthMap({ child2: { side: 'right' } }, 'child1', vf, vn === 'throw'),
        layout: stealthMap({}, 'root', vf, false),
        nodeOverrides: stealthMap({}, 'child1', vf, false),
        diffMarks: { marks: stealthMap({}, 'root->child1', vf, false) },
      }],
    };
    const u = unreadable(m);
    assert.deepEqual(u.paths.sort(), [
      'authors.alice',
      'icons.aws/lambda',
      'nodes[0].props.tags.Entity',
      'views[0].diffMarks.marks.root->child1',
      'views[0].layout.root',
      'views[0].nodeOverrides.child1',
      'views[0].present.child1',
    ], `${vn}: ${u.paths}`);
    assert.deepEqual(u.model.views[0].present, { child2: { side: 'right' } }, `${vn} keeps enumerable present entry`);
    const ps = validateAll(m);
    assert.ok(!ps.some(p => p.path === ''), `${vn} no catch-all: ${JSON.stringify(ps)}`);
    assert.match(describeAll(m, 'v'), /Child 1/, `${vn} describe succeeds`);
  }
});

test('audit 92 [3]: validate() warns and mapContext()/layout() ignore non-array views[].nodes', async () => {
  const { layout: layoutAll } = await import('../lib/umlimator-all.js');

  for (const bad of [true, false, 42, 'x', {}, { id: 'x', label: 'X' }]) {
    const m = { nodes: [{ id: 'a', label: 'A' }], views: [{ id: 'v1', nodeIds: ['a'], nodes: bad }] };
    assert.deepEqual(
      validate(m).map(p => [p.level, p.path, p.message]),
      [['warning', 'views[0].nodes', 'nodes is a list: ignored']],
      `validate map nodes=${JSON.stringify(bad)}`
    );
    assert.deepEqual(layout(m, 'v1').nodes.map(n => n.id), ['a'], `layout nodes=${JSON.stringify(bad)}`);
    assert.deepEqual(Object.keys(mapContext(m).N), ['a'], `mapContext.N nodes=${JSON.stringify(bad)}`);
  }

  // When nodeIds references an id only inside a non-array views[0].nodes object, validate() and layout() agree ('x' is ignored, not drawn)
  const mObj = {
    nodes: [{ id: 'a', label: 'A' }],
    views: [{ id: 'v1', nodeIds: ['a', 'x'], nodes: { id: 'x', label: 'X' } }],
  };
  assert.deepEqual(
    validate(mObj).map(p => [p.level, p.path, p.message]),
    [
      ['warning', 'views[0].nodes', 'nodes is a list: ignored'],
      ['error', 'views[0].nodeIds[1]', '"x" is not a card'],
    ]
  );
  assert.deepEqual(layout(mObj, 'v1').nodes.map(n => n.id), ['a']);
  assert.deepEqual(Object.keys(mapContext(mObj).N), ['a']);

  // Typed view behaves consistently
  const mTyped = {
    schemaVersion: 2,
    nodes: [{ id: 'a', type: 'uml.Class', label: 'A' }],
    views: [{ id: 'v1', diagram: 'uml.class', nodeIds: ['a', 'x'], nodes: { id: 'x', type: 'uml.Class', label: 'X' } }],
  };
  const typedProblems = validateAll(mTyped).map(p => [p.level, p.path, p.message]);
  assert.ok(typedProblems.some(([lvl, path, msg]) => lvl === 'warning' && path === 'views[0].nodes' && msg === 'nodes is a list: ignored'), JSON.stringify(typedProblems));
  assert.ok(typedProblems.some(([lvl, path]) => lvl === 'error' && path === 'views[0].nodeIds[1]'), JSON.stringify(typedProblems));
  assert.deepEqual(layoutAll(mTyped, 'v1').nodes.map(n => n.id), ['a']);

  // null / omitted views[].nodes produces no warning
  for (const ok of [undefined, null]) {
    const mOk = { nodes: [{ id: 'a', label: 'A' }], views: [{ id: 'v1', nodeIds: ['a'], ...(ok !== undefined ? { nodes: ok } : {}) }] };
    assert.deepEqual(validate(mOk), []);
  }
});

test('sparse huge arrays and huge Array Proxies fail closed fast without hanging across core, map, and Mermaid writers (audit 93)', async () => {
  const { spawnSync } = await import('node:child_process');
  const rootUrl = new URL('..', import.meta.url).href;
  const child = `
    import assert from 'node:assert/strict';
    const root = process.argv[1];
    const [bundle, bundleAll, core, applyMod, insight, ctx, stories, convert, mf, mSeq, mCls, mSt, mEr, mFl, mRq, mMm] = await Promise.all([
      import(new URL('lib/umlimator.js', root).href),
      import(new URL('lib/umlimator-all.js', root).href),
      import(new URL('src/core/model.js', root).href),
      import(new URL('src/core/apply.js', root).href),
      import(new URL('src/map/insight.js', root).href),
      import(new URL('src/map/context.js', root).href),
      import(new URL('src/map/stories.js', root).href),
      import(new URL('src/uml/convert.js', root).href),
      import(new URL('src/readers/mermaid-front.js', root).href),
      import(new URL('src/readers/mermaid-sequence.js', root).href),
      import(new URL('src/readers/mermaid-class.js', root).href),
      import(new URL('src/readers/mermaid-state.js', root).href),
      import(new URL('src/readers/mermaid-er.js', root).href),
      import(new URL('src/readers/mermaid-flowchart.js', root).href),
      import(new URL('src/readers/mermaid-requirement.js', root).href),
      import(new URL('src/readers/mermaid-mindmap.js', root).href),
    ]);

    const mkSparse = (n, first, tail) => {
      const a = [];
      a.length = n;
      if (first !== undefined) a[0] = first;
      if (tail !== undefined) a[n - 2] = tail;
      return a;
    };
    const mkProxy = (n, first) => new Proxy(first !== undefined ? [first] : [], {
      get(t, k, r) { return k === 'length' ? n : Reflect.get(t, k, r); },
      getOwnPropertyDescriptor(t, k) {
        return k === 'length'
          ? { value: n, writable: true, enumerable: false, configurable: false }
          : Reflect.getOwnPropertyDescriptor(t, k);
      },
      ownKeys: () => first !== undefined ? ['0', 'length'] : ['length'],
    });

    const cardA = { id: 'a', type: 'map.Card', label: 'A' };
    const cardB = { id: 'b', type: 'map.Card', label: 'B' };
    const edgeA = { id: 'e', from: 'a', to: 'b', kind: 'calls' };

    // unreadable() and copyOf() drop sparse arrays (including bad[0], tail entry, 1e7, 1e6 empty, Proxy, getter TOCTOU)
    for (const [label, badArr] of [
      ['0xffffffff', mkSparse(0xffffffff, cardA)],
      ['1e7', mkSparse(1e7, cardA)],
      ['1e6-empty', mkSparse(1e6)],
      ['bad0', mkSparse(0xffffffff, mkSparse(0xffffffff, cardA))],
      ['tail', mkSparse(0xffffffff, undefined, cardA)],
      ['hugeProxy', mkProxy(1e9, cardA)],
    ]) {
      const u = core.unreadable({ schemaVersion: 2, nodes: badArr, views: [] });
      assert.ok(u.paths.includes('nodes'), label + ' unreadable path');
      assert.equal('nodes' in u.model, false, label + ' dropped from model');
      const cp = core.copyOf({ schemaVersion: 2, nodes: badArr, views: [] });
      assert.equal('nodes' in cp, false, label + ' dropped from copyOf');
    }

    // Helpers reject huge/sparse/invalid arrays but allow small holey arrays
    assert.equal(core.tooBigList(mkSparse(0xffffffff, cardA)), true);
    assert.equal(core.tooBigList(mkSparse(1e7, cardA)), true);
    assert.equal(core.tooBigList(mkSparse(1e6)), true);
    assert.equal(core.tooBigList(mkProxy(1e9, cardA), true), true);
    assert.equal(core.tooBigList(mkProxy(-1, cardA), true), true);
    assert.equal(core.tooBigList(mkProxy(Number.NaN, cardA), true), true);
    assert.equal(core.tooBigList([cardA, , cardB]), false);
    const smallLen = [cardA]; smallLen.length = 100;
    assert.equal(core.tooBigList(smallLen), false);
    assert.equal(core.hasBadList({ nodes: [cardA, , cardB], views: [] }), false);
    assert.equal(core.hasBadList({ nodes: mkSparse(0xffffffff, cardA), views: [] }), true);

    let getterReads = 0;
    const toctou = {
      schemaVersion: 2,
      get nodes() { return getterReads++ ? mkSparse(0xffffffff, cardA) : [cardA]; },
      views: [],
    };
    assert.equal('nodes' in core.copyOf(toctou), false, 'post-clone check catches TOCTOU getter');

    assert.equal(typeof core.jsonText({ nodes: mkSparse(0xffffffff, cardA), views: [] }), 'string');
    assert.equal(typeof core.textOf(mkSparse(0xffffffff, cardA)), 'string');

    // Bundle + bundleAll APIs handle sparse & huge Proxy arrays without hanging or throwing unexpectedly
    const flowEdge = { id: 'e', from: 'a', to: 'b', kind: 'flow' };
    const baseValid = { schemaVersion: 2, nodes: [cardA, cardB], edges: [flowEdge], views: [{ id: 'v', nodeIds: ['a', 'b'] }] };
    for (const badNodes of [
      mkSparse(0xffffffff, cardA),
      mkSparse(1e7, cardA),
      mkSparse(1e6),
      mkSparse(0xffffffff, undefined, cardA),
      mkProxy(1e9, cardA),
    ]) {
      const mBad = { schemaVersion: 2, nodes: badNodes, edges: mkSparse(0xffffffff, edgeA), views: [{ id: 'v', nodeIds: ['a'] }] };
      const mFlowWithSparseExtra = { ...baseValid, extra: badNodes };
      for (const api of [bundle, bundleAll]) {
        assert.ok(Array.isArray(api.validate(mBad)));
        assert.ok(Array.isArray(api.rules(mBad)));
        assert.equal(typeof api.describe(mBad, 'v'), 'string');
        assert.equal(typeof api.diff(mBad, baseValid), 'object');
        assert.equal(typeof api.drift(mBad, baseValid), 'object');
        assert.equal(typeof api.layout(mBad, 'v'), 'object');
        assert.ok(Array.isArray(api.check(mBad, 'v')));
        assert.equal(typeof api.paths(mBad, 'v', 'a', 'b'), 'object');
        assert.equal(typeof api.reach(mBad, 'v', 'a'), 'object');
        assert.equal(typeof api.critical(mBad, 'v'), 'object');
        assert.equal(typeof api.whatIf(mBad, 'v', { remove: ['a'] }), 'object');
        assert.throws(() => api.apply(mBad, [{ op: 'delete', id: 'a' }]), /is not an element/);
        assert.equal(typeof api.apply(mBad, [{ op: 'add', element: { id: 'x', type: 'map.Card', label: 'X' } }]), 'object');
        assert.ok(Array.isArray(api.references(mBad, 'a')));
        assert.throws(() => api.storyFromFlow(mBad, 'v'), /has no main flow/);
        assert.equal(typeof api.storyFromFlow(mFlowWithSparseExtra, 'v'), 'object');
        assert.equal(typeof api.storyFromDiff(mBad, baseValid, 'v'), 'object');
      }
    }

    // Sibling entrypoints guarding args before arrayification / copying
    assert.throws(() => applyMod.apply(baseValid, mkSparse(0xffffffff, { op: 'delete', id: 'a' })), /list of commands/);
    assert.equal(typeof applyMod.apply(baseValid, [{ op: 'add', element: { id: 'g', type: 'map.Group', label: 'G', members: mkSparse(0xffffffff, 'a') } }]), 'object');
    assert.equal(typeof insight.whatIf(baseValid, 'v', { remove: mkProxy(1e9, 'a') }), 'object');
    assert.equal(typeof insight.sequenceFromTrace(baseValid, mkProxy(1e9, { traceId: 't', spanId: 's', name: 'op' })), 'object');
    assert.equal(typeof insight.sequenceFromTrace(baseValid, mkSparse(0xffffffff, { traceId: 't', spanId: 's', name: 'op' })), 'object');
    assert.equal(typeof convert.sequenceFromSpans(mkProxy(1e9, { traceId: 't', spanId: 's', name: 'op' })), 'object');
    assert.throws(() => stories.storyFromFlow({ schemaVersion: 2, nodes: mkSparse(0xffffffff, cardA), edges: [], views: [{ id: 'v', nodeIds: ['a'] }] }, 'v'), /has no main flow/);
    assert.equal(typeof ctx.mapContext({ schemaVersion: 2, nodes: [cardA], edges: [], views: [] }, { expand: mkProxy(1e9, 'a') }), 'object');

    // Mermaid helpers and all 7 Mermaid writers handle huge sparse arrays cleanly
    assert.equal(typeof mf.mermaidTxt(mkSparse(0xffffffff, 'hello')), 'string');
    for (const [writer, diagram] of [
      [mSeq.writeMermaidSequence, 'uml.sequence'],
      [mCls.writeMermaidClass, 'uml.class'],
      [mSt.writeMermaidState, 'uml.state-machine'],
      [mEr.writeMermaidEr, 'er'],
      [mFl.writeMermaidFlowchart, 'flowchart'],
      [mRq.writeMermaidRequirement, null],
      [mMm.writeMermaidMindmap, 'mindmap'],
    ]) {
      const mMer = {
        schemaVersion: 2,
        nodes: mkSparse(0xffffffff, cardA),
        edges: mkSparse(1e7, edgeA),
        views: diagram ? [{ id: 'v', diagram, nodeIds: [] }] : mkSparse(0xffffffff, { id: 'v', nodeIds: [] }),
      };
      const out = writer(mMer, diagram ? 'v' : undefined);
      assert.equal(typeof out, 'string');
    }

    // Normal small holey sparse arrays still validate cleanly
    const holeyOk = { schemaVersion: 2, nodes: [cardA, , cardB], edges: [], views: [{ id: 'v', nodeIds: ['a', 'b'] }] };
    assert.equal(core.unreadable(holeyOk).paths.length, 0);
    assert.deepEqual(bundle.validate(holeyOk), []);
  `;
  const run = spawnSync(process.execPath, ['--input-type=module', '-e', child, rootUrl], { timeout: 6000, encoding: 'utf8' });
  assert.equal(run.status, 0, `sparse guard failed (status=${run.status}, signal=${run.signal}, err=${run.error?.message}):\n${run.stderr}`);
});

test('sparse Proxy arrays > 65,536 holes are rejected across core helpers, diff/canon, validate, and Mermaid writers (audit 94 [16])', async () => {
  const { spawnSync } = await import('node:child_process');
  const rootUrl = new URL('..', import.meta.url).href;
  const child = `
    import assert from 'node:assert/strict';
    const root = process.argv[1];
    const [bundle, bundleAll, core, diffMod, mf, mSeq, mCls, mSt, mEr, mFl, mRq, mMm] = await Promise.all([
      import(new URL('lib/umlimator.js', root).href),
      import(new URL('lib/umlimator-all.js', root).href),
      import(new URL('src/core/model.js', root).href),
      import(new URL('src/map/diff.js', root).href),
      import(new URL('src/readers/mermaid-front.js', root).href),
      import(new URL('src/readers/mermaid-sequence.js', root).href),
      import(new URL('src/readers/mermaid-class.js', root).href),
      import(new URL('src/readers/mermaid-state.js', root).href),
      import(new URL('src/readers/mermaid-er.js', root).href),
      import(new URL('src/readers/mermaid-flowchart.js', root).href),
      import(new URL('src/readers/mermaid-requirement.js', root).href),
      import(new URL('src/readers/mermaid-mindmap.js', root).href),
    ]);

    const mkSparse = (n, ...at) => {
      const a = [];
      a.length = n;
      for (const [i, v] of at) a[i] = v;
      return a;
    };
    const mkProxy = (n, keys = ['length'], ...at) => new Proxy(mkSparse(n, ...at), { ownKeys: () => keys });

    const sp = mkProxy(1_000_000);
    const spWith0 = mkProxy(1_000_000, ['0', 'length'], [0, { id: 'x' }]);
    const spTail = mkProxy(1_000_000, ['999999', 'length'], [999999, { id: 'x' }]);

    // 1) Boundary parity (65,536 holes allowed, 65,537 holes rejected) + non-index string keys + dense hidden Proxy
    assert.equal(core.tooBigList(mkProxy(65536)), false);
    assert.equal(core.tooBigList(mkProxy(65537)), true);
    assert.equal(core.tooBigList(mkProxy(65537, ['0', 'length'], [0, 'x'])), false);
    const denseTransparent = new Proxy(Array.from({ length: 70_000 }, (_, i) => i), {});
    assert.equal(core.tooBigList(denseTransparent), false);
    assert.equal(core.tooBigList(mkProxy(65537, ['length'], [0, 'x'])), true);
    assert.equal(core.tooBigList(mkProxy(65538, ['0', 'length'], [0, 'x'])), true);
    assert.equal(core.tooBigList(sp), true);
    assert.equal(core.tooBigList(spWith0), true);
    assert.equal(core.tooBigList(spTail), true);

    const strKeys = mkSparse(100_000);
    for (let i = 0; i < 40_000; i++) strKeys['k' + i] = 1;
    assert.equal(core.tooBigList(strKeys), true);
    assert.equal(core.tooBigList(new Proxy(strKeys, {})), true);

    // 2) hasBadList, unreadable, copyOf, jsonText, textOf, canon
    assert.equal(core.hasBadList({ a: sp }), true);
    const hiddenWrap = new Proxy([sp], {
      ownKeys: () => ['length'],
      getOwnPropertyDescriptor: (t, k) => (k === '0' ? undefined : Reflect.getOwnPropertyDescriptor(t, k)),
    });
    assert.equal(core.hasBadList({ a: hiddenWrap }), true);
    const stealthNode = new Proxy({ id: 'a', type: 'uml.Class' }, {
      ownKeys: () => ['id', 'type'],
      getOwnPropertyDescriptor: (t, k) => Reflect.getOwnPropertyDescriptor(t, k),
      get: (t, k, r) => (k === 'label' ? sp : Reflect.get(t, k, r)),
    });
    assert.equal(core.hasBadList({ nodes: [stealthNode] }), true);

    const mTwoBad = {
      schemaVersion: 2,
      nodes: [{ id: 'a', type: 'uml.Class', label: 'A', extra: sp }, { id: 'b', type: 'uml.Class', label: { toString: 1 } }],
      views: [{ id: 'v', diagram: 'uml.class', nodeIds: ['a', 'b'] }],
    };
    const uTwo = core.unreadable(mTwoBad);
    assert.deepEqual(uTwo.paths, ['nodes[0].extra', 'nodes[1].label']);
    assert.equal(core.hasBadList(uTwo.model), false);
    assert.equal(core.hasBadList(core.copyOf(mTwoBad)), false);

    assert.equal(core.jsonText(sp), '[unreadable]');
    assert.equal(core.jsonText({ a: sp }), '[unreadable]');
    assert.equal(core.textOf(sp), 'undefined');

    const amp = new Proxy([], {
      get: (t, k, r) => (k === 'length' ? 1_000_000 : /^\\d+$/.test(String(k)) ? 0 : Reflect.get(t, k, r)),
      has: (t, k) => (/^\\d+$/.test(String(k)) ? true : Reflect.has(t, k)),
      ownKeys: () => ['length'],
    });
    assert.equal(core.jsonText(amp), '[unreadable]');
    assert.equal(mf.mermaidTxt(amp), '[object Array]');
    assert.equal(mf.mermaidSaid(amp), '[unreadable]');

    const toJsonHost = { toJSON() { return sp; } };
    assert.equal(core.canon(toJsonHost), core.canonDeep(toJsonHost));
    assert.equal(core.jsonText(toJsonHost), '[unreadable]');

    // 3) k=200 shared references to sparseProxy do not amplify or OOM in validate, diff, apply, or Mermaid writers
    const nodes200 = Array.from({ length: 200 }, (_, i) => ({ id: 'c' + i, type: 'uml.Class', label: sp, extra: sp }));
    const m200 = { schemaVersion: 2, nodes: nodes200, edges: [], views: [{ id: 'v', diagram: 'uml.class', nodeIds: nodes200.map(n => n.id) }] };
    const mOther = { schemaVersion: 2, nodes: [{ id: 'c0', type: 'uml.Class', label: 'C0' }], edges: [], views: [{ id: 'v', diagram: 'uml.class', nodeIds: ['c0'] }] };

    for (const api of [bundle, bundleAll]) {
      const ps = api.validate(m200);
      assert.ok(ps.some(p => p.path === 'nodes[0].label'));
      assert.ok(JSON.stringify(ps).length < 10000);
      const d = api.diff(m200, mOther);
      assert.ok(Array.isArray(d.summary));
      const ap = api.apply(m200, [{ op: 'add', element: { id: 'x', type: 'uml.Class', label: 'X', extra: sp } }]);
      assert.equal(core.hasBadList(ap), false);
      assert.ok(Array.isArray(api.references(m200, 'c0')));
      assert.equal(typeof api.describe(m200, 'v'), 'string');
      assert.equal(typeof api.layout(m200, 'v'), 'object');
      assert.ok(Array.isArray(api.check(m200, 'v')));
    }
    assert.deepEqual(diffMod.diff(
      { schemaVersion: 2, nodes: [{ id: 'a', label: 'A', extra: sp }], views: [{ id: 'v', nodeIds: ['a'] }] },
      { schemaVersion: 2, nodes: [{ id: 'a', label: 'A2', extra: sp }], views: [{ id: 'v', nodeIds: ['a'] }] }
    ).summary, ['renames A to A2']);

    for (const [writer, diagram, type] of [
      [mCls.writeMermaidClass, 'uml.class', 'uml.Class'],
      [mSeq.writeMermaidSequence, 'uml.sequence', 'uml.Lifeline'],
      [mSt.writeMermaidState, 'uml.state-machine', 'uml.State'],
      [mEr.writeMermaidEr, 'er', 'er.Entity'],
      [mFl.writeMermaidFlowchart, 'flowchart', 'flow.Process'],
      [mRq.writeMermaidRequirement, 'sysml.requirement', 'sysml.Requirement'],
      [mMm.writeMermaidMindmap, 'mindmap', 'mindmap.Topic'],
    ]) {
      const mm = { schemaVersion: 2, nodes: nodes200.map(n => ({ ...n, type })), edges: [], views: [{ id: 'v', diagram, nodeIds: nodes200.map(n => n.id) }] };
      const out = writer(mm, 'v');
      assert.equal(typeof out, 'string');
      assert.ok(out.length < 50000, diagram + ' amplified len=' + out.length);
    }
  `;
  const run = spawnSync(process.execPath, ['--max-old-space-size=256', '--input-type=module', '-e', child, rootUrl], { timeout: 6000, encoding: 'utf8' });
  assert.equal(run.status, 0, `sparse proxy guard failed (status=${run.status}, signal=${run.signal}, err=${run.error?.message}):\n${run.stderr}`);
});
