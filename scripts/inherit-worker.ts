// Inherited-fear worker: runs one world in which offspring take their parent's fear with a small random
// change, and follows the average over time. Beside it an idle trait is inherited in the same way and
// read by nothing: what it does is chance, so a difference between the two is selection. It also
// counts births and the food under organisms that stand alone and under members of a group.

import { parentPort } from 'node:worker_threads';
import { grow, withOverrides } from '../src/sim/world.ts';
import { census } from '../src/sim/score.ts';
import { makeRng } from '../src/sim/rng.ts';
import type { SocietyParams } from '../src/sim/society.ts';

export interface InheritJob {
  id: number;
  seed: string;
  ticks: number;
  /** Ticks between samples. */
  every: number;
  society: Partial<SocietyParams>;
}

export interface InheritSample {
  tick: number;
  organisms: number;
  /** Mean of ln(fear) and of ln(idle trait) over the organisms alive. The idle trait starts at 1. */
  lnFear: number;
  lnIdle: number;
  inGroups: number;
}

/** Organism-ticks, births, and food underfoot (sum and count of looks). */
export interface Living {
  ticks: number;
  births: number;
  food: number;
  looks: number;
}

export interface InheritResult {
  seed: string;
  samples: InheritSample[];
  levels: number[];
  /** Organisms that stand alone beside members of a group, decade by decade for 300 years. */
  decades: { alone: Living; grouped: Living }[];
}

const DECADES = 30;
const LOOK_EVERY = 20;

parentPort!.on('message', (job: InheritJob) => {
  const world = grow(job.seed, withOverrides({ society: job.society }));
  const s = world.society;
  const rng = makeRng(`${job.seed}:idle`);
  const idle = new Float64Array(s.M);
  const known = new Int32Array(s.M).fill(-1);
  const none = (): Living => ({ ticks: 0, births: 0, food: 0, looks: 0 });
  const decades = Array.from({ length: DECADES }, () => ({ alone: none(), grouped: none() }));
  const living = (decade: number, i: number) => (s.lord[i] < 0 && s.nChild[i] === 0 ? decades[decade].alone : decades[decade].grouped);
  s.onBirth = (parent, child) => {
    idle[child] = idle[parent] + s.p.fearDrift * rng.normal();
    known[child] = s.uid[child];
    const decade = Math.floor(world.tick / 1000);
    if (decade < DECADES) living(decade, parent).births++;
  };
  const foodCell = (v: number) => Math.min(s.F - 1, Math.max(0, Math.floor(((v + 1) / 2) * s.F)));
  const samples: InheritSample[] = [];
  while (world.tick < job.ticks && (s.count > 0 || world.latticeActive)) {
    const founding = world.latticeActive;
    const decade = Math.floor(world.tick / 1000);
    world.step();
    // An organism nobody gave birth to came off the lattice.
    if (founding) {
      for (let i = 0; i < s.M; i++) {
        if (!s.alive[i] || known[i] === s.uid[i]) continue;
        idle[i] = 0;
        known[i] = s.uid[i];
      }
    }
    if (decade < DECADES) {
      const look = world.tick % LOOK_EVERY === 0;
      for (let i = 0; i < s.M; i++) {
        if (!s.alive[i]) continue;
        const l = living(decade, i);
        l.ticks++;
        if (!look) continue;
        l.food += s.food[foodCell(s.pos[3 * i]) + s.F * (foodCell(s.pos[3 * i + 1]) + s.F * foodCell(s.pos[3 * i + 2]))];
        l.looks++;
      }
    }
    if (world.tick % job.every !== 0 || s.count === 0) continue;
    let f = 0;
    let d = 0;
    for (let i = 0; i < s.M; i++) {
      if (!s.alive[i]) continue;
      f += Math.log(s.p.fear * s.temper[i]);
      d += idle[i];
    }
    samples.push({ tick: world.tick, organisms: s.count, lnFear: f / s.count, lnIdle: d / s.count, inGroups: census(s).inGroups });
  }
  const result: InheritResult = { seed: job.seed, samples, levels: [...s.levels], decades };
  parentPort!.postMessage({ id: job.id, result });
});
parentPort!.postMessage({ ready: true });
