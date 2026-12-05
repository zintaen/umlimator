import { TYPED } from '../core/registry.js';
import { EDGE_BREAK, EDGE_LH, clauseFit, esc, firstSentence, fit, glyph, mdPlain, measureText, sansW, textW, unstop, wrap2 } from '../core/text.js';
import { roundPath, trimLine } from './lines.js';
import { SHAPE, cardLook, drawnPts, markShape, num, r2, sidePorts, tabLine } from './shapes.js';
import { CHG } from '../layout/layered.js';
import { WIRES, badgesOf, mapTabs, toneOf } from '../map/cards.js';
import { KIND, SIGIL, hasKey } from '../map/kinds.js';

let svgSeq = 0;
/* SVG markup. opts: { childCount(id) -> n, subject: id, title, under, over } */
function svgOf(geo, opts = {}) {
  const id = 'g' + (svgSeq++), { nodes, edges, groups, bounds: B, map } = geo;
  let avSeq = 0;
  const LINE = map ? 'var(--um-arrow)' : 'var(--um-muted)'; // a typed view's lines: 3:1 or more in both themes
  const col = k => `var(--um-${KIND[k][0]})`, fill = k => `var(--um-${KIND[k][0]}-f)`;
  const lc = x => (typeof x.change === 'string' ? x.change.toLowerCase() : ''), ech = e => { const c = lc(e); return c === 'added' || c === 'new' ? 'added' : c === 'removed' ? 'removed' : ''; }; // a change in any case, as CHG reads it (audit 45); text only, as validate() and the typed views read it (audit 46: a list ["removed"] drew REMOVED)
  const estyle = e => {
    if (e.style === 'faded') return { ...(map && e.wk ? { c: `var(--um-w-${e.wk})`, m: e.wk, cls: ' w-' + e.wk + ' faded' } : { c: LINE, m: 'd', cls: ' faded' }), dash: '', op: .35 }; // its own colour, faint, no flow (drift's idle lines)
    if (map && e.wk && !e.style && !ech(e)) return { c: `var(--um-w-${e.wk})`, m: e.wk, dash: e.back ? '6 5' : '', cls: ' w-' + e.wk + (e.back ? ' back' : '') };
    const st = e.style || ech(e);
    if (st === 'added' || st === 'emphasis') return { c: 'var(--um-green)', m: 'g', dash: '', flow: st === 'added' || e.animate };
    if (st === 'removed') return { c: 'var(--um-rose)', m: 'r', dash: '5 5', op: .7 };
    if (st === 'security') return { c: 'var(--um-rose)', m: 'r', dash: '5 5' };
    if (st === 'dashed' || st === 'async') return { c: 'var(--um-violet)', m: 'v', dash: '4 4' };
    return { c: LINE, m: 'd', dash: '' };
  };
  // a line that breaks a rule (#70): rose, with a "!" just after its start that names the rule (opts.broken: rule titles by edge id)
  const broke = e => opts.broken ? [...new Set((e.all || [e]).flatMap(x => opts.broken[x._id] || []))] : [];
  const lstyle = e => broke(e).length ? { ...estyle(e), c: 'var(--um-rose)', m: 'r' } : estyle(e);
  const ruleMark = (e, why) => { const [a, b] = e.pts, L = Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]) || 1, t = Math.min(18, L / 2) / L, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t;
    return `<g class="rule-mark"><title>Breaks rule: ${esc(why.join('; '))}</title><circle cx="${x}" cy="${y}" r="6.5"/><text x="${x}" y="${y + 3.4}" text-anchor="middle">!</text></g>`; };
  const marker = (n, c, k = 1) => `<marker id="${id}-${n}" markerWidth="${10 * k}" markerHeight="${8 * k}" refX="${9 * k}" refY="${4 * k}" orient="auto-start-reverse" markerUnits="userSpaceOnUse"><path d="M0 0 L${10 * k} ${4 * k} L0 ${8 * k} Z" fill="${c}"/></marker>`;
  const MC = { d: LINE, g: 'var(--um-green)', r: 'var(--um-rose)', v: 'var(--um-violet)', h: 'var(--um-cyan)', ...Object.fromEntries(WIRES.map(w => [w[0], `var(--um-w-${w[0]})`])) };
  const heavy = [...new Set(edges.filter(e => e.weight > 1).map(e => lstyle(e).m + '-w' + e.weight))]; // a heavier line's arrowhead grows with it
  // each card's look (0.15.0), and each line as drawn, its ends on the cards' outlines (a map's cards only)
  const kidsOf = n => n.kids != null ? n.kids : opts.childCount ? opts.childCount(n.id) : 0;
  // another view's node is drawn in its own shape, when it names one (1.5): its lines end where its ports() put them, on
  // its outline already, so they are drawn as given
  const ports = map ? sidePorts(geo) : null, looks = new Map(map ? nodes.map(n => [n, cardLook(n, true, !!(kidsOf(n) || n.opens) && opts.openHint !== false, ports.get(n))])
    : nodes.map(n => [n, n.shape != null && cardLook(n, false, false, null)]).filter(x => x[1]));
  const drawn = edges.map(e => map && looks.size ? drawnPts(e, n => looks.get(n) || null) : e.pts);
  const T = !map && TYPED.lines ? TYPED.lines({ id, nodes, families: geo.families, edges, drawn, lstyle, MC }) : null; // a typed view's line ends and end labels (src/typed/draw.js)
  let s = `<svg viewBox="${B.x} ${B.y} ${B.w} ${B.h}" data-w="${B.w}" data-h="${B.h}" role="group" aria-label="${esc(opts.title == null || !String(opts.title).trim() ? 'Diagram' : opts.title)}" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid meet">
    <defs>${marker('d', LINE)}${marker('g', 'var(--um-green)')}${marker('r', 'var(--um-rose)')}${marker('v', 'var(--um-violet)')}${marker('h', 'var(--um-cyan)')}${map ? WIRES.map(w => marker(w[0], `var(--um-w-${w[0]})`)).join('') : ''}${heavy.map(m => { const [c, k] = m.split('-w'); return marker(m, MC[c], 1 + (k - 1) * .35); }).join('')}${T ? T.defs : ''}</defs>`;
  const chWord = x => { const c = CHG[lc(x)]; return c ? ', ' + c[1].toLowerCase() : ''; }; // a key and a line's title say its change (audits 44, 45)
  // a line says only the marks a line is drawn with ('planned' is drawn unmarked, as validate() warns), and its edit mark, as
  // a card's name does (audit 56: a planned line was announced planned, an edited one's amber dot was never said)
  // a line diff() marks changed carries edited too: one amber dot, said once as changed (audit 57: "changed (edited)")
  const lnWord = e => { const c = CHG[lc(e)]; return (lc(e) === 'planned' ? '' : chWord(e)) + (!(c && c[0] === 'amber') && (e.all || [e]).some(x => x && x.edited) && !e.strong ? ' (edited)' : ''); };
  // a map line's weight (2 or 3) shows as its width on hover, selection and focus only; its title and name say why: its what
  // (Markdown for the details panel: as plain words, its first sentence, as a card's sub-line), else "weight 2 of 3"
  const wtWord = e => { if (!map || !(e.weight > 1)) return ''; const w = [...new Set((e.all || [e]).map(x => x.what).filter(x => x != null && x !== '').map(mdPlain).filter(Boolean))].join(' / ');
    return w || `weight ${e.weight} of 3`; };
  const marked = markShape; // a typed shape's or box's change (src/draw/shapes.js)
  // how many boxes a box sits in, each counted once: a container that names itself, or another in a cycle, as its parent
  // (validate()'s "ends up inside itself") draws, as BPMN draws an owner cycle (audit 48: the recursion overflowed the stack)
  const families = geo.families || [], famById = new Map(), depthMap = new Map();
  for (const q of families) if (q && !famById.has(q.id)) famById.set(q.id, q);
  const familyDepth = f => {
    if (!f) return 0;
    const hit = depthMap.get(f);
    if (hit !== undefined) return hit;
    const path = [], pos = new Map();
    let p = f;
    while (p && !depthMap.has(p)) {
      if (pos.has(p)) {
        const k = pos.get(p), L = path.length - k;
        for (let i = k; i < path.length; i++) depthMap.set(path[i], L - 1);
        for (let i = k - 1, v = L; i >= 0; i--, v++) depthMap.set(path[i], v);
        return depthMap.get(f);
      }
      pos.set(p, path.length);
      path.push(p);
      p = p.parent != null ? famById.get(p.parent) : null;
    }
    let base = p ? depthMap.get(p) + 1 : 0;
    for (let i = path.length - 1; i >= 0; i--, base++) depthMap.set(path[i], base);
    return depthMap.get(f);
  };
  // tour (map): one ticket dot rides the view's loop; each stop pulses and each wire glows as it passes
  const TOUR = 8, f2 = v => +Math.min(1, Math.max(0, v)).toFixed(4), tour = map && opts.tour !== false && (geo.tour || []).length > 1 ? (() => {
    const pts = [], legs = {}, at = Object.create(null), ends = [];
    for (let i = 0; i + 1 < geo.tour.length; i++) {
      const a = geo.tour[i], b = geo.tour[i + 1], k = edges.findIndex(e => (e.from === a && e.to === b) || (e.both && e.from === b && e.to === a));
      if (k < 0) return null;
      const p = edges[k].from === a ? drawn[k] : [...drawn[k]].reverse();
      if (pts.length) pts.push([pts[pts.length - 1][0], p[0][1]]); // through the card to the next port
      const from = pts.length; pts.push(...p); ends.push([k, from, pts.length - 1, b]);
    }
    const P = pts.filter((p, i) => !i || p[0] !== pts[i - 1][0] || p[1] !== pts[i - 1][1]), L = [0];
    pts.slice(1).forEach((p, i) => L.push(L[i] + Math.abs(p[0] - pts[i][0]) + Math.abs(p[1] - pts[i][1])));
    const tot = L[L.length - 1] || 1; at[geo.tour[0]] = 0;
    ends.forEach(([k, a, b, to]) => { legs[k] = [L[a] / tot, L[b] / tot]; if (!(to in at)) at[to] = L[b] / tot; });
    return { d: roundPath(P), legs, at };
  })() : null;
  const tourAnim = (vals, times) => `<animate attributeName="opacity" values="${vals}" keyTimes="${times.map(f2).join(';')}" dur="${TOUR}s" repeatCount="indefinite"/>`;
  families.slice().sort((a,b) => familyDepth(a)-familyDepth(b)).forEach(f => {
    // a typed view's box whose shape draws a frame (notes/stage-2.md §5): the shape's markup, in the group the canvas selects. It keeps
    // .family-title (the audit, the canvas's "Box …, selected") and draws its border with class family-box: the canvas outlines a
    // selected box and the box under a drag by .family-box alone (src/canvas/styles.js)
    if (!map && hasKey(SHAPE, f.shape) && SHAPE[f.shape].frame) { s += marked(f, `<g class="family" data-family="${esc(f.id)}"${f.parent ? ` data-parent="${esc(f.parent)}"` : ''}${f.aria && String(f.aria).trim() ? ` role="img" aria-label="${esc(f.aria)}"` : ''}>${SHAPE[f.shape].frame(f)}</g>`); return; }
    const fTour = tour && f.id in tour.at;
    const fStyle = [f.tone ? `--um-tone:${toneOf(f)}` : '', fTour ? `animation-delay:${(tour.at[f.id] * TOUR - .32).toFixed(2)}s` : ''].filter(Boolean).join(';');
    s += marked(f, `<g class="family${f.tone ? ' toned' : ''}${fTour ? ' tour-stop' : ''}" data-family="${esc(f.id)}"${f.parent ? ` data-parent="${esc(f.parent)}"` : ''}${fStyle ? ` style="${fStyle}"` : ''}><rect class="family-box" x="${f.x}" y="${f.y}" width="${f.w}" height="${f.h}" rx="14" stroke="var(--um-${familyDepth(f) ? 'cyan' : 'border-2'})"/>
      ${(map ? [f.label || f.id] : String(f.title || f.label || f.id).split(/\r\n?|[\n\u2028\u2029]/)).map((t, i) => `<text class="family-title" x="${f.x+12}" y="${f.y+18+i*14}" fill="var(--um-muted)" data-t="ft" data-o="${esc(f.id)}">${esc(t)}</text>`).join('')}${(f.tabs || []).map(t => t.fold ? `
      <g class="fold-hint"><title>Fold back into one card (E, or Alt + click a card in it)</title><rect x="${t.x}" y="${f.y - 8}" width="${t.w}" height="16" rx="8" class="n-mask" stroke="var(--um-accent)"/><text x="${t.x + t.w / 2}" y="${f.y + 4}" text-anchor="middle" class="badge-tx" fill="var(--um-accent)">⤡</text></g>` : `
      <g class="pub-tab" data-badge="${t.badge}"><rect x="${t.x}" y="${f.y - 8}" width="${t.w}" height="15" rx="4" fill="${t.fill}"/><text x="${t.x + t.w / 2}" y="${f.y + 3}" text-anchor="middle" class="tab-tx">${esc(t.text)}</text></g>`).join('')}</g>`);
  });
  (geo.lanes || []).forEach((l, i) => {
    s += `<g class="lane" data-lane="${i}">${l.bare ? '' : `<rect x="${l.x}" y="${l.y}" width="${l.w}" height="${l.h}" rx="14" class="lane-box"/>`}
      <circle cx="${l.x + 20}" cy="${l.y + 20}" r="8" class="lane-num"/><text x="${l.x + 20}" y="${l.y + 24}" text-anchor="middle" class="lane-num-tx">${i + 1}</text>
      <text x="${l.x + 34}" y="${l.y + 24}" class="lane-t" data-t="lt" data-o="lane:${i}">${esc(l.title)}</text>
      <text x="${l.x + 34 + sansW(l.title, 11, .95) + 8}" y="${l.y + 24}" class="lane-c">${l.ids.length} ${l.ids.length === 1 ? 'part' : 'parts'}</text></g>`;
    if (!l.bare && i < geo.lanes.length - 1) s += `<text x="${l.x + l.w + (l.gap || 32) / 2}" y="${l.y + 25}" text-anchor="middle" class="lane-arrow">→</text>`;
  });
  groups.forEach(g => {
    s += `<g class="grp"><rect x="${g.x}" y="${g.y}" width="${g.x2 - g.x}" height="${g.y2 - g.y}" rx="12" fill="${fill(g.k)}" fill-opacity=".35" stroke="${col(g.k)}" stroke-opacity=".55" stroke-dasharray="6 4"/>
      <text x="${g.x + 12}" y="${g.y + 16}" class="g-label" fill="${col(g.k)}">${esc(fit(g.label, 10, g.x2 - g.x - 24))}</text></g>`;
  });
  s += (opts.under || '') + '<g class="edges">'; // a type's layers (registry.js draw)
  (geo.intake || []).forEach(b => {
    const bp = roundPath(looks.size ? drawnPts({ pts: b.pts, t: geo.byId[b.to], ts: 'L' }, n => looks.get(n) || null) : b.pts); // its end on the card's outline, as a line's
    s += `<g class="intake"><title>${esc(b.label)} feeds ${esc((geo.byId[b.to] || {}).label || b.to)}</title><path d="${bp}" class="edge" stroke="var(--um-w-feeds)" marker-end="url(#${id}-feeds)"/>
      <circle cx="${b.cx}" cy="${b.cy}" r="${b.r}" class="intake-chip${b.dashed ? ' dashed' : ''}"/>${b.logo ? `<image href="${esc(b.logo)}" x="${b.cx - 9}" y="${b.cy - 9}" width="18" height="18"/>` : b.mark ? `<text x="${b.cx}" y="${b.cy + 4.5}" text-anchor="middle" class="intake-mark">${esc(b.mark)}</text>` : ''}
      <text x="${b.cx - b.r - 7}" y="${b.cy + 3.5}" text-anchor="end" class="intake-tx">${esc(b.label)}</text>
      ${tour ? `<circle r="3.2" class="tour tour-packet" opacity="0"><animateMotion path="${bp}" keyPoints="0;0;1" keyTimes="0;.86;1" calcMode="linear" dur="${TOUR}s" repeatCount="indefinite"/>${tourAnim('0;0;.8;.8;0', [0, .86, .88, .99, 1])}</circle>` : ''}</g>`;
  });
  /* where a line's edited dot goes: the middle of its longest stretch clear of its own label, which is drawn over the lines (audit
     48: centred on the longest segment, where the label sits too, the dot was hidden under it, so a changed labelled line showed
     no mark). Each segment, the label's box widened by the dot's size cut out of it; the middle of a segment when none is clear */
  const dotAt = e => { const P = e.pts, L = e.lbl, m = 7, len = (a, b) => Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]);
    const box = L && [L.x, L.y, L.w, L.h].every(Number.isFinite) ? [L.x - m, L.y - m, L.x + L.w + m, L.y + L.h + m] : null;
    let best = null, mid = [P[0], P[1]];
    for (let k = 1; k < P.length; k++) { const a = P[k - 1], b = P[k], d = len(a, b); if (d > len(mid[0], mid[1])) mid = [a, b]; if (!(d > 0)) continue;
      // the part of the segment inside the box, as [t0, t1] along it (Liang-Barsky), and what is left either side of it
      let t0 = 0, t1 = 1; const dx = b[0] - a[0], dy = b[1] - a[1];
      if (box) for (const [p, q] of [[-dx, a[0] - box[0]], [dx, box[2] - a[0]], [-dy, a[1] - box[1]], [dy, box[3] - a[1]]]) {
        if (p === 0) { if (q < 0) { t0 = 1; t1 = 0; } } else { const r = q / p; if (p < 0) t0 = Math.max(t0, r); else t1 = Math.min(t1, r); } }
      const free = !box || t0 > t1 ? [[0, 1]] : [[0, t0], [t1, 1]];
      free.forEach(([u, w]) => { const l = (w - u) * d; if (l > 0 && (!best || l > best[0])) best = [l, [a[0] + dx * (u + w) / 2, a[1] + dy * (u + w) / 2]]; }); }
    return best && best[0] >= 8 ? best[1] : [(mid[0][0] + mid[1][0]) / 2, (mid[0][1] + mid[1][1]) / 2]; };
  edges.forEach((e, i) => {
    const E = T && T.edge(e, i), st = E ? E.st : lstyle(e), why = broke(e), d = roundPath(drawn[i]), mk = st.m, hk = st.m + (e.weight > 1 ? '-w' + e.weight : ''), ww = wtWord(e);
    // the flow stops where the arrowhead begins (its length, marker refX): weight 1's at rest; a heavier line's heavier one, drawn
    // on hover, selection and focus, a second flow line the styles swap in (audit 50: trimmed for it at rest, the pulses stopped short)
    const tip = w => 9 * (w > 1 ? 1 + (w - 1) * .35 : 1), fl = w => roundPath(trimLine(drawn[i], e.both ? tip(w) : 0, tip(w))), fd = E ? roundPath(E.pts) : fl(1);
    const marks = E ? E.marks : `marker-end="url(#${id}-${mk})" ${e.both ? `marker-start="url(#${id}-${mk})"` : ''}`;
    if (tour && tour.legs[i]) { const [a, b] = tour.legs[i];
      s += `<path d="${d}" class="tour-glow" stroke="${st.c}" opacity="0">${tourAnim('0;0;.55;.55;0;0', [0, a, Math.min(a + .01, b), b, b + .03, 1])}</path>`; }
    s += `<g class="edge-g${st.cls || ''}${e.weight > 1 ? ' wt-' + e.weight : ''}"${e.weight > 1 && !E ? ` style="--um-mk: url(#${id}-${hk})${e.both ? `; --um-mk-s: url(#${id}-${hk})` : ''}"` : ''} data-from="${esc(e.from)}" data-to="${esc(e.to)}" data-i="${i}"><path d="${d}" class="halo"/><path d="${d}" class="hitline"/>
      <path d="${d}" class="edge${st.flow ? ' flow' : ''}" stroke="${st.c}" ${st.dash && !st.flow ? `stroke-dasharray="${st.dash}"` : ''} ${st.op ? `opacity="${st.op}"` : ''} ${marks}/>
      <path d="${fd}" class="flowline" stroke="${st.c}"/>${e.weight > 1 && !E ? `<path d="${fl(e.weight)}" class="flowline fl-hv" stroke="${st.c}"/>` : ''}${(e.all || [e]).some(x => x.edited || (CHG[lc(x)] || [])[1] === 'CHANGED') && !e.strong ? (() => { const [x, y] = dotAt(e);
        return `<circle cx="${x}" cy="${y}" r="4" class="edited-dot"><title>Edited</title></circle>`; })() : ''}${why.length ? ruleMark(e, why) : ''}
      <title>${!map && e.aria != null ? esc(e.aria + lnWord(e)) : `${e.step != null ? 'Step ' + esc(e.step) + ': ' : ''}${esc(e.s.label || e.s.id)} ${e.both ? '⇄' : '→'} ${esc(e.t.label || e.t.id)}${e.label ? ': ' + esc(e.label) : ''}${esc(lnWord(e))}`}${e.label && e.sublabel ? ' (' + esc(e.sublabel) + ')' : ''}${ww ? '\n' + esc(ww) : ''}${e.when ? '\n' + esc(e.when) : ''}${why.length ? '\nBreaks rule: ' + esc(why.join('; ')) : ''}</title></g>`;
  });
  // the tour's dot rides over the lines and boxes but under the cards: it goes into a card and comes out at its next
  // line, rather than across the card's name
  s += '</g>' + (tour ? `<g class="tour" aria-hidden="true"><circle r="5.5" class="tour-dot"><animateMotion path="${tour.d}" dur="${TOUR}s" repeatCount="indefinite"/></circle></g>` : '') + '<g class="nodes">';
  // a card's box and name tag as numbers (num): layout gives them, and a string from the model never reaches an attribute (audit cf1)
  const box = o => ({ ...o, x: num(o.x), y: num(o.y), w: num(o.w), h: num(o.h) });
  nodes.forEach(n0 => {
    const n = box(n0); if (n.tag && typeof n.tag === 'object') n.tag = box(n.tag); // a typed card's tag is its text
    if (!map && hasKey(SHAPE, n.shape) && SHAPE[n.shape].draw) { s += marked(n, SHAPE[n.shape].draw(n, col(n.k), fill(n.k))); return; } // a typed view's own shape: a class box (1.5), a note (1.9)
    const c = col(n.k), f = fill(n.k), removed = lc(n) === 'removed', planned = lc(n) === 'planned';
    const L = looks.get(n0) || null, S = L && L.S; // a shaped card (0.15.0); null: a box, drawn as before
    const pub = map && n.k === 'm-public', priv = map && n.k === 'm-script', ext = map && n.k === 'm-ext', verb = map && n.k === 'm-verb';
    const dash = removed || ext || planned || (map && n.k === 'external'); // an external card is dashed (the legend says so)
    const rx = verb ? n.h / 2 : map ? 10 : 9;
    const kids = kidsOf(n), stacked = !!(kids || n.opens); // opens a view, loaded or not (#47)
    const subject = opts.subject === n.id;
    const verbs = map && (n.verbs || []).length ? n.verbs : null;
    const subTxt = n.noSub ? '' : String(n.sub || (map && n.origin ? n.origin : '') || (map ? (n.what ? (typeof n.what === 'string' ? mdPlain(n.what) : firstSentence(String(n.what))) : KIND[n.k][1]) : '')); // a Markdown what as plain words, as a line's (audit 58: a link, ==mark== and bullets were drawn raw); a model's text may be a number or a list: drawn as written
    const third = !!(verbs && subTxt && !priv && geo.subAndChips); // the view's subAndChips: the sub-line, then the chips on a third line (a script card shows no sub-line)
    const sw = map ? n.w - 70 : n.w - 24;  // map cards: text runs from 54 px in (after the mark) to 16 px from the right
    // a shape's face: the rows its mark and text use (a box's: the card). A short face takes a two-line sub-line to one, and
    // gives up the sub-line under a two-line name (the tooltip and the details panel keep it)
    const [ft, fb] = L ? S.face(L) : [n.y, n.y + n.h], fh = fb - ft, fy = (ft + fb) / 2;
    const labelPx = n.emphasis ? 15 : 13;
    const lw = map ? n.w - 70 : n.w - 72;  // the mark (sigil, icon or logo tile) reaches 27 px in; the name keeps 36 px each side
    const wraps = map && textW(n.label, labelPx) > lw && (!L || fh >= 30);
    const sub2 = map && subTxt && !verbs && textW(subTxt, 10) > sw && textW(n.label, n.emphasis ? 15 : 13) <= sw && (!L || fh >= 56) ? wrap2(subTxt, 10, sw) : null;
    const sub = subTxt && (!verbs || third) && !(L && wraps && fh < 44) ? (sub2 ? sub2.join(' ') : clauseFit(subTxt, 10, sw)) : '';
    const two = wraps ? wrap2(n.label, labelPx, lw) : null;
    const lpx = two ? labelPx : textW(n.label, labelPx) > lw ? (measureText ? Math.max(11, labelPx * lw / textW(n.label, labelPx)) : Math.max(11, lw / (String(n.label).length * 0.6))) : labelPx;
    const ly = fy + (third ? -14 : sub || verbs ? -3 : 4) - (two ? 8 : 0) - (sub2 ? 6 : 0);
    // A card is a button named by what it shows, in the order it shows it, so its visible text is a run of whole words of its
    // name (WCAG 2.5.3, as axe checks it) at every zoom: what always shows comes first (label, tabs, step), then the reading-depth
    // details (sub-line, chips, author tag, change badge, and inner-view hint, all faded out when zoomed far out so corner pills
    // clipping on a narrow viewport never split the title and sub-line). What is not shown, or not in full, goes in parentheses.
    const said = [], plain = t => String(t ?? '').replace(/…/g, '').replace(/\s+/g, ' ').trim();
    const part = (shown, full) => plain(shown) === plain(full) ? plain(full) : `${plain(shown)} (in full: ${plain(full)})`;
    const tx0 = map ? n.x + 54 : n.x + n.w / 2, anchor = map ? 'start' : 'middle', lines = (t, dy) => `<tspan x="${tx0}">${esc(t[0])}</tspan> <tspan x="${tx0}" dy="${dy}">${esc(t[1])}</tspan>`;
    const label = two ? two.join(' ') : fit(n.label, lpx, lw, true), subShown = sub && !priv; // a script card hides its sub-line
    said.push((plain(n.label) ? part(label, n.label) : plain(n.id)) + (subTxt && !subShown ? ` (${subTxt})` : ''));
    const parts = [`<title>${esc(n.label || n.id)}${subTxt ? ' · ' + esc(subTxt) : ''}${n.note ? '\n' + esc(n.note) : ''}${stacked ? '\nDouble-click to open' : ''}</title>`];
    if (L) { // a shape: its outline twice behind it when stacked, then the mask, the body and its details
      const o = S.out(L);
      if (stacked) parts.push([8, 4].map(k => `<path d="${o}" transform="translate(${k} ${k})" class="n-stack" stroke="${c}"/>`).join(''));
      if (pub) parts.push(`<path d="${S.out(L, 4)}" class="n-ring" stroke="${c}"/>`);
      parts.push(`<path d="${o}" class="n-mask"/><path d="${o}" class="n-body" fill="${f}" stroke="${c}"${dash ? ' stroke-dasharray="6 4"' : ''}${removed ? ' opacity=".6"' : ''}/>${S.det ? S.det(L, c, n.k) : ''}`); }
    else {
      if (stacked) parts.push(`<rect x="${n.x + 8}" y="${n.y + 8}" width="${n.w}" height="${n.h}" rx="${rx}" class="n-stack" stroke="${c}"/><rect x="${n.x + 4}" y="${n.y + 4}" width="${n.w}" height="${n.h}" rx="${rx}" class="n-stack" stroke="${c}"/>`);
      if (pub) parts.push(`<rect x="${n.x - 4}" y="${n.y - 4}" width="${n.w + 8}" height="${n.h + 8}" rx="14" class="n-ring" stroke="${c}"/>`);
      parts.push(`<rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="${rx}" class="n-mask"/>
      <rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="${rx}" class="n-body" fill="${f}" stroke="${c}" ${dash ? 'stroke-dasharray="6 4"' : ''} ${removed ? 'opacity=".6"' : ''}/>`); }
    // the mark, centred on the face
    const mark = L && SIGIL[L.sh] ? L.sh : n.k; // a person's, robot's, phone's, terminal's, folder's or node's own mark
    parts.push((() => { const I = (opts.icons || {})[n.icon], x = map ? n.x + 14 : n.x + (verb ? 14 : 9), y = map ? fy - 14 : n.y + (priv ? 8 : 11), M = map ? 28 : 16;  // map: one 28 px mark, left, centred
return I && I.src ? `<rect x="${x - M * 3 / 28}" y="${y - M * 3 / 28}" width="${M * 34 / 28}" height="${M * 34 / 28}" rx="${M / 4}" class="n-logo${I.dark ? ' dark' : ''}"/><image href="${esc(I.src)}" x="${x}" y="${y}" width="${M}" height="${M}"/>`
  : I && I.g ? `<g transform="translate(${x} ${y}) scale(${M / 24})" class="n-sigil" fill="none" stroke="${c}" stroke-width="${1.75 * 24 / M}" stroke-linecap="round" stroke-linejoin="round">${glyph(I.g)}</g>`
  : `<g transform="translate(${x} ${y}) scale(${M / 16})" class="n-sigil" fill="none" stroke="${c}" stroke-width="${1.75 * 16 / M}" stroke-linecap="round" stroke-linejoin="round">${SIGIL[mark]}</g>`; })());
    parts.push(`<text x="${tx0}" y="${ly}" text-anchor="${anchor}" class="n-label" data-o="${esc(n.id)}" data-t="nl" style="font-size:${lpx.toFixed(1)}px" ${removed ? 'text-decoration="line-through"' : ''}>${two ? lines(two, 15) : esc(label)}</text>`);
    const ty = tabLine(n, L); // the line the tabs, ⤢, the change badge and a step sit on
    if (map) { let tx = n.x + 12; mapTabs(n, c).forEach(t => { const tw = t.w; // each badge is its own tab, clickable on its own
      parts.push(`<g class="pub-tab"${t.badge != null ? ` data-badge="${t.badge}"` : ''}><rect x="${tx}" y="${ty - 8}" width="${tw}" height="15" rx="4" fill="${t.fill}"/><text x="${tx + tw / 2}" y="${ty + 3}" text-anchor="middle" class="tab-tx">${esc(t.text)}</text></g>`);
      said.push(t.badge != null ? badgesOf(n)[t.badge].text : t.text.toLowerCase()); tx += tw + 4; }); }
    if (map && n.edited) parts.push(`<g class="edited"><title>Edited</title><circle cx="${n.x + n.w - 10}" cy="${n.y + n.h - 10}" r="4" class="edited-dot"/></g>`);
    // a step on a shape's tab line (a person's shoulder), but never down over the arrow of a line into its left side: as low as
    // keeps 6 px clear of the highest one, and no higher than the box's corner
    if (map && n.step) { const t = String(n.step), sw = Math.max(20, sansW(t, 9.5, .9) + 10), sy = L ? Math.max(n.y, Math.min(ty, L.portL - 16)) : ty;
      parts.push(`<g class="step"><title>Step ${esc(t)}</title><rect x="${n.x - 10}" y="${sy - 10}" width="${sw}" height="20" rx="10" class="stp"/><text x="${n.x - 10 + sw / 2}" y="${sy + 3.5}" text-anchor="middle" class="stp-tx">${esc(t)}</text></g>`);
      said.push(`(step) ${t}`); }
    if (sub) { parts.push(`<text x="${tx0}" y="${ly + 16 + (two ? 15 : 0)}" text-anchor="${anchor}" class="n-sub depth-read" data-o="${esc(n.id)}" data-t="ns">${sub2 ? lines(sub2, 12) : esc(sub)}</text>`);
      if (subShown) said.push(part(sub, subTxt)); }
    if (verbs) { // verb chips: the node's public surface, at a glance
      let vx = 0; const chips = [], maxW = third ? sw : n.w - 24; // on a third line they keep to the text's column, clear of the mark
      for (let i = 0; i < verbs.length; i++) {
        const wv = textW(verbs[i], 9.5) + 10, rest = verbs.length - i - 1, more = rest ? textW('+' + rest, 9.5) + 10 : 0;
        if (vx + wv + (rest ? more + 4 : 0) > maxW) { chips.push(['+' + (verbs.length - i), textW('+' + (verbs.length - i), 9.5) + 10, true]); break; } // the first too: a verb wider than any card is "+N" (#84)
        chips.push([verbs[i], wv]); vx += wv + 4;
      }
      const total = chips.reduce((a, c2) => a + c2[1], 0) + (chips.length - 1) * 4;
      let px = third ? tx0 : n.x + (n.w - total) / 2; const py = third ? ly + 23 + (two ? 15 : 0) : ly + 7;
      parts.push(`<g class="verbs depth-read">${chips.map(([t, wv], ci) => { const m = `<rect x="${px}" y="${py}" width="${wv}" height="14" rx="7" class="verb-chip" data-chip="${ci}" stroke="${c}"/><text x="${px + wv / 2}" y="${py + 10}" text-anchor="middle" class="verb-tx" data-chip="${ci}" data-o="${esc(n.id)}" data-t="nv" fill="${c}">${esc(t)}</text>`; px += wv + 4; return m; }).join('\n')}</g>`);
      chips.forEach(([t, , more], ci) => said.push(more ? `${t} (more: ${verbs.slice(ci).join(', ')})` : t));
    }
    if (n.tag && typeof n.tag === 'object') { // author name tag under the card: a bigger headshot + @handle (avatar inlined by render)
      const T = n.tag, cxp = T.x + 11, cyp = T.y + 11, cid = `av-${id}-${avSeq++}`;
      const ini = T.img ? '' : [...String(n.author || '?').split(/[\s_-]+/).map(w => [...w][0]).join('')].slice(0, 2).join('').toUpperCase();
      parts.push(`<g class="ntag depth-read"><title>${esc(T.name ? 'by ' + T.name + ' (@' + n.author + ')' : n.author ? '@' + n.author : 'author unknown')}</title><rect x="${T.x}" y="${T.y}" width="${T.w}" height="${T.h}" rx="${T.h / 2}" class="ntag-bg"/>`
        + (T.img ? `<clipPath id="${cid}"><circle cx="${cxp}" cy="${cyp}" r="13"/></clipPath><image href="${esc(T.img)}" x="${cxp - 13}" y="${cyp - 13}" width="26" height="26" clip-path="url(#${cid})" preserveAspectRatio="xMidYMid slice"/><circle cx="${cxp}" cy="${cyp}" r="13" class="ntag-ring" stroke="${c}"/>`
          : `<circle cx="${cxp}" cy="${cyp}" r="13" class="n-mask" stroke="${c}" stroke-width="1.4" stroke-dasharray="2 2"/><text x="${cxp}" y="${cyp + 3}" text-anchor="middle" class="ini-tx2" fill="${c}">${esc(ini)}</text> `)
        + `<text x="${T.x + 30}" y="${T.y + 14.5}" class="ntag-tx" data-t="nt" data-o="${esc(n.id)}">${esc(T.text)}</text></g>`);
      said.push(`(by${T.name ? ' ' + T.name : ''}) ${plain([ini, T.text].filter(Boolean).join(' '))}`);
    }
    const hint = stacked && opts.openHint !== false;
    const ch = CHG[lc(n)];
    if (ch) {
      const bw = ch[1].length * 6 + 12, bx = n.x + n.w - bw - 8 - (hint && map ? 40 : 0); // left of a map card's ⤢ pill, which sits on the same edge
      parts.push(`<g class="depth-read"><rect x="${bx}" y="${ty - 8}" width="${bw}" height="16" rx="8" fill="var(--um-mask)" stroke="var(--um-${ch[0]})"/>
        <text x="${bx + bw / 2}" y="${ty + 3}" text-anchor="middle" class="badge-tx" fill="var(--um-${ch[0]})">${ch[1]}</text></g>`);
      said.push(ch[1].toLowerCase());
    }
    if (hint) { const kx = map ? n.x + n.w - 44 : n.x + n.w - 40, ky = map ? ty - 8 : n.y + n.h - 11;
      parts.push(`<g class="open-hint depth-read"><title>Open the inner view (or double-click the card)</title><rect x="${kx}" y="${ky}" width="36" height="16" rx="8" class="n-mask" stroke="${c}"/><text x="${kx + 18}" y="${ky + 12}" text-anchor="middle" class="badge-tx" fill="${c}">⤢${kids ? ' ' + kids : ''}</text></g>`);
      said.push(kids ? `${kids} (cards inside, opens the inner view)` : '(opens the inner view)'); }
    if (map) {
      const ports = new Map();
      edges.forEach((e, i) => { const point = e.from === n.id ? (L ? drawn[i][0] : e.p1) : e.to === n.id ? (L ? drawn[i][drawn[i].length - 1] : e.p2) : null; if (!point) return; // a shape's ports on its outline
        const key = point.join(','); const port = ports.get(key) || { point, indices: [] }; port.indices.push(i); ports.set(key, port); });
      ports.forEach(({ point, indices }) => { parts.push(`<circle cx="${point[0]}" cy="${point[1]}" r="3.5" class="n-port" data-edges="${indices.join(',')}" stroke="${c}"/>`); });
    }
    const name = (s0 => (!map && n.opensTo ? `${unstop(s0)}, opens ${n.opensTo}` : s0))(said.join(', ') + (n.edited ? ' (edited)' : '') + (stacked && !hint ? ' (opens inner view)' : '')); // no ".," (audit 52)
    s += `<g class="node${pub ? ' pub' : ''}${priv ? ' priv' : ''}${stacked ? ' has-child' : ''}${subject ? ' subject' : ''}${n.emphasis ? ' main-step' : ''}${planned ? ' planned' : ''}${tour && n.id in tour.at ? ' tour-stop' : ''}"${tour && n.id in tour.at ? ` style="animation-delay:${(tour.at[n.id] * TOUR - .32).toFixed(2)}s"` : ''}${L ? ` data-shape="${L.sh}" data-face="${r2(ft)} ${r2(fb)}"` : ''} data-id="${esc(n.id)}" tabindex="${map ? 0 : -1}" role="${map ? 'button' : 'img'}" aria-label="${esc(name)}">
      ${parts.join('\n')}
    </g>`;
  });
  // focus targets after the cards (#43), under the labels: each line's (a typed one's named by e.aria), or one per id of geo.order (notes/stage-3.md S13)
  const ring = (a, name, d) => `<g class="um-key line-key${a}" tabindex="0" role="button" aria-pressed="false" aria-label="${esc(name)}"><path d="${d}" class="key-ring"/></g>`;
  const line = (e, i, said = e.label ? `: ${e.label}${e.sublabel ? ` (${e.sublabel})` : ''}` : '') => ring(`${e.weight > 1 ? ' wt-' + e.weight : ''}" data-i="${i}`, !map && e.aria != null ? e.aria + lnWord(e)
    : `${e.step != null ? `Step ${e.step}: ` : ''}Line ${e.both ? `between ${e.s.label || e.s.id} and ${e.t.label || e.t.id}, both ways` : `from ${e.s.label || e.s.id} to ${e.t.label || e.t.id}`}${said}${lnWord(e)}${wtWord(e) ? ', ' + wtWord(e) : ''}${broke(e).length ? `, breaks rule ${broke(e).join('; ')}` : ''}`, roundPath(drawn[i]));
  s += '</g><g class="keys">' + (!map && Array.isArray(geo.order) ? geo.order.map(id => { const n = hasKey(geo.byId || {}, id) && geo.byId[id], i = edges.findIndex(e => e.id === id);
    return n ? ring(` node-key" data-node="${esc(id)}`, String(n.aria || n.label || id) + chWord(n), `M${num(n.x)} ${num(n.y)}h${num(n.w)}v${num(n.h)}h${-num(n.w)}z`) : i < 0 ? '' : line(edges[i], i); }) : edges.map((e, i) => line(e, i))).join('');
  s += '</g>' + (opts.over || '') + '<g class="labels depth-read">';
  edges.forEach((e, i) => {
    if (T) s += T.labels(i);
    if (!e.lbl) return;
    const L = e.lbl;
    if (map) {
      const sw = L.sw || 16, cy = L.y + L.h / 2; // the step mark: a circle, or a pill as wide as a longer number (#82)
      const st = L.step != null ? `${sw > 16 ? `<rect x="${L.x + 3}" y="${cy - 8}" width="${sw}" height="16" rx="8" class="e-step"/>` : `<circle cx="${L.x + 11}" cy="${cy}" r="8" class="e-step"/>`}<text x="${L.x + 3 + sw / 2}" y="${cy + 3.3}" text-anchor="middle" class="e-step-tx" data-t="el" data-o="${esc(e.from)}>${esc(e.to)}">${esc(L.step)}</text>` : '';
      const ax = L.step != null ? L.x + 7 + sw : L.x + L.w / 2, an = L.step != null ? '' : 'text-anchor="middle"';
      const tx = L.text ? `<text x="${ax}" y="${L.y + 14}" ${an} class="e-label" data-t="el" data-o="${esc(e.from)}>${esc(e.to)}">${esc(L.text)}</text>` : '';
      const sb = L.sub ? `<text x="${ax}" y="${L.y + 26}" ${an} class="e-sub" data-t="el" data-o="${esc(e.from)}>${esc(e.to)}">${esc(L.sub)}</text>` : '';
      s += `<g class="e-lab${L.tag ? ' ctag' : ''}${e.wk ? ' w-' + e.wk : ''}" data-i="${i}"><rect x="${L.x}" y="${L.y}" width="${L.w}" height="${L.h}" rx="${Math.min(L.h / 2, 10)}" class="e-lbg"/>${st}${tx}${sb}</g>`;
    } else
    // a typed line's label: a line break starts a new line where the label placer sized the box for its lines (audit 22); a box
    // of one line draws its text on one line, as SVG draws a break; the sequence and timing types size theirs 13 px a line, the placer 12
    { const cx = L.x + L.w / 2, part = String(L.text ?? '').split(EDGE_BREAK), rows = L.h >= 16 + EDGE_LH * (part.length - 1) ? part : [part.join(' ')];
      s += `<g class="e-lab" data-i="${i}"><rect x="${L.x}" y="${L.y}" width="${L.w}" height="${L.h}" rx="5" class="e-lbg"/><text x="${cx}" y="${L.y + 12.5}" text-anchor="middle" class="e-label" data-t="el" data-o="${esc(e.from)}>${esc(e.to)}">${rows.length < 2 ? esc(L.text) : rows.map((r, k) => `<tspan x="${cx}"${k ? ` dy="${EDGE_LH}"` : ''}>${esc(r)}</tspan>`).join('')}</text></g>`; }
  });
  return s + '</g></svg>';
}

export { svgOf };
