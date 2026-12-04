/* ---------- DBML: an adapter over @dbml/core's parsed Database (notes/milestone-2.md §8.4, M2.11; risks.md R1 to R3) ---
   It imports nothing: a host parses DBML with @dbml/core, which it installs (`Parser.parse(text, 'dbmlv2')`), and hands
   this the Database or what `database.export()` gives (plain JSON, which drops the project, its note and database type,
   diagram views and a table's `checks {}`). Tested against the export() of a Database parsed by @dbml/core 11.0.0
   (tests/import/dbml.json): the Database-only paths (the project, diagram views, a table's checks) have no captured fixture. Internal: the CLI (`umlimator.py import x.dbml`) runs it through Node; its helpers are its
   own (db...), since the readers share one scope in lib/umlimator-all.js.

   readDbml(database) -> { model, report }: a version-2 model with one `er` view of every table, in model.md row 20's
   vocabulary, and a report of what was not read as written, each item { line, status, message }, status `skipped` or
   `approximated` (R1). A parsed object keeps no line numbers, so `line` is the item's path in the Database
   (`schemas[0].tables[2].fields[1]`), as the CLI names a JSON source's items. Ids come from the source's names (R3): a
   table's name, a column `<table>.<column>`, a relationship `<from>-<to>`, each the next free of base, base-2, ...

   - a table is an `er.Entity`; every schema's tables are read, a table of a schema other than `public` under its own
     name, reported;
   - a field is an `er.Column`: `dataType` its type's name, `primaryKey` from `pk` or the table's `[pk]` index (a
     composite key), `unique`, and `nullable` when it is neither `not null` nor a key, as SQL has it; a partial's fields
     are the table's own (@dbml/core injects them), reported;
   - a ref is an `er.Relationship` from its `1` end (the referenced columns) to its `*` end (the referring ones), `1` to
     `0..*`. In a one-to-one (`-`, both ends `1`), `1` to `0..1`, the referring end is the second, as @dbml/core's SQL
     exporters read it: of a standalone ref (`Ref: a.id - b.a_id`, the DBML documentation's form) and of an inline one
     (`a_id int [ref: - a.id]`, which @dbml/core writes referenced end first). The referring columns take `foreignKey`
     and `references`, pair by pair; it is identifying when they lie in the child's key, and its parent end is `0..1` when one of them is nullable
     (an optional parent). A many-to-many (`<>`) is one relationship `0..*` to `0..*` with no foreign key, approximated
     (DBML builds a junction table for it);
   - enums, notes, the project's note and database type, table groups, other indexes, defaults, increments, checks, a
     ref's name, note and actions, colours, records, sticky notes and diagram views are reported, not read.

   Hostile input (§8, R2): at most DB_MAX tables, DB_MAX columns and DB_MAX refs are read, and DB_NAMES column names in
   ref ends and key indexes, the rest reported once each; the report lists DB_MAX items, then counts the rest in one; no
   nesting is followed (the walk is a fixed depth: schemas, tables, fields), so a deep object costs nothing; anything
   that is not an object, or a field of the wrong kind, is skipped and reported; names are looked up in Maps, so
   `__proto__` and `constructor` are ordinary names. It never throws. */
const DB_MAX = 10000; // tables, columns, refs and report items each (§8)
const DB_NAMES = 10 * DB_MAX; // column names in ref ends and [pk] indexes, all together
const DB_WORK = 500000; // total list entries walked across the Database (R2)
const DB_VIEW = 'schema'; // the view's id (views keep their own ids, model.md rule 5)
const DB_SCHEMA = 'public'; // @dbml/core's default schema
const dbObj = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const dbName = x => (typeof x === 'string' && x ? x : null);

// a character written as itself that XML 1.0 cannot hold (a C0 control but tab, line feed and carriage return, U+FFFE,
// U+FFFF, a lone surrogate): dbLegal(s, bad) gives s with each as U+FFFD, bad(what) told once, naming the first, when s held
// one, as the Mermaid readers' mermaidLegal (this file imports nothing, D8), a raw one would make the model's SVG and XML
// exports not well-formed (audit 48). Linear
const DB_RAW = /[\0-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]|\p{Cs}/u, DB_RAWS = /[\0-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]|\p{Cs}/gu;
function dbLegal(s, bad) {
  const m = DB_RAW.exec(s);
  if (!m) return s;
  bad?.(`the character U+${m[0].codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}, which SVG or XML cannot hold, is read as U+FFFD`);
  return s.replace(DB_RAWS, '\uFFFD');
}

function readDbml(database) {
  const report = [], nodes = [], edges = [], used = new Set(), next = new Map();
  let title = null, more = 0;
  const say = (line, status, message) => {
    if (report.length < DB_MAX) report.push({ line, status, message }); else more++;
  };
  const model = () => ({ schemaVersion: 2, ...(title ? { title } : {}), root: DB_VIEW, nodes, edges,
    views: [{ id: DB_VIEW, diagram: 'er', nodeIds: nodes.map(n => n.id) }] });
  const free = base => { // the first of base, base-2, ... not taken; an id never holds "->" (model.md rule 5)
    base = base.replace(/->+/g, '-');
    let k = next.get(base) || 1, id = k > 1 ? `${base}-${k}` : base;
    while (used.has(id)) id = `${base}-${++k}`;
    next.set(base, k); used.add(id);
    return id;
  };
  // a name or type as the model keeps it: a character XML cannot hold as U+FFFD, said (audit 48); the source's own text
  // stays the key refs and indexes look it up by
  const legal = (v, at) => v && dbLegal(v, message => say(at, 'approximated', message));
  const clean = s => (typeof s === 'string' ? dbLegal(s) : s);
  const named = () => { // columns after every table (names first, R3)
    for (const n of nodes) for (const c of n.members) if (!c.id) c.id = free(`${n.id}.${c.label}`);
  };
  try {
    if (!dbObj(database) || !Array.isArray(database.schemas)) {
      say('', 'skipped', 'not a parsed DBML Database (parse the text with @dbml/core first): nothing read');
      return { model: model(), report };
    }
    title = legal(dbName(database.name), 'name'); // a project's name: a Database has it, its export() does not
    // `schema.table` and an alias -> { node, cols: Map name -> column }
    const tables = new Map(), aliases = new Map(), refs = [], notNull = new Set();
    const count = { tables: 0, columns: 0, refs: 0, names: 0 };
    const full = (what, at) => {
      const n = count[what]++;
      if (n === DB_MAX) say(at, 'skipped', `over ${DB_MAX} ${what}: the rest are not read`);
      return n >= DB_MAX;
    };
    const names = (n, at) => { // n more column names in a ref or a key index: over DB_NAMES, it and the rest not read
      if (!Number.isInteger(n) || n < 0) { say(at, 'skipped', 'a column list with an invalid length: not read'); return true; }
      if (count.names + n <= DB_NAMES) { count.names += n; return false; }
      if (count.names <= DB_NAMES) {
        say(at, 'skipped', `over ${DB_NAMES} column names in refs and keys: the rest are not read`);
      }
      count.names = DB_NAMES + 1;
      return true;
    };
    let work = DB_WORK, spent = false;
    const over = at => { if (!spent) { spent = true; say(at, 'skipped', `over ${DB_WORK} list entries: the rest are not read`); } };
    const list = (v, at, fn) => {
      const n = v.length;
      if (!Number.isInteger(n) || n < 0) { say(at, 'skipped', 'a list with an invalid length: not read'); return; }
      for (let i = 0; i < n; i++) {
        if (work <= 0) { over(`${at}[${i}]`); return; }
        work--;
        if (!(i in v)) continue;
        fn(v[i], i);
      }
    };
    const extra = (x, at, what, keys) => {
      for (const [k, word] of keys) {
        const v = x[k];
        if (v == null || v === false || (Array.isArray(v) && !v.length)) continue;
        say(at, 'skipped', `${what}: ${word} not read`);
      }
    };
    extra(database, '', 'the database', [['notes', 'its sticky notes are'], ['records', 'its records are'],
      ['note', 'its note is'], ['databaseType', 'its database type is'], ['diagramViews', 'its diagram views are']]);
    list(database.schemas, 'schemas', (s, si) => {
      const sat = `schemas[${si}]`;
      if (!dbObj(s)) return say(sat, 'skipped', 'a schema that is not an object');
      const sname = dbName(s.name) || DB_SCHEMA, safeSname = clean(sname);
      for (const [k, word] of [['enums', 'enum'], ['tableGroups', 'table group']]) {
        if (s[k] == null) continue;
        if (!Array.isArray(s[k])) { say(`${sat}.${k}`, 'skipped', `${k} is not a list`); continue; }
        list(s[k], `${sat}.${k}`, (x, i) => {
          const ename = dbName(x && x.name);
          say(`${sat}.${k}[${i}]`, 'skipped', `${word} ${ename ? clean(ename) : '(unnamed)'}: not read`);
        });
      }
      if (Array.isArray(s.deps) && s.deps.length) {
        say(`${sat}.deps`, 'skipped', `schema ${safeSname}: its dependencies are not read`);
      }
      if (s.refs != null && !Array.isArray(s.refs)) say(`${sat}.refs`, 'skipped', 'refs is not a list');
      else if (s.refs != null) list(s.refs, `${sat}.refs`, (r, i) => refs.push([r, `${sat}.refs[${i}]`]));
      if (s.tables == null) return;
      if (!Array.isArray(s.tables)) return say(`${sat}.tables`, 'skipped', 'tables is not a list');
      list(s.tables, `${sat}.tables`, (t, ti) => {
        const at = `${sat}.tables[${ti}]`, name = dbObj(t) && dbName(t.name);
        if (!name) return say(at, 'skipped', 'a table with no name');
        if (full('tables', at)) return;
        const key = `${sname}.${name}`, safeName = clean(name), safeKey = `${safeSname}.${safeName}`;
        if (tables.has(key)) return say(at, 'skipped', `table ${safeKey} is named twice: the second is not read`);
        if (sname !== DB_SCHEMA) {
          say(at, 'approximated', `table ${safeKey}: its schema is not kept, so it is read as ${safeName}`);
        }
        extra(t, at, `table ${safeName}`,
          [['note', 'its note is'], ['headerColor', 'its header colour is'], ['checks', 'its checks are']]);
        if (Array.isArray(t.partials) && t.partials.length) {
          say(at, 'approximated', `table ${safeName}: its partials' fields are read as its own`);
        }
        const label = legal(name, at), node = { id: free(label), type: 'er.Entity', label, members: [] };
        const cols = new Map(), rec = { node, cols };
        tables.set(key, rec);
        if (dbName(t.alias) && !aliases.has(t.alias)) aliases.set(t.alias, rec);
        nodes.push(node);
        if (!Array.isArray(t.fields)) {
          if (t.fields != null) say(`${at}.fields`, 'skipped', `table ${safeName}: fields is not a list`);
        }
        else list(t.fields, `${at}.fields`, (f, fi) => {
          const fat = `${at}.fields[${fi}]`, fname = dbObj(f) && dbName(f.name);
          if (!fname) return say(fat, 'skipped', `table ${safeName}: a field with no name`);
          if (full('columns', fat)) return;
          const safeFname = clean(fname);
          if (cols.has(fname)) {
            return say(fat, 'skipped', `${safeName}.${safeFname} is named twice: the second is not read`);
          }
          const type = dbObj(f.type) ? legal(dbName(f.type.type_name), fat) : null, props = {};
          if (type) props.dataType = type;
          else say(fat, 'approximated', `${safeName}.${safeFname}: its type is not text, so it has none`);
          if (f.pk === true) props.primaryKey = true;
          if (f.unique === true) props.unique = true;
          extra(f, fat, `${safeName}.${safeFname}`, [['note', 'its note is'], ['dbdefault', 'its default is'],
            ['increment', 'its increment is'], ['checks', 'its checks are'], ['checkIds', 'its checks are']]);
          const col = { id: '', type: 'er.Column', label: legal(fname, fat), props }; // its id by named()
          if (f.not_null === true) notNull.add(col);
          cols.set(fname, col); node.members.push(col);
        });
        if (t.indexes != null && !Array.isArray(t.indexes)) {
          say(`${at}.indexes`, 'skipped', `table ${safeName}: indexes is not a list`);
        }
        else if (t.indexes != null) list(t.indexes, `${at}.indexes`, (x, xi) => { // a [pk] index is the table's key; any other index is not read
          const xat = `${at}.indexes[${xi}]`, pk = dbObj(x) && x.pk === true;
          const rawCols = pk && Array.isArray(x.columns) ? x.columns : null, colLen = rawCols ? rawCols.length : 0;
          const colsList = rawCols && !names(colLen, xat) ? rawCols : null;
          const picked = colsList && Array.from({ length: colLen }, (_, j) => {
            const c = j in colsList ? colsList[j] : undefined;
            return dbObj(c) && c.type === 'column' ? cols.get(c.value) : undefined;
          });
          if (!picked || !picked.length || picked.includes(undefined)) {
            const what = pk ? 'a primary key index not of its columns' : 'an index';
            return say(xat, 'skipped', `table ${safeName}: ${what} is not read`);
          }
          picked.forEach(c => { c.props.primaryKey = true; });
        });
        for (const c of cols.values()) if (!notNull.has(c) && !c.props.primaryKey) c.props.nullable = true;
      });
    });
    named();
    const end = e => { // a ref's end: { rec, cols, one, name } or null
      if (!dbObj(e) || !dbName(e.tableName) || !Array.isArray(e.fieldNames)) return null;
      const fn = e.fieldNames, flen = fn.length;
      if (!Number.isInteger(flen) || flen < 1 || flen > DB_NAMES) return null;
      if ((e.relation !== '1' && e.relation !== '*') || (e.schemaName != null && !dbName(e.schemaName))) return null;
      const rec = tables.get(`${dbName(e.schemaName) || DB_SCHEMA}.${e.tableName}`)
        || (e.schemaName == null ? aliases.get(e.tableName) : undefined);
      const fnames = Array.from({ length: flen }, (_, j) => (j in fn ? fn[j] : undefined));
      const cols = rec && fnames.map(n => rec.cols.get(n));
      if (!cols || cols.includes(undefined)) return null;
      return { rec, cols, one: e.relation === '1', name: clean(`${e.tableName}.(${fnames.join(', ')})`) };
    };
    const width = e => {
      if (!dbObj(e) || !Array.isArray(e.fieldNames)) return 0;
      const n = e.fieldNames.length;
      return Number.isInteger(n) && n >= 0 ? n : NaN;
    };
    for (const [r, at] of refs) {
      if (full('refs', at)) continue;
      const eps = dbObj(r) && Array.isArray(r.endpoints) && r.endpoints.length === 2 && 0 in r.endpoints && 1 in r.endpoints ? r.endpoints : null;
      if (eps && names(width(eps[0]) + width(eps[1]), at)) continue;
      const ends = eps ? [end(eps[0]), end(eps[1])] : [null];
      if (ends.includes(null)) {
        say(at, 'skipped', 'a ref whose ends are not two columns of tables read: not read');
        continue;
      }
      if (r.inactive === true) {
        say(at, 'skipped', `ref ${ends[0].name} - ${ends[1].name}: inactive, so not read`);
        continue;
      }
      // the `*` end refers; in a one-to-one the second, standalone or inline, as @dbml/core's own SQL exporters have it
      // (`Ref: a.id - b.a_id`: b.a_id refers, audit 59); a many-to-many is drawn from the end written first
      let [child, parent] = r.name === undefined || ends.every(e => e.one) ? [ends[1], ends[0]] : ends;
      if (child.one && !parent.one) [child, parent] = [parent, child];
      const what = `ref ${child.name} -> ${parent.name}`;
      extra(r, at, what, [['name', 'its name is'], ['note', 'its note is'], ['onDelete', 'its delete action is'],
        ['onUpdate', 'its update action is'], ['color', 'its colour is']]);
      if (!child.one && !parent.one) { // many-to-many: no column refers; drawn first end to second
        say(at, 'approximated', `${what}: a many-to-many is one relationship with no foreign key`);
        edges.push({ id: free(`${child.rec.node.id}-${parent.rec.node.id}`), type: 'er.Relationship',
          from: child.rec.node.id, to: parent.rec.node.id,
          props: { identifying: false, ends: { from: { multiplicity: '0..*' }, to: { multiplicity: '0..*' } } } });
        continue;
      }
      if (child.cols.length !== parent.cols.length) {
        say(at, 'skipped', `${what}: its two ends name different numbers of columns: not read`);
        continue;
      }
      child.cols.forEach((c, i) => {
        const to = parent.cols[i].id;
        if (c.props.references && c.props.references !== to) {
          return say(at, 'approximated', `${what}: ${c.label} refers to ${c.props.references} already, which it keeps`);
        }
        c.props.foreignKey = true; c.props.references = to;
      });
      const optional = child.cols.some(c => c.props.nullable);
      edges.push({ id: free(`${parent.rec.node.id}-${child.rec.node.id}`), type: 'er.Relationship',
        from: parent.rec.node.id, to: child.rec.node.id,
        props: { identifying: child.cols.every(c => c.props.primaryKey === true),
          ends: { from: { multiplicity: optional ? '0..1' : '1' },
            to: { multiplicity: parent.one && child.one ? '0..1' : '0..*' } } } });
    }
  } catch (e) { // a host's object whose getter throws: what was read is kept
    let why = 'an error';
    try { if (e && typeof e.message === 'string') why = clean(e.message); } catch { /* a getter that throws again */ }
    say('', 'skipped', `the Database could not be read to its end (${why}): the rest is not read`);
  }
  named();
  for (const n of nodes) if (!n.members.length) delete n.members;
  if (more) report.push({ line: '', status: 'skipped', message: `${more} more items like these: not listed` });
  return { model: model(), report };
}

export { readDbml };
