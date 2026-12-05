import { esc, fit, joinWords, textW, widest, wrap2, wrapLines } from '../core/text.js';
import { SHAPE, portsOn, r2 } from '../draw/shapes.js';
import { printTransition, transitionText, trScan } from './transition.js';

/* ---------- control nodes, actions and flows: what the activity, state machine and interaction overview share (work
   package 4.2, notes/stage-4.md §4.1, §7.2, §9.3) ----------
   Six shapes, each with size(n), out(n, d), inset(n, side, t), face(n), ports(n, side, k) and draw(n, c, f), as SHAPE.note
   is (src/uml/class.js). The router reads none of them (Q14): a line ends on the node's box, and the typed line drawer
   slides each end onto the outline by inset (§4.2). Strokes are --um-muted, fills the stage's background or --um-text (T2),
   whatever the kind's colours c and f; every text is cut with fit, so none overflows. A node's accessible name is n.aria,
   which its type writes, else the shape's own word. Hit areas are 24 px at least (E8).
   - initial: a filled 20 px circle (initial node, initial pseudostate);
   - final: a ring round a filled circle, 22 px (activity final, final state);
   - flow-final: a circle with an X, 22 px;
   - diamond: 28 px with no text; with n.label, grown to hold it on at most two lines of 11 px, each cut at 160 px (S8);
   - bar: 6 px thick across the flow and max(48, 16 × (n.busy + 1)) long (n.busy: the lines on its busiest side), lying
     across (L × 6) when n.down, the view being laid out down, else 6 × L; its type sets every line's fromSide or toSide;
   - rounded: a rectangle with 10 px corners, n.stereotypes «…» over n.label, which wraps to three lines of 180 px and
     is then cut, 96 to 320 px wide (action, state; their types draw their glyphs and compartments over it).
   Then the flow rules both the activity and the overview check (§9.3, at S21's levels) and a flow's label (§7.3).
   Ships in lib/umlimator-all.js only. */

const FL_OBJ = x => x !== null && typeof x === 'object' && !Array.isArray(x), FL_ARR = x => (Array.isArray(x) ? x : []);
const FL = { line: 'var(--um-muted)', ink: 'var(--um-text)', bg: 'var(--um-stage-bg)', hit: 12, px: 11, lh: 14, dmax: 160, name: 12, nlh: 16, nmax: 180, st: 11, sth: 14, padX: 10, padY: 8, minW: 96, maxW: 320, minH: 36 };

const flowNode = (n, shape, said, inner) => `<g class="node ${shape}" data-id="${esc(n.id)}" data-shape="${shape}" tabindex="-1" role="img" aria-label="${esc(n.aria || said)}">${inner}</g>`;
const flowSvgText = (x, y, t, px, wt, fill, cls) => `<text x="${r2(x)}" y="${r2(y)}" text-anchor="middle" class="${cls}" fill="${fill}" style="font:${wt} ${px}px var(--um-sans, sans-serif)">${esc(t)}</text>`;
const flowBody = (d, fill) => `<path d="${d}" class="n-mask"/><path d="${d}" class="n-body" fill="${fill}" stroke="${FL.line}"/>`;

// t wrapped at max px into at most k lines, the last holding the rest, each cut to max (a word longer than a line too); a
// line break in t (a Mermaid <br>, F2's Shift+Enter) starts a new line where the author put it (audit 21)
function flowWrap(t, px, max, k) {
  const out = [];
  // between words, between two ideographs (Chinese, Japanese) and inside a word wider than the line (audit 58: one cut line)
  String(t ?? '').split(/\r\n?|[\n\u2028\u2029]/).forEach(part => wrapLines(part, px, max).forEach((l, i) => out.push(i ? l : [l[0], true])));
  if (out.length > k) out.splice(k - 1, out.length, [joinWords(out.slice(k - 1))]);
  return out.map(l => fit(l[0], px, max, true));
}

/* ---- the circles: a filled one, a ring round a dot, one with an X ---- */
const circleOut = (n, d = 0) => { const r = n.w / 2 + d, cx = n.x + n.w / 2, cy = n.y + n.h / 2;
  return `M${r2(cx - r)} ${r2(cy)}A${r2(r)} ${r2(r)} 0 1 0 ${r2(cx + r)} ${r2(cy)}A${r2(r)} ${r2(r)} 0 1 0 ${r2(cx - r)} ${r2(cy)}Z`; };
// how far inside the box's side the circle is at t (beyond its span, at its centre line)
const circleIn = (n, s, t) => { const r = n.w / 2, u = t - (s === 'L' || s === 'R' ? n.y + n.h / 2 : n.x + n.w / 2); return r * (1 - Math.sqrt(Math.max(0, 1 - (u / r) ** 2))); };
const circleHit = n => `<circle cx="${r2(n.x + n.w / 2)}" cy="${r2(n.y + n.h / 2)}" r="${FL.hit}" class="fl-hit" fill="transparent"/>`;
const circle = (shape, D, word, body) => ({ size: () => ({ w: D, h: D }), out: circleOut, inset: circleIn, draw: n => flowNode(n, shape, word, circleHit(n) + body(n)) });
const dot = (n, r) => `<circle cx="${r2(n.x + n.w / 2)}" cy="${r2(n.y + n.h / 2)}" r="${r2(r)}" class="fl-dot" fill="${FL.ink}"/>`;
SHAPE.initial = circle('initial', 20, 'Initial node', n => `<path d="${circleOut(n)}" class="n-mask"/><path d="${circleOut(n)}" class="n-body" fill="${FL.ink}" stroke="${FL.ink}"/>`);
SHAPE.final = circle('final', 22, 'Final node', n => flowBody(circleOut(n), FL.bg) + dot(n, n.w / 2 - 5));
SHAPE['flow-final'] = circle('flow-final', 22, 'Flow final', n => { const cx = n.x + n.w / 2, cy = n.y + n.h / 2, k = n.w / 2 * Math.SQRT1_2;
  return flowBody(circleOut(n), FL.bg) + `<path d="M${r2(cx - k)} ${r2(cy - k)}L${r2(cx + k)} ${r2(cy + k)}M${r2(cx + k)} ${r2(cy - k)}L${r2(cx - k)} ${r2(cy + k)}" class="n-det" stroke="${FL.line}"/>`; });

/* ---- the diamond: its text on at most two lines, the diamond twice the text's box, so the box fits inside it ---- */
const diamondLines = n => { const t = String(n.label ?? '').trim(); return !t ? [] : /[\r\n\u2028\u2029]/.test(t) ? flowWrap(t, FL.px, FL.dmax, 2) : textW(t, FL.px) <= 80 ? [fit(t, FL.px, FL.dmax)] : wrap2(t, FL.px, FL.dmax) || [fit(t, FL.px, FL.dmax)]; };
SHAPE.diamond = {
  size(n) { const ls = diamondLines(n), tw = Math.max(0, widest(ls, l => textW(l, FL.px)));
    return ls.length ? { w: Math.max(28, Math.ceil(2 * tw + 12)), h: Math.max(28, Math.ceil(2 * ls.length * FL.lh + 4)) } : { w: 28, h: 28 }; },
  out(n, d = 0) { const cx = n.x + n.w / 2, cy = n.y + n.h / 2, a = n.w / 2 + d, b = n.h / 2 + d;
    return `M${r2(cx)} ${r2(cy - b)}L${r2(cx + a)} ${r2(cy)}L${r2(cx)} ${r2(cy + b)}L${r2(cx - a)} ${r2(cy)}Z`; },
  inset(n, s, t) { const a = n.w / 2, b = n.h / 2;
    return s === 'L' || s === 'R' ? a * Math.min(1, Math.abs(t - n.y - b) / b) : b * Math.min(1, Math.abs(t - n.x - a) / a); },
  draw(n) { const ls = diamondLines(n), cx = n.x + n.w / 2, y0 = n.y + n.h / 2 - ls.length * FL.lh / 2;
    return flowNode(n, 'diamond', String(n.label ?? '').trim() ? `Decision ${String(n.label).trim()}` : 'Decision', flowBody(SHAPE.diamond.out(n), FL.bg)
      + ls.map((l, i) => flowSvgText(cx, y0 + i * FL.lh + 10.5, l, FL.px, 500, FL.ink, 'c-name')).join('')); },
};

/* ---- the bar: a fork or a join, with a band 24 px thick to hit ---- */
SHAPE.bar = {
  size(n) { const L = Math.max(48, 16 * ((Number.isFinite(n.busy) ? n.busy : 0) + 1)); return n.down ? { w: L, h: 6 } : { w: 6, h: L }; },
  out: (n, d = 0) => `M${r2(n.x - d)} ${r2(n.y - d)}H${r2(n.x + n.w + d)}V${r2(n.y + n.h + d)}H${r2(n.x - d)}Z`,
  inset: () => 0,
  draw(n) { const flat = n.w >= n.h, hit = flat ? [n.x, n.y + n.h / 2 - FL.hit, n.w, 2 * FL.hit] : [n.x + n.w / 2 - FL.hit, n.y, 2 * FL.hit, n.h];
    return flowNode(n, 'bar', 'Fork or join', `<rect x="${r2(hit[0])}" y="${r2(hit[1])}" width="${r2(hit[2])}" height="${r2(hit[3])}" class="fl-hit" fill="transparent"/>`
      + `<path d="${SHAPE.bar.out(n)}" class="n-mask"/><path d="${SHAPE.bar.out(n)}" class="n-body" fill="${FL.ink}" stroke="${FL.ink}"/>`); },
};

/* ---- the rounded rectangle: stereotypes, then the name on up to three lines, centred ---- */
const roundedParts = n => { const st = FL_ARR(n.stereotypes).filter(t => String(t ?? '').trim() !== '').map(t => fit(`«${t}»`, FL.st, FL.maxW - 2 * FL.padX)), ls = flowWrap(n.label, FL.name, FL.nmax, 3);
  return { st, ls, w: Math.ceil(Math.min(FL.maxW, Math.max(FL.minW, widest(st, t => textW(t, FL.st) + 2 * FL.padX), widest(ls, l => textW(l, FL.name) + 2 * FL.padX)))),
    h: Math.max(FL.minH, 2 * FL.padY + st.length * FL.sth + Math.max(1, ls.length) * FL.nlh) }; };
SHAPE.rounded = {
  size: n => { const p = roundedParts(n); return { w: p.w, h: p.h }; },
  out: SHAPE.box.out, inset: SHAPE.box.inset,
  draw(n) { const { st, ls } = roundedParts(n), cx = n.x + n.w / 2, max = n.w - 2 * FL.padX;
    let y = n.y + (n.h - st.length * FL.sth - Math.max(1, ls.length) * FL.nlh) / 2;
    const tx = st.map(t => { const s = flowSvgText(cx, y + 11, fit(t, FL.st, max), FL.st, 400, FL.line, 'c-st'); y += FL.sth; return s; });
    ls.forEach(l => { tx.push(flowSvgText(cx, y + 12, fit(l, FL.name, max), FL.name, 600, FL.ink, 'c-name')); y += FL.nlh; });
    return flowNode(n, 'rounded', String(n.label ?? '').trim() ? `Action ${String(n.label).trim()}` : 'Action', flowBody(SHAPE.rounded.out(n), FL.bg) + tx.join('')); },
};
for (const k of ['initial', 'final', 'flow-final', 'diamond', 'bar', 'rounded']) { const S = SHAPE[k]; S.face = n => [n.y, n.y + n.h]; S.ports = (n, side, j = 1) => portsOn(S, n, side, j); }

/* ---- the flow rules (§9.3), at S21's levels: what UML forbids is an error, what is only unfinished a warning. Each
   problem is { level, rule, path, message, ids }, as in src/uml/class.js. flowProblems(model, view, ends) checks the
   model's flows and the view's own (view.edges objects) that touch a node the view shows (all of them with no view), and
   the control nodes the view shows;
   ends: the node types a flow of the calling type may end on ---- */
const FLOW_LINES = ['uml.ControlFlow', 'uml.ObjectFlow'];
const FLOW_CONTROL = ['uml.InitialNode', 'uml.ActivityFinalNode', 'uml.FlowFinalNode', 'uml.DecisionNode', 'uml.MergeNode', 'uml.ForkNode', 'uml.JoinNode'];
const FLOW_RULES = {
  'flow-ends': 'a flow joins two of the diagram\'s control, action or object nodes, never a partition or a comment',
  'initial-flows': 'an initial node has no incoming flow and one outgoing',
  'final-flows': 'an activity final or a flow final has no outgoing flow',
  'fork-join': 'a fork has one incoming flow and two or more outgoing; a join two or more incoming and one outgoing',
  'decision-merge': 'a decision has one incoming flow and two or more outgoing; a merge two or more incoming and one outgoing',
  'decision-guards': 'each flow out of a decision has a guard, and at most one is else',
};
const flowWord = t => String(t ?? '').split('.').pop().replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase(); // 'uml.ForkNode': "fork node"
// the flows a view's checks weigh, each [flow, path]: the model's that touch a node it shows (all of them with no view), and
// the view's own (view.edges objects), which it draws as it draws the model's (audit 19); one a model flow's id takes is that
// flow's. flowProblems and the activity's object-flow rule both read this list, so they weigh the same flows (audit 22)
function flBuild(model) {
  const ns = FL_ARR(model && model.nodes), es = FL_ARR(model && model.edges), vs = FL_ARR(model && model.views);
  const at = new Map(), nIdx = new Map(), flowByEnd = new Map(), controlNodes = [], viewIdx = new Map();
  const addEnd = (id, pair) => { let a = flowByEnd.get(id); if (!a) flowByEnd.set(id, a = []); a.push(pair); };
  for (let i = 0; i < ns.length; i++) {
    const x = ns[i];
    if (FL_OBJ(x) && !at.has(x.id)) {
      const path = `nodes[${i}]`;
      at.set(x.id, [x, path]);
      nIdx.set(x.id, i);
      if (FLOW_CONTROL.includes(x.type)) controlNodes.push([x.id, x, path]);
    }
  }
  for (let i = 0; i < es.length; i++) {
    const e = es[i];
    if (FL_OBJ(e) && FLOW_LINES.includes(e.type)) {
      const pair = [e, `edges[${i}]`, i];
      addEnd(e.from, pair);
      if (e.to !== e.from) addEnd(e.to, pair);
    }
  }
  for (let i = 0; i < vs.length; i++) {
    const v = vs[i];
    if (!viewIdx.has(v)) viewIdx.set(v, i);
  }
  return { at, nIdx, flowByEnd, controlNodes, viewIdx };
}
const FL_CTX_SEEN = new WeakMap(), FL_NULL_VIEW = Symbol('null-view');
function flCtx(model, view) {
  if (!FL_OBJ(model)) return flBuild(model);
  const ns = Array.isArray(model.nodes) ? model.nodes : null, es = Array.isArray(model.edges) ? model.edges : null, vs = Array.isArray(model.views) ? model.views : null;
  const nn = ns ? ns.length : 0, en = es ? es.length : 0, vn = vs ? vs.length : 0;
  const n0 = nn ? ns[0] : undefined, nLast = nn ? ns[nn - 1] : undefined, e0 = en ? es[0] : undefined, eLast = en ? es[en - 1] : undefined;
  const vk = FL_OBJ(view) ? view : FL_NULL_VIEW, c = FL_CTX_SEEN.get(model);
  if (c && c.nodes === ns && c.edges === es && c.views === vs && c.nn === nn && c.en === en && c.vn === vn
    && c.n0 === n0 && c.nLast === nLast && c.e0 === e0 && c.eLast === eLast && !c.seen.has(vk)) {
    c.seen.add(vk); return c.ctx;
  }
  const ctx = flBuild(model);
  FL_CTX_SEEN.set(model, { nodes: ns, edges: es, views: vs, nn, en, vn, n0, nLast, e0, eLast, seen: new Set([vk]), ctx });
  return ctx;
}
function viewFlows(model, view, _fl = null) {
  const shown = new Set(FL_ARR(view && view.nodeIds)), seen = id => !view || shown.has(id);
  let flows;
  if (view && _fl) {
    const hit = [], seenIdx = new Set();
    for (const id of shown) {
      const list = _fl.flowByEnd.get(id);
      if (!list) continue;
      for (const p of list) if (!seenIdx.has(p[2])) { seenIdx.add(p[2]); hit.push(p); }
    }
    hit.sort((a, b) => a[2] - b[2]);
    flows = hit.map(([e, path]) => [e, path]);
  } else {
    flows = FL_ARR(model && model.edges).map((e, k) => [e, `edges[${k}]`]).filter(([e]) => FL_OBJ(e) && FLOW_LINES.includes(e.type) && (seen(e.from) || seen(e.to)));
  }
  const vi = _fl ? (_fl.viewIdx.get(view) ?? -1) : FL_ARR(model && model.views).indexOf(view), ids = new Set(flows.map(([e]) => e.id));
  FL_ARR(view && view.edges).forEach((e, j) => { if (FL_OBJ(e) && FLOW_LINES.includes(e.type) && !ids.has(e.id) && (seen(e.from) || seen(e.to))) { ids.add(e.id); flows.push([e, `views[${vi}].edges[${j}]`]); } });
  return flows;
}
function flowProblems(model, view, ends, _flows = null, _fl = null) {
  const fl = _fl || flCtx(model, view), at = fl.at, out = [], shown = new Set(FL_ARR(view && view.nodeIds));
  const el = id => (at.get(id) || [])[0], nm = id => { const x = el(id); return x && x.label != null && x.label !== '' ? `${flowWord(x.type)} ${id} ("${x.label}")` : `${x ? flowWord(x.type) + ' ' : ''}${id}`; };
  const say = (rule, path, ids, msg, level = 'error') => out.push({ level, rule, path, ids: ids.filter(x => x != null), message: `${rule}: ${msg}` });
  const flows = _flows || viewFlows(model, view, fl);
  const ins = new Map(), outs = new Map(), add = (m, id, e) => { let a = m.get(id); if (!a) m.set(id, a = []); a.push(e); };
  flows.forEach(([e, path]) => { add(outs, e.from, e); add(ins, e.to, e);
    [e.from, e.to].forEach(id => { const x = el(id); if (x && !FL_ARR(ends).includes(x.type)) say('flow-ends', path, [e.id, id], `${e.id} ends on ${nm(id)}, which a flow may not end on`); }); });
  const list = es => es.map(e => e.id).join(', '), flowsN = (k, how) => `${k} ${how} flow${k === 1 ? '' : 's'}`;
  const checkControl = ([id, x, path]) => {
    const i = ins.get(id) || [], o = outs.get(id) || [], ids = es => [id, ...es.map(e => e.id)];
    const many = (rule, es, how, most) => { if (es.length > most) say(rule, path, ids(es), `${nm(id)} has ${flowsN(es.length, how)} (${list(es)}); it may have ${most ? 'one' : 'none'}`); };
    const few = (rule, es, how) => { if (es.length < 2) say(rule, path, ids(es), `${nm(id)} has ${flowsN(es.length, how)}; it wants two or more`, 'warning'); };
    switch (x.type) {
      case 'uml.InitialNode': many('initial-flows', i, 'incoming', 0); many('initial-flows', o, 'outgoing', 1);
        if (!o.length) say('initial-flows', path, [id], `${nm(id)} has no outgoing flow yet`, 'warning'); break;
      case 'uml.ActivityFinalNode': case 'uml.FlowFinalNode': many('final-flows', o, 'outgoing', 0); break;
      case 'uml.ForkNode': many('fork-join', i, 'incoming', 1); few('fork-join', o, 'outgoing'); break;
      case 'uml.JoinNode': many('fork-join', o, 'outgoing', 1); few('fork-join', i, 'incoming'); break;
      case 'uml.MergeNode': many('decision-merge', o, 'outgoing', 1); few('decision-merge', i, 'incoming'); break;
      case 'uml.DecisionNode': { many('decision-merge', i, 'incoming', 1); few('decision-merge', o, 'outgoing');
        const g = e => (FL_OBJ(e.props) && e.props.guard != null ? String(e.props.guard).trim() : ''), bare = o.filter(e => !g(e)), elses = o.filter(e => g(e) === 'else');
        if (bare.length) say('decision-guards', path, ids(bare), `${flowsN(bare.length, 'outgoing')} of ${nm(id)} ${bare.length === 1 ? 'has' : 'have'} no guard (${list(bare)})`, 'warning');
        if (elses.length > 1) say('decision-guards', path, ids(elses), `${nm(id)} has ${elses.length} exits guarded else (${list(elses)}); at most one may be`, 'warning'); }
    }
  };
  if (view) {
    const items = [];
    for (const id of shown) { const entry = at.get(id); if (entry && FLOW_CONTROL.includes(entry[0].type)) items.push([id, entry[0], entry[1]]); }
    items.sort((a, b) => fl.nIdx.get(a[0]) - fl.nIdx.get(b[0]));
    for (const item of items) checkControl(item);
  } else {
    for (const item of fl.controlNodes) checkControl(item);
  }
  return out;
}

/* ---- a flow's label (§7.2, §7.3): "name [guard]", the name in the trigger's place; a guard alone "[guard]". F2's text is
   read by parseFlow, which refuses an effect, so a name holding / or a [ outside brackets is written in the properties
   panel; printFlow is null for such a name (it would not read back), and the line is drawn by flowText ---- */
const flowText = (name, guard) => transitionText({ trigger: name, guard });
const printFlow = (name, guard) => printTransition({ trigger: name, guard });
function parseFlow(text) {
  const r = trScan(text, 'a flow is name [guard]', false);
  return r.error ? r : r.slash >= 0 ? { error: 'a flow is name [guard]: it has an effect; a name holding / is written in the properties panel' } : { name: r.trigger, guard: r.guard };
}

// a flow's stereotypes, drawn «…» before its name [guard] and said in its accessible name (audit 16)
const flowStereo = e => FL_ARR(FL_OBJ(e.props) ? e.props.stereotypes : null).filter(t => t != null && String(t).trim() !== '').map(t => `«${t}»`);
const flowLabel = e => [...flowStereo(e), flowText(e.label, FL_OBJ(e.props) ? e.props.guard : undefined)].filter(Boolean).join(' ');
/* F2 on a flow, the activity's and the overview's: its drawn text, «stereotypes» first (not parts), read by parseFlow; a set
   for each part that changed (undefined clears one). flowOf(model, view, id): the flow F2 is on, the view's own (a
   view.edges object) or the model's, as the view draws it (audit 19). A flow whose name and guard do not read back (printFlow null) is
   { error }: they are edited in the properties panel, so one Enter never splits its name (audit 16) */
function flowRename(e, text) {
  const p = FL_OBJ(e.props) ? e.props : {}, now = x => (x != null && String(x).trim() !== '' ? String(x).trim() : undefined);
  if (printFlow(now(e.label), now(p.guard)) == null) return { error: `${e.id}'s name does not read back: edit its name and guard in the properties panel` };
  const pre = flowStereo(e).join(' '), t = String(text ?? '').trimStart(), r = parseFlow(pre && t.startsWith(pre) ? t.slice(pre.length) : t); if (r.error) return r;
  return [['label', now(e.label), r.name], ['props.guard', now(p.guard), r.guard]].filter(([, a, b]) => a !== b).map(([path, , value]) => ({ op: 'set', id: e.id, path, value }));
}

const flowOf = (model, view, id) => [...FL_ARR(view && view.edges), ...FL_ARR(model && model.edges)].find(x => FL_OBJ(x) && x.id === id);

export { flBuild, flowOf, flowWrap, viewFlows, FLOW_LINES, FLOW_CONTROL, FLOW_RULES, flowProblems, flowText, printFlow, parseFlow, flowStereo, flowLabel, flowRename };
