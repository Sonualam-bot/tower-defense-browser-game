import { describe, expect, it } from 'vitest';
import { ALL_OPTIMIZATIONS, MAX_TOWER_LEVEL, NO_OPTIMIZATIONS, STARTING_CREDITS, TOWER_TYPES, upgradeCost } from '../config';
import { SIM_STEP_SECONDS } from '../loop';
import { createInitialState } from '../state';
import type { GameState } from '../types';
import { WAVES } from '../waves';
import { stepSimulation } from '../simulation';
import { removeInactiveEnemies, spawnEnemy } from './enemySystem';
import { syncSpatialGrid } from './spatialGrid';
import { moveProjectiles, removeInactiveProjectiles, updateEffects } from './projectileSystem';
import {
  checkPlacement,
  findTarget,
  placeTower,
  sellTower,
  sellValue,
  towerStatsAt,
  updateTowers,
  upgradeTower,
} from './towerSystem';
import { startNextWave } from './waveSystem';

const dt = SIM_STEP_SECONDS;

describe('placement', () => {
  it('places a tower on a free cell and charges its cost', () => {
    const state = createInitialState();
    expect(placeTower(state, 'pulse', 3, 4)).toEqual({ ok: true });
    expect(state.towers).toHaveLength(1);
    expect(state.towers[0]).toMatchObject({ col: 3, row: 4, x: 140, y: 180, level: 1 });
    expect(state.credits).toBe(STARTING_CREDITS - TOWER_TYPES.pulse.cost);
  });

  it('rejects path, occupied, outside and unaffordable placements without charging', () => {
    const state = createInitialState();
    placeTower(state, 'pulse', 3, 4);
    const credits = state.credits;
    expect(checkPlacement(state, 'pulse', 6, 8)).toEqual({ ok: false, reason: 'path' });
    expect(checkPlacement(state, 'pulse', 3, 4)).toEqual({ ok: false, reason: 'occupied' });
    expect(checkPlacement(state, 'pulse', -1, 4)).toEqual({ ok: false, reason: 'outside' });
    state.credits = 10;
    expect(placeTower(state, 'cannon', 4, 4)).toEqual({ ok: false, reason: 'credits' });
    state.credits = credits;
    expect(placeTower(state, 'pulse', 6, 8).ok).toBe(false);
    expect(state.credits).toBe(credits);
    expect(state.towers).toHaveLength(1);
  });
});

describe('upgrade and sell', () => {
  it('upgrades improve several stats and cost the configured amount', () => {
    const state = createInitialState();
    state.credits = 1000;
    placeTower(state, 'pulse', 3, 4);
    const tower = state.towers[0];
    const before = { ...tower.stats };

    expect(upgradeTower(state, tower.id)).toEqual({ ok: true });
    expect(state.credits).toBe(1000 - 50 - upgradeCost('pulse', 1));
    expect(tower.level).toBe(2);
    expect(tower.stats.damage).toBeGreaterThan(before.damage);
    expect(tower.stats.range).toBeGreaterThan(before.range);
    expect(tower.stats.fireInterval).toBeLessThan(before.fireInterval);
  });

  it('stops at max level and refuses when credits are short', () => {
    const state = createInitialState();
    state.credits = 1000;
    placeTower(state, 'cannon', 3, 4);
    const id = state.towers[0].id;
    for (let l = 1; l < MAX_TOWER_LEVEL; l++) expect(upgradeTower(state, id).ok).toBe(true);
    expect(upgradeTower(state, id)).toEqual({ ok: false, reason: 'max-level' });

    placeTower(state, 'pulse', 4, 4);
    state.credits = 0;
    expect(upgradeTower(state, state.towers[1].id)).toEqual({ ok: false, reason: 'credits' });
    expect(state.towers[1].level).toBe(1);
  });

  it('selling refunds 70% of everything spent (purchase + upgrades)', () => {
    const state = createInitialState();
    state.credits = 1000;
    placeTower(state, 'pulse', 3, 4); // 50
    const id = state.towers[0].id;
    upgradeTower(state, id); // +38
    const spent = 50 + upgradeCost('pulse', 1);
    expect(sellValue(state.towers[0])).toBe(Math.floor(spent * 0.7));

    const creditsBefore = state.credits;
    expect(sellTower(state, id)).toBe(Math.floor(spent * 0.7));
    expect(state.credits).toBe(creditsBefore + Math.floor(spent * 0.7));
    expect(state.towers).toHaveLength(0);
    expect(sellTower(state, id)).toBe(0); // already sold: no double refund
  });

  it('tesla upgrades add chain targets', () => {
    expect(towerStatsAt('tesla', 1).chainCount).toBe(3);
    expect(towerStatsAt('tesla', 3).chainCount).toBe(5);
    expect(towerStatsAt('pulse', 3).chainCount).toBe(0);
  });
});

/** Puts an enemy at an exact position (bypassing path movement). */
function enemyAt(state: GameState, x: number, y: number, distance = 0) {
  const e = spawnEnemy(state, 'tank');
  e.x = x;
  e.y = y;
  e.distanceTraveled = distance;
  return e;
}

// Every combat test runs twice: baseline (no optimizations) and fully
// optimized, so edge cases like splash grazing an enemy's edge or chain
// distances are checked against the spatial grid too.
describe.each([
  ['baseline', NO_OPTIMIZATIONS],
  ['optimized', ALL_OPTIMIZATIONS],
] as const)('combat (%s)', (_mode, opt) => {
  // Direct system calls bypass stepSimulation, so they must sync the grid
  // after enemies are placed/moved (exactly the contract stepSimulation follows).
  const towers = (state: GameState) => {
    syncSpatialGrid(state);
    updateTowers(state, dt);
  };
  const projectiles = (state: GameState) => {
    syncSpatialGrid(state);
    moveProjectiles(state, dt);
  };
  const target = (state: GameState) => {
    syncSpatialGrid(state);
    return findTarget(state, state.towers[0]);
  };

  describe('targeting', () => {
    it('picks the in-range enemy furthest along the path', () => {
      const state = createInitialState(opt);
      placeTower(state, 'pulse', 3, 4); // at (140, 180), range 115
      enemyAt(state, 140, 140, 100);
      const leader = enemyAt(state, 180, 140, 300);
      enemyAt(state, 600, 600, 999); // furthest along, but out of range
      expect(target(state)).toBe(leader);
    });

    it('ignores inactive enemies and returns null when nothing is in range', () => {
      const state = createInitialState(opt);
      placeTower(state, 'pulse', 3, 4);
      const e = enemyAt(state, 150, 180);
      e.active = false;
      expect(target(state)).toBeNull();
    });
  });

  describe('firing cooldown', () => {
    it('fires at the configured rate and does not bank shots while idle', () => {
      const state = createInitialState(opt);
      placeTower(state, 'pulse', 3, 4); // fireInterval 0.4 s

      // Idle for 5 seconds with nothing in range.
      for (let i = 0; i < 300; i++) towers(state);
      expect(state.projectiles).toHaveLength(0);

      enemyAt(state, 150, 180);
      towers(state);
      expect(state.projectiles).toHaveLength(1); // fires immediately...
      towers(state);
      expect(state.projectiles).toHaveLength(1); // ...but not twice in a row

      for (let i = 0; i < 59; i++) towers(state); // rest of 1 second
      // shots at t = 0, 0.4, 0.8 -> 3 in the first second
      expect(state.projectiles).toHaveLength(3);
    });
  });

  describe('projectiles and attack types', () => {
    function runCombat(state: GameState, steps: number) {
      for (let i = 0; i < steps; i++) {
        towers(state);
        projectiles(state);
        updateEffects(state, dt);
        removeInactiveEnemies(state);
        removeInactiveProjectiles(state);
      }
    }

    it('pulse shot travels to the target and damages it once', () => {
      const state = createInitialState(opt);
      placeTower(state, 'pulse', 3, 4);
      const e = enemyAt(state, 220, 180); // 80 units away
      towers(state);
      state.towers[0].cooldown = 999; // only this one shot
      const p = state.projectiles[0];
      for (let i = 0; i < 30 && p.active; i++) projectiles(state);
      expect(p.active).toBe(false);
      expect(e.maxHealth - e.health).toBeCloseTo(TOWER_TYPES.pulse.damage);
    });

    it('kills award credits and score exactly once', () => {
      const state = createInitialState(opt);
      placeTower(state, 'pulse', 3, 4);
      const e = enemyAt(state, 160, 180);
      e.health = 1;
      const credits = state.credits;
      runCombat(state, 120);
      expect(e.active).toBe(false);
      expect(state.credits).toBe(credits + e.reward);
      expect(state.score).toBe(e.scoreValue);
    });

    it('pulse shot fizzles if the target dies first, without hitting a bystander', () => {
      const state = createInitialState(opt);
      placeTower(state, 'pulse', 3, 4);
      const target = enemyAt(state, 240, 180);
      towers(state);
      state.towers[0].cooldown = 999;
      target.active = false; // killed by something else mid-flight
      removeInactiveEnemies(state);
      const bystander = enemyAt(state, 240, 180); // standing exactly where it was
      for (let i = 0; i < 30; i++) projectiles(state);
      expect(state.projectiles[0].active).toBe(false);
      expect(bystander.health).toBe(bystander.maxHealth);
    });

    it('cannon splash hits everything in radius, nothing outside it', () => {
      const state = createInitialState(opt);
      placeTower(state, 'cannon', 3, 4); // (140, 180)
      const target = enemyAt(state, 240, 180, 10);
      const near = enemyAt(state, 270, 180); // 30 from impact: inside splash
      const far = enemyAt(state, 240, 320); // 140 from impact: outside
      towers(state);
      state.towers[0].cooldown = 999;
      for (let i = 0; i < 60; i++) projectiles(state);
      expect(target.health).toBeLessThan(target.maxHealth);
      expect(near.health).toBeLessThan(near.maxHealth);
      expect(far.health).toBe(far.maxHealth);
      expect(state.effects.some((e) => e.kind === 'explosion')).toBe(true);
    });

    it('cannon splash hits an enemy whose EDGE is in the blast, even in a neighbouring grid cell', () => {
      const state = createInitialState(opt);
      placeTower(state, 'cannon', 3, 4); // (140, 180)
      const target = enemyAt(state, 200, 180, 10); // impact at x = 200 (grid column 3: 192..255)
      // A tank (radius 17) 60 units away: centre outside the 50 blast, edge inside
      // (60 <= 50 + 17). Its centre is in column 4 (256..319), which a query of
      // radius 50 around x = 200 (up to x = 250) would not visit.
      const tank = spawnEnemy(state, 'tank');
      tank.x = 260;
      tank.y = 180;
      towers(state);
      state.towers[0].cooldown = 999;
      for (let i = 0; i < 60; i++) projectiles(state);
      expect(target.health).toBeLessThan(target.maxHealth);
      expect(tank.health).toBeLessThan(tank.maxHealth);
    });

    it('cannon still explodes at the last known position if its target died', () => {
      const state = createInitialState(opt);
      placeTower(state, 'cannon', 3, 4);
      const target = enemyAt(state, 240, 180);
      towers(state);
      state.towers[0].cooldown = 999;
      target.active = false;
      removeInactiveEnemies(state);
      const bystander = enemyAt(state, 250, 180);
      for (let i = 0; i < 60; i++) projectiles(state);
      expect(bystander.health).toBeLessThan(bystander.maxHealth);
    });

    it('selling a tower mid-shot: the projectile still lands, the tower is gone', () => {
      const state = createInitialState(opt);
      placeTower(state, 'pulse', 3, 4);
      const e = enemyAt(state, 240, 180);
      towers(state); // shot fired
      sellTower(state, state.towers[0].id);
      for (let i = 0; i < 30; i++) projectiles(state);
      expect(state.towers).toHaveLength(0);
      expect(e.health).toBeLessThan(e.maxHealth); // projectile carries its own damage
    });

    it('tesla chains to distinct nearby enemies with falling damage', () => {
      const state = createInitialState(opt);
      placeTower(state, 'tesla', 3, 4); // (140, 180), 3 targets, jump range 85
      const a = enemyAt(state, 200, 180, 50); // first target (furthest along)
      const b = enemyAt(state, 250, 180);
      const c = enemyAt(state, 300, 180);
      const d = enemyAt(state, 350, 180); // would be a 4th jump: beyond chainCount
      const lonely = enemyAt(state, 200, 500); // too far from the chain
      towers(state);
      const dmg = (e: typeof a) => e.maxHealth - e.health;
      expect(dmg(a)).toBeCloseTo(22);
      expect(dmg(b)).toBeCloseTo(22 * 0.8);
      expect(dmg(c)).toBeCloseTo(22 * 0.8 * 0.8);
      expect(dmg(d)).toBe(0);
      expect(dmg(lonely)).toBe(0);
      expect(state.projectiles).toHaveLength(0); // instant: no projectile
      expect(state.effects[0]).toMatchObject({ kind: 'bolt' });
    });
  });
});

describe('integration: towers defend the base', () => {
  it('a few towers along the path clear wave 1 without losing health', () => {
    const state = createInitialState();
    placeTower(state, 'pulse', 3, 4);
    placeTower(state, 'pulse', 7, 6);
    startNextWave(state);
    const enemies = WAVES[0].spawns.length;
    for (let i = 0; i < 60 * 120 && state.phase === 'wave'; i++) stepSimulation(state, dt);
    expect(state.phase).toBe('build');
    expect(state.baseHealth).toBe(state.maxBaseHealth);
    expect(state.score).toBeGreaterThanOrEqual(enemies * 10); // every scout killed
  });
});
