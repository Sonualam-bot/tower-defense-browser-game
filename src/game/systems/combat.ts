// Shared damage helpers used by towers and projectiles.
//
// All tower damage goes through hitEnemy, so "damage -> maybe kill -> award
// credits once" lives in exactly one place.

import { DEATH_BURST_TIME, ENEMY_STATS } from '../config';
import type { Enemy, GameState } from '../types';
import { awardKill } from './economy';
import { damageEnemy } from './enemySystem';
import { enemiesNear } from './spatialGrid';

/** Largest enemy radius: splash queries must reach enemies whose EDGE is in range. */
const MAX_ENEMY_RADIUS = Math.max(...Object.values(ENEMY_STATS).map((s) => s.radius));

/** Damages one enemy and awards the kill if this hit killed it. */
export function hitEnemy(state: GameState, enemy: Enemy, amount: number): void {
  if (damageEnemy(enemy, amount)) {
    awardKill(state, enemy);
    // A small burst where it died. One effect object per kill. The shards
    // are drawn from fixed angles, not stored as separate particles.
    state.effects.push({
      kind: 'burst',
      x: enemy.x,
      y: enemy.y,
      radius: enemy.radius,
      color: ENEMY_STATS[enemy.type].color,
      ttl: DEATH_BURST_TIME,
      maxTtl: DEATH_BURST_TIME,
    });
  }
}

/**
 * Area damage: hits every active enemy within `radius` of (x, y).
 *
 * Candidates come from the spatial grid when enabled, otherwise every enemy.
 * The query is widened by the largest enemy radius, because an enemy counts
 * as hit when its edge (not just its centre) is inside the blast.
 */
export function damageEnemiesInRadius(
  state: GameState,
  x: number,
  y: number,
  radius: number,
  amount: number,
): void {
  const candidates = enemiesNear(state, x, y, radius + MAX_ENEMY_RADIUS);
  for (let i = 0; i < candidates.length; i++) {
    const enemy = candidates[i];
    if (!enemy.active) continue;
    const dx = enemy.x - x;
    const dy = enemy.y - y;
    // Count the enemy's own size: a shell grazing its edge still hits.
    const reach = radius + enemy.radius;
    if (dx * dx + dy * dy <= reach * reach) hitEnemy(state, enemy, amount);
  }
}

/**
 * Finds a living enemy by id. Projectiles call this every step, so it was
 * the measured hotspot (85% of step time at 5000 enemies / 1000 projectiles).
 *   - enemyIndex on:  Map lookup, O(1)
 *   - enemyIndex off: linear scan, O(enemies): the baseline
 */
export function findEnemyById(state: GameState, id: number): Enemy | null {
  if (state.opt.enemyIndex) {
    const enemy = state.enemyById.get(id);
    return enemy && enemy.active ? enemy : null;
  }
  for (const enemy of state.enemies) {
    if (enemy.id === id) return enemy.active ? enemy : null;
  }
  return null;
}
