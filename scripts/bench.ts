// Time the simulation: milliseconds per tick, where they go, and how many organisms they served.
//   node scripts/bench.ts [--seed cedar] [--ticks 9000] [--from 4000] [--size 1] [--phases]
// --size is the room multiple (see scaleWorld): 1 is the world the paper measured.
// --from starts the clock once the society has grown, so the number is the cost of a living world.

import { grow, withOverrides, scaleWorld } from '../src/sim/world.ts';
import { Society } from '../src/sim/society.ts';

const args = parseArgs(process.argv.slice(2));
const seed = args.seed ?? 'cedar';
const ticks = Number(args.ticks ?? 9000);
const from = Number(args.from ?? 4000);
const size = Number(args.size ?? 1);
const phases = 'phases' in args;

const PHASES = ['computeTree', 'survey', 'buildGrid', 'economy', 'moveAndMeet', 'resolveContacts', 'choices', 'deaths', 'births', 'regrow', 'resolveSuccessions'] as const;
const spent: Record<string, number> = {};
let timing = false;
if (phases) {
  const proto = Society.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
  for (const name of PHASES) {
    const fn = proto[name];
    spent[name] = 0;
    proto[name] = function (this: unknown, ...a: unknown[]) {
      if (!timing) return fn.apply(this, a);
      const t = performance.now();
      const out = fn.apply(this, a);
      spent[name] += performance.now() - t;
      return out;
    };
  }
}

const world = grow(seed, scaleWorld(withOverrides({}), size));
const s = world.society;
while (world.tick < from) world.step();
timing = true;
let lattice = 0;
let organisms = 0;
let peak = 0;
const t0 = performance.now();
while (world.tick < ticks) {
  const t = performance.now();
  const active = world.latticeActive;
  world.step();
  if (active) lattice += performance.now() - t;
  organisms += s.count;
  if (s.count > peak) peak = s.count;
}
const ms = performance.now() - t0;
const n = ticks - from;
const out = {
  seed,
  size,
  ticks: n,
  msPerTick: +(ms / n).toFixed(4),
  organisms: Math.round(organisms / n),
  peak,
  latticeMs: +lattice.toFixed(1),
  government: s.levels[4] >= 0 ? +(s.levels[4] / 100).toFixed(1) : null,
  ...(phases ? { phases: Object.fromEntries(PHASES.map((p) => [p, +(spent[p] / n).toFixed(4)])) } : {}),
};
console.log(JSON.stringify(out));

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
