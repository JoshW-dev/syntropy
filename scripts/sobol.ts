// Global sensitivity of the society to the 26 tuned parameters: Sobol indices over the tuning box.
//   node scripts/sobol.ts [--n 96] [--ticks 12000] [--workers 16] [--boot 1000]
// Saltelli's design: two random matrices A and B of n rows, and for each parameter i a matrix AB_i
// that is A with column i taken from B, so n * (k + 2) worlds. A dummy column changes no parameter,
// only the seed: A_j and every AB_i but the dummy's share one seed and differ in one parameter, and
// the dummy's index is the noise floor. An index no larger than the dummy's is not distinguishable
// from seed noise. First-order indices use Saltelli (2010), total indices Jansen (1999), and the 95%
// intervals come from resampling rows. Writes paper/data/sobol.json.

import { availableParallelism } from 'node:os';
import { mkdirSync, writeFileSync } from 'node:fs';
import { Pool } from './pool.ts';
import type { ExpJob, ExpResult } from './exp-worker.ts';
import type { SocietyParams } from '../src/sim/society.ts';
import { makeRng } from '../src/sim/rng.ts';
import { SPACE, fromUnit } from './space.ts';

const args = parseArgs(process.argv.slice(2));
const N = Number(args.n ?? 96);
const ticks = Number(args.ticks ?? 12000);
const nWorkers = Number(args.workers ?? Math.max(1, availableParallelism() - 2));
const nBoot = Number(args.boot ?? 1000);
const K = SPACE.length + 1;
const DUMMY = SPACE.length;
const names = [...SPACE.map((d) => d.key as string), 'dummy'];

const rng = makeRng('sobol');
const A = Array.from({ length: N }, () => Array.from({ length: K }, () => rng.next()));
const B = Array.from({ length: N }, () => Array.from({ length: K }, () => rng.next()));

function overridesOf(u: number[]): Partial<SocietyParams> {
  const o: Partial<SocietyParams> = {};
  for (let i = 0; i < SPACE.length; i++) (o as Record<string, number>)[SPACE[i].key] = fromUnit(SPACE[i], u[i]);
  return o;
}

/** The outputs every world is measured on. A world that never reached government counts the cap. */
const OUTPUTS = ['government', 'govYear', 'syntropy', 'organized', 'largest', 'population'] as const;
type Output = (typeof OUTPUTS)[number];
function measure(r: ExpResult): Record<Output, number> {
  const s = r.summary;
  return {
    government: s.tGov >= 0 ? 1 : 0,
    govYear: (s.tGov >= 0 ? s.tGov : ticks) / 100,
    syntropy: s.syntropy,
    organized: s.organized,
    largest: s.maxRealm,
    population: s.pop,
  };
}

mkdirSync('paper/data', { recursive: true });
const pool = new Pool<Omit<ExpJob, 'id'>, ExpResult>(new URL('./exp-worker.ts', import.meta.url), nWorkers);
const t0 = performance.now();
let done = 0;
const total = N * (K + 2);
const run = (u: number[], j: number) =>
  pool.run({ seed: `s${j}.${Math.floor(u[DUMMY] * 1e9)}`, ticks, overrides: { society: overridesOf(u) }, every: 300 }).then((r) => {
    done++;
    if (done % 200 === 0) console.log(`[${((performance.now() - t0) / 1000).toFixed(0)}s] ${done}/${total} worlds`);
    return measure(r);
  });

const pA = Promise.all(A.map((u, j) => run(u, j)));
const pB = Promise.all(B.map((u, j) => run(u, j)));
const pAB = Array.from({ length: K }, (_, i) => Promise.all(A.map((u, j) => run(u.map((v, c) => (c === i ? B[j][i] : v)), j))));
const fA = await pA;
const fB = await pB;
const fAB = await Promise.all(pAB);
pool.close();

/** First-order (Saltelli 2010) and total (Jansen 1999) indices over the given rows. */
function indices(rows: number[], out: Output): { S: number[]; T: number[] } {
  const all = rows.flatMap((j) => [fA[j][out], fB[j][out]]);
  const mean = all.reduce((a, b) => a + b, 0) / all.length;
  const V = all.reduce((a, b) => a + (b - mean) ** 2, 0) / all.length;
  const S: number[] = [];
  const T: number[] = [];
  for (let i = 0; i < K; i++) {
    let s = 0;
    let t = 0;
    for (const j of rows) {
      const a = fA[j][out];
      const ab = fAB[i][j][out];
      s += fB[j][out] * (ab - a);
      t += (a - ab) ** 2;
    }
    S.push(V > 0 ? s / rows.length / V : 0);
    T.push(V > 0 ? t / (2 * rows.length) / V : 0);
  }
  return { S, T };
}

const quant = (xs: number[], q: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.round(q * (s.length - 1))))];
};
const brng = makeRng('sobol-boot');
const rowsAll = Array.from({ length: N }, (_, j) => j);
const result: Record<string, unknown> = { n: N, ticks, worlds: total, params: names, outputs: {} };
for (const out of OUTPUTS) {
  const point = indices(rowsAll, out);
  const bootS: number[][] = names.map(() => []);
  const bootT: number[][] = names.map(() => []);
  for (let b = 0; b < nBoot; b++) {
    const rows = rowsAll.map(() => brng.int(N));
    const { S, T } = indices(rows, out);
    for (let i = 0; i < K; i++) {
      bootS[i].push(S[i]);
      bootT[i].push(T[i]);
    }
  }
  const vals = [...fA, ...fB].map((r) => r[out]);
  const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
  (result.outputs as Record<string, unknown>)[out] = {
    mean,
    params: names.map((name, i) => ({
      name,
      S: point.S[i],
      S95: [quant(bootS[i], 0.025), quant(bootS[i], 0.975)],
      T: point.T[i],
      T95: [quant(bootT[i], 0.025), quant(bootT[i], 0.975)],
    })),
  };
  const ranked = names.map((name, i) => ({ name, T: point.T[i], S: point.S[i] })).sort((a, b) => b.T - a.T);
  console.log(`\n${out} (mean ${mean.toFixed(3)}): total index, first-order index`);
  for (const r of ranked.slice(0, 8)) console.log(`  ${r.name.padEnd(16)} T ${r.T.toFixed(3)}  S ${r.S.toFixed(3)}`);
  console.log(`  dummy            T ${point.T[DUMMY].toFixed(3)}  S ${point.S[DUMMY].toFixed(3)}`);
}
result.raw = { A, B, fA, fB, fAB };
writeFileSync('paper/data/sobol.json', JSON.stringify(result));
console.log(`\nwrote paper/data/sobol.json (${total} worlds in ${((performance.now() - t0) / 1000).toFixed(0)}s)`);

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
