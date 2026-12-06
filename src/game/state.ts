import type { GameState } from './types';

/** Builds a fresh game state. Restart (Milestone 5) will simply call this again. */
export function createInitialState(): GameState {
  return {
    time: 0,
  };
}
