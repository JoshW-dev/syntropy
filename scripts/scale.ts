// Does the society change with the size of its world? Runs the same seeds in rooms of several sizes
// (see scaleWorld) and reports the ladder and the society's shape in each.
//   node scripts/scale.ts [--sizes 1,2,4,10] [--seeds 16] [--ticks 15000] [--workers 16]
// Writes paper/data/scale.json.

import { availableParallelism } from 'node:os';
import { mkdirSync, writeFileSync } from 'node:fs';
import { Pool } from './pool.ts';
import type { ExpJob, ExpResult } from './exp-worker.ts';
import { quantile } from './plot.ts';

const args = parseArgs(process.argv.slice(2));
const sizes = (args.sizes ?? '1,2,4,10').split(',').map(Number);
const nSeeds = Number(args.seeds ?? 16);
const ticks = Number(args.ticks ?? 15000);
const nWorkers = Number(args.workers ?? Math.max(1, availableParallelism() - 2));

const pool = new Pool<Omit<ExpJob, 'id'>, ExpResult>(new URL('./exp-worker.ts', import.meta.url), nWorkers);
const t0 = performance.now();
const runs = await Promise.all(
  sizes.flatMap((size) => Array.from({ length: nSeeds }, (_, i) => pool.run({ seed: `z${i}`, ticks, overrides: { size }, every: 300 }).then((r) => ({ size, r })))),
);
pool.close();

const rows = sizes.map((size) => {
  const rs = runs.filter((x) => x.size === size).map((x) => x.r);
  const year = (lv: number) => quantile(rs.map((r) => r.levels[lv]).filter((t) => t >= 0).map((t) => t / 100), 0.5);
  const med = (f: (r: ExpResult) => number) => quantile(rs.map(f), 0.5);
  return {
    size,
    worlds: rs.length,
    tribes: rs.filter((r) => r.levels[2] >= 0).length,
    hierarchy: rs.filter((r) => r.levels[3] >= 0).length,
    government: rs.filter((r) => r.levels[4] >= 0).length,
    tribesYear: year(2),
    hierarchyYear: year(3),
    governmentYear: year(4),
    population: med((r) => r.summary.pop),
    groups: med((r) => r.summary.realms),
    largest: med((r) => r.summary.maxRealm),
    organized: med((r) => r.summary.organized),
    syntropy: med((r) => r.summary.syntropy),
    inGroups: med((r) => r.fingerprint.inGroups),
    inView: med((r) => r.fingerprint.inView),
    successions: rs.reduce((a, r) => a + r.successions.filter((s) => s.members >= 20).length, 0),
    survived: rs.reduce((a, r) => a + r.successions.filter((s) => s.members >= 20 && s.survived).length, 0),
  };
});
for (const r of rows) console.log(JSON.stringify(r));
mkdirSync('paper/data', { recursive: true });
writeFileSync('paper/data/scale.json', JSON.stringify({ seeds: nSeeds, ticks, rows }));
console.log(`wrote paper/data/scale.json (${runs.length} worlds in ${((performance.now() - t0) / 1000).toFixed(0)}s)`);

function parseArgs(argv: string[]): Record<string, string> {
  const o: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) o[a.slice(2)] = '';
    else o[a.slice(2)] = argv[++i];
  }
  return o;
}
