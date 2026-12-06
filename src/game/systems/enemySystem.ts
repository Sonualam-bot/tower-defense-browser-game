// Enemy system: spawning, path movement, damage, death and leaking.
//
// Every function here is a plain function that takes the game state and
// mutates it. No classes, no hidden state, no timers, so each one can be
// unit-tested by building a state object and calling it.

import { ENEMY_STATS, PATH_WAYPOINTS } from '../config';
import type { Enemy, EnemyType, GameState } from '../types';

/**
 * Creates an enemy at the start of the path and adds it to the game.
 * `healthMultiplier` comes from the wave, which is how later waves get tougher.
 */
export function spawnEnemy(state: GameState, type: EnemyType, healthMultiplier = 1): Enemy {
  const stats = ENEMY_STATS[type];
  const maxHealth = Math.round(stats.maxHealth * healthMultiplier);
  const start = PATH_WAYPOINTS[0];
  const enemy: Enemy = {
    id: state.nextEntityId++,
    type,
    x: start.x,
    y: start.y,
    prevX: start.x,
    prevY: start.y,
    pathIndex: 1, // already standing on waypoint 0, so walk towards waypoint 1
    speed: stats.speed,
    health: maxHealth,
    maxHealth,
    radius: stats.radius,
    baseDamage: stats.baseDamage,
    reward: stats.reward,
    scoreValue: stats.scoreValue,
    active: true,
  };
  state.enemies.push(enemy);
  return enemy;
}

/** Moves every enemy along the path by one fixed time step. */
export function moveEnemies(state: GameState, dt: number): void {
  for (const enemy of state.enemies) {
    if (!enemy.active) continue;

    // Remember where we were, for render interpolation.
    enemy.prevX = enemy.x;
    enemy.prevY = enemy.y;

    // How far this enemy may travel during this step.
    let remaining = enemy.speed * dt;

    // Walk towards waypoints, possibly passing several corners in one step.
    // Any distance left after reaching a corner is spent on the next segment,
    // so enemies never "lose" movement at corners. That keeps their speed
    // exact and independent of where the corners fall relative to the steps.
    while (remaining > 0 && enemy.pathIndex < PATH_WAYPOINTS.length) {
      const target = PATH_WAYPOINTS[enemy.pathIndex];
      const dx = target.x - enemy.x;
      const dy = target.y - enemy.y;
      const distance = Math.hypot(dx, dy);

      if (distance <= remaining) {
        // Reach the waypoint exactly, then aim for the next one.
        enemy.x = target.x;
        enemy.y = target.y;
        remaining -= distance;
        enemy.pathIndex++;
      } else {
        // Move part of the way along this segment (dx/distance is the unit
        // direction vector).
        enemy.x += (dx / distance) * remaining;
        enemy.y += (dy / distance) * remaining;
        remaining = 0;
      }
    }

    if (enemy.pathIndex >= PATH_WAYPOINTS.length) {
      leakEnemy(state, enemy);
    }
  }
}

/** The enemy reached the base: hurt the base and take the enemy off the board. */
function leakEnemy(state: GameState, enemy: Enemy): void {
  state.baseHealth = Math.max(0, state.baseHealth - enemy.baseDamage);
  enemy.active = false;
}

/**
 * Applies damage. Returns true only on the hit that kills the enemy, so the
 * caller can award the kill (see economy.awardKill) exactly once.
 */
export function damageEnemy(enemy: Enemy, amount: number): boolean {
  if (!enemy.active) return false; // already dead or leaked
  enemy.health = Math.max(0, enemy.health - amount);
  if (enemy.health === 0) {
    enemy.active = false;
    return true;
  }
  return false;
}

/**
 * Removes dead/leaked enemies. Runs once at the end of each step rather than
 * splicing during iteration, which would skip elements.
 *
 * `filter` allocates a new array every step. That is fine for now and easy
 * to read; object pooling / in-place compaction is a Milestone 8 candidate,
 * to be justified by measurement.
 */
export function removeInactiveEnemies(state: GameState): void {
  state.enemies = state.enemies.filter((e) => e.active);
}

/** Returns the top-most active enemy under a world point, or null. */
export function findEnemyAt(state: GameState, x: number, y: number, padding = 4): Enemy | null {
  // Iterate backwards: later enemies are drawn on top, so they win the click.
  for (let i = state.enemies.length - 1; i >= 0; i--) {
    const e = state.enemies[i];
    if (!e.active) continue;
    const r = e.radius + padding;
    const dx = e.x - x;
    const dy = e.y - y;
    // Squared distance avoids a Math.sqrt per enemy.
    if (dx * dx + dy * dy <= r * r) return e;
  }
  return null;
}
