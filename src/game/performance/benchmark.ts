// Benchmark runner: load scenario -> warm up -> record -> repeat.
//
// Follows the plan's measurement protocol:
//   - same seeded scenario every run (identical starting state)
//   - warm-up before measuring (JIT compilation, caches, first GC)
//   - fixed measurement interval
//   - several repetitions; report the median run
// It is driven by the game loop: onFrame() is called once per frame.

import type { OptimizationFlags, StressSettings } from '../types';
import type { EnvironmentInfo } from './environment';
import { summarize, type FrameSample, type Summary } from './metrics';

export interface BenchmarkConfig extends StressSettings {
  /** Which Milestone 8 optimizations are on for every run. */
  optimizations: OptimizationFlags;
  warmupSeconds: number;
  durationSeconds: number;
  repetitions: number;
  /** Free-text label, e.g. "baseline" or "spatial grid". */
  label: string;
}

export interface BenchmarkResult {
  label: string;
  run: number;
  scenario: StressSettings;
  optimizations: OptimizationFlags;
  /** Entity counts actually present at the end of the run. */
  measuredCounts: { enemies: number; towers: number; projectiles: number };
  frames: number;
  avgFps: number;
  frame: Summary;
  update: Summary;
  render: Summary;
  /** Game seconds simulated per real second (1 = keeping up). */
  simSpeed: number;
  heapStartMb: number | null;
  heapEndMb: number | null;
  warmupSeconds: number;
  durationSeconds: number;
  timestamp: string;
  environment: EnvironmentInfo;
}

export type BenchmarkPhase = 'idle' | 'warmup' | 'recording' | 'done';

export interface BenchmarkStatus {
  phase: BenchmarkPhase;
  run: number;
  runs: number;
  secondsLeft: number;
}

/** What the runner needs from the engine. */
export interface BenchmarkHost {
  loadScenario(settings: StressSettings, optimizations: OptimizationFlags): void;
  simTime(): number;
  counts(): { enemies: number; towers: number; projectiles: number };
  heapMb(): number | null;
  environment(): EnvironmentInfo;
}

/** Enough room for 60 s at 240 Hz; allocated once per run, never per frame. */
const MAX_FRAMES = 20_000;

export class BenchmarkRunner {
  private readonly host: BenchmarkHost;
  private config: BenchmarkConfig | null = null;
  private phase: BenchmarkPhase = 'idle';
  private run = 0;
  private phaseEndsAt = 0;
  private recordStart = 0;
  private simTimeStart = 0;
  private heapStart: number | null = null;

  private interval = new Float64Array(0);
  private update = new Float64Array(0);
  private render = new Float64Array(0);
  private frames = 0;

  readonly results: BenchmarkResult[] = [];

  constructor(host: BenchmarkHost) {
    this.host = host;
  }

  start(config: BenchmarkConfig): void {
    this.config = config;
    this.run = 0;
    this.startRun(performance.now());
  }

  stop(): void {
    this.phase = 'idle';
    this.config = null;
  }

  isActive(): boolean {
    return this.phase === 'warmup' || this.phase === 'recording';
  }

  status(now = performance.now()): BenchmarkStatus {
    return {
      phase: this.phase,
      run: this.run,
      runs: this.config?.repetitions ?? 0,
      secondsLeft: this.isActive() ? Math.max(0, Math.ceil((this.phaseEndsAt - now) / 1000)) : 0,
    };
  }

  clearResults(): void {
    this.results.length = 0;
  }

  /** Called by the engine after every frame. */
  onFrame(sample: FrameSample, now: number): void {
    if (!this.config) return;

    if (this.phase === 'warmup' && now >= this.phaseEndsAt) {
      this.phase = 'recording';
      this.phaseEndsAt = now + this.config.durationSeconds * 1000;
      this.recordStart = now;
      this.simTimeStart = this.host.simTime();
      this.heapStart = this.host.heapMb();
      this.frames = 0;
      return; // start counting from the next full frame
    }

    if (this.phase === 'recording') {
      if (this.frames < MAX_FRAMES) {
        this.interval[this.frames] = sample.intervalMs;
        this.update[this.frames] = sample.updateMs;
        this.render[this.frames] = sample.renderMs;
        this.frames++;
      }
      if (now >= this.phaseEndsAt) this.finishRun(now);
    }
  }

  private startRun(now: number): void {
    const config = this.config!;
    this.run++;
    this.host.loadScenario(config, config.optimizations); // fresh, identical state for every run
    this.interval = new Float64Array(MAX_FRAMES);
    this.update = new Float64Array(MAX_FRAMES);
    this.render = new Float64Array(MAX_FRAMES);
    this.frames = 0;
    this.phase = 'warmup';
    this.phaseEndsAt = now + config.warmupSeconds * 1000;
  }

  private finishRun(now: number): void {
    const config = this.config!;
    const elapsedSeconds = (now - this.recordStart) / 1000;
    this.results.push({
      label: config.label,
      run: this.run,
      scenario: { enemies: config.enemies, towers: config.towers, projectiles: config.projectiles, seed: config.seed },
      optimizations: { ...config.optimizations },
      measuredCounts: this.host.counts(),
      frames: this.frames,
      avgFps: this.frames / elapsedSeconds,
      frame: summarize(this.interval, this.frames),
      update: summarize(this.update, this.frames),
      render: summarize(this.render, this.frames),
      simSpeed: (this.host.simTime() - this.simTimeStart) / elapsedSeconds,
      heapStartMb: this.heapStart,
      heapEndMb: this.host.heapMb(),
      warmupSeconds: config.warmupSeconds,
      durationSeconds: config.durationSeconds,
      timestamp: new Date().toISOString(),
      environment: this.host.environment(),
    });

    if (this.run < config.repetitions) {
      this.startRun(now);
    } else {
      this.phase = 'done';
    }
  }
}

/** Short name for a set of optimization flags, e.g. "none", "index+grid". */
export function optimizationName(opt: OptimizationFlags): string {
  const on = [opt.enemyIndex && 'index', opt.spatialGrid && 'grid'].filter(Boolean);
  return on.length ? on.join('+') : 'none';
}

/** The run with the median average FPS (the plan: report medians). */
export function medianRun(results: BenchmarkResult[]): BenchmarkResult | null {
  if (results.length === 0) return null;
  const sorted = [...results].sort((a, b) => a.avgFps - b.avgFps);
  return sorted[Math.floor((sorted.length - 1) / 2)];
}

/** One markdown table row in the NUMBERS.md "stress test progression" format. */
export function toMarkdownRow(r: BenchmarkResult): string {
  const c = r.measuredCounts;
  const interactive = r.frame.over33Pct < 5 ? 'Yes' : 'Degraded';
  return `| ${c.enemies} | ${c.towers} | ${c.projectiles} | ${r.avgFps.toFixed(1)} | ${r.frame.p95.toFixed(1)} | ${r.frame.over33Pct.toFixed(1)} | ${interactive} |`;
}
