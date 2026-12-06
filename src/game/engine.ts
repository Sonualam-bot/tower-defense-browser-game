// The game engine: plain TypeScript, no React.
//
// Responsibilities:
//   - owns the game state (the single source of truth for the simulation)
//   - owns the one game loop
//   - owns the canvas sizing and hands drawing to the renderer
//
// React creates one engine when the canvas mounts and calls dispose() when it
// unmounts. Nothing else is needed to manage its lifecycle.

import { MAX_DEVICE_PIXEL_RATIO } from './config';
import { createLoop, type GameLoop } from './loop';
import { computeViewport, renderFrame, type Viewport } from './rendering/renderer';
import { createInitialState } from './state';
import type { GameState } from './types';

export class GameEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly loop: GameLoop;
  private state: GameState;
  private viewport: Viewport;

  // Simple FPS counter: count rendered frames over a half-second window.
  private fps = 0;
  private fpsFrameCount = 0;
  private fpsWindowStart = performance.now();

  constructor(canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context is not available');

    this.canvas = canvas;
    this.ctx = ctx;
    this.state = createInitialState();
    this.viewport = computeViewport(canvas.clientWidth || 1, canvas.clientHeight || 1, 1);
    this.loop = createLoop(
      (dt) => this.update(dt),
      () => {
        this.countFrame(); // count only loop frames, not resize redraws
        this.render();
      },
    );
  }

  start(): void {
    this.loop.start();
  }

  /** Stops the loop. After this the engine schedules no more work. */
  dispose(): void {
    this.loop.stop();
  }

  isRunning(): boolean {
    return this.loop.isRunning();
  }

  /**
   * Called whenever the canvas's container changes size.
   *
   * A canvas has two sizes:
   *   - its CSS size (how big it looks on the page), set by layout
   *   - its backing-store size (canvas.width/height, the real pixel buffer)
   * For crisp output on high-DPI screens the backing store must be
   * CSS size x devicePixelRatio. Otherwise the browser upscales a blurry image.
   */
  resize(cssWidth: number, cssHeight: number, devicePixelRatio: number): void {
    const dpr = Math.min(devicePixelRatio, MAX_DEVICE_PIXEL_RATIO);
    const width = Math.max(1, Math.round(cssWidth * dpr));
    const height = Math.max(1, Math.round(cssHeight * dpr));

    // Setting canvas.width clears the canvas, even to the same value, so only
    // touch it when the size actually changed.
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    this.viewport = computeViewport(cssWidth, cssHeight, dpr);

    // Redraw immediately. ResizeObserver callbacks run after this frame's
    // rAF callback but before paint, so without this the cleared canvas would
    // flash blank for one frame while resizing.
    this.render();
  }

  // -------------------------------------------------------------------------

  /** Advances the simulation by exactly one fixed step. */
  private update(dt: number): void {
    this.state.time += dt;
    // Milestone 2+: moveEnemies(state, dt), fireTowers(state, dt), ...
  }

  private render(): void {
    renderFrame(this.ctx, this.viewport, this.state, { fps: this.fps });
  }

  private countFrame(): void {
    this.fpsFrameCount++;
    const now = performance.now();
    const elapsed = now - this.fpsWindowStart;
    if (elapsed >= 500) {
      this.fps = Math.round((this.fpsFrameCount * 1000) / elapsed);
      this.fpsFrameCount = 0;
      this.fpsWindowStart = now;
    }
  }
}
