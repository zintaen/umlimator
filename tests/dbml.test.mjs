// The DBML adapter (notes/milestone-2.md §8.4, M2.11): a Database captured from a pinned @dbml/core reads into a model
// check.mjs passes, with the pinned report (risks.md R1); same Database, same ids (R3); it imports nothing and package.json
// names no @dbml/core (D8); §8's limits on a parsed object: counts, wrong kinds, prototype names, a deep or circular
// object, never thrown on, each hostile input read in under a second (R2).
// tests/import/dbml.json was captured from @dbml/core 11.0.0 in a scratch folder (npm install @dbml/core@11.0.0), its
// `dbml` text parsed by `Parser.parse(dbml, 'dbmlv2').export()`; renew it the same way when @dbml/core changes its model.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readDbml as read } from '../src/readers/dbml.js';
import { check } from '../docs/diagrams/examples/check.mjs';

const captured = JSON.parse(readFileSync(new URL('import/dbml.json', import.meta.url)));
const skip = (line, message) => ({ line, status: 'skipped', message }), approx = (line, message) => ({ line, status: 'approximated', message });
const rel = e => [e.id, e.from, e.to, e.props.identifying, e.props.ends.from.multiplicity, e.props.ends.to.multiplicity];

test('the captured Database reads into a model check.mjs passes, with the pinned report', () => {
  assert.equal(captured.core, '@dbml/core 11.0.0');
  const { model, report } = read(captured.database);
  assert.deepEqual(check(model, 'er'), []);
  assert.deepEqual(model.views, [{ id: 'schema', diagram: 'er', nodeIds: ['customer', 'order', 'order_line', 'book', 'author',
    'book_author', 'payment', 'shipment', 'tag', 'review', 'profile', 'stock'] }]);
  // each ref from its referenced end to its referring one; identifying when the foreign key is in the child's key; an
  // optional parent where the foreign key is nullable; one-to-one `0..1`; a many-to-many with no foreign key
  assert.deepEqual(model.edges.map(rel), [
    ['customer-customer', 'customer', 'customer', false, '0..1', '0..*'], // inline, through the alias C
    ['book-book_author', 'book', 'book_author', true, '1', '0..*'],
    ['author-book_author', 'author', 'book_author', true, '1', '0..*'],
    ['customer-profile', 'customer', 'profile', true, '1', '0..1'], // inline one-to-one: its referenced end first
    ['customer-order', 'customer', 'order', false, '1', '0..*'],
    ['order-order_line', 'order', 'order_line', true, '1', '0..*'],
    ['book-order_line', 'book', 'order_line', false, '1', '0..*'],
    ['order-payment', 'order', 'payment', false, '1', '0..1'],
    ['order_line-shipment', 'order_line', 'shipment', false, '0..1', '0..*'], // a composite foreign key, nullable
    ['book-tag', 'book', 'tag', false, '0..*', '0..*'],
    ['book-stock', 'book', 'stock', true, '1', '0..1'], // across schemas, its key a foreign key
    ['book-review', 'book', 'review', false, '1', '0..*']]); // `<`
  const col = id => model.nodes.flatMap(n => n.members || []).find(c => c.id === id);
  assert.deepEqual(col('order_line.order_id'), { id: 'order_line.order_id', type: 'er.Column', label: 'order_id', props: { dataType: 'bigint', primaryKey: true, foreignKey: true, references: 'order.id' } });
  assert.deepEqual(col('shipment.line_no').props, { dataType: 'integer', nullable: true, foreignKey: true, references: 'order_line.line_no' });
  assert.deepEqual(col('customer.email').props, { dataType: 'varchar(255)', unique: true });
  assert.deepEqual(col('payment.amount').props, { dataType: 'numeric(10,2)' });
  assert.deepEqual(col('order.status').props, { dataType: 'order_status', nullable: true });
  assert.deepEqual(col('profile.customer_id').props, { dataType: 'bigint', primaryKey: true, foreignKey: true, references: 'customer.id' });
  assert.deepEqual(col('profile.bio').props, { dataType: 'text', nullable: true }); // `[null]`
  assert.deepEqual(col('profile.updated_at').props, { dataType: 'timestamptz', nullable: true }); // from the partial
  // export() drops the project (its name, note and database type), the diagram view and profile's `checks {}`, so the
  // report cannot name them; a Database has them (the next test)
  assert.deepEqual(report, [
    skip('', 'the database: its sticky notes are not read'),
    skip('', 'the database: its records are not read'),
    skip('schemas[0].enums[0]', 'enum order_status: not read'),
    skip('schemas[0].tableGroups[0]', 'table group sales: not read'),
    skip('schemas[0].tables[0]', 'table customer: its note is not read'),
    skip('schemas[0].tables[0]', 'table customer: its header colour is not read'),
    skip('schemas[0].tables[0].fields[0]', 'customer.id: its increment is not read'),
    skip('schemas[0].tables[0].fields[3]', 'customer.created_at: its default is not read'),
    skip('schemas[0].tables[1].fields[2]', 'order.status: its default is not read'),
    skip('schemas[0].tables[2].fields[3]', 'order_line.quantity: its note is not read'),
    skip('schemas[0].tables[2].indexes[1]', 'table order_line: an index is not read'),
    skip('schemas[0].tables[9].fields[2]', 'review.rating: its checks are not read'),
    approx('schemas[0].tables[10]', "table profile: its partials' fields are read as its own"),
    approx('schemas[1].tables[0]', 'table warehouse.stock: its schema is not kept, so it is read as stock'),
    skip('schemas[1].tables[0].fields[1]', 'stock.on_hand: its default is not read'),
    skip('schemas[0].refs[4]', 'ref order.(customer_id) -> customer.(id): its delete action is not read'),
    skip('schemas[0].refs[6]', 'ref order_line.(book_id) -> book.(id): its name is not read'),
    approx('schemas[0].refs[9]', 'ref book.(id) -> tag.(id): a many-to-many is one relationship with no foreign key'),
    skip('schemas[0].refs[11]', 'ref review.(book_id) -> book.(id): its update action is not read'),
    skip('schemas[0].refs[11]', 'ref review.(book_id) -> book.(id): its colour is not read')]);
  // same Database, same ids and model (R3); the input is not changed
  const before = JSON.stringify(captured.database);
  assert.deepEqual(read(JSON.parse(before)), { model, report });
  assert.equal(JSON.stringify(captured.database), before);
});

test('the fixture is what export() gives, and the reader\'s header says so, not a captured Database (audit 2, backlog M2.12)', () => {
  assert.deepEqual(Object.keys(captured.database).sort(), ['notes', 'records', 'schemas']); // no project, database type or diagram views
  const head = readFileSync(new URL('../src/readers/dbml.js', import.meta.url), 'utf8').slice(0, 900).replace(/\s+/g, ' ');
  assert.match(head, /the export\(\) of a Database parsed by @dbml\/core/);
  assert.doesNotMatch(head, /Database captured/);
});

test('the adapter imports nothing and package.json names no @dbml/core (D8)', () => {
  const src = readFileSync(new URL('../src/readers/dbml.js', import.meta.url), 'utf8'), pkg = readFileSync(new URL('../package.json', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /^\s*import\b|\brequire\(|\bimport\(/m);
  assert.doesNotMatch(pkg, /dbml/);
});

// a Database of n tables of one field each, and refs between them
const db = (tables, refs = []) => ({ schemas: [{ name: 'public', tables, refs }] });
const table = (name, fields = [{ name: 'id', type: { type_name: 'int' }, pk: true }], more = {}) => ({ name, fields, indexes: [], ...more });
const ref = (a, b, ra = '*', rb = '1', fa = ['id'], fb = ['id']) => ({ endpoints: [{ tableName: a, fieldNames: fa, relation: ra }, { tableName: b, fieldNames: fb, relation: rb }] });

test('input that is not a Database, and fields of the wrong kind, are skipped and reported, never thrown on (R2)', () => {
  for (const x of [undefined, null, 42, 'Table a {}', [], {}, { schemas: {} }])
    assert.deepEqual(read(x), { model: { schemaVersion: 2, root: 'schema', nodes: [], edges: [], views: [{ id: 'schema', diagram: 'er', nodeIds: [] }] },
      report: [skip('', 'not a parsed DBML Database (parse the text with @dbml/core first): nothing read')] }, String(x));
  const odd = read({ schemas: [7, { tables: 'x', refs: {}, enums: 3 }, { name: 'public', tables: [null, { name: 4 }, { name: '' },
    table('a', [null, { name: 'x' }, { name: 'y', type: { type_name: 5 } }, { name: 'y', type: 'int' }], { indexes: [{ pk: true, columns: [{ type: 'column', value: 'nope' }] }, 'x'] }),
    table('a'), table('b', undefined, { indexes: {} }), table('c', 'fields')],
  refs: [null, { endpoints: [] }, ref('a', 'b', '*', '1', ['x'], ['zz']), ref('a', 'b', '?', '1'), ref('a', 'b', '*', '1', ['x', 'y'], ['id']), { ...ref('a', 'b', '*', '1', ['x']), inactive: true }] }] });
  assert.deepEqual(odd.report, [
    skip('schemas[0]', 'a schema that is not an object'),
    skip('schemas[1].enums', 'enums is not a list'),
    skip('schemas[1].refs', 'refs is not a list'),
    skip('schemas[1].tables', 'tables is not a list'),
    skip('schemas[2].tables[0]', 'a table with no name'),
    skip('schemas[2].tables[1]', 'a table with no name'),
    skip('schemas[2].tables[2]', 'a table with no name'),
    skip('schemas[2].tables[3].fields[0]', 'table a: a field with no name'),
    approx('schemas[2].tables[3].fields[1]', 'a.x: its type is not text, so it has none'),
    approx('schemas[2].tables[3].fields[2]', 'a.y: its type is not text, so it has none'),
    skip('schemas[2].tables[3].fields[3]', 'a.y is named twice: the second is not read'),
    skip('schemas[2].tables[3].indexes[0]', 'table a: a primary key index not of its columns is not read'),
    skip('schemas[2].tables[3].indexes[1]', 'table a: an index is not read'),
    skip('schemas[2].tables[4]', 'table public.a is named twice: the second is not read'),
    skip('schemas[2].tables[5].indexes', 'table b: indexes is not a list'),
    skip('schemas[2].tables[6].fields', 'table c: fields is not a list'),
    ...[0, 1, 2, 3].map(k => skip(`schemas[2].refs[${k}]`, 'a ref whose ends are not two columns of tables read: not read')),
    skip('schemas[2].refs[4]', 'ref a.(x, y) -> b.(id): its two ends name different numbers of columns: not read'),
    skip('schemas[2].refs[5]', 'ref a.(x) - b.(id): inactive, so not read')]);
  assert.deepEqual(check(odd.model, 'er'), []);
  assert.deepEqual(odd.model.nodes.map(n => n.id), ['a', 'b', 'c']);
  // a host's object whose getter throws: what was read is kept, and the rest reported
  const boom = Object.defineProperty({}, 'name', { get() { throw new Error('boom'); } });
  const trap = db([table('t'), table('u', [{ name: 'id', type: { type_name: 'int' } }, boom]), table('v')]);
  assert.equal(read(Object.defineProperty({}, 'schemas', { get() { throw new Error('boom'); } })).report.length, 1);
  assert.deepEqual(read({ ...db([]), name: 'Bookshop' }).model.title, 'Bookshop');
  // what a Database has and its export() drops: the project, diagram views, a table's `checks {}`, a ref's note (12.0.0)
  const full = { ...db([table('a', [{ name: 'id', type: { type_name: 'int' }, pk: true, checks: [{}] }], { checks: [{}] })],
    [{ ...ref('a', 'a'), name: null, note: 'n' }]), name: 'Bookshop', note: 'n', databaseType: 'PostgreSQL', diagramViews: [{}] };
  assert.deepEqual([read(full).model.title, read(full).report], ['Bookshop', [
    skip('', 'the database: its note is not read'), skip('', 'the database: its database type is not read'),
    skip('', 'the database: its diagram views are not read'), skip('schemas[0].tables[0]', 'table a: its checks are not read'),
    skip('schemas[0].tables[0].fields[0]', 'a.id: its checks are not read'),
    skip('schemas[0].refs[0]', 'ref a.(id) -> a.(id): its note is not read')]]);
  // a thrown object whose message is not text, or whose message getter throws again
  for (const e of [{ message: Symbol('x') }, { get message() { throw 1; } }, null])
    assert.deepEqual(read({ get schemas() { throw e; } }).report, [skip('', 'the Database could not be read to its end (an error): the rest is not read')]);
  // a one-to-one: its second end refers, in a standalone ref (a name key, null when unnamed: `Ref: a.id - b.a_id`, the DBML
  // documentation's form) and an inline one (none), as @dbml/core's SQL exporters print the foreign key (audit 59)
  const one = [table('a'), table('b', [{ name: 'a_id', type: { type_name: 'int' }, unique: true, not_null: true }])];
  const fk = r => r.model.nodes.flatMap(n => n.members).filter(c => c.props.foreignKey).map(c => `${c.id} ${c.props.references}`);
  const o2o = read(db(one, [{ ...ref('a', 'b', '1', '1', ['id'], ['a_id']), name: null }]));
  assert.deepEqual(fk(o2o), ['b.a_id a.id']);
  assert.deepEqual(o2o.model.edges.map(rel), [['a-b', 'a', 'b', false, '1', '0..1']]);
  assert.deepEqual(fk(read(db(one, [ref('a', 'b', '1', '1', ['id'], ['a_id'])]))), ['b.a_id a.id']);
  assert.deepEqual(fk(read(db(one, [{ ...ref('b', 'a', '1', '1', ['a_id']), name: 'r' }]))), ['a.id b.a_id'], 'written the other way: a.id refers');
  // a many-to-one keeps its `*` end as the child, written either way; a many-to-many is drawn from its first end
  assert.deepEqual(fk(read(db(one, [{ ...ref('a', 'b', '1', '*', ['id'], ['a_id']), name: null }]))), ['b.a_id a.id']);
  assert.deepEqual(fk(read(db(one, [{ ...ref('b', 'a', '*', '1', ['a_id']), name: null }]))), ['b.a_id a.id']);
  assert.deepEqual(read(db(one, [{ ...ref('b', 'a', '*', '*', ['a_id']), name: null }])).model.edges.map(e => [e.from, e.to]), [['b', 'a']]);
  // a schema name that is not text is not read as `public`
  assert.deepEqual(read(db([table('a')], [{ endpoints: [{ schemaName: 5, tableName: 'a', fieldNames: ['id'], relation: '*' },
    { tableName: 'a', fieldNames: ['id'], relation: '1' }] }])).report, [skip('schemas[0].refs[0]', 'a ref whose ends are not two columns of tables read: not read')]);
  const r = read(trap);
  assert.deepEqual([r.model.nodes.map(n => [n.id, (n.members || []).map(c => c.id)]), r.report], [[['t', ['t.id']], ['u', ['u.id']]], [skip('', 'the Database could not be read to its end (boom): the rest is not read')]]);
});

test('names are ordinary, prototype names and "->" included; a circular Database (as @dbml/core builds it) is walked once (R2, R3)', () => {
  const t = table('__proto__', [{ name: 'constructor', type: { type_name: 'int' }, pk: true }, { name: 'toString', type: { type_name: 'int' }, not_null: true }], { alias: 'hasOwnProperty' });
  const u = table('a->b', [{ name: '__proto__', type: { type_name: 'int' }, not_null: true }]), v = table('__proto__.constructor');
  const d = db([t, u, v], [ref('a->b', 'hasOwnProperty', '*', '1', ['__proto__'], ['constructor']), ref('__proto__', '__proto__', '*', '1', ['toString'], ['constructor'])]);
  // @dbml/core's own objects point back up: a field to its table, a table to its schema, a schema to its database
  d.schemas[0].database = d; for (const x of d.schemas[0].tables) { x.schema = d.schemas[0]; for (const f of x.fields) f.table = x; }
  const { model, report } = read(d);
  assert.deepEqual(report, []);
  assert.deepEqual(model.nodes.map(n => [n.id, n.members.map(c => c.id)]), [['__proto__', ['__proto__.constructor-2', '__proto__.toString']], ['a-b', ['a-b.__proto__']], ['__proto__.constructor', ['__proto__.constructor.id']]]);
  assert.deepEqual(model.edges.map(rel), [['__proto__-a-b', '__proto__', 'a-b', false, '1', '0..*'], ['__proto__-__proto__', '__proto__', '__proto__', false, '1', '0..*']]);
  assert.equal(model.nodes[1].members[0].props.references, '__proto__.constructor-2');
  assert.deepEqual(check(model, 'er'), []);
  assert.equal(Object.getPrototypeOf(model.nodes[0]), Object.prototype);
  // a column two refs make a foreign key keeps the first's reference; both relationships are drawn
  const two = read(db([table('a'), table('b'), table('c', [{ name: 'x', type: { type_name: 'int' }, not_null: true }])], [ref('c', 'a', '*', '1', ['x']), ref('c', 'b', '*', '1', ['x'])]));
  assert.deepEqual([two.model.edges.map(e => e.id), two.model.nodes[2].members[0].props.references, two.report],
    [['a-c', 'b-c'], 'a.id', [approx('schemas[0].refs[1]', 'ref c.(x) -> b.(id): x refers to a.id already, which it keeps')]]);
});

test('counts over the limit: 10,000 tables, columns and refs read, the rest reported once each; hostile input in under a second (R2) (timed)', () => {
  const N = 10000, many = n => Array.from({ length: n }, (_, k) => table(`t${k}`));
  const tables = read(db(many(N + 5)));
  assert.equal(tables.model.nodes.length, N);
  assert.deepEqual(tables.report, [skip(`schemas[0].tables[${N}]`, `over ${N} tables: the rest are not read`)]);
  const cols = read(db([table('w', Array.from({ length: N + 5 }, (_, k) => ({ name: `c${k}`, type: { type_name: 'int' }, not_null: true })))]));
  assert.equal(cols.model.nodes[0].members.length, N);
  assert.deepEqual(cols.report, [skip(`schemas[0].tables[0].fields[${N}]`, `over ${N} columns: the rest are not read`)]);
  const refs = read(db([table('a'), table('b', [{ name: 'id', type: { type_name: 'int' }, pk: true }, { name: 'a', type: { type_name: 'int' }, not_null: true }])],
    Array.from({ length: N + 5 }, () => ref('b', 'a', '*', '1', ['a'], ['id']))));
  assert.equal(refs.model.edges.length, N);
  assert.equal(refs.model.edges.at(-1).id, `a-b-${N}`);
  assert.deepEqual(refs.report, [skip(`schemas[0].refs[${N}]`, `over ${N} refs: the rest are not read`)]);
  const names = read(db([table('a'), table('b')], Array(N).fill(ref('b', 'a', '*', '1', Array(20).fill('id'), Array(20).fill('id')))));
  assert.deepEqual([names.model.edges.length, names.report.at(-1)], [2500, skip('schemas[0].refs[2500]', `over ${10 * N} column names in refs and keys: the rest are not read`)]);
  const said = read({ schemas: [{ enums: Array(N + 7).fill({ name: 'e' }) }] }).report;
  assert.deepEqual([said.length, said.at(-1)], [N + 1, skip('', '7 more items like these: not listed')]);

  let deep = { type_name: 'int' }; for (let k = 0; k < 200000; k++) deep = { type_name: 'int', args: deep }; // nesting is never followed
  const wide = Array(200000).fill({ type: 'column', value: 'id' });
  let note = 'x'; for (let k = 0; k < 200000; k++) note = { note };
  const hostile = [
    db(many(200000)), // tables over the limit
    db([table('w', Array.from({ length: 200000 }, (_, k) => ({ name: `c${k % 7}`, type: deep, note })))]), // repeated names, deep objects
    db(many(N), Array.from({ length: 200000 }, (_, k) => ref(`t${k % N}`, `t${(k * 7) % N}`))), // refs over the limit
    db(many(N), Array.from({ length: 200000 }, (_, k) => ref(`t${k % 3}`, 't0', '*', '*'))), // many-to-many between few pairs: ids
    { schemas: Array.from({ length: 200000 }, (_, k) => ({ name: `s${k}`, tables: [table('__proto__')], enums: [{ name: 'e' }] })) }, // schemas, names taken
    db([table('w', [{ name: 'id', type: { type_name: 'int' } }], { indexes: Array.from({ length: 200000 }, () => ({ pk: true, columns: Array.from({ length: 5 }, () => ({ type: 'column', value: 'id' })) })) })]),
    db(many(N), Array(N).fill(ref('t0', 't1', '*', '1', Array(200000).fill('id'), Array(200000).fill('id')))), // long column lists, shared
    db(many(N).map(t => ({ ...t, indexes: [{ pk: true, columns: wide }] }))), // a long key index, shared
    { schemas: [{ enums: Array(200000).fill({ name: 'e' }), tables: Array(200000).fill(null) }] }]; // a report of 400,000 items
  // in this process's CPU time, a slow run tried twice more, its best kept (a cold or busy runner is several times slower)
  const cpu = f => { const c = process.cpuUsage(), out = f(), u = process.cpuUsage(c); return [out, (u.user + u.system) / 1000]; };
  const best = f => { let [out, ms] = cpu(f); for (let i = 0; i < 2 && ms >= 1000; i++) ms = Math.min(ms, cpu(f)[1]); return [out, ms]; };
  hostile.forEach((h, k) => {
    const [r, ms] = best(() => read(h));
    console.log(`hostile input ${k}: ${ms.toFixed(0)} ms CPU (target and ceiling 1000 ms)`);
    assert.ok(ms < 1000, `hostile input ${k}: ${ms} ms`);
    assert.ok(r.model.nodes.length <= N && r.model.edges.length <= N && r.report.length <= N + 1);
  });
});
test('audit 22: the backlog rows M2.11 and M2.12 say the fixture is an export(), not a captured Database', () => {
  const rows = readFileSync(new URL('../docs/diagrams/notes/milestone-2.md', import.meta.url), 'utf8').split('\n').filter(l => /^\| M2\.1[12] /.test(l));
  assert.equal(rows.length, 2);
  for (const r of rows) { assert.doesNotMatch(r, /captured `Database`/, r.slice(0, 40)); assert.match(r, /`export\(\)`/, r.slice(0, 40)); }
});

test('a raw character XML cannot hold in a table, column or type name is read as U+FFFD and said; refs still find it (audit 48)', () => {
  const r = read({ schemas: [{ name: 'public', tables: [{ name: 't\u0001', fields: [{ name: 'id', type: { type_name: 'int' }, pk: true }] },
    { name: 'u', fields: [{ name: 'c\ud800', type: { type_name: 'int\u0002' }, not_null: true }] }],
  refs: [{ name: 'r', endpoints: [{ tableName: 'u', fieldNames: ['c\ud800'], relation: '*' }, { tableName: 't\u0001', fieldNames: ['id'], relation: '1' }] }] }] });
  assert.deepEqual(r.model.nodes.map(n => [n.id, n.label, n.members.map(c => [c.id, c.label, c.props.dataType])]),
    [['t\uFFFD', 't\uFFFD', [['t\uFFFD.id', 'id', 'int']]], ['u', 'u', [['u.c\uFFFD', 'c\uFFFD', 'int\uFFFD']]]]);
  assert.equal(r.model.edges.length, 1);
  const say = (line, c) => ({ line, status: 'approximated', message: `the character U+${c}, which SVG or XML cannot hold, is read as U+FFFD` });
  assert.deepEqual(r.report.filter(x => x.message.includes('U+FFFD')), [say('schemas[0].tables[0]', '0001'), say('schemas[0].tables[1].fields[0]', '0002'), say('schemas[0].tables[1].fields[0]', 'D800')]);
});

test('audit 86 [17]: readDbml scrubs XML-1.0-illegal characters from schema, table, field, enum, tableGroup, ref, and error report messages', () => {
  const rawRe = /[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]|\p{Cs}/u;
  const checkClean = (res, label) => {
    for (const r of res.report) {
      assert.ok(!rawRe.test(r.message), `${label} raw XML-illegal char in message: ${JSON.stringify(r)}`);
      assert.ok(!rawRe.test(r.line), `${label} raw XML-illegal char in line: ${JSON.stringify(r)}`);
    }
  };

  // 1) Schema, enum, tableGroup, deps, duplicate table, non-public schema, table notes/partials, field dup/untyped/notes, non-pk index, bad fields/indexes
  const r1 = read({
    schemas: [{
      name: 's\x01\ud800🚀',
      enums: [{ name: 'e\x02\ufffe' }],
      tableGroups: [{ name: 'g\x1f\uffff' }],
      deps: [{}],
      tables: [
        {
          name: 't\x01\ud800🚀',
          note: 'n',
          partials: [{}],
          fields: [
            { name: 'id\x03', type: { type_name: 'int' }, pk: true, note: 'fn' },
            { name: 'id\x03', type: { type_name: 'int' } },
            { name: 'bad\x04\uffff', type: { type_name: 7 } },
            { name: null },
          ],
          indexes: [{ pk: false, columns: [] }],
        },
        { name: 't\x01\ud800🚀', fields: 'not-a-list', indexes: 'not-a-list' },
        { name: 't_bad\x05', fields: 'bad', indexes: 'bad' },
      ],
    }],
  });
  checkClean(r1, 'schema/table/field');
  assert.ok(r1.report.some(x => x.message.includes('table s\uFFFD\uFFFD🚀.t\uFFFD\uFFFD🚀: its schema is not kept, so it is read as t\uFFFD\uFFFD🚀')));
  assert.ok(r1.report.some(x => x.message.includes('enum e\uFFFD\uFFFD: not read')));
  assert.ok(r1.report.some(x => x.message.includes('table group g\uFFFD\uFFFD: not read')));
  assert.ok(r1.report.some(x => x.message.includes('schema s\uFFFD\uFFFD🚀: its dependencies are not read')));
  assert.ok(r1.report.some(x => x.message.includes('table t\uFFFD\uFFFD🚀: its note is not read')));

  // 2) Refs (inactive, mismatched columns, many-to-many, extra note/name, duplicate references) with raw illegal chars still resolving
  const r2 = read({
    schemas: [{
      name: 'public',
      tables: [
        { name: 'a\x01', fields: [{ name: 'id\ud800', type: { type_name: 'int' }, pk: true }] },
        { name: 'b\x02', fields: [{ name: 'a1\ufffe', type: { type_name: 'int' }, not_null: true }, { name: 'a2\uffff', type: { type_name: 'int' }, not_null: true }] },
      ],
      refs: [
        { name: 'r_inactive', inactive: true, endpoints: [{ tableName: 'b\x02', fieldNames: ['a1\ufffe'], relation: '*' }, { tableName: 'a\x01', fieldNames: ['id\ud800'], relation: '1' }] },
        { name: 'r_mismatch', endpoints: [{ tableName: 'b\x02', fieldNames: ['a1\ufffe', 'a2\uffff'], relation: '*' }, { tableName: 'a\x01', fieldNames: ['id\ud800'], relation: '1' }] },
        { name: 'r_m2m', endpoints: [{ tableName: 'b\x02', fieldNames: ['a1\ufffe'], relation: '*' }, { tableName: 'a\x01', fieldNames: ['id\ud800'], relation: '*' }] },
        { name: 'r_ok1', note: 'rn', endpoints: [{ tableName: 'b\x02', fieldNames: ['a1\ufffe'], relation: '*' }, { tableName: 'a\x01', fieldNames: ['id\ud800'], relation: '1' }] },
        { name: 'r_ok2', endpoints: [{ tableName: 'b\x02', fieldNames: ['a1\ufffe'], relation: '*' }, { tableName: 'a\x01', fieldNames: ['id\ud800'], relation: '1' }] },
      ],
    }],
  });
  checkClean(r2, 'refs');
  assert.equal(r2.model.edges.length, 3);
  assert.ok(r2.report.some(x => x.message.includes('ref b\uFFFD.(a1\uFFFD) - a\uFFFD.(id\uFFFD): inactive')));
  assert.ok(r2.report.some(x => x.message.includes('ref b\uFFFD.(a1\uFFFD, a2\uFFFD) -> a\uFFFD.(id\uFFFD): its two ends name different numbers of columns')));

  // 3) Thrown error message with XML-illegal chars is scrubbed too
  const r3 = read({ get schemas() { throw new Error('boom\x01\ud800'); } });
  checkClean(r3, 'catch');
  assert.ok(r3.report.some(x => x.message.includes('(boom\uFFFD\uFFFD)')));
});

test('readDbml caps huge sparse arrays and Proxy arrays across all collections without hanging (audit 93)', async () => {
  const { spawnSync } = await import('node:child_process');
  const rootUrl = new URL('..', import.meta.url).href;
  const child = `
    import assert from 'node:assert/strict';
    const root = process.argv[1];
    const { readDbml } = await import(new URL('src/readers/dbml.js', root).href);

    const mkSparse = (n, first) => {
      const a = [];
      a.length = n;
      if (first !== undefined) a[0] = first;
      return a;
    };
    const mkProxy = (n, first) => new Proxy(first !== undefined ? [first] : [], {
      get(t, k, r) { return k === 'length' ? n : Reflect.get(t, k, r); },
      getOwnPropertyDescriptor(t, k) {
        return k === 'length'
          ? { value: n, writable: true, enumerable: false, configurable: false }
          : Reflect.getOwnPropertyDescriptor(t, k);
      },
      ownKeys: () => first !== undefined ? ['0', 'length'] : ['length'],
    });

    const fId = { name: 'id', type: { type_name: 'int' } };
    const tUsers = { name: 'users', fields: [fId] };
    const tOrders = { name: 'orders', fields: [fId, { name: 'uid', type: { type_name: 'int' } }] };
    const sItem = { name: 'pub', tables: [tUsers], enums: [], tableGroups: [], refs: [] };
    const rItem = { endpoints: [{ tableName: 'orders', fieldNames: ['uid'], relation: '*' }, { tableName: 'users', fieldNames: ['id'], relation: '1' }] };
    const eItem = { name: 'status', values: [{ name: 'open' }] };
    const gItem = { name: 'core', tables: [{ tableName: 'users' }] };
    const iItem = { columns: ['id'], type: 'btree' };

    const schema = (over = {}) => ({ schemas: [{ name: 'public', tables: [tUsers], enums: [], tableGroups: [], refs: [], ...over }] });

    for (const make of [mkSparse, mkProxy]) {
      const cases = [
        ['schemas', { schemas: make(0xffffffff, sItem) }, res => assert.ok(res.model.nodes.some(n => n.id === 'users'))],
        ['tables', schema({ tables: make(0xffffffff, tUsers) }), res => assert.ok(res.model.nodes.some(n => n.id === 'users'))],
        ['fields', schema({ tables: [{ name: 'users', fields: make(0xffffffff, fId) }] }), res => assert.ok(res.model.nodes.some(n => n.id === 'users'))],
        ['refs', schema({ tables: [tUsers, tOrders], refs: make(0xffffffff, rItem) }), res => assert.ok(res.report.some(r => r.line.includes('refs[0]')))],
        ['enums', schema({ enums: make(0xffffffff, eItem) }), res => assert.ok(res.report.some(r => r.line.includes('enums[0]')))],
        ['tableGroups', schema({ tableGroups: make(0xffffffff, gItem) }), res => assert.ok(res.report.some(r => r.line.includes('tableGroups[0]')))],
        ['indexes', schema({ tables: [{ name: 'users', fields: [fId], indexes: make(0xffffffff, iItem) }] }), res => assert.ok(res.model.nodes.some(n => n.id === 'users') && res.report.some(r => r.line.includes('indexes[0]')))],
      ];
      for (const [label, input, verify] of cases) {
        const res = readDbml(input);
        verify(res);
        assert.ok(res.report.some(r => r.message.includes('over 500000 list entries')), label + ': cap reported: ' + JSON.stringify(res.report));
      }
    }

    // Invalid/negative/NaN Proxy lengths and sparse endpoints do not throw or hang
    for (const badLen of [-5, Number.NaN, 1.5, 0xffffffff]) {
      const rNames = readDbml(schema({
        tables: [{ name: 'users', fields: [fId], indexes: [{ columns: mkProxy(badLen, 'id'), unique: true }] }],
        refs: [{ endpoints: [{ tableName: 'users', fieldNames: mkProxy(badLen, 'id'), relation: '1' }, ,] }],
      }));
      assert.equal(typeof rNames.model, 'object');
      assert.ok(rNames.model.nodes.some(n => n.id === 'users'));
    }

    // Small normal sparse holey array still imports both tables cleanly
    const holey = readDbml({ schemas: [{ tables: [tUsers, , tOrders], enums: [], tableGroups: [], refs: [] }] });
    assert.ok(holey.model.nodes.some(n => n.id === 'users'));
    assert.ok(holey.model.nodes.some(n => n.id === 'orders'));
    assert.deepEqual(holey.report, []);
  `;
  const run = spawnSync(process.execPath, ['--input-type=module', '-e', child, rootUrl], { timeout: 6000, encoding: 'utf8' });
  assert.equal(run.status, 0, `dbml sparse guard failed (status=${run.status}, signal=${run.signal}, err=${run.error?.message}):\n${run.stderr}`);
});
