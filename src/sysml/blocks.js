import { aWord, kindWord, registerDiagramType } from '../core/registry.js';
import { CLASS_DEF, RULES, classAdd, classNameField, classOwner, classOwners, classProblems, classRename, closesCycle, commentConnect, drawnLines, lineLabel, lineName, parseMember, printMember, rowMember, typeGeo, umlModelMemo, umlViewMemo } from '../uml/class.js';
import { OWNER_RULES, PROFILE_OWNED, holdsLine, ownerProblems, ownersOn, readingOrder } from '../uml/owners.js';
import { SYS_FRAME, SYS_FRAME_EMPTY, SYS_FRAME_RENAME, SYS_PARTS, SYS_ROLES, SYS_CLASH, SYS_FIELD, SYS_TABLE, SYS_TEXT_PROBLEMS } from './sysml.js';
import { isGone, usedIds, jsonText, labelOr, elName } from '../core/model.js';
import { apply } from '../core/apply.js';

/* ---------- the block definition diagram, sysml.block-definition (work package M3.3, notes/milestone-3.md §7) ----------
   Blocks, interface blocks, constraint blocks and value types drawn by the classifier with «block», «interfaceBlock»,
   «constraintBlock» or «valueType» over the name and SysML's named compartments (parts, references, values, constraints,
   operations, ports, flow properties, parameters; a value type's unit and quantity kind), each titled; packages as boxes and
   comments, as the class type draws them; the class type's lines. Every node in the frame (§5): a box of the layout, which is
   the package subject's own box when the view names one. Laid out by the class type's look (typeGeo, src/uml/class.js) with
   this file's node builder, down by default, repair and reroute off. Top-level names carry BD_ or bd (one scope in
   lib/umlimator-all.js). Only lib/umlimator-all.js holds this file. */

const BD_OBJ = x => x !== null && typeof x === 'object' && !Array.isArray(x), BD_ARR = x => (Array.isArray(x) ? x : []);
const BD_HAS = x => x != null && x !== '', BD_PROPS = x => (BD_OBJ(x && x.props) ? x.props : {});
const BD_CLS = ['sysml.Block', 'sysml.InterfaceBlock', 'sysml.ConstraintBlock', 'sysml.ValueType']; // the classifiers drawn here
const BD_WORD = kindWord; // 'sysml.InterfaceBlock': "Interface block"; of no notation, as written (registry.js, audit 30)
// an element's kind in a message, lower case: of no type (or ""), "class", as the view draws and names it (untyped), not '' (audit 31)
const bdKind = x => BD_WORD((x && x.type) || 'uml.Class').toLowerCase();
const BD_PRIM = ['Real', 'Integer', 'Boolean', 'String'];

/* ---- the compartments (§7.1): [name, one, member type], each owner's own in its order, then any other it holds ---- */
const BD_COMPS = [['parts', 'part', 'sysml.PartProperty'], ['references', 'reference', 'sysml.ReferenceProperty'], ['values', 'value', 'sysml.ValueProperty'],
  ['constraints', 'constraint', 'sysml.ConstraintProperty'], ['operations', 'operation', 'uml.Operation'], ['ports', 'port', 'sysml.Port'],
  ['flow properties', 'flow property', 'sysml.FlowProperty'], ['parameters', 'parameter', 'sysml.ConstraintParameter'], ['other members', 'other member', null]];
const BD_KNOWN = new Set(BD_COMPS.map(c => c[2]).filter(Boolean)); // the last compartment holds members of any other type, which member-kinds refuses
const BD_ORDER = { 'sysml.Block': [0, 1, 2, 3, 4, 5, 6], 'sysml.InterfaceBlock': [6, 5, 4], 'sysml.ConstraintBlock': [3, 7], 'sysml.ValueType': [] };
const BD_KIND = { proxy: '«proxy» ', full: '«full» ' };
// a member's row as drawn: the classifier prints `name: Type [mult] = default`; a port's kind and a flow property's direction go before its name
const bdRow = m => { const p = BD_PROPS(m);
  return m.type === 'sysml.Port' && Object.hasOwn(BD_KIND, p.kind) ? { ...m, label: BD_KIND[p.kind] + (m.label ?? '') }
    : m.type === 'sysml.FlowProperty' && BD_HAS(p.direction) ? { ...m, label: `${p.direction} ${m.label ?? ''}` } : m; };
// a node's compartments, the empty ones left out: a value type's `unit = Wh` and `quantityKind = energy` (quantity), a constraint
// block's expression in braces over its constraint properties
function bdComps(n) {
  const p = BD_PROPS(n), ms = BD_ARR(n.members).filter(BD_OBJ), own = BD_ORDER[n.type] || [];
  const out = [...own, ...BD_COMPS.map((_, i) => i).filter(i => !own.includes(i))].map(i => ({ name: BD_COMPS[i][0], title: true, members: ms.filter(m => (BD_COMPS[i][2] ? m.type === BD_COMPS[i][2] : !BD_KNOWN.has(m.type))).map(bdRow) }));
  if (n.type === 'sysml.ConstraintBlock' && BD_HAS(p.constraint)) out[0].members.unshift({ type: 'uml.Property', label: `{${p.constraint}}` });
  const q = n.type === 'sysml.ValueType' ? ['unit', 'quantityKind'].filter(k => BD_HAS(p[k])).map(k => ({ type: 'uml.Property', label: `${k} = ${p[k]}` })) : [];
  return [{ name: 'quantity', title: true, members: q }, ...out].filter(c => c.members.length);
}
// its accessible name (§13): "Block EBike, 4 parts, 1 reference, 1 constraint"; "Value type Energy, unit = Wh, quantityKind =
// energy"; "Constraint block RangeEquation, {range = energy / consumption}, 3 parameters". Stored stereotypes but the implied
// one in brackets
function bdName(n, drawn) {
  const imp = SYS_TABLE[n.type].st, st = BD_ARR(BD_PROPS(n).stereotypes).filter(BD_HAS).map(String).filter(s => s !== imp);
  const says = bdComps(n).flatMap(c => { const k = c.members.filter(m => m.id != null).length, one = (BD_COMPS.find(x => x[0] === c.name) || [])[1];
    return [...c.members.filter(m => m.id == null).map(m => m.label), ...(k ? [`${k} ${k === 1 ? one : c.name}`] : [])]; });
  return [`${BD_WORD(n.type)} ${drawn}${st.length ? ` (${st.join(', ')})` : ''}`, ...says].join(', ');
}
// the class look's node, made SysML's: the keyword first, the compartments, the name (ariaOwn: the classifier's own counts members)
function bdNode(d, n, model, pic) {
  if (!BD_CLS.includes(n.type)) return d;
  const imp = SYS_TABLE[n.type].st, aria = bdName(n, pic.name(n.id));
  return { ...d, stereotypes: [imp, ...d.stereotypes.filter(s => s !== imp)], compartments: bdComps(n), aria, ariaOwn: aria };
}

/* ---- the view (§5.1, §7.1): its frame, a box holding every node; a package subject is the frame, so it is no box of its own
   and what it owns is laid out in the frame. { v: the view without the subject, pic, frame, boxes: the frame, then the
   packages' boxes, the outermost in the frame } ---- */
function bdPic(model, view) {
  const f0 = SYS_FRAME(model, view, []), v = { ...view, nodeIds: BD_ARR(view.nodeIds).filter(id => id !== f0.id) }, pic = ownersOn(model, v);
  const frame = { ...f0, nodeIds: pic.holds(null).filter(id => !pic.open.has(id)) };
  return { v, pic, frame, boxes: [frame, ...pic.boxes.map(b => (b.parent == null ? { ...b, parent: frame.id } : b))] };
}
const BD_LOOK = { members: true, own: null, word: 'block definition diagram', node: bdNode };
function bdGeo({ model, view, pos, memo }) {
  const { v, pic, frame, boxes } = bdPic(model, view);
  const g = typeGeo({ ...BD_LOOK, dg: { repair: false, reroute: false, containers: boxes } })({ model, view: { ...v, direction: v.direction || 'down' }, pos, memo });
  return { ...g, order: [frame.id, ...readingOrder(pic), ...g.edges.map(e => e.id)] }; // a new object: what typeGeo returned is not edited
}

/* ---- validators (§7.3). Each problem: { level, rule, path, message, ids } ---- */
const BD_RULES = {
  'part-type': 'a part or reference property\'s type, when it names an element, names a block',
  'value-type': 'a value property\'s type, when it names an element, names a value type (Real, Integer, Boolean and String are fine)',
  'constraint-type': 'a constraint property\'s type names a constraint block',
  'flow-direction': 'a flow property\'s direction is in, out or inout',
  'port-kind': 'a port\'s kind is proxy, full or none; a proxy port is typed by an interface block, a full port is not',
  'member-kinds': 'a block holds parts, references, values, constraint properties, operations, ports and flow properties; a constraint block only parameters and constraint properties; an interface block only flow properties, proxy ports and operations; a value type only values and operations; a parameter is held by a constraint block',
  'general-kinds': 'a generalization with a block, interface block, constraint block or value type at an end joins two of one kind',
  'part-agrees': 'a composite association\'s part end and the part property of its role have one type and one multiplicity',
  'part-unlisted': 'a composite association\'s part end names, by its role, a part (or, to a constraint block, a constraint) property of the whole',
};
// what an owner may hold (member-kinds, and a member row typed in the panel)
const BD_HOLD = { 'sysml.ConstraintBlock': m => ['sysml.ConstraintParameter', 'sysml.ConstraintProperty'].includes(m.type),
  'sysml.InterfaceBlock': m => m.type === 'sysml.FlowProperty' || m.type === 'uml.Operation' || (m.type === 'sysml.Port' && BD_PROPS(m).kind === 'proxy'),
  'sysml.ValueType': m => m.type === 'sysml.ValueProperty' || m.type === 'uml.Operation',
  'sysml.Block': m => BD_KNOWN.has(m.type) && m.type !== 'sysml.ConstraintParameter' };
const bdHolds = (owner, m) => (Object.hasOwn(BD_HOLD, owner) ? BD_HOLD[owner](m) : m.type !== 'sysml.ConstraintParameter');
const BD_MWORD = { __proto__: null, 'sysml.PartProperty': 'part', 'sysml.ReferenceProperty': 'reference', 'sysml.ValueProperty': 'value', 'sysml.ConstraintProperty': 'constraint property',
  'sysml.FlowProperty': 'flow property', 'sysml.ConstraintParameter': 'parameter', 'sysml.Port': 'port', 'uml.Operation': 'operation' };
const bdMWord = m => (m.type === 'sysml.Port' && Object.hasOwn(BD_KIND, BD_PROPS(m).kind) ? BD_PROPS(m).kind + ' port' : BD_MWORD[m.type] || BD_WORD(m.type).toLowerCase());
// the types of the nodes a type name names by label (else id, as drawn), its ~ (conjugation) left off; none: undefined
function bdLabels(model, live = false) {
  const by = new Map(); BD_ARR(model && model.nodes).forEach(n => { if (BD_OBJ(n) && (!live || !isGone(n)) && labelOr(n.label, n.id) != null) { const k = elName(n); if (!by.has(k)) by.set(k, []); by.get(k).push(n.type); } });
  return t => (BD_HAS(t) ? by.get(String(t).replace(/^~\s*/, '')) : undefined);
}
function bdProblems(model, view) {
  const out = [], nodes = BD_ARR(model && model.nodes), at = new Map(), named = bdLabels(model, true);
  nodes.forEach(n => { if (BD_OBJ(n) && !isGone(n) && typeof n.id === 'string' && !at.has(n.id)) at.set(n.id, n); });
  const q = x => JSON.stringify(elName(x)), say = (rule, path, ids, msg, level = 'error') => out.push({ level, rule, path, ids: ids.filter(x => x != null), message: `${rule}: ${msg}` });
  const is = ts => (ts ? ts.map(t => BD_WORD(t).toLowerCase()).join(' and ') : 'nothing');
  const aIs = ts => aWord(is(ts)); // "an enumeration", "a block", "a use case" (audit 32: "an use case")
  nodes.forEach((n, i) => { if (!BD_OBJ(n) || isGone(n)) return; const seen = new Map();
    BD_ARR(n.members).forEach((m, j) => { if (!BD_OBJ(m) || isGone(m)) return;
      const path = `nodes[${i}].members[${j}]`, p = BD_PROPS(m), T = named(p.valueType), of = `${q(n)}.${elName(m)}`, ids = [n.id, m.id], typed = `typed by ${jsonText(String(p.valueType))}`;
      // member-names on a SysML classifier, as classProblems judges a uml one's (it walks uml.* nodes only): an operation by its parameters' types too
      const k = m.type === 'uml.Operation' ? `${m.label}(${BD_ARR(p.parameters).map(a => (BD_OBJ(a) ? a.valueType ?? '' : '')).join(',')})` : `${m.label}`;
      if (BD_CLS.includes(n.type) && BD_HAS(m.label)) { if (seen.has(k)) say('member-names', path, [n.id, seen.get(k), m.id], `${q(n)} has two members named "${m.label}" (${seen.get(k)}, ${m.id})`); else seen.set(k, m.id); }
      if ((m.type === 'sysml.PartProperty' || m.type === 'sysml.ReferenceProperty') && T && !T.includes('sysml.Block')) say('part-type', path, ids, `${bdMWord(m)} ${of} is ${typed}, ${aIs(T)}, not a block`, 'warning');
      if (m.type === 'sysml.ValueProperty' && T && !T.includes('sysml.ValueType') && !BD_PRIM.includes(String(p.valueType))) say('value-type', path, ids, `value ${of} is ${typed}, ${aIs(T)}, not a value type`, 'warning');
      // a type name that names nothing (its constraint block deleted, as a part's block may be): a warning (audit 18)
      if (m.type === 'sysml.ConstraintProperty' && !(T && T.includes('sysml.ConstraintBlock'))) say('constraint-type', path, ids, `constraint property ${of} is ${BD_HAS(p.valueType) ? `${typed}, ${T ? aIs(T) : 'which names nothing'}` : 'typed by nothing'}, not a constraint block`, BD_HAS(p.valueType) && !T ? 'warning' : 'error');
      if (m.type === 'sysml.FlowProperty' && !['in', 'out', 'inout'].includes(p.direction)) say('flow-direction', path, ids, (p.direction == null ? `flow property ${of} has no direction: give it in, out or inout` : `flow property ${of} has direction ${jsonText(p.direction)}, not in, out or inout`));
      if (m.type === 'sysml.Port') { const ib = T && T.includes('sysml.InterfaceBlock');
        if (BD_HAS(p.kind) && !Object.hasOwn(BD_KIND, p.kind)) say('port-kind', path, ids, `port ${of} has kind ${jsonText(p.kind)}, not proxy or full`);
        // a type name that names nothing (its interface block deleted, or not made yet): a warning, as constraint-type's (audit 52)
        else if (p.kind === 'proxy' && !ib) say('port-kind', path, ids, `proxy port ${of} is ${BD_HAS(p.valueType) ? `${typed}${T ? '' : ', which names nothing'}, not an interface block` : 'typed by nothing: a proxy port is typed by an interface block'}`, BD_HAS(p.valueType) && !T ? 'warning' : 'error');
        else if (p.kind === 'full' && ib) say('port-kind', path, ids, `full port ${of} is ${typed}, an interface block`); }
      if ((String(m.type).startsWith('sysml.') || BD_CLS.includes(n.type)) && !bdHolds(n.type, m)) say('member-kinds', path, ids, `${bdKind(n)} ${q(n)} holds ${bdMWord(m)} ${q(m)}, which it may not`); }); });
  // the model's lines, and the view's own (view.edges objects, drawn as the model's are) at their own paths; one a model line's
  // id (or an earlier own line's) takes is that one (audit 23)
  const lines = BD_ARR(model && model.edges).map((e, i) => [e, `edges[${i}]`]), taken = new Set(lines.filter(([e]) => BD_OBJ(e)).map(([e]) => e.id)), vi = BD_OBJ(view) ? BD_ARR(model && model.views).indexOf(view) : -1;
  if (vi >= 0) BD_ARR(view.edges).forEach((e, j) => { if (BD_OBJ(e) && typeof e.id === 'string' && !taken.has(e.id)) { taken.add(e.id); lines.push([e, `views[${vi}].edges[${j}]`]); } });
  lines.forEach(([e, path]) => { if (!BD_OBJ(e) || isGone(e)) return; const a = at.get(e.from), b = at.get(e.to);
    if (e.type === 'uml.Generalization' && a && b && (BD_CLS.includes(a.type) || BD_CLS.includes(b.type)) && a.type !== b.type)
      say('general-kinds', path, [e.id, a.id, b.id], `${bdKind(a)} ${q(a)} specializes ${bdKind(b)} ${q(b)} (${e.id})`);
    if (e.type !== 'uml.Association') return;
    const E = BD_OBJ(BD_PROPS(e).ends) ? BD_PROPS(e).ends : {}, end = w => (BD_OBJ(E[w]) ? E[w] : {});
    [['from', 'to'], ['to', 'from']].forEach(([w, f]) => { const whole = at.get(e[w]), far = at.get(e[f]), role = end(f).role;
      if (end(w).aggregation !== 'composite' || !whole || !BD_CLS.includes(whole.type)) return;
      const part = BD_HAS(role) ? BD_ARR(whole.members).find(m => BD_OBJ(m) && !isGone(m) && (m.type === 'sysml.PartProperty' || m.type === 'sysml.ConstraintProperty') && m.label === role) : null;
      if (!part) return say('part-unlisted', `${path}.props.ends.${f}`, [e.id, whole.id], `${e.id}'s part end ${BD_HAS(role) ? `${jsonText(role)} names no part of ${q(whole)}` : `has no role: it names no part of ${q(whole)}`}, so no internal block view of it shows the part`, 'warning');
      const pp = BD_PROPS(part), ty = far ? elName(far) : null, pm = String(pp.multiplicity ?? '1'), em = String(end(f).multiplicity ?? '1');
      if ((ty != null && pp.valueType !== ty) || pm !== em) say('part-agrees', `${path}.props.ends.${f}`, [e.id, part.id],
        `${e.id}'s part end (${ty ?? '?'} [${em}]) and part ${q(whole)}.${role} (${pp.valueType ?? '?'} [${pm}]) differ`, 'warning'); }); });
  return out;
}

/* ---- describe(), the PDF's rows and words, a line's text (§13) ---- */
function bdSaid(model, pic, id) {
  const b = pic.boxes.find(x => x.id === id); if (b) return b.aria;
  const x = pic.at.get(id), nm = pic.name(id);
  return x.type === 'uml.Comment' ? 'Comment: ' + elName(x) : BD_CLS.includes(x.type) ? bdName(x, nm) : `${BD_WORD(x.type || 'uml.Class')} ${nm}${x.type === 'uml.Package' ? ' (closed)' : ''}`;
}
function bdDescribe(model, viewId) {
  const view = BD_ARR(model && model.views).find(x => BD_OBJ(x) && x.id === viewId); if (!view) throw new Error(`umlimator: no view ${jsonText(viewId)}`);
  const { v, pic, frame } = bdPic(model, view), { at, lines: all } = drawnLines(model, v, null), lines = all.filter(({ from, to }) => !holdsLine(pic, from, to)), ids = readingOrder(pic);
  const pl = (k, w) => `${k} ${k === 1 ? w : w + 's'}`;
  return [`${labelOr(view.title, view.id)}: a block definition diagram of ${pl(ids.length, 'element')} and ${pl(lines.length, 'line')}.`, frame.aria + '.',
    ...ids.map(id => bdSaid(model, pic, id) + '.'), ...lines.map(({ e }) => lineName(e, at, pic) + '.')].join('\n');
}
const bdNodeIdx = umlModelMemo(model => {
  const m = new Map();
  for (const n of BD_ARR(model && model.nodes)) if (BD_OBJ(n) && !m.has(n.id)) m.set(n.id, n);
  return m;
});
const bdNodeOf = (model, id) => bdNodeIdx(model).get(id);
// a node's rows: each compartment's, as drawn, after its name ("parts: battery: Battery [1]")
const bdRows = n => bdComps(n).flatMap(c => c.members.map(m => `${c.name}: ${m.id == null ? m.label : rowMember({ ...m, type: m.type === 'uml.Operation' ? m.type : 'uml.Property' })}`));
const bdEdgeIdx = umlViewMemo((model, view) => {
  const m = new Map();
  for (const e of BD_ARR(model && model.edges)) if (BD_OBJ(e) && !m.has(e.id)) m.set(e.id, e);
  for (const e of BD_ARR(BD_OBJ(view) ? view.edges : null)) if (BD_OBJ(e) && !m.has(e.id)) m.set(e.id, e);
  return m;
});
// a line's text: its label, then each end's role and multiplicity
function bdText(model, view, id) {
  const e = bdEdgeIdx(model, view).get(id); if (!e) return null; // the view's own line too (audit 23)
  const E = BD_OBJ(BD_PROPS(e).ends) ? BD_PROPS(e).ends : {}, end = w => { const x = BD_OBJ(E[w]) ? E[w] : {}; return [x.role, BD_HAS(x.multiplicity) ? `[${x.multiplicity}]` : ''].filter(BD_HAS).join(' '); };
  return [lineLabel(e), ...(e.type === 'uml.Association' ? ['from', 'to'].map(end) : [])].filter(BD_HAS).join(' · ') || null;
}

/* ---- members as text (§7.4): a keyword picks the kind (part, ref, value, constraint, port, proxy port, full port, param, in,
   out, inout), then the class type's member syntax; with none, the type picks it (a block's name a part, a constraint block's
   a constraint property, else a value; brackets an operation). Printed back with the keyword: print(parse(x)) is stable ---- */
const BD_KEYS = [['proxy port', 'sysml.Port', { kind: 'proxy' }], ['full port', 'sysml.Port', { kind: 'full' }], ['port', 'sysml.Port'], ['part', 'sysml.PartProperty'],
  ['ref', 'sysml.ReferenceProperty'], ['value', 'sysml.ValueProperty'], ['constraint', 'sysml.ConstraintProperty'], ['param', 'sysml.ConstraintParameter'],
  ['inout', 'sysml.FlowProperty', { direction: 'inout' }], ['in', 'sysml.FlowProperty', { direction: 'in' }], ['out', 'sysml.FlowProperty', { direction: 'out' }]]
  .map(([w, type, props = {}]) => ({ re: new RegExp(`^${w.replace(' ', '\\s+')}\\s+(?=[^\\s:])`), w, type, props }));
const BD_WORDS = { __proto__: null, 'sysml.PartProperty': 'part', 'sysml.ReferenceProperty': 'ref', 'sysml.ValueProperty': 'value', 'sysml.ConstraintProperty': 'constraint', 'sysml.ConstraintParameter': 'param' };
// text, owner (the node, or none) and model (or none: no name picks a kind) -> { type, label, props } or { error }
function bdParse(text, owner, model) {
  const s = String(text ?? '').trim(), k = BD_KEYS.find(x => x.re.test(s));
  const r = parseMember(k ? s.replace(k.re, '') : s, k ? 'uml.Property' : undefined); if (r.error) return r;
  const T = model ? bdLabels(model)(r.props.valueType) || [] : [];
  const type = k ? k.type : r.type === 'uml.Operation' ? r.type : T.includes('sysml.Block') ? 'sysml.PartProperty' : T.includes('sysml.ConstraintBlock') ? 'sysml.ConstraintProperty' : 'sysml.ValueProperty';
  const x = { type, label: r.label, props: { ...r.props, ...(k ? k.props : {}) } };
  return owner && !bdHolds(owner.type, x) ? { error: `member-kinds: ${bdKind(owner)} ${elName(owner)} holds no ${bdMWord(x)}` } : x;
}
function bdPrint(m) {
  if (!BD_OBJ(m)) return ''; if (m.type === 'uml.Operation' || !String(m.type).startsWith('sysml.')) return printMember(m);
  const { kind, direction, ...p } = BD_PROPS(m);
  // a stored kind or direction none of SysML's is printed as stored, so the row shows it and does not parse back (port-kind,
  // flow-direction); a flow property with none is inout, SysML's default
  const w = m.type === 'sysml.Port' ? (BD_HAS(kind) ? kind + ' port' : 'port') : m.type === 'sysml.FlowProperty' ? (BD_HAS(direction) ? String(direction) : 'inout') : BD_WORDS[m.type] || 'value';
  return `${w} ${printMember({ type: 'uml.Property', label: m.label, props: p })}`;
}
const BD_SYNTAX = ['stereotypes', 'visibility', 'valueType', 'multiplicity', 'default', 'isStatic', 'isDerived', 'isAbstract', 'parameters', 'returnType', 'kind', 'direction'];
// a member row edited: one transaction, its kind too when the keyword changed it; props the syntax does not write are kept. A
// part renamed (still a part) renames the role of its part association too (SYS_ROLES, audit 36)
function bdEdit(model, owner, m, text) {
  const r = bdParse(text, owner, model); if (r.error) return r;
  const no = SYS_CLASH(owner, m, r.label, r.type, r.props); if (no) return no; // a name another member holds (audit 37), judged as edited (audit 38)
  const keep = Object.fromEntries(Object.entries(BD_PROPS(m)).filter(([k]) => !BD_SYNTAX.includes(k)));
  return { commands: [...(r.type !== m.type ? [{ op: 'set', id: m.id, path: 'type', value: r.type }] : []), { op: 'set', id: m.id, path: 'label', value: r.label }, { op: 'set', id: m.id, path: 'props', value: { ...keep, ...r.props } },
    ...(model && SYS_PARTS.includes(r.type) ? SYS_ROLES(model, m, owner, r.label) : [])] };
}
const bdFresh = (model, base) => { const used = new Set(); usedIds(model, used);
  if (!used.has(base)) return base; let k = 2; while (used.has(base + k)) k++; return base + k; };
// a member's type a gesture may not break (audit 44): a row, the palette's add, an edit that would bring a constraint-type or a
// port-kind error the model had not is refused, said with the form the row takes; a type that names nothing stays a warning, so
// a constraint block not made yet may be named. r: a hook's commands, or { commands }; anything else passed on as it is
const BD_GUARD = { __proto__: null, 'constraint-type': 'a constraint property is name : ConstraintBlock', 'port-kind': 'a proxy port is typed by an interface block, a full port by none' };
const BD_KIND_FORM = "a port's kind is proxy, full or none";
function bdTypeGuard(model, r) {
  const cs = Array.isArray(r) ? r : BD_OBJ(r) && Array.isArray(r.commands) ? r.commands : null; if (!cs || !cs.length) return r;
  let now; try { now = apply(model, cs); } catch { return r; } // apply()'s own refusal is the canvas's to say
  const key = p => p.rule + ' ' + p.ids.join(' '), errs = m => bdProblems(m).filter(p => p.level === 'error' && Object.hasOwn(BD_GUARD, p.rule));
  const was = new Set(errs(model).map(key)), bad = errs(now).find(p => !was.has(key(p)));
  if (!bad) return r;
  // the rule's words, its name off, and the form once: a port of no SysML kind is told the kinds; words that end with the start of
  // the form ("typed by nothing: a proxy port is typed by an interface block") end with the whole form, not with it twice (audit 45)
  const said = bad.message.slice(bad.rule.length + 2), form = bad.rule === 'port-kind' && / has kind /.test(said) ? BD_KIND_FORM : BD_GUARD[bad.rule];
  const cut = said.lastIndexOf(': '), base = cut >= 0 && form.startsWith(said.slice(cut + 2)) ? said.slice(0, cut) : said;
  return { error: `${base[0].toUpperCase()}${base.slice(1)}: ${form}` };
}
// a field of the properties panel (edits.field): SYS_FIELD's, and a type or kind set there judged as a row is (audit 44)
const bdField = (model, view, id, path, value) => {
  const clash = classNameField(model, view, id, path, value); if (clash) return clash;
  const r = SYS_FIELD(model, view, id, path, value);
  if (r != null || String(path) === 'label') return r; const g = bdTypeGuard(model, [{ op: 'set', id, path, value }]); return BD_OBJ(g) && g.error != null ? g : null; };
// F2 on a frame (with no subject: the view's title, audit 19), a classifier, line, or SysML member: SysML members check SYS_CLASH and sync SYS_ROLES
const bdRename = Object.assign((model, view, id, text) => SYS_FRAME_RENAME(view, id, text) ?? classRename(model, view, id, text) ?? SYS_FIELD(model, view, id, 'label', text), { empty: SYS_FRAME_EMPTY });
// the panel's member rows (edits.member): a row of a block, interface block, constraint block or value type, read with the model
function bdMember(model, view, ownerId, id, text) {
  const o = bdNodeOf(model, ownerId); if (!o || !BD_CLS.includes(o.type)) return null;
  if (id != null) { const m = BD_ARR(o.members).find(x => BD_OBJ(x) && x.id === id); return m ? bdTypeGuard(model, bdEdit(model, o, m, text)) : null; }
  const r = bdParse(text, o, model); if (r.error) return r;
  const no = SYS_CLASH(o, {}, r.label, r.type, r.props); if (no) return no; // a name another member holds, as an edit's (audit 39)
  return bdTypeGuard(model, [{ op: 'add', element: { id: bdFresh(model, `${o.id}.${r.label}`), type: r.type, label: r.label, ...(Object.keys(r.props).length ? { props: r.props } : {}) }, owner: o.id }]);
}
/* connect (§7.4): a generalization joins two of one kind (general-kinds) and closes no cycle (generalization-cycle), a comment link drawn to a comment is added from it (commentConnect); a part association
   from a block adds the part property it draws (a constraint property, to a constraint block), named after the part's type,
   and the line naming it by its role (§7.2), one transaction; to anything else it is refused. Else the default */
function bdConnect(model, view, from, to, at, line) {
  const a = bdNodeOf(model, from), b = bdNodeOf(model, to), t = BD_OBJ(line) ? line.type : null; if (!a || !b) return null;
  if (t === 'uml.Generalization' && (BD_CLS.includes(a.type) || BD_CLS.includes(b.type)) && a.type !== b.type) return { error: `A generalization joins two of one kind: ${bdKind(a)} and ${bdKind(b)} differ` };
  if (t === 'uml.Generalization') return closesCycle(model, view, t, from, to); // generalization-cycle (audit 36)
  if (t === 'uml.CommentLink') return commentConnect(model, view, from, to, line); // drawn to a comment: added from it, as every view's (audit 48)
  const E = BD_OBJ(BD_PROPS(line).ends) ? BD_PROPS(line).ends : {};
  if (t !== 'uml.Association' || !BD_OBJ(E.from) || E.from.aggregation !== 'composite' || !BD_CLS.includes(a.type)) return null;
  const cp = b.type === 'sysml.ConstraintBlock', mt = cp ? 'sysml.ConstraintProperty' : 'sysml.PartProperty';
  // each end named as the view draws it (an element of no type: a class), with its article (audit 32)
  if (!cp && b.type !== 'sysml.Block') return { error: `A part association ends at a block or a constraint block, not ${aWord(bdKind(b))}` };
  if (!bdHolds(a.type, { type: mt })) { const w = aWord(bdKind(a)); return { error: `${w[0].toUpperCase()}${w.slice(1)} holds no ${BD_MWORD[mt]}` }; }
  // the role: the type's name with what a member's name may not hold left out, its first letter lower case; one that would not
  // start with a letter, _ or $ (3D Printer) starts with part (audit 17), so its row reads back
  const ty = elName(b), kept = ty.replace(/[^\p{L}\p{M}\p{N}_$]/gu, ''), base = /^[\p{L}_$]/u.test(kept) ? kept[0].toLowerCase() + kept.slice(1) : 'part' + kept, taken = new Set(BD_ARR(a.members).map(m => BD_OBJ(m) && m.label));
  let role = base, k = 2; while (taken.has(role)) role = base + k++;
  return [{ op: 'add', element: { id: bdFresh(model, `${a.id}.${role}`), type: mt, label: role, props: { valueType: ty, multiplicity: '1' } }, owner: a.id },
    { op: 'add', element: { id: bdFresh(model, 'association1'), type: 'uml.Association', from, to, props: { ends: { from: { aggregation: 'composite' }, to: { role, multiplicity: '1' } } } }, view: view.id }];
}

/* ---- the type ---- */
const BD_STEREO = { key: 'stereotypes', label: 'Stereotypes', kind: 'list' };
const BD_PROP_FIELDS = [{ key: 'multiplicity', label: 'Multiplicity', kind: 'text' }, BD_STEREO];
const BD_TYPE = registerDiagramType('sysml.block-definition', {
  untyped: 'Class', untypedAs: 'uml.Class', // an element of no type (or ""): a class, as named (audit 30)
  allLines: true, // a view that lists no lines draws every model line between its blocks, of any kind (drawnLines with no own kinds: audit 31)
  title: 'block definition diagram',
  elements: [['sysml.Block', 'Block'], ['sysml.InterfaceBlock', 'Interface block'], ['sysml.ConstraintBlock', 'Constraint block'], ['sysml.ValueType', 'Value type'], ['uml.Package', 'Package'], ['uml.Comment', 'Comment']]
    .map(([type, label]) => ({ type, label })),
  lines: [{ type: 'uml.Association', label: 'Part association', props: { ends: { from: { aggregation: 'composite' } } } }, { type: 'uml.Association', label: 'Reference association' },
    { type: 'uml.Generalization', label: 'Generalization' }, { type: 'uml.Dependency', label: 'Dependency' }, { type: 'uml.CommentLink', label: 'Comment link' }],
  props: { ...CLASS_DEF.props, 'sysml.Block': [BD_STEREO], 'sysml.InterfaceBlock': [BD_STEREO], 'sysml.ConstraintBlock': [{ key: 'constraint', label: 'Constraint', kind: 'text' }, BD_STEREO],
    'sysml.ValueType': [{ key: 'unit', label: 'Unit', kind: 'text' }, { key: 'quantityKind', label: 'Quantity kind', kind: 'text' }, BD_STEREO],
    'sysml.PartProperty': BD_PROP_FIELDS, 'sysml.ReferenceProperty': BD_PROP_FIELDS, 'sysml.ValueProperty': [{ key: 'default', label: 'Default', kind: 'text' }, ...BD_PROP_FIELDS],
    'sysml.Port': [{ key: 'kind', label: 'Kind', kind: 'enum', options: ['proxy', 'full'] }, BD_STEREO], 'sysml.FlowProperty': [{ key: 'direction', label: 'Direction', kind: 'enum', options: ['in', 'out', 'inout'] }, BD_STEREO] },
  // the general above its specializations, as in the class type
  rankFlip: e => e.type === 'uml.Generalization',
  layout: bdGeo,
  // a view naming an id that is no node is laid out by the plain flow (the core's ranking by boxes needs every end to be a card
  // or a box); validate() reports the id and its lines, and the frame is still drawn
  boxes: (model, view) => { const n = new Set(BD_ARR(model && model.nodes).map(x => BD_OBJ(x) && x.id)); return BD_ARR(view && view.nodeIds).every(id => n.has(id)) ? bdPic(model, view).boxes : []; },
  // a SysML classifier or untyped class is owned by a package as a class is
  owners: (model, x, view) => classOwners(model, BD_OBJ(x) && (BD_CLS.includes(x.type) || !x.type) ? { ...x, type: 'uml.Class' } : x, view),
  ownerRequired: PROFILE_OWNED,
  member: { print: bdPrint, add: (text, owner) => bdParse(text, owner, null), edit: (m, text) => bdEdit(null, null, m, text), holds: n => BD_CLS.includes(n.type) },
  validate: (model, view) => [...classProblems(model, view), ...bdProblems(model, view), ...ownerProblems(model, view, drawnLines(model, view, null).lines), ...SYS_TEXT_PROBLEMS(model)],
  rules: { ...RULES, ...OWNER_RULES, ...BD_RULES, 'member-kinds': `${RULES['member-kinds']}; ${BD_RULES['member-kinds']}` },
  describe: bdDescribe,
  word: (model, id) => { const x = bdNodeOf(model, id); return x && BD_CLS.includes(x.type) ? BD_WORD(x.type) : null; },
  rows: (model, view, id) => { const x = bdNodeOf(model, id); return x && BD_CLS.includes(x.type) ? bdRows(x) : null; },
  text: bdText,
  edits: { add: classAdd, connect: bdConnect, member: bdMember, field: bdField, owner: classOwner, rename: bdRename },
});

export { BD_TYPE, BD_RULES, bdGeo, bdProblems, bdDescribe, bdParse, bdPrint, bdConnect, bdMember, bdTypeGuard, bdField };
