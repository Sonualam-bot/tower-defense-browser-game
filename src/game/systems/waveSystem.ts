// Wave system: the game's phase state machine.
//
//   build --(countdown ends / player starts early)--> wave
//   wave  --(all spawned AND all gone)--> build      (or victory after the last wave)
//   any   --(base health reaches 0)--> defeat
//
// Runs once per fixed step, AFTER enemies have moved and dead/leaked enemies
// have been removed, so "are any enemies left?" is accurate.

import { BUILD_TIME, TOTAL_WAVES } from '../config';
import { WAVES } from '../waves';
import type { GameState } from '../types';
import { awardWaveBonus } from './economy';
import { spawnEnemy } from './enemySystem';

export function isGameOver(state: GameState): boolean {
  return state.phase === 'victory' || state.phase === 'defeat';
}

/**
 * Starts the next wave. Allowed only during the build phase, so pressing the
 * button twice, or during a wave, does nothing. Returns whether it started.
 */
export function startNextWave(state: GameState): boolean {
  if (state.phase !== 'build' || state.wave >= TOTAL_WAVES) return false;

  state.wave++;
  const definition = WAVES[state.wave - 1];
  state.phase = 'wave';
  state.currentWave = definition;
  state.spawnIndex = 0;
  state.spawnTimer = definition.spawns[0].delay;
  return true;
}

export function updateWaves(state: GameState, dt: number): void {
  if (isGameOver(state)) return;

  // Defeat is checked first: if the last enemy leaks and destroys the base on
  // the same step, that is a loss, not a cleared wave.
  if (state.baseHealth <= 0) {
    state.phase = 'defeat';
    return;
  }

  if (state.phase === 'build') {
    state.buildTimer -= dt;
    if (state.buildTimer <= 0) startNextWave(state);
    return;
  }

  // phase === 'wave'
  spawnDueEnemies(state, dt);

  if (isWaveCleared(state)) completeWave(state);
}

/** Walks the spawn list: spawn every entry whose delay has elapsed. */
function spawnDueEnemies(state: GameState, dt: number): void {
  const wave = state.currentWave;
  if (!wave) return;

  state.spawnTimer -= dt;
  // `while`, not `if`: with tiny gaps (or at high game speed later) more than
  // one enemy can be due in a single step.
  while (state.spawnIndex < wave.spawns.length && state.spawnTimer <= 0) {
    const entry = wave.spawns[state.spawnIndex];
    spawnEnemy(state, entry.type, wave.healthMultiplier);
    state.spawnIndex++;
    if (state.spawnIndex < wave.spawns.length) {
      // += (not =) keeps any overshoot, so spacing stays exact on average.
      state.spawnTimer += wave.spawns[state.spawnIndex].delay;
    }
  }
}

function isWaveCleared(state: GameState): boolean {
  const wave = state.currentWave;
  if (!wave) return false;
  const allSpawned = state.spawnIndex >= wave.spawns.length;
  return allSpawned && state.enemies.length === 0;
}

function completeWave(state: GameState): void {
  awardWaveBonus(state, state.wave);
  state.currentWave = null;

  if (state.wave >= TOTAL_WAVES) {
    state.phase = 'victory';
  } else {
    state.phase = 'build';
    state.buildTimer = BUILD_TIME;
  }
}
