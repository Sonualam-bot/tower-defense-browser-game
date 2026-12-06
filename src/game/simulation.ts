// One fixed simulation step: the single source of truth for update order.
//
// Used by the engine (real game), by the tests and by the balance bot, so
// all three are guaranteed to run exactly the same rules.

import { maintainStressLoad } from './performance/stressTest';
import { moveEnemies, removeInactiveEnemies } from './systems/enemySystem';
import { syncSpatialGrid } from './systems/spatialGrid';
import { moveProjectiles, removeInactiveProjectiles, updateEffects } from './systems/projectileSystem';
import { updateTowers } from './systems/towerSystem';
import { isGameOver, updateWaves } from './systems/waveSystem';
import type { GameState } from './types';

export function stepSimulation(state: GameState, dt: number): void {
  // Victory/defeat freezes the simulation; rendering continues.
  if (isGameOver(state)) return;

  state.time += dt;
  moveEnemies(state, dt); // 1. enemies walk (may leak into the base)
  // 1b. Optimization: re-bucket enemies at their new positions, before
  //     anything queries them this step (so the grid is never stale).
  syncSpatialGrid(state);
  updateTowers(state, dt); // 2. towers pick targets and fire
  moveProjectiles(state, dt); // 3. projectiles fly and hit
  updateEffects(state, dt); // 4. visual effects fade
  removeInactiveEnemies(state); // 5. drop this step's dead/leaked enemies...
  removeInactiveProjectiles(state);
  updateWaves(state, dt); // 6. ...so the wave system sees an accurate count
  if (state.stress) maintainStressLoad(state); // benchmark mode only
}
