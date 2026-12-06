// What warns that a group will not survive its leader, and how early. Runs worlds on training seeds
// and on held-out seeds, measures every group of 20+ every 50 ticks, and scores each measurement as a
// predictor of the group failing its succession test, by the area under the ROC curve (AUC) on the
// held-out worlds only. The sign of each predictor and a logistic model are fitted on the training
// worlds. Also returns the branching of command trees for the comparison with human groups.
//   node scripts/signal.ts [--train 32] [--test 32] [--ticks 15000] [--workers 16]
// Writes paper/data/signal.json.

import { availableParallelism } from 'node:os';
import { mkdirSync, writeFileSync } from 'node:fs';
import { Pool } from './pool.ts';
import { FEATURES, type Feature, type SignalEvent, type SignalJob, type SignalResult } from './signal-worker.ts';
import { makeRng } from '../src/sim/rng.ts';

const args = parseArgs(process.argv.slice(2));
const nTrain = Number(args.train ?? 32);
const nTest = Number(args.test ?? 32);
const ticks = Number(args.ticks ?? 15000);
const nWorkers = Number(args.workers ?? Math.max(1, availableParallelism() - 2));
const LAGS = [0, 100, 200, 400, 700, 1000];
const job = { ticks, lags: LAGS, snapEvery: 50, minSize: 20 };

const pool = new Pool<Omit<SignalJob, 'id'>, SignalResult>(new URL('./signal-worker.ts', import.meta.url), nWorkers);
const t0 = performance.now();

// Measuring must not change the world: three seeds run measured and bare must end in the same state.
const checks = await Promise.all(['g0', 'g1', 'g2'].flatMap((seed) => [pool.run({ seed, ...job }), pool.run({ seed, ...job, bare: true })]));
for (let i = 0; i < checks.length; i += 2) {
  if (checks[i].hash !== checks[i + 1].hash) throw new Error(`measuring changed world ${checks[i].seed}`);
}
console.log('measuring leaves the world unchanged (3 of 3 seeds)');

const train = await Promise.all(Array.from({ length: nTrain }, (_, i) => pool.run({ seed: `g${i}`, ...job })));
const test = await Promise.all(Array.from({ length: nTest }, (_, i) => pool.run({ seed: `h${i}`, ...job })));
pool.close();
console.log(`${nTrain + nTest} worlds in ${((performance.now() - t0) / 1000).toFixed(0)}s`);

const trainEv = train.flatMap((r) => r.events);
const testEv = test.flatMap((r) => r.events);
const failed = (e: SignalEvent) => !e.survived;

/** AUC of score against failure (Mann-Whitney, ties count half). */
function auc(scores: number[], fail: boolean[]): number {
  const idx = scores.map((_, i) => i).sort((a, b) => scores[a] - scores[b]);
  let rankSum = 0;
  let nPos = 0;
  let i = 0;
  while (i < idx.length) {
    let j = i;
    while (j + 1 < idx.length && scores[idx[j + 1]] === scores[idx[i]]) j++;
    const rank = (i + j) / 2 + 1;
    for (let q = i; q <= j; q++) if (fail[idx[q]]) {
      rankSum += rank;
      nPos++;
    }
    i = j + 1;
  }
  const nNeg = idx.length - nPos;
  if (!nPos || !nNeg) return NaN;
  return (rankSum - (nPos * (nPos + 1)) / 2) / (nPos * nNeg);
}

const brng = makeRng('signal-boot');
/** 95% interval that resamples whole worlds, because the successions of one world are not independent. */
function bootAuc(scores: number[], fail: boolean[], worlds: string[], n = 1000): [number, number] {
  const byWorld = new Map<string, number[]>();
  worlds.forEach((w, i) => byWorld.set(w, [...(byWorld.get(w) ?? []), i]));
  const groups = [...byWorld.values()];
  const out: number[] = [];
  for (let b = 0; b < n; b++) {
    const s: number[] = [];
    const f: boolean[] = [];
    for (let g = 0; g < groups.length; g++) {
      for (const k of groups[brng.int(groups.length)]) {
        s.push(scores[k]);
        f.push(fail[k]);
      }
    }
    const a = auc(s, f);
    if (Number.isFinite(a)) out.push(a);
  }
  out.sort((a, b) => a - b);
  return [out[Math.floor(0.025 * out.length)], out[Math.floor(0.975 * out.length)]];
}

/** Logistic regression on standardised features, fitted by Newton's method with a small ridge. */
function fitLogistic(X: number[][], y: number[], ridge = 1e-2): { w: number[]; mu: number[]; sd: number[] } {
  const k = X[0].length;
  const mu = Array.from({ length: k }, (_, j) => X.reduce((a, r) => a + r[j], 0) / X.length);
  const sd = Array.from({ length: k }, (_, j) => Math.sqrt(X.reduce((a, r) => a + (r[j] - mu[j]) ** 2, 0) / X.length) || 1);
  const Z = X.map((r) => [1, ...r.map((v, j) => (v - mu[j]) / sd[j])]);
  const w = new Array(k + 1).fill(0);
  for (let it = 0; it < 50; it++) {
    const g = new Array(k + 1).fill(0);
    const H = Array.from({ length: k + 1 }, () => new Array(k + 1).fill(0));
    for (let i = 0; i < Z.length; i++) {
      const z = Z[i].reduce((a, v, j) => a + v * w[j], 0);
      const p = 1 / (1 + Math.exp(-z));
      for (let a = 0; a <= k; a++) {
        g[a] += (p - y[i]) * Z[i][a];
        for (let b = 0; b <= k; b++) H[a][b] += p * (1 - p) * Z[i][a] * Z[i][b];
      }
    }
    for (let a = 1; a <= k; a++) {
      g[a] += ridge * w[a];
      H[a][a] += ridge;
    }
    const step = solve(H, g);
    let moved = 0;
    for (let a = 0; a <= k; a++) {
      w[a] -= step[a];
      moved = Math.max(moved, Math.abs(step[a]));
    }
    if (moved < 1e-8) break;
  }
  return { w, mu, sd };
}

function solve(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    const d = M[c][c] || 1e-12;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / d;
      for (let q = c; q <= n; q++) M[r][q] -= f * M[c][q];
    }
  }
  return M.map((r, i) => r[n] / (r[i] || 1e-12));
}

const predict = (m: { w: number[]; mu: number[]; sd: number[] }, x: number[]) =>
  m.w[0] + x.reduce((a, v, j) => a + m.w[j + 1] * ((v - m.mu[j]) / m.sd[j]), 0);

const byLag = LAGS.map((lag, li) => {
  const tr = trainEv.filter((e) => e.at[li]);
  const te = testEv.filter((e) => e.at[li]);
  const trFail = tr.map(failed);
  const teFail = te.map(failed);
  const teWorld = te.map((e) => e.seed);
  const features = FEATURES.map((f: Feature) => {
    const trS = tr.map((e) => e.at[li]![f]);
    const sign = auc(trS, trFail) >= 0.5 ? 1 : -1;
    const teS = te.map((e) => sign * e.at[li]![f]);
    const a = auc(teS, teFail);
    return { feature: f, sign, auc: a, ci95: bootAuc(teS, teFail, teWorld) };
  });
  const X = tr.map((e) => FEATURES.map((f) => e.at[li]![f]));
  const model = fitLogistic(X, trFail.map((v) => (v ? 1 : 0)));
  const teScore = te.map((e) => predict(model, FEATURES.map((f) => e.at[li]![f])));
  const combined = { auc: auc(teScore, teFail), ci95: bootAuc(teScore, teFail, teWorld), weights: Object.fromEntries(FEATURES.map((f, j) => [f, model.w[j + 1]])) };
  const meanOf = (evs: SignalEvent[], f: Feature) => evs.reduce((a, e) => a + e.at[li]![f], 0) / Math.max(1, evs.length);
  const contrast = Object.fromEntries(FEATURES.map((f) => [f, { survived: meanOf(te.filter((e) => e.survived), f), failed: meanOf(te.filter(failed), f) }]));
  return { lag, train: { n: tr.length, failed: trFail.filter(Boolean).length }, test: { n: te.length, failed: teFail.filter(Boolean).length }, features, combined, contrast };
});

for (const row of byLag) {
  const top = [...row.features].sort((a, b) => b.auc - a.auc).slice(0, 5);
  console.log(`\nlag ${row.lag} ticks: test ${row.test.n} successions, ${row.test.failed} failed; combined AUC ${row.combined.auc.toFixed(3)} [${row.combined.ci95.map((v) => v.toFixed(3)).join(', ')}]`);
  for (const f of top) console.log(`  ${f.feature.padEnd(16)} AUC ${f.auc.toFixed(3)} [${f.ci95.map((v) => v.toFixed(3)).join(', ')}] sign ${f.sign}`);
}

// Command trees at the end of each run: members per rank, and the ratio between successive ranks.
const all = [...train, ...test];
const ratios: number[] = [];
for (const r of all) for (const counts of r.ranks) for (let d = 0; d + 1 < counts.length; d++) if (counts[d] > 0 && counts[d + 1] > 0) ratios.push(counts[d + 1] / counts[d]);
const geo = Math.exp(ratios.reduce((a, v) => a + Math.log(v), 0) / Math.max(1, ratios.length));
const spans = all.flatMap((r) => r.spans);
const sizes = all.flatMap((r) => r.ranks.map((c) => c.reduce((a, b) => a + b, 0))).sort((a, b) => a - b);
const median = (xs: number[]) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] : NaN);
const trees = {
  groups: sizes.length,
  sizeMedian: median(sizes),
  sizeP90: sizes[Math.floor(0.9 * (sizes.length - 1))],
  sizeMax: sizes[sizes.length - 1],
  rankRatioGeoMean: geo,
  rankRatios: ratios.length,
  spanMean: spans.reduce((a, b) => a + b, 0) / Math.max(1, spans.length),
  spanMedian: median(spans),
  depthMedian: median(all.flatMap((r) => r.ranks.map((c) => c.length))),
};
console.log(`\ncommand trees: ${JSON.stringify(trees)}`);
// Group lifetimes (Kaplan-Meier): a group still standing when its run stops is censored there.
type Life = { years: number; ended: boolean };
function kaplanMeier(lives: Life[]): { curve: [number, number][]; median: number } {
  const sorted = [...lives].sort((a, b) => a.years - b.years);
  let atRisk = sorted.length;
  let S = 1;
  const curve: [number, number][] = [[0, 1]];
  let median = NaN;
  let i = 0;
  while (i < sorted.length) {
    const t = sorted[i].years;
    let deaths = 0;
    let gone = 0;
    while (i < sorted.length && sorted[i].years === t) {
      if (sorted[i].ended) deaths++;
      gone++;
      i++;
    }
    if (deaths) {
      S *= 1 - deaths / atRisk;
      curve.push([t, S]);
      if (!Number.isFinite(median) && S <= 0.5) median = t;
    }
    atRisk -= gone;
  }
  return { curve, median };
}
const CLASSES = [
  { name: '5 to 14', lo: 5, hi: 15 },
  { name: '15 to 29', lo: 15, hi: 30 },
  { name: '30 or more', lo: 30, hi: Infinity },
];
const livesOf = (runs: SignalResult[], lo: number, hi: number): Life[] =>
  runs.flatMap((r) => r.realms.filter((g) => g.peak >= lo && g.peak < hi).map((g) => ({ years: ((g.ended >= 0 ? g.ended : r.end) - g.founded) / 100, ended: g.ended >= 0 })));
const lrng = makeRng('lifetime-boot');
const lifetimes = CLASSES.map((c) => {
  const lives = livesOf(all, c.lo, c.hi);
  const km = kaplanMeier(lives);
  const boots: number[] = [];
  for (let b = 0; b < 500; b++) {
    const runs = all.map(() => all[lrng.int(all.length)]);
    const m = kaplanMeier(livesOf(runs, c.lo, c.hi)).median;
    if (Number.isFinite(m)) boots.push(m);
  }
  boots.sort((a, b) => a - b);
  const groups = all.flatMap((r) => r.realms.filter((g) => g.peak >= c.lo && g.peak < c.hi));
  return {
    name: c.name,
    groups: lives.length,
    ended: lives.filter((l) => l.ended).length,
    medianYears: km.median,
    ci95: [boots[Math.floor(0.025 * boots.length)], boots[Math.floor(0.975 * boots.length)]],
    outlivedLeader: groups.filter((g) => g.rulers >= 2).length / Math.max(1, groups.length),
    curve: km.curve.filter((_, k, a) => k === 0 || k === a.length - 1 || k % Math.max(1, Math.floor(a.length / 120)) === 0),
  };
});
for (const l of lifetimes) console.log(`groups peaking at ${l.name}: ${l.groups} (${l.ended} ended), median life ${l.medianYears.toFixed(1)} years [${l.ci95.map((v) => v?.toFixed(1)).join(', ')}], ${Math.round(100 * l.outlivedLeader)}% outlived a leader`);

const allEv = [...trainEv, ...testEv];
const rate = { n: allEv.length, survived: allEv.filter((e) => e.survived).length };
console.log(`successions of 20+: ${rate.survived} of ${rate.n} survived`);

mkdirSync('paper/data', { recursive: true });
writeFileSync('paper/data/signal.json', JSON.stringify({ lags: LAGS, train: nTrain, test: nTest, ticks, byLag, trees, rate, lifetimes }));
console.log('wrote paper/data/signal.json');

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
