// SysML's internal block diagram, sysml.internal-block (work package M3.4, notes/milestone-3.md §8, §13): the type's
// definition, 18-internal-block.json drawn in its frame through M3.1's projection, ports on their parts' borders and the
// frame's, «proxy» and item names measured by the layout, a port's flow arrow and an item flow's triangle, names, reading
// order, the legend, describe(), each rule of §8.4 passing and failing (delegation and assembly each), the editing hooks on
// the projection mapped back to SysML's types, a 30-step session saved and reopened, the PDF's words, rows and line text, and
// the common edits' time with the projection's. tests/internal-block.html draws it in a browser and edits it by pointer and
// keyboard. Imports src/ to reach the internals; lib/umlimator-all.js holds the same code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { textW } from '../src/core/text.js';
import { diagramOf } from '../src/core/registry.js';
import { apply } from '../src/core/apply.js';
import { history } from '../src/core/history.js';
import '../src/map/typed.js';
import { layout, check } from '../src/map/api.js';
import { mapContext } from '../src/map/context.js';
import { validate } from '../src/map/validate.js';
import { describe } from '../src/map/insight.js';
import { tablesOf } from '../src/page/print.js';
import { SYS_AS_UML } from '../src/sysml/sysml.js';
import { SYS_IB_GEO, SYS_IB_SPOT } from '../src/sysml/internal.js';

const M18 = JSON.parse(readFileSync(new URL('sysml-targets.json', import.meta.url)))['18-internal-block'];
const T = diagramOf({ diagram: 'sysml.internal-block' }), VID = 'inside-ebike';
const node = (m, id) => m.nodes.find(n => n.id === id), mem = (m, id) => m.nodes.flatMap(n => n.members || []).find(x => x.id === id);
const withDir = (m, direction) => { const c = structuredClone(m); c.views[0].direction = direction; return c; };
const errors = m => validate(m).filter(p => p.level === 'error');
const run = (m, r) => apply(m, Array.isArray(r) ? r : r.commands);
const ownerOf = (g, id) => g.byId[id] || g.families.find(f => f.id === id);
// 18 with what §8.2 draws: proxy ports of an interface block, one conjugated, a full port of one with both ways, and the
// subject's own port delegating to a part's
function rich() {
  const m = structuredClone(M18);
  mem(m, 'battery.charge').props = { kind: 'proxy', valueType: 'ChargeInterface' };
  mem(m, 'dock.charge').props = { kind: 'proxy', valueType: '~ChargeInterface' };
  mem(m, 'controller.supply').props = { kind: 'full', valueType: 'PowerIn' };
  const fp = (id, d) => ({ id, type: 'sysml.FlowProperty', label: id.split('.').pop(), props: { valueType: 'DCPower', direction: d } });
  m.nodes.push({ id: 'charge-interface', type: 'sysml.InterfaceBlock', label: 'ChargeInterface', members: [fp('charge-interface.dc', 'in')] },
    { id: 'power-in', type: 'sysml.InterfaceBlock', label: 'PowerIn', members: [fp('power-in.dc', 'in'), fp('power-in.soc', 'out')] });
  node(m, 'ebike').members.push({ id: 'ebike.plug', type: 'sysml.Port', label: 'plug', props: { kind: 'proxy', valueType: 'ChargeInterface' } });
  m.edges.push({ id: 'plug-battery', type: 'sysml.Connector', from: 'ebike.plug', to: 'battery.charge', props: { ends: { to: { part: 'ebike.battery' } } } });
  return m;
}
const RICH = rich(), V = RICH.views[0];

test('the definition: sysml.internal-block with its palette, two lines, §8.5\'s properties, the cascade on a part, its hooks', () => {
  assert.equal(T.name, 'sysml.internal-block');
  assert.deepEqual(T.elements.map(e => [e.type, e.label]), [['sysml.PartProperty', 'Part'], ['sysml.ReferenceProperty', 'Reference'], ['sysml.ValueProperty', 'Value'], ['sysml.Port', 'Port'], ['uml.Comment', 'Comment']]);
  assert.deepEqual(T.lines.map(e => [e.type, e.label]), [['sysml.Connector', 'Connector'], ['uml.CommentLink', 'Comment link']]);
  assert.deepEqual(T.props['sysml.Port'].map(f => [f.key, f.kind]), [['valueType', 'text'], ['kind', 'enum'], ['stereotypes', 'list']]);
  assert.deepEqual(T.props['sysml.Connector'].map(f => [f.path, f.kind]), [[['itemFlow', 'item'], 'text'], [['itemFlow', 'direction'], 'enum'], [undefined, 'list']]);
  assert.deepEqual(T.refs, { 'sysml.Connector': { 'props.ends.from.part': 'cascade', 'props.ends.to.part': 'cascade' } });
  assert.equal(T.layout.rank, false);
  for (const k of ['layout', 'draw', 'owners', 'validate', 'describe', 'word', 'rows', 'text']) assert.equal(typeof T[k], 'function', k);
  assert.deepEqual(Object.keys(T.edits).sort(), ['add', 'connect', 'field', 'member', 'moveTo', 'owner', 'remove', 'rename']);
  assert.deepEqual(Object.keys(T.rules), ['subject-block', 'connector-part', 'connector-scope', 'connector-drawn', 'part-type', 'present-values', 'item-flow', 'port-compatible']);
  assert.deepEqual(['sysml.Block', 'sysml.InterfaceBlock', 'uml.Comment'].map(t => T.member.holds({ type: t })), [true, false, false]);
});

test('18-internal-block.json draws clean in its frame, right and down: parts inside, every port centred on its part\'s border or the frame\'s, validates with no problem', () => {
  assert.deepEqual(validate(M18), []); assert.deepEqual(validate(RICH), []);
  for (const m of [M18, RICH]) for (const direction of ['right', 'down']) {
    const d = withDir(m, direction), g = layout(d, VID), F = g.families.find(f => f.id === 'ebike'), tag = `${m === RICH ? 'rich' : '18'}, ${direction}`;
    assert.deepEqual(check(d, VID), [], `${tag}: no overlap, no crossing, no line through a node`);
    assert.deepEqual([F.shape, F.title], ['sysml-frame', 'ibd [Block] CargoBike [Inside the cargo bike]'], tag);
    node(m, 'ebike').members.filter(x => x.type !== 'sysml.Port').forEach(x => { const b = g.byId[x.id];
      assert.ok(b.x >= F.x && b.y >= F.y && b.x + b.w <= F.x + F.w && b.y + b.h <= F.y + F.h, `${tag}: ${x.id} in the frame`); });
    const ports = g.nodes.filter(n => n.shape === 'port');
    assert.equal(ports.length, m === RICH ? 12 : 11, tag);
    ports.forEach(n => { const o = ownerOf(g, n.owner), cx = n.x + n.w / 2, cy = n.y + n.h / 2;
      assert.ok({ L: Math.abs(cx - o.x), R: Math.abs(cx - o.x - o.w), T: Math.abs(cy - o.y), B: Math.abs(cy - o.y - o.h) }[n.side] < .01, `${tag}: ${n.id} on ${o.id}'s border`); });
    if (m === RICH) assert.equal(g.byId['ebike.plug'].owner, 'ebike', 'the subject\'s port on the frame');
  }
});

test('the texts the layout measures: «proxy» and «full» in a port\'s name with its type, ~ kept; an item flow is its line\'s label, given room', () => {
  const g = layout(RICH, VID), by = g.byId;
  assert.deepEqual(['ebike.plug', 'ebike.battery->battery.charge', 'ebike.dock->dock.charge', 'ebike.controller->controller.supply'].map(id => by[id].nameBox.text),
    ['«proxy» plug : ChargeInterface', '«proxy» charge : ChargeInterface', '«proxy» charge : ~ChargeInterface', '«full» supply : PowerIn']);
  const L = Object.fromEntries(g.edges.map(e => [e.id, (e.lbl || {}).text]));
  assert.deepEqual([L['battery-dock-charge'], L['battery-feeds-controller'], L['controller-drives-motor'], L['battery-controller-bus']], ['DCPower', 'DCPower', 'PhaseCurrent', undefined]);
  // a name box is as wide as its text: measured with «proxy», not drawn over what it was measured without
  const nb = by['ebike.dock->dock.charge'].nameBox; assert.ok(nb.w > 150, JSON.stringify(nb));
  assert.equal(mem(RICH, 'dock.charge').label, 'charge', 'the model is not edited');
});

test('a port typed by an interface block shows its flow: in, out (~ turns it round), both; drawn in its square pointing into or out of its owner', () => {
  const g = layout(RICH, VID), by = g.byId, F = ['ebike.plug', 'ebike.battery->battery.charge', 'ebike.dock->dock.charge', 'ebike.controller->controller.supply', 'ebike.battery->battery.power'];
  assert.deepEqual(F.map(id => by[id].flow), ['in', 'in', 'out', 'inout', undefined]);
  const { over } = T.draw(g), ds = [...over.matchAll(/<path class="ib-flow" d="([^"]+)"/g)].map(x => x[1]), paths = ds.flatMap(d => [...d.matchAll(/M([\d.-]+) ([\d.-]+)L/g)].map(x => [+x[1], +x[2]]));
  assert.deepEqual([ds.length, paths.length], [4, 5], 'one triangle each for in and out, two for both, a path for each port');
  assert.match(over, /^<g class="ib-marks" aria-hidden="true">/);
  // each one-way arrow's tip, against its square's centre, points into its owner (in) or out of it (out)
  for (const id of ['ebike.battery->battery.charge', 'ebike.dock->dock.charge', 'ebike.plug']) { const n = by[id], o = ownerOf(g, n.owner), c = [n.x + n.w / 2, n.y + n.h / 2];
    const tip = paths.find(p => Math.hypot(p[0] - c[0], p[1] - c[1]) < 5), inward = [o.x + o.w / 2 - c[0], o.y + o.h / 2 - c[1]];
    const dot = (tip[0] - c[0]) * inward[0] + (tip[1] - c[1]) * inward[1];
    assert.ok(n.flow === 'in' ? dot > 0 : dot < 0, `${id}: ${n.flow}`); }
});

test('an item flow\'s triangle: filled, on its line\'s longest segment, pointing the way it flows, 12 px off the label', () => {
  for (const direction of ['right', 'down']) { const g = layout(withDir(RICH, direction), VID), { over } = T.draw(g);
    for (const id of ['battery-dock-charge', 'battery-feeds-controller', 'controller-drives-motor']) { const e = g.edges.find(x => x.id === id), it = e.item, L = e.lbl;
      assert.ok(it, `${direction}: ${id} has a triangle`);
      assert.match(over, new RegExp(`<path class="ib-item" data-edge="${id}" d="M[^"]+Z" fill="var\\(--um-muted\\)"/>`));
      assert.ok(it.x + 16 <= L.x || it.x - 16 >= L.x + L.w || it.y + 16 <= L.y || it.y - 16 >= L.y + L.h, `${direction}: ${id} 12 px off its label`);
      // on a segment of the line, and pointing along it toward the end the item flows to
      const k = e.pts.slice(1).findIndex((q, j) => { const p = e.pts[j]; return Math.abs((q[0] - p[0]) * (it.y - p[1]) - (q[1] - p[1]) * (it.x - p[0])) < .01 && it.x >= Math.min(p[0], q[0]) - .01 && it.x <= Math.max(p[0], q[0]) + .01 && it.y >= Math.min(p[1], q[1]) - .01 && it.y <= Math.max(p[1], q[1]) + .01; });
      assert.ok(k >= 0, `${direction}: ${id} on its line`);
      const seg = [e.pts[k + 1][0] - e.pts[k][0], e.pts[k + 1][1] - e.pts[k][1]], along = seg[0] * it.u[0] + seg[1] * it.u[1], dir = mem(RICH, id) ? null : RICH.edges.find(x => x.id === id).props.itemFlow.direction;
      assert.ok(dir === 'from-to' ? along > 0 : along < 0, `${direction}: ${id} points ${dir}`); }
    assert.ok(!g.edges.find(x => x.id === 'battery-controller-bus').item, 'no item flow, no triangle'); }
  // the spot: the middle of the longest segment; slid off a label; the middle when no spot is clear
  assert.deepEqual(SYS_IB_SPOT({ pts: [[0, 0], [10, 0], [10, 100]] }), { x: 10, y: 50, u: [0, 1] });
  const s = SYS_IB_SPOT({ pts: [[0, 0], [200, 0]], lbl: { x: 80, y: -9, w: 40, h: 18 } }); assert.ok(s.x <= 80 - 16 || s.x >= 120 + 16, JSON.stringify(s));
  assert.deepEqual(SYS_IB_SPOT({ pts: [[0, 0], [20, 0]], lbl: { x: 0, y: -9, w: 20, h: 18 } }), { x: 10, y: 0, u: [1, 0] });
  assert.equal(SYS_IB_SPOT({ pts: [[0, 0]] }), null);
});

test('names, reading order, legend and describe() (§13)', () => {
  const g = layout(RICH, VID), by = g.byId, E = Object.fromEntries(g.edges.map(e => [e.id, e.aria]));
  assert.equal(g.families[0].aria, 'Internal block diagram of block CargoBike: Inside the cargo bike');
  assert.equal(by['ebike.battery'].aria, 'Part battery: Battery, in CargoBike, 3 ports');
  assert.equal(by['ebike.dock'].aria, 'Reference dock: Dock [0..1], in CargoBike, 1 port');
  assert.equal(by['ebike.dock->dock.charge'].aria, 'Proxy port charge: ChargeInterface of dock, conjugated, flow out');
  assert.equal(by['ebike.controller->controller.supply'].aria, 'Full port supply: PowerIn of controller, flow in and out');
  assert.equal(by['ebike.plug'].aria, 'Proxy port plug: ChargeInterface of CargoBike, flow in');
  assert.equal(by['ebike.motor->motor.phases'].aria, 'Port phases of motor');
  assert.equal(E['battery-feeds-controller'], 'Connector from power of battery to supply of controller, carrying DCPower from power to supply');
  assert.equal(E['battery-dock-charge'], 'Connector from charge of battery to charge of dock, carrying DCPower from charge of dock to charge of battery');
  assert.equal(E['plug-battery'], 'Connector from plug of CargoBike to charge of battery');
  assert.deepEqual(g.order.slice(0, 4), ['ebike', 'ebike.plug', 'ebike.battery', 'ebike.battery->battery.charge']);
  assert.deepEqual(g.order.slice(-7), RICH.edges.map(e => e.id));
  assert.deepEqual(g.legend.map(s => s.match(/<b>(.*?)<\/b>/)[1]), ['Connector', 'Item flow', 'Proxy port', 'Full port']);
  assert.deepEqual(layout(M18, VID).legend.map(s => s.match(/<b>(.*?)<\/b>/)[1]), ['Connector', 'Item flow'], 'only what is drawn');
  const said = describe(RICH, VID).split('\n');
  assert.equal(said[0], 'Inside the cargo bike: an internal block diagram of 19 elements and 7 lines.');
  assert.equal(said[1], 'Internal block diagram of block CargoBike: Inside the cargo bike.');
  assert.equal(said.length, 1 + 19 + 7); assert.equal(said.at(-1), 'Connector from plug of CargoBike to charge of battery.');
});

test('the layout is not edited after layoutTyped: drawn twice from one memo, the same markup', () => {
  const memos = {}, unid = s => s.replace(/\bg\d+-/g, 'g-');
  const first = mapContext(RICH, { memos }).buildView(VID), second = mapContext(RICH, { memos }).buildView(VID);
  assert.equal(unid(second.markup), unid(first.markup)); assert.equal(unid(mapContext(RICH).buildView(VID).markup), unid(first.markup));
  assert.match(first.markup, /class="ib-item"/); assert.match(first.markup, /class="ib-flow"/);
});

/* ---- validators (§8.4): each rule passes RICH and fails on a model that breaks it, naming its rule and elements, at its level ---- */
const conn = (id, from, to, ends, more = {}) => ({ id, type: 'sysml.Connector', from, to, props: { ...(ends ? { ends } : {}), ...more } });
// a part's port side as Alt + arrows write it (present.<part>.ports.<port>.side), then misspelled: ignored, so said (audit 48)
const misSide = m => { const v = m.views[0], g = layout(m, v.id);
  for (const p of g.nodes.filter(n => n.shape === 'port' && String(n.id).includes('->'))) for (const by of [[-1, 0], [1, 0]]) { const r = T.edits.moveTo(m, v, p.id, { by, geo: g });
    if (!Array.isArray(r)) continue; let o = v; const path = r[0].path; for (const k of path.slice(0, -1)) o = o[k] ??= {}; o[path.at(-1)] = 'Top'; return; }
  throw new Error('no port to move'); };
const RULE_CASES = {
  'subject-block': [m => { m.views[0].subject = 'battery'; }, 'error'],
  'connector-part': [m => { m.edges.find(e => e.id === 'battery-controller-bus').props.ends.from.part = 'ebike.motor'; }, 'error'],
  'connector-scope': [m => { m.edges.push(conn('bare', 'ebike', 'battery.bus', { to: { part: 'ebike.battery' } })); }, 'error'],
  'connector-drawn': [m => { node(m, 'ebike').members.push({ id: 'ebike.plug2', type: 'sysml.Port', label: 'plug2' }); m.edges.push(conn('loop', 'ebike.plug', 'ebike.plug2')); }, 'warning'],
  'part-type': [m => { mem(m, 'ebike.motor').props.valueType = 'Nothing'; }, 'warning'],
  'present-values': [misSide, 'warning'],
  'item-flow': [m => { m.edges[0].props.itemFlow.direction = 'sideways'; }, 'warning'],
};
test('validators: each rule passes the rich example and fails on a model that breaks it, at its level', () => {
  assert.deepEqual(Object.keys(RULE_CASES), Object.keys(T.rules).filter(r => r !== 'port-compatible'));
  for (const [rule, [breakIt, level]] of Object.entries(RULE_CASES)) { const m = structuredClone(RICH); breakIt(m);
    const got = validate(m).filter(p => p.rule === rule);
    assert.equal(got.length, 1, `${rule}: ${JSON.stringify(validate(m))}`); assert.equal(got[0].level, level, rule);
    assert.ok(got[0].message.startsWith(rule + ': ') && got[0].ids.length, rule); }
  // a view with no subject at all (deleted, or hidden from it): a warning, as the composite type's
  const none = structuredClone(RICH); delete none.views[0].subject;
  assert.deepEqual(validate(none).filter(p => p.rule === 'subject-block').map(p => p.level), ['warning']);
  // in SysML's words; an item that is no text
  const m = structuredClone(RICH); RULE_CASES['part-type'][0](m);
  assert.match(validate(m).find(p => p.rule === 'part-type').message, /names no block, so it shows only the ports its connectors reach through it$/);
  const t = structuredClone(RICH); t.edges[0].props.itemFlow = { item: 7, direction: 'to-from' };
  assert.deepEqual(validate(t).map(p => [p.rule, p.path]), [['item-flow', 'edges[0].props.itemFlow']]);
});
test('port-compatible, assembly: two parts\' proxy ports of one interface block meet conjugate; both conjugated or neither warned; other ports not judged', () => {
  const m = structuredClone(RICH); mem(m, 'dock.charge').props.valueType = 'ChargeInterface';
  const got = validate(m);
  assert.deepEqual(got.map(p => [p.level, p.rule, p.path, p.ids]), [['warning', 'port-compatible', 'edges[0]', ['battery-dock-charge', 'battery.charge', 'dock.charge']]]);
  assert.equal(got[0].message, 'port-compatible: battery-dock-charge joins "charge" of "battery" and "charge" of "dock", proxy ports typed ChargeInterface neither conjugated: one end is conjugated (~), so what flows out of one flows into the other');
  mem(m, 'battery.charge').props.valueType = '~ChargeInterface'; mem(m, 'dock.charge').props.valueType = '~ChargeInterface';
  m.edges.find(e => e.id === 'plug-battery').props.ends = {}; m.edges.pop(); // the delegation out of the way
  assert.match(validate(m).map(p => p.message).join(), /both conjugated/);
  // a full port, or two interface blocks, are not this rule's
  const f = structuredClone(RICH); mem(f, 'dock.charge').props = { kind: 'full', valueType: 'ChargeInterface' };
  assert.deepEqual(validate(f).filter(p => p.rule === 'port-compatible'), []);
  // an interface block whose flow properties are all inout: neither conjugated (or both) flows both ways at each end, passing
  for (const vt of ['ChargeInterface', '~ChargeInterface']) { const io = structuredClone(RICH); node(io, 'charge-interface').members[0].props.direction = 'inout';
    mem(io, 'battery.charge').props.valueType = vt; mem(io, 'dock.charge').props.valueType = vt; mem(io, 'ebike.plug').props.valueType = vt;
    assert.deepEqual(validate(io).filter(p => p.rule === 'port-compatible'), [], vt); }
  const mixed = structuredClone(RICH); node(mixed, 'charge-interface').members.push({ id: 'charge-interface.x', type: 'sysml.FlowProperty', label: 'x', props: { direction: 'inout' } });
  mem(mixed, 'dock.charge').props.valueType = 'ChargeInterface';
  assert.equal(validate(mixed).filter(p => p.rule === 'port-compatible').length, 1, 'one in among inouts: warned');
});
test('port-compatible, delegation: the frame\'s port and a part\'s port of one type, conjugated alike; another type or one ~ warned', () => {
  for (const [vt, ok] of [['ChargeInterface', true], ['~ChargeInterface', false], ['PowerIn', false]]) { const m = structuredClone(RICH); mem(m, 'ebike.plug').props.valueType = vt;
    const got = validate(m).filter(p => p.rule === 'port-compatible');
    assert.equal(got.length, ok ? 0 : 1, vt);
    if (!ok) assert.equal(got[0].message, `port-compatible: plug-battery delegates "plug" of "CargoBike" (${vt}) to "charge" of "battery" (ChargeInterface): a delegation joins ports of one type, conjugated alike, so both flow the same way`); }
  const u = structuredClone(RICH); delete mem(u, 'ebike.plug').props.valueType;
  assert.deepEqual(validate(u).filter(p => p.rule === 'port-compatible'), [], 'an untyped end: not judged');
});

/* ---- editing (§8.5): the composite type's hooks on the projection, mapped back ---- */
test('connect: a connector drawn from the canvas is a sysml.Connector through its parts, carrying no projected label; a comment link to a port refused', () => {
  const r = T.edits.connect(RICH, V, 'ebike.motor->motor.phases', 'ebike.rearLight->light.power', null, { type: 'sysml.Connector', label: 'Connector' });
  assert.deepEqual(r, [{ op: 'add', element: { id: 'connector', type: 'sysml.Connector', from: 'motor.phases', to: 'light.power', props: { ends: { from: { part: 'ebike.motor' }, to: { part: 'ebike.rearLight' } } } }, view: VID }]);
  const m = run(RICH, r); assert.deepEqual(errors(m), []); assert.ok(layout(m, VID).edges.some(e => e.id === 'connector'));
  const d = T.edits.connect(RICH, V, 'ebike.plug', 'ebike.dock->dock.charge', null, { type: 'sysml.Connector' });
  assert.deepEqual(d[0].element, { id: 'connector', type: 'sysml.Connector', from: 'ebike.plug', to: 'dock.charge', props: { ends: { to: { part: 'ebike.dock' } } } }, 'a delegation');
  assert.ok(!JSON.stringify([r, d]).includes('«') && !('label' in r[0].element));
  assert.equal(T.edits.connect(RICH, V, 'ebike.motor', 'ebike.dock', null, { type: 'sysml.Connector' }), null, 'part to part: the default');
  assert.ok(T.edits.connect(RICH, V, 'ebike.motor->motor.phases', 'ebike.dock', null, { type: 'uml.CommentLink', label: 'Comment link' }).error);
});
test('add: a part, a reference and a value into the subject by their palette entries; a port into the subject or a selected part\'s type', () => {
  const E = l => T.elements.find(e => e.label === l);
  assert.deepEqual(T.edits.add(RICH, V, E('Part'), 'spare : Battery [0..1]', null), [{ op: 'add', element: { id: 'ebike.spare', type: 'sysml.PartProperty', label: 'spare', props: { valueType: 'Battery', multiplicity: '0..1' } }, owner: 'ebike' }]);
  assert.equal(T.edits.add(RICH, V, E('Reference'), 'station : Dock', null)[0].element.type, 'sysml.ReferenceProperty');
  assert.equal(T.edits.add(RICH, V, E('Value'), 'mass : Mass', null)[0].element.type, 'sysml.ValueProperty');
  const m = run(RICH, T.edits.add(RICH, V, E('Reference'), 'station : Dock', null)), g = layout(m, VID);
  assert.ok(g.byId['ebike.station'].shared, 'a reference drawn dashed'); assert.deepEqual(errors(m), []);
  assert.deepEqual(T.edits.add(RICH, V, E('Port'), 'service', { sel: ['ebike'] }), [{ op: 'add', element: { id: 'ebike.service', type: 'sysml.Port', label: 'service', props: {} }, owner: 'ebike' }]);
  const p = T.edits.add(RICH, V, E('Port'), 'temp', { sel: ['ebike.battery'] });
  assert.equal(p.commands[0].owner, 'battery'); assert.equal(p.commands[0].element.type, 'sysml.Port'); assert.match(p.say, /the type of battery/);
  assert.equal(T.edits.add(RICH, V, E('Comment'), 'note', null), null);
});
test('remove, rename, moveTo and member rows on the projection: SysML\'s types back, no «proxy» written, a port\'s kind by its row', () => {
  let r = T.edits.remove(RICH, V, ['ebike.battery'], false);
  assert.deepEqual(r.commands, [{ op: 'delete', id: 'ebike.battery' }]); assert.match(r.say, /part battery of CargoBike and its 4 lines/);
  const m = run(RICH, r); assert.deepEqual(m.edges.map(e => e.id), ['controller-drives-motor', 'controller-front-light', 'controller-rear-light'], 'its connectors go with it (refs)');
  assert.deepEqual(errors(m), []);
  r = T.edits.rename(RICH, V, 'ebike.dock->dock.charge', 'inlet');
  assert.deepEqual(r.commands, [{ op: 'set', id: 'dock.charge', path: 'label', value: 'inlet' }]);
  assert.deepEqual(T.edits.rename(RICH, V, 'ebike.dock->dock.charge', 'charge').commands, [], 'its own name: nothing set (the projection\'s name carries «proxy»)');
  const geo = layout(RICH, VID);
  // audit 64: the arrow names the side (Alt + ↓ on a left port was refused as along its side); toward its own side, said
  assert.equal(T.edits.moveTo(RICH, V, 'ebike.plug', { by: [0, 1], geo })[0].value, 'bottom');
  assert.match(T.edits.moveTo(RICH, V, 'ebike.plug', { by: [-1, 0], geo }).error, /^The port is on its owner's left side already/);
  assert.equal(T.edits.moveTo(RICH, V, 'ebike.plug', { by: [1, 0], geo })[0].value, 'right');
  assert.deepEqual(T.edits.member(RICH, V, 'ebike', null, 'proxy port aux : ChargeInterface'), [{ op: 'add', element: { id: 'ebike.aux', type: 'sysml.Port', label: 'aux', props: { valueType: 'ChargeInterface', kind: 'proxy' } }, owner: 'ebike' }]);
  assert.equal(T.edits.member(RICH, V, 'ebike', null, 'ref home : Dock')[0].element.type, 'sysml.ReferenceProperty');
  assert.equal(T.edits.member(RICH, V, 'ebike', null, 'mass : Real')[0].element.type, 'sysml.ValueProperty');
  // a full port typed by an interface block breaks port-kind: refused (audit 44)
  assert.match(T.edits.member(RICH, V, 'ebike', 'ebike.plug', 'full port plug : ChargeInterface').error, /^Full port "CargoBike"\.plug is typed by "ChargeInterface", an interface block: /);
  assert.deepEqual(T.edits.member(RICH, V, 'ebike', 'ebike.plug', 'port plug : ChargeInterface'), [{ op: 'set', id: 'ebike.plug', path: 'props.kind', value: undefined }]);
  assert.deepEqual(node(RICH, 'ebike').members.map(T.member.print).slice(-2), ['ref dock : Dock [0..1]', 'proxy port plug : ChargeInterface']);
  assert.equal(T.member.print(mem(RICH, 'dock.charge')), 'proxy port charge : ~ChargeInterface');
  assert.ok(T.member.add('x', node(RICH, 'ebike')).error && T.member.edit(mem(RICH, 'ebike.battery'), 'x').error);
});
test('a port\'s ~ and kind by F2 and its row, both ways; nothing changed says nothing; a row keeps its member\'s kind', () => {
  const P = 'ebike.dock->dock.charge', set = (path, value) => [{ op: 'set', id: 'dock.charge', path, value }];
  assert.deepEqual(T.edits.rename(RICH, V, P, 'charge : ChargeInterface').commands, set('props.valueType', 'ChargeInterface'), 'F2 takes the ~ off');
  assert.deepEqual(T.edits.rename(RICH, V, P, 'charge : ~ChargeInterface'), { commands: [] }, 'its own type: nothing set, nothing said');
  assert.deepEqual(T.edits.rename(RICH, V, P, 'charge'), { commands: [] });
  // a port typed by an interface block may not be full: F2 is refused, as the row is (audit 45)
  assert.match(T.edits.rename(RICH, V, P, '«full» charge').error, /^Full port "Dock"\.charge is typed by "~ChargeInterface", an interface block: /, '«full» in F2 on an interface block\'s port');
  assert.deepEqual(T.edits.member(RICH, V, 'dock', 'dock.charge', 'proxy port charge : ChargeInterface'), set('props.valueType', 'ChargeInterface'), 'the row takes the ~ off');
  const off = run(RICH, T.edits.member(RICH, V, 'dock', 'dock.charge', 'proxy port charge : ChargeInterface'));
  assert.deepEqual(T.edits.member(off, off.views[0], 'dock', 'dock.charge', 'proxy port charge : ~ChargeInterface'), set('props.valueType', '~ChargeInterface'), 'and puts it back');
  assert.match(T.edits.member(RICH, V, 'ebike', 'ebike.battery', 'proxy port battery : Battery').error, /keeps its member's kind/);
  assert.match(T.edits.member(RICH, V, 'ebike', 'ebike.battery', 'ref battery : Battery').error, /keeps its member's kind/);
  assert.deepEqual(T.edits.member(RICH, V, 'ebike', 'ebike.dock', 'ref dock : Dock [1]'), [{ op: 'set', id: 'ebike.dock', path: 'props.multiplicity', value: '1' }], 'a reference\'s own row');
});
test('a block\'s card is named a block; an item flow with no direction is no label; a lone ~ conjugates nothing', () => {
  const b = structuredClone(RICH); b.views[0].nodeIds.push('battery');
  assert.ok(describe(b, VID).split('\n').includes('Block Battery.'));
  const n = structuredClone(RICH); n.views[0].subject = null; assert.equal(describe(n, VID).split('\n')[1], 'Block CargoBike.');
  const f = structuredClone(RICH); f.edges[0].props.itemFlow = { item: 'Data' };
  const g = layout(f, VID), e = g.edges.find(x => x.id === f.edges[0].id);
  assert.equal(e.label, undefined); assert.equal(e.item, undefined); assert.doesNotMatch(mapContext(f).buildView(VID).markup, />Data</);
  assert.deepEqual(validate(f).map(p => p.rule), ['item-flow']);
  const w = structuredClone(RICH); mem(w, 'battery.charge').props.valueType = '~';
  assert.equal(layout(w, VID).byId['ebike.battery->battery.charge'].aria, 'Proxy port charge of battery');
});
test('save and reopen (DoD 6): a 30-step session undoes and redoes to byte-identical models, and reopening its saved JSON midway ends where the session does', () => {
  const E = l => T.elements.find(e => e.label === l), steps = [];
  for (let i = 0; i < 5; i++) { const w = steps.reduce((m, s) => apply(m, s), RICH), v = w.views[0];
    const part = T.edits.add(w, v, E('Part'), `p${i} : Light [1]`, null), pid = part[0].element.id, w2 = apply(w, part);
    const c = T.edits.connect(w2, w2.views[0], `${pid}->light.power`, 'ebike.controller->controller.lights', null, { type: 'sysml.Connector' }).map(x => ({ ...x, element: { ...x.element, id: `c${i}` } }));
    steps.push(part, c, [{ op: 'set', id: `c${i}`, path: ['props', 'itemFlow'], value: { item: `Light${i}`, direction: 'to-from' } }],
      T.edits.member(w2, w2.views[0], 'ebike', null, `proxy port q${i} : ChargeInterface`),
      T.edits.rename(w2, w2.views[0], pid, `r${i} : Light [0..1]`),
      i % 2 ? T.edits.remove(w2, w2.views[0], [pid], false).commands : [{ op: 'set', view: VID, path: ['present', 'ebike.plug', 'side'], value: 'bottom' }]);
  }
  assert.equal(steps.length, 30);
  const h = history(RICH), seen = [JSON.stringify(h.model)];
  for (const s of steps) { h.push(apply(h.model, s)); seen.push(JSON.stringify(h.model)); assert.deepEqual(errors(h.model), [], `step ${seen.length - 1}`); }
  assert.ok(!seen[30].includes('«') && !seen[30].includes('uml.Connector') && !seen[30].includes('uml.Port'), 'SysML\'s types only');
  for (let i = 29; i >= 0; i--) assert.equal(JSON.stringify(h.undo()), seen[i], `undo to ${i}`);
  for (let i = 1; i <= 30; i++) assert.equal(JSON.stringify(h.redo()), seen[i], `redo to ${i}`);
  const reopened = steps.slice(15).reduce((m, s) => apply(m, s), JSON.parse(seen[15]));
  assert.equal(JSON.stringify(reopened), seen[30]);
  const flat = g => JSON.stringify(g, (k, v) => (k === 'ms' ? undefined : v));
  assert.equal(flat(layout(reopened, VID)), flat(layout(JSON.parse(seen[30]), VID)));
  assert.equal(describe(reopened, VID), describe(JSON.parse(seen[30]), VID));
});

test('the PDF (§13): words, rows, a connector\'s item flow as its line text', () => {
  assert.deepEqual(['ebike.battery', 'ebike.dock', 'ebike.plug', 'controller.supply', 'motor.phases', 'ebike', 'charge-interface', 'nope'].map(id => T.word(RICH, id)),
    ['Part', 'Reference', 'Proxy port', 'Full port', 'Port', 'Block', 'Interface block', null]);
  assert.deepEqual(T.rows(RICH, V, 'ebike.dock'), ['dock: Dock [0..1]']);
  assert.deepEqual(T.rows(RICH, V, 'dock.charge'), ['ChargeInterface, conjugated', 'flow out']);
  // its connectors are Lines rows, not member rows too (audit 17)
  assert.deepEqual(T.rows(RICH, V, 'ebike').slice(5), ['ref dock : Dock [0..1]', 'proxy port plug : ChargeInterface']);
  assert.equal(T.rows(RICH, V, 'battery'), null);
  assert.deepEqual(['battery-dock-charge', 'battery-feeds-controller', 'battery-controller-bus', 'nope'].map(id => T.text(RICH, V, id)), ['DCPower, dock to battery', 'DCPower, battery to controller', null, null]);
  const ctx = mapContext(RICH), tables = tablesOf(ctx, ctx.V[VID], ctx.buildGeo(VID)), cards = tables.find(t => t.cls === 'cards');
  // the connectors are Lines rows, each with its item flow (audit 3 lists a line drawn to a member's owner); the subject's
  // rows do not list them again (audit 17)
  const lines = tables.find(t => t.cls === 'lines');
  assert.ok(lines.rows.some(r => r.includes('DCPower, battery to controller')), lines.rows.join('\n'));
  assert.ok(!cards.rows.some(r => /carrying DCPower|Connector from/.test(r)), cards.rows.join('\n'));
});

/* ---- P1 (§14): 30 parts, 60 connectors; an item flow set (its label grows) and a part added, the projection's time beside ---- */
function stress() {
  const m = { schemaVersion: 2, nodes: [{ id: 's', type: 'sysml.Block', label: 'Big', members: [{ id: 's.in', type: 'sysml.Port', label: 'in', props: { kind: 'proxy', valueType: 'Io' } }] }, { id: 'io', type: 'sysml.InterfaceBlock', label: 'Io', members: [{ id: 'io.x', type: 'sysml.FlowProperty', label: 'x', props: { direction: 'in' } }] }], edges: [], views: [{ id: 'all', diagram: 'sysml.internal-block', subject: 's', nodeIds: ['s'] }] };
  for (let k = 0; k < 5; k++) m.nodes.push({ id: `t${k}`, type: 'sysml.Block', label: `Type${k}`, members: ['a', 'b'].map(p => ({ id: `t${k}.${p}`, type: 'sysml.Port', label: p, props: { kind: 'proxy', valueType: p === 'a' ? 'Io' : '~Io' } })) });
  for (let i = 0; i < 30; i++) m.nodes[0].members.push({ id: `s.p${i}`, type: 'sysml.PartProperty', label: `part${i}`, props: { valueType: `Type${i % 5}` } });
  for (let i = 0; m.edges.length < 60; i++) { const a = i % 30, b = (i * 7 + 3) % 30; if (a === b) continue;
    m.edges.push(conn(`c${i}`, `t${a % 5}.a`, `t${b % 5}.b`, { from: { part: `s.p${a}` }, to: { part: `s.p${b}` } }, i % 3 ? {} : { itemFlow: { item: `Item${i}`, direction: 'from-to' } })); }
  return m;
}
const cpu = f => { const c = process.cpuUsage(); f(); const u = process.cpuUsage(c); return (u.user + u.system) / 1000; };
test('P1 (§14): 30 parts, 60 connectors: an item flow set and a part added, each laid out and drawn, and a full layout under 1 s in CI, the edits\' times against the 100 ms target and the projection\'s printed (CPU, best of seven after a warm-up; the maintainer\'s decision of 13 Nov 2026) (timed)', () => {
  const M = stress(), memos = {}, draw = m => mapContext(m, { memos }).buildView('all').markup;
  assert.equal(M.edges.length, 60); assert.equal(layout(M, 'all').nodes.filter(n => n.shape === 'part').length, 30);
  const flow = k => apply(M, [{ op: 'set', id: 'c1', path: ['props', 'itemFlow'], value: { item: 'Flow' + 'x'.repeat(k + 1), direction: 'to-from' } }]);
  const add = k => apply(M, T.edits.add(M, M.views[0], T.elements[0], `extra${k} : Type1`, null));
  draw(M); draw(flow(20)); draw(add(20)); // the warm-up
  const runs = Array.from({ length: 7 }, (_, k) => { const was = memos.all.runs, f = flow(k), a = add(k);
    const r = { full: cpu(() => mapContext(M).buildView('all')), flow: cpu(() => draw(f)), add: cpu(() => draw(a)), proj: cpu(() => SYS_AS_UML(M, M.views[0])) };
    assert.equal(memos.all.runs, was + 2, 'each edit lays the view out again'); return r; });
  const best = k => Math.min(...runs.map(r => r[k]));
  for (const k of ['full', 'flow', 'add']) assert.ok(best(k) < 1000, `${k} ${best(k)} ms`);
  console.log(`# P1 internal block: an item flow set ${best('flow').toFixed(1)} ms, a part added ${best('add').toFixed(1)} ms (target 100 ms), full layout ${best('full').toFixed(1)} ms, the projection ${best('proj').toFixed(2)} ms`);
});

test('the type ships in lib/umlimator-all.js only (risks.md C5)', () => {
  const all = readFileSync(new URL('../lib/umlimator-all.js', import.meta.url), 'utf8'), core = readFileSync(new URL('../lib/umlimator.js', import.meta.url), 'utf8');
  for (const k of ["registerDiagramType('sysml.internal-block'", 'function SYS_IB_GEO(']) { assert.ok(all.includes(k), k); assert.ok(!core.includes(k), k); }
});

test('a part typed by the id of a block with no label takes its ports, with no part-type warning (audit 9)', () => {
  const m = JSON.parse(readFileSync(new URL('./internal-block-minimal.json', import.meta.url), 'utf8'));
  m.edges = []; delete m.nodes.find(n => n.id === 'battery').label; m.nodes[0].members[0].props.valueType = 'battery';
  assert.deepEqual(validate(m), []);
  assert.ok(layout(m, 'v').nodes.some(n => String(n.id).includes('out')));
});

test('audit 15: F2 on a connector with an item flow renames the item it draws, not a label never drawn', () => {
  const v = M18.views.find(x => x.id === VID);
  assert.deepEqual(T.edits.rename(M18, v, 'battery-dock-charge', 'Charge current'), [{ op: 'set', id: 'battery-dock-charge', path: 'props.itemFlow.item', value: 'Charge current' }]);
  assert.ok(T.edits.rename(M18, v, 'battery-dock-charge', ' ').error);
});

test('audit 17: an anonymous part, drawn ": Battery [1]", is said and printed as drawn, and F2 reads that text', () => {
  const m = structuredClone(M18), V = m.views.find(v => v.id === VID); delete mem(m, 'ebike.battery').label; mem(m, 'ebike.battery').props.multiplicity = '1';
  const g = layout(m, VID), n = g.byId['ebike.battery'];
  assert.equal(n.label, ': Battery [1]');
  assert.match(n.aria, /^Part : Battery \[1\], in CargoBike/);
  const said = describe(m, VID);
  assert.doesNotMatch(said, /ebike\.battery/, said); assert.match(said, /Connector from power of : Battery \[1\] to supply of controller/);
  assert.deepEqual(T.rows(m, V, 'ebike.battery'), [': Battery [1]']);
  assert.equal(T.rows(m, V, 'ebike')[0], ': Battery [1]', 'the subject\'s row, no leading space');
  assert.deepEqual(T.edits.rename(m, V, 'ebike.battery', ': Battery [1]'), [], 'Enter unchanged');
  assert.deepEqual(T.edits.rename(m, V, 'ebike.battery', ': Battery [2]'), [{ op: 'set', id: 'ebike.battery', path: 'props.multiplicity', value: '2' }]);
  assert.deepEqual(T.edits.rename(m, V, 'ebike.battery', 'pack : Battery [1]'), [{ op: 'set', id: 'ebike.battery', path: 'label', value: 'pack' }]);
});

test('audit 19: a row keeps its member\'s kind both ways: ref or port taken off is refused, said, as ref or port put on is', () => {
  const V = RICH.views[0], said = (owner, id, text) => T.edits.member(RICH, V, owner, id, text);
  assert.deepEqual(said('ebike', 'ebike.dock', 'dock : Dock [0..1]'), { error: 'A row keeps its member\'s kind: delete dock and add a part row' });
  assert.deepEqual(said('ebike', 'ebike.dock', 'dock2 : Dock [0..1]'), { error: 'A row keeps its member\'s kind: delete dock and add a part row' }, 'a new name with it: refused, not renamed quietly');
  assert.deepEqual(said('dock', 'dock.charge', 'charge : ChargeInterface'), { error: 'A row keeps its member\'s kind: delete charge and add a part row' });
  assert.deepEqual(said('ebike', 'ebike.battery', 'ref battery : Battery'), { error: 'A row keeps its member\'s kind: delete battery and add a ref row' });
  // each row as printed still reads as itself: nothing to say
  for (const [owner, x] of RICH.nodes.flatMap(n => (n.members || []).map(x => [n.id, x])).filter(([, x]) => ['sysml.PartProperty', 'sysml.ReferenceProperty', 'sysml.ValueProperty', 'sysml.Port'].includes(x.type))) {
    const r = said(owner, x.id, T.member.print(x)); assert.ok(Array.isArray(r) && !r.length, `${x.id}: ${JSON.stringify(r)}`); }
  const anon = structuredClone(RICH), p = anon.nodes.flatMap(n => n.members || []).find(x => x.type === 'sysml.Port'); delete p.label; // a port with no name: "port : Type"
  const owner = anon.nodes.find(n => (n.members || []).includes(p)).id;
  assert.doesNotMatch(String(Object(T.edits.member(anon, anon.views[0], owner, p.id, T.member.print(p))).error), /keeps its member's kind/, 'still a port row');
});

test('audit 23: a view\'s own connector (view.edges object) is drawn, named, described, checked and edited as a model one: item flow, no arrowhead', () => {
  const c = M18.edges.find(e => e.id === 'battery-dock-charge'), own = structuredClone(M18);
  own.edges = own.edges.filter(e => e.id !== c.id); own.views[0].edges = M18.edges.map(e => (e.id === c.id ? structuredClone(c) : e.id));
  const pick = g => g.edges.map(e => [e.id, e.type, e.label, e.aria, e.end, e.pts, e.item]);
  assert.deepEqual(pick(layout(own, VID)), pick(layout(M18, VID)), 'the same picture');
  assert.equal(describe(own, VID), describe(M18, VID));
  assert.equal(T.text(own, own.views[0], c.id), T.text(M18, M18.views[0], c.id));
  assert.deepEqual(T.edits.rename(own, own.views[0], c.id, 'ACPower'), [{ op: 'set', id: c.id, path: 'props.itemFlow.item', value: 'ACPower' }], 'F2 renames its item');
  // a bad end: connector-part at its own path, as the model line's at its own
  const j = own.views[0].edges.findIndex(x => typeof x === 'object');
  own.views[0].edges[j].props.ends.from.part = 'nope'; const m = structuredClone(M18); m.edges.find(e => e.id === c.id).props.ends.from.part = 'nope';
  const at = x => validate(x).filter(p => (p.ids || []).includes(c.id)).map(p => [p.rule, p.path]);
  const want = at(m), k = `edges[${M18.edges.indexOf(c)}]`;
  assert.ok(want.some(([r]) => r === 'connector-part'), 'the model line: said');
  assert.deepEqual(at(own), want.map(([r, p]) => [r, p.replace(k, `views[0].edges[${j}]`)]), 'the own line: said alike, at its own path');
});

// audit 26: F2 with only a port kind keyword ("«full»") named the port "«full»", drawn "«full» «full»"; it sets the kind
// and keeps the name
test('audit 26: F2 with only «full» or «proxy» on a port sets its kind and keeps its name', () => {
  // «full» on the port typed by a block, so it breaks no port-kind (one typed by an interface block is refused, audit 45);
  // «proxy» on the example's, typed by an interface block
  const m = JSON.parse(readFileSync(new URL('../examples/ebike-structure.json', import.meta.url), 'utf8')), v = m.views.find(x => x.diagram === 'sysml.internal-block'), D = diagramOf(v);
  const m0 = structuredClone(m); m.nodes.find(n => n.id === 'battery').members.find(x => x.id === 'battery.charge').props.valueType = 'Battery';
  const p = layout(m, v.id).nodes.find(n => n.shape === 'port' && /charge$/.test(n.id));
  for (const t of ['«full»', '«full» ', ' «full»']) assert.deepEqual(D.edits.rename(m, v.id, p.id, t), { commands: [{ op: 'set', id: 'battery.charge', path: 'props.kind', value: 'full' }] }, JSON.stringify(t));
  const m2 = apply(m, D.edits.rename(m, v.id, p.id, '«full»').commands), q = layout(m2, v.id).nodes.find(n => n.id === p.id);
  assert.equal(q.label, '«full» charge'); assert.match(q.aria, /^Full port charge:/);
  assert.deepEqual(D.edits.rename(m2, v.id, p.id, '«full»'), { commands: [] }, 'the kind it has already: nothing');
  assert.deepEqual(D.edits.rename(m0, v.id, p.id, '«proxy» plug').commands.map(c => c.value), ['plug', 'proxy']);
});

// audit 27: F2 with the keyword glued to the name ("«full»charge") or two spaces after it stored the keyword, or a leading
// space, in the port's name; F2 reads the keyword with any spacing, so the name loses it the same way
test('audit 27: F2 with «full» glued to the name or spaced twice sets the kind and stores the bare name', () => {
  // «full» on the port typed by a block, so it breaks no port-kind (one typed by an interface block is refused, audit 45);
  // «proxy» on the example's, typed by an interface block
  const m = JSON.parse(readFileSync(new URL('../examples/ebike-structure.json', import.meta.url), 'utf8')), v = m.views.find(x => x.diagram === 'sysml.internal-block'), D = diagramOf(v);
  const m0 = structuredClone(m); m.nodes.find(n => n.id === 'battery').members.find(x => x.id === 'battery.charge').props.valueType = 'Battery';
  const p = layout(m, v.id).nodes.find(n => n.shape === 'port' && /charge$/.test(n.id));
  for (const t of ['«full»charge', '«full»  charge', ' «full»\tcharge', '«full» charge']) {
    const cs = D.edits.rename(m, v.id, p.id, t).commands;
    assert.deepEqual(cs.find(c => c.path === 'props.kind'), { op: 'set', id: 'battery.charge', path: 'props.kind', value: 'full' }, JSON.stringify(t));
    assert.ok(!cs.some(c => c.path === 'label'), `${JSON.stringify(t)}: the name, charge, kept (${JSON.stringify(cs)})`);
    assert.equal(layout(apply(m, cs), v.id).nodes.find(n => n.id === p.id).label, '«full» charge', JSON.stringify(t));
  }
  assert.deepEqual(D.edits.rename(m0, v.id, p.id, '«proxy»plug').commands.map(c => c.value), ['plug', 'proxy']);
});

test('audit 28: a listed line of another kind is keyed as it is drawn (a dependency, dashed with an open arrow), after the connector', () => {
  const m = { schemaVersion: 2, nodes: ['a', 'b', 'c'].map(id => ({ id, type: 'sysml.PartProperty', label: id.toUpperCase() })),
    edges: [{ id: 'o', type: 'uml.Connector', from: 'a', to: 'b' }, { id: 'x', type: 'uml.Dependency', from: 'b', to: 'c', label: 'uses' }],
    views: [{ id: 'v', diagram: 'sysml.internal-block', nodeIds: ['a', 'b', 'c'], edges: ['o', 'x'] }] };
  const g = layout(m, 'v');
  assert.deepEqual(g.edges.find(e => e.id === 'x').end, { from: 'none', to: 'open', dashed: true });
  assert.deepEqual(g.legend.map(l => /<b>([^<]+)<\/b>/.exec(l)[1]), ['Connector', 'Dependency']);
  assert.match(g.legend[1], /stroke-dasharray="3 2"/); assert.match(g.legend[1], /M17 4L26 8L17 12/);
  assert.deepEqual(layout({ ...m, views: [{ ...m.views[0], edges: ['o'] }] }, 'v').legend.map(l => /<b>([^<]+)<\/b>/.exec(l)[1]), ['Connector']);
});

test('audit 38: connectors between two parts whose types list their ports in opposite orders run parallel, right and down', () => {
  const mk = (conns, dir) => ({ schemaVersion: 2, nodes: [
    { id: 'bike', type: 'sysml.Block', label: 'Bike', members: [{ id: 'bike.a', type: 'sysml.PartProperty', label: 'a', props: { valueType: 'A' } }, { id: 'bike.b', type: 'sysml.PartProperty', label: 'b', props: { valueType: 'B' } }] },
    { id: 'A', type: 'sysml.Block', label: 'A', members: conns.map((_, i) => ({ id: 'A.p' + (i + 1), type: 'sysml.Port', label: 'p' + (i + 1) })) },
    { id: 'B', type: 'sysml.Block', label: 'B', members: conns.map((_, i) => ({ id: 'B.q' + (i + 1), type: 'sysml.Port', label: 'q' + (i + 1) })) }],
  edges: conns.map(([f, t], i) => ({ id: 'c' + i, type: 'sysml.Connector', from: 'A.' + f, to: 'B.' + t, props: { ends: { from: { part: 'bike.a' }, to: { part: 'bike.b' } } } })),
  views: [{ id: 'v', diagram: 'sysml.internal-block', subject: 'bike', nodeIds: ['bike'], direction: dir }] });
  for (const dir of ['right', 'down']) for (const conns of [[['p1', 'q2'], ['p2', 'q1']], [['p1', 'q3'], ['p2', 'q2'], ['p3', 'q1']], [['p1', 'q1'], ['p2', 'q2']], [['p1', 'q2'], ['p2', 'q3'], ['p3', 'q1']]])
    assert.deepEqual(check(mk(conns, dir), 'v').map(p => p.message), [], `${dir} ${JSON.stringify(conns)}`);
});

test('audit 39: two connectors from one port to two ports of one part run parallel, whatever order the model lists them in', () => {
  const P = (id, label) => ({ id, type: 'sysml.Port', label, props: { kind: 'proxy', valueType: 'Pow' } });
  const mk = (conns, dir) => ({ schemaVersion: 2, nodes: [
    { id: 'IF', type: 'sysml.InterfaceBlock', label: 'Pow' },
    { id: 'A', type: 'sysml.Block', label: 'Source', members: [P('A.p', 'p'), P('A.q', 'q')] },
    { id: 'B', type: 'sysml.Block', label: 'Sink', members: [P('B.x', '~x')] },
    { id: 'S', type: 'sysml.Block', label: 'System', members: [{ id: 'S.a', type: 'sysml.PartProperty', label: 'a', props: { valueType: 'Source' } }, { id: 'S.b', type: 'sysml.PartProperty', label: 'b', props: { valueType: 'Sink' } }] }],
  edges: conns.map(([f, t], i) => { const fa = f.startsWith('A'); return { id: 'c' + i, type: 'sysml.Connector', from: f, to: t, props: { ends: { from: { part: fa ? 'S.a' : 'S.b' }, to: { part: fa ? 'S.b' : 'S.a' } } } }; }),
  views: [{ id: 'v', diagram: 'sysml.internal-block', subject: 'S', nodeIds: ['S'], direction: dir }] });
  for (const dir of ['right', 'down']) for (const conns of [[['B.x', 'A.q'], ['B.x', 'A.p']], [['B.x', 'A.p'], ['B.x', 'A.q']], [['A.q', 'B.x'], ['A.p', 'B.x']], [['A.p', 'B.x'], ['A.q', 'B.x']]])
    assert.deepEqual(check(mk(conns, dir), 'v').map(p => p.message), [], `${dir} ${JSON.stringify(conns)}`);
});

// audit 40: an empty or nameless Reference or Value (palette entry or member row) was refused as 'A part is name : Type
// [multiplicity]', the composite's words for a part; each is said of what is being added
test('audit 40: the palette and the member rows refuse a nameless reference or value in its own words, a part in a part\'s', () => {
  const m = structuredClone(M18), v = m.views[0], entry = l => T.elements.find(e => e.label === l);
  for (const [l, w] of [['Part', 'part'], ['Reference', 'reference'], ['Value', 'value']]) for (const text of ['', '[2]', ': Real'])
    if (text !== ': Real' || l !== 'Part') {
      const r = T.edits.add(m, v, entry(l), text, { sel: [v.subject] });
      if (text === ': Real') { assert.ok(!r || !r.error, `${l} ": Real" is a nameless typed one`); continue; }
      assert.deepEqual(r, { error: `A ${w} is name : Type [multiplicity]` }, `${l} ${JSON.stringify(text)}`); }
  // the member rows: a ref row with no name, a reference's row edited to no name, a value's
  const k = apply(m, [{ op: 'add', element: { id: 'ebike.soc', type: 'sysml.ValueProperty', label: 'soc', props: { valueType: 'Real' } }, owner: 'ebike' }]);
  assert.deepEqual(T.edits.member(k, v, 'ebike', null, 'ref [2]'), { error: 'A reference is name : Type [multiplicity]' });
  assert.deepEqual(T.edits.member(k, v, 'ebike', 'ebike.dock', 'ref [2]'), { error: 'A reference is name : Type [multiplicity]' });
  assert.deepEqual(T.edits.member(k, v, 'ebike', 'ebike.soc', '[2]'), { error: 'A value is name : Type [multiplicity]' });
  assert.deepEqual(T.edits.member(k, v, 'ebike', null, '[2]'), { error: 'A part is name : Type [multiplicity]' });
});

test('audit 41: Add refuses a port, a reference or a value in SysML\'s words: a block, the subject or a part, never a class, a component or a part for a reference', () => {
  const m = JSON.parse(readFileSync(new URL('../examples/ebike-structure.json', import.meta.url))), v = m.views[0], S = node(m, v.subject), part = S.members.find(x => x.id === 'ebike.battery');
  const m1 = structuredClone(m); delete mem(m1, part.id).props.valueType;
  assert.deepEqual(T.edits.add(m1, m1.views[0], { type: 'sysml.Port' }, 'p', { sel: [part.id] }), { error: 'battery has no type: type it as a block to add a port to' });
  const m2 = structuredClone(m); mem(m2, part.id).props.valueType = 'Nope';
  assert.deepEqual(T.edits.add(m2, m2.views[0], { type: 'sysml.Port' }, 'p', { sel: [part.id] }), { error: 'battery\'s type, "Nope", names no one block to add a port to' });
  assert.deepEqual(T.edits.add(m, v, { type: 'sysml.Port' }, 'p', { sel: [] }), { error: 'Select the subject or a part to add a port to' });
  const m3 = structuredClone(m); m3.views[0].subject = 'no-such-block';
  assert.deepEqual(T.edits.add(m3, m3.views[0], { type: 'sysml.ReferenceProperty' }, 'r', { sel: [] }), { error: 'This view has no subject to add a reference to' });
  assert.deepEqual(T.edits.add(m3, m3.views[0], { type: 'sysml.ValueProperty' }, 'r', { sel: [] }), { error: 'This view has no subject to add a value to' });
  assert.deepEqual(T.edits.add(m3, m3.views[0], { type: 'sysml.PartProperty' }, 'r', { sel: [] }), { error: 'This view has no subject to add a part to' });
  assert.ok(Array.isArray(T.edits.add(m, v, { type: 'sysml.Port' }, 'p', { sel: [v.subject] })), 'a port on the subject still goes in');
});

// audit 60: in the gallery's internal block view laid out down (a copy in tests/fixtures/), Alt + Down twice on the battery (as
// src/canvas/edit.js steps it: a down view's column grows) left the fanned battery-controller bus turning on the track the
// controller-cargo box line takes from its port on the same side, and the two shared a line
test('audit 60: the gallery\'s battery stepped twice, laid out down, shares no line', () => {
  const g = JSON.parse(readFileSync(new URL('fixtures/sysml-internal-block.json', import.meta.url))), vid = 'inside-ebike', v = g.views.find(x => x.id === vid);
  for (let s = 1; s <= 2; s++) { const n = layout(g, vid).byId['ebike.battery']; v.layout = { ...(v.layout || {}), 'ebike.battery': [n.col + 1, n.row] };
    assert.deepEqual(check(g, vid).map(p => p.message).filter(x => !/ cross$/.test(x)), [], `step ${s}`); }
});

// audit 61: one pin of a part (Alt + arrow on the canvas) left a connector's item flow label on two connectors: pinsClear weighs a
// label on a line as check() does, past what the view says with no pin
test('audit 61: one pin of a part leaves no item flow label on a connector', () => {
  for (const [f, vid, id, q] of [['sysml-internal-block', 'inside-ebike', 'ebike.frontLight', [2, 0]], ['integration', 'inside-emoped', 'emoped.battery', [1, 1.5]]]) {
    const g = JSON.parse(readFileSync(new URL(`fixtures/${f}.json`, import.meta.url))), m = apply(g, [{ op: 'set', view: vid, path: ['layout', id], value: q }]);
    assert.deepEqual(check(m, vid).map(p => p.message).filter(x => !/ cross$/.test(x)), [], `${f} ${id}`); }
});

// audit 76: the composite geometry laid the frame's box out for UML's title (the block's name), and the router kept lines clear of
// that, not of SysML's header the frame draws: after one Alt + Right on the controller's drive port, its line to the motor ran
// out over the frame and down through the header. The box is laid out for the header now; every port of its views,
// moved by one Alt + arrow each way, right and down, leaves no line through it
test('audit 76: no line crosses the frame\'s SysML header after one Alt + arrow on any port, right and down', () => {
  const E = JSON.parse(readFileSync(new URL('fixtures/sysml-internal-block.json', import.meta.url)));
  let edits = 0;
  for (const v of E.views) for (const dir of ['right', 'down']) {
    const m0 = structuredClone(E), v0 = m0.views.find(x => x.id === v.id); v0.direction = dir; const g0 = layout(m0, v.id);
    for (const n of g0.nodes.filter(x => x.shape === 'port')) for (const by of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const r = T.edits.moveTo(m0, v0, n.id, { by, geo: g0 }), c = r && (Array.isArray(r) ? r : r.commands); if (!c || !c.length) continue;
      const m = apply(m0, c); edits++;
      assert.deepEqual(check(m, v.id).filter(p => / header crossed by /.test(p.message)).map(p => p.message), [], `${v.id} ${dir}: ${n.id} ${by}`); }
  }
  assert.ok(edits > 40, String(edits));
});

// audit 78: the header room of audit 76 counted only ports with lines: a port with no line moved to the frame's top by Alt + Up
// sat on the SysML tag, a frame of no part (its card) and one with parts alike. Each port on the top now sits right of the tag
// and within the frame, the frame growing for it, one to three ports, right and down
const tagEnd78 = f => f.x + textW(String(f.title), 11) + 14; // the pentagon tag as frameTag draws it (src/uml/frame.js)
const topClear78 = (g, owner, k) => { const F = g.families.find(f => f.shape === 'sysml-frame'), top = g.nodes.filter(n => n.owner === owner && n.side === 'T').sort((a, b) => a.x - b.x);
  top.forEach((n, i) => { assert.ok(n.x > tagEnd78(F), `${k}: ${n.id} at ${n.x}, the tag ends at ${tagEnd78(F)}`); assert.ok(n.x + n.w <= F.x + F.w, `${k}: ${n.id} past the frame's end`);
    if (i) assert.ok(n.x >= top[i - 1].x + top[i - 1].w, `${k}: ${n.id} over ${top[i - 1].id}`); });
  return top.length; };
test('audit 78: a port with no line on the frame\'s top sits right of the SysML header, the frame growing for it, right and down', () => {
  let seen = 0;
  for (const dir of ['right', 'down']) for (const parts of [0, 1]) for (const n of [1, 2, 3]) {
    const ports = Array.from({ length: n }, (_, i) => ({ id: `bp.p${i}`, type: 'sysml.Port', label: `port${i}` }));
    const m0 = { schemaVersion: 2, nodes: [{ id: 'cell', type: 'sysml.Block', label: 'Cell' }, { id: 'bp', type: 'sysml.Block', label: 'BatteryPack',
      members: [...(parts ? [{ id: 'bp.c', type: 'sysml.PartProperty', label: 'c', props: { type: 'cell' } }] : []), ...ports] }],
    views: [{ id: 'v', diagram: 'sysml.internal-block', title: 'Inside the battery pack', subject: 'bp', nodeIds: ['bp', 'cell'], direction: dir }] };
    // each port by Alt + Up, one after another, as the page moves them
    let m = m0; for (const p of ports) { const r = T.edits.moveTo(m, m.views[0], p.id, { by: [0, -1], geo: layout(m, 'v') }); m = run(m, r); }
    seen += topClear78(layout(m, 'v'), 'bp', `${dir}, ${parts} part, ${n} ports`); }
  // the stress file's frame of ports only, each port by Alt + Up
  const S = JSON.parse(readFileSync(new URL('internal-block-stress.json', import.meta.url)));
  for (const dir of ['right', 'down']) { const m0 = structuredClone(S), v0 = m0.views.find(v => v.id === 'ec-ports-only'); v0.direction = dir; const g0 = layout(m0, v0.id);
    for (const p of g0.nodes.filter(x => x.owner === 'ec-bare')) { const r = T.edits.moveTo(m0, v0, p.id, { by: [0, -1], geo: g0 }), c = r && (Array.isArray(r) ? r : r.commands); if (!c || !c.length) continue;
      seen += topClear78(layout(apply(m0, c), v0.id), 'ec-bare', `ec-ports-only ${dir}: ${p.id}`); } }
  assert.ok(seen >= 2 * 2 * 6 + 4, String(seen));
});

test('internal connectors stay inside the SysML internal-block frame including stress edge-cases', () => {
  const m = { schemaVersion: 2, root: 'v',
    nodes: [
      { id: 'sub', type: 'sysml.Block', label: 'Sub', members: [
        { id: 'sub.v0', type: 'sysml.PartProperty', label: 'v0', props: { valueType: 'V0' } },
        { id: 'sub.v1', type: 'sysml.PartProperty', label: 'v1', props: { valueType: 'V1' } },
        { id: 'sub.c0', type: 'sysml.PartProperty', label: 'c0', props: { valueType: 'Eq0' } },
        { id: 'sub.c1', type: 'sysml.PartProperty', label: 'c1', props: { valueType: 'Eq1' } },
      ] },
      { id: 'v0', type: 'sysml.Block', label: 'V0', members: [{ id: 'v0.p', type: 'sysml.Port', label: 'p' }] },
      { id: 'v1', type: 'sysml.Block', label: 'V1', members: [{ id: 'v1.p', type: 'sysml.Port', label: 'p' }] },
      { id: 'eq0', type: 'sysml.Block', label: 'Eq0', members: [
        { id: 'eq0.x', type: 'sysml.Port', label: 'x' },
        { id: 'eq0.y', type: 'sysml.Port', label: 'y' },
      ] },
      { id: 'eq1', type: 'sysml.Block', label: 'Eq1', members: [
        { id: 'eq1.w', type: 'sysml.Port', label: 'w' },
        { id: 'eq1.z', type: 'sysml.Port', label: 'z' },
      ] },
    ],
    edges: [
      { id: 'b0', type: 'sysml.Connector', from: 'v1.p', to: 'eq1.w', props: { ends: { from: { part: 'sub.v1' }, to: { part: 'sub.c1' } } } },
      { id: 'b1', type: 'sysml.Connector', from: 'eq1.w', to: 'eq0.x', props: { ends: { from: { part: 'sub.c1' }, to: { part: 'sub.c0' } } } },
      { id: 'b2', type: 'sysml.Connector', from: 'eq1.z', to: 'eq0.y', props: { ends: { from: { part: 'sub.c1' }, to: { part: 'sub.c0' } } } },
      { id: 'b3', type: 'sysml.Connector', from: 'v0.p', to: 'eq1.z', props: { ends: { from: { part: 'sub.v0' }, to: { part: 'sub.c1' } } } },
    ],
    views: [{ id: 'v', diagram: 'sysml.internal-block', title: 'IBD', subject: 'sub', nodeIds: ['sub'] }] };
  for (const dir of ['down', 'right']) {
    const c = structuredClone(m); c.views[0].direction = dir;
    const g = layout(c, 'v'), f = g.families.find(x => x.shape === 'sysml-frame');
    const bad = g.edges.filter(e => e.pts.some(p => p[0] < f.x - 0.5 || p[0] > f.x + f.w + 0.5 || p[1] < f.y - 0.5 || p[1] > f.y + f.h + 0.5));
    assert.deepEqual(bad.map(e => [e.id, e.pts]), [], `${dir}: frame=[${f.x},${f.y},${f.w},${f.h}]`);
  }
  const S = JSON.parse(readFileSync(new URL('internal-block-stress.json', import.meta.url)));
  for (const dir of ['down', 'right']) {
    const s = structuredClone(S), v = s.views.find(x => x.id === 'edge-cases'); v.direction = dir;
    const g = layout(s, 'edge-cases'), f = g.families.find(x => x.id === v.subject);
    const bad = g.edges.filter(e => e.pts.some(p => p[0] < f.x - 0.5 || p[0] > f.x + f.w + 0.5 || p[1] < f.y - 0.5 || p[1] > f.y + f.h + 0.5));
    assert.deepEqual(bad.map(e => [e.id, e.pts]), [], `stress edge-cases ${dir}`);
  }
});

test('portless value property wired to two ports on one part routes with zero crossings, right and down', () => {
  for (const dir of ['right', 'down']) {
    const m = { schemaVersion: 2, root: 'v',
      nodes: [
        { id: 'sub', type: 'sysml.Block', label: 'Sub', members: [
          { id: 'sub.v1', type: 'sysml.ValueProperty', label: 'v1', props: { valueType: 'V1' } },
          { id: 'sub.b', type: 'sysml.PartProperty', label: 'b', props: { valueType: 'B' } },
        ] },
        { id: 'b', type: 'sysml.Block', label: 'B', members: [
          { id: 'b.x', type: 'sysml.Port', label: 'x' },
          { id: 'b.y', type: 'sysml.Port', label: 'y' },
        ] },
      ],
      edges: [
        { id: 'c1', type: 'sysml.Connector', from: 'sub.v1', to: 'b.y', props: { ends: { to: { part: 'sub.b' } } } },
        { id: 'c2', type: 'sysml.Connector', from: 'sub.v1', to: 'b.x', props: { ends: { to: { part: 'sub.b' } } } },
      ],
      views: [{ id: 'v', diagram: 'sysml.internal-block', title: 'IBD', direction: dir, subject: 'sub', nodeIds: ['sub', 'sub.v1', 'sub.b'] }] };
    assert.deepEqual(check(m, 'v').map(p => p.message), [], dir);
  }
});

test('audit 83 [18]: IBD describe() matches layout aria order across partless subjects, extra blocks, comments, and diffMarks', () => {
  const fromGeo = (m, vid) => {
    const v = m.views.find(x => x.id === vid), g = SYS_IB_GEO({ model: m, view: v, pos: v.layout || {}, memo: {} });
    const lines = new Set(g.edges.map(e => e.id)), said = new Map([...g.families, ...g.nodes, ...g.edges].map(x => [x.id, x.aria]));
    const ids = g.order.filter(id => said.has(id));
    return [`${v.title || v.id}: an internal block diagram of ${ids.filter(id => !lines.has(id)).length} ${ids.filter(id => !lines.has(id)).length === 1 ? 'element' : 'elements'} and ${ids.filter(id => lines.has(id)).length} ${ids.filter(id => lines.has(id)).length === 1 ? 'line' : 'lines'}.`,
      ...ids.map(id => said.get(id) + '.')].join('\n');
  };
  assert.equal(describe(RICH, VID), fromGeo(RICH, VID));
  const bare = {
    schemaVersion: 2,
    nodes: [
      { id: 's', type: 'sysml.Block', label: 'Bare', members: [{ id: 's.p', type: 'sysml.Port', label: 'p', props: { kind: 'proxy', valueType: 'I' } }] },
      { id: 'I', type: 'sysml.InterfaceBlock', label: 'I', members: [{ id: 'I.f', type: 'sysml.FlowProperty', label: 'f', props: { direction: 'in' } }] },
      { id: 'other', type: 'sysml.Block', label: 'Other' },
      { id: 'note', type: 'uml.Comment', label: 'check' },
    ],
    edges: [{ id: 'cl', type: 'uml.CommentLink', from: 'note', to: 'other' }],
    views: [{ id: 'v', title: 'Bare', diagram: 'sysml.internal-block', subject: 's', nodeIds: ['s', 'other', 'note'] }],
  };
  assert.equal(describe(bare, 'v'), fromGeo(bare, 'v'));
  const dm = structuredClone(RICH);
  dm.views[0].diffMarks = { marks: { 'ebike.battery->dock.charge': 'removed' } };
  assert.equal(T.describe(dm, VID), fromGeo(dm, VID));
  assert.equal(describe(dm, VID), fromGeo(RICH, VID));
});

test('audit 83 [18]: IBD describe(), layout(), validate(), and tablesOf() scale near-linearly on port-bearing models (timed)', () => {
  const mkIbd = (n, withPorts = true, withEdges = true) => ({
    schemaVersion: 2,
    id: 'm',
    title: 'm',
    nodes: [
      { id: 's', type: 'sysml.Block', label: 'S', members: Array.from({ length: n }, (_, i) => ({ id: `p${i}`, type: 'sysml.PartProperty', label: `p${i}`, props: { valueType: 'B' } })) },
      { id: 'b', type: 'sysml.Block', label: 'B', members: withPorts ? [{ id: 'pa', type: 'sysml.Port', label: 'a', props: { kind: 'proxy', valueType: 'Sig' } }, { id: 'pb', type: 'sysml.Port', label: 'b', props: { kind: 'proxy', valueType: '~Sig' } }] : [] },
      { id: 'sig', type: 'sysml.InterfaceBlock', label: 'Sig', members: [{ id: 'sf', type: 'sysml.FlowProperty', label: 'f', props: { direction: 'out' } }] },
    ],
    edges: withEdges ? Array.from({ length: n - 1 }, (_, i) => ({
      id: `c${i}`, type: 'sysml.Connector', from: withPorts ? 'pa' : `p${i}`, to: withPorts ? 'pb' : `p${i + 1}`,
      ...(withPorts ? { props: { ends: { from: { part: `p${i}` }, to: { part: `p${i + 1}` } }, itemFlow: { item: 'Sig', direction: 'from-to' } } } : {}),
    })) : [],
    views: [{ id: 'v', title: 'V', diagram: 'sysml.internal-block', subject: 's', nodeIds: ['s'] }],
  });
  const interleavedMed = (mkQ, mkF, fn, runs = 3) => {
    const q = mkQ(), f = mkF();
    fn(q); fn(f);
    const tq = [], tf = [];
    let outF;
    for (let i = 0; i < runs; i++) {
      let t = performance.now(); outF = fn(f); tf.push(performance.now() - t);
      t = performance.now(); fn(q); tq.push(performance.now() - t);
    }
    const med = a => [...a].sort((x, y) => x - y)[a.length >> 1];
    const mq = med(tq), mf = med(tf);
    return [mq, mf, mf / Math.max(mq, 0.5), outF];
  };
  const [dq, df, dRatio, dOut] = interleavedMed(() => mkIbd(300), () => mkIbd(1200), m => describe(m, 'v'), 5);
  assert.ok(dOut.split('\n').length > 3600);
  assert.ok(dRatio <= 8, `IBD describe 300->1200: ${dq.toFixed(2)}ms -> ${df.toFixed(2)}ms (${dRatio.toFixed(2)}x)`);

  const [vq, vf, vRatio, vOut] = interleavedMed(() => mkIbd(1000), () => mkIbd(4000), m => validate(m), 5);
  assert.deepEqual(vOut, []);
  assert.ok(vRatio <= 8, `IBD validate 1000->4000: ${vq.toFixed(2)}ms -> ${vf.toFixed(2)}ms (${vRatio.toFixed(2)}x)`);

  const [lq, lf, lRatio, lOut] = interleavedMed(() => mkIbd(400, true, false), () => mkIbd(1600, true, false), m => layout(m, 'v'), 3);
  assert.equal(lOut.nodes.filter(n => n.shape === 'port').length, 3200);
  assert.ok(lRatio <= 8, `IBD layout noEdge withPorts 400->1600: ${lq.toFixed(2)}ms -> ${lf.toFixed(2)}ms (${lRatio.toFixed(2)}x)`);
  assert.equal(layout(mkIbd(200, true, true), 'v').edges.length, 199);

  const runTables = m => {
    const ctx = mapContext(m), v = ctx.V.v;
    const es = m.edges.map(e => ({ _id: e.id, id: e.id, from: e.props.ends.from.part, to: e.props.ends.to.part, wk: 'calls' }));
    return tablesOf(ctx, v, { nodes: [{ id: 's', label: 'S' }], edges: es });
  };
  const [tq, tf, tRatio, tOut] = interleavedMed(() => mkIbd(300), () => mkIbd(1200), runTables, 3);
  assert.equal(tOut[1].rows.length, 1199);
  assert.ok(tRatio <= 8, `IBD tablesOf 300->1200: ${tq.toFixed(2)}ms -> ${tf.toFixed(2)}ms (${tRatio.toFixed(2)}x)`);
});

test('audit 90 [12]: sysml.internal-block edits.owner, owners, and add(box) refuse reparenting into the subject frame or boxed members', async () => {
  const { execFileSync } = await import('node:child_process');
  const { resolve } = await import('node:path');
  await import('../src/typed/edit.js');
  const { typedEditor } = await import('../src/canvas/edit.js');
  const m = structuredClone(RICH);
  node(m, 'ebike').members.push({ id: 'ebike.val', type: 'sysml.ValueProperty', label: 'mass', props: { valueType: 'Mass' } });
  m.nodes.push(
    { id: 'prof', type: 'uml.Profile', label: 'P' },
    { id: 'st', type: 'uml.Stereotype', label: 'hw', parent: 'prof' },
    { id: 'other', type: 'sysml.Block', label: 'Other' },
    { id: 'pkg', type: 'uml.Package', label: 'Pkg' },
    { id: 'cmt', type: 'uml.Comment', label: 'note' },
    { id: 'cmtBad', type: 'uml.Comment', label: 'bad', parent: 'ebike' },
  );
  const v = m.views[0];
  v.nodeIds.push('other', 'pkg', 'cmt', 'cmtBad');
  v.nodes = [{ id: 'viewCmt', type: 'uml.Comment', label: 'viewNote' }];
  v.nodeIds.push('viewCmt');

  // owners() returns null for unparented nodes/edges, [] for parented nodes (to allow none), profiles for stereotypes
  assert.equal(typeof T.owners, 'function');
  assert.equal(T.owners(m, node(m, 'cmt'), v), null);
  assert.deepEqual(T.owners(m, node(m, 'cmtBad'), v), []);
  assert.deepEqual(T.owners(m, node(m, 'st'), v), [{ id: 'prof', label: 'P' }]);
  assert.equal(T.owners(m, m.edges[0], v), null);

  // edits.owner refuses subject frame, boxed members/ports, other top-level nodes, unknown ids, member/line reparents
  for (const [vidArg, name] of [[v, 'viewObj'], [VID, 'viewId'], [undefined, 'noView']]) {
    for (const box of ['ebike', 'ebike.battery', 'ebike.dock', 'ebike.val', 'ebike.plug', 'ebike.battery->battery.charge', 'other', 'pkg']) {
      assert.match(T.edits.owner(m, vidArg, 'cmt', box)?.error || '', /cannot be owned by/, `${name}: cmt -> ${box}`);
    }
    assert.match(T.edits.owner(m, vidArg, 'other', 'ebike')?.error || '', /cannot be owned by/, `${name}: other -> ebike`);
    assert.match(T.edits.owner(m, vidArg, 'ebike', 'other')?.error || '', /cannot be owned by/, `${name}: ebike -> other`);
    assert.match(T.edits.owner(m, vidArg, 'pkg', 'ebike')?.error || '', /cannot be owned by/, `${name}: pkg -> ebike`);
    assert.match(T.edits.owner(m, vidArg, 'cmt', 'noSuch')?.error || '', /^No owner /, `${name}: noSuch`);
    assert.match(T.edits.owner(m, vidArg, 'ebike.battery', 'ebike')?.error || '', /move/, `${name}: member`);
    assert.match(T.edits.owner(m, vidArg, 'ebike.battery->battery.charge', 'ebike')?.error || '', /move/, `${name}: port`);
    assert.match(T.edits.owner(m, vidArg, m.edges[0].id, 'ebike')?.error || '', /line/, `${name}: edge`);
    assert.match(T.edits.owner(m, vidArg, 'st', 'ebike')?.error || '', /profile/, `${name}: st -> ebike`);
    assert.match(T.edits.owner(m, vidArg, 'st', null)?.error || '', /profile/, `${name}: st -> null`);
    assert.equal(T.edits.owner(m, vidArg, 'st', 'prof'), null, `${name}: st -> prof`);
    assert.equal(T.edits.owner(m, vidArg, 'cmtBad', null), null, `${name}: clear malformed parent`);
  }
  assert.match(T.edits.owner(m, v, 'viewCmt', 'ebike')?.error || '', /cannot be owned by/);
  assert.match(T.edits.owner(m, v, 'viewCmt', 'ebike.battery')?.error || '', /cannot be owned by/);

  // edits.add with at.box allows subject, refuses member boxes for properties, allows port on subject/part
  const E = l => T.elements.find(e => e.label === l);
  assert.ok(Array.isArray(T.edits.add(m, v, E('Part'), 'spare : Battery', { box: 'ebike' })));
  assert.match(T.edits.add(m, v, E('Part'), 'spare : Battery', { box: 'ebike.battery' })?.error || '', /^Parts belong in CargoBike/);
  assert.match(T.edits.add(m, v, E('Reference'), 'r2 : Dock', { box: 'ebike.battery' })?.error || '', /^References belong in CargoBike/);
  assert.match(T.edits.add(m, v, E('Value'), 'v2 : Mass', { box: 'ebike.battery' })?.error || '', /^Values belong in CargoBike/);
  assert.equal(T.edits.add(m, v, E('Port'), 'p2', { sel: ['ebike.battery'], box: 'ebike.battery' }).commands[0].owner, 'battery');

  // typedEditor: Properties panel Owner field & canvas drop guard
  const makeEl = tag => ({
    tagName: tag.toUpperCase(), _html: '', children: [], dataset: {}, style: {}, hidden: false,
    setAttribute() {}, removeAttribute() {}, addEventListener() {}, removeEventListener() {},
    appendChild(c) { this.children.push(c); return c; }, remove() {},
    querySelector(s) { const k = s.match(/^\.([\w-]+)$/); return k ? this.children.find(c => (c.className || '').split(/\s+/).includes(k[1])) || null : null; },
    querySelectorAll: () => [], contains: () => false,
    set innerHTML(h) { this._html = h; if (tag === 'aside') for (const [, cls] of h.matchAll(/<section class="([^"]+)"/g)) { const sec = makeEl('section'); sec.className = cls; this.children.push(sec); } },
    get innerHTML() { return this._html; },
  });
  const prevDoc = globalThis.document;
  globalThis.document = { createElement: makeEl };
  try {
    const propsHtmlFor = selId => {
      const host = makeEl('div'), st = makeEl('div'); host.appendChild(st);
      typedEditor({
        root: host, stage: st, can: () => true, model: () => m, view: () => VID,
        sel: () => ({ type: 'node', id: selId, view: VID }), picked: () => [{ type: 'node', id: selId, view: VID }],
        geo: () => layout(m, VID), cam: () => ({ s: { cx: 0, cy: 0, k: 1 } }), toWorld: (x, y) => [x, y],
        emit() {}, status() {}, say() {}, drawn: () => true, touch() {},
      }).mount();
      return host.querySelector('.um-editor')?.querySelector('.um-props')?.innerHTML || '';
    };
    assert.doesNotMatch(propsHtmlFor('cmt'), /data-owner/);
    assert.match(propsHtmlFor('cmtBad'), /<select data-f="owner" data-owner>.*<option value="">none<\/option>.*<option value="ebike" selected>CargoBike<\/option>/);
    assert.match(propsHtmlFor('st'), /<select data-f="owner" data-owner>.*<option value="prof" selected>P<\/option>/);

    const host = makeEl('div'), st = makeEl('div'); host.appendChild(st);
    const emitted = [], statuses = [];
    const ed = typedEditor({
      root: host, stage: st, can: () => true, model: () => m, view: () => VID,
      sel: () => null, picked: () => [], geo: () => layout(m, VID),
      cam: () => ({ s: { cx: 0, cy: 0, k: 1 } }), toWorld: (x, y) => [x, y],
      emit: c => emitted.push(...c), status: s => statuses.push(s), say() {}, drawn: () => true, touch() {},
    });
    assert.equal(ed.drop({ id: 'cmt', col: 0, row: 0, y: 0, h: 40 }, { col: 1, row: 1, x: 50, y: 50 }, 'ebike', null), false);
    assert.deepEqual(emitted, []);
    assert.match(statuses.at(-1) || '', /cannot be owned by/);
  } finally {
    globalThis.document = prevDoc;
  }

  // umlimator_edit.mjs integration: refuses illegal add_card/move_to_box, allows valid Part/Port add_card and clearing malformed parent
  const edit = steps => JSON.parse(execFileSync(process.execPath, [resolve('umlimator_edit.mjs')], { input: JSON.stringify({ model: m, steps }), encoding: 'utf8' }));
  for (const box of ['ebike', 'ebike.battery', 'ebike.val', 'other']) {
    assert.match(edit([{ tool: 'add_card', view: VID, type: 'uml.Comment', label: 'noteBox', box }]).error || '', /cannot be owned by/, `add Comment -> ${box}`);
    assert.match(edit([{ tool: 'move_to_box', view: VID, id: 'cmt', box }]).error || '', /cannot be owned by/, `move cmt -> ${box}`);
  }
  assert.match(edit([{ tool: 'add_card', view: VID, type: 'Part', label: 'spare : Battery', box: 'ebike.battery' }]).error || '', /Parts belong in CargoBike/);
  assert.match(edit([{ tool: 'add_card', view: VID, type: 'Reference', label: 'r2 : Dock', box: 'ebike.battery' }]).error || '', /References belong in CargoBike/);
  assert.match(edit([{ tool: 'add_card', view: VID, type: 'Value', label: 'v2 : Mass', box: 'ebike.battery' }]).error || '', /Values belong in CargoBike/);
  assert.match(edit([{ tool: 'move_to_box', view: VID, id: 'pkg', box: 'ebike' }]).error || '', /cannot be owned by/);
  const cleared = edit([{ tool: 'move_to_box', view: VID, id: 'cmtBad', box: null }]);
  assert.equal(cleared.error, undefined, cleared.error);
  assert.equal(node(cleared.model, 'cmtBad').parent, undefined);
  const okPart = edit([{ tool: 'add_card', view: VID, type: 'Part', label: 'spare : Battery', box: 'ebike' }]);
  assert.equal(okPart.error, undefined, okPart.error);
  assert.equal(mem(okPart.model, 'ebike.spare')?.type, 'sysml.PartProperty');
  assert.deepEqual(errors(okPart.model), []);
  const okPort = edit([{ tool: 'add_card', view: VID, type: 'Port', label: 'aux', box: 'ebike.battery' }]);
  assert.equal(okPort.error, undefined, okPort.error);
  assert.equal(mem(okPort.model, 'battery.aux')?.type, 'sysml.Port');
  assert.deepEqual(errors(okPort.model), []);
});

test('audit 91 [15]: clearing itemFlow in Properties panel or set_field removes props.itemFlow cleanly without item-flow warning', async () => {
  const { execFileSync } = await import('node:child_process');
  const { resolve } = await import('node:path');
  await import('../src/typed/edit.js');
  const { typedEditor } = await import('../src/canvas/edit.js');

  const base = JSON.parse(readFileSync(new URL('fixtures/sysml-internal-block.json', import.meta.url), 'utf8'));
  const edgeOf = (m, id = 'dock-charges-battery') => m.edges.find(e => e.id === id);
  const fieldCmd = (m, path, val) => T.edits.field(m, m.views[0], 'dock-charges-battery', path, val)
    ?? [{ op: 'set', id: 'dock-charges-battery', path: typeof path === 'string' ? path.split('.') : path, value: val === '' ? undefined : val }];

  // 1) Direct edits.field clearing itemFlow.item removes props.itemFlow while preserving ends, stereotypes, and label
  const labelled = structuredClone(base);
  edgeOf(labelled).label = 'ChargeLink';
  edgeOf(labelled).props.stereotypes = ['flow'];
  for (const val of [undefined, null, '', '   ']) {
    for (const path of ['props.itemFlow.item', ['props', 'itemFlow', 'item'], 'props.itemFlow']) {
      const after = apply(labelled, fieldCmd(labelled, path, val));
      assert.equal(edgeOf(after).props.itemFlow, undefined, `${JSON.stringify(path)} = ${JSON.stringify(val)}`);
      assert.deepEqual(edgeOf(after).props.ends, edgeOf(labelled).props.ends);
      assert.deepEqual(edgeOf(after).props.stereotypes, ['flow']);
      assert.equal(edgeOf(after).label, 'ChargeLink');
      assert.deepEqual(validate(after).filter(p => p.rule === 'item-flow'), []);
      assert.equal(T.text(after, after.views[0], 'dock-charges-battery'), null);
      assert.equal(layout(after, VID).edges.find(e => e.id === 'dock-charges-battery').item, undefined);
      assert.deepEqual(T.edits.rename(after, after.views[0], 'dock-charges-battery', 'AuxLink'), [{ op: 'set', id: 'dock-charges-battery', path: 'label', value: 'AuxLink' }]);
    }
  }

  // 2) Clearing direction when a non-empty item remains drops only direction; clearing direction with no non-empty item removes props.itemFlow
  const dirOnly = apply(base, fieldCmd(base, 'props.itemFlow.direction', ''));
  assert.deepEqual(edgeOf(dirOnly).props.itemFlow, { item: 'DCPower' });
  assert.deepEqual(validate(dirOnly).map(p => p.rule), ['item-flow']);
  const clearedAfterDir = apply(dirOnly, fieldCmd(dirOnly, 'props.itemFlow.item', ''));
  assert.equal(edgeOf(clearedAfterDir).props.itemFlow, undefined);
  assert.deepEqual(validate(clearedAfterDir).filter(p => p.rule === 'item-flow'), []);

  for (const partial of [{ direction: 'to-from' }, { item: '   ', direction: 'to-from' }, {}, 'bad']) {
    const mPart = structuredClone(base);
    edgeOf(mPart).props.itemFlow = partial;
    const after = apply(mPart, fieldCmd(mPart, ['props', 'itemFlow', 'direction'], undefined));
    assert.equal(edgeOf(after).props.itemFlow, undefined, `partial ${JSON.stringify(partial)}`);
    assert.deepEqual(validate(after).filter(p => p.rule === 'item-flow'), []);
  }

  // 3) Interactive typedEditor Properties panel clearing Item flow (and clearing direction then item) leaves props.itemFlow undefined
  const mk = (tag, attrs = {}) => {
    const ls = {};
    const n = {
      tagName: tag.toUpperCase(), _html: '', children: [], dataset: {}, style: {}, hidden: false, className: attrs.class || '',
      type: attrs.type || '', value: attrs.value ?? '', parentNode: null,
      setAttribute(k, v) { if (k === 'class') n.className = v; else if (k.startsWith('data-')) n.dataset[k.slice(5)] = v; },
      removeAttribute() {}, addEventListener(ev, fn) { (ls[ev] ||= []).push(fn); }, removeEventListener() {},
      dispatch(ev, e = {}) { e.target ||= n; for (let c = n; c; c = c.parentNode) for (const fn of (c._ls?.[ev] || [])) fn(e); },
      _ls: ls, appendChild(x) { x.parentNode = n; n.children.push(x); return x; }, remove() { n.parentNode = null; },
      closest: () => null,
      querySelectorAll(sel) {
        const out = [], walk = cur => {
          for (const c of cur.children) {
            const cls = (c.className || '').split(/\s+/);
            const ok = sel.startsWith('.') ? cls.includes(sel.slice(1))
              : sel.startsWith('[data-key="') ? c.dataset.key === sel.slice(11, -2) : false;
            if (ok) out.push(c);
            walk(c);
          }
        };
        walk(n); return out;
      },
      querySelector(s) { return n.querySelectorAll(s)[0] || null; },
      contains: () => false,
      set innerHTML(h) {
        n._html = h; n.children = [];
        const stack = [n];
        for (const m of String(h).matchAll(/<(\/?)(section|ul|li|label|button|input|select|option|textarea|h3|p|div)\b([^>]*)>/gi)) {
          const [, close, t, raw] = m;
          if (close) { if (stack.length > 1) stack.pop(); continue; }
          const a = {};
          for (const am of raw.matchAll(/([a-zA-Z0-9:-]+)(?:="([^"]*)")?/g)) a[am[1]] = am[2] !== undefined ? am[2].replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&') : '';
          const c = mk(t, a);
          for (const [k, v] of Object.entries(a)) if (k.startsWith('data-')) c.dataset[k.slice(5)] = v;
          if (t.toLowerCase() === 'option' && Object.hasOwn(a, 'selected') && stack.at(-1).tagName === 'SELECT') stack.at(-1).value = a.value ?? '';
          stack.at(-1).appendChild(c);
          if (t.toLowerCase() !== 'input') stack.push(c);
        }
      },
      get innerHTML() { return n._html; },
    };
    return n;
  };
  const runUi = (startModel, actions) => {
    let model = structuredClone(startModel);
    const prevDoc = globalThis.document;
    globalThis.document = { createElement: t => mk(t) };
    try {
      const host = mk('div'), st = mk('div'); host.appendChild(st);
      const ed = typedEditor({
        root: host, stage: st, can: () => true, model: () => model, view: () => VID,
        sel: () => ({ type: 'edge', ids: ['dock-charges-battery'], view: VID }),
        picked: () => [{ type: 'edge', ids: ['dock-charges-battery'], view: VID }],
        geo: () => layout(model, VID), cam: () => ({ s: { cx: 0, cy: 0, k: 1 } }), toWorld: (x, y) => [x, y],
        emit: c => { model = apply(model, c); ed.mount(); return true; }, status() {}, say() {}, drawn: () => true, touch() {},
      });
      ed.mount();
      for (const [key, val] of actions) {
        const el = host.querySelector('.um-props').querySelector(`[data-key="${key}"]`);
        el.value = val;
        el.dispatch('change');
      }
      return { model, html: host.querySelector('.um-props').innerHTML };
    } finally {
      globalThis.document = prevDoc;
    }
  };
  const uiCleared = runUi(base, [['itemFlow.item', '']]);
  assert.equal(edgeOf(uiCleared.model).props.itemFlow, undefined);
  assert.deepEqual(validate(uiCleared.model).filter(p => p.rule === 'item-flow'), []);
  assert.match(uiCleared.html, /value=""[^>]*data-key="itemFlow\.item"/);
  assert.doesNotMatch(uiCleared.html, /<option value="(?:from-to|to-from)" selected>/);

  const uiBoth = runUi(base, [['itemFlow.direction', ''], ['itemFlow.item', '']]);
  assert.equal(edgeOf(uiBoth.model).props.itemFlow, undefined);
  assert.deepEqual(validate(uiBoth.model).filter(p => p.rule === 'item-flow'), []);

  // Creating an item flow from scratch via direction first, then item, still produces valid itemFlow
  const uiNew = runUi(uiCleared.model, [['itemFlow.direction', 'from-to'], ['itemFlow.item', 'Charge']]);
  assert.deepEqual(edgeOf(uiNew.model).props.itemFlow, { direction: 'from-to', item: 'Charge' });
  assert.deepEqual(validate(uiNew.model).filter(p => p.rule === 'item-flow'), []);

  // 4) umlimator_edit.mjs set_field clears model and inline view.edges connectors across path/value forms
  const edit = (model, steps) => JSON.parse(execFileSync(process.execPath, [resolve('umlimator_edit.mjs')], { input: JSON.stringify({ model, steps }), encoding: 'utf8' }));
  for (const steps of [
    [{ tool: 'set_field', view: VID, id: 'dock-charges-battery', path: 'props.itemFlow.item', value: '' }],
    [{ tool: 'set_field', view: VID, id: 'dock-charges-battery', path: 'props.itemFlow.item', value: '   ' }],
    [{ tool: 'set_field', view: VID, id: 'dock-charges-battery', path: 'props.itemFlow.item' }],
    [{ tool: 'set_field', view: VID, id: 'dock-charges-battery', path: 'props.itemFlow.item' }, { tool: 'set_field', view: VID, id: 'dock-charges-battery', path: 'props.itemFlow.direction' }],
    [{ tool: 'set_field', view: VID, id: 'dock-charges-battery', path: 'props.itemFlow.direction' }, { tool: 'set_field', view: VID, id: 'dock-charges-battery', path: 'props.itemFlow.item' }],
  ]) {
    const res = edit(base, steps);
    assert.equal(res.error, undefined, JSON.stringify(steps));
    assert.equal(edgeOf(res.model).props.itemFlow, undefined);
    assert.deepEqual(res.problems.filter(p => p.rule === 'item-flow'), []);
  }

  const mOwn = structuredClone(base);
  mOwn.views[0].edges = [{
    id: 'own-conn', type: 'sysml.Connector', from: 'battery.power', to: 'controller.supply',
    props: { ends: { from: { part: 'ebike.battery' }, to: { part: 'ebike.controller' } }, itemFlow: { item: 'Aux', direction: 'from-to' } },
  }];
  const resOwn = edit(mOwn, [{ tool: 'set_field', id: 'own-conn', path: 'props.itemFlow.item', value: '' }]);
  assert.equal(resOwn.error, undefined);
  assert.equal(resOwn.model.views[0].edges[0].props.itemFlow, undefined);
  assert.deepEqual(resOwn.problems.filter(p => p.rule === 'item-flow'), []);
});

test('audit 92 [6] sibling: sysml.internal-block adds sysml.Port when subject port is selected', () => {
  const m = {
    schemaVersion: 2,
    nodes: [{
      id: 'eb', type: 'sysml.Block', label: 'EBike',
      members: [{ id: 'eb.pwr', type: 'sysml.Port', label: 'power', props: { valueType: 'Power' } }],
    }],
    edges: [],
    views: [{ id: 'vib', diagram: 'sysml.internal-block', subject: 'eb', nodeIds: ['eb'] }],
  };
  const cmds = T.edits.add(m, m.views[0], { type: 'sysml.Port', label: 'Port' }, 'aux : Aux', { sel: ['eb.pwr'] });
  assert.equal(cmds.error, undefined, cmds.error);
  assert.equal(cmds[0].op, 'add');
  assert.equal(cmds[0].owner, 'eb');
  assert.equal(cmds[0].element.type, 'sysml.Port');
  const next = apply(m, cmds);
  assert.deepEqual(validate(next), []);
  assert.ok(mem(next, cmds[0].element.id)?.label === 'aux');
});

test('audit 93 [2] sibling: sysml.internal-block rename, remove, and describe guard arrow-containing IDs', () => {
  const m = {
    schemaVersion: 2,
    nodes: [
      {
        id: 'blk', type: 'sysml.Block', label: 'Bike',
        members: [
          { id: 'p1', type: 'sysml.PartProperty', label: 'bat', props: { valueType: 'Bat' } },
          { id: 'p2', type: 'sysml.PartProperty', label: 'aux', props: { valueType: 'Aux' } },
          { id: 'sub->pp1', type: 'sysml.Port', label: 'frameOut', props: { kind: 'proxy' } },
        ],
      },
      { id: 'bat', type: 'sysml.Block', label: 'Bat', members: [{ id: 'pp1', type: 'sysml.Port', label: 'pwr', props: { valueType: 'Bat' } }] },
      { id: 'aux', type: 'sysml.Block', label: 'Aux', members: [{ id: 'pp2', type: 'sysml.Port', label: 'sig' }] },
      { id: 'ghost->pp1', type: 'uml.Comment', label: 'hello' },
    ],
    edges: [],
    views: [{ id: 'vibd', diagram: 'sysml.internal-block', subject: 'blk', nodeIds: ['blk', 'ghost->pp1'] }],
  };
  const v = m.views[0];
  for (const id of ['v1->pp1', 'p2->pp1', 'ghost->pp1']) {
    assert.equal(T.edits.remove(m, v, [id], false), null, `remove(false) ${id}`);
    assert.equal(T.edits.remove(m, v, [id], true), null, `remove(true) ${id}`);
    assert.equal(T.edits.rename(m, v, id, '«full»'), null, `rename «full» ${id}`);
    assert.equal(T.edits.rename(m, v, id, '«full» New'), null, `rename «full» New ${id}`);
  }
  const desc = describe(m, 'vibd');
  assert.match(desc, /Comment: hello\./);
  assert.match(desc, /Proxy port frameOut of Bike\./);
  assert.equal((desc.match(/Port pwr\b/g) || []).length, 1);

  // Real port on part still accepts kind keyword with either view object or string view ID
  for (const vidArg of [v, v.id]) {
    const res = T.edits.rename(m, vidArg, 'p1->pp1', '«full»');
    assert.deepEqual(res.commands, [{ op: 'set', id: 'pp1', path: 'props.kind', value: 'full' }]);
  }
});
