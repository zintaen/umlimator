import { countOf, registerDiagramType, idTable } from '../core/registry.js';
import { copyOf, usedIds, jsonText, labelOr, elName, isGone } from '../core/model.js';
import { esc, fit } from '../core/text.js';
import { SHAPE, r2, sidePorts } from '../draw/shapes.js';
import { layoutTyped } from '../typed/layout.js';
import { ownersOn, readingOrder } from '../uml/owners.js';
import { commentConnect } from '../uml/class.js';
import { brLines } from '../typed/draw.js';
import { c4ImpliedProps, c4ImpliedEdges, c4Ghost, c4Gone, c4Count, c4OtherKey, c4LineLook, C4_NOTE_LINE, c4NoteBox, c4A, c4Word, C4_DEF, C4_RULES, C4_WORD, c4Index, c4PdfIdx, c4NearIn, c4Pic, c4OwnLines, c4Lines, c4Keys, c4Legend, c4NodeName, c4LineName, c4LineLabel, c4Shape, c4TagOf, c4Ext, c4Key, c4Owners, c4Blocks, c4Rename, c4Ctx, c4StaticProblems, c4Problems, c4RelProblem, c4OvGone, c4LineRemoved } from './c4.js';

/* ---------- C4's dynamic and deployment views, c4.dynamic and c4.deployment (work package M2.7, notes/milestone-2.md §7.5.2,
   §7.5.3, §5.1) ----------
   The dynamic view: its `edges` are model relationships by id, each once, in time order (S13); each is drawn numbered by its
   place, "k · description [technology]" (the layout's step: with no room for its text a label keeps its number), over the
   layered layout of the elements it shows, laid out as src/c4/c4.js lays a static view out (its boundary, people first); only
   steps are drawn, none implied. Alt + arrows on a
   selected step move it one place (moveTo); a relationship drawn by L or the handle between two shown elements is a step,
   the model's own when one joins them already. Its level is its subject's: a software system's as a container view, a
   container's as a component view, none as a landscape. The deployment view: deployment nodes nest as solid boxes
   (ownersOn) titled "<name> [Deployment Node: technology]", a node holding nothing shown drawn as the map's node shape;
   a container instance is drawn as its container (shape, name, technology, description), "Instance of" in its name. Its
   lines are the model's, lifted as §5.2 lifts them. Deleting a container deletes its instances (refs). Ships in
   lib/umlimator-all.js only. */

const V_OBJ = x => x !== null && typeof x === 'object' && !Array.isArray(x), V_ARR = x => (Array.isArray(x) ? x : []);
const V_HAS = x => x != null && String(x).trim() !== '';
const V_P = x => (V_OBJ(x.props) ? x.props : {});
const vName = elName;
const vPlural = countOf;
const V_RULES = { ...C4_RULES,
  'c4-level': C4_RULES['c4-level'] + '; a dynamic view what its subject\'s level draws; a deployment view deployment nodes and container instances, with a subject only instances of its containers',
  'c4-subject': C4_RULES['c4-subject'] + '; a dynamic view zooms into a software system, a container or nothing; a deployment view into a software system or nothing',
  'c4-steps': 'a dynamic view\'s steps are the model\'s relationships, each once, between elements it shows; it lists at least one' };
const DEP_RULES = { ...V_RULES, 'c4-box-line': 'a deployment view draws no line onto a deployment node drawn as a box: a relationship with an end in or on one is not drawn' };
// every id the model holds, views' too (src/c4/c4.js's c4Used, not exported; src/c4/c4.js is M2.6's)
const vUsed = model => { const used = new Set(V_ARR(model.views).filter(V_OBJ).map(v => v.id)); usedIds(model, used); return used; };

/* ---- the dynamic view (§7.5.2) ---- */
// a step or comment link the view lists: a model line by id, or diff()'s copy of one marked (a step put into the list, or
// taken out of it or hidden, drawn back removed: audit 51), read as the model's line; its mark is the view's own (marks())
const dynRef = (x, by) => typeof x === 'string' ? by.get(x) : V_OBJ(x) && typeof x.id === 'string' && typeof x.change === 'string' ? by.get(x.id) : undefined;
// a step diff() draws back removed: its marked copy in the list, or a relationship the model after no longer holds
const dynGone = (x, e) => [x, e].some(y => V_OBJ(y) && typeof y.change === 'string' && y.change.toLowerCase() === 'removed');
// its steps drawn: [{ e, k, i }], each model relationship listed (the first time) between two elements the view shows (not a
// boundary), numbered 1, 2, 3 among those drawn (S13), i its place in view.edges. On the diff page over the live ones only, as
// the model after counts them: a removed step has no number (k null) and is said without a place (audit 52, as the sequence
// and communication views)
function dynSteps(model, view) {
  if (!V_OBJ(view)) return [];
  const pic = c4Pic(model, view), ends = new Set(pic.ids.filter(id => !pic.open.has(id))), rel = new Map(pic.I.rels.map(r => [r.id, r])), seen = new Set(), out = [];
  let n = 0; V_ARR(view.edges).forEach((x, i) => { const e = dynRef(x, rel);
    if (e && !seen.has(e.id) && ends.has(e.from) && ends.has(e.to)) out.push({ e, k: dynGone(x, e) ? null : ++n, i }); if (e) seen.add(e.id); });
  return out;
}
// the level a dynamic view draws at: as the static view its subject's type zooms to
const dynLevelFrom = (I, view) => { const t = (I.at.get(view.subject) || {}).type;
  return view.subject == null ? 'c4.landscape' : t === 'c4.SoftwareSystem' ? 'c4.container' : t === 'c4.Container' ? 'c4.component' : null; };
const dynLevel = (model, view) => dynLevelFrom(c4Index(model), view);
// what a dynamic view draws: its steps between two elements it shows (not a boundary), and the comment links it lists
function dynDrawn(model, view) {
  const pic = c4Pic(model, view), ends = new Set(pic.ids.filter(id => !pic.open.has(id))), steps = dynSteps(model, view);
  const E = new Map(pic.I.E.filter(e => V_OBJ(e) && typeof e.id === 'string').reverse().map(e => [e.id, e])); // the first of an id, as find() read it
  const notes = [...new Set(V_ARR(view.edges).map(x => dynRef(x, E)))].filter(e => e && e.type === 'uml.CommentLink' && ends.has(e.from) && ends.has(e.to));
  return { pic, steps, notes };
}
const dynName = (e, k, pic) => `Step${k == null ? '' : ' ' + k}: ${c4LineName(e, pic)}`;
// the key's items: each element type, shape and tone drawn (as src/c4/c4.js keys them), the relationship and the implied line
const vItem = (name, says, svg) => `<span class="lgi" title="${esc(name + ' — ' + says)}"><svg class="lgs" viewBox="0 0 28 16" aria-hidden="true">${svg}</svg><b>${esc(name)}</b><span>${esc(says)}</span></span>`;
const vSwatch = ext => `<rect x="3" y="2" width="22" height="12" rx="3" fill="var(--um-${ext ? 'slate' : 'cyan'}-f)" stroke="var(--um-${ext ? 'slate' : 'cyan'})"/>`;
const vLine = dashed => `<g stroke="var(--um-muted)" stroke-width="1.4" stroke-linejoin="round" fill="none"><path d="M2 8H25"${dashed ? ' stroke-dasharray="3 2"' : ''}/><path d="M17 4L26 8L17 12"/></g>`;
const vLines = (edges, says = 'uses, with its technology in brackets') => [...(edges.some(e => e.type === 'c4.Relationship' && !e.implied) ? [vItem('Relationship', says, vLine(false))] : []),
  ...(edges.some(e => e.implied) ? [vItem('Implied relationship', 'stands for relationships between what the two hold', vLine(true))] : []),
  ...(edges.some(e => e.type === 'uml.CommentLink') ? [vItem('Comment link', 'what a comment is about', C4_NOTE_LINE)] : []), ...c4OtherKey(edges)]; // as src/c4/c4.js keys it (audit 23)
const V_LINE = { rel: { from: 'none', to: 'open' }, implied: { from: 'none', to: 'open', dashed: true }, note: { from: 'none', to: 'none', dashed: true }, other: { from: 'none', to: 'none' } };
// an element of a C4 view as src/c4/c4.js draws it (shape c4: its map shape and three lines), or a comment
function vNode(id, x, P, more = {}) {
  if (x.type === 'uml.Comment') { const d = { id, label: vName(x), type: x.type, kind: 'file', shape: 'note', aria: c4NodeName(x), col: P(id)[0], row: P(id)[1] }; return { ...d, ...SHAPE.note.size(d) }; }
  const ext = c4Ext(x), d = { id, label: vName(x), type: x.type, kind: ext ? 'external' : 'frontend', shape: 'c4', sh: c4Shape(x), ext, tag: c4TagOf(x), desc: V_P(x).description, aria: c4NodeName(x), col: P(id)[0], row: P(id)[1], ...more };
  return { ...d, ...SHAPE.c4.size(d) };
}
// on a copy (stage 4 §2.4): a person's or robot's body starts just above the highest line on its side, as src/c4/c4.js does
function vLift(g) {
  const sp = sidePorts(g), lift = new Map();
  g.nodes.forEach(n => { const p = (n.sh === 'person' || n.sh === 'robot') && sp.get(n), t = p ? Math.min(p.L, p.R) : Infinity; if (t < n.y + 14) lift.set(n, { ...n, portTop: t }); });
  if (!lift.size) return {};
  const nodes = g.nodes.map(n => lift.get(n) || n), byId = idTable();
  nodes.forEach(n => { byId[n.id] = n; });
  return { nodes, byId, edges: g.edges.map(e => (lift.has(e.s) || lift.has(e.t) ? { ...e, s: lift.get(e.s) || e.s, t: lift.get(e.t) || e.t } : e)) };
}
// laid out as src/c4/c4.js lays a static view out (§11): its boxes, people first, the small gaps, labelGaps, repair and reroute off;
// each step carries its number as the layout's step, so a label with no room keeps its number ("3" for "3 · Charges cards with")
function dynGeo({ model, view, pos, memo }) {
  const { pic, steps, notes } = dynDrawn(model, view), P = id => (V_OBJ(pos) && Object.hasOwn(pos, id) ? pos[id] : [0, 0]);
  const nodes = pic.ids.filter(id => !pic.open.has(id)).map(id => vNode(id, pic.at.get(id), P));
  const edges = [...steps.map(({ e, k }) => ({ id: e.id, _id: e.id, type: e.type, from: e.from, to: e.to, ...(k != null ? { step: k } : {}), label: c4LineLabel(e) || undefined, end: V_LINE.rel, aria: dynName(e, k, pic), cut: 280 })),
    ...notes.map(e => ({ id: e.id, _id: e.id, type: e.type, from: e.from, to: e.to, end: V_LINE.note, aria: c4LineName(e, pic), cut: 280 }))];
  const g = layoutTyped({ nodes, edges, ...(pic.boxes.length ? { containers: pic.boxes } : {}), direction: view.direction === 'down' ? 'down' : 'right',
    gap: 48, rgap: 64, labelGaps: true, repair: false, reroute: false, shutBoxes: 2 }, memo);
  const legend = c4Legend(nodes, edges, 'a step, numbered in time order, with its technology in brackets');
  return { ...g, ...vLift(g), legend, order: [...readingOrder(pic), ...edges.map(e => e.id)] };
}
function dynProblems(model, view) {
  if (!V_OBJ(view)) return c4Problems(model, view);
  const ctx = c4Ctx(model, view), I = ctx.I, meta = ctx.meta, vi = ctx.viewIdx.get(view) ?? -1, at = vi >= 0 ? `views[${vi}]` : 'view';
  const rawSubj = view.subject != null ? I.at.get(view.subject) : null, subjRemoved = rawSubj && isGone(rawSubj);
  const lvl = subjRemoved ? 'c4.landscape' : dynLevelFrom(I, view);
  const rawIds = V_ARR(view.nodeIds), liveView = !(isGone(view) || (rawIds.length > 0 && rawIds.every(id => c4OvGone(view, id) || isGone(I.at.get(id)))));
  const say = (level, rule, path, ids, msg) => ({ level, rule, path, ids: ids.filter(x => x != null), message: `${rule}: ${msg}` }), q = id => JSON.stringify(I.at.has(id) ? vName(I.at.get(id)) : String(id));
  // the subject's level checked as that static view would be, honoring DYN_DEF.listedEdges when view.edges is omitted
  const as = { ...view, diagram: lvl || 'c4.landscape', ...(subjRemoved ? { subject: undefined } : {}), edges: Array.isArray(view.edges) ? view.edges : [] };
  const kind = { 'c4.landscape': 'landscape', 'c4.container': 'container', 'c4.component': 'component' }[as.diagram];
  const out = lvl ? [] : [say('error', 'c4-subject', `${at}.subject`, [view.subject],
    `its subject ${q(view.subject)} ${I.at.has(view.subject) ? 'is ' + c4A(c4Word(I.at.get(view.subject)).toLowerCase()) : 'names no element'}: a dynamic view zooms into a software system, a container or nothing`)];
  const pic = c4Pic(model, view, I, ctx.ownIdx);
  out.push(...c4StaticProblems(ctx, model, as, vi, pic).map(p => (p.rule === 'c4-level' ? { ...p, message: p.message.replace(`in a ${kind} view`, () => `in a dynamic view${lvl && view.subject != null && !subjRemoved ? ' of ' + q(view.subject) : ''}`) } : p)));
  // its steps (§5.1): each a model relationship, each once, between elements the view shows
  const ends = new Set(pic.ids.filter(id => !pic.open.has(id) && !c4OvGone(view, id) && !isGone(I.at.get(id)))), { relIds, firstEdge, noteIds } = meta, seen = new Set();
  const named = x => (V_OBJ(x) && typeof x.id === 'string' && typeof x.change === 'string' && (relIds.has(x.id) || noteIds.has(x.id)) ? x.id : x); // diff()'s marked copy: the line it names
  let hasStep = false;
  V_ARR(view.edges).forEach((raw, k) => {
    if (isGone(raw)) return null;
    const x = named(raw), p = `${at}.edges[${k}]`;
    if (V_OBJ(x) && x.type === 'c4.Relationship') return out.push(say('error', 'c4-steps', p, [x.id], `step ${typeof x.id === 'string' ? x.id : `at edges[${k}]`} is written in the view: a step names a relationship of the model`));
    if (V_OBJ(x)) return out.push(say('error', 'c4-steps', p, [typeof x.id === 'string' ? x.id : null], `step ${jsonText(typeof x.id === 'string' ? x.id : null)} is written in the view and is no relationship: a step names a relationship of the model`));
    if (typeof x !== 'string' || !(relIds.has(x) || noteIds.has(x))) return out.push(say('error', 'c4-steps', p, [String(x)], `step ${jsonText(String(x))} is no relationship of the model`));
    if (!relIds.has(x)) return null;
    const e = firstEdge.get(x);
    if (c4LineRemoved(view, e)) return null;
    hasStep = true;
    if (seen.has(x)) return out.push(say('error', 'c4-steps', p, [x], `${x} is a step twice: each relationship is one step`));
    seen.add(x); const gone = [e.from, e.to].filter(id => !ends.has(id));
    if (gone.length) out.push(say('warning', 'c4-steps', p, [x, ...gone], `${x}, from ${q(e.from)} to ${q(e.to)}, is not drawn: the view ${gone.map(id => (pic.open.has(id) ? `draws ${q(id)} as a boundary` : `does not show ${q(id)}`)).join(' and ')}`)); return null; });
  if (liveView && !hasStep) out.push(say('warning', 'c4-steps', `${at}.edges`, [], `view ${jsonText(String(view.id))} lists no step: a dynamic view draws its steps alone`));
  return out;
}
function dynDescribe(model, viewId) {
  const v = V_ARR(model && model.views).find(x => V_OBJ(x) && x.id === viewId); if (!v) throw new Error(`umlimator: no view ${jsonText(viewId)}`);
  const { steps, notes, pic } = dynDrawn(model, v), box = new Map(c4Pic(model, v).boxes.map(b => [b.id, b]));
  // the comment links it draws counted too, as the static views' and the flowchart's headers count theirs (audit 30)
  const lines = notes.length ? `, ${vPlural(steps.length, 'step')} and ${vPlural(notes.length, 'comment link')}` : ` and ${vPlural(steps.length, 'step')}`;
  return [`${labelOr(v.title, v.id)}: a C4 dynamic diagram of ${vPlural(pic.ids.length, 'element')}${lines}.`,
    ...readingOrder(pic).map(id => (box.has(id) ? box.get(id).aria : c4NodeName(pic.at.get(id)))), ...steps.map(({ e, k }) => dynName(e, k, pic)), ...notes.map(e => c4LineName(e, pic))].map(t => t.replace(/\.?$/, '.')).join('\n');
}
/* moveTo(model, view, id, at): a step one place earlier or later (Alt + arrows, { by }), or to { index } in view.edges. A
   card, or a line dropped where there is no slot: null, the canvas's own */
function dynMoveTo(model, view, id, at) {
  if (!V_OBJ(view) || !V_OBJ(at)) return null;
  const steps = dynSteps(model, view), k = steps.findIndex(s => s.e.id === id);
  if (k < 0) return null;
  if (Number.isInteger(at.index)) return at.index === steps[k].i ? [] : [{ op: 'move', id, view: view.id, index: at.index }];
  if (!Array.isArray(at.by)) return null;
  const to = k + Math.sign((+at.by[0] || 0) + (+at.by[1] || 0));
  return to < 0 || to >= steps.length || to === k ? [] : [{ op: 'move', id, view: view.id, index: steps[to].i }];
}
// connect: a relationship between two shown elements is a step: the model's own when one joins them and is not a step yet,
// else a new one (the canvas's add, which lists it last); on a view that lists no steps yet, a new one and the list of it,
// as the add lists nothing on a view without its own list
function dynConnect(model, view, from, to, at, line) {
  if (!V_OBJ(view)) return null;
  // a comment link: refused with no comment at either end, and drawn to a comment, added from it, listed as any step (audit 46)
  if (V_OBJ(line) && line.type === 'uml.CommentLink') { const c = commentConnect(model, view, from, to, line); if (c && !Array.isArray(c)) return c; if (c) return dynConnect(model, view, to, from, at, line) ?? c; }
  const t = V_OBJ(line) && line.type ? line.type : 'c4.Relationship', listed = V_ARR(view.edges);
  if (t === 'c4.Relationship') { const err = c4RelProblem(model, view, from, to); if (err) return err; }
  const r = t === 'c4.Relationship' && c4Index(model).rels.find(e => e.from === from && e.to === to && !listed.includes(e.id));
  if (r) return [{ op: 'set', view: view.id, path: 'edges', value: [...listed, r.id] }];
  if (Array.isArray(view.edges)) return null;
  // no list yet: the line (a relationship or a comment link) and the list of it, else the add would list it nowhere
  const base = t === 'c4.Relationship' ? 'relationship' : 'link', used = vUsed(model); let k = 1; while (used.has(`${base}${k}`)) k++;
  const props = V_OBJ(line) && V_OBJ(line.props) ? { props: copyOf(line.props) } : {};
  return [{ op: 'add', element: { id: `${base}${k}`, type: t, from, to, ...props } }, { op: 'set', view: view.id, path: 'edges', value: [`${base}${k}`] }];
}
// rename: F2 on a step holds its text, "description [technology]": the technology when unchanged, and a number typed before it
// ("3." or "3 ·"), are not the description; what is left is set as its label. Anything else: null, the canvas's own
function dynRename(model, view, id, text) {
  const s = dynSteps(model, view).find(x => x.e.id === id); if (!s) return null;
  return c4Rename(model, view, id, s.k == null ? String(text).trim() : String(text).trim().replace(new RegExp(`^${s.k}\\s*(·|\\.(?!\\S))\\s*`), ''));
}
// add: a container or component added at the view's level (its subject's, §5.1) is owned by the subject, as on that static view
const DYN_PDF_MEMO = new WeakMap();
function dynStepById(model, view) {
  if (!V_OBJ(view)) return null;
  const ns = V_OBJ(model) && Array.isArray(model.nodes) ? model.nodes : null;
  const es = V_OBJ(model) && Array.isArray(model.edges) ? model.edges : null;
  const vs = V_OBJ(model) && Array.isArray(model.views) ? model.views : null;
  const nn = ns ? ns.length : 0, en = es ? es.length : 0, n0 = nn ? ns[0] : undefined, nLast = nn ? ns[nn - 1] : undefined;
  const vn = Array.isArray(view.nodes) ? view.nodes : null, vnl = vn ? vn.length : 0;
  const ve = Array.isArray(view.edges) ? view.edges : null, vel = ve ? ve.length : 0;
  const vi = Array.isArray(view.nodeIds) ? view.nodeIds : null, vil = vi ? vi.length : 0;
  const vp = view.present, subj = view.subject, dg = view.diagram;
  const c = DYN_PDF_MEMO.get(view);
  if (c && c.en === en && c.vn === vn && c.vnl === vnl && c.ve === ve && c.vel === vel && c.vi === vi && c.vil === vil && c.vp === vp && c.subj === subj && c.dg === dg
    && (vnl > 0 ? (c.model === model || (c.views === vs && c.edges === es && c.nn === nn && c.n0 === n0 && c.nLast === nLast))
      : (c.model === model && c.nodes === ns && c.edges === es && c.views === vs && c.nn === nn && c.vnl === 0))) return c.byId;
  const byId = new Map();
  for (const s of dynSteps(model, view)) if (!byId.has(s.e.id)) byId.set(s.e.id, s);
  DYN_PDF_MEMO.set(view, { model, nodes: ns, edges: es, views: vs, nn, en, n0, nLast, vn, vnl, ve, vel, vi, vil, vp, subj, dg, byId });
  return byId;
}
function dynAdd(model, view, entry, label) {
  if (!V_OBJ(view)) return null;
  const lvl = dynLevel(model, view);
  if (!lvl) {
    if (V_OBJ(entry) && (entry.type === 'c4.Container' || entry.type === 'c4.Component')) {
      const w = C4_WORD[entry.type].toLowerCase(), ow = entry.type === 'c4.Container' ? 'a software system' : 'a container';
      return { error: `${c4A(w).replace(/^./, c => c.toUpperCase())} is owned by ${ow}: a dynamic view needs a ${entry.type === 'c4.Container' ? 'software system or container' : 'container'} subject` };
    }
    return null;
  }
  return C4_DEF.edits.add(model, { ...view, diagram: lvl }, entry, label);
}
const DYN_DEF = { ...C4_DEF,
  untypedLine: null, // a line of no notation is no step: not drawn, said by c4-steps (audit 30)
  title: 'C4 dynamic diagram',
  layout: dynGeo,
  boxEdges: undefined,
  impliedEdges: undefined,
  drawn: (model, view) => { const { steps, notes } = dynDrawn(model, view); return [...steps.map(s => s.e.id), ...notes.map(e => e.id)]; }, // its steps and notes' links (audit 38)
  drawnKeys: undefined, // diff() compares its drawn: a dynamic view draws no implied line
  validate: dynProblems,
  rules: V_RULES,
  describe: dynDescribe,
  // the PDF's lines table: a step's number before its text, as drawn
  text: (model, view, id) => { const t = C4_DEF.text(model, view, id), s = dynStepById(model, view)?.get(id); return s && s.k != null ? [String(s.k), t].filter(V_HAS).join(' · ') : t; },
  edits: { ...C4_DEF.edits, add: dynAdd, connect: dynConnect, moveTo: dynMoveTo, rename: dynRename },
  listedEdges: true, // draws only view.edges when given, none when omitted
  steps: true, // its lines are numbered by their order in view.edges: diff() says a reorder (audit 18)
};

/* ---- the deployment view (§7.5.3) ---- */
const depTag = x => `[Deployment Node${V_HAS(V_P(x).technology) ? ': ' + V_P(x).technology : ''}]`;
const depOf = (I, x) => { const c = I.at.get(V_P(x).container); return c && c.type === 'c4.Container' ? c : null; };
// "Deployment node Web server, Ubuntu 24.04 LTS: The web tier's server"; "Instance of container Shop API, Python, FastAPI: …"
function depNodeName(I, x) {
  if (x.type === 'c4.DeploymentNode') { const P = V_P(x); return `Deployment node ${vName(x)}${V_HAS(P.technology) ? ', ' + P.technology : ''}${V_HAS(P.description) ? ': ' + P.description : ''}`; }
  if (x.type === 'c4.ContainerInstance') { const c = depOf(I, x), s = c ? c4NodeName(c) : `container ${vName(x)}, of no container`; return 'Instance of ' + s[0].toLowerCase() + s.slice(1); }
  return c4NodeName(x);
}
// a deployment node holding something: a solid box, its name over "[Deployment Node: technology]" in a header as tall as the
// deployment type's (head 15 px more), so the layout measures the title at 12 px and the box is as wide as it
const V_HEAD = 15;
// A name the author broke (a Mermaid <br>): a line each, 16 px apart, the tag under the last, the head grown for them (depPic, audit 23)
const V_LH = 16;
SHAPE['c4-node'] = { frame: f => { const line = (t, dy, wt, px, fill) => brLines(t).map((l, i) => `<text class="family-title" x="${r2(f.x + 12)}" y="${r2(f.y + dy + i * V_LH)}" fill="${fill}" style="font:${wt} ${px}px var(--um-sans, sans-serif)" data-t="ft" data-o="${esc(f.id)}">${esc(fit(l, px, f.w - 24))}</text>`).join('');
  return `<rect class="family-box" x="${f.x}" y="${f.y}" width="${f.w}" height="${f.h}" rx="6" fill="none" stroke="var(--um-muted)" stroke-width="1.4"/>`
    + (f.kw ? line(f.name, 17, 600, 12, 'var(--um-text)') + line(f.kw, 17 + V_HEAD + (brLines(f.name).length - 1) * V_LH, 400, 11, 'var(--um-muted)') : line(f.title ?? f.label ?? f.id, 17, 600, 12, 'var(--um-text)')); } };
const DEP_LOOK = { boxTypes: ['c4.DeploymentNode'], qualify: false, shape: () => 'c4-node', word: () => 'Deployment node' };
function depPic(model, view, _I = null, _ownIdx = null) {
  const ghost = c4Ghost(view), pic = ownersOn(model, view, { ...DEP_LOOK, ghost }, _ownIdx), I = _I || c4Index(model); // a removed card opens no box (c4Pic's, audit 54)
  const idSet = new Set(pic.ids), ids = [...pic.ids];
  Object.defineProperty(ids, 'includes', { value(x, from) { return arguments.length > 1 && from !== 0 ? Array.prototype.includes.call(this, x, from) : idSet.has(x); } });
  const boxes = pic.boxes.map(b => { const x = pic.at.get(b.id), held = pic.counted(b.id).map(id => pic.at.get(id)), k = new Map(); // live ones only (audit 55)
    held.forEach(y => { const w = (C4_WORD[y.type] || 'element').toLowerCase(); k.set(w, (k.get(w) || 0) + 1); });
    return { ...b, title: `${vName(x)} ${depTag(x)}`, name: vName(x), kw: depTag(x), head: V_HEAD + (brLines(vName(x)).length - 1) * V_LH, aria: `Deployment node ${vName(x)}${V_HAS(V_P(x).technology) ? ', ' + V_P(x).technology : ''}${k.size ? `, a box holding ${[...k].map(([w, c]) => vPlural(c, w)).join(', ')}` : ''}` }; });
  return { ...pic, ids, idSet, I, boxes, ghost, nameOf: x => vName(x.type === 'c4.ContainerInstance' && depOf(I, x) || x) }; // an instance named as drawn: its container's name
}
// the key: a deployment node, each instance's look (as its container's), the relationship and the implied line
function depLegend(nodes, edges, boxes) {
  const els = [...new Map(nodes.filter(n => n.type === 'c4.ContainerInstance').map(n => [`${n.sh} ${n.ext}`, n])).values()];
  return [...(boxes.length || nodes.some(n => n.type === 'c4.DeploymentNode') ? [vItem('Deployment node', 'a host, runtime or device; it holds what runs on it', '<rect x="3" y="2" width="22" height="12" rx="3" fill="none" stroke="var(--um-muted)" stroke-width="1.4"/>')] : []),
    ...els.map(n => vItem(`Container instance${n.sh !== 'box' ? ', ' + n.sh : ''}${n.ext ? ', external' : ''}`, 'a container deployed here, drawn as its container', vSwatch(n.ext))), ...vLines(edges)];
}
function depGeo({ model, view, pos, memo }) {
  const pic = depPic(model, view), I = pic.I, { own, implied } = c4Lines(model, view, pic), P = id => (V_OBJ(pos) && Object.hasOwn(pos, id) ? pos[id] : [0, 0]);
  const nodes = pic.ids.filter(id => !pic.open.has(id)).map(id => { const x = pic.at.get(id), base = { id, type: x.type, col: P(id)[0], row: P(id)[1], aria: depNodeName(I, x) };
    if (x.type === 'uml.Comment') { const d = { ...base, label: vName(x), kind: 'file', shape: 'note' }; return { ...d, ...SHAPE.note.size(d) }; }
    // an instance as its container; a deployment node holding nothing shown as the map's node; anything else (c4-level's error) as itself
    const c = x.type === 'c4.ContainerInstance' ? depOf(I, x) || x : x, dn = x.type === 'c4.DeploymentNode', ext = !dn && c4Ext(c);
    // an instance reads its container: drawn as it, it shows the container's change on the diff page (audit 46)
    const d = { ...base, ...(c !== x ? { reads: [c.id] } : {}), label: vName(c), kind: ext ? 'external' : 'frontend', shape: 'c4', sh: dn ? 'node' : c4Shape(c), ext, tag: dn ? depTag(x) : c === x && x.type === 'c4.ContainerInstance' ? '[Container]' : c4TagOf(c), desc: V_P(dn ? x : c).description };
    return { ...d, ...SHAPE.c4.size(d) }; });
  const edges = [...own.map(e => { const note = e.type === 'uml.CommentLink', label = note ? '' : c4LineLabel(e);
    return { id: e.id, _id: e.id, type: e.type, from: e.from, to: e.to, label: label || undefined, end: c4LineLook(e, V_LINE), aria: c4LineName(e, pic), cut: 280 }; }),
  ...implied.map(e => ({ id: e.id, _id: e.id, type: 'c4.Relationship', from: e.from, to: e.to, implied: e.of.map(r => r.id), reads: e.via, end: V_LINE.implied, aria: c4LineName(e, pic), cut: 280,
    ...c4ImpliedProps(e.of, V_HAS) }))];
  edges.push(...c4Gone(view, nodes, edges, pic, V_LINE)); // an implied line the model before a diff drew (audit 47)
  const g = layoutTyped({ nodes, edges, ...(pic.boxes.length ? { containers: pic.boxes } : {}), direction: view.direction === 'down' ? 'down' : 'right',
    gap: 48, rgap: 64, labelGaps: true, repair: false, reroute: false, shutBoxes: 2 }, memo);
  return { ...g, ...vLift(g), legend: depLegend(nodes, edges, pic.boxes), order: [...readingOrder(pic), ...edges.map(e => e.id)] };
}
function depProblems(model, view) {
  if (!V_OBJ(view)) return c4Problems(model, view);
  const ctx = c4Ctx(model, view), I = ctx.I, meta = ctx.meta, vi = ctx.viewIdx.get(view) ?? -1, at = vi >= 0 ? `views[${vi}]` : 'view';
  const out = c4StaticProblems(ctx, model, view, vi);
  const dp = depPic(model, view, I, ctx.ownIdx);
  const say = (level, rule, path, ids, msg) => out.push({ level, rule, path, ids: ids.filter(x => x != null), message: `${rule}: ${msg}` }), q = id => JSON.stringify(I.at.has(id) ? dp.nameOf(I.at.get(id)) : String(id)); // an instance as drawn
  const kind = id => c4Word(I.at.get(id)).toLowerCase(), a = c4A, rawSubj = I.at.get(view.subject), subj = rawSubj && !isGone(rawSubj) ? rawSubj : null; // a kind from another family in words (audit 24)
  const rawIds = V_ARR(view.nodeIds), liveView = !(isGone(view) || (rawIds.length > 0 && rawIds.every(id => c4OvGone(view, id) || isGone(I.at.get(id)))));
  const liveIds = dp.ghost ? new Set([...dp.idSet].filter(id => !dp.ghost(id) && !isGone(I.at.get(id)) && !c4OvGone(view, id))) : dp.idSet;
  const near = c4NearIn(I, liveIds);
  if (liveView && view.subject != null && !(rawSubj && isGone(rawSubj)) && (!subj || subj.type !== 'c4.SoftwareSystem')) say('error', 'c4-subject', `${at}.subject`, [view.subject], `its subject ${q(view.subject)} ${subj ? 'is ' + a(kind(view.subject)) : 'names no element'}: a deployment view is of a software system or of all`);
  rawIds.forEach((id, k) => { const x = I.at.get(id); if (!x || isGone(x) || c4OvGone(view, id) || x.type === 'uml.Comment') return;
    if (x.type !== 'c4.DeploymentNode' && x.type !== 'c4.ContainerInstance') return say('error', 'c4-level', `${at}.nodeIds[${k}]`, [id], `${q(id)}, ${a(kind(id))}, is not drawn in a deployment view`);
    const c = x.type === 'c4.ContainerInstance' && depOf(I, x);
    if (c && !isGone(c) && subj && subj.type === 'c4.SoftwareSystem' && !I.holds(subj.id, c.id))
      say('error', 'c4-level', `${at}.nodeIds[${k}]`, [id, c.id], `${q(id)}, an instance of ${q(c.id)}, is not drawn in a deployment view of ${q(subj.id)}: ${q(c.id)} is not one of its containers`); });
  const idxMap = list => { const m = new Map(); list.forEach((x, i) => { if (!m.has(x)) m.set(x, i); }); return m; };
  const mAt = ctx.mAt, vEdges = V_ARR(view.edges);
  let vAt = null;
  const edgePath = e => mAt.has(e) ? `edges[${mAt.get(e)}]` : `${at}.edges[${(vAt ||= idxMap(vEdges)).get(e) ?? -1}]`;
  c4OwnLines(model, view, dp).own.forEach(e => { if (c4LineRemoved(view, e) || e.type !== 'c4.Relationship' || V_HAS(e.label)) return;
    say('warning', 'c4-label', `${edgePath(e)}.label`, [e.id, e.from, e.to], `${e.id}, from ${q(e.from)} to ${q(e.to)}, has no description`); });
  // a relationship whose end is, or lies in, a node drawn as a box: a line ends on an element, so it is not drawn (§5.2 lifts onto
  // a node holding nothing shown only)
  const checkBoxLine = r => {
    if (c4LineRemoved(view, r)) return;
    const a = near(r.from, true), b = near(r.to, true); if (a == null || b == null || a === b || I.holds(b, a) || I.holds(a, b)) return;
    const box = [a, b].filter(x => dp.open.has(x)); if (!box.length) return;
    say('warning', 'c4-box-line', edgePath(r), [r.id, ...box], `${r.id}, from ${q(r.from)} to ${q(r.to)}, is not drawn: the view draws ${box.map(q).join(' and ')} as a box, which no line ends on`);
  };
  if (dp.open.size) {
    const cand = new Set();
    for (const b of dp.boxes) if (b.parent == null) for (const idx of ctx.relsForBox(b.id)) cand.add(idx);
    const idxs = [...cand];
    if (idxs.length > 1) idxs.sort((a, b) => a - b);
    for (const idx of idxs) checkBoxLine(I.rels[idx]);
  }
  for (const e of vEdges) if (V_OBJ(e) && e.type === 'c4.Relationship' && !meta.relSet.has(e)) checkBoxLine(e);
  c4NoteBox(model, view, dp, say, q, ctx, vi);
  if (liveView && !V_HAS(view.title)) say('warning', 'c4-title', `${at}.title`, [], `view ${jsonText(view.id)} has no title`);
  return out;
}
function depDescribe(model, viewId) {
  const v = V_ARR(model && model.views).find(x => V_OBJ(x) && x.id === viewId); if (!v) throw new Error(`umlimator: no view ${jsonText(viewId)}`);
  const pic = depPic(model, v), { own, implied } = c4Lines(model, v, pic), box = new Map(pic.boxes.map(b => [b.id, b]));
  return [`${labelOr(v.title, v.id)}: a C4 deployment diagram of ${vPlural(pic.ids.length, 'element')} and ${c4Count(own, implied)}.`,
    ...readingOrder(pic).map(id => (box.has(id) ? box.get(id).aria : depNodeName(pic.I, pic.at.get(id)))), ...[...own, ...implied].map(e => c4LineName(e, pic))].map(t => t.replace(/\.?$/, '.')).join('\n');
}
// the containers an instance may be of: on a view of a software system its own (c4-level), else every one
const depCs = (I, view) => { const s = I.at.get(view.subject), cs = [...I.at.values()].filter(n => n.type === 'c4.Container');
  return s && s.type === 'c4.SoftwareSystem' ? cs.filter(c => I.holds(s.id, c.id)) : cs; };
// the palette's instance: its container picked, put in the view's first deployment node that holds no other (the Owner field
// or a drop into a box moves it). ponytail: the add hook hears no selection on a layered view (no slots), so not "the node selected"
function depAdd(model, view, entry, label) {
  if (!V_OBJ(entry) || entry.type !== 'c4.ContainerInstance') return null;
  const I = c4Index(model), cs = depCs(I, view), ids = V_ARR(view.nodeIds).filter(id => (I.at.get(id) || {}).type === 'c4.DeploymentNode');
  const into = ids.find(id => !ids.some(o => (I.at.get(o) || {}).parent === id));
  if (into == null) return { error: 'Add a deployment node first: an instance runs on one' };
  if (!cs.length) return { error: view.subject != null ? 'The view\'s system has no container to deploy' : 'The model has no container to deploy' };
  const used = vUsed(model);
  return { pick: cs.map(vName), then: i => { const c = cs[i], b = `${c.id}-instance`; let id = b, k = 2; while (used.has(id)) id = `${b}-${k++}`;
    return [{ op: 'add', element: { id, type: 'c4.ContainerInstance', label: V_HAS(label) ? label : vName(c), parent: into, props: { container: c.id } }, view: view.id }]; } };
}
// T on an instance: its container, picked among the model's; else as on a static view (T, D)
function depKey(model, view, ids, key) {
  const I = c4Index(model), x = I.at.get(ids.at(-1));
  if (!(key === 't' || key === 'T') || !x || x.type !== 'c4.ContainerInstance') return c4Key(model, view, ids, key);
  const cs = depCs(I, view);
  // its label follows, the name the outline and the Name field show: an instance is named as its container (a stale one mends)
  return { pick: cs.map(vName), then: i => (cs[i].id === V_P(x).container ? [] : [{ op: 'set', id: x.id, path: 'props.container', value: cs[i].id },
    ...(vName(x) !== vName(cs[i]) ? [{ op: 'set', id: x.id, path: 'label', value: vName(cs[i]) }] : [])]) };
}
// F2 on an instance: it is drawn and named as its container, so a name of its own would show nowhere; else C4's
const depRename = (model, view, id, text) => ((c4Index(model).at.get(id) || {}).type === 'c4.ContainerInstance' ? { error: 'An instance is named as its container: T picks another container' } : c4Rename(model, view, id, text));
// the Owner field: an instance's and a deployment node's deployment nodes
function depOwners(model, x) {
  if (!V_OBJ(x) || x.from != null || (x.type !== 'c4.ContainerInstance' && x.type !== 'c4.DeploymentNode')) return c4Owners(model, x);
  const I = c4Index(model); // not the node itself nor a node inside it (the core refuses a cycle)
  const B = c4Blocks(model, x.id); // nor one a relationship of it would then join to its own part (audit 76)
  return V_ARR(model.nodes).filter(n => V_OBJ(n) && n.type === 'c4.DeploymentNode' && n.id !== x.id && !I.holds(x.id, n.id) && B(n.id) == null).map(n => ({ id: n.id, label: vName(n) }));
}
// some deployment view lists x and draws it as a leaf, where its description shows (depGeo's desc); memo: validate()'s, so
// each view's ids and depPic are worked out once a run, not once a node (audit 46)
const depLeaf = (model, x, memo = new Map()) => V_ARR(model && model.views).some(v => { if (!V_OBJ(v) || v.diagram !== 'c4.deployment') return false;
  if (!memo.has(v)) memo.set(v, { ids: new Set(V_ARR(v.nodeIds)), pic: null }); const s = memo.get(v);
  return s.ids.has(x.id) && !(s.pic || (s.pic = depPic(model, v))).open.has(x.id); });
const DEP_DEF = {
  title: 'C4 deployment diagram',
  elements: [{ type: 'c4.DeploymentNode', label: 'Deployment node' }, { type: 'c4.ContainerInstance', label: 'Container instance', name: false }, { type: 'uml.Comment', label: 'Comment' }],
  lines: C4_DEF.lines,
  // a node's description is drawn on it as a leaf, never on a box (depPic's open): said "drawn as" only when a view draws it so (audit 45)
  props: { 'c4.DeploymentNode': [{ key: 'description', label: 'Description', kind: 'text', drawn: depLeaf }, { key: 'technology', label: 'Technology', kind: 'text' }],
    'c4.ContainerInstance': [{ key: 'container', label: 'Container (id; T picks it)', kind: 'text' }], 'c4.Relationship': C4_DEF.props['c4.Relationship'], 'uml.CommentLink': [] },
  layout: depGeo,
  boxes: (model, view) => depPic(model, view).boxes,
  impliedEdges: (model, view) => c4ImpliedEdges(model, view, depPic),
  owners: depOwners,
  ownerRequired: C4_DEF.ownerRequired,
  drawn: (model, view) => { const { own, implied } = c4Lines(model, view, depPic(model, view)); return [...own.map(e => e.id), ...implied.flatMap(l => l.of.map(r => r.id))]; }, // as C4_DEF's (audit 38)
  drawnKeys: (model, view) => c4Keys(c4Lines(model, view, depPic(model, view))), // as C4_DEF's (audit 41)
  validate: depProblems,
  rules: DEP_RULES,
  describe: depDescribe,
  // a deleted container takes its instances (§3, Q7); read for every view, whichever type declares it
  refs: { 'c4.ContainerInstance': { 'props.container': 'cascade named' } }, // named: a renamed container's instances named as it follow (apply)
  word: C4_DEF.word,
  rows: (model, view, id) => { const I = c4PdfIdx(model), x = I.at.get(id); if (!x) return null; const P = V_P(x);
    if (x.type === 'c4.DeploymentNode') return [...(V_HAS(P.technology) ? [P.technology] : []), ...(V_HAS(P.description) ? [P.description] : [])];
    if (x.type !== 'c4.ContainerInstance') return C4_DEF.rows(model, view, id);
    const c = depOf(I, x); return [`Instance of ${c ? vName(c) : 'no container'}`, ...(c ? C4_DEF.rows(model, view, c.id) : [])]; },
  text: C4_DEF.text,
  edits: { add: depAdd, key: depKey, rename: depRename, connect: C4_DEF.edits.connect, owner: C4_DEF.edits.owner }, // a comment link (audit 46); a relationship joining an element and its own owner (audit 76)
};

const C4_VIEW_TYPES = [registerDiagramType('c4.dynamic', DYN_DEF), registerDiagramType('c4.deployment', DEP_DEF)];

export { C4_VIEW_TYPES, DYN_DEF, DEP_DEF, V_RULES, DEP_RULES, dynSteps, dynAdd, dynLevel, dynGeo, dynProblems, dynDescribe, dynMoveTo, dynConnect, depPic, depGeo, depProblems, depDescribe, depNodeName, depAdd, depKey, depOwners };
