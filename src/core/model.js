import { diagramOf, kindWord, untypedKind, untypedLine, aWord } from './registry.js';
// an object that holds itself (a host's cycle, which copyOf() keeps) is written "[cycle]" where it comes back on its own path (audit 27:
// the sorted copy the replacer gives is new each time, so JSON.stringify's own check never fired and the stack overflowed)
// a BigInt marked, so jsonText() writes it bare (2n), not as the text "2n"; a text that starts as the mark does gets one more (audit 29).
// Always marked, so diff() never reads the text "2n" and the BigInt 2n as one value (audit 31: it compared unmarked); so is a number
// JSON writes as null (NaN, Infinity, -Infinity), which jsonText() writes bare and diff() tells from null (audit 31)
// A value nested deeper than JSON.stringify's stack takes (members thousands deep) is written by canonDeep, the same text (audit 35)
const canon = x => { try { return canonFast(x); } catch (e) { if (e instanceof RangeError) return canonDeep(x); throw e; } };
const canonFast = x => { const path = [], of = new WeakMap(); // path: the objects above the value written, as the model has them
  return JSON.stringify(x, function (k, v) { const h = of.get(this) || this, i = path.lastIndexOf(h); if (i < 0) path.push(h); else path.length = i + 1;
    if (typeof v === 'bigint') return '\u0000' + v + 'n'; if (typeof v === 'number' && !Number.isFinite(v)) return '\u0000' + v; if (typeof v === 'string' && v[0] === '\u0000') return '\u0000' + v;
    if (!v || typeof v !== 'object') return v; if (path.includes(v)) return '[cycle]'; // a BigInt, which JSON cannot write, as 10n (audit 28)
    if (Array.isArray(v) && tooBigList(v)) return '\u0000[array too large]';
    const y = Array.isArray(v) ? v : Object.fromEntries(Object.keys(v).sort().map(f => [f, v[f]])); of.set(y, v); return y; }); };
/* canon() with no recursion: JSON.stringify's own steps (a toJSON run with its key, then canon's replacer, then the value
   written; undefined, a function or a Symbol left out of an object and null in a list) on a stack of open objects and lists,
   each with its parts written so far. above: the objects open, as the model has them (canon's path) */
const canonDeep = x => {
  const above = new Set(), q = JSON.stringify;
  const one = (v, k) => { if (v !== null && (typeof v === 'object' || typeof v === 'bigint')) { const f = v.toJSON; if (typeof f === 'function') v = f.call(v, k); }
    if (typeof v === 'bigint') v = '\u0000' + v + 'n'; else if (typeof v === 'number' && !Number.isFinite(v)) v = '\u0000' + v; else if (typeof v === 'string' && v[0] === '\u0000') v = '\u0000' + v;
    else if (v && typeof v === 'object') { if (above.has(v)) v = '[cycle]';
      else { const list = Array.isArray(v);
        if (list && tooBigList(v)) v = '\u0000[array too large]';
        else { const y = list ? v : Object.fromEntries(Object.keys(v).sort().map(f => [f, v[f]])), keys = list ? null : Object.keys(y);
          return { v, list, y, keys, n: list ? y.length : keys.length, i: 0, parts: [], k }; } } }
    return v === null ? 'null' : v === true ? 'true' : v === false ? 'false' : typeof v === 'string' ? q(v) : typeof v === 'number' ? String(v) : undefined; };
  const put = (F, k, r) => { if (F.list) F.parts.push(r === undefined ? 'null' : r); else if (r !== undefined) F.parts.push(q(k) + ':' + r); };
  const top = one(x, ''); if (typeof top !== 'object') return top;
  const s = [top]; above.add(top.v);
  for (;;) { const F = s[s.length - 1];
    if (F.i < F.n) { const k = F.list ? String(F.i) : F.keys[F.i]; F.i++; const r = one(F.y[k], k);
      if (r !== null && typeof r === 'object') { s.push(r); above.add(r.v); } else put(F, k, r); continue; }
    s.pop(); above.delete(F.v); const t = F.list ? '[' + F.parts.join(',') + ']' : '{' + F.parts.join(',') + '}';
    if (!s.length) return t; put(s[s.length - 1], F.k, t); }
};
// any value as text, to show or tell two apart: JSON, else (a host's cycle or BigInt, which JSON.stringify throws on) as canon() writes it (audit 28),
// each text value canon() marked read back: a BigInt's mark bare (2n), a text that starts with NUL with the one NUL it has (audit 30: it kept
// the second). A key (a text followed by :) is never marked, so it is left as written. A number JSON writes as null (NaN, Infinity) is
// written bare too, as the host wrote it (audit 31: "time null is not a number"). A value that throws even so (a host's toJSON
// that throws, which JSON.stringify runs again) is "[unreadable]", never an error out of a message (audit 31). The replacer runs only
// when JSON wrote a null, so a whole model (render.js's same-model test) is written at JSON.stringify's own speed
const FINITE = (k, v) => { if (typeof v === 'number' && !Number.isFinite(v)) throw v; if (Array.isArray(v) && tooBigList(v)) throw v; return v; };
const jsonText = x => { try { if (Array.isArray(x) && tooBigList(x, false)) return '[unreadable]'; const s = JSON.stringify(x);
  if (s !== undefined && s.length > 131072 && hasBadList(x)) return '[unreadable]';
  return s === undefined || !s.includes('null') ? s : JSON.stringify(x, FINITE); } catch { try { let bad = false;
  const s = canon(x).replace(/"(?:[^"\\]|\\.)*"(:?)/g, (t, key) => { if (!key && t === '"\\u0000[array too large]"') { bad = true; return t; }
    return key || !t.startsWith('"\\u0000') ? t : /^"\\u0000(?:-?\d+n|NaN|-?Infinity)"$/.test(t) ? t.slice(7, -1) : '"' + t.slice(7); });
  return bad ? '[unreadable]' : s; } catch { return '[unreadable]'; } } };

/* ---------- the model's version and the typed core (schema version 2: docs/diagrams/model.md) ----------
   A model with no schemaVersion is version 1, a map, and reads as it always has. Version 2 adds typed elements: each in
   one envelope ({ id, type, label, parent, props, members }), with nodes, edges, members, fragments and a timing view's
   changes and constraints in one id space; a view with a `diagram` is a typed view. This release reads both, and
   refuses a newer version rather than draw it wrongly (risks.md F6). */
const SCHEMA_VERSION = 2;

/* What is wrong with a model's schemaVersion, or null: { level, message }. A whole number newer than 2 is an error: that
   model is drawn wrongly otherwise (F6). Any other value that is not 1 or 2 (0, 1.5, "2"), which a host may have set
   for its own reasons before version 2 existed, is a warning and the model reads as a map. None and null are fine. */
function versionProblem(model) {
  const v = model && typeof model === 'object' ? model.schemaVersion : undefined;
  if (v == null || v === 1 || v === SCHEMA_VERSION) return null;
  if (!Number.isInteger(v) || v < 1) return { level: 'warning', message: `schemaVersion ${jsonText(v)} is not a version (1 or 2): read as a map (1)` };
  return { level: 'error', message: `schemaVersion ${v} is newer than this release reads (${SCHEMA_VERSION}): upgrade umlimator to read it` };
}

/* migrate(model): the model at the version this release reads. Versions 1 and 2 are read as they are, so the model comes
   back unchanged: lines without an id keep their positional names ("a->b#0"), which stories, lenses and hosts hold
   (risks.md F9). A newer version throws. */
export function migrate(model) {
  const p = versionProblem(model);
  if (p && p.level === 'error') throw new Error(p.message);
  return model;
}

/* String() throws on an object whose own toString is no function, and {"toString": 1} is valid JSON (audit 19).
   unreadable(model): the paths of such objects, and the model without them (itself when it has none, else a copy).
   A map by id or name may have a key named toString: only what it holds is checked. So may a map one level further down,
   by name too: a stereotype's tagged values (tags.<stereotype>.<tag>) and a part's ports (present.<part>.ports.<port>)
   (audit 20). Any value may be read this way: a host's spans or traffic too. A walk with a list, no recursion.
   A list's entry left out moves the entries after it up one in the copy: back(path) names a path in the copy as the model
   has it (audit 22: a problem with the next entry was said one entry too early, on the left-out one, and dropped). */
const BY_ID = new Set(['layout', 'nodeOverrides', 'present', 'authors', 'icons', 'tags']);
const ID_MAP_ROLES = new Set(['present', 'ports', 'tags', 'tagmap', 'idmap']);
const HINT_KEYS = new Set(['id', 'name', 'author', 'icon', 'subject', 'from', 'to', 'parent', 'view', 'container', 'stereotype', 'lifeline', 'represents', 'opensView', 'refersTo', 'categoryValueRef', 'processRef', 'calledElement', 'dataStoreRef', 'attachedTo', 'label']);
const HINT_LISTS = new Set(['nodeIds', 'edges', 'stereotypes', 'stepIds', 'tour', 'browserOrder', 'intake', 'listed', 'covers', 'operands']);
const HINT_PROBES = ['nodes', 'edges', 'views', 'members', 'containers', 'fragments', 'lanes', 'timeline', 'changes', 'constraints', 'props', 'id', 'author', 'icon', 'subject', 'from', 'to', 'parent', 'nodeIds', 'stereotypes'];
// a value unreadable() leaves out: an object it cannot read the keys of, or a value that throws when read (a host's Proxy,
// a getter), stands in its copy as one more object whose toString is no function (audit 24); never in what copyOf() gives
// anyone else, where such a value is left out (audit 25: a shared frozen stand-in in apply()'s model took no set)
const GONE = Object.freeze({ toString: undefined });
/* a deep copy of a host's model: structuredClone, and when that throws (a function, a Symbol, a Proxy: audit 24) a copy
   walked by hand, cycles and gaps kept, with a list, no recursion. Each key is written as an own one (a key named __proto__
   stays a key, never the copy's prototype). An object that is no plain object or list (a Date, a Map, a Set) is
   structuredClone'd alone (audit 25: they came back as {}); when that throws too (a class's instance with a method, a Map
   holding a function) it is copied by hand all the same, a Map or Set entry by entry, anything else key by key into a plain
   object, as structuredClone copies a class's instance (audit 26: it was kept as it was, and apply() and layout() wrote into
   the host's model). Kept as they are: what is no object (a function, a Symbol), and an object whose contents cannot be
   read (a WeakMap, a WeakSet, a Promise). A value that cannot be read is left out, a list's entries after it moved up one;
   mark: what stands in its place instead (GONE, for unreadable() to find) */
const SEALED = [WeakMap, WeakSet, globalThis.WeakRef, Promise].filter(Boolean);
const CORE_PROTOS = new Set([Object.prototype, Array.prototype, Function.prototype, Date.prototype, Map.prototype, Set.prototype, RegExp.prototype, Error.prototype, WeakMap.prototype, WeakSet.prototype, Promise.prototype, globalThis.WeakRef && globalThis.WeakRef.prototype].filter(Boolean));
const IS_PROXY = (() => { try { const p = globalThis['process'], u = p && typeof p.getBuiltinModule === 'function' ? p.getBuiltinModule('node:util') : null; return u && u.types && typeof u.types.isProxy === 'function' ? u.types.isProxy : null; } catch { return null; } })();
const MAX_ARR = 1e6;
const INDEX = /^(?:0|[1-9]\d*)$/; // a list's entry, not a key a host put on the list (which is left out as an object's is)
const tooBigList = (x, proxy = !!(IS_PROXY && IS_PROXY(x)), keys = null, len = null) => {
  try {
    const n = len ?? x.length;
    if (!Number.isInteger(n) || n < 0 || n > MAX_ARR) return true;
    if (n <= 65536) return false;
    const ks = keys ?? Object.keys(x), minIdx = n - 65536;
    if (ks.length < minIdx) return true;
    if (!proxy && INDEX.test(ks[minIdx - 1]) && +ks[minIdx - 1] < n) return false;
    let idx = 0;
    for (let i = 0; i < ks.length; i++) { const k = ks[i]; if (INDEX.test(k) && +k < n) idx++; }
    return idx < minIdx;
  } catch { return true; }
};
function hasBadList(root) {
  const seen = new Set(), todo = [root];
  while (todo.length) {
    const o = todo.pop();
    if (!o || typeof o !== 'object' || seen.has(o)) continue;
    seen.add(o);
    if (ArrayBuffer.isView(o)) continue;
    try {
      if (Array.isArray(o)) {
        const n = o.length, proxy = !!(IS_PROXY && IS_PROXY(o));
        if (!Number.isInteger(n) || n < 0 || n > MAX_ARR) return true;
        const keys = Object.keys(o);
        if (tooBigList(o, proxy, keys, n)) return true;
        if ((proxy && (n > keys.length || (n > 0 && !keys.includes('0')))) || (!IS_PROXY && n <= 65536 && n > keys.length)) {
          const keySet = keys.length > 12 ? new Set(keys) : null;
          const hasKey = k => (keySet ? keySet.has(k) : keys.includes(k));
          for (let i = n - 1; i >= 0; i--) { if (hasKey(String(i))) continue; const v = o[i]; if (v && typeof v === 'object') todo.push(v); }
        }
        for (let i = keys.length - 1; i >= 0; i--) { const v = o[keys[i]]; if (v && typeof v === 'object') todo.push(v); }
      } else if (o instanceof Map) {
        for (const [k, v] of o) { if (k && typeof k === 'object') todo.push(k); if (v && typeof v === 'object') todo.push(v); }
      } else if (o instanceof Set) {
        for (const v of o) { if (v && typeof v === 'object') todo.push(v); }
      } else {
        const keys = Object.keys(o), proxy = !!(IS_PROXY && IS_PROXY(o));
        for (let i = keys.length - 1; i >= 0; i--) { const v = o[keys[i]]; if (v && typeof v === 'object') todo.push(v); }
        if (proxy) {
          const probes = o === root ? CORE_ROOT_KEYS : CORE_ITEM_KEYS, ks = keys.length > 6 ? new Set(keys) : null;
          for (let i = 0; i < probes.length; i++) { const k = probes[i]; if (ks ? ks.has(k) : keys.includes(k)) continue;
            const v = o[k]; if (v && typeof v === 'object') todo.push(v); }
        }
        if (o instanceof Error && o.cause && typeof o.cause === 'object') todo.push(o.cause);
      }
    } catch { return true; }
  }
  return false;
}
const CORE_ROOT_KEYS = ['schemaVersion', 'nodes', 'edges', 'views', 'root', 'title', 'rules', 'lenses', 'stories', 'motion', 'meta', 'shapes', 'ext', 'authors', 'icons', 'caption', 'description', 'note', 'legend', 'sourcesBase'];
const CORE_ITEM_KEYS = ['id', 'type', 'label', 'parent', 'props', 'members', 'from', 'to', 'diagram', 'nodeIds', 'edges', 'nodes', 'fragments', 'containers', 'timeline', 'title', 'change', 'ext', 'opensView', 'subject', 'direction', 'kind', 'shape', 'owner', 'stereotypes', 'ends', 'attachedTo', 'reqId', 'text', 'guard', 'render', 'layout', 'nodeOverrides', 'present', 'lanes', 'intake', 'stepIds', 'tour', 'browserOrder', 'arrange', 'mainSteps', 'caption', 'legend', 'gap', 'rgap', 'node', 'notation', 'diffMarks', 'sublabel', 'sub', 'author', 'icon', 'badge', 'badges', 'emphasis', 'when', 'what', 'how', 'origin', 'note', 'notes', 'description', 'doc', 'body', 'source', 'verbs', 'w', 'h', 'view', 'opensCount', 'examples', 'thumb', 'full', 'avatar', 'src', 'logo', 'side', 'collapsed', 'valueType', 'tags', 'parameters', 'name', 'lifeline', 'at', 'style', 'edited', 'latency', 'cost', 'weight', 'step', 'flow', 'loop', 'part', 'sentAt', 'duration', 'replyTo', 'trigger', 'effect', 'extensionPoints', 'default', 'value', 'sort', 'covers', 'refersTo', 'operator', 'changes', 'constraints', 'operands', 'steps', 'chapters', 'highlight', 'select', 'camera', 'url', 'href', 'link', 'noCycles', 'marks', 'gone', 'listed', 'pointNames', 'reads', 'readsIn', 'implied', 'returnType', 'visibility', 'multiplicity', 'role', 'aggregation', 'navigable', 'isAbstract', 'isStatic', 'isDerived', 'represents', 'entry', 'exit', 'do', 'container', 'not', 'keepPairs', 'zone', 'zones', 'tone', 'audience', 'speed', 'color', 'pick', 'line',
  // the typed families' props a validator or describe() reads (audit 89 [11]: a stealth Proxy's were never probed)
  'technology', 'external', 'number', 'conveyed', 'itemFlow', 'dataType', 'primaryKey', 'foreignKey', 'references', 'nullable', 'unique', 'identifying', 'constraint', 'risk', 'verifyMethod', 'unit', 'quantityKind', 'isRequired', 'classifier', 'association', 'associationClass', 'condition', 'states', 'collaboration', 'documentation', 'categoryValueRef', 'definition', 'processRef', 'taskType', 'calledElement', 'cancelActivity', 'dataStoreRef', 'groupType', 'zoneType', 'receivedAt', 'forEach',
  // nested props/ext and item keys read by validators, describers, and readers (audit 90 [17, 18]; audit 92 [10])
  'item', 'mermaid', 'bpmn', 'classes', 'markdown', 'comment', 'docref', 'as', 'state', 'rows', 'ports', 'views', 'root', 'fromSide', 'toSide', 'card', 'x', 'y', 'zoom', 'ids', 'index', 'level', 'distance', 'drift', 'noSub', 'subAndChips', 'kindsFromLabels', 'repair', 'g', 'dark', 'skipped', 'timer', 'task', 'of', 'dir'];
const CORE_ROOT_SET = new Set(CORE_ROOT_KEYS);
const CORE_ITEM_SET = new Set(CORE_ITEM_KEYS);
function collectIdHints(root) {
  const out = new Set(['dir', 'root']), todo = [root], seen = new Set();
  while (todo.length) {
    const o = todo.pop();
    if (o === null || typeof o !== 'object' || seen.has(o)) continue;
    seen.add(o);
    if (Array.isArray(o)) {
      let len = 0, keys, proxy = false;
      try { len = o.length; proxy = !!(IS_PROXY && IS_PROXY(o)); if (!Number.isInteger(len) || len < 0 || len > MAX_ARR) continue; keys = Object.keys(o); } catch { continue; }
      if (tooBigList(o, proxy, keys, len)) continue;
      if (proxy || (!IS_PROXY && len <= 65536 && len > keys.length)) {
        const lim = proxy ? len : Math.min(len, 65536);
        for (let i = 0; i < lim; i++) {
          let v; try { v = o[i]; } catch { continue; }
          if (v !== null && typeof v === 'object') todo.push(v);
        }
      } else {
        for (const k of keys) {
          let v; try { v = o[k]; } catch { continue; }
          if (v !== null && typeof v === 'object') todo.push(v);
        }
      }
      continue;
    }
    let keys, proto, proxy = false;
    try { keys = Object.keys(o); proto = Object.getPrototypeOf(o); proxy = !!(IS_PROXY && IS_PROXY(o)); } catch { continue; }
    try { if (typeof o.from === 'string' && typeof o.to === 'string') out.add(`${o.from}->${o.to}`); } catch {}
    const probe = (k, v) => {
      if (typeof v === 'string' && v) {
        if (HINT_KEYS.has(k) && (k !== 'label' || v.length <= 200)) {
          out.add(v);
          if (k === 'icon' && !v.includes('/')) { out.add(`aws/${v}`); out.add(`gcp/${v}`); out.add(`azure/${v}`); }
        }
      } else if (Array.isArray(v)) {
        todo.push(v);
        if (HINT_LISTS.has(k)) {
          let len = 0, ks = null, vp = false;
          try { len = v.length; vp = !!(IS_PROXY && IS_PROXY(v)); if (!Number.isInteger(len) || len < 0 || len > MAX_ARR) return; ks = Object.keys(v); } catch { return; }
          if (tooBigList(v, vp, ks, len)) return;
          const useIdx = vp || (!IS_PROXY && len <= 65536 && len > ks.length);
          const n = useIdx ? (vp ? len : Math.min(len, 65536)) : ks.length;
          for (let i = 0; i < n; i++) {
            let item; try { item = v[useIdx ? i : ks[i]]; } catch { continue; }
            if (typeof item === 'string' && item) out.add(item);
            else if (item !== null && typeof item === 'object') todo.push(item);
          }
        }
      } else if (v !== null && typeof v === 'object') todo.push(v);
    };
    for (const k of keys) { let v; try { v = o[k]; } catch { continue; } probe(k, v); }
    if (!IS_PROXY || proxy || (proto !== null && !CORE_PROTOS.has(proto))) {
      const ks = keys.length > 6 ? new Set(keys) : null;
      for (const k of HINT_PROBES) {
        if (ks ? ks.has(k) : keys.includes(k)) continue;
        let v; try { v = o[k]; } catch { continue; }
        probe(k, v);
      }
    }
  }
  return [...out];
}
const ownKey = (o, k, value) => Object.defineProperty(o, k, { value, writable: true, enumerable: true, configurable: true });
function copyOf(model, mark) {
  if (!hasBadList(model)) try { const c = structuredClone(model); if (!hasBadList(c)) return c; } catch { /* not cloneable or has huge/sparse list: copied by hand below */ }
  const obj = x => x !== null && typeof x === 'object', made = new Map(), todo = [], NONE = mark || {};
  const realSealed = x => {
    for (const C of SEALED) {
      if (!(x instanceof C)) continue;
      try {
        if (C === WeakMap) WeakMap.prototype.has.call(x, SEALED);
        else if (C === WeakSet) WeakSet.prototype.has.call(x, SEALED);
        else if (C === globalThis.WeakRef) WeakRef.prototype.deref.call(x);
        else Object.prototype.toString.call(x);
        return Object.getOwnPropertyNames(x).length === 0 && Object.getOwnPropertySymbols(x).length === 0 && CORE_PROTOS.has(Object.getPrototypeOf(x));
      } catch { return false; }
    }
    return false;
  };
  const take = x => { if (!obj(x)) return x; if (made.has(x)) return made.get(x); let keys, list, plain, n = 0, scan = false, proxy = false;
    try { list = Array.isArray(x);
      if (list) { n = x.length; proxy = !!(IS_PROXY && IS_PROXY(x)); if (!Number.isInteger(n) || n < 0 || n > MAX_ARR) { made.set(x, NONE); return NONE; } }
      const p = Object.getPrototypeOf(x); plain = p === null || (list ? Array.isArray(p) : Object.getPrototypeOf(p) === null);
      keys = Object.keys(x);
      if (list && tooBigList(x, proxy, keys, n)) { made.set(x, NONE); return NONE; }
      if (list && n > 0) {
        const namesLen = proxy ? keys.length + 1 : Object.getOwnPropertyNames(x).length;
        scan = proxy || namesLen > keys.length + 1 || (p !== null && !CORE_PROTOS.has(p)) || (!IS_PROXY && n <= 65536 && (n > keys.length || !keys.includes('0')));
      }
    } catch { made.set(x, NONE); return NONE; } // a list's prototype is a list: Array.prototype, in any realm
    if (!plain) { if (!hasBadList(x)) try { const y = structuredClone(x); if (!hasBadList(y)) { made.set(x, y); return y; } } catch { /* copied by hand below (audit 26) */ }
      if (realSealed(x)) { made.set(x, x); return x; } // a WeakMap's entries cannot be read: kept as it is
      let es = null; try { es = x instanceof Map ? [...x] : x instanceof Set ? [...x].map(v => [v, v]) : null; } catch { made.set(x, NONE); return NONE; }
      if (es) { const y = x instanceof Map ? new Map() : new Set(); made.set(x, y); todo.push([x, y, es, 'entries', -1]); return y; }
    } // anything else as a plain object or list is (structuredClone too makes a class's instance a plain object)
    const y = list ? new Array(n) : {}; made.set(x, y); todo.push([x, y, keys, list, scan ? n : -1]); return y; };
  const out = take(model);
  while (todo.length) { const [x, y, keys, list, sn] = todo.pop(); let off = 0;
    if (list === 'entries') { for (const [k, v] of keys) { const a = take(k), b = take(v); if (a === NONE || b === NONE) continue; if (y instanceof Map) y.set(a, b); else y.add(a); } continue; }
    if (sn >= 0) {
      for (let i = 0; i < sn; i++) {
        const k = String(i); let v, has = false;
        try { v = take(x[i]); } catch { v = NONE; }
        if (v === undefined) { try { has = k in x; } catch { v = NONE; } }
        if (v === undefined && !has) continue;
        if (v === NONE && !mark) { off++; continue; }
        ownKey(y, off ? String(i - off) : k, v);
      }
      for (const k of keys) {
        if (INDEX.test(k) && +k < sn) continue;
        let v; try { v = take(x[k]); } catch { v = NONE; }
        if (v === NONE && !mark) continue;
        ownKey(y, k, v);
      }
      if (off) y.length -= off;
      continue;
    }
    const len = list ? y.length : 0;
    for (const k of keys) { let v; try { v = take(x[k]); } catch { v = NONE; } const at = list && INDEX.test(k) && +k < len;
      if (v === NONE && !mark) { if (at) off++; continue; }
      ownKey(y, at && off ? String(+k - off) : k, v); }
    if (off) y.length -= off; }
  return out === NONE ? {} : out;
}
/* usedIds(model, into): every id the model holds, into a Set (a new one by default): each string under a key named id, in any
   object or list, at any depth, as JSON.stringify's replacer read them before (a new element's id is the first one free). A walk
   with a list and a seen set, no recursion, so a host's cycle or a BigInt, which JSON.stringify throws on, is read too (audit 28);
   a value that throws when read (a getter, a Proxy) holds no id. */
function usedIds(model, into = new Set()) {
  const todo = [model], seen = new Set();
  while (todo.length) { const o = todo.pop(); if (o === null || typeof o !== 'object' || seen.has(o)) continue; seen.add(o);
    let keys; try { if (Array.isArray(o) && tooBigList(o)) continue; keys = Object.keys(o); } catch { continue; }
    for (const k of keys) { let v; try { v = o[k]; } catch { continue; }
      if (k === 'id' && typeof v === 'string') into.add(v); else if (v !== null && typeof v === 'object') todo.push(v); } }
  return into;
}
// a value no text is read from though it has a toString: a Symbol (String() writes one, a template or + throws), an object whose
// toString or toPrimitive throws, and one whose toJSON throws (JSON.stringify runs it: jsonText(), diff()'s canon). Each is left
// out as unreadable() leaves out a toString that is no function (audit 31: validate(), describe(), diff() and the Mermaid writers
// threw). Only a host's own conversion is run: Object's and Array's toString (which reads the entries, each checked) and Date's
// toJSON are not
const STOCK = new Set([Array.prototype.toString, Date.prototype.toJSON, Object.prototype.valueOf]);
const noTextIn = x => { if (typeof x === 'symbol') return true; if (x === null || typeof x !== 'object') return false;
  try { const t = x.toString, p = x[Symbol.toPrimitive], j = x.toJSON, v = x.valueOf;
    void x[Symbol.toStringTag];
    if (typeof j === 'function' && !STOCK.has(j)) j.call(x, '');
    const customStr = typeof t === 'function' && (!STOCK.has(t) || (t === Array.prototype.toString && x.join !== Array.prototype.join));
    const skipBig = Array.isArray(x) && (typeof p === 'function' || customStr || (typeof v === 'function' && !STOCK.has(v))) && tooBigList(x);
    if (!skipBig) {
      if (typeof p === 'function' || customStr) String(x); // no function: the copy is a plain object (bare)
      // + and == read a value by its valueOf first (the default hint), String() by its toString: a host's own valueOf that
      // throws, its toString fine, threw out of the class writer's parameters and validate()'s parent (audit 32)
      if (typeof p === 'function' || (typeof v === 'function' && !STOCK.has(v)) || customStr) void ('' + x);
    }
    return false; } catch { return true; } };
function unreadable(model) {
  const bad = x => { try { return x !== null && typeof x === 'object' && Object.hasOwn(x, 'toString') && typeof x.toString !== 'function'; } catch { return true; } };
  // role: what the object walked is. 'tags' (its values are maps by tag name), 'present' (by element id), 'part' (one
  // element's entry in present, whose ports is a map by port id)
  const cut = new Map(); // a list's path -> the indices left out of it, as the model has them, rising
  // an object whose keys or values cannot be read (a host's Proxy, a getter that throws) is left out as one with a toString
  // that is no function is, in a map by id too (audit 24)
  const thrown = new Set(), mute = new Set(); // paths of values that threw when read; of values no text is read from (noTextIn)
  // an object String() finds no toString in (one with no prototype: a host's table by name, a parsed query string) is read, not left
  // out: the copy is a plain object, whose toString is Object's (audit 30: validate() and the ER, requirement and state writers threw)
  let bare = false, needCopy = false, hintIds = null; const noText = o => { try { return typeof o.toString !== 'function' && typeof o[Symbol.toPrimitive] !== 'function'; } catch { return false; } };
  const walk = (root, fix) => { const at = [], todo = [[root, '', null]], seen = new Set();
    const nextRole = (list, role, k) => (list ? null
      : role === 'present' ? 'part'
      : role === 'part' && k === 'ports' ? 'ports'
      : role === 'tags' ? 'tagmap'
      : role === 'diffMarks' && k === 'marks' ? 'idmap'
      : role ? null
      : k === 'tags' || k === 'present' || k === 'diffMarks' ? k
      : BY_ID.has(k) ? 'idmap' : null);
    while (todo.length) { const [o, p, role] = todo.pop(); if (seen.has(o)) continue; seen.add(o); if (!fix && !bare && noText(o)) bare = true;
      // keys that cannot be read: said at the object's own path (the copy holds it as one more left-out value: copyOf)
      let list, keys, names, proto, len = 0, isProxy = false;
      try { list = Array.isArray(o);
        if (!fix) { isProxy = !!(IS_PROXY && IS_PROXY(o));
          if (list) { len = o.length; void o[Symbol.iterator]; if (!Number.isInteger(len) || len < 0 || len > MAX_ARR) { at.push(p); thrown.add(p); continue; } } }
        keys = Object.keys(o);
        if (!fix) { if (list && tooBigList(o, isProxy, keys, len)) { at.push(p); thrown.add(p); continue; }
          names = Object.getOwnPropertyNames(o); proto = Object.getPrototypeOf(o); }
      } catch { at.push(p); if (!fix) thrown.add(p); continue; }
      const rootBad = !fix && p === '' && noTextIn(o);
      if (rootBad) { at.push(p); mute.add(p); }
      const drop = []; // a list's left-out indices, falling: the list is rebuilt once after its keys (a splice each was quadratic, audit cf1)
      for (let i = keys.length - 1; i >= 0; i--) { const k = keys[i], q = list ? `${p}[${k}]` : p ? `${p}.${k}` : k; let x, gone = false;
        try { x = o[k]; } catch { gone = true; }
        const map = !list && (BY_ID.has(k) || role === 'tags' || (role === 'part' && k === 'ports') || (role === 'diffMarks' && k === 'marks'));
        // in the copy, what the model's walk found (a class's instance whose toString throws is a plain object there)
        const odd = fix ? mute.has(q) : !gone && x !== GONE && (typeof x === 'symbol' || !map && !bad(x) && noTextIn(x));
        if (gone || x === GONE || bad(x) && !map || odd) { at.push(q); if (gone && !fix) thrown.add(q); if (odd && !fix) mute.add(q); if (fix && list && INDEX.test(k) && +k < o.length) drop.push(+k); else if (fix) delete o[k]; }
        else if (x !== null && typeof x === 'object') todo.push([x, q, nextRole(list, role, k)]); }
      if (!fix) {
        const keySet = keys.length > 12 ? new Set(keys) : null;
        const hasKey = k => (keySet ? keySet.has(k) : keys.includes(k));
        let checked = null;
        const probeVal = (k, v, q) => {
          if (v == null || (typeof v !== 'object' && typeof v !== 'symbol') || CORE_PROTOS.has(v)) return;
          const map = !list && (BY_ID.has(k) || role === 'tags' || (role === 'part' && k === 'ports') || (role === 'diffMarks' && k === 'marks'));
          const odd = v !== GONE && (typeof v === 'symbol' || !map && !bad(v) && noTextIn(v));
          if (v === GONE || (bad(v) && !map) || odd) { at.push(q); if (odd) mute.add(q); }
          else if (v !== null && typeof v === 'object' && !seen.has(v)) todo.push([v, q, nextRole(list, role, k)]);
        };
        if (names.length > keys.length + (list ? 1 : 0)) {
          for (const k of names) {
            if ((list && k === 'length') || hasKey(k)) continue;
            const q = list ? `${p}[${k}]` : p ? `${p}.${k}` : k;
            let d; try { d = Object.getOwnPropertyDescriptor(o, k); } catch { at.push(q); thrown.add(q); continue; }
            if (d && typeof d.get === 'function') {
              let v; try { v = o[k]; } catch { at.push(q); thrown.add(q); continue; }
              probeVal(k, v, q);
            } else if (d && 'value' in d) {
              probeVal(k, d.value, q);
            }
          }
        }
        if (proto !== null && !CORE_PROTOS.has(proto)) {
          const seenP = new Set(); checked = new Set(names);
          for (let cur = proto; cur && !CORE_PROTOS.has(cur) && !seenP.has(cur);) {
            seenP.add(cur);
            let pnames, psyms;
            try { pnames = Object.getOwnPropertyNames(cur); psyms = Object.getOwnPropertySymbols(cur); } catch { at.push(p); thrown.add(p); break; }
            for (const k of pnames) {
              if (k === 'constructor' || checked.has(k)) continue;
              checked.add(k);
              const q = list ? `${p}[${k}]` : p ? `${p}.${k}` : k;
              let d; try { d = Object.getOwnPropertyDescriptor(cur, k); } catch { at.push(q); thrown.add(q); continue; }
              if (d && typeof d.get === 'function') {
                let v; try { v = o[k]; } catch { at.push(q); thrown.add(q); continue; }
                probeVal(k, v, q);
              } else if (d && 'value' in d) {
                probeVal(k, d.value, q);
              }
            }
            for (const s of psyms) {
              if (s === Symbol.toStringTag || s === Symbol.toPrimitive) continue;
              let d; try { d = Object.getOwnPropertyDescriptor(cur, s); } catch { at.push(p); thrown.add(p); continue; }
              if (d && typeof d.get === 'function') { try { void o[s]; } catch { at.push(p); thrown.add(p); } }
            }
            try { cur = Object.getPrototypeOf(cur); } catch { at.push(p); thrown.add(p); break; }
          }
        }
        if (!list && !(p === '' && rootBad) && (!IS_PROXY || isProxy || (proto !== null && !CORE_PROTOS.has(proto)))) {
          const probes = p === '' ? CORE_ROOT_KEYS : CORE_ITEM_KEYS;
          const nameSet = names.length > 6 ? new Set(names) : null;
          for (let i = 0; i < probes.length; i++) {
            const k = probes[i];
            if ((nameSet ? nameSet.has(k) : names.includes(k)) || (checked && checked.has(k))) continue;
            let v; try { v = o[k]; } catch { const q = p ? `${p}.${k}` : k; at.push(q); thrown.add(q); continue; }
            if (v !== null && v !== undefined && (typeof v === 'object' || typeof v === 'symbol')) {
              probeVal(k, v, p ? `${p}.${k}` : k);
            }
          }
          if (role && ID_MAP_ROLES.has(role)) {
            if (isProxy) needCopy = true;
            const probesSet = p === '' ? CORE_ROOT_SET : CORE_ITEM_SET;
            const hints = hintIds || (hintIds = collectIdHints(model));
            for (let i = 0; i < hints.length; i++) {
              const k = hints[i];
              if (probesSet.has(k) || (nameSet ? nameSet.has(k) : names.includes(k)) || (checked && checked.has(k))) continue;
              const q = p ? `${p}.${k}` : k;
              let d; try { d = Object.getOwnPropertyDescriptor(o, k); } catch { at.push(q); thrown.add(q); continue; }
              if (!isProxy && !IS_PROXY && k in Object.prototype && !d) continue;
              let v; try { v = o[k]; } catch { at.push(q); thrown.add(q); continue; }
              if (k === '__proto__' && v === Object.prototype) continue;
              if (typeof v === 'function' && k in Object.prototype && v === Object.prototype[k]) continue;
              if (v !== undefined) needCopy = true;
              probeVal(k, v, q);
            }
          }
        }
        if (list && len > 0 && (isProxy || (!IS_PROXY && (len > keys.length || !hasKey('0'))))) {
          const lim = isProxy ? len : Math.min(len, 65536);
          for (let i = 0; i < lim; i++) {
            const k = String(i);
            if (hasKey(k)) continue;
            const q = `${p}[${k}]`;
            let v; try { v = o[i]; } catch { at.push(q); thrown.add(q); continue; }
            if (v !== undefined) needCopy = true;
            else { try { if (k in o) needCopy = true; } catch { at.push(q); thrown.add(q); continue; } }
            probeVal(k, v, q);
          }
        }
      }
      if (drop.length) { drop.reverse(); let d = 0; const oldLen = o.length; // a hole stays a hole, as splice kept it
        for (const k of keys) { if (!INDEX.test(k) || +k >= oldLen) continue; const r = +k;
          while (d < drop.length && drop[d] < r) d++;
          if (d < drop.length && drop[d] === r) { delete o[r]; d++; continue; }
          if (d) { o[r - d] = o[r]; delete o[r]; } }
        o.length = oldLen - drop.length; cut.set(p, drop); } }
    return at; };
  const same = path => path;
  if (!model || typeof model !== 'object') return { paths: [], model, back: same, thrown, mute };
  const paths = walk(model, false);
  if (!paths.length && !bare && !needCopy) return { paths, model, back: same, thrown, mute };
  const copy = copyOf(model, GONE); walk(copy, true);
  // each [n] in turn, under the path before it as the model has it: the n-th entry of that list the copy kept
  // left to right, the prefix as the model has it carried along: once each (back() of each prefix again was 2^depth, audit cf1)
  const back = path => { if (typeof path !== 'string' || !cut.size) return path; let out = '', last = 0;
    for (const m of path.matchAll(/\[(\d+)\]/g)) { out += path.slice(last, m.index); last = m.index + m[0].length; const gone = cut.get(out);
      let j = +m[1]; if (gone) for (const g of gone) if (g <= j) j++; else break; out += gone ? `[${j}]` : m[0]; }
    return out + path.slice(last); };
  return { paths: paths.sort(), model: copy, back, thrown, mute };
}
// a value as text, read as the model unreadable() gives back reads it: one it would leave out reads as no value
// ("undefined"), so a raw model names a line as the drawn page names it (audit 21); a Symbol, and a value whose own toString
// throws, too (audit 31)
const textOf = x => { try { if (typeof x === 'symbol') return 'undefined'; if (x === null || typeof x !== 'object') return String(x);
  if (Object.hasOwn(x, 'toString') && typeof x.toString !== 'function') return 'undefined';
  const r = unreadable(x); if (r.thrown.has('')) return 'undefined';
  if (r.mute.has('')) { try { if (typeof x.toString === 'function' || typeof x[Symbol.toPrimitive] === 'function') return 'undefined'; } catch { return 'undefined'; } }
  return String(r.model); } catch { return 'undefined'; } };
// a table by name a host hands in (drift's and sequenceFromTrace's match): each own key, any name toString too, to text or a
// number; any other value is no entry (audit 21)
const nameTable = x => { const t = new Map(); try { if (x && typeof x === 'object' && !Array.isArray(x)) for (const k of Object.keys(x)) { try { const v = x[k]; if (typeof v === 'string' || typeof v === 'number') t.set(k, String(v)); } catch {} } } catch {} return t; };

/* The typed core's structural problems, as validate() words them: { level, path, message }. Only for schema version 2;
   a version-1 model has nothing typed. Ids, references, ownership and typed views; what a type's own properties mean
   is the type's to check (a registered type, from 1.3). */
// a label that is neither text nor a number (a list, an object, true) is drawn and announced as String() writes it, "[object Object]":
// said by validate() for a card, a line, a member and every other element (audit 29). A number is drawn as written; null is no label
// what names an element: its label, else its id. A number is a label, 0 too (audit 30: `label || id` named a card labelled 0 by its id).
// Text of only spaces or line breaks shows nothing, so it names as "" does (audit 52: a lifeline labelled "   " was "Lifeline     : T")
const labelOr = (label, id) => label == null || (typeof label === 'string' && label.trim() === '') ? id : label;
// what every typed view calls an element, in its picture, accessible names, describe(), PDF, hints and messages: its label,
// else its id, so a label "" names it as no label does, as a map's card (audit 35: each type's own `label ?? id` kept "" blank)
const elName = x => String(labelOr(x.label, x.id));
// the one element a name resolves to among its namesakes: one diff() drew back removed makes no live name ambiguous (audit 53:
// a constraint block re-created under a new id lost its expression on the diff page), so the others first, else all of them
const oneNamed = c => { const live = c.filter(n => !isGone(n)), l = live.length ? live : c; return l.length === 1 ? l[0] : null; };
// what diff() drew back removed, the one test every count on the diff page reads (audit 56), so a name there counts as the
// model after's does: an element whose change is 'removed' in any letter case. goneIn, liveLine and liveOf (src/typed/draw.js)
// ask it of a picture's cards and lines
const isGone = x => x !== null && typeof x === 'object' && typeof x.change === 'string' && x.change.toLowerCase() === 'removed';
// key: the field read, a label by default; a view's title too (audit 31: a view's title, a box's label and a card's label in a
// view's nodeOverrides were drawn as "[object Object]" and said nowhere)
// as: what happens to its text, "drawn as" by default; a panel field the picture never draws says so (audit 44)
function labelProblem(x, at, key = 'label', as = 'drawn as') {
  const l = x && typeof x === 'object' ? x[key] : undefined; if (l == null || typeof l === 'string' || typeof l === 'number') return null;
  let shown; try { shown = Array.isArray(l) && tooBigList(l, false) ? Object.prototype.toString.call(l) : String(l); } catch { shown = ''; }
  return { level: 'warning', path: `${at}.${key}`, message: `${key} ${jsonText(l)} is not text: ${as} ${jsonText(shown)}` };
}
// the props a typed view draws as text (a requirement's text, a part's multiplicity, a task's documentation), each said as a
// label is when it is not text: a warning at its own path, never a silent "[object Object]" (audit 40)
function propTextProblems(x, at, keys) {
  const P = x && typeof x === 'object' && x.props && typeof x.props === 'object' && !Array.isArray(x.props) ? x.props : null;
  return P ? keys.flatMap(k => (Object.hasOwn(P, k) ? [labelProblem(P, `${at}.props`, k)] : []).filter(Boolean)) : [];
}
// A view's marked copy of a model line, with its id and its ends, is that line drawn back removed, as diff() writes it for a line
// taken out of a view, or with a card or a view (audit 53), or drawn added, for a line or a card put back into a view that lists
// its lines (audit 55): it names the model line, so it is no second element. lines: id -> line
const markedCopy = (lines, e) => { const l = e && typeof e === 'object' ? lines.get(e.id) : null;
  return !!l && typeof l === 'object' && l !== e && typeof e.change === 'string' && /^(removed|added)$/i.test(e.change) && l.from === e.from && l.to === e.to; };
function typedProblems(model) {
  const out = [], err = (path, message) => out.push({ level: 'error', path, message }), warn = (path, message) => out.push({ level: 'warning', path, message });
  const m = model && typeof model === 'object' ? model : {}, arr = x => (Array.isArray(x) ? x : []), isObj = x => x && typeof x === 'object';
  if (m.schemaVersion !== SCHEMA_VERSION) return out;
  const views = arr(m.views).filter(isObj), TYPE = /^[a-z0-9]+\.[A-Z][A-Za-z0-9]*$/;
  const where = new Map(), kindOf = new Map(), ownerOf = new Map(), parents = [], up = new Set(); // id -> its path, its kind, its owner; [element, path]; the elements whose members are being read
  // on a stack of its own, each member's subtree then its type, in the order a recursion took: members nested thousands
  // deep are read, never a stack overflow (audit 35)
  // a typed view's marked copy of a model line (markedCopy) and its members name the model line's: read, their ids not held
  // again (audit 54: a typed view whose edges list dropped a line had diff() models validate() said "used twice")
  const modelL = new Map(Array.from(arr(m.edges), e => [e && e.id, e]));
  const element = (x0, at0, kind0, owner0, copy0) => { const todo = [() => one(x0, at0, kind0, owner0, copy0)]; while (todo.length) todo.pop()();
  function one(x, at, kind, owner, copy) { // a node, typed edge, member, fragment or timeline item: one id space
    if (!isObj(x)) return err(at, 'an element is an object');
    if (typeof x.id !== 'string' || !x.id) return err(at + '.id', 'a typed element needs an id');
    if (x.id.includes('->')) err(at + '.id', `id "${x.id}" contains "->", which names lines by position`);
    if (!copy) { if (where.has(x.id)) err(at + '.id', `id "${x.id}" is used twice (also ${where.get(x.id)})`); else { where.set(x.id, at); kindOf.set(x.id, kind); } }
    if (owner != null) ownerOf.set(x.id, owner);
    if (kind !== 'node') { const l = labelProblem(x, at); if (l) out.push(l); } // a node's is validate()'s card check, in a map too
    // a stereotype entry that is not text, drawn «[object Object]» over its name in every view that keys it (audit 43)
    const st = isObj(x.props) ? x.props.stereotypes : null; if (Array.isArray(st)) st.forEach((s, k) => { const l = labelProblem({ [`stereotypes[${k}]`]: s }, `${at}.props`, `stereotypes[${k}]`); if (l) out.push(l); });
    if (x.parent != null) parents.push([x, at]);
    if (up.has(x)) return; up.add(x); // a host's member that holds its owner: said used twice, and not read again (audit 28)
    todo.push(() => up.delete(x)); const ms = arr(x.members);
    for (let j = ms.length - 1; j >= 0; j--) { if (!(j in ms)) continue; const y = ms[j]; todo.push(() => typeOf(y, `${at}.members[${j}]`, true, 'member'), () => one(y, `${at}.members[${j}]`, 'member', x.id, copy)); }
  } };
  /* what: 'node', 'line' or 'member'. The warning says what each view that lists the element does with it, as its type draws it
     (audit 30): a member of no kind is drawn in no view; a card or line a map lists is drawn plain; a typed view draws an
     element of no type (or "") as its type's untyped kind (registry.js untypedKind: "drawn as a task") and a line whose type
     has no notation as its untypedLine ("drawn as a data flow"), or not at all. A card's other type no view knows is named as
     written, which the warning does not guess at; nor does it for a card or line no view lists */
  const typedView = v => v.diagram != null && v.diagram !== 'map'; // a view with diagram 'map' is a map: the map's checks
  const VIEWS = arr(m.views).map((v, i) => [v, i]).filter(([v]) => isObj(v));
  const shows = (v, i, x, what, at) => { const own = /^views\[(\d+)\]/.exec(at); if (own) return +own[1] === i;
    if (what === 'node') return arr(v.nodeIds).includes(x.id);
    return Array.isArray(v.edges) ? v.edges.includes(x.id) : arr(v.nodeIds).includes(x.from) && arr(v.nodeIds).includes(x.to); };
  // at: the element's path. A typed view that lists no lines draws only its type's own kinds of line between its cards (each
  // type's writer: a use case view its associations, includes and the like), so a model line of no notation is not drawn there
  // (audit 31: it was said "drawn as a plain line"), unless its type draws every line (T.allLines: a block definition diagram)
  const drawnAs = (v, x, what, at) => { const T = typedView(v) ? diagramOf(v) : null, none = x.type == null || x.type === '', bare = !String(x.type ?? '').includes('.');
    if (!T) return `drawn as a plain ${what === 'line' ? 'line' : 'card'}`;
    if (what === 'line' && bare && !T.allLines && !Array.isArray(v.edges) && !/^views\[/.test(at)) return 'not drawn';
    if (what === 'line') { const w = bare ? untypedLine(T) : Array.isArray(T.drawsOnly) || T.untypedLine === null ? null : 'Line'; return w ? `drawn as ${w === 'Line' ? 'a plain line' : aWord(w.toLowerCase())}` : 'not drawn'; }
    if (!none) return null; const w = untypedKind(T); return w ? `drawn as ${aWord(w.toLowerCase())}` : 'not drawn'; };
  const typeOf = (x, at, needed, what = 'node') => { if (!isObj(x)) return;
    if (!(x.type == null ? needed : typeof x.type !== 'string' || !TYPE.test(x.type))) return;
    let said = what === 'member' ? 'not drawn' : null;
    if (!said) { const by = new Map(); let quiet = false;
      VIEWS.forEach(([v, i]) => { if (!shows(v, i, x, what, at)) return; const p = drawnAs(v, x, what, at); if (p) by.set(p, [...by.get(p) || [], v.id]); else quiet = true; });
      said = !by.size ? null // listed by no view, or by none that says how: drawn nowhere it can tell of
        : by.size === 1 && !quiet ? [...by.keys()][0] : [...by].map(([p, ids]) => `${p} in view ${ids.map(id => jsonText(id)).join(', ')}`).join('; '); }
    // no type at all is said so, not as the value undefined (audit 31: "type undefined is not ...")
    const eg = what === 'line' ? 'uml.Dependency' : what === 'member' ? 'uml.Property' : 'uml.Class';
    warn(at + '.type', `${x.type == null ? `has no <notation>.<Name> type (${eg})` : `type ${jsonText(x.type)} is not <notation>.<Name> (${eg})`}${said ? ': ' + said : ''}`); };
  const nodes = arr(m.nodes);
  nodes.forEach((n, i) => { element(n, `nodes[${i}]`, 'node'); typeOf(n, `nodes[${i}]`, false); });
  const typedEdge = e => isObj(e) && e.type != null;
  arr(m.edges).forEach((e, i) => { if (typedEdge(e)) { element(e, `edges[${i}]`, 'edge'); typeOf(e, `edges[${i}]`, true, 'line'); } });
  VIEWS.forEach(([v, i]) => { if (!typedView(v)) return;
    arr(v.nodes).forEach((n, j) => element(n, `views[${i}].nodes[${j}]`, 'node'));
    arr(v.edges).forEach((e, j) => { if (isObj(e)) { element(e, `views[${i}].edges[${j}]`, 'edge', undefined, markedCopy(modelL, e)); typeOf(e, `views[${i}].edges[${j}]`, true, 'line'); } });
    arr(v.fragments).forEach((f, j) => element(f, `views[${i}].fragments[${j}]`, 'fragment'));
    ['changes', 'constraints'].forEach(k => arr((v.timeline || {})[k]).forEach((c, j) => element(c, `views[${i}].timeline.${k}[${j}]`, 'time'))); });
  const has = id => where.has(id), name = id => jsonText(id); // a host's BigInt written 3n, never thrown on (audit 32)
  const boxes = new Set(views.flatMap(v => arr(v.containers).map(c => isObj(c) && c.id)));
  // ownership: a parent is a node, a member or a fragment, and nothing ends up inside itself, counting a member as
  // inside its owner (M7). Any element may have one: a node, a member, a message (its operand), a fragment
  const homeOf = p => { const r = /^views\[(\d+)\]\./.exec(p); return r ? +r[1] : null; }, heldIn = p => { const r = /^views\[(\d+)\]\.nodes\[/.exec(String(p)); return r ? +r[1] : null; };
  const parentOf = new Map(ownerOf), written = new Set(); // written: elements whose parent is in the model, where a cycle is said
  parents.forEach(([x, at]) => { const k = kindOf.get(x.parent);
    if (!['node', 'member', 'fragment'].includes(k)) err(at + '.parent', `parent ${name(x.parent)} is not ${k ? 'an owner: it is ' + (k === 'edge' ? 'an edge' : 'a timing item') : 'an element'}`);
    else { if (where.get(x.id) === at) { parentOf.set(x.id, x.parent); written.add(x.id); }
      // a parent one view alone holds (its own node, a member of one) is no owner in the other views: a model element, or
      // another view's own one, under it is drawn with no owner there and lifted out when it goes (registry.js ownGuard, audit 24)
      const h = heldIn(where.get(x.parent)); if (h != null && h !== homeOf(at)) warn(at + '.parent', `parent ${name(x.parent)} lives in view ${name(m.views[h].id)} only: ${homeOf(at) == null ? 'an element of the model' : 'an element of another view'} cannot go under it`); } });
  const walked = new Map(), loop = new Set(); // linear: a walk stops where one went before, a cycle if this one
  for (const id of written) { let p = id;
    for (; p != null && !walked.has(p); p = parentOf.get(p)) walked.set(p, id);
    if (walked.get(p) === id) for (; !loop.has(p); p = parentOf.get(p)) loop.add(p); }
  for (const id of written) if (loop.has(id)) err(where.get(id) + '.parent', `"${id}" ends up inside itself`);
  // a typed edge's ends: a node, a member or a box; a part named on an end is an element
  const ends = (e, at, viewBoxes) => {
    ['from', 'to'].forEach(k => { if (!has(e[k]) && !viewBoxes.has(e[k])) err(`${at}.${k}`, `${name(e[k])} is not an element or a box`);
      const part = (((e.props || {}).ends || {})[k] || {}).part; if (part != null && !has(part)) err(`${at}.props.ends.${k}.part`, `part ${name(part)} is not an element`); });
  };
  arr(m.edges).forEach((e, i) => { if (typedEdge(e)) ends(e, `edges[${i}]`, boxes); });
  const nodeIds = new Set(nodes.filter(isObj).map(n => n.id)), modelEdge = new Map();
  arr(m.edges).forEach(e => { if (typedEdge(e) && typeof e.id === 'string' && !modelEdge.has(e.id)) modelEdge.set(e.id, e); });
  // a line's kind in words: 'uml.Dependency' "dependency", 'sysml.DeriveReqt' "derive reqt"
  const lineWord = t => (String(t).includes('.') ? kindWord(t).toLowerCase() : String(t)); // of no notation: as written (audit 30)
  VIEWS.forEach(([v, i]) => { if (!typedView(v)) return; const at = `views[${i}]`;
    if (typeof v.diagram !== 'string' || !/^[a-z0-9]+(\.[a-z0-9-]+)?$/.test(v.diagram)) warn(at + '.diagram', `diagram ${name(v.diagram)} is not <notation> or <notation>.<kind> (uml.class)`);
    // a type that draws every view one way (layout.direction: a sequence down, a timing diagram right) says a direction itself, in
    // its own words; the core's "drawn right" would be false for it (audit 52)
    const fixed = T0 => T0 && T0.layout && typeof T0.layout === 'object' && typeof T0.layout.direction === 'string';
    if (v.direction != null && !['right', 'down'].includes(v.direction) && !fixed(diagramOf(v))) warn(at + '.direction', `direction ${name(v.direction)} is not right or down: drawn right`);
    arr(v.nodeIds).forEach((id, j) => { if (!nodeIds.has(id) && !arr(v.nodes).some(n => isObj(n) && n.id === id)) err(`${at}.nodeIds[${j}]`, `${name(id)} is not a node`); });
    const mine = new Set(arr(v.containers).map(c => isObj(c) && c.id)), T = diagramOf(v); // an item (the type's items; else no ends) is no line
    const item = e => (T ? arr(T.items).includes(e.type) : e.from == null && e.to == null);
    arr(v.edges).forEach((e, j) => { if (typeof e === 'string') { if (kindOf.get(e) !== 'edge') err(`${at}.edges[${j}]`, `${name(e)} is not a typed edge`); } else if (isObj(e) && !item(e)) ends(e, `${at}.edges[${j}]`, mine); });
    // a type that draws only its own kinds of line (T.drawsOnly: a state machine, a mindmap, a cloud diagram) leaves any other
    // a view lists out of the picture: said, as the interaction overview says it (overview-kinds), never lost silently (audit 28)
    if (T && Array.isArray(T.drawsOnly)) arr(v.edges).forEach((e, j) => { const x = typeof e === 'string' ? modelEdge.get(e) : e;
      if (!isObj(x) || item(x) || T.drawsOnly.includes(x.type)) return; const what = String(T.title || T.name), a = /^[aeiou]/i.test(what) ? 'an' : 'a';
      out.push({ level: 'warning', path: `${at}.edges[${j}]`, ids: typeof x.id === 'string' ? [x.id] : [], message: x.type == null || x.type === ''
        ? `view ${name(v.id)} lists ${name(x.id)}, a line with no type, which ${a} ${what} does not draw: not drawn`
        : `view ${name(v.id)} lists ${lineWord(x.type)} ${name(x.id)}, a line ${a} ${what} does not draw: not drawn` }); });
    if (v.subject != null && !has(v.subject)) err(at + '.subject', `subject ${name(v.subject)} is not an element`);
    ['layout', 'present'].forEach(k => Object.keys(isObj(v[k]) ? v[k] : {}).forEach(id => { if (!has(id)) warn(`${at}.${k}.${id}`, `${name(id)} is not an element: ignored`); })); });
  return out;
}

// the names a Ref gives the lines with no id: "<from>-><to>#<n>", n counting every line with those ends in its list, as
// context.js edgeIds() does. namesOf(list): name -> line. lineNames(m): list -> its names, the list keyed -1 for the model's
// (drawn by a view with no edges list) and i for view i's own; listOf(m, i): the key of the list view i draws
const namesOf = l => { const out = new Map(), seen = {};
  (Array.isArray(l) ? l : []).forEach(e => { if (!e || typeof e !== 'object') return; const k = textOf(e.from) + '->' + textOf(e.to), n = seen[k] = (seen[k] ?? -1) + 1;
    if (e.id == null) out.set(`${k}#${n}`, e); }); return out; };
const listOf = (m, i) => (Array.isArray(m.views[i] && m.views[i].edges) ? i : -1);
const lineNames = m => { const out = new Map([[-1, namesOf(m && m.edges)]]);
  (Array.isArray(m && m.views) ? m.views : []).forEach((v, i) => { if (v && Array.isArray(v.edges)) out.set(i, namesOf(v.edges)); }); return out; };

export { canon, canonDeep, jsonText, labelOr, elName, oneNamed, isGone, labelProblem, markedCopy, propTextProblems, versionProblem, typedProblems, lineNames, namesOf, listOf, unreadable, copyOf, tooBigList, hasBadList, textOf, nameTable, usedIds };
