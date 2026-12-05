import { isGone, jsonText } from '../core/model.js';
import { esc, fit, textW, widest } from '../core/text.js';
import { SHAPE, boxOut, portsOn, r2 } from '../draw/shapes.js';
import { brLines, endLabels, tdBoxGrid } from '../typed/draw.js';
import { countOf, diagramOf, drawnKind, idTable, kindWord } from '../core/registry.js';
import { OWNER_RULES, ovGone, umlPassMemo } from './owners.js';

/* ---------- structure notation: what the component, deployment and composite structure types share (work package 5.3,
   notes/stage-5.md §4, §9.1) ----------
   Four shapes, each with size(n), out(n, d), inset(n, side, t), face(n), ports(n, side, k) and draw(n), as src/uml/flow.js's;
   strokes --um-muted, fills the stage's background (T2), every text cut with fit; hit areas 24 px at least (E8):
   - port: a 12 px square centred on its owner's border, longer along it where the router gave it several lines (§4.1);
     its name, n.nameBox, beside it (portsDrawn);
   - component: a rectangle, UML's component icon (16 × 12) at the top right, «component» (n.keyword) and n.stereotypes
     over the name; as a box's frame (frame(f)), its name and icon in the header room;
   - ball: a 16 px circle, its name under it cut at 160 px; a line's end slides onto the circle (src/typed/draw.js);
   - artifact: a rectangle, UML's document icon (12 × 14) at the top right, «artifact» («deployment spec» for
     n.type uml.DeploymentSpecification) over the name.
   Then: each port's side, chosen before the layout from the host's ranking (portSides, §4.2), and the room its owner needs
   (portFit); after the layout, on a copy of the geometry (§2.4), the ports with no line, every port as a node and its name
   (portsDrawn, §4.3, §4.5); the shared rules (port-owner, manifest-ends) and the accessible names. Ships in
   lib/umlimator-all.js only. */

const SN_OBJ = x => x !== null && typeof x === 'object' && !Array.isArray(x), SN_ARR = x => (Array.isArray(x) ? x : []);
const SN = { line: 'var(--um-muted)', ink: 'var(--um-text)', bg: 'var(--um-stage-bg)', port: 12, ball: 16, pad: 10, name: 12, nlh: 16, st: 11, sth: 14, minW: 96, maxW: 320, minH: 48, bmax: 160, bpx: 11 };
const snPlural = countOf; // a held kind's word varies (audit 32)
const snNode = (n, shape, said, inner) => `<g class="node ${shape}" data-id="${esc(n.id)}" data-shape="${shape}" tabindex="-1" role="img" aria-label="${esc(n.aria || said)}">${inner}</g>`;
const snText = (x, y, t, px, wt, fill, cls) => `<text x="${r2(x)}" y="${r2(y)}" text-anchor="middle" class="${cls}" fill="${fill}" style="font:${wt} ${px}px var(--um-sans, sans-serif)">${esc(t)}</text>`;
const snBody = d => `<path d="${d}" class="n-mask"/><path d="${d}" class="n-body" fill="${SN.bg}" stroke="${SN.line}"/>`;
const snHit = (x, y, w, h) => `<rect x="${r2(x)}" y="${r2(y)}" width="${r2(w)}" height="${r2(h)}" class="fl-hit" fill="transparent"/>`;
const snRect = boxOut(0);

/* ---- the accessible names (§10.1, §10.3): each look's, which the types write into n.aria; stereotypes after the name ---- */
const snWhy = st => (st.length ? ` (${st.join(', ')})` : '');
// the keyword a kind outside a view's own is drawn with, as a classifier: «node», «actor», «interface» (audit 15)
const snKindWord = t => { const k = String(t ?? '').split('.').pop(); return t === 'uml.PrimitiveType' ? 'primitive' : k.charAt(0).toLowerCase() + k.slice(1); };
const SN_SAY = {
  // "Component Shop API (service), 2 ports, holding 1 component, 2 artifacts"; holds: a word for each element held
  component(label, { stereotypes = [], ports = 0, holds = [] } = {}) { const k = new Map(); holds.forEach(w => k.set(w, (k.get(w) || 0) + 1));
    return [`Component ${label ?? ''}${snWhy(stereotypes)}`, ...(ports ? [snPlural(ports, 'port')] : []),
      ...(k.size ? ['holding ' + [...k].map(([w, c]) => snPlural(c, w)).join(', ')] : [])].join(', '); },
  // "Port orders : OrderApi (rest) of Shop API, provides Orders, requires Payments"
  port: (label, owner, { valueType, stereotypes = [], provides = [], requires = [] } = {}) => `Port ${label ?? ''}${valueType ? ' : ' + valueType : ''}${snWhy(stereotypes)}${owner ? ' of ' + owner : ''}`
    + (provides.length ? ', provides ' + provides.join(', ') : '') + (requires.length ? ', requires ' + requires.join(', ') : ''),
  // "Interface Orders, as a ball, provided by Shop API, required by Storefront"
  iface: (label, { ball, stereotypes = [], providers = [], requirers = [] } = {}) => `Interface ${label ?? ''}${snWhy(stereotypes)}${ball ? ', as a ball' : ''}`
    + (providers.length ? ', provided by ' + providers.join(', ') : '') + (requirers.length ? ', required by ' + requirers.join(', ') : ''),
  // "Artifact shop-api.jar, on Java 21 runtime, manifests Shop API"
  artifact: (label, { spec, stereotypes = [], on, manifests = [] } = {}) => `${spec ? 'Deployment specification' : 'Artifact'} ${label ?? ''}${snWhy(stereotypes)}${on ? ', on ' + on : ''}${manifests.length ? ', manifests ' + manifests.join(', ') : ''}`,
};

/* ---- the port: its square, a 24 px area to hit, and its name (n.nameBox, placed by portsDrawn) ---- */
SHAPE.port = {
  size: () => ({ w: SN.port, h: SN.port }), out: snRect, inset: () => 0,
  draw(n) { const w = Math.max(24, n.w), h = Math.max(24, n.h), b = n.nameBox;
    return snNode(n, 'port', SN_SAY.port(n.label), snHit(n.x + n.w / 2 - w / 2, n.y + n.h / 2 - h / 2, w, h) + snBody(snRect(n))
      + (b ? brLines(b.text).map((l, i) => `<text x="${r2(b.x + b.w / 2)}" y="${r2(b.y + 10.5 + i * 12)}" text-anchor="middle" class="port-name" data-box="${r2(b.x)} ${r2(b.y)} ${r2(b.w)} ${r2(b.h)}" fill="${SN.line}" style="font:500 10px var(--um-sans, sans-serif)">${esc(l)}</text>`).join('') : '')); }, // a name the author broke: a line each (endLabels, audit 23)
};

/* ---- the component and the artifact: an icon's band at the top, then the keywords and stereotypes, then the name ---- */
const snIconBand = 24;
// a name the author broke (a Mermaid <br>): a line each, 16 px apart, the card as wide as the widest and taller by the rest (audit 23)
const snParts = (n, kw) => { const st = [...(kw ? [kw] : []), ...SN_ARR(n.stereotypes).filter(t => String(t ?? '').trim() !== '')].map(t => `«${t}»`), name = brLines(n.label);
  return { st, name, w: Math.ceil(Math.min(SN.maxW, Math.max(SN.minW, widest(st, t => textW(t, SN.st) + 2 * SN.pad), widest(name, l => textW(l, SN.name) + 2 * SN.pad)))),
    h: Math.max(SN.minH, snIconBand + st.length * SN.sth + name.length * SN.nlh + 8) }; };
const snKeyword = n => (n.shape === 'artifact' ? (n.type === 'uml.DeploymentSpecification' ? 'deployment spec' : 'artifact') : n.keyword ? 'component' : null);
// UML's component icon: a rectangle with two small tabs on its left; the document icon: a page with its corner folded
const snCompIcon = (x, y) => `<path d="M${r2(x + 3)} ${r2(y)}H${r2(x + 16)}V${r2(y + 12)}H${r2(x + 3)}Z M${r2(x)} ${r2(y + 2)}H${r2(x + 6)}V${r2(y + 5)}H${r2(x)}Z M${r2(x)} ${r2(y + 7)}H${r2(x + 6)}V${r2(y + 10)}H${r2(x)}Z" class="n-det sn-icon" fill="${SN.bg}" stroke="${SN.line}"/>`;
const snDocIcon = (x, y) => `<path d="M${r2(x)} ${r2(y)}H${r2(x + 8)}L${r2(x + 12)} ${r2(y + 4)}V${r2(y + 14)}H${r2(x)}Z M${r2(x + 8)} ${r2(y)}V${r2(y + 4)}H${r2(x + 12)}" class="n-det sn-icon" fill="${SN.bg}" stroke="${SN.line}"/>`;
function snClassifier(shape, said, icon) {
  const S = {
    size: n => { const p = snParts(n, snKeyword({ ...n, shape })); return { w: p.w, h: p.h }; },
    out: snRect, inset: () => 0,
    draw(n) { const p = snParts(n, snKeyword({ ...n, shape })), cx = n.x + n.w / 2, max = n.w - 2 * SN.pad;
      let y = n.y + snIconBand + (n.h - snIconBand - p.st.length * SN.sth - p.name.length * SN.nlh - 8) / 2;
      const tx = p.st.map(t => { const s = snText(cx, y + 11, fit(t, SN.st, max), SN.st, 400, SN.line, 'c-st'); y += SN.sth; return s; });
      p.name.forEach((l, i) => tx.push(snText(cx, y + 12 + i * SN.nlh, fit(l, SN.name, max), SN.name, 600, SN.ink, 'c-name').replace('<text ', () => `<text data-o="${esc(n.id)}" `)));
      return snNode(n, shape, said(n), snBody(snRect(n)) + icon(n.x + n.w - 22, n.y + 6) + tx.join('')); },
  };
  return S;
}
SHAPE.component = snClassifier('component', n => SN_SAY.component(n.label), snCompIcon);
SHAPE.artifact = snClassifier('artifact', n => SN_SAY.artifact(n.label, { spec: n.type === 'uml.DeploymentSpecification' }), (x, y) => snDocIcon(x + 4, y - 1));
// a component that holds something shown is a box: its border, its name at the top left of the 24 px header room, its icon at the top right;
// a title the author broke a line each, 16 px apart, in the header room its head grew (titleLh: src/uml/owners.js, audit 23)
SHAPE.component.frame = f => `<rect class="family-box" x="${f.x}" y="${f.y}" width="${f.w}" height="${f.h}" stroke="${SN.line}"/>`
  + brLines(f.title ?? f.label ?? f.id).map((l, i) => `<text class="family-title" x="${r2(f.x + 12)}" y="${r2(f.y + 17 + i * SN.nlh)}" fill="${SN.ink}" style="font:600 12px var(--um-sans, sans-serif)" data-t="ft" data-o="${esc(f.id)}">${esc(fit(l, 12, f.w - 44))}</text>`).join('')
  + snCompIcon(f.x + f.w - 26, f.y + 6);
SHAPE.component.titleLh = SN.nlh;

/* ---- the ball: the circle at the top, centred, its name under it; a line's end slides onto the circle ---- */
const snBallName = n => fit([...SN_ARR(n.stereotypes).map(t => `«${t}»`), n.label].filter(t => t != null && t !== '').join(' '), SN.bpx, SN.bmax);
const snBallBox = n => ({ x: n.x + n.w / 2 - SN.ball / 2, y: n.y, w: SN.ball, h: SN.ball });
const snCircleIn = (b, s, t) => { const r = b.w / 2, u = t - (s === 'L' || s === 'R' ? b.y + r : b.x + r); return r - Math.sqrt(Math.max(0, r * r - u * u)); };
const snCircle = (b, d = 0) => { const r = b.w / 2 + d, cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  return `M${r2(cx - r)} ${r2(cy)}A${r2(r)} ${r2(r)} 0 1 0 ${r2(cx + r)} ${r2(cy)}A${r2(r)} ${r2(r)} 0 1 0 ${r2(cx - r)} ${r2(cy)}Z`; };
const SN_CIRCLE = { face: b => [b.y, b.y + b.h], inset: snCircleIn };
SHAPE.ball = {
  size: n => { const t = snBallName(n); return t ? { w: Math.ceil(Math.max(SN.ball, textW(t, SN.bpx) + 4)), h: SN.ball + 4 + SN.sth } : { w: SN.ball, h: SN.ball }; },
  out: (n, d = 0) => snCircle(snBallBox(n), d), face: n => [n.y, n.y + SN.ball],
  // the box's side to the circle: its own offset in the box, then the circle's depth. ponytail: a line the router ends on the
  // left or right below the circle (beside the name) slides to the circle's centre line; the component type gives every line to
  // a ball its side (notes/stage-5.md §9.2), so none does
  inset(n, s, t) { const b = snBallBox(n); return (s === 'L' ? b.x - n.x : s === 'R' ? n.x + n.w - b.x - b.w : s === 'B' ? n.y + n.h - b.y - b.h : 0) + snCircleIn(b, s, t); },
  ports: (n, side, k = 1) => portsOn(SN_CIRCLE, snBallBox(n), side, k),
  draw(n) { const b = snBallBox(n), t = snBallName(n), cx = n.x + n.w / 2;
    return snNode(n, 'ball', SN_SAY.iface(n.label, { ball: true }), `<circle cx="${r2(cx)}" cy="${r2(b.y + 8)}" r="12" class="fl-hit" fill="transparent"/>` + snBody(snCircle(b))
      + (t ? snText(cx, b.y + SN.ball + 4 + 11, t, SN.bpx, 500, SN.ink, 'c-name') : '')); },
};
for (const k of ['port', 'component', 'artifact']) { const S = SHAPE[k]; S.face = n => [n.y, n.y + n.h]; S.ports = (n, side, j = 1) => portsOn(S, n, side, j); }

/* ---- a port's side, chosen before the layout (§4.2) ---- */
const SN_SIDES = ['L', 'R', 'T', 'B'], SN_PIN = { left: 'L', right: 'R', top: 'T', bottom: 'B' }, SN_TURN = { L: 'T', R: 'B', T: 'L', B: 'R' };
const SN_OUT = { L: [-1, 0], R: [1, 0], T: [0, -1], B: [0, 1] };
const portLen = k => SN.port + 10 * (Math.max(1, k || 1) - 1); // a port with k lines on its face (§4.1)
/* ports: [{ id, owner, pin, far }] in members order: pin, the view's present.<port>.side ('left', 'right', 'top', 'bottom');
   far: the ids of the far ends of its lines. pos: the ranking, id -> [col, row], a box's the mean of what it holds (the type's).
   A pinned port takes its pin; else the side facing most far ends, by column, then by row (down: a later column is below);
   a port with none takes its owner's side with fewest ports, left first. Returns { id: 'L' | 'R' | 'T' | 'B' } */
function portSides(ports, pos, down = false) {
  const out = Object.create(null), count = Object.create(null), P = id => (SN_OBJ(pos) && Object.hasOwn(pos, id) && Array.isArray(pos[id]) ? pos[id] : null), later = [];
  const put = (p, s) => { out[p.id] = s; (count[p.owner] ||= { L: 0, R: 0, T: 0, B: 0 })[s]++; };
  SN_ARR(ports).forEach(p => { if (Object.hasOwn(SN_PIN, p.pin)) return put(p, SN_PIN[p.pin]);
    const o = P(p.owner), votes = { L: 0, R: 0, T: 0, B: 0 };
    SN_ARR(p.far).forEach(id => { const f = P(id); if (!o || !f) return; const dc = f[0] - o[0], dr = f[1] - o[1], s = dc ? (dc > 0 ? 'R' : 'L') : dr ? (dr > 0 ? 'B' : 'T') : null;
      if (s) votes[down ? SN_TURN[s] : s]++; });
    const best = SN_SIDES.reduce((a, s) => (votes[s] > votes[a] ? s : a), 'L');
    if (votes[best]) put(p, best); else later.push(p); });
  later.forEach(p => { const c = count[p.owner] || { L: 0, R: 0, T: 0, B: 0 }; put(p, SN_SIDES.reduce((a, s) => (c[s] < c[a] ? s : a), 'L')); });
  return { ...out };
}
// the least size of each port's owner (a node, not a box): on each side 16 + Σ (port length + 8) px; ports: [{ id, owner, lines }]
function portFit(ports, sides) {
  const sum = Object.create(null); SN_ARR(ports).forEach(p => { const s = SN_OBJ(sides) && Object.hasOwn(sides, p.id) && sides[p.id]; if (Object.hasOwn(SN_OUT, s)) (sum[p.owner] ||= { L: 16, R: 16, T: 16, B: 16 })[s] += portLen(p.lines) + 8; });
  return Object.fromEntries(Object.entries(sum).map(([o, k]) => [o, { w: Math.max(k.T, k.B), h: Math.max(k.L, k.R) }]));
}

/* a node whose port with no line portsDrawn held over another port (its side's slots taken by lines to the node's body, which
   portFit does not count): over, the { owner, side } portsDrawn gave in its third argument. The nodes again, each such owner a slot (12 + 8 px)
   longer on that side for each, to be laid out once more; null when none was held, so every other picture stays as it was (audit 52:
   a component's pinned port with no line was drawn over the next port, and check() said they overlap) */
function portRoom(nodes, over) {
  const add = Object.create(null); SN_ARR(over).forEach(({ owner, side }) => { const k = add[owner] ||= { w: 0, h: 0 }; k[side === 'L' || side === 'R' ? 'h' : 'w'] += SN.port + 8; });
  const ids = Object.keys(add); if (!ids.length) return null;
  return SN_ARR(nodes).map(n => (n && Object.hasOwn(add, n.id) ? { ...n, w: n.w + add[n.id].w, h: n.h + add[n.id].h } : n));
}

// portsDrawn over g, its layout of nodes by run, and portRoom's growth laid out again while a port is still held (audit 53: the
// lines to the grown node's body spread over the longer side again, so one pass left two ports over each other with four lines),
// at most four times, each pass's growth twice the last's (1, 2, 4, 8 slots for each held port); the first pass is audit 52's, so
// a picture it settled stays as it was. { g, d }: the last layout and what portsDrawn drew over it
function portsHeld(nodes, g, run, ports) {
  for (let k = 0, cur = nodes; ; k++) { const over = k < 4 ? [] : null, d = portsDrawn(g, ports, over), grown = over && portRoom(cur, Array(2 ** k).fill(over).flat());
    if (!grown) return { g, d }; g = run(cur = grown); }
}

/* ---- after the layout, on a copy (§4.3, §4.5) ----
   g: what layoutTyped returned, never edited. ports: [{ id, owner, side, label, valueType, stereotypes, aria }] in members order, side as
   portSides gave it; id is the port's geometry id (`<part>-><port>` on a part, §6), the one its lines name as fromPort or
   toPort. A port with lines is where the router's port hook put it (e.fpb, e.tpb: its box on that end; with neither, a 12 px
   square round the line's end); those with none go on their side in members order, 8 px clear of each other and of the
   ports with lines, within the side's free span (a node's less 8 px at each corner; a box's 40 px below its top and 16 px
   above its bottom, 20 px off its corners: stage 2's), or past its end where it cannot hold them. Each port's line ends move 6 px
   along the side they leave by, onto the square's outer face (its inner face, for a line inward). Each port becomes a node
   of the copy (shape 'port'), with its name `name : Type` placed by the end labels' search (endLabels) beside its first
   line out, or where a line straight out would be: clear of lines, nodes, ports, line labels and the names before it */
function portsDrawn(g, ports, held0 = null) {
  const fams = SN_ARR(g.families), famById = new Map();
  fams.forEach(f => { if (SN_OBJ(f) && !famById.has(f.id)) famById.set(f.id, f); });
  const has = id => SN_OBJ(g.byId) && Object.hasOwn(g.byId, id), owner = id => (has(id) ? g.byId[id] : famById.get(id)), isBox = id => !has(id);
  const slide = (p, s) => [r2(p[0] + 6 * SN_OUT[s][0]), r2(p[1] + 6 * SN_OUT[s][1])];
  const edges = SN_ARR(g.edges).map(e => { if (!e.pts || !(e.fromPort || e.toPort)) return e; const pts = e.pts.map(p => p.slice());
    if (e.fromPort && SN_OUT[e.fs]) pts[0] = slide(pts[0], e.fs); if (e.toPort && SN_OUT[e.ts]) pts[pts.length - 1] = slide(pts[pts.length - 1], e.ts); return { ...e, pts }; });
  const union = (a, b) => { const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y); return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y }; };
  const portBox = new Map(); // the union of the boxes each port's lines record: one port, longer for more lines on its face
  SN_ARR(g.edges).forEach(e => {
    for (const [id, b, end] of [[e.fromPort, e.fpb, e.pts && e.pts[0]], [e.toPort, e.tpb, e.pts && e.pts[e.pts.length - 1]]]) {
      if (id == null) continue;
      const q = SN_OBJ(b) ? b : end ? { x: end[0] - 6, y: end[1] - 6, w: 12, h: 12 } : null;
      if (q) { const cur = portBox.get(id); portBox.set(id, cur ? union(cur, q) : { ...q }); }
    }
  });
  const at = new Map(), onSide = new Map(), boxesOn = (o, s) => onSide.get(o + '|' + s) || onSide.set(o + '|' + s, []).get(o + '|' + s); // a port's box; each owner's side's
  const seen = new Set(SN_OBJ(g.byId) ? Object.keys(g.byId) : []), list = SN_ARR(ports).filter(p => SN_OBJ(p) && owner(p.owner) && Object.hasOwn(SN_OUT, p.side) && !seen.has(p.id) && seen.add(p.id));
  const unlined = new Map(), byOwner = new Map();
  list.forEach(p => {
    let bo = byOwner.get(p.owner); if (!bo) byOwner.set(p.owner, bo = []); bo.push(p);
    const r = p.id != null ? portBox.get(p.id) : null;
    if (r) { at.set(p.id, r); boxesOn(p.owner, p.side).push(r); }
    else { const k = p.owner + '|' + p.side; let u = unlined.get(k); if (!u) unlined.set(k, u = []); u.push(p); }
  });
  // a line that names no port ends on its owner's side too: a port with no line keeps off its end (0.22.0, 5.8's fixtures)
  SN_ARR(g.edges).forEach(e => e.pts && [[e.fromPort, e.from, e.fs, e.pts[0]], [e.toPort, e.to, e.ts, e.pts[e.pts.length - 1]]].forEach(([q, id, s, p]) => {
    if (q == null && s && p && unlined.has(id + '|' + s)) boxesOn(id, s).push({ x: p[0] - 1, y: p[1] - 1, w: 2, h: 2 }); }));
  // and off where a line crosses a box's side (audit 70: a line from inside a box out ran over a port with no line on its border)
  const famSides = [];
  fams.forEach(f => ['L', 'R', 'T', 'B'].forEach(s => { if (unlined.has(f.id + '|' + s)) famSides.push([f, s]); }));
  if (famSides.length) {
    famSides.forEach(([f, s]) => { const v = s === 'L' || s === 'R', c = s === 'L' ? f.x : s === 'R' ? f.x + f.w : s === 'T' ? f.y : f.y + f.h, lo = v ? f.y : f.x, hi = lo + (v ? f.h : f.w), i = v ? 0 : 1;
      edges.forEach(e => { const pts = e.pts; if (!pts) return; for (let k = 0; k < pts.length - 1; k++) { const p = pts[k], q = pts[k + 1], t = p[1 - i];
        if (p[1 - i] !== q[1 - i] || t <= lo || t >= hi || Math.min(p[i], q[i]) >= c || Math.max(p[i], q[i]) <= c) continue;
        boxesOn(f.id, s).push(v ? { x: c - 1, y: t - 1, w: 2, h: 2 } : { x: t - 1, y: c - 1, w: 2, h: 2 }); } }); });
  }
  // the ports with no line, side by side: evenly over the span in members order, then pushed forwards and, at the span's end,
  // back, 20 px centre to centre (12 + 8), each past a port with lines it would come within 8 px of; a side too short for them
  // narrows the gaps down to 4 px (§4.4, step 3), and what still does not fit is held at the span's start, marked over
  unlined.forEach(mine => {
    const o = owner(mine[0].owner), s = mine[0].side, v = s === 'L' || s === 'R', held = boxesOn(mine[0].owner, s);
    // a port that keeps clear of its owner's header (p.clear: px from its left, on its top; a SysML frame's tag, audit 78)
    let cl = 0; if (s === 'T') for (let i = 0; i < mine.length; i++) if (Number.isFinite(mine[i].clear) && mine[i].clear > cl) cl = mine[i].clear;
    const [a, b] = isBox(mine[0].owner) ? (v ? [o.y + 40, o.y + o.h - 16] : [Math.max(o.x + 20, o.x + cl), o.x + o.w - 20]) : (v ? [o.y + 8, o.y + o.h - 8] : [Math.max(o.x + 8, o.x + cl), o.x + o.w - 8]);
    const end = r => (v ? r.y + r.h : r.x + r.w);
    let ts = [];
    for (let gap = 8; gap >= 4; gap--) { const d = 12 + gap, m = 6 + gap, hit = t => held.find(r => { const lo = v ? r.y : r.x, hi = lo + (v ? r.h : r.w); return t + m > lo + .01 && t - m < hi - .01; });
      ts = []; mine.forEach((p, i) => { let t = Math.max(a + (b - a) * (i + 1) / (mine.length + 1), a + 6, i ? ts[i - 1] + d : -Infinity), r; while ((r = hit(t))) t = end(r) + m; ts.push(t); });
      for (let i = mine.length - 1; i >= 0; i--) { let t = Math.min(ts[i], b - 6, i < mine.length - 1 ? ts[i + 1] - d : Infinity), r; while ((r = hit(t))) t = (v ? r.y : r.x) - m; ts[i] = t; }
      if (ts[0] >= a + 6 - .01) break; }
    const edge = s === 'L' ? o.x : s === 'R' ? o.x + o.w : s === 'T' ? o.y : o.y + o.h;
    mine.forEach((p, i) => { const t = Math.max(ts[i], a + 6), r = v ? { x: r2(edge - 6), y: r2(t - 6), w: 12, h: 12 } : { x: r2(t - 6), y: r2(edge - 6), w: 12, h: 12 };
      if (t > ts[i]) r.over = true; at.set(p.id, r); held.push(r); });
  });
  // one held over another port of a node (not one that only meets a line's end) is said to the caller, whose node then grows (portRoom)
  if (Array.isArray(held0)) list.forEach(p => { const r = at.get(p.id); if (!r || !r.over || isBox(p.owner)) return;
    if ((byOwner.get(p.owner) || []).some(q => q !== p && at.has(q.id) && (z => r.x < z.x + z.w && z.x < r.x + r.w && r.y < z.y + z.h && z.y < r.y + r.h)(at.get(q.id)))) held0.push({ owner: p.owner, side: p.side }); });
  // the names: obstacles are the nodes, the ports, every box's border and 24 px header room, every line's segments and labels,
  // and the names placed before
  const grid = tdBoxGrid(), edgeByPortSide = new Map();
  SN_ARR(g.nodes).forEach(n => grid.add({ x: n.x - 2, y: n.y - 2, w: n.w + 4, h: n.h + 4 }));
  at.forEach(r => grid.add({ x: r.x - 2, y: r.y - 2, w: r.w + 4, h: r.h + 4 }));
  edges.forEach(e => {
    if (e.lbl) grid.add(e.lbl);
    if (!e.pts) return;
    if (e.fromPort != null && e.fs) { const k = e.fromPort + '|' + e.fs; if (!edgeByPortSide.has(k)) edgeByPortSide.set(k, e); }
    if (e.toPort != null && e.ts) { const k = e.toPort + '|' + e.ts; if (!edgeByPortSide.has(k)) edgeByPortSide.set(k, e); }
    for (let k = 1; k < e.pts.length; k++) { const p = e.pts[k - 1], q = e.pts[k]; grid.add({ x: Math.min(p[0], q[0]) - 3, y: Math.min(p[1], q[1]) - 3, w: Math.abs(q[0] - p[0]) + 6, h: Math.abs(q[1] - p[1]) + 6 }); }
  });
  fams.forEach(f => {
    grid.add({ x: f.x - 2, y: f.y - 2, w: f.w + 4, h: 26 });
    grid.add({ x: f.x - 2, y: f.y, w: 4, h: f.h });
    grid.add({ x: f.x + f.w - 2, y: f.y, w: 4, h: f.h });
    grid.add({ x: f.x - 2, y: f.y + f.h - 2, w: f.w + 4, h: 4 });
  });
  const nodes = list.map(p => { const r = at.get(p.id), o = owner(p.owner), s = p.side, text = [...SN_ARR(p.stereotypes).map(t => `«${t}»`), `${p.label ?? ''}${p.valueType ? ' : ' + p.valueType : ''}`].join(' ');
    const out = edgeByPortSide.get(p.id + '|' + s);
    const v = s === 'L' || s === 'R', face = [r.x + r.w / 2 + (v ? r.w / 2 * SN_OUT[s][0] : 0), r.y + r.h / 2 + (v ? 0 : r.h / 2 * SN_OUT[s][1])];
    const pts = out ? (out.fromPort === p.id && out.fs === s ? out.pts : out.pts.slice().reverse()) : [face, [face[0] + 30 * SN_OUT[s][0], face[1] + 30 * SN_OUT[s][1]]];
    const [nameBox] = text.trim() ? endLabels({ end: { labels: { from: { role: text } } }, s: o, t: null }, pts, grid) : [];
    if (nameBox) grid.add(nameBox);
    return { id: p.id, label: p.label, type: 'uml.Port', shape: 'port', kind: 'file', k: 'file', owner: p.owner, side: s, col: o.col ?? 0, row: o.row ?? 0, ...r, aria: p.aria || SN_SAY.port(p.label, o.label, { valueType: p.valueType }), ...(nameBox ? { nameBox } : {}) }; });
  const all = [g.bounds, ...nodes, ...nodes.map(n => n.nameBox)].filter(Boolean);
  return { ...g, nodes: [...SN_ARR(g.nodes), ...nodes], byId: idTable({ ...g.byId, ...Object.fromEntries(nodes.map(n => [n.id, n])) }), edges, ...(all.length ? { bounds: all.reduce(union) } : {}) };
}

/* ---- the shared rules (§10.1, §10.3): each problem { level, rule, path, message, ids }, as src/uml/flow.js's; with a view,
   only a port whose owner it shows and a manifestation that touches what it shows; and its hand-written containers, which the
   type's own boxes replace (notes/stage-2.md §4.1, 5) ---- */
const STRUCT_RULES = {
  'own-boxes': OWNER_RULES['own-boxes'],
  'port-owner': 'a port is a member of a component or a class',
  'manifest-ends': 'a manifestation runs from an artifact (an error), to a component (a warning)',
};
// present-values: a port's side as written, which portSides reads only as left, right, top or bottom (SN_PIN); any other value is
// ignored, so said (audit 47, as the mindmap's side-first): the warning, or null
const SN_PRESENT_RULE = 'a port\'s present side is left, right, top or bottom, and an interface\'s present as is ball: any other value is ignored';
const sideProblem = (side, path, id, name) => (side == null || Object.hasOwn(SN_PIN, side) ? null
  : { level: 'warning', rule: 'present-values', path, ids: [id], message: `present-values: ${name}'s side ${jsonText(side)} is not left, right, top or bottom: ignored` });
const SN_ARTIFACTS = ['uml.Artifact', 'uml.DeploymentSpecification'];
// the same, first letter up, where a kind outside a view's own starts its accessible name: "Use case Pay", never "UseCase Pay" (audit 23);
// no type at all: "Element Shop", as a cloud view names an untyped card, never " Shop" (audit 26)
// a type of no notation as written: one rule, registry.js kindWord's, for every type and the PDF (audit 30)
const snKindName = t => kindWord(t) || 'Element';
// a line's kind at the start of its accessible name: no type, or "", "Line", as the key says (audit 30)
const snLineName = t => (t == null || t === '' ? 'Line' : snKindName(t));
const snCtx = umlPassMemo(model => {
  const safeM = SN_OBJ(model) ? model : {}, nodes = SN_ARR(safeM.nodes), edges = SN_ARR(safeM.edges);
  const liveAt = new Map(), seenIds = new Set(), taken = new Set(), viewIdx = new Map();
  nodes.forEach(n => {
    if (!SN_OBJ(n)) return;
    if (n.id != null) taken.add(n.id);
    if (typeof n.id === 'string' && !seenIds.has(n.id)) {
      seenIds.add(n.id);
      if (!isGone(n)) {
        liveAt.set(n.id, n);
        SN_ARR(n.members).forEach(m => { if (SN_OBJ(m) && !isGone(m) && typeof m.id === 'string' && !liveAt.has(m.id)) liveAt.set(m.id, m); }); // a line may end on a port: named, not "nothing" (audit 17)
      }
    }
  });
  edges.forEach(e => { if (SN_OBJ(e) && e.id != null) taken.add(e.id); });
  SN_ARR(safeM.views).forEach((v, i) => { if (SN_OBJ(v) && !viewIdx.has(v)) viewIdx.set(v, i); });
  const portEntries = [], portById = new Map();
  nodes.forEach((n, i) => {
    if (!SN_OBJ(n) || isGone(n)) return;
    const ports = [];
    SN_ARR(n.members).forEach((m, j) => { if (SN_OBJ(m) && !isGone(m) && m.type === 'uml.Port') ports.push([m, j]); });
    if (n.type === 'uml.Port' || ports.length) {
      const rec = { i, n, ports };
      portEntries.push(rec);
      let arr = portById.get(n.id); if (!arr) portById.set(n.id, arr = []);
      arr.push(rec);
    }
  });
  const manifests = [], manifestByEnd = new Map();
  edges.forEach((e, i) => {
    if (!SN_OBJ(e) || isGone(e) || e.type !== 'uml.Manifestation') return;
    const rec = { e, path: `edges[${i}]`, i };
    manifests.push(rec);
    let a = manifestByEnd.get(e.from); if (!a) manifestByEnd.set(e.from, a = []); a.push(rec);
    if (e.to !== e.from) { let b = manifestByEnd.get(e.to); if (!b) manifestByEnd.set(e.to, b = []); b.push(rec); }
  });
  return { liveAt, taken, viewIdx, portEntries, portById, manifests, manifestByEnd };
});
function structProblems(model, view) {
  const ctx = snCtx(model, view, 0), out = [], liveAt = ctx.liveAt;
  const shown = view ? new Set(SN_ARR(view.nodeIds).filter(id => !ovGone(view, id))) : null;
  const T = view ? diagramOf(view) : null, asKind = x => drawnKind(T, x); // the kind each element is drawn as in this view (registry.js, audit 30)
  const nm = x => (x ? `${snKindName(x.type).toLowerCase()} ${x.id}${x.label != null && x.label !== '' ? ` ("${x.label}")` : ''}` : 'nothing');
  const say = (level, rule, path, ids, msg) => out.push({ level, rule, path, ids: ids.filter(x => x != null), message: `${rule}: ${msg}` });
  let pList = ctx.portEntries;
  if (shown) {
    const matched = [], seenIdx = new Set();
    for (const id of shown) {
      const arr = ctx.portById.get(id);
      if (arr) for (const rec of arr) if (!seenIdx.has(rec.i)) { seenIdx.add(rec.i); matched.push(rec); }
    }
    if (matched.length > 1) matched.sort((a, b) => a.i - b.i);
    pList = matched;
  }
  for (const { i, n, ports } of pList) {
    if (n.type === 'uml.Port') say('error', 'port-owner', `nodes[${i}]`, [n.id], `${nm(n)} is a node; a port is a member of a component or a class`);
    // the component view draws an element of no type as a component, holding its ports (component.js cpGeo, audits 28, 30)
    if (ports.length && !['uml.Component', 'uml.Class'].includes(asKind(n))) {
      for (const [m, j] of ports) say('error', 'port-owner', `nodes[${i}].members[${j}]`, [m.id, n.id], `${nm(m)} is a member of ${nm(n)}; a port is a member of a component or a class`);
    }
  }
  const checkManifest = (e, path) => {
    const f = liveAt.get(e.from) || null, t = liveAt.get(e.to) || null;
    if (!f || !SN_ARTIFACTS.includes(f.type)) say('error', 'manifest-ends', path, [e.id, e.from], `${e.id} runs from ${nm(f)}: a manifestation runs from an artifact`);
    if (!t || asKind(t) !== 'uml.Component') say('warning', 'manifest-ends', path, [e.id, e.to], `${e.id} runs to ${nm(t)}: «manifest» is drawn to a component only`);
  };
  if (!shown) {
    for (const { e, path } of ctx.manifests) checkManifest(e, path);
  } else {
    const matchedM = [], seenM = new Set();
    for (const id of shown) {
      const arr = ctx.manifestByEnd.get(id);
      if (arr) for (const rec of arr) if (!seenM.has(rec.i)) { seenM.add(rec.i); matchedM.push(rec); }
    }
    if (matchedM.length > 1) matchedM.sort((a, b) => a.i - b.i);
    for (const { e, path } of matchedM) checkManifest(e, path);
    const vi = ctx.viewIdx.has(view) ? ctx.viewIdx.get(view) : -1;
    if (vi >= 0) {
      const seenV = new Set();
      SN_ARR(view.edges).forEach((e, j) => {
        if (!SN_OBJ(e) || typeof e.id !== 'string' || ctx.taken.has(e.id) || seenV.has(e.id) || !String(e.type || '').startsWith('uml.')) return;
        seenV.add(e.id);
        if (!isGone(e) && e.type === 'uml.Manifestation' && (shown.has(e.from) || shown.has(e.to))) checkManifest(e, `views[${vi}].edges[${j}]`);
      });
    }
  }
  if (view && SN_ARR(view.containers).length) {
    const vi = ctx.viewIdx.has(view) ? ctx.viewIdx.get(view) : -1;
    say('warning', 'own-boxes', `views[${vi}].containers`, [view.id], `view ${jsonText(view.id)} draws its own boxes; its hand-written containers are ignored`);
  }
  return out;
}

export { SN_PRESENT_RULE, sideProblem, SN_ARTIFACTS, SN_SAY, snKindWord, snKindName, snLineName, portLen, portSides, portFit, portsDrawn, portRoom, portsHeld, STRUCT_RULES, structProblems };
