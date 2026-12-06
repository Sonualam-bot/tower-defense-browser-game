// Projectile system: homing movement and impact.

import type { GameState, Projectile } from '../types';
import { damageEnemiesInRadius, findEnemyById, hitEnemy } from './combat';

export function moveProjectiles(state: GameState, dt: number): void {
  for (const p of state.projectiles) {
    if (!p.active) continue;
    p.prevX = p.x;
    p.prevY = p.y;

    // Home in on the target while it lives. If it already died or leaked,
    // keep flying to where it was last seen. We look the target up by id
    // every step instead of holding an object reference, so a removed enemy
    // can never be damaged by accident.
    const target = findEnemyById(state, p.targetId);
    if (target) {
      p.targetX = target.x;
      p.targetY = target.y;
    }

    const dx = p.targetX - p.x;
    const dy = p.targetY - p.y;
    const distance = Math.hypot(dx, dy);
    const stepLength = p.speed * dt;

    if (distance <= stepLength) {
      // Arrives this step: snap to the target point and resolve the hit.
      p.x = p.targetX;
      p.y = p.targetY;
      impact(state, p);
    } else {
      p.x += (dx / distance) * stepLength;
      p.y += (dy / distance) * stepLength;
    }
  }
}

function impact(state: GameState, p: Projectile): void {
  p.active = false;

  if (p.splashRadius > 0) {
    // Cannon: explode at the impact point, even if the original target is
    // gone. Anything nearby still gets hit.
    damageEnemiesInRadius(state, p.x, p.y, p.splashRadius, p.damage);
    state.effects.push({ kind: 'explosion', x: p.x, y: p.y, radius: p.splashRadius, ttl: 0.25, maxTtl: 0.25 });
    return;
  }

  // Pulse: single target. If the target died before we arrived, the shot
  // fizzles. It does NOT hit some other enemy that happens to be there.
  const target = findEnemyById(state, p.targetId);
  if (target) hitEnemy(state, target, p.damage);
}

export function removeInactiveProjectiles(state: GameState): void {
  state.projectiles = state.projectiles.filter((p) => p.active);
}

/** Visual effects just count down and disappear. */
export function updateEffects(state: GameState, dt: number): void {
  for (const e of state.effects) e.ttl -= dt;
  state.effects = state.effects.filter((e) => e.ttl > 0);
}
