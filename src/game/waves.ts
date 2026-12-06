// Wave definitions: pure data, generated once from a few formulas.
//
// A wave is just a list of "wait N seconds, then spawn enemy X" entries
// (see SpawnEntry). The wave system walks that list with a timer. All
// difficulty tuning happens here, in one place, and is unit-testable without
// running the game.

import { ENEMY_STATS, TOTAL_WAVES } from './config';
import type { EnemyType, SpawnEntry, WaveDefinition } from './types';

type Mix = Record<EnemyType, number>;

/** Order used when interleaving types inside a wave. */
const TYPE_ORDER: EnemyType[] = ['scout', 'grunt', 'runner', 'tank'];

/**
 * Themed waves break up the pattern so every wave is not simply a larger
 * copy of the previous one:
 *   - waves 5, 15, 25...  "Rush":  many runners, tighter spacing
 *   - waves 7, 17, 27...  "Swarm": 50% more enemies, packed densely
 *   - waves 10, 20, 30... "Heavy": many tanks
 */
function waveTheme(wave: number): 'rush' | 'swarm' | 'heavy' | null {
  if (wave % 10 === 5) return 'rush';
  if (wave % 10 === 7) return 'swarm';
  if (wave % 10 === 0) return 'heavy';
  return null;
}

/**
 * Share of each enemy type (0..1). Types are introduced gradually:
 * grunts from wave 3, runners from wave 5, tanks from wave 8. Their share
 * grows with the wave number; scouts fill whatever is left.
 */
function waveMix(wave: number, theme: ReturnType<typeof waveTheme>): Mix {
  const grunt = wave >= 3 ? Math.min(0.35, 0.1 + 0.015 * wave) : 0;
  let runner = wave >= 5 ? Math.min(0.25, 0.05 + 0.01 * wave) : 0;
  let tank = wave >= 8 ? Math.min(0.25, 0.03 + 0.006 * wave) : 0;

  if (theme === 'rush') runner += 0.2;
  if (theme === 'heavy') tank += 0.25;

  const scout = Math.max(0, 1 - grunt - runner - tank);
  return { scout, grunt, runner, tank };
}

/** Turns shares into whole-number counts that add up exactly to `total`. */
function mixToCounts(mix: Mix, total: number): Mix {
  const counts: Mix = { scout: 0, grunt: 0, runner: 0, tank: 0 };
  let assigned = 0;
  for (const type of ['grunt', 'runner', 'tank'] as const) {
    counts[type] = Math.round(mix[type] * total);
    assigned += counts[type];
  }
  counts.scout = Math.max(0, total - assigned); // scouts absorb rounding
  return counts;
}

/**
 * Interleaves the counts round-robin (scout, grunt, runner, tank, scout, ...)
 * so a wave is a mix, not "all scouts, then all tanks".
 */
function interleave(counts: Mix): EnemyType[] {
  const remaining = { ...counts };
  const order: EnemyType[] = [];
  let left = remaining.scout + remaining.grunt + remaining.runner + remaining.tank;
  while (left > 0) {
    for (const type of TYPE_ORDER) {
      if (remaining[type] > 0) {
        order.push(type);
        remaining[type]--;
        left--;
      }
    }
  }
  return order;
}

export function buildWave(wave: number): WaveDefinition {
  const theme = waveTheme(wave);

  // Plan formulas: more enemies and more health every wave.
  let total = 6 + Math.floor(2.5 * (wave - 1));
  if (theme === 'swarm') total = Math.round(total * 1.35);
  const healthMultiplier = 1 + 0.1 * (wave - 1) + 0.018 * (wave - 1) ** 2;

  // Spawns get closer together over time (down to 55% of the base gap).
  let gapScale = Math.max(0.55, 1 - 0.009 * (wave - 1));
  if (theme === 'rush') gapScale *= 0.8;
  if (theme === 'swarm') gapScale *= 0.75;

  const types = interleave(mixToCounts(waveMix(wave, theme), total));
  const spawns: SpawnEntry[] = types.map((type, i) => ({
    type,
    // The first enemy appears shortly after the wave starts.
    delay: i === 0 ? 0.5 : ENEMY_STATS[type].spawnGap * gapScale,
  }));

  const label =
    wave === TOTAL_WAVES ? 'Final assault' : theme ? theme[0].toUpperCase() + theme.slice(1) : null;

  return { number: wave, healthMultiplier, label, spawns };
}

/** All waves, built once at startup. WAVES[0] is wave 1. */
export const WAVES: ReadonlyArray<WaveDefinition> = Array.from({ length: TOTAL_WAVES }, (_, i) =>
  buildWave(i + 1),
);
