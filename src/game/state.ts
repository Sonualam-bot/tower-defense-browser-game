import { BASE_MAX_HEALTH } from './config';
import type { GameState } from './types';

/** Builds a fresh game state. Restart (Milestone 5) will simply call this again. */
export function createInitialState(): GameState {
  return {
    time: 0,
    baseHealth: BASE_MAX_HEALTH,
    maxBaseHealth: BASE_MAX_HEALTH,
    enemies: [],
    nextEntityId: 1,
  };
}
