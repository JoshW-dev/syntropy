// Does fear last when organisms inherit it? Every offspring takes its parent's fear times a small
// random factor, and an idle trait that nothing reads is inherited the same way as the control.
//   node scripts/inherit.ts [--seeds 16] [--ticks 60000] [--drift 0.15] [--workers 16]
// Three starting levels of fear, then two controls from the usual level: no tax, and harsher fights.
// Writes paper/data/inherit.json.

import { availableParallelism } from 'node:os';
import { mkdirSync, writeFileSync } from 'node:fs';
import { Pool } from './pool.ts';
import type { InheritJob, InheritResult } from './inherit-worker.ts';
import { DEFAULT_SOCIETY, type SocietyParams } from '../src/sim/society.ts';
import { makeRng } from '../src/sim/rng.ts';

const args = parseArgs(process.argv.slice(2));
const nSeeds = Number(args.seeds ?? 16);
const ticks = Number(args.ticks ?? 60000);
const drift = Number(args.drift ?? 0.15);
const nWorkers = Number(args.workers ?? Math.max(1, availableParallelism() - 2));
const EVERY = 1000;

const conditions: { key: string; name: string; fear: number; ticks: number; society: Partial<SocietyParams> }[] = [
  { key: 'low', name: 'From 0.3', fear: 0.3, ticks, society: {} },
  { key: 'usual', name: 'From 1', fear: 1, ticks, society: {} },
  { key: 'high', name: 'From 2', fear: 2, ticks, society: {} },
  { key: 'noTax', name: 'No tax', fear: 1, ticks: Math.round((ticks * 2) / 3), society: { tribute: 0 } },
  { key: 'harsh', name: 'Harsher fights', fear: 1, ticks: Math.round((ticks * 2) / 3), society: { fightChance: 4 * DEFAULT_SOCIETY.fightChance, bite: 4 } },
];

const pool = new Pool<Omit<InheritJob, 'id'>, InheritResult>(new URL('./inherit-worker.ts', import.meta.url), nWorkers);
const t0 = performance.now();
const runs = await Promise.all(
  conditions.map((c) => Promise.all(Array.from({ length: nSeeds }, (_, i) => pool.run({ seed: `i${i}`, ticks: c.ticks, every: EVERY, society: { fear: c.fear, fearDrift: drift, ...c.society } })))),
);
pool.close();

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const rng = makeRng('inherit-boot');
function interval(xs: number[], n = 2000): [number, number] {
  const ms = Array.from({ length: n }, () => mean(xs.map(() => xs[rng.int(xs.length)]))).sort((a, b) => a - b);
  return [ms[Math.floor(0.025 * n)], ms[Math.floor(0.975 * n)]];
}
/**
 * Organisms alone against members of a group, compared inside one world and one decade and then
 * averaged with Mantel-Haenszel weights, so that a young world with food everywhere does not count
 * as an effect of standing alone.
 */
function compare(rs: InheritResult[]) {
  let w = 0;
  const at = { birthsAlone: 0, birthsGrouped: 0, foodAlone: 0, foodGrouped: 0 };
  for (const r of rs) {
    for (const { alone: a, grouped: g } of r.decades) {
      if (!a.looks || !g.looks) continue;
      const k = (a.ticks * g.ticks) / (a.ticks + g.ticks);
      w += k;
      at.birthsAlone += (k * 100 * a.births) / a.ticks;
      at.birthsGrouped += (k * 100 * g.births) / g.ticks;
      at.foodAlone += (k * a.food) / a.looks;
      at.foodGrouped += (k * g.food) / g.looks;
    }
  }
  const m = { birthsAlone: at.birthsAlone / w, birthsGrouped: at.birthsGrouped / w, foodAlone: at.foodAlone / w, foodGrouped: at.foodGrouped / w };
  return { ...m, birthRatio: m.birthsAlone / m.birthsGrouped, foodRatio: m.foodAlone / m.foodGrouped };
}

const rows = conditions.map((c, k) => {
  const rs = runs[k];
  const times = Array.from({ length: Math.floor(c.ticks / EVERY) }, (_, t) => (t + 1) * EVERY);
  const curve = times.map((tick, t) => {
    const at = rs.map((r) => r.samples[t]).filter((x) => x !== undefined && x.tick === tick);
    return { year: tick / 100, worlds: at.length, fear: Math.exp(mean(at.map((x) => x.lnFear))), idle: Math.exp(mean(at.map((x) => x.lnIdle))), inGroups: mean(at.map((x) => x.inGroups)), organisms: mean(at.map((x) => x.organisms)) };
  });
  const last = rs.map((r) => r.samples[r.samples.length - 1]);
  const dFear = last.map((x) => x.lnFear - Math.log(c.fear));
  const dIdle = last.map((x) => x.lnIdle);
  return {
    key: c.key,
    name: c.name,
    start: c.fear,
    years: c.ticks / 100,
    worlds: rs.length,
    government: rs.filter((r) => r.levels[4] >= 0).length,
    fell: dFear.filter((d) => d < 0).length,
    end: Math.exp(mean(last.map((x) => x.lnFear))),
    endMax: Math.exp(Math.max(...last.map((x) => x.lnFear))),
    endInGroups: mean(last.map((x) => x.inGroups)),
    fearFactor: Math.exp(mean(dFear)),
    fearFactor95: interval(dFear).map(Math.exp),
    idleFactor: Math.exp(mean(dIdle)),
    idleFactor95: interval(dIdle).map(Math.exp),
    halfYear: curve.find((p) => p.fear < c.fear / 2)?.year ?? null,
    dissolvedYear: curve.find((p, t) => p.inGroups < 0.05 && curve.slice(0, t).some((q) => q.inGroups > 0.2))?.year ?? null,
    ...compare(rs),
    curve,
  };
});

for (const r of rows) {
  console.log(`\n${r.name}: ${r.worlds} worlds, ${r.years} years, government in ${r.government}; fear fell in ${r.fell}, to ${r.end.toFixed(2)} (highest ${r.endMax.toFixed(2)})`);
  console.log(`  fear x${r.fearFactor.toFixed(3)} [${r.fearFactor95.map((v) => v.toFixed(3)).join(', ')}], idle trait x${r.idleFactor.toFixed(2)} [${r.idleFactor95.map((v) => v.toFixed(2)).join(', ')}]; halved by year ${r.halfYear}, groups gone by year ${r.dissolvedYear}`);
  console.log(`  same world, same decade: births per organism-year ${r.birthsAlone.toFixed(4)} alone, ${r.birthsGrouped.toFixed(4)} in a group (x${r.birthRatio.toFixed(2)}); food underfoot ${r.foodAlone.toFixed(3)} alone, ${r.foodGrouped.toFixed(3)} in a group (x${r.foodRatio.toFixed(2)})`);
}
mkdirSync('paper/data', { recursive: true });
writeFileSync('paper/data/inherit.json', JSON.stringify({ seeds: nSeeds, drift, rows }));
console.log(`\nwrote paper/data/inherit.json (${nSeeds * conditions.length} worlds in ${((performance.now() - t0) / 1000).toFixed(0)}s)`);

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
