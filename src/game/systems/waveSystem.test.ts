import { describe, expect, it } from 'vitest';
import {
  BUILD_TIME,
  FIRST_BUILD_TIME,
  STARTING_CREDITS,
  TOTAL_WAVES,
  waveCompletionCredits,
} from '../config';
import { SIM_STEP_SECONDS } from '../loop';
import { createInitialState } from '../state';
import type { GameState } from '../types';
import { WAVES } from '../waves';
import { awardKill } from './economy';
import { damageEnemy, moveEnemies, removeInactiveEnemies } from './enemySystem';
import { startNextWave, updateWaves } from './waveSystem';

const dt = SIM_STEP_SECONDS;

/** Same order as GameEngine.update. */
function step(state: GameState): void {
  moveEnemies(state, dt);
  removeInactiveEnemies(state);
  updateWaves(state, dt);
}

describe('build phase / countdown', () => {
  it('starts in build phase and auto-starts wave 1 when the countdown ends', () => {
    const state = createInitialState();
    expect(state.phase).toBe('build');
    expect(state.wave).toBe(0);

    const steps = Math.ceil(FIRST_BUILD_TIME / dt);
    for (let i = 0; i < steps - 1; i++) step(state);
    expect(state.phase).toBe('build'); // one step early: still building
    step(state);
    expect(state.phase).toBe('wave');
    expect(state.wave).toBe(1);
  });

  it('lets the player start early, but only during build', () => {
    const state = createInitialState();
    expect(startNextWave(state)).toBe(true);
    expect(state.wave).toBe(1);
    expect(startNextWave(state)).toBe(false); // already in a wave: ignored
    expect(state.wave).toBe(1);
  });
});

describe('spawning', () => {
  it('spawns every enemy in the wave definition, with the wave health multiplier', () => {
    const state = createInitialState();
    state.baseHealth = 1e9; // let everything leak harmlessly
    startNextWave(state);
    let spawned = 0;
    const seen = new Set<number>();
    for (let i = 0; i < 60 * 60 && state.phase === 'wave'; i++) {
      step(state);
      for (const e of state.enemies) {
        if (!seen.has(e.id)) {
          seen.add(e.id);
          spawned++;
        }
      }
    }
    expect(spawned).toBe(WAVES[0].spawns.length);
  });

  it('can spawn several enemies in one step when they are due together', () => {
    const state = createInitialState();
    startNextWave(state);
    state.currentWave = {
      number: 1,
      healthMultiplier: 2,
      label: null,
      spawns: [
        { type: 'scout', delay: 0.001 },
        { type: 'grunt', delay: 0.001 },
        { type: 'tank', delay: 0.001 },
      ],
    };
    state.spawnTimer = 0.001;
    updateWaves(state, dt);
    expect(state.enemies.map((e) => e.type)).toEqual(['scout', 'grunt', 'tank']);
    expect(state.enemies[0].maxHealth).toBe(80); // scout 40 x 2
  });
});

describe('wave completion', () => {
  it('does not complete while enemies are still alive', () => {
    const state = createInitialState();
    state.baseHealth = 1e9;
    startNextWave(state);
    // Run until everything has spawned but enemies are still walking.
    while (state.spawnIndex < state.currentWave!.spawns.length) step(state);
    expect(state.enemies.length).toBeGreaterThan(0);
    expect(state.phase).toBe('wave');
  });

  it('returns to build with a bonus once all enemies are gone', () => {
    const state = createInitialState();
    startNextWave(state);
    while (state.phase === 'wave') {
      step(state);
      // Instantly kill everything (stands in for towers).
      for (const e of state.enemies) if (damageEnemy(e, 1e9)) awardKill(state, e);
    }
    expect(state.phase).toBe('build');
    expect(state.buildTimer).toBe(BUILD_TIME);
    const killRewards = WAVES[0].spawns.length * 5; // wave 1 is all scouts (5 credits each)
    expect(state.credits).toBe(STARTING_CREDITS + killRewards + waveCompletionCredits(1));
  });
});

describe('defeat', () => {
  it('ends the game when base health reaches zero', () => {
    const state = createInitialState();
    startNextWave(state);
    state.baseHealth = 0;
    updateWaves(state, dt);
    expect(state.phase).toBe('defeat');
    expect(startNextWave(state)).toBe(false);
  });

  it('defeat wins over wave-cleared on the same step', () => {
    const state = createInitialState();
    startNextWave(state);
    state.spawnIndex = state.currentWave!.spawns.length; // all spawned
    state.enemies = []; // all gone...
    state.baseHealth = 0; // ...but the last leak destroyed the base
    updateWaves(state, dt);
    expect(state.phase).toBe('defeat');
  });

  it('enemies leaking with no defence eventually lose the game', () => {
    const state = createInitialState();
    for (let i = 0; i < 60 * 60 * 10 && state.phase !== 'defeat'; i++) step(state);
    expect(state.phase).toBe('defeat');
    expect(state.baseHealth).toBe(0);
  });
});

describe('full game: all 50 waves', () => {
  it('progresses through every wave in order and ends in victory', () => {
    const state = createInitialState();
    const wavesSeen: number[] = [];
    let expectedCredits = STARTING_CREDITS;

    for (let i = 0; i < 60 * 60 * 120 && state.phase !== 'victory'; i++) {
      step(state);
      if (state.phase === 'wave' && wavesSeen[wavesSeen.length - 1] !== state.wave) {
        wavesSeen.push(state.wave);
      }
      for (const e of state.enemies) {
        if (damageEnemy(e, 1e9)) {
          awardKill(state, e);
          expectedCredits += e.reward;
        }
      }
    }

    expect(state.phase).toBe('victory');
    expect(state.wave).toBe(TOTAL_WAVES);
    expect(wavesSeen).toEqual(Array.from({ length: TOTAL_WAVES }, (_, i) => i + 1));
    for (let w = 1; w <= TOTAL_WAVES; w++) expectedCredits += waveCompletionCredits(w);
    expect(state.credits).toBe(expectedCredits);
    expect(state.baseHealth).toBe(state.maxBaseHealth);

    // Game over is final: nothing changes afterwards.
    expect(startNextWave(state)).toBe(false);
    updateWaves(state, dt);
    expect(state.phase).toBe('victory');
  });
});
