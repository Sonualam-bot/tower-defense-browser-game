// Frame-time statistics.
//
// Definitions (as in the project plan):
//   - P95 frame time: 95% of frames took this long or less
//   - frames > 33 ms %: count(frame > 33 ms) / total frames x 100
//     (33 ms is one frame at 30 FPS: anything slower is a visible stutter)

export const SLOW_FRAME_MS = 33;

export interface Summary {
  count: number;
  avg: number;
  p50: number;
  p95: number;
  max: number;
  /** Percentage of values above SLOW_FRAME_MS. */
  over33Pct: number;
}

/** Nearest-rank percentile of an already sorted array. */
function percentile(sorted: Float64Array, p: number): number {
  if (sorted.length === 0) return 0;
  const rank = Math.ceil((p / 100) * sorted.length);
  return sorted[Math.min(sorted.length, Math.max(1, rank)) - 1];
}

/** Summarises the first `count` values. Pure: the input is not modified. */
export function summarize(values: ArrayLike<number>, count = values.length): Summary {
  const sorted = new Float64Array(count);
  let sum = 0;
  let slow = 0;
  for (let i = 0; i < count; i++) {
    sorted[i] = values[i];
    sum += values[i];
    if (values[i] > SLOW_FRAME_MS) slow++;
  }
  sorted.sort();
  return {
    count,
    avg: count ? sum / count : 0,
    p50: percentile(sorted, 50),
    p95: percentile(sorted, 95),
    max: count ? sorted[count - 1] : 0,
    over33Pct: count ? (slow / count) * 100 : 0,
  };
}

/** One frame's measurements, reported by the game loop. */
export interface FrameSample {
  /** Time since the previous frame started (what FPS is based on). */
  intervalMs: number;
  /** Time spent in simulation updates this frame. */
  updateMs: number;
  /** Time spent drawing this frame. */
  renderMs: number;
  /** Fixed simulation steps run this frame. */
  steps: number;
}

/**
 * Keeps the most recent frames in fixed-size ring buffers for the live
 * readout. Preallocated typed arrays: recording a frame allocates nothing,
 * so the measuring itself does not create garbage to collect.
 */
export class FrameRing {
  private readonly size: number;
  readonly interval: Float64Array;
  readonly update: Float64Array;
  readonly render: Float64Array;
  readonly steps: Float64Array;
  private next = 0;
  private filled = 0;

  constructor(size = 240) {
    this.size = size;
    this.interval = new Float64Array(size);
    this.update = new Float64Array(size);
    this.render = new Float64Array(size);
    this.steps = new Float64Array(size);
  }

  push(sample: FrameSample): void {
    this.interval[this.next] = sample.intervalMs;
    this.update[this.next] = sample.updateMs;
    this.render[this.next] = sample.renderMs;
    this.steps[this.next] = sample.steps;
    this.next = (this.next + 1) % this.size;
    this.filled = Math.min(this.filled + 1, this.size);
  }

  /** Number of valid samples (at most `size`). The order does not matter for statistics. */
  get count(): number {
    return this.filled;
  }
}
