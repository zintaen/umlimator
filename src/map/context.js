import { esc, fit, measured, sansW, textW, unstop } from '../core/text.js';
import { copyOf, labelOr, migrate, unreadable } from '../core/model.js';
import { diagramOf } from '../core/registry.js';
import { held, warn } from '../core/warn.js';
import { r2, shapeOf } from '../draw/shapes.js';
import { svgOf } from '../draw/svg.js';
import { boxClash, leaveIssues, overlapIssues, routeAudit, throughBoxes, throughIssues } from '../layout/audit.js';
import { layoutGraph, mainFlow, pillW, pullSources, rowsFor, settlePins, stepW, unpile, untangle } from '../layout/layered.js';
import { BRANCH_BALANCE, FAN_IN, FLOW_CAP, FLOW_MIN, FLOW_WAYS, SCORE_WEIGHTS, SNAKE_AT, SNAKE_SLACK, STABLE_SLACK, STABLE_WEIGHTS } from '../layout/tune.js';
import { WIRES, badgesOf, mapNodeW } from './cards.js';
import { jsonText, markOf } from './diff.js';
import { kindOf } from './kinds.js';
import { plainViews } from './typed.js';
import { arrOf, rules, runSteps } from './validate.js';


/* Swimlanes for run-order views. A view may set `lanes` ([{title, nodeIds}] or false); otherwise a
   sequence view is read step by step and each part is filed under the first workflow phase its own
   label (then the step's label, then its sub line) names. Phases only move forward, so a lane is a
   contiguous stretch of the run order. Fewer than three lanes, or a lane layout that would need a
   crossing, falls back to the free graph. */
const PHASES = [
  ['Ask', /\b(grill|ask|interview|question|intake|taste|intent|clarif)/i],
  ['Plan', /\b(plan|spec\b|scope|claim|triage|ticket|backlog)/i],
  ['Build', /\b(build|implement|launch|scaffold|develop)/i],
  ['Check', /\b(check|review|detect|shots?\b|screenshot|audit|test|qa\b|verif|critique|lint|scan|grade)/i],
  ['Fix', /\b(fix|polish|refine|repair|patch|rework)/i],
  ['Finish', /\b(pr\b|pull request|merge|ship|publish|release|deploy|human|ledger|manifest|report)/i],
];
function phaseOf(texts) {
  for (const t of texts) {
    let best = null;
    PHASES.forEach((p, i) => { const m = p[1].exec(String(t || '')); if (m && (!best || m.index < best[1])) best = [i, m.index]; });
    if (best) return best[0];
  }
  return null;
}

/* ================= map: one model, many views =================
   Viewer UX ported in spirit from archify (MIT): camera with reading depths, minimap, node focus,
   node finder, export. Drill-down views, swimlanes, breadcrumbs and deep links are super-board's /visual. */

// every model edge gets an id for events: its own, else "<from>-><to>#<n>" (n: its place among edges with the same ends)
// by-id maps with no prototype, so an id named __proto__, constructor or toString is a key like any other (M3, audit 8)
// what marks() put a change on, which it takes off again when a type's kept drawing is drawn for another model (a memo outlives its context)
const MARKED = new WeakSet();
const O = () => Object.create(null), byId = es => Object.assign(O(), Object.fromEntries(es));
function edgeIds(list) {
  const seen = {};
  (list || []).forEach(e => { if (!e || typeof e !== 'object') return; const k = e.from + '->' + e.to, n = seen[k] = (seen[k] ?? -1) + 1; e._id = e.id != null ? String(e.id) : `${k}#${n}`; });
}

// on a map view, whether box b holds the card or box x: no line joins the two (layered.js), so the view leaves such a
// line out of what it says it draws (describe, rules, the print's tables), and validate() warns of it
function boxHolds(v) {
  const by = O(), at = O(); // a box by id; the boxes that list a card
  (Array.isArray(v.containers) ? v.containers : []).forEach(c => { if (!c || c.id == null || by[c.id]) return; by[c.id] = c;
    (Array.isArray(c.nodeIds) ? c.nodeIds : []).forEach(id => (at[id] ||= []).push(c.id)); });
  const holds = (b, x) => { for (const s = by[x] ? [by[x].parent] : [...(at[x] || [])], seen = new Set(); s.length;) { const p = s.pop(); // a walk up, not recursion: boxes nested any deep
    if (p === b) return true; if (by[p] && !seen.has(p)) { seen.add(p); s.push(by[p].parent); } } return false; };
  return (b, x) => (v.diagram == null || v.diagram === 'map') && !!by[b] && holds(b, x); // b is a box that holds x
}

// how many elements a typed view draws, as the page's view pill, its About box and the views list count them (audit 37): its
// laid-out nodes that are model elements, less the pieces a type draws on or in another (a port, an operand, a fragment's
// frame, a message's row; a timing view's rows, changes and ruler carry no type), and its boxes, once each. null for a map,
// whose every laid-out node is a card. An element with no type that the view lists counts too (a flowchart's or C4 view's
// untyped element, drawn by its default word: audit 38); a box that names no element does not (a SysML bdd or requirement
// view's diagram frame, "<view>->frame": no element id holds "->")
const PIECES = new Set(['port', 'operand', 'frame', 'use', 'message-row']);
const elementCount = (v, g) => { if (!v || v.diagram == null || v.diagram === 'map' || !g) return null; const ids = new Set(), listed = new Set(arrOf(v.nodeIds));
  const isEl = id => !String(id).includes('->');
  arrOf(g.nodes).forEach(n => { if (n && !PIECES.has(n.shape) && ((typeof n.type === 'string' && n.type) || (n.type == null && listed.has(n.id) && isEl(n.id)))) ids.add(n.id); });
  arrOf(g.families).forEach(f => { if (f && f.id != null && isEl(f.id)) ids.add(f.id); }); return ids.size; };

/* The images a model names, which a browser fetches when they are drawn (audit bh1: a model's author avatar, icon src and
   intake logo made each viewer's browser fetch any address the model named). Kept by `allow`, the host's `images` option:
   'data' (the default) keeps only a data: image, drawn from the model itself; 'local' also a path the page's own site serves
   (no scheme, no host); 'remote' also an http(s) address (//host too). Anything else, a value that is no string among them, is left out of
   the context's copy, so no picture, panel or toSVG() names it, and is said once when `say` (the CLI's own_media keeps the
   same set on a page: risks.md S2, audit 19). Read as a browser reads a URL (tabs and newlines dropped, leading controls
   and spaces trimmed). */
const imageOk = (u, allow) => { if (typeof u !== 'string') return false; const s = u.replace(/[\t\n\r]/g, '').replace(/^[\0- ]+/, '');
  if (/^data:image\/[\w.+-]+[;,]/i.test(s)) return true;
  if (allow === 'remote' && /^(https?:|[\\/]{2})/i.test(s)) return true;
  return (allow === 'local' || allow === 'remote') && s !== '' && !/^[a-z][a-z0-9+.-]*:|^[\\/]{2}/i.test(s); };
function ownImages(D, allow, say) {
  const ob = x => x && typeof x === 'object' && !Array.isArray(x), drop = (o, k, at) => { if (o[k] == null || o[k] === '' || imageOk(o[k], allow)) return; delete o[k];
    if (say) warn(`${at} is not drawn: it names an image the browser would fetch${allow === 'local' || allow === 'remote' ? '' : " (a host draws one beside the page with images: 'local', or any address with images: 'remote')"}`); };
  if (ob(D.authors)) Object.entries(D.authors).forEach(([k, a]) => { if (ob(a)) drop(a, 'avatar', `authors.${k}.avatar`); });
  if (ob(D.icons)) Object.entries(D.icons).forEach(([k, a]) => { if (ob(a)) drop(a, 'src', `icons.${k}.src`); });
  const views = Array.isArray(D.views) ? D.views : [], cards = [...arrOf(D.nodes).map((n, i) => [`nodes[${i}]`, n])];
  views.forEach((v, i) => { if (!ob(v)) return; arrOf(v.intake).forEach((x, j) => { if (ob(x)) drop(x, 'logo', `views[${i}].intake[${j}].logo`); });
    arrOf(v.nodes).forEach((n, j) => cards.push([`views[${i}].nodes[${j}]`, n]));
    if (ob(v.nodeOverrides)) Object.entries(v.nodeOverrides).forEach(([k, n]) => cards.push([`views[${i}].nodeOverrides.${k}`, n])); });
  const seen = new Set(); // a host's model may hold one object twice, or in itself: each walked once
  for (let c; (c = cards.pop());) { const [at, n] = c; if (!ob(n) || seen.has(n)) continue; seen.add(n); // members too, at any depth (a member's examples draw in its details panel like a card's)
    arrOf(n.members).forEach((m, j) => cards.push([`${at}.members[${j}]`, m]));
    arrOf(n.examples).forEach((x, j) => { if (ob(x)) ['thumb', 'full'].forEach(k => drop(x, k, `${at}.examples[${j}].${k}`)); }); }
}

/* The model's views and everything that lays one out. Works on its own copy of the model, needs no DOM. */
function mapContext(model, opts = {}) {
  const clean = unreadable(model).model; // sanitize Proxies and throwing schemaVersion getters before migrate() reads schemaVersion (audit 87)
  let D = copyOf(migrate(clean && typeof clean === 'object' && !Array.isArray(clean) ? clean : {})); // a newer schemaVersion throws: drawn wrongly otherwise (F6); no text String() throws on (audit 19)
  const dp = D && typeof D === 'object' ? Object.getPrototypeOf(D) : null;
  if (!D || typeof D !== 'object' || Array.isArray(D) || (dp !== Object.prototype && dp !== null)) D = {};
  ownImages(D, opts.images, !!opts.say); // no address the model names is fetched unless the host allows it (audit bh1)
  const ob = x => x && typeof x === 'object' && !Array.isArray(x);
  D.authors = byId(ob(D.authors) ? Object.entries(D.authors) : []);
  D.icons = byId(ob(D.icons) ? Object.entries(D.icons) : []);
  plainViews(D); // typed views of a diagram this release does not draw: plain cards
  const M = opts.measure || null, withM = f => (...a) => measured(M, () => f(...a));
  // a field that must be a list and is not (validate() says so) is left out, as a missing one is
  const lists = (o, ks) => o && ks.forEach(k => { if (o[k] != null && !Array.isArray(o[k])) delete o[k]; });
  // an entry that is no object (validate() says so) is left out, as a null view is: the rest draws (audit 9)
  const objs = (o, k) => { if (o && Array.isArray(o[k])) o[k] = o[k].filter(ob); };
  lists(D, ['nodes', 'edges', 'views']); ['nodes', 'edges', 'views'].forEach(k => objs(D, k)); D.views = D.views || [];
  D.views.forEach(v => { lists(v, ['nodes', 'nodeIds', 'containers', 'intake', 'stepIds', 'tour', 'browserOrder']); ['nodes', 'containers', 'lanes', 'intake'].forEach(k => objs(v, k)); });
  // a number is drawn as written (validate()'s label check): as text, so every later `label || id` reads 0 as a label, not as none (audit 30);
  // a boolean too, drawn "false": its card's tooltip and its lines' names said the id (audit 33)
  const written = x => { if (x && typeof x === 'object' && (typeof x.label === 'number' || typeof x.label === 'bigint' || typeof x.label === 'boolean')) x.label = String(x.label); };
  [D.nodes, D.edges].forEach(l => Array.isArray(l) && l.forEach(written));
  D.views.forEach(v => { [v.nodes, v.edges, v.containers, v.lanes].forEach(l => Array.isArray(l) && l.forEach(written)); if (v.nodeOverrides && typeof v.nodeOverrides === 'object') Object.values(v.nodeOverrides).forEach(written); });
  edgeIds(D.edges); D.views.forEach(v => { if (Array.isArray(v.edges)) edgeIds(v.edges); });
  const views = D.views.filter(v => v.id);
  const nodes = [...(D.nodes || []), ...views.flatMap(v => v.nodes || [])];
  views.forEach(v => { [...(v.containers || []), ...(Array.isArray(v.lanes) ? v.lanes : [])].forEach(c => lists(c, ['nodeIds'])); Object.values(v.nodeOverrides || {}).forEach(o => lists(o, ['verbs'])); }); nodes.forEach(n => lists(n, ['verbs']));
  // by id, with no prototype: a node or view named constructor is no view an element opens (M3, audit 7)
  const N = byId(nodes.map(n => [n.id, n]));
  const V = byId(views.map(v => [v.id, v]));
  const viewOfParent = p => V[p] ? p : (views.find(v => v.id === p || v.node === p) || {}).id; // parent may name a node
  views.forEach(v => { if (v.parent) v.parent = viewOfParent(v.parent) || null; });
  const rootId = (D.root && V[D.root]) ? D.root : (views.find(v => !v.parent) || views[0] || {}).id;
  const nodeIn = (nid, vid) => ({ ...(N[nid] || {}), ...((V[vid] || {}).nodeOverrides || {})[nid] });
  const childOf = (nid, vid) => { const n = nodeIn(nid, vid); const o = n.view || n.opensView; return o && V[o] ? o : V[nid] ? nid : (views.find(v => v.node === nid) || {}).id; };
  const opensOf = (nid, vid) => { const n = nodeIn(nid, vid), o = childOf(nid, vid) || n.view || n.opensView; return o != null && String(o) !== vid ? String(o) : null; }; // loaded or not (#47)
  const subjectOf = v => v.node || (N[v.id] ? v.id : null);
  const viewsWith = nid => views.filter(v => (v.nodeIds || []).includes(nid));
  const kidsOf = id => views.filter(x => (x.parent || null) === id);
  const chain = vid => { const out = []; let c = V[vid]; const seen = new Set(); while (c && !seen.has(c.id)) { seen.add(c.id); out.unshift(c.id); c = V[c.parent]; } return out; };
  // the model's lines by id, the first of an id as find() took it, built again when the list changes (a linear find for each
  // listed id was quadratic in the view's list, audit cf1)
  let lineList = null, lineLen = -1, lineById = null;
  const lineOf = id => { const L = D.edges || []; if (L !== lineList || L.length !== lineLen) { lineList = L; lineLen = L.length; lineById = new Map();
    for (const x of L) if (x && !lineById.has(x.id)) lineById.set(x.id, x); } return lineById.get(id); };
  const impCache = new WeakMap(), boxCache = O();
  const viewParts = v => [v.nodeIds, arrOf(v.nodeIds).length, v.nodes, v.edges, arrOf(v.edges).length, v.containers, D.nodes, arrOf(D.nodes).length, D.edges, arrOf(D.edges).length];
  const impliedEdges = v => { if (!v || v._flipped || D.schemaVersion !== 2) return [];
    const T = diagramOf(v); if (!T || typeof T.impliedEdges !== 'function') return [];
    const at = viewParts(v), c = impCache.get(v); if (c && !c.at.some((x, i) => x !== at[i])) return c.edges;
    let edges = []; try { edges = arrOf(T.impliedEdges(D, v)); } catch { edges = []; }
    impCache.set(v, { at, edges }); return edges; };
  const edgeList = (v, say, extra = []) => { // an edge's ends are cards of the view or its containers; say: warn of one left out for joining a box and what it holds
    const ids = new Set([...(v.nodeIds || []), ...(v.containers || []).map(c => c && c.id).filter(Boolean)]);
    const T = D.schemaVersion === 2 && v.diagram != null && v.diagram !== 'map' ? diagramOf(v) : null;
    const list = Array.isArray(v.edges) ? v.edges : T && T.listedEdges ? [] : (D.edges || []).filter(e => ids.has(e.from) && ids.has(e.to));
    const once = new Set(); // a line id listed twice is one line, drawn once (audit 7)
    const inside = boxHolds(v), apart = e => { const b = inside(e.from, e.to) ? e.from : inside(e.to, e.from) ? e.to : null;
      if (b != null && say) warn(`no line for edge ${e.id ?? e.from + '->' + e.to}: it joins the box "${b}" and something inside it`); return b == null; };
    const own = list.filter(e => typeof e !== 'string' || !once.has(e) && once.add(e)).map(e => typeof e === 'string' ? lineOf(e) : e).filter(e => e && ids.has(e.from) && ids.has(e.to) && apart(e));
    if (!extra.length) return own;
    const seen = new Set(own.map(e => e.id).filter(x => x != null));
    return [...own, ...extra.filter(e => e && !seen.has(e.id) && ids.has(e.from) && ids.has(e.to) && apart(e))];
  };
  const viewEdges = (v, say) => edgeList(v, say);
  const edgesOf = (v, say) => edgeList(v, say, impliedEdges(v));
  const posEdges = v => { const own = viewEdges(v); return own.length && v.arrange !== 'flow' ? own : edgeList(v, false, impliedEdges(v)); };
  const boxSet = vid => { const v = V[vid] || {}, T = ownLayout(vid); if (!T || T.boxEdges !== false) return null;
    const at = viewParts(v), c = boxCache[vid]; if (c && c.v === v && !c.at.some((x, i) => x !== at[i])) return c.s;
    const s = new Set(boxesOf(vid).map(b => b.id)); boxCache[vid] = { v, at, s }; return s; };
  const flowEdges = (vid, v = V[vid] || {}) => { const es = edgesOf(v), bs = boxSet(vid);
    return bs && bs.size ? es.filter(e => !bs.has(e.from) && !bs.has(e.to)) : es; };
  /* ---------- reading order: every view runs left → right ----------
     The trigger sits at the far left; each next step or callee goes one column to the right, branches
     stack inside a column, state (board, config, repo) sits at the end of its column. A view whose
     focus node starts three or more things is a hub: its callees go into phase lanes, and one comb of
     lines feeds them — a single trunk, one split per lane, one short branch per callee with its label
     just left of the callee. A line that closes a loop is the only one allowed to run right to left. */
  const HUB_PHASES = [
    ['Prepare', /\b(grill|ask|interview|plan|spec|scope|shape|sharpen|ladder|docs?\b|reads?\b|design|picks?|init|triage|on-ramp|vocabular|idea|requires|climbs)/i],
    ['Build', /\b(build|implement|routes?|test|tdd|writes?|fix|diagnos|resolv|fetch|runs?\b|prototype|split|code|finds?|drafts?|bridges?|wires?)/i],
    ['Check', /\b(review|verif|proves?|audit|critique|judge|coverage|polish|humaniz|hunts?|checks?|grades?)/i],
    ['Hand off', /\b(pr\b|moves? card|files?\b|board|merges?|gate|closes?|bounces?|ships?|posts?|parks?|ticks|updates|backlog)/i],
  ];
  const latestPhase = texts => { for (const t of texts) { let best = null; HUB_PHASES.forEach((p, i) => { if (p[1].test(String(t || ''))) best = i; }); if (best != null) return best; } return null; };
  const isState = id => (N[id] || {}).kind === 'board';
  function loopsOf(v, edges = posEdges(v)) { // edges that close a cycle, found depth-first in run order from the roots
    const ids = (v.nodeIds || []).filter(i => N[i]), back = new Set(), st = O();
    edges.forEach((e, k) => { if (e.loop) back.add(k); }); // an edge marked `loop: true` is the view's loop back
    // each card's lines out and the cards a line comes into, read once: a scan of every line once a card grew as the square (audit 69)
    const outs = new Map(), into = new Set(); edges.forEach((e, k) => { const l = outs.get(e.from); if (l) l.push(k); else outs.set(e.from, [k]); if (e.from !== e.to && !e.loop) into.add(e.to); });
    const dfs = u => { const fr = [[u, outs.get(u) || [], 0]]; st[u] = 1; // a stack of frames, not recursion: a chain of any length
      while (fr.length) { const f = fr[fr.length - 1]; if (f[2] === f[1].length) { fr.pop(); st[f[0]] = 2; continue; }
        const k = f[1][f[2]++], e = edges[k]; if (e.from === e.to || e.loop) continue; if (st[e.to] === 1) back.add(k); else if (!st[e.to]) { st[e.to] = 1; fr.push([e.to, outs.get(e.to) || [], 0]); } } };
    [...ids.filter(i => !into.has(i)), ...ids].forEach(i => { if (!st[i]) dfs(i); });
    if (v.render === 'sequence') { // run order: a step back to a part an earlier step already reached loops back (state may be written again later)
      const first = O(), had = new Set(); edges.forEach(e => { if (first[e.from] == null && !had.has(e.from)) first[e.from] = -1; had.add(e.to); });
      edges.forEach((e, k) => { if (first[e.to] == null) first[e.to] = k; });
      edges.forEach((e, k) => { if (first[e.to] < k && !isState(e.to) && e.from !== e.to) back.add(k); });
    }
    return { edges, back, keys: new Set(edges.filter((e, k) => back.has(k)).map(e => e.from + '>' + e.to)) };
  }
  function deriveLanes(v, hub) { // sequence views: lanes named by workflow phase, in run order
    if (v.lanes === false) return null;
    const ids = (v.nodeIds || []).filter(i => N[i]), edges = viewEdges(v);
    if (Array.isArray(v.lanes)) {
      const lanes = v.lanes.filter(ob).map(l => ({ title: [labelOr(labelOr(l.title, l.label), '')].map(t => typeof t === 'number' ? String(t) : t)[0], ids: (Array.isArray(l.nodeIds) ? l.nodeIds : []).filter(i => ids.includes(i) && i !== hub) })).filter(l => l.ids.length);
      return lanes.length ? { lanes, explicit: true } : null;
    }
    if (v.render !== 'sequence' || edges.length < 4) return null;
    const lanes = [], laneOf = O(), pending = [];
    let curP = -1, named = 0, filed = 0;
    const file = (id, p) => {
      filed++; if (p != null) named++;
      if (p == null) { if (!lanes.length) { pending.push(id); return; } lanes[lanes.length - 1].ids.push(id); laneOf[id] = lanes.length - 1; return; }
      if (p > curP) { curP = p; lanes.push({ title: PHASES[p][0], ids: [] }); }
      lanes[lanes.length - 1].ids.push(id); laneOf[id] = lanes.length - 1;
    };
    edges.forEach(e => [e.from, e.to].forEach(id => {
      if (id === hub || laneOf[id] != null || pending.includes(id)) return;
      const n = N[id];
      file(id, phaseOf([n.label, id === e.to ? e.label : '', n.sublabel || n.sub]));
    }));
    if (lanes.length < 3 || lanes.length > 6 || named < filed * 0.6) return null; // lanes only when most parts name their phase
    lanes[0].ids.unshift(...pending);
    ids.forEach(i => { if (i !== hub && laneOf[i] == null && !pending.includes(i)) lanes[lanes.length - 1].ids.push(i); });
    return { lanes };
  }
  function hubPlan(v, hub, lp) {
    const ids = (v.nodeIds || []).filter(i => N[i] && i !== hub), seq = v.render === 'sequence';
    const fwd = lp.edges.filter((e, k) => !lp.back.has(k) && e.from !== e.to);
    const callees = []; lp.edges.forEach(e => { if (e.from === hub && e.to !== hub && !callees.includes(e.to)) callees.push(e.to); });
    const laneOf = O(); let titles = [], boxed = true;
    const dl = deriveLanes(v, hub);
    const laneMode = v.lanes === false ? 'off' : Array.isArray(v.lanes) ? (dl ? 'explicit' : 'empty') : 'auto';
    const laneSpec = dl && dl.explicit ? jsonText(dl.lanes.map(l => [l.title, l.ids])) : null;
    if (dl) { titles = dl.lanes.map(l => l.title); dl.lanes.forEach((l, i) => l.ids.forEach(id => { laneOf[id] = i; })); }
    else if (seq) { // run order, three to a column
      boxed = false;
      const stepOf = id => lp.edges.findIndex(e => e.from === hub && e.to === id) + 1;
      callees.forEach((id, k) => { laneOf[id] = Math.floor(k / 3); });
      for (let i = 0; i * 3 < callees.length; i++) { const grp = callees.slice(i * 3, i * 3 + 3).map(stepOf); titles.push(grp.length > 1 ? `Steps ${grp[0]}–${grp[grp.length - 1]}` : `Step ${grp[0]}`); }
    } else { // by the kind of work the line names; unnamed ones follow the previous callee
      let prev = 1;
      lp.edges.forEach(e => { if (e.from !== hub || laneOf[e.to] != null) return; const p = isState(e.to) ? 3 : latestPhase([condTag(e.label) ? 'routes' : e.label, N[e.to].label]); laneOf[e.to] = p == null ? prev : p; prev = laneOf[e.to]; });
      titles = HUB_PHASES.map(p => p[0]);
    }
    const raise = () => { for (let it = 0; it <= ids.length; it++) fwd.forEach(e => { if (e.from === hub || laneOf[e.from] == null) return; if (laneOf[e.to] == null || laneOf[e.to] < laneOf[e.from]) laneOf[e.to] = laneOf[e.from]; }); };
    raise();
    ids.forEach(i => { if (laneOf[i] == null) { const t = fwd.filter(e => e.from === i && laneOf[e.to] != null).map(e => laneOf[e.to]); laneOf[i] = t.length ? Math.min(...t) : 0; } });
    if (!dl && !seq) { const last = Math.max(...ids.map(i => laneOf[i])); ids.forEach(i => { if (isState(i)) laneOf[i] = Math.max(laneOf[i], last); }); raise(); }
    const used = [...new Set(ids.map(i => laneOf[i]))].sort((a, b) => a - b);
    // branches: hub → callee is drawn unless the callee already has another line coming in
    const branch = new Set(callees.filter(c => !isState(c) && !lp.edges.some(e => e.to === c && e.from !== hub)));
    const sub = O(); ids.forEach(i => { sub[i] = 0; });
    for (let it = 0; it <= ids.length; it++) fwd.forEach(e => { if (e.from === hub || e.to === hub) return; if (laneOf[e.from] === laneOf[e.to] && sub[e.to] < sub[e.from] + 1) sub[e.to] = Math.min(3, sub[e.from] + 1); });
    const seen = id => { const k = lp.edges.findIndex(e => e.to === id); return k < 0 ? 999 + lp.edges.findIndex(e => e.from === id) : k; };
    const lanes = used.map(u => {
      const mine = ids.filter(i => laneOf[i] === u), nCols = Math.max(...mine.map(i => sub[i])) + 1;
      const cols = Array.from({ length: nCols }, (_, j) => mine.filter(i => sub[i] === j)
        .sort((a, b) => (branch.has(b) - branch.has(a)) || (isState(a) - isState(b)) || (seen(a) - seen(b))));
      return { title: titles[u] || `Lane ${u + 1}`, ids: mine, cols };
    });
    return { lanes, branch, boxed: boxed && lanes.length > 1, laneMode, laneSpec };
  }
  /* a hub plan made stable against the one before it: a card that was there keeps its lane (by title), column and
     order; a new card takes its place in the fresh plan, after the cards already in that column */
  function keepHub(P, Q, explicitEdit = false) {
    const at = O(); Q.lanes.forEach(L => L.cols.forEach((col, j) => col.forEach((id, r) => { at[id] = { t: L.title, j, r }; })));
    if (explicitEdit) {
      const lanes = P.lanes.map(L => ({
        title: L.title,
        ids: [...L.ids],
        cols: L.cols.map((col, j) => [...col].sort((a, b) => {
          const ka = at[a] && at[a].t === L.title && at[a].j === j ? at[a].r : 1e6 + col.indexOf(a);
          const kb = at[b] && at[b].t === L.title && at[b].j === j ? at[b].r : 1e6 + col.indexOf(b);
          return ka - kb;
        })),
      }));
      return { ...P, lanes, boxed: P.boxed };
    }
    const titles = Q.lanes.map(L => L.title);
    P.lanes.forEach((L, i) => { if (titles.includes(L.title)) return; const before = P.lanes.slice(0, i).map(x => x.title).filter(t => titles.includes(t)).pop();
      titles.splice(before == null ? 0 : titles.indexOf(before) + 1, 0, L.title); });
    const lanes = titles.map(title => ({ title, ids: [], cols: [] })), lane = byId(lanes.map(L => [L.title, L]));
    const put = (id, t, j, r) => { const L = lane[t]; L.ids.push(id); (L.cols[j] ||= []).push([r, id]); };
    P.lanes.forEach(L => L.cols.forEach((col, j) => col.forEach((id, r) => { const a = at[id]; if (a) put(id, a.t, a.j, a.r); else put(id, L.title, j, 1e6 + r); })));
    lanes.forEach(L => { L.cols = L.cols.filter(c => c && c.length).map(c => c.sort((a, b) => a[0] - b[0]).map(x => x[1])); });
    const out = lanes.filter(L => L.ids.length);
    return { ...P, lanes: out, boxed: Q.boxed && out.length > 1 };
  }
  const planCache = O();
  function planOf(vid) {
    if (Object.hasOwn(planCache, vid)) return planCache[vid];
    const v = V[vid], ids = (v.nodeIds || []).filter(i => N[i]), lp = loopsOf(v);
    const outs = id => lp.edges.filter(e => e.from === id && e.to !== id).length;
    let hub = subjectOf(v); if (hub && !ids.includes(hub)) hub = null;
    const sources = ids.filter(i => outs(i) && !lp.edges.some(e => e.to === i && e.from !== i));
    if (!hub && lp.edges.length && outs(lp.edges[0].from) >= 3 && sources.length === 1 && /^(public|lane|verb|external)$/.test(N[lp.edges[0].from]?.kind || '')) hub = lp.edges[0].from; // one trigger only; an overview with several stays a flow
    if (hub && outs(hub) < 3) hub = null;
    const steps = O(); if (v.render === 'sequence') { const k = runSteps(lp.edges); lp.edges.forEach((e, i) => { if (k[i] != null) (steps[e.to] ||= []).push(k[i]); }); }
    const flow = { flow: true, backKeys: lp.keys, steps, hub: null };
    // a type with its own layout has no hub plan: a typed view named as one of its cards is no drill-down into it (audit 24)
    if (!hub || (Array.isArray(v.containers) && v.containers.length) || v.mainSteps || v.render === 'process' || v.arrange === 'flow' || ownLayout(vid)) return (planCache[vid] = flow); // an arranged view's main flow replaces the hub's lanes (section 6.3)
    planCache[vid] = { ...hubPlan(v, hub, lp), hub, backKeys: lp.keys, steps };
    const was = (opts.prev && opts.prev[vid]) || basePlan(vid); // after an update, or against a base: cards keep the lane, column and order they had
    if (was && was.hub === hub && was.lanes && was.laneMode === planCache[vid].laneMode) {
      if (planCache[vid].laneMode !== 'explicit' || planCache[vid].laneSpec === was.laneSpec) return (planCache[vid] = keepHub(planCache[vid], was));
      planCache[vid] = keepHub(planCache[vid], was, true);
    }
    // a hub plan that cannot route cleanly gives way to the plain left-to-right flow, if that does better
    const bad = g => { const st = g.stats || {}; return routeAudit(g, '').length + ((st.cross || 0) + (st.fallback || 0)) * 5; };
    let hb = bad(buildGeo(vid, undefined, undefined, true));
    if (hb) { // try other orders inside each lane column before giving up on the hub layout
      const P0 = planCache[vid]; let evals = 0;
      for (let pass = 0; pass < 2 && hb && evals < 80; pass++) P0.lanes.forEach(L => L.cols.forEach(col => {
        for (let a = 0; a < col.length && hb && evals < 80; a++) for (let b = a + 1; b < col.length && hb && evals < 80; b++) {
          if (P0.branch.has(col[a]) !== P0.branch.has(col[b])) continue;
          [col[a], col[b]] = [col[b], col[a]]; evals++;
          const nb = bad(buildGeo(vid, undefined, undefined, true)); if (nb < hb) hb = nb; else [col[a], col[b]] = [col[b], col[a]];
        }
      }));
    }
    if (hb) { const keep = planCache[vid]; planCache[vid] = flow; const fb = bad(buildGeo(vid, undefined, undefined, true)); if (fb >= hb) planCache[vid] = keep; }
    return planCache[vid];
  }
  /* a layout may place only some cards: they keep their slots, the rest take their auto-layout slot or the next free
     row below it (a complete layout is used as it is) */
  // a pin far off the grid (1e6, 1e308) held at 64 cells past the view's count: laying out walks every column and row between;
  // one that is not two numbers is no pin (validate warns of both)
  function onGrid(vid, L) { const lim = ((V[vid] || {}).nodeIds || []).length + 64, off = x => typeof x === 'number' && !(Math.abs(x) <= lim), cut = p => (Array.isArray(p) && !(typeof p[0] === 'number' && typeof p[1] === 'number') ? null : Array.isArray(p) && p.some(off) ? p.map(x => (off(x) ? Math.max(-lim, Math.min(lim, x || 0)) : x)) : p);
    return Object.values(L).some(p => cut(p) !== p) ? Object.fromEntries(Object.entries(L).map(([k, p]) => [k, cut(p)]).filter(e => e[1])) : L; }
  function fillLayout(vid, L, typed = false, auto = null, exact = false) { // auto: the auto-layout slots, when the caller has them; exact: a free slot is kept as given
    L = onGrid(vid, L);
    const bx = boxesOf(vid), ids = (V[vid].nodeIds || []).filter(i => N[i] && !bx.some(b => b.id === i)); // a box takes its place from what it holds
    const boxes = bx.length ? bx : (V[vid].containers || []).filter(b => b && b.id != null);
    let A = null; const autoOf = () => (A ||= auto ? auto() : autoPos(vid));
    const fill = L => {
      if (ids.every(i => Array.isArray(L[i]))) return L;
      const auto = autoOf(), out = O(), taken = (c, r) => Object.values(out).some(([c2, r2]) => c2 === c && Math.abs(r2 - r) < 1);
      ids.forEach(i => { if (Array.isArray(L[i])) out[i] = L[i]; });
      // a map's lines, which a card boxFit moves keeps left to right (a typed view's may be drawn turned or flipped)
      const lp = bx.length ? null : loopsOf(V[vid]), fwd = lp ? lp.edges.filter((e, k) => !lp.back.has(k) && e.from !== e.to) : [];
      const fit = boxes.length || fwd.length ? boxFit(boxes, ids, out, fwd) : null;
      // the auto-layout slot is kept when it is clean and its lines run ahead; a clean slot whose lines run back gives way only to
      // one whose lines run back less (audit 43: a card with its pin dropped went under the card that feeds it, a slot free beside)
      ids.forEach(i => { if (out[i]) return; const at = Object.hasOwn(auto, i) && Array.isArray(auto[i]) ? auto[i] : null; let [c, r] = at || [0, 0]; if (exact && at && !taken(c, r)) { out[i] = [c, r]; return; } while (taken(c, r)) r++; // auto rows may be half rows: a row apart
        const k = fit && fit.clean(i, c, r) ? fit.cost(i)(c, r) : null;
        out[i] = fit && k !== 0 ? fit.near(i, taken, c, r, k) || [c, r] : [c, r]; });
      return out; };
    if (typed) { const P = ids.filter(i => Array.isArray(L[i])).map(i => [i, L[i]]), K = unpile(P); // a pile's pins past its first dropped (layered.js)
      if (K !== P) { const keep = new Set(K.map(p => p[0])); L = { ...L }; P.forEach(([i]) => { if (!keep.has(i)) delete L[i]; }); } }
    let out = fill(L);
    // a typed view's pins settled (settlePins, layered.js) among the cards as placed, and the rest placed again round them; a
    // map's pins stay as given. Rows count a whole row out: a typed view's tall row reaches over the half row after it (audit
    // 58: the profile example's Order one column down, its package box over the half row of the profile beside it)
    for (let k = 0; typed && k < 3; k++) { const L2 = typedPins(L, out, ids, boxes); if (L2 === L) break; L = L2; out = fill(L); }
    return out;
  }
  function typedPins(L, out, ids, boxes) {
    const P = ids.filter(i => Array.isArray(L[i])).map(i => [i, L[i]]); if (!P.length) return L;
    const byB = O(), home = O(); boxes.forEach(b => { byB[b.id] = b; }); boxes.forEach(b => arrOf(b.nodeIds).forEach(i => { if (b.id !== i) home[i] = b.id; }));
    const chain = x => { const a = []; for (let k = 0, y = x; y != null && Object.hasOwn(byB, y) && k <= boxes.length; y = byB[y].parent, k++) a.push(y); return a; };
    const up = x => (Object.hasOwn(byB, x) ? chain(byB[x].parent) : chain(home[x]));
    const at = O(); ids.forEach(i => { if (!Array.isArray(L[i]) && Array.isArray(out[i])) at[i] = out[i]; });
    const S = settlePins(P, at, up);
    return P.every(([i, p]) => S[i] === p) ? L : { ...L, ...S };
  }
  /* a card with no pin in a pinned view with boxes (audit 41): its auto-layout slot is from another layout, and its box, drawn
     round its cards, grew over cards it does not hold (the integration fixture's pricing with no pin; a card a host adds to a box). The slot
     is kept when no box then lies over a card or box it does not hold and its lines run ahead (audit 43; a view with no boxes too); else the card goes in the first such slot by its box's
     pinned cards: under them (nearest its auto-layout column first), in a gap among them, beside them, above them, further out a row at a time. Slots are grid cells: a
     box's cells run from its cards' first column and row to their last; a card more than half a row (column) into them is in it,
     as a half row on a typed view of tall rows lies past a box on the row before, and on a map the layout's box gap keeps a
     card half a row off a box's cells clear of it (audit 42: that gap went after the whole row, and moved the card with the box).
     A card in no box, or whose boxes have no card placed yet, goes in the first such slot round its auto-layout slot: below it,
     beside it, then further out (audit 42: it kept a slot inside another box). Of those slots, the first that keeps each of its
     lines (fwd) to a placed card left to right is taken; else the one whose lines run back least (audit 42: a queue went under
     the worker it feeds) */
  function boxFit(boxes, ids, out, fwd = []) {
    const byB = O(); boxes.forEach(b => { byB[b.id] = b; });
    const home = O(); boxes.forEach(b => arrOf(b.nodeIds).forEach(i => { if (b.id !== i) home[i] = b.id; })); // the box a card is drawn in (the last that lists it)
    const up = x => { const a = []; for (let k = 0, y = x; y != null && Object.hasOwn(byB, y) && k <= boxes.length; y = byB[y].parent, k++) a.push(y); return a; };
    const chain = O(), inC = O(); ids.forEach(i => { chain[i] = up(home[i]); inC[i] = new Set(chain[i]); }); const boxUp = O(); boxes.forEach(b => { boxUp[b.id] = new Set(up(b.id)); });
    const rects = skip => { const R = O(); ids.forEach(j => { const p = out[j]; if (!p || j === skip) return;
      chain[j].forEach(b => { const q = R[b]; R[b] = q ? { c0: Math.min(q.c0, p[0]), c1: Math.max(q.c1, p[0]), r0: Math.min(q.r0, p[1]), r1: Math.max(q.r1, p[1]) } : { c0: p[0], c1: p[0], r0: p[1], r1: p[1] }; }); }); return R; };
    const over = (R, c, r) => !!R && c > R.c0 - .5 && c < R.c1 + .5 && r > R.r0 - .5 && r < R.r1 + .5, meet = (A, B) => !!A && !!B && A.c0 < B.c1 + .5 && B.c0 < A.c1 + .5 && A.r0 < B.r1 + .5 && B.r0 < A.r1 + .5;
    // the faults card i at [c, r] adds: a box of its own grown over a card or box it does not hold, or i in another box's cells
    const faults = (i, c, r) => { const R0 = rects(i), was = out[i]; out[i] = [c, r]; const R1 = rects(); if (was) out[i] = was; else delete out[i]; let k = 0;
      boxes.forEach(b => { const R = R1[b.id]; if (!R) return;
        if (!inC[i].has(b.id)) { if (over(R, c, r)) k++; return; }
        ids.forEach(j => { const p = out[j]; if (j !== i && p && !inC[j].has(b.id) && over(R, p[0], p[1]) && !over(R0[b.id], p[0], p[1])) k++; });
        boxes.forEach(o => { if (inC[i].has(o.id) || boxUp[o.id].has(b.id)) return; if (meet(R, R1[o.id]) && !meet(R0[b.id], R1[o.id])) k++; }); });
      return k; };
    const clean = (i, c, r) => !boxes.length || !faults(i, c, r);
    // ac, ar: the card's auto-layout slot; its box's columns are tried nearest to ac first
    // what a slot costs card i's lines to placed cards: one running back or down its column, and one more for each card on the way down it
    const costOf = i => { const ln = fwd.filter(e => (e.from === i) !== (e.to === i) && out[e.from === i ? e.to : e.from]);
      return (c, r) => ln.reduce((k, e) => { const o = out[e.from === i ? e.to : e.from], back = e.from === i ? c >= o[0] : o[0] >= c;
        return k + (back ? 1 + (o[0] === c ? ids.filter(j => j !== i && out[j] && out[j][0] === c && (out[j][1] - r) * (out[j][1] - o[1]) < 0).length : 0) : 0); }, 0); };
    // k0: the cost of the auto-layout slot when it is clean (null when it is not)
    const near = (i, taken, ac, ar, k0 = null) => { const R = rects(i), b = chain[i].find(x => R[x]), B = b == null ? null : R[b], cost = costOf(i);
      // how far a slot is: the rows and columns it adds to its box's cells, or its distance from the auto-layout slot
      const far = (c, r) => B ? Math.max(0, B.c0 - c, c - B.c1) + Math.max(0, B.r0 - r, r - B.r1) : Math.max(Math.abs(c - ac), Math.abs(r - ar));
      let tries = 0, best = null, lim = Infinity;
      if (k0 != null) { lim = far(ac, ar) + 1; best = { p: [ac, ar], t: 0, k: k0 }; }
      // a slot: null to go on; the slot to take: the first clean one whose lines all run ahead, else the clean one whose run back
      // least, once 40 more give none; a slot further out than the first clean one, and one more, is not taken for its lines
      // (audit 42: a box stretched four columns to keep one line ahead)
      const ok = (c, r) => { if (tries++ >= 400 || (best && tries > best.t + 40)) return best ? best.p : false; if (taken(c, r) || !clean(i, c, r)) return null;
        const k = cost(c, r), f = far(c, r); if (best && f > lim) return null; if (!k) return [c, r];
        if (!best) { lim = f + 1; best = { p: [c, r], t: tries, k }; } else if (k < best.k) best = { ...best, p: [c, r], k }; return null; };
      const span = (a, z) => Array.from({ length: Math.max(0, Math.round(z - a) + 1) }, (_, k) => a + k).sort((x, y) => Math.abs(x - ac) - Math.abs(y - ac));
      const slots = function* () {
        if (!B) { for (let d = 1; d <= ids.length + 1; d++) { const ring = [];
          for (let dc = -d; dc <= d; dc++) for (let dr = -d; dr <= d; dr++) if (Math.max(Math.abs(dc), Math.abs(dr)) === d) ring.push([dc, dr]);
          ring.sort((p, q) => Math.abs(p[0]) + Math.abs(p[1]) - Math.abs(q[0]) - Math.abs(q[1]) || (p[1] < 0) - (q[1] < 0) || Math.abs(p[0]) - Math.abs(q[0]) || q[0] - p[0] || p[1] - q[1]);
          for (const [dc, dr] of ring) yield [ac + dc, ar + dr]; } return; }
        for (const c of span(B.c0, B.c1)) yield [c, B.r1 + 1];
        for (const r of span(B.r0, B.r1)) for (const c of span(B.c0, B.c1)) yield [c, r];
        for (let d = 1; d <= ids.length + 1; d++) {
          for (const r of span(B.r0, B.r1)) { yield [B.c1 + d, r]; yield [B.c0 - d, r]; }
          for (const c of span(B.c0, B.c1)) { yield [c, B.r0 - d]; yield [c, B.r1 + 1 + d]; } } };
      for (const [c, r] of slots()) { const k = ok(c, r); if (k === false) return null; if (k) return k; }
      return best && best.p; };
    return { clean, near, cost: costOf };
  }
  /* plain views: longest-path columns from the roots, state at the bottom of its column */
  /* views with containers: each container is a block in columns of its own, its cards in call order inside it; blocks (and
     cards in no container) run left to right by the lines between them, and those with no line between them stack in the
     same columns. A nested container is a block inside its parent's.
     A box is laid out three times (#86): by the lines inside it, as before; then each of its cards level with the cards its
     lines come from and go to outside it too, where the pass before put them; then ordered by those lines as well. Its far
     ends are items at their rows, in a column before its first (a line from the left) or after its last. A box's cards were
     placed by its own lines alone, so a box fed from outside, and the lines that pass it, ran into the cards beside it. */
  // A typed view whose type gives boxes (notes/stage-2.md §3.2) passes them, T: { boxes, flip }; their ids are not cards
  const EXITS = O(); // per map view, the main lines blockPos takes out of a box and back into it (EX below), which prepEdges brings in at the top or bottom
  function blockPos(vid, T, o = {}) {
    const v = T ? flipView(vid, T.flip) : V[vid], boxes = T ? T.boxes : (v.containers || []).filter(c => c && c.id), ids = (v.nodeIds || []).filter(i => typeof i === 'string' && N[i] && !(T && boxes.some(b => b.id === i))), isId = new Set(ids), lp = loopsOf(v);
    const isDep = depOf(vid), byBox = byId(boxes.map(b => [b.id, b])), known = x => ids.includes(x) || Object.hasOwn(byBox, x), fwd = lp.edges.filter((e, k) => !lp.back.has(k) && e.from !== e.to && known(e.from) && known(e.to) && !isDep(e)); // not a line to an id that is neither (M3.3)
    const dep0 = depCards(lp.edges.filter(e => known(e.from) && known(e.to)), isDep, ids), lined0 = new Set(lp.edges.filter(e => e.from !== e.to).flatMap(e => [e.from, e.to]));
    // zones (section 7.3) apply inside each box: under cards under their box's flow, first and last cards a column of the box
    let Z = zonesOf(vid, ids.filter(i => lined0.has(i)), o.bare); const isEdge = x => Z[x] === 'first' || Z[x] === 'last';
    if (!ids.some(i => lined0.has(i) && !Z[i] && !dep0.includes(i))) Z = O();
    const depOnly = new Set([...dep0.filter(i => !isEdge(i)), ...ids.filter(i => Z[i] === 'under')]); // placed under their box's flow (section 5.2)
    const home = O(), homeKids = new Map();
    ids.forEach(i => { home[i] = null; });
    boxes.forEach(b => (b.nodeIds || []).forEach(i => { if (b.id !== i && isId.has(i)) home[i] = b.id; }));
    ids.forEach(i => { const h = home[i]; let a = homeKids.get(h); if (!a) homeKids.set(h, a = []); a.push(i); });
    const boxUp = x => byBox[x] && byBox[byBox[x].parent] ? byBox[x].parent : null, up = x => isId.has(x) ? home[x] : boxUp(x); // the box a box, or a card or box, sits in
    const kids = new Map(), tin = new Map(), tout = new Map(), dep = new Map([[null, 0]]), path = new Map(), st = [[null, 0]]; let t = 0;
    boxes.forEach(b => { const p = boxUp(b.id); kids.has(p) || kids.set(p, []); kids.get(p).push(b.id); });
    // a walk of the box tree with a stack, not recursion, so boxes nest to any depth: each box's span (x holds y when x's span
    // holds y's), and the boxes inner first (tout's order), the order they are laid out in
    while (st.length) { const f = st[st.length - 1], c = (kids.get(f[0]) || [])[f[1]++];
      if (c === undefined) tout.set(st.pop()[0], t++); else if (!tin.has(c)) { tin.set(c, t++); dep.set(c, st.length); st.push([c, 0]); } }
    const noCycle = boxes.every(b => tin.has(b.id) && tout.has(b.id));
    const fastTree = noCycle && !boxes.some(b => isId.has(b.id));
    // x and its boxes from the top, once (a step per box at most, so a cycle, validate's error, ends); what in group g holds x
    const anc = x => { if (!path.has(x)) { const a = []; for (let k = 0, y = x; y != null && k <= boxes.length; k++, y = k > 1 ? boxUp(y) : up(y)) a.push(y); path.set(x, a.reverse()); } return path.get(x); };
    const itemIn = (x, g) => { const v = anc(x)[dep.get(g)]; return v != null && (v === x ? up(v) : boxUp(v)) === g ? v : undefined; };
    // a box read as a box past the card it starts from: a box may share a card's id (validate's error), and holds(x, 'a') read
    // the box 'a' as the card again, for ever; nor is a card in a box of its own id (audit 25)
    const inBox = (x, y) => x === y || tin.get(x) < tin.get(y) && tout.get(y) < tout.get(x), holds = (x, y) => x === y || (isId.has(y) ? home[y] != null && inBox(x, home[y]) : inBox(x, y));
    const firstMap = new Map(), linedSet = new Set();
    for (let k = 0; k < lp.edges.length; k++) {
      const e = lp.edges[k];
      if (!firstMap.has(e.from)) firstMap.set(e.from, k);
      if (!firstMap.has(e.to)) firstMap.set(e.to, k);
      if (e.from !== e.to) { linedSet.add(e.from); linedSet.add(e.to); }
    }
    const firstBox = new Map(), linedBox = new Set();
    if (fastTree) tout.forEach((_, g) => {
      if (g == null) return;
      let f = firstMap.get(g) ?? Infinity, ln = linedSet.has(g);
      for (const i of homeKids.get(g) || []) { const fi = firstMap.get(i); if (fi != null && fi < f) f = fi; if (!ln && linedSet.has(i)) ln = true; }
      for (const c of kids.get(g) || []) { const fc = firstBox.get(c); if (fc != null && fc < f) f = fc; if (!ln && linedBox.has(c)) ln = true; }
      firstBox.set(g, f); if (ln) linedBox.add(g);
    });
    const first = x => {
      if (fastTree) return tin.has(x) ? firstBox.get(x) : (firstMap.get(x) ?? Infinity);
      const k = lp.edges.findIndex(e => holds(x, e.from) || holds(x, e.to)); return k < 0 ? Infinity : k;
    };
    // an arranged map view's main flow (section 6.2, "With boxes"); a card's or a box's first main card, and its place on the flow
    const MF = (T ? !flips(vid, T.flip) && typedMain(vid) : mainOf(vid)) || null, firstMain = x => MF ? MF.cards.find(c => isId.has(c) && holds(x, c)) : undefined, mainAt = x => { const c = firstMain(x); return c == null ? -1 : MF.cards.indexOf(c); };
    // each card's side of the main row, over the whole view, so a branch keeps one side across the boxes it passes (sidesOf,
    // with the longest-path ranks of the flow lines for its balance); a box takes its first card's
    // a snake (section 14.4) folds in the innermost box that holds its whole main flow, else in the view; its cards take their
    // parts (snakeParts, with the view's ranks folded for its balance), and their side of their run's row from them
    const S = MF ? snakeOf(vid) : null, SG = S ? boxes.map(b => b.id).filter(b => MF.cards.every(c => holds(b, c))).sort((a, b) => dep.get(b) - dep.get(a))[0] ?? null : undefined;
    let cardPart = null; const flipped = new Set(), inFlip = g => g != null && anc(g).some(b => flipped.has(b));
    const cardSide = MF ? (() => { const onMain = new Set(MF.cards), rk = byId(ids.map(i => [i, 0])), flowL = fwd.filter(e => isId.has(e.from) && isId.has(e.to));
      for (let k = 0; k < ids.length; k++) flowL.forEach(e => { if (rk[e.to] < rk[e.from] + 1) rk[e.to] = rk[e.from] + 1; });
      if (S) { const F = foldOf(S, c => rk[c]), off = ids.filter(i => !depOnly.has(i) && !onMain.has(i)), side = O(), runAt = i => F.run(rk[i]);
        cardPart = snakeParts(S, off, i => F.col(rk[i]), runAt, first);
        off.forEach(i => { side[i] = cardPart[i] <= (S.branch[i] ? S.branch[i].run : runAt(i)) ? -1 : 1; }); return side; }
      return sidesOf(ids.filter(i => !depOnly.has(i)), flowL, onMain, rk, first, T ? typedGuard : e => wireKind(e, opts.kinds || v.kindsFromLabels) === 'guard', o.spans ? O() : null); })() : null;
    const sideOf = x => isId.has(x) ? cardSide[x] : cardSide[ids.filter(i => holds(x, i) && cardSide[i] != null).sort((a, b) => first(a) - first(b))[0]];
    const hasFwdOut = new Set(fwd.map(e => e.from));
    const sink = x => isId.has(x) && isState(x) && !hasFwdOut.has(x); // state that leads nowhere goes last
    // a main flow that leaves a box for one item beside it (a card, or a box that holds no other main card) and comes back
    // (f12's signup-boxed): the box's later run on the box's main row past columns left free for the item, and the item under
    // the box in those columns (over it, when its branch is above), so the box stays one rectangle and its runs one row.
    // EX: item -> the box it is under; GAP: box -> [{ E, a, z }], the main indexes the box's run ends at and comes back at
    const EX = new Map(), GAP = new Map();
    if (MF && !S) boxes.forEach(b => { const X = b.id, p = boxUp(X), ks = MF.cards.map((c, k) => isId.has(c) && holds(X, c) ? k : -1).filter(k => k >= 0);
      for (let j = 1; j < ks.length; j++) { const a = ks[j - 1], z = ks[j]; if (z === a + 1) continue;
        const es = new Set(MF.cards.slice(a + 1, z).map(c => isId.has(c) ? itemIn(c, p) : undefined)), E = [...es][0];
        if (es.size !== 1 || E === undefined || E === X || EX.has(E) || GAP.has(E) || !MF.cards.every((c, k) => !isId.has(c) || !holds(E, c) || k > a && k < z)) continue;
        EX.set(E, X); (GAP.get(X) || GAP.set(X, []).get(X)).push({ E, a, z }); } });
    if (GAP.size && !T) EXITS[vid] = new Set([...GAP.values()].flat().flatMap(({ a, z }) => [MF.cards[a] + '>' + MF.cards[a + 1], MF.cards[z - 1] + '>' + MF.cards[z]])); else delete EXITS[vid];
    const lined = x => fastTree ? (tin.has(x) ? linedBox.has(x) : linedSet.has(x)) : lp.edges.some(e => e.from !== e.to && (holds(x, e.from) || holds(x, e.to)));
    const grpIn = new Map(), grpCross = new Map();
    if (fastTree) {
      const addE = (m, k, e) => { let a = m.get(k); if (!a) m.set(k, a = []); a.push(e); };
      const vd = x => isId.has(x) ? dep.get(home[x]) + 1 : dep.has(x) ? dep.get(x) : 1;
      const par = x => isId.has(x) ? home[x] : boxUp(x);
      fwd.forEach(e => {
        const u = e.from, v = e.to;
        if (u !== v) {
          let x = u, dx = vd(u), y = v, dy = vd(v);
          while (dx > dy) { x = par(x); dx--; }
          while (dy > dx) { y = par(y); dy--; }
          while (par(x) !== par(y)) { x = par(x); y = par(y); }
          if (x !== y && par(x) !== undefined) addE(grpIn, par(x), e);
        }
        let bu = isId.has(u) ? home[u] : (tin.has(u) ? u : null), bv = isId.has(v) ? home[v] : (tin.has(v) ? v : null);
        let du = bu != null ? dep.get(bu) : 0, dv = bv != null ? dep.get(bv) : 0;
        while (bu !== bv) {
          const cu = bu, cv = bv, cd = du, c2 = dv;
          if (cd >= c2 && cu != null) { addE(grpCross, cu, e); bu = boxUp(cu); du--; }
          if (c2 >= cd && cv != null) { addE(grpCross, cv, e); bv = boxUp(cv); dv--; }
        }
      });
    }
    let was = O(), now = O(); // each box as the pass before laid it out, and as this one does
    const block = (g, P, order) => { // a group's cards at [col, row] from its top left, and its size in slots; P: where the pass before put each card
      const all = [...(homeKids.get(g) || []), ...(kids.get(g) || [])];
      // cards with no line go in rows of their own under the group's columns, as under a plain view (#46): at the bottom of
      // their box, or under the view; they stacked in the first column with the sources
      const loose = all.some(lined) ? all.filter(x => isId.has(x) && !lined(x)) : [], looseSet = new Set(loose), items = all.filter(x => !looseSet.has(x)), size = O(), out = O();
      items.forEach(x => { size[x] = isId.has(x) ? { w: 1, h: 1, pos: { [x]: [0, 0] } } : now[x]; out[x] = []; });
      const inEdges = fastTree ? (grpIn.get(g) || []) : fwd;
      inEdges.forEach(e => { const a = itemIn(e.from, g), b = itemIn(e.to, g); if (a !== undefined && b !== undefined && a !== b && !out[a].includes(b)) out[a].push(b); });
      const st = O(), dag = [], into = new Set(); // lines that close a loop do not order the blocks
      for (const x of items) for (const b of out[x]) into.add(b);
      const dfs = u => { st[u] = 1; out[u].forEach(w => { if (st[w] === 1) return; dag.push([u, w]); if (!st[w]) dfs(w); }); st[u] = 2; };
      [...items.filter(x => !into.has(x)), ...items].forEach(x => { if (!st[x]) dfs(x); });
      const rank = byId(items.map(x => [x, 0]));
      const dagRank = () => {
        if (!dag.length) return;
        const adj = O(), deg = O(); items.forEach(x => { adj[x] = []; deg[x] = 0; });
        dag.forEach(([a, b]) => { if (!isEdge(a) && !isEdge(b)) { adj[a].push(b); deg[b]++; } });
        const q = []; items.forEach(x => { if (!deg[x]) q.push(x); });
        for (let h = 0; h < q.length; h++) { const a = q[h], ra = rank[a] + 1;
          adj[a].forEach(b => { if (rank[b] < ra) rank[b] = ra; if (!--deg[b]) q.push(b); }); }
      };
      dagRank();
      zoneRanks(items.filter(x => !isEdge(x) && !depOnly.has(x)), items.filter(isEdge), rank, Z, dag);
      const gapAt = []; // [first column, width] of each gap the main flow leaves in this box for an item beside it
      if (GAP.has(g)) { let moved = false;
        GAP.get(g).forEach(({ E, a, z }) => { const before = MF.cards.slice(0, a + 1).filter(c => isId.has(c) && holds(g, c)).map(c => itemIn(c, g)), y = itemIn(MF.cards[z], g);
          if (y === undefined || depOnly.has(y) || before.includes(y) || before.some(x => x === undefined)) return; // a store under the box's flow takes no column
          const R0 = Math.max(...before.map(x => rank[x])), w = isId.has(E) ? 1 : (now[E] || was[E] || { w: 1 }).w;
          if (rank[y] < R0 + 1 + w) { rank[y] = R0 + 1 + w; moved = true; } gapAt.push([R0 + 1, w, E]); });
        if (moved) { dagRank();
          const top = Math.max(-1, ...items.filter(x => !isEdge(x) && !depOnly.has(x)).map(x => rank[x])), z = Math.min(...items.filter(x => Z[x] === 'last').map(x => rank[x])); items.forEach(x => { if (Z[x] === 'last') rank[x] += top + 1 - z; }); } }
      const under = items.filter(x => EX.has(x) && items.includes(EX.get(x)) && size[EX.get(x)].gap && size[EX.get(x)].gap[x] != null); // E: under its box, in the box's column
      if (under.length) { under.forEach(x => { rank[x] = rank[EX.get(x)]; }); const used = [...new Set(items.filter(x => !depOnly.has(x) && rank[x] != null).map(x => rank[x]))].sort((p, q) => p - q), to = new Map(used.map((r, k) => [r, k]));
        items.forEach(x => { if (to.has(rank[x])) rank[x] = to.get(rank[x]); }); }
      // the snake's group (section 14.4): each item in the column its rank folds to, each store joined to a run but the last
      // in the band under the first run it is joined to (as flowPos's snakeOrder)
      const snake = S && g === SG, ci = snake ? O() : rank, midDep = O(); let runOf = null;
      if (snake) { const F = foldOf(S, c => rank[itemIn(c, g)]); items.forEach(x => { ci[x] = F.col(rank[x]); }); const lo = Math.min(...items.filter(x => !depOnly.has(x)).map(x => ci[x]));
        items.forEach(x => { ci[x] -= lo; }); runOf = x => { const c = firstMain(x); return c != null ? S.run[c] : F.run(rank[x]); };
        const runCard = y => S.run[y] ?? (S.branch[y] ? S.branch[y].run : runOf(itemIn(y, g)));
        items.filter(x => depOnly.has(x)).forEach(x => { const ys = lp.edges.filter(e => e.from !== e.to && (e.from === x || e.to === x)).map(e => e.from === x ? e.to : e.from).filter(y => y !== x && !depOnly.has(y) && itemIn(y, g) !== undefined);
          if (!ys.length) return; const r = Math.min(...ys.map(runCard)), cs = ys.map(y => ci[itemIn(y, g)]).sort((a, b) => a - b); if (r < S.runs - 1) midDep[x] = { c: cs[MEDIAN(cs.length)], p: r + 1 }; }); }
      const cols = [], pos = O(); let c0 = 0, h = 0;
      items.forEach(x => depOnly.has(x) && !midDep[x] || (cols[midDep[x] ? midDep[x].c : ci[x]] ||= []).push(x));
      const gapCol = new Set(gapAt.flatMap(([k, w]) => Array.from({ length: w }, (_, i) => k + i))); if (gapAt.length || under.length) for (let k = 0; k < cols.length; k++) cols[k] ||= [];
      // Array.from, not map: a rank no item holds (a store's, which sits in the band under) leaves a hole in cols, which map keeps
      const main = Array.from(cols, l => (l || []).filter(x => !sink(x)).sort((a, b) => first(a) - first(b)));
      const inside = (x, id) => isId.has(x) ? 0 : (size[x].pos[id] || [0, null])[1]; // the row of a box's card that a line meets
      const dagged = new Set(dag.map(([a, b]) => a + '\u0000' + b)), lines = inEdges.map(e => { const a = itemIn(e.from, g), b = itemIn(e.to, g);
        return a !== undefined && b !== undefined && a !== b ? { e, link: [a, b, inside(a, e.from), inside(b, e.to)] } : null; }).filter(Boolean);
      // the box's lines to cards outside it (#86): each far end at its row from the box's top, where the pass before put both.
      // ponytail: three passes, so a far end that moves in the last one is followed where it was, and a far end in the card's
      // own column, or a line to a box, places nothing; passes until nothing moves, if a map needs them
      const far = [], fixed = Object.create(null), top = P && g != null && was[g] ? Object.keys(was[g].pos).map(c => P[c] && P[c][1] - was[g].pos[c][1]).find(r => r != null) : null;
      if (top != null) (fastTree ? (grpCross.get(g) || []) : fwd).forEach(e => { const fin = holds(g, e.from); if (fin === holds(g, e.to)) return;
        const [mine, other] = fin ? [e.from, e.to] : [e.to, e.from], x = itemIn(mine, g), p = P[mine], q = P[other]; if (x === undefined || !p || !q || p[0] === q[0]) return;
        const id = '\u0002' + far.length, left = (q[0] < p[0]) !== inFlip(g); fixed[id] = q[1] - top; // in a box a snake draws mirrored, the other way
        far.push({ e, id, left, link: left ? [id, x, 0, inside(x, mine)] : [x, id, inside(x, mine), 0] }); });
      // the main row (section 6.2, "With boxes"): a main card at row 0, a box that holds main cards at the row that puts its
      // first main card on row 0 (its row inside the box, as the far ends above are), the first of a column in the flow's
      // order (a flow that comes back into a box is straight only where the box's columns allow); the other items on their
      // branch's side of it, as flowPos's. A column a main line passes, to a card in the group or out of it, holds its row
      // free (an anchored gap, taken out once the rows are found): a branch card a box puts in a column of its own beside its
      // main card sat on the main line
      let anchor = null, mainRow = null; const gaps = new Set();
      if (snake) { anchor = O(); const K = S.runs, at = O(), span = [], part = O(), hh = x => size[x] ? size[x].h : 1;
        const ins = x => { const c = !isId.has(x) && size[x] && firstMain(x); return c != null && c !== undefined && size[x].pos[c] ? size[x].pos[c][1] : 0; };
        const a0 = MF.cards[0], z0 = MF.cards.at(-1), joins = x => isId.has(x) && fwd.some(e => Z[x] === 'first' ? e.from === x && e.to === a0 : Z[x] === 'last' && e.from === z0 && e.to === x), taken = new Set();
        items.filter(x => !depOnly.has(x) && mainAt(x) >= 0).sort((a, b) => mainAt(a) - mainAt(b)).forEach(x => { const r = runOf(x), k = ci[x] + '.' + r;
          if (taken.has(k)) { part[x] = r + 1; return; } taken.add(k); at[x] = r; const sp = span[r] ||= [Infinity, -Infinity]; sp[0] = Math.min(sp[0], ci[x]); sp[1] = Math.max(sp[1], ci[x]); });
        const partOf = x => { if (midDep[x]) return midDep[x].p; if (Object.hasOwn(part, x)) return part[x]; if (isEdge(x)) return Z[x] === 'first' ? 0 : K;
          const c = isId.has(x) ? x : ids.filter(i => holds(x, i) && cardPart[i] != null).sort((a, b) => first(a) - first(b))[0]; return c != null && cardPart[c] != null ? cardPart[c] : runOf(x) + 1; };
        main.forEach((m, k) => { if (!m.length) return; const row = [], by = Array.from({ length: K + 1 }, () => []);
          m.filter(x => isEdge(x) && joins(x)).forEach(x => { const r = Z[x] === 'first' ? 0 : K - 1; if (!row[r]) { row[r] = x; at[x] = r; } });
          m.forEach(x => { if (Object.hasOwn(at, x) && row[at[x]] === undefined) row[at[x]] = x; });
          m.forEach(x => { if (!row.includes(x)) by[partOf(x)].push(x); });
          for (let j = 0; j < K; j++) if (!row[j] && span[j] && k > span[j][0] && k < span[j][1]) { const id = '\u0003' + j + '.' + k; gaps.add(id); row[j] = id; at[id] = j; }
          main[k] = by.flatMap((l, p) => [...l, ...(row[p] ? [row[p]] : [])]); });
        const rowOf = [0];
        for (let j = 1; j < K; j++) { let d = 1; main.forEach(m => { if (!m) return; const a = m.find(x => at[x] === j - 1), b = m.find(x => at[x] === j); if (b === undefined && a === undefined) return;
            const ia = a === undefined ? -1 : m.indexOf(a), ib = b === undefined ? m.length : m.indexOf(b), H = m.slice(ia + 1, ib).reduce((t, x) => t + hh(x), 0);
            d = Math.max(d, (a === undefined ? 1 : hh(a) - ins(a)) + H + (b === undefined ? 0 : ins(b))); }); rowOf[j] = rowOf[j - 1] + d; }
        Object.entries(at).forEach(([x, j]) => { anchor[x] = rowOf[j] - ins(x); }); }
      else if (MF) { const taken = new Set();
        items.filter(x => !depOnly.has(x) && rank[x] != null && mainAt(x) >= 0).sort((a, b) => mainAt(a) - mainAt(b)).forEach(x => { const c = firstMain(x); if (taken.has(rank[x]) || !isId.has(x) && !size[x].pos[c]) return; taken.add(rank[x]); // as ins(): a box its main card is not drawn in anchors nothing
          (anchor ||= O())[x] = isId.has(x) ? 0 : -size[x].pos[c][1]; });
        if (anchor) { const on = new Set(Object.keys(anchor)), isMain = e => MF.keys.has(e.from + '>' + e.to), side = byId(items.map(x => [x, sideOf(x)]));
          main.forEach((m, k) => { main[k] = [...m.filter(x => side[x] === -1 && !on.has(x)), ...m.filter(x => on.has(x)), ...m.filter(x => side[x] !== -1 && !on.has(x))]; });
          const pass = (a, b) => { for (let k = Math.max(0, a); k <= Math.min(main.length - 1, b); k++) { const m = main[k] || []; if (taken.has(k) || !m.length) continue;
            taken.add(k); const id = '\u0003' + k; gaps.add(id); anchor[id] = 0; const at = m.findIndex(x => side[x] !== -1); m.splice(at < 0 ? m.length : at, 0, id); } };
          lines.forEach(l => { if (isMain(l.e)) pass(rank[l.link[0]] + 1, rank[l.link[1]] - 1); });
          far.forEach(f => { if (isMain(f.e)) { const x = f.link[f.left ? 1 : 0]; if (f.left) pass(0, rank[x] - 1); else pass(rank[x] + 1, main.length - 1); } });
          // a first or last card (section 7) on the main row when it has a line into the first main card or from the last, as
          // flowPos's; else its column keeps the row free and it takes its branch's side
          const a0 = MF.cards[0], z0 = MF.cards.at(-1), joins = x => isId.has(x) && fwd.some(e => Z[x] === 'first' ? e.from === x && e.to === a0 : Z[x] === 'last' && e.from === z0 && e.to === x);
          main.forEach((m, k) => { const ends = m.filter(isEdge); if (!ends.length || taken.has(k)) return; const j = ends.find(joins);
            if (j == null) return pass(k, k); taken.add(k); anchor[j] = 0; main[k] = [...m.filter(x => x !== j && side[x] === -1), j, ...m.filter(x => x !== j && side[x] !== -1)]; }); } }
      const L = far.filter(f => f.left).map(f => f.id), R = far.filter(f => !f.left).map(f => f.id), M = [...(L.length ? [L] : []), ...main, ...(R.length ? [R] : [])];
      const hh = x => size[x] ? size[x].h : 1;
      // a snake's lines from the left column to the right, so a run that reads back counts too
      const turned = ls => { if (!snake) return ls; const k = O(); M.forEach((c, j) => c.forEach(x => { k[x] = j; })); return ls.map(([a, b, oa, ob]) => k[a] > k[b] ? [b, a, ob, oa] : [a, b, oa, ob]); };
      untangle(M, turned([...lines.filter(l => dagged.has(l.link[0] + '\u0000' + l.link[1])), ...(order ? far : [])].map(l => l.link)), hh, fixed, anchor); // in call order, unless another order crosses less (#53)
      main.splice(0, main.length, ...M.slice(L.length ? 1 : 0, M.length - (R.length ? 1 : 0)).map(l => l.filter(x => !gaps.has(x))));
      const row = rowsFor(M, turned([...lines, ...far].filter(l => level(l.e)).map(l => l.link)), hh, fixed, anchor); // each block level with the cards its lines come from and go to
      if (anchor) { const low = Math.min(0, ...items.filter(x => row[x] != null).map(x => row[x])); if (low < 0) items.forEach(x => { if (row[x] != null) row[x] -= low; }); mainRow = -low; } // a branch above: the main row moves down
      main.forEach((l, k) => { cols[k] = [...l, ...(cols[k] || []).filter(sink).sort((a, b) => first(a) - first(b))]; });
      // on a snake, a box on a run that reads back is drawn mirrored (its flow reads back too), and a box that holds a turn's
      // end keeps to the side of the column the turn is on, so the turn line runs straight down
      const tail = x => S.tails.find(t => holds(x, t)), head = x => S.heads.find(t => holds(x, t));
      const alignR = x => { if (!snake || isId.has(x)) return false; const r = runOf(x), t = tail(x), hd = head(x); return r % 2 ? !(t != null && S.run[t] % 2) : t != null && S.run[t] % 2 === 0 && !(hd != null && S.run[hd] === r && r > 0); };
      const gap = O(), exOff = x => under.includes(x) ? size[EX.get(x)].gap[x] : null;
      cols.forEach((list, k) => { let r0 = 0, w = gapCol.has(k) ? 1 : 0; const W = Math.max(1, ...list.map(x => size[x].w)); gapAt.forEach(([k0, , E]) => { if (k0 === k) gap[E] = c0; });
        list.forEach(x => { const sz = size[x], fl = snake && !isId.has(x) && runOf(x) % 2 === 1, off = exOff(x) ?? (alignR(x) ? W - sz.w : 0); if (fl) flipped.add(x); if (row[x] != null) r0 = Math.max(r0, row[x]);
          Object.entries(sz.pos).forEach(([id, [c, r]]) => { pos[id] = [c0 + off + (fl ? sz.w - 1 - c : c), r0 + r]; }); r0 += sz.h; w = Math.max(w, off + sz.w); });
        c0 += w; h = Math.max(h, r0); });
      // a card whose lines are all dependencies, under every flow row of its group, in the column of the median of the
      // cards its lines join it to that are placed there (the later of two middles), stacked when two share one
      // with a main row, one whose cards are all above it goes above every row instead: its branch's side (section 6.2), so
      // its lines do not cross the main row
      const deps = items.filter(x => depOnly.has(x) && !midDep[x]).sort((a, b) => first(a) - first(b)), stack = O(), over = O();
      deps.forEach(x => { const ys = lp.edges.filter(e => e.from !== e.to && (e.from === x || e.to === x)).map(e => e.from === x ? e.to : e.from)
          .filter(y => y !== x && !depOnly.has(y) && pos[y]), cs = ys.map(y => pos[y][0]).sort((a, b) => a - b), c = reading(x, cs.length ? cs[MEDIAN(cs.length)] : 0, pos, c0 - 1, e => !isDep(e), lp.edges, !o.still);
        if (mainRow != null && ys.length && ys.every(y => pos[y][1] < mainRow)) pos[x] = [c, -1 - (over[c] = (over[c] ?? -1) + 1)];
        else pos[x] = [c, h + (stack[c] = (stack[c] ?? -1) + 1)]; });
      const lift = Math.max(-1, ...Object.values(over)) + 1; if (lift) { Object.values(pos).forEach(p => { p[1] += lift; }); h += lift; }
      if (deps.length) { h += Math.max(-1, ...Object.values(stack)) + 1; c0 = Math.max(c0, 1); }
      const per = Math.max(2, c0); loose.forEach((x, k) => { pos[x] = [k % per, h + Math.floor(k / per)]; });
      if (loose.length) { c0 = Math.max(c0, Math.min(per, loose.length)); h += Math.ceil(loose.length / per); }
      return (now[g] = { w: c0, h, pos, ...(gapAt.length && { gap }) });
    };
    const run = (P, order) => { tout.forEach((_, g) => block(g, P, order)); return now[null].pos; };
    let P = run();
    for (const order of [false, true]) { was = now; now = O(); P = run(P, order); } // levelled by the lines from outside, then ordered by them too
    return P;
  }
  // a typed view whose type lays it out (1.9): the plain flow's ranking, with the lines the type turns round for it
  const ownLayout = vid => { if (D.schemaVersion !== 2) return null; const T = diagramOf(V[vid]); return T && T.layout && (T.layout.run || typeof T.layout === 'function') ? T : null; }; // version 1: a map
  // its boxes (registry.js): the type's, from the model; a map's are its containers
  const boxesOf = vid => { const T = ownLayout(vid); return T && T.boxes ? arrOf(T.boxes(D, V[vid])).filter(b => b && b.id != null) : []; };
  const autoPos = vid => { const T = ownLayout(vid), bx = boxesOf(vid);
    if (!T) return ((V[vid] || {}).containers || []).length ? bestBlock(vid) : bestFlow(vid);
    const one = oneOf(vid, T, bx); if (flowT(vid) && (V[vid] || {}).arrange === 'flow' && !(V[vid] || {}).layout) return bestTyped(vid, T, one);
    typedWay(vid); return Object.hasOwn(wayPos, vid) ? wayPos[vid] : one(); };
  const oneOf = (vid, T, bx = boxesOf(vid)) => (o = {}) => bx.length ? blockPos(vid, { boxes: bx, flip: T.rankFlip }, o) : flowPos(vid, { flip: T.rankFlip, ...o });
  /* An arranged view of a type that reads the flow, laid out as bestFlow lays out a map: as arranged, without the snake where
     it snakes, and without its default zones where it has some, keeping the first that draws the fewest problems (bad), so a
     snake or a default never makes it worse to read (audit 66: an activity's lanes set each node's row, so the snake's runs
     ran back up the lanes, 0 layout check problems ranked and 3 arranged), and ranked, kept only where every arranged way
     draws more (audit 71). flatWay: the views kept without the snake; those kept ranked hold RANKED in plainMain (ranked).
     ponytail: up to six layouts of the type more (a type routes each once, where bestFlow routes a map a few ways), so only
     up to twice FLOW_CAP cards; a larger view takes two, arranged and ranked */
  const flatWay = new Set();
  /* A view that says arrange "flow" but was kept laid out ranked, as without arrange (no main flow, no zones, no dependency
     lines): a typed view by bestTyped (audit 71), a boxed map view by bestBlock (RANKED_GAIN). One mark for both, plainMain
     RANKED, which plainOf hands an update's base (basePlain). arranged: whether a view lays out arranged; laidView: the view
     as its type lays it out, without its arrange when kept ranked (a type may read it itself: C4's zones, BPMN's lanes) */
  const RANKED = 'ranked', ranked = vid => (typedWay(vid), plainMain.get(vid) === RANKED);
  const arranged = vid => (V[vid] || {}).arrange === 'flow' && !ranked(vid);
  const laidView = vid => { const v = V[vid]; if (!ranked(vid)) return v; const { arrange, ...o } = v; return o; };
  /* The way of an arranged typed view bestTyped does not choose (audit 72): one with pins (a drag writes one, and a view kept
     ranked went back to arranged with up to 10 problems more), one of a type that ranks its own cards (BPMN: the host passes
     only its pins) or reads zones but no flow (the use case). Its way without pins first: bestTyped's, else arranged or ranked
     by the type's own layout, ranked kept where arranged draws more problems (bad). With pins, that way, its free cards in its
     cells (wayPos, so a card pinned where it is moves nothing), unless it is arranged and draws more with the pins than ranked
     does. Once a context, when the mark is first read */
  const wayDone = new Set(), wayPos = O();
  // a typed view's cells with pins: an arranged view's free cards in the cells its way gives them (audit 73: with one card
  // pinned at its own cell, boxFit moved the others, whose lines ran back in the arranged cells)
  const fillTyped = (vid, L) => { typedWay(vid); return fillLayout(vid, L, true, null, Object.hasOwn(wayPos, vid) && plainMain.get(vid) !== RANKED); };
  function typedWay(vid) {
    if (wayDone.has(vid)) return; const v = V[vid] || {}, T = v.arrange === 'flow' && ownLayout(vid), L = T && T.layout;
    if (!T || L.pins === false || !flowT(vid) && typeof T.zoneOf !== 'function' || !v.layout && L.rank !== false && flowT(vid)) return; // bestTyped's (autoPos)
    wayDone.add(vid); const own = L.rank === false, one = own ? () => O() : oneOf(vid, T);
    // with pins, an arranged way's free cards keep its cells (exact); a ranked way's are placed as a ranked view's are (fillTyped)
    const cells = (pin, P, way) => own ? onGrid(vid, pin ? v.layout : {}) : pin ? fillLayout(vid, v.layout, true, () => P, way !== RANKED) : P;
    // a way with pins scored as buildGeo draws it: its pins cleared (pinsClear) round the free cards in that way's cells (P;
    // audit 73: scored without, a boxed C4 view's ranked way, its dragged card a column back as drawn, lost to arranged by one)
    const badAt = (way, pos, P = null) => { setPlain(vid, way); const lc = Object.hasOwn(layoutCache, vid), was = layoutCache[vid]; if (P) wayPos[vid] = P;
      try { const FL = way || !flowT(vid) ? null : flowMarks(vid), lv = laidView(vid), run = (pos, memo) => { if (FL) memo.flow = FL; return L.run ? L.run(D, lv, { measure: M, pos, memo }) : L({ model: D, view: lv, pos, memo }); };
      let [g, said] = held(() => run(pos, {})); if (P) [[g]] = held(() => pinsClear(vid, v, L, g, {}, said, run));
      if (FL) (g.edges || []).forEach(e => { const k = e._id ?? e.id; if (FL.dep.has(k)) e.dep = true; if (FL.main.has(k)) e.mainLine = true; });
      return badT({ g }); } catch { return Infinity; } finally { if (P) delete wayPos[vid]; if (lc) layoutCache[vid] = was; else delete layoutCache[vid]; } };
    const wayAt = (way, pin) => { flatWay.delete(vid); setPlain(vid, way); const P = one(); return { way, P, b: badAt(way, cells(pin, P, way), pin && P) }; };
    let k; if (!own && flowT(vid)) { const P = bestTyped(vid, T, one); k = { way: plainMain.get(vid) || false, P, flat: flatWay.has(vid) }; }
    else { const a = wayAt(false, false), r = wayAt(RANKED, false); k = r.b < a.b ? r : a; }
    // ranked with pins only where check() reports fewer problems than arranged with them (audit 73: on a tie in its count, the
    // router's raw crossings sent a view ranked, every card moved by a pin where its card was)
    if (v.layout && k.way !== RANKED) { const a = badAt(false, cells(true, k.P, false), k.P), r = wayAt(RANKED, true); if (Math.floor(r.b / 1e4) < Math.floor(a / 1e4)) k = r; }
    setPlain(vid, k.way); if (k.flat) flatWay.add(vid); else flatWay.delete(vid); wayPos[vid] = k.P; }
  function bestTyped(vid, T, one) {
    // the way a layout of the view is taken in: the snake left out (flat true) or ranked (flat RANKED)
    const wayOf = flat => { setPlain(vid, flat === RANKED && RANKED); if (flat === true) flatWay.add(vid); else flatWay.delete(vid); };
    const v = V[vid], L = T.layout; wayOf(false); const p0 = one();
    // a larger view (ponytail: twice FLOW_CAP cards) is laid out only as arranged and ranked (below)
    const big = arrOf(v.nodeIds).length > 2 * FLOW_CAP, snakes = !big && !!snakeOf(vid), ways = [[false, p0]], seen = new Set([JSON.stringify(p0)]), add = (flat, o) => { if (flat) flatWay.add(vid); else flatWay.delete(vid);
      const p = one(o), k = flat + JSON.stringify(p); if (!seen.has(k)) { seen.add(k); ways.push([flat, p]); } };
    if (!big) { if (snakes) add(true); if (zoneDefaults(vid)) { add(false, { bare: true }); if (snakes) add(true, { bare: true }); }
      // and with each branch's side chosen by its span too (sidesOf, audit 69: a fork nested in a fork, both branches below the
      // main row, drew the outer branch's line across the inner one's), kept only where it draws fewer problems
      add(false, { spans: true }); if (snakes) add(true, { spans: true }); }
    // and last, ranked: as the view lays out without arrange "flow" (no main flow, no zones, no dependency lines), kept only
    // where every arranged way draws more problems (audit 71: a decision's [no] line straight to its merge crossed the two
    // branches of a fork in its [yes] branch, 2 crossings arranged down and none ranked)
    wayOf(RANKED); ways.push([RANKED, one()]); wayOf(false);
    let best = null;
    ways.forEach(([flat, pos]) => { if (best && !best.b) return; wayOf(flat);
      const FL = flat === RANKED ? null : flowMarks(vid), memo = FL ? { flow: FL } : {}, lv = laidView(vid);
      let g = null; try { [g] = held(() => L.run ? L.run(D, lv, { measure: M, pos, memo }) : L({ model: D, view: lv, pos, memo })); } catch { g = null; } if (!g) return;
      if (FL) (g.edges || []).forEach(e => { const k = e._id ?? e.id; if (FL.dep.has(k)) e.dep = true; if (FL.main.has(k)) e.mainLine = true; });
      let b; try { b = badT({ g }); } catch { return; } if (!best || b < best.b) best = { flat, pos, b }; });
    wayOf(best ? best.flat : false); return best ? best.pos : p0; }
  const memos = opts.memos || Object.create(null); // per view, layoutTyped's memo, kept across update()s: an edit that moves nothing lays out nothing
  const level = e => !/^(top|bottom)$/.test(e.fromSide) && !/^(top|bottom)$/.test(e.toSide); // a line into a card's top or bottom asks for no row
  /* A small plain view is routed a few ways and keeps the one the layout check scores best: cards level with their
     neighbours, or packed from the top as before, with cards no line comes into beside their callee or not. A cheap
     version of the CLI's search (optimize), affordable up to 30 cards; a larger view takes the first way. */
  function bestFlow(vid) {
    const first = flowPos(vid, FLOW_WAYS[0]), n = ((V[vid] || {}).nodeIds || []).length;
    if (n > FLOW_CAP || n < FLOW_MIN) return first;
    // a view whose zones come from the defaults (section 7.2) is also laid out without them, and keeps them unless they draw
    // more problems (what check() says, crossings, labels not drawn): a default never makes a view worse to read
    const seen = new Set([JSON.stringify(first)]), ways = [[first, 0]];
    const add = o => { const p = flowPos(vid, o), k = JSON.stringify(p); if (!seen.has(k)) { seen.add(k); ways.push([p, o.bare ? 1 : 0]); } };
    for (const o of FLOW_WAYS.slice(1)) add(o);
    if (zoneDefaults(vid)) FLOW_WAYS.forEach(w => add({ ...w, bare: true }));
    if (ways.length < 2) return first;
    const best = [{ score: Infinity }, { score: Infinity }];
    scouting = true; ways.forEach(([p, b]) => { const g = buildGeo(vid, p), s = scoreGeo(g), B = best[b]; if (!B.g || s < B.score - 0.5) Object.assign(B, { score: s, pos: p, g }); }); scouting = false; // as it will be drawn: with port repair
    // each kind's first way is kept until one scores lower: drawn[vid] never holds a way with no picture (audit 77: a score of NaN kept none)
    const k = best[1].g && bad(best[1]) < bad(best[0]) ? best[1] : best[0];
    if (!k.g) return first;
    drawn[vid] = { pos: k.pos, g: k.g };
    if (fanIn(vid)) delete drawn[vid];
    return k.pos;
  }
  // the problems a scouted layout draws: what check() says, crossings and lines the router could not place, labels not drawn
  const bad = ({ g }) => { const st = g.stats || {}; return routeAudit(g, '').length + throughIssues(g, '').length + leaveIssues(g, '').length + g.edges.filter(e => e.label && !e.lbl).length + (st.cross || 0) + (st.fallback || 0); };
  /* a typed view's ways (bestTyped, typedWay) by what check() reports first (overlaps, the route audit, lines through or round
     cards), what else bad counts only between ways that draw as many (audit 73: the router's raw crossings, some at a fork's or
     decision's port that check() does not report, tied a ranked way of none with an arranged way of one, and arranged was kept) */
  const badT = ({ g }) => { const st = g.stats || {}; return (overlapIssues(g, '').length + routeAudit(g, '').length + throughIssues(g, '').length + leaveIssues(g, '').length) * 1e4 + g.edges.filter(e => e.label && !e.lbl).length + (st.cross || 0) + (st.fallback || 0); };
  /* A boxed arranged map view is laid out a few ways (blockWays) and keeps the one section 4's score (guardScore) puts lowest,
     each problem the layout check finds (bad: a detour, a line against the reading way, which the score does not count)
     counted as a line read backwards, else the first: its stores in
     the column their lines come down into clear of cards or in the column of their cards' median (still), and, when its zones
     come from the defaults (section 7.3), without them too, as bestFlow does a plain view. A store under a box's flow whose
     line has to pass the cards beside it, or a last card whose column the main row's lines have to cross, read worse than
     ranked (the imported maps of bench/models/a8.json). And laid out ranked, as without arrange (ranked, above), which
     it keeps only when that draws no more problems (bad) than its best arranged way and section 4's score puts it lower by more
     than RANKED_GAIN: the import fixtures' boxed C4 views (bench a8's dsl-containers, dsl-api-components and puml-components)
     drew 5 to 12 percent worse arranged than ranked, with layout check problems the ranked layout lacks */
  const RANKED_GAIN = 0.02;
  function bestBlock(vid) {
    const v = V[vid] || {}; plainMain.delete(vid); if (v.arrange !== 'flow') return blockPos(vid);
    const ways = blockWays(vid), one = ways.filter(w => w.plain !== RANKED).length < 2;
    const gs = ways.map(w => { setPlain(vid, w.plain); scouting = true; const g = buildGeo(vid, w.pos); scouting = false; return { ...w, g, n: bad({ g }), s: guardScore(vid, g) }; });
    const cost = w => w.s + STABLE_WEIGHTS.reverse * w.n, rk = gs.find(w => w.plain === RANKED);
    let k = gs.filter(w => w !== rk).reduce((a, w) => cost(w) < cost(a) - 0.5 ? w : a);
    if (rk && rk.n <= k.n && rk.s < k.s * (1 - RANKED_GAIN)) k = rk;
    setPlain(vid, k.plain); if (one && k !== rk) return k.pos; // one arranged way: drawn afresh, as before the ranked one was tried
    drawn[vid] = { pos: k.pos, g: k.g }; if (fanIn(vid)) delete drawn[vid];
    return k.pos;
  }
  /* The ways bestBlock tries (and gridKey keys): each of blockPos's options, with the main flow mapMain finds and, where it
     differs, with the longest path that takes no zone into account (plain): a flow kept off the stores can leave a branch
     whose lines cross the ones into them (integration.dsl's containers view: the ride worker's) that the plain flow has not */
  const plainMain = new Map(), setPlain = (vid, on) => { if (on) plainMain.set(vid, on); else plainMain.delete(vid); };
  const blockWays = vid => { const opts = [{}, { still: true }, ...(zoneDefaults(vid) ? [{ bare: true }, { bare: true, still: true }] : [])], seen = new Set(), out = [];
    const keyOf = () => { const M = mainOf(vid); return M ? M.cards.join('>') : ''; };
    setPlain(vid, false); const k0 = keyOf(); setPlain(vid, true); const k1 = keyOf(); setPlain(vid, false);
    for (const plain of k1 !== k0 ? [false, true] : [false]) { setPlain(vid, plain);
      for (const o of opts) { const pos = blockPos(vid, undefined, o), k = plain + JSON.stringify(pos); if (!seen.has(k)) { seen.add(k); out.push({ pos, plain }); } } }
    // the ranked way, last (bestBlock); the box exits (EXITS) the arranged ways left stay, as blockPos sets them by the last one
    const ex = EXITS[vid]; setPlain(vid, RANKED); out.push({ pos: blockPos(vid), plain: RANKED }); if (ex) EXITS[vid] = ex; else delete EXITS[vid];
    setPlain(vid, false); return out; };
  let scouting = false;
  const fanIn = vid => { const k = O(); return flowEdges(vid).some(e => e.from !== e.to && (k[e.to] = (k[e.to] || 0) + 1) >= FAN_IN); };
  const drawn = O(); // the way bestFlow kept, routed already: the view's next buildGeo takes it once instead of routing it again
  /* Layout by business flow, dependency lines (docs/diagrams/notes/layout-flow.md section 5): in a map view with arrange "flow"
     a line's part is its flow field, else its kind as drawn (state and guard are dependencies, the rest flow lines). A
     dependency line ranks, orders and rows nothing, so a store every step writes to no longer pulls itself past the last step;
     the router takes it after the flow lines. A typed view (section 12 step 10) takes its type's flowRole(line, model, view)
     where the line has no flow field, and a type with none reads no field: its arranged views draw as before */
  const FLOW_ROLES = ['main', 'branch', 'dep'], MEDIAN = n => n >> 1;
  const flowT = vid => { const T = ownLayout(vid); return T && typeof T.flowRole === 'function' ? T : null; }; // a typed type that reads the flow
  const roleIn = (T, e, v) => { let r = null; try { r = T.flowRole(e, D, v); } catch { r = null; } return FLOW_ROLES.includes(r) ? r : 'branch'; };
  const depRule = (v, T) => e => FLOW_ROLES.includes(e.flow) ? e.flow === 'dep' : T ? roleIn(T, e, v) === 'dep' : ['state', 'guard'].includes(wireKind(e, opts.kinds || v.kindsFromLabels));
  const flowing = (vid, dep) => flowEdges(vid).some(e => e.from !== e.to && !dep(e)); // a view with no flow line ranks as before (section 7.4)
  const depOf = vid => { const v = V[vid] || {}, T = flowT(vid); if (!arranged(vid) || ownLayout(vid) && !T) return () => false;
    const dep = depRule(v, T); return flowing(vid, dep) ? dep : () => false; };
  // a typed view's main and dependency lines, by model line id, and its main cards, which layoutPass centres on their row
  // where that draws no worse (layoutTyped) (buildGeo's memo.flow)
  // a snake's (section 14.2, notes/layout-flow.md step 8 with typed views) cards say their run and its lines their reading way
  const flowMarks = vid => { const v = V[vid] || {}, es = flowEdges(vid, v), dep = depOf(vid), MT = typedMain(vid), S = MT && snakeOf(vid), dir = S ? dirOf(vid) : null;
    return { main: MT ? MT.ids : new Set(), cards: new Set(MT ? MT.cards : []), dep: new Set(es.filter(e => e.id != null && dep(e)).map(e => e.id)),
      ...(S && { run: S.run, dir: new Map(es.filter(e => e.id != null && dir(e)).map(e => [e.id, dir(e)])) }) }; };
  /* A typed view's main flow (section 6.1): mainFlow's over its lines, a line its type calls main read as flow "main" (BPMN's
     path from the start event, section 6.1), so a type that names none takes the longest path; a line into a first card or out
     of a last one, or a line to or from an under card (its own zone, else its type's), is no candidate unless it says main, so
     a person called back by the system does not end the flow (C4's rankFlip did this before zones) nor a flowchart's flow into
     its document. null as mainOf's */
  const typedMain = (vid, any) => { const v = V[vid] || {}, T = flowT(vid); if (!any && !arranged(vid) || !T) return null; // any: an arranged view's or not (storyFlow)
    const dep = depRule(v, T); if (!flowing(vid, dep)) return null;
    const lp = loopsOf(v, flowEdges(vid, v)), lines = lp.edges.map(e => !FLOW_ROLES.includes(e.flow) && roleIn(T, e, v) === 'main' ? { ...e, flow: 'main' } : e);
    const zr = O(), zone = i => { if (!(i in zr)) { const n = nodeIn(i, vid); let z = ZONES.includes(n.zone) ? n.zone : null;
      if (!z && v.zones !== false && typeof T.zoneOf === 'function') try { z = T.zoneOf(n, D, v); } catch { z = null; } zr[i] = z; } return zr[i]; };
    const back = new Set(lp.back); lines.forEach((e, k) => { if (e.flow !== 'main' && (zone(e.to) === 'first' && zone(e.from) !== 'first' || zone(e.from) === 'last' && zone(e.to) !== 'last' || [e.from, e.to].some(i => zone(i) === 'under'))) back.add(k); });
    const M = mainFlow(lines, { back, dep, cards: v.nodeIds });
    return M && { ...M, keys: new Set(M.lines.map(k => lp.edges[k].from + '>' + lp.edges[k].to)), ids: new Set(M.lines.map(k => lp.edges[k].id).filter(x => x != null)), lineIds: M.lines.map(k => lp.edges[k].id) }; };
  /* A typed view's flow as storyFromFlow tells it: its type's dependency rule and the main flow typedMain finds (an arranged
     view's is the one its picture draws, mainLine); null for a type with no flowRole, whose views have no main flow */
  const storyFlow = vid => { const T = flowT(vid); return T ? { dep: depRule(V[vid] || {}, T), main: typedMain(vid, true) } : null; };
  /* The main flow (section 6): in an arranged map view, mainFlow's (layered.js) over the view's lines as loopsOf reads them,
     dependency lines left out; null in any other view, or one with no flow line. Its cards hold one row (flowPos), its lines
     take the middle port of the sides they leave and come into (prepEdges' mainLine, layoutPass's port spread); with boxes,
     blockPos anchors each box that holds main cards by the row of its first (section 6.2, "With boxes") */
  const mainOf = vid => { const v = V[vid] || {}; if (!arranged(vid) || ownLayout(vid)) return null;
    const dep = depRule(v); if (!flowing(vid, dep)) return null;
    const lp = loopsOf(v), M = mapMain(vid, lp, dep);
    return M && { ...M, keys: new Set(M.lines.map(k => lp.edges[k].from + '>' + lp.edges[k].to)) }; };
  /* A map view's main flow, mainFlow's over its lines as loopsOf reads them. Found as the longest path (no line marked main, no
     steps), it keeps off a two-way line and, as typedMain does, off a line into a first card or out of a last one and off a
     line to or from an under card, by the card's zone or the map's default (section 7.2) for it, where it can: a flow that
     ran on into a store, or along a line and its pair, put the store on the main row and the lines of the cards that use it
     round the row's end (the imported maps of bench/models/a8.json) */
  const mapMain = (vid, lp, dep) => { const v = V[vid] || {}, zr = O(), zone = i => { if (!(i in zr)) zr[i] = mapZone(vid, i, lp); return zr[i]; };
    const avoid = new Set(); if (!plainMain.get(vid)) lp.edges.forEach((e, k) => { if (zone(e.to) === 'first' && zone(e.from) !== 'first' || zone(e.from) === 'last' && zone(e.to) !== 'last' || [e.from, e.to].some(i => zone(i) === 'under')) avoid.add(k); });
    return mainFlow(lp.edges, { back: lp.back, dep, cards: v.nodeIds, run: v.render === 'sequence', pairs: !v.keepPairs, avoid }); };
  // a card's zone in an arranged map view, held to no main flow: its own (the view's nodeOverrides over the card's), else the
  // map's default unless the view says zones: false; null for "flow" or none
  const mapZone = (vid, i, lp) => { const v = V[vid] || {}, n = nodeIn(i, vid); if (ZONES.includes(n.zone)) return n.zone === 'flow' ? null : n.zone;
    if (v.zones === false) return null; const k = kindOf(n.kind, true);
    return shapeOf({ ...n, k }) === 'person' || k === 'm-public' && !lp.edges.some(e => e.to === i && e.from !== i) ? 'first' : k === 'external' ? 'last' : UNDER.includes(k) ? 'under' : null; };
  /* Each card off the main flow takes a side of the main row (section 6.2): -1 above, 1 below. A branch (the cards a chain of
     flow lines off the main flow joins) keeps to one side, so its lines never cross the main row: above when one of its lines
     is a guard (an exception), else below; when one side of a column it sits in already holds BRANCH_BALANCE more cards than
     the other, the other side. Branches in the order the view first mentions them */
  const sidesOf = (ids, fwd, onMain, rank, seen, guard, spans = null) => { const side = O(), root = O(), find = i => root[i] === i ? i : (root[i] = find(root[i]));
    const off = ids.filter(i => !onMain.has(i)); off.forEach(i => { root[i] = i; });
    fwd.forEach(e => { if (e.from in root && e.to in root) root[find(e.from)] = find(e.to); });
    const groups = O(); off.forEach(i => (groups[find(i)] ||= []).push(i));
    const count = O(), held = (c, s) => (count[c] || O())[s] || 0, span = O();
    Object.values(groups).map(g => g.sort((a, b) => seen(a) - seen(b))).sort((a, b) => seen(a[0]) - seen(b[0])).forEach(g => {
      const has = new Set(g), up = fwd.some(e => (has.has(e.from) || has.has(e.to)) && guard(e));
      let s = up ? -1 : 1; if (!up && g.some(i => held(rank[i], s) - held(rank[i], -s) >= BRANCH_BALANCE)) s = -s;
      // spans (bestTyped's way, audit 69): a branch whose span on the main row (the ranks of the cards its lines join) overlaps
      // one on its side and none on the other takes the other side, so a branch nested in another's span (a fork in a fork)
      // does not sit across the outer one's lines
      const ends = fwd.filter(e => has.has(e.from) !== has.has(e.to)).map(e => rank[has.has(e.from) ? e.to : e.from]).filter(r => r != null);
      const lo = Math.min(...ends), hi = Math.max(...ends), over = t => (span[t] || []).some(([a, b]) => lo < b && a < hi);
      if (spans && !up && ends.length && over(s) && !over(-s)) s = -s;
      if (ends.length) (span[s] ||= []).push([lo, hi, g]);
      g.forEach(i => { side[i] = s; const c = count[rank[i]] ||= O(); c[s] = (c[s] || 0) + 1; }); });
    // and a branch with others nested in its span on its side is drawn past them (spans[card]: how many deep), so its lines
    // run round theirs
    if (spans) [-1, 1].forEach(t => { const S = span[t] || [], inside = (x, y) => x !== y && y[0] <= x[0] && x[1] <= y[1] && (y[0] < x[0] || x[1] < y[1]), memo = new Map();
      const deep = x => { if (!memo.has(x)) { memo.set(x, 0); memo.set(x, Math.max(0, ...S.filter(y => inside(y, x)).map(y => deep(y) + 1))); } return memo.get(x); };
      S.forEach(x => { const d = deep(x); if (d) x[2].forEach(i => { spans[i] = d; }); }); });
    return side; };
  /* The snake (section 14): an arranged map view whose main flow has more than SNAKE_AT cards, fewer than half of them pinned
     (the view's layout), wraps it onto ceil(n / SNAKE_AT) runs of at most SNAKE_AT cards, each run reading back the other way
     under the one before, joined by a turn line down from its last card to the next run's first. Each cut is one of the main
     cards within SNAKE_SLACK of its share of the flow (the middle, for two runs; the run before never shorter than the last),
     the one that, in order: splits no box (a box holds main cards of one run only, unless it holds the whole flow); crosses
     the fewest branches (the cards off the flow a chain of flow lines joins, or a flow line between two main cards, that
     touch both sides of it); falls on a main line with no label; is nearest its share; and comes last. With none that
     splits no box, no snake.
     null, or { cuts, heads, tails, run, branch }: the main indexes each run ends at, the first and last main card of each run
     after the first and before the last, each main card's run, and each card off the flow a branch joins to it: { g, run,
     cross, up } (its branch, the run it joins, whether it joins two, whether it is an exception: a guard line) */
  function snakeOf(vid) { // not kept: unfold lays a view out with its lines changed in place, as mainOf is not
    const v = V[vid] || {}, T = ownLayout(vid), M = T ? typedMain(vid) : mainOf(vid); if (!M || M.cards.length <= SNAKE_AT || T && flatWay.has(vid)) return null; // bestTyped kept the view without it
    const cards = M.cards, n = cards.length, L = v.layout && typeof v.layout === 'object' ? v.layout : O();
    const pinned = cards.filter(i => Object.hasOwn(L, i) && Array.isArray(L[i]) && typeof L[i][0] === 'number' && typeof L[i][1] === 'number').length;
    if (2 * pinned >= n) return null; // the author laid the flow out by hand (section 14.3)
    const dep = depRule(v, T ? flowT(vid) : undefined), lp = loopsOf(v, flowEdges(vid, v)), fwd = lp.edges.filter((e, k) => !lp.back.has(k) && e.from !== e.to && !dep(e)), at = new Map(cards.map((c, k) => [c, k]));
    const root = O(), find = i => root[i] === i ? i : (root[i] = find(root[i])), guard = T ? typedGuard : e => wireKind(e, opts.kinds || v.kindsFromLabels) === 'guard';
    const isBox = new Set(T ? boxesOf(vid).map(b => b.id) : []); // a typed view's box is in its nodeIds, and is no card
    arrOf(v.nodeIds).filter(i => N[i] && !at.has(i) && !isBox.has(i)).forEach(i => { root[i] = i; });
    fwd.forEach(e => { if (e.from in root && e.to in root) root[find(e.from)] = find(e.to); });
    const touch = O(), up = O();
    fwd.forEach(e => [[e.from, e.to], [e.to, e.from]].forEach(([x, y]) => { if (!(x in root)) return; const g = find(x); if (guard(e)) up[g] = true;
      if (at.has(y)) { const t = touch[g] ||= [Infinity, -Infinity]; t[0] = Math.min(t[0], at.get(y)); t[1] = Math.max(t[1], at.get(y)); } }));
    const spans = [...Object.values(touch), ...fwd.filter(e => at.has(e.from) && at.has(e.to) && !M.keys.has(e.from + '>' + e.to)).map(e => [at.get(e.from), at.get(e.to)].sort((a, b) => a - b))];
    const boxes = T ? boxesOf(vid) : arrOf(v.containers).filter(b => b && b.id != null), byB = byId(boxes.map(b => [b.id, b])), inBox = O();
    cards.forEach((c, k) => { const seen = new Set(); for (let b = (boxes.filter(x => arrOf(x.nodeIds).includes(c)).pop() || {}).id; b != null && Object.hasOwn(byB, b) && !seen.has(b); b = byB[b].parent) { seen.add(b); (inBox[b] ||= []).push(k); } });
    const split = b => Object.values(inBox).some(ks => ks.length < n && ks.some(k => k <= b) && ks.some(k => k > b));
    const label = b => { const e = M.lines.map(k => lp.edges[k]).find(x => x.from === cards[b] && x.to === cards[b + 1]); return e && e.label != null && String(e.label).trim() !== '' ? 1 : 0; };
    const runs = Math.ceil(n / SNAKE_AT), cuts = [];
    for (let j = 1; j < runs; j++) { const prev = cuts.length ? cuts.at(-1) : -1, mid = Math.ceil(j * n / runs) - 1, cand = [];
      for (let b = mid - SNAKE_SLACK; b <= mid + SNAKE_SLACK; b++) { const len = b - prev, rest = n - 1 - b;
        if (b <= prev || rest < 1 || len > SNAKE_AT || rest > (runs - j) * SNAKE_AT || (j === runs - 1 && rest > len)) continue;
        cand.push([split(b) ? 1 : 0, spans.filter(([a, z]) => a <= b && b < z).length, label(b), Math.abs(b - mid), -b, b]); }
      cand.sort((p, q) => p[0] - q[0] || p[1] - q[1] || p[2] - q[2] || p[3] - q[3] || p[4] - q[4]);
      if (!cand.length || cand[0][0]) return null; cuts.push(cand[0][5]); }
    const runOf = k => cuts.filter(b => b < k).length, run = O(), branch = O();
    cards.forEach((c, k) => { run[c] = runOf(k); });
    Object.keys(root).forEach(i => { const g = find(i), t = touch[g]; if (!t) return; const a = runOf(t[0]), z = runOf(t[1]); branch[i] = { g, run: a, cross: a !== z, up: !!up[g] }; });
    return { cuts, heads: cuts.map(b => cards[b + 1]), tails: cuts.map(b => cards[b]), run, branch, runs };
  }
  /* The fold (section 14.2): the column of a rank on the snake. A rank before the second run's first card keeps its column; a
     run after the first starts in the column of the run before's last card and runs the other way: for two runs, rank r past
     the cut's R (that of the first run's last card) goes to column 2R + 1 - r when the second run starts at R + 1. rank(id):
     the rank of a main card (in blockPos, of the item that holds it). { col(r), run(r) }; columns may fall below 0 */
  const foldOf = (S, rank) => { const s = S.heads.map(rank), e = S.tails.map(rank), base = [0];
    const runAt = r => { let j = 0; while (j < s.length && r >= s[j]) j++; return j; };
    const col = r => { const j = runAt(r); return j ? base[j] + (j % 2 ? -1 : 1) * (r - s[j - 1]) : r; };
    s.forEach((_, j) => { base[j + 1] = col(e[j]); });
    return { col, run: runAt }; };
  /* Each card off the snake's main flow (section 14.2): the part of its column it sits in, 0 above the first run's row, j
     between run j - 1's row and run j's, runs below the last. A branch keeps to its run's outside (above the first run, below
     any other), an exception (a guard line) above its run, a branch that joins two runs between them; when its run's outside
     already holds BRANCH_BALANCE more cards than its inside in a column it sits in, the inside. A card no branch joins to the
     flow goes below the run its column is on. Branches in the order the view first mentions them; col(id), runAt(id): the
     card's column and the run of its column */
  const snakeParts = (S, cards, col, runAt, seen) => { const part = O(), count = O(), held = (c, p) => (count[c] || O())[p] || 0, groups = new Map();
    cards.forEach(i => { const b = S.branch[i], k = b ? b.g : '\u0000' + i; groups.has(k) || groups.set(k, []); groups.get(k).push(i); });
    [...groups.values()].map(g => g.sort((a, b) => seen(a) - seen(b))).sort((a, b) => seen(a[0]) - seen(b[0])).forEach(g => { const b = S.branch[g[0]];
      let p; if (!b) p = runAt(g[0]) + 1; else if (b.cross) p = b.run + 1; else if (b.up) p = b.run;
      else { const out = b.run ? b.run + 1 : 0, inn = b.run ? b.run : 1; p = g.some(i => held(col(i), out) - held(col(i), inn) >= BRANCH_BALANCE) ? inn : out; }
      g.forEach(i => { part[i] = p; const c = count[col(i)] ||= O(); c[p] = (c[p] || 0) + 1; }); });
    return part; };
  // the cards (of ids) every line of which is a dependency
  const depCards = (edges, dep, ids) => { const own = edges.filter(e => e.from !== e.to), flow = own.filter(e => !dep(e));
    return ids.filter(i => own.some(e => e.from === i || e.to === i) && !flow.some(e => e.from === i || e.to === i)); };
  /* Semantic zones (section 7): in an arranged map view with a flow line, a card's zone is its own (the view's nodeOverrides
     over the card's), else, unless the view says zones: false, the map's default (section 7.2) for a card off the main flow
     (the main flow holds where the author drew it, but for its first card going first and its last going last): a person (its
     shape or kind) first, and a public card no line comes into; an external card last; a database, file or board card under.
     "flow" or none: ranked. id -> "first", "last" or "under"; bare: the card's own zones only */
  const ZONES = ['first', 'flow', 'last', 'under'], HOLD = '\u0003', UNDER = ['database', 'file', 'm-board'];
  const zonesOf = (vid, cards, bare = false) => { const v = V[vid] || {}, z = O(), T = ownLayout(vid), ZT = T && typeof T.zoneOf === 'function' ? T : null;
    if (!arranged(vid) || T && !flowT(vid) && !ZT) return z; // a typed type with neither flowRole nor zoneOf reads no zone
    const dep = depRule(v, flowT(vid)); if (!flowing(vid, dep)) return z;
    const lp = loopsOf(v, flowEdges(vid, v)), M = T ? typedMain(vid) : mapMain(vid, lp, dep), onMain = new Set(M ? M.cards : []);
    cards.forEach(i => { const n = nodeIn(i, vid); if (ZONES.includes(n.zone)) { if (n.zone !== 'flow') z[i] = n.zone; return; }
      if (v.zones === false || bare) return; const k = kindOf(n.kind, true), main = onMain.has(i);
      // a typed type's default (section 7.2): its zoneOf(node, model, view), held to the main flow as the map's
      if (T) { let d = null; if (ZT) try { d = ZT.zoneOf(n, D, v); } catch { d = null; }
        if (d === 'first' && (!main || M.cards[0] === i) || d === 'last' && (!main || M.cards.at(-1) === i) || d === 'under' && !main) z[i] = d; return; }
      if (shapeOf({ ...n, k }) === 'person' || k === 'm-public' && !lp.edges.some(e => e.to === i && e.from !== i)) { if (!main || M.cards[0] === i) z[i] = 'first'; }
      else if (k === 'external') { if (!main || M.cards.at(-1) === i) z[i] = 'last'; } else if (UNDER.includes(k) && !main) z[i] = 'under'; });
    return z; };
  // whether a view's zones come from the defaults at all: then bestFlow also lays it out without them, and keeps them only
  // when they draw no worse (a zone the card or the view's nodeOverrides gives always holds)
  const zoneDefaults = vid => { const ids = arrOf((V[vid] || {}).nodeIds); return Object.keys(zonesOf(vid, ids)).length !== Object.keys(zonesOf(vid, ids, true)).length; };
  /* A flow line into a first card from a card ranked after it, or out of a last card to one before it, runs against the
     reading way by design (section 7.1: a person called back by the system stays at the start): drawn as a line back */
  const zoneBack = (vid, pos) => { const v = V[vid] || {}, Z = zonesOf(vid, arrOf(v.nodeIds)), out = new Set(); if (!Object.keys(Z).length) return out;
    const dep = depRule(v), col = i => (pos[i] || [0])[0];
    flowEdges(vid, v).forEach(e => { if (e.from === e.to || dep(e) || col(e.to) >= col(e.from)) return;
      if (Z[e.to] === 'first' && Z[e.from] !== 'first' || Z[e.from] === 'last' && Z[e.to] !== 'last') out.add(e.from + '>' + e.to); });
    return out; };
  const zoneKeys = (vid, pos, keys) => { const z = zoneBack(vid, pos); return z.size ? new Set([...(keys || []), ...z]) : keys; };
  // ranks with zones (section 7.1): a first card a column before every flow rank, a last card a column after; flow: the cards
  // ranked by their lines. Writes into rank; none when no card is left in the flow (zones fall back to ranks, section 7.4)
  // links: [from, to] of the flow lines; two cards of one zone joined by one take a column each, ranked by those lines (audit 66:
  // a shopper and the storefront it uses, both first, were drawn in one cell)
  const zoneRanks = (flow, edge, rank, Z, links = []) => { if (!flow.length || !edge.length) return;
    const sub = O(); edge.forEach(x => { sub[x] = 0; }); const ls = links.filter(([a, b]) => a !== b && a in sub && b in sub && Z[a] === Z[b]);
    for (let it = 0; it < edge.length && ls.length; it++) ls.forEach(([a, b]) => { if (sub[b] < sub[a] + 1) sub[b] = sub[a] + 1; });
    const fs = edge.filter(x => Z[x] === 'first'), f = fs.length ? Math.max(...fs.map(x => sub[x])) + 1 : 0, last = Math.max(...flow.map(x => rank[x])) + 1 + f;
    flow.forEach(x => { rank[x] += f; }); edge.forEach(x => { rank[x] = Z[x] === 'first' ? sub[x] : last + sub[x]; }); };
  // the band under the flow (section 5.2): each such card below every row pos holds, in the column of the median of the cards
  // its lines join it to (the later of two middles), those already placed first; two in one column stack. flow(line): a line
  // that is not a dependency; an under card's flow lines (section 7) keep it past the columns they come from and short of those
  // they go to, where there is room, so they run the reading way
  const underBand = (cards, edges, pos, seen, flow = () => false) => { if (!cards.length) return;
    const top = Math.max(-1, ...Object.values(pos).map(p => p[1])) + 1, at = O(), left = [...cards].sort((a, b) => seen(a) - seen(b));
    for (let guard = 0; left.length && guard <= cards.length; guard++) for (let k = 0; k < left.length; k++) { const i = left[k];
      const cs = edges.filter(e => e.from !== e.to && (e.from === i || e.to === i)).map(e => pos[e.from === i ? e.to : e.from]).filter(Boolean).map(p => p[0]).sort((a, b) => a - b);
      if (!cs.length && guard < cards.length) continue; let c = cs.length ? cs[MEDIAN(cs.length)] : 0;
      c = reading(i, c, pos, Math.max(0, ...Object.values(pos).map(p => p[0])), flow, edges, false); // the clear column: blockPos's, one of the ways bestBlock tries
      pos[i] = [c, top + (at[c] = (at[c] ?? -1) + 1)]; left.splice(k--, 1); } };
  /* An under card's column (section 7): c, moved past the columns its flow lines come from and short of those they go to where
     a column of the view (or box) from 0 to last lies between, so they run the reading way. A store only written to went in its
     writer's column, its line straight down, which the route audit reads as right to left (the imported maps of
     bench/models/a8.json: Order API to Orders DB, Ride store to Ride queue); it goes a column on, under the row */
  const reading = (i, c, pos, last, flow, edges, clear = true) => { const two = new Set(), es = edges.filter(e => e.from !== e.to && flow(e));
    es.forEach(e => { if (es.some(o => o.from === e.to && o.to === e.from)) two.add(e); }); // a two-way line reads no way
    const end = to => es.filter(e => !two.has(e) && (to ? e.from === i : e.to === i)).map(e => pos[to ? e.to : e.from]).filter(Boolean).map(p => p[0]);
    const a = Math.max(0, ...end(false).map(x => x + 1)), b = Math.min(last, ...end(true).map(x => x - 1)); if (a <= b) c = Math.min(b, Math.max(a, c));
    // and in a column its lines come down into without passing a card: from a card of that column, each card under it there
    // (the band's own too) stands in its line's way (a store under two cards of one column took the upper one's line round
    // the whole view: parcels.puml's Tracker to Parcel store). The nearest column with fewer such cards, where there is one
    const ys = [...new Set(edges.filter(e => e.from !== e.to && (e.from === i || e.to === i)).map(e => e.from === i ? e.to : e.from))].filter(y => pos[y]);
    const pass = col => ys.reduce((n, y) => pos[y][0] !== col ? n : n + Object.keys(pos).filter(k => k !== y && k !== i && pos[k][0] === col && pos[k][1] > pos[y][1]).length, 0);
    let best = c, least = clear ? pass(c) : 0; if (!least) return c;
    const lo = a <= b ? a : 0, hi = a <= b ? b : last;
    for (let d = 1; d <= hi - lo; d++) for (const k of [c - d, c + d]) if (k >= lo && k <= hi) { const n = pass(k); if (n < least) { least = n; best = k; } }
    return best; };
  // a typed line that marks an exception (section 6.2), its branch above the main row: kind guard, or a decision's "no" (its label)
  const typedGuard = e => e.kind === 'guard' || /^\s*(no|false)\s*$/i.test(String(e.label ?? ''));
  const flipView = (vid, flip) => flip ? { ...V[vid], _flipped: true, edges: posEdges(V[vid] || {}).map(e => flip(e, D, laidView(vid)) ? { ...e, from: e.to, to: e.from } : e) } : V[vid];
  const flips = (vid, flip) => !!flip && posEdges(V[vid] || {}).some(e => flip(e, D, laidView(vid))); // a type's rankFlip turns a line of the view round
  function flowPos(vid, o = {}) {
    const v = flipView(vid, o.flip), dep = depOf(vid), M = !flips(vid, o.flip) && (ownLayout(vid) ? typedMain(vid) : mainOf(vid)), onMain = new Set(M ? M.cards : []);
    const lp = loopsOf(v), fwd = lp.edges.filter((e, k) => !lp.back.has(k) && e.from !== e.to && !dep(e));
    // cards with no line go in rows of their own under the view (#46), as wide as its columns; they stacked with the sources
    const all = (v.nodeIds || []).filter(i => N[i]), lined = new Set(lp.edges.filter(e => e.from !== e.to).flatMap(e => [e.from, e.to]));
    const loose = lined.size ? all.filter(i => !lined.has(i)) : [], dep0 = depCards(lp.edges, dep, all.filter(i => lined.has(i)));
    // zones (section 7): under cards join the band under the flow, first and last cards take a column of their own and no rank
    // from their lines; a view whose cards all have a zone ranks as without them (section 7.4)
    let Z = M || ownLayout(vid) ? zonesOf(vid, all.filter(i => lined.has(i)), o.bare) : O(); const isEdge = i => Z[i] === 'first' || Z[i] === 'last';
    if (!all.some(i => lined.has(i) && !Z[i] && !dep0.includes(i))) Z = O();
    const depOnly = [...dep0.filter(i => !isEdge(i)), ...all.filter(i => Z[i] === 'under' && !dep0.includes(i))], ids = all.filter(i => !loose.includes(i) && !depOnly.includes(i));
    const edge = ids.filter(isEdge), flowIds = ids.filter(i => !isEdge(i)), ranked = fwd.filter(e => flowIds.includes(e.from) && flowIds.includes(e.to));
    // a flow that passes an under card (a store a step writes and the next one reads) ranks the card it feeds past the one that
    // feeds it, as blockPos does: both took one column, on the main row (audit 66)
    fwd.forEach(e => { if (flowIds.includes(e.from) && depOnly.includes(e.to)) fwd.forEach(o => { if (o.from === e.to && o.to !== e.from && flowIds.includes(o.to)) ranked.push({ from: e.from, to: o.to }); }); });
    const rank = Object.create(null); flowIds.forEach(i => { rank[i] = 0; });
    for (let it = 0; it <= flowIds.length; it++) ranked.forEach(e => { if (rank[e.to] < rank[e.from] + 1) rank[e.to] = rank[e.from] + 1; });
    zoneRanks(flowIds, edge, rank, Z, fwd.map(e => [e.from, e.to]));
    const seen = id => { const k = lp.edges.findIndex(e => e.to === id || e.from === id); return k < 0 ? 999 : k; };
    const sink = i => isState(i) && !fwd.some(e => e.from === i); // state that leads nowhere sits along the bottom
    const pos = Object.create(null), links = fwd.map(e => [e.from, e.to]);
    // an arranged view's main cards anchored at row 0, each other card on its branch's side of them (section 6.2); the snake
    // (section 14) anchors a long flow's later runs at rows of their own through the same map
    const anchor = M ? byId(M.cards.filter(i => ids.includes(i)).map(i => [i, 0])) : null, holds = new Set(), guard = ownLayout(vid) ? typedGuard : e => wireKind(e, opts.kinds || v.kindsFromLabels) === 'guard';
    // the snake (section 14): a long main flow's runs on rows of their own, each card in the column its rank folds to
    const S = M && !flips(vid, o.flip) ? snakeOf(vid) : null;
    const turned = (cs, ls) => { if (!S) return ls; const k = O(); cs.forEach((c, j) => c.forEach(i => { k[i] = j; })); return ls.map(([a, b]) => k[a] > k[b] ? [b, a] : [a, b]); };
    const order = rk => { let ck = rk;
      if (S) { const F = foldOf(S, c => rk[c]); ck = O(); ids.forEach(i => { ck[i] = F.col(rk[i]); }); const lo = Math.min(...Object.values(ck)); ids.forEach(i => { ck[i] -= lo; });
        return snakeOrder(ck, i => F.run(rk[i])); }
      const cols = {}; ids.forEach(i => (cols[ck[i]] ||= []).push(i)); const deep = o.spans ? O() : null, side = M && sidesOf(flowIds, fwd, onMain, rk, seen, guard, deep);
      const ranks = Object.keys(cols).map(Number).sort((a, b) => a - b), mains = ranks.map(c => cols[c].filter(i => !sink(i)).sort((a, b) => seen(a) - seen(b)));
      // a column with no main card in it holds a place on the main row its cards keep clear of (a main line runs through it)
      // or, in a first or last column, the card with a line into the first main card or from the last one; the rest go to the
      // side of the branch they join, else above (the band under the flow takes the stores' dependency lines below)
      if (M) { const mr = M.cards.filter(i => i in rk).map(i => rk[i]), lo = Math.min(...mr), hi = Math.max(...mr), a = M.cards[0], z = M.cards.at(-1);
        const joins = i => fwd.some(e => Z[i] === 'first' ? e.from === i && e.to === a : Z[i] === 'last' && e.from === z && e.to === i);
        mains.forEach((m, k) => { const ends = m.filter(isEdge), mid = m.filter(i => onMain.has(i)); let at = mid.length ? mid : ends.filter(joins).slice(0, 1);
          if (!at.length && (ranks[k] > lo && ranks[k] < hi || ends.length)) { at = [HOLD + ranks[k]]; holds.add(at[0]); }
          at.forEach(i => { if (!onMain.has(i)) anchor[i] = 0; });
          const rest = ends.filter(i => !at.includes(i)), up = i => !fwd.some(e => (e.from === i || e.to === i) && side[e.from === i ? e.to : e.from] === 1);
          // the spans way's branches with others nested in their span: each held that many rows further from the main row
          const far = (t, list) => { if (!deep) return list; const l = list.slice().sort((x, y) => (deep[x] || 0) - (deep[y] || 0)); let r = 0;
            l.forEach(i => { r = Math.max(r + 1, (deep[i] || 0) + 1); if (deep[i]) anchor[i] = t * r; }); return t < 0 ? l.reverse() : l; };
          mains[k] = [...far(-1, m.filter(i => side[i] === -1)), ...rest.filter(up), ...at, ...rest.filter(i => !up(i)), ...far(1, m.filter(i => side[i] === 1))]; }); }
      untangle(mains, links, undefined, undefined, anchor); return { cols, ranks, mains }; }; // in reading order, unless another order crosses less (#53)
    /* The snake's columns, each split into parts (snakeParts) round its runs' rows: in each, from the top, the cards of part 0,
       the first run's card (or its first card, first; else the place its row holds where the run passes), the cards of part 1,
       the second run's, and so on. Run j's row is the row before's plus one and the most part-j cards a column holds. The
       lines are given to untangle and rowsFor from the left column to the right, so a run that reads back counts too. A card
       whose lines are all dependencies (a store) sits in the band under the first run it is joined to, in the column of the
       median of its cards (as underBand's): under a run but the last, the lines of the runs after it come up into it, where
       under the last run every line from an earlier run crossed the runs between */
    const mid = O();
    function snakeOrder(ck, runAt) { const cols = {}; ids.forEach(i => (cols[ck[i]] ||= []).push(i));
      const runOf = i => S.run[i] ?? (S.branch[i] ? S.branch[i].run : runAt(i));
      depOnly.forEach(i => { const ys = lp.edges.filter(e => e.from !== e.to && (e.from === i || e.to === i)).map(e => e.from === i ? e.to : e.from).filter(y => y in ck);
        if (!ys.length) return; const r = Math.min(...ys.map(runOf)), cs = ys.map(y => ck[y]).sort((a, b) => a - b); if (r < S.runs - 1) mid[i] = { c: cs[MEDIAN(cs.length)], p: r + 1 }; });
      const ranks = Object.keys(cols).map(Number).sort((a, b) => a - b), K = S.runs, span = [];
      M.cards.forEach(i => { if (!(i in ck)) return; const j = S.run[i], sp = span[j] ||= [Infinity, -Infinity]; sp[0] = Math.min(sp[0], ck[i]); sp[1] = Math.max(sp[1], ck[i]); });
      const a0 = M.cards[0], z0 = M.cards.at(-1), joins = i => fwd.some(e => Z[i] === 'first' ? e.from === i && e.to === a0 : Z[i] === 'last' && e.from === z0 && e.to === i);
      const free = flowIds.filter(i => !onMain.has(i) && !sink(i)), part = snakeParts(S, free, i => ck[i], i => runAt(i), seen), at = O(), most = [];
      const mains = ranks.map(c => { const m = cols[c].filter(i => !sink(i)).sort((a, b) => seen(a) - seen(b)), by = Array.from({ length: K + 1 }, () => []), row = [];
        m.filter(isEdge).forEach(i => { if (Z[i] === 'first' && S.run[a0] === 0 && joins(i) && !row[0]) row[0] = i; else if (Z[i] === 'last' && joins(i) && !row[K - 1]) row[K - 1] = i; else by[Z[i] === 'first' ? 0 : K].push(i); });
        m.filter(i => onMain.has(i)).forEach(i => { row[S.run[i]] = i; });
        depOnly.filter(i => mid[i] && mid[i].c === c).sort((a, b) => seen(a) - seen(b)).forEach(i => by[mid[i].p].push(i));
        m.filter(i => !onMain.has(i) && !isEdge(i)).forEach(i => by[part[i] ?? K].push(i));
        for (let j = 0; j < K; j++) if (!row[j] && span[j] && c > span[j][0] && c < span[j][1]) { row[j] = HOLD + j + '.' + c; holds.add(row[j]); }
        row.forEach((i, j) => { if (i) at[i] = j; }); by.forEach((l, p) => { most[p] = Math.max(most[p] || 0, l.length); });
        return by.flatMap((l, p) => [...l, ...(row[p] ? [row[p]] : [])]); });
      const rowOf = [0]; for (let j = 1; j < K; j++) rowOf[j] = rowOf[j - 1] + 1 + (most[j] || 0);
      Object.entries(at).forEach(([i, j]) => { anchor[i] = rowOf[j]; });
      untangle(mains, turned(mains, links), undefined, undefined, anchor); return { cols, ranks, mains }; }
    const { cols, ranks, mains } = order((o.pull && pullSources(flowIds, links, rank)) || rank);
    const row = o.packed && !anchor ? byId(mains.flatMap(m => m.map((i, r) => [i, r]))) : rowsFor(mains, turned(mains, fwd.filter(level).map(e => [e.from, e.to])), undefined, undefined, anchor);
    if (anchor) { const low = Math.min(0, ...Object.values(row)); if (low < 0) Object.keys(row).forEach(i => { row[i] -= low; }); } // a branch above: the main row moves down to make room
    const height = Math.max(0, ...Object.values(row)) + 1;
    Object.entries(cols).forEach(([c, list]) => {
      const main = mains[ranks.indexOf(+c)], st = list.filter(sink).sort((a, b) => seen(a) - seen(b));
      main.forEach(i => { if (!holds.has(i)) pos[i] = [+c, row[i]]; });
      st.forEach((i, r) => { pos[i] = [+c, height + r]; }); // state along the bottom, never above the flow
    });
    underBand(depOnly.filter(i => !mid[i]), lp.edges, pos, seen, e => !dep(e));
    const per = Math.max(2, Object.keys(cols).length), under = Math.max(...Object.values(pos).map(p => p[1])) + 1;
    loose.forEach((i, k) => { pos[i] = [k % per, under + Math.floor(k / per)]; });
    return pos;
  }

  function buildView(vid, opts = {}) { // a view's geometry and its picture
    const g = buildGeo(vid), v = V[vid], T = ownLayout(vid), L = T && T.draw && T.draw(g, { esc, r2, textW }); // its two layers only
    return { g, markup: svgOf(g, { title: labelOr(v.title, vid), subject: subjectOf(v), icons: D.icons, broken: brokenIn(vid), ...opts, ...(L && { under: L.under, over: L.over }) }) };
  }
  // the rules a view's lines break (#70), by model edge id: svgOf draws such a line rose, with a mark that names them
  let ruled = null;
  const brokenIn = vid => {
    if (!arrOf(D.rules).length) return null;
    const by = O(), title = id => { const r = D.rules.find(x => x && x.id === id); return String((r && labelOr(r.title, r.id)) ?? id); };
    (ruled ||= rules(D)).forEach(b => { if (b.view === vid) b.targets.forEach(t => { if (t.type === 'edge') t.ids.forEach(i => { const l = by[i] ||= []; if (!l.includes(title(b.rule))) l.push(title(b.rule)); }); }); });
    return Object.keys(by).length ? by : null;
  };
  const layoutCache = O(); // M3
  // the cards a card opens: its inner view's, else the count the host gives for one it has not loaded (opensCount)
  // a typed view's count is what it draws, as its pill, the views list and the search palette say (audit 39: a card that opens it
  // said 3, its pill 9): laid out once for it, which its first visit then takes (its memo); one that cannot be, its cards
  const drawsN = c => { try { return elementCount(V[c], buildGeo(c)) ?? (V[c].nodeIds || []).length; } catch { return (V[c].nodeIds || []).length; } };
  const kidN = O(), kidCount = (nid, vid) => { const c = childOf(nid, vid), k = c && c !== vid ? (ownLayout(c) ? (kidN[c] ??= drawsN(c)) : (V[c].nodeIds || []).length) : 0, n = Number(nodeIn(nid, vid).opensCount); // Number(), not +: a host's BigInt is a count too (audit 29)
    return k || (opensOf(nid, vid) && n > 0 ? Math.floor(n) : 0); };
  // a line's kind: the first one its edges name (#45); else a hook's line is a guard and a board's is state; else, only where
  // a legend says what the colours mean (the standalone page, or a view's kindsFromLabels), a guess from the label's words
  const wireKind = (e, words) => { const t = N[e.to] || {}, f = N[e.from] || {}, l = String(e.label || '');
    const named = (e.all || [e]).map(x => x.kind).find(k => WIRES.some(w => w[0] === k)); if (named) return named;
    if (f.kind === 'hook') return 'guard';
    if (t.kind === 'board' || f.kind === 'board' || words && /\b(reads?|writes? config|saves?|records?|appends?)\b/i.test(l)) return 'state';
    if (t.kind === 'hook' || words && /\b(trigger|fires|suggests?|offers?|requires|wires)/i.test(l)) return 'triggers';
    if (words && /\b(feeds?|hands? off|routes?|passes|returns|bounces|then)\b/i.test(l)) return 'feeds';
    return 'calls'; };
  /* The reading way of each line of a snake (section 14.2), for the route audit and the score: a line between two cards of one
     run reads that run's way ("right" for the first, "left" for the second, and so on), one from a run to a later one (the
     turn line, or a branch that joins two runs) "down". A card off the flow takes the run its branch joins. None on a view
     that does not snake, or for a line whose ends have no run */
  const dirOf = vid => { const S = snakeOf(vid); if (!S) return () => undefined;
    const at = i => S.run[i] ?? (S.branch[i] ? S.branch[i].run + (S.branch[i].cross ? .5 : 0) : null);
    return e => { const a = at(e.from), b = at(e.to); return a == null || b == null ? undefined : a === b ? (a % 2 ? 'left' : 'right') : a < b ? 'down' : undefined; }; };
  // pos: the cells, given, a main line that blockPos takes out of a box to the item under (or over) it, or back, comes into its
  // card at the top or bottom facing the card it leaves, so it turns once (two turns, by the sides, where the score counts each)
  function prepEdges(vid, edges, backKeys, pos) {
    const dep = depOf(vid), M = mainOf(vid), dir = dirOf(vid), par = {}, X = pos && M && EXITS[vid];
    const side = e => { const p = pos[e.from], q = pos[e.to]; return X.has(e.from + '>' + e.to) && e.toSide == null && p && q && p[0] < q[0] && p[1] !== q[1] ? (q[1] > p[1] ? 'top' : 'bottom') : undefined; }; // parallel edges between one pair read as one edge listing every relation
    const merged = edges.filter(e => { const k = e.from + '>' + e.to + ((V[vid] || {}).keepPairs ? '#' + e.id : ''), m = par[k]; if (!m) { par[k] = e; e.all = [e]; return true; } m.all.push(e); return false; })
      .map(e => e.all.length < 2 ? e : { ...e, label: (e.label || '') + ' +' + (e.all.length - 1), when: e.all.map(x => (x.step != null ? x.step + '. ' : '') + (x.label || '')).join('\n') });
    const out = merged.map(e => ({ ...e, back: !(V[vid] || {}).keepPairs && backKeys && backKeys.has(e.from + '>' + e.to) }));
    const pair = {}; // A→B plus B→A reads as one two-way edge
    return out.filter(e => { const r = !(V[vid] || {}).keepPairs && pair[e.to + '>' + e.from]; if (r) { r.both = true; r.back = false; r.all = [...(r.all || [r]), ...(e.all || [e])]; if (e.label && e.label !== r.label) r.label = (r.label ? r.label + ' / ' : '') + e.label;
      if (r.all.some(x => x.step != null)) r.when = r.all.map(x => (x.step != null ? x.step + '. ' : '') + (x.label || '')).join('\n'); else if (e.when) r.when = [r.when, e.when].filter(Boolean).join(' · '); return false; } pair[e.from + '>' + e.to] = e; return true; })
      .map(e => { const all = e.all || [e], subs = [...new Set(all.map(x => x.sublabel).filter(x => x != null && x !== '').map(String))];
        const d = !e.back && !e.both && !all.every(dep) ? dir(e) : undefined, ts = X && !e.back && !e.both ? side(e) : undefined;
        return { ...e, ...(all.every(dep) && { dep: true }), ...(d && { dir: d }), ...(ts && { toSide: ts }), mainLine: !!M && !e.both && M.keys.has(e.from + '>' + e.to) || undefined, wk: wireKind(e, opts.kinds || (V[vid] || {}).kindsFromLabels), weight: Math.max(...all.map(x => [2, 3].includes(x.weight) ? x.weight : 1)), sublabel: subs.join(' / ') || undefined, ...markOf(all), ...chOfAll(all) }; });
  }
  // the change a line that stands for several edges says in its title and key: the strongest of theirs, as markOf draws it
  // (audit 51: a pair drawn removed was named with the first edge's change, none)
  const chOfAll = all => { if (all.length < 2) return {}; const c = w => all.find(x => typeof x.change === 'string' && w.includes(x.change.toLowerCase()));
    const top = c(['removed']) || c(['added', 'new']); return top ? { change: top.change } : {}; };
  const condTag = l => { const m = /^(?:routes|on-ramp:?)\s+(\S+)$/i.exec(String(l || '').trim()); return m ? m[1] : null; }; // "routes bug" → a "bug" tag
  // quick: a candidate the layout searches below score and may drop, laid out once, as it was before 0.6.0 (no room for lines
  // with no route, no way round the cards for them, no warning)
  // a typed element's or line's change (diff's added, changed or removed; an author's planned), the view's own over the model's,
  // on what its type drew for it, which a type builds from the model and leaves out (audit 44: a removed class drawn as live)
  const CHANGES = ['added', 'new', 'changed', 'modified', 'removed', 'planned'], chOf = x => x && typeof x.change === 'string' && CHANGES.includes(x.change.toLowerCase()) ? x.change.toLowerCase() : null, CHG_IS = { added: ['added', 'new'], removed: ['removed'] };
  // what the view owns itself, by id: its own lines (a sequence's or timing's messages, a class view's own association), its
  // fragments and their operands; then every element's members (a region, a part, a port a type draws as its own shape or box).
  // Each the first of its id (audit 45: a removed message, fragment, package or region drawn as live)
  // A member of what came or went came or went with it (a removed composite state's regions)
  const ownCh = (lists, into = O()) => { const s = lists.flatMap(l => (Array.isArray(l) ? l : []).map(x => [x, null])), seen = new Set();
    for (let i = 0; i < s.length; i++) { const [x, up] = s[i]; if (!x || typeof x !== 'object' || seen.has(x)) continue; seen.add(x); const c = chOf(x) || up;
      if (typeof x.id === 'string' && !(x.id in into)) into[x.id] = c; if (Array.isArray(x.members)) x.members.forEach(m => s.push([m, c === 'changed' || c === 'modified' || c === 'planned' ? null : c])); }
    return into; };
  let memberCh; const memberOf = id => (memberCh ||= ownCh([nodes]))[id] || null;
  // the element a member (a state's region) is a member of, at any depth: the first of its id
  let memberTop; const topOf = id => { if (!memberTop) { memberTop = O(); const s = nodes.map(n => [n, n && n.id]);
    for (let i = 0; i < s.length; i++) { const [x, t] = s[i]; if (!x || typeof x !== 'object' || !Array.isArray(x.members)) continue;
      x.members.forEach(m => { if (m && typeof m === 'object' && typeof m.id === 'string' && !(m.id in memberTop)) { memberTop[m.id] = t; s.push([m, t]); } }); } }
    return memberTop[id] ?? null; };
  const put = (x, c) => { if (c) { x.change = c; MARKED.add(x); } else if (MARKED.has(x)) { delete x.change; MARKED.delete(x); } };
  // a timing view's constraints are its own too (audit 49)
  const ownLists = v => [v.edges, v.fragments, ...(v.timeline && typeof v.timeline === 'object' ? [v.timeline.constraints, v.timeline.changes] : [])]; // and its changes (audit 51: a removed lifeline's, drawn back)
  function marks(g, vid) { const v = V[vid] || {}, own = ownCh(ownLists(v)), ev = O(), lines = new Set();
    (D.edges || []).forEach(e => { if (e && typeof e.id === 'string') { lines.add(e.id); if (chOf(e)) ev[e.id] ??= chOf(e); } });
    // a shape a type draws for a model line (a communication view's message row) takes the line's change (audit 46)
    // a member drawn as its own box goes or comes with the element it is a member of, which the view alone took out or put in
    // (audit 58: a composite state taken out of the view, its regions drawn live inside it)
    const viaTop = id => { const t = topOf(id), c = t != null && N[t] ? chOf(nodeIn(t, vid)) : null; return came(c) || gone(c) ? c : null; };
    const lineCh = k => (k in own ? own[k] : ev[k]) || null, boxCh = id => (N[id] ? chOf(nodeIn(id, vid)) : id in own ? own[id] : (m => came(m) || gone(m) ? m : viaTop(id) || m)(memberOf(id) || ev[id] || null));
    const came = c => !!c && CHG_IS.added.includes(c), gone = c => !!c && CHG_IS.removed.includes(c), diffCh = c => came(c) || gone(c) || c === 'changed' || c === 'modified';
    // a shape a type draws for a member on another, <part>-><port> (no element id holds '->', model.md rule 5): removed with the
    // part it sits on or its own member, else added with either (audit 46: the ports on a removed or added part drawn live)
    // or changed with its own member, a port renamed or retyped (audit 47; a part's own change is the part's, not its ports')
    // A shape on a model element that went (a timing lane's state row, <lifeline>-><state>) is removed with it (audit 51)
    const onCh = id => { const s = id.split('->'); if (s.length < 2) return null; if (N[s[0]]) return gone(boxCh(s[0])) ? boxCh(s[0]) : null; const cs = s.map(x => (x ? boxCh(x) : null)), c = cs[cs.length - 1];
      return cs.find(gone) || cs.find(came) || (c === 'changed' || c === 'modified' ? 'changed' : null); };
    // what diff() worked out from the view laid out before and after (audit 47: view.diffMarks.marks, by shape id): a port a
    // retyped part gained or lost, a containment line that is new, and "none" for a shape drawn from what it reads, or for an
    // implied or derived line, that the change leaves as it was. It is read only where the type's own reading would mark it
    const dm = v.diffMarks && typeof v.diffMarks === 'object' && v.diffMarks.marks && typeof v.diffMarks.marks === 'object' && !Array.isArray(v.diffMarks.marks) ? v.diffMarks.marks : null;
    const dg = v.diffMarks && typeof v.diffMarks === 'object' && Array.isArray(v.diffMarks.gone) ? new Set(v.diffMarks.gone.filter(x => x && typeof x === 'object' && typeof x.id === 'string').map(x => x.id)) : null; // a ghost the type drew back: removed
    const hint = (k, c) => { if (!dm || typeof k !== 'string' || !Object.hasOwn(dm, k)) return c; const h = dm[k];
      return h === 'none' ? null : h === 'added' || h === 'removed' || h === 'changed' ? h : c; };
    // what a type draws from elements or lines it does not draw itself (x.reads: their ids): a container instance drawn as its
    // container, an implied line through a hidden owner, an information flow's conveyed items (audit 46)
    // read in the view the shape draws (x.readsIn: an inline interaction's sequence view), its own lines and its overrides
    // there (audit 49: a message of that view's own relabelled, added or hidden marked nothing)
    const ownIn = O(), boxIn = (id, w) => { if (w === vid || !V[w]) return boxCh(id); if (N[id]) return chOf(nodeIn(id, w));
      const o = ownIn[w] ||= ownCh(ownLists(V[w])); return id in o ? o[id] : memberOf(id) || ev[id] || null; };
    const readsView = (x, r) => typeof x.readsIn === 'string' ? x.readsIn : x.readsIn && typeof x.readsIn === 'object' && !Array.isArray(x.readsIn) && Object.hasOwn(x.readsIn, r) && typeof x.readsIn[r] === 'string' ? x.readsIn[r] : vid;
    const readsCh = x => Array.isArray(x.reads) && x.reads.some(r => typeof r === 'string' && diffCh(boxIn(r, readsView(x, r)))) ? 'changed' : null;
    (g.nodes || []).forEach(n => { if (!n || typeof n.id !== 'string') return;
      if (N[n.id]) { const c = chOf(nodeIn(n.id, vid)) || hint(n.id, readsCh(n)); if (c) n.change = c; else delete n.change; } else put(n, boxCh(n.id) || hint(n.id, onCh(n.id) || readsCh(n))); });
    // a box a type draws for an element (a package, a node, a boundary, a group, a composite state and its regions), as a shape
    (g.families || []).forEach(f => { if (f && typeof f.id === 'string') put(f, boxCh(f.id) || hint(f.id, readsCh(f))); });
    // a line drawn for others (a C4 implied relationship): added or removed when all it stands for were, else changed when any
    // was; an author's planned is no change of the line's (audit 46: drawn as edited)
    const implied = l => { const cs = l.map(k => (typeof k === 'string' ? lineCh(k) : null)).map(c => (diffCh(c) ? c : null)); if (!cs.some(Boolean)) return null;
      const all = w => cs.every(c => c && CHG_IS[w].includes(c)); return all('added') ? 'added' : all('removed') ? 'removed' : 'changed'; };
    // a line a type derives from its ends (a SysML containment line, <owner>-><child>), no model line's: with an end that came or went
    const endCh = new Map([...(g.nodes || []), ...(g.families || [])].filter(x => x && typeof x.id === 'string').map(x => [x.id, x.change || null]));
    const derived = e => { const a = endCh.get(e.from), b = endCh.get(e.to); return gone(a) || gone(b) ? 'removed' : came(a) || came(b) ? 'added' : null; };
    const tieDerived = e => { const a = endCh.get(e.to), b = typeof e.tie === 'string' ? edgeCh.get(e.tie) : null; return gone(a) || gone(b) ? 'removed' : came(a) || came(b) ? 'added' : null; };
    // a line diff() marked changed (its label edited) that goes with a card the view no longer shows, or comes with one it now
    // shows, or with the view itself: removed (added), as on a map view (audit 56: drawn live, amber, to the card's ghost)
    const gw = k => { const h = dm && Object.hasOwn(dm, k) ? dm[k] : null, c = lineCh(k); return (h === 'removed' || h === 'added') && (c === 'changed' || c === 'modified') ? h : c; };
    const edgeCh = new Map();
    const putEdge = (e, drv) => { const k = e && (e._id ?? e.id); if (typeof k !== 'string') return;
      const c = gw(k) || (dg && dg.has(k) && !lines.has(k) && !(k in own) ? 'removed' : null) || hint(k, (Array.isArray(e.implied) ? implied(e.implied) : !lines.has(k) && !(k in own) ? drv(e, k) : null) || readsCh(e));
      if (c) e.change = c; else delete e.change;
      edgeCh.set(k, c || null); };
    (g.edges || []).forEach(e => { if (e && e.type !== 'tie.AssociationClass') putEdge(e, (x, k) => (k.includes('->') ? derived(x) : null)); });
    (g.edges || []).forEach(e => { if (e && e.type === 'tie.AssociationClass') putEdge(e, tieDerived); });
    return g; }
  /* ---------- a layout that stays put across edits (docs/diagrams/notes/layout-flow.md section 8) ----------
     opts.base: the model before an edit. A card of a view that did not change (on the view in both models, in the same box,
     none of its flow lines added, removed or turned round) is a soft pin at the cell the base's layout gave it, and fillLayout
     places the other cards round the soft pins as it places unpinned cards. A real pin wins: its card takes it, and the card
     a soft pin would hold on its cell is placed afresh. The stable layout is drawn unless it has more hard issues than the
     fresh one, or section 4's score (guardScore, the cards each moves counted) scores it worse by more than STABLE_SLACK
     labels; then the fresh one is. Soft pins live
     in this context only, never in the model. A hub view keeps its lanes, columns and order (keepHub), as after an update */
  let baseCx; const baseOf = () => { if (baseCx === undefined) { baseCx = null;
    if (opts.base && typeof opts.base === 'object' && !Array.isArray(opts.base)) try { baseCx = held(() => mapContext(opts.base, { measure: M, kinds: opts.kinds }))[0]; } catch { baseCx = null; } } return baseCx; };
  const basePlain = (vid, or) => { const B = baseOf(); try { return B && typeof B.plainOf === 'function' ? held(() => B.plainOf(vid))[0] || false : or; } catch { return or; } };
  const basePlan = vid => { const B = baseOf(); if (!B || !B.V[vid] || ownLayout(vid)) return null; try { const p = held(() => B.planOf(vid))[0]; return p && p.hub ? p : null; } catch { return null; } };
  // the cells a view's cards take (its pins and the layout round them), null for a view not laid out on cells (a hub, a type
  // that ranks its own cards or takes no pins); the box a card is drawn in; a card's flow lines by their ends
  function cellsOf(vid) { const v = V[vid], T = v && ownLayout(vid); if (!v) return null;
    if (T) return typedWay(vid), T.layout.pins === false || T.layout.rank === false ? null : v.layout ? fillTyped(vid, v.layout) : (layoutCache[vid] ||= autoPos(vid));
    return planOf(vid).hub ? null : v.layout ? fillLayout(vid, v.layout) : (layoutCache[vid] ||= autoPos(vid)); }
  const homeOf = (vid, id) => { const bx = ownLayout(vid) ? boxesOf(vid) : arrOf(V[vid].containers).filter(b => b && b.id != null), b = bx.filter(x => x.id !== id && arrOf(x.nodeIds).includes(id)).pop(); return b ? b.id : null; };
  // a card's flow lines by their ends, for every card of a view in one pass over its lines (once per card was cards x lines, audit cf1)
  // kept while what viewEdges reads is the same (an unfold sets a view's edges)
  const flowCache = O();
  const flowKeys = (vid, id) => { const v = V[vid], E = D.edges || [], Nn = D.nodes || [], at = [v, v.edges, v.nodeIds, v.nodes, v.containers, E, E.length, Nn, Nn.length]; let c = flowCache[vid];
    if (!c || c.at.some((x, i) => x !== at[i])) { const m = new Map(), add = (k, e) => { let a = m.get(k); if (!a) m.set(k, a = []); a.push(e.from + '\u0000' + e.to); };
      posEdges(v).forEach(e => { if (e.flow === 'dep' || e.from === e.to) return; add(e.from, e); add(e.to, e); }); c = flowCache[vid] = { at, m }; }
    return [...(c.m.get(id) || [])].sort().join('\u0001'); };
  const softCache = O(), stableAt = O(), picked = O();
  function softOf(vid) { if (Object.hasOwn(softCache, vid)) return softCache[vid]; softCache[vid] = null;
    const B = baseOf(), v = V[vid], w = B && B.V[vid];
    if (!w || (v.diagram || 'map') !== (w.diagram || 'map') || (!ownLayout(vid) && planOf(vid).hub)) return null;
    let cells = null; try { cells = held(() => B.cellsOf(vid))[0]; } catch { cells = null; } if (!cells) return null;
    const was = new Set(arrOf(w.nodeIds)), real = v.layout && typeof v.layout === 'object' ? onGrid(vid, v.layout) : O(), pins = Object.values(real).filter(Array.isArray), S = O();
    arrOf(v.nodeIds).forEach(id => { const c = cells[id]; if (!N[id] || !was.has(id) || Array.isArray(real[id]) || !Array.isArray(c) || Object.hasOwn(S, id)) return;
      if (homeOf(vid, id) !== B.homeOf(vid, id) || flowKeys(vid, id) !== B.flowKeys(vid, id)) return;
      if (pins.some(p => p[0] === c[0] && Math.abs(p[1] - c[1]) < 1)) return; // a real pin on its cell
      S[id] = [c[0], c[1]]; });
    // a changed card that was on the view starts from its cell there, a new one from its fresh slot
    const from = O(); arrOf(v.nodeIds).forEach(id => { if (N[id] && was.has(id) && !S[id] && Array.isArray(cells[id])) from[id] = cells[id]; }); startAt[vid] = from;
    return (softCache[vid] = Object.keys(S).length ? S : null); }
  // the cells with the soft pins: the view's real pins over them, the other cards placed round both, three ways: a changed
  // card from its cell in the base; from its slot in the fresh layout (pos: an added line whose ends stay put can run back, or a
  // new card start on a cell the soft pins hold); and from that slot moved as most unchanged cards moved between the fresh layout
  // and the base, kept there when it is free (a card added after the last of a snake's row that runs back moves every column of
  // the fresh one by one: the new card goes a column past it instead, where boxFit, which reads every line left to right, would
  // not put it). The ways that differ from each other and from the fresh cells
  const startAt = O(), stablePos = (vid, S, typed, pos) => stableAt[vid] ||= (() => { const L = { ...S, ...(V[vid].layout && typeof V[vid].layout === 'object' ? V[vid].layout : {}) };
    const n = O(); Object.keys(S).forEach(i => { if (Array.isArray(pos[i])) { const k = (S[i][0] - pos[i][0]) + ',' + (S[i][1] - pos[i][1]); n[k] = (n[k] || 0) + 1; } });
    const [dc, dr] = (Object.keys(n).sort((a, b) => n[b] - n[a])[0] || '0,0').split(',').map(Number), shifted = O(); Object.keys(pos).forEach(i => { if (Array.isArray(pos[i])) shifted[i] = [pos[i][0] + dc, pos[i][1] + dr]; });
    const ways = [() => Object.assign(O(), pos, startAt[vid]), () => pos, () => shifted].map((f, k) => fillLayout(vid, L, typed, f, k === 2)), out = [];
    ways.forEach(p => { if (!sameCells(vid, p, pos) && !out.some(q => sameCells(vid, p, q))) out.push(p); }); return out; })();
  const sameCells = (vid, a, b) => (V[vid].nodeIds || []).every(i => { const p = a[i], q = b[i]; return Array.isArray(p) ? Array.isArray(q) && p[0] === q[0] && p[1] === q[1] : !Array.isArray(q); });
  // hard issues as the quality score counts them (src/layout/score.js, which no host loads): lines through cards or on another
  // line, cards or boxes over each other, a box over what it does not hold
  const hardOf = g => { const A = routeAudit(g, ''), n = re => A.filter(m => re.test(m)).length;
    return n(/ share a line$/) + n(/ which it does not hold$/) + n(/^: families .* overlap$/) + overlapIssues(g, '').length + throughIssues(g.map ? { ...g, map: false } : g, '').length; };
  /* the quality score of section 4.1 for the stability guard (src/layout/score.js holds the bench's copy, which no host
     loads; tests/stable-layout.test.mjs holds the two to one number): hard issues, crossings, lines through a box holding neither
     end (D17), labels, flow lines read backwards,
     the main flow off its row, length, corners and area, with STABLE_WEIGHTS (bench/score-weights.json's values), plus the
     moved weight times the share of the view's unchanged cards the layout takes off their cells */
  const FLOWISH = new Set(['map', 'flowchart', 'uml.activity', 'dfd', 'bpmn', 'aws', 'gcp', 'azure']);
  function guardScore(vid, g, share = 0) {
    const W = STABLE_WEIGHTS, v = V[vid], d = v.diagram || 'map', A = routeAudit(g, ''), n = re => A.filter(m => re.test(m)).length;
    const hard = n(/ share a line$/) + n(/ which it does not hold$/) + n(/^: families .* overlap$/) + overlapIssues(g, '').length + throughIssues(g.map ? { ...g, map: false } : g, '').length;
    const labels = n(/^: label .* lies on edge /) + n(/^: label .* sits on the border of family /) + n(/^: name tag .* lies on edge /) + leaveIssues(g, '').length - (g.notDrawn || []).length;
    const lines = [...arrOf(v.edges).filter(x => x && typeof x === 'object'), ...arrOf(D.edges)];
    const lineOf = e => { const ids = [...new Set((e.all || [e]).map(x => x._id).filter(Boolean))]; for (const id of ids) { const m = lines.find(x => x.id === id); if (m) return m; } return lines.find(x => x.from === e.from && x.to === e.to) || null; };
    const role = e => { const m = lineOf(e); if (m && ['main', 'branch', 'dep'].includes(m.flow)) return m.flow; if (['main', 'branch', 'dep'].includes(e.flow)) return e.flow; if (e.dep) return 'dep';
      const k = e.wk || (m && m.kind); return d === 'map' && (k === 'state' || k === 'guard') ? 'dep' : 'branch'; };
    const turns = P => { let c = 0; for (let i = 1; i + 1 < P.length; i++) { const a = P[i - 1], b = P[i], q = P[i + 1]; if ((b[0] - a[0]) * (q[1] - b[1]) - (b[1] - a[1]) * (q[0] - b[0]) !== 0) c++; } return c; };
    const byNode = g.byId || Object.fromEntries(g.nodes.map(x => [x.id, x])), down = !!g.down, at = x => down ? x.x + x.w / 2 : x.y + x.h / 2, along = x => down ? x.y + x.h / 2 : x.x + x.w / 2;
    // the main flow: the lines the layout drew as it (mainLine), else those marked flow "main"; its cards along them
    const drawnMain = g.edges.some(e => e.mainLine), mainL = g.edges.filter(e => !e.back && (drawnMain ? e.mainLine : role(e) === 'main'));
    let cards = null; if (mainL.length) { const next = new Map(), into = new Set(); mainL.forEach(e => { if (!next.has(e.from)) next.set(e.from, e.to); into.add(e.to); });
      const first = mainL.map(e => e.from).find(id => !into.has(id)) ?? mainL[0].from, seen = new Set([first]); cards = [first];
      for (let id = next.get(first); id != null && !seen.has(id); id = next.get(id)) { cards.push(id); seen.add(id); }
      mainL.forEach(e => [e.from, e.to].forEach(id => { if (!seen.has(id)) { seen.add(id); cards.push(id); } })); }
    let straight = 0; if (cards) { const rows = new Map(); cards.map(id => byNode[id]).filter(Boolean).forEach(x => { const r = x.run ?? 0; rows.has(r) || rows.set(r, new Set()); rows.get(r).add(Math.round(at(x))); });
      straight = [...rows.values()].reduce((a, r) => a + 2 * Math.max(0, r.size - 1), 0) + mainL.filter(e => e.dir !== 'down').reduce((a, e) => a + turns(e.pts), 0); }
    let reverse = 0; if (FLOWISH.has(d) || d.startsWith('c4.')) { const k = down ? 1 : 0, against = (e, p, q) => e.dir === 'left' ? q[k] - p[k] > 8 : e.dir === 'down' ? p[1 - k] - q[1 - k] > 8 : p[k] - q[k] > 8;
      reverse = g.edges.filter(e => !e.back && role(e) !== 'dep' && e.pts.some((q, i) => i && against(e, e.pts[i - 1], q))).length;
      if (cards) for (let i = 1; i < cards.length; i++) { const a = byNode[cards[i - 1]], b = byNode[cards[i]]; if (!a || !b) continue; const ra = a.run ?? 0, rb = b.run ?? 0;
        if (ra !== rb ? at(b) <= at(a) : ra % 2 ? along(b) >= along(a) : along(b) <= along(a)) reverse++; } }
    const length = g.edges.reduce((a, e) => a + e.pts.slice(1).reduce((s, p, i) => s + Math.abs(p[0] - e.pts[i][0]) + Math.abs(p[1] - e.pts[i][1]), 0), 0), points = g.edges.reduce((a, e) => a + e.pts.length, 0);
    return W.hard * hard + W.cross * n(/ cross$/) + W.through * (throughBoxes(g, d) || 0) + W.labels * labels + W.reverse * reverse + W.straight * straight + W.moved * share + W.length * length + W.points * points + W.area * g.bounds.w * g.bounds.h; }
  // the share of the soft-pinned cards (the view's unchanged ones) that cells pos takes off their cells in the base
  const offShare = (S, pos) => { const ids = Object.keys(S); return ids.length ? ids.filter(i => !Array.isArray(pos[i]) || pos[i][0] !== S[i][0] || pos[i][1] !== S[i][1]).length / ids.length : 0; };
  // the stable layout g1 (cells p1) is kept over the fresh one g0 (cells p0) unless it has more hard issues, or its score with
  // the cards each moves counted scores worse by more than STABLE_SLACK labels: a fresh layout that moves unchanged cards pays
  // for them as the edit corpus's score does (section 8.2)
  const keepStable = (vid, S, g0, p0, g1, p1) => { try { return hardOf(g1) <= hardOf(g0) && guardScore(vid, g1, offShare(S, p1)) <= guardScore(vid, g0, offShare(S, p0)) + STABLE_SLACK * STABLE_WEIGHTS.labels; } catch { return false; } };
  function buildGeo(vid, override, repair = (V[vid] || {}).repair !== false, quick = false) { // a view's repair: false turns port repair off
    const v = V[vid], ids = (v.nodeIds || []).filter(i => N[i]), T = ownLayout(vid);
    if (T) { // the type's layout (registry.js), in the host's measure (R2)
      const L = T.layout, memo = memos[vid] ||= {}, k = !override && L.key ? L.key(D, v) : null;
      if (k != null && memo.runKey === k) return marks(memo.runGeo, vid);
      if (!override) typedWay(vid); // its way (arranged or ranked) before its cells: they follow it
      const pos = override || (L.pins === false ? {} : L.rank === false ? onGrid(vid, v.layout || {}) : v.layout ? fillTyped(vid, v.layout) : (layoutCache[vid] ||= autoPos(vid))); // pins: false, no ranking either (notes/stage-3.md Q9)
      // an arranged view of a type that reads the flow: its main and dependency lines, by model line id, for layoutTyped (memo.flow)
      const FL = flowT(vid) && arranged(vid) ? flowMarks(vid) : null; if (FL) memo.flow = FL; else delete memo.flow;
      const lv = laidView(vid), run = (pos, memo) => { if (FL) memo.flow = FL; return L.run ? L.run(D, lv, { measure: M, pos, memo }) : L({ model: D, view: lv, pos, memo }); };
      let g; // a pinned view's warnings held back: pinsClear may drop the layout that gave them, and only the one kept says its own (audit 59)
      if (!override && v.layout && L.pins !== false) { let said; [g, said] = held(() => run(pos, memo)); [g, said] = pinsClear(vid, v, L, g, memo, said, run); said.forEach(warn); } else g = run(pos, memo);
      // the request/reply port swap (layered.js) is judged inside a pass; the later passes and the type's own steps can undo
      // it, so a view that kept one is laid out once more without it, and that kept when it has fewer issues (audit 15).
      // ponytail: a layout more, so only up to 30 cards (as bestFlow); a larger view keeps the swap as the pass judged it
      if (memo.rr && (memo.rr = false, (g.nodes || []).length <= 30)) { const m2 = { noSwap: true, ...(FL && { flow: FL }) }, g2 = L.run ? L.run(D, lv, { measure: M, pos, memo: m2 }) : L({ model: D, view: lv, pos, memo: m2 });
        // a line on another or along a border counts before crossings (audit 38: the try without the swap, one shared line for
        // four crossings, was kept)
        const said = h => { const is = routeAudit(h, ''); return [g.nested || g2.nested ? is.filter(s => !/ cross$/.test(s)).length : 0, is.length]; }, a = said(g2), b = said(g);
        if (a[0] < b[0] || (a[0] === b[0] && a[1] < b[1])) { g = g2; Object.assign(memo, { key: m2.key, g: m2.g, dg: m2.dg }); } }
      // against a base (opts.base): the cards that did not change at their cells there, kept when it draws no worse
      const S = !override && L.pins !== false && L.rank !== false ? softOf(vid) : null;
      if (S) { let b = null; stablePos(vid, S, true, pos).forEach(p1 => { const m1 = {}, [g1, w1] = held(() => run(p1, m1)), s = guardScore(vid, g1, offShare(S, p1)); if (!b || s < b.s) b = { p1, m1, g1, w1, s }; });
        if (b && keepStable(vid, S, g, pos, b.g1, b.p1)) { g = b.g1; Object.keys(memo).forEach(x => { delete memo[x]; }); Object.assign(memo, b.m1); b.w1.forEach(warn); } }
      // an arranged view of a type that reads the flow (section 12 step 10): its dependency lines (dep, which check() lets run
      // either way, as a map's) and its main flow's (mainLine, which the score reads), by the model line each stands for
      if (FL) (g.edges || []).forEach(e => { const k = e._id ?? e.id; if (FL.dep.has(k)) e.dep = true; if (FL.main.has(k)) e.mainLine = true; });
      // an element that opens a view says which in its name, as a map card does, unless its type's name says so already
      // (saysOpens; a typed node draws no ⤢ mark: notes/stage-4.md)
      (g.nodes || []).forEach(n => { const o = N[n.id] && opensOf(n.id, vid); if (!o || n.saysOpens) return;
        // a name that ends a sentence (a C4 description) drops its period before the suffix: never ".," (audit 52)
        n.opensTo = String(labelOr((V[o] || {}).title, o)); const t = a => `${unstop(a)}, opens ${n.opensTo}`; if (n.aria) n.aria = t(String(n.aria)); if (typeof n.ariaOwn === 'string' && n.ariaOwn) n.ariaOwn = t(n.ariaOwn); });
      if (k != null) Object.assign(memo, { runKey: k, runGeo: g });
      return marks(g, vid);
    }
    const edges = viewEdges(v, true).map(e => ({ ...e }));
    if (v.render === 'sequence') { const k = runSteps(edges); edges.forEach((e, i) => { e.step = k[i]; }); } // a removed line: no step (audit 55)
    const P = planCache[vid] || { flow: true, backKeys: loopsOf(v).keys, steps: O() };
    if (!override && P.hub) return hubGeo(vid, P, edges, repair, quick);
    const pos = override || (v.layout ? fillLayout(vid, v.layout) : (layoutCache[vid] ||= autoPos(vid)));
    const ready = drawn[vid]; delete drawn[vid];
    // the soft pins are the base's cells, laid out with its main flow: a boxed arranged view's bestBlock may have taken the plain
    // one there (plainMain) and not here, or the other way, and the pins then sat off this one's main row
    const S = !override && !quick ? softOf(vid) : null, fresh = plainMain.get(vid) || false, bp = S ? basePlain(vid, fresh) : fresh;
    setPlain(vid, bp); const mine = S ? stablePos(vid, S, false, pos) : [], key = repair ? 1 : 0, was = picked[vid] && picked[vid][key];
    // a stable layout chosen before in this context is laid out alone; else the fresh one, and the best stable one beside it
    if (mine.length && was) return geoAt(was);
    setPlain(vid, fresh);
    const g0 = ready && !override && ready.pos === pos && repair === (v.repair !== false) && !quick ? ready.g : geoAt(pos);
    if (!mine.length || was === false) return g0;
    setPlain(vid, bp); let b = null; mine.forEach(p1 => { const g1 = geoAt(p1), s = guardScore(vid, g1, offShare(S, p1)); if (!b || s < b.s) b = { p1, g1, s }; });
    const keep = keepStable(vid, S, g0, pos, b.g1, b.p1); (picked[vid] ||= [])[key] = keep ? b.p1 : false;
    setPlain(vid, keep ? bp : fresh);
    return keep ? b.g1 : g0;
    function geoAt(pos) {
    const mainSteps = v.mainSteps || v.render === 'process';
    const stepIds = v.stepIds || ids;
    const S = snakeOf(vid); // a snake's main cards say their run (section 14.2)
    const dg = { nodeH: mainSteps ? 82 : v.subAndChips ? 80 : 64, subAndChips: !!v.subAndChips, mainSteps, containers: v.containers, nodes: ids.map(i => { const n = nodeIn(i, vid), step = mainSteps && stepIds.includes(i); return { ...n, ...(S && S.run[i] != null && { run: S.run[i] }), sub: n.sub || n.sublabel, emphasis: !!step || !!n.emphasis, step: step ? stepIds.indexOf(i) + 1 : (v.cardSteps || O())[i] || null, verbs: step ? [] : n.verbs, kids: kidCount(i, vid), opens: !!opensOf(i, vid), col: (pos[i] || [0, 0])[0], row: (pos[i] || [0, 0])[1] }; }),
      edges: prepEdges(vid, edges, zoneKeys(vid, pos, P.backKeys), pos) };
    dg.authors = D.authors; dg.fan = !scouting; dg.repair = repair; dg.intake = v.intake; dg.tour = v.tour; dg.gap = v.gap; dg.rgap = v.rgap; dg.quick = quick;
    return layoutGraph(dg, true);
    }
  }
  /* a typed view whose pins, as drawn, leave a box over a card it does not hold, two boxes over each other or two cards over each
     other (settlePins goes by cells, and a tall row reaches over the half row after it: audit 58, the profile example's Order
     one column down, its package box over the profile beside it): a pin moves to a cell round it, nearest first, a pin of what
     they meet before the others (a pin moves cards with none too), until none is left (12 layouts at most), the fewest kept. ponytail: a cell model that knows each row's reach */
  function pinsClear(vid, v, L, g, memo, said, run) { // said: what the layout g warned of; returns [the layout kept, what it warned of]
    // and a line of a pinned card on another (check()'s share a line), counted after the boxes (audit 60: laid out down, the SysML
    // internal block gallery's battery stepped a column on, its bus to the controller fanned on the track a line out of the
    // controller's same side takes from its port, and the two shared a line)
    // (a pin of a card the view draws though its nodeIds do not list it: an internal block's part, under its block)
    const ids = v.nodeIds || [], pinned = [...ids, ...Object.keys(v.layout).filter(i => !ids.includes(i) && (g.byId || {})[i])].filter(i => Object.hasOwn(v.layout, i) && Array.isArray(v.layout[i])), share = (h, ids) => { const own = new Set(ids);
      return routeAudit(h, '', new Set((h.edges || []).filter(e => own.has(e.from) || own.has(e.to)))).filter(s => / share a line$/.test(s)).length; };
    // and what else check() says of the picture but crossings (a line along a box's border or across its title, a label on a line or
    // with no room, a line through a card), past what the view says with no pin (audit 61: a region's initial pseudostate dragged
    // right of its composite, its line through the region's title and along its border; one Alt + arrow on a gallery card, a label
    // then not drawn). All of those weigh less than one shared line of a pinned card
    const soft = h => [...routeAudit(h, ''), ...throughIssues(h, ''), ...leaveIssues(h, '')].filter(s => !/ cross$/.test(s)).length;
    let base = null; const over = h => { const k = soft(h); if (!k) return 0; if (base == null) { const [b] = held(() => run(L.rank === false ? {} : (layoutCache[vid] ||= autoPos(vid)), {})); base = soft(b); } return Math.min(99, Math.max(0, k - base)); };
    const score = h => 100 * (1000 * boxClash(h).size + share(h, pinned)) + over(h);
    const met = boxClash(g), n0 = 100 * (1000 * met.size + share(g, pinned)) + over(g); if (!n0) return [g, said];
    pinned.forEach(i => { if (share(g, [i])) met.add(i); });
    // a pinned card a line of which (or which itself) check() names past those: met too
    if (n0 % 100) { const a1 = [], a2 = [], ps = [...routeAudit(g, '', null, a1).map((s, k) => [s, a1[k]]), ...throughIssues(g, '', a2).map((s, k) => [s, a2[k]])];
      ps.forEach(([s, a]) => { if (!/ cross$/.test(s)) (a || []).forEach(x => { if (x) [x.id, x.from, x.to].forEach(i => { if (pinned.includes(i)) met.add(i); }); }); });
      (g.edges || []).forEach(e => { if ((e.label || e.step != null) && !e.lbl) [e.from, e.to].forEach(i => { if (pinned.includes(i)) met.add(i); }); }); }
    const fam = O(), homes = O(); (g.families || []).forEach(f => { fam[f.id] = f; arrOf(f.nodeIds).forEach(i => { (homes[i] ||= []).push(f.id); }); });
    const hit = i => { if (met.has(i)) return true; const st = [...(homes[i] || [])]; for (let k = 0; st.length && k <= 4096; k++) { const f = st.pop(); if (met.has(f)) return true; if (fam[f] && fam[f].parent != null) st.push(fam[f].parent); } return false; };
    const all = [...pinned].reverse(), pins = [...all.filter(hit), ...all.filter(i => !hit(i))]; // what they meet first, then the rest, last first
    if (!pins.length) return [g, said];
    // a picture with nothing but what weighs less than a box over another or a shared line never settles a pin one step from the
    // cell its card takes with no pin of its own (Alt + an arrow on a card with none) back on that cell, nor short of the pin on
    // the way from it; beside it or past it is kept (audit 62: Alt + Right on the AWS view's CDN, a label then on a group's border,
    // drew the card back where it was, and a row down at best: the model held the pin, and each further Alt + Right wrote it again)
    const fr = O(), cell = (h, i) => { const n = (h.byId || {})[i] || (h.nodes || []).find(x => x.id === i); return n && Number.isFinite(n.col) ? [n.col, n.row] : null; };
    const freeOf = i => { if (!Object.hasOwn(fr, i)) { const L2 = { ...v.layout }; delete L2[i]; const q = (L.rank === false ? onGrid(vid, L2) : fillTyped(vid, L2))[i]; fr[i] = Array.isArray(q) ? q : null; } return fr[i]; };
    const back = (h, ids) => n0 < 100 && ids.some(i => { const p = v.layout[i], f = Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]) ? freeOf(i) : null, q = f && cell(h, i);
      if (!q) return false; const d = [p[0] - f[0], p[1] - f[1]], k = Math.abs(d[0]) + Math.abs(d[1]); return k > .01 && k <= 1.01 && (q[0] - f[0]) * d[0] + (q[1] - f[1]) * d[1] < k * k - .01; });
    let best = { g, n: n0, memo: null, said }, left = 12; const seen = new Set();
    for (const i of pins) { const n0 = (g.byId || {})[i] || (g.nodes || []).find(n => n.id === i), p = n0 && Number.isFinite(n0.col) ? [n0.col, n0.row] : v.layout[i];
      for (let m = 1; m <= 2 && best.n && left > 0; m++) for (let dc = -m; dc <= m && best.n && left > 0; dc++) for (const dr of new Set([m - Math.abs(dc), Math.abs(dc) - m])) {
        if (!best.n || left <= 0) break; const c = p[0] + dc, r = p[1] + dr; if (c < 0 || r < 0) continue;
        const L2 = { ...v.layout, [i]: [c, r] }, pos = L.rank === false ? onGrid(vid, L2) : fillTyped(vid, L2), key = JSON.stringify(pos); if (seen.has(key)) continue; seen.add(key); left--;
        const m2 = {}, [h, w] = held(() => run(pos, m2)), k = score(h);
        if (k < best.n && !back(h, [i])) best = { g: h, n: k, memo: m2, said: w }; } }
    // none of those clean (a region's box reaches past the cells the pins settle by: audit 60, order-states' parcel-start dropped
    // right of Fulfilling, its box over In delivery): the pins that meet something dropped, so those cards take a slot as a card
    // with no pin does (boxFit), the pins the picture can keep kept. One at a time first, in that order (audit 61: a pin in the
    // composite's other region, which met nothing itself, went with the one that did, and a clean drag there did nothing), then all
    const hits = pins.filter(hit), drop = ids => { const L2 = { ...v.layout }; ids.forEach(i => { delete L2[i]; });
      const pos = L.rank === false ? onGrid(vid, L2) : fillTyped(vid, L2), m2 = {}, [h, w] = held(() => run(pos, m2)), k = score(h);
      if (k < best.n && !back(h, ids)) best = { g: h, n: k, memo: m2, said: w }; };
    if (best.n && hits.length) { if (hits.length > 1) for (const i of hits.slice(0, 6)) { if (!best.n) break; drop([i]); } if (best.n) drop(hits); }
    if (best.memo) { Object.keys(memo).forEach(k => { delete memo[k]; }); Object.assign(memo, best.memo); }
    return [best.g, best.said];
  }
  function hubGeo(vid, P, edges, repair, quick) {
    const NH = V[vid].subAndChips ? 80 : 64, CG = 108, RG = 44, pitch = NH + RG, hub = P.hub;
    const all = P.lanes.flatMap(l => l.ids).concat(hub);
    const widths = byId(all.map(i => [i, mapNodeW(nodeIn(i, vid))]));
    const nodeW = widths[hub];
    const stepTxt = id => { const s = (P.steps || O())[id] || []; return s.length > 2 ? s[0] + '+' : s.join('·'); };
    const nodesOut = [{ ...nodeIn(hub, vid), sub: nodeIn(hub, vid).sub || nodeIn(hub, vid).sublabel, kids: kidCount(hub, vid), opens: !!opensOf(hub, vid), ax: 0, ay: 0, w: nodeW, h: NH }];
    const lanes = [], blocks = [], spine = [];
    let x = nodeW + CG, maxRows = 1;
    const rowAt = O();
    P.lanes.forEach((L, li) => {
      const x0 = x; spine[li] = x0 - CG + 28;
      const SUBG = 54; // columns inside a lane carry no branch labels, so they sit closer
      L.cols.forEach((col, j) => {
        const colW = Math.max(...col.map(id => widths[id]));
        const taken = new Set();
        col.forEach((id, r) => { // a follow-on part lines up with the part that leads to it
          let row = r;
          if (j > 0) { const src = edges.find(e => e.to === id && rowAt[e.from] != null && P.lanes[li].ids.includes(e.from)); row = src ? rowAt[src.from] : r; while (taken.has(row)) row++; }
          taken.add(row); rowAt[id] = row; maxRows = Math.max(maxRows, row + 1);
          nodesOut.push({ ...nodeIn(id, vid), sub: nodeIn(id, vid).sub || nodeIn(id, vid).sublabel, kids: kidCount(id, vid), opens: !!opensOf(id, vid), ax: x, ay: row * pitch, w: widths[id], h: NH, lane: li, step: stepTxt(id) });
        });
        // a labelled line to the next column holds its label and step mark, with 27 px of line each side (layoutPass's gapAfter;
        // at 54 px its label found no spot and was left off, audit 6)
        const next = new Set(L.cols[j + 1] || []), w = Math.max(0, ...edges.filter(e => e.label && (col.includes(e.from) && next.has(e.to) || col.includes(e.to) && next.has(e.from)))
          .map(e => pillW(e.label, e.sublabel) + (e.step != null ? stepW(e.step) + 4 : 0) + 54));
        x += colW + (j < L.cols.length - 1 ? Math.max(SUBG, w) : CG);
      });
      const right = x - CG + 16;
      const lx = P.boxed ? x0 - CG + 40 : x0 - 12, lw = P.boxed ? right - lx : right - 4 - lx;
      lanes.push({ title: L.title, ids: L.ids, x: lx, y: -62, w: lw, h: 0, gap: 24, bare: !P.boxed });
      const hx = P.boxed ? lx : x0 - 12;
      blocks.push({ x: hx + 12, y: -52, w: Math.min(lw - 24, 34 + sansW(L.title, 11, .95) + 8 + textW('00 parts', 11)), h: 22, title: L.title });
      if (P.boxed && li < P.lanes.length - 1) blocks.push({ x: lx + lw + 4, y: -48, w: 16, h: 18, title: L.title + ' → next' });
    });
    lanes.forEach(l => { l.h = maxRows * pitch - RG + 30 + 62; });
    // the comb: trunk from the hub, a spine per lane, a branch into each callee with its label at the end
    const yh = NH / 2, yt = -24, hubR = nodeW, byIdLocal = byId(nodesOut.map(n => [n.id, n]));
    const comb = [], others = [];
    const prepared = prepEdges(vid, edges.filter(e => e.from !== hub || P.branch.has(e.to)), P.backKeys);
    prepared.forEach(e => {
      if (e.from !== hub) return others.push(e);
      const c = byIdLocal[e.to]; if (!c) return;
      const li = c.lane, xs = spine[li], yc = c.ay + NH / 2;
      let pts = li === 0 ? [[hubR, yh], [xs, yh], [xs, yc], [c.ax, yc]] : [[hubR, yh], [spine[0], yh], [spine[0], yt], [xs, yt], [xs, yc], [c.ax, yc]];
      pts = pts.filter((p, k) => !k || p[0] !== pts[k - 1][0] || p[1] !== pts[k - 1][1]);
      pts = pts.filter((p, k) => k === 0 || k === pts.length - 1 || !((pts[k - 1][0] === p[0] && p[0] === pts[k + 1][0]) || (pts[k - 1][1] === p[1] && p[1] === pts[k + 1][1])));
      const tag = condTag(e.label), avail = c.ax - 26 - (xs + 10);
      const text = avail >= 44 ? fit(tag || e.label || '', 10.5, Math.max(30, avail - 20) / .92) : '', sub = text && e.sublabel ? fit(e.sublabel, 9.5, Math.max(30, avail - 20) / .92) : '';
      const w = Math.min(avail, pillW(text, sub)), h = sub ? 32 : 20;
      e.fixed = pts; e.lbl = text ? { x: c.ax - 26 - w, y: yc - h / 2, w, h, text, ...(sub ? { sub } : {}), step: null, tag: !!tag } : null;
      comb.push(e);
    });
    return layoutGraph({ nodeH: NH, subAndChips: !!V[vid].subAndChips, abs: true, nodes: nodesOut, edges: [...comb, ...others], lanes, blocks, laneGap: 24, repair, hub, tour: V[vid].tour, authors: D.authors, quick }, true);
  }
  /* crossing-minimising local search over rows and sides; `visual.py render` bakes the result into the page */
  function scoreGeo(g) {
    const bad = routeAudit(g, '').length, len = g.edges.reduce((a, e) => a + e.pts.slice(1).reduce((s, p, i) => s + Math.abs(p[0] - e.pts[i][0]) + Math.abs(p[1] - e.pts[i][1]), 0), 0);
    const bends = g.edges.reduce((a, e) => a + e.pts.length, 0), drop = g.edges.filter(e => e.label && !e.lbl).length;
    const st = g.stats || {};
    const W = SCORE_WEIGHTS;
    const s = bad * W.issue + ((st.cross || 0) + (st.fallback || 0)) * W.cross + drop * W.dropped + len / W.lengthPer + bends * W.corner + g.bounds.w * g.bounds.h / W.areaPer;
    return Number.isFinite(s) ? s : Number.MAX_VALUE; // a score past any number (a card ever so large) is the worst there is, never NaN, which loses to nothing (audit 77)
  }
  function optimize(vid, budget = 160) {
    budget = Math.max(budget, Math.min(400, 20 * (V[vid].nodeIds || []).length));
    const v = V[vid], ids = (v.nodeIds || []).filter(i => N[i]);
    let pos = JSON.parse(JSON.stringify(autoPos(vid)));
    const start = JSON.stringify(pos), boxed = (v.containers || []).length, homeOf = i => ((v.containers || []).filter(c => (c.nodeIds || []).includes(i)).pop() || {}).id; // blocks stay whole
    const lined = new Set(viewEdges(v).filter(e => e.from !== e.to).flatMap(e => [e.from, e.to])), loose = i => lined.size && !lined.has(i);
    let best = scoreGeo(buildGeo(vid, pos, false, true)), evals = 1;
    // a cap on work, not on a clock, so every machine bakes the same layout (audit 7). An evaluation costs about lines²;
    // the caps are what 4 s (12 s while problems remain) gave on a fast laptop.
    // ponytail: lines² is a proxy for a routing's cost (boxes make it dearer); count the router's own steps if it drifts
    const cost = Math.max(1, viewEdges(v).length) ** 2, more = () => evals < budget * (best >= 1000 ? 2.5 : 1) && evals * cost < (best >= 1000 ? 120000 : 40000);
    const hub = subjectOf(v), hubCol = hub && pos[hub] ? pos[hub][0] : null;
    // an arranged view (layout-flow.md sections 6 and 7) keeps its flow: a main card keeps its place on the main row, and a card
    // swaps only with one of its own zone (the search, which scores no main row, baked a store onto it and a main card off it:
    // the imported maps of bench/models/a8.json drew problems in the page that layout() did not)
    const MF = mainOf(vid), onMain = new Set(MF ? MF.cards : []), ZN = arranged(vid) ? zonesOf(vid, ids) : O();
    const same = (a, b) => !onMain.has(a) && !onMain.has(b) && (ZN[a] || '') === (ZN[b] || '');
    const tryPos = cand => { evals++; const s = scoreGeo(buildGeo(vid, cand, false, true)); if (s < best - 0.5) { best = s; pos = cand; return true; } return false; };
    let improved = true;
    while (improved && more()) {
      improved = false;
      for (const a of ids) {
        if (!more()) break;
        if (loose(a)) continue; // the row of cards with no line (#46) routes nothing
        const [ca, ra] = pos[a];
        const moves = [];
        // columns are the reading order, so only the order inside a column may change
        const band = i => isState(i) && !viewEdges(v).some(e => e.from === i);
        const stateFloor = () => Math.max(-1, ...ids.filter(i => !band(i) && !loose(i)).map(i => pos[i][1]));
        ids.forEach(b => { if (b !== a && !loose(b) && pos[b][0] === ca && band(a) === band(b) && (!boxed || homeOf(a) === homeOf(b)) && same(a, b)) moves.push(['swap', b]); });
        if (!boxed && !onMain.has(a)) moves.push(['row', -1], ['row', 1]);
        for (const [kind, arg] of moves) {
          if (evals >= budget) break;
          const c = JSON.parse(JSON.stringify(pos));
          if (kind === 'swap') { if (a === hub) continue; const t2 = c[a]; c[a] = c[arg]; c[arg] = t2; }
          else if (kind === 'col') { const nc = ca + arg; let r = ra; while (ids.some(b => b !== a && c[b][0] === nc && Math.abs(c[b][1] - r) < 1)) r++; c[a] = [nc, r]; }
          else if (kind === 'row') {
            let r = ra + arg;
            if (band(a) && r <= stateFloor()) r = stateFloor() + 1;
            while (ids.some(b => b !== a && c[b][0] === ca && Math.abs(c[b][1] - r) < 1)) r += arg > 0 ? 1 : -1; // rows may be half rows: keep a row apart
            if (r < 0 || (band(a) && r <= stateFloor())) continue;
            c[a][1] = r;
          }
          else { const nc = 2 * hubCol - ca; const occ = ids.find(b => c[b][0] === nc && c[b][1] === ra); if (occ) c[occ][0] = ca; c[a][0] = nc; }
          if (Math.min(...ids.map(i => c[i][0])) < 0) { const m = Math.min(...ids.map(i => c[i][0])); ids.forEach(i => { c[i][0] -= m; }); }
          if (tryPos(c)) { improved = true; break; }
        }
      }
    }
    // it scores without port repair: render()'s layout stays unless the one it found routes better as the page draws it (#86: for
    // r15's monorepo it baked in a crossing that render()'s layout has not)
    if (JSON.stringify(pos) !== start && scoreGeo(buildGeo(vid, JSON.parse(start))) <= scoreGeo(buildGeo(vid, pos))) pos = JSON.parse(start);
    return { pos, score: best, evals };
  }
  // what a view's picture is drawn from: an update keeps the layout of every view whose key did not change (jsonText: a host's cycle or BigInt in a card is no throw, audit 28)
  const viewKey = vid => {
    const v = V[vid], ids = (v.nodeIds || []).filter(i => N[i]), ns = ids.map(i => nodeIn(i, vid));
    const own = (o, k) => (o && typeof o === 'object' && Object.hasOwn(o, k) ? o[k] : undefined);
    const icons = [...new Set(ns.map(n => n.icon).filter(Boolean))].map(k => own(D.icons, k)), who = [...new Set(ns.map(n => n.author).filter(Boolean))].map(k => own(D.authors, k));
    return jsonText([v, ns, viewEdges(v), ids.map(i => [kidCount(i, vid), opensOf(i, vid)]), icons, who, boxesOf(vid), v.diagram && v.diagram != 'map' && [D.nodes, D.edges, D.icons, views, (V[v.parent] || {}).nodeIds, D.schemaVersion]]); // a type's boxes lay it out; a typed view also draws what it does not list (a package's name, the title of a view it opens, a DFD parent's cards, the lifelines, messages and fragments of the sequence view an overview's inline interaction draws, audit 30): the whole model, and its schemaVersion (version 1 draws it as a map, audit 38)
  };
  /* ---------- unfolding in place (#71): a stacked card opens into a box on the view it is on ----------
     The card becomes a box with its id and name, holding its inner view's own cards: those not on this view already (the
     inner view's other cards are this view's, its neighbours). Inside, the inner view's lines between them. This view's
     lines stay this view's: one to the card moves onto every card inside that the inner view joins to that neighbour, the
     same way round, or, with none, ends on the box's border; the inner view's other lines to neighbours are not added. The
     box is the inner view's own cards in their own order, at the card's place: later columns move right by its width, and
     the cards under it in its column move down by its height, so the rest of the picture keeps its places (a hub view, which
     has no columns, is laid out again). The inner view's boxes that hold its own cards come along inside, and a numbered
     (sequence) view's run order: its numbers, its loops back and its lanes (#82). Not in a numbered view: its own steps
     would be numbered again; that card opens. Nor into another kind of diagram: that card opens too. */
  // the inner view's own cards: those this view shows neither as cards nor as boxes (a card unfolded here already is one, #98)
  const ownOf = (v, C, nid) => (C.nodeIds || []).filter(i => N[i] && i !== nid && !(v.nodeIds || []).includes(i) && !(v.containers || []).some(b => b && b.id === i));
  const unfoldable = (nid, vid) => { const v = V[vid], ids = (v && v.nodeIds) || [], c = ids.includes(nid) && N[nid] && v.render !== 'sequence' ? childOf(nid, vid) : null;
    if (!c || c === vid || chain(vid).includes(c) || (v.containers || []).some(b => b && b.id === nid) || V[c].diagram != v.diagram || v.diagram && v.diagram != 'map' && !(diagramOf(v) || {}).unfolds) return null;
    return ownOf(v, V[c], nid).length ? c : null; };
  function unfold(vid, nid) {
    const v = V[vid], c = unfoldable(nid, vid); if (!c) return false;
    const C = V[c], outer = (v.nodeIds || []).filter(i => N[i]), inner = ownOf(v, C, nid);
    const n0 = nodeIn(nid, vid), holder = (v.containers || []).filter(b => b && (b.nodeIds || []).includes(nid)).pop();
    const boxes = (v.containers || []).filter(b => b && b.id).map(b => ({ ...b, nodeIds: (b.nodeIds || []).filter(i => i !== nid) }));
    const taken = new Set([...outer, ...inner, ...boxes.map(b => b.id)]);
    const cb = (C.containers || []).filter(b => b && b.id && !taken.has(b.id) && (b.nodeIds || []).some(i => inner.includes(i))), kept = new Set(cb.map(b => b.id));
    const above = b => { let p = b.parent; for (let k = 0; p != null && !kept.has(p) && k < 64; k++) p = ((C.containers || []).find(x => x && x.id === p) || {}).parent; return kept.has(p) ? p : nid; };
    // a numbered view drawn around one card (a hub) brings its lanes, boxed as it draws them, in their order (#82)
    const hp = C.render === 'sequence' && planOf(c).hub ? planOf(c) : null;
    const lanes = hp && hp.boxed ? hp.lanes.map((L, j) => ({ id: `${nid}:lane${j + 1}`, label: L.title, lane: true, nodeIds: L.ids.filter(i => inner.includes(i)), parent: nid })).filter(b => b.nodeIds.length) : [];
    const own = [...cb.map(b => ({ ...b, nodeIds: b.nodeIds.filter(i => inner.includes(i)), parent: above(b) })), ...lanes], boxed = new Set(own.flatMap(b => b.nodeIds));
    const box = { id: nid, label: n0.label || nid, nodeIds: inner.filter(i => !boxed.has(i)), unfolds: c, ...(holder ? { parent: holder.id } : {}), ...(badgesOf(n0).length ? { badges: badgesOf(n0) } : {}) };
    const isIn = id => inner.includes(id) || kept.has(id), mine = viewEdges(v);
    const to = new Set(mine.filter(e => e.to === nid).map(e => e.from)), from = new Set(mine.filter(e => e.from === nid).map(e => e.to)); // this view's neighbours of the card
    let theirs = viewEdges(C).filter(e => isIn(e.from) ? isIn(e.to) || from.has(e.to) : isIn(e.to) && to.has(e.from));
    // a line drawn both ways stays a pair: it moves inside only if the inner view joins that neighbour to one card both ways
    const ends = (a, out) => [...new Set(theirs.filter(e => out ? isIn(e.from) && e.to === a : e.from === a && isIn(e.to)).map(e => out ? e.from : e.to))].join();
    const split = new Set([...to].filter(a => from.has(a) && (ends(a, true) || ends(a, false)) && (ends(a, true) !== ends(a, false) || ends(a, true).includes(','))));
    theirs = theirs.filter(e => !split.has(isIn(e.from) ? e.to : e.from));
    /* a numbered view's run order comes along (#82): its lines keep their numbers, and a step back stays a loop back. A step
       between the card itself and a card inside has no line (the card is the box), and a hub's steps show on the cards they
       reach, as the numbered view draws them: those numbers go on that card inside. On a numbered card (a process view's
       step, or one an unfolded numbered view numbered) they go under its number: step 4's are 4.1, 4.2 */
    const tags = O(), onCard = e => e.from === nid ? e.to : e.to === nid ? e.from : hp && e.from === hp.hub ? e.to : null;
    const sid = v.stepIds || outer, at = (v.mainSteps || v.render === 'process') && sid.includes(nid) ? sid.indexOf(nid) + 1 : (v.cardSteps || O())[nid];
    const num = j => /^\d+(\.\d+)*$/.test(String(at ?? '')) ? `${at}.${j + 1}` : j + 1; // a card with several numbers (2·3) holds no one step
    if (C.render === 'sequence') { const lq = loopsOf(C);
      lq.edges.forEach((e, j) => { const o = onCard(e); if (inner.includes(o)) (tags[o] ||= []).push(num(j)); });
      theirs = theirs.map(e => { const j = lq.edges.indexOf(e); return { ...e, ...(inner.includes(onCard(e)) ? {} : { step: num(j) }), ...(lq.back.has(j) ? { loop: true } : {}) }; }); }
    const exact = new Set(theirs.flatMap(e => isIn(e.from) === isIn(e.to) ? [] : isIn(e.to) ? [e.from + '>'] : ['>' + e.to])); // neighbours the inner view joins to a card inside
    const k = (v.nodeIds || []).indexOf(nid), grid = !planOf(vid).hub;
    const pos = grid ? (v.layout ? fillLayout(vid, v.layout) : (layoutCache[vid] ||= autoPos(vid))) : null;
    Object.assign(v, { nodeIds: [...v.nodeIds.slice(0, k), ...inner, ...v.nodeIds.slice(k + 1)], containers: [...boxes, box, ...own],
      edges: [...mine.filter(e => !(e.to === nid && exact.has(e.from + '>')) && !(e.from === nid && exact.has('>' + e.to))), ...theirs] });
    if ((v.tour || []).includes(nid)) delete v.tour;
    if (v.mainSteps || v.render === 'process') v.stepIds = v.stepIds || outer; // the steps keep their numbers; the cards inside are not steps
    if (Array.isArray(v.intake)) v.intake = v.intake.filter(s => s && s.to !== nid);
    if (+C.gap > (v.gap || 66)) v.gap = +C.gap; if (+C.rgap > (v.rgap || 44)) v.rgap = +C.rgap; // the room the inner view's lines were given
    Object.entries(tags).forEach(([i, s]) => { (v.cardSteps ||= O())[i] = s.length > 2 ? s[0] + '+' : s.join('·'); }); // as hubGeo's stepTxt; buildGeo draws them
    delete v.layout; delete planCache[vid]; delete layoutCache[vid]; delete drawn[vid];
    if (!grid) return true; // a hub view has no columns to keep: laid out again, with its boxes
    /* the box's slots: the inner view's own cards in its columns, or in this view's reading order, and in its rows packed,
       upside down, or each card level with its neighbours (the median row of the cards outside it joins to, and of those to
       its left inside, as rowsFor does). Each way is routed, and the one the layout check scores best is kept */
    const [xc, xr] = pos[nid] || [0, 0], seen = new Set(), ways = [], med = xs => { const s = xs.slice().sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
    const levelled = (ic, ir) => { const R = O(), cols = [...new Set(inner.map(ic))].sort((a, b) => a - b);
      cols.forEach(k => { const want = O(), col = inner.filter(i => ic(i) === k);
        col.forEach(i => { const nb = theirs.flatMap(e => e.from === i ? [e.to] : e.to === i ? [e.from] : []).map(o => !isIn(o) && pos[o] ? pos[o][1] - xr : R[o]).filter(r => r != null);
          want[i] = nb.length ? med(nb) : ir(i); });
        let prev = -1; col.sort((a, b) => want[a] - want[b] || ir(a) - ir(b)).forEach(i => { R[i] = prev = Math.max(0, Math.round(want[i]), prev + 1); }); });
      return i => R[i]; };
    // with boxes of its own, the inner view keeps its slots, moved to the box's corner: empty slots are its boxes' room. Else
    // its columns, or columns in this view's own reading order: a loop the inner view closes with one line may close here
    // with another, or not at all
    const inBox = (id, seen = new Set()) => seen.has(id) ? [] : (seen.add(id), [...((boxes.find(x => x.id === id) || {}).nodeIds || []), ...boxes.filter(k => k.parent === id).flatMap(k => inBox(k.id, seen))]);
    const xBoxes = new Set(); for (let b = holder, k = 0; b && k < 64; k++, b = boxes.find(x => x.id === b.parent)) xBoxes.add(b.id); // the boxes the card is in
    // a hub's slots, as it draws them: the hub, then its lanes' columns in order (#82). ponytail: rows in each column's order,
    // not level with the part before as hubGeo lines them up; do that if a lane of several columns reads badly
    const hs = hp && byId([[hp.hub, [0, 0]]]);
    if (hs) hp.lanes.flatMap(L => L.cols).map(col => col.filter(i => inner.includes(i))).filter(col => col.length).forEach((col, j) => col.forEach((i, r) => { hs[i] = [j + 1, r]; }));
    const ip0 = hs || (C.layout ? fillLayout(c, C.layout) : (layoutCache[c] ||= autoPos(c))), lp = loopsOf(v), rk = byId(inner.map(i => [i, 0]));
    const fwd = lp.edges.filter((e, j) => !lp.back.has(j) && e.from !== e.to && inner.includes(e.from) && inner.includes(e.to));
    for (let it = 0; it < inner.length; it++) fwd.forEach(e => { if (rk[e.to] < rk[e.from] + 1) rk[e.to] = rk[e.from] + 1; });
    const one = own.length || v.nodeIds.length > 30; // its boxes' room to keep, or too big to route seven times: its own slots only
    // the sides the inner view gave its lines are for its own picture: with its own slots they stay; elsewhere each way is
    // also routed with the router picking them (copies, which keep the ids)
    const keepE = v.edges, freeE = theirs.some(e => e.fromSide || e.toSide) ? keepE.map(e => theirs.includes(e) && (e.fromSide || e.toSide) ? (({ fromSide, toSide, ...r }) => r)(e) : e) : null;
    [ip0, ...(one ? [] : [byId(inner.map(i => [i, [rk[i], (ip0[i] || [0, 0])[1]]]))])].forEach(ip => (one ? [false] : [false, true, 'level']).forEach(flip => {
      const at = (i, j) => (ip[i] || [0, 0])[j], rank = j => { const u = [...new Set(inner.map(i => at(i, j)))].sort((a, b) => flip === true && j ? b - a : a - b), lo = u[0];
        const k = j && u.some(r => r % 1) ? 2 : 1; // half rows doubled: a box that ends on a half row gets no gap under it (layoutPass widens whole rows)
        return own.length ? i => (at(i, j) - lo) * k : i => u.indexOf(at(i, j)); };
      const ic = rank(0), ir = flip === 'level' ? levelled(rank(0), rank(1)) : rank(1), w = Math.max(...inner.map(ic)) + 1, h = Math.max(...inner.map(ir)) + 1, L = O();
      outer.forEach(i => { if (i === nid) return; const [c0, r0] = pos[i] || [0, 0]; L[i] = c0 >= xc + .5 ? [c0 + w - 1, r0] : Math.abs(c0 - xc) < .5 && r0 > xr ? [c0, r0 + h - 1] : [c0, r0]; });
      inner.forEach(i => { L[i] = [xc + ic(i), xr + ir(i)]; });
      // a box of this view with cards on both sides of the card's column, under it, would now reach into the unfolded box:
      // it moves down under it, whole; then a card on a taken slot moves down a row
      boxes.forEach(b => { if (xBoxes.has(b.id)) return; const ms = inBox(b.id).filter(i => L[i]); if (!ms.length) return;
        const cs = ms.map(i => L[i][0]), rs = ms.map(i => L[i][1]);
        if (Math.max(...cs) < xc || Math.min(...cs) > xc + w - 1 || Math.max(...rs) < xr || Math.min(...rs) > xr + h - 1) return;
        const dr = xr + h - Math.min(...rs); ms.forEach(i => { L[i] = [L[i][0], L[i][1] + dr]; }); });
      const slots = inner.map(i => L[i]); outer.forEach(i => { if (i === nid) return; let [c0, r0] = L[i];
        while (slots.some(([c1, r1]) => c1 === c0 && Math.abs(r1 - r0) < 1)) r0++; slots.push(L[i] = [c0, r0]); });
      const key = JSON.stringify(inner.map(i => L[i])); if (seen.has(key)) return; seen.add(key);
      ways.push({ L, free: false }); if (freeE && (ip !== ip0 || flip !== false)) ways.push({ L, free: true }); }));
    // a card inside a box it is not in reads as one of the box's (and loses a line to the box): a way with one loses
    const strays = g => (g.families || []).reduce((a, f) => a + g.nodes.filter(n => !(f.nodeIds || []).includes(n.id) && n.x + n.w / 2 > f.x && n.x + n.w / 2 < f.x + f.w && n.y + n.h / 2 > f.y && n.y + n.h / 2 < f.y + f.h
      && !(g.families || []).some(o => o.id !== f.id && (o.nodeIds || []).includes(n.id) && o.x >= f.x && o.y >= f.y && o.x + o.w <= f.x + f.w && o.y + o.h <= f.y + f.h)).length, 0);
    let best = null; // ponytail: up to 12 routings per unfold, a view of over 30 cards one; a smarter search when a bigger map needs it
    const score = ({ L, free }) => { v.edges = free ? freeE : keepE; const [g, said] = held(() => buildGeo(vid, L)); g.said = said;
      const s = scoreGeo(g) + (strays(g) * 5 + leaveIssues(g, '').length) * 1000; if (!best || s < best.s - .5) best = { L, g, s, free }; };
    ways.forEach(score);
    // still an issue, and cards under the card in its column: the box one column to the right instead, so they keep their slots
    if (best.s >= 1000 && v.nodeIds.length <= 30 && outer.some(i => i !== nid && pos[i] && Math.abs(pos[i][0] - xc) < .5)) { const B = best.L, L = O();
      outer.forEach(i => { if (i === nid) return; const [c0, r0] = pos[i] || [0, 0]; L[i] = c0 >= xc + .5 ? [c0 + 1 + Math.max(...inner.map(j => B[j][0])) - xc, r0] : [c0, r0]; });
      inner.forEach(i => { L[i] = [B[i][0] + 1, B[i][1]]; }); score({ L, free: best.free }); }
    best.g.said.forEach(warn); delete best.g.said;
    v.edges = best.free ? freeE : keepE; v.layout = best.L; drawn[vid] = { pos: best.L, g: best.g }; // drawn as scored, without routing it again
    return true;
  }
  const unfolded = O(); // per view: the cards opts.expand named that did unfold, in order (one inside another unfolds after it)
  withM(() => Object.entries(opts.expand || {}).forEach(([vid, rawIds]) => {
    const cleanIds = rawIds != null ? unreadable(rawIds) : null;
    const ids = !cleanIds || cleanIds.thrown.has('') || cleanIds.mute.has('') ? [] : Array.isArray(cleanIds.model) ? cleanIds.model : [cleanIds.model];
    let todo = V[vid] ? [...new Set(ids)] : [];
    for (let more = true; more && todo.length;) { more = false; todo = todo.filter(nid => { if (!unfold(vid, nid)) return true; (unfolded[vid] ||= []).push(nid); return !(more = true); }); } }))();
  const geoCache = O();
  /* what a plain view's picture takes from the order of its cards, before routing (diff, audit 43): its grid slots, each way
     bestFlow tries, by card; null where only laying it out tells (a type's own layout, a hub plan, a view with some cards pinned,
     a fully pinned view with lines: it keeps its slots, but its ports and lines are routed in the order of its cards, audit 44) */
  function gridKey(vid) { const v = V[vid]; if (!v || ownLayout(vid) || (planCache[vid] || O()).hub) return null;
    const ids = [...new Set((v.nodeIds || []).filter(i => N[i]))].sort(), key = l => JSON.stringify(l.map(p => ids.map(i => p[i] || null)));
    if (v.layout) { if (viewEdges(v).length) return null; const L = onGrid(vid, v.layout); return ids.every(i => Array.isArray(L[i])) ? key([L]) : null; }
    if ((v.containers || []).length) { if (v.arrange !== 'flow') return key([blockPos(vid)]); const was = plainMain.get(vid), k = key(blockWays(vid).map(w => w.pos)); setPlain(vid, was); return k; }
    const n = (v.nodeIds || []).length;
    return key(n > FLOW_CAP || n < FLOW_MIN ? [flowPos(vid, FLOW_WAYS[0])] : FLOW_WAYS.map(o => flowPos(vid, o))); }
  return { D, views, nodes, N, V, rootId, nodeIn, childOf, opensOf, subjectOf, viewsWith, kidsOf, chain, viewEdges, isState, planOf: withM(planOf), planCache,
    layoutCache, geoCache, memos, buildGeo: withM(buildGeo), plainOf: withM(vid => { cellsOf(vid); return plainMain.get(vid) || false; }), cellsOf: withM(cellsOf), homeOf, flowKeys, softOf: withM(softOf), guardScore, storyFlow: withM(storyFlow), buildView: withM(buildView), optimize: withM(optimize), flowPos, kidCount, viewKey, brokenIn, unfoldable, unfolded, gridKey: withM(gridKey) };
}

export { mapContext, boxHolds, elementCount };
