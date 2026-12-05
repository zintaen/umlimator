import { aWord, countOf, everyOwn, registerDiagramType } from '../core/registry.js';
import { esc, fit, textW, widest } from '../core/text.js';
import { SHAPE, r2 } from '../draw/shapes.js';
import { brLines } from '../typed/draw.js';
import { layoutTyped } from '../typed/layout.js';
import { commentConnect, commentLinkProblems, lineItem, lineRename, treeHolds, umlModelMemo, umlViewMemo } from './class.js'; // SHAPE.note, a comment's look too
import { defOwner, lineInside, lineRemoved, modelLines, ownIndex, ownersOn, readingOrder, umlPassMemo, viewLines } from './owners.js';
import { SN_SAY, STRUCT_RULES, snKindName, snKindWord, structProblems } from './structure.js'; // SHAPE.artifact and SHAPE.component too
import { usedIds, jsonText, labelOr, elName, isGone } from '../core/model.js';

/* ---------- the deployment diagram, uml.deployment (work package 5.5, notes/stage-5.md §10.3) ----------
   Nodes, devices and execution environments (UML's cube: a front face with a top and a right face 10 px deep), each a box
   when it holds something shown, nested to any depth; artifacts and deployment specifications (src/uml/structure.js's
   artifact), deployed by nesting or by a «deploy» line; components, what an artifact manifests (the component look);
   communication paths with their labels, dependencies and comments. Laid out by layoutTyped from the host's ranking with a
   small gap, gapAfter's per-column widening, labelGaps and paths cut at 280 px (§8); repair and reroute off (§14). A cube
   box's frame holds its faces (10 px more padding), so the layout and check() see them; a line ending on its outline's
   slanted corner is drawn on to it, on a copy (§2.4). Ships in lib/umlimator-all.js only. */

const DP_OBJ = x => x !== null && typeof x === 'object' && !Array.isArray(x), DP_ARR = x => (Array.isArray(x) ? x : []);
const DP_HAS = x => x != null && x !== '';
const dpName = elName;
const dpStereo = x => DP_ARR(DP_OBJ(x.props) ? x.props.stereotypes : null).filter(DP_HAS).map(String);
const dpPlural = countOf; // "2 classes", not "2 classs" (audit 32)
const DP_TARGETS = ['uml.Node', 'uml.Device', 'uml.ExecutionEnvironment'], DP_ARTIFACTS = ['uml.Artifact', 'uml.DeploymentSpecification'];
const DP_LINES = ['uml.Deployment', 'uml.Manifestation', 'uml.CommunicationPath', 'uml.Dependency', 'uml.CommentLink'];
const DP_WORD = { 'uml.Node': 'Node', 'uml.Device': 'Device', 'uml.ExecutionEnvironment': 'Execution environment', 'uml.Artifact': 'Artifact',
  'uml.DeploymentSpecification': 'Deployment specification', 'uml.Component': 'Component', 'uml.Comment': 'Comment' };
const dpWord = x => (Object.hasOwn(DP_WORD, x.type) ? DP_WORD[x.type] : snKindName(x.type)); // a kind outside the view's own in words: "Use case" (audit 23)
const DP_KW = { __proto__: null, 'uml.Device': 'device', 'uml.ExecutionEnvironment': 'executionEnvironment' };

/* ---- the cube (§9.1): SHAPE.node's outline and inset, 10 px deep, in the typed look's paint; closed a node, open a frame ---- */
const DP = { d: 10, head: 15, pad: 10, name: 12, nlh: 16, st: 11, sth: 14, minW: 120, maxW: 320, minH: 60 };
// a name the author broke (a Mermaid <br>): a line each, 16 px apart, the cube as wide as the widest and taller by the rest (audit 23)
const dpParts = n => { const st = [...(DP_KW[n.type] ? [DP_KW[n.type]] : []), ...DP_ARR(n.stereotypes)].map(t => `«${t}»`), name = brLines(n.label);
  return { st, name, w: Math.ceil(Math.min(DP.maxW, Math.max(DP.minW, widest(st, t => textW(t, DP.st) + 2 * DP.pad), widest(name, l => textW(l, DP.name) + 2 * DP.pad))) + DP.d),
    h: Math.max(DP.minH, DP.d + 16 + st.length * DP.sth + name.length * DP.nlh) }; };
const dpOut = (n, g = 0) => { const p = DP.d, x = n.x - g, y = n.y - g, w = n.w + 2 * g, h = n.h + 2 * g;
  return `M${r2(x)} ${r2(y + p)}L${r2(x + p)} ${r2(y)}H${r2(x + w)}V${r2(y + h - p)}L${r2(x + w - p)} ${r2(y + h)}H${r2(x)}Z`; };
const dpText = (x, y, t, px, wt, fill, cls, more = '') => `<text x="${r2(x)}" y="${r2(y)}" text-anchor="middle" class="${cls}"${more} fill="${fill}" style="font:${wt} ${px}px var(--um-sans, sans-serif)">${esc(t)}</text>`;
SHAPE.cube = {
  size: n => { const p = dpParts(n); return { w: p.w, h: p.h }; },
  out: dpOut, face: n => [n.y + DP.d, n.y + n.h],
  inset(n, s, t) { const p = DP.d; return s === 'L' ? Math.max(0, n.y + p - t) : s === 'R' ? Math.max(0, t - n.y - n.h + p) : s === 'T' ? Math.max(0, n.x + p - t) : Math.max(0, t - n.x - n.w + p); },
  draw(n) {
    const { x, y, w, h } = n, p = DP.d, P = dpParts(n), cx = x + (w - p) / 2, max = w - p - 2 * DP.pad;
    let ty = y + p + (h - p - P.st.length * DP.sth - P.name.length * DP.nlh) / 2;
    const tx = P.st.map(t => { const s = dpText(cx, ty + 11, fit(t, DP.st, max), DP.st, 400, 'var(--um-muted)', 'c-st'); ty += DP.sth; return s; });
    P.name.forEach((l, i) => tx.push(dpText(cx, ty + 12 + i * DP.nlh, fit(l, DP.name, max), DP.name, 600, 'var(--um-text)', 'c-name', ` data-o="${esc(n.id)}"`)));
    return `<g class="node cube" data-id="${esc(n.id)}" data-shape="cube" tabindex="-1" role="img" aria-label="${esc(n.aria || `${dpWord(n)} ${n.label ?? ''}`)}">`
      + `<path d="${dpOut(n)}" class="n-mask"/><path d="${dpOut(n)}" class="n-body" fill="var(--um-stage-bg)" stroke="var(--um-muted)"/>`
      + `<path d="M${r2(x)} ${r2(y + p)}H${r2(x + w - p)}V${r2(y + h)}M${r2(x + w - p)} ${r2(y + p)}L${r2(x + w)} ${r2(y)}" class="n-det" fill="none" stroke="var(--um-muted)"/>`
      + `<g class="c-head" data-band="${r2(y + p)} ${r2(y + h)}">${tx.join('')}</g></g>`;
  },
  // open: the frame holds the cube as a closed one does (its pad is 10 px more, dpPic), the front face its rect, the top and
  // right faces inside the frame; the box's title at the top left of its header room: the keyword and stereotypes (f.kw) on
  // a line above the name, as UML 2.5.1 draws them, in 24 px and the box's head more (dpPic); with neither, the name alone. A name
  // the author broke: a line each, 16 px apart, in the head dpPic grew for them (audit 23)
  frame: f => { const p = DP.d, { x, y, w, h } = f, line = (t, dy) => brLines(t).map((l, i) => `<text class="family-title" x="${r2(x + 12)}" y="${r2(y + p + dy + i * DP.nlh)}" fill="var(--um-text)" style="font:600 12px var(--um-sans, sans-serif)" data-t="ft" data-o="${esc(f.id)}">${esc(fit(l, 12, w - p - 24))}</text>`).join('');
    return `<rect class="family-box" x="${x}" y="${r2(y + p)}" width="${r2(w - p)}" height="${r2(h - p)}" stroke="var(--um-muted)"/>`
      + `<path d="M${r2(x)} ${r2(y + p)}L${r2(x + p)} ${r2(y)}H${r2(x + w)}V${r2(y + h - p)}L${r2(x + w - p)} ${r2(y + h)}M${r2(x + w - p)} ${r2(y + p)}L${r2(x + w)} ${r2(y)}" class="dp-face" fill="none" stroke="var(--um-muted)"/>`
      + (f.kw ? line(f.kw, 17) + line(f.name, 17 + DP.head) : line(f.title ?? f.label ?? f.id, 17)); },
};

/* ---- the view read: its boxes (§7), its lines, and every element's words ---- */
const DP_LOOK = { boxTypes: DP_TARGETS, qualify: false, shape: () => 'cube', word: dpWord };
// view: its own lines too (view.edges objects, drawn as the model's are: viewLines), so a «deploy» or a «manifest» line it alone
// draws counts in names and rows as a model one does, as the component view's (audit 25)
function dpIndex(model, view) {
  const at = new Map(); DP_ARR(model && model.nodes).forEach(n => { if (DP_OBJ(n) && typeof n.id === 'string' && !at.has(n.id)) at.set(n.id, n); });
  const V = DP_OBJ(view) ? DP_ARR(model && model.views).find(x => x === view) || DP_ARR(model && model.views).find(x => DP_OBJ(x) && x.id === view.id) : null; // a copy by its id
  const E = viewLines(model, V).map(([e]) => e).filter(e => DP_OBJ(e) && typeof e.id === 'string');
  let byTo = null, byFrom = null;
  const indexEdges = () => { if (byTo) return; byTo = new Map(); byFrom = new Map();
    const put = (m, t, id, e) => { let g = m.get(t); if (!g) m.set(t, g = new Map()); let a = g.get(id); if (!a) g.set(id, a = []); a.push(e); };
    E.forEach(e => { put(byTo, e.type, e.to, e); put(byFrom, e.type, e.from, e); }); };
  const into = (t, id) => (indexEdges(), byTo.get(t)?.get(id) || []), outOf = (t, id) => (indexEdges(), byFrom.get(t)?.get(id) || []);
  // what is deployed on a target: the artifacts it owns, then those a «deploy» line brings, each once
  // live: not one diff() drew back removed, nor through a removed «deploy» line, as the model after counts them (audit 55)
  const gone = isGone;
  // the artifacts each target owns, in the model's order, indexed once (audit 72: every node's name looked through the whole model)
  let owned = null; const ownedBy = id => { if (!owned) { owned = new Map(); at.forEach(n => { if (DP_ARTIFACTS.includes(n.type)) { if (!owned.has(n.parent)) owned.set(n.parent, []); owned.get(n.parent).push(n); } }); } return owned.get(id) || []; };
  const deployed = (id, live) => [...new Set([...ownedBy(id).filter(n => !(live && gone(n))).map(n => n.id),
    ...into('uml.Deployment', id).filter(e => !(live && gone(e))).map(e => e.from).filter(x => at.has(x) && DP_ARTIFACTS.includes(at.get(x).type) && !(live && gone(at.get(x))))])];
  // does a hold b, at any depth
  const holds = treeHolds(at);
  return { at, E, into, outOf, deployed, holds };
}
// the view's boxes, each titled with its keyword and stereotypes and named as §10.3 says
function dpPic(model, view, _ctx = null) {
  const ctx = _ctx || dpCtx(model, view, 1), pic = ownersOn(model, view, DP_LOOK, ctx.ownIdx), I = ctx.idxForView(view);
  // a box with a keyword or stereotypes: they go on a line above its name (the frame's f.kw, f.name), in DP.head more header room
  const boxes = pic.boxes.map(b => { const x = pic.at.get(b.id), kw = [...(DP_KW[x.type] ? [DP_KW[x.type]] : []), ...dpStereo(x)].map(t => `«${t}»`).join(' ');
    const hd = (kw ? DP.head : 0) + (brLines(dpName(x)).length - 1) * DP.nlh;
    return { ...b, title: kw ? kw + ' ' + dpName(x) : dpName(x), ...(kw ? { kw, name: dpName(x) } : {}), ...(hd ? { head: hd } : {}), aria: dpNodeName(x, pic, I), pad: 12 + DP.d }; });
  return { ...pic, I, boxes };
}
// the lines drawn: those the view lists, or with no list the model's of this type's kinds, between two elements it shows; a
// line from a box to what it holds is left out (the router refuses it)
function dpListed(view, pic) {
  const shown = new Set(pic.ids);
  let list;
  if (Array.isArray(view.edges)) {
    const E = pic.I.byId || new Map(pic.I.E.map(e => [e.id, e]));
    list = [...new Set(view.edges.map(x => (typeof x === 'string' ? E.get(x) : x)))];
  } else if (pic.I.dpLinesByFrom) {
    const picked = [];
    for (const f of shown) {
      const es = pic.I.dpLinesByFrom.get(f);
      if (es) for (const rec of es) if (shown.has(rec.e.to)) picked.push(rec);
    }
    if (picked.length > 1) picked.sort((a, b) => a.ord - b.ord);
    return picked.map(r => r.e);
  } else {
    list = pic.I.E.filter(e => DP_LINES.includes(e.type));
  }
  return list.filter(e => DP_OBJ(e) && typeof e.id === 'string' && shown.has(e.from) && shown.has(e.to));
}
const dpLines = (model, view, pic) => dpListed(view, pic).filter(e => !dpInside(pic, e));
const dpInside = (pic, e) => [[e.from, e.to], [e.to, e.from]].some(([b, x]) => pic.open.has(b) && (b === x || pic.I.holds(b, x)));
const DP_KEYWORD = { __proto__: null, 'uml.Deployment': '«deploy»', 'uml.Manifestation': '«manifest»' };
const dpLineLabel = e => [DP_KEYWORD[e.type], ...dpStereo(e).map(t => `«${t}»`), e.label].filter(DP_HAS).join(' ');
const DP_LINE_LOOK = { 'uml.Deployment': { from: 'none', to: 'open', dashed: true }, 'uml.Manifestation': { from: 'none', to: 'open', dashed: true },
  'uml.CommunicationPath': { from: 'none', to: 'none' }, 'uml.Dependency': { from: 'none', to: 'open', dashed: true }, 'uml.CommentLink': { from: 'none', to: 'none', dashed: true } };
const DP_LINE_WORD = { 'uml.Deployment': 'Deployment', 'uml.Manifestation': 'Manifestation', 'uml.CommunicationPath': 'Communication path', 'uml.Dependency': 'Dependency', 'uml.CommentLink': 'Comment link' };
// accessible names (§10.3): "Device Application server, holding 1 execution environment"; "Execution environment Java 21 runtime,
// in Application server, 3 artifacts deployed"; "Artifact shop-api.jar, on Java 21 runtime, manifests Shop API"
const dpManifests = (I, id, all) => I.outOf('uml.Manifestation', id).filter(e => I.at.has(e.to) && (all || (!isGone(e) && !isGone(I.at.get(e.to)))));
function dpNodeName(n, pic, I) {
  if (n.type === 'uml.Comment') return 'Comment: ' + dpName(n);
  const nm = id => dpName(I.at.get(id)), st = dpStereo(n), up = n.parent != null && I.at.get(n.parent), all = pic.gone(n.id), live = y => all || !isGone(y);
  if (DP_ARTIFACTS.includes(n.type)) return SN_SAY.artifact(dpName(n), { spec: n.type === 'uml.DeploymentSpecification', stereotypes: st,
    on: [...new Set([...(up && DP_TARGETS.includes(up.type) && live(up) ? [up.id] : []), ...I.outOf('uml.Deployment', n.id).filter(e => live(e) && I.at.has(e.to) && live(I.at.get(e.to))).map(e => e.to)])].map(nm).join(', ') || null,
    manifests: dpManifests(I, n.id, all).map(e => nm(e.to)) });
  if (n.type === 'uml.Component') return SN_SAY.component(dpName(n), { stereotypes: st });
  const out = [`${dpWord(n)} ${dpName(n)}${st.length ? ` (${st.join(', ')})` : ''}`];
  if (!DP_TARGETS.includes(n.type)) return out[0];
  // the box drawn round it, not a card beside it (audit 32): the owner on the picture, through any the view does not show (audit 33)
  const box = pic.owner(n.id); if (box != null && I.at.has(box)) out.push(`in ${dpName(I.at.get(box))}`);
  const k = new Map(); pic.counted(n.id).map(id => I.at.get(id)).filter(x => !DP_ARTIFACTS.includes(x.type)).forEach(x => { const w = dpWord(x).toLowerCase(); k.set(w, (k.get(w) || 0) + 1); });
  if (k.size) out.push('holding ' + [...k].map(([w, c]) => dpPlural(c, w)).join(', '));
  const d = I.deployed(n.id, !all).length; if (d) out.push(`${dpPlural(d, 'artifact')} deployed`);
  return out.join(', ');
}
// "Communication path HTTPS from Shopper's device to Edge proxy"; "Deployment from routes.conf to Edge proxy"
function dpLineName(e, pic) {
  const nm = id => dpName(pic.at.get(id)), word = Object.hasOwn(DP_LINE_WORD, e.type) ? DP_LINE_WORD[e.type] : 'Line', said = [...dpStereo(e).map(t => `«${t}»`), e.label].filter(DP_HAS).join(' ');
  return e.type === 'uml.CommunicationPath' ? `${word} ${said ? said + ' ' : ''}from ${nm(e.from)} to ${nm(e.to)}` : `${word} from ${nm(e.from)} to ${nm(e.to)}${said ? ': ' + said : ''}`;
}

/* ---- the legend: each line kind drawn. ponytail: copies class.js's legendItem and ends, which it does not export ---- */
const DP_ENDS = { none: '', open: '<path d="M17 4L26 8L17 12" fill="none"/>' };
const DP_SAYS = { 'uml.Deployment': '«deploy»: the artifact runs on the target', 'uml.Manifestation': '«manifest»: the artifact is built from the component',
  'uml.CommunicationPath': 'the two exchange messages', 'uml.Dependency': 'uses the one it points to', 'uml.CommentLink': 'what a comment is about' };
const dpLegend = edges => DP_LINES.filter(t => edges.some(e => e.type === t)).map(t => { const L = DP_LINE_LOOK[t], name = DP_LINE_WORD[t], says = DP_SAYS[t];
  return `<span class="lgi" title="${esc(name + ' — ' + says)}"><svg class="lgs" viewBox="0 0 28 16" aria-hidden="true"><g stroke="var(--um-muted)" stroke-width="1.4" stroke-linejoin="round"><path d="M2 8H${L.to === 'none' ? 26 : 17}"${L.dashed ? ' stroke-dasharray="3 2"' : ''}/>${DP_ENDS[L.to]}</g></svg><b>${esc(name)}</b><span>${esc(says)}</span></span>`; })
  .concat(edges.some(e => !DP_LINES.includes(e.type)) ? [lineItem()] : []); // a kind it does not draw as its own: "Line", its arrow (audit 27)

/* ---- the view laid out (§10.3) ---- */
// on a copy: a label left over a cube box's front face's top or right line (in the box's padding, where check() does not
// look) slides along its line inward, clear of it, if its line runs on that far; families come outermost first
function dpOffFace(e, fams) {
  if (!e.lbl || !e.pts) return e;
  let L = e.lbl;
  for (const f of fams) for (const k of [1, 0]) { // 1: the top line, y = f.y + 10; 0: the right line, x = f.x + f.w - 10
    const at = k ? f.y + DP.d : f.x + f.w - DP.d, o = 1 - k, lo = [L.x, L.y][k], len = [L.w, L.h][k], c = [L.x + L.w / 2, L.y + L.h / 2];
    if (!(lo < at && at < lo + len) || c[o] < (o ? f.y + DP.d : f.x) || c[o] > (o ? f.y + f.h : f.x + f.w - DP.d)) continue;
    const to = k ? at + 2 : at - 2 - len, nc = to + len / 2; // the label's new start along its line, and its centre
    const run = e.pts.slice(1).some((q, i) => { const p = e.pts[i]; return Math.abs(p[o] - c[o]) < .5 && Math.abs(q[o] - c[o]) < .5 && Math.min(p[k], q[k]) <= Math.min(c[k], nc) && Math.max(p[k], q[k]) >= Math.max(c[k], nc); });
    if (run) L = { ...L, [k ? 'y' : 'x']: to };
  }
  return L === e.lbl ? e : { ...e, lbl: L };
}
function dpGeo({ model, view, pos, memo }) {
  const pic = dpPic(model, view), lines = dpLines(model, view, pic), P = id => (DP_OBJ(pos) && Object.hasOwn(pos, id) ? pos[id] : [0, 0]);
  const nodes = pic.ids.filter(id => !pic.open.has(id)).map(id => { const n = pic.at.get(id), st = dpStereo(n);
    const shape = n.type === 'uml.Comment' ? 'note' : DP_TARGETS.includes(n.type) ? 'cube' : DP_ARTIFACTS.includes(n.type) ? 'artifact' : n.type === 'uml.Component' ? 'component' : 'classifier';
    // a classifier of another kind: its kind's keyword first (a class has none), as it is named (audit 15)
    const kw = shape === 'classifier' && n.type !== 'uml.Class' && snKindWord(n.type) ? [snKindWord(n.type)] : [];
    const d = { id, label: dpName(n), type: n.type || 'uml.Node', kind: 'file', shape, stereotypes: [...kw, ...st], ...(shape === 'classifier' ? { compartments: [] } : {}), aria: dpNodeName(n, pic, pic.I), col: P(id)[0], row: P(id)[1] };
    return { ...d, ...SHAPE[shape].size(d) }; });
  const edges = lines.map(e => { const label = dpLineLabel(e);
    return { id: e.id, _id: e.id, type: e.type, from: e.from, to: e.to, label: label || undefined, end: Object.hasOwn(DP_LINE_LOOK, e.type) ? DP_LINE_LOOK[e.type] : { from: 'none', to: 'arrow' }, aria: dpLineName(e, pic),
      ...(e.type === 'uml.CommunicationPath' ? { cut: 280 } : {}), ...(DP_OBJ(e.style) || typeof e.style === 'string' ? { style: e.style } : {}) }; });
  // a small gap with gapAfter's widening, and labelGaps for a label left with no spot (§8, decision 9); stage 2's 12 px padding:
  // a deployment view has no ports (§7); the box pass round a box that holds neither end of a line (shutBoxes 1, audit 71), with
  // crossings weighed first, as a class view's past 30 cards. In a view of up to 20 cards and boxes, the second try with FAR
  // (layoutTyped) and the side swap (layoutPass, audit 70), each kept only with no more lines inside a cube box's faces, which
  // check() does not see (audit 78 left FAR off, as the stress view laid out down so took lines that ran inside them; a ring of
  // four nodes and a leaf then crossed in every direction, audit 81); a bigger view has neither, as each lays it out again
  const g = layoutTyped({ nodes, edges, ...(pic.boxes.length ? { containers: pic.boxes } : {}), direction: view.direction === 'down' ? 'down' : 'right',
    gap: 48, rgap: 56, labelGaps: true, repair: false, reroute: false, shutBoxes: 1, ...(nodes.length + pic.boxes.length <= 20 ? { sideSwap: true } : { noFar: true }) }, memo);
  // on a copy: a line's end on a cube box's slanted corner goes in on to it, as SHAPE.cube.inset does for a closed cube
  const fams = new Map((g.families || []).map(f => [f.id, f])), at = (f, s, p) => (f && s ? SHAPE.cube.inset(f, s, s === 'T' || s === 'B' ? p[0] : p[1]) : 0);
  const out = g.edges.map(e => { const da = e.pts && at(fams.get(e.from), e.fs, e.pts[0]), db = e.pts && at(fams.get(e.to), e.ts, e.pts.at(-1));
    if (!da && !db) return e;
    const pts = e.pts.map(p => p.slice()), mv = (p, s, k) => { p[s === 'T' || s === 'B' ? 1 : 0] += s === 'T' || s === 'L' ? k : -k; };
    if (da) mv(pts[0], e.fs, da); if (db) mv(pts[pts.length - 1], e.ts, db); return { ...e, pts }; }).map(e => dpOffFace(e, g.families || []));
  return { ...g, edges: out, legend: dpLegend(g.edges), order: [...readingOrder(pic), ...lines.map(e => e.id)] }; // a new object: what layoutTyped returned is never edited (§2.4)
}

/* ---- validators (§10.3). Each problem: { level, rule, path, message, ids } ---- */
const DP_RULES = {
  'deploy-ends': 'a deployment runs from an artifact or deployment specification to a node, device or execution environment',
  'deployed-twice': 'an artifact nested in one target is not also deployed by a line to another',
  'nest-kinds': 'a node, device or execution environment is owned by one of the three (an error), in a usual pair (a warning): an execution environment in any, a device in a node or a device, a node in a node',
  'path-ends': 'a communication path joins two nodes, devices or execution environments, neither holding the other',
  'manifest-ends': 'a manifestation runs from an artifact (an error), to a component (a warning)',
  'own-boxes': STRUCT_RULES['own-boxes'],
  'line-inside': 'a line between a box and something it holds, or from an open box to itself, is not drawn (a deployment and a communication path: their own rules)',
  'comment-link': 'a comment link the view draws has a comment at one end',
};
const DP_USUAL = { 'uml.ExecutionEnvironment': DP_TARGETS, 'uml.Device': ['uml.Node', 'uml.Device'], 'uml.Node': ['uml.Node'] };
const dpCtx = umlPassMemo(model => {
  const safeM = DP_OBJ(model) ? model : {}, nodes = DP_ARR(safeM.nodes), edges = DP_ARR(safeM.edges), views = DP_ARR(safeM.views);
  const at = new Map(), liveAt = new Map(), taken = new Set(), viewIdx = new Map(), viewById = new Map();
  nodes.forEach(n => {
    if (!DP_OBJ(n)) return;
    if (n.id != null) taken.add(n.id);
    if (typeof n.id === 'string' && !at.has(n.id)) {
      at.set(n.id, n);
      if (!isGone(n)) liveAt.set(n.id, n);
    }
  });
  views.forEach((v, i) => {
    if (!DP_OBJ(v)) return;
    if (!viewIdx.has(v)) viewIdx.set(v, i);
    if (v.id != null && !viewById.has(v.id)) viewById.set(v.id, v);
  });
  const ownIdx = ownIndex(safeM), holds = treeHolds(at), liveHolds = treeHolds(liveAt);
  const modelE = [], modelById = new Map(), modelEdgePath = new Map(), modelEdgeOrd = new Map();
  const baseByTo = new Map(), baseByFrom = new Map(), baseDpFrom = new Map();
  const putIdx = (m, t, id, e) => { let g = m.get(t); if (!g) m.set(t, g = new Map()); let a = g.get(id); if (!a) g.set(id, a = []); a.push(e); };
  edges.forEach((e, i) => {
    if (!DP_OBJ(e)) return;
    if (e.id != null) taken.add(e.id);
    if (!modelEdgePath.has(e)) { modelEdgePath.set(e, `edges[${i}]`); modelEdgeOrd.set(e, i); }
    if (typeof e.id === 'string') {
      modelE.push(e);
      if (!modelById.has(e.id)) modelById.set(e.id, e);
      putIdx(baseByTo, e.type, e.to, e);
      putIdx(baseByFrom, e.type, e.from, e);
      if (DP_LINES.includes(e.type)) { let a = baseDpFrom.get(e.from); if (!a) baseDpFrom.set(e.from, a = []); a.push({ e, ord: i }); }
    }
  });
  let owned = null;
  const ownedBy = id => { if (!owned) { owned = new Map(); at.forEach(n => { if (DP_ARTIFACTS.includes(n.type)) { if (!owned.has(n.parent)) owned.set(n.parent, []); owned.get(n.parent).push(n); } }); } return owned.get(id) || []; };
  const idxForView = view => {
    const V = DP_OBJ(view) ? (viewIdx.has(view) ? view : viewById.get(view.id)) : null;
    const inline = [];
    if (V) {
      const seenV = new Set();
      DP_ARR(V.edges).forEach((e, j) => {
        if (DP_OBJ(e) && typeof e.id === 'string' && !taken.has(e.id) && !seenV.has(e.id) && String(e.type || '').startsWith('uml.')) { seenV.add(e.id); inline.push([e, j]); }
      });
    }
    let inByTo = null, inByFrom = null, inById = null, inDpFrom = null;
    const prepInline = () => {
      if (inByTo) return;
      inByTo = new Map(); inByFrom = new Map(); inById = new Map(modelById);
      if (inline.length) {
        inDpFrom = new Map();
        inline.forEach(([e, j]) => {
          putIdx(inByTo, e.type, e.to, e); putIdx(inByFrom, e.type, e.from, e); inById.set(e.id, e);
          if (DP_LINES.includes(e.type)) { let a = inDpFrom.get(e.from); if (!a) inDpFrom.set(e.from, a = []); a.push({ e, ord: edges.length + j }); }
        });
      }
    };
    const into = (t, id) => { const base = baseByTo.get(t)?.get(id); if (!inline.length) return base || []; prepInline(); const ex = inByTo.get(t)?.get(id); return ex ? (base ? [...base, ...ex] : ex) : (base || []); };
    const outOf = (t, id) => { const base = baseByFrom.get(t)?.get(id); if (!inline.length) return base || []; prepInline(); const ex = inByFrom.get(t)?.get(id); return ex ? (base ? [...base, ...ex] : ex) : (base || []); };
    const deployed = (id, live) => [...new Set([...ownedBy(id).filter(n => !(live && isGone(n))).map(n => n.id),
      ...into('uml.Deployment', id).filter(e => !(live && isGone(e))).map(e => e.from).filter(x => at.has(x) && DP_ARTIFACTS.includes(at.get(x).type) && !(live && isGone(at.get(x))))])];
    const dpLinesByFrom = !inline.length ? baseDpFrom : {
      get: id => { prepInline(); const a = baseDpFrom.get(id), b = inDpFrom && inDpFrom.get(id); return b ? (a ? [...a, ...b] : b) : a; },
    };
    let allE = null;
    return {
      at, get E() { return allE || (allE = inline.length ? [...modelE, ...inline.map(([e]) => e)] : modelE); },
      get byId() { if (!inline.length) return modelById; prepInline(); return inById; },
      dpLinesByFrom, into, outOf, deployed, holds,
    };
  };

  const q = id => JSON.stringify(at.has(id) ? dpName(at.get(id)) : String(id));
  const ty = id => (liveAt.get(id) || {}).type, kind = id => (liveAt.has(id) ? dpWord(liveAt.get(id)).toLowerCase() : 'nothing');
  const a = id => aWord(kind(id));
  const nestProbs = [], modelEdgeProbs = [];
  const sayTo = (list, level, rule, path, ids, msg) => list.push({ level, rule, path, ids: ids.filter(x => x != null), message: `${rule}: ${msg}` });
  nodes.forEach((n, i) => {
    if (!DP_OBJ(n) || isGone(n) || !DP_TARGETS.includes(n.type) || n.parent == null || !liveAt.has(n.parent)) return;
    const p = liveAt.get(n.parent);
    if (!DP_TARGETS.includes(p.type)) sayTo(nestProbs, 'error', 'nest-kinds', `nodes[${i}].parent`, [n.id, p.id], `${q(n.id)}, ${a(n.id)}, is owned by ${q(p.id)}, ${a(p.id)}: its owner is a node, a device or an execution environment`);
    else if (!DP_USUAL[n.type].includes(p.type)) sayTo(nestProbs, 'warning', 'nest-kinds', `nodes[${i}].parent`, [n.id, p.id], `${q(n.id)}, ${a(n.id)}, is in ${q(p.id)}, ${a(p.id)}: an unusual pair`);
  });
  const checkEdge = (e, path, list) => {
    if (!DP_OBJ(e) || isGone(e)) return;
    const ends = [e.id, e.from, e.to];
    if (e.type === 'uml.Deployment') {
      if (!DP_ARTIFACTS.includes(ty(e.from)) || !DP_TARGETS.includes(ty(e.to))) sayTo(list, 'error', 'deploy-ends', path, ends, `${e.id} runs from ${q(e.from)} (${kind(e.from)}) to ${q(e.to)} (${kind(e.to)}): from an artifact or deployment specification to a node, device or execution environment`);
      else { const x = liveAt.get(e.from); if (x.parent != null && DP_TARGETS.includes(ty(x.parent)) && x.parent !== e.to)
        sayTo(list, 'warning', 'deployed-twice', path, [e.id, e.from, x.parent, e.to], `${q(e.from)} is nested in ${q(x.parent)} and deployed by ${e.id} to ${q(e.to)} as well`); }
    }
    if (e.type === 'uml.CommunicationPath') {
      const kinds = DP_TARGETS.includes(ty(e.from)) && DP_TARGETS.includes(ty(e.to)) && e.from !== e.to;
      // two targets, one holding the other: the message says which, not only the kinds, which are allowed (audit 33)
      const [u, b] = !kinds ? [] : liveHolds(e.from, e.to) ? [e.from, e.to] : liveHolds(e.to, e.from) ? [e.to, e.from] : [];
      if (!kinds) sayTo(list, 'error', 'path-ends', path, ends, `${e.id} joins ${q(e.from)} (${kind(e.from)}) and ${q(e.to)} (${kind(e.to)}): a communication path joins two nodes, devices or execution environments`);
      else if (u != null) sayTo(list, 'error', 'path-ends', path, ends, `${e.id} joins ${q(u)} and ${q(b)}, which it holds: a communication path joins two nodes, devices or execution environments, neither holding the other`);
    }
  };
  edges.forEach((e, i) => checkEdge(e, `edges[${i}]`, modelEdgeProbs));
  return { ownIdx, taken, viewIdx, edges, modelEdgePath, modelEdgeOrd, idxForView, q, ty, nestProbs, modelEdgeProbs, checkEdge };
});
function dpProblems(model, view) {
  const ctx = dpCtx(model, view, 0), out = [...ctx.nestProbs, ...ctx.modelEdgeProbs];
  const vi = DP_OBJ(view) && ctx.viewIdx.has(view) ? ctx.viewIdx.get(view) : -1;
  const viewOwnPath = new Map();
  if (vi >= 0) {
    const seenV = new Set();
    DP_ARR(view.edges).forEach((e, j) => {
      if (DP_OBJ(e) && typeof e.id === 'string' && !ctx.taken.has(e.id) && !seenV.has(e.id) && String(e.type || '').startsWith('uml.')) {
        seenV.add(e.id);
        const path = `views[${vi}].edges[${j}]`;
        if (!viewOwnPath.has(e)) viewOwnPath.set(e, [path, ctx.edges.length + j]);
        ctx.checkEdge(e, path, out);
      }
    });
  }
  if (view) { const pic = dpPic(model, view, ctx); // a deployment and a communication path: their own rules
    const listed = dpListed(view, pic);
    listed.forEach(e => { if (!lineRemoved(view, e) && !['uml.Deployment', 'uml.CommunicationPath'].includes(e.type) && dpInside(pic, e)) out.push(lineInside(view, vi, e, e.from, e.to, ctx.q)); });
    // a comment link with no comment at either end, of the lines this view draws (connect refuses one), a warning (audit 64)
    const drawnCL = [], seenCL = new Set();
    for (const e of listed) {
      if (dpInside(pic, e) || seenCL.has(e) || lineRemoved(view, e)) continue;
      seenCL.add(e);
      const mp = ctx.modelEdgePath.get(e);
      if (mp !== undefined) drawnCL.push([e, mp, ctx.modelEdgeOrd.get(e)]);
      else { const own = viewOwnPath.get(e); if (own) drawnCL.push([e, own[0], own[1]]); }
    }
    if (drawnCL.length > 1) drawnCL.sort((a, b) => a[2] - b[2]);
    if (drawnCL.length) out.push(...commentLinkProblems(drawnCL, ctx.ty, ctx.q)); }
  return [...out, ...structProblems(model, view).filter(p => p.rule === 'manifest-ends' || p.rule === 'own-boxes')];
}

/* ---- describe(): the view in sentences, each element by its accessible name in reading order, then each line ---- */
function dpDescribe(model, viewId) {
  const v = DP_ARR(model && model.views).find(x => DP_OBJ(x) && x.id === viewId); if (!v) throw new Error(`umlimator: no view ${jsonText(viewId)}`);
  const pic = dpPic(model, v), lines = dpLines(model, v, pic), by = new Map(lines.map(e => [e.id, e]));
  return [`${labelOr(v.title, v.id)}: a deployment diagram of ${dpPlural(pic.ids.length, 'element')} and ${dpPlural(lines.length, 'line')}.`,
    ...[...readingOrder(pic), ...lines.map(e => e.id)].map(id => (by.has(id) ? dpLineName(by.get(id), pic) : dpNodeName(pic.at.get(id), pic, pic.I)) + '.')].join('\n');
}

/* ---- editing (§12) ---- */
// the Owner field: an artifact's, a deployment specification's or a target's: every node, device and execution environment by
// its name (the core leaves out the element and what it holds)
// but one a line of it (or of what it holds) joins: the move would put that line inside its box (dpBlocks, audit 76)
function dpOwners(model, x) {
  if (!DP_OBJ(x) || x.from != null || ![...DP_TARGETS, ...DP_ARTIFACTS].includes(x.type)) return null;
  const B = dpBlocks(model, x.id);
  return DP_ARR(model.nodes).filter(n => DP_OBJ(n) && DP_TARGETS.includes(n.type) && B(n.id) == null).map(n => ({ id: n.id, label: dpName(n) }));
}
// what blocks a new owner for id: the first line of this view's kinds (the model's, or any view's own: the owner is the model's)
// that joins id, or what it holds, with the owner or one of its owners, and so would be a line between a box and what it
// holds (never drawn; a communication path's path-ends error), as connect refuses one; null where none does (audit 76). Not a
// deployment: an artifact moved into the target it is deployed on is deployed there by nesting, the same fact (deployed-twice)
function dpBlocks(model, id) {
  const I = dpIndex(model), mine = x => x === id || I.holds(id, x);
  const L = modelLines(model).filter(e => DP_OBJ(e) && DP_LINES.includes(e.type) && e.type !== 'uml.Deployment' && (mine(e.from) !== mine(e.to)) && !I.holds(e.from, e.to) && !I.holds(e.to, e.from));
  return parent => { if (parent == null || !I.at.has(parent)) return null;
    const up = new Set([parent]); for (let p = I.at.get(parent).parent; p != null && I.at.has(p) && !up.has(p); p = I.at.get(p).parent) up.add(p);
    return up.has(id) ? null : L.find(e => up.has(mine(e.from) ? e.to : e.from)) || null; }; // inside itself: apply() refuses it
}
// owner: the Owner field's choice, and a drop into a box (src/typed/edit.js), refused where a line would join a node and what
// it holds, in connect's words; else the default reparent (audit 76, as cloud's line-inside, audit 19)
function dpOwner(model, view, id, parent) {
  const d = defOwner(model, view, id, parent); if (d) return d;
  const I = dpIndex(model), x = I.at.get(id), p = parent != null ? I.at.get(parent) : null;
  if (parent != null && x) {
    if (!p) return { error: `No owner ${jsonText(parent)}` };
    if (!((x.type === 'uml.Stereotype' || x.type === 'uml.MetaclassReference') && p.type === 'uml.Profile')) {
      const w = y => aWord(dpWord(y).toLowerCase());
      if (DP_TARGETS.includes(x.type) && !DP_TARGETS.includes(p.type)) {
        return { error: `nest-kinds: ${w(x).replace(/^./, c => c.toUpperCase())} cannot be owned by ${w(p)}: its owner is a node, a device or an execution environment` };
      }
      if (DP_ARTIFACTS.includes(x.type) && !DP_TARGETS.includes(p.type)) {
        return { error: `${w(x).replace(/^./, c => c.toUpperCase())} cannot be owned by ${w(p)}: its owner is a node, a device or an execution environment` };
      }
      if (!DP_TARGETS.includes(x.type) && !DP_ARTIFACTS.includes(x.type)) {
        return { error: `${w(x).replace(/^./, c => c.toUpperCase())} cannot be owned by ${w(p)}: only nodes, devices, execution environments, artifacts and deployment specifications have owners here` };
      }
    }
  }
  const e = dpBlocks(model, id)(parent);
  return e ? { error: `A ${(DP_LINE_WORD[e.type] || 'line').toLowerCase()} cannot join a node and what it holds` } : null;
}
// connect: a deployment drawn from a target to an artifact, or a manifestation from a component to an artifact, is added from
// the artifact; a deployment, a manifestation or a communication path between ends it cannot join, or any line between a box and what it holds
// (never drawn, dpLines), is refused, said on the hint line
function dpConnect(model, view, from, to, at, line) {
  const I = dpIndex(model), ty = id => (I.at.get(id) || {}).type, t = DP_OBJ(line) ? line.type : null;
  if (I.holds(from, to) || I.holds(to, from)) { const [o, x] = I.holds(from, to) ? [from, to] : [to, from], nm = id => dpName(I.at.get(id));
    return { error: t === 'uml.Deployment' && DP_ARTIFACTS.includes(ty(x)) ? `${nm(x)} is already deployed on ${nm(o)} by nesting` : `A ${(DP_LINE_WORD[t] || 'line').toLowerCase()} cannot join a node and what it holds` }; }
  if (t === 'uml.CommentLink') return commentConnect(model, view, from, to, line); // from the comment (audit 45)
  const flip = (t === 'uml.Deployment' && DP_TARGETS.includes(ty(from)) && DP_ARTIFACTS.includes(ty(to))) || (t === 'uml.Manifestation' && ty(from) === 'uml.Component' && DP_ARTIFACTS.includes(ty(to)));
  if (t === 'uml.Deployment' && !flip && !(DP_ARTIFACTS.includes(ty(from)) && DP_TARGETS.includes(ty(to)))) return { error: 'A deployment runs from an artifact to a node, a device or an execution environment' };
  if (t === 'uml.Manifestation' && !flip && !DP_ARTIFACTS.includes(ty(from))) return { error: 'A manifestation runs from an artifact' }; // manifest-ends (audit 20)
  if (t === 'uml.CommunicationPath' && (!DP_TARGETS.includes(ty(from)) || !DP_TARGETS.includes(ty(to)) || from === to)) return { error: 'A communication path joins two nodes, devices or execution environments' };
  if (!flip) return null;
  const used = new Set(); usedIds(model, used);
  const base = t === 'uml.Deployment' ? 'deployment' : 'manifestation'; let k = 1; while (used.has(base + k)) k++;
  return [{ op: 'add', element: { id: base + k, type: t, from: to, to: from }, view: view.id }];
}
// remove: a target deleted from the model takes what it owns with it (apply()); the hint line counts what goes (§10.4)
function dpRemove(model, view, ids, fromModel) {
  // with the view's own elements (remove gets the model as it is: registry.js), and a target the view holds as its own, which
  // Delete deletes too (audit 24)
  // and every other view's own elements: apply() deletes one under a model target in any view, so the hint counts it (audit 51, as cloud's)
  const M = everyOwn(model, DP_OBJ(view) ? view : null), I = dpIndex(M.model), own = new Set(DP_ARR(DP_OBJ(view) ? view.nodes : null).filter(DP_OBJ).map(n => n.id)), owns = new Set(DP_ARR(M.model.nodes).slice(M.k).map(n => n.id));
  const all = ids.filter(id => (fromModel || own.has(id) && !DP_ARR(model.nodes).some(n => DP_OBJ(n) && n.id === id)) && DP_TARGETS.includes((I.at.get(id) || {}).type));
  // a model element under the view's own node is lifted out by apply(), not deleted: not held by it (audit 47, as cloud's)
  const inside = (id, S) => { for (let c = id, p = (I.at.get(id) || {}).parent, seen = new Set(); p != null && !seen.has(p); c = p, p = (I.at.get(p) || {}).parent) { if (owns.has(p) && !owns.has(c)) return false; if (S.includes(p)) return true; seen.add(p); } return false; };
  // a target under another selected one is held by it, and what either holds is counted, selected or not: it goes all the same (audit 33, as cloud's)
  const ts = all.filter(id => !inside(id, all)), under = id => inside(id, ts);
  const held = [...I.at.keys()].filter(under).length;
  if (!held) return null;
  if (!fromModel && ids.some(id => !all.includes(id))) return null; // hid with them: as the default
  const more = new Set(ids.filter(id => !ts.includes(id) && !under(id))).size;
  return { commands: ids.map(id => ({ op: 'delete', id })), say: `Deleted ${ts.length === 1 ? `${dpWord(I.at.get(ts[0])).toLowerCase()} ${dpName(I.at.get(ts[0]))}` : dpPlural(ts.length, 'target')} and the ${dpPlural(held, 'element')} ${ts.length === 1 ? 'it' : 'they'} held${more ? `, and ${dpPlural(more, 'other element')}` : ''}` };
}

/* ---- the type ---- */
const DP_STEREO = { key: 'stereotypes', label: 'Stereotypes', kind: 'list' };
const dpWordIdx = umlModelMemo(model => dpIndex(model)), dpRowIdx = umlViewMemo(dpIndex);
const DP_TYPE = registerDiagramType('uml.deployment', {
  title: 'deployment diagram',
  elements: [['Node', 'Node'], ['Device', 'Device'], ['ExecutionEnvironment', 'Execution environment'], ['Artifact', 'Artifact'], ['DeploymentSpecification', 'Deployment specification'], ['Component', 'Component'], ['Comment', 'Comment']]
    .map(([t, label]) => ({ type: 'uml.' + t, label })),
  lines: [['Deployment', 'Deployment'], ['Manifestation', 'Manifestation'], ['CommunicationPath', 'Communication path'], ['Dependency', 'Dependency'], ['CommentLink', 'Comment link']].map(([t, label]) => ({ type: 'uml.' + t, label })),
  props: Object.fromEntries([...DP_TARGETS, ...DP_ARTIFACTS, 'uml.Component', ...DP_LINES.filter(t => t !== 'uml.CommentLink')].map(t => [t, [DP_STEREO]]).concat([['uml.CommentLink', []]])),
  layout: dpGeo,
  boxes: (model, view) => dpPic(model, view).boxes,
  owners: dpOwners,
  member: { holds: () => false }, // nothing here draws members: the panel offers no Members rows (audit 18)
  validate: dpProblems,
  rules: DP_RULES,
  describe: dpDescribe,
  // the PDF's tables (§11): an element's kind; a target's rows, what is deployed on it, by nesting or by a line; an artifact's, what it manifests
  word: (model, id) => { const x = dpWordIdx(model).at.get(id); return x && Object.hasOwn(DP_WORD, x.type) ? DP_WORD[x.type] : x && !x.type ? snKindName(x.type) : null; }, // no type (or ""): "Element", as named (audits 28, 29)
  rows: (model, view, id) => { const I = dpRowIdx(model, view), x = I.at.get(id), nm = k => dpName(I.at.get(k));
    if (x && DP_TARGETS.includes(x.type)) return I.deployed(id, !isGone(x)).map(a => (I.at.get(a).parent === id ? nm(a) : `${nm(a)}, by «deploy»`));
    if (x && DP_ARTIFACTS.includes(x.type)) return dpManifests(I, id, isGone(x)).map(e => `manifests ${nm(e.to)}`);
    return x ? [] : null; }, // any other kind is drawn with no compartments: no members in the PDF (audit 29)
  edits: { connect: dpConnect, remove: dpRemove, rename: lineRename(dpLineLabel), owner: dpOwner },
});

export { DP_TYPE, DP_RULES, dpGeo, dpProblems, dpDescribe, dpConnect, dpRemove, dpOwners, dpOwner };
