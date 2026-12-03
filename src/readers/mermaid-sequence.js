import { unreadable, jsonText } from '../core/model.js';
import { interactionProblems } from '../uml/interaction.js';
import { mermaidFrontTitle, mermaidClip, mermaidChar, mermaidBadChar, mermaidSay, mermaidSort, mermaidText, mermaidTxt, mermaidSaid, mermaidScrub } from './mermaid-front.js';
/* ---------- Mermaid sequenceDiagram: a reader and a writer (notes/stage-3.md §8, S10; risks.md R1 to R4, R7) ----------
   Written against Mermaid 12.3.0's sequence diagram page (docs/syntax/sequenceDiagram.md, read 12 Nov 2026), as the class
   reader is against its class page. Internal: the CLI (`umlimator.py import`) imports this file through Node; a host
   gets it once the registry is public. Its helpers are its own (ms...): mermaid-class.js exports only its two functions,
   and both files share one scope in lib/umlimator-all.js.

   readMermaidSequence(text) -> { model, report }: a version-2 model with one `uml.sequence` view, in model.md row 11's
   vocabulary, and a report of what was not read as written, each item { line, status, message }, status `skipped` or
   `approximated` (R1). The reader is hand-written and linear, and refuses text over MS_LIMIT characters (R2); fragments
   nested deeper than MS_DEEP are read as their content, in the fragment at that depth (reported once). Ids come
   from the source's names (R3): a lifeline's is its name; a message is <from>-<to>, then -2, -3 ... for each pair, so
   inserting one renames only the later messages of its own pair; a fragment <operator>-<n>, an operand <fragment>.<k>.
   `%% id: <id>` above a statement gives that element its id instead (`%% operand-id:` the first operand of a fragment's
   line); `%% reply-to: <id>` above a reply names its call, when that is not the one found below; `%% represents: <type>`
   above a participant is its `represents`. It never throws.

   writeMermaidSequence(model, viewId?) -> text: one sequence view as Mermaid. What Mermaid cannot carry is kept in its
   comments, as the class writer does: an id the reader would not derive as `%% id:`, a reply's call it would not find as
   `%% reply-to:`, a lifeline's `represents` as `%% represents:` (and in its alias, `as <label> : <type>`, for Mermaid to
   show); an interaction use as `%% use: <id> refersTo=<id>` above `Note over <first>,<last>: ref <label>`; a space at
   either end of a text as an entity (#32;), which Mermaid shows and the reader's trim keeps; an element the subset leaves out as
   `%% not written: <id> (<type>)`, and a property Mermaid has no place for as `%% not written: <id>: <what>`.

   How UML maps onto Mermaid's text, both ways:
   - `participant A`, `actor A` (stereotype actor), `as <label>`: the alias is the label, as Mermaid shows it; under a
     `%% represents:` comment it is `<label> : <type>`, split at its first colon (an encoded one, #58;, stays in the
     label). `@{ "type": ... }` is read as a stereotype, approximated, and a participant's first stereotype that is one of
     Mermaid's types (boundary, control, entity, database, collections, queue) is written so;
   - `->>` call, `-)` async, `-->>` reply, its `replyTo` the latest unanswered call from its receiver to its sender (a
     call answered only in another operand of an alt is unanswered); `create participant B` makes the next message to
     B a create, `destroy B` the next message to B a delete (an ordinary message, or the create, reported, when a later one still reaches B or sends from it; a self-message after either is an ordinary message, the create or destroy reported). Other arrows are read as the nearest, approximated;
   - `+`, `-`, `activate`, `deactivate`: activations are derived, so nothing is read; reported where they disagree;
   - `alt`/`else`, `opt`, `loop`, `par`/`and`, `break` ... `end` are fragments and operands (`par_over` is read as `par`, reported), the text their guard (a bare
     `else` is the guard else). `critical`/`option` and `rect` are read as their content; `box` as its participants;
   - `;` ends a statement as a line does (an entity such as #59; does not); `<br>` is a line break in text. */
const MS_LIMIT = 1 << 20; // characters; a sequence diagram a person writes is a few kilobytes
const MS_DEEP = 64; // fragments nested deeper are read as their content (R2); the writer indents at most this deep
const MS_VIEW = 'sequence-diagram'; // the view's id when the source does not name it
const MS_OPS = ['alt', 'opt', 'loop', 'par', 'break'];
// arrows, a longer one before its prefix: [text, sort, what is not drawn]
const MS_ARROWS = [['<<-->>', 'reply', 'its arrowhead at the sender is not drawn'], ['<<->>', 'call', 'its arrowhead at the sender is not drawn'],
  ['-->>', 'reply'], ['->>', 'call'], ['--)', 'async', 'its dotted line is drawn solid'], ['-)', 'async'],
  ['--x', 'async', 'its dotted line and its cross are not drawn'], ['-x', 'async', 'its cross is not drawn'],
  ['-->', 'reply', 'it has no arrowhead, and is drawn with one'], ['->', 'call', 'it has no arrowhead, and is drawn with one']];
// Mermaid 12.3.0's lexer keywords (sequenceDiagram.jison; case-insensitive, whole words): a lifeline's name the writer gives never starts with one
const MS_KEYWORDS = new Set(['participant', 'actor', 'create', 'destroy', 'activate', 'deactivate', 'note', 'alt', 'else', 'opt', 'loop', 'par', 'par_over', 'and',
  'break', 'critical', 'option', 'rect', 'box', 'end', 'autonumber', 'title', 'acctitle', 'accdescr', 'link', 'links', 'properties', 'details',
  'left', 'right', 'over', 'as', 'off', 'sequencediagram']);
const msId = name => String(name).replace(/->+/g, '-'); // an id never holds "->" (model.md rule 5)

// the first of base, base-2, base-3 ... not in used, resuming where the last ask for base stopped (R2)
function msFree(used, next, base) {
  let k = next.get(base) || 1, id = k > 1 ? `${base}-${k}` : base;
  while (used.has(id)) id = `${base}-${++k}`;
  next.set(base, k);
  return id;
}

// text: Mermaid's line breaks and entity codes (#quot; #lt; #59; ...); a named one Mermaid knows and this does not stays
function msDecode(s, bad) {
  return s.replace(/<br\s?\/?>/gi, '\n').replace(/\\n/g, '\n').replace(/#(quot|lt|gt|amp|\d{1,6});/g, (all, e) =>
    ({ quot: '"', lt: '<', gt: '>', amp: '&' })[e] ?? mermaidChar(Number(e), all, bad));
}

// a line's statements: `;` ends one, unless it closes an entity such as #59;
function msStatements(line) {
  const out = [];
  let from = 0, ent = -1;
  for (let k = 0; k < line.length; k++) {
    const c = line[k];
    if (c === '#') ent = k;
    else if (c === ';') { if (!(ent >= 0 && k - ent > 1)) { out.push(line.slice(from, k)); from = k + 1; } ent = -1; }
    else if (!/\w/.test(c)) ent = -1;
  }
  out.push(line.slice(from));
  return out.map(x => x.trim()).filter(Boolean);
}

// the keyword a statement starts with, lower-case, or '' (a keyword is a whole word, as Mermaid's lexer reads it: par_over is one)
function msWord(s) {
  let e = 0;
  while (e < s.length && /[A-Za-z_]/.test(s[e])) e++;
  return e && !/\w/.test(s[e] ?? ' ') ? s.slice(0, e).toLowerCase() : '';
}

// a message: A [()] arrow [+|-] [()] B : text, or null
function msMessage(s) {
  let k = 0, arrow;
  for (; k < s.length && s[k] !== ':'; k++) if ((s[k] === '-' || s[k] === '<') && (arrow = MS_ARROWS.find(a => s.startsWith(a[0], k)))) break;
  if (!arrow) return null;
  let a = s.slice(0, k).trim(), j = k + arrow[0].length, central = false, plus = false, minus = false;
  if (a.endsWith('()')) { central = true; a = a.slice(0, -2).trim(); }
  for (;; j++) {
    while (s[j] === ' ' || s[j] === '\t') j++;
    if (s[j] === '+') plus = true; else if (s[j] === '-') minus = true; else if (s.startsWith('()', j)) { central = true; j++; } else break;
  }
  const colon = s.indexOf(':', j), b = (colon < 0 ? s.slice(j) : s.slice(j, colon)).trim();
  return a && b ? { a, b, arrow, central, plus, minus, text: colon < 0 ? '' : s.slice(colon + 1).trim() } : null;
}

// Mermaid 12.3.0's participant types, which `participant NAME@{ "type": ... }` gives (the writer writes a stereotype so)
const MS_TYPES = new Set(['boundary', 'control', 'entity', 'database', 'collections', 'queue']);
// participant NAME [@{ ... }] [as ALIAS]: { name, type, alias }
function msParticipant(rest) {
  let name = rest, type, alias, after = '';
  const at = rest.indexOf('@{');
  if (at >= 0) {
    const close = rest.indexOf('}', at), cfg = rest.slice(at + 2, close < 0 ? rest.length : close);
    name = rest.slice(0, at); after = close < 0 ? '' : rest.slice(close + 1).trim();
    type = /"type"\s*:\s*"([^"]*)"/.exec(cfg)?.[1];
    alias = /"alias"\s*:\s*"([^"]*)"/.exec(cfg)?.[1];
    if (after.startsWith('as ')) alias = after.slice(3);
  } else {
    const m = /\sas\s/.exec(rest);
    if (m) { name = rest.slice(0, m.index); alias = rest.slice(m.index + m[0].length); }
  }
  return { name: name.trim(), type, alias: alias?.trim() };
}

// which call each reply answers, the same for the reader and the writer: the latest call from the reply's receiver to its
// sender that has no reply yet, where a call, or a reply, in another operand of an alt, or in a break the reply follows, does not count (as the
// editor's replyCallFor, audit 56); or the call its `want` names,
// when that is an earlier call the reply goes back along (the writer's `%% reply-to:`). occ: [{ x, id, from, to, sort,
// parent, want }] in time order; fragments: [{ parent, props: { operator }, members: [{ id }] }]. Returns
// [Map reply -> call, Set of the replies (their x) whose call is their want and not the latest unanswered one].
// ponytail: an operand's chain stops at 64 levels and one reply looks at 256 earlier calls and answers at most, so hostile text
// stays linear (R2); past that a reply finds no call, which the reader reports. Raise both if real diagrams need it
function msMatch(occ, fragments) {
  const fragOf = new Map();
  for (const f of fragments) if (Array.isArray(f?.members)) for (const o of f.members) if (o && typeof o === 'object' && !Array.isArray(o) && typeof o.id === 'string') fragOf.set(o.id, f);
  const chain = p => { const c = [], seen = new Set(); while (fragOf.has(p) && !seen.has(p) && c.length < 64) { seen.add(p); c.push(p); p = fragOf.get(p).parent; } return c; };
  // each pair's calls in time order; up[k] is k while call k is open and a lower index once it is closed (a union-find
  // with path halving), so a reply passes each closed call once, wherever it lies in the stack (R2)
  const stacks = new Map(), byId = new Map(), out = new Map(), forced = new Set();
  const open = (st, k) => { const up = st.up; while (k >= 0 && up[k] !== k) { if (up[k] >= 0) up[k] = up[up[k]]; k = up[k]; } return k; };
  for (const x of occ) {
    if (x.sort === 'call') {
      const key = `${x.from}\0${x.to}`;
      if (!stacks.has(key)) stacks.set(key, { calls: [], up: [] });
      const st = stacks.get(key), call = { x, st, k: st.calls.length, key, chain: new Set(chain(x.parent)), ops: chain(x.parent), answers: [] };
      st.calls.push(call); st.up.push(call.k);
      if (x.id != null) byId.set(x.id, call);
    } else if (x.sort === 'reply') {
      const key = `${x.to}\0${x.from}`, st = stacks.get(key), c = chain(x.parent), at = new Map(c.map(o => [fragOf.get(o), o]));
      // two answers are apart when they lie in different operands of one alt, or the earlier in a break the later follows in
      // the operand around it (or at the top level): a break operand is performed instead of the rest (UML 2.5.1 17.6.3, audit 55)
      const apart = a => a.some(o => { const f = fragOf.get(o), y = at.get(f), op = f.props?.operator;
        return op === 'alt' ? y !== undefined && y !== o : op === 'break' && y === undefined && (!fragOf.has(f.parent) || c.includes(f.parent)); });
      let budget = 256, found;
      if (st) for (let k = open(st, st.calls.length - 1); k >= 0 && budget > 0; k = open(st, k - 1)) {
        const call = st.calls[k];
        if (--budget < 0) break; // each call passed is charged, so a reply walks past 256 at most, apart or not (R2)
        if (apart(call.ops)) continue; // the call itself never happens with the reply: a break it lies in, which the reply follows (audit 56)
        if (call.answers.some(a => --budget < 0 || !apart(a))) continue;
        found = call; break;
      }
      const want = x.want != null ? byId.get(x.want) : undefined;
      if (want && want.key === key && want !== found) { found = want; forced.add(x.x); }
      if (!found) continue;
      out.set(x, found.x); found.answers.push(c);
      if (c.every(o => found.chain.has(o))) found.st.up[found.k] = found.k - 1; // answered where it was made, or outside it: no later reply sees it
    }
  }
  return [out, forced];
}

function readMermaidSequence(text) {
  const report = [], say = mermaidSay(report);
  const empty = () => ({ model: { schemaVersion: 2, root: MS_VIEW, nodes: [], edges: [], views: [{ id: MS_VIEW, diagram: 'uml.sequence', nodeIds: [], edges: [] }] }, report });
  if (typeof text !== 'string') { say(1, 'skipped', 'the input is not text: nothing read'); return empty(); }
  if (text.length > MS_LIMIT) { say(1, 'skipped', `the input is ${text.length} characters, over the limit of ${MS_LIMIT}: nothing read`); return empty(); }
  text = mermaidScrub(text, say); // a raw character XML cannot hold as U+FFFD, said (audit 48)
  const lines = text.split(/\r\n?|\n/);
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

  const lifelines = new Map(), order = [], items = [], stack = [], creating = new Map(), destroying = new Map();
  let viewId, started = false, hint = {}, block = false, last = null, frames = 0, deep = false; // frames: fragments open on the stack
  const life = (name, no) => {
    if (!lifelines.has(name)) { const rec = { name, no, node: { id: undefined, type: 'uml.Lifeline', label: name } }; lifelines.set(name, rec); order.push(rec); }
    return lifelines.get(name);
  };
  const cur = () => (stack.length ? stack[stack.length - 1].cur : null); // the operand an element lies in
  const declare = (rest, actor, no, created) => {
    const p = msParticipant(rest);
    if (!p.name) return say(no, 'skipped', `${actor ? 'an actor' : 'a participant'} with no name`);
    if (created && lifelines.has(p.name)) return say(no, 'skipped', `create ${p.name}: ${p.name} is in the diagram already, so it is not created`);
    const rec = life(p.name, no), n = rec.node, stereotypes = [...(actor ? ['actor'] : []), ...(p.type ? [p.type] : [])];
    if (hint.id != null) rec.hint = hint.id;
    if (p.type) say(no, 'approximated', `${p.name}'s type ${p.type} is read as a stereotype, shown as text`);
    if (p.alias != null) { const c = hint.represents ? p.alias.indexOf(':') : -1; n.label = msDecode((c < 0 ? p.alias : p.alias.slice(0, c)).trim(), code => say(no, 'approximated', mermaidBadChar(code))); }
    if (hint.represents) n.props = { ...n.props, represents: msDecode(hint.represents, code => say(no, 'approximated', mermaidBadChar(code))) };
    if (stereotypes.length) n.props = { ...n.props, stereotypes };
    if (created) creating.set(p.name, no);
  };
  const open = (operator, guard, no) => {
    if (frames >= MS_DEEP) { // hostile nesting (R2): read as its content, as a rect is
      stack.push({ what: operator, cur: cur(), no });
      if (!deep) { deep = true; say(no, 'approximated', `${operator} ${guard}: fragments nested deeper than ${MS_DEEP} are read as their content, with no frame`); }
      return;
    }
    frames++;
    const frag = { kind: 'frag', operator, no, hint: hint.id, parent: cur(), ops: [] };
    const op = { kind: 'op', no, frag, k: 1, label: guard ? msDecode(guard, code => say(no, 'approximated', mermaidBadChar(code))) : undefined, hint: hint.operand };
    frag.ops.push(op); items.push(frag, op); stack.push({ frag, cur: op, no });
  };

  for (; i < lines.length; i++) {
    const no = i + 1, line = lines[i].trim();
    if (!line) continue;
    if (block) { if (line.includes('}')) block = false; continue; } // inside accDescr { ... }
    if (line.startsWith('%%')) {
      const c = line.slice(2).trim();
      if (c.startsWith('{')) {
        say(no, 'skipped', 'a %%{init}%% directive: Mermaid\'s configuration is not read');
        if (!line.includes('}%%')) while (i + 1 < lines.length && !lines[++i].includes('}%%')); // over several lines: to its }%%
      }
      else if (/^(id|operand-id):\s*$/.test(c)) say(no, 'skipped', `%% ${c} holds no id: not read`); // a blank hint is none (audit 19)
      else if (c.startsWith('id:')) hint.id = c.slice(3).trim();
      else if (c.startsWith('operand-id:')) hint.operand = c.slice(11).trim();
      else if (c.startsWith('represents:')) hint.represents = c.slice(11).trim();
      else if (c.startsWith('reply-to:')) hint.replyTo = c.slice(9).trim();
      else if (c.startsWith('refers-to:')) hint.refersTo = c.slice(10).trim();
      else if (c.startsWith('use:')) {
        const u = c.slice(4).trim(), r = u.indexOf(' refersTo=');
        hint.use = r < 0 ? { id: u } : { id: u.slice(0, r).trim(), refersTo: u.slice(r + 10).trim() };
      }
      continue;
    }
    for (const s of msStatements(line)) {
      if (!started) {
        if (s !== 'sequenceDiagram') { say(no, 'skipped', 'not a Mermaid sequenceDiagram: nothing read'); return empty(); }
        started = true; viewId = hint.id; hint = {};
        if (viewId != null && msId(viewId) !== viewId) { say(no, 'approximated', `%% id: ${viewId}: an id holds no "->", so the view is ${msId(viewId)}`); viewId = msId(viewId); }
        continue;
      }
      const word = msWord(s), rest = s.slice(word.length).trim(), was = last, top = stack[stack.length - 1];
      last = null;
      if (word === 'participant' || word === 'actor') declare(rest, word === 'actor', no, false);
      else if (word === 'create') {
        const w = msWord(rest);
        if (w === 'participant' || w === 'actor') declare(rest.slice(w.length).trim(), w === 'actor', no, true);
        else say(no, 'skipped', `create ${rest}: not a participant or an actor`);
      } else if (word === 'destroy') { if (rest) destroying.set(rest, no); else say(no, 'skipped', 'destroy names no participant'); }
      else if (word === 'activate' || word === 'deactivate') {
        const on = was && (word === 'activate' ? was.to : was.from).name === rest;
        if (on) { was[word === 'activate' ? 'plus' : 'minus'] = true; last = was; }
        else say(no, 'approximated', `${word} ${rest}: activations are derived from the messages, so it is not read`);
      } else if (MS_OPS.includes(word)) open(word, rest, no);
      else if (word === 'par_over') { open('par', rest, no); say(no, 'approximated', `par_over ${rest}: read as par (a par drawn over its participants only)`); }
      else if (word === 'else' || word === 'and') {
        if (top && top.frag && top.frag.operator === (word === 'else' ? 'alt' : 'par')) {
          const op = { kind: 'op', no, frag: top.frag, k: top.frag.ops.length + 1, label: rest ? msDecode(rest, code => say(no, 'approximated', mermaidBadChar(code))) : word === 'else' ? 'else' : undefined, hint: hint.id };
          top.frag.ops.push(op); items.push(op); top.cur = op;
        } else say(no, 'skipped', `${word} outside ${word === 'else' ? 'an alt' : 'a par'}: not read`);
      } else if (word === 'critical') { stack.push({ what: 'critical', cur: cur(), no }); say(no, 'approximated', `critical ${rest}: its content is read, with no frame (critical is not in the subset)`); }
      else if (word === 'option') {
        if (top && top.what === 'critical') say(no, 'approximated', `option ${rest}: read as the critical region's content, with no frame`);
        else say(no, 'skipped', 'option outside a critical region: not read');
      } else if (word === 'rect') { stack.push({ what: 'rect', cur: cur(), no }); say(no, 'skipped', `rect ${rest}: a background colour is not read; its content is`); }
      else if (word === 'box') { stack.push({ what: 'box', cur: cur(), no }); say(no, 'skipped', `box ${rest}: a group of participants is not read; the participants are`); }
      else if (word === 'end') {
        if (top) { if (stack.pop().frag) frames--; } else say(no, 'skipped', 'an end that closes nothing');
        if (rest) say(no, 'skipped', `"${s}": the text after end is not read`);
      }
      else if (word === 'note') {
        const c = rest.indexOf(':'), where = (c < 0 ? rest : rest.slice(0, c)).trim(), body = c < 0 ? '' : rest.slice(c + 1).trim();
        const names = where.replace(/^(over|left of|right of)\s+/i, '').split(',').map(x => x.trim()).filter(Boolean);
        if (hint.use && names.length) {
          const t = body === 'ref' ? '' : body.startsWith('ref ') ? body.slice(4).trim() : body, label = msDecode(t, code => say(no, 'approximated', mermaidBadChar(code)));
          const id = hint.use.id || hint.id, hintKind = hint.use.id ? '%% use:' : hint.id ? '%% id:' : undefined;
          const refersTo = hint.use.refersTo || hint.refersTo || undefined;
          items.push({ kind: 'use', no, id, hintKind, refersTo, label, covers: names.map(x => life(x, no)), parent: cur() });
        } else say(no, 'skipped', 'a note is not read (notes are not in the subset)');
      } else if (word === 'title') title = msDecode(rest.replace(/^:/, '').trim(), code => say(no, 'approximated', mermaidBadChar(code)));
      else if (word === 'autonumber') say(no, 'skipped', 'autonumber: message numbers are not drawn in a sequence view');
      else if (['link', 'links', 'properties', 'details'].includes(word)) say(no, 'skipped', `${word}: actor menus are not read`);
      else if (word === 'acctitle' || word === 'accdescr') {
        say(no, 'skipped', `${word === 'acctitle' ? 'accTitle' : 'accDescr'}: accessibility text is not read`);
        if (word === 'accdescr' && s.includes('{') && !s.includes('}')) block = true;
      } else {
        const m = msMessage(s), what = m && `${m.a}${m.arrow[0]}${m.b}`;
        if (!m) {
          const half = /-(\|[\\/]|\\\\|\/\/)|(\/\||\/\/|\\\\)-/.test(s); // Mermaid's half arrows (v11.12.3+)
          say(no, 'skipped', `"${mermaidClip(s)}" is not understood${half ? ': a half arrow is not in the subset' : ''}`); hint = {}; continue;
        }
        const from = life(m.a, no), to = life(m.b, no);
        let sort = m.arrow[1];
        // a self-message after create or destroy creates or deletes nothing: a lifeline does neither to itself (audit 58)
        const self = from === to ? ` to itself` : '';
        if (creating.has(from.name)) { say(creating.get(from.name), 'skipped', `create ${from.name}: the next message is from it${self}, so nothing creates it`); creating.delete(from.name); }
        let cno, dno;
        if (creating.has(to.name)) { sort = 'create'; cno = creating.get(to.name); creating.delete(to.name); }
        if (destroying.has(to.name) && !self) { sort = 'delete'; dno = destroying.get(to.name); destroying.delete(to.name); }
        else if (destroying.has(from.name)) { say(destroying.get(from.name), 'skipped', `destroy ${from.name}: the next message is from it${self}, so its stem is not ended`); destroying.delete(from.name); }
        if (sort === m.arrow[1] && m.arrow[2]) say(no, 'approximated', `${what}: read as ${sort === 'async' ? 'an' : 'a'} ${sort}; ${m.arrow[2]}`);
        if (m.central) say(no, 'approximated', `${what}: the central connection is not drawn`);
        const msg = { kind: 'msg', no, what, from, to, sort, label: msDecode(m.text, code => say(no, 'approximated', mermaidBadChar(code))), hint: hint.id, want: hint.replyTo || undefined, parent: cur(), plus: m.plus, minus: m.minus, arrow: m.arrow, cno, dno };
        items.push(msg); last = msg;
      }
      hint = {};
    }
  }
  if (!started) { say(1, 'skipped', 'not a Mermaid sequenceDiagram: nothing read'); return empty(); }
  for (const o of stack) say(o.no, 'approximated', `${o.frag ? o.frag.operator : o.what} is never closed: read to the end`);
  for (const [name, no] of creating) say(no, 'skipped', `create ${name}: no message to it follows`);
  for (const [name, no] of destroying) say(no, 'skipped', `destroy ${name}: no message to it follows`);

  // ids: lifelines first, by name; then, in the order they come, messages, uses, fragments and operands
  // a name or %% id: that holds "->" or is taken is said, with the reason it has (audit 18), as the state and ER readers say it
  const used = new Set(), next = new Map(), uniq = name => { const id = msFree(used, next, msId(name)); used.add(id); return id; };
  const why = h => msId(h) !== h ? ': an id holds no "->"' : ' is taken';
  const hinted = (h, base, no, what, how = '%% id:') => {
    const id = uniq(h ?? base);
    if (h != null && h !== '' && id !== h) say(no, 'approximated', `${how} ${h}${why(h)}, so ${what} is ${id}`);
    return id;
  };
  for (const rec of order) {
    rec.node.id = hinted(rec.hint, rec.name, rec.no, `participant ${rec.name}`);
    if (rec.hint == null && rec.node.id !== rec.name)
      say(rec.no, 'approximated', `participant ${rec.name}: ${msId(rec.name) !== rec.name ? 'an id holds no "->"' : 'its name is another\'s id'}, so it is ${rec.node.id}`);
  }
  const seen = new Map();
  for (const x of items) {
    if (x.kind === 'msg') x.id = hinted(x.hint, `${x.from.node.id}-${x.to.node.id}`, x.no, 'the message');
    else if (x.kind === 'use') x.id = hinted(x.id || undefined, 'use', x.no, 'the use', x.hintKind || '%% use:');
    else if (x.kind === 'frag') { const n = (seen.get(x.operator) || 0) + 1; seen.set(x.operator, n); x.id = hinted(x.hint, `${x.operator}-${n}`, x.no, `the ${x.operator}`); }
    else x.id = hinted(x.hint, `${x.frag.id}.${x.k}`, x.no, `the ${x.frag.operator}'s operand ${x.k}`, x.k === 1 ? '%% operand-id:' : '%% id:');
  }

  const nodes = order.map(r => r.node), at = new Map(nodes.map((n, k) => [n.id, k]));
  const frags = items.filter(x => x.kind === 'frag').map(f => ({ id: f.id, type: 'uml.CombinedFragment', ...(f.parent ? { parent: f.parent.id } : {}), props: { operator: f.operator },
    members: f.ops.map(o => ({ id: o.id, type: 'uml.InteractionOperand', ...(o.label != null ? { label: o.label } : {}) })) }));
  const occ = items.filter(x => x.kind === 'msg' || x.kind === 'use');
  // a destroy a later message still reaches (one not in another operand of an alt, nor after a break) ends no stem: the delete
  // is read as its arrow says and reported, as a create after a message is (audit 57), so validate's delete-once finds nothing
  if (occ.some(x => x.sort === 'delete')) {
    const msgs = occ.filter(x => x.kind === 'msg'), byId = new Map(msgs.map(x => [x.id, x]));
    const draft = { id: MS_VIEW, diagram: 'uml.sequence', nodeIds: nodes.map(n => n.id), fragments: frags,
      edges: msgs.map(x => ({ id: x.id, type: 'uml.Message', from: x.from.node.id, to: x.to.node.id, ...(x.parent ? { parent: x.parent.id } : {}), props: { sort: x.sort } })) };
    for (const p of interactionProblems({ schemaVersion: 2, nodes, edges: [], views: [draft] }, draft)) {
      const x = p.rule === 'delete-once' && byId.get(p.ids[0]), e = byId.get(p.ids[2]);
      if (!x || x.sort !== 'delete' || x.from === x.to) continue;
      // a message that also creates goes back to the create (audit 58); the report says which way the later message runs
      x.sort = x.cno ? 'create' : x.arrow[1];
      say(x.dno, 'skipped', `destroy ${x.to.name}: ${e && e.to !== x.to ? `${x.to.name} sends a later message` : `a later message reaches ${x.to.name}`}, so its stem is not ended`);
      if (!x.cno && x.arrow[2]) say(x.no, 'approximated', `${x.what}: read as ${x.sort === 'async' ? 'an' : 'a'} ${x.sort}; ${x.arrow[2]}`);
    }
  }
  // one message both created and destroyed is read as the delete: the create is reported (audit 58)
  for (const x of occ) if (x.sort === 'delete' && x.cno) say(x.cno, 'skipped', `create ${x.to.name}: the next message to it also destroys it, so it is read as a delete`);
  const [replies] = msMatch(occ.filter(x => x.kind === 'msg').map(x => ({ x, id: x.id, from: x.from.node.id, to: x.to.node.id, sort: x.sort, parent: x.parent?.id, want: x.want })), frags);
  const answer = new Map([...replies].map(([r, c]) => [r.x, c.x])), lastReply = new Map();
  for (const [r, c] of answer) lastReply.set(c, r);
  const edges = occ.map(x => {
    if (x.kind === 'use') {
      const ks = x.covers.map(r => at.get(r.node.id)), lo = ks.reduce((a, b) => Math.min(a, b)), hi = ks.reduce((a, b) => Math.max(a, b));
      return { id: x.id, type: 'uml.InteractionUse', ...(x.label ? { label: x.label } : {}), ...(x.parent ? { parent: x.parent.id } : {}),
        props: { covers: nodes.slice(lo, hi + 1).map(n => n.id), ...(x.refersTo ? { refersTo: x.refersTo } : {}) } };
    }
    const call = answer.get(x);
    if (x.sort === 'reply' && !call) say(x.no, 'approximated', `${x.what}: a reply with no call from ${x.to.name} to ${x.from.name} before it answers none`);
    if (x.want != null && call?.id !== x.want) say(x.no, 'approximated', `${x.what}: reply-to ${x.want} is not an earlier call from ${x.to.name} to ${x.from.name}, so it is not read`);
    if (x.plus && x.sort !== 'call') say(x.no, 'approximated', `${x.what}: its + is not read: activations are derived, and ${x.sort === 'async' ? 'an' : 'a'} ${x.sort} opens none`);
    if (x.minus && !(call && lastReply.get(call) === x)) say(x.no, 'approximated', `${x.what}: its - is not read: activations are derived, and a bar ends at the last reply to its call`);
    return { id: x.id, type: 'uml.Message', from: x.from.node.id, to: x.to.node.id, ...(x.label ? { label: x.label } : {}), ...(x.parent ? { parent: x.parent.id } : {}),
      props: { sort: x.sort, ...(call ? { replyTo: call.id } : {}) } };
  });

  const view = { id: viewId || MS_VIEW, diagram: 'uml.sequence', ...(title ? { title } : {}), nodeIds: nodes.map(n => n.id), edges, ...(frags.length ? { fragments: frags } : {}) };
  mermaidSort(report); // by line, stable: one line's items keep their order
  return { model: { schemaVersion: 2, ...(title ? { title } : {}), root: view.id, nodes, edges: [], views: [view] }, report };
}

function writeMermaidSequence(model, viewId) { // it never throws: what a host built that breaks it is said in one comment
  try { return msWrite(model, viewId); } catch (e) { return `%% not written: the model (${mermaidTxt(e && e.message || e).split('\n')[0]})\n`; }
}

function msWrite(model, viewId) {
  // the model as validate() reads it: a value String() throws on (JSON's {"toString":1}) left out (audit 23)
  model = unreadable(model).model;
  const m = model && typeof model === 'object' ? model : {}, arr = x => (Array.isArray(x) ? x : []), isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
  // text of any value: an object whose toString is no function (JSON's {"toString":1}) gives its tag, not a throw (audit 23)
  const txt = mermaidTxt;
  const flat = s => txt(s).replace(/\r\n|\r|\n/g, '\\n'), nl = s => /[\r\n]/.test(txt(s)), badId = id => typeof id !== 'string' || id === '' || nl(id) || id.trim() !== id || id.includes('->'), has = x => x != null && x !== '';
  const views = arr(m.views).filter(isObj);
  const view = viewId != null ? views.find(v => v.id === viewId) : views.find(v => v.diagram === 'uml.sequence');
  if (viewId != null && !view) return `%% not written: view ${flat(viewId)}, which the model does not have\n`;
  if (!view) return '%% not written: the model, which has no uml.sequence view\n';
  if (view.diagram !== 'uml.sequence') return `%% not written: view ${flat(view.id)}, a ${mermaidSaid(view.diagram)} view, not a uml.sequence one\n`;
  // text: Mermaid's own characters as entities, a line break as <br>, and a space at either end as an entity, which the reader's trim keeps
  const enc = s => txt(s).replace(/[#;<>\\\r]/g, c => ({ '#': '#35;', ';': '#59;', '<': '#lt;', '>': '#gt;', '\\': '#92;', '\r': '#13;' })[c]).replace(/\n/g, '<br>')
    .replace(/^\s|\s$/g, c => `#${c.codePointAt(0)};`);
  const encA = s => enc(s).replace(/:/g, '#58;').replace(/@\{/g, '#64;{'); // an alias: under %% represents:, its first colon ends the label; @{ starts a config
  const out = [], notWritten = [], skip = x => { if (isObj(x)) notWritten.push(`${flat(x.id)} (${flat(x.type)})`); }, lose = (id, what) => notWritten.push(`${flat(id)}: ${flat(what)}`);
  // the keys and props Mermaid has a place for; any other (ext, tags) is named, as the ER writer does
  const extra = (x, keys, props = []) => { for (const k of Object.keys(x)) if (!keys.includes(k)) {
    if (k === 'props' && isObj(x.props)) { for (const p of Object.keys(x.props)) if (!props.includes(p)) lose(x.id, `property ${p}`); } else lose(x.id, k); } };
  // a value written as text: a number or true is (audit 30); another (an object, a list) is not written and is said, as
  // validate() quotes it, never as [object Object] (audit 89)
  const said = (id, what, v, then = '') => (has(v) && typeof mermaidText(v) !== 'string' ? (lose(id, `${what} ${jsonText(v)}, which is not text${then}`), undefined) : v);
  // the title as text (a number or true too, audit 23), as it is only when YAML reads it as text: a letter first, and
  // not one of YAML's null or boolean words; a title that is no text is not written
  const word = x => ['string', 'number', 'boolean'].includes(typeof x) ? String(x) : '', title = word(view.title) || word(m.title);
  const yamlText = t => /^\p{L}[\p{L}\p{N} _.,()-]*$/u.test(t) && !t.endsWith(' ') && !/^(null|true|false|yes|no|on|off|y|n)$/i.test(t) ? t : JSON.stringify(t);
  if (title) out.push('---', `title: ${yamlText(title)}`, '---');
  if (view.id !== MS_VIEW) { if (badId(view.id)) lose(view.id, "the view's id, which a hint cannot carry"); else out.push(`%% id: ${view.id}`); }
  out.push('sequenceDiagram');

  // what is written: lifelines, occurrences (messages and uses) and fragments of the view
  const byId = new Map();
  for (const n of arr(m.nodes)) if (isObj(n) && !byId.has(n.id)) byId.set(n.id, n);
  if (view) for (const n of arr(view.nodes)) if (isObj(n) && !byId.has(n.id)) byId.set(n.id, n); // a card the view alone holds (view.nodes), written as a model one (audit 22)
  const lifes = [], seenNodes = new Set();
  for (const id of arr(view.nodeIds)) {
    if (seenNodes.has(id)) continue;
    const n = byId.get(id); if (!n) continue;
    seenNodes.add(id);
    if (n.type === 'uml.Lifeline' && !badId(n.id)) lifes.push(n); else skip(n);
  }
  const isLife = new Set(lifes.map(n => n.id));
  const edgeById = new Map();
  for (const x of arr(m.edges)) if (isObj(x) && typeof x.id === 'string' && !edgeById.has(x.id)) edgeById.set(x.id, x);
  const edgeOf = e => (typeof e === 'string' ? edgeById.get(e) : e);
  const occ = [], seenEdges = new Set(), seenEdgeIds = new Set(), labs = new Map(); // labs: an occurrence's or operand's label as text
  for (const raw of arr(view.edges)) {
    const x = edgeOf(raw);
    if (!isObj(x) || seenEdges.has(x)) continue;
    seenEdges.add(x);
    if (typeof x.id === 'string' && x.id !== '') {
      if (seenEdgeIds.has(x.id)) { skip(x); continue; }
      seenEdgeIds.add(x.id);
    }
    const ok = !badId(x.id) && (x.type === 'uml.Message' ? isLife.has(x.from) && isLife.has(x.to)
      : x.type === 'uml.InteractionUse' && arr(x.props?.covers).length > 0 && arr(x.props.covers).every(c => isLife.has(c)) && !nl(x.props.refersTo ?? ''));
    if (ok) { occ.push(x); labs.set(x, said(x.id, 'label', x.label)); extra(x, ['id', 'type', 'from', 'to', 'label', 'parent'], x.type === 'uml.Message' ? ['sort', 'replyTo'] : ['covers', 'refersTo']); } else skip(x);
  }
  const SORTS = ['call', 'async', 'reply', 'create', 'delete'];
  const frags = [], opOf = new Map(), ownOps = new Set(), opsOf = new Map(), seenFrags = new Set(), seenFragIds = new Set();
  for (const f of arr(view.fragments)) {
    if (!isObj(f) || seenFrags.has(f)) continue;
    seenFrags.add(f);
    if (typeof f.id === 'string' && f.id !== '' && seenFragIds.has(f.id)) { skip(f); arr(f.members).filter(isObj).forEach(skip); continue; }
    if (typeof f.id === 'string' && f.id !== '') seenFragIds.add(f.id);
    const ops = arr(f.members).filter(isObj), op = f.props?.operator;
    if (!MS_OPS.includes(op) || !ops.length || (ops.length > 1 && op !== 'alt' && op !== 'par') || badId(f.id) || ops.some(o => badId(o.id))) { skip(f); ops.forEach(skip); continue; }
    if (has(f.label)) lose(f.id, `label ${mermaidSaid(f.label)}`); // as validate() quotes it (audit 32)
    frags.push(f); opsOf.set(f, ops); ops.forEach((o, i) => { if (!opOf.has(o.id)) { opOf.set(o.id, { f, i }); ownOps.add(o); } });
    extra(f, ['id', 'type', 'label', 'members', 'parent'], ['operator']); ops.forEach(o => { extra(o, ['id', 'type', 'label']); if (!labs.has(o)) labs.set(o, said(o.id, 'guard', o.label)); });
  }
  // fragments with an occurrence in them, and the empty ones by the operand they end (null: the top)
  const full = new Set(), kids = new Map();
  for (const x of occ) for (let p = x.parent; opOf.has(p) && !full.has(opOf.get(p).f); p = opOf.get(p).f.parent) full.add(opOf.get(p).f);
  for (const f of frags) if (!full.has(f)) { const p = opOf.has(f.parent) ? f.parent : null; if (!kids.has(p)) kids.set(p, []); kids.get(p).push(f); }

  // the sorts as written
  const sortOf = new Map(), touched = new Set(), created = [];
  for (const x of occ) {
    if (x.type !== 'uml.Message') { arr(x.props.covers).forEach(c => touched.add(c)); continue; }
    let s = x.props?.sort;
    if (!SORTS.includes(s)) { lose(x.id, has(s) ? `sort ${mermaidSaid(s)}, written as a call` : 'no sort, written as a call'); s = 'call'; }
    if (s === 'create' && (touched.has(x.to) || x.from === x.to)) { lose(x.id, 'sort create: the lifeline is in the diagram before it, written as a call'); s = 'call'; }
    if (s === 'create') created.push(x.to);
    touched.add(x.from); touched.add(x.to); sortOf.set(x, s);
  }
  const replySlot = notWritten.length; // a reply's call is found once the fragments are placed; what is lost about it goes here

  // lifelines: those not created up front, in the view's order, then the created ones where they are created
  const isCreated = new Set(created), written = [...lifes.filter(n => !isCreated.has(n.id)), ...created.map(id => byId.get(id))];
  if (written.some((n, k) => n !== lifes[k])) lose(view.id, 'the order of its lifelines: Mermaid places a lifeline a message creates after the others');
  const used = new Set(), next = new Map(), names = new Map(), taken = new Set(lifes.map(n => n.id)), takenNext = new Map();
  const idOf = (id, base) => { const d = msFree(used, next, msId(base)); used.add(id); return d === id ? null : id; }; // the hint, if one is needed
  const safe = id => /^[\p{L}\p{N}_]+(?:[.-][\p{L}\p{N}_]+)*$/u.test(id) && !/-x/i.test(id) && !MS_KEYWORDS.has(msWord(id));
  const heads = new Map();
  for (const n of written) {
    let name = String(n.id);
    if (!safe(name)) { let base = name.replace(/[^\p{L}\p{N}_]+/gu, '_').replace(/^_+|_+$/g, ''); if (!safe(base)) base = 'L_' + base; name = msFree(taken, takenNext, base); taken.add(name); }
    names.set(n.id, name);
    const p = isObj(n.props) ? n.props : {}, st = arr(p.stereotypes), actor = st[0] === 'actor', rep = has(said(n.id, 'represents', p.represents));
    // a participant's first stereotype that is one of Mermaid's participant types is written as its @{ "type" } (audit 17)
    const type = !actor && MS_TYPES.has(st[0]) ? st[0] : null;
    st.slice(actor || type ? 1 : 0).forEach(s => lose(n.id, `stereotype ${mermaidSaid(s)}`));
    // the reader takes the alias as the label, and splits it at its first colon only under a %% represents: comment
    const lab = said(n.id, 'label', n.label, ', read as its name'), label = has(lab) ? txt(lab) : name, alias = label !== name || rep ? encA(label) + (rep ? ' : ' + encA(p.represents) : '') : '';
    if (!has(n.label)) lose(n.id, 'no label, read as its name');
    extra(n, ['id', 'type', 'label'], ['represents', 'stereotypes']);
    heads.set(n.id, [...(idOf(n.id, name) != null ? [`%% id: ${n.id}`] : []), ...(rep ? [`%% represents: ${enc(p.represents)}`] : []),
      `${actor ? 'actor' : 'participant'} ${name}${type ? `@{ "type": "${type}" }` : ''}${alias ? ' as ' + alias : ''}`]);
  }
  for (const n of lifes) if (!isCreated.has(n.id)) out.push(...heads.get(n.id).map(l => '  ' + l));

  // the occurrences in time order, opening and closing fragments around them; an empty fragment ends its operand
  const stack = [], on = new Map(), done = new Set(), broken = new Set(), cycled = new Set(), badParent = new Set(), count = new Map(), parentOf = new Map(); // on: fragment -> its place in the stack
  const put = (depth, ...xs) => out.push(...xs.map(x => '  '.repeat(Math.min(depth, MS_DEEP) + 1) + x)); // capped: text linear in the model
  const top = () => (stack.length ? opsOf.get(stack.at(-1).f)[stack.at(-1).i].id : undefined); // the operand being written
  const empty = (x, what) => { if (x.label === '') lose(x.id, `an empty ${what}, read as none`); };
  const guard = o => (has(labs.get(o)) ? ' ' + enc(labs.get(o)) : '');
  const opHint = (o, base) => { if (ownOps.has(o)) return idOf(o.id, base); const d = msFree(used, next, msId(base)); used.add(d); lose(o.id, `duplicate operand id, written as ${d}`); return null; };
  const begin = f => {
    const op = f.props.operator, n = (count.get(op) || 0) + 1, o = opsOf.get(f)[0], fh = idOf(f.id, `${op}-${n}`), oh = opHint(o, `${f.id}.1`);
    count.set(op, n); empty(o, 'guard');
    if (has(f.parent) && !opOf.has(f.parent) && !badParent.has(f)) { badParent.add(f); lose(f.id, `parent ${mermaidSaid(f.parent)}, which is not an operand in this view`); }
    put(stack.length, ...(fh ? [`%% id: ${fh}`] : []), ...(oh ? [`%% operand-id: ${oh}`] : []), op + guard(o));
    parentOf.set(f, top()); on.set(f, stack.length); stack.push({ f, i: 0, k: 0 }); done.add(f);
  };
  const step = t => {
    const f = t.f, o = opsOf.get(f)[++t.i], h = opHint(o, `${f.id}.${t.i + 1}`), alt = f.props.operator === 'alt';
    t.k = 0;
    if (alt && !has(labs.get(o))) lose(o.id, 'no guard, read as else'); else empty(o, 'guard');
    put(stack.length - 1, ...(h ? [`%% id: ${h}`] : []), alt ? (o.label === 'else' ? 'else' : 'else' + guard(o)) : 'and' + guard(o));
  };
  // iterative stack drain (depth <= stopLen; or advance stack[stopLen - 1].i to stopI) so deep empty fragments never overflow
  const drain = (stopLen, stopI = Infinity) => {
    while (stack.length > stopLen || (stopI < Infinity && stack.length === stopLen && stack.at(-1).i < stopI)) {
      const t = stack.at(-1), ops = opsOf.get(t.f), ks = kids.get(ops[t.i].id);
      if (ks && t.k < ks.length) { const c = ks[t.k++]; if (!done.has(c)) begin(c); continue; }
      if (stack.length > stopLen && t.i >= ops.length - 1) { stack.pop(); on.delete(t.f); put(stack.length, 'end'); continue; }
      step(t);
    }
  };
  const at = new Map(written.map((n, k) => [n.id, k])), msgAt = new Map(); // msgAt: a message -> its line, written once its call is known
  // ponytail: an occurrence walks up from its operand to the first fragment open on the stack, so a model written in order
  // costs its size; one whose fragments are not one run (named below) can cost its depth per occurrence
  for (const x of occ) {
    const path = [], seenF = new Set(); // the operands to open, innermost first
    if (has(x.parent) && !opOf.has(x.parent) && !badParent.has(x)) { badParent.add(x); lose(x.id, `parent ${mermaidSaid(x.parent)}, which is not an operand in this view`); }
    let p = x.parent, keep = 0, later = false;
    while (opOf.has(p)) {
      const o = opOf.get(p), s = on.get(o.f);
      if (s !== undefined) { keep = s; if (o.i === stack[s].i) keep++; else { later = o.i > stack[s].i; path.push(o); } break; }
      if (seenF.has(o.f)) {
        const cyc = path.at(-1).f;
        if (!done.has(cyc) && !cycled.has(cyc)) { cycled.add(cyc); lose(cyc.id, `parent ${mermaidSaid(cyc.parent)}, which is in a cycle of parents`); }
        break;
      }
      seenF.add(o.f); path.push(o); p = o.f.parent;
    }
    drain(keep + (later ? 1 : 0));
    if (later) { const o = path.pop(); drain(stack.length, o.i); }
    for (let j = path.length - 1; j >= 0; j--) {
      const o = path[j];
      if (done.has(o.f)) { if (!broken.has(o.f)) { broken.add(o.f); lose(o.f.id, 'its occurrences are not one run in the view\'s edges'); } break; }
      begin(o.f);
      drain(stack.length, o.i);
    }
    const d = stack.length;
    if (x.type === 'uml.InteractionUse') {
      const cov = x.props.covers, ks = cov.map(id => at.get(id)), lo = ks.reduce((a, b) => Math.min(a, b)), hi = ks.reduce((a, b) => Math.max(a, b));
      if (cov.length !== hi - lo + 1 || written.slice(lo, hi + 1).some((n, j) => n.id !== cov[j])) lose(x.id, `covers ${cov.join(', ')}, which are not lifelines next to each other in order`);
      idOf(x.id, x.id); empty(x, 'label');
      const rawRef = x.props.refersTo, ref = has(rawRef) && typeof rawRef === 'string' && rawRef.trim() === rawRef ? rawRef : null;
      if (has(rawRef) && !ref) lose(x.id, `refersTo ${mermaidSaid(rawRef)}`);
      const ends2 = lo === hi ? names.get(written[lo].id) : `${names.get(written[lo].id)},${names.get(written[hi].id)}`;
      if (x.id.includes(' refersTo=')) {
        put(d, `%% id: ${x.id}`, ...(ref ? [`%% refers-to: ${ref}`] : []), '%% use:', `Note over ${ends2}: ref${has(labs.get(x)) ? ' ' + enc(labs.get(x)) : ''}`);
      } else {
        put(d, `%% use: ${x.id}${ref ? ' refersTo=' + ref : ''}`, `Note over ${ends2}: ref${has(labs.get(x)) ? ' ' + enc(labs.get(x)) : ''}`);
      }
      continue;
    }
    const s = sortOf.get(x);
    if (s === 'create') put(d, ...heads.get(x.to).map((l, k, a) => (k === a.length - 1 ? 'create ' + l : l)));
    empty(x, 'label');
    msgAt.set(x, { line: out.length, pad: '  '.repeat(Math.min(d, MS_DEEP) + 1), h: idOf(x.id, `${x.from}-${x.to}`), parent: top() });
    out.push(null);
  }
  drain(0);
  for (const f of kids.get(null) || []) if (!done.has(f)) { begin(f); drain(0); }
  for (const f of frags) if (!done.has(f)) { skip(f); opsOf.get(f).forEach(skip); } // inside a fragment that is not one run

  // the replies' calls and valid deletes as the reader will find them, from where the messages are written
  const msgs = [...msgAt.keys()], placed = frags.filter(f => done.has(f)).map(f => ({ ...f, members: opsOf.get(f), parent: parentOf.get(f) }));
  if (msgs.some(x => sortOf.get(x) === 'delete')) {
    const byMsgId = new Map(msgs.map(x => [x.id, x]));
    const draft = { id: view.id || MS_VIEW, diagram: 'uml.sequence', nodeIds: written.map(n => n.id), fragments: placed,
      edges: msgs.map(x => ({ id: x.id, type: 'uml.Message', from: x.from, to: x.to, ...(msgAt.get(x).parent ? { parent: msgAt.get(x).parent } : {}), props: { sort: sortOf.get(x) } })) };
    for (const pr of interactionProblems({ schemaVersion: 2, nodes: written, edges: [], views: [draft] }, draft)) {
      if (pr.rule !== 'delete-once') continue;
      const x = byMsgId.get(pr.ids[0]);
      if (!x || sortOf.get(x) !== 'delete') continue;
      const e = byMsgId.get(pr.ids[2]);
      sortOf.set(x, 'async');
      lose(x.id, x.from === x.to ? 'sort delete: a lifeline does not delete itself, written as an async'
        : `sort delete: ${e && e.from === x.to ? `${flat(x.to)} sends a later message` : `a later message reaches ${flat(x.to)}`}, written as an async`);
    }
  }
  const [found, forced] = msMatch(msgs.map(x => ({ x, id: x.id, from: x.from, to: x.to, sort: sortOf.get(x), parent: msgAt.get(x).parent,
    want: sortOf.get(x) === 'reply' && has(x.props?.replyTo) ? x.props.replyTo : undefined })), placed);
  const callOf = new Map([...found].map(([r, c]) => [r.x, c.x])), lastReply = new Map(), lost = [];
  for (const [r, c] of callOf) lastReply.set(c, r);
  const arrows = { call: '->>', async: '-)', reply: '-->>', create: '->>', delete: '-x' };
  for (const x of msgs) {
    const s = sortOf.get(x), { line, pad, h } = msgAt.get(x), plus = s === 'call' && lastReply.has(x) ? '+' : '', minus = s === 'reply' && lastReply.get(callOf.get(x)) === x ? '-' : '';
    if (s === 'reply' && (callOf.get(x)?.id ?? undefined) !== (x.props?.replyTo ?? undefined)) {
      lost.push(`${flat(x.id)}: ${flat(has(x.props?.replyTo) ? `replyTo ${mermaidSaid(x.props.replyTo)}, which is not an earlier call the reply goes back along` : 'no replyTo, though the reader finds a call')}`);
    }
    out[line] = [...(s === 'delete' ? [`destroy ${names.get(x.to)}`] : []), ...(h ? [`%% id: ${h}`] : []), ...(forced.has(x) ? [`%% reply-to: ${callOf.get(x).id}`] : []),
      `${names.get(x.from)}${arrows[s]}${plus}${minus}${names.get(x.to)}:${has(labs.get(x)) ? ' ' + enc(labs.get(x)) : ''}`].map(l => pad + l).join('\n');
  }
  notWritten.splice(replySlot, 0, ...lost);
  for (const x of notWritten) out.push(`  %% not written: ${x}`);
  // unindented when indented text would be over the reader's own limit; text still over it (long ids, a state or class
  // declared again) cannot be read again, and says so in its last line
  const text = out.join('\n') + '\n', t = text.length > MS_LIMIT ? text.replace(/^[ \t]+/gm, '') : text;
  return t.length > MS_LIMIT ? t + `%% not written: text the reader reads back: this is ${t.length} characters, over its limit of ${MS_LIMIT}\n` : t;
}

export { readMermaidSequence, writeMermaidSequence };
