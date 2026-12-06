// Shared data shapes for the game engine. Entities (enemies, towers,
// projectiles) are added here in later milestones.

export interface Point {
  x: number;
  y: number;
}

/**
 * Everything the simulation knows about the current game. The engine owns a
 * single instance of this; React never holds a copy of it.
 */
export interface GameState {
  /** Total simulated time in seconds (advances only in fixed steps). */
  time: number;
}
