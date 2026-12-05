import { TYPED, registerDiagramType, idTable, ownGuard, everyOwn } from '../core/registry.js';
import { brLines, esc, fit, joinWords, textW, widest, wrapLines } from '../core/text.js';
import { SHAPE, r2 } from '../draw/shapes.js';
import { layoutTree } from '../layout/tree.js';
import '../typed/edit.js'; // TYPED.edit, which the outline's Show on a topic wraps (mmShow)
import { isGone, usedIds, jsonText, labelOr } from '../core/model.js';
import { goneIn, liveOf } from '../typed/draw.js';

/* ---------- the mindmap, mindmap (work package 4a.4, notes/milestone-4a.md §7) ----------
   Topics (mindmap.Topic) form a tree by parent; the view's nodeIds say which are shown and, among siblings, in what order.
   A shown topic hangs from its nearest shown ancestor; one with none is a root, and each further root's tree is drawn on
   its own under the first (mindmap-root). The geometry is src/layout/tree.js's: this file measures each topic (the root
   15 px, the rest 13 px, wrapped to four lines of 200 px), lays each tree out with layoutTree, stacks the trees and turns
   the output into svgOf's geometry: topics as nodes, no lines for the router, the branches as curves in the type's under
   layer, each first-level branch in a colour of the map's kind palette (decision 14). Then the validators, describe(), the
   PDF's word and rows, and the gesture hooks of §7.3. Ships in lib/umlimator-all.js only. */

const MM_T = 'mindmap.Topic', MM_ARR = x => (Array.isArray(x) ? x : []), MM_OBJ = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const MM = { root: { px: 15, wt: 600, pad: 14, lh: 20 }, topic: { px: 13, wt: 500, pad: 10, lh: 17 }, max: 200, lines: 4, margin: 24, trees: 48, open: 26 };
const MM_INK = ['public', 'lane', 'ext', 'verb', 'board', 'hook']; // the map's kind palette, cycled over first-level branches
const MM_DEEP = 64; // levels below the root, as the Mermaid reader's MMR_DEEP: deeper is drawn, and warned (a Mermaid write and read hangs it at this one)
const mmView = (model, view) => (MM_OBJ(view) ? view : MM_ARR(model && model.views).find(v => MM_OBJ(v) && v.id === view)) || null;
const mmText = n => String(labelOr(n.label, n.id)); // a label "" by its id, as a map's card (audit 34)
const mmOne = n => mmText(n).replace(/\s+/g, ' ').trim(); // its text on one line, as describe() and the hint line say it
const mmPlural = (k, w) => `${k} ${k === 1 ? w : w + 's'}`;
const mmErr = error => ({ error });
const mmGet = (o, k) => { try { return MM_OBJ(o) && Object.hasOwn(o, k) ? o[k] : undefined; } catch { return undefined; } };
const mmKeys = o => { try { return MM_OBJ(o) ? Object.keys(o) : []; } catch { return []; } };

/* The view read once: its nodes by id, the topics it shows (nodeIds order, once each), each one's nearest shown ancestor
   (up), its shown children in order, the roots, the trees (each root's, then one of what no root reaches: a cycle), each
   shown topic's depth in its tree, and present.<id>.side where it is left or right. Linear: each hidden ancestor walked once */
function mmIndex(model, V, live = false) {
  const N = new Map(); [...MM_ARR(V.nodes), ...MM_ARR(model && model.nodes)].forEach(n => { if (MM_OBJ(n) && typeof n.id === 'string' && !N.has(n.id)) N.set(n.id, n); });
  const ovGone = id => isGone(mmGet(mmGet(V, 'nodeOverrides'), id)) || mmGet(mmGet(mmGet(V, 'diffMarks'), 'marks'), id) === 'removed';
  const topic = id => N.has(id) && N.get(id).type === MM_T && (!live || !isGone(N.get(id))), pos = new Map();
  MM_ARR(V.nodeIds).forEach((id, i) => { if (topic(id) && (!live || !ovGone(id)) && !pos.has(id)) pos.set(id, i); });
  const ids = [...pos.keys()], shown = new Set(ids), P = MM_OBJ(V.present) ? V.present : {};
  const parentOf = id => { const p = N.get(id).parent; return p != null && topic(p) ? p : null; };
  const A = new Map(), up = id => { if (A.has(id)) return A.get(id); // the nearest shown ancestor, or null
    const path = [id], seen = new Set(path); let p = parentOf(id);
    while (p != null && !shown.has(p) && !A.has(p) && !seen.has(p)) { path.push(p); seen.add(p); p = parentOf(p); }
    const r = p == null || seen.has(p) ? null : shown.has(p) ? p : A.get(p); path.forEach(x => A.set(x, r)); return r; };
  const kids = new Map(ids.map(id => [id, []])), roots = [];
  ids.forEach(id => { const u = up(id); if (u == null) roots.push(id); else kids.get(u).push(id); });
  const depth = new Map(), tree = new Map(), trees = [];
  const from = new Map(), reach = (root, k) => { for (const s = [root]; s.length;) { const id = s.pop(); tree.set(id, k); trees[k].list.push(id);
    kids.get(id).forEach(c => { if (!tree.has(c)) { depth.set(c, depth.get(id) + 1); from.set(c, id); s.push(c); } }); } };
  roots.forEach(r => { depth.set(r, 0); trees.push({ root: r, list: [] }); reach(r, trees.length - 1); });
  const lost = ids.filter(id => !tree.has(id)), hung = new Map(); // a cycle of shown topics: one tree, from the first, layoutTree hanging the rest from it; each depth and parent as drawn
  if (lost.length) { trees.push({ root: lost[0], list: [] }); lost.forEach(id => { if (!tree.has(id)) { depth.set(id, id === lost[0] ? 0 : 1); hung.set(id, id === lost[0] ? null : lost[0]); reach(id, trees.length - 1); } });
    // up and kids then follow that tree as drawn, so no shown topic is its own ancestor and every walk of them ends (audit 6)
    trees.at(-1).list.forEach(id => A.set(id, hung.has(id) ? hung.get(id) : from.get(id))); kids.forEach(l => { l.length = 0; });
    ids.forEach(id => { const u = up(id); if (u != null) kids.get(u).push(id); }); }
  trees.forEach(t => t.list.sort((a, b) => pos.get(a) - pos.get(b))); // children in nodeIds order
  const side = id => { const s = mmGet(mmGet(P, id), 'side'); return s === 'left' || s === 'right' ? s : null; };
  return { N, topic, ovGone, pos, ids, shown, up, kids, roots, trees, depth, hung, P, side, parentOf };
}

/* a topic's text, wrapped to four lines of 200 px (a line break breaks one: \n, \r\n, \r, U+2028, U+2029, as brLines reads
   them: audit 27), the last cut with fit; its box */
function mmSize(n, root, opens) {
  const S = root ? MM.root : MM.topic, out = [];
  // ponytail: text past 400 characters per paragraph is cut before wrapping (four lines hold about 130); fit's loop is quadratic in what it gets
  const paras = brLines(mmText(n)).map(p => p.trim().slice(0, 400).replace(/[\uD800-\uDBFF]$/, '')); // never half a letter
  // a line breaks between words, and between two ideographs (Chinese, Japanese: no spaces) or inside a word too wide for it (audit 58)
  for (const p of paras) { const ls = wrapLines(p, S.px, MM.max);
    out.push(...(ls.length ? ls : [['', true]]).map((l, i) => (i ? l : [l[0], true]))); // a paragraph's first line follows a space
    if (out.length > MM.lines) break; }
  const lines = out.length > MM.lines ? [...out.slice(0, MM.lines - 1).map(l => l[0]), joinWords(out.slice(MM.lines - 1))] : out.map(l => l[0]);
  const shown = lines.map(l => fit(l, S.px, MM.max, true)), tw = Math.max(1, widest(shown, l => Math.ceil(textW(l, S.px))));
  if (lines.length === MM.lines && out.length > MM.lines && !shown.at(-1).endsWith('…')) shown[MM.lines - 1] = fit(shown.at(-1) + '…', S.px, MM.max);
  return { lines: shown, tw, w: tw + 2 * S.pad + (opens ? MM.open : 0), h: shown.length * S.lh + 2 * S.pad };
}

/* run(model, view): svgOf's geometry. Nodes: the topics (shape mm-topic); no lines; mm.links: the branches, for draw();
   order (§7.1): each tree's root, its right branches, then its left ones, each in pre-order; slots: one per topic (after:
   its id), so N and the palette find the topic selected */
function mmRun(model, view) {
  const V = mmView(model, view), X = mmIndex(model, V), views = new Map(MM_ARR(model && model.views).filter(MM_OBJ).map(v => [v.id, v]));
  const nodes = [], links = [], order = [], byId = idTable(), problems = [];
  let bottom = null, x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  X.trees.forEach(({ root, list }) => {
    const opens = id => { const v = views.get(X.N.get(id).opensView); return v && v.id !== V.id ? v : null; };
    const size = new Map(list.map(id => [id, mmSize(X.N.get(id), id === root, opens(id))]));
    const o = layoutTree({ root, topics: list.map(id => ({ id, parent: id === root ? null : X.up(id), w: size.get(id).w, h: size.get(id).h, side: X.side(id) })) });
    problems.push(...o.problems);
    const dy = bottom == null ? 0 : bottom + MM.trees - o.bounds.y; bottom = o.bounds.y + o.bounds.h + dy;
    const ink = new Map(), kids = new Map(), up = new Map(o.links.map(l => [l.to, l.from]));
    o.nodes.forEach(n => { if (n.depth === 1) ink.set(n.id, MM_INK[ink.size % MM_INK.length]); });
    // a topic's subtopics counted as the model after counts them: on the diff page not one diff() drew back removed (audit 55),
    // nor one taken out of the view; one with subtopics gives its own live ones, which the model after hangs on its parent (audit 56)
    const sub = new Map(); o.links.forEach(l => (sub.get(l.from) || sub.set(l.from, []).get(l.from)).push(l.to));
    const gone = goneIn(V, id => X.N.get(id)), kidsOf = id => sub.get(id) || [];
    sub.forEach((v, id) => kids.set(id, (gone(id) ? v : liveOf(v, gone, kidsOf)).length)); // a removed one: what it had, the model before's
    const mine = o.links.map(l => ({ from: l.from, to: l.to, p1: [l.p1[0], r2(l.p1[1] + dy)], p2: [l.p2[0], r2(l.p2[1] + dy)] }));
    const branches = new Map(); // a first-level topic's subtree in pre-order (nodes come in pre-order)
    o.nodes.forEach(t => { const x = X.N.get(t.id), k = kids.get(t.id) || 0, v = opens(t.id), p = up.get(t.id), s = size.get(t.id);
      const n = { id: t.id, shape: 'mm-topic', type: MM_T, label: mmText(x), k: 'file', x: t.x, y: r2(t.y + dy), w: t.w, h: t.h, depth: t.depth, side: t.side, branch: t.branch,
        ink: t.branch == null ? null : ink.get(t.branch), root: t.depth === 0, lines: s.lines, tw: s.tw, opens: v ? String(labelOr(v.title, v.id)) : null, saysOpens: !!v, parent: p ?? null,
        aria: `Topic ${mmOne(x)}, ${p == null ? 'the root' : `under ${mmOne(X.N.get(p))}`}${k ? `, ${mmPlural(k, 'subtopic')}` : ''}${v ? `, opens ${labelOr(v.title, v.id)}` : ''}` };
      nodes.push(n); byId[n.id] = n;
      x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x + n.w); y1 = Math.max(y1, n.y + n.h);
      if (t.branch != null) (branches.get(t.branch) || branches.set(t.branch, []).get(t.branch)).push(n.id); });
    mine.forEach(l => { const t = byId[l.to]; links.push({ ...l, ink: t.ink, first: t.depth === 1 }); });
    order.push(root, ...['right', 'left'].flatMap(s => o.nodes.filter(t => t.depth === 1 && t.side === s).flatMap(t => branches.get(t.id))));
  });
  const m = MM.margin, bounds = nodes.length ? { x: r2(x0 - m), y: r2(y0 - m), w: r2(x1 - x0 + 2 * m), h: r2(y1 - y0 + 2 * m) } : { x: 0, y: 0, w: 2 * m, h: 2 * m };
  const slots = order.map(id => { const n = byId[id]; return { index: X.pos.get(id) + 1, x: r2(n.x + n.w / 2), y: r2(n.y + n.h / 2), parent: n.parent, after: id }; });
  return { nodes, edges: [], groups: [], byId, bounds, map: false, order, slots, problems, mm: { links } };
}

/* draw, under the topics (§7.1): each branch a curve from p1 to p2 with level tangents, in its first-level branch's
   colour, 2.5 px from the root and 1.5 px below */
function mmDraw(g) {
  if (!g.mm) return { under: '', over: '' };
  const d = ({ p1: [a, b], p2: [c, e] }) => { const x = r2((a + c) / 2); return `M${a} ${b}C${x} ${b} ${x} ${e} ${c} ${e}`; };
  // a branch goes with its topic on the diff page (audit 46): to a removed one faded and dashed, as a removed line; the change
  // read off the topic as marked now (a memo's geometry is marked again on each call)
  const ch = l => { const t = g.byId && Object.hasOwn(g.byId, l.to) ? g.byId[l.to] : null, c = t && typeof t.change === 'string' ? t.change.toLowerCase() : '';
    return c === 'removed' ? ' data-change="removed" stroke-dasharray="6 4" opacity=".6"' : c === 'added' || c === 'new' ? ' data-change="new"' : ''; };
  return { under: `<g class="mm-under">${g.mm.links.map(l => `<path class="mm-branch" d="${d(l)}" fill="none" stroke="var(--um-k-${l.ink})" stroke-width="${l.first ? 2.5 : 1.5}" stroke-linecap="round"${ch(l)}/>`).join('')}</g>`, over: '' };
}

/* a topic: a rounded box in its branch's colour (the root's in the text's), its lines centred; the drill-down mark when
   it opens a view (as other typed nodes carry it) */
SHAPE['mm-topic'] = {
  draw(n) { const S = n.root ? MM.root : MM.topic, c = n.ink ? `var(--um-k-${n.ink})` : 'var(--um-text)', cx = r2(n.x + S.pad + n.tw / 2);
    const text = MM_ARR(n.lines).map((l, i) => `<tspan x="${cx}" y="${r2(n.y + S.pad + S.lh * (i + .5) + S.px * .35)}">${esc(l)}</tspan>`).join('');
    const hint = n.opens ? (() => { const x = r2(n.x + n.w - 28), y = r2(n.y + n.h / 2 - 7);
      return `<g class="open-hint depth-read"><title>Open ${esc(n.opens)} (or double-click the topic)</title><rect x="${x}" y="${y}" width="20" height="14" rx="7" class="n-mask" stroke="${c}"/><text x="${r2(x + 10)}" y="${r2(y + 10.5)}" text-anchor="middle" class="badge-tx" fill="${c}">⤢</text></g>`; })() : '';
    return `<g class="node mm-topic${n.root ? ' mm-root' : ''}" data-id="${esc(n.id)}" data-shape="mm-topic" tabindex="-1" role="img" aria-label="${esc(n.aria)}"><title>${esc(n.label)}</title>`
      + `<rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="${n.root ? 12 : 9}" class="n-mask"/><rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="${n.root ? 12 : 9}" class="n-body" fill="transparent" stroke="${c}"${n.root ? ' stroke-width="2"' : ''}/>`
      + `<text text-anchor="middle" class="n-label mm-text" fill="var(--um-text)" style="font:${S.wt} ${S.px}px var(--um-sans, sans-serif)" data-o="${esc(n.id)}" data-t="nl">${text}</text>${hint}</g>`; },
};

/* ---- validators (§7.2). Each problem: { level, rule, path, message, ids } ---- */
const MM_RULES = {
  'mindmap-root': 'a view shows one tree: exactly one shown topic has no shown ancestor; each further one is drawn as its own tree under the first',
  'topic-parent': 'a topic\'s parent is a topic',
  'side-first': 'present.<id>.side is left or right, on a first-level topic; anywhere else it is ignored',
  'mindmap-depth': `a topic is at most ${MM_DEEP} levels below the root: a deeper topic is drawn, but a Mermaid write and read hangs it ${MM_DEEP} levels below the root`,
  'mindmap-kinds': 'a mindmap draws topics only: any other node a view lists is not drawn',
};
// a root shown while its parent topic is hidden: a side it has is kept for when the parent comes back, as a hidden topic's is
// (mmRemove), so the outline's Show of the parent puts it back where it was (audit 26)
const mmKept = (X, id) => X.depth.get(id) === 0 && X.parentOf(id) != null && !X.shown.has(X.parentOf(id));
function mmProblems(model, view) {
  const out = [], V = mmView(model, view); if (!MM_OBJ(model) || !V) return out;
  const vi = MM_ARR(model.views).indexOf(V), at = `views[${vi}]`, X = mmIndex(model, V, true), q = id => `"${id}"`;
  const say = (level, rule, path, ids, msg) => out.push({ level, rule, path, ids, message: `${rule}: ${msg}` });
  MM_ARR(model.nodes).forEach((n, i) => { if (!MM_OBJ(n) || isGone(n) || n.type !== MM_T || n.parent == null || X.topic(n.parent)) return;
    say('error', 'topic-parent', `nodes[${i}].parent`, [n.id], `topic ${q(n.id)}'s parent ${jsonText(n.parent)} is not a topic`); });
  X.roots.slice(1).forEach(r => say('warning', 'mindmap-root', `${at}.nodeIds[${X.pos.get(r)}]`, [X.roots[0], r], `view ${V.id} shows a second root, ${q(r)}, besides ${q(X.roots[0])}: drawn as its own tree under the first`));
  mmKeys(X.P).forEach(id => { const s = mmGet(mmGet(X.P, id), 'side'); if (s === undefined || !X.shown.has(id)) return;
    if (mmKept(X, id) && (s === 'left' || s === 'right')) return; // kept for its parent's return, as a hidden topic's (audit 26)
    if (s !== 'left' && s !== 'right') say('warning', 'side-first', `${at}.present.${id}.side`, [id], `${q(id)}'s side ${jsonText(s)} is not left or right: ignored`);
    else if (X.depth.get(id) !== 1) say('warning', 'side-first', `${at}.present.${id}.side`, [id], `${q(id)} is not a first-level topic: its side is ignored, it follows its branch`); });
  // a listed node that is no topic (no type, a typo'd one, another notation's): not drawn, so said, as BPMN says a kind outside
  // its subset; each once, where the view first lists it (audit 28)
  MM_ARR(V.nodeIds).forEach((id, i) => { if (typeof id !== 'string' || !X.N.has(id) || isGone(X.N.get(id)) || X.ovGone(id) || X.topic(id) || MM_ARR(V.nodeIds).indexOf(id) !== i) return; const t = X.N.get(id).type;
    say('warning', 'mindmap-kinds', `${at}.nodeIds[${i}]`, [id], t == null || t === '' ? `${q(id)} (${jsonText(mmOne(X.N.get(id)))}) has no type, so it is no mindmap topic: not drawn`
      : `${q(id)} (${jsonText(mmOne(X.N.get(id)))}) is of type ${jsonText(t)}, which is no mindmap topic: not drawn`); });
  const deep = X.ids.filter(id => X.depth.get(id) === MM_DEEP + 1);
  if (deep.length) say('warning', 'mindmap-depth', at, deep, `${deep.map(q).join(', ')} ${deep.length === 1 ? 'is' : 'are'} ${MM_DEEP + 1} levels below the root, deeper than ${MM_DEEP}: drawn, but a Mermaid write and read hangs ${deep.length === 1 ? 'it' : 'them'} ${MM_DEEP} levels below the root`);
  return out;
}

/* ---- describe(): the trees as indented outlines, in the reading order (each root, its right branches, then its left) ---- */
function mmDescribe(model, viewId) {
  const V = MM_ARR(model && model.views).find(x => MM_OBJ(x) && x.id === viewId); if (!V) throw new Error(`umlimator: no view ${jsonText(viewId)}`);
  const g = mmRun(model, V), trees = g.nodes.filter(n => n.root).length;
  return [`${labelOr(V.title, V.id)}: a mindmap of ${mmPlural(g.nodes.length, 'topic')}${trees > 1 ? ` in ${trees} trees` : ''}.`,
    ...g.order.map(id => { const n = g.byId[id]; return '  '.repeat(n.depth) + n.label.replace(/\s+/g, ' ').trim() + (n.opens ? ` (opens ${n.opens})` : ''); })].join('\n');
}

/* the PDF's word and rows (§7.1): a topic's depth and its parent */
const MM_ROW_MEMO = new WeakMap();
function mmRowIndex(model, V) {
  const rvn = V.nodes, rvi = V.nodeIds, mn = MM_ARR(model && model.nodes), vn = MM_ARR(rvn), vi = MM_ARR(rvi), p = V.present, pd = mmGet(p, 'dir'), pr = mmGet(p, 'root');
  const n0 = mn[0], nMid = mn[mn.length >> 1], nLast = mn[mn.length - 1], v0 = vn[0], vLast = vn[vn.length - 1];
  const hit = MM_ROW_MEMO.get(V);
  if (hit && (hit.model === model || (Array.isArray(model?.views) && hit.views === model.views)) && hit.ml === mn.length && hit.n0 === n0 && hit.nMid === nMid && hit.nLast === nLast
    && hit.n0L === n0?.label && hit.n0P === n0?.parent && hit.nLL === nLast?.label && hit.nLP === nLast?.parent
    && hit.rvn === rvn && hit.vl === vn.length && hit.v0 === v0 && hit.vLast === vLast && hit.v0L === v0?.label && hit.v0P === v0?.parent && hit.vLL === vLast?.label && hit.vLP === vLast?.parent
    && hit.rvi === rvi && hit.il === vi.length && hit.i0 === vi[0] && hit.iLast === vi[vi.length - 1]
    && hit.p === p && hit.pd === pd && hit.pr === pr && hit.root === V.root) return hit.X;
  const X = mmIndex(model, V);
  MM_ROW_MEMO.set(V, { model, views: model?.views, ml: mn.length, n0, nMid, nLast, n0L: n0?.label, n0P: n0?.parent, nLL: nLast?.label, nLP: nLast?.parent,
    rvn, vl: vn.length, v0, vLast, v0L: v0?.label, v0P: v0?.parent, vLL: vLast?.label, vLP: vLast?.parent,
    rvi, il: vi.length, i0: vi[0], iLast: vi[vi.length - 1], p, pd, pr, root: V.root, X });
  return X;
}
function mmRows(model, view, id) {
  const V = mmView(model, view); if (!V) return null; const X = mmRowIndex(model, V); if (!X.shown.has(id)) return null;
  const p = X.hung.has(id) ? X.hung.get(id) : X.up(id); return [`Depth ${X.depth.get(id) ?? 0}`, p == null ? 'The root' : `Under ${mmOne(X.N.get(p))}`];
}

/* ---- the gesture hooks (§7.3). Each takes the model and the view (or its id) and returns the commands of one transaction,
   { commands, say }, null to leave the gesture to the canvas, or { error } for the hint line ---- */
function mmNewId(model, label) { // from the topic's words, as the Mermaid reader takes one: base, base-2, base-3…
  const used = new Set(); usedIds(model, used);
  const b = String(label).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40).replace(/-$/, '') || 'topic';
  if (!used.has(b)) return b; let k = 2; while (used.has(`${b}-${k}`)) k++; return `${b}-${k}`;
}
// the last place in nodeIds of a topic and its shown descendants, leaving out skip's branch
function mmEnd(X, id, skip) {
  let k = X.pos.get(id); for (const s = [id]; s.length;) X.kids.get(s.pop()).forEach(c => { if (c !== skip) { k = Math.max(k, X.pos.get(c)); s.push(c); } });
  return k;
}
const mmAfter = (X, V, id, k) => { const i = X.pos.get(id), j = i <= k ? k : k + 1; return j === i ? [] : [{ op: 'move', id, view: V.id, index: j }]; }; // just after what is at k now
const mmBefore = (X, V, id, b) => { const i = X.pos.get(id), j = i < b ? b - 1 : b; return j === i ? [] : [{ op: 'move', id, view: V.id, index: j }]; };
const mmSide = (V, id, value) => ({ op: 'set', view: V.id, path: ['present', id, 'side'], value });
// what the picture shows of the first-level topics' sides, set where no side is given, so a move, an add, a hide or a delete
// does not swing the others (audit 13); but: a topic, or a set of them, left out
const mmPins = (X, V, g, but) => g.nodes.filter(n => n.depth === 1 && (but instanceof Set ? !but.has(n.id) : n.id !== but) && !X.side(n.id)).map(n => mmSide(V, n.id, n.side));
// the same for a gesture that has no picture at hand: laid out only when a first-level topic is left to pin
const mmPinsAt = (model, X, V, at, but = new Set()) => (X.ids.some(id => X.depth.get(id) === 1 && !but.has(id) && !X.side(id)) ? mmPins(X, V, mmGeo(model, V, at), but) : []);
const mmUnside = (X, V, id) => (mmGet(mmGet(X.P, id), 'side') !== undefined ? [mmSide(V, id, undefined)] : []);
// T goes under a topic other than the root: its side, if given, goes, and the first-level topics but T (and but, what goes deeper
// with it) are pinned, as the demote does: a deeper T moved changes the bands' heights all the same (audit 43)
const mmLeave = (X, V, g, T, but = T.id) => [...mmPins(X, V, g, but), ...mmUnside(X, V, T.id)];
const mmInside = (X, id, of) => { for (let p = of; p != null; p = X.up(p)) if (p === id) return true; return false; }; // of is id or under it
const mmRealInside = (X, id, of) => mmInside(X, id, of) || mmUnder(X, id, of); // model parent cycle too (audit 89 [16])
const mmGeo = (model, V, at) => (MM_OBJ(at && at.geo) && at.geo.mm ? at.geo : mmRun(model, V)); // the canvas's, as measured in the host's font

/* add(model, view, entry, label, at): a child of the topic selected (the root when none), after its parent's last shown
   descendant; with no topic shown, a root */
function mmAdd(model, view, entry, label, at) {
  const V = mmView(model, view); if (!V || !MM_OBJ(entry) || entry.type !== MM_T) return null;
  const X = mmIndex(model, V), text = String(label ?? '').trim(); if (!text) return mmErr('a topic needs its text: type it');
  const p = [...MM_ARR(MM_OBJ(at) && at.sel)].reverse().find(id => X.shown.has(id)) ?? X.roots[0] ?? X.ids[0] ?? null;
  const element = { id: mmNewId(model, text), type: MM_T, label: text, ...(p != null ? { parent: p } : {}) };
  // under a topic that lives in this view only, a topic of this view only too: a model topic never has a parent other views lack (audit 22)
  const here = p != null && MM_ARR(V.nodes).some(x => MM_OBJ(x) && x.id === p);
  return [...(p != null ? mmPinsAt(model, X, V, at) : []), { op: 'add', element, view: V.id, ...(here ? { in: 'view' } : {}), ...(p != null ? { index: mmEnd(X, p) + 1 } : {}) }];
}

/* moveTo(model, view, id, at): Alt + arrows ({ by }) or a drop ({ pt }, the dropped topic's centre) */
function mmMoveTo(model, view, id, at) {
  const V = mmView(model, view); if (!V || !MM_OBJ(at)) return null;
  const X = mmIndex(model, V); if (!X.shown.has(id)) return null;
  const g = mmGeo(model, V, at), T = g.byId[id]; if (!T) return null;
  // a model topic never goes under one this view alone holds (registry.js ownGuard, audit 23): refused, said
  if (Array.isArray(at.by)) return ownGuard(model, mmKeyMove(X, V, g, T, at.by));
  if (Array.isArray(at.pt)) return ownGuard(model, mmDrop(X, V, g, T, at.pt));
  return null;
}
// the siblings T is drawn among, top to bottom: a first-level topic's on its side
const mmSibs = (X, g, T) => (T.depth === 1 ? g.nodes.filter(n => n.depth === 1 && n.parent === T.parent && n.side === T.side).map(n => n.id) : X.kids.get(T.parent) || []);
function mmKeyMove(X, V, g, T, [dx, dy]) {
  const id = T.id, name = mmOne(X.N.get(id));
  if (T.depth === 0) return mmErr(`${name} is the root: it stays where it is; Alt + arrows move the topics around it`);
  const sibs = mmSibs(X, g, T), i = sibs.indexOf(id), pins = T.depth === 1 ? mmPins(X, V, g, null) : [];
  if (dy && !dx) { const o = sibs[i + Math.sign(dy)]; if (o == null) return [];
    const mv = dy < 0 ? mmBefore(X, V, id, X.pos.get(o)) : mmAfter(X, V, id, X.pos.get(o)); return [...pins, ...mv]; }
  if (!dx || dy) return null;
  const inward = (T.side === 'right') === (dx < 0);
  if (T.depth === 1 && inward) return [...mmPins(X, V, g, id), mmSide(V, id, T.side === 'right' ? 'left' : 'right')]; // across the root
  if (inward) { const P = T.parent, G = X.up(P), was = g.byId[P], ps = X.kids.get(G), nx = ps[ps.indexOf(P) + 1]; // promote: under its grandparent, after its old parent
    if (mmRealInside(X, id, G)) return mmErr('A topic cannot go under one of its own subtopics');
    // and before the parent's next sibling, which a nodeIds not in pre-order lists before the parent's last subtopic (audit 11)
    const mv = nx != null ? mmBefore(X, V, id, Math.min(X.pos.get(nx), mmEnd(X, P, id) + 1)) : mmAfter(X, V, id, mmEnd(X, P, id));
    return [...mmPins(X, V, g, null), ...(was.depth === 1 ? [mmSide(V, id, was.side)] : []), { op: 'reparent', id, parent: G }, ...mv]; } // every promote pins (audit 43)
  const S = sibs[i - 1]; if (S == null) return mmErr(`No topic above ${name} to move it into`); // demote: into the sibling before it, last
  if (mmRealInside(X, id, S)) return mmErr('A topic cannot go under one of its own subtopics');
  return [...mmLeave(X, V, g, T), { op: 'reparent', id, parent: S }, ...mmAfter(X, V, id, mmEnd(X, S, id))];
}
function mmDrop(X, V, g, T, [x, y]) {
  const id = T.id, hit = g.nodes.find(n => n.id !== id && x >= n.x && x <= n.x + n.w && y >= n.y && y <= n.y + n.h);
  // a root dropped: its first-level topics go deeper, so their sides go and none is pinned (audit 26)
  const deep = T.depth === 0 ? g.nodes.filter(n => n.depth === 1 && n.parent === id).map(n => n.id) : [], but = new Set([id, ...deep]), off = deep.flatMap(k => mmUnside(X, V, k));
  if (hit) {
    if (hit.root && T.depth === 1 && hit.id === T.parent) { const s = x < hit.x + hit.w / 2 ? 'left' : 'right'; // the root's other half: the other side
      return s === T.side ? [] : [...mmPins(X, V, g, id), mmSide(V, id, s)]; }
    if (hit.id === T.parent) return [];
    if (mmRealInside(X, id, hit.id)) return mmErr('A topic cannot go under one of its own subtopics');
    const top = hit.root ? [...mmPins(X, V, g, but), mmSide(V, id, x < hit.x + hit.w / 2 ? 'left' : 'right')] : mmLeave(X, V, g, T, but);
    return [...top, ...off, { op: 'reparent', id, parent: hit.id }, ...mmAfter(X, V, id, mmEnd(X, hit.id, id))];
  }
  // between two siblings drawn one above the other: the gap between their boxes, across both
  for (const P of g.nodes) { const kids = P.root ? ['right', 'left'].map(s => g.nodes.filter(n => n.parent === P.id && n.side === s)) : [MM_ARR(X.kids.get(P.id)).map(k => g.byId[k])];
    for (const list of kids) for (let k = 1; k < list.length; k++) { const a = list[k - 1], b = list[k];
      if (y < a.y + a.h || y > b.y || x < Math.min(a.x, b.x) || x > Math.max(a.x + a.w, b.x + b.w)) continue;
      if (a.id === id || b.id === id) return [];
      if (mmInside(X, id, P.id) || (P.id !== T.parent && mmUnder(X, id, P.id))) return mmErr('A topic cannot go under one of its own subtopics');
      const top = P.root ? [...mmPins(X, V, g, but), mmSide(V, id, a.side)] : mmLeave(X, V, g, T, but);
      return [...top, ...off, ...(P.id !== T.parent ? [{ op: 'reparent', id, parent: P.id }] : []), ...mmBefore(X, V, id, X.pos.get(b.id))]; } }
  return mmErr('Drop a topic on another to move it under it, or between two topics to put it there');
}

/* owner(model, view, id, parent): the Owner field and MCP move_to_box: keeps first-level sides pinned and clears stale
   sides when a topic leaves depth 1; refuses non-topic owners, cycles, view-own parents for model topics, and detaching
   a topic into a second root */
function mmOwner(model, view, id, parent) {
  const V = mmView(model, view); if (!V) return null;
  const X = mmIndex(model, V), to = parent ?? null;
  if (!X.topic(id)) {
    const x = X.N.get(id);
    if (!x) return null;
    if (to == null) return x.parent == null ? [] : null;
    return mmErr(`mindmap-kinds: ${mmOne(x)} is not a topic`);
  }
  const x = X.N.get(id);
  if ((x.parent ?? null) === to) return [];
  if (to == null) {
    if (X.parentOf(id) != null) {
      let top = id;
      for (const seen = new Set([id]); ;) {
        const p = X.parentOf(top);
        if (p == null) break;
        if (seen.has(p)) { top = null; break; }
        seen.add(p); top = p;
      }
      const otherRoot = X.roots.find(r => r !== id) ?? (top != null && top !== id ? top : null);
      if (otherRoot != null) return mmErr(`mindmap-root: ${mmOne(X.N.get(otherRoot))} is already the root; move ${mmOne(x)} under a topic instead`);
    }
  } else {
    if (!X.topic(to)) {
      const p = X.N.get(to);
      return mmErr(`topic-parent: ${p ? `${mmOne(p)} (${jsonText(to)})` : jsonText(to)} is not a topic`);
    }
    if (to === id) return mmErr('A topic cannot go under itself');
    if (mmUnder(X, id, to) || (X.shown.has(id) && X.shown.has(to) && mmInside(X, id, to))) return mmErr('A topic cannot go under one of its own subtopics');
  }
  const rep = n => (MM_OBJ(n) && n.id === id ? (to != null ? { ...n, parent: to } : (() => { const { parent: _, ...rest } = n; return rest; })()) : n);
  const nextModel = { ...model, nodes: MM_ARR(model && model.nodes).map(rep) };
  const nextView = { ...V, nodeIds: [...MM_ARR(V.nodeIds)], ...(Array.isArray(V.nodes) ? { nodes: V.nodes.map(rep) } : {}) };
  const after = mmIndex(nextModel, nextView), skip = new Set(), off = [];
  X.ids.forEach(k => {
    const keepSide = after.depth.get(k) === 1 || (mmKept(after, k) && !!X.side(k));
    if (X.depth.get(k) === 1 && !keepSide) skip.add(k);
    if (!keepSide || (k === id && X.depth.get(k) !== 1 && !mmKept(X, k))) off.push(...mmUnside(X, V, k));
  });
  if (!X.shown.has(id) && to != null && X.parentOf(to) != null) off.push(...mmUnside(X, V, id));
  const affectsShown = X.shown.has(id) || X.ids.some(k => mmUnder(X, id, k));
  const pins = affectsShown ? mmPinsAt(model, X, V, null, skip) : [];
  return ownGuard(model, [...pins, ...off, { op: 'reparent', id, parent: to }]);
}

/* remove(model, view, ids, fromModel): Delete hides each topic and its shown descendants (decision 15); Shift + Delete
   deletes it, and apply() takes its descendants. The hint line counts them */
function mmRemove(model, view, ids, fromModel) {
  const V = mmView(model, view); if (!V) return null;
  const X = mmIndex(model, V), raw = [...new Set(MM_ARR(ids))];
  const mine = raw.filter(id => X.topic(id)), other = raw.filter(id => !X.topic(id));
  if (!mine.length) return null;
  const said = (list, k, verb) => `${verb} ${list.map(id => mmOne(X.N.get(id))).join(', ')}${k ? ` and ${list.length === 1 ? 'its' : 'their'} ${mmPlural(k, 'subtopic')}` : ''}`;
  // every view's own topics too: apply() deletes another view's own topic under a model topic, so the hint counts it (audit 52, as clRemove)
  if (fromModel) { const M = everyOwn(model, V), MX = mmIndex(M.model, V), all = mmAllKids(MX), gone = new Set(), own = new Set(MM_ARR(M.model.nodes).slice(M.k).filter(MM_OBJ).map(x => x.id));
    // keep one representative per selected parent cycle, preferring model topics over view-own ones that would lift them (audit 90 [16])
    const delParent = c => { const p = MX.parentOf(c); return p != null && (!own.has(p) || own.has(c)) ? p : null; };
    const minePos = new Map(mine.map((id, i) => [id, i])), state = new Map(), rep = new Map();
    for (const id of mine) {
      if (state.has(id)) continue;
      const path = []; let p = id;
      for (; p != null && !state.has(p); p = delParent(p)) { state.set(p, 1); path.push(p); }
      let k = path.length;
      if (p != null && state.get(p) === 1) {
        k = path.indexOf(p); const cyc = path.slice(k);
        const cycRep = cyc.filter(c => minePos.has(c)).sort((a, b) => minePos.get(a) - minePos.get(b))[0] ?? null;
        cyc.forEach(c => rep.set(c, cycRep));
      }
      let above = p == null ? null : rep.get(p);
      for (let i = k - 1; i >= 0; i--) {
        const c = path[i];
        if (above != null) rep.set(c, above);
        else if (minePos.has(c)) { above = c; rep.set(c, c); }
        else rep.set(c, null);
      }
      path.forEach(c => state.set(c, 2));
    }
    const top = mine.filter(id => rep.get(id) === id);
    // a model topic under one a view alone holds is not taken with it: apply() lifts it (audit 23)
    top.forEach(r => { for (const s = [r]; s.length;) { const k = s.pop(); if (gone.has(k)) continue; gone.add(k); MM_ARR(all.get(k)).forEach(c => (!own.has(k) || own.has(c)) && s.push(c)); } });
    const more = [];
    if (other.length) {
      const allEl = new Map(), children = new Map(), edgeByNode = new Map(), ownEdge = new Set();
      const regAll = x => {
        if (!MM_OBJ(x) || typeof x.id !== 'string') return;
        if (!allEl.has(x.id)) allEl.set(x.id, x);
        MM_ARR(x.members).forEach(m => { regAll(m); if (MM_OBJ(m) && typeof m.id === 'string') (children.get(x.id) || children.set(x.id, []).get(x.id)).push(m.id); });
      };
      MM_ARR(M.model.nodes).forEach(n => {
        regAll(n);
        if (MM_OBJ(n) && typeof n.id === 'string' && typeof n.parent === 'string' && (!own.has(n.parent) || own.has(n.id))) (children.get(n.parent) || children.set(n.parent, []).get(n.parent)).push(n.id);
      });
      const addEdge = (e, isOwn) => {
        if (!MM_OBJ(e) || typeof e.id !== 'string') return;
        if (isOwn) ownEdge.add(e.id);
        regAll(e);
        [e.from, e.to].forEach(end => { if (typeof end === 'string') (edgeByNode.get(end) || edgeByNode.set(end, []).get(end)).push(e.id); });
      };
      MM_ARR(V.edges).forEach(e => addEdge(e, true));
      MM_ARR(model && model.edges).forEach(e => addEdge(e, false));
      const deadAll = new Set(gone), cascade = root => {
        for (const s = [root]; s.length;) {
          const k = s.pop();
          MM_ARR(children.get(k)).forEach(c => { if (!deadAll.has(c)) { deadAll.add(c); s.push(c); } });
          MM_ARR(edgeByNode.get(k)).forEach(eid => { if (!deadAll.has(eid) && (!own.has(k) || ownEdge.has(eid))) { deadAll.add(eid); s.push(eid); } });
        }
      };
      gone.forEach(cascade);
      const otherOwn = new Set(other.filter(id => allEl.has(id) && !deadAll.has(id) && allEl.get(id).from == null));
      const isUnderOther = id => {
        for (let p = allEl.get(id)?.parent, seen = new Set([id]); typeof p === 'string' && !seen.has(p); p = allEl.get(p)?.parent) {
          seen.add(p);
          if (otherOwn.has(p) && (!own.has(p) || own.has(id))) return true;
        }
        return false;
      };
      other.forEach(id => { if (allEl.has(id) && !deadAll.has(id) && !isUnderOther(id) && allEl.get(id).from == null) { more.push(id); deadAll.add(id); cascade(id); } });
      other.forEach(id => { if (allEl.has(id) && !deadAll.has(id)) { more.push(id); deadAll.add(id); cascade(id); } });
    }
    return { commands: [...mmPinsAt(model, X, V, null, gone), ...top.map(id => ({ op: 'delete', id })), ...more.map(id => ({ op: 'delete', id }))],
      say: `${said(top, gone.size - top.length, 'Deleted')}${more.length ? ` and ${mmPlural(more.length, 'other element')}` : ''}` }; }
  const mineSet = new Set(mine), underMine = new Map();
  const hasMineAnc = id => {
    if (underMine.has(id)) return underMine.get(id);
    const path = [], seen = new Set([id]); let p = X.up(id), ans = false;
    while (p != null && !seen.has(p)) {
      if (mineSet.has(p)) { ans = true; break; }
      if (underMine.has(p)) { ans = underMine.get(p); break; }
      seen.add(p); path.push(p); p = X.up(p);
    }
    if (p == null || !seen.has(p)) for (let i = 0; i < path.length; i++) underMine.set(path[i], ans);
    underMine.set(id, ans);
    return ans;
  };
  const top = mine.filter(id => !hasMineAnc(id)); // one under another goes with it
  const hide = []; top.filter(id => X.shown.has(id)).forEach(r => { for (const s = [r]; s.length;) { const k = s.pop(); hide.push(k); s.push(...X.kids.get(k)); } });
  // a topic (or element) in the view's own nodes lives in this view only: hiding it is deleting it (audit 21), as the canvas's Delete does
  const modelIds = new Set(MM_ARR(model && model.nodes).filter(MM_OBJ).map(x => x.id));
  const modelEdges = new Set(MM_ARR(model && model.edges).filter(MM_OBJ).map(x => x.id));
  const own = new Set([...MM_ARR(V.nodes).filter(MM_OBJ).map(x => x.id).filter(id => !modelIds.has(id)),
    ...MM_ARR(V.edges).filter(MM_OBJ).map(x => x.id).filter(id => !modelEdges.has(id))]);
  const elMap = new Map(), memIds = new Set(), shownIds = new Set(MM_ARR(V.nodeIds).filter(id => typeof id === 'string'));
  const shownEdges = new Set(MM_ARR(V.edgeIds).filter(id => typeof id === 'string'));
  const regEl = (x, isMem) => {
    if (!MM_OBJ(x) || typeof x.id !== 'string') return;
    if (!elMap.has(x.id)) elMap.set(x.id, x);
    if (isMem) memIds.add(x.id);
    MM_ARR(x.members).forEach(m => regEl(m, true));
  };
  MM_ARR(V.nodes).forEach(n => regEl(n, false));
  MM_ARR(model && model.nodes).forEach(n => regEl(n, false));
  MM_ARR(V.edges).forEach(e => regEl(e, false));
  MM_ARR(model && model.edges).forEach(e => regEl(e, false));
  // the view's subject (or a model element holding it in members) is never hidden (apply() refuses it): skipped, said
  const holdsSubj = id => { if (V.subject == null) return false;
    for (const s = [elMap.get(id)], seen = new Set(); s.length;) { const y = s.pop(); if (!MM_OBJ(y) || seen.has(y)) continue; seen.add(y);
      if (y.id === V.subject) return true; MM_ARR(y.members).forEach(m => s.push(m)); }
    return false; };
  const kept = hide.filter(id => !own.has(id) && holdsSubj(id)), keptSet = new Set(kept), out = hide.filter(id => !keptSet.has(id));
  const keptSay = kept.map(id => `kept ${mmOne(X.N.get(id))}, ${id === V.subject ? 'the' : 'which holds the'} view's subject: change the view's subject, or Shift + Delete deletes it`);
  const dead = new Set(out.filter(id => own.has(id))), deadAll = new Set(dead);
  const otherDels = [], otherHides = [];
  if (other.length) {
    const ownChildren = new Map(), ownEdgeByNode = new Map();
    MM_ARR(V.nodes).forEach(n => { if (MM_OBJ(n) && typeof n.id === 'string' && own.has(n.id) && typeof n.parent === 'string') (ownChildren.get(n.parent) || ownChildren.set(n.parent, []).get(n.parent)).push(n.id); });
    MM_ARR(V.edges).forEach(e => { if (MM_OBJ(e) && typeof e.id === 'string' && own.has(e.id)) [e.from, e.to].forEach(end => { if (typeof end === 'string') (ownEdgeByNode.get(end) || ownEdgeByNode.set(end, []).get(end)).push(e.id); }); });
    const addDead = id => {
      for (const s = [id]; s.length;) {
        const k = s.pop();
        if (deadAll.has(k)) continue;
        deadAll.add(k);
        MM_ARR(elMap.get(k)?.members).forEach(m => { if (MM_OBJ(m) && typeof m.id === 'string') s.push(m.id); });
        MM_ARR(ownChildren.get(k)).forEach(c => s.push(c));
        MM_ARR(ownEdgeByNode.get(k)).forEach(eid => s.push(eid));
      }
    };
    dead.forEach(k => { deadAll.delete(k); addDead(k); });
    const candOwn = new Set(other.filter(id => own.has(id) && !deadAll.has(id) && elMap.get(id)?.from == null));
    const hasOwnAnc = id => {
      for (let p = elMap.get(id)?.parent, seen = new Set([id]); typeof p === 'string' && own.has(p) && !seen.has(p); p = elMap.get(p)?.parent) {
        seen.add(p);
        if (candOwn.has(p)) return true;
      }
      return false;
    };
    other.forEach(id => {
      if (own.has(id)) {
        if (!deadAll.has(id) && elMap.get(id)?.from == null && !hasOwnAnc(id)) { otherDels.push(id); addDead(id); }
      }
    });
    other.forEach(id => {
      if (own.has(id)) {
        if (!deadAll.has(id)) { otherDels.push(id); addDead(id); }
      } else if (!memIds.has(id) && elMap.has(id)) {
        if (modelEdges.has(id)) { if (Array.isArray(V.edgeIds) && shownEdges.has(id)) otherHides.push(id); }
        else if (shownIds.has(id)) {
          if (holdsSubj(id)) keptSay.push(`kept ${mmOne(elMap.get(id))}, ${id === V.subject ? 'the' : 'which holds the'} view's subject: change the view's subject, or Shift + Delete deletes it`);
          else otherHides.push(id);
        }
      }
    });
  }
  if (!out.length && !otherHides.length && !otherDels.length) {
    if (keptSay.length) return { commands: [], say: keptSay.join('; ').replace(/^[a-z]/, c => c.toUpperCase()) };
    return [];
  }
  // core hide drops present.<id>: a side set again, so Show brings the topic back on it (a hidden topic's side is ignored)
  const side = out.filter(id => mmGet(mmGet(X.P, id), 'side') !== undefined).map(id => mmSide(V, id, mmGet(mmGet(X.P, id), 'side')));
  // apply()'s delete takes what is parented to it: a model element under a deleted own node, shown or not, first moves up to
  // its nearest ancestor not deleted (none: a root), so Delete deletes only what lives in this view (audit 22)
  const cyc = new Set(), cState = new Map(), parentByEl = id => { const p = elMap.get(id)?.parent; return typeof p === 'string' && elMap.has(p) ? p : null; };
  if (deadAll.size) {
    for (const id0 of elMap.keys()) {
      if (cState.has(id0) || memIds.has(id0)) continue;
      const path = []; let p = id0;
      for (; p != null && elMap.has(p) && !cState.has(p); p = parentByEl(p)) { cState.set(p, 1); path.push(p); }
      if (p != null && cState.get(p) === 1) for (let k = path.indexOf(p); k < path.length; k++) cyc.add(path[k]);
      for (let k = 0; k < path.length; k++) cState.set(path[k], 2);
    }
  }
  const lift = id => { if (cyc.has(id)) return null; let p = parentByEl(id); for (const seen = new Set([id]); p != null && deadAll.has(p) && !seen.has(p); p = parentByEl(p)) seen.add(p); return p != null && deadAll.has(p) ? null : p; };
  const keep = deadAll.size ? MM_ARR(model && model.nodes).filter(n => MM_OBJ(n) && typeof n.id === 'string' && !own.has(n.id) && deadAll.has(n.parent)).map(n => ({ op: 'reparent', id: n.id, parent: lift(n.id) })) : [];
  const outSet = new Set(out), outTop = keptSet.size ? out.filter(id => !outSet.has(X.up(id))) : top;
  const k = out.length - (keptSet.size ? outTop.length : top.filter(id => X.shown.has(id)).length), them = n => (n === 1 ? 'it' : 'them');
  let head = '';
  if (out.length) {
    head = dead.size === out.length ? `${said(outTop, k, 'Deleted')}: ${out.length === 1 ? 'it' : 'they'} lived in this view only; undo brings ${them(out.length)} back`
      : !dead.size ? `${said(outTop, k, 'Hid')}: the outline's Show, or undo, brings ${them(out.length)} back`
        : `${said(outTop, k, 'Removed')}: deleted ${mmPlural(dead.size, 'topic')} that lived in this view only, and hid ${mmPlural(out.length - dead.size, 'topic')}, which the outline's Show brings back; undo brings all back`;
  }
  const extra = [];
  if (otherDels.length) extra.push(`deleted ${otherDels.map(id => mmOne(elMap.get(id))).join(', ')}`);
  if (otherHides.length) extra.push(`hid ${otherHides.map(id => mmOne(elMap.get(id))).join(', ')}`);
  const sayParts = [...(head ? [head] : []), ...extra, ...keptSay];
  return { commands: [...(out.length ? mmPinsAt(model, X, V, null, outSet) : []), ...keep, ...out.filter(id => !own.has(id)).map(id => ({ op: 'hide', id, view: V.id })),
    ...otherHides.map(id => ({ op: 'hide', id, view: V.id })), ...out.filter(id => own.has(id)).map(id => ({ op: 'delete', id })),
    ...otherDels.map(id => ({ op: 'delete', id })), ...side.filter(c => !own.has(c.path[1]))],
  say: sayParts.join('; ').replace(/^[a-z]/, c => c.toUpperCase()) };
}
const mmAllKids = X => { const m = new Map(); X.N.forEach((n, id) => { const p = X.topic(id) && X.parentOf(id); if (p != null) (m.get(p) || m.set(p, []).get(p)).push(id); }); return m; };
const mmUnder = (X, id, of) => { for (let p = X.parentOf(of), seen = new Set(); p != null && !seen.has(p); seen.add(p), p = X.parentOf(p)) if (p === id) return true; return false; };

/* rename(model, view, id, text): F2, a topic's text; the panel's Name field too (field). A new text changes the topic's height and
   so its branch's band, which would swing the first-level topics with no side stored: pinned first, as every other gesture pins
   them (audit 44) */
function mmRename(model, view, id, text) {
  const V = mmView(model, view); if (!V) return null;
  const X = mmIndex(model, V); if (!X.topic(id)) return null;
  const s = String(text ?? '').trim(); if (!s) return mmErr('a topic needs its text');
  return [...mmPinsAt(model, X, V, null), { op: 'set', id, path: 'label', value: s }];
}
const mmField = (model, view, id, path, value) => {
  if (!(path === 'label' || (Array.isArray(path) && path.length === 1 && path[0] === 'label'))) return null;
  if (typeof value === 'string' || value == null) return mmRename(model, view, id, value);
  if (typeof value === 'number') {
    const V = mmView(model, view), X = V && mmIndex(model, V);
    return X && X.topic(id) ? [...mmPinsAt(model, X, V, null), { op: 'set', id, path: 'label', value }] : null;
  }
  return null;
};
const mmConnect = () => mmErr('A mindmap has no lines; drop a topic on another to move it');

/* the outline's Show on a topic: the topic and the descendants hidden with it (under it through hidden topics only), in
   one transaction, after its nearest shown ancestor's last shown descendant; null where nothing is hidden under it */
function mmShow(model, view, id) {
  const V = mmView(model, view); if (!V) return null;
  const X = mmIndex(model, V); if (!X.topic(id) || X.shown.has(id)) return null;
  const all = mmAllKids(X), add = [], seen = new Set(); // seen: a parent cycle among the hidden ends the walk
  for (const s = [id]; s.length;) { const k = s.pop(); if (seen.has(k)) continue; seen.add(k); add.push(k); const c = MM_ARR(all.get(k)).filter(c => !X.shown.has(c)); for (let i = c.length - 1; i >= 0; i--) s.push(c[i]); }
  const list = [...MM_ARR(V.nodeIds)], u = X.up(id), k = u == null ? list.length : mmEnd(X, u) + 1;
  list.splice(k, 0, ...add);
  // a shown topic that hangs under id once id is back (shown on its own while id was hidden) is not pinned; what is shown or
  // moved and is no first-level topic then (id back as a root or deeper, a topic under it at depth 2 or more) loses a side
  // it has, so the show leaves no side-first warning (audit 14); a first-level one keeps it (audit 26)
  const under = X.ids.filter(t => X.shown.has(t) && mmUnder(X, id, t)), after = mmIndex(model, { ...V, nodeIds: list });
  const off = [...add, ...under].filter(t => after.depth.get(t) !== 1 && !mmKept(after, t)).flatMap(t => mmUnside(X, V, t));
  return { commands: [...mmPinsAt(model, X, V, null, new Set(under)), ...off, { op: 'set', view: V.id, path: 'nodeIds', value: list }], say: `Showed ${mmOne(X.N.get(id))}${add.length > 1 ? ` and ${mmPlural(add.length - 1, 'subtopic')} hidden with it` : ''}` };
}

/* ---- the type ---- */
const MM_TYPE = registerDiagramType('mindmap', {
  untyped: null, // an element of no type is no topic: not drawn, said by mindmap-kinds (audit 30)
  title: 'mindmap',
  // the kinds of line it draws: any other a view lists is not drawn, which validate() says (src/core/model.js, audit 28)
  drawsOnly: [],
  listedEdges: true, // draws only view.edges when given, none when omitted
  elements: [{ type: MM_T, label: 'Topic' }],
  lines: [],
  layout: { run: mmRun, pins: false },
  draw: mmDraw,
  validate: mmProblems,
  rules: MM_RULES,
  describe: mmDescribe,
  word: () => 'Topic',
  rows: mmRows,
  edits: { connect: mmConnect, moveTo: mmMoveTo, add: mmAdd, remove: mmRemove, rename: mmRename, field: mmField, owner: mmOwner },
});

// the outline's Show, on a mindmap topic, shows what was hidden with it (the canvas's Show adds the one id): heard on the
// way down, before the panel's own
const mmEdit = TYPED.edit;
TYPED.edit = (I, c) => { mmEdit(I, c);
  c.api.root.addEventListener('click', e => { const b = e.target.closest && e.target.closest('.um-editor [data-show]');
    if (!b || c.def() !== MM_TYPE || !c.api.can('add')) return;
    const r = mmShow(c.model(), c.view(), b.dataset.show); if (!r) return;
    e.preventDefault(); e.stopPropagation(); I.ran(r); }, true); };

export { MM_TYPE, MM_RULES, MM_INK, mmIndex, mmSize, mmRun, mmDraw, mmProblems, mmDescribe, mmRows, mmAdd, mmMoveTo, mmOwner, mmRemove, mmRename, mmConnect, mmShow };
