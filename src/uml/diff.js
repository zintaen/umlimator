import { TYPED } from '../core/registry.js';
import { canon } from '../map/diff.js';

/* ---------- diff()'s words for typed models (C10, risks.md M11) ----------
   Only lib/umlimator-all.js holds this file: it fills TYPED.diff and TYPED.order (registry.js), which diff() (src/map/diff.js)
   asks. Where order means something, a reorder reads "moves": a member of an element (an attribute, a slot, a port), a
   message or an interaction use among a sequence view's lines, a message among a communication view's `edges` (its ids, which
   number the messages; the model's `edges` order means nothing). A line that
   only changes its operand reads "moves … into …" (or "out of …"), as a re-own does. A sequence view's combined fragments
   read added, removed and changed. Maps have none of these, and are diffed as before. */
const UD_ARR = x => (Array.isArray(x) ? x : []), UD_OBJ = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const UD_ORDERED = new Set(['uml.Message', 'uml.InteractionUse']);
const UD_KEY = (x, i) => x.id != null ? String(x.id) : '#' + i;
// what moved from `old` to `now`, both keyed lists: the kept items not on a longest run in their old order, each with the
// kept item now before it (null: first). O(n²), fine for a view's messages or an element's members
function udMoved(old, now) {
  const at = new Map(old.map((x, i) => [UD_KEY(x, i), i])), kept = now.map((x, i) => [x, at.get(UD_KEY(x, i))]).filter(k => k[1] != null);
  const len = kept.map(() => 1), prev = kept.map(() => -1);
  kept.forEach((k, i) => { for (let j = 0; j < i; j++) if (kept[j][1] < k[1] && len[j] + 1 > len[i]) { len[i] = len[j] + 1; prev[i] = j; } });
  const run = new Set(); for (let i = len.indexOf(Math.max(0, ...len)); i >= 0; i = prev[i]) run.add(i);
  return kept.flatMap((k, i) => run.has(i) ? [] : [[k[0], i ? kept[i - 1][0] : null]]);
}
const UD_WHAT = (x, name) => String(x.label ?? (x.props && (x.props.trigger ?? x.props.name)) ?? (x.from != null ? `the message from ${name(x.from)} to ${name(x.to)}` : x.id));

// a changed card or line (o before, x after): its own words, or nothing for diff()'s
TYPED.diff = (o, x, name, models) => {
  if (!x.type) return;
  const keys = [...new Set([...Object.keys(o), ...Object.keys(x)])].filter(k => canon(o[k]) !== canon(x[k]));
  if (keys.join() === 'members') { const a = UD_ARR(o.members).filter(UD_OBJ), b = UD_ARR(x.members).filter(UD_OBJ);
    const same = a.length === b.length && canon([...a].map(canon).sort()) === canon([...b].map(canon).sort());
    const r = same ? udMoved(a, b).map(([m, p]) => `moves ${UD_WHAT(m, name)} ${p ? 'after ' + UD_WHAT(p, name) : 'to the top'} in ${name(x.id)}`) : [];
    if (r.length) return r; } // no move found (members with no ids, or the same id twice): "changes X (members)" as before
  if (keys.join() === 'parent' && UD_ORDERED.has(x.type) && x.from != null) { // a message into or out of an operand
    const ops = new Map(models.flatMap(m => UD_ARR(m && m.views)).flatMap(v => UD_ARR(v && v.fragments)).flatMap(f => UD_ARR(f && f.members)).filter(UD_OBJ).map(op => [op.id, op]));
    const op = id => String((ops.get(id) || {}).label ?? id);
    return [`moves ${UD_WHAT(x, name)} ${x.parent != null ? 'into ' + op(x.parent) : 'out of ' + op(o.parent)}`]; }
};

// the order of lines, and a sequence view's fragments: each move or fragment said, a moved line marked changed (its
// edited dot), and the views that show it touched
TYPED.order = (A, out, views, V0, said, touched, name) => {
  const lines = (old, now, v) => { const f = l => UD_ARR(l).filter(e => UD_OBJ(e) && UD_ORDERED.has(e.type) && e.change !== 'removed');
    udMoved(f(old), f(now)).forEach(([e, p]) => { said.push(`moves ${UD_WHAT(e, name)} ${p ? 'after ' + UD_WHAT(p, name) : 'to the start'}`);
      Object.assign(e, { change: 'changed', edited: true });
      touched.add(v.id); }); };
  const E0 = new Map(UD_ARR(A.edges).filter(UD_OBJ).map(e => [e.id, e])), E1 = new Map(UD_ARR(out.edges).filter(UD_OBJ).map(e => [e.id, e]));
  const own = (l, E) => UD_ARR(l).map(e => (typeof e === 'string' ? E.get(e) : e)); // a view's model lines by id (a communication view's messages)
  views.forEach(v => { const o = v && V0.get(v.id); if (!o) return;
    if (Array.isArray(v.edges)) lines(own(o.edges, E0), own(v.edges, E1), v);
    const F0 = new Map(UD_ARR(o.fragments).filter(UD_OBJ).map(f => [f.id, f])), F1 = new Map(UD_ARR(v.fragments).filter(UD_OBJ).map(f => [f.id, f]));
    const op = f => `the ${(f.props && f.props.operator) || 'combined'} fragment`;
    F1.forEach((f, id) => { const g = F0.get(id); if (g && canon(g) === canon(f)) return;
      said.push(g ? `changes ${op(g)} (${[...new Set([...Object.keys(g), ...Object.keys(f)])].filter(k => canon(g[k]) !== canon(f[k])).join(', ')})` : `adds ${op(f)}`); touched.add(v.id);
      if (f.change == null) f.change = g ? 'changed' : 'added'; }); // its frame drawn so, as a card is (audit 45)
    F0.forEach((f, id) => { if (!F1.has(id)) { said.push(`removes ${op(f)}`); touched.add(v.id); } });
    // the changes of a lifeline removed from the view (deleted, as apply() deletes its changes with it) back in their place,
    // marked removed, so its lane is drawn as it was and the constraints on them with it (audit 51). A change taken out of a
    // lifeline that stays is not: drawn back, it would change the steps the lane draws
    const S0 = UD_OBJ(o.timeline) ? UD_ARR(o.timeline.changes) : [], S1 = UD_OBJ(v.timeline) ? UD_ARR(v.timeline.changes) : null;
    const S0By = new Map(S0.filter(c => UD_OBJ(c) && typeof c.id === 'string').map(c => [c.id, c]));
    const chVal = c => { const r = {}; Object.keys(c).forEach(k => { if (k !== 'change' && k !== 'edited' && c[k] !== undefined) r[k] = c[k]; }); return r; };
    const udSame = (a, b) => {
      if (Object.is(a, b)) return true;
      if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
      if (Array.isArray(a) !== Array.isArray(b)) return false;
      if (Array.isArray(a)) return a.length === b.length && a.every((v, i) => udSame(v, b[i]));
      const ka = Object.keys(a), kb = Object.keys(b);
      return ka.length === kb.length && ka.every(k => Object.hasOwn(b, k) && udSame(a[k], b[k]));
    };
    const ov = UD_OBJ(v.nodeOverrides) ? v.nodeOverrides : {}, N1 = new Map([...UD_ARR(out.nodes), ...UD_ARR(v.nodes)].filter(UD_OBJ).map(n => [n.id, n]));
    const gone = l => typeof l === 'string' && ((Object.hasOwn(ov, l) && UD_OBJ(ov[l]) && ov[l].change === 'removed') || (N1.get(l) || {}).change === 'removed');
    if (S1) {
      let marked = false;
      const res = S1.map(c => {
        if (!UD_OBJ(c) || typeof c.id !== 'string') return c;
        const p = S0By.get(c.id), next = !p ? 'added' : !udSame(chVal(p), chVal(c)) ? 'changed' : c.change === 'planned' ? 'planned' : null;
        if (!next) { if (c.change == null) return c; marked = true; const { change: _drop, ...clean } = c; return clean; }
        if (c.change === next) return c;
        marked = true;
        return { ...c, change: next };
      });
      const ids = new Set(res.filter(UD_OBJ).map(c => c.id)); let at = 0, put = false;
      if (S0.some(c => UD_OBJ(c) && typeof c.id === 'string' && gone(c.lifeline))) S0.forEach(c => {
        if (!UD_OBJ(c) || typeof c.id !== 'string') return;
        if (ids.has(c.id)) { at = res.findIndex(x => UD_OBJ(x) && x.id === c.id) + 1; return; }
        if (gone(c.lifeline)) { res.splice(at++, 0, { ...c, change: 'removed' }); put = true; } });
      if (marked || put) { v.timeline = { ...v.timeline, changes: res }; touched.add(v.id); } }
    // a timing view's time and duration constraints (timeline.constraints), drawn by their own ids: marked added or changed, and
    // one removed back in its place, marked removed, as a sequence view's own messages are (audit 49). The view says "(timeline)"
    const T0 = UD_OBJ(o.timeline) ? UD_ARR(o.timeline.constraints) : [], T1 = UD_OBJ(v.timeline) ? UD_ARR(v.timeline.constraints) : null;
    if (T1 && canon(T0) !== canon(T1)) { const id = c => (UD_OBJ(c) && typeof c.id === 'string' ? c.id : null), C0 = new Map(T0.filter(id).map(c => [c.id, c])), ids = new Set(T1.map(id).filter(Boolean));
      const chIds = new Set(UD_ARR(v.timeline && v.timeline.changes).filter(c => UD_OBJ(c) && typeof c.id === 'string').map(c => c.id));
      const okCon = c => c.type === 'uml.TimeConstraint' ? chIds.has(c.from) && c.to == null : c.type === 'uml.DurationConstraint' ? chIds.has(c.from) && chIds.has(c.to) : false;
      const res = T1.map(c => { const g = id(c) && C0.get(c.id); return !id(c) || (g && canon(g) === canon(c)) ? c : { ...c, change: g ? 'changed' : 'added' }; });
      let at = 0; T0.forEach(c => { if (!id(c)) return; if (ids.has(c.id)) { at = res.findIndex(x => id(x) === c.id) + 1; return; }
        if (okCon(c)) res.splice(at++, 0, { ...c, change: 'removed' }); });
      if (Array.isArray(v.timeline.constraints) || res.length) { v.timeline = { ...v.timeline, constraints: res }; touched.add(v.id); } }
  });
};
