// Per-system cost profile of one simulation step (opt-in: `npm run profile`).
//
// Times each system of stepSimulation separately on a stress scenario, in
// Node (no rendering). Use it to find WHICH system to optimize; use the
// browser benchmark to measure the effect on real frames.

import { describe, expect, it } from 'vitest';
import { SIM_STEP_SECONDS } from '../loop';
import { moveEnemies, removeInactiveEnemies } from '../systems/enemySystem';
import { moveProjectiles, removeInactiveProjectiles, updateEffects } from '../systems/projectileSystem';
import { updateTowers } from '../systems/towerSystem';
import { updateWaves } from '../systems/waveSystem';
import type { GameState } from '../types';
import { NO_OPTIMIZATIONS } from '../config';
import { optimizationName } from './benchmark';
import { STRESS_PRESETS, createStressState, maintainStressLoad } from './stressTest';
import { syncSpatialGrid } from '../systems/spatialGrid';

const ENABLED = Boolean(import.meta.env.PROFILE);
const WARMUP_STEPS = 120;
const MEASURE_STEPS = 600; // 10 s of game time

const SYSTEMS: Array<[string, (s: GameState, dt: number) => void]> = [
  ['moveEnemies', moveEnemies],
  ['gridRebuild', syncSpatialGrid],
  ['updateTowers', updateTowers],
  ['moveProjectiles', moveProjectiles],
  ['updateEffects', updateEffects],
  ['removeInactive', (s) => { removeInactiveEnemies(s); removeInactiveProjectiles(s); }],
  ['updateWaves', updateWaves],
  ['stressTopUp', (s) => maintainStressLoad(s)],
];

/** Mean ms per step for each system (same order as stepSimulation). */
export function profileSystems(state: GameState): Record<string, number> {
  const totals: Record<string, number> = {};
  for (const [name] of SYSTEMS) totals[name] = 0;
  for (let i = 0; i < WARMUP_STEPS + MEASURE_STEPS; i++) {
    state.time += SIM_STEP_SECONDS;
    for (const [name, run] of SYSTEMS) {
      const start = performance.now();
      run(state, SIM_STEP_SECONDS);
      if (i >= WARMUP_STEPS) totals[name] += performance.now() - start;
    }
  }
  for (const name in totals) totals[name] /= MEASURE_STEPS;
  return totals;
}

describe.skipIf(!ENABLED)('system profile (ms per simulation step)', () => {
  it('profiles every stress preset under each optimization set', () => {
    const rows: string[] = [];
    const configs = [
      NO_OPTIMIZATIONS,
      { ...NO_OPTIMIZATIONS, enemyIndex: true },
      { ...NO_OPTIMIZATIONS, spatialGrid: true },
      { enemyIndex: true, spatialGrid: true },
    ];
    for (const preset of STRESS_PRESETS) for (const opt of configs) {
      const t = profileSystems(createStressState(preset, opt));
      const total = Object.values(t).reduce((a, b) => a + b, 0);
      rows.push(
        `${preset.enemies}/${preset.towers}/${preset.projectiles} [${optimizationName(opt)}]: total ${total.toFixed(3)} | ` +
          Object.entries(t).map(([k, v]) => `${k} ${v.toFixed(3)} (${Math.round((v / total) * 100)}%)`).join(', '),
      );
    }
    console.log(rows.join('\n'));
    expect(rows).toHaveLength(STRESS_PRESETS.length * configs.length);
  }, 300_000);
});
