// Stories (#69): validate() checks each step against its view, with no browser. Playing them: tests/stories.html.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validate } from '../lib/umlimator.js';
// the integration fixture holds typed views: the full bundle validates them, as the page draws them
import { validate as validateAll, layout as layoutAll } from '../lib/umlimator-all.js';

const fx = JSON.parse(readFileSync(new URL('./fixtures/integration.json', import.meta.url)));

test("the integration fixture's story is valid: steps on its views, naming their cards and lines", () => {
  assert.ok(fx.stories.length && fx.stories[0].steps.length === 5);
  assert.deepEqual(validateAll(fx), []);
});

test('validate() names what a story gets wrong, step by step: missing views, cards and lines are errors; a camera or duration it cannot use, warnings', () => {
  const m = { nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }], edges: [{ id: 'ab', from: 'a', to: 'b' }], views: [{ id: 'v', nodeIds: ['a', 'b'] }, { id: 'w', nodeIds: ['c'] }],
    stories: [
      { id: 's', steps: [
        { view: 'v', select: 'ab', highlight: ['a', 'ab', 'a->b#0', { type: 'node', id: 'zz' }], tour: ['a', 'b'], camera: { card: 'b', zoom: 2 } },
        { view: 'nope' },
        { view: 'w', select: 'a', highlight: ['ghost'], tour: ['c', 'b'], camera: { card: 'a' }, duration: -1 },
        { view: 'v', camera: 'close' }] },
      { id: 's', steps: [] }, { title: 'no id' }] };
  assert.deepEqual(validate(m).map(p => `${p.level} ${p.path}`), [
    'warning stories[0].steps[0].highlight[2]', // "a->b#0": the line from a to b has an id, so no line has that name (audit 11)
    'error stories[0].steps[0].highlight[3]', // a Ref is checked as an id is (audit 10)
    'error stories[0].steps[1].view',
    'error stories[0].steps[2].select',
    'error stories[0].steps[2].highlight[0]',
    'error stories[0].steps[2].tour[1]',
    'warning stories[0].steps[2].camera.card',
    'warning stories[0].steps[2].duration',
    'warning stories[0].steps[3].camera',
    'error stories[1].id',
    'error stories[1].steps',
    'error stories[2].id',
  ]);
  assert.match(validate(m)[3].message, /"a" is neither one of view "w"'s cards nor a line/);
  assert.deepEqual(validate({ ...m, stories: {} }).map(p => p.path), ['stories']);
});

test('audit 39: a step on a line its typed view does not draw is said for every type, as layout() draws it (not DFD and C4 alone)', async () => {
  const all = await import('../lib/umlimator-all.js'), said = m => all.validate(m).filter(p => p.path.startsWith('stories')).map(p => p.message);
  const two = (diagram, ty, lineTy, extra = {}) => ({ schemaVersion: 2, title: 'T', nodes: [{ id: 'a', type: ty, label: 'A', ...extra }, { id: 'b', type: ty, label: 'B', ...extra }],
    edges: [{ id: 'u', type: lineTy, from: 'a', to: 'b' }, { id: 'n', from: 'b', to: 'a' }], views: [{ id: 'v', diagram, nodeIds: ['a', 'b'] }],
    stories: [{ id: 's', title: 'S', steps: [{ view: 'v', select: 'u', highlight: ['n'] }] }] });
  const not = id => `"${id}" is no line of view "v": the view does not draw it`;
  for (const m of [two('uml.class', 'uml.Class', 'uml.Usage'), two('uml.package', 'uml.Package', 'uml.Association'), two('uml.object', 'uml.InstanceSpecification', 'uml.Dependency'),
    two('uml.profile', 'uml.Stereotype', 'uml.Usage'), two('er', 'er.Entity', 'uml.Association'), two('flowchart', 'flow.Process', 'uml.Association'),
    two('uml.information-flow', 'uml.Class', 'uml.Association'), two('mindmap', 'mindmap.Topic', 'uml.Dependency'), two('gcp', 'gcp.Product', 'uml.Dependency', { props: { icon: 'Cloud-Run' } })]) {
    const g = all.layout(m, 'v'), drew = new Set(g.edges.flatMap(e => (e.all || [e]).map(x => x._id)));
    assert.ok(!drew.has('u') && !drew.has('n'), `${m.views[0].diagram} draws neither`);
    assert.deepEqual(said(m), [not('u'), not('n')], m.views[0].diagram); }
  // a line the view does draw is fine: the type's own kind
  for (const m of [two('uml.class', 'uml.Class', 'uml.Association'), two('er', 'er.Entity', 'er.Relationship'), two('sysml.block-definition', 'sysml.Block', 'uml.Dependency')]) {
    m.stories[0].steps[0].highlight = []; assert.ok(all.layout(m, 'v').edges.some(e => e._id === 'u'), m.views[0].diagram); assert.deepEqual(said(m), [], m.views[0].diagram); }
  const bz = { schemaVersion: 2, nodes: [{ id: 'pool', type: 'bpmn.Participant', label: 'P' }, { id: 's', type: 'bpmn.StartEvent', label: 'S', parent: 'pool' }, { id: 'a', type: 'bpmn.Task', label: 'A', parent: 'pool' }, { id: 'e', type: 'bpmn.EndEvent', label: 'E', parent: 'pool' }],
    edges: [{ id: 'f1', type: 'bpmn.SequenceFlow', from: 's', to: 'a' }, { id: 'f2', type: 'bpmn.SequenceFlow', from: 'a', to: 'e' }, { id: 'u', type: 'uml.Dependency', from: 's', to: 'e' }],
    views: [{ id: 'v', diagram: 'bpmn', nodeIds: ['pool', 's', 'a', 'e'] }], stories: [{ id: 's', title: 'S', steps: [{ view: 'v', select: 'f1', highlight: ['u'] }] }] };
  assert.deepEqual(said(bz), [not('u')]);
  // every line of every typed view of the integration fixture and three examples: said not drawn exactly when layout() does not draw it (by its id, as a step selects it)
  for (const f of ['./fixtures/integration.json', '../examples/bookshop-schema.json', '../examples/bookshop-gcp.json', '../examples/fulfil-activity.json']) { // the fixture holds a typed view of every type
    const x = JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8')), ids = x.edges.map(e => e.id).filter(id => typeof id === 'string');
    for (const v of x.views.filter(v => v.diagram && v.diagram !== 'map')) {
      const g = all.layout(x, v.id), drew = new Set([...g.edges.flatMap(e => (e.all || [e]).map(r => r._id)), ...Object.keys(g.byId)]), y = { ...x, stories: [{ id: 's', title: 'S', steps: ids.map(id => ({ view: v.id, select: id })) }] };
      const by = new Map(all.validate(y).filter(p => p.path.startsWith('stories[0]')).map(p => [ids[+/steps\[(\d+)\]/.exec(p.path)[1]], p.message]));
      ids.forEach(id => { if (drew.has(id)) assert.ok(!by.has(id), `${f} ${v.id} ${id} is drawn: ${by.get(id)}`); else if (v.nodeIds.includes(x.edges.find(e => e.id === id).from) && v.nodeIds.includes(x.edges.find(e => e.id === id).to)) assert.ok(by.has(id), `${f} ${v.id} ${id} is not drawn`); }); } }
  // hostile: a model whose view cannot be laid out, odd ids and steps throw nothing
  const h = two('uml.class', 'uml.Class', 'uml.Usage'); h.edges.push(null, 7, { id: '__proto__', type: 'uml.Usage', from: 'a', to: 'b' }, { id: 'constructor', from: { x: 1 }, to: [] });
  h.views[0].nodeIds.push({ toString: 1 }, 'ghost'); h.stories[0].steps.push({ view: 'v', select: '__proto__', highlight: [null, 3, 'constructor', { type: 'edge', ids: ['toString'] }] });
  assert.ok(said(h).includes(not('__proto__')), said(h).join('\n'));
});

test('audit 40: a step on a communication view\'s message is fine: the view draws it as a row the page selects by its id', async () => {
  const all = await import('../lib/umlimator-all.js'), said = m => all.validate(m).filter(p => p.path.startsWith('stories'));
  const read = f => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8'));
  const m = read('./communication-minimal.json'), v = m.views[0].id, msgs = m.edges.filter(e => all.layout(m, v).byId[e.id]).map(e => e.id);
  assert.ok(msgs.length >= 2, 'the minimal model draws its messages as rows');
  m.stories = [{ id: 's', title: 'Walk', steps: [{ view: v, select: msgs[0] }, { view: v, highlight: msgs.slice(1) }] }];
  assert.deepEqual(said(m), []);
  // every message of the shipped communication views, selected and highlighted
  for (const f of ['../examples/checkout-communication.json', './fixtures/integration.json', './communication-stress.json']) {
    const x = read(f);
    for (const cv of x.views.filter(w => w.diagram === 'uml.communication')) {
      const g = all.layout(x, cv.id), ids = x.edges.map(e => e.id).filter(id => typeof id === 'string' && g.byId[id]);
      assert.ok(ids.length, `${f} ${cv.id} draws messages`);
      x.stories = [{ id: 's', title: 'S', steps: ids.map(id => ({ view: cv.id, select: id, highlight: [id] })) }];
      assert.deepEqual(said(x), [], `${f} ${cv.id}`); } }
  // hostile: a message id that names an Object.prototype key, and a line the view does not draw, still said
  const h = read('./communication-minimal.json'), e0 = h.edges.find(e => all.layout(h, v).byId[e.id]);
  h.edges.push({ id: 'toString', type: 'uml.Dependency', from: e0.from, to: e0.to });
  h.stories = [{ id: 's', title: 'S', steps: [{ view: v, select: e0.id, highlight: ['toString', '__proto__', 'constructor'] }] }];
  h.views[0].edges.push('toString'); // listed, but a dependency a communication view does not draw
  const got = said(h);
  assert.ok(!got.some(p => p.path.endsWith('.select')), JSON.stringify(got));
  assert.ok(got.some(p => p.path.endsWith('highlight[0]') && /"toString" is no line of view "v": the view does not draw it/.test(p.message)), JSON.stringify(got));
  assert.ok(got.every(p => p.level === 'error' && !/__proto__|constructor/.test(p.message) || /is neither one of view/.test(p.message) || /toString/.test(p.message)), JSON.stringify(got));
});

test('audit 39: a step names a line written in another view: no line of its own view, which does not draw it', async () => {
  const all = await import('../lib/umlimator-all.js');
  for (const [diagram, ty] of [[null, null], ['er', 'er.Entity'], ['dfd', 'dfd.Process'], ['flowchart', 'flow.Process'], ['c4.container', 'c4.Container']]) {
    const t = ty ? { type: ty } : {}, m = { schemaVersion: ty ? 2 : 1, nodes: [{ id: 'x', label: 'X', ...t }, { id: 'y', label: 'Y', ...t }], edges: [],
      views: [{ id: 'a', ...(diagram && { diagram }), nodeIds: ['x', 'y'] }, { id: 'b', ...(diagram && { diagram }), nodeIds: ['x', 'y'], edges: [{ id: 'only-in-b', from: 'x', to: 'y', ...(ty && { type: { er: 'er.Relationship', dfd: 'dfd.DataFlow', flowchart: 'flow.Flow', 'c4.container': 'c4.Relationship' }[diagram] }) }] }],
      stories: [{ id: 's', title: 'S', steps: [{ view: 'a', select: 'only-in-b' }, { view: 'b', select: 'only-in-b' }] }] };
    assert.ok(!all.layout(m, 'a').edges.some(e => e._id === 'only-in-b') && all.layout(m, 'b').edges.some(e => e._id === 'only-in-b'), String(diagram));
    assert.deepEqual(all.validate(m).filter(p => p.path.startsWith('stories')).map(p => `${p.path}: ${p.message}`),
      ['stories[0].steps[0].select: "only-in-b" is no line of view "a": it is written in view "b"'], String(diagram)); }
  // an id an inline line and a model line share stays the model's; an id written in no view or model is still an unknown one
  const m = { nodes: [{ id: 'x' }, { id: 'y' }], edges: [{ id: 'e', from: 'x', to: 'y' }], views: [{ id: 'a', nodeIds: ['x', 'y'] }, { id: 'b', nodeIds: ['x', 'y'], edges: [{ id: '__proto__', from: 'x', to: 'y' }] }],
    stories: [{ id: 's', title: 'S', steps: [{ view: 'a', select: 'e', highlight: ['__proto__', 'constructor', 'toString'] }] }] };
  assert.deepEqual(validate(m).filter(p => p.path.startsWith('stories')).map(p => p.message), ['"__proto__" is no line of view "a": it is written in view "b"',
    '"constructor" is neither one of view "a"\'s cards nor a line', '"toString" is neither one of view "a"\'s cards nor a line']);
});

test("a story's audience and chapters: validate() checks each chapter's steps as a story's, and says a chapter with no id, a repeated one, no steps or a step `at` the story lacks", () => {
  const m = { nodes: [{ id: 'a' }, { id: 'b' }], edges: [{ id: 'ab', from: 'a', to: 'b' }], views: [{ id: 'v', nodeIds: ['a', 'b'] }],
    stories: [{ id: 's', audience: 'business', steps: [{ view: 'v' }, { view: 'v', select: 'b' }], chapters: [{ id: 'c', title: 'Side', at: 1, steps: [{ view: 'v', select: 'ab' }] }] }] };
  assert.deepEqual(validate(m), []);
  const bad = structuredClone(m);
  bad.stories[0].audience = 3;
  bad.stories[0].chapters.push({ id: 'c', at: 2, steps: [{ view: 'v', select: 'zz' }] }, { id: 'd', at: -1, steps: [] }, { at: 0, steps: [{ view: 'v' }] });
  assert.deepEqual(validate(bad).map(p => `${p.level} ${p.path}`), [
    'warning stories[0].audience',
    'error stories[0].chapters[1].id',
    'warning stories[0].chapters[1].at',
    'error stories[0].chapters[1].steps[0].select',
    'error stories[0].chapters[2].steps',
    'warning stories[0].chapters[2].at',
    'error stories[0].chapters[3].id',
  ]);
  assert.deepEqual(validate({ ...m, stories: [{ ...m.stories[0], chapters: {} }] }).map(p => p.path), ['stories[0].chapters']);
});

test('audit 87 [28]: validate() accepts drawn container boxes and typed member parts in story steps and flags unknown or empty container Refs', () => {
  const readFix = name => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url)));

  // 1. Map view drawn box (`handle` in atlas-overview) accepted across select, highlight, tour, camera.card, badge Ref; stepIds remains cards-only
  const atlas = readFix('atlas-overview.json');
  const mvIdx = atlas.views.findIndex(v => v.id === 'machines');
  const atlasOk = structuredClone(atlas);
  atlasOk.views[mvIdx].tour = ['page', 'handle', 'mapstate'];
  atlasOk.views[mvIdx].containers.push({ id: 'emptyBox', label: 'Empty', nodeIds: [] });
  atlasOk.stories.push({
    id: 'box-story',
    steps: [
      { view: 'machines', select: 'handle', highlight: ['page', 'handle', { type: 'badge', container: 'handle', index: 0, value: 'x' }], tour: ['page', 'handle', 'mapstate'], camera: { card: 'handle', zoom: 1.4 } },
      { view: 'machines', select: { type: 'container', id: 'handle', view: 'machines' }, highlight: [{ type: 'container', id: 'handle', view: 'machines' }] },
    ],
  });
  const okMsgs = validate(atlasOk).filter(p => !p.path.endsWith('.emptyBox') && !/holds no cards: it is not drawn, nor its lines/.test(p.message));
  assert.deepEqual(okMsgs.filter(p => p.path.startsWith('stories') || p.path.startsWith(`views[${mvIdx}].tour`)), [], JSON.stringify(okMsgs));

  const atlasBad = structuredClone(atlasOk);
  atlasBad.views[mvIdx].stepIds = ['page', 'handle', 'mapstate'];
  atlasBad.views[mvIdx].tour = ['page', 'emptyBox'];
  atlasBad.stories.push({
    id: 'bad-refs',
    steps: [
      { view: 'machines', select: { type: 'container', id: 'NOPE' }, highlight: [{ type: 'container', id: 'page' }, { type: 'badge', container: 'NOPE', index: 0, value: 'x' }, { type: 'node', id: 'handle' }, 'emptyBox'], tour: ['page', 'emptyBox'], camera: { card: 'NOPE' } },
      { view: 'machines', select: { type: 'container', id: '' }, highlight: [{ type: 'container', id: 'emptyBox' }] },
    ],
  });
  const bad = validate(atlasBad);
  assert.ok(bad.some(p => p.level === 'error' && p.path === `views[${mvIdx}].stepIds[1]` && /"handle" is not one of the view's cards/.test(p.message)), JSON.stringify(bad));
  assert.ok(bad.some(p => p.level === 'error' && p.path === `views[${mvIdx}].tour[1]` && /emptyBox/.test(p.message)), JSON.stringify(bad));
  for (const wantPath of [
    'stories[3].steps[0].select',
    'stories[3].steps[0].highlight[0]',
    'stories[3].steps[0].highlight[1]',
    'stories[3].steps[0].highlight[2]',
    'stories[3].steps[0].highlight[3]',
    'stories[3].steps[0].tour[1]',
    'stories[3].steps[1].select',
    'stories[3].steps[1].highlight[0]',
  ]) assert.ok(bad.some(p => p.level === 'error' && p.path === wantPath), `missing error at ${wantPath}: ${JSON.stringify(bad)}`);
  assert.ok(bad.some(p => p.level === 'warning' && p.path === 'stories[3].steps[0].camera.card'), JSON.stringify(bad));

  // 2. Typed views: drawn member parts (composite/IBD) and drawn boxes not listed in v.nodeIds (uml.Region, sysml.Block frame)
  for (const [fix, view, stops] of [
    ['uml-composite-structure.json', 'inside', ['order-service.checkout', 'order-service.pricing']],
    ['sysml-internal-block.json', 'inside-ebike', ['ebike.battery', 'ebike.dock']],
    ['order-states.json', 'order-life', ['fulfilling.parcel', 'fulfilling']],
    ['sysml-block-definition.json', 'ebike-blocks', ['delivery-fleet', 'ebike']],
  ]) {
    const m = readFix(fix);
    m.stories = [{ id: 's', steps: [{ view, select: stops[0], highlight: stops, tour: stops, camera: { card: stops[0], zoom: 1.5 } }] }];
    assert.deepEqual(validateAll(m).filter(p => p.path.startsWith('stories')), [], `${fix} ${view}`);
    const badM = readFix(fix);
    badM.stories = [{ id: 's', steps: [{ view, select: { type: 'container', id: 'NOPE' }, highlight: [{ type: 'badge', container: 'NOPE', index: 0, value: 'x' }] }] }];
    const b = validateAll(badM).filter(p => p.path.startsWith('stories'));
    assert.equal(b.filter(p => p.level === 'error').length, 2, `${fix} rejects NOPE container Ref`);
  }
});

test('audit 88 [2]: checkSteps() rejects undrawn non-diagram typed nodes and malformed or cross-kind Refs', () => {
  const mMm = {
    schemaVersion: 2, title: 'mm',
    nodes: [
      { id: 't1', label: 'Root', type: 'mindmap.Topic' },
      { id: 't2', label: 'Child', type: 'mindmap.Topic', parent: 't1' },
      { id: 'cls', label: 'Class 1', type: 'uml.Class' },
    ],
    edges: [],
    views: [
      { id: 'mm', title: 'MM', diagram: 'mindmap', nodeIds: ['t1', 't2', 'cls'], edges: [] },
      { id: 'vcls', title: 'Cls', diagram: 'uml.class', nodeIds: ['cls'] },
    ],
    stories: [{
      id: 's1', title: 'S1',
      steps: [{
        view: 'mm', caption: 'undrawn node refs',
        select: 'cls',
        highlight: [{ type: 'node', id: 'cls' }, 'cls'],
        tour: ['t1', 'cls'],
        camera: { card: 'cls' },
      }],
    }],
  };
  assert.equal(Object.hasOwn(layoutAll(mMm, 'mm').byId, 'cls'), false);
  const mmProbs = validateAll(mMm).filter(p => p.path.startsWith('stories[0].steps[0]'));
  for (const [level, path] of [
    ['error', 'stories[0].steps[0].select'],
    ['error', 'stories[0].steps[0].highlight[0]'],
    ['error', 'stories[0].steps[0].highlight[1]'],
    ['error', 'stories[0].steps[0].tour[1]'],
    ['warning', 'stories[0].steps[0].camera.card'],
  ]) assert.ok(mmProbs.some(p => p.level === level && p.path === path), `missing ${level} at ${path}: ${JSON.stringify(mmProbs)}`);

  const mTm = {
    schemaVersion: 2, title: 'tm',
    nodes: [
      { id: 'll', label: 'Worker', type: 'uml.Lifeline', props: { states: ['Idle'] } },
      { id: 'cls', label: 'Class 1', type: 'uml.Class' },
    ],
    edges: [],
    views: [{ id: 'tm', title: 'TM', diagram: 'uml.timing', nodeIds: ['ll', 'cls'], timeline: { changes: [], constraints: [] } }],
    stories: [{ id: 's1', title: 'S1', steps: [{ view: 'tm', select: 'cls', highlight: [{ type: 'node', id: 'cls' }] }] }],
  };
  const tmProbs = validateAll(mTm).filter(p => p.path.startsWith('stories[0].steps[0]') && p.level === 'error');
  assert.equal(tmProbs.length, 2, JSON.stringify(tmProbs));

  const badTargets = [
    {},
    ['a'],
    3,
    { type: 'bogus', id: 'a' },
    { type: 'node' },
    { type: 'node', id: '' },
    { type: 'node', node: 'a' },
    { type: 'node', id: 'e1' },
    { type: 'node', id: 'box1' },
    { type: 'container' },
    { type: 'container', container: 'box1' },
    { type: 'container', id: 'a' },
    { type: 'edge' },
    { type: 'edge', ids: [] },
    { type: 'edge', ids: ['a'] },
    { type: 'edge', ids: ['box1'] },
    { type: 'edge', id: 'e1', ids: ['e1'] },
    { type: 'chip' },
    { type: 'chip', container: 'box1' },
    { type: 'chip', node: 'box1' },
    { type: 'chip', node: 'e1' },
    { type: 'badge' },
    { type: 'badge', node: 'a', container: 'box1' },
    { type: 'badge', node: 'e1' },
    { type: 'badge', container: 'a' },
  ];
  const mBad = {
    nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }],
    edges: [{ id: 'e1', from: 'a', to: 'b' }],
    views: [{ id: 'v', title: 'V', nodeIds: ['a', 'b'], containers: [{ id: 'box1', label: 'Box1', nodeIds: ['a'] }] }],
    stories: [{
      id: 's1', title: 'S1',
      steps: badTargets.map(t => ({ view: 'v', select: t, highlight: [t] })).concat([{
        view: 'v',
        highlight: [
          null,
          { type: 'node', id: 'a' },
          { type: 'container', id: 'box1' },
          { type: 'edge', ids: ['e1'] },
          { type: 'chip', node: 'a', index: 0, value: 'go' },
          { type: 'badge', node: 'a' },
          { type: 'badge', container: 'box1', value: '3' },
        ],
      }]),
    }],
  };
  for (const [label, fn] of [['core', validate], ['all', validateAll]]) {
    const probs = fn(mBad).filter(p => p.path.startsWith('stories[0]') && p.level === 'error');
    const paths = new Set(probs.map(p => p.path));
    badTargets.forEach((_, idx) => {
      assert.ok(paths.has(`stories[0].steps[${idx}].select`), `${label}: missing select error at ${idx}`);
      assert.ok(paths.has(`stories[0].steps[${idx}].highlight[0]`), `${label}: missing highlight error at ${idx}`);
    });
    const last = badTargets.length;
    assert.ok(paths.has(`stories[0].steps[${last}].highlight[0]`), `${label}: null in highlight must fail`);
    for (let k = 1; k <= 6; k++) assert.ok(!paths.has(`stories[0].steps[${last}].highlight[${k}]`), `${label}: valid ref[${k}] must pass`);
  }

  const comm = JSON.parse(readFileSync(new URL('./communication-minimal.json', import.meta.url)));
  const msg = comm.edges.find(e => e.type === 'uml.Message');
  comm.stories = [{ id: 's', title: 'S', steps: [{ view: comm.views[0].id, select: { type: 'edge', ids: [msg.id] }, highlight: [{ type: 'node', id: msg.id }] }] }];
  const commErrs = validateAll(comm).filter(p => p.path.startsWith('stories') && p.level === 'error').map(p => p.path);
  assert.deepEqual(commErrs, ['stories[0].steps[0].select']);
});
