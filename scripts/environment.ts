// The environments a viewer can pick, measured the same way: the society from outside in each food map,
// water and climate, with the settings the Environment panel uses.
//   node scripts/environment.ts [--seeds 32] [--ticks 12000] [--workers 16]
// Every number is averaged over the second half of a run, which is one whole cycle of the climates.
// Writes paper/data/environment.json.

import { availableParallelism } from 'node:os';
import { mkdirSync, writeFileSync } from 'node:fs';
import { Pool } from './pool.ts';
import type { ExpJob, ExpResult } from './exp-worker.ts';
import type { SocietyParams } from '../src/sim/society.ts';
import type { Fingerprint } from '../src/sim/score.ts';
import { CLIMATE_PRESETS, FOOD_PRESETS, WATER_PRESETS } from '../src/sim/world.ts';
import { quantile } from './plot.ts';

const args = parseArgs(process.argv.slice(2));
const nSeeds = Number(args.seeds ?? 32);
const ticks = Number(args.ticks ?? 12000);
const nWorkers = Number(args.workers ?? Math.max(1, availableParallelism() - 2));
const PERIOD = ticks / 2;

const food = (map: string) => FOOD_PRESETS.find((f) => f.map === map)!;
const water = (map: string) => WATER_PRESETS.find((w) => w.map === map)!;
const swing = (name: string) => CLIMATE_PRESETS.find((c) => c.name === name)!.swing;
const conditions: { key: string; name: string; society: Partial<SocietyParams> }[] = [
  { key: 'usual', name: 'The model', society: {} },
  { key: 'plain', name: 'Plain', society: { foodMap: 'plain', foodCapacity: food('plain').capacity } },
  { key: 'islands', name: 'Islands', society: { foodMap: 'islands', foodCapacity: food('islands').capacity } },
  { key: 'foodHalves', name: 'Rich and poor halves', society: { foodMap: 'halves', foodCapacity: food('halves').capacity } },
  { key: 'clear', name: 'Clear', society: { waterMap: 'clear', foodCapacity: water('clear').capacity } },
  { key: 'murky', name: 'Murky', society: { waterMap: 'murky', foodCapacity: water('murky').capacity } },
  { key: 'waterHalves', name: 'Half murky', society: { waterMap: 'halves', foodCapacity: water('halves').capacity } },
  { key: 'pockets', name: 'Murky pockets', society: { waterMap: 'pockets', foodCapacity: water('pockets').capacity } },
  { key: 'mild', name: 'Mild cycle', society: { climateSwing: swing('mild'), climatePeriod: PERIOD } },
  { key: 'strong', name: 'Strong cycle', society: { climateSwing: swing('strong'), climatePeriod: PERIOD } },
];

const pool = new Pool<Omit<ExpJob, 'id'>, ExpResult>(new URL('./exp-worker.ts', import.meta.url), nWorkers);
const t0 = performance.now();
const runs = await Promise.all(conditions.map((c) => Promise.all(Array.from({ length: nSeeds }, (_, i) => pool.run({ seed: `n${i}`, ticks, overrides: { society: c.society }, every: 600 })))));
pool.close();

const med = (xs: number[]) => quantile(xs.filter(Number.isFinite), 0.5);
const measure = (fs: Fingerprint[]) => ({
  organisms: med(fs.map((f) => f.pop)),
  inView: med(fs.map((f) => f.inView)),
  inGroups: med(fs.map((f) => f.inGroups)),
  groups: med(fs.map((f) => f.groups)),
  ranks: med(fs.map((f) => f.ranks)),
  otherLineage: med(fs.map((f) => f.otherLineage)),
  leaderDeaths: fs.reduce((a, f) => a + f.leaderDeaths, 0),
  regroup: fs.reduce((a, f) => a + f.regrouped, 0) / Math.max(1, fs.reduce((a, f) => a + f.leaderDeaths, 0)),
});
type Row = ReturnType<typeof measure> & { key: string; name: string; worlds: number; government: number | null };
const rows: Row[] = conditions.flatMap((c, k) => {
  const rs = runs[k];
  const whole: Row = { key: c.key, name: c.name, worlds: rs.length, government: rs.filter((r) => r.levels[4] >= 0).length, ...measure(rs.map((r) => r.fingerprint)) };
  if (c.key !== 'waterHalves') return [whole];
  const side = (name: string, label: string): Row => ({ key: `${c.key}-${name}`, name: label, worlds: rs.length, government: null, ...measure(rs.map((r) => r.regions.find((g) => g.name === name)!.fingerprint)) });
  return [whole, side('murky', 'its murky half'), side('clear', 'its clear half')];
});

/** Spearman's rank correlation. */
function spearman(a: number[], b: number[]): number {
  const rank = (xs: number[]) => {
    const order = xs.map((_, i) => i).sort((i, j) => xs[i] - xs[j]);
    const r = new Array<number>(xs.length);
    order.forEach((i, k) => (r[i] = k));
    return r;
  };
  const [x, y] = [rank(a), rank(b)];
  const m = (xs: number[]) => xs.reduce((s, v) => s + v, 0) / xs.length;
  const [mx, my] = [m(x), m(y)];
  return x.reduce((s, v, i) => s + (v - mx) * (y[i] - my), 0) / Math.sqrt(x.reduce((s, v) => s + (v - mx) ** 2, 0) * y.reduce((s, v) => s + (v - my) ** 2, 0));
}
const whole = rows.filter((r) => r.government !== null);
const crowding = spearman(whole.map((r) => r.inView), whole.map((r) => r.inGroups));

for (const r of rows) {
  console.log(`${r.name.padEnd(22)} gov ${r.government === null ? '  -  ' : `${r.government}/${r.worlds}`}  organisms ${r.organisms.toFixed(0).padStart(5)}  in view ${r.inView.toFixed(1).padStart(4)}  in groups ${(100 * r.inGroups).toFixed(0).padStart(3)}%  groups ${r.groups.toFixed(1).padStart(4)}  ranks ${r.ranks.toFixed(1)}  other lineage ${(100 * r.otherLineage).toFixed(0)}%  outlive leader ${(100 * r.regroup).toFixed(0)}% of ${r.leaderDeaths}`);
}
console.log(`share in groups against organisms in view, ${whole.length} environments: rank correlation ${crowding.toFixed(2)}`);
mkdirSync('paper/data', { recursive: true });
writeFileSync('paper/data/environment.json', JSON.stringify({ seeds: nSeeds, ticks, crowding, rows }));
console.log(`wrote paper/data/environment.json (${nSeeds * conditions.length} worlds in ${((performance.now() - t0) / 1000).toFixed(0)}s)`);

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
