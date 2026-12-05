// The cloud architecture family, aws, gcp and azure (work package 4a.6, notes/milestone-4a.md §5): the three definitions, AWS
// registered since AWS accepted (CLOUD_AWS, 4a.8) and exported by no surface of lib/umlimator-all.js, the service card (an icon
// only through <image> from a data URL, with meet and nothing that crops or alters it; the glyph without one), the full name,
// groups as boxes titled with their kind, Google's legal line (its two copies equal; in the picture, the legend and
// describe() wherever a Google icon is drawn), the validators, names, reading order, legend, the PDF's rows, the editing
// hooks, a 30-step session saved and reopened, and P1's figures on a stress view (§11). tests/cloud.html draws it in a browser
// and edits it by pointer and keyboard. Imports src/ to reach the internals; lib/umlimator-all.js holds the same code. The
// icons are synthetic data URLs: no vendor icon is committed or fetched (S18).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { diagramOf, registerDiagramType } from '../src/core/registry.js';
import { apply } from '../src/core/apply.js';
import { history } from '../src/core/history.js';
import { SHAPE } from '../src/draw/shapes.js';
import '../src/map/typed.js';
import { layout, check } from '../src/map/api.js';
import { mapContext } from '../src/map/context.js';
import { validate } from '../src/map/validate.js';
import { describe } from '../src/map/insight.js';
import { diff } from '../src/map/diff.js';
import { svgOf } from '../src/draw/svg.js';
import { tablesOf } from '../src/page/print.js';
import { CL_NAMES, CLOUD_AWS, CLOUD_DEFS, GCP_LEGAL, AWS_LEGAL } from '../src/cloud/cloud.js';

const read = f => JSON.parse(readFileSync(new URL(f, import.meta.url)));
const GCP = read('../examples/bookshop-gcp.json'), AZ = read('../examples/bookshop-azure.json'), AWS = read('../examples/bookshop-aws.json'); // moved by 4a.7 and 4a.8, AWS's ids prefixed aws-
const T = { gcp: diagramOf({ diagram: 'gcp' }), azure: diagramOf({ diagram: 'azure' }), aws: diagramOf({ diagram: 'aws' }) };
const TARGETS = [['gcp', GCP, 'gcp-on-gcp'], ['azure', AZ, 'az-on-azure'], ['aws', AWS, 'aws-on-aws']];
const meets = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inside = (o, f) => o.x >= f.x && o.y >= f.y && o.x + o.w <= f.x + f.w && o.y + o.h <= f.y + f.h;
const withDir = (m, direction) => { const c = structuredClone(m); c.views[0].direction = direction; return c; };
const said = f => { const w = [], keep = console.warn; console.warn = m => w.push(String(m)); try { return [f(), w]; } finally { console.warn = keep; } };
const unid = s => s.replace(/\bg\d+-/g, 'g-');
// a synthetic icon (S18): a coloured square, or a white circle for a white icon; never a vendor's
const SQ = 'data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" fill="#3367d6"/></svg>').toString('base64');
const WH = 'data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="8" cy="8" r="7" fill="#fff"/></svg>').toString('base64');
// the table the CLI builds from a fetched pack (§4.5): every icon a model names, Google's legal entry with its pack
const table = (pack, m, more = {}) => Object.fromEntries([...(pack === 'gcp' ? [['gcp/', { legal: GCP_LEGAL }]] : pack === 'aws' ? [['aws/', { legal: AWS_LEGAL }]] : []),
  ...m.nodes.filter(n => n.props && n.props.icon).map(n => [`${pack}/${n.props.icon}`, { src: SQ, dark: false, name: n.props.icon.replace(/-/g, ' ') }]), ...Object.entries(more)]);
const withIcons = (pack, m, more) => ({ ...structuredClone(m), icons: table(pack, m, more) });
const ends = markup => [...markup.matchAll(/<g class="edge-g[^"]*" data-from="([^"]*)" data-to="([^"]*)" data-i="(\d+)">[\s\S]*?<path d="([^"]*)" class="edge/g)]
  .map(([, from, to, i, d]) => { const v = d.match(/-?\d+(\.\d+)?/g).map(Number); return { from, to, i: +i, a: v.slice(0, 2), b: v.slice(-2) }; });
const boxOff = (n, [x, y]) => { const dx = Math.max(n.x - x, 0, x - n.x - n.w), dy = Math.max(n.y - y, 0, y - n.y - n.h); return dx || dy ? Math.hypot(dx, dy) : Math.min(x - n.x, n.x + n.w - x, y - n.y, n.y + n.h - y); };
const images = markup => [...markup.matchAll(/<image\b[^>]*>/g)].map(m => m[0]);

test('the definitions: gcp, azure and aws registered by the module (CLOUD_AWS on, 4a.8); palettes, lines, fields, hooks, rules', () => {
  assert.equal(CLOUD_AWS, true);
  assert.ok(T.gcp && T.azure && T.aws === diagramOf({ diagram: 'aws' }) && T.aws.name === 'aws', 'aws registered by src/cloud/cloud.js');
  assert.throws(() => registerDiagramType('aws', CLOUD_DEFS.aws), /registered already/);
  assert.deepEqual(T.gcp.elements.map(e => e.label), ['Project', 'Region', 'Zone', 'Network', 'Subnetwork', 'Group', 'Product', 'User']);
  assert.deepEqual(T.gcp.elements[1], { type: 'gcp.Zone', label: 'Region', props: { zoneType: 'region' } });
  assert.deepEqual(T.azure.elements.map(e => e.label), ['Subscription', 'Resource group', 'Region', 'Virtual network', 'Subnet', 'Group', 'Service']);
  assert.deepEqual(T.aws.elements.map(e => e.label), ['Cloud', 'Account', 'Region', 'Availability zone', 'VPC', 'Public subnet', 'Private subnet', 'Security group', 'Group', 'Service', 'Resource']);
  assert.deepEqual([T.aws, T.gcp, T.azure].map(t => t.lines), [[{ type: 'aws.Connection', label: 'Connection' }], [{ type: 'gcp.Path', label: 'Path' }], [{ type: 'azure.Connector', label: 'Connector' }]]);
  assert.deepEqual(T.gcp.props['gcp.Zone'], [{ key: 'zoneType', label: 'Zone type', kind: 'enum', options: ['project', 'region', 'zone', 'network', 'subnetwork', 'generic'] }]);
  assert.deepEqual(T.azure.props['azure.Group'][0].options, ['subscription', 'resource-group', 'region', 'virtual-network', 'subnet', 'generic']);
  assert.deepEqual(T.aws.props['aws.Group'][0].options, ['cloud', 'account', 'region', 'availability-zone', 'vpc', 'public-subnet', 'private-subnet', 'security-group', 'generic'], 'model.md row 26');
  for (const t of ['gcp.Product', 'azure.Service', 'aws.Service', 'aws.Resource']) assert.deepEqual(T[t.split('.')[0]].props[t], [{ key: 'icon', label: 'Icon', kind: 'text' }], t);
  for (const x of Object.values(T)) {
    for (const k of ['layout', 'draw', 'validate', 'describe', 'boxes', 'owners', 'word', 'rows']) assert.equal(typeof x[k], 'function', `${x.name} ${k}`);
    assert.deepEqual(Object.keys(x.edits), ['connect', 'add', 'remove', 'owner']);
    assert.deepEqual(Object.keys(x.rules), ['group-kind', 'group-nesting', 'line-inside', 'icon-set', 'icon-missing']);
  }
});

test('lib/umlimator-all.js registers aws and exports none of the family (§4.7, 4a.8): an aws view draws as its type, as gcp and azure do', async () => {
  const lib = await import('../lib/umlimator-all.js'), src = readFileSync(new URL('../lib/umlimator-all.js', import.meta.url), 'utf8');
  assert.deepEqual(Object.keys(lib).filter(k => /aws|cloud/i.test(k)), [], 'no export');
  assert.ok(src.includes("const CLOUD_AWS = true;"), "the switch on"); assert.equal(src.split("registerDiagramType('aws'").length, 2, 'one aws registration');
  for (const m of [GCP, AZ, AWS]) assert.deepEqual(lib.validate(m), [], m.title);
  const [aws, w2] = said(() => lib.layout(AWS, 'aws-on-aws'));
  assert.ok(lib.layout(GCP, 'gcp-on-gcp').families.length === 6 && !aws.map && aws.families.length === 10 && aws.nodes.filter(n => n.shape === 'cloud-card').length === 15, 'aws laid out as its type');
  assert.deepEqual(w2, []);
  // and the module's core holds none of the family (risks.md C5)
  const core = readFileSync(new URL('../lib/umlimator.js', import.meta.url), 'utf8');
  for (const k of ["registerDiagramType('gcp'", "registerDiagramType('aws'", "SHAPE['cloud-card']", 'GCP_LEGAL', 'AWS_LEGAL']) { assert.ok(src.includes(k), k); assert.ok(!core.includes(k), k); }
});

test('the legal lines: their two copies, icons/packs.json\'s and the type\'s, are equal (S9; AWS\'s trademark line, 4a.8)', () => {
  const P = read('../icons/packs.json');
  assert.equal(P.gcp.legal, GCP_LEGAL); assert.equal(P.aws.legal, AWS_LEGAL);
  assert.match(AWS_LEGAL, /^Amazon Web Services, AWS .* are trademarks of Amazon\.com, Inc\. or its affiliates\.$/);
  assert.ok(P.aws.terms.text.includes(AWS_LEGAL), 'AWS\'s terms, shown before the download, carry the line');
});

test('the three targets (rows 26 to 28) validate clean and lay out clean right and down: every line routed, no overlap, each in its group, ends on outlines; crossings pinned (repair and reroute off, §11)', () => {
  const got = {}, want = { 'gcp right': 0, 'gcp down': 0, 'azure right': 2, 'azure down': 1, 'aws right': 2, 'aws down': 0 }; // azure down 2 and aws down 2 till audit 78 (FAR); azure right: 2 since audit 27 (a line no longer runs back through its own box); gcp 1 and 1, azure down 3 till audit 71 (the box pass routes a line round a group that holds neither of its ends)
  for (const [fam, M, vid] of TARGETS) {
    assert.deepEqual(validate(M), [], fam);
    for (const direction of ['right', 'down']) {
      const m = withDir(M, direction), tag = `${fam} ${direction}`, [g, warned] = said(() => layout(m, vid)), fam_ = Object.fromEntries(g.families.map(f => [f.id, f]));
      assert.deepEqual(warned, [], `${tag}: every line routed`);
      for (const p of g.nodes) for (const q of g.nodes) assert.ok(p === q || !meets(p, q), `${tag}: ${p.id} and ${q.id} overlap`);
      for (const f of g.families) for (const id of f.nodeIds) assert.ok(inside(g.byId[id], f), `${tag}: ${id} inside ${f.id}`);
      for (const f of g.families) if (f.parent) assert.ok(inside(f, fam_[f.parent]), `${tag}: ${f.id} inside ${f.parent}`);
      assert.equal(g.edges.length, M.edges.length, `${tag}: every connection drawn`);
      const { markup } = mapContext(m).buildView(vid), off = ends(markup).flatMap(({ from, to, a, b }) => [[from, a], [to, b]]
        .filter(([id]) => !(g.byId[id] && g.byId[id].shape === 'cloud-user')).map(([id, p]) => [id, boxOff(g.byId[id] || fam_[id], p)]).filter(([, d]) => d > 1));
      assert.deepEqual(off, [], `${tag}: ends on outlines and group borders`);
      const issues = check(m, vid).map(p => p.message);
      assert.deepEqual(issues.filter(p => !/ cross$/.test(p)), [], `${tag}: no overlap or line through a node`);
      got[tag] = issues.length;
    }
  }
  console.log(`# 4a.6 targets, crossings: ${JSON.stringify(got)}`);
  assert.deepEqual(got, want);
  // Q8: a line from a group ends on its border: a subnet to a NAT gateway in a sibling subnet, the VPC to a service it does not hold
  const g = layout(AWS, 'aws-on-aws'), e = id => g.edges.find(x => x.id === id);
  assert.ok(e('aws-private-a-nat') && e('aws-vpc-monitoring'), 'both drawn');
});

test('groups (§5.3): boxes nested by parent, titled "<label> [<kind>]", dashed by kind (region, availability zone, zone); a group holding nothing shown is a closed card of that title', () => {
  const g = layout(GCP, 'gcp-on-gcp'), f = Object.fromEntries(g.families.map(x => [x.id, x]));
  assert.deepEqual(g.families.map(x => [x.id, x.title, x.dashed, x.shape]), [['gcp-project', 'bookshop-prod [Project]', false, 'cloud-group'], ['gcp-region', 'europe-west1 [Region]', true, 'cloud-group'],
    ['gcp-network', 'bookshop-vpc [Network]', false, 'cloud-group'], ['gcp-subnet', 'data subnet, 10.10.0.0/24 [Subnetwork]', false, 'cloud-group'], ['gcp-zone-b', 'europe-west1-b [Zone]', true, 'cloud-group'], ['gcp-zone-c', 'europe-west1-c [Zone]', true, 'cloud-group']]);
  assert.equal(f['gcp-zone-b'].parent, 'gcp-subnet');
  const s = svgOf(g);
  assert.match(s, /class="family-box"[^>]*stroke="var\(--um-muted\)" stroke-dasharray="6 4"\/><text class="family-title"[^>]*data-o="gcp-region">europe-west1 \[Region\]</);
  assert.match(s, /class="family-box"[^>]*stroke="var\(--um-muted\)"\/><text class="family-title"[^>]*data-o="gcp-project">bookshop-prod \[Project\]</);
  assert.equal(f['gcp-project'].aria, 'Project bookshop-prod, holding 6 elements');
  // the zone's service hidden: the zone holds nothing shown, a closed card titled with its kind, dashed
  const m = structuredClone(GCP); m.views[0].nodeIds = m.views[0].nodeIds.filter(id => id !== 'gcp-db-standby');
  const h = layout(m, 'gcp-on-gcp'), z = h.byId['gcp-zone-c'];
  assert.ok(z && z.shape === 'cloud-group' && z.title === 'europe-west1-c [Zone]' && z.dashed);
  assert.match(svgOf(h), /data-shape="cloud-group"[^>]*aria-label="Zone europe-west1-c"><path[^>]*class="n-mask"\/><path[^>]*class="n-body"[^>]*stroke-dasharray="6 4"\/><g class="c-head"><text[^>]*text-anchor="middle" class="c-name" data-o="gcp-zone-c"[^>]*>europe-west1-c \[Zone\]</);
  // Delete hides a group: its contents are drawn in the next shown group
  const hid = apply(GCP, [{ op: 'hide', id: 'gcp-network', view: 'gcp-on-gcp' }]), k = layout(hid, 'gcp-on-gcp');
  assert.equal(k.families.find(x => x.id === 'gcp-subnet').parent, 'gcp-region');
});

test('the service card (§5.2): 180 to 280 px wide, 56 px tall at least; the label on two lines of 180 px, the full name under it; a label equal to its name drawn once', () => {
  const C = SHAPE['cloud-card'], sz = (label, name) => C.size({ label, name });
  assert.deepEqual(sz('A', 'B'), { w: 180, h: 56 }, 'the smallest card');
  const long = sz('A service with a label too long for one line of the card', 'Front Door and CDN Profiles with a name that wraps too');
  assert.ok(long.w <= 280 && long.h > 56, JSON.stringify(long));
  assert.ok(sz('y'.repeat(300), 'n').w <= 280, 'a long label is cut');
  const n = { id: 'a', label: 'Shop API', name: 'Cloud Run', x: 0, y: 0, ...sz('Shop API', 'Cloud Run'), aria: 'Product Shop API, Cloud Run' };
  const glyph = C.draw(n);
  assert.match(glyph, /class="cl-glyph" fill="none" stroke="var\(--um-muted\)"/); assert.doesNotMatch(glyph, /<image/);
  assert.match(glyph, /class="c-name" data-o="a"[^>]*>Shop API<\/text>.*class="c-st cl-name"[^>]*>Cloud Run</);
  const same = C.draw({ ...n, label: 'Cloud Run' });
  assert.equal((same.match(/>Cloud Run</g) || []).length, 1, 'drawn once');
  const lines = C.draw({ ...n, label: 'A service with a label too long for one line', ...C.size({ label: 'A service with a label too long for one line', name: 'Cloud Run' }) });
  assert.equal((lines.match(/class="c-name"/g) || []).length, 2, 'two lines');
});

// every vendor <image> (§5.2): meet, never slice, and no clip-path, filter, mask, opacity or transform on it or on what holds it in the card
const plain = (markup, img) => { const at = markup.indexOf(img), g = markup.lastIndexOf('<g class="node', at), head = markup.slice(g, at);
  return /preserveAspectRatio="xMidYMid meet"/.test(img) && !/clip-path|filter|mask|opacity|transform|slice/.test(img) && !/clip-path|filter=|mask=|opacity|transform/.test(head); };
test('icons only from the host\'s table, through <image> from a data URL: meet, 32 px on a 39 px tile, dark for a white icon; never clipped, filtered, masked, faded or transformed; markup or another address never drawn (S6, risks.md S2)', () => {
  const m = withIcons('gcp', GCP, { 'gcp/Cloud-SQL': { src: WH, dark: true, name: 'Cloud SQL' } }), g = layout(m, 'gcp-on-gcp'), { markup } = mapContext(m).buildView('gcp-on-gcp'), imgs = images(markup);
  assert.equal(imgs.length, 9, 'one per product card; the user has none');
  for (const i of imgs) { assert.ok(plain(markup, i), i); assert.match(i, /width="32" height="32"/); }
  for (const l of g.legend.filter(x => /<image/.test(x))) for (const i of images(l)) assert.ok(/preserveAspectRatio="xMidYMid meet"/.test(i) && !/clip-path|filter|mask|opacity|transform|slice/.test(i), i);
  assert.match(markup, /class="n-logo dark"\/><image class="cl-icon" href="data:image\/svg\+xml;base64,[^"]+" x="[\d.]+" y="[\d.]+" width="32" height="32"/, 'a white icon on the dark tile');
  assert.match(markup, /width="38.86" height="38.86" rx="8" class="n-logo"\/>/, 'a coloured one on the light tile, 34/28 of the icon');
  // an entry with markup, or a src that is not a data URL, is never drawn: the glyph
  const bad = withIcons('gcp', GCP, { 'gcp/Cloud-Run': { g: '<path d="M0 0" onload="x()"/>', src: 'https://example.invalid/i.svg', name: 'Cloud Run' } }), b = mapContext(bad).buildView('gcp-on-gcp').markup;
  assert.ok(!b.includes('onload') && !b.includes('example.invalid'), 'nothing of the entry drawn but its name');
  assert.equal(layout(bad, 'gcp-on-gcp').byId['gcp-api'].aria, 'Product Shop API, Cloud Run, icon not available');
  assert.equal(validate(bad).filter(p => p.rule === 'icon-missing').length, 2, 'both Cloud Run products: the pack given has no drawable icon for them');
});

test('a view with no table (offline, no pack): glyphs and full names derived from the ids, "icon not available" in each name; no legal line', () => {
  const g = layout(GCP, 'gcp-on-gcp'), s = svgOf(g);
  assert.equal(images(s).length, 0); assert.equal((s.match(/class="cl-glyph"/g) || []).length, 9);
  assert.deepEqual(['gcp-dns', 'gcp-queue', 'gcp-db'].map(id => g.byId[id].name), ['Cloud DNS', 'Pub/Sub', 'Cloud SQL']);
  assert.match(s, /class="c-st cl-name"[^>]*>Cloud Load Balancing</);
  assert.equal(g.byId['gcp-lb'].aria, 'Product Load balancer, Cloud Load Balancing, icon not available');
  assert.ok(!g.legal && !/cl-legal/.test(s) && !g.legend.some(l => l.includes(GCP_LEGAL)));
  assert.ok(g.legend.some(l => /<b>Icon not available<\/b>/.test(l)));
  const az = layout(AZ, 'az-on-azure'); assert.equal(az.byId['az-front-door'].name, 'Front Door and CDN Profiles');
});

test('Google\'s legal line (S9): under a picture that draws a Google icon, inside its bounds; the legend and describe() end with it; none without one, none on Azure\'s', () => {
  const m = withIcons('gcp', GCP), g = layout(m, 'gcp-on-gcp'), bare = layout(GCP, 'gcp-on-gcp'), { markup } = mapContext(m).buildView('gcp-on-gcp');
  assert.equal(g.legal.text, GCP_LEGAL);
  assert.ok(g.legal.y > Math.max(...g.nodes.map(n => n.y + n.h), ...g.families.map(f => f.y + f.h)), 'under the picture');
  assert.ok(g.legal.y + 3 <= g.bounds.y + g.bounds.h && g.legal.x >= g.bounds.x && g.bounds.h === bare.bounds.h + 18, 'inside its bounds');
  assert.match(markup, new RegExp(`<text class="cl-legal" x="[\\d.-]+" y="[\\d.-]+" fill="var\\(--um-muted\\)" style="font:400 10px var\\(--um-sans, sans-serif\\)">${GCP_LEGAL.replace(/\./g, '\\.')}</text>`));
  assert.match(g.legend.at(-1), /cl-legal/); assert.ok(g.legend.at(-1).includes(GCP_LEGAL));
  assert.equal(describe(m, 'gcp-on-gcp').split('\n').at(-1), GCP_LEGAL);
  assert.notEqual(describe(GCP, 'gcp-on-gcp').split('\n').at(-1), GCP_LEGAL);
  // one Google icon is enough; whatever the table's legal entry says, the type's words are drawn
  const one = { ...structuredClone(GCP), icons: { 'gcp/Cloud-SQL': { src: SQ, dark: false, name: 'Cloud SQL' } } };
  assert.equal(layout(one, 'gcp-on-gcp').legal.text, GCP_LEGAL);
  const azi = withIcons('azure', AZ), a = layout(azi, 'az-on-azure');
  assert.ok(!a.legal && images(mapContext(azi).buildView('az-on-azure').markup).length === 8 && !describe(azi, 'az-on-azure').includes(GCP_LEGAL), 'Azure\'s icons carry no Google line');
});

test('AWS\'s trademark line (4a.8, AWS\'s acceptance of 14 Nov 2026): under a picture that draws an AWS icon, inside its bounds; the legend and describe() end with it; none without one; never Google\'s', () => {
  const m = withIcons('aws', AWS), g = layout(m, 'aws-on-aws'), bare = layout(AWS, 'aws-on-aws'), { markup } = mapContext(m).buildView('aws-on-aws');
  assert.equal(g.legal.text, AWS_LEGAL);
  assert.ok(g.legal.y + 3 <= g.bounds.y + g.bounds.h && g.bounds.h === bare.bounds.h + 18, 'inside its bounds');
  assert.ok(markup.includes(`>${AWS_LEGAL}</text>`) && !markup.includes(GCP_LEGAL));
  assert.ok(g.legend.at(-1).includes(AWS_LEGAL));
  assert.equal(describe(m, 'aws-on-aws').split('\n').at(-1), AWS_LEGAL);
  assert.ok(!bare.legal && !describe(AWS, 'aws-on-aws').includes(AWS_LEGAL), 'no icon, no line');
  assert.equal(bare.nodes.find(n => n.id === 'aws-nat-a').name, 'Amazon VPC NAT Gateway', 'a derived name: hyphens and underscores as spaces');
  // each icon drawn unmodified, its service name beside it
  assert.equal(images(markup).length, 15); for (const i of images(markup)) assert.match(i, /preserveAspectRatio="xMidYMid meet"/);
  const words = id => [...markup.split(`data-id="${id}"`)[1].split('</g></g>')[0].matchAll(/class="c-st cl-name"[^>]*>([^<]*)</g)].map(x => x[1]).join(' ');
  for (const n of g.nodes.filter(n => n.img)) assert.equal(words(n.id), n.name, `${n.id}: the service name beside its icon`);
});

test('the layout is not edited after layoutTyped: drawn twice from one memo, the same markup (§2.5); a name arriving with a fetched pack lays the view out again', () => {
  const m = withIcons('gcp', GCP), memos = {}, first = mapContext(m, { memos }).buildView('gcp-on-gcp'), pts = JSON.stringify(memos['gcp-on-gcp'].g.edges.map(e => e.pts));
  const second = mapContext(m, { memos }).buildView('gcp-on-gcp');
  assert.equal(memos['gcp-on-gcp'].runs, 1); assert.equal(unid(second.markup), unid(first.markup)); assert.equal(JSON.stringify(memos['gcp-on-gcp'].g.edges.map(e => e.pts)), pts);
  const named = withIcons('gcp', GCP, { 'gcp/Cloud-SQL': { src: SQ, dark: false, name: 'Cloud SQL for PostgreSQL, a managed relational database' } });
  const third = mapContext(named, { memos }).buildView('gcp-on-gcp');
  assert.equal(memos['gcp-on-gcp'].runs, 2, 'a longer name sizes the card again');
  assert.match(third.markup, /managed relational/);
});

test('names, reading order and legend (A1): groups and what they hold, depth first, then the lines; each icon drawn with its full name, the group kinds, the user, the line', () => {
  const m = withIcons('gcp', GCP), g = layout(m, 'gcp-on-gcp'), s = svgOf(g);
  assert.equal(g.byId['gcp-api'].aria, 'Product Shop API, Cloud Run');
  assert.equal(g.byId['gcp-users'].aria, 'User Shoppers');
  assert.match(s, /data-shape="cloud-card" tabindex="-1" role="img" aria-label="Product Shop API, Cloud Run"/);
  assert.match(s, /data-shape="cloud-user" tabindex="-1" role="img" aria-label="User Shoppers"/);
  assert.equal(g.edges.find(e => e.id === 'gcp-users-lb').aria, 'Path HTTPS from Shoppers to Load balancer');
  assert.deepEqual(g.order.slice(0, 9), ['gcp-users', 'gcp-project', 'gcp-dns', 'gcp-lb', 'gcp-cdn', 'gcp-assets', 'gcp-queue', 'gcp-region', 'gcp-api']);
  assert.deepEqual(g.order.slice(16), GCP.edges.map(e => e.id));
  const L = g.legend.map(l => (/<b>([^<]+)<\/b>/.exec(l) || [])[1]).filter(Boolean);
  assert.deepEqual(L, ['Cloud DNS', 'Cloud Load Balancing', 'Cloud CDN', 'Cloud Storage', 'Pub Sub', 'Cloud Run', 'Cloud SQL', 'Project', 'Region', 'Network', 'Subnetwork', 'Zone', 'User', 'Path']);
  assert.match(g.legend[0], /<span>icon Cloud-DNS<\/span>/);
});

test('describe(): the groups as an outline, each service with its full name, then the connections', () => {
  const d = describe(AZ, 'az-on-azure').split('\n');
  assert.equal(d[0], 'Bookshop on Azure: an Azure diagram of 14 elements and 9 connections.');
  assert.deepEqual(d.slice(1, 5), ['Subscription Bookshop production, holding 1 element.', '  Resource group rg-bookshop-prod, holding 3 elements.',
    '    Service CDN and routing, Front Door and CDN Profiles, icon not available.', '    Service Logs and alerts, Monitor, icon not available.']);
  assert.equal(d.at(-1), 'Connector logs, metrics from snet-apps to Logs and alerts.');
  assert.equal(d.length, 1 + 14 + 9);
  assert.equal(describe(AWS, 'aws-on-aws').split('\n')[0], 'Bookshop on AWS: an AWS diagram of 25 elements and 17 connections.');
});

test('the PDF\'s tables (§5.7): a service\'s and a group\'s kind; a service\'s full name, icon id and group', () => {
  const m = withIcons('azure', AZ), v = m.views[0];
  assert.deepEqual(['az-api', 'az-vnet', 'az-rg', 'nowhere'].map(id => T.azure.word(m, id)), ['Service', 'Virtual network', 'Resource group', null]);
  assert.deepEqual(T.azure.rows(m, v, 'az-api'), ['App Services', 'icon App-Services', 'in snet-apps [Subnet]']);
  assert.equal(T.azure.rows(m, v, 'az-vnet'), null);
  assert.deepEqual(T.gcp.rows(GCP, GCP.views[0], 'gcp-dns'), ['Cloud DNS', 'icon Cloud-DNS', 'in bookshop-prod [Project]']);
  assert.equal(T.gcp.word(GCP, 'gcp-users'), 'User'); assert.equal(T.aws.word(AWS, 'aws-nat-a'), 'Resource');
});

// ---- §5.5: validators, each with a passing and a failing case, in each family
const N = (id, type, label, parent, props) => ({ id, type, label, ...(parent ? { parent } : {}), ...(props ? { props } : {}) });
const BREAKS = {
  gcp: { 'group-kind': m => { m.nodes.find(n => n.id === 'gcp-region').props.zoneType = 'continent'; return ['gcp-region']; },
    'group-nesting': m => { m.nodes.find(n => n.id === 'gcp-subnet').parent = 'gcp-project'; return ['gcp-subnet', 'gcp-project']; },
    'line-inside': m => { m.edges.push({ id: 'in', type: 'gcp.Path', from: 'gcp-region', to: 'gcp-db' }); return ['in', 'gcp-region', 'gcp-db']; },
    'icon-set': m => { delete m.nodes.find(n => n.id === 'gcp-dns').props; return ['gcp-dns']; },
    'icon-missing': m => { m.icons = table('gcp', m); delete m.icons['gcp/Cloud-CDN']; return ['gcp-cdn']; } },
  azure: { 'group-kind': m => { delete m.nodes.find(n => n.id === 'az-vnet').props; return ['az-vnet']; },
    'group-nesting': m => { m.nodes.find(n => n.id === 'az-monitor').parent = 'az-front-door'; return ['az-monitor', 'az-front-door']; },
    'line-inside': m => { m.edges.push({ id: 'in', type: 'azure.Connector', from: 'az-rg', to: 'az-rg' }); return ['in', 'az-rg']; },
    'icon-set': m => { m.nodes.find(n => n.id === 'az-db').props.icon = ''; return ['az-db']; },
    'icon-missing': m => { m.icons = { 'azure/Monitor': { src: SQ, name: 'Monitor' } }; return ['az-api', 'az-assets', 'az-db', 'az-front-door', 'az-queue', 'az-vault', 'az-worker']; } },
  aws: { 'group-kind': m => { m.nodes.find(n => n.id === 'aws-vpc').props.groupType = 'VPC'; return ['aws-vpc']; },
    'group-nesting': m => { m.nodes.find(n => n.id === 'aws-vpc').parent = 'aws-cloud'; return ['aws-vpc', 'aws-cloud']; },
    'line-inside': m => { m.edges.push({ id: 'in', type: 'aws.Connection', from: 'aws-db', to: 'aws-vpc' }); return ['in', 'aws-db', 'aws-vpc']; },
    'icon-set': m => { delete m.nodes.find(n => n.id === 'aws-nat-a').props.icon; return ['aws-nat-a']; },
    'icon-missing': m => { m.icons = table('aws', m); delete m.icons['aws/Amazon-RDS']; return ['aws-db', 'aws-db-standby']; } },
};
test('validators: each target breaks no rule; each rule fails on a model that breaks it, naming its rule and its elements, at its level, in validate() too', () => {
  for (const [fam, M] of TARGETS) {
    assert.deepEqual(T[fam].validate(M), [], fam);
    assert.deepEqual(T[fam].validate(withIcons(fam, M)), [], `${fam} with its pack`);
    for (const [rule, broke] of Object.entries(BREAKS[fam])) {
      const m = structuredClone(M), ids = broke(m), got = T[fam].validate(m);
      const mine = got.filter(p => p.rule === rule);
      assert.ok(mine.length > 0 && got.every(p => p.rule === rule), `${fam} ${rule}: ${JSON.stringify(got)}`);
      assert.deepEqual([...new Set(mine.flatMap(p => p.ids))].sort(), [...ids].sort(), `${fam} ${rule}`);
      for (const p of mine) { assert.match(p.message, new RegExp('^' + rule + ': ')); assert.equal(p.level, ['group-kind', 'line-inside'].includes(rule) ? 'error' : 'warning', `${fam} ${rule}`);
        assert.ok(validate(m).some(q => q.rule === rule && q.path === p.path), `${fam} ${rule}: in validate()`); }
    }
  }
  // group-nesting, each family's table: what passes and what warns
  const pair = (fam, kind, up) => { const F = { aws: ['aws.Group', 'groupType'], gcp: ['gcp.Zone', 'zoneType'], azure: ['azure.Group', 'groupType'] }[fam];
    return T[fam].validate({ schemaVersion: 2, nodes: [N('o', F[0], 'O', null, { [F[1]]: up }), N('i', F[0], 'I', 'o', { [F[1]]: kind })], edges: [], views: [] }).map(p => `${p.level} ${p.rule}`); };
  for (const [fam, k, up] of [['aws', 'region', 'cloud'], ['aws', 'account', 'account'], ['aws', 'availability-zone', 'region'], ['aws', 'private-subnet', 'vpc'], ['aws', 'security-group', 'public-subnet'], ['aws', 'generic', 'security-group'], ['aws', 'vpc', 'generic'],
    ['gcp', 'network', 'project'], ['gcp', 'zone', 'subnetwork'], ['gcp', 'region', 'project'], ['azure', 'region', 'subscription'], ['azure', 'virtual-network', 'resource-group'], ['azure', 'subnet', 'virtual-network']]) assert.deepEqual(pair(fam, k, up), [], `${fam} ${k} in ${up}`);
  for (const [fam, k, up] of [['aws', 'vpc', 'cloud'], ['aws', 'cloud', 'region'], ['aws', 'public-subnet', 'region'], ['gcp', 'project', 'region'], ['gcp', 'subnetwork', 'region'], ['azure', 'subnet', 'region'], ['azure', 'resource-group', 'region']])
    assert.deepEqual(pair(fam, k, up), ['warning group-nesting'], `${fam} ${k} in ${up}`);
  assert.equal(T.gcp.validate({ schemaVersion: 2, nodes: [N('o', 'gcp.Zone', 'O', null, { zoneType: 'region' }), N('i', 'gcp.Zone', 'I', 'o', { zoneType: 'subnetwork' })], edges: [], views: [] })[0].message,
    'group-nesting: "I", a Subnetwork group, sits in "O", a Region group: it sits in Network');
  // a user names no icon and is not warned; a product with none is
  assert.deepEqual(T.gcp.validate({ schemaVersion: 2, nodes: [N('u', 'gcp.User', 'U')], edges: [], views: [] }), []);
});

// ---- §5.6: editing
test('the editing hooks: a line refused between a group and what it holds; the palette\'s entries added into the group selected; a group deleted says what it held; the Owner field', () => {
  const v = GCP.views[0];
  assert.equal(T.gcp.edits.connect(GCP, v, 'gcp-api', 'gcp-db'), null, 'two services: the default');
  assert.equal(T.gcp.edits.connect(GCP, v, 'gcp-network', 'gcp-lb'), null, 'a group and a service it does not hold');
  assert.deepEqual(T.gcp.edits.connect(GCP, v, 'gcp-region', 'gcp-db'), { error: 'A line cannot join the region and what it holds' });
  assert.deepEqual(T.gcp.edits.connect(GCP, v, 'gcp-db', 'gcp-network'), { error: 'A line cannot join the network and what it holds' });
  assert.deepEqual(T.aws.edits.connect(AWS, AWS.views[0], 'aws-vpc', 'aws-vpc'), { error: 'A line cannot join the VPC and what it holds' });
  assert.deepEqual(T.azure.edits.connect(AZ, AZ.views[0], 'az-rg', 'az-api'), { error: 'A line cannot join the resource group and what it holds' });
  // add: a group's kind from its palette entry; into the group selected, else at the top
  const sub = T.gcp.elements.find(e => e.label === 'Subnetwork'), prod = T.gcp.elements.find(e => e.label === 'Product');
  assert.deepEqual(T.gcp.edits.add(GCP, v, sub, 'apps subnet', { sel: ['gcp-network'] }), [{ op: 'add', element: { id: 'subnetwork1', type: 'gcp.Zone', label: 'apps subnet', props: { zoneType: 'subnetwork' }, parent: 'gcp-network' }, view: 'gcp-on-gcp' }]);
  assert.deepEqual(T.gcp.edits.add(GCP, v, prod, 'Cache', { sel: ['gcp-api'] }), [{ op: 'add', element: { id: 'product1', type: 'gcp.Product', label: 'Cache' }, view: 'gcp-on-gcp' }], 'a service selected: at the top');
  assert.deepEqual(T.gcp.edits.add(GCP, v, prod, 'Cache', null)[0].element.parent, undefined);
  for (const [fam, M] of TARGETS) for (const e of T[fam].elements) { const m = apply(M, T[fam].edits.add(M, M.views[0], e, 'New', null));
    assert.deepEqual(validate(m).filter(p => p.level === 'error'), [], `${fam} ${e.label}`); }
  // remove: Shift + Delete on a group counts what goes with it; Delete is the default (hide)
  assert.deepEqual(T.gcp.edits.remove(GCP, v, ['gcp-region'], true), { commands: [{ op: 'delete', id: 'gcp-region' }], say: 'Deleted Region europe-west1 and the 8 elements it held' });
  assert.equal(T.gcp.edits.remove(GCP, v, ['gcp-region'], false), null);
  assert.equal(T.gcp.edits.remove(GCP, v, ['gcp-api'], true), null);
  assert.equal(T.aws.edits.remove(AWS, AWS.views[0], ['aws-az-a', 'aws-az-b'], true).say, 'Deleted 2 groups and the 12 elements they held');
  const gone = apply(GCP, T.gcp.edits.remove(GCP, v, ['gcp-region'], true).commands);
  assert.ok(!gone.nodes.some(n => ['gcp-api', 'gcp-db', 'gcp-zone-c'].includes(n.id)) && !gone.edges.some(e => e.id === 'gcp-lb-api'), 'what it holds and their lines go');
  assert.deepEqual(validate(gone), []);
  // the Owner field: every group, its kind in brackets; none for a line
  assert.deepEqual(T.gcp.owners(GCP, GCP.nodes.find(n => n.id === 'gcp-api')).map(o => o.label), ['bookshop-prod [Project]', 'europe-west1 [Region]', 'bookshop-vpc [Network]',
    'data subnet, 10.10.0.0/24 [Subnetwork]', 'europe-west1-b [Zone]', 'europe-west1-c [Zone]']);
  assert.equal(T.gcp.owners(GCP, GCP.edges[0]), null);
  // a drop into a group emits reparent (stage 2's): the service is then drawn in it
  const moved = apply(GCP, [{ op: 'reparent', id: 'gcp-queue', parent: 'gcp-region' }]), g = layout(moved, 'gcp-on-gcp');
  assert.ok(g.families.find(f => f.id === 'gcp-region').nodeIds.includes('gcp-queue'));
});

test('save and reopen (DoD 6): a 30-step session undoes and redoes to byte-identical models, and reopening its saved JSON midway ends where the session does', () => {
  const steps = [];
  for (let i = 0; i < 5; i++) steps.push(
    [{ op: 'add', element: N(`z${i}`, 'gcp.Zone', `zone ${i}`, 'gcp-region', { zoneType: 'zone' }), view: 'gcp-on-gcp' }],
    [{ op: 'add', element: N(`p${i}`, 'gcp.Product', `Job ${i}`, `z${i}`, { icon: 'Cloud-Run' }), view: 'gcp-on-gcp' }],
    [{ op: 'add', element: { id: `l${i}`, type: 'gcp.Path', from: 'gcp-api', to: `p${i}`, label: 'runs' }, view: 'gcp-on-gcp' }],
    [{ op: 'set', id: `p${i}`, path: 'props.icon', value: 'Cloud-Functions' }],
    [[{ op: 'set', id: `l${i}`, path: 'label', value: `HTTP ${i}` }], [{ op: 'reparent', id: `p${i}`, parent: 'gcp-project' }], [{ op: 'set', id: `z${i}`, path: 'props.zoneType', value: 'generic' }]][i % 3],
    [[{ op: 'hide', id: `z${i}`, view: 'gcp-on-gcp' }], [{ op: 'delete', id: `z${i}` }], [{ op: 'set', id: `p${i}`, path: 'label', value: `Renamed ${i}` }]][i % 3]);
  assert.equal(steps.length, 30);
  const h = history(GCP), seen = [JSON.stringify(h.model)];
  for (const s of steps) { h.push(apply(h.model, s)); seen.push(JSON.stringify(h.model)); assert.deepEqual(validate(h.model).filter(p => p.level === 'error'), [], `step ${seen.length - 1}`); }
  for (let i = 29; i >= 0; i--) assert.equal(JSON.stringify(h.undo()), seen[i], `undo to ${i}`);
  for (let i = 1; i <= 30; i++) assert.equal(JSON.stringify(h.redo()), seen[i], `redo to ${i}`);
  const reopened = steps.slice(15).reduce((m, s) => apply(m, s), JSON.parse(seen[15]));
  assert.equal(JSON.stringify(reopened), seen[30]);
  const memos = {}, draw = (m, o) => unid(mapContext(m, o).buildView('gcp-on-gcp').markup);
  let session; for (let i = 1; i <= 30; i++) session = draw(JSON.parse(seen[i]), { memos });
  assert.ok(memos['gcp-on-gcp'].runs > 1);
  assert.equal(session, draw(reopened));
  assert.equal(describe(reopened, 'gcp-on-gcp'), describe(JSON.parse(seen[30]), 'gcp-on-gcp'));
});

// §11: 60 services in five levels of groups, 80 connections (P1): a project, two regions, a network in each, two subnetworks in
// each network and two zones in each subnetwork; six services in each zone, three in each region, six in the project
const STRESS = (() => {
  const nodes = [N('p', 'gcp.Zone', 'bookshop-prod', null, { zoneType: 'project' })], svc = [], put = (parent, k) => { for (let i = 0; i < k; i++) { const id = `s${svc.length}`; svc.push(id); nodes.push(N(id, 'gcp.Product', `Service ${svc.length}`, parent, { icon: ['Cloud-Run', 'Cloud-SQL', 'Pub-Sub'][svc.length % 3] })); } };
  put('p', 6);
  for (const r of [0, 1]) { nodes.push(N(`r${r}`, 'gcp.Zone', `region ${r}`, 'p', { zoneType: 'region' }), N(`n${r}`, 'gcp.Zone', `network ${r}`, `r${r}`, { zoneType: 'network' })); put(`r${r}`, 3);
    for (const s of [0, 1]) { nodes.push(N(`r${r}s${s}`, 'gcp.Zone', `subnetwork ${r}.${s}`, `n${r}`, { zoneType: 'subnetwork' }));
      for (const z of [0, 1]) { nodes.push(N(`r${r}s${s}z${z}`, 'gcp.Zone', `zone ${r}.${s}.${z}`, `r${r}s${s}`, { zoneType: 'zone' })); put(`r${r}s${s}z${z}`, 6); } } }
  const edges = svc.slice(1).map((id, i) => ({ id: `c${i}`, type: 'gcp.Path', from: svc[i], to: id, label: i % 2 ? 'gRPC' : 'HTTPS' }));
  for (let i = 0; edges.length < 80; i++) edges.push({ id: `x${i}`, type: 'gcp.Path', from: svc[i * 3 % 60], to: svc[(i * 3 + 13) % 60] });
  return { schemaVersion: 2, title: 'stress', nodes, edges, views: [{ id: 'v', diagram: 'gcp', nodeIds: nodes.map(n => n.id) }] };
})();
test('P1 (§11, decision 20): on 60 services in five levels of groups and 80 connections, a full layout, a service renamed, its icon changed, moved into another group and a connection added, laid out and drawn under CI\'s 1 s ceiling, the 100 ms target printed (CPU, best of five) (timed)', () => {
  assert.equal(STRESS.nodes.filter(n => n.type === 'gcp.Product').length, 60); assert.equal(STRESS.edges.length, 80); assert.deepEqual(validate(STRESS), []);
  const M = withIcons('gcp', STRESS, { 'gcp/Cloud-Functions': { src: SQ, dark: false, name: 'Cloud Functions' } });
  const timed = f => { const c = process.cpuUsage(); f(); const u = process.cpuUsage(c); return (u.user + u.system) / 1000; };
  const memos = {}, draw = m => mapContext(m, { memos }).buildView('v');
  draw(M);
  const runs = [0, 1, 2, 3, 4].map(k => ({ full: timed(() => mapContext(M).buildView('v')),
    rename: timed(() => draw(apply(M, [{ op: 'set', id: 's7', path: 'label', value: `Renamed service ${'x'.repeat(3 + 4 * k)}` }]))),
    icon: timed(() => draw(apply(M, [{ op: 'set', id: 's8', path: 'props.icon', value: k % 2 ? 'Cloud-Functions' : 'Pub-Sub' }]))),
    move: timed(() => draw(apply(M, [{ op: 'reparent', id: 's20', parent: `r1s${k % 2}z${k % 2}` }]))),
    connect: timed(() => draw(apply(M, [{ op: 'add', element: { id: `new${k}`, type: 'gcp.Path', from: 's2', to: `s${30 + k}` }, view: 'v' }]))) }));
  const best = k => Math.min(...runs.map(r => r[k]));
  for (const k of ['full', 'rename', 'icon', 'move', 'connect']) assert.ok(best(k) < 1000, `${k} ${best(k)} ms`);
  console.log(`# P1 target 100 ms: a service renamed ${best('rename').toFixed(1)} ms, its icon changed ${best('icon').toFixed(1)} ms, moved into another group ${best('move').toFixed(1)} ms, a connection added ${best('connect').toFixed(1)} ms; full layout ${best('full').toFixed(1)} ms; routes ${JSON.stringify(layout(M, 'v').stats)}`);
});

test('audit 2: a node with no type in an AWS or Azure view is a card, not a user neither family has', () => {
  for (const fam of ['aws', 'azure']) {
    const m = { schemaVersion: 2, nodes: [{ id: 'x', label: 'Thing' }], edges: [], views: [{ id: 'v', diagram: fam, nodeIds: ['x'] }] };
    const n = layout(m, 'v').byId.x;
    assert.equal(n.shape, 'cloud-card', fam); assert.ok(!/^User /.test(n.aria), n.aria);
    assert.notEqual(T[fam].word(m, 'x'), 'User', fam);
  }
});

test('audit 2: a pin of 1e308 lays out without walking every column between', () => {
  const m = structuredClone(AWS); m.views[0].layout = { ...(m.views[0].layout || {}), [m.views[0].nodeIds.find(id => !/group/i.test(m.nodes.find(n => n.id === id).type))]: [1e308, 0] };
  assert.ok(layout(m, m.views[0].id).nodes.length);
});

test('audit 7: a line listed twice in view.edges is drawn, read and counted once', () => {
  for (const [a, id] of [[GCP, 'gcp-api-db'], [AWS, 'aws-users-dns']]) {
    const m = structuredClone(a), v = m.views[0], once = structuredClone(a), t = m.edges.find(e => e.id === id).type;
    once.views[0].edges = m.edges.filter(e => e.type === t).map(e => e.id); v.edges = [...once.views[0].edges, id];
    const g = layout(m, v.id);
    assert.equal(g.edges.filter(e => e.id === id).length, 1, id); assert.equal(g.order.filter(x => x === id).length, 1, id);
    assert.equal(describe(m, v.id), describe(once, v.id), id);
  }
});

test('audit 8: a card with no type but a given icon draws the legal line, so describe() ends with it too; its name has a kind word', () => {
  for (const [fam, legal] of [['aws', AWS_LEGAL], ['gcp', GCP_LEGAL]]) {
    const m = { schemaVersion: 2, icons: { [fam + '/run']: { src: 'data:image/svg+xml;base64,PHN2Zy8+', name: 'Run' } }, nodes: [{ id: 'a', label: 'Shop', props: { icon: 'run' } }], edges: [], views: [{ id: 'v', diagram: fam, nodeIds: ['a'] }] };
    const g = layout(m, 'v'), text = describe(m, 'v');
    assert.ok(g.legal && text.endsWith(legal), text);
    assert.equal(g.nodes[0].aria, 'Element Shop, Run');
  }
});

test('audit 18: group-nesting and group-kind pick "an" before a vowel and say a missing kind plainly', () => {
  const m = { schemaVersion: 2, nodes: [
    { id: 'vpc', type: 'aws.Group', label: 'vpc-main', props: { groupType: 'vpc' } },
    { id: 'acct', type: 'aws.Group', label: 'Shop account', parent: 'vpc', props: { groupType: 'account' } },
    { id: 'az', type: 'aws.Group', label: 'eu-west-1a', parent: 'acct', props: { groupType: 'availability-zone' } },
    { id: 'bare', type: 'aws.Group', label: 'Bare' }],
  edges: [], views: [{ id: 'v', diagram: 'aws', nodeIds: ['vpc', 'acct', 'az', 'bare'] }] };
  const said = validate(m).filter(p => /^group-/.test(p.rule)).map(p => p.message);
  assert.ok(said.some(s => s.includes('"Shop account", an Account group, sits in "vpc-main", a VPC group')), said.join('\n'));
  assert.ok(said.some(s => s.includes('"eu-west-1a", an Availability zone group, sits in "Shop account", an Account group')), said.join('\n'));
  assert.ok(said.every(s => !/\ba [AEIOU]/.test(s) && !/null/.test(s)), said.join('\n'));
  assert.ok(said.some(s => s.startsWith('group-kind: "Bare" has no groupType')), said.join('\n'));
});

test('audit 19: a service is not moved into a group it has a line to (Owner field or drop), in connect\'s words; the Owner field leaves the group out', () => {
  const m = { schemaVersion: 2, nodes: [
    { id: 'proj', type: 'gcp.Zone', label: 'Shop', props: { zoneType: 'project' } },
    { id: 'net', type: 'gcp.Zone', label: 'VPC', parent: 'proj', props: { zoneType: 'network' } },
    { id: 'sub', type: 'gcp.Zone', label: 'data', parent: 'net', props: { zoneType: 'subnetwork' } },
    { id: 'other', type: 'gcp.Zone', label: 'Other', parent: 'proj', props: { zoneType: 'network' } },
    { id: 'api', type: 'gcp.Product', label: 'API', parent: 'proj', props: { icon: 'cloud-run' } },
    { id: 'db', type: 'gcp.Product', label: 'DB', parent: 'api', props: { icon: 'cloud-sql' } }],
  edges: [{ id: 'p1', type: 'gcp.Path', from: 'api', to: 'net', label: 'peers' }],
  views: [{ id: 'v', diagram: 'gcp', nodeIds: ['proj', 'net', 'sub', 'other', 'api'] }] }, V = m.views[0], G = T.gcp;
  const errs = x => validate(x).filter(p => p.level === 'error').map(p => p.message);
  assert.deepEqual(errs(m), []);
  assert.equal(G.edits.connect(m, V, 'api', 'net'), null, 'the line itself is allowed: neither holds the other');
  const refused = { error: 'A line cannot join the network and what it holds' };
  assert.deepEqual(G.edits.owner(m, V, 'api', 'net'), refused);
  assert.deepEqual(G.edits.owner(m, V, 'api', 'sub'), refused, 'into a group inside it: the network would hold it all the same');
  assert.equal(G.edits.owner(m, V, 'api', 'other'), null, 'another group: the default reparent');
  assert.equal(G.edits.owner(m, V, 'api', null), null);
  assert.deepEqual(errs(apply(m, [{ op: 'reparent', id: 'api', parent: 'other' }])), []);
  // what it holds counts too: a line from the db inside api to the network
  const m2 = structuredClone(m); m2.edges[0] = { id: 'p1', type: 'gcp.Path', from: 'db', to: 'net' };
  assert.deepEqual(G.edits.owner(m2, V, 'api', 'net'), refused);
  assert.deepEqual(G.owners(m, m.nodes.find(n => n.id === 'api')).map(o => o.id), ['proj', 'other']);
  assert.deepEqual(G.owners(m, m.nodes.find(n => n.id === 'db')).map(o => o.id), ['proj', 'net', 'sub', 'other'], 'db has no line: every group');
});

test('audit 19: a group with no kind is told to take one, not said to be one', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'shop', type: 'gcp.Zone', label: 'Shop' }], views: [{ id: 'v', diagram: 'gcp', nodeIds: ['shop'] }] };
  assert.deepEqual(validate(m).filter(p => p.rule === 'group-kind').map(p => p.message),
    ['group-kind: "Shop" has no zoneType: give it one of project, region, zone, network, subnetwork, generic']);
});

test('audit 21: a view\'s own line (view.edges object) between a group and what it holds is a line-inside error, and the Owner field refuses a move its own line forbids', () => {
  for (const [fam, EXM, vid] of TARGETS) {
    if (fam === 'aws' && !CLOUD_AWS) continue;
    const D = CLOUD_DEFS[fam], line = D.lines[0].type, group = D.elements[0].type, m = structuredClone(EXM), v = m.views.find(x => x.id === vid);
    const up = id => { const out = []; for (let p = m.nodes.find(n => n.id === id)?.parent; p != null; p = m.nodes.find(n => n.id === p)?.parent) out.push(p); return out; };
    const kid = m.nodes.find(n => n.type !== group && n.parent != null && v.nodeIds.includes(n.id)), g = up(kid.id).find(p => v.nodeIds.includes(p));
    v.edges = [...m.edges.map(e => e.id), { id: 'own-1', type: line, from: g, to: kid.id }];
    const p = validate(m).filter(x => x.rule === 'line-inside');
    assert.deepEqual(p.map(x => [x.path, x.ids]), [[`views[${m.views.indexOf(v)}].edges[${v.edges.length - 1}]`, ['own-1', g, kid.id]]], fam);
    // an own line from a service to a group it is not in: the Owner field offers that group no more, and the hook refuses the move
    const other = m.nodes.find(n => n.type === group && n.id !== kid.parent && !up(kid.id).includes(n.id) && !up(n.id).includes(kid.id));
    v.edges[v.edges.length - 1] = { id: 'own-2', type: line, from: kid.id, to: other.id };
    assert.ok(layout(m, vid).edges.some(e => e.id === 'own-2'), `${fam}: drawn`);
    assert.ok(!D.owners(m, kid).some(o => o.id === other.id), `${fam}: not offered`);
    assert.match(D.edits.owner(m, v, kid.id, other.id).error, /A line cannot join/, fam);
  }
});

// audit 23: a line break the author typed (a Mermaid <br>) in a card's label or a group's title is a line each, as the UML and C4
// boxes draw it: never one <text> holding the break, which SVG draws as a space; nothing is in the way
test('a line break in a cloud card or group name is drawn as a new line (audit 23)', async () => {
  const { svgOf } = await import('../src/draw/svg.js');
  const NL = String.fromCharCode(10), br = x => { if (Array.isArray(x)) return x.forEach(br); if (x && typeof x === 'object') { if (typeof x.label === 'string' && x.label.includes(' ')) x.label = x.label.replace(' ', NL); Object.values(x).forEach(br); } };
  for (const f of ['bookshop-aws', 'bookshop-azure', 'bookshop-gcp']) {
    const m = JSON.parse(readFileSync(new URL(`../examples/${f}.json`, import.meta.url), 'utf8')), vid = m.views[0].id, other = m => check(m, vid, { throughBoxes: true }).filter(p => !/ cross$/.test(p.message)).length, before = other(m); br(m.nodes);
    const t = [...svgOf(layout(m, vid)).matchAll(/<text(?:[^>"]|"[^"]*")*>([^<]*)<\/text>/g)].map(x => x[1]);
    assert.deepEqual(t.filter(x => /[\r\n]/.test(x)), [], `${f}: no text holds a break`);
    // (no issue but a crossing, a line through a group counted: since audit 71 the box pass takes a crossing over a line through
    // a group, and aws's taller broken cards leave it one more crossing, 3 where 2, with none of the eight lines through a group
    // the view drew before)
    assert.ok(other(m) <= before, `${f}: nothing more in the way`);
  }
});

test('audit 23: a view that lists its lines draws only its family\'s kind, as with no list (a listed uml.Dependency, model or own, is left out)', () => {
  for (const [fam, EXM, vid] of TARGETS) {
    if (fam === 'aws' && !CLOUD_AWS) continue;
    const D = CLOUD_DEFS[fam], line = D.lines[0].type, m = structuredClone(EXM), v = m.views.find(x => x.id === vid);
    const [a, b] = v.nodeIds.filter(id => m.nodes.some(n => n.id === id && n.type !== D.elements[0].type));
    m.edges.push({ id: 'dep1', type: 'uml.Dependency', from: a, to: b, label: 'not a line of this family' });
    const before = layout(m, vid).edges.map(e => e.id);
    assert.ok(!before.includes('dep1'), `${fam}: no list, not drawn`);
    v.edges = [...before, 'dep1', { id: 'own-dep', type: 'uml.Dependency', from: a, to: b }, { id: 'own-ok', type: line, from: a, to: b }];
    const got = layout(m, vid).edges.map(e => e.id);
    assert.deepEqual(got.filter(id => !before.includes(id)), ['own-ok'], `${fam}: listed, only the family's own line is added`);
    assert.ok(!describe(m, vid).includes('not a line of this family'), fam);
  }
});

test('audit 24: a group whose name has line breaks keeps clear of a card it does not hold (its header room reserved, not grown over the card)', () => {
  for (const lab of ['europe-west1\nprimary', 'europe-west1\nprimary\nlondon']) {
    const m = structuredClone(GCP); m.nodes.find(x => x.id === 'gcp-region').label = lab;
    const g = layout(m, 'gcp-on-gcp'), F = g.families.find(f => f.id === 'gcp-region'), at = new Map(m.nodes.map(n => [n.id, n]));
    const under = id => { for (let p = at.get(id)?.parent; p != null; p = at.get(p)?.parent) if (p === 'gcp-region') return true; return false; };
    const foreign = g.nodes.filter(c => !under(c.id) && meets(c, F)).map(c => c.id);
    assert.deepEqual(foreign, [], `${JSON.stringify(lab)}: the region box covers cards it does not hold`);
    assert.ok(!check(m, 'gcp-on-gcp').some(p => /header crossed/.test(p.message)), `${JSON.stringify(lab)}: a line crosses the region's header`);
  }
});

test('audit 25: a full name the id does not spell is the same with or without a pack ("Pub/Sub"), from the names icons/packs.json holds, which the module\'s copy equals', () => {
  const P = read('../icons/packs.json'), mine = Object.fromEntries(Object.entries(P).filter(([, r]) => r && r.names).flatMap(([k, r]) => Object.entries(r.names).map(([i, n]) => [k + '/' + i, n])));
  assert.deepEqual({ ...CL_NAMES }, mine);
  assert.match(describe(GCP, 'gcp-on-gcp'), /Product Order queue, Pub\/Sub, icon not available\./);
  assert.equal(layout(GCP, 'gcp-on-gcp').byId['gcp-queue'].aria, 'Product Order queue, Pub/Sub, icon not available');
});

// audit 26: a cloud card's name wrapped in two (wrap2) and cut (fit) measured text quadratic in its length; now in a few
// measures of it, as a map card's (layout.test.mjs)
test('audit 26: a cloud card whose name runs to 16,000 characters is drawn measuring it a few times, not once per word', () => {
  let chars = 0; const measure = (s, px) => { chars += s.length; return s.length * px * .55; }, long = 'word '.repeat(3200).trim();
  const m = { schemaVersion: 2, nodes: [{ id: 'p', type: 'gcp.Product', label: long, props: { icon: 'Cloud-DNS' } }, { id: 'q', type: 'gcp.Product', label: 'DNS' }], views: [{ id: 'v', diagram: 'gcp', nodeIds: ['p', 'q'] }] };
  assert.match(mapContext(m, { measure }).buildView('v').markup, /word word/);
  assert.ok(chars < 100 * 16000, `${chars} characters measured`);
});

test('audit 30: a label the author broke draws each of its lines, as docs/diagrams/conformance/gcp.md and azure.md say; unbroken text is cut at two', () => {
  const m = structuredClone(GCP), api = m.nodes.find(n => n.id === 'gcp-api');
  api.label = 'Shop API\nline two\nline three\nline four\nline five\nline six';
  const mk = mapContext(m).buildView('gcp-on-gcp').markup, card = mk.match(/<g class="node cloud-card" data-id="gcp-api"[^]*?<\/g><\/g>/)[0];
  assert.deepEqual(card.match(/>line [a-z]+</g), ['>line two<', '>line three<', '>line four<', '>line five<', '>line six<'], 'every line drawn, none cut');
  for (const f of ['gcp', 'azure']) { const d = readFileSync(new URL(`../docs/diagrams/conformance/${f}.md`, import.meta.url), 'utf8');
    assert.match(d, /A label is wrapped to two lines of 180 px, the full name to two, then cut with an ellipsis\. A label or full name the author broke \(a Mermaid `<br>`, a newline\) keeps each of its lines/, f);
    assert.match(d, /two lines of 180 px, or one per line the author broke it into\)/, f); }
});

test('audit 33: Shift + Delete of a group with what it holds also selected counts all it held, and names what else goes', () => {
  const v = GCP.views[0], rm = ids => T.gcp.edits.remove(GCP, v, ids, true);
  const gone = ids => GCP.nodes.length - apply(GCP, rm(ids).commands).nodes.length;
  for (const ids of [['gcp-region', 'gcp-api'], ['gcp-api', 'gcp-region'], ['gcp-region', 'gcp-network'], ['gcp-region', 'gcp-network', 'gcp-db']]) {
    assert.equal(rm(ids).say, 'Deleted Region europe-west1 and the 8 elements it held', ids.join('+')); assert.equal(gone(ids), 9, ids.join('+')); }
  assert.equal(rm(['gcp-region', 'gcp-users']).say, 'Deleted Region europe-west1 and the 8 elements it held, and 1 other element');
  assert.equal(gone(['gcp-region', 'gcp-users']), 10);
});

// audit 34: an element or group labelled "" was named "Product , Cloud Run", "Zone , holding 1 element", "Path from  to DB"
test('audit 34: a cloud element or group labelled "" is named by its id in its name, its box and describe()', () => {
  const m = { schemaVersion: 2, title: 'T', nodes: [{ id: 'zone-a', type: 'gcp.Zone', label: '', props: { zoneType: 'zone' } }, { id: 'api', type: 'gcp.Product', label: '', parent: 'zone-a', props: { icon: 'Cloud-Run' } }, { id: 'db', type: 'gcp.Product', label: 'DB', props: { icon: 'Cloud-SQL' } }], edges: [{ id: 'e', type: 'gcp.Path', from: 'api', to: 'db' }], views: [{ id: 'v', diagram: 'gcp', nodeIds: ['zone-a', 'api', 'db'] }] };
  const g = layout(m, 'v'), api = g.nodes.find(n => n.id === 'api'), zone = g.families.find(f => f.id === 'zone-a'), said = describe(m, 'v');
  assert.match(api.aria, /^Product api, /); assert.equal(api.label, 'api');
  assert.match(zone.aria, /^Zone zone-a, holding 1 element/); assert.equal(zone.title, 'zone-a [Zone]');
  assert.match(said, /Path from api to DB/); assert.ok(!/ ,| {2}to /.test(said), said);
});

test('audit 39: two paths into one group, one from outside and one from beside it, keep off each other, right and down', () => {
  // laid out right, DB's path turned half way to the network, along the last run of the Shoppers' path into it, and they joined
  const mk = dir => ({ schemaVersion: 2, nodes: [
    { id: 'proj', type: 'gcp.Zone', label: 'Shop', props: { zoneType: 'project' } },
    { id: 'net', type: 'gcp.Zone', label: 'Net', parent: 'proj', props: { zoneType: 'network' } },
    { id: 'run', type: 'gcp.Product', label: 'API', parent: 'net', props: { icon: 'Cloud-Run' } },
    { id: 'db', type: 'gcp.Product', label: 'DB', parent: 'proj', props: { icon: 'Cloud-SQL' } },
    { id: 'u', type: 'gcp.User', label: 'Shoppers' }],
  edges: [{ id: 'e1', type: 'gcp.Path', from: 'u', to: 'net', label: 'HTTPS' }, { id: 'e3', type: 'gcp.Path', from: 'db', to: 'net' }],
  views: [{ id: 'v', diagram: 'gcp', nodeIds: ['proj', 'net', 'run', 'db', 'u'], direction: dir }] });
  for (const dir of ['right', 'down']) { const m = mk(dir); assert.deepEqual(validate(m), []); assert.deepEqual(check(m, 'v').map(p => p.message), [], dir); }
});

test('audit 44: the example pages\' withIcons keeps a model\'s own glyphs, never loads its images, and says what it left out', async () => {
  const keep = globalThis.fetch, asked = [];
  globalThis.fetch = async u => { asked.push(String(u)); const t = readFileSync(new URL(u)); return { json: async () => JSON.parse(t), text: async () => String(t) }; };
  try {
    const { withIcons: pageIcons } = await import('../examples/icons.js');
    const base = new URL('../icons/', import.meta.url), PIN = '<circle cx="12" cy="12" r="9"/>';
    const m = { schemaVersion: 1, nodes: [{ id: 'a', label: 'A', icon: 'pin' }, { id: 'b', label: 'B', icon: 'database' }, { id: 'c', label: 'C', icon: 'logo' }, { id: 'd', label: 'D', icon: 'both' }],
      edges: [], views: [{ id: 'v', nodeIds: ['a', 'b', 'c', 'd', 'e'], nodes: [{ id: 'e', label: 'E', icon: 'server' }] }],
      icons: { pin: { g: PIN, name: 'Pin' }, logo: { src: 'https://zq.invalid/logo.svg' }, both: { g: '<path d="M0 0L24 24" onload="x()"/>', src: 'https://zq.invalid/both.svg' },
        database: { g: '<rect width="1" height="1"/>' }, ['__proto__']: { g: PIN }, bad: 'x', none: {} } };
    const said = [], out = await pageIcons(structuredClone(m), base, said);
    // the model's own glyphs kept, a Lucide name drawn from the repository's file, a view's own card's icon fetched too
    assert.equal(out.icons.pin.g, PIN); assert.equal(out.icons.pin.name, 'Pin');
    assert.ok(Object.hasOwn(out.icons, '__proto__') && Object.getPrototypeOf(out.icons) === Object.prototype);
    assert.notEqual(out.icons.database.g, m.icons.database.g); assert.ok(out.icons.server && out.icons.server.g.includes('<'));
    // no image kept, no address asked for but the repository's own icons
    assert.ok(!JSON.stringify(out.icons).includes('zq.invalid') && !Object.hasOwn(out.icons, 'logo') && out.icons.both.src === undefined);
    assert.ok(asked.every(u => u.startsWith(base.href)), asked.join(' '));
    assert.deepEqual(said.map(p => `${p.level} ${p.path}`), ['warning icons.logo', 'warning icons.both.src', 'warning icons.bad', 'warning icons.none']);
    // drawn: the pin glyph on its card, the image nowhere, the glyph's handler dropped
    const { markup } = mapContext(out).buildView('v');
    assert.ok(markup.includes(PIN) && !/zq\.invalid|onload/.test(markup));
    // a table that is no table is said once and left out; a model with none says nothing
    const odd = []; assert.deepEqual(Object.keys((await pageIcons({ ...m, icons: ['x'] }, base, odd)).icons).sort(), ['database', 'server']);
    assert.deepEqual(odd.map(p => p.path), ['icons']);
    const none = []; await pageIcons({ ...m, icons: undefined }, base, none); assert.deepEqual(none, []);
  } finally { globalThis.fetch = keep; }
});

// audit 46: Shift + Delete of a group counts a view's own group or service under it, which goes with it
test('audit 46: Shift + Delete of a group counts what a view holds as its own under it', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'proj', type: 'gcp.Zone', label: 'shop', props: { zoneType: 'project' } }, { id: 'run', type: 'gcp.Product', label: 'API', parent: 'proj', props: { icon: 'Cloud-Run' } }],
    edges: [], views: [{ id: 'v', diagram: 'gcp', nodeIds: ['proj', 'run', 'own-net'], nodes: [{ id: 'own-net', type: 'gcp.Zone', label: 'vpc', parent: 'proj', props: { zoneType: 'network' } }] }] };
  const r = T.gcp.edits.remove(m, m.views[0], ['proj'], true);
  assert.equal(r.say, 'Deleted Project shop and the 2 elements it held');
  const after = apply(m, r.commands); assert.deepEqual([after.nodes.length, after.views[0].nodes.length], [0, 0]);
  // a group holding only a view's own boxes: said too, not the default's silence
  const o = structuredClone(m); o.nodes = o.nodes.filter(n => n.id !== 'run'); o.views[0].nodeIds = ['proj', 'own-net'];
  assert.equal(T.gcp.edits.remove(o, o.views[0], ['proj'], true).say, 'Deleted Project shop and the 1 element it held');
  // the view given by its id reads the same
  assert.equal(T.gcp.edits.remove(m, 'v', ['proj'], true).say, 'Deleted Project shop and the 2 elements it held');
});

// audit 47: Shift + Delete of a view's own group counts only what apply() deletes: a model service under it is lifted out, not counted
test('audit 47: Shift + Delete of a view\'s own group does not count the model services it lifts out', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'run', type: 'gcp.Product', label: 'API', parent: 'own-net', props: { icon: 'Cloud-Run' } }, { id: 'db', type: 'gcp.Product', label: 'DB', parent: 'own-net', props: { icon: 'Cloud-SQL' } }],
    edges: [], views: [{ id: 'v', diagram: 'gcp', nodeIds: ['own-net', 'run', 'db'], nodes: [{ id: 'own-net', type: 'gcp.Zone', label: 'vpc', props: { zoneType: 'network' } }] }] };
  // only model services under it: nothing it held goes, so the default says it
  assert.equal(T.gcp.edits.remove(m, m.views[0], ['own-net'], true), null);
  // one more of the view's own services under it: that one alone is counted, and only it goes
  const k = structuredClone(m); k.views[0].nodes.push({ id: 'cache', type: 'gcp.Product', label: 'Cache', parent: 'own-net', props: { icon: 'Memorystore' } }); k.views[0].nodeIds.push('cache');
  const r = T.gcp.edits.remove(k, k.views[0], ['own-net'], true);
  assert.equal(r.say, 'Deleted Network vpc and the 1 element it held');
  const after = apply(k, r.commands); assert.deepEqual([after.nodes.map(n => n.id), after.views[0].nodes.length], [['run', 'db'], 0]);
  // a model service selected with it goes by its own command: one other element
  assert.equal(T.gcp.edits.remove(k, k.views[0], ['own-net', 'db'], true).say, 'Deleted Network vpc and the 1 element it held, and 1 other element');
});

// audit 51: Shift + Delete of a model group counts another view's own elements under it too, which apply() deletes all the same;
// a model service under one of them is lifted out there, not counted (audit 47's rule, in every view)
test('audit 51: Shift + Delete of a model group counts the elements another view holds as its own under it', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'net', type: 'gcp.Zone', label: 'vpc', props: { zoneType: 'network' } }, { id: 'run', type: 'gcp.Product', label: 'API', parent: 'net', props: { icon: 'Cloud-Run' } },
    { id: 'db', type: 'gcp.Product', label: 'DB', parent: 'z2', props: { icon: 'Cloud-SQL' } }], edges: [],
    views: [{ id: 'v', diagram: 'gcp', nodeIds: ['net', 'run'] }, { id: 'v2', diagram: 'gcp', nodeIds: ['net', 'cache', 'z2', 'db'], nodes: [{ id: 'cache', type: 'gcp.Product', label: 'Cache', parent: 'net', props: { icon: 'Memorystore' } },
      { id: 'z2', type: 'gcp.Zone', label: 'sub', parent: 'net', props: { zoneType: 'subnet' } }] }] };
  const r = T.gcp.edits.remove(m, m.views[0], ['net'], true);
  assert.equal(r.say, 'Deleted Network vpc and the 3 elements it held');
  const after = apply(m, r.commands); assert.deepEqual([after.nodes.map(n => n.id), after.views[1].nodes.map(n => n.id)], [['db'], []]);
});

test('audit 58: a service card label with no spaces (Chinese, a long URL) wraps to two lines', () => {
  const C = SHAPE['cloud-card'], label = '为书店开业准备第一批五百种图书并与两家批发商谈好退货条款和付款期限', n = { id: 'a', label, name: 'Cloud Run', x: 0, y: 0, ...C.size({ label, name: 'Cloud Run' }) };
  const ls = [...C.draw(n).matchAll(/class="c-name"[^>]*>([^<]*)</g)].map(x => x[1]);
  assert.equal(ls.length, 2, JSON.stringify(ls)); assert.ok(ls[0].startsWith('为书店') && !ls[0].endsWith('…'), ls[0]);
  const url = 'https://shop.example.com/api/orders', u = [...C.draw({ ...n, label: url, ...C.size({ label: url, name: 'Cloud Run' }) }).matchAll(/class="c-name"[^>]*>([^<]*)</g)].map(x => x[1]);
  assert.equal(u.join(''), url, 'a long URL breaks between two characters');
});

test('audit 60: a path from a service three groups deep to one outside them all keeps off the outer group\'s border, in each family, down and right', () => {
  const F = { gcp: ['gcp.Zone', 'zoneType', ['project', 'region', 'network'], 'gcp.Product', 'gcp.Path'], aws: ['aws.Group', 'groupType', ['account', 'region', 'vpc'], 'aws.Service', 'aws.Connection'],
    azure: ['azure.Group', 'groupType', ['subscription', 'resource-group', 'virtual-network'], 'azure.Service', 'azure.Connector'] };
  for (const [fam, [G, key, kinds, S, L]] of Object.entries(F)) for (const direction of ['down', 'right']) {
    const m = { schemaVersion: 2, title: 'Shop', nodes: [
      { id: 'g0', type: G, label: 'Bookshop', props: { [key]: kinds[0] } }, { id: 'g1', type: G, label: 'europe-west1', props: { [key]: kinds[1] }, parent: 'g0' },
      { id: 'g2', type: G, label: 'shop-vpc', props: { [key]: kinds[2] }, parent: 'g1' }, { id: 'api', type: S, label: 'Shop API', props: { icon: 'X' }, parent: 'g2' },
      { id: 'pay', type: S, label: 'Payment provider', props: { icon: 'X' } }, { id: 'web', type: S, label: 'Web shop', props: { icon: 'X' } }],
      edges: [{ id: 'charge', type: L, from: 'api', to: 'pay' }, { id: 'token', type: L, from: 'web', to: 'pay' }],
      views: [{ id: 'v', diagram: fam, direction, nodeIds: ['g0', 'g1', 'g2', 'api', 'pay', 'web'] }] };
    assert.deepEqual(check(m, 'v').map(p => p.message), [], `${fam} ${direction}`);
  }
});

test('audit 60: laid out down, a third call out of a service\'s top in a virtual network takes no way through the network\'s title', () => {
  const G = (id, t, parent) => ({ id, type: 'azure.Group', label: id === 'g3' ? 'virtual-network g3' : id, props: { groupType: t }, ...(parent ? { parent } : {}) });
  const S = (id, parent) => ({ id, type: 'azure.Service', label: id, props: { icon: 'X' }, ...(parent ? { parent } : {}) });
  const m = { schemaVersion: 2, nodes: [G('g0', 'subscription'), G('g1', 'resource-group', 'g0'), G('g2', 'region', 'g1'), G('g3', 'virtual-network', 'g2'), G('g4', 'subnet', 'g3'), S('s5'), S('s6', 'g0'), S('s7', 'g3')],
    edges: [{ id: 'e8', type: 'azure.Connector', from: 's7', to: 's5', label: 'HTTPS' }, { id: 'e9', type: 'azure.Connector', from: 's5', to: 's6', label: 'HTTPS' },
      { id: 'e10', type: 'azure.Connector', from: 's5', to: 's7' }, { id: 'e11', type: 'azure.Connector', from: 's7', to: 's5' }],
    views: [{ id: 'v', diagram: 'azure', direction: 'down', nodeIds: ['g0', 'g1', 'g2', 'g3', 'g4', 's5', 's6', 's7'] }] };
  for (const d of ['down', 'right']) { m.views[0].direction = d; assert.deepEqual(check(m, 'v').map(p => p.message).filter(s => !/ cross$/.test(s)), [], d); }
});

// audit 61: the round-60 rule (a side way into a card kept over the way in head on) applies only when the way in head on runs
// along a box's border: kept whatever that way, laid out right, a call each way between two services beside an account group
// set off a port swap that ran one line 4 px under the group's border, and laid out down a side way into a card's top ran on
// the line the last resort drew later. And the last resort keeps a moved end only with no label more on a line
test('audit 61: small cloud views clean on the round-60 base stay clean, right and down', () => {
  const g = (id, k, parent) => ({ id, type: 'aws.Group', label: id, props: { groupType: k }, ...(parent ? { parent } : {}) });
  const s = (id, label, parent, fam = 'aws') => ({ id, type: `${fam}.Service`, label, props: { icon: 'X' }, ...(parent ? { parent } : {}) });
  const deep = { schemaVersion: 2, nodes: [g('acct', 'account'), g('eu', 'region', 'acct'), g('vpc', 'vpc', 'eu'), s('web', 'Web shop'), s('pay', 'Payment provider'), s('api', 'Shop API', 'vpc')],
    edges: [{ id: 'e0', type: 'aws.Connection', from: 'web', to: 'api' }, { id: 'e2', type: 'aws.Connection', from: 'pay', to: 'web', label: 'HTTPS' }, { id: 'e3', type: 'aws.Connection', from: 'web', to: 'pay' }],
    views: [{ id: 'v', diagram: 'aws', nodeIds: ['acct', 'eu', 'vpc', 'web', 'pay', 'api'] }] };
  const twice = { schemaVersion: 2, nodes: [g('acct', 'account'), s('api', 'Service 0', 'acct'), s('web', 'Service 1'), s('cli', 'Service 3')],
    edges: [{ id: 'e0', type: 'aws.Connection', from: 'cli', to: 'api' }, { id: 'e1', type: 'aws.Connection', from: 'web', to: 'api' }, { id: 'e2', type: 'aws.Connection', from: 'cli', to: 'web' }, { id: 'e4', type: 'aws.Connection', from: 'cli', to: 'web' }],
    views: [{ id: 'v', diagram: 'aws', nodeIds: ['acct', 'api', 'web', 'cli'] }] };
  const az = (id, k, parent) => ({ id, type: 'azure.Group', label: id, props: { groupType: k }, ...(parent ? { parent } : {}) });
  const labelled = { schemaVersion: 2, nodes: [az('sub', 'subscription'), az('rg', 'resource-group', 'sub'), s('db', 'Service 1', 'rg', 'azure'), s('cdn', 'Service 2', null, 'azure'), s('app', 'Service 5', 'sub', 'azure')],
    edges: [{ id: 'e0', type: 'azure.Connector', from: 'app', to: 'db' }, { id: 'e2', type: 'azure.Connector', from: 'app', to: 'cdn' }, { id: 'e3', type: 'azure.Connector', from: 'app', to: 'cdn', label: 'HTTPS' }],
    views: [{ id: 'v', diagram: 'azure', nodeIds: ['sub', 'rg', 'db', 'cdn', 'app'] }] };
  for (const [k, m] of Object.entries({ deep, twice, labelled })) for (const d of ['right', 'down']) { m.views[0].direction = d;
    assert.deepEqual(check(m, 'v').map(p => p.message).filter(x => !/ cross$/.test(x)), [], `${k} ${d}`); }
});

// audit 61: laid out down, a line into the top of a card under its source, its port level with the port another line (routed
// earlier) takes on the facing side of the card above, ran on that line for 6 px: a typed view with repair off routes such a
// line again round every other one, kept on the last resort's terms
test('audit 61: laid out down, three services, two in one account, a call each way: no two lines share a track', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'g0', type: 'aws.Group', label: 'Shop account', props: { groupType: 'account' } }, { id: 's0', type: 'aws.Service', label: 'Orders', props: { icon: 'X' }, parent: 'g0' },
    { id: 's1', type: 'aws.Service', label: 'Payments', props: { icon: 'X' }, parent: 'g0' }, { id: 's2', type: 'aws.Service', label: 'Gateway', props: { icon: 'X' } }],
    edges: [{ id: 'e0', type: 'aws.Connection', from: 's0', to: 's2', label: 'HTTPS' }, { id: 'e1', type: 'aws.Connection', from: 's2', to: 's1' }, { id: 'e2', type: 'aws.Connection', from: 's2', to: 's0' }],
    views: [{ id: 'v', diagram: 'aws', direction: 'down', nodeIds: ['g0', 's0', 's1', 's2'] }] };
  for (const d of ['down', 'right']) { m.views[0].direction = d; assert.deepEqual(check(m, 'v').map(p => p.message), [], d); }
});

// audit 61: one pin (Alt + arrow on the canvas) of a card in the AWS view of a copy of the gallery model (tests/fixtures/): pinsClear
// weighs a line along a box's border or a label on a line as check() does, past what the view says with no pin
test('audit 61: one pin of a card in the AWS view leaves no line along a border and no label on a line', () => {
  const g = JSON.parse(readFileSync(new URL('fixtures/integration.json', import.meta.url))), vid = 'on-aws';
  const other = m => check(m, vid).map(p => p.message).filter(x => !/ cross$/.test(x));
  assert.deepEqual(other(g), []);
  for (const [id, q] of [['aws-users', [1, 1.5]], ['aws-cdn', [2, 2]], ['aws-assets', [1, 3]]]) {
    const m = apply(g, [{ op: 'set', view: vid, path: ['layout', id], value: q }]);
    assert.deepEqual(other(m), [], `${id} ${JSON.stringify(q)}`); }
});

// audit 62: laid out down, the last resort's line from a GCP service into one that two lines from another reach came in from the
// side (the round-60 rule) and ran down the stub track of one of those two; the way in head on, which crosses it once, is kept
// when it shares fewer lines and has no more issues (the label on a line is 0.44.0's too)
test('audit 62: laid out down, a third path into a product two paths from one other product reach shares no track', () => {
  const z = (id, k, parent) => ({ id, type: 'gcp.Zone', label: `${k} ${id}`, props: { zoneType: k }, ...(parent ? { parent } : {}) });
  const p = (id, parent) => ({ id, type: 'gcp.Product', label: `Service ${id.slice(1)}`, props: { icon: 'X' }, parent });
  const m = { schemaVersion: 2, nodes: [z('g0', 'project'), z('g1', 'region', 'g0'), z('g2', 'network', 'g1'), p('s1', 'g0'), p('s2', 'g2'), p('s3', 'g2'), p('s4', 'g0')],
    edges: [{ id: 'e1', type: 'gcp.Path', from: 's2', to: 's4' }, { id: 'e2', type: 'gcp.Path', from: 's2', to: 's3', label: 'HTTPS' }, { id: 'e4', type: 'gcp.Path', from: 's1', to: 's4', label: 'HTTPS' }, { id: 'e5', type: 'gcp.Path', from: 's1', to: 's4', label: 'HTTPS' }],
    views: [{ id: 'v', diagram: 'gcp', direction: 'down', nodeIds: ['g0', 'g1', 'g2', 's1', 's2', 's3', 's4'] }] };
  assert.deepEqual(check(m, 'v').map(p => p.message).filter(x => / share a line$/.test(x)), [], 'down');
  m.views[0].direction = 'right'; assert.deepEqual(check(m, 'v').map(p => p.message), [], 'right');
});

// audit 62: Alt + Right on the AWS gallery view's CDN (a copy of the AWS gallery example, kept as tests/fixtures/aws-gallery.json) pins it a column right, where a label then lay on a group's border;
// pinsClear settled the pin back on the card's own cell (the round-61 weighing), so the key changed the model and not the
// picture. A pin one step from where its card goes with no pin is never settled back there, nor short of it on that way
test('audit 62: one Alt + arrow on a card of the AWS gallery view never draws it back where it was', () => {
  const ex = read('fixtures/aws-gallery.json'), vid = 'on-aws', at = (m, id) => { const n = layout(m, vid).byId[id]; return [n.col, n.row]; };
  const [c, r] = at(ex, 'cdn'), m = apply(ex, [{ op: 'set', view: vid, path: ['layout', 'cdn'], value: [c + 1, r] }]), q = at(m, 'cdn');
  assert.ok(q[0] >= c + 1, JSON.stringify([[c, r], q]));
  assert.deepEqual(check(m, vid).map(p => p.message).filter(x => !/ cross$/.test(x)), []);
});

// Layout by business flow, section 12 step 10 (docs/diagrams/notes/layout-flow.md section 7.2): the cloud families' zoneOf and
// flowRole, read only in an arranged view
test('zoneOf: users and clients first, a data or storage service under, a service in no group last; flowRole: a line to or from a data service is a dependency', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'u', type: 'gcp.User', label: 'Shoppers' }, { id: 'p', type: 'gcp.Zone', label: 'prod', props: { zoneType: 'project' } },
    { id: 'run', type: 'gcp.Product', label: 'API', parent: 'p', props: { icon: 'Cloud-Run' } }, { id: 'sql', type: 'gcp.Product', label: 'Orders', parent: 'p', props: { icon: 'Cloud-SQL' } },
    { id: 'gcs', type: 'gcp.Product', label: 'Files', parent: 'p', props: { icon: 'Cloud-Storage' } }, { id: 'mail', type: 'gcp.Product', label: 'Mail', props: { icon: 'Cloud-Run' } }],
  edges: [{ id: 'a', type: 'gcp.Path', from: 'u', to: 'run' }, { id: 'b', type: 'gcp.Path', from: 'run', to: 'sql' }, { id: 'c', type: 'gcp.Path', from: 'run', to: 'mail' }, { id: 'd', type: 'gcp.Path', from: 'gcs', to: 'run' }],
  views: [{ id: 'v', diagram: 'gcp', arrange: 'flow', nodeIds: ['u', 'p', 'run', 'sql', 'gcs', 'mail'] }] };
  const V0 = m.views[0], n = id => m.nodes.find(x => x.id === id), G = T.gcp;
  assert.deepEqual(['u', 'p', 'run', 'sql', 'gcs', 'mail'].map(id => G.zoneOf(n(id), m, V0)), ['first', null, null, 'under', 'under', 'last']);
  assert.equal(G.zoneOf(n('mail'), m, { ...V0, nodeIds: ['u', 'run', 'mail'] }), null, 'no group shown: nothing is outside one');
  assert.deepEqual(m.edges.map(e => G.flowRole(e, m, V0)), ['branch', 'dep', 'branch', 'dep']);
  const aws = { schemaVersion: 2, nodes: [{ id: 'c', type: 'aws.Resource', label: 'Clients', props: { icon: 'Res_Users' } }, { id: 's3', type: 'aws.Service', label: 'Bucket', props: { icon: 'Amazon-Simple-Storage-Service' } }], edges: [], views: [{ id: 'w', diagram: 'aws', arrange: 'flow', nodeIds: ['c', 's3'] }] };
  assert.deepEqual(aws.nodes.map(x => T.aws.zoneOf(x, aws, aws.views[0])), ['first', 'under']);
  const g = layout(m, 'v'), at = id => g.byId[id];
  assert.ok(at('u').col < at('run').col && at('mail').col > at('run').col && at('sql').row > at('run').row, 'users first, the outside service last, the database under');
});

// audit 71: a line between two cards outside a group ran through the group's box (a VPC, a zone, a subnet), and check() said
// nothing: the cloud views take layered.js's box pass (shutBoxes 2, as the component view's), and check() given throughBoxes
// names such a line in every view whose type runs that pass. Each [line, box] where a segment of the line runs inside a box that holds neither
// of its ends, at any depth
function throughGroups(g) {
  const F = g.families, byF = new Map(F.map(f => [f.id, f])), out = [];
  const ups = id => { const s = new Set([id]); for (const f of F) if ((f.nodeIds || []).includes(id)) for (let x = f; x; x = byF.get(x.parent)) s.add(x.id); for (let x = byF.get(id); x; x = byF.get(x.parent)) s.add(x.id); return s; };
  for (const e of g.edges) { const a = ups(e.from), b = ups(e.to);
    for (const f of F) { if (a.has(f.id) || b.has(f.id)) continue;
      if (e.pts.some((p, k) => k && Math.max(p[0], e.pts[k - 1][0]) > f.x + 1 && Math.min(p[0], e.pts[k - 1][0]) < f.x + f.w - 1 && Math.max(p[1], e.pts[k - 1][1]) > f.y + 1 && Math.min(p[1], e.pts[k - 1][1]) < f.y + f.h - 1)) out.push(`${e.id} in ${f.id}`); } }
  return out;
}
test('audit 71: a cloud view routes no line through a group that holds neither of its ends, right and down, and check() is silent about none', () => {
  const INT = read('./fixtures/integration.json'), BAWS = read('./fixtures/bookshop-aws.json');
  const small = { schemaVersion: 2, nodes: [{ id: 'g2', type: 'aws.Group', label: 'Group 2', props: { groupType: 'generic' } },
    { id: 's1', type: 'aws.Service', label: 'Svc 1' }, { id: 's2', type: 'aws.Service', label: 'Svc 2', parent: 'g2' },
    { id: 's4', type: 'aws.Service', label: 'Svc 4' }, { id: 's6', type: 'aws.Service', label: 'Svc 6', parent: 'g2' }],
  edges: [{ id: 'e4', type: 'aws.Connection', from: 's1', to: 's6' }, { id: 'e7', type: 'aws.Connection', from: 's1', to: 's4' }],
  views: [{ id: 'v', diagram: 'aws', nodeIds: ['g2', 's1', 's2', 's4', 's6'] }] };
  for (const [m, vid] of [[small, 'v'], [BAWS, 'aws-on-aws'], [INT, 'on-aws'], [INT, 'on-azure'], [INT, 'on-gcp']]) for (const direction of ['right', 'down']) {
    const c = structuredClone(m); c.views.find(v => v.id === vid).direction = direction;
    assert.deepEqual(throughGroups(layout(c, vid)), [], `${vid} ${direction}`);
    assert.deepEqual(check(c, vid, { throughBoxes: true }).map(p => p.message).filter(s => / which holds neither of its ends$/.test(s)), [], `${vid} ${direction}: check()`);
  }
});
test('audit 71: check() names a line through a box that holds neither of its ends in a view with the box pass; one holding an end, its port or a box of it, a map and a view without the pass are left alone', async () => {
  const { SHUT_BOXES, boxThroughIssues } = await import('../src/layout/audit.js');
  const card = (id, x, y, more = {}) => ({ id, label: id, type: 't', x, y, w: 40, h: 30, ...more }), A = card('a', 0, 0), B = card('b', 300, 0), P = card('p', 136, 105, { owner: 'in' }), I = card('in', 120, 100);
  const box = (id, x, more = {}) => ({ id, label: id, type: 't', x, y: -40, w: 100, h: 110, nodeIds: [], ...more });
  const geo = (edges, families, more = {}) => ({ nodes: [A, B, P, I], byId: { a: A, b: B, p: P, in: I }, edges, families, [SHUT_BOXES]: true, ...more });
  const line = (s, t, pts) => ({ s, t, from: s.id, to: t.id, pts });
  const across = line(A, B, [[40, 15], [300, 15]]);
  assert.deepEqual(boxThroughIssues(geo([across], [box('g', 120)]), 'v'), ['v: edge a→b runs through box "g", which holds neither of its ends']);
  assert.deepEqual(boxThroughIssues(geo([across], [box('g', 120)], { [SHUT_BOXES]: undefined }), 'v'), [], 'no box pass, nothing said');
  assert.deepEqual(boxThroughIssues(geo([across], [box('g', 120)], { map: true }), 'v'), [], 'a map\'s groups are crossed');
  assert.deepEqual(boxThroughIssues(geo([across], [box('g', -20, { w: 120 })]), 'v'), [], 'a box round an end');
  const toPort = line(A, P, [[40, 15], [151, 15], [151, 105]]), outer = box('o', 100, { y: -40, h: 200, w: 120 });
  assert.deepEqual(boxThroughIssues(geo([toPort], [outer]), 'v'), [], 'a box round the card a port is on');
  const toBox = { ...line(A, B, [[40, 15], [300, 15]]), t: { id: 'g' }, to: 'g' };
  assert.deepEqual(boxThroughIssues(geo([toBox], [box('g', 120)]), 'v'), [], 'the box is an end');
});

// audit 80 finding 4: the owner hook let a move into a service (or a user) through, which the Owner field never offers and
// group-nesting then warns of ("sits in ..., which is no group"); and a refusal called the holder "the group" when it was a
// service a hand-edited model has another in. The hook refuses an owner that is no group in group-nesting's words, and names
// a holder by its kind (Owner field, a drop and MCP move_to_box, through the page's editor). Reads tests/fixtures only
test('audit 80: a cloud element is not moved into a service (Owner field, drop, move_to_box), in group-nesting\'s words, and a refusal names a service holder by its kind', async () => {
  const F = read('./fixtures/bookshop-aws.json'), V = 'aws-on-aws', Vw = F.views.find(v => v.id === V), D = CLOUD_DEFS.aws, G = D.elements[0].type;
  const lab = id => F.nodes.find(n => n.id === id).label ?? id, noGroup = (o, x) => ({ error: `${lab(o)} is no group: ${x.type === G ? 'a group' : 'a service'} sits in a group or in none` });
  // every element into every element that is no group: refused, and each such move is one group-nesting warns of
  const warns = m => new Set(validate(m).filter(p => p.rule === 'group-nesting').map(p => p.message));
  const base = warns(F); let n = 0;
  for (const x of F.nodes) for (const o of F.nodes) { if (o.type === G || o.id === x.id || (x.parent ?? null) === o.id) continue;
    assert.deepEqual(D.edits.owner(F, Vw, x.id, o.id), noGroup(o.id, x), `${x.id} -> ${o.id}`); n++;
    let after; try { after = apply(F, [{ op: 'reparent', id: x.id, parent: o.id }]); } catch { continue; } // inside itself: apply() refuses it
    assert.ok([...warns(after)].some(s => !base.has(s) && s.endsWith(`sits in ${JSON.stringify(lab(o.id))}, which is no group`)), `${x.id} -> ${o.id}: group-nesting`); }
  assert.ok(n > 300, String(n));
  // a group, and none, still go through as before; the Owner field offers groups only
  assert.equal(D.edits.owner(F, Vw, 'aws-worker', 'aws-private-a'), null); assert.equal(D.edits.owner(F, Vw, 'aws-worker', null), null);
  assert.ok(D.owners(F, F.nodes.find(x => x.id === 'aws-worker')).every(o => F.nodes.find(x => x.id === o.id).type === G));
  // a service a hand-edited model put in another: a line between them is refused naming the service, not "the group"
  const H = structuredClone(F); H.nodes.find(x => x.id === 'aws-worker').parent = 'aws-queue';
  assert.deepEqual(D.edits.connect(H, H.views[0], 'aws-queue', 'aws-worker'), { error: `A line cannot join the service ${lab('aws-queue')} and what it holds` });
  assert.deepEqual(D.edits.connect(F, Vw, 'aws-vpc', 'aws-alb'), { error: 'A line cannot join the VPC and what it holds' }, 'a group: its kind, as before');
  // the Owner field and a drop, through the page's editor
  await import('../src/typed/edit.js');
  const { typedEditor } = await import('../src/canvas/edit.js');
  const ed = () => { const got = [], status = [];
    const I = typedEditor({ root: { addEventListener() {} }, stage: { addEventListener() {} }, can: () => true, say() {}, status: s => status.push(s), emit: c => got.push(...c), view: () => V, model: () => F,
      picked: () => [], sel: () => null, geo: () => ({ byId: {}, nodes: [], edges: [], families: [] }), cam: () => null, focus() {}, touch() {} });
    return { I, got, status }; };
  const nest = noGroup('aws-alb', F.nodes.find(x => x.id === 'aws-public-b')).error;
  const d = ed(); assert.equal(d.I.drop({ id: 'aws-public-b', x: 0, y: 0, w: 100, h: 40, col: 0, row: 0 }, { x: 50, y: 20, col: 0, row: 0 }, 'aws-alb', null), false);
  assert.deepEqual(d.got, []); assert.deepEqual(d.status, [nest]);
  const f = ed(); f.I.owner('aws-public-b', 'aws-alb'); assert.deepEqual(f.got, []); assert.deepEqual(f.status, [nest]);
  const g = ed(); g.I.owner('aws-worker', 'aws-private-a'); assert.deepEqual(g.got.filter(c => c.op === 'reparent'), [{ op: 'reparent', id: 'aws-worker', parent: 'aws-private-a' }]);
  // MCP move_to_box (umlimator_edit.mjs, the page's editor)
  const { spawnSync } = await import('node:child_process');
  const mcp = steps => JSON.parse(spawnSync(process.execPath, [new URL('../umlimator_edit.mjs', import.meta.url).pathname], { input: JSON.stringify({ model: F, steps }), encoding: 'utf8' }).stdout);
  assert.equal(mcp([{ tool: 'move_to_box', view: V, id: 'aws-public-b', box: 'aws-alb' }]).error, `move_to_box: ${nest}`);
  assert.equal(mcp([{ tool: 'move_to_box', view: V, id: 'aws-worker', box: 'aws-queue' }]).error, `move_to_box: ${noGroup('aws-queue', { type: 'aws.Service' }).error}`);
  assert.deepEqual(mcp([{ tool: 'move_to_box', view: V, id: 'aws-worker', box: 'aws-private-a' }]).commands, [{ op: 'reparent', id: 'aws-worker', parent: 'aws-private-a' }]);
});

test('audit 84 #20: cloud zoneOf, flowRole, tablesOf, deep-group validate and describe scale near-linearly (timed)', () => {
  const best = (mk, q, f, fn, k = 3) => {
    fn(mk(Math.min(30, q)));
    let bq = Infinity, bf = Infinity, outQ, outF;
    for (let i = 0; i < k; i++) {
      const mq = mk(q); const t0 = performance.now(); outQ = fn(mq); bq = Math.min(bq, performance.now() - t0);
      const mf = mk(f); const t1 = performance.now(); outF = fn(mf); bf = Math.min(bf, performance.now() - t1);
    }
    return [bq, bf, bf / Math.max(bq, 1), outQ, outF];
  };
  const D = CLOUD_DEFS.aws;
  const mkFlow = n => {
    const nodes = [
      { id: 'u', type: 'aws.Service', label: 'User', props: { icon: 'users' } },
      { id: 'g0', type: 'aws.Group', label: 'VPC', props: { groupType: 'vpc' } },
      { id: 'db', type: 'aws.Service', label: 'DB', props: { icon: 'database' } },
    ];
    const edges = [];
    for (let i = 0; i < n; i++) {
      const inG = i % 3 === 0;
      nodes.push({ id: `s${i}`, type: 'aws.Service', label: `Svc${i}`, props: { icon: 'lambda' }, ...(inG ? { parent: 'g0' } : {}) });
      edges.push({ id: `e${i}`, type: 'aws.Connection', from: i === 0 ? 'u' : `s${i - 1}`, to: i % 4 === 0 ? 'db' : `s${i}` });
    }
    return { schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'aws', arrange: 'flow', nodeIds: nodes.map(x => x.id) }] };
  };
  const mkFlatTable = (n, own = false) => {
    const nodes = [{ id: 'g0', type: 'gcp.Zone', label: 'Main', props: { zoneType: 'project' } }];
    const nodeIds = ['g0'];
    for (let i = 1; i < n; i++) {
      nodes.push({ id: `s${i}`, type: 'gcp.Product', label: `Svc${i}`, parent: 'g0', props: { icon: 'cloud-run' } });
      nodeIds.push(`s${i}`);
    }
    return own
      ? { schemaVersion: 2, nodes: [], edges: [], views: [{ id: 'v', diagram: 'gcp', nodeIds, nodes }] }
      : { schemaVersion: 2, nodes, edges: [], views: [{ id: 'v', diagram: 'gcp', nodeIds }] };
  };
  const mkDeepValid = depth => {
    const nodes = [];
    for (let i = 0; i < depth; i++) nodes.push({ id: `g${i}`, type: 'aws.Group', label: `G${i}`, props: { groupType: 'generic' }, ...(i > 0 ? { parent: `g${i - 1}` } : {}) });
    const leaf = `g${depth - 1}`, sCount = depth;
    const edges = [];
    for (let i = 0; i < sCount; i++) {
      nodes.push({ id: `s${i}`, type: 'aws.Service', label: `S${i}`, parent: leaf, props: { icon: 'lambda' } });
      nodes.push({ id: `x${i}`, type: 'aws.Service', label: `X${i}`, props: { icon: 'sqs' } });
      edges.push({ id: `c${i}`, type: 'aws.Connection', from: `s${i}`, to: `x${i}` });
    }
    return { schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'aws', nodeIds: nodes.map(n => n.id) }] };
  };

  const [zq, zf, zRatio] = best(mkFlow, 300, 1200, m => {
    const v = m.views[0], zones = m.nodes.map(n => D.zoneOf(n, m, v)), roles = m.edges.map(e => D.flowRole(e, m, v));
    return { zones, roles };
  });
  const [tq, tf, tRatio, , tOut] = best(n => mkFlatTable(n, false), 500, 2000, m => {
    const ctx = mapContext(m), v = ctx.V.v;
    const g = { nodes: m.nodes.map(x => ({ id: x.id, label: x.label })), edges: [] };
    return tablesOf(ctx, v, g);
  });
  const [vq, vf, vRatio, , vOut] = best(mkDeepValid, 200, 800, m => validate(m));
  const [dq, df, dRatio, , dOut] = best(mkDeepValid, 150, 600, m => describe(m, 'v'));
  console.log(`# cloud zone+flow=${zq.toFixed(1)}->${zf.toFixed(1)}ms(${zRatio.toFixed(2)}x) tablesOf=${tq.toFixed(1)}->${tf.toFixed(1)}ms(${tRatio.toFixed(2)}x) deep-val=${vq.toFixed(1)}->${vf.toFixed(1)}ms(${vRatio.toFixed(2)}x) deep-desc=${dq.toFixed(1)}->${df.toFixed(1)}ms(${dRatio.toFixed(2)}x)`);

  assert.equal(tOut[0].rows.length, 2000);
  assert.ok(tOut[0].rows[1].includes('in Main [Project]') && tOut[0].rows[1].includes('icon cloud-run'));
  assert.deepEqual(vOut, []);
  assert.ok(dOut.split('\n').length > 1800);
  assert.ok(zRatio < 6, `zone+flow ratio ${zRatio.toFixed(2)}x`);
  assert.ok(tRatio < 6, `tablesOf ratio ${tRatio.toFixed(2)}x`);
  assert.ok(vRatio < 6, `deep validate ratio ${vRatio.toFixed(2)}x`);
  assert.ok(dRatio < 6, `deep describe ratio ${dRatio.toFixed(2)}x`);

  // Correctness & cache invalidation: view.nodes own-node cloning + in-place mutation + view.nodeIds mutation + cycle fallback
  const mOwn = mkFlatTable(4, true), cOwn = mapContext(mOwn), vOwn = cOwn.V.v;
  const gOwn0 = { nodes: vOwn.nodeIds.map(id => ({ id, label: cOwn.N[id].label })), edges: [] };
  assert.ok(tablesOf(cOwn, vOwn, gOwn0)[0].rows[1].includes('in Main [Project]'));
  const extraProd = { id: 'extraProd', type: 'gcp.Product', label: 'Extra', parent: 'g0', props: { icon: 'cloud-sql' } };
  vOwn.nodes.push(extraProd); vOwn.nodeIds.push('extraProd'); cOwn.N.extraProd = extraProd;
  const gOwn1 = { nodes: vOwn.nodeIds.map(id => ({ id, label: cOwn.N[id].label })), edges: [] };
  assert.ok(tablesOf(cOwn, vOwn, gOwn1)[0].rows[4].includes('icon cloud-sql'));

  // Correctness & cache invalidation: view.nodeIds mutation, view.nodes cloning, and cyclic parent fallback
  const mFlow = mkFlow(6), vFlow = mFlow.views[0];
  assert.equal(D.zoneOf(mFlow.nodes.find(n => n.id === 'u'), mFlow, vFlow), 'first');
  assert.equal(D.zoneOf(mFlow.nodes.find(n => n.id === 'db'), mFlow, vFlow), 'under');
  assert.equal(D.zoneOf(mFlow.nodes.find(n => n.id === 's0'), mFlow, vFlow), null); // in g0
  assert.equal(D.zoneOf(mFlow.nodes.find(n => n.id === 's1'), mFlow, vFlow), 'last'); // outside g0 while g0 shown
  vFlow.nodeIds = vFlow.nodeIds.filter(id => id !== 'g0');
  assert.equal(D.zoneOf(mFlow.nodes.find(n => n.id === 's1'), mFlow, vFlow), null); // g0 no longer shown
  assert.equal(D.flowRole(mFlow.edges[0], mFlow, vFlow), 'dep');
  assert.equal(D.flowRole(mFlow.edges[1], mFlow, vFlow), 'branch');

  const cyc = {
    schemaVersion: 2,
    nodes: [
      { id: 'ga', type: 'aws.Group', label: 'GA', props: { groupType: 'vpc' }, parent: 'gb' },
      { id: 'gb', type: 'aws.Group', label: 'GB', props: { groupType: 'vpc' }, parent: 'ga' },
      { id: 'sa', type: 'aws.Service', label: 'SA', parent: 'ga', props: { icon: 'lambda' } },
    ],
    edges: [{ id: 'e_cyc', type: 'aws.Connection', from: 'ga', to: 'sa' }],
    views: [{ id: 'v', diagram: 'aws', nodeIds: ['ga', 'gb', 'sa'] }],
  };
  assert.ok(validate(cyc).some(p => p.rule === 'line-inside'));
  assert.equal(D.zoneOf(cyc.nodes[0], cyc, cyc.views[0]), null); // cycle: gb is shown group ancestor of ga
});

test('audit 92 [16]: clProblems() warns group-nesting when a generic cloud group sits inside a non-group', () => {
  const cases = [
    ['gcp', 'gcp.Zone', 'zoneType', 'gcp.Product', { icon: 'Compute-Engine' }],
    ['gcp', 'gcp.Zone', 'zoneType', 'gcp.User', undefined],
    ['aws', 'aws.Group', 'groupType', 'aws.Service', { icon: 'Amazon-EC2' }],
    ['aws', 'aws.Group', 'groupType', 'aws.Resource', { icon: 'Users' }],
    ['azure', 'azure.Group', 'groupType', 'azure.Service', { icon: 'App-Services' }],
  ];
  for (const [fam, gType, gKey, svcType, svcProps] of cases) {
    const m = {
      schemaVersion: 2,
      nodes: [
        { id: 'svc', type: svcType, label: 'Host', ...(svcProps ? { props: svcProps } : {}) },
        { id: 'grp', type: gType, label: 'MyGeneric', parent: 'svc', props: { [gKey]: 'generic' } },
      ],
      edges: [],
      views: [{ id: 'v', diagram: fam, nodeIds: ['svc', 'grp'] }],
    };
    for (const got of [T[fam].validate(m), validate(m)]) {
      const gn = got.filter(p => p.rule === 'group-nesting');
      assert.equal(gn.length, 1, `${fam} ${svcType}: ${JSON.stringify(got)}`);
      assert.equal(gn[0].level, 'warning');
      assert.equal(gn[0].path, 'nodes[1].parent');
      assert.deepEqual(gn[0].ids, ['grp', 'svc']);
      assert.equal(gn[0].message, 'group-nesting: "MyGeneric", a group, sits in "Host", which is no group');
    }
    const detached = { ...m, nodes: m.nodes.map(n => (n.id === 'grp' ? { id: n.id, type: n.type, label: n.label, props: n.props } : n)) };
    const ownErr = T[fam].edits.owner(detached, detached.views[0], 'grp', 'svc');
    assert.deepEqual(ownErr, { error: 'Host is no group: a group sits in a group or in none' });
  }

  // View-own generic group inside a non-group
  const mOwn = {
    schemaVersion: 2,
    nodes: [{ id: 'svc', type: 'gcp.Product', label: 'Compute', props: { icon: 'Compute-Engine' } }],
    edges: [],
    views: [{ id: 'v', diagram: 'gcp', nodeIds: ['svc', 'grp'], nodes: [{ id: 'grp', type: 'gcp.Zone', label: 'OwnGen', parent: 'svc', props: { zoneType: 'generic' } }] }],
  };
  const gnOwn = validate(mOwn).filter(p => p.rule === 'group-nesting');
  assert.equal(gnOwn.length, 1);
  assert.equal(gnOwn[0].path, 'views[0].nodes[0].parent');
  assert.deepEqual(gnOwn[0].ids, ['grp', 'svc']);

  // Fixture check: reparenting a generic group into a non-group emits group-nesting matching clOwner() refusal
  const awsFix = read('./fixtures/bookshop-aws.json');
  const genInAws = apply(awsFix, [
    { op: 'add', element: { id: 'gen', type: 'aws.Group', label: 'Workers', props: { groupType: 'generic' } }, view: 'aws-on-aws' },
    { op: 'reparent', id: 'gen', parent: 'aws-dns' },
  ]);
  assert.ok(validate(genInAws).some(p => p.rule === 'group-nesting' && p.ids.includes('gen') && p.ids.includes('aws-dns')));

  // Positive controls: generic group in any group, and any group in a generic group, still pass
  const okM = {
    schemaVersion: 2,
    nodes: [
      { id: 'reg', type: 'aws.Group', label: 'Reg', props: { groupType: 'region' } },
      { id: 'gen1', type: 'aws.Group', label: 'Gen1', parent: 'reg', props: { groupType: 'generic' } },
      { id: 'gen2', type: 'aws.Group', label: 'Gen2', parent: 'gen1', props: { groupType: 'generic' } },
      { id: 'vpc', type: 'aws.Group', label: 'VPC', parent: 'gen2', props: { groupType: 'vpc' } },
    ],
    edges: [],
    views: [{ id: 'v', diagram: 'aws', nodeIds: ['reg', 'gen1', 'gen2', 'vpc'] }],
  };
  assert.deepEqual(validate(okM), []);
});

test('audit 93 [14]: clIcon() accepts case-insensitive and whitespace-normalized data:image/ URLs kept by mapContext across gcp, aws, and azure', async () => {
  const lib = await import('../lib/umlimator-all.js');
  const families = [
    ['gcp', 'gcp.Product', 'Cloud-Run', GCP_LEGAL],
    ['aws', 'aws.Service', 'Amazon-RDS', AWS_LEGAL],
    ['azure', 'azure.Service', 'App-Services', null],
  ];
  const validUrls = [
    ['lower', 'data:image/svg+xml;base64,PHN2Zy8+'],
    ['upper_subtype', 'data:IMAGE/svg+xml;base64,PHN2Zy8+'],
    ['upper_scheme', 'DATA:IMAGE/png;base64,iVBORw0KGgo='],
    ['mixed_case', 'DaTa:ImAgE/webp;base64,UklGRg=='],
    ['leading_space', '  data:IMAGE/svg+xml;base64,PHN2Zy8+'],
    ['tab_scheme', 'data:ima\tge/svg+xml;base64,PHN2Zy8+'],
    ['comma_only', 'DATA:IMAGE/svg+xml,<svg/>'],
  ];
  const badUrls = [
    ['non_image', 'DATA:text/html;base64,PHNjcmlwdD4='],
    ['remote', 'https://example.invalid/icon.svg'],
    ['no_delim', 'data:IMAGE/svg+xml'],
  ];

  const mk = (fam, typ, iconId, src) => ({
    schemaVersion: 2,
    icons: { [`${fam}/${iconId}`]: { src, name: 'Test Icon' } },
    nodes: [{ id: 'svc', type: typ, label: 'API', props: { icon: iconId } }],
    edges: [],
    views: [{ id: 'v', diagram: fam, nodeIds: ['svc'] }],
  });

  for (const [fam, typ, iconId, legal] of families) {
    for (const [tag, src] of validUrls) {
      const m = mk(fam, typ, iconId, src);
      for (const api of [{ validate, layout, describe }, lib]) {
        assert.deepEqual(api.validate(m), [], `${fam} ${tag}: no icon-missing`);
        const g = api.layout(m, 'v');
        const svg = svgOf(g);
        const desc = api.describe(m, 'v');
        assert.ok(svg.includes('<image class="cl-icon"'), `${fam} ${tag}: renders <image>`);
        assert.ok(!svg.includes('cl-glyph'), `${fam} ${tag}: no glyph`);
        assert.ok(!desc.includes('icon not available'), `${fam} ${tag}: describe omits icon not available`);
        if (legal) {
          assert.ok(desc.includes(legal), `${fam} ${tag}: describe includes legal line`);
          assert.equal(g.legal?.text, legal, `${fam} ${tag}: layout includes legal line`);
        }
      }
      const ctx = mapContext(m);
      assert.ok(ctx.buildView('v').markup.includes('<image class="cl-icon"'), `${fam} ${tag}: buildView renders <image>`);
      assert.deepEqual(T[fam].rows(m, m.views[0], 'svc'), ['Test Icon', `icon ${iconId}`]);
    }
    for (const [tag, src] of badUrls) {
      const m = mk(fam, typ, iconId, src);
      assert.equal(validate(m).filter(p => p.rule === 'icon-missing').length, 1, `${fam} ${tag}: warns icon-missing`);
      const g = layout(m, 'v');
      assert.ok(!svgOf(g).includes('<image'), `${fam} ${tag}: omits <image>`);
      assert.ok(describe(m, 'v').includes('icon not available'), `${fam} ${tag}: describe marks unavailable`);
      assert.ok(!mapContext(m, { images: 'remote' }).buildView('v').markup.includes('<image'), `${fam} ${tag}: rejected even with images: remote`);
    }
  }
});

test('audit 94 [14]: cloud owners() excludes blocked group subtrees and cycles accurately in O(N + E) time (timed)', async () => {
  const lib = await import('../lib/umlimator-all.js');

  // 1) Functional correctness: ancestor connection blocks group + all descendants; sibling group allowed; group own subtree excluded
  const m = {
    schemaVersion: 2,
    nodes: [
      { id: 'outer', type: 'aws.Group', label: 'Outer', props: { groupType: 'cloud' } },
      { id: 'g0', type: 'aws.Group', label: 'G0', parent: 'outer', props: { groupType: 'account' } },
      { id: 'g1', type: 'aws.Group', label: 'G1', parent: 'g0', props: { groupType: 'region' } },
      { id: 'g2', type: 'aws.Group', label: 'G2', parent: 'g1', props: { groupType: 'vpc' } },
      { id: 'sib', type: 'aws.Group', label: 'Sib', parent: 'outer', props: { groupType: 'account' } },
      { id: 'svc', type: 'aws.Service', label: 'Svc', props: { icon: 'Amazon-EC2' } },
      { id: 'c_grp', type: 'aws.Group', label: 'ChildGrp', props: { groupType: 'generic' } },
      { id: 'c_sub', type: 'aws.Group', label: 'ChildSub', parent: 'c_grp', props: { groupType: 'generic' } },
      { id: 'c_svc', type: 'aws.Service', label: 'ChildSvc', parent: 'c_sub', props: { icon: 'Amazon-S3' } },
    ],
    edges: [
      { id: 'e1', type: 'aws.Connection', from: 'svc', to: 'g1' },
      { id: 'e2', type: 'aws.Connection', from: 'c_svc', to: 'sib' },
    ],
    views: [{ id: 'v', diagram: 'aws', nodeIds: ['outer', 'g0', 'g1', 'g2', 'sib', 'svc', 'c_grp', 'c_sub', 'c_svc'] }],
  };
  const awsDef = T.aws;
  assert.deepEqual(awsDef.owners(m, m.nodes.find(n => n.id === 'svc'), m.views[0]).map(o => o.id), ['outer', 'g0', 'sib', 'c_grp', 'c_sub']);
  assert.deepEqual(awsDef.owners(m, m.nodes.find(n => n.id === 'c_grp'), m.views[0]).map(o => o.id), ['outer', 'g0', 'g1', 'g2']);
  assert.ok(lib.layout(m, 'v').nodes.length > 0);

  // Fixture check: owners() on bookshop-aws fixture
  const awsFix = read('./fixtures/bookshop-aws.json');
  assert.ok(awsDef.owners(awsFix, awsFix.nodes.find(n => n.id === 'aws-worker'), awsFix.views[0]).length > 0);

  // 2) Scaling check across AWS, GCP, Azure (both E=n dense-from-target and nested depth-1000 E=0)
  for (const diagram of ['aws', 'gcp', 'azure']) {
    const def = T[diagram];
    const grpType = def.elements[0].type;
    const key = diagram === 'gcp' ? 'zoneType' : 'groupType';
    const svcType = def.elements.find(e => e.type !== grpType && !e.props).type;
    const lineType = def.lines[0].type;

    const mkEdges = n => {
      const mE = {
        schemaVersion: 2,
        nodes: [...Array.from({ length: n }, (_, i) => ({ id: `g${i}`, type: grpType, label: `G${i}` })), { id: 's0', type: svcType, label: 'S0' }],
        edges: Array.from({ length: n }, (_, i) => ({ id: `e${i}`, type: lineType, from: 's0', to: `g${i}` })),
        views: [{ id: 'v', diagram, nodeIds: ['s0', ...Array.from({ length: n }, (_, i) => `g${i}`)] }],
      };
      return { m: mE, x: mE.nodes.at(-1), v: mE.views[0] };
    };
    const mkNested = n => {
      const nodes = [
        ...Array.from({ length: n }, (_, i) => ({ id: `g${i}`, type: grpType, label: `G${i}`, props: { [key]: 'generic' }, ...(i > 0 ? { parent: `g${i - 1}` } : {}) })),
        { id: 's0', type: svcType, label: 'S0' },
      ];
      const mN = { schemaVersion: 2, nodes, edges: [], views: [{ id: 'v', diagram, nodeIds: nodes.map(x => x.id) }] };
      return { m: mN, x: mN.nodes.at(-1), v: mN.views[0] };
    };

    const qE = mkEdges(1000), fE = mkEdges(4000);
    for (let w = 0; w < 2; w++) { def.owners(qE.m, qE.x, qE.v); def.owners(fE.m, fE.x, fE.v); }
    let bq = Infinity, bf = Infinity;
    for (let i = 0; i < 4; i++) {
      let t = performance.now(); for (let r = 0; r < 10; r++) assert.equal(def.owners(qE.m, qE.x, qE.v).length, 0); bq = Math.min(bq, performance.now() - t);
      t = performance.now(); for (let r = 0; r < 10; r++) assert.equal(def.owners(fE.m, fE.x, fE.v).length, 0); bf = Math.min(bf, performance.now() - t);
    }
    const rE = bf / Math.max(bq, 1);
    assert.ok(rE < 8, `${diagram} owners() E=n 4x scaling: n=1000=${bq.toFixed(2)}ms, n=4000=${bf.toFixed(2)}ms, ratio=${rE.toFixed(2)}x`);

    const qN = mkNested(400), fN = mkNested(1600);
    for (let w = 0; w < 2; w++) { def.owners(qN.m, qN.x, qN.v); def.owners(fN.m, fN.x, fN.v); }
    let bqn = Infinity, bfn = Infinity;
    for (let i = 0; i < 4; i++) {
      let t = performance.now(); for (let r = 0; r < 30; r++) assert.equal(def.owners(qN.m, qN.x, qN.v).length, 400); bqn = Math.min(bqn, performance.now() - t);
      t = performance.now(); for (let r = 0; r < 30; r++) assert.equal(def.owners(fN.m, fN.x, fN.v).length, 1600); bfn = Math.min(bfn, performance.now() - t);
    }
    const rN = bfn / Math.max(bqn, 1);
    assert.ok(rN < 8, `${diagram} owners() nested 4x scaling: n=400=${bqn.toFixed(2)}ms, n=1600=${bfn.toFixed(2)}ms, ratio=${rN.toFixed(2)}x`);
  }
});

test('audit 95 [11]: validate(diff(m0, m1).model) ignores removed (isGone) Cloud edges and nodes across AWS, GCP, and Azure', async () => {
  const lib = await import('../lib/umlimator-all.js');
  const iconTable = (diag, ids) => Object.fromEntries(ids.map(id => [`${diag}/${id}`, { src: SQ, dark: false, name: id }]));
  const checkDiff = (label, m0, m1) => {
    assert.deepEqual(validate(m0), [], `${label} m0`);
    assert.deepEqual(validate(m1), [], `${label} m1`);
    const d = diff(m0, m1);
    assert.deepEqual(validate(d.model), [], `${label} src validate`);
    assert.deepEqual(lib.validate(d.model), [], `${label} lib validate`);
    return d;
  };

  for (const [diag, grp, svc, key, gOuter, gInner, lineType, icon] of [
    ['aws', 'aws.Group', 'aws.Service', 'groupType', 'vpc', 'private-subnet', 'aws.Connection', 'ec2'],
    ['gcp', 'gcp.Zone', 'gcp.Product', 'zoneType', 'network', 'subnetwork', 'gcp.Path', 'compute-engine'],
    ['azure', 'azure.Group', 'azure.Service', 'groupType', 'virtual-network', 'subnet', 'azure.Connector', 'virtual-machines'],
  ]) {
    const icons = iconTable(diag, [icon]);
    // 1. Deleted model edge + reparent service inside group (line-inside)
    const m0 = {
      schemaVersion: 2,
      nodes: [{ id: 'v', type: grp, label: 'Net', props: { [key]: gOuter } }, { id: 's', type: svc, label: 'App', props: { icon } }],
      edges: [{ id: 'e1', type: lineType, from: 'v', to: 's', label: 'uses' }],
      views: [{ id: 'v1', title: diag, diagram: diag, nodeIds: ['v', 's'] }],
      icons,
    };
    checkDiff(`${diag} model edge line-inside`, m0, apply(m0, [{ op: 'delete', id: 'e1' }, { op: 'reparent', id: 's', parent: 'v' }]));

    // 2. Deleted inline view.edges object + reparent service inside group
    const m0Inline = { ...m0, edges: [], views: [{ id: 'v1', title: diag, diagram: diag, nodeIds: ['v', 's'], edges: m0.edges }] };
    const m1Inline = apply(m0Inline, [{ op: 'delete', id: 'e1' }, { op: 'reparent', id: 's', parent: 'v' }]);
    checkDiff(`${diag} inline view.edges line-inside`, m0Inline, m1Inline);

    // 3. Re-pointed model edge leaving ~old copy in view.edges when moving service inside group
    const m0Repoint = {
      schemaVersion: 2,
      nodes: [
        { id: 'v', type: grp, label: 'Net', props: { [key]: gOuter } },
        { id: 'api', type: svc, label: 'API', props: { icon } },
        { id: 's', type: svc, label: 'App', props: { icon } },
      ],
      edges: [{ id: 'e1', type: lineType, from: 'v', to: 's' }],
      views: [{ id: 'v1', title: diag, diagram: diag, nodeIds: ['v', 'api', 's'], edges: ['e1'] }],
      icons,
    };
    const m1Repoint = structuredClone(m0Repoint);
    m1Repoint.edges[0].from = 'api';
    m1Repoint.nodes[2].parent = 'v';
    m1Repoint.views[0].edges = [];
    const dRepoint = checkDiff(`${diag} repointed ~old line-inside`, m0Repoint, m1Repoint);
    assert.ok(dRepoint.model.views[0].edges.some(e => e.id === 'e1~old' && e.change === 'removed'));

    // 4. Deleted child group while outer group changes kind (group-nesting)
    const m0g = {
      schemaVersion: 2,
      nodes: [
        { id: 'p', type: grp, label: 'Outer', props: { [key]: gOuter } },
        { id: 'c', type: grp, label: 'Inner', parent: 'p', props: { [key]: gInner } },
        { id: 's', type: svc, label: 'App', parent: 'c', props: { icon } },
      ],
      edges: [],
      views: [{ id: 'v1', title: diag, diagram: diag, nodeIds: ['p', 'c', 's'] }],
      icons,
    };
    checkDiff(`${diag} removed child group group-nesting`, m0g, apply(m0g, [
      { op: 'reparent', id: 's', parent: 'p' },
      { op: 'delete', id: 'c' },
      { op: 'set', id: 'p', path: `props.${key}`, value: gInner },
    ]));
  }

  // 5. Deleted service whose parent group became non-group (group-nesting)
  {
    const m0 = {
      schemaVersion: 2,
      nodes: [{ id: 'p', type: 'aws.Group', label: 'Top', props: { groupType: 'vpc' } }, { id: 's', type: 'aws.Service', label: 'S', parent: 'p', props: { icon: 'ec2' } }],
      edges: [],
      views: [{ id: 'v', diagram: 'aws', nodeIds: ['p', 's'] }],
      icons: iconTable('aws', ['ec2']),
    };
    checkDiff('aws removed child when parent retyped to Service', m0, apply(m0, [
      { op: 'delete', id: 's' },
      { op: 'set', id: 'p', path: 'type', value: 'aws.Service' },
      { op: 'set', id: 'p', path: 'props', value: { icon: 'ec2' } },
    ]));
  }

  // 6. Deleted service with icon missing from newly added icons pack (icon-missing)
  {
    const m0 = {
      schemaVersion: 2,
      nodes: [{ id: 'a', type: 'aws.Service', label: 'A', props: { icon: 'ec2' } }, { id: 'b', type: 'aws.Service', label: 'B', props: { icon: 'rds' } }],
      edges: [],
      views: [{ id: 'v1', title: 'AWS', diagram: 'aws', nodeIds: ['a', 'b'] }],
    };
    const m1 = {
      schemaVersion: 2,
      nodes: [{ id: 'b', type: 'aws.Service', label: 'B', props: { icon: 'rds' } }],
      edges: [],
      views: [{ id: 'v1', title: 'AWS', diagram: 'aws', nodeIds: ['b'] }],
      icons: iconTable('aws', ['rds']),
    };
    checkDiff('aws icon-missing on removed node', m0, m1);
  }

  // 7. View-owned nodes/edges & deleted Cloud view
  {
    const icons = iconTable('aws', ['rds']);
    const m0 = {
      schemaVersion: 2,
      nodes: [],
      edges: [],
      views: [
        {
          id: 'v1', title: 'AWS 1', diagram: 'aws',
          nodes: [
            { id: 'vpc', type: 'aws.Group', label: 'VPC', props: { groupType: 'vpc' } },
            { id: 'c', type: 'aws.Group', label: 'Sub', parent: 'vpc', props: { groupType: 'private-subnet' } },
            { id: 'db', type: 'aws.Service', label: 'DB', props: { icon: 'rds' } },
          ],
          edges: [{ id: 'e1', type: 'aws.Connection', from: 'vpc', to: 'db' }],
          nodeIds: ['vpc', 'c', 'db'],
        },
        { id: 'v2', title: 'AWS 2', diagram: 'aws', nodes: [{ id: 's2', type: 'aws.Service', label: 'S2', props: { icon: 'rds' } }], edges: [], nodeIds: ['s2'] },
      ],
      icons,
    };
    const m1 = {
      schemaVersion: 2,
      nodes: [],
      edges: [],
      views: [{
        id: 'v1', title: 'AWS 1', diagram: 'aws',
        nodes: [{ id: 'vpc', type: 'aws.Group', label: 'VPC', props: { groupType: 'private-subnet' } }, { id: 'db', type: 'aws.Service', label: 'DB', parent: 'vpc', props: { icon: 'rds' } }],
        edges: [],
        nodeIds: ['vpc', 'db'],
      }],
      icons,
    };
    checkDiff('aws view-owned removed node/edge and removed view', m0, m1);
  }

  // 8. Negative check: live violations in a diff model are still reported
  {
    const bad = {
      schemaVersion: 2,
      nodes: [
        { id: 'vpc', type: 'aws.Group', label: 'VPC', props: { groupType: 'vpc' } },
        { id: 'db', type: 'aws.Service', label: 'DB', parent: 'vpc', props: { icon: 'rds' } },
        { id: 'badGrp', type: 'aws.Group', label: 'BadGrp' },
        { id: 'goneSvc', type: 'aws.Service', label: 'Gone', change: 'removed' },
      ],
      edges: [
        { id: 'e_gone', type: 'aws.Connection', from: 'vpc', to: 'goneSvc', change: 'removed' },
        { id: 'e_live', type: 'aws.Connection', from: 'vpc', to: 'db' },
      ],
      views: [{ id: 'v', diagram: 'aws', nodeIds: ['vpc', 'db', 'badGrp', 'goneSvc'] }],
      icons: iconTable('aws', ['rds']),
    };
    assert.deepEqual(validate(bad).map(p => [p.rule, p.ids]), [
      ['group-kind', ['badGrp']],
      ['line-inside', ['e_live', 'vpc', 'db']],
    ]);
  }
});
