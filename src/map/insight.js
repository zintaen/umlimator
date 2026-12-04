import { copyOf, isGone, nameTable, unreadable, jsonText, labelOr, usedIds } from '../core/model.js';
import { diagramOf } from '../core/registry.js';
import { edgeRefIds } from './api.js';
import { mapContext } from './context.js';
import { KIND, kindOf } from './kinds.js';
import { WIRE_KINDS, andList, arrOf, liveIn, runSteps } from './validate.js';

/* ---------- paths(), reach(), describe() and otlpSpans(): a view's lines walked and put in words, with no DOM (#62, #64, #65) ----------
   A line runs from → to as the model gives it. Each result is a list of Refs a host can hand to highlight(); a line's Ref
   names one model edge (a drawn line that stands for several takes the strongest mark among them). */
// a version-2 view's type, when it is not drawn as a map: a view with no diagram, or "map", is walked as a map, its own
// lines with their labels, steps and latency (it was walked as drawn, by model line, which lost a view's own lines' fields)
const viewType = (model, viewId) => { const v = model && model.schemaVersion === 2 && arrOf(model.views).find(x => x && x.id === viewId);
  return v && v.diagram != null && v.diagram !== 'map' ? diagramOf(v) : null; };
// on the diff page's model, the model after's: a card, box or line diff() drew back removed is not walked or counted (audit 57);
// gone: a map sequence view's lines with the removed ones in their places, which describe() says as removed steps (audit 55)
function lineGraph(model, viewId) {
  const ctx = mapContext(model), v = ctx.V[viewId];
  if (!v) throw new Error(`umlimator: no view ${jsonText(viewId)}`);
  const live = liveIn(ctx, v), ids = (v.nodeIds || []).filter(i => ctx.N[i] && live.card(i));
  const M = new Map(arrOf(ctx.D.edges).filter(e => e && typeof e === 'object' && e._id != null).map(e => [e._id, e]));
  arrOf(v.edges).forEach(e => { if (e && typeof e === 'object' && e._id != null) M.set(e._id, e); });
  if (!viewType(model, viewId)) {
    const cardSet = new Set(ids), cBy = Object.create(null), boxes = new Set();
    arrOf(v.containers).forEach(c => { if (c && typeof c.id === 'string' && c.id && !Object.hasOwn(cBy, c.id) && !cardSet.has(c.id) && live.box(c)) cBy[c.id] = c; });
    arrOf(v.containers).forEach(c => { if (!c || typeof c.id !== 'string' || cBy[c.id] !== c) return;
      if (arrOf(c.nodeIds).some(id => cardSet.has(id))) for (let p = c.id, seen = new Set(); p != null && Object.hasOwn(cBy, p) && !seen.has(p); p = cBy[p].parent) { seen.add(p); boxes.add(p); } });
    const stops = [...ids, ...boxes], stop = id => cardSet.has(id) || boxes.has(id);
    const all = ctx.viewEdges(v).filter(e => e.from !== e.to);
    return { ctx, v, ids, boxes, stops, edges: all.filter(e => stop(e.from) && stop(e.to) && live.line(e)), gone: all };
  }
  // a typed view: its lines as drawn (a port's or container box's endpoints included)
  const g = ctx.buildGeo(viewId), out = new Set(g.nodes.filter(n => isGone(n) || !live.card(n.id)).map(n => n.id)), cardOk = id => !out.has(id) && live.card(id);
  const drawnIds = [...new Set(g.nodes.map(n => n.id).filter(cardOk))], cardSet = new Set(drawnIds);
  const boxes = new Set((g.families || []).filter(f => f && typeof f.id === 'string' && f.id && !f.id.includes('->') && !isGone(f) && live.card(f.id) && !cardSet.has(f.id)).map(f => f.id));
  const stops = [...drawnIds, ...boxes], stop = id => cardSet.has(id) || boxes.has(id);
  return { ctx, v, ids: drawnIds, boxes, stops, edges: g.edges.flatMap(d => d.from === d.to || isGone(d) || !stop(d.from) || !stop(d.to) ? [] : edgeRefIds(d).map(_id => ({ ...M.get(_id), _id, from: d.from, to: d.to })).filter(e => !isGone(e))) };
}
// the model after a diff model stands for, as a type's own describe() reads it: what diff() drew back removed left out (a card,
// a member, a line or one to what went, a view's card taken out, its own lines, boxes and fragments), every other mark kept
// (audit 58: an ER, flowchart, DFD, C4 or information flow view counted and listed them). A model with nothing removed: as it is
function afterOf(model) {
  const obj = x => x !== null && typeof x === 'object' && !Array.isArray(x), gone = new Set(), lost = new Set(); let any = false;
  // a host's member that holds its owner (audit 28) is read once, and members nested 4,000 deep (audit 35) with no recursion
  const seen = new Set(), walk = top => { for (const st = [top]; st.length;) { const x = st.pop(); if (!obj(x) || seen.has(x)) continue; seen.add(x);
    if (isGone(x)) { any = true; if (typeof x.id === 'string') gone.add(x.id); } st.push(...arrOf(x.members)); } };
  arrOf(model.nodes).forEach(walk); arrOf(model.edges).forEach(e => { if (isGone(e)) { any = true; if (obj(e) && e.id != null) lost.add(String(e.id)); } });
  arrOf(model.views).forEach(v => { if (!obj(v)) return; arrOf(v.nodes).forEach(walk);
    if (obj(v.nodeOverrides) && Object.values(v.nodeOverrides).some(isGone)) any = true;
    if ([v.edges, v.containers, v.fragments].some(l => arrOf(l).some(isGone)) || v.diffMarks != null) any = true; });
  if (!any) return model;
  // one copy per element: a member that holds its owner keeps that loop in the copy, as the model has it
  const copy = new Map(), keep = root => { if (!obj(root) || !Array.isArray(root.members)) return root; if (copy.has(root)) return copy.get(root);
    const todo = [], mk = x => { const y = { ...x }; copy.set(x, y); todo.push(x); return y; }, out = mk(root);
    while (todo.length) { const x = todo.pop(); copy.get(x).members = x.members.filter(m => !isGone(m)).map(m => !obj(m) || !Array.isArray(m.members) ? m : copy.has(m) ? copy.get(m) : mk(m)); }
    return out; };
  const live = l => (Array.isArray(l) ? l.filter(x => !isGone(x)).map(keep) : l), endsOk = e => !obj(e) || (!gone.has(e.from) && !gone.has(e.to));
  const edges = Array.isArray(model.edges) ? model.edges.filter(e => !isGone(e) && endsOk(e)) : model.edges;
  arrOf(edges).forEach(e => { if (obj(e) && e.id != null) lost.delete(String(e.id)); });
  arrOf(model.edges).forEach(e => { if (obj(e) && e.id != null && !arrOf(edges).includes(e)) lost.add(String(e.id)); });
  const model1 = new Set(arrOf(edges).filter(e => obj(e) && e.id != null).map(e => String(e.id)));
  const views = Array.isArray(model.views) ? model.views.map(v => { if (!obj(v)) return v;
    const ov = obj(v.nodeOverrides) ? v.nodeOverrides : {}, out = new Set([...gone, ...Object.keys(ov).filter(k => Object.hasOwn(ov, k) && isGone(ov[k]))]);
    const w = { ...v }; delete w.diffMarks;
    if (Array.isArray(v.nodeIds)) w.nodeIds = v.nodeIds.filter(id => !out.has(id));
    if (Array.isArray(v.nodes)) w.nodes = live(v.nodes);
    if (obj(v.nodeOverrides)) w.nodeOverrides = Object.fromEntries(Object.entries(v.nodeOverrides).filter(([k]) => !out.has(k)));
    // a model line it still lists to a card taken out of it: listed, as the model after lists it (diff() marked it removed there,
    // and named it in view.diffMarks.listed); one it stopped listing, drawn back removed alike, is not (audit 59: apply()'s hide)
    const dm = obj(v.diffMarks) ? v.diffMarks : {}, still = new Set(arrOf(dm.listed).filter(x => typeof x === 'string'));
    const back = x => obj(x) && isGone(x) && x.id != null && still.has(String(x.id)) && model1.has(String(x.id)) && (out.has(x.from) || out.has(x.to)) ? String(x.id) : x;
    if (Array.isArray(v.edges)) w.edges = v.edges.map(back).filter(x => typeof x === 'string' ? !lost.has(x) : !isGone(x) && endsOk(x) && !(obj(x) && (out.has(x.from) || out.has(x.to))));
    if (Array.isArray(v.containers)) w.containers = v.containers.filter(c => !isGone(c)).map(c => obj(c) && Array.isArray(c.nodeIds) ? { ...c, nodeIds: c.nodeIds.filter(id => !out.has(id)) } : c);
    if (Array.isArray(v.fragments)) w.fragments = live(v.fragments);
    if (v.subject != null && out.has(v.subject)) delete w.subject;
    return w; }) : model.views;
  return { ...model, nodes: Array.isArray(model.nodes) ? model.nodes.filter(n => !isGone(n)).map(keep) : model.nodes, edges, views };
}
// breadth-first walk along pre-indexed adjacency lists (back: against lines); tracks distance and seed index
const bfsWalk = (edges, back, seeds, depth = Infinity) => {
  const adj = new Map();
  for (const e of edges) {
    const a = back ? e.to : e.from, b = back ? e.from : e.to;
    let list = adj.get(a);
    if (!list) adj.set(a, list = []);
    list.push(b);
  }
  const dist = new Map(), src = new Map(), q = [];
  seeds.forEach((id, si) => { if (!dist.has(id)) { dist.set(id, 0); src.set(id, si); q.push(id); } });
  for (let qi = 0; qi < q.length; qi++) {
    const u = q[qi], d = dist.get(u);
    if (d >= depth) continue;
    const su = src.get(u), next = adj.get(u);
    if (!next) continue;
    for (let i = 0; i < next.length; i++) {
      const b = next[i];
      if (!dist.has(b)) { dist.set(b, d + 1); src.set(b, su); q.push(b); }
    }
  }
  return { dist, src };
};
const reachRefs = (stops, boxes, edges, viewId, back, seeds, depth = Infinity, dedup = false) => {
  const { dist, src } = bfsWalk(edges, back, seeds, depth);
  const by = (a, b) => a[1] - b[1] || a[2] - b[2];
  const nodes = [], seenNode = dedup ? new Set() : null;
  for (const id of stops) {
    const d = dist.get(id);
    if (d === undefined || (seenNode && (seenNode.has(id) || !seenNode.add(id)))) continue;
    nodes.push([{ type: boxes.has(id) ? 'container' : 'node', id, view: viewId, distance: d }, d, src.get(id)]);
  }
  nodes.sort(by);
  const outEdges = [], edgeAt = dedup ? new Map() : null;
  for (const e of edges) {
    const [a, b] = back ? [e.to, e.from] : [e.from, e.to], da = dist.get(a);
    if (da === undefined || !dist.has(b) || !(da < depth)) continue;
    const d = da + 1, s = src.get(a), item = [{ type: 'edge', ids: [e._id], view: viewId, distance: d }, d, s];
    if (!edgeAt) outEdges.push(item);
    else {
      const prev = edgeAt.get(e._id);
      if (!prev || d < prev[1] || (d === prev[1] && s < prev[2])) edgeAt.set(e._id, item);
    }
  }
  const eList = edgeAt ? [...edgeAt.values()] : outEdges;
  eList.sort(by);
  return [...nodes.map(x => x[0]), ...eList.map(x => x[0])];
};

/** Every card and line on a path from one card to another, following lines forward: the cards both reachable from `from`
 *  and leading to `to`, and the lines between them. [] when no path joins them. */
export function paths(model, viewId, from, to) {
  model = unreadable(model).model; // read as mapContext reads it: a host's getter that throws is no value (audit 25)
  const T = viewType(model, viewId); if (T && T.paths) return T.paths(model, viewId, from, to); // a type's own walk (a sequence's, in time)
  const { stops, boxes, edges } = lineGraph(model, viewId), stopSet = new Set(stops);
  if (!stopSet.has(from) || !stopSet.has(to)) return [];
  const F = bfsWalk(edges, false, [from]).dist, B = bfsWalk(edges, true, [to]).dist, on = id => F.has(id) && B.has(id);
  if (!F.has(to)) return [];
  return [...stops.filter(on).map(id => ({ type: boxes.has(id) ? 'container' : 'node', id, view: viewId })), ...edges.filter(e => on(e.from) && on(e.to)).map(e => ({ type: 'edge', ids: [e._id], view: viewId }))];
}

/** Everything a card's lines lead to (forward), or everything that leads to it (`backward`: for calls, who depends on it),
 *  each with its distance in lines; `depth` stops the walk that many lines out. The card itself is first, at 0. */
export function reach(model, viewId, from, options = {}) {
  model = unreadable(model).model; // as paths() (audit 25)
  const { stops, boxes, edges } = lineGraph(model, viewId), back = !!options.backward, depth = options.depth ?? Infinity;
  if (!stops.includes(from)) return [];
  return reachRefs(stops, boxes, edges, viewId, back, [from], depth);
}

// describe()'s sentences are one per line: a line break in a label, a title or any text but an id is a space there, as
// mmOne says a topic (audit 22). A text that is an id stays as it is, so every reference still names what it names
const LINE_BREAK = /\s*[\r\n\u2028\u2029]\s*/g;
function oneLine(model) {
  let text; try { text = JSON.stringify(model); } catch { return model; } // a model JSON cannot write (a cycle): as it is
  if (typeof text !== 'string' || !/\\[nr]|[\u2028\u2029]/.test(text)) return model;
  const ids = new Set(); JSON.parse(text, (k, x) => { if (k === 'id' && typeof x === 'string') ids.add(x); return x; });
  return JSON.parse(text, (k, x) => (typeof x === 'string' && !ids.has(x) ? x.replace(LINE_BREAK, ' ') : x));
}

/** A view in plain sentences: its cards and their kinds, its boxes, what each card's lines do (in run order on a sequence
 *  view), and the cards with no line. The same model gives the same words: a text alternative, docs, or an AI's context. */
export function describe(model, viewId) {
  model = oneLine(unreadable(model).model); // as paths(): its view read once a host's getter is no value (audit 25)
  const T = viewType(model, viewId); if (T && T.describe) return T.describe(afterOf(model), viewId); // a type's own words (1.9), read as mapContext reads them (audit 19)
  const { ctx, v, ids, edges, gone } = lineGraph(model, viewId), boxes = (v.containers || []).filter(c => c && c.id && !isGone(c));
  const name = id => ctx.N[id] ? ctx.nodeIn(id, viewId).label || id : (boxes.find(c => c.id === id) || {}).label || id;
  const list = xs => xs.length < 3 ? xs.join(' and ') : xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1];
  const count = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  // a line's kind as its colour says it: the one it names, else a hook's line guards and a board's is state (no guesses from words)
  const kind = e => WIRE_KINDS.includes(e.kind) ? e.kind : (ctx.N[e.from] || {}).kind === 'hook' ? 'guard' : [e.from, e.to].some(i => (ctx.N[i] || {}).kind === 'board') ? 'state' : 'calls';
  const VERB = { calls: 'calls', feeds: 'feeds', triggers: 'triggers', state: 'reads or writes', guard: 'guards' };
  const what = (e, n = 1) => { const t = [e.label && `"${e.label}"`, e.sublabel, v.render !== 'sequence' && e.step != null && `step ${e.step}`, n > 1 && `${n} lines`].filter(Boolean); return t.length ? ` (${t.join(', ')})` : ''; };
  // each card at the far end named once, with how many lines say the same (audit 28: "A calls B and B", as diff() said in audit 27)
  const far = es => { const by = new Map(); es.forEach(e => { const k = e.to + '\0' + what(e), g = by.get(k); if (g) g.n++; else by.set(k, { e, n: 1 }); }); return [...by.values()].map(g => name(g.e.to) + what(g.e, g.n)); };
  const out = [`${labelOr(v.title, v.id)}: ${count(ids.length, 'card')} and ${count(edges.length, 'line')}.`];
  if (ids.length) out.push(`Cards: ${ids.map(id => `${name(id)} (${KIND[kindOf(ctx.nodeIn(id, viewId).kind, true)][1]})`).join(', ')}.`);
  boxes.forEach(c => { const ins = (c.nodeIds || []).filter(i => ids.includes(i)); if (ins.length) out.push(`${name(c.id)} holds ${list(ins.map(name))}.`); });
  if (v.render === 'sequence') { const steps = gone || edges, k = runSteps(steps); steps.forEach((e, i) => out.push(`${k[i] == null ? 'Removed step' : 'Step ' + k[i]}: ${name(e.from)} ${VERB[kind(e)]} ${name(e.to)}${what(e)}.`)); } // audit 55
  else [...ids, ...boxes.map(c => c.id)].forEach(id => { const outs = edges.filter(e => e.from === id); if (!outs.length) return;
    out.push(`${name(id)} ${[...new Set(outs.map(kind))].map(k => `${VERB[k]} ${list(far(outs.filter(e => kind(e) === k)))}`).join('; ')}.`); });
  const alone = ids.filter(id => !edges.some(e => e.from === id || e.to === id));
  if (alone.length) out.push(`Not connected here: ${list(alone.map(name))}.`);
  return out.join('\n');
}

/** The spans of an OpenTelemetry trace exported as OTLP JSON, as replay() takes them: { id, parent, service, name, start,
 *  end }, times in milliseconds. */
export function otlpSpans(data) {
  const objs = x => Array.isArray(x) ? x.filter(y => y && typeof y === 'object') : []; // a malformed export: what is no list or object is skipped
  data = unreadable(data).model; // no value String() or Number() throws on (audit 20)
  const prim = x => x == null || typeof x === 'object' ? null : x; // text or a number; anything else no service
  const out = [], attr = (list, k) => { const v = (objs(list).find(a => a.key === k) || {}).value; return v && typeof v === 'object' ? prim(v.stringValue) ?? prim(v.intValue) : null; };
  objs(data && data.resourceSpans).forEach(rs => { const service = attr(rs.resource && rs.resource.attributes, 'service.name');
    objs(rs.scopeSpans || rs.instrumentationLibrarySpans).forEach(ss => objs(ss.spans).forEach(s => out.push({ id: s.spanId, parent: s.parentSpanId || null,
      service, name: typeof s.name === 'string' ? s.name : null, start: Number(s.startTimeUnixNano) / 1e6, end: Number(s.endTimeUnixNano) / 1e6 }))); });
  return out;
}
// a service's card (#65, #96): the card `match` names, else the card with that id, else the one with that label (any case)
// match is a table by name (a service may be named toString), read for text or a number; a service is text or a number
// too, anything else no service (audit 21)
const cardMatcher = (cards, match) => { const m = nameTable(match), ids = new Set(cards.map(n => String(n.id))), low = x => String(x ?? '').trim().toLowerCase();
  return s => typeof s !== 'string' && typeof s !== 'number' ? null : m.has(String(s)) ? (ids.has(m.get(String(s))) ? m.get(String(s)) : null)
    : ids.has(String(s)) ? String(s) : (n => n ? String(n.id) : null)(cards.find(n => low(n.label) === low(s))); };
// a duration in words, as replay() labels a line and a trace's view says a step's: "37 ms", "1.2 s"
const msText = x => x >= 1000 ? `${+(x / 1000).toFixed(x >= 1e4 ? 0 : 1)} s` : `${x >= 10 ? Math.round(x) : +x.toFixed(1)} ms`;

// the steps critical() takes on a view whose lines loop before it settles for an approximate path (about a second at most)
const CRITICAL_STEPS = 2e6;
/** The path along a view's lines with the highest total of `by` (#95): `latency` (ms, the default) or `cost`, summed over
 *  its lines (a line without one counts 0). It starts at `from` and ends at `to`, either left out for any card, and never
 *  comes back to a card. { refs, total }: its cards in order, then its lines, as Refs for highlight(); no refs and 0 when
 *  no line leads from `from` (to `to`). Where the lines loop and the ways between cards are too many to try in about a
 *  second, `approximate: true` marks the best path found. */
export function critical(model, viewId, options = {}) {
  model = unreadable(model).model; // as paths() (audit 25)
  const { stops, boxes, edges } = lineGraph(model, viewId), by = options.by === 'cost' ? 'cost' : 'latency', { from, to } = options, none = { refs: [], total: 0 };
  if ((from != null && !stops.includes(from)) || (to != null && !stops.includes(to))) return none;
  const w = e => typeof e[by] === 'number' && e[by] > 0 ? e[by] : 0, outs = new Map(), at = new Set(stops);
  edges.forEach(e => { if (!outs.has(e.from)) outs.set(e.from, []); outs.get(e.from).push(e); });
  // a path ends at `to` and never goes on from it, and never comes back to the card it starts at: no path starts at `to`
  const starts = (from != null ? [from] : stops).filter(id => id !== to), next = u => u === to ? [] : outs.get(u) || [];
  // audit bh1: every path, depth first, was exponential on a ladder of cards (80 cards ran for days, the page's button froze
  // its tab). Where the lines from the start never loop back, a longest-path pass in topological order finds the same path
  // in linear time: the first one depth first meets with the highest total, ending as soon as going on adds nothing
  const longest = keep => { const seen = new Set(starts), into = new Map(), order = [];
    for (const q = [...starts]; q.length;) { const u = q.pop(); next(u).filter(keep).forEach(e => { into.set(e.to, (into.get(e.to) || 0) + 1); if (!seen.has(e.to)) { seen.add(e.to); q.push(e.to); } }); }
    for (const q = [...seen].filter(u => !into.get(u)); q.length;) { const u = q.pop(); order.push(u); next(u).filter(keep).forEach(e => { into.set(e.to, into.get(e.to) - 1); if (!into.get(e.to)) q.push(e.to); }); }
    if (order.length < seen.size) return null; // a loop: no topological order
    const f = new Map(), via = e => w(e) + f.get(e.to); // f: the most a path can still add from a card it reached
    order.reverse().forEach(u => { let v = u === to || (to == null && at.has(u)) ? 0 : -Infinity; next(u).filter(keep).forEach(e => { if (via(e) > v) v = via(e); }); f.set(u, v); });
    let s = null, top = -Infinity; starts.forEach(id => { next(id).filter(keep).forEach(e => { if (via(e) > top) { top = via(e); s = id; } }); });
    if (s == null) return { best: null };
    const lines = []; let total = 0;
    for (let u = s, need = top; ;) { const e = next(u).filter(keep).find(x => via(x) === need); lines.push(e); total += w(e); u = e.to; need = f.get(u);
      if (u === to || (to == null && at.has(u) && need === 0)) break; }
    return { best: { total, lines } }; };
  let best = null, cut = false, dag = longest(() => true);
  if (dag) best = dag.best;
  else { // lines that loop: every path, depth first, on a stack of frames, not by recursion (a chain of thousands of cards
    // overflowed the call stack, audit 36), up to a budget of steps; past it, the better of the best path met so far and
    // the longest one with the lines that loop back left out, marked approximate
    const path = [], on = new Set(); let steps = 0;
    const walk = start => { const st = [{ u: start, sum: 0, i: 0 }]; on.add(start);
      while (st.length) { const f = st[st.length - 1], out = next(f.u);
        if (f.i >= out.length) { on.delete(f.u); st.pop(); if (st.length) path.pop(); continue; } // back to the card before, off the line that led here
        if (++steps > CRITICAL_STEPS) { cut = true; return; }
        const e = out[f.i++]; if (on.has(e.to)) continue;
        const s = f.sum + w(e); path.push(e);
        if ((to == null ? at.has(e.to) : e.to === to) && (!best || s > best.total)) best = { total: s, lines: [...path] };
        if (e.to !== to) { on.add(e.to); st.push({ u: e.to, sum: s, i: 0 }); } else path.pop(); } };
    for (const id of starts) { walk(id); if (cut) break; }
    if (cut) { // the lines that loop back, as a depth-first walk from the starts in order meets them
      const back = new Set(), state = new Map();
      starts.forEach(r => { if (state.has(r)) return; state.set(r, 1);
        for (const st = [{ u: r, i: 0 }]; st.length;) { const f = st[st.length - 1], out = next(f.u);
          if (f.i >= out.length) { state.set(f.u, 2); st.pop(); continue; }
          const e = out[f.i++], k = state.get(e.to);
          if (k === 1) back.add(e); else if (!k) { state.set(e.to, 1); st.push({ u: e.to, i: 0 }); } } });
      const alt = (longest(e => !back.has(e)) || {}).best;
      if (alt && (!best || alt.total > best.total)) best = alt; }
  }
  if (!best) return cut ? { ...none, approximate: true } : none;
  const cards = [best.lines[0].from, ...best.lines.map(e => e.to)].filter(id => at.has(id));
  return { refs: [...cards.map(id => ({ type: boxes.has(id) ? 'container' : 'node', id, view: viewId })), ...best.lines.map(e => ({ type: 'edge', ids: [e._id], view: viewId }))],
    total: +best.total.toPrecision(12), ...(cut ? { approximate: true } : {}) };
}

/** What taking cards out would cost (#95), with the model left as it is: `unreachable`, what loses its way to them in the
 *  view (backward, as reach() finds it: for calls, what depends on them), each with its distance in lines from the nearest,
 *  the cards themselves at 0. No rule breaks: rules only forbid lines and cycles, which taking cards out never adds. */
export function whatIf(model, viewId, options = {}) {
  const cleanOpt = unreadable(options).model;
  const rem = cleanOpt && typeof cleanOpt === 'object' && !Array.isArray(cleanOpt) ? cleanOpt.remove : undefined;
  const gone = new Set((Array.isArray(rem) ? rem : rem != null ? [rem] : []).map(String));
  if (!gone.size) return { unreachable: [] };
  model = unreadable(model).model; // as paths() (audit 25)
  const { stops, boxes, edges } = lineGraph(model, viewId), stopSet = new Set(stops);
  const seeds = [...gone].filter(id => stopSet.has(id));
  return { unreachable: seeds.length ? reachRefs(stops, boxes, edges, viewId, true, seeds, Infinity, true) : [] };
}

/** A trace kept as a numbered view (#96): `model` with a sequence view (`render: "sequence"`) made from `spans` (as
 *  otlpSpans() reads them). Each call from one card to another (a span and its parent's) is a step, in time order, its
 *  line labelled with the span's name and its duration under it. A span's service is a card as replay() matches it:
 *  through `match`, else by id, else by label (any case); a span with no card, or whose caller has none, is no step, and
 *  the view's caption names the services with no card. The view (`view`, default "trace"; `title`) takes the place of one
 *  with its id, else comes last, under the view that shows the most of its cards. The model passed in is not changed. */
export function sequenceFromTrace(model, spans, options = {}) {
  // read as mapContext reads a model (audit 20); the match table by name, where a service may be named toString (audit 21)
  let match; try { match = options && options.match; } catch {}
  const sp = unreadable(spans);
  spans = sp.thrown.has('') || sp.mute.has('') || sp.model == null ? [] : Array.isArray(sp.model) ? sp.model : [sp.model];
  [model, options] = [model, options && typeof options === 'object' && !Array.isArray(options) ? options : {}].map(x => unreadable(x).model);
  if (!options || typeof options !== 'object') options = {};
  const out = copyOf(model || {}), id = String(options.view ?? 'trace'), views = arrOf(out.views);
  const cards = [...arrOf(out.nodes), ...views.flatMap(v => arrOf(v && v.nodes))].filter(n => n && n.id != null);
  const list = [].concat(spans || []).filter(s => s && Number.isFinite(+s.start) && Number.isFinite(+s.end));
  const span = new Map(list.map(s => [String(s.id), s])), cardOf = cardMatcher(cards, match), hops = [], lost = new Set();
  list.forEach(s => { const to = cardOf(s.service); if (!to) { if (typeof s.service === 'string' || typeof s.service === 'number') lost.add(String(s.service)); return; }
    const p = s.parent != null ? span.get(String(s.parent)) : null, from = p && cardOf(p.service);
    if (from && from !== to) hops.push([from, to, s]); }); // a root span, a caller with no card, or work inside one card: no step
  hops.sort((a, b) => +a[2].start - +b[2].start); // stable: calls that start together keep the trace's order
  const nodeIds = [...new Set(hops.flatMap(([a, b]) => [a, b]))], n = hops.length, took = s => msText(+s.end - +s.start);
  // each line "<view>-<n>", unless the model holds that id (a line, a card, a view): then "<view>-<n>-2" and on, the first free;
  // the lines of the view it replaces go with it (audit 41: a model with a line "trace-1" came back failing validate())
  const used = usedIds({ ...out, views: views.filter(v => !(v && String(v.id) === id)) }), free = b => { let k = b; for (let j = 2; used.has(k); j++) k = `${b}-${j}`; used.add(k); return k; };
  const edges = hops.map(([from, to, s], i) => ({ id: free(`${id}-${i + 1}`), from, to, ...(s.name ? { label: String(s.name), sublabel: took(s) } : { label: took(s) }) }));
  // never under itself: the view it replaces and every view below that one are no home (a parent cycle), walked with a list
  const kids = new Map(), below = new Set([id]), todo = [id];
  views.forEach(v => { if (v && v.parent != null) { const p = String(v.parent); if (!kids.has(p)) kids.set(p, []); kids.get(p).push(String(v.id)); } });
  while (todo.length) (kids.get(todo.pop()) || []).forEach(c => { if (!below.has(c)) { below.add(c); todo.push(c); } });
  const home = views.reduce((a, v) => { const k = v && !below.has(String(v.id)) ? nodeIds.filter(x => arrOf(v.nodeIds).includes(x)).length : 0; return k > a[1] ? [v.id, k] : a; }, [null, 0])[0];
  const view = { id, ...(home != null ? { parent: home } : {}), title: options.title || id,
    caption: `From a trace: ${n} call${n === 1 ? '' : 's'} between cards, in time order, each with its duration.${lost.size ? ` No card for ${andList([...lost])}.` : ''}`,
    render: 'sequence', lanes: false, nodeIds, edges };
  const at = views.findIndex(v => v && v.id === id);
  out.views = at < 0 ? [...views, view] : views.map((v, k) => k === at ? view : v);
  return out;
}

export { cardMatcher, msText };
