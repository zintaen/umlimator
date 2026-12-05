import { elementCount, countText, hintHTML, hinter, pieces, nWord, shortT, stepCount } from '../canvas/pieces.js';
import { pageSheet, pngOf, reducedMotion, render, sheet, speedOf } from '../canvas/render.js';
import { PAGE_STYLES, STYLES } from '../canvas/styles.js';
import { esc, inline } from '../core/text.js';
import { mapContext } from '../map/context.js';
import { storyFromFlow } from '../map/stories.js';
import { KIND, kindOf } from '../map/kinds.js';
import { arrOf } from '../map/validate.js';
import { printDoc, wordOf } from './print.js';
import { labelOr } from '../core/model.js';

/* The model a page was given, as its file has it: less what render added, with what it replaced or dropped put back. A page render
   wrote since audit 31 records both in meta["umlimator:written"]: { added: [path, ...], was: [[path, value], ...] }, each path a list of
   keys (an index into a list as a number): the avatar it inlined, an intake logo it embedded, a layout its search baked over none, its
   meta.generated over the model's own. A page an older render wrote names only what it added, in meta.added, as a path of keys joined by
   "." (audit 30), and one older still names none: its kind, avatarsEmbedded, icons and the meta keys render sets are taken off. A model
   no render gave (a host's, no kind "map") is the model as it is. The page's model is never changed: each object on a path is copied
   before a key of it goes or comes back, and only an own key is followed; no path goes through __proto__. */
function asWritten(given) {
  const isObj = x => x !== null && typeof x === 'object', own = (o, k) => isObj(o) && Object.hasOwn(o, k);
  if (!isObj(given) || Array.isArray(given)) return given;
  const meta = own(given, 'meta') && isObj(given.meta) ? given.meta : null, rec = meta && own(meta, 'umlimator:written') && isObj(meta['umlimator:written']) ? meta['umlimator:written'] : null;
  const key = k => (typeof k === 'string' && k !== '__proto__') || Number.isInteger(k), path = p => Array.isArray(p) && p.length > 0 && p.every(key);
  const named = rec ? (Array.isArray(rec.added) ? rec.added.filter(path) : []) : meta && Array.isArray(meta.added) ? meta.added.filter(k => typeof k === 'string').map(k => k.split('.')) : null;
  if (!named && given.kind !== 'map') return given;
  const added = named || ['kind', 'avatarsEmbedded', 'icons', 'meta.generated', 'meta.project', 'meta.root', 'meta'].map(k => k.split('.'));
  const was = rec && Array.isArray(rec.was) ? rec.was.filter(w => Array.isArray(w) && w.length === 2 && path(w[0])) : [];
  const m = { ...given }, made = new Set([m]), put = (o, k, x) => Object.defineProperty(o, k, { value: x, writable: true, enumerable: true, configurable: true });
  const copy = (o, k) => { const x = o[k]; if (made.has(x)) return x; const y = Array.isArray(x) ? [...x] : { ...x }; made.add(y); put(o, k, y); return y; };
  const to = ks => { let o = m; for (const k of ks.slice(0, -1)) { if (!own(o, k) || !isObj(o[k])) return null; o = copy(o, k); } return o; }; // the object a path ends in, copied
  const whole = ks => ks.length === 1 && ks[0] === 'meta';
  added.filter(ks => !whole(ks)).forEach(ks => { const o = to(ks), last = ks[ks.length - 1]; if (o && own(o, last) && !Array.isArray(o)) delete o[last]; });
  was.forEach(([ks, x]) => { const o = to(ks), last = ks[ks.length - 1]; if (o && (Array.isArray(o) ? Number.isInteger(last) && last >= 0 && last < o.length : typeof last === 'string')) put(o, last, x); });
  if (added.some(whole) && isObj(m.meta) && !Object.keys(m.meta).length) delete m.meta; // render made it: none in the file
  return m;
}

/* A part of a downloaded file's name from the model's text (its title, a view's id, a story's title): its letters and digits in any
   script, each run of anything else one "-", none at either end, at most n characters; a number is text too. An ASCII-only slug made a
   Japanese title "-.json" and two views "---.svg" each, and a numeric title threw (audit 32). */
function namePart(s, n = 80, lower = true) {
  const t = String(s ?? '').normalize('NFC'), cut = Array.from((lower ? t.toLowerCase() : t).replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^[-\p{M}]+|-+$/gu, ''));
  return cut.slice(0, n).join('').replace(/-+$/, '');
}

/* ================= the standalone viewer =================
   One-row top bar · column browser of views on the left · map on top · details strip below; built on render().
   It owns the page: the document title, the URL hash (#view=&node=), keyboard shortcuts and saved preferences. */
function toggleTheme() {
  const cur = document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  const next = cur === 'light' ? 'dark' : 'light';
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem('visual-theme', next); } catch (e) {}
}

// whether the page is in a frame: a cross-origin parent's window throws on reading, and is one
const framed = () => { try { return window.self !== window.top; } catch (e) { return true; } };
// Adopt viewer shell + pieces stylesheets onto the container's document once so mountPage works without template.html CSS.
function adoptPageStyles(doc) {
  if (!doc) return;
  const sheets = [pageSheet(), sheet()];
  try {
    const cur = doc.adoptedStyleSheets;
    if (cur && typeof cur.includes === 'function') {
      const add = sheets.filter(s => !cur.includes(s));
      if (add.length) doc.adoptedStyleSheets = [...cur, ...add];
      return;
    }
  } catch (_) {}
  if (doc.head && !doc.head.querySelector('style[data-umlimator-page]')) {
    const st = doc.createElement('style');
    st.setAttribute('data-umlimator-page', '');
    st.textContent = PAGE_STYLES + '\n' + STYLES;
    doc.head.appendChild(st);
  }
}

export function mountPage(container, model, options = {}) {
  const Q = options.params || new URLSearchParams();
  adoptPageStyles(container.ownerDocument);
  document.body.classList.add('map-mode');
  let { D, views, nodes, N, V, rootId, nodeIn: nodeIn0, subjectOf, viewsWith, kidsOf, chain, viewEdges, planCache } = mapContext(model, { images: options.images }); // render says what it leaves out
  const nodeIn = (nid, vid = cur) => nodeIn0(nid, vid);
  const mac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '');
  const modK = mac ? '⌘K' : 'Ctrl K';
  const HINT = hintHTML(modK);
  const ghost = [[10, 26, 22], [40, 18, 24], [40, 46, 24], [10, 60, 22], [70, 32, 20], [70, 70, 20]].map(([l, t, w]) => `<span style="left:${l}%;top:${t}%;width:${w}%"></span>`).join('');
  // the page's keys (0.14.0), in the order the key list (?) shows them: what to press and what it does, then, for the keys
  // the page reads itself, those keys and what they do; the rest are the map's own, which reach its canvas (the router)
  const KEYS = [
    ['/ or ' + modK, 'search nodes and views', ['/'], () => openPal()],
    ['Scroll · pinch', 'zoom (two-finger drag pans)'],
    ['Click', 'details below the map'],
    ['Double-click · Enter', 'open a stacked node ⤢'],
    ['E · Alt + click', 'unfold a stacked node here, or fold it back ⤡'],
    ['Esc · Backspace', 'close what is on top (a menu, the recorder, a story too), else clear the selection, else up one level', ['Escape', 'Backspace'], (e, inCanvas) => closeTop(e, inCanvas)],
    ['+ − 0 1', 'zoom in, out, fit, 100%'],
    ['← ↑ → ↓', 'pan'],
    ['[ ]', 'previous / next details tab', ['[', ']'], e => pc.key(e)],
    ['i', 'about this view', ['i', 'I'], () => togglePill(undefined, true)],
    ['O', 'views list', ['o', 'O'], e => pc.key(e)],
    ['F', 'flow on/off'],
    ['> <', 'light what a card leads to, what leads to it', ['>', '<'], e => pc.key(e)],
    ['Shift-click · P', 'light every path between two cards', ['p', 'P'], e => pc.key(e)],
    ['← → · PgUp PgDn', 'in a story: previous / next step'],
    ['?', 'these keys', ['?'], () => toggleHelp(undefined, true)],
  ];
  const ac = new AbortController(), signal = ac.signal; // the page's listeners on the document and window: destroy() takes them away

  // options.docs: the docs page this page belongs to (umlimator.py render --docs), a "Back to Docs" link at the header's end; none
  // in a frame (a docs page that frames it is that page already) or when the href is a script's (javascript:, data:, vbscript:),
  // cleaned as a browser reads a URL first (tabs/newlines dropped, leading/trailing controls and spaces trimmed)
  const cleanDocs = typeof options.docs === 'string' ? options.docs.replace(/[\t\n\r]/g, '').replace(/^[\0- ]+|[\0- ]+$/g, '') : '';
  const docs = cleanDocs && !/[\0-\x1f\x7f]/.test(cleanDocs) && !/^[\\/]{2}/.test(cleanDocs)
    && (/^(?:https?:\/\/[^\s/\\?#]|mailto:|file:)/i.test(cleanDocs) || !/^[a-z][a-z0-9+.-]*:/i.test(cleanDocs)) && !framed() ? cleanDocs : null;
  const app = container; app.classList.add('mapapp');
  // the Stories menu's stories: those that name no audience first, then each audience's in a group of its own, under its name
  // (in the order the model first names it): the stories told to one reader together
  const audienceOf = s => s && typeof s.audience === 'string' && s.audience.trim() ? s.audience.trim() : null;
  const storyItem = s => `<button data-story="${esc(s && s.id)}">${esc(s ? labelOr(labelOr(s.title, s.id), '') : '')}</button>`;
  const storyItems = list => { const groups = [...new Set(list.map(audienceOf).filter(Boolean))];
    return list.filter(s => !audienceOf(s)).map(storyItem).join('') + groups.map((g, i) => `<div class="m-aud" role="group" aria-labelledby="m-aud-${i}"><div class="m-aud-t" id="m-aud-${i}">For ${esc(g)}</div>${list.filter(s => audienceOf(s) === g).map(storyItem).join('')}</div>`).join(''); };
  // an arranged view (arrange "flow", layout-flow note section 10): the Stories menu offers a story told from its main flow
  const arrangedView = vid => !!V[vid] && V[vid].arrange === 'flow', arranged = views.some(v => v && v.arrange === 'flow');
  app.innerHTML = `
    <header class="mbar">
      <button class="ibtn" id="m-outline" title="Views (O)" aria-label="Toggle the views list" aria-expanded="false">☰</button>
      <h1 class="mbrand"><i></i><span>${esc(labelOr(D.title, 'Map'))}</span></h1>
      <nav class="crumbs" id="m-crumbs" aria-label="Breadcrumb"></nav>
      <button class="findbtn" id="m-find" type="button" aria-label="Find a node or view, ${modK}" aria-keyshortcuts="${mac ? 'Meta' : 'Control'}+K"><span aria-hidden="true">⌕</span><span class="ft">Find a node or view…</span> <span class="kbd">${modK}</span></button>
      <button class="ibtn" id="m-theme" title="Light / dark" aria-label="Dark theme" aria-pressed="false">◐</button>${arrOf(D.stories).length || arranged ? `
      <div class="menu" id="m-stories-menu"><button class="ibtn txt" id="m-stories" aria-controls="m-stories-pop" aria-expanded="false" title="Stories: walk-throughs of this map">▶<span class="lbl"> Stories</span></button>
        <div class="menu-pop" id="m-stories-pop" hidden>${storyItems(arrOf(D.stories))}${arranged ? `<hr id="m-flow-hr"${arrOf(D.stories).length ? '' : ' hidden'}><button id="m-flow-story" data-flow-story title="A story told from this view's main flow: one step per card on it">From the main flow</button>` : ''}</div></div>` : ''}${arrOf(D.lenses).some(l => l && l.id) ? `
      <div class="menu"><button class="ibtn txt" id="m-lenses" aria-controls="m-lenses-pop" aria-expanded="false" title="Lenses: ways to look at this map">◎<span class="lbl"> Lenses</span></button>
        <div class="menu-pop" id="m-lenses-pop" hidden>${D.lenses.filter(l => l && l.id).map(l => `<button data-lens="${esc(l.id)}" aria-pressed="false">${esc(labelOr(l.title, l.id))}</button>`).join('')}<hr><button data-lens="" aria-pressed="true">No lens</button></div></div>` : ''}
      <div class="menu"><button class="pbtn" id="m-export" aria-controls="m-export-pop" aria-expanded="false">Export ▾</button>
        <div class="menu-pop" id="m-export-pop" hidden><button data-x="svg">SVG · this view</button><button data-x="png">PNG · this view (2×)</button><button data-x="link">Copy link to view</button><hr><button data-x="json">Map model (JSON)</button><button data-x="record">Record a story…</button></div></div>
      <button class="ibtn" id="m-pause" type="button" title="Pause" aria-label="Pause" aria-pressed="false">❚❚</button>
      <button class="ibtn" id="m-help" title="Keys (?)" aria-label="Keyboard shortcuts" aria-haspopup="dialog" aria-controls="m-helpbox" aria-expanded="false">?</button>${docs ? `
      <a class="docslink" id="m-docs" href="${esc(docs)}"><span class="lbl">Back to </span>Docs</a>` : ''}
    </header>
    <aside class="outline" id="m-tree" aria-label="Views"></aside>
    <div class="mmain">
      <div class="mstage" id="m-stage">
        <div class="mcanvas" id="m-canvas"></div>
        <div class="ghosts" id="m-ghosts" aria-hidden="true">${ghost}</div>
        <div class="vpill" id="m-vpill"></div>
        <div class="m-legend" id="m-legend"></div>
        <div class="hint" id="m-hint">${HINT}</div>
      </div>
      <aside class="panel" id="m-panel" aria-label="Node details" hidden></aside>
    </div>
    <div class="hpop" id="m-helpbox" role="dialog" aria-modal="true" aria-label="Keys" tabindex="-1" hidden><b>Keys</b>
      <dl>${KEYS.map(([k, d]) => `<dt>${esc(k)}</dt><dd>${esc(d)}</dd>`).join('')}</dl></div>
    <div class="scrim" id="m-pal" hidden><div class="pal" role="dialog" aria-modal="true" aria-label="Search">
      <div class="in"><span aria-hidden="true">⌕</span><input id="m-q" type="text" autocomplete="off" spellcheck="false" placeholder="Search nodes and views" aria-label="Search nodes and views" role="combobox" aria-autocomplete="list" aria-expanded="true" aria-controls="m-res"><span class="kbd">esc</span></div>
      <div class="res" id="m-res" role="listbox" aria-label="Results"></div><div id="m-none" role="status"></div>
      <div class="pft"><span>↑↓ move</span><span>↵ open</span><span>esc close</span></div></div></div>`;
  const $ = id => document.getElementById(id);
  const stage = $('m-stage'), panel = $('m-panel');
  let X = null, cam = null, geo = null, svg = null, cur = null, sel = null, stack = [], paused = false;
  const status = hinter($('m-hint'), HINT);
  // the views list, the legend and the details panel (#99): the same pieces render() draws for a host
  const pc = pieces(() => X, { tree: $('m-tree'), legend: $('m-legend'), panel }, { page: true, frame: document.body, toggle: $('m-outline'), layer: document.body, status });

  const syncCrumbs = () => { const cr = $('m-crumbs'); if (!cr) return;
    const scroll = cr.scrollWidth > cr.clientWidth + 1 && !cr.querySelector('button, a, [tabindex]');
    if (scroll) cr.setAttribute('tabindex', '0'); else cr.removeAttribute('tabindex'); };
  function renderChrome() {
    const v = V[cur]; if (!v) return;
    $('m-crumbs').innerHTML = stack.map((id, i) => i === stack.length - 1
      ? `<span class="crumb cur" title="${esc(labelOr(V[id].title, id))}" aria-current="page">${esc(labelOr(V[id].title, id))}</span>`
      : `<button class="crumb" data-v="${esc(id)}">${esc(shortT(labelOr(V[id].title, id)))}</button><span class="crumb-sep" aria-hidden="true">›</span>`).join('');
    syncCrumbs();
    const parent = stack.length > 1 ? stack[stack.length - 2] : v.parent;
    renderPill(parent); pc.chrome();
    document.title = `${labelOr(v.title, v.id)} · ${labelOr(D.title, 'map')}`;
  }
  function renderPill(parent) {
    const v = V[cur], mainSteps = v.mainSteps || v.render === 'process', seq = v.render === 'sequence', ve = viewEdges(v), L = planCache[cur] && planCache[cur].hub ? planCache[cur] : null;
    const depth = Math.max(...views.map(x => chain(x.id).length));
    const nn = elementCount(v, geo) ?? geo.nodes.length, steps = stepCount(X.ctx(), v); // a typed view: its elements, not its layout's pieces (audit 37)
    $('m-vpill').innerHTML = `<button class="pill" id="m-pillbtn" aria-expanded="false" aria-controls="m-vpop" title="About this view (i)"><b>${esc(shortT(labelOr(v.title, v.id)))}</b><span class="n">${steps != null ? nWord(steps, 'step') : nWord(nn, 'node')}</span><span class="kbd">i</span></button>
      ${mainSteps && (v.note || v.caption) ? `<p class="view-note">${inline(v.note || v.caption)}</p>` : ''}
      <div class="vpop" id="m-vpop" hidden>${parent && V[parent] ? `<button class="back" data-v="${esc(parent)}">← ${esc(shortT(labelOr(V[parent].title, parent)))}</button>` : ''}
        <h2>${esc(labelOr(v.title, v.id))}</h2>${v.caption || v.description ? `<p>${inline(v.caption || v.description)}</p>` : ''}
        ${L ? `<div class="vlanes">${L.lanes.map((l, i) => `${i ? '<i>→</i>' : ''}<span><em>${i + 1}</em>${esc(l.title)} <small>${l.ids.length}</small></span>`).join('')}</div>` : ''}
        ${seq ? `<ol>${ve.map(e => `<li title="${esc((N[e.from] || {}).label || e.from)} → ${esc((N[e.to] || {}).label || e.to)}">${esc(e.label || (N[e.to] || {}).label || e.to)}</li>`).join('')}</ol>` : ''}
        <div class="vm">${nWord(nn, 'node')} · ${nWord(geo.edges.length, 'wire')}${views.length > 1 ? ` · level ${chain(cur).length} of ${depth}` : ''}</div></div>`;
  }
  const togglePill = (force, back = false) => { const b = $('m-pillbtn'), p = $('m-vpop'); if (!b || !p) return;
    const was = !p.hidden, on = force != null ? force : p.hidden, ae = document.activeElement, inside = p.contains(ae);
    p.hidden = !on; b.setAttribute('aria-expanded', on);
    if (was && !on && (inside || (back && (!ae || ae === document.body)))) b.focus(); };
  const setTree = pc.setTree;

  /* the link (0.14.0): one place writes it, from what the map shows: its view, card, story step and lens, and the reader
     copy and theme the page was opened with (the theme as it is now, after ◐ too). A new view is a new entry,
     written once the move lands; anything else rewrites the entry. Nothing is written while a link is being followed */
  function write(push = false) {
    if (!X || linking || handle.destroyed) return;
    const p = new URLSearchParams(); p.set('view', cur); if (sel && sel.type === 'node') p.set('node', sel.id);
    if (told && !told.chapter && !X.storyOwn()) { p.set('story', told.id); p.set('step', told.step + 1); } // the story shown, at its step (#69); one played as given, or a chapter's step, is in no link
    if (lensOn) p.set('lens', lensOn); // the lens on the map (#94)
    if (Q.get('theme')) p.set('theme', document.documentElement.dataset.theme || Q.get('theme'));
    if (Q.get('speed') != null) p.set('speed', String(handle.speed)); // a link opened with a speed keeps one: the speed shown now
    if (Q.get('reader')) p.set('reader', Q.get('reader')); // check, shot and still describe one run: never in the link a reader shares (issue 136)
    const h = '#' + p.toString();
    if (location.hash !== h) window.history[push ? 'pushState' : 'replaceState'](null, '', h); // window's: history() is this module's undo helper
  }
  /* following a link, on load and on Back, Forward or an edited link: its lens, view, story step and card, applied in that
     order. Once the map has settled, the page writes the link it shows: what the model lacks is corrected, and the hint
     line says so. A move the reader starts meanwhile wins, as a move of the reader's own (a new entry) */
  let linking = null, follows = 0; // linking: { view } while a link is followed: the view it goes to, whose arrival writes no entry
  const idle = () => new Promise(r => { const t = () => !X || handle.destroyed || !X.busy() ? r() : setTimeout(t, 30); t(); }); // once no move is under way
  async function follow(load = false) {
    if (handle.destroyed) return;
    const p = new URLSearchParams(location.hash.slice(1)), my = ++follows, lacks = [], stories = arrOf(D.stories);
    const lens = p.get('lens') || null, sid = p.get('story'), at = Math.max(1, Math.floor(+p.get('step')) || 1) - 1;
    const def = sid ? stories.find(s => s && s.id === sid) : null, steps = def ? arrOf(def.steps).filter(s => s && typeof s === 'object') : [], step = steps[Math.min(at, steps.length - 1)];
    linking = { view: null };
    if (lens !== lensOn && !X.lens(lens)) lacks.push(`no lens “${lens}”`);
    if (sid && !step) lacks.push(`no story “${sid}”`); else if (sid && at >= steps.length) lacks.push(`no step ${at + 1} in “${sid}”`);
    const shown = handle.state.story, k = Math.min(at, steps.length - 1), played = !!step && (!shown || shown.id !== sid || shown.step !== k);
    const v = played ? step.view : p.get('view') || rootId; // a step to show: its own view, gone to first so the step moves nothing
    if (!V[v]) lacks.push(`no view “${v}”`);
    else if (v !== cur || X.busy()) { linking.view = v; const ok = await X.go(v); if (my !== follows || handle.destroyed) return; if (!ok || !linking) { linking = null; return; } } // the reader's own move won: its landing writes its own entry
    if (played) { handle.play(sid, { step: k, auto: false }); await idle(); if (my !== follows || !linking || handle.destroyed) return; } // the story at the link's step, shown and not playing on
    else if (!step && shown) handle.play(null); // a link with no story: the one shown stops
    if (!played) { // the link's card, unless a step just chose the selection
      const node = p.get('node'), shot = !node && load && Q.get('shot') && cur !== rootId ? subjectOf(V[cur]) || (V[cur].nodeIds || [])[0] : null;
      if (node) { if ((!sel || sel.type !== 'node' || sel.id !== node) && !X.select({ type: 'node', id: node }, { reveal: !load })) lacks.push(`no card “${node}” here`); }
      else if (shot) { const ref = { type: X.boxHere(shot) ? 'container' : 'node', id: shot };
        if ((!sel || sel.type !== ref.type || sel.id !== ref.id) && !X.select(ref, { reveal: !load })) lacks.push(`no card “${shot}” here`); }
      else if (handle.selection) X.select(null);
    }
    if (handle.destroyed) return;
    linking = null; write();
    if (lacks.length) status('Link corrected: ' + lacks.join('; '), 5000);
  }
  const go = (vid, how = {}) => X.go(vid, how);
  const open = nid => X.open(nid), up = () => X.up();
  const findNode = pc.find;

  /* events */
  stage.addEventListener('click', e => {
    if (e.target.closest('#m-pillbtn')) return togglePill();
    const bv = e.target.closest('.vpop [data-v]'); if (bv) return go(bv.dataset.v);
  });
  const setFlow = on => X.setFlow(on);
  /* the key list is a dialog (audit 7): focus goes into it as it opens, and back to where it was as it closes, if it was in it.
     Export, Stories and Lenses are disclosure buttons (aria-controls, no aria-haspopup): their buttons follow in Tab order */
  let helpBack = null;
  const toggleHelp = (force, back = false) => { const b = $('m-helpbox'), mh = $('m-help'); if (!b) return; const was = !b.hidden, on = force ?? !was, inside = b.contains(document.activeElement);
    b.hidden = !on; if (mh) mh.setAttribute('aria-expanded', on);
    if (on) { openMenu(null); if (!was) { helpBack = document.activeElement; b.focus(); } }
    else if (was && (back || inside)) (helpBack && helpBack.isConnected && helpBack !== document.body ? helpBack : mh)?.focus(); };
  /* the header's menus, Export, Stories and Lenses (0.14.0): one open at a time, or none. back: focus goes back to the
     button of the menu that closes (Esc) */
  let menuOn = null;
  function openMenu(name, back = false) {
    const was = menuOn, pop = was && $(`m-${was}-pop`), inside = !!(pop && pop.contains(document.activeElement));
    menuOn = name && $(`m-${name}-pop`) ? name : null;
    ['export', 'stories', 'lenses'].forEach(n => { const p = $(`m-${n}-pop`); if (!p) return; p.hidden = n !== menuOn; $(`m-${n}`).setAttribute('aria-expanded', n === menuOn); });
    if (menuOn) toggleHelp(false);
    if (was && !menuOn && (back || inside)) { const b = $(`m-${was}`); if (b && !b.closest('[hidden]')) b.focus(); }
  }
  ['export', 'stories', 'lenses'].forEach(n => { const b = $(`m-${n}`); if (b) b.addEventListener('click', () => openMenu(menuOn === n ? null : n)); });
  document.addEventListener('click', e => {
    if (handle.destroyed) return;
    const t = e.target, at = s => t.closest && t.closest(s);
    if (!at('.menu')) openMenu(null);
    if (!at('#m-helpbox, #m-help')) toggleHelp(false);
    const cv = at('#m-crumbs [data-v]'); if (cv) { if (innerWidth <= 820) setTree(false); go(cv.dataset.v); }
  }, { signal });
  $('m-outline').addEventListener('click', () => setTree(!document.body.classList.contains('tree-open')));
  if (innerWidth > 1180 && views.length > 1) setTree(true);
  // the views list, open over the map on a phone's width, closes when the window narrows to it: it would cover the map
  let narrow = innerWidth <= 820;
  addEventListener('resize', () => { const n = innerWidth <= 820; if (n && !narrow) setTree(false); narrow = n; syncCrumbs(); }, { signal });
  if (typeof ResizeObserver === 'function') { const ro = new ResizeObserver(syncCrumbs); ro.observe($('m-crumbs')); signal.addEventListener('abort', () => ro.disconnect()); }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (!handle.destroyed) syncCrumbs(); }, () => {});
  $('m-help').addEventListener('click', () => toggleHelp());
  const themed = () => { const b = $('m-theme'); if (b) b.setAttribute('aria-pressed', (document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) === 'dark'); }; // ◐ says which theme is on (issue 135)
  themed(); matchMedia('(prefers-color-scheme: dark)').addEventListener('change', themed, { signal }); // the system's theme, when the page sets none
  // a theme set from outside the page (a docs frame following its site's switch, a host's script) is said too (audit 59)
  if (typeof MutationObserver === 'function') { const mo = new MutationObserver(themed); mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); signal.addEventListener('abort', () => mo.disconnect()); }
  $('m-theme').addEventListener('click', () => { toggleTheme(); themed(); write(); }); // a link that names the theme names the one shown
  $('m-pause').addEventListener('click', e => { paused = !paused; const b = e.currentTarget, l = paused ? 'Play' : 'Pause'; X.pause(paused); b.setAttribute('aria-pressed', paused); b.title = l; b.setAttribute('aria-label', l); b.textContent = paused ? '▶' : '❚❚'; });
  $('m-export-pop').addEventListener('click', e => { const x = e.target.closest('[data-x]')?.dataset.x; if (!x) return;
    const a = document.activeElement, from = a && $('m-export-pop').contains(a) ? $('m-export') : a; openMenu(null); exportView(x, from); });

  /* stories (#69): the Stories menu plays one; the link names the story and step shown, in the entry of the step's own view
     (0.14.0); Export ▸ Record a story… */
  let told = null; // { id, step }: the story on the map and its step, from the story event
  const stepView = t => { const now = X && X.storyNow(), s = now && now.id === t.id ? now : arrOf(D.stories).find(x => x && x.id === t.id), st = s && arrOf(s.steps).filter(x => x && typeof x === 'object')[t.step]; return st ? st.view : null; };
  if ($('m-stories-pop')) $('m-stories-pop').addEventListener('click', e => {
    if (e.target.closest('[data-flow-story]')) { openMenu(null); let s; try { s = storyFromFlow(X.model(), cur); } catch { return status('This view has no main flow to tell'); }
      if (!handle.play(s)) status('This view has no main flow to tell'); return; } // played as given: not saved in the model, not in the link
    const b = e.target.closest('[data-story]'); if (!b) return; openMenu(null); handle.play(b.dataset.story); });
  /* "From the main flow" is offered on an arranged view only: elsewhere it is hidden, and so is the menu when the model has
     no story of its own (a menu with nothing in it) */
  const offerFlow = () => { const b = $('m-flow-story'); if (!b) return; const on = arrangedView(cur); b.hidden = !on;
    if (!arrOf(D.stories).length) { $('m-stories-menu').hidden = !on; if (!on && menuOn === 'stories') openMenu(null); } };
  /* lenses (#94): the Lenses menu puts one on the map; the lens event (the menu's, the handle's, a link's) names it on the
     menu's button and in the link (#lens=<id>) */
  let lensOn = null;
  const lensesPop = $('m-lenses-pop');
  function showLens() {
    if (!lensesPop) return;
    const L = arrOf(D.lenses).find(x => x && x.id === lensOn);
    lensesPop.querySelectorAll('[data-lens]').forEach(b => b.setAttribute('aria-pressed', b.dataset.lens === (lensOn || '')));
    $('m-lenses').innerHTML = `◎<span class="lbl"> ${esc(L ? labelOr(L.title, L.id) : 'Lenses')}</span>`;
  }
  if (lensesPop) lensesPop.addEventListener('click', e => { const b = e.target.closest('[data-lens]'); if (!b) return; openMenu(null);
    if (X.lens(b.dataset.lens || null)) { const L = arrOf(D.lenses).find(x => x && x.id === lensOn); status(L ? 'Lens: ' + labelOr(L.title, L.id) : 'No lens'); } });
  // a story recorded from the page: each view and card the reader comes to is a step (Add step: as the camera is now too);
  // captions are typed in, and Save writes the story's JSON, for the model's `stories`. Not while a story is shown: its
  // steps are not the reader's. Esc closes it (when it is on top); Close, Esc and leaving the page ask first while it holds
  // steps not saved (0.14.0)
  let rec = null;
  const unsaved = () => !!rec && (rec.steps.length > 1 || rec.steps.some(s => s.caption)) && rec.json() !== rec.saved;
  const leaving = e => { if (unsaved()) { e.preventDefault(); e.returnValue = ''; } };
  const recTarget = el => [el, $('m-export'), $('m-find')].find(x => x && x.isConnected && x !== document.body && !x.closest('[hidden]') && (typeof getComputedStyle !== 'function' || (getComputedStyle(x).display !== 'none' && (!x.parentElement || getComputedStyle(x.parentElement).display !== 'none'))));
  function closeRec(back = false) { // false: the reader kept it
    if (!rec || (unsaved() && !confirm(`Close the recorder? Its ${rec.steps.length} steps are not saved.`))) return false;
    const box = $('m-rec'), inside = !!(box && box.contains(document.activeElement)), ret = rec.back;
    clearTimeout(rec.t); rec = null; if (box) box.remove(); removeEventListener('beforeunload', leaving);
    if (inside || (back && (!document.activeElement || document.activeElement === document.body))) {
      const to = recTarget(ret);
      if (to) to.focus(); else X && X.focus();
    }
    return true;
  }
  function record(from = document.activeElement) {
    if (rec) { $('m-rec-title')?.focus(); return; }
    const back = from && from.nodeType === 1 && from.isConnected && from !== document.body && (!from.closest || !from.closest('#m-export-pop')) ? from : $('m-export');
    stage.insertAdjacentHTML('beforeend', `<div class="m-rec" id="m-rec" role="region" aria-label="Recording a story">
      <div class="t"><b>● Recording a story</b><span id="m-rec-n"></span></div>
      <input id="m-rec-title" type="text" aria-label="Story title" placeholder="Story title" value="${esc(labelOr(D.title, 'Map') + ': a walk-through')}">
      <ol id="m-rec-list"></ol>
      <div class="b"><button type="button" data-r="add">Add step</button><button type="button" data-r="save">Save JSON</button><button type="button" data-r="close">Close</button></div></div>`);
    const box = $('m-rec'), same = (a, b) => JSON.stringify([a.view, a.select, a.camera]) === JSON.stringify([b.view, b.select, b.camera]);
    const stepLabel = (id, vid) => { const c = ((V[vid] || {}).containers || []).find(x => x && x.id === id);
      let f = null; if (!c) try { f = (X.geoOf(vid)?.families || []).find(x => x && x.id === id); } catch {}
      return nodeIn(id, vid).label || (c && c.label) || (f && (f.label || f.title)) || id; };
    rec = { steps: [], t: 0, saved: null, back };
    const story = () => { const title = $('m-rec-title').value.trim() || 'A walk-through', id = namePart(title, Infinity) || 'story';
      return { id, title, steps: rec.steps.map(({ caption, ...s }) => caption ? { view: s.view, caption, ...s } : s) }; };
    rec.json = () => JSON.stringify(story());
    addEventListener('beforeunload', leaving, { signal });
    const draw = (delIdx = null) => {
      $('m-rec-n').textContent = rec.steps.length === 1 ? '1 step' : rec.steps.length + ' steps'; box.querySelector('[data-r="save"]').disabled = !rec.steps.length; // nothing to save: a story needs steps
      const list = $('m-rec-list'), was = document.activeElement, inList = !!(list && list.contains(was));
      const wasI = inList ? was.dataset.i : null, wasDel = inList ? was.dataset.del : null;
      const s0 = wasI != null && typeof was.selectionStart === 'number' ? was.selectionStart : null, s1 = wasI != null && typeof was.selectionEnd === 'number' ? was.selectionEnd : null;
      list.innerHTML = rec.steps.map((s, i) => `<li><span>${esc(shortT(labelOr((V[s.view] || {}).title, s.view)))}${s.select ? ' · ' + esc(stepLabel(s.select, s.view)) : ''}${s.camera ? ' · zoomed' : ''}</span>
        <input type="text" data-i="${i}" aria-label="Caption of step ${i + 1}" placeholder="Caption" value="${esc(s.caption)}"><button type="button" data-del="${i}" aria-label="Remove step ${i + 1}">✕</button></li>`).join('');
      if (delIdx != null && (inList || !was || was === document.body)) {
        const next = rec.steps.length ? box.querySelector(`[data-del="${Math.min(delIdx, rec.steps.length - 1)}"]`) : null;
        (next || box.querySelector('[data-r="add"]')).focus();
      } else if (wasI != null) {
        const inp = list.querySelector(`[data-i="${wasI}"]`);
        if (inp) { inp.focus(); if (s0 != null && typeof inp.setSelectionRange === 'function') try { inp.setSelectionRange(s0, s1); } catch {} }
      } else if (wasDel != null) {
        const btn = list.querySelector(`[data-del="${wasDel}"]`);
        (btn || box.querySelector('[data-r="add"]')).focus();
      }
    };
    rec.take = force => { // the map as it is: its view, selected card or box and, once moved by hand, its camera
      const c = X.cam(), s = { view: cur, caption: '' }, last = rec.steps[rec.steps.length - 1];
      if (sel) s.select = sel.id;
      if (c.touched) s.camera = { x: Math.round(c.s.cx), y: Math.round(c.s.cy), zoom: +c.s.k.toFixed(2) };
      if (force || !last || !same(last, s)) { rec.steps.push(s); draw(); }
    };
    box.addEventListener('input', e => { const i = e.target.dataset.i; if (i != null) rec.steps[+i].caption = e.target.value; });
    box.addEventListener('keydown', e => {
      if (e.key === 'Escape' && !e.metaKey && !e.ctrlKey && !e.altKey && layer() === 'recorder') {
        e.preventDefault(); e.stopPropagation(); closeRec(true);
      }
    });
    box.addEventListener('click', e => {
      const r = e.target.closest('[data-r]')?.dataset.r, del = e.target.closest('[data-del]');
      if (del) { const idx = +del.dataset.del; rec.steps.splice(idx, 1); draw(idx); }
      else if (r === 'add') rec.take(true);
      else if (r === 'save' && rec.steps.length) {
        const st = story(); rec.saved = JSON.stringify(st);
        download(st.id + '.story.json', new Blob([JSON.stringify(st, null, 2) + '\n'], { type: 'application/json' }));
        status('Saved: add it to the model\'s "stories"', 4000);
      } else if (r === 'close') closeRec(true);
    });
    rec.take();
    $('m-rec-title').focus();
  }
  const recordSoon = () => { if (rec && !handle.story) { clearTimeout(rec.t); rec.t = setTimeout(() => rec && !handle.story && rec.take(), 650); } }; // once the camera has landed; not a story's steps

  /* ⌘K command box: nodes and views, Enter jumps. Indexed from the model shown, as an update() leaves it (issue 133) */
  const nodeIdx = () => nodes.map(n => ({ n, hay: [n.label, n.id, (n.verbs || []).join(' '), n.what, n.kind, n.type, n.author, ((D.authors || {})[n.author] || {}).name, n.origin].join(' ').toLowerCase() }));
  const viewIdx = () => views.map(v => ({ v, hay: [v.title, v.id, v.caption].join(' ').toLowerCase() }));
  const pal = $('m-pal'), q = $('m-q'), res = $('m-res'), none = $('m-none'); // none: what a search that finds nothing says, beside the list (a list holds only options)
  let hits = [], hi = 0;
  const mark = (s, words) => { const ws = words.filter(w => w.length > 1).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')); // on the label, then escaped: never inside an entity or a tag
    return String(s ?? '').split(ws.length ? new RegExp('(' + ws.join('|') + ')', 'ig') : /(?!)/).map((p, i) => i % 2 ? `<mark>${esc(p)}</mark>` : esc(p)).join(''); };
  const lev = (a, b) => { const d = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { let p = d[0]; d[0] = i; for (let j = 1; j <= b.length; j++) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, p + (a[i - 1] === b[j - 1] ? 0 : 1)); p = t; } } return d[b.length]; };
  const drawnHere = id => !!geo.byId[id] || X.boxHere(id); // a card here, or an element this view draws as a box
  function drawHits() {
    const qs = q.value.trim().toLowerCase(), words = qs.split(/\s+/).filter(Boolean);
    if (!qs) { // empty query: the views you can jump to, starting from where you are
      hits = [...kidsOf(cur), ...views.filter(v => v.id !== cur && !kidsOf(cur).includes(v))].slice(0, 8).map(v => ({ t: 'v', v }));
    } else {
      const starts = s => String(s || '').toLowerCase().startsWith(qs) ? 0 : 1;
      const ns = nodeIdx().filter(x => words.every(w => x.hay.includes(w))).sort((a, b) => starts(a.n.label || a.n.id) - starts(b.n.label || b.n.id) || drawnHere(b.n.id) - drawnHere(a.n.id)).slice(0, 7).map(x => ({ t: 'n', n: x.n }));
      const vs = viewIdx().filter(x => words.every(w => x.hay.includes(w))).slice(0, 5).map(x => ({ t: 'v', v: x.v }));
      hits = [...ns, ...vs];
    }
    hi = Math.min(hi, Math.max(0, hits.length - 1)); hits.length ? q.setAttribute('aria-activedescendant', 'm-o' + hi) : q.removeAttribute('aria-activedescendant'); // a reader says the highlighted result
    if (!hits.length) {
      const near = nodes.map(n => [n, lev(qs, String(n.label || n.id).toLowerCase().replace(/^\//, '').slice(0, qs.length + 2))]).sort((a, b) => a[1] - b[1])[0];
      res.innerHTML = ''; q.setAttribute('aria-expanded', false); none.innerHTML = `<div class="none"><div aria-hidden="true">⌕</div><h2>Nothing called “${esc(q.value.trim())}”</h2>${near && near[1] <= Math.max(2, qs.length / 3) ? `Did you mean <button data-fill="${esc(near[0].label || near[0].id)}">${esc(near[0].label || near[0].id)}</button>?` : 'Try a skill, verb, script or view name.'}</div>`;
      return;
    }
    let html = '', last = '', gi = 0; none.innerHTML = ''; q.setAttribute('aria-expanded', true);
    hits.forEach((h, i) => {
      const grp = !qs ? 'Views' : h.t === 'n' ? 'Nodes' : 'Views';
      if (grp !== last) { if (last) html += '</div>'; const gid = 'm-g' + (gi++); html += `<div role="group" aria-labelledby="${gid}"><div class="gt" id="${gid}" aria-hidden="true">${grp}</div>`; last = grp; }
      if (h.t === 'n') { const k = kindOf(h.n.kind, true), vs = viewsWith(h.n.id), here = drawnHere(h.n.id);
        html += `<button class="fr${i === hi ? ' on' : ''}" role="option" id="m-o${i}" aria-selected="${i === hi}" data-i="${i}"><i style="background:var(--um-${KIND[k][0]})"></i><b>${mark(h.n.label || h.n.id, words)}</b><span>${esc(h.n.type ? wordOf(D, vs[0], h.n.id, h.n.type) : KIND[k][1])} · ${here ? 'this view' : esc(vs.map(v => shortT(labelOr(v.title, v.id))).slice(0, 2).join(', ') || 'no view')}</span></button>`; }
      else html += `<button class="fr${i === hi ? ' on' : ''}" role="option" id="m-o${i}" aria-selected="${i === hi}" data-i="${i}"><i style="background:var(--um-accent)"></i><b>${mark(labelOr(h.v.title, h.v.id), words)}</b><span>${countText(X.ctx(), h.v, cur, geo)}${h.v.id === cur ? ' · here' : ''}</span></button>`;
    });
    if (last) html += '</div>';
    res.innerHTML = html;
    const on = res.querySelector('.fr.on'); on && on.scrollIntoView({ block: 'nearest' });
  }
  let palBack = null; // where focus was before search opened: Esc gives it back
  const openPal = () => { toggleHelp(false); openMenu(null); palBack = document.activeElement; pal.hidden = false; q.value = ''; hi = 0; drawHits(); q.focus(); };
  const closePal = (back = false) => { pal.hidden = true; q.blur(); if (back && palBack && palBack.isConnected && palBack !== document.body) palBack.focus(); palBack = null; };
  // a pick puts focus on what it found (the selected card, else the map): a keyboard reader carries on from there (audit 9)
  const pickHit = h => { if (!h) return; closePal(); Promise.resolve(h.t === 'n' ? findNode(h.n.id) : go(h.v.id)).then(ok => { if (ok !== false) X.focus(); }); };
  q.addEventListener('input', () => { hi = 0; drawHits(); });
  q.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { hi = Math.min(hits.length - 1, hi + 1); drawHits(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { hi = Math.max(0, hi - 1); drawHits(); e.preventDefault(); }
    else if (e.key === 'Enter') { pickHit(hits[hi]); e.preventDefault(); }
    else if (e.key === 'Escape') { closePal(true); e.preventDefault(); }
    e.stopPropagation();
  });
  pal.addEventListener('click', e => { const f = e.target.closest('[data-fill]'); if (f) { q.value = f.dataset.fill; hi = 0; drawHits(); q.focus(); return; } const b = e.target.closest('[data-i]'); if (b) pickHit(hits[+b.dataset.i]); });
  res.addEventListener('pointermove', e => { const b = e.target.closest('[data-i]'); if (b && +b.dataset.i !== hi) { hi = +b.dataset.i; q.setAttribute('aria-activedescendant', 'm-o' + hi); res.querySelectorAll('.fr').forEach(x => { const on = +x.dataset.i === hi; x.classList.toggle('on', on); x.setAttribute('aria-selected', on); }); } });
  pal.addEventListener('click', e => { if (e.target === pal) closePal(); });
  $('m-find').addEventListener('click', openPal);

  /* keyboard (0.14.0): one router, which reads each key from the top open layer down (an example shown full size, search,
     the key list, a menu, the view's popover, the story recorder, a story, then the map) and the KEYS table. Enter, Space
     and arrows aimed at a control outside the map are that control's own; the map's keys reach its canvas from anywhere
     else on the page */
  const layer = () => { const hb = $('m-helpbox'), vp = $('m-vpop');
    return pc.modal() ? 'lightbox' : pal && !pal.hidden ? 'search' : hb && !hb.hidden ? 'help' : menuOn ? 'menu'
      : vp && !vp.hidden ? 'pill' : rec ? 'recorder' : told ? 'story' : 'map'; };
  function closeTop(e, inCanvas) { // Esc and Backspace: the top open layer closes; else the map's own: the selection clears, then up a level
    const top = layer();
    if (top === 'search') closePal(true);
    else if (top === 'help') toggleHelp(false, true);
    else if (top === 'menu') openMenu(null, true);
    else if (top === 'pill') togglePill(false, true);
    else if (top === 'recorder') closeRec(true); // asking first when it holds steps not saved
    else if (top === 'story') handle.play(null); // Backspace too
    else return !inCanvas && X.key(e); // in the canvas, the canvas takes its own
  }
  const CONTROL = 'a[href], button, input, select, textarea, summary, [contenteditable], [role=button], [role=tab], [role=option], [tabindex]:not([tabindex="-1"])';
  const editable = n => !!(n && (n.isContentEditable || (!n.isConnected && n.closest && n.closest('[contenteditable]:not([contenteditable="false"])'))));
  document.addEventListener('keydown', e => {
    if (!X || handle.destroyed) return;
    const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
    const k = e.key, t = e.target, orig = path[0] || t, el = orig && orig.nodeType === 3 ? orig.parentElement : orig;
    const top = layer(), own = () => { e.preventDefault(); e.stopPropagation(); };
    if (top === 'lightbox') { if (pc.key(e)) own(); return; } // it holds every key while open: Esc closes it, Tab keeps to it, Enter and Space press its buttons
    if ((top === 'search' || top === 'help') && k === 'Tab') {
      const dlg = top === 'search' ? pal.querySelector('.pal') : $('m-helpbox');
      const fs = [...dlg.querySelectorAll('input:not([disabled]), button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])')].filter(el => !el.closest('[hidden]') && el.offsetParent !== null);
      if (fs.length) { const i = fs.indexOf(t); fs[e.shiftKey ? (i <= 0 ? fs.length - 1 : i - 1) : (i < 0 || i >= fs.length - 1 ? 0 : i + 1)].focus(); }
      else dlg.focus();
      own(); return;
    }
    if ((e.metaKey || e.ctrlKey) && (k === 'k' || k === 'K')) { own(); return top === 'search' ? closePal(true) : openPal(); }
    const inField = !!(el && ((el.closest && el.closest('input, textarea, select')) || editable(el)));
    if (e.metaKey || e.ctrlKey || e.altKey || inField) return; // the browser's own shortcuts; typing (including inside open Shadow DOM)
    const inCanvas = path.includes(X.stage), row = KEYS.find(r => r[2] && r[2].includes(k));
    if (top === 'search' && k !== 'Escape' && k !== 'Backspace') { if (inCanvas) own(); return; } // search covers the map: its field and hits take their own keys
    if (top === 'help' && k !== 'Escape' && k !== 'Backspace' && k !== '?') { if (inCanvas) own(); return; } // Keys dialog is modal: keep Escape, Backspace, ?, Tab and Cmd/Ctrl+K; let scrolling keys work natively
    if (row) { if (row[3](e, inCanvas) !== false) own(); return; }
    if (inCanvas || (((el && el.closest && el.closest(CONTROL)) || (t && t.closest && t.closest(CONTROL))) && /^(Enter| |Arrow|Page|Home|End)/.test(k))) return; // the canvas's own keys; a control's own
    if (X.key(e)) own(); // the map's keys, from anywhere else on the page
  }, { capture: true, signal });
  addEventListener('popstate', () => { if (!handle.destroyed) follow(); }, { signal }); // Back, Forward, or an edited link

  /* export: resolve CSS variables into attributes so the file stands alone */
  const standalone = scale => X.standalone(scale);
  let stillT = 0;
  if (Q.get('still')) { const sv = Q.get('still'), sc = +(Q.get('scale') || 2);
    const tick = async () => {
      if (handle.destroyed) return;
      if (!V[sv]) return document.documentElement.setAttribute('data-still', JSON.stringify({ view: sv, error: `the model has no view "${sv}"` })); // an answer, not a wait: no still comes
      if (!geo) { stillT = setTimeout(tick, 100); return; }
      if (cur !== sv) { await go(sv, {}); if (!handle.destroyed) stillT = setTimeout(tick, 200); return; }
      X.stage.querySelectorAll('.flowline').forEach(e => e.remove()); const out = standalone(sc), b = geo.bounds; document.documentElement.setAttribute('data-still', JSON.stringify({ view: sv, w: Math.ceil(b.w * sc), h: Math.ceil(b.h * sc) }));
      handle.destroy();
      document.body.innerHTML = '<div id="still">' + out + '</div>'; document.body.style.margin = '0'; };
    stillT = setTimeout(tick, 300); }
  function download(name, blob) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); }
  function exportView(x, from) {
    if (x === 'record') return record(from);
    // the model's own name, then the view's: the JSON export is the whole model, named by the first alone (audit 31: cut at the view's id)
    const base = namePart(D.slug) || namePart(D.title) || 'map', stem = base + '-' + (namePart(cur, 60, false) || 'view-' + (views.findIndex(v => v && v.id === cur) + 1));
    if (x === 'svg') download(stem + '.svg', new Blob([standalone(1)], { type: 'image/svg+xml' }));
    else if (x === 'png') {
      pngOf(standalone(2)).then(bl => bl && download(stem + '.png', bl));
    } else if (x === 'link') { navigator.clipboard && navigator.clipboard.writeText(location.href).then(() => status('Link copied'), () => status(location.href)); }
    // the model the page was given, less what render added to it (asWritten): not the map's working copy, whose lines carry an _id and
    // whose views a parent rewritten to the view it names, which a file saved and opened again would keep (audit 29)
    else if (x === 'json') { const model = asWritten(X.model()); let text; try { text = JSON.stringify(model, null, 2); } catch { return status('This model cannot be written as JSON'); }
      download(base + '.json', new Blob([text], { type: 'application/json' })); }
    if (x !== 'link') status('Exported ' + x.toUpperCase());
  }


  let flowPref = null; try { flowPref = reducedMotion() ? null : localStorage.getItem('visual-flow'); } catch (_) {} // the reader's ≋ and F; under reduced motion no flow is drawn
  // the motion speed: the reader's own (the speed button, saved), else the link's #speed=, else the model's motion.speed (render reads it)
  let speedPref = null; try { speedPref = speedOf(localStorage.getItem('visual-speed')); } catch (_) {}
  const speed0 = speedPref ?? speedOf(Q.get('speed'));
  const p0 = new URLSearchParams(location.hash.slice(1));
  const v0 = V[p0.get('view')] ? p0.get('view') : rootId;
  let onMounted = null;
  const mounted = new Promise(r => { onMounted = r; });
  const handle = render($('m-canvas'), model, {
    view: v0, minimap: true, images: options.images, flow: flowPref ? flowPref === '1' : undefined, speed: speed0 ?? undefined, stableFrom: options.stableFrom || undefined,
    on: { story: e => { told = e.step == null ? null : { id: e.story, step: e.step, chapter: e.chapter != null }; app.classList.toggle('story', !!told); pc.story(e);
      const sv = told && !told.chapter && stepView(told); if (X && !X.busy() && (!sv || sv === cur || !V[sv])) write(); } }, // a step on another view: in that view's entry, once it shows (#69)
    _page: {
      instant: options.instant, defer: !options.instant, tour: !(Q.get('still') || Q.get('pdf')), openHint: !Q.get('reader'), kinds: true, status, tourAt: Q.get('shot') ? Q.get('at') : null,
      wide: () => innerWidth > 820,
      upTarget: () => stack.length > 1 ? stack[stack.length - 2] : (V[cur] || {}).parent,
      inset: () => { const vp = $('m-vpill'), top = Math.max(58, 26 + (vp ? vp.offsetHeight : 0)); if (innerWidth <= 820) return { t: top, r: 12, b: 12, l: 12 }; const lg = $('m-legend'), on = lg && !lg.hidden && lg.offsetHeight > 0; // the legend box sits bottom left
        return [{ t: top, r: 20, b: 40 + (on ? lg.offsetHeight + 8 : 0), l: 20 }, { t: top, r: 20, b: 40, l: 20 + (on ? lg.offsetWidth + 8 : 0) }]; },
      onNavigate: (vid, prev, mode) => { togglePill(false);
        stack = stack.filter(id => V[id]);
        if (stack.includes(vid)) stack = stack.slice(0, stack.indexOf(vid) + 1); else if (mode === 'in' && prev) stack = [...stack, vid]; else stack = chain(vid); },
      onMount: inner => { X = inner; ({ D, views, nodes, N, V, rootId, subjectOf, viewsWith, kidsOf, chain, viewEdges, planCache } = X.ctx()); nodeIn0 = X.ctx().nodeIn;
        cam = X.cam(); geo = X.geo(); svg = X.svg(); cur = X.view(); if (paused) X.pause(true); offerFlow(); // the view it opens on: no viewchange says it
        stack = stack.filter(id => V[id]);
        if (!stack.length || stack[stack.length - 1] !== cur) stack = stack.includes(cur) ? stack.slice(0, stack.indexOf(cur) + 1) : chain(cur);
        if (stack.length === 1 && V[cur]?.parent) stack = chain(cur);
        renderChrome(); if (onMounted) { onMounted(); onMounted = null; } },
      onBackground: () => togglePill(false),
      onFlow: on => { try { localStorage.setItem('visual-flow', on ? '1' : '0'); } catch (_) {} },
      onSpeed: v => { try { localStorage.setItem('visual-speed', String(v)); } catch (_) {} if (X && !X.busy()) write(); }, // the reader's speed, for every page of this site
      onReady: () => { $('m-ghosts').remove(); queueMicrotask(() => follow(true)); }, // the link it opened with: its card, story step and lens (#69, #94), once the page listens
    },
  });
  const destroy0 = handle.destroy;
  handle.destroy = () => { ac.abort(); clearTimeout(stillT); if (rec) { clearTimeout(rec.t); rec = null; } if (onMounted) { onMounted(); onMounted = null; } destroy0(); app.classList.remove('mapapp', 'story'); document.body.classList.remove('map-mode', 'tree-open'); }; // the page's listeners go with the map
  handle.on('select', ({ target, targets }) => { sel = target && (target.type === 'node' || target.type === 'container') ? { type: target.type, id: target.id } : null; pc.select(target, targets); if (!X.busy()) write(); recordSoon(); }); // mid-move: the view's entry, once it lands
  handle.on('viewchange', e => { pc.unlight(); recordSoon(); offerFlow();
    if (linking && linking.view === e.view) return; // a link's own move: its entry, written once the link has settled
    linking = null; write(true); }); // a new view, a new entry (a move the reader started while a link was followed, too)
  handle.on('lens', e => { lensOn = e.lens; showLens(); write(); });
  offerFlow();
  // #pdf=1 (umlimator.py pdf, #93): the page becomes a document for Chrome to print (printDoc), once the fonts are in
  // (after the map's own redraw for them) and the initial view has mounted, then tears down the interactive viewer
  if (Q.get('pdf')) {
    const fonts = document.fonts ? document.fonts.ready : Promise.resolve();
    Promise.all(views.length ? [fonts, mounted] : [fonts]).then(() => {
      if (handle.destroyed) return;
      const src = X || { ctx: () => ({ D, views, V, N, chain, viewEdges, geoCache: {} }), standalone: () => '' };
      printDoc(src, model, Q, () => handle.destroy());
    });
  }
  return handle;
}
