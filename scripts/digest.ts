// A fingerprint of whole runs, to prove a change to the code left every history as it was.
//   node scripts/digest.ts [--seeds 12] [--ticks 6000] [--prefix d] [--p '{"society":{"waterMap":"halves"}}']
// Prints one hash per seed over the full state at every 500th tick, then one hash of all of them.
// Run it before and after a change that must not alter the simulation: the last lines must match.

import { grow, withOverrides } from '../src/sim/world.ts';

const args = parseArgs(process.argv.slice(2));
const seeds = Number(args.seeds ?? 12);
const ticks = Number(args.ticks ?? 6000);
const prefix = args.prefix ?? 'd';
const overrides = args.p ? JSON.parse(args.p) : {};

function mix(h: number, x: number): number {
  h = Math.imul(h ^ x, 0x9e3779b1);
  return (h ^ (h >>> 15)) >>> 0;
}

function hashArray(h: number, a: ArrayLike<number>, n: number): number {
  const f = new Float64Array(1);
  const u = new Uint32Array(f.buffer);
  for (let i = 0; i < n; i++) {
    f[0] = a[i];
    h = mix(mix(h, u[0]), u[1]);
  }
  return h;
}

let all = 0x811c9dc5;
for (let k = 0; k < seeds; k++) {
  const seed = `${prefix}${k}`;
  const w = grow(seed, withOverrides(overrides));
  const s = w.society;
  let h = 0x811c9dc5;
  while (w.tick < ticks) {
    w.step();
    if (w.tick % 500 === 0) {
      const M = s.M;
      h = hashArray(h, s.alive, M);
      h = hashArray(h, s.pos, 3 * M);
      h = hashArray(h, s.vel, 3 * M);
      h = hashArray(h, s.energy, M);
      h = hashArray(h, s.mass, M);
      h = hashArray(h, s.lord, M);
      h = hashArray(h, s.tribe, M);
      h = hashArray(h, s.age, M);
      h = hashArray(h, s.food, s.food.length);
      h = hashArray(h, w.cells.alive, w.cells.alive.length);
      h = mix(mix(mix(h, s.count), s.emitted), s.realms.length);
      h = hashArray(h, s.levels, s.levels.length);
    }
  }
  console.log(`${seed} ${h.toString(16).padStart(8, '0')} organisms ${s.count} events ${s.emitted}`);
  all = mix(all, h);
}
console.log(`all ${all.toString(16).padStart(8, '0')}`);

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
