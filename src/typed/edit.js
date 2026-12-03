import { isRec } from '../canvas/edit.js';
import { TYPED } from '../core/registry.js';
import { arrOf } from '../map/validate.js';
import { labelOr } from '../core/model.js';

/* A type's editing hooks on the canvas (work package 3.4, notes/stage-3.md §5.1). Only lib/umlimator-all.js holds this file
   (risks.md C5): it fills TYPED.edit (registry.js), which typedEditor (src/canvas/edit.js) calls with its gestures, I, to take
   some over, and c, what they need of its insides. Without it a typed view is edited as in 0.17.0.
   Each hook of the type's `edits` returns commands (one transaction, emitted as an `edit` event), { commands, say } (emitted,
   and `say` said on the hint line), null to leave the gesture to the default, or { error }, said on the hint line, with
   nothing emitted (S5):
   - connect(model, view, from, to, at, line): a line drawn by pointer (at: the slot nearest the release) or by L (the slot
     after the element selected, else the last). A line from an element to itself is drawn too, by pointer or by typing its
     own name after L (a self-message, a reflexive association). A press on a lifeline's stem (SHAPE.lifeline's .ll-hit)
     draws a line too, released on another stem or its own.
   - moveTo(model, view, id, at): a card or line dropped (the slot nearest the drop: a line's pointer, a card's edge that
     leads the move; a card's at also holds pt, the point its centre was dropped at, and col, how many of the view's other
     cards (nodeIds) are drawn left of pt, measured on the canvas in the host's font), Alt + arrows ({ by: [dx, dy] }), or a
     member's ↑ and ↓ in the panel and Alt + Up/Down on it ({ by: [0, ±1] }; null: the member list's own move). Null: the
     card's pin, as before, unless the type has layout.pins false.
   - wrap(model, view, ids, kind): W, then a picker of the type's `wraps` (strings, or entries with a label).
   - add(model, view, entry, label, at): the palette and N, once the name is typed; at as for L, with sel, the ids selected.
   - owner(model, view, id, parent): the properties panel's Owner field set to parent (null: none), and, where the type has
     no moveTo or its moveTo gives null (audit 76), a card dropped into another box (parent: the box's element, else the
     view's subject or none). Null: reparent,
     and the removal of a pin it had, as before (a BPMN activity's boundary events move with it, audit 18).
   - remove(model, view, ids, fromModel): Delete (fromModel false), Shift + Delete, the panel's buttons, a member row's ✕ and the outline's ✕.
   - rename(model, view, id, text): F2 or a double-click on a selected element, Enter with the text typed (I.label). Null:
     set label, as before (notes/stage-4.md §12.1). An id may be a geometry id no element has (a port on a part,
     `<part>-><port>`, notes/stage-5.md §6): rename, remove and key hear it as drawn, and map it back themselves. An
     emptied field reaches rename only where rename.empty(model, view, id) is true (the timing ruler: no unit); else nothing.
   - member(model, view, owner, id, text): Enter or a change on a row of the panel's Members (id: the member's; null for the
     New member field), owner the element selected, text trimmed, before the panel commits it (notes/stage-5.md §12.1, S13).
     Null: the type's member.add or member.edit, as before. An { error } also marks the row invalid; a row read by the hook
     is cleared (New member) or kept as typed, after a pick's choice. Not asked for an empty row (the panel's own).
   - field(model, view, id, path, value): a field of the properties panel set (the Name field, path 'label'; a schema field,
     its path), before the panel emits the set. Null: the set, as before (a SysML part's Name renames its association's role
     too, audit 37). Not asked for a member row (member) or the Owner field (owner).
   - key(model, view, ids, key): a key (e.key) with no Alt, Ctrl or Meta on a selection (ids, as remove's), before the
     canvas's own (S11). Null: the canvas's. Asked only when the host lets the view be renamed (B on an interface sets present).
     It hears every such key first, Escape, Tab, Enter (a focused ring's, before the ring selects) and the arrows too, and
     only e.key (Shift + Delete reads as Delete): return null for the keys the type does not own.
   Any hook may also return { pick: [label, …], then: i => result }: a picker of the labels opens under the element selected
   (else the view's first node), and the index chosen goes to then, whose result is read as the hook's; an empty pick is
   said and does nothing. A palette entry with name: false is added with no name field (add gets an empty label; with no
   add hook, the element has no label). moveTo's at, for a card dropped or Alt + arrows, holds geo, the canvas's geometry.
   V on a selected node whose palette entry has opens (a diagram kind, 'uml.sequence'), under rename: a picker of the
   model's views of that kind, then set opensView.
   A slot is an entry of the geometry's `slots` ({ index, y, parent, after }, src/layout/timeaxis.js; x too where a type has
   one); with none, at is null. A view's fragments (view.fragments) are elements too: selected, they show their properties and
   their members (operands) in the panel, as a card does; a double-click on a selected member drawn as a card (an operand's
   guard), on a selected lifeline's name, or on a selected line, renames it, as F2 does. */

const DIR = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

TYPED.edit = (I, c) => {
  const { api, model, view, hook, emit } = c, base = { ...I }, can = api.can;
  I.self = true;
  const slots = () => arrOf((api.geo() || {}).slots).filter(isRec);
  const near = (x, y) => { let best = null, bd = Infinity; // the slot nearest a point of the picture
    slots().forEach(s => { const d = Math.abs(s.y - y) + (Number.isFinite(s.x) ? Math.abs(s.x - x) : 0); if (d < bd) { bd = d; best = s; } }); return best; };
  const keyAt = () => { const S = slots(), s = api.sel(), id = s && (s.id ?? arrOf(s.ids)[0]); return S.find(x => x.after != null && x.after === id) || S.at(-1) || null; };
  const world = ev => { const r = api.stage.getBoundingClientRect(); return api.cam().toWorld(ev.clientX - r.left, ev.clientY - r.top); };
  // what a hook returned: null, the default; { error }, said; else its commands
  const ran = (r, dflt = () => true) => { if (r == null) return dflt();
    if (isRec(r) && Array.isArray(r.pick) && typeof r.then === 'function') return choose(r.pick, i => ran(r.then(i), dflt));
    if (isRec(r) && r.error != null) { api.status(String(r.error)); api.say(String(r.error)); return false; }
    if (isRec(r) && Array.isArray(r.commands)) { if (r.say != null) { api.status(String(r.say)); api.say(String(r.say)); } return emit(r.commands); }
    return emit(arrOf(r)); };
  I.ran = ran; // connect's result, read by the core's addLine
  // a picker of labels under the node at, else the element selected, else the view's first node, opened once the gesture is over (a name
  // field closing takes the focus back, which would close it). ponytail: a view with no node has nothing to hold it, so
  // nothing opens; c.picker taking a point would lift that
  function choose(labels, done, name = 'Choose', at) { const g = api.geo(), s = api.sel(), by = g.byId || {}; at ??= s && Object.hasOwn(by, s.id) ? s.id : (g.nodes[0] || {}).id;
    if (!labels.length || at == null || !Object.hasOwn(by, at) || !api.cam()) { api.status('Nothing to choose from'); api.say('Nothing to choose from'); return false; }
    const opts = labels.map(l => ({ label: String(l) }));
    queueMicrotask(() => { c.picker(at, opts, t => done(opts.indexOf(t))); const m = api.stage.querySelector('.um-pick'); if (m) m.setAttribute('aria-label', name); });
    return true; }

  I.connect = (from, to, ev, at) => base.connect(from, to, ev, at !== undefined ? at : ev ? near(...world(ev)) : keyAt());
  I.drop = (n, hint, into, from) => { const h = hook('moveTo'), dy = hint.y - (n.y + n.h / 2);
    // a drop into another box is a new owner, which the owner hook guards as it guards the Owner field (cloud, audit 19), and
    // so does a moveTo's default (null): TYPED.owns, the rule on a stereotype's owner, in every view (audit 46)
    const re = !c.stays(n.id, into, from) && can('move'), to = () => { const m = model(), v = view(); return arrOf(m.nodes).some(x => isRec(x) && x.id === into) ? into : v.subject ?? null; };
    // and the owner hook asked too where a moveTo gives null, as for a component, whose moveTo places only ports (audit 76)
    const o = hook('owner'), dflt = () => (re ? ran(owns(n.id, to()) ?? (o ? o(model(), view(), n.id, to()) : null), () => base.drop(n, hint, into, from)) : base.drop(n, hint, into, from));
    const g = api.geo(), col = arrOf((view() || {}).nodeIds).filter(id => id !== n.id && isRec(g.byId[id]) && g.byId[id].x + g.byId[id].w / 2 < hint.x).length;
    if (!h || !can('move')) return dflt();
    // a moveTo's own reparent is asked of TYPED.owns too (a stereotype dropped into a state or a partition, audit 47)
    const r = h(model(), view(), n.id, { ...near(hint.x, hint.y + Math.sign(dy) * n.h / 2), pt: [hint.x, hint.y], col, geo: g }), cs = Array.isArray(r) ? r : isRec(r) && Array.isArray(r.commands) ? r.commands : [];
    return ran(cs.map(x => isRec(x) && x.op === 'reparent' && owns(x.id, x.parent)).find(Boolean) ?? r, dflt); };
  I.addNode = (i, name) => { const h = hook('add'), t = c.nodeTypes()[i], cam = api.cam(); if (!t || !can('add') || !cam || (!h && t.name !== false && name === undefined)) return base.addNode(i);
    const s = keyAt(), at = s && { ...s, sel: c.picks() }; // where the selection is now, before the name field takes the focus
    const go = label => ran(h && h(model(), view(), t, label, at), () => emit([{ op: 'add', element: { ...c.typed(t, 'node'), ...(label ? { label } : {}) }, view: api.view() }]));
    if (typeof name === 'string') return go(name);
    if (t.name === false) return go('');
    api.editor({ x: cam.s.cx - 80, y: cam.s.cy - 13, w: 160, h: 26 }, '', go); };
  const refId = ref => ref && (ref.type === 'edge' ? arrOf(ref.ids).find(x => !String(x).includes('->')) : ref.id);
  I.label = (ref, text) => { const h = hook('rename'), id = refId(ref), dflt = () => (text === '' ? true : base.label(ref, text)); // an empty text: the hook's alone (I.empty)
    return h && can('rename') && id != null ? ran(h(model(), view(), id, text), dflt) : dflt(); };
  // a field of the properties panel set (Name, a schema field): the type's field hook may add to it or refuse it (audit 37)
  I.field = (id, path, value, dflt) => { const h = hook('field'); return h && id != null ? ran(h(model(), view(), id, path, value), dflt) : dflt(); };
  // F2's field passes an empty text on only where the rename hook says it reads one (rename.empty: the timing ruler's unit, audit 18)
  I.empty = ref => { const h = hook('rename'), id = refId(ref); return !!(h && typeof h.empty === 'function' && can('rename') && id != null && h.empty(model(), view(), id)); };
  // V: the views a selected node may open, by its palette entry's opens; the one chosen is its opensView (notes/stage-4.md S18)
  // a view's own node too (view.nodes: an interaction use, a call behavior action kept in the view), as the model's (audit 89 [9])
  function opens(id) { const x = [...arrOf(model().nodes), ...arrOf((view() || {}).nodes)].find(n => isRec(n) && n.id === id), t = x && c.nodeTypes().find(e => e.type === x.type && typeof e.opens === 'string');
    if (!t) return false;
    const vs = arrOf(model().views).filter(v => isRec(v) && v.diagram === t.opens);
    choose(vs.map(v => String(labelOr(v.title, v.id))), i => emit([{ op: 'set', id, path: 'opensView', value: vs[i].id }]), 'Opens view', id); return true; }
  // the hook is given a line's geometry ids too ('owner->child', a type's derived line, sysml-requirement.md); the core's delete only element ids
  // TYPED.owns first (src/uml/owners.js): a rule on an element's owner whatever the view's type, null where it has none
  const owns = (id, parent) => (typeof TYPED.owns === 'function' ? TYPED.owns(model(), view(), id, parent) : null);
  I.owner = (id, parent) => { const h = hook('owner'), dflt = () => base.owner(id, parent); return can('move') ? ran(owns(id, parent) ?? (h ? h(model(), view(), id, parent) : null), dflt) : dflt(); };
  I.remove = (fromModel, ids) => { const h = hook('remove'), all = ids || [...new Set([...c.picks(), ...api.picked().flatMap(r => r && r.type === 'edge' ? arrOf(r.ids) : [])])], dflt = () => base.remove(fromModel, ids);
    return h && can('delete') && all.length ? ran(h(model(), view(), all, !!fromModel), dflt) : dflt(); };
  function wrap(ids) { // W: the picker of the type's wraps, under the first card selected, else under the far end of the first line
    const h = hook('wrap'), list = arrOf(c.def().wraps), opts = list.map(w => isRec(w) ? w : { label: String(w) }), g = api.geo();
    const at = ids.find(id => Object.hasOwn(g.byId || {}, id)) ?? (g.edges.find(x => ids.includes(x._id)) || {}).to;
    if (!opts.length || at == null) return api.status('Nothing to wrap it in');
    c.picker(at, opts, t => ran(h(model(), view(), ids, list[opts.indexOf(t)]), () => true));
    const m = api.stage.querySelector('.um-pick'); if (m) m.setAttribute('aria-label', 'Wrap in');
  }
  I.key = e => {
    if (I.linking()) return base.key(e);
    const K = e.key, ids = c.picks(), mv = hook('moveTo'), kh = hook('key');
    if (kh && ids.length && !e.altKey && !e.ctrlKey && !e.metaKey && can('rename')) { const r = kh(model(), view(), ids, K); if (r != null) { ran(r); return true; } }
    if (e.altKey && DIR[K] && mv && ids.length && can('move')) { const r = mv(model(), view(), ids.at(-1), { by: DIR[K], geo: api.geo() }); if (r == null) return base.key(e); ran(r, () => base.key(e)); return true; }
    if ((K === 'w' || K === 'W') && !e.altKey && hook('wrap') && can('add') && ids.length) { wrap(ids); return true; }
    if ((K === 'v' || K === 'V') && !e.altKey && !e.ctrlKey && !e.metaKey && can('rename') && ids.length && opens(ids.at(-1))) return true;
    return base.key(e);
  };

  /* a line dragged, when the type has moveTo: a ghost follows the pointer, and the drop asks moveTo with the slot nearest it.
     A press on a lifeline's stem, when the type has connect: a line follows the pointer from the press, and the release on
     a stem connects the two (I.connect, at the slot nearest the release). Either press is the gesture's, not the camera's
     nor a card drag's; the click after the drag selects nothing */
  let drag = null, swallow = false;
  const stop = () => { const d = drag; drag = null; if (d && d.ghost) d.ghost.remove(); return !!(d && d.on); };
  api.stage.addEventListener('pointerdown', e => { // a stem, before the card's own drag (capture)
    swallow = false; // a new press: the click a drag left behind is not coming
    const s = e.button === 0 && !e.altKey && I.on() && hook('connect') && can('add') && e.target.closest && e.target.closest('.ll-hit'), g = s && s.closest('.node');
    if (!g || !api.geo().byId[g.dataset.id]) return;
    e.stopPropagation();
    drag = { from: g.dataset.id, p: world(e), x0: e.clientX, y0: e.clientY, on: false, pid: e.pointerId };
  }, true);
  api.stage.addEventListener('pointerdown', e => {
    const g = !drag && e.button === 0 && !e.altKey && I.on() && hook('moveTo') && can('move') && e.target.closest && e.target.closest('.edge-g'), x = g && api.geo().edges[+g.dataset.i];
    if (!x || x.id == null) return;
    e.stopImmediatePropagation();
    drag = { id: x.id, g, x0: e.clientX, y0: e.clientY, on: false, pid: e.pointerId };
  });
  api.stage.addEventListener('pointermove', e => {
    if (!drag) return;
    if (!drag.on) { if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 5) return;
      drag.on = true; try { api.stage.setPointerCapture(drag.pid); } catch (_) { /* a synthetic press holds no pointer */ }
      if (drag.from != null) { api.svg().insertAdjacentHTML('beforeend', '<path class="um-edit um-link"/>'); drag.ghost = api.svg().lastElementChild; }
      else { drag.ghost = drag.g.cloneNode(true); drag.ghost.classList.add('um-ghost'); api.svg().appendChild(drag.ghost); }
      api.touch(); }
    if (drag.from != null) { const [x, y] = world(e); drag.ghost.setAttribute('d', `M ${drag.p[0]} ${drag.p[1]} L ${x} ${y}`); return; }
    const k = api.cam().s.k; drag.ghost.setAttribute('transform', `translate(${(e.clientX - drag.x0) / k} ${(e.clientY - drag.y0) / k})`);
  });
  api.stage.addEventListener('pointerup', e => { const d = drag, h = hook('moveTo'); if (!stop()) return; swallow = true;
    if (d.from != null) { const t = api.root.elementFromPoint(e.clientX, e.clientY), g = t && t.closest && t.closest('.node'), [x, y] = world(e);
      // on a card of the view's (not a frame's tag, a guard or a use over a stem), else on a stem where its strip is cut (a
      // message's row, a bar, a frame or a use): the lifeline whose stem it is
      const to = g && api.geo().byId[g.dataset.id] && arrOf((view() || {}).nodeIds).includes(g.dataset.id) ? g.dataset.id : (api.geo().nodes.find(n => isRec(n.stem) && Math.abs(n.stem.x - x) <= 12 && y >= n.stem.y1 && y <= n.stem.y2) || {}).id;
      if (to != null) I.connect(d.from, to, e); }
    else if (h) ran(h(model(), view(), d.id, near(...world(e))), () => true);
    api.touch(); });
  api.stage.addEventListener('pointercancel', stop);
  api.stage.addEventListener('click', e => { if (swallow) { swallow = false; e.stopPropagation(); e.preventDefault(); } }, true);
  I.cancel = () => { const a = stop(); if (a) swallow = true; return base.cancel() || a; };
  I.mount = () => { stop(); base.mount(); };

  // a double-click on a selected operand (a member drawn as a card), a selected lifeline's name, or a line: its name, as F2 (before the card's open)
  api.stage.addEventListener('dblclick', e => {
    const s = api.sel(), g = I.on() && can('rename') && s && e.target.closest && (e.target.closest('.node') || e.target.closest('.edge-g, .e-lab'));
    if (!g) return;
    const mine = s.type === 'node' && g.dataset.id === s.id, head = mine && g.classList.contains('lifeline') && e.target.closest('.c-name'); // its name: .c-name, not the core's .n-label
    const member = mine && arrOf((view() || {}).fragments).some(f => isRec(f) && arrOf(f.members).some(m => isRec(m) && m.id === s.id));
    if (!head && !member && !(s.type === 'edge' && !g.classList.contains('node'))) return;
    e.preventDefault(); e.stopPropagation(); api.rename();
  }, true);
  /* a member's ↑ and ↓ in the panel, and Alt + Up/Down on it, ask moveTo first: an operand's occurrences move with it */
  const memberMove = (id, by, e) => { const h = hook('moveTo'); if (!h || !can('reorder') || !I.on()) return;
    const r = h(model(), view(), id, { by: [0, by] }); if (r == null) return;
    e.preventDefault(); e.stopPropagation(); ran(r); };
  api.root.addEventListener('click', e => { const b = e.target.closest && e.target.closest('.um-editor [data-up], .um-editor [data-down]');
    if (b) memberMove(b.dataset.up ?? b.dataset.down, b.dataset.up != null ? -1 : 1, e); }, true);
  api.root.addEventListener('keydown', e => { const t = e.target;
    if (e.altKey && t && t.closest && t.closest('.um-editor') && t.dataset.m != null && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) memberMove(t.dataset.m, e.key === 'ArrowUp' ? -1 : 1, e); }, true);
  /* a member row, Enter or a change on it: edits.member first, before the panel's commit (which listens on the panel, under root) */
  const row = e => { const t = e.target, d = t && t.dataset, h = hook('member'), s = api.sel();
    if (!h || !d || (d.new == null && d.m == null) || !t.closest || !t.closest('.um-editor') || !I.on() || !s || s.id == null || !can(d.new != null ? 'add' : 'rename')) return;
    if (d.m != null && t.value === d.was) return;
    const text = t.value.trim(); if (!text) return; // empty: the panel's own (nothing added; a row put back)
    const r = h(model(), view(), s.id, d.m ?? null, text); if (r == null) return;
    e.preventDefault(); e.stopPropagation();
    // the row is settled by the result read, after a pick's choice (a cancelled pick keeps the row as typed)
    const settle = x => { if (x == null) return x;
      if (isRec(x) && Array.isArray(x.pick) && typeof x.then === 'function') return { ...x, then: i => settle(x.then(i)) };
      if (isRec(x) && x.error != null) t.setAttribute('aria-invalid', 'true');
      else { t.removeAttribute('aria-invalid'); if (d.new != null) t.value = ''; else d.was = t.value; }
      return x; };
    ran(settle(r)); };
  api.root.addEventListener('keydown', e => { if (e.key === 'Enter') row(e); }, true);
  api.root.addEventListener('change', row, true);
};
