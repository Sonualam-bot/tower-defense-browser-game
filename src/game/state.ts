import { BASE_MAX_HEALTH, FIRST_BUILD_TIME, STARTING_CREDITS } from './config';
import type { GameState } from './types';

/** Builds a fresh game state. Restart (Milestone 5) will simply call this again. */
export function createInitialState(): GameState {
  return {
    time: 0,
    baseHealth: BASE_MAX_HEALTH,
    maxBaseHealth: BASE_MAX_HEALTH,
    baseHitFlash: 0,
    enemies: [],
    towers: [],
    projectiles: [],
    effects: [],
    nextEntityId: 1,
    stress: null,

    credits: STARTING_CREDITS,
    score: 0,

    phase: 'build',
    wave: 0,
    buildTimer: FIRST_BUILD_TIME,
    currentWave: null,
    spawnIndex: 0,
    spawnTimer: 0,
  };
}
