import { r2 } from '../draw/shapes.js';

/* ---------- the time-axis layout (work package 3.2, notes/stage-3.md §3.2) ----------
   layoutTimeAxis(input) -> out, the geometry of a sequence (and later of an interaction overview's inline interaction): no
   DOM, no model. Sizes come in measured (the type measures inside the host's measure; src/uml/frame.js gives the sizes of
   what its shapes draw). Only lib/umlimator-all.js holds this file.

   input = {
     heads:  [{ id, w, h, born, again, ends, kills }],  lifelines, left to right; born, ends: the row that creates it, deletes it;
                                                  again: the rows of later creates (each in another operand), a head each
                                                  kills: the rows of other deletes, a cross each on a stem that runs on
     rows:   [{ id, kind, a, b, w, h, parent }],  occurrences in time order (an index here is an index into view.edges).
                                                  kind 'line' (head a to head b), 'self' (a), 'span' (heads a to b: an
                                                  interaction use); w, h: its label's box (a use's: frame.js useSize);
                                                  parent: its operand, or none
     groups: [{ id, parent, tag: { w, h }, parts: [{ id, guard: { w, h } }] }],  fragments, outermost first; parts: operands
     bars:   [{ head, from, to, depth }],         activations by row (src/uml/interaction.js); depth 1 is the outermost
   }
   out = { heads: [{ id, x, y, w, h, again?: [y] }], stems: [{ head, x, y1, y2, cross, kills?: [y], gaps: [{ y1, y2 }] }],
           bars: [{ head, depth, x, y, w, h }], frames: [{ id, x, y, w, h, dividers: [{ part, y }], parts: [{ id, x, y, w, h, gx, gy }] }],
           spans: [{ id, x, y, w, h }], lines: [{ id, pts, lbl }], slots: [{ index, y, parent, after }], bounds, problems }
   A frame's tag is drawn at its top left corner; a part's guard at (gx, gy). Bars come deepest last, to be drawn in order.
   Problems: { level, message, ids }, never warn(). */

const TA = {
  top: 16, head: 16, // the heads' top; from the tallest head to the first row
  band: 8, // a slot's band: every slot gets its own, so no two share a y
  above: 4, after: 6, // a label's bottom to its arrow; an arrow to its row's end
  drop: 16, loop: 28, // a self-message's loop: how far down (at least its label's height), how far right of its bar
  bar: 10, step: 6, short: 14, // a bar's width; each level of depth to the right; a bar with no end of its own
  gap: 24, room: 6, // between two heads; between a label and what is beside it
  pad: 10, nest: 10, // a frame's or a use's edge outside the bars of its lifelines; each frame or use nested inside, 10 px more
  gx: 8, hdr: 4, div: 3, empty: 14, close: 8, // a guard's inset; the header under its tag; a divider to its guard; an empty operand; a frame's end
  cut: 320, hit: 12, edge: 16, tail: 24, // the widest head; half the stem's hit strip, and a gap's reach round a row; the margin; the stems past the last row
};

const taArr = x => (Array.isArray(x) ? x : []);
const taNum = x => (Number.isFinite(x) ? x : 0);

function layoutTimeAxis(input = {}) {
  const heads = taArr(input.heads), rows = taArr(input.rows), groups = taArr(input.groups), problems = [];
  const say = (level, message, ids) => problems.push({ level, message, ids });
  const col = new Map(heads.map((h, j) => [h.id, j])), cw = heads.map(h => Math.min(TA.cut, taNum(h.w))), hh = heads.map(h => taNum(h.h));
  const rowOk = i => Number.isInteger(i) && i >= 0 && i < rows.length;
  const born = heads.map(h => (h.born == null ? null : rowOk(h.born) ? h.born : (say('warning', `lifeline ${h.id}: born at row ${h.born}, which is not a row: drawn at the top`, [h.id]), null)));
  const again = heads.map(h => new Set(taArr(h.again).filter(rowOk))), made = (j, i) => born[j] === i || again[j].has(i); // a row that creates head j
  const ends = heads.map(h => (h.ends == null ? null : rowOk(h.ends) ? h.ends : (say('warning', `lifeline ${h.id}: ends at row ${h.ends}, which is not a row: its stem runs on`, [h.id]), null)));

  // operands: each one's fragment and place in it
  const opOf = new Map();
  groups.forEach(g => taArr(g.parts).forEach((p, k) => opOf.set(p.id, { g, k })));
  // each fragment's parent, checked once: one that is not an operand, or that lies inside the fragment itself, is reported
  // on the fragment, which is then drawn at the top
  const upOf = new Map(groups.map(g => [g.id, g.parent ?? null]));
  groups.forEach(g => { const p = upOf.get(g.id);
    if (p != null && !opOf.has(p)) { say('error', `fragment ${g.id}: its parent ${p} is not an operand: drawn at the top`, [g.id]); upOf.set(g.id, null); } });
  const safe = new Set();
  groups.forEach(g => {
    const vis = new Set([g]);
    for (let p = upOf.get(g.id); p != null;) {
      const o = opOf.get(p).g;
      if (o === g) { say('error', `fragment ${g.id}: its parent ${g.parent} lies inside it: drawn at the top`, [g.id]); upOf.set(g.id, null); safe.add(g); return; }
      if (safe.has(o)) break;
      if (vis.has(o)) return;
      vis.add(o);
      p = upOf.get(o.id);
    }
    vis.forEach(x => safe.add(x));
  });
  const cyclicIds = new Set(), cycState = new Map();
  for (const g0 of groups) {
    if (cycState.has(g0.id)) continue;
    const path = [];
    let id = g0.id;
    while (id != null && upOf.has(id) && !cycState.has(id)) {
      cycState.set(id, 1); path.push(id);
      const p = upOf.get(id);
      id = p != null && opOf.has(p) ? opOf.get(p).g.id : null;
    }
    const hit = id != null && (cycState.get(id) === 1 || cyclicIds.has(id));
    for (const x of path) { cycState.set(x, 2); if (hit) cyclicIds.add(x); }
  }
  const chainOf = (parent, who) => { const out = [], seen = new Set();
    for (let p = parent; p != null;) { const o = opOf.get(p);
      if (!o) { say('error', `${who}: its parent ${p} is not an operand: drawn outside it`, [who]); break; }
      if (seen.has(o.g.id)) break; seen.add(o.g.id); out.unshift(o); p = upOf.get(o.g.id); }
    return out; };
  // a fragment with content holds a row; one with none has no place in time and goes at the end of its parent's content
  const full = new Set();
  rows.forEach(r => { for (let p = r.parent, n = 0; p != null && n < groups.length; n++) { const o = opOf.get(p); if (!o || full.has(o.g.id)) break; full.add(o.g.id); p = upOf.get(o.g.id); } });
  const orphansByParent = new Map();
  groups.forEach(g => {
    if (!full.has(g.id) && taArr(g.parts).length) {
      const p = upOf.get(g.id);
      let a = orphansByParent.get(p); if (!a) { a = []; orphansByParent.set(p, a); }
      a.push(g);
    }
  });

  // ---- down the page: rows, frames, slots
  const R = [], frames = [], slots = [], open = [], openIdx = new Map(), placed = new Set(), seenFrame = new Set();
  let maxHh = 0;
  for (let j = 0; j < hh.length; j++) if (born[j] == null && hh[j] > maxHh) maxHh = hh[j];
  let y = TA.top + maxHh + TA.head, ri = 0, topN = 0;
  const slot = parent => { slots.push({ index: ri, y: r2(y + TA.band / 2), parent: parent ?? null, after: ri ? rows[ri - 1].id : null }); y += TA.band; };
  const partOf = L => (L ? L.g.parts[L.k].id : null);
  const item = L => { if (L ? L.n : topN) slot(partOf(L)); if (L) L.n++; else topN++; };
  const guard = (g, k) => (g.parts[k] && g.parts[k].guard) || { w: 0, h: 0 };
  const startPart = L => { L.n = 0; slot(partOf(L)); };
  const endPart = L => { orphans(partOf(L)); if (!L.n) y += TA.empty; slot(partOf(L)); L.fr.parts[L.k].bottom = y; };
  const divider = L => { L.k++; const gd = guard(L.g, L.k); L.fr.dividers.push({ part: L.g.parts[L.k].id, y });
    L.fr.parts.push({ id: L.g.parts[L.k].id, top: y, gy: y + TA.div, gw: gd.w }); y += 2 * TA.div + gd.h; };
  const advance = (L, k) => { while (L.k < k) { endPart(L); divider(L); startPart(L); } };
  function openFrag(g, k) {
    const L0 = open[open.length - 1] || null; item(L0);
    if (seenFrame.has(g.id)) say('warning', `fragment ${g.id}: its occurrences are not one run in time, operand by operand: drawn as more than one frame`, [g.id]);
    seenFrame.add(g.id); placed.add(g.id);
    const tag = g.tag || { w: 0, h: 0 }, g0 = guard(g, 0), head = Math.max(tag.h, g0.h) + TA.hdr;
    const fr = { id: g.id, g, top: y, lo: Infinity, hi: -Infinity, up: L0 ? L0.fr : null, kids: [], dividers: [], parts: [{ id: g.parts[0].id, top: y, gy: y + (tag.h - g0.h) / 2, gw: g0.w, first: true }] };
    if (fr.up) fr.up.kids.push(fr);
    frames.push(fr); y += head;
    const L = { g, k: 0, fr, n: 0 }; openIdx.set(g, open.length); open.push(L); startPart(L); advance(L, k);
  }
  function closeTop() { const L = open[open.length - 1]; advance(L, L.g.parts.length - 1); endPart(L); y += TA.close; L.fr.bottom = y; openIdx.delete(L.g); open.pop(); }
  function orphans(parent) { // the fragments of this operand (or of the top) with nothing in them: at its end, each with a warning
    (orphansByParent.get(parent) || []).filter(g => !placed.has(g.id)).forEach(g => {
      say('warning', `fragment ${g.id} holds no occurrence: it has no place in time, so it is drawn at the end of ${parent == null ? 'the interaction' : 'operand ' + parent}`, [g.id]);
      openFrag(g, 0); closeTop(); });
  }
  groups.filter(g => !taArr(g.parts).length).forEach(g => say('warning', `fragment ${g.id} has no operand: not drawn`, [g.id]));

  slot(null);
  for (; ri < rows.length;) {
    const r = rows[ri];
    if (r.parent != null && opOf.has(r.parent) && !cyclicIds.has(opOf.get(r.parent).g.id)) {
      const add = [];
      let cur = opOf.get(r.parent), m = 0, adv = -1;
      while (cur) {
        const od = openIdx.get(cur.g);
        if (od !== undefined) {
          if (open[od].k === cur.k) m = od + 1;
          else { m = od; adv = cur.k; add.push(cur); }
          break;
        }
        add.push(cur);
        const p = upOf.get(cur.g.id);
        cur = p != null ? opOf.get(p) : null;
      }
      if (adv > open[m]?.k) { while (open.length > m + 1) closeTop(); advance(open[m], adv); add.pop(); }
      else while (open.length > m) closeTop();
      for (let i = add.length - 1; i >= 0; i--) openFrag(add[i].g, add[i].k);
    } else {
      const C = chainOf(r.parent, r.id).filter(o => taArr(o.g.parts).length);
      let m = 0; while (m < open.length && m < C.length && open[m].g === C[m].g && open[m].k === C[m].k) m++;
      if (m < open.length && m < C.length && open[m].g === C[m].g && C[m].k > open[m].k) { while (open.length > m + 1) closeTop(); advance(open[m], C[m].k); m++; }
      else while (open.length > m) closeTop();
      for (; m < C.length; m++) openFrag(C[m].g, C[m].k);
    }
    const L = open[open.length - 1] || null, ia = col.get(r.a), self = r.kind === 'self' || (r.kind === 'line' && r.a === r.b), ib = self ? ia : col.get(r.b);
    if (ia == null || ib == null || !['line', 'self', 'span'].includes(r.kind)) {
      say('error', ia == null || ib == null ? `${r.id}: ${ia == null ? r.a : r.b} is not a lifeline here: not drawn` : `${r.id}: kind "${r.kind}" is not line, self or span: not drawn`, [r.id]);
      R.push(null); ri++; continue; }
    item(L);
    const w = taNum(r.w), h = taNum(r.h), it = { r, ri, kind: r.kind === 'span' ? 'span' : self ? 'self' : 'line', a: Math.min(ia, ib), b: Math.max(ia, ib), from: ia, to: ib, w, h, top: y };
    if (it.kind === 'span') { it.y = y; it.yb = y + h; y += h; }
    else if (it.kind === 'self') { it.y = y + TA.above; it.yb = it.y + Math.max(TA.drop, h); y = it.yb + TA.after; }
    else { const nb = made(ib, ri) ? hh[ib] / 2 : 0; it.y = Math.max(y + h + TA.above, y + nb); it.yb = it.y; y = Math.max(it.y + TA.after, it.y + nb); }
    if (L) { L.fr.lo = Math.min(L.fr.lo, it.a); L.fr.hi = Math.max(L.fr.hi, it.b); }
    it.up = L ? L.fr : null; if (it.up && it.kind === 'span') it.up.kids.push(it);
    R.push(it); ri++;
  }
  while (open.length) closeTop();
  orphans(null);
  slot(null);
  const end = y + TA.tail;

  // ---- across: each head's reach either side of its stem, then the columns
  const bars = taArr(input.bars).map(b => ({ ...b, j: col.get(b.head), d: Math.max(1, Math.floor(taNum(b.depth)) || 1) })).filter(b => {
    const ok = b.j != null && rowOk(b.from) && rowOk(b.to) && R[b.from] && R[b.to] && b.to >= b.from;
    if (!ok) say('warning', `a bar on ${b.head} from row ${b.from} to row ${b.to}: ${b.j == null ? 'not a lifeline here' : 'its rows are not drawn, or end before they start'}: not drawn`, [b.head]);
    return ok; });
  const depth = heads.map(() => 1);
  bars.forEach(b => { if (b.d > depth[b.j]) depth[b.j] = b.d; });
  const solidL = heads.map((_, j) => Math.max(TA.bar / 2, born[j] != null || again[j].size ? cw[j] / 2 : 0));
  const solidR = heads.map((_, j) => Math.max(TA.bar / 2 + (depth[j] - 1) * TA.step, born[j] != null || again[j].size ? cw[j] / 2 : 0));
  const reachR = solidR.slice();
  R.forEach(it => { if (it && it.kind === 'self') reachR[it.a] = Math.max(reachR[it.a], solidR[it.a] + TA.loop + TA.room + it.w); });
  const adj = heads.map((_, j) => (j ? Math.max((cw[j - 1] + cw[j]) / 2 + TA.gap, reachR[j - 1] + TA.room + solidL[j]) : 0));
  const far = []; // [i, k, need]: X[k] - X[i] >= need
  const need = (i, k, d) => { if (i < 0 || k >= heads.length) return; if (k === i + 1) adj[k] = Math.max(adj[k], d); else far.push([i, k, d]); };
  R.forEach(it => { if (it && it.kind === 'line') { const n = it.from + Math.sign(it.to - it.from), i = Math.min(it.from, n); need(i, i + 1, solidR[i] + 2 * TA.room + it.w + solidL[i + 1]); } });
  // frames and uses: their edges, from the inside out (a frame's kids come after it in frames, so backwards)
  const spans = R.filter(it => it && it.kind === 'span').map(it => ({ lo: it.a, hi: it.b, kids: [], need: it.w, span: true, it }));
  const spanOf = new Map(spans.map(s => [s.it, s]));
  frames.forEach(fr => { fr.kids = fr.kids.map(k => (k.r ? spanOf.get(k) : k)); });
  const edgeOf = b => {
    if (b.span) { b.n = 0; } else {
      b.n = 0; for (const k of b.kids) if (k.n + 1 > b.n) b.n = k.n + 1;
      const tag = b.g.tag || { w: 0, h: 0 };
      b.need = Math.max(tag.w + TA.gx + b.parts[0].gw + TA.gx, 2 * TA.pad);
      for (let pi = 1; pi < b.parts.length; pi++) b.need = Math.max(b.need, 2 * TA.gx + b.parts[pi].gw);
    }
    if (!heads.length) { b.L = b.R = 0; return; }
    b.L = solidL[b.lo] + TA.pad + b.n * TA.nest; b.R = (b.span ? solidR[b.hi] : reachR[b.hi]) + TA.pad + b.n * TA.nest;
    b.kids.forEach(k => { if (k.lo === b.lo) b.L = Math.max(b.L, k.L + TA.nest); if (k.hi === b.hi) b.R = Math.max(b.R, k.R + TA.nest); });
    if (b.lo === b.hi) b.R = Math.max(b.R, b.need - b.L); else need(b.lo, b.hi, b.need - b.L - b.R);
    need(b.lo - 1, b.lo, solidR[b.lo - 1] + TA.room + b.L);
    need(b.hi, b.hi + 1, b.R + TA.room + solidL[b.hi + 1]);
    if (b.lo !== b.hi) need(b.lo, b.hi + 1, b.need - b.L + TA.room + solidL[b.hi + 1]);
  };
  for (let i = frames.length - 1; i >= 0; i--) { const fr = frames[i]; if (fr.up && fr.lo <= fr.hi) { fr.up.lo = Math.min(fr.up.lo, fr.lo); fr.up.hi = Math.max(fr.up.hi, fr.hi); } }
  frames.forEach(fr => { if (!(fr.lo <= fr.hi)) [fr.lo, fr.hi] = fr.up ? [fr.up.lo, fr.up.hi] : [0, heads.length - 1]; }); // nothing in it: its parent's lifelines
  spans.forEach(edgeOf); frames.slice().reverse().forEach(edgeOf);
  let left0 = heads.length ? Math.max(cw[0] / 2, solidL[0]) : 0;
  if (heads.length) {
    for (const b of spans) if (b.lo === 0 && b.L > left0) left0 = b.L;
    for (const b of frames) if (b.lo === 0 && b.L > left0) left0 = b.L;
  }
  const farByK = heads.map(() => []);
  far.forEach(([i, k, d]) => { if (k >= 0 && k < heads.length) farByK[k].push([i, d]); });
  const X = [];
  heads.forEach((_, j) => {
    X[j] = j ? X[j - 1] + adj[j] : TA.edge + left0;
    for (const [i, d] of farByK[j]) X[j] = Math.max(X[j], X[i] + d);
  });

  // ---- the pieces
  const yOf = i => R[i].y, endOf = (i, j) => { const it = R[i]; return it.kind === 'self' && it.a === j ? it.yb + TA.short : it.kind === 'span' ? it.yb : it.y; };
  const outBars = bars.map(b => { const it = R[b.from], y0 = it.kind === 'self' && it.a === b.j ? it.yb : yOf(b.from), y1 = Math.max(b.to === b.from ? y0 + TA.short : endOf(b.to, b.j), y0 + TA.short);
    return { head: b.head, depth: b.d, j: b.j, y0, y1, x: X[b.j] + (b.d - 1) * TA.step - TA.bar / 2 }; }).sort((a, b) => a.depth - b.depth);
  // Sweep active bars per lifeline ordered by y0 with a max-heap by outBars rank (depth + stable tie-break)
  const barsByJ = heads.map(() => []), qsByJ = heads.map(() => []);
  outBars.forEach((b, r) => { if (Number.isFinite(b.y0) && Number.isFinite(b.y1)) barsByJ[b.j].push({ b, r }); });
  const qAdd = (j, at) => { const q = { at, res: null }; if (Number.isFinite(at)) qsByJ[j].push(q); return q; };
  const qFor = R.map(it => {
    if (!it || it.kind === 'span') return null;
    if (it.kind === 'self') return [qAdd(it.a, it.y), qAdd(it.a, it.yb)];
    return [qAdd(it.from, it.y), made(it.to, it.ri) ? null : qAdd(it.to, it.y)];
  });
  const taMaxPush = (h, x) => {
    let i = h.length; h.push(x);
    while (i > 0) { const p = (i - 1) >> 1; if (h[p].r >= x.r) break; h[i] = h[p]; i = p; }
    h[i] = x;
  };
  const taMaxPop = h => {
    const last = h.pop();
    if (!h.length) return;
    let i = 0; const n = h.length;
    while (true) {
      const l = i * 2 + 1, r = l + 1; let s = i;
      if (l < n && h[l].r > last.r) s = l;
      if (r < n && h[r].r > (s === i ? last.r : h[l].r)) s = r;
      if (s === i) break;
      h[i] = h[s]; i = s;
    }
    h[i] = last;
  };
  for (let j = 0; j < heads.length; j++) {
    const bs = barsByJ[j], qs = qsByJ[j];
    if (!bs.length || !qs.length) continue;
    bs.sort((p, q) => p.b.y0 - q.b.y0);
    let sorted = true;
    for (let k = 1; k < qs.length; k++) if (qs[k].at < qs[k - 1].at) { sorted = false; break; }
    if (!sorted) qs.sort((p, q) => p.at - q.at);
    const h = [];
    let bi = 0;
    for (let k = 0; k < qs.length; k++) {
      const q = qs[k], at = q.at;
      while (bi < bs.length && bs[bi].b.y0 <= at + .5) taMaxPush(h, bs[bi++]);
      while (h.length && h[0].b.y1 < at - .5) taMaxPop(h);
      if (h.length) q.res = h[0].b;
    }
  }
  const side = (j, b, dir) => (b ? X[j] + (b.depth - 1) * TA.step + dir * TA.bar / 2 : X[j]);
  const outHeads = heads.map((h, j) => { const ys = [...again[j]].filter(i => R[i] && i !== born[j]).map(i => r2(yOf(i) - hh[j] / 2));
    return { id: h.id, x: r2(X[j] - cw[j] / 2), y: r2(born[j] != null && R[born[j]] ? yOf(born[j]) - hh[j] / 2 : TA.top), w: r2(cw[j]), h: r2(hh[j]), ...(ys.length ? { again: ys } : {}) }; });
  const lines = [];
  R.forEach((it, idx) => { if (!it || it.kind === 'span') return;
    const [q0, q1] = qFor[idx];
    if (it.kind === 'self') { const j = it.a, sx = side(j, q0.res, 1), ex = side(j, q1.res, 1), lx = Math.max(sx, ex) + TA.loop;
      it.pts = [[sx, it.y], [lx, it.y], [lx, it.yb], [ex, it.yb]]; it.lbl = { x: lx + TA.room, y: it.y + (it.yb - it.y - it.h) / 2, w: it.w, h: it.h }; }
    else { const dir = Math.sign(it.to - it.from), sx = side(it.from, q0.res, dir);
      const ex = q1 ? side(it.to, q1.res, -dir) : X[it.to] - dir * cw[it.to] / 2;
      const n = it.from + dir, near = n === it.to ? ex : dir > 0 ? X[n] - solidL[n] : X[n] + solidR[n], cx = (sx + near) / 2;
      it.pts = [[sx, it.y], [ex, it.y]]; it.lbl = { x: cx - it.w / 2, y: it.y - TA.above - it.h, w: it.w, h: it.h }; }
    lines.push({ id: it.r.id, ri: it.ri, pts: it.pts.map(p => p.map(r2)), lbl: { x: r2(it.lbl.x), y: r2(it.lbl.y), w: r2(it.w), h: r2(it.h) } }); });
  const boxX = b => (heads.length ? [X[b.lo] - b.L, Math.max(X[b.hi] + b.R, X[b.lo] - b.L + b.need)] : [TA.edge, TA.edge + b.need]);
  const outSpans = spans.map(s => { const [x0, x1] = boxX(s); s.it.box = [x0, x1]; return { id: s.it.r.id, x: r2(x0), y: r2(s.it.y), w: r2(x1 - x0), h: r2(s.it.h) }; });
  const outFrames = frames.map(fr => { const [x0, x1] = boxX(fr);
    return { id: fr.id, x: r2(x0), y: r2(fr.top), w: r2(x1 - x0), h: r2(fr.bottom - fr.top), dividers: fr.dividers.map(d => ({ part: d.part, y: r2(d.y) })),
      parts: fr.parts.map(p => ({ id: p.id, x: r2(x0), y: r2(p.top), w: r2(x1 - x0), h: r2(p.bottom - p.top), gx: r2(x0 + (p.first ? (fr.g.tag || { w: 0 }).w + TA.gx : TA.gx)), gy: r2(p.gy) })) }; });

  // stems, each cut round every row it lies under (S3): a row's label and arrow (a loop's too), 12 px above and below
  const reach = it => { if (it.kind === 'span') return [it.box[0], it.box[1], it.y, it.yb];
    const xs = [...it.pts.map(p => p[0]), it.lbl.x, it.lbl.x + it.w];
    return [Math.min(...xs), Math.max(...xs), Math.min(it.lbl.y, it.y - TA.hit), Math.max(it.yb, it.lbl.y + it.h) + TA.hit]; };
  const bands = R.filter(Boolean).map(reach);
  const gapsByJ = heads.map(() => []);
  if (heads.length && bands.length) {
    let mono = true;
    for (let j = 1; j < X.length; j++) if (!(X[j] >= X[j - 1])) { mono = false; break; }
    const ord = mono ? null : heads.map((_, j) => j).sort((a, b) => X[a] - X[b]);
    const xAt = k => X[ord ? ord[k] : k];
    for (let bi = 0; bi < bands.length; bi++) {
      const [a, b, t, u] = bands[bi];
      if (Number.isNaN(a) || Number.isNaN(b)) continue;
      let lo = 0, hi = heads.length - 1, k0 = heads.length;
      while (lo <= hi) { const mid = (lo + hi) >> 1; if (xAt(mid) + TA.hit > a) { k0 = mid; hi = mid - 1; } else lo = mid + 1; }
      lo = k0; hi = heads.length - 1; let k1 = k0 - 1;
      while (lo <= hi) { const mid = (lo + hi) >> 1; if (xAt(mid) - TA.hit < b) { k1 = mid; lo = mid + 1; } else hi = mid - 1; }
      for (let k = k0; k <= k1; k++) gapsByJ[ord ? ord[k] : k].push([t, u]);
    }
  }
  const stems = heads.map((h, j) => {
    const y1 = outHeads[j].y + hh[j], y2 = Math.max(y1, ends[j] != null && R[ends[j]] ? yOf(ends[j]) : end), gaps = [], segs = [];
    for (const [t0, u0] of gapsByJ[j]) { const t = Math.max(t0, y1), u = Math.min(u0, y2); if (u > t) segs.push([t, u]); }
    segs.sort((p, q) => p[0] - q[0]);
    for (const [t, u] of segs) { const g = gaps[gaps.length - 1]; if (g && t <= g[1]) g[1] = Math.max(g[1], u); else gaps.push([t, u]); }
    const kills = (Array.isArray(h.kills) ? h.kills : []).filter(i => rowOk(i) && R[i] && i !== ends[j]).map(i => r2(yOf(i)));
    return { head: h.id, x: r2(X[j]), y1: r2(y1), y2: r2(y2), cross: ends[j] != null && !!R[ends[j]], ...(kills.length ? { kills } : {}), gaps: gaps.map(([t, u]) => ({ y1: r2(t), y2: r2(u) })) }; });

  let x0 = 0, x1 = TA.edge;
  const xSpan = (a, b) => { if (a - TA.edge < x0) x0 = a - TA.edge; if (b + TA.edge > x1) x1 = b + TA.edge; };
  for (const h of outHeads) xSpan(h.x, h.x + h.w);
  for (const f of outFrames) xSpan(f.x, f.x + f.w);
  for (const s of outSpans) xSpan(s.x, s.x + s.w);
  for (const l of lines) { for (const p of l.pts) xSpan(p[0], p[0]); xSpan(l.lbl.x, l.lbl.x + l.lbl.w); }
  return {
    heads: outHeads, stems, lines, spans: outSpans, frames: outFrames, slots,
    bars: outBars.map(b => ({ head: b.head, depth: b.depth, x: r2(b.x), y: r2(b.y0), w: TA.bar, h: r2(b.y1 - b.y0) })),
    bounds: { x: r2(x0), y: 0, w: r2(x1 - x0), h: r2(end + TA.edge) }, problems,
  };
}

export { TA, layoutTimeAxis };
