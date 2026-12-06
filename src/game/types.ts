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
  /** Credits and score awarded when this enemy is killed (not when it leaks). */
  reward: number;
  scoreValue: number;
  /** False once the enemy died or leaked; it is removed at the end of the step. */
  active: boolean;
}

/**
 * The game is a small state machine:
 *
 *   build --(countdown ends / player starts early)--> wave
 *   wave  --(all spawned AND all gone)--> build      (or victory after the last wave)
 *   any   --(base health reaches 0)--> defeat
 */
export type GamePhase = 'build' | 'wave' | 'victory' | 'defeat';

/** One entry in a wave's spawn list: wait `delay` seconds, then spawn `type`. */
export interface SpawnEntry {
  type: EnemyType;
  delay: number;
}

export interface WaveDefinition {
  /** 1-based wave number. */
  number: number;
  /** Enemy max health is multiplied by this for the whole wave. */
  healthMultiplier: number;
  /** Optional theme name shown to the player, e.g. "Rush". */
  label: string | null;
  spawns: SpawnEntry[];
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

  credits: number;
  score: number;

  phase: GamePhase;
  /** Number of the current wave (or the last finished one); 0 before wave 1. */
  wave: number;
  /** Seconds left in the build countdown (only meaningful in 'build'). */
  buildTimer: number;
  /** The wave being spawned right now, or null between waves. */
  currentWave: WaveDefinition | null;
  /** Index of the next entry in currentWave.spawns to spawn. */
  spawnIndex: number;
  /** Seconds until that next entry spawns. */
  spawnTimer: number;
  /** Counter used to hand out unique entity ids. */
  nextEntityId: number;
}
