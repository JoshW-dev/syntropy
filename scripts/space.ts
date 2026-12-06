// The parameter box the tuning search explores, shared by the sweep and the sensitivity analysis.

import type { SocietyParams } from '../src/sim/society.ts';

export type Dim = { key: keyof SocietyParams; lo: number; hi: number; log?: boolean; int?: boolean };

// The knobs the search may turn. Everything else stays at DEFAULT_SOCIETY.
export const SPACE: Dim[] = [
  // food and bodies
  { key: 'regrow', lo: 0.006, hi: 0.03, log: true },
  { key: 'harvestRate', lo: 0.006, hi: 0.016 },
  { key: 'foodBase', lo: 0.05, hi: 0.25 },
  { key: 'metabolism', lo: 0.0003, hi: 0.001 },
  { key: 'zoneSigma', lo: 0.2, hi: 0.4 },
  { key: 'splitMass', lo: 10, hi: 18, int: true },
  { key: 'growAt', lo: 0.6, hi: 1.1 },
  { key: 'lifespan', lo: 2000, hi: 5000, int: true },
  { key: 'followerForage', lo: 0.4, hi: 1.2 },
  // movement
  { key: 'wChase', lo: 0.1, hi: 1.2 },
  { key: 'wFlee', lo: 0.1, hi: 1.2 },
  { key: 'wKin', lo: 0.1, hi: 1 },
  { key: 'sepRadius', lo: 0.03, hi: 0.07 },
  { key: 'sibSpread', lo: 0.012, hi: 0.03 },
  // conflict
  { key: 'fightChance', lo: 0.01, hi: 0.12, log: true },
  { key: 'kinPeace', lo: 0.1, hi: 0.7 },
  { key: 'gamma', lo: 1, hi: 3 },
  { key: 'bite', lo: 1, hi: 4, int: true },
  // allegiance
  { key: 'tribute', lo: 0.1, hi: 0.5 },
  { key: 'kinShare', lo: 0.3, hi: 1 },
  { key: 'attention', lo: 0, hi: 0.15 },
  { key: 'distanceCost', lo: 0, hi: 0.4 },
  { key: 'loyalty', lo: 0.05, hi: 0.5 },
  { key: 'controlLoss', lo: 0.02, hi: 0.2 },
  { key: 'choiceEvery', lo: 30, hi: 120, int: true },
  { key: 'temperature', lo: 0.01, hi: 0.15, log: true },
];

export const toUnit = (d: Dim, v: number) => (d.log ? Math.log(v / d.lo) / Math.log(d.hi / d.lo) : (v - d.lo) / (d.hi - d.lo));
export const fromUnit = (d: Dim, u: number) => {
  const c = Math.min(1, Math.max(0, u));
  let v = d.log ? d.lo * Math.pow(d.hi / d.lo, c) : d.lo + c * (d.hi - d.lo);
  if (d.int) v = Math.round(v);
  return Number(v.toPrecision(4));
};

