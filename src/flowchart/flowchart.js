import { registerDiagramType } from '../core/registry.js';
import { esc, fit, textW, widest } from '../core/text.js';
import { SHAPE, boxOut, portsOn, r2 } from '../draw/shapes.js';
import { extraEnds, layoutTyped } from '../typed/layout.js';
import { commentConnect, umlModelMemo } from '../uml/class.js'; // SHAPE.note, a comment's look too
import { flowWrap } from '../uml/flow.js'; // and SHAPE.diamond, SHAPE.initial's circle, read only
import { snKindName, snLineName } from '../uml/structure.js';
import { usedIds, jsonText, labelOr, elName, isGone } from '../core/model.js';
import { goneIn, liveLine } from '../typed/draw.js';

/* ---------- the flowchart, flowchart (work package M2.3, notes/milestone-2.md §7.2) ----------
   Ten symbols: the decision is stage 4's diamond and the connector a circle over SHAPE.initial's outline, both read only;
   the database is drawn over the map's cylinder's outline with a lid line of its own (the cylinder's det is tinted by a map
   kind); the other seven are this file's, each with size, out, inset (a line's end slid onto it, stage 4 §4.2), face, ports
   and draw. A node's text is flowWrap's, three lines of 180 px, then cut, inside the shape's text box (its padding per
   side, FC_SHAPES). Flows are solid with a filled arrow, their labels cut at 280 px. Laid out down unless the view says
   right (model.md row 21), gap 48 with gapAfter's widening, labelGaps, repair and reroute off (§11). Ships in
   lib/umlimator-all.js only. */

const FC_OBJ = x => x !== null && typeof x === 'object' && !Array.isArray(x), FC_ARR = x => (Array.isArray(x) ? x : []);
const FC_TXT = x => (x != null && String(x).trim() !== '' ? String(x).trim() : '');
const FC = { px: 12, lh: 16, max: 180, padX: 12, padY: 8, minW: 96, minH: 40, slant: 14, wave: 5, slope: 12, side: 8, line: 'var(--um-muted)', ink: 'var(--um-text)', bg: 'var(--um-stage-bg)' };
// each node type: its shape and its word (accessible names, the PDF, the legend)
const FC_LOOK = {
  'flow.Terminator': ['terminator', 'Terminator'], 'flow.Process': ['process', 'Process'], 'flow.Decision': ['diamond', 'Decision'],
  'flow.InputOutput': ['io', 'Input/output'], 'flow.PredefinedProcess': ['predefined', 'Predefined process'], 'flow.Document': ['doc', 'Document'],
  'flow.Database': ['database', 'Database'], 'flow.ManualInput': ['manual', 'Manual input'], 'flow.Delay': ['delay', 'Delay'],
  'flow.Connector': ['connector', 'Connector'], 'uml.Comment': ['note', 'Comment'],
};
const FC_NODES = Object.keys(FC_LOOK).filter(t => t !== 'uml.Comment'); // what a flow may end on
// a flowchart node: one of those, or an element of no type (or ""), drawn and named as a node (untyped: 'Node', audit 42)
const fcNode = x => FC_OBJ(x) && (x.type == null || x.type === '' || FC_NODES.includes(x.type));
// another kind in words, "Use case", as C4 and information flow say it (audit 25); "a"/"an" before a word
const fcKind = t => (String(t ?? '').includes('.') ? snKindName(t) : String(t || 'Node')), fcA = w => (/^(?!us|uni)[aeiou]/i.test(w) ? 'an ' : 'a ') + w;
const fcLook = x => (Object.hasOwn(FC_LOOK, x.type) ? FC_LOOK[x.type] : ['process', fcKind(x.type)]);

/* ---- the shapes ---- */
const arcIn = (r, u) => r - Math.sqrt(Math.max(0, r * r - Math.min(r, Math.abs(u)) ** 2)); // a circle's depth at u from its axis
const grow = (n, d) => ({ x: n.x - d, y: n.y - d, w: n.w + 2 * d, h: n.h + 2 * d });
const WAVE = FC.wave / 0.2887; // a cubic's control offset that swings its curve by FC.wave each way
// the document's wavy bottom at u (0 at its right, 1 at its left): how far above the box's bottom it is
const waveIn = u => FC.wave - 3 * WAVE * u * (1 - u) * (2 * u - 1);
// [text padding left, right, top, bottom] past FC.padX and FC.padY, out(n, d), inset(n, side, t), det(n): a shape's own
const FC_SHAPES = {
  process: [() => [0, 0, 0, 0], boxOut(0), () => 0],
  terminator: [h => [h / 4, h / 4, 0, 0], (n, d = 0) => boxOut(n.h / 2)(n, d),
    (n, s, t) => { const r = n.h / 2; return s === 'L' || s === 'R' ? arcIn(r, t - n.y - r) : t < n.x + r ? arcIn(r, n.x + r - t) : t > n.x + n.w - r ? arcIn(r, t - n.x - n.w + r) : 0; }],
  io: [() => [FC.slant, FC.slant, 0, 0], (n, d = 0) => { const { x, y, w, h } = grow(n, d), k = FC.slant; return `M${r2(x + k)} ${r2(y)}H${r2(x + w)}L${r2(x + w - k)} ${r2(y + h)}H${r2(x)}Z`; },
    (n, s, t) => { const k = FC.slant, v = Math.min(1, Math.max(0, (t - n.y) / n.h)), u = Math.max(0, Math.min(1, (n.x + k - t) / k)), b = Math.max(0, Math.min(1, (t - n.x - n.w + k) / k));
      return s === 'L' ? k * (1 - v) : s === 'R' ? k * v : s === 'T' ? n.h * u : n.h * b; }],
  predefined: [() => [FC.side, FC.side, 0, 0], boxOut(0), () => 0,
    n => `<path d="M${r2(n.x + FC.side)} ${r2(n.y)}V${r2(n.y + n.h)}M${r2(n.x + n.w - FC.side)} ${r2(n.y)}V${r2(n.y + n.h)}" class="n-det" stroke="${FC.line}"/>`],
  doc: [() => [0, 0, 0, 2 * FC.wave], (n, d = 0) => { const { x, y, w, h } = grow(n, d), b = y + h - FC.wave;
    return `M${r2(x)} ${r2(y)}H${r2(x + w)}V${r2(b)}C${r2(x + 2 * w / 3)} ${r2(b - WAVE)} ${r2(x + w / 3)} ${r2(b + WAVE)} ${r2(x)} ${r2(b)}Z`; },
  (n, s, t) => (s === 'B' ? waveIn(Math.max(0, Math.min(1, (n.x + n.w - t) / n.w))) : 0), null, n => [n.y, n.y + n.h - FC.wave]],
  // the map's cylinder's outline; its lid's front edge drawn here, in the typed line colour
  database: [() => [0, 0, 12, 6], (n, d = 0) => SHAPE.cylinder.out(n, d), (n, s, t) => SHAPE.cylinder.inset(n, s, t),
    n => { const ry = SHAPE.cylinder.ry(n); return `<path d="M${r2(n.x)} ${r2(n.y + ry)}A${r2(n.w / 2)} ${ry} 0 0 0 ${r2(n.x + n.w)} ${r2(n.y + ry)}" class="n-det" fill="none" stroke="${FC.line}"/>`; },
    n => SHAPE.cylinder.face(n)],
  manual: [() => [0, 0, FC.slope, 0], (n, d = 0) => { const { x, y, w, h } = grow(n, d); return `M${r2(x)} ${r2(y + FC.slope)}L${r2(x + w)} ${r2(y)}V${r2(y + h)}H${r2(x)}Z`; },
    (n, s, t) => (s === 'T' ? FC.slope * Math.max(0, Math.min(1, 1 - (t - n.x) / n.w)) : s === 'L' && t < n.y + FC.slope ? n.w * (n.y + FC.slope - t) / FC.slope : 0), null, n => [n.y + FC.slope, n.y + n.h]],
  delay: [h => [0, h / 2, 0, 0], (n, d = 0) => { const { x, y, w, h } = grow(n, d), r = h / 2; return `M${r2(x)} ${r2(y)}H${r2(x + w - r)}A${r2(r)} ${r2(r)} 0 0 1 ${r2(x + w - r)} ${r2(y + h)}H${r2(x)}Z`; },
    (n, s, t) => { const r = n.h / 2; return s === 'R' ? arcIn(r, t - n.y - r) : (s === 'T' || s === 'B') && t > n.x + n.w - r ? arcIn(r, t - n.x - n.w + r) : 0; }],
};
const fcG = (n, shape, said, inner) => `<g class="node ${shape}" data-id="${esc(n.id)}" data-shape="${shape}" tabindex="-1" role="img" aria-label="${esc(n.aria || said)}">${inner}</g>`;
const fcBody = d => `<path d="${d}" class="n-mask"/><path d="${d}" class="n-body" fill="${FC.bg}" stroke="${FC.line}"/>`;
const fcText = (cx, y, t) => `<text x="${r2(cx)}" y="${r2(y)}" text-anchor="middle" class="c-name" fill="${FC.ink}" style="font:600 ${FC.px}px var(--um-sans, sans-serif)">${esc(t)}</text>`;
const fcSaid = (n, word) => (FC_TXT(n.label) ? `${word} ${FC_TXT(n.label)}` : word);
for (const [shape, [pad, out, inset, det, face]] of Object.entries(FC_SHAPES)) {
  const word = Object.values(FC_LOOK).find(l => l[0] === shape)[1];
  const S = SHAPE[shape] = { out, inset, face: face || (n => [n.y, n.y + n.h]),
    size(n) { const ls = flowWrap(n.label, FC.px, FC.max, 3), h = Math.max(FC.minH, 2 * FC.padY + Math.max(1, ls.length) * FC.lh), [l, r, t, b] = pad(h);
      return { w: Math.ceil(Math.max(FC.minW, widest(ls, x => textW(x, FC.px) + 2 * FC.padX)) + l + r), h: Math.ceil(h + t + b) }; },
    draw(n) { const [l, r, t, b] = pad(n.h), w = n.w - l - r - 2 * FC.padX, ls = flowWrap(n.label, FC.px, FC.max, 3);
      const y0 = n.y + t + (n.h - t - b - ls.length * FC.lh) / 2, cx = n.x + l + (n.w - l - r) / 2;
      return fcG(n, shape, fcSaid(n, word), fcBody(out(n)) + (det ? det(n) : '') + ls.map((x, i) => fcText(cx, y0 + i * FC.lh + 12, fit(x, FC.px, w))).join('')); } };
  S.ports = (n, side, k = 1) => portsOn(S, n, side, k);
}
// the connector: a circle 28 px across, or as wide as its label (one or two characters) up to 40 px, a longer label cut
SHAPE.connector = { out: SHAPE.initial.out, inset: SHAPE.initial.inset, face: n => [n.y, n.y + n.h],
  size: n => { const d = Math.min(40, Math.max(28, Math.ceil(textW(FC_TXT(n.label), FC.px) + 10))); return { w: d, h: d }; },
  draw: n => fcG(n, 'connector', fcSaid(n, 'Connector'), fcBody(SHAPE.initial.out(n)) + (FC_TXT(n.label) ? fcText(n.x + n.w / 2, n.y + n.h / 2 + 4, fit(FC_TXT(n.label), FC.px, n.w - 6)) : '')) };
SHAPE.connector.ports = (n, side, k = 1) => portsOn(SHAPE.connector, n, side, k);

/* ---- the view read: its nodes, its lines, its flows in and out of each node, its starts and ends, its reading order ---- */
function fcIndex(model, view) {
  const N = new Map(), E = new Map(), path = new Map();
  FC_ARR(model && model.nodes).forEach((n, k) => { if (FC_OBJ(n) && typeof n.id === 'string' && !N.has(n.id)) { N.set(n.id, n); path.set(n.id, `nodes[${k}]`); } });
  FC_ARR(model && model.edges).forEach((e, k) => { if (FC_OBJ(e) && typeof e.id === 'string' && !E.has(e.id)) { E.set(e.id, e); path.set(e.id, `edges[${k}]`); } });
  const ids = view ? [...new Set(FC_ARR(view.nodeIds).filter(id => N.has(id)))] : [...N.keys()].filter(id => Object.hasOwn(FC_LOOK, N.get(id).type)), on = new Set(ids);
  const list = view && Array.isArray(view.edges) ? [...new Set(view.edges.map(x => (typeof x === 'string' ? E.get(x) : x)))] : [...E.values()].filter(e => e.type === 'flow.Flow' || e.type === 'uml.CommentLink');
  const lines = list.filter(e => FC_OBJ(e) && typeof e.id === 'string' && on.has(e.from) && on.has(e.to)), flows = lines.filter(e => e.type === 'flow.Flow');
  // each node's flows in and out, gathered once in the flows' order: a lookup per call, never a scan of every flow (audit 34)
  const inBy = new Map(), outBy = new Map(), add = (m, k, e) => { const l = m.get(k); if (l) l.push(e); else m.set(k, [e]); };
  flows.forEach(e => { add(inBy, e.to, e); add(outBy, e.from, e); });
  const ins = id => (inBy.get(id) || []).slice(), outs = id => (outBy.get(id) || []).slice();
  const term = id => N.get(id).type === 'flow.Terminator', starts = ids.filter(id => term(id) && !inBy.has(id)), ends = ids.filter(id => term(id) && !outBy.has(id));
  // reading order: from each start along its flows, depth first, a decision's exits in the model's order (one branch read to its end before the next)
  // a connector with no flow out carries on at each shown connector of its label (trimmed, any case) with no flow in: ISO 5807's
  // on-page connector pair, "flows joined, or carried on elsewhere" as the key says (audit 29)
  const pair = id => { const x = N.get(id); return x.type === 'flow.Connector' && FC_TXT(x.label) ? FC_TXT(x.label).toLowerCase() : ''; };
  // the shown connectors with no flow in, by label, in the view's order: read once, so a walk over many alike stays linear (audit 34)
  const carry = new Map(); ids.forEach(o => { const k = pair(o); if (k && !inBy.has(o)) add(carry, k, o); });
  // depth first, each node's next steps read one at a time from where it left off, never pushed whole on each visit: a label's
  // carry group read from one place past its first unseen member, so a walk over many alike is linear, not N² pushes (audit 35)
  const at = new Map(), walk = [], seen = new Set(), visit = s => {
    if (seen.has(s)) return;
    const st = [], enter = id => { seen.add(id); walk.push(id); const k = outBy.has(id) ? '' : pair(id); st.push(k ? { k, g: carry.get(k) || [] } : { o: outBy.get(id) || [], i: 0 }); };
    enter(s);
    while (st.length) { const f = st[st.length - 1]; let to;
      if (f.k) { let j = at.get(f.k) || 0; while (j < f.g.length && seen.has(f.g[j])) j++; at.set(f.k, j); to = f.g[j]; }
      else { while (f.i < f.o.length && seen.has(f.o[f.i].to)) f.i++; to = f.i < f.o.length ? f.o[f.i++].to : undefined; }
      if (to === undefined) st.pop(); else enter(to); } };
  starts.forEach(visit); const reached = new Set(seen); ids.forEach(visit);
  // what a card's name says on the diff page, as the model after says it: its flows but one diff() drew back removed, or one to
  // or from a card it drew back removed; a card itself removed says what it had, the model before's (audit 56)
  const gone = goneIn(view, id => N.get(id)), liveIn = new Map(), liveOut = new Map();
  flows.forEach(e => { if (liveLine(e, gone)) { add(liveIn, e.to, e); add(liveOut, e.from, e); } });
  const said = id => (gone(id) ? { i: inBy, o: outBy } : { i: liveIn, o: liveOut });
  return { N, E, path, ids, lines, flows, ins, outs, starts, ends, walk, reached, said, pair, carry };
}
const fcName = elName;
const fcCalled = x => (x ? (FC_TXT(fcName(x)) || fcLook(x)[1].toLowerCase()) : '?');
const fcPlural = (k, w) => `${k} ${k === 1 ? w : w + 's'}`;

// accessible names (A1): "Decision Fit for resale?, exits yes to Refund the payment, no to Rejection letter"; "Terminator Return closed, an end"
function fcNodeName(I, x) {
  if (x.type === 'uml.Comment') return 'Comment: ' + fcName(x);
  const [, word] = fcLook(x), head = fcSaid({ label: fcName(x) }, word), s = I.said(x.id), o = s.o.get(x.id) || [];
  if (x.type === 'flow.Decision') return `${head}, ${o.length ? 'exits ' + o.map(e => `${FC_TXT(e.label) ? FC_TXT(e.label) + ' ' : ''}to ${fcCalled(I.N.get(e.to))}`).join(', ') : 'no exits'}`;
  if (x.type === 'flow.Terminator') return `${head}, ${!s.i.has(x.id) ? 'a start' : !o.length ? 'an end' : 'flows in and out'}`;
  return head;
}
function fcLineName(I, e) {
  const t = FC_TXT(e.label), ends = `from ${fcCalled(I.N.get(e.from))} to ${fcCalled(I.N.get(e.to))}`;
  // a listed line of another kind by its own kind, "Association", never "Flow" (audit 26)
  return e.type === 'uml.CommentLink' ? `Comment link ${ends}` : `${e.type === 'flow.Flow' ? 'Flow' : snLineName(e.type)} ${ends}${t ? ': ' + t : ''}`;
}

/* ---- the legend: each line kind and each symbol the view draws (1.9's legendItem form) ---- */
const FC_OTHER = Symbol('another kind of line'); // its key in the legend's list: no node's or line's type
const fcKey = (svg, name, says) => `<span class="lgi" title="${esc(name + ' — ' + says)}"><svg class="lgs" viewBox="0 0 28 16" aria-hidden="true"><g stroke="var(--um-muted)" stroke-width="1.4" stroke-linejoin="round" fill="none">${svg}</g></svg><b>${esc(name)}</b><span>${esc(says)}</span></span>`;
const FC_KEYS = [
  ['flow.Flow', '<path d="M2 8H18"/><path d="M17 4L26 8L17 12Z" fill="var(--um-muted)"/>', 'Flow', 'the next step'],
  ['uml.CommentLink', '<path d="M2 8H26" stroke-dasharray="3 2"/>', 'Comment link', 'what a comment is about'],
  ['flow.Terminator', '<rect x="3" y="3" width="22" height="10" rx="5"/>', 'Terminator', 'a start or an end'],
  ['flow.Process', '<rect x="3" y="3" width="22" height="10"/>', 'Process', 'a step'],
  ['flow.Decision', '<path d="M14 2L24 8L14 14L4 8Z"/>', 'Decision', 'a question, an exit per answer'],
  ['flow.InputOutput', '<path d="M7 3H25L21 13H3Z"/>', 'Input/output', 'data read or written'],
  ['flow.PredefinedProcess', '<rect x="3" y="3" width="22" height="10"/><path d="M6 3V13M22 3V13"/>', 'Predefined process', 'steps written out elsewhere'],
  ['flow.Document', '<path d="M3 3H25V11C19 7 9 16 3 11Z"/>', 'Document', 'a document made or read'],
  ['flow.Database', '<path d="M6 4V12A8 2 0 0 0 22 12V4"/><ellipse cx="14" cy="4" rx="8" ry="2"/>', 'Database', 'stored data'],
  ['flow.ManualInput', '<path d="M3 7L25 3V13H3Z"/>', 'Manual input', 'data keyed in by hand'],
  ['flow.Delay', '<path d="M4 3H18A5 5 0 0 1 18 13H4Z"/>', 'Delay', 'a wait'],
  ['flow.Connector', '<circle cx="14" cy="8" r="5"/>', 'Connector', 'flows joined, or carried on elsewhere'],
  ['uml.Comment', '<path d="M4 3H20L24 7V13H4Z"/>', 'Comment', 'a note on the chart'],
  // a listed line of another kind, drawn plain: "Line", as the object and component views key it (audit 27)
  [FC_OTHER, '<path d="M2 8H26"/>', 'Line', 'a kind of line this view does not draw as its own'],
];
const fcOther = e => e.type !== 'flow.Flow' && e.type !== 'uml.CommentLink';

/* ---- the view laid out: { model, view, pos, memo } ---- */
function fcGeo({ model, view, pos, memo }) {
  const I = fcIndex(model, view), down = view.direction == null || view.direction === 'down', at = id => (FC_OBJ(pos) && Array.isArray(pos[id]) ? pos[id] : [0, 0]);
  const nodes = I.ids.map(id => { const x = I.N.get(id), [shape] = fcLook(x), d = { id, label: fcName(x), type: x.type, kind: 'file', shape, aria: fcNodeName(I, x), col: at(id)[0], row: at(id)[1] };
    return { ...d, ...SHAPE[shape].size(d) }; });
  const edges = I.lines.map(e => { const note = e.type === 'uml.CommentLink', label = note ? '' : FC_TXT(e.label);
    return { id: e.id, _id: e.id, type: e.type, from: e.from, to: e.to, ...(label ? { label, cut: 280 } : {}), end: note ? { from: 'none', to: 'none', dashed: true } : e.type === 'flow.Flow' ? { from: 'none', to: 'arrow' } : { from: 'none', to: 'none' },
      aria: fcLineName(I, e), ...(FC_OBJ(e.style) || typeof e.style === 'string' ? { style: e.style } : {}) }; });
  const g = layoutTyped({ nodes, edges, direction: down ? 'down' : 'right', gap: 48, rgap: 56, labelGaps: true, repair: false, reroute: false, sideSwap: true }, memo); // sideSwap: layered.js, audit 78
  const types = new Set([...I.lines.map(e => (fcOther(e) ? FC_OTHER : e.type)), ...I.ids.map(id => { const t = I.N.get(id).type; return Object.hasOwn(FC_LOOK, t) ? t : 'flow.Process'; })]); // a node of no type or another kind: the process rectangle it is drawn as (audit 43)
  // a new object: what layoutTyped returned is never edited (stage 4 §2.4). The slots: one per node, so L and the palette hear the selection
  return { ...g, order: [...I.walk, ...I.lines.map(e => e.id)], slots: g.nodes.map(n => ({ after: n.id, x: n.x + n.w / 2, y: n.y + n.h / 2 })),
    legend: FC_KEYS.filter(([t]) => types.has(t)).map(([, svg, name, says]) => fcKey(svg, name, says)) };
}

/* ---- validators (§7.2). Each problem: { level, rule, path, message, ids } ---- */
const FC_RULES = {
  'flow-ends': 'a flow joins two flowchart nodes',
  'start-end': 'a view has exactly one start (a terminator with no flow in) and at least one end (a terminator with no flow out)',
  'terminator-flows': 'a start has one flow out; an end has none out',
  'decision-exits': 'a decision has two or more flows out, each labelled, no two with one label',
  reachable: 'every node is reached from a start',
};
const fcRead = (o, k) => (FC_OBJ(o) && typeof k === 'string' && Object.hasOwn(o, k) ? o[k] : null);
const fcOvGone = (view, id) => {
  if (!FC_OBJ(view)) return false;
  const ov = fcRead(view.nodeOverrides, id);
  if (ov && isGone(ov)) return true;
  return FC_OBJ(view.diffMarks) && fcRead(view.diffMarks.marks, id) === 'removed';
};
const fcLineRemoved = (view, e) => isGone(e) || (FC_OBJ(e) && typeof e.id === 'string' && FC_OBJ(view) && FC_OBJ(view.diffMarks) && fcRead(view.diffMarks.marks, e.id) === 'removed');
const FC_CTX_SEEN = new WeakMap(), FC_NULL_VIEW = Symbol('null-view');
function fcBuildCtx(model) {
  const N = new Map(), E = new Map(), path = new Map(), mEdgeSet = new Set();
  const nodes = FC_ARR(model && model.nodes), edges = FC_ARR(model && model.edges), views = FC_ARR(model && model.views);
  for (let k = 0; k < nodes.length; k++) {
    const n = nodes[k];
    if (FC_OBJ(n) && typeof n.id === 'string' && !N.has(n.id)) { N.set(n.id, n); path.set(n.id, `nodes[${k}]`); }
  }
  for (let k = 0; k < edges.length; k++) {
    const e = edges[k];
    if (!FC_OBJ(e)) continue;
    mEdgeSet.add(e);
    if (typeof e.id === 'string' && !E.has(e.id)) { E.set(e.id, e); path.set(e.id, `edges[${k}]`); }
  }
  const viewIdx = new Map(), freq = new Map();
  let firstFc = -1;
  for (let i = 0; i < views.length; i++) {
    const v = views[i];
    if (!FC_OBJ(v)) continue;
    if (!viewIdx.has(v)) viewIdx.set(v, i);
    if (v.diagram === 'flowchart') {
      if (firstFc < 0) firstFc = i;
      const seenV = new Set();
      for (const id of FC_ARR(v.nodeIds)) {
        if (typeof id === 'string' && !seenV.has(id)) { seenV.add(id); freq.set(id, (freq.get(id) || 0) + 1); }
      }
    }
  }
  const q = id => { const x = N.get(id); return x && FC_TXT(x.label) ? `${id} ("${FC_TXT(x.label)}")` : id; };
  const mine = id => { const x = N.get(id); return !!x && !isGone(x) && fcNode(x); };
  let extra = null;
  const known = () => (extra ||= extraEnds(model, N));
  const checkEnd = (e, p, end, K, boxes, res) => {
    if (N.has(end)) {
      const n = N.get(end);
      if (isGone(n) || !fcNode(n)) res.push({ level: 'error', rule: 'flow-ends', path: p, ids: [e.id, end], message: `flow-ends: flow ${e.id} ends on ${q(end)}, ${fcA(fcLook(n)[1].toLowerCase())}: a flow joins two flowchart nodes` });
      return;
    }
    const x = K.at.get(end) || boxes.get(end);
    if (!x) return;
    const lbl = FC_TXT(x.label ?? x.title ?? x.name), qe = lbl ? `${end} ("${lbl}")` : end;
    const w = boxes.has(end) && !K.at.has(end) ? (FC_TXT(x.type) ? fcKind(x.type).toLowerCase() : 'box')
      : K.mem.has(end) && !FC_TXT(x.type) ? 'member'
        : K.edge.has(end) && !FC_TXT(x.type) ? 'line'
          : K.frag.has(end) && !FC_TXT(x.type) ? 'fragment'
            : fcLook(x)[1].toLowerCase();
    res.push({ level: 'error', rule: 'flow-ends', path: p, ids: [e.id, end], message: `flow-ends: flow ${e.id} ends on ${qe}, ${fcA(w)}: a flow joins two flowchart nodes` });
  };
  const flowEndProbs = (e, p, inline, view, vi) => {
    const res = [];
    for (const end of [e.from, e.to]) {
      if (N.has(end)) checkEnd(e, p, end, null, null, res);
      else {
        const K = inline && vi < 0 ? extraEnds(model, N, view) : known();
        const boxes = inline ? (K.viewBoxes.get(vi) || new Map()) : K.allBoxes;
        checkEnd(e, p, end, K, boxes, res);
      }
    }
    return res;
  };
  const defFlows = [], deg = new Map(), byRep = new Map(), badByEnd = new Map(), badMissing = [];
  let flowIdx = 0;
  for (const e of E.values()) {
    if (isGone(e) || e.type !== 'flow.Flow') continue;
    const p = path.get(e.id), probs = flowEndProbs(e, p, false, null, -1);
    if (probs.length) {
      const rec = [flowIdx, probs];
      let bf = badByEnd.get(e.from); if (!bf) badByEnd.set(e.from, bf = []); bf.push(rec);
      if (e.to !== e.from) { let bt = badByEnd.get(e.to); if (!bt) badByEnd.set(e.to, bt = []); bt.push(rec); }
      if (!N.has(e.from) || !N.has(e.to)) badMissing.push(rec);
    }
    defFlows.push(e);
    if (N.has(e.from) && N.has(e.to)) {
      deg.set(e.from, (deg.get(e.from) || 0) + 1);
      if (e.to !== e.from) deg.set(e.to, (deg.get(e.to) || 0) + 1);
    }
    flowIdx++;
  }
  for (let k = 0; k < defFlows.length; k++) {
    const e = defFlows[k];
    if (!N.has(e.from) || !N.has(e.to)) continue;
    const ff = freq.get(e.from) || 0, ft = freq.get(e.to) || 0;
    const rep = ff !== ft ? (ff < ft ? e.from : e.to) : (deg.get(e.from) || 0) <= (deg.get(e.to) || 0) ? e.from : e.to;
    let bucket = byRep.get(rep);
    if (!bucket) byRep.set(rep, bucket = []);
    bucket.push([k, e]);
  }
  return { N, E, path, mEdgeSet, viewIdx, firstFc, q, mine, flowEndProbs, defFlows, byRep, badByEnd, badMissing };
}
function fcCtx(model, view) {
  if (!FC_OBJ(model)) return fcBuildCtx(model);
  const ns = Array.isArray(model.nodes) ? model.nodes : null;
  const es = Array.isArray(model.edges) ? model.edges : null;
  const vs = Array.isArray(model.views) ? model.views : null;
  const nn = ns ? ns.length : 0, en = es ? es.length : 0, vn = vs ? vs.length : 0;
  const n0 = nn ? ns[0] : undefined, nMid = nn ? ns[nn >> 1] : undefined, nLast = nn ? ns[nn - 1] : undefined;
  const e0 = en ? es[0] : undefined, eLast = en ? es[en - 1] : undefined;
  const vk = FC_OBJ(view) ? view : FC_NULL_VIEW, c = FC_CTX_SEEN.get(model);
  if (c && c.nodes === ns && c.edges === es && c.views === vs && c.nn === nn && c.en === en && c.vn === vn
    && c.n0 === n0 && c.nMid === nMid && c.nLast === nLast && c.e0 === e0 && c.eLast === eLast && !c.seen.has(vk)) {
    c.seen.add(vk);
    return c.ctx;
  }
  const ctx = fcBuildCtx(model);
  FC_CTX_SEEN.set(model, { nodes: ns, edges: es, views: vs, nn, en, vn, n0, nMid, nLast, e0, eLast, seen: new Set([vk]), ctx });
  return ctx;
}
function fcProblems(model, view) {
  const ctx = fcCtx(model, view), { N, E, path, mEdgeSet, viewIdx, firstFc, q, mine } = ctx, out = [];
  const say = (rule, p, ids, msg, level = 'warning') => out.push({ level, rule, path: p, ids, message: `${rule}: ${msg}` });
  const list = es => es.map(e => e.id).join(', ');
  const vi = FC_OBJ(view) ? (viewIdx.get(view) ?? -1) : -1;
  const on = new Set(), ids = [];
  if (FC_OBJ(view)) {
    for (const id of FC_ARR(view.nodeIds)) {
      if (typeof id !== 'string' || on.has(id)) continue;
      const n = N.get(id);
      if (!n || isGone(n) || fcOvGone(view, id)) continue;
      on.add(id);
      ids.push(id);
    }
  }
  if (ctx.badByEnd.size || (vi === firstFc && ctx.badMissing.length)) {
    const matched = [], seenBad = new Set();
    for (const id of ids) {
      const arr = ctx.badByEnd.get(id);
      if (!arr) continue;
      for (const rec of arr) if (!seenBad.has(rec[0])) { seenBad.add(rec[0]); matched.push(rec); }
    }
    if (vi === firstFc) for (const rec of ctx.badMissing) if (!seenBad.has(rec[0])) { seenBad.add(rec[0]); matched.push(rec); }
    if (matched.length > 1) matched.sort((a, b) => a[0] - b[0]);
    for (const [, probs] of matched) out.push(...probs);
  }
  const listed = FC_OBJ(view) && Array.isArray(view.edges), flows = [];
  if (listed) {
    const seenLine = new Set(), seenInline = new Set();
    for (let j = 0; j < view.edges.length; j++) {
      const raw = view.edges[j];
      const e = typeof raw === 'string' ? E.get(raw) : raw;
      if (FC_OBJ(raw) && !mEdgeSet.has(raw) && !seenInline.has(raw)) {
        seenInline.add(raw);
        if (raw.type === 'flow.Flow' && !fcLineRemoved(view, raw) && E.get(raw.id) !== raw && vi >= 0) {
          out.push(...ctx.flowEndProbs(raw, `views[${vi}].edges[${j}]`, true, view, vi));
        }
      }
      if (!FC_OBJ(e) || seenLine.has(e) || typeof e.id !== 'string') continue;
      seenLine.add(e);
      if (e.type === 'flow.Flow' && !fcLineRemoved(view, e) && on.has(e.from) && on.has(e.to)) flows.push(e);
    }
  } else if (FC_OBJ(view) && on.size) {
    if (on.size >= ctx.defFlows.length) {
      for (const e of ctx.defFlows) if (on.has(e.from) && on.has(e.to) && !fcLineRemoved(view, e)) flows.push(e);
    } else {
      const hits = [];
      for (const id of ids) {
        const bucket = ctx.byRep.get(id);
        if (!bucket) continue;
        for (let j = 0; j < bucket.length; j++) {
          const pair = bucket[j], e = pair[1];
          if (on.has(e.from) && on.has(e.to) && !fcLineRemoved(view, e)) hits.push(pair);
        }
      }
      if (hits.length > 1) {
        let ordered = true;
        for (let j = 1; j < hits.length; j++) if (hits[j][0] < hits[j - 1][0]) { ordered = false; break; }
        if (!ordered) hits.sort((a, b) => a[0] - b[0]);
      }
      for (let j = 0; j < hits.length; j++) flows.push(hits[j][1]);
    }
  }
  if (!view) return out;
  const rawCount = FC_ARR(view.nodeIds).length;
  if (isGone(view) || (rawCount > 0 && !ids.length)) return out;
  const inBy = new Map(), outBy = new Map(), add = (m, k, e) => { const l = m.get(k); if (l) l.push(e); else m.set(k, [e]); };
  for (const e of flows) { add(inBy, e.to, e); add(outBy, e.from, e); }
  const starts = [], ends = [];
  for (const id of ids) {
    if (N.get(id).type !== 'flow.Terminator') continue;
    if (!inBy.has(id)) starts.push(id);
    if (!outBy.has(id)) ends.push(id);
  }
  const pair = id => { const x = N.get(id); return x.type === 'flow.Connector' && FC_TXT(x.label) ? FC_TXT(x.label).toLowerCase() : ''; };
  const carry = new Map();
  for (const o of ids) { const k = pair(o); if (k && !inBy.has(o)) add(carry, k, o); }
  const at = new Map(), reached = new Set();
  for (const s of starts) {
    if (reached.has(s)) continue;
    const st = [], enter = id => { reached.add(id); const k = outBy.has(id) ? '' : pair(id); st.push(k ? { k, g: carry.get(k) || [] } : { o: outBy.get(id) || [], i: 0 }); };
    enter(s);
    while (st.length) {
      const f = st[st.length - 1]; let to;
      if (f.k) { let j = at.get(f.k) || 0; while (j < f.g.length && reached.has(f.g[j])) j++; at.set(f.k, j); to = f.g[j]; }
      else { while (f.i < f.o.length && reached.has(f.o[f.i].to)) f.i++; to = f.i < f.o.length ? f.o[f.i++].to : undefined; }
      if (to === undefined) st.pop(); else enter(to);
    }
  }
  const vp = `views[${vi}]`;
  if (starts.length !== 1) say('start-end', vp, [view.id, ...starts], `view ${view.id} has ${fcPlural(starts.length, 'start')}${starts.length ? ` (${starts.map(q).join(', ')})` : ''}; it wants one`);
  if (!ends.length) say('start-end', vp, [view.id], `view ${view.id} has no end: no terminator without a flow out`);
  for (const id of ids) {
    const x = N.get(id), i = inBy.get(id) || [], o = outBy.get(id) || [], p = path.get(id);
    if (x.type === 'flow.Terminator' && !i.length && o.length !== 1) say('terminator-flows', p, [id, ...o.map(e => e.id)], `the start ${q(id)} has ${o.length ? `${o.length} flows out (${list(o)})` : 'no flow out'}; it wants one`);
    if (x.type === 'flow.Terminator' && i.length && o.length) say('terminator-flows', p, [id, ...o.map(e => e.id)], `the end ${q(id)} has flows out (${list(o)}); a terminator with flows in is an end`);
    if (x.type === 'flow.Decision') {
      const bare = o.filter(e => !FC_TXT(e.label)), by = new Map();
      for (const e of o) { const k = FC_TXT(e.label).toLowerCase(); if (k) { let a = by.get(k); if (!a) by.set(k, a = []); a.push(e); } }
      const twice = [...by.values()].filter(es => es.length > 1).flat();
      if (o.length < 2) say('decision-exits', p, [id, ...o.map(e => e.id)], `${q(id)} has ${fcPlural(o.length, 'exit')}; a decision wants two or more`);
      if (bare.length) say('decision-exits', p, [id, ...bare.map(e => e.id)], `${fcPlural(bare.length, 'exit')} of ${q(id)} ${bare.length === 1 ? 'has' : 'have'} no label (${list(bare)})`);
      if (twice.length) say('decision-exits', p, [id, ...twice.map(e => e.id)], `exits of ${q(id)} share a label (${list(twice)})`);
    }
    if (starts.length && mine(id) && !reached.has(id)) say('reachable', p, [id], `${q(id)} is reached from no start`);
  }
  return out;
}

/* ---- describe(): the view in sentences: each node in reading order (from the start, along its flows), then each line ---- */
function fcDescribe(model, viewId) {
  const v = FC_ARR(model && model.views).find(x => FC_OBJ(x) && x.id === viewId); if (!v) throw new Error(`umlimator: no view ${jsonText(viewId)}`);
  // a comment link and a line of another kind counted as themselves, never left out (audits 27, 29), as C4 counts them
  const I = fcIndex(model, v), notes = I.lines.filter(e => e.type === 'uml.CommentLink').length, other = I.lines.filter(fcOther).length;
  const more = [...(notes ? [fcPlural(notes, 'comment link')] : []), ...(other ? [fcPlural(other, 'other line')] : [])];
  return [`${labelOr(v.title, v.id)}: a flowchart of ${fcPlural(I.ids.length, 'node')}${more.length ? ', ' : ' and '}${fcPlural(I.flows.length, 'flow')}${more.length ? ` and ${more.join(' and ')}` : ''}.`,
    ...I.walk.map(id => fcNodeName(I, I.N.get(id)) + '.'), ...I.lines.map(e => fcLineName(I, e) + '.')].join('\n');
}

/* ---- editing: each hook returns commands, null to leave the gesture to the default, or { error } for the hint line ---- */
const fcId = (model, base) => { const used = new Set(); usedIds(model, used);
  let k = 1; while (used.has(base + k)) k++; return base + k; }; // as the canvas names a line: 'flow1'
// connect: a flow joins two flowchart nodes (refused otherwise); a decision's second exit is labelled to answer its first,
// yes then no, and an unlabelled first exit becomes yes
function fcConnect(model, view, from, to, at, line) {
  if (FC_OBJ(line) && line.type === 'uml.CommentLink') return commentConnect(model, view, from, to, line); // from the comment (audit 46)
  if (!FC_OBJ(view) || !FC_OBJ(line) || line.type !== 'flow.Flow') return null;
  const I = fcIndex(model, null), bad = [from, to].find(id => !I.N.has(id) || !fcNode(I.N.get(id)));
  if (bad != null) return { error: `flow-ends: a flow joins two flowchart nodes, and ${fcCalled(I.N.get(bad))} is not one` };
  const o = fcIndex(model, view).outs(from); // the view's drawn flows, inline ones too
  if (I.N.get(from).type !== 'flow.Decision' || o.length !== 1) return null;
  const was = FC_TXT(o[0].label).toLowerCase(), label = was === 'yes' || !was ? 'no' : was === 'no' ? 'yes' : null;
  if (!label) return null;
  return [...(was ? [] : [{ op: 'set', id: o[0].id, path: 'label', value: 'yes' }]), { op: 'add', element: { id: fcId(model, 'flow'), type: 'flow.Flow', from, to, label }, view: view.id }];
}
// moveTo: a line dragged (or Alt + arrows on it) is refused, said on the hint line: a flow follows its ends. Anything else: null,
// the default, which reads a view laid out down (no direction too) from its geometry (render.js hintAt, g.down)
function fcMoveTo(model, view, id) {
  return [...FC_ARR(model && model.edges), ...FC_ARR(FC_OBJ(view) && view.edges)].some(e => FC_OBJ(e) && e.id === id) ? { error: 'A flow follows its nodes: move a node instead' } : null;
}

/* Layout by business flow (docs/diagrams/notes/layout-flow.md section 7.2, section 12 step 10), read only in a view with
   arrange "flow": a flow is a flow line and a comment link a dependency; the start terminal (one no flow comes into) first,
   an end terminal (one no flow leaves) last, a data or document symbol (input/output, document, database) in the band under
   the flow. Each by the view's flows, read once a view */
const fcFlowRole = e => (FC_OBJ(e) && e.type === 'uml.CommentLink' ? 'dep' : 'branch');
const FC_UNDER = ['flow.InputOutput', 'flow.Document', 'flow.Database'], FC_ENDS = new WeakMap();
function fcZoneOf(x, model, view) {
  if (!FC_OBJ(x) || !FC_OBJ(view)) return null;
  if (FC_UNDER.includes(x.type)) return 'under';
  if (x.type !== 'flow.Terminator') return null;
  const mNodes = model && model.nodes, mEdges = model && model.edges, mLen = FC_ARR(mNodes).length, eLen = FC_ARR(mEdges).length;
  const vnLen = FC_ARR(view.nodeIds).length, veLen = FC_ARR(view.edges).length;
  let by = FC_ENDS.get(view);
  if (!by || by.model !== model || by.mNodes !== mNodes || by.mLen !== mLen || by.mEdges !== mEdges || by.eLen !== eLen || by.vNodes !== view.nodeIds || by.vnLen !== vnLen || by.vEdges !== view.edges || by.veLen !== veLen) {
    by = { model, mNodes, mLen, mEdges, eLen, vNodes: view.nodeIds, vnLen, vEdges: view.edges, veLen, ends: new Map() };
    FC_ENDS.set(view, by);
    fcIndex(model, view).flows.filter(e => e.from !== e.to).forEach(e => [[e.from, 0], [e.to, 1]].forEach(([id, k]) => { const s = by.ends.get(id) || [0, 0]; s[k]++; by.ends.set(id, s); }));
  }
  const [out, inn] = by.ends.get(x.id) || [0, 0];
  return out && !inn ? 'first' : inn && !out ? 'last' : null;
}

/* A story's reading of the view (storyFromFlow, audit 68): its start and end terminals, which the story is told from and to
   (the main flow the arranged picture draws, carried back to its start and on to its end, a data symbol's band and all), and
   each on-page connector pair as a link from the connector with no flow out to each of its label with no flow in, as fcIndex's
   walk and the reachable rule follow it: one group a label ({ from, to }), never a pair for each two of them, which grew as
   the square of the connectors of one label (audit 69) */
function fcStoryOn(model, view) {
  const I = fcIndex(model, view), from = new Map();
  I.ids.forEach(id => { const k = I.pair(id); if (k && !I.outs(id).length) { const l = from.get(k); if (l) l.push(id); else from.set(k, [id]); } });
  return { starts: I.starts, ends: I.ends, carry: [...from].filter(([k]) => I.carry.has(k)).map(([k, f]) => ({ from: f, to: I.carry.get(k) })) };
}

/* ---- the type ---- */
const fcPdfIdx = umlModelMemo(model => {
  const N = new Map(), E = new Map();
  for (const n of FC_ARR(model && model.nodes)) if (FC_OBJ(n) && !N.has(n.id)) N.set(n.id, n);
  for (const e of FC_ARR(model && model.edges)) if (FC_OBJ(e) && !E.has(e.id)) E.set(e.id, e);
  return { N, E };
});
const FC_VIEW_EDGES = new WeakMap();
function fcViewEdge(view, id) {
  if (!FC_OBJ(view)) return undefined;
  const ve = Array.isArray(view.edges) ? view.edges : null, vel = ve ? ve.length : 0;
  let c = FC_VIEW_EDGES.get(view);
  if (!c || c.ve !== ve || c.vel !== vel) {
    const E = new Map();
    if (ve) for (const y of ve) if (FC_OBJ(y) && !E.has(y.id)) E.set(y.id, y);
    FC_VIEW_EDGES.set(view, c = { ve, vel, E });
  }
  return c.E.get(id);
}
const FC_TYPE = registerDiagramType('flowchart', {
  untyped: 'Node', // an element of no type (or ""): a node, as named (audit 30)
  title: 'flowchart',
  elements: [...FC_NODES, 'uml.Comment'].map(type => ({ type, label: FC_LOOK[type][1] })),
  lines: [{ type: 'flow.Flow', label: 'Flow' }, { type: 'uml.CommentLink', label: 'Comment link' }],
  layout: fcGeo,
  flowRole: fcFlowRole,
  zoneOf: fcZoneOf,
  storyOn: fcStoryOn,
  validate: fcProblems,
  rules: FC_RULES,
  describe: fcDescribe,
  // F2 on a node or a flow sets its label: the default
  edits: { connect: fcConnect, moveTo: fcMoveTo },
  // the PDF's tables: a node's symbol; a line's text, which flags a decision's exit with no label (milestone 2 §9)
  word: (model, id) => { const x = fcPdfIdx(model).N.get(id); return x && (Object.hasOwn(FC_LOOK, x.type) || x.type == null) ? fcLook(x)[1] : null; }, // none: "Node", as named (audit 27)
  text: (model, view, id) => { const { N, E } = fcPdfIdx(model), e = E.get(id) || fcViewEdge(view, id), d = e && e.type === 'flow.Flow' && N.get(e.from);
    return e && !FC_TXT(e.label) && d && d.type === 'flow.Decision' ? `an exit of ${fcCalled(d)} with no label` : null; },
});

export { FC_TYPE, FC_RULES, fcFlowRole, fcZoneOf, FC_LOOK, fcGeo, fcProblems, fcDescribe, fcConnect, fcMoveTo };
