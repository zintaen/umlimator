import { apply } from '../core/apply.js';
import { aKind, everyOwn, registerDiagramType } from '../core/registry.js';
import { esc, fit, textW, widest } from '../core/text.js';
import { SHAPE, portsOn, r2 } from '../draw/shapes.js';
import { layoutTyped } from '../typed/layout.js';
import { brLines } from '../typed/draw.js';
import '../typed/edit.js'; // TYPED.edit, which asks edits.member for the activity rows below
import { commentConnect, commentLinkProblems, umlModelMemo } from './class.js'; // SHAPE.note, a comment's look too
import { flowWrap } from './flow.js'; // SHAPE.initial, final, diamond and bar too
import { ownIndex, ownersOn, readingOrder } from './owners.js';
import { parseTransition, printTransition, transitionText } from './transition.js';
import { copyOf, usedIds, jsonText, labelOr, elName, isGone } from '../core/model.js';
import { snKindName } from './structure.js';

/* ---------- the state machine diagram, uml.state-machine (work package 4.6, notes/stage-4.md §6, §10) ----------
   States (a rounded box, its name, then one compartment of rows: entry, do and exit, then each internal transition), a
   composite state with a shown substate as a box (src/uml/owners.js's look) and closed with UML's decomposition
   indicator, its regions nested boxes with no border when it has two or more (a dashed divider in the gap before each but
   the first, the regions stretched across their state after the layout, on a copy); pseudostates by kind (initial, choice,
   junction, fork, join, shallow and deep history, terminate) and the final state; transitions as lines with an open arrow,
   their label the printed `trigger [guard] / effect` (src/uml/transition.js) cut at 280 px; comments. Laid out by
   layoutTyped from the host's ranking, repair and reroute off (§17). Ships in lib/umlimator-all.js only. */

const ST_OBJ = x => x !== null && typeof x === 'object' && !Array.isArray(x), ST_ARR = x => (Array.isArray(x) ? x : []);
const ST_HAS = x => x != null && String(x).trim() !== '';
const ST_PROPS = x => (ST_OBJ(x && x.props) ? x.props : {});
const ST_OWN = (o, k) => { try { return o != null && Object.hasOwn(o, k) ? o[k] : undefined; } catch { return undefined; } };
const stName = elName;
const stStereo = x => ST_ARR(ST_PROPS(x).stereotypes).filter(ST_HAS).map(String);
const stPlural = (k, w) => `${k} ${k === 1 ? w : w + 's'}`;
const ST_VERTEX = ['uml.State', 'uml.Pseudostate', 'uml.FinalState'];
const ST_LINES = ['uml.Transition', 'uml.CommentLink'];
const ST_ACTS = ['entry', 'do', 'exit'];
const ST_KINDS = ['initial', 'choice', 'junction', 'fork', 'join', 'shallowHistory', 'deepHistory', 'terminate'];
const ST_KIND_WORD = { initial: 'Initial pseudostate', choice: 'Choice', junction: 'Junction', fork: 'Fork', join: 'Join', shallowHistory: 'Shallow history', deepHistory: 'Deep history', terminate: 'Terminate' };
const ST_KIND_SHAPE = { initial: 'initial', choice: 'diamond', junction: 'junction', fork: 'bar', join: 'bar', shallowHistory: 'history', deepHistory: 'history', terminate: 'terminate' };
const stKind = x => { const k = ST_PROPS(x).kind; return ST_KINDS.includes(k) ? k : null; };
const stMembers = (x, t) => ST_ARR(x && x.members).filter(m => ST_OBJ(m) && m.type === t);
// a transition's parts as text (§7): the printed form, or the parts joined when they would not read back
const stPartsText = x => { const p = ST_PROPS(x); return printTransition(p) ?? transitionText(p); };

/* ---- the shapes (§4.1): junction, history, terminate, and the state's look and frames ---- */
const ST = { line: 'var(--um-muted)', ink: 'var(--um-text)', bg: 'var(--um-stage-bg)', hit: 12, name: 12, nlh: 16, nmax: 180, st: 11, sth: 14, row: 11, rl: 15, padX: 10, padY: 8, minW: 96, maxW: 320, minH: 36, dec: 12 };
const stNode = (n, shape, said, inner) => `<g class="node ${shape}" data-id="${esc(n.id)}" data-shape="${shape}" tabindex="-1" role="img" aria-label="${esc(n.aria || said)}">${inner}</g>`;
// ponytail: flow.js's circle helpers, which it does not export
const stCircle = (n, d = 0) => { const r = n.w / 2 + d, cx = n.x + n.w / 2, cy = n.y + n.h / 2;
  return `M${r2(cx - r)} ${r2(cy)}A${r2(r)} ${r2(r)} 0 1 0 ${r2(cx + r)} ${r2(cy)}A${r2(r)} ${r2(r)} 0 1 0 ${r2(cx - r)} ${r2(cy)}Z`; };
const stCircleIn = (n, s, t) => { const r = n.w / 2, u = t - (s === 'L' || s === 'R' ? n.y + n.h / 2 : n.x + n.w / 2); return r * (1 - Math.sqrt(Math.max(0, 1 - (u / r) ** 2))); };
const stHit = n => `<circle cx="${r2(n.x + n.w / 2)}" cy="${r2(n.y + n.h / 2)}" r="${ST.hit}" class="fl-hit" fill="transparent"/>`;
const stBody = (d, fill, stroke = ST.line) => `<path d="${d}" class="n-mask"/><path d="${d}" class="n-body" fill="${fill}" stroke="${stroke}"/>`;
SHAPE.junction = { size: () => ({ w: 12, h: 12 }), out: stCircle, inset: stCircleIn, draw: n => stNode(n, 'junction', 'Junction', stHit(n) + stBody(stCircle(n), ST.ink, ST.ink)) };
SHAPE.history = { size: () => ({ w: 24, h: 24 }), out: stCircle, inset: stCircleIn,
  draw: n => stNode(n, 'history', n.deep ? 'Deep history' : 'Shallow history', stBody(stCircle(n), ST.bg)
    + `<text x="${r2(n.x + n.w / 2)}" y="${r2(n.y + n.h / 2 + 4)}" text-anchor="middle" class="c-name" fill="${ST.ink}" style="font:600 11px var(--um-sans, sans-serif)">${n.deep ? 'H*' : 'H'}</text>`) };
SHAPE.terminate = { size: () => ({ w: 20, h: 20 }), out: (n, d = 0) => `M${r2(n.x - d)} ${r2(n.y - d)}H${r2(n.x + n.w + d)}V${r2(n.y + n.h + d)}H${r2(n.x - d)}Z`, inset: () => 0,
  draw: n => stNode(n, 'terminate', 'Terminate', stHit(n) + `<rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" class="n-mask" style="fill:transparent"/>`
    + `<path d="M${n.x} ${n.y}L${n.x + n.w} ${n.y + n.h}M${n.x + n.w} ${n.y}L${n.x} ${n.y + n.h}" class="n-body" fill="none" stroke="${ST.ink}" stroke-width="2"/>`) };

// a state's texts: stereotypes, its name on up to three lines, then its compartment's rows (n.rows: [text]; n.collapsed holds
// 'activities' to hide it; n.cap: at most that many, then "+k more"), and the decomposition indicator's strip (n.composite)
function stParts(n) {
  const st = ST_ARR(n.stereotypes).filter(ST_HAS).map(t => `«${t}»`), ls = flowWrap(n.label, ST.name, ST.nmax, 3);
  const all = ST_ARR(n.acts), shown = ST_ARR(n.collapsed).includes('activities') ? null : all, cap = Number.isFinite(n.cap) ? Math.max(0, Math.floor(n.cap)) : Infinity;
  // each row a line per break its author put in (an entry, an internal transition: F2's Shift+Enter), the compartment grown
  // for them, so a break is never drawn as a space (audit 26); more: the "+k more" row's line
  const rows = (shown ? [...shown.slice(0, cap), ...(shown.length > cap ? [`+${shown.length - cap} more`] : [])] : []).flatMap((r, j) => brLines(r).map(t => ({ t, more: j >= cap })));
  const head = 2 * ST.padY + st.length * ST.sth + Math.max(1, ls.length) * ST.nlh, comp = rows.length ? 8 + rows.length * ST.rl : 0, dec = n.composite ? ST.dec : 0;
  const w = Math.ceil(Math.min(ST.maxW, Math.max(ST.minW, widest(st, t => textW(t, ST.st) + 2 * ST.padX), widest(ls, l => textW(l, ST.name) + 2 * ST.padX), widest(rows, r => textW(r.t, ST.row) + 2 * ST.padX))));
  return { st, ls, rows, head, comp, dec, w, h: Math.max(ST.minH, head + comp + dec) };
}
const ST_TL = 16; // a composite state's title line, the second and after
SHAPE.state = {
  size: n => { const p = stParts(n); return { w: p.w, h: p.h }; },
  out: SHAPE.box.out, inset: SHAPE.box.inset,
  draw(n) {
    const p = stParts(n), { x, y, w, h } = n, cx = x + w / 2, max = w - 2 * ST.padX, text = (tx, ty, t, px, wt, fill, cls, more = '') => `<text x="${r2(tx)}" y="${r2(ty)}"${more} class="${cls}" fill="${fill}" style="font:${wt} ${px}px var(--um-sans, sans-serif)">${esc(fit(t, px, max))}</text>`;
    const hh = p.comp || p.dec ? p.head : h; let ty = y + (hh - p.st.length * ST.sth - Math.max(1, p.ls.length) * ST.nlh) / 2; const hd = [];
    p.st.forEach(t => { hd.push(text(cx, ty + 11, t, ST.st, 400, ST.line, 'c-st', ' text-anchor="middle"')); ty += ST.sth; });
    p.ls.forEach(l => { hd.push(text(cx, ty + 12, l, ST.name, 600, ST.ink, 'c-name', ` text-anchor="middle" data-o="${esc(n.id)}"`)); ty += ST.nlh; });
    const out = [stBody(SHAPE.box.out(n), ST.bg), `<g class="c-head" data-band="${r2(y)} ${r2(y + hh)}">${hd.join('')}</g>`];
    if (p.comp) { const top = y + p.head;
      out.push(`<g class="c-comp" data-comp="activities" data-band="${r2(top)} ${r2(top + p.comp)}"><path d="M${x} ${r2(top)}H${x + w}" class="n-det" stroke="${ST.line}"/>`
        + p.rows.map((r, j) => text(x + ST.padX, top + 4 + j * ST.rl + 11, r.t, ST.row, 400, r.more ? ST.line : ST.ink, r.more ? 'c-more' : 'c-row')).join('') + '</g>'); }
    // UML's decomposition indicator: two small rounded rectangles joined, at the bottom right
    if (p.dec) { const by = y + h - 9, bx = x + w - 27;
      out.push(`<g class="st-dec" fill="none" stroke="${ST.line}" stroke-width="1.2"><rect x="${r2(bx)}" y="${r2(by - 2.5)}" width="7" height="5" rx="2"/><rect x="${r2(bx + 12)}" y="${r2(by - 2.5)}" width="7" height="5" rx="2"/><path d="M${r2(bx + 7)} ${r2(by)}H${r2(bx + 12)}"/></g>`); }
    return stNode(n, 'state', `State ${n.label ?? ''}`, out.join(''));
  },
  // open: a rectangle with 10 px corners on the box's border, the name centred in the 24 px header room, a line under it
  // a title the author broke (a Mermaid <br>): a line each, the header room grown by stPic's head (audit 22)
  frame: f => { const ls = brLines(f.title ?? f.label ?? f.id), hd = (ls.length - 1) * ST_TL;
    return `<rect class="family-box" x="${f.x}" y="${f.y}" width="${f.w}" height="${f.h}" rx="10" stroke="var(--um-muted)"/>`
      + ls.map((l, i) => `<text class="family-title" x="${r2(f.x + f.w / 2)}" y="${r2(f.y + 16 + i * ST_TL)}" text-anchor="middle" fill="var(--um-text)" style="font:600 12px var(--um-sans, sans-serif)" data-t="ft" data-o="${esc(f.id)}">${esc(fit(l, 12, f.w - 24))}</text>`).join('')
      + `<path d="M${f.x} ${r2(f.y + 24 + hd)}H${f.x + f.w}" class="st-head" stroke="var(--um-muted)"/>`; },
};
// a region: no border (its box is there to select, drop into and outline), its name at its top left in 10 px, and the
// dashed divider before it (f.div: [x1, y1, x2, y2]) when it is not its state's first; a name the author broke a line each,
// 12 px apart, its room grown by its head (titleLh: src/uml/owners.js, audit 23)
SHAPE.region = { titleLh: 12,
  frame: f => `<rect class="family-box" x="${f.x}" y="${f.y}" width="${f.w}" height="${f.h}" stroke="transparent" style="fill-opacity:0"/>`
    + (f.div ? `<path d="M${r2(f.div[0])} ${r2(f.div[1])}L${r2(f.div[2])} ${r2(f.div[3])}" class="st-div" fill="none" stroke="var(--um-muted)" stroke-dasharray="6 4"/>` : '')
    + (t => ST_HAS(t) ? brLines(t).map((l, i) => `<text class="family-title" x="${r2(f.x + 8)}" y="${r2(f.y + 14 + i * 12)}" fill="var(--um-muted)" style="font:400 10px var(--um-sans, sans-serif)" data-t="ft" data-o="${esc(f.id)}">${esc(fit(l, 10, f.w - 16))}</text>`).join('') : '')(f.rname ?? f.label), // rname: its «stereotypes» and name (stPic)
};
for (const k of ['junction', 'history', 'terminate', 'state']) { const S = SHAPE[k]; S.face = n => [n.y, n.y + n.h]; S.ports = (n, side, j = 1) => portsOn(S, n, side, j); }

/* ---- the view read: its owners (§6.1, §8.2), its lines, and every element's words ---- */
const ST_LOOK = { boxTypes: ['uml.State'], qualify: false, members: ['uml.Region'], shape: x => (x.type === 'uml.Region' ? 'region' : 'state'), word: x => (x.type === 'uml.Region' ? 'Region' : 'Composite state') };
// every node by id, every member with its owner
function stIndex(model) {
  const N = new Map(), M = new Map();
  ST_ARR(model && model.nodes).forEach((n, i) => { if (!ST_OBJ(n) || typeof n.id !== 'string' || N.has(n.id)) return; N.set(n.id, { x: n, path: `nodes[${i}]` });
    ST_ARR(n.members).forEach((m, j) => { if (ST_OBJ(m) && typeof m.id === 'string' && !M.has(m.id)) M.set(m.id, { x: m, owner: n, path: `nodes[${i}].members[${j}]` }); }); });
  const kids = new Map();
  N.forEach(({ x }) => { if (x.parent != null && x.type !== 'uml.Comment') { let a = kids.get(x.parent); if (!a) kids.set(x.parent, a = []); a.push(x); } });
  // a state's substates in the model: those it owns, directly or through its regions
  const subsCache = new Map();
  const subs = id => {
    if (subsCache.has(id)) return subsCache.get(id);
    const r = [...(kids.get(id) || []), ...stMembers((N.get(id) || {}).x, 'uml.Region').flatMap(rg => kids.get(rg.id) || [])];
    subsCache.set(id, r);
    return r;
  };
  // place(s, r): region r's place among state s's regions, from 1, or 0; each state's read once (audit 81: an indexOf for every
  // region cost a state of n regions n * n)
  const rk = new Map(), place = (s, r) => { if (!ST_OBJ(s)) return 0; let m = rk.get(s);
    if (!m) { m = new Map(); stMembers(s, 'uml.Region').forEach((x, i) => { if (!m.has(x)) m.set(x, i + 1); }); rk.set(s, m); } return m.get(r) || 0; };
  // lazy cycle-safe Euler tour for O(1) stWithin(I, id, anc) queries
  let wReady = false, cycId, tinW, toutW, cycEnt, missEnt;
  const hasAny = id => M.has(id) || N.has(id);
  const parOf = id => { const r = M.get(id); return r ? r.owner.id : N.has(id) ? N.get(id).x.parent : undefined; };
  const ensureWithin = () => {
    if (wReady) return;
    wReady = true;
    cycId = new Map(); tinW = new Map(); toutW = new Map(); cycEnt = new Map(); missEnt = new Map();
    const allIds = [], stMap = new Map();
    for (const id of M.keys()) allIds.push(id);
    for (const id of N.keys()) if (!M.has(id)) allIds.push(id);
    let nextCyc = 0;
    for (let idx = 0; idx < allIds.length; idx++) {
      const id0 = allIds[idx];
      if (stMap.has(id0)) continue;
      const path = [];
      let p = id0;
      while (p != null && hasAny(p) && !stMap.has(p)) { stMap.set(p, 1); path.push(p); p = parOf(p); }
      if (p != null && stMap.get(p) === 1) { const cid = nextCyc++; for (let k = path.indexOf(p); k < path.length; k++) cycId.set(path[k], cid); }
      for (let k = 0; k < path.length; k++) stMap.set(path[k], 2);
    }
    const kidsW = new Map(), rootsW = [];
    for (let idx = 0; idx < allIds.length; idx++) {
      const u = allIds[idx];
      if (cycId.has(u)) continue;
      const p = parOf(u);
      if (p != null && hasAny(p) && !cycId.has(p)) { let a = kidsW.get(p); if (!a) kidsW.set(p, a = []); a.push(u); }
      else rootsW.push(u);
    }
    let tW = 0;
    const sN = [], sI = [];
    for (let ri = 0; ri < rootsW.length; ri++) {
      const r = rootsW[ri], p = parOf(r);
      const cEnt = p != null && hasAny(p) && cycId.has(p) ? cycId.get(p) : -1;
      const mEnt = p != null && !hasAny(p) ? p : null;
      sN.push(r); sI.push(-1);
      while (sN.length) {
        const k = sN.length - 1, u = sN[k], i = sI[k];
        if (i < 0) { tinW.set(u, ++tW); if (cEnt >= 0) cycEnt.set(u, cEnt); if (mEnt != null) missEnt.set(u, mEnt); sI[k] = 0; continue; }
        const ks = kidsW.get(u);
        if (ks && i < ks.length) { sI[k] = i + 1; sN.push(ks[i]); sI.push(-1); }
        else { toutW.set(u, tW); sN.pop(); sI.pop(); }
      }
    }
  };
  const within = (id, anc) => {
    if (id == null || anc == null) return false;
    if (id === anc) return true;
    if (!hasAny(id)) return false;
    ensureWithin();
    if (cycId.has(id)) return cycId.has(anc) && cycId.get(id) === cycId.get(anc);
    if (hasAny(anc)) {
      if (cycId.has(anc)) return cycEnt.get(id) === cycId.get(anc);
      return tinW.get(anc) <= tinW.get(id) && toutW.get(id) <= toutW.get(anc);
    }
    return missEnt.get(id) === anc;
  };
  // lazy cycle-safe binary lifting LCA over state/region containment for region-cross & fork-join
  let lcaReady = false, V = 0, LOG = 1, regIdx, nodeIdx, idAt, isReg, tPar, color, tinL, toutL, depthL, up2;
  const resolveStep = p => (p == null ? -1 : regIdx.has(p) ? regIdx.get(p) : nodeIdx.has(p) ? nodeIdx.get(p) : -1);
  const startStep = id => {
    const x = (N.get(id) || M.get(id) || {}).x;
    return x ? resolveStep(x.parent) : -1;
  };
  const ensureLca = () => {
    if (lcaReady) return;
    lcaReady = true;
    regIdx = new Map(); nodeIdx = new Map();
    const ids = [], regFlag = [];
    for (const [id, r] of M) if (r.x.type === 'uml.Region') { regIdx.set(id, ids.length); ids.push(id); regFlag.push(1); }
    for (const id of N.keys()) { nodeIdx.set(id, ids.length); ids.push(id); regFlag.push(0); }
    V = ids.length; idAt = ids; isReg = Uint8Array.from(regFlag);
    tPar = new Int32Array(V).fill(-1);
    color = new Uint8Array(V);
    for (const [id, u] of regIdx) {
      tPar[u] = nodeIdx.get(M.get(id).owner.id);
      if (nodeIdx.has(id)) { color[u] = 3; color[nodeIdx.get(id)] = 3; }
    }
    for (const [id, u] of nodeIdx) tPar[u] = resolveStep(N.get(id).x.parent);
    for (let u = 0; u < V; u++) {
      if (color[u]) continue;
      const path = [];
      let cur = u;
      while (cur >= 0 && !color[cur]) { color[cur] = 1; path.push(cur); cur = tPar[cur]; }
      const mark = cur >= 0 && (color[cur] === 1 || color[cur] === 3) ? 3 : 2;
      for (let k = 0; k < path.length; k++) color[path[k]] = mark;
    }
    const kidsL = new Array(V), rootsL = [];
    for (let u = 0; u < V; u++) {
      if (color[u] !== 2) continue;
      const p = tPar[u];
      if (p >= 0) (kidsL[p] ||= []).push(u);
      else rootsL.push(u);
    }
    tinL = new Int32Array(V); toutL = new Int32Array(V); depthL = new Int32Array(V);
    let tL = 0, maxD = 0;
    const sN = [], sI = [];
    for (let ri = 0; ri < rootsL.length; ri++) {
      const r = rootsL[ri];
      depthL[r] = 0; sN.push(r); sI.push(-1);
      while (sN.length) {
        const k = sN.length - 1, u = sN[k], i = sI[k];
        if (i < 0) { tinL[u] = ++tL; if (depthL[u] > maxD) maxD = depthL[u]; sI[k] = 0; continue; }
        const ks = kidsL[u];
        if (ks && i < ks.length) { sI[k] = i + 1; const c = ks[i]; depthL[c] = depthL[u] + 1; sN.push(c); sI.push(-1); }
        else { toutL[u] = tL; sN.pop(); sI.pop(); }
      }
    }
    LOG = Math.max(1, Math.ceil(Math.log2(maxD + 2)));
    up2 = new Int32Array(LOG * V).fill(-1);
    for (let u = 0; u < V; u++) if (color[u] === 2) up2[u] = tPar[u];
    for (let k = 1; k < LOG; k++) {
      const pOff = (k - 1) * V, cOff = k * V;
      for (let u = 0; u < V; u++) { const m = up2[pOff + u]; if (m >= 0) up2[cOff + u] = up2[pOff + m]; }
    }
  };
  const liftL = (u, d) => { for (let k = 0; d > 0 && u >= 0; k++, d >>>= 1) if (d & 1) u = up2[k * V + u]; return u; };
  const lcaPair = (u, v) => {
    if ((tinL[u] <= tinL[v] && toutL[v] <= toutL[u]) || (tinL[v] <= tinL[u] && toutL[u] <= toutL[v])) return null;
    let a = u, b = v;
    if (depthL[a] > depthL[b]) a = liftL(a, depthL[a] - depthL[b]);
    else if (depthL[b] > depthL[a]) b = liftL(b, depthL[b] - depthL[a]);
    for (let k = LOG - 1; k >= 0; k--) { const pa = up2[k * V + a], pb = up2[k * V + b]; if (pa !== pb) { a = pa; b = pb; } }
    const s = up2[a];
    return s >= 0 && isReg[a] && isReg[b] ? [s, a, b] : null;
  };
  const regionCross = (fromId, toId, fallback) => {
    ensureLca();
    const u = startStep(fromId), v = startStep(toId);
    if (u < 0 || v < 0 || u === v) return null;
    if (color[u] !== 2 || color[v] !== 2) return fallback(fromId, toId);
    const r = lcaPair(u, v);
    return r ? [idAt[r[0]], idAt[r[1]], idAt[r[2]]] : null;
  };
  const forkJoinOk = (farIds, fallback) => {
    if (farIds.length < 2) return false;
    ensureLca();
    const us = new Array(farIds.length);
    for (let j = 0; j < farIds.length; j++) { const u = startStep(farIds[j]); if (u < 0) return false; us[j] = u; }
    for (let j = 0; j < us.length; j++) if (color[us[j]] !== 2) return fallback(farIds);
    if (us[0] === us[1]) return false;
    const r0 = lcaPair(us[0], us[1]);
    if (!r0) return false;
    const sIdx = r0[0], targetDep = depthL[sIdx] + 1, used = new Set([r0[1], r0[2]]);
    for (let j = 2; j < us.length; j++) {
      const u = us[j];
      if (!(tinL[sIdx] < tinL[u] && toutL[u] <= toutL[sIdx])) return false;
      const c = liftL(u, depthL[u] - targetDep);
      if (!isReg[c] || used.has(c)) return false;
      used.add(c);
    }
    return true;
  };
  return { N, M, kids, subs, place, within, regionCross, forkJoinOk };
}
// an element's owner (a region's is its state), and whether id is anc or lies under it
const stUp = (I, id) => { const r = I.M.get(id); return r ? r.owner.id : (I.N.get(id) || { x: {} }).x.parent; };
const stWithin = (I, id, anc) => I.within(id, anc);
// the words of an element as its accessible name says them: "Initial pseudostate", "Final state", "Placed"
const stWord = x => (x.type === 'uml.Pseudostate' ? (ST_OWN(ST_KIND_WORD, stKind(x)) || 'Pseudostate') + (ST_HAS(x.label) ? ' ' + x.label : '') : x.type === 'uml.FinalState' ? 'Final state' + (ST_HAS(x.label) ? ' ' + x.label : '')
  // a kind outside the state machine's (a class, an element of no type) in words, as the use case view names one: "Class Order",
  // "Element Plain" (audit 28)
  : ST_OWN_KINDS.includes(x.type) ? stName(x) : `${snKindName(x.type)} ${stName(x)}`);
const ST_OWN_KINDS = ['uml.State', 'uml.Region', 'uml.Comment'];
// a state's activities as its compartment and its name say them
const stActs = x => ST_ACTS.filter(k => ST_HAS(ST_PROPS(x)[k])).map(k => [k, String(ST_PROPS(x)[k])]);
const stRows = x => [...stActs(x).map(([k, t]) => `${k} / ${t}`), ...stMembers(x, 'uml.InternalTransition').map(stPartsText)];
const stHasNestedCmt = ns => ST_ARR(ns).some(n => ST_OBJ(n) && n.type === 'uml.Comment' && n.parent != null);
const stStripCmt = ns => (stHasNestedCmt(ns) ? ns.map(n => (ST_OBJ(n) && n.type === 'uml.Comment' && n.parent != null ? { ...n, parent: undefined } : n)) : ns);
function stPic(model, view, ctx = null) {
  const picModel = ctx ? ctx.picModel : (ST_OBJ(model) && stHasNestedCmt(model.nodes) ? { ...model, nodes: stStripCmt(model.nodes) } : model);
  const picView = ST_OBJ(view) && stHasNestedCmt(view.nodes) ? { ...view, nodes: stStripCmt(view.nodes) } : view;
  const pic = ownersOn(picModel, picView, ST_LOOK, ctx ? ctx.getPicIdx() : null), I = ctx ? ctx.I : stIndex(model);
  const boxes = pic.boxes.map(b => { const x = pic.at.get(b.id);
    if (x.type === 'uml.Region') { const s = pic.at.get(b.parent), k = I.place(s, x); // s: none when ownersOn broke a cycle
      const st = stStereo(x); // its «stereotypes» before its name, drawn and said (audit 17)
      // the states the model after draws in it on the diff page, none when it draws no region; a region diff() drew back removed
      // counts what it held, as the model before's (audit 56)
      const n = pic.counted(b.id).length;
      return { ...b, rname: [...st.map(t => `«${t}»`), ...ST_HAS(x.label) ? [x.label] : []].join(' '),
        aria: `Region ${ST_HAS(x.label) ? x.label : k}${st.length ? ` (${st.join(', ')})` : ''} of ${s ? stName(s) : String(b.parent ?? '')}${n ? ', ' + stPlural(n, 'state') : ''}` }; }
    const k = brLines(b.title ?? b.label).length; // a title the author broke: a line each, the header room grown for them (audit 22)
    return { ...b, aria: stNodeName(x, pic, I, true), ...(k > 1 ? { head: (k - 1) * ST_TL } : {}) }; });
  return { ...pic, I, boxes };
}
// what a vertex lies in, as that box is said: an unnamed region by its place among its state's ("region 2 of Moving"), as the
// region's own name numbers it, never by its id (audit 55)
const stPlace = (up, I) => { const o = up.type === 'uml.Region' && !ST_HAS(up.label) && I.M.get(up.id), k = o ? I.place(o.owner, up) : 0;
  return k ? `region ${k} of ${stName(o.owner)}` : stName(up); };
// accessible names (§14): "State Placed, entry reserve the books, …, 1 internal transition"; "Composite state Fulfilling,
// 2 regions"; "Initial pseudostate in Parcel"; "Final state"
function stNodeName(x, pic, I, open) {
  if (x.type === 'uml.Comment') return 'Comment: ' + stName(x);
  const st = stStereo(x), why = st.length ? ` (${st.join(', ')})` : '', up = x.parent != null && pic.at.get(x.parent), within = up && !open && x.type !== 'uml.State' ? ` in ${stPlace(up, I)}` : '';
  if (x.type !== 'uml.State') return stWord(x) + why + within;
  // the model's live ones on the diff page (audit 55); a state only taken out of the view still counts, as the model after counts it (audit 56)
  const it = stMembers(x, 'uml.InternalTransition').filter(y => !isGone(y)).length, rs = stMembers(x, 'uml.Region').filter(y => !isGone(y)).length, subs = I.subs(x.id).filter(y => !isGone(y)).length;
  const parts = [...stActs(x).map(([k, t]) => `${k} ${t}`), ...(it ? [stPlural(it, 'internal transition')] : [])];
  if (!subs && !rs) return [`State ${stName(x)}${why}`, ...parts].join(', ');
  return [`Composite state ${stName(x)}${why}`, ...parts, rs ? stPlural(rs, 'region') : stPlural(subs, 'state'), ...(open ? [] : ['closed'])].join(', ');
}
// the lines drawn: those the view lists, or with no list the model's of this type's kinds, between two elements it shows; a
// line between an open composite state and a state it holds is left out (composite-inner: the router refuses it)
function stLines(model, view, pic, edgeMap = null) {
  let E = edgeMap;
  if (!E) { E = new Map(); ST_ARR(model && model.edges).forEach(e => { if (ST_OBJ(e) && typeof e.id === 'string' && !E.has(e.id)) E.set(e.id, e); }); }
  const shown = new Set(pic.ids);
  let list;
  if (Array.isArray(view.edges)) {
    list = [...new Set(view.edges.map(x => (typeof x === 'string' ? E.get(x) : x)))];
  } else if (edgeMap && edgeMap._byEnd) {
    const hit = [], seenIdx = new Set();
    for (const id of shown) {
      const ps = edgeMap._byEnd.get(id);
      if (!ps) continue;
      for (const p of ps) if (shown.has(p[0].from) && shown.has(p[0].to) && !seenIdx.has(p[1])) { seenIdx.add(p[1]); hit.push(p); }
    }
    hit.sort((a, b) => a[1] - b[1]);
    list = hit.map(([e]) => e);
  } else {
    list = [...E.values()];
  }
  return list.filter(e => ST_OBJ(e) && typeof e.id === 'string' && ST_LINES.includes(e.type) && shown.has(e.from) && shown.has(e.to)
    && ![[e.from, e.to], [e.to, e.from]].some(([b, x]) => b !== x && pic.open.has(b) && pic.under(x, b)));
}
const stLineLabel = e => (e.type === 'uml.Transition' ? [...stStereo(e).map(t => `«${t}»`), stPartsText(e)].filter(ST_HAS).join(' ') : stStereo(e).map(t => `«${t}»`).join(' '));
// "Transition from Capturing payment to itself: capture failed [attempts < 3] / count the attempt"
function stLineName(e, pic) {
  const nm = id => stWord(pic.at.get(id)), said = stLineLabel(e), word = e.type === 'uml.CommentLink' ? 'Comment link' : 'Transition';
  return `${word} from ${nm(e.from)} to ${e.from === e.to ? 'itself' : nm(e.to)}${said ? ': ' + said : ''}`;
}
// reading order (§14): readingOrder (a box, then what it holds, depth first), the top initial pseudostates first; then the lines
function stOrder(pic, lines) {
  const ids = readingOrder(pic), first = ids.filter(id => pic.owner(id) == null && stKind(pic.at.get(id)) === 'initial'), firstSet = new Set(first);
  return [...first, ...ids.filter(id => !firstSet.has(id)), ...lines.map(e => e.id)];
}

/* ---- the legend: each line kind drawn, then each glyph ---- */
const stLegendItem = (svg, name, says) => `<span class="lgi" title="${esc(name + ' — ' + says)}"><svg class="lgs" viewBox="0 0 28 16" aria-hidden="true">${svg}</svg><b>${esc(name)}</b><span>${esc(says)}</span></span>`;
const ST_LEGEND = [
  ['uml.Transition', 'Transition', 'trigger [guard] / effect: from one state to the next', '<g stroke="var(--um-muted)" stroke-width="1.4" stroke-linejoin="round" fill="none"><path d="M2 8H26"/><path d="M17 4L26 8L17 12"/></g>'],
  ['uml.CommentLink', 'Comment link', 'what a comment is about', '<path d="M2 8H26" stroke="var(--um-muted)" stroke-width="1.4" stroke-dasharray="3 2"/>'],
  ['initial', 'Initial', 'where a region starts', '<circle cx="14" cy="8" r="5" fill="var(--um-text)"/>'],
  ['final', 'Final state', 'where a region ends', '<circle cx="14" cy="8" r="6" fill="none" stroke="var(--um-muted)" stroke-width="1.2"/><circle cx="14" cy="8" r="3.5" fill="var(--um-text)"/>'],
  ['diamond', 'Choice', 'one exit, by the guards', '<path d="M14 2L20 8L14 14L8 8Z" fill="none" stroke="var(--um-muted)" stroke-width="1.2"/>'],
  ['junction', 'Junction', 'transitions joined or split', '<circle cx="14" cy="8" r="3.5" fill="var(--um-text)"/>'],
  ['bar', 'Fork or join', 'into or out of regions at once', '<rect x="12.5" y="1" width="3" height="14" fill="var(--um-text)"/>'],
  ['history', 'History', 'H back to the last substate, H* at any depth', '<circle cx="14" cy="8" r="6.5" fill="none" stroke="var(--um-muted)" stroke-width="1.2"/><text x="14" y="11" text-anchor="middle" fill="var(--um-text)" style="font:600 8px var(--um-sans, sans-serif)">H</text>'],
  ['terminate', 'Terminate', 'the machine stops', '<path d="M9 3L19 13M19 3L9 13" stroke="var(--um-text)" stroke-width="1.6"/>'],
];
const stLegend = (nodes, edges) => { const has = new Set([...edges.map(e => e.type), ...nodes.map(n => n.shape)]); return ST_LEGEND.filter(([k]) => has.has(k)).map(([, name, says, svg]) => stLegendItem(svg, name, says)); };

/* ---- the view laid out (§10.1) ---- */
// after the layout, on a copy (§2.4): each state's regions stretched across it when they are stacked on one axis, and a
// dashed divider in the gap before each but the first; regions that part on both axes (a line between them ranked one
// before the other, region-cross) get a divider across the two only where they part on one
function stRegions(g, pic) {
  const by = new Map([...(g.nodes || []), ...(g.families || [])].map(f => [f.id, f])), regByParent = new Map(), out = new Map();
  for (const r of pic.boxes) if (r.parent != null && pic.at.get(r.id).type === 'uml.Region') { let a = regByParent.get(r.parent); if (!a) regByParent.set(r.parent, a = []); a.push(r); }
  for (const b of pic.boxes) {
    if (pic.at.get(b.id).type !== 'uml.State') continue;
    const S = by.get(b.id), raw = regByParent.get(b.id);
    if (!S || !raw || raw.length < 2) continue;
    const rs = raw.map(r => by.get(r.id)).filter(Boolean);
    if (rs.length < 2) continue;
    const parts = (a, c, v) => (v ? c.y >= a.y + a.h : c.x >= a.x + a.w), meets = (a, c, v) => (v ? a.x < c.x + c.w && c.x < a.x + a.w : a.y < c.y + c.h && c.y < a.y + a.h);
    const along = v => { const s = rs.slice().sort((a, c) => (v ? a.y - c.y || a.x - c.x : a.x - c.x || a.y - c.y)); return s.slice(1).every((c, i) => parts(s[i], c, v) && meets(s[i], c, v)) ? s : null; };
    // a substate the state holds directly (region-mixed) stays beside its regions: none is stretched over it
    const own = (pic.I.kids.get(b.id) || []).map(k => by.get(k.id)).filter(Boolean), over = (r, v) => own.some(k => v ? k.y < r.y + r.h && r.y < k.y + k.h : k.x < r.x + r.w && r.x < k.x + k.w);
    const V = along(true), H = !V && along(false), s = (V || H) && !(V || H).some(r => over(r, !!V)) ? V || H : null;
    if (s) s.forEach((r, i) => { const p = s[i - 1], mid = p && (V ? (p.y + p.h + r.y) / 2 : (p.x + p.w + r.x) / 2);
      out.set(r.id, { ...r, ...(V ? { x: S.x + 6, w: S.w - 12 } : { y: S.y + 30, h: S.h - 36 }), ...(p ? { div: V ? [S.x, mid, S.x + S.w, mid] : [mid, S.y + 24, mid, S.y + S.h] } : {}) }); });
    else rs.slice().sort((a, c) => a.y - c.y || a.x - c.x).forEach((r, i, l) => { const p = l[i - 1]; if (!p) return;
      const v = parts(p, r, true) && meets(p, r, true), h = parts(p, r, false) && meets(p, r, false); if (!v && !h) return;
      const m = v ? (p.y + p.h + r.y) / 2 : (p.x + p.w + r.x) / 2;
      out.set(r.id, { ...r, div: v ? [Math.min(p.x, r.x), m, Math.max(p.x + p.w, r.x + r.w), m] : [m, Math.min(p.y, r.y), m, Math.max(p.y + p.h, r.y + r.h)] }); });
  }
  return out.size ? (g.families || []).map(f => out.get(f.id) || f) : g.families;
}
function stGeo({ model, view, pos, memo }) {
  const pic = stPic(model, view), I = pic.I, lines = stLines(model, view, pic), down = view.direction === 'down', present = ST_OBJ(view.present) ? view.present : {};
  const P = id => (ST_OWN(pos, id) || [0, 0]), bars = new Set(), busy = new Map();
  lines.forEach(e => { if (e.type !== 'uml.Transition') return; [['out', e.from], ['in', e.to]].forEach(([w, id]) => { const b = busy.get(id) || { in: 0, out: 0 }; b[w]++; busy.set(id, b); }); });
  const nodes = pic.ids.filter(id => !pic.open.has(id)).map(id => { const x = pic.at.get(id), st = stStereo(x), pv = ST_OWN(present, id), pr = ST_OBJ(pv) ? pv : {};
    let look;
    if (x.type === 'uml.State') look = { shape: 'state', label: stName(x), stereotypes: st, acts: stRows(x), collapsed: ST_ARR(pr.collapsed), ...(Number.isFinite(pr.rows) ? { cap: pr.rows } : {}), composite: I.subs(id).length > 0 || stMembers(x, 'uml.Region').length > 0 };
    else if (x.type === 'uml.Pseudostate') { const k = stKind(x); look = { shape: k ? ST_KIND_SHAPE[k] : 'junction', label: '' };
      if (look.shape === 'bar') { const b = busy.get(id) || { in: 0, out: 0 }; bars.add(id); Object.assign(look, { busy: Math.max(b.in, b.out), down }); }
      if (k === 'deepHistory') look.deep = true; }
    else if (x.type === 'uml.FinalState') look = { shape: 'final', label: '' };
    else if (x.type === 'uml.Comment') look = { shape: 'note', label: stName(x) };
    else look = { shape: 'classifier', label: stName(x), stereotypes: st, compartments: [], ariaOwn: stNodeName(x, pic, I, false) }; // named as describe() names it, not by the type it is drawn as (audit 28)
    const d = { id, type: x.type || 'uml.State', kind: 'file', ...look, aria: stNodeName(x, pic, I, false), col: P(id)[0], row: P(id)[1] };
    return { ...d, ...SHAPE[d.shape].size(d) }; });
  const edges = lines.map(e => { const label = stLineLabel(e), T = e.type === 'uml.Transition';
    return { id: e.id, _id: e.id, type: e.type, from: e.from, to: e.to, label: label || undefined, end: T ? { from: 'none', to: 'open' } : { from: 'none', to: 'none', dashed: true }, aria: stLineName(e, pic),
      ...(T ? { cut: 280 } : {}), ...(bars.has(e.from) ? { fromSide: 'right' } : {}), ...(bars.has(e.to) ? { toSide: 'left' } : {}), // a bar's long sides, in the layout's own axes
      ...(ST_OBJ(e.style) || typeof e.style === 'string' ? { style: e.style } : {}) }; });
  // the columns are not spread by the widest label as a class view's are (class.js typeGeo): with transitions cut at 280 px
  // that made 10-state-machine.json 6,700 px wide; a label with no room between two boxes is left to its tooltip and name.
  // Gaps of 48 and 40 px: the router's grid is the picture's area, and on 50 states three composites deep they route a fifth
  // faster than 64 and 56 (P1), with fewer crossings and every label drawn in 10-state-machine.json laid out right
  // endSides: a transition that still crosses another has an end tried on each other side of its state (layered.js, audit 81:
  // laid out down, a loop back into the first state crossed its side exit)
  const g = layoutTyped({ nodes, edges, ...(pic.boxes.length ? { containers: pic.boxes } : {}), direction: down ? 'down' : 'right',
    gap: 48, rgap: 40, repair: false, reroute: false, nest: true, endSides: true, drawn: (ns, fs) => stRegions({ nodes: ns, families: fs }, pic) }, memo);
  const families = stRegions(g, pic);
  // a slot on each node and box: src/typed/edit.js hands the add hook its `at`, with the ids selected (sel), only where the
  // geometry has slots; the Region entry reads the state selected there. No default gesture of this type reads a slot
  const slots = [...g.nodes, ...(families || [])].map(n => ({ after: n.id, parent: null, x: n.x + n.w / 2, y: n.y + n.h / 2 }));
  return { ...g, families, slots, legend: stLegend(g.nodes, g.edges), order: stOrder(pic, lines) }; // a new object: what layoutTyped returned is never edited (§2.4)
}

// connect: a comment link through commentConnect (src/uml/class.js), as the activity view's (audit 46); a transition added
// through stGuard, refused when it brings an error (into an initial pseudostate, out of a final state, onto a region), as the
// activity's acGuard and the timing view's tmGuard refuse theirs (audit 48)
function stConnect(model, view, from, to, at, line) {
  if (!ST_OBJ(line) || line.type === 'uml.CommentLink') return commentConnect(model, view, from, to, line);
  if (!ST_OBJ(view) || typeof line.type !== 'string') return null;
  return stGuard(model, view, [{ op: 'add', element: { id: stFresh(model, 'transition'), type: line.type, from, to, ...(ST_OBJ(line.props) ? { props: copyOf(line.props) } : {}) }, view: view.id }]);
}

/* ---- validators (§10.2). Each problem: { level, rule, path, message, ids } ---- */
const ST_RULES = {
  'transition-ends': 'a transition joins states, pseudostates or final states, never a region, a comment or a line',
  'owner-kinds': 'a substate\'s or pseudostate\'s owner is a state or a region of one; a region is a member of a state',
  'initial-one': 'a region, a state with no regions, or the top has at most one initial pseudostate',
  'initial-out': 'an initial pseudostate has no incoming transition and one outgoing, with no trigger or guard',
  'final-out': 'a final state and a terminate pseudostate have no outgoing transition',
  'final-kind': 'a final state has no regions, no entry, do or exit, and no internal transitions',
  'choice-guards': 'each transition out of a choice has a guard, and at most one is else',
  'fork-join': 'a fork has one incoming transition and two or more outgoing into different regions of one state; a join the reverse; none with a trigger or a guard',
  'history-owner': 'a history pseudostate\'s owner is a state or a region',
  'history-one': 'a region or a state has at most one shallow and one deep history, and a history at most one outgoing transition',
  'composite-entry': 'a transition onto a composite state\'s border finds an initial pseudostate in each of its regions',
  'reserved-trigger': 'no internal transition\'s trigger is entry, do or exit',
  'region-mixed': 'a state does not hold both regions and direct substates',
  'region-cross': 'no transition joins the contents of two regions of one state',
  'composite-inner': 'a transition between a composite state and a state it holds (a local transition) is not drawn',
  'internal-trigger': 'an internal transition has a trigger',
  'pseudo-kind': 'a pseudostate\'s kind is one of initial, choice, junction, fork, join, shallowHistory, deepHistory, terminate',
  'label-syntax': 'a transition\'s trigger, guard and effect print as text that reads back as them',
  'comment-link': 'a comment link has a comment at one end',
};
function stValidateParts(I, helpers, ts) {
  const { N, M } = I, { el, q, ty, vertex, kind, ups } = helpers;
  const baseProbs = [], flexComments = [], flexCommentsById = new Map();
  const say = (level, rule, path, ids, msg) => baseProbs.push({ level, rule, path, ids: ids.filter(x => x != null), message: `${rule}: ${msg}` });
  const ins = new Map(), outs = new Map(), add = (m, id, x) => { let a = m.get(id); if (!a) m.set(id, a = []); a.push(x); };
  ts.forEach(([e, path]) => { add(outs, e.from, [e, path]); add(ins, e.to, [e, path]);
    const bad = [e.from, e.to].filter(id => !vertex(id));
    if (bad.length) say('error', 'transition-ends', path, [e.id, ...bad], `${e.id} ends on ${bad.map(id => `${q(id)}${el(id) ? `, ${aKind(ST_TYPE, el(id))}` : ', which is no element'}`).join(' and ')}: a transition joins states, pseudostates or final states`);
    if (printTransition(ST_PROPS(e)) == null) say('warning', 'label-syntax', `${path}.props`, [e.id], `${e.id}'s parts do not read back as "${transitionText(ST_PROPS(e))}": edit them in the properties panel`); });
  const has = (e, k) => ST_HAS(ST_PROPS(e)[k]), list = es => es.map(([e]) => e.id).join(', ');
  const inits = new Map(), hist = new Map();
  N.forEach(({ x, path }, id) => {
    if (ST_VERTEX.includes(x.type) && x.parent != null) { const r = M.get(x.parent), p = N.get(x.parent);
      if (!(r && r.x.type === 'uml.Region' && r.owner.type === 'uml.State') && !(p && p.x.type === 'uml.State')) say('error', 'owner-kinds', `${path}.parent`, [id, x.parent], `${q(id)} is owned by ${q(x.parent)}, which is not a state or a region of one`); }
    if (x.type === 'uml.Comment' && x.parent != null) { const r = M.get(x.parent), p = N.get(x.parent);
      const prob = { level: 'error', rule: 'owner-kinds', path: `${path}.parent`, ids: [id, x.parent].filter(v => v != null), message: `owner-kinds: ${q(id)} is a comment and has no owner: a comment is not nested in a state or region` };
      if ((r && r.x.type === 'uml.Region') || (p && ST_VERTEX.includes(p.x.type))) baseProbs.push(prob);
      else {
        const isExtPkg = !r && !!p && ['uml.Package', 'uml.Profile', 'sysml.Requirement'].includes(p.x.type);
        const item = { id, pid: x.parent, isExtPkg, prob };
        flexComments.push(item);
        flexCommentsById.set(id, item);
      }
    }
    ST_ARR(x.members).forEach((m, j) => { if (ST_OBJ(m) && m.type === 'uml.Region' && x.type !== 'uml.State') say('error', 'owner-kinds', `${path}.members[${j}]`, [id, m.id], `region ${m.id} is a member of ${q(id)}, which is not a state`); });
    const i = ins.get(id) || [], o = outs.get(id) || [], ids = es => [id, ...es.map(([e]) => e.id)];
    if (x.type === 'uml.FinalState') {
      if (o.length) say('error', 'final-out', path, ids(o), `${q(id)} has ${stPlural(o.length, 'outgoing transition')} (${list(o)}); a final state has none`);
      const bad = [...stMembers(x, 'uml.Region'), ...stMembers(x, 'uml.InternalTransition')], acts = stActs(x).map(([k]) => k);
      if (bad.length || acts.length) say('error', 'final-kind', path, [id, ...bad.map(m => m.id)], `${q(id)} has ${[...(bad.length ? [stPlural(bad.length, 'region or internal transition')] : []), ...acts].join(', ')}; a final state has none`); }
    if (x.type === 'uml.State') { const rs = stMembers(x, 'uml.Region'), direct = I.kids.get(id) || [];
      if (rs.length && direct.length) say('warning', 'region-mixed', path, [id, ...direct.map(d => d.id)], `${q(id)} holds regions and also ${direct.map(d => q(d.id)).join(', ')} directly`);
      ST_ARR(x.members).forEach((m, j) => { if (!ST_OBJ(m) || m.type !== 'uml.InternalTransition') return; const t = ST_PROPS(m).trigger, mp = `${path}.members[${j}]`;
        if (ST_ACTS.includes(String(t ?? '').trim())) say('error', 'reserved-trigger', `${mp}.props.trigger`, [id, m.id], `internal transition ${m.id} of ${q(id)} has the trigger "${String(t).trim()}", which names the state's ${String(t).trim()} activity`);
        else if (!ST_HAS(t)) say('warning', 'internal-trigger', mp, [id, m.id], `internal transition ${m.id} of ${q(id)} has no trigger`);
        if (printTransition(ST_PROPS(m)) == null) say('warning', 'label-syntax', `${mp}.props`, [m.id], `internal transition ${m.id}'s parts do not read back as "${transitionText(ST_PROPS(m))}"`); }); }
    if (x.type !== 'uml.Pseudostate') return;
    const k = stKind(x), where = x.parent ?? null;
    if (!k) say('warning', 'pseudo-kind', `${path}.props.kind`, [id], `${q(id)}'s kind is ${jsonText(ST_PROPS(x).kind ?? null)}, not one of ${ST_KINDS.join(', ')}; drawn as a junction`);
    const guarded = es => es.filter(([e]) => has(e, 'trigger') || has(e, 'guard'));
    if (k === 'initial') { add(inits, where, id);
      if (i.length) say('error', 'initial-out', path, ids(i), `${q(id)} has ${stPlural(i.length, 'incoming transition')} (${list(i)}); it may have none`);
      if (o.length > 1) say('error', 'initial-out', path, ids(o), `${q(id)} has ${o.length} outgoing transitions (${list(o)}); it may have one`);
      if (guarded(o).length) say('error', 'initial-out', path, ids(guarded(o)), `the transition out of ${q(id)} (${list(guarded(o))}) has a trigger or a guard`);
      if (!o.length) say('warning', 'initial-out', path, [id], `${q(id)} has no outgoing transition yet`); }
    if (k === 'terminate' && o.length) say('error', 'final-out', path, ids(o), `${q(id)} has ${stPlural(o.length, 'outgoing transition')} (${list(o)}); a terminate pseudostate has none`);
    if (k === 'choice') { const g = ([e]) => String(ST_PROPS(e).guard ?? '').trim(), bare = o.filter(t => !g(t)), elses = o.filter(t => g(t) === 'else');
      if (bare.length) say('warning', 'choice-guards', path, ids(bare), `${stPlural(bare.length, 'transition')} out of ${q(id)} ${bare.length === 1 ? 'has' : 'have'} no guard (${list(bare)})`);
      if (elses.length > 1) say('warning', 'choice-guards', path, ids(elses), `${q(id)} has ${elses.length} exits guarded else (${list(elses)}); at most one may be`); }
    if (k === 'fork' || k === 'join') { const [one, many, w1, w2] = k === 'fork' ? [i, o, 'incoming', 'outgoing'] : [o, i, 'outgoing', 'incoming'];
      if (one.length > 1) say('error', 'fork-join', path, ids(one), `${q(id)} has ${one.length} ${w1} transitions (${list(one)}); it may have one`);
      if (guarded(many).length) say('error', 'fork-join', path, ids(guarded(many)), `the transitions ${k === 'fork' ? 'out of' : 'into'} ${q(id)} (${list(guarded(many))}) have a trigger or a guard`);
      if (many.length < 2) say('warning', 'fork-join', path, ids(many), `${q(id)} has ${stPlural(many.length, w2 + ' transition')}; it wants two or more`);
      else {
        const far = many.map(([e]) => (k === 'fork' ? e.to : e.from));
        const ok = I.forkJoinOk(far, fs => {
          const maps = fs.map(f => new Map(ups(f).filter(([, r]) => r).map(([s, r]) => [s, r])));
          return [...maps[0].keys()].some(s => maps.every(m => m.has(s)) && new Set(maps.map(m => m.get(s))).size === fs.length);
        });
        if (!ok) say('error', 'fork-join', path, [id, ...far], `the ${k === 'fork' ? 'targets' : 'sources'} of ${q(id)} (${far.map(q).join(', ')}) do not lie in different regions of one state`); } }
    if (k === 'shallowHistory' || k === 'deepHistory') { add(hist, JSON.stringify([where, k]), id);
      if (where == null) say('error', 'history-owner', path, [id], `${q(id)} is at the top; a history is owned by a state or a region`);
      if (o.length > 1) say('error', 'history-one', path, ids(o), `${q(id)} has ${o.length} outgoing transitions (${list(o)}); a history has one default at most`); }
  });
  inits.forEach((ids, where) => { if (ids.length > 1) say('error', 'initial-one', N.has(ids[1]) ? N.get(ids[1]).path : 'nodes', [...ids, where], `${where == null ? 'the top' : q(where)} has ${ids.length} initial pseudostates (${ids.join(', ')})`); });
  hist.forEach((ids, k) => { if (ids.length > 1) { const [where, kind] = JSON.parse(k);
    say('error', 'history-one', N.get(ids[1]).path, [...ids, where], `${where == null ? 'the top' : q(where)} has ${ids.length} ${ST_KIND_WORD[kind].toLowerCase()} pseudostates (${ids.join(', ')})`); } });
  const noneMemo = new Map(), noneIn = (toId, toX) => {
    if (noneMemo.has(toId)) return noneMemo.get(toId);
    const rs = stMembers(toX, 'uml.Region'), places = rs.length ? rs.map(r => r.id) : [toId];
    const res = [rs.length > 0, places.filter(p => !(I.kids.get(p) || []).some(c => kind(c.id) === 'initial'))];
    noneMemo.set(toId, res);
    return res;
  };
  const crossFallback = (fromId, toId) => {
    const a = new Map(ups(fromId).filter(([, r]) => r)), b = new Map(ups(toId).filter(([, r]) => r)), s = [...a.keys()].find(k => b.has(k) && a.get(k) !== b.get(k));
    return s != null ? [s, a.get(s), b.get(s)] : null;
  };
  ts.forEach(([e, path]) => {
    const to = N.get(e.to); if (to && to.x.type === 'uml.State' && I.subs(e.to).length) {
      const [hasRs, none] = noneIn(e.to, to.x);
      if (none.length) say('warning', 'composite-entry', path, [e.id, e.to, ...(hasRs ? none : [])], `${e.id} ends on ${q(e.to)}'s border, and ${hasRs ? `${none.map(q).join(', ')} ${none.length === 1 ? 'has' : 'have'}` : 'it has'} no initial pseudostate`); }
    const cross = I.regionCross(e.from, e.to, crossFallback);
    if (e.from !== e.to && (stWithin(I, e.from, e.to) || stWithin(I, e.to, e.from))) say('warning', 'composite-inner', path, [e.id, e.from, e.to], `${e.id} joins ${q(e.from)} and ${q(e.to)}, which one holds: it is not drawn`);
    if (cross) say('warning', 'region-cross', path, [e.id, cross[1], cross[2]], `${e.id} joins ${q(e.from)} in ${q(cross[1])} and ${q(e.to)} in ${q(cross[2])}, two regions of ${q(cross[0])}`);
  });
  return { baseProbs, flexComments, flexCommentsById };
}
function stBuild(model) {
  const mObj = ST_OBJ(model) ? model : {}, I = stIndex(mObj), { N, M } = I;
  const el = id => (N.get(id) || M.get(id) || {}).x, q = id => { const x = el(id); if (!x) return JSON.stringify(String(id)); if (x.type === 'uml.Region') return `region ${ST_HAS(x.label) ? JSON.stringify(String(x.label)) : x.id}`;
    return JSON.stringify(x.type === 'uml.State' ? stName(x) : (x.type === 'uml.Pseudostate' || x.type === 'uml.FinalState') && !ST_HAS(x.label) ? `${stWord(x)} ${id}`.trim() : stWord(x)); };
  const ty = id => (el(id) || {}).type, vertex = id => N.has(id) && ST_VERTEX.includes(ty(id)), kind = id => (N.has(id) && ty(id) === 'uml.Pseudostate' ? stKind(el(id)) : null);
  const ups = id => { const out2 = [], seen = new Set(); let p = (el(id) || {}).parent;
    while (p != null && !seen.has(p)) { seen.add(p); const r = M.get(p);
      if (r && r.x.type === 'uml.Region') { out2.push([r.owner.id, p]); p = r.owner.parent; } else if (N.has(p)) { out2.push([p, null]); p = N.get(p).x.parent; } else break; }
    return out2; };
  const helpers = { el, q, ty, vertex, kind, ups };
  const es = ST_ARR(model && model.edges), vs = ST_ARR(model && model.views);
  const modelTs = [], tids = new Set(), cids = new Set(), E = new Map(), stByEnd = new Map(), clByEnd = new Map(), modelCommentLinks = [], viewIdx = new Map();
  const addEnd = (m, id, pair) => { let a = m.get(id); if (!a) m.set(id, a = []); a.push(pair); };
  for (let i = 0; i < es.length; i++) {
    const e = es[i], isO = ST_OBJ(e);
    if (isO) cids.add(e.id); else cids.add(false);
    if (isO && typeof e.id === 'string' && !E.has(e.id)) {
      E.set(e.id, e);
      if (ST_LINES.includes(e.type)) {
        const pair = [e, i];
        addEnd(stByEnd, e.from, pair);
        if (e.to !== e.from) addEnd(stByEnd, e.to, pair);
      }
    }
    if (isO && e.type === 'uml.Transition') { tids.add(e.id); modelTs.push([e, `edges[${i}]`]); }
    if (isO && e.type === 'uml.CommentLink') {
      const pair = [e, `edges[${i}]`, i];
      modelCommentLinks.push([e, `edges[${i}]`]);
      addEnd(clByEnd, e.from, pair);
      if (e.to !== e.from) addEnd(clByEnd, e.to, pair);
    }
  }
  E._byEnd = stByEnd;
  for (let i = 0; i < vs.length; i++) {
    const v = vs[i];
    if (!viewIdx.has(v)) viewIdx.set(v, i);
  }
  const { baseProbs, flexComments, flexCommentsById } = stValidateParts(I, helpers, modelTs);
  const picModel = ST_OBJ(model) && stHasNestedCmt(model.nodes) ? { ...model, nodes: stStripCmt(model.nodes) } : model;
  let picIdx = null;
  const getPicIdx = () => (picIdx ||= ownIndex(picModel, ['uml.Region']));
  return { I, helpers, baseProbs, flexComments, flexCommentsById, modelTs, tids, cids, E, clByEnd, modelCommentLinks, viewIdx, picModel, getPicIdx };
}
const ST_CTX_SEEN = new WeakMap(), ST_NULL_VIEW = Symbol('null-view');
function stCtx(model, view) {
  if (!ST_OBJ(model)) return stBuild(model);
  const ns = Array.isArray(model.nodes) ? model.nodes : null, es = Array.isArray(model.edges) ? model.edges : null, vs = Array.isArray(model.views) ? model.views : null;
  const nn = ns ? ns.length : 0, en = es ? es.length : 0, vn = vs ? vs.length : 0;
  const n0 = nn ? ns[0] : undefined, nLast = nn ? ns[nn - 1] : undefined, e0 = en ? es[0] : undefined, eLast = en ? es[en - 1] : undefined;
  const vk = ST_OBJ(view) ? view : ST_NULL_VIEW, c = ST_CTX_SEEN.get(model);
  if (c && c.nodes === ns && c.edges === es && c.views === vs && c.nn === nn && c.en === en && c.vn === vn
    && c.n0 === n0 && c.nLast === nLast && c.e0 === e0 && c.eLast === eLast && !c.seen.has(vk)) {
    c.seen.add(vk); return c.ctx;
  }
  const ctx = stBuild(model);
  ST_CTX_SEEN.set(model, { nodes: ns, edges: es, views: vs, nn, en, vn, n0, nLast, e0, eLast, seen: new Set([vk]), ctx });
  return ctx;
}
function stProblems(model, view) {
  const ctx = stCtx(model, view), { ty, q } = ctx.helpers;
  const vi = ctx.viewIdx.get(view) ?? -1, isSM = vi >= 0 && view.diagram === 'uml.state-machine';
  const vEdges = ST_OBJ(view) ? ST_ARR(view.edges) : null;
  let inlineTs = null, inlineCLs = null;
  if (isSM && vEdges) {
    const seenT = new Set();
    for (let j = 0; j < vEdges.length; j++) {
      const e = vEdges[j];
      if (!ST_OBJ(e)) continue;
      if (e.type === 'uml.Transition' && !ctx.tids.has(e.id) && !seenT.has(e.id)) {
        seenT.add(e.id);
        (inlineTs ||= []).push([e, `views[${vi}].edges[${j}]`]);
      }
      if (!ctx.cids.has(e.id) && e.type === 'uml.CommentLink') (inlineCLs ||= []).push([e, `views[${vi}].edges[${j}]`]);
    }
  }
  const parts = inlineTs ? stValidateParts(ctx.I, ctx.helpers, [...ctx.modelTs, ...inlineTs]) : ctx;
  const out = [...parts.baseProbs];
  const shown = ST_OBJ(view) ? new Set([...ST_ARR(view.nodeIds), ...ST_ARR(view.nodes).filter(ST_OBJ).map(n => n.id)]) : null;
  if (!shown) {
    for (const f of parts.flexComments) if (!f.isExtPkg) out.push(f.prob);
  } else if (parts.flexCommentsById.size) {
    for (const id of shown) {
      const f = parts.flexCommentsById.get(id);
      if (f && (!f.isExtPkg || shown.has(f.pid))) out.push(f.prob);
    }
  }
  if (!ST_OBJ(view)) {
    if (ctx.modelCommentLinks.length) out.push(...commentLinkProblems(ctx.modelCommentLinks, ty, q));
    return out;
  }
  let hasCL = false;
  if (Array.isArray(view.edges)) {
    for (let j = 0; j < view.edges.length; j++) {
      const x = view.edges[j], e = typeof x === 'string' ? ctx.E.get(x) : x;
      if (ST_OBJ(e) && e.type === 'uml.CommentLink' && shown.has(e.from) && shown.has(e.to)) { hasCL = true; break; }
    }
  } else if (ctx.clByEnd.size) {
    for (const id of shown) {
      const ps = ctx.clByEnd.get(id);
      if (!ps) continue;
      for (const [e] of ps) if (shown.has(e.from) && shown.has(e.to)) { hasCL = true; break; }
      if (hasCL) break;
    }
  }
  if (hasCL) {
    const drawn = new Set(stLines(model, view, stPic(model, view, ctx), ctx.E).map(e => e.id));
    const clLines = [], seenCl = new Set();
    for (const id of shown) {
      const ps = ctx.clByEnd.get(id);
      if (!ps) continue;
      for (const p of ps) if (drawn.has(p[0].id) && !seenCl.has(p[2])) { seenCl.add(p[2]); clLines.push(p); }
    }
    clLines.sort((a, b) => a[2] - b[2]);
    const checkList = clLines.map(([e, path]) => [e, path]);
    if (inlineCLs) for (const p of inlineCLs) if (drawn.has(p[0].id)) checkList.push(p);
    if (checkList.length) out.push(...commentLinkProblems(checkList, ty, q));
  }
  return out;
}

/* ---- describe(): the view in sentences, starting at the top initial pseudostate, each element in reading order by its
   accessible name, then each transition ---- */
function stDescribe(model, viewId) {
  const v = ST_ARR(model && model.views).find(x => ST_OBJ(x) && x.id === viewId); if (!v) throw new Error(`umlimator: no view ${jsonText(viewId)}`);
  const pic = stPic(model, v), lines = stLines(model, v, pic), by = new Map(lines.map(e => [e.id, e])), box = new Map(pic.boxes.map(b => [b.id, b]));
  return [`${labelOr(v.title, v.id)}: a state machine diagram of ${stPlural(pic.ids.length, 'element')} and ${stPlural(lines.filter(e => e.type === 'uml.Transition').length, 'transition')}.`,
    ...stOrder(pic, lines).map(id => (by.has(id) ? stLineName(by.get(id), pic) : box.has(id) ? box.get(id).aria : stNodeName(pic.at.get(id), pic, pic.I, false)) + '.')].join('\n');
}

/* ---- editing (§10.3): each hook returns commands, { commands, say }, null for the default, or { error } ---- */
const stFresh = (model, base) => { const used = new Set(); usedIds(model, used);
  let k = 1; while (used.has(base + k)) k++; return base + k; };
// a hook's commands, or { error } when they bring an error the model did not have (notes/stage-3.md S5), as the activity's acGuard;
// a vertex put directly in a state with regions (region-mixed) too: it would sit beside them in no region
// also: warnings refused as errors are (ST_MOVED, for a move)
function stGuard(model, view, commands, also = []) { return stGuardOn(model, view, also)(commands); }
// the guard with the model's own problems read once, for many commands tried on one model (stOwners, audit 77)
function stGuardOn(model, view, also) {
  // the rules as the view sees them: the model's transitions and that view's own (audit 21)
  const key = p => p.rule + ' ' + p.ids.join(' '), errs = m => stProblems(m, ST_ARR(m.views).find(v => ST_OBJ(v) && view && v.id === view.id)).filter(p => p.level === 'error' || p.rule === 'region-mixed' || also.includes(p.rule));
  let was, mixed;
  return commands => {
    let now; try { now = apply(model, commands); } catch (e) { return { error: String(e.message) }; }
    // region-mixed is new only where a state gains a direct vertex: one moved out into a region lessens it (audit 15)
    if (!was) { const before = errs(model); was = new Set(before.map(key)); mixed = new Set(before.filter(p => p.rule === 'region-mixed').flatMap(p => p.ids.slice(1).map(d => p.ids[0] + ' ' + d))); }
    const bad = errs(now).find(p => (p.rule === 'region-mixed' ? p.ids.slice(1).some(d => !mixed.has(p.ids[0] + ' ' + d)) : !was.has(key(p))));
    return bad ? { error: bad.rule === 'region-mixed' ? `${bad.message}: put it in one of its regions` : bad.message } : commands; };
}
// add: a pseudostate with its entry's kind, in the state or region selected (a state's lone region); a region into the state selected
function stAdd(model, view, entry, label, at) {
  if (!ST_OBJ(entry)) return null;
  if (entry.type === 'uml.Pseudostate') { const k = ST_KINDS.includes(ST_PROPS(entry).kind) ? entry.props.kind : 'junction', I = stIndex(model);
    const o = ST_ARR(at && at.sel).map(id => (I.M.has(id) && I.M.get(id).x.type === 'uml.Region' ? id : (I.N.get(id) || {}).x?.type === 'uml.State' ? id : null)).find(x => x != null);
    const rs = o != null && I.N.has(o) ? stMembers(I.N.get(o).x, 'uml.Region') : [], parent = rs.length === 1 ? rs[0].id : o;
    return stGuard(model, view, [{ op: 'add', element: { id: stFresh(model, k.replace(/[A-Z]/g, c => '-' + c.toLowerCase())), type: 'uml.Pseudostate', ...(ST_HAS(label) ? { label: String(label) } : {}), ...(parent != null ? { parent } : {}), props: { kind: k } }, view: view.id }]); }
  if (entry.type !== 'uml.Region') return null;
  const s = ST_ARR(at && at.sel).map(id => ST_ARR(model.nodes).find(n => ST_OBJ(n) && n.id === id)).find(n => n && n.type === 'uml.State');
  if (!s) return { error: 'Select a state to add a region to' };
  // a state holding substates directly gets a first region for them, and the new one beside it (§3's implicit region made one)
  const kids = stMembers(s, 'uml.Region').length ? [] : stIndex(model).kids.get(s.id) || [], first = kids.length ? stFresh(model, `${s.id}.region`) : null;
  const id = stFresh({ model, first: { id: first } }, `${s.id}.region`);
  return stGuard(model, view, [...(first ? [{ op: 'add', element: { id: first, type: 'uml.Region' }, owner: s.id }, ...kids.map(k => ({ op: 'reparent', id: k.id, parent: first }))] : []),
    { op: 'add', element: { id, type: 'uml.Region', ...(ST_HAS(label) ? { label: String(label) } : {}) }, owner: s.id }]);
}
// the commands that give an element of `e`'s the parts `text` reads as, one set per part that changed (undefined clears one)
const stSetParts = (x, r) => ['trigger', 'guard', 'effect'].filter(k => (ST_PROPS(x)[k] ?? undefined) !== r[k]).map(k => ({ op: 'set', id: x.id, path: 'props.' + k, value: r[k] }));
// rename: F2 on a transition or internal transition parses its text (§7.2, audit 89 [8])
function stRename(model, view, id, text) {
  // the view's own transition too (audit 20, as flowOf since audit 19)
  const e = [...ST_ARR(view && view.edges), ...ST_ARR(model && model.edges)].find(x => ST_OBJ(x) && x.id === id);
  const m = (!e || e.type !== 'uml.Transition')
    && (stIndex(model).M.get(id)?.x || ST_ARR(view && view.nodes).flatMap(n => ST_OBJ(n) ? ST_ARR(n.members) : []).find(x => ST_OBJ(x) && x.id === id));
  const target = e && e.type === 'uml.Transition' ? e : m && m.type === 'uml.InternalTransition' ? m : null;
  if (!target) return null;
  if (printTransition(ST_PROPS(target)) == null) return { error: `${id}'s text does not read back: edit its trigger, guard and effect in the properties panel` };
  // the text F2 opens is the drawn label, its «stereotypes» first: they are not parts
  const pre = stStereo(target).map(t => `«${t}»`).join(' '), t = String(text ?? '').trimStart();
  const raw = pre && t.startsWith(pre) ? t.slice(pre.length) : t;
  const r = target === e ? parseTransition(raw) : parseTransition(raw, 'an internal transition is trigger [guard] / effect');
  if (r.error) return r;
  if (target === m && ST_ACTS.includes(r.trigger)) return { error: `${r.trigger} / … is the state's ${r.trigger} activity` };
  return stGuard(model, view, stSetParts(target, r));
}
// a compartment row typed on a state: `entry / …`, `do / …` and `exit / …` set that activity (a second one replaces the
// first, said); null for any other row, which is an internal transition or a region (member below). member: the row's id
// when it edits one, which then goes; a region's row is never one (null: member.edit names the region)
function stActivityRow(model, stateId, text, member) {
  const s = ST_ARR(model && model.nodes).find(n => ST_OBJ(n) && n.id === stateId), r = parseTransition(text);
  if (!s || s.type !== 'uml.State' || r.error || !ST_ACTS.includes(r.trigger)) return null;
  if (member != null && !stMembers(s, 'uml.InternalTransition').some(m => m.id === member)) return null;
  const k = r.trigger, was = ST_PROPS(s)[k];
  if (r.guard != null) return { error: `${k} / … is the state's ${k} activity: it takes no guard` };
  if (r.effect == null) return { error: `${k} / … is the state's ${k} activity: write it after the /` };
  const commands = [{ op: 'set', id: stateId, path: 'props.' + k, value: r.effect }, ...(member != null ? [{ op: 'delete', id: member }] : [])];
  return ST_HAS(was) && was !== r.effect ? { commands, say: `${k} / ${r.effect} replaces ${k} / ${was}` } : commands;
}
// the member rows (§10.3): an internal transition by its printed text; a region as `region <name>`
const stRegionRow = t => { const m = /^\s*region\b\s*(.*)$/s.exec(String(t ?? '')); return m ? m[1].trim() : null; };
const ST_MEMBER = {
  print: m => (m.type === 'uml.Region' ? `region ${m.label ?? ''}`.trim() : stPartsText(m)),
  // `region x / y` and `region x [y]` are internal transitions
  add(text) { const nm = stRegionRow(text); if (nm != null && !/[/[]/.test(nm)) return { type: 'uml.Region', label: nm || undefined, props: {} };
    const r = parseTransition(text, 'an internal transition is trigger [guard] / effect'); if (r.error) return r;
    if (ST_ACTS.includes(r.trigger)) return { error: `${r.trigger} / … is the state's ${r.trigger} activity: select the state and type it again` };
    return { type: 'uml.InternalTransition', props: Object.fromEntries(['trigger', 'guard', 'effect'].filter(k => r[k] != null).map(k => [k, r[k]])) }; },
  edit(m, text) {
    if (m.type === 'uml.Region') { const nm = stRegionRow(text) ?? String(text ?? '').trim(); return { commands: [{ op: 'set', id: m.id, path: 'label', value: nm || undefined }] }; }
    const r = parseTransition(text, 'an internal transition is trigger [guard] / effect'); if (r.error) return r;
    if (ST_ACTS.includes(r.trigger)) return { error: `${r.trigger} / … is the state's ${r.trigger} activity` };
    return { commands: stSetParts(m, r) }; },
  holds: n => n.type === 'uml.State',
};
/* moveTo: a node dropped into the box of a state with exactly one region goes to that region (§6.1, 3): the box is the
   state's, since a lone region is not drawn; into any other state's or region's box, to it. Either is refused when it would
   bring an error (a second initial in that region: stGuard). Anything else: null, the default (a pin, or a drop out of every box) */
function stMoveTo(model, view, id, at) {
  if (!ST_OBJ(at) || !Array.isArray(at.pt) || !ST_OBJ(at.geo)) return null;
  const [x, y] = at.pt, f = ST_ARR(at.geo.families).filter(b => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h).sort((a, b) => a.w * a.h - b.w * b.h)[0];
  const I = stIndex(model), s = f && (I.N.get(f.id) || I.M.get(f.id) || {}).x, n = I.N.get(id)?.x;
  const rs = s && s.type === 'uml.State' ? stMembers(s, 'uml.Region') : [], parent = rs.length === 1 ? rs[0].id : s && (s.type === 'uml.State' || s.type === 'uml.Region') ? s.id : null;
  if (parent == null || !n || n.parent === parent || stWithin(I, s.id, id)) return null; // into itself: the default refuses it
  const L = view.layout; return stGuard(model, view, [{ op: 'reparent', id, parent }, ...(ST_OBJ(L) && Object.hasOwn(L, id) ? [{ op: 'set', view: view.id, path: ['layout', id], value: undefined }] : [])], ST_MOVED);
}
// a move (a drop, the Owner field, move_to_box) is refused when it brings an error, or turns a transition into one the view does
// not draw (composite-inner) or one that joins two regions of a state (region-cross), in the rule's words (audit 77)
const ST_MOVED = ['composite-inner', 'region-cross'];
// owner: the Owner field's choice, a drop out of every box and move_to_box (src/typed/edit.js), refused as stMoveTo refuses a
// drop into a box; else null, the default reparent (and a parent under id, which apply() refuses)
function stBlocks(model, view, id) {
  const I = stIndex(model), g = stGuardOn(model, view, ST_MOVED);
  return parent => { if (!I.N.has(id) || (I.N.get(id).x.parent ?? null) === (parent ?? null) || parent != null && stWithin(I, parent, id)) return null;
    const x = I.N.get(id).x;
    if (x.type === 'uml.Comment' && parent != null) return { error: `owner-kinds: ${JSON.stringify(stName(x))} is a comment and has no owner: a comment is not nested in a state or region` };
    const r = g([{ op: 'reparent', id, parent: parent ?? null }]); return Array.isArray(r) ? null : r; };
}
const stOwner = (model, view, id, parent) => stBlocks(model, view, id)(parent);
// the Owner field (its path stops at an owner that is no element): every state and region of the model by its name from the top ("Fulfilling", "Fulfilling / Parcel"),
// but the element itself and what lies under it
function stOwners(model, x, view) {
  if (!ST_OBJ(x) || x.from != null) return null;
  if (x.type === 'uml.Comment') return x.parent != null ? [] : null;
  if (!ST_VERTEX.includes(x.type)) return null;
  const I = stIndex(model), k = x.type === 'uml.Pseudostate' && stKind(x);
  // an owner that holds another initial, or history of x's kind, is no choice: x there would be a second (initial-one, history-one)
  const taken = ['initial', 'shallowHistory', 'deepHistory'].includes(k) ? new Set([...I.N.values()].filter(({ x: y }) => y !== x && y.type === 'uml.Pseudostate' && stKind(y) === k).map(({ x: y }) => y.parent)) : new Set();
  const fullMemo = new Map(), full = id => {
    if (fullMemo.has(id)) return fullMemo.get(id);
    const chain = [], seen = new Set(); let p = id, base = '';
    while ((I.N.has(p) || I.M.has(p)) && !seen.has(p)) {
      if (fullMemo.has(p)) { base = fullMemo.get(p); break; }
      seen.add(p); const e = (I.N.get(p) || I.M.get(p)).x; chain.push([p, ST_HAS(e.label) ? e.label : p]); p = stUp(I, p);
    }
    const hitCyc = (I.N.has(p) || I.M.has(p)) && seen.has(p);
    let cur = base;
    for (let i = chain.length - 1; i >= 0; i--) { cur = cur ? `${cur} / ${chain[i][1]}` : chain[i][1]; if (!hitCyc) fullMemo.set(chain[i][0], cur); }
    return cur;
  };
  // and none that stOwner refuses (audit 77), as the view the field is on sees the rules, or else the first state machine view showing x
  const v = ST_OBJ(view) && view.diagram === 'uml.state-machine' ? view : ST_ARR(model.views).find(w => ST_OBJ(w) && w.diagram === 'uml.state-machine' && ST_ARR(w.nodeIds).includes(x.id)), ok = typeof x.id === 'string' && I.N.has(x.id) ? stBlocks(model, v, x.id) : () => null;
  // a state with regions is no owner but where x already is (region-mixed): its regions are
  return [...I.N.values()].filter(({ x: n }) => n.type === 'uml.State').flatMap(({ x: n }) => { const rs = stMembers(n, 'uml.Region');
    return [...(rs.length && x.parent !== n.id ? [] : [{ id: n.id, label: full(n.id) }]), ...rs.map(r => ({ id: r.id, label: full(r.id) }))]; })
    .filter(o => !stWithin(I, o.id, x.id) && !taken.has(o.id) && (o.id === x.parent || !ok(o.id)));
}
// remove: a region deleted from the model (Shift + Delete on its box, the member list's ✕) says how many elements it held (§10.3)
function stRemove(model, view, ids, fromModel) {
  // the regions of the view's own states too (remove gets the model as it is: registry.js), audit 25. Delete deletes a selection
  // the view holds as its own (the canvas's Delete), so it is said the same way; a selection with a model element in it is the canvas's
  const own = new Set(), put = (x0, to = own) => { for (const s = [x0], seen = new Set(); s.length;) { const x = s.pop(); if (ST_OBJ(x) && typeof x.id === 'string' && !seen.has(x)) { seen.add(x); to.add(x.id); for (const y of ST_ARR(x.members)) s.push(y); } } }; // a stack: thousands deep (audit 35)
  if (ST_OBJ(view)) [...ST_ARR(view.nodes), ...ST_ARR(view.edges)].forEach(x => put(x));
  // and every other view's own states: apply() deletes one under a model region in any view, so the hint counts it (audit 51, as cloud's)
  const owns = new Set(own); ST_ARR(model && model.views).forEach(w => { if (ST_OBJ(w) && w !== view && !(ST_OBJ(view) && w.id === view.id)) [...ST_ARR(w.nodes), ...ST_ARR(w.edges)].forEach(x => put(x, owns)); });
  const I = stIndex(ST_OBJ(view) ? everyOwn(model, view).model : model), rs = fromModel || ids.every(id => own.has(id)) ? ids.filter(id => I.M.has(id) && I.M.get(id).x.type === 'uml.Region') : [];
  if (!rs.length) return fromModel || !ST_OBJ(view) ? null : stHide(model, view, ids, I, own);
  // a model element under what the view alone holds is lifted out by apply(), not deleted: not counted (audit 47, as cloud's)
  const rsSet = new Set(rs), m0 = new Map(), m1 = new Map();
  const goes = n => {
    const k0 = owns.has(n) ? m1 : m0;
    if (k0.has(n)) return k0.get(n);
    const path = [], seen = new Set([n]);
    let c = n, p = stUp(I, n), res = false, hitCyc = false;
    for (; p != null; c = p, p = stUp(I, p)) {
      if (seen.has(p)) { hitCyc = true; break; }
      if (owns.has(p) && !owns.has(c)) { res = false; break; }
      if (rsSet.has(p)) { res = true; break; }
      const pm = owns.has(p) ? m1 : m0;
      if (pm.has(p)) { res = pm.get(p); break; }
      seen.add(p); path.push(c);
    }
    if (!hitCyc) for (let i = 0; i < path.length; i++) (owns.has(path[i]) ? m1 : m0).set(path[i], res);
    return res;
  };
  const held = [...I.N.keys()].filter(goes).length, x = I.M.get(rs[0]).x;
  return { commands: ids.map(id => ({ op: 'delete', id })), say: `Deleted ${rs.length === 1 ? 'region ' + (ST_HAS(x.label) ? x.label : x.id) : stPlural(rs.length, 'region')} and the ${stPlural(held, 'element')} ${rs.length === 1 ? 'it' : 'they'} held` };
}

// Delete (out of the view) on a state takes the states and pseudostates the view shows within it, at any depth and in every
// region, with it, said on the hint line (docs/editing.md), as a BPMN sub-process takes what it shows (audit 26): a substate
// is not drawn loose at the top, its regions' orthogonality lost. A selection with none under it is the canvas's (null)
function stHide(model, view, ids, I, own) {
  const shown = [...new Set([...ST_ARR(view.nodeIds), ...ST_ARR(view.nodes).filter(ST_OBJ).map(n => n.id)])];
  const isModelReg = id => !own.has(id) && I.M.has(id) && I.M.get(id).x.type === 'uml.Region';
  // a model element that is the view's subject or holds it in members cannot be hidden (apply() refuses it): skipped, said
  const holdsSubj = id => {
    if (view.subject == null || own.has(id)) return false;
    const root = (I.N.get(id) || I.M.get(id) || {}).x;
    if (!ST_OBJ(root)) return id === view.subject;
    for (const s = [root], seen = new Set(); s.length;) {
      const x = s.pop();
      if (!ST_OBJ(x) || seen.has(x)) continue; seen.add(x);
      if (x.id === view.subject) return true;
      ST_ARR(x.members).forEach(m => s.push(m));
    }
    return false;
  };
  const subjKept = [], keepSubj = id => { if (!subjKept.includes(id)) subjKept.push(id); };
  const idSet = new Set(ids), tops = ids.filter(id => (I.N.has(id) || isModelReg(id)) && (!holdsSubj(id) || (keepSubj(id), false))), topSet = new Set(tops);
  const topMemo = new Map();
  const firstTop = p0 => {
    const path = [], seen = new Set();
    let p = p0, res = null;
    for (; p != null; p = stUp(I, p)) {
      if (topSet.has(p)) { res = p; break; }
      if (topMemo.has(p)) { res = topMemo.get(p); break; }
      if (seen.has(p)) { res = null; break; }
      seen.add(p); path.push(p);
    }
    for (let i = 0; i < path.length; i++) topMemo.set(path[i], res);
    return res;
  };
  const underRaw = shown.filter(n => !idSet.has(n) && I.N.has(n) && firstTop(stUp(I, n)) != null);
  const under = underRaw.filter(n => !holdsSubj(n) || (keepSubj(n), false));
  const badMems = ids.filter(id => I.M.has(id) && !own.has(id));
  if (!under.length && !underRaw.length && !badMems.length && !subjKept.length) return null;
  const E = new Set(ST_ARR(model.edges).filter(ST_OBJ).map(e => e.id));
  const all = [...new Set([...ids.filter(id => (!I.M.has(id) || own.has(id)) && (!holdsSubj(id) || (keepSubj(id), false))), ...under])];
  const delSet = new Set(all.filter(id => own.has(id)));
  const allEdges = [...ST_ARR(model.edges), ...ST_ARR(view.edges)].filter(ST_OBJ);
  const regByOwner = new Map(), ownKids = new Map(), edgeByEnd = new Map();
  for (const [id, r] of I.M) if (r.owner) { let a = regByOwner.get(r.owner.id); if (!a) regByOwner.set(r.owner.id, a = []); a.push(id); }
  for (const [id, r] of I.N) if (own.has(id) && r.x.parent != null) { let a = ownKids.get(r.x.parent); if (!a) ownKids.set(r.x.parent, a = []); a.push(id); }
  for (const e of allEdges) if (typeof e.id === 'string') {
    if (e.from != null) { let a = edgeByEnd.get(e.from); if (!a) edgeByEnd.set(e.from, a = []); a.push(e.id); }
    if (e.to != null) { let a = edgeByEnd.get(e.to); if (!a) edgeByEnd.set(e.to, a = []); a.push(e.id); }
  }
  const dq = [...delSet];
  for (let i = 0; i < dq.length; i++) {
    const d = dq[i];
    for (const rId of regByOwner.get(d) || []) if (!delSet.has(rId)) { delSet.add(rId); dq.push(rId); }
    for (const kId of ownKids.get(d) || []) if (!delSet.has(kId)) { delSet.add(kId); dq.push(kId); }
    for (const eId of edgeByEnd.get(d) || []) if (!delSet.has(eId)) { delSet.add(eId); dq.push(eId); }
  }
  // a model line on a view with no edges list is not hidden (apply() refuses it): skipped, said, as the canvas's Delete does
  const kept = !Array.isArray(view.edges) && all.some(id => E.has(id) && !own.has(id) && !delSet.has(id));
  const ownLine = id => own.has(id) && !I.N.has(id) && !I.M.has(id);
  const hides = all.filter(id => !own.has(id) && !delSet.has(id) && !(kept && E.has(id))).map(id => ({ op: 'hide', id, view: view.id }));
  const deletes = [...all.filter(ownLine), ...all.filter(id => own.has(id) && !ownLine(id))].map(id => ({ op: 'delete', id }));
  const commands = [...hides, ...deletes];
  const labelOf = id => { const r = I.N.get(id) || I.M.get(id); return r && ST_HAS(r.x.label) ? r.x.label : id; };
  const keptSay = subjKept.map(id => {
    const r = I.N.get(id) || I.M.get(id);
    return `kept ${r ? stName(r.x) : id}, ${id === view.subject ? 'the' : 'which holds the'} view's subject: change the view's subject, or Shift + Delete deletes it`;
  });
  if (!commands.length) {
    if (badMems.length) {
      const id = badMems[0], m = I.M.get(id), owner = stName(m.owner);
      const memSay = m.x.type === 'uml.Region'
        ? `Region ${labelOf(id)} is a member of ${owner} with no shown elements to hide: remove ${owner} from the view, or Shift + Delete deletes it`
        : `${labelOf(id)} is a member of ${owner}, shown with its owner: Shift + Delete deletes it`;
      return subjKept.length ? { commands: [], say: [memSay, ...keptSay].join('; ') } : { error: memSay };
    }
    return { commands: [], say: keptSay.join('; ').replace(/^[a-z]/, c => c.toUpperCase()) };
  }
  const hostName = t => (isModelReg(t) ? 'region ' + labelOf(t) : stName(I.N.get(t).x));
  const hasUnderDesc = new Set();
  for (const n of under) for (let p = n, seen = new Set(); p != null && !seen.has(p) && !hasUnderDesc.has(p); p = stUp(I, p)) { seen.add(p); hasUnderDesc.add(p); }
  const hostIds = tops.filter(t => { const f = firstTop(stUp(I, t)); return (f == null || f === t) && hasUnderDesc.has(t); });
  const hostSet = new Set(hostIds), underSet = new Set(under), shownLeft = all.filter(id => I.N.has(id) && !underSet.has(id));
  const parts = [], addNodes = (delList, hidList) => {
    const names = list => list.map(id => stName(I.N.get(id).x)).join(', ');
    if (delList.length) parts.push(`deleted ${names(delList)}`);
    if (hidList.length) parts.push(`removed ${names(hidList)} from the view`);
  };
  if (hostIds.length) {
    const counts = new Map(hostIds.map(t => [t, [0, 0]])), rootMemo = new Map();
    const rootHost = t0 => {
      if (hostSet.has(t0)) return t0;
      if (rootMemo.has(t0)) return rootMemo.get(t0);
      const path = [], seen = new Set();
      let t = t0, res = null;
      while (t != null && !seen.has(t)) {
        if (hostSet.has(t)) { res = t; break; }
        if (rootMemo.has(t)) { res = rootMemo.get(t); break; }
        seen.add(t); path.push(t); t = firstTop(stUp(I, t));
      }
      for (let i = 0; i < path.length; i++) rootMemo.set(path[i], res);
      return res;
    };
    for (const n of under) {
      const t = rootHost(firstTop(stUp(I, n)));
      if (t != null) counts.get(t)[delSet.has(n) ? 0 : 1]++;
    }
    const delH = [], hidH = [], regDelH = [];
    for (const t of hostIds) (own.has(t) ? delH : isModelReg(t) && counts.get(t)[1] === 0 ? regDelH : hidH).push(t);
    const sayGroup = (gs, fn) => {
      if (!gs.length) return;
      const [d, h] = gs.reduce(([a, b], t) => { const [td, th] = counts.get(t); return [a + td, b + th]; }, [0, 0]);
      fn(d, h, gs.map(hostName).join(', '), gs.length === 1 ? 'it' : 'they', gs.length === 1 ? 'holds' : 'hold');
    };
    sayGroup(delH, (d, h, names, it, holds) => parts.push(!h ? `deleted ${names} and the ${stPlural(d, 'element')} ${it} ${holds}`
      : !d ? `deleted ${names} and removed the ${stPlural(h, 'element')} ${it} ${holds} from the view`
      : `deleted ${names} and the ${stPlural(d, 'element')} ${it} ${holds}, and removed the ${stPlural(h, 'element')} ${it} held from the view`));
    sayGroup(hidH, (d, h, names, it, holds) => parts.push(!d ? `removed ${names} from the view with the ${stPlural(h, 'element')} ${it} ${holds}`
      : !h ? `removed ${names} from the view and deleted the ${stPlural(d, 'element')} ${it} ${holds}`
      : `removed ${names} from the view with the ${stPlural(h, 'element')} ${it} ${holds} and deleted the ${stPlural(d, 'element')} that lived in this view only`));
    sayGroup(regDelH, (d, _h, names, _it, holds) => parts.push(`deleted the ${stPlural(d, 'element')} ${names} ${holds}`));
    addNodes(shownLeft.filter(id => !hostSet.has(id) && delSet.has(id)), shownLeft.filter(id => !hostSet.has(id) && !delSet.has(id) && firstTop(stUp(I, id)) == null));
  } else if (shownLeft.length) {
    addNodes(shownLeft.filter(id => delSet.has(id)), shownLeft.filter(id => !delSet.has(id)));
  } else {
    if (deletes.length) parts.push(`deleted ${stPlural(deletes.length, 'element')}`);
    if (hides.length) parts.push(`removed ${stPlural(hides.length, 'element')} from the view`);
  }
  const head = parts.join('; ').replace(/^[a-z]/, c => c.toUpperCase());
  return { commands, say: [head, ...(kept ? ['this view shows every line between its cards: Shift + Delete deletes the line'] : []), ...keptSay].join('; ') };
}

/* the panel's member rows (edits.member, src/typed/edit.js; notes/stage-5.md §12.1): a row `entry / …` typed on a selected
   state is read here first, before the panel commits it (§7.2, §10.3); any other row is the panel's (ST_MEMBER) */
const stMemberRow = (model, view, owner, id, text) => stActivityRow(model, owner, text, id);

/* ---- the type ---- */
const ST_STEREO = { key: 'stereotypes', label: 'Stereotypes', kind: 'list' };
const ST_PARTS = [['trigger', 'Trigger'], ['guard', 'Guard'], ['effect', 'Effect']].map(([key, label]) => ({ key, label, kind: 'text' }));
const stPdfIdx = umlModelMemo(model => {
  const N = new Map(), parents = new Set();
  ST_ARR(model && model.nodes).forEach(n => {
    if (!ST_OBJ(n) || typeof n.id !== 'string' || N.has(n.id)) return;
    N.set(n.id, n);
  });
  N.forEach(x => { if (x.parent != null && x.type !== 'uml.Comment') parents.add(x.parent); });
  return { N, parents };
});
const ST_TYPE = registerDiagramType('uml.state-machine', {
  title: 'state machine diagram',
  // behaviour with no main flow (no flowRole, no zoneOf): arrange "flow" changes nothing, and validate() says so without
  // calling it structure (audit 68)
  behaviour: true,
  // the kinds of line it draws: any other a view lists is not drawn, which validate() says (src/core/model.js, audit 28)
  drawsOnly: ST_LINES,
  elements: [{ type: 'uml.State', label: 'State' },
    ...[['initial', 'Initial'], ['finalState', 'Final state'], ['choice', 'Choice'], ['junction', 'Junction'], ['fork', 'Fork'], ['join', 'Join'], ['shallowHistory', 'Shallow history'], ['deepHistory', 'Deep history'], ['terminate', 'Terminate']]
      .map(([kind, label]) => (kind === 'finalState' ? { type: 'uml.FinalState', label, name: false } : { type: 'uml.Pseudostate', label, props: { kind }, name: false })),
    { type: 'uml.Region', label: 'Region', name: false }, { type: 'uml.Comment', label: 'Comment' }],
  lines: [{ type: 'uml.Transition', label: 'Transition' }, { type: 'uml.CommentLink', label: 'Comment link' }],
  props: {
    'uml.State': [...ST_ACTS.map(k => ({ key: k, label: k[0].toUpperCase() + k.slice(1), kind: 'text' })), ST_STEREO],
    // a pseudostate and a final state are glyphs with no text, which draw no stereotypes: not offered (audit 17)
    'uml.Pseudostate': [{ key: 'kind', label: 'Kind', kind: 'enum', options: ST_KINDS }],
    'uml.FinalState': [], 'uml.Region': [ST_STEREO],
    'uml.Transition': [...ST_PARTS, ST_STEREO], 'uml.InternalTransition': ST_PARTS, 'uml.CommentLink': [],
  },
  layout: stGeo,
  boxes: (model, view) => stPic(model, view).boxes,
  owners: stOwners,
  member: ST_MEMBER,
  // a transition draws its trigger, guard and effect, never its label: no Name field (audit 21)
  unnamed: ['uml.Transition', 'uml.InternalTransition'],
  validate: stProblems,
  rules: ST_RULES,
  describe: stDescribe,
  // the PDF's tables (§15, decision 18): an element's kind, and a state's rows: entry, do and exit, then its members as the
  // panel prints them (each internal transition's `trigger [guard] / effect`, each region); null: its members as before
  word: (model, id) => { const I = stPdfIdx(model), x = I.N.get(id); if (!x) return null;
    return x.type === 'uml.Pseudostate' ? ST_OWN(ST_KIND_WORD, stKind(x)) || 'Pseudostate' : x.type === 'uml.FinalState' ? 'Final state'
      : x.type === 'uml.State' ? (I.parents.has(id) || stMembers(x, 'uml.Region').length ? 'Composite state' : 'State') : !x.type ? snKindName(x.type) : null; }, // no type (or ""): "Element", as named (audits 28, 29)
  rows: (model, view, id) => { const x = stPdfIdx(model).N.get(id);
    return x && x.type === 'uml.State' ? [...stActs(x).map(([k, t]) => `${k} / ${t}`), ...ST_ARR(x.members).filter(ST_OBJ).map(ST_MEMBER.print)] : null; },
  // member is not enumerable: Object.keys(edits) stays 4.6's four (tests/state.test.mjs), as notes/stage-5.md §12.1 (as built) says,
  // and connect (audit 46): a comment link drawn to a comment is added from it, one with no comment at either end refused
  edits: Object.defineProperty({ add: stAdd, rename: stRename, moveTo: stMoveTo, remove: stRemove, connect: stConnect, owner: stOwner }, 'member', { value: stMemberRow }),
});

export { ST_TYPE, ST_RULES, stGeo, stProblems, stDescribe, stAdd, stRename, stMoveTo, stActivityRow, stOwners, stOwner, stRemove, ST_MEMBER };
