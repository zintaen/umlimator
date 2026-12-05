import { isGone, jsonText, labelOr } from '../core/model.js';
import { TYPED, aKind, diagramOf } from '../core/registry.js';
import { esc, fit, textW, widest } from '../core/text.js';
import { SHAPE, r2 } from '../draw/shapes.js';
import { brLines, goneIn } from '../typed/draw.js'; // SHAPE.classifier, whose ports the closed package takes

/* ---------- owners on the picture (work package 2.2, notes/stage-2.md §4 to §7) ----------
   What the class, package and object views share: which shown package is a box and what it holds (§4.1), the names drawn
   with the owners the view does not show (§6), the package's shape, open and closed (§5), and the rules about owners and
   boxes (§7, §10.3). Only lib/umlimator-all.js holds this file. */

const OWN_OBJ = x => x !== null && typeof x === 'object' && !Array.isArray(x), OWN_ARR = x => (Array.isArray(x) ? x : []);
const OWN_BOXES = ['uml.Package', 'uml.Profile']; // the node types that may be a box (§4.1, 1); a profile is a package (notes/stage-6.md §4.1)
// the types of rows 1 to 3 and 7 (a profile is a package) whose owner is a package (rule owner-kinds); comments are not checked
const OWNED = ['uml.Class', 'uml.Interface', 'uml.Enumeration', 'uml.DataType', 'uml.PrimitiveType', 'uml.Package', 'uml.Profile', 'uml.InstanceSpecification'];
// a box whose title the author broke (a Mermaid <br>): its header room grown by a line for each past the first, as tall as its
// shape draws them (its titleLh: the package's, the component's, the boundary's), so the lines sit over what it holds; a shape
// with none draws its title as it did (audit 23)
function boxHead(b) { const { head, ...rest } = b, S = Object.hasOwn(SHAPE, b.shape) ? SHAPE[b.shape] : null, k = brLines(b.title ?? b.label ?? b.id).length;
  return S && S.titleLh && k > 1 ? { ...rest, head: (k - 1) * S.titleLh } : S && S.titleLh ? rest : b; }
/* the lines a view draws, each with its path: the model's (edges[i]), then the view's own (view.edges objects, drawn as the
   model's are) at views[vi].edges[j]; one a model element's id (or an earlier own line's) takes is that one. That view's alone:
   validate() asks once a view (audit 24: the object, package, component, deployment and profile rules, as classProblems since
   audit 23) */
function viewLines(model, view) {
  const es = OWN_ARR(OWN_OBJ(model) ? model.edges : null), out = es.map((e, i) => [e, `edges[${i}]`]), vi = OWN_OBJ(view) ? OWN_ARR(model.views).indexOf(view) : -1;
  if (vi < 0) return out;
  const taken = new Set([...OWN_ARR(model.nodes), ...es].filter(OWN_OBJ).map(x => x.id));
  OWN_ARR(view.edges).forEach((e, j) => { if (OWN_OBJ(e) && typeof e.id === 'string' && !taken.has(e.id) && String(e.type || '').startsWith('uml.')) { taken.add(e.id); out.push([e, `views[${vi}].edges[${j}]`]); } });
  return out;
}
/* every line the model means: its own (edges), then each view's own (view.edges objects) whose id no model element or earlier
   line takes, first id wins. A line one view alone draws is a fact of the model all the same (stereotypes.js styIndex), so a
   profile's rows and names in another view say it too (audit 26) */
function modelLines(model) {
  const es = OWN_ARR(OWN_OBJ(model) ? model.edges : null), out = [...es], taken = new Set([...OWN_ARR(OWN_OBJ(model) ? model.nodes : null), ...es].filter(OWN_OBJ).map(x => x.id));
  OWN_ARR(OWN_OBJ(model) ? model.views : null).forEach(v => OWN_OBJ(v) && OWN_ARR(v.edges).forEach(e => {
    if (OWN_OBJ(e) && typeof e.id === 'string' && !taken.has(e.id) && String(e.type || '').startsWith('uml.')) { taken.add(e.id); out.push(e); } }));
  return out;
}
const ownName = x => String(labelOr(x.label, x.id)), ownAt = (at, id) => at.get(id) || { id }; // an id the index lacks (a member's) by itself, not a throw (audit 17)
const stereoOf = x => OWN_ARR(OWN_OBJ(x.props) ? x.props.stereotypes : null).filter(t => t != null && t !== '').map(String);

// every node of a model by id (the first of an id), and the chain of its owners, nearest first. An ownership cycle (the
// core's error) is broken: an element on one has no owner, and one under one stops at the first element of it it meets.
// members: the member types indexed too (a state's regions, notes/stage-4.md §6.1), each owned by its node
function ownIndex(model, members = []) {
  const at = new Map(), up = new Map(), mems = new Set(), put = (x, p) => { if (OWN_OBJ(x) && typeof x.id === 'string' && !at.has(x.id)) { at.set(x.id, x); up.set(x.id, p); return true; } };
  OWN_ARR(OWN_OBJ(model) ? model.nodes : null).forEach(n => OWN_OBJ(n) && put(n, n.parent)); // a null in nodes is validate's error, not a throw
  if (members.length) [...at.values()].forEach(n => OWN_ARR(n.members).forEach(m => { if (OWN_OBJ(m) && members.includes(m.type) && put(m, n.id)) mems.add(m.id); }));
  // the ids on a cycle, found once, each id walked once (audit 72: chain() found them again for every id, so a model nested
  // n deep cost n * n to validate)
  const cyc = new Set(), state = new Map(); // 1: on the walk now; 2: done
  for (const id0 of at.keys()) { if (state.has(id0)) continue; const path = []; let p = id0;
    while (p != null && at.has(p) && !state.has(p)) { state.set(p, 1); path.push(p); p = up.get(p); }
    if (p != null && state.get(p) === 1) for (let k = path.indexOf(p); k < path.length; k++) cyc.add(path[k]);
    path.forEach(x => state.set(x, 2)); }
  // walk(id, f): its owners nearest first, to the first one f takes (returned), or to the top (undefined); as chain() lists them
  const walk = (id, f) => { if (cyc.has(id)) return undefined;
    for (let p = up.get(id); p != null && at.has(p); p = up.get(p)) { if (f(p)) return p; if (cyc.has(p)) return undefined; }
    return undefined; };
  const chain = id => { const out = []; walk(id, p => { out.push(p); }); return out; };
  // firstUp(f): id => walk(id, f), each id's answer kept, so asking every id costs the model once (f the same for every id)
  const firstUp = f => { const memo = new Map();
    return id => { if (cyc.has(id)) return undefined; const path = []; let ans;
      for (let x = id; ; ) { if (memo.has(x)) { ans = memo.get(x); break; } const p = up.get(x); path.push(x);
        if (p == null || !at.has(p) || f(p)) { ans = p != null && at.has(p) ? p : undefined; break; } if (cyc.has(p)) break; x = p; }
      path.forEach(x => memo.set(x, ans)); return ans; }; };
  // hasAnc(x, p): p is a strict ancestor of x in walk(), found in O(1) via lazy cycle-safe Euler tour
  let tin = null, tout = null, hitCyc = null;
  const tour = () => {
    if (tin) return;
    tin = new Map(); tout = new Map(); hitCyc = new Map();
    const kids = new Map(), roots = [];
    for (const id of at.keys()) {
      if (cyc.has(id)) continue;
      const p = up.get(id);
      if (p != null && at.has(p) && !cyc.has(p)) { let a = kids.get(p); if (!a) kids.set(p, a = []); a.push(id); }
      else roots.push(id);
    }
    let t = 0; const stN = [], stI = [];
    for (const r of roots) {
      const p = up.get(r), cycRoot = p != null && at.has(p) && cyc.has(p) ? p : null;
      stN.push(r); stI.push(-1);
      while (stN.length) {
        const k = stN.length - 1, u = stN[k], i = stI[k];
        if (i < 0) { tin.set(u, ++t); if (cycRoot != null) hitCyc.set(u, cycRoot); stI[k] = 0; continue; }
        const ks = kids.get(u);
        if (ks && i < ks.length) { stI[k] = i + 1; stN.push(ks[i]); stI.push(-1); }
        else { tout.set(u, t); stN.pop(); stI.pop(); }
      }
    }
  };
  const hasAnc = (x, p) => {
    if (x == null || p == null || x === p || !at.has(x) || !at.has(p) || cyc.has(x)) return false;
    tour();
    return !cyc.has(p) ? tin.get(p) < tin.get(x) && tout.get(x) <= tout.get(p) : hitCyc.get(x) === p;
  };
  return { at, chain, walk, firstUp, hasAnc, cyc, up, mems };
}

/* A view's picture of its owners: { ids, owner(id), holds(o), boxes, name(id), full(id) }. ids: the nodes it shows; owner(id): an
   element's owner on the picture, its nearest shown owner that may be a box, or null (§4.1, 2); holds(o): the shown elements
   whose owner on the picture o is (null: the top), in the view's order; boxes: the open packages, in
   the registry's format (registry.js boxes), each holding exactly the shown elements whose owner on the picture it is, and
   the boxes nested in it by `parent`; name(id): the drawn name, with the owners between it and its owner on the picture,
   or with none from the view's subject when that is one of its owners, else from the top (§6); full(id): from the top;
   via(id): the ids of the owners name(id) is written through.
   look (notes/stage-4.md §8.2, §6.1), each field optional: boxTypes, the node types that may be a box (OWN_BOXES); qualify
   false, names drawn without their owners; qualifyBy, the node types a name's owners may be, up to the first that is not; members, member types that are boxes too (a state's regions): one is shown when
   its node is and it holds something shown, and is a box when its node has two or more in the model (with one, what it
   holds sits in the node's box); shape(x) and word(x), a box's shape and the word its accessible name starts with ('package', 'Package');
   kind(x), the type boxTypes and qualifyBy test x as, its own by default (the component view's element of no type: a component, audit 31) */
function ownersOn(model, view, look = {}, _idx = null) {
  const { boxTypes = OWN_BOXES, qualify = true, qualifyBy = null, members = [], shape = () => 'package', word = x => (x.type === 'uml.Profile' ? 'Profile' : 'Package'), kind = x => x.type } = look;
  const { at, chain, walk, firstUp, hasAnc, cyc, up, mems } = _idx || ownIndex(model, members), ids = [...new Set(OWN_ARR(OWN_OBJ(view) ? view.nodeIds : null))].filter(id => at.has(id) && !mems.has(id)), seen = new Set(ids);
  // an owner's members read once: how many are of the member types, and each one's place (audit 81: a filter and an indexOf for
  // every member cost a state of n regions n * n)
  const memo = new Map(), memOf = o => { let r = memo.get(o); if (r) return r; const ms = OWN_ARR(at.get(o).members), pos = new Map();
    ms.forEach((x, i) => { if (!pos.has(x)) pos.set(x, i); }); r = { n: ms.filter(x => OWN_OBJ(x) && members.includes(x.type)).length, at: pos }; memo.set(o, r); return r; };
  // visit each ancestor at most once across ids while preserving chain()-order insertion into live
  const live = new Set();
  if (mems.size) {
    const visited = new Set();
    for (const id of ids) {
      if (cyc.has(id)) continue;
      for (let p = up.get(id); p != null && at.has(p) && !visited.has(p); p = up.get(p)) {
        visited.add(p);
        if (mems.has(p) && seen.has(up.get(p))) live.add(p);
        if (cyc.has(p)) break;
      }
    }
  }
  const place = m => { const p = memOf(up.get(m)).at.get(at.get(m)); return p ?? -1; }; // members holding something shown
  const many = m => memOf(up.get(m)).n > 1; // §6.1, 2: two or more in the model
  const kept = [...live].filter(many).sort((a, b) => place(a) - place(b)), all = [...ids, ...kept], shown = new Set(all);
  const boxy = p => shown.has(p) && (mems.has(p) || boxTypes.includes(kind(at.get(p)))), gh = typeof look.ghost === 'function' ? id => look.ghost(id, at.get(id)) : null, boxUp = firstUp(boxy);
  const ow = new Map(all.filter(id => !gh || !gh(id)).map(id => [id, boxUp(id) ?? null])), owner = id => ow.get(id) ?? null;
  // look.ghost(id, x): a card diff() draws back removed (C4's), which opens no box: in the nearest one something live opens, else
  // at the top, so its owner is drawn as the model after draws it (audit 54: a deployment node holding only a removed instance
  // was drawn a box, and the implied line the model after draws from it could not be)
  if (gh) { const opened = new Set(ow.values()), ghostUp = firstUp(p => boxy(p) && opened.has(p)); all.forEach(id => { if (gh(id)) ow.set(id, ghostUp(id) ?? null); }); }
  const over = (id, stop, by) => { const out = []; walk(id, p => { if (p === stop || (by && !by.includes(kind(at.get(p) || {})))) return true; out.push(p); return false; });
    return out; }; // the owners a name is qualified by, nearest first: to its stop, or to the first owner not of a `by` type
  const upTo = (id, stop, by) => [...over(id, stop, by).reverse(), id].map(x => ownName(ownAt(at, x))).join('::');
  const full = id => upTo(id, null), subject = OWN_OBJ(view) ? view.subject : null, stopOf = id => { const o = owner(id); return o != null ? o : subject != null && hasAnc(id, subject) ? subject : null; };
  const name = id => (!qualify ? ownName(ownAt(at, id)) : upTo(id, stopOf(id), qualifyBy));
  // the owners the drawn name is written through, which the view does not draw (audit 48: a shape's reads, so the diff page
  // marks a class whose package was renamed)
  const via = id => (!qualify ? [] : over(id, stopOf(id), qualifyBy));
  const by = new Map(); all.forEach(id => { const o = owner(id); if (!by.has(o)) by.set(o, []); by.get(o).push(id); }); // grouped once: a view of 10,000 elements
  const holds = o => by.get(o) || [], open = new Set([...by.keys()].filter(x => x != null));
  // an open box's title is qualified as a card's name is, so it reads those owners too (audit 49: a box titled "sales::orders"
  // was not marked when sales was renamed)
  // the count in a box's name is the model after's on the diff page: a card diff() drew back removed is not counted, and a box
  // holding only such cards says no count, as the model after's card says none (audit 55, as the overview's since audit 53)
  // a removed box counts what it still holds live, which the model after holds in its owner (audit 56)
  // a member box (a state's region) is gone with the element it is a member of, which diff() alone marks (audit 57)
  const gone0 = goneIn(view, id => at.get(id)), goneMemo = new Map();
  const gone = id => { if (goneMemo.has(id)) return goneMemo.get(id); let res = false;
    for (let p = id, k = 0; p != null && k < 64; p = mems.has(p) ? up.get(p) : null, k++) if ((gh ? gh(p) : false) || gone0(p)) { res = true; break; }
    goneMemo.set(id, res); return res; };
  const liveCache = new Map();
  const liveHeld = id => { if (liveCache.has(id)) return liveCache.get(id);
    const out = [], hs0 = holds(id), st = [], seenLive = new Set();
    for (let i = hs0.length - 1; i >= 0; i--) st.push(hs0[i]);
    while (st.length) { const c = st.pop(); if (seenLive.has(c)) continue; seenLive.add(c);
      if (gone(c)) { const hs = holds(c); for (let i = hs.length - 1; i >= 0; i--) st.push(hs[i]); } else out.push(c); }
    liveCache.set(id, out); return out; }; // the live ones a box holds
  const counted = id => (gone(id) ? holds(id) : liveHeld(id)); // what its name counts: a removed box's, what it held, the model before's
  const boxes = all.filter(id => open.has(id)).map(id => { const p = at.get(id), st = stereoOf(p), held = holds(id), o = owner(id);
    const rd = qualify ? over(id, stopOf(id), qualifyBy) : [], nm = qualify ? [...[...rd].reverse(), id].map(x => ownName(ownAt(at, x))).join('::') : ownName(p), n = counted(id).length;
    return boxHead({ id, label: ownName(p), title: [...(p.type === 'uml.Profile' ? ['«profile»'] : []), ...st.map(t => `«${t}»`), nm].join(' '), nodeIds: held.filter(x => !open.has(x)), ...(o != null ? { parent: o } : {}), shape: shape(p), ...(rd.length ? { reads: rd } : {}),
      aria: `${word(p)} ${nm}${st.length ? ` (${st.join(', ')})` : ''}${n ? `, holding ${n} element${n === 1 ? '' : 's'}` : ''}` }); });
  // under(x, p): p owns x, at any depth, in O(1) via Euler tour (audit 72, audit 91)
  const under = hasAnc;
  return { ids, owner, holds, boxes, name, full, via, open, chain, under, at, gone, counted };
}

// the reading order of a view's elements (§5): each box, then what it holds, depth first; the rest in the view's order
function readingOrder(pic) {
  const out = [], top = pic.holds(null), st = []; // a stack, not recursion: boxes nested to any depth
  for (let i = top.length - 1; i >= 0; i--) st.push(top[i]);
  while (st.length) { const id = st.pop(); out.push(id); if (pic.open.has(id)) { const ch = pic.holds(id); for (let i = ch.length - 1; i >= 0; i--) st.push(ch[i]); } }
  return out;
}

// a line between a package and something it holds, at any depth, or from a box to itself (§7): a, b node ids
const holdsLine = (pic, a, b) => (a === b && pic.open.has(a)) || [[a, b], [b, a]].some(([p, x]) => OWN_BOXES.includes((pic.at.get(p) || {}).type) && pic.under(x, p));

// the Owner field (registry.js owners): every package and profile of the model by its name from the top, for an element a
// package may own; a stereotype's and a metaclass's: every profile (notes/stage-6.md §4.2)
const PROFILE_OWNED = ['uml.Stereotype', 'uml.MetaclassReference'];
const isProfileOwned = x => OWN_OBJ(x) && PROFILE_OWNED.includes(x.type);
function ownerChoices(model, x) {
  const def = isProfileOwned(x);
  if (!OWN_OBJ(x) || !(OWNED.includes(x.type) || x.type === 'uml.Comment' || def) || x.from != null) return null;
  const { at, chain } = ownIndex(model), full = id => [...chain(id).reverse(), id].map(k => ownName(at.get(k))).join('::');
  return [...at.values()].filter(n => (def ? n.type === 'uml.Profile' : OWN_BOXES.includes(n.type))).map(n => ({ id: n.id, label: full(n.id) }));
}

// the owner hook (a drop into a box, the Owner field): a stereotype or a metaclass goes to a profile only, the choices the Owner
// field offers (profile-owns), else refused; anything else, null, the default (audit 44)
function defOwner(model, view, id, parent) {
  const { at } = ownIndex(model), x = at.get(id), p = parent != null ? at.get(parent) : null;
  if (!isProfileOwned(x) || (p && p.type === 'uml.Profile')) return null;
  return { error: `A ${x.type === 'uml.Stereotype' ? 'stereotype' : 'metaclass'} is owned by a profile` };
}
// the rule for every typed view, not only the class, package and profile views that wire defOwner: a stereotype or a metaclass
// drawn in its profile's box (the object, component, use case, state machine view...) and dragged out, or its Owner field set,
// is refused too (src/typed/edit.js asks TYPED.owns before the type's own owner hook and before a moveTo's default drop, audit 46)
TYPED.owns = defOwner;

/* ---- the rules about owners and boxes (§9.3, §10.3). Each problem: { level, rule, path, message, ids } ---- */
const OWNER_RULES = {
  'owner-kinds': 'a classifier, package or instance is owned by a package',
  'line-inside': 'a line between a package and something it holds, or from an open package to itself, is not drawn',
  'own-boxes': 'a view\'s hand-written containers are ignored where the type gives boxes',
};
// the line-inside warning: line e, between box from and to, which it holds (or itself), is not drawn; q(id), an element's quoted name
const lineInside = (view, vi, e, from, to, q) => ({ level: 'warning', rule: 'line-inside', path: `views[${vi}]`, ids: from === to ? [e.id, from] : [e.id, from, to],
  message: `line-inside: ${e.id}, ${from === to ? `from ${q(from)} to itself, a box,` : `between ${q(from)} and ${q(to)}, which one holds,`} is not drawn in view ${jsonText(view.id)}` });
// model: the owner-kinds rule; view (the type's view): line-inside and own-boxes for it, lines as `drawn(model, view)` gives
// them ({ e, from, to }, the ends as nodes, before a line between a package and what it holds is left out)
const lineRemoved = (view, e) => isGone(e) || (OWN_OBJ(e) && typeof e.id === 'string' && OWN_OBJ(view) && OWN_OBJ(view.diffMarks) && OWN_OBJ(view.diffMarks.marks) && Object.hasOwn(view.diffMarks.marks, e.id) && view.diffMarks.marks[e.id] === 'removed');
const ownRead = (o, id) => (OWN_OBJ(o) && typeof id === 'string' && Object.hasOwn(o, id) ? o[id] : null);
const ovGone = (view, id) => {
  if (!OWN_OBJ(view)) return false;
  const ov = ownRead(view.nodeOverrides, id);
  if (ov && isGone(ov)) return true;
  return OWN_OBJ(view.diffMarks) && ownRead(view.diffMarks.marks, id) === 'removed';
};
function umlPassMemo(build) {
  const memo = new WeakMap();
  return (model, view, slot = 0) => {
    if (!OWN_OBJ(model)) return build(model);
    const ns = OWN_ARR(model.nodes), es = OWN_ARR(model.edges), vs = OWN_ARR(model.views), vk = OWN_OBJ(view) ? view : null;
    const same = e => e && e.ns === ns && e.es === es && e.vs === vs && e.nLen === ns.length && e.eLen === es.length && e.vLen === vs.length;
    let entry = memo.get(model);
    if (!same(entry) || (entry.slots.get(slot) && entry.slots.get(slot).has(vk))) {
      entry = { ns, es, vs, nLen: ns.length, eLen: es.length, vLen: vs.length, ctx: build(model), slots: new Map() };
      memo.set(model, entry);
    }
    let seen = entry.slots.get(slot);
    if (!seen) { seen = new Set(); entry.slots.set(slot, seen); }
    seen.add(vk);
    return entry.ctx;
  };
}
const ownProbCtx = umlPassMemo(model => {
  const all = new Map(), put = (x0, kind0) => { for (const s = [[x0, kind0]]; s.length;) { const [x, kind] = s.pop(); // a stack: thousands deep (audit 35)
    if (OWN_OBJ(x) && typeof x.id === 'string' && !all.has(x.id)) { all.set(x.id, { x, kind }); const ms = OWN_ARR(x.members); for (let j = ms.length - 1; j >= 0; j--) if (j in ms) s.push([ms[j], 'member']); } } };
  const rawNodes = OWN_ARR(OWN_OBJ(model) ? model.nodes : null);
  rawNodes.forEach(n => put(n, 'node'));
  const q = id => JSON.stringify(ownName((all.get(id) || { x: { id } }).x));
  const typed = [], untypedById = new Map();
  rawNodes.forEach((n, i) => {
    if (!OWN_OBJ(n) || isGone(n) || n.parent == null || !all.has(n.parent)) return;
    // the owner's kind as the view draws it, "a class", "an interface" (audit 31: "a undefined", "a Interface")
    const p = all.get(n.parent).x;
    if (isGone(p) || OWN_BOXES.includes(p.type)) return;
    if (OWNED.includes(n.type)) typed.push([i, n, p]);
    else if (!n.type) { let arr = untypedById.get(n.id); if (!arr) untypedById.set(n.id, arr = []); arr.push([i, n, p]); }
  });
  const viewIdx = new Map(); OWN_ARR(OWN_OBJ(model) ? model.views : null).forEach((v, i) => { if (OWN_OBJ(v) && !viewIdx.has(v)) viewIdx.set(v, i); });
  return { all, q, typed, untypedById, viewIdx, ownIdx: ownIndex(model) };
});
function ownerProblems(model, view, lines) {
  const out = [], say = (rule, path, ids, msg) => out.push({ level: 'warning', rule, path, ids, message: `${rule}: ${msg}` });
  const ctx = ownProbCtx(model, view, 0);
  // and a node with no type the view shows, which it draws as a class or an instance (audit 29)
  let items = ctx.typed;
  if (ctx.untypedById.size && OWN_OBJ(view)) {
    const extra = [], seenIdx = new Set();
    for (const id of OWN_ARR(view.nodeIds)) {
      if (ovGone(view, id)) continue;
      const list = ctx.untypedById.get(id);
      if (list) for (const it of list) if (!seenIdx.has(it[0])) { seenIdx.add(it[0]); extra.push(it); }
    }
    if (extra.length) items = [...ctx.typed, ...extra].sort((a, b) => a[0] - b[0]);
  }
  if (items.length) {
    const d = diagramOf(view);
    for (const [i, n, p] of items) say('owner-kinds', `nodes[${i}].parent`, [n.id, p.id], `${ctx.q(n.id)} is owned by ${ctx.q(p.id)}, ${aKind(d, p)}, not a package`);
  }
  if (!view) return out;
  const vi = ctx.viewIdx.has(view) ? ctx.viewIdx.get(view) : -1, pic = ownersOn(model, view, {}, ctx.ownIdx);
  lines.forEach(({ e, from, to }) => { if (!lineRemoved(view, e) && holdsLine(pic, from, to)) out.push(lineInside(view, vi, e, from, to, ctx.q)); });
  if (OWN_ARR(view.containers).length) say('own-boxes', `views[${vi}].containers`, [view.id], `view ${jsonText(view.id)} draws its packages as boxes; its own containers are ignored`);
  return out;
}

/* ---- the package's shape (§5): SHAPE.package, closed as a node, open as a box's frame ---- */
// a name the author broke (a Mermaid <br>): a line each, nlh apart closed, tl apart in an open box's tab, which grows for them (audit 23)
const PK = { pad: 12, gap: 10, name: 13, st: 11, sth: 14, nl: 18, nlh: 16, tl: 13, tab: 8, minW: 96, maxW: 320 }, pkTabW = n => Math.min(48, Math.round(n.w * .4));
const pkTexts = n => [...OWN_ARR(n.stereotypes).map(t => [`«${t}»`, PK.st]), ...brLines(n.label).map(l => [l, PK.name])];
SHAPE.package = {
  // closed: a folder, its body the node's box and its empty tab above it (UML 2.5.1, 12.2.4), the stereotypes and the name
  // centred in the body; as wide as its widest text, within 96 and 320 px (a longer one is cut)
  size: n => ({ w: Math.ceil(Math.min(PK.maxW, Math.max(PK.minW, widest(pkTexts(n), ([t, px]) => textW(t, px) + 2 * PK.pad)))), h: 2 * PK.gap + OWN_ARR(n.stereotypes).length * PK.sth + PK.nl + (brLines(n.label).length - 1) * PK.nlh }),
  out: SHAPE.classifier.out, face: n => [n.y, n.y + n.h], inset: () => 0, ports: SHAPE.classifier.ports,
  draw(n, c, f) {
    const { x, y, w, h } = n, tw = pkTabW(n), tabX = n.tabX ?? x, cx = r2(x + w / 2), st = OWN_ARR(n.stereotypes); let ty = y + PK.gap;
    const tx = st.map(t => { const s = `<text x="${cx}" y="${r2(ty + 11)}" text-anchor="middle" class="c-st" fill="var(--um-muted)" style="font:400 ${PK.st}px var(--um-sans, sans-serif)">${esc(fit(`«${t}»`, PK.st, w - 2 * PK.pad))}</text>`; ty += PK.sth; return s; });
    brLines(n.label).forEach((l, i) => tx.push(`<text x="${cx}" y="${r2(ty + 14 + i * PK.nlh)}" text-anchor="middle" class="c-name" fill="var(--um-text)" style="font:600 ${PK.name}px var(--um-sans, sans-serif)" data-o="${esc(n.id)}">${esc(fit(l, PK.name, w - 2 * PK.pad))}</text>`));
    return `<g class="node package" data-id="${esc(n.id)}" data-shape="package" tabindex="-1" role="img" aria-label="${esc(n.aria || 'Package ' + (n.label ?? ''))}">`
      + `<path d="M${tabX} ${y}V${y - PK.tab}H${r2(tabX + tw)}V${y}" class="n-det" fill="${f}" stroke="${c}"/><rect x="${x}" y="${y}" width="${w}" height="${h}" class="n-mask"/>`
      + `<rect x="${x}" y="${y}" width="${w}" height="${h}" class="n-body" fill="${f}" stroke="${c}"/><g class="c-head" data-band="${r2(y)} ${r2(y + h)}">${tx.join('')}</g></g>`;
  },
  // open: the box's border, and a tab in its header room at the top left, closed by a line under it and one on its right,
  // holding the stereotypes and the name (the box's title, cut to its width). The border has class family-box, which the
  // canvas outlines on selection and under a drag; the title keeps class family-title, which the audit and the canvas read
  frame(f) {
    const ls = brLines(f.title ?? f.label ?? f.id), hd = Math.min(f.w - 16, widest(ls, l => textW(l, 11)) + 16), tr = r2(f.x + 8 + hd), more = (ls.length - 1) * PK.tl;
    return `<rect class="family-box" x="${f.x}" y="${f.y}" width="${f.w}" height="${f.h}" stroke="var(--um-muted)"/><path d="M${f.x} ${r2(f.y + 24 + more)}H${tr}V${f.y}" class="pk-tab" fill="none" stroke="var(--um-muted)" stroke-width="1.2"/>`
      + ls.map((l, i) => `<text class="family-title" x="${r2(f.x + 12)}" y="${r2(f.y + 16 + i * PK.tl)}" fill="var(--um-text)" style="font:600 11px var(--um-sans, sans-serif)" data-t="ft" data-o="${esc(f.id)}">${esc(fit(l, 11, hd - 4))}</text>`).join('');
  },
  titleLh: PK.tl,
};

/* A closed package's tab sits above its box, where the router's ports do not know it is: laid out, the tab moves to where no
   line ends on the top keep 6 px off its edges (an arrowhead's half width and a pixel), over the fewest ends and nearest the
   left corner (n.tabX, when it moves), and a line ending under it ends on the tab's top. g: a laid-out view; a memo hands back
   the same one, changed once */
const TABBED = new WeakSet();
function placeTabs(g) {
  if (TABBED.has(g)) return g; TABBED.add(g);
  const byNode = new Map(), pushEnd = (id, e, k) => { let a = byNode.get(id); if (!a) byNode.set(id, a = []); a.push([e, k]); };
  for (const e of g.edges) { if (!e.pts || !e.pts.length) continue; pushEnd(e.from, e, 0); pushEnd(e.to, e, e.pts.length - 1); }
  const count = (arr, v, eq) => { let lo = 0, hi = arr.length;
    while (lo < hi) { const mid = (lo + hi) >>> 1; if (eq ? arr[mid] >= v : arr[mid] > v) hi = mid; else lo = mid + 1; }
    return lo; };
  for (const n of g.nodes) {
    if (n.shape !== 'package') continue;
    const allEnds = byNode.get(n.id); if (!allEnds) continue;
    const ends = allEnds.filter(([e, k]) => e.pts[k][1] === n.y), tw = pkTabW(n);
    if (!ends.length) continue;
    const xs = ends.map(([e, k]) => e.pts[k][0]), sxs = [...xs].sort((a, b) => a - b);
    const minX = n.x, maxX = n.x + n.w - tw, cands = new Set();
    if (minX <= maxX) cands.add(minX);
    for (const p of xs) for (const t of [p + 7, p - 7 - tw]) if (t >= minX && t <= maxX) cands.add(t);
    let tx, bestNear = Infinity, bestOver = Infinity;
    for (const t of cands) {
      const ov = count(sxs, t + tw, false) - count(sxs, t, true);
      const nr = count(sxs, t + tw + 6, true) - count(sxs, t - 6, false) - ov;
      if (nr < bestNear || (nr === bestNear && (ov < bestOver || (ov === bestOver && t < tx)))) { tx = t; bestNear = nr; bestOver = ov; }
    }
    if (tx !== undefined && tx !== n.x) n.tabX = tx;
    for (const [e, k] of ends) { const p = e.pts[k][0]; if (p >= tx && p <= tx + tw) e.pts[k] = [p, n.y - PK.tab]; }
  }
  return g;
}

export { viewLines, modelLines, boxHead, OWN_BOXES, OWNED, OWNER_RULES, PROFILE_OWNED, lineRemoved, ovGone, umlPassMemo, ownIndex, ownersOn, readingOrder, holdsLine, lineInside, ownerChoices, defOwner, ownerProblems, placeTabs };
