// Optimizations must change speed, never results.
//
// The simulation is deterministic, so we can demand EXACT equality: the same
// game played with optimizations off and on must produce identical states,
// down to every enemy's health.

import { describe, expect, it } from 'vitest';
import { NO_OPTIMIZATIONS } from '../config';
import { STRONG_BOT, playGame } from '../balance/bot';
import { SIM_STEP_SECONDS } from '../loop';
import { stepSimulation } from '../simulation';
import type { GameState, OptimizationFlags } from '../types';
import { createStressState } from './stressTest';

const VARIANTS: Array<[string, OptimizationFlags]> = [
  ['enemyIndex only', { ...NO_OPTIMIZATIONS, enemyIndex: true }],
  ['spatialGrid only', { ...NO_OPTIMIZATIONS, spatialGrid: true }],
  ['all optimizations', { enemyIndex: true, spatialGrid: true }],
];

function fingerprint(state: GameState): string {
  return JSON.stringify({
    time: state.time,
    credits: state.credits,
    score: state.score,
    base: state.baseHealth,
    enemies: state.enemies.map((e) => [e.id, e.health, e.x, e.y]),
    projectiles: state.projectiles.map((p) => [p.id, p.x, p.y, p.targetId]),
    towers: state.towers.map((t) => [t.id, t.cooldown, t.angle]),
  });
}

describe('optimizations do not change gameplay', () => {
  it.each(VARIANTS)('stress scenario, 20 s: %s matches the baseline exactly', (_name, opt) => {
    const settings = { enemies: 1500, towers: 60, projectiles: 300, seed: 99 };
    const base = createStressState(settings, NO_OPTIMIZATIONS);
    const fast = createStressState(settings, opt);
    for (let i = 0; i < 60 * 20; i++) {
      stepSimulation(base, SIM_STEP_SECONDS);
      stepSimulation(fast, SIM_STEP_SECONDS);
      if (i % 120 === 0) expect(fingerprint(fast)).toBe(fingerprint(base));
    }
    expect(fingerprint(fast)).toBe(fingerprint(base));
    // Sanity: combat actually happened.
    expect(base.enemies.some((e) => e.health < e.maxHealth)).toBe(true);
  });

  it('a full 50-wave bot game gives the identical report with all optimizations on', () => {
    const baseline = playGame(STRONG_BOT, NO_OPTIMIZATIONS);
    const optimized = playGame(STRONG_BOT, { enemyIndex: true, spatialGrid: true });
    expect(optimized).toEqual(baseline);
  }, 120_000);
});
