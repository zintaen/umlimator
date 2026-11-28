// The edit corpus of the layout quality score (docs/diagrams/notes/layout-flow.md section 4.3, step 12 of section 12): it is
// committed and is what its seeded generator writes, and each pair applies and validates.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { apply, validate } from '../lib/umlimator-all.js';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const EDITS = JSON.parse(readFileSync(join(ROOT, 'bench/edits/edits.json'), 'utf8'));
const run = (cmd, args, env = {}) => spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8', env: { PATH: process.env.PATH, HOME: process.env.HOME, ...env } });

test('edit corpus: bench/edits/edits.json is what bench/gen-edits.mjs writes', () => {
  const r = run(process.execPath, ['bench/gen-edits.mjs', '--check']);
  assert.equal(r.status, 0, r.stderr);
});

test('edit corpus: five kinds of edit, each pair applies to its bench model and validates, its touched cards are on the view', () => {
  assert.deepEqual([...new Set(EDITS.pairs.map(p => p.kind))].sort(), ['add-card', 'add-line', 'move-into-box', 'remove-line', 'rename']);
  assert.ok(EDITS.pairs.length >= 100);
  const models = {};
  for (const p of EDITS.pairs) {
    const m = models[p.model] ||= JSON.parse(readFileSync(join(ROOT, p.model), 'utf8')), after = apply(m, p.commands);
    assert.deepEqual(validate(after).filter(x => x.level === 'error'), [], p.id);
    const v = after.views.find(x => x.id === p.view);
    assert.ok(p.touched.length && p.touched.every(id => v.nodeIds.includes(id)), p.id);
  }
});

test('edit corpus: bench/score-expected-edits.json lists every pair', () => {
  const e = JSON.parse(readFileSync(join(ROOT, 'bench/score-expected-edits.json'), 'utf8'));
  assert.equal(e.corpus, 'edits');
  assert.deepEqual(Object.keys(e.views).sort(), EDITS.pairs.map(p => 'edits/' + p.id).sort());
});
