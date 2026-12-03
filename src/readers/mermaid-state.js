import { unreadable, jsonText } from '../core/model.js';
import { mermaidFrontTitle, mermaidClip, mermaidChar, mermaidBadChar, mermaidSay, mermaidSort, mermaidText, mermaidTxt, mermaidSaid, mermaidScrub, mermaidOver, mermaidOpen } from './mermaid-front.js';
import { parseTransition, printTransition, trScan } from '../uml/transition.js';
/* ---------- Mermaid stateDiagram: a reader and a writer (notes/stage-4.md §13, S12, S22; risks.md R1 to R4, R7) ----------
   Written against Mermaid 12.3.0's state diagram page (docs/syntax/stateDiagram.md, read 13 Nov 2026) and its lexer, as
   the class and sequence readers are against theirs. Internal: the CLI (`umlimator.py import`) imports this file through
   Node; a host gets it once the registry is public. Its helpers are its own (mt...), since the readers share one scope in
   lib/umlimator-all.js.

   readMermaidState(text) -> { model, report }: a version-2 model with one `uml.state-machine` view, in model.md row 10's
   vocabulary, and a report of what was not read as written, each item { line, status, message }, status `skipped` or
   `approximated` (R1). The reader is hand-written and linear, and refuses text over MT_LIMIT characters (R2). Ids come
   from the source's names (R3): states take their names first; then, in the order they come, a scope's initial
   pseudostate is <scope>.start (the top's `start`), its final state <scope>.end, a region <state>.r<k>, a transition
   <from>-<to>, an internal transition <state>.t<k>, a note note-<n> and its line <note>-link, each the next free of
   base, base-2, base-3 ... `%% id: <id>` above a statement gives that element its id instead (`%% link-id:` a note's
   line, `%% start-id:` and `%% end-id:` the scope's [*] first named below, `%% region: <id> [name]` the region it opens),
   and `%% kind: <kind>` above a state makes it a junction, a history, a terminate, an initial pseudostate or a final
   state. It never throws.

   writeMermaidState(model, viewId?) -> text: one state machine view as Mermaid. What Mermaid cannot carry is kept in its
   comments, as the other writers do: an id the reader would not derive, as the hints above; a pseudostate Mermaid has
   no notation for under `%% kind:`, labelled ●, H, H*, ×, as is an initial pseudostate or a final state that is not the
   first of its scope, or whose lines would make [*] name another; `%% warning: Mermaid may not draw this` above a
   transition whose ends lie in different scopes (S22); an element the subset leaves out as `%% not written: <id> (<type>)`,
   and a property Mermaid has no place for as `%% not written: <id>: <what>`.

   How UML maps onto Mermaid's text, both ways:
   - `s1`, `state "Long name" as s1` a state; `state s1 { ... }` a composite state, whose body's `--` divides it into
     regions. Mermaid's names are global: a state's parent is the first body that names it, even when the top named it
     first; a body that names it again, other than one around its own, is reported;
   - `[*] --> s1` the scope's initial pseudostate, `s1 --> [*]` its final state, one of each per scope (a region is a
     scope); `<<fork>>`, `<<join>>`, `<<choice>>` those pseudostates;
   - `s1 --> s2 : text` a transition, its text read as trigger [guard] / effect (§7); `s1 : entry / x` (do, exit) that
     activity; `s1 : evt [g] / act` an internal transition; any other `s1 : text` a comment linked to s1, marked
     ext.mermaid.description, written back as it came; `note right of s1` a comment and its line;
   - `direction LR` right, `TB` down (Mermaid's default); text is decoded from Mermaid's entities (#59; #quot;) and
     <br>, which the writer uses for ; : # " < > \ and line breaks, and for a space at either end. */
const MT_LIMIT = 1 << 20; // characters; a state diagram a person writes is a few kilobytes
const MT_VIEW = 'state-diagram'; // the view's id when the source does not name it
const MT_DEEP = 64; // composites nested deeper are read flat from there (R2)
const MT_WALK = 256; // the most scopes a check walks up; past it, nothing is moved (R2)
const MT_KINDS = { junction: '●', shallowHistory: 'H', deepHistory: 'H*', terminate: '×', initial: '●', final: '◉' }; // %% kind:, and the label Mermaid shows
const MT_FORKS = ['fork', 'join', 'choice'];
const MT_ACTS = ['entry', 'do', 'exit'];
// words a line starts with that Mermaid's lexer (stateDiagram.jison) or this reader take as a statement: no state name the writer gives is one
const MT_KEYWORDS = new Set(['state', 'note', 'direction', 'title', 'classdef', 'class', 'style', 'scale', 'click', 'href', 'default', 'hide', 'acctitle', 'accdescr', 'statediagram']);
const mtId = name => String(name).replace(/->+/g, '-'); // an id never holds "->" (model.md rule 5)
const mtWord = s => { let e = 0; while (e < s.length && /[A-Za-z_]/.test(s[e])) e++; return e && !/\w/.test(s[e] ?? ' ') ? s.slice(0, e).toLowerCase() : ''; };

// the first of base, base-2, base-3 ... not in used, resuming where the last ask for base stopped (R2)
function mtFree(used, next, base) {
  let k = next.get(base) || 1, id = k > 1 ? `${base}-${k}` : base;
  while (used.has(id)) id = `${base}-${++k}`;
  next.set(base, k);
  return id;
}

// text: Mermaid's line breaks and entity codes (#quot; #lt; #59; ...); a named one Mermaid knows and this does not stays
function mtDecode(s, bad) {
  return s.replace(/<br\s?\/?>/gi, '\n').replace(/\\n/g, '\n').replace(/#(quot|lt|gt|amp|\d{1,6});/g, (all, e) =>
    ({ quot: '"', lt: '<', gt: '>', amp: '&' })[e] ?? mermaidChar(Number(e), all, bad));
}

// trigger [guard] / effect is src/uml/transition.js's (notes/stage-4.md §7.1); its parts here, the absent ones left out
const mtParts = p => { const o = {}; for (const k of ['trigger', 'guard', 'effect']) if (p[k] !== undefined) o[k] = p[k]; return o; };
const mtSame = (a, b) => a.trigger === b.trigger && a.guard === b.guard && a.effect === b.effect;
// the text of a transition's parts, or null when it would not read back as them exactly (printTransition trims them)
function mtPrint(p) {
  const text = printTransition(p);
  return text !== null && mtSame(parseTransition(text), p) ? text : null;
}
// what `s1 : text` is (§7.2): an activity, an internal transition (a trigger and a /, maybe with nothing after it), or a description
function mtLine(text) {
  const p = trScan(text);
  if (p.error || p.trigger === undefined || p.slash < 0) return { description: true };
  if (MT_ACTS.includes(p.trigger) && p.guard === undefined) return { activity: p.trigger, value: p.effect ?? '' };
  return { internal: mtParts(p) };
}

function readMermaidState(text) {
  const report = [], say = mermaidSay(report);
  const empty = () => ({ model: { schemaVersion: 2, root: MT_VIEW, nodes: [], edges: [], views: [{ id: MT_VIEW, diagram: 'uml.state-machine', direction: 'down', nodeIds: [] }] }, report });
  if (typeof text !== 'string') { say(1, 'skipped', 'the input is not text: nothing read'); return empty(); }
  if (text.length > MT_LIMIT) { say(1, 'skipped', `the input is ${text.length} characters, over the limit of ${MT_LIMIT}: nothing read`); return empty(); }
  text = mermaidScrub(text, say); // a raw character XML cannot hold as U+FFFD, said (audit 48)
  const lines = text.replace(/^\uFEFF/, '').split(/\r\n?|\n/);
  let i = 0, title;

  // front matter: its title; Mermaid's configuration is not read
  while (i < lines.length && !lines[i].trim()) i++;
  if (lines[i] && lines[i].trim() === '---') {
    let j = i + 1;
    for (; j < lines.length && lines[j].trim() !== '---'; j++) {
      const l = lines[j];
      if (!l.trim() || l.trim().startsWith('#') || /^\s/.test(l)) continue;
      const c = l.indexOf(':'), key = (c < 0 ? l : l.slice(0, c)).trim(), val = c < 0 ? '' : l.slice(c + 1).trim();
      if (key === 'title') {
        const ft = mermaidFrontTitle(lines, j); // a comment after it is not the title (audit 24); over its lines (audit 25)
        title = ft.title;
        if (ft.rest) say(j + 1, 'skipped', `front matter title: ${ft.rest}, after the quoted title, is not read`);
        j = ft.end;
      } else say(j + 1, 'skipped', `front matter ${key}: Mermaid's configuration is not read`);
    }
    if (j >= lines.length) { say(i + 1, 'skipped', 'the front matter is never closed with ---: nothing read'); return empty(); }
    i = j + 1;
  }

  // a scope is the top or one part of a composite's body: { owner, k, hint, start, end }; a state's body is the scope
  // that first named it (null: the top)
  const top = { owner: null }, states = new Map(), order = [], items = [], stack = [];
  let viewId, direction = 'down', started = false, hint = {}, block = false, note = null, flat = 0;
  const cur = () => (stack.length ? stack[stack.length - 1].cur : top);
  const up = s => s.owner.body || top;
  const depthOf = s => { let d = 0; for (; s !== top && d <= MT_DEEP + 1; d++) s = up(s); return d; };
  const inside = (s, a) => { for (let n = 0; n < MT_WALK; n++) { if (s === a) return true; if (s === top) return false; s = up(s); } return false; }; // a holds s
  const under = (s, rec) => { if (!rec.parts) return false; for (let n = 0; n < MT_WALK; n++) { if (s === top) return false; if (s.owner === rec) return true; s = up(s); } return true; }; // s is in rec's body
  const mention = (name, no) => {
    let rec = states.get(name);
    if (!rec) { rec = { name, no, node: { type: 'uml.State', label: name }, body: null, parts: null, internal: 0, acts: [] }; states.set(name, rec); order.push(rec); }
    const s = cur();
    if (s !== top && rec.body !== s) {
      if (!rec.body) { if (!under(s, rec)) rec.body = s; }
      else if (!inside(rec.body, s) && !under(s, rec)) say(no, 'approximated', `${name} is named in ${rec.body.owner.name}'s body and in ${s.owner.name}'s: it is kept in the first`);
    }
    return rec;
  };
  // the first : that starts a text, past each :::class (-1 for none)
  const textColon = t => { for (let k = 0; k < t.length; k++) if (t[k] === ':') {
    if (!t.startsWith(':::', k)) return k;
    for (k += 2; k + 1 < t.length && !/[\s:]/.test(t[k + 1]); k++);
  } return -1; };
  // a name as written: a style class after ::: is not read; null when it is not one word
  const nameOf = (raw, no, star) => { // star: [*] may stand for itself
    let s = raw.trim();
    const c = s.indexOf(':::');
    if (c >= 0) { say(no, 'skipped', `${s}: a style class is not read`); s = s.slice(0, c).trim(); }
    if (s === '[*]') return star ? s : null;
    return s && !/[\s"{}]/.test(s) ? s : null;
  };
  const open = (rec, no) => {
    const where = rec.body || cur(), dw = depthOf(where);
    if (stack.length >= MT_DEEP || dw >= MT_DEEP || depthOf(cur()) >= MT_DEEP) {
      let target = dw >= MT_DEEP ? where : cur(), dt = depthOf(target);
      while (dt > MT_DEEP && target !== top) { target = up(target); dt--; }
      if (!flat++) say(no, 'approximated', `state ${rec.name} is nested over ${MT_DEEP} deep: what it holds is read flat from there`);
      stack.push({ flat: true, cur: target, no, rec });
      return;
    }
    if (rec.parts) say(no, 'approximated', `state ${rec.name} { is opened again: what it holds is read into its last region`);
    else { rec.parts = [{ owner: rec, k: 1 }]; rec.opened = no; items.push({ kind: 'region', part: rec.parts[0] }); }
    stack.push({ rec, cur: rec.parts.at(-1), no });
  };
  const kindOf = (rec, no) => {
    const k = hint.kind;
    if (k == null) return;
    if (!Object.hasOwn(MT_KINDS, k)) return say(no, 'skipped', `%% kind: ${k}: not a kind of pseudostate`);
    rec.node = k === 'final' ? { type: 'uml.FinalState' } : { type: 'uml.Pseudostate', props: { kind: k } };
    rec.symbol = MT_KINDS[k]; rec.kindNo = no;
  };
  const declare = (rec) => { if (hint.id != null && rec.hint === undefined) rec.hint = hint.id; };
  // [*] in the current scope: its initial pseudostate as a source, its final state as a target
  const star = (from, no) => {
    const s = cur(), key = from ? 'start' : 'end';
    if (!s[key]) { s[key] = { kind: key, scope: s, no, hint: from ? hint.start : hint.end, node: from ? { type: 'uml.Pseudostate', props: { kind: 'initial' } } : { type: 'uml.FinalState' } }; items.push(s[key]); }
    return s[key];
  };

  const over = mermaidOver(lines, say);
  for (; i < lines.length; i++) {
    const no = i + 1;
    let s = lines[i].trim();
    if (note) { // a note's lines, to its end note
      if (/^end note\b/i.test(s)) { items.push(note); note = null; } else note.text.push(s);
      continue;
    }
    if (!s) continue;
    if (block) { if (s.includes('}')) block = false; continue; } // inside accDescr { ... }
    if (s.startsWith('%%')) {
      const c = s.slice(2).trim(), after = w => c.slice(w.length).trim();
      if (c.startsWith('row:') && started && /^[^:\s]+\s*:/.test(after('row:'))) s = after('row:'); // a composite state's text: Mermaid refuses it on the state
      else if (c.startsWith('{')) {
        say(no, 'skipped', 'a %%{init}%% directive: Mermaid\'s configuration is not read');
        if (!s.includes('}%%')) while (i + 1 < lines.length && !lines[++i].includes('}%%')); // over several lines: to its }%%
      } else if (/^(id|link-id|start-id|end-id):\s*$/.test(c)) say(no, 'skipped', `%% ${c} holds no id: not read`); // a blank hint is none (audit 19)
      else if (c.startsWith('id:')) hint.id = after('id:');
      else if (c.startsWith('link-id:')) hint.link = after('link-id:');
      else if (c.startsWith('start-id:')) hint.start = after('start-id:');
      else if (c.startsWith('end-id:')) hint.end = after('end-id:');
      else if (c.startsWith('kind:')) hint.kind = after('kind:');
      else if (c.startsWith('region:')) {
        const r = after('region:'), sp = r.search(/\s/), part = cur();
        if (part === top || stack.at(-1).flat) say(no, 'skipped', '%% region: outside a composite state: not read');
        else part.hint = { id: sp < 0 ? r : r.slice(0, sp), name: sp < 0 ? undefined : mtDecode(r.slice(sp).trim(), code => say(no, 'approximated', mermaidBadChar(code))) };
      }
      if (s.startsWith('%%')) continue;
    }
    if (!started) {
      if (!/^stateDiagram(-v2)?$/i.test(s)) { say(no, 'skipped', 'not a Mermaid stateDiagram: nothing read'); return empty(); }
      started = true; viewId = hint.id; hint = {};
      if (viewId != null && mtId(viewId) !== viewId) { say(no, 'approximated', `%% id: ${viewId}: an id holds no "->", so the view is ${mtId(viewId)}`); viewId = mtId(viewId); }
      continue;
    }
    // state "description" as name: a description left open goes on over the lines to its closing quote, as Mermaid's
    // string token; a state's : text and a note's never do (audit 49)
    if (/^state\s+"/i.test(s) && mermaidOpen(s)) { const raw = lines[i].trimStart(), o = over(i, raw.startsWith('%%') ? s : raw); if (o) ({ s, i } = o); }
    const word = mtWord(s), rest = s.slice(word.length).trim(), arrow = s.indexOf('-->'), colon = textColon(s);
    if (s.startsWith('}')) {
      const o = stack.pop();
      if (!o) say(no, 'skipped', 'a } that closes nothing');
      else if (o.flat) flat--;
      const tail = s.slice(1).trim();
      if (tail) say(no, 'skipped', `"${s}": the text after } is not read`);
    } else if (s === '--') {
      const o = stack.at(-1);
      if (!o || o.flat) say(no, 'skipped', '-- outside a composite state: not read');
      else { const part = { owner: o.rec, k: o.rec.parts.length + 1 }; o.rec.parts.push(part); items.push({ kind: 'region', part }); o.cur = part; }
    } else if (word === 'state') {
      let label, k = 0, name;
      if (rest.startsWith('"')) {
        const q = rest.indexOf('"', 1), as = q < 0 ? null : /^\s*as\s+/i.exec(rest.slice(q + 1));
        if (!as) { say(no, 'skipped', `state ${rest}: a "description" with no as <name>`); hint = {}; continue; }
        label = mtDecode(rest.slice(1, q), code => say(no, 'approximated', mermaidBadChar(code))); k = q + 1 + as[0].length;
      }
      let e = k;
      while (e < rest.length && !/[\s{]/.test(rest[e])) e++;
      name = nameOf(rest.slice(k, e), no);
      const tail = rest.slice(e).trim(), fork = /^(?:<<(fork|join|choice)>>|\[\[(fork|join|choice)\]\])$/i.exec(tail);
      if (!name || (tail && tail !== '{' && !fork)) { say(no, 'skipped', `state ${rest} is not understood`); hint = {}; continue; }
      const rec = mention(name, no);
      declare(rec);
      if (fork) rec.node = { type: 'uml.Pseudostate', props: { kind: (fork[1] || fork[2]).toLowerCase() } };
      else kindOf(rec, no);
      if (label !== undefined && rec.node.type === 'uml.State') rec.node.label = label;
      else if (label !== undefined && label !== rec.symbol) rec.node.label = label;
      if (tail === '{') open(rec, no);
    } else if (word === 'note') {
      const side = /^(left|right) of\s+/i.exec(rest);
      if (!side) { say(no, 'skipped', `note ${rest}: a note not beside a state is not read`); hint = {}; continue; }
      const after = rest.slice(side[0].length), c = after.indexOf(':'), name = nameOf(c < 0 ? after : after.slice(0, c), no);
      if (!name) { say(no, 'skipped', `note ${rest}: names no state`); hint = {}; continue; }
      if (side[1].toLowerCase() === 'left') say(no, 'approximated', `note left of ${name}: the side is not kept`);
      const rec = { kind: 'note', target: mention(name, no), no, hint: hint.id, link: hint.link, text: [] };
      if (c >= 0) { rec.text.push(after.slice(c + 1).trim()); items.push(rec); } else note = rec;
    } else if (word === 'direction') {
      const d = rest.toUpperCase();
      if (stack.length) say(no, 'approximated', `direction ${rest} inside a composite state is not kept: the view has one direction`);
      else if (d === 'TB' || d === 'TD') direction = 'down';
      else if (d === 'LR') direction = 'right';
      else if (d === 'BT' || d === 'RL') { direction = d === 'BT' ? 'down' : 'right'; say(no, 'approximated', `direction ${d} is drawn ${direction === 'down' ? 'top to bottom' : 'left to right'}`); }
      else say(no, 'skipped', `direction ${rest}: not a direction`);
    } else if (word === 'title') title = mtDecode(rest.replace(/^:/, '').trim(), code => say(no, 'approximated', mermaidBadChar(code)));
    else if (['classdef', 'class', 'style'].includes(word)) say(no, 'skipped', `${word === 'classdef' ? 'classDef' : word} ${rest}: styles are not read`);
    else if (word === 'hide' || word === 'scale' || word === 'click') say(no, 'skipped', `${s}: not read`);
    else if (word === 'acctitle' || word === 'accdescr') {
      say(no, 'skipped', `${word === 'acctitle' ? 'accTitle' : 'accDescr'}: accessibility text is not read`);
      if (word === 'accdescr' && s.includes('{') && !s.includes('}')) block = true;
    } else if (arrow >= 0 && !(colon >= 0 && colon < arrow)) { // a transition: its label starts at the first : after the target
      const left = s.slice(0, arrow), after = s.slice(arrow + 3);
      const c = textColon(after);
      let target = c < 0 ? after : after.slice(0, c);
      const pct = target.indexOf('%%');
      if (pct >= 0) target = target.slice(0, pct);
      const a = nameOf(left, no, true), b = nameOf(target, no, true);
      if (!a || !b) { say(no, 'skipped', `"${mermaidClip(s)}" is not understood`); hint = {}; continue; }
      const from = a === '[*]' ? star(true, no) : mention(a, no), to = b === '[*]' ? star(false, no) : mention(b, no);
      items.push({ kind: 'trans', no, from, to, what: `${a} --> ${b}`, text: c < 0 ? '' : mtDecode(after.slice(c + 1).trim(), code => say(no, 'approximated', mermaidBadChar(code))), hint: hint.id });
    } else if (colon > 0) { // s1 : text
      const name = nameOf(s.slice(0, colon), no), codes = [], rawText = s.slice(colon + 1).trim(), t = mtDecode(rawText, code => codes.push(code));
      if (!name) { say(no, 'skipped', `"${mermaidClip(s)}" is not understood`); hint = {}; continue; }
      if (!rawText) { say(no, 'skipped', `${name} : has no text: not read`); hint = {}; continue; } // no empty description (audit 56)
      const rec = mention(name, no), line = mtLine(t);
      if (line.activity || line.internal) for (const code of codes) say(no, 'approximated', mermaidBadChar(code)); // a description's are said when its note is read
      if (line.activity) {
        if (rec.acts.some(a => a.activity === line.activity)) say(no, 'approximated', `${name} : ${line.activity}: a second ${line.activity} replaces the first`);
        rec.acts.push({ ...line, no });
      } else if (line.internal) items.push({ kind: 'internal', rec, no, props: line.internal, hint: hint.id });
      else items.push({ kind: 'note', target: rec, no, hint: hint.id, link: hint.link, text: [rawText], desc: true });
    } else {
      const pct = s.indexOf('%%'), name = nameOf(pct < 0 ? s : s.slice(0, pct), no);
      if (!name) say(no, 'skipped', `"${mermaidClip(s)}" is not understood`);
      else { const rec = mention(name, no); declare(rec); kindOf(rec, no); }
    }
    hint = {};
  }
  if (!started) { say(1, 'skipped', 'not a Mermaid stateDiagram: nothing read'); return empty(); }
  if (note) { say(note.no, 'approximated', 'a note with no end note: read to the end'); items.push(note); }
  for (const o of stack) if (!o.flat) say(o.no, 'approximated', `state ${o.rec.name} { is never closed: read to the end`);
  // reverse-grafting (a composite opened before being placed in a deep state) can push its subtree past MT_DEEP: cap once in linear time
  const dp = new Map([[top, 0]]);
  const sDepth = s0 => {
    if (!s0) return 0;
    if (dp.has(s0)) return dp.get(s0);
    const path = [], on = new Set();
    let s = s0;
    while (!dp.has(s)) { if (on.has(s)) { dp.set(s, Infinity); break; } on.add(s); path.push(s); s = up(s); }
    let d = dp.get(s);
    for (let k = path.length - 1; k >= 0; k--) dp.set(path[k], d = d + 1);
    return dp.get(s0);
  };
  let needCap = false;
  for (const rec of order) if ((rec.body && sDepth(rec.body) > MT_DEEP) || (rec.parts && rec.parts.some(p => sDepth(p) > MT_DEEP))) { needCap = true; break; }
  if (needCap) {
    const capped = new Map([[top, top]]);
    const capScope = s0 => {
      if (!s0 || s0 === top) return top;
      if (sDepth(s0) <= MT_DEEP) return s0;
      if (capped.has(s0)) return capped.get(s0);
      const path = [], on = new Set();
      let s = s0;
      while (s !== top && sDepth(s) > MT_DEEP && !capped.has(s) && !on.has(s)) { on.add(s); path.push(s); s = up(s); }
      const target = on.has(s) ? top : sDepth(s) <= MT_DEEP ? s : capped.get(s);
      for (const x of path) capped.set(x, target);
      return target;
    };
    for (const rec of order) {
      if (rec.parts && rec.parts.some(p => sDepth(p) > MT_DEEP)) {
        if (!flat++) say(rec.no, 'approximated', `state ${rec.name} is nested over ${MT_DEEP} deep: what it holds is read flat from there`);
        rec.parts = null;
        rec.opened = 0;
      }
      if (rec.body && sDepth(rec.body) > MT_DEEP) rec.body = capScope(rec.body);
    }
    const seenStar = { start: new Map(), end: new Map() }, starMap = new Map(), kept = [];
    for (const x of items) {
      if (x.kind === 'region') {
        if (sDepth(x.part) <= MT_DEEP) kept.push(x);
        continue;
      }
      if (x.kind === 'start' || x.kind === 'end') {
        if (sDepth(x.scope) > MT_DEEP) x.scope = capScope(x.scope);
        const bucket = seenStar[x.kind], prev = bucket.get(x.scope);
        if (prev) { starMap.set(x, prev); continue; }
        bucket.set(x.scope, x);
      }
      kept.push(x);
    }
    if (starMap.size) {
      const nodeMap = new Map([...starMap].map(([a, b]) => [a.node, b]));
      for (const x of kept) if (x.kind === 'trans') {
        if (starMap.has(x.from)) x.from = starMap.get(x.from);
        else if (nodeMap.has(x.from.node)) x.from = nodeMap.get(x.from.node);
        if (starMap.has(x.to)) x.to = starMap.get(x.to);
        else if (nodeMap.has(x.to.node)) x.to = nodeMap.get(x.to.node);
      }
    }
    items.length = 0;
    items.push(...kept);
  }
  // only a state holds activities, internal transitions and a body: on a pseudostate or a final state they are reported,
  // and what its body holds is read into the scope around it
  const isState = rec => rec.node.type === 'uml.State', what = rec => (rec.node.type === 'uml.FinalState' ? 'a final state' : `${/^[aeiou]/.test(rec.node.props.kind) ? 'an' : 'a'} ${rec.node.props.kind} pseudostate`);
  const real = s => { for (let n = 0; n < MT_WALK && s !== top && !isState(s.owner); n++) s = up(s); return s === top || isState(s.owner) ? s : top; }; // the scope a body of a non-state stands for
  // a kind its scope cannot hold, from a %% kind: hint (by hand, or the text of a view that hides a composite but shows
  // what it holds): a history at the top, or a second initial (after the scope's [*]) or history of one kind in a scope, is
  // read as a state and said (history-owner, initial-one, history-one; audit 44). Again until none is left, as a state
  // that held a body makes that body a scope of its own
  for (let again = true; again;) { again = false;
    const held = new Map(), hold = (s, k) => { const h = held.get(s) || new Set(); held.set(s, h); return !h.has(k) && !!h.add(k); };
    for (const x of items) if (x.kind === 'start') hold(real(x.scope), 'initial');
    for (const rec of order) { const k = rec.kindNo != null && rec.node.type === 'uml.Pseudostate' ? rec.node.props.kind : null;
      if (k !== 'initial' && k !== 'shallowHistory' && k !== 'deepHistory') continue;
      const s = real(rec.body || top), where = s === top ? 'at the top' : `in ${s.owner.name}`;
      const why = k !== 'initial' && s === top ? 'a history at the top, and only a state or a region holds one' : hold(s, k) ? null : `a second ${k} pseudostate ${where}`;
      if (!why) continue;
      rec.node = { type: 'uml.State', label: rec.node.label ?? rec.symbol }; again = true;
      say(rec.kindNo, 'approximated', `%% kind: ${k}: ${rec.name} would be ${why}: it is read as a state`); } }
  for (const rec of order) {
    if (isState(rec)) { for (const a of rec.acts) rec.node.props = { ...rec.node.props, [a.activity]: a.value }; continue; }
    for (const a of rec.acts) say(a.no, 'approximated', `${rec.name} : ${a.activity}: ${rec.name} is ${what(rec)}, which has no activity: not read`);
    if (rec.opened) say(rec.opened, 'approximated', `state ${rec.name} {: ${rec.name} is ${what(rec)}, which holds nothing: what its body holds is read into the scope around it`);
  }

  // ids: states by their names first; then, in the order they come, regions, [*], transitions, internal transitions, notes
  const used = new Set(), next = new Map();
  const take = (h, base, no, what) => {
    if (h != null && h !== '') {
      const t = mtId(h);
      if (t !== h) say(no, 'approximated', `%% id: ${h}: an id holds no "->", so it is ${t}`);
      if (!used.has(t)) { used.add(t); return t; }
      const id = mtFree(used, next, base); used.add(id);
      say(no, 'approximated', `%% id: ${t} is taken, so ${what} is ${id}`);
      return id;
    }
    const id = mtFree(used, next, base); used.add(id);
    return id;
  };
  for (const rec of order) {
    rec.node.id = take(rec.hint, mtId(rec.name), rec.no, `state ${rec.name}`);
    if (rec.hint == null && rec.node.id !== rec.name) say(rec.no, 'approximated', `state ${rec.name}: ${mtId(rec.name) !== rec.name ? 'an id holds no "->"' : 'its name is another\'s id'}, so it is ${rec.node.id}`);
  }
  const regioned = rec => isState(rec) && rec.parts && (rec.parts.length > 1 || !!rec.parts[0].hint);
  const scopeId = s => (s = real(s), s === top ? '' : regioned(s.owner) ? s.id : s.owner.node.id);
  const nodes = order.map(r => r.node), edges = [];
  let notes = 0;
  for (const x of items) {
    if (x.kind === 'region') {
      if (!regioned(x.part.owner)) continue;
      const p = x.part, o = p.owner.node;
      p.id = take(p.hint?.id, `${o.id}.r${p.k}`, p.owner.no, `a region of ${o.id}`);
      (o.members ||= []).push({ id: p.id, type: 'uml.Region', ...(p.hint?.name ? { label: p.hint.name } : {}) });
    } else if (x.kind === 'start' || x.kind === 'end') {
      const sid = scopeId(x.scope);
      x.node.id = take(x.hint, sid ? `${sid}.${x.kind}` : x.kind, x.no, `the ${x.kind === 'start' ? 'initial' : 'final'} state of ${sid || 'the top'}`);
      if (sid) x.node.parent = sid;
      nodes.push(x.node);
    } else if (x.kind === 'trans') {
      const e = { id: take(x.hint, mtId(`${x.from.node.id}-${x.to.node.id}`), x.no, x.what), type: 'uml.Transition', from: x.from.node.id, to: x.to.node.id };
      if (x.text) {
        const p = parseTransition(x.text, 'its text is not trigger [guard] / effect');
        if (p.error) { e.props = { trigger: x.text }; e.ext = { mermaid: { label: x.text } }; say(x.no, 'approximated', `${x.what}: ${p.error}: it is kept as its trigger`); }
        else if (Object.keys(mtParts(p)).length) e.props = mtParts(p);
      }
      edges.push(e);
    } else if (x.kind === 'internal') {
      const o = x.rec.node;
      if (!isState(x.rec)) { say(x.no, 'approximated', `${x.rec.name} : ${mtPrint(x.props) ?? 'an internal transition'}: ${x.rec.name} is ${what(x.rec)}, which has no internal transition: not read`); continue; }
      (o.members ||= []).push({ id: take(x.hint, `${o.id}.t${++x.rec.internal}`, x.rec.no, `an internal transition of ${o.id}`), type: 'uml.InternalTransition', props: x.props });
    } else {
      const label = mtDecode(x.text.join('\n'), code => say(x.no, 'approximated', mermaidBadChar(code))), c = { id: take(x.hint, `note-${++notes}`, x.no, 'a note'), type: 'uml.Comment', ...(label ? { label } : {}), ...(x.desc ? { ext: { mermaid: { description: true } } } : {}) };
      nodes.push(c);
      edges.push({ id: take(x.link, `${c.id}-link`, x.no, "a note's line"), type: 'uml.CommentLink', from: c.id, to: x.target.node.id });
    }
  }
  for (const rec of order) if (rec.body && scopeId(rec.body)) rec.node.parent = scopeId(rec.body);
  for (const n of nodes) if (n.members) n.members.sort((a, b) => (a.type === b.type ? 0 : a.type === 'uml.Region' ? -1 : 1)); // regions, then internal transitions

  const view = { id: viewId || MT_VIEW, diagram: 'uml.state-machine', ...(title ? { title } : {}), ...(direction === 'down' ? { direction } : {}), nodeIds: nodes.map(n => n.id) };
  mermaidSort(report); // by line, stable: one line's items keep their order
  return { model: { schemaVersion: 2, ...(title ? { title } : {}), root: view.id, nodes, edges, views: [view] }, report };
}

function writeMermaidState(model, viewId) { // it never throws: what a host built that breaks it is said in one comment
  try { return mtWrite(model, viewId); } catch (e) {
    let why = '(unreadable)';
    try { why = mermaidTxt(e && e.message || e).split('\n')[0]; } catch { try { why = mermaidTxt(e).split('\n')[0]; } catch {} }
    return `%% not written: the model (${why})\n`;
  }
}

function mtWrite(model, viewId) {
  // the model as validate() reads it: a value String() throws on (JSON's {"toString":1}) left out (audit 23)
  model = unreadable(model).model;
  const m = model && typeof model === 'object' ? model : {}, arr = x => (Array.isArray(x) ? x : []), isObj = x => !!x && typeof x === 'object';
  // text of any value: an object whose toString is no function (JSON's {"toString":1}) gives its tag, not a throw (audit 23)
  const txt = mermaidTxt;
  const flat = s => txt(s).replace(/\r\n|\r|\n/g, '\\n'), has = x => x != null && x !== '', str = x => typeof x === 'string';
  const views = arr(m.views).filter(isObj);
  const view = viewId != null ? views.find(v => v.id === viewId) : views.find(v => v.diagram === 'uml.state-machine');
  if (viewId != null && !view) return `%% not written: view ${flat(viewId)}, which the model does not have\n`;
  if (!view) return '%% not written: the model, which has no uml.state-machine view\n';
  if (view.diagram !== 'uml.state-machine') return `%% not written: view ${flat(view.id)}, a ${mermaidSaid(view.diagram)} view, not a uml.state-machine one\n`;
  // text: Mermaid's own characters as entities, a line break as <br>, a space at either end as an entity, which the
  // reader's trim keeps, and the space after "direction", which Mermaid's lexer takes anywhere in a line
  const ent = c => `#${c.codePointAt(0)};`;
  const enc = s => txt(s).replace(/[#;:"<>\\\r]/g, ent).replace(/\n/g, '<br>').replace(/^\s|\s$/g, ent).replace(/(direction)(\s)/gi, (_, w, c) => w + ent(c));
  const okId = id => str(id) && id !== '' && id.trim() === id && !/[\r\n]/.test(id) && !id.includes('->'); // a hint keeps it
  const out = [], notWritten = [], skip = x => notWritten.push(`${flat(x.id)} (${flat(x.type)})`), lose = (id, what) => notWritten.push(`${flat(id)}: ${flat(what)}`);
  // a label written as text: a number or true is (audit 30); another (an object, a list) is not written and is said, as
  // validate() quotes it, never as [object Object] (audit 89)
  const said = (x, then = '') => (has(x.label) && !str(mermaidText(x.label)) ? (lose(x.id, `label ${jsonText(x.label)}, which is not text${then}`), undefined) : x.label);
  // the title as text (a number or true too, audit 23), as it is only when YAML reads it as text: a letter first, and
  // not one of YAML's null or boolean words; a title that is no text is not written
  const word = x => ['string', 'number', 'boolean'].includes(typeof x) ? String(x) : '', title = word(view.title) || word(m.title);
  const yamlText = t => /^\p{L}[\p{L}\p{N} _.,()-]*$/u.test(t) && !t.endsWith(' ') && !/^(null|true|false|yes|no|on|off|y|n)$/i.test(t) ? t : JSON.stringify(t);
  if (title) out.push('---', `title: ${yamlText(title)}`, '---');
  if (view.id !== MT_VIEW) { if (!okId(view.id)) lose(view.id, "the view's id, which a hint cannot carry"); else out.push(`%% id: ${view.id}`); }
  out.push('stateDiagram-v2', view.direction === 'down' ? '  direction TB' : '  direction LR');

  // what is written: the view's states, pseudostates, final states and comments
  const byId = new Map();
  for (const n of arr(m.nodes)) if (isObj(n) && !byId.has(n.id)) byId.set(n.id, n);
  if (view) for (const n of arr(view.nodes)) if (isObj(n) && !byId.has(n.id)) byId.set(n.id, n); // a card the view alone holds (view.nodes), written as a model one (audit 22)
  const nodes = [], comments = [], shown = new Set();
  for (const id of arr(view.nodeIds)) {
    const n = byId.get(id);
    if (!n || shown.has(id)) continue;
    const kind = n.props?.kind, ok = okId(n.id) && (n.type === 'uml.State' || n.type === 'uml.FinalState' || n.type === 'uml.Comment'
      || (n.type === 'uml.Pseudostate' && (MT_FORKS.includes(kind) || (kind !== 'final' && Object.hasOwn(MT_KINDS, kind)))));
    if (!ok) { skip(n); continue; }
    shown.add(id); (n.type === 'uml.Comment' ? comments : nodes).push(n);
  }
  const isNode = new Set(nodes.map(n => n.id)), stateOf = new Map(nodes.filter(n => n.type === 'uml.State').map(n => [n.id, n]));
  const regionsOf = new Map(), regionAt = new Map(); // a state's regions; a region's id -> its state
  for (const st of stateOf.values()) {
    let rs = arr(st.members).filter(x => isObj(x) && x.type === 'uml.Region');
    rs = rs.filter(r => { const bad = !str(r.id) || regionAt.has(r.id) || isNode.has(r.id); if (bad) lose(st.id, `region ${mermaidSaid(r.id)}, whose id the reader cannot carry`); else regionAt.set(r.id, st); return !bad; });
    // a %% region: hint (one region, an id not the reader's own <state>.r<k>, a label) is split at its first space, so only
    // a region that needs one must have an id with no space; one the reader derives is written as a plain -- (audit 31).
    // Each refusal moves the regions after it, so again until none is refused
    for (let again = true; again;) { again = false;
      rs = rs.filter((r, k) => { const hint = rs.length === 1 || r.id !== `${st.id}.r${k + 1}` || has(r.label); if (!hint || (okId(r.id) && !/\s/.test(r.id))) return true;
        lose(st.id, `region ${mermaidSaid(r.id)}, whose id the reader cannot carry`); regionAt.delete(r.id); again = true; return false; }); }
    regionsOf.set(st.id, rs);
  }
  // each node's scope: '' the top, a state's id (no regions), or a region's id; a parent the view does not show is the top
  const keyOf = new Map();
  for (const n of nodes) {
    let k = n.parent ?? '';
    if (regionAt.has(k)) { /* a region */ } else if (stateOf.has(k) && k !== n.id) { const rs = regionsOf.get(k); if (rs.length) { lose(n.id, `its parent ${k} has regions: written in the first`); k = rs[0].id; } }
    else { if (k !== '') lose(n.id, `parent ${mermaidSaid(k)}, not a state in the view: written at the top`); k = ''; }
    keyOf.set(n.id, k);
  }
  const ownerOf = k => (regionAt.has(k) ? regionAt.get(k) : stateOf.get(k)); // the state a scope is in
  const outer = k => keyOf.get(ownerOf(k).id); // the scope around the state that holds k
  const depth = new Map([['', 0]]); // a scope's depth in composites, each worked out once; Infinity in a cycle of parents
  const depthOf = k0 => {
    const path = [], on = new Set();
    for (let k = k0; !depth.has(k); k = outer(k)) { if (on.has(k)) { depth.set(k, Infinity); break; } on.add(k); path.push(k); }
    for (let j = path.length - 1; j >= 0; j--) if (!depth.has(path[j])) depth.set(path[j], depth.get(outer(path[j])) + 1);
    return depth.get(k0);
  };
  // collect all deep/cyclic nodes before mutating keyOf so unvisited descendants do not recompute against reset parents
  for (const n of nodes.filter(n => depthOf(keyOf.get(n.id)) > MT_DEEP)) { // a cycle of parents, or a nest too deep for the reader, is written at the top
    lose(n.id, `parent ${flat(n.parent)}: it is nested over ${MT_DEEP} deep or in itself, so it is written at the top`); keyOf.set(n.id, '');
  }
  const chain = k => { const c = [k]; while (k !== '' && c.length <= MT_DEEP + 1) c.push(k = outer(k)); return c; };
  const kids = new Map();
  for (const n of nodes) { const k = keyOf.get(n.id); if (!kids.has(k)) kids.set(k, []); kids.get(k).push(n); }

  // the transitions; each initial pseudostate and final state that can be its scope's [*]
  const edgeById = new Map(), trans = [], links = new Map(), inView = new Set(arr(view.nodeIds));
  for (const x of arr(m.edges)) if (isObj(x) && str(x.id) && !edgeById.has(x.id)) edgeById.set(x.id, x);
  // the lines the view draws (stLines): those it lists, a model one by id and one of its own as itself, each id once; with
  // no list, the model's (audit 22: a list was not read, so a line it hid was written and one of its own was lost)
  const hasList = Array.isArray(view.edges), seenObjs = new Set(), seenIds = new Set();
  const rawEdges = hasList ? view.edges.map(e => (typeof e === 'string' ? edgeById.get(e) : e)) : arr(m.edges);
  for (const x of rawEdges) {
    if (!isObj(x)) continue;
    if (hasList) {
      if (seenObjs.has(x)) continue;
      seenObjs.add(x);
    }
    if (str(x.id)) {
      if (seenIds.has(x.id)) {
        if (inView.has(x.from) || inView.has(x.to)) skip(x);
        continue;
      }
      seenIds.add(x.id);
    }
    if (x.type === 'uml.CommentLink' && shown.has(x.from) && shown.has(x.to)) { if (!links.has(x.from)) links.set(x.from, []); links.get(x.from).push(x); continue; }
    if (!(inView.has(x.from) || inView.has(x.to))) continue; // a line between two skipped nodes is still the view's, and reported
    if (x.type === 'uml.Transition' && isNode.has(x.from) && isNode.has(x.to) && okId(x.id)) trans.push(x); else skip(x);
  }
  const ins = new Map(), outs = new Map(), push = (map, k, x) => { if (!map.has(k)) map.set(k, []); map.get(k).push(x); };
  for (const t of trans) { push(outs, t.from, t); push(ins, t.to, t); }
  const stars = new Map(), scopeStar = new Set(); // node -> 'start' | 'end'; the scopes whose [*] is taken
  // of two that can be one scope's [*], the one with the id the reader gives [*] (start, end, <scope>.start, ...), else the
  // lowest id, so a write -> read -> write cycle picks the same one (audit 75: node order chose it, and the reader puts
  // the one written as a state first, so the choice flipped on every cycle)
  const own = (n, pass) => { const k = keyOf.get(n.id); return n.id === (k ? `${k}.${pass}` : pass) ? 0 : 1; };
  const rank = pass => [...nodes].sort((a, b) => own(a, pass) - own(b, pass) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const pass of ['start', 'end']) for (const n of rank(pass)) {
    const k = keyOf.get(n.id), initial = pass === 'start';
    if (!(initial ? n.type === 'uml.Pseudostate' && n.props.kind === 'initial' : n.type === 'uml.FinalState') || has(n.label) || n.members || Object.keys(n.props || {}).some(p => p !== 'kind')) continue;
    const mine = initial ? outs.get(n.id) : ins.get(n.id), others = initial ? ins.get(n.id) : outs.get(n.id), key = `${k}\0${pass}`;
    const near = t => { const o = initial ? t.to : t.from; return chain(keyOf.get(o)).includes(k) && (initial || stars.get(o) !== 'start' || keyOf.get(o) === k); };
    if (!mine || others || scopeStar.has(key) || !mine.every(near)) continue;
    stars.set(n.id, pass); scopeStar.add(key);
  }
  // a pseudostate the reader would read as a second initial, or history of its kind, in its scope, or a history at the
  // top (where a view that hides a composite but shows what it holds puts them): written as a state, and said (audit 44)
  const plain = new Map(), held = new Set([...scopeStar].filter(x => x.endsWith('\0start')).map(x => x.slice(0, -5) + 'initial'));
  for (const n of nodes) { const k = n.type === 'uml.Pseudostate' && !stars.has(n.id) ? n.props.kind : null, key = `${keyOf.get(n.id)}\0${k}`;
    if (k !== 'initial' && k !== 'shallowHistory' && k !== 'deepHistory') continue;
    if (k !== 'initial' && keyOf.get(n.id) === '') plain.set(n.id, 'a history at the top, and only a state or a region holds one');
    else if (held.has(key)) plain.set(n.id, `a second ${k} pseudostate ${keyOf.get(n.id) === '' ? 'at the top' : `in ${keyOf.get(n.id)}`}`);
    else held.add(key); }
  // each transition where the reader finds its ends: [*] in its own scope; any other in the scope around both ends (and
  // around a state whose regions it crosses), so it names no state in a body that is not around it
  const transAt = new Map();
  for (const t of trans) {
    let k;
    if (stars.get(t.from) === 'start') k = keyOf.get(t.from);
    else if (stars.get(t.to) === 'end') k = keyOf.get(t.to);
    else { const a = new Set(chain(keyOf.get(t.from))); k = chain(keyOf.get(t.to)).find(x => a.has(x)) ?? ''; }
    push(transAt, k, t);
  }

  // names: an id Mermaid reads as one word, else one made of it (and its id as a hint)
  const safe = id => /^[\p{L}\p{N}_.]+$/u.test(id) && !MT_KEYWORDS.has(mtWord(id));
  const names = new Map(), taken = new Set(nodes.map(n => n.id).filter(safe));
  for (const n of nodes) {
    if (stars.has(n.id)) continue;
    if (safe(n.id)) { names.set(n.id, n.id); continue; }
    let base = n.id.replace(/[^\p{L}\p{N}_.]+/gu, '_').replace(/^[_.]+|[_.]+$/g, ''), name, k = 1;
    if (!safe(base)) base = 'S_' + base;
    for (name = base; taken.has(name); name = `${base}_${++k}`);
    taken.add(name); names.set(n.id, name);
  }

  // the ids as the reader derives them, in the order it meets them: the hint, when one is needed
  const used = new Set(nodes.filter(n => !stars.has(n.id)).map(n => n.id)), next = new Map();
  const idOf = (id, base) => { const d = mtFree(used, next, base); used.add(id); return d === id ? null : id; };
  const put = (depth, ...xs) => out.push(...xs.map(x => '  '.repeat(depth + 1) + x));
  const internals = new Map(), seenStar = new Set();
  let notes = 0;
  const inners = new Set(); // composites, whose text Mermaid 12.3.0 refuses beside a label ("Group nodes can only have label"): written as %% row:
  const textLine = (n, text) => `${inners.has(n.id) ? '%% row: ' : ''}${names.get(n.id)} : ${enc(text)}`;
  const notesOn = new Map(); // a written node -> the comments on it: each with one line, from it
  for (const c of comments) {
    const ls = links.get(c.id) || [], to = ls[0]?.to;
    if (ls.length !== 1 || !okId(ls[0].id) || !isNode.has(to) || stars.has(to)) { skip(c); ls.forEach(skip); continue; }
    push(notesOn, to, c);
  }
  // ext: what the reader keeps under ext.mermaid (one key) is written back; anything else under ext is named
  const lostExt = (x, keep) => { const e = x.ext; if (e === undefined) return; const me = isObj(e) && isObj(e.mermaid) ? e.mermaid : {};
    if (!isObj(e) || Object.keys(e).some(k => k !== 'mermaid') || Object.keys(me).some(k => k !== keep)) lose(x.id, keep ? `ext, but for ext.mermaid.${keep}` : 'ext'); };
  const writeComments = (n, d) => {
    for (const c of notesOn.get(n.id) || []) {
      const link = links.get(c.id)[0], ch = idOf(c.id, `note-${++notes}`), lh = idOf(link.id, `${c.id}-link`), desc = c.ext?.mermaid?.description === true;
      const heads = [...(ch ? [`%% id: ${ch}`] : []), ...(lh ? [`%% link-id: ${lh}`] : [])], cl = said(c);
      if (desc && has(cl) && mtLine(txt(cl)).description) put(d, ...heads, textLine(n, cl));
      else {
        // a note with no text reads back as the comment it is: said only of a description, which is written as a note (audit 56)
        if (desc) lose(c.id, has(cl) ? 'its text reads as an activity or a transition, so it is written as a note' : 'a description with no text, so it is written as a note');
        put(d, ...heads, `note right of ${names.get(n.id)} : ${has(cl) ? enc(cl) : ''}`);
      }
      Object.keys(c).filter(p => !['id', 'type', 'label', 'ext'].includes(p)).forEach(p => lose(c.id, p));
      lostExt(c, 'description');
      // its line carries only its ends: anything else on it named too (audit 78: a label, props or ext went without a word)
      Object.keys(link).filter(p => !['id', 'type', 'from', 'to', 'ext'].includes(p)).forEach(p => lose(link.id, p));
      lostExt(link);
    }
  };
  // a key Mermaid has no place for on a state, a pseudostate, a region or an internal transition (opensView, what, change,
  // sublabel, stereotype ...): named, as the transitions' and comments' are, never dropped without a word (audit 56)
  const MT_MORE = q => Object.keys(q).filter(x => !['trigger', 'guard', 'effect'].includes(x)); // what a transition's text holds no place for
  const lostKeys = (x, keys) => Object.keys(x).filter(k => !keys.includes(k)).forEach(k => lose(x.id, k));
  const NODE_KEYS = ['id', 'type', 'label', 'parent', 'props', 'members', 'ext'];
  const writeNode = (n, d) => {
    lostKeys(n, NODE_KEYS);
    const name = names.get(n.id), heads = n.id !== name ? [`%% id: ${n.id}`] : [], kind = n.props?.kind;
    if (n.type === 'uml.Pseudostate' && MT_FORKS.includes(kind)) {
      if (has(n.label)) lose(n.id, `label ${mermaidSaid(n.label)}`); // as validate() quotes it (audit 32)
      put(d, ...heads, `state ${name} <<${kind}>>`);
    } else if (plain.has(n.id)) {
      lose(n.id, `it would be ${plain.get(n.id)}: written as a state`);
      const l = said(n);
      put(d, ...heads, `state "${enc(has(l) ? l : MT_KINDS[kind])}" as ${name}`);
    } else if (n.type !== 'uml.State') {
      const k = n.type === 'uml.FinalState' ? 'final' : kind, l = said(n, ', read as none');
      if (has(l) && l === MT_KINDS[k]) lose(n.id, `label ${flat(l)}, read as none`);
      put(d, ...heads, `%% kind: ${k}`, `state "${enc(has(l) ? l : MT_KINDS[k])}" as ${name}`);
    } else {
      const rs = regionsOf.get(n.id), inner = rs.length > 0 || kids.has(n.id);
      if (inner) inners.add(n.id);
      if (!has(n.label)) lose(n.id, 'no label, read as its name');
      const l = said(n, ', read as its name'), head = has(l) && l !== name ? `state "${enc(l)}" as ${name}` : inner ? `state ${name}` : name;
      if (!inner) put(d, ...heads, head);
      else {
        put(d, ...heads, head + ' {');
        if (!rs.length) writeScope(n.id, d + 1);
        rs.forEach((r, k) => {
          if (k) put(d + 1, '--');
          const h = idOf(r.id, `${n.id}.r${k + 1}`);
          if (r.label === '') lose(r.id, 'an empty label');
          lostKeys(r, ['id', 'type', 'label']);
          const rl = said(r);
          if (rs.length === 1 || h || has(r.label)) put(d + 1, `%% region: ${r.id}${has(rl) ? ' ' + enc(rl) : ''}`);
          writeScope(r.id, d + 1);
        });
        put(d, '}');
      }
      const p = isObj(n.props) ? n.props : {};
      for (const a of MT_ACTS) if (p[a] !== undefined) {
        const v = p[a], line = str(v) && mtLine(`${a} / ${v}`);
        if (line && line.activity === a && line.value === v) put(d, textLine(n, `${a} / ${v}`)); else lose(n.id, `${a} ${mermaidSaid(v)}`);
      }
      Object.keys(p).filter(a => !MT_ACTS.includes(a)).forEach(a => lose(n.id, `property ${a}`));
      for (const x of arr(n.members)) {
        if (!isObj(x) || x.type === 'uml.Region') continue;
        const q = isObj(x.props) ? x.props : {}, parts = { trigger: q.trigger, guard: q.guard, effect: q.effect };
        const printed = x.type === 'uml.InternalTransition' && okId(x.id) && [q.trigger, q.guard, q.effect].every(v => v === undefined || str(v)) && mtPrint(parts);
        const text = printed && (q.effect === undefined ? printed + ' /' : printed), line = text && mtLine(text);
        if (!line?.internal || !mtSame(line.internal, parts)) { skip(x); continue; }
        const k = (internals.get(n.id) || 0) + 1, h = idOf(x.id, `${n.id}.t${k}`);
        internals.set(n.id, k); lostKeys(x, ['id', 'type', 'props']); MT_MORE(q).forEach(a => lose(x.id, `property ${a}`)); // as a transition's (audit 79)
        put(d, ...(h ? [`%% id: ${h}`] : []), textLine(n, text));
      }
    }
    if (n.type !== 'uml.State' && (n.members || Object.keys(n.props || {}).some(p => p !== 'kind'))) lose(n.id, 'its properties and members');
    lostExt(n);
    writeComments(n, d);
  };
  const writeTrans = (t, d) => {
    const lines = [], end = x => {
      const s = stars.get(x);
      if (!s) return names.get(x);
      // a node written as [*] keeps no key or ext beyond its kind: named, as writeNode names a state's (audit 78)
      if (!seenStar.has(x)) { seenStar.add(x); lostKeys(byId.get(x), NODE_KEYS); lostExt(byId.get(x)); const k = keyOf.get(x), h = idOf(x, k ? `${k}.${s}` : s); if (h) lines.push(`%% ${s}-id: ${h}`); }
      return '[*]';
    };
    const a = end(t.from), b = end(t.to), h = idOf(t.id, mtId(`${t.from}-${t.to}`)), p = isObj(t.props) ? t.props : {};
    let label = '';
    const raw = t.ext?.mermaid?.label;
    if (str(raw) && raw === p.trigger && p.guard === undefined && p.effect === undefined && parseTransition(raw).error) label = raw;
    else if (Object.keys(p).length) {
      const parts = { trigger: p.trigger, guard: p.guard, effect: p.effect }, printed = [p.trigger, p.guard, p.effect].every(v => v === undefined || str(v)) && mtPrint(parts);
      if (printed) label = printed; else lose(t.id, `its label, which does not read back as trigger [guard] / effect`);
    }
    // a label kept as written (no trigger [guard] / effect read from it) writes the trigger only: the rest named too (audit 79)
    MT_MORE(p).forEach(x => lose(t.id, `property ${x}`));
    Object.keys(t).filter(x => !['id', 'type', 'from', 'to', 'parent', 'props', 'ext'].includes(x)).forEach(x => lose(t.id, x)); lostExt(t, 'label');
    if (keyOf.get(t.from) !== keyOf.get(t.to)) lines.unshift('%% warning: Mermaid may not draw this');
    put(d, ...lines, ...(h ? [`%% id: ${h}`] : []), `${a} --> ${b}${label ? ' : ' + enc(label) : ''}`);
  };
  function writeScope(k, d) {
    for (const n of kids.get(k) || []) if (!stars.has(n.id)) writeNode(n, d);
    for (const t of transAt.get(k) || []) writeTrans(t, d);
  }
  writeScope('', 0);
  for (const x of notWritten) out.push(`  %% not written: ${x}`);
  // unindented when indented text would be over the reader's own limit; text still over it (long ids, a state or class
  // declared again) cannot be read again, and says so in its last line
  const text = out.join('\n') + '\n', t = text.length > MT_LIMIT ? text.replace(/^[ \t]+/gm, '') : text;
  return t.length > MT_LIMIT ? t + `%% not written: text the reader reads back: this is ${t.length} characters, over its limit of ${MT_LIMIT}\n` : t;
}

export { readMermaidState, writeMermaidState };
