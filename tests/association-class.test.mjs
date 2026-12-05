// Association classes on the class view (UML 2.5.1 11.5.4): a uml.Class whose props.associationClass is a uml.Association's
// id is drawn joined to the middle of that association's line by a dashed line; the rule association-class, describe(),
// the accessible names, the PDF's Kind, the Mermaid writer and the properties form's field.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { diagramOf } from '../src/core/registry.js';
import '../src/map/typed.js';
import * as classTies from '../src/uml/class.js';
import '../src/uml/package.js';
import { layout, check } from '../src/map/api.js';
import { mapContext } from '../src/map/context.js';
import { validate } from '../src/map/validate.js';
import { describe } from '../src/map/insight.js';
import { tablesOf } from '../src/page/print.js';
import { svgOf } from '../src/draw/svg.js';
import { writeMermaidClass } from '../src/readers/mermaid-class.js';
import { apply } from '../src/core/apply.js';
import { diff } from '../src/map/diff.js';

const model = (props = { associationClass: 'works' }, more = {}) => ({ schemaVersion: 2,
  nodes: [{ id: 'person', type: 'uml.Class', label: 'Person' }, { id: 'company', type: 'uml.Class', label: 'Company' },
    { id: 'job', type: 'uml.Class', label: 'Job', props, members: [{ id: 'job.salary', type: 'uml.Property', label: 'salary', props: { valueType: 'Money' } }] }],
  edges: [{ id: 'works', type: 'uml.Association', from: 'person', to: 'company', label: 'works for', props: { ends: { from: { role: 'employee', multiplicity: '*' }, to: { role: 'employer', multiplicity: '0..1' } } } }],
  views: [{ id: 'v', diagram: 'uml.class', nodeIds: ['person', 'company', 'job'] }, { id: 'd', diagram: 'uml.class', direction: 'down', nodeIds: ['person', 'company', 'job'] }], ...more });

// the point at which a polyline passes through p, or false
const onLine = (pts, [x, y]) => pts.slice(1).some((b, i) => { const a = pts[i]; return Math.min(a[0], b[0]) - 0.01 <= x && x <= Math.max(a[0], b[0]) + 0.01 && Math.min(a[1], b[1]) - 0.01 <= y && y <= Math.max(a[1], b[1]) + 0.01 && (a[0] === b[0] ? Math.abs(x - a[0]) < 0.01 : Math.abs(y - a[1]) < 0.01); });
const len = pts => pts.slice(1).reduce((s, b, i) => s + Math.hypot(b[0] - pts[i][0], b[1] - pts[i][1]), 0);
const onBorder = (n, [x, y]) => ((Math.abs(x - n.x) < 0.01 || Math.abs(x - n.x - n.w) < 0.01) && y >= n.y && y <= n.y + n.h) || ((Math.abs(y - n.y) < 0.01 || Math.abs(y - n.y - n.h) < 0.01) && x >= n.x && x <= n.x + n.w);

test('the class view draws an association class joined to the middle of its association\'s line by a dashed line, laid out right and down', () => {
  const m = model();
  for (const v of ['v', 'd']) {
    const g = layout(m, v), job = g.nodes.find(n => n.id === 'job'), works = g.edges.find(e => e.id === 'works'), tie = g.edges.find(e => e.id === 'association-class:job');
    assert.ok(tie, `${v}: the tie is drawn`);
    assert.equal(tie.type, 'tie.AssociationClass');
    assert.deepEqual(tie.end, { from: 'none', to: 'none', dashed: true }, 'dashed, with no arrowhead');
    assert.ok(onBorder(job, tie.pts[0]), `${v}: it leaves the class box's border`);
    assert.ok(onLine(works.pts, tie.pts.at(-1)), `${v}: it ends on the association's line`);
    // at the middle of the line, moved along it just past its label when the label sits there
    const L = works.lbl, at = tie.pts.at(-1), past = L && [L.x - 6, L.x + L.w + 6, L.y - 6, L.y + L.h + 6].some(k => [at[0], at[1]].includes(k));
    assert.ok(past, `${v}: just past the label "works for", which sits on the middle`);
    const bare = model(); delete bare.edges[0].label; const g2 = layout(bare, v), w2 = g2.edges.find(e => e.id === 'works'), at2 = g2.edges.find(e => e.id === 'association-class:job').pts.at(-1);
    const fromStart = (() => { let run = 0; for (let i = 1; i < w2.pts.length; i++) { const [a, b] = [w2.pts[i - 1], w2.pts[i]];
      if (onLine([a, b], at2)) return run + Math.hypot(at2[0] - a[0], at2[1] - a[1]); run += Math.hypot(b[0] - a[0], b[1] - a[1]); } return -1; })();
    assert.ok(Math.abs(fromStart - len(w2.pts) / 2) < 0.5, `${v}: with no label, at the line's middle (${fromStart} of ${len(w2.pts)})`);
    assert.equal(tie._id, undefined, 'no model element: no Ref names it');
    assert.ok(!g.order.includes(tie.id), 'Tab reaches the class and the association, not the tie');
    assert.ok(g.legend.some(x => x.includes('<b>Association class</b>') && x.includes('stroke-dasharray')), 'the legend says it, dashed');
    assert.ok(!g.legend.some(x => x.includes('<b>Line</b>')), 'and draws no "Line" key for it');
    assert.equal(job.aria, 'Class Job, 1 attribute, 0 operations, the association class of the Association from Person (employee, *) to Company (employer, 0..1): works for');
    assert.equal(tie.aria, 'Association class Job of the Association from Person (employee, *) to Company (employer, 0..1): works for');
    assert.deepEqual(check(m, v), [], `${v}: the check is clean`);
  }
  assert.deepEqual(validate(m), [], 'the model breaks no rule');
});

test('no tie without the field, for a class at an end of its association, for a second class of one association, or for a loop', () => {
  const tie = (m, v = 'v') => layout(m, v).edges.filter(e => e.type === 'tie.AssociationClass').map(e => e.id);
  assert.deepEqual(tie(model({})), []);
  const end = model(); end.edges[0].to = 'job';
  assert.deepEqual(tie(end), [], 'an end of its own association');
  const two = model(); two.nodes.push({ id: 'role', type: 'uml.Class', label: 'Role', props: { associationClass: 'works' } }); two.views[0].nodeIds.push('role');
  assert.deepEqual(tie(two), ['association-class:job'], 'the first class the view shows draws the tie');
  const loop = model(); loop.edges[0].to = 'person';
  assert.deepEqual(tie(loop), []);
});

test('rule association-class: errors on a class naming no association, of another kind, an end of its own, or one another class names; warnings when a view draws one without the other', () => {
  const said = m => validate(m).filter(p => p.rule === 'association-class').map(p => [p.level, p.path, p.message]);
  const kind = model({ associationClass: 'works' }); kind.nodes[2].type = 'uml.Interface';
  assert.deepEqual(said(kind), [['error', 'nodes[2].props.associationClass', 'association-class: "Job" is an interface: only a class is an association class']]);
  assert.deepEqual(said(model({ associationClass: 'nope' })), [['error', 'nodes[2].props.associationClass', 'association-class: "Job" names "nope", which is not in the model']]);
  assert.deepEqual(said(model({ associationClass: 7 })), [['error', 'nodes[2].props.associationClass', 'association-class: "Job" names 7, which is not an association\'s id']]);
  const dep = model(); dep.edges[0].type = 'uml.Dependency';
  assert.deepEqual(said(dep), [['error', 'nodes[2].props.associationClass', 'association-class: "Job" names "works for", which is a dependency, not an association']]);
  const end = model(); end.edges[0].to = 'job';
  assert.deepEqual(said(end), [['error', 'nodes[2].props.associationClass', 'association-class: "Job" is an end of its own association works']]);
  const two = model(); two.nodes.push({ id: 'role', type: 'uml.Class', label: 'Role', props: { associationClass: 'works' } });
  assert.deepEqual(said(two), [['error', 'nodes[3].props.associationClass', 'association-class: "Role" and "Job" both name association works, which has one class']]);
  const alone = model(); alone.views = [{ id: 'v', diagram: 'uml.class', nodeIds: ['job', 'person'] }];
  assert.deepEqual(said(alone), [['warning', 'nodes[2].props.associationClass', 'association-class: view "v" shows "Job" but does not draw its association works']]);
  const bare = model(); bare.views = [{ id: 'v', diagram: 'uml.class', nodeIds: ['person', 'company'] }];
  assert.deepEqual(said(bare), [['warning', 'views[0].nodeIds', 'association-class: view "v" draws association works but does not show its class "Job"']]);
  const loop = model(); loop.edges[0].to = 'person';
  assert.deepEqual(said(loop).map(p => p[0]), ['warning', 'warning'], 'a loop: drawn with no tie, in each view');
  assert.ok(diagramOf({ diagram: 'uml.class' }).rules['association-class']);
});

test('describe() says the association class with its association, and the association through its class', () => {
  const d = describe(model(), 'v').split('\n');
  assert.ok(d.includes('Class Person, 0 attributes, 0 operations; associated with Company (employer, 0..1) ("works for") through Job.'), d.join('\n'));
  assert.ok(d.includes('Class Job, 1 attribute, 0 operations; the association class of the association between Person and Company ("works for").'), d.join('\n'));
  assert.ok(!describe(model({}), 'v').includes('through'), 'not without the field');
});

test('the PDF\'s Kind column says an association class; the Mermaid writer says the tie it cannot write', () => {
  const m = model(), ctx = mapContext(m), [els] = tablesOf(ctx, ctx.V.v, ctx.buildGeo('v'));
  assert.match(els.rows.find(r => r.includes('<b>Job</b>')), /<td>Association class<\/td>/);
  assert.match(els.rows.find(r => r.includes('<b>Person</b>')), /<td>Class<\/td>/);
  const text = writeMermaidClass(m, 'v');
  assert.match(text, /%% not written: job: association class of works, which Mermaid has no notation for: the class and the association are written apart/);
  assert.doesNotMatch(text, /property associationClass/, 'said once');
  assert.match(text, /person "employee \*" -- "employer 0\.\.1" company : works for/);
});

test('the properties form: "Association class of" on a class, which takes an association\'s id or its one name, and refuses anything else', () => {
  const T = diagramOf({ diagram: 'uml.class' }), m = model({}), field = T.edits.field;
  assert.deepEqual(T.props['uml.Class'].map(f => f.key), ['isAbstract', 'stereotypes', 'associationClass']);
  assert.ok(!diagramOf({ diagram: 'uml.package' }).props['uml.Class'].some(f => f.key === 'associationClass'), 'on the class view alone, which draws it');
  assert.deepEqual(field(m, m.views[0], 'job', 'props.associationClass', 'works for'), [{ op: 'set', id: 'job', path: 'props.associationClass', value: 'works' }]);
  assert.deepEqual(field(m, m.views[0], 'job', 'props.associationClass', ' works '), [{ op: 'set', id: 'job', path: 'props.associationClass', value: 'works' }]);
  assert.match(field(m, m.views[0], 'job', 'props.associationClass', 'nope').error, /^association-class: no association/);
  assert.match(field(m, m.views[0], 'person', 'props.associationClass', 'works').error, /an end of/);
  assert.equal(field(m, m.views[0], 'job', 'props.associationClass', undefined), null, 'emptied: the panel\'s own set');
  assert.equal(field(m, m.views[0], 'job', 'label', 'Jobs'), null, 'another field: the panel\'s own set');
});

// a tie's path: out of its class box's border, onto its association's line, and through no other card (its association's
// ends included, which check() does not weigh it against), no label, and along no box's border
const tieClear = (g, tie, where) => {
  const c = g.nodes.find(n => `association-class:${n.id}` === tie.id), a = g.edges.find(e => e.id === tie.tie), P = tie.pts;
  assert.ok(onBorder(c, P[0]), `${where}: ${tie.id} leaves its class box's border`);
  assert.ok(onLine(a.pts, P.at(-1)), `${where}: ${tie.id} ends on its association's line`);
  const segs = P.slice(1).map((q, i) => [P[i], q]), inR = ([p, q], r) => Math.max(p[0], q[0]) > r.x && Math.min(p[0], q[0]) < r.x + r.w && Math.max(p[1], q[1]) > r.y && Math.min(p[1], q[1]) < r.y + r.h;
  g.nodes.forEach(n => assert.ok(n === c || !segs.some(s => inR(s, n)), `${where}: ${tie.id} ${JSON.stringify(P)} passes through card ${n.id}`));
  g.edges.forEach(e => assert.ok(!e.lbl || !segs.some(s => inR(s, e.lbl)), `${where}: ${tie.id} lies on the label of ${e.id}`));
};

test('two association classes on one class (Person with Job and Assignment): each dashed line runs clear of the cards, the lines and the labels, laid out right and down (audit 65)', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'person', type: 'uml.Class', label: 'Person' }, { id: 'company', type: 'uml.Class', label: 'Company' }, { id: 'project', type: 'uml.Class', label: 'Project' },
    { id: 'job', type: 'uml.Class', label: 'Job', props: { associationClass: 'works' } }, { id: 'assignment', type: 'uml.Class', label: 'Assignment', props: { associationClass: 'staffs' } }],
  edges: [{ id: 'works', type: 'uml.Association', from: 'person', to: 'company', label: 'works for' }, { id: 'staffs', type: 'uml.Association', from: 'person', to: 'project', label: 'staffs' }],
  views: [{ id: 'v', diagram: 'uml.class', nodeIds: ['person', 'company', 'project', 'job', 'assignment'] }, { id: 'd', diagram: 'uml.class', direction: 'down', nodeIds: ['person', 'company', 'project', 'job', 'assignment'] }] };
  for (const v of ['v', 'd']) {
    const g = layout(m, v), ties = g.edges.filter(e => e.type === 'tie.AssociationClass');
    assert.deepEqual(ties.map(t => t.id), ['association-class:job', 'association-class:assignment'], v);
    ties.forEach(t => tieClear(g, t, v));
    assert.deepEqual(check(m, v).map(x => x.message), [], `${v}: the check is clean`);
  }
  // one association class alone still meets its line at the middle, past the label (the first test): nothing in its way
  const one = model(), g = layout(one, 'v'), tie = g.edges.find(e => e.id === 'association-class:job');
  tieClear(g, tie, 'one');
});

test('an association class in a package beside one end of its association: its dashed line runs along no border of the package, laid out down and right (audit 65)', () => {
  const m = dir => ({ schemaVersion: 2, nodes: [{ id: 'p', type: 'uml.Package', label: 'P' }, { id: 'q', type: 'uml.Package', label: 'Q' },
    { id: 'a', type: 'uml.Class', label: 'A', parent: 'p' }, { id: 'c', type: 'uml.Class', label: 'C', parent: 'p', props: { associationClass: 'ab' } },
    { id: 'b', type: 'uml.Class', label: 'B', parent: 'q' }, { id: 'z', type: 'uml.Class', label: 'Z', parent: 'q' }],
  edges: [{ id: 'ab', type: 'uml.Association', from: 'a', to: 'b', label: 'x' }],
  views: [{ id: 'w', diagram: 'uml.class', direction: dir, nodeIds: ['p', 'q', 'a', 'b', 'c', 'z'] }] });
  for (const dir of ['down', 'right']) {
    const g = layout(m(dir), 'w'), tie = g.edges.find(e => e.id === 'association-class:c');
    tieClear(g, tie, dir);
    g.families.forEach(f => tie.pts.slice(1).forEach((q, i) => { const p = tie.pts[i], v = p[0] === q[0], k = v ? 0 : 1;
      const lo = Math.max(Math.min(p[1 - k], q[1 - k]), v ? f.y : f.x), hi = Math.min(Math.max(p[1 - k], q[1 - k]), v ? f.y + f.h : f.x + f.w);
      assert.ok(!(hi - lo > 4 && (v ? [f.x, f.x + f.w] : [f.y, f.y + f.h]).some(u => Math.abs(p[k] - u) < 8)), `${dir}: ${JSON.stringify(tie.pts)} runs along a border of ${f.id}`); }));
    assert.deepEqual(check(m(dir), 'w').map(x => x.message), [], `${dir}: the check is clean`);
  }
});

test('deleting an association leaves its class a plain class: no associationClass, no rule broken; a diff draws the deleted line with its class (audit 65)', () => {
  const m = model(), m2 = apply(m, [{ op: 'delete', id: 'works' }]);
  assert.deepEqual(m2.nodes.find(n => n.id === 'job').props, {});
  assert.deepEqual(validate(m2), []);
  assert.deepEqual(layout(m2, 'v').edges, []);
  // a class of no type, which the class view draws as a class
  const u = model(); delete u.nodes[2].type; const u2 = apply(u, [{ op: 'delete', id: 'works' }]);
  assert.deepEqual(u2.nodes.find(n => n.id === 'job').props, {});
  assert.deepEqual(validate(u2).filter(p => p.rule === 'association-class'), []);
  // deleting the class's end takes the association and so the field
  const e2 = apply(model(), [{ op: 'delete', id: 'company' }]);
  assert.equal(e2.nodes.find(n => n.id === 'job').props.associationClass, undefined);
  // the diff: the deleted association comes back with its class tied to it, the class marked changed
  const d = diff(m, m2).model;
  assert.equal(d.nodes.find(n => n.id === 'job').props.associationClass, 'works');
  assert.deepEqual(layout(d, 'v').edges.map(e => e.id), ['works', 'association-class:job']);
  assert.equal(d.nodes.find(n => n.id === 'job').change, 'changed');
});

test('an association a view holds as its own line: drawn with its class, and the rule and the panel field take it as the view does (audit 65)', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'a', type: 'uml.Class', label: 'A' }, { id: 'b', type: 'uml.Class', label: 'B' }, { id: 'c', type: 'uml.Class', label: 'C', props: { associationClass: 'ab' } }], edges: [],
    views: [{ id: 'v', diagram: 'uml.class', nodeIds: ['a', 'b', 'c'], edges: [{ id: 'ab', type: 'uml.Association', from: 'a', to: 'b', label: 'x' }] }] };
  assert.deepEqual(layout(m, 'v').edges.map(e => e.id), ['ab', 'association-class:c']);
  assert.deepEqual(validate(m), []);
  const field = diagramOf({ diagram: 'uml.class' }).edits.field;
  assert.deepEqual(field(m, m.views[0], 'c', 'props.associationClass', 'x'), [{ op: 'set', id: 'c', path: 'props.associationClass', value: 'ab' }]);
  // another class view, which does not hold it: shows the class without its association, a warning, not an error
  m.views.push({ id: 'w', diagram: 'uml.class', nodeIds: ['a', 'b', 'c'] });
  assert.deepEqual(validate(m).map(p => p.level + ' ' + p.message), ['warning association-class: view "w" shows "C" but does not draw its association ab']);
  assert.match(field(m, m.views[1], 'c', 'props.associationClass', 'x').error, /^association-class: no association/);
});

test('a tie whose way round has to cross a line takes it rather than run through a card, laid out right and down (audit 66)', () => {
  // tieDraw weighed a card entered the same as a line crossed, so a way round with one crossing lost to a path through a card
  const C = (id, label) => ({ id, type: 'uml.Class', label }), A = (id, from, to) => ({ id, type: 'uml.Association', from, to });
  const right = { schemaVersion: 2,
    nodes: [C('c0', 'Class0'), C('c1', 'Class1'), { ...C('c3', 'Class3'), members: [{ id: 'c3.a', type: 'uml.Property', label: 'attr', props: { valueType: 'String' } }] }, C('c4', 'Class4'), C('c5', 'Class5'), { ...C('ac0', 'Assoc0'), props: { associationClass: 'e0' } }],
    edges: [A('e0', 'c3', 'c0'), A('e2', 'c0', 'c1'), A('e3', 'c4', 'c5'), A('e5', 'c5', 'c0'), A('e6', 'c3', 'c5'), A('e7', 'c3', 'c1')],
    views: [{ id: 'v', diagram: 'uml.class', nodeIds: ['c0', 'c1', 'c3', 'c4', 'c5', 'ac0'] }] };
  const down = { schemaVersion: 2,
    nodes: [C('c0', 'Class0'), C('c1', 'Class1'), C('c2', 'Class2'), C('c3', 'Class3'), { ...C('ac0', 'Assoc0'), props: { associationClass: 'e1' } }],
    edges: [{ id: 'e0', type: 'uml.Generalization', from: 'c0', to: 'c2' }, A('e1', 'c2', 'c0'), A('e3', 'c2', 'c3'), A('e4', 'c3', 'c0')],
    views: [{ id: 'v', diagram: 'uml.class', direction: 'down', nodeIds: ['c0', 'c1', 'c2', 'c3', 'ac0'] }] };
  for (const [name, m] of [['right', right], ['down', down]]) {
    assert.deepEqual(validate(m).filter(p => p.level === 'error'), [], name);
    const g = layout(m, 'v'); tieClear(g, g.edges.find(e => e.id === 'association-class:ac0'), name);
    assert.deepEqual(check(m, 'v').map(x => x.message).filter(x => /passes through card/.test(x)), [], `${name}: no line through a card`);
  }
});

test('hiding a class at an end of an association the view holds as its own line takes the association, and so the field, as a delete does (audit 66)', () => {
  const m = { schemaVersion: 2, nodes: [{ id: 'person', type: 'uml.Class', label: 'Person' }, { id: 'company', type: 'uml.Class', label: 'Company' }, { id: 'job', type: 'uml.Class', label: 'Job', props: { associationClass: 'works' } }], edges: [],
    views: [{ id: 'v', diagram: 'uml.class', nodeIds: ['person', 'company', 'job'], edges: [{ id: 'works', type: 'uml.Association', from: 'person', to: 'company', label: 'works for' }] }] };
  for (const id of ['person', 'company']) {
    const h = apply(m, [{ op: 'hide', id, view: 'v' }]);
    assert.deepEqual([h.views[0].edges, h.nodes.find(n => n.id === 'job').props], [[], {}], id);
    assert.deepEqual(validate(h), [], id);
    assert.deepEqual(h.nodes.find(n => n.id === 'job').props, apply(m, [{ op: 'delete', id }]).nodes.find(n => n.id === 'job').props, `${id}: as a delete`);
  }
  // hiding the class itself leaves the association, and a model association keeps its class when a view hides an end
  assert.deepEqual(apply(m, [{ op: 'hide', id: 'job', view: 'v' }]).views[0].edges.map(e => e.id), ['works']);
  const mm = model(), hm = apply(mm, [{ op: 'hide', id: 'person', view: 'v' }]);
  assert.equal(hm.nodes.find(n => n.id === 'job').props.associationClass, 'works');
});

// the tie's way round is bounded (audit 65 review): its grid is at most TIE_CELLS cells, and a layout's ties share TIE_WORK
// of work; past either a tie is drawn its fixed way, as before audit 65. A view as the layout draws a large one: n associations
// down the page, their classes in a column below them all, so each tie's way round spans the view
const stacked = n => { const nodes = [], edges = [];
  for (let i = 0; i < n; i++) { const y = i * 100; nodes.push({ id: 'a' + i, x: 0, y, w: 96, h: 48 }, { id: 'b' + i, x: 228, y, w: 96, h: 48 });
    edges.push({ id: 'e' + i, pts: [[96, y + 24], [228, y + 24]], lbl: { x: 140, y: y + 6, w: 40, h: 14 } }); }
  for (let i = 0; i < n; i++) { const c = { id: 'c' + i, x: 0, y: n * 100 + i * 70, w: 96, h: 48 }; nodes.push(c); edges.push({ id: 'association-class:c' + i, type: 'tie.AssociationClass', tie: 'e' + i, t: c }); }
  return { nodes, edges, bounds: { x: -50, y: -50, w: 500, h: n * 170 + 100 } }; };
const tieEnds = (g, where) => g.edges.filter(e => e.type === 'tie.AssociationClass').forEach(t => { const a = g.edges.find(e => e.id === t.tie);
  assert.ok(onBorder(t.t, t.pts[0]), `${where}: ${t.id} leaves its class box's border`); assert.ok(onLine(a.pts, t.pts.at(-1)), `${where}: ${t.id} ends on its association's line`); });

test('the ties of a large class view: drawing them at twice the size takes at most a small multiple of the time, each still from its box to its line (timed, audit 65 review) (timed)', () => {
  const tieDraw = classTies.tieDraw, time = n => { let best = Infinity; for (let r = 0; r < 3; r++) { const g = stacked(n), t = performance.now(); tieDraw(g); best = Math.min(best, performance.now() - t); tieEnds(g, `${n}`); } return best; };
  time(10); // warm
  const t1 = time(50), t2 = time(100);
  assert.ok(t2 <= 3 * t1 + 20, `100 associations took ${t2.toFixed(0)} ms, 50 took ${t1.toFixed(0)} ms: more than 3 times`);
  // past the work, a tie is drawn its fixed way: the same as with no work at all
  const g = stacked(100), fixed = stacked(100), b = { left: classTies.TIE_WORK }; tieDraw(g, b); tieDraw(fixed, { left: 0 });
  assert.ok(b.left <= 0, 'the work ran out');
  const last = id => g.edges.find(e => e.id === id).pts, fix = id => fixed.edges.find(e => e.id === id).pts;
  assert.deepEqual(last('association-class:c99'), fix('association-class:c99'));
  assert.notDeepEqual(last('association-class:c0'), fix('association-class:c0'), 'the first ties, before it ran out, go round');
});

test('a huge class view: a tie whose way round would pass TIE_CELLS is drawn its fixed way, without a throw (audit 65 review)', () => {
  // 90,000 cards with room between them, the class among them and its association round the field's top and right
  const field = () => { const nodes = [], k = 300;
    for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) nodes.push({ id: `n${i}_${j}`, x: 40 + i * 60, y: 40 + j * 50, w: 20, h: 14 });
    const S = 40 + k * 60, c = { id: 'c', x: 40 + 60 * 150 + 24, y: 40 + 50 * 150 + 2, w: 12, h: 10 }; nodes.push(c);
    return { nodes, edges: [{ id: 'a', pts: [[10, 20], [S, 20], [S, S]], lbl: { x: 100, y: 5, w: 30, h: 10 } }, { id: 'association-class:c', type: 'tie.AssociationClass', tie: 'a', t: c }], bounds: { x: 0, y: 0, w: S + 200, h: S + 200 } }; };
  const g = field(), fixed = field(), b = { left: classTies.TIE_WORK };
  assert.doesNotThrow(() => classTies.tieDraw(g, b));
  classTies.tieDraw(fixed, { left: 0 });
  assert.ok(b.left > 0, 'the cells, not the work, stopped it');
  assert.deepEqual(g.edges[1].pts, fixed.edges[1].pts);
  tieEnds(g, 'huge');
});

test('check.mjs: a type that declares some refs keeps the hand list\'s checks of the fields it does not declare (class, sequence, BPMN; audit 65)', async () => {
  const { check } = await import('../docs/diagrams/examples/check.mjs');
  const read = f => JSON.parse(readFileSync(new URL(`./fixtures/${f}`, import.meta.url)));
  for (const [f, d] of [['uml-class.json', 'uml.class'], ['mcp-sequence.json', 'uml.sequence'], ['bookshop-order-to-shipment.json', 'bpmn']]) {
    const m = read(f); assert.deepEqual(check(m, d), [], f);
    const x = [...m.nodes, ...m.edges].find(n => n && n.type); x.props = { ...x.props, references: 'nope' };
    assert.ok(check(m, d).includes(`${x.id}.props.references: "nope" is not an element`), `${f}: ${check(m, d)}`);
  }
  // a declared field still checked by its declaration: a class's association class, of type uml.Class and of no type
  const m = read('uml-class.json'), c = m.nodes.find(n => n.type === 'uml.Class'); c.props = { ...c.props, associationClass: 'nope' };
  assert.ok(check(m, 'uml.class').includes(`${c.id}.props.associationClass: "nope" is not an element`));
  delete c.type; assert.ok(check(m, 'uml.class').includes(`${c.id}.props.associationClass: "nope" is not an element`));
});

test('the "Association class of" field refuses an association another class already names, as the rule does, so the edit never leaves validate() failing (audit 72)', () => {
  const field = diagramOf({ diagram: 'uml.class' }).edits.field, m = model();
  m.nodes.push({ id: 'contract', type: 'uml.Class', label: 'Contract' }); m.views[0].nodeIds.push('contract');
  assert.deepEqual(validate(m), []);
  for (const typed of ['works', 'works for', ' works ']) {
    const r = field(m, m.views[0], 'contract', 'props.associationClass', typed);
    assert.equal(r.error, 'association-class: association works has its class already ("Job"), and an association has one class', typed);
  }
  // the class that names it may name it again; a second association is free; a class that does not count (an interface) holds nothing
  assert.deepEqual(field(m, m.views[0], 'job', 'props.associationClass', 'works'), [{ op: 'set', id: 'job', path: 'props.associationClass', value: 'works' }]);
  const two = model(); two.edges.push({ id: 'owns', type: 'uml.Association', from: 'person', to: 'company', label: 'owns' }); two.nodes.push({ id: 'contract', type: 'uml.Class', label: 'Contract' });
  const ok = field(two, two.views[0], 'contract', 'props.associationClass', 'owns');
  assert.deepEqual(ok, [{ op: 'set', id: 'contract', path: 'props.associationClass', value: 'owns' }]);
  assert.deepEqual(validate(apply(two, ok)).filter(p => p.level === 'error'), []);
  const kind = model(); kind.nodes[2].type = 'uml.Interface'; kind.nodes.push({ id: 'contract', type: 'uml.Class', label: 'Contract' });
  assert.ok(Array.isArray(field(kind, kind.views[0], 'contract', 'props.associationClass', 'works')));
});

test('clearing props.associationClass with "" or whitespace clears the field even when an unnamed association exists', async () => {
  const { execFileSync } = await import('node:child_process');
  const { resolve } = await import('node:path');
  const T = diagramOf({ diagram: 'uml.class' });
  const base = model();
  base.edges.push({ id: 'unnamed', type: 'uml.Association', from: 'person', to: 'company' });
  const noUnnamed = model();

  for (const m of [base, noUnnamed]) {
    for (const val of ['', '   ', '\t\n ']) {
      for (const path of ['props.associationClass', ['props', 'associationClass']]) {
        const cmds = T.edits.field(m, m.views[0], 'job', path, val);
        assert.deepEqual(cmds, [{ op: 'set', id: 'job', path: 'props.associationClass', value: undefined }], `${JSON.stringify(val)} ${JSON.stringify(path)}`);
        const cleared = apply(m, cmds);
        assert.deepEqual(cleared.nodes.find(n => n.id === 'job').props, {});
        assert.deepEqual(validate(cleared), []);
      }
    }
  }
  assert.equal(T.edits.field(base, base.views[0], 'job', 'props.associationClass', undefined), null);

  for (const val of ['', '   ']) {
    const res = JSON.parse(execFileSync(process.execPath, [resolve('umlimator_edit.mjs')], {
      input: JSON.stringify({ model: base, steps: [{ tool: 'set_field', view: 'v', id: 'job', path: 'props.associationClass', value: val }] }),
      encoding: 'utf8',
    }));
    assert.equal(res.model.nodes.find(n => n.id === 'job').props.associationClass, undefined, JSON.stringify(val));
    assert.deepEqual(validate(res.model), [], JSON.stringify(val));
  }
});

test('audit 85 #7: diff marks and draws added, cleared, re-pointed, removed, and retyped tie.AssociationClass edges cleanly', () => {
  const mkPair = () => ({
    schemaVersion: 2,
    nodes: [
      { id: 'person', type: 'uml.Class', label: 'Person' },
      { id: 'company', type: 'uml.Class', label: 'Company' },
      { id: 'asset', type: 'uml.Class', label: 'Asset' },
      { id: 'job', type: 'uml.Class', label: 'Job', props: { associationClass: 'works' } },
      { id: 'other', type: 'uml.Class', label: 'Other' },
    ],
    edges: [
      { id: 'works', type: 'uml.Association', from: 'person', to: 'company', label: 'works for' },
      { id: 'owns', type: 'uml.Association', from: 'person', to: 'asset', label: 'owns' },
    ],
    views: [
      { id: 'v', diagram: 'uml.class', nodeIds: ['person', 'company', 'asset', 'job', 'other'] },
      { id: 'vOther', diagram: 'uml.class', nodeIds: ['person', 'asset', 'other'] },
      { id: 'vPkg', diagram: 'uml.package', nodeIds: ['person', 'company', 'job'] },
    ],
  });

  const tiesIn = (m, vid = 'v') => layout(m, vid).edges.filter(e => e.type === 'tie.AssociationClass');

  // 1. Added props.associationClass on an existing class
  {
    const a = mkPair();
    a.nodes.find(n => n.id === 'job').props = {};
    const b = mkPair();
    const d = diff(a, b);
    assert.ok(d.views.includes('v'));
    assert.ok(!d.views.includes('vOther'));
    const ties = tiesIn(d.model, 'v');
    assert.equal(ties.length, 1);
    assert.equal(ties[0].id, 'association-class:job');
    assert.equal(ties[0].change, 'added');
    assert.equal(d.model.views.find(v => v.id === 'v').diffMarks?.gone, undefined);
  }

  // 2. Cleared props.associationClass while class and association remain
  {
    const a = mkPair();
    const b = mkPair();
    b.nodes.find(n => n.id === 'job').props = {};
    const d = diff(a, b);
    assert.ok(d.views.includes('v'));
    assert.equal(d.model.views.find(v => v.id === 'vOther').diffMarks, undefined);
    assert.equal(d.model.views.find(v => v.id === 'vPkg').diffMarks, undefined);
    const vDiff = d.model.views.find(v => v.id === 'v');
    assert.ok(vDiff.diffMarks?.gone?.some(g => g.type === 'tie.AssociationClass' && g.tie === 'works' && g.to === 'job'));
    const g = layout(d.model, 'v');
    const ties = g.edges.filter(e => e.type === 'tie.AssociationClass');
    assert.equal(ties.length, 1);
    assert.equal(ties[0].id, 'association-class:job');
    assert.equal(ties[0].change, 'removed');
    assert.ok(ties[0].pts.length >= 2);
    const svg = svgOf(g);
    assert.match(svg, /removed/);
  }

  // 3. Re-pointed props.associationClass from works -> owns (both added live tie and removed old ghost tie without id clash)
  {
    const a = mkPair();
    const b = mkPair();
    b.nodes.find(n => n.id === 'job').props = { associationClass: 'owns' };
    const d = diff(a, b);
    const ties = tiesIn(d.model, 'v');
    assert.equal(ties.length, 2);
    assert.equal(new Set(ties.map(t => t.id)).size, 2);
    const addedTie = ties.find(t => t.tie === 'owns');
    const removedTie = ties.find(t => t.tie === 'works');
    assert.equal(addedTie.id, 'association-class:job');
    assert.equal(addedTie.change, 'added');
    assert.equal(removedTie.change, 'removed');
    assert.ok(removedTie.id.startsWith('association-class:job~old'));
  }

  // 4. Association deleted via apply() (so refs drop props.associationClass too)
  {
    const a = mkPair();
    const b = apply(a, [{ op: 'delete', id: 'works' }]);
    const d = diff(a, b);
    const ties = tiesIn(d.model, 'v');
    assert.equal(ties.length, 1);
    assert.equal(ties[0].tie, 'works');
    assert.equal(ties[0].change, 'removed');
  }

  // 5. Association class deleted, class hidden, or endpoint hidden (no duplicate ghost tie)
  {
    const a = mkPair();
    for (const b of [
      apply(a, [{ op: 'delete', id: 'job' }]),
      (() => { const m = structuredClone(a); m.views[0].nodeIds = ['person', 'company', 'asset', 'other']; return m; })(),
      (() => { const m = structuredClone(a); m.views[0].nodeIds = ['person', 'asset', 'job', 'other']; return m; })(),
    ]) {
      const d = diff(a, b);
      const ties = tiesIn(d.model, 'v');
      assert.equal(ties.length, 1);
      assert.equal(ties[0].change, 'removed');
      assert.equal(ties[0].id, 'association-class:job');
    }
  }

  // 6. Association class changed away from uml.Class (e.g., to uml.Interface)
  {
    const a = mkPair();
    const b = mkPair();
    b.nodes.find(n => n.id === 'job').type = 'uml.Interface';
    const d = diff(a, b);
    const ties = tiesIn(d.model, 'v');
    assert.equal(ties.length, 1);
    assert.equal(ties[0].change, 'removed');
  }
});

test('audit 88 [8]: classField refuses non-empty props.associationClass on non-class elements while allowing clearing and untyped/uml.Class', async () => {
  const { spawnSync } = await import('node:child_process');
  const edit = (model, step) => JSON.parse(spawnSync(process.execPath, [new URL('../umlimator_edit.mjs', import.meta.url).pathname], {
    input: JSON.stringify({ model, steps: [step] }),
    encoding: 'utf8',
  }).stdout);
  const T = diagramOf({ diagram: 'uml.class' });

  const m = {
    schemaVersion: 2,
    nodes: [
      { id: 'person', type: 'uml.Class', label: 'Person' },
      { id: 'company', type: 'uml.Class', label: 'Company' },
      { id: 'cls', type: 'uml.Class', label: 'Contract', members: [{ id: 'cls.rate', type: 'uml.Property', label: 'rate' }] },
      { id: 'raw', label: 'Untitled' },
      { id: 'iface', type: 'uml.Interface', label: 'Payable', props: { associationClass: 'works' } },
      { id: 'en', type: 'uml.Enumeration', label: 'Status' },
      { id: 'dt', type: 'uml.DataType', label: 'Money' },
      { id: 'pkg', type: 'uml.Package', label: 'HR' },
      { id: 'cmt', type: 'uml.Comment', label: 'Note' },
    ],
    edges: [
      { id: 'works', type: 'uml.Association', from: 'person', to: 'company', label: 'works for' },
    ],
    views: [
      { id: 'v', diagram: 'uml.class', nodeIds: ['person', 'company', 'cls', 'raw', 'iface', 'en', 'dt', 'pkg', 'cmt'] },
    ],
  };
  const v = m.views[0];

  for (const id of ['iface', 'en', 'dt', 'pkg', 'cmt', 'works', 'cls.rate', 'missing']) {
    for (const p of ['props.associationClass', ['props', 'associationClass']]) {
      const r = T.edits.field(m, v, id, p, 'works');
      assert.ok(r && /^association-class: .*: only a class is an association class$/.test(r.error), `${id} (${JSON.stringify(p)}): ${JSON.stringify(r)}`);
    }
    if (id !== 'missing') {
      assert.match(edit(m, { tool: 'set_field', view: 'v', id, path: 'props.associationClass', value: 'works' }).error, /^set_field: association-class: .*: only a class is an association class$/);
    }
  }
  // Pre-existing invalid props.associationClass on a non-class can still be cleared cleanly
  assert.deepEqual(T.edits.field(m, v, 'iface', 'props.associationClass', ''), [{ op: 'set', id: 'iface', path: 'props.associationClass', value: undefined }]);
  assert.deepEqual(T.edits.field(m, v, 'iface', 'props.associationClass', '   '), [{ op: 'set', id: 'iface', path: 'props.associationClass', value: undefined }]);
  assert.equal(T.edits.field(m, v, 'iface', 'props.associationClass', null), null);
  const cleared = edit(m, { tool: 'set_field', view: 'v', id: 'iface', path: 'props.associationClass', value: '' });
  assert.equal(cleared.error, undefined);
  assert.equal(cleared.model.nodes.find(n => n.id === 'iface').props?.associationClass, undefined);

  // uml.Class and untyped nodes still accept valid associations
  assert.deepEqual(T.edits.field(m, v, 'cls', 'props.associationClass', 'works'), [{ op: 'set', id: 'cls', path: 'props.associationClass', value: 'works' }]);
  assert.deepEqual(T.edits.field(m, v, 'raw', 'props.associationClass', 'works for'), [{ op: 'set', id: 'raw', path: 'props.associationClass', value: 'works' }]);
});

test('audit 91 [6]: assocClassProblems and classField resolve member endpoints to their owning class', async () => {
  const { execFileSync } = await import('node:child_process');
  const { resolve } = await import('node:path');
  const T = diagramOf({ diagram: 'uml.class' });
  const edit = (model, step) => JSON.parse(execFileSync(process.execPath, [resolve('umlimator_edit.mjs')], {
    input: JSON.stringify({ model, steps: [step] }),
    encoding: 'utf8',
  }));

  const mk = (from, to, extraNodes = [], extraEdges = [], viewEdges) => ({
    schemaVersion: 2,
    nodes: [
      { id: 'a', type: 'uml.Class', label: 'A', members: [{ id: 'a.p', type: 'uml.Property', label: 'ap' }] },
      {
        id: 'ac', type: 'uml.Class', label: 'Job',
        members: [
          { id: 'ac.p', type: 'uml.Property', label: 'x', members: [{ id: 'ac.p.sub', type: 'uml.Property', label: 'deep' }] },
          { id: 'ac.op', type: 'uml.Operation', label: 'run' },
        ],
      },
      ...extraNodes,
    ],
    edges: [
      { id: 'e1', type: 'uml.Association', from, to },
      ...extraEdges,
    ],
    views: [{
      id: 'vc', diagram: 'uml.class',
      nodeIds: ['a', 'ac', ...extraNodes.map(n => n.id)],
      ...(viewEdges ? { edges: viewEdges } : {}),
    }],
  });

  // Member endpoints on either from or to, nested members, and view-own associations are all rejected
  for (const [from, to] of [['a', 'ac.p'], ['ac.p', 'a'], ['a', 'ac.p.sub'], ['ac.op', 'a']]) {
    const base = mk(from, to);
    assert.match(T.edits.field(base, base.views[0], 'ac', 'props.associationClass', 'e1')?.error || '', /^association-class:.*an end of/);
    assert.match(edit(base, { tool: 'set_field', view: 'vc', id: 'ac', path: 'props.associationClass', value: 'e1' }).error || '', /^set_field: association-class:/);

    const badModel = mk(from, to);
    badModel.nodes[1].props = { associationClass: 'e1' };
    const probs = validate(badModel).filter(p => p.rule === 'association-class');
    assert.equal(probs.length, 1);
    assert.equal(probs[0].level, 'error');
    assert.deepEqual(probs[0].ids, ['ac', 'e1']);
    assert.match(probs[0].message, /"Job" is an end of its own association e1/);
    const [els] = tablesOf(mapContext(badModel), badModel.views[0], layout(badModel, 'vc'));
    assert.match(els.rows.find(r => r.includes('<b>Job</b>')), /<td>Class<\/td>/);
  }

  // View-own uml.Association ending on ac's member is also rejected
  const ownM = mk('a', 'ac', [], [], [{ id: 'eOwn', type: 'uml.Association', from: 'a', to: 'ac.op' }]);
  ownM.edges = [];
  assert.match(T.edits.field(ownM, ownM.views[0], 'ac', 'props.associationClass', 'eOwn')?.error || '', /^association-class:.*an end of/);
  ownM.nodes[1].props = { associationClass: 'eOwn' };
  assert.equal(validate(ownM).filter(p => p.rule === 'association-class' && p.level === 'error').length, 1);

  // Sibling: an invalid class owning a member endpoint of e2 does not block an unrelated class from claiming e2
  const siblingM = mk('a.p', 'b', [{ id: 'b', type: 'uml.Class', label: 'B' }]);
  siblingM.nodes[0].props = { associationClass: 'e1' };
  assert.deepEqual(T.edits.field(siblingM, siblingM.views[0], 'ac', 'props.associationClass', 'e1'), [{ op: 'set', id: 'ac', path: 'props.associationClass', value: 'e1' }]);

  // Control: association ending on a member of another class (b.p) works as an association class for ac
  const okM = mk('a', 'b.p', [{ id: 'b', type: 'uml.Class', label: 'B', members: [{ id: 'b.p', type: 'uml.Property', label: 'bp' }] }]);
  const cmds = T.edits.field(okM, okM.views[0], 'ac', 'props.associationClass', 'e1');
  assert.deepEqual(cmds, [{ op: 'set', id: 'ac', path: 'props.associationClass', value: 'e1' }]);
  const okAfter = apply(okM, cmds);
  assert.deepEqual(validate(okAfter), []);
  assert.ok(layout(okAfter, 'vc').edges.some(e => e.id === 'association-class:ac'));
  const [okEls] = tablesOf(mapContext(okAfter), okAfter.views[0], layout(okAfter, 'vc'));
  assert.match(okEls.rows.find(r => r.includes('<b>Job</b>')), /<td>Association class<\/td>/);
});

test('audit 95 [1]: assocClassProblems allows diff-removed association edges and suppresses spurious view warnings across views', () => {
  const mk = (viewEdges = false, extra = {}) => ({
    schemaVersion: 2,
    nodes: [
      { id: 'A', type: 'uml.Class', label: 'Student' },
      { id: 'B', type: 'uml.Class', label: 'Course' },
      { id: 'AC', ...(extra.untypedAC ? {} : { type: 'uml.Class' }), label: 'Enrollment', props: { associationClass: 'a1' } },
    ],
    edges: viewEdges ? [] : [{ id: 'a1', type: 'uml.Association', from: 'A', to: 'B' }],
    views: [{ id: 'v1', diagram: 'uml.class', title: 'Main', nodeIds: ['A', 'B', 'AC'], ...(viewEdges ? { edges: [{ id: 'a1', type: 'uml.Association', from: 'A', to: 'B' }] } : {}) }],
  });

  // 1-2: Deleting the association or its endpoint cleans AC in m1 while diff restores removed a1 + AC.props.associationClass
  for (const ops of [[{ op: 'delete', id: 'a1' }], [{ op: 'delete', id: 'B' }]]) {
    const m0 = mk(), m1 = apply(m0, ops), d = diff(m0, m1);
    assert.deepEqual(validate(d.model), [], JSON.stringify(ops));
  }

  // 3a-3b: View-own association deleted, or its endpoint hidden from view
  {
    const m0 = mk(true), m1 = structuredClone(m0);
    m1.views[0].edges = [];
    delete m1.nodes[2].props.associationClass;
    assert.deepEqual(validate(diff(m0, m1).model), []);
  }
  {
    const m0 = mk(true), m1 = apply(m0, [{ op: 'hide', id: 'B', view: 'v1' }]);
    assert.deepEqual(validate(diff(m0, m1).model), []);
  }

  // 4-6: Hiding AC, or adding extra class views showing only AC or only A and B, emits no spurious warnings
  for (const mutate of [
    m => apply(m, [{ op: 'delete', id: 'a1' }, { op: 'hide', id: 'AC', view: 'v1' }]),
    m => { const m1 = apply(m, [{ op: 'delete', id: 'a1' }]); m1.views.push({ id: 'v2', diagram: 'uml.class', title: 'V2', nodeIds: ['AC'] }); return m1; },
    m => { const m1 = apply(m, [{ op: 'delete', id: 'a1' }]); m1.views.push({ id: 'v2', diagram: 'uml.class', title: 'V2', nodeIds: ['A', 'B'] }); return m1; },
  ]) {
    const m0 = mk(), m1 = mutate(m0), d = diff(m0, m1);
    assert.deepEqual(validate(d.model), []);
  }

  // 7: Retyping A to a package that owns B (holdsLine hides a1) alongside deleting a1
  {
    const m0 = mk(), m1 = apply(m0, [{ op: 'delete', id: 'a1' }]);
    m1.nodes[0].type = 'uml.Package';
    m1.nodes[1].parent = 'A';
    assert.deepEqual(validate(diff(m0, m1).model), []);
  }

  // 8: Untyped association class with deleted association
  {
    const m0 = mk(false, { untypedAC: true }), m1 = apply(m0, [{ op: 'delete', id: 'a1' }]);
    assert.deepEqual(validate(diff(m0, m1).model), []);
  }

  // Negative controls: added or unchanged live AC pointing to a removed edge still errors;
  // hiding a live AC in view.nodeOverrides warns when its live association is drawn
  {
    const badAdded = {
      schemaVersion: 2,
      nodes: [
        { id: 'A', type: 'uml.Class', label: 'A' },
        { id: 'B', type: 'uml.Class', label: 'B' },
        { id: 'AC', type: 'uml.Class', label: 'AC', change: 'added', props: { associationClass: 'a1' } },
      ],
      edges: [{ id: 'a1', type: 'uml.Association', from: 'A', to: 'B', change: 'removed' }],
      views: [{ id: 'v1', diagram: 'uml.class', nodeIds: ['A', 'B', 'AC'] }],
    };
    assert.deepEqual(validate(badAdded).map(p => [p.rule, p.level]), [['association-class', 'error']]);

    const hiddenLiveAC = {
      schemaVersion: 2,
      nodes: [
        { id: 'A', type: 'uml.Class', label: 'A' },
        { id: 'B', type: 'uml.Class', label: 'B' },
        { id: 'AC', type: 'uml.Class', label: 'AC', props: { associationClass: 'a1' } },
      ],
      edges: [{ id: 'a1', type: 'uml.Association', from: 'A', to: 'B' }],
      views: [{ id: 'v1', diagram: 'uml.class', nodeIds: ['A', 'B', 'AC'], nodeOverrides: { AC: { change: 'removed' } } }],
    };
    assert.deepEqual(validate(hiddenLiveAC).map(p => [p.rule, p.level]), [['association-class', 'warning']]);
  }
});
