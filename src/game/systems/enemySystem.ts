// Enemy system: spawning, path movement, damage, death and leaking.
//
// Every function here is a plain function that takes the game state and
// mutates it. No classes, no hidden state, no timers, so each one can be
// unit-tested by building a state object and calling it.

import { BASE_HIT_FLASH_TIME, ENEMY_STATS, HIT_FLASH_TIME, PATH_WAYPOINTS } from '../config';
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
    distanceTraveled: 0,
    speed: stats.speed,
    health: maxHealth,
    maxHealth,
    radius: stats.radius,
    baseDamage: stats.baseDamage,
    reward: stats.reward,
    scoreValue: stats.scoreValue,
    hitFlash: 0,
    active: true,
  };
  state.enemies.push(enemy);
  state.enemyById.set(enemy.id, enemy); // kept in sync in both modes
  return enemy;
}

/** Moves every enemy along the path by one fixed time step. */
export function moveEnemies(state: GameState, dt: number): void {
  if (state.baseHitFlash > 0) state.baseHitFlash -= dt;

  for (const enemy of state.enemies) {
    if (!enemy.active) continue;
    if (enemy.hitFlash > 0) enemy.hitFlash -= dt;

    // Remember where we were, for render interpolation.
    enemy.prevX = enemy.x;
    enemy.prevY = enemy.y;

    // How far this enemy may travel during this step.
    const travel = enemy.speed * dt;
    let remaining = travel;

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

    enemy.distanceTraveled += travel - remaining;

    if (enemy.pathIndex >= PATH_WAYPOINTS.length) {
      leakEnemy(state, enemy);
    }
  }
}

/** The enemy reached the base: hurt the base and take the enemy off the board. */
function leakEnemy(state: GameState, enemy: Enemy): void {
  if (state.stress) {
    // Benchmark mode: keep the enemy count constant by sending it back to
    // the start instead of removing it.
    const start = PATH_WAYPOINTS[0];
    enemy.x = enemy.prevX = start.x;
    enemy.y = enemy.prevY = start.y;
    enemy.pathIndex = 1;
    enemy.distanceTraveled = 0;
    return;
  }
  state.baseHealth = Math.max(0, state.baseHealth - enemy.baseDamage);
  state.baseHitFlash = BASE_HIT_FLASH_TIME;
  enemy.active = false;
}

/**
 * Applies damage. Returns true only on the hit that kills the enemy, so the
 * caller can award the kill (see economy.awardKill) exactly once.
 */
export function damageEnemy(enemy: Enemy, amount: number): boolean {
  if (!enemy.active) return false; // already dead or leaked
  enemy.health = Math.max(0, enemy.health - amount);
  enemy.hitFlash = HIT_FLASH_TIME;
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
  for (const e of state.enemies) if (!e.active) state.enemyById.delete(e.id);
  state.enemies = state.enemies.filter((e) => e.active);
}
