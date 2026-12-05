import { aKind, kindWord, registerDiagramType } from '../core/registry.js';
import { esc } from '../core/text.js';
import { SHAPE } from '../draw/shapes.js';
import { CLASSIFIERS, classAdd, classNameField, classOwner, classOwners, classRename, closesCycle, commentConnect, compartmentsOf, CLASS_DEF, CLASS_LINES, CLASS_TYPE, RULES, multBounds, rowMember, classProblems, drawnLines, lineName, typeGeo, umlModelMemo } from './class.js';
import { OWN_BOXES, OWNER_RULES, PROFILE_OWNED, boxHead, holdsLine, ownerProblems, ownersOn, readingOrder, modelLines, umlPassMemo } from './owners.js';
import { STY_RULES, UML_META, appliedOf, metaKnown, styKey } from './stereotypes.js';
import { usedIds, jsonText, labelOr, elName, isGone } from '../core/model.js';

/* ---------- the profile diagram, uml.profile (work package 6.3, notes/stage-6.md §4) ----------
   A profile (a package with «profile») holding its stereotypes («stereotype», their tag definitions as attribute rows),
   metaclass references («metaclass») and enumerations; extensions (a solid line with a filled triangle at the metaclass,
   {required} when required), profile applications (dashed, «apply»), generalizations between stereotypes, comments. Drawn by
   the class type's look (typeGeo, src/uml/class.js), down by default, with repair and reroute off (§12). Any other element
   shown is its class or package look with a compartment per stereotype it has (src/uml/stereotypes.js's appliedOf, the
   required ones too), headed «name», each row `tag = value`, and its members that apply a stereotype, `«column» - placedAt:
   Instant {name = placed_at}`. Only lib/umlimator-all.js holds this file. */

const PR_OBJ = x => x !== null && typeof x === 'object' && !Array.isArray(x), PR_ARR = x => (Array.isArray(x) ? x : []);
const prName = elName;
const prWord = t => t === 'uml.MetaclassReference' ? 'Metaclass' : kindWord(t || 'uml.Class'); // 'uml.DataType': "Data type"
const PR_DEFS = ['uml.Stereotype', 'uml.MetaclassReference', 'uml.Enumeration']; // what goes into a profile (§4.3)

// the model read once per call: nodes by id, every member by id, lines by kind
// every view's own lines too (view.edges objects: modelLines), so an extension or an application one view alone draws means
// what a model one does in every profile view's rows and names, as in the stereotype compartments and validate() (styIndex),
// audits 25 and 26
function prIndex(model) {
  const at = new Map(), mem = new Map();
  PR_ARR(model && model.nodes).forEach(n => { if (PR_OBJ(n) && typeof n.id === 'string' && !at.has(n.id)) { at.set(n.id, n); PR_ARR(n.members).forEach(m => { if (PR_OBJ(m) && typeof m.id === 'string') mem.set(m.id, m); }); } });
  const E = modelLines(model).filter(e => PR_OBJ(e) && typeof e.id === 'string');
  let byType = null, fromBy = null, toBy = null, kidsBy = null, prep = null;
  const indexEdges = () => { if (byType) return; byType = new Map(); fromBy = new Map(); toBy = new Map();
    const put = (m, t, id, e) => { let g = m.get(t); if (!g) m.set(t, g = new Map()); let a = g.get(id); if (!a) g.set(id, a = []); a.push(e); };
    E.forEach(e => { let l = byType.get(e.type); if (!l) byType.set(e.type, l = []); l.push(e);
      if (at.has(e.to)) put(fromBy, e.type, e.from, e); if (at.has(e.from)) put(toBy, e.type, e.to, e); }); };
  const of = t => (indexEdges(), byType.get(t) || []);
  const from = (t, id) => (indexEdges(), fromBy.get(t)?.get(id) || []);
  const to = (t, id) => (indexEdges(), toBy.get(t)?.get(id) || []);
  const kids = pid => { if (!kidsBy) { kidsBy = new Map(); at.forEach(n => { if (n.type === 'uml.Stereotype' || n.type === 'uml.MetaclassReference') { let a = kidsBy.get(n.parent); if (!a) kidsBy.set(n.parent, a = []); a.push(n); } }); } return kidsBy.get(pid) || []; };
  const ty = id => (at.get(id) || {}).type;
  const readsPrep = () => {
    if (prep) return prep;
    const lineMap = new Map(E.map(e => [e.id, e])), liveCache = new Map(), liveMemMap = new Map(), stCache = new Map(), profCache = new Map();
    const isLive = id => { let r = liveCache.get(id); if (r === undefined) liveCache.set(id, r = !prGone(at.get(id) || mem.get(id) || lineMap.get(id))); return r; };
    const liveMem = id => { let r = liveMemMap.get(id); if (r) return r; const n = at.get(id);
      r = !n || prGone(n) ? [] : PR_ARR(n.members).filter(m => PR_OBJ(m) && typeof m.id === 'string').map(m => m.id); liveMemMap.set(id, r); return r; };
    const addTo = (m, k, v) => { let a = m.get(k); if (!a) m.set(k, a = []); a.push(v); };
    const appByFrom = new Map(), genExtraFrom = new Map(), genFrom = new Map(), extByFrom = new Map(), extByProf = new Map();
    for (const e of of('uml.ProfileApplication')) if (ty(e.to) === 'uml.Profile') addTo(appByFrom, e.from, [e.id, e.to]);
    for (const e of of('uml.Generalization')) { if (typeof e.to === 'string' && at.has(e.to)) addTo(genFrom, e.from, e); else addTo(genExtraFrom, e.from, e); }
    for (const e of of('uml.Extension')) { addTo(extByFrom, e.from, e); const p = (at.get(e.from) || {}).parent; if (p != null) addTo(extByProf, p, e); }
    const pack = ids => { const live = new Set(); for (const id of ids) if (isLive(id)) live.add(id); return { arr: [...live], set: live }; };
    const stPack = sid => {
      let hit = stCache.get(sid); if (hit) return hit;
      const stOn = new Set([sid]), q = [sid], subPacks = [], ids = [];
      for (let i = 0; i < q.length; i++) for (const e of (genFrom.get(q[i]) || [])) {
        ids.push(e.id);
        const sub = stCache.get(e.to);
        if (sub) subPacks.push(sub);
        else if (!stOn.has(e.to)) { stOn.add(e.to); q.push(e.to); }
      }
      for (const u of stOn) {
        ids.push(u); for (const mid of liveMem(u)) ids.push(mid);
        for (const e of (genExtraFrom.get(u) || [])) if (stOn.has(e.to)) ids.push(e.id);
        for (const e of (extByFrom.get(u) || [])) { ids.push(e.id); if (typeof e.to === 'string') ids.push(e.to); }
      }
      if (subPacks.length) {
        let best = subPacks[0]; for (let i = 1; i < subPacks.length; i++) if (subPacks[i].arr.length > best.arr.length) best = subPacks[i];
        const set = new Set(best.set), arr = best.arr.slice();
        for (const p of subPacks) if (p !== best) for (const id of p.arr) if (!set.has(id)) { set.add(id); arr.push(id); }
        for (const id of ids) if (!set.has(id) && isLive(id)) { set.add(id); arr.push(id); }
        hit = { arr, set };
      } else hit = pack(ids);
      stCache.set(sid, hit); return hit;
    };
    const profPack = pid => {
      let hit = profCache.get(pid); if (hit) return hit;
      const ids = new Set([pid]);
      for (const e of (extByProf.get(pid) || [])) {
        ids.add(e.id); if (typeof e.to === 'string') ids.add(e.to);
        if (at.has(e.from)) { ids.add(e.from); for (const mid of liveMem(e.from)) ids.add(mid); }
      }
      hit = pack(ids); profCache.set(pid, hit); return hit;
    };
    return (prep = { isLive, appByFrom, stPack, profPack });
  };
  return { at, mem, E, of, from, to, kids, ty, readsPrep };
}
const prPdfIdx = umlModelMemo(prIndex);
const PR_PIC_IDX = new WeakMap();
const prIdxFor = (model, pic) => { let I = pic && PR_PIC_IDX.get(pic); if (!I) { I = prIndex(model); if (pic) PR_PIC_IDX.set(pic, I); } return I; };

// a stereotype as an element has it: «key», required, and its tags `name = value` (a default when unset; `?` for a value a
// tag of lower bound 1 needs; an optional one unset is left out). A list or a map is written as jsonText() writes it, so a host's
// BigInt or cycle in one reads 10n or [cycle] as validate() says it, not a throw (audit 31)
function prTags(e) {
  return e.tags.flatMap(({ name, def, value }) => { const d = PR_OBJ(def.props) ? def.props : {}, need = (multBounds(d.multiplicity ?? '1') || { lower: 1 }).lower >= 1;
    const v = value != null && value !== '' ? value : d.default != null ? d.default : need ? '?' : null;
    return v == null ? [] : [`${name} = ${typeof v === 'object' ? jsonText(v) : v}`]; });
}
const prSay = e => { const t = prTags(e); return `«${e.key}»${e.required ? ' required' : ''}${t.length ? ' ' + t.join(', ') : ''}`; };

/* ---- what each element says (§9): its PDF rows, and its accessible name after its kind and name ---- */
// a member's text with its applied stereotypes left off, which are written beside it; a standard or unresolved one it keeps
// (audit 17): appliedOf leaves those out
const prBare = (model, m) => { const P = PR_OBJ(m.props) ? m.props : {}, A = appliedOf(model, m.id), k = s => styKey(String(s).split('::').pop());
  const st = PR_ARR(P.stereotypes).filter(s => !A.some(e => e.key === s || k(elName(e.stereotype)) === k(s)));
  return rowMember({ ...m, props: { ...P, stereotypes: st.length ? st : undefined } }); };
function prRows(model, x, I = prIndex(model)) {
  const nm = id => prName(I.at.get(id)), all = prGone(x), live = y => y != null && (all || !prGone(y));
  const from = (t, id) => (I.from ? I.from(t, id) : I.of(t).filter(e => e.from === id && I.at.has(e.to))).filter(e => live(e) && live(I.at.get(e.to)));
  const to = (t, id) => (I.to ? I.to(t, id) : I.of(t).filter(e => e.to === id && I.at.has(e.from))).filter(e => live(e) && live(I.at.get(e.from)));
  if (x.type === 'uml.Profile') return [
    ...appliedOf(model, x.id).map(prSay),
    ...(I.kids ? I.kids(x.id) : [...I.at.values()].filter(n => n.parent === x.id && (n.type === 'uml.Stereotype' || n.type === 'uml.MetaclassReference'))).filter(live).map(n => (n.type === 'uml.Stereotype' ? `«${prName(n)}»` : `metaclass ${prName(n)}`)),
    ...to('uml.ProfileApplication', x.id).map(e => `applied to ${nm(e.from)}`),
  ];
  if (x.type === 'uml.Stereotype') return [...from('uml.Extension', x.id).map(e => `extends ${nm(e.to)}${PR_OBJ(e.props) && e.props.isRequired === true ? ' {required}' : ''}`),
    ...from('uml.Generalization', x.id).map(e => `a kind of «${nm(e.to)}»`), ...PR_ARR(x.members).filter(m => PR_OBJ(m) && m.type === 'uml.Property' && live(m)).map(rowMember)];
  if (x.type === 'uml.MetaclassReference') return to('uml.Extension', x.id).map(e => `extended by «${nm(e.from)}»`);
  // any other element: its stereotypes, then its members as prNode draws them: a stereotyped one with its stereotypes; an
  // enumeration's compartments as drawn under its tag compartments, the literals first, no member it does not draw (audit 27, 32)
  const said = m => (appliedOf(model, m.id).length ? `${prBare(model, m)}: ${appliedOf(model, m.id).map(prSay).join('; ')}` : rowMember(m));
  const ms = x.type === 'uml.Enumeration' ? compartmentsOf(x).flatMap(c => c.members).filter(live) : PR_ARR(x.members).filter(m => PR_OBJ(m) && live(m) && appliedOf(model, m.id).length);
  return [...appliedOf(model, x.id).map(prSay), ...ms.map(said)];
}
// "Stereotype owned, extends Class {required}, team: String"; "Class Order: «entity» table = orders; «owned» required"
function prAria(model, x, drawn, I) {
  const why = [...(x.type === 'uml.Stereotype' && PR_OBJ(x.props) && x.props.isAbstract === true ? ['abstract'] : []), ...(OWN_BOXES.includes(x.type) ? ['closed'] : [])];
  const head = `${prWord(x.type)} ${drawn}${why.length ? ` (${why.join(', ')})` : ''}`, rows = prRows(model, x, I);
  return !rows.length ? head : PR_DEFS.slice(0, 2).includes(x.type) || x.type === 'uml.Profile' ? [head, ...rows].join(', ') : `${head}: ${rows.join('; ')}`;
}

/* ---- the look: the class type's, the classifiers drawn by SHAPE.profiled, which is the classifier with the node's own
   accessible name (the classifier writes one from its compartments, which here are a stereotype's tags) ---- */
// what an element's stereotype and tag compartments are drawn from, which the view need not draw (audit 51: a card whose «owned»
// compartment went with its required Extension, or whose tag was renamed, was not marked on the diff page): the stereotypes it and
// its members have and their profiles, the generals they take extensions from, each one's tag definitions, the profiles its scope
// applies (a package of its owners, or itself) with their applications, and every Extension of their stereotypes, which may
// supply a required one or stop, with the metaclass reference it extends (audit 53: renaming it changes what a required one reaches).
// The owners on its chain are read too (audit 53: a package moved out of the one applying the profile takes the card out of scope). What it draws as before marks nothing all the same (diff()'s view.diffMarks: "none"). One diff()
// brought back removed is not read: the page draws the model after, and diff() marks the card when it drew otherwise before (as
// the IDEF1X entity's, src/er/er.js), nor are its members (audit 54: a removed stereotype's tag definitions, read by every card in
// its profile's scope, marked them changed on the diff page, drawn as before)
const prGone = isGone;
function prReads(model, I, x) {
  const { isLive, appByFrom, stPack, profPack } = I.readsPrep();
  const mine = new Set([x.id, ...PR_ARR(x.members).filter(m => PR_OBJ(m) && typeof m.id === 'string').map(m => m.id)]);
  const on0 = new Set(), prof0 = new Set(), direct = [];
  mine.forEach(id => appliedOf(model, id).forEach(e => { if (PR_OBJ(e.stereotype)) on0.add(e.stereotype.id); if (PR_OBJ(e.profile)) prof0.add(e.profile.id); }));
  for (let p = x.id, seen = new Set(); p != null && !seen.has(p); p = (I.at.get(p) || {}).parent) {
    seen.add(p); if (p !== x.id && isLive(p)) direct.push(p);
    for (const [eid, pid] of (appByFrom.get(p) || [])) { if (isLive(eid)) direct.push(eid); prof0.add(pid); }
  }
  const packs = [];
  on0.forEach(sid => packs.push(stPack(sid)));
  prof0.forEach(pid => packs.push(profPack(pid)));
  if (packs.length) {
    let best = packs[0]; for (let i = 1; i < packs.length; i++) if (packs[i].arr.length > best.arr.length) best = packs[i];
    if (![...mine].some(id => best.set.has(id))) {
      const arr = best.arr.slice(), seenExtra = new Set();
      for (const pk of packs) if (pk !== best) for (const id of pk.arr) if (!mine.has(id) && !best.set.has(id) && !seenExtra.has(id)) { seenExtra.add(id); arr.push(id); }
      for (const id of direct) if (!mine.has(id) && !best.set.has(id) && !seenExtra.has(id)) { seenExtra.add(id); arr.push(id); }
      return arr;
    }
  }
  const out = new Set();
  for (const pk of packs) for (const id of pk.arr) out.add(id);
  for (const id of direct) out.add(id);
  for (const id of mine) out.delete(id);
  return [...out];
}
const prRead = (d, rd) => { if (!rd.length) return d; const cur = PR_ARR(d.reads), all = cur.length ? [...new Set([...cur, ...rd])] : rd; return all.length ? { ...d, reads: all } : d; };
SHAPE.profiled = { ...SHAPE.classifier, draw: (n, c, f) => SHAPE.classifier.draw(n, c, f).replace(/aria-label="[^"]*"/, () => `aria-label="${esc(n.aria)}"`) };
const row = text => ({ type: 'uml.Property', label: text }); // a compartment row as the classifier prints it: its text alone
function prNode(d, n, model, pic, view) {
  if (d.shape === 'note') return d;
  const I = prIdxFor(model, pic), aria = prAria(model, n, pic.name(n.id), I);
  // a closed package: over its name the stereotypes it has, the required ones supplied too (prBox's); its tags in its accessible name
  if (d.shape === 'package') { const st = PR_ARR(d.stereotypes); return { ...prRead(d, prReads(model, I, n)), aria, stereotypes: [...st, ...appliedOf(model, n.id).map(e => e.key).filter(k => !st.includes(k))] }; }
  if (d.shape !== 'classifier') return { ...d, aria };
  if (n.type === 'uml.Stereotype') return { ...d, shape: 'profiled', aria, compartments: d.compartments.filter(c => c.name === 'attributes') };
  d = prRead(d, prReads(model, I, n));
  const tags = appliedOf(model, n.id).map(e => ({ name: `«${e.key}»`, members: [row(`«${e.key}»`), ...prTags(e).map(row)] })), has = m => PR_OBJ(m) && (prGone(n) || !prGone(m)) && appliedOf(model, m.id).length > 0;
  const mrow = m => { const A = appliedOf(model, m.id), t = A.flatMap(prTags); return row(`${A.map(e => `«${e.key}»`).join(' ')} ${prBare(model, m)}${t.length ? ` {${t.join(', ')}}` : ''}`); };
  // a metaclass and an enumeration keep their own compartments (none; the literals), the tag compartments over them
  if (n.type === 'uml.MetaclassReference' || n.type === 'uml.Enumeration') return { ...d, shape: 'profiled', aria, compartments: [...tags, ...d.compartments.map(c => ({ ...c, members: c.members.map(m => (has(m) ? mrow(m) : m)) }))] };
  const ms = PR_ARR(n.members).filter(has).map(mrow);
  return { ...d, shape: 'profiled', aria, compartments: [...tags, ...(ms.length ? [{ name: 'members', members: ms }] : [])] };
}
// an open package's or profile's box: over its name the stereotypes it has, the required ones too; its tags in its accessible name
function prBox(b, model, pic, idx) {
  const x = pic.at.get(b.id), A = appliedOf(model, b.id); b = prRead(b, prReads(model, idx || prIdxFor(model, pic), x)); if (!A.length) return b;
  const st = PR_ARR(PR_OBJ(x.props) ? x.props.stereotypes : null).filter(t => t != null && t !== '').map(String), all = [...st, ...A.map(e => e.key).filter(k => !st.includes(k))];
  return boxHead({ ...b, title: [...(x.type === 'uml.Profile' ? ['«profile»'] : []), ...all.map(t => `«${t}»`), pic.name(b.id)].join(' '), aria: `${b.aria}: ${A.map(prSay).join('; ')}` }); // its header room as its title's lines need (audit 23)
}
const PR_LINES = [...CLASS_LINES, 'uml.Extension', 'uml.ProfileApplication'];
// kinds: another UML kind (a component, an actor) drawn with its kind's keyword, as it is named, as the class view's (audit 29)
const PR_LOOK = { members: true, kinds: true, own: PR_LINES, word: 'profile diagram', node: prNode, box: prBox, dg: { repair: false, reroute: false } };
const prGeo0 = typeGeo(PR_LOOK);
// down unless the view says right; slots at each node and box, so the palette's add hears what is selected (composite.js's)
function prGeo(a) {
  const view = a.view.direction ? a.view : { ...a.view, direction: 'down' }, g = prGeo0({ ...a, view }), pic = ownersOn(a.model, a.view);
  const slots = [...g.nodes, ...PR_ARR(g.families)].map(n => ({ after: n.id, parent: null, x: n.x + n.w / 2, y: n.y + n.h / 2 }));
  return { ...g, slots, order: [...readingOrder(pic), ...g.edges.map(e => e.id)] }; // a new object: what typeGeo returned is not edited (§2.4)
}

/* ---- validators (§4.2): definitions are errors, a metaclass name a warning. Each problem: { level, rule, path, message, ids } ---- */
const PR_RULES = {
  'profile-owns': 'a stereotype\'s and a metaclass reference\'s owner is a profile',
  'stereotype-names': 'stereotypes in one profile have different names, the first letter in either case; profiles have different names',
  'extension-ends': 'an extension runs from a stereotype to a metaclass reference',
  'application-ends': 'a profile application runs from a package to a profile, not from a profile to itself',
  'metaclass-known': 'a metaclass reference names a UML metaclass',
};
const prProbCtx = umlPassMemo(model => {
  const safeM = PR_OBJ(model) ? model : {}, nodes = PR_ARR(safeM.nodes), edges = PR_ARR(safeM.edges);
  const at = new Map(), taken = new Set(), viewIdx = new Map();
  nodes.forEach(n => { if (PR_OBJ(n)) { if (n.id != null) taken.add(n.id); if (typeof n.id === 'string' && !at.has(n.id)) at.set(n.id, n); } });
  edges.forEach(e => { if (PR_OBJ(e) && e.id != null) taken.add(e.id); });
  PR_ARR(safeM.views).forEach((v, i) => { if (PR_OBJ(v) && !viewIdx.has(v)) viewIdx.set(v, i); });
  const q = id => JSON.stringify(at.has(id) ? prName(at.get(id)) : String(id));
  const liveNode = id => { const x = at.get(id); return x && !isGone(x) ? x : null; };
  const liveTy = id => (liveNode(id) || {}).type;
  const nodeProbs = [], seen = new Map();
  const sayNode = (rule, path, ids, msg, level = 'error') => nodeProbs.push({ level, rule, path, ids: ids.filter(x => x != null), message: `${rule}: ${msg}` });
  const names = (k, id, path, what) => { const was = seen.get(k); if (was) sayNode('stereotype-names', path, [was, id], `${q(id)} and ${q(was)} are one name ${what} (${was}, ${id})`); else seen.set(k, id); };
  nodes.forEach((n, i) => {
    if (!PR_OBJ(n) || at.get(n.id) !== n || isGone(n)) return;
    const path = `nodes[${i}]`;
    if ((n.type === 'uml.Stereotype' || n.type === 'uml.MetaclassReference') && liveTy(n.parent) !== 'uml.Profile') sayNode('profile-owns', path, [n.id, n.parent], `${prWord(n.type).toLowerCase()} ${q(n.id)} is owned by ${n.parent != null && liveNode(n.parent) ? q(n.parent) + ', not a profile' : 'no profile'}`);
    if (n.type === 'uml.Stereotype' && liveTy(n.parent) === 'uml.Profile') names(`s\u0000${n.parent}\u0000${styKey(prName(n))}`, n.id, path, `in ${q(n.parent)}`);
    if (n.type === 'uml.Profile') names(`p\u0000${prName(n)}`, n.id, path, 'for two profiles');
    if (n.type === 'uml.MetaclassReference' && !metaKnown(prName(n))) sayNode('metaclass-known', path, [n.id], `${q(n.id)} is no UML metaclass`, 'warning');
  });
  const checkEdge = (e, path, list) => {
    if (!PR_OBJ(e) || isGone(e)) return;
    const ends = [...new Set([e.id, e.from, e.to])].filter(x => x != null), k = id => (liveNode(id) ? prWord(liveTy(id)).toLowerCase() : 'nothing');
    if (e.type === 'uml.Extension' && (liveTy(e.from) !== 'uml.Stereotype' || liveTy(e.to) !== 'uml.MetaclassReference'))
      list.push({ level: 'error', rule: 'extension-ends', path, ids: ends, message: `extension-ends: ${e.id} runs from ${q(e.from)} (${k(e.from)}) to ${q(e.to)} (${k(e.to)}): from a stereotype to a metaclass` });
    if (e.type === 'uml.ProfileApplication' && (!OWN_BOXES.includes(liveTy(e.from)) || liveTy(e.to) !== 'uml.Profile' || e.from === e.to))
      list.push({ level: 'error', rule: 'application-ends', path, ids: ends, message: `application-ends: ${e.id} runs from ${q(e.from)} (${k(e.from)}) to ${q(e.to)} (${k(e.to)}): from a package to a profile${e.from === e.to ? ' other than itself' : ''}` });
  };
  const modelEdgeProbs = [];
  edges.forEach((e, i) => checkEdge(e, `edges[${i}]`, modelEdgeProbs));
  return { taken, viewIdx, nodeProbs, modelEdgeProbs, checkEdge };
});
function prProblems(model, view) {
  const ctx = prProbCtx(model, view, 0), out = [...ctx.nodeProbs, ...ctx.modelEdgeProbs];
  const vi = PR_OBJ(view) && ctx.viewIdx.has(view) ? ctx.viewIdx.get(view) : -1;
  if (vi >= 0) {
    const seenV = new Set();
    PR_ARR(view.edges).forEach((e, j) => {
      if (PR_OBJ(e) && typeof e.id === 'string' && !ctx.taken.has(e.id) && !seenV.has(e.id) && String(e.type || '').startsWith('uml.')) {
        seenV.add(e.id);
        ctx.checkEdge(e, `views[${vi}].edges[${j}]`, out);
      }
    });
  }
  return out;
}

/* ---- describe(): the view in sentences, each element by its accessible name in reading order, then each line ---- */
function prDescribe(model, viewId) {
  const v = PR_ARR(model && model.views).find(x => PR_OBJ(x) && x.id === viewId); if (!v) throw new Error(`umlimator: no view ${jsonText(viewId)}`);
  const { at, pic, lines: all } = drawnLines(model, v, PR_LINES), lines = all.filter(({ from, to }) => !holdsLine(pic, from, to)), I = prIndex(model), ids = readingOrder(pic);
  PR_PIC_IDX.set(pic, I);
  const pl = (k, w) => `${k} ${k === 1 ? w : w + 's'}`, box = new Map(pic.boxes.map(b => [b.id, prBox(b, model, pic, I).aria]));
  const said = id => { const x = at.get(id).x; return box.get(id) ?? (x.type === 'uml.Comment' ? 'Comment: ' + prName(x) : prAria(model, x, pic.name(id), I)); };
  return [`${labelOr(v.title, v.id)}: a profile diagram of ${pl(ids.length, 'element')} and ${pl(lines.length, 'line')}.`, ...ids.map(id => said(id) + '.'), ...lines.map(({ e }) => lineName(e, at, pic) + '.')].join('\n');
}

/* ---- editing (§4.3) ---- */
const prNewId = (model, base) => { const used = new Set(); usedIds(model, used);
  let k = 1; while (used.has(base + k)) k++; return base + k; };
// the metaclass names of one distance in one fixed locale, made once, not the host's (audit 71)
const PR_NAME_ORDER = new Intl.Collator('en').compare;
// edit distance, for the metaclass names nearest one typed. ponytail: quadratic in the names' lengths, over about 90 names
function prDist(a, b) {
  let row = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next; }
  return row[b.length];
}
// add: a stereotype, a metaclass or an enumeration goes into the given box (at.box / at.parent) when provided, else the
// profile selected (or the one holding what is selected), else the view's first; a metaclass not in the table offers the
// nearest names; anything else delegates to classAdd (package-names, stereotype-names)
function prAdd(model, view, entry, label, at) {
  if (!PR_OBJ(entry) || !PR_DEFS.includes(entry.type)) return classAdd(model, view, entry, label, at);
  const I = prIndex(model), box = PR_OBJ(at) ? (at.box !== undefined ? at.box : at.parent) : undefined;
  const nm = String(label ?? '').trim(), lo = nm.toLowerCase(); // a metaclass with no name is added unnamed (metaclass-known then warns)
  let p;
  if (box != null) {
    const b = I.at.get(box);
    if (!b) return { error: `No owner ${jsonText(box)}` };
    if (entry.type === 'uml.Enumeration') {
      if (!OWN_BOXES.includes(b.type)) return { error: `owner-kinds: ${JSON.stringify(nm || 'Enumeration')} cannot be owned by ${JSON.stringify(prName(b))}, ${aKind(PR_TYPE, b)}: not a package` };
    } else if (b.type !== 'uml.Profile') {
      return { error: `A ${entry.type === 'uml.Stereotype' ? 'stereotype' : 'metaclass'} is owned by a profile` };
    }
    p = box;
  } else {
    const prof = id => (I.ty(id) === 'uml.Profile' ? id : I.ty((I.at.get(id) || {}).parent) === 'uml.Profile' ? I.at.get(id).parent : null);
    p = PR_ARR(at && at.sel).map(prof).find(x => x) ?? PR_ARR(view && view.nodeIds).map(id => (I.ty(id) === 'uml.Profile' ? id : null)).find(x => x);
    if (!p) return { error: 'Add a profile first' };
  }
  const add = name => [{ op: 'add', element: { id: prNewId(model, { 'uml.Stereotype': 'stereotype', 'uml.MetaclassReference': 'metaclass', 'uml.Enumeration': 'enumeration' }[entry.type]), type: entry.type, ...(name ? { label: name } : {}), parent: p }, view: view.id }];
  // a name the profile or package has already: refused, in the rule's words (stereotype-names, classifier-names) (audit 20)
  const shown = new Set(PR_ARR(view && view.nodeIds)), ty = n => (!n.type && shown.has(n.id) ? 'uml.Class' : n.type);
  const kin = PR_ARR(model.nodes).filter(n => PR_OBJ(n) && I.at.get(n.id) === n && n.parent === p), pn = prName(I.at.get(p));
  if (nm && entry.type === 'uml.Stereotype' && kin.some(n => n.type === 'uml.Stereotype' && styKey(prName(n)) === styKey(nm)))
    return { error: `${pn} has a stereotype ${styKey(nm)} already: names meet with the first letter in either case` };
  if (nm && CLASSIFIERS.includes(entry.type) && kin.some(n => CLASSIFIERS.includes(ty(n)) && prName(n) === nm)) return { error: `${pn} has a classifier named ${nm} already` };
  if (entry.type !== 'uml.MetaclassReference' || !nm || metaKnown(nm)) return add(nm);
  const near = Object.keys(UML_META).sort((a, b) => prDist(lo, a.toLowerCase()) - prDist(lo, b.toLowerCase()) || PR_NAME_ORDER(a, b)).slice(0, 6);
  return { pick: near, then: i => add(near[i]) };
}
// rename, Name field, and owner moves reuse classRename, classNameField, and classOwner (stereotype-names, classifier-names, package-names; audit 86)

// connect: an extension from a stereotype to a metaclass, an application from a package to a profile, a generalization
// between stereotypes; else said, the rule's words
function prConnect(model, view, from, to, at, line) {
  const I = prIndex(model), t = PR_OBJ(line) ? line.type : null;
  if (t === 'uml.Extension' && (I.ty(from) !== 'uml.Stereotype' || I.ty(to) !== 'uml.MetaclassReference')) return { error: 'An extension runs from a stereotype to a metaclass' };
  if (t === 'uml.ProfileApplication' && (!OWN_BOXES.includes(I.ty(from)) || I.ty(to) !== 'uml.Profile' || from === to)) return { error: `A profile application runs from a package to a profile${from === to ? ' other than itself' : ''}` };
  // a package that applies the profile already (a model line or a view's own): refused, as a second line adds nothing (audit 68)
  if (t === 'uml.ProfileApplication' && I.of(t).some(e => e.from === from && e.to === to)) return { error: `${prName(I.at.get(from))} applies ${prName(I.at.get(to))} already` };
  if (t === 'uml.Generalization' && (I.ty(from) !== 'uml.Stereotype' || I.ty(to) !== 'uml.Stereotype')) return { error: 'A generalization here joins two stereotypes' };
  return t === 'uml.Generalization' ? closesCycle(model, view, t, from, to) : commentConnect(model, view, from, to, line); // generalization-cycle (audit 36); comment-link (audit 44)
}

/* ---- the type ---- */
const PR_STEREO = { key: 'stereotypes', label: 'Stereotypes', kind: 'list' };
const PR_TYPE = registerDiagramType('uml.profile', {
  untyped: 'Class', untypedAs: 'uml.Class', // an element of no type (or ""): a class, as drawn, named, edited and judged (audit 30)
  title: 'profile diagram',
  elements: [['Profile', 'Profile'], ['Stereotype', 'Stereotype'], ['MetaclassReference', 'Metaclass'], ['Enumeration', 'Enumeration'], ['Package', 'Package'], ['Comment', 'Comment']].map(([t, label]) => ({ type: 'uml.' + t, label })),
  lines: [['Extension', 'Extension'], ['Generalization', 'Generalization'], ['ProfileApplication', 'Profile application'], ['CommentLink', 'Comment link']].map(([t, label]) => ({ type: 'uml.' + t, label })),
  props: { ...CLASS_DEF.props, 'uml.Profile': [PR_STEREO], 'uml.Stereotype': [{ key: 'isAbstract', label: 'Abstract', kind: 'bool' }], 'uml.MetaclassReference': [],
    'uml.Extension': [{ key: 'isRequired', label: 'Required', kind: 'bool' }], 'uml.ProfileApplication': [] },
  // the metaclass ranks first, above the stereotypes that extend it, as a general is above its specializations (§4.1)
  rankFlip: e => e.type === 'uml.Generalization' || e.type === 'uml.InterfaceRealization' || e.type === 'uml.Extension',
  layout: prGeo,
  boxes: (model, view) => { const pic = ownersOn(model, view), I = prIndex(model); PR_PIC_IDX.set(pic, I); return pic.boxes.map(b => prBox(b, model, pic, I)); },
  owners: classOwners,
  ownerRequired: PROFILE_OWNED,
  // a stereotype's rows are its tag definitions, in the class type's member syntax; an enumeration's its literals
  // (audit 19): a stereotype takes no operation, which this view would never draw, name or print
  member: { ...CLASS_TYPE.member, holds: n => n.type === 'uml.Stereotype' || n.type === 'uml.Enumeration',
    add: (text, owner) => { const r = CLASS_TYPE.member.add(text, owner);
      return owner && owner.type === 'uml.Stereotype' && r.type === 'uml.Operation' ? { error: `"${String(text ?? '').trim()}" is not a tag: a stereotype's row is a tag, name: Type` } : r; } },
  validate: (model, view) => [...classProblems(model, view), ...prProblems(model, view), ...ownerProblems(model, view, drawnLines(model, view, PR_LINES).lines)],
  // a shown element's stereotypes come from profiles its scope applies, a required one through an Extension and a
  // ProfileApplication the view need not draw (audit 40), and its members' too, each drawn as a row (audit 41: «audited» on an attribute)
  touches: (model, view) => { const on = new Set(), ids = new Set(), at = new Map(); [...(Array.isArray(model.nodes) ? model.nodes : []), ...(Array.isArray(view.nodes) ? view.nodes : [])].forEach(n => { if (PR_OBJ(n) && typeof n.id === 'string' && !at.has(n.id)) at.set(n.id, n); });
    (Array.isArray(view.nodeIds) ? view.nodeIds : []).forEach(id => { if (typeof id !== 'string') return; ids.add(id); // a shown element, and its members down the tree
      for (const s = [at.get(id)], seen = new Set(); s.length;) { const x = s.pop(); if (!PR_OBJ(x) || seen.has(x)) continue; seen.add(x); (Array.isArray(x.members) ? x.members : []).forEach(m => { if (PR_OBJ(m)) { if (typeof m.id === 'string') ids.add(m.id); s.push(m); } }); } });
    ids.forEach(id => appliedOf(model, id).forEach(e => [e.stereotype, e.profile].forEach(x => x && on.add(x.id))));
    const ls = (Array.isArray(model.edges) ? model.edges : []).filter(e => e && typeof e === 'object'); // and their generals, whose extensions they take
    const genFrom = new Map();
    for (const e of ls) if (e.type === 'uml.Generalization' && typeof e.to === 'string') { let a = genFrom.get(e.from); if (!a) genFrom.set(e.from, a = []); a.push(e.to); }
    const q = [...on];
    for (let i = 0; i < q.length; i++) for (const to of (genFrom.get(q[i]) || [])) if (!on.has(to)) { on.add(to); q.push(to); }
    return [...on, ...ls.filter(e => on.has(e.from) || on.has(e.to)).map(e => e.id)]; },
  rules: { ...RULES, ...OWNER_RULES, ...PR_RULES, ...STY_RULES },
  describe: prDescribe,
  // the PDF's tables (§9): a profile's, a stereotype's and a metaclass's kind; each element's stereotypes and tags
  word: (model, id) => { const x = prPdfIdx(model).at.get(id);
    return !x ? null : x.type === 'uml.Stereotype' ? (PR_OBJ(x.props) && x.props.isAbstract === true ? 'Stereotype (abstract)' : 'Stereotype') : x.type === 'uml.MetaclassReference' ? 'Metaclass' : x.type === 'uml.Profile' ? 'Profile' : null; },
  // an element drawn as a profiled classifier prints what it draws, nothing more (a class with no stereotype: no row, not its
  // members, which the view does not draw; audit 27); a comment and a closed package with none, their own rows
  rows: (model, view, id) => { const I = prPdfIdx(model), x = I.at.get(id); if (!x) return null; const r = prRows(model, x, I); return r.length || !(x.type === 'uml.Comment' || OWN_BOXES.includes(x.type)) ? r : null; },
  edits: { add: prAdd, connect: prConnect, rename: classRename, field: classNameField, owner: classOwner },
});

export { PR_TYPE, PR_RULES, prGeo, prProblems, prDescribe, prAdd, prConnect, prRows };
