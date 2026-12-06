import { describe, expect, it } from 'vitest';
import { BenchmarkRunner, medianRun, toMarkdownRow, type BenchmarkConfig, type BenchmarkHost } from './benchmark';
import type { EnvironmentInfo } from './environment';

const env = { browser: 'test' } as EnvironmentInfo;
const config: BenchmarkConfig = {
  enemies: 100, towers: 10, projectiles: 20, seed: 1,
  warmupSeconds: 1, durationSeconds: 2, repetitions: 3, label: 'baseline',
  optimizations: { enemyIndex: false, spatialGrid: false },
};

/** Fake engine: counts scenario loads; sim time advances at `simRate` x real time. */
function fakeHost(simRate = 1) {
  let loads = 0;
  let simTime = 0;
  const host: BenchmarkHost = {
    loadScenario: () => { loads++; },
    simTime: () => simTime,
    counts: () => ({ enemies: 100, towers: 10, projectiles: 20 }),
    heapMb: () => null,
    environment: () => env,
  };
  return { host, loads: () => loads, advanceSim: (s: number) => { simTime += s * simRate; } };
}

/** Feeds frames of a fixed duration until the runner is done (or a frame limit). */
function drive(runner: BenchmarkRunner, fake: ReturnType<typeof fakeHost>, frameMs: number, startAt: number) {
  let now = startAt;
  for (let i = 0; i < 100_000 && runner.isActive(); i++) {
    now += frameMs;
    fake.advanceSim(frameMs / 1000);
    runner.onFrame({ intervalMs: frameMs, updateMs: frameMs * 0.25, renderMs: frameMs * 0.5, steps: 1 }, now);
  }
}

describe('BenchmarkRunner', () => {
  it('reloads the scenario for every repetition and records only after warm-up', () => {
    const fake = fakeHost();
    const runner = new BenchmarkRunner(fake.host);
    runner.start(config); // uses performance.now() as the start time
    drive(runner, fake, 1000 / 60, performance.now());

    expect(fake.loads()).toBe(3);
    expect(runner.results).toHaveLength(3);
    expect(runner.status().phase).toBe('done');
    for (const r of runner.results) {
      // 2 s of recording at 60 FPS (warm-up frames excluded)
      expect(r.frames).toBeGreaterThanOrEqual(118);
      expect(r.frames).toBeLessThanOrEqual(121);
      expect(r.avgFps).toBeCloseTo(60, 0);
      expect(r.frame.p95).toBeCloseTo(16.67, 1);
      expect(r.frame.over33Pct).toBe(0);
      expect(r.update.avg).toBeCloseTo(16.67 * 0.25, 1);
      expect(r.simSpeed).toBeCloseTo(1, 1);
      expect(r.label).toBe('baseline');
    }
  });

  it('reports slow frames and a simulation that falls behind', () => {
    const fake = fakeHost(0.5); // sim only advances half as fast as real time
    const runner = new BenchmarkRunner(fake.host);
    runner.start({ ...config, repetitions: 1 });
    drive(runner, fake, 50, performance.now()); // 20 FPS
    const r = runner.results[0];
    expect(r.avgFps).toBeCloseTo(20, 0);
    expect(r.frame.over33Pct).toBe(100);
    expect(r.simSpeed).toBeCloseTo(0.5, 1);
  });

  it('stop() ends the run without producing a result', () => {
    const fake = fakeHost();
    const runner = new BenchmarkRunner(fake.host);
    runner.start(config);
    runner.stop();
    expect(runner.isActive()).toBe(false);
    expect(runner.results).toHaveLength(0);
  });

  it('medianRun picks the middle run by FPS; toMarkdownRow formats a NUMBERS.md row', () => {
    const base = { measuredCounts: { enemies: 5000, towers: 100, projectiles: 1000 }, frame: { p95: 40.04, over33Pct: 12.5 } };
    const runs = [50, 30, 40].map((fps) => ({ ...base, avgFps: fps }) as never);
    expect(medianRun(runs)!.avgFps).toBe(40);
    expect(medianRun([])).toBeNull();
    expect(toMarkdownRow(medianRun(runs)!)).toBe('| 5000 | 100 | 1000 | 40.0 | 40.0 | 12.5 | Degraded |');
  });
});
