// All tunable constants live here so balance/map changes never require
// hunting through game logic.

import type { EnemyType, Point } from './types';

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

// Path waypoints in grid cells (col, row). Enemies will walk from the first
// point to the last. The first point is just off-screen (col -1) so enemies
// walk in from the edge instead of popping into existence on the map.
const PATH_CELLS: ReadonlyArray<[number, number]> = [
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
  scout:  { maxHealth: 40,  speed: 85,  radius: 9,  baseDamage: 1, reward: 5,  scoreValue: 10, spawnGap: 0.7, color: '#c6f36b' },
  grunt:  { maxHealth: 90,  speed: 60,  radius: 12, baseDamage: 2, reward: 8,  scoreValue: 20, spawnGap: 0.9, color: '#ffa94d' },
  tank:   { maxHealth: 320, speed: 38,  radius: 17, baseDamage: 5, reward: 20, scoreValue: 60, spawnGap: 1.6, color: '#b388ff' },
  runner: { maxHealth: 55,  speed: 140, radius: 10, baseDamage: 1, reward: 7,  scoreValue: 15, spawnGap: 0.5, color: '#ff5d8f' },
};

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
  healthBarLow: '#ff5d5d',
} as const;
