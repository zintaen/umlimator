// The entity-relationship diagram, er (work package M2.2, notes/milestone-2.md §4, §7.1): the type's definition; the entity
// with its key columns and rows; the six ends of src/typed/draw.js's table (ENDS, exported) in crow's foot and IDEF1X, one
// geometry, a switch that lays nothing out; S9's row syntax; the validators, each with a passing and a failing case;
// describe(), names, reading order, the legend, the PDF's word, rows and text; the editing hooks; a 30-step session saved and
// reopened; P1 (§11). tests/er.html draws it in a browser and edits it by pointer and keyboard. Imports src/ to reach the
// internals; lib/umlimator-all.js holds the same code. The example is read wherever check.mjs's targets() says it lives
// (docs/diagrams/examples/, until M2.13 moves it).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { readMermaidEr } from '../src/readers/mermaid-er.js';
import { diagramOf } from '../src/core/registry.js';
import { apply } from '../src/core/apply.js';
import { history } from '../src/core/history.js';
import '../src/map/typed.js';
import { layout, check } from '../src/map/api.js';
import { mapContext } from '../src/map/context.js';
import { validate } from '../src/map/validate.js';
import { describe } from '../src/map/insight.js';
import { svgOf } from '../src/draw/svg.js';
import { tablesOf } from '../src/page/print.js';
import { ENDS } from '../src/typed/draw.js';
import { ER_RULES, ER_TYPE, erEnd, erMember, erProblems, parseColumn, printColumn } from '../src/er/er.js';
import { targets } from '../docs/diagrams/examples/check.mjs';

const T = diagramOf({ diagram: 'er' });
const EX = JSON.parse(readFileSync(targets().find(([f]) => f === '20-entity-relationship.json')[1]));
const V = EX.views[0], VID = V.id;
const by = (m, id) => m.nodes.find(n => n.id === id), col = (m, id) => m.nodes.flatMap(n => n.members || []).find(c => c.id === id), edge = (m, id) => m.edges.find(e => e.id === id);
const unid = s => s.replace(/\bg\d+-/g, 'g-');
const withView = (m, more) => { const c = structuredClone(m); Object.assign(c.views[0], more); return c; };
const C = (id, label, props) => ({ id, type: 'er.Column', label, props });
const R = (id, from, to, f, t, more = {}) => ({ id, type: 'er.Relationship', from, to, props: { identifying: false, ends: { from: { multiplicity: f }, to: { multiplicity: t } }, ...more } });

test('the definition: er is registered with its palette, its two lines, its properties, its rules and its hooks; ENDS holds its six ends', () => {
  assert.equal(T.name, 'er');
  assert.deepEqual(T.elements.map(e => [e.type, e.label]), [['er.Entity', 'Table'], ['uml.Comment', 'Comment']]);
  assert.deepEqual(T.lines.map(e => [e.type, e.label]), [['er.Relationship', 'Relationship'], ['uml.CommentLink', 'Comment link']]);
  assert.deepEqual(T.lines[0].props, { identifying: false, ends: { from: { multiplicity: '1' }, to: { multiplicity: '0..*' } } }, 'connect adds 1 to 0..*, non-identifying');
  assert.deepEqual(T.props['er.Column'].map(f => [f.key, f.kind]), [['dataType', 'text'], ['primaryKey', 'bool'], ['foreignKey', 'bool'], ['references', 'text'], ['unique', 'bool'], ['nullable', 'bool']]);
  assert.deepEqual(T.props['er.Relationship'].map(f => [f.key, f.path, f.kind]), [['identifying', undefined, 'bool'], ['ends.from.multiplicity', ['ends', 'from', 'multiplicity'], 'text'], ['ends.to.multiplicity', ['ends', 'to', 'multiplicity'], 'text']]);
  for (const k of ['layout', 'validate', 'describe', 'word', 'rows', 'text']) assert.equal(typeof T[k], 'function', k);
  assert.deepEqual(Object.keys(T.edits), ['member', 'connect']);
  assert.deepEqual(Object.keys(T.rules), ['pk-exists', 'column-names', 'fk-target', 'fk-flag', 'relationship-fk', 'identifying-key', 'identifying-parent', 'relationship-ends', 'relationship-tables', 'notation']);
  assert.deepEqual(T.refs, { 'er.Column': { 'props.references': 'drop' } });
  assert.deepEqual(['er.Entity', 'uml.Comment'].map(t => T.member.holds({ type: t })), [true, false]);
  for (const k of ['cf-one', 'cf-zero-one', 'cf-one-many', 'cf-zero-many', 'idef-dot', 'idef-diamond']) assert.ok(Object.hasOwn(ENDS, k) && ENDS[k].length === 4, k);
  assert.deepEqual(['cf-one', 'cf-zero-one', 'cf-one-many', 'cf-zero-many', 'idef-dot', 'idef-diamond'].map(k => ENDS[k][3]), ['none', 'hollow', 'none', 'hollow', 'line', 'hollow'], 'rings and the diamond hollow, the dot filled');
});

test('20-entity-relationship.json validates clean and lays out clean right and down in both notations; right when the view says nothing; drawn twice from one memo, the same markup', () => {
  assert.deepEqual(validate(EX), []);
  for (const direction of ['right', 'down']) for (const notation of ['crowsfoot', 'idef1x']) assert.deepEqual(check(withView(EX, { direction, notation }), VID), [], `${direction} ${notation}`);
  const g = layout(EX, VID), at = id => g.byId[id];
  assert.ok(at('er-customer').x + at('er-customer').w < at('er-order').x, 'right: the parent left of its child');
  assert.equal(unid(svgOf(g)), unid(svgOf(layout(withView(EX, { direction: 'right' }), VID))), 'right by default');
  const memos = {}, first = mapContext(EX, { memos }).buildView(VID), nodes = JSON.stringify(memos[VID].g.nodes);
  const second = mapContext(EX, { memos }).buildView(VID);
  assert.equal(memos[VID].runs, 1); assert.equal(unid(second.markup), unid(first.markup)); assert.equal(JSON.stringify(memos[VID].g.nodes), nodes, 'the geometry is not edited after the layout');
});

test('the ends (§4.1): each multiplicity at each end in crow\'s foot and IDEF1X, the nearest form with the text written for any other, none for an unreadable one', () => {
  const at = (t, w, idef) => erEnd({ type: 'er.Relationship', props: { ends: { [w]: { multiplicity: t } } } }, w, idef);
  const cf = ['1', '0..1', '1..*', '0..*', '*', '2..5', '3', '0..3', 'many', '5..2', '0', undefined].map(t => at(t, 'to', false));
  assert.deepEqual(cf, [['cf-one', undefined], ['cf-zero-one', undefined], ['cf-one-many', undefined], ['cf-zero-many', undefined], ['cf-zero-many', undefined],
    ['cf-one-many', '2..5'], ['cf-one-many', '3'], ['cf-zero-many', '0..3'], ['none', 'many'], ['none', '5..2'], ['none', '0'], ['none', undefined]]);
  assert.deepEqual(['1', '0..1', '1..*', '0..*', '2..5'].map(t => at(t, 'from', true)), [['none'], ['idef-diamond'], ['idef-dot', 'P'], ['idef-dot', undefined], ['idef-dot', '2..5']], 'IDEF1X at the parent');
  assert.deepEqual(['1', '0..1', '1..*', '0..*', '2..5', 'many'].map(t => at(t, 'to', true)), [['idef-dot', '1'], ['idef-dot', 'Z'], ['idef-dot', 'P'], ['idef-dot', undefined], ['idef-dot', '2..5'], ['none', 'many']], 'IDEF1X at the child');
  // on the picture: identifying solid, non-identifying dashed in both notations; a marker per end used, each drawn as its row
  for (const notation of ['crowsfoot', 'idef1x']) { const g = layout(withView(EX, { notation }), VID), s = svgOf(g), e = id => g.edges.find(x => x.id === id).end;
    assert.equal(e('er-order-lines').dashed, false, notation); assert.equal(e('er-customer-orders').dashed, true, notation);
    for (const k of new Set(g.edges.flatMap(x => [x.end.from, x.end.to]).filter(k => k !== 'none'))) assert.ok(s.includes(`<path d="${ENDS[k][2]}"`), `${notation}: ${k}'s marker`); }
  const cfg = layout(EX, VID), idf = layout(withView(EX, { notation: 'idef1x' }), VID), end = (g, id) => { const x = g.edges.find(e => e.id === id).end; return [x.from, x.to, x.labels.from.mult, x.labels.to.mult]; };
  assert.deepEqual(end(cfg, 'er-order-lines'), ['cf-one', 'cf-one-many', undefined, undefined]);
  assert.deepEqual(end(idf, 'er-order-lines'), ['none', 'idef-dot', undefined, 'P']);
  assert.deepEqual(end(idf, 'er-order-payment'), ['none', 'idef-dot', undefined, 'Z']);
  assert.deepEqual(end(idf, 'er-customer-referrals'), ['idef-diamond', 'idef-dot', undefined, undefined], 'an optional parent: the diamond');
  assert.match(svgOf(idf), /class="end-lab"[^>]*>P<\/text>/, 'IDEF1X\'s letter is an end label');
});

test('one geometry, two skins (§4.3, §11): a notation switch repaints with no layout (the memo\'s run count holds), every box where it was, the ends and the dependent corners changed', () => {
  const memos = {}, ctx = m => mapContext(m, { memos }).buildView(VID);
  const a = ctx(EX), boxes = JSON.stringify(memos[VID].g.nodes.map(n => [n.id, n.x, n.y, n.w, n.h])), pts = JSON.stringify(memos[VID].g.edges.map(e => e.pts));
  const b = ctx(apply(EX, [{ op: 'set', view: VID, path: 'notation', value: 'idef1x' }]));
  assert.equal(memos[VID].runs, 1, 'no layout on the switch');
  assert.equal(JSON.stringify(memos[VID].g.nodes.map(n => [n.id, n.x, n.y, n.w, n.h])), boxes); assert.equal(JSON.stringify(memos[VID].g.edges.map(e => e.pts)), pts);
  assert.notEqual(a.markup, b.markup);
  assert.match(b.markup, /data-shape="entity"[^>]*aria-label="Table order_line[^"]*"><rect [^>]*rx="8" class="n-mask"/, 'order_line, a dependent entity, rounded in IDEF1X');
  assert.doesNotMatch(b.markup, /aria-label="Table order,[^"]*"><rect [^>]*rx=/, 'order is independent');
  assert.doesNotMatch(a.markup, /data-shape="entity"[^>]*><rect [^>]*rx=/, 'no corner rounded in crow\'s foot');
  ctx(EX); assert.equal(memos[VID].runs, 1, 'and back');
});

test('the entity (§7.1): the name in its header, its key columns, a divider, the rest; marks PK, FK, UK and ?; types muted; 120 to 320 px wide, every text cut; rows and collapsed as the classifier\'s', () => {
  const g = layout(EX, VID), n = g.byId['er-order_line'], s = svgOf(g);
  assert.deepEqual(n.sections.map(S => [S.name, S.rows.map(r => [r.marks, r.name, r.type])]), [['keys', [['PK FK', 'order_id', 'bigint'], ['PK', 'line_no', 'integer']]], ['columns', [['FK', 'book_id', 'bigint'], ['', 'quantity', 'integer']]]]);
  assert.deepEqual(g.byId['er-customer'].sections[1].rows.map(r => r.marks), ['UK', 'FK ?']);
  assert.equal(n.h, 24 + 2 * (8 + 2 * 15));
  const grp = s.slice(s.indexOf('data-id="er-order_line"')), one = grp.slice(0, grp.indexOf('</g></g>') + 8);
  assert.match(one, /class="c-name"[^>]*>order_line<\/text>/); assert.equal((one.match(/class="c-comp"/g) || []).length, 2);
  assert.match(one, /class="er-mark" fill="var\(--um-muted\)"[^>]*>PK FK<\/text>/); assert.match(one, /class="er-type" fill="var\(--um-muted\)"[^>]*>integer<\/text>/);
  for (const x of g.nodes) assert.ok(x.w >= 120 && x.w <= 320, x.id);
  const big = structuredClone(EX); by(big, 'er-book').label = 'a_table_name_far_too_long_to_fit_any_box_at_all_'.repeat(3); by(big, 'er-book').members.push(C('er-book.x', 'y'.repeat(80), { dataType: 'varchar(4000) collate "und-x-icu"' }));
  const h = layout(big, VID); assert.equal(h.byId['er-book'].w, 320); assert.match(svgOf(h), /…<\/text>/, 'cut with fit');
  // rows: at most that many in a section, then "+k more"; collapsed: the sections named hidden; an entity with no column
  const p = withView(EX, { present: { 'er-order_line': { rows: 1 }, 'er-customer': { collapsed: ['columns'] } } }), q = layout(p, VID);
  assert.deepEqual(q.byId['er-order_line'].rows, 1); assert.equal(q.byId['er-order_line'].h, 24 + 2 * (8 + 2 * 15), 'one row and +1 more in each');
  assert.equal((svgOf(q).match(/class="c-more"[^>]*>\+1 more</g) || []).length, 2);
  assert.equal(q.byId['er-customer'].h, 24 + 8 + 15, 'the keys only');
  const bare = structuredClone(EX); bare.nodes.push({ id: 'er-empty', type: 'er.Entity', label: 'empty' }); bare.views[0].nodeIds.push('er-empty');
  assert.equal(layout(bare, VID).byId['er-empty'].h, 24 + 10); assert.deepEqual(check(bare, VID), []);
});

test('names (A1), the reading order, describe() and the legend', () => {
  const g = layout(EX, VID), s = svgOf(g);
  assert.equal(g.byId['er-order_line'].aria, 'Table order_line, key order_id and line_no, 4 columns: order_id bigint PK FK order.id; line_no integer PK; book_id bigint FK book.id; quantity integer');
  assert.match(s, /data-shape="entity" tabindex="-1" role="img" aria-label="Table book_author, key book_id and author_id, 2 columns: /);
  assert.equal(g.edges.find(e => e.id === 'er-order-lines').aria, 'Identifying relationship contains from order (exactly one) to order_line (one or more)');
  assert.equal(g.edges.find(e => e.id === 'er-order-payment').aria, 'Non-identifying relationship from order (exactly one) to payment (zero or one)');
  assert.deepEqual(g.order, [...V.nodeIds, ...EX.edges.map(e => e.id)]);
  const d = describe(EX, VID).split('\n');
  assert.equal(d[0], 'Bookshop schema: an entity-relationship diagram of 7 elements and 7 lines.');
  assert.equal(d[3], 'Table order_line, key order_id and line_no, 4 columns: order_id bigint PK FK order.id; line_no integer PK; book_id bigint FK book.id; quantity integer.');
  assert.equal(d.at(-1), 'Non-identifying relationship referred from customer (zero or one) to customer (zero or more).');
  assert.equal(d.length, 1 + 7 + 7);
  assert.deepEqual(g.legend.map(l => /<b>([^<]+)<\/b>/.exec(l)[1]), ['Identifying', 'Non-identifying', 'Exactly one', 'Zero or one', 'One or more', 'Zero or more']);
  assert.match(g.legend[1], /stroke-dasharray="3 2"/); assert.doesNotMatch(g.legend[0], /stroke-dasharray/);
  assert.deepEqual(layout(withView(EX, { notation: 'idef1x' }), VID).legend.map(l => /<b>([^<]+)<\/b>/.exec(l)[1]), ['Identifying', 'Non-identifying', 'Child end', 'Optional parent', 'Dependent entity'], 'IDEF1X keys its rounded corners');
  // a comment and its link
  const m = structuredClone(EX); m.nodes.push({ id: 'note', type: 'uml.Comment', label: 'Money in cents' }); m.edges.push({ id: 'about', type: 'uml.CommentLink', from: 'note', to: 'er-payment' }); m.views[0].nodeIds.push('note');
  const h = layout(m, VID); assert.equal(h.byId.note.shape, 'note'); assert.equal(h.edges.find(e => e.id === 'about').aria, 'Comment link from Money in cents to payment');
  assert.ok(h.legend.some(l => l.includes('<b>Comment link</b>'))); assert.deepEqual(validate(m), []);
});

test('the PDF\'s tables (§9): an entity\'s word and its columns as S9 prints them; a relationship\'s text, its multiplicities, shown in the lines table before its label', () => {
  assert.deepEqual(['er-order', 'er-customer-orders', 'nowhere'].map(id => T.word(EX, id)), ['Table', null, null]);
  assert.deepEqual(T.rows(EX, V, 'er-payment'), ['id bigint PK', 'order_id bigint FK order.id UK', 'amount numeric(10,2)']);
  assert.equal(T.rows(EX, V, 'er-customer-orders'), null);
  assert.equal(T.text(EX, V, 'er-customer-orders'), 'places: 1 to 0..*, non-identifying');
  assert.equal(T.text(EX, V, 'er-book-authors'), '1 to 1..*, identifying'); assert.equal(T.text(EX, V, 'er-order'), null);
  const ctx = mapContext(EX), [els, lines] = tablesOf(ctx, ctx.V[VID], layout(EX, VID)), cells = r => [...r.matchAll(/<td>(.*?)<\/td>/g)].map(m => m[1]);
  assert.ok(els.rows.some(r => cells(r).includes('Table')));
  assert.ok(lines.rows.map(r => cells(r)[1]).includes('contains: 1 to 1..*, identifying'), lines.rows.map(r => cells(r)[1]));
});

test('a column\'s row (S9): name type [PK] [FK table.column] [UK] [NULL], flags in any order and case; FK by labels or id, resolved to the id; print(parse(x)) stable; what does not read is said', () => {
  const I = { col: new Map(EX.nodes.flatMap(n => (n.members || []).map(c => [c.id, { c, e: n }]))) };
  assert.deepEqual(parseColumn('customer_id bigint FK customer.id', I), { label: 'customer_id', props: { dataType: 'bigint', foreignKey: true, references: 'er-customer.id' } });
  assert.deepEqual(parseColumn('note  numeric(10, 2)  null uk', I), { label: 'note', props: { dataType: 'numeric(10, 2)', nullable: true, unique: true } });
  assert.deepEqual(parseColumn('ref FK er-book.id PK', I), { label: 'ref', props: { foreignKey: true, references: 'er-book.id', primaryKey: true } }, 'by id; no type');
  assert.deepEqual(parseColumn('x int FK', I), { label: 'x', props: { dataType: 'int', foreignKey: true } }, 'FK alone (fk-flag then warns)');
  // a comparison inside paired parentheses is text, not a bracket; a bracket closed by another kind does not pair (audit 59)
  assert.deepEqual(parseColumn('amount int CHECK (amount > 0)', I), { label: 'amount', props: { dataType: 'int CHECK (amount > 0)' } });
  assert.deepEqual(parseColumn('qty int CHECK (qty >= 1)', I), { label: 'qty', props: { dataType: 'int CHECK (qty >= 1)' } });
  assert.deepEqual(parseColumn('price numeric(10,2) CHECK (price < 1000) NULL', I), { label: 'price', props: { dataType: 'numeric(10,2) CHECK (price < 1000)', nullable: true } });
  assert.deepEqual(parseColumn('m map<string, list<int>> NULL', I), { label: 'm', props: { dataType: 'map<string, list<int>>', nullable: true } });
  for (const bad of ['x numeric(10]', 'x map<int', 'x int >', 'y list<int)>']) assert.match(parseColumn(bad, I).error, /its brackets do not pair/, bad);
  assert.deepEqual(parseColumn('x int FK NOT NULL', I), { label: 'x', props: { dataType: 'int', foreignKey: true } }, 'audit 16: FK with no target, then NOT NULL: NOT is no target');
  assert.deepEqual(parseColumn('id', I), { label: 'id', props: {} });
  for (const [t, why] of [['', 'it is empty'], ['id int PK pk', 'PK is written twice'], ['id int PK extra', '"extra" is left over: write name type [PK] [FK table.column] [UK] [NULL]'], ['x int FK customer.nope', 'FK customer.nope names no column (table.column)'],
    ['a numeric(10 PK', 'its brackets do not pair'], ['a int) PK', 'its brackets do not pair'], ['"" int', 'it is empty']])
    assert.deepEqual(parseColumn(t, I), { error: `"${t}" is not a column: ${why}` }, t);
  assert.deepEqual(parseColumn('t timestamp with time zone NULL', I), { label: 't', props: { dataType: 'timestamp with time zone', nullable: true } }, 'a type of several words');
  assert.deepEqual(parseColumn('"unit price" numeric(10, 2)', I), { label: 'unit price', props: { dataType: 'numeric(10, 2)' } }, 'a name with a space, in quotes');
  for (const t of ['id bigint PK', 'customer_id bigint FK customer.id', 'order_id bigint PK FK order.id', 'note text UK NULL', 'x FK', 'amount double precision NULL', '"unit price" numeric(10, 2)'])
    assert.equal(printColumn(parseColumn(t, I), I), t, t);
  assert.equal(printColumn(col(EX, 'er-order_line.order_id'), { col: I.col }), 'order_id bigint PK FK order.id');
  // the panel asks owners (null: no Owner field) with the live model just before it prints the rows: a fresh copy, read nowhere else
  const live = structuredClone(EX); assert.equal(T.owners(live, by(live, 'er-order')), null);
  assert.equal(T.member.print(col(live, 'er-order.customer_id')), 'customer_id bigint FK customer.id', 'the panel\'s print, from the model the panel read');
  // a renamed table: labels first, so a row sent back unchanged keeps its reference; labels two tables share: the id printed
  const ren = { schemaVersion: 2, nodes: [{ id: 'order', type: 'er.Entity', label: 'purchase', members: [C('order.id', 'id', { primaryKey: true })] }, { id: 'order-2', type: 'er.Entity', label: 'order', members: [C('order-2.id', 'id', { primaryKey: true })] },
    { id: 'line', type: 'er.Entity', label: 'line', members: [C('line.oid', 'oid', { dataType: 'bigint', foreignKey: true, references: 'order-2.id' })] }], edges: [], views: [] };
  T.owners(ren, ren.nodes[2]); const row = T.member.print(ren.nodes[2].members[0]);
  assert.equal(row, 'oid bigint FK order.id'); assert.equal(T.edits.member(ren, null, 'line', 'line.oid', row.replace('oid', 'order_id'))[1].value.references, 'order-2.id');
  ren.nodes[0].label = 'order'; T.owners(ren, ren.nodes[2]);
  assert.equal(T.member.print(ren.nodes[2].members[0]), 'oid bigint FK order-2.id', 'two tables labelled order: the id');
  assert.equal(T.member.print(C('loose', 'x', { references: 'er-customer.id' })), 'x FK er-customer.id', 'a column never read: the id it references');
});

test('edits.member (§7.1): a new row adds a column with its id from the entity\'s; a row edited sets its name and props, keeping props the syntax does not write; a bad row is said', () => {
  const M = T.edits.member;
  assert.deepEqual(M(EX, V, 'er-book', null, 'price numeric(10,2) NULL'), [{ op: 'add', element: { id: 'er-book.price', type: 'er.Column', label: 'price', props: { dataType: 'numeric(10,2)', nullable: true } }, owner: 'er-book' }]);
  assert.equal(M(EX, V, 'er-book', null, 'title text')[0].element.id, 'er-book.title-2', 'the next free id');
  assert.deepEqual(M(EX, V, 'er-book', null, 'x int FK nowhere.id'), { error: '"x int FK nowhere.id" is not a column: FK nowhere.id names no column (table.column)' });
  const m = structuredClone(EX); col(m, 'er-book.isbn').props.comment = 'ISBN-13';
  const cmds = M(m, V, 'er-book', 'er-book.isbn', 'isbn13 char(13) UK');
  assert.deepEqual(cmds, [{ op: 'set', id: 'er-book.isbn', path: 'label', value: 'isbn13' }, { op: 'set', id: 'er-book.isbn', path: 'props', value: { comment: 'ISBN-13', dataType: 'char(13)', unique: true } }]);
  assert.deepEqual(validate(apply(m, cmds)), []);
  const n = apply(EX, M(EX, V, 'er-author', null, 'born date NULL')); assert.equal(layout(n, VID).byId['er-author'].sections[1].rows.length, 2, 'drawn: the entity grows');
  assert.equal(M(EX, V, 'er-customer-orders', null, 'x int'), null, 'not an entity: the default');
  // audit 12: a name holding "->" (a JSON path) gives an id free of it, which apply() takes
  const js = M(EX, V, 'er-book', null, '"payload->>type" text');
  assert.equal(js[0].element.id, 'er-book.payload-type'); assert.match(JSON.stringify(apply(EX, js)), /"id":"er-book\.payload-type"/);
});

test('connect (§7.1): a relationship between two tables is the default with the palette\'s 1 to 0..*, non-identifying; a relationship from or to a comment is refused; a comment link is the default', () => {
  const m = structuredClone(EX); m.nodes.push({ id: 'note', type: 'uml.Comment', label: 'n' });
  assert.equal(T.edits.connect(m, V, 'er-author', 'er-payment', null, T.lines[0]), null);
  assert.equal(T.edits.connect(m, V, 'er-author', 'er-author', null, T.lines[0]), null, 'a self-reference');
  assert.deepEqual(T.edits.connect(m, V, 'note', 'er-payment', null, T.lines[0]), { error: 'A relationship joins two tables' });
  assert.deepEqual(T.edits.connect(m, V, 'er-author', 'note', null, T.lines[0]), { error: 'A relationship joins two tables' });
  assert.equal(T.edits.connect(m, V, 'note', 'er-payment', null, T.lines[1]), null);
  // what the default then adds draws and says what it lacks: no column of payment references author
  const n = apply(EX, [{ op: 'add', element: { id: 'r1', type: 'er.Relationship', from: 'er-author', to: 'er-payment', props: structuredClone(T.lines[0].props) }, view: VID }]);
  assert.deepEqual(validate(n).map(p => [p.level, p.rule]), [['warning', 'relationship-fk']]);
  assert.deepEqual(layout(n, VID).edges.find(e => e.id === 'r1').end, { from: 'cf-one', to: 'cf-zero-many', dashed: true, labels: { from: { mult: undefined }, to: { mult: undefined } } });
});

test('declared references (§3): deleting a column drops it from every column that referenced it; deleting a table takes its relationships', () => {
  const m = apply(EX, [{ op: 'delete', id: 'er-customer.id' }]);
  assert.equal(col(m, 'er-order.customer_id').props.references, undefined); assert.equal(col(m, 'er-customer.referred_by').props.references, undefined);
  assert.deepEqual([...new Set(erProblems(m).map(p => p.rule))].sort(), ['fk-flag', 'pk-exists', 'relationship-fk']);
  const n = apply(EX, [{ op: 'delete', id: 'er-book' }]);
  assert.deepEqual(n.edges.map(e => e.id).filter(id => id.startsWith('er-book')), []);
});

// ---- §7.1: validators, each with a passing and a failing case: [rule, level, break, the ids it names]
const BREAKS = [
  ['pk-exists', 'warning', m => { delete col(m, 'er-payment.id').props.primaryKey; return ['er-payment']; }],
  ['column-names', 'error', m => { col(m, 'er-book.title').label = 'isbn'; return ['er-book', 'er-book.isbn', 'er-book.title']; }],
  ['fk-target', 'error', m => { by(m, 'er-book').members.push(C('er-book.x', 'x', { foreignKey: true, references: 'er-gone' })); return ['er-book.x']; }],
  ['fk-target', 'warning', m => { by(m, 'er-author').members.push(C('er-author.x', 'x', { foreignKey: true, references: 'er-book.title' })); return ['er-author.x', 'er-book.title']; }],
  ['fk-flag', 'warning', m => { delete col(m, 'er-order.customer_id').props.foreignKey; return ['er-order.customer_id']; }],
  ['fk-flag', 'warning', m => { col(m, 'er-book.title').props.foreignKey = true; return ['er-book.title']; }],
  ['relationship-fk', 'warning', m => { m.edges.push(R('r', 'er-author', 'er-payment', '1', '0..*')); return ['r', 'er-author', 'er-payment']; }],
  ['identifying-key', 'error', m => { edge(m, 'er-order-payment').props.identifying = true; return ['er-order-payment', 'er-payment', 'er-payment.order_id']; }],
  ['identifying-parent', 'error', m => { edge(m, 'er-order-lines').props.ends.from.multiplicity = '0..1'; return ['er-order-lines', 'er-order']; }],
  ['relationship-ends', 'error', m => { edge(m, 'er-book-lines').props.ends.to.multiplicity = 'many'; return ['er-book-lines']; }],
  ['relationship-ends', 'error', m => { delete edge(m, 'er-book-lines').props.ends; return ['er-book-lines']; }, 2], // both ends
  ['relationship-ends', 'warning', m => { edge(m, 'er-book-lines').props.ends.to.multiplicity = '2..5'; return ['er-book-lines']; }],
  ['relationship-tables', 'error', m => { m.nodes.push({ id: 'note', type: 'uml.Comment', label: 'Money in cents' }); m.edges.push(R('r', 'note', 'er-payment', '1', '0..*')); return ['r', 'note']; }],
  ['notation', 'warning', m => { m.views[0].notation = 'IDEF1X'; return ['er-schema']; }],
];
test('validators (§7.1): the example breaks none; each rule fails on a model that breaks it, naming its rule and its elements, at its level, through validate() too', () => {
  assert.deepEqual(erProblems(EX), []); assert.deepEqual(T.validate(EX, V), []);
  const hit = new Set();
  for (const [rule, level, broke, k = 1] of BREAKS) {
    const m = structuredClone(EX), ids = broke(m), got = erProblems(m), tag = `${rule} ${level}`;
    assert.deepEqual(got.map(p => [p.rule, p.level]), Array(k).fill([rule, level]), `${tag}: ${JSON.stringify(got)}`);
    const [p] = got; hit.add(rule);
    assert.match(p.message, new RegExp('^' + rule + ': '), tag);
    assert.deepEqual([...p.ids].sort(), [...ids].sort(), tag);
    assert.ok(validate(m).some(x => x.rule === rule && x.path === p.path), `${tag}: in validate()`);
  }
  assert.deepEqual([...hit].sort(), Object.keys(ER_RULES).sort(), 'every rule has a failing case');
  const msg = m => erProblems(m).map(p => p.message);
  const two = structuredClone(EX); col(two, 'er-book.title').label = 'isbn';
  assert.deepEqual(msg(two), ['column-names: "book" has two columns named "isbn" (er-book.isbn, er-book.title)']);
  const idp = structuredClone(EX); edge(idp, 'er-order-lines').props.ends.from.multiplicity = '0..1';
  assert.deepEqual(msg(idp), ['identifying-parent: er-order-lines is identifying, so its parent end at "order" is 1, not "0..1"']);
  const idk = structuredClone(EX); edge(idk, 'er-order-payment').props.identifying = true;
  assert.deepEqual(msg(idk), ['identifying-key: er-order-payment is identifying, but order_id of "payment" is not in its primary key']);
  // the cases that pass: a key referenced through a unique column; a self-reference; a nullable foreign key; 1..1 at the parent;
  // a comment's link to a table; the notation idef1x
  const ok = withView(EX, { notation: 'idef1x' }); ok.nodes.push({ id: 'note', type: 'uml.Comment', label: 'Money in cents' }); ok.edges.push({ id: 'about', type: 'uml.CommentLink', from: 'note', to: 'er-payment' }); by(ok, 'er-order').members.push(C('er-order.isbn', 'isbn', { dataType: 'char(13)', foreignKey: true, references: 'er-book.isbn', nullable: true }));
  ok.edges.push(R('r', 'er-book', 'er-order', '0..1', '0..*'));
  assert.deepEqual(erProblems(ok), []);
});

test('save and reopen (DoD 6): a 30-step session undoes and redoes to byte-identical models, and reopening its saved JSON midway ends where the session does', () => {
  const steps = [];
  for (let i = 0; i < 5; i++) { const t = `t${i}`;
    steps.push(() => [{ op: 'add', element: { id: t, type: 'er.Entity', label: `table${i}` }, view: VID }], m => T.edits.member(m, V, t, null, 'id bigint PK'), m => T.edits.member(m, V, t, null, 'customer_id bigint FK customer.id'),
      () => [{ op: 'add', element: { id: `r${i}`, type: 'er.Relationship', from: 'er-customer', to: t, props: structuredClone(T.lines[0].props) }, view: VID }],
      [() => [{ op: 'set', id: `r${i}`, path: ['props', 'ends', 'to', 'multiplicity'], value: '0..1' }], () => [{ op: 'set', view: VID, path: 'notation', value: i % 2 ? 'crowsfoot' : 'idef1x' }], () => [{ op: 'set', id: `r${i}`, path: 'label', value: `has ${i}` }]][i % 3],
      [() => [{ op: 'hide', id: t, view: VID }], () => [{ op: 'delete', id: `${t}.customer_id` }], m => T.edits.member(m, V, t, `${t}.id`, 'id bigint PK UK')][i % 3]); }
  assert.equal(steps.length, 30);
  const h = history(EX), seen = [JSON.stringify(h.model)], cmds = [];
  for (const s of steps) { const c = s(h.model); cmds.push(c); h.push(apply(h.model, c)); seen.push(JSON.stringify(h.model)); assert.deepEqual(validate(h.model).filter(p => p.level === 'error'), [], `step ${seen.length - 1}`); }
  for (let i = 29; i >= 0; i--) assert.equal(JSON.stringify(h.undo()), seen[i], `undo to ${i}`);
  for (let i = 1; i <= 30; i++) assert.equal(JSON.stringify(h.redo()), seen[i], `redo to ${i}`);
  const reopened = cmds.slice(15).reduce((m, c) => apply(m, c), JSON.parse(seen[15]));
  assert.equal(JSON.stringify(reopened), seen[30]);
  const memos = {}, draw = (m, o) => unid(mapContext(m, o).buildView(VID).markup);
  let session; for (let i = 1; i <= 30; i++) session = draw(JSON.parse(seen[i]), { memos });
  assert.ok(memos[VID].runs > 1);
  assert.equal(session, draw(reopened));
  assert.equal(describe(reopened, VID), describe(JSON.parse(seen[30]), VID));
});

// §10, §11: 50 entities and 60 relationships, each child referencing its parent by a column (identifying where it is in the key),
// the four multiplicities in turn
const STRESS = (() => {
  const nodes = [], edges = [], M = ['0..*', '1..*', '0..1', '1'];
  for (let k = 0; k < 50; k++) nodes.push({ id: `e${k}`, type: 'er.Entity', label: `table_${k}`, members: [C(`e${k}.id`, 'id', { dataType: 'bigint', primaryKey: true }), C(`e${k}.name`, 'name', { dataType: 'varchar(80)' })] });
  for (let i = 0; i < 60; i++) { const child = 1 + (i % 49), parent = (i * 7) % child, key = i % 3 === 0;
    nodes[child].members.push(C(`e${child}.fk${i}`, `fk_${i}`, { dataType: 'bigint', foreignKey: true, references: `e${parent}.id`, ...(key ? { primaryKey: true } : {}) }));
    edges.push(R(`r${i}`, `e${parent}`, `e${child}`, '1', M[i % 4], { identifying: key })); edges[i].label = `has ${i}`; }
  return { schemaVersion: 2, nodes, edges, views: [{ id: 'all', diagram: 'er', nodeIds: nodes.map(n => n.id) }] };
})();
test('P1 (§11): on 50 entities and 60 relationships, a full layout and markup, a column\'s type set (no other entity moves) and a column added (its entity grows), laid out and drawn under CI\'s 1 s, the 100 ms target printed; a notation switch lays nothing out (CPU, best of seven after a warm-up) (timed)', () => {
  assert.equal(STRESS.nodes.length, 50); assert.equal(STRESS.edges.length, 60); assert.deepEqual(validate(STRESS), []);
  assert.deepEqual(check(STRESS, 'all').filter(p => p.level === 'error'), []);
  const timed = f => { const c = process.cpuUsage(); f(); const u = process.cpuUsage(c); return (u.user + u.system) / 1000; };
  const memos = {}, draw = m => mapContext(m, { memos }).buildView('all');
  draw(STRESS);
  const runs = [0, 1, 2, 3, 4, 5, 6].map(k => ({ full: timed(() => mapContext(STRESS).buildView('all')),
    type: timed(() => draw(apply(STRESS, [{ op: 'set', id: 'e7.name', path: 'props.dataType', value: `text${k}` }]))),
    added: timed(() => draw(apply(STRESS, [{ op: 'add', element: C(`e9.c${k}`, `c_${k}`, { dataType: 'int' }), owner: 'e9' }]))) }));
  const best = k => Math.min(...runs.map(r => r[k]));
  for (const k of ['full', 'type', 'added']) assert.ok(best(k) < 1000, `${k} ${best(k)} ms`);
  draw(STRESS); const before = memos.all.runs;
  const at = g => Object.fromEntries(g.nodes.map(n => [n.id, [n.x, n.y, n.w, n.h]])), a = at(layout(STRESS, 'all')), b = at(layout(apply(STRESS, [{ op: 'set', id: 'e7.name', path: 'props.dataType', value: 'text0' }]), 'all'));
  assert.deepEqual(Object.keys(a).filter(id => id !== 'e7' && String(a[id]) !== String(b[id])), [], 'a column\'s type set: no other entity moves');
  const sw = timed(() => draw(apply(STRESS, [{ op: 'set', view: 'all', path: 'notation', value: 'idef1x' }])));
  assert.equal(memos.all.runs, before, 'the switch repaints'); assert.ok(sw < 1000);
  console.log(`# P1 target 100 ms: a column's type ${best('type').toFixed(1)} ms, a column added ${best('added').toFixed(1)} ms, the notation switched ${sw.toFixed(1)} ms; full layout and markup ${best('full').toFixed(1)} ms`);
});

test('audit 1: a row keeps its FK target, names with quotes or brackets round-trip, a cut row is in the accessible name', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'orders', type: 'er.Entity', label: 'old orders', members: [C('orders.id', 'id', { primaryKey: true })] },
    { id: 'orders-2', type: 'er.Entity', label: 'orders', members: [C('orders-2.id', 'id', { primaryKey: true })] },
    { id: 'line', type: 'er.Entity', label: 'line', members: [C('line.order', 'order_id', { dataType: 'int', foreignKey: true, references: 'orders.id' })] }],
  edges: [], views: [{ id: 'v', diagram: 'er', nodeIds: ['orders', 'orders-2', 'line'] }] };
  ER_TYPE.owners(m); const row = ER_TYPE.member.print(m.nodes[2].members[0]);
  assert.equal(row, 'order_id int FK orders.id');
  assert.equal(erMember(m, m.views[0], 'line', 'line.order', row + ' NULL')[1].value.references, 'orders.id', 'NULL added: the FK still names orders.id');
  for (const label of ['size(cm', 'size)', 'note>', '"quoted"', 'a "b" c', 'back\\slash x', 'my col']) {
    const t = { schemaVersion: 2, nodes: [{ id: 't', type: 'er.Entity', label: 't', members: [C('t.c', label, { dataType: 'int' })] }], edges: [], views: [] };
    const r = erMember(t, null, 't', 't.c', printColumn(t.nodes[0].members[0]));
    assert.deepEqual([r[0].value, r[1].value], [label, { dataType: 'int' }], label);
  }
  const long = 'shipping_instructions_for_the_courier_and_the_warehouse_team';
  const w = { schemaVersion: 2, nodes: [{ id: 'o', type: 'er.Entity', label: 'orders', members: [C('o.id', 'id', { primaryKey: true, dataType: 'bigint' }), C('o.n', long, { dataType: 'text' })] }], edges: [], views: [{ id: 'v', diagram: 'er', nodeIds: ['o'] }] };
  assert.equal(layout(w, 'v').byId.o.aria, `Table orders, key id, 2 columns: id bigint PK; ${long} text`);
});

test('audit 2: an FK to a column whose id holds a space, and a column with no label, print rows that save back unchanged', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'orders', type: 'er.Entity', label: 'orders', members: [C('orders.order no', 'order no', { dataType: 'int', primaryKey: true })] },
    { id: 'lines', type: 'er.Entity', label: 'lines', members: [C('lines.ref', 'ref', { dataType: 'int', foreignKey: true, references: 'orders.order no' })] }], edges: [], views: [] };
  const row = (ER_TYPE.owners(m), printColumn(m.nodes[1].members[0]));
  assert.equal(row, 'ref int FK "orders.order no"');
  assert.equal(erMember(m, null, 'lines', 'lines.ref', row + ' UK')[1].value.references, 'orders.order no');
  const t = { schemaVersion: 2, nodes: [{ id: 't', type: 'er.Entity', label: 't', members: [{ id: 't.qty', type: 'er.Column', props: { dataType: 'integer', primaryKey: true } }] }], edges: [], views: [] };
  assert.equal(printColumn(t.nodes[0].members[0]), 't.qty integer PK');
  t.nodes[0].members[0].label = '';
  // a column labelled "" prints as one with no label, by its id, as the table draws it (audit 35); an empty name typed is reported
  assert.equal(printColumn(t.nodes[0].members[0]), 't.qty integer PK');
  assert.ok(erMember(t, null, 't', 't.qty', '"" integer PK').error, 'an empty name is reported, not replaced by the type');
});

test('audit 4: an FK to a column whose id is a flag word prints it quoted, so the row saves back with its reference', () => {
  for (const id of ['PK', 'fk', 'null', 'UK']) {
    const c = C('o.c', 'customer_id', { dataType: 'bigint', foreignKey: true, references: id });
    const m = { schemaVersion: 2, nodes: [{ id: 'u', type: 'er.Entity', label: 'user accounts', members: [C(id, 'id', { primaryKey: true })] }, { id: 'o', type: 'er.Entity', label: 'orders', members: [c] }], edges: [], views: [] };
    const row = (ER_TYPE.owners(m), printColumn(c));
    assert.equal(row, `customer_id bigint FK "${id}"`);
    assert.deepEqual(erMember(m, null, 'o', 'o.c', row)[1].value, c.props, id);
  }
});

test('an identifying relationship written inline in a view makes its child dependent, as one of the model does (audit 14)', () => {
  const nodes = [{ id: 'o', type: 'er.Entity', label: 'Order', members: [C('o.id', 'id', { primaryKey: true })] },
    { id: 'l', type: 'er.Entity', label: 'Line', members: [C('l.o', 'order_id', { primaryKey: true, foreignKey: true, references: 'o.id' })] }];
  const r = R('r', 'o', 'l', '1', '1..*', { identifying: true });
  const m = { schemaVersion: 2, nodes, edges: [], views: [{ id: 'v', diagram: 'er', notation: 'idef1x', nodeIds: ['o', 'l'], edges: [r] }] };
  assert.deepEqual(layout(m, 'v').nodes.map(n => [n.id, !!n.dep]), [['o', false], ['l', true]]);
  assert.deepEqual(validate(m), []);
});

test('audit 15: a row\'s NOT NULL is not nullable (no NOT in the type); an inline relationship has its PDF text', () => {
  assert.deepEqual(parseColumn('name varchar(20) NOT NULL', { col: new Map() }), { label: 'name', props: { dataType: 'varchar(20)' } });
  assert.match(parseColumn('name text NOT NULL NULL', { col: new Map() }).error, /NULL is written twice/);
  const ends = { ends: { from: { multiplicity: '1' }, to: { multiplicity: '0..*' } } };
  const m = { schemaVersion: 2, nodes: [{ id: 'a', type: 'er.Entity', label: 'a' }, { id: 'b', type: 'er.Entity', label: 'b' }], edges: [],
    views: [{ id: 'v', diagram: 'er', nodeIds: ['a', 'b'], edges: [{ id: 'r2', type: 'er.Relationship', from: 'a', to: 'b', props: ends }] }] };
  assert.equal(T.text(m, m.views[0], 'r2'), '1 to 0..*, non-identifying');
});

test('audit 17: the PDF\'s Lines table lists a self-reference, as er.md says', () => {
  const m = JSON.parse(readFileSync(new URL('../examples/bookshop-schema.json', import.meta.url))), vid = 'er-schema';
  const ctx = mapContext(m), [, lines] = tablesOf(ctx, ctx.V[vid], { nodes: [], edges: layout(m, vid).edges }), cells = r => [...r.matchAll(/<td>(.*?)<\/td>/g)].map(x => x[1]);
  const rows = lines.rows.map(r => cells(r).slice(0, 2).map(c => c.replace(/<[^>]*>/g, '')));
  assert.ok(rows.some(([a, b]) => a === 'customer → customer' && b === 'referred: 0..1 to 0..*, non-identifying'), rows.join('\n'));
  const doc = readFileSync(new URL('../docs/diagrams/conformance/er.md', import.meta.url), 'utf8');
  assert.ok(doc.includes('a self-reference is listed too') && doc.includes('`customer -> customer referred: 0..1 to 0..*, non-identifying`'));
  assert.match(readFileSync(new URL('../docs/diagrams/conformance/uml-information-flow.md', import.meta.url), 'utf8'), /the PDF's lines table lists it/); // the same for a flow to itself
});

test('audit 19: a column is deleted from the panel\'s Members row, as er.md and editing.md say; only the notation switch is a host\'s', () => {
  const m = JSON.parse(readFileSync(new URL('../examples/bookshop-schema.json', import.meta.url))), t = m.nodes.find(n => n.id === 'er-customer');
  assert.ok(T.member.holds(t), 'a table has Members rows, each with its ✕ (src/canvas/edit.js)');
  assert.equal((T.edits || {}).remove, undefined, 'no remove hook: the ✕ sends a plain delete');
  const after = apply(m, [{ op: 'delete', id: 'er-customer.id' }]), cols = id => after.nodes.flatMap(n => n.members || []).find(c => c.id === id);
  assert.equal(cols('er-customer.id'), undefined);
  assert.equal(cols('er-order.customer_id').props.references, undefined, 'a column that referenced it loses references');
  const doc = readFileSync(new URL('../docs/diagrams/conformance/er.md', import.meta.url), 'utf8').replace(/\s+/g, ' '), ed = readFileSync(new URL('../docs/editing.md', import.meta.url), 'utf8');
  assert.ok(!/no canvas gesture[^.]*deleting a column/.test(doc) && doc.includes('A column is deleted with the ✕ on its Members row in the properties panel'), 'er.md');
  assert.ok(!ed.includes('| a column deleted, the notation switched |') && ed.includes('| | a column deleted | the ✕ on its Members row in the properties panel |'), 'editing.md');
});

// audit 23: a line break the author typed (a Mermaid <br>) in a table's name, a column's name, a C4 boundary's title or a
// deployment node box's title is a line each, as the DFD, flowchart and C4 cards and the UML frames draw one; never one <text>
// holding the break, which SVG draws as a space. The header grows for the lines; nothing is in the way
test('a line break in a table, a column, a C4 boundary or a deployment node title is drawn as a new line (audit 23)', async () => {
  await import('../src/c4/views.js');
  const texts = s => [...s.matchAll(/<(text|tspan)(?:[^>"]|"[^"]*")*>([^<]*)<\/\1>/g)].map(x => x[2]);
  const ms = {
    er: [{ nodes: [{ id: 'a', type: 'er.Entity', label: 'Order\nline', members: [C('a.id', 'line\nnumber', { primaryKey: true, dataType: 'int' }), C('a.q', 'qty', { dataType: 'int' })] }], edges: [], views: [{ id: 'v', diagram: 'er', nodeIds: ['a'] }] },
      ['Order', 'line', 'number', 'qty']],
    boundary: [{ nodes: [{ id: 's', type: 'c4.SoftwareSystem', label: 'Online\nbookshop', props: { description: 'd' } }, { id: 'c', type: 'c4.Container', parent: 's', label: 'API', props: { technology: 'Go', description: 'd' } }], edges: [], views: [{ id: 'v', diagram: 'c4.container', subject: 's', title: 'T', nodeIds: ['s', 'c'] }] },
      ['Online', 'bookshop [Software System]']],
    node: [{ nodes: [{ id: 'n', type: 'c4.DeploymentNode', label: 'Web\nserver', props: { technology: 'Ubuntu' } }, { id: 's', type: 'c4.SoftwareSystem', label: 'S' }, { id: 'c', type: 'c4.Container', parent: 's', label: 'API', props: { technology: 'Go' } }, { id: 'i', type: 'c4.ContainerInstance', parent: 'n', props: { container: 'c' } }], edges: [], views: [{ id: 'v', diagram: 'c4.deployment', title: 'T', nodeIds: ['n', 'i'] }] },
      ['Web', 'server', '[Deployment Node: Ubuntu]']],
  };
  for (const [k, [m, want]] of Object.entries(ms)) {
    m.schemaVersion = 2; const g = layout(m, 'v'), t = texts(svgOf(g));
    assert.deepEqual(t.filter(x => /[\r\n]/.test(x)), [], `${k}: no text holds a break`);
    want.forEach(w => assert.ok(t.includes(w), `${k}: "${w}" on a line of its own (${t.join(' | ')})`));
    assert.deepEqual(check(m, 'v').map(x => x.message), [], `${k}: nothing in the way`);
    const one = JSON.parse(JSON.stringify(m).replaceAll('\\n', ' ')), g1 = layout(one, 'v'); // the same model without its breaks
    if (k === 'er') assert.equal(g.byId.a.h, g1.byId.a.h + 16 + 15, 'the table: its header a line taller, the column\'s row a line taller');
    else g.families.forEach(f => assert.equal(f.head, (g1.families.find(x => x.id === f.id).head || 0) + 16, `${k}: the box's header a line taller`));
  }
});

// audit 23: a comment link's label the ER and information flow views draw is in its accessible name and describe(), as the
// data flow type says it ("Comment link see runbook from Busy at noon to 1 Take"): what is drawn is said
test('a comment link\'s drawn label is in its accessible name and describe(), in the ER and information flow views (audit 23)', async () => {
  await import('../src/uml/information.js'); await import('../src/dfd/dfd.js');
  const ms = {
    er: [{ nodes: [{ id: 'a', type: 'er.Entity', label: 'Orders', members: [C('a.id', 'id', { primaryKey: true })] }, { id: 'n', type: 'uml.Comment', label: 'Archived nightly' }], edges: [{ id: 'cl', type: 'uml.CommentLink', from: 'n', to: 'a', label: 'see runbook' }], views: [{ id: 'v', diagram: 'er', nodeIds: ['a', 'n'] }] }, 'Comment link see runbook from Archived nightly to Orders'],
    info: [{ nodes: [{ id: 'a', type: 'uml.Class', label: 'Shop' }, { id: 'n', type: 'uml.Comment', label: 'Busy at noon' }], edges: [{ id: 'cl', type: 'uml.CommentLink', from: 'n', to: 'a', label: 'see runbook' }], views: [{ id: 'v', diagram: 'uml.information-flow', nodeIds: ['a', 'n'] }] }, 'Comment link see runbook from Busy at noon to Shop'],
    dfd: [{ nodes: [{ id: 'p', type: 'dfd.Process', label: 'Take', props: { number: '1' } }, { id: 'n', type: 'uml.Comment', label: 'Busy at noon' }], edges: [{ id: 'cl', type: 'uml.CommentLink', from: 'n', to: 'p', label: 'see runbook' }], views: [{ id: 'v', diagram: 'dfd', nodeIds: ['p', 'n'] }] }, 'Comment link see runbook from Busy at noon to 1 Take'],
  };
  for (const [k, [m, want]] of Object.entries(ms)) {
    m.schemaVersion = 2; const g = layout(m, 'v');
    assert.match(svgOf(g), /see runbook<\/text>/, `${k}: the label is drawn`);
    assert.equal(g.edges.find(e => e.id === 'cl').aria, want, `${k}: its accessible name`);
    assert.ok(describe(m, 'v').split('\n').includes(want + '.'), `${k}: describe()`);
    const bare = structuredClone(m); delete bare.edges[0].label; // with none: as before
    assert.equal(layout(bare, 'v').edges[0].aria, want.replace('see runbook ', ''), `${k}: a link with no label`);
  }
});

test('audit 25: a node of another kind in an er view is drawn and named as itself ("Class Customer"), not as a table with no key', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 't', type: 'er.Entity', label: 'order', members: [{ id: 't.id', type: 'er.Column', label: 'id', props: { primaryKey: true } }] },
    { id: 'c', type: 'uml.Class', label: 'Customer' }], edges: [], views: [{ id: 'er', diagram: 'er', title: 'ER', nodeIds: ['t', 'c'] }] };
  const g = layout(m, 'er');
  assert.deepEqual([g.byId.c.shape, g.byId.c.aria], ['classifier', 'Class Customer']);
  assert.deepEqual([g.byId.t.shape, g.byId.t.aria], ['entity', 'Table order, key id, 1 column: id PK']);
  assert.match(describe(m, 'er'), /^Class Customer\.$/m);
  assert.ok(!/no key/.test(svgOf(g)), 'no table words for it');
});

test('audit 27: a node with no type, drawn and named as a table, is a table to the rules, L, the Members row, the PDF and the key', () => {
  const m = { schemaVersion: 2, nodes: [
    { id: 'customer', label: 'customer', members: [{ id: 'customer.id', type: 'er.Column', label: 'id', props: { dataType: 'int', primaryKey: true } }] },
    { id: 'orders', type: 'er.Entity', label: 'orders', members: [{ id: 'orders.id', type: 'er.Column', label: 'id', props: { dataType: 'int', primaryKey: true } }, { id: 'orders.cid', type: 'er.Column', label: 'customer_id', props: { dataType: 'int', foreignKey: true, references: 'customer.id' } }] },
    { id: 'gone-key', label: 'gone key' }, { id: 'cls', type: 'uml.Class', label: 'Cls' }, { id: 'elsewhere', label: 'elsewhere' }],
  edges: [{ id: 'places', type: 'er.Relationship', from: 'customer', to: 'orders', label: 'places', props: { identifying: false, ends: { from: { multiplicity: '1' }, to: { multiplicity: '0..*' } } } },
    { id: 'dep', type: 'uml.Dependency', from: 'orders', to: 'customer' }],
  views: [{ id: 'v', diagram: 'er', nodeIds: ['customer', 'orders', 'gone-key'] }, { id: 'c', diagram: 'uml.class', nodeIds: ['elsewhere'] }] };
  const g = layout(m, 'v');
  assert.equal(g.byId.customer.shape, 'entity');
  // its column is a column of a table, its relationship joins two tables; one shown with no key is warned as any table is; one
  // only another view shows is not this type's
  assert.deepEqual(validate(m).filter(p => /^(fk-|relationship-|pk-)/.test(p.rule ?? '')).map(p => p.message), ['pk-exists: "gone key" has no primary key column']);
  assert.equal(T.edits.connect(m, m.views[0], 'customer', 'orders', null, { type: 'er.Relationship' }), null, 'L joins it');
  assert.deepEqual(T.edits.connect(m, m.views[0], 'cls', 'orders', null, { type: 'er.Relationship' }), { error: 'A relationship joins two tables' }, 'another kind is still refused');
  assert.deepEqual(T.edits.member(m, m.views[0], 'customer', null, 'email text'), [{ op: 'add', element: { id: 'customer.email', type: 'er.Column', label: 'email', props: { dataType: 'text' } }, owner: 'customer' }]);
  assert.equal(T.member.holds(m.nodes[0]), true);
  const ctx = mapContext(m), [els] = tablesOf(ctx, ctx.V.v, { nodes: g.nodes, edges: g.edges });
  const row = els.rows.map(r => [...r.matchAll(/<td>(.*?)<\/td>/g)].map(x => x[1].replace(/<[^>]+>/g, ''))).find(c => c[0] === 'customer');
  assert.deepEqual(row, ['customer', 'Table', 'id int PK'], 'the PDF calls it a table, with its columns');
  // the key names the plain look of a listed line of another kind (round 26's), never leaving it to pass for Identifying
  const m2 = withView(m, { edges: ['places', 'dep'] }), key = layout(m2, 'v').legend.map(s => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
  assert.ok(key.includes('Line a kind of line this view does not draw as its own'), key.join(' | '));
  assert.ok(!layout(m, 'v').legend.some(s => />Line</.test(s)), 'none when no such line is drawn');
});

// er-through2-min (audits 21 and 28): three tables, a line from supplier to address laid out down
const ER_WRAP = JSON.parse('{"schemaVersion":2,"nodes":[{"id":"e1","type":"er.Entity","label":"customer","members":[{"id":"e1.c0","type":"er.Column","label":"col_0_long_name_here","props":{"dataType":"timestamp with time zone","primaryKey":true}},{"id":"e1.c1","type":"er.Column","label":"col_1","props":{"dataType":"varchar(255)","primaryKey":false}},{"id":"e1.c2","type":"er.Column","label":"col_2","props":{"dataType":"varchar(255)","primaryKey":false}},{"id":"e1.c3","type":"er.Column","label":"col_3_long_name_here","props":{"dataType":"timestamp with time zone","primaryKey":false}}]},{"id":"e8","type":"er.Entity","label":"address","members":[{"id":"e8.c0","type":"er.Column","label":"col_0_long_name_here","props":{"dataType":"varchar(255)","primaryKey":true}},{"id":"e8.c1","type":"er.Column","label":"col_1","props":{"dataType":"numeric(10, 2)","primaryKey":false}},{"id":"e8.c2","type":"er.Column","label":"col_2_long_name_here","props":{"dataType":"varchar(255)","primaryKey":false}},{"id":"e8.c3","type":"er.Column","label":"col_3_long_name_here","props":{"dataType":"int","primaryKey":false}},{"id":"e8.c4","type":"er.Column","label":"col_4","props":{"dataType":"timestamp with time zone","primaryKey":false}},{"id":"e8.c5","type":"er.Column","label":"col_5","props":{"dataType":"numeric(10, 2)","primaryKey":false}}]},{"id":"e11","type":"er.Entity","label":"supplier","members":[{"id":"e11.c0","type":"er.Column","label":"col_0","props":{"dataType":"numeric(10, 2)","primaryKey":true}},{"id":"e11.c1","type":"er.Column","label":"col_1_long_name_here","props":{"dataType":"int","primaryKey":false}},{"id":"e11.c2","type":"er.Column","label":"col_2_long_name_here","props":{"dataType":"int","primaryKey":false}}]}],"edges":[{"id":"r0","type":"er.Relationship","from":"e1","to":"e1","props":{"identifying":true,"ends":{"from":{"multiplicity":"1"},"to":{"multiplicity":"1"}}}},{"id":"r10","type":"er.Relationship","from":"e1","to":"e8","props":{"identifying":true,"ends":{"from":{"multiplicity":"1"},"to":{"multiplicity":"1..*"}}}},{"id":"r14","type":"er.Relationship","from":"e11","to":"e8","props":{"identifying":true,"ends":{"from":{"multiplicity":"1"},"to":{"multiplicity":"1"}}}},{"id":"r16","type":"er.Relationship","from":"e11","to":"e1","label":"has","props":{"identifying":true,"ends":{"from":{"multiplicity":"1"},"to":{"multiplicity":"0..1"}}}}],"views":[{"id":"v","diagram":"er","nodeIds":["e1","e8","e11"],"direction":"down"}]}');
test('audit 28: a line the last resort routed round its own table (er-through2-min laid out down) leaves that table on another side instead, crossing no more', () => {
  const g = layout(ER_WRAP, 'v'), e = g.edges.find(x => x.id === 'r14'), s = g.nodes.find(n => n.id === 'e11');
  const round = ['left', 'above', 'right', 'below'].filter((w, k) => e.pts.some(([x, y]) => [x < s.x, y < s.y, x > s.x + s.w, y > s.y + s.h][k]));
  assert.deepEqual(round.filter(w => w === "left" || w === "above"), [], `r14 runs ${round.join(', ')} of its own source: ${JSON.stringify(e.pts)}`);
  assert.deepEqual(check(ER_WRAP, 'v').map(p => p.message), ['view v: edges customer→address and supplier→address cross'], 'one crossing at most, as before');
});

// audit 33: an entity sized to hold its widest column name cut it with an ellipsis all the same, the name's room (worked out
// by subtraction) 1e-14 short of the name's width: bookshop-schema's customer_id, order_id, quantity, name, author_id
test('audit 33: no column name or type is cut in an entity sized to hold it, under the estimate and under a measurer of float widths', async () => {
  const { measured } = await import('../src/core/text.js');
  const read = f => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8'));
  const cut = (m, v, measure = null) => [...measured(measure, () => svgOf(layout(m, v, { measure }))).matchAll(/class="(?:c-row|er-type)"[^>]*>([^<]*…)</g)].map(x => x[1]);
  const widths = {}, M = (s, px) => { let w = 0; for (const ch of String(s)) w += (widths[ch] ??= 0.45 + ((ch.codePointAt(0) * 2654435761) % 1000) / 4000) * px; return w; };
  for (const f of ['../examples/bookshop-schema.json', 'er-minimal.json', 'er-stress.json']) {
    const m = read(f);
    for (const v of m.views.filter(v => v.diagram === 'er')) {
      assert.deepEqual(cut(m, v.id), [], `${f} ${v.id}, estimated`);
      assert.deepEqual(cut(m, v.id, M), [], `${f} ${v.id}, measured`);
    }
  }
});

// audit 36: erRef split table.column at the first dot only, so a table labelled with a dot (a schema's sales.order) could be
// named only by its column's id, and printColumn printed that id
test('FK table.column names a column whose table label holds a dot, bare or with the table in quotes; ambiguous splits fall back to the id (audit 36)', () => {
  const m = { schemaVersion: 2, nodes: [
    { id: 'so', type: 'er.Entity', label: 'sales.order', members: [C('so.id', 'id', { dataType: 'int', primaryKey: true })] },
    { id: 'ln', type: 'er.Entity', label: 'line', members: [C('ln.id', 'id', { dataType: 'int', primaryKey: true }), C('ln.a.b', 'a.b', { dataType: 'int' })] },
    { id: 'x', type: 'er.Entity', label: 'line.a', members: [C('x.b', 'b', { dataType: 'int' })] }],
    edges: [], views: [{ id: 'v', diagram: 'er', nodeIds: ['so', 'ln', 'x'] }] };
  const I = { col: new Map(m.nodes.flatMap(n => n.members.map(c => [c.id, { c, e: n }]))) };
  for (const t of ['order_id int FK sales.order.id', 'order_id int FK "sales.order".id', 'order_id int FK "sales.order.id"', 'order_id int FK so.id'])
    assert.deepEqual(parseColumn(t, I), { label: 'order_id', props: { dataType: 'int', foreignKey: true, references: 'so.id' } }, t);
  const add = erMember(m, 'v', 'ln', null, 'order_id int FK sales.order.id');
  assert.equal(add[0].element.props.references, 'so.id');
  // the printed row names it by its labels, and reads back to the same id
  assert.equal(printColumn({ ...add[0].element }, I), 'order_id int FK sales.order.id');
  // line.a.b is line's a.b and line.a's b: two columns, so neither label pair is read; each id still is, and is printed
  assert.deepEqual(parseColumn('y int FK line.a.b', I), { error: '"y int FK line.a.b" is not a column: FK line.a.b names no column (table.column)' });
  assert.deepEqual(parseColumn('y int FK "line.a".b', I).props.references, 'x.b');
  assert.deepEqual(parseColumn('y int FK x.b', I).props.references, 'x.b');
  assert.equal(printColumn(C('y', 'y', { dataType: 'int', foreignKey: true, references: 'x.b' }), I), 'y int FK x.b');
});

test('audit 68: a type a bare row would misread (a flag word, NOT NULL, a lone quote, an outer space, one quoted token) is printed in quotes and read back as it was; every other type prints bare', () => {
  const I = { col: new Map() }, row = (dataType, more = {}) => printColumn({ id: 't.c', type: 'er.Column', label: 'c', props: { dataType, ...more } }, I);
  for (const [d, printed] of [['null', 'c "null"'], ['NULL', 'c "NULL"'], ['pk', 'c "pk"'], ['uk', 'c "uk"'], ['fk', 'c "fk"'], ['NOT NULL', 'c "NOT NULL"'], ['int not null', 'c "int not null"'],
    ['int pk', 'c "int pk"'], ['x"y', 'c "x\\"y"'], [' int', 'c " int"'], ['int ', 'c "int "'], ['a  b', 'c "a  b"'], ['"quoted"', 'c "\\"quoted\\""'], ['a\\b"', 'c "a\\\\b\\""'],
    ['int', 'c int'], ['int not', 'c int not'], ['timestamp with time zone', 'c timestamp with time zone'], ['enum("a b", "c")', 'c enum("a b", "c")'], ['char(1) check (a not null)', 'c char(1) check (a not null)'], ['nullable', 'c nullable']]) {
    assert.equal(row(d), printed, d);
    assert.deepEqual(parseColumn(printed, I), { label: 'c', props: { dataType: d } }, printed);
    const flags = row(d, { primaryKey: true, unique: true, nullable: true });
    assert.deepEqual(parseColumn(flags, I), { label: 'c', props: { dataType: d, primaryKey: true, unique: true, nullable: true } }, flags); }
  assert.deepEqual(parseColumn('c "int" PK', I), { label: 'c', props: { dataType: 'int', primaryKey: true } }, 'a quoted type is read without its quotes');
});

test('audit 69: every row round trips for every flag combination, a type, name or reference whose last word is NOT among them (NOT and the NULL flag after it would read as SQL NOT NULL)', () => {
  const ent = (id, label, cols) => ({ id, type: 'er.Entity', label, props: { columns: cols } });
  const model = { nodes: [ent('a b', 'a b', [{ id: 'not', type: 'er.Column', label: 'x', props: {} }]), ent('t', 't', [{ id: 't.k', type: 'er.Column', label: 'k', props: {} }])] };
  const I = { col: new Map([['not', { c: model.nodes[0].props.columns[0], e: model.nodes[0] }], ['t.k', { c: model.nodes[1].props.columns[0], e: model.nodes[1] }]]) };
  let n = 0;
  for (const label of ['c', 'NOT', 'not', 'a b']) for (const dataType of [undefined, 'NOT', 'not', 'IS NOT', 'int not', 'varchar(2) Not', 'x.not', 'NOT NULL', 'null', 'int', 'notable'])
    for (const references of [undefined, 'not', 't.k']) for (let m = 0; m < 16; m++) {
      const flags = { primaryKey: !!(m & 1), foreignKey: !!(m & 2), unique: !!(m & 4), nullable: !!(m & 8) };
      const props = { ...(dataType != null && { dataType }), ...Object.fromEntries(Object.entries(flags).filter(([, v]) => v)), ...(references && { references }) };
      const want = { ...props, ...(references && { foreignKey: true }) }, row = printColumn({ id: 'e.c', type: 'er.Column', label, props }, I);
      const got = parseColumn(row, I);
      assert.equal(got.error, undefined, row);
      assert.equal(got.label, label, row); assert.deepEqual(Object.keys(got.props).sort(), Object.keys(want).sort(), row);
      for (const k of Object.keys(want)) assert.deepEqual(got.props[k], want[k], `${row}: ${k}`);
      n++; }
  assert.equal(n, 4 * 11 * 3 * 16);
  assert.equal(printColumn({ id: 'e.c', type: 'er.Column', label: 'c', props: { dataType: 'int not' } }, I), 'c int not', 'no NULL after it: the type prints bare');
  assert.equal(printColumn({ id: 'e.c', type: 'er.Column', label: 'c', props: { dataType: 'int not', nullable: true } }, I), 'c "int not" NULL');
});

test('audit 84 #13: erRef dot-ambiguity, validate(), and describe() scale sub-quadratically on wide ER models (timed)', () => {
  // Dot-split ambiguity ("foo.bar"."id" vs "foo"."bar.id")
  const ent = (id, label, cols) => ({ id, type: 'er.Entity', label, members: cols });
  const amb = {
    nodes: [
      ent('a', 'foo.bar', [C('a.id', 'id', { primaryKey: true })]),
      ent('b', 'foo', [C('b.id', 'bar.id', { primaryKey: true })]),
    ],
  };
  const Iamb = { col: new Map([['a.id', { c: amb.nodes[0].members[0], e: amb.nodes[0] }], ['b.id', { c: amb.nodes[1].members[0], e: amb.nodes[1] }]]) };
  assert.match(parseColumn('r int FK foo.bar.id', Iamb).error || '', /names no column/, 'ambiguous unquoted dotted pair falls back unless col id matches');
  assert.equal(parseColumn('r int FK "foo.bar".id', Iamb).props.references, 'a.id', 'quoted table disambiguates dotted name');

  const mkDescribeFk = n => {
    const t0Cols = [C('t0.id', 'id', { dataType: 'int', primaryKey: true })];
    const t1Cols = [C('t1.id', 'id', { dataType: 'int', primaryKey: true })];
    for (let i = 0; i < n; i++) t1Cols.push(C(`t1.c${i}`, `fk_${i}`, { dataType: 'int', foreignKey: true, references: 't0.id' }));
    return {
      schemaVersion: 2,
      nodes: [ent('t0', 'T0', t0Cols), ent('t1', 'T1', t1Cols)],
      edges: [R('r', 't0', 't1', '1', '0..*')],
      views: [{ id: 'v', diagram: 'er', title: 'V', nodeIds: ['t0', 't1'], edges: ['r'] }],
    };
  };
  const mkValidateFks = n => {
    const tCols = [C('t.id', 'id', { dataType: 'int', primaryKey: true })];
    const nodes = [], edges = [], nodeIds = ['t'];
    for (let i = 0; i < n; i++) {
      const colId = `c.fk${i}`;
      nodes.push(ent(`p${i}`, `P${i}`, [C(`p${i}.id`, 'id', { dataType: 'int', primaryKey: true })]));
      tCols.push(C(colId, `fk_${i}`, { dataType: 'int', primaryKey: true, foreignKey: true, references: `p${i}.id` }));
      edges.push(R(`r${i}`, `p${i}`, 't', '1', '1..*', { identifying: true }));
      nodeIds.push(`p${i}`);
    }
    nodes.unshift(ent('t', 'T', tCols));
    return { schemaVersion: 2, nodes, edges, views: [{ id: 'v', diagram: 'er', title: 'V', nodeIds, edges: edges.map(e => e.id) }] };
  };
  const best = (fn, k) => { let b = Infinity, out; for (let i = 0; i < k; i++) { const t = performance.now(); out = fn(); b = Math.min(b, performance.now() - t); } return [b, out]; };
  describe(mkDescribeFk(40), 'v');
  validate(mkValidateFks(40));
  for (const [name, mk, q, run] of [
    ['ER describe FK columns', mkDescribeFk, 1000, m => describe(m, 'v')],
    ['ER validate erFks', mkValidateFks, 900, m => validate(m)],
  ]) {
    const [tq] = best(() => run(mk(q)), 3);
    const [tf, out] = best(() => run(mk(4 * q)), 2);
    if (Array.isArray(out)) assert.equal(out.length, 0, name);
    const ratio = tf / Math.max(tq, 1);
    assert.ok(ratio <= 8, `${name}: expected <= 8x for 4x size, got ${ratio.toFixed(2)}x (${tq.toFixed(1)}ms -> ${tf.toFixed(1)}ms)`);
  }
});

test('audit 84 #18: planar ER cycles with a back edge lay out with zero crossings right, down, flow, and from Mermaid ER', () => {
  const mkCycle = (n, dir, arrange) => {
    const nodes = Array.from({ length: n }, (_, i) => ({
      id: `t${i}`,
      type: 'er.Entity',
      label: `T${i}`,
      members: [
        C(`t${i}.id`, 'id', { dataType: 'int', primaryKey: true }),
        C(`t${i}.name`, 'name', { dataType: 'text' }),
        ...(i > 0 ? [C(`t${i}.parent_id`, 'parent_id', { dataType: 'int', foreignKey: true, references: `t${i - 1}.id` })] : []),
      ],
    }));
    nodes[0].members.push(C('t0.tlast_id', 'tlast_id', { dataType: 'int', foreignKey: true, references: `t${n - 1}.id` }));
    const edges = [];
    for (let i = 0; i < n - 1; i++) edges.push(R(`r${i}`, `t${i}`, `t${i + 1}`, '1', '0..*'));
    edges.push(R(`r${n - 1}`, `t${n - 1}`, 't0', '1', '0..*'));
    const view = { id: 'v', diagram: 'er', title: 'Cycle', nodeIds: nodes.map(x => x.id), ...(dir ? { direction: dir } : {}), ...(arrange ? { arrange } : {}) };
    return { schemaVersion: 2, nodes, edges, views: [view] };
  };
  for (const n of [4, 5, 6, 7, 8]) {
    for (const [dir, arrange] of [[undefined, undefined], ['down', undefined], [undefined, 'flow']]) {
      const m = mkCycle(n, dir, arrange);
      const crosses = check(m, 'v').filter(p => / cross$/.test(p.message));
      assert.deepEqual(crosses, [], `n=${n} dir=${dir} arrange=${arrange}`);
    }
  }
  const { model: mm } = readMermaidEr('erDiagram\n  T0 ||--o{ T1 : r0\n  T1 ||--o{ T2 : r1\n  T2 ||--o{ T3 : r2\n  T3 ||--o{ T4 : r3\n  T4 ||--o{ T5 : r4\n  T5 ||--o{ T0 : r5');
  for (const dir of ['right', 'down']) {
    mm.views[0].direction = dir;
    assert.deepEqual(check(mm, mm.views[0].id).filter(p => / cross$/.test(p.message)), [], `mermaid ${dir}`);
  }
  const mkBranch = (dir, arrange) => ({
    schemaVersion: 2,
    nodes: [
      { id: 't0', type: 'er.Entity', label: 'T0', members: [C('t0.id', 'id', { dataType: 'int', primaryKey: true }), C('t0.t4', 't4_id', { dataType: 'int', foreignKey: true, references: 't4.id' })] },
      { id: 't1', type: 'er.Entity', label: 'T1', members: [C('t1.id', 'id', { dataType: 'int', primaryKey: true }), C('t1.t0', 't0_id', { dataType: 'int', foreignKey: true, references: 't0.id' })] },
      { id: 't2', type: 'er.Entity', label: 'T2', members: [C('t2.id', 'id', { dataType: 'int', primaryKey: true }), C('t2.t0', 't0_id', { dataType: 'int', foreignKey: true, references: 't0.id' })] },
      { id: 't3', type: 'er.Entity', label: 'T3', members: [C('t3.id', 'id', { dataType: 'int', primaryKey: true }), C('t3.t2', 't2_id', { dataType: 'int', foreignKey: true, references: 't2.id' })] },
      { id: 't4', type: 'er.Entity', label: 'T4', members: [C('t4.id', 'id', { dataType: 'int', primaryKey: true }), C('t4.t2', 't2_id', { dataType: 'int', foreignKey: true, references: 't2.id' })] },
      { id: 't5', type: 'er.Entity', label: 'T5', members: [C('t5.id', 'id', { dataType: 'int', primaryKey: true }), C('t5.t3', 't3_id', { dataType: 'int', foreignKey: true, references: 't3.id' })] },
    ],
    edges: [
      R('r0', 't0', 't1', '1', '0..*'),
      R('r1', 't0', 't2', '1', '0..*'),
      R('r2', 't2', 't3', '1', '0..*'),
      R('r3', 't2', 't4', '1', '0..*'),
      R('r4', 't3', 't5', '1', '0..*'),
      R('r5', 't4', 't0', '1', '0..*'),
    ],
    views: [{ id: 'v', diagram: 'er', title: 'Branch', nodeIds: ['t0', 't1', 't2', 't3', 't4', 't5'], ...(dir ? { direction: dir } : {}), ...(arrange ? { arrange } : {}) }],
  });
  for (const [dir, arrange] of [[undefined, undefined], ['down', undefined], [undefined, 'flow']]) {
    assert.deepEqual(check(mkBranch(dir, arrange), 'v').filter(p => / cross$/.test(p.message)), [], `branch dir=${dir} arrange=${arrange}`);
  }
  const { model: mb } = readMermaidEr('erDiagram\n  T0 ||--o{ T1 : r0\n  T0 ||--o{ T2 : r1\n  T2 ||--o{ T3 : r2\n  T2 ||--o{ T4 : r3\n  T3 ||--o{ T5 : r4\n  T4 ||--o{ T0 : r5');
  for (const dir of ['right', 'down']) {
    mb.views[0].direction = dir;
    assert.deepEqual(check(mb, mb.views[0].id).filter(p => / cross$/.test(p.message)), [], `mermaid branch ${dir}`);
  }
});

test('audit 85 #17: parseColumn, erMember, and erRef accept multiline quoted column names, types, and FK targets', () => {
  const m = {
    schemaVersion: 2,
    nodes: [
      {
        id: 'parent',
        type: 'er.Entity',
        label: 'Parent',
        members: [
          C('parent.col1', 'line1\nline2', { dataType: 'int', primaryKey: true }),
          C('parent.colQ', 'line1\n"q"', { dataType: 'int', unique: true }),
        ],
      },
      {
        id: 'hdr',
        type: 'er.Entity',
        label: 'Order\nHeader',
        members: [
          C('hdr.key', 'key\npart', { dataType: 'int', primaryKey: true }),
        ],
      },
      {
        id: 'child',
        type: 'er.Entity',
        label: 'Child',
        members: [
          C('child.id', 'id', { dataType: 'int', primaryKey: true }),
          C('child.fk', 'p_id', { dataType: 'int', foreignKey: true, references: 'parent.col1' }),
        ],
      },
    ],
    edges: [
      R('r1', 'parent', 'child', '1', '0..*'),
    ],
    views: [{ id: 'v', diagram: 'er', title: 'Multiline', nodeIds: ['parent', 'hdr', 'child'] }],
  };
  const v = m.views[0];

  // Various FK reference syntaxes naming multiline columns/tables must resolve without error
  for (const [fkText, expectedRef] of [
    ['p_id int FK "Parent"."line1\nline2"', 'parent.col1'],
    ['p_id int FK Parent."line1\nline2"', 'parent.col1'],
    ['p_id int FK "Parent.line1\nline2"', 'parent.col1'],
    ['p_id int FK "Parent"."line1\n\\"q\\""', 'parent.colQ'],
    ['h_id int FK "Order\nHeader"."key\npart"', 'hdr.key'],
  ]) {
    const cmds = erMember(m, v, 'child', null, fkText);
    assert.ok(Array.isArray(cmds), `expected commands for ${JSON.stringify(fkText)}, got ${JSON.stringify(cmds)}`);
    assert.equal(cmds[0].element.props.references, expectedRef);
  }

  // Updating own column with multiline label + quoted multiline dataType + multiline FK and round-tripping
  const editCmds = erMember(m, v, 'child', 'child.fk', '"col\n\\"name\\"" "not\nnull" FK "Parent"."line1\nline2" UK NULL');
  assert.ok(Array.isArray(editCmds), `expected edit commands, got ${JSON.stringify(editCmds)}`);
  const m2 = apply(m, editCmds);
  const updated = col(m2, 'child.fk');
  assert.equal(updated.label, 'col\n"name"');
  assert.equal(updated.props.dataType, 'not\nnull');
  assert.equal(updated.props.references, 'parent.col1');
  assert.equal(updated.props.unique, true);
  assert.equal(updated.props.nullable, true);
  assert.deepEqual(validate(m2).filter(p => p.level === 'error'), []);
  assert.deepEqual(check(m2, 'v').filter(p => p.level === 'error'), []);

  // printColumn -> erMember round-trip for multiline column referencing multiline FK target
  const printed = printColumn(updated);
  const rt = erMember(m2, v, 'child', 'child.fk', printed);
  assert.ok(Array.isArray(rt), `round-trip failed for printed=${JSON.stringify(printed)}: ${JSON.stringify(rt)}`);
});

test('audit 90 [10]: cross-view ER inline relationships track per-edge readsIn across separate ER views for IDEF1X diff marks and storyFromDiff', async () => {
  const { diff } = await import('../src/map/diff.js');
  const { storyFromDiff } = await import('../src/map/stories.js');
  const { diff: diffAll, layout: layoutAll, storyFromDiff: storyAll } = await import('../lib/umlimator-all.js');
  const col = (id, label, props) => ({ id, type: 'er.Column', label, props });
  const a = { id: 'a', type: 'er.Entity', label: 'a', members: [col('a.id', 'id', { dataType: 'int', primaryKey: true })] };
  const c = { id: 'c', type: 'er.Entity', label: 'c', members: [col('c.id', 'id', { dataType: 'int', primaryKey: true })] };
  const b = {
    id: 'b',
    type: 'er.Entity',
    label: 'b',
    members: [
      col('b.id', 'id', { dataType: 'int', primaryKey: true }),
      col('b.a_id', 'a_id', { dataType: 'int', primaryKey: true, foreignKey: true, references: 'a.id' }),
      col('b.c_id', 'c_id', { dataType: 'int', primaryKey: true, foreignKey: true, references: 'c.id' }),
    ],
  };
  const before = {
    schemaVersion: 2,
    nodes: [a, b, c],
    edges: [],
    views: [
      { id: 'v1', diagram: 'er', notation: 'idef1x', nodeIds: ['a', 'b'], edges: [] },
      { id: 'v2', diagram: 'er', notation: 'crowsfoot', nodeIds: ['a', 'b'], edges: [R('r2', 'a', 'b', '1', '0..*', { identifying: true })] },
      { id: 'v3', diagram: 'er', notation: 'crowsfoot', nodeIds: ['c', 'b'], edges: [R('r3', 'c', 'b', '1', '0..*', { identifying: false })] },
    ],
  };
  assert.deepEqual(validate(before), []);

  // Layout records per-edge readsIn across multiple inline ER views
  const g0 = layout(before, 'v1');
  assert.equal(g0.byId.b.dep, true);
  assert.deepEqual(g0.byId.b.reads, ['r2', 'r3']);
  assert.deepEqual(g0.byId.b.readsIn, { r2: 'v2', r3: 'v3' });

  // Flipping r2.identifying true -> false marks b changed on v1 in diff() and storyFromDiff()
  const after = structuredClone(before);
  after.views[1].edges[0].props.identifying = false;
  assert.deepEqual(validate(after), []);
  for (const [tag, dFn, lFn, sFn] of [
    ['src', diff, layout, storyFromDiff],
    ['all', diffAll, layoutAll, storyAll],
  ]) {
    const d = dFn(before, after);
    assert.deepEqual(d.views, ['v1', 'v2'], `${tag} views`);
    const g = lFn(d.model, 'v1');
    assert.equal(g.byId.b.dep, undefined, `${tag} dep cleared`);
    assert.equal(g.byId.b.change, 'changed', `${tag} b marked changed`);
    if (tag === 'src') {
      const s = svgOf(g);
      assert.match(s, /data-id="b"[^>]*data-change="changed"|data-change="changed"[^>]*data-id="b"/);
      assert.match(s, />CHANGED</);
    }
    assert.deepEqual(sFn(before, after, 'v1').steps.map(st => st.caption), ['1. Changed: b.'], `${tag} story`);
  }

  // Flipping r3 while r2 remains identifying keeps v1 unmarked
  const keepDep = structuredClone(before);
  keepDep.views[2].edges[0].props.identifying = true;
  const dKeep = diff(before, keepDep);
  assert.deepEqual(dKeep.views, ['v3']);
  assert.equal(layout(dKeep.model, 'v1').byId.b.change, undefined);
});

test('audit 91 [11]: ER cross-view IDEF1X diff() and storyFromDiff() track sibling view diagram toggles', async () => {
  const { diff } = await import('../src/map/diff.js');
  const { storyFromDiff } = await import('../src/map/stories.js');
  const { diff: diffAll, layout: layoutAll, storyFromDiff: storyAll, apply: applyAll } = await import('../lib/umlimator-all.js');

  const mk = v1Diagram => ({
    schemaVersion: 2,
    nodes: [
      { id: 'a', type: 'er.Entity', label: 'Order', members: [C('a.id', 'id', { primaryKey: true })] },
      { id: 'b', type: 'er.Entity', label: 'Line', members: [C('b.id', 'id', { primaryKey: true, foreignKey: true, references: 'a.id' })] },
    ],
    edges: [],
    views: [
      {
        id: 'v1',
        ...(v1Diagram !== undefined ? { diagram: v1Diagram } : {}),
        title: 'View 1',
        nodeIds: ['a', 'b'],
        edges: [R('r1', 'a', 'b', '1', '0..*', { identifying: true })],
      },
      { id: 'v2', diagram: 'er', notation: 'idef1x', title: 'View 2', nodeIds: ['a', 'b'], edges: [] },
    ],
  });

  const erM = mk('er'), mapM = mk('map'), undefM = mk(undefined);
  const viaApply = applyAll(erM, [{ op: 'set', view: 'v1', path: 'diagram', value: 'map' }]);
  for (const [label, before, after] of [
    ['er -> map', erM, mapM],
    ['map -> er', mapM, erM],
    ['er -> undefined', erM, undefM],
    ['undefined -> er', undefM, erM],
    ['apply er -> map', erM, viaApply],
  ]) {
    for (const [tag, dFn, lFn, sFn] of [
      ['src', diff, layout, storyFromDiff],
      ['all', diffAll, layoutAll, storyAll],
    ]) {
      const d = dFn(before, after);
      assert.deepEqual(d.views, ['v1', 'v2'], `${label} (${tag}) views`);
      assert.equal(lFn(d.model, 'v2').byId.b.change, 'changed', `${label} (${tag}) b.change`);
      assert.deepEqual(sFn(before, after, 'v2').steps.map(s => s.caption), ['1. Changed: Line.'], `${label} (${tag}) story`);
      assert.deepEqual(sFn(before, after, 'v2', { on: 'after' }).steps.map(s => s.caption), ['1. Changed: Line.'], `${label} (${tag}) story after`);
    }
  }

  // Also when v2 itself is edited (e.g. retitled)
  const mapTitle = mk('map');
  mapTitle.views[1].title = 'View 2 renamed';
  assert.deepEqual(storyFromDiff(erM, mapTitle, 'v2').steps.map(s => s.caption), ['1. Changed: Line.']);

  // Non-identifying inline relationship on toggled view keeps v2 unmarked
  const nonIdEr = mk('er'), nonIdMap = mk('map');
  nonIdEr.views[0].edges[0].props.identifying = false;
  nonIdMap.views[0].edges[0].props.identifying = false;
  const dNon = diff(nonIdEr, nonIdMap);
  assert.deepEqual(dNon.views, ['v1']);
  assert.equal(layout(dNon.model, 'v2').byId.b.change, undefined);
});

test('audit 91 [12]: erProblems() and validate() reject er.Column, other member, and container box endpoints under relationship-tables', async () => {
  const { validate: validateAll } = await import('../lib/umlimator-all.js');
  const base = {
    schemaVersion: 2,
    nodes: [
      { id: 'e1', type: 'er.Entity', label: 'Users', members: [C('e1.id', 'id', { dataType: 'int', primaryKey: true })] },
      {
        id: 'e2',
        type: 'er.Entity',
        label: 'Orders',
        members: [
          C('e2.id', 'id', { dataType: 'int', primaryKey: true }),
          C('e2.uid', 'user_id', { dataType: 'int', foreignKey: true, references: 'e1.id' }),
        ],
      },
    ],
    edges: [R('r1', 'e1', 'e2.uid', '1', '0..*', { identifying: true })],
    views: [{ id: 'v', title: 'ER', diagram: 'er', notation: 'idef1x', nodeIds: ['e1', 'e2'] }],
  };

  for (const [tag, fn] of [['erProblems', erProblems], ['validate', validate], ['validateAll', validateAll]]) {
    assert.deepEqual(fn(base).map(p => [p.level, p.rule, p.path, p.ids, p.message]), [
      ['error', 'relationship-tables', 'edges[0]', ['r1', 'e2.uid'], 'relationship-tables: r1 joins "Orders.user_id", which is not a table'],
    ], tag);
  }

  const bothCols = structuredClone(base);
  bothCols.edges[0].from = 'e1.id';
  assert.deepEqual(validate(bothCols).map(p => [p.rule, p.ids, p.message]), [
    ['relationship-tables', ['r1', 'e1.id', 'e2.uid'], 'relationship-tables: r1 joins "Users.id" and "Orders.user_id", which are not tables'],
  ]);

  const inlineCol = structuredClone(base);
  inlineCol.views[0].edges = [inlineCol.edges.pop()];
  assert.deepEqual(validate(inlineCol).map(p => [p.rule, p.path, p.ids]), [
    ['relationship-tables', 'views[0].edges[0]', ['r1', 'e2.uid']],
  ]);

  const multi = structuredClone(base);
  multi.nodes.push({ id: 'c1', type: 'uml.Class', label: 'C1', members: [{ id: 'c1.p', type: 'uml.Property', label: 'p' }] });
  multi.nodes.push({ id: 'm1', label: 'M1' });
  multi.views.push({ id: 'vc', diagram: 'uml.class', nodeIds: ['c1'] });
  multi.views.push({ id: 'vm', nodeIds: ['m1'], containers: [{ id: 'box1', label: 'Box', nodeIds: ['m1'] }] });
  multi.edges[0].to = 'c1.p';
  assert.deepEqual(validate(multi).map(p => [p.rule, p.ids, p.message]), [
    ['relationship-tables', ['r1', 'c1.p'], 'relationship-tables: r1 joins "C1.p", which is not a table'],
  ]);
  multi.edges[0].to = 'box1';
  assert.deepEqual(validate(multi).map(p => [p.rule, p.ids, p.message]), [
    ['relationship-tables', ['r1', 'box1'], 'relationship-tables: r1 joins "Box", which is not a table'],
  ]);

  // Unknown missing ID stays core validate()'s to report without duplicating relationship-tables
  const missing = structuredClone(base);
  missing.edges[0].to = 'no-such-id';
  assert.deepEqual(erProblems(missing), []);
  assert.deepEqual(validate(missing).map(p => p.message), ['"no-such-id" is not an element or a box']);
});

test('audit 94 [11]: erProblems() diagnoses cross-scope view.nodes FKs under fk-target and aligns ER.owners()/member.print() with erMember roundtrips', async () => {
  const { validate: validateAll, apply: applyAll, describe: describeAll } = await import('../lib/umlimator-all.js');
  const { diagramOf: diagramAll } = await import('data:text/javascript;base64,' + Buffer.from(
    readFileSync(new URL('../lib/umlimator-all.js', import.meta.url), 'utf8') + '\nexport { diagramOf };\n',
  ).toString('base64'));
  const m = {
    schemaVersion: 2,
    nodes: [
      {
        id: 'tm_r',
        type: 'er.Entity',
        label: 'orders',
        members: [
          C('tm_r.id', 'id', { dataType: 'int', primaryKey: true }),
          C('tm_r.fk_v1', 'cust_id', { dataType: 'int', foreignKey: true, references: 'tv1_t.id' }),
          C('tm_r.fk_v2', 'ship_id', { dataType: 'int', foreignKey: true, references: 'tv2_t.id' }),
        ],
      },
      {
        id: 'tm_ok',
        type: 'er.Entity',
        label: 'account',
        members: [C('tm_ok.id', 'id', { dataType: 'int', primaryKey: true })],
      },
    ],
    edges: [],
    views: [
      {
        id: 'v1',
        diagram: 'er',
        title: 'V1',
        nodeIds: ['tm_r', 'tm_ok', 'tv1_t', 'tv1_u'],
        nodes: [
          {
            id: 'tv1_t',
            type: 'er.Entity',
            label: 'local_customer',
            members: [
              C('tv1_t.id', 'id', { dataType: 'int', primaryKey: true }),
              C('tv1_t.fk_m', 'acct_id', { dataType: 'int', foreignKey: true, references: 'tm_ok.id' }),
              C('tv1_t.fk_v1', 'other_id', { dataType: 'int', foreignKey: true, references: 'tv1_u.id' }),
              C('tv1_t.fk_v2', 'cross_id', { dataType: 'int', foreignKey: true, references: 'tv2_t.id' }),
            ],
          },
          {
            id: 'tv1_u',
            type: 'er.Entity',
            label: 'local_other',
            members: [C('tv1_u.id', 'id', { dataType: 'int', primaryKey: true })],
          },
        ],
      },
      {
        id: 'v2',
        diagram: 'er',
        title: 'V2',
        nodeIds: ['tv2_t'],
        nodes: [
          {
            id: 'tv2_t',
            type: 'er.Entity',
            label: 'local_shipper',
            members: [C('tv2_t.id', 'id', { dataType: 'int', primaryKey: true })],
          },
        ],
      },
      {
        id: 'vc',
        diagram: 'uml.class',
        title: 'VC',
        nodeIds: ['tvc_t'],
        nodes: [
          {
            id: 'tvc_t',
            type: 'er.Entity',
            label: 'other_diagram_table',
            members: [C('tvc_t.id', 'id', { dataType: 'int', primaryKey: true })],
          },
        ],
      },
    ],
  };

  // 1. validate(), erProblems(), and lib/umlimator-all.js validate() all warn under fk-target for model->view.nodes and v1->v2
  for (const [tag, fn] of [['erProblems', erProblems], ['validate', validate], ['validateAll', validateAll]]) {
    const got = fn(m).map(p => [p.level, p.rule, p.path, p.ids]);
    assert.deepEqual(got, [
      ['warning', 'fk-target', 'nodes[0].members[1].props.references', ['tm_r.fk_v1', 'tv1_t.id']],
      ['warning', 'fk-target', 'nodes[0].members[2].props.references', ['tm_r.fk_v2', 'tv2_t.id']],
      ['warning', 'fk-target', 'views[0].nodes[0].members[3].props.references', ['tv1_t.fk_v2', 'tv2_t.id']],
    ], tag);
  }
  assert.match(validate(m)[0].message, /lives in view "v1" only/);
  assert.match(validate(m)[1].message, /lives in view "v2" only/);
  assert.match(validate(m)[2].message, /lives in view "v2" only/);

  // Non-ER typed view's view.nodes target also flagged when referenced by a model column
  const crossDiag = structuredClone(m);
  crossDiag.nodes[1].members.push(C('tm_ok.fk_vc', 'vc_id', { dataType: 'int', foreignKey: true, references: 'tvc_t.id' }));
  assert.deepEqual(
    validate(crossDiag).filter(p => p.path === 'nodes[1].members[1].props.references').map(p => [p.level, p.rule, p.ids]),
    [['warning', 'fk-target', ['tm_ok.fk_vc', 'tvc_t.id']]],
  );

  // 2. ER.owners() + ER.member.print() emits raw IDs (never view-local labels) for model columns and cross-view targets,
  //    remains isolated even after validate(), and round-trips through ER.edits.member()
  for (const [tag, ER, valFn, apFn, descFn] of [
    ['src', T, validate, apply, describe],
    ['all', diagramAll({ diagram: 'er' }), validateAll, applyAll, describeAll],
  ]) {
    ER.owners(m, m.nodes[0], m.views[0]);
    valFn(m); // must not pollute ER_SEEN
    const rowV1 = ER.member.print(m.nodes[0].members[1]);
    const rowV2 = ER.member.print(m.nodes[0].members[2]);
    assert.equal(rowV1, 'cust_id int FK tv1_t.id', `${tag} model->v1 prints raw id`);
    assert.equal(rowV2, 'ship_id int FK tv2_t.id', `${tag} model->v2 prints raw id`);
    assert.equal(descFn(m, 'v2').includes('local_customer.id'), false, `${tag} v2 describe uses raw id`);

    // Round-trip unchanged and with type/name edit preserves references
    const rt1 = ER.edits.member(m, m.views[0], 'tm_r', 'tm_r.fk_v1', rowV1);
    assert.ok(Array.isArray(rt1), `${tag} roundtrip v1: ${JSON.stringify(rt1)}`);
    assert.equal(apFn(m, rt1).nodes[0].members[1].props.references, 'tv1_t.id');
    const edit1 = ER.edits.member(m, m.views[0], 'tm_r', 'tm_r.fk_v1', rowV1.replace('int', 'bigint'));
    assert.ok(Array.isArray(edit1), `${tag} edit type keeping raw FK id`);
    assert.equal(apFn(m, edit1).nodes[0].members[1].props.dataType, 'bigint');
    assert.equal(apFn(m, edit1).nodes[0].members[1].props.references, 'tv1_t.id');

    const rt2 = ER.edits.member(m, m.views[0], 'tm_r', 'tm_r.fk_v2', rowV2);
    assert.ok(Array.isArray(rt2), `${tag} roundtrip v2: ${JSON.stringify(rt2)}`);
    assert.equal(apFn(m, rt2).nodes[0].members[2].props.references, 'tv2_t.id');

    // View-owned table in v1 prints model & same-view targets by label, cross-view by raw id, and round-trips all three
    ER.owners(m, m.views[0].nodes[0], m.views[0]);
    const ownM = ER.member.print(m.views[0].nodes[0].members[1]);
    const ownSame = ER.member.print(m.views[0].nodes[0].members[2]);
    const ownCross = ER.member.print(m.views[0].nodes[0].members[3]);
    assert.equal(ownM, 'acct_id int FK account.id');
    assert.equal(ownSame, 'other_id int FK local_other.id');
    assert.equal(ownCross, 'cross_id int FK tv2_t.id');
    for (const [cid, txt, want] of [['tv1_t.fk_m', ownM, 'tm_ok.id'], ['tv1_t.fk_v1', ownSame, 'tv1_u.id'], ['tv1_t.fk_v2', ownCross, 'tv2_t.id']]) {
      const cmds = ER.edits.member(m, m.views[0], 'tv1_t', cid, txt);
      assert.ok(Array.isArray(cmds), `${tag} ${cid}: ${JSON.stringify(cmds)}`);
      assert.equal(apFn(m, cmds).views[0].nodes[0].members.find(c => c.id === cid).props.references, want);
    }

    // 1-arg and viewless ER.owners() also scope per table
    ER.owners(m);
    assert.equal(ER.member.print(m.nodes[0].members[1]), 'cust_id int FK tv1_t.id');
    assert.equal(ER.member.print(m.views[0].nodes[0].members[2]), 'other_id int FK local_other.id');

    // 3. Introducing new cross-scope FKs or typing view-only label form remains rejected
    assert.match(ER.edits.member(m, m.views[0], 'tm_r', null, 'new_c int FK local_customer.id').error || '', /a table this view alone holds/);
    assert.match(ER.edits.member(m, m.views[0], 'tm_r', null, 'new_c int FK tv1_t.id').error || '', /a table this view alone holds/);
    assert.match(ER.edits.member(m, m.views[0], 'tm_r', 'tm_r.fk_v1', 'cust_id int FK local_customer.id').error || '', /a table this view alone holds/);
    assert.match(ER.edits.member(m, m.views[0], 'tm_r', 'tm_r.id', 'id int PK FK tv1_t.id').error || '', /a table this view alone holds/);
    assert.match(ER.edits.member(m, m.views[0], 'tv1_t', null, 'bad_c int FK tv2_t.id').error || '', /names no column/);

    // Direct erMember() on raw model also resolves view-owned owner cleanly
    assert.equal(erMember(m, m.views[0], 'tv1_t', null, 'acct2_id int FK account.id')[0].element.props.references, 'tm_ok.id');
  }

  // 4. Missing FK target stays rejected on round-trip; same-label view.nodes table does not shadow model label in ER.owners()
  const badRef = structuredClone(m);
  badRef.nodes[1].members.push(C('tm_ok.bad', 'bad', { dataType: 'int', foreignKey: true, references: 'no-such.col' }));
  T.owners(badRef, badRef.nodes[1], badRef.views[0]);
  assert.equal(T.member.print(badRef.nodes[1].members[1]), 'bad int FK no-such.col');
  assert.match(T.edits.member(badRef, badRef.views[0], 'tm_ok', 'tm_ok.bad', 'bad int FK no-such.col').error || '', /names no column/);

  const sameLab = {
    schemaVersion: 2,
    nodes: [
      { id: 'mc', type: 'er.Entity', label: 'customer', members: [C('mc.id', 'id', { dataType: 'int', primaryKey: true })] },
      { id: 'mo', type: 'er.Entity', label: 'orders', members: [C('mo.cid', 'cid', { dataType: 'int', foreignKey: true, references: 'mc.id' })] },
    ],
    edges: [],
    views: [{
      id: 'v1',
      diagram: 'er',
      nodeIds: ['mc', 'mo', 'vc'],
      nodes: [{ id: 'vc', type: 'er.Entity', label: 'customer', members: [C('vc.id', 'id', { dataType: 'int', primaryKey: true })] }],
    }],
  };
  T.owners(sameLab, sameLab.nodes[1], sameLab.views[0]);
  const printedSameLab = T.member.print(sameLab.nodes[1].members[0]);
  assert.equal(printedSameLab, 'cid int FK customer.id');
  assert.equal(T.edits.member(sameLab, sameLab.views[0], 'mo', 'mo.cid', printedSameLab)[1].value.references, 'mc.id');
});
