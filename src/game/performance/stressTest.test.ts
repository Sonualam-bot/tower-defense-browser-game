import { describe, expect, it } from 'vitest';
import { SIM_STEP_SECONDS } from '../loop';
import { isBlockedCell } from '../map';
import { stepSimulation } from '../simulation';
import { createStressState } from './stressTest';

const settings = { enemies: 300, towers: 30, projectiles: 120, seed: 7 };

describe('stress scenario', () => {
  it('creates exactly the requested entity counts', () => {
    const state = createStressState(settings);
    expect(state.enemies).toHaveLength(300);
    expect(state.towers).toHaveLength(30);
    expect(state.projectiles).toHaveLength(120);
  });

  it('is deterministic: same seed, same layout; different seed, different layout', () => {
    const a = createStressState(settings);
    const b = createStressState(settings);
    const c = createStressState({ ...settings, seed: 8 });
    const layout = (s: typeof a) => s.enemies.map((e) => `${e.type}@${e.x.toFixed(2)},${e.y.toFixed(2)}`).join('|');
    expect(layout(b)).toBe(layout(a));
    expect(layout(c)).not.toBe(layout(a));
    expect(b.towers.map((t) => `${t.col},${t.row}`)).toEqual(a.towers.map((t) => `${t.col},${t.row}`));
  });

  it('places towers on distinct buildable cells', () => {
    const state = createStressState(settings);
    const keys = new Set(state.towers.map((t) => `${t.col},${t.row}`));
    expect(keys.size).toBe(30);
    for (const t of state.towers) expect(isBlockedCell(t.col, t.row)).toBe(false);
  });

  it('holds the counts steady while the real simulation runs (enemies loop, projectiles top up)', () => {
    const state = createStressState(settings);
    for (let i = 0; i < 60 * 30; i++) stepSimulation(state, SIM_STEP_SECONDS); // 30 s: enemies loop the path
    expect(state.enemies).toHaveLength(300);
    // At least P: the top-up guarantees the floor, real tower shots add on top.
    expect(state.projectiles.length).toBeGreaterThanOrEqual(120);
    expect(state.projectiles.length).toBeLessThan(120 + 30); // at most ~one shot per tower
    expect(state.baseHealth).toBe(state.maxBaseHealth); // nothing leaks
    expect(state.phase).toBe('wave'); // never ends
    // Towers really fired: enemies took damage.
    expect(state.enemies.some((e) => e.health < e.maxHealth)).toBe(true);
  });

  it('two runs of the same scenario stay identical step for step', () => {
    const a = createStressState(settings);
    const b = createStressState(settings);
    for (let i = 0; i < 300; i++) {
      stepSimulation(a, SIM_STEP_SECONDS);
      stepSimulation(b, SIM_STEP_SECONDS);
    }
    expect(b.enemies.map((e) => e.health)).toEqual(a.enemies.map((e) => e.health));
    expect(b.projectiles.map((p) => p.x)).toEqual(a.projectiles.map((p) => p.x));
  });
});
