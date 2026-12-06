import { describe, expect, it } from 'vitest';
import { ENEMY_STATS, PATH_WAYPOINTS } from '../config';
import { SIM_STEP_SECONDS, consumeFrameTime } from '../loop';
import { createInitialState } from '../state';
import {
  damageEnemy,
  findEnemyAt,
  moveEnemies,
  removeInactiveEnemies,
  spawnEnemy,
} from './enemySystem';

/** Total length of the path polyline in world units. */
function pathLength(): number {
  let total = 0;
  for (let i = 1; i < PATH_WAYPOINTS.length; i++) {
    total += Math.hypot(
      PATH_WAYPOINTS[i].x - PATH_WAYPOINTS[i - 1].x,
      PATH_WAYPOINTS[i].y - PATH_WAYPOINTS[i - 1].y,
    );
  }
  return total;
}

describe('spawnEnemy', () => {
  it('places the enemy on the first waypoint with stats from config', () => {
    const state = createInitialState();
    const e = spawnEnemy(state, 'tank');
    expect(e).toMatchObject({
      x: PATH_WAYPOINTS[0].x,
      y: PATH_WAYPOINTS[0].y,
      pathIndex: 1,
      health: ENEMY_STATS.tank.maxHealth,
      speed: ENEMY_STATS.tank.speed,
      active: true,
    });
    expect(state.enemies).toHaveLength(1);
  });

  it('hands out unique ids', () => {
    const state = createInitialState();
    const a = spawnEnemy(state, 'scout');
    const b = spawnEnemy(state, 'scout');
    expect(a.id).not.toBe(b.id);
  });
});

describe('moveEnemies', () => {
  it('moves speed x time along the first segment', () => {
    const state = createInitialState();
    const e = spawnEnemy(state, 'scout'); // 85 units/s, first segment is 280 long
    for (let i = 0; i < 60; i++) moveEnemies(state, SIM_STEP_SECONDS); // 1 second
    expect(e.x - PATH_WAYPOINTS[0].x).toBeCloseTo(ENEMY_STATS.scout.speed, 6);
    expect(e.y).toBe(PATH_WAYPOINTS[0].y);
  });

  it('carries leftover movement around a corner instead of losing it', () => {
    const state = createInitialState();
    const e = spawnEnemy(state, 'scout');
    const corner = PATH_WAYPOINTS[1]; // the path turns downward here
    e.x = corner.x - 2; // 2 units before the corner
    e.y = corner.y;
    e.speed = 10 / SIM_STEP_SECONDS; // exactly 10 units per step

    moveEnemies(state, SIM_STEP_SECONDS);

    expect(e.pathIndex).toBe(2);
    expect(e.x).toBeCloseTo(corner.x);
    expect(e.y).toBeCloseTo(corner.y + 8); // 2 used before the corner, 8 after
  });

  it('records the previous position for render interpolation', () => {
    const state = createInitialState();
    const e = spawnEnemy(state, 'grunt');
    moveEnemies(state, SIM_STEP_SECONDS);
    const { x, y } = e;
    moveEnemies(state, SIM_STEP_SECONDS);
    expect(e.prevX).toBe(x);
    expect(e.prevY).toBe(y);
  });

  it('takes path length / speed seconds to reach the base', () => {
    const state = createInitialState();
    const e = spawnEnemy(state, 'runner');
    const expectedSteps = Math.ceil(pathLength() / (e.speed * SIM_STEP_SECONDS));
    let steps = 0;
    while (e.active && steps < 100_000) {
      moveEnemies(state, SIM_STEP_SECONDS);
      steps++;
    }
    expect(steps).toBe(expectedSteps);
  });
});

describe('refresh-rate independence (loop + movement together)', () => {
  /** Runs the real accumulator at a given display rate; returns the sim step on which the enemy leaked. */
  function leakStepAt(hz: number): number {
    const state = createInitialState();
    spawnEnemy(state, 'grunt');
    let acc = 0;
    let simSteps = 0;
    while (state.baseHealth === state.maxBaseHealth && simSteps < 100_000) {
      const r = consumeFrameTime(acc, 1000 / hz);
      acc = r.accumulatorMs;
      for (let i = 0; i < r.steps; i++) {
        moveEnemies(state, SIM_STEP_SECONDS);
        simSteps++;
      }
    }
    return simSteps;
  }

  it('reaches the base on the same simulation step at 30, 60 and 144 Hz', () => {
    const at60 = leakStepAt(60);
    expect(leakStepAt(30)).toBe(at60);
    expect(leakStepAt(144)).toBe(at60);
  });
});

describe('leaking into the base', () => {
  function placeAtLastSegmentEnd(state: ReturnType<typeof createInitialState>, type: 'tank' | 'scout') {
    const e = spawnEnemy(state, type);
    const end = PATH_WAYPOINTS[PATH_WAYPOINTS.length - 1];
    e.pathIndex = PATH_WAYPOINTS.length - 1;
    e.x = end.x - 0.1; // closer than one step of movement (tank: ~0.63 units/step)
    e.y = end.y;
    return e;
  }

  it('reduces base health by the enemy baseDamage and deactivates it', () => {
    const state = createInitialState();
    const e = placeAtLastSegmentEnd(state, 'tank');
    moveEnemies(state, SIM_STEP_SECONDS);
    expect(state.baseHealth).toBe(state.maxBaseHealth - ENEMY_STATS.tank.baseDamage);
    expect(e.active).toBe(false);
    removeInactiveEnemies(state);
    expect(state.enemies).toHaveLength(0);
  });

  it('never drops base health below zero', () => {
    const state = createInitialState();
    state.baseHealth = 2;
    placeAtLastSegmentEnd(state, 'tank'); // 5 damage
    moveEnemies(state, SIM_STEP_SECONDS);
    expect(state.baseHealth).toBe(0);
  });
});

describe('damageEnemy', () => {
  it('reports the kill exactly once and clamps health at zero', () => {
    const state = createInitialState();
    const e = spawnEnemy(state, 'scout'); // 40 hp
    expect(damageEnemy(e, 25)).toBe(false);
    expect(e.health).toBe(15);
    expect(damageEnemy(e, 100)).toBe(true);
    expect(e.health).toBe(0);
    expect(e.active).toBe(false);
    expect(damageEnemy(e, 10)).toBe(false); // already dead: no second kill
  });

  it('dead enemies stop moving and are removed', () => {
    const state = createInitialState();
    const e = spawnEnemy(state, 'scout');
    damageEnemy(e, 1000);
    const x = e.x;
    moveEnemies(state, SIM_STEP_SECONDS);
    expect(e.x).toBe(x);
    removeInactiveEnemies(state);
    expect(state.enemies).toHaveLength(0);
  });
});

describe('findEnemyAt', () => {
  it('finds an enemy under the point, ignores misses and dead enemies', () => {
    const state = createInitialState();
    const e = spawnEnemy(state, 'grunt');
    e.x = 300;
    e.y = 300;
    expect(findEnemyAt(state, 305, 305)).toBe(e);
    expect(findEnemyAt(state, 400, 400)).toBeNull();
    e.active = false;
    expect(findEnemyAt(state, 300, 300)).toBeNull();
  });
});
