// Tower system: placement, upgrades, selling, targeting and firing.

import {
  CELL_SIZE,
  MAX_TOWER_LEVEL,
  MUZZLE_FLASH_TIME,
  SELL_REFUND_RATIO,
  TESLA_FALLOFF,
  TOWER_TYPES,
  UPGRADE_DAMAGE_FACTOR,
  UPGRADE_EXTRA_CHAINS,
  UPGRADE_INTERVAL_FACTOR,
  UPGRADE_RANGE_FACTOR,
  upgradeCost,
} from '../config';
import { isBlockedCell, isInsideGrid } from '../map';
import type { Enemy, GameState, Point, Tower, TowerStats, TowerType } from '../types';
import { hitEnemy } from './combat';
import { enemiesNear } from './spatialGrid';

// ---------------------------------------------------------------------------
// Stats
// ---------------------------------------------------------------------------

/** A tower's stats at a given level, derived from config with simple rules. */
export function towerStatsAt(type: TowerType, level: number): TowerStats {
  const base = TOWER_TYPES[type];
  const ups = level - 1; // number of upgrades bought
  return {
    damage: base.damage * UPGRADE_DAMAGE_FACTOR ** ups,
    range: base.range * UPGRADE_RANGE_FACTOR ** ups,
    fireInterval: base.fireInterval * UPGRADE_INTERVAL_FACTOR ** ups,
    splashRadius: base.splashRadius * 1.1 ** ups,
    chainCount: base.chainCount > 0 ? base.chainCount + ups * UPGRADE_EXTRA_CHAINS : 0,
  };
}

export function sellValue(tower: Tower): number {
  return Math.floor(tower.totalSpent * SELL_REFUND_RATIO);
}

/** Cost of the next upgrade, or null at max level. */
export function nextUpgradeCost(tower: Tower): number | null {
  return tower.level >= MAX_TOWER_LEVEL ? null : upgradeCost(tower.type, tower.level);
}

// ---------------------------------------------------------------------------
// Placement / upgrade / sell (player commands)
// ---------------------------------------------------------------------------

export type PlacementResult =
  | { ok: true }
  | { ok: false; reason: 'outside' | 'path' | 'occupied' | 'credits' };

/** Pure check, used both for the green/red ghost and for the actual click. */
export function checkPlacement(state: GameState, type: TowerType, col: number, row: number): PlacementResult {
  if (!isInsideGrid(col, row)) return { ok: false, reason: 'outside' };
  if (isBlockedCell(col, row)) return { ok: false, reason: 'path' };
  if (towerAtCell(state, col, row)) return { ok: false, reason: 'occupied' };
  if (state.credits < TOWER_TYPES[type].cost) return { ok: false, reason: 'credits' };
  return { ok: true };
}

export function placeTower(state: GameState, type: TowerType, col: number, row: number): PlacementResult {
  const check = checkPlacement(state, type, col, row);
  if (!check.ok) return check;

  const cost = TOWER_TYPES[type].cost;
  state.credits -= cost;
  state.towers.push({
    id: state.nextEntityId++,
    type,
    col,
    row,
    x: col * CELL_SIZE + CELL_SIZE / 2,
    y: row * CELL_SIZE + CELL_SIZE / 2,
    level: 1,
    stats: towerStatsAt(type, 1),
    cooldown: 0,
    angle: -Math.PI / 2, // barrel points up until the first target
    totalSpent: cost,
    muzzleFlash: 0,
  });
  return check;
}

export type UpgradeResult = { ok: true } | { ok: false; reason: 'max-level' | 'credits' | 'missing' };

export function upgradeTower(state: GameState, towerId: number): UpgradeResult {
  const tower = findTowerById(state, towerId);
  if (!tower) return { ok: false, reason: 'missing' };
  const cost = nextUpgradeCost(tower);
  if (cost === null) return { ok: false, reason: 'max-level' };
  if (state.credits < cost) return { ok: false, reason: 'credits' };

  state.credits -= cost;
  tower.totalSpent += cost;
  tower.level++;
  tower.stats = towerStatsAt(tower.type, tower.level);
  return { ok: true };
}

/** Removes the tower and refunds part of its cost. Returns the refund (0 if not found). */
export function sellTower(state: GameState, towerId: number): number {
  const index = state.towers.findIndex((t) => t.id === towerId);
  if (index === -1) return 0;
  const refund = sellValue(state.towers[index]);
  state.credits += refund;
  state.towers.splice(index, 1); // player action, not per-frame, so splice is fine
  return refund;
}

export function towerAtCell(state: GameState, col: number, row: number): Tower | null {
  return state.towers.find((t) => t.col === col && t.row === row) ?? null;
}

export function findTowerById(state: GameState, id: number): Tower | null {
  return state.towers.find((t) => t.id === id) ?? null;
}

// ---------------------------------------------------------------------------
// Combat (runs every step)
// ---------------------------------------------------------------------------

/**
 * Picks the active enemy in range that is furthest along the path ("first"
 * targeting): the most dangerous one, because it is closest to the base.
 *
 * Candidates: every enemy (baseline) or the spatial grid's nearby cells.
 * Ties are broken by id (earlier spawn wins), never by iteration order, so
 * both candidate sources pick exactly the same target.
 */
export function findTarget(state: GameState, tower: Tower): Enemy | null {
  const rangeSq = tower.stats.range * tower.stats.range;
  const candidates = enemiesNear(state, tower.x, tower.y, tower.stats.range);
  let best: Enemy | null = null;
  for (let i = 0; i < candidates.length; i++) {
    const enemy = candidates[i];
    if (!enemy.active) continue;
    const dx = enemy.x - tower.x;
    const dy = enemy.y - tower.y;
    if (dx * dx + dy * dy > rangeSq) continue; // squared distance: no sqrt needed
    if (
      !best ||
      enemy.distanceTraveled > best.distanceTraveled ||
      (enemy.distanceTraveled === best.distanceTraveled && enemy.id < best.id)
    ) {
      best = enemy;
    }
  }
  return best;
}

export function updateTowers(state: GameState, dt: number): void {
  for (const tower of state.towers) {
    if (tower.muzzleFlash > 0) tower.muzzleFlash -= dt;
    tower.cooldown = Math.max(0, tower.cooldown - dt);
    if (tower.cooldown > 0) continue;

    const target = findTarget(state, tower);
    if (!target) continue;

    tower.angle = Math.atan2(target.y - tower.y, target.x - tower.x);
    // Assign (=), not add (+=): time spent idle with nothing in range must not
    // "bank" shots. A tower fires immediately when an enemy arrives, then
    // waits a full interval. (Unlike the wave spawner, where += is right
    // because spawn spacing must stay exact.)
    tower.cooldown = tower.stats.fireInterval;
    tower.muzzleFlash = MUZZLE_FLASH_TIME;

    if (tower.type === 'tesla') fireTesla(state, tower, target);
    else fireProjectile(state, tower, target);
  }
}

function fireProjectile(state: GameState, tower: Tower, target: Enemy): void {
  state.projectiles.push({
    id: state.nextEntityId++,
    kind: tower.type,
    x: tower.x,
    y: tower.y,
    prevX: tower.x,
    prevY: tower.y,
    targetId: target.id,
    targetX: target.x,
    targetY: target.y,
    speed: TOWER_TYPES[tower.type].projectileSpeed,
    damage: tower.stats.damage,
    splashRadius: tower.stats.splashRadius,
    active: true,
  });
}

/**
 * Tesla: instant chain lightning. Hit the first target, then jump to the
 * nearest not-yet-hit enemy within chainRange of the last one, with damage
 * falling off each jump.
 */
function fireTesla(state: GameState, tower: Tower, first: Enemy): void {
  const chainRange = TOWER_TYPES.tesla.chainRange;
  const hit = new Set<number>();
  const points: Point[] = [{ x: tower.x, y: tower.y }];
  let current: Enemy | null = first;
  let damage = tower.stats.damage;

  while (current && hit.size < tower.stats.chainCount) {
    hit.add(current.id);
    points.push({ x: current.x, y: current.y });
    const from: Enemy = current; // remember the position before it may die
    hitEnemy(state, current, damage);
    damage *= TESLA_FALLOFF;
    current = nearestEnemyNotHit(state, from.x, from.y, chainRange, hit);
  }

  state.effects.push({ kind: 'bolt', points, ttl: 0.15, maxTtl: 0.15 });
}

function nearestEnemyNotHit(
  state: GameState,
  x: number,
  y: number,
  maxDistance: number,
  exclude: Set<number>,
): Enemy | null {
  let best: Enemy | null = null;
  let bestDistSq = maxDistance * maxDistance;
  const candidates = enemiesNear(state, x, y, maxDistance);
  for (let i = 0; i < candidates.length; i++) {
    const enemy = candidates[i];
    if (!enemy.active || exclude.has(enemy.id)) continue;
    const dx = enemy.x - x;
    const dy = enemy.y - y;
    const distSq = dx * dx + dy * dy;
    if (distSq > bestDistSq) continue;
    // Equal distance: lower id wins (order-independent tie-break).
    if (!best || distSq < bestDistSq || enemy.id < best.id) {
      best = enemy;
      bestDistSq = distSq;
    }
  }
  return best;
}
