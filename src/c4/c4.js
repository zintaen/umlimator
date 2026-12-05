import { countOf, registerDiagramType, idTable, ownNodes } from '../core/registry.js';
import { esc, fit, textW, widest } from '../core/text.js';
import { SHAPE, portsOn, r2, sidePorts } from '../draw/shapes.js';
import { extraEnds, goneLines, layoutTyped } from '../typed/layout.js';
import { commentConnect, umlModelMemo } from '../uml/class.js'; // SHAPE.note, a comment's look too
import { flowWrap } from '../uml/flow.js';
import { boxHead, ownIndex, ownersOn, readingOrder } from '../uml/owners.js';
import { brLines, goneIn } from '../typed/draw.js';
import { snKindName, snLineName } from '../uml/structure.js';
import { usedIds, jsonText, labelOr, elName, isGone } from '../core/model.js';

/* ---------- C4's elements and static views, c4.landscape, c4.context, c4.container, c4.component (work package M2.6,
   notes/milestone-2.md §5.1, §5.2, §6.1, §6.5, §7.5, §7.5.1) ----------
   People, software systems, containers and components, each drawn in the map's card shape its props.shape names (a person
   `person`, the rest `box`, by default: S11) with C4's three lines over it: its name, [Container: technology], its
   description; an external element grey. A view's subject, when it lists it, is a dashed boundary holding what it owns
   that the view shows (ownersOn). A relationship whose end the view does not show is drawn between the nearest owners it
   shows, one implied line a pair, dashed, unless a relationship joins them already (§5.2): derived when drawn, never stored,
   its id `<from>-><to>`. Each view kind checks what it may show (§5.1). D on a software system or a container that opens
   no view makes its container or component view (§6.1). One definition, registered under the four view names; the
   dynamic and deployment views are src/c4/views.js's, on the helpers exported here. Laid out by layoutTyped from the
   host's ranking, repair and reroute off (§11). Ships in lib/umlimator-all.js only. */

const C4_OBJ = x => x !== null && typeof x === 'object' && !Array.isArray(x), C4_ARR = x => (Array.isArray(x) ? x : []);
const C4_HAS = x => x != null && String(x).trim() !== '';
const C4_P = x => (C4_OBJ(x.props) ? x.props : {});
const c4Name = elName;
const c4Plural = countOf; // "2 people", "2 classes" (audit 32)
const C4_WORD = { __proto__: null, 'c4.Person': 'Person', 'c4.SoftwareSystem': 'Software system', 'c4.Container': 'Container', 'c4.Component': 'Component',
  'c4.DeploymentNode': 'Deployment node', 'c4.ContainerInstance': 'Container instance', 'uml.Comment': 'Comment' };
const C4_TAG = { __proto__: null, 'c4.Person': 'Person', 'c4.SoftwareSystem': 'Software System', 'c4.Container': 'Container', 'c4.Component': 'Component' };
// a kind from another family in words, "Use case", "Data type", as the other views name it since audit 23 (audit 24); a type
// of no family ("constructor") as written; no type at all "Element", never a blank word and a "[]" tag (audit 26)
const c4Word = x => (typeof x.type === 'string' && Object.hasOwn(C4_WORD, x.type) ? C4_WORD[x.type] : typeof x.type === 'string' ? (x.type.includes('.') ? snKindName(x.type) : x.type || 'Element') : typeof x.type === 'number' || typeof x.type === 'boolean' ? String(x.type) : 'Element');
const C4_STATIC = ['c4.Person', 'c4.SoftwareSystem', 'c4.Container', 'c4.Component'], C4_DEPLOY = ['c4.DeploymentNode', 'c4.ContainerInstance'];
// the map's card shapes an element may name (S11): all but UML's node, which is the deployment view's
const C4_SHAPES = ['box', 'person', 'robot', 'browser', 'window', 'terminal', 'mobile', 'cylinder', 'pipe', 'folder', 'document', 'hexagon'];
const c4Shape = x => { const s = String(C4_P(x).shape ?? '').toLowerCase(); return C4_SHAPES.includes(s) ? s : x.type === 'c4.Person' ? 'person' : 'box'; };
const c4Ext = x => C4_P(x).external === true;
// "[Container: Python, FastAPI]", "[Software System]", "[Person]"
const c4TagOf = x => { const t = (typeof x.type === 'string' && C4_TAG[x.type]) || c4Word(x), tech = C4_P(x).technology; return `[${t}${C4_HAS(tech) && x.type !== 'c4.Person' && x.type !== 'c4.SoftwareSystem' ? ': ' + tech : ''}]`; };

/* ---- the element (§7.5): the map shape's outline, det and face, sized by its text ---- */
const C4 = { name: 13, nlh: 17, tag: 10, tlh: 14, d: 11, dlh: 14, dw: 220, dk: 4, minW: 160, maxW: 280, px: 14, py: 10, gap: 4 };
const C4_TOP = { __proto__: null, person: 26, robot: 16, browser: 14, window: 14, terminal: 14, folder: 9 }, C4_SIDE = { __proto__: null, mobile: 12, pipe: 12, hexagon: 12 };
function c4Parts(n) {
  const pad = C4.px + (C4_SIDE[n.sh] || 0), max = C4.maxW - 2 * pad, name = flowWrap(n.label, C4.name, max, 2), tag = fit(n.tag || '', C4.tag, max);
  const desc = C4_HAS(n.desc) ? flowWrap(n.desc, C4.d, Math.min(C4.dw, max), C4.dk) : [];
  const w = Math.ceil(Math.min(C4.maxW, Math.max(C4.minW, Math.max(widest(name, t => textW(t, C4.name) * 1.05), textW(tag, C4.tag), widest(desc, t => textW(t, C4.d))) + 2 * pad)));
  const text = Math.max(1, name.length) * C4.nlh + C4.tlh + (desc.length ? C4.gap + desc.length * C4.dlh : 0), body = text + 2 * C4.py;
  let h = (C4_TOP[n.sh] || 0) + body, top = C4_TOP[n.sh] || 0;
  if (n.sh === 'cylinder') { for (let k = 0; k < 4; k++) h = body + 3 * Math.max(5, Math.round(h * .11)); top = 2 * Math.max(5, Math.round(h * .11)); } // the lid above, its rim below
  return { name, tag, desc, w, h: Math.ceil(h), top, text, pad };
}
const c4Text = (x, y, t, px, wt, fill, cls, more = '') => `<text x="${r2(x)}" y="${r2(y)}" text-anchor="middle" class="${cls}"${more} fill="${fill}" style="font:${wt} ${px}px var(--um-sans, sans-serif)">${esc(t)}</text>`;
const C4_EL = {
  size: n => { const p = c4Parts(n); return { w: p.w, h: p.h }; },
  out: (n, d = 0) => SHAPE[n.sh || 'box'].out(n, d), face: n => SHAPE[n.sh || 'box'].face(n),
  inset: (n, s, t) => SHAPE[n.sh || 'box'].inset(n, s, t),
  // its outline, the map shape's details (a person's head, a cylinder's lid) and C4's three lines, centred under its top
  draw(n, c, f) {
    const S = SHAPE[n.sh || 'box'], P = c4Parts(n), cx = n.x + n.w / 2, max = n.w - 2 * P.pad, bottom = n.sh === 'cylinder' ? P.top / 2 : 0;
    let y = n.y + P.top + (n.h - P.top - bottom - P.text) / 2;
    const tx = [];
    P.name.forEach((t, i) => { tx.push(c4Text(cx, y + 13, fit(t, C4.name, max), C4.name, 600, 'var(--um-text)', 'c-name', i ? '' : ` data-o="${esc(n.id)}"`)); y += C4.nlh; });
    tx.push(c4Text(cx, y + 10, fit(P.tag, C4.tag, max), C4.tag, 400, 'var(--um-muted)', 'c-st')); y += C4.tlh + C4.gap;
    P.desc.forEach(t => { tx.push(c4Text(cx, y + 11, fit(t, C4.d, max), C4.d, 400, 'var(--um-text)', 'c-desc')); y += C4.dlh; });
    return `<g class="node c4${n.ext ? ' c4-ext' : ''}" data-id="${esc(n.id)}" data-shape="c4" data-c4="${n.sh}" tabindex="-1" role="img" aria-label="${esc(n.aria || `${c4Word(n)} ${n.label ?? ''}`)}">`
      + `<path d="${S.out(n)}" class="n-mask"/><path d="${S.out(n)}" class="n-body" fill="${f}" stroke="${c}"/>${S.det ? S.det(n, c, n.k) : ''}<g class="c-head">${tx.join('')}</g></g>`;
  },
};
C4_EL.ports = (n, side, k = 1) => portsOn(C4_EL, n, side, k);
SHAPE.c4 = C4_EL;
// a boundary (§7.5.1): a dashed box titled "<name> [Software System]", as C4 draws it; a name the author broke a line each, 16 px
// apart, in the header room its head grew (titleLh: src/uml/owners.js, audit 23)
SHAPE['c4-boundary'] = { titleLh: 16, frame: f => `<rect class="family-box" x="${f.x}" y="${f.y}" width="${f.w}" height="${f.h}" rx="6" fill="none" stroke="var(--um-muted)" stroke-dasharray="6 4"/>`
  + brLines(f.title ?? f.label ?? f.id).map((l, i) => `<text class="family-title" x="${r2(f.x + 12)}" y="${r2(f.y + 18 + i * 16)}" fill="var(--um-text)" style="font:600 12px var(--um-sans, sans-serif)" data-t="ft" data-o="${esc(f.id)}">${esc(fit(l, 12, f.w - 24))}</text>`).join('') };

/* ---- the model read: elements by id, their owners, relationships ---- */
function c4Index(model) {
  const at = new Map(); C4_ARR(model && model.nodes).forEach(n => { if (C4_OBJ(n) && typeof n.id === 'string' && !at.has(n.id)) at.set(n.id, n); });
  const E = C4_ARR(model && model.edges).filter(e => C4_OBJ(e) && typeof e.id === 'string'), rels = E.filter(e => e.type === 'c4.Relationship');
  // the chain of owners, nearest first; a cycle stops it. Euler tour (lazy, iterative) answers strict ancestry in O(1)
  const chain = id => { const out = [], seen = new Set([id]); for (let p = (at.get(id) || {}).parent; p != null && at.has(p) && !seen.has(p); p = at.get(p).parent) { seen.add(p); out.push(p); } return out; };
  let tin = null, tout = null;
  const tour = () => {
    if (tin) return;
    tin = new Map(); tout = new Map();
    const ch = new Map(), roots = [];
    at.forEach((n, id) => {
      const p = n.parent;
      if (p != null && p !== id && at.has(p)) { let a = ch.get(p); if (!a) ch.set(p, a = []); a.push(id); }
      else if (p == null || !at.has(p)) roots.push(id);
    });
    let t = 0; const stN = [], stI = [];
    for (const r of roots) {
      stN.push(r); stI.push(-1);
      while (stN.length) {
        const k = stN.length - 1, u = stN[k], i = stI[k];
        if (i < 0) { tin.set(u, ++t); stI[k] = 0; continue; }
        const ks = ch.get(u);
        if (ks && i < ks.length) { stI[k] = i + 1; const c = ks[i]; if (!tin.has(c)) { stN.push(c); stI.push(-1); } }
        else { tout.set(u, t); stN.pop(); stI.pop(); }
      }
    }
  };
  const acyclic = id => (tour(), tin.has(id));
  const holds = (a, b) => {
    if (a == null || b == null || a === b || !at.has(a) || !at.has(b)) return false;
    tour();
    if (tin.has(b)) return tin.has(a) && tin.get(a) < tin.get(b) && tout.get(b) <= tout.get(a);
    const seen = new Set([b]);
    for (let p = at.get(b).parent; p != null && at.has(p) && !seen.has(p); p = at.get(p).parent) { if (p === a) return true; seen.add(p); }
    return false;
  };
  const firstUp = (id, pred, self = false) => {
    if (!at.has(id)) return null;
    tour();
    const seen = tin.has(id) ? null : new Set();
    for (let p = self ? id : at.get(id).parent; p != null && at.has(p); p = at.get(p).parent) {
      if (seen) { if (seen.has(p)) break; seen.add(p); }
      if (pred(p)) return p;
    }
    return null;
  };
  const kids = (id, type) => [...at.values()].filter(n => n.parent === id && n.type === type).map(n => n.id);
  return { at, E, rels, chain, kids, holds, firstUp, acyclic };
}
function c4NearIn(I, set) {
  const memo = new Map();
  return (start, self = false) => {
    if (!I.at.has(start)) return null;
    if (self && set.has(start)) return start;
    const path = []; let cur = self ? start : I.at.get(start).parent, hit = null;
    const acyc = I.acyclic(start), seen = acyc ? null : new Set([start]);
    for (; cur != null && I.at.has(cur); cur = I.at.get(cur).parent) {
      if (acyc) {
        if (memo.has(cur)) { hit = memo.get(cur); break; }
        if (set.has(cur)) { hit = cur; break; }
        path.push(cur);
      } else {
        if (seen.has(cur)) break;
        if (set.has(cur)) { hit = cur; break; }
        seen.add(cur);
      }
    }
    if (acyc) for (const x of path) memo.set(x, hit);
    return hit;
  };
}
const C4_LOOK = { boxTypes: ['c4.SoftwareSystem', 'c4.Container'], qualify: false, shape: () => 'c4-boundary', word: c4Word };
// the view's picture: its boxes, titled as C4 titles a boundary, each named by what it holds
// a card diff() draws back removed because the view no longer shows it (its nodeOverrides' change): it opens no box, and no
// relationship is lifted to it or stops at it, as in the model after, whose relationships stay (audit 54: the diff page drew no
// implied line where the model after does). A deleted one is not: its relationships went with it, and its box holds what went too
const c4Ghost = view => goneIn(view, () => null);
function c4Pic(model, view, _I = null, _ownIdx = null) {
  const ghost = c4Ghost(view), pic = ownersOn(model, view, { ...C4_LOOK, ghost }, _ownIdx), I = _I || c4Index(model);
  // counted as the model after counts them: not a card diff() drew back removed (audit 55)
  const boxes = pic.boxes.map(b => { const x = pic.at.get(b.id), held = pic.counted(b.id).map(id => pic.at.get(id)), k = new Map();
    held.forEach(y => { const w = c4Word(y).toLowerCase(); k.set(w, (k.get(w) || 0) + 1); });
    return { ...boxHead({ ...b, title: `${c4Name(x)} [${C4_TAG[x.type]}]` }), aria: `${c4Word(x)} ${c4Name(x)}, a boundary holding ${[...k].map(([w, c]) => c4Plural(c, w)).join(', ') || 'nothing'}` }; });
  return { ...pic, I, boxes, ghost };
}

/* ---- the lines drawn (§5.2): the view's own relationships between shown elements, then one implied line a pair ---- */
// a relationship's end lifted to what the view shows of it: itself, else its nearest shown owner; null when the first shown
// thing up its chain is a boundary (a boundary is no end) or nothing is shown
function c4Lift(pic, id, shown = null) {
  const hit = x => (shown ? shown.has(x) : pic.ids.includes(x)) && !(pic.ghost && pic.ghost(x));
  const x = pic.I.firstUp(id, hit, true);
  return x == null || pic.open.has(x) ? null : x;
}
const C4_IMPLIED = new WeakSet(), C4_EDGE_META = new WeakMap();
function c4EdgeMeta(I) {
  let meta = C4_EDGE_META.get(I);
  if (meta) return meta;
  const byId = new Map(), firstEdge = new Map(), relIds = new Set(), relSet = new Set(I.rels), noteIds = new Set();
  const ownByFrom = new Map(), ownByTo = new Map(), clByEnd = new Map();
  let clCount = 0;
  for (let idx = 0; idx < I.E.length; idx++) {
    const e = I.E[idx];
    byId.set(e.id, e);
    if (!firstEdge.has(e.id)) firstEdge.set(e.id, e);
    if (e.type === 'c4.Relationship') relIds.add(e.id);
    if (e.type === 'uml.CommentLink') {
      noteIds.add(e.id);
      clCount++;
      const rec = [e, idx];
      let cf = clByEnd.get(e.from); if (!cf) clByEnd.set(e.from, cf = []); cf.push(rec);
      if (e.to !== e.from) { let ct = clByEnd.get(e.to); if (!ct) clByEnd.set(e.to, ct = []); ct.push(rec); }
    }
    if (e.type === 'c4.Relationship' || e.type === 'uml.CommentLink') {
      const rec = [e, idx];
      let of = ownByFrom.get(e.from); if (!of) ownByFrom.set(e.from, of = []); of.push(rec);
      let ot = ownByTo.get(e.to); if (!ot) ownByTo.set(e.to, ot = []); ot.push(rec);
    }
  }
  meta = { byId, firstEdge, relIds, relSet, noteIds, ownByFrom, ownByTo, clByEnd, clCount };
  C4_EDGE_META.set(I, meta);
  return meta;
}
function c4OwnLines(model, view, pic) {
  const ends = new Set(pic.ids.filter(id => !pic.open.has(id))), meta = c4EdgeMeta(pic.I);
  if (C4_OBJ(view) && Array.isArray(view.edges)) {
    const seen = new Set(), own = [];
    for (const x of view.edges) {
      const e = typeof x === 'string' ? meta.byId.get(x) : x;
      if (C4_OBJ(e) && !seen.has(e) && typeof e.id === 'string' && ends.has(e.from) && ends.has(e.to)) {
        seen.add(e); own.push(e);
      }
    }
    return { ends, own };
  }
  if (!ends.size) return { ends, own: [] };
  let degF = 0, degT = 0;
  for (const id of ends) { degF += meta.ownByFrom.get(id)?.length ?? 0; degT += meta.ownByTo.get(id)?.length ?? 0; }
  const byFrom = degF <= degT, map = byFrom ? meta.ownByFrom : meta.ownByTo, out = [];
  for (const id of ends) {
    const list = map.get(id); if (!list) continue;
    for (const rec of list) if (ends.has(byFrom ? rec[0].to : rec[0].from)) out.push(rec);
  }
  if (out.length > 1) out.sort((a, b) => a[1] - b[1]);
  return { ends, own: out.map(r => r[0]) };
}
function c4Lines(model, view, pic) {
  const shown = new Set(pic.ids), { ends, own } = c4OwnLines(model, view, pic);
  // a pair a relationship joins already, drawn or hidden by the view's list, takes no implied line; a listed line of another
  // kind (a uml.Dependency, a comment link) is no relationship, and leaves the implied line drawn (audit 28)
  // a relationship diff() brings back removed is gone from the model after: it joins no pair and is lifted into no implied line
  // (audit 48: the diff page drew no implied line where the model after does, and a "[+1]" for a relationship that is gone); it
  // still draws as its own ghost between two shown ends
  const gone = isGone, live = pic.I.rels.filter(e => !gone(e));
  // and one with an end diff() draws back removed (pic.ghost) is lifted as the model after lifts it, beside its own ghost (audit 54)
  const lit = pic.ghost ? new Set([...ends].filter(id => !pic.ghost(id))) : ends;
  const shownLive = pic.ghost ? new Set(pic.ids.filter(id => !pic.ghost(id))) : shown;
  const nearShown = c4NearIn(pic.I, shownLive), lift = id => { const x = nearShown(id, true); return x == null || pic.open.has(x) ? null : x; };
  const joined = new Set([...own.filter(e => e.type === 'c4.Relationship' && !gone(e)), ...live].filter(e => lit.has(e.from) && lit.has(e.to)).map(e => e.from + '\n' + e.to)), implied = new Map(), viaSeen = new Map();
  live.forEach(r => { if (lit.has(r.from) && lit.has(r.to)) return; // shown as itself, or hidden from the view: never lifted
    const a = lift(r.from), b = lift(r.to), k = a + '\n' + b;
    if (a == null || b == null || a === b || joined.has(k)) return;
    if (!implied.has(k)) { const item = { id: `${a}->${b}`, from: a, to: b, of: [], via: [] }; C4_IMPLIED.add(item); implied.set(k, item); viaSeen.set(item, new Set()); }
    // the hidden elements it is lifted through, whose change (a move to another owner) moves it (audit 46)
    const L = implied.get(k), seen = viaSeen.get(L);
    L.of.push(r);
    for (const [end, top] of [[r.from, a], [r.to, b]]) {
      const cyc = pic.I.acyclic(end) ? null : new Set();
      for (let x = end; x != null && pic.I.at.has(x) && x !== top && !seen.has(x); x = pic.I.at.get(x).parent) {
        if (cyc) { if (cyc.has(x)) break; cyc.add(x); }
        seen.add(x); L.via.push(x);
      }
    } });
  return { own, implied: [...implied.values()] };
}
// the lines drawn as diff() compares them (audit 41): a relationship by its id, an implied line by its ends and what it stands for,
// so a hidden element moved to another owner, which moves the implied line, lists the view
const c4Keys = ({ own, implied }) => [...own.map(e => JSON.stringify(['own', e.id])), ...implied.map(l => JSON.stringify(['implied', l.from, l.to, l.of.map(r => r.id)]))];
// rename: F2 on a relationship holds its text, "description [technology]": the technology when unchanged is not the description;
// what is left is set as its label. Anything else: null, the canvas's own
function c4Rename(model, view, id, text) {
  // a container renamed: the default set label, which apply() carries to the instances named as it (the deployment type's refs)
  const e = c4Index(model).rels.find(r => r.id === id) || (C4_OBJ(view) ? C4_ARR(view.edges) : []).find(r => C4_OBJ(r) && r.id === id && r.type === 'c4.Relationship'); if (!e) return null;
  const tech = C4_P(e).technology, t = String(text ?? '').trim(), label = C4_HAS(tech) && t.endsWith(`[${tech}]`) ? t.slice(0, -String(tech).length - 2).trim() : t;
  return label === (e.label ?? '') ? [] : [{ op: 'set', id, path: 'label', value: label || undefined }];
}
const c4LineLabel = e => [e.label, C4_HAS(C4_P(e).technology) ? `[${C4_P(e).technology}]` : ''].filter(C4_HAS).join(' ');
// accessible names (A1): "Container Shop API, Python, FastAPI: Catalogue, basket, checkout and accounts as a JSON API"
function c4NodeName(x) {
  if (x.type === 'uml.Comment') return 'Comment: ' + c4Name(x);
  const P = C4_P(x), tech = x.type === 'c4.Container' || x.type === 'c4.Component' ? P.technology : null;
  return `${c4Ext(x) ? 'External ' + c4Word(x).toLowerCase() : c4Word(x)} ${c4Name(x)}${C4_HAS(tech) ? ', ' + tech : ''}${C4_HAS(P.description) ? ': ' + P.description : ''}`;
}
// "Relationship from Storefront to Shop API: Reads the catalogue and places orders through [JSON over HTTPS]"; an implied
// line names what it stands for and where they are edited
// (pic.nameOf: how the view names an element, a deployment view's instance by its container's name, as drawn)
function c4LineName(e, pic) {
  const nm = id => (pic.nameOf || c4Name)(pic.at.get(id) || { id });
  if (C4_IMPLIED.has(e) && Array.isArray(e.of)) { const said = e.of.map(r => `${nm(r.from)} to ${nm(r.to)}${C4_HAS(r.label) ? ', ' + r.label : ''}`);
    return `Implied relationship from ${nm(e.from)} to ${nm(e.to)}, standing for ${c4Plural(e.of.length, 'relationship')}: ${said.join('; ')}. Edit them where their own ends are shown`; }
  if (e.type === 'uml.CommentLink') return `Comment link from ${nm(e.from)} to ${nm(e.to)}`;
  // a listed line of another kind by its own kind, "Association", never "Relationship" (audit 26)
  const said = c4LineLabel(e); return `${e.type === 'c4.Relationship' ? 'Relationship' : snLineName(e.type)} from ${nm(e.from)} to ${nm(e.to)}${said ? ': ' + said : ''}`;
}

/* ---- the key (§7.5): each element type and shape drawn, external, the relationship and the implied line ---- */
const C4_LINE_LOOK = { rel: { from: 'none', to: 'open' }, implied: { from: 'none', to: 'open', dashed: true }, note: { from: 'none', to: 'none', dashed: true }, other: { from: 'none', to: 'none' } };
// a line's look: a listed line of another kind plain, never a relationship's arrow (audit 26)
const c4LineLook = (e, L) => (e.type === 'uml.CommentLink' ? L.note : e.type === 'c4.Relationship' ? L.rel : L.other);
function c4Legend(nodes, edges, says = 'uses, with its technology in brackets') {
  const els = [...new Map(nodes.filter(n => n.shape === 'c4').map(n => [`${n.type} ${n.sh} ${n.ext}`, n])).values()];
  const swatch = n => `<rect x="3" y="2" width="22" height="12" rx="3" fill="var(--um-${n.ext ? 'slate' : 'cyan'}-f)" stroke="var(--um-${n.ext ? 'slate' : 'cyan'})"/>`;
  const item = (name, says, svg) => `<span class="lgi" title="${esc(name + ' — ' + says)}"><svg class="lgs" viewBox="0 0 28 16" aria-hidden="true">${svg}</svg><b>${esc(name)}</b><span>${esc(says)}</span></span>`;
  const line = dashed => `<g stroke="var(--um-muted)" stroke-width="1.4" stroke-linejoin="round" fill="none"><path d="M2 8H25"${dashed ? ' stroke-dasharray="3 2"' : ''}/><path d="M17 4L26 8L17 12"/></g>`;
  return [...els.map(n => item(`${n.ext ? 'External ' + c4Word(n).toLowerCase() : c4Word(n)}${n.sh !== 'box' && !(n.sh === 'person' && n.type === 'c4.Person') ? ', ' + n.sh : ''}`,
    n.ext ? 'outside the system, drawn grey' : c4A(c4Word(n).toLowerCase()), swatch(n))), // "an actor" (audit 26)
  ...(edges.some(e => e.type === 'c4.Relationship' && !e.implied) ? [item('Relationship', says, line(false))] : []),
  ...(edges.some(e => e.implied) ? [item('Implied relationship', 'stands for relationships between what the two hold', line(true))] : []),
  ...(edges.some(e => e.type === 'uml.CommentLink') ? [item('Comment link', 'what a comment is about', C4_NOTE_LINE)] : []), // dashed, no head: never the implied line (audit 23)
  ...c4OtherKey(edges)];
}
// a listed line of another kind, drawn plain (c4LineLook): keyed "Line", as the object and component views key it (audit 27)
const c4Other = e => !e.implied && e.type !== 'c4.Relationship' && e.type !== 'uml.CommentLink';
const C4_OTHER_LINE = '<path d="M2 8H26" stroke="var(--um-muted)" stroke-width="1.4" fill="none"/>';
const c4OtherKey = edges => (edges.some(c4Other) ? [`<span class="lgi" title="Line — a kind of line this view does not draw as its own"><svg class="lgs" viewBox="0 0 28 16" aria-hidden="true">${C4_OTHER_LINE}</svg><b>Line</b><span>a kind of line this view does not draw as its own</span></span>`] : []);
// describe()'s count of the lines drawn: the relationships (the implied ones among them), the comment links, the lines of
// another kind, each by its own kind and never as a relationship (audit 27)
function c4Count(own, implied) {
  const notes = own.filter(e => e.type === 'uml.CommentLink').length, other = own.filter(c4Other).length, rels = own.length - notes - other + implied.length;
  const more = [...(notes ? [c4Plural(notes, 'comment link')] : []), ...(other ? [c4Plural(other, 'other line')] : [])];
  return `${c4Plural(rels, 'relationship')}${implied.length ? `, ${implied.length} of them implied` : ''}${more.length ? `, and ${more.join(' and ')}` : ''}`;
}
const C4_NOTE_LINE = '<path d="M2 8H26" stroke="var(--um-muted)" stroke-width="1.4" stroke-dasharray="3 2" fill="none"/>';

// an implied line the model before a diff drew and this one does not (audit 47: from the owner a container left): drawn back,
// as diff() says in view.diffMarks, implied and removed, between two elements the view still draws, a card or a box (audit 54:
// an instance put back into a deployment node drawn as a card before made it a box, and its old implied line went undrawn)
const c4Gone = (view, nodes, edges, pic, L) => { const nm = id => (pic.nameOf || c4Name)(pic.at.get(id) || { id });
  const box = new Set(pic.boxes.map(b => b.id)), inside = (o, x) => box.has(o) && pic.I.holds(o, x); // a box and what it holds: no line (layoutTyped's)
  return goneLines(view, new Set([...nodes.map(n => n.id), ...box]), new Set(edges.map(e => e.id))).filter(x => !inside(x.from, x.to) && !inside(x.to, x.from)).map(x => ({ id: x.id, _id: x.id, type: 'c4.Relationship', from: x.from, to: x.to, implied: [], end: L.implied,
    aria: `Implied relationship from ${nm(x.from)} to ${nm(x.to)}`, cut: 280, ...(x.label ? { label: x.label } : {}) })); };
function c4ImpliedProps(of, hasFn = C4_HAS) {
  const flow = of.every(r => r.flow === 'dep') ? 'dep' : of.some(r => r.flow === 'main') ? 'main' : undefined;
  const label = of.map(r => r.label).find(hasFn);
  return { label: [label, of.length > 1 ? `[+${of.length - 1}]` : ''].filter(hasFn).join(' ') || undefined, ...(flow && { flow }), ...(of.every(r => r.loop) && { loop: true }) };
}
function c4ImpliedEdges(model, view, picFn = c4Pic) {
  const { model: m } = ownNodes(model, view), pic = picFn(m, view);
  return c4Lines(m, view, pic).implied.map(e => ({ id: e.id, _id: e.id, type: 'c4.Relationship', from: e.from, to: e.to, implied: e.of.map(r => r.id), ...c4ImpliedProps(e.of) }));
}
/* ---- the view laid out (§7.5, §11) ---- */
function c4Geo({ model, view, pos, memo }) {
  const pic = c4Pic(model, view), { own, implied } = c4Lines(model, view, pic), P = id => (C4_OBJ(pos) && Object.hasOwn(pos, id) ? pos[id] : [0, 0]);
  const nodes = pic.ids.filter(id => !pic.open.has(id)).map(id => { const x = pic.at.get(id);
    if (x.type === 'uml.Comment') { const d = { id, label: c4Name(x), type: x.type, kind: 'file', shape: 'note', aria: c4NodeName(x), col: P(id)[0], row: P(id)[1] }; return { ...d, ...SHAPE.note.size(d) }; }
    // its own type, none kept as none: the key words a card as its tag and its name do, "Element" (audit 27)
    const ext = c4Ext(x), d = { id, label: c4Name(x), type: x.type, kind: ext ? 'external' : 'frontend', shape: 'c4', sh: c4Shape(x), ext, tag: c4TagOf(x), desc: C4_P(x).description,
      aria: c4NodeName(x), col: P(id)[0], row: P(id)[1] };
    return { ...d, ...C4_EL.size(d) }; });
  const edges = [...own.map(e => { const note = e.type === 'uml.CommentLink', label = note ? '' : c4LineLabel(e);
    return { id: e.id, _id: e.id, type: e.type, from: e.from, to: e.to, label: label || undefined, end: c4LineLook(e, C4_LINE_LOOK), aria: c4LineName(e, pic), cut: 280 }; }),
  ...implied.map(e => ({ id: e.id, _id: e.id, type: 'c4.Relationship', from: e.from, to: e.to, implied: e.of.map(r => r.id), reads: e.via, end: C4_LINE_LOOK.implied, aria: c4LineName(e, pic), cut: 280,
    ...c4ImpliedProps(e.of) }))];
  edges.push(...c4Gone(view, nodes, edges, pic, C4_LINE_LOOK));
  const g = layoutTyped({ nodes, edges, ...(pic.boxes.length ? { containers: pic.boxes } : {}), direction: view.direction === 'down' ? 'down' : 'right',
    gap: 48, rgap: 64, labelGaps: true, repair: false, reroute: false, shutBoxes: 2 }, memo);
  // on a copy (stage 4 §2.4): a person's or robot's body starts just above the highest line on its side, as a map card's
  // does (sidePorts), so each such end lands on its outline
  const sp = sidePorts(g), lift = new Map();
  g.nodes.forEach(n => { const p = (n.sh === 'person' || n.sh === 'robot') && sp.get(n), t = p ? Math.min(p.L, p.R) : Infinity; if (t < n.y + 14) lift.set(n, { ...n, portTop: t }); });
  const out = lift.size ? { nodes: g.nodes.map(n => lift.get(n) || n), byId: idTable(Object.fromEntries(g.nodes.map(n => [n.id, lift.get(n) || n]))),
    edges: g.edges.map(e => (lift.has(e.s) || lift.has(e.t) ? { ...e, s: lift.get(e.s) || e.s, t: lift.get(e.t) || e.t } : e)) } : {};
  return { ...g, ...out, legend: c4Legend(nodes, edges), order: [...readingOrder(pic), ...edges.map(e => e.id)] }; // a new object: what layoutTyped returned is never edited
}

/* ---- validators (§5.1, §6.5). Each problem: { level, rule, path, message, ids } ---- */
const C4_RULES = {
  'c4-level': 'a view shows only what its level draws: a landscape or context view people and software systems; a container view containers too; a component view the components of its subject; an element is not listed with its owner unless that owner is the view\'s subject',
  'c4-subject': 'a context or container view zooms into a software system, a component view into a container; a context view shows its subject',
  'c4-owner': 'a container is owned by a software system, a component by a container, a container instance by a deployment node; a person or software system by nothing; a comment by no C4 element',
  'c4-instance': 'a container instance names a container',
  'c4-relationship': 'a relationship joins two static elements or two deployment elements, never an element and its own owner',
  'c4-zoom': 'a software system opens a view whose subject is that system, a container one whose subject is that container',
  'c4-description': 'every element has a description',
  'c4-technology': 'every container and component has a technology',
  'c4-label': 'every relationship has a description',
  'c4-title': 'every view has a title',
  'c4-note-box': 'a comment\'s link to what the view draws as a box (a boundary, a deployment node holding what it shows) is not drawn: a line ends on an element, never on a box',
};
const C4_KIND = { __proto__: null, 'c4.landscape': 'landscape', 'c4.context': 'context', 'c4.container': 'container', 'c4.component': 'component' };
// what each static view kind may show (§5.1), and the type its subject is
const C4_SHOWS = { __proto__: null, landscape: ['c4.Person', 'c4.SoftwareSystem'], context: ['c4.Person', 'c4.SoftwareSystem'], container: ['c4.Person', 'c4.SoftwareSystem', 'c4.Container'],
  component: ['c4.Person', 'c4.SoftwareSystem', 'c4.Container', 'c4.Component'] };
const C4_SUBJECT = { __proto__: null, context: 'c4.SoftwareSystem', container: 'c4.SoftwareSystem', component: 'c4.Container' };
const C4_OWNER = { __proto__: null, 'c4.Container': 'c4.SoftwareSystem', 'c4.Component': 'c4.Container', 'c4.ContainerInstance': 'c4.DeploymentNode' };
const C4_DYN_LEVEL = { __proto__: null, 'c4.SoftwareSystem': 'container', 'c4.Container': 'component' };
const c4A = w => (/^(?!us|uni)[aeiou]/i.test(w) ? 'an ' : 'a ') + w; // "a use case", "an untyped"
const c4IdxMap = list => { const m = new Map(); list.forEach((x, i) => { if (!m.has(x)) m.set(x, i); }); return m; };
const c4CheckRel = (I, q, kind, known, say) => (e, path, viewBoxes, viewArg = null) => {
  if (!C4_OBJ(e) || isGone(e) || e.type !== 'c4.Relationship') return;
  const a = I.at.get(e.from), b = I.at.get(e.to), st = x => x && C4_STATIC.includes(x.type), dp = x => x && C4_DEPLOY.includes(x.type);
  if (a && b) {
    if (!(st(a) && st(b)) && !(dp(a) && dp(b))) say('error', 'c4-relationship', path, [e.id, e.from, e.to], `${e.id} joins ${q(e.from)}, ${c4A(kind(e.from))}, and ${q(e.to)}, ${c4A(kind(e.to))}: ${(st(a) || dp(a)) && (st(b) || dp(b)) ? 'a static element and a deployment one' : 'a relationship joins two static elements or two deployment elements'}`);
    else if (I.holds(e.to, e.from) || I.holds(e.from, e.to)) say('error', 'c4-relationship', path, [e.id, e.from, e.to], `${e.id} joins ${q(e.from)} and its own owner or part ${q(e.to)}`);
    return;
  }
  const K = known(viewArg), boxes = viewBoxes ? viewBoxes(K) : K.allBoxes;
  const ea = a || K.at.get(e.from) || boxes.get(e.from), eb = b || K.at.get(e.to) || boxes.get(e.to);
  if (!ea || !eb) return;
  const nonNode = id => K.mem.has(id) || K.edge.has(id) || K.frag.has(id) || (boxes.has(id) && !K.at.has(id));
  const sa = !nonNode(e.from) && st(ea), sb = !nonNode(e.to) && st(eb), da = !nonNode(e.from) && dp(ea), db = !nonNode(e.to) && dp(eb);
  const qEnd = (id, x) => jsonText(I.at.has(id) ? c4Name(I.at.get(id)) : c4Name(x));
  const kEnd = (id, x) => I.at.has(id) ? kind(id)
    : K.mem.has(id) ? (C4_HAS(x.type) ? c4Word(x).toLowerCase() : 'member')
      : K.edge.has(id) ? (C4_HAS(x.type) ? c4Word(x).toLowerCase() : 'line')
        : K.frag.has(id) ? (C4_HAS(x.type) ? c4Word(x).toLowerCase() : 'fragment')
          : boxes.has(id) && !K.at.has(id) ? (C4_HAS(x.type) ? c4Word(x).toLowerCase() : 'box')
            : c4Word(x).toLowerCase();
  if (!(sa && sb) && !(da && db))
    say('error', 'c4-relationship', path, [e.id, e.from, e.to], `${e.id} joins ${qEnd(e.from, ea)}, ${c4A(kEnd(e.from, ea))}, and ${qEnd(e.to, eb)}, ${c4A(kEnd(e.to, eb))}: ${(sa || da) && (sb || db) ? 'a static element and a deployment one' : 'a relationship joins two static elements or two deployment elements'}`);
};
const c4Read = (o, k) => (C4_OBJ(o) && typeof k === 'string' && Object.hasOwn(o, k) ? o[k] : null);
const c4OvGone = (view, id) => {
  if (!C4_OBJ(view)) return false;
  const ov = c4Read(view.nodeOverrides, id);
  if (ov && isGone(ov)) return true;
  return C4_OBJ(view.diffMarks) && c4Read(view.diffMarks.marks, id) === 'removed';
};
const c4LineRemoved = (view, e) => isGone(e) || (C4_OBJ(e) && typeof e.id === 'string' && C4_OBJ(view) && C4_OBJ(view.diffMarks) && c4Read(view.diffMarks.marks, e.id) === 'removed');
const C4_CTX_SEEN = new WeakMap(), C4_NULL_VIEW = Symbol('null-view');
function c4BuildCtx(model) {
  const I = c4Index(model), ownIdx = ownIndex(model, []), meta = c4EdgeMeta(I);
  const nodes = C4_ARR(model && model.nodes), edges = C4_ARR(model && model.edges), views = C4_ARR(model && model.views);
  const nAt = c4IdxMap(nodes), mAt = c4IdxMap(edges), viewIdx = new Map(), viewById = new Map();
  views.forEach((v, i) => {
    if (!viewIdx.has(v)) viewIdx.set(v, i);
    if (C4_OBJ(v) && !viewById.has(v.id)) viewById.set(v.id, v);
  });
  const q = id => JSON.stringify(I.at.has(id) ? c4Name(I.at.get(id)) : String(id));
  const kind = id => (I.at.has(id) ? c4Word(I.at.get(id)).toLowerCase() : 'nothing');
  const nodeProbs = [], relProbs = [];
  const pushTo = arr => (level, rule, path, ids, msg) => arr.push({ level, rule, path, ids: ids.filter(x => x != null), message: `${rule}: ${msg}` });
  const sayN = pushTo(nodeProbs), sayR = pushTo(relProbs);
  // the model's rules: said once, whichever view asks (validate() keeps one of each path and message)
  nodes.forEach((n, i) => { if (!C4_OBJ(n) || isGone(n)) return;
    const par = I.at.get(n.parent), livePar = par && !isGone(par) ? par : null;
    if (typeof n.type === 'string' && Object.hasOwn(C4_OWNER, n.type) && (livePar || {}).type !== C4_OWNER[n.type])
      sayN('error', 'c4-owner', `nodes[${i}].parent`, [n.id, n.parent], `${q(n.id)}, ${c4A(kind(n.id))}, is owned by ${n.parent != null && livePar ? `${q(n.parent)}, ${c4A(kind(n.parent))}` : 'nothing'}: its owner is ${c4A(C4_WORD[C4_OWNER[n.type]].toLowerCase())}`);
    if ((n.type === 'c4.Person' || n.type === 'c4.SoftwareSystem') && n.parent != null)
      sayN('error', 'c4-owner', `nodes[${i}].parent`, [n.id, n.parent], `${q(n.id)}, ${c4A(kind(n.id))}, is owned by ${q(n.parent)}${livePar ? `, ${c4A(kind(n.parent))}` : ''}: it is owned by nothing`);
    if (n.type === 'c4.DeploymentNode' && n.parent != null && (livePar || {}).type !== 'c4.DeploymentNode')
      sayN('error', 'c4-owner', `nodes[${i}].parent`, [n.id, n.parent], `${q(n.id)}, a deployment node, is owned by ${q(n.parent)}, ${livePar ? c4A(kind(n.parent)) : 'nothing'}: its owner is a deployment node or none`);
    // a comment is owned by no C4 element: under a card's it made the card a box, its lines then not drawn (audit 89 [13])
    if (n.type === 'uml.Comment' && n.parent != null && livePar && Object.hasOwn(C4_WORD, livePar.type))
      sayN('error', 'c4-owner', `nodes[${i}].parent`, [n.id, n.parent], `${q(n.id)}, a comment, is owned by ${q(n.parent)}, ${c4A(kind(n.parent))}: a comment is owned by no C4 element`);
    const inst = I.at.get(C4_P(n).container), liveInst = inst && !isGone(inst) ? inst : null;
    if (n.type === 'c4.ContainerInstance' && (liveInst || {}).type !== 'c4.Container')
      sayN('error', 'c4-instance', `nodes[${i}].props.container`, [n.id, C4_P(n).container], `${q(n.id)} is an instance of ${!C4_HAS(C4_P(n).container) ? 'nothing' : liveInst ? `${q(C4_P(n).container)}, ${c4A(kind(C4_P(n).container))}` : `${jsonText(String(C4_P(n).container))}, which is no element`}: it names a container`);
    // §6.5: a system's or container's opensView, when it names a C4 view, has that element as its subject
    const ov = (n.type === 'c4.SoftwareSystem' || n.type === 'c4.Container') && n.opensView != null && viewById.get(n.opensView);
    if (ov && !isGone(ov) && /^c4\./.test(String(ov.diagram)) && ov.subject !== n.id)
      sayN('warning', 'c4-zoom', `nodes[${i}].opensView`, [n.id, ov.subject], `${q(n.id)} opens view ${jsonText(labelOr(ov.title, ov.id))}, whose subject is ${ov.subject != null ? q(ov.subject) : 'none'}: it zooms into ${q(n.id)}`); });
  let extra = null, hasMissingModelRel = false;
  const known = () => (extra ||= extraEnds(model, I.at));
  const checkModelRel = c4CheckRel(I, q, kind, known, sayR);
  edges.forEach((e, i) => {
    if (!C4_OBJ(e) || isGone(e) || e.type !== 'c4.Relationship') return;
    if (!I.at.has(e.from) || !I.at.has(e.to)) hasMissingModelRel = true;
    checkModelRel(e, `edges[${i}]`, null);
  });
  let childrenById = null, relsByEnd = null;
  const boxRelsCache = new Map();
  const relsForBox = boxId => {
    if (boxRelsCache.has(boxId)) return boxRelsCache.get(boxId);
    if (!childrenById) {
      childrenById = new Map();
      I.at.forEach((n, id) => {
        if (n.parent != null && n.parent !== id && I.at.has(n.parent)) {
          let a = childrenById.get(n.parent); if (!a) childrenById.set(n.parent, a = []); a.push(id);
        }
      });
      relsByEnd = new Map();
      I.rels.forEach((r, idx) => {
        const add = id => { let a = relsByEnd.get(id); if (!a) relsByEnd.set(id, a = []); a.push(idx); };
        add(r.from);
        if (r.to !== r.from) add(r.to);
      });
    }
    const seen = new Set([boxId]), stack = [boxId], out = [];
    while (stack.length) {
      const u = stack.pop();
      const rs = relsByEnd.get(u);
      if (rs) for (const idx of rs) out.push(idx);
      const ch = childrenById.get(u);
      if (ch) for (const c of ch) if (!seen.has(c)) { seen.add(c); stack.push(c); }
    }
    boxRelsCache.set(boxId, out);
    return out;
  };
  return { I, ownIdx, meta, nAt, mAt, edges, viewIdx, viewById, q, kind, nodeProbs, relProbs, hasMissingModelRel, known, relsForBox };
}
function c4Ctx(model, view) {
  if (!C4_OBJ(model)) return c4BuildCtx(model);
  const ns = Array.isArray(model.nodes) ? model.nodes : null;
  const es = Array.isArray(model.edges) ? model.edges : null;
  const vs = Array.isArray(model.views) ? model.views : null;
  const nn = ns ? ns.length : 0, en = es ? es.length : 0, vn = vs ? vs.length : 0;
  const n0 = nn ? ns[0] : undefined, nMid = nn ? ns[nn >> 1] : undefined, nLast = nn ? ns[nn - 1] : undefined;
  const e0 = en ? es[0] : undefined, eLast = en ? es[en - 1] : undefined;
  const vk = C4_OBJ(view) ? view : C4_NULL_VIEW, c = C4_CTX_SEEN.get(model);
  if (c && c.nodes === ns && c.edges === es && c.views === vs && c.nn === nn && c.en === en && c.vn === vn
    && c.n0 === n0 && c.nMid === nMid && c.nLast === nLast && c.e0 === e0 && c.eLast === eLast && !c.seen.has(vk)) {
    c.seen.add(vk);
    return c.ctx;
  }
  const ctx = c4BuildCtx(model);
  C4_CTX_SEEN.set(model, { nodes: ns, edges: es, views: vs, nn, en, vn, n0, nMid, nLast, e0, eLast, seen: new Set([vk]), ctx });
  return ctx;
}
function c4StaticProblems(ctx, model, view, vi, picOpt = null) {
  const { I, q, kind, nAt, mAt } = ctx, out = [...ctx.nodeProbs];
  const say = (level, rule, path, ids, msg) => out.push({ level, rule, path, ids: ids.filter(x => x != null), message: `${rule}: ${msg}` });
  const at = vi >= 0 ? `views[${vi}]` : 'view';
  const K = C4_OBJ(view) && typeof view.diagram === 'string' && Object.hasOwn(C4_KIND, view.diagram) ? C4_KIND[view.diagram] : null;
  // a relationship by its path: the model's, else written inline in the view's edges (model.md)
  const vEdges = C4_OBJ(view) ? C4_ARR(view.edges) : [];
  if (vi < 0 && C4_OBJ(view) && C4_ARR(view.containers).length && ctx.hasMissingModelRel) {
    const viewEx = extraEnds(model, I.at, view);
    const checkSynth = c4CheckRel(I, q, kind, () => viewEx, say);
    ctx.edges.forEach((e, i) => checkSynth(e, `edges[${i}]`, null));
  } else out.push(...ctx.relProbs);
  if (vEdges.length) {
    const viewExtra = vi >= 0 ? ctx.known : v => extraEnds(model, I.at, v);
    const checkInline = c4CheckRel(I, q, kind, viewExtra, say), seenV = new Set();
    const viewBoxes = Ex => Ex.viewBoxes.get(vi) || new Map();
    vEdges.forEach((e, j) => {
      if (!C4_OBJ(e) || seenV.has(e) || mAt.has(e) || c4LineRemoved(view, e)) return;
      seenV.add(e);
      checkInline(e, `${at}.edges[${j}]`, viewBoxes, view);
    });
  }
  if (!K) return out;
  // the view's rules (§5.1)
  const ids = C4_ARR(view.nodeIds), liveIds = ids.filter(id => !isGone(I.at.get(id)) && !c4OvGone(view, id)), idSet = new Set(liveIds), nearOwner = c4NearIn(I, idSet), S = C4_SUBJECT[K], rawSubj = view.subject != null ? I.at.get(view.subject) : null, subj = rawSubj && !isGone(rawSubj) ? rawSubj : null;
  const viewRemoved = isGone(view) || (ids.length > 0 && !liveIds.length);
  if (!viewRemoved) {
    // none or not shown: a warning; one of the wrong kind, or naming no element: an error, as on a container or component view (audit 35)
    if (K === 'context' && !(subj && subj.type === S && idSet.has(view.subject)))
      say(view.subject == null || (subj && subj.type === S) ? 'warning' : 'error', 'c4-subject', `${at}.subject`, [view.subject], view.subject == null || rawSubj && isGone(rawSubj) ? 'a context view names the software system it is about as its subject' : `${q(view.subject)} is ${!subj || subj.type !== S ? 'not a software system' : 'not shown'}: a context view shows its software system`);
    // none (its subject deleted, as composite structure's subject-shown, audit 18): a warning; one of the wrong kind: an error
    if ((K === 'container' || K === 'component') && !(subj && subj.type === S))
      say(view.subject == null || rawSubj && isGone(rawSubj) ? 'warning' : 'error', 'c4-subject', `${at}.subject`, [view.subject], `${view.subject == null || rawSubj && isGone(rawSubj) ? 'the view has no subject' : I.at.has(view.subject) ? `its subject ${q(view.subject)} is ${c4A(kind(view.subject))}` : `its subject ${q(view.subject)} names no element`}: a ${K} view zooms into ${c4A(C4_WORD[S].toLowerCase())}`);
  }
  ids.forEach((id, k) => { const x = I.at.get(id); if (!x || isGone(x) || c4OvGone(view, id) || x.type === 'uml.Comment') return;
    const ok = Object.hasOwn(C4_SHOWS, K) && C4_SHOWS[K].includes(x.type) && !(K === 'component' && x.type === 'c4.Component' && x.parent !== view.subject);
    // a component owned by nothing says so, not "of \"undefined\"" (audit 77)
    if (!ok) say('error', 'c4-level', `${at}.nodeIds[${k}]`, [id], `${q(id)}, ${c4A(kind(id))}${x.type === 'c4.Component' && K === 'component' ? (x.parent != null ? ` of ${q(x.parent)}` : ' owned by nothing') : ''}, is not drawn in a ${K} view`);
    // §7.5.1: only the subject is a boundary; any other listed owner would box this element and drop the lines lifted onto it
    const o = nearOwner(id, false);
    if (ok && o != null && o !== view.subject) say('error', 'c4-level', `${at}.nodeIds[${k}]`, [id, o], `${q(id)} is listed with its owner ${q(o)}, which is not the view's subject: only the subject is drawn as a boundary`);
    const P = C4_P(x), j = nAt.get(x) ?? -1;
    if (C4_STATIC.includes(x.type) && !C4_HAS(P.description)) say('warning', 'c4-description', `nodes[${j}].props.description`, [id], `${q(id)} has no description`);
    if ((x.type === 'c4.Container' || x.type === 'c4.Component') && !C4_HAS(P.technology)) say('warning', 'c4-technology', `nodes[${j}].props.technology`, [id], `${q(id)}, ${c4A(kind(id))}, has no technology`); });
  let vAt = null;
  const pathOf = e => mAt.has(e) ? `edges[${mAt.get(e)}]` : `${at}.edges[${(vAt ||= c4IdxMap(vEdges)).get(e) ?? -1}]`;
  const pic = picOpt || c4Pic(model, view, I, ctx.ownIdx);
  c4NoteBox(model, view, pic, say, q, ctx, vi);
  c4OwnLines(model, view, pic).own.forEach(e => {
    if (!c4LineRemoved(view, e) && e.type === 'c4.Relationship' && !C4_HAS(e.label)) say('warning', 'c4-label', `${pathOf(e)}.label`, [e.id, e.from, e.to], `${e.id}, from ${q(e.from)} to ${q(e.to)}, has no description`); });
  if (!viewRemoved && !C4_HAS(view.title)) say('warning', 'c4-title', `${at}.title`, [], `view ${jsonText(view.id)} has no title`);
  return out;
}
function c4Problems(model, view) {
  const ctx = c4Ctx(model, view);
  return c4StaticProblems(ctx, model, view, ctx.viewIdx.get(view) ?? -1);
}

// a comment link the view would draw but for an end it draws as a box (pic.open): a line ends on an element, never on a box
// (§7.5.1, §7.5.5), so it is left out, and said, as the deployment view's c4-box-line says a relationship (audit 24)
function c4NoteBox(model, view, pic, say, q, _ctx = null, _vi = -2) {
  const vE = C4_OBJ(view) ? C4_ARR(view.edges) : [], meta = c4EdgeMeta(pic.I);
  const shown = new Set(pic.ids), mAt = _ctx ? _ctx.mAt : c4IdxMap(C4_ARR(model && model.edges));
  let vAt = null, vi = _vi >= -1 ? _vi : _ctx ? (_ctx.viewIdx.get(view) ?? -1) : -1;
  const emit = e => {
    if (c4LineRemoved(view, e) || c4OvGone(view, e.from) || c4OvGone(view, e.to) || isGone(pic.I.at.get(e.from)) || isGone(pic.I.at.get(e.to))) return;
    const box = [e.from, e.to].filter(id => pic.open.has(id)); if (box.length !== 1) return;
    const p = mAt.has(e) ? `edges[${mAt.get(e)}]` : `views[${vi >= 0 ? vi : (vi = C4_ARR(model.views).indexOf(view))}].edges[${(vAt ||= c4IdxMap(vE)).get(e) ?? -1}]`;
    say('warning', 'c4-note-box', p, [e.id, ...box],
      `${e.id}, from ${q(e.from)} to ${q(e.to)}, is not drawn: the view draws ${q(box[0])} as a box, which no line ends on`);
  };
  if (C4_OBJ(view) && Array.isArray(view.edges)) {
    const seen = new Set();
    for (const x of vE) {
      const e = typeof x === 'string' ? meta.byId.get(x) : x;
      if (C4_OBJ(e) && !seen.has(e) && e.type === 'uml.CommentLink' && shown.has(e.from) && shown.has(e.to)) { seen.add(e); emit(e); }
    }
    return;
  }
  if (!pic.open.size || !meta.clCount) return;
  const ends = pic.ids.filter(id => !pic.open.has(id));
  if (!ends.length) return;
  let degOpen = 0, degEnds = 0;
  for (const id of pic.open) degOpen += meta.clByEnd.get(id)?.length ?? 0;
  for (const id of ends) degEnds += meta.clByEnd.get(id)?.length ?? 0;
  const probe = degOpen <= degEnds ? pic.open : ends, matched = [], seen = new Set();
  for (const id of probe) {
    const list = meta.clByEnd.get(id); if (!list) continue;
    for (const rec of list) { const e = rec[0]; if (!seen.has(e) && shown.has(e.from) && shown.has(e.to)) { seen.add(e); matched.push(rec); } }
  }
  if (matched.length > 1) matched.sort((a, b) => a[1] - b[1]);
  for (const [e] of matched) emit(e);
}

/* ---- describe(): the view in sentences, each element in reading order, then each line by its accessible name ---- */
function c4Describe(model, viewId) {
  const v = C4_ARR(model && model.views).find(x => C4_OBJ(x) && x.id === viewId); if (!v) throw new Error(`umlimator: no view ${jsonText(viewId)}`);
  const pic = c4Pic(model, v), { own, implied } = c4Lines(model, v, pic), K = (typeof v.diagram === 'string' && Object.hasOwn(C4_KIND, v.diagram) && C4_KIND[v.diagram]) || 'C4', box = new Map(pic.boxes.map(b => [b.id, b]));
  return [`${labelOr(v.title, v.id)}: a C4 ${K === 'landscape' ? 'system landscape' : K === 'context' ? 'system context' : K} diagram of ${c4Plural(pic.ids.length, 'element')} and ${c4Count(own, implied)}.`,
    ...readingOrder(pic).map(id => (box.has(id) ? box.get(id).aria : c4NodeName(pic.at.get(id)))), ...[...own, ...implied].map(e => c4LineName(e, pic))].map(t => t.replace(/\.?$/, '.')).join('\n');
}

/* ---- editing (§6.1, §7.5) ---- */
const c4Used = model => { const used = new Set(C4_ARR(model.views).filter(C4_OBJ).map(v => v.id)); usedIds(model, used); return used; };
const c4Free = (used, base) => { if (!used.has(base)) return base; let k = 2; while (used.has(`${base}-${k}`)) k++; return `${base}-${k}`; };
// D (§6.1): a software system's container view, or a container's component view, made: the element (its boundary), what it
// owns a level down, and what their relationships reach, each lifted to that level; the element then opens it. One transaction
function c4Zoom(model, view, ids) {
  const I = c4Index(model), x = [...ids].reverse().map(id => I.at.get(id)).find(y => y && (y.type === 'c4.SoftwareSystem' || y.type === 'c4.Container'));
  if (!x) return null; if (x.opensView != null) return { error: `${c4Name(x)} opens "${x.opensView}" already: Enter opens it` };
  // one this view alone holds (view.nodes): no other view reaches it, so none zooms into it (audit 24)
  if (C4_OBJ(view) && C4_ARR(view.nodes).includes(x)) return { error: `${c4Name(x)} lives in this view only: no other view can show it` };
  // what this view alone holds is no other view's to show: never a child nor a far end of the new view, said (audit 25)
  const own = new Set(C4_OBJ(view) ? C4_ARR(view.nodes).filter(y => C4_OBJ(y) && I.at.get(y.id) === y).map(y => y.id) : []);
  const sys = x.type === 'c4.SoftwareSystem', kids = I.kids(x.id, sys ? 'c4.Container' : 'c4.Component').filter(y => !own.has(y)), inside = new Set(kids);
  // the far end of a relationship, at the new view's level: a person or a software system as it is, a container as it is (a
  // system's own are inside already), a component as its container, anything else not at all
  const level = id => I.firstUp(id, y => { const t = (I.at.get(y) || {}).type; return t === 'c4.Person' || t === 'c4.SoftwareSystem' || t === 'c4.Container'; }, true);
  const reach = [], reachSet = new Set(); I.rels.forEach(r => [[r.from, r.to], [r.to, r.from]].forEach(([a, b]) => { const up = I.firstUp(a, y => inside.has(y), true);
    const far = up && !inside.has(b) && !I.firstUp(b, y => inside.has(y), false) ? level(b) : null; const out = far === x.id ? null : far; if (out && !reachSet.has(out)) { reachSet.add(out); reach.push(out); } }));
  // an element reached with its owner is left to it, whose boundary the view would not draw (c4-level): its lines lift onto it
  const far = reach.filter(y => !I.firstUp(y, o => reachSet.has(o), false) && !own.has(y)), left = reach.filter(y => own.has(y)).map(y => c4Name(I.at.get(y)));
  const used = c4Used(model), id = c4Free(used, `${x.id}-${sys ? 'containers' : 'components'}`);
  const v = { id, diagram: sys ? 'c4.container' : 'c4.component', title: `${c4Name(x)}: ${sys ? 'containers' : 'components'}`, parent: view.id, subject: x.id, nodeIds: [x.id, ...kids, ...far] };
  return { commands: [{ op: 'addView', view: v }, { op: 'set', id: x.id, path: 'opensView', value: id }], say: `Made the view ${v.title}${left.length ? `; ${left.join(', ')} ${left.length > 1 ? 'live' : 'lives'} in this view only and ${left.length > 1 ? 'stay' : 'stays'} out` : ''}: Enter opens it` };
}
// T: an element's C4 type, picked among the four (c4-owner and c4-level then say what no longer fits)
function c4Retype(model, ids) {
  const I = c4Index(model), x = I.at.get(ids.at(-1)); if (!x || !C4_STATIC.includes(x.type)) return null;
  return { pick: C4_STATIC.map(t => C4_WORD[t]), then: i => (C4_STATIC[i] === x.type ? [] : [{ op: 'set', id: x.id, path: 'type', value: C4_STATIC[i] }]) };
}
const c4Key = (model, view, ids, key) => (key === 'd' || key === 'D' ? c4Zoom(model, view, ids) : key === 't' || key === 'T' ? c4Retype(model, ids) : null);
// add: a container added to a container view, or a component to a component view, is owned by the view's subject; a container
// added to a component view by its subject's software system (audit 24); one the view's level does not show (a container on a
// context view) is refused, not added owned by nothing (audit 23), and so is one with nothing to own it
const C4_PLURAL = { __proto__: null, 'c4.Person': 'people', 'c4.SoftwareSystem': 'software systems', 'c4.Container': 'containers', 'c4.Component': 'components' };
function c4Add(model, view, entry, label) {
  if (!C4_OBJ(view) || !C4_OBJ(entry)) return null;
  const I = c4Index(model), s = I.at.get(view.subject), K = typeof view.diagram === 'string' && Object.hasOwn(C4_KIND, view.diagram) ? C4_KIND[view.diagram] : null;
  if (K && Object.hasOwn(C4_SHOWS, K) && C4_STATIC.includes(entry.type) && !C4_SHOWS[K].includes(entry.type)) { const w = C4_SHOWS[K].map(t => C4_PLURAL[t]), lvl = C4_WORD[entry.type].toLowerCase();
    return { error: `This view shows ${w.slice(0, -1).join(', ')} and ${w.at(-1)}: ${c4A(lvl)} is added on ${c4A(lvl)} view` }; }
  if (!K) return null;
  if (!((K === 'container' && entry.type === 'c4.Container') || (K === 'component' && (entry.type === 'c4.Component' || entry.type === 'c4.Container')))) return null;
  const o = K === 'component' && entry.type === 'c4.Container' ? s && I.at.get(s.parent) : s, w = C4_WORD[entry.type].toLowerCase(), ow = C4_WORD[C4_OWNER[entry.type]].toLowerCase();
  if (!o || o.type !== C4_OWNER[entry.type]) return { error: `${c4A(w).replace(/^./, c => c.toUpperCase())} is owned by ${c4A(ow)}: this view has none to put it in` };
  const base = entry.type.split('.').pop().toLowerCase(), used = c4Used(model); let k = 1; while (used.has(base + k)) k++;
  return [{ op: 'add', element: { id: base + k, type: entry.type, ...(label ? { label } : {}), parent: o.id }, view: view.id }];
}
// the Owner field: a container's software systems, a component's containers, and never none (ownerRequired: c4-owner)
// (not one a relationship of it would then join to its own part: c4Blocks, audit 76; nor one a view would then list it, or
// what it holds, under: c4Levels, audit 77)
function c4Owners(model, x) {
  if (C4_OBJ(x) && x.from == null && x.type === 'uml.Comment') return x.parent != null ? [] : null; // none, to repair (audit 89 [13])
  if (!C4_OBJ(x) || x.from != null || typeof x.type !== 'string' || !Object.hasOwn(C4_OWNER, x.type) || x.type === 'c4.ContainerInstance') return null;
  const B = c4Blocks(model, x.id), L = c4Levels(model, x.id);
  return C4_ARR(model.nodes).filter(n => C4_OBJ(n) && n.type === C4_OWNER[x.type] && B(n.id) == null && L(n.id) == null).map(n => ({ id: n.id, label: c4Name(n) }));
}
// what c4-owner says of id under parent, in its words: a container is owned by a software system, a component by a container,
// a container instance by a deployment node, a deployment node by one or none, a person or a software system by nothing; null: none
function c4OwnerRule(model, id, parent) {
  const I = c4Index(model), x = I.at.get(id); if (!x) return null; const t = parent == null ? null : (I.at.get(parent) || {}).type, w = typeof x.type === 'string' && Object.hasOwn(C4_WORD, x.type) ? C4_WORD[x.type] : undefined;
  if (typeof x.type === 'string' && Object.hasOwn(C4_OWNER, x.type)) return t === C4_OWNER[x.type] ? null : `${c4A(w.toLowerCase())} is owned by ${c4A(C4_WORD[C4_OWNER[x.type]].toLowerCase())}`.replace(/^./, c => c.toUpperCase());
  if (x.type === 'uml.Comment') return parent != null && parent !== x.parent ? 'A comment is owned by no C4 element' : null; // audit 89 [13]
  if ((x.type === 'c4.Person' || x.type === 'c4.SoftwareSystem') && parent != null) return `${c4A(w.toLowerCase())} is owned by nothing`.replace(/^./, c => c.toUpperCase());
  return x.type === 'c4.DeploymentNode' && parent != null && t !== 'c4.DeploymentNode' ? 'A deployment node is owned by a deployment node or none' : null;
}
// the static level a view draws at: its own, a dynamic view's its subject's (dynLevel, src/c4/views.js); null: none (a deployment view)
const c4LevelOf = (I, v) => {
  if (!C4_OBJ(v) || typeof v.diagram !== 'string') return null;
  if (v.diagram !== 'c4.dynamic') return Object.hasOwn(C4_KIND, v.diagram) ? C4_KIND[v.diagram] : null;
  if (v.subject == null) return 'landscape';
  const t = (I.at.get(v.subject) || {}).type;
  return typeof t === 'string' && Object.hasOwn(C4_DYN_LEVEL, t) ? C4_DYN_LEVEL[t] : null;
};
// what c4-level would newly say once id moves under parent: in a view (static, or dynamic at its subject's level) that lists id
// or what it holds, one then listed with an owner that is not the view's subject, or a component of a component view then
// not its subject's; the words to refuse it in, null where none (audit 77)
function c4Levels(model, id) {
  const I = c4Index(model); if (!I.at.has(id)) return () => null;
  const under = [...I.at.keys()].filter(y => y === id || I.holds(id, y));
  const vs = C4_ARR(model && model.views).filter(C4_OBJ).map(v => { const K = c4LevelOf(I, v), ids = new Set(C4_ARR(v.nodeIds));
    return K ? { v, K, ids, ys: under.filter(y => ids.has(y) && I.at.get(y).type !== 'uml.Comment') } : null; }).filter(o => o && o.ys.length);
  // a deployment view of a software system lists instances of its containers only (depProblems' c4-level): an instance it lists of
  // a container under id, the container then out of the subject (audit 89 [12])
  const mine = new Set(under), deps = C4_ARR(model && model.views).filter(v => C4_OBJ(v) && v.diagram === 'c4.deployment' && (I.at.get(v.subject) || {}).type === 'c4.SoftwareSystem')
    .flatMap(v => C4_ARR(v.nodeIds).map(y => I.at.get(y)).filter(x => C4_OBJ(x) && x.type === 'c4.ContainerInstance').map(x => ({ v, x, c: I.at.get(C4_P(x).container) }))
      .filter(o => o.c && o.c.type === 'c4.Container' && mine.has(o.c.id) && I.holds(v.subject, o.c.id)));
  const OFF = Symbol('not drawn'), said = ({ v, K, ids }, y, ch, par) => { const t = I.at.get(y).type;
    if (!Object.hasOwn(C4_SHOWS, K) || !C4_SHOWS[K].includes(t) || (K === 'component' && t === 'c4.Component' && par !== v.subject)) return OFF;
    const o = ch.find(z => ids.has(z)); return o != null && o !== v.subject ? o : null; };
  return parent => { if (parent == null || !I.at.has(parent) || parent === id || I.holds(id, parent)) return null; const up = [parent, ...I.chain(parent)];
    for (const s of vs) for (const y of s.ys) { const ch = I.chain(y), was = said(s, y, ch, I.at.get(y).parent);
      const now = said(s, y, y === id ? up : [...ch.slice(0, ch.indexOf(id) + 1), ...up], y === id ? parent : I.at.get(y).parent);
      if (now != null && now !== was) { const T = jsonText(labelOr(s.v.title, s.v.id)), Y = c4Name(I.at.get(y));
        return now === OFF ? `A component view shows the components of its subject: ${Y} is listed in view ${T}`
          : `An element is not listed with its owner unless that owner is the view's subject: ${Y} would be listed with ${c4Name(I.at.get(now))} in view ${T}`; } }
    for (const { v, x, c } of deps) { const ch = I.chain(c.id), now = c.id === id ? up : [...ch.slice(0, ch.indexOf(id) + 1), ...up];
      if (!now.includes(v.subject)) return `A deployment view of a software system shows instances of its containers: ${c4Name(x)} is listed in view ${jsonText(labelOr(v.title, v.id))} of ${c4Name(I.at.get(v.subject))}`; }
    return null; };
}
// what blocks a new owner for id: the first relationship (the model's, or any view's own: the owner is the model's) that joins
// id, or what it holds, with the owner or one of its owners, which c4-relationship then calls an error; null where none does (audit 76)
function c4Blocks(model, id) {
  const I = c4Index(model), mine = x => x === id || I.holds(id, x), rels = [...I.rels, ...C4_ARR(model && model.views).flatMap(v => (C4_OBJ(v) ? C4_ARR(v.edges) : []))
    .filter(e => C4_OBJ(e) && e.type === 'c4.Relationship' && !I.rels.includes(e))];
  const L = rels.filter(e => mine(e.from) !== mine(e.to) && I.at.has(e.from) && I.at.has(e.to) && !I.holds(e.to, e.from) && !I.holds(e.from, e.to));
  return parent => { if (parent == null || !I.at.has(parent) || parent === id || I.holds(id, parent)) return null;
    return L.find(e => { const f = mine(e.from) ? e.to : e.from; return f === parent || I.holds(f, parent); }) || null; }; // inside itself: apply() refuses it
}
// owner: the Owner field's choice, a drop into a box (src/typed/edit.js) and MCP move_to_box, refused where c4-owner would call
// the new owner wrong (none for a container, audit 77), where a relationship would join an element and its own owner, in
// c4-relationship's words (audit 76, as cloud's, audit 19), and where a view would then list it under another owner than its
// subject, in c4-level's (audit 77); else the default
function c4Owner(model, view, id, parent) {
  const o = c4OwnerRule(model, id, parent); if (o) return { error: o };
  if (c4Blocks(model, id)(parent)) return { error: 'A relationship never joins an element and its own owner' };
  const l = c4Levels(model, id)(parent); return l ? { error: l } : null;
}

/* ---- the type, under its four static view names ---- */
// the model's people, once a model (rankFlip reads them for each line); a view laid out by flow puts them first by its zones
const C4_PEOPLE = new WeakMap(), c4People = model => {
  if (!C4_OBJ(model)) return new Set();
  const ns = C4_ARR(model.nodes);
  let c = C4_PEOPLE.get(model);
  if (!c || c.nodes !== model.nodes || c.len !== ns.length) {
    c = { nodes: model.nodes, len: ns.length, ids: new Set(ns.filter(n => C4_OBJ(n) && n.type === 'c4.Person').map(n => n.id)) };
    C4_PEOPLE.set(model, c);
  }
  return c.ids;
};
const c4Arranged = view => C4_OBJ(view) && view.arrange === 'flow' && view.zones !== false;
/* Layout by business flow (docs/diagrams/notes/layout-flow.md section 7.2, section 12 step 10): a relationship is a flow line,
   a comment link a dependency; people first, an external software system last, a container drawn as a cylinder (a database)
   in the band under the flow */
const c4FlowRole = e => (C4_OBJ(e) && e.type === 'uml.CommentLink' ? 'dep' : 'branch');
const c4ZoneOf = x => !C4_OBJ(x) ? null : x.type === 'c4.Person' ? 'first' : x.type === 'c4.SoftwareSystem' && c4Ext(x) ? 'last' : x.type === 'c4.Container' && c4Shape(x) === 'cylinder' ? 'under' : null;
const C4_ELEMENT_PROPS = [{ key: 'description', label: 'Description', kind: 'text' }, { key: 'technology', label: 'Technology', kind: 'text' },
  { key: 'external', label: 'External', kind: 'bool' }, { key: 'shape', label: 'Shape', kind: 'enum', options: C4_SHAPES }];
// connect: a relationship joins two static elements or two deployment elements and neither holds the other (c4-relationship);
// a comment link runs from a comment (commentConnect, src/uml/class.js, audit 46)
function c4RelProblem(model, view, from, to) {
  const V = C4_OBJ(view) ? view : C4_ARR(model && model.views).find(v => C4_OBJ(v) && v.id === view);
  const I = c4Index(V && C4_OBJ(model) ? ownNodes(model, V).model : model), a = I.at.get(from), b = I.at.get(to);
  const st = x => x && C4_STATIC.includes(x.type), dp = x => x && C4_DEPLOY.includes(x.type);
  const q = id => jsonText(I.at.has(id) ? c4Name(I.at.get(id)) : String(id)), kind = id => (I.at.has(id) ? c4Word(I.at.get(id)).toLowerCase() : 'element');
  if (!a || !b || (!(st(a) && st(b)) && !(dp(a) && dp(b)))) {
    const why = (st(a) || dp(a)) && (st(b) || dp(b)) ? ': a static element and a deployment one' : '';
    return { error: a && b ? `A relationship joins two static elements or two deployment elements${why}, not ${q(from)} (${c4A(kind(from))}) and ${q(to)} (${c4A(kind(to))})` : 'A relationship joins two static elements or two deployment elements' };
  }
  if (I.holds(to, from) || I.holds(from, to)) return { error: `A relationship cannot join ${q(from)} and its own owner or part ${q(to)}` };
  return null;
}
const c4Connect = (model, view, from, to, at, line) => (!C4_OBJ(line) || !line.type || line.type === 'c4.Relationship' ? c4RelProblem(model, view, from, to) : null) ?? commentConnect(model, view, from, to, line);
const c4PdfIdx = umlModelMemo(model => {
  const at = new Map(), relById = new Map();
  for (const n of C4_ARR(model && model.nodes)) if (C4_OBJ(n) && typeof n.id === 'string' && !at.has(n.id)) at.set(n.id, n);
  for (const e of C4_ARR(model && model.edges)) if (C4_OBJ(e) && e.type === 'c4.Relationship' && typeof e.id === 'string' && !relById.has(e.id)) relById.set(e.id, e);
  return { at, relById };
});
const C4_VIEW_RELS = new WeakMap();
function c4ViewRel(view, id) {
  if (!C4_OBJ(view)) return undefined;
  const ve = Array.isArray(view.edges) ? view.edges : null, vel = ve ? ve.length : 0;
  let c = C4_VIEW_RELS.get(view);
  if (!c || c.ve !== ve || c.vel !== vel) {
    const relById = new Map();
    if (ve) for (const r of ve) if (C4_OBJ(r) && r.type === 'c4.Relationship' && !relById.has(r.id)) relById.set(r.id, r);
    C4_VIEW_RELS.set(view, c = { ve, vel, relById });
  }
  return c.relById.get(id);
}
const C4_DEF = {
  title: 'C4 diagram',
  elements: [...C4_STATIC.map(t => ({ type: t, label: C4_WORD[t] })), { type: 'uml.Comment', label: 'Comment' }],
  lines: [{ type: 'c4.Relationship', label: 'Relationship' }, { type: 'uml.CommentLink', label: 'Comment link' }],
  props: { 'c4.Person': C4_ELEMENT_PROPS.filter(f => f.key !== 'technology'), 'c4.SoftwareSystem': C4_ELEMENT_PROPS.filter(f => f.key !== 'technology'),
    'c4.Container': C4_ELEMENT_PROPS, 'c4.Component': C4_ELEMENT_PROPS, 'c4.Relationship': [{ key: 'technology', label: 'Technology', kind: 'text' }], 'uml.CommentLink': [] },
  layout: c4Geo,
  boxes: (model, view) => c4Pic(model, view).boxes,
  boxEdges: false,
  impliedEdges: (model, view) => c4ImpliedEdges(model, view, c4Pic),
  // a line into a person is ranked as if it came from them, so people come first (C4 draws them at the top or left); in a view
  // laid out by flow its zones do that (c4ZoneOf), and no line turns round
  rankFlip: (e, model, view) => C4_OBJ(e) && !c4Arranged(view) && c4People(model).has(e.to) && !c4People(model).has(e.from),
  flowRole: c4FlowRole,
  zoneOf: c4ZoneOf,
  owners: c4Owners,
  ownerRequired: Object.keys(C4_OWNER), // c4-owner: a container, a component and a container instance have an owner, so no "none"
  // the model lines the view draws (validate()'s stories read it, audit 38): its own, and those an implied line stands for; not
  // one to a boundary it opens, which no line ends on
  drawn: (model, view) => { const { own, implied } = c4Lines(model, view, c4Pic(model, view)); return [...own.map(e => e.id), ...implied.flatMap(l => l.of.map(r => r.id))]; },
  drawnKeys: (model, view) => c4Keys(c4Lines(model, view, c4Pic(model, view))), // diff()'s: an implied line by its ends too (audit 41)
  validate: c4Problems,
  rules: C4_RULES,
  describe: c4Describe,
  // the PDF's tables (§9): an element's type; its technology and description; a relationship's text, with its technology
  word: (model, id) => { const x = c4PdfIdx(model).at.get(id); return x && (Object.hasOwn(C4_WORD, x.type) || x.type == null) ? c4Word(x) : null; }, // none: "Element", as its tag (audit 27)
  rows: (model, view, id) => { const x = c4PdfIdx(model).at.get(id); if (!x || !C4_STATIC.includes(x.type)) return null; const P = C4_P(x);
    return [...(C4_HAS(P.technology) ? [P.technology] : []), ...(C4_HAS(P.description) ? [P.description] : []), ...(c4Ext(x) ? ['external'] : [])]; },
  text: (model, view, id) => { const e = c4PdfIdx(model).relById.get(id) || c4ViewRel(view, id); return e ? c4LineLabel(e) || null : null; },
  edits: { add: c4Add, key: c4Key, rename: c4Rename, connect: c4Connect, owner: c4Owner },
};
const C4_TYPES = Object.keys(C4_KIND).map(name => registerDiagramType(name, C4_DEF));

export { c4FlowRole, c4ZoneOf, c4ImpliedProps, c4ImpliedEdges, c4Ghost, c4Gone, c4Count, c4OtherKey, c4LineLook, C4_NOTE_LINE, C4_TYPES, c4NoteBox, c4A, c4Word, C4_DEF, C4_RULES, C4_WORD, C4_SHAPES, c4Index, c4PdfIdx, c4NearIn, c4Pic, c4Lift, c4OwnLines, c4Lines, c4Keys, c4Geo, c4Ctx, c4StaticProblems, c4Problems, c4Describe, c4Legend, c4NodeName, c4LineName, c4LineLabel, c4Shape, c4TagOf, c4Ext, c4Zoom, c4Key, c4Add, c4Owners, c4Blocks, c4Rename, c4RelProblem, c4OvGone, c4LineRemoved };
