import { r2 } from '../draw/shapes.js';

/* ---------- lanes (work package 4.3, notes/stage-4.md §5.2) ----------
   Bands across a layered flow, for the activity type's partitions (and later BPMN's lanes). No DOM, no model: a type
   gives the ranked positions and which lane each node is in, and gets rows back; after layoutTyped it gets the bands.
   Only lib/umlimator-all.js holds this file.

   laneRows(pos, laneOf, lanes) -> pos'   pos: { id: [col, row] } as ranked (pins included); laneOf: id -> its innermost
                                          lane's id, or null; lanes: [{ id, parent, order }] outermost first, siblings
                                          by `order`, those with none after them in list order. pos' is new: each lane a run of rows
   laneBands(g, lanes, laneOf, turned, rgap, runs) -> { bands: [{ id, parent, depth, x, y, w, h, head: { x, y, w, h } }], shift, bounds }
                                          g: layoutTyped's geometry, read, never written (§2.4); turned: laid out down;
                                          rgap: the row gap it was laid out with (else the narrowest gap between two rows);
                                          runs (optional, milestone 4b §5.2): { key: [first, last] }, each lane's rows as
                                          the type placed them, in place of counting g's nodes; a lane with no run takes its
                                          nested lanes' rows, and with none has no band; a key that is no lane (the empty
                                          row between two pools) only counts its rows.
                                          bands are where they lie once the type has moved its copy of g by shift ({ x, y });
                                          bounds: g's bounds so moved and grown to hold the bands
   Rows: lanes in depth-first order, a lane's own nodes in the rows before its nested lanes'; in each column a lane's nodes
   keep their ranked order and take its rows from the first; a lane takes as many rows as it has nodes in its busiest
   column, an empty lane one. A pin's row is so an order inside its lane, and nodes in no lane come after every lane.
   Bands: along the flow, the whole diagram and a 22 px header strip per level of nesting at its start (a lane's head, px,
   widens its level's: a name on more lines, audit 22); across it, from the
   divider before a lane's first row to the one after its last, each 12 px past the router's line rgap / 2 before the later
   row (gapLinesY), toward it; the outer edges 12 px inside the router's line. An empty lane at an end takes a row that
   leaves its band 120 px across at least. A box's frame (g.families) counts toward the extent of the first and last rows
   of the nodes it holds, so no divider crosses it (milestone 4b §5.2; the activity type has no boxes). */

const LN = { head: 22, off: 12, pad: 16, gap: 44, row: 64, min: 120 }; // a header level; a divider off the router's line; the bands' margin; the row gap when g has none to measure; an empty end row's least size; an empty end lane's least width

// the lanes in depth-first order, each { id, parent, depth }: a lane whose parent is no lane, or that lies on a cycle of
// parents, is at the top
function laneOrder(lanes) {
  const list = (Array.isArray(lanes) ? lanes : []).filter(l => l && l.id != null), ids = new Set(list.map(l => l.id)), kids = new Map(), out = [], seen = new Set();
  const has = l => Number.isFinite(l.order); // by order, those with none after them; a stable sort keeps list order in ties
  [...list].sort((a, b) => has(b) - has(a) || (has(a) && has(b) ? a.order - b.order : 0)).forEach(l => { const p = ids.has(l.parent) && l.parent !== l.id ? l.parent : null; if (!kids.has(p)) kids.set(p, []); kids.get(p).push(l); });
  const walk = (top) => { const stack = [[top, 0]]; // an explicit stack: nesting from an import can be deep
    while (stack.length) { const [l, depth] = stack.pop(); if (seen.has(l.id)) continue; seen.add(l.id); out.push({ id: l.id, parent: depth ? l.parent : null, depth });
      (kids.get(l.id) || []).slice().reverse().forEach(k => stack.push([k, depth + 1])); } };
  (kids.get(null) || []).forEach(walk);
  list.forEach(walk); // on a cycle: never reached from the top
  return out;
}

// each node's segment (a lane's index in order, or order.length for no lane) and each segment's first row and row count
function laneRuns(items, laneOf, order) { // items: [[id, col]]
  const at = new Map(order.map((l, k) => [l.id, k])), seg = new Map(), most = order.map(() => 0).concat(0), per = new Map();
  items.forEach(([id, col]) => { const s = at.get(laneOf(id)) ?? order.length, k = s + '|' + col, n = (per.get(k) || 0) + 1; seg.set(id, s); per.set(k, n); most[s] = Math.max(most[s], n); });
  const full = new Set(); // the lanes that hold a node or a nested lane; the others are empty
  order.forEach((l, s) => { if (most[s]) full.add(l.id); if (l.parent != null) full.add(l.parent); });
  const count = most.map((n, s) => (s < order.length && !full.has(order[s].id) ? 1 : n)), start = []; let r = 0; // an empty lane keeps one row
  count.forEach((n, s) => { start[s] = r; r += n; });
  return { seg, start, count, rows: r };
}

function laneRows(pos, laneOf, lanes) {
  const order = laneOrder(lanes), ids = Object.keys(pos || {}).filter(id => Array.isArray(pos[id]));
  const { seg, start } = laneRuns(ids.map(id => [id, pos[id][0]]), laneOf, order), out = Object.create(null), cols = new Map(); // by id: no prototype (M3)
  ids.forEach((id, i) => { const c = pos[id][0]; if (!cols.has(c)) cols.set(c, []); cols.get(c).push([id, i]); });
  cols.forEach(list => { const next = new Map();
    list.sort((a, b) => seg.get(a[0]) - seg.get(b[0]) || pos[a[0]][1] - pos[b[0]][1] || a[1] - b[1]).forEach(([id]) => { const s = seg.get(id), k = next.get(s) || 0;
      out[id] = [pos[id][0], start[s] + k]; next.set(s, k + 1); }); });
  return out;
}

function laneBands(g, lanes, laneOf, turned, rgap, runs) {
  const order = laneOrder(lanes), nodes = (g && g.nodes) || [], b = (g && g.bounds) || { x: 0, y: 0, w: 0, h: 0 };
  const [A, S, L, T] = turned ? ['x', 'w', 'y', 'h'] : ['y', 'h', 'x', 'w']; // across the flow, its size; along it, its size
  let first, last, rows;
  if (runs && typeof runs === 'object') { const ok = r => Array.isArray(r) && Number.isInteger(r[0]) && Number.isInteger(r[1]) && r[0] >= 0 && r[0] <= r[1], R = Object.values(runs).filter(ok);
    const run = id => (Object.hasOwn(runs, id) && ok(runs[id]) ? runs[id] : [Infinity, -Infinity]);
    first = order.map(l => run(l.id)[0]); last = order.map(l => run(l.id)[1]);
    rows = 0;
    for (let i = 0; i < R.length; i++) if (R[i][1] + 1 > rows) rows = R[i][1] + 1;
    for (let i = 0; i < nodes.length; i++) if (Number.isInteger(nodes[i].row) && nodes[i].row + 1 > rows) rows = nodes[i].row + 1; }
  else { const c = laneRuns(nodes.map(n => [n.id, n.col]), laneOf, order); rows = c.rows; first = c.start.slice(0, order.length); last = order.map((l, s) => c.start[s] + c.count[s] - 1); }
  // each row's extent across the flow: from its nodes, else between its neighbours; a gap is the narrowest between two rows
  const lo = [], hi = [];
  nodes.forEach(n => { const r = n.row; if (!Number.isInteger(r)) return; lo[r] = Math.min(lo[r] ?? Infinity, n[A]); hi[r] = Math.max(hi[r] ?? -Infinity, n[A] + n[S]); });
  let gap = Infinity; for (let r = 0; r + 1 < rows; r++) if (lo[r] != null && lo[r + 1] != null) gap = Math.min(gap, lo[r + 1] - hi[r]);
  if (gap === Infinity) gap = LN.gap;
  if (Number.isFinite(rgap) && rgap > 0) gap = rgap;
  ((g && g.families) || []).forEach(f => { const rs = nodes.filter(n => Number.isInteger(n.row) && n.x >= f.x && n.y >= f.y && n.x + n.w <= f.x + f.w && n.y + n.h <= f.y + f.h).map(n => n.row);
    if (!rs.length) return; const r0 = Math.min(...rs), r1 = Math.max(...rs); lo[r0] = Math.min(lo[r0], f[A]); hi[r1] = Math.max(hi[r1], f[A] + f[S]); });
  const end = Math.max(LN.row, LN.min + 2 * LN.off - gap); // an empty end row: its band, the row and a gap less two offsets, 120 px at least
  for (let r = 0; r < rows;) { if (lo[r] != null) { r++; continue; }
    let e = r; while (e < rows && lo[e] == null) e++; // rows r to e - 1 hold nothing
    if (r && e < rows) { const unit = (lo[e] - hi[r - 1] - gap) / (e - r); for (let k = r; k < e; k++) { lo[k] = hi[r - 1] + gap + (k - r) * unit; hi[k] = lo[k] + unit - gap; } }
    else if (e < rows) for (let k = e - 1; k >= r; k--) { hi[k] = lo[k + 1] - gap; lo[k] = hi[k] - end; }
    else for (let k = r; k < e; k++) { lo[k] = k ? hi[k - 1] + gap : 0; hi[k] = lo[k] + end; }
    r = e; }
  const before = r => lo[r] - gap / 2 + LN.off, after = r => (r + 1 < rows ? before(r + 1) : hi[r] + gap / 2 - LN.off); // off the router's lines, which lie rgap / 2 from each row
  // each lane's rows: its own and its nested lanes' (order is DFS pre-order, so every parent precedes its children)
  const at = new Map(order.map((l, s) => [l.id, s]));
  for (let s = order.length - 1; s >= 0; s--) {
    const p = order[s].parent;
    if (p == null) continue;
    const q = at.get(p);
    if (q != null) { if (first[s] < first[q]) first[q] = first[s]; if (last[s] > last[q]) last[q] = last[s]; }
  }
  // each level's header strip: 22 px, or the most a lane of that level asks for (a lane's head: a name on two or more lines)
  let levels = 0;
  for (let s = 0; s < order.length; s++) if (order[s].depth + 1 > levels) levels = order[s].depth + 1;
  const asks = new Map();
  if (Array.isArray(lanes)) for (let i = 0; i < lanes.length; i++) { const l = lanes[i]; if (l && Number.isFinite(l.head)) asks.set(l.id, l.head); }
  const th = new Array(levels).fill(LN.head);
  for (let s = 0; s < order.length; s++) { const l = order[s], h = asks.get(l.id); if (h !== undefined && h > th[l.depth]) th[l.depth] = h; }
  const pref = new Array(levels + 1); pref[0] = 0;
  for (let d = 0; d < levels; d++) pref[d + 1] = pref[d] + th[d];
  const shift = { x: 0, y: 0, [L]: pref[levels] };
  const a0 = b[L] + LN.pad, a1 = b[L] + b[T] + shift[L] - LN.pad;
  const bands = [];
  for (let s = 0; s < order.length; s++) {
    const l = order[s];
    if (!(first[s] <= last[s])) continue;
    const c0 = before(first[s]), c1 = after(last[s]), s0 = a0 + pref[l.depth];
    const box = len => ({ [L]: r2(s0), [T]: r2(len), [A]: r2(c0), [S]: r2(c1 - c0) });
    bands.push({ id: l.id, parent: l.parent, depth: l.depth, ...box(a1 - s0), head: box(th[l.depth]) });
  }
  let x0 = b.x + shift.x, y0 = b.y + shift.y, x1 = b.x + b.w + shift.x, y1 = b.y + b.h + shift.y;
  for (let i = 0; i < bands.length; i++) {
    const d = bands[i];
    if (d.x - LN.pad < x0) x0 = d.x - LN.pad;
    if (d.y - LN.pad < y0) y0 = d.y - LN.pad;
    if (d.x + d.w + LN.pad > x1) x1 = d.x + d.w + LN.pad;
    if (d.y + d.h + LN.pad > y1) y1 = d.y + d.h + LN.pad;
  }
  return { bands, shift, bounds: { x: r2(x0), y: r2(y0), w: r2(x1 - x0), h: r2(y1 - y0) } };
}

export { LN, laneOrder, laneRuns, laneRows, laneBands };
