import { canon, isGone, jsonText, labelOr, unreadable } from '../core/model.js';
import { diagramOf } from '../core/registry.js';
import { held } from '../core/warn.js';
import { mainFlow } from '../layout/layered.js';
import { mapContext } from './context.js';
import { diff } from './diff.js';
import { arrOf } from './validate.js';

/* ---------- storyFromFlow(): a story generated from a view's main flow (layout-flow note, section 10) ----------
   A main flow is a story already: one step per main card, in order. Each step selects its card, lights it and the main
   line into it, rides that line (a tour of the two cards, which the view draws a line between) and says what the line
   does: "2. Charges: Cart charges Payments; reads Orders". A dependency line is no step: the card it joins is named in
   the caption of the step that reads or writes it. A branch (a chain of flow lines off the main flow) is a chapter,
   offered at the step where it leaves. A sequence view tells its messages in order; a BPMN view its main path, from the start
   event whose path is longest (a collaboration's main process, an expanded sub-process's box a step; each gateway's or activity's default flow where it names one), a
   flowchart from its start terminal to an end one (its type's storyOn), a communication view its numbered messages in time order. The lines are read as the view draws them (its
   geometry), so every tour rides a drawn line. audience: who it is told to, kept on the story (and its chapters); for
   "business" the captions leave out the stores a step reads or writes. Pure: nothing is saved, the model is not changed. */
const STORY_ROLES = ['main', 'branch', 'dep'];
const STORY_START = /StartEvent$/, STORY_SEQ_FLOW = /SequenceFlow$/;
// storyPlain words from a field's Markdown: its first sentence, with no marks
const storyPlain = s => { const t = String(s).replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[`*_]/g, '').replace(/\s+/g, ' ').trim();
  const m = /^(.+?[.!?])(\s|$)/.exec(t); return (m ? m[1] : t).replace(/[.!?]+$/, ''); };
const storyA = w => (/^(?!u[sm]|uni)[aeiou]/i.test(w) ? 'an ' : 'a ') + w; // "an er view", "a uml.class view" (audit 67)
const storyUpper = s => s ? s[0].toUpperCase() + s.slice(1) : s;
const storyPut = (m, k, x) => { const l = m.get(k); if (l) l.push(x); else m.set(k, [x]); }; // an index of lists by key

/* the view as a story reads it: its lines as drawn, which of them are dependencies and which close a loop, its cards'
   names and what a line says (storyFromFlow and storyFromDiff) */
function storyView(model, viewId) {
  const ctx = mapContext(model), v = ctx.V[viewId];
  if (!v) throw new Error(`umlimator: no view ${jsonText(viewId)}`);
  const T = model && model.schemaVersion === 2 && v.diagram != null && v.diagram !== 'map' ? diagramOf(v) : null;
  const g = ctx.buildGeo(viewId), mine = new Set(arrOf(v.nodeIds)), byId = g.byId || {};
  const modelLine = new Map(arrOf(ctx.D.edges).filter(e => e && e._id != null).map(e => [e._id, e]));
  arrOf(v.edges).forEach(e => { if (e && typeof e === 'object' && e._id != null && !modelLine.has(e._id)) modelLine.set(e._id, e); });
  // a drawn box (map container, expanded sub-process, C4 boundary, deployment node, package, region) is a card a line runs to, a main flow's step too (audit 68, audit 87, audit 88)
  const box = new Map(arrOf(g.families).filter(f => f && f.id != null && !Object.hasOwn(byId, f.id) && !String(f.id).includes('->')).map(f => [f.id, f])), at = id => Object.hasOwn(byId, id) ? byId[id] : box.get(id);
  // a card's name: its label, else in a typed view the kind its picture says ("the initial node", "the merge"), else its id (audit 68)
  const labelIn = id => { const n = at(id); if (!T && box.has(id)) return n && n.label; const c = ctx.nodeIn(id, viewId); return c && c.label != null ? c.label : n && n.label; };
  const kindOf = id => { const n = at(id); return T && labelOr(labelIn(id), null) == null && n && typeof n.aria === 'string' ? n.aria.split(',')[0].trim() : ''; };
  const name = id => { const k = kindOf(id); return k ? 'the ' + k[0].toLowerCase() + k.slice(1) : String(labelOr(labelIn(id), id)).replace(/\s+/g, ' ').trim(); };
  // the view's lines as drawn: a map's each model line a drawn line stands for, a typed view's each line between the cards it is drawn between
  const typed = !!(T && T.layout && (T.layout.run || typeof T.layout === 'function'));
  const lines = [], gone = []; // gone: the lines drawn as removed (a diff's), which tell no flow
  g.edges.forEach(d => {
    (d.all && !T ? d.all.map(x => ({ ...x, from: x.from, to: x.to })) : [...new Set([d._id, ...arrOf(d.ids)].filter(x => x != null))].map(id => ({ ...(modelLine.get(id) || d), _id: id, from: d.from, to: d.to, ...(typed ? { change: d.change } : {}) })))
      .forEach(x => { if (x.from != null && x.to != null && at(x.from) && at(x.to)) ((d.all && !typed ? isGone(x) : isGone(d) || isGone(x)) ? gone : lines).push({ ...x, drawn: d }); }); });
  const near = new Set(g.edges.flatMap(d => [d.from + '\u0000' + d.to, d.to + '\u0000' + d.from]));
  const joined = (a, b) => near.has(a + '\u0000' + b);
  // a dependency line, which is no step: its flow field says, else in BPMN any line but a sequence flow (a data association),
  // else a typed view's type as the layout reads it (its flowRole: a DFD flow to or from a store, a comment link), else a
  // map line's kind as drawn (state, guard)
  const bpmn = !!T && /^bpmn/.test(String(v.diagram)), TF = T ? ctx.storyFlow(viewId) : null;
  // read once a line: a typed view's rule asks its type, so a story asks it once, not once a card (audit 69)
  const depOnce = new WeakMap(), dep = e => { if (!depOnce.has(e)) depOnce.set(e, STORY_ROLES.includes(e.flow) ? e.flow === 'dep' : bpmn ? !STORY_SEQ_FLOW.test(String(e.type || '')) : TF ? TF.dep(e) : !T && ['state', 'guard'].includes(e.drawn.wk)); return depOnce.get(e); };
  const cards = [...new Set([...arrOf(v.nodeIds), ...Object.keys(byId)])].filter(id => Object.hasOwn(byId, id));
  // the lines that close a loop: marked loop, else found depth-first from the cards no line comes into (as the layout reads them),
  // each card's lines out read from an index, never a scan of every line (audit 69)
  const back = new Set(), st = new Map(), outK = new Map(), into = new Set(); lines.forEach((e, k) => { if (e.loop) back.add(k); storyPut(outK, e.from, k); if (e.from !== e.to && !e.loop && !dep(e)) into.add(e.to); });
  const dfs = u => { const fr = [[u, outK.get(u) || [], 0]]; st.set(u, 1);
    while (fr.length) { const f = fr[fr.length - 1]; if (f[2] === f[1].length) { fr.pop(); st.set(f[0], 2); continue; }
      const k = f[1][f[2]++], e = lines[k]; if (e.from === e.to || e.loop || dep(e)) continue; if (st.get(e.to) === 1) back.add(k); else if (!st.get(e.to)) { st.set(e.to, 1); fr.push([e.to, outK.get(e.to) || [], 0]); } } };
  const stops = [...cards, ...box.keys()];
  [...stops.filter(c => !into.has(c)), ...stops].forEach(c => { if (!st.get(c)) dfs(c); });
  const idOf = e => e.id != null ? String(e.id) : e._id;
  // a line's words: a map line's or a relationship's label is a verb ("charges"); a flow's, a path's or a data flow's names
  // what goes along it or when ("yes", "HTTPS", "priced order"), as does any line's of a type that says so (storyNouns: the
  // cloud family's, audit 69) and a label that starts with a capitalised short word
  const words = e => e.label != null && String(e.label).trim() ? String(e.label).replace(/\s+/g, ' ').trim() : null;
  const verbal = e => { const w = words(e); return !!w && !/^[A-Z0-9]{2,}\b/.test(w) && !(T && (T.storyNouns === true || /(Flow|Path|Transition|Message)$/.test(String(e.type || '')))); };
  const verb = w => /^[A-Z][a-z]/.test(w) ? w[0].toLowerCase() + w.slice(1) : w;
  const lineSays = e => { if (e.what != null && String(e.what).trim()) return storyPlain(e.what);
    const w = words(e); if (!w) return `${name(e.from)} leads to ${name(e.to)}`;
    return verbal(e) ? `${name(e.from)} ${verb(w)} ${name(e.to)}` : /DataFlow$/.test(String(e.type || '')) ? `${name(e.from)} sends ${w} to ${name(e.to)}` : `${name(e.from)} to ${name(e.to)} (${w})`; };
  return { ctx, v, T, TF, g, mine, byId, box, at, kindOf, modelLine, name, lines, gone, joined, bpmn, dep, cards, back, idOf, words, verbal, verb, lineSays };
}

/** A story generated from the main flow of a view (#flow-stories): one step per main card, each with select, highlight,
 *  tour and caption; branches as chapters offered at the step they leave from. options: id, title, chapters (false: none),
 *  audience. Throws when the view has no main flow. */
export function storyFromFlow(model, viewId, options = {}) {
  model = unreadable(model).model;
  const { ctx, v, T, TF, g, mine, byId, box, at, kindOf, modelLine, name, lines, joined, bpmn, dep, cards, back, idOf, words, verbal, verb, lineSays } = storyView(model, viewId);
  const id = typeof options.id === 'string' && options.id ? options.id : `flow-${viewId}`;
  const title = typeof options.title === 'string' && options.title.trim() ? options.title : `${String(labelOr(v.title, viewId))}: the main flow`;
  const audience = typeof options.audience === 'string' && options.audience.trim() ? options.audience.trim() : null, brief = !!audience && /^business$/i.test(audience);
  const caption = (n, head, body, deps) => { let s = `${n}. ${head}: ${body}`; if (deps.length) s += '; ' + deps.join(', '); return /[.!?]$/.test(s) ? s : s + '.'; };
  // a card's dependency lines, from an index read once (after the main flow is carried), never a scan of every line a card (audit 69)
  let depBy = null; const depLines = c => { if (!depBy) { depBy = new Map(); lines.forEach(e => { if (dep(e) && e.from !== e.to) { storyPut(depBy, e.from, e); storyPut(depBy, e.to, e); } }); } return depBy.get(c) || []; };
  const depsOf = c => brief ? [] : [...new Set(depLines(c).map(e => { const w = words(e), o = e.from === c ? e.to : e.from, x = name(o);
    // a note (a comment, a text annotation) is no store a step reads: its words, said as a note (audit 68)
    if (/^(uml\.Comment|bpmn\.TextAnnotation)$/.test(String((ctx.nodeIn(o, viewId) || {}).type || ''))) return `note: ${storyPlain(x)}`;
    if (verbal(e)) return e.from === c ? `${verb(w)} ${x}` : `${verb(w)} from ${x}`;
    return e.from === c ? `${w ? w + ' to' : 'uses'} ${x}` : `${w ? w + ' from' : 'takes from'} ${x}`; }))];
  // one step: card or drawn box c, reached by line e from stop p (none for the first)
  const hasStop = x => mine.has(x) || !!at(x);
  const stepOf = (n, c, e, p) => { const s = { view: viewId };
    if (hasStop(c)) s.select = c;
    s.highlight = [...(hasStop(c) ? [c] : []), ...(e && !e.carry ? [idOf(e)] : [])];
    if (e && p != null && hasStop(p) && hasStop(c) && joined(p, c)) s.tour = [p, c];
    const head = e && verbal(e) ? storyUpper(words(e)) : kindOf(c) ? storyUpper(name(c)) : name(c);
    const mc = !box.has(c) || T ? ctx.nodeIn(c, viewId) : null;
    const body = e && e.carry ? `the flow carries on from ${name(p)}` : e ? lineSays(e) : at(c) && mc && mc.what ? storyPlain(mc.what)
      : `${name(c)} starts the ${on && arrOf(on.starts).length && !arrOf(on.starts).includes(c) ? 'main ' : ''}flow`;
    s.caption = caption(n, head, body, depsOf(c));
    if (!s.highlight.length) delete s.highlight;
    return s; };
  const out = { id, title, ...(audience ? { audience } : {}), steps: [], chapters: [] };
  let on = null; if (T && typeof T.storyOn === 'function') try { on = T.storyOn(model, v); } catch { on = null; }
  // a sequence view: its messages in the order the view lists them
  if (T && /sequence$/.test(String(v.diagram))) {
    // a message's place: the first of the view's edges that is it or names it, from a map read once (audit 69)
    const pos = new Map(); arrOf(v.edges).forEach((x, k) => { if (x) (typeof x === 'object' ? [x.id] : [x, undefined]).forEach(i => { if (!pos.has(i)) pos.set(i, k); }); });
    const msgs = lines.filter(e => e.from != null).sort((a, b) => order(a) - order(b));
    function order(e) { return pos.has(e.id) ? pos.get(e.id) : 1e9; }
    msgs.forEach((e, k) => { const s = { view: viewId, select: idOf(e), highlight: [idOf(e)] };
      if (e.from !== e.to && mine.has(e.from) && mine.has(e.to) && joined(e.from, e.to)) s.tour = [e.from, e.to];
      const head = e.label != null && String(e.label).trim() ? String(e.label).replace(/\s+/g, ' ').trim() : 'Message';
      s.caption = caption(k + 1, head, e.what != null && String(e.what).trim() ? storyPlain(e.what) : e.from === e.to ? `${name(e.from)} to itself` : `${name(e.from)} to ${name(e.to)}`, []);
      out.steps.push(s); });
    if (!out.steps.length) throw new Error(`umlimator: view ${jsonText(viewId)} has no messages to tell`);
    return out;
  }
  // a communication view: its messages, each a row its picture draws with its number (1, 1.1, 1.1.2), in the time order the
  // view lists them; a step selects the message, lights it and the cards it joins, and rides the connector that carries it
  if (T && /communication$/.test(String(v.diagram))) {
    const listed = arrOf(v.edges).map(x => x && typeof x === 'object' ? x.id : x), rows = Object.values(byId).filter(n => n && n.shape === 'message-row' && n.id != null);
    const first = new Map(); listed.forEach((x, k) => { if (!first.has(x)) first.set(x, k); });
    const at = n => first.has(n.id) ? first.get(n.id) : 1e9, says = { call: 'calls', async: 'signals', reply: 'replies to', create: 'creates', delete: 'deletes' };
    rows.sort((a, b) => at(a) - at(b)).forEach(r => { const e = modelLine.get(r.id) || {}, f = e.from, t = e.to, self = f === t;
      const s = { view: viewId, select: r.id, highlight: [r.id, ...[f, t].filter((x, i, a) => mine.has(x) && a.indexOf(x) === i)] };
      if (!self && mine.has(f) && mine.has(t) && joined(f, t)) s.tour = [f, t];
      const head = e.label != null && String(e.label).trim() ? String(e.label).replace(/\s+/g, ' ').trim() : 'Message';
      const body = e.what != null && String(e.what).trim() ? storyPlain(e.what) : f == null ? head : `${name(f)} ${says[r.sort] || 'calls'} ${self ? 'itself' : name(t)}`;
      s.caption = caption(r.num != null && String(r.num) ? String(r.num) : out.steps.length + 1, head, body, []);
      out.steps.push(s); });
    if (!out.steps.length) throw new Error(`umlimator: view ${jsonText(viewId)} has no messages to tell`);
    return out;
  }
  let main = null;
  if (T && TF) { // a typed view: the main flow its type reads (typedMain, which an arranged view's picture draws), each of
    // its lines the drawn line that stands for it; BPMN's is its type's main path (bzMain: the start event whose path is
    // longest, a collaboration's main process, not the first-listed pool's; audit 67). A type with no flowRole (a use case,
    // a class view) reads none
    const M = TF.main, ks = [], outs = new Map(); lines.forEach((e, k) => storyPut(outs, e.from, k)); // each card's lines out, read once (audit 69)
    if (M && M.cards.length) M.lineIds.forEach((lid, i) => { const a = M.cards[i], b = M.cards[i + 1], ab = (outs.get(a) || []).filter(k => lines[k].to === b);
      const k = ab.find(k => lid != null && idOf(lines[k]) === String(lid)), j = k !== undefined ? k : ab.find(k => !dep(lines[k]));
      ks.push(j !== undefined ? j : -1); });
    if (M && M.cards.length && ks.every(k => k >= 0)) main = { cards: M.cards, lines: ks };
  }
  if (!main && bpmn) { // no main path its type reads: the path from the start event, each node's default flow out (props.default) else its first, never coming back
    const node = id => ctx.N[id] || {}, start = [...(TF && TF.main ? TF.main.cards.slice(0, 1) : []), ...cards].find(c => STORY_START.test(String(node(c).type || ''))); // bzMain's start, not the first-listed pool's (audit 68)
    const dflt = id => { const p = node(id).props; return p && typeof p === 'object' && typeof p.default === 'string' ? p.default : null; };
    if (start != null) { const flows = new Map(); lines.forEach((e, k) => { if (!back.has(k) && !dep(e) && e.from !== e.to && STORY_SEQ_FLOW.test(String(e.type || ''))) storyPut(flows, e.from, [e, k]); });
      const seen = new Set([start]), ks = []; let at = start;
      for (;;) { const d = dflt(at), out = (flows.get(at) || []).filter(([e]) => !seen.has(e.to)), nx = (d != null && out.find(([e]) => idOf(e) === d)) || out[0]; if (!nx) break; ks.push(nx[1]); seen.add(nx[0].to); at = nx[0].to; }
      if (ks.length) main = { cards: [start, ...ks.map(k => lines[k].to)], lines: ks }; }
  } else if (!main && !T) { // mainFlow over the drawn lines, as the layout reads the view's lines (layered.js)
    main = mainFlow(lines, { back, dep, cards, run: v.render === 'sequence' });
  }
  // a type's own story reading (storyOn: a flowchart's): the main flow carried back to a start and on to an end along the
  // view's flow lines, across the links it names that no line draws (an on-page connector pair) (audit 68)
  // its links by the card they leave, each a list of cards: a [from, to] pair, or a group { from, to } (each card of from to
  // each of to but itself: a flowchart's connectors of one label), read as one list, never one line a pair (audit 69)
  const links = new Map(), drawnOut = new Map(), made = new Map(); if (on) arrOf(on.carry).forEach(l => {
    if (Array.isArray(l)) { if (at(l[0]) && at(l[1]) && l[0] !== l[1]) storyPut(links, l[0], [l[1]]); }
    else if (l && typeof l === 'object') { const to = arrOf(l.to).filter(x => at(x)); if (to.length) arrOf(l.from).forEach(a => { if (at(a)) storyPut(links, a, to); }); } });
  // the flow lines as drawn by the card they leave, closing no loop; a link a line once the story takes it (made)
  lines.forEach((e, k) => { if (!back.has(k) && !dep(e) && e.from !== e.to) storyPut(drawnOut, e.from, k); });
  const linkLine = (a, b) => { let m = made.get(a); if (!m) made.set(a, m = new Map()); if (!m.has(b)) { m.set(b, lines.length); lines.push({ from: a, to: b, carry: true }); } return m.get(b); };
  if (on && main && main.cards.length) main = carried(main, on);
  if (!main || !main.cards.length) throw new Error(`umlimator: view ${jsonText(viewId)} has no main flow: ${T && !TF && !bpmn ? `${storyA(String(v.diagram))} view reads none` : 'no flow line joins two of its cards'}`);
  const onMain = new Set(main.cards), mainKs = new Set(main.lines);
  // the main flow with the shortest way from a start to its first card before it, and from its last card to an end after it,
  // each along flow lines (and links) that close no loop, never through a main card
  // breadth first over the index of lines and links, each link list read once a search (a card it reaches the first time is
  // reached, from any card of the list): linear in the lines and links (audit 69)
  function carried(M, o) {
    const mc = new Set(M.cards);
    const way = (from, goal) => { const prev = new Map([[from, null]]), q = [from], read = new Set(), ok = x => !prev.has(x) && (!mc.has(x) || goal(x));
      for (let h = 0; h < q.length; h++) { const c = q[h];
        if (c !== from && goal(c)) { const ks = []; for (let x = c; prev.get(x) != null;) { const p = prev.get(x), k = typeof p === 'number' ? p : linkLine(p.from, x); ks.unshift(k); x = lines[k].from; } return ks; }
        (drawnOut.get(c) || []).forEach(k => { const x = lines[k].to; if (ok(x)) { prev.set(x, k); q.push(x); } });
        (links.get(c) || []).forEach(l => { if (read.has(l)) return; read.add(l); l.forEach(x => { if (x !== c && ok(x)) { prev.set(x, { from: c }); q.push(x); } }); }); }
      return null; };
    const first = M.cards[0], last = M.cards[M.cards.length - 1], starts = arrOf(o.starts), ends = new Set(arrOf(o.ends));
    let head = null; if (!starts.includes(first)) for (const s of starts) { if (mc.has(s)) continue; const ks = way(s, c => c === first); if (ks) { head = [s, ks]; break; } }
    const tail = ends.has(last) ? null : way(last, c => ends.has(c) && !mc.has(c));
    const cs = [...(head ? [head[0], ...head[1].slice(0, -1).map(k => lines[k].to)] : []), ...M.cards, ...(tail ? tail.map(k => lines[k].to) : [])];
    return { cards: cs, lines: [...(head ? head[1] : []), ...M.lines, ...(tail || [])] };
  }
  main.cards.forEach((c, i) => { const e = i ? lines[main.lines[i - 1]] : null; out.steps.push(stepOf(i + 1, c, e, i ? main.cards[i - 1] : null)); });
  // branches: from each main card, each flow line off the main flow to a card off it, followed while it stays off it
  if (options.chapters !== false) {
    // a card's flow lines out, then its links, off the main flow (first: the first of them only); from the indexes (audit 69)
    const flowOut = (c, seen, first) => { const r = [];
      for (const k of drawnOut.get(c) || []) if (!mainKs.has(k) && !seen.has(lines[k].to)) { r.push(lines[k]); if (first) return r; }
      for (const l of links.get(c) || []) for (const x of l) if (x !== c && !seen.has(x)) { const k = linkLine(c, x); if (!mainKs.has(k)) { r.push(lines[k]); if (first) return r; } }
      return r; };
    const taken = new Set();
    main.cards.forEach((c, i) => flowOut(c, new Set()).forEach(e0 => { if (onMain.has(e0.to) || taken.has(e0.to)) return;
      const seen = new Set(main.cards), chain = []; let e = e0, p = c;
      while (e && !onMain.has(e.to) && !seen.has(e.to)) { chain.push([e, p]); seen.add(e.to); p = e.to; e = flowOut(p, seen, true)[0] || null; }
      if (!chain.length) return; chain.forEach(([x]) => taken.add(x.to));
      const n = out.chapters.length + 1;
      out.chapters.push({ id: `${id}-branch-${n}`, title: `Branch from ${name(c)} to ${name(chain[0][0].to)}`, ...(audience ? { audience } : {}), at: i,
        steps: chain.map(([x, q], j) => stepOf(`${i + 1}.${j + 1}`, x.to, x, q)) }); }));
  }
  return out;
}

/* ---------- storyFromDiff(): a story told from what a change does to a view (product item 4: a pull request's diff) ----------
   diff(before, after) marks each card and line added, changed or removed; the story gives a step per marked card and line
   the view draws, in the order of the view's main flow as it was and is (a card by its place on it, a card off it after the
   main card its lines reach first, a line just before the later of its two cards), else in the view's order. Each step says what
   happened: "2. Added: Cart asks Fraud check.", "3. Changed: Shipping svc, renamed from Shipping.", "4. Removed: Ledger,
   which was joined to Payments.". By default the story plays on the model after: a removed card or line is selected by no
   step (the model after has none), and the cards it was joined to are lit; on: 'diff' tells it on diff(before,
   after).model, which draws the removed ones too, and selects them. Pure: nothing is saved. */
const DIFF_MARKS = ['added', 'changed', 'removed'];
/** A story of what changed from `before` to `after` on one view (options: id, title, audience, on: 'after' | 'diff').
 *  Throws when the view is in neither model, or shows no change. */
export function storyFromDiff(before, after, viewId, options = {}) {
  const o = options && typeof options === 'object' ? options : {}, onDiff = o.on === 'diff';
  const B = unreadable(before).model || {}, A = unreadable(after).model || {}, D = diff(B, A).model;
  const { ctx, v, T, g, mine, byId, box, at: elAt, name, lines, gone, joined, dep, cards, back, idOf, lineSays } = storyView(D, viewId);
  const vBefore = arrOf(B.views).find(x => x && x.id === viewId);
  const vAfter = arrOf(A.views).find(x => x && x.id === viewId);
  if (!onDiff && !vAfter) throw new Error(`umlimator: view ${jsonText(viewId)} is not in the model after the change: tell its story with on: 'diff'`);
  const markOf = x => DIFF_MARKS.includes(x && x.change) ? x.change : null;
  const nodesFor = m => {
    const map = new Map(), w = arrOf(m.views).find(x => x && x.id === viewId) || {};
    const ovs = w.nodeOverrides && typeof w.nodeOverrides === 'object' && !Array.isArray(w.nodeOverrides) ? w.nodeOverrides : null;
    const walk = list => {
      const seen = new Set();
      for (const s = [...arrOf(list)]; s.length;) {
        const x = s.pop();
        if (!x || typeof x !== 'object' || Array.isArray(x) || seen.has(x)) continue;
        seen.add(x);
        if (x.id != null) {
          const k = String(x.id);
          if (!map.has(k)) {
            const ov = ovs && Object.hasOwn(ovs, k) && ovs[k] && typeof ovs[k] === 'object' && !Array.isArray(ovs[k]) ? ovs[k] : null;
            map.set(k, ov ? { ...x, ...ov } : x);
          }
        }
        arrOf(x.members).forEach(z => s.push(z));
      }
    };
    walk(w.nodes); walk(w.fragments);
    arrOf(w.fragments).forEach(f => { if (f) { walk(f.members); walk(f.operands); } });
    if (w.timeline && typeof w.timeline === 'object') { walk(w.timeline.changes); walk(w.timeline.constraints); }
    walk(m.nodes);
    return map;
  };
  const boxesFor = w => new Map(arrOf(w && w.containers).filter(c => c && c.id != null).map(c => [String(c.id), c]));
  const C0 = boxesFor(vBefore), C1 = boxesFor(vAfter);
  const BOX_SKIP = new Set(['id', 'label', 'title', 'nodeIds', 'change', 'edited', 'style']);
  const boxFields = (was, now) => {
    if (!was || !now) return [];
    const out = [], keys = new Set([...Object.keys(was), ...Object.keys(now)]);
    if (labelOr(was.label, String(was.id)) !== labelOr(now.label, String(now.id))) out.push('label');
    for (const k of keys) if (!BOX_SKIP.has(k) && (was[k] !== undefined || now[k] !== undefined) && !same(was[k], now[k])) out.push(k);
    return out;
  };
  let _g0 = null;
  const g0ById = () => { if (!_g0) _g0 = vBefore ? (storyView(B, viewId).byId || {}) : {}; return _g0; };
  const edgesFor = m => {
    const map = new Map(), w = arrOf(m.views).find(x => x && x.id === viewId) || {};
    [...arrOf(w.edges), ...arrOf(m.edges)].forEach(x => {
      if (x && typeof x === 'object' && !Array.isArray(x) && x.id != null && !map.has(String(x.id))) map.set(String(x.id), x);
    });
    return map;
  };
  const N0 = nodesFor(B), N1 = nodesFor(A), E0 = edgesFor(B), E1 = edgesFor(A);
  const same = (a, b) => { try { return canon(a) === canon(b); } catch { return false; } };
  const fields = (was, now) => was && now ? [...new Set([...Object.keys(was), ...Object.keys(now)])].filter(k => !['change', 'edited', 'style'].includes(k) && !same(was[k], now[k])) : [];
  const plainName = x => x && x.label != null && typeof x.label !== 'object' ? String(x.label).replace(/\s+/g, ' ').trim() : null;
  const drawnIds = new Set([...Object.keys(byId), ...box.keys()]);
  const stripDrawn = n => {
    const seen = new Set();
    const clean = x => {
      if (!x || typeof x !== 'object' || Array.isArray(x) || seen.has(x)) return x;
      seen.add(x);
      const { change, edited, style, members, ...rest } = x;
      if (!Array.isArray(members)) return rest;
      const kept = members.filter(m => !(m && typeof m === 'object' && !Array.isArray(m) && m.id != null && drawnIds.has(String(m.id)))).map(clean);
      return kept.length ? { ...rest, members: kept } : rest;
    };
    return clean(n);
  };
  const kidsOfBox = new Map();
  box.forEach((f, id) => { if (f.parent != null && box.has(f.parent)) storyPut(kidsOfBox, f.parent, id); });
  const depthOf = b => { let d = 0, p = box.get(b)?.parent; const seen = new Set([b]); while (p != null && box.has(p) && !seen.has(p)) { seen.add(p); d++; p = box.get(p).parent; } return d; };
  const heldOf = new Map();
  const heldIds = id => {
    if (heldOf.has(id)) return heldOf.get(id);
    const out = new Set(), q = [id], seen = new Set();
    while (q.length) {
      const b = q.shift();
      if (seen.has(b)) continue;
      seen.add(b);
      const f = box.get(b);
      if (f) arrOf(f.nodeIds).forEach(x => { if (x != null) out.add(String(x)); });
      (kidsOfBox.get(b) || []).forEach(k => { out.add(k); q.push(k); });
    }
    heldOf.set(id, out);
    return out;
  };
  // what changed: the cards and typed boxes the view draws marked, and its drawn lines marked (each model line once)
  const dBy = T ? new Map([...arrOf(v.fragments).flatMap(f => [f, ...arrOf(f && f.members), ...arrOf(f && f.operands)]), ...(v.timeline && typeof v.timeline === 'object' ? [...arrOf(v.timeline.changes), ...arrOf(v.timeline.constraints)] : [])].filter(x => x && x.id != null).map(x => [String(x.id), x])) : new Map();
  const items = [];
  const cardPos = new Map(cards.map((c, i) => [c, i]));
  cards.forEach((c, i) => {
    const k = byId[c] && (byId[c].shape || byId[c].kind);
    if (k === 'tm-row' || k === 'tm-ruler') return;
    const h = markOf(byId[c]) || markOf(ctx.nodeIn(c, viewId)) || markOf(dBy.get(String(c)));
    if (h) items.push({ card: c, h, i });
  });
  const vPos = new Map(arrOf(v.nodeIds).map((id, i) => [id, i]));
  let boxFallback = cards.length;
  box.forEach((f, c) => {
    const key = String(c);
    let h = markOf(f) || (T ? markOf(ctx.nodeIn(c, viewId)) : null);
    if (!h && !T && C0.has(key) && C1.has(key) && boxFields(C0.get(key), C1.get(key)).length) h = 'changed';
    if (!h) return;
    if (h === 'changed' && T) {
      const was = N0.get(key), now = N1.get(key);
      if (was && now && same(stripDrawn(was), stripDrawn(now))) return;
    }
    const childPos = [...heldIds(c)].filter(x => cardPos.has(x)).map(x => cardPos.get(x));
    let i;
    if (childPos.length) i = Math.min(...childPos) - 0.1 + Math.min(depthOf(c), 9) * 0.005;
    else if (vPos.has(c)) {
      const vp = vPos.get(c), nx = arrOf(v.nodeIds).slice(vp + 1).find(x => cardPos.has(x));
      const pv = arrOf(v.nodeIds).slice(0, vp).reverse().find(x => cardPos.has(x));
      i = nx != null ? cardPos.get(nx) - 0.1 : pv != null ? cardPos.get(pv) + 0.1 : (boxFallback += 0.001);
    } else i = (boxFallback += 0.001);
    items.push({ card: c, h, i });
  });
  const seenL = new Set();
  [...lines, ...gone].forEach((e, k) => { const h = k >= lines.length ? 'removed' : markOf(e), key = idOf(e); if (!h || seenL.has(key)) return; seenL.add(key); items.push({ line: e, h, i: cards.length + 1 + k }); });
  if (T && v.diagram === 'uml.timing' && vBefore && vAfter) {
    const t0 = vBefore.timeline && typeof vBefore.timeline === 'object' ? vBefore.timeline : null;
    const t1 = vAfter.timeline && typeof vAfter.timeline === 'object' ? vAfter.timeline : null;
    const unitVal = t => t && t.unit != null && String(t.unit).trim() ? String(t.unit).trim() : null;
    const u0 = unitVal(t0), u1 = unitVal(t1);
    if (u0 !== u1 && Object.hasOwn(byId, '->ruler')) {
      items.push({ card: '->ruler', h: 'changed', i: cards.length + 0.1, unit: { u0, u1 } });
    }
    const afterTm = new Set([...arrOf(t1 && t1.changes), ...arrOf(t1 && t1.constraints)].filter(x => x && x.id != null).map(x => String(x.id)));
    const haveItem = new Set(items.filter(it => it.card != null).map(it => String(it.card)));
    if (t0) {
      const t0Ch = new Map(arrOf(t0.changes).filter(x => x && x.id != null).map(x => [String(x.id), x]));
      arrOf(t0.changes).forEach((c, idx) => {
        if (!c || c.id == null) return;
        const id = String(c.id);
        if (afterTm.has(id) || Object.hasOwn(byId, id) || haveItem.has(id) || !Object.hasOwn(g0ById(), id)) return;
        haveItem.add(id);
        items.push({ card: id, h: 'removed', i: cards.length + 0.2 + idx * 0.001, unplaced: true, noJoined: true, node0: c, near0: c.lifeline ? [String(c.lifeline)] : [] });
      });
      arrOf(t0.constraints).forEach((m, idx) => {
        if (!m || m.id == null) return;
        const id = String(m.id);
        if (afterTm.has(id) || Object.hasOwn(byId, id) || haveItem.has(id) || !Object.hasOwn(g0ById(), id)) return;
        haveItem.add(id);
        const endNear = [m.from, m.to].filter(Boolean).map(String);
        const laneNear = [...(m.from && t0Ch.get(String(m.from)) ? [t0Ch.get(String(m.from)).lifeline] : []), ...(m.to && t0Ch.get(String(m.to)) ? [t0Ch.get(String(m.to)).lifeline] : [])].filter(Boolean).map(String);
        items.push({ card: id, h: 'removed', i: cards.length + 0.3 + idx * 0.001, unplaced: true, checkJoined: endNear, node0: m, near0: [...endNear, ...laneNear] });
      });
    }
  }
  if (T && v.diagram === 'uml.sequence' && vBefore && vAfter) {
    const afterFrags = new Set(arrOf(vAfter.fragments).filter(f => f && f.id != null).map(f => String(f.id)));
    const haveItemS = new Set(items.filter(it => it.card != null).map(it => String(it.card)));
    const lineIdx = new Map();
    items.forEach(it => { if (it.line) lineIdx.set(String(idOf(it.line)), it.i); });
    const allLinePos = new Map(lines.map((e, k) => [String(idOf(e)), cards.length + 1 + k]));
    const E0 = arrOf(vBefore.edges);
    arrOf(vBefore.fragments).forEach((f, idx) => {
      if (!f || f.id == null) return;
      const id = String(f.id);
      if (afterFrags.has(id) || Object.hasOwn(byId, id) || haveItemS.has(id) || !Object.hasOwn(g0ById(), id)) return;
      haveItemS.add(id);
      const opIds = new Set([id, ...arrOf(f.members).concat(arrOf(f.operands)).filter(op => op && op.id != null).map(op => String(op.id))]);
      const kids = E0.filter(e => e && (opIds.has(String(e.parent)) || opIds.has(String(e.operand))));
      const childNodes = arrOf(vBefore.nodes).filter(n => n && (opIds.has(String(n.parent)) || opIds.has(String(n.operand))));
      const near0 = [...new Set([...arrOf(f.lifelines), ...arrOf(f.covered), ...kids.flatMap(e => [e.from, e.to]), ...childNodes.map(n => n.id)].filter(Boolean).map(String))];
      const childPos = kids.map(e => lineIdx.get(String(e.id)) ?? allLinePos.get(String(e.id))).filter(p => p != null);
      items.push({ card: id, h: 'removed', i: childPos.length ? Math.min(...childPos) - 0.5 : cards.length + 0.4 + idx * 0.001, unplaced: true, noJoined: true, node0: f, near0 });
    });
  }
  if (!items.length) throw new Error(`umlimator: view ${jsonText(viewId)} shows no change`);
  // the order: along the main flow when the view has one, else the view's own
  let rank = null;
  const all = [...lines, ...gone]; // the flow as it was too: a removed line keeps its place in the order
  try { const main = mainFlow(all, { back, dep, cards, run: v.render === 'sequence' });
    if (main && main.cards.length > 1) { rank = new Map(main.cards.map((c, i) => [c, i]));
      const todo = [...main.cards]; // a card off the main flow: after the main card its lines reach first (either way), a store too
      while (todo.length) { const c = todo.shift(); all.forEach(e => { const x = e.from === c ? e.to : e.to === c ? e.from : null;
        if (x != null && !rank.has(x)) { rank.set(x, Math.floor(rank.get(c)) + 0.5 + (rank.get(c) % 1 ? 0.001 : 0)); todo.push(x); } }); }
      box.forEach((_, b) => { if (rank.has(b)) return;
        const rs = [...heldIds(b)].filter(x => rank.has(x)).map(x => rank.get(x));
        if (rs.length) rank.set(b, Math.min(...rs) - 0.1 + Math.min(depthOf(b), 9) * 0.005); }); } } catch { rank = null; }
  const rankAt = c => rank && rank.has(c) ? rank.get(c) : Infinity;
  const place = it => it.card != null ? rankAt(it.card) : Math.max(rankAt(it.line.from), rankAt(it.line.to)) - 0.25;
  items.sort((a, b) => { const pa = place(a), pb = place(b); return pa === pb || (!Number.isFinite(pa) && !Number.isFinite(pb)) ? a.i - b.i : !Number.isFinite(pa) ? 1 : !Number.isFinite(pb) ? -1 : pa - pb; });
  // the cards or boxes a removed card or line was joined to, that the story's model still shows
  const afterIds = new Set(arrOf(vAfter && vAfter.nodeIds));
  let afterDrew = null;
  const inAfter = x => afterIds.has(x) || !!(afterDrew ||= (() => { try {
    const [g1] = held(() => mapContext(A).buildGeo(viewId));
    return new Set([...Object.keys(g1.byId || {}), ...arrOf(g1.families).filter(f => f && f.id != null && !String(f.id).includes('->')).map(f => f.id)]);
  } catch { return new Set(); } })()).has(x);
  const shows = c => (mine.has(c) || !!elAt(c)) && !(markOf(elAt(c)) === 'removed' || markOf(ctx.nodeIn(c, viewId)) === 'removed') && (onDiff || inAfter(c));
  const word = { added: 'Added', changed: 'Changed', removed: 'Removed' };
  const id = typeof o.id === 'string' && o.id ? o.id : `diff-${viewId}`;
  const title = typeof o.title === 'string' && o.title.trim() ? o.title : `${String(labelOr(v.title, viewId))}: what changed`;
  const audience = typeof o.audience === 'string' && o.audience.trim() ? o.audience.trim() : null;
  const steps = items.map((it, k) => { const s = { view: viewId }, n = k + 1, lost = it.h === 'removed' && !onDiff;
    let body;
    if (it.unit) { s.select = it.card; s.highlight = [it.card];
      const { u0, u1 } = it.unit;
      body = u0 && u1 ? `Time unit, changed from ${u0} to ${u1}` : u1 ? `Time unit ${u1}` : `Time unit, removed (was ${u0})`; }
    else if (it.card != null) { const c = it.card, isMapBox = !T && box.has(c);
      const g0n = it.unplaced ? g0ById()[String(c)] : null;
      const lbl = x => {
        if (x !== c || !it.unplaced) return name(x);
        let base = storyPlain((g0n && g0n.label != null ? g0n.label : null) ?? (it.node0 && (it.node0.label ?? it.node0.state ?? it.node0.operator ?? (it.node0.props && it.node0.props.operator))) ?? name(c));
        if (it.node0 && it.node0.type === 'uml.CombinedFragment' && base && !/fragment/i.test(base)) base += ' fragment';
        return base;
      };
      const lostItem = Boolean(it.unplaced) || lost || (!onDiff && !inAfter(c));
      const near = [...new Set([...(it.near0 || []), ...[...lines, ...gone].filter(e => e.from === c || e.to === c).map(e => e.from === c ? e.to : e.from)])].filter(x => x !== c && shows(x));
      const noJoin = it.noJoined || (it.checkJoined && !it.checkJoined.some(shows));
      if (lostItem) { if (near.length) s.highlight = near; body = `${lbl(c)}${near.length && !noJoin ? ', which was joined to ' + near.map(lbl).join(', ') : ''}`; }
      else { s.select = c; s.highlight = [c];
        const key = String(c), was = isMapBox ? C0.get(key) : N0.get(key), now = isMapBox ? C1.get(key) : N1.get(key);
        const f = it.h === 'changed' ? (isMapBox ? boxFields(was, now) : fields(was, now)) : [];
        body = lbl(c) + (f.includes('label') && plainName(was) ? `, renamed from ${plainName(was)}` : '') + (f.filter(x => x !== 'label').length ? ` (${f.filter(x => x !== 'label').join(', ')})` : '');
        const node = now || (!isMapBox ? ctx.nodeIn(c, viewId) : null); if (it.h === 'added' && node && node.what != null && String(node.what).trim()) body += `: ${storyPlain(node.what)}`; } }
    else { const e = it.line, lid = idOf(e), ends = [e.from, e.to].filter((x, i, a) => a.indexOf(x) === i);
      if (lost) { const lit = ends.filter(shows); if (lit.length) s.highlight = lit; }
      else { s.select = lid; s.highlight = [lid, ...ends.filter(x => onDiff ? (mine.has(x) || !!elAt(x)) : shows(x))];
        if (it.h !== 'removed' && e.from !== e.to && joined(e.from, e.to) && shows(e.from) && shows(e.to)) s.tour = [e.from, e.to]; }
      const f = it.h === 'changed' ? fields(E0.get(String(e.id)), E1.get(String(e.id))) : [];
      body = lineSays(e) + (f.length ? ` (${f.join(', ')})` : ''); }
    s.caption = `${n}. ${word[it.h]}: ${body}`; if (!/[.!?]$/.test(s.caption)) s.caption += '.';
    return s; });
  return { id, title, ...(audience ? { audience } : {}), steps };
}
