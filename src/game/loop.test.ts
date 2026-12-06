import { describe, expect, it } from 'vitest';
import { MAX_STEPS_PER_FRAME, SIM_STEP_MS, consumeFrameTime } from './loop';

/** Feeds a sequence of frame durations through the accumulator; returns total steps. */
function simulate(frameMs: number, frames: number): number {
  let acc = 0;
  let total = 0;
  for (let i = 0; i < frames; i++) {
    const r = consumeFrameTime(acc, frameMs);
    acc = r.accumulatorMs;
    total += r.steps;
  }
  return total;
}

describe('consumeFrameTime (fixed timestep accumulator)', () => {
  it('runs one step for one exact step of time', () => {
    expect(consumeFrameTime(0, SIM_STEP_MS).steps).toBe(1);
  });

  it('carries leftover time to the next frame instead of losing it', () => {
    const r = consumeFrameTime(0, SIM_STEP_MS * 1.5);
    expect(r.steps).toBe(1);
    expect(r.accumulatorMs).toBeCloseTo(SIM_STEP_MS * 0.5);
  });

  it('simulates the same amount of game time at 60 Hz, 144 Hz and 30 Hz', () => {
    // 10 seconds of real time on three different displays.
    const at60 = simulate(1000 / 60, 600);
    const at144 = simulate(1000 / 144, 1440);
    const at30 = simulate(1000 / 30, 300);
    // 10 s * 60 steps/s = 600 steps (allow +-1 for floating-point rounding)
    for (const steps of [at60, at144, at30]) {
      expect(Math.abs(steps - 600)).toBeLessThanOrEqual(1);
    }
  });

  it('ignores negative frame times', () => {
    expect(consumeFrameTime(0, -5)).toEqual({ steps: 0, accumulatorMs: 0 });
  });

  it('does not try to catch up after a long tab stall', () => {
    // 10 seconds frozen: we must NOT run 600 updates in one frame.
    const r = consumeFrameTime(0, 10_000);
    expect(r.steps).toBeLessThanOrEqual(MAX_STEPS_PER_FRAME);
    expect(r.accumulatorMs).toBeLessThan(SIM_STEP_MS);
  });
});

describe('consumeFrameTime with a time scale (speed / pause)', () => {
  it('runs 2x and 3x as many fixed steps at 2x and 3x speed', () => {
    let acc = 0;
    let steps2 = 0;
    let steps3 = 0;
    let acc3 = 0;
    for (let i = 0; i < 60; i++) {
      const r2 = consumeFrameTime(acc, 1000 / 60, 2);
      acc = r2.accumulatorMs;
      steps2 += r2.steps;
      const r3 = consumeFrameTime(acc3, 1000 / 60, 3);
      acc3 = r3.accumulatorMs;
      steps3 += r3.steps;
    }
    expect(Math.abs(steps2 - 120)).toBeLessThanOrEqual(1);
    expect(Math.abs(steps3 - 180)).toBeLessThanOrEqual(1);
  });

  it('pausing (scale 0) runs no steps and freezes the leftover time', () => {
    const r = consumeFrameTime(5, 1000 / 60, 0);
    expect(r).toEqual({ steps: 0, accumulatorMs: 5 });
  });

  it('3x speed is still refresh-rate independent', () => {
    const run = (hz: number) => {
      let acc = 0;
      let total = 0;
      for (let i = 0; i < hz * 10; i++) {
        const r = consumeFrameTime(acc, 1000 / hz, 3);
        acc = r.accumulatorMs;
        total += r.steps;
      }
      return total;
    };
    for (const steps of [run(30), run(60), run(144)]) {
      expect(Math.abs(steps - 1800)).toBeLessThanOrEqual(1);
    }
  });

  it('clamps the real frame time before scaling (a stall at 3x is still bounded)', () => {
    const r = consumeFrameTime(0, 10_000, 3);
    expect(r.steps).toBeLessThanOrEqual(MAX_STEPS_PER_FRAME);
  });
});
