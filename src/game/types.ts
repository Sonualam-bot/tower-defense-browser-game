// Shared data shapes for the game engine.

export interface Point {
  x: number;
  y: number;
}

export type EnemyType = 'scout' | 'grunt' | 'tank' | 'runner';
export type TowerType = 'pulse' | 'cannon' | 'tesla';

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
  /** Total distance walked. Towers target the enemy furthest along. */
  distanceTraveled: number;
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
  /** Seconds left of the white "just got hit" flash (visual only). */
  hitFlash: number;
  /** False once the enemy died or leaked; it is removed at the end of the step. */
  active: boolean;
}

/** Combat stats for a tower at its current level (derived from config). */
export interface TowerStats {
  range: number;
  damage: number;
  fireInterval: number;
  splashRadius: number;
  chainCount: number;
}

export interface Tower {
  id: number;
  type: TowerType;
  /** Grid cell the tower occupies. */
  col: number;
  row: number;
  /** World position (centre of the cell). */
  x: number;
  y: number;
  level: number;
  /** Recomputed from config whenever the level changes. */
  stats: TowerStats;
  /** Seconds until the tower may fire again (0 = ready). */
  cooldown: number;
  /** Barrel direction in radians, for drawing. */
  angle: number;
  /** Purchase price plus all upgrades; the sell refund is based on this. */
  totalSpent: number;
  /** Seconds left of the muzzle flash after firing (visual only). */
  muzzleFlash: number;
}

export interface Projectile {
  id: number;
  /** Which tower type fired it (decides what happens on impact). */
  kind: TowerType;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  /**
   * Target enemy by id, not by object reference. Each step we look the id
   * up; if the enemy is gone we fly to its last known position instead.
   */
  targetId: number;
  targetX: number;
  targetY: number;
  speed: number;
  damage: number;
  splashRadius: number;
  active: boolean;
}

/** Short-lived visuals created by combat (no gameplay effect). */
export type Effect =
  | { kind: 'bolt'; points: Point[]; ttl: number; maxTtl: number }
  | { kind: 'explosion'; x: number; y: number; radius: number; ttl: number; maxTtl: number }
  | { kind: 'burst'; x: number; y: number; radius: number; color: string; ttl: number; maxTtl: number };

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
 * Milestone 8 optimizations, switchable at runtime so the naive baseline
 * stays available for before/after comparisons in the same build. Every flag
 * must leave gameplay results unchanged (enforced by equivalence tests).
 */
export interface OptimizationFlags {
  /** O(1) enemy lookup by id (Map) instead of a linear scan. */
  enemyIndex: boolean;
  /** Spatial grid for range queries (targeting, splash, chain lightning). */
  spatialGrid: boolean;
}

/** Uniform grid of enemy buckets, rebuilt every simulation step. */
export interface SpatialGrid {
  cellSize: number;
  cols: number;
  rows: number;
  /** cells[row * cols + col] = enemies whose centre is in that cell. */
  cells: Enemy[][];
}

/** Settings of a benchmark stress scenario (see performance/stressTest.ts). */
export interface StressSettings {
  enemies: number;
  towers: number;
  projectiles: number;
  seed: number;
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
  /** Seconds left of the red flash after an enemy leaks (visual only). */
  baseHitFlash: number;
  enemies: Enemy[];
  towers: Tower[];
  projectiles: Projectile[];
  effects: Effect[];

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
  /**
   * Set only in benchmark stress mode: enemies loop instead of leaking and
   * projectiles are topped up to a fixed count. null in a normal game.
   */
  stress: (StressSettings & { rng: { state: number } }) | null;

  // ---- Milestone 8 acceleration structures (derived data, not game rules) --
  opt: OptimizationFlags;
  /**
   * id -> enemy for every enemy in `enemies`. Invariant: enemies enter only
   * via spawnEnemy and leave only via removeInactiveEnemies, which both keep
   * this map in sync.
   */
  enemyById: Map<number, Enemy>;
  enemyGrid: SpatialGrid;
}
