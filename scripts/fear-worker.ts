// Fear worker: runs one world at a given fear and counts, from the fights as they happen, how often
// organisms alone and organisms in groups actually fight and lose, next to the risk the allegiance
// rule perceives when it weighs standing alone. Measuring reads the world and changes nothing in it.

import { parentPort } from 'node:worker_threads';
import { grow, withOverrides } from '../src/sim/world.ts';

export interface FearJob {
  id: number;
  seed: string;
  ticks: number;
  omega: number;
  /** Ticks between the probes of what organisms perceive. */
  probeEvery: number;
}

export interface FearResult {
  seed: string;
  omega: number;
  levels: number[];
  joins: number;
  fights: number;
  /** Organism-ticks spent alone (no leader, no followers) and inside a group. */
  ticksAlone: number;
  ticksGrouped: number;
  lostAlone: number;
  lostGrouped: number;
  killedAlone: number;
  killedGrouped: number;
  /** Sum and count of the loss chance the rule perceives for standing alone, by where the organism was. */
  perceivedAlone: number;
  probesAlone: number;
  perceivedGrouped: number;
  probesGrouped: number;
  /** Ticks from the first organism to the end of the run. */
  livedTicks: number;
}

parentPort!.on('message', (job: FearJob) => {
  const world = grow(job.seed, withOverrides({ society: { fear: job.omega } }));
  const s = world.society;
  const r: FearResult = {
    seed: job.seed, omega: job.omega, levels: [], joins: 0, fights: 0, ticksAlone: 0, ticksGrouped: 0, lostAlone: 0, lostGrouped: 0,
    killedAlone: 0, killedGrouped: 0, perceivedAlone: 0, probesAlone: 0, perceivedGrouped: 0, probesGrouped: 0, livedTicks: 0,
  };
  const alone = (i: number) => s.lord[i] < 0 && s.nChild[i] === 0;
  s.onFight = (_w, l) => {
    const dead = s.mass[l] < s.p.minMass;
    if (alone(l)) {
      r.lostAlone++;
      if (dead) r.killedAlone++;
    } else {
      r.lostGrouped++;
      if (dead) r.killedGrouped++;
    }
  };
  while (world.tick < job.ticks && (s.count > 0 || world.latticeActive)) {
    world.step();
    if (s.count === 0) continue;
    r.livedTicks++;
    for (let i = 0; i < s.M; i++) {
      if (!s.alive[i]) continue;
      if (alone(i)) r.ticksAlone++;
      else r.ticksGrouped++;
    }
    if (world.tick % job.probeEvery !== 0) continue;
    for (let i = 0; i < s.M; i++) {
      if (!s.alive[i]) continue;
      const e = s.explain(i);
      if (!e) continue;
      const o = e.options[0];
      const risk = o.threat / Math.max(1e-9, o.allies + o.threat);
      if (alone(i)) {
        r.perceivedAlone += risk;
        r.probesAlone++;
      } else {
        r.perceivedGrouped += risk;
        r.probesGrouped++;
      }
    }
  }
  r.levels = [...s.levels];
  r.joins = s.stats.joins;
  r.fights = s.stats.fights;
  parentPort!.postMessage({ id: job.id, result: r });
});
parentPort!.postMessage({ ready: true });
