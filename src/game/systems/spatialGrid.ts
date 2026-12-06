// Uniform spatial grid ("bucket grid") for range queries.
//
// Problem: "which enemies are within R of this point?" Naively that checks
// every enemy: O(n) per query. The grid divides the world into square
// cells; each enemy is stored in the cell containing its centre. A query
// only visits the cells overlapping the query circle's bounding box, then
// does the exact squared-distance check on those candidates.
//
// Rebuild cadence: once per simulation step, right after enemies move and
// before anything queries it. Enemies do not move again until the next
// step, so the grid can never hold stale positions. Enemies that die during
// the step stay in their bucket but are skipped (callers check `active`).
//
// Positions outside the world (enemies start off-screen) are clamped into
// the edge cells. Clamping is monotonic, so an enemy within range of a query
// point is always inside the query's clamped cell range: still correct.

import { SPATIAL_CELL_SIZE, WORLD_HEIGHT, WORLD_WIDTH } from '../config';
import type { Enemy, GameState, SpatialGrid } from '../types';

export function createSpatialGrid(cellSize = SPATIAL_CELL_SIZE): SpatialGrid {
  const cols = Math.ceil(WORLD_WIDTH / cellSize);
  const rows = Math.ceil(WORLD_HEIGHT / cellSize);
  const cells: Enemy[][] = [];
  for (let i = 0; i < cols * rows; i++) cells.push([]);
  return { cellSize, cols, rows, cells };
}

function clamp(v: number, max: number): number {
  return v < 0 ? 0 : v > max ? max : v;
}

/**
 * Re-buckets every active enemy. O(enemies). The bucket arrays are reused
 * (length = 0), so after the first steps this allocates nothing.
 */
export function rebuildSpatialGrid(grid: SpatialGrid, enemies: readonly Enemy[]): void {
  const { cells, cellSize, cols, rows } = grid;
  for (let i = 0; i < cells.length; i++) cells[i].length = 0;
  for (const enemy of enemies) {
    if (!enemy.active) continue;
    const col = clamp(Math.floor(enemy.x / cellSize), cols - 1);
    const row = clamp(Math.floor(enemy.y / cellSize), rows - 1);
    cells[row * cols + col].push(enemy);
  }
}

/**
 * Fills `out` with every enemy in the cells overlapping the square around
 * (x, y) with half-size `radius`. A superset of the enemies within `radius`:
 * callers still do the exact distance check. Inactive enemies may be
 * included. `out` is reused by the caller to avoid allocating per query.
 */
export function queryCandidates(grid: SpatialGrid, x: number, y: number, radius: number, out: Enemy[]): Enemy[] {
  out.length = 0;
  const { cells, cellSize, cols, rows } = grid;
  const col0 = clamp(Math.floor((x - radius) / cellSize), cols - 1);
  const col1 = clamp(Math.floor((x + radius) / cellSize), cols - 1);
  const row0 = clamp(Math.floor((y - radius) / cellSize), rows - 1);
  const row1 = clamp(Math.floor((y + radius) / cellSize), rows - 1);
  for (let row = row0; row <= row1; row++) {
    for (let col = col0; col <= col1; col++) {
      const bucket = cells[row * cols + col];
      for (let i = 0; i < bucket.length; i++) out.push(bucket[i]);
    }
  }
  return out;
}

/**
 * Brings the grid up to date with current enemy positions (no-op when the
 * optimization is off). stepSimulation calls this right after enemies move;
 * code that runs systems outside stepSimulation (unit tests, tools) must call
 * it after moving enemies and before querying, or queries see stale cells.
 */
export function syncSpatialGrid(state: GameState): void {
  if (state.opt.spatialGrid) rebuildSpatialGrid(state.enemyGrid, state.enemies);
}

/**
 * Shared scratch array for queries, so queries allocate nothing. NOT
 * re-entrant: finish iterating one query's results before starting another
 * (true today: hitEnemy never queries). The simulation is single-threaded.
 */
const scratch: Enemy[] = [];

/**
 * The enemies to check for a range query around (x, y): grid candidates when
 * the optimization is on, otherwise every enemy (the naive baseline).
 * Either way the caller does the exact distance test, so results match.
 */
export function enemiesNear(state: GameState, x: number, y: number, radius: number): readonly Enemy[] {
  return state.opt.spatialGrid ? queryCandidates(state.enemyGrid, x, y, radius, scratch) : state.enemies;
}
