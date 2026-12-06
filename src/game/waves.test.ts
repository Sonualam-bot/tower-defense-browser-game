import { describe, expect, it } from 'vitest';
import { TOTAL_WAVES } from './config';
import { WAVES, buildWave } from './waves';
import type { EnemyType } from './types';

function count(wave: number, type: EnemyType): number {
  return WAVES[wave - 1].spawns.filter((s) => s.type === type).length;
}

describe('wave definitions', () => {
  it('defines exactly 50 waves, numbered 1..50, none empty', () => {
    expect(WAVES).toHaveLength(TOTAL_WAVES);
    WAVES.forEach((w, i) => {
      expect(w.number).toBe(i + 1);
      expect(w.spawns.length).toBeGreaterThan(0);
    });
  });

  it('follows the count formula and a growing health curve on a normal wave', () => {
    const w = buildWave(12); // not a themed wave
    expect(w.label).toBeNull();
    expect(w.spawns).toHaveLength(6 + Math.floor(2.5 * 11));
    // Health grows faster than linearly (tuned with the balance bots).
    expect(buildWave(1).healthMultiplier).toBe(1);
    const gains = [11, 21, 31, 41].map((n) => buildWave(n + 1).healthMultiplier - buildWave(n).healthMultiplier);
    for (let i = 1; i < gains.length; i++) expect(gains[i]).toBeGreaterThan(gains[i - 1]);
  });

  it('introduces enemy types gradually', () => {
    expect(count(1, 'grunt') + count(1, 'runner') + count(1, 'tank')).toBe(0);
    expect(count(3, 'grunt')).toBeGreaterThan(0);
    expect(count(4, 'runner')).toBe(0);
    expect(count(6, 'runner')).toBeGreaterThan(0);
    expect(count(7, 'tank')).toBe(0);
    expect(count(9, 'tank')).toBeGreaterThan(0);
  });

  it('has themed waves that differ from their neighbours', () => {
    expect(WAVES[14].label).toBe('Rush');
    expect(count(15, 'runner')).toBeGreaterThan(count(14, 'runner') * 2);

    expect(WAVES[16].label).toBe('Swarm');
    expect(WAVES[16].spawns.length).toBeGreaterThan(WAVES[17].spawns.length);

    expect(WAVES[19].label).toBe('Heavy');
    expect(count(20, 'tank')).toBeGreaterThan(count(19, 'tank') * 2);

    expect(WAVES[49].label).toBe('Final assault');
  });

  it('gets harder: wave 50 has more enemies and health than wave 1', () => {
    expect(WAVES[49].spawns.length).toBeGreaterThan(WAVES[0].spawns.length * 10);
    expect(WAVES[49].healthMultiplier).toBeGreaterThan(6);
  });

  it('has positive spawn delays', () => {
    for (const w of WAVES) for (const s of w.spawns) expect(s.delay).toBeGreaterThan(0);
  });
});
