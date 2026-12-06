// All tunable constants live here so balance/map changes never require
// hunting through game logic.

import type { EnemyType, Point, TowerType } from './types';

// ---------------------------------------------------------------------------
// World / map
// ---------------------------------------------------------------------------
// The game simulates in fixed "world units", independent of screen size.
// The renderer scales the world to fit whatever space the canvas has.
// A grid makes tower placement (Milestone 4) simple: one tower per cell.
export const CELL_SIZE = 40;
export const GRID_COLS = 32;
export const GRID_ROWS = 18;
export const WORLD_WIDTH = CELL_SIZE * GRID_COLS; // 1280
export const WORLD_HEIGHT = CELL_SIZE * GRID_ROWS; // 720

/**
 * Spatial grid bucket size (world units). Smaller cells = fewer wasted
 * candidates but more cells to visit per query; a tower range of ~135 spans
 * about 5x5 cells of 64. Chosen as a starting point: measured, not guessed,
 * in benchmarks/README.md.
 */
export const SPATIAL_CELL_SIZE = 64;

// Path waypoints in grid cells (col, row). Enemies will walk from the first
// point to the last. The first point is just off-screen (col -1) so enemies
// walk in from the edge instead of popping into existence on the map.
export const PATH_CELLS: ReadonlyArray<[number, number]> = [
  [-1, 3],
  [6, 3],
  [6, 13],
  [13, 13],
  [13, 4],
  [20, 4],
  [20, 14],
  [27, 14],
  [27, 8],
  [30, 8],
];

/** Converts a grid cell to the world-space point at its centre. */
export function cellCenter(col: number, row: number): Point {
  return { x: col * CELL_SIZE + CELL_SIZE / 2, y: row * CELL_SIZE + CELL_SIZE / 2 };
}

export const PATH_WAYPOINTS: ReadonlyArray<Point> = PATH_CELLS.map(([c, r]) => cellCenter(c, r));

/** The base sits on the final waypoint. */
export const BASE_POSITION: Point = PATH_WAYPOINTS[PATH_WAYPOINTS.length - 1];
export const BASE_RADIUS = 34;

export const BASE_MAX_HEALTH = 20;

// Durations (seconds of game time) for purely visual feedback.
export const HIT_FLASH_TIME = 0.08;
export const MUZZLE_FLASH_TIME = 0.07;
export const BASE_HIT_FLASH_TIME = 0.4;
export const DEATH_BURST_TIME = 0.35;

// ---------------------------------------------------------------------------
// Economy and waves
// ---------------------------------------------------------------------------
export const STARTING_CREDITS = 150;
export const TOTAL_WAVES = 50;
/** Countdown before wave 1 (more time to build the first defence). */
export const FIRST_BUILD_TIME = 15;
/** Countdown between later waves. */
export const BUILD_TIME = 10;

export function waveCompletionCredits(wave: number): number {
  return 20 + 4 * wave;
}
export function waveCompletionScore(wave: number): number {
  return 100 * wave;
}

// ---------------------------------------------------------------------------
// Enemies
// ---------------------------------------------------------------------------
// One table, one row per type. Systems read from here; nothing else hard-codes
// enemy numbers. Speeds are world units per second (a cell is 40 units).
export interface EnemyStats {
  maxHealth: number;
  speed: number;
  radius: number;
  baseDamage: number;
  /** Credits on kill. */
  reward: number;
  /** Score on kill. */
  scoreValue: number;
  /** Base gap in seconds before this enemy spawns within a wave. */
  spawnGap: number;
  color: string;
}

export const ENEMY_STATS: Record<EnemyType, EnemyStats> = {
  scout:  { maxHealth: 40,  speed: 85,  radius: 9,  baseDamage: 1, reward: 3,  scoreValue: 10, spawnGap: 0.7, color: '#c6f36b' },
  grunt:  { maxHealth: 90,  speed: 60,  radius: 12, baseDamage: 2, reward: 4,  scoreValue: 20, spawnGap: 0.9, color: '#ffa94d' },
  tank:   { maxHealth: 320, speed: 38,  radius: 17, baseDamage: 5, reward: 10, scoreValue: 60, spawnGap: 1.6, color: '#b388ff' },
  runner: { maxHealth: 55,  speed: 140, radius: 10, baseDamage: 1, reward: 4,  scoreValue: 15, spawnGap: 0.5, color: '#ff5d8f' },
};

// ---------------------------------------------------------------------------
// Towers
// ---------------------------------------------------------------------------
export interface TowerConfig {
  name: string;
  description: string;
  cost: number;
  color: string;
  // Level-1 stats; upgrades scale these (see towerStatsAt in towerSystem).
  range: number;
  damage: number;
  /** Seconds between shots. */
  fireInterval: number;
  /** World units per second; 0 means the attack is instant (Tesla). */
  projectileSpeed: number;
  /** Cannon only: area damage radius around the impact point. */
  splashRadius: number;
  /** Tesla only: how many enemies one shot can hit in total. */
  chainCount: number;
  /** Tesla only: max jump distance from one enemy to the next. */
  chainRange: number;
}

export const TOWER_TYPES: Record<TowerType, TowerConfig> = {
  pulse: {
    name: 'Pulse',
    description: 'Cheap and fast. Single target.',
    cost: 50,
    color: '#3de0ff',
    range: 115,
    damage: 14,
    fireInterval: 0.4,
    projectileSpeed: 520,
    splashRadius: 0,
    chainCount: 0,
    chainRange: 0,
  },
  cannon: {
    name: 'Cannon',
    description: 'Slow, heavy shells. Splash damage.',
    cost: 100,
    color: '#ffb547',
    range: 135,
    damage: 40,
    fireInterval: 1.6,
    projectileSpeed: 300,
    splashRadius: 50,
    chainCount: 0,
    chainRange: 0,
  },
  tesla: {
    name: 'Tesla',
    description: 'Instant lightning that chains between enemies.',
    cost: 125,
    color: '#c58cff',
    range: 105,
    damage: 22,
    fireInterval: 1.0,
    projectileSpeed: 0,
    splashRadius: 0,
    chainCount: 3,
    chainRange: 85,
  },
};

export const TOWER_ORDER: TowerType[] = ['pulse', 'cannon', 'tesla'];

export const MAX_TOWER_LEVEL = 3;
/** Per level above 1. Upgrades improve several stats, with simple rules. */
export const UPGRADE_DAMAGE_FACTOR = 1.5; // x1.5 damage per level
export const UPGRADE_RANGE_FACTOR = 1.12; // +12% range per level
export const UPGRADE_INTERVAL_FACTOR = 0.88; // 12% faster firing per level
/** Each Tesla upgrade adds one more chain jump. */
export const UPGRADE_EXTRA_CHAINS = 1;
/** Cost to go from `level` to `level + 1`. */
export function upgradeCost(type: TowerType, level: number): number {
  return Math.round(TOWER_TYPES[type].cost * 0.75 * level);
}
/** Selling refunds this share of everything spent on the tower. */
export const SELL_REFUND_RATIO = 0.7;
/** Tesla damage multiplier per jump (each jump hits weaker). */
/** All Milestone 8 optimizations on: the normal game. */
export const ALL_OPTIMIZATIONS = { enemyIndex: true, spatialGrid: true } as const;
/** Naive baseline: every optimization off. */
export const NO_OPTIMIZATIONS = { enemyIndex: false, spatialGrid: false } as const;

export const TESLA_FALLOFF = 0.8;

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------
// High-DPI screens can have devicePixelRatio 3+, which means 9x the pixels to
// fill. Capping at 2 keeps text/shapes crisp while bounding the fill cost.
export const MAX_DEVICE_PIXEL_RATIO = 2;

export const COLORS = {
  letterbox: '#05070f',
  background: '#0b1224',
  gridLine: 'rgba(120, 150, 255, 0.06)',
  pathEdge: '#2b3a66',
  pathFill: '#18223f',
  pathCenter: 'rgba(120, 170, 255, 0.18)',
  spawn: '#ff5d73',
  base: '#3de0ff',
  baseCore: '#e6fbff',
  debugText: 'rgba(200, 215, 255, 0.7)',
  enemyOutline: 'rgba(5, 8, 20, 0.85)',
  healthBarBack: 'rgba(0, 0, 0, 0.6)',
  healthBarHigh: '#5dff9b',
  healthBarMid: '#ffd166',
  healthBarLow: '#ff5d5d',
  hitFlash: '#ffffff',
  baseDamaged: '#ff5d5d',
  validPlacement: 'rgba(93, 255, 155, 0.25)',
  invalidPlacement: 'rgba(255, 93, 93, 0.3)',
  rangeFill: 'rgba(120, 200, 255, 0.08)',
  rangeStroke: 'rgba(120, 200, 255, 0.5)',
  selection: '#ffffff',
  towerBase: '#1b2547',
  bolt: '#e3c8ff',
  explosion: '#ffb547',
} as const;
