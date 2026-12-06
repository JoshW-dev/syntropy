// Succession-signal worker: runs one world headless, measures every group of minSize or more every
// snapEvery ticks, and when a group's leader dies returns those measurements at each lag before the
// death together with whether the group passed the succession test. Measuring reads the world and
// changes nothing in it (scripts/signal.ts checks this against an unmeasured run).

import { parentPort } from 'node:worker_threads';
import { grow, withOverrides, type Overrides } from '../src/sim/world.ts';
import type { Society } from '../src/sim/society.ts';

export interface SignalJob {
  id: number;
  seed: string;
  ticks: number;
  /** Ticks before the leader's death at which the group's measurements are returned. */
  lags: number[];
  snapEvery: number;
  minSize: number;
  /** Measure nothing, and return only the final state's hash (the no-interference check). */
  bare?: boolean;
  /** Settings for the world; the tuned model when absent. */
  overrides?: Overrides;
}

export const FEATURES = [
  'size',
  'ranks',
  'kinShare',
  'heirShare',
  'branches',
  'spread',
  'leaderReach',
  'mutualSight',
  'branchAgreement',
  'loyaltyMargin',
  'wavering',
  'pressure',
  'leaderAge',
] as const;
export type Feature = (typeof FEATURES)[number];

export interface SignalEvent {
  seed: string;
  /** Tick the leader died. */
  died: number;
  members: number;
  keep: number;
  survived: boolean;
  /** Measurements at each lag, or null where the group had not yet been measured that far back. */
  at: (Record<Feature, number> | null)[];
}

export interface SignalResult {
  seed: string;
  events: SignalEvent[];
  /** Members at each rank below the leader, for every standing group of minSize+ at the end. */
  ranks: number[][];
  /** Direct followers of every organism that has any, at the end. */
  spans: number[];
  /** Every group the run recorded: when it formed and ended (-1 if standing at the end), its peak and leaders. */
  realms: { founded: number; ended: number; peak: number; rulers: number }[];
  /** Tick the run stopped. */
  end: number;
  hash: number;
}

const WAVERING = 0.1;

/** Every measurement of the group led by root R, or null if it has fewer than two members. */
function measure(s: Society, R: number): Record<Feature, number> | null {
  const members: number[] = [];
  const branchOf: number[] = [];
  const branches: number[] = [];
  for (let c = s.firstChild[R]; c >= 0; c = s.nextSib[c]) {
    const b = branches.length;
    branches.push(c);
    const stack = [c];
    while (stack.length) {
      const k = stack.pop()!;
      members.push(k);
      branchOf.push(b);
      for (let g = s.firstChild[k]; g >= 0; g = s.nextSib[g]) stack.push(g);
    }
  }
  const n = members.length;
  if (n < 2) return null;
  const P = s.pos;
  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (const k of members) {
    cx += P[3 * k];
    cy += P[3 * k + 1];
    cz += P[3 * k + 2];
  }
  cx /= n;
  cy /= n;
  cz /= n;
  let spread = 0;
  for (const k of members) spread += Math.hypot(P[3 * k] - cx, P[3 * k + 1] - cy, P[3 * k + 2] - cz);
  spread = spread / n / s.senseAtPoint(cx, cy, cz);

  const dist = (a: number, b: number) => Math.hypot(P[3 * a] - P[3 * b], P[3 * a + 1] - P[3 * b + 1], P[3 * a + 2] - P[3 * b + 2]);
  const sense = members.map((k) => s.senseAt(k));
  const leaderSense = s.senseAt(R);
  let reach = 0;
  for (const k of members) if (dist(k, R) <= leaderSense) reach++;

  // Pairs of members that can see each other, and for each member the branch with the most mass
  // in its sight: the branch it would most likely regroup around if the leader died now.
  let pairs = 0;
  let seen = 0;
  const vote = new Array(branches.length).fill(0);
  const massIn = new Array(branches.length).fill(0);
  for (let a = 0; a < n; a++) {
    massIn.fill(0);
    const ka = members[a];
    for (let b = 0; b < n; b++) {
      const kb = members[b];
      const d = dist(ka, kb);
      if (b > a) {
        pairs++;
        if (d <= Math.min(sense[a], sense[b])) seen++;
      }
      if (d <= sense[a]) massIn[branchOf[b]] += s.mass[kb];
    }
    let best = 0;
    for (let q = 1; q < massIn.length; q++) if (massIn[q] > massIn[best]) best = q;
    vote[best]++;
  }

  // The allegiance rule's own view: how much better each member scores its current choice than its
  // best alternative, and how much unallied mass it sees against allied mass.
  let margin = 0;
  let wavering = 0;
  let pressure = 0;
  let counted = 0;
  for (const k of members) {
    const e = s.explain(k);
    if (!e) continue;
    const cur = e.options[e.current];
    let alt = -Infinity;
    for (let q = 0; q < e.options.length; q++) if (q !== e.current && e.options[q].u > alt) alt = e.options[q].u;
    const m = Number.isFinite(alt) ? cur.u - alt : 1;
    margin += m;
    if (m < WAVERING) wavering++;
    pressure += cur.threat / Math.max(1e-9, cur.allies);
    counted++;
  }

  let heir = 0;
  for (const c of branches) heir = Math.max(heir, s.subSize[c]);
  return {
    size: n + 1,
    ranks: s.subDepth[R] + 1,
    kinShare: s.kinCount[R] / s.subSize[R],
    heirShare: heir / n,
    branches: branches.length,
    spread,
    leaderReach: reach / n,
    mutualSight: pairs ? seen / pairs : 1,
    branchAgreement: Math.max(...vote) / n,
    loyaltyMargin: counted ? margin / counted : 0,
    wavering: counted ? wavering / counted : 0,
    pressure: counted ? pressure / counted : 0,
    leaderAge: s.age[R] / Math.max(1, s.life[R]),
  };
}

function stateHash(s: Society): number {
  let h = 0x811c9dc5;
  const f = new Float64Array(1);
  const u = new Uint32Array(f.buffer);
  const mix = (x: number) => {
    h = Math.imul(h ^ x, 0x9e3779b1);
    h = (h ^ (h >>> 15)) >>> 0;
  };
  for (const arr of [s.pos, s.energy, s.mass, s.lord] as ArrayLike<number>[]) {
    for (let i = 0; i < arr.length; i++) {
      f[0] = arr[i];
      mix(u[0]);
      mix(u[1]);
    }
  }
  mix(s.count);
  mix(s.emitted);
  return h;
}

// The module also exports FEATURES to the main script, which imports it outside a worker.
if (parentPort) parentPort.on('message', (job: SignalJob) => {
  const world = grow(job.seed, withOverrides(job.overrides ?? {}));
  const s = world.society;
  const maxLag = Math.max(...job.lags);
  const keepSnaps = Math.ceil(maxLag / job.snapEvery) + 2;
  const history = new Map<number, { tick: number; f: Record<Feature, number> }[]>();
  const events: SignalEvent[] = [];
  let seenSucc = 0;
  while (world.tick < job.ticks && (s.count > 0 || world.latticeActive)) {
    world.step();
    if (job.bare) continue;
    if (world.tick % job.snapEvery === 0) {
      for (const r of s.standingRealms()) {
        if (r.size < job.minSize) continue;
        const f = measure(s, r.sovereign);
        if (!f) continue;
        let h = history.get(r.id);
        if (!h) history.set(r.id, (h = []));
        h.push({ tick: world.tick, f });
        if (h.length > keepSnaps) h.shift();
      }
    }
    for (; seenSucc < s.successions.length; seenSucc++) {
      const rec = s.successions[seenSucc];
      if (rec.members < job.minSize) continue;
      const died = rec.tick - s.p.govWindow;
      const h = history.get(rec.realm) ?? [];
      const at = job.lags.map((lag) => {
        let pick: Record<Feature, number> | null = null;
        for (const snap of h) if (snap.tick <= died - lag && snap.tick > died - lag - job.snapEvery) pick = snap.f;
        return pick;
      });
      events.push({ seed: job.seed, died, members: rec.members, keep: rec.keep, survived: rec.survived, at });
      if (!rec.survived) history.delete(rec.realm);
    }
  }
  const ranks: number[][] = [];
  const spans: number[] = [];
  if (!job.bare) {
    for (const r of s.standingRealms()) {
      if (r.size < job.minSize) continue;
      const counts: number[] = [];
      const stack: [number, number][] = [[r.sovereign, 0]];
      while (stack.length) {
        const [k, d] = stack.pop()!;
        counts[d] = (counts[d] ?? 0) + 1;
        for (let c = s.firstChild[k]; c >= 0; c = s.nextSib[c]) stack.push([c, d + 1]);
      }
      ranks.push(counts);
    }
    for (let i = 0; i < s.M; i++) if (s.alive[i] && s.nChild[i] > 0) spans.push(s.nChild[i]);
  }
  const realms = s.realms.map((r) => ({ founded: r.founded, ended: r.ended, peak: r.peak, rulers: r.rulers }));
  const result: SignalResult = { seed: job.seed, events, ranks, spans, realms, end: world.tick, hash: stateHash(s) };
  parentPort!.postMessage({ id: job.id, result });
});
parentPort?.postMessage({ ready: true });
