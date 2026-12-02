// node --test tests/line-weight.test.mjs   (no browser: the markup from svgOf and the rules in STYLES)
// A map line's weight shows on hover, selection and keyboard focus only, and its title and name say why (19 Nov 2026)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { layout } from '../lib/umlimator.js';
import { svgOf } from '../src/draw/svg.js';
import { STYLES } from '../src/canvas/styles.js';

const model = { root: 'v', nodes: [['a', 'A'], ['b', 'B'], ['c', 'C'], ['d', 'D']].map(([id, label]) => ({ id, label, kind: 'backend' })),
  edges: [{ from: 'a', to: 'b', weight: 1, what: 'one import' }, { from: 'a', to: 'c', weight: 2, what: '60 imports' }, { from: 'a', to: 'd', weight: 3 }],
  views: [{ id: 'v', nodeIds: ['a', 'b', 'c', 'd'] }] };

// the --um-ew a line of weight w gets in the given states, read from the sheet's rules (a selector applies when its weights
// and states are all the line's own)
const STATES = ['.hov', '.hot', '.key-on', ':hover', ':focus-visible'];
const rules = [...STYLES.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => ({ sel: m[1].trim(), body: m[2] }));
const ew = (w, states, el = 'edge-g') => {
  let v = 1;
  for (const r of rules) { const d = /--um-ew:\s*([\d.]+)/.exec(r.body); if (!d) continue;
    for (const part of r.sel.split(/,(?![^(]*\))/).map(x => x.trim())) {
      if (!part.includes(el)) continue;
      const wts = [...part.matchAll(/\.wt-(\d)/g)].map(m => +m[1]); if (!wts.length || wts.some(x => x !== w)) continue;
      const need = STATES.filter(s => part.includes(s));
      const any = /:is\(([^)]*)\)/.exec(part), alts = any && STATES.some(s => any[1].includes(s)) ? any[1].split(',').map(x => x.trim()) : null;
      if (alts ? alts.some(a => states.includes(a)) : need.every(s => states.includes(s))) v = +d[1]; } }
  return v; };

test("at rest a map line of weight 1, 2 or 3 is drawn alike: the same width and the normal arrowhead", () => {
  const s = svgOf(layout(model, 'v'));
  const groups = [...s.matchAll(/<g class="edge-g[^"]*"[^>]*>[\s\S]*?<\/g>/g)].map(m => m[0]);
  assert.equal(groups.length, 3);
  for (const g of groups) assert.match(g, /class="edge[^"]*"[^>]*marker-end="url\(#g\d+-[a-z]+\)"/, `the normal arrowhead at rest: ${g.slice(0, 300)}`);
  assert.deepEqual([1, 2, 3].map(w => ew(w, [])), [1, 1, 1], 'one width at rest');
});

test("on hover, selection and keyboard focus a weighted line grows to its weight's width, with its heavier arrowhead", () => {
  for (const st of ['.hov', '.hot', '.key-on', ':hover']) {
    assert.equal(ew(1, [st]), 1, `weight 1 ${st}`);
    assert.equal(ew(2, [st]), 1.75, `weight 2 ${st}`);
    assert.equal(ew(3, [st]), 2.5, `weight 3 ${st}`); }
  assert.equal(ew(3, [':focus-visible'], 'line-key'), 2.5, "the focus ring is as wide as the grown line");
  assert.match(STYLES, /\.edge-g:is\(\.wt-2, \.wt-3\):is\(\.hov, \.hot, \.key-on\) \.edge[^{]*\{[^}]*marker-end: var\(--um-mk\)/, 'the heavy arrowhead in those states');
  const s = svgOf(layout(model, 'v')), mk = [...s.matchAll(/--um-mk: url\(#(g\d+-[a-z]+-w(\d))\)/g)];
  assert.deepEqual(mk.map(m => +m[2]).sort(), [2, 3], 'a weighted line names its heavy arrowhead');
  for (const m of mk) assert.ok(s.includes(`<marker id="${m[1]}"`), `${m[1]} is defined`);
});

test("a weighted line's title and accessible name say its what, else its weight; a weight-1 line says nothing new", () => {
  const s = svgOf(layout(model, 'v'));
  const title = to => new RegExp(`data-to="${to}"[\\s\\S]*?<title>([\\s\\S]*?)</title>`).exec(s)[1];
  const name = to => [...s.matchAll(/class="um-key line-key[^"]*"[^>]*aria-label="([^"]*)"/g)].map(m => m[1]).find(x => x.includes(`to ${to.toUpperCase()}`));
  assert.equal(title('b'), 'A → B'); assert.equal(name('b'), 'Line from A to B');
  assert.equal(title('c'), 'A → C\n60 imports'); assert.equal(name('c'), 'Line from A to C, 60 imports');
  assert.equal(title('d'), 'A → D\nweight 3 of 3'); assert.equal(name('d'), 'Line from A to D, weight 3 of 3');
});

test("audit 50: a line's flow stops where the arrowhead drawn begins: weight 1's at rest, a weighted line's heavier one on hover", () => {
  const s = svgOf(layout(model, 'v')), end = d => d.trim().split(/[\s,A-Za-z]+/).filter(Boolean).map(Number).slice(-2);
  const groups = [...s.matchAll(/<g class="edge-g[^"]*"[^>]*data-to="(\w)"[^>]*>[\s\S]*?<\/g>/g)].map(m => [m[1], m[0]]);
  for (const [to, g] of groups) {
    const e = end(/<path d="([^"]*)" class="edge[ "]/.exec(g)[1]), cut = c => { const p = end(new RegExp(`<path d="([^"]*)" class="${c}"`).exec(g)[1]); return Math.hypot(e[0] - p[0], e[1] - p[1]); };
    assert.ok(Math.abs(cut('flowline') - 9) < .6, `to ${to}: at rest, trimmed for the normal arrowhead (${cut('flowline')})`);
    const w = { b: 1, c: 2, d: 3 }[to];
    if (w > 1) assert.ok(Math.abs(cut('flowline fl-hv') - 9 * (1 + (w - 1) * .35)) < .6, `to ${to}: the hover flow line, trimmed for the heavy arrowhead`);
    else assert.doesNotMatch(g, /fl-hv/, 'weight 1: one flow line'); }
  assert.match(STYLES, /svg \.fl-hv, svg \.edge-g:is\(\.wt-2, \.wt-3\):is\(\.hov, \.hot, \.key-on\) \.flowline:not\(\.fl-hv\)[^{]*\{ display: none; \}/, 'the hover one hidden at rest, the rest one in those states');
  assert.match(STYLES, /\.edge-g:not\(\.faded\):is\(\.wt-2, \.wt-3\):is\(\.hov, \.hot, \.key-on\) \.fl-hv[^{]*\{ display: inline; \}/, 'and the hover one shown then');
});

// audit 51: the d.ts, the JSON Schema, the map's checklist (tools/types.json then, tools/gallery.json's map now, and the
// docs page tools/gallery.mjs writes from it, the Bookshop atlas's), the examples' README and monorepo.py still said a weight is drawn as a width, as before 19 Nov; each
// now says what the test above draws: one width at rest, its width on hover, selection and keyboard focus
test('every description of a line\'s weight says it shows on hover, selection and focus, not as a width at rest', async () => {
  const { readFileSync } = await import('node:fs');
  const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
  const schema = JSON.parse(read('lib/umlimator.schema.json'));
  const descs = []; JSON.parse(JSON.stringify(schema), (k, v) => { if (v && typeof v === 'object' && v.weight && v.weight.description) descs.push(v.weight.description); return v; });
  assert.ok(descs.length >= 1);
  const dts = /\/\*\*((?:(?!\*\/)[\s\S])*)\*\/\s*weight\?:/.exec(read('lib/umlimator.d.ts'));
  assert.ok(dts, 'the d.ts documents weight');
  const map = JSON.parse(read('tools/gallery.json')).map, item = JSON.stringify(map).match(/"(Line weights[^"]*)"/);
  assert.ok(item, 'the map checklist lists weights');
  const said = { schema: descs.join(' '), dts: dts[1], checklist: item[1], page: read('docs/atlas/bookshop.md').match(/<li>Line weights[^<]*<\/li>/)?.[0] ?? '',
    readme: read('examples/README.md').match(/^\| \[`monorepo\.json`\][^\n]*/m)[0], monorepo: read('examples/monorepo.py').split('"""')[1] };
  for (const [where, text] of Object.entries(said)) {
    assert.doesNotMatch(text, /drawn as (its )?widths?|heavier|about 1\.8, 3\.2 and 4\.5 px/, where);
    if (where !== 'monorepo') assert.match(text, /hover/, where);
  }
});

// audit 49: a weighted line's `what` is Markdown for the details panel; its title and accessible name read its markers aloud
test("a weighted line's title and accessible name say its Markdown what as plain words, its first sentence only", () => {
  const whats = [['Carries **every** ride.\n\nSee [the runbook](https://example.com/runbook) and `rides.v2`.\n\n- MQTT\n- REST', 'Carries every ride.'],
    ['- `rides.v2` over ==MQTT==\n- REST', 'rides.v2 over MQTT; REST'], ['See [the runbook](https://example.com/r) first', 'See the runbook first'], ['60 imports', '60 imports'], ['- ', 'weight 2 of 3']];
  for (const [what, said] of whats) {
    const m = { root: 'v', nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], edges: [{ from: 'a', to: 'b', weight: 2, what }], views: [{ id: 'v', nodeIds: ['a', 'b'] }] };
    const s = svgOf(layout(m, 'v'));
    assert.equal(/<g class="edge-g[\s\S]*?<title>([\s\S]*?)<\/title>/.exec(s)[1], `A → B\n${said}`, what);
    assert.equal(/class="um-key line-key[^"]*"[^>]*aria-label="([^"]*)"/.exec(s)[1], `Line from A to B, ${said}`, what); }
});

test("audit 54: a weighted line's first sentence ends at no abbreviation, its first paragraph only, a list's items each after a \"; \"", () => {
  const whats = [['Carries orders, e.g. book orders and refunds, to the queue.', 'Carries orders, e.g. book orders and refunds, to the queue.'],
    ['Approx. 100 calls/s at peak.', 'Approx. 100 calls/s at peak.'], ['Roughly 1,000 calls a second, i.e. most of the traffic. More here.', 'Roughly 1,000 calls a second, i.e. most of the traffic.'],
    ['Every order\n\nRetried twice by the worker', 'Every order'], ['- orders\n- refunds\n- stock moves', 'orders; refunds; stock moves'], ['Carries:\n- orders\n- refunds', 'Carries: orders; refunds'],
    ['play() returns null. tour() starts one.', 'play() returns null.']];
  for (const [what, said] of whats) {
    const m = { root: 'v', nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], edges: [{ from: 'a', to: 'b', weight: 3, what }], views: [{ id: 'v', nodeIds: ['a', 'b'] }] };
    const s = svgOf(layout(m, 'v'));
    assert.equal(/<g class="edge-g[\s\S]*?<title>([\s\S]*?)<\/title>/.exec(s)[1], `A \u2192 B\n${said}`, what);
    assert.equal(/class="um-key line-key[^"]*"[^>]*aria-label="([^"]*)"/.exec(s)[1], `Line from A to B, ${said}`, what); }
  // a card's sub-line, which the line's words match, ends its first sentence at no abbreviation either
  const c = svgOf(layout({ root: 'v', nodes: [{ id: 'a', label: 'A', what: 'Stores orders, e.g. book orders. Also refunds.' }], views: [{ id: 'v', nodeIds: ['a'] }] }, 'v'));
  assert.ok(c.includes('e.g. book') && !c.includes('Also refunds'), c.match(/Stores[^<]*/)?.[0]);
});

test('audit 54 follow-up: firstSentence checks only a 9-character tail for an abbreviation (constant work per period on any regex engine) and still cuts as before (timed)', async () => {
  const { firstSentence } = await import('../src/core/text.js');
  const s = 'x e.g. '.repeat(40000) + 'end. tail';
  const t0 = performance.now();
  const out = firstSentence(s);
  assert.ok(out.endsWith('end.'), 'cuts after the first real sentence');
  assert.ok(performance.now() - t0 < 250, 'under 250 ms');
  assert.equal(firstSentence('Carries orders, e.g. book orders. Then more.'), 'Carries orders, e.g. book orders.');
  assert.equal(firstSentence('vs. this. next'), 'vs. this.');
  assert.equal(firstSentence('Canvas. next'), 'Canvas.');
});

test('audit 55: a first sentence runs past a list number, a capital initial, a letter chain and a title; a bullet item drops its period before the "; "', async () => {
  const { firstSentence, mdPlain } = await import('../src/core/text.js');
  for (const [t, f] of [['1. Validates the basket.\n2. Charges the card.', '1. Validates the basket.'], ['Run by J. Smith in the U.S. office. More.', 'Run by J. Smith in the U.S. office.'],
    ['Sends Dr. Smith the report. Then more.', 'Sends Dr. Smith the report.'], ['Runs at 3 p.m. daily. More.', 'Runs at 3 p.m. daily.'],
    ['Released in 2024. Then more.', 'Released in 2024.'], ['Calls x vs. y. More', 'Calls x vs. y.'], ['Canvas. next', 'Canvas.']]) assert.equal(firstSentence(t), f, t);
  for (const [t, f] of [['- Charges the card.\n- Sends the receipt.\n- Logs the order.', 'Charges the card; Sends the receipt; Logs the order.'], ['Carries:\n- orders.\n- refunds.', 'Carries: orders; refunds.'],
    ['- gift cards etc.\n- maps', 'gift cards etc.; maps'], ['- orders\n- refunds', 'orders; refunds']]) assert.equal(mdPlain(t), f, t);
  // drawn: a card's title and a weighted line's title and name
  const m = { root: 'v', nodes: [{ id: 'a', label: 'Checkout', what: '1. Validates the basket.\n2. Charges the card.' }, { id: 'b', label: 'Gateway', what: 'Run by J. Smith in the U.S. office.' }],
    edges: [{ from: 'a', to: 'b', weight: 3, what: '- Charges the card.\n- Sends the receipt.' }], views: [{ id: 'v', nodeIds: ['a', 'b'] }] };
  const s = svgOf(layout(m, 'v')), titles = [...s.matchAll(/<title>([^<]*)<\/title>/g)].map(x => x[1]);
  assert.ok(titles.includes('Checkout \u00b7 1. Validates the basket.') && titles.includes('Gateway \u00b7 Run by J. Smith in the U.S. office.'), titles.join(' | '));
  assert.equal(/class="um-key line-key[^"]*"[^>]*aria-label="([^"]*)"/.exec(s)[1], 'Line from Checkout to Gateway, Charges the card; Sends the receipt.');
});

test('audit 56: a first sentence ends after "ms.", a capital or a short number, a title, initial or list number only where it leads to a name or opens a line', async () => {
  const { firstSentence, unstop, mdPlain } = await import('../src/core/text.js');
  for (const [t, f] of [['Times out after 500 ms. Retries twice.', 'Times out after 500 ms.'], ['Calls service A. Returns the total.', 'Calls service A.'],
    ['Listens on port 443. Accepts TLS only.', 'Listens on port 443.'], ['Runs on Python 3. Ships as a wheel.', 'Runs on Python 3.'], ['Speaks HTTP/2. Falls back to 1.1.', 'Speaks HTTP/2.'],
    ['a CA. Then signs them.', 'a CA.'], ['Talks to service B. Then retries.', 'Talks to service B.'], ['Calls A. Then B.', 'Calls A.'],
    // still not cut: a title before a name, "ca." before a number, initials that lead to a name, a list number that opens a line
    ['Sends 3 copies to Dr. Smith. Then waits.', 'Sends 3 copies to Dr. Smith.'], ['Takes ca. 100 ms. More.', 'Takes ca. 100 ms.'], ['J. R. R. Tolkien wrote it. More.', 'J. R. R. Tolkien wrote it.'],
    ['Built by J. F. Kennedy for us. More.', 'Built by J. F. Kennedy for us.'], ['Steps:\n1. Validate.\n2. Pay.', 'Steps:\n1. Validate.']]) assert.equal(firstSentence(t), f, t);
  assert.equal(unstop('Answers in 200 ms.'), 'Answers in 200 ms');
  assert.equal(mdPlain('- Answers in 200 ms.\n- Retries twice.'), 'Answers in 200 ms; Retries twice.');
  // drawn: a weighted line's title and name, and a card's sub-line, hold only the first sentence
  const m = { root: 'v', nodes: [{ id: 'a', label: 'Shoppers', what: 'Buy at shop A. They pay later.' }, { id: 'b', label: 'Cache' }],
    edges: [{ from: 'a', to: 'b', weight: 3, what: 'Answers in under 5 ms. Falls back to the database on a miss, which takes 40 ms.' }], views: [{ id: 'v', nodeIds: ['a', 'b'] }] };
  const s = svgOf(layout(m, 'v'));
  assert.equal(/class="um-key line-key[^"]*"[^>]*aria-label="([^"]*)"/.exec(s)[1], 'Line from Shoppers to Cache, Answers in under 5 ms.');
  assert.ok(s.includes('Buy at shop A.') && !/>[^<]*They pay later/.test(s), s.match(/Buy at[^<"]*/g)?.join(' | '));
});

// audit 56: a line's title and accessible name say its edit mark, as a card's name does, and only the change marks a line is
// drawn with ('planned' is drawn unmarked, as validate() warns)
test('audit 56: an edited map line says (edited) in its title and name; a planned line says nothing it does not draw', () => {
  const name = s => /class="um-key line-key[^"]*"[^>]*aria-label="([^"]*)"/.exec(s)[1], title = s => /<g class="edge-g[\s\S]*?<title>([^<]*)<\/title><\/g>/.exec(s)[1];
  const one = e => svgOf(layout({ root: 'v', nodes: [{ id: 'a', label: 'API', edited: true }, { id: 'b', label: 'Database' }],
    edges: [{ id: 'e', from: 'a', to: 'b', label: 'reads, writes', ...e }], views: [{ id: 'v', nodeIds: ['a', 'b'] }] }, 'v'));
  const ed = one({ edited: true });
  assert.match(ed, /data-id="a"[^>]*aria-label="API[^"]*\(edited\)"/);
  assert.equal(name(ed), 'Line from API to Database: reads, writes (edited)'); assert.equal(title(ed), 'API → Database: reads, writes (edited)');
  assert.equal(name(one({})), 'Line from API to Database: reads, writes');
  assert.equal(name(one({ edited: true, weight: 2 })), 'Line from API to Database: reads, writes (edited), weight 2 of 3');
  for (const c of ['planned', 'Planned']) { const s = one({ change: c });
    assert.equal(name(s), 'Line from API to Database: reads, writes', c); assert.equal(title(s), 'API → Database: reads, writes', c); }
  assert.equal(name(one({ change: 'removed' })), 'Line from API to Database: reads, writes, removed');
  assert.equal(name(one({ change: 'added' })), 'Line from API to Database: reads, writes, new');
  // the card keeps its planned word: a planned card is drawn planned
  assert.match(svgOf(layout({ root: 'v', nodes: [{ id: 'a', label: 'A', change: 'planned' }], edges: [], views: [{ id: 'v', nodeIds: ['a'] }] }, 'v')), /aria-label="A[^"]*, planned"/);
});

// audit 57: diff() marks a relabelled line both change 'changed' and edited: one amber dot, said once
test('audit 57: a line diff() marks changed says changed once, with no (edited) beside it', async () => {
  const { diff } = await import('../lib/umlimator.js');
  const name = s => /class="um-key line-key[^"]*"[^>]*aria-label="([^"]*)"/.exec(s)[1], title = s => /<g class="edge-g[\s\S]*?<title>([^<]*)<\/title><\/g>/.exec(s)[1];
  const m = l => ({ root: 'v', nodes: [{ id: 'a', label: 'API' }, { id: 'b', label: 'Database' }], edges: [{ id: 'e', from: 'a', to: 'b', label: l }], views: [{ id: 'v', nodeIds: ['a', 'b'] }] });
  const d = diff(m('reads'), m('writes')).model, s = svgOf(layout(d, 'v'));
  assert.deepEqual([d.edges[0].change, d.edges[0].edited], ['changed', true]);
  assert.equal(name(s), 'Line from API to Database: writes, changed'); assert.equal(title(s), 'API → Database: writes, changed');
  for (const c of ['changed', 'Modified']) assert.doesNotMatch(name(svgOf(layout({ ...m('x'), edges: [{ id: 'e', from: 'a', to: 'b', label: 'x', change: c, edited: true }] }, 'v'))), /edited/, c);
  // edited with another mark, or none, still says its edit
  assert.equal(name(svgOf(layout({ ...m('x'), edges: [{ id: 'e', from: 'a', to: 'b', label: 'x', change: 'added', edited: true }] }, 'v'))), 'Line from API to Database: x, new (edited)');
});

test('audit 57: a capital initial after a capitalised word or "from" ends a sentence, and a lead-in before a numbered list keeps its first item', async () => {
  const { firstSentence, mdPlain } = await import('../src/core/text.js');
  for (const [t, f] of [['Sends the order to Service B. Waits for the reply.', 'Sends the order to Service B.'], ['Reads stock from A. Writes the total to B.', 'Reads stock from A.'],
    ['Fails over to Region B. Then retries.', 'Fails over to Region B.'], ['Owned by Team X. Deployed nightly.', 'Owned by Team X.'], ['Talks to System A. Retries on failure.', 'Talks to System A.'],
    ['The fallback is Plan A. Then B starts.', 'The fallback is Plan A.'], ['Stores the data for App A. Backed up hourly.', 'Stores the data for App A.'],
    // still read as a name: an initial at the text's start, after another initial, after "by" or "cc"
    ['J. Smith wrote it. More.', 'J. Smith wrote it.'], ['Run by J. Smith. More.', 'Run by J. Smith.'], ['cc J. Doe on it. Then.', 'cc J. Doe on it.']]) assert.equal(firstSentence(t), f, t);
  for (const [t, f] of [['Checkout in steps:\n1. Validates the basket.\n2. Takes payment.', 'Checkout in steps: 1. Validates the basket.'], ['1. Validates the basket.\n2. Takes payment.', '1. Validates the basket.'],
    ['Line one\nwraps here. Then more.', 'Line one wraps here.'], ['**Bold** text\n  with  spaces. Next.', 'Bold text with spaces.'], ['Reads from Service B. Then\nwrites.', 'Reads from Service B.']]) assert.equal(mdPlain(t), f, t);
  // drawn: a weighted line's name and a card's sub-line
  const m = { root: 'v', nodes: [{ id: 'a', label: 'Orders', what: 'Sends the order to Service B. Waits for the reply.' }, { id: 'b', label: 'Payments' }],
    edges: [{ from: 'a', to: 'b', weight: 3, what: 'Checkout in steps:\n1. Validates the basket.\n2. Takes payment.' }], views: [{ id: 'v', nodeIds: ['a', 'b'] }] };
  const s = svgOf(layout(m, 'v'));
  assert.equal(/class="um-key line-key[^"]*"[^>]*aria-label="([^"]*)"/.exec(s)[1], 'Line from Orders to Payments, Checkout in steps: 1. Validates the basket.');
  assert.ok(s.includes('Sends the order to Service B.') && !/>[^<]*Waits for the reply/.test(s), s.match(/Sends the[^<"]*/g)?.join(' | '));
});

test('audit 58: a hard-wrapped what ends at a number that ends its sentence; a card\'s sub-line, title and name read its Markdown what as plain words', async () => {
  const { mdPlain } = await import('../src/core/text.js');
  for (const [t, f] of [['Retries up to\n3. Then gives up.', 'Retries up to 3.'], ['Keeps orders for\n30. Older ones are archived.', 'Keeps orders for 30.'],
    // still a list: after a lead-in or a sentence, or beside another numbered line
    ['Steps:\n1. Validate.\n2. Pay.', 'Steps: 1. Validate.'], ['Totals\n1. a b\n2. c d', 'Totals 1. a b 2. c d'], ['1. Validates the basket.\n2. Takes payment.', '1. Validates the basket.']]) assert.equal(mdPlain(t), f, t);
  for (const [what, plain] of [['See [the runbook](https://ex.com/rb) for paging. More.', 'See the runbook for paging.'], ['Takes ==all== orders. More.', 'Takes all orders.'], ['- takes orders\n- refunds', 'takes orders; refunds']]) {
    const s = svgOf(layout({ root: 'v', nodes: [{ id: 'a', label: 'Orders', kind: 'service', what }], views: [{ id: 'v', nodeIds: ['a'] }] }, 'v'));
    const g = s.slice(s.indexOf('data-id="a"')), title = /<title>([^<]*)<\/title>/.exec(g)[1], name = /aria-label="([^"]*)"/.exec(g)[1];
    assert.equal(title, `Orders · ${plain}`, what);
    assert.ok(name.startsWith('Orders, ') && name.includes(plain.split(' ')[0]) && !/\]\(|==|- /.test(name), name);
    const drawn = [...g.matchAll(/class="n-sub[^"]*"[^>]*>([\s\S]*?)<\/text>/g)].map(x => x[1].replace(/<[^>]*>/g, ' ')).join(' ');
    assert.ok(drawn.trim() && !/\]\(|==|\[|- /.test(drawn), drawn);
  }
});

test('audit 84 #3: inline() and md() protect Markdown link URLs containing backticks, **, or ==', async () => {
  const { inline, md, mdPlain } = await import('../src/core/text.js');
  const { mapContext } = await import('../src/map/context.js');
  const { tablesOf } = await import('../src/page/print.js');
  const cases = [
    ['[docs](https://example.com/**bold**)', '<a href="https://example.com/**bold**" target="_blank" rel="noopener">docs</a>', 'docs'],
    ['[api](https://example.com/`code`)', '<a href="https://example.com/`code`" target="_blank" rel="noopener">api</a>', 'api'],
    ['[q](https://example.com/a==b==c)', '<a href="https://example.com/a==b==c" target="_blank" rel="noopener">q</a>', 'q'],
    ['[multi](https://example.com/**a**/`b`/==c==?x==1&y==2)', '<a href="https://example.com/**a**/`b`/==c==?x==1&amp;y==2" target="_blank" rel="noopener">multi</a>', 'multi'],
    ['[**bold** `code` ==hi==](https://example.com/**url**)', '<a href="https://example.com/**url**" target="_blank" rel="noopener"><b>bold</b> <code>code</code> <mark>hi</mark></a>', 'bold code hi'],
    ['**[wrap](https://example.com/**inner**)**', '<b><a href="https://example.com/**inner**" target="_blank" rel="noopener">wrap</a></b>', 'wrap'],
    ['See [a](https://example.com/**half) and **tail**', 'See <a href="https://example.com/**half" target="_blank" rel="noopener">a</a> and <b>tail</b>', 'See a and tail'],
  ];
  for (const [src, wantInline, wantPlain] of cases) {
    assert.equal(inline(src), wantInline, src);
    assert.equal(md(src), `<p>${wantInline}</p>`, src);
    assert.equal(mdPlain(src), wantPlain, src);
  }
  assert.equal(inline('\0[nul](https://example.com/**x**)'), '\uFFFD<a href="https://example.com/**x**" target="_blank" rel="noopener">nul</a>');
  assert.equal(md('\0[nul](https://example.com/**x**)'), '<p>\uFFFD<a href="https://example.com/**x**" target="_blank" rel="noopener">nul</a></p>');
  assert.equal(
    md('- [one](https://example.com/**a**)\n- [two](https://example.com/`b`)\n- [three](https://example.com/==c==)'),
    '<ul><li><a href="https://example.com/**a**" target="_blank" rel="noopener">one</a></li><li><a href="https://example.com/`b`" target="_blank" rel="noopener">two</a></li><li><a href="https://example.com/==c==" target="_blank" rel="noopener">three</a></li></ul>'
  );
  // public-flow check through mapContext + layout + PDF tablesOf()
  const m = {
    schemaVersion: 2,
    nodes: [{ id: 'a', label: 'A', what: 'See [docs](https://example.com/**bold**), [api](https://example.com/`code`), [q](https://example.com/?a==1&b==2).' }],
    views: [{ id: 'v', nodeIds: ['a'] }],
  };
  const ctx = mapContext(m), cardsHtml = tablesOf(ctx, ctx.V.v, layout(m, 'v'))[0].rows[0];
  assert.ok(cardsHtml.includes('<a href="https://example.com/**bold**" target="_blank" rel="noopener">docs</a>'), cardsHtml);
  assert.ok(cardsHtml.includes('<a href="https://example.com/`code`" target="_blank" rel="noopener">api</a>'), cardsHtml);
  assert.ok(cardsHtml.includes('<a href="https://example.com/?a==1&amp;b==2" target="_blank" rel="noopener">q</a>'), cardsHtml);
});

test('audit 85 [3]: inline(), md(), and mdPlain() keep link, bold, and highlight syntax literal inside backtick code spans', async () => {
  const { inline, md, mdPlain } = await import('../src/core/text.js');
  const { mapContext } = await import('../src/map/context.js');
  const { tablesOf } = await import('../src/page/print.js');
  const cases = [
    ['`[not a link](https://example.com)`', '<code>[not a link](https://example.com)</code>', '[not a link](https://example.com)'],
    ['`a**b**c`', '<code>a**b**c</code>', 'a**b**c'],
    ['`x ==y== z`', '<code>x ==y== z</code>', 'x ==y== z'],
    ['`**bold**` and `==hi==`', '<code>**bold**</code> and <code>==hi==</code>', '**bold** and ==hi=='],
    ['**`a**b`**', '<b><code>a**b</code></b>', 'a**b'],
    ['**`a**b**`**', '<b><code>a**b**</code></b>', 'a**b**'],
    ['==`a==b`==', '<mark><code>a==b</code></mark>', 'a==b'],
    ['**not `bold**`', '**not <code>bold**</code>', '**not bold**'],
    ['[x `a](https://example.com)`', '[x <code>a](https://example.com)</code>', '[x a](https://example.com)'],
    ['[`a**b**c` and ==hi==](https://example.com/`u`)', '<a href="https://example.com/`u`" target="_blank" rel="noopener"><code>a**b**c</code> and <mark>hi</mark></a>', 'a**b**c and hi'],
    ['[a](https://example.com/`x`) and [b](https://example.com/`y`)', '<a href="https://example.com/`x`" target="_blank" rel="noopener">a</a> and <a href="https://example.com/`y`" target="_blank" rel="noopener">b</a>', 'a and b'],
    ['`$100 $& $$`', '<code>$100 $&amp; $$</code>', '$100 $& $$'],
    ['`unclosed **bold** [link](https://example.com)', '`unclosed <b>bold</b> <a href="https://example.com" target="_blank" rel="noopener">link</a>', '`unclosed bold link'],
  ];
  for (const [src, wantInline, wantPlain] of cases) {
    assert.equal(inline(src), wantInline, src);
    assert.equal(md(src), `<p>${wantInline}</p>`, src);
    assert.equal(mdPlain(src), wantPlain, src);
  }
  assert.equal(
    md('- `a**b**c`\n- `[x](https://ex.com)`'),
    '<ul><li><code>a**b**c</code></li><li><code>[x](https://ex.com)</code></li></ul>'
  );
  assert.equal(mdPlain('- `a**b**c`\n- `[x](https://ex.com)`'), 'a**b**c; [x](https://ex.com)');

  // public flows: svgOf() tooltips/aria-labels and PDF tablesOf()
  const txt = '`[not a link](https://example.com)` and `a**b**c` and `x ==y== z`.';
  const m = {
    schemaVersion: 2,
    nodes: [{ id: 'a', label: 'A', what: txt }, { id: 'b', label: 'B' }],
    edges: [{ from: 'a', to: 'b', weight: 2, what: txt }],
    views: [{ id: 'v', nodeIds: ['a', 'b'] }],
  };
  const g = layout(m, 'v'), s = svgOf(g), ctx = mapContext(m), pdfRow = tablesOf(ctx, ctx.V.v, g)[0].rows[0];
  assert.ok(s.includes('A · [not a link](https://example.com) and a**b**c and x ==y== z.'), s);
  assert.ok(s.includes('aria-label="Line from A to B, [not a link](https://example.com) and a**b**c and x ==y== z."'), s);
  assert.ok(pdfRow.includes('<code>[not a link](https://example.com)</code> and <code>a**b**c</code> and <code>x ==y== z</code>.'), pdfRow);
});
