import { jsonText, labelOr, elName, oneNamed, isGone } from '../core/model.js';
import { registerDiagramType, idTable } from '../core/registry.js';
import { esc, fit } from '../core/text.js';
import { SHAPE, r2 } from '../draw/shapes.js';
import { tdBoxGrid } from '../typed/draw.js';
import { SN_SAY } from '../uml/structure.js';
import { csAdd, csConnect, csGeo, csMember, csMoveTo, csRemove, csRename, csPic, csOrder, csNodeName, csLineName, csName, csModelMemo, csViewMemo } from '../uml/composite.js';
import { SYS_AS_UML, SYS_HEAD, SYS_BACK, SYS_CS_PROBLEMS, SYS_TEXT_PROBLEMS, SYS_DRESS, SYS_LINES, SYS_OTHER_KEYS, SYS_PORT_GONE, SYS_OWNERS, SYS_OWNER } from './sysml.js';
import { bdField, bdProblems, bdTypeGuard } from './blocks.js';
import { PROFILE_OWNED, modelLines } from '../uml/owners.js';

/* ---------- SysML's parametric diagram, sysml.parametric (work package M3.5, notes/milestone-3.md §9, §13) ----------
   The view's subject, a block or a constraint block, is drawn as the composite structure type draws a class
   (src/uml/composite.js), through M3.1's projection and dressing (src/sysml/sysml.js): its frame, its constraint and value
   properties as boxes, the parameters of the constraint block each constraint property's type names as that box's ports, a
   constraint block subject's own parameters on its frame, binding connectors as plain solid lines through their constraint
   properties (ends.<end>.part, §14 of the note: S14). This file adds what is SysML's own: a constraint property's rounded
   corners and its block's expression under its name, cut to its box (§17); SysML's names, legend, describe(), the PDF's
   words, rows and line text, the rules (§9) and the composite type's editing hooks on the projection, what they add mapped
   back to SysML's types. Only lib/umlimator-all.js holds this file. */

const SYS_PAR_OBJ = x => x !== null && typeof x === 'object' && !Array.isArray(x), SYS_PAR_ARR = x => (Array.isArray(x) ? x : []);
const SYS_PAR_PROPS = x => (SYS_PAR_OBJ(x && x.props) ? x.props : {}), SYS_PAR_HAS = x => x != null && x !== '';
// a constraint or value property with no name is named as drawn, ': RangeEq' (the composite type's csName), as the internal
// block view names its parts (audit 17); with neither name nor type, its id (audit 36)
const SYS_PAR_NAME = x => (Object.hasOwn(SYS_PAR_PROP, x.type) && !SYS_PAR_HAS(x.label) ? SYS_PAR_TEXT(x) : elName(x));
const SYS_PAR_PLURAL = (k, w) => `${k} ${k === 1 ? w : w + 's'}`;
const SYS_PAR_PROP = { __proto__: null, 'sysml.ConstraintProperty': 'Constraint', 'sysml.ValueProperty': 'Value' };
const SYS_PAR_SUBJ = { __proto__: null, 'sysml.Block': 'Block', 'sysml.ConstraintBlock': 'Constraint block' };

/* ---- the model read: elements and members by id (the first of an id), the subject, a constraint block by its label ---- */
function SYS_PAR_INDEX(model, view) {
  const V = SYS_PAR_OBJ(view) ? view : typeof view === 'string' ? SYS_PAR_ARR(model && model.views).find(v => SYS_PAR_OBJ(v) && v.id === view) || null : null;
  const at = new Map(), mem = new Map(), nodeIdx = new Map(), blocksByName = new Map(), paramsCache = new Map();
  SYS_PAR_ARR(model && model.nodes).forEach((n, i) => {
    if (SYS_PAR_OBJ(n) && typeof n.id === 'string' && !at.has(n.id)) {
      at.set(n.id, n);
      nodeIdx.set(n, i);
      if (n.type === 'sysml.ConstraintBlock') {
        const k = elName(n);
        let a = blocksByName.get(k);
        if (!a) blocksByName.set(k, a = []);
        a.push(n);
      }
    }
  });
  at.forEach(n => SYS_PAR_ARR(n.members).forEach((m, j) => { if (SYS_PAR_OBJ(m) && typeof m.id === 'string' && !at.has(m.id) && !mem.has(m.id)) mem.set(m.id, { m, owner: n, j }); }));
  const E = new Map(); SYS_LINES(model, V).forEach(([e]) => { if (SYS_PAR_OBJ(e) && typeof e.id === 'string' && !E.has(e.id)) E.set(e.id, e); }); // the view's own lines too (audit 23)
  const S = V && at.has(V.subject) ? at.get(V.subject) : null;
  // the constraint block a constraint property's type names (exactly one, by label, else id, as the composite type finds a part's type)
  // its namesakes, all of them: what the constraint property reads, so one that comes or goes marks it (audit 53)
  const blocks = m => { const t = SYS_PAR_PROPS(m).valueType; return SYS_PAR_HAS(t) ? (blocksByName.get(t) || []) : []; }, block = m => oneNamed(blocks(m));
  const params = B => {
    if (!B) return [];
    let cached = paramsCache.get(B);
    if (!cached) paramsCache.set(B, cached = SYS_PAR_ARR(B.members).filter(m => SYS_PAR_OBJ(m) && m.type === 'sysml.ConstraintParameter'));
    return cached;
  };
  return { at, mem, nodeIdx, E, S, block, blocks, params, el: id => at.get(id) || (mem.get(id) || {}).m || null, owner: id => (mem.get(id) || {}).owner || null };
}
// the subject's members this view draws: its constraint and value properties (§4 row 19)
const SYS_PAR_SHOWN = I => (I.S ? SYS_PAR_ARR(I.S.members).filter(m => SYS_PAR_OBJ(m) && Object.hasOwn(SYS_PAR_PROP, m.type)) : []);
const SYS_PAR_PART = (e, k) => { const p = (SYS_PAR_PROPS(e).ends || {})[k]; return SYS_PAR_OBJ(p) && p.part != null ? p.part : null; };
const SYS_PAR_EXPR = B => (B && SYS_PAR_HAS(SYS_PAR_PROPS(B).constraint) ? `{${SYS_PAR_PROPS(B).constraint}}` : '');

/* ---- a constraint property's shape: the part's box with 10 px rounded corners, its name over its block's expression, each cut
   to the box, the two centred; sized by the composite type from its name alone (§17) ---- */
SHAPE['sysml-constraint'] = { ...SHAPE.part,
  draw(n, c, f) { const { x, y, w, h } = n, e = n.expr ? fit(n.expr, 11, w - 20) : '';
    return `<g class="node part constraint" data-id="${esc(n.id)}" data-shape="part" tabindex="-1" role="img" aria-label="${esc(n.aria || 'Constraint ' + (n.label ?? ''))}">`
      + `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10" class="n-mask"/><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10" class="n-body" fill="${f}" stroke="${c}"/>`
      + `<text x="${r2(x + w / 2)}" y="${r2(e ? y + h / 2 - 4 : y + h / 2 + 4)}" text-anchor="middle" class="c-name" fill="var(--um-text)" style="font:500 12px var(--um-sans, sans-serif)" data-o="${esc(n.id)}">${esc(fit(n.label ?? '', 12, w - 20))}</text>`
      + (e ? `<text x="${r2(x + w / 2)}" y="${r2(y + h / 2 + 12)}" text-anchor="middle" class="c-expr" fill="var(--um-text)" style="font:italic 11px var(--um-sans, sans-serif)">${esc(e)}</text>` : '') + '</g>'; },
};

/* ---- names (§13): the type's words for each property, parameter and binding; null leaves the composite type's ---- */
const SYS_PAR_TEXT = m => { const p = SYS_PAR_PROPS(m), t = SYS_PAR_HAS(p.valueType), anon = Object.hasOwn(SYS_PAR_PROP, m.type) && !SYS_PAR_HAS(m.label);
  return `${anon ? (t ? '' : m.id) : elName(m)}${t ? ': ' + p.valueType : ''}${SYS_PAR_HAS(p.multiplicity) ? ` [${p.multiplicity}]` : ''}`; };
const SYS_PAR_PARAM_SAY = (p, owner) => `Parameter ${SYS_PAR_TEXT(p)}${owner ? ' of ' + SYS_PAR_NAME(owner) : ''}`;
// a binding's end: "value ecoRange", "parameter range of eco" (through a constraint property), "parameter range of RangeEquation"
function SYS_PAR_END(I, e, k) {
  const x = I.el(e[k]), part = SYS_PAR_PART(e, k), nm = x ? SYS_PAR_NAME(x) : String(e[k]);
  if (x && x.type === 'sysml.ConstraintParameter') return `parameter ${nm} of ${part != null ? SYS_PAR_NAME(I.el(part) || { id: part }) : SYS_PAR_NAME(I.owner(x.id) || { id: '?' })}`;
  return x && x.type === 'sysml.ValueProperty' ? `value ${nm}` : nm;
}
const SYS_PAR_LINE_SAY = (I, e) => `Binding from ${SYS_PAR_END(I, e, 'from')} to ${SYS_PAR_END(I, e, 'to')}`;
function SYS_PAR_SAY(I, g, id, gone = () => false, portCounts = null) {
  const n = I.at.get(id); if (n && Object.hasOwn(SYS_PAR_SUBJ, n.type)) { const c = g.byId && Object.hasOwn(g.byId, id) && g.byId[id]; return c && c.aria ? String(c.aria).replace(/^Class\b/, SYS_PAR_SUBJ[n.type]) : null; }
  const j = I.at.has(id) || I.mem.has(id) || I.E.has(id) ? -1 : String(id).lastIndexOf('->'), s = j >= 0 ? [String(id).slice(0, j), String(id).slice(j + 2)] : null, m = I.mem.get(s ? s[1] : id);
  if (m && m.m.type === 'sysml.ConstraintParameter' && (!s || I.mem.has(s[0]))) return SYS_PAR_PARAM_SAY(m.m, s ? I.el(s[0]) : m.owner);
  if (m && I.S && m.owner === I.S && Object.hasOwn(SYS_PAR_PROP, m.m.type)) {
    const B = m.m.type === 'sysml.ConstraintProperty' ? I.block(m.m) : null;
    const ps = portCounts ? (portCounts.get(id) || []) : SYS_PAR_ARR(g.nodes).filter(x => x.owner === id && x.shape === 'port');
    let ports = 0; for (let i = 0; i < ps.length; i++) if (isGone(m.m) || !gone(ps[i].id)) ports++; // the model after's count on the diff page (audit 56)
    return `${SYS_PAR_PROP[m.m.type]} ${SYS_PAR_TEXT(m.m)}${SYS_PAR_EXPR(B) ? ' ' + SYS_PAR_EXPR(B) : ''}, in ${SYS_PAR_NAME(I.S)}${ports ? ', ' + SYS_PAR_PLURAL(ports, 'parameter') : ''}`;
  }
  const e = I.at.has(id) || m ? null : I.E.get(id);
  return e && e.type === 'sysml.BindingConnector' ? SYS_PAR_LINE_SAY(I, e) : null;
}

/* ---- the legend (§13): binding, comment link, as drawn ---- */
const SYS_PAR_LEGEND = [
  ['Binding', 'the two ends have equal values', g => g.edges.some(e => e.type === 'uml.Connector'), ''],
  ['Comment link', 'what a comment is about', g => g.edges.some(e => e.type === 'uml.CommentLink'), ' stroke-dasharray="3 2"'],
];

/* ---- the view laid out: the projection laid out by the composite type, dressed (src/sysml/sysml.js), then on a copy: each
   constraint property's shape and expression, SysML's legend ---- */
function SYS_PAR_GEO({ model, view, pos, memo }) {
  const I = SYS_PAR_INDEX(model, view), P = SYS_AS_UML(model, view);
  const raw = csGeo({ model: P.model, view: P.view, pos, memo, head: SYS_HEAD(model, view).title });
  const portCounts = new Map();
  SYS_PAR_ARR(raw.nodes).forEach(n => {
    if (n.shape === 'port' && n.owner != null) {
      let a = portCounts.get(n.owner);
      if (!a) portCounts.set(n.owner, a = []);
      a.push(n);
    }
  });
  const gone = SYS_PORT_GONE(view, I.el);
  const d = SYS_DRESS(raw, model, view, id => SYS_PAR_SAY(I, raw, id, gone, portCounts));
  const nodes = d.nodes.map(n => { const m = I.mem.get(n.id); if (!m || m.owner !== I.S || m.m.type !== 'sysml.ConstraintProperty') return n;
    // it reads its block, whose name and expression it draws: what diff() marks it by (audit 48), and each namesake, which leaves
    // it no block when it comes (audit 53)
    const b = I.block(m.m), x = SYS_PAR_EXPR(b), rd = I.blocks(m.m).map(n => n.id).filter(k => typeof k === 'string');
    return { ...n, shape: 'sysml-constraint', ...(x ? { expr: x } : {}), ...(rd.length ? { reads: [...new Set([...(Array.isArray(n.reads) ? n.reads : []), ...rd])] } : {}) }; });
  const now = new Map(SYS_PAR_NAMES(d, nodes, I).map(n => [n.id, n]));
  return { ...d, nodes: [...now.values()], ...SYS_PAR_BOUNDS(d, now), byId: idTable(Object.fromEntries(Object.entries(d.byId).map(([k, n]) => [k, now.get(k) || n]))),
    legend: [...SYS_PAR_LEGEND.filter(([, , on]) => on(d)).map(([w, says, , dash]) => `<span class="lgi" title="${esc(w + ' — ' + says)}"><svg class="lgs" viewBox="0 0 28 16" aria-hidden="true"><path d="M2 8H26" stroke="var(--um-muted)" stroke-width="1.4"${dash}/></svg><b>${esc(w)}</b><span>${esc(says)}</span></span>`),
      ...SYS_OTHER_KEYS(d.edges)] }; // a listed line of another kind, keyed as the composite type draws and keys it (audit 28)
}

/* ---- a parameter's name the composite type placed outside the frame (it looks along its line's first stretch, up to 400 px
   off it, for a spot clear of everything; where the bindings run up a shared bus, laid out right, none inside is: §9's as built)
   placed again at the nearest spot to its parameter, on a 4 px grid within 400 px, inside the frame below its header and clear
   of every box, parameter, name, line and label; no such spot: where it was ---- */
const SYS_PAR_IN = (a, F) => a.x >= F.x && a.y >= F.y && a.x + a.w <= F.x + F.w && a.y + a.h <= F.y + F.h;
const SYS_PAR_GRID = (() => { const o = []; for (let i = -100; i <= 100; i++) for (let j = -100; j <= 100; j++) o.push([i * 4, j * 4]); return o.sort((p, q) => p[0] ** 2 + p[1] ** 2 - q[0] ** 2 - q[1] ** 2); })();
function SYS_PAR_NAMES(d, nodes, I) {
  const F = I.S && SYS_PAR_ARR(d.families).find(f => f.id === I.S.id);
  const off = n => n.shape === 'port' && n.nameBox && !SYS_PAR_IN(n.nameBox, F);
  if (!F || !nodes.some(off)) return nodes;
  const out = nodes.slice(), inner = { x: F.x + 4, y: F.y + 28, w: F.w - 8, h: F.h - 32 };
  const grid = tdBoxGrid(), nameEntries = new Array(out.length);
  out.forEach((x, k) => {
    grid.add({ x: x.x - 2, y: x.y - 2, w: x.w + 4, h: x.h + 4 });
    if (x.nameBox) { const entry = { ...x.nameBox, _alive: true }; nameEntries[k] = entry; grid.add(entry); }
  });
  SYS_PAR_ARR(d.edges).forEach(e => {
    if (e.lbl) grid.add(e.lbl);
    const pts = SYS_PAR_ARR(e.pts);
    for (let k = 1; k < pts.length; k++) { const p = pts[k - 1], q = pts[k]; grid.add({ x: Math.min(p[0], q[0]) - 3, y: Math.min(p[1], q[1]) - 3, w: Math.abs(q[0] - p[0]) + 6, h: Math.abs(q[1] - p[1]) + 6 }); }
  });
  out.forEach((n, i) => {
    const b = n.nameBox; if (!off(n)) return;
    nameEntries[i]._alive = false;
    const cx = n.x + n.w / 2 - b.w / 2, cy = n.y + n.h / 2 - b.h / 2;
    let moved = false;
    for (const [dx, dy] of SYS_PAR_GRID) {
      const c = { ...b, x: r2(cx + dx), y: r2(cy + dy) };
      if (SYS_PAR_IN(c, inner) && !grid.hits(c)) {
        out[i] = { ...n, nameBox: c };
        nameEntries[i] = { ...c, _alive: true };
        grid.add(nameEntries[i]);
        moved = true;
        break;
      }
    }
    if (!moved) nameEntries[i]._alive = true;
  });
  return out;
}
// the bounds again when a name moved: the composite type's, less nothing but what moved (the frame holds the rest). The
// layout's margin stays (audit 25): the extent of all but the names, grown by the least margin the old bounds had round it
// (a side where an old name stuck out had more), then each name where it is now
function SYS_PAR_BOUNDS(d, now) {
  if (!d.bounds || SYS_PAR_ARR(d.nodes).every(n => now.get(n.id) === n || now.get(n.id).nameBox === n.nameBox)) return {};
  const all = [...SYS_PAR_ARR(d.families), ...now.values(), ...SYS_PAR_ARR(d.edges).map(e => e.lbl)].filter(Boolean);
  SYS_PAR_ARR(d.edges).forEach(e => SYS_PAR_ARR(e.pts).forEach(([x, y]) => all.push({ x, y, w: 0, h: 0 })));
  const ext = bs => { const x = Math.min(...bs.map(b => b.x)), y = Math.min(...bs.map(b => b.y)); return { x, y, r: Math.max(...bs.map(b => b.x + b.w)), b: Math.max(...bs.map(b => b.y + b.h)) }; };
  const E = ext(all), B = d.bounds, m = Math.max(0, Math.min(E.x - B.x, E.y - B.y, B.x + B.w - E.r, B.y + B.h - E.b));
  const o = ext([{ x: E.x - m, y: E.y - m, w: E.r - E.x + 2 * m, h: E.b - E.y + 2 * m }, ...[...now.values()].map(n => n.nameBox).filter(Boolean)]);
  return { bounds: { ...B, x: o.x, y: o.y, w: o.r - o.x, h: o.b - o.y } };
}

/* ---- validators (§9). Each problem: { level, rule, path, message, ids } ---- */
const SYS_PAR_RULES = {
  'subject-kind': 'the view\'s subject is a block or a constraint block it lists in nodeIds (a view with none: a warning)',
  'binding-ends': 'each end of a binding is a value property of the subject, a parameter of the subject, or a parameter reached through a constraint property of the subject',
  'binding-parameter': 'a parameter reached through a constraint property is one of the constraint block its type names',
  'binding-types': 'the two ends\' types, when both are set and name elements, are equal or one specializes the other',
  'parameter-bound': 'each parameter of a constraint property shown has a binding',
  'connector-drawn': 'a binding between two parameters of the subject is not drawn: the frame has no line to itself',
  'present-values': 'a parameter\'s present side, present.<parameter>.side or present.<property>.ports.<parameter>.side, is left, right, top or bottom: any other value is ignored',
  'value-type': 'a value property\'s type, when it names an element, names a value type (as the block definition view says)',
  'constraint-type': 'a constraint property\'s type names a constraint block (as the block definition view says)',
};
function SYS_PAR_PROBLEMS(model, view) {
  if (!view) return [];
  const out = [], I = SYS_PAR_INDEX(model, view), S = I.S, vi = SYS_PAR_ARR(model.views).indexOf(view), q = id => JSON.stringify(I.el(id) ? SYS_PAR_NAME(I.el(id)) : String(id));
  const say = (level, rule, path, ids, msg) => out.push({ level, rule, path, ids: ids.filter(x => x != null), message: `${rule}: ${msg}` });
  if (view.subject == null) say('warning', 'subject-kind', `views[${vi}]`, [view.id], `view ${jsonText(view.id)} has no subject (deleted, or hidden from it): it draws no frame until one is set`);
  else if (!S || !Object.hasOwn(SYS_PAR_SUBJ, S.type) || !SYS_PAR_ARR(view.nodeIds).includes(S.id)) say('error', 'subject-kind', `views[${vi}].subject`, [view.id, view.subject], `view ${jsonText(view.id)}'s subject ${jsonText(view.subject)} is not a block or a constraint block it lists in nodeIds`);
  if (!S || !Object.hasOwn(SYS_PAR_SUBJ, S.type)) return out;
  out.push(...SYS_CS_PROBLEMS(model, view).filter(p => p.rule === 'connector-drawn' || p.rule === 'present-values')); // a side Alt + arrows write, misspelled: ignored, so said (audit 48)
  // the subject's properties typed as their kind says, as the block definition view judges them: a model with a parametric
  // view only says so too (audit 20); with both views validate() says each once
  out.push(...bdProblems(model).filter(p => (p.rule === 'value-type' || p.rule === 'constraint-type') && p.ids[0] === S.id));
  const ofS = id => id != null && I.owner(id) === S && !isGone(I.el(id)), kind = id => { const x = I.el(id); return x && !isGone(x) ? x.type : undefined; };
  // a binding's type: its end's valueType, when it names an element of the model by label (else id, as drawn)
  const named = new Map(); I.at.forEach(n => { if (isGone(n)) return; const k = elName(n); if (SYS_PAR_HAS(k) && !named.has(k)) named.set(k, n); });
  // a generalization this view draws, or the model's, or one another view (a block definition view) draws as its own (audit 30)
  const genOut = new Map();
  [...I.E.values(), ...modelLines(model)].forEach(e => {
    if (SYS_PAR_OBJ(e) && !isGone(e) && e.type === 'uml.Generalization' && I.at.has(e.to) && !isGone(I.at.get(e.to))) {
      let a = genOut.get(e.from); if (!a) genOut.set(e.from, a = []); a.push(I.at.get(e.to));
    }
  });
  const ups = n => { const seen = new Set(), go = [n]; while (go.length) { const x = go.pop(); if (seen.has(x)) continue; seen.add(x);
    (genOut.get(x.id) || []).forEach(to => go.push(to)); } return seen; };
  const bound = new Set();
  SYS_LINES(model, view).forEach(([e, path]) => { if (!SYS_PAR_OBJ(e) || isGone(e) || e.type !== 'sysml.BindingConnector' || !['from', 'to'].some(k => ofS(SYS_PAR_PART(e, k) ?? e[k]))) return; // a binding is the view's whose end lies in the subject: through its property, else itself; its own too (audit 23)
    let ok = true;
    ['from', 'to'].forEach(k => { const x = e[k], p = SYS_PAR_PART(e, k);
      bound.add(`${p ?? ''}|${x}`);
      if (p != null) {
        if (!ofS(p) || kind(p) !== 'sysml.ConstraintProperty') { ok = false; return say('error', 'binding-ends', `${path}.props.ends.${k}.part`, [e.id, p], `${e.id}'s ${k} end goes through ${q(p)}, not a constraint property of ${q(S.id)}: a binding reaches a parameter through a constraint property`); }
        if (kind(x) !== 'sysml.ConstraintParameter') { ok = false; return say('error', 'binding-ends', `${path}.${k}`, [e.id, x], `${e.id}'s ${k} end ${q(x)} is not a parameter: through ${q(p)} a binding reaches one of its parameters`); }
        const B = I.block(I.el(p));
        if (!B || isGone(B) || I.owner(x) !== B) { ok = false; say('error', 'binding-parameter', `${path}.${k}`, [e.id, x, p], (B && !isGone(B)) || SYS_PAR_HAS(SYS_PAR_PROPS(I.el(p)).valueType) ? `${e.id}'s ${k} end ${q(x)} is not a parameter of ${B && !isGone(B) ? q(B.id) : JSON.stringify(String(SYS_PAR_PROPS(I.el(p)).valueType))}, the type of ${q(p)}` : `${e.id}'s ${k} end ${q(x)} is not a parameter of ${q(p)}, which has no type: type it by a constraint block`); }
      } else if (!(ofS(x) && (kind(x) === 'sysml.ValueProperty' || kind(x) === 'sysml.ConstraintParameter'))) { ok = false;
        say('error', 'binding-ends', `${path}.${k}`, [e.id, x], `${e.id}'s ${k} end ${q(x)} is not a value property or a parameter of ${q(S.id)}: a binding joins those, or a parameter through a constraint property`); } });
    const [ta, tb] = ['from', 'to'].map(k => SYS_PAR_PROPS(I.el(e[k])).valueType).map(t => (SYS_PAR_HAS(t) ? named.get(t) : null));
    if (ok && ta && tb && ta !== tb && !ups(ta).has(tb) && !ups(tb).has(ta))
      say('warning', 'binding-types', path, [e.id, e.from, e.to], `${e.id} binds ${q(e.from)} of type ${SYS_PAR_NAME(ta)} to ${q(e.to)} of type ${SYS_PAR_NAME(tb)}: the two ends' types are equal, or one specializes the other`); });
  const nodeAt = n => { const idx = I.nodeIdx.get(n); return idx !== undefined ? idx : SYS_PAR_ARR(model.nodes).indexOf(n); };
  const paramAt = (B, x) => { const entry = I.mem.get(x.id); return entry && entry.m === x ? entry.j : SYS_PAR_ARR(B.members).indexOf(x); };
  if (!isGone(S)) SYS_PAR_SHOWN(I).filter(m => !isGone(m) && m.type === 'sysml.ConstraintProperty').forEach(m => { const B = I.block(m);
    if (B && !isGone(B)) I.params(B).forEach(x => { if (!isGone(x) && !bound.has(`${m.id}|${x.id}`)) say('warning', 'parameter-bound', `nodes[${nodeAt(B)}].members[${paramAt(B, x)}]`, [x.id, m.id],
      `parameter ${q(x.id)} of ${q(m.id)} has no binding: nothing gives it a value`); }); });
  return out;
}

/* ---- describe(): the frame, then what it holds in reading order, then the bindings, each by its name ---- */
function SYS_PAR_DESCRIBE(model, viewId) {
  const v = SYS_PAR_ARR(model && model.views).find(x => SYS_PAR_OBJ(x) && x.id === viewId); if (!v) throw new Error(`umlimator: no view ${jsonText(viewId)}`);
  const I = SYS_PAR_INDEX(model, v), P = SYS_AS_UML(model, v), C = csPic(P.model, P.view), h = SYS_HEAD(model, v), gone = SYS_PORT_GONE(v, I.el);
  const shownSet = new Set(C.ids), said = new Map(), seen = new Set(), nonBoxed = [];
  if (shownSet.has(C.sid)) said.set(C.sid, h.aria);
  C.collabs.forEach(c => said.set(c.x.id, csNodeName(C, c.x.id)));
  const collect = id => { if (!C.boxed.has(id)) { seen.add(id); nonBoxed.push(id); } };
  if (C.boxed.has(C.sid)) { C.parts.forEach(m => collect(m.id)); C.uses.forEach(collect); }
  C.collabs.forEach(c => c.roles.forEach(m => collect(m.id)));
  C.rest.forEach(collect);
  nonBoxed.forEach(id => {
    if (id === C.sid) return;
    const n = I.at.get(id);
    if (n && Object.hasOwn(SYS_PAR_SUBJ, n.type)) { said.set(id, String(csNodeName(C, id)).replace(/^Class\b/, SYS_PAR_SUBJ[n.type])); return; }
    const m = I.mem.get(id);
    if (m && I.S && m.owner === I.S && Object.hasOwn(SYS_PAR_PROP, m.m.type)) {
      const B = m.m.type === 'sysml.ConstraintProperty' ? I.block(m.m) : null;
      let ports = 0;
      (C.partPorts.get(id) || []).forEach(q => {
        const pid = `${id}->${q.id}`;
        if (!seen.has(pid) && (isGone(m.m) || !gone(pid))) ports++;
      });
      said.set(id, `${SYS_PAR_PROP[m.m.type]} ${SYS_PAR_TEXT(m.m)}${SYS_PAR_EXPR(B) ? ' ' + SYS_PAR_EXPR(B) : ''}, in ${SYS_PAR_NAME(I.S)}${ports ? ', ' + SYS_PAR_PLURAL(ports, 'parameter') : ''}`);
      return;
    }
    said.set(id, csNodeName(C, id));
  });
  const addPort = (pid, q, owner) => {
    if (seen.has(pid)) return;
    seen.add(pid);
    const k = I.at.has(pid) || I.mem.has(pid) ? -1 : String(pid).lastIndexOf('->'), m = I.mem.get(k < 0 ? pid : String(pid).slice(k + 2));
    if (m && m.m.type === 'sysml.ConstraintParameter' && (k < 0 || I.mem.has(String(pid).slice(0, k)))) { said.set(pid, SYS_PAR_PARAM_SAY(m.m, k < 0 ? m.owner : I.el(String(pid).slice(0, k)))); return; }
    const st = SYS_PAR_ARR(SYS_PAR_PROPS(q).stereotypes).filter(SYS_PAR_HAS).map(String), o = C.el(owner);
    said.set(pid, SN_SAY.port(elName(q), o ? csName(o) : '', { valueType: SYS_PAR_PROPS(q).valueType, stereotypes: st }));
  };
  if (C.S) C.sPorts.forEach(q => addPort(q.id, q, C.sid));
  C.partPorts.forEach((qs, part) => qs.forEach(q => addPort(`${part}->${q.id}`, q, part)));
  const lineSet = new Set();
  C.lines.forEach(l => {
    const id = l.e.id; lineSet.add(id);
    const e = I.at.has(id) || I.mem.has(id) ? null : I.E.get(id);
    said.set(id, e && e.type === 'sysml.BindingConnector' ? SYS_PAR_LINE_SAY(I, e) : csLineName(C, l));
  });
  const ids = csOrder(C).filter(id => said.has(id));
  const nEl = ids.filter(id => !lineSet.has(id)).length, nLn = ids.filter(id => lineSet.has(id)).length;
  return [`${labelOr(v.title, v.id)}: a parametric diagram of ${SYS_PAR_PLURAL(nEl, 'element')} and ${SYS_PAR_PLURAL(nLn, 'line')}.`,
    ...ids.map(id => said.get(id) + '.')].join('\n');
}

/* ---- editing (§9): the composite type's hooks on the projection, what they return mapped back (SYS_BACK); a palette entry or
   a line of SysML's type asked as its projected one, and the kind it names kept. A binding drawn from a parameter to a value
   runs from the value, so the parameter's constraint property is ends.to.part. A member row `param name : Type` is a parameter,
   on a constraint block only; a constraint block takes no other row. What a hook says is in SysML's words ---- */
const SYS_PAR_AS = { 'sysml.ConstraintProperty': 'uml.Property', 'sysml.ValueProperty': 'uml.Property', 'sysml.BindingConnector': 'uml.Connector' };
const SYS_PAR_ENTRY = x => (SYS_PAR_OBJ(x) && Object.hasOwn(SYS_PAR_AS, x.type) ? { ...x, type: SYS_PAR_AS[x.type] } : x);
const SYS_PAR_MAP = (r, f) => (Array.isArray(r) ? f(r) : !SYS_PAR_OBJ(r) ? r : Array.isArray(r.commands) ? { ...r, commands: f(r.commands) } : r);
// what a hook says or refuses, in SysML's words: a connector is a binding, a port a parameter, a part a (constraint) property
const SYS_PAR_WORDS = [[/^Parts belong in /, 'Properties belong in '], [/\bconnectors?\b/g, w => w.replace('connector', 'binding')], [/\bport name\b/g, 'param name'], [/\bport\b/g, 'parameter'],
  [/\bevery part\b/g, 'every constraint property'], [/\bparts\b/g, 'properties'], [/\bpart\b/g, 'property']];
// the model's names holding those words are kept as written: each swapped out for a mark first, put back after (a name equal to
// a word the hook says keeps that word too: ponytail, a hook saying its words apart from the names would need its own table)
const SYS_PAR_RESAY = (r, model) => { const kept = [], names = [...SYS_PAR_ARR(model && model.nodes), ...SYS_PAR_ARR(model && model.edges)].flatMap(x => [x, ...SYS_PAR_ARR(x && x.members)])
    .map(x => (SYS_PAR_OBJ(x) ? String(x.label ?? '') : '')).filter(s => /\b(connector|port|part)s?\b/.test(s)).sort((a, b) => b.length - a.length);
  const re = s => SYS_PAR_WORDS.reduce((x, [a, b]) => x.replace(a, b), names.reduce((x, k) => x.split(k).join(`\0${kept.push(k) - 1}\0`), s)).replace(/\0(\d+)\0/g, (_, k) => kept[k]);
  return SYS_PAR_OBJ(r) && typeof r.say === 'string' ? { ...r, say: re(r.say) } : SYS_PAR_OBJ(r) && typeof r.error === 'string' ? { ...r, error: re(r.error) } : r; };
const SYS_PAR_ON = hook => (model, view, ...a) => { const P = SYS_AS_UML(model, view); return SYS_PAR_RESAY(SYS_BACK(hook(P.model, P.view, ...a), model, view), model); };
function SYS_PAR_CONNECT(model, view, from, to, at, line) {
  const I = SYS_PAR_INDEX(model, view);
  const box = [from, to].map(id => I.el(id)).find(x => x && x.type === 'sysml.ConstraintProperty'); // a binding ends on a parameter of it, not its box
  if (box && SYS_PAR_OBJ(line) && line.type === 'sysml.BindingConnector') return { error: `A binding joins values and parameters: pick a parameter of ${SYS_PAR_NAME(box)}` };
  const turn = SYS_PAR_OBJ(line) && line.type === 'sysml.BindingConnector' && !I.el(from) && !I.E.has(from) && String(from).includes('->') && (I.el(to) || !String(to).includes('->'));
  return SYS_PAR_ON(csConnect)(model, view, turn ? to : from, turn ? from : to, at, SYS_PAR_ENTRY(line));
}
function SYS_PAR_ADD(model, view, entry, label, at) {
  const t = SYS_PAR_OBJ(entry) ? entry.type : null, I = SYS_PAR_INDEX(model, view);
  if (t === 'sysml.ValueProperty' && I.S && I.S.type === 'sysml.ConstraintBlock') return { error: 'A constraint block holds no value property: add a parameter row (param name : Type)' };
  const r = SYS_PAR_ON(csAdd)(model, view, SYS_PAR_ENTRY(entry), label, at);
  // a constraint property typed by nothing or a block: refused, the row's form said (constraint-type, audit 44)
  return bdTypeGuard(model, Object.hasOwn(SYS_PAR_PROP, t) ? SYS_PAR_MAP(r, cs => cs.map(c => (SYS_PAR_OBJ(c) && c.op === 'add' && SYS_PAR_OBJ(c.element) ? { ...c, element: { ...c.element, type: t } } : c))) : r);
}
function SYS_PAR_MEMBER(model, view, owner, id, text) {
  const param = /^param\s+/i.test(String(text)), t = String(text).replace(/^param\s+/i, 'port '), was = id == null ? null : SYS_PAR_INDEX(model, view).el(id);
  // a port row (port, proxy port, full port) adds a port this view never draws
  if (!param && /^(?:(?:proxy|full)\s+)?port\s+[^\s:]/i.test(String(text).trim())) return SYS_PAR_MEMBERS.add();
  if (param && /^param\s+:/i.test(String(text).trim())) return { error: 'A parameter is param name : Type' }; // no name: not a property named port
  if (was && param !== (was.type === 'sysml.ConstraintParameter')) return { error: `A row keeps its member's kind: delete ${SYS_PAR_NAME(was)} and add a ${param ? 'param' : 'property'} row` };
  // a new row's kind is its owner's: a constraint block holds parameters, a block constraint and value properties (no ports here)
  const o = was ? null : SYS_PAR_INDEX(model, view).el(owner), cb = o && o.type === 'sysml.ConstraintBlock';
  if (o && Object.hasOwn(SYS_PAR_SUBJ, o.type) && param !== cb) return { error: cb ? 'A constraint block holds parameters: add a row param name : Type' : 'A parameter belongs to a constraint block: on a block a row is name : Type' };
  return bdTypeGuard(model, param ? SYS_PAR_ON(csMember)(model, view, owner, id, t) : SYS_PAR_KEEP(model, was, SYS_PAR_ON(csMember)(model, view, owner, id, t))); // audit 44
}
// a property row's kind is its type's, as a new row's is (SYS_BACK): a type that names a constraint block makes a constraint
// property, any other a value property. A retype across that line, by its row or by F2, is refused as a changed keyword is
// (audit 20: it kept the kind, typed by the other's type)
function SYS_PAR_KEEP(model, was, r) {
  const cs = Array.isArray(r) ? r : SYS_PAR_OBJ(r) && Array.isArray(r.commands) ? r.commands : [];
  const pathOf = p => (Array.isArray(p) ? p.join('.') : String(p));
  const to = was && Object.hasOwn(SYS_PAR_PROP, was.type) && cs.find(c => SYS_PAR_OBJ(c) && c.op === 'set' && c.id === was.id
    && (pathOf(c.path) === 'props.valueType' || (pathOf(c.path) === 'props' && SYS_PAR_OBJ(c.value))));
  if (!to) return r;
  const vt = pathOf(to.path) === 'props' ? to.value.valueType : to.value;
  const cb = SYS_PAR_HAS(vt) && SYS_PAR_ARR(model.nodes).some(n => SYS_PAR_OBJ(n) && n.type === 'sysml.ConstraintBlock' && elName(n) === vt);
  if (cb === (was.type === 'sysml.ConstraintProperty')) return r;
  return { error: `A row keeps its member's kind: ${cb ? `value ${SYS_PAR_NAME(was)} is typed by no constraint block; delete it and add a constraint property row`
    : `constraint property ${SYS_PAR_NAME(was)} is typed by a constraint block; delete it and add a value row`}` };
}
const SYS_PAR_RENAME = (model, view, id, ...a) => SYS_PAR_KEEP(model, SYS_PAR_INDEX(model, view).el(id), SYS_PAR_ON(csRename)(model, view, id, ...a));
function SYS_PAR_FIELD(model, view, id, path, value) {
  const keep = SYS_PAR_KEEP(model, SYS_PAR_INDEX(model, view).el(id), [{ op: 'set', id, path, value }]);
  if (keep && keep.error) return keep;
  return bdField(model, view, id, path, value);
}
const SYS_PAR_OWNER = (model, view, id, parent) => SYS_OWNER(model, view, id, parent, {
  diagram: 'sysml.parametric',
  nameOf: SYS_PAR_NAME,
  memberWord: 'parameter',
  subjectCopy: 'the subject draws its properties and parameters inside it, nothing else',
  viewCopy: 'a parametric diagram only nests properties inside its subject',
});
const SYS_PAR_MEMBERS = {
  print: m => (m.type === 'sysml.ConstraintParameter' ? `param ${m.label ?? ''}${SYS_PAR_HAS(SYS_PAR_PROPS(m).valueType) ? ' : ' + SYS_PAR_PROPS(m).valueType : ''}`
    : `${m.label ?? ''}${SYS_PAR_HAS(SYS_PAR_PROPS(m).valueType) ? ' : ' + SYS_PAR_PROPS(m).valueType : ''}${SYS_PAR_HAS(SYS_PAR_PROPS(m).multiplicity) ? ` [${SYS_PAR_PROPS(m).multiplicity}]` : ''}`),
  // what edits.member does not read is the block definition view's
  add: () => ({ error: 'A member here is a constraint or value property (name : Type) or a parameter (param name : Type)' }),
  edit: () => ({ error: 'This view edits constraint and value properties and parameters: the block definition view edits the rest' }),
  holds: n => Object.hasOwn(SYS_PAR_SUBJ, n.type),
};

/* ---- the PDF (§13): a word for each element, its rows, a binding's ends as its line text ---- */
const SYS_PAR_WORD_IDX = csModelMemo(m => SYS_PAR_INDEX(m, null)), SYS_PAR_VIEW_IDX = csViewMemo((m, v) => SYS_PAR_INDEX(m, v));
function SYS_PAR_WORD(model, id) {
  const x = SYS_PAR_WORD_IDX(model).el(id); if (!x) return null;
  return SYS_PAR_PROP[x.type] || SYS_PAR_SUBJ[x.type] || (x.type === 'sysml.ConstraintParameter' ? 'Parameter' : !x.type ? 'Element' : null); // no type: "Element", as named (audit 29)
}
// a member's row as drawn and said: one with no name (or "") by its id where SYS_PAR_TEXT names it so, a typed constraint or
// value property as ": Type" (audit 37); print stays F2's edit text (audit 36)
const SYS_PAR_SAID = m => (Object.hasOwn(SYS_PAR_PROP, m.type) && !SYS_PAR_HAS(m.label) && SYS_PAR_HAS(SYS_PAR_PROPS(m).valueType)
  ? SYS_PAR_MEMBERS.print({ ...m, label: '' }).trim() : SYS_PAR_MEMBERS.print({ ...m, label: elName(m) }));
function SYS_PAR_ROWS(model, view, id) {
  const I = SYS_PAR_VIEW_IDX(model, view), x = I.el(id); if (!x) return null;
  if (x.type === 'sysml.ConstraintProperty') { const e = SYS_PAR_EXPR(I.block(x)); return [SYS_PAR_TEXT(x), ...(e ? [e] : [])]; }
  if (x.type === 'sysml.ValueProperty') return [SYS_PAR_TEXT(x)];
  if (x.type === 'sysml.ConstraintParameter') return SYS_PAR_HAS(SYS_PAR_PROPS(x).valueType) ? [String(SYS_PAR_PROPS(x).valueType)] : [];
  if (x.type === 'sysml.ConstraintBlock' && x !== I.S) { const e = SYS_PAR_EXPR(x); return [...(e ? [e] : []), ...I.params(x).map(SYS_PAR_SAID)]; }
  if (x !== I.S) return null;
  // the subject: what it shows. Its bindings are the Lines table's (print.js lists a line drawn to a member's owner), not listed again here
  return SYS_PAR_ARR(x.members).filter(m => SYS_PAR_OBJ(m) && (Object.hasOwn(SYS_PAR_PROP, m.type) || m.type === 'sysml.ConstraintParameter')).map(SYS_PAR_SAID);
}
// "ecoRange to range of eco"
function SYS_PAR_LINE_TEXT(model, view, id) {
  const I = SYS_PAR_VIEW_IDX(model, view), e = I.E.get(id); if (!e || e.type !== 'sysml.BindingConnector') return null;
  const at = k => { const x = I.el(e[k]), p = SYS_PAR_PART(e, k); return `${x ? SYS_PAR_NAME(x) : String(e[k])}${p != null ? ' of ' + SYS_PAR_NAME(I.el(p) || { id: p }) : ''}`; };
  return `${at('from')} to ${at('to')}`;
}

const SYS_PAR_STEREO = { key: 'stereotypes', label: 'Stereotypes', kind: 'list' };
const SYS_PAR_FIELDS = [{ key: 'valueType', label: 'Type', kind: 'text' }, { key: 'multiplicity', label: 'Multiplicity', kind: 'text' }, SYS_PAR_STEREO];
const SYS_PAR_TYPE = registerDiagramType('sysml.parametric', {
  title: 'parametric diagram',
  elements: [['sysml.ConstraintProperty', 'Constraint property'], ['sysml.ValueProperty', 'Value property'], ['uml.Comment', 'Comment']].map(([type, label]) => ({ type, label })),
  lines: [['sysml.BindingConnector', 'Binding'], ['uml.CommentLink', 'Comment link']].map(([type, label]) => ({ type, label })),
  props: {
    'sysml.ConstraintProperty': SYS_PAR_FIELDS, 'sysml.ValueProperty': SYS_PAR_FIELDS,
    'sysml.ConstraintParameter': [{ key: 'valueType', label: 'Type', kind: 'text' }, SYS_PAR_STEREO],
    'sysml.ConstraintBlock': [{ key: 'constraint', label: 'Constraint', kind: 'text' }, SYS_PAR_STEREO],
    'sysml.BindingConnector': [SYS_PAR_STEREO], 'sysml.Block': [SYS_PAR_STEREO], 'uml.Comment': [SYS_PAR_STEREO], 'uml.CommentLink': [],
  },
  refs: { 'sysml.BindingConnector': { 'props.ends.from.part': 'cascade', 'props.ends.to.part': 'cascade' } }, // a deleted constraint property takes its bindings
  layout: Object.assign(SYS_PAR_GEO, { rank: false }), // the composite type ranks the properties itself: the host passes the pins alone
  boxIds: (model, view) => { const P = SYS_AS_UML(model, view), C = csPic(P.model, P.view); return [...new Set([...(C.S ? [C.sid] : []), ...C.boxed])]; },
  owners: SYS_OWNERS,
  ownerRequired: PROFILE_OWNED,
  member: SYS_PAR_MEMBERS,
  validate: (model, view) => [...SYS_PAR_PROBLEMS(model, view), ...SYS_TEXT_PROBLEMS(model)], // and the props drawn as text (audit 40)
  rules: SYS_PAR_RULES,
  describe: SYS_PAR_DESCRIBE,
  word: SYS_PAR_WORD,
  rows: SYS_PAR_ROWS,
  text: SYS_PAR_LINE_TEXT,
  edits: { connect: SYS_PAR_CONNECT, moveTo: SYS_PAR_ON(csMoveTo), add: SYS_PAR_ADD, remove: SYS_PAR_ON(csRemove), rename: SYS_PAR_RENAME, member: SYS_PAR_MEMBER, field: SYS_PAR_FIELD, owner: SYS_PAR_OWNER },
});

export { SYS_PAR_TYPE, SYS_PAR_GEO, SYS_PAR_PROBLEMS };
