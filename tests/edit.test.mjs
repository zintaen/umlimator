import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { written } from '../umlimator_edit.mjs';

const EDIT = fileURLToPath(new URL('../umlimator_edit.mjs', import.meta.url));
const EDIT_URL = new URL('../umlimator_edit.mjs', import.meta.url).href;
const fixture = name => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'));

function runEdit(model, steps, source) {
  const payload = source === undefined ? { model, steps } : { model, steps, source };
  const r = spawnSync(process.execPath, [EDIT], { input: JSON.stringify(payload), encoding: 'utf8', timeout: 5000 });
  assert.equal(r.status, 0, r.stderr || r.error?.message);
  return JSON.parse(r.stdout);
}

test('audit 82 [27]: written() falls back cleanly without hanging on unclosed JSON or crashing on empty/non-JSON source', () => {
  const before = { nodes: [{ id: 'a', label: 'A' }], views: [{ id: 'v', nodeIds: ['a'] }] };
  const after = { nodes: [{ id: 'a', label: 'B' }], views: [{ id: 'v', nodeIds: ['a'] }] };
  const fallback = JSON.stringify(after, null, 2) + '\n';

  for (const bad of ['', '   ', '\n\t', 'not json', '{} extra', 'true false']) {
    assert.equal(written(bad, before, after), fallback, JSON.stringify(bad));
  }

  for (const unclosed of ['{"a": 1', '{"a": "unclosed', '[1', '{1}', '"unclosed\\', '['.repeat(2000)]) {
    const r = spawnSync(process.execPath, [
      '--input-type=module', '-e',
      `import { written } from ${JSON.stringify(EDIT_URL)}; const [src, b, a] = JSON.parse(process.argv[1]); process.stdout.write(written(src, b, a));`,
      JSON.stringify([unclosed, before, after]),
    ], { encoding: 'utf8', timeout: 2000 });
    assert.equal(r.status, 0, `written(${JSON.stringify(unclosed.slice(0, 20))}) failed: signal=${r.signal} stderr=${r.stderr}`);
    assert.equal(r.stdout, fallback);

    const cli = spawnSync(process.execPath, [EDIT], {
      input: JSON.stringify({ model: before, steps: [{ op: 'set', id: 'a', path: 'label', value: 'B' }], source: unclosed }),
      encoding: 'utf8',
      timeout: 2000,
    });
    assert.equal(cli.status, 0, `stdin written(${JSON.stringify(unclosed.slice(0, 20))}) failed: signal=${cli.signal} stderr=${cli.stderr}`);
    assert.equal(JSON.parse(cli.stdout).text, fallback);
  }

  const kept = JSON.stringify(before, null, 2) + '\n';
  assert.equal(written(kept, before, before), kept);
  assert.equal(JSON.parse(written(kept, before, after)).nodes[0].label, 'B');
});

test('audit 82 [28]: renamed() preserves element.label, command keys, and present sides when custom id matches auto-generated id', () => {
  const mm = {
    schemaVersion: 2,
    nodes: [
      { id: 'root', type: 'mindmap.Topic', label: 'Plan' },
      { id: 'hosting', type: 'mindmap.Topic', label: 'Hosting', parent: 'root' },
      { id: 'staff', type: 'mindmap.Topic', label: 'Staff', parent: 'root' },
    ],
    views: [{ id: 'plan', diagram: 'mindmap', nodeIds: ['root', 'hosting', 'staff'] }],
  };
  const mmWorker = runEdit(mm, [{ tool: 'add_card', view: 'plan', label: 'worker', id: 'worker-node', box: 'root' }]);
  assert.equal(mmWorker.error, undefined);
  assert.deepEqual(mmWorker.model.nodes.find(n => n.id === 'worker-node')?.label, 'worker');

  const mmRight = runEdit(mm, [{ tool: 'add_card', view: 'plan', label: 'right', id: 'mm-right', box: 'root' }]);
  assert.equal(mmRight.error, undefined);
  assert.equal(mmRight.model.nodes.find(n => n.id === 'mm-right')?.label, 'right');
  assert.equal(mmRight.model.views[0].present.hosting.side, 'right');
  assert.equal(mmRight.model.views[0].present.staff.side, 'left');

  for (const kw of ['view', 'parent', 'label', 'op', 'element', 'id']) {
    const res = runEdit(mm, [{ tool: 'add_card', view: 'plan', label: kw, id: `mm-${kw}`, box: 'root' }]);
    assert.equal(res.error, undefined, kw);
    const added = res.model.nodes.find(n => n.id === `mm-${kw}`);
    assert.equal(added?.label, kw, kw);
    assert.equal(res.commands.at(-1).op, 'add', kw);
  }

  for (const [file, view, type] of [
    ['bookshop-order-to-shipment.json', 'order-to-shipment', 'Task'],
    ['uml-communication.json', 'checkout', 'Lifeline'],
    ['fulfil-activity.json', 'fulfil', 'Action'],
    ['buy-book-overview.json', 'buy-book', 'Decision'],
  ]) {
    const res = runEdit(fixture(file), [{ tool: 'add_card', view, label: 'worker', ...(type ? { type } : {}), id: 'worker-node' }]);
    assert.equal(res.error, undefined, file);
    assert.equal(res.model.nodes.find(n => n.id === 'worker-node')?.label, 'worker', file);
  }

  const commMsg = runEdit(fixture('uml-communication.json'), [
    { tool: 'connect', view: 'checkout', from: 'shopper', to: 'storefront', type: 'Call', label: 'm1', id: 'my-msg' },
  ]);
  assert.equal(commMsg.error, undefined);
  assert.equal(commMsg.model.edges.find(e => e.id === 'my-msg')?.label, 'm1');

  const mapModel = { nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], edges: [], views: [{ id: 'v', nodeIds: ['a', 'b'] }] };
  const mapCard = runEdit(mapModel, [{ tool: 'add_card', view: 'v', label: 'card1', id: 'my-card' }]);
  assert.equal(mapCard.error, undefined);
  assert.equal(mapCard.model.nodes.find(n => n.id === 'my-card')?.label, 'card1');
  const mapEdge = runEdit(mapModel, [{ tool: 'connect', view: 'v', from: 'a', to: 'b', label: 'line1', id: 'my-edge' }]);
  assert.equal(mapEdge.error, undefined);
  assert.equal(mapEdge.model.edges.find(e => e.id === 'my-edge')?.label, 'line1');

  const compRes = runEdit(fixture('uml-component.json'), [
    { tool: 'add_card', view: 'components', type: 'Interface', label: 'interface1', choose: 'Ball', id: 'my-ball' },
  ]);
  assert.equal(compRes.error, undefined);
  assert.equal(compRes.model.nodes.find(n => n.id === 'my-ball')?.label, 'interface1');
  assert.equal(compRes.model.views[0].present['my-ball']?.as, 'ball');

  const seqModel = {
    schemaVersion: 2,
    nodes: [
      { id: 'll1', type: 'uml.Lifeline', label: 'A' },
      { id: 'll2', type: 'uml.Lifeline', label: 'B' },
    ],
    edges: [],
    views: [{
      id: 's',
      diagram: 'uml.sequence',
      nodeIds: ['ll1', 'll2'],
      fragments: [{ id: 'ref1', type: 'uml.InteractionUse', label: 'sub', props: { covers: ['ll1', 'll2'] } }],
    }],
  };
  const seqAdd = runEdit(seqModel, [
    { tool: 'add_card', view: 's', type: 'Lifeline', label: 'lifeline1', id: 'll-custom' },
  ]);
  assert.equal(seqAdd.error, undefined);
  assert.equal(seqAdd.model.nodes.find(n => n.id === 'll-custom')?.label, 'lifeline1');
});

test('audit 82 [13]: connect() forwards choose to the type picker after choosing line kind (uml.InformationFlow and uml.RoleBinding)', () => {
  const ifModel = fixture('order-information-flow.json');

  const ask = runEdit(ifModel, [{ tool: 'connect', view: 'order-flows', from: 'shopper', to: 'payment-provider-component', type: 'Information flow' }]);
  assert.match(ask.error, /^connect asks which: "Order", /);

  const byLabel = runEdit(ifModel, [{ tool: 'connect', view: 'order-flows', from: 'shopper', to: 'payment-provider-component', type: 'Information flow', choose: 'Order', id: 'shopper-pays' }]);
  assert.equal(byLabel.error, undefined);
  assert.deepEqual(byLabel.model.edges.find(e => e.id === 'shopper-pays'), {
    id: 'shopper-pays',
    type: 'uml.InformationFlow',
    from: 'shopper',
    to: 'payment-provider-component',
    props: { conveyed: ['order-info'] },
  });

  const byIndex = runEdit(ifModel, [{ tool: 'connect', view: 'order-flows', from: 'shopper', to: 'payment-provider-component', type: 'uml.InformationFlow', choose: 1 }]);
  assert.equal(byIndex.error, undefined);
  const created = byIndex.commands.find(c => c.op === 'add')?.element;
  assert.equal(created?.type, 'uml.InformationFlow');
  assert.deepEqual(created?.props, { conveyed: ['card-details'] });

  const badEnd = runEdit(ifModel, [{ tool: 'connect', view: 'order-flows', from: 'shopper', to: 'order-info', type: 'Information flow', choose: 'Order' }]);
  assert.equal(badEnd.error, 'connect: An information flow joins two classes, interfaces, components or actors');

  const csModel = fixture('uml-composite-structure.json');
  const rbByLabel = runEdit(csModel, [{ tool: 'connect', view: 'inside', from: 'order-service.orders', to: 'order-events', type: 'Role binding', choose: 'publisher' }]);
  assert.equal(rbByLabel.error, undefined);
  const rb = rbByLabel.commands.find(c => c.op === 'add')?.element;
  assert.equal(rb?.type, 'uml.RoleBinding');
  assert.equal(rb?.label, 'publisher');
});

test('audit 82 [19]: connect() binds SysML constraint parameters and connects SysML/composite part ports', () => {
  const par = fixture('sysml-parametric-frame.json');

  const valToParam = runEdit(par, [{
    tool: 'connect', view: 'range',
    from: 'ebike.emptyConsumption', to: 'ebike.empty->range-equation.consumption',
    type: 'sysml.BindingConnector',
  }]);
  assert.equal(valToParam.error, undefined);
  const e1 = valToParam.commands.find(c => c.op === 'add')?.element;
  assert.deepEqual(e1, {
    id: e1.id,
    type: 'sysml.BindingConnector',
    from: 'ebike.emptyConsumption',
    to: 'range-equation.consumption',
    props: { ends: { to: { part: 'ebike.empty' } } },
  });

  const paramToVal = runEdit(par, [{
    tool: 'connect', view: 'range',
    from: 'ebike.empty->range-equation.consumption', to: 'ebike.emptyConsumption',
    type: 'Binding',
  }]);
  assert.equal(paramToVal.error, undefined);
  const e2 = paramToVal.commands.find(c => c.op === 'add')?.element;
  assert.equal(e2.from, 'ebike.emptyConsumption');
  assert.equal(e2.to, 'range-equation.consumption');
  assert.deepEqual(e2.props, { ends: { to: { part: 'ebike.empty' } } });

  const paramToParam = runEdit(par, [{
    tool: 'connect', view: 'range',
    from: 'ebike.usable->usable-energy.usable', to: 'ebike.empty->range-equation.energy',
    type: 'Binding',
  }]);
  assert.equal(paramToParam.error, undefined);
  assert.deepEqual(paramToParam.commands.find(c => c.op === 'add')?.element.props, {
    ends: { from: { part: 'ebike.usable' }, to: { part: 'ebike.empty' } },
  });

  const uniqueParam = runEdit(par, [{
    tool: 'connect', view: 'range',
    from: 'ebike.batteryCapacity', to: 'usable-energy.capacity',
    type: 'Binding',
  }]);
  assert.equal(uniqueParam.error, undefined);
  assert.deepEqual(uniqueParam.commands.find(c => c.op === 'add')?.element.props, {
    ends: { to: { part: 'ebike.usable' } },
  });

  const ambigParam = runEdit(par, [{
    tool: 'connect', view: 'range',
    from: 'ebike.emptyConsumption', to: 'range-equation.consumption',
    type: 'Binding',
  }]);
  assert.match(ambigParam.error, /more than one part/);
  assert.match(ambigParam.error, /ebike\.empty->range-equation\.consumption/);
  assert.match(ambigParam.error, /ebike\.laden->range-equation\.consumption/);

  const boxRefusal = runEdit(par, [{
    tool: 'connect', view: 'range',
    from: 'ebike.emptyConsumption', to: 'ebike.empty',
    type: 'Binding',
  }]);
  assert.equal(boxRefusal.error, 'connect: A binding joins values and parameters: pick a parameter of empty');

  const frameParam = runEdit(par, [{
    tool: 'connect', view: 'delivery-frame',
    from: 'delivery-range.consumption', to: 'delivery-range.round->range-equation.consumption',
    type: 'Binding',
  }]);
  assert.equal(frameParam.error, undefined);
  assert.deepEqual(frameParam.commands.find(c => c.op === 'add')?.element.props, {
    ends: { to: { part: 'delivery-range.round' } },
  });

  const ibd = fixture('sysml-internal-block.json');

  const portToPort = runEdit(ibd, [{
    tool: 'connect', view: 'inside-ebike',
    from: 'ebike.battery->battery.power', to: 'ebike.motor->motor.phases',
    type: 'sysml.Connector',
  }]);
  assert.equal(portToPort.error, undefined);
  assert.deepEqual(portToPort.commands.find(c => c.op === 'add')?.element, {
    id: portToPort.commands.find(c => c.op === 'add').element.id,
    type: 'sysml.Connector',
    from: 'battery.power',
    to: 'motor.phases',
    props: { ends: { from: { part: 'ebike.battery' }, to: { part: 'ebike.motor' } } },
  });

  const uniquePorts = runEdit(ibd, [{
    tool: 'connect', view: 'inside-ebike',
    from: 'battery.power', to: 'motor.phases',
    type: 'Connector',
  }]);
  assert.equal(uniquePorts.error, undefined);
  assert.deepEqual(uniquePorts.commands.find(c => c.op === 'add')?.element.props, {
    ends: { from: { part: 'ebike.battery' }, to: { part: 'ebike.motor' } },
  });

  const framePort = runEdit(ibd, [{
    tool: 'connect', view: 'inside-ebike',
    from: 'ebike.chargeSocket', to: 'ebike.dock->dock.charge',
    type: 'Connector',
  }]);
  assert.equal(framePort.error, undefined);
  assert.deepEqual(framePort.commands.find(c => c.op === 'add')?.element.props, {
    ends: { to: { part: 'ebike.dock' } },
  });

  const ambigPort = runEdit(ibd, [{
    tool: 'connect', view: 'inside-ebike',
    from: 'ebike.battery->battery.power', to: 'light.power',
    type: 'Connector',
  }]);
  assert.match(ambigPort.error, /more than one part/);
  assert.match(ambigPort.error, /ebike\.frontLight->light\.power/);
  assert.match(ambigPort.error, /ebike\.rearLight->light\.power/);

  const cs = fixture('uml-composite-structure.json');
  const csPorts = runEdit(cs, [{
    tool: 'connect', view: 'inside',
    from: 'order-service.checkout->checkout-flow.charges', to: 'order-service.payments',
    type: 'Connector',
  }]);
  assert.equal(csPorts.error, undefined);
  assert.deepEqual(csPorts.commands.find(c => c.op === 'add')?.element.props, {
    ends: { from: { part: 'order-service.checkout' } },
  });
});
