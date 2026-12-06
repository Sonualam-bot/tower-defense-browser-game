// Shared damage helpers used by towers and projectiles.
//
// All tower damage goes through hitEnemy, so "damage -> maybe kill -> award
// credits once" lives in exactly one place.

import type { Enemy, GameState } from '../types';
import { awardKill } from './economy';
import { damageEnemy } from './enemySystem';

/** Damages one enemy and awards the kill if this hit killed it. */
export function hitEnemy(state: GameState, enemy: Enemy, amount: number): void {
  if (damageEnemy(enemy, amount)) awardKill(state, enemy);
}

/**
 * Area damage: hits every active enemy within `radius` of (x, y).
 *
 * Naive on purpose: checks every enemy. This is the baseline that the
 * spatial grid (Milestone 8) will be measured against.
 */
export function damageEnemiesInRadius(
  state: GameState,
  x: number,
  y: number,
  radius: number,
  amount: number,
): void {
  for (const enemy of state.enemies) {
    if (!enemy.active) continue;
    const dx = enemy.x - x;
    const dy = enemy.y - y;
    // Count the enemy's own size: a shell grazing its edge still hits.
    const reach = radius + enemy.radius;
    if (dx * dx + dy * dy <= reach * reach) hitEnemy(state, enemy, amount);
  }
}

/** Linear search by id. Fine at normal counts; a Milestone 8 candidate. */
export function findEnemyById(state: GameState, id: number): Enemy | null {
  for (const enemy of state.enemies) {
    if (enemy.id === id) return enemy.active ? enemy : null;
  }
  return null;
}
