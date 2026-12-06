// The single central game loop.
//
// Design: "fixed timestep with an accumulator".
//   - The browser calls us once per display refresh (60 Hz, 144 Hz, ...).
//   - We add the real elapsed time to an "accumulator".
//   - While the accumulator holds at least one fixed step (1/60 s), we run one
//     simulation update and subtract that step.
//   - Then we render once.
// Result: the simulation always advances in identical 1/60 s chunks, so game
// behaviour does not depend on the monitor's refresh rate or on frame jitter.

/** Length of one simulation step in milliseconds (60 updates per second). */
export const SIM_STEP_MS = 1000 / 60;
/** The same step in seconds, which is what game systems use for movement maths. */
export const SIM_STEP_SECONDS = SIM_STEP_MS / 1000;

/**
 * A single frame can never contribute more than this much time. If the tab
 * was in the background for 10 seconds, we do NOT try to simulate 10 seconds
 * at once when it comes back. The game simply resumes.
 */
export const MAX_FRAME_MS = 100;

/**
 * Safety cap on simulation steps per rendered frame. Prevents the "spiral of
 * death": if updates are slow, running more of them to catch up makes the next
 * frame even slower, and so on. Excess time is dropped instead.
 */
export const MAX_STEPS_PER_FRAME = 10;

export interface FrameTimeResult {
  /** How many fixed simulation steps to run this frame. */
  steps: number;
  /** Leftover time (< one step) carried into the next frame. */
  accumulatorMs: number;
}

/**
 * Pure function holding the accumulator maths. Kept separate from
 * requestAnimationFrame so it can be unit-tested without a browser.
 *
 * @param timeScale game seconds per real second: 1, 2 or 3 for game speed,
 *                  0 while paused. Faster speed means MORE fixed steps per
 *                  frame, never bigger steps, so the simulation behaves the
 *                  same at every speed.
 */
export function consumeFrameTime(accumulatorMs: number, frameMs: number, timeScale = 1): FrameTimeResult {
  // Clamp the REAL frame time first: negative deltas can happen (rAF
  // timestamp slightly earlier than our start time) and huge deltas happen
  // after tab stalls. Then scale it into game time.
  const clampedFrameMs = Math.min(Math.max(frameMs, 0), MAX_FRAME_MS);

  let accumulated = accumulatorMs + clampedFrameMs * timeScale;
  let steps = Math.floor(accumulated / SIM_STEP_MS);
  accumulated -= steps * SIM_STEP_MS;

  if (steps > MAX_STEPS_PER_FRAME) {
    steps = MAX_STEPS_PER_FRAME; // drop the backlog rather than spiral
  }

  return { steps, accumulatorMs: accumulated };
}

/** Per-frame timing, reported after every frame (used by the benchmark tools). */
export interface FrameTiming {
  intervalMs: number;
  updateMs: number;
  renderMs: number;
  steps: number;
}

export interface GameLoop {
  start(): void;
  stop(): void;
  isRunning(): boolean;
  /** 0 = paused, 1 = normal, 2/3 = fast forward. Rendering continues regardless. */
  setTimeScale(scale: number): void;
}

/**
 * Creates the one animation loop for the whole game.
 *
 * @param update called 0..N times per frame, always with the same fixed dt
 * @param render called exactly once per animation frame, with `alpha`
 * @param onFrameTiming optional: receives how long the frame's work took
 */
export function createLoop(
  update: (dtSeconds: number) => void,
  render: (alpha: number) => void,
  onFrameTiming?: (timing: FrameTiming) => void,
): GameLoop {
  // null means "not running". Keeping the id lets stop() cancel the pending
  // frame. That is the key to never leaking a second loop.
  let frameId: number | null = null;
  let lastTime = 0;
  let accumulatorMs = 0;
  let timeScale = 1;

  function frame(now: number): void {
    const frameMs = now - lastTime;
    lastTime = now;

    const result = consumeFrameTime(accumulatorMs, frameMs, timeScale);
    accumulatorMs = result.accumulatorMs;

    const workStart = performance.now();
    for (let i = 0; i < result.steps; i++) {
      update(SIM_STEP_SECONDS);
    }
    const updateEnd = performance.now();

    // alpha (0..1) = how far we are between the last simulation step and the
    // next one. The renderer uses it to draw entities between their previous
    // and current positions. Without it, on a 144 Hz screen (60 Hz sim) about
    // half of the frames would show no movement at all, which looks like
    // stutter.
    render(accumulatorMs / SIM_STEP_MS);

    // Three performance.now() calls per frame: negligible cost. The
    // interval uses the raw (unclamped) frame time: a 500 ms stall must
    // show up as 500 ms in the statistics.
    onFrameTiming?.({
      intervalMs: frameMs,
      updateMs: updateEnd - workStart,
      renderMs: performance.now() - updateEnd,
      steps: result.steps,
    });

    // Schedule the next frame *after* this one finished.
    frameId = requestAnimationFrame(frame);
  }

  return {
    start() {
      if (frameId !== null) return; // already running: never start twice
      lastTime = performance.now();
      accumulatorMs = 0;
      frameId = requestAnimationFrame(frame);
    },
    stop() {
      if (frameId !== null) {
        cancelAnimationFrame(frameId);
        frameId = null;
      }
    },
    isRunning() {
      return frameId !== null;
    },
    setTimeScale(scale: number) {
      timeScale = scale;
    },
  };
}
