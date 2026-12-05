import { ownNodes, registerDiagramType } from '../core/registry.js';
import { esc, fit, linesW, textW, trimDash, widest } from '../core/text.js';
import { SHAPE, boxOut, portsOn, r2 } from '../draw/shapes.js';
import { rowsFor, untangle } from '../layout/layered.js';
import { brLines, goneIn } from '../typed/draw.js';
import { layoutTyped } from '../typed/layout.js';
import { CLASSIFIERS, commentConnect, commentLinkProblems, LINE_WORDS, legendOf, lineIn, lineLabel, lineLook, lineRename, memberClash, memberEdit, multBounds, printMember } from './class.js'; // a subject's other members, as the class type's; SHAPE.note, a comment's look
import './usecase.js'; // SHAPE.ellipse, a collaboration use's; SHAPE.subject, a class subject's frame
import { SN_SAY, STRUCT_RULES, sideProblem, snKindName, snKindWord, portFit, portSides, portsHeld, structProblems } from './structure.js';
import { defOwner, lineRemoved, ovGone, ownerChoices, PROFILE_OWNED, umlPassMemo, viewLines } from './owners.js';
import { usedIds, jsonText, labelOr, elName, oneNamed, propTextProblems, isGone } from '../core/model.js';

/* ---------- the composite structure diagram, uml.composite-structure (work package 5.6, notes/stage-5.md §6, §10.2) ----------
   The view's subject (a class, a component or a collaboration, listed in nodeIds) is a box holding its parts (its uml.Property
   members, drawn as nodes under their own ids) and its collaboration uses (shown nodes whose parent it is); its ports sit on the
   box's border. A part shows the ports of the class or component its valueType names by label, and every port a connector
   reaches through it (ends.<end>.part), each under the geometry id `<part>-><port>` (§6), its side under
   present.<part>.ports.<port>.side. A connector from the subject's port to something inside is an inner line (§5). An open
   collaboration is a dashed ellipse (a round box, §9.3) round its roles; role bindings run from a part to a collaboration use,
   the role's name as the line's label (labelGaps, §10.2 as built). Ranked by the type itself (layout.rank false: the host passes the pins alone), then
   laid out by layoutTyped with repair and reroute off (§14); the ports with no line, the port nodes and their names are put
   on a copy (portsDrawn, src/uml/structure.js). Ships in lib/umlimator-all.js only. */

const CS_OBJ = x => x !== null && typeof x === 'object' && !Array.isArray(x), CS_ARR = x => (Array.isArray(x) ? x : []);
const CS_OWN = (o, k) => { try { return CS_OBJ(o) && Object.hasOwn(o, k) ? o[k] : undefined; } catch { return undefined; } };
const CS_HAS = x => x != null && x !== '';
const CS_PROPS = x => (CS_OBJ(x && x.props) ? x.props : {});
// a part or role with no name is named as drawn, ': Engine [1]', by every port, line and binding that names it (audit 16)
const csName = x => (x.type === 'uml.Property' && !CS_HAS(x.label) ? csPartSaid(x) : elName(x)); // '' too, as csPartText (audit 17)
const csPlural = (k, w) => `${k} ${k === 1 ? w : w + 's'}`;
const csStereo = x => CS_ARR(CS_PROPS(x).stereotypes).filter(CS_HAS).map(String);
const CS_SUBJECTS = ['uml.Class', 'uml.Component', 'uml.Collaboration'], CS_TYPED = ['uml.Class', 'uml.Component']; // a subject; what owns ports and types parts
const CS_LINES = ['uml.Connector', 'uml.RoleBinding', 'uml.CommentLink'];
const CS_WORD = { L: 'left', R: 'right', T: 'top', B: 'bottom' }, CS_SIDE = { left: 'L', right: 'R', top: 'T', bottom: 'B' }, CS_OPP = { L: 'R', R: 'L', T: 'B', B: 'T' }, CS_TURN = { L: 'T', T: 'L', R: 'B', B: 'R' };
// a port on a part, by its geometry id (§6): no element id holds '->' (model.md rule 5)
const csPortId = (part, port) => `${part}->${port}`;
const csSplit = id => { const s = String(id), k = s.lastIndexOf('->'); return k < 0 ? null : [s.slice(0, k), s.slice(k + 2)]; };
const csPartPort = (P, id) => {
  if (P.at.has(id) || P.mem.has(id) || (P.edgeIds && P.edgeIds.has(id))) return null;
  const s = csSplit(id);
  return s && P.partOf.has(s[0]) && CS_ARR(P.partPorts.get(s[0])).some(q => q.id === s[1]) ? s : null;
};

/* ---- a part's text, `name : Type [multiplicity]`, both ways; a member row ---- */
const csPartText = m => { const p = CS_PROPS(m); return `${m.label ?? ''}${CS_HAS(p.valueType) ? ' : ' + p.valueType : ''}${CS_HAS(p.multiplicity) ? ` [${p.multiplicity}]` : ''}`.trim(); };
// as drawn and said: a part (or a collaboration use) with no name and no type by its id, as csName (audit 15)
const csPartSaid = m => csPartText(m) || String(m.id);
const csPortText = m => `${m.label ?? ''}${CS_HAS(CS_PROPS(m).valueType) ? ' : ' + CS_PROPS(m).valueType : ''}`;
// a port as drawn and said, `port api : Api`: one with no name (or "") by its id, as csName; csPortText stays F2's edit text (audit 36)
const csPortSaid = m => `port ${csPortText({ ...m, label: csName(m) })}`;
// `name : Type` split at its first lone ':' (a type may be ns::T): [all, name, type], null when a second lone ':' follows
function csNameType(h) {
  const lone = (x, i = 0) => { for (; i < x.length; i++) if (x[i] === ':') { if (x[i + 1] === ':') i++; else return i; } return -1; };
  const c = lone(h); if (c < 0) return [h, h.trimEnd(), undefined];
  return lone(h, c + 1) >= 0 ? null : [h, h.slice(0, c).trimEnd(), h.slice(c + 1).trimStart()];
}
function csParse(t) {
  // the name runs to the first lone ':' (a type may be ns::T), the multiplicity is a closing [...] that is one (T[], list[str] are types)
  // cut by index and trimmed, not by a lazy match before \s*, which took time in the square of a run of spaces (audit 50, as tmParse)
  const s = String(t ?? '').trim(), o = s.endsWith(']') ? s.lastIndexOf('[') : -1, b = o >= 0 && !s.slice(o + 1, -1).includes(']') ? [s, s.slice(o + 1, -1)] : null;
  const k = b && multBounds(b[1]) ? b[1].trim() : undefined, h = k ? s.slice(0, o).trimEnd() : s, m = csNameType(h);
  // no name before a type, ': Engine [1]', is an anonymous part (or role, or collaboration use), as drawn (audit 17)
  return m && (m[1] || m[2]) ? { label: m[1] || undefined, valueType: m[2] || undefined, multiplicity: k } : { error: 'A part is name : Type [multiplicity]' };
}
// a member row on owner (§12.1): `port name : Type` on a class or component is a port, any other row a part (on a collaboration,
// a role); was: the member the row edits, whose kind it keeps. A member as the model writes it, or { error }
function csRow(owner, text, was) {
  const t = String(text ?? '').trim(), port = was ? was.type === 'uml.Port' : /^port\s+[^\s:]/i.test(t) && CS_TYPED.includes(owner && owner.type);
  const r = csParse(port ? t.replace(/^port\s+/i, '') : t);
  if (r.error || (port && (r.multiplicity || r.label == null))) return { error: port ? 'A port is port name : Type' : r.error };
  return { type: port ? 'uml.Port' : 'uml.Property', ...(r.label != null ? { label: r.label } : {}), props: { ...(r.valueType ? { valueType: r.valueType } : {}), ...(r.multiplicity ? { multiplicity: r.multiplicity } : {}) } };
}
// the sets that give x what r reads as: its name, its type and its multiplicity, one set each that changed (undefined clears one)
const csSets = (x, r, keepType) => [['label', x.label, r.label], ['props.valueType', CS_PROPS(x).valueType, keepType ? CS_PROPS(x).valueType : r.props.valueType],
  ['props.multiplicity', CS_PROPS(x).multiplicity, x.type === 'uml.Port' ? CS_PROPS(x).multiplicity : r.props.multiplicity]]
  .filter(([, a, b]) => (CS_HAS(a) ? a : undefined) !== (CS_HAS(b) ? b : undefined)).map(([path, , value]) => ({ op: 'set', id: x.id, path, value })); // '' is none, as drawn
// a new member's or use's id: owner.<its name>, else .<its type> when it has none
const csIdOf = (o, r) => `${o ? o + '.' : ''}${String(r.label ?? r.valueType ?? (r.props || {}).valueType ?? 'part').toLowerCase()}`;
// an id not yet in the model: base, else base-2, base-3, …
function csFresh(model, base) {
  const used = new Set(); usedIds(model, used);
  const b = trimDash(String(base).replace(/[^\w.-]+/g, '-')) || 'element'; let id = b, k = 1; while (used.has(id)) id = `${b}-${++k}`;
  return id;
}

/* ---- the shapes (§9.1): a part (and a role), a collaboration use, an open collaboration's frame ---- */
const CS = { pad: 10, px: 12, minW: 96, maxW: 320, h: 48 };
// its «stereotypes» over its name, 14 px a line, the box 14 px taller for each past the first (audit 15); a name the author broke
// (a Mermaid <br>) a line each, 14 px apart, each line past the first one more (audit 23)
const csPartSt = n => CS_ARR(n.stereotypes).filter(CS_HAS).map(t => `«${t}»`);
SHAPE.part = {
  size: n => { const st = csPartSt(n), nm = brLines(n.label); return { w: Math.ceil(Math.min(CS.maxW, Math.max(CS.minW, widest(nm, l => textW(l, CS.px) + 2 * CS.pad), widest(st, t => textW(t, 11) + 2 * CS.pad)))), h: CS.h + 14 * Math.max(0, st.length + nm.length - 2) }; },
  out: boxOut(0), face: n => [n.y, n.y + n.h], inset: () => 0,
  draw(n, c, f) { const { x, y, w, h } = n, st = csPartSt(n), nm = brLines(n.label), y0 = y + h / 2 + 4 - 7 * (st.length + nm.length - 1);
    return `<g class="node part" data-id="${esc(n.id)}" data-shape="part" tabindex="-1" role="img" aria-label="${esc(n.aria || 'Part ' + (n.label ?? ''))}">`
      + `<rect x="${x}" y="${y}" width="${w}" height="${h}" class="n-mask"/><rect x="${x}" y="${y}" width="${w}" height="${h}" class="n-body" fill="${f}" stroke="${c}"${n.shared ? ' stroke-dasharray="6 4"' : ''}/>`
      + st.map((t, k) => `<text x="${r2(x + w / 2)}" y="${r2(y0 + 14 * k)}" text-anchor="middle" class="c-st" fill="var(--um-muted)" style="font:400 11px var(--um-sans, sans-serif)">${esc(fit(t, 11, w - 2 * CS.pad))}</text>`).join('')
      + nm.map((l, k) => `<text x="${r2(x + w / 2)}" y="${r2(y0 + 14 * (st.length + k))}" text-anchor="middle" class="c-name" fill="var(--um-text)" style="font:500 ${CS.px}px var(--um-sans, sans-serif)" data-o="${esc(n.id)}">${esc(fit(l, CS.px, w - 2 * CS.pad))}</text>`).join('') + '</g>'; },
};
SHAPE.part.ports = (n, side, k = 1) => portsOn(SHAPE.part, n, side, k);
// a collaboration use: the use case's ellipse (src/uml/usecase.js), dashed
SHAPE['collab-use'] = { ...SHAPE.ellipse, draw: (n, c, f) => SHAPE.ellipse.draw(n, c, f).replace('class="node usecase"', 'class="node collab-use"').replace('class="n-body"', 'class="n-body" stroke-dasharray="6 4"') };
// an open collaboration: a dashed ellipse in its frame, which TYPED.frame grew by √2 round the rectangle of its contents (round,
// §9.3); its name in that rectangle's header room, over a dashed line across the ellipse; a name the author broke a line each,
// 16 px apart, in the room its head grew (csGeo, audit 23)
SHAPE.collaboration = {
  frame(f) { const ls = brLines(f.title ?? f.label ?? f.id), cx = f.x + f.w / 2, cy = f.y + f.h / 2, w0 = f.w / Math.SQRT2, top = cy - f.h / Math.SQRT2 / 2, y = top + 24 + (ls.length - 1) * 16, hw = f.w / 2 * Math.sqrt(Math.max(0, 1 - ((y - cy) / (f.h / 2)) ** 2));
    return `<ellipse class="family-box" cx="${r2(cx)}" cy="${r2(cy)}" rx="${r2(f.w / 2)}" ry="${r2(f.h / 2)}" stroke="var(--um-muted)" stroke-dasharray="6 4"/>`
      + ls.map((l, i) => `<text class="family-title" x="${r2(cx)}" y="${r2(top + 17 + i * 16)}" text-anchor="middle" fill="var(--um-text)" style="font:600 12px var(--um-sans, sans-serif)" data-t="ft" data-o="${esc(f.id)}">${esc(fit(l, 12, w0 - 24))}</text>`).join('')
      + `<path d="M${r2(cx - hw)} ${r2(y)}H${r2(cx + hw)}" class="cs-rule" stroke="var(--um-muted)" stroke-dasharray="4 3"/>`; },
};

/* ---- the view read: its subject, parts, ports, collaboration uses, open collaborations, the rest, and its lines ---- */
const csCtx = umlPassMemo(model => {
  const safeM = CS_OBJ(model) ? model : {}, nodes = CS_ARR(safeM.nodes), edges = CS_ARR(safeM.edges), views = CS_ARR(safeM.views);
  const at = new Map(), mem = new Map(), nodeIdx = new Map(), edgeTaken = new Set(), viewIdx = new Map();
  nodes.forEach((n, i) => { if (CS_OBJ(n) && typeof n.id === 'string' && !at.has(n.id)) { at.set(n.id, n); nodeIdx.set(n, i); } });
  at.forEach(n => CS_ARR(n.members).forEach((m, j) => { if (CS_OBJ(m) && typeof m.id === 'string' && !at.has(m.id) && !mem.has(m.id)) mem.set(m.id, { m, owner: n, j }); }));
  const kids = (x, t) => CS_ARR(x.members).filter(m => CS_OBJ(m) && m.type === t && mem.has(m.id) && mem.get(m.id).m === m);
  const classByName = new Map(), liveClassByName = new Map(), collabByName = new Map(), liveCollabByName = new Map();
  at.forEach(n => {
    if (CS_TYPED.includes(n.type)) {
      const k = elName(n);
      let a = classByName.get(k); if (!a) classByName.set(k, a = []); a.push(n);
      if (!isGone(n)) { let b = liveClassByName.get(k); if (!b) liveClassByName.set(k, b = []); b.push(n); }
    }
    if (n.type === 'uml.Collaboration') {
      const k = elName(n);
      if (CS_HAS(k)) {
        const prev = collabByName.get(k);
        if (!prev || (isGone(prev) && !isGone(n))) collabByName.set(k, n);
        if (!isGone(n) && !liveCollabByName.has(k)) liveCollabByName.set(k, n);
      }
    }
  });
  const E = new Map(), modelEdges = [], modelEdgeById = new Map(), modelEdgePath = new Map(), modelEdgeOrd = new Map(), edgesByKey = new Map();
  const addKey = (k, rec) => { if (k == null) return; let a = edgesByKey.get(k); if (!a) edgesByKey.set(k, a = []); a.push(rec); };
  edges.forEach((e, i) => {
    if (!CS_OBJ(e)) return;
    edgeTaken.add(e.id);
    const path = `edges[${i}]`, rec = { e, path, ord: i };
    modelEdges.push(rec);
    if (!modelEdgePath.has(e)) { modelEdgePath.set(e, path); modelEdgeOrd.set(e, i); }
    if (typeof e.id === 'string') {
      if (!E.has(e.id)) E.set(e.id, e);
      if (!modelEdgeById.has(e.id)) modelEdgeById.set(e.id, rec);
    }
    addKey(e.from, rec); addKey(e.to, rec);
    const ends = CS_OBJ(CS_PROPS(e).ends) ? CS_PROPS(e).ends : null;
    if (ends) {
      for (const k of ['from', 'to']) {
        const p = CS_OBJ(ends[k]) ? ends[k].part : null;
        if (p != null) { addKey(p, rec); const po = (mem.get(p) || {}).owner; if (po) addKey(po.id, rec); }
      }
    }
    if (e.type === 'uml.Connector' || e.type === 'uml.RoleBinding') {
      const fo = (mem.get(e.from) || {}).owner, to = (mem.get(e.to) || {}).owner;
      if (fo) addKey(fo.id, rec);
      if (to && to !== fo) addKey(to.id, rec);
    }
  });
  views.forEach((v, i) => { if (CS_OBJ(v) && !viewIdx.has(v)) viewIdx.set(v, i); });
  return { at, mem, nodeIdx, kids, classByName, liveClassByName, collabByName, liveCollabByName, edgeTaken, viewIdx, E, modelEdges, modelEdgeById, modelEdgePath, modelEdgeOrd, edgesByKey };
});
function csPic(model, view, _ctx = null) {
  const ctx = _ctx || csCtx(model, view, 1), { at, mem, nodeIdx, kids, classByName, liveClassByName, collabByName, liveCollabByName, E } = ctx;
  const ids = [...new Set(CS_ARR(view && view.nodeIds))].filter(id => at.has(id)), shown = new Set(ids), sid = view && view.subject;
  const S = shown.has(sid) && CS_SUBJECTS.includes(at.get(sid).type) ? at.get(sid) : null;
  const parts = S ? kids(S, 'uml.Property') : [], sPorts = S && CS_TYPED.includes(S.type) ? kids(S, 'uml.Port') : [], sPortSet = new Set(sPorts.map(q => q.id));
  const uses = S ? ids.filter(id => id !== sid && at.get(id).type === 'uml.CollaborationUse' && at.get(id).parent === sid) : [], useSet = new Set(uses);
  const collabs = ids.filter(id => id !== sid && at.get(id).type === 'uml.Collaboration').map(id => ({ x: at.get(id), roles: kids(at.get(id), 'uml.Property') })).filter(c => c.roles.length);
  const collabById = new Map(collabs.map(c => [c.x.id, c])), collabSet = new Set(collabs.map(c => c.x));
  const boxed = new Set([...(S && (parts.length || uses.length) ? [sid] : []), ...collabs.map(c => c.x.id)]);
  const rest = ids.filter(id => !boxed.has(id) && !useSet.has(id));
  const partOf = new Map([...parts.map(m => [m.id, S]), ...collabs.flatMap(c => c.roles.map(m => [m.id, c.x]))]); // a part or role: its structure
  const typeOf = p => { const vt = CS_PROPS(p).valueType; if (!CS_HAS(vt)) return null; const po = (mem.get(p.id) || {}).owner; return oneNamed((isGone(p) || (po && isGone(po)) ? classByName : liveClassByName).get(vt) || []); };
  const liveTypeOf = p => { const vt = CS_PROPS(p).valueType; return CS_HAS(vt) ? oneNamed(liveClassByName.get(vt) || []) : null; };
  const el = id => at.get(id) || (mem.get(id) || {}).m || null;
  // a line's end as drawn: { node, port?, id (the model's) }; null where nothing drawn is it
  const end = (e, k) => { const x = e[k], p = (CS_PROPS(e).ends || {})[k], part = CS_OBJ(p) ? p.part : null;
    if (part != null) return partOf.has(part) && (mem.get(x) || {}).m && mem.get(x).m.type === 'uml.Port' ? { node: part, port: csPortId(part, x), id: x, part } : null;
    if (S && sPortSet.has(x)) return { node: sid, port: x, id: x };
    return shown.has(x) || partOf.has(x) ? { node: x, id: x } : null; };
  const within = (b, n) => b === sid ? n !== sid && (partOf.get(n) === S || useSet.has(n)) : collabById.has(b) && partOf.get(n) === collabById.get(b).x;
  const edgeIds = new Set(E.keys());
  for (const e of CS_ARR(view && view.edges)) if (CS_OBJ(e) && typeof e.id === 'string') edgeIds.add(e.id);
  let list;
  if (Array.isArray(view && view.edges)) {
    list = [...new Set(view.edges.map(x => (typeof x === 'string' ? E.get(x) : x)))];
  } else {
    const active = new Set([...ids, ...partOf.keys(), ...sPortSet]), picked = [], seenOrd = new Set();
    for (const k of active) {
      const arr = ctx.edgesByKey.get(k);
      if (arr) for (const rec of arr) if (!seenOrd.has(rec.ord) && CS_LINES.includes(rec.e.type) && E.get(rec.e.id) === rec.e) { seenOrd.add(rec.ord); picked.push(rec); }
    }
    if (picked.length > 1) picked.sort((a, b) => a.ord - b.ord);
    list = picked.map(r => r.e);
  }
  // connectors from a box, or from a port of a part or of the subject, to itself: not drawn (the router's loop on a node ignores
  // its ports, and a box has none), warned (audit 10)
  const loops = new Map();
  const lines = list.filter(CS_OBJ).map(e => { const f = end(e, 'from'), t = end(e, 'to'); if (!f || !t) return null;
    if (f.node === t.node && (boxed.has(f.node) || f.port || t.port)) { loops.set(e.id, f.node); return null; }
    // a line from a box to what it holds is drawn only from the box's port, inward (§5)
    const inner = boxed.has(f.node) && within(f.node, t.node) ? 'from' : boxed.has(t.node) && within(t.node, f.node) ? 'to' : null;
    if (inner && !(inner === 'from' ? f : t).port) return null;
    return { e, f, t, inner }; }).filter(Boolean);
  // the ports drawn on each part: its type's, then those its connectors reach through it (§6), then on the diff page those it
  // drew before and lost, retyped, which diff() marks removed in view.diffMarks.marks by <part>-><port> (audit 50: not drawn)
  const dm = CS_OBJ(view && view.diffMarks) && CS_OBJ(view.diffMarks.marks) ? view.diffMarks.marks : null;
  const lostPorts = dm ? Object.keys(dm).filter(k => dm[k] === 'removed').map(csSplit).filter(s => s && partOf.has(s[0]) && (mem.get(s[1]) || {}).m && mem.get(s[1]).m.type === 'uml.Port') : [];
  const linePorts = new Map(), lostByPart = new Map(), typePorts = new Map(), bindingsByTo = new Map();
  lines.forEach(l => {
    for (const x of [l.f, l.t]) if (x.part != null) { let a = linePorts.get(x.part); if (!a) linePorts.set(x.part, a = []); a.push(x.id); }
    if (l.e.type === 'uml.RoleBinding') { let b = bindingsByTo.get(l.e.to); if (!b) bindingsByTo.set(l.e.to, b = []); b.push(l); }
  });
  lostPorts.forEach(([q, id]) => { let a = lostByPart.get(q); if (!a) lostByPart.set(q, a = []); a.push(id); });
  const partPorts = new Map([...partOf.keys()].map(p => { const T = typeOf(el(p));
    let cached = T ? typePorts.get(T) : null; if (T && !cached) typePorts.set(T, cached = kids(T, 'uml.Port'));
    const own = cached ? cached.slice() : [], seen = new Set(own.map(m => m.id));
    (linePorts.get(p) || []).forEach(id => { if (!seen.has(id)) { seen.add(id); own.push(mem.get(id).m); } });
    (lostByPart.get(p) || []).forEach(id => { if (!seen.has(id)) { seen.add(id); own.push(mem.get(id).m); } });
    return [p, own]; }));
  // what a name counts on the diff page, as the model after counts it: not a member or a card diff() drew back removed, a card
  // taken out of the view too (goneIn), nor a port a part lost (audit 56)
  const gone = goneIn(view, el), lost = new Set(lostPorts.map(([q, id]) => csPortId(q, id)));
  const lineGone = e => isGone(e) || CS_OWN(dm, e.id) === 'removed';
  const livePorts = p => partPorts.get(p).filter(m => !isGone(m) && !lost.has(csPortId(p, m.id)));
  return { at, mem, edgeIds, nodeIdx, el, ids, S, sid, parts, sPorts, uses, collabs, collabById, collabSet, classByName, liveClassByName, collabByName, liveCollabByName, bindingsByTo, boxed, rest, partOf, typeOf, liveTypeOf, lines, loops, partPorts, kids, gone, lineGone, livePorts };
}

/* ---- names (§10.2, A1), reading order and the legend ---- */
const csWord = snKindName; // 'uml.CollaborationUse': "Collaboration use"; no type: "Element" (audit 27)
const csUseText = u => `${u.label ?? ''}${CS_HAS(CS_PROPS(u).collaboration) ? ' : ' + CS_PROPS(u).collaboration : ''}`.trim() || String(u.id);
const csEndGone = (P, id) => { const s = csPartPort(P, id); return s ? P.gone(s[0]) || P.gone(s[1]) : P.gone(id); };
const csLiveBindings = (P, u) => (P.bindingsByTo.get(u) || []).filter(l => P.gone(u) || (!P.lineGone(l.e) && !csEndGone(P, l.e.from) && !csEndGone(P, l.e.to)));
// role bindings to a collaboration use: "publisher to checkout"
const csBindings = (P, u) => csLiveBindings(P, u).map(l => `${CS_HAS(l.e.label) ? l.e.label : 'a role'} to ${csName(P.el(l.e.from))}`);
function csNodeName(P, id) {
  const x = P.el(id); if (!x) return String(id); // an id with '->' (invalid: validate says so) names nothing
  const st = csStereo(x), why = st.length ? ` (${st.join(', ')})` : '';
  if (x.type === 'uml.Comment') return 'Comment: ' + csName(x);
  // the live ones: on the diff page not one diff() drew back removed (audit 55), nor a use taken out of the view (audit 56); one
  // itself removed counts all it had, the model before's
  const all = P.gone(id), live = y => all || !P.gone(y.id), sPorts = P.sPorts.filter(live).length;
  if (P.boxed.has(id)) { const held = id === P.sid ? [...P.parts.filter(live).map(() => x.type === 'uml.Collaboration' ? 'role' : 'part'), ...P.uses.filter(u => all || !P.gone(u)).map(() => 'collaboration use')] : P.collabById.get(id).roles.filter(live).map(() => 'role');
    return SN_SAY.component(csName(x), { stereotypes: st, ports: id === P.sid ? sPorts : 0, holds: held }).replace(/^Component/, csWord(x.type)); }
  if (P.partOf.has(id)) { const o = P.partOf.get(id), role = o.type === 'uml.Collaboration' && o !== P.S || P.S && P.S.type === 'uml.Collaboration', k = (isGone(x) ? P.partPorts.get(id) : P.livePorts(id)).length;
    return `${role ? 'Role' : 'Part'} ${csPartSaid(x)}${why}${!role && CS_PROPS(x).aggregation === 'shared' ? ', shared' : ''}, in ${csName(o)}${k ? ', ' + csPlural(k, 'port') : ''}`; }
  if (x.type === 'uml.CollaborationUse') { const b = csBindings(P, id); return `Collaboration use ${csUseText(x)}${why}${b.length ? ', binding ' + b.join(', ') : ''}`; }
  return `${csWord(x.type)} ${csName(x)}${why}${id === P.sid && sPorts ? ', ' + csPlural(sPorts, 'port') : ''}`;
}
const csEndName = (P, x) => (x.part != null ? `${csName(P.mem.get(x.id).m)} of ${csName(P.el(x.part))}` : x.port != null ? `${csName(P.mem.get(x.id).m)} of ${csName(P.S)}` : csName(P.el(x.id)));
const CS_LINE_WORD = { __proto__: null, 'uml.Connector': 'Connector', 'uml.RoleBinding': 'Role binding', 'uml.CommentLink': 'Comment link' };
// a kind outside the view's own (a dependency, a usage the view lists) named as the class view and the PDF name it, "Line" only for one
// the class view has no word for (audit 23)
const csLineWord = t => CS_LINE_WORD[t] || (Object.hasOwn(LINE_WORDS, t) ? LINE_WORDS[t][0] : 'Line');
// a line's drawn text: its «stereotypes», then its label (a comment link has none); a kind outside the view's own as the class
// view writes it, its keyword first («use», «import», «abstraction», {required}), as its legend entry promises (audit 34)
const csLineText = e => (e.type === 'uml.CommentLink' ? '' : CS_LOOK[e.type] ? [...csStereo(e).map(t => `«${t}»`), e.label].filter(CS_HAS).join(' ') : lineLabel(e));
const csLineName = (P, { e, f, t }) => e.type === 'uml.RoleBinding' ? `Role binding from ${csEndName(P, f)} to ${csEndName(P, t)}${csLineText(e) ? ', as ' + csLineText(e) : ''}`
  : `${csLineWord(e.type)} from ${csEndName(P, f)} to ${csEndName(P, t)}${csLineText(e) ? ': ' + csLineText(e) : ''}`;
// the subject and its ports, each part and its ports, the collaboration uses, each open collaboration and its roles, the rest; then the lines
function csOrder(P) {
  const out = [], part = m => { out.push(m.id); P.partPorts.get(m.id).forEach(q => out.push(csPortId(m.id, q.id))); };
  if (P.S && P.boxed.has(P.sid)) { out.push(P.sid, ...P.sPorts.map(q => q.id)); P.parts.forEach(part); out.push(...P.uses); }
  P.collabs.forEach(c => { out.push(c.x.id); c.roles.forEach(part); });
  P.rest.forEach(id => { out.push(id); if (id === P.sid) out.push(...P.sPorts.map(q => q.id)); });
  return [...out, ...P.lines.map(l => l.e.id)];
}
const CS_LOOK = { __proto__: null, 'uml.Connector': { from: 'none', to: 'none' }, 'uml.RoleBinding': { from: 'none', to: 'none', dashed: true }, 'uml.CommentLink': { from: 'none', to: 'none', dashed: true } };
const CS_SAYS = { 'uml.Connector': 'a link between parts and ports at run time', 'uml.RoleBinding': 'the part plays the named role of the collaboration', 'uml.CommentLink': 'what a comment is about' };
const csLegend = lines => Object.keys(CS_SAYS).filter(t => lines.some(l => l.e.type === t)).map(t => `<span class="lgi" title="${esc(CS_LINE_WORD[t] + ' — ' + CS_SAYS[t])}"><svg class="lgs" viewBox="0 0 28 16" aria-hidden="true">`
  + `<path d="M2 8H26" stroke="var(--um-muted)" stroke-width="1.4"${CS_LOOK[t].dashed ? ' stroke-dasharray="3 2"' : ''}/></svg><b>${esc(CS_LINE_WORD[t])}</b><span>${esc(CS_SAYS[t])}</span></span>`);

/* ---- the view laid out (§10.2) ---- */
/* each id's [col, row]: the longest path over the links, cycles broken depth first, columns ordered by untangle and rows by
   rowsFor (src/layout/layered.js); an id no link reaches goes in rows under the rest. ponytail: the communication type's
   cmRank and cmPlace in short, which it does not export */
function csRank(ids, links) {
  const outs = new Map(ids.map(id => [id, []])), st = new Map(), back = new Set(), at = Object.create(null);
  links.forEach((l, k) => outs.get(l[0]).push(k));
  const dfs = u => { const fr = [[u, 0]]; st.set(u, 1); // a stack of frames, not recursion: a chain of any length
    while (fr.length) { const f = fr[fr.length - 1], ks = outs.get(f[0]); if (f[1] === ks.length) { fr.pop(); st.set(f[0], 2); continue; }
      const k = ks[f[1]++], v = links[k][1]; if (st.get(v) === 1) back.add(k); else if (!st.has(v)) { st.set(v, 1); fr.push([v, 0]); } } };
  ids.forEach(id => { if (!st.has(id)) dfs(id); });
  const fwd = links.filter((l, k) => !back.has(k)), rank = Object.create(null), indeg = new Map(ids.map(id => [id, 0])), adj = new Map(ids.map(id => [id, []]));
  ids.forEach(id => { rank[id] = 0; });
  fwd.forEach(([a, b]) => { adj.get(a).push(b); indeg.set(b, indeg.get(b) + 1); });
  const q = ids.filter(id => indeg.get(id) === 0);
  for (let i = 0; i < q.length; i++) { const a = q[i], ra = rank[a] + 1;
    adj.get(a).forEach(b => { if (rank[b] < ra) rank[b] = ra; const d = indeg.get(b) - 1; indeg.set(b, d); if (d === 0) q.push(b); }); }
  const lined = new Set(links.flatMap(l => l)), cols = []; ids.filter(id => lined.has(id)).forEach(id => (cols[rank[id]] ||= []).push(id));
  const mains = cols.filter(Boolean); untangle(mains, fwd); const row = rowsFor(mains, fwd);
  let under = 0;
  mains.forEach((c, k) => c.forEach(id => { at[id] = [k, row[id]]; if (row[id] + 1 > under) under = row[id] + 1; }));
  const loose = ids.filter(id => !lined.has(id)), per = Math.max(2, mains.length);
  loose.forEach((id, k) => { at[id] = [k % per, under + Math.floor(k / per)]; });
  return at;
}
function csGeo({ model, view, pos: pins, memo, head }) {
  const P = csPic(model, view), down = view.direction === 'down', present = CS_OBJ(view.present) ? view.present : {};
  // the ranking: the subject's parts and uses, then each open collaboration's roles, then the rest, block after block to the right
  const pos = Object.create(null), sBox = P.boxed.has(P.sid), blocks = [], lineNode = l => [l.f.node, l.t.node];
  const links = ids => { const idSet = new Set(ids); return P.lines.filter(l => l.e.type !== 'uml.CommentLink').map(lineNode).filter(([a, b]) => a !== b && idSet.has(a) && idSet.has(b)); };
  if (sBox) { const ids = [...P.parts.map(m => m.id), ...P.uses]; blocks.push([ids, links(ids)]); }
  P.collabs.forEach(c => { const ids = c.roles.map(m => m.id); blocks.push([ids, links(ids)]); });
  if (P.rest.length) blocks.push([P.rest, []]);
  // a pin (a column and row of the whole picture) wins, kept to its block's first column at least, and the next block starts past
  // the furthest column this one holds, pins counted: no box reaches over another's. Each id on a cell taken goes down a row, pins first
  const pinOf = id => (CS_OBJ(pins) && Object.hasOwn(pins, id) && Array.isArray(pins[id]) && pins[id].length === 2 && pins[id].every(Number.isFinite) ? pins[id] : null);
  blocks.reduce((off, [ids, ls]) => { const at = csRank(ids, ls), takenByCol = new Map();
    const isTaken = (c, r) => { const col = takenByCol.get(c); if (!col) return false;
      if (Number.isInteger(r) ? col.ints.has(r) : col.ints.has(Math.floor(r)) || col.ints.has(Math.ceil(r))) return true;
      for (let i = 0; i < col.fracs.length; i++) if (Math.abs(col.fracs[i] - r) < 1) return true;
      return false; };
    const markTaken = (c, r) => { let col = takenByCol.get(c); if (!col) takenByCol.set(c, col = { ints: new Set(), fracs: [] }); if (Number.isInteger(r)) col.ints.add(r); else col.fracs.push(r); };
    let maxCol = -Infinity;
    [...ids.filter(pinOf), ...ids.filter(id => !pinOf(id))].forEach(id => { const p = pinOf(id); let [c, r] = p ? [Math.max(off, p[0]), p[1]] : [at[id][0] + off, at[id][1]];
      while (isTaken(c, r)) r++; pos[id] = [c, r]; markTaken(c, r); if (c > maxCol) maxCol = c; });
    return maxCol + 1; }, 0);
  // the ports' sides (§4.2): the subject's first, each box at the mean of what it holds; then the parts', a line to the subject's
  // port counting toward a place past the subject's border on that port's side
  const mean = ids => (ids.length ? [0, 1].map(k => ids.reduce((a, id) => a + pos[id][k], 0) / ids.length) : [0, 0]);
  if (sBox) pos[P.sid] = mean(blocks[0][0]);
  const farByPort = new Map(), addFar = (a, b) => { if (!a.port) return; let arr = farByPort.get(a.port); if (!arr) farByPort.set(a.port, arr = []); arr.push(b); };
  P.lines.forEach(l => { addFar(l.f, l.t); addFar(l.t, l.f); });
  const farOf = gid => farByPort.get(gid) || [];
  const sides = portSides(P.sPorts.map(q => ({ id: q.id, owner: P.sid, pin: CS_OWN(CS_OWN(present, q.id), 'side'), far: farOf(q.id).map(b => b.node) })), pos, down);
  const inS = sBox ? blocks[0][0] : [];
  let minC = Infinity, maxC = -Infinity, minR = Infinity, maxR = -Infinity;
  for (let i = 0; i < inS.length; i++) { const [c, r] = pos[inS[i]]; if (c < minC) minC = c; if (c > maxC) maxC = c; if (r < minR) minR = r; if (r > maxR) maxR = r; }
  const [mc, mr] = pos[P.sid] || [0, 0];
  const past = s => ({ L: [minC - 1, mr], R: [maxC + 1, mr], T: [mc, minR - 1], B: [mc, maxR + 1] })[down ? CS_TURN[s] : s];
  const pos2 = Object.assign(Object.create(null), pos), partPorts = [...P.partPorts].flatMap(([p, qs]) => qs.map(q => ({ id: csPortId(p, q.id), owner: p, q,
    pin: CS_OWN(CS_OWN(CS_OWN(CS_OWN(present, p), 'ports'), q.id), 'side'),
    far: farOf(csPortId(p, q.id)).map(b => { if (b.port == null || b.part != null || !sides[b.port]) return b.node; pos2['#' + b.port] = past(sides[b.port]); return '#' + b.port; }) })));
  Object.assign(sides, portSides(partPorts, pos2, down));
  // the nodes, each as big as its ports need (portFit)
  const count = Object.create(null); P.lines.forEach(({ f, t }) => [f, t].forEach(x => { if (x.port) count[x.port] = (count[x.port] || 0) + 1; }));
  const fit = portFit([...partPorts, ...(sBox ? [] : P.sPorts.map(q => ({ id: q.id, owner: P.sid })))].map(p => ({ ...p, lines: count[p.id] })), sides);
  // a subject a type dresses as a frame (head, below): its ports on the top with no line go right of the header as drawn (clear:
  // px from its left they keep past) and it grows for them, a box by bareHead (layered.js headPorts), a card holding no part by
  // its width; audit 78: one moved to the top by Alt + Up sat on the tag
  const bareTop = typeof head === 'string' ? P.sPorts.filter(q => sides[q.id] === 'T' && !count[q.id]).map(q => q.id) : [], bareTopSet = new Set(bareTop);
  const clear = bareTop.length ? 8 + linesW(head, brLines(csName(P.S)).length > 1 ? 12 : 11) + 16 + 8 : 0;
  const nodes = Object.keys(pos).filter(id => !P.boxed.has(id)).map(id => { const x = P.el(id), st = csStereo(x), part = P.partOf.has(id);
    const shape = part ? { shape: 'part', label: csPartSaid(x), stereotypes: st, shared: CS_PROPS(x).aggregation === 'shared' } : x.type === 'uml.Comment' ? { shape: 'note' }
      : x.type === 'uml.CollaborationUse' ? { shape: 'collab-use', label: csUseText(x), stereotypes: st } : x.type === 'uml.Collaboration' ? { shape: 'collab-use', stereotypes: st }
        : x.type === 'uml.Component' ? { shape: 'component', stereotypes: st } : x.type === 'uml.Package' ? { shape: 'package', stereotypes: st }
          // another kind: a classifier with its kind's keyword (a class has none), as it is named and as the class view draws it (audit 34)
          : { shape: 'classifier', stereotypes: [...(x.type !== 'uml.Class' && typeof x.type === 'string' && x.type.startsWith('uml.') ? [snKindWord(x.type)] : []), ...st], compartments: [] };
    const d = { id, label: csName(x), type: x.type, kind: 'file', ...shape, aria: csNodeName(P, id), col: pos[id][0], row: pos[id][1] }, s = SHAPE[d.shape].size(d), m = (Object.hasOwn(fit, id) && fit[id]) || { w: 0, h: 0 };
    return { ...d, w: Math.max(s.w, m.w, id === P.sid && bareTop.length ? Math.ceil(clear + 20 * bareTop.length) : 0), h: Math.max(s.h, m.h) }; });
  // each line: its ports, the side each leaves by (in the layout's own axes: a view laid out down is laid out turned), inner
  // ends leaving the other way (§5), and the port's place among its owner's ports (portRank)
  const sPortRank = new Map(P.sPorts.map((q, i) => [q.id, i])), partPortRanks = new Map();
  const rankOf = x => {
    if (x.part == null) { const rk = sPortRank.get(x.id); return rk === undefined ? -1 : rk; }
    let rm = partPortRanks.get(x.part);
    if (!rm) { rm = new Map((P.partPorts.get(x.part) || []).map((q, i) => [q.id, i])); partPortRanks.set(x.part, rm); }
    const rk = rm.get(x.id); return rk === undefined ? -1 : rk;
  };
  const sideOf = (x, inner) => { const s = sides[x.port], r = down ? CS_TURN[s] : s; return CS_WORD[inner ? CS_OPP[r] : r]; };
  const edges = P.lines.map(l => { const { e, f, t, inner } = l, rk = [f, t].map(x => (x.port ? rankOf(x) : null));
    return { id: e.id, _id: e.id, type: e.type, from: f.node, to: t.node, aria: csLineName(P, l),
      ...(f.port ? { fromPort: f.port, fromSide: sideOf(f, inner === 'from') } : {}), ...(t.port ? { toPort: t.port, toSide: sideOf(t, inner === 'to') } : {}), ...(inner ? { inner } : {}),
      ...(f.port || t.port ? { portRank: f.port && t.port ? rk : rk[f.port ? 0 : 1] } : {}),
      // a role binding's role is its line's label, which the router gives room and the port names keep clear of (portsDrawn); an
      // end label, placed when drawn (src/typed/draw.js), would not see them
      // a kind with no look here (a dependency, a usage the view lists) as the class view draws it, a plain arrow else: never a
      // connector's undirected line (audit 22)
      end: CS_LOOK[e.type] || lineLook(e), ...(csLineText(e) ? { label: csLineText(e), cut: 280 } : {}), ...(CS_OBJ(e.style) || typeof e.style === 'string' ? { style: e.style } : {}) }; });
  const portsWithLines = P.lines.some(l => l.f.node === P.sid && l.f.port || l.t.node === P.sid && l.t.port);
  // a named line inward from the subject's port has its label between the border and the parts: the box's pad makes it room (audit 5)
  const inLbl = Math.max(0, ...P.lines.filter(l => l.inner && csLineText(l.e)).map(l => Math.min(280, textW(csLineText(l.e), 10)) + 12));
  const shape = { 'uml.Component': 'component', 'uml.Collaboration': 'collaboration' };
  // a title the author broke: its header room a line taller for each past the first, as its frame draws them (audit 23)
  // head: the subject's header as a type that dresses the box as its frame draws it (SysML's `par [ConstraintBlock] name [title]`,
  // src/sysml/sysml.js), cut to the box: the box's title, which the lines keep clear of, and its ports on the top sit right of
  // (the box grows for them, layered.js headPorts); its fit, the text it grows to hold, UML's title as before (audit 76: laid out
  // down, a frame parameter on the top border sat under the longer header, and its line ran through it)
  const csTitle = x => [...csStereo(x).map(t => `«${t}»`), csName(x)].join(' '), dressed = typeof head === 'string' && sBox;
  const containers = [...(sBox ? [P.S] : []), ...P.collabs.map(c => c.x)].map(x => ({ id: x.id, label: csName(x), title: x === P.S && dressed ? head : csTitle(x), ...(x === P.S && dressed ? { fit: csTitle(x), enclose: true } : {}),
    ...(brLines(csName(x)).length > 1 ? { head: (brLines(csName(x)).length - 1) * 16 } : {}),
    nodeIds: x === P.S ? blocks[0][0] : P.collabById.get(x.id).roles.map(m => m.id), shape: shape[x.type] || 'subject', aria: csNodeName(P, x.id),
    ...(x === P.S && portsWithLines ? { pad: 48 + (inLbl && inLbl + 24) } : {}), ...(x.type === 'uml.Collaboration' ? { round: true } : {}),
    ...(x === P.S && dressed && bareTop.length ? { bareHead: bareTop.length } : {}) }));
  // labelGaps (§8, decision 9): the role names on role bindings, which span the subject's columns, else find no spot
  const run = ns => layoutTyped({ nodes: ns, edges, ...(containers.length ? { containers } : {}), direction: down ? 'down' : 'right', gap: 64, rgap: 56, labelGaps: true, repair: false, reroute: false }, memo);
  const g = run(nodes);
  const ports = [...P.sPorts.map(q => ({ q, id: q.id, owner: P.sid, ...(bareTopSet.has(q.id) ? { clear } : {}) })), ...partPorts].map(p => ({ id: p.id, owner: p.owner, side: sides[p.id], ...(p.clear ? { clear: p.clear } : {}), label: csName(p.q), valueType: CS_PROPS(p.q).valueType, stereotypes: csStereo(p.q),
    aria: SN_SAY.port(csName(p.q), csName(P.el(p.owner)), { valueType: CS_PROPS(p.q).valueType, stereotypes: csStereo(p.q) }) }));
  // a copy: what layoutTyped returned is never edited (§2.4); a part that could not hold a port with no line grows and is laid out
  // once more while one is still held (portRoom, audit 52; portsHeld, audit 53, as the component view)
  const { d: out } = portsHeld(nodes, g, run, ports);
  const byId = out.byId;
  // the slots (src/typed/edit.js): one at each node and box, so the palette's add hears what is selected (state.js's)
  const slots = [...out.nodes, ...CS_ARR(out.families)].map(n => ({ after: n.id, parent: null, x: n.x + n.w / 2, y: n.y + n.h / 2 }));
  const famIds = new Set(CS_ARR(out.families).map(f => f.id)), edgeIds = new Set(out.edges.map(e => e.id));
  // the legend: this view's kinds, then each kind drawn as the class view draws it (a dependency, a usage), keyed as its legend keys it (audit 23)
  return { ...out, slots, legend: [...csLegend(P.lines), ...legendOf(out.edges.filter(e => !CS_LOOK[e.type]))], order: csOrder(P).filter(id => Object.hasOwn(byId, id) || famIds.has(id) || edgeIds.has(id)) };
}

/* ---- validators (§10.2). Each problem: { level, rule, path, message, ids }; the shared port-owner and manifest-ends too ---- */
const CS_RULES = {
  'subject-shown': 'the view\'s subject is a class, a component or a collaboration listed in nodeIds (a view with none: a warning)',
  'part-type': 'a part\'s valueType names exactly one class or component of the model by label',
  'part-multiplicity': 'a part\'s multiplicity is one: 1, *, 0..1, 1..*, its lower bound not above its upper',
  'connector-part': 'an end\'s part is a part of the subject or a role of a collaboration shown, and the end is a port of that part\'s type',
  'connector-scope': 'a connector\'s ends lie in one structure: the subject\'s ports and parts; or one collaboration\'s roles',
  'connector-drawn': 'a connector between two ports of the subject, or of one part, is not drawn: no line runs from a box or a part to itself',
  'binding-ends': 'a role binding runs from a part of the subject to a collaboration use of it (a view with no subject: a warning)',
  'binding-role': 'a role binding\'s label names a role of the collaboration its use names',
  'collaboration-named': 'a collaboration use\'s collaboration names a collaboration of the model',
  'comment-link': 'a comment link the view draws has a comment at one end',
  'present-values': 'a port\'s present side, present.<port>.side or present.<part>.ports.<port>.side, is left, right, top or bottom: any other value is ignored',
  ...STRUCT_RULES,
};
const csCollab = (P, u) => (CS_HAS(CS_PROPS(u).collaboration) ? P.collabByName.get(CS_PROPS(u).collaboration) || null : null);
function csProblems(model, view) {
  if (!view) return structProblems(model);
  const ctx = csCtx(model, view, 0), out = [], P = csPic(model, view || {}, ctx), vi = CS_OBJ(view) && ctx.viewIdx.has(view) ? ctx.viewIdx.get(view) : -1, S = P.S, say = (level, rule, path, ids, msg) => out.push({ level, rule, path, ids: ids.filter(x => x != null), message: `${rule}: ${msg}` });
  const liveS = S && !isGone(S) && !ovGone(view, P.sid) ? S : null, shownS = S && !(!isGone(S) && ovGone(view, P.sid));
  const q = id => JSON.stringify(P.el(id) ? csName(P.el(id)) : String(id));
  // a view with no subject at all (its subject deleted, or hidden from it, takes it: apply()) draws its other cards: a warning
  if (!shownS && view.subject == null) say('warning', 'subject-shown', `views[${vi}]`, [view.id], `view ${jsonText(view.id)} has no subject (deleted, or hidden from it): it draws its other cards, and no structure until one is set`);
  else if (!shownS) say('error', 'subject-shown', `views[${vi}].subject`, [view.id, view.subject], `view ${jsonText(view.id)}'s subject ${jsonText(view.subject ?? null)} is not a class, a component or a collaboration it lists in nodeIds`);
  const nodeAt = id => P.nodeIdx.get(P.at.get(id)) ?? -1, memPath = id => { const r = P.mem.get(id); return `nodes[${P.nodeIdx.get(r.owner)}].members[${r.j}]`; };
  if (liveS && liveS.type !== 'uml.Collaboration') P.parts.forEach(m => { if (!isGone(m) && !P.liveTypeOf(m)) say('warning', 'part-type', memPath(m.id) + '.props.valueType', [m.id, liveS.id],
    // a part given no type (the panel's row "engine") said in words, not "typed null" (audit 24)
    `part ${q(m.id)} of ${q(liveS.id)} ${!CS_HAS(CS_PROPS(m).valueType) ? 'has no type' : `is typed ${jsonText(CS_PROPS(m).valueType)}, which names ${P.liveClassByName.has(CS_PROPS(m).valueType) ? 'more than one' : 'no'} class or component`}, so it shows only the ports its connectors reach through it`); });
  if (liveS) P.parts.forEach(m => { if (isGone(m)) return; const t = CS_PROPS(m).multiplicity, b = CS_HAS(t) ? multBounds(t) : { lower: 0, upper: 0 };
    if (!b || b.lower > b.upper) say('warning', 'part-multiplicity', memPath(m.id) + '.props.multiplicity', [m.id], `part ${q(m.id)}'s multiplicity [${t}] ${b ? 'has its lower bound above its upper' : 'is not one (1, *, 0..1, 1..*)'}`); });
  // and a collaboration's role's, drawn `r : Type [n]` as a part is (audit 43)
  P.collabs.forEach(c => { if (isGone(c.x) || ovGone(view, c.x.id)) return; c.roles.forEach(m => { if (isGone(m)) return; const t = CS_PROPS(m).multiplicity, b = CS_HAS(t) ? multBounds(String(t)) : { lower: 0, upper: 0 };
    if (!b || b.lower > b.upper) say('warning', 'part-multiplicity', memPath(m.id) + '.props.multiplicity', [m.id], `role ${q(m.id)}'s multiplicity [${t}] ${b ? 'has its lower bound above its upper' : 'is not one (1, *, 0..1, 1..*)'}`); }); });
  // what the view draws as text that is not text, said at its own path as a label is (audit 43): a drawn port's type (the
  // subject's, or a part's type's), a role's type, a collaboration use's collaboration
  const seenTextMems = new Set();
  if (liveS) P.sPorts.forEach(m => { if (!isGone(m)) seenTextMems.add(m); });
  P.partPorts.forEach((qs, part) => { const po = P.partOf.get(part), pe = P.el(part); if (!po || !pe || isGone(po) || isGone(pe) || ovGone(view, po.id)) return; P.livePorts(part).forEach(m => seenTextMems.add(m)); });
  P.collabs.forEach(c => { if (isGone(c.x) || ovGone(view, c.x.id)) return; c.roles.forEach(m => { if (!isGone(m)) seenTextMems.add(m); }); });
  seenTextMems.forEach(m => out.push(...propTextProblems(m, memPath(m.id), ['valueType'])));
  P.ids.forEach(id => { if (ovGone(view, id)) return; const u = P.at.get(id); if (u.type === 'uml.CollaborationUse' && !isGone(u)) out.push(...propTextProblems(u, `nodes[${nodeAt(id)}]`, ['collaboration'])); });
  // where an end lies: the subject's structure ('S'), a collaboration's (its id), or nowhere (null). A collaboration use is in
  // none: UML 2.5.1 §11.2, an end is a part or a port, and a use is neither (audit 21); a role binding's ends are checked apart
  const owner = id => (P.mem.get(id) || {}).owner, inS = id => liveS && (id === liveS.id || owner(id) === liveS);
  const structOf = (x, part) => { if (part != null) return liveS && owner(part) === liveS && !isGone(P.mem.get(part)?.m) ? 'S' : P.partOf.has(part) && !isGone(P.partOf.get(part)) && !isGone(P.el(part)) && !ovGone(view, P.partOf.get(part).id) ? P.partOf.get(part).id : null; // a role: its collaboration's (audit 11)
    if (inS(x) && (x === liveS.id || !isGone(P.mem.get(x)?.m))) return 'S';
    const o = owner(x); return o && !isGone(o) && o.type === 'uml.Collaboration' && (P.mem.get(x).m.type === 'uml.Property') && !isGone(P.mem.get(x).m) ? o.id : null; };
  // the model's lines, then the view's own (view.edges objects, drawn as the model's are) at their own paths; one a model line's
  // id (or an earlier own line's) takes is that one (audit 23, as clOwnLines and stProblems)
  const drawn = new Set(P.lines.map(l => l.e)), shownIds = new Set(P.ids.filter(id => !ovGone(view, id)));
  const viewEdgeSet = Array.isArray(view.edges) ? new Set(view.edges) : null;
  let partTypes = null; const getPartTypes = () => (partTypes ||= new Set((liveS ? P.parts.filter(m => !isGone(m)) : []).map(p => P.liveTypeOf(p)).filter(Boolean)));
  const viewOwnSeen = new Set(), viewOwnLines = [], viewOwnMap = new Map(), baseLen = ctx.modelEdges.length;
  CS_ARR(view.edges).forEach((e, j) => {
    if (CS_OBJ(e) && typeof e.id === 'string' && !ctx.edgeTaken.has(e.id) && !viewOwnSeen.has(e.id)) {
      viewOwnSeen.add(e.id);
      const rec = { e, path: `views[${vi}].edges[${j}]`, ord: baseLen + j };
      viewOwnLines.push(rec);
      if (!viewOwnMap.has(e)) viewOwnMap.set(e, rec);
    }
  });
  let candidateLines;
  if (viewEdgeSet) {
    const picked = [], seenOrd = new Set();
    for (const raw of view.edges) {
      if (typeof raw === 'string') { const rec = ctx.modelEdgeById.get(raw); if (rec && !seenOrd.has(rec.ord)) { seenOrd.add(rec.ord); picked.push(rec); } }
      else if (CS_OBJ(raw)) {
        const rec = typeof raw.id === 'string' ? ctx.modelEdgeById.get(raw.id) : null;
        if (rec && rec.e === raw && !seenOrd.has(rec.ord)) { seenOrd.add(rec.ord); picked.push(rec); }
        else { const ov = viewOwnMap.get(raw); if (ov && !seenOrd.has(ov.ord)) { seenOrd.add(ov.ord); picked.push(ov); } }
      }
    }
    if (picked.length > 1) picked.sort((a, b) => a.ord - b.ord);
    candidateLines = picked;
  } else {
    const keys = new Set([...shownIds, ...P.partOf.keys()]);
    if (liveS) { keys.add(liveS.id); P.sPorts.forEach(p => keys.add(p.id)); }
    for (const t of getPartTypes()) keys.add(t.id);
    P.collabs.forEach(c => { if (!isGone(c.x) && !ovGone(view, c.x.id)) c.roles.forEach(r => keys.add(r.id)); });
    for (const l of P.lines) { keys.add(l.e.from); keys.add(l.e.to); }
    const picked = [], seenOrd = new Set();
    for (const k of keys) {
      const arr = ctx.edgesByKey.get(k);
      if (arr) for (const rec of arr) if (!seenOrd.has(rec.ord)) { seenOrd.add(rec.ord); picked.push(rec); }
    }
    if (viewOwnLines.length) picked.push(...viewOwnLines);
    if (picked.length > 1) picked.sort((a, b) => a.ord - b.ord);
    candidateLines = picked;
  }
  const collabRoleLabels = new Map(), csLiveCollab = u => (CS_HAS(CS_PROPS(u).collaboration) ? P.liveCollabByName.get(CS_PROPS(u).collaboration) || null : null);
  // a comment link with no comment at either end, of the lines this view draws (connect refuses one), a warning (audit 64)
  const drawnCL = [], seenCL = new Set();
  for (const l of P.lines) {
    if (seenCL.has(l.e) || lineRemoved(view, l.e)) continue;
    seenCL.add(l.e);
    const mp = ctx.modelEdgePath.get(l.e);
    if (mp !== undefined) drawnCL.push([l.e, mp, ctx.modelEdgeOrd.get(l.e)]);
    else { const ov = viewOwnMap.get(l.e); if (ov) drawnCL.push([l.e, ov.path, ov.ord]); }
  }
  if (drawnCL.length > 1) drawnCL.sort((a, b) => a[2] - b[2]);
  if (drawnCL.length) out.push(...commentLinkProblems(drawnCL, id => { const x = P.el(id); return x && !isGone(x) ? x.type : undefined; }, q));
  candidateLines.forEach(({ e, path }) => { if (!CS_OBJ(e) || lineRemoved(view, e)) return; const ends = CS_OBJ(CS_PROPS(e).ends) ? CS_PROPS(e).ends : {};
    if (e.type === 'uml.Connector') {
      const parts = ['from', 'to'].map(k => (CS_OBJ(ends[k]) ? ends[k].part : null)), touches = ['from', 'to'].some((k, j) => structOf(e[k], parts[j]) || (P.collabSet.has(owner(e[k])) && !isGone(owner(e[k])) && !ovGone(view, owner(e[k]).id)) || (parts[j] != null && liveS && owner(parts[j]) === liveS && !isGone(P.mem.get(parts[j])?.m)));
      // a connector the view lists between ports of types, no part named: in no structure of the view, not drawn (audit 6)
      // a view with no edges list draws every connector: there, one whose port's owner types a part of the subject (audit 11),
      // unless an end names another classifier's part: that classifier's own structure (a delegation in it), its view draws it (audit 12)
      // one the view draws all the same, between boxes or collaboration uses (neither a port nor a part): in no structure, said
      // where it is drawn, and so refused by connect (audit 64)
      if (!touches && drawn.has(e)) return say(shownS || view.subject != null ? 'error' : 'warning', 'connector-scope', path, [e.id, e.from, e.to], `${e.id} joins ${q(e.from)} and ${q(e.to)}, which lie in no structure of this view: its ends are the subject's ports and parts, or one collaboration's roles`);
      if (!touches) { const ks = ['from', 'to'].filter((k, j) => parts[j] == null && !isGone((P.mem.get(e[k]) || {}).m) && ((P.mem.get(e[k]) || {}).m || {}).type === 'uml.Port');
        const k = viewEdgeSet && (viewEdgeSet.has(e.id) || viewEdgeSet.has(e)) ? ks[0] : !viewEdgeSet && !parts.some(p => p != null && owner(p) && owner(p) !== liveS) && ks.find(k => getPartTypes().has(owner(e[k])));
        if (k) say('warning', 'connector-part', `${path}.props.ends.${k}.part`, [e.id, e[k]],
          `${e.id}'s ${k} end goes to port ${q(e[k])} of ${q(owner(e[k]).id)} without naming the part it goes through (props.ends.${k}.part), so it is not drawn`);
        return; }
      ['from', 'to'].forEach((k, j) => { const p = parts[j]; if (p == null) return;
        const po = P.partOf.get(p), pe = P.el(p);
        if (!po || !pe || isGone(po) || isGone(pe) || ovGone(view, po.id)) return say('error', 'connector-part', `${path}.props.ends.${k}.part`, [e.id, p], `${e.id}'s ${k} end goes through ${q(p)}, not a part of the subject`);
        const m = P.mem.get(p).m, T = P.liveTypeOf(m), qm = P.mem.get(e[k]), qLive = qm && !isGone(qm.owner) && !isGone(qm.m);
        if (T) { if (!(qLive && qm.owner === T && qm.m.type === 'uml.Port')) say('error', 'connector-part', `${path}.${k}`, [e.id, e[k], p], `${e.id}'s ${k} end ${q(e[k])} is not a port of ${q(T.id)}, the type of ${q(p)}`); }
        else if (!(qLive && qm.m.type === 'uml.Port')) {
          const vt = CS_PROPS(m).valueType;
          say('error', 'connector-part', `${path}.${k}`, [e.id, e[k], p], CS_HAS(vt) ? `${e.id}'s ${k} end ${q(e[k])} is not a port of ${jsonText(String(vt))}, the type of ${q(p)}` : `${e.id}'s ${k} end ${q(e[k])} is not a port of ${q(p)}, which has no type`);
        } });
      const a = structOf(e.from, parts[0]), b = structOf(e.to, parts[1]), bare = ['from', 'to'].find((k, j) => liveS && e[k] === liveS.id && parts[j] == null);
      // UML 2.5.1 §11.2: a connector's end is a part or a port, never the structured classifier itself
      if (bare) say('error', 'connector-scope', `${path}.${bare}`, [e.id, liveS.id], `${e.id}'s ${bare} end is ${q(liveS.id)} itself: a connector joins the subject's ports and parts`);
      else if (!a || a !== b) say('error', 'connector-scope', path, [e.id, e.from, e.to], `${e.id} joins ${q(e.from)} and ${q(e.to)}, ${a && b ? 'which lie in two structures' : a || b
        ? `and ${q(a ? e.to : e.from)} lies in no structure of this view` : 'which lie in no structure of this view'}: its ends are the subject's ports and parts, or one collaboration's roles`); // one end out of scope: that end named (audit 22)
      else if (P.loops.has(e.id)) say('warning', 'connector-drawn', path, [e.id, P.loops.get(e.id)], `${e.id} runs from ${q(P.loops.get(e.id))} to itself through its ports, which this view does not draw: no line runs from a box or a part to itself`);
    }
    if (e.type === 'uml.RoleBinding' && (drawn.has(e) || ((P.at.get(e.to) || {}).type === 'uml.CollaborationUse' && !isGone(P.at.get(e.to)) && shownIds.has(e.to)) || (liveS && owner(e.from) === liveS && !isGone(P.mem.get(e.from)?.m)))) {
      const u = P.at.get(e.to);
      if (!(liveS && owner(e.from) === liveS && !isGone(P.mem.get(e.from)?.m) && P.mem.get(e.from)?.m?.type === 'uml.Property' && u && !isGone(u) && !ovGone(view, e.to) && u.type === 'uml.CollaborationUse' && u.parent === liveS.id))
        return say(shownS || view.subject != null ? 'error' : 'warning', 'binding-ends', path, [e.id, e.from, e.to], `${e.id} runs from ${q(e.from)} to ${q(e.to)}: a role binding runs from a part of the subject to a collaboration use of it`);
      const C = csLiveCollab(u);
      if (C) {
        let rl = collabRoleLabels.get(C); if (!rl) collabRoleLabels.set(C, rl = new Set(P.kids(C, 'uml.Property').filter(m => !isGone(m)).map(m => m.label)));
        if (!rl.has(e.label)) say('warning', 'binding-role', `${path}.label`, [e.id, C.id], !CS_HAS(e.label) ? `${e.id} binds no role: name one of ${q(C.id)}'s roles` : `${e.id} binds ${jsonText(e.label)}, not a role of ${q(C.id)}`);
      }
    } });
  P.uses.forEach(id => { if (!liveS || ovGone(view, id)) return; const u = P.at.get(id); if (isGone(u) || csLiveCollab(u)) return; say('warning', 'collaboration-named', `nodes[${nodeAt(id)}].props.collaboration`, [id],
    !CS_HAS(CS_PROPS(u).collaboration) ? `collaboration use ${q(id)} names no collaboration` // said in words, not "names null" (audit 25)
      : `collaboration use ${q(id)} names ${jsonText(CS_PROPS(u).collaboration)}, not a collaboration of the model`); });
  // a port's side as written, misspelled or in another case: ignored, so said (audit 47)
  const pr = CS_OBJ(view.present) ? view.present : {}, side = CS_OWN;
  if (liveS) P.sPorts.forEach(p => { if (isGone(p)) return; const w = sideProblem(side(side(pr, p.id), 'side'), `views[${vi}].present.${p.id}.side`, p.id, q(p.id)); if (w) out.push(w); });
  [...P.partPorts].forEach(([part, _qs]) => { const po = P.partOf.get(part), pe = P.el(part); if (!po || !pe || isGone(po) || isGone(pe) || ovGone(view, po.id)) return; P.livePorts(part).forEach(p => { const w = sideProblem(side(side(side(side(pr, part), 'ports'), p.id), 'side'), `views[${vi}].present.${part}.ports.${p.id}.side`, p.id, `${q(p.id)} of ${q(part)}`); if (w) out.push(w); }); });
  return [...out, ...structProblems(model, view)];
}

/* ---- describe(): the view in sentences, each element by its accessible name in reading order, then each line ---- */
function csDescribe(model, viewId) {
  const v = CS_ARR(model && model.views).find(x => CS_OBJ(x) && x.id === viewId); if (!v) throw new Error(`umlimator: no view ${jsonText(viewId)}`);
  const P = csPic(model, v), by = new Map(P.lines.map(l => [l.e.id, l])), order = csOrder(P), els = order.filter(id => !by.has(id));
  const name = id => { const s = csPartPort(P, id), q = P.mem.get(s ? s[1] : id); if (q && q.m.type === 'uml.Port') return SN_SAY.port(csName(q.m), csName(P.el(s ? s[0] : P.sid)), { valueType: CS_PROPS(q.m).valueType, stereotypes: csStereo(q.m) }); return csNodeName(P, id); };
  return [`${labelOr(v.title, v.id)}: a composite structure diagram of ${csPlural(els.length, 'element')} and ${csPlural(P.lines.length, 'line')}.`,
    ...order.map(id => (by.has(id) ? csLineName(P, by.get(id)) : name(id)) + '.')].join('\n');
}

/* ---- editing (§6, §12) ---- */
const csOwnerOf = (P, id) => { const s = csPartPort(P, id); if (s) return s[0]; const q = P.mem.get(id); return q && q.m.type === 'uml.Port' ? q.owner.id : id; };
// connect: a connector from a port on a part keeps the part in ends.<end>.part; a role binding from a part to a collaboration
// use, its role picked from the collaboration the use names. Anything else: the default
function csConnect(model, view, from, to, at, line) {
  if (!CS_OBJ(line)) return null;
  const P = csPic(model, view), end = id => { const s = csPartPort(P, id); return s ? { id: s[1], part: s[0] } : { id }; }, a = end(from), b = end(to);
  if (line.type === 'uml.RoleBinding') {
    const isPart = id => P.parts.some(m => m.id === id), isUse = id => P.uses.includes(id);
    let [p, u] = [a.part ?? a.id, b.part ?? b.id]; if (isUse(p) && isPart(u)) [p, u] = [u, p];
    if (!isPart(p) || !isUse(u)) return { error: 'A role binding runs from a part of the subject to a collaboration use' };
    // the roles a binding's label can name (binding-role): those with a name; a role drawn ': Publisher' has none (audit 17)
    const C = csCollab(P, P.at.get(u)), all = C ? P.kids(C, 'uml.Property') : [], roles = all.filter(m => CS_HAS(m.label)).map(m => String(m.label));
    const add = role => [{ op: 'add', element: { id: csFresh(model, 'binding'), type: 'uml.RoleBinding', from: p, to: u, ...(role != null ? { label: role } : {}) }, view: view.id }];
    if (!roles.length && all.length) return { error: `Name a role of ${csName(C)} first: a role binding names the role it binds` };
    if (C && !all.length) return { error: `Add a role to ${csName(C)} first: a role binding names the role it binds` }; // binding-role would warn (audit 18)
    return roles.length ? { pick: roles, then: i => add(roles[i]) } : add(null);
  }
  // a comment link between two boxes (a part, a role, the subject, a comment): from the comment (audit 45); one on a port of a part is
  // refused below, as any line but a connector is
  if (line.type === 'uml.CommentLink' && !a.part && !b.part) return commentConnect(model, view, a.id, b.id, line);
  // the node each end is drawn on: its part, the subject (its port), else itself. One node, through a port or a box: not drawn (audit 11)
  const at2 = x => x.part ?? (P.S && P.sPorts.some(q => q.id === x.id) ? P.sid : x.id), port = x => x.part != null || at2(x) !== x.id;
  if (at2(a) === at2(b) && (port(a) || port(b) || P.boxed.has(at2(a)))) return { error: 'A connector joins two parts or ports of two elements: no line runs from a part or a box to itself' };
  const ends = Object.fromEntries([['from', a], ['to', b]].filter(([, x]) => x.part).map(([k, x]) => [k, { part: x.part }]));
  // a connector whose ends lie in two structures (a part and a role), or on the subject itself: connector-scope's error at once (audit 19)
  const e = { id: csFresh(model, 'connector'), type: 'uml.Connector', from: a.id, to: b.id, ...(a.part || b.part ? { props: { ends } } : {}) };
  // a view that lists its lines lists the new one too, or connector-scope never judges it (audit 67)
  const v2 = Array.isArray(view.edges) ? { ...view, edges: [...view.edges, e.id] } : view;
  if (line.type === 'uml.Connector' && csProblems({ ...model, edges: [...CS_ARR(model.edges), e] }, v2).some(p => p.rule === 'connector-scope' && p.ids[0] === e.id))
    return { error: 'A connector\'s ends lie in one structure: the subject\'s ports and parts, or one collaboration\'s roles' };
  if (!a.part && !b.part) return null;
  if (line.type !== 'uml.Connector') return { error: `A ${String(line.label || 'line').toLowerCase()} joins the part, not a port on it` };
  return [{ op: 'add', element: e, view: view.id }];
}
// moveTo: a port dropped, or Alt + an arrow on it, goes to the side nearest the drop, or in the arrow's direction (§4.5); its place
// along its side is not stored (S3). Anything else, and a member's ↑ and ↓ in the panel (no geometry): the default
function csMoveTo(model, view, id, at) {
  const P = csPic(model, view), s = csPartPort(P, id), mine = s ? true : P.sPorts.some(q => q.id === id);
  if (!mine || !CS_OBJ(at) || !CS_OBJ(at.geo)) return null;
  const g = at.geo, n = CS_OBJ(g.byId) && Object.hasOwn(g.byId, id) ? g.byId[id] : null, o = n && (Object.hasOwn(g.byId, n.owner) ? g.byId[n.owner] : CS_ARR(g.families).find(f => f.id === n.owner));
  let side = null;
  // an arrow names the side it goes to: every side a drag reaches, by keyboard too (audit 64: Alt + Up on a left port was refused)
  if (Array.isArray(at.by)) { const [dx, dy] = at.by; side = dx ? (dx < 0 ? 'L' : 'R') : dy < 0 ? 'T' : 'B';
    if (n && side === n.side) return { error: `The port is on its owner's ${CS_WORD[side]} side already: its place along the side follows its lines and is not stored` }; }
  else if (Array.isArray(at.pt) && o) { const [x, y] = at.pt, d = { L: Math.abs(x - o.x), R: Math.abs(x - o.x - o.w), T: Math.abs(y - o.y), B: Math.abs(y - o.y - o.h) };
    side = Object.keys(d).reduce((a, k) => (d[k] < d[a] ? k : a), 'L'); }
  if (!side) return null;
  return [{ op: 'set', view: view.id, path: s ? ['present', s[0], 'ports', s[1], 'side'] : ['present', id, 'side'], value: CS_WORD[side] }];
}
// add: a part into the subject; a port into the selected subject, class or component, or a selected part's type (said); a role
// into the selected collaboration; a collaboration use into the subject. Anything else: the default
function csAdd(model, view, entry, label, at) {
  if (!CS_OBJ(entry)) return null;
  const PART = { type: 'uml.Property' }, PORT = { type: 'uml.Port' }; // the Part and Role entries add a part, whatever the row says (audit 10); the Port entry a port, ': Api' or '' refused (audit 21)
  const P = csPic(model, view), sel = CS_ARR(at && at.sel).map(id => csOwnerOf(P, id)).map(id => P.el(id)).filter(Boolean)[0] || null, t = String(label ?? '').trim();
  const member = (o, row, say, was) => { const r = csRow(o, row, was); if (r.error) return r; const c = [{ op: 'add', element: { id: csFresh(model, csIdOf(o.id, r)), ...r }, owner: o.id }]; return say ? { commands: c, say } : c; };
  if (entry.type === 'uml.Port') {
    if (sel && P.partOf.has(sel.id)) { const T = P.typeOf(sel); if (!T) return { error: !CS_HAS(CS_PROPS(sel).valueType) ? `${csName(sel)} has no type: type it as a class or component to add a port to` : `${csName(sel)}'s type, ${jsonText(CS_PROPS(sel).valueType)}, names no one class or component to add a port to` };
      return member(T, t, `Added the port to ${csName(T)}, the type of ${csName(sel)}: every part of that type shows it`, PORT); }
    return sel && CS_TYPED.includes(sel.type) ? member(sel, t, null, PORT) : { error: 'Select the subject, a part, a class or a component to add a port to' };
  }
  if (entry.type === 'uml.Property' && entry.label === 'Role') return sel && sel.type === 'uml.Collaboration' ? member(sel, t, null, PART) : { error: 'Select a collaboration to add a role to' };
  if (entry.type === 'uml.Property') {
    if (!P.S) return { error: 'This view has no subject to add a part to' };
    if (at && at.box != null && at.box !== P.sid) return { error: `Parts belong in ${csName(P.S)}, not ${P.at.get(at.box) ? csName(P.at.get(at.box)) : jsonText(at.box)}` };
    return member(P.S, t, null, PART);
  }
  if (entry.type === 'uml.CollaborationUse') {
    if (!P.S || !CS_SUBJECTS.includes(P.S.type)) return { error: 'A collaboration use goes in a class, component or collaboration subject' };
    if (at && at.box != null && at.box !== P.sid) return { error: `A collaboration use goes in ${csName(P.S)}, not ${P.at.get(at.box) ? csName(P.at.get(at.box)) : jsonText(at.box)}` };
    const r = csParse(t); if (r.error || r.multiplicity) return { error: 'A collaboration use is name : Collaboration' };
    return [{ op: 'add', element: { id: csFresh(model, csIdOf(null, r)), type: 'uml.CollaborationUse', ...(r.label != null ? { label: r.label } : {}), parent: P.sid, props: r.valueType ? { collaboration: r.valueType } : {} }, view: view.id }];
  }
  return null;
}
/* remove: a part, a port or a role is a member, which a view cannot hide (S20): Delete deletes it from the model, as Shift +
   Delete does, said. Delete on a port on a part deletes the connectors through that part to it; Shift + Delete, the port from
   its class (§6). Other ids as the default */
// x is the element id, or holds it among its members, at any depth
// on a stack with a seen set, as heldBy: a host's member that holds itself, or members thousands deep, overflowed (audit 36)
const csHolds = (x, id) => { if (id == null) return false;
  for (const st = [x], seen = new Set(); st.length;) { const y = st.pop(); if (!CS_OBJ(y) || seen.has(y)) continue; seen.add(y); if (y.id === id) return true; for (const m of CS_ARR(y.members)) st.push(m); }
  return false; };
function csRemove(model, view, ids, fromModel) {
  const V = CS_OBJ(view) ? view : typeof view === 'string' ? csViewFor(model, view) : view || {};
  // with the view's own nodes and lines, as csProblems weighs them (remove gets the model as it is: registry.js), audit 24
  const P = csPic(ownNodes(model, V).model, V); if (!CS_ARR(ids).some(id => csPartPort(P, id) || P.mem.has(id))) return null;
  const lines = viewLines(model, V).map(([e]) => e).filter(CS_OBJ), mine = new Set(CS_ARR(model.nodes).filter(CS_OBJ).map(n => n.id));
  const own = id => CS_ARR(V.nodes).some(n => CS_OBJ(n) && n.id === id && !mine.has(id)) || CS_ARR(V.edges).some(x => CS_OBJ(x) && x.id === id);
  const out = [], hide = [], said = [], kept = [], del = id => { if (!out.some(c => c.op === 'delete' && c.id === id)) out.push({ op: 'delete', id }); };
  // the other elements deleted with the members, said as the deployment type says them; told, what a member's own words count (audit 34)
  // notLine, the lines of a view listing none, said kept after the members: one a member or a port takes is not (audit 35)
  const more = new Set(), told = new Set(), notLine = [];
  ids.forEach(id => { const s = csPartPort(P, id), x = P.mem.get(s ? s[1] : id);
    if (s && x && !fromModel) { const through = lines.filter(e => ['from', 'to'].some(k => e[k] === s[1] && CS_OBJ((CS_PROPS(e).ends || {})[k]) && CS_PROPS(e).ends[k].part === s[0]));
      // a connector between two selected ports is counted once: the second port says it is the same one (audit 35)
      const fresh = through.filter(e => !told.has(e.id)).length, was = through.length - fresh;
      const what = !was ? `the ${csPlural(fresh, 'connector')}` : !fresh ? `the same ${through.length === 1 ? 'connector' : 'connectors'}` : `${csPlural(fresh, 'more connector')}`;
      through.forEach(e => { del(e.id); told.add(e.id); }); said.push(`${what} through ${csName(P.el(s[0]))} to its port ${csName(x.m)}; Shift + Delete deletes the port from ${csName(x.owner)}`); }
    else if (x) { const its = lines.filter(e => (e.from === x.m.id || e.to === x.m.id || ['from', 'to'].some(k => CS_OBJ((CS_PROPS(e).ends || {})[k]) && CS_PROPS(e).ends[k].part === x.m.id))), n = its.length;
      its.forEach(e => told.add(e.id)); told.add(x.m.id);
      del(x.m.id); said.push(`${x.m.type === 'uml.Port' ? 'port' : x.owner.type === 'uml.Collaboration' ? 'role' : 'part'} ${csName(x.m)} of ${csName(x.owner)}${n ? ` and its ${csPlural(n, 'line')}` : ''}${fromModel ? '' : ' (a member is not hidden: it goes from the model)'}`); }
    else if (s || (!P.at.has(id) && !(P.edgeIds && P.edgeIds.has(id)) && csSplit(id))) return;
    else if (fromModel) { del(id); more.add(id); }
    else { const e = lines.find(x => x.id === id); // a node or a line selected with them: as the canvas does
      if (own(id)) { del(id); more.add(id); } // lives in this view only: hiding it is deleting it
      else if (csHolds(P.el(id), V.subject)) kept.push(`kept ${csName(P.el(id))}, ${id === V.subject ? '' : 'which holds '}the view's subject: change the view's subject, or Shift + Delete deletes it`); // apply() refuses its hide (audit 18)
      else if (e && !Array.isArray(V.edges)) notLine.push(e);
      else if (e || P.at.has(id)) hide.push({ op: 'hide', id, view: V.id }); } });
  notLine.filter(e => !told.has(e.id)).forEach(e => said.push(`not the line ${csName(e)}: this view shows every line between its cards, and Shift + Delete deletes it`));
  // hidden first: a line hidden after the part it ends at is deleted would be gone with it
  // a line a selected member or port takes with it is not hidden first, nor counted hidden (audit 35)
  const hides = hide.filter(c => !told.has(c.id));
  if (!out.length && !hides.length) return { error: `Nothing to delete: ${said[0] || kept[0] || 'no connector'}` };
  // a line a member's words count ("and its 1 line") is not counted again among the others; what was hidden, said too
  const said2 = said.join('; '), n = [...more].filter(id => !told.has(id)).length, hid = new Set(hides.map(c => c.id)).size;
  const head = `Deleted ${said2}${n ? `${said2 ? ', and ' : ''}${csPlural(n, said2 ? 'other element' : 'element')}` : ''}`;
  return { commands: [...hides, ...out], say: [head, ...(hid ? [`hid ${csPlural(hid, 'element')}`] : []), ...kept].join('; ') };
}
// rename: F2 on a port on a part renames its class's port, for every part of that type (said), and on the subject's own
// port, `name : Type` as well (audit 16); on a collaboration use, `name : Collaboration`; on a part or a role, its row
// `name : Type [multiplicity]` sets its name, type and multiplicity (one drawn by its id, unchanged: nothing); on a line, its
// label, its drawn «stereotypes» taken off (audit 15). Anything else: the default
const csLineRename = lineRename(e => csLineText({ ...e, label: undefined }));
function csRename(model, view, id, text) {
  const V = CS_OBJ(view) ? view : typeof view === 'string' ? csViewFor(model, view) : view || {};
  const P = csPic(model, V), s = csPartPort(P, id), x = P.mem.get(s ? s[1] : id);
  const ln = !x && lineIn(model, V, id);
  // a comment link's label is neither drawn nor said here (csLineText): F2 writes none (audit 22), as the panel offers no Name
  if (ln && ln.type === 'uml.CommentLink') return { error: 'A comment link has no name in this view' };
  if (ln) return csLineRename(model, V, id, text);
  const u = !x && P.at.get(id); if (u && u.type === 'uml.CollaborationUse') return csUseRename(u, text);
  if (!x || (!s && x.m.type !== 'uml.Property' && x.m.type !== 'uml.Port')) return null;
  if (!s && String(text ?? '').trim() === (x.m.type === 'uml.Property' ? csPartSaid(x.m) : csPartText(x.m) || x.m.id)) return []; // as drawn, unchanged (an anonymous part: ': Engine [1]', audit 17)
  const r = csRow(x.owner, text, x.m); if (r.error) return r;
  const c = csSets(x.m, r, x.m.type === 'uml.Port' && !String(text).includes(':')); // a name alone keeps a port's type: F2 opens on its name
  return s ? { commands: c, say: `Renamed ${csName(x.owner)}'s port: every part of that type shows it` } : c;
}
// a collaboration use's `name : Collaboration`: its name, and its collaboration when one is typed (audit 16); unchanged: nothing
function csUseRename(u, text) {
  const t = String(text ?? '').trim(); if (t === csUseText(u)) return [];
  const r = csParse(t); if (r.error || r.multiplicity) return { error: 'A collaboration use is name : Collaboration' };
  return [['label', u.label, r.label], ['props.collaboration', CS_PROPS(u).collaboration, r.valueType ?? CS_PROPS(u).collaboration]]
    .filter(([, a, b]) => (a ?? undefined) !== b).map(([path, , value]) => ({ op: 'set', id: u.id, path, value }));
}
// the panel's member rows (edits.member, §12.1): on the subject (or any class or component) a row `port name : Type` is a port
// and `name : Type [multiplicity]` a part; on a collaboration, a role; added, or the member edited. Other members: the panel's
function csMember(model, view, owner, id, text) {
  const P = csPic(model, view), o = P.el(owner); if (!o || !CS_SUBJECTS.includes(o.type)) return null;
  const was = id != null ? CS_ARR(o.members).find(m => CS_OBJ(m) && m.id === id) : null;
  if (id != null && (!was || !['uml.Port', 'uml.Property'].includes(was.type))) return null;
  const r = csRow(o, text, was); if (r.error) return r;
  return was ? csSets(was, r) : [{ op: 'add', element: { id: csFresh(model, csIdOf(o.id, r)), ...r }, owner: o.id }];
}
/* a part, a port or a role added, or renamed, to a name another member of its class holds: refused in member-names' words, as
   the class view refuses it (audit 41). A class only: a component or a collaboration is no classifier member-names judges.
   csClashing wraps this type's own hooks, not the ones SysML's views call on their projection (SYS_BACK refuses those) */
const csClash = (o, m, r) => (CS_OBJ(o) && CLASSIFIERS.includes(o.type) ? memberClash(o, m, r) : null);
const csClashing = hook => (model, view, ...a) => {
  const r = hook(model, view, ...a), cs = Array.isArray(r) ? r : CS_OBJ(r) && Array.isArray(r.commands) ? r.commands : null; if (!cs) return r;
  const P = csPic(model, view);
  for (const c of cs) { if (!CS_OBJ(c)) continue;
    const q = c.op === 'set' && String(c.path) === 'label' ? P.mem.get(c.id) : null;
    const no = c.op === 'add' && c.owner != null && CS_OBJ(c.element) ? csClash(P.el(c.owner), {}, c.element) : q ? csClash(q.owner, q.m, { type: q.m.type, label: c.value, props: q.m.props }) : null;
    if (no) return no; }
  return r;
};
// the Name field of a selected part, port or other member: refused as F2 refuses it (audit 42), as the profile view's prField does
const csField = (model, view, id, path, value) => {
  const q = String(path) === 'label' ? csPic(model, view).mem.get(id) : null;
  return q ? csClash(q.owner, q.m, { type: q.m.type, label: value, props: q.m.props }) : null;
};
const CS_MEMBER = {
  print: m => (m.type === 'uml.Port' ? `port ${csPortText(m)}` : m.type === 'uml.Property' ? csPartText(m) : printMember(m)),
  add: (text, owner) => { const r = csRow(owner, text); return r.error ? r : csClash(owner, {}, r) || r; },
  edit: (m, text, owner) => { if (m.type !== 'uml.Port' && m.type !== 'uml.Property') return memberEdit(m, text, owner); const r = csRow(null, text, m); return r.error ? r : csClash(owner, m, r) || { commands: csSets(m, r) }; },
  holds: n => CS_SUBJECTS.includes(n.type),
};

// memoize read-only PDF index helpers per model or (model, view), handling untouched models and withOwnNodes shallow clones
function csModelMemo(make) {
  const byModel = new WeakMap(), byViews = new WeakMap();
  return model => {
    const ns = CS_OBJ(model) && Array.isArray(model.nodes) ? model.nodes : null;
    const es = CS_OBJ(model) && Array.isArray(model.edges) ? model.edges : null;
    const vs = CS_OBJ(model) && Array.isArray(model.views) ? model.views : null;
    const nn = ns ? ns.length : 0, en = es ? es.length : 0, n0 = nn ? ns[0] : undefined, nMid = nn ? ns[nn >> 1] : undefined, nLast = nn ? ns[nn - 1] : undefined;
    if (CS_OBJ(model)) {
      const c = byModel.get(model);
      if (c && c.nodes === ns && c.edges === es && c.views === vs && c.nn === nn && c.en === en) return c.val;
    }
    if (vs) {
      const c = byViews.get(vs);
      if (c && c.own && c.edges === es && c.nn === nn && c.en === en && c.n0 === n0 && c.nMid === nMid && c.nLast === nLast) return c.val;
    }
    const own = !!vs && vs.some(v => CS_OBJ(v) && Array.isArray(v.nodes) && v.nodes.length > 0);
    const entry = { nodes: ns, edges: es, views: vs, nn, en, n0, nMid, nLast, own, val: make(model) };
    if (CS_OBJ(model)) byModel.set(model, entry);
    if (own && vs) byViews.set(vs, entry);
    return entry.val;
  };
}
function csViewMemo(make) {
  const byView = new WeakMap(), byModel = csModelMemo(m => make(m, {}));
  return (model, view) => {
    if (!CS_OBJ(view)) return byModel(model);
    const ns = CS_OBJ(model) && Array.isArray(model.nodes) ? model.nodes : null;
    const es = CS_OBJ(model) && Array.isArray(model.edges) ? model.edges : null;
    const vs = CS_OBJ(model) && Array.isArray(model.views) ? model.views : null;
    const nn = ns ? ns.length : 0, en = es ? es.length : 0, n0 = nn ? ns[0] : undefined, nLast = nn ? ns[nn - 1] : undefined;
    const vn = Array.isArray(view.nodes) ? view.nodes : null, vnl = vn ? vn.length : 0;
    const ve = Array.isArray(view.edges) ? view.edges : null, vel = ve ? ve.length : 0;
    const vi = Array.isArray(view.nodeIds) ? view.nodeIds : null, vil = vi ? vi.length : 0;
    const subj = view.subject, vp = view.present;
    const c = byView.get(view);
    if (c && c.en === en && c.vn === vn && c.vnl === vnl && c.ve === ve && c.vel === vel && c.vi === vi && c.vil === vil && c.subj === subj && c.vp === vp
      && (vnl > 0 ? (c.model === model || (c.views === vs && c.edges === es && c.nn === nn && c.n0 === n0 && c.nLast === nLast))
        : (c.model === model && c.nodes === ns && c.edges === es && c.views === vs && c.nn === nn && c.vnl === 0))) return c.val;
    const entry = { model, nodes: ns, edges: es, views: vs, nn, en, n0, nLast, vn, vnl, ve, vel, vi, vil, subj, vp, val: make(model, view) };
    byView.set(view, entry);
    return entry.val;
  };
}
const csWordPic = csModelMemo(m => csPic(m, {})), csPdfPic = csViewMemo((m, v) => csPic(m, v));

/* owner: the Owner field, move_to_box and a drop into a box (src/typed/edit.js asks TYPED.owns first). The subject's box draws its
   parts and its collaboration uses, an open collaboration's its roles: a collaboration use goes in the subject or in nothing,
   and leaves the subject only with no role binding to it in the model or any composite structure view (binding-ends); nothing
   else takes a parent here (stereotypes/metaclasses keep their profile). A member or port refuses reparenting */
function csViewFor(model, view, id) {
  if (CS_OBJ(view)) return view;
  const vs = CS_ARR(model && model.views).filter(CS_OBJ);
  if (typeof view === 'string') return vs.find(v => v.id === view) || {};
  return vs.find(v => v.diagram === 'uml.composite-structure' && (v.subject === id || CS_ARR(v.nodeIds).includes(id)))
    || vs.find(v => v.diagram === 'uml.composite-structure') || {};
}
function csRoleBindings(model, V, id, ownerId) {
  if (ownerId == null) return null;
  const hasPart = (nodes, fromId) => {
    const o = CS_ARR(nodes).find(n => CS_OBJ(n) && n.id === ownerId);
    return !!(o && CS_SUBJECTS.includes(o.type) && CS_ARR(o.members).some(m => CS_OBJ(m) && m.id === fromId && m.type === 'uml.Property'));
  };
  const modelNodes = CS_ARR(model && model.nodes);
  const modelEdges = CS_ARR(model && model.edges).filter(CS_OBJ);
  const hit = modelEdges.find(e => e.type === 'uml.RoleBinding' && e.to === id && !isGone(e)
    && (hasPart(modelNodes, e.from) || (CS_OBJ(V) && V.subject === ownerId && hasPart(V.nodes, e.from))));
  if (hit) return hit;
  const taken = new Set(modelEdges.map(e => e.id));
  const views = [V, ...CS_ARR(model && model.views).filter(w => CS_OBJ(w) && w !== V && w.diagram === 'uml.composite-structure' && !isGone(w))];
  for (const w of views) {
    if (!CS_OBJ(w)) continue;
    for (const e of CS_ARR(w.edges)) {
      if (!CS_OBJ(e) || typeof e.id !== 'string' || taken.has(e.id)) continue;
      taken.add(e.id);
      if (e.type === 'uml.RoleBinding' && e.to === id && !isGone(e) && w.subject === ownerId
        && (hasPart(modelNodes, e.from) || hasPart(w.nodes, e.from))) return e;
    }
  }
  return null;
}
function csOwner(model, view, id, parent) {
  const V = csViewFor(model, view, id);
  const P = csPic(model, V), x = P.at.get(id), sid = V.subject, p = parent != null ? P.at.get(parent) : null;
  if (!x) return P.mem.has(id) || csSplit(id) ? { error: `${JSON.stringify(String(id))} is a member or port: move it to another owner with move` } : null;
  const d = defOwner(model, V, id, parent); if (d) return d;
  if ((x.parent ?? null) === (parent ?? null)) return null;
  const q = n => JSON.stringify(csName(n));
  if (x.type === 'uml.CollaborationUse') {
    if (parent != null && (parent !== sid || !(p && CS_SUBJECTS.includes(p.type)))) return { error: `binding-ends: ${q(x)} is a collaboration use: it goes in the subject${P.at.get(sid) ? `, ${q(P.at.get(sid))},` : ''} or in nothing` };
    const bound = csRoleBindings(model, V, id, x.parent);
    if (x.parent != null && bound) return { error: `binding-ends: ${q(x)} stays in ${P.at.get(x.parent) ? q(P.at.get(x.parent)) : 'its subject'} while a role binding, ${bound.id}, runs to it from a part of that subject` };
    return null;
  }
  if (x.type === 'uml.Stereotype' || x.type === 'uml.MetaclassReference') return null;
  if (parent != null) {
    if (!p) return { error: `No owner ${jsonText(parent)}` };
    if (parent === sid || p.type === 'uml.Collaboration') return { error: `${q(x)} cannot be owned by ${q(p)}: ${parent === sid ? 'the subject draws its parts and collaboration uses' : 'a collaboration draws its roles'} inside it, nothing else` };
    return { error: `${q(x)} cannot be owned by ${q(p)}: composite structure only nests inside a subject or collaboration` };
  }
  return null;
}
function csOwners(model, x, view) {
  if (!CS_OBJ(x) || x.from != null) return null;
  if (x.type === 'uml.Stereotype' || x.type === 'uml.MetaclassReference') return ownerChoices(model, x);
  if (x.type === 'uml.CollaborationUse') {
    const V = csViewFor(model, view, x.id), P = csPic(model, V);
    if (P.S && !csOwner(model, V, x.id, P.S.id)) return [{ id: P.S.id, label: csName(P.S) }];
    return x.parent != null ? [] : null;
  }
  return x.parent != null ? [] : null;
}

const CS_STEREO = { key: 'stereotypes', label: 'Stereotypes', kind: 'list' };
const CS_TYPE = registerDiagramType('uml.composite-structure', {
  title: 'composite structure diagram',
  elements: [['Property', 'Part'], ['Port', 'Port'], ['Property', 'Role'], ['CollaborationUse', 'Collaboration use'], ['Collaboration', 'Collaboration'], ['Comment', 'Comment']].map(([t, label]) => ({ type: 'uml.' + t, label })),
  lines: [['Connector', 'Connector'], ['RoleBinding', 'Role binding'], ['CommentLink', 'Comment link']].map(([t, label]) => ({ type: 'uml.' + t, label })),
  props: {
    'uml.Property': [{ key: 'valueType', label: 'Type', kind: 'text' }, { key: 'multiplicity', label: 'Multiplicity', kind: 'text' }, { key: 'aggregation', label: 'Aggregation', kind: 'enum', options: ['composite', 'shared'] }, CS_STEREO],
    'uml.Port': [{ key: 'valueType', label: 'Type', kind: 'text' }, CS_STEREO],
    'uml.CollaborationUse': [{ key: 'collaboration', label: 'Collaboration', kind: 'text' }, CS_STEREO],
    'uml.Class': [CS_STEREO], 'uml.Component': [CS_STEREO], 'uml.Collaboration': [CS_STEREO], 'uml.Connector': [CS_STEREO], 'uml.RoleBinding': [], 'uml.CommentLink': [],
  },
  unnamed: ['uml.CommentLink'], // its label is neither drawn nor said (csLineText): the panel offers no Name field (audit 22)
  refs: { 'uml.Connector': { 'props.ends.from.part': 'cascade', 'props.ends.to.part': 'cascade' } }, // a deleted part takes its connectors (S14)
  layout: Object.assign(csGeo, { rank: false }), // csGeo ranks the parts itself: the host passes only the pins
  boxIds: (model, view) => [...csPic(model, view).boxed],
  owners: csOwners,
  ownerRequired: PROFILE_OWNED,
  member: CS_MEMBER,
  validate: csProblems,
  rules: CS_RULES,
  describe: csDescribe,
  // the PDF's tables (§11): a part's and a collaboration use's kind and rows; null: as before
  word: (model, id) => { const P = csWordPic(model), q = P.mem.get(id), x = q ? q.m : P.at.get(id); if (!x) return null;
    // a uml.Property kept as a node, not a member (audit 28): null, so the PDF says the type's word, "Property", as layout does
    return x.type === 'uml.Property' ? (q ? (q.owner.type === 'uml.Collaboration' ? 'Role' : 'Part') : null) : x.type === 'uml.Port' ? 'Port' : x.type === 'uml.CollaborationUse' ? 'Collaboration use' : !x.type ? snKindName(x.type) : null; }, // no type (or ""): "Element", as named (audits 28, 29)
  rows: (model, view, id) => { const P = csPdfPic(model, view), q = P.mem.get(id);
    // a part with its aggregation; a role has none (csNodeName, audit 10)
    const agg = m => (CS_PROPS(m).aggregation === 'shared' ? 'shared' : 'composite');
    if (q && q.m.type === 'uml.Property') return q.owner.type === 'uml.Collaboration' ? [csPartSaid(q.m)] : [csPartSaid(q.m), agg(q.m)];
    const u = P.at.get(id); if (!u) return null;
    // the subject or an open collaboration (0.22.0): its members, a part or role with its aggregation. Its connectors are rows
    // of the Lines table, which lists a line drawn to a member's owner (audit 3), so not again here (audit 17)
    // Only the members its box draws: its parts and ports, a collaboration's roles; an operation or a literal is not drawn (audit 30)
    const c = P.collabById.get(id), drawn = new Set(id === P.sid && P.S ? [...P.parts, ...P.sPorts] : c ? c.roles : []);
    if (id === P.sid && P.S || c) return CS_ARR(u.members).filter(m => drawn.has(m) && (P.gone(id) || !P.gone(m.id))).map(m => (m.type === 'uml.Property' ? csPartSaid(m) : m.type === 'uml.Port' ? csPortSaid(m) : CS_MEMBER.print(m)) + (m.type === 'uml.Property' && id === P.sid && u.type !== 'uml.Collaboration' ? `, ${agg(m)}` : ''));
    if (u.type !== 'uml.CollaborationUse') return []; // any other element is drawn with no compartments: no members in the PDF (audit 29)
    return [...(CS_HAS(CS_PROPS(u).collaboration) ? [String(CS_PROPS(u).collaboration)] : []),
      // its bindings as the view draws and describe() says them (P.lines: a view's own line too, audit 26)
      ...csLiveBindings(P, id).map(({ e }) => `${labelOr(e.label, '?')} ← ${csName(P.el(e.from) || { id: e.from })}`)]; },
  edits: { connect: csConnect, moveTo: csMoveTo, add: csClashing(csAdd), remove: csRemove, rename: csClashing(csRename), member: csClashing(csMember), field: csField, owner: csOwner },
});

export { CS_TYPE, CS_RULES, csGeo, csProblems, csDescribe, csConnect, csMoveTo, csAdd, csRemove, csRename, csMember, csOwner, csOwners, csParse, csRow, csPic, csPartPort, csOrder, csNodeName, csLineName, csName, csModelMemo, csViewMemo };
