// The game engine: plain TypeScript, no React.
//
// Responsibilities:
//   - owns the game state (the single source of truth for the simulation)
//   - owns the one game loop
//   - owns the canvas sizing and hands drawing to the renderer
//   - translates input into world coordinates
//   - publishes small, infrequent HUD snapshots for React
//
// React creates one engine when the canvas mounts and calls dispose() when it
// unmounts. Nothing else is needed to manage its lifecycle.

import { MAX_DEVICE_PIXEL_RATIO, TOTAL_WAVES } from './config';
import { createLoop, type GameLoop } from './loop';
import { computeViewport, renderFrame, screenToWorld, type Viewport } from './rendering/renderer';
import { createInitialState } from './state';
import { awardKill } from './systems/economy';
import { damageEnemy, findEnemyAt, moveEnemies, removeInactiveEnemies } from './systems/enemySystem';
import { isGameOver, startNextWave, updateWaves } from './systems/waveSystem';
import type { GamePhase, GameState } from './types';

/**
 * The few values React needs. Plain numbers/strings copied out of the engine.
 * Only primitives, so "did anything change?" is a simple field comparison.
 */
export interface HudSnapshot {
  phase: GamePhase;
  wave: number;
  totalWaves: number;
  waveLabel: string | null;
  /** Whole seconds left in the build countdown (0 outside build phase). */
  buildSecondsLeft: number;
  baseHealth: number;
  maxBaseHealth: number;
  credits: number;
  score: number;
  enemyCount: number;
}

function snapshotsEqual(a: HudSnapshot, b: HudSnapshot): boolean {
  for (const key of Object.keys(a) as (keyof HudSnapshot)[]) {
    if (a[key] !== b[key]) return false;
  }
  return true;
}

/** React re-renders at most this often, however fast the game runs. */
const HUD_INTERVAL_MS = 100;

// TEMPORARY (until Milestone 4): clicking an enemy damages it, so death and
// kill rewards can be tested before towers exist.
const DEBUG_CLICK_DAMAGE = 30;

export class GameEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly loop: GameLoop;
  private readonly onHudUpdate: (snapshot: HudSnapshot) => void;
  private state: GameState;
  private viewport: Viewport;

  // Simple FPS counter: count rendered frames over a half-second window.
  private fps = 0;
  private fpsFrameCount = 0;
  private fpsWindowStart = performance.now();

  private lastHud: HudSnapshot | null = null;
  private lastHudTime = 0;

  constructor(canvas: HTMLCanvasElement, onHudUpdate: (snapshot: HudSnapshot) => void) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context is not available');

    this.canvas = canvas;
    this.ctx = ctx;
    this.onHudUpdate = onHudUpdate;
    this.state = createInitialState();
    this.viewport = computeViewport(canvas.clientWidth || 1, canvas.clientHeight || 1, 1);
    this.loop = createLoop(
      (dt) => this.update(dt),
      (alpha) => {
        this.countFrame(); // count only loop frames, not resize redraws
        this.render(alpha);
        this.publishHud();
      },
    );
  }

  start(): void {
    this.loop.start();
    this.publishHud(true);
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
    this.render(1);
  }

  // ---- Commands from the UI ------------------------------------------------
  // React never edits game state directly; it calls these methods. Each one
  // validates the request against the current state.

  /** "Start next wave now" button. Ignored unless we are in the build phase. */
  startNextWave(): void {
    if (startNextWave(this.state)) this.publishHud(true);
  }

  /** Pointer input, in CSS pixels relative to the canvas's top-left corner. */
  handlePointerDown(cssX: number, cssY: number): void {
    if (isGameOver(this.state)) return;
    const world = screenToWorld(this.viewport, cssX, cssY);
    const enemy = findEnemyAt(this.state, world.x, world.y);
    if (enemy && damageEnemy(enemy, DEBUG_CLICK_DAMAGE)) {
      awardKill(this.state, enemy);
    }
  }

  // -------------------------------------------------------------------------

  /** Advances the simulation by exactly one fixed step. Order matters. */
  private update(dt: number): void {
    // Victory/defeat freezes the simulation; rendering continues.
    if (isGameOver(this.state)) return;

    this.state.time += dt;
    moveEnemies(this.state, dt); // may leak enemies into the base
    removeInactiveEnemies(this.state); // drop this step's deaths/leaks...
    updateWaves(this.state, dt); // ...so the wave system sees an accurate count
  }

  private render(alpha: number): void {
    renderFrame(this.ctx, this.viewport, this.state, alpha, { fps: this.fps });
  }

  /**
   * Sends React a snapshot at most every HUD_INTERVAL_MS, and only if a value
   * actually changed. This keeps React work at a few renders per second at
   * most, no matter how many entities are moving.
   */
  private publishHud(force = false): void {
    const now = performance.now();
    if (!force && now - this.lastHudTime < HUD_INTERVAL_MS) return;
    this.lastHudTime = now;

    const s = this.state;
    const next: HudSnapshot = {
      phase: s.phase,
      wave: s.wave,
      totalWaves: TOTAL_WAVES,
      waveLabel: s.currentWave?.label ?? null,
      buildSecondsLeft: s.phase === 'build' ? Math.ceil(s.buildTimer) : 0,
      baseHealth: s.baseHealth,
      maxBaseHealth: s.maxBaseHealth,
      credits: s.credits,
      score: s.score,
      enemyCount: s.enemies.length,
    };
    if (!force && this.lastHud && snapshotsEqual(this.lastHud, next)) return;
    this.lastHud = next;
    this.onHudUpdate(next);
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
