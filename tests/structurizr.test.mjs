// The Structurizr JSON reader (notes/milestone-2.md §8.3, M2.10): tests/import/structurizr.json's two workspaces, the
// clinic written in the export's form from the clinic workspace (examples/clinic.dsl until tests/fixtures/integration.dsl replaced it) and one holding every view kind, read into typed C4 that docs/diagrams/
// examples/check.mjs passes, with their reports pinned (risks.md R1, R4); ids from the DSL's identifiers and names, the
// same across two reads and across a regenerated workspace's new numeric ids (R3); §8's limits on hostile input, each by
// a test: a deep nest, a count over the limit, a __proto__ name, text over 1 MiB, never a throw (R2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readStructurizr as read } from '../src/readers/structurizr.js';
import { check } from '../docs/diagrams/examples/check.mjs';

const both = JSON.parse(readFileSync(new URL('import/structurizr.json', import.meta.url), 'utf8'));
const lines = r => r.report.map(x => [x.path, x.status, x.message]);
const nodeLines = m => m.nodes.map(n => [n.id, n.type, n.parent ?? null, n.props?.shape ?? null]);

test('the clinic, written in the export\'s form from its Structurizr DSL, reads into typed C4 that check.mjs passes; its report pinned', () => {
  const { model, report } = read(both.clinic);
  assert.deepEqual(check(model, 'c4'), []);
  assert.deepEqual(lines({ report }), [
    ['model.people[1].group', 'skipped', 'group Clinic staff: groups are not read'],
    ['model', 'skipped', '9 implied relationships are not read: the C4 type works them out when it draws'],
    ['views.configuration.themes', 'skipped', "themes are not read: shapes come from the workspace's own styles"],
    ['views.systemContextViews[0].elements', 'skipped', 'view context: element positions are not read; the view is laid out'],
    ['views.containerViews[0].elements', 'skipped', 'view containers: element positions are not read; the view is laid out'],
    ['views.componentViews[0].elements', 'skipped', 'view api: element positions are not read; the view is laid out']]);
  assert.equal(model.title, 'Clinic bookings');
  assert.equal(model.root, 'context');
  // the DSL's hierarchical identifiers are the ids; the deployment node's made-up UUID is not, its name is
  assert.deepEqual(nodeLines(model), [
    ['patient', 'c4.Person', null, null], ['reception', 'c4.Person', null, null], ['bookings', 'c4.SoftwareSystem', null, null],
    ['bookings.web', 'c4.Container', 'bookings', null], ['bookings.desk', 'c4.Container', 'bookings', null], ['bookings.api', 'c4.Container', 'bookings', null],
    ['bookings.api.slots', 'c4.Component', 'bookings.api', null], ['bookings.api.book', 'c4.Component', 'bookings.api', null],
    ['bookings.api.remind', 'c4.Component', 'bookings.api', null], ['bookings.api.store', 'c4.Component', 'bookings.api', null],
    ['bookings.db', 'c4.Container', 'bookings', 'cylinder'], ['bookings.jobs', 'c4.Container', 'bookings', null], ['bookings.sender', 'c4.Container', 'bookings', null],
    ['sms', 'c4.SoftwareSystem', null, null], ['records', 'c4.SoftwareSystem', null, null],
    ['cloud', 'c4.DeploymentNode', null, null], ['bookings.api-1', 'c4.ContainerInstance', 'cloud', null]]);
  const at = id => model.nodes.find(n => n.id === id);
  assert.deepEqual(at('bookings.api.store').props, { description: 'Reads and writes bookings.', technology: 'Go, pgx' });
  assert.deepEqual(at('sms').props, { description: 'Delivers text messages.', external: true });
  assert.deepEqual(at('bookings.api-1'), { id: 'bookings.api-1', type: 'c4.ContainerInstance', label: 'Booking API', parent: 'cloud', props: { container: 'bookings.api' } });
  // the 14 relationships the DSL writes, none of the 9 it implies
  assert.equal(model.edges.length, 14);
  assert.deepEqual(model.edges.find(e => e.id === 'bookings.api.book-records'),
    { id: 'bookings.api.book-records', type: 'c4.Relationship', from: 'bookings.api.book', to: 'records', label: 'Checks the patient', props: { technology: 'FHIR' } });
  assert.deepEqual(model.edges.find(e => e.id === 'sms-patient'), { id: 'sms-patient', type: 'c4.Relationship', from: 'sms', to: 'patient', label: 'Texts a reminder' });
  // a container or component view lists its subject, which Structurizr draws as its boundary
  assert.deepEqual(model.views.map(v => [v.id, v.diagram, v.title, v.subject, v.direction, v.nodeIds.length, v.nodeIds[0]]), [
    ['context', 'c4.context', 'Clinic bookings: system context', 'bookings', 'right', 5, 'patient'],
    ['containers', 'c4.container', 'Clinic bookings: containers', 'bookings', 'right', 11, 'bookings'],
    ['api', 'c4.component', 'Booking API: components', 'bookings.api', 'right', 10, 'bookings.api']]);
});

test('a workspace with every view kind and every shape reads into typed C4 that check.mjs passes; its report pinned', () => {
  const { model, report } = read(both.every);
  assert.deepEqual(check(model, 'c4'), []);
  assert.deepEqual(lines({ report }), [
    ['model.softwareSystems[0].documentation', 'skipped', 'Shop: documentation and decisions are not read'],
    ['model.softwareSystems[0].containers[2].group', 'skipped', 'group Staff tools: groups are not read'],
    ['model.softwareSystems[0].containers[5].properties', 'skipped', 'Database: properties owner are not read'],
    ['model.softwareSystems[0].containers[5].perspectives', 'skipped', 'Database: perspectives are not read'],
    ['model.deploymentNodes[0].children[0].instances', 'approximated', 'deployment node Server stands for 3 instances: it is drawn once'],
    ['model.deploymentNodes[0].children[0].infrastructureNodes[0]', 'skipped', 'an infrastructure node Load balancer is not read, nor its relationships'],
    ['model.deploymentNodes[1].softwareSystemInstances[0]', 'skipped', 'a software system instance is not read, nor its relationships'],
    ['model', 'skipped', '1 implied relationship is not read: the C4 type works them out when it draws'],
    ['views.configuration.styles.elements', 'skipped', 'element styles: only shape is read, not background, color'],
    ['model.softwareSystems[0].containers[6].components[1]', 'approximated', 'Order store: shape Ellipse is drawn as a box'],
    ['model.softwareSystems[0].containers[6].components[2]', 'approximated', 'Search: shape Component is drawn as a box'],
    ['model.softwareSystems[2]', 'approximated', 'Warehouse: shape Circle is drawn as a box'],
    ['views.systemLandscapeViews[0].animations', 'skipped', 'view landscape: animations are not read'],
    ['views.componentViews[0].automaticLayout', 'approximated', 'view components: BottomTop is drawn top to bottom'],
    ['views.dynamicViews[0].relationships[2]', 'approximated', 'view placing-an-order: step 2 is an implied relationship: it is kept as the model\'s relationship shop.web-shop.api, Web app → API'],
    ['views.dynamicViews[0].relationships[3]', 'approximated', 'view placing-an-order: step 3 is an implied relationship: it is kept as the model\'s relationship shop.api-shop.db, API → Database'],
    ['views.dynamicViews[0].relationships[3]', 'approximated', 'view placing-an-order: step shop.api-shop.db says "Saves the order in": the relationship\'s own description is drawn'],
    ['views.dynamicViews[0].relationships[4]', 'approximated', 'view placing-an-order: step 4 is an implied relationship: it is kept as the model\'s relationship shop.api-payments, API → Payments'],
    ['views.dynamicViews[0].relationships[5]', 'approximated', 'view placing-an-order: step 5 is an implied relationship: it is kept as the model\'s relationship shop.web-shop.api, Web app → API'],
    ['views.dynamicViews[0].relationships[5]', 'approximated', 'view placing-an-order: shop.web-shop.api is a step twice: the first is kept (each relationship is one step)'],
    ['views.dynamicViews[0].relationships[6]', 'approximated', 'view placing-an-order: step shop.web-shop.api.orders is a response: it is drawn the relationship\'s way'],
    ['views.dynamicViews[0].relationships[7]', 'skipped', 'view placing-an-order: a step whose relationship is not read'],
    ['views.deploymentViews[0].elements', 'skipped', 'view live: 2 elements not read are not shown'],
    ['views.filteredViews[0]', 'skipped', 'a filtered view internal-only is not read'],
    ['views.customViews[0]', 'skipped', 'a custom view sketch is not read'],
    ['views.imageViews[0]', 'skipped', 'an image view photo is not read'],
    ['documentation', 'skipped', 'documentation and decisions are not read']]);
  // every shape of the map that Structurizr names; a later tag's style wins over an earlier one (Warehouse: Circle)
  assert.deepEqual(nodeLines(model), [
    ['customer', 'c4.Person', null, null], ['robot', 'c4.Person', null, 'robot'], ['shop', 'c4.SoftwareSystem', null, null],
    ['shop.web', 'c4.Container', 'shop', 'browser'], ['shop.mobile', 'c4.Container', 'shop', 'mobile'], ['shop.office', 'c4.Container', 'shop', 'window'],
    ['shop.shell', 'c4.Container', 'shop', 'terminal'], ['shop.media', 'c4.Container', 'shop', 'folder'], ['shop.db', 'c4.Container', 'shop', 'cylinder'],
    ['shop.api', 'c4.Container', 'shop', 'hexagon'], ['shop.api.orders', 'c4.Component', 'shop.api', null], ['shop.api.store', 'c4.Component', 'shop.api', null],
    ['shop.api.search', 'c4.Component', 'shop.api', null], ['shop.bus', 'c4.Container', 'shop', 'pipe'],
    ['payments', 'c4.SoftwareSystem', null, null], ['warehouse', 'c4.SoftwareSystem', null, null],
    ['live.dc', 'c4.DeploymentNode', null, null], ['live.dc.server', 'c4.DeploymentNode', 'live.dc', null],
    ['shop.api-1', 'c4.ContainerInstance', 'live.dc.server', null], ['shop.api-2', 'c4.ContainerInstance', 'live.dc.server', null],
    ['live.dc.dbs', 'c4.DeploymentNode', 'live.dc', null], ['shop.db-1', 'c4.ContainerInstance', 'live.dc.dbs', null],
    ['payments-cloud', 'c4.DeploymentNode', null, null]]);
  const at = id => model.nodes.find(n => n.id === id);
  assert.equal(at('customer').props.external, true); // location: External
  assert.equal(at('payments').props.external, true); // the tag External
  assert.equal(at('warehouse').props.external, undefined); // location: Internal
  // a relationship's DSL identifier is its id; an instance's relationship, replicated from its container's, is read
  assert.deepEqual(model.edges.map(e => e.id), ['shops', 'robot-shop.db', 'shop.web-shop.api.orders', 'shop.api-shop.bus', 'shop.api.orders-shop.api.store',
    'shop.api.orders-payments', 'shop.api.store-shop.db', 'shop.api-1-shop.db-1', 'shop.web-shop.api', 'shop.api-shop.db', 'shop.api-payments']);
  assert.deepEqual(model.views.map(v => [v.id, v.diagram, v.title, v.subject ?? null, v.direction ?? null]), [
    ['landscape', 'c4.landscape', 'Shop: everything at once', null, null],
    ['context', 'c4.context', 'Shop: system context', 'shop', null],
    ['containers', 'c4.container', 'Shop: containers', 'shop', 'down'],
    ['components', 'c4.component', 'API: components', 'shop.api', 'down'],
    ['placing-an-order', 'c4.dynamic', 'Shop: dynamic', 'shop', null],
    ['live', 'c4.deployment', 'Shop: deployment, Live', 'shop', null]]);
  const view = id => model.views.find(v => v.id === id);
  assert.deepEqual(view('components').nodeIds, ['shop.api', 'shop.web', 'shop.db', 'shop.api.orders', 'shop.api.store', 'shop.api.search', 'payments']);
  assert.deepEqual(view('context').nodeIds, ['customer', 'robot', 'shop', 'payments']); // a context view draws no boundary
  // steps by `order`, 10 after 4; each relationship once; an implied step whose linked relationship has an end the view
  // does not draw (a component, in this container-level view) is kept as a relationship of the model, so all 5 are drawn
  // (audit 17: they were swapped for the component-level relationships, and steps 2, 3 and 4 were not drawn)
  assert.deepEqual(view('placing-an-order').edges, ['shops', 'shop.web-shop.api', 'shop.api-shop.db', 'shop.api-payments', 'shop.web-shop.api.orders', 'shop.api-shop.bus']);
  assert.deepEqual(model.edges.find(e => e.id === 'shop.web-shop.api'), { id: 'shop.web-shop.api', type: 'c4.Relationship', from: 'shop.web', to: 'shop.api', label: 'Places orders through', props: { technology: 'JSON/HTTPS' } });
  // (that all 5 are drawn: tests/c4-views.test.mjs, where the dynamic view's type is loaded)
  assert.deepEqual(view('placing-an-order').nodeIds[0], 'shop'); // a dynamic view draws its scope's boundary too
  assert.deepEqual(view('live').nodeIds, ['live.dc', 'live.dc.server', 'shop.api-1', 'shop.api-2', 'live.dc.dbs', 'shop.db-1', 'payments-cloud']);
});

// Structurizr's numeric ids, as a regenerated workspace may number them: every id field moved by k
function renumber(x, k) {
  if (Array.isArray(x)) return x.map(y => renumber(y, k));
  if (!x || typeof x !== 'object') return x;
  return Object.fromEntries(Object.entries(x).map(([key, v]) => [key,
    /^(id|sourceId|destinationId|containerId|softwareSystemId|elementId|linkedRelationshipId)$/.test(key) && /^\d+$/.test(v) ? String(Number(v) + k) : renumber(v, k)]));
}

test('ids are stable: two reads give one model, and so does the workspace with new numeric ids (R3)', () => {
  for (const w of [both.clinic, both.every]) {
    const a = read(w), b = read(structuredClone(w)), c = read(renumber(w, 1000));
    assert.deepEqual(b, a);
    assert.deepEqual(c.model, a.model);
    assert.notDeepEqual(renumber(w, 1000), w);
  }
  // with no identifier, a name: slugged, the next free when taken, an instance after its container
  const { model } = read({ name: 'W', model: { people: [{ id: '1', name: 'Shop Staff' }, { id: '2', name: 'shop staff' }, { id: '3', name: '★' }, { id: '4', name: 'Ünïcode Name' }],
    softwareSystems: [{ id: '5', name: 'X', containers: [{ id: '6', name: 'Web -> App' }] }],
    deploymentNodes: [{ id: '7', name: 'Box', containerInstances: [{ id: '8', containerId: '6', instanceId: 2 }, { id: '9', containerId: '6' }] }] } });
  assert.deepEqual(model.nodes.map(n => n.id), ['shop-staff', 'shop-staff-2', 'person', 'ünïcode-name', 'x', 'web-app', 'box', 'web-app-2', 'web-app-1']);
  assert.ok(model.nodes.every(n => !n.id.includes('->')));
  assert.deepEqual(check(model, 'c4'), []);
});

test('a name or key that is __proto__ or constructor is an ordinary name, and nothing is polluted', () => {
  const text = JSON.stringify({ name: '__proto__', model: {
    people: [{ id: '__proto__', name: '__proto__', tags: 'Element,Person,__proto__', properties: { 'structurizr.dsl.identifier': '__proto__', ['__proto__']: 'x' },
      relationships: [{ id: 'constructor', sourceId: '__proto__', destinationId: 'toString', description: 'hasOwnProperty' }] },
    { id: 'toString', name: 'constructor', properties: { 'structurizr.dsl.identifier': 'constructor' } }, { id: 'valueOf', name: 'toString' }] },
  views: { systemLandscapeViews: [{ key: 'constructor', elements: [{ id: '__proto__' }, { id: 'toString' }, { id: 'hasOwnProperty' }] }],
    dynamicViews: [{ key: '__proto__', relationships: [{ id: 'constructor', order: '1' }, { id: 'valueOf' }] }],
    configuration: { styles: { elements: [{ tag: '__proto__', shape: 'Robot' }, { tag: 'constructor', shape: 'constructor' }] } } } })
    .replace('"__proto__":"x"', '"__proto__":{"polluted":true}');
  const { model, report } = read(text);
  assert.equal({}.polluted, undefined);
  assert.deepEqual(model.nodes.map(n => [n.id, n.label, n.props?.shape ?? null]), [['__proto__', '__proto__', 'robot'], ['constructor', 'constructor', null], ['tostring', 'toString', null]]);
  assert.deepEqual(model.edges, [{ id: '__proto__-constructor', type: 'c4.Relationship', from: '__proto__', to: 'constructor', label: 'hasOwnProperty' }]);
  assert.deepEqual(model.views.map(v => [v.id, v.nodeIds, v.edges ?? null]), [['constructor', ['__proto__', 'constructor'], null], ['__proto__', [], ['__proto__-constructor']]]);
  assert.deepEqual(lines({ report }), [
    ['model.people[0].properties', 'skipped', '__proto__: properties __proto__ are not read'],
    ['views.systemLandscapeViews[0].elements', 'skipped', 'view constructor: 1 element not read is not shown'],
    ['views.dynamicViews[0].relationships[1]', 'skipped', 'view __proto__: a step whose relationship is not read']]);
  assert.deepEqual(check(model, 'c4'), []);
});

// deployment nodes nested `depth` deep, each holding one instance of container 2
const nest = depth => {
  const top = { id: 'n1', name: 'Node 1', containerInstances: [{ id: 'i1', containerId: '2', instanceId: 1 }] };
  let at = top;
  for (let k = 2; k <= depth; k++) { const c = { id: `n${k}`, name: `Node ${k}`, containerInstances: [{ id: `i${k}`, containerId: '2', instanceId: k }] }; at.children = [c]; at = c; }
  return { model: { softwareSystems: [{ id: '1', name: 'S', containers: [{ id: '2', name: 'C' }] }], deploymentNodes: [top] } };
};

test('deployment nodes are read 64 deep, deeper nodes read flat from there, and reported once (R2)', () => {
  const { model, report } = read(nest(70)), parent = id => model.nodes.find(n => n.id === id).parent;
  assert.deepEqual(['node-2', 'node-63', 'node-64', 'node-65', 'node-70'].map(parent), ['node-1', 'node-62', 'node-63', 'node-63', 'node-63']);
  assert.deepEqual(['c-1', 'c-63', 'c-64', 'c-65'].map(parent), ['node-1', 'node-63', 'node-64', 'node-65']); // an instance stays in its node
  assert.deepEqual(lines({ report }), [['model.deploymentNodes[0]' + '.children[0]'.repeat(63), 'approximated', 'deployment node Node 64 is nested 64 deep: the nodes it holds are read flat from there'], ['views', 'approximated', 'the workspace has no view that is read: a landscape view shows its people and software systems']]);
  let depth = 0;
  for (let id = 'node-70'; id; id = parent(id)) depth++;
  assert.equal(depth, 64);
  assert.deepEqual(check(model, 'c4'), []);
});

test('at most 10,000 elements and 10,000 relationships are read, the rest reported once (R2)', () => {
  const people = Array.from({ length: 10050 }, (_, k) => ({ id: `p${k}`, name: `P${k}`, relationships: k ? [] : Array.from({ length: 10050 }, (_, j) => ({ id: `r${j}`, sourceId: 'p0', destinationId: `p${j % 9000}` })) }));
  const { model, report } = read({ model: { people, deploymentNodes: [{ id: 'd', name: 'D' }] } });
  assert.equal(model.nodes.length, 10000);
  assert.equal(model.edges.length, 10000);
  assert.deepEqual(lines({ report }), [
    ['model.people[10000]', 'skipped', 'over 10000 elements: this and the rest are not read'],
    ['model.people[0].relationships[10000]', 'skipped', 'over 10000 relationships: this and the rest are not read'], ['views', 'approximated', 'the workspace has no view that is read: a landscape view shows its people and software systems']]);
  assert.deepEqual(check(model, 'c4'), []);
});

test('text over 1 MiB is refused; malformed input and fields of the wrong kind are reported, never thrown (R2)', () => {
  const big = read(JSON.stringify({ model: { people: [{ id: '1', name: 'x'.repeat(1 << 20) }] } }));
  assert.deepEqual([big.model.nodes, lines(big)], [[], [['', 'skipped', `the input is ${(1 << 20) + 43} characters, over the limit of 1048576: nothing read`]]]);
  assert.deepEqual(lines(read('{ "model": ')), [['', 'skipped', 'the input is not JSON (Unexpected end of JSON input): nothing read']]);
  for (const x of [undefined, null, 42, 'null', [], {}, { model: [] }, { model: 'x' }, { model: null }])
    assert.deepEqual(lines(read(x)), [['', 'skipped', 'not a Structurizr workspace (no model): nothing read']], String(x));
  const odd = read({ name: 7, model: { people: { id: '1' }, softwareSystems: [null, 3, [], { id: '1', name: 5 }, { id: '2', name: 'S', tags: 9, description: [], containers: 'x' }],
    deploymentNodes: [{ id: '3', name: 'D', children: [7], containerInstances: [{ containerId: '2' }, null] }] }, views: { systemContextViews: [{ key: 'c', softwareSystemId: '3' }, 5], containerViews: {} } });
  assert.deepEqual(lines(odd), [
    ['name', 'skipped', 'name is not text: not read'],
    ['model.people', 'skipped', 'people is not a list: not read'],
    ['model.softwareSystems[0]', 'skipped', 'not an element: not read'],
    ['model.softwareSystems[1]', 'skipped', 'not an element: not read'],
    ['model.softwareSystems[2]', 'skipped', 'not an element: not read'],
    ['model.softwareSystems[3].name', 'skipped', 'name is not text: not read'],
    ['model.softwareSystems[3]', 'skipped', 'an element with no name: it and what it holds are not read'],
    ['model.softwareSystems[4].tags', 'skipped', 'tags is not text: not read'],
    ['model.softwareSystems[4].description', 'skipped', 'description is not text: not read'],
    ['model.softwareSystems[4].containers', 'skipped', 'containers is not a list: not read'],
    ['model.deploymentNodes[0].containerInstances[0]', 'skipped', 'a container instance whose container is not read: not read'],
    ['model.deploymentNodes[0].containerInstances[1]', 'skipped', 'a container instance whose container is not read: not read'],
    ['model.deploymentNodes[0].children[0]', 'skipped', 'not an element: not read'],
    ['views.systemContextViews[0].softwareSystemId', 'skipped', 'view c: D is not what a system context view is scoped to'],
    ['views.systemContextViews[1]', 'skipped', 'not a view: not read'],
    ['views.containerViews', 'skipped', 'containerViews is not a list: not read']]);
  assert.deepEqual(check(odd.model, 'c4'), []);
  // a workspace with no view gets a landscape view of its people and software systems
  const bare = read({ name: 'Bare', model: { people: [{ id: '1', name: 'P' }], softwareSystems: [{ id: '2', name: 'S', containers: [{ id: '3', name: 'C' }] }] } });
  assert.deepEqual(bare.model.views, [{ id: 'landscape', diagram: 'c4.landscape', title: 'Bare: system landscape', nodeIds: ['p', 's'] }]);
  assert.deepEqual(lines(bare), [['views', 'approximated', 'the workspace has no view that is read: a landscape view shows its people and software systems']]);
});

test('what a host builds in code never throws, and what the model has no place for is reported (R1, R2)', () => {
  const odd = Object.create(null);
  for (const bad of [odd, Symbol('s')]) {
    const out = read({ model: { softwareSystems: [{ id: '1', name: 'S', containers: [{ id: '2', name: 'C' }] }],
      deploymentNodes: [{ id: '3', name: 'D', instances: bad, containerInstances: [{ id: '4', containerId: '2' }] }] },
    views: { dynamicViews: [{ key: 'd', relationships: [{ id: '9', order: bad }] }], systemLandscapeViews: [{ key: 'l', automaticLayout: { rankDirection: bad } }] } });
    assert.equal(out.model.nodes.length, 4);
    assert.deepEqual(check(out.model, 'c4'), []);
  }
  const thrown = read({ model: { get people() { throw new Error('no'); } } });
  assert.deepEqual([thrown.model.nodes, lines(thrown)], [[], [['', 'skipped', 'the input threw when it was read: nothing read']]]);
  assert.deepEqual(check(thrown.model, 'c4'), []);
  const { model, report } = read({ model: {
    people: [{ id: '1', name: 'P', url: 'https://p', relationships: [{ id: '5', destinationId: '2', interactionStyle: 'Asynchronous' }] }],
    softwareSystems: [{ id: '2', name: 'S', containers: [{ id: '3', name: 'C' }] }], customElements: [{ id: '6', name: 'Custom' }],
    deploymentNodes: [{ id: '4', name: 'D', tags: 'Element,Deployment Node,Rack', containerInstances: [{ id: '7', containerId: '3', tags: 'Container Instance,External' }] }] },
  views: { systemLandscapeViews: [{ key: 'l', automaticLayout: { rankDirection: 'Diagonal' } }],
    configuration: { styles: { elements: [{ tag: 'Rack', shape: 'Box' }], relationships: [{ tag: 'Relationship', dashed: true }] } } } });
  assert.deepEqual(lines({ report }), [
    ['model.people[0].url', 'skipped', 'P: its url is not read'],
    ['model.deploymentNodes[0].containerInstances[0].tags', 'skipped', 'instance 1 of C: its own tags are not read (its container\'s are)'],
    ['model.customElements', 'skipped', 'a custom element is not read'],
    ['model.people[0].relationships[0].interactionStyle', 'approximated', 'relationship P → S is asynchronous: it is drawn as any other'],
    ['views.configuration.styles.relationships', 'skipped', 'relationship styles are not read'],
    ['model.deploymentNodes[0]', 'skipped', 'D: a deployment node\'s shape Box is not read'],
    ['views.systemLandscapeViews[0].automaticLayout.rankDirection', 'skipped', 'view l: rank direction Diagonal is not one Structurizr has: not read']]);
  assert.equal(model.views[0].direction, undefined);
});

// a seeded generator: the fixtures with one field after another replaced by something of the wrong kind
function rng(seed) { return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const ODD = [null, 7, '', 'x', [], {}, [null], { id: '1' }, '__proto__', true, -1, '1'];
function spoil(w, r) {
  const spots = [], walk = (x, depth) => { if (x && typeof x === 'object') for (const k of Object.keys(x)) { spots.push([x, k]); if (depth < 12) walk(x[k], depth + 1); } };
  walk(w, 0);
  for (let n = 0; n < 6; n++) { const [o, k] = spots[Math.floor(r() * spots.length)]; o[k] = structuredClone(ODD[Math.floor(r() * ODD.length)]); }
  return w;
}

test('300 spoilt workspaces each read, never throwing, into a model check.mjs passes', () => {
  for (let seed = 1; seed <= 300; seed++) {
    const r = rng(seed), w = spoil(structuredClone(seed % 2 ? both.clinic : both.every), r), out = read(w);
    assert.deepEqual(check(out.model, 'c4'), [], `seed ${seed}`);
    assert.ok(out.report.every(x => typeof x.path === 'string' && /^(skipped|approximated)$/.test(x.status) && typeof x.message === 'string'), `seed ${seed}`);
  }
});

test('hostile workspaces each read in under a second of CPU time (R2) (timed)', t => {
  const many = n => Array.from({ length: n }, (_, k) => ({ id: `${k}`, name: `N${k % 7}` }));
  const loop = { id: 'n', name: 'Loop' };
  loop.children = [loop, loop]; // an object a host built, not JSON: read until the count stops it
  // parsed JSON can share nothing, but a host's object can: one list reached from many places, counted each time
  const shared = { id: 's', name: 'Shared' };
  shared.children = Array(2000).fill(shared);
  const rels2k = Array.from({ length: 2000 }, (_, k) => ({ id: `r${k}`, sourceId: '0', destinationId: `${k}` }));
  const els10k = Array.from({ length: 10000 }, (_, k) => ({ id: `${k}` }));
  const keys20k = Object.fromEntries(Array.from({ length: 20000 }, (_, k) => [`k${k}`, 'v']));
  const hostile = [
    ['a node that holds itself', { model: { deploymentNodes: [loop] } }],
    ['a nest 100,000 deep', nest(100000)],
    ['200,000 people', { model: { people: many(200000) } }],
    ['one name for 10,000 elements', { model: { people: Array.from({ length: 10000 }, (_, k) => ({ id: `${k}`, name: 'Same' })) } }],
    ['200,000 relationships', { model: { people: [{ id: '0', name: 'A', relationships: Array.from({ length: 200000 }, (_, k) => ({ id: `r${k}`, sourceId: '0', destinationId: '0' })) }] } }],
    ['implied steps', { model: { people: [{ id: '0', name: 'A', relationships: [{ id: 'r', sourceId: '0', destinationId: '0' }, ...Array.from({ length: 50000 }, (_, k) => ({ id: `i${k}`, sourceId: '0', destinationId: '0', linkedRelationshipId: 'r' }))] }] },
      views: { dynamicViews: [{ key: 'd', relationships: Array.from({ length: 200000 }, (_, k) => ({ id: `i${k % 50000}`, order: `${k}` })) }] } }],
    ['10,000 views of 10,000 elements', { model: { people: many(10000) }, views: { systemLandscapeViews: Array.from({ length: 10000 }, () => ({ key: 'v', elements: [{ id: '1' }] })) } }],
    ['a view listing 300,000 elements', { model: { people: many(10000) }, views: { systemLandscapeViews: [{ key: 'v', elements: Array.from({ length: 300000 }, (_, k) => ({ id: `${k % 20000}`, x: 1 })) }] } }],
    ['one deployment node holding itself 2,000 times', { model: { deploymentNodes: [shared] } }],
    ['10,000 people sharing 2,000 relationships', { model: { people: Array.from({ length: 10000 }, (_, k) => ({ id: `${k}`, name: `P${k}`, relationships: rels2k })) } }],
    ['2,000 views sharing 10,000 elements', { model: { people: many(10000) }, views: { systemLandscapeViews: Array.from({ length: 2000 }, (_, k) => ({ key: `v${k}`, elements: els10k })) } }],
    ['10,000 people sharing a name of a million characters', { model: { people: Array.from({ length: 10000 }, (_, k) => ({ id: `${k}`, name: 'N'.repeat(1 << 20), tags: 'T,'.repeat(1 << 19) })) } }],
    ['50,000 styles', { model: { people: many(2000).map(p => ({ ...p, tags: 'A,B,C,D,E' })) }, views: { configuration: { styles: { elements: Array.from({ length: 50000 }, (_, k) => ({ tag: 'Q' + k, shape: 'Robot' })) } } } }],
    ['4,000 people sharing one properties object of 20,000 keys', { model: { people: many(4000).map(p => ({ ...p, properties: keys20k })) } }],
  ];
  // in this process's CPU time, a slow run tried twice more and its best kept, as the Mermaid readers' timed tests do
  const cpu = f => { const c = process.cpuUsage(), out = f(), u = process.cpuUsage(c); return [out, (u.user + u.system) / 1000]; };
  const best = f => { let [out, ms] = cpu(f); for (let i = 0; i < 2 && ms >= 1000; i++) ms = Math.min(ms, cpu(f)[1]); return [out, ms]; };
  for (const [what, w] of hostile) {
    const [out, ms] = best(() => read(w));
    t.diagnostic(`${what}: ${ms.toFixed(0)} ms (target and ceiling 1000 ms)`);
    assert.ok(ms < 1000, `${what}: ${ms} ms`);
    assert.ok(out.model.nodes.length <= 10000 && out.model.edges.length <= 10000, what);
  }
});

test('a properties object shared by many elements is counted each time it is reached, and names a few keys (audit 1)', () => {
  const properties = Object.fromEntries(Array.from({ length: 20000 }, (_, k) => [`k${k}`, 'v']));
  const { report } = read({ model: { people: Array.from({ length: 100 }, (_, k) => ({ id: `${k}`, name: `P${k}`, properties })) } });
  assert.equal(report[0].message, 'P0: properties k0, k1, k2, k3, k4 and 19995 more are not read');
  assert.ok(report.some(x => x.message.startsWith('over 500000 list entries')), 'the budget runs out and says so');
  assert.ok(report.reduce((n, x) => n + x.message.length, 0) < 10000);
});

test('audit 30: the report lists 1,000 items, then counts the rest in one, for a workspace of 340,000 empty relationships', () => {
  const ws = JSON.stringify({ model: { people: [{ id: '1', name: 'a', relationships: Array.from({ length: 340000 }, () => ({})) }] } });
  assert.ok(ws.length < 1048576);
  const r = read(ws);
  assert.equal(r.report.length, 1001);
  assert.deepEqual(r.report[999], { path: 'model.people[0].relationships[999]', status: 'skipped', message: 'a relationship from a whose destination is not read: not read' });
  // what is said after the 1,000th item still counts, the landscape view's own approximation among them
  assert.deepEqual(r.report[1000], { path: '', status: 'skipped', message: '339001 more items like these: not listed' });
  assert.deepEqual(r.model.nodes.map(n => n.label), ['a']);
});

test('a raw character XML cannot hold in a name or description is read as U+FFFD and said at its path (audit 48)', () => {
  const r = read({ model: { people: [{ id: '1', name: 'Us\u0001er', description: 'd\uffff' }, { id: '2', name: 'Fine\t\u{1F4E6}' }] } });
  assert.deepEqual(r.model.nodes.map(n => [n.label, n.props]), [['Us\uFFFDer', { description: 'd\uFFFD' }], ['Fine\t\u{1F4E6}', undefined]]);
  assert.deepEqual(r.report.filter(x => x.message.includes('U+FFFD')), [
    { path: 'model.people[0].name', status: 'approximated', message: 'the character U+0001, which SVG or XML cannot hold, is read as U+FFFD' },
    { path: 'model.people[0].description', status: 'approximated', message: 'the character U+FFFF, which SVG or XML cannot hold, is read as U+FFFD' }]);
});

test('a relationship between an element and its own owner, or its owner\'s owner, is reported and not read (audit 54)', () => {
  const ws = { model: {
    softwareSystems: [{ id: '3', name: 'S', relationships: [{ id: 'r3', sourceId: '3', destinationId: '5', description: 'down' }, { id: 'r4', sourceId: '3', destinationId: '6', description: 'kept' }],
      containers: [{ id: '4', name: 'C', relationships: [{ id: 'r1', sourceId: '4', destinationId: '3', description: 'calls' }],
        components: [{ id: '5', name: 'K', relationships: [{ id: 'r2', sourceId: '5', destinationId: '3', description: 'up' }, { id: 'r5', sourceId: '5', destinationId: '5', description: 'self' }] }] }] },
      { id: '6', name: 'T' }],
    deploymentNodes: [{ id: '7', name: 'Box', environment: 'Live', relationships: [{ id: 'r6', sourceId: '7', destinationId: '9' }],
      children: [{ id: '8', name: 'Inner', environment: 'Live', containerInstances: [{ id: '9', containerId: '4', instanceId: '1', environment: 'Live', relationships: [{ id: 'r7', sourceId: '9', destinationId: '8' }] }] }] }] },
    views: { containerViews: [{ key: 'c', softwareSystemId: '3', elements: [{ id: '4' }] }] } };
  const r = read(ws);
  assert.deepEqual(r.model.edges.map(e => [e.from, e.to, e.label]), [['s', 't', 'kept'], ['k', 'k', 'self']]);
  assert.deepEqual(r.report.filter(x => x.message.includes('own owner')).map(x => [x.path, x.message]), [
    ['model.softwareSystems[0].relationships[0]', 'a relationship between K and its own owner S: not read'],
    ['model.softwareSystems[0].containers[0].relationships[0]', 'a relationship between C and its own owner S: not read'],
    ['model.softwareSystems[0].containers[0].components[0].relationships[0]', 'a relationship between K and its own owner S: not read'],
    ['model.deploymentNodes[0].relationships[0]', 'a relationship between C and its own owner Box: not read'],
    ['model.deploymentNodes[0].children[0].containerInstances[0].relationships[0]', 'a relationship between C and its own owner Inner: not read']]);
  assert.deepEqual(check(r.model).filter(p => p.level === 'error'), []);
});

test('audit 69: a relationship between a static element and a deployment one is reported and not read, so validate() takes the import', async () => {
  const { validate } = await import('../lib/umlimator-all.js');
  const ws = { model: {
    people: [{ id: '1', name: 'Robot', relationships: [{ id: 'r1', sourceId: '1', destinationId: '7', description: 'to node' }, { id: 'r2', sourceId: '1', destinationId: '3', description: 'kept' }] }],
    softwareSystems: [{ id: '2', name: 'Shop', containers: [{ id: '3', name: 'API', relationships: [{ id: 'r3', sourceId: '3', destinationId: '8', description: 'to instance' }] },
      { id: '4', name: 'DB' }] }],
    deploymentNodes: [{ id: '7', name: 'Cloud', relationships: [{ id: 'r4', sourceId: '7', destinationId: '2', description: 'to system' }], containerInstances: [
      { id: '8', containerId: '3', instanceId: '1', relationships: [{ id: 'r5', sourceId: '8', destinationId: '1', description: 'to person' }, { id: 'r6', sourceId: '8', destinationId: '9', description: 'instances' }] },
      { id: '9', containerId: '4', instanceId: '1' }] },
    { id: '10', name: 'Edge', relationships: [{ id: 'r7', sourceId: '10', destinationId: '7', description: 'nodes' }] }] } };
  const { model, report } = read(ws);
  assert.deepEqual(model.edges.map(e => [e.from, e.to, e.label]), [['robot', 'api', 'kept'], ['api-1', 'db-1', 'instances'], ['edge', 'cloud', 'nodes']]);
  assert.deepEqual(report.filter(x => /static element/.test(x.message)).map(x => [x.path, x.status, x.message]), [
    ['model.people[0].relationships[0]', 'skipped', 'a relationship between Robot, a static element, and Cloud, a deployment element: a relationship joins two static elements or two deployment elements: not read'],
    ['model.softwareSystems[0].containers[0].relationships[0]', 'skipped', 'a relationship between API, a static element, and API, a deployment element: a relationship joins two static elements or two deployment elements: not read'],
    ['model.deploymentNodes[0].relationships[0]', 'skipped', 'a relationship between Cloud, a deployment element, and Shop, a static element: a relationship joins two static elements or two deployment elements: not read'],
    ['model.deploymentNodes[0].containerInstances[0].relationships[0]', 'skipped', 'a relationship between API, a deployment element, and Robot, a static element: a relationship joins two static elements or two deployment elements: not read']]);
  assert.deepEqual(validate(model).filter(p => p.level === 'error'), []);
  // the audit's input: tests/import/structurizr.json's every workspace, relationship 32 moved onto a deployment node
  const every = structuredClone(both.every), rel = every.model.people.flatMap(p => p.relationships || []).concat(every.model.softwareSystems.flatMap(s => s.relationships || [])).find(x => x.id === '32');
  rel.destinationId = '24';
  assert.deepEqual(validate(read(every).model).filter(p => p.level === 'error'), []);
});

test('audit 56: an element of a level the view does not draw is left out of it and said, so validate() takes the import', async () => {
  const { validate } = await import('../lib/umlimator-all.js');
  const ws = { model: { people: [{ id: '1', name: 'Shopper' }], softwareSystems: [{ id: '2', name: 'Shop', containers: [{ id: '3', name: 'API', components: [{ id: '4', name: 'Cart' }] }] },
    { id: '5', name: 'Bank', containers: [{ id: '6', name: 'Ledger', components: [{ id: '9', name: 'Book' }] }] }],
  deploymentNodes: [{ id: '7', name: 'Server', containerInstances: [{ id: '8', containerId: '3' }, { id: '10', containerId: '6' }] }] },
  views: { systemLandscapeViews: [{ key: 'all', elements: [{ id: '1' }, { id: '2' }, { id: '3' }] }],
    systemContextViews: [{ key: 'ctx', softwareSystemId: '2', elements: [{ id: '1' }, { id: '2' }, { id: '3' }, { id: '7' }] }],
    containerViews: [{ key: 'box', softwareSystemId: '2', elements: [{ id: '1' }, { id: '3' }, { id: '4' }] }],
    componentViews: [{ key: 'parts', containerId: '3', elements: [{ id: '4' }, { id: '9' }, { id: '8' }] }],
    dynamicViews: [{ key: 'flow', elements: [{ id: '1' }, { id: '2' }, { id: '3' }] }],
    deploymentViews: [{ key: 'live', softwareSystemId: '2', elements: [{ id: '7' }, { id: '8' }, { id: '10' }, { id: '1' }] }] } };
  const { model, report } = read(ws);
  assert.deepEqual(model.views.map(v => [v.id, v.nodeIds]), [['all', ['shopper', 'shop']], ['ctx', ['shopper', 'shop']], ['box', ['shop', 'shopper', 'api']],
    ['parts', ['api', 'cart']], ['flow', ['shopper', 'shop']], ['live', ['server', 'api-1']]]);
  assert.deepEqual(report.filter(x => x.path.endsWith('.elements')).map(x => x.message), [
    'view all: API, a container, is not drawn in a system landscape view: not shown',
    'view ctx: API, a container; Server, a deployment node, are not drawn in a system context view: not shown',
    'view box: Cart, a component, is not drawn in a containers view of Shop: not shown',
    'view parts: Book, a component; API, a container instance of API, are not drawn in a components view of API: not shown',
    'view flow: API, a container, is not drawn in a dynamic view: not shown',
    'view live: Ledger, a container instance of Ledger; Shopper, a person, are not drawn in a deployment view of Shop: not shown']);
  assert.deepEqual(validate(model).filter(p => p.rule === 'c4-level'), []);
});

test('audit 57: an owner listed in a view with what it holds is left out and said, unless it is the subject, so validate() takes the import', async () => {
  const { validate } = await import('../lib/umlimator-all.js');
  const ws = { model: { people: [{ id: '1', name: 'User', relationships: [{ id: 'r1', destinationId: '3', description: 'uses' }] }],
    softwareSystems: [{ id: '2', name: 'Shop', containers: [{ id: '3', name: 'Web', components: [{ id: '4', name: 'Ctl' }], relationships: [{ id: 'r2', destinationId: '6', description: 'calls' }] }] },
      { id: '5', name: 'Payments', containers: [{ id: '6', name: 'Pay API', components: [{ id: '7', name: 'Charge' }] }] }] },
  views: { containerViews: [{ key: 'box', softwareSystemId: '2', elements: [{ id: '1' }, { id: '3' }, { id: '5' }, { id: '6' }] }],
    componentViews: [{ key: 'parts', containerId: '3', elements: [{ id: '2' }, { id: '4' }, { id: '5' }, { id: '6' }] }],
    dynamicViews: [{ key: 'flow', elementId: '2', elements: [{ id: '1' }, { id: '3' }, { id: '5' }, { id: '6' }], relationships: [{ id: 'r1', order: '1' }, { id: 'r2', order: '2' }] }] } };
  const { model, report } = read(ws);
  assert.deepEqual(model.views.map(v => [v.id, v.nodeIds]), [['box', ['shop', 'user', 'web', 'pay-api']], ['parts', ['web', 'ctl', 'pay-api']],
    ['flow', ['shop', 'user', 'web', 'pay-api']]]);
  assert.deepEqual(report.filter(x => x.path.endsWith('.elements')).map(x => x.message), [
    "view box: Payments, a software system, is listed with what it holds, and only the view's subject is drawn as a boundary: not shown",
    "view parts: Shop, a software system; Payments, a software system, are listed with what they hold, and only the view's subject is drawn as a boundary: not shown",
    "view flow: Payments, a software system, is listed with what it holds, and only the view's subject is drawn as a boundary: not shown"]);
  assert.deepEqual(validate(model).filter(p => p.rule === 'c4-level'), []);
});

test('audit 83 [21]: implied dynamic step checks per-view visibility across multiple dynamic views without view-order dependence', async () => {
  const { validate } = await import('../lib/umlimator-all.js');
  const norm = r => ({
    edges: r.model.edges,
    views: r.model.views.map(v => [v.id, v.nodeIds, v.edges]),
    steps: r.report.filter(x => x.path.includes('.relationships[')).map(x => [x.status, x.message]),
  });

  // 1) Explicit linkedRelationshipId exists: dyn1 draws [SysA, SysB] so keeps implied edge;
  //    dyn2 draws [SysA, SysC] (omitting SysB) so dyn2 must report skipped and use explicit c1-sysb regardless of view order
  const makeTwo = swap => ({
    name: 'wsB',
    model: {
      softwareSystems: [
        {
          id: '1', name: 'SysA',
          containers: [
            { id: '2', name: 'C1', relationships: [{ id: '10', sourceId: '2', destinationId: '3', description: 'explicit' }] },
          ],
          relationships: [{ id: '11', sourceId: '1', destinationId: '3', linkedRelationshipId: '10', description: 'implied' }],
        },
        { id: '3', name: 'SysB' },
        { id: '5', name: 'SysC' },
      ],
    },
    views: {
      dynamicViews: swap
        ? [
          { key: 'dyn2', elements: [{ id: '1' }, { id: '5' }], relationships: [{ id: '11', order: '1' }] },
          { key: 'dyn1', elements: [{ id: '1' }, { id: '3' }], relationships: [{ id: '11', order: '1' }] },
        ]
        : [
          { key: 'dyn1', elements: [{ id: '1' }, { id: '3' }], relationships: [{ id: '11', order: '1' }] },
          { key: 'dyn2', elements: [{ id: '1' }, { id: '5' }], relationships: [{ id: '11', order: '1' }] },
        ],
    },
  });
  const ab = read(makeTwo(false)), ba = read(makeTwo(true));
  const vOf = (r, id) => r.model.views.find(v => v.id === id);
  assert.deepEqual(vOf(ab, 'dyn1').edges, ['sysa-sysb']);
  assert.deepEqual(vOf(ab, 'dyn2').edges, ['c1-sysb']);
  assert.deepEqual(vOf(ba, 'dyn2').edges, ['c1-sysb']);
  assert.deepEqual(ab.model.edges, ba.model.edges);
  assert.deepEqual(norm(ab).steps, [
    ['approximated', 'view dyn1: step 1 is an implied relationship: it is kept as the model\'s relationship sysa-sysb, SysA → SysB'],
    ['skipped', 'view dyn2: step 1 is an implied relationship: neither it nor the relationship it is implied by, c1-sysb, is between two elements the view draws, so the step is not drawn'],
  ]);
  assert.deepEqual(ab.report.find(x => x.path === 'views.dynamicViews[1].relationships[0]').status, 'skipped');
  assert.deepEqual(ba.report.find(x => x.path === 'views.dynamicViews[0].relationships[0]').status, 'skipped');

  // 2) Unread linkedRelationshipId: dyn2 (omitting SysB) must not keep sysa-sysb or report approximated
  const makeUnread = swap => ({
    name: 'wsU',
    model: {
      softwareSystems: [
        { id: '1', name: 'SysA', relationships: [{ id: '11', sourceId: '1', destinationId: '3', linkedRelationshipId: '999', description: 'implied' }] },
        { id: '3', name: 'SysB' },
        { id: '5', name: 'SysC' },
      ],
    },
    views: {
      dynamicViews: swap
        ? [
          { key: 'dyn2', elements: [{ id: '1' }, { id: '5' }], relationships: [{ id: '11', order: '1' }] },
          { key: 'dyn1', elements: [{ id: '1' }, { id: '3' }], relationships: [{ id: '11', order: '1' }] },
        ]
        : [
          { key: 'dyn1', elements: [{ id: '1' }, { id: '3' }], relationships: [{ id: '11', order: '1' }] },
          { key: 'dyn2', elements: [{ id: '1' }, { id: '5' }], relationships: [{ id: '11', order: '1' }] },
        ],
    },
  });
  const u1 = read(makeUnread(false)), u2 = read(makeUnread(true));
  assert.deepEqual(vOf(u1, 'dyn1').edges, ['sysa-sysb']);
  assert.deepEqual(vOf(u1, 'dyn2').edges, []);
  assert.deepEqual(vOf(u2, 'dyn2').edges, []);
  assert.equal(u1.report.find(x => x.path === 'views.dynamicViews[1].relationships[0]').status, 'skipped');
  assert.deepEqual(check(u1.model, 'c4'), []);

  // 3) Subject boundary: dyn2 scoped to SysA (elementId: '1') does not draw SysA as an endpoint
  const subWs = makeTwo(false);
  subWs.views.dynamicViews[1] = { key: 'dyn2', elementId: '1', elements: [{ id: '3' }], relationships: [{ id: '11', order: '1' }] };
  const sRes = read(subWs);
  assert.deepEqual(vOf(sRes, 'dyn2').edges, ['c1-sysb']);
  assert.equal(sRes.report.find(x => x.path === 'views.dynamicViews[1].relationships[0]').status, 'skipped');

  // 4) Both dynamic views draw [SysA, SysB]: kept deduplicates the model edge cleanly
  const bothDraw = makeTwo(false);
  bothDraw.views.dynamicViews[1] = { key: 'dyn2', elements: [{ id: '1' }, { id: '3' }], relationships: [{ id: '11', order: '1' }] };
  const bRes = read(bothDraw);
  assert.equal(bRes.model.edges.filter(e => e.id === 'sysa-sysb').length, 1);
  assert.deepEqual(vOf(bRes, 'dyn1').edges, ['sysa-sysb']);
  assert.deepEqual(vOf(bRes, 'dyn2').edges, ['sysa-sysb']);
  assert.deepEqual(check(bRes.model, 'c4'), []);

  // 5) Single-view documented behavior (milestone-2.md §8.3): still records linked explicit edge and reports skipped
  const single = read({
    name: 'wsA',
    model: {
      softwareSystems: [
        {
          id: '1', name: 'SysA',
          containers: [{ id: '2', name: 'C1', relationships: [{ id: '11', sourceId: '2', destinationId: '3', linkedRelationshipId: '10', description: 'implied' }] }],
          relationships: [{ id: '10', sourceId: '1', destinationId: '3', description: 'explicit' }],
        },
        { id: '3', name: 'SysB' },
        { id: '5', name: 'SysC' },
      ],
    },
    views: { dynamicViews: [{ key: 'dyn1', elements: [{ id: '1' }, { id: '5' }], relationships: [{ id: '11', order: '1' }] }] },
  });
  assert.deepEqual(single.model.views[0].edges, ['sysa-sysb']);
  assert.equal(single.report.find(x => x.path === 'views.dynamicViews[0].relationships[0]').status, 'skipped');
  assert.ok(validate(single.model).some(p => p.rule === 'c4-steps'));
  assert.deepEqual(check(single.model, 'c4'), []);
});

test('audit 84 [29]: readStructurizr scrubs XML-illegal characters from dynamic view step descriptions and skipped fields before comparing or reporting', () => {
  const rawRe = /[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff\ufffe\uffff]/;

  // 1) Matching relationship & dynamic step descriptions containing lone surrogate/control/U+FFFF
  for (const bad of ['\ud800', '\u0001', '\u001b', '\uffff']) {
    const res = read({
      model: {
        softwareSystems: [{
          id: '1',
          name: 'S',
          containers: [
            { id: '2', name: 'C1', relationships: [{ id: '3', destinationId: '4', description: `step${bad}x` }] },
            { id: '4', name: 'C2' },
          ],
        }],
      },
      views: {
        dynamicViews: [{
          key: 'dyn',
          elementId: '1',
          relationships: [{ id: '3', order: '1', description: `step${bad}x` }],
        }],
      },
    });
    assert.equal(res.model.edges[0].label, 'step\ufffdx');
    for (const r of res.report) assert.ok(!rawRe.test(r.message), `Raw char leaked in ${JSON.stringify(r)}`);
    assert.ok(!res.report.some(r => r.path === 'views.dynamicViews[0].relationships[0]' && r.status === 'approximated'),
      `Unexpected mismatch warning: ${JSON.stringify(res.report)}`);
    assert.ok(res.report.some(r => r.path === 'views.dynamicViews[0].relationships[0].description' && r.message.includes('U+FFFD')));
  }

  // 2) Differing dynamic step description containing XML-illegal characters scrubs report message
  const diffRes = read({
    model: {
      softwareSystems: [{
        id: '1',
        name: 'S',
        containers: [
          { id: '2', name: 'C1', relationships: [{ id: '3', destinationId: '4', description: 'calls' }] },
          { id: '4', name: 'C2' },
        ],
      }],
    },
    views: {
      dynamicViews: [{
        key: 'dyn',
        elementId: '1',
        relationships: [{ id: '3', order: '1', description: 'step\u0001\ud800x' }],
      }],
    },
  });
  for (const r of diffRes.report) assert.ok(!rawRe.test(r.message), `Raw char leaked in ${JSON.stringify(r)}`);
  assert.ok(diffRes.report.some(r => r.path === 'views.dynamicViews[0].relationships[0]' && r.message.includes('says "step\ufffd\ufffdx"')));

  // 3) Sibling skipped/approximated fields containing XML-illegal characters never leak raw chars into report[].message
  const sib = read({
    model: {
      people: [
        { id: 'p\ud800', name: 'P1', group: 'Grp\ud800', properties: { ['k\u0001']: 'v' }, relationships: [{ id: 'r\ud800', destinationId: 's1' }, { id: 'r\ud800', destinationId: 's1' }] },
        { id: 'p\ud800', name: 'P2' },
      ],
      softwareSystems: [{ id: 's1', name: 'S1' }],
      deploymentNodes: [{
        id: 'd1',
        name: 'D1',
        instances: '2\u0001',
        infrastructureNodes: [{ id: 'i1', name: 'Infra\ud800' }],
        softwareSystemInstances: [{ id: 'si1', name: 'SysInst\uffff' }],
      }],
    },
    views: {
      systemLandscapeViews: [{ key: 'l', automaticLayout: { rankDirection: 'Bad\ud800' }, elements: [{ id: 's1' }] }],
      filteredViews: [{ key: 'flt\ud800' }],
    },
  });
  for (const r of sib.report) assert.ok(!rawRe.test(r.message), `Sibling raw char leaked in ${JSON.stringify(r)}`);
});

test('audit 91 [17]: readStructurizr preserves impliedStep, deduplicated wrong-level elements, and deduplicated owner exclusions across multi-view workspaces', () => {
  const ws = {
    model: {
      softwareSystems: [
        {
          id: 'sub', name: 'Sub',
          containers: [
            { id: 'c0', name: 'C0', components: [{ id: 'k0', name: 'K0' }] },
            { id: 'c1', name: 'C1', relationships: [{ id: 'r1', sourceId: 'c1', destinationId: 's1', description: 'uses' }] },
          ],
          relationships: [{ id: 'imp', sourceId: 'sub', destinationId: 's1', linkedRelationshipId: 'r1', description: 'uses' }],
        },
        ...Array.from({ length: 7 }, (_, i) => ({
          id: `s${i + 1}`, name: `S${i + 1}`,
          containers: [{ id: `ct${i + 1}`, name: `Ct${i + 1}`, components: [{ id: `cp${i + 1}`, name: `Cp${i + 1}` }] }],
        })),
      ],
    },
    views: {
      systemLandscapeViews: [{
        key: 'land',
        elements: [
          { id: 'sub' },
          ...Array.from({ length: 7 }, (_, i) => [{ id: `ct${i + 1}` }, { id: `ct${i + 1}` }, { id: `cp${i + 1}` }]).flat(),
        ],
      }],
      containerViews: [{
        key: 'cont',
        softwareSystemId: 'sub',
        elements: Array.from({ length: 7 }, (_, i) => [{ id: `s${i + 1}` }, { id: `ct${i + 1}` }, { id: `s${i + 1}` }]).flat(),
      }],
      dynamicViews: [{
        key: 'dyn',
        elements: [{ id: 'sub' }, { id: 's1' }],
        relationships: [{ id: 'imp', order: '1' }],
      }],
    },
  };
  const { model, report } = read(ws);
  assert.deepEqual(check(model, 'c4'), []);
  const land = model.views.find(v => v.id === 'land');
  const cont = model.views.find(v => v.id === 'cont');
  const dyn = model.views.find(v => v.id === 'dyn');
  assert.deepEqual(land.nodeIds, ['sub']);
  assert.deepEqual(cont.nodeIds, ['sub', ...Array.from({ length: 7 }, (_, i) => `ct${i + 1}`)]);
  assert.deepEqual(dyn.edges, ['sub-s1']);
  assert.equal(
    report.find(r => r.path === 'views.systemLandscapeViews[0].elements').message,
    'view land: Ct1, a container; Cp1, a component; Ct2, a container; Cp2, a component; Ct3, a container; and 9 more, are not drawn in a system landscape view: not shown',
  );
  assert.equal(
    report.find(r => r.path === 'views.containerViews[0].elements').message,
    'view cont: S1, a software system; S2, a software system; S3, a software system; S4, a software system; S5, a software system; and 2 more, are listed with what they hold, and only the view\'s subject is drawn as a boundary: not shown',
  );
});

test('audit 91 [17]: readStructurizr scales linearly on dynamicViews impliedStep, repeated wrong-level elements, and multi-system owners (timed)', () => {
  const measure = fn => {
    fn();
    fn();
    let best = Infinity, out;
    for (let k = 0; k < 5; k++) {
      const t0 = performance.now();
      out = fn();
      best = Math.min(best, performance.now() - t0);
    }
    return [best, out];
  };

  // 1) dynamicViews impliedStep with many model elements inside SZ_LIMIT
  const mkImplied = n => JSON.stringify({
    model: {
      people: Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}` })),
      softwareSystems: [
        {
          id: 's0', name: 'S0',
          containers: [{ id: 'c0', name: 'C0', relationships: [{ id: 'r0', sourceId: 'c0', destinationId: 'c1', description: 'u' }] }],
          relationships: [{ id: 'i0', sourceId: 's0', destinationId: 's1', linkedRelationshipId: 'r0', description: 'u' }],
        },
        { id: 's1', name: 'S1', containers: [{ id: 'c1', name: 'C1' }] },
      ],
    },
    views: { dynamicViews: Array.from({ length: n }, (_, k) => ({ key: `d${k}`, elements: [{ id: 's0' }, { id: 's1' }], relationships: [{ id: 'i0' }] })) },
  });
  const qImp = mkImplied(2000), fImp = mkImplied(8000);
  assert.ok(fImp.length <= (1 << 20), fImp.length);
  const [qImpMs] = measure(() => read(qImp));
  const [fImpMs, fImpOut] = measure(() => read(fImp));
  assert.equal(fImpOut.model.views.length, 8000);
  assert.ok(fImpMs < 8 * Math.max(qImpMs, 2), `impliedStep: 4x took ${(fImpMs / Math.max(qImpMs, 2)).toFixed(2)}x (${qImpMs.toFixed(2)}ms vs ${fImpMs.toFixed(2)}ms)`);

  // 2) wrong-level elements deduplication across 40 views within SZ_MAX / SZ_WORK
  const mkWrong = (n, nv = 40) => ({
    model: { softwareSystems: [{ id: 's1', name: 'S', containers: [{ id: 'ct1', name: 'Ct', components: Array.from({ length: n }, (_, i) => ({ id: `c${i}`, name: `C${i}` })) }] }] },
    views: { systemLandscapeViews: Array.from({ length: nv }, (_, k) => ({ key: `v${k}`, elements: Array.from({ length: n }, (_, i) => ({ id: `c${i}` })) })) },
  });
  const qWr = mkWrong(2498), fWr = mkWrong(9992);
  const [qWrMs] = measure(() => read(qWr));
  const [fWrMs, fWrOut] = measure(() => read(fWr));
  assert.equal(fWrOut.model.views.length, 40);
  assert.ok(fWrOut.report[0].message.includes('and 9987 more'));
  assert.ok(fWrMs < 8 * Math.max(qWrMs, 2), `wrong elements: 4x took ${(fWrMs / Math.max(qWrMs, 2)).toFixed(2)}x (${qWrMs.toFixed(2)}ms vs ${fWrMs.toFixed(2)}ms)`);

  // 3) owner exclusions deduplication across containerViews within SZ_MAX / SZ_WORK
  const mkOwners = (n, nv = 40) => ({
    model: {
      softwareSystems: [
        { id: 'sub', name: 'Sub', containers: [{ id: 'sc', name: 'SC' }] },
        ...Array.from({ length: n }, (_, i) => ({ id: `s${i}`, name: `S${i}`, containers: [{ id: `c${i}`, name: `C${i}` }] })),
      ],
    },
    views: {
      containerViews: Array.from({ length: nv }, (_, k) => ({
        key: `v${k}`, softwareSystemId: 'sub',
        elements: Array.from({ length: n }, (_, i) => [{ id: `s${i}` }, { id: `c${i}` }]).flat(),
      })),
    },
  });
  const qOw = mkOwners(1248), fOw = mkOwners(4992);
  const [qOwMs] = measure(() => read(qOw));
  const [fOwMs, fOwOut] = measure(() => read(fOw));
  assert.equal(fOwOut.model.views.length, 40);
  assert.ok(fOwOut.report[0].message.includes('and 4987 more'));
  assert.ok(fOwMs < 8 * Math.max(qOwMs, 2), `owners: 4x took ${(fOwMs / Math.max(qOwMs, 2)).toFixed(2)}x (${qOwMs.toFixed(2)}ms vs ${fOwMs.toFixed(2)}ms)`);
});
