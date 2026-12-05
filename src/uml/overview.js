import { apply } from '../core/apply.js';
import { registerDiagramType } from '../core/registry.js';
import { esc, fit, textW } from '../core/text.js';
import { trimLine } from '../draw/lines.js';
import { SHAPE, boxOut, markShape, portsOn, r2 } from '../draw/shapes.js';
import { labelW } from '../layout/layered.js';
import { layoutTyped } from '../typed/layout.js';
import { brLines, goneIn, liveLine } from '../typed/draw.js';
import { commentConnect, umlModelMemo } from './class.js'; // SHAPE.note, a comment
import { flBuild, FLOW_CONTROL, FLOW_RULES, flowOf, flowProblems, flowText, flowLabel, flowRename, flowStereo, viewFlows } from './flow.js';
import { frLines, frameTag, tagSize, useSize } from './frame.js';
import { snKindName } from './structure.js';
import { sqDraw, sqDrawnMessages, sqRun } from './sequence.js';
import { IA_GONE } from './interaction.js';
import { copyOf, usedIds, jsonText, labelOr, elName } from '../core/model.js';

/* ---------- the interaction overview diagram, uml.interaction-overview (work package 4.7, notes/stage-4.md §11) ----------
   Activity notation whose nodes are interactions: the control nodes of src/uml/flow.js (flow final included), interaction
   uses (stage 3's SHAPE.use, "ref", with a look that gives it a size and a border) and inline interactions (a frame "sd
   name" holding its sequence view drawn at full size, read only, from sqRun and sqDraw, S11), joined by control flows drawn
   "name [guard]" and cut at 280 px; comments. Each use and inline interaction names its uml.sequence view in opensView,
   which Enter on it selected, or a double-click, opens (Q11; notes §11.3 as built), and V changes (S18). Laid out by layoutTyped from the host's ranking, with
   repair and reroute off (§17); a view with no `edges` list draws control flows and comment links. Ships in
   lib/umlimator-all.js only. */

const OV_OBJ = x => x !== null && typeof x === 'object' && !Array.isArray(x), OV_ARR = x => (Array.isArray(x) ? x : []);
const OV_HAS = x => x != null && x !== '' && !(typeof x === 'string' && x.trim() === ''); // text of only spaces shows nothing, as "" (audit 52)
const OV_PROPS = x => (OV_OBJ(x && x.props) ? x.props : {});
const OV_ENDS = [...FLOW_CONTROL, 'uml.InteractionUse', 'uml.Interaction'], OV_NODES = [...OV_ENDS, 'uml.Comment']; // model.md row 13
const OV_LINES = ['uml.ControlFlow', 'uml.CommentLink'];
const OV_WORD = { 'uml.InitialNode': 'Initial node', 'uml.ActivityFinalNode': 'Activity final', 'uml.FlowFinalNode': 'Flow final', 'uml.DecisionNode': 'Decision', 'uml.MergeNode': 'Merge',
  'uml.ForkNode': 'Fork', 'uml.JoinNode': 'Join', 'uml.InteractionUse': 'Interaction use', 'uml.Interaction': 'Inline interaction', 'uml.Comment': 'Comment' };
const OV_SHAPE = { 'uml.InitialNode': 'initial', 'uml.ActivityFinalNode': 'final', 'uml.FlowFinalNode': 'flow-final', 'uml.DecisionNode': 'diamond', 'uml.MergeNode': 'diamond',
  'uml.ForkNode': 'bar', 'uml.JoinNode': 'bar', 'uml.InteractionUse': 'ov-use', 'uml.Interaction': 'ov-inline', 'uml.Comment': 'note' }; // any other type: rounded, warned of
const OV_MAX = { heads: 8, messages: 20 }; // an inline interaction past either is drawn as its frame and name (S11)
const OV_GAP = 26; // a label's room past its own size on half a gap: a stub's 22 px and a little air
const OV_SD = { pad: 10, line: 'var(--um-muted)', bg: 'var(--um-stage-bg)' };
const ovOwn = (o, k) => (Object.hasOwn(o, k) ? o[k] : undefined); // a lookup by a model's type: 'constructor' is not Object's (risks.md M3)
const ovWordOf = t => ovOwn(OV_WORD, t) || snKindName(t); // no type: "Element" (audit 27)
const ovPlural = (k, w, ws = w + 's') => `${k} ${k === 1 ? w : ws}`;
const ovStereo = x => OV_ARR(OV_PROPS(x).stereotypes).filter(OV_HAS).map(String);

/* ---- the view read: its nodes, its lines (each with both ends shown), the model's views by id ---- */
function ovBuild(model) {
  const ns = OV_ARR(model && model.nodes), es = OV_ARR(model && model.edges), vs = OV_ARR(model && model.views);
  const N = new Map(), E = new Map(), edgeIdx = new Map(), linesByEnd = new Map(), V = new Map(), viewIdx = new Map();
  const addEnd = (id, pair) => { let a = linesByEnd.get(id); if (!a) linesByEnd.set(id, a = []); a.push(pair); };
  for (let i = 0; i < ns.length; i++) {
    const n = ns[i];
    if (OV_OBJ(n) && typeof n.id === 'string' && !N.has(n.id)) N.set(n.id, [n, `nodes[${i}]`]);
  }
  for (let i = 0; i < es.length; i++) {
    const e = es[i];
    if (!edgeIdx.has(e)) edgeIdx.set(e, i);
    if (OV_OBJ(e) && typeof e.id === 'string' && !E.has(e.id)) {
      E.set(e.id, e);
      if (OV_LINES.includes(e.type)) {
        const pair = [e, i];
        addEnd(e.from, pair);
        if (e.to !== e.from) addEnd(e.to, pair);
      }
    }
  }
  for (let i = 0; i < vs.length; i++) {
    const v = vs[i];
    if (!viewIdx.has(v)) viewIdx.set(v, i);
    if (OV_OBJ(v) && typeof v.id === 'string' && !V.has(v.id)) V.set(v.id, v);
  }
  let sq = null;
  const sqMeta = () => {
    if (!sq) {
      const nodeById = new Map(), edgeById = new Map();
      for (const [id, [n]] of N) nodeById.set(id, n);
      for (let i = 0; i < es.length; i++) { const e = es[i]; if (OV_OBJ(e) && !edgeById.has(e.id)) edgeById.set(e.id, [e, `edges[${i}]`]); }
      sq = { nodeById, edgeById, viewIdx };
    }
    return sq;
  };
  return { N, E, edgeIdx, linesByEnd, V, viewIdx, fl: flBuild(model), sqMeta };
}
const OV_CTX_SEEN = new WeakMap(), OV_NULL_VIEW = Symbol('null-view');
function ovCtx(model, view) {
  if (!OV_OBJ(model)) return ovBuild(model);
  const ns = Array.isArray(model.nodes) ? model.nodes : null, es = Array.isArray(model.edges) ? model.edges : null, vs = Array.isArray(model.views) ? model.views : null;
  const nn = ns ? ns.length : 0, en = es ? es.length : 0, vn = vs ? vs.length : 0;
  const n0 = nn ? ns[0] : undefined, nLast = nn ? ns[nn - 1] : undefined, e0 = en ? es[0] : undefined, eLast = en ? es[en - 1] : undefined;
  const vk = OV_OBJ(view) ? view : OV_NULL_VIEW, c = OV_CTX_SEEN.get(model);
  if (c && c.nodes === ns && c.edges === es && c.views === vs && c.nn === nn && c.en === en && c.vn === vn
    && c.n0 === n0 && c.nLast === nLast && c.e0 === e0 && c.eLast === eLast && !c.seen.has(vk)) {
    c.seen.add(vk); return c.ctx;
  }
  const ctx = ovBuild(model);
  OV_CTX_SEEN.set(model, { nodes: ns, edges: es, views: vs, nn, en, vn, n0, nLast, e0, eLast, seen: new Set([vk]), ctx });
  return ctx;
}
function ovIndex(model, view, ctx = null) {
  let N = ctx ? ctx.N : null, E = ctx ? ctx.E : null, V = ctx ? ctx.V : null;
  if (!N) { N = new Map(); OV_ARR(model && model.nodes).forEach((n, i) => { if (OV_OBJ(n) && typeof n.id === 'string' && !N.has(n.id)) N.set(n.id, [n, `nodes[${i}]`]); }); }
  if (!E) { E = new Map(); OV_ARR(model && model.edges).forEach(e => { if (OV_OBJ(e) && typeof e.id === 'string' && !E.has(e.id)) E.set(e.id, e); }); }
  if (!V) { V = new Map(); OV_ARR(model && model.views).forEach(v => { if (OV_OBJ(v) && typeof v.id === 'string' && !V.has(v.id)) V.set(v.id, v); }); }
  const ids = [...new Set(OV_ARR(view && view.nodeIds).filter(id => N.has(id)))], shown = new Set(ids);
  let list;
  if (Array.isArray(view && view.edges)) {
    list = [...new Set(view.edges.map(x => (typeof x === 'string' ? E.get(x) : x)))];
  } else if (ctx) {
    const hit = [], seenIdx = new Set();
    for (const id of shown) {
      const ps = ctx.linesByEnd.get(id);
      if (!ps) continue;
      for (const p of ps) if (shown.has(p[0].from) && shown.has(p[0].to) && !seenIdx.has(p[1])) { seenIdx.add(p[1]); hit.push(p); }
    }
    hit.sort((a, b) => a[1] - b[1]);
    list = hit.map(([e]) => e);
  } else {
    list = [...E.values()].filter(e => OV_LINES.includes(e.type));
  }
  const both = list.filter(e => OV_OBJ(e) && typeof e.id === 'string' && shown.has(e.from) && shown.has(e.to));
  const lines = both.filter(e => OV_LINES.includes(e.type)), stray = both.filter(e => !OV_LINES.includes(e.type)); // stray: not drawn, warned of
  const el = id => (N.get(id) || [])[0];
  // gone: what the diff page drew back removed, so a node's name counts the flows the model after draws (audit 56)
  return { N, V, ids, shown, lines, stray, el, flows: lines.filter(e => e.type === 'uml.ControlFlow'), gone: goneIn(view, el), sqMeta: ctx ? ctx.sqMeta : null };
}
// a node's name as drawn: a control node or a comment its label only; a use, an inline interaction or another kind (drawn as an
// action) by its id when it has no label, as the sequence and activity views draw it (elName; audit 37)
const ovLabel = x => (FLOW_CONTROL.includes(x.type) || x.type === 'uml.Comment' ? (OV_HAS(x.label) ? String(x.label) : '') : elName(x));
// a node in a sentence: its name, else its kind ("merge", "initial node")
const ovNm = (I, id) => { const x = I.el(id); return x ? ovLabel(x) || ovWordOf(x.type).toLowerCase() : String(id); };

/* ---- the inline interaction (S11): its sequence view, counted, and laid out by the sequence type's own sqRun when it is
   small enough; { view, heads, messages, small, run } (run null when it is drawn as its frame only, or when lay is false: a
   rule or a sentence needs the counts only), or null with no sequence view */
function ovInline(model, I, n, lay = true) {
  const sv = I.V.get(n.opensView);
  if (!sv || sv.diagram !== 'uml.sequence') return null;
  // on the diff page the live ones only, as the model after the change counts them (audit 53, as the sequence view's own names,
  // audit 51): a lifeline diff() put back removed (its node, or the view's override of it) and a removed message are not counted
  const own = new Map(OV_ARR(sv.nodes).filter(OV_OBJ).map(x => [x.id, x])), ovr = OV_OBJ(sv.nodeOverrides) ? sv.nodeOverrides : {};
  const live = id => !IA_GONE(Object.hasOwn(ovr, id) ? ovr[id] : (I.N.get(id) || [])[0] || own.get(id)); // as ovInner marks it
  const heads = new Set(OV_ARR(sv.nodeIds).filter(id => (I.N.has(id) || own.has(id)) && live(id))).size; // listed twice: one head, as sqHeads draws
  const messages = sqDrawnMessages(model, sv, I.sqMeta ? I.sqMeta() : null).filter(o => !IA_GONE(o.el)).length; // the messages its sequence view draws, as its describe() counts them (audit 41)
  const small = heads <= OV_MAX.heads && messages <= OV_MAX.messages;
  return { view: sv, heads, messages, small, run: small && lay ? sqRun(model, sv) : null };
}

/* ---- shapes: an interaction use's look over stage 3's SHAPE.use (its border and a size, useSize), and the inline frame ---- */
const ovBody = n => `<rect x="${r2(n.x)}" y="${r2(n.y)}" width="${r2(n.w)}" height="${r2(n.h)}" class="n-mask"/><rect x="${r2(n.x)}" y="${r2(n.y)}" width="${r2(n.w)}" height="${r2(n.h)}" class="n-body" fill="${OV_SD.bg}" stroke="${OV_SD.line}"/>`;
const ovBox = { out: boxOut(0), inset: () => 0, face: n => [n.y, n.y + n.h] };
SHAPE['ov-use'] = { ...ovBox, size: n => useSize(String(n.label ?? '')), draw: n => SHAPE.use.draw(n).replace(/^<g [^>]*>/, m => m + ovBody(n)) };
// the inline view's markup with nothing the canvas reads as its own (§11.2): no .node, data-id, tabindex or role, no hit
// strip (.ll-hit, from which src/typed/edit.js starts a connect) or frame hit (.f-hit); a body is drawn as one, but not
// styled as the node's when the inline node is hovered or selected
const ovQuiet = s => s.replace(/<(?:rect|path) [^>]*class="(?:ll-hit|f-hit)"[^>]*\/>/g, '').replace(/ class="node /g, ' class="')
  .replace(/ (?:data-id|data-o|tabindex|role|aria-label)="[^"]*"/g, '').replace(/class="n-mask"/g, 'fill="var(--um-mask)" class="ov-mask"').replace(/class="n-body/g, 'stroke-width="1.5" class="ov-body');
// a message as the sequence view draws it, by hand: its path (dashed for a reply or a create), its arrowhead, its label
const OV_TIP = { arrow: [10, 4, true], open: [10, 5, false] };
// added green, removed rose and dashed, as the sequence view draws diff()'s marks (audit 45: an inline message drawn as live);
// changed with the edited dot, off its label, as the sequence view draws a changed message (audit 49)
const OV_CH = { added: ['var(--um-green)', ''], new: ['var(--um-green)', ''], removed: ['var(--um-rose)', '5 5'] }, OV_ED = ['changed', 'modified'];
const ovDot = e => { const P = e.pts, l = e.lbl; let a = P[0], b = P[1]; for (let k = 2; k < P.length; k++) if (Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]) > Math.hypot(b[0] - a[0], b[1] - a[1])) [a, b] = [P[k - 1], P[k]];
  const out = ([x, y]) => !l || !(x > l.x - 7 && x < l.x + l.w + 7 && y > l.y - 7 && y < l.y + l.h + 7);
  const [x, y] = [.5, .25, .75, .15, .85].map(t => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]).find(out) || [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  return `<circle cx="${r2(x)}" cy="${r2(y)}" r="4" class="edited-dot"><title>Edited</title></circle>`; };
function ovMessage(e, change) {
  const C = typeof change === 'string' && Object.hasOwn(OV_CH, change.toLowerCase()) && OV_CH[change.toLowerCase()], line = C ? C[0] : OV_SD.line;
  const T = OV_TIP[e.end && e.end.to] || OV_TIP.open, P = e.pts, [p, q] = P.slice(-2), L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, u = [(q[0] - p[0]) / L, (q[1] - p[1]) / L];
  const b = [q[0] - u[0] * T[0], q[1] - u[1] * T[0]], s = [-u[1] * T[1], u[0] * T[1]], pts = T[2] ? trimLine(P, 0, T[0]) : P, dash = C && C[1] ? ` stroke-dasharray="${C[1]}"` : e.end && e.end.dashed ? ' stroke-dasharray="6 4"' : '';
  const tip = `M${r2(b[0] + s[0])} ${r2(b[1] + s[1])}L${r2(q[0])} ${r2(q[1])}L${r2(b[0] - s[0])} ${r2(b[1] - s[1])}${T[2] ? 'Z' : ''}`, l = e.lbl;
  return `<g class="ov-msg" data-sort="${esc(e.sort)}"><path d="M${pts.map(c => `${r2(c[0])} ${r2(c[1])}`).join('L')}" fill="none" stroke="${line}" stroke-width="1.4"${dash}/>`
    + `<path d="${tip}" fill="${T[2] ? line : 'none'}" stroke="${line}" stroke-width="1.4" stroke-linejoin="round"/>`
    + (typeof change === 'string' && OV_ED.includes(change.toLowerCase()) && Array.isArray(e.pts) && e.pts.length > 1 ? ovDot(e) : '')
    + (l && OV_HAS(l.text) ? `<g class="ov-lab"><rect x="${r2(l.x)}" y="${r2(l.y)}" width="${r2(l.w)}" height="${r2(l.h)}" fill="${OV_SD.bg}"/>${brLines(l.text).map((t, i) => `<text x="${r2(l.x + l.w / 2)}" y="${r2(l.y + 12 + i * 13)}" text-anchor="middle" fill="var(--um-text)" style="font:500 10.5px var(--um-sans, sans-serif)">${esc(fit(t, 10.5, l.w))}</text>`).join('')}</g>` : '') + '</g>';
}
// the sequence's picture inside the frame: sqDraw's layer (frames, stems, uses' boxes, bars, crosses), then each head, each
// fragment's tag, each operand's guard and each use's name by frame.js's shapes, then the messages
// a message the sequence view lists by id takes its model line's change, as the sequence view draws it (audit 46)
// and each head, fragment, operand and use takes its change too, marked as the sequence view's shapes are (markShape): a lifeline
// its view's override's or its model node's, a fragment its own, an operand its fragment's added or removed, a use its line's (audit 48)
function ovInner(run, sv, model) {
  const E = new Map(); OV_ARR(model && model.edges).forEach(e => { if (OV_OBJ(e) && typeof e.id === 'string' && !E.has(e.id)) E.set(e.id, e); });
  const word = x => (OV_OBJ(x) && typeof x.change === 'string' ? x.change.toLowerCase() : null);
  const ch = new Map(); OV_ARR(sv && sv.edges).forEach(x => { const e = typeof x === 'string' ? E.get(x) : x; if (OV_OBJ(e) && typeof e.change === 'string' && !ch.has(e.id)) ch.set(e.id, e.change); });
  // a lifeline the sequence view holds as its own (view.nodes) too, one a model node's id takes being that node (audit 51)
  const ov = OV_OBJ(sv && sv.nodeOverrides) ? sv.nodeOverrides : {}, N = new Map();
  [...OV_ARR(model && model.nodes), ...OV_ARR(sv && sv.nodes)].forEach(n => { if (OV_OBJ(n) && typeof n.id === 'string' && !N.has(n.id)) N.set(n.id, n); });
  const own = new Map(); OV_ARR(sv && sv.fragments).forEach(f => { if (!OV_OBJ(f) || typeof f.id !== 'string') return; const c = word(f); if (!own.has(f.id)) own.set(f.id, c);
    OV_ARR(f.members).forEach(m => { if (OV_OBJ(m) && typeof m.id === 'string' && !own.has(m.id)) own.set(m.id, word(m) || (c === 'added' || c === 'new' || c === 'removed' ? c : null)); }); });
  const change = n => (n.shape === 'lifeline' ? word(Object.hasOwn(ov, n.id) ? ov[n.id] : null) || word(N.get(n.id)) : n.shape === 'use' ? (typeof ch.get(n.id) === 'string' ? ch.get(n.id).toLowerCase() : null) : own.get(n.id)) || null;
  const draw = (s, n) => { const c = change(n), out = SHAPE[s].draw(n, 'var(--um-slate)', 'var(--um-slate-f)'); return c ? markShape({ ...n, change: c }, out) : out; };
  const by = s => run.nodes.filter(n => n.shape === s);
  return ovQuiet(sqDraw(run, { esc, r2, textW }).under + by('lifeline').map(n => draw('lifeline', n)).join('')
    + ['frame', 'operand', 'use'].map(s => by(s).map(n => draw(s, n)).join('')).join('') + run.edges.map(e => ovMessage(e, ch.get(e.id))).join(''));
}
const ovTagOf = t => tagSize(`sd ${t}`).h; // the tag over an inline sequence: its name's lines
SHAPE['ov-inline'] = { ...ovBox,
  draw(n) {
    // a name the author broke: a line each, the tag as tall as its lines (ovTagOf) or the name centred (audit 22)
    const S = n.sd, t = String(n.label ?? ''), b = S && S.bounds, m = (brLines(t).length - 1) * 13;
    const inner = b ? frameTag(n.x, n.y, `sd ${t}`, n.w) + `<g class="ov-sd" aria-hidden="true" transform="translate(${r2(n.x + (n.w - b.w) / 2 - b.x)} ${r2(n.y + ovTagOf(t))})">${S.markup}</g>`
      : frameTag(n.x, n.y, 'sd', n.w) + frLines(n.x + n.w / 2, n.y + n.h / 2 + 4 - m / 2, t, 11, n.w - 2 * (tagSize('sd').w + 8), 600, 'middle');
    return `<g class="node ov-inline" data-id="${esc(n.id)}" data-shape="ov-inline" tabindex="-1" role="img" aria-label="${esc(n.aria || 'Inline interaction ' + t)}">${ovBody(n)}${inner}</g>`;
  },
};
for (const k of ['ov-use', 'ov-inline']) { const S = SHAPE[k]; S.ports = (n, side, j = 1) => portsOn(S, n, side, j); }

/* ---- names (A1, L13): "Decision Payment accepted?, 2 exits", "Interaction use Find a book, opens Find a book" ---- */
function ovNodeName(model, I, x, ins, outs, sd) {
  const t = ovLabel(x), st = ovStereo(x), nm = `${ovWordOf(x.type)}${t ? ' ' + t : ''}${st.length ? ` (${st.join(', ')})` : ''}`;
  const opens = () => { const v = I.V.get(x.opensView); return v && v.diagram === 'uml.sequence' ? `, opens ${labelOr(v.title, v.id)}` : ', opens no sequence view'; };
  switch (x.type) {
    case 'uml.Comment': return 'Comment: ' + elName(x);
    case 'uml.DecisionNode': return `${nm}, ${ovPlural(outs, 'exit')}`;
    case 'uml.MergeNode': return `${nm}, ${ovPlural(ins, 'entry', 'entries')}`;
    case 'uml.ForkNode': return `${nm}, ${ovPlural(outs, 'branch', 'branches')}`;
    case 'uml.JoinNode': return `${nm}, ${ovPlural(ins, 'branch', 'branches')}`;
    case 'uml.InteractionUse': return nm + opens();
    case 'uml.Interaction': return !sd ? nm + opens() : `${nm}, ${ovPlural(sd.heads, 'lifeline')}, ${ovPlural(sd.messages, 'message')}${sd.small ? '' : ', drawn as its frame only'}`;
    default: return nm;
  }
}
const ovFlowName = (I, e) => { const g = OV_PROPS(e).guard;
  return e.type === 'uml.CommentLink' ? `Comment link from ${ovNm(I, e.from)} to ${ovNm(I, e.to)}`
    : `Control flow from ${ovNm(I, e.from)} to ${ovNm(I, e.to)}${flowStereo(e).length ? ', ' + flowStereo(e).join(' ') : ''}${OV_HAS(e.label) ? ', ' + e.label : ''}${OV_HAS(g) ? ', guard ' + g : ''}`; };

/* ---- the legend: each line kind drawn, then each control glyph, by its node type (§14) ---- */
const ovLegendItem = (svg, name, says) => `<span class="lgi" title="${esc(name + ' — ' + says)}"><svg class="lgs" viewBox="0 0 28 16" aria-hidden="true">${svg}</svg><b>${esc(name)}</b><span>${esc(says)}</span></span>`;
const OV_DIAMOND = '<path d="M14 1L21 8L14 15L7 8Z" fill="var(--um-stage-bg)" stroke="var(--um-muted)" stroke-width="1.4"/>', OV_BAR = '<rect x="11.5" y="1" width="5" height="14" fill="var(--um-text)"/>';
const OV_LEGEND = [
  ['uml.ControlFlow', '<g stroke="var(--um-muted)" stroke-width="1.4" stroke-linejoin="round" fill="none"><path d="M2 8H26"/><path d="M17 3L26 8L17 13"/></g>', 'Control flow', 'what runs next'],
  ['uml.CommentLink', '<path d="M2 8H26" stroke="var(--um-muted)" stroke-width="1.4" stroke-dasharray="3 2"/>', 'Comment link', 'what a comment is about'],
  ['uml.InitialNode', '<circle cx="14" cy="8" r="6" fill="var(--um-text)"/>', 'Initial node', 'where the flow starts'],
  ['uml.ActivityFinalNode', '<circle cx="14" cy="8" r="6.5" fill="var(--um-stage-bg)" stroke="var(--um-muted)" stroke-width="1.4"/><circle cx="14" cy="8" r="3.5" fill="var(--um-text)"/>', 'Activity final', 'ends the whole flow'],
  ['uml.FlowFinalNode', '<circle cx="14" cy="8" r="6.5" fill="var(--um-stage-bg)" stroke="var(--um-muted)" stroke-width="1.4"/><path d="M9.4 3.4L18.6 12.6M18.6 3.4L9.4 12.6" stroke="var(--um-muted)" stroke-width="1.4"/>', 'Flow final', 'ends one branch'],
  ...[['uml.DecisionNode', 'Decision', 'one way out, by its guards'], ['uml.MergeNode', 'Merge', 'where ways meet']].map(([k, name, says]) => [k, OV_DIAMOND, name, says]),
  ...[['uml.ForkNode', 'Fork', 'splits into branches that run together'], ['uml.JoinNode', 'Join', 'waits for all its branches']].map(([k, name, says]) => [k, OV_BAR, name, says]),
];
const ovLegendOf = (edges, nodes) => { const has = new Set([...edges.map(e => e.type), ...nodes.map(n => n.type)]);
  return OV_LEGEND.filter(([k]) => has.has(k)).map(([, svg, name, says]) => ovLegendItem(svg, name, says)); };

/* ---- the view laid out: { model, view, pos, memo } ----
   Each node by its shape, sized before the layout: a bar by the lines on its busier side, every line of a bar on its long
   side (the router reads no shape, §4.1); an inline interaction by its sequence's bounds under the "sd" tag. The inline
   view is laid out (sqRun) and drawn here on every call, memo hit or not, so it is never stale; its markup rides on the node
   (n.sd), and a memo hit repaints it onto the kept geometry, saving only layoutTyped's layout and routing. Nothing after
   layoutTyped edits what it returned (§2.4): the result is a new object, its nodes a new array in reading order */
function ovGeo({ model, view, pos, memo }) {
  const I = ovIndex(model, view), down = view.direction === 'down', at = id => ovOwn(pos || {}, id) || [0, 0];
  const ins = new Map(), outs = new Map(), bump = (m, id) => m.set(id, (m.get(id) || 0) + 1);
  I.flows.forEach(e => { bump(outs, e.from); bump(ins, e.to); });
  // what a name counts: the flows the model after draws; a removed node, all it had, the model before's (audit 56)
  const sIn = new Map(), sOut = new Map(); I.flows.forEach(e => { if (liveLine(e, I.gone) || I.gone(e.from)) bump(sOut, e.from); if (liveLine(e, I.gone) || I.gone(e.to)) bump(sIn, e.to); });
  const bar = id => I.el(id).type === 'uml.ForkNode' || I.el(id).type === 'uml.JoinNode';
  const nodes = I.ids.map(id => { const x = I.el(id), shape = ovOwn(OV_SHAPE, x.type) || 'rounded', d = { id, label: [...(['diamond', 'ov-use', 'ov-inline'].includes(shape) ? ovStereo(x).map(t => `«${t}»`) : []), ...(ovLabel(x) ? [ovLabel(x)] : [])].join(' '), type: x.type, kind: 'file', shape, col: at(id)[0], row: at(id)[1] };
    const sd = x.type === 'uml.Interaction' ? ovInline(model, I, x) : null;
    d.aria = ovNodeName(model, I, x, sIn.get(id) || 0, sOut.get(id) || 0, sd); d.saysOpens = x.type === 'uml.InteractionUse' || x.type === 'uml.Interaction' && !sd;
    if (shape === 'rounded') d.stereotypes = ovStereo(x);
    if (shape === 'bar') Object.assign(d, { busy: Math.max(ins.get(id) || 0, outs.get(id) || 0), down });
    if (shape === 'ov-inline') { const b = sd && sd.run && sd.run.bounds, tw = tagSize(`sd ${d.label}`).w + 2 * OV_SD.pad;
      // drawn inline, it reads the lifelines and messages its interaction draws: what diff() marks it by (audit 48)
      // and its fragments and operands, which marks() reads in that view (readsIn, audit 49)
      const rd = b ? [...new Set([...OV_ARR(sd.view.nodeIds), ...sqDrawnMessages(model, sd.view).map(o => o.id), ...OV_ARR(sd.run.nodes).map(n => n && n.id)].filter(x => typeof x === 'string'))] : [];
      return { ...d, ...(b ? { w: Math.ceil(Math.max(b.w + 2 * OV_SD.pad, tw)), h: Math.ceil(ovTagOf(d.label) + b.h), sd: { bounds: b, markup: ovInner(sd.run, sd.view, model) }, ...(rd.length ? { reads: rd, readsIn: sd.view.id } : {}) } : useSize(d.label)) }; }
    return { ...d, ...SHAPE[shape].size(d) }; });
  const edges = I.lines.map(e => ({ id: e.id, _id: e.id, type: e.type, from: e.from, to: e.to, aria: ovFlowName(I, e), ...(OV_OBJ(e.style) || typeof e.style === 'string' ? { style: e.style } : {}),
    ...(e.type === 'uml.CommentLink' ? { end: { from: 'none', to: 'none', dashed: true } }
      : { end: { from: 'none', to: 'open' }, label: flowLabel(e) || undefined, cut: 280, ...(bar(e.from) ? { fromSide: 'right' } : {}), ...(bar(e.to) ? { toSide: 'left' } : {}) }) }));
  // a typed view makes no room for a label (layoutGraph's labelRoom is a map's). A row's nodes share its top, not their middle,
  // so a flow between two of different heights jogs halfway across the gap, and its label sits on one half, clear of the
  // nodes' stubs (22 px): the gap is twice that and the widest label laid out right, its 18 px height laid out down.
  // ponytail: one gap for every column, so one long guard widens them all (to ~612 px at the 280 px cut); room only where a
  // labelled flow runs needs a per-column gap from layoutGraph (it has gapAfter inside, no option for it). Less than twice drops guards
  const wide = Math.max(0, ...edges.filter(e => e.label).map(labelW)), gap = wide ? Math.ceil(Math.max(64, 2 * ((down ? 18 : wide) + OV_GAP))) : 64;
  const g = layoutTyped({ nodes, edges, direction: down ? 'down' : 'right', gap, rgap: 56, repair: false, reroute: false, sideSwap: true }, memo); // P1 on a shared CI runner (§17)
  // reading order (§14): by rank (the layout's column, then its row), then the lines
  const order = I.ids.filter(id => g.byId[id]).sort((a, b) => g.byId[a].col - g.byId[b].col || g.byId[a].row - g.byId[b].row);
  return { ...g, nodes: order.map(id => g.byId[id]), order: [...order, ...g.edges.map(e => e.id)], legend: ovLegendOf(g.edges, g.nodes) };
}

/* ---- validators (§11.3): the shared flow rules (src/uml/flow.js), then the overview's own. Each problem:
   { level, rule, path, message, ids } ---- */
const OV_RULES = {
  ...FLOW_RULES,
  'opens-sequence': 'an interaction use or an inline interaction opens a sequence view of the model',
  'overview-kinds': 'an interaction overview shows control nodes, interaction uses, inline interactions and comments only',
  'comment-link': 'a comment link has a comment at one end',
  'inline-size': `an inline interaction's view has at most ${OV_MAX.heads} lifelines and ${OV_MAX.messages} messages, else it is drawn as its frame only`,
};
const OV_EXT_CMT = ['uml.Package', 'uml.Profile', 'sysml.Requirement'];
const OV_EXT_PKG = ['uml.Package', 'uml.Profile'];
function ovProblems(model, view) {
  if (!OV_OBJ(view)) return [];
  const ctx = ovCtx(model, view), I = ovIndex(model, view, ctx), flows = viewFlows(model, view, ctx.fl);
  const out = [...flowProblems(model, view, OV_ENDS, flows, ctx.fl)], vi = ctx.viewIdx.get(view) ?? -1;
  const say = (level, rule, path, ids, msg) => out.push({ level, rule, path, ids, message: `${rule}: ${msg}` });
  const nIds = OV_ARR(view.nodeIds), nPos = new Map();
  for (let i = 0; i < nIds.length; i++) if (!nPos.has(nIds[i])) nPos.set(nIds[i], i);
  I.ids.forEach(id => { const [x, path] = I.N.get(id), nm = `${ovWordOf(x.type).toLowerCase()} ${id}${OV_HAS(x.label) ? ` ("${x.label}")` : ''}`;
    if (!OV_NODES.includes(x.type)) say('warning', 'overview-kinds', `views[${vi}].nodeIds[${nPos.get(id) ?? -1}]`, [id], `view ${view.id} shows ${nm}, which an interaction overview does not draw: drawn as an action`);
    const p = x.parent != null ? (I.N.get(x.parent) || [])[0] : null;
    const okExt = p && !I.shown.has(x.parent) && ((x.type === 'uml.Comment' && OV_EXT_CMT.includes(p.type)) || (x.type === 'uml.Package' && OV_EXT_PKG.includes(p.type)));
    if (x.parent != null && !okExt) say('error', 'overview-kinds', `${path}.parent`, [id, x.parent], `${nm} has parent ${jsonText(x.parent)}: an interaction overview diagram has no owner boxes`);
    if (x.type !== 'uml.InteractionUse' && x.type !== 'uml.Interaction') return;
    const v = I.V.get(x.opensView);
    if (!v || v.diagram !== 'uml.sequence') return say('error', 'opens-sequence', `${path}.opensView`, [id], `${nm} opens ${x.opensView == null ? 'no view' : !v ? `${jsonText(x.opensView)}, which is not a view of the model` : `view ${v.id}, a ${v.diagram || 'map'}, not a sequence`}`);
    const sd = x.type === 'uml.Interaction' && ovInline(model, I, x, false);
    if (sd && !sd.small) say('warning', 'inline-size', `${path}.opensView`, [id, v.id], `${nm} shows view ${v.id}, of ${ovPlural(sd.heads, 'lifeline')} and ${ovPlural(sd.messages, 'message')}: over ${OV_MAX.heads} lifelines or ${OV_MAX.messages} messages it is drawn as its frame only`); });
  let vePos = null;
  const eIdx = e => { if (!vePos) { vePos = new Map(); OV_ARR(view.edges).forEach((x, j) => { const k = OV_OBJ(x) ? x : x; if (!vePos.has(k)) vePos.set(k, j); if (OV_OBJ(x) && typeof x.id === 'string' && !vePos.has(x.id)) vePos.set(x.id, j); }); }
    const hit = vePos.get(e); return hit !== undefined ? hit : (vePos.get(e.id) ?? -1); };
  const ePath = e => (Array.isArray(view.edges) ? `views[${vi}].edges[${eIdx(e)}]` : `edges[${ctx.edgeIdx.get(e) ?? -1}]`);
  I.stray.forEach(e => say('warning', 'overview-kinds', ePath(e), [e.id], `view ${view.id} shows ${ovWordOf(e.type).toLowerCase()} ${e.id}, a line an interaction overview does not draw: not drawn`));
  I.lines.forEach(e => { if (e.parent != null) say('error', 'overview-kinds', ePath(e) + '.parent', [e.id, e.parent], `${e.id} has parent ${jsonText(e.parent)}: an interaction overview diagram has no owner boxes`); });
  I.lines.filter(e => e.type === 'uml.CommentLink' && ![e.from, e.to].some(id => I.el(id).type === 'uml.Comment'))
    .forEach(e => say('warning', 'comment-link', ePath(e), [e.id, e.from, e.to], `${e.id} joins ${ovNm(I, e.from)} and ${ovNm(I, e.to)}, neither a comment`));
  return out;
}

/* ---- describe(): the view in words: from the initial nodes along the flows, breadth first (a fork's branches side by side),
   each node once by its accessible name and where its flows go, each by "name [guard]"; then what no flow reaches; then the
   comments' links ---- */
function ovDescribe(model, viewId) {
  const v = OV_ARR(model && model.views).find(x => OV_OBJ(x) && x.id === viewId); if (!v) throw new Error(`umlimator: no view ${jsonText(viewId)}`);
  const I = ovIndex(model, v), seen = new Set(), walk = [], out = new Map(), inCount = new Map();
  for (const e of I.flows) {
    let a = out.get(e.from); if (!a) out.set(e.from, a = []); a.push(e);
    inCount.set(e.to, (inCount.get(e.to) || 0) + 1);
  }
  const visit = (...q) => { for (const id of q) if (!seen.has(id)) { seen.add(id); walk.push(id); const es = out.get(id); if (es) for (const e of es) q.push(e.to); } };
  visit(...I.ids.filter(id => I.el(id).type === 'uml.InitialNode')); I.ids.forEach(id => visit(id));
  const lines = [`${labelOr(v.title, v.id)}: an interaction overview diagram of ${ovPlural(I.ids.length, 'node')} and ${ovPlural(I.flows.length, 'flow')}.`];
  walk.forEach(id => { const x = I.el(id), es = out.get(id) || [], next = es.map(e => { const t = flowText(e.label, OV_PROPS(e).guard); return `${ovNm(I, e.to)}${flowStereo(e).length ? ' ' + flowStereo(e).join(' ') : ''}${!t ? '' : OV_HAS(e.label) ? ' by ' + t : ' ' + t}`; }); // its «stereotypes» too (audit 17)
    lines.push(`${ovNodeName(model, I, x, inCount.get(id) || 0, es.length, x.type === 'uml.Interaction' ? ovInline(model, I, x, false) : null)}${next.length ? '; then ' + next.join(', ') : ''}.`); });
  I.lines.filter(e => e.type === 'uml.CommentLink').forEach(e => lines.push(ovFlowName(I, e) + '.'));
  return lines.join('\n');
}

/* ---- editing (§11.3, §12): each hook returns commands, { pick, then }, null for the default, or { error } ---- */
function ovFreshId(model, base) {
  const used = new Set(); usedIds(model, used);
  const b = String(base).trim().toLowerCase().replace(/[^\p{L}\p{N}_$]+/gu, '-').replace(/^-+|-+$/g, '') || 'node';
  let k = 1; while (used.has(k === 1 ? b : `${b}-${k}`)) k++;
  return k === 1 ? b : `${b}-${k}`;
}
/* add(model, view, entry, label, at): the palette and N. An interaction use or an inline interaction (an entry that opens a
   sequence) asks for its view first, from the model's sequence views (S18), and is added with opensView set and, with no
   name typed, the view's title; with no sequence view, nothing is added. Anything else is added under its name, if any */
function ovAdd(model, view, entry, label, at) {
  if (!OV_OBJ(view) || !OV_OBJ(entry) || typeof entry.type !== 'string') return null;
  const t = String(label ?? '').trim();
  const make = (name, more = {}) => [{ op: 'add', element: { id: ovFreshId(model, name || ovWordOf(entry.type)), type: entry.type, ...(name ? { label: name } : {}), ...more }, view: view.id }];
  if (entry.opens !== 'uml.sequence') return make(t);
  const vs = OV_ARR(model.views).filter(v => OV_OBJ(v) && v.diagram === 'uml.sequence');
  if (!vs.length) return { error: 'The model has no sequence view for it to open: add one first' };
  return { pick: vs.map(v => String(labelOr(v.title, v.id))), then: i => (vs[i] ? make(t || String(labelOr(vs[i].title, vs[i].id)), { opensView: vs[i].id }) : []) }; // a view titled "" by its id (audit 33)
}
/* connect(model, view, from, to, at, line): a comment link through commentConnect (audit 46); a control flow added as the
   activity view adds one, which shares its flow rules (flow.js): a decision's second exit gets the guard else when neither has
   one, and a flow that brings an error the model did not have (into an initial node, out of a final) is refused in its
   words, as the activity's acGuard (audit 48) */
function ovConnect(model, view, from, to, at, line) {
  if (!OV_OBJ(line) || line.type === 'uml.CommentLink') return commentConnect(model, view, from, to, line);
  if (!OV_OBJ(view) || line.type !== 'uml.ControlFlow') return null;
  const x = OV_ARR(model && model.nodes).find(n => OV_OBJ(n) && n.id === from), outs = viewFlows(model, view).map(([e]) => e).filter(e => e.from === from);
  const g = e => (OV_HAS(OV_PROPS(e).guard) ? String(OV_PROPS(e).guard).trim() : undefined), props = OV_OBJ(line.props) ? copyOf(line.props) : {};
  if (x && x.type === 'uml.DecisionNode' && outs.length === 1 && !OV_HAS(props.guard) && g(outs[0]) !== 'else') props.guard = 'else';
  const commands = [{ op: 'add', element: { id: ovFreshId(model, `${from}-${to}`), type: line.type, from, to, ...(Object.keys(props).length ? { props } : {}) }, view: view.id }];
  const key = p => p.rule + ' ' + p.ids.join(' '), errs = m => ovProblems(m, OV_ARR(m.views).find(v => OV_OBJ(v) && v.id === view.id)).filter(p => p.level === 'error');
  let now; try { now = apply(model, commands); } catch (e) { return { error: String(e.message) }; }
  const was = new Set(errs(model).map(key)), bad = errs(now).find(p => !was.has(key(p)));
  return bad ? { error: bad.message } : commands;
}
/* rename(model, view, id, text): F2 on a control flow reads "name [guard]" (§7.2) and sets the parts that changed, an
   absent part cleared; a text the parser refuses is { error } (E3). Anything else: null, the default set label */
function ovRename(model, view, id, text) {
  const e = flowOf(model, view, id); // the view's own flow too (audit 19)
  if (!e || e.type !== 'uml.ControlFlow') return null;
  return flowRename(e, text);
}

/* owner(model, view, id, parent): overview diagrams have no container owners; allow null to clear malformed parents */
function ovOwner(model, view, id, parent) {
  const V = OV_OBJ(view) ? view : OV_ARR(model && model.views).find(v => OV_OBJ(v) && v.id === view);
  const find = (xs, ys) => [...OV_ARR(xs), ...OV_ARR(ys)].find(x => OV_OBJ(x) && x.id === id);
  const node = find(V && V.nodes, model && model.nodes), edge = !node ? find(V && V.edges, model && model.edges) : null;
  const x = node || edge;
  if (!x) return null;
  if ((x.parent ?? null) === (parent ?? null)) return [];
  if (parent == null) return null;
  return { error: `overview-kinds: ${node ? `${ovWordOf(node.type)} ${elName(node)}` : edge.id} has no owner in an interaction overview diagram` };
}

/* ---- the type ---- */
const OV_STEREO = { key: 'stereotypes', label: 'Stereotypes', kind: 'list' };
const ovWordIdx = umlModelMemo(model => {
  const N = new Map();
  for (const n of OV_ARR(model && model.nodes)) if (OV_OBJ(n) && !N.has(n.id)) N.set(n.id, n);
  return N;
});
const OVERVIEW_TYPE = registerDiagramType('uml.interaction-overview', {
  untypedLine: null, // a line of no notation is no control flow: not drawn, said by overview-kinds (audit 30)
  title: 'interaction overview diagram',
  inlines: true, // an inline interaction draws the sequence view it opens: diff() lists this view when that one changes (audit 39)
  // control nodes but the decision (its question, S8) are added with no name prompt (§12.1); a use and an inline
  // interaction ask for the view they open, V changes it
  elements: [['InitialNode', 'Initial', { name: false }], ['ActivityFinalNode', 'Final', { name: false }], ['FlowFinalNode', 'Flow final', { name: false }], ['DecisionNode', 'Decision'],
    ['MergeNode', 'Merge', { name: false }], ['ForkNode', 'Fork', { name: false }], ['JoinNode', 'Join', { name: false }], ['InteractionUse', 'Interaction use', { opens: 'uml.sequence' }],
    ['Interaction', 'Inline interaction', { opens: 'uml.sequence' }], ['Comment', 'Comment']].map(([t, label, more]) => ({ type: 'uml.' + t, label, ...more })),
  lines: [{ type: 'uml.ControlFlow', label: 'Control flow' }, { type: 'uml.CommentLink', label: 'Comment link' }],
  // Stereotypes on every element but a glyph with no text (initial, final, a bar), which draws none (audit 16)
  props: { ...Object.fromEntries(OV_NODES.map(t => [t, ['initial', 'final', 'flow-final', 'bar'].includes(OV_SHAPE[t]) ? [] : [OV_STEREO]])), 'uml.Comment': [], 'uml.ControlFlow': [{ key: 'guard', label: 'Guard', kind: 'text' }, OV_STEREO], 'uml.CommentLink': [] },
  layout: ovGeo,
  // a control-flow diagram, as the activity (layout-flow.md section 7.2; audit 67): a comment link is a dependency, a control
  // flow a flow line; the initial node comes first, a final node last
  flowRole: e => (OV_OBJ(e) && e.type === 'uml.CommentLink' ? 'dep' : 'branch'),
  zoneOf: x => (!OV_OBJ(x) ? null : x.type === 'uml.InitialNode' ? 'first' : x.type === 'uml.ActivityFinalNode' || x.type === 'uml.FlowFinalNode' ? 'last' : null),
  member: { holds: () => false }, // nothing here has members
  validate: ovProblems,
  rules: OV_RULES,
  describe: ovDescribe,
  // the PDF's Kind of an element of no type: "Element", as its accessible name (audit 28); null: the type's word
  word: (model, id) => { const x = ovWordIdx(model).get(id); return x && !x.type ? ovWordOf(x.type) : null; }, // no type (or ""): "Element" (audit 29)
  edits: { add: ovAdd, rename: ovRename, connect: ovConnect, owner: ovOwner }, // a comment link (audit 46), a flow guarded (audit 48)
});

export { OVERVIEW_TYPE, OV_RULES, ovGeo, ovProblems, ovDescribe, ovAdd, ovRename };
