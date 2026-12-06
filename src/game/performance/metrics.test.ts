import { describe, expect, it } from 'vitest';
import { FrameRing, summarize } from './metrics';
import { createRng, nextRandom } from './rng';

describe('summarize (frame statistics)', () => {
  it('computes average, nearest-rank P95, max and % of frames over 33 ms', () => {
    // 100 frames: 1..100 ms
    const values = Array.from({ length: 100 }, (_, i) => i + 1);
    const s = summarize(values);
    expect(s.count).toBe(100);
    expect(s.avg).toBeCloseTo(50.5);
    expect(s.p50).toBe(50);
    expect(s.p95).toBe(95); // 95% of frames are <= 95 ms
    expect(s.max).toBe(100);
    expect(s.over33Pct).toBe(67); // 34..100 -> 67 frames
  });

  it('a steady 60 FPS run has P95 ~16.7 ms and no slow frames', () => {
    const s = summarize(new Array(600).fill(1000 / 60));
    expect(s.p95).toBeCloseTo(16.67, 1);
    expect(s.over33Pct).toBe(0);
  });

  it('one long stall barely moves the average but shows up in max and over33', () => {
    const values = new Array(99).fill(16.7);
    values.push(500);
    const s = summarize(values);
    expect(s.avg).toBeLessThan(22);
    expect(s.p95).toBeCloseTo(16.7);
    expect(s.max).toBe(500);
    expect(s.over33Pct).toBe(1);
  });

  it('handles empty input and only reads `count` values', () => {
    expect(summarize([]).avg).toBe(0);
    expect(summarize([10, 20, 999], 2).max).toBe(20);
  });
});

describe('FrameRing', () => {
  it('keeps only the most recent N frames', () => {
    const ring = new FrameRing(3);
    for (let i = 1; i <= 5; i++) ring.push({ intervalMs: i, updateMs: 0, renderMs: 0, steps: 1 });
    expect(ring.count).toBe(3);
    expect([...ring.interval].sort()).toEqual([3, 4, 5]);
  });
});

describe('seeded rng', () => {
  it('same seed gives the same sequence; different seeds differ', () => {
    const a = createRng(42);
    const b = createRng(42);
    const c = createRng(43);
    const seqA = [nextRandom(a), nextRandom(a), nextRandom(a)];
    expect([nextRandom(b), nextRandom(b), nextRandom(b)]).toEqual(seqA);
    expect(nextRandom(c)).not.toBe(seqA[0]);
    for (const v of seqA) expect(v >= 0 && v < 1).toBe(true);
  });
});
