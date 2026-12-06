// Benchmark stress scenarios.
//
// A stress scenario is an ordinary GameState with a fixed, seeded starting
// layout and two small rules (applied inside the normal stepSimulation):
//   - enemies have enormous health and loop back to the start instead of
//     leaking, so the enemy count stays exactly E
//   - after each step, projectiles are topped up to at least P (towers'
//     real shots come on top, so the measured count can be slightly higher;
//     results always record the MEASURED counts, not the requested ones)
// Everything else (targeting, firing, movement, collision, rendering) is the
// real game code, so measurements reflect real gameplay costs.

import { GRID_COLS, GRID_ROWS, PATH_CELLS, PATH_WAYPOINTS, TOWER_TYPES } from '../config';
import { isBlockedCell } from '../map';
import { createInitialState } from '../state';
import { spawnEnemy } from '../systems/enemySystem';
import { placeTower } from '../systems/towerSystem';
import type { EnemyType, GameState, OptimizationFlags, StressSettings, TowerType } from '../types';
import { createRng, nextRandom, randomInt } from './rng';

export const STRESS_PRESETS: ReadonlyArray<StressSettings> = [
  { enemies: 500, towers: 20, projectiles: 100, seed: 12345 },
  { enemies: 1000, towers: 40, projectiles: 250, seed: 12345 },
  { enemies: 2500, towers: 75, projectiles: 500, seed: 12345 },
  { enemies: 5000, towers: 100, projectiles: 1000, seed: 12345 },
];

const ENEMY_TYPES: EnemyType[] = ['scout', 'grunt', 'tank', 'runner'];
const TOWER_CYCLE: TowerType[] = ['pulse', 'cannon', 'tesla'];
/** Big enough that nothing dies during a benchmark. */
const STRESS_ENEMY_HEALTH = 1e12;

/** Total path length in world units. */
function pathLength(): number {
  let total = 0;
  for (let i = 1; i < PATH_WAYPOINTS.length; i++) {
    total += Math.hypot(PATH_WAYPOINTS[i].x - PATH_WAYPOINTS[i - 1].x, PATH_WAYPOINTS[i].y - PATH_WAYPOINTS[i - 1].y);
  }
  return total;
}

/** Point `distance` units along the path, plus the waypoint index walked towards. */
function pointOnPath(distance: number): { x: number; y: number; pathIndex: number } {
  let remaining = distance;
  for (let i = 1; i < PATH_WAYPOINTS.length; i++) {
    const a = PATH_WAYPOINTS[i - 1];
    const b = PATH_WAYPOINTS[i];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (remaining <= length) {
      const t = remaining / length;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, pathIndex: i };
    }
    remaining -= length;
  }
  const end = PATH_WAYPOINTS[PATH_WAYPOINTS.length - 1];
  return { x: end.x, y: end.y, pathIndex: PATH_WAYPOINTS.length - 1 };
}

/**
 * Buildable cells ordered by distance to the nearest path cell, with a
 * seeded shuffle among equally close cells. Towers go next to the path
 * first, so they actually have targets.
 */
function towerCells(rng: { state: number }): Array<{ col: number; row: number }> {
  const cells: Array<{ col: number; row: number; key: number }> = [];
  for (let row = 0; row < GRID_ROWS; row++) {
    for (let col = 0; col < GRID_COLS; col++) {
      if (isBlockedCell(col, row)) continue;
      let nearest = Infinity;
      for (const [pc, pr] of PATH_CELLS) nearest = Math.min(nearest, Math.max(Math.abs(pc - col), Math.abs(pr - row)));
      cells.push({ col, row, key: nearest + nextRandom(rng) * 0.5 });
    }
  }
  return cells.sort((a, b) => a.key - b.key);
}

/** Builds a fresh, fully deterministic stress scenario. */
export function createStressState(settings: StressSettings, opt?: OptimizationFlags): GameState {
  const state = createInitialState(opt);
  const rng = createRng(settings.seed);
  state.stress = { ...settings, rng };
  state.phase = 'wave'; // no wave definition: nothing spawns and the wave never "clears"
  state.credits = Number.MAX_SAFE_INTEGER;

  // Towers: a fixed mix of all three types, next to the path.
  const cells = towerCells(rng);
  const towerCount = Math.min(settings.towers, cells.length);
  for (let i = 0; i < towerCount; i++) {
    placeTower(state, TOWER_CYCLE[i % TOWER_CYCLE.length], cells[i].col, cells[i].row);
  }

  // Enemies: seeded random types, spread along the whole path.
  const length = pathLength();
  for (let i = 0; i < settings.enemies; i++) {
    const enemy = spawnEnemy(state, ENEMY_TYPES[randomInt(rng, ENEMY_TYPES.length)]);
    const distance = nextRandom(rng) * length;
    const p = pointOnPath(distance);
    enemy.x = enemy.prevX = p.x;
    enemy.y = enemy.prevY = p.y;
    enemy.pathIndex = p.pathIndex;
    enemy.distanceTraveled = distance;
    enemy.health = enemy.maxHealth = STRESS_ENEMY_HEALTH;
  }

  maintainStressLoad(state);
  return state;
}

/**
 * Tops projectiles up to (at least) the target count. Each extra projectile is fired
 * from a seeded-random tower at a seeded-random enemy, using the same
 * projectile shape as real shots.
 */
export function maintainStressLoad(state: GameState): void {
  const stress = state.stress;
  if (!stress || state.towers.length === 0 || state.enemies.length === 0) return;

  while (state.projectiles.length < stress.projectiles) {
    const tower = state.towers[randomInt(stress.rng, state.towers.length)];
    const target = state.enemies[randomInt(stress.rng, state.enemies.length)];
    // Tesla attacks are instant, so its "extra" shots use the Pulse shape.
    const kind: TowerType = tower.type === 'tesla' ? 'pulse' : tower.type;
    state.projectiles.push({
      id: state.nextEntityId++,
      kind,
      x: tower.x,
      y: tower.y,
      prevX: tower.x,
      prevY: tower.y,
      targetId: target.id,
      targetX: target.x,
      targetY: target.y,
      speed: TOWER_TYPES[kind].projectileSpeed,
      damage: tower.stats.damage,
      splashRadius: kind === 'cannon' ? tower.stats.splashRadius : 0,
      active: true,
    });
  }
}
