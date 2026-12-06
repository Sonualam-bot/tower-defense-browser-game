// Balance regression tests. The simulation is deterministic, so these bot
// results are exact and repeatable. If a tuning change breaks one of these,
// the game's difficulty has shifted. Re-run `npm run balance` to see the
// full per-wave reports.

import { describe, expect, it } from 'vitest';
import { BASE_MAX_HEALTH, TOTAL_WAVES } from '../config';
import { CANNON_HEAVY_BOT, SINGLE_TYPE_BOTS, STRONG_BOT, WEAK_BOT, formatReport, playGame } from './bot';

// Vitest exposes environment variables on import.meta.env.
const PRINT = import.meta.env.BALANCE_REPORT === '1';

describe('game balance (deterministic bot players)', () => {
  it('(a) a good mixed strategy wins, but takes damage: beatable and challenging', () => {
    const report = playGame(STRONG_BOT);
    if (PRINT) console.log(formatReport(report));
    expect(report.won).toBe(true);
    expect(report.wave).toBe(TOTAL_WAVES);
    expect(report.baseHealth).toBeLessThan(BASE_MAX_HEALTH);
  }, 60_000);

  it('(b) a weak strategy (Pulse spam, no upgrades) loses in the middle-late game', () => {
    const report = playGame(WEAK_BOT);
    if (PRINT) console.log(formatReport(report));
    expect(report.won).toBe(false);
    expect(report.wave).toBeGreaterThanOrEqual(20);
    expect(report.wave).toBeLessThanOrEqual(45);
  }, 60_000);

  it('(c) no single tower type is enough on its own', () => {
    for (const bot of SINGLE_TYPE_BOTS) {
      const report = playGame(bot);
      if (PRINT) console.log(formatReport(report));
      expect(report.won, bot.name).toBe(false);
    }
  }, 120_000);

  it('the best strategy found (skill ceiling) wins', () => {
    const report = playGame(CANNON_HEAVY_BOT);
    if (PRINT) console.log(formatReport(report));
    expect(report.won).toBe(true);
  }, 60_000);
});
