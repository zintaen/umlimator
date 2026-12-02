// rules(): what a model says must hold, checked with no browser (#70).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rules, validate } from '../lib/umlimator.js';

const read = p => JSON.parse(readFileSync(new URL(p, import.meta.url)));

test('rules() finds nothing in the integration fixture and its import, whose rules hold, nor in a model without rules', () => {
  for (const f of ['integration', 'integration-c4']) assert.deepEqual(rules(read(`./fixtures/${f}.json`)), [], f);
  assert.ok(read('./fixtures/integration.json').rules.length >= 2);
  assert.deepEqual(rules({ nodes: [], views: [] }), []);
});

test('rules() names each break by its rule and view, words it as the check does, and targets the lines (and boxes) it is about', () => {
  const t = read('./rules.json'), edge = id => ({ type: 'edge', ids: [id], view: 'teams' });
  assert.deepEqual(rules(t), [
    { rule: 'apps-no-db', view: 'teams', message: 'view teams: edge App→Store breaks rule "Apps never call a database directly"', targets: [edge('app-store')] },
    { rule: 'api-owns-store', view: 'teams', message: 'view teams: edge App→Store breaks rule "Only the API writes the store"', targets: [edge('app-store')] },
    { rule: 'teams-acyclic', view: 'teams', message: 'view teams: boxes "Front team" and "Back team" form a cycle, which breaks rule "No cycles between teams"',
      targets: [{ type: 'container', id: 'front', view: 'teams' }, { type: 'container', id: 'back', view: 'teams' }, edge('app-store'), edge('api-store'), edge('worker-api')] },
  ]);
  assert.deepEqual(validate(t), []);
});

test('selectors: kinds as the map draws them, lists, boxes at any depth, not, a line that ends on a box, and views', () => {
  const m = { nodes: [{ id: 'ui', kind: 'web' }, { id: 'svc', kind: 'service' }, { id: 'db', kind: 'db' }, { id: 'q', kind: 'queue' }],
    edges: [{ id: 'e1', from: 'ui', to: 'db' }, { id: 'e2', from: 'svc', to: 'db' }, { id: 'e3', from: 'ui', to: 'inner' }, { id: 'e4', from: 'q', to: 'svc' }],
    views: [{ id: 'v', nodeIds: ['ui', 'svc', 'db', 'q'], containers: [{ id: 'outer', nodeIds: ['ui'] }, { id: 'inner', parent: 'outer', nodeIds: ['svc'] }] },
      { id: 'w', nodeIds: ['ui', 'db'] }] };
  const broken = r => rules({ ...m, rules: [{ id: 'r', ...r }] }).map(b => `${b.view}:${b.targets[0].ids}`);
  assert.deepEqual(broken({ from: { kind: 'frontend' }, to: { kind: 'database' } }), ['v:e1', 'w:e1']);   // "web" draws as a frontend, "db" as a database
  assert.deepEqual(broken({ from: { kind: ['frontend', 'backend'] }, to: { id: 'db' } }), ['v:e1', 'v:e2', 'w:e1']);
  assert.deepEqual(broken({ from: { container: 'outer' }, to: { kind: 'database' } }), ['v:e1', 'v:e2']);   // svc is in outer, through inner
  assert.deepEqual(broken({ from: { not: { kind: 'frontend' } }, to: { id: 'db' } }), ['v:e2']);
  assert.deepEqual(broken({ to: { container: 'inner' } }), ['v:e3', 'v:e4']);                           // a line that ends on the box is in it
  assert.deepEqual(broken({ to: { kind: 'backend' } }), ['v:e4']);                                       // a box has no kind
  assert.deepEqual(broken({ views: ['w'], from: { kind: 'frontend' } }), ['w:e1']);
});

test('a rule that names a box holds only in the views that draw one of its boxes: a not-container rule stays quiet elsewhere', () => {
  const m = { nodes: [{ id: 'ui', kind: 'web' }, { id: 'svc', kind: 'service' }, { id: 'db', kind: 'db' }],
    edges: [{ id: 'e1', from: 'ui', to: 'db' }, { id: 'e2', from: 'svc', to: 'db' }],
    views: [{ id: 'v', nodeIds: ['ui', 'svc', 'db'], containers: [{ id: 'core', nodeIds: ['svc', 'db'] }] }, { id: 'w', nodeIds: ['ui', 'db'] }] };
  const broken = r => rules({ ...m, rules: [{ id: 'r', ...r }] }).map(b => `${b.view}:${b.targets[0].ids}`);
  assert.deepEqual(broken({ from: { not: { container: 'core' } }, to: { id: 'db' } }), ['v:e1']);   // w draws no "core": ui→db is not a break there
  assert.deepEqual(broken({ from: { kind: 'frontend' }, to: { not: { id: 'core' } } }), ['v:e1']);    // a box's id names it too
  assert.deepEqual(broken({ from: { not: { container: 'core' } } }), ['v:e1']);
  assert.deepEqual(broken({ views: ['w'], from: { not: { container: 'core' } }, to: { id: 'db' } }), []); // views narrows it further
  assert.deepEqual(broken({ from: { kind: 'frontend' }, to: { id: 'db' } }), ['v:e1', 'w:e1']);    // no box named: every view
});

test('noCycles weighs a box against its siblings, at every depth; a line into a box\'s own inner box is no cycle', () => {
  const m = { nodes: ['a', 'b', 'c', 'd', 'x'].map(id => ({ id, kind: 'backend' })),
    edges: [{ id: 'ab', from: 'a', to: 'b' }, { id: 'ba', from: 'b', to: 'a' }, { id: 'cd', from: 'c', to: 'd' }, { id: 'dx', from: 'd', to: 'x' }, { id: 'xc', from: 'x', to: 'c' }],
    views: [{ id: 'v', nodeIds: ['a', 'b', 'c', 'd', 'x'], containers: [{ id: 'p', label: 'P', nodeIds: ['x'] },
      { id: 'p1', label: 'P1', parent: 'p', nodeIds: ['a', 'c'] }, { id: 'p2', label: 'P2', parent: 'p', nodeIds: ['b'] }, { id: 'q', label: 'Q', nodeIds: ['d'] }] }],
    rules: [{ id: 'acyclic', noCycles: true }] };
  // P→Q (c→d) and Q→P (d→x); P1⇄P2 inside P, drawn as one two-way line; x→c runs from P into its own P1: no cycle
  assert.deepEqual(rules(m).map(b => [b.message, b.targets.map(t => t.id || t.ids.join('+'))]), [
    ['view v: boxes "P" and "Q" form a cycle, which breaks rule "acyclic"', ['p', 'q', 'cd', 'dx']],
    ['view v: boxes "P1" and "P2" form a cycle, which breaks rule "acyclic"', ['p1', 'p2', 'ab+ba']],
  ]);
  m.edges = m.edges.filter(e => e.id !== 'dx' && e.id !== 'ba');
  assert.deepEqual(rules(m), []);
});

test('validate() checks rules: an id, from, to or noCycles, its views, and selectors that name nothing or misspell a kind', () => {
  const m = { nodes: [{ id: 'a', kind: 'frontend' }], views: [{ id: 'v', nodeIds: ['a'], containers: [{ id: 'box', nodeIds: ['a'] }] }],
    rules: [{ id: 'r', from: { kind: 'frontnd', id: 'ghost', container: ['box', 'nobox'], kinds: 'x' }, to: { not: { id: 'a' } } },
      { id: 'r', views: ['nope'] }, { title: 'no id', noCycles: true }, 'x'] };
  assert.deepEqual(validate(m).map(p => `${p.level} ${p.path}`).sort(), [
    'error rules[1]', 'error rules[1].id', 'error rules[1].views[0]', 'error rules[2].id', 'error rules[3]',
    'warning rules[0].from.container[1]', 'warning rules[0].from.id', 'warning rules[0].from.kind', 'warning rules[0].from.kinds',
  ]);
  assert.match(validate(m).find(p => p.path === 'rules[0].from.kind').message, /picks script cards/);
  assert.deepEqual(validate({ ...m, rules: 'none' }).map(p => p.path), ['rules']);
});

test('audit 4: two lines to two cards with one label that break a rule are two broken lines, not one message', () => {
  const m = { nodes: [{ id: 'web', label: 'Web' }, { id: 'orders-db', label: 'Postgres', kind: 'db' }, { id: 'users-db', label: 'Postgres', kind: 'db' }],
    edges: [{ id: 'e1', from: 'web', to: 'orders-db' }, { id: 'e2', from: 'web', to: 'users-db' }, { id: 'e3', from: 'web', to: 'users-db' }],
    views: [{ id: 'v', nodeIds: ['web', 'orders-db', 'users-db'] }], rules: [{ id: 'no-db', from: { id: 'web' }, to: { kind: 'db' } }] };
  assert.deepEqual(rules(m).map(r => r.targets[0].ids), [['e1'], ['e2', 'e3']], 'parallel lines still read as one');
});

test('audit 12: rules() leaves out a self-loop the view does not draw', () => {
  const m = { nodes: [{ id: 'orders', label: 'Orders', kind: 'db' }, { id: 'api', label: 'API', kind: 'service' }],
    edges: [{ id: 'retry', from: 'orders', to: 'orders' }, { id: 'q', from: 'api', to: 'orders' }], views: [{ id: 'v', nodeIds: ['orders', 'api'] }],
    rules: [{ id: 'no-db-out', title: 'a database calls nothing', from: { kind: 'db' } }] };
  assert.deepEqual(rules(m), []);
});

test('audit 86 [15]: rules() does not throw on Proxy models or prototype-getter nodes and rules', () => {
  const proxyBomb = new Proxy({}, { get() { throw new Error('proxy boom'); } });
  class BadRule { get from() { throw new Error('rule from boom'); } }
  class BadNode { get id() { throw new Error('node id boom'); } }
  assert.deepEqual(rules(proxyBomb), []);
  assert.doesNotThrow(() => rules({
    nodes: [{ id: 'a', label: 'A', kind: 'web' }, { id: 'b', label: 'B', kind: 'db' }, new BadNode()],
    edges: [{ id: 'e1', from: 'a', to: 'b' }],
    views: [{ id: 'v', nodeIds: ['a', 'b'] }],
    rules: [{ id: 'r1', from: { id: 'a' }, to: { id: 'b' } }, new BadRule()],
  }));
});

test('audit 87 [18]: rules() preserves valid rules despite getter-returned objects, stealth selector/view Proxies, cyclic not, and second-read traps', () => {
  class ProtoTitleObj { get title() { return { toString: 1 }; } }
  const nonEnumTitleProxy = Object.defineProperty(
    { id: 'r-ne', from: { kind: 'frontend' }, to: { kind: 'database' } },
    'title',
    { get: () => new Proxy({}, { get() { throw new Error('rule-proxy'); } }) },
  );
  const stealth = (base, key, valFn) => new Proxy(base, {
    ownKeys: () => Object.keys(base),
    getOwnPropertyDescriptor: (t, k) => Reflect.getOwnPropertyDescriptor(t, k),
    get: (t, k) => (k === key ? valFn() : Reflect.get(t, k)),
  });
  const secondRead = (base, key, valFn) => {
    let reads = 0;
    return new Proxy(base, {
      get(t, k) {
        if (k === key && ++reads > 1) return valFn();
        return Reflect.get(t, k);
      },
    });
  };

  // Regression: prototype and non-enumerable getters on rule.title preserve broken rule reporting
  for (const badRule of [
    Object.assign(new ProtoTitleObj(), { id: 'r-proto', from: { kind: 'frontend' }, to: { kind: 'database' } }),
    nonEnumTitleProxy,
  ]) {
    const out = rules({
      nodes: [{ id: 'a', label: 'A', kind: 'web' }, { id: 'b', label: 'B', kind: 'db' }],
      edges: [{ id: 'e1', from: 'a', to: 'b' }],
      views: [{ id: 'v', nodeIds: ['a', 'b'] }],
      rules: [badRule],
    });
    assert.deepEqual(out.map(r => r.rule), [badRule.id]);
  }

  // Stealth Proxy traps on selector.container, selector.not, and view.keepPairs + cyclic not
  const cycSel = { kind: 'frontend' };
  cycSel.not = cycSel;
  for (const [vn, vf] of [
    ['toString1', () => ({ toString: 1 })],
    ['sym', () => Symbol('r-sym')],
    ['throwProxy', () => new Proxy({}, { get() { throw new Error('r-boom'); } })],
  ]) {
    for (const key of ['container', 'not']) {
      const m = {
        nodes: [{ id: 'a', label: 'A', kind: 'web' }, { id: 'b', label: 'B', kind: 'db' }],
        edges: [{ id: 'e1', from: 'a', to: 'b' }],
        views: [stealth({ id: 'v', nodeIds: ['a', 'b'], containers: [{ id: 'box', nodeIds: ['a'] }] }, 'keepPairs', vf)],
        rules: [
          { id: 'r-bad', from: stealth({ kind: 'frontend' }, key, vf), to: { kind: 'database' } },
          { id: 'r-cyc', from: cycSel, to: { kind: 'database' } },
          { id: 'r-ok', title: 'Valid rule', from: { kind: 'frontend' }, to: { kind: 'database' } },
        ],
      };
      const got = rules(m);
      assert.ok(got.some(r => r.rule === 'r-ok'), `${vn} ${key} preserves valid sibling r-ok`);
    }
  }

  // Second-read Proxies throwing or returning Symbol / { toString: 1 } / null-proto on rule.title, rule.from, node.label, box.label
  for (const [vn, vf] of [
    ['toString1', () => ({ toString: 1 })],
    ['sym', () => Symbol('sr-sym')],
    ['nullProto', () => Object.create(null)],
    ['throwErr', () => { throw new Error('sr-boom'); }],
  ]) {
    const m2 = {
      nodes: [secondRead({ id: 'a', label: 'A', kind: 'web' }, 'label', vf), { id: 'b', label: 'B', kind: 'db' }],
      edges: [{ id: 'e1', from: 'a', to: 'b' }, { id: 'e2', from: 'b', to: 'a' }],
      views: [{
        id: 'v',
        nodeIds: ['a', 'b'],
        containers: [
          secondRead({ id: 'c1', label: 'C1', nodeIds: ['a'] }, 'label', vf),
          { id: 'c2', label: 'C2', nodeIds: ['b'] },
        ],
      }],
      rules: [
        secondRead({ id: 'r-sr', title: 'T', from: { kind: 'frontend' }, to: { kind: 'database' } }, 'title', vf),
        secondRead({ id: 'r-from-sr', title: 'T2', from: { kind: 'frontend' }, to: { kind: 'database' } }, 'from', vf),
        { id: 'r-ok', title: 'OK', from: { kind: 'frontend' }, to: { kind: 'database' } },
        { id: 'r-cyc-ok', title: 'NoCyc', noCycles: true },
      ],
    };
    const got = rules(m2);
    assert.ok(got.some(r => r.rule === 'r-ok'), `${vn} secondRead keeps r-ok: ${JSON.stringify(got)}`);
    assert.ok(got.some(r => r.rule === 'r-cyc-ok'), `${vn} secondRead keeps r-cyc-ok: ${JSON.stringify(got)}`);
  }
});
