// A scripted "bot player" for balance testing.
//
// The simulation has no randomness, so a bot playing a fixed strategy gives
// exactly the same result every run. That turns "is the game balanced?" from
// a feeling into a repeatable measurement:
//   - a STRONG bot (good placement, mixed towers, upgrades) should win, but
//     take damage on the way: the game is beatable and still challenging
//   - a WEAK bot (Pulse only, no upgrades) should lose in the middle waves:
//     strategy matters
//
// The bot uses the same placement/upgrade functions and the same
// stepSimulation as the real game. It has no special powers.

import { GRID_COLS, GRID_ROWS, PATH_WAYPOINTS, TOWER_TYPES, upgradeCost } from '../config';
import { SIM_STEP_SECONDS } from '../loop';
import { isBlockedCell } from '../map';
import { stepSimulation } from '../simulation';
import { createInitialState } from '../state';
import { placeTower, towerAtCell, upgradeTower } from '../systems/towerSystem';
import type { GameState, OptimizationFlags, TowerType } from '../types';

export interface BotStrategy {
  name: string;
  /** Repeating build order. 'upgrade' upgrades the lowest-level tower. */
  buildOrder: Array<TowerType | 'upgrade'>;
}

export const STRONG_BOT: BotStrategy = {
  name: 'strong (mixed towers + upgrades)',
  buildOrder: ['pulse', 'cannon', 'pulse', 'tesla', 'upgrade', 'upgrade', 'upgrade'],
};

export const WEAK_BOT: BotStrategy = {
  name: 'weak (Pulse only, no upgrades)',
  buildOrder: ['pulse'],
};

/** The best strategy found while tuning: the game's skill ceiling. */
export const CANNON_HEAVY_BOT: BotStrategy = {
  name: 'cannon-heavy mix + upgrades',
  buildOrder: ['pulse', 'cannon', 'cannon', 'upgrade', 'upgrade'],
};

/** One tower type only (with upgrades): should never be enough. */
export const SINGLE_TYPE_BOTS: BotStrategy[] = [
  { name: 'Pulse only + upgrades', buildOrder: ['pulse', 'upgrade'] },
  { name: 'Cannon only + upgrades', buildOrder: ['cannon', 'upgrade'] },
  { name: 'Tesla only + upgrades', buildOrder: ['tesla', 'upgrade'] },
];

export interface WaveRecord {
  wave: number;
  baseHealth: number;
  credits: number;
  towers: number;
  averageLevel: number;
}

export interface GameReport {
  strategy: string;
  won: boolean;
  /** Last wave reached (the one lost on, if defeated). */
  wave: number;
  baseHealth: number;
  score: number;
  towers: number;
  waves: WaveRecord[];
}

// ---------------------------------------------------------------------------
// Placement: score every buildable cell by how much path it covers.
// ---------------------------------------------------------------------------

/** Points every 10 units along the on-screen part of the path. */
function samplePath(): Array<{ x: number; y: number }> {
  const points: Array<{ x: number; y: number }> = [];
  for (let i = 1; i < PATH_WAYPOINTS.length; i++) {
    const a = PATH_WAYPOINTS[i - 1];
    const b = PATH_WAYPOINTS[i];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    for (let d = 0; d < length; d += 10) {
      const x = a.x + ((b.x - a.x) * d) / length;
      if (x >= 0) points.push({ x, y: a.y + ((b.y - a.y) * d) / length });
    }
  }
  return points;
}

/** Buildable cells ordered from most to least path covered within `range`. */
function rankCells(range: number): Array<{ col: number; row: number }> {
  const path = samplePath();
  const cells: Array<{ col: number; row: number; score: number }> = [];
  for (let row = 0; row < GRID_ROWS; row++) {
    for (let col = 0; col < GRID_COLS; col++) {
      if (isBlockedCell(col, row)) continue;
      const x = col * 40 + 20;
      const y = row * 40 + 20;
      let score = 0;
      for (const p of path) if ((p.x - x) ** 2 + (p.y - y) ** 2 <= range * range) score++;
      // Tie-break towards the spawn: enemies get hit earlier in their walk.
      cells.push({ col, row, score: score - col * 0.01 });
    }
  }
  return cells.sort((a, b) => b.score - a.score);
}

const RANKED: Record<TowerType, Array<{ col: number; row: number }>> = {
  pulse: rankCells(TOWER_TYPES.pulse.range),
  cannon: rankCells(TOWER_TYPES.cannon.range),
  tesla: rankCells(TOWER_TYPES.tesla.range),
};

// ---------------------------------------------------------------------------

/** Tries the next item of the build order; returns true if it spent money. */
function tryNextAction(state: GameState, action: TowerType | 'upgrade'): boolean | 'skip' {
  if (action === 'upgrade') {
    let lowest = null;
    for (const t of state.towers) {
      if (t.level < 3 && (!lowest || t.level < lowest.level)) lowest = t;
    }
    if (!lowest) return 'skip'; // nothing left to upgrade
    if (state.credits < upgradeCost(lowest.type, lowest.level)) return false;
    return upgradeTower(state, lowest.id).ok;
  }
  if (state.credits < TOWER_TYPES[action].cost) return false;
  const cell = RANKED[action].find((c) => !towerAtCell(state, c.col, c.row));
  if (!cell) return 'skip'; // map full
  return placeTower(state, action, cell.col, cell.row).ok;
}

/** Plays one complete game with the given strategy and reports what happened. */
export function playGame(strategy: BotStrategy, opt?: OptimizationFlags): GameReport {
  const state = createInitialState(opt);
  const waves: WaveRecord[] = [];
  let orderIndex = 0;
  let lastRecordedWave = 0;

  const maxSteps = 60 * 60 * 120; // 2 hours of game time: far more than needed
  for (let step = 0; step < maxSteps; step++) {
    // Think twice per second, like a player glancing at the shop.
    if (step % 30 === 0) {
      // Spend as long as the next build-order item is affordable.
      for (let guard = 0; guard < 20; guard++) {
        const result = tryNextAction(state, strategy.buildOrder[orderIndex % strategy.buildOrder.length]);
        if (result === false) break; // can't afford: save up
        orderIndex++;
      }
    }

    stepSimulation(state, SIM_STEP_SECONDS);

    // Record a line each time a wave is cleared (we're back in build phase).
    if (state.phase !== 'wave' && state.wave > lastRecordedWave) {
      lastRecordedWave = state.wave;
      waves.push({
        wave: state.wave,
        baseHealth: state.baseHealth,
        credits: state.credits,
        towers: state.towers.length,
        averageLevel: state.towers.reduce((sum, t) => sum + t.level, 0) / Math.max(1, state.towers.length),
      });
    }
    if (state.phase === 'victory' || state.phase === 'defeat') break;
  }

  return {
    strategy: strategy.name,
    won: state.phase === 'victory',
    wave: state.wave,
    baseHealth: state.baseHealth,
    score: state.score,
    towers: state.towers.length,
    waves,
  };
}

/** Compact text table for printing a report. */
export function formatReport(report: GameReport, every = 5): string {
  const lines = [
    `${report.strategy}: ${report.won ? 'WON' : `LOST on wave ${report.wave}`}, base ${report.baseHealth}, score ${report.score}, towers ${report.towers}`,
    '  wave | base | credits | towers | avg lvl',
  ];
  for (const w of report.waves) {
    if (w.wave % every === 0 || w.wave === report.waves.length) {
      lines.push(
        `  ${String(w.wave).padStart(4)} | ${String(w.baseHealth).padStart(4)} | ${String(w.credits).padStart(7)} | ${String(w.towers).padStart(6)} | ${w.averageLevel.toFixed(2)}`,
      );
    }
  }
  return lines.join('\n');
}
