// Challenge the claim that fear is the one necessary ingredient, from the fights themselves.
//   node scripts/fear.ts [--seeds 16] [--ticks 12000] [--workers 16]
// Runs worlds across fear values and reports, from the raw counts: joins and levels by fear, and at
// the tuned fear the loss risk the allegiance rule perceives against the losses organisms suffer.
// Writes paper/data/fear.json.

import { availableParallelism } from 'node:os';
import { mkdirSync, writeFileSync } from 'node:fs';
import { Pool } from './pool.ts';
import type { FearJob, FearResult } from './fear-worker.ts';

const args = parseArgs(process.argv.slice(2));
const nSeeds = Number(args.seeds ?? 16);
const ticks = Number(args.ticks ?? 12000);
const nWorkers = Number(args.workers ?? Math.max(1, availableParallelism() - 2));
const OMEGAS = [0, 0.02, 0.05, 0.1, 0.2, 0.5, 1];

const pool = new Pool<Omit<FearJob, 'id'>, FearResult>(new URL('./fear-worker.ts', import.meta.url), nWorkers);
const runs = await Promise.all(OMEGAS.flatMap((omega) => Array.from({ length: nSeeds }, (_, i) => pool.run({ seed: `f${i}`, ticks, omega, probeEvery: 100 }))));
pool.close();

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const byOmega = OMEGAS.map((omega) => {
  const rs = runs.filter((r) => r.omega === omega);
  const reached = (l: number) => rs.filter((r) => r.levels[l] >= 0).length;
  const years = (ticksAlone: number) => ticksAlone / 100;
  const lostAlonePerYear = sum(rs.map((r) => r.lostAlone)) / years(sum(rs.map((r) => r.ticksAlone)));
  const lostGroupedPerYear = sum(rs.map((r) => r.lostGrouped)) / years(sum(rs.map((r) => r.ticksGrouped)));
  const killedAlonePerYear = sum(rs.map((r) => r.killedAlone)) / years(sum(rs.map((r) => r.ticksAlone)));
  const killedGroupedPerYear = sum(rs.map((r) => r.killedGrouped)) / years(sum(rs.map((r) => r.ticksGrouped)));
  return {
    omega,
    worlds: rs.length,
    tribes: reached(2),
    hierarchy: reached(3),
    government: reached(4),
    joinsMedian: median(rs.map((r) => r.joins)),
    joinsTotal: sum(rs.map((r) => r.joins)),
    fightsMedian: median(rs.map((r) => r.fights)),
    shareAlone: sum(rs.map((r) => r.ticksAlone)) / Math.max(1, sum(rs.map((r) => r.ticksAlone + r.ticksGrouped))),
    lostAlonePerYear,
    lostGroupedPerYear,
    killedAlonePerYear,
    killedGroupedPerYear,
    perceivedAlone: sum(rs.map((r) => r.perceivedAlone)) / Math.max(1, sum(rs.map((r) => r.probesAlone))),
    perceivedGrouped: sum(rs.map((r) => r.perceivedGrouped)) / Math.max(1, sum(rs.map((r) => r.probesGrouped))),
  };
});

console.log('omega  tribes hier gov  joins(med) fights(med) alone  lost/yr alone  lost/yr grouped  perceived alone');
for (const b of byOmega) {
  console.log(
    `${b.omega.toFixed(2).padStart(5)}  ${String(b.tribes).padStart(5)} ${String(b.hierarchy).padStart(4)} ${String(b.government).padStart(3)}  ${String(b.joinsMedian).padStart(9)} ${String(b.fightsMedian).padStart(10)}  ${(100 * b.shareAlone).toFixed(0).padStart(4)}%  ${b.lostAlonePerYear.toFixed(4).padStart(12)}  ${b.lostGroupedPerYear.toFixed(4).padStart(14)}  ${b.perceivedAlone.toFixed(3).padStart(14)}`,
  );
}
mkdirSync('paper/data', { recursive: true });
writeFileSync('paper/data/fear.json', JSON.stringify({ seeds: nSeeds, ticks, byOmega }));
console.log('wrote paper/data/fear.json');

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
