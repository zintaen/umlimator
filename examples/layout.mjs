// layout() in Node, with no DOM and no browser: lays out every view of the example models and reports each view's
// longest line against its direct route. A host can run the same on the maps it generates, in CI.
//   node examples/layout.mjs [--max 3] [model.json ...]     exits 1 when a line runs more than --max times its direct route, 2 when --max is not a number of at least 1
import { readFileSync } from 'node:fs';
import { layout } from '../lib/umlimator-all.js';

const args = process.argv.slice(2), at = args.findIndex(a => a === '--max' || a.startsWith('--max='));
const given = at < 0 ? '3' : args[at] === '--max' ? args.splice(at, 2)[1] : args.splice(at, 1)[0].slice(6), max = Number(given);
// a limit that is no number (NaN) would let every layout pass: refused, so a CI step with a typo fails (audit 18)
if (!/^\s*\d/.test(given ?? '') || !Number.isFinite(max) || max < 1) { console.error(`--max takes a number of at least 1, not ${given === undefined ? 'nothing' : JSON.stringify(given)}`); process.exit(2); }
const files = args.length ? args : ['umlimator-atlas', 'shapes', 'monorepo'].map(n => new URL(`${n}.json`, import.meta.url));
const length = pts => pts.slice(1).reduce((a, p, i) => a + Math.abs(p[0] - pts[i][0]) + Math.abs(p[1] - pts[i][1]), 0);

let worst = 0;
for (const file of files) {
  const model = JSON.parse(readFileSync(file, 'utf8'));
  for (const view of model.views) {
    const g = layout(model, view.id);   // in Node, text widths are a font-independent estimate
    let top = { ratio: 1 };
    for (const e of g.edges) {
      if (e.from === e.to || !Array.isArray(e.pts) || e.pts.length < 2) continue;
      const [a, b] = [e.pts[0], e.pts.at(-1)], ratio = length(e.pts) / Math.max(Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]), 1);
      if (ratio > top.ratio) top = { ratio, line: `${e.from} -> ${e.to}` };
    }
    worst = Math.max(worst, top.ratio);
    console.log(`${String(model.title ?? String(file).split('/').pop()).padEnd(32)} ${String(view.id).padEnd(11)} ${String(g.nodes.length).padStart(2)} cards ${String(g.edges.length).padStart(2)} lines` +
      `  longest ${top.ratio.toFixed(2)}x its direct route${top.line ? ` (${top.line})` : ''}`);
  }
}
if (worst > max) { console.error(`a line runs ${worst.toFixed(2)} times its direct route; the limit is ${max}`); process.exit(1); }
