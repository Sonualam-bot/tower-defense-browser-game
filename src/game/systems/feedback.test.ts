// Visual feedback is driven by small timers on entities. These tests check
// that the right game events start them, and that they are visual only.
import { describe, expect, it } from 'vitest';
import { PATH_WAYPOINTS } from '../config';
import { SIM_STEP_SECONDS } from '../loop';
import { createInitialState } from '../state';
import { hitEnemy } from './combat';
import { damageEnemy, moveEnemies, spawnEnemy } from './enemySystem';
import { syncSpatialGrid } from './spatialGrid';
import { placeTower, updateTowers } from './towerSystem';

const dt = SIM_STEP_SECONDS;

describe('visual feedback triggers', () => {
  it('a hit starts the enemy flash, which then fades', () => {
    const state = createInitialState();
    const e = spawnEnemy(state, 'tank');
    damageEnemy(e, 1);
    expect(e.hitFlash).toBeGreaterThan(0);
    for (let i = 0; i < 30; i++) moveEnemies(state, dt);
    expect(e.hitFlash).toBeLessThanOrEqual(0);
  });

  it('a kill adds one death-burst effect; a non-lethal hit adds none', () => {
    const state = createInitialState();
    const e = spawnEnemy(state, 'scout');
    hitEnemy(state, e, 1);
    expect(state.effects).toHaveLength(0);
    hitEnemy(state, e, 1000);
    expect(state.effects).toEqual([expect.objectContaining({ kind: 'burst' })]);
  });

  it('a leak flashes the base', () => {
    const state = createInitialState();
    const e = spawnEnemy(state, 'scout');
    const end = PATH_WAYPOINTS[PATH_WAYPOINTS.length - 1];
    e.pathIndex = PATH_WAYPOINTS.length - 1;
    e.x = end.x - 0.1;
    e.y = end.y;
    moveEnemies(state, dt);
    expect(state.baseHitFlash).toBeGreaterThan(0);
  });

  it('firing starts the muzzle flash', () => {
    const state = createInitialState();
    placeTower(state, 'pulse', 3, 4);
    const e = spawnEnemy(state, 'tank');
    e.x = 150;
    e.y = 180;
    syncSpatialGrid(state); // enemy placed by hand: bring the grid up to date
    updateTowers(state, dt);
    expect(state.towers[0].muzzleFlash).toBeGreaterThan(0);
  });
});
