import { describe, expect, it } from 'vitest';
import { createRng, nextRandom } from '../performance/rng';
import { createInitialState } from '../state';
import type { Enemy } from '../types';
import { spawnEnemy } from './enemySystem';
import { createSpatialGrid, queryCandidates, rebuildSpatialGrid } from './spatialGrid';

/** Random enemies, including positions outside the world (off-screen start). */
function randomEnemies(count: number, seed: number): Enemy[] {
  const state = createInitialState();
  const rng = createRng(seed);
  for (let i = 0; i < count; i++) {
    const e = spawnEnemy(state, 'scout');
    e.x = nextRandom(rng) * 1500 - 110; // -110 .. 1390 (world is 0..1280)
    e.y = nextRandom(rng) * 900 - 90; // -90 .. 810  (world is 0..720)
  }
  return state.enemies;
}

describe('spatial grid', () => {
  it('returns every enemy within the radius (superset of brute force), for random queries', () => {
    const enemies = randomEnemies(2000, 1);
    const grid = createSpatialGrid(64);
    rebuildSpatialGrid(grid, enemies);
    const rng = createRng(2);
    const out: Enemy[] = [];
    for (let q = 0; q < 300; q++) {
      const x = nextRandom(rng) * 1500 - 110;
      const y = nextRandom(rng) * 900 - 90;
      const r = 20 + nextRandom(rng) * 200;
      const exact = enemies.filter((e) => (e.x - x) ** 2 + (e.y - y) ** 2 <= r * r).map((e) => e.id);
      const candidates = new Set(queryCandidates(grid, x, y, r, out).map((e) => e.id));
      for (const id of exact) expect(candidates.has(id)).toBe(true);
    }
  });

  it('actually prunes: a tower-sized query looks at a small fraction of enemies', () => {
    const enemies = randomEnemies(5000, 3);
    const grid = createSpatialGrid(64);
    rebuildSpatialGrid(grid, enemies);
    const n = queryCandidates(grid, 640, 360, 135, []).length;
    expect(n).toBeLessThan(5000 * 0.15);
  });

  it('puts each active enemy in exactly one bucket and skips inactive ones', () => {
    const enemies = randomEnemies(500, 4);
    enemies[0].active = false;
    const grid = createSpatialGrid(64);
    rebuildSpatialGrid(grid, enemies);
    const all = grid.cells.flat();
    expect(all).toHaveLength(499);
    expect(new Set(all.map((e) => e.id)).size).toBe(499);
  });

  it('rebuilding moves enemies to their new cells (never stale)', () => {
    const enemies = randomEnemies(1, 5);
    const grid = createSpatialGrid(64);
    enemies[0].x = 10;
    enemies[0].y = 10;
    rebuildSpatialGrid(grid, enemies);
    expect(queryCandidates(grid, 10, 10, 5, [])).toHaveLength(1);
    enemies[0].x = 1000;
    enemies[0].y = 600;
    rebuildSpatialGrid(grid, enemies);
    expect(queryCandidates(grid, 10, 10, 5, [])).toHaveLength(0);
    expect(queryCandidates(grid, 1000, 600, 5, [])).toHaveLength(1);
  });
});

describe('enemy id index', () => {
  it('stays in sync with the enemy list through spawn and removal', async () => {
    const { removeInactiveEnemies } = await import('./enemySystem');
    const state = createInitialState();
    for (let i = 0; i < 10; i++) spawnEnemy(state, 'grunt');
    state.enemies[3].active = false;
    state.enemies[7].active = false;
    removeInactiveEnemies(state);
    expect(state.enemyById.size).toBe(8);
    expect([...state.enemyById.keys()].sort((a, b) => a - b)).toEqual(state.enemies.map((e) => e.id));
  });
});
