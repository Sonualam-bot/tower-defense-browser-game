// Shared data shapes for the game engine.

export interface Point {
  x: number;
  y: number;
}

export type EnemyType = 'scout' | 'grunt' | 'tank' | 'runner';

export interface Enemy {
  /** Stable unique id. Towers will reference targets by id (Milestone 4). */
  id: number;
  type: EnemyType;
  /** Current position in world units. */
  x: number;
  y: number;
  /**
   * Position at the start of the latest simulation step. The renderer draws
   * between prev and current so motion looks smooth on any refresh rate.
   */
  prevX: number;
  prevY: number;
  /** Index into PATH_WAYPOINTS of the waypoint this enemy is walking towards. */
  pathIndex: number;
  /** World units per second. */
  speed: number;
  health: number;
  maxHealth: number;
  radius: number;
  /** How much base health is lost if this enemy reaches the base. */
  baseDamage: number;
  /** False once the enemy died or leaked; it is removed at the end of the step. */
  active: boolean;
}

/**
 * Everything the simulation knows about the current game. The engine owns a
 * single instance of this; React never holds a copy of it.
 */
export interface GameState {
  /** Total simulated time in seconds (advances only in fixed steps). */
  time: number;
  baseHealth: number;
  maxBaseHealth: number;
  enemies: Enemy[];
  /** Counter used to hand out unique entity ids. */
  nextEntityId: number;
}
