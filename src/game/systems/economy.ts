// Economy: every change to credits and score goes through here, so there is
// exactly one place to look when checking "where does money come from?".

import { waveCompletionCredits, waveCompletionScore } from '../config';
import type { Enemy, GameState } from '../types';

/** Call exactly once per kill (damageEnemy returns true only on the kill). */
export function awardKill(state: GameState, enemy: Enemy): void {
  state.credits += enemy.reward;
  state.score += enemy.scoreValue;
}

export function awardWaveBonus(state: GameState, wave: number): void {
  state.credits += waveCompletionCredits(wave);
  state.score += waveCompletionScore(wave);
}
