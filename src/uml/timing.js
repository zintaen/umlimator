import { registerDiagramType, idTable } from '../core/registry.js';
import { copyOf, usedIds, jsonText, labelOr, elName, labelProblem } from '../core/model.js';
import { apply } from '../core/apply.js';
import { interactionEvery } from './interaction.js';
import { esc, fit, textW, widest } from '../core/text.js';
import { SHAPE, r2 } from '../draw/shapes.js';
import { TR, layoutTimeRuler } from '../layout/timeruler.js';
import { TR_MAX } from './transition.js';
import { brLines } from '../typed/draw.js'; // a typed line's ends (TYPED.lines): a message's arrowheads

/* ---------- the timing diagram, uml.timing (work package 6.5, notes/stage-6.md §7 and §8) ----------
   Lifelines (nodeIds) are lanes stacked down the page, each drawn in the states form (a step line over its `states`, top to
   bottom) or, with present.<id>.as "values", the values form (a band crossed at each change, its value inside). The view's
   `timeline` holds its changes ({ id, lifeline, at, state }, drawn by `at`) and its time and duration constraints; its
   inline uml.Message lines are drawn from the sender's level at sentAt to the receiver's at receivedAt. The geometry is
   src/layout/timeruler.js's; this file measures the view into its input and turns its output into svgOf's geometry: lanes,
   state rows, changes, constraints and the ruler as nodes (a change, a constraint: their own ids; a state row
   `<lifeline>-><state>` and the ruler `->ruler`: geometry ids no element has, notes/stage-5.md §6), messages as lines, steps
   and bands in the type's `under` layer. Then the validators, describe(), the legend, the PDF's rows and the gesture hooks
   of §8, which write a time item by `set` of the view's timeline path. Ships in lib/umlimator-all.js only. */

const TM_ARR = x => (Array.isArray(x) ? x : []), TM_OBJ = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const TM_HAS = x => x != null && x !== '' && !(typeof x === 'string' && x.trim() === ''); // text of only spaces shows nothing, as "" (audit 52)
const TM = { name: 12, text: 10.5, lbl: 16, mark: 14 }; // a lane's name, a state's or a value's text; a message's label's and a constraint's height
const TM_SORTS = ['call', 'async', 'reply'];
// the sequence type's ends for these sorts (sequence.js's SQ_END): a call filled, async open, a reply dashed and open
const TM_END = { call: { from: 'none', to: 'arrow' }, async: { from: 'none', to: 'open' }, reply: { from: 'none', to: 'open', dashed: true } };
const TM_KIND = { __proto__: null, 'uml.DurationConstraint': 'duration', 'uml.TimeConstraint': 'time' }; // no Object.prototype key is a kind (audit 26)
const TM_RULER = '->ruler', tmRowId = (lane, state) => `${lane}->${state}`; // geometry ids: no element id holds '->' (model.md rule 5)

// every change, message and constraint in the model, by kind (interaction.js, shared with the sequence and communication hints)
const tmEvery = interactionEvery;
const tmView = (model, view) => (TM_OBJ(view) ? view : TM_ARR(model && model.views).find(v => TM_OBJ(v) && v.id === view)) || null;
const tmProps = x => (TM_OBJ(x && x.props) ? x.props : {});
const tmName = elName;
const tmHead = n => tmName(n) + (TM_HAS(tmProps(n).represents) ? ' : ' + tmProps(n).represents : ''); // "worker : OrderWorker"
const tmStereo = n => TM_ARR(tmProps(n).stereotypes).filter(TM_HAS).map(String);
const tmSt = n => tmStereo(n).map(t => `«${t}»`).join(' '), tmShown = n => [tmSt(n), tmHead(n)].filter(TM_HAS).join(' '); // its «stereotypes»: a line over its name, and first in describe() (audit 17); F2 edits tmHead
const tmStates = n => [...new Set(TM_ARR(tmProps(n).states).filter(TM_HAS).map(String))]; // a state listed twice is one row
// a lone colon: '::' is part of a name (Shop::Worker). Found by indexOf and the parts trimmed, not by splitting on
// /\s*(?<!:):(?!:)\s*/, which took time in the square of a run of spaces (audit 53, as tmParse's in audit 50)
const tmSep = (s, from = 0) => { for (let k = s.indexOf(':', from); k >= 0; k = s.indexOf(':', k + 1)) if (s[k - 1] !== ':' && s[k + 1] !== ':') return k; return -1; };
const tmNameType = s => { // `a : B : C` is a, represents B:C
  const parts = []; for (let i = 0, k = tmSep(s); ; k = tmSep(s, i)) { if (k < 0) { parts.push(s.slice(i)); break; } parts.push(s.slice(i, k)); i = k + 1; }
  return [parts.length > 1 ? parts[0].trimEnd() : parts[0], parts.slice(1).map(x => x.trim()).join(':').trim()]; };
const tmLabel = x => (TM_HAS(x.label) ? String(x.label) : '');
// a message's drawn text: its «stereotypes», then its label (audit 19); F2 takes the «…» off before it reads the rest
const tmMsgText = m => [tmSt(m), tmLabel(m)].filter(TM_HAS).join(' ');
const tmPlural = (k, w) => `${k} ${k === 1 ? w : w + 's'}`;

/* The view read once: its lanes (nodeIds that are nodes), every node by id, the timeline's changes and constraints, its
   messages, the unit, and each lane's form; shown: the constraints drawn (one on a hidden lifeline's change is not, §7.2) */
const tmOwn = (o, k) => { try { return TM_OBJ(o) && Object.hasOwn(o, k) ? o[k] : undefined; } catch { return undefined; } };
function tmBuild(model) {
  const ns = TM_ARR(model && model.nodes), es = TM_ARR(model && model.edges), vs = TM_ARR(model && model.views), item = x => TM_OBJ(x) && typeof x.id === 'string';
  const N = new Map(), E = new Map(), mnIdxMap = new Map(), meIdxMap = new Map(), viewIdx = new Map();
  for (let i = 0; i < ns.length; i++) {
    const n = ns[i];
    if (!mnIdxMap.has(n)) mnIdxMap.set(n, i);
    if (TM_OBJ(n) && typeof n.id === 'string' && !N.has(n.id)) N.set(n.id, n);
  }
  for (let i = 0; i < es.length; i++) {
    const e = es[i];
    if (!meIdxMap.has(e)) meIdxMap.set(e, i);
    if (item(e) && !E.has(e.id)) E.set(e.id, e);
  }
  for (let i = 0; i < vs.length; i++) {
    const v = vs[i];
    if (!viewIdx.has(v)) viewIdx.set(v, i);
  }
  return { N, E, mnIdx: x => mnIdxMap.get(x) ?? -1, meIdx: x => meIdxMap.get(x) ?? -1, viewIdx };
}
const TM_CTX_SEEN = new WeakMap(), TM_NULL_VIEW = Symbol('null-view');
function tmCtx(model, view) {
  if (!TM_OBJ(model)) return tmBuild(model);
  const ns = Array.isArray(model.nodes) ? model.nodes : null, es = Array.isArray(model.edges) ? model.edges : null, vs = Array.isArray(model.views) ? model.views : null;
  const nn = ns ? ns.length : 0, en = es ? es.length : 0, vn = vs ? vs.length : 0;
  const n0 = nn ? ns[0] : undefined, nLast = nn ? ns[nn - 1] : undefined, e0 = en ? es[0] : undefined, eLast = en ? es[en - 1] : undefined;
  const vk = TM_OBJ(view) ? view : TM_NULL_VIEW, c = TM_CTX_SEEN.get(model);
  if (c && c.nodes === ns && c.edges === es && c.views === vs && c.nn === nn && c.en === en && c.vn === vn
    && c.n0 === n0 && c.nLast === nLast && c.e0 === e0 && c.eLast === eLast && !c.seen.has(vk)) {
    c.seen.add(vk); return c.ctx;
  }
  const ctx = tmBuild(model);
  TM_CTX_SEEN.set(model, { nodes: ns, edges: es, views: vs, nn, en, vn, n0, nLast, e0, eLast, seen: new Set([vk]), ctx });
  return ctx;
}
function tmIndex(model, V, ctx = null) {
  const TL = TM_OBJ(V.timeline) ? V.timeline : {}, item = x => TM_OBJ(x) && typeof x.id === 'string';
  let mN = ctx ? ctx.N : null;
  if (!mN) { mN = new Map(); TM_ARR(model && model.nodes).forEach(n => { if (TM_OBJ(n) && typeof n.id === 'string' && !mN.has(n.id)) mN.set(n.id, n); }); }
  const vns = TM_ARR(V.nodes);
  let N = mN;
  if (vns.length) {
    const vN = new Map();
    for (const n of vns) if (TM_OBJ(n) && typeof n.id === 'string' && !vN.has(n.id)) vN.set(n.id, n);
    if (vN.size) N = { has: id => vN.has(id) || mN.has(id), get: id => vN.get(id) ?? mN.get(id) };
  }
  // its messages: each the view holds, or a model message it lists by id, as a sequence view lists one (audit 29); once each
  let E = ctx ? ctx.E : null;
  if (!E) { E = new Map(); TM_ARR(model && model.edges).forEach(e => { if (item(e) && !E.has(e.id)) E.set(e.id, e); }); }
  const changes = TM_ARR(TL.changes).filter(item), cons = TM_ARR(TL.constraints).filter(item), msgs = [...new Set(TM_ARR(V.edges).map(e => (typeof e === 'string' ? E.get(e) : e)))].filter(e => item(e) && e.type === 'uml.Message');
  const heads = [...new Set(TM_ARR(V.nodeIds))].filter(id => N.has(id) && N.get(id).type === 'uml.Lifeline').map(id => N.get(id)), P = TM_OBJ(V.present) ? V.present : {};
  const unit = TM_HAS(TL.unit) ? String(TL.unit) : null, t = x => `${x}${unit ? ' ' + unit : ''}`;
  const name = id => (N.has(id) ? tmName(N.get(id)) : String(id)), C = new Map(changes.map(c => [c.id, c]));
  const byLane = new Map(), saidCache = new Map(), byMsg = new Map(), byCon = new Map();
  for (const c of changes) { let a = byLane.get(c.lifeline); if (!a) byLane.set(c.lifeline, a = []); a.push(c); }
  for (const m of msgs) if (!byMsg.has(m.id)) byMsg.set(m.id, m);
  for (const c of cons) if (!byCon.has(c.id)) byCon.set(c.id, c);
  const H = new Map(heads.map(n => [n.id, n])), hid = id => C.has(id) && !H.has(C.get(id).lifeline); // a change of a hidden lifeline
  // drawn: the messages layoutTimeRuler draws, both ends lanes here and both times numbers within ±1e300 (audit 39): describe()
  // and the PDF's rows say only these, never 'at undefined ms' for one the picture leaves out
  const timed = tmNum, at = id => C.has(id) && tmNum(C.get(id).at);
  const drawn = msgs.filter(m => H.has(m.from) && H.has(m.to) && timed(tmProps(m).sentAt) && timed(tmProps(m).receivedAt));
  return { N, H, heads, changes, byLane, C, cons, byCon, shown: cons.filter(c => !hid(c.from) && !hid(c.to)), msgs, byMsg, drawn, unit, t, name, values: id => tmOwn(tmOwn(P, id), 'as') === 'values',
    // the same for the changes and constraints said: a change with no time, and a constraint on one, are not drawn; of two
    // changes at one instant only the one whose id sorts last is (layoutTimeRuler, change-instant), and a constraint of a kind
    // neither time nor duration is not (audit 40): describe(), the PDF's rows and the lane's name say these
    said: id => {
      let r = saidCache.get(id); if (r) return r;
      const all = (byLane.get(id) || []).filter(c => timed(c.at)).sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
      r = all.filter((c, i) => !(all[i + 1] && all[i + 1].at === c.at));
      saidCache.set(id, r);
      return r;
    },
    marked: cons.filter(c => TM_KIND[c.type] && !hid(c.from) && !hid(c.to) && at(c.from) && (TM_KIND[c.type] === 'time' || at(c.to))) };
}

/* ---- names (§9): a change's, a message's, a constraint's, said the same in the picture, describe() and the PDF ---- */
const tmSort = m => (TM_SORTS.includes(tmProps(m).sort) ? tmProps(m).sort : 'call');
const tmChangeSaid = (X, c) => `${X.name(c.lifeline)}: ${c.state ?? ''} from ${X.t(c.at)}`;
const tmMsgSaid = (X, m) => { const p = tmProps(m), t = tmMsgText(m), s = tmSort(m);
  return `${s[0].toUpperCase() + s.slice(1)}${t ? ' ' + t : ''} from ${X.name(m.from)} at ${X.t(p.sentAt)} to ${X.name(m.to)} at ${X.t(p.receivedAt)}`; };
const tmConSaid = (X, c) => { const a = X.C.get(c.from), b = X.C.get(c.to), t = tmLabel(c);
  if (TM_KIND[c.type] === 'time') return `Time constraint${t ? ' ' + t : ''}${a ? ` on ${X.name(a.lifeline)} at ${X.t(a.at)}` : ''}`;
  const [p, q] = a && b && b.at < a.at ? [b, a] : [a, b];
  return `${TM_KIND[c.type] === 'duration' ? 'Duration constraint' : 'Constraint'}${t ? ' ' + t : ''}${p && q ? ` on ${X.name(p.lifeline)}${q.lifeline !== p.lifeline ? ` and ${X.name(q.lifeline)}` : ''} from ${X.t(p.at)} to ${X.t(q.at)}` : ''}`; };

/* ---- F2's micro-syntax (§8.1): `text`, `text @ t`, `text @ t1 → t2` (or ->); times are numbers in the view's unit. A
   text whose part after its last @ is not one or two numbers is all text (an address with @ is a name) ---- */
// cut at the last @ by index and trimmed, not by a lazy match before \s*@, which took time in the square of a run of spaces (audit 50)
function tmParse(text) {
  const s = String(text ?? '').trim(), k = s.lastIndexOf('@'), m = k < 0 ? null : [s, s.slice(0, k), s.slice(k + 1)];
  const ts = m ? m[2].split(/→|->/).map(x => x.trim()) : [];
  if (!m || ts.length > 2 || ts.some(x => !/^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(x) || !Number.isFinite(Number(x)))) return { text: s, times: [] };
  return { text: m[1].trim(), times: ts.map(Number) };
}
const tmPrint = (text, ...times) => `${text ?? ''}${times.length ? ' @ ' + times.join(' → ') : ''}`;

/* ---- layout: the view as layoutTimeRuler's input (§6.2), measured with textW in the host's measure ---- */
function tmInput(model, V, X = tmIndex(model, V)) {
  const w = (t, px = TM.text) => Math.ceil(textW(String(t ?? ''), px));
  return {
    lanes: X.heads.map(n => { const vals = X.values(n.id);
      // a name the author broke (a Mermaid <br>): a line each, its room grown for them (audit 22)
      const ls = brLines(tmHead(n));
      return { id: n.id, name: { w: Math.max(widest(ls, l => w(l, TM.name)), w(tmSt(n))), h: (tmSt(n) ? 2 * TM.lbl : TM.lbl) + (ls.length - 1) * TM.lbl }, form: vals ? 'values' : 'states', rows: vals ? [] : tmStates(n).map(s => ({ state: s, w: widest(brLines(s), l => w(l)), n: brLines(s).length })),
        changes: (X.byLane.get(n.id) || []).map(c => ({ id: c.id, at: c.at, state: String(c.state ?? ''), w: widest(brLines(c.state), l => w(l)), n: brLines(c.state).length })) }; }), // a state the author broke: a line each, its row's pitch grown (audit 26)
    messages: X.msgs.map(m => { const t = tmMsgText(m), p = tmProps(m);
      return { id: m.id, from: m.from, to: m.to, sentAt: p.sentAt, receivedAt: p.receivedAt, ...(t ? { w: widest(brLines(t), l => w(l)) + 12, h: TM.lbl + (brLines(t).length - 1) * 13 } : { w: 0, h: 0 }) }; }), // a line each, as svgOf draws a box tall enough (audit 22)
    constraints: X.shown.map(c => { const t = tmLabel(c); return { id: c.id, kind: TM_KIND[c.type] ?? c.type, from: c.from, to: c.to, ...(t ? { w: widest(brLines(t), l => w(l)) + 6, h: TM.mark + (brLines(t).length - 1) * TR.rl } : { w: 0, h: 0 }) }; }), // a line each (audit 26)
    unit: X.unit,
  };
}

/* run(model, view): svgOf's geometry. Nodes: each lane (the lifeline, its name in the left column), its state rows, its
   changes' hit boxes, the constraints (their marks and labels) and the ruler; edges: the messages; tr: the ruler's output,
   for draw(); slots and problems from it; order (§9): lanes top to bottom, each with its state rows and its changes in time
   order, then messages by sentAt, then constraints, then the ruler */
function tmRun(model, view) {
  const V = tmView(model, view), X = tmIndex(model, V), o = layoutTimeRuler(tmInput(model, V, X)), x0 = o.ruler.x0;
  const nodes = [], order = [], changesAt = new Map();
  for (const h of o.changes) { const lid = X.C.get(h.id).lifeline; let a = changesAt.get(lid); if (!a) changesAt.set(lid, a = []); a.push(h); }
  o.lanes.forEach(l => { const n = X.N.get(l.id), vals = X.values(l.id), cs = X.said(l.id); // the changes drawn, as describe() counts them (audit 40)
    nodes.push({ id: l.id, shape: 'tm-lane', type: 'uml.Lifeline', label: tmHead(n), ...tmSt(n) ? { st: tmSt(n) } : {}, k: 'file', holder: true, x: l.x, y: l.y, w: l.w, h: l.h, nx: l.name.x, ny: l.name.y,
      aria: `${vals ? 'Value lifeline' : 'Lifeline'} ${tmHead(n)}${tmStereo(n).length ? ` (${tmStereo(n).join(', ')})` : ''}${vals ? '' : `, ${tmPlural(l.rows.length, 'state')}`}, ${tmPlural(cs.length, 'change')}` });
    order.push(l.id);
    l.rows.forEach(r => { const w = Math.ceil(widest(brLines(r.state), t => textW(t, TM.text))), id = tmRowId(l.id, r.state);
      const more = (brLines(r.state).length - 1) * TR.rl; // a line each, centred on the row's level (audit 26)
      nodes.push({ id, shape: 'tm-row', label: r.state, k: 'file', x: r2(x0 - TR.pad - w), y: r2(r.y - 8 - more / 2), w, h: 16 + more, aria: `State ${r.state} of ${tmName(n)}` }); order.push(id); });
    const at = changesAt.get(l.id);
    if (at) { at.sort((a, b) => a.x - b.x); for (const h of at) order.push(h.id); } });
  o.changes.forEach(h => { const c = X.C.get(h.id); nodes.push({ ...h, shape: 'tm-change', label: tmPrint(c.state, c.at), k: 'file', aria: tmChangeSaid(X, c) }); });
  o.marks.forEach(mk => { const c = X.byCon.get(mk.id), b = mk.lbl.w ? mk.lbl : { x: mk.pts[1][0] - 6, y: mk.pts[1][1] - 6, w: 12, h: 12 }; // a label-less one: round its line's middle
    nodes.push({ id: c.id, shape: 'tm-mark', kind: mk.kind, pts: mk.pts, lbl: mk.lbl, label: tmLabel(c), k: 'file', x: b.x, y: b.y, w: b.w, h: b.h, aria: tmConSaid(X, c) }); });
  const R = o.ruler, rw = Math.max(R.x1 - x0, 1), s = o.scale;
  const last = [...o.changes.map(h => X.C.get(h.id).at), ...o.lines.flatMap(l => [tmProps(X.byMsg.get(l.id)).sentAt, tmProps(X.byMsg.get(l.id)).receivedAt])].reduce((a, t) => (tmNum(t) && t > a ? t : a), s.t0); // the span of the times, not the room after
  nodes.push({ id: TM_RULER, shape: 'tm-ruler', label: X.unit ?? '', k: 'file', x: x0, y: R.y, w: rw, h: TR.ruler, ticks: R.ticks, unit: R.unit,
    aria: `Time ruler, ${s.t0} to ${X.t(last)}, a tick every ${X.t(s.step)}` });
  const byId = idTable(Object.fromEntries(nodes.map(n => [n.id, n])));
  const edges = o.lines.map(l => { const m = X.byMsg.get(l.id), p = tmProps(m), t = tmMsgText(m), sort = tmSort(m);
    return { id: m.id, _id: m.id, type: 'uml.Message', from: m.from, to: m.to, s: byId[m.from], t: byId[m.to], pts: l.pts, end: TM_END[sort], sort,
      label: tmPrint(t, p.sentAt, p.receivedAt), ...(t ? { lbl: { ...l.lbl, text: t } } : {}), aria: tmMsgSaid(X, m) }; });
  for (const e of [...edges].sort((a, b) => tmBy(tmProps(X.byMsg.get(a.id)).sentAt) - tmBy(tmProps(X.byMsg.get(b.id)).sentAt))) order.push(e.id);
  for (const mk of o.marks) order.push(mk.id);
  order.push(TM_RULER);
  return { nodes, edges, groups: [], byId, bounds: o.bounds, map: false, order, slots: o.slots, problems: o.problems, tr: o, legend: tmLegend(X, o) };
}

/* draw, under the lines (§7.1): the rules between lanes, then each step line and value band, --um-text at 1.5 px */
function tmDraw(g) {
  const o = g.tr; if (!o) return { under: '', over: '' };
  const L = new Map(o.lanes.map(l => [l.id, l])), path = pts => 'M' + pts.map(p => `${p[0]} ${p[1]}`).join('L');
  const rules = o.lanes.slice(1).map(l => `<path d="M${l.x} ${l.y}H${r2(l.x + l.w)}" stroke="var(--um-muted)" stroke-width="1"/>`).join('');
  const steps = o.steps.map(s => `<path class="tm-step" d="${path(s.pts)}" fill="none" stroke="var(--um-text)" stroke-width="1.5" stroke-linejoin="round"/>`).join('');
  const bands = o.bands.map(b => { const l = L.get(b.lane), m = r2(l.y + l.h / 2), bh = b.h ?? TR.band, up = r2(m - bh / 2), dn = r2(m + bh / 2);
    return b.segs.map(s => { const c = Math.min(4, (s.x1 - s.x0) / 2), a = r2(s.x0 + c), z = r2(s.x1 - c); // the edges cross over 8 px at each change
      return `<path class="tm-band" d="M${s.x0} ${m}L${a} ${up}H${z}L${s.x1} ${m}L${z} ${dn}H${a}Z" fill="none" stroke="var(--um-text)" stroke-width="1.5" stroke-linejoin="round"/>`
        + (s.text != null ? brLines(s.text).map((t, i, ls) => // a value its author broke: a line each, centred on the band's middle (audit 27)
          `<text x="${r2((s.x0 + s.x1) / 2)}" y="${r2(m + 4 + (i - (ls.length - 1) / 2) * TR.rl)}" text-anchor="middle" class="tm-value" fill="var(--um-text)" style="font:500 ${TM.text}px var(--um-sans, sans-serif)">${esc(fit(t, TM.text, Math.min(TR.cut, s.x1 - s.x0 - TR.room)))}</text>`).join('') : ''); }).join(''); }).join('');
  return { under: `<g class="tm-under">${rules}${steps}${bands}</g>`, over: '' };
}

/* the shapes, each a node the canvas selects, names and focuses (§6.7) */
const tmNode = (n, shape, inner) => `<g class="node ${shape}" data-id="${esc(n.id)}" data-shape="${shape}" tabindex="-1" role="img" aria-label="${esc(n.aria || n.label || n.id)}">${inner}</g>`;
const tmText = (x, y, t, px, w = 500, a = 'start', cls = '') => `<text x="${r2(x)}" y="${r2(y)}" text-anchor="${a}"${cls ? ` class="${cls}"` : ''} fill="var(--um-text)" style="font:${w} ${px}px var(--um-sans, sans-serif)">${esc(t)}</text>`;
SHAPE['tm-lane'] = { draw: n => tmNode(n, 'tm-lane', `<rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" class="n-body" fill="transparent"/>${n.st ? tmText(n.nx, n.ny + 12, fit(n.st, TM.text, TR.cut), TM.text) : ''}${brLines(n.label).map((l, i) => tmText(n.nx, n.ny + 12 + (n.st ? TM.lbl : 0) + i * TM.lbl, fit(l, TM.name, TR.cut), TM.name, 600, 'start', 'c-name')).join('')}`) };
SHAPE['tm-row'] = { draw: n => tmNode(n, 'tm-row', `<rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" fill="transparent"/>${brLines(n.label).map((l, i) => tmText(n.x + n.w, n.y + 12 + i * TR.rl, l, TM.text, 500, 'end')).join('')}`) };
SHAPE['tm-change'] = { draw: n => tmNode(n, 'tm-change', `<rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" class="n-body" fill="transparent"/>`) };
SHAPE['tm-mark'] = {
  draw(n) { const P = n.pts, d = n.kind === 'time' ? `M${P[0][0]} ${P[0][1]}V${P[1][1]}` : `M${P[0][0]} ${P[0][1]}V${P[1][1]}M${P[2][0]} ${P[2][1]}V${P[3][1]}`;
    const arrows = n.kind === 'time' ? '' : (() => { const [b, c] = [P[1], P[2]], k = Math.sign(c[0] - b[0]) || 1, y = b[1], tip = (x, s) => `M${r2(x + 7 * s)} ${r2(y - 3.5)}L${x} ${y}L${r2(x + 7 * s)} ${r2(y + 3.5)}`;
      return `<path d="M${b[0]} ${y}H${c[0]}${tip(b[0], k)}${tip(c[0], -k)}" fill="none" stroke="var(--um-muted)" stroke-width="1.2"/>`; })();
    return tmNode(n, 'tm-mark', `<rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" fill="transparent"/><path d="${d}" stroke="var(--um-muted)" stroke-width="${n.kind === 'time' ? 1.5 : 0.8}"/>${arrows}`
      + (n.label ? brLines(n.label).map((l, i) => tmText(n.lbl.x + (n.kind === 'time' ? 0 : n.lbl.w / 2), n.lbl.y + 11 + i * TR.rl, l, TM.text, 500, n.kind === 'time' ? 'start' : 'middle')).join('') : '')); },
};
SHAPE['tm-ruler'] = {
  draw(n) { const y = n.y, ticks = TM_ARR(n.ticks), last = ticks.filter(t => t.major).pop();
    const d = `M${n.x} ${y}H${r2(n.x + n.w)}` + ticks.map(t => `M${t.x} ${y}v${t.major ? TR.mark : 3}`).join('');
    const labels = ticks.filter(t => t.major).map(t => tmText(t.x, y + 18, t.label, TR.font, 500, 'middle')).join('');
    const unit = n.unit && last ? brLines(n.unit).map((l, i) => tmText(last.x + textW(last.label, TR.font) / 2 + 4, y + 18 + i * (TR.font + 2), l, TR.font, 500)).join('') : ''; // a line each (audit 26)
    return tmNode(n, 'tm-ruler', `<rect x="${n.x}" y="${y}" width="${n.w}" height="${n.h}" fill="transparent"/><path d="${d}" stroke="var(--um-muted)" stroke-width="1"/>${labels}${unit}`); },
};

/* the legend (pieces.js shows it): each sort of message, each kind of constraint and each lane form the view draws */
const TM_WORDS = { call: ['Call', 'the sender waits for it'], async: ['Async', 'the sender goes on'], reply: ['Reply', 'the answer to a call'] };
const tmKey = (name, says, svg) => `<span class="lgi" title="${esc(name + ' — ' + says)}"><svg class="lgs" viewBox="0 0 28 16" aria-hidden="true"><g stroke="var(--um-muted)" stroke-width="1.4" fill="none" stroke-linejoin="round">${svg}</g></svg><b>${esc(name)}</b><span>${esc(says)}</span></span>`;
function tmLegend(X, o) {
  const sorts = new Set(o.lines.map(l => tmSort(X.byMsg.get(l.id)))), kinds = new Set(o.marks.map(m => m.kind)), forms = new Set(o.lanes.map(l => (X.values(l.id) ? 'values' : 'states')));
  return [...TM_SORTS.filter(s => sorts.has(s)).map(s => tmKey(...TM_WORDS[s], `<path d="M2 8H17"${TM_END[s].dashed ? ' stroke-dasharray="3 2"' : ''}/>${s === 'call' ? '<path d="M17 4L26 8L17 12Z" fill="var(--um-muted)"/>' : '<path d="M17 4L26 8L17 12"/>'}`)),
    ...(kinds.has('duration') ? [tmKey('Duration constraint', 'how long may pass between two changes', '<path d="M2 4V12M26 4V12M2 8H26M8 5L2 8L8 11M20 5L26 8L20 11"/>')] : []),
    ...(kinds.has('time') ? [tmKey('Time constraint', 'when a change may happen', '<path d="M8 4V12"/>')] : []),
    ...(forms.has('states') ? [tmKey('States', 'the lifeline steps between its states', '<path d="M2 12H10V4H18V12H26" stroke="var(--um-text)"/>')] : []),
    ...(forms.has('values') ? [tmKey('Values', 'the lifeline\'s value between changes', '<path d="M2 8L5 3H12L15 8L18 3H26M2 8L5 13H12L15 8L18 13H26" stroke="var(--um-text)"/>')] : [])];
}

/* ---- validators (§7.2). Each problem: { level, rule, path, message, ids } ---- */
const TM_RULES = {
  'change-lifeline': 'a change names a lifeline of the model',
  'change-time': 'a change\'s at, and a message\'s sentAt and receivedAt, are numbers within ±1e300 (past it one is not drawn)',
  'change-state': 'in the states form, a change\'s state is one of its lifeline\'s states (else it is drawn on an extra row)',
  'change-instant': 'one lifeline has one change at an instant (of two, the one whose id sorts last is drawn)',
  'message-ends': 'a message joins one or two lifelines of the view',
  'message-times': 'a message is received no earlier than it is sent',
  sort: 'a timing message\'s sort is call, async or reply; any other is drawn as a call',
  'reply-call': 'a reply names in replyTo a call of the view going the other way, sent no later',
  'constraint-ends': 'a duration constraint\'s from and to are changes of the view; a time constraint has a from and no to',
  'constraint-order': 'a duration constraint\'s to is no earlier than its from',
  'timing-kinds': 'a timing view draws lifelines only: any other element it lists is not drawn',
  view: 'a timing view has no layout pins and is drawn left to right',
};
// a time layoutTimeRuler draws: a number within ±1e300 (past it the span is no number); validate() says the rest (audit 39)
const tmNum = x => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= 1e300;
// a time to sort by: a host's BigInt, which validate() reports as no number, sorts as one that is none (a - b throws on it: audit 29)
const tmBy = x => typeof x === 'bigint' ? NaN : x;
// why a time is refused, in change-time's words: a finite number past ±1e300 is a number the ruler cannot place (audit 40)
const tmFar = x => typeof x === 'number' && Number.isFinite(x);
const tmWhy = x => (tmFar(x) ? `is past ±1e300: not drawn` : 'is not a number');
function tmProblems(model, view) {
  const out = [], V = tmView(model, view); if (!TM_OBJ(model) || !V) return out;
  const ctx = tmCtx(model, V), vi = ctx.viewIdx.get(V) ?? -1, at = `views[${vi}]`, X = tmIndex(model, V, ctx), TL = TM_OBJ(V.timeline) ? V.timeline : {};
  const say = (rule, path, who, msg, level = 'error') => out.push({ level, rule, path, ids: who.filter(x => x != null), message: `${rule}: ${msg}` });
  const idxMap = xs => { let m; return x => { if (!m) { m = new Map(); for (let i = 0; i < xs.length; i++) if (!m.has(xs[i])) m.set(xs[i], i); } return m.get(x) ?? -1; }; };
  const cIdx = idxMap(TM_ARR(TL.changes)), kIdx = idxMap(TM_ARR(TL.constraints));
  const veIdx = idxMap(TM_ARR(V.edges)), meIdx = ctx.meIdx;
  const vnIdx = idxMap(TM_ARR(V.nodes)), mnIdx = ctx.mnIdx;
  const cPath = c => `${at}.timeline.changes[${cIdx(c)}]`, kPath = c => `${at}.timeline.constraints[${kIdx(c)}]`;
  const ePath = m => { const i = veIdx(m); return i >= 0 ? `${at}.edges[${i}]` : `edges[${meIdx(m)}]`; }; // a model message the view lists: at its own place
  const nPath = n => { const i = vnIdx(n); return i >= 0 ? `${at}.nodes[${i}]` : `nodes[${mnIdx(n)}]`; }, text = p => { if (p) out.push(p); };
  // a listed element that is no lifeline (no type, a comment, a class, a typo'd type): not drawn, so said, once each, where the view
  // first lists it, as the mindmap view says one (audit 31: it went without a word)
  const seenIds = new Set();
  TM_ARR(V.nodeIds).forEach((id, i) => { if (typeof id !== 'string') return; const dup = seenIds.has(id); seenIds.add(id);
    if (dup || !X.N.has(id)) return; const n = X.N.get(id), t = n.type;
    if (t !== 'uml.Lifeline') say('timing-kinds', `${at}.nodeIds[${i}]`, [id], `${jsonText(id)} (${jsonText(elName(n))}) ${t == null || t === '' ? 'has no type, so it is' : `is of type ${jsonText(t)}, which is`} no lifeline: not drawn`, 'warning');
    if (n.parent != null && (t === 'uml.Lifeline' || X.H.has(n.parent))) say('timing-kinds', `${nPath(n)}.parent`, [id, n.parent], `${tmName(n)} has parent ${jsonText(n.parent)}: a timing diagram has no owner boxes`); });
  // a value drawn as text that is not text: a lane's state (a row in the states form), the timeline's unit (the ruler and every
  // time), a change's state, said as a label is, never "[object Object]" in silence or as an unlisted state (audit 45)
  X.heads.forEach(n => { if (!X.values(n.id)) TM_ARR(tmProps(n).states).forEach((s, k) => text(labelProblem({ [`states[${k}]`]: s }, `${nPath(n)}.props`, `states[${k}]`))); });
  if (TM_HAS(TL.unit)) text(labelProblem(TL, `${at}.timeline`, 'unit'));
  const seen = new Map(), statesSet = new Map(), hasState = (n, st) => { let s = statesSet.get(n); if (!s) statesSet.set(n, s = new Set(tmStates(n))); return s.has(st); };
  X.changes.forEach(c => { const n = X.N.get(c.lifeline);
    if (c.parent != null) say('timing-kinds', cPath(c) + '.parent', [c.id, c.parent], `change ${c.id} has parent ${jsonText(c.parent)}: a timing diagram has no owner boxes`);
    if (!n || n.type !== 'uml.Lifeline') return say('change-lifeline', cPath(c) + '.lifeline', [c.id], `change ${c.id} names ${jsonText(c.lifeline)}, which is not a lifeline of the model`);
    if (!tmNum(c.at)) return say('change-time', cPath(c) + '.at', [c.id], `change ${c.id}'s time ${jsonText(c.at)} ${tmWhy(c.at)}`);
    if (!X.H.has(c.lifeline)) return; // a hidden lifeline keeps its changes, not drawn and not warned (§7.2)
    const odd = labelProblem(c, cPath(c), 'state'); if (odd) text(odd);
    else if (!X.values(c.lifeline) && !hasState(n, String(c.state ?? ''))) say('change-state', cPath(c) + '.state', [c.id, c.lifeline], `change ${c.id}'s state ${jsonText(c.state)} is not one of ${tmName(n)}'s states: drawn on an extra row`, 'warning');
    const k = `${c.lifeline} ${c.at}`; if (!seen.has(k)) seen.set(k, [n]); seen.get(k).push(c); });
  seen.forEach(([n, ...cs]) => { const ids = cs.map(c => c.id); // one warning an instant, naming all its changes and the one drawn
    if (cs.length > 1) say('change-instant', cPath(cs[1]) + '.at', ids, `${tmName(n)} changes ${cs.length > 2 ? cs.length + ' times' : 'twice'} at ${X.t(cs[0].at)} (${ids.slice(0, -1).join(', ')} and ${ids.at(-1)}): only ${[...ids].sort().pop()} is drawn`, 'warning'); });
  X.msgs.forEach(m => { const p = tmProps(m), off = [m.from, m.to].filter(id => !X.H.has(id));
    if (m.parent != null) say('timing-kinds', ePath(m) + '.parent', [m.id, m.parent], `message ${m.id} has parent ${jsonText(m.parent)}: a timing diagram has no owner boxes`);
    if (off.length) say('message-ends', ePath(m), [m.id, ...off], `${m.id} runs from ${m.from} to ${m.to}, and ${[...new Set(off)].join(' and ')} ${new Set(off).size > 1 ? 'are not lifelines' : 'is not a lifeline'} of view ${V.id}`);
    if (!tmNum(p.sentAt) || !tmNum(p.receivedAt)) say('change-time', ePath(m) + '.props', [m.id], tmFar(p.sentAt) && tmFar(p.receivedAt) ? `message ${m.id}'s sentAt ${jsonText(p.sentAt)} and receivedAt ${jsonText(p.receivedAt)} are not both within ±1e300: not drawn` : `message ${m.id}'s sentAt and receivedAt are not both numbers`);
    else if (p.receivedAt < p.sentAt) say('message-times', ePath(m) + '.props.receivedAt', [m.id], `${m.id} is received at ${X.t(p.receivedAt)}, before it is sent at ${X.t(p.sentAt)}`);
    if (!TM_SORTS.includes(p.sort)) say('sort', ePath(m) + '.props.sort', [m.id], `${m.id} has ${p.sort === undefined ? 'no sort' : `sort ${jsonText(p.sort)}`}, not one of ${TM_SORTS.join(', ')}: it is drawn as a call`, 'warning');
    else if (p.sort === 'reply') { const c = X.byMsg.get(p.replyTo);
      if (!c || tmSort(c) !== 'call' || c.from !== m.to || c.to !== m.from || !(tmProps(c).sentAt <= p.sentAt)) say('reply-call', ePath(m) + '.props.replyTo', [m.id, c && c.id], p.replyTo == null
        ? `${m.id} names no call in replyTo: a reply from ${X.name(m.from)} to ${X.name(m.to)} needs a call from ${X.name(m.to)} to ${X.name(m.from)} sent no later`
        : `${m.id} answers ${jsonText(p.replyTo)}, which is not a call of this view from ${X.name(m.to)} to ${X.name(m.from)} sent no later`); } }); // by name, never 'undefined' (audit 12)
  X.cons.forEach(c => { const kind = TM_KIND[c.type], a = X.C.get(c.from), b = X.C.get(c.to);
    if (c.parent != null) say('timing-kinds', kPath(c) + '.parent', [c.id, c.parent], `constraint ${c.id} has parent ${jsonText(c.parent)}: a timing diagram has no owner boxes`);
    if (!kind || (kind === 'time' ? !a || c.to != null : !a || !b)) return say('constraint-ends', kPath(c), [c.id], kind === 'time' ? `time constraint ${c.id} needs a change of the view in from, and no to` : kind ? `duration constraint ${c.id} needs two changes of the view in from and to` : `${c.id} is a ${jsonText(c.type)}, not a duration or time constraint`);
    if (kind === 'duration' && tmNum(a.at) && tmNum(b.at) && b.at < a.at) say('constraint-order', kPath(c) + '.to', [c.id, c.from, c.to], `${c.id} runs from ${X.t(a.at)} back to ${X.t(b.at)}`, 'warning'); });
  // view: the lanes go in nodeIds order and time runs left to right, so pins and another direction change nothing: said, as a
  // sequence view says them (audit 52: a timing view took both without a word)
  if (TM_OBJ(V.layout) && Object.keys(V.layout).length) say('view', at + '.layout', Object.keys(V.layout), `view ${V.id} pins ${Object.keys(V.layout).join(', ')}: a timing diagram places its lifelines in nodeIds order, so pins mean nothing`, 'warning');
  if (V.direction != null && V.direction !== 'right') say('view', at + '.direction', [], `view ${V.id} has direction ${jsonText(V.direction)}: a timing diagram is drawn left to right`, 'warning');
  return out;
}

/* ---- describe(): the view in words, lanes top to bottom, then messages in time order, then constraints ---- */
function tmDescribe(model, viewId) {
  const V = TM_ARR(model && model.views).find(x => TM_OBJ(x) && x.id === viewId); if (!V) throw new Error(`umlimator: no view ${jsonText(viewId)}`);
  const X = tmIndex(model, V);
  let shownCount = 0;
  const laneLines = X.heads.map(n => { const cs = X.said(n.id); shownCount += cs.length;
    return `${tmShown(n)}${X.values(n.id) ? ' (values)' : ''}: ${cs.length ? cs.map(c => `${c.state ?? ''} from ${X.t(c.at)}`).join('; ') : 'no change'}.`; });
  const out = [`${labelOr(V.title, V.id)}: a timing diagram of ${tmPlural(X.heads.length, 'lifeline')}, ${tmPlural(shownCount, 'change')}, ${tmPlural(X.drawn.length, 'message')} and ${tmPlural(X.marked.length, 'constraint')}${X.unit ? `, in ${X.unit}` : ''}.`, ...laneLines];
  [...X.drawn].sort((a, b) => tmBy(tmProps(a).sentAt) - tmBy(tmProps(b).sentAt)).forEach(m => out.push(tmMsgSaid(X, m) + '.'));
  X.marked.forEach(c => out.push(tmConSaid(X, c) + '.'));
  return out.join('\n');
}

const TM_PDF_MEMO = new WeakMap();
function tmPdfIdx(model, V) {
  const ns = TM_OBJ(model) && Array.isArray(model.nodes) ? model.nodes : null;
  const es = TM_OBJ(model) && Array.isArray(model.edges) ? model.edges : null;
  const vs = TM_OBJ(model) && Array.isArray(model.views) ? model.views : null;
  const nn = ns ? ns.length : 0, en = es ? es.length : 0, n0 = nn ? ns[0] : undefined, nLast = nn ? ns[nn - 1] : undefined, e0 = en ? es[0] : undefined, eLast = en ? es[en - 1] : undefined;
  const vn = Array.isArray(V.nodes) ? V.nodes : null, vnl = vn ? vn.length : 0;
  const ve = Array.isArray(V.edges) ? V.edges : null, vel = ve ? ve.length : 0;
  const vi = Array.isArray(V.nodeIds) ? V.nodeIds : null, vil = vi ? vi.length : 0;
  const vp = V.present, tl = TM_OBJ(V.timeline) ? V.timeline : null;
  const tlc = tl && Array.isArray(tl.changes) ? tl.changes : null, tlcl = tlc ? tlc.length : 0, tlc0 = tlcl ? tlc[0] : undefined, tlcLast = tlcl ? tlc[tlcl - 1] : undefined;
  const tlr = tl && Array.isArray(tl.constraints) ? tl.constraints : null, tlrl = tlr ? tlr.length : 0, tlr0 = tlrl ? tlr[0] : undefined, tlrLast = tlrl ? tlr[tlrl - 1] : undefined;
  const unit = tl ? tl.unit : undefined;
  const c = TM_PDF_MEMO.get(V);
  if (c && c.ns === ns && c.nn === nn && c.n0 === n0 && c.nLast === nLast && c.es === es && c.en === en && c.e0 === e0 && c.eLast === eLast && c.vs === vs
    && c.vn === vn && c.vnl === vnl && c.ve === ve && c.vel === vel && c.vi === vi && c.vil === vil && c.vp === vp
    && c.tl === tl && c.tlc === tlc && c.tlcl === tlcl && c.tlc0 === tlc0 && c.tlcLast === tlcLast
    && c.tlr === tlr && c.tlrl === tlrl && c.tlr0 === tlr0 && c.tlrLast === tlrLast && c.unit === unit) return c.val;
  const X = tmIndex(model, V);
  const msgsBy = new Map();
  for (const m of X.drawn) {
    let a = msgsBy.get(m.from); if (!a) msgsBy.set(m.from, a = []); a.push(m);
  }
  const consBy = new Map(), addCon = (lid, cn) => {
    let a = consBy.get(lid); if (!a) consBy.set(lid, a = []); a.push(cn);
  };
  for (const cn of X.marked) {
    const lf = X.C.has(cn.from) ? X.C.get(cn.from).lifeline : undefined;
    const lt = X.C.has(cn.to) ? X.C.get(cn.to).lifeline : undefined;
    if (lf !== undefined) addCon(lf, cn);
    if (lt !== undefined && lt !== lf) addCon(lt, cn);
  }
  const val = { X, msgsBy, consBy };
  TM_PDF_MEMO.set(V, { ns, nn, n0, nLast, es, en, e0, eLast, vs, vn, vnl, ve, vel, vi, vil, vp, tl, tlc, tlcl, tlc0, tlcLast, tlr, tlrl, tlr0, tlrLast, unit, val });
  return val;
}
/* the PDF's rows (4.9, §9): a lifeline's changes in time order, the messages it sends, the constraints on its changes */
function tmRows(model, view, id) {
  const V = tmView(model, view); if (!V) return null;
  const { X, msgsBy, consBy } = tmPdfIdx(model, V);
  if (!X.H.has(id)) return null;
  const mine = X.said(id), msgs = msgsBy.get(id) || [], cons = consBy.get(id) || [];
  return [...mine.map(c => `${X.t(c.at)}: ${c.state ?? ''}`),
    ...msgs.map(m => { const p = tmProps(m); return `${tmMsgText(m) || tmSort(m)} to ${X.name(m.to)} at ${X.t(p.sentAt)} → ${X.t(p.receivedAt)}`; }),
    ...cons.map(c => tmConSaid(X, c))];
}

/* ---- the gesture hooks (§8.1). Each takes the model and the view (or its id) and returns the commands of one transaction,
   { commands, say }, null to leave the gesture to the canvas's default, or { error } for the hint line. A transaction that
   would add an error the model did not have, or a change on another's instant, is never returned: { error } names the rule ---- */
function tmNewId(model, base) { // the base and the first number free in the model, time items and members included
  const used = new Set(); usedIds(model, used);
  const b = String(base).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'el'; let k = 1; while (used.has(b + k)) k++; return b + k;
}
const tmErr = error => ({ error });
const tmKeyOf = p => `${p.rule}|${[...p.ids].sort().join()}`, tmBad = p => p.level === 'error' || p.rule === 'change-instant'; // a change put on another's instant would not be drawn
function tmGuard(model, V, commands) {
  if (!Array.isArray(commands) || !commands.length) return commands;
  let next; try { next = apply(model, commands); } catch (x) { return tmErr(String(x && x.message || x)); }
  const was = new Set(tmProblems(model, V).filter(tmBad).map(tmKeyOf));
  const bad = tmProblems(next, tmView(next, V.id)).find(p => tmBad(p) && !was.has(tmKeyOf(p)));
  return bad ? tmErr(bad.message) : commands;
}
// a new time item, by set of the whole list (the core's add would put it in nodes or edges, §8.1), its id unused in the model
function tmPut(model, V, list, item) {
  const used = new Set(); usedIds(model, used);
  if (used.has(item.id)) return tmErr(`id ${item.id} is used already`);
  return { op: 'set', view: V.id, path: ['timeline', list], value: [...TM_ARR(TM_OBJ(V.timeline) && V.timeline[list]), item] };
}
// the minor tick (a fifth of the ruler's step) and the next one before or after t
const tmMinor = (model, V) => layoutTimeRuler(tmInput(model, V)).scale.step / 5;
const tmSnap = (t, minor, dir) => Number(((dir > 0 ? Math.floor(t / minor + 1e-9) + 1 : Math.ceil(t / minor - 1e-9) - 1) * minor).toPrecision(12));
// a state to put a change in: in the states form, one not listed is added to the lifeline's states in the same transaction
function tmState(X, lane, state) {
  const n = X.N.get(lane), have = tmStates(n);
  if (X.values(lane) || have.includes(state)) return { cmds: [], said: null };
  return { cmds: [{ op: 'set', id: lane, path: 'props.states', value: [...have, state] }], said: `added state ${state} to ${tmName(n)}` };
}
const tmSaid = (r, say) => (Array.isArray(r) && say ? { commands: r, say } : r);

/* add(model, view, entry, label, at): a lifeline (name, or `name : Type`) at the end of nodeIds; a change (its state or
   value typed) after the change selected, a minor tick on, else on the lifeline selected at the ruler's start, else at the
   slot `at` (its lane and t), moved on a minor tick at a time past its lifeline's changes; a time constraint on the change
   selected */
function tmAdd(model, view, entry, label, at) {
  const V = tmView(model, view), type = TM_OBJ(entry) ? entry.type : null; if (!V) return null;
  const X = tmIndex(model, V), text = String(label ?? '').trim(), sel = TM_ARR(TM_OBJ(at) && at.sel);
  const change = [...sel].reverse().map(id => X.C.get(id)).find(Boolean), lane = [...sel].reverse().find(id => X.H.has(id));
  if (type === 'uml.Lifeline') { const [name, rep] = tmNameType(text);
    const element = { id: tmNewId(model, name || 'lifeline'), type, ...(name ? { label: name } : {}), ...(TM_HAS(rep) ? { props: { represents: rep } } : {}) };
    return tmGuard(model, V, [{ op: 'add', element, view: V.id }]); }
  if (type === 'uml.StateInvariant') {
    if (!text) return tmErr('a change needs its state: type it');
    const minor = tmMinor(model, V), where = change && X.H.has(change.lifeline) ? { lane: change.lifeline, t: tmSnap(change.at, minor, 1) }
      : lane ? { lane, t: layoutTimeRuler(tmInput(model, V, X)).scale.t0 } : TM_OBJ(at) && X.H.has(at.parent) && Number.isFinite(at.t) ? { lane: at.parent, t: at.t } : null;
    if (!where) return tmErr('select a lifeline or a change first');
    const taken = new Set((X.byLane.get(where.lane) || []).map(c => c.at)); while (taken.has(where.t)) where.t = tmSnap(where.t, minor, 1); // the first free minor tick
    const s = tmState(X, where.lane, text), put = tmPut(model, V, 'changes', { id: tmNewId(model, 'change'), lifeline: where.lane, at: where.t, state: text }); if (put.error) return put;
    return tmSaid(tmGuard(model, V, [...s.cmds, put]), s.said && `Added the change; ${s.said}`); }
  if (type === 'uml.TimeConstraint') {
    if (!change) return tmErr('select the change a time constraint is on first');
    const put = tmPut(model, V, 'constraints', { id: tmNewId(model, 'time'), type, from: change.id, ...(text ? { label: text } : {}) }); if (put.error) return put;
    return tmGuard(model, V, [put]); }
  return null;
}

/* connect(model, view, from, to, at, line): a message between two lifelines at the slot's t (sent and received then), from
   one change's time to another's, or from a change to a lifeline at the change's time; a duration constraint between two
   changes, in time order. A reply answers the latest call back along it sent no later */
function tmConnect(model, view, from, to, at, line) {
  const V = tmView(model, view); if (!V) return null;
  const X = tmIndex(model, V), type = (line && line.type) || 'uml.Message', t0 = TM_OBJ(at) && Number.isFinite(at.t) ? at.t : 0;
  const end = id => (X.C.has(id) ? { lane: X.C.get(id).lifeline, t: X.C.get(id).at, c: X.C.get(id) } : X.H.has(id) ? { lane: id, t: t0 } : null), a = end(from), b = end(to);
  if (type === 'uml.DurationConstraint') {
    if (!a || !b || !a.c || !b.c || a.c === b.c) return tmErr('a duration constraint joins two changes: draw it from one change to another');
    const [p, q] = b.c.at < a.c.at ? [b.c, a.c] : [a.c, b.c], put = tmPut(model, V, 'constraints', { id: tmNewId(model, 'duration'), type, from: p.id, to: q.id }); if (put.error) return put;
    return tmGuard(model, V, [put]); }
  if (!a || !b) return tmErr('a message joins two lifelines of the view, or two changes on them');
  // a lifeline's end is never sent after the change it reaches, nor received before the change it leaves: the keyboard's slot
  // (no slot follows a lifeline: the ruler's end) would make every such message one received before it is sent
  if (!a.c && b.c) a.t = Math.min(a.t, b.t); else if (a.c && !b.c) b.t = Math.max(b.t, a.t);
  const props = { ...(TM_OBJ(line && line.props) ? copyOf(line.props) : {}) }, sort = TM_SORTS.includes(props.sort) ? props.sort : (props.sort = 'call');
  Object.assign(props, { sentAt: a.t, receivedAt: b.t });
  if (sort === 'reply') { const c = X.msgs.filter(m => tmSort(m) === 'call' && m.from === b.lane && m.to === a.lane && tmProps(m).sentAt <= a.t).sort((p, q) => tmBy(tmProps(q).sentAt) - tmBy(tmProps(p).sentAt))[0];
    if (c) props.replyTo = c.id; }
  return tmGuard(model, V, [{ op: 'add', element: { id: tmNewId(model, 'm'), type: 'uml.Message', from: a.lane, to: b.lane, props }, view: V.id, in: 'view' }]);
}

/* moveTo(model, view, id, at): a change dropped (at a slot: its t) or Alt + Left/Right (one minor tick), Alt + Up/Down on a
   states-form change (the state above or below); a message dropped (both times by the drop's t less its sentAt) or Alt +
   Left/Right (both by a minor tick); a lifeline Alt + Up/Down (its place in nodeIds). Anything else: null */
function tmMoveTo(model, view, id, at) {
  const V = tmView(model, view); if (!V || !TM_OBJ(at)) return null;
  const X = tmIndex(model, V), by = Array.isArray(at.by) ? at.by : null, c = X.C.get(id), m = X.byMsg.get(id);
  // a lane steps past the next lane drawn, never an id in nodeIds that draws none (audit 41): moved to where that lane is
  if (X.H.has(id)) { if (!by || by[0] || !by[1]) return null; const k = X.heads[X.heads.findIndex(n => n.id === id) + Math.sign(by[1])];
    return k ? [{ op: 'move', id, view: V.id, index: TM_ARR(V.nodeIds).indexOf(k.id) }] : []; }
  if (c) {
    if (by && by[1] && !by[0]) { const n = X.N.get(c.lifeline); if (!n || X.values(c.lifeline)) return [];
      const ss = tmStates(n), i = ss.indexOf(String(c.state)), k = (i < 0 ? ss.length : i) + Math.sign(by[1]); // an unlisted state: the extra row below
      return k < 0 || k >= ss.length ? [] : tmGuard(model, V, [{ op: 'set', id, path: 'state', value: ss[k] }]); }
    const t = by ? (by[0] ? tmSnap(c.at, tmMinor(model, V), by[0]) : null) : Number.isFinite(at.t) ? at.t : null;
    return t == null ? null : t === c.at ? [] : tmGuard(model, V, [{ op: 'set', id, path: 'at', value: t }]); }
  if (m) { const p = tmProps(m), d = by ? (by[0] && !by[1] ? Math.sign(by[0]) * tmMinor(model, V) : 0) : Number.isFinite(at.t) ? at.t - p.sentAt : null;
    if (d == null) return null; if (!d) return [];
    const nice = x => Number((x + d).toPrecision(12));
    return tmGuard(model, V, [{ op: 'set', id, path: 'props.sentAt', value: nice(p.sentAt) }, { op: 'set', id, path: 'props.receivedAt', value: nice(p.receivedAt) }]); }
  return null;
}

/* rename(model, view, id, text): F2. A change: `state` or `state @ t`; a message: `label`, `label @ t` or `label @ t1 → t2`;
   a constraint: its label; a lifeline: `name` or `name : Type`; a state's row: the state's name, in states and in every
   change of that lifeline in it; the ruler: the timeline's unit (empty removes it) */
function tmRename(model, view, id, text) {
  const V = tmView(model, view); if (!V) return null;
  const X = tmIndex(model, V), s = String(text ?? '').trim();
  // a change's or a message's text is capped as a transition's is (TR_MAX), with its words (audit 50)
  if (s.length > TR_MAX && (X.C.has(id) || X.byMsg.has(id))) return tmErr(`${X.C.has(id) ? 'a change' : 'a message'}'s text is over ${TR_MAX} characters`);
  if (id === TM_RULER) return [{ op: 'set', view: V.id, path: ['timeline', 'unit'], value: s || undefined }];
  const c = X.C.get(id);
  if (c) { const r = tmParse(s); if (r.times.length > 1) return tmErr('a change has one time: state @ t'); if (!r.text) return tmErr('a change needs its state');
    const st = X.H.has(c.lifeline) ? tmState(X, c.lifeline, r.text) : { cmds: [], said: null };
    return tmSaid(tmGuard(model, V, [...st.cmds, { op: 'set', id, path: 'state', value: r.text }, ...(r.times.length ? [{ op: 'set', id, path: 'at', value: r.times[0] }] : [])]), st.said && `Renamed the change; ${st.said}`); }
  const m = X.byMsg.get(id);
  if (m) { const pre = tmSt(m), r = tmParse(pre && s.startsWith(pre) ? s.slice(pre.length).trim() : s), [t1, t2] = r.times.length === 1 ? [r.times[0], r.times[0]] : r.times;
    return tmGuard(model, V, [{ op: 'set', id, path: 'label', value: r.text || undefined }, ...(r.times.length ? [{ op: 'set', id, path: 'props.sentAt', value: t1 }, { op: 'set', id, path: 'props.receivedAt', value: t2 }] : [])]); }
  if (X.byCon.has(id)) return [{ op: 'set', id, path: 'label', value: s || undefined }];
  if (X.H.has(id)) { const [name, rep] = tmNameType(s);
    if (!name) return tmErr('a lifeline needs a name');
    return [{ op: 'set', id, path: 'label', value: name }, ...(tmSep(s) >= 0 ? [{ op: 'set', id, path: 'props.represents', value: rep || undefined }] : [])]; }
  const k = String(id).indexOf('->'), lane = k > 0 ? String(id).slice(0, k) : null, was = k > 0 ? String(id).slice(k + 2) : null;
  if (lane && X.H.has(lane)) { const ss = tmStates(X.N.get(lane));
    if (!ss.includes(was)) return tmErr(`${was} is not one of ${X.name(lane)}'s listed states: add it to its states first`);
    if (!s) return tmErr('a state needs a name'); if (s !== was && ss.includes(s)) return tmErr(`${X.name(lane)} has a state ${s} already`);
    // states are the lifeline's, in the model: its changes in that state are rewritten in every timing view, not this one only (audit 33)
    return [{ op: 'set', id: lane, path: 'props.states', value: ss.map(x => (x === was ? s : x)) }, ...tmEvery(model).change.filter(x => x.lifeline === lane && String(x.state) === was).map(x => ({ op: 'set', id: x.id, path: 'state', value: s }))]; }
  return null;
}

/* remove(model, view, ids, fromModel): a change, a constraint or a message the view holds cannot be hidden (S17): Delete deletes
   it, and says so; a model message the view lists by id leaves this view only (audit 31). Delete on a lifeline hides it (its changes stay in the timeline, not drawn; its messages go with it, said with their
   count, decision 23); Shift + Delete deletes it, its changes and their constraints (the core's cascade). A state's row or
   the ruler is not deleted on its own */
function tmRemove(model, view, ids, fromModel) {
  const V = tmView(model, view); if (!V) return null;
  const X = tmIndex(model, V), hides = [], deletes = [], gone = { lane: [], hid: [], off: new Set() };
  const idSet = new Set(TM_ARR(ids)), vNodes = new Set(TM_ARR(V.nodes).filter(TM_OBJ).map(n => n.id)), vEdges = new Set(TM_ARR(V.edges)), msgSet = new Set(X.msgs);
  const mNodes = new Set(TM_ARR(model && model.nodes).filter(TM_OBJ).map(n => n.id));
  const mEdges = new Set(TM_ARR(model && model.edges).filter(TM_OBJ).map(e => e.id));
  const own = new Set(), at = new Map(), ownerOf = new Map();
  const putEl = (x0, isOwn, ownerId = null) => {
    for (const s = [[x0, ownerId]], seen = new Set(); s.length;) {
      const [x, up] = s.pop();
      if (!TM_OBJ(x) || typeof x.id !== 'string' || seen.has(x)) continue;
      seen.add(x);
      if (isOwn && !mNodes.has(x.id) && !mEdges.has(x.id)) own.add(x.id);
      if (!at.has(x.id)) at.set(x.id, x);
      if (up != null && !ownerOf.has(x.id)) ownerOf.set(x.id, up);
      for (const y of TM_ARR(x.members)) s.push([y, x.id]);
    }
  };
  TM_ARR(model && model.nodes).forEach(n => putEl(n, false));
  TM_ARR(model && model.edges).forEach(e => putEl(e, false));
  TM_ARR(V.nodes).forEach(n => putEl(n, true));
  TM_ARR(V.edges).forEach(e => putEl(e, true));
  const delSet = new Set(), hideMsgs = [], otherHide = [], otherDel = [];
  let hasTiming = false;
  for (const id of idSet) {
    if (id === TM_RULER || String(id).includes('->')) return tmErr('a state\'s row and the ruler go with their lifeline or view: rename a state with F2, or edit the lifeline\'s states');
    if (X.H.has(id)) { hasTiming = true; const del = fromModel || (!mNodes.has(id) && vNodes.has(id)); gone.lane.push(id);
      if (del) { deletes.push({ op: 'delete', id }); delSet.add(id); } else { gone.hid.push(id); hides.push({ op: 'hide', id, view: V.id }); }
      continue; }
    // a model message the view lists by id leaves this view only, as Delete takes any element of the model out of a view; it stays in
    // the model and every other view that lists it. Shift + Delete deletes it; one the view holds lives there, so goes (audit 31)
    if (!fromModel && X.byMsg.has(id) && vEdges.has(id)) { hasTiming = true; hideMsgs.push(id); continue; }
    if (X.C.has(id) || X.byMsg.has(id) || X.byCon.has(id)) { hasTiming = true; deletes.push({ op: 'delete', id }); delSet.add(id); continue; }
    if (fromModel || own.has(id)) { deletes.push({ op: 'delete', id }); delSet.add(id); otherDel.push(id); }
    else otherHide.push(id);
  }
  if (idSet.size && !hasTiming) return null;
  const allEdges = [...TM_ARR(model && model.edges), ...TM_ARR(V.edges)].filter(TM_OBJ);
  const expandDel = () => {
    for (let more = true; more;) {
      more = false;
      for (const c of X.changes) if (!delSet.has(c.id) && delSet.has(c.lifeline)) { delSet.add(c.id); more = true; }
      for (const k of X.cons) if (!delSet.has(k.id) && (delSet.has(k.from) || delSet.has(k.to))) { delSet.add(k.id); more = true; }
      for (const m of X.msgs) if (!delSet.has(m.id) && (delSet.has(m.from) || delSet.has(m.to) || delSet.has(tmProps(m).replyTo))) { delSet.add(m.id); more = true; }
      for (const e of allEdges) if (typeof e.id === 'string' && !delSet.has(e.id) && (delSet.has(e.from) || delSet.has(e.to))) { delSet.add(e.id); more = true; }
      for (const [id, up] of ownerOf) if (!delSet.has(id) && delSet.has(up)) { delSet.add(id); more = true; }
      for (const id of own) if (!delSet.has(id)) { const x = at.get(id); if (x && x.parent != null && delSet.has(x.parent)) { delSet.add(id); more = true; } }
    }
  };
  expandDel();
  for (const id of hideMsgs) if (!delSet.has(id)) { hides.push({ op: 'hide', id, view: V.id }); gone.off.add(id); }
  // a call taken off the view takes its replies with it, as its delete does (one the view lists by id leaves it, one it holds goes)
  if (!fromModel) {
    const offCalls = new Set(gone.off);
    for (let more = true; more;) {
      more = false;
      for (const m of X.msgs) {
        if (idSet.has(m.id) || delSet.has(m.id) || !offCalls.has(tmProps(m).replyTo)) continue;
        if (vEdges.has(m.id)) {
          if (!gone.off.has(m.id)) { hides.push({ op: 'hide', id: m.id, view: V.id }); gone.off.add(m.id); offCalls.add(m.id); more = true; }
        } else {
          deletes.push({ op: 'delete', id: m.id }); delSet.add(m.id); expandDel(); more = true;
        }
      }
    }
  }
  const holdsSubj = id => {
    if (V.subject == null || own.has(id)) return false;
    const x = at.get(id);
    if (!TM_OBJ(x)) return id === V.subject;
    for (const s = [x], seen = new Set(); s.length;) {
      const y = s.pop();
      if (!TM_OBJ(y) || seen.has(y)) continue;
      seen.add(y);
      if (y.id === V.subject) return true;
      for (const m of TM_ARR(y.members)) s.push(m);
    }
    return false;
  };
  const hidOther = [], keptSubj = [];
  let keptEdge = false;
  for (const id of otherHide) {
    if (delSet.has(id)) continue;
    if (holdsSubj(id)) keptSubj.push(id);
    else if (mEdges.has(id) && !Array.isArray(V.edges)) keptEdge = true;
    else { hides.push({ op: 'hide', id, view: V.id }); hidOther.push(id); }
  }
  const r = tmGuard(model, V, [...hides.filter(c => !delSet.has(c.id)), ...deletes]); if (!Array.isArray(r) || !r.length) return r;
  // what goes, read off the model after: the core's cascade takes a call's reply and a change's constraints too
  const next = apply(model, r), Y = tmIndex(next, tmView(next, V.id)), left = new Set([...Y.changes, ...Y.msgs, ...Y.cons].map(x => x.id));
  // each part said of its own lanes: a change by its lifeline, a message by its ends (a deleted lane's first); the rest with the hidden lanes, as before (audit 25)
  const hidL = new Set(gone.hid), delL = new Set(gone.lane.filter(id => !hidL.has(id))), on = (S, m) => S.has(m.from) || S.has(m.to);
  // what a deleted lifeline took from every other view: its changes and their constraints in each timing view, its messages anywhere (the core's cascade, audit 33),
  // its connectors in every communication view (a timing view holds none, so they are counted with the far ones: audit 35)
  const here = new Set([...X.changes, ...X.msgs, ...X.cons].map(x => x.id)), was = tmEvery(model), now = tmEvery(next), still = new Set(Object.values(now).flat().map(x => x.id));
  const away = Object.fromEntries(Object.entries(was).map(([w, xs]) => [w, xs.filter(x => !here.has(x.id) && !still.has(x.id)).length]));
  const list = (keep = () => true, far = false) => [[X.changes, 'change'], [X.msgs, 'message'], [[], 'connector'], [X.cons, 'constraint']].map(([xs, w]) => [xs.filter(x => !left.has(x.id) && !(gone.off.has(x.id) && kept.has(x.id)) && keep(x)).length + (far ? away[w] : 0), w])
    .filter(([c]) => c).map(([c, w]) => tmPlural(c, w)).join(', ').replace(/, ([^,]*)$/, ' and $1'); // "1 change, 2 messages and 1 constraint"
  const lane = id => (X.C.get(id) || {}).lifeline, mine = x => (X.C.get(x.id) === x ? delL.has(x.lifeline) : msgSet.has(x) ? on(delL, x) : delL.has(lane(x.from)) || delL.has(lane(x.to))); // a deleted lane's change, message or constraint
  const theirs = new Set(X.msgs.filter(m => on(hidL, m) && !on(delL, m)).map(m => m.id));
  // a model message the view lists by id only leaves the view: it stays in the model's edges, so it is not said deleted (audit 30)
  const kept = new Set(TM_ARR(next.edges).filter(TM_OBJ).map(e => e.id)), off = [...theirs].filter(id => !left.has(id) && kept.has(id)).length, n = theirs.size - off;
  const k = X.changes.filter(c => hidL.has(c.lifeline) && left.has(c.id)).length, its = hidL.size === 1 ? 'its' : 'their';
  const more = list(x => !theirs.has(x.id) && !mine(x)), all = list(undefined, true), ours = list(mine, true);
  const hid = [n ? `deleted ${its} ${tmPlural(n, 'message')}${more ? `, and ${more}` : ''}` : more && `deleted ${more}`,
    off && `${n ? 'took' : `took ${its}`} ${tmPlural(off, 'message')} off the view (${off === 1 ? 'it stays' : 'they stay'} in the model)`,
    k && `${its} ${k === 1 ? 'change stays' : 'changes stay'} in the timeline`].filter(Boolean); // only the clauses that hold (audit 5)
  // said as done: a lifeline the view holds as its own is deleted by Delete too, not hidden (audit 24)
  const dels = gone.lane.filter(id => delL.has(id)).map(X.name).join(', ');
  const said = gone.lane.length ? (!hidL.size ? `Deleted ${dels}${all ? ', ' + all : ''}` : [...(dels ? [`Deleted ${dels}${ours ? ', ' + ours : ''}`] : []), `Hid ${gone.hid.map(X.name).join(', ')}`, ...hid].join('; '))
    : all ? `Deleted ${all}: a change, a message or a constraint is deleted, not hidden` : '';
  // a message on a hidden lifeline is said with it (its off clause above), not again; one a deleted lane took is said deleted (audit 32)
  const offN = [...gone.off].filter(id => !theirs.has(id) && kept.has(id)).length;
  const took = offN ? `took ${tmPlural(offN, 'message')} off the view (${offN === 1 ? 'it stays' : 'they stay'} in the model)` : '';
  const moreParts = [];
  if (otherDel.length) moreParts.push(`deleted ${tmPlural(otherDel.length, 'other element')}`);
  if (hidOther.length) moreParts.push(`hid ${tmPlural(hidOther.length, 'element')}`);
  if (took) moreParts.push(took);
  for (const id of keptSubj) moreParts.push(`kept ${X.name(id)}, ${id === V.subject ? 'the' : 'which holds the'} view's subject: change the view's subject, or Shift + Delete deletes it`);
  if (keptEdge) moreParts.push('this view shows every line between its cards: Shift + Delete deletes a line');
  const extraSay = moreParts.join('; ');
  const say = said && extraSay ? `${said}; ${extraSay}` : said || extraSay.charAt(0).toUpperCase() + extraSay.slice(1);
  return { commands: r, say };
}

/* key(model, view, ids, key): S on a lifeline turns its values form on or off (present.<id>.as); any other key: null */
function tmKeyHook(model, view, ids, key) {
  const V = tmView(model, view); if (!V || (key !== 's' && key !== 'S')) return null;
  const X = tmIndex(model, V), ls = TM_ARR(ids).filter(id => X.H.has(id)); if (!ls.length) return null;
  const as = id => (X.values(id) ? undefined : 'values');
  return ls.map(id => ({ op: 'set', view: V.id, path: ['present', id, 'as'], value: as(id) })); // an id named __proto__ too: set writes own keys
}

/* owner(model, view, id, parent): timing diagrams have no container owners; allow null to clear malformed parents */
function tmOwner(model, view, id, parent) {
  const V = tmView(model, view), X = V ? tmIndex(model, V) : null;
  const c = X ? X.C.get(id) : tmEvery(model).change.find(y => y.id === id);
  const con = !c ? (X ? X.byCon.get(id) : tmEvery(model).constraint.find(y => y.id === id)) : null;
  const edge = !c && !con ? ((X && X.byMsg.get(id)) || [...TM_ARR(V && V.edges), ...TM_ARR(model && model.edges)].find(e => TM_OBJ(e) && e.id === id)) : null;
  const node = !c && !con && !edge ? (X ? X.N.get(id) : TM_ARR(model && model.nodes).find(n => TM_OBJ(n) && n.id === id)) : null;
  const x = c || con || edge || node;
  if (!x) return null;
  if ((x.parent ?? null) === (parent ?? null)) return [];
  if (parent == null) return null;
  if (c) return tmErr(`change-lifeline: change ${c.id} has no box owner; set its lifeline instead`);
  if (con) return tmErr(`timing-kinds: constraint ${con.id} has no owner in a timing diagram`);
  if (edge) return tmErr(`timing-kinds: message ${edge.id} has no owner in a timing diagram`);
  return tmErr(`timing-kinds: ${tmName(node)} has no owner in a timing diagram`);
}

/* ---- the type ---- */
const TM_STEREO = { key: 'stereotypes', label: 'Stereotypes', kind: 'list' };
const TM_TYPE = registerDiagramType('uml.timing', {
  untyped: null, // an element of no type is no lifeline: not drawn (audit 30)
  title: 'timing diagram',
  // the kinds of line it draws: any other a view lists is not drawn, which validate() says (src/core/model.js, audit 28)
  drawsOnly: ['uml.Message'],
  listedEdges: true, // draws only view.edges when given, none when omitted
  elements: [{ type: 'uml.Lifeline', label: 'Lifeline' }, { type: 'uml.StateInvariant', label: 'Change' }, { type: 'uml.TimeConstraint', label: 'Time constraint' }],
  lines: [...TM_SORTS.map(sort => ({ type: 'uml.Message', label: TM_WORDS[sort][0], props: { sort } })), { type: 'uml.DurationConstraint', label: 'Duration constraint' }],
  refs: { 'uml.Message': { 'props.replyTo': 'cascade' } },
  props: {
    'uml.Lifeline': [{ key: 'represents', label: 'Represents', kind: 'text' }, { key: 'states', label: 'States', kind: 'list' }, TM_STEREO],
    'uml.Message': [{ key: 'sort', label: 'Sort', kind: 'enum', options: TM_SORTS }, { key: 'replyTo', label: 'Reply to', kind: 'text', drawn: false }, TM_STEREO],
  },
  layout: { run: tmRun, pins: false, direction: 'right' },
  draw: tmDraw,
  member: { holds: () => false }, // nothing here draws members: the panel offers no Members rows (audit 18)
  validate: tmProblems,
  rules: TM_RULES,
  describe: tmDescribe,
  rows: tmRows,
  edits: { connect: tmConnect, moveTo: tmMoveTo, add: tmAdd, remove: tmRemove, rename: Object.assign(tmRename, { empty: (model, view, id) => id === TM_RULER }), key: tmKeyHook, owner: tmOwner }, // F2 emptied on the ruler: no unit (audit 18)
});

export { TM_TYPE, TM_RULES, TM_RULER, tmRowId, tmInput, tmRun, tmDraw, tmProblems, tmDescribe, tmRows, tmParse, tmPrint, tmAdd, tmConnect, tmMoveTo, tmRename, tmRemove, tmKeyHook };
