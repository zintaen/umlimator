// A model is untrusted input (SECURITY.md): a card's geometry from the model (w, h, a view's nodeOverrides, a name tag) never
// reaches the markup as written. Audit cf1: a string w or h, or a tag object on a map card, was written into the card's
// rect, path and circle attributes as it was, and a page of such a model ran its script. Layout takes w and h only as finite
// positive numbers (else the default) and lays a map card's name tag out itself; svgOf, cardLook and the canvas's own marks
// write each card's numbers through num(). Drives the real code: every family's sources, laid out and drawn by mapContext.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

// every source, so every typed family is registered as lib/umlimator-all.js registers it
const src = new URL('../src/', import.meta.url);
for (const f of readdirSync(src, { recursive: true }).filter(f => f.endsWith('.js')).map(f => f.replaceAll('\\', '/')).sort()) await import(new URL(f, src));
const { mapContext } = await import('../src/map/context.js');

const read = p => JSON.parse(readFileSync(new URL(p, import.meta.url)));
// breaks out of an attribute and opens an element of its own
const P = '9" data-probe="1"><zz-probe a="', SCRIPT = '120"><script>alert(1)</script><x a="';
const bad = mk => /data-probe="1"|<zz-probe|<script|onmouseover=|onerror=/i.exec(mk);
const drawAll = (m, only = null) => { const c = mapContext(m), out = [];
  for (const v of m.views) if (v && typeof v.id === 'string' && (!only || only(v))) out.push([v.id, c.buildView(v.id).markup]);
  return out; };
const clean = (m, what) => { for (const [vid, mk] of drawAll(m)) { const hit = bad(mk); assert.equal(hit, null, `${what}, view ${vid}: ${hit && mk.slice(Math.max(0, hit.index - 120), hit.index + 40)}`); } };

const two = a => ({ schemaVersion: 2, title: 't', nodes: [{ id: 'a', label: 'A', ...a }, { id: 'b', label: 'B' }], edges: [{ id: 'e1', from: 'a', to: 'b', label: 'x' }], views: [{ id: 'v', title: 'V', nodeIds: ['a', 'b'] }] });

test('a map card: a tag, w or h from the model never reaches an attribute, and draws as the card with none', () => {
  const plain = drawAll(two({}))[0][1];
  const cases = {
    tag: two({ tag: { x: '0" onmouseover="alert(1)" data-probe="1', y: 0, w: 10, h: 10, text: 't' } }),
    tagImg: two({ tag: { x: '0"/><img src=x onerror="document.title=1"><x y="', y: 0, w: 10, h: 10, text: 't' } }),
    w: two({ w: '120" data-probe="1' }), h: two({ h: '64" data-probe="1' }),
    nan: two({ w: NaN, h: Infinity }), negative: two({ w: -5, h: 0 }),
    override: Object.assign(two({}), { views: [{ id: 'v', title: 'V', nodeIds: ['a', 'b'], nodeOverrides: { a: { w: SCRIPT } } }] }),
    overrideTag: Object.assign(two({}), { views: [{ id: 'v', title: 'V', nodeIds: ['a', 'b'], nodeOverrides: { a: { tag: { x: P, y: P, w: P, h: P, text: 't' } } } }] }),
  };
  for (const [k, m] of Object.entries(cases)) { const mk = drawAll(m)[0][1];
    assert.equal(bad(mk), null, k); assert.doesNotMatch(mk, /NaN|undefined|Infinity/, k);
    assert.equal(mk.replace(/\bg\d+\b/g, 'g#'), plain.replace(/\bg\d+\b/g, 'g#'), `${k}: the card draws as one with no such field`); }
  // every shape, its details too (shapes.js det)
  for (const shape of ['person', 'browser', 'window', 'terminal', 'mobile', 'cylinder', 'pipe', 'document', 'hexagon', 'robot', 'folder', 'node']) {
    const mk = drawAll(two({ shape, w: '120" data-probe="1', h: '64" data-probe="1', tag: { x: P, y: P, w: P, h: P } }))[0][1];
    assert.equal(bad(mk), null, shape); assert.doesNotMatch(mk, /NaN|undefined/, shape); }
  // a card laid out with an author still gets layout's own name tag, at numbers
  const m = two({ author: 'ann', tag: { x: P, y: P, w: P, h: P, text: 'forged' } }); m.authors = { ann: { name: 'Ann' } };
  const mk = drawAll(m)[0][1]; assert.equal(bad(mk), null); assert.match(mk, /class="ntag-tx"[^>]*>@ann</); assert.doesNotMatch(mk, /forged/);
  // a number keeps its place: a model's own w is what the card is drawn at
  assert.match(drawAll(two({ w: 222 }))[0][1], /<rect x="[\d.-]+" y="[\d.-]+" width="222" height="[\d.]+"[^>]*class="n-mask"/);
});

test('every typed family: w, h and a tag on every element and in every view\'s nodeOverrides never reach an attribute', () => {
  const m = read('./fixtures/integration.json');
  const fams = new Set(m.views.map(v => String(v.diagram ?? 'map').split('.')[0]));
  for (const f of ['map', 'uml', 'c4', 'bpmn', 'sysml', 'aws', 'azure', 'gcp', 'dfd', 'er', 'flowchart', 'mindmap']) assert.ok(fams.has(f), f); // the fixture holds each family
  const put = o => { if (Array.isArray(o)) o.forEach(put); else if (o && typeof o === 'object') { Object.values(o).forEach(put); if (typeof o.id === 'string') Object.assign(o, { w: P, h: P, tag: { x: P, y: P, w: P, h: P, text: 't' } }); } };
  const mm = structuredClone(m); put(mm.nodes); put(mm.edges);
  mm.views.forEach(v => { v.nodeOverrides = Object.fromEntries((Array.isArray(v.nodeIds) ? v.nodeIds : mm.nodes.map(n => n.id)).map(id => [id, { w: SCRIPT, h: P, tag: { x: P, y: P, w: P, h: P } }])); });
  clean(mm, 'geometry on every element');
});

test('fuzz: every number in a model of every family, and each geometry field, as an attribute breakout', () => {
  const m = read('./fixtures/integration.json');
  const keys = new Set(['w', 'h', 'x', 'y', 'col', 'row', 'width', 'height']);
  const walk = o => { if (Array.isArray(o)) o.forEach(walk); else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) { if (typeof v === 'number' && k !== 'schemaVersion') keys.add(k); walk(v); } };
  walk(m); assert.ok(keys.size > 12, [...keys].join());
  // key: every number of that name, and that field on every element of the model and of each view (nodeOverrides too); '*': all at once
  const set = (o, key, top = true) => { if (Array.isArray(o)) return o.map(x => set(x, key, false)); if (!o || typeof o !== 'object') return o;
    const r = {}; for (const [k, v] of Object.entries(o)) r[k] = typeof v === 'number' && k !== 'schemaVersion' && (key === '*' || k === key) ? P : set(v, key, false);
    if (!top && key !== '*' && typeof o.id === 'string' && !(key in o)) r[key] = P; return r; };
  for (const key of ['*', ...keys]) { const mm = set(m, key);
    if (key !== '*') mm.views.forEach(v => { v.nodeOverrides = Object.fromEntries((Array.isArray(v.nodeIds) ? v.nodeIds : []).map(id => [id, { [key]: P }])); });
    clean(mm, `field ${key}`); }
});

test('audit 77: a huge finite w or h (1e308) lays out, held at CARD_MAX, and validate() says so; huge and tiny numbers in every geometry field of every family throw nothing', async () => {
  const { layout } = await import('../src/map/api.js');
  const { validate } = await import('../src/map/validate.js');
  const { CARD_MAX } = await import('../src/layout/layered.js');
  // the finding: three cards, two lines into one (bestFlow's ways), a card w of 1e306 or more scored NaN and no way was kept
  for (const [w, at] of [[1e308, 'card'], [1e306, 'card'], [1e308, 'override'], [Number.MAX_VALUE, 'card']]) {
    const m = { schemaVersion: 2, nodes: [{ id: 'a' }, { id: 'b', ...(at === 'card' ? { w } : {}) }, { id: 'c' }], edges: [{ id: 'e0', from: 'a', to: 'c' }, { id: 'e1', from: 'b', to: 'c' }],
      views: [{ id: 'v', nodeIds: ['a', 'b', 'c'], ...(at === 'override' ? { nodeOverrides: { b: { w } } } : {}) }] };
    const g = layout(m, 'v'), b = g.nodes.find(n => n.id === 'b');
    assert.equal(b.w, CARD_MAX, `${at} w ${w}`); assert.ok(g.nodes.every(n => Number.isFinite(n.x) && Number.isFinite(n.y)), `${at} w ${w}`);
    assert.ok(validate(m).some(p => p.level === 'warning' && /\.w$/.test(p.path) && p.message.includes(`over ${CARD_MAX} px`)), `${at} w ${w}: validate() says it`); }
  // with a pin on another card (the finding's other message), and a huge h beside (a map card's height is layout's own)
  const pinned = { schemaVersion: 2, nodes: [{ id: 'a', h: 1e308 }, { id: 'b', w: 1e308 }, { id: 'c' }], edges: [{ id: 'e0', from: 'a', to: 'c' }, { id: 'e1', from: 'b', to: 'c' }], views: [{ id: 'v', nodeIds: ['a', 'b', 'c'], layout: { c: [2, 0] } }] };
  assert.equal(layout(pinned, 'v').nodes.find(n => n.id === 'b').w, CARD_MAX);
  // a size within the cap is the card's own, and validate() is silent about it
  const fine = { schemaVersion: 2, nodes: [{ id: 'a' }, { id: 'b', w: 900 }, { id: 'c' }], edges: [{ id: 'e0', from: 'a', to: 'c' }, { id: 'e1', from: 'b', to: 'c' }], views: [{ id: 'v', nodeIds: ['a', 'b', 'c'] }] };
  assert.equal(layout(fine, 'v').nodes.find(n => n.id === 'b').w, 900); assert.deepEqual(validate(fine).filter(p => /\.w$/.test(p.path)), []);
  // fuzz: each geometry field, and every number at once, huge and tiny, on every element and in every view's nodeOverrides and pins
  const m = read('./fixtures/integration.json');
  const set = (o, key, P, top = true) => { if (Array.isArray(o)) return o.map(x => set(x, key, P, false)); if (!o || typeof o !== 'object') return o;
    const r = {}; for (const [k, v] of Object.entries(o)) r[k] = typeof v === 'number' && k !== 'schemaVersion' && (key === '*' || k === key) ? P : set(v, key, P, false);
    if (!top && key !== '*' && typeof o.id === 'string' && !(key in o)) r[key] = P; return r; };
  for (const P of [1e308, 5e-324]) for (const key of ['*', 'w', 'h', 'x', 'y', 'gap', 'rgap', 'nodeH']) { const mm = set(m, key, P);
    if (key !== '*') mm.views.forEach(v => { v.nodeOverrides = Object.fromEntries((Array.isArray(v.nodeIds) ? v.nodeIds : []).map(id => [id, { [key]: P }])); if (v.layout) v.layout = Object.fromEntries(Object.keys(v.layout).map(k => [k, [P, P]])); });
    const c = mapContext(mm);
    for (const v of mm.views) { let out; assert.doesNotThrow(() => { out = c.buildView(v.id); }, `${key} ${P}, view ${v.id}`); assert.ok(out && out.markup, `${key} ${P}, view ${v.id}`); } }
});

// audit 78: audit 77's warning said "drawn as 100000" of a map card's h and a typed card's w and h, which the drawing never uses
// (a map card's height is the layout's, a typed card's size its type's). It is said of a w a map view draws only: the card's own
// on a map view, or a map view's override
test('audit 78: validate() says a w over CARD_MAX is held only where a map draws it, and nothing of a map card\'s h or a typed card\'s size', async () => {
  const { layout } = await import('../src/map/api.js');
  const { validate } = await import('../src/map/validate.js');
  const { CARD_MAX } = await import('../src/layout/layered.js');
  await import('../src/map/typed.js'); await import('../src/uml/class.js');
  const big = 2 * CARD_MAX, said = m => validate(m).filter(p => /\.(w|h)$/.test(p.path)).map(p => `${p.path}: ${p.message}`);
  const map = { schemaVersion: 2, nodes: [{ id: 'a', h: big }, { id: 'b', w: big }], edges: [{ id: 'e', from: 'a', to: 'b' }], views: [{ id: 'v', nodeIds: ['a', 'b'] }] };
  assert.notEqual(layout(map, 'v').nodes.find(n => n.id === 'a').h, CARD_MAX, 'a map card\'s h is the layout\'s');
  assert.deepEqual(said(map), [`nodes[1].w: w ${big} is over ${CARD_MAX} px: drawn as ${CARD_MAX}`]);
  const cls = { schemaVersion: 2, nodes: [{ id: 'a', type: 'uml.Class', label: 'A', w: big, h: big }, { id: 'b', type: 'uml.Class', label: 'B' }], edges: [], views: [{ id: 'v', diagram: 'uml.class', nodeIds: ['a', 'b'] }] };
  const a = layout(cls, 'v').nodes.find(n => n.id === 'a');
  assert.ok(a.w < CARD_MAX && a.h < CARD_MAX, 'a typed card is sized by its type');
  assert.deepEqual(said(cls), []);
  // the same card on a map view too: its w is drawn there, and said
  const both = structuredClone(cls); both.views.push({ id: 'm', diagram: 'map', nodeIds: ['a', 'b'] });
  assert.deepEqual(said(both), [`nodes[0].w: w ${big} is over ${CARD_MAX} px: drawn as ${CARD_MAX}`]);
  // a map view's override, and a map card in no view (drawn nowhere)
  const ov = { schemaVersion: 2, nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c', w: big }], edges: [], views: [{ id: 'v', nodeIds: ['a', 'b'], nodeOverrides: { a: { w: big, h: big } } }] };
  assert.deepEqual(said(ov), [`views[0].nodeOverrides.a.w: w ${big} is over ${CARD_MAX} px: drawn as ${CARD_MAX}`]);
  // a version-1 model: every view a map
  assert.deepEqual(said({ nodes: [{ id: 'a', w: big, h: big }], edges: [], views: [{ id: 'v', nodeIds: ['a'] }] }), [`nodes[0].w: w ${big} is over ${CARD_MAX} px: drawn as ${CARD_MAX}`]);
});

// audit 79 finding 0: audit 78 took the h warning off every map card, but a map card with a kind is drawn at its h (layoutPass
// size()), held at CARD_MAX; only a card with no kind (a script card) is drawn 42 high whatever h says. Said exactly where drawn
test('audit 79: validate() says an h over CARD_MAX is held where a map view draws it (a card with a kind, its own or a view\'s override), and nothing of a script card\'s or a typed card\'s h', async () => {
  const { layout } = await import('../src/map/api.js');
  const { validate } = await import('../src/map/validate.js');
  const { CARD_MAX } = await import('../src/layout/layered.js');
  await import('../src/map/typed.js'); await import('../src/uml/class.js');
  const big = 2 * CARD_MAX, said = m => validate(m).filter(p => /\.h$/.test(p.path)).map(p => `${p.path}: ${p.message}`), msg = `h ${big} is over ${CARD_MAX} px: drawn as ${CARD_MAX}`;
  const mk = (a, ov, sv = 1) => ({ schemaVersion: sv, nodes: [{ id: 'a', ...a }, { id: 'b', kind: 'service' }], edges: [{ id: 'e', from: 'a', to: 'b' }], views: [{ id: 'v', nodeIds: ['a', 'b'], ...(ov ? { nodeOverrides: { a: ov } } : {}) }] });
  for (const sv of [1, 2]) for (const [a, ov, h, path] of [
    [{ kind: 'service', h: big }, null, CARD_MAX, 'nodes[0].h'], [{ kind: 'database', h: 1e306 }, null, CARD_MAX, 'nodes[0].h'],
    [{ kind: 'service' }, { h: big }, CARD_MAX, 'views[0].nodeOverrides.a.h'], [{}, { kind: 'person', h: big }, CARD_MAX, 'views[0].nodeOverrides.a.h'],
    [{ h: big }, { kind: 'service' }, CARD_MAX, 'nodes[0].h'],
    [{ h: big }, null, 42, null], [{ kind: 'nonsense', h: big }, null, 42, null], [{ kind: 'service', h: big }, { kind: 'script' }, 42, null], [{}, { h: big }, 42, null],
    [{ kind: 'service', h: big }, { h: 300 }, 300, null], [{ kind: 'service', h: 500 }, null, 500, null]]) {
    const m = mk(a, ov, sv), at = layout(m, 'v').nodes.find(n => n.id === 'a').h, w = said(m);
    assert.equal(at, h, `v${sv} ${JSON.stringify([a, ov])}: drawn h`);
    assert.deepEqual(w, path ? [`${path}: ${msg.replace(String(big), String(path.startsWith('nodes') ? a.h : ov.h))}`] : [], `v${sv} ${JSON.stringify([a, ov])}: warned where drawn`); }
  // a typed card with a kind on a typed view only: its size is its type's, nothing said; on a map view too, said
  const cls = { schemaVersion: 2, nodes: [{ id: 'a', type: 'uml.Class', kind: 'service', label: 'A', h: big }, { id: 'b', type: 'uml.Class', label: 'B' }], edges: [], views: [{ id: 'v', diagram: 'uml.class', nodeIds: ['a', 'b'] }] };
  assert.ok(layout(cls, 'v').nodes.find(n => n.id === 'a').h < CARD_MAX); assert.deepEqual(said(cls), []);
  const both = structuredClone(cls); both.views.push({ id: 'm', diagram: 'map', nodeIds: ['a', 'b'] });
  assert.equal(layout(both, 'm').nodes.find(n => n.id === 'a').h, CARD_MAX); assert.deepEqual(said(both), [`nodes[0].h: ${msg}`]);
  // a card that only a view holds (views[i].nodes)
  const local = { schemaVersion: 1, nodes: [{ id: 'b', kind: 'service' }], edges: [], views: [{ id: 'v', nodeIds: ['a', 'b'], nodes: [{ id: 'a', kind: 'service', h: big }] }] };
  assert.deepEqual(said(local), [`views[0].nodes[0].h: ${msg}`]);
});

// audit 80 finding 0: a view that takes the hub plan (a subject, or one public, lane, verb or external card with three lines out)
// draws each card at its measured width and its row's height (context.js hubGeo), so a w or h over CARD_MAX there is not drawn:
// validate() asks the same planOf layout() does, and still says it of a plain view, an override there, or a card a plain view holds too
test('audit 80: validate() says nothing of a w or h over CARD_MAX that only a hub view holds, and still says it where a plain view draws it', async () => {
  const { layout } = await import('../src/map/api.js');
  const { validate } = await import('../src/map/validate.js');
  const { CARD_MAX } = await import('../src/layout/layered.js');
  const big = 2 * CARD_MAX, said = m => validate(m).filter(p => /\.(w|h)$/.test(p.path)).map(p => p.path);
  const mk = (a = {}, v = {}, more = []) => ({ nodes: [{ id: 'web', label: 'Web', kind: 'public' }, { id: 'a', label: 'Orders', kind: 'backend', ...a }, { id: 'b', label: 'Billing', kind: 'backend' }, { id: 'c', label: 'Shipping', kind: 'backend' }],
    edges: [{ from: 'web', to: 'a' }, { from: 'web', to: 'b' }, { from: 'web', to: 'c' }], views: [{ id: 'v', title: 'Hub', nodeIds: ['web', 'a', 'b', 'c'], ...v }, ...more] });
  const hub = mk({ w: big, h: big }), a = layout(hub, 'v').nodes.find(n => n.id === 'a');
  assert.ok(a.w < CARD_MAX && a.h < CARD_MAX, 'the hub view draws its own size');
  assert.deepEqual(said(hub), []);
  // the same card by a subject, a view's override, and a card only the hub view holds
  assert.deepEqual(said(mk({ w: big, h: big }, { subject: 'web' })), []);
  const ov = mk({}, { nodeOverrides: { a: { w: big, h: big } } }); assert.ok(layout(ov, 'v').nodes.find(n => n.id === 'a').w < CARD_MAX); assert.deepEqual(said(ov), []);
  const local = mk(); local.nodes.splice(1, 1); local.views[0].nodes = [{ id: 'a', label: 'Orders', kind: 'backend', w: big, h: big }]; assert.deepEqual(said(local), []);
  // not a hub: a box, a main flow, a process or flow arrangement, two lines out only; the size is drawn and said
  for (const v of [{ containers: [{ id: 'bx', label: 'Box', nodeIds: ['b', 'c'] }] }, { render: 'process' }, { arrange: 'flow' }]) {
    const m = mk({ w: big, h: big }, v), d = layout(m, 'v').nodes.find(n => n.id === 'a');
    assert.equal(d.w, CARD_MAX, JSON.stringify(v)); assert.deepEqual(said(m), ['nodes[1].w', 'nodes[1].h'], JSON.stringify(v)); }
  const two = mk({ w: big, h: big }); two.edges.pop(); assert.deepEqual(said(two), ['nodes[1].w', 'nodes[1].h']);
  // the card in a plain view as well: drawn there, said once; an override in the plain view said at the override
  assert.deepEqual(said(mk({ w: big, h: big }, {}, [{ id: 'p', title: 'Plain', nodeIds: ['a', 'b'] }])), ['nodes[1].w', 'nodes[1].h']);
  assert.deepEqual(said(mk({}, {}, [{ id: 'p', title: 'Plain', nodeIds: ['a', 'b'], nodeOverrides: { a: { w: big, h: big } } }])), ['views[1].nodeOverrides.a.w', 'views[1].nodeOverrides.a.h']);
});

// minimal DOM shim for Node tests driving render() and mountPage() without globalThis.CSS (jsdom < 30 / test DOMs)
function withDomShim(fn) {
  const saved = Object.fromEntries(['CSS', 'CSSStyleSheet', 'requestAnimationFrame', 'cancelAnimationFrame', 'document', 'window', 'HTMLElement', 'getComputedStyle', 'location', 'history', 'localStorage', 'matchMedia', 'innerWidth', 'addEventListener', 'removeEventListener']
    .map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  const listeners = (m => ({
    addEventListener(t, cb, o) { const c = typeof o === 'boolean' ? o : !!(o && o.capture); (m[t] ||= []).push({ cb, c }); },
    removeEventListener(t, cb, o) { const c = typeof o === 'boolean' ? o : !!(o && o.capture); m[t] = (m[t] || []).filter(x => x.cb !== cb || x.c !== c); },
    dispatchEvent(e) { e.target ||= this; e.composedPath ||= () => [this]; for (const x of [...(m[e.type] || [])]) x.cb.call(this, e); return !e.defaultPrevented; },
  }));
  const doc = { body: null, documentElement: null, title: '', activeElement: null, defaultView: globalThis,
    createElement: t => new Elem(t), createElementNS: (ns, t) => new Elem(t, ns),
    getElementById: id => doc.body.querySelector('#' + id), ...listeners({}) };
  const VOID = new Set(['path', 'rect', 'line', 'circle', 'polygon', 'polyline', 'input', 'hr', 'img', 'br', 'i', 'use']);
  const parseHTML = h => {
    const root = new Elem('div'), st = [root];
    const unesc = s => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
    for (const m of String(h).matchAll(/<\/?([A-Za-z][A-Za-z0-9:-]*)([^>]*?)(\/?)>/g)) {
      if (m[0].startsWith('</')) { if (st.length > 1) st.pop(); continue; }
      const el = new Elem(m[1]);
      for (const a of m[2].matchAll(/([A-Za-z0-9:-]+)\s*=\s*"([^"]*)"/g)) el.setAttribute(a[1], unesc(a[2]));
      st[st.length - 1].appendChild(el);
      if (!m[3] && !VOID.has(m[1].toLowerCase())) st.push(el);
    }
    return root.children;
  };
  class ClassList { constructor() { this.s = new Set(); } add(...xs) { xs.forEach(x => this.s.add(x)); } remove(...xs) { xs.forEach(x => this.s.delete(x)); }
    toggle(x, f) { const on = f !== undefined ? !!f : !this.s.has(x); on ? this.s.add(x) : this.s.delete(x); return on; } contains(x) { return this.s.has(x); } }
  class Elem {
    constructor(t, ns = null) {
      this.tagName = String(t).toUpperCase(); this.namespaceURI = ns; this.ownerDocument = doc; this.attrs = new Map();
      this.children = []; this.parentNode = null; this.classList = new ClassList(); this.dataset = {}; this.shadowRoot = null;
      this._text = ''; this._html = ''; this.clientWidth = 800; this.clientHeight = 600; this.offsetLeft = 0; this.offsetWidth = 100; this.offsetHeight = 30;
      this.style = { cssText: '', setProperty() {}, removeProperty() {}, getPropertyValue: () => '' };
      Object.assign(this, listeners({}));
    }
    getContext() { return null; }
    attachShadow() { const s = new Elem('#shadow'); s.host = this; s.activeElement = null; return (this.shadowRoot = s); }
    setAttribute(k, v) {
      this.attrs.set(k, String(v));
      if (k === 'id') this.id = String(v);
      if (k === 'class') this.classList.s = new Set(String(v).split(/\s+/).filter(Boolean));
      if (k.startsWith('data-')) this.dataset[k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = String(v);
    }
    getAttribute(k) { return this.attrs.get(k) ?? null; }
    removeAttribute(k) { this.attrs.delete(k); }
    get attributes() { return [...this.attrs.entries()].map(([name, value]) => ({ name, value })); }
    set className(v) { this.setAttribute('class', v); }
    get className() { return this.getAttribute('class') || ''; }
    set textContent(v) { this._text = String(v ?? ''); this.children = []; }
    get textContent() { return this._text + this.children.map(c => c.textContent).join(''); }
    set innerHTML(h) { this._html = String(h); this.children = []; parseHTML(h).forEach(c => this.appendChild(c)); }
    get innerHTML() { return this._html; }
    get firstChild() { return this.children[0] || null; }
    get firstElementChild() { return this.children[0] || null; }
    get lastElementChild() { return this.children.at(-1) || null; }
    get childNodes() { return this.children; }
    append(...xs) { xs.forEach(x => this.appendChild(x)); }
    appendChild(c) { if (c && typeof c !== 'string') { if (c.parentNode) c.remove(); c.parentNode = this; this.children.push(c); } return c; }
    insertBefore(c, ref) { if (!ref) return this.appendChild(c); const i = this.children.indexOf(ref); c.parentNode = this; this.children.splice(i < 0 ? 0 : i, 0, c); return c; }
    insertAdjacentHTML(pos, h) {
      const kids = parseHTML(h);
      if (pos === 'afterbegin') { kids.forEach(c => { c.parentNode = this; }); this.children.unshift(...kids); }
      else if (pos === 'beforeend') kids.forEach(c => this.appendChild(c));
      else if (pos === 'afterend' && this.parentNode) { const i = this.parentNode.children.indexOf(this); kids.forEach(c => { c.parentNode = this.parentNode; }); this.parentNode.children.splice(i + 1, 0, ...kids); }
    }
    remove() { if (!this.parentNode) return; this.parentNode.children = this.parentNode.children.filter(c => c !== this); this.parentNode = null; }
    replaceChildren(...xs) { this.children = []; xs.forEach(x => this.appendChild(x)); }
    after() {}
    closest(sel) { for (let p = this; p; p = p.parentNode) if (p.matches && p.matches(sel)) return p; return null; }
    contains(el) { return el === this || this.children.some(c => c.contains?.(el)); }
    getRootNode() { let p = this; while (p.parentNode) p = p.parentNode; return p; }
    cloneNode(deep) { const c = new Elem(this.tagName, this.namespaceURI); for (const [k, v] of this.attrs) c.setAttribute(k, v); if (deep) this.children.forEach(k => c.appendChild(k.cloneNode(true))); return c; }
    focus() { const r = this.getRootNode(); r.activeElement = this; }
    getBoundingClientRect() { return { left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600 }; }
    getBBox() { return { x: 0, y: 0, width: 100, height: 40 }; }
    matches(sel) {
      return sel.split(',').some(p => {
        p = p.trim(); if (!p || p.includes('CSS.escape')) return false;
        const cls = [...p.matchAll(/\.([A-Za-z0-9_-]+)/g)].map(m => m[1]);
        const attrs = [...p.matchAll(/\[([^=\]]+)(?:="([^"]*)")?\]/g)];
        const tag = p.match(/^[A-Za-z][A-Za-z0-9-]*/)?.[0], id = p.match(/#([A-Za-z0-9_-]+)/)?.[1];
        return (!tag || this.tagName === tag.toUpperCase()) && (!id || this.id === id)
          && cls.every(c => this.classList.contains(c)) && attrs.every(([, k, v]) => v !== undefined ? this.getAttribute(k) === v : this.attrs.has(k));
      });
    }
    querySelectorAll(sel) {
      const part = sel.split(',').map(p => p.trim()).join(','), out = [];
      const walk = n => { for (const c of n.children) { if (c.matches(part)) out.push(c); walk(c); } };
      walk(this); return out;
    }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  }
  doc.body = new Elem('body'); doc.documentElement = new Elem('html');
  Object.assign(globalThis, {
    CSS: undefined, CSSStyleSheet: class { replaceSync() {} }, requestAnimationFrame: () => 1, cancelAnimationFrame: () => {},
    document: doc, window: globalThis, HTMLElement: Elem, getComputedStyle: () => ({ backgroundColor: '#fff', fontFamily: 'sans-serif', getPropertyValue: () => '' }),
    location: { href: 'http://localhost/', search: '', hash: '', pathname: '/' }, history: { replaceState() {}, pushState() {} },
    localStorage: { getItem: () => null, setItem() {} }, matchMedia: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }), innerWidth: 1440,
    addEventListener() {}, removeEventListener() {},
  });
  return Promise.resolve(fn(doc)).finally(() => {
    for (const [k, d] of Object.entries(saved)) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; }
  });
}

// audit 82 finding 1: render() must not call global CSS.escape() (absent in jsdom / test DOMs)
test('audit 82: render() select(container), update() ease, setView() flash and drag highlight work without CSS.escape', async () => {
  const { render } = await import('../lib/umlimator-all.js');
  await withDomShim(async (doc) => {
    const boxId = 'box"1[a]', nodeId = 'n"a\\b';
    const m1 = { schemaVersion: 2, nodes: [{ id: nodeId, label: 'A', opensView: 'child' }, { id: 'c', label: 'C' }],
      views: [{ id: 'v', nodeIds: [nodeId], containers: [{ id: boxId, label: 'Box', nodeIds: [nodeId] }] }, { id: 'child', parent: 'v', nodeIds: ['c'] }] };
    const m2 = { schemaVersion: 2, nodes: [{ id: nodeId, label: 'A', opensView: 'child' }, { id: 'b', label: 'B' }, { id: 'c', label: 'C' }],
      views: [{ id: 'v', nodeIds: [nodeId, 'b'], containers: [{ id: boxId, label: 'Box', nodeIds: [nodeId] }] }, { id: 'child', parent: 'v', nodeIds: ['c'] }] };
    const m3 = { schemaVersion: 2, nodes: [{ id: 'b', label: 'B' }], views: [{ id: 'v', nodeIds: ['b'] }] };
    const host = doc.createElement('div'); doc.body.appendChild(host);
    const h = render(host, m1, { view: 'v', editable: true });
    const sr = host.firstElementChild.shadowRoot, stage = sr.querySelector('.stage');
    h.select({ type: 'container', id: boxId, view: 'v' });
    assert.deepEqual(h.selection, { type: 'container', id: boxId, view: 'v' });
    assert.ok(sr.querySelector('.family').classList.contains('sel'));
    // easeIn() adds and removes nodes across SVG swaps
    globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
    assert.doesNotThrow(() => h.update(m2));
    assert.doesNotThrow(() => h.update(m3));
    // setView() into child and back out triggers flash(back.id)
    globalThis.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });
    h.update(m1);
    assert.equal(await h.setView('child'), true);
    assert.equal(await h.setView('v'), true);
    assert.ok(sr.querySelector('.node').classList.contains('flash'));
    // pointermove drag over container highlights .um-target without CSS.escape
    const node = sr.querySelector('.node'), fam = sr.querySelector('.family');
    stage.dispatchEvent({ type: 'pointerdown', button: 0, altKey: false, pointerId: 1, clientX: 400, clientY: 300, target: node, preventDefault() {} });
    stage.dispatchEvent({ type: 'pointermove', pointerId: 1, clientX: 412, clientY: 300, target: stage });
    assert.ok(fam.classList.contains('um-target'));
    h.destroy();
  });
});

// audit 82 findings 0 & 30: mountPage() options.docs rejects script/data URIs obfuscated with tabs, newlines or C0 controls
test('audit 82: mountPage() options.docs drops obfuscated javascript:, data: and vbscript: URLs and keeps safe ones', async () => {
  const { mountPage } = await import('../lib/umlimator-all.js');
  const model = { schemaVersion: 2, nodes: [{ id: 'a', label: 'A' }], views: [{ id: 'v', nodeIds: ['a'] }] };
  await withDomShim((doc) => {
    for (const bad of ['javascript:alert(1)', 'java\tscript:alert(1)', 'java\nscript:alert(1)', 'java\rscript:alert(1)',
      '\x01javascript:alert(1)', '\vjavascript:alert(1)', 'data\t:text/html,<script>', 'vb\tscript:void(0)', 'java\x01script:alert(1)', 'x:alert(1)', ' \t\n ']) {
      const el = doc.createElement('div'); doc.body.appendChild(el);
      const mp = mountPage(el, model, { instant: true, docs: bad });
      assert.equal(el.querySelector('#m-docs'), null, `must drop ${JSON.stringify(bad)}`);
      mp.destroy(); el.remove();
    }
    for (const [given, want] of [['../types/uml-class.html', '../types/uml-class.html'], ['  https://example.com/docs  ', 'https://example.com/docs'], ['mailto:docs@example.com', 'mailto:docs@example.com']]) {
      const el = doc.createElement('div'); doc.body.appendChild(el);
      const mp = mountPage(el, model, { instant: true, docs: given });
      assert.equal(el.querySelector('#m-docs')?.getAttribute('href'), want, `must keep ${given}`);
      mp.destroy(); el.remove();
    }
  });
});

// audit 91 finding 2: render().update() withPlaces()/viewIn() must guard null/primitive/array views, non-array nodeIds, and non-object layout maps
test('audit 91 [2]: render().update() survives non-object views, non-array nodeIds and bad layout maps in withPlaces()', async () => {
  const { render: renderCore } = await import('../lib/umlimator.js');
  const { render: renderAll } = await import('../lib/umlimator-all.js');
  for (const [tag, renderFn] of [['core', renderCore], ['all', renderAll]]) {
    await withDomShim(async (doc) => {
      const mValid = {
        title: 'T',
        nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }],
        edges: [{ id: 'e1', from: 'a', to: 'b' }],
        views: [{ id: 'v1', nodeIds: ['a', 'b'], layout: { a: [1, 1] } }],
      };
      const host = doc.createElement('div'); doc.body.appendChild(host);
      const h = renderFn(host, mValid, { view: 'v1' });
      const sr = host.firstElementChild.shadowRoot;
      assert.equal(h.view, 'v1', `${tag}: initial view`);

      // Mixed invalid view entries + non-object layout before/after
      assert.doesNotThrow(() => h.update({
        ...mValid,
        views: [null, undefined, 42, 'bad', [], { id: 'v1', nodeIds: ['a', 'b'], layout: 'bad' }],
      }), `${tag}: mixed invalid views + string layout`);
      assert.equal(h.view, 'v1');
      assert.equal(sr.querySelectorAll('.node').length, 2);

      // Non-array nodeIds in views[0]
      assert.doesNotThrow(() => h.update({
        ...mValid,
        views: [null, { id: 'v1', nodeIds: 'not-array', layout: ['bad'] }],
      }), `${tag}: non-array nodeIds + array layout`);

      // All-invalid views array recovers to empty state without crashing
      assert.doesNotThrow(() => h.update({ ...mValid, views: [null] }), `${tag}: views=[null]`);
      assert.equal(sr.querySelectorAll('.node').length, 0);

      // Recovers back to a valid model after [null]
      assert.doesNotThrow(() => h.update(mValid), `${tag}: recover to mValid`);
      assert.equal(h.view, 'v1');
      assert.equal(sr.querySelectorAll('.node').length, 2);
      h.destroy(); host.remove();
    });
  }
});

// audit 94 finding 0: edgeIndex() and highlight() must guard Array.isArray(ref.ids) against missing/null/non-array ids
test('audit 94 [0]: render() select, focus, highlight, and play() ignore malformed edge Refs without throwing', async () => {
  const { render: renderCore } = await import('../lib/umlimator.js');
  const { render: renderAll } = await import('../lib/umlimator-all.js');
  const model = {
    title: 'Edge Ref Guard',
    nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }, { id: 'c', label: 'C' }],
    edges: [{ id: 'e', from: 'a', to: 'b', label: 'e' }, { id: 'e1', from: 'b', to: 'c', label: 'e1' }],
    views: [{ id: 'v', nodeIds: ['a', 'b', 'c'] }, { id: 'other', nodeIds: ['a', 'b'] }],
  };
  const badRefs = [
    { type: 'edge' },
    { type: 'edge', id: 'e1' },
    { type: 'edge', ids: null },
    { type: 'edge', ids: 123 },
    { type: 'edge', ids: 'e1' },
    { type: 'edge', ids: 'e' },
    { type: 'edge', ids: {} },
  ];
  for (const [tag, renderFn] of [['core', renderCore], ['all', renderAll]]) {
    await withDomShim(async (doc) => {
      for (const bad of badRefs) {
        const hOpt = doc.createElement('div'); doc.body.appendChild(hOpt);
        const cOpt = renderFn(hOpt, model, { view: 'v', select: bad });
        assert.equal(cOpt.selection, null, `${tag}: options.select ${JSON.stringify(bad)}`);
        cOpt.destroy(); hOpt.remove();
      }
      const host = doc.createElement('div'); doc.body.appendChild(host);
      const ctrl = renderFn(host, model, { view: 'v' });
      const sr = host.firstElementChild.shadowRoot;
      const stage = sr.querySelector('.stage');

      for (const bad of badRefs) {
        assert.doesNotThrow(() => ctrl.select(bad), `${tag}: select ${JSON.stringify(bad)}`);
        assert.equal(ctrl.selection, null, `${tag}: selection stays null for ${JSON.stringify(bad)}`);
        assert.doesNotThrow(() => ctrl.focus(bad), `${tag}: focus ${JSON.stringify(bad)}`);
        assert.doesNotThrow(() => ctrl.highlight(bad), `${tag}: highlight ${JSON.stringify(bad)}`);
        assert.equal(stage.classList.contains('um-lit'), false, `${tag}: highlight ${JSON.stringify(bad)} must not dim`);
        assert.doesNotThrow(() => ctrl.highlight([{ ...bad, view: 'other' }]), `${tag}: cross-view highlight ${JSON.stringify(bad)}`);
      }
      ctrl.select({ type: 'edge', ids: ['e1'] });
      assert.deepEqual(ctrl.selection, { type: 'edge', ids: ['e1'], view: 'v' }, `${tag}: valid edge Ref still selects`);
      ctrl.highlight([{ type: 'edge', ids: ['e1'] }]);
      assert.equal(stage.classList.contains('um-lit'), true, `${tag}: valid edge Ref still highlights`);
      ctrl.highlight(null);
      ctrl.select(null);

      const rejs = [];
      const onRej = err => rejs.push(err);
      process.on('unhandledRejection', onRej);
      try {
        const p = ctrl.play({
          id: 'bad-edge-refs',
          steps: [
            { view: 'v', select: { type: 'edge', id: 'e1' }, highlight: [{ type: 'edge', ids: 'e1', view: 'other' }] },
            { view: 'v', select: { type: 'edge', ids: 'e' }, highlight: [{ type: 'edge', ids: null }] },
          ],
        }, { auto: false });
        await new Promise(r => setTimeout(r, 25));
        p.next();
        await new Promise(r => setTimeout(r, 25));
        p.stop();
        assert.deepEqual(rejs, [], `${tag}: play() must not trigger unhandled rejections`);
        assert.equal(ctrl.selection, null, `${tag}: play() malformed select clears selection`);
      } finally {
        process.off('unhandledRejection', onRej);
      }
      ctrl.destroy(); host.remove();
    });
  }
});

// audit 94 finding 21: svgOf() places card subtitle and chips before right-edge corner pills and gives corner badges depth-read
test('audit 94 [21]: svgOf() card aria-label orders subtitle/chips before author/change/open-hint and marks corner pills depth-read', async () => {
  const { render: renderCore } = await import('../lib/umlimator.js');
  const model = {
    title: 'Card Aria Order',
    authors: { jdoe: { name: 'Jane Doe' } },
    nodes: [
      { id: 's1', label: 'Storefront', kind: 'frontend', badges: ['public'], sublabel: 'the shop in the browser', opensView: 'inner' },
      { id: 's2', label: 'Shop app', kind: 'mobile', sublabel: 'iOS and Android', change: 'new' },
      { id: 's3', label: 'Shop API', kind: 'backend', sublabel: 'runs orders', verbs: ['checkout', 'refund'], opensView: 'inner' },
      { id: 's4', label: 'Skill', kind: 'skill-dep', author: 'jdoe', sublabel: 'helper skill' },
      { id: 's5', label: 'Inner', kind: 'backend', sublabel: 'inside' },
    ],
    edges: [{ from: 's1', to: 's2' }, { from: 's2', to: 's3' }],
    views: [
      { id: 'v', subAndChips: true, nodeIds: ['s1', 's2', 's3', 's4'] },
      { id: 'inner', parent: 'v', nodeIds: ['s5'] },
    ],
  };
  await withDomShim(async (doc) => {
    const host = doc.createElement('div'); doc.body.appendChild(host);
    const ctrl = renderCore(host, model, { view: 'v' });
    const sr = host.firstElementChild.shadowRoot;
    const card = id => [...sr.querySelectorAll('.node')].find(g => g.getAttribute('data-id') === id);

    assert.equal(card('s1').getAttribute('aria-label'), 'Storefront, public, the shop in the browser, 1 (cards inside, opens the inner view)');
    assert.equal(card('s2').getAttribute('aria-label'), 'Shop app, iOS and Android, new');
    assert.equal(card('s3').getAttribute('aria-label'), 'Shop API, runs orders, checkout, refund, 1 (cards inside, opens the inner view)');
    assert.equal(card('s4').getAttribute('aria-label'), 'Skill, external, helper skill, (by Jane Doe) J @jdoe');

    const s1Kids = [...card('s1').children];
    const s1SubIdx = s1Kids.findIndex(e => e.classList.contains('n-sub'));
    const s1HintIdx = s1Kids.findIndex(e => e.classList.contains('open-hint'));
    assert.ok(s1SubIdx >= 0 && s1HintIdx > s1SubIdx, 's1 .n-sub precedes .open-hint in SVG DOM');

    const s2Kids = [...card('s2').children];
    const s2SubIdx = s2Kids.findIndex(e => e.classList.contains('n-sub'));
    const s2NewIdx = s2Kids.findIndex(e => e.classList.contains('depth-read') && !!e.querySelector('.badge-tx'));
    assert.ok(s2SubIdx >= 0 && s2NewIdx > s2SubIdx, 's2 .n-sub precedes NEW badge group in SVG DOM');
    assert.ok(card('s1').querySelector('.open-hint').classList.contains('depth-read'), 'map card open-hint has depth-read');
    assert.ok(card('s4').querySelector('.ntag').classList.contains('depth-read'), 'map card ntag has depth-read');
    assert.ok(card('s3').querySelector('.open-hint').classList.contains('depth-read'), 's3 open-hint has depth-read');
    const s3Kids = [...card('s3').children];
    assert.ok(s3Kids.findIndex(e => e.classList.contains('verbs')) < s3Kids.findIndex(e => e.classList.contains('open-hint')), 's3 .verbs precedes .open-hint in SVG DOM');
    ctrl.destroy(); host.remove();
  });
  const { mapContext } = await import('../src/map/context.js');
  const markup = mapContext(model, { say: true }).buildView('v').markup;
  const s2At = markup.indexOf('data-id="s2"');
  assert.ok(markup.indexOf('data-o="s2" data-t="ns"', s2At) < markup.indexOf('>NEW</text>', s2At), 'raw SVG markup has .n-sub before NEW');
});
