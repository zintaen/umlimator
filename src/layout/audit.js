import { linesW } from '../core/text.js';
import { hit } from './layered.js';

// an issue's message, and what it is about (the cards, lines and boxes it names) when the caller keeps a list of that: check()
// turns those into Refs; the page's check reads only the messages
// a card or box by its label, else its id; a typed node with no text (a choice, a fork, a final node) by its id too
const nm = x => x.type ? x.label || x.id : x.label ?? x.id, name = e => `${nm(e.s)}→${nm(e.t)}`;
const teller = (issues, refs) => (message, ...about) => { issues.push(message); if (refs) refs.push(about); };
// a label's box L across one of box f's borders
const onBorder = (L, f) => { const xin = L.x + L.w > f.x && L.x < f.x + f.w, yin = L.y + L.h > f.y && L.y < f.y + f.h;
  return (xin && [f.y, f.y + f.h].some(u => L.y < u && L.y + L.h > u)) || (yin && [f.x, f.x + f.w].some(u => L.x < u && L.x + L.w > u)); };
// a detour: a route 2.5 times longer than the straight distance between its ends, or than 100 px; [its length, that distance]
const detour = pts => { const len = pts.slice(1).reduce((a, p, k) => a + Math.abs(p[0] - pts[k][0]) + Math.abs(p[1] - pts[k][1]), 0);
  const d = Math.hypot(pts[pts.length - 1][0] - pts[0][0], pts[pts.length - 1][1] - pts[0][1]); return len > 2.5 * Math.max(d, 100) ? [len, d] : null; };
// behind a card a line meets on its side `side` (R, L, T or B): past the opposite side
const behind = (n, side, [x, y]) => side === 'R' ? x < n.x - .5 : side === 'L' ? x > n.x + n.w + .5 : side === 'B' ? y < n.y - .5 : y > n.y + n.h + .5;
// [the end, its side] that a line runs round: its route goes behind one of its own ends while its other end is not there. A
// long line passed the detour rule however it went round (clinic's reminder: over the patient, down its far side, under it)
const roundEnd = e => [[e.s, e.fs, e.pts[e.pts.length - 1]], [e.t, e.ts, e.pts[0]]].find(([n, side, far]) => n && side && !behind(n, side, far) && e.pts.some(p => behind(n, side, p)));
// a slanted segment (a timing view's message): exact tests in place of the axis-aligned ones below, which read it as level (audit 6)
const slant = (a, b) => a[0] !== b[0] && a[1] !== b[1], turn = (p, q, r) => { const t = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); return Math.abs(t) < 1e-6 ? 0 : Math.sign(t); };
const slantCross = ([a, b], [c, d]) => { const o = [turn(a, b, c), turn(a, b, d), turn(c, d, a), turn(c, d, b)];
  if (o.every(t => !t)) { const k = Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]) ? 0 : 1; // on one line: a shared run where they overlap
    return Math.min(Math.max(a[k], b[k]), Math.max(c[k], d[k])) - Math.max(Math.min(a[k], b[k]), Math.min(c[k], d[k])) > 1 ? 'share' : null; }
  return o[0] * o[1] < 0 && o[2] * o[3] < 0 ? 'cross' : null; };
// segment a-b through the inside of box r (Liang-Barsky); an axis-aligned one by its bounding box, as before
const segIn = (a, b, r) => { if (!(Math.max(a[0], b[0]) > r.x && Math.min(a[0], b[0]) < r.x + r.w && Math.max(a[1], b[1]) > r.y && Math.min(a[1], b[1]) < r.y + r.h)) return false;
  if (!slant(a, b)) return true; let t0 = 0, t1 = 1; const dx = b[0] - a[0], dy = b[1] - a[1];
  for (const [p, q] of [[-dx, a[0] - r.x], [dx, r.x + r.w - a[0]], [-dy, a[1] - r.y], [dy, r.y + r.h - a[1]]]) { const t = q / p; if (p < 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t); }
  return t0 < t1; };
function routeAudit(geo, where, only, refs) { // only: a set of edges; counts just the issues that involve one of them
  const issues = [], say = teller(issues, refs);
  // routes: no crossings, no shared runs, no label lying across another route
  const segs = geo.edges.map(e => e.pts.slice(0, -1).map((a, i) => [a, e.pts[i + 1]]));
  const crossing = ([a, b], [c, d]) => {
    if (slant(a, b) || slant(c, d)) return slantCross([a, b], [c, d]);
    const av = a[0] === b[0], cv = c[0] === d[0];
    if (av === cv) { // parallel: overlapping collinear run = shared trunk
      if (av && Math.abs(a[0] - c[0]) < 1) return Math.min(Math.max(a[1], b[1]), Math.max(c[1], d[1])) - Math.max(Math.min(a[1], b[1]), Math.min(c[1], d[1])) > 1 ? 'share' : null;
      if (!av && Math.abs(a[1] - c[1]) < 1) return Math.min(Math.max(a[0], b[0]), Math.max(c[0], d[0])) - Math.max(Math.min(a[0], b[0]), Math.min(c[0], d[0])) > 1 ? 'share' : null;
      return null;
    }
    const [v, hz] = av ? [[a, b], [c, d]] : [[c, d], [a, b]];
    const x = v[0][0], y = hz[0][1];
    const inV = y > Math.min(v[0][1], v[1][1]) + .5 && y < Math.max(v[0][1], v[1][1]) - .5, inH = x > Math.min(hz[0][0], hz[1][0]) + .5 && x < Math.max(hz[0][0], hz[1][0]) - .5;
    return inV && inH ? 'cross' : null;
  };
  const pair = (i, j) => {
    if (geo.edges[i].fixed && geo.edges[j].fixed) return; // one comb: its branches share the trunk by design
    let found = null;
    for (const s1 of segs[i]) { for (const s2 of segs[j]) { found = crossing(s1, s2); if (found) break; } if (found) break; }
    if (found === 'cross') say(`${where}: edges ${name(geo.edges[i])} and ${name(geo.edges[j])} cross`, geo.edges[i], geo.edges[j]);
    if (found === 'share') say(`${where}: edges ${name(geo.edges[i])} and ${name(geo.edges[j])} share a line`, geo.edges[i], geo.edges[j]);
  };
  // with `only` (its lines' indexes O, in order), just the pairs with an end in it, each once and in the order the full walk
  // meets them: O(|only| x lines) a call, not every pair (audit 70: the repair passes ask once a line, so a 1,000-step chain was cubic)
  const E = segs.length, O = only && geo.edges.flatMap((e, i) => only.has(e) ? [i] : []), inO = O && new Set(O);
  const edgeIdxs = O || geo.edges.map((_, i) => i);
  if (!O) { for (let i = 0; i < E; i++) for (let j = i + 1; j < E; j++) pair(i, j); }
  else { const ks = new Set(); for (const i of O) for (let j = 0; j < E; j++) if (j !== i) ks.add(i < j ? i * E + j : j * E + i);
    [...ks].sort((a, b) => a - b).forEach(k => pair(Math.floor(k / E), k % E)); }
  geo.edges.forEach((e, i) => { if (!e.lbl) return; const L = { x: e.lbl.x + 1, y: e.lbl.y + 1, w: e.lbl.w - 2, h: e.lbl.h - 2 };
    const on = j => { if (j !== i && segs[j].some(([a, b]) => segIn(a, b, L))) say(`${where}: label "${e.lbl.text || e.lbl.step}" lies on edge ${name(geo.edges[j])}`, e, geo.edges[j]); };
    if (!O || inO.has(i)) for (let j = 0; j < E; j++) on(j); else O.forEach(on); });
  const segHit = (r, i) => segs[i].some(([a, b]) => segIn(a, b, r));
  if (geo.map) {
    const ex = 12, drawn = new Set(geo.edges.map(e => e.from + '>' + e.to)); // A→B and B→A both drawn: a pair the view keeps apart
    for (const i of edgeIdxs) {
      const e = geo.edges[i];
      // clearance: a route keeps 12+ px from every node it does not connect
      geo.nodes.forEach(n => { if (n.id === e.from || n.id === e.to) return;
        if (segHit({ x: n.x - ex + .5, y: n.y - ex + .5, w: n.w + 2 * ex - 1, h: n.h + 2 * ex - 1 }, i)) say(`${where}: edge ${name(e)} passes within ${ex}px of node "${nm(n)}"`, e, n); });
      const dt = detour(e.pts); if (dt) say(`${where}: edge ${name(e)} takes a detour (${Math.round(dt[0])}px for ${Math.round(dt[1])}px)`, e);
      const r = roundEnd(e); if (r) say(`${where}: edge ${name(e)} runs round its own end "${nm(r[0])}"`, e, r[0].box ? (geo.families || []).find(f => f.id === r[0].id) : r[0]);
      // reading order: every wire runs left to right, except one that closes a loop or answers its pair (keepPairs), or a
      // dependency line of an arranged view (layout-flow.md section 5.2), which may run either way. A snake's line (section
      // 14.2) reads its run's way: dir "left" right to left, "down" (a turn line) top to bottom
      if (!e.back && !e.both && !e.dep && !drawn.has(e.to + '>' + e.from)) {
        if (e.dir === 'left' ? e.t.x + e.t.w / 2 >= e.s.x + e.s.w / 2 : e.dir === 'down' ? e.t.y + e.t.h / 2 <= e.s.y + e.s.h / 2 : e.t.x + e.t.w / 2 <= e.s.x + e.s.w / 2)
          say(`${where}: edge ${name(e)} runs ${e.dir === 'left' ? 'left-to-right' : e.dir === 'down' ? 'bottom-to-top' : 'right-to-left'}`, e); }
    }
    if (!O && geo.hub) { // hub views: one visible line into each callee
      const into = Object.create(null); geo.edges.forEach(e => { (into[e.to] ||= []).push(e); });
      Object.entries(into).forEach(([id, es]) => { es = es.filter(e => !e.back); if (es.some(e => e.from === geo.hub) && es.length > 1) say(`${where}: hub callee "${(geo.byId[id] || {}).label || id}" has ${es.length} incoming lines`, geo.byId[id]); });
    }
  }
  // author name tags hang under their card: no route may run through one
  (geo.nodes || []).forEach(n => { if (!n.tag) return; const r = { x: n.tag.x + 1, y: n.tag.y + 1, w: n.tag.w - 2, h: n.tag.h - 2 };
    for (const j of edgeIdxs) { const o = geo.edges[j]; if (segHit(r, j)) say(`${where}: name tag "${n.tag.text}" lies on edge ${name(o)}`, n, o); } });
  // lanes: every part sits inside its own lane, lanes never overlap, no route crosses a lane header
  const lanes = geo.lanes || [];
  if (!O) lanes.forEach((l, i) => {
    lanes.slice(i + 1).forEach(m => { if (hit(l, m, -1)) say(`${where}: lanes "${l.title}" and "${m.title}" overlap`); });
    (geo.nodes || []).forEach(n => {
      if (n.lane === i && (n.x < l.x || n.x + n.w > l.x + l.w || n.y < l.y || n.y + n.h + (n.tag ? 14 : 0) > l.y + l.h)) say(`${where}: lane "${l.title}": node "${nm(n)}" sticks out`, n);
      if (n.lane != null && n.lane !== i && hit(n, l, -1)) say(`${where}: lane "${l.title}": node "${nm(n)}" of another lane sits in it`, n);
      if (n.lane == null && hit(n, l, -1)) say(`${where}: lane "${l.title}": node "${nm(n)}" belongs to no lane but sits in it`, n);
    });
  });
  (geo.blocks || []).forEach(b => { const r = { x: b.x + 1, y: b.y + 1, w: b.w - 2, h: b.h - 2 };
    for (const j of edgeIdxs) { const o = geo.edges[j]; if (segHit(r, j)) say(`${where}: lane "${b.title || ''}": header crossed by edge ${name(o)}`, o); } });
  const families = geo.families || [], inside = (a,b) => b.x > a.x && b.y > a.y && b.x+b.w < a.x+a.w && b.y+b.h < a.y+a.h;
  if (!O) boxOver(geo, (f, n) => say(`${where}: family "${nm(f)}" lies over "${nm(n)}", which it does not hold`, f, n));
  if (families.length) {
    let famById, overlaps;
    if (!O) {
      famById = new Map(families.map(f => [f.id, f]));
      const byParent = new Map(), famPos = new Map(families.map((f, idx) => [f, idx]));
      families.forEach(f => { let a = byParent.get(f.parent); if (!a) byParent.set(f.parent, a = []); a.push(f); });
      overlaps = new Map();
      byParent.forEach(grp => { if (grp.length < 2) return; const sorted = [...grp].sort((a, b) => a.x - b.x);
        for (let a = 0; a < sorted.length; a++) { const fa = sorted[a]; for (let b = a + 1; b < sorted.length && sorted[b].x < fa.x + fa.w - 1; b++) { const gb = sorted[b];
          if (fa === gb || !hit(fa, gb, -1) || fa.id === gb.id) continue;
          const [p, q] = fa.id < gb.id ? [fa, gb] : [gb, fa];
          let list = overlaps.get(p); if (!list) overlaps.set(p, list = []); list.push(q); } } });
      overlaps.forEach(list => list.sort((a, b) => famPos.get(a) - famPos.get(b)));
    }
    const edgeBoxes = edgeIdxs.length ? edgeIdxs.map(i => { const e = geo.edges[i], pts = e.pts;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let k = 0; k < pts.length; k++) { const px = pts[k][0], py = pts[k][1]; if (px < x0) x0 = px; if (px > x1) x1 = px; if (py < y0) y0 = py; if (py > y1) y1 = py; }
      const L = e.lbl; if (L) { if (L.x < x0) x0 = L.x; if (L.x + L.w > x1) x1 = L.x + L.w; if (L.y < y0) y0 = L.y; if (L.y + L.h > y1) y1 = L.y + L.h; }
      return [i, e, x0, y0, x1, y1]; }) : null;
    families.forEach(f => {
      if (!O) {
        const parent = famById.get(f.parent);
        if (f.parent && (!parent || !inside(parent, f))) say(`${where}: family "${nm(f)}" sticks out of its parent`, f);
        (f.nodeIds || []).forEach(id => { const n = geo.byId[id]; if (n && !inside(f, n)) say(`${where}: family "${nm(f)}" does not contain "${nm(n)}"`, f, n); });
        (overlaps.get(f) || []).forEach(g => say(`${where}: families "${nm(f)}" and "${nm(g)}" overlap`, f, g));
      }
      if (!edgeBoxes) return;
      const headH = 22 + (!geo.map && f.head || 0), fx0 = f.x - 8, fy0 = f.y - 8, fx1 = f.x + f.w + 8, fy1 = Math.max(f.y + f.h + 8, f.y + 3 + headH + 2);
      const near = []; let hw = null;
      for (let k = 0; k < edgeBoxes.length; k++) { const b = edgeBoxes[k]; if (b[4] >= fx0 && b[2] <= fx1 && b[5] >= fy0 && b[3] <= fy1) near.push(b); }
      if (!near.length) return;
      for (let k = 0; k < near.length; k++) { const [i, e] = near[k];
        hw ??= Math.min(f.w - 16, linesW(f.label || f.id, 11) + 16);
        if (segHit({ x: f.x + 8, y: f.y + 3, w: hw, h: headH }, i)) say(`${where}: family "${nm(f)}": header crossed by edge ${name(e)}`, f, e); }
      for (let k = 0; k < near.length; k++) { const [i, e] = near[k];
        if (segs[i].some(([a, b]) => { const v = a[0] === b[0], c = v ? a[0] : a[1], p = v ? [a[1], b[1]] : [a[0], b[0]];
          const lo = Math.max(Math.min(...p), v ? f.y : f.x), hi = Math.min(Math.max(...p), v ? f.y + f.h : f.x + f.w);
          return hi - lo > 40 && (v ? [f.x, f.x + f.w] : [f.y, f.y + f.h]).some(u => Math.abs(c - u) < 8); })) say(`${where}: edge ${name(e)} runs along the border of family "${nm(f)}"`, e, f); }
      for (let k = 0; k < near.length; k++) { const e = near[k][1], L = e.lbl; if (L && onBorder(L, f)) say(`${where}: label "${L.text || L.step}" sits on the border of family "${nm(f)}"`, e, f); }
    });
  }
  return issues;
}

// a box over a card it does not hold, itself or through a box in it (audit 41: a pinned box grown round a card with no pin
// covered its neighbour, which then read as the box's own); a port by its owner, a frame that holds what it meets, a box's own card
function boxOver(geo, say) {
  const families = geo.families || [], fam = Object.create(null), upTo = (f, id) => { for (let k = 0, x = id; x != null && k <= families.length; x = (fam[x] || {}).parent, k++) if (x === f.id) return true; return false; };
  if (!families.length || !geo.nodes) return; families.forEach(f => { fam[f.id] = f; });
  const homes = Object.create(null); families.forEach(f => (f.nodeIds || []).forEach(id => { (homes[id] ||= []).push(f.id); }));
  families.forEach(f => geo.nodes.forEach(n => { if (n.id === f.id || n.holder || n.owner != null || !hit(f, n, -1) || (homes[n.id] || []).some(h => upTo(f, h))) return; say(f, n); }));
}
// what a typed view's pins may not do (audit 58): a box over a card it does not hold, two boxes in one box over each other, two
// cards over each other; the boxes and cards met (buildGeo, src/map/context.js, moves a pin that does any of them)
function boxClash(geo) {
  const met = new Set(), F = geo.families || [], refs = [], two = (a, b) => { met.add(a.id); met.add(b.id); };
  boxOver(geo, two);
  F.forEach((f, i) => F.slice(i + 1).forEach(g => { if (g.parent === f.parent && hit(f, g, -1)) two(f, g); }));
  overlapIssues(geo, '', refs); refs.forEach(([a, b]) => two(a, b));
  return met;
}
/* The layout check's geometry, which needs no fonts: check() runs it on layout()'s geometry, and the page adds what it
   measures in the DOM (text against its card, a lane's or box's title, edge labels against each other). */
const box = n => ({ x: n.x, y: n.y, w: n.w, h: n.h });
function overlapIssues(geo, where, refs) {
  const issues = [], nodes = geo.nodes, say = teller(issues, refs);
  const inside = (a, b) => a.x >= b.x - 1 && a.y >= b.y - 1 && a.x + a.w <= b.x + b.w + 1 && a.y + a.h <= b.y + b.h + 1;
  const holds = (a, b) => (a.holder && inside(b, a)) || (b.holder && inside(a, b)) || !geo.map && ((a.owner || 0) === b.id || (b.owner || 0) === a.id); // a holder (a sequence's frame) may hold what it meets, not cross it; a port its owner
  for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) if (hit(box(nodes[i]), box(nodes[j]), -1) && !holds(nodes[i], nodes[j])) say(`${where}: nodes "${nm(nodes[i])}" and "${nm(nodes[j])}" overlap`, nodes[i], nodes[j]);
  return issues;
}
// a typed view's line through a card it does not join, its owner, its ports or a box round one of its ends (a map's 12 px
// clearance in routeAudit covers maps; a communication diagram's message rows sit on their own link (another link's are said, audit 14) and a timing view's marks on its lanes by design; kept out of routeAudit, which the layouts also score with, so no picture changes)
function throughIssues(geo, where, refs) {
  const issues = [], say = teller(issues, refs); if (geo.map) return issues;
  const inside = (a, b) => a.x >= b.x - 1 && a.y >= b.y - 1 && a.x + a.w <= b.x + b.w + 1 && a.y + a.h <= b.y + b.h + 1;
  geo.edges.forEach(e => { const ends = [e.s, e.t].filter(Boolean), P = e.pts || [];
    geo.nodes.forEach(n => { if (n.holder || n.shape === 'message-row' && (e.stack || []).includes(n.id) || /^tm-/.test(n.shape) || ends.some(m => m === n || n.owner === m.id || m.owner === n.id || inside(m, n) || inside(n, m))) return;
      if (P.some((a, k) => k && Math.max(a[0], P[k - 1][0]) > n.x + 1 && Math.min(a[0], P[k - 1][0]) < n.x + n.w - 1 && Math.max(a[1], P[k - 1][1]) > n.y + 1 && Math.min(a[1], P[k - 1][1]) < n.y + n.h - 1))
        say(`${where}: edge ${name(e)} passes through card "${nm(n)}"`, e, n); });
    // a line out of a box (an open package, a node) to something outside it that runs back inside that box past its first and
    // before its last run (audit 27: the router shuts the box to it; what it cannot avoid is said, as a map's roundEnd is)
    if (!e.inner) [[e.s, e.t], [e.t, e.s]].forEach(([b, o]) => { if (!b || !b.box || !o || inside(o, b)) return;
      if (P.some((a, k) => k > 1 && k < P.length - 1 && Math.max(a[0], P[k - 1][0]) > b.x + 1 && Math.min(a[0], P[k - 1][0]) < b.x + b.w - 1 && Math.max(a[1], P[k - 1][1]) > b.y + 1 && Math.min(a[1], P[k - 1][1]) < b.y + b.h - 1))
        say(`${where}: edge ${name(e)} runs back inside its own box "${nm(b)}"`, e, (geo.families || []).find(f => f.id === b.id) || b); }); });
  return issues;
}
// a typed view's line through a box that holds neither of its ends, nor a port or box of either (audit 71: a cloud view's line
// between two cards outside a VPC ran across it), in a view whose type runs layered.js's box pass (geo[SHUT_BOXES]: the class,
// component, deployment, cloud, requirement and C4 views), which routes such a line round the box; what it cannot
// avoid is said here. check() given throughBoxes only, kept out of throughIssues, the page's check and the scores, so no picture
// and no default check() changes; a map's boxes are groups a wire may cross. The layout marks such a view under SHUT_BOXES, a symbol key: a type's copy of the geometry ({ ...g })
// keeps it, and the geometry's fields, JSON and hashes are as they were
const SHUT_BOXES = Symbol('shutBoxes');
function boxThroughIssues(geo, where, refs) {
  const issues = [], say = teller(issues, refs), F = geo.families || []; if (geo.map || !geo[SHUT_BOXES] || !F.length) return issues;
  const inside = (a, b) => a.x >= b.x - 1 && a.y >= b.y - 1 && a.x + a.w <= b.x + b.w + 1 && a.y + a.h <= b.y + b.h + 1;
  const byF = new Map(F.map(f => [f.id, f])), at = id => (geo.byId && geo.byId[id]) || byF.get(id);
  const holds = (f, n, k = 0) => !!n && (n.id === f.id || inside(n, f) || (n.owner != null && k < 9 && holds(f, at(n.owner), k + 1)));
  geo.edges.forEach(e => { const P = e.pts || [], a = e.s || at(e.from), b = e.t || at(e.to); if (P.length < 2 || !a || !b) return;
    F.forEach(f => { if (holds(f, a) || holds(f, b)) return;
      if (P.some((p, k) => k && Math.max(p[0], P[k - 1][0]) > f.x + 1 && Math.min(p[0], P[k - 1][0]) < f.x + f.w - 1 && Math.max(p[1], P[k - 1][1]) > f.y + 1 && Math.min(p[1], P[k - 1][1]) < f.y + f.h - 1))
        say(`${where}: edge ${name(e)} runs through box "${nm(f)}", which holds neither of its ends`, e, f); }); });
  return issues;
}
// the view types whose layout runs that box pass (dg.shutBoxes: class, component, deployment, cloud, requirement and C4): the
// layout score's through term (src/layout/score.js, decision D17) and the stability guard count boxThroughIssues on these, read
// by type and not by SHUT_BOXES, so a geometry laid out by a lib with no such mark (the bench's base) is counted the same
const BOX_PASS_TYPES = new Set(['uml.class', 'uml.component', 'uml.deployment', 'aws', 'gcp', 'azure', 'sysml.requirement']);
const boxPassType = d => BOX_PASS_TYPES.has(d) || typeof d === 'string' && d.startsWith('c4.');
// the lines through a box that hold neither end on a view of such a type (the score's through), else null
const throughBoxes = (geo, d) => boxPassType(d) && !geo.map ? boxThroughIssues({ ...geo, [SHUT_BOXES]: true }, '').length : null;
function leaveIssues(geo, where, refs) {
  const issues = [], say = teller(issues, refs);
  // a labelled line, on a map or a typed view, whose label found no spot at all: not drawn, so said (audit 6). A numbered
  // view's comb line with no label has its step on its card; a timing view's message's `label` is its text and times, which
  // it edits (its drawn label, in lbl, is always placed)
  if (!geo.tr) geo.edges.forEach(e => { if (!e.lbl && (e.label || e.step != null && !e.fixed)) say(`${where}: ${e.label ? `label "${e.label}"` : `step ${e.step}`} has no room on edge ${name(e)}: not drawn`, e); });
  // a numbered line's label with no room on it: only its step shows, its words in the line's title and the details only; on a
  // map or a typed view (a C4 dynamic view's step, its lbl.step null there: audit 23)
  // a line the view shows that its type leaves out of the picture (geo.notDrawn: BPMN's, audit 27)
  (geo.notDrawn || []).forEach(x => say(`${where}: ${x.what}: not drawn`, x));
  if (!geo.tr) geo.edges.forEach(e => { if (e.label && e.lbl && e.lbl.short) say(`${where}: label "${e.label}" has no room on edge ${name(e)}: only its step ${e.lbl.step ?? e.step} shows`, e); });
  if (geo.map) geo.edges.forEach(e => { const L = e.lbl; if (!L || (!e.label && L.step == null) || !e.pts) return; // a label, or a step's mark, must leave some of its own line visible
    const c = [L.x + L.w / 2, L.y + L.h / 2], P = e.pts; let s = 0, at = null, half = 0, tot = 0;
    for (let i = 0; i + 1 < P.length; i++) { const a = P[i], b = P[i + 1], len = Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]);
      if (at == null) { const onH = a[1] === b[1] && Math.abs(c[1] - a[1]) < 2 && c[0] >= Math.min(a[0], b[0]) - 1 && c[0] <= Math.max(a[0], b[0]) + 1;
        const onV = a[0] === b[0] && Math.abs(c[0] - a[0]) < 2 && c[1] >= Math.min(a[1], b[1]) - 1 && c[1] <= Math.max(a[1], b[1]) + 1;
        if (onH || onV) { at = tot + Math.abs(c[0] - a[0]) + Math.abs(c[1] - a[1]); half = onH ? L.w / 2 : L.h / 2; } }
      tot += len; }
    if (at == null) return; const room = Math.min(at - half, tot - at - half);
    if (room < 16) say(`${where}: label "${e.label || L.step}" leaves its line ${Math.max(0, Math.round(room))} px (${name(e)})`, e); });
  return issues;
}

/* label-overlap audit used by `visual.py check` (world coordinates, real font metrics) */
// text measured with the drawing at scale 1, its own size (data-w, data-h): a view wider than its host (the page's 2000 px
// off-screen one, a page's column) was scaled down, and the browser's text boxes at that scale came back taller (audit 78: a
// 7,000 px chain's label and sublabel, 12 px apart, measured 13.06 px high and read as overlapping)
function measureAt1(svg, f) {
  const w = +(svg.dataset && svg.dataset.w), h = +(svg.dataset && svg.dataset.h), keep = svg.getAttribute('style');
  if (w > 0 && h > 0) svg.setAttribute('style', `${keep ? keep + ';' : ''}width:${w}px;height:${h}px;max-width:none;max-height:none;min-width:0;min-height:0`);
  try { return f(); } finally { if (w > 0 && h > 0) { if (keep == null) svg.removeAttribute('style'); else svg.setAttribute('style', keep); } }
}
function auditSvg(svg, geo, where) {
  const issues = overlapIssues(geo, where), R = box;
  const T = measureAt1(svg, () => [...svg.querySelectorAll('text[data-t]')].map(t => { let b; try { b = t.getBBox(); } catch (_) { return null; } const pill = t.closest('.e-lab');
    return { t: t.dataset.t, o: t.dataset.o, txt: t.textContent, pill, b: { x: b.x, y: b.y, w: b.width, h: b.height } }; }).filter(x => x && x.b.w));
  const nodes = geo.nodes.filter(n => !n.holder), faces = Object.fromEntries([...svg.querySelectorAll('.node[data-face]')].map(g => [g.dataset.id, g.dataset.face.split(' ').map(Number)])); // a shape's face (0.15.0)
  T.forEach(a => {
    if (a.t === 'lt' || a.t === 'ft') {
      nodes.forEach(n => { if (hit(a.b, R(n), -1)) issues.push(`${where}: lane "${a.txt}": header covers node "${nm(n)}"`); });
      if (a.t === 'ft') { const f = (geo.families || []).find(f => f.id === a.o); if (f && (a.b.x < f.x || a.b.x+a.b.w > f.x+f.w)) issues.push(`${where}: family title "${a.txt}" overflows its box`); }
    } else if (a.t === 'el') {
      nodes.forEach(n => { if (hit(a.b, R(n), -1)) issues.push(`${where}: edge label "${a.txt}" covers node "${nm(n)}"`); });
    } else {
      const own = geo.byId[a.o];
      if (own && (a.b.x < own.x + 1 || a.b.x + a.b.w > own.x + own.w - 1)) issues.push(`${where}: text "${a.txt}" overflows node "${nm(own)}"`);
      const face = own && faces[own.id], fy = face ? (face[0] + face[1]) / 2 : own && own.y + own.h / 2; // a shape's mark and text keep to its face
      if (own && geo.map && (a.t === 'nl' || a.t === 'ns') && hit(a.b, { x: own.x + 11, y: fy - 17, w: 34, h: 34 }, 2)) issues.push(`${where}: text "${a.txt}" touches the mark on node "${nm(own)}"`);
      if (face && (a.b.y < face[0] - 1 || a.b.y + a.b.h > face[1] + 1)) issues.push(`${where}: text "${a.txt}" overflows the shape of node "${nm(own)}"`);
      nodes.forEach(n => { if (n !== own && hit(a.b, R(n), -1)) issues.push(`${where}: text "${a.txt}" overlaps node "${nm(n)}"`); });
    }
  });
  svg.querySelectorAll('rect.verb-chip').forEach(r => { const own = geo.byId[r.closest('[data-id]').dataset.id], x = +r.getAttribute('x'); // a chip's pill, not only its text (#84)
    if (own && (x < own.x + 1 || x + +r.getAttribute('width') > own.x + own.w - 1)) issues.push(`${where}: chip "${r.nextElementSibling.textContent}" overflows node "${nm(own)}"`); });
  issues.push(...routeAudit(geo, where), ...throughIssues(geo, where), ...leaveIssues(geo, where));
  const els = T.filter(a => a.t === 'el'); // a line's label, sublabel and step mark sit in one pill, spaced by the drawing: not against each other
  for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) if ((!els[i].pill || els[i].pill !== els[j].pill) && hit(els[i].b, els[j].b, -1)) issues.push(`${where}: edge labels "${els[i].txt}" and "${els[j].txt}" overlap`);
  return issues;
}

export { SHUT_BOXES, boxPassType, throughBoxes, onBorder, detour, behind, boxClash, boxThroughIssues, routeAudit, overlapIssues, throughIssues, leaveIssues };
