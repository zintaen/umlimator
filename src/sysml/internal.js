import { jsonText, labelOr, elName, oneNamed, isGone } from '../core/model.js';
import { registerDiagramType, idTable } from '../core/registry.js';
import { esc } from '../core/text.js';
import { r2 } from '../draw/shapes.js';
import { SN_SAY } from '../uml/structure.js';
import { csAdd, csConnect, csGeo, csMember, csMoveTo, csRemove, csRename, csPic, csPartPort, csOrder, csNodeName, csLineName, csName, csModelMemo, csViewMemo } from '../uml/composite.js';
import { PROFILE_OWNED } from '../uml/owners.js';
import { bdField, bdTypeGuard } from './blocks.js';
import { SYS_AS_UML, SYS_HEAD, SYS_BACK, SYS_CS_PROBLEMS, SYS_TEXT_PROBLEMS, SYS_DRESS, SYS_LINES, SYS_OTHER_KEYS, SYS_PORT_GONE, SYS_OWNERS, SYS_OWNER } from './sysml.js';

/* ---------- SysML's internal block diagram, sysml.internal-block (work package M3.4, notes/milestone-3.md §8, §13) ----------
   The view's subject, a block, is drawn as the composite structure type draws a class (src/uml/composite.js), through M3.1's
   projection and dressing (src/sysml/sysml.js): its frame, its part, reference and value properties as boxes, the ports of
   the blocks that type them, connectors through parts. This file adds what is SysML's own: a port's kind and conjugation
   (§8.2, the ~ kept in its name), the arrow a port typed by an interface block shows in its square (its flow properties' way:
   in, out or both; ~ turns it round), an item flow's filled triangle on its connector (§8.3), SysML's names, legend,
   describe(), the PDF's words, rows and line text, the rules (§8.4) and the composite type's editing hooks on the projection,
   what they add mapped back to SysML's types. Only lib/umlimator-all.js holds this file. */

const SYS_IB_OBJ = x => x !== null && typeof x === 'object' && !Array.isArray(x), SYS_IB_ARR = x => (Array.isArray(x) ? x : []);
const SYS_IB_PROPS = x => (SYS_IB_OBJ(x && x.props) ? x.props : {}), SYS_IB_HAS = x => x != null && x !== '';
// a part, reference or value with no name is named as drawn, ': Battery [1]' (the composite type's csName, audit 17)
const SYS_IB_NAME = x => (Object.hasOwn(SYS_IB_PROP, x.type) && !SYS_IB_HAS(x.label) ? SYS_IB_TEXT(x) : elName(x));
const SYS_IB_PLURAL = (k, w) => `${k} ${k === 1 ? w : w + 's'}`;
const SYS_IB_PROP = { __proto__: null, 'sysml.PartProperty': 'Part', 'sysml.ReferenceProperty': 'Reference', 'sysml.ValueProperty': 'Value' };
const SYS_IB_FLOWS = ['from-to', 'to-from'];

/* ---- the model read: elements and members by id (the first of an id), the subject, a port's type and its flow ---- */
function SYS_IB_INDEX(model, view) {
  const V = SYS_IB_OBJ(view) ? view : typeof view === 'string' ? SYS_IB_ARR(model && model.views).find(v => SYS_IB_OBJ(v) && v.id === view) || null : null;
  const at = new Map(), mem = new Map(), ifaces = new Map(), ifaceInfo = new Map();
  SYS_IB_ARR(model && model.nodes).forEach(n => {
    if (SYS_IB_OBJ(n) && typeof n.id === 'string' && !at.has(n.id)) {
      at.set(n.id, n);
      if (n.type === 'sysml.InterfaceBlock') {
        const k = elName(n);
        let a = ifaces.get(k);
        if (!a) ifaces.set(k, a = []);
        a.push(n);
      }
    }
  });
  at.forEach(n => SYS_IB_ARR(n.members).forEach(m => { if (SYS_IB_OBJ(m) && typeof m.id === 'string' && !at.has(m.id) && !mem.has(m.id)) mem.set(m.id, { m, owner: n }); }));
  const E = new Map(); SYS_LINES(model, V).forEach(([e]) => { if (SYS_IB_OBJ(e) && typeof e.id === 'string' && !E.has(e.id)) E.set(e.id, e); }); // the view's own lines too (audit 23)
  const S = V && at.has(V.subject) ? at.get(V.subject) : null;
  return { at, mem, E, S, ifaces, ifaceInfo, el: id => at.get(id) || (mem.get(id) || {}).m || null };
}
// a port's type: its name, and whether ~ conjugates it (§8.2)
const SYS_IB_TYPE = p => { const t = String(SYS_IB_PROPS(p).valueType ?? '').trim(), name = t.replace(/^~\s*/, ''); return { conj: t.startsWith('~') && name !== '', name }; }; // a lone ~ conjugates nothing
const SYS_IB_IFACES = (I, name) => (name ? (I.ifaces ? I.ifaces.get(name) || [] : [...I.at.values()].filter(n => n.type === 'sysml.InterfaceBlock' && elName(n) === name)) : []), SYS_IB_IFACE = (I, name) => oneNamed(SYS_IB_IFACES(I, name));
function SYS_IB_IFACE_INFO(I, B) {
  if (!B) return { dir: null, allInout: false };
  let info = I.ifaceInfo ? I.ifaceInfo.get(B) : undefined;
  if (info !== undefined) return info;
  const ds = new Set();
  SYS_IB_ARR(B.members).forEach(m => { if (SYS_IB_OBJ(m) && m.type === 'sysml.FlowProperty') ds.add(SYS_IB_PROPS(m).direction); });
  const dir = !ds.size ? null : ds.size === 1 && (ds.has('in') || ds.has('out')) ? [...ds][0] : 'inout';
  info = { dir, allInout: ds.size === 1 && ds.has('inout') };
  if (I.ifaceInfo) I.ifaceInfo.set(B, info);
  return info;
}
// the way a port's items flow, seen from its owner: in, out or inout (both), from the flow properties of the interface block
// that types it, turned round by ~; null when no interface block with flow properties types it
function SYS_IB_FLOW(I, p) {
  const t = SYS_IB_TYPE(p), d = SYS_IB_IFACE_INFO(I, SYS_IB_IFACE(I, t.name)).dir;
  if (!d) return null;
  return t.conj && d !== 'inout' ? (d === 'in' ? 'out' : 'in') : d;
}
const SYS_IB_FLOW_SAY = { in: 'in', out: 'out', inout: 'in and out' };
const SYS_IB_IF = e => { const f = SYS_IB_PROPS(e).itemFlow; return SYS_IB_OBJ(f) && typeof f.item === 'string' && f.item.trim() && SYS_IB_FLOWS.includes(f.direction) ? f : null; };

/* ---- names (§13): the type's words for each part, port and connector; null leaves the composite type's ---- */
const SYS_IB_TEXT = m => { const p = SYS_IB_PROPS(m), t = SYS_IB_HAS(p.valueType); // with no name, ': Battery [1]' as drawn; with neither name nor type, its id
  return `${SYS_IB_HAS(m.label) ? m.label : t ? '' : m.id}${t ? ': ' + p.valueType : ''}${SYS_IB_HAS(p.multiplicity) ? ` [${p.multiplicity}]` : ''}`; };
const SYS_IB_PORT_WORD = p => ({ __proto__: null, proxy: 'Proxy port', full: 'Full port' })[SYS_IB_PROPS(p).kind] || 'Port';
function SYS_IB_PORT_SAY(I, p, owner) {
  const t = SYS_IB_TYPE(p), f = SYS_IB_FLOW(I, p);
  return `${SYS_IB_PORT_WORD(p)} ${SYS_IB_NAME(p)}${t.name ? ': ' + t.name : ''}${owner ? ' of ' + SYS_IB_NAME(owner) : ''}${t.conj ? ', conjugated' : ''}${f ? ', flow ' + SYS_IB_FLOW_SAY[f] : ''}`;
}
// a connector's end: "power of battery" (a port through a part), "plug of EBike" (the subject's port), or the part's name
function SYS_IB_END(I, e, k) {
  const p = (SYS_IB_PROPS(e).ends || {})[k], part = SYS_IB_OBJ(p) ? p.part : null, x = I.el(e[k]), nm = x ? SYS_IB_NAME(x) : String(e[k]);
  if (part != null) return `${nm} of ${SYS_IB_NAME(I.el(part) || { id: part })}`;
  return I.S && (I.mem.get(e[k]) || {}).owner === I.S ? `${nm} of ${SYS_IB_NAME(I.S)}` : nm;
}
// "Connector from power of battery to supply of controller, carrying DCPower from power to supply"
function SYS_IB_LINE_SAY(I, e) {
  const f = SYS_IB_IF(e), [a, b] = f && f.direction === 'to-from' ? ['to', 'from'] : ['from', 'to'], name = k => { const x = I.el(e[k]); return x ? SYS_IB_NAME(x) : String(e[k]); };
  const say = name(a) === name(b) ? SYS_IB_END : (I2, e2, k) => name(k); // two ends of one name: each with its part
  return `Connector from ${SYS_IB_END(I, e, 'from')} to ${SYS_IB_END(I, e, 'to')}${f ? `, carrying ${f.item} from ${say(I, e, a)} to ${say(I, e, b)}` : SYS_IB_HAS(e.label) ? ': ' + e.label : ''}`;
}
function SYS_IB_SAY(I, g, id, gone = () => false, portCounts = null) {
  const n = I.at.get(id); if (n && n.type === 'sysml.Block') { const c = g.byId && Object.hasOwn(g.byId, id) && g.byId[id]; return c && c.aria ? String(c.aria).replace(/^Class\b/, 'Block') : null; } // a block's card: not "Class"
  const j = I.at.has(id) || I.mem.has(id) || I.E.has(id) ? -1 : String(id).lastIndexOf('->'), s = j >= 0 ? [String(id).slice(0, j), String(id).slice(j + 2)] : null, m = I.mem.get(s ? s[1] : id);
  if (m && m.m.type === 'sysml.Port' && (!s || I.mem.has(s[0]))) return SYS_IB_PORT_SAY(I, m.m, s ? I.el(s[0]) : m.owner);
  if (m && I.S && m.owner === I.S && Object.hasOwn(SYS_IB_PROP, m.m.type)) {
    const ps = portCounts ? (portCounts.get(id) || []) : SYS_IB_ARR(g.nodes).filter(n => n.owner === id && n.shape === 'port');
    let ports = 0; for (let i = 0; i < ps.length; i++) if (isGone(m.m) || !gone(ps[i].id)) ports++; // the model after's count on the diff page (audit 56)
    return `${SYS_IB_PROP[m.m.type]} ${SYS_IB_TEXT(m.m)}, in ${SYS_IB_NAME(I.S)}${ports ? ', ' + SYS_IB_PLURAL(ports, 'port') : ''}`;
  }
  const e = I.at.has(id) || m ? null : I.E.get(id);
  return e && e.type === 'sysml.Connector' ? SYS_IB_LINE_SAY(I, e) : null;
}

/* ---- the marks (§8.2, §8.3): a port's arrow in its square, pointing into its owner for in, out of it for out, both ways for
   inout; an item flow's filled 8 px triangle on the middle of its line's longest segment, slid along it to keep 12 px off the
   line's label (another segment, longest first, where that one has no room; its middle as a last resort) ---- */
const SYS_IB_IN = { L: [1, 0], R: [-1, 0], T: [0, 1], B: [0, -1] };
const SYS_IB_TRI = (cx, cy, [dx, dy], len, half) => `M${r2(cx + dx * len / 2)} ${r2(cy + dy * len / 2)}L${r2(cx - dx * len / 2 - dy * half)} ${r2(cy - dy * len / 2 + dx * half)}L${r2(cx - dx * len / 2 + dy * half)} ${r2(cy - dy * len / 2 - dx * half)}Z`;
function SYS_IB_ARROW(n) {
  const v = SYS_IB_IN[n.side]; if (!v || !n.flow) return '';
  const cx = n.x + n.w / 2, cy = n.y + n.h / 2, d = n.flow === 'out' ? [-v[0], -v[1]] : v;
  return n.flow === 'inout' ? SYS_IB_TRI(cx + v[0] * 2.5, cy + v[1] * 2.5, v, 4, 3) + SYS_IB_TRI(cx - v[0] * 2.5, cy - v[1] * 2.5, [-v[0], -v[1]], 4, 3) : SYS_IB_TRI(cx, cy, d, 7, 3.5);
}
function SYS_IB_SPOT(e) {
  const pts = SYS_IB_ARR(e.pts), L = e.lbl, segs = pts.slice(1).map((q, k) => [pts[k], q]).filter(([p, q]) => Math.hypot(q[0] - p[0], q[1] - p[1]) > 0);
  if (!segs.length) return null;
  const len = ([p, q]) => Math.hypot(q[0] - p[0], q[1] - p[1]), by = [...segs].sort((a, b) => len(b) - len(a));
  const clear = (x, y) => !L || x + 4 + 12 <= L.x || x - 4 - 12 >= L.x + L.w || y + 4 + 12 <= L.y || y - 4 - 12 >= L.y + L.h;
  for (const s of by) { const n = len(s), u = [(s[1][0] - s[0][0]) / n, (s[1][1] - s[0][1]) / n];
    for (let t = 0; t <= n / 2 - 8; t += 2) for (const o of t ? [n / 2 - t, n / 2 + t] : [n / 2]) { const x = s[0][0] + u[0] * o, y = s[0][1] + u[1] * o; if (clear(x, y)) return { x, y, u }; } }
  const s = by[0], n = len(s); return { x: (s[0][0] + s[1][0]) / 2, y: (s[0][1] + s[1][1]) / 2, u: [(s[1][0] - s[0][0]) / n, (s[1][1] - s[0][1]) / n] };
}
const SYS_IB_DRAW = g => ({ under: '', over: `<g class="ib-marks" aria-hidden="true">${SYS_IB_ARR(g.nodes).map(n => (n.flow ? `<path class="ib-flow" d="${SYS_IB_ARROW(n)}" fill="var(--um-muted)"/>` : '')).join('')}`
  + SYS_IB_ARR(g.edges).map(e => (e.item ? `<path class="ib-item" data-edge="${esc(e.id)}" d="${SYS_IB_TRI(e.item.x, e.item.y, e.item.u, 8, 4)}" fill="var(--um-muted)"/>` : '')).join('') + '</g>' });

/* ---- the legend (§13): connector, item flow, proxy and full port, comment link, as drawn ---- */
const SYS_IB_SW = { line: '<path d="M2 8H26" stroke="var(--um-muted)" stroke-width="1.4"/>', port: '<rect x="8" y="2" width="12" height="12" fill="var(--um-stage-bg)" stroke="var(--um-muted)"/>' };
const SYS_IB_LEGEND = [
  ['Connector', 'a link between parts and ports', g => g.edges.some(e => e.type === 'uml.Connector'), SYS_IB_SW.line],
  ['Item flow', 'what flows along the connector, and which way', g => g.edges.some(e => e.item), SYS_IB_SW.line + `<path d="${SYS_IB_TRI(14, 8, [1, 0], 8, 4)}" fill="var(--um-muted)"/>`],
  ['Proxy port', 'exposes features of its owner, typed by an interface block', (g, I) => g.nodes.some(n => n.shape === 'port' && SYS_IB_PROPS(I.el(n.member)).kind === 'proxy'), SYS_IB_SW.port],
  ['Full port', 'a part of its owner on its border', (g, I) => g.nodes.some(n => n.shape === 'port' && SYS_IB_PROPS(I.el(n.member)).kind === 'full'), SYS_IB_SW.port],
  ['Comment link', 'what a comment is about', g => g.edges.some(e => e.type === 'uml.CommentLink'), '<path d="M2 8H26" stroke="var(--um-muted)" stroke-width="1.4" stroke-dasharray="3 2"/>'],
];

/* ---- M3.1's projection as this type lays it out and edits it, on a copy: a conjugated port's type keeps its ~ (in the name the
   layout measures, and what an edit to it compares with), and a connector's item flow is its label only when whole (an item
   and a direction: item-flow), else its own label ---- */
function SYS_IB_PROJ(model, view, I) {
  const src = SYS_IB_OBJ(view) ? view : typeof view === 'string' ? SYS_IB_ARR(model && model.views).find(v => SYS_IB_OBJ(v) && v.id === view) || {} : {};
  const P = SYS_AS_UML(model, src), es = SYS_IB_ARR(model.edges);
  const tilde = m => { const o = SYS_IB_OBJ(m) && m.type === 'uml.Port' ? I.mem.get(m.id) : null; return o && SYS_IB_TYPE(o.m).conj ? { ...m, props: { ...SYS_IB_PROPS(m), valueType: '~' + SYS_IB_TYPE(o.m).name } } : m; };
  const nodes = P.model.nodes.map(n => (SYS_IB_OBJ(n) && SYS_IB_ARR(n.members).some(m => tilde(m) !== m) ? { ...n, members: n.members.map(tilde) } : n));
  const own = (e, x) => { if (!SYS_IB_OBJ(e) || !SYS_IB_OBJ(x) || x.type !== 'sysml.Connector' || SYS_IB_IF(x) || e.label === x.label) return e;
    const { label, ...rest } = e; return x.label === undefined ? rest : { ...rest, label: x.label }; };
  const edges = P.model.edges.map((e, i) => own(e, es[i])); // the view's own lines likewise (audit 23)
  const V = Array.isArray(src.edges) ? { ...P.view, edges: P.view.edges.map((e, j) => own(e, src.edges[j])) } : P.view;
  return { model: { ...P.model, nodes, edges, views: P.model.views.map(v => (v === P.view ? V : v)) }, view: V };
}

/* ---- the view laid out: the projection laid out by the composite type, dressed (src/sysml/sysml.js), then on a copy: each
   port's member and flow, each item flow's triangle, SysML's legend ---- */
function SYS_IB_GEO({ model, view, pos, memo }) {
  const I = SYS_IB_INDEX(model, view), P = SYS_IB_PROJ(model, view, I);
  const raw = csGeo({ model: P.model, view: P.view, pos, memo, head: SYS_HEAD(model, view).title });
  const portCounts = new Map();
  SYS_IB_ARR(raw.nodes).forEach(n => {
    if (n.shape === 'port' && n.owner != null) {
      let a = portCounts.get(n.owner);
      if (!a) portCounts.set(n.owner, a = []);
      a.push(n);
    }
  });
  const gone = SYS_PORT_GONE(view, I.el);
  const d = SYS_DRESS(raw, model, view, id => SYS_IB_SAY(I, raw, id, gone, portCounts));
  const memberOf = id => { const k = String(id).indexOf('->'); return k < 0 ? id : String(id).slice(k + 2); };
  // a port reads the interface block that types it, whose flow properties its arrow draws: what diff() marks it by (audit 49),
  // and each namesake, which leaves it no arrow when it comes (audit 53)
  const out = { ...d, nodes: d.nodes.map(n => { if (n.shape !== 'port') return n; const m = I.el(memberOf(n.id)), f = m ? SYS_IB_FLOW(I, m) : null, Bs = m ? SYS_IB_IFACES(I, SYS_IB_TYPE(m).name).map(x => x.id).filter(k => typeof k === 'string') : [];
    const rd = Bs.length ? [...new Set([...(Array.isArray(n.reads) ? n.reads : []), ...Bs])] : null;
    return { ...n, member: memberOf(n.id), ...(f ? { flow: f } : {}), ...(rd ? { reads: rd } : {}) }; }),
    edges: d.edges.map(e => { const x = I.E.get(e.id), f = x && x.type === 'sysml.Connector' ? SYS_IB_IF(x) : null, s = f && SYS_IB_SPOT(e);
      return s ? { ...e, item: { ...s, u: f.direction === 'to-from' ? [-s.u[0], -s.u[1]] : s.u } } : e; }) };
  const now = new Map(out.nodes.map(n => [n.id, n])); out.byId = idTable(Object.fromEntries(Object.entries(d.byId).map(([k, n]) => [k, now.get(k) || n])));
  out.legend = [...SYS_IB_LEGEND.filter(([, , on]) => on(out, I)).map(([w, says, , sw]) => `<span class="lgi" title="${esc(w + ' — ' + says)}"><svg class="lgs" viewBox="0 0 28 16" aria-hidden="true">${sw}</svg><b>${esc(w)}</b><span>${esc(says)}</span></span>`),
    ...SYS_OTHER_KEYS(out.edges)]; // a listed line of another kind, keyed as the composite type draws and keys it (audit 28)
  return out;
}

/* ---- validators (§8.4). Each problem: { level, rule, path, message, ids } ---- */
const SYS_IB_RULES = {
  'subject-block': 'the view\'s subject is a block it lists in nodeIds (a view with none: a warning)',
  'connector-part': 'an end\'s part is a part of the subject, and the end is a port of that part\'s type',
  'connector-scope': 'a connector joins the subject\'s ports and parts',
  'connector-drawn': 'a connector between two ports of the subject is not drawn: the frame has no line to itself',
  'part-type': 'a part or reference property\'s type names exactly one block of the model by label',
  'present-values': 'a port\'s present side, present.<port>.side or present.<part>.ports.<port>.side, is left, right, top or bottom: any other value is ignored',
  'item-flow': 'an item flow\'s item is text and its direction from-to or to-from',
  'port-compatible': 'two parts\' proxy ports of one interface block are joined conjugate (one ~), unless every flow property is inout; a delegation joins ports of one type, conjugated alike, flowing the same way',
};
function SYS_IB_PROBLEMS(model, view) {
  if (!view) return [];
  const out = [], I = SYS_IB_INDEX(model, view), S = I.S, vi = SYS_IB_ARR(model.views).indexOf(view), q = id => JSON.stringify(I.el(id) ? SYS_IB_NAME(I.el(id)) : String(id));
  const say = (level, rule, path, ids, msg) => out.push({ level, rule, path, ids: ids.filter(x => x != null), message: `${rule}: ${msg}` });
  if (view.subject == null) say('warning', 'subject-block', `views[${vi}]`, [view.id], `view ${jsonText(view.id)} has no subject (deleted, or hidden from it): it draws no frame until one is set`);
  else if (!S || S.type !== 'sysml.Block' || !SYS_IB_ARR(view.nodeIds).includes(S.id)) say('error', 'subject-block', `views[${vi}].subject`, [view.id, view.subject], `view ${jsonText(view.id)}'s subject ${jsonText(view.subject)} is not a block it lists in nodeIds`);
  out.push(...SYS_CS_PROBLEMS(model, view));
  if (!S) return out;
  const part = (e, k) => { const p = (SYS_IB_PROPS(e).ends || {})[k]; return SYS_IB_OBJ(p) && p.part != null ? p.part : null; };
  const inS = id => { const x = id != null ? I.mem.get(id) : null; return !!x && x.owner === S && !isGone(x.m); };
  SYS_LINES(model, view).forEach(([e, path]) => { if (!SYS_IB_OBJ(e) || isGone(e) || e.type !== 'sysml.Connector' || !['from', 'to'].some(k => inS(part(e, k)) || inS(e[k]))) return;
    const f = SYS_IB_PROPS(e).itemFlow;
    if (f !== undefined && !SYS_IB_IF(e)) say('warning', 'item-flow', path + '.props.itemFlow', [e.id], `${e.id}'s item flow ${jsonText(f)} is not { item, direction }: its item is text and its direction from-to or to-from`);
    const ends = ['from', 'to'].map(k => ({ k, part: part(e, k), m: (I.mem.get(e[k]) || {}).m })).filter(x => x.m && !isGone(x.m) && x.m.type === 'sysml.Port');
    if (ends.length < 2) return;
    const [a, b] = ends, [ta, tb] = [a, b].map(x => SYS_IB_TYPE(x.m)), raw = x => String(SYS_IB_PROPS(x.m).valueType).trim();
    if (a.part != null && b.part != null) { // assembly: two parts' proxy ports of one interface block meet conjugate, or flowing opposite ways (inout both ways)
      const B = ta.name && ta.name === tb.name ? oneNamed(SYS_IB_IFACES(I, ta.name).filter(n => !isGone(n))) : null;
      if (![a, b].every(x => SYS_IB_PROPS(x.m).kind === 'proxy') || !B) return;
      const ds = new Set();
      SYS_IB_ARR(B.members).forEach(m => { if (SYS_IB_OBJ(m) && !isGone(m) && m.type === 'sysml.FlowProperty') ds.add(SYS_IB_PROPS(m).direction); });
      const allInout = ds.size === 1 && ds.has('inout');
      // conjugated alike, each flow property flows the same way at both ends: opposite only when every one is inout (SysML 1.7)
      if (ta.conj === tb.conj && !allInout)
        say('warning', 'port-compatible', path, [e.id, a.m.id, b.m.id], `${e.id} joins ${q(a.m.id)} of ${q(a.part)} and ${q(b.m.id)} of ${q(b.part)}, proxy ports typed ${ta.name} ${ta.conj ? 'both conjugated' : 'neither conjugated'}: one end is conjugated (~), so what flows out of one flows into the other`);
    } else if ((a.part == null) !== (b.part == null)) { // delegation: the frame's port to a part's port
      const [fr, pt] = a.part == null ? [a, b] : [b, a];
      if (!inS(fr.m.id) || !ta.name || !tb.name) return;
      if (ta.name !== tb.name || ta.conj !== tb.conj) say('warning', 'port-compatible', path, [e.id, fr.m.id, pt.m.id],
        `${e.id} delegates ${q(fr.m.id)} of ${q(S.id)} (${raw(fr)}) to ${q(pt.m.id)} of ${q(pt.part)} (${raw(pt)}): a delegation joins ports of one type, conjugated alike, so both flow the same way`);
    } });
  return out;
}

/* ---- describe(): the frame, then what it holds in reading order, then the connectors, each by its name ---- */
function SYS_IB_DESCRIBE(model, viewId) {
  const v = SYS_IB_ARR(model && model.views).find(x => SYS_IB_OBJ(x) && x.id === viewId); if (!v) throw new Error(`umlimator: no view ${jsonText(viewId)}`);
  const I = SYS_IB_INDEX(model, v), P = SYS_IB_PROJ(model, v, I), C = csPic(P.model, P.view), h = SYS_HEAD(model, v), gone = SYS_PORT_GONE(v, I.el);
  const shownSet = new Set(C.ids), said = new Map(), seen = new Set(), nonBoxed = [];
  if (shownSet.has(C.sid)) said.set(C.sid, h.aria);
  C.collabs.forEach(c => said.set(c.x.id, csNodeName(C, c.x.id)));
  const collect = id => { if (!C.boxed.has(id)) { seen.add(id); nonBoxed.push(id); } };
  if (C.boxed.has(C.sid)) { C.parts.forEach(m => collect(m.id)); C.uses.forEach(collect); }
  C.collabs.forEach(c => c.roles.forEach(m => collect(m.id)));
  C.rest.forEach(collect);
  nonBoxed.forEach(id => {
    if (id === C.sid) return;
    const n = I.at.get(id);
    if (n && n.type === 'sysml.Block') { said.set(id, String(csNodeName(C, id)).replace(/^Class\b/, 'Block')); return; }
    const m = I.mem.get(id);
    if (m && I.S && m.owner === I.S && Object.hasOwn(SYS_IB_PROP, m.m.type)) {
      let ports = 0;
      (C.partPorts.get(id) || []).forEach(q => {
        const pid = `${id}->${q.id}`;
        if (!seen.has(pid) && (isGone(m.m) || !gone(pid))) ports++;
      });
      said.set(id, `${SYS_IB_PROP[m.m.type]} ${SYS_IB_TEXT(m.m)}, in ${SYS_IB_NAME(I.S)}${ports ? ', ' + SYS_IB_PLURAL(ports, 'port') : ''}`);
      return;
    }
    said.set(id, csNodeName(C, id));
  });
  const addPort = (pid, q, owner) => {
    if (seen.has(pid)) return;
    seen.add(pid);
    const k = I.at.has(pid) || I.mem.has(pid) ? -1 : String(pid).lastIndexOf('->'), m = I.mem.get(k < 0 ? pid : String(pid).slice(k + 2));
    if (m && m.m.type === 'sysml.Port' && (k < 0 || I.mem.has(String(pid).slice(0, k)))) { said.set(pid, SYS_IB_PORT_SAY(I, m.m, k < 0 ? m.owner : I.el(String(pid).slice(0, k)))); return; }
    const st = SYS_IB_ARR(SYS_IB_PROPS(q).stereotypes).filter(SYS_IB_HAS).map(String), o = C.el(owner);
    said.set(pid, SN_SAY.port(elName(q), o ? csName(o) : '', { valueType: SYS_IB_PROPS(q).valueType, stereotypes: st }));
  };
  if (C.S) C.sPorts.forEach(q => addPort(q.id, q, C.sid));
  C.partPorts.forEach((qs, part) => qs.forEach(q => addPort(`${part}->${q.id}`, q, part)));
  const lineSet = new Set();
  C.lines.forEach(l => {
    const id = l.e.id; lineSet.add(id);
    const e = I.at.has(id) || I.mem.has(id) ? null : I.E.get(id);
    said.set(id, e && e.type === 'sysml.Connector' ? SYS_IB_LINE_SAY(I, e) : csLineName(C, l));
  });
  const ids = csOrder(C).filter(id => said.has(id));
  const nEl = ids.filter(id => !lineSet.has(id)).length, nLn = ids.filter(id => lineSet.has(id)).length;
  return [`${labelOr(v.title, v.id)}: an internal block diagram of ${SYS_IB_PLURAL(nEl, 'element')} and ${SYS_IB_PLURAL(nLn, 'line')}.`,
    ...ids.map(id => said.get(id) + '.')].join('\n');
}

/* ---- editing (§8.5): the composite type's hooks on the projection, what they return mapped back (SYS_BACK); a palette entry
   or a line of SysML's type asked as its projected one, and the kind it names kept; a name set to what it is already
   dropped (the projection's names carry «proxy»). A member row may start with proxy or full (a port's kind) or ref (a
   reference) ---- */
const SYS_IB_AS = { 'sysml.PartProperty': 'uml.Property', 'sysml.ReferenceProperty': 'uml.Property', 'sysml.ValueProperty': 'uml.Property', 'sysml.Port': 'uml.Port', 'sysml.Connector': 'uml.Connector' };
const SYS_IB_ENTRY = x => (SYS_IB_OBJ(x) && Object.hasOwn(SYS_IB_AS, x.type) ? { ...x, type: SYS_IB_AS[x.type] } : x);
const SYS_IB_MAP = (r, f) => (Array.isArray(r) ? f(r) : !SYS_IB_OBJ(r) ? r : Array.isArray(r.commands) ? { ...r, commands: f(r.commands) } : typeof r.then === 'function' ? { ...r, then: i => SYS_IB_MAP(r.then(i), f) } : r);
const SYS_IB_ON = hook => (model, view, ...a) => { const I = SYS_IB_INDEX(model, view), P = SYS_IB_PROJ(model, view, I);
  const r = SYS_IB_MAP(SYS_BACK(hook(P.model, P.view, ...a), model, view), cs => cs.filter(c => !(SYS_IB_OBJ(c) && c.op === 'set' && c.path === 'label' && I.el(c.id) && I.el(c.id).label === c.value)));
  return SYS_IB_OBJ(r) && Array.isArray(r.commands) && !r.commands.length ? { commands: [] } : r; }; // nothing changed: nothing said
// F2's text may start «proxy» or «full», as the projection names a port: it sets the port's kind; one that would break port-kind is
// refused, as the row and the field are (edits.rename wraps it in bdTypeGuard, audit 45)
function SYS_IB_RENAME(model, view, id, text) {
  const I = SYS_IB_INDEX(model, view);
  // a connector with an item flow draws its item (§8.1): F2 renames the item, not a label never drawn
  const c = [I.E.get(id)].find(e => e && e.type === 'sysml.Connector' && SYS_IB_IF(e)), t = String(text ?? '').trim();
  if (c) return !t ? { error: 'An item flow names its item: type a name' } : t === SYS_IB_IF(c).item ? [] : [{ op: 'set', id, path: 'props.itemFlow.item', value: t }];
  const P = SYS_AS_UML(model, view), s = I.E.has(id) ? null : csPartPort(csPic(P.model, P.view), id), k = /^\s*«(proxy|full)»/.exec(String(text)), x = I.el(s ? s[1] : id);
  // the keyword alone sets the kind and keeps the name, never names the port «full» (audit 26)
  if (k && x && x.type === 'sysml.Port' && !String(text).slice(k[0].length).trim()) return { commands: SYS_IB_PROPS(x).kind === k[1] ? [] : [{ op: 'set', id: x.id, path: 'props.kind', value: k[1] }] };
  const hook = (m, v, ...a) => { const r = csRename(m, v, ...a); return k && x && x.type === 'sysml.Port' && SYS_IB_PROPS(x).kind !== k[1] ? SYS_IB_MAP(r, cs => [...cs, { op: 'set', id: x.id, path: 'props.kind', value: k[1] }]) : r; };
  return SYS_IB_ON(hook)(model, view, id, text);
}
const SYS_IB_KIND = (r, f) => SYS_IB_MAP(r, cs => cs.map(c => (SYS_IB_OBJ(c) && c.op === 'add' && SYS_IB_OBJ(c.element) ? { ...c, element: f(c.element) } : c)));
// the composite's refusal of a part's text ('A part is name : Type [multiplicity]') said of the entry or row being added: a
// reference or a value is not called a part (audit 40), as the parametric view says a property (SYS_PAR_RESAY)
// and 'This view has no subject to add a part to' (audit 41)
const SYS_IB_SAYAS = (r, t) => (SYS_IB_OBJ(r) && typeof r.error === 'string' && (t === 'sysml.ReferenceProperty' || t === 'sysml.ValueProperty')
  ? { ...r, error: r.error.replace(/^A part is /, t === 'sysml.ValueProperty' ? 'A value is ' : 'A reference is ').replace(/^Parts belong in /, t === 'sysml.ValueProperty' ? 'Values belong in ' : 'References belong in ').replace(/ to add a part to$/, t === 'sysml.ValueProperty' ? ' to add a value to' : ' to add a reference to') } : r);
// the composite's refusals of a port in SysML's words, as validate() says its problems (SYS_SAY): this view has blocks and
// parts, no class or component (audit 41)
const SYS_IB_SAY_ADD = [[/, a part, a class or a component /g, ' or a part '], [/class or component/g, 'block']];
const SYS_IB_RESAY = r => (SYS_IB_OBJ(r) && typeof r.error === 'string' ? { ...r, error: SYS_IB_SAY_ADD.reduce((t, [re, w]) => t.replace(re, w), r.error) } : r);
function SYS_IB_ADD(model, view, entry, label, at) {
  const r = SYS_IB_RESAY(SYS_IB_ON(csAdd)(model, view, SYS_IB_ENTRY(entry), label, at)), t = SYS_IB_OBJ(entry) ? entry.type : null;
  return Object.hasOwn(SYS_IB_PROP, t) ? SYS_IB_SAYAS(SYS_IB_KIND(r, x => (Object.hasOwn(SYS_IB_PROP, x.type) ? { ...x, type: t } : x)), t) : r;
}
// a port row whose type would break port-kind is refused, as the block definition view's (bdTypeGuard, audit 44)
const SYS_IB_MEMBER = (model, view, owner, id, text) => bdTypeGuard(model, SYS_IB_ROW(model, view, owner, id, text));
function SYS_IB_ROW(model, view, owner, id, text) {
  const k = /^(proxy|full)\s+(?=port\s)/i.exec(String(text)), ref = /^ref\s+/i.test(String(text)), t = String(text).replace(/^(proxy|full)\s+(?=port\s)/i, '').replace(/^ref\s+/i, '');
  const was = id == null ? null : SYS_IB_INDEX(model, view).el(id);
  // a row keeps its member's kind, whichever way the keyword changed (audit 19: dropping ref or port was dropped without a word);
  // a port row may have no name (`port : Charger`), a part named port none of the keyword's
  const want = (was && was.type === 'sysml.Port' ? /^port(\s|$)/i : /^port\s+[^\s:]/i).test(t) ? 'port' : ref ? 'ref' : 'part';
  if (was && want !== (was.type === 'sysml.Port' ? 'port' : was.type === 'sysml.ReferenceProperty' ? 'ref' : 'part'))
    return { error: `A row keeps its member's kind: delete ${SYS_IB_NAME(was)} and add a ${want} row` };
  const r = SYS_IB_SAYAS(SYS_IB_ON(csMember)(model, view, owner, id, t), want === 'ref' ? 'sysml.ReferenceProperty' : was && was.type), kind = k ? k[1].toLowerCase() : undefined;
  if (id == null) return SYS_IB_KIND(r, x => (x.type === 'sysml.Port' && kind ? { ...x, props: { ...SYS_IB_PROPS(x), kind } } : ref && Object.hasOwn(SYS_IB_PROP, x.type) ? { ...x, type: 'sysml.ReferenceProperty' } : x));
  return was && was.type === 'sysml.Port' && SYS_IB_PROPS(was).kind !== kind ? SYS_IB_MAP(r, cs => [...cs, { op: 'set', id, path: 'props.kind', value: kind }]) : r;
}
const SYS_IB_MEMBERS = {
  print: m => { const p = SYS_IB_PROPS(m);
    if (m.type === 'sysml.Port') return `${SYS_IB_HAS(p.kind) ? p.kind + ' ' : ''}port ${m.label ?? ''}${SYS_IB_HAS(p.valueType) ? ' : ' + p.valueType : ''}`;
    return Object.hasOwn(SYS_IB_PROP, m.type) ? `${m.type === 'sysml.ReferenceProperty' ? 'ref ' : ''}${`${m.label ?? ''}${SYS_IB_HAS(p.valueType) ? ' : ' + p.valueType : ''}${SYS_IB_HAS(p.multiplicity) ? ` [${p.multiplicity}]` : ''}`.trim()}` : String(m.label ?? ''); }, // with no name, ': Battery [1]'
  // what edits.member does not read (an operation's or a flow property's row) is the block definition view's
  add: () => ({ error: 'A member here is a part, a reference (ref), a value or a port (proxy port, full port)' }),
  edit: () => ({ error: 'This view edits parts, references, values and ports: the block definition view edits the rest' }),
  holds: n => n.type === 'sysml.Block',
};

/* ---- the PDF (§13): a word for each element, its rows, a connector's item flow ---- */
const SYS_IB_WORD_IDX = csModelMemo(m => SYS_IB_INDEX(m, null)), SYS_IB_VIEW_IDX = csViewMemo((m, v) => SYS_IB_INDEX(m, v));
function SYS_IB_WORDS(model, id) {
  const I = SYS_IB_WORD_IDX(model), x = I.el(id); if (!x) return null;
  return SYS_IB_PROP[x.type] || (x.type === 'sysml.Port' ? SYS_IB_PORT_WORD(x) : x.type === 'sysml.Block' ? 'Block' : x.type === 'sysml.InterfaceBlock' ? 'Interface block' : !x.type ? 'Element' : null); // no type: "Element", as named (audit 29)
}
function SYS_IB_ROWS(model, view, id) {
  const I = SYS_IB_VIEW_IDX(model, view), x = I.el(id); if (!x) return null;
  if (Object.hasOwn(SYS_IB_PROP, x.type)) return [SYS_IB_TEXT(x)];
  if (x.type === 'sysml.Port') { const t = SYS_IB_TYPE(x), f = SYS_IB_FLOW(I, x); return [...(t.name ? [t.name + (t.conj ? ', conjugated' : '')] : []), ...(f ? ['flow ' + SYS_IB_FLOW_SAY[f]] : [])]; }
  if (x !== I.S) return null;
  // the subject: its parts, references, values and ports. Its connectors are rows of the Lines table, which lists a line drawn
  // to a member's owner, so not again here (audit 17)
  // a port with no name (or "") by its id, as drawn and said; print stays F2's edit text (audit 36)
  return SYS_IB_ARR(x.members).filter(m => SYS_IB_OBJ(m) && (Object.hasOwn(SYS_IB_PROP, m.type) || m.type === 'sysml.Port')).map(m => SYS_IB_MEMBERS.print(m.type === 'sysml.Port' ? { ...m, label: elName(m) } : m));
}
// "DCPower, battery to dock": the item, then the parts (or ports) it flows from and to
function SYS_IB_LINE_TEXT(model, view, id) {
  const I = SYS_IB_VIEW_IDX(model, view), e = I.E.get(id), f = e && e.type === 'sysml.Connector' ? SYS_IB_IF(e) : null; if (!f) return null;
  const at = k => { const p = (SYS_IB_PROPS(e).ends || {})[k], x = I.el(SYS_IB_OBJ(p) && p.part != null ? p.part : e[k]); return x ? SYS_IB_NAME(x) : String(e[k]); }, [a, b] = f.direction === 'to-from' ? ['to', 'from'] : ['from', 'to'];
  return `${f.item}, ${at(a)} to ${at(b)}`;
}

const SYS_IB_OWNER = (model, view, id, parent) => SYS_OWNER(model, view, id, parent, {
  diagram: 'sysml.internal-block',
  nameOf: SYS_IB_NAME,
  memberWord: 'port',
  subjectCopy: 'the subject draws its properties and ports inside it, nothing else',
  viewCopy: 'an internal block diagram only nests properties inside its subject',
});

// clearing props.itemFlow.item (or props.itemFlow.direction with no non-empty item left) removes props.itemFlow whole so no partial item-flow warning stays
function SYS_IB_FIELD(model, view, id, path, value) {
  const P = typeof path === 'string' ? path.split('.') : SYS_IB_ARR(path).map(String);
  if (P[0] === 'props' && P[1] === 'itemFlow' && (P.length === 2 || (P.length === 3 && (P[2] === 'item' || P[2] === 'direction')))) {
    const vs = SYS_IB_ARR(model && model.views).filter(SYS_IB_OBJ);
    const V = SYS_IB_OBJ(view) ? view : typeof view === 'string' ? vs.find(v => v.id === view) || null : null;
    const I = SYS_IB_INDEX(model, V), hasIn = xs => { for (const s = [...SYS_IB_ARR(xs)], seen = new Set(); s.length;) { const x = s.pop(); if (SYS_IB_OBJ(x) && !seen.has(x)) { seen.add(x); if (x.id === id) return true; s.push(...SYS_IB_ARR(x.members)); } } return false; };
    const e = !I.at.has(id) && !I.mem.has(id) ? (SYS_IB_ARR(model && model.edges).find(x => SYS_IB_OBJ(x) && x.id === id)
      || (V ? (!hasIn(V.nodes) ? SYS_IB_ARR(V.edges).find(x => SYS_IB_OBJ(x) && x.id === id) : null)
        : vs.flatMap(w => (hasIn(w.nodes) ? [] : SYS_IB_ARR(w.edges))).find(x => SYS_IB_OBJ(x) && x.id === id))) : null;
    if (e && e.type === 'sysml.Connector') {
      const blank = value === undefined || value === null || (typeof value === 'string' && value.trim() === '');
      if (blank) {
        const f = SYS_IB_PROPS(e).itemFlow;
        const hasItem = SYS_IB_OBJ(f) && typeof f.item === 'string' && f.item.trim() !== '';
        if (P.length === 2 || P[2] === 'item' || !hasItem) return [{ op: 'set', id, path: ['props', 'itemFlow'], value: undefined }];
        return [{ op: 'set', id, path: ['props', 'itemFlow', 'direction'], value: undefined }];
      }
    }
  }
  return bdField(model, view, id, path, value);
}

const SYS_IB_STEREO = { key: 'stereotypes', label: 'Stereotypes', kind: 'list' };
const SYS_IB_PART = [{ key: 'valueType', label: 'Type', kind: 'text' }, { key: 'multiplicity', label: 'Multiplicity', kind: 'text' }, SYS_IB_STEREO];
const SYS_IB_TYPE_DEF = registerDiagramType('sysml.internal-block', {
  title: 'internal block diagram',
  elements: [['sysml.PartProperty', 'Part'], ['sysml.ReferenceProperty', 'Reference'], ['sysml.ValueProperty', 'Value'], ['sysml.Port', 'Port'], ['uml.Comment', 'Comment']].map(([type, label]) => ({ type, label })),
  lines: [['sysml.Connector', 'Connector'], ['uml.CommentLink', 'Comment link']].map(([type, label]) => ({ type, label })),
  props: {
    'sysml.PartProperty': SYS_IB_PART, 'sysml.ReferenceProperty': SYS_IB_PART, 'sysml.ValueProperty': SYS_IB_PART,
    'sysml.Port': [{ key: 'valueType', label: 'Type', kind: 'text' }, { key: 'kind', label: 'Kind', kind: 'enum', options: ['proxy', 'full'] }, SYS_IB_STEREO],
    'sysml.Connector': [{ key: 'itemFlow.item', path: ['itemFlow', 'item'], label: 'Item flow', kind: 'text' }, { key: 'itemFlow.direction', path: ['itemFlow', 'direction'], label: 'Item flow direction', kind: 'enum', options: SYS_IB_FLOWS }, SYS_IB_STEREO],
    'sysml.Block': [SYS_IB_STEREO], 'uml.Comment': [SYS_IB_STEREO], 'uml.CommentLink': [],
  },
  refs: { 'sysml.Connector': { 'props.ends.from.part': 'cascade', 'props.ends.to.part': 'cascade' } }, // a deleted part takes its connectors
  layout: Object.assign(SYS_IB_GEO, { rank: false }), // the composite type ranks the parts itself: the host passes the pins alone
  boxIds: (model, view) => { const I = SYS_IB_INDEX(model, view), P = SYS_IB_PROJ(model, view, I), C = csPic(P.model, P.view); return [...new Set([...(C.S ? [C.sid] : []), ...C.boxed])]; },
  owners: SYS_OWNERS,
  ownerRequired: PROFILE_OWNED,
  draw: SYS_IB_DRAW,
  member: SYS_IB_MEMBERS,
  validate: (model, view) => [...SYS_IB_PROBLEMS(model, view), ...SYS_TEXT_PROBLEMS(model)], // and the props drawn as text (audit 40)
  rules: SYS_IB_RULES,
  describe: SYS_IB_DESCRIBE,
  word: SYS_IB_WORDS,
  rows: SYS_IB_ROWS,
  text: SYS_IB_LINE_TEXT,
  edits: { connect: (model, view, from, to, at, line) => SYS_IB_ON(csConnect)(model, view, from, to, at, SYS_IB_ENTRY(line)), moveTo: SYS_IB_ON(csMoveTo), add: SYS_IB_ADD,
    remove: SYS_IB_ON(csRemove), rename: (model, view, id, text) => bdTypeGuard(model, SYS_IB_RENAME(model, view, id, text)), member: SYS_IB_MEMBER, field: SYS_IB_FIELD, owner: SYS_IB_OWNER },
});

export { SYS_IB_TYPE_DEF, SYS_IB_GEO, SYS_IB_PROBLEMS, SYS_IB_FLOW, SYS_IB_SPOT };
