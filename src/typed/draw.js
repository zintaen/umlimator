import { TYPED, kindWord } from '../core/registry.js';
import { brLines, esc, fit, textW, widest } from '../core/text.js';
import { trimLine } from '../draw/lines.js';
import { SHAPE, boxOut, drawnPts, portsOn, r2 } from '../draw/shapes.js';
import { hasKey } from '../map/kinds.js';
import { isGone } from '../core/model.js';

/* What a typed view draws and a map never does (risks.md C5): the classifier shape, a typed line's ends and its end labels.
   Only lib/umlimator-all.js holds this file; it installs SHAPE.classifier and TYPED.lines (registry.js) as it loads. */

// ---- the classifier (1.5). Its drawing input, on a typed view's node (not the model: 1.9 fills it from the model and the
// view's present; a map never draws it): shape 'classifier'; label; type ('uml.Class', named in its accessible name);
// stereotypes [text], shown «…» over the name; abstract (the name in italics); underline (the name underlined: an instance, notes/stage-2.md §9.1); compartments [{ name, members }] in order
// ('attributes', 'operations', 'literals'), each member in the model's envelope ({ type, label, props }); collapsed
// [compartment names], hidden with no divider; rows: at most that many rows in a compartment, then "+k more" (stage 1 note §5);
// a compartment's title: true draws its name as its first row, centred and muted (SysML's named compartments, notes/milestone-3.md
// §7.1); ariaOwn: the accessible name in full, in place of the one built here (§6.1). No UML type sets either; aria, the
// type's own accessible name, wins over the one built here too (audit 30)
const CL = { pad: 8, name: 13, row: 11, st: 14, nl: 18, nlh: 16, rl: 15, gap: 5, empty: 10, minW: 96, maxW: 320 };
const VIS = { public: '+', private: '-', protected: '#', package: '~' };
// a member's row in UML's form, its «stereotypes» first: "+ total: Money [1]", "+ /count: Integer = 0", "+ place(at: Date): Order"; a literal's label
const obj = x => !!x && typeof x === 'object'; // an entry the classifier reads; null, text or a number is passed over
function memberText(m) { const p = obj(m.props) ? m.props : {}, has = x => x != null && x !== '', name = (Array.isArray(p.stereotypes) ? p.stereotypes.filter(has).map(t => `«${t}» `).join('') : '') + (hasKey(VIS, p.visibility) ? VIS[p.visibility] + ' ' : '') + (p.isDerived ? '/' : '') + (m.label ?? '');
  if (/Operation$/.test(m.type || '')) return name + '(' + (Array.isArray(p.parameters) ? p.parameters.filter(obj) : []).map(a => (has(a.direction) && a.direction !== 'in' ? a.direction + ' ' : '') + (a.name ?? '') + (has(a.valueType) ? ': ' + a.valueType : '')).join(', ') + ')' + (has(p.returnType) ? ': ' + p.returnType : '');
  return name + (has(p.valueType) ? ': ' + p.valueType : '') + (has(p.multiplicity) ? ` [${p.multiplicity}]` : '') + (has(p.default) ? ' = ' + p.default : ''); }
// the classifier as drawn: its stereotypes, its compartments (all: every one, each with every member; comps: those shown,
// with their rows and how many they leave out), the head's height, and the size its text needs: as wide as its widest text,
// within minW and maxW (a longer row is cut: classSvg). An abstract name is in italics, which the measure (upright) does
// not see: it is measured a tenth wider (slant)
function classParts(n) {
  const hidden = new Set(Array.isArray(n.collapsed) ? n.collapsed : []), cap = Number.isFinite(n.rows) ? Math.max(0, Math.floor(n.rows)) : Infinity, slant = n.abstract ? 1.1 : 1;
  const stereo = (Array.isArray(n.stereotypes) ? n.stereotypes : []).filter(t => t != null && t !== '').map(String), st = stereo.map(t => `«${t}»`);
  const all = (Array.isArray(n.compartments) ? n.compartments : []).filter(obj).map(c => ({ name: String(c.name ?? ''), title: c.title === true, members: Array.isArray(c.members) ? c.members.filter(obj) : [] }));
  const comps = all.filter(c => !hidden.has(c.name)).map(c => ({ name: c.name, title: c.title, rows: c.members.slice(0, cap).map(m => ({ m, text: memberText(m) })), more: Math.max(0, c.members.length - cap) }));
  const name = brLines(n.label), texts = [...name.map(l => [l, CL.name, slant]), ...st.map(t => [t, CL.row, 1]), ...comps.flatMap(c => [...(c.title ? [[c.name, CL.row, 1]] : []), ...c.rows.map(r => [r.text, CL.row, 1]), ...(c.more ? [[`+${c.more} more`, CL.row, 1]] : [])])];
  const w = Math.ceil(Math.min(CL.maxW, Math.max(CL.minW, widest(texts, ([t, px, k]) => textW(t, px) * k + 2 * CL.pad))));
  const head = 2 * CL.gap + st.length * CL.st + CL.nl + (name.length - 1) * CL.nlh, tall = c => { const k = +c.title + c.rows.length + (c.more ? 1 : 0); return k ? 2 * CL.gap - 2 + k * CL.rl : CL.empty; };
  return { stereo, st, name, all, comps, head, tall, slant, size: { w, h: comps.reduce((a, c) => a + tall(c), head) } };
}
const words = kindWord; // 'uml.DataType': "Data type"; of no notation, as written (registry.js, audit 30)
function classSvg(n, c, f) { // its outline, its head, then each compartment under a divider, every text cut to the box (fit)
  const { stereo, st, name: nm, all, comps, head, tall, slant } = classParts(n), { x, y, w, h } = n, max = w - 2 * CL.pad, cx = r2(x + w / 2);
  const font = (px, wt, it) => `style="font:${it ? 'italic ' : ''}${wt} ${px}px var(--um-sans, sans-serif)"`;
  const row = (cls, fill, ty, t, more = '') => `<text x="${r2(x + CL.pad)}" y="${r2(ty)}" class="${cls}" fill="${fill}"${more}>${esc(fit(t, CL.row, max))}</text>`;
  const out = [`<rect x="${x}" y="${y}" width="${w}" height="${h}" class="n-mask"/><rect x="${x}" y="${y}" width="${w}" height="${h}" class="n-body" fill="${f}" stroke="${c}"/>`];
  let ty = y + CL.gap; const hd = [];
  st.forEach(t => { hd.push(`<text x="${cx}" y="${r2(ty + 11)}" text-anchor="middle" class="c-st" fill="var(--um-muted)" ${font(CL.row, 400)}>${esc(fit(t, CL.row, max))}</text>`); ty += CL.st; });
  nm.forEach((l, i) => hd.push(`<text x="${cx}" y="${r2(ty + 14 + i * CL.nlh)}" text-anchor="middle" class="c-name" fill="var(--um-text)" ${font(CL.name, 600, n.abstract)}${n.underline ? ' text-decoration="underline"' : ''} data-o="${esc(n.id)}">${esc(fit(l, CL.name, max / slant))}</text>`));
  out.push(`<g class="c-head" data-band="${r2(y)} ${r2(y + head)}">${hd.join('')}</g>`);
  let top = y + head;
  comps.forEach((C, i) => { const bh = i === comps.length - 1 ? Math.max(y + h - top, 0) : tall(C), at = j => top + CL.gap - 1 + (j + C.title) * CL.rl + 11.5;
    const rows = C.rows.map((r, j) => { const p = obj(r.m.props) ? r.m.props : {};
      return row('c-row', 'var(--um-text)', at(j), r.text, ` ${font(CL.row, 400, /Operation$/.test(r.m.type || '') && p.isAbstract)}${p.isStatic ? ' text-decoration="underline"' : ''}`); });
    if (C.title) rows.unshift(`<text x="${cx}" y="${r2(at(-1))}" text-anchor="middle" class="c-title" fill="var(--um-muted)" ${font(CL.row, 400)}>${esc(fit(C.name, CL.row, max))}</text>`);
    if (C.more) rows.push(row('c-more', 'var(--um-muted)', at(C.rows.length), `+${C.more} more`, ` ${font(CL.row, 400)}`));
    out.push(`<g class="c-comp" data-comp="${esc(C.name)}" data-band="${r2(top)} ${r2(top + bh)}"><path d="M${x} ${r2(top)}H${x + w}" class="n-det" stroke="${c}"/>${rows.join('')}</g>`);
    top += bh; });
  // its accessible name (A1): "Class Order (entity, abstract), 2 attributes, 1 operation", every member counted, shown or not
  const counts = all.map(C => `${C.members.length} ${C.members.length === 1 ? C.name.replace(/s$/, '') : C.name}`), why = [...stereo, ...(n.abstract ? ['abstract'] : [])];
  // the name the type computed (n.aria: the one describe() and the outline give) wins over the one built here, which reads an
  // implied keyword twice ("Interface Payable (interface)") and drops what only the type knows (an interface's providers) (audit 30)
  const name = typeof n.ariaOwn === 'string' && n.ariaOwn ? n.ariaOwn : typeof n.aria === 'string' && n.aria ? n.aria : [`${words(n.type || 'uml.Class')} ${n.label ?? ''}${why.length ? ` (${why.join(', ')})` : ''}`, ...counts, ...(n.opensTo ? [`opens ${n.opensTo}`] : [])].join(', ');
  return `<g class="node classifier" data-id="${esc(n.id)}" data-shape="classifier" tabindex="-1" role="img" aria-label="${esc(name)}">${out.join('')}</g>`;
}
const CLASSIFIER = { // UML's class box (1.5): a rectangle, its name compartment, then one compartment per member kind (classParts)
  size: n => classParts(n).size, out: boxOut(0), face: n => [n.y, n.y + n.h], inset: () => 0, draw: classSvg };
CLASSIFIER.ports = (n, side, k = 1) => portsOn(CLASSIFIER, n, side, k);
SHAPE.classifier = CLASSIFIER;

// A typed view's line (1.5; a map's lines never read it) says how it is drawn in e.end: { from, to, dashed, labels }. from
// and to name an end in this table, the line's ends as UML draws them (none, or a name it does not hold, draws no marker);
// dashed: a dependency's or realization's line, 'dot' a dotted one (BPMN's association, notes/milestone-4b.md §10);
// labels: each end's role and multiplicity (endLabels). Each end: [its length, half its height, its path pointing right
// with the tip at its length, its fill]. Its tip is where the line ends, on the node's outline. Hollow is the stage's
// background, filled the line's own colour (T2), in either theme. The socket (notes/stage-5.md §9.2) is a usage's end on
// an interface drawn as a 16 px ball: a half circle of radius 11 open towards the ball, its middle on the line 3 px before
// the end (the ball's outline), its centre 8 px past it (the ball's)
const ENDS = { none: null, arrow: [10, 4, 'M0 0L10 4L0 8Z', 'line'], open: [10, 5, 'M0 0L10 5L0 10', 'none'], triangle: [13, 7, 'M0 0L13 7L0 14Z', 'hollow'],
  diamond: [16, 6, 'M0 6L8 0L16 6L8 12Z', 'hollow'], 'filled-diamond': [16, 6, 'M0 6L8 0L16 6L8 12Z', 'line'], socket: [3, 11, 'M11 0A11 11 0 0 0 11 22', 'none'],
  'filled-triangle': [13, 7, 'M0 0L13 7L0 14Z', 'line'], // an extension's, at the metaclass (notes/stage-6.md §4.1)
  circle: [8, 4, 'M0 4A4 4 0 1 0 8 4A4 4 0 1 0 0 4Z', 'hollow'], // a message flow's start, its far side the line's end (notes/milestone-4b.md §10)
  // a BPMN default flow's slash across the line near its source: of length 0, so the line is not cut back, the slash 6 to 14 px
  // along it (negative x: back along the line from its end)
  slash: [0, 6, 'M-14 1L-8 11', 'none'] };
const endOf = (E, w) => hasKey(ENDS, E[w]) && ENDS[E[w]] ? E[w] : null;

// a typed line's end labels (1.5): each end's role and multiplicity (e.end.labels: { from: { role, mult }, to: { role, mult } }),
// each in a box reserved by its end. First choice: 4 px out from the outline along the line, 8 px to one side of it, clear of
// the end's marker; the role above a line that leaves sideways and left of one that leaves up or down, the multiplicity on
// the other side. A box that would meet a segment of its own line (7.5 px round it, so markers too), either end's node or
// a box placed before it moves away from the line, 4 px at a time, on its side and then the other, at the end or centred
// across it (a short end segment, a loop). pts: the line as drawn; e.s and e.t: its nodes. Layout (1.4) may take the boxes
// as obstacles; it moves them apart where many lines meet (L5). A role the author broke (a Mermaid <br>) is a line each, 12 px apart, its box as tall (audit 23)
const TD_BOXES = Symbol('boxes');
const tdMeets = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
function tdBoxGrid(boxes = []) {
  const small = new Map(), coarse = new Map(), big = [];
  const put = (grid, s, b) => {
    const x0 = Math.min(b.x, b.x + b.w), x1 = Math.max(b.x, b.x + b.w), y0 = Math.min(b.y, b.y + b.h), y1 = Math.max(b.y, b.y + b.h);
    const cx0 = Math.floor(x0 / s), cx1 = Math.floor(x1 / s), cy0 = Math.floor(y0 / s), cy1 = Math.floor(y1 / s);
    if ((cx1 - cx0 + 1) * (cy1 - cy0 + 1) > 64) return false;
    for (let cx = cx0; cx <= cx1; cx++) {
      let col = grid.get(cx); if (!col) grid.set(cx, col = new Map());
      for (let cy = cy0; cy <= cy1; cy++) { let cell = col.get(cy); if (!cell) col.set(cy, cell = []); cell.push(b); }
    }
    return true;
  };
  const add = b => {
    if (!b || !Number.isFinite(b.x) || !Number.isFinite(b.y) || !Number.isFinite(b.w) || !Number.isFinite(b.h)) return;
    if (!put(small, 64, b) && !put(coarse, 512, b)) big.push(b);
  };
  const hitGrid = (grid, s, c, skip) => {
    if (!grid.size) return false;
    const cx0 = Math.floor(c.x / s), cx1 = Math.floor((c.x + c.w) / s), cy0 = Math.floor(c.y / s), cy1 = Math.floor((c.y + c.h) / s);
    for (let cx = cx0; cx <= cx1; cx++) {
      const col = grid.get(cx); if (!col) continue;
      for (let cy = cy0; cy <= cy1; cy++) {
        const cell = col.get(cy); if (!cell) continue;
        for (let i = 0; i < cell.length; i++) { const k = cell[i]; if (k._alive !== false && (skip === undefined || k._skip !== skip) && tdMeets(c, k)) return true; }
      }
    }
    return false;
  };
  const hits = (c, skip) => {
    for (let i = 0; i < big.length; i++) { const k = big[i]; if (k._alive !== false && (skip === undefined || k._skip !== skip) && tdMeets(c, k)) return true; }
    return hitGrid(coarse, 512, c, skip) || hitGrid(small, 64, c, skip);
  };
  for (let i = 0; i < boxes.length; i++) add(boxes[i]);
  return { [TD_BOXES]: true, add, hits };
}

function endLabels(e, pts = e.pts, also = [], skip) { // also: boxes to keep clear of too (other lines, their labels: svgOf)
  const T = e.end && e.end.labels, out = []; if (!T || !pts || pts.length < 2) return out;
  const local = [];
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i - 1], q = pts[i];
    local.push({ x: Math.min(p[0], q[0]) - 7.5, y: Math.min(p[1], q[1]) - 7.5, w: Math.abs(q[0] - p[0]) + 15, h: Math.abs(q[1] - p[1]) + 15 });
  }
  for (const n of [e.s, e.t]) if (n && Number.isFinite(n.x)) local.push({ x: n.x - 2, y: n.y - 2, w: n.w + 4, h: n.h + 4 });
  const indexed = also && also[TD_BOXES] ? also : Array.isArray(also) && also.length >= 24 ? tdBoxGrid(also) : null;
  const extra = indexed || !Array.isArray(also) ? null : also;
  const blocked = c => {
    for (let i = 0; i < local.length; i++) if (tdMeets(c, local[i])) return true;
    for (let i = 0; i < out.length; i++) if (tdMeets(c, out[i])) return true;
    if (indexed) return indexed.hits(c, skip);
    if (extra) for (let i = 0; i < extra.length; i++) if (tdMeets(c, extra[i])) return true;
    return false;
  };
  [['from', pts[0], pts[1]], ['to', pts[pts.length - 1], pts[pts.length - 2]]].forEach(([end, p, q]) => {
    const at = T[end] || {}, flat = Math.abs(q[0] - p[0]) >= Math.abs(q[1] - p[1]), dir = Math.sign(flat ? q[0] - p[0] : q[1] - p[1]) || 1;
    [['role', at.role, -1], ['mult', at.mult, 1]].forEach(([kind, t, side]) => { if (t == null || t === '') return;
      const ls = brLines(t), w = r2(widest(ls, l => textW(l, 10)) + 6), h = 14 + (ls.length - 1) * 12, along = (v, d, mid) => mid ? v - d / 2 : dir > 0 ? v + 4 : v - 4 - d, aside = (v, d, s, o) => s < 0 ? v - o - d : v + o;
      const box = (o, s, mid) => ({ end, kind, text: String(t), x: r2(flat ? along(p[0], w, mid) : aside(p[0], w, s, o)), y: r2(flat ? aside(p[1], h, s, o) : along(p[1], h, mid)), w, h });
      let b = null;
      search: for (let o = 8; o <= 400; o += 4) for (const s of [side, -side]) for (const mid of [false, true]) { const c = box(o, s, mid); if (!blocked(c)) { b = c; break search; } }
      out.push(b || box(8, side, false)); }); });
  return out;
}

// svgOf's typed lines (TYPED.lines): { id, edges, drawn, lstyle, MC } -> defs, the markers of the ends drawn; edge(e, i), a
// line with ends: its style, its points trimmed for its flow, its markers; labels(i): its end labels' text.
// First each end on a node drawn by a typed shape with an inset (a circle, a diamond: notes/stage-4.md §4.2) is slid from
// the node's box onto its outline, as a map's on its cards: drawn[i] becomes a copy (drawnPts), so the layout's points,
// which a memo hands back (Q13), are never changed. Every typed shape with an inset gets the
// copy, its ends rounded; where the inset is 0 (the classifier, a package, an object) the ends stay on the box
const insetLook = n => { const S = n && hasKey(SHAPE, n.shape) ? SHAPE[n.shape] : null; return S && S.draw && S.inset ? { ...n, S } : null; };
// a line drawn added or removed, as svgOf's estyle reads it: its style when it has one, else its change mark in any letter case
const chgStyle = e => { const c = typeof e.change === 'string' ? e.change.toLowerCase() : '', s = e.style || (c === 'added' || c === 'new' ? 'added' : c === 'removed' ? 'removed' : '');
  return s === 'added' || s === 'removed'; };
TYPED.lines = ({ id, nodes = [], families = [], edges, drawn, lstyle, MC }) => {
  edges.forEach((e, i) => { if (e.pts) drawn[i] = drawnPts(e, insetLook); });
  const ends = [...new Set(edges.flatMap(e => e.end ? ['from', 'to'].map(w => endOf(e.end, w)).filter(Boolean).map(k => k + '-' + lstyle(e).m) : []))];
  const endMark = km => { const k = km.slice(0, km.lastIndexOf('-')), m = km.slice(k.length + 1), [L, H, p, fl] = ENDS[k];
    return `<marker id="${id}-${km}" markerWidth="${L || 16}" markerHeight="${2 * H}" refX="${L}" refY="${H}" orient="auto-start-reverse" markerUnits="userSpaceOnUse" overflow="visible"><path d="${p}" fill="${fl === 'line' ? MC[m] : fl === 'hollow' ? 'var(--um-stage-bg)' : 'none'}" stroke="${MC[m]}" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/></marker>`; };
  // a typed line's end labels keep clear of the other lines, every line's label (its own too: audit 38), every node drawn
  // and each box's header room (audit 38, as portsDrawn's port names) and the end labels placed before them (1.9, L5)
  let grid = null;
  const fin = b => b && Number.isFinite(b.x) && Number.isFinite(b.y) && Number.isFinite(b.w) && Number.isFinite(b.h);
  const endGrid = () => {
    if (grid) return grid;
    grid = tdBoxGrid();
    if (Array.isArray(nodes)) nodes.forEach(n => { if (fin(n)) grid.add({ x: n.x - 2, y: n.y - 2, w: n.w + 4, h: n.h + 4 }); });
    if (Array.isArray(families)) families.forEach(f => { if (fin(f)) grid.add({ x: f.x - 2, y: f.y - 2, w: f.w + 4, h: 26 }); });
    edges.forEach((e, j) => {
      if (fin(e.lbl)) grid.add(e.lbl);
      const p = drawn[j];
      if (p) for (let k = 1; k < p.length; k++) grid.add({ x: Math.min(p[k - 1][0], p[k][0]) - 3, y: Math.min(p[k - 1][1], p[k][1]) - 3, w: Math.abs(p[k][0] - p[k - 1][0]) + 6, h: Math.abs(p[k][1] - p[k - 1][1]) + 6, _skip: j });
    });
    return grid;
  };
  const endLabs = i => {
    const e = edges[i], pts = drawn[i];
    if (!e.end || !e.end.labels || !pts || pts.length < 2) return [];
    const bs = endLabels(e, pts, endGrid(), i);
    bs.forEach(b => grid.add(b));
    return bs;
  };
  return {
    defs: ends.map(endMark).join(''),
    edge(e, i) { const E = e.end; if (!E) return null;
      // a dashed notation keeps its dash when the line is added: a flowing line's own dash would draw a dependency as an
      // association, a message flow as a sequence flow (audit 46); and a solid one stays solid when it is added or removed, so
      // an added generalization is no realization, a removed association no dependency (audit 47): the change is its colour
      const st = E.dashed ? { ...lstyle(e), dash: E.dashed === 'dot' ? '2 3' : '6 4', flow: false } : chgStyle(e) ? { ...lstyle(e), dash: '', flow: false } : lstyle(e), cut = w => endOf(E, w) ? ENDS[endOf(E, w)][0] : 0, at = w => endOf(E, w) ? `url(#${id}-${endOf(E, w)}-${st.m})` : '';
      return { st, pts: trimLine(drawn[i], cut('from'), cut('to')), marks: `${at('to') ? `marker-end="${at('to')}"` : ''} ${at('from') ? `marker-start="${at('from')}"` : ''}` }; },
    labels: i => edges[i].end ? endLabs(i).map(b => brLines(b.text).map((l, k) => `<text x="${r2(b.x + b.w / 2)}" y="${r2(b.y + 10.5 + k * 12)}" text-anchor="middle" class="end-lab" data-i="${i}" data-end="${b.end}" data-box="${b.x} ${b.y} ${b.w} ${b.h}" fill="var(--um-muted)" style="font:500 10px var(--um-sans, sans-serif)">${esc(l)}</text>`).join('')).join('') : '',
  };
};

/* ---- the diff page's live members (audit 56): what a count in a name says there is the model after's ----
   goneIn(view, el) asks isGone (src/core/model.js) of an id on a picture of view, el(id) its element: a card taken out of the
   view too, which diff() marks in view.nodeOverrides only. A count of what a view shows reads goneIn, a count of the model's
   members isGone, as the model after counts each */
const goneIn = (view, el) => { const ov = view !== null && typeof view === 'object' && view.nodeOverrides !== null && typeof view.nodeOverrides === 'object' ? view.nodeOverrides : {};
  return id => isGone(el(id)) || (typeof id === 'string' && Object.hasOwn(ov, id) && isGone(ov[id])); };
// a line the model after draws, which a card's name counts on the diff page: not one diff() drew back removed, nor one to or
// from a card gone(id) says it drew back removed (a card itself removed counts all it had, the model before's)
const liveLine = (e, gone) => !isGone(e) && !gone(e.from) && !gone(e.to);
// which of ids the model after holds there: a gone one gives, in its place, what it holds (kids(id)), which the model after
// moves up to its owner (audit 56: a package or a topic taken out of a view, its own still drawn in it on the diff page)
function liveOf(ids, gone, kids = () => [], seen = new Set()) { const out = [];
  for (const id of ids) { if (seen.has(id)) continue; seen.add(id); if (gone(id)) out.push(...liveOf(kids(id), gone, kids, seen)); else out.push(id); }
  return out; }

export { brLines, endLabels, ENDS, goneIn, liveLine, liveOf, tdBoxGrid };
