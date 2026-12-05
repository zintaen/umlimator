/* ---------- BPMN XML: a reader and a writer through bpmn-moddle (notes/milestone-4b.md §12, 4b.4; risks.md R1 to R5) ---
   It imports nothing: the caller makes a `bpmn-moddle` instance (`BpmnModdle()` from bpmn-moddle 10.3.1, which it
   installs) and passes it in, as the markdown-it plugin takes the host's markdown-it. Internal: the CLI
   (`umlimator.py import x.bpmn`, `umlimator.py export`) imports this file through Node; its helpers are its own (bx...),
   since the readers share one scope in lib/umlimator-all.js. The vocabulary is model.md row 24's, as the note's §3.1
   maps it onto BPMN 2.0.2's Table 2.1, with the extras S1 and decision 21 name.

   readBpmnXml(xml, moddle) -> promise of { model, report }: a version-2 model with one `bpmn` view per BPMNDiagram, its
   `nodeIds` the plane's shapes (a sub-process's own plane is a view with it as `subject`, which the sub-process
   `opensView`; an element with no shape goes to the first view; a file with no diagram interchange is one view), and a
   report of what was not read as written, each item { line, status, message }: `line` the element's id, status
   `skipped` or `weakened`. Ids are the file's, or its `umlimator:id` (R3). Read as written: participants (a lane of
   theirs a member, nested by `parent`), tasks (user, service), sub-processes, call activities, start, end, intermediate
   and boundary events with the definitions their kind may take, exclusive and parallel gateways, data object references
   (with their data object) and data store references, text annotations, groups (a category value names its group in
   `categoryValueRef`), documentation, sequence and message flows, associations and data associations, an exclusive
   gateway's or an activity's default flow (`props.default`, the flow's id; one that is no sequence flow out of it read is
   weakened). Weakened, kept under the element's `ext.bpmn`: a sequence flow's condition, a send or receive task's kind, a
   timer's time. A none end or throw event a message flow leaves, or a none start event one arrives at (bpmn-js draws
   them), is read as a message event and reported weakened (audit 44). Anything else (an element, an event definition or
   a marker outside the subset, an extension) is reported `skipped` and kept under the model's `ext.bpmn.skipped` as
   moddle's JSON with its parent's id; a line to it is reported too. An attribute outside the subset (startQuantity, isForCompensation, isCollection, ...) set to other
   than its default is reported once per file, by its name, and not kept; isExecutable, an engine's only, is passed over.
   A process in no pool has no place in the model: its name, its documentation, or an id the writer would not make again,
   is reported, and a second such process is read into the first and reported (audit 32); a pool's process's name and
   documentation are reported too (audit 45), and a collaboration's and a lane set's (audit 46). Positions and sizes are not
   kept (R5): the report says so once per file.

   writeBpmnXml(model, viewId, geo, moddle) -> promise of { xml, report }: every `bpmn.*` element of the model in one
   definitions, a collaboration when it has a participant, a process per participant (its `processRef`, else
   <participant>-process) that holds anything and one for what is in no pool, and one BPMNDiagram per `bpmn` view. Its
   shapes and edges take their bounds and points from `geo` ({ nodes: [{ id, x, y, w, h }], edges: [{ id, pts }] }, the
   layout of `viewId`), any other on a plain grid. A `props.default` is written as its node's `default`. An id that is not an XML name is written escaped (`_` and its code
   points), the model's id in `umlimator:id`. Not written, and reported: what `ext.bpmn` holds, other diagrams' elements
   and views, a property or field outside row 24 or on a type it is not for, a data association against BPMN's direction
   (§4's data-ends), and whatever a reader would read back otherwise (note §12.5: a cycle of lanes, a lane as the parent
   of data or an artifact, a process id taken, a view's subject or parent, an opensView, a node in no view). XML over
   BX_LIMIT characters indented is written unindented; over it still, it is written and reported, as no reader reads it
   back. The root's diagram is written first. The reader fills in the defaults: taskType none, definition none, cancelActivity true.

   Hostile input (§12.2; a departure from R2, which asks for hand-written linear readers): text over BX_LIMIT characters
   is refused; moddle's parser and handlers and this file's walk run inside one `try`, so a throw (a RangeError at depth
   among them) is a report item, never a throw; the walk over moddle's tree is iterative, a skipped element's JSON is cut
   at BX_DEEP levels, lookups are by Set and Map (no scan per element), and either report lists BX_MAX items, then counts
   the rest in one. Neither function ever throws. A tab
   or carriage return in a name or id reads back as a space (XML's attribute rule). A character XML 1.0 cannot hold (a
   control character such as U+000B, a lone surrogate) is written as a space, and said once per element. */
const BX_BAD = /[^\t\n\r\x20-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu; // outside XML 1.0's Char
const BX_LIMIT = 1 << 20; // characters of XML read (R2)
const bxList = x => (Array.isArray(x) ? x : []); // a list the model gives, else none (a lone id is no list: audit 27)
const BX_MAX = 1000; // report items listed; the rest counted in one
const BX_DEEP = 32; // levels of a skipped element kept under ext.bpmn
// sub-processes and lanes nested deeper are read flat from there, as the Mermaid and Structurizr readers' (R2, audit bh1:
// 27,000 nested sub-processes read in a second, then kept validate() busy for minutes and overflowed layout's call stack)
const BX_NEST = 64;
const BX_NS = 'https://zintaen.github.io/umlimator/bpmn'; // the umlimator: attributes' namespace
const BX_VIEW = 'process'; // the view of a file with no diagram interchange
const BX_TASK = { 'bpmn:Task': 'none', 'bpmn:UserTask': 'user', 'bpmn:ServiceTask': 'service', 'bpmn:SendTask': 'send', 'bpmn:ReceiveTask': 'receive' };
const BX_TASK_OUT = { none: 'bpmn:Task', user: 'bpmn:UserTask', service: 'bpmn:ServiceTask' };
const BX_DIR_OUT = { none: undefined, one: 'One', both: 'Both' };
const BX_DEFS = { // the definitions each kind of event may take (§3.2)
  StartEvent: ['none', 'message', 'timer'], EndEvent: ['none', 'message', 'terminate'], IntermediateCatchEvent: ['message', 'timer'],
  IntermediateThrowEvent: ['none', 'message'], BoundaryEvent: ['message', 'timer'] };
const BX_DEF = { 'bpmn:MessageEventDefinition': 'message', 'bpmn:TimerEventDefinition': 'timer', 'bpmn:TerminateEventDefinition': 'terminate' };
const BX_DEF_OUT = { message: 'bpmn:MessageEventDefinition', timer: 'bpmn:TimerEventDefinition', terminate: 'bpmn:TerminateEventDefinition' };
const BX_SAME = new Set(['Participant', 'SubProcess', 'CallActivity', 'ExclusiveGateway', 'ParallelGateway', 'DataStoreReference',
  'TextAnnotation', 'Group', ...Object.keys(BX_DEFS)]); // bpmn.X is bpmn:X
const BX_ACTIVITY = new Set(['bpmn.Task', 'bpmn.SubProcess', 'bpmn.CallActivity']);
const BX_PROPS = { 'bpmn.Participant': ['processRef'], 'bpmn.Task': ['taskType', 'default'], 'bpmn.SubProcess': ['default'], 'bpmn.CallActivity': ['calledElement', 'default'],
  'bpmn.ExclusiveGateway': ['default'], 'bpmn.Association': ['direction'],
  'bpmn.BoundaryEvent': ['definition', 'attachedTo', 'cancelActivity'], 'bpmn.DataStoreReference': ['dataStoreRef'] }; // and documentation on any
const bxProp = (t, k) => k === 'documentation' || (Object.hasOwn(BX_PROPS, t) ? BX_PROPS[t] : Object.hasOwn(BX_DEFS, t.slice(5)) ? ['definition'] : []).includes(k)
  || k === 'categoryValueRef' && !['bpmn.Group', 'bpmn.Lane'].includes(t) && !/(Flow|Association)$/.test(t); // a node's groups (row 24)
const BX_LOOSE = new Set(['bpmn.DataObject', 'bpmn.DataStoreReference', 'bpmn.TextAnnotation', 'bpmn.Group']); // in a pool, never a lane
const BX_ATTRS = new Set(['id', 'name', 'calledElement', 'cancelActivity', 'associationDirection', 'triggeredByEvent', 'isExecutable']); // read, or an engine's only
const BX_FIELDS = new Set(['id', 'type', 'label', 'parent', 'props', 'members', 'opensView', 'ext', 'from', 'to']);
const BX_SIZE = { 'bpmn.Participant': [600, 200], 'bpmn.Lane': [570, 100], 'bpmn.Group': [200, 120], 'bpmn.TextAnnotation': [120, 40],
  'bpmn.DataObject': [36, 50], 'bpmn.DataStoreReference': [50, 50], 'bpmn.ExclusiveGateway': [50, 50], 'bpmn.ParallelGateway': [50, 50] };
const bxEvent = t => (t || '').endsWith('Event');
const bxStr = x => (typeof x === 'string' && x ? x : null);
// a value set but not text (a number, a list, an object): no attribute takes it, so the writer says it left it out (audit 44)
const bxOdd = x => x != null && typeof x !== 'string';
// a label, a view's title or the model's title as the writer gives it to moddle: text as it is, any other value as the picture
// draws it (String(), as labelOr's callers do; validate() warns of one that is not a number). moddle escapes a body's text
// with String.prototype.search, so a number or true as an annotation's text threw and the whole export was lost (audit 45)
const bxText = x => { if (x == null || typeof x === 'string') return x ?? undefined; try { if (Array.isArray(x) && bxTooBig(x, false)) return Object.prototype.toString.call(x); return String(x); } catch { return ''; } };
const bxTxt = x => { if (typeof x === 'string') return x; if (x == null) return ''; try { if (Array.isArray(x) && bxTooBig(x, false)) return Object.prototype.toString.call(x); return String(x); } catch { try { return Object.prototype.toString.call(x); } catch { return '(unreadable)'; } } };
const bxMsg = e => { try { return String(e && e.message || e).split('\n')[0]; } catch { return 'an error'; } };
// moddle's warning or error with its cause: the first line, and the "nested error:" line it ends with when that says more than
// the first (audit 31: a duplicate id was said only as "unparsable content <bpmn:task> detected")
const bxWhy = e => { const first = bxMsg(e); let why = null; try { const m = /\n\s*nested error: ([^\n]*)\s*$/.exec(String(e && e.message || e)); why = m && m[1].trim(); } catch { /* none */ }
  const tag = why && /<[^>]*>/.exec(why); return why && !(tag && first.includes(tag[0])) ? `${first}: ${why}` : first; };
const bxDup = e => { try { const m = /\n\s*nested error: duplicate ID <([^>\n]*)>\s*$/.exec(String(e && e.message || e)); return m ? m[1] : null; } catch { return null; } };

// a moddle element as JSON: its own properties, a reference by its id (or a list of ids), a generic (foreign) element's
// children and body; cut at BX_DEEP levels. moddle defines a reference as a non-enumerable own property and keeps a generic
// element's children in $children, so its descriptor's properties are read by name, not by Object.keys (audit 17). An
// attribute named toString (on the element or a foreign one in it) is no key a model holds (validate() leaves out an object
// with one), nor is __proto__: each is left out and given to lost(name), for the reader to say (audit 65)
const BX_NOKEY = new Set(['toString', '__proto__']);
const bxKeys = (o, lost) => { const out = {}; for (const k of Object.keys(o)) if (BX_NOKEY.has(k)) lost(k); else out[k] = o[k]; return out; };
function bxJson(el, depth = 0, lost = () => {}) {
  if (!el || typeof el !== 'object') return el;
  if (Array.isArray(el)) return el.map(x => bxJson(x, depth, lost));
  if (depth >= BX_DEEP) return { $type: el.$type, id: el.id, cut: true };
  const d = el.$descriptor || {}, props = d.properties || [], refs = new Set(props.filter(p => p.isReference).map(p => p.name));
  const out = { $type: el.$type }, keys = new Set([...props.map(p => p.name).filter(k => Object.hasOwn(el, k)), ...Object.keys(el), '$attrs', '$body', ...(d.isGeneric ? ['$children'] : [])]);
  for (const k of keys) {
    const v = el[k];
    if (k.startsWith('$') && k !== '$attrs' && k !== '$body' && k !== '$children') continue;
    if (BX_NOKEY.has(k)) { lost(k); continue; }
    if (v == null || k === '$attrs' && !Object.keys(v).length || Array.isArray(v) && !v.length) continue;
    out[k] = refs.has(k) ? (Array.isArray(v) ? v.map(x => (x && typeof x === 'object' ? x.id : x)) : typeof v === 'object' ? v.id : v) : k === '$attrs' ? bxKeys(v, lost) : bxJson(v, depth + 1, lost);
    if (k === '$attrs' && !Object.keys(out[k]).length) delete out[k];
  }
  return out;
}

// a character written as itself that XML 1.0 cannot hold (a C0 control but tab, line feed and carriage return, U+FFFE,
// U+FFFF, a lone surrogate): bxLegal(s, bad) gives s with each as U+FFFD, bad(what) told once, naming the first, when s held
// one, as the Mermaid readers' mermaidLegal (this file imports nothing, D8), a raw one would make the model's SVG and XML
// exports not well-formed (audit 48). Linear
const BX_RAW = /[\0-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]|\p{Cs}/u, BX_RAWS = /[\0-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]|\p{Cs}/gu;
function bxLegal(s, bad) {
  const m = BX_RAW.exec(s);
  if (!m) return s;
  bad(`the character U+${m[0].codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}, which SVG or XML cannot hold, is read as U+FFFD`);
  return s.replace(BX_RAWS, '\uFFFD');
}

// numeric character references as XML 1.0 reads them (audit 43): moddle's sax decodes one with String.fromCharCode, so
// one above U+FFFF (&#x1F4E6;) would be its low 16 bits. Each such reference outside CDATA, comments and processing
// instructions is given to moddle as its character; one that names no character XML can hold (&#0;, &#xD800;,
// &#x110000;) as U+FFFD, and said. A section never closed ends the scan, so the scan is linear in hostile text
const BX_REF = /<!\[CDATA\[|<!--|<\?|&#(?:x([0-9a-fA-F]+)|([0-9]+));/g;
function bxRefs(xml, say) {
  if (!xml.includes('&#')) return xml;
  const out = [], bad = new Set();
  let at = 0, m;
  BX_REF.lastIndex = 0;
  while ((m = BX_REF.exec(xml))) {
    if (m[1] === undefined && m[2] === undefined) { // a section: passed over whole, to its close
      const close = m[0] === '<?' ? '?>' : m[0] === '<!--' ? '-->' : ']]>', e = xml.indexOf(close, BX_REF.lastIndex);
      if (e < 0) break;
      BX_REF.lastIndex = e + close.length;
      continue;
    }
    const digits = (m[1] ?? m[2]).replace(/^0+(?=.)/, ''), v = digits.length > 8 ? Infinity : parseInt(digits, m[1] !== undefined ? 16 : 10);
    const ok = v === 0x9 || v === 0xA || v === 0xD || (v >= 0x20 && v <= 0xD7FF) || (v >= 0xE000 && v <= 0xFFFD) || (v >= 0x10000 && v <= 0x10FFFF);
    if (ok && v <= 0xFFFF) continue; // moddle reads it right
    out.push(xml.slice(at, m.index), ok ? String.fromCodePoint(v) : '\uFFFD');
    at = BX_REF.lastIndex;
    if (!ok && !bad.has(m[0])) { bad.add(m[0]); say('', 'weakened', `the character reference ${m[0].length > 40 ? m[0].slice(0, 37) + '...' : m[0]} names no character XML can hold: read as U+FFFD`); }
  }
  return at ? out.join('') + xml.slice(at) : xml;
}

async function readBpmnXml(xml, moddle) {
  const report = [], nodes = [], edges = [], views = [], skipped = [], byId = new Map();
  let title = null, more = 0, droppedReport = 0;
  const say = (line, status, message) => { if (report.length - droppedReport < BX_MAX) report.push({ line: bxTxt(line), status, message }); else more++; };
  const result = () => {
    if (more) report.push({ line: '', status: 'skipped', message: `${more} more items like these: not listed` });
    return { model: { schemaVersion: 2, ...(title ? { title } : {}), ...(views.length ? { root: views[0].id } : {}), nodes, edges, views,
      ...(skipped.length ? { ext: { bpmn: { skipped } } } : {}) }, report };
  };
  if (typeof xml !== 'string') { say('', 'skipped', 'not text: nothing read'); return result(); }
  if (xml.length > BX_LIMIT) { say('', 'skipped', `over ${BX_LIMIT} characters: nothing read (R2)`); return result(); }
  if (!moddle || typeof moddle.fromXML !== 'function') {
    say('', 'skipped', 'no bpmn-moddle instance given (npm install bpmn-moddle@10.3.1): nothing read');
    return result();
  }
  try {
    // a raw character XML cannot hold, which moddle's sax passes: as U+FFFD, said once, as a reference to one is (audit 48)
    const legal = bxLegal(xml, message => say('', 'weakened', message));
    const { rootElement: defs, warnings, elementsById } = await moddle.fromXML(bxRefs(legal, say));
    for (const w of warnings || []) { const dup = bxDup(w), tag = /^unparsable content <([^>\s]+)>/.exec(bxMsg(w));
      // a second element with an id the file already gave: moddle drops it, so it is said by that id (audit 31)
      if (dup != null) say(dup, 'skipped', `a second element with the id ${dup}${tag ? ` (${tag[1]})` : ''}: not read`);
      else say((w.element && w.element.id) || '', 'skipped', `${bxWhy(w)}: not read`); }
    if (!defs || defs.$type !== 'bpmn:Definitions') { say('', 'skipped', 'no BPMN definitions: nothing read'); return result(); }
    title = bxStr(defs.name);
    const ns = Object.keys(defs.$attrs || {}).find(k => k.startsWith('xmlns:') && defs.$attrs[k] === BX_NS), pre = ns ? ns.slice(6) + ':' : null;
    const attr = (el, k) => (pre && el.$attrs && typeof el.$attrs[pre + k] === 'string' ? el.$attrs[pre + k] : null);
    const fixed = new Set(); // an umlimator:id holding "->" (model.md rule 5) is read with "-", once said; a blank one is none
    const idOf = el => {
      const a = attr(el, 'id');
      if (a == null || !a.trim()) return el.id;
      const id = a.replace(/->+/g, '-');
      if (id !== a && !fixed.has(el)) { fixed.add(el); say(id, 'weakened', `umlimator:id ${a} holds "->", which names a map's lines by position: read as ${id}`); }
      return id;
    };
    const said = new Set(); // BPMN's own attributes set and not read (startQuantity, isForCompensation, ...): each said once
    // and, for a line said at a boundary event later dropped (its host not read), the next element read with that attribute
    // to say it at in its place: a line -> its attribute, an attribute -> [element, id, value] of each element after the first (audit 64)
    const onceOf = new Map(), later = new Map();
    const once = k => `the attribute ${k}: not read, here or elsewhere in the file`;
    const foreign = (el, id) => {
      for (const k of Object.keys(el.$attrs || {})) if (!k.startsWith('xmlns') && !(pre && k.startsWith(pre))) say(id, 'skipped', `the attribute ${k}: not read`);
      for (const k of Object.keys(el)) {
        const p = el.$type !== 'bpmn:Definitions' && el.$descriptor?.propertiesByName?.[k];
        if (!p || !p.isAttr || p.isReference || BX_ATTRS.has(k) || el[k] === p.default) continue;
        if (said.has(k)) { if (!later.has(k)) later.set(k, []); later.get(k).push([el, id, el[k]]); continue; }
        said.add(k); const r0 = report.length; say(id, 'skipped', once(`${k}="${el[k]}"`)); if (report.length > r0) onceOf.set(report.at(-1), k);
      }
    };
    foreign(defs, '');
    const elOf = new Map(); // a moddle element -> its node or lane
    const skip = (el, parent, why = 'outside the subset') => {
      const id = el.id || '';
      say(id || parent || '', 'skipped', `${(el.$type || 'an element').replace('bpmn:', '')} ${why}: kept under ext.bpmn, not read`);
      skipped.push({ ...(parent ? { parent } : {}), element: keep(el, id || parent || '') });
    };
    // an element as JSON for ext.bpmn, an attribute no model key can hold (toString, __proto__) left out of it and said (audit 65)
    const keep = (el, line) => { const lost = new Set(), j = bxJson(el, 0, k => lost.add(k));
      for (const k of lost) say(line, 'skipped', `the attribute ${k}, a name no model key holds: not kept`); return j; };
    const ext = (el, parent) => { if (el.extensionElements) skip(el.extensionElements, parent, '(an extension)'); };
    ext(defs, null);
    const add = (el, type, parent, props = {}, label = el.name) => {
      const id = idOf(el);
      if (!bxStr(id) || byId.has(id)) { skip(el, parent, id ? `has the id ${id}, taken` : 'has no id'); return null; }
      const doc = (el.documentation || []).map(d => d.text).filter(bxStr).join('\n');
      if (doc) props.documentation = doc;
      const n = { id, type, ...(bxStr(label) ? { label } : {}), ...(parent ? { parent } : {}), ...(Object.keys(props).length ? { props } : {}) };
      nodes.push(n); byId.set(id, n); elOf.set(el, n); foreign(el, id);
      ext(el, id);
      return n;
    };
    const weak = (n, what, key, value) => { (n.ext ??= { bpmn: {} }).bpmn[key] = value; say(n.id, 'weakened', `${what}: kept under ext.bpmn, read as plain`); };
    const pending = []; // [moddle element, model type, from element, to element, parent]
    const defaults = [], lineOf = new Map(); // [node, its default flow's moddle element]; a sequence flow's moddle element -> its line
    const groups = [], tagged = [], hosts = []; // groups by their category value; elements naming category values; boundary events' hosts

    // a process's (a collaboration's, a lane set's) name and documentation the model has no place for (audits 45 and 46)
    const procLost = c => [bxStr(c.name) && 'name', (c.documentation || []).some(d => bxStr(d.text)) && 'documentation'].filter(Boolean);
    const both = a => (a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a.at(-1)}` : a[0]);
    // participants, their message flows and artifacts
    const owner = new Map(), queue = [];
    for (const r of defs.rootElements || []) {
      if (r.$type === 'bpmn:Collaboration') {
        ext(r, null);
        // its name and documentation: the model has no collaboration to hold them (the writer makes its own), said (audit 46)
        if (procLost(r).length) say(idOf(r) || '', 'skipped', `collaboration ${idOf(r) || '(no id)'}${bxStr(r.name) ? ` ("${r.name}")` : ''}: its ${both(procLost(r))} not kept`);
        for (const p of r.participants || []) {
          const n = add(p, 'bpmn.Participant', null); if (!n) continue;
          tagged.push([p, n]);
          if (p.processRef && owner.has(p.processRef)) { // the first keeps it, as the writer gives each pool its own
            const first = owner.get(p.processRef).id;
            say(n.id, 'skipped', `its process ${p.processRef.id} is also ${first}'s: its content is read into ${first}`);
          } else if (p.processRef) {
            owner.set(p.processRef, n);
            const base = p.id + '-process', ref = p.processRef.id;
            if (ref !== base && !(ref.startsWith(base + '-') && /^\d+$/.test(ref.slice(base.length + 1)))) n.props = { ...n.props, processRef: ref };
          }
        }
        for (const f of r.messageFlows || []) pending.push([f, 'bpmn.MessageFlow', f.sourceRef, f.targetRef, null]);
        queue.push([{ artifacts: r.artifacts }, null]);
        for (const x of [...(r.conversations || []), ...(r.conversationLinks || [])]) skip(x, null);
      } else if (r.$type === 'bpmn:Process') queue.push([r, null]);
      else if (r.$type !== 'bpmn:DataStore' && r.$type !== 'bpmn:Category') skip(r, null);
    }
    // a process with no pool: the model has no place for its id or name (the writer writes one process for what is in no pool,
    // §12.3), so a name, or an id other than one the writer makes, is said; a second such process is read into the first, said
    // too (audit 32: bpmn.io's Process_1 "Order handling" and two processes in no pool were read with nothing said)
    // a process's name and documentation the model has no place for, in a pool or not (audit 45: a pool's process "Order
    // handling" and its documentation were read with nothing said, and a process in no pool said its name, not its documentation)
    const unpooled = queue.map(([c]) => c).filter(c => c.$type === 'bpmn:Process' && !owner.has(c));
    // the first one's id is lost only where the writer would not make it again: it writes "process", else the next free id
    // ("process-2" when the model reads an element or a view by that id), worked out once the whole file is read, its line put
    // in its place (audit 46: "process" with a name was said to lose its id, and "process-3", written back "process", was not)
    let firstLost = null;
    unpooled.forEach((c, k) => { const id = idOf(c) || '', nm = bxStr(c.name) ? ` ("${c.name}")` : '', first = idOf(unpooled[0]) || '(no id)';
      if (k) say(id, 'skipped', `process ${id || '(no id)'}${nm}, a second in no pool: read into one process with ${first}, its ${both(['id', ...procLost(c)])} not kept`);
      else firstLost = { at: report.length, id, nm, lost: procLost(c) }; });
    for (const [c, n] of owner) { const lost = procLost(c), id = idOf(c) || '(no id)';
      if (lost.length) say(n.id, 'skipped', `process ${id}${bxStr(c.name) ? ` ("${c.name}")` : ''}, ${n.id}'s: its ${both(lost)} not kept`); }
    // a process's lanes are its participant's members, nested by parent; a flow node is in the deepest lane naming it
    const laneOf = new Map(), depth = new Map(); let flatLane = 0;
    // every lane naming a flow node, and the lanes read in order (each lane's own after it): a node named by two lanes, neither
    // inside the other, which BPMN's partition refuses, is read in one and the rest said (audit 80)
    const namedBy = new Map(), laneUp = new Map(), laneAt = new Map(), lanesRead = [];
    for (const [proc] of queue) {
      if (proc.$type !== 'bpmn:Process') continue;
      const pool = owner.get(proc), stack = (proc.laneSets || []).flatMap(s => (s.lanes || []).map(l => [l, null, 0])).reverse();
      // a lane set's name and documentation, a child lane set's too: the model keeps lanes, not their sets (audit 46)
      const setLost = (s, by) => { if (s && procLost(s).length) say(idOf(s) || '', 'skipped', `lane set ${idOf(s) || '(no id)'}${bxStr(s.name) ? ` ("${s.name}")` : ''}${by}: its ${both(procLost(s))} not kept`); };
      (proc.laneSets || []).forEach(s => setLost(s, ''));
      while (stack.length) {
        const [l, up, d] = stack.pop();
        if (!pool) { skip(l, null, 'of a process with no pool'); continue; }
        setLost(l.childLaneSet, ` in lane ${idOf(l) || '(no id)'}`);
        const id = idOf(l);
        if (!bxStr(id) || byId.has(id)) { skip(l, pool.id, id ? `has the id ${id}, taken` : 'has no id'); continue; }
        const doc = (l.documentation || []).map(x => x.text).filter(bxStr).join('\n');
        const m = { id, type: 'bpmn.Lane', ...(bxStr(l.name) ? { label: l.name } : {}), ...(up ? { parent: up } : {}), ...(doc ? { props: { documentation: doc } } : {}) };
        (pool.members ??= []).push(m); byId.set(id, m); foreign(l, id); ext(l, id);
        for (const f of l.flowNodeRef || []) {
          if (f.$parent && f.$parent.$type === 'bpmn:Process' && f.$parent !== proc) say(id, 'skipped', `flowNodeRef ${f.id}: a flow node of another process, left in its own`);
          else { if (!namedBy.has(f)) namedBy.set(f, []); namedBy.get(f).push(l); if (!(depth.get(f) >= d)) { laneOf.set(f, id); depth.set(f, d); } }
        }
        laneAt.set(l, lanesRead.length); lanesRead.push(l); for (const c of l.childLaneSet?.lanes || []) laneUp.set(c, l);
        const flat = d + 1 >= BX_NEST; // a lane BX_NEST deep: the lanes it holds are read beside it
        if (flat && (l.childLaneSet?.lanes || []).length && !flatLane++) say(id, 'approximated', `lane ${id} is nested ${BX_NEST} deep: the lanes it holds are read flat from there`);
        if (l.childLaneSet) stack.push(...(l.childLaneSet.lanes || []).map(c => flat ? [c, up, d] : [c, id, d + 1]).reverse());
      }
    }
    // flow elements and artifacts, container by container (iterative: a sub-process queues its own)
    const objects = new Set(), refd = new Set(); let flatSub = 0;
    for (let q = 0; q < queue.length; q++) {
      const [c, inner, deep = 0] = queue[q], pool = c.$type === 'bpmn:Process' ? owner.get(c) : null, parent = inner || (pool && pool.id) || null;
      if (c.$type === 'bpmn:Process') { foreign(c, c.id || ''); ext(c, parent); }
      else for (const s of c.laneSets || []) skip(s, inner, 'of a sub-process');
      for (const el of c.flowElements || []) {
        const t = el.$type, kind = t.replace('bpmn:', ''), at = (pool && laneOf.get(el)) || parent;
        let n = null;
        const r0 = report.length, s0 = skipped.length, p0 = pending.length; // what reading it says, keeps and links: a boundary event's, taken back if it is dropped
        if (t in BX_TASK) {
          n = add(el, 'bpmn.Task', at, { taskType: BX_TASK[t] in BX_TASK_OUT ? BX_TASK[t] : 'none' });
          if (n && el.default) defaults.push([n, el.default]);
          if (n && !(BX_TASK[t] in BX_TASK_OUT)) weak(n, `a ${BX_TASK[t]} task`, 'task', BX_TASK[t]);
        } else if (t === 'bpmn:SubProcess' && !el.triggeredByEvent) {
          n = add(el, 'bpmn.SubProcess', at);
          if (n && deep >= BX_NEST && !flatSub++) say(n.id, 'approximated', `sub-process ${n.id} is nested over ${BX_NEST} deep: what it holds is read flat from there`);
          if (n) queue.push(deep >= BX_NEST ? [el, inner, deep] : [el, n.id, deep + 1]);
          if (n && el.default) defaults.push([n, el.default]);
        } else if (t === 'bpmn:CallActivity') { n = add(el, 'bpmn.CallActivity', at, bxStr(el.calledElement) ? { calledElement: el.calledElement } : {}); if (n && el.default) defaults.push([n, el.default]); }
        else if (kind in BX_DEFS) {
          const ds = el.eventDefinitions || [], def = ds.length ? BX_DEF[ds[0].$type] : 'none';
          if (ds.length > 1 || !BX_DEFS[kind].includes(def)) { skip(el, at, `with ${ds.map(d => d.$type.replace('bpmn:', '')).join(', ') || 'no definition'}`); continue; }
          const props = { definition: def };
          if (t === 'bpmn:BoundaryEvent') props.cancelActivity = el.cancelActivity !== false;
          n = add(el, `bpmn.${kind}`, at, props);
          const time = ds[0] && ['timeDate', 'timeDuration', 'timeCycle'].filter(k => ds[0][k]).map(k => [k, ds[0][k].body ?? '']);
          if (n && time && time.length) weak(n, `a timer's ${time.map(x => x[0]).join(', ')}`, 'timer', Object.fromEntries(time));
        } else if (t === 'bpmn:ExclusiveGateway' || t === 'bpmn:ParallelGateway') {
          n = add(el, `bpmn.${kind}`, at);
          if (n && el.default) defaults.push([n, el.default]); // a parallel gateway has none (moddle reads no default on one)
        } else if (t === 'bpmn:DataObjectReference') {
          n = add(el, 'bpmn.DataObject', parent, {}, bxStr(el.name) || (el.dataObjectRef && el.dataObjectRef.name));
          if (el.dataObjectRef) refd.add(el.dataObjectRef);
        } else if (t === 'bpmn:DataObject') { objects.add([el, parent]); continue; }
        else if (t === 'bpmn:DataStoreReference') {
          const s = el.dataStoreRef, ref = s && (bxStr(s.name) || s.id);
          n = add(el, 'bpmn.DataStoreReference', parent, ref ? { dataStoreRef: ref } : {});
        } else if (t === 'bpmn:SequenceFlow') {
          pending.push([el, 'bpmn.SequenceFlow', el.sourceRef, el.targetRef, parent]);
          if (el.conditionExpression) pending.at(-1).push(['a condition', 'condition', el.conditionExpression.body ?? '']);
          continue;
        } else { skip(el, at); continue; }
        if (!n) continue;
        tagged.push([el, n]);
        if (el.loopCharacteristics) skip(el.loopCharacteristics, n.id, '(a marker outside the subset)');
        const ends = new Set((el.dataInputAssociations || []).map(a => a.targetRef)); // the writer's placeholder ends
        for (const x of [el.ioSpecification, el.inputSet, el.outputSet, ...(el.properties || []), ...(el.dataInputs || []), ...(el.dataOutputs || [])]) if (x && !ends.has(x)) skip(x, n.id);
        for (const a of el.dataInputAssociations || []) {
          pending.push([a, 'bpmn.DataAssociation', (a.sourceRef || [])[0], el, null]);
          if (a.sourceRef?.length > 1) { // a line has one source: the rest are said and kept
            say(a.id || n.id, 'skipped', `its sources after the first (${a.sourceRef.slice(1).map(x => x.id).join(', ')}): kept under ext.bpmn, not read`);
            skipped.push({ parent: n.id, element: keep(a, a.id || n.id) });
          }
        }
        for (const a of el.dataOutputAssociations || []) pending.push([a, 'bpmn.DataAssociation', el, a.targetRef, null]);
        // its lines, its kept parts (an output set, a data output, a marker) and its data associations, all inside its own
        // ext.bpmn entry if it is dropped: the snapshot is taken once they are all read (audit 64)
        if (t === 'bpmn:BoundaryEvent') hosts.push([n, el.attachedToRef, el, at, report.slice(r0), skipped.slice(s0), pending.slice(p0)]);
      }
      for (const a of c.artifacts || []) {
        if (a.$type === 'bpmn:TextAnnotation') { const n = add(a, 'bpmn.TextAnnotation', parent, {}, a.text); if (n) tagged.push([a, n]); }
        else if (a.$type === 'bpmn:Group') {
          const n = add(a, 'bpmn.Group', parent, {}, a.categoryValueRef && a.categoryValueRef.value);
          if (n && a.categoryValueRef) groups.push([a.categoryValueRef, n.id]);
        } else if (a.$type === 'bpmn:Association') pending.push([a, 'bpmn.Association', a.sourceRef, a.targetRef, null]);
        else skip(a, parent);
      }
    }
    for (const [o, parent] of objects) if (!refd.has(o)) add(o, 'bpmn.DataObject', parent);
    // a boundary event's host is an activity read; else the event is kept whole under ext.bpmn, as a line to an end not read
    // is, and its lines go the same way: a boundary event on nothing is no model validate() takes (audit 63)
    const dropped = new Set(hosts.filter(([n, h]) => { const a = h && elOf.get(h); return !(a && BX_ACTIVITY.has(a.type)); }).map(x => x[2]));
    if (dropped.size) {
      const dropNodes = new Set(), dropSkipped = new Set(), dropPending = new Set(), dropReport = new Set();
      const reportAt = new Map(report.map((x, i) => [x, i])), firstAt = firstLost ? firstLost.at : -1;
      const compact = (arr, drop, key = x => x) => {
        if (!drop.size) return;
        let w = 0;
        for (let i = 0; i < arr.length; i++) if (!drop.has(key(arr[i]))) arr[w++] = arr[i];
        arr.length = w;
      };
      for (const [n, h, el, at, lines, kept, links] of hosts) {
        if (!dropped.has(el)) { n.props.attachedTo = elOf.get(h).id; continue; }
        dropNodes.add(n); byId.delete(n.id); elOf.delete(el); // what was said of it as read goes too
        for (const x of lines) { const i = reportAt.get(x); if (i === undefined) continue;
          // an attribute said once for the file: said at the next element read with it, in the same place (audit 64)
          const k = onceOf.get(x), next = k && (later.get(k) || []).find(([e]) => !dropped.has(e));
          if (next) { const y = { line: next[1], status: 'skipped', message: once(`${k}="${next[2]}"`) }; onceOf.set(y, k); report[i] = y; reportAt.delete(x); reportAt.set(y, i); continue; }
          dropReport.add(x); droppedReport++; reportAt.delete(x); if (firstLost && i < firstAt) firstLost.at--; }
        for (const x of kept) dropSkipped.add(x);
        for (const x of links) dropPending.add(x);
        skip(el, at, h ? `whose host ${idOf(h) || '(no id)'} is not read` : 'on no host');
      }
      compact(nodes, dropNodes);
      compact(report, dropReport);
      droppedReport = 0;
      compact(skipped, dropSkipped);
      compact(pending, dropPending);
      compact(tagged, dropNodes, t => t[1]);
    } else {
      for (const [n, h] of hosts) n.props.attachedTo = elOf.get(h).id;
    }
    // a lane holds the lanes read after it up to its count, as they are read depth first (no walk up a chain per node)
    const laneCount = new Map(); for (let i = lanesRead.length; i--;) { const l = lanesRead[i], u = laneUp.get(l), k = (laneCount.get(l) || 0) + 1;
      laneCount.set(l, k); if (u && laneAt.has(u)) laneCount.set(u, (laneCount.get(u) || 0) + k); }
    const holds = (x, y) => laneAt.get(x) <= laneAt.get(y) && laneAt.get(y) < laneAt.get(x) + laneCount.get(x);
    for (const [f, ls] of namedBy) { const n = elOf.get(f), at = laneOf.get(f); if (!n || n.parent !== at || ls.length < 2) continue;
      const read = ls.find(l => idOf(l) === at), also = [...new Set(ls.filter(l => !holds(l, read)).map(idOf))];
      if (also.length) say(n.id, 'approximated', `${n.id} is in lanes ${both([at, ...also])}: read in ${at} (a flow node is in one lane of a lane set)`); }
    // the groups an element is in: its category values', or for an artifact its umlimator:groups
    const groupOf = new Map(groups);
    for (const [el, n] of tagged) {
      const vals = el.categoryValueRef || (attr(el, 'groups') || '').split(' ').map(v => elementsById && elementsById[v]).filter(Boolean);
      const ids = [...new Set(vals.map(v => groupOf.get(v)).filter(Boolean))];
      if (ids.length) n.props = { ...n.props, categoryValueRef: ids };
    }
    // a node's pool and process level as validate() finds them (sequence-scope, message-scope, data-ends): up its parents, a
    // lane's parent lane, else its pool
    const laneIn = new Map(); for (const n of nodes) if (n.type === 'bpmn.Participant') for (const m of n.members || []) laneIn.set(m.id, n.id);
    const upFind = (x, ok) => { for (let p = x, seen = new Set(); p && !seen.has(p); p = byId.get(laneIn.has(p.id) ? p.parent ?? laneIn.get(p.id) : p.parent)) { seen.add(p); if (ok(p)) return p.id; } return null; };
    const poolOf = x => upFind(x, p => p.type === 'bpmn.Participant'), levelOf = x => upFind(x, p => p !== x && (p.type === 'bpmn.SubProcess' || p.type === 'bpmn.Participant'));
    const isData = x => x.type === 'bpmn.DataObject' || x.type === 'bpmn.DataStoreReference';
    // a line whose ends validate() refuses (sequence-ends, message-ends, data-ends): the same, after the none event a message flow
    // leaves or arrives at is read as a message one below (audit 80: a flow into a start or boundary event, out of an end
    // event, to data or an annotation, a message flow at a gateway or a timer start were read and failed validate())
    const flowKind = x => BX_ACTIVITY.has(x.type) || x.type.replace('bpmn.', '') in BX_DEFS || x.type === 'bpmn.ExclusiveGateway' || x.type === 'bpmn.ParallelGateway';
    const what = x => { const d = x.props && x.props.definition, w = `${d && d !== 'none' ? d + ' ' : ''}${x.type.replace('bpmn.', '').replace(/(?<=.)([A-Z])/g, ' $1').toLowerCase()}`;
      return `the ${w} ${x.id}`; };
    const msgOr = (x, kinds, none) => kinds.includes(x.type) && x.props && (x.props.definition === 'message' || (none && x.props.definition === 'none'));
    const badEnds = (type, from, to) => {
      if (type === 'bpmn.SequenceFlow') {
        if (!flowKind(from) || !flowKind(to)) return `joining ${what(flowKind(from) ? to : from)} (sequence-ends: a sequence flow joins activities, events and gateways)`;
        if (to.type === 'bpmn.StartEvent' || to.type === 'bpmn.BoundaryEvent') return `into ${what(to)} (sequence-ends: nothing flows into one)`;
        if (from.type === 'bpmn.EndEvent') return `out of ${what(from)} (sequence-ends: nothing flows out of one)`;
      }
      if (type === 'bpmn.MessageFlow') { const end = x => x.type === 'bpmn.Participant' || BX_ACTIVITY.has(x.type);
        if (!end(from) && !msgOr(from, ['bpmn.EndEvent', 'bpmn.IntermediateThrowEvent'], true)) return `leaving ${what(from)} (message-ends: a message flow leaves a pool, an activity or a message throw or end event)`;
        if (!end(to) && !msgOr(to, ['bpmn.StartEvent'], true) && !msgOr(to, ['bpmn.IntermediateCatchEvent', 'bpmn.BoundaryEvent'], false)) return `arriving at ${what(to)} (message-ends: a message flow arrives at a pool, an activity or a message start, catch or boundary event)`;
      }
      if (type === 'bpmn.DataAssociation') { const d = [from, to].filter(isData), o = isData(from) ? to : from, ev = o.type.replace('bpmn.', '') in BX_DEFS;
        if (d.length !== 1 || !(BX_ACTIVITY.has(o.type) || ev)) return `joining ${what(from)} and ${what(to)} (data-ends: a data association joins a data object or store with an activity or an event)`;
        if (o === to && ['bpmn.StartEvent', 'bpmn.IntermediateCatchEvent', 'bpmn.BoundaryEvent'].includes(o.type)) return `into ${what(o)} (data-ends: a catch event only gives data)`;
        if (o === from && ['bpmn.EndEvent', 'bpmn.IntermediateThrowEvent'].includes(o.type)) return `out of ${what(o)} (data-ends: a throw event only takes data)`;
      }
      return null;
    };
    // a line no model holds, which BPMN refuses too, as validate() words it: kept whole under ext.bpmn and said, as a line to an end
    // not read is, so the model read passes validate() (audit 65: a sequence flow across pools, a message flow inside one pool or
    // to a process in no pool, an association with no text annotation were read and the model failed validate(), nothing said)
    const outOfScope = (type, from, to) => {
      if (type === 'bpmn.SequenceFlow' && levelOf(from) !== levelOf(to)) return poolOf(from) !== poolOf(to) ? 'across pools (a message flow joins pools)' : 'across sub-processes';
      if (type === 'bpmn.MessageFlow') { const p = poolOf(from), q = poolOf(to); if (p == null || q == null) return 'with an end in no pool'; if (p === q) return 'inside one pool (a sequence flow joins it)'; }
      if (type === 'bpmn.Association' && from.type !== 'bpmn.TextAnnotation' && to.type !== 'bpmn.TextAnnotation') return 'with no text annotation at either end';
      if (type === 'bpmn.DataAssociation') { const d = isData(from) ? from : to, o = d === from ? to : from, p = poolOf(d), q = poolOf(o);
        if (p != null && q != null && p !== q) return 'from data of one pool to another pool (data stays in its pool)'; }
      return null;
    };
    // lines, once every node is known: an end that is not read is said
    for (const [el, type, a, b, , w] of pending) {
      const id = idOf(el), from = a && elOf.get(a), to = b && elOf.get(b);
      if (!from || !to) { skip(el, null, `whose ${!from ? 'source' : 'target'} is not read`); continue; }
      if (!bxStr(id) || byId.has(id)) { skip(el, null, id ? `has the id ${id}, taken` : 'has no id'); continue; }
      const why = badEnds(type, from, to) || outOfScope(type, from, to);
      if (why) { skip(el, null, why); continue; }
      const doc = (el.documentation || []).map(x => x.text).filter(bxStr).join('\n'), props = {};
      if (doc) props.documentation = doc;
      if (type === 'bpmn.Association' && el.associationDirection && el.associationDirection !== 'None') props.direction = el.associationDirection.toLowerCase();
      const e = { id, type, from: from.id, to: to.id, ...(bxStr(el.name) && type.endsWith('Flow') ? { label: el.name } : {}), ...(Object.keys(props).length ? { props } : {}) };
      edges.push(e); byId.set(id, e); lineOf.set(el, e); foreign(el, id); ext(el, id);
      if (w) weak(e, w[0], w[1], w[2]);
      // what the diagram keeps and does not draw (notes/milestone-4b.md §8.3): said, never shown as nothing (audit 27)
      const on = x => (x.type === 'bpmn.BoundaryEvent' && x.props && x.props.attachedTo) || null; // a boundary event's activity
      if (type === 'bpmn.MessageFlow' && from.type === 'bpmn.Participant' && to.type === 'bpmn.Participant') say(id, 'weakened', 'a message flow between two pools: kept, not drawn (it needs an activity or event at one end)');
      else if ((on(from) || on(to)) && (on(from) || from.id) === (on(to) || to.id)) say(id, 'weakened', 'a line from a boundary event to its own activity: kept, not drawn');
      // a message flow out of a none end or throw event, or into a none start event, as bpmn-js lets a user draw: the
      // event read as a message one, which the flow makes it, and said (message-ends, audit 44)
      if (type === 'bpmn.MessageFlow') for (const [x, kinds, how] of [[from, ['bpmn.EndEvent', 'bpmn.IntermediateThrowEvent'], 'leaves'], [to, ['bpmn.StartEvent'], 'arrives at']])
        if (kinds.includes(x.type) && x.props && x.props.definition === 'none') { const w = x.type === 'bpmn.StartEvent' ? 'start' : x.type === 'bpmn.EndEvent' ? 'end' : 'intermediate throw';
          x.props.definition = 'message'; say(x.id, 'weakened', `a none ${w} event the message flow ${id} ${how}: read as a message ${w} event`); }
      if ((el.categoryValueRef || []).length) {
        (e.ext ??= { bpmn: {} }).bpmn.categoryValueRef = el.categoryValueRef.map(v => v.id);
        say(id, 'skipped', 'its groups (categoryValueRef, which row 24 gives no line): kept under ext.bpmn, not read');
      }
      // an association with a pool or a group is kept and not drawn (notes/milestone-4b.md §8.3; connect refuses it): said,
      // as the lane case is (audit 28)
      const ends = [from.type, to.type];
      if (type === 'bpmn.Association' && (ends.includes('bpmn.Participant') || ends.includes('bpmn.Group'))) say(id, 'weakened', `an association with a ${ends.includes('bpmn.Group') ? 'group' : 'pool'}: kept, not drawn`);
    }
    // a default flow (an exclusive gateway's or an activity's `default`): props.default, the id of that sequence flow, once
    // the lines are read; one that is not a sequence flow out of it read is kept under ext.bpmn and said, as validate()'s
    // default-flow refuses it
    for (const [n, d] of defaults) { const e = lineOf.get(d);
      if (e && e.type === 'bpmn.SequenceFlow' && e.from === n.id) n.props = { ...n.props, default: e.id };
      else weak(n, `a default flow, ${idOf(d) || '(no id)'}, that is no sequence flow out of it read`, 'default', idOf(d)); }
    // views: one per diagram, its shapes in order; what no plane shows goes to the first
    const shown = new Set(), seen = new Set(), first = new Map(); // nodes in a plane; view ids; a node -> the first two views showing it
    let placed = false;
    for (const d of defs.diagrams || []) {
      const plane = d.plane || {}, id = idOf(d);
      if (!bxStr(id) || seen.has(id)) { skip(d, null, id ? `has the id ${id}, taken` : 'has no id'); continue; }
      const subject = plane.bpmnElement && elOf.get(plane.bpmnElement), v = { id, diagram: 'bpmn', ...(bxStr(d.name) ? { title: d.name } : {}), parent: null, nodeIds: [] };
      if (subject && subject.type === 'bpmn.SubProcess') { v.subject = subject.id; subject.opensView ??= id; }
      const ids = new Set();
      for (const s of plane.planeElement || []) {
        placed = true;
        const n = s.bpmnElement && elOf.get(s.bpmnElement);
        if (s.$type === 'bpmndi:BPMNShape' && n && !ids.has(n.id)) { ids.add(n.id); v.nodeIds.push(n.id); shown.add(n.id); const f = first.get(n.id) || []; if (f.length < 2) first.set(n.id, [...f, v]); }
      }
      views.push(v); seen.add(id);
    }
    for (const v of views) if (v.subject) { // the first other view that shows its subject
      const w = (first.get(v.subject) || []).find(x => x !== v);
      v.parent = w ? w.id : null;
    }
    if (placed) say('', 'skipped', 'positions and sizes in the diagram interchange are not kept: umlimator lays each view out (R5)');
    // the ids the model keeps, a pool's processRef among them, which the writer writes back as they are
    const kept = new Set();
    for (const n of nodes) { kept.add(n.id); if (n.props && typeof n.props.processRef === 'string') kept.add(n.props.processRef); for (const m of bxList(n.members)) if (m) kept.add(m.id); }
    for (const e of edges) kept.add(e.id);
    if (!views.length) { // its view: the next free of BX_VIEW, so it takes no id the writer must write back, a processRef "process"
      // say, nor the id of the process in no pool, which the writer then gives back to it (audit 48)
      let id = BX_VIEW;
      for (let k = 2; kept.has(id) || (firstLost && firstLost.id === id); k++) id = `${BX_VIEW}-${k}`;
      views.push({ id, diagram: 'bpmn', parent: null, nodeIds: [] }); seen.add(id);
      if (nodes.length) say('', 'skipped', `no diagram interchange: every element is in one view, ${id}`);
    }
    for (const n of nodes) if (!shown.has(n.id)) views[0].nodeIds.push(n.id);
    if (firstLost) { // the id the writer gives the process in no pool (writeBpmnXml's free('process')): taken by an id the model keeps?
      const taken = id => kept.has(id) || seen.has(id);
      const { at, id, nm, lost } = firstLost, remade = (() => { let r = 'process', k = 1; while (taken(r)) r = `process-${++k}`; return r; })(), idLost = id !== remade;
      if (idLost || lost.length) { const line = { line: id, status: 'skipped', message: `process ${id || '(no id)'}${nm}, in no pool: its elements are read in no pool, its ${both([...(idLost ? ['id'] : []), ...lost])} not kept` };
        if (report.length < BX_MAX) report.splice(at, 0, line); else more++; } }
  } catch (e) { // moddle's parser or handlers, or a getter, threw (a RangeError at depth among them): nothing is kept
    droppedReport = 0; nodes.length = edges.length = views.length = skipped.length = 0;
    say('', 'skipped', `the file could not be read (${bxWhy(e)}): nothing read`);
  }
  return result();
}

const BX_PROTOS = new Set([Object.prototype, Array.prototype, Function.prototype, Date.prototype, Map.prototype, Set.prototype, RegExp.prototype, Error.prototype]);
const BX_IS_PROXY = (() => { try { const p = globalThis['process'], u = p && typeof p.getBuiltinModule === 'function' ? p.getBuiltinModule('node:util') : null; return u && u.types && typeof u.types.isProxy === 'function' ? u.types.isProxy : null; } catch { return null; } })();
const BX_MAX_ARR = 1e6;
const BX_INDEX = /^(?:0|[1-9]\d*)$/;
const bxTooBig = (x, proxy = !!(BX_IS_PROXY && BX_IS_PROXY(x)), keys = null, len = null) => {
  try {
    const n = len ?? x.length;
    if (!Number.isInteger(n) || n < 0 || n > BX_MAX_ARR) return true;
    if (n <= 65536) return false;
    const ks = keys ?? Object.keys(x), minIdx = n - 65536;
    if (ks.length < minIdx) return true;
    if (!proxy && BX_INDEX.test(ks[minIdx - 1]) && +ks[minIdx - 1] < n) return false;
    let idx = 0;
    for (let i = 0; i < ks.length; i++) { const k = ks[i]; if (BX_INDEX.test(k) && +k < n) idx++; }
    return idx < minIdx;
  } catch { return true; }
};
const BX_PROBE = ['id', 'type', 'label', 'parent', 'props', 'members', 'opensView', 'ext', 'from', 'to', 'diagram', 'title', 'subject', 'nodeIds', 'nodes', 'edges', 'views', 'root', 'documentation', 'taskType', 'default', 'processRef', 'calledElement', 'direction', 'definition', 'attachedTo', 'cancelActivity', 'dataStoreRef', 'categoryValueRef', 'pts', 'x', 'y', 'w', 'h', 'bpmn'];
const BX_COLL = new Set(['nodes', 'members', 'edges', 'views']);
const bxOwnKey = (o, k, value) => Object.defineProperty(o, k, { value, writable: true, enumerable: true, configurable: true });
function bxNeedsCopy(root) {
  if (!root || typeof root !== 'object') return false;
  const todo = [root], seen = new Set();
  while (todo.length) {
    const o = todo.pop();
    if (seen.has(o)) continue; seen.add(o);
    let list, keys, names, proto, len = 0, proxy = false;
    try { list = Array.isArray(o);
      if (list) { len = o.length; void o[Symbol.iterator]; proxy = !!(BX_IS_PROXY && BX_IS_PROXY(o)); if (!Number.isInteger(len) || len < 0 || len > BX_MAX_ARR) return true; }
      keys = Object.keys(o);
      if (list && bxTooBig(o, proxy, keys, len)) return true;
      names = Object.getOwnPropertyNames(o); proto = Object.getPrototypeOf(o);
    } catch { return true; }
    const keySet = keys.length > 12 ? new Set(keys) : null;
    const hasKey = k => (keySet ? keySet.has(k) : keys.includes(k));
    if (names.length > keys.length + (list ? 1 : 0)) {
      for (const k of names) {
        if ((list && k === 'length') || hasKey(k)) continue;
        let d; try { d = Object.getOwnPropertyDescriptor(o, k); } catch { return true; }
        if (d && typeof d.get === 'function') { let v; try { v = o[k]; } catch { return true; } if (v && typeof v === 'object') todo.push(v); }
      }
    }
    if (proto !== null && !BX_PROTOS.has(proto)) {
      const seenP = new Set(), checked = new Set(names);
      for (let cur = proto; cur && !BX_PROTOS.has(cur) && !seenP.has(cur);) {
        seenP.add(cur);
        let pnames; try { pnames = Object.getOwnPropertyNames(cur); } catch { return true; }
        for (const k of pnames) {
          if (k === 'constructor' || checked.has(k)) continue;
          checked.add(k);
          let d; try { d = Object.getOwnPropertyDescriptor(cur, k); } catch { return true; }
          if (d && typeof d.get === 'function') { let v; try { v = o[k]; } catch { return true; } if (v && typeof v === 'object') todo.push(v); }
        }
        try { cur = Object.getPrototypeOf(cur); } catch { return true; }
      }
    }
    if (!list) {
      const nameSet = names.length > 12 ? new Set(names) : null;
      for (const k of BX_PROBE) {
        if (nameSet ? nameSet.has(k) : names.includes(k)) continue;
        let v; try { v = o[k]; } catch { return true; }
        if (v && typeof v === 'object') return true;
      }
    } else if (len > 0 && (proxy || names.length > keys.length + 1 || (proto !== null && !BX_PROTOS.has(proto)) || (!BX_IS_PROXY && (len > keys.length || !hasKey('0'))))) {
      const lim = proxy ? len : Math.min(len, 65536);
      for (let i = 0; i < lim; i++) {
        const k = String(i);
        if (hasKey(k)) continue;
        let v; try { v = o[i]; } catch { return true; }
        if (v !== undefined) return true;
        try { if (k in o) return true; } catch { return true; }
      }
    }
    for (let i = keys.length - 1; i >= 0; i--) {
      let x; try { x = o[keys[i]]; } catch { return true; }
      if (x && typeof x === 'object') todo.push(x);
    }
  }
  return false;
}
function bxSnap(root, say, isModel) {
  if (!bxNeedsCopy(root)) return root;
  if (isModel) {
    Array.isArray(root); Object.keys(root); Object.getPrototypeOf(root);
    void root.nodes; void root.edges; void root.views;
  }
  const obj = x => x !== null && typeof x === 'object', made = new Map(), badArr = new Set(), todo = [], DROP = {};
  const badElem = (x, coll) => {
    try {
      if (Array.isArray(x)) return null;
      Object.keys(x); Object.getPrototypeOf(x);
      void x.id; void (coll === 'views' ? x.diagram : x.type);
      return null;
    } catch (e) { return e; }
  };
  const take = (x, elId, path) => {
    if (!obj(x)) return x;
    if (made.has(x)) return made.get(x);
    if (badArr.has(x)) { if (path) say(elId, `${path} (array too large)`); return DROP; }
    let list, keys, proto, n = 0, scan = false, proxy = false;
    try { list = Array.isArray(x);
      if (list) { n = x.length; proxy = !!(BX_IS_PROXY && BX_IS_PROXY(x));
        if (!Number.isInteger(n) || n < 0 || n > BX_MAX_ARR) { badArr.add(x); if (path) say(elId, `${path} (array too large)`); return DROP; } }
      proto = Object.getPrototypeOf(x); keys = Object.keys(x);
      if (list && bxTooBig(x, proxy, keys, n)) { badArr.add(x); if (path) say(elId, `${path} (array too large)`); return DROP; }
      if (list && n > 0) {
        const namesLen = proxy ? keys.length + 1 : Object.getOwnPropertyNames(x).length;
        scan = proxy || namesLen > keys.length + 1 || (proto !== null && !BX_PROTOS.has(proto)) || (!BX_IS_PROXY && n <= 65536 && (n > keys.length || !keys.includes('0')));
      }
    } catch (e) {
      if (path) say(elId, `${path} (${bxMsg(e)})`);
      return DROP;
    }
    if (!list) {
      const extra = [], keySet = keys.length > 12 ? new Set(keys) : null;
      for (const k of BX_PROBE) {
        if (keySet ? keySet.has(k) : keys.includes(k)) continue;
        try { if (x[k] !== undefined) extra.push(k); } catch {}
      }
      if (extra.length) keys = [...keys, ...extra];
    }
    const y = list ? new Array(n) : {};
    made.set(x, y); todo.push([x, y, keys, list, elId, path, scan ? n : -1]);
    return y;
  };
  const out = take(root, '', '');
  if (out === DROP) { if (isModel) throw new Error('the model cannot be read'); return null; }
  while (todo.length) {
    const [x, y, keys, list, elId, path, sn] = todo.pop();
    let off = 0;
    const isColl = list && BX_COLL.has(path);
    const step = (k, at, i) => {
      if (isColl && at) {
        let el, has = false; try { el = i != null ? x[i] : x[k]; } catch (e) { off++; say('', `an element that throws when read (${bxMsg(e)})`); return; }
        if (i != null && el === undefined) { try { has = k in x; } catch (e) { off++; say('', `an element that throws when read (${bxMsg(e)})`); return; } if (!has) return; }
        if (obj(el)) {
          const err = badElem(el, path);
          if (err) { off++; say('', `an element that throws when read (${bxMsg(err)})`); return; }
        }
        let eid = ''; try { eid = obj(el) && typeof el.id === 'string' ? el.id : ''; } catch {}
        const v = take(el, eid, '');
        if (v === DROP) { off++; if (Array.isArray(el)) say('', `${path}[${k}] (array too large)`); return; }
        bxOwnKey(y, off ? String(+k - off) : k, v);
        return;
      }
      const nextPath = list ? path : path ? `${path}.${k}` : k;
      let val, has = false; try { val = i != null ? x[i] : x[k]; } catch (e) { if (at) off++; else say(elId, `${nextPath} (${bxMsg(e)})`); return; }
      if (i != null && val === undefined) { try { has = k in x; } catch { if (at) off++; else say(elId, `${nextPath} (cannot read)`); return; } if (!has) return; }
      const nextId = !list && path === '' && k === 'id' ? '' : elId;
      const v = take(val, nextId, list ? k : nextPath);
      if (v === DROP) { if (at) off++; return; }
      bxOwnKey(y, at && off ? String(+k - off) : k, v);
    };
    if (sn >= 0) {
      for (let i = 0; i < sn; i++) step(String(i), true, i);
      for (const k of keys) if (!(BX_INDEX.test(k) && +k < sn)) step(k, BX_INDEX.test(k), null);
    } else {
      for (const k of keys) step(k, list && BX_INDEX.test(k), null);
    }
    if (off) y.length -= off;
  }
  return out;
}

async function writeBpmnXml(model, viewId, geo, moddle) {
  const report = [];
  let more = 0;
  const say = (line, message) => { if (report.length < BX_MAX) report.push({ line: bxTxt(line), status: 'skipped', message: `${message}: not written` }); else more++; };
  const result = xml => {
    if (more) report.push({ line: '', status: 'skipped', message: `${more} more items like these: not listed` });
    return { xml, report };
  };
  try {
    if (!moddle || typeof moddle.create !== 'function') { say('', 'no bpmn-moddle instance given (npm install bpmn-moddle@10.3.1)'); return result(''); }
    model = bxSnap(model, say, true);
    geo = bxSnap(geo, () => {}, false);
    const M = (type, props) => { const el = moddle.create(type); for (const [k, v] of Object.entries(props)) if (v != null) el[k] = v; return el; };
    const all = bxList(model && model.nodes), nodes = all.filter(n => n && typeof n === 'object' && typeof n.type === 'string' && n.type.startsWith('bpmn.'));
    const edges = bxList(model && model.edges).filter(e => e && typeof e === 'object' && typeof e.type === 'string' && e.type.startsWith('bpmn.'));
    const allViews = bxList(model && model.views), views = allViews.filter(v => v && typeof v === 'object' && v.diagram === 'bpmn'), root = model ? views.findIndex(v => v.id === model.root) : -1;
    if (root > 0) views.unshift(...views.splice(root, 1)); // a reader takes the first diagram for the root
    if (all.length > nodes.length) say('', `elements of other diagrams (${all.length - nodes.length})`);
    if (allViews.length > views.length) say('', `views of other diagrams (${allViews.length - views.length})`);
    if (model && model.ext && model.ext.bpmn) say('', 'what the model keeps under ext.bpmn (elements a reader skipped)');
    for (const k of Object.keys(model && typeof model.ext === 'object' && model.ext || {})) if (k !== 'bpmn') say('', `what the model keeps under ext.${k}`);
    const pools = nodes.filter(n => n.type === 'bpmn.Participant'), members = pools.flatMap(p => bxList(p.members).filter(m => m && typeof m === 'object' && m.type === 'bpmn.Lane').map(m => [m, p]));
    // ids: a model id that is an XML name is the element's; the others escaped, after them, so none takes a model's id
    const used = new Set(), next = new Map(), xid = new Map(), ok = id => typeof id === 'string' && /^[A-Za-z_][\w.-]*$/.test(id);
    const free = base => { let k = next.get(base) || 1, id = k > 1 ? `${base}-${k}` : base; while (used.has(id)) id = `${base}-${++k}`; next.set(base, k); used.add(id); return id; };
    const things = [...nodes, ...members.map(x => x[0]), ...edges, ...views];
    for (const x of things) if (ok(x.id) && !used.has(x.id)) { used.add(x.id); xid.set(x, x.id); }
    for (const x of things) if (!xid.has(x)) xid.set(x, free('_' + [...bxTxt(x.id)].map(c => (/[A-Za-z0-9.-]/.test(c) ? c : `_${c.codePointAt(0).toString(16)}_`)).join('')));
    const els = new Map(), byId = new Map(nodes.map(n => [n.id, n])), laneOf = new Map(members.map(([m, p]) => [m.id, [m, p]]));
    const setId = (el, x) => {
      if (el.id === x.id) return;
      if (typeof x.id === 'string' && x.id.trim()) { el.$attrs['umlimator:id'] = x.id; return; }
      const blank = typeof x.id === 'string' || x.id == null;
      say(typeof x.id === 'string' ? x.id : bxTxt(x.id), blank ? 'a blank id, which a reader reads as none' : 'an id that is not text, which a reader reads as none');
    };
    const mk = (type, x, props = {}) => {
      const el = M(type, { id: xid.get(x), ...props }), doc = x.props && x.props.documentation;
      setId(el, x);
      if (bxStr(doc)) el.documentation = [M('bpmn:Documentation', { text: doc })];
      if (bxOdd(doc)) say(x.id, 'props.documentation, which is not text'); // dropped: said, as every other loss (audit 44)
      for (const k of Object.keys(x)) if (!BX_FIELDS.has(k)) say(x.id, k);
      for (const k of Object.keys(x.props || {})) if (!bxProp(x.type, k)) say(x.id, `props.${k}`);
      for (const k of Object.keys(typeof x.ext === 'object' && x.ext || {})) say(x.id, `what it keeps under ext.${k}`);
      if (x.label === '') say(x.id, 'an empty label, which a reader reads as none');
      return el;
    };
    // containers: a participant's process, made when something sits in it; a sub-process; the process for no pool
    const roots = [], procs = new Map(), stores = new Map();
    const collab = pools.length ? M('bpmn:Collaboration', { id: free('collaboration'), participants: [], messageFlows: [], artifacts: [] }) : null;
    let loose = null;
    const proc = p => {
      if (!p) return loose ??= (roots.push(M('bpmn:Process', { id: free('process'), flowElements: [], artifacts: [] })), roots.at(-1));
      if (!procs.has(p)) {
        const r = p.props && p.props.processRef, has = r != null && r !== '';
        const base = `${xid.get(p)}-process`, id = free(ok(r) ? r : base);
        if (has && !ok(r)) say(p.id, 'props.processRef, which is not an XML name');
        else if (has && id !== r) say(p.id, `props.processRef ${r}, an id already taken (written as ${id})`);
        else if (has && r.startsWith(base + '-') && /^\d+$/.test(r.slice(base.length + 1))) say(p.id, `props.processRef ${r}, which a reader takes for ${base} made unique`);
        procs.set(p, M('bpmn:Process', { id, flowElements: [], artifacts: [] })); roots.push(procs.get(p));
        els.get(p).processRef = procs.get(p);
      }
      return procs.get(p);
    };
    const subRing = new Set(), color = new Map();
    for (const start of nodes) {
      if (color.has(start)) continue;
      const path = [];
      let cur = start;
      while (cur && !color.has(cur)) {
        color.set(cur, 1);
        path.push(cur);
        const p = cur.parent;
        if (p == null || laneOf.has(p)) { cur = null; break; }
        const q = byId.get(p);
        if (!q || q.type === 'bpmn.Participant') { cur = null; break; }
        cur = q;
      }
      if (cur && color.get(cur) === 1) for (let k = path.indexOf(cur); k < path.length; k++) subRing.add(path[k]);
      for (const n of path) color.set(n, 2);
    }
    for (const n of nodes) if (subRing.has(n)) {
      say(n.id, `parent ${bxTxt(n.parent)}, which leads round to this ${n.type === 'bpmn.SubProcess' ? 'sub-process' : 'element'} (written at the top of its process)`);
    }
    const holderTarget = new Map();
    const findHolder = n => {
      if (subRing.has(n)) return null;
      if (holderTarget.has(n)) return holderTarget.get(n);
      const path = [];
      let cur = n, res = null;
      while (cur && !subRing.has(cur) && path.length <= all.length) {
        if (holderTarget.has(cur)) { res = holderTarget.get(cur); break; }
        path.push(cur);
        const up = cur.parent;
        if (up == null) { res = null; break; }
        if (laneOf.has(up)) { res = laneOf.get(up)[1]; break; }
        const q = byId.get(up);
        if (!q || subRing.has(q)) { res = null; break; }
        if (q.type === 'bpmn.Participant' || q.type === 'bpmn.SubProcess') { res = q; break; }
        cur = q;
      }
      for (const x of path) holderTarget.set(x, res);
      return res;
    };
    const holder = n => { const t = findHolder(n); return !t ? null : t.type === 'bpmn.SubProcess' ? els.get(t) : proc(t); }; // the process or sub-process n sits in (lanes are its pool's), or null at the top
    for (const n of nodes) {
      const t = n.type, k = t.slice(5), pr = n.props || {};
      if (t === 'bpmn.Task') {
        const tt = pr.taskType ?? 'none', ok = typeof tt === 'string' && Object.hasOwn(BX_TASK_OUT, tt); // own keys only: "constructor" is no task type
        if (!ok) say(n.id, `props.taskType ${bxTxt(tt)}`);
        els.set(n, mk(ok ? BX_TASK_OUT[tt] : 'bpmn:Task', n, { name: bxText(n.label) }));
      }
      else if (t === 'bpmn.DataObject') els.set(n, mk('bpmn:DataObjectReference', n, { name: bxText(n.label) }));
      else if (t === 'bpmn.TextAnnotation') els.set(n, mk('bpmn:TextAnnotation', n, { text: bxText(n.label) }));
      else if (t === 'bpmn.Group') {
        const el = mk('bpmn:Group', n), value = M('bpmn:CategoryValue', { id: free(`${el.id}-value`), value: bxText(n.label) });
        roots.push(M('bpmn:Category', { id: free(`${el.id}-category`), categoryValue: [value] })); el.categoryValueRef = value; els.set(n, el);
      } else if (BX_SAME.has(k)) {
        const el = mk(`bpmn:${k}`, n, { name: bxText(n.label), ...(k === 'SubProcess' ? { flowElements: [], artifacts: [] } : {}) });
        if (k in BX_DEFS) {
          const def = pr.definition ?? 'none';
          if (!BX_DEFS[k].includes(def)) say(n.id, `the definition ${bxTxt(def)}, which a ${k} may not take`);
          else if (def !== 'none') el.eventDefinitions = [M(BX_DEF_OUT[def], {})];
          if (k === 'BoundaryEvent' && pr.cancelActivity === false) el.cancelActivity = false;
        }
        if (k === 'CallActivity' && bxStr(pr.calledElement)) el.calledElement = pr.calledElement;
        if (k === 'CallActivity' && bxOdd(pr.calledElement)) say(n.id, 'props.calledElement, which is not text');
        if (k === 'DataStoreReference' && bxOdd(pr.dataStoreRef)) say(n.id, 'props.dataStoreRef, which is not text');
        if (k === 'DataStoreReference' && bxStr(pr.dataStoreRef)) {
          if (!stores.has(pr.dataStoreRef)) { stores.set(pr.dataStoreRef, M('bpmn:DataStore', { id: free(`${el.id}-store`), name: pr.dataStoreRef })); roots.push(stores.get(pr.dataStoreRef)); }
          el.dataStoreRef = stores.get(pr.dataStoreRef);
        }
        els.set(n, el);
      } else say(n.id, `${t}, outside the subset`);
    }
    for (const [m] of members) els.set(m, mk('bpmn:Lane', m, { name: bxText(m.label), flowNodeRef: [] }));
    const el = id => els.get(byId.get(id) || (laneOf.get(id) || [])[0]);
    const ring = new Set(), badLane = new Set(), cycleLane = new Set(), laneColor = new Map(); // lanes whose parents lead round to them, or are no lane of their pool: written at the top of their pool
    for (const [m, p] of members) {
      if (m.parent != null && !(laneOf.has(m.parent) && laneOf.get(m.parent)[1] === p)) {
        badLane.add(m); ring.add(m);
        say(m.id, `parent ${bxTxt(m.parent)}, which is no lane of its pool (written at the top of its pool)`);
      }
    }
    for (const [start, p] of members) {
      if (badLane.has(start) || laneColor.has(start)) continue;
      const path = [];
      let cur = start;
      while (cur && !badLane.has(cur) && !laneColor.has(cur)) {
        laneColor.set(cur, 1);
        path.push(cur);
        if (cur.parent == null) { cur = null; break; }
        const nextLane = laneOf.get(cur.parent);
        if (!nextLane || nextLane[1] !== p) { cur = null; break; }
        cur = nextLane[0];
      }
      if (cur && laneColor.get(cur) === 1) for (let k = path.indexOf(cur); k < path.length; k++) { cycleLane.add(path[k]); ring.add(path[k]); }
      for (const l of path) laneColor.set(l, 2);
    }
    for (const [m] of members) if (cycleLane.has(m)) say(m.id, `parent ${bxTxt(m.parent)}, which leads round to this lane (written at the top of its pool)`);
    const upOf = m => (ring.has(m) ? null : m.parent);
    // place each node; a flow node in a lane is named by it and every lane around it
    for (const n of nodes) {
      const e = els.get(n); if (!e) continue;
      // a lone id, not a list, is no group (validate's group-ref says so): said, the model written all the same (audit 27)
      const refs = n.props && n.props.categoryValueRef;
      if (refs != null && !Array.isArray(refs) && bxProp(n.type, 'categoryValueRef')) say(n.id, 'props.categoryValueRef, which is not a list of group ids');
      const groups = bxProp(n.type, 'categoryValueRef') ? bxList(refs).map(g => el(g) && el(g).categoryValueRef).filter(Boolean) : [];
      if (groups.length && e.$descriptor.properties.some(p => p.name === 'categoryValueRef')) e.categoryValueRef = groups;
      else if (groups.length) e.$attrs['umlimator:groups'] = groups.map(g => g.id).join(' ');
      if (n.type === 'bpmn.Participant') {
        if (n.parent != null) say(n.id, `parent ${bxTxt(n.parent)}, which BPMN gives no Participant (written at the top level)`);
        collab.participants.push(e); const r = n.props && n.props.processRef; if ((r != null && r !== '') || bxList(n.members).length) proc(n); continue;
      }
      if (BX_LOOSE.has(n.type) && laneOf.has(n.parent)) say(n.id, `parent ${bxTxt(n.parent)}, a lane, which BPMN gives no ${n.type.slice(5)} (written in its pool)`);
      else if (n.parent != null && !subRing.has(n) && !laneOf.has(n.parent)) {
        const q = byId.get(n.parent), qe = q && els.get(q);
        if (!qe || (q.type !== 'bpmn.Participant' && q.type !== 'bpmn.SubProcess')) {
          say(n.id, qe ? `parent ${bxTxt(n.parent)}, a ${q.type.slice(5)}, which is no container (written outside it)`
            : `parent ${bxTxt(n.parent)}, which is no element written (written at the top of its process)`);
        }
      }
      const c = holder(n), art = n.type === 'bpmn.TextAnnotation' || n.type === 'bpmn.Group';
      if (art) (c || collab || proc(null)).artifacts.push(e);
      else {
        (c || proc(null)).flowElements.push(e);
        if (n.type === 'bpmn.DataObject') { e.dataObjectRef = M('bpmn:DataObject', { id: free(`${e.id}-object`) }); (c || proc(null)).flowElements.push(e.dataObjectRef); }
      }
      if (n.type === 'bpmn.BoundaryEvent') {
        const at = n.props && n.props.attachedTo, host = at != null ? byId.get(at) : null, target = host && els.get(host);
        if (target && BX_ACTIVITY.has(host.type)) e.attachedToRef = target;
        else say(n.id, at != null ? `props.attachedTo ${bxTxt(at)}, which is no activity written` : 'no props.attachedTo (a reader drops an unattached boundary event)');
      }
      if (!BX_LOOSE.has(n.type)) for (let l = laneOf.get(n.parent), k = 0; l && k <= members.length; l = laneOf.get(upOf(l[0])), k++) els.get(l[0]).flowNodeRef.push(e);
    }
    const poolMembers = new Map();
    for (const [m, p] of members) { let a = poolMembers.get(p); if (!a) poolMembers.set(p, a = []); a.push(m); }
    for (const p of pools) { // lane sets, nested by parent, in members order
      const ms = poolMembers.get(p); if (!ms) continue;
      const own = new Set(ms.map(m => m.id)), set = (ls, base) => (ls && ls.length ? M('bpmn:LaneSet', { id: free(`${base}-lanes`), lanes: ls.map(m => els.get(m)) }) : null);
      const tops = [], childLanes = new Map();
      for (const m of ms) { const u = upOf(m); if (!own.has(u)) tops.push(m); else { let a = childLanes.get(u); if (!a) childLanes.set(u, a = []); a.push(m); } }
      proc(p).laneSets = [set(tops, xid.get(p))];
      for (const m of ms) { const s = set(childLanes.get(m.id), xid.get(m)); if (s) els.get(m).childLaneSet = s; }
    }
    // lines: each where BPMN keeps it
    const lines = new Map();
    for (const e of edges) {
      const a = byId.get(e.from), b = byId.get(e.to), A = a && els.get(a), B = b && els.get(b), pr = e.props || {};
      if (!A || !B) { say(e.id, `${e.type} whose ${A ? 'target' : 'source'} is not written`); continue; }
      let x = null;
      if (e.type === 'bpmn.SequenceFlow') { x = mk('bpmn:SequenceFlow', e, { name: bxText(e.label), sourceRef: A, targetRef: B }); (holder(a) || proc(null)).flowElements.push(x); }
      else if (e.type === 'bpmn.MessageFlow') {
        if (!collab) { say(e.id, 'a message flow in a model with no participant'); continue; }
        collab.messageFlows.push(x = mk('bpmn:MessageFlow', e, { name: bxText(e.label), sourceRef: A, targetRef: B }));
      } else if (e.type === 'bpmn.Association') {
        const dir = pr.direction ?? 'none', okDir = typeof dir === 'string' && Object.hasOwn(BX_DIR_OUT, dir);
        if (!okDir) say(e.id, `props.direction ${bxTxt(dir)}`);
        x = mk('bpmn:Association', e, { sourceRef: A, targetRef: B, associationDirection: okDir ? BX_DIR_OUT[dir] : undefined });
        const at = [a, b].find(n => n.type === 'bpmn.TextAnnotation') || a;
        (holder(at) || collab || proc(null)).artifacts.push(x);
      } else if (e.type === 'bpmn.DataAssociation') {
        const data = n => n.type === 'bpmn.DataObject' || n.type === 'bpmn.DataStoreReference';
        const takes = (n, dir) => BX_ACTIVITY.has(n.type) || (dir === 'in' ? ['bpmn.EndEvent', 'bpmn.IntermediateThrowEvent'] : ['bpmn.StartEvent', 'bpmn.IntermediateCatchEvent', 'bpmn.BoundaryEvent']).includes(n.type);
        if (data(a) && takes(b, 'in')) {
          const target = BX_ACTIVITY.has(b.type) ? M('bpmn:Property', { id: free(`${xid.get(e)}-target`), name: '__targetRef_placeholder' }) : M('bpmn:DataInput', { id: free(`${xid.get(e)}-target`) });
          (BX_ACTIVITY.has(b.type) ? (B.properties ??= []) : (B.dataInputs ??= [])).push(target);
          (B.dataInputAssociations ??= []).push(x = mk('bpmn:DataInputAssociation', e, { sourceRef: [A], targetRef: target }));
        } else if (data(b) && takes(a, 'out')) (A.dataOutputAssociations ??= []).push(x = mk('bpmn:DataOutputAssociation', e, { targetRef: B }));
        else { say(e.id, 'a data association against BPMN\'s direction (data-ends)'); continue; }
      } else { say(e.id, `${e.type}, outside the subset`); continue; }
      if (e.label != null && (e.type === 'bpmn.Association' || e.type === 'bpmn.DataAssociation')) say(e.id, 'label, which BPMN gives no association');
      lines.set(e, x);
    }
    // a default flow: the gateway's or activity's `default`, the sequence flow written for its props.default; one that names
    // no sequence flow out of it written is said (validate()'s default-flow)
    const flowOf = new Map([...lines].map(([e, x]) => [e.id, [e, x]]));
    for (const n of nodes) { if (!bxProp(n.type, 'default') || !n.props || n.props.default == null) continue;
      const d = n.props.default, f = typeof d === 'string' ? flowOf.get(d) : null, A = els.get(n);
      if (A && f && f[0].type === 'bpmn.SequenceFlow' && f[0].from === n.id) A.default = f[1];
      else say(n.id, typeof d === 'string' ? `props.default ${d}, which is no sequence flow out of it` : 'props.default, which is not a sequence flow\'s id'); }
    // what a reader derives from the diagrams, against the model: a view's subject (a sub-process), its parent (the first
    // other view showing its subject), a sub-process's opensView (the first view with it as subject), a node in no view
    const sub = v => { const s = byId.get(v.subject); return s && s.type === 'bpmn.SubProcess' && els.get(s) ? s : null; };
    const opens = new Map(), showing = new Map(); // a sub-process -> the view it opens; a node -> the first two views showing it
    for (const v of views) {
      if (sub(v) && !opens.has(v.subject)) opens.set(v.subject, v.id);
      for (const id of bxList(v.nodeIds)) { const f = showing.get(id) || []; if (f.length < 2 && !f.includes(v)) showing.set(id, [...f, v]); }
    }
    for (const v of views) {
      if (v.subject != null && !sub(v)) say(v.id, `the view's subject ${bxTxt(v.subject)}, which is no sub-process written`);
      const w = sub(v) && (showing.get(v.subject) || []).find(x => x !== v), parent = w ? w.id : null;
      if ((v.parent ?? null) !== parent) say(v.id, `the view's parent ${v.parent == null ? null : bxTxt(v.parent)} (a reader takes ${parent == null ? null : bxTxt(parent)} from its subject)`);
      for (const id of bxList(v.nodeIds)) if (!els.get(byId.get(id))) say(v.id, `the view's node ${bxTxt(id)}, which is no element written`);
    }
    for (const n of nodes) {
      if ((n.opensView ?? null) !== (opens.get(n.id) ?? null)) say(n.id, `opensView ${n.opensView == null ? 'none' : bxTxt(n.opensView)} (a reader takes ${opens.get(n.id) == null ? null : bxTxt(opens.get(n.id))}, the first view with it as subject)`);
      if (els.get(n) && views.length && !showing.has(n.id)) say(n.id, `in no view (a reader puts it in the first, ${bxTxt(views[0].id)})`);
    }
    // diagram interchange: a diagram per view, viewId's from geo, the others on a plain grid
    const G = new Map(bxList(geo && geo.nodes).filter(g => g && typeof g === 'object').map(g => [g.id, g]));
    const GE = new Map(bxList(geo && geo.edges).filter(g => g && typeof g === 'object').map(g => [g.id, g]));
    const subChildren = new Map();
    for (const c of nodes) if (c.parent != null) {
      const p = byId.get(c.parent);
      if (p && p.type === 'bpmn.SubProcess') { let a = subChildren.get(c.parent); if (!a) subChildren.set(c.parent, a = []); a.push(c.id); }
    }
    const linesByFrom = new Map();
    if (views.length > 1) {
      let idx = 0;
      for (const [e, x] of lines) { let a = linesByFrom.get(e.from); if (!a) linesByFrom.set(e.from, a = []); a.push([e, x, idx++]); }
    }
    const diagrams = views.map(v => {
      for (const k of Object.keys(v)) if (!['id', 'diagram', 'title', 'parent', 'subject', 'nodeIds'].includes(k)) say(v.id, `the view's ${k}`);
      const box = new Map(), ids = new Set(bxList(v.nodeIds)), planeElement = [], mine = v.id === viewId;
      const shape = (x, more) => {
        const g = mine && G.get(x.id), [w, h] = BX_SIZE[x.type] || (bxEvent(x.type) ? [36, 36] : [100, 80]), k = box.size;
        const b = g ? { x: g.x, y: g.y, w: g.w, h: g.h } : { x: 40 + (k % 8) * 180, y: 40 + Math.floor(k / 8) * 140, w, h };
        box.set(x.id, b);
        planeElement.push(M('bpmndi:BPMNShape', { id: free(`${els.get(x).id}_di`), bpmnElement: els.get(x), ...more,
          bounds: M('dc:Bounds', { x: b.x, y: b.y, width: b.w, height: b.h }) }));
      };
      for (const id of bxList(v.nodeIds)) {
        const n = byId.get(id); if (!n || !els.get(n) || box.has(id)) continue;
        shape(n, n.type === 'bpmn.Participant' ? { isHorizontal: true } : n.type === 'bpmn.SubProcess' ? { isExpanded: (subChildren.get(id) || []).some(cid => ids.has(cid)) } : {});
        if (n.type === 'bpmn.Participant') for (const m of poolMembers.get(n) || []) shape(m, { isHorizontal: true });
      }
      let viewLines = lines;
      if (views.length > 1) {
        const hit = [];
        for (const [id] of box) for (const pair of linesByFrom.get(id) || []) if (box.has(pair[0].to)) hit.push(pair);
        hit.sort((a, b) => a[2] - b[2]);
        viewLines = hit;
      }
      const bxPts = pts => { if (!Array.isArray(pts) || pts.length <= 1) return false;
        for (let i = 0; i < pts.length; i++) { const p = pts[i]; if (!Array.isArray(p) || p.length < 2) return false; } return true; };
      for (const [e, x] of viewLines) {
        const a = box.get(e.from), b = box.get(e.to), g = mine && GE.get(e.id); if (!a || !b) continue;
        const pts = g && bxPts(g.pts) ? g.pts : [[a.x + a.w / 2, a.y + a.h / 2], [b.x + b.w / 2, b.y + b.h / 2]];
        planeElement.push(M('bpmndi:BPMNEdge', { id: free(`${x.id}_di`), bpmnElement: x, waypoint: pts.map(([px, py]) => M('dc:Point', { x: px, y: py })) }));
      }
      const subject = v.subject && byId.get(v.subject), d = M('bpmndi:BPMNDiagram', { id: xid.get(v), name: bxText(v.title) });
      setId(d, v);
      d.plane = M('bpmndi:BPMNPlane', { id: free(`${d.id}-plane`), bpmnElement: (subject && els.get(subject)) || collab || proc(null), planeElement });
      return d;
    });
    if (collab) roots.unshift(collab);
    // the model's title: a number or true written as its text, as a view's title is; any other value that is not text said (audit 45)
    const title = model && model.title, named = typeof title === 'number' || typeof title === 'boolean' ? String(title) : bxStr(title);
    if (bxOdd(title) && named == null) say('', 'the model title, which is not text');
    const defs = M('bpmn:Definitions', { id: free('definitions'), name: named, targetNamespace: BX_NS, exporter: 'umlimator', rootElements: roots, diagrams });
    defs.$attrs['xmlns:umlimator'] = BX_NS;
    // indented only when shallow: moddle indents each level, so a model nested thousands deep would be depth * depth long
    const level = new Map(); // an element -> how deep it sits, by its parents (sub-processes, lanes), each walked once
    let most = 0;
    for (const n of [...nodes, ...members.map(x => x[0])]) {
      const path = [], on = new Set();
      let x = n;
      for (; x && !level.has(x) && !on.has(x); x = byId.get(x.parent) || (laneOf.get(x.parent) || [])[0]) { path.push(x); on.add(x); }
      let d = level.get(x) || 0;
      while (path.length) level.set(path.pop(), ++d);
      most = Math.max(most, d);
    }
    // a character XML cannot hold: a space, said for each element whose own text or props hold one (one level: what is written)
    const bad = v => typeof v === 'string' && v.search(BX_BAD) >= 0, holds = x => { try { return !!x && typeof x === 'object' && Object.values(x).some(bad); } catch { return false; } };
    for (const x of [model, ...things]) if (holds(x) || (x && holds(x.props))) if (report.length < BX_MAX) report.push({ line: x === model ? '' : bxTxt(x.id), status: 'weakened', message: 'a character XML cannot hold: written as a space' }); else more++;
    // unindented when indented XML would be over the reader's limit; XML still over it cannot be read again, and says so
    // in the report, as the Mermaid writers do (audit 27)
    let xml = (await moddle.toXML(defs, { format: most <= BX_DEEP })).xml;
    if (xml.length > BX_LIMIT && most <= BX_DEEP) xml = (await moddle.toXML(defs, { format: false })).xml;
    if (xml.length > BX_LIMIT) report.push({ line: '', status: 'skipped', message: `the XML is ${xml.length} characters, over the reader's limit of ${BX_LIMIT}: a reader reads none of it` });
    return result(xml.replace(BX_BAD, ' '));
  } catch (e) {
    say('', `the model (${bxMsg(e)})`);
    return result('');
  }
}

export { readBpmnXml, writeBpmnXml };
