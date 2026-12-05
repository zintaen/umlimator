import { jsonText } from '../core/model.js';
/* ---------- interaction semantics, shared by uml.sequence and uml.communication (work package 3.1) ----------
   What a view's messages mean, with no layout and no DOM (notes/stage-3.md §3.2, §5.2, §6.3; model.md rows 11 and 12):
   the occurrences in time order with the operands they lie in, the activation bars by the five rules of
   notes/spike-sequence.md §2.3, the message numbers (S8), the call a new reply answers, and the rules both types check.
   A sequence view's `edges` holds its occurrences inline; a communication view's names model edges, connectors first,
   which the walk passes over. Ships in lib/umlimator-all.js only. */

const IA_ARR = x => (Array.isArray(x) ? x : []), IA_OBJ = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const SORTS = ['call', 'async', 'reply', 'create', 'delete'];

/* The occurrence walk: { occ, ops }. occ, in time order: { id, i, r, path, el, message, from, to, sort, replyTo, parent },
   where i is the entry's index in view.edges (a slot's index), r its row among the occurrences, path where validate()
   finds it, sort one of SORTS (any other is a call) and null on an interaction use. ops: operand id → { id, el, fragment } */
function interactionWalk(model, view, byIdOpt = null, viOpt = null) {
  const views = viOpt != null ? null : IA_ARR(model && model.views);
  const vi = viOpt != null ? viOpt : (views.includes(view) ? views.indexOf(view) : views.findIndex(v => IA_OBJ(v) && IA_OBJ(view) && v.id === view.id));
  const byId = byIdOpt || new Map(), ops = new Map(), occ = [], seen = new Set();
  if (!byIdOpt) IA_ARR(model && model.edges).forEach((e, k) => { if (IA_OBJ(e) && !byId.has(e.id)) byId.set(e.id, [e, `edges[${k}]`]); });
  IA_ARR(view && view.fragments).forEach(f => { if (IA_OBJ(f)) IA_ARR(f.members).forEach(o => { if (IA_OBJ(o) && !ops.has(o.id)) ops.set(o.id, { id: o.id, el: o, fragment: f }); }); });
  IA_ARR(view && view.edges).forEach((x, i) => {
    const [el, path] = typeof x === 'string' ? byId.get(x) || [] : [x, `views[${vi}].edges[${i}]`];
    const message = IA_OBJ(el) && el.type === 'uml.Message'; // one with no id, or a message with no ends, is the core's error (src/core/model.js)
    if (!IA_OBJ(el) || seen.has(el) || !seen.add(el) || el.id == null || (message ? el.from == null || el.to == null : el.type !== 'uml.InteractionUse')) return;
    const p = IA_OBJ(el.props) ? el.props : {};
    occ.push({ id: el.id, i, r: occ.length, path, el, message, from: el.from, to: el.to,
      sort: message ? (SORTS.includes(p.sort) ? p.sort : 'call') : null, replyTo: p.replyTo ?? null, parent: el.parent ?? null });
  });
  return { occ, ops };
}

// an operand and every operand around it, innermost first (a cycle in `parent` stops the walk)
function operandChain(w, id) {
  const out = []; while (id != null && w.ops.has(id) && !out.includes(id)) { out.push(id); id = w.ops.get(id).fragment.parent; }
  return out;
}
/* whether what lies in operand p, first, and what lies in operand q, after it, never both happen (null: the top level): they
   lie in different operands of one alt, or p in a break that q follows in the operand around it, or at the top level for a
   break there. UML 2.5.1 17.6.3: a break operand is performed instead of the rest of the fragment around it (audit 55) */
const apart = (w, p, q) => { const cq = operandChain(w, q);
  return operandChain(w, p).some(a => { const F = w.ops.get(a).fragment, op = IA_OBJ(F.props) ? F.props.operator : null, inF = cq.some(b => w.ops.get(b).fragment === F);
    return op === 'alt' ? inF && !cq.includes(a) : op === 'break' && !inF && (!w.ops.has(F.parent) || cq.includes(F.parent)); }); };

/* Activations, derived by intervals (notes/spike-sequence.md §2.3): { head, call, to, a, b, depth }, a and b the rows of
   the call that opens it and the message that closes it */
function iaMinPush(h, x) {
  let i = h.length; h.push(x);
  while (i > 0) { const p = (i - 1) >> 1; if (h[p] <= x) break; h[i] = h[p]; i = p; }
  h[i] = x;
}
function iaMinPop(h) {
  const last = h.pop();
  if (!h.length) return;
  let i = 0; const n = h.length;
  while (true) {
    const l = i * 2 + 1, r = l + 1; let s = i;
    if (l < n && h[l] < last) s = l;
    if (r < n && h[r] < (s === i ? last : h[l])) s = r;
    if (s === i) break;
    h[i] = h[s]; i = s;
  }
  h[i] = last;
}
function iaMaxPush(h, x) {
  let i = h.length; h.push(x);
  while (i > 0) { const p = (i - 1) >> 1; if (h[p].a >= x.a) break; h[i] = h[p]; i = p; }
  h[i] = x;
}
function iaMaxPop(h) {
  const top = h[0], last = h.pop();
  if (h.length) {
    let i = 0; const n = h.length;
    while (true) {
      const l = i * 2 + 1, r = l + 1; let s = i;
      if (l < n && h[l].a > last.a) s = l;
      if (r < n && h[r].a > (s === i ? last.a : h[l].a)) s = r;
      if (s === i) break;
      h[i] = h[s]; i = s;
    }
    h[i] = last;
  }
  return top;
}
function barsOf(w) {
  const ms = w.occ.filter(o => o.message), bars = [];
  // Pre-index replies, per-lifeline touching messages, and next sent row per caller in O(N) so each call resolves in O(log N)
  const lastReply = new Map(), touch = new Map(), nextR = new Array(ms.length);
  const putTouch = (id, m) => { let a = touch.get(id); if (!a) { a = []; touch.set(id, a); } a.push(m); };
  for (let k = 0; k < ms.length; k++) {
    const m = ms[k];
    if (m.sort === 'reply' && m.replyTo != null) lastReply.set(m.replyTo, m);
    putTouch(m.from, m);
    if (m.to !== m.from) putTouch(m.to, m);
  }
  const nextFrom = new Map();
  for (let k = ms.length - 1; k >= 0; k--) {
    const m = ms[k];
    nextR[k] = nextFrom.get(m.from);
    nextFrom.set(m.from, m.r);
  }
  for (let k = 0; k < ms.length; k++) {
    const c = ms[k];
    if (c.sort !== 'call') continue; // 1: a call opens one on its receiver at its row; 4: nothing else opens one
    let end = lastReply.get(c.id);
    if (end && end.r <= c.r) end = undefined; // 2: the last reply naming it, in any operand
    if (!end && c.from !== c.to) { // 3: back when its caller next sends, after the receiver's own last message before that; a self-call at once
      const until = nextR[k] ?? Infinity, T = touch.get(c.to);
      if (T && T.length) {
        let idx = -1;
        if (T[T.length - 1].r < until) idx = T.length - 1;
        else {
          let lo = 0, hi = T.length - 1;
          while (lo <= hi) { const mid = (lo + hi) >> 1; if (T[mid].r < until) { idx = mid; lo = mid + 1; } else hi = mid - 1; }
        }
        if (idx >= 0 && T[idx].r > c.r) end = T[idx];
      }
    }
    end = end || c; bars.push({ head: c.to, call: c.id, to: end.id, a: c.r, b: end.r, self: c.from === c.to });
  }
  /* 5: one level deeper for each bar of its lifeline it starts inside (for bars that nest, the ones that contain it). A bar
     that opens on the row another closes on (rule 3 closes one on an incoming call) only touches it, unless it is a
     self-call: that one is sent from inside the bar and comes back into it */
  const open = new Map();
  for (const x of bars) {
    let h = open.get(x.head);
    if (!h) { h = []; open.set(x.head, h); }
    while (h.length && (h[0] < x.a || (!x.self && h[0] === x.a))) iaMinPop(h);
    x.depth = 1 + h.length;
    iaMinPush(h, x.b);
  }
  return bars;
}

/* The bars of a view, time-axis input (notes/stage-3.md §3.2): [{ head, from, to, depth }], from and to occurrence ids,
   depth 1 for a bar inside no other */
const activationBars = (model, view) => barsOf(interactionWalk(model, view)).map(({ head, call, to, depth }) => ({ head, from: call, to, depth }));

/* Message numbers (S8): a message's place among the messages sent in the activation it is sent from, replies included,
   after that activation's call's number; 1, 2 … at the top level. Map: message id → '1.1.2'. On the diff page a message
   diff() put back removed (change "removed") takes no place: the live ones are numbered as the model after the change numbers
   them, and a removed one keeps the number it had among them all, as before (audit 48). "removed" in any letter case, as it is
   drawn (audit 50: "Removed" drawn removed and numbered live) */
const IA_GONE = x => x !== null && typeof x === 'object' && typeof x.change === 'string' && x.change.toLowerCase() === 'removed';
function messageNumbers(model, view) {
  const E = Array.isArray(model && model.edges) ? model.edges : [], V = view && Array.isArray(view.edges) ? view.edges : null;
  if (E.some(IA_GONE) || (V && V.some(IA_GONE))) {
    const gone = new Set([...E, ...(V || [])].filter(IA_GONE).map(e => e.id)), live = e => !(IA_GONE(e) || (typeof e === 'string' && gone.has(e)));
    const all = ianumber({ ...model, edges: E.filter(live) }, V ? { ...view, edges: V.filter(live) } : view), was = ianumber(model, view);
    gone.forEach(id => { if (was.has(id) && !all.has(id)) all.set(id, was.get(id)); });
    return all;
  }
  return ianumber(model, view);
}
function ianumber(model, view) {
  const w = interactionWalk(model, view), bars = barsOf(w), num = new Map(), count = new Map();
  // Sweep active bars per lifeline using a max-heap by start row (a) with lazy deletion of ended bars (b < m.r)
  const open = new Map();
  let bi = 0;
  w.occ.forEach(m => { if (!m.message) return;
    while (bi < bars.length && bars[bi].a <= m.r) {
      const b = bars[bi++];
      let h = open.get(b.head); if (!h) { h = []; open.set(b.head, h); }
      iaMaxPush(h, b);
    }
    const h = open.get(m.from);
    let act = null;
    if (h) {
      let skipped;
      while (h.length) {
        if (h[0].b < m.r) { iaMaxPop(h); continue; }
        if (h[0].call === m.id) { (skipped ||= []).push(iaMaxPop(h)); continue; }
        act = h[0]; break;
      }
      if (skipped) for (const b of skipped) iaMaxPush(h, b);
    }
    const k = act ? act.call : null, n = (count.get(k) || 0) + 1; count.set(k, n);
    num.set(m.id, act ? `${num.get(act.call)}.${n}` : `${n}`); });
  return num;
}

/* The call a new reply from `from` to `to` answers (§5.2): the latest call from its receiver to its sender before the
   slot `at` ({ index, parent }; absent: the end) that no reply answers, where a reply, or a call, that never happens with
   the slot (another operand of an alt, a break the slot follows, or one the slot lies in and the reply follows) does not
   count. Its id, or null */
function replyCallFor(model, view, from, to, at) {
  const w = interactionWalk(model, view), ms = w.occ.filter(o => o.message), idx = at && at.index != null ? at.index : Infinity, where = at ? at.parent ?? null : null;
  const repliesByCall = new Map();
  for (const r of ms) if (r.sort === 'reply' && r.replyTo != null) {
    let a = repliesByCall.get(r.replyTo); if (!a) { a = []; repliesByCall.set(r.replyTo, a); } a.push(r);
  }
  for (let k = ms.length - 1; k >= 0; k--) { const c = ms[k];
    if (c.i < idx && c.sort === 'call' && c.from === to && c.to === from && !apart(w, c.parent, where)
      && !(repliesByCall.get(c.id) || []).some(r => r.r > c.r && !(r.i < idx ? apart(w, r.parent, where) : apart(w, where, r.parent)))) return c.id; }
  return null;
}

/* ---- the shared validators (notes/stage-3.md §4.3, §6.4). Each problem: { level, rule, path, message, ids }, as in
   src/uml/class.js. In a communication view there are no operands, so reply-once holds a call to one reply ---- */
const INTERACTION_RULES = {
  'reply-call': 'a reply names an earlier call of the view in replyTo, and goes back along it',
  'reply-once': 'two replies to one call lie in different operands of one alt, or the first in a break the second follows',
  'create-once': 'a lifeline is created at most once, by the first message to or from it, never by itself',
  'delete-once': 'a lifeline is deleted at most once, by the last message to or from it, never by itself',
  sort: 'a message\'s sort is call, async, reply, create or delete; any other is drawn as a call',
};
function interactionProblems(model, view, w = interactionWalk(model, view)) {
  const ms = w.occ.filter(o => o.message), byId = new Map(ms.map(m => [m.id, m])), replies = new Map(), out = [];
  const nm = m => `${m.id}${m.el.label != null && m.el.label !== '' ? ` ("${m.el.label}")` : ''}`;
  const say = (rule, m, at, ids, msg, level = 'error') => out.push({ level, rule, path: m.path + at, ids: ids.filter(x => x != null), message: `${rule}: ${msg}` });
  // each lifeline's messages in row order (ms is), a message's place among its receiver's, and its first create: create-once and
  // delete-once look at the receiver's earlier or later messages alone, not every message (audit 68: linear in creates and deletes)
  const along = new Map(), place = new Map(), firstMade = new Map(), put = (k, m) => { if (!along.has(k)) along.set(k, []); along.get(k).push(m); };
  ms.forEach(m => { put(m.from, m); if (m.to !== m.from) put(m.to, m); place.set(m, along.get(m.to).length - 1); if (m.sort === 'create' && !firstMade.has(m.to)) firstMade.set(m.to, m); });
  ms.forEach(m => {
    const raw = IA_OBJ(m.el.props) ? m.el.props.sort : undefined, c = byId.get(m.replyTo);
    if (!SORTS.includes(raw)) say('sort', m, '.props.sort', [m.id], `${nm(m)} has ${raw === undefined ? 'no sort' : `sort ${jsonText(raw)}`}, not one of ${SORTS.join(', ')}: it is drawn as a call`, 'warning');
    if (m.sort === 'reply') {
      if (m.replyTo == null) say('reply-call', m, '.props', [m.id], `${nm(m)} names no call in replyTo`, 'warning');
      else if (!c || c.r > m.r || c.sort !== 'call') say('reply-call', m, '.props.replyTo', [m.id, c && c.id], `${nm(m)} answers ${jsonText(m.replyTo)}, which is not an earlier call of this view`);
      else if (m.from !== c.to || m.to !== c.from) say('reply-call', m, '', [m.id, c.id], `${nm(m)} runs from ${m.from} to ${m.to}, not back along ${nm(c)} (${c.from} to ${c.to})`);
      if (c && c.sort === 'call' && c.r < m.r) {
        const was = replies.get(c.id), e = was && was.find(o => !apart(w, o.parent, m.parent));
        if (e) say('reply-once', m, '.props.replyTo', [c.id, e.id, m.id], `${nm(e)} and ${nm(m)} both answer ${nm(c)}, and do not lie in different operands of one alt, nor the first in a break the second follows`);
        if (was) was.push(m); else replies.set(c.id, [m]); } }
    // a lifeline does not create or delete itself: the connect hook refuses one, so validate reports one (audit 12)
    // one alt's operands exclude each other, as for reply-once, and a break what follows it; but the head is drawn at the first create, so nothing reaches
    // the lifeline before that, in any operand (audit 10)
    if ((m.sort === 'create' || m.sort === 'delete') && m.to != null && m.from === m.to) say(m.sort + '-once', m, '', [m.id, m.to], `${nm(m)} ${m.sort}s ${m.to}, its own sender: a lifeline does not ${m.sort} itself`);
    else if (m.sort === 'create' && m.to != null) { const head = firstMade.get(m.to) === m, L = along.get(m.to), p = place.get(m);
      let e; for (let k = 0; k < p && !e; k++) if (head || !apart(w, L[k].parent, m.parent)) e = L[k];
      if (e) say('create-once', m, '', [m.id, m.to, e.id], e.sort === 'create' && e.to === m.to ? `${m.to} is created twice, by ${nm(e)} and ${nm(m)}` : `${nm(m)} creates ${m.to}, but ${nm(e)} reaches it first`); }
    else if (m.sort === 'delete' && m.to != null) { const L = along.get(m.to); let e; for (let k = place.get(m) + 1; k < L.length && !e; k++) if (!apart(w, m.parent, L[k].parent)) e = L[k];
      if (e) say('delete-once', m, '', [m.id, m.to, e.id], e.sort === 'delete' && e.to === m.to ? `${m.to} is deleted twice, by ${nm(m)} and ${nm(e)}` : `${nm(m)} deletes ${m.to}, but ${nm(e)} reaches it later`); }
  });
  return out;
}

/* ---- what a delete takes from every view (audit 34): one count for the sequence, communication and timing hint lines ---- */
// every change, message and constraint in the model, by kind, once each by id: the timing views' timelines, and the messages of its
// edges and every view's. A lifeline's states and the core's cascade reach all of them, not one view's (audit 33)
const interactionEvery = model => { const vs = IA_ARR(model && model.views).filter(IA_OBJ), tl = vs.filter(v => v.diagram === 'uml.timing' && IA_OBJ(v.timeline)).map(v => v.timeline);
  const one = xs => [...new Map(xs.filter(x => IA_OBJ(x) && typeof x.id === 'string').map(x => [x.id, x])).values()];
  return { change: one(tl.flatMap(t => IA_ARR(t.changes))), constraint: one(tl.flatMap(t => IA_ARR(t.constraints))),
    message: one([...IA_ARR(model && model.edges), ...vs.flatMap(v => IA_ARR(v.edges))]).filter(e => e.type === 'uml.Message'),
    // and every connector, the model's and a view's own: a deleted lifeline takes its connectors from every communication view (audit 35)
    connector: one([...IA_ARR(model && model.edges), ...vs.flatMap(v => IA_ARR(v.edges))]).filter(e => e.type === 'uml.Connector') }; };
// what the commands took, read off the model after (next): each kind's elements the model held and holds no more, anywhere
const interactionGone = (model, next) => { const was = interactionEvery(model), still = new Set(Object.values(interactionEvery(next)).flat().map(x => x.id));
  return Object.fromEntries(Object.entries(was).map(([w, xs]) => [w, xs.filter(x => !still.has(x.id))])); };
// "4 changes and 1 constraint": the counts that are not 0, in that order (k: kind → count)
const interactionCounts = (k, kinds = ['message', 'connector', 'change', 'constraint']) => kinds.filter(w => k[w]).map(w => `${k[w]} ${k[w] === 1 ? w : w + 's'}`).join(', ').replace(/, ([^,]*)$/, ' and $1');

export { IA_GONE, interactionWalk, activationBars, messageNumbers, replyCallFor, INTERACTION_RULES, interactionProblems, interactionEvery, interactionGone, interactionCounts };
