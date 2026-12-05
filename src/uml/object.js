import { isGone, jsonText, labelOr, elName, labelProblem, propTextProblems } from '../core/model.js';
import { aKind, aWord, kindWord, registerDiagramType } from '../core/registry.js';
import { esc } from '../core/text.js';
import { SHAPE } from '../draw/shapes.js';
import { labelW } from '../layout/layered.js';
import { layoutTyped } from '../typed/layout.js';
import { CLASSIFIERS, RULES, classIndex, classNameField, classOwner, classOwners, classRename, commentConnect, commentLinkProblems, drawnLines, lineIn, lineItem, lineVerb, memberClash, memberKey, multProblem, paramTextProblems, printMember, rowMember, umlModelMemo, umlPicBox, umlViewMemo } from './class.js';
import { OWN_BOXES, OWNED, OWNER_RULES, PROFILE_OWNED, holdsLine, lineInside, lineRemoved, modelLines, ovGone, ownIndex, ownersOn, placeTabs, readingOrder } from './owners.js';

/* ---------- the object diagram, uml.object (work package 2.3, notes/stage-2.md §9) ----------
   Instance specifications drawn with the classifier shape, the head underlined, `name : Classifier` (or `: Classifier`
   for an anonymous one, or `name` with no classifier), and one compartment of slots, `feature = value`; links drawn as an
   association with no end marks, their name (or their association) on the line and each end's role by its end; comments.
   A package that owns a shown instance is a box, and names are qualified, as in the class view (src/uml/owners.js). A view
   with no `edges` list draws links and comment links only. Ships in lib/umlimator-all.js only. */

const OB_OBJ = x => x !== null && typeof x === 'object' && !Array.isArray(x), OB_ARR = x => (Array.isArray(x) ? x : []);
const OB_HAS = x => x != null && x !== '';
const OB_OWN = (o, k) => { try { return o != null && Object.hasOwn(o, k) ? o[k] : undefined; } catch { return undefined; } };
const OB_PROPS = x => (OB_OBJ(x.props) ? x.props : {});
const OBJECT_LINES = ['uml.Link', 'uml.CommentLink'];
const OB_CLASSIFIERS = ['uml.Class', 'uml.Interface', 'uml.Enumeration', 'uml.DataType', 'uml.PrimitiveType'];

/* ---- the slot micro-syntax (§9.2, risks.md E3): `feature = value`, or `feature`. The feature is a name as parseMember
   reads one, the value the rest of the line, trimmed; print(parse(x)) is stable ---- */
const SLOT_NAME = /^[\p{L}_$][\p{L}\p{M}\p{N}_$]*/u;
function parseSlot(text) {
  const s = String(text ?? '').trim(), fail = why => ({ error: `"${s}" is not a slot: ${why}` }), nm = SLOT_NAME.exec(s);
  if (!nm) return fail(s ? 'a feature\'s name comes first' : 'it is empty');
  const rest = s.slice(nm[0].length).trim();
  if (!rest) return { type: 'uml.Slot', label: nm[0], props: {} };
  if (rest[0] !== '=') return fail(`"${rest}" is left over: write feature = value`);
  const value = rest.slice(1).trim();
  return value ? { type: 'uml.Slot', label: nm[0], props: { value } } : fail('a value follows =');
}
const printSlot = m => String((m && m.label) ?? '') + (OB_HAS(OB_PROPS(m || {}).value) ? ' = ' + OB_PROPS(m).value : '');
// a slot edited as text: one transaction; props the syntax does not write are kept
const OB_SLOTS_ONCE = 'an instance has one slot for a feature';
// owner: the instance, given by the panel; a feature another slot of it has is refused, in member-names' words (audit 40)
function slotEdit(m, text, owner) {
  const r = parseSlot(text); if (r.error) return r;
  const no = memberClash(owner, m, r, OB_SLOTS_ONCE); if (no) return no;
  const { value: _, ...keep } = OB_PROPS(m);
  return { commands: [{ op: 'set', id: m.id, path: 'label', value: r.label }, { op: 'set', id: m.id, path: 'props', value: { ...keep, ...r.props } }] };
}

/* ---- names ---- */
const slotsOf = n => OB_ARR(n.members).filter(m => OB_OBJ(m) && m.type === 'uml.Slot');
// an instance's head: "order1042 : Order", ": Order" (anonymous), "order1042" (no classifier); name: its drawn name (owners.js)
const headOf = (n, name) => { const c = OB_PROPS(n).classifier, named = OB_HAS(n.label) || !OB_HAS(c);
  return [named ? name : '', OB_HAS(c) ? ': ' + c : ''].filter(Boolean).join(' '); };
const obStereo = x => OB_ARR(OB_PROPS(x).stereotypes).filter(OB_HAS).map(String);
/* a classifier the view shows (the outline's Show adds any model node) is drawn and named as the class view draws it: its name
   not underlined, its keyword over it, its compartments; "Class Order, 1 attribute, 0 operations".
   ponytail: mirrors class.js compartmentsOf/nodeName/IMPLIED, which it does not export; share them when class.js is next opened */
const OB_IMPLIED = { 'uml.Interface': 'interface', 'uml.Enumeration': 'enumeration', 'uml.DataType': 'dataType', 'uml.PrimitiveType': 'primitive' };
const OB_KINDS = { attributes: 'uml.Property', operations: 'uml.Operation', literals: 'uml.EnumerationLiteral' };
// an instance specification, or an element of no UML kind, as before; any other uml.* element is drawn as its kind (audit 14)
// a type that is not a string (["uml.Class"], 42) is no UML kind: an instance, as validate() says it is drawn (audit 28)
const isInstance = n => n.type === 'uml.InstanceSpecification' || typeof n.type !== 'string' || !n.type.startsWith('uml.');
function classifierBoxes(n) {
  const c = name => ({ name, members: OB_ARR(n.members).filter(m => OB_OBJ(m) && m.type === OB_KINDS[name]) });
  return n.type === 'uml.Enumeration' ? [c('literals'), ...[c('attributes'), c('operations')].filter(x => x.members.length)] : [c('attributes'), c('operations')];
}
const obWord = kindWord; // one rule for every type (registry.js, audit 30)
// an element's accessible name, as the classifier shape writes it: "Instance specification order1042 : Order, 2 slots"
function obNodeName(n, pic) {
  if (n.type === 'uml.Comment') return 'Comment: ' + elName(n);
  const st = obStereo(n), why = st.length ? ` (${st.join(', ')})` : '';
  if (OWN_BOXES.includes(n.type)) { const b = umlPicBox(pic, n.id); return b ? b.aria : `${obWord(n.type)} ${pic.name(n.id)} (${[...st, 'closed'].join(', ')})`; }
  if (!isInstance(n)) { const w = [...st, ...(OB_PROPS(n).isAbstract ? ['abstract'] : [])];
    return [`${obWord(n.type)} ${pic.name(n.id)}${w.length ? ` (${w.join(', ')})` : ''}`, ...classifierBoxes(n).map(c => { const k = c.members.length; return `${k} ${c.name.replace(/s$/, '')}${k === 1 ? '' : 's'}`; })].join(', '); }
  const k = slotsOf(n).length;
  return `Instance specification ${headOf(n, pic.name(n.id))}${why}${k ? `, ${k} slot${k === 1 ? '' : 's'}` : ''}`;
}
const linkText = e => [obStereo(e).map(t => `«${t}»`).join(' '), OB_HAS(e.label) ? e.label : OB_PROPS(e).association].filter(OB_HAS).join(' ');
const roleOf = (e, w) => { const E = OB_PROPS(e).ends, r = OB_OBJ(E) && OB_OBJ(E[w]) ? E[w].role : null; return OB_HAS(r) ? String(r) : null; };

/* ---- the view laid out (layoutTyped) ---- */
// a kind the view lists that it does not draw as its own (audit 26): "Line", its arrow with its head, as every structural
// view's legend has it (class.js lineItem, audit 27)
const OB_LEGEND = [['uml.Link', false, 'Link', 'joins two instances, an instance of an association'], ['uml.CommentLink', true, 'Comment link', 'what a comment is about']];
const obLegend = edges => [...OB_LEGEND.filter(([t]) => edges.some(e => e.type === t)).map(([, dashed, name, says]) => `<span class="lgi" title="${esc(name + ' — ' + says)}"><svg class="lgs" viewBox="0 0 28 16" aria-hidden="true"><g stroke="var(--um-muted)" stroke-width="1.4"><path d="M2 8H26"${dashed ? ' stroke-dasharray="3 2"' : ''}/></g></svg><b>${esc(name)}</b><span>${esc(says)}</span></span>`),
  ...(edges.some(e => e.type !== 'uml.Link' && e.type !== 'uml.CommentLink') ? [lineItem()] : [])];
function objectGeo({ model, view, pos, memo }) {
  const { at, pic, lines } = drawnLines(model, view, OBJECT_LINES), present = OB_OBJ(view.present) ? view.present : {}, head = id => (isInstance(at.get(id).x) ? headOf(at.get(id).x, pic.name(id)) : pic.name(id));
  const nodes = pic.ids.filter(id => !pic.open.has(id)).map(id => { const n = at.get(id).x, pv = OB_OWN(present, id), pr = OB_OBJ(pv) ? pv : {}, slots = slotsOf(n);
    const shape = n.type === 'uml.Comment' ? { shape: 'note' } : OWN_BOXES.includes(n.type) ? { shape: 'package', stereotypes: [...(n.type === 'uml.Profile' ? ['profile'] : []), ...obStereo(n)] }
      : !isInstance(n) ? { shape: 'classifier', stereotypes: [...(OB_OWN(OB_IMPLIED, n.type) ? [OB_IMPLIED[n.type]] : []), ...obStereo(n)], abstract: !!OB_PROPS(n).isAbstract, compartments: classifierBoxes(n),
        collapsed: OB_ARR(pr.collapsed), ...(Number.isFinite(pr.rows) ? { rows: pr.rows } : {}) }
      // memberText draws props.default after " = ": a slot passed as { label: feature, props: { default: value } } (§9.1)
      : { shape: 'classifier', underline: true, stereotypes: obStereo(n), compartments: slots.length ? [{ name: 'slots', members: slots.map(m => ({ id: m.id, type: 'uml.Slot', label: m.label, props: { default: OB_PROPS(m).value } })) }] : [],
        collapsed: OB_ARR(pr.collapsed), ...(Number.isFinite(pr.rows) ? { rows: pr.rows } : {}) };
    // the owners its drawn name is qualified through (audit 49: as the class view's cards, so a renamed package marks it)
    const rd = n.type === 'uml.Comment' ? [] : pic.via(id);
    const d = { id, label: n.type === 'uml.Comment' ? elName(n) : head(id), type: n.type || 'uml.InstanceSpecification', kind: 'file', ...shape, ...(rd.length ? { reads: rd } : {}), aria: obNodeName(n, pic), col: (OB_OWN(pos, id) || [0, 0])[0], row: (OB_OWN(pos, id) || [0, 0])[1] };
    return { ...d, ...SHAPE[d.shape].size(d) }; });
  const edges = lines.filter(({ from, to }) => !holdsLine(pic, from, to)).map(({ e, from, to }) => { const said = linkText(e), r = w => roleOf(e, w), end = w => (r(w) ? ` (${r(w)})` : '');
    // a kind the view lists that it does not draw (the outline's Show): an arrow named "Line", as the class view's (audit 14)
    const look = e.type === 'uml.CommentLink' ? { from: 'none', to: 'none', dashed: true } : e.type === 'uml.Link' ? { from: 'none', to: 'none', labels: { from: { role: r('from') }, to: { role: r('to') } } } : { from: 'none', to: 'arrow' };
    return { id: e.id, _id: e.id, type: e.type, from, to, label: said || undefined, end: look, aria: `${e.type === 'uml.CommentLink' ? 'Comment link' : e.type === 'uml.Link' ? 'Link' : 'Line'} from ${head(from)}${end('from')} to ${head(to)}${end('to')}${said ? ': ' + said : ''}`,
      ...(OB_OBJ(e.style) || typeof e.style === 'string' ? { style: e.style } : {}) }; });
  // as the class view (class.js typeGeo): laid out right with boxes, the columns spread by the widest label
  // endSides: a link that still crosses another has an end tried on each other side of its instance (layered.js, audit 81: laid
  // out right, a ring's back link and the second of two links between one pair crossed, instances one row high)
  const down = view.direction === 'down', wide = !down && pic.boxes.length ? Math.max(0, ...edges.filter(e => e.label).map(labelW)) : 0;
  const g = layoutTyped({ nodes, edges, ...(pic.boxes.length ? { containers: pic.boxes } : {}), direction: down ? 'down' : 'right', gap: 96 + (wide ? Math.ceil(wide) + 40 : 0), rgap: 56, endSides: true }, memo);
  g.legend = obLegend(g.edges); g.order = [...readingOrder(pic), ...edges.map(e => e.id)]; // Tab: the elements, then the lines
  return placeTabs(g);
}

/* ---- validators (§9.3). Each problem: { level, rule, path, message, ids } ---- */
const OBJECT_RULES = {
  'slot-kinds': 'an instance holds slots only; a slot belongs to an instance',
  'link-ends': 'a link joins two instance specifications',
  'instance-of': 'an instance\'s slots name attributes (or navigable association ends) of its classifier, when the classifier is in the model',
  'comment-link': 'a comment link the view draws has a comment at one end',
};
// what a classifier's compartments draw as text (its attributes' and operations' types, defaults, return types and parameters)
// and an instance's slots' values, each said when it is not text, as the class view says it (audit 42)
const obPush = (map, k, v) => { let a = map.get(k); if (!a) map.set(k, a = []); a.push(v); };
const obMergeByIdx = (a, b) => {
  if (!a.length) return b;
  if (!b.length) return a;
  const out = []; let i = 0, j = 0;
  while (i < a.length && j < b.length) out.push(a[i].i <= b[j].i ? a[i++] : b[j++]);
  while (i < a.length) out.push(a[i++]);
  while (j < b.length) out.push(b[j++]);
  return out;
};
function obNodeTextProbs(n, i) {
  if (isGone(n) || n.type === 'uml.Comment' || OWN_BOXES.includes(n.type)) return [];
  const out = [], ms = OB_ARR(n.members);
  if (isInstance(n)) {
    out.push(...propTextProblems(n, `nodes[${i}]`, ['classifier']));
    for (let j = 0; j < ms.length; j++) if (OB_OBJ(ms[j]) && !isGone(ms[j]) && ms[j].type === 'uml.Slot') out.push(...propTextProblems(ms[j], `nodes[${i}].members[${j}]`, ['value'])); // its head, `name : Classifier` (audit 43)
    return out;
  }
  const idx = new Map();
  for (let j = 0; j < ms.length; j++) if (OB_OBJ(ms[j]) && !idx.has(ms[j])) idx.set(ms[j], j);
  classifierBoxes(n).flatMap(c => c.members).filter(m => !isGone(m)).forEach(m => {
    const p = `nodes[${i}].members[${idx.get(m)}]`;
    out.push(...propTextProblems(m, p, ['valueType', 'default', 'returnType']), ...paramTextProblems(m, p));
    // and the multiplicity it draws, `[1..*]`, judged as the class view judges it (audit 45)
    const t = OB_OBJ(m.props) ? m.props.multiplicity : null;
    const mp = t != null && t !== '' && multProblem(String(t), `${p}.props.multiplicity`, [m.id], `${jsonText(elName(n))}.${m.label}`);
    if (mp) out.push(mp);
  });
  return out;
}
function obResolveMissingAttrs(at, up, ends, queriesByClass) {
  const missingByClass = new Map();
  if (!queriesByClass.size) return missingByClass;
  // iterative Tarjan SCC so deep chains and inheritance cycles resolve in linear time without stack overflow
  const idxMap = new Map(), lowMap = new Map(), onSt = new Set(), tarSt = [];
  const sccOf = new Map(), sccMembers = [], sccParents = [];
  let nextIdx = 0;
  for (const start of queriesByClass.keys()) {
    if (!at.has(start) || isGone(at.get(start)) || idxMap.has(start)) continue;
    const frames = [[start, 0]];
    idxMap.set(start, nextIdx); lowMap.set(start, nextIdx++); onSt.add(start); tarSt.push(start);
    while (frames.length) {
      const f = frames[frames.length - 1], u = f[0], gs = up.get(u) || [];
      if (f[1] < gs.length) {
        const w = gs[f[1]++];
        if (!at.has(w) || isGone(at.get(w))) continue;
        if (!idxMap.has(w)) {
          idxMap.set(w, nextIdx); lowMap.set(w, nextIdx++); onSt.add(w); tarSt.push(w);
          frames.push([w, 0]);
        } else if (onSt.has(w)) {
          lowMap.set(u, Math.min(lowMap.get(u), idxMap.get(w)));
        }
      } else {
        frames.pop();
        if (frames.length) { const p = frames[frames.length - 1][0]; lowMap.set(p, Math.min(lowMap.get(p), lowMap.get(u))); }
        if (lowMap.get(u) === idxMap.get(u)) {
          const sid = sccMembers.length, mems = [];
          while (true) { const w = tarSt.pop(); onSt.delete(w); sccOf.set(w, sid); mems.push(w); if (w === u) break; }
          const ps = [], pSeen = new Set([sid]);
          for (const w of mems) for (const g of (up.get(w) || [])) {
            const gSid = sccOf.get(g);
            if (gSid !== undefined && !pSeen.has(gSid)) { pSeen.add(gSid); ps.push(gSid); }
          }
          sccMembers.push(mems); sccParents.push(ps);
        }
      }
    }
  }
  const ownAttrs = w => {
    const names = new Set(), n = at.get(w); if (!n || isGone(n)) return names;
    OB_ARR(n.members).forEach(m => { if (OB_OBJ(m) && !isGone(m) && m.type === 'uml.Property') names.add(String(m.label)); });
    (ends.get(w) || []).forEach(r => names.add(r));
    return names;
  };
  let hasMulti = false;
  const sccChildren = sccMembers.map(() => []), roots = [];
  for (let s = 0; s < sccParents.length; s++) {
    const ps = sccParents[s];
    if (ps.length === 0) roots.push(s);
    else { if (ps.length > 1) hasMulti = true; for (const p of ps) sccChildren[p].push(s); }
  }
  if (!hasMulti) {
    // tree/chain condensed graph: single top-down DFS with undo avoids O(N^2) Set copying
    const have = new Set();
    for (const root of roots) {
      const dfs = [[root, -1, null]];
      while (dfs.length) {
        const fr = dfs[dfs.length - 1], s = fr[0];
        if (fr[1] < 0) {
          const added = [];
          for (const w of sccMembers[s]) for (const k of ownAttrs(w)) if (!have.has(k)) { have.add(k); added.push(k); }
          for (const w of sccMembers[s]) {
            const qs = queriesByClass.get(w);
            if (qs) { const miss = new Set(); for (const lbl of qs) if (!have.has(lbl)) miss.add(lbl); if (miss.size) missingByClass.set(w, miss); }
          }
          fr[1] = 0; fr[2] = added;
        } else if (fr[1] < sccChildren[s].length) {
          dfs.push([sccChildren[s][fr[1]++], -1, null]);
        } else {
          for (const k of fr[2]) have.delete(k);
          dfs.pop();
        }
      }
    }
  } else {
    const sccSets = new Array(sccMembers.length);
    for (let s = 0; s < sccMembers.length; s++) {
      const ps = sccParents[s];
      let set = null;
      if (ps.length === 1) {
        const pSet = sccSets[ps[0]];
        for (const w of sccMembers[s]) { const o = ownAttrs(w); if (o.size) { if (!set) set = new Set(pSet); for (const k of o) set.add(k); } }
        if (!set) set = pSet;
      } else {
        let best = -1, bestSz = -1;
        for (const p of ps) if (sccSets[p].size > bestSz) { best = p; bestSz = sccSets[p].size; }
        set = best >= 0 ? new Set(sccSets[best]) : new Set();
        for (const p of ps) if (p !== best) for (const k of sccSets[p]) set.add(k);
        for (const w of sccMembers[s]) for (const k of ownAttrs(w)) set.add(k);
      }
      sccSets[s] = set;
      for (const w of sccMembers[s]) {
        const qs = queriesByClass.get(w);
        if (qs) { const miss = new Set(); for (const lbl of qs) if (!set.has(lbl)) miss.add(lbl); if (miss.size) missingByClass.set(w, miss); }
      }
    }
  }
  return missingByClass;
}
function obBuildModel(model) {
  const nodes = OB_ARR(model && model.nodes), edges = OB_ARR(model && model.edges), views = OB_ARR(model && model.views);
  const viewIdx = new Map(); views.forEach((v, i) => { if (!viewIdx.has(v)) viewIdx.set(v, i); });
  const at = new Map(), nodeOrder = new Map(), classAt = new Map(), topCache = new Map(), viewTaken = new Set();
  const put = (x0, kind0, owner0, path0) => {
    for (const s = [[x0, kind0, owner0, path0]]; s.length;) {
      const [x, kind, owner, path] = s.pop();
      if (!OB_OBJ(x) || typeof x.id !== 'string' || classAt.has(x.id)) continue;
      classAt.set(x.id, { x, kind, owner, path });
      const ms = OB_ARR(x.members);
      for (let j = ms.length - 1; j >= 0; j--) if (j in ms) s.push([ms[j], 'member', x, `${path}.members[${j}]`]);
    }
  };
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (!OB_OBJ(n)) continue;
    viewTaken.add(n.id);
    if (typeof n.id === 'string' && !at.has(n.id)) { at.set(n.id, n); nodeOrder.set(n.id, i); }
    put(n, 'node', null, `nodes[${i}]`);
  }
  const qAt = id => JSON.stringify(elName(at.get(id) || { id }));
  const qAll = id => JSON.stringify(elName((classAt.get(id) || { x: { id } }).x));
  const isInst = id => { const x = at.get(id); return !!(x && !isGone(x) && isInstance(x)); }; // as drawn: an element of no UML kind is an instance (audit 28)
  const sayErr = (level, rule, path, ids, msg) => ({ level, rule, path, ids: ids.filter(x => x != null), message: `${rule}: ${msg}` });
  const topOf = id => {
    if (topCache.has(id)) return topCache.get(id);
    let c = id;
    for (let r = classAt.get(c), seen = new Set(); r && r.owner && !seen.has(c); r = classAt.get(c)) { seen.add(c); c = r.owner.id; }
    topCache.set(id, c);
    return c;
  };
  const modelEdgePath = new Map(), modelEdgeOrder = new Map(), objEdgesByFrom = new Map(), linkEndsModel = [];
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i];
    put(e, 'edge', null, `edges[${i}]`);
    if (!OB_OBJ(e)) continue;
    viewTaken.add(e.id);
    const path = `edges[${i}]`;
    modelEdgePath.set(e, path);
    modelEdgeOrder.set(e, i);
    if (!isGone(e) && typeof e.id === 'string' && OBJECT_LINES.includes(e.type)) {
      const from = topOf(e.from), to = topOf(e.to);
      if (!(from === to && e.from !== e.to)) obPush(objEdgesByFrom, from, { e, from, to, i });
    }
    if (!isGone(e) && e.type === 'uml.Link' && !(isInst(e.from) && isInst(e.to))) {
      linkEndsModel.push(sayErr('error', 'link-ends', path, [e.id, e.from, e.to], `${e.id} runs from ${qAt(e.from)} to ${qAt(e.to)}: a link joins two instance specifications`));
    }
  }
  const ownIdx = ownIndex(model, []);
  let fullFn = null;
  const full = id => (fullFn || (fullFn = ownersOn(model, null, {}, ownIdx).full))(id);
  const named = new Map();
  at.forEach(n => {
    if (isGone(n) || !OB_CLASSIFIERS.includes(n.type)) return;
    obPush(named, elName(n), n.id);
    if (n.parent != null) { const f = full(n.id); if (f !== elName(n)) obPush(named, f, n.id); }
  });
  const up = new Map(), ends = new Map();
  for (const e of modelLines(model)) {
    if (!OB_OBJ(e) || isGone(e)) continue;
    if (e.type === 'uml.Generalization') obPush(up, e.from, e.to);
    else if (e.type === 'uml.Association') {
      const E = OB_OBJ(OB_PROPS(e).ends) ? OB_PROPS(e).ends : {};
      for (const [near, far] of [['from', 'to'], ['to', 'from']]) {
        const f = E[far];
        if (OB_OBJ(f) && OB_HAS(f.role) && f.navigable !== false) obPush(ends, e[near], String(f.role));
      }
    }
  }
  // precompute view-independent member-names and owner-kinds across typed nodes; defer only untyped nodes to per-view shown check
  const memItems = [], untypedMemberChecks = [];
  for (const r of classAt.values()) {
    if (r.kind !== 'node' || isGone(r.x)) continue;
    const x = r.x, ty = x.type || 'uml.Class';
    if (!String(ty).startsWith('uml.') || !(CLASSIFIERS.includes(ty) || ty === 'uml.InstanceSpecification')) continue;
    const raw = OB_ARR(x.members);
    if (!raw.length) continue;
    const seen = new Map(), list = x.type ? null : [];
    for (let j = 0; j < raw.length; j++) {
      const m = raw[j]; if (!OB_OBJ(m) || isGone(m)) continue;
      const k = memberKey(m.type, m.label, m.props);
      if (!OB_HAS(m.label)) continue;
      if (seen.has(k)) {
        const prob = sayErr('error', 'member-names', `${r.path}.members[${j}]`, [x.id, seen.get(k), m.id], `${qAll(x.id)} has two members named "${m.label}" (${seen.get(k)}, ${m.id})`);
        if (list) list.push({ i: nodeOrder.get(x.id) ?? -1, p: prob });
        else memItems.push({ i: nodeOrder.get(x.id) ?? -1, p: prob });
      } else seen.set(k, m.id);
    }
    if (list && list.length) untypedMemberChecks.push({ id: x.id, items: list });
  }
  const ownerItems = [], untypedOwnerChecks = [];
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (!OB_OBJ(n) || isGone(n) || n.parent == null) continue;
    const pr = classAt.get(n.parent);
    if (!pr || isGone(pr.x) || pr.kind === 'edge' || OWN_BOXES.includes(pr.x.type)) continue;
    if (!OWNED.includes(n.type) && n.type) continue;
    const prob = sayErr('warning', 'owner-kinds', `nodes[${i}].parent`, [n.id, pr.x.id], `${qAll(n.id)} is owned by ${qAll(pr.x.id)}, ${aKind(OBJECT_TYPE, pr.x)}, not a package`);
    if (OWNED.includes(n.type)) ownerItems.push({ i, p: prob });
    else untypedOwnerChecks.push({ id: n.id, i, p: prob });
  }
  const slotItems = [], untypedSlotChecks = [], queriesByClass = new Map(), instPending = [];
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i]; if (!OB_OBJ(n) || isGone(n)) continue;
    const ms = OB_ARR(n.members), fixedInst = n.type === 'uml.InstanceSpecification', fixedNotInst = !isInstance(n);
    if (n.type === 'uml.Slot') slotItems.push({ i, p: sayErr('error', 'slot-kinds', `nodes[${i}]`, [n.id], `slot ${qAt(n.id)} is a node: a slot belongs to an instance`) });
    if (fixedInst || fixedNotInst) {
      for (let j = 0; j < ms.length; j++) {
        const m = ms[j]; if (!OB_OBJ(m) || isGone(m)) continue;
        if (fixedInst ? m.type !== 'uml.Slot' : m.type === 'uml.Slot') {
          slotItems.push({ i, p: sayErr('error', 'slot-kinds', `nodes[${i}].members[${j}]`, [n.id, m.id], fixedInst ? `${qAt(n.id)} holds ${m.id}, ${aWord((kindWord(m.type) || 'element of no type').toLowerCase())}: an instance holds slots only` : `slot "${elName(m)}" is in ${qAt(n.id)}, which is not an instance`) });
        }
      }
    } else if (ms.length) {
      const list = [];
      for (let j = 0; j < ms.length; j++) {
        const m = ms[j]; if (!OB_OBJ(m) || isGone(m) || m.type === 'uml.Slot') continue;
        list.push({ i, p: sayErr('error', 'slot-kinds', `nodes[${i}].members[${j}]`, [n.id, m.id], `${qAt(n.id)} holds ${m.id}, ${aWord((kindWord(m.type) || 'element of no type').toLowerCase())}: an instance holds slots only`) });
      }
      if (list.length) untypedSlotChecks.push({ id: n.id, items: list });
    }
    const c = OB_PROPS(n).classifier, rawHits = isInstance(n) && OB_HAS(c) ? named.get(String(c)) : null;
    if (!rawHits || !rawHits.length) continue;
    const hits = rawHits.length === 1 ? rawHits : [...new Set(rawHits)];
    if (hits.length !== 1) continue; // no classifier, or one the model does not hold once: types are text (M8)
    let qs = null;
    for (let j = 0; j < ms.length; j++) {
      const m = ms[j]; if (!OB_OBJ(m) || isGone(m) || m.type !== 'uml.Slot') continue;
      if (!qs) { qs = queriesByClass.get(hits[0]); if (!qs) queriesByClass.set(hits[0], qs = new Set()); }
      qs.add(String(m.label));
    }
    if (qs) instPending.push({ i, n, ms, clsId: hits[0] });
  }
  const missingByClass = obResolveMissingAttrs(at, up, ends, queriesByClass), instItems = [];
  for (const { i, n, ms, clsId } of instPending) {
    const miss = missingByClass.get(clsId); if (!miss) continue;
    for (let j = 0; j < ms.length; j++) {
      const m = ms[j];
      if (OB_OBJ(m) && !isGone(m) && m.type === 'uml.Slot' && miss.has(String(m.label))) {
        instItems.push({ i, p: sayErr('warning', 'instance-of', `nodes[${i}].members[${j}]`, [n.id, m.id, clsId], `${qAt(n.id)} is an instance of ${qAt(clsId)}, which has no attribute "${m.label}" (${m.id})`) });
      }
    }
  }
  const nodeItemsFixed = obMergeByIdx(slotItems, instItems), nodeProbsFixed = nodeItemsFixed.map(x => x.p);
  const memberProbsFixed = memItems.map(x => x.p), ownerProbsFixed = ownerItems.map(x => x.p);
  const nodeTextMemo = new Map();
  const textOfNode = i => { let r = nodeTextMemo.get(i); if (!r) nodeTextMemo.set(i, r = obNodeTextProbs(nodes[i], i)); return r; };
  return {
    nodes, edges, viewIdx, at, nodeOrder, classAt, viewTaken, qAt, qAll, isInst, sayErr, topOf,
    modelEdgePath, modelEdgeOrder, objEdgesByFrom, linkEndsModel, ownIdx,
    memItems, untypedMemberChecks, memberProbsFixed,
    ownerItems, untypedOwnerChecks, ownerProbsFixed,
    slotItems, instItems, untypedSlotChecks, nodeProbsFixed,
    textOfNode,
  };
}
const OB_CTX_SEEN = new WeakMap(), OB_NULL_VIEW = Symbol('null-view');
// share model-wide work across a single validate(model) pass over V views while invalidating cleanly on in-place edits or repeat calls
function obCtx(model, view) {
  if (!OB_OBJ(model)) return obBuildModel(model);
  const ns = Array.isArray(model.nodes) ? model.nodes : null, es = Array.isArray(model.edges) ? model.edges : null, vs = Array.isArray(model.views) ? model.views : null;
  const nn = ns ? ns.length : 0, en = es ? es.length : 0, n0 = nn ? ns[0] : undefined, nMid = nn ? ns[nn >> 1] : undefined, nLast = nn ? ns[nn - 1] : undefined;
  const vk = OB_OBJ(view) ? view : OB_NULL_VIEW, c = OB_CTX_SEEN.get(model);
  if (c && c.nodes === ns && c.edges === es && c.views === vs && c.nn === nn && c.en === en && c.n0 === n0 && c.nMid === nMid && c.nLast === nLast && !c.seen.has(vk)) {
    c.seen.add(vk); return c.ctx;
  }
  const ctx = obBuildModel(model);
  OB_CTX_SEEN.set(model, { nodes: ns, edges: es, views: vs, nn, en, n0, nMid, nLast, seen: new Set([vk]), ctx });
  return ctx;
}
function obViewData(ctx, model, view) {
  const isView = OB_OBJ(view), vi = isView ? (ctx.viewIdx.get(view) ?? -1) : -1;
  const shownList = isView ? OB_ARR(view.nodeIds) : [], inView = new Set(shownList), liveInView = new Set(isView ? shownList.filter(id => !ovGone(view, id)) : []);
  const pic = isView ? ownersOn(model, view, {}, ctx.ownIdx) : null;
  const shown = pic ? new Set(pic.ids) : inView, liveShown = pic ? new Set(pic.ids.filter(id => !ovGone(view, id))) : liveInView;
  let lines = [], viewOwnEdges = null, viewOwnMap = null;
  if (isView) {
    const ve = Array.isArray(view.edges) ? view.edges : null;
    if (!ve) {
      for (const f of shown) for (const l of (ctx.objEdgesByFrom.get(f) || [])) if (shown.has(l.to)) lines.push(l);
      lines.sort((a, b) => a.i - b.i);
    } else {
      const seenE = new Set(), localTaken = new Set();
      viewOwnEdges = []; viewOwnMap = new Map();
      for (let j = 0; j < ve.length; j++) {
        const raw = ve[j];
        if (vi >= 0 && OB_OBJ(raw) && typeof raw.id === 'string' && !ctx.viewTaken.has(raw.id) && !localTaken.has(raw.id) && String(raw.type || '').startsWith('uml.')) {
          localTaken.add(raw.id);
          const rec = [raw, `views[${vi}].edges[${j}]`, ctx.edges.length + j];
          viewOwnEdges.push(rec); viewOwnMap.set(raw, rec);
        }
        const e = typeof raw === 'string' ? (ctx.classAt.get(raw) || {}).x : raw;
        if (!OB_OBJ(e) || isGone(e) || typeof e.id !== 'string' || seenE.has(e)) continue;
        seenE.add(e);
        const from = ctx.topOf(e.from), to = ctx.topOf(e.to);
        if (shown.has(from) && shown.has(to) && !(from === to && e.from !== e.to)) lines.push({ e, from, to });
      }
    }
  }
  const drawn = lines.filter(({ from, to }) => !holdsLine(pic, from, to));
  return { view, isView, vi, inView, liveInView, pic, shown, liveShown, lines, drawn, viewOwnEdges, viewOwnMap };
}
function obMemberNamesCtx(ctx, vd) {
  if (!ctx.untypedMemberChecks.length) return ctx.memberProbsFixed;
  const extra = [];
  for (const u of ctx.untypedMemberChecks) if (vd.liveInView.has(u.id)) extra.push(...u.items);
  return extra.length ? obMergeByIdx(ctx.memItems, extra).map(x => x.p) : ctx.memberProbsFixed;
}
function obTextProblemsCtx(ctx, vd) {
  if (!vd.isView) return [];
  const { pic, drawn, viewOwnMap } = vd, out = [], seenN = new Set(), nodeIdxs = [];
  for (const id of pic.ids) {
    if (pic.open.has(id) || seenN.has(id) || ovGone(vd.view, id)) continue;
    seenN.add(id);
    const i = ctx.nodeOrder.get(id);
    if (i !== undefined) nodeIdxs.push(i);
  }
  nodeIdxs.sort((a, b) => a - b);
  for (const i of nodeIdxs) out.push(...ctx.textOfNode(i));
  const drawnEdges = [], seenE = new Set();
  for (const { e } of drawn) {
    if ((e.type !== 'uml.Link' && e.type !== 'uml.Association') || seenE.has(e) || lineRemoved(vd.view, e)) continue;
    seenE.add(e);
    const mp = ctx.modelEdgePath.get(e);
    if (mp !== undefined) drawnEdges.push({ e, path: mp, order: ctx.modelEdgeOrder.get(e) });
    else { const own = viewOwnMap && viewOwnMap.get(e); if (own) drawnEdges.push({ e, path: own[1], order: own[2] }); }
  }
  drawnEdges.sort((a, b) => a.order - b.order);
  for (const { e, path } of drawnEdges) {
    if (e.type === 'uml.Link') out.push(...propTextProblems(e, path, ['association']));
    const E = OB_PROPS(e).ends;
    if (OB_OBJ(E)) ['from', 'to'].forEach(w => { const r = labelProblem(E[w], `${path}.props.ends.${w}`, 'role'); if (r) out.push(r); });
  }
  return out;
}
function obProblemsCtx(ctx, vd) {
  let nodeProbs = ctx.nodeProbsFixed;
  if (ctx.untypedSlotChecks.length) {
    const extra = [];
    for (const u of ctx.untypedSlotChecks) if (vd.liveShown.has(u.id)) extra.push(...u.items);
    if (extra.length) nodeProbs = obMergeByIdx(obMergeByIdx(ctx.slotItems, extra), ctx.instItems).map(x => x.p);
  }
  let linkProbs = ctx.linkEndsModel;
  if (vd.viewOwnEdges && vd.viewOwnEdges.length) {
    const extra = [];
    for (const [e, path] of vd.viewOwnEdges) if (!isGone(e) && e.type === 'uml.Link' && !(ctx.isInst(e.from) && ctx.isInst(e.to))) {
      extra.push(ctx.sayErr('error', 'link-ends', path, [e.id, e.from, e.to], `${e.id} runs from ${ctx.qAt(e.from)} to ${ctx.qAt(e.to)}: a link joins two instance specifications`));
    }
    if (extra.length) linkProbs = [...ctx.linkEndsModel, ...extra];
  }
  let commentProbs = [];
  if (vd.isView) {
    const clLines = [], seenC = new Set();
    for (const { e } of vd.drawn) {
      if (e.type !== 'uml.CommentLink' || seenC.has(e) || lineRemoved(vd.view, e)) continue;
      seenC.add(e);
      const mp = ctx.modelEdgePath.get(e);
      if (mp !== undefined) clLines.push([e, mp, ctx.modelEdgeOrder.get(e)]);
      else { const own = vd.viewOwnMap && vd.viewOwnMap.get(e); if (own) clLines.push([e, own[1], own[2]]); }
    }
    if (clLines.length) {
      clLines.sort((a, b) => a[2] - b[2]);
      commentProbs = commentLinkProblems(clLines, id => { const x = ctx.at.get(id); return x && !isGone(x) ? x.type : undefined; }, ctx.qAt);
    }
  }
  return [...nodeProbs, ...linkProbs, ...commentProbs];
}
function obOwnerProblemsCtx(ctx, vd, view) {
  let out = ctx.ownerProbsFixed;
  if (ctx.untypedOwnerChecks.length) {
    const extra = [];
    for (const u of ctx.untypedOwnerChecks) if (vd.liveInView.has(u.id)) extra.push(u);
    if (extra.length) out = obMergeByIdx(ctx.ownerItems, extra).map(x => x.p);
  }
  if (!vd.isView) return out;
  const lineProbs = [];
  for (const { e, from, to } of vd.lines) if (!lineRemoved(view, e) && holdsLine(vd.pic, from, to)) lineProbs.push(lineInside(view, vd.vi, e, from, to, ctx.qAll));
  const boxProbs = OB_ARR(view.containers).length ? [ctx.sayErr('warning', 'own-boxes', `views[${vd.vi}].containers`, [view.id], `view ${jsonText(view.id)} draws its packages as boxes; its own containers are ignored`)] : [];
  return [...out, ...lineProbs, ...boxProbs];
}
function objectProblems(model, view) {
  const ctx = obCtx(model, view), vd = obViewData(ctx, model, view);
  return obProblemsCtx(ctx, vd);
}
function obValidate(model, view) {
  const ctx = obCtx(model, view), vd = obViewData(ctx, model, view);
  return [...obMemberNamesCtx(ctx, vd), ...obTextProblemsCtx(ctx, vd), ...obProblemsCtx(ctx, vd), ...obOwnerProblemsCtx(ctx, vd, view)];
}

/* ---- describe(): the view in words, each box then what it holds: "Instance specification order1042 : Order, 2 slots:
   status = placed, total = 34.00 EUR; linked to line1 : OrderLine (lines)" ---- */
function objectDescribe(model, viewId) {
  const v = OB_ARR(model && model.views).find(x => OB_OBJ(x) && x.id === viewId); if (!v) throw new Error(`umlimator: no view ${jsonText(viewId)}`);
  const { at, pic, lines: all } = drawnLines(model, v, OBJECT_LINES), lines = all.filter(({ from, to }) => !holdsLine(pic, from, to));
  const nm = id => { const x = at.get(id).x; return x.type === 'uml.Comment' ? elName(x) : isInstance(x) ? headOf(x, pic.name(id)) : pic.name(id); };
  const k = (n, w) => `${n} ${n === 1 ? w : w + 's'}`;
  const out = [`${labelOr(v.title, v.id)}: an object diagram of ${k(pic.ids.length, 'element')} and ${k(lines.length, 'line')}.`];
  const byNode = new Map(), pushNode = (id, l) => { let a = byNode.get(id); if (!a) byNode.set(id, a = []); a.push(l); };
  for (const l of lines) {
    pushNode(l.from, l);
    if (l.to !== l.from && (l.e.type === 'uml.Link' || l.e.type === 'uml.Association')) pushNode(l.to, l);
  }
  readingOrder(pic).forEach(id => { const x = at.get(id).x, said = [], slots = isInstance(x) ? slotsOf(x).map(printSlot) : [];
    (byNode.get(id) || []).forEach(({ e, from: f, to: t }) => {
      if (e.type === 'uml.CommentLink') { const l = linkText(e); if (f === id) said.push(`about ${nm(t)}${l ? ` ("${l}")` : ''}`); return; } // its drawn text too, as the class view says it (audit 22)
      if (f !== id && (t !== id || e.type !== 'uml.Link' && e.type !== 'uml.Association')) return; const far = f === id ? 'to' : 'from', r = roleOf(e, far), l = linkText(e);
      // a link is "linked to"; a kind the view lists that it does not draw as its own (the outline's Show), by the class view's
      // verb ("depends on", "a kind of"), else a line, as its accessible name says it (audit 26)
      const verb = e.type === 'uml.Link' ? 'linked to' : e.type === 'uml.Association' ? 'associated with' : lineVerb(e) || 'a line to';
      said.push(`${verb} ${nm(far === 'to' ? t : f)}${r ? ` (${r})` : ''}${l ? ` ("${l}")` : ''}`); });
    out.push(obNodeName(x, pic) + (slots.length ? ': ' + slots.join(', ') : '') + (said.length ? '; ' + said.join('; ') : '') + '.'); });
  return out.join('\n');
}

/* rename (F2): an instance's name alone (an element of no UML kind is one, audit 29), so a drawn ` : Classifier` (an anonymous one opens with `: Classifier`) is taken off;
   a link's label alone, so its drawn «stereotypes» are, and its association it draws with no label. Other nodes, slots and classifier members enforce class/member name rules */
function obSlotClash(model, id, text) {
  const nm = text == null ? '' : String(text).trim();
  const r = nm ? classIndex(OB_OBJ(model) ? model : {}).get(id) : null;
  return r && r.kind === 'member' && isInstance(r.owner) ? memberClash(r.owner, r.x, { ...r.x, label: nm }, OB_SLOTS_ONCE) : null;
}
function obRename(model, view, id, text) {
  const node = OB_ARR(model && model.nodes).find(y => OB_OBJ(y) && y.id === id), x = node || lineIn(model, view, id), c = x && OB_PROPS(x).classifier;
  let t = String(text ?? '').trim();
  if (node && isInstance(node)) { if (OB_HAS(c) && (t === ': ' + c || t.endsWith(' : ' + c))) t = t.slice(0, -String(c).length - 2).trim(); }
  else if (x && x.type === 'uml.Link') {
    const st = obStereo(x).map(s => `«${s}»`).join(' '), as = OB_PROPS(x).association;
    if (st && (t === st || t.startsWith(st + ' '))) t = t.slice(st.length).trim();
    if (OB_HAS(as) && t === String(as).trim()) t = '';
  }
  else return obSlotClash(model, id, text) ?? classRename(model, view, id, text);
  return t === String(x.label ?? '') ? [] : [{ op: 'set', id, path: 'label', value: t || undefined }];
}
function obField(model, view, id, path, value) {
  if ((Array.isArray(path) ? path.join('.') : String(path)) !== 'label') return null;
  return obSlotClash(model, id, value) ?? classNameField(model, view, id, path, value);
}

/* connect: a link joins two instances (an element of no UML kind is one, as drawn and as link-ends judges it); else refused on
   the hint line, in link-ends' words, as the class and package views refuse a line their rules call an error (audit 40). Null:
   the default */
function obConnect(model, view, from, to, at, line) {
  if (OB_OBJ(line) && line.type === 'uml.CommentLink') return commentConnect(model, view, from, to, line); // from the comment (audit 45)
  if (!OB_OBJ(line) || line.type !== 'uml.Link') return null;
  const by = new Map(); OB_ARR(model && model.nodes).forEach(n => { if (OB_OBJ(n) && typeof n.id === 'string' && !by.has(n.id)) by.set(n.id, n); });
  const inst = id => by.has(id) && isInstance(by.get(id));
  return inst(from) && inst(to) ? null : { error: 'A link joins two instance specifications' };
}

/* ---- the type ---- */
const OB_STEREO = { key: 'stereotypes', label: 'Stereotypes', kind: 'list' };
const obRole = w => ({ key: `ends.${w}.role`, path: ['ends', w, 'role'], label: `${w === 'from' ? 'From' : 'To'} role`, kind: 'text' });
const obNodeIdx = umlModelMemo(model => {
  const byId = new Map();
  for (const n of OB_ARR(model && model.nodes)) if (OB_OBJ(n) && !Number.isNaN(n.id) && !byId.has(n.id)) byId.set(n.id, n);
  return byId;
});
const obEdgeIdx = umlViewMemo((model, view) => {
  const byId = new Map();
  for (const e of OB_ARR(model && model.edges)) if (OB_OBJ(e) && !Number.isNaN(e.id) && !byId.has(e.id)) byId.set(e.id, e);
  for (const e of OB_ARR(view && view.edges)) if (OB_OBJ(e) && !Number.isNaN(e.id) && !byId.has(e.id)) byId.set(e.id, e);
  return byId;
});
const OBJECT_TYPE = registerDiagramType('uml.object', {
  untyped: 'Instance specification', // an element of no type (or ""): an instance, as named (audit 30)
  untypedAs: x => (isInstance(x) ? 'uml.InstanceSpecification' : null), // and of no UML kind: edited as an instance, its Classifier field (audit 30)
  title: 'object diagram',
  elements: [{ type: 'uml.InstanceSpecification', label: 'Instance' }, { type: 'uml.Comment', label: 'Comment' }],
  lines: [{ type: 'uml.Link', label: 'Link' }, { type: 'uml.CommentLink', label: 'Comment link' }],
  props: { 'uml.InstanceSpecification': [{ key: 'classifier', label: 'Classifier', kind: 'text' }, OB_STEREO], 'uml.Package': [OB_STEREO],
    'uml.Link': [{ key: 'association', label: 'Association', kind: 'text' }, obRole('from'), obRole('to'), OB_STEREO], 'uml.CommentLink': [] },
  layout: objectGeo,
  boxes: (model, view) => ownersOn(model, view).boxes,
  owners: classOwners, // the class view's: no package holding a classifier or package of its name (audit 77)
  ownerRequired: PROFILE_OWNED,
  // a slot is a member row, `feature = value` (§9.2); a comment and a package hold none
  member: { print: m => (m.type === 'uml.Slot' ? printSlot(m) : printMember(m)), edit: slotEdit, add: (text, owner) => { const r = parseSlot(text); return r.error ? r : memberClash(owner, {}, r, OB_SLOTS_ONCE) || r; }, holds: n => isInstance(n) }, // and an element of no UML kind, drawn as an instance (audit 29)
  validate: obValidate,
  rules: { 'member-names': RULES['member-names'], multiplicity: RULES.multiplicity, ...OBJECT_RULES, ...OWNER_RULES }, // of the class rules, member-names (two slots for one feature, §9.3) and a drawn classifier's multiplicity (audit 45)
  describe: objectDescribe,
  // the PDF's Kind: an element of no UML kind is drawn and named an instance specification (audit 28); null: the type's word
  word: (model, id) => { const x = obNodeIdx(model).get(id); return x && isInstance(x) ? 'Instance specification' : null; },
  // the PDF's Members: what the box draws, an instance's slots, a classifier's compartments (audit 30); null: its members
  rows: (model, view, id) => { const x = obNodeIdx(model).get(id); if (!x || x.type === 'uml.Comment' || OWN_BOXES.includes(x.type)) return null;
    return isInstance(x) ? slotsOf(x).map(printSlot) : classifierBoxes(x).flatMap(c => c.members.map(rowMember)); },
  // a link's text as drawn, for the PDF's Lines table: its «stereotypes» and its name, else its association's (audit 21)
  text: (model, view, id) => { const e = obEdgeIdx(model, view).get(id); return e && e.type === 'uml.Link' ? linkText(e) || null : null; },
  edits: { rename: obRename, connect: obConnect, field: obField, owner: classOwner },
});

export { OBJECT_TYPE, OBJECT_RULES, obRename, obConnect, obField, parseSlot, printSlot, slotEdit, objectProblems, objectDescribe };
