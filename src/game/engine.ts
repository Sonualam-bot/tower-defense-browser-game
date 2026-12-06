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

import { MAX_DEVICE_PIXEL_RATIO } from './config';
import { createLoop, type GameLoop } from './loop';
import { computeViewport, renderFrame, screenToWorld, type Viewport } from './rendering/renderer';
import { createInitialState } from './state';
import {
  damageEnemy,
  findEnemyAt,
  moveEnemies,
  removeInactiveEnemies,
  spawnEnemy,
} from './systems/enemySystem';
import type { EnemyType, GameState } from './types';

/** The few numbers React needs. Plain values, copied out of the engine. */
export interface HudSnapshot {
  baseHealth: number;
  maxBaseHealth: number;
  enemyCount: number;
}

/** React re-renders at most this often, however fast the game runs. */
const HUD_INTERVAL_MS = 100;

// TEMPORARY (Milestone 2 only): no waves yet, so spawn a repeating demo
// sequence. Milestone 3 replaces this with the wave system.
const DEMO_SPAWN_ORDER: EnemyType[] = ['scout', 'grunt', 'runner', 'tank'];
const DEMO_SPAWN_INTERVAL = 1.5; // seconds of simulation time
// TEMPORARY (Milestone 2 only): clicking an enemy damages it, so death can be
// tested before towers exist (Milestone 4).
const DEBUG_CLICK_DAMAGE = 30;

export class GameEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly loop: GameLoop;
  private readonly onHudUpdate: (snapshot: HudSnapshot) => void;
  private state: GameState;
  private viewport: Viewport;

  private demoSpawnTimer = 0;
  private demoSpawnIndex = 0;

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

  /** Pointer input, in CSS pixels relative to the canvas's top-left corner. */
  handlePointerDown(cssX: number, cssY: number): void {
    const world = screenToWorld(this.viewport, cssX, cssY);
    const enemy = findEnemyAt(this.state, world.x, world.y);
    if (enemy) damageEnemy(enemy, DEBUG_CLICK_DAMAGE);
  }

  // -------------------------------------------------------------------------

  /** Advances the simulation by exactly one fixed step. Order matters. */
  private update(dt: number): void {
    this.state.time += dt;
    this.runDemoSpawner(dt);
    moveEnemies(this.state, dt);
    removeInactiveEnemies(this.state); // always last: clean up this step's deaths/leaks
  }

  private runDemoSpawner(dt: number): void {
    if (this.state.baseHealth <= 0) return; // base destroyed, so stop the demo
    this.demoSpawnTimer -= dt;
    if (this.demoSpawnTimer <= 0) {
      spawnEnemy(this.state, DEMO_SPAWN_ORDER[this.demoSpawnIndex % DEMO_SPAWN_ORDER.length]);
      this.demoSpawnIndex++;
      this.demoSpawnTimer += DEMO_SPAWN_INTERVAL;
    }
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

    const next: HudSnapshot = {
      baseHealth: this.state.baseHealth,
      maxBaseHealth: this.state.maxBaseHealth,
      enemyCount: this.state.enemies.length,
    };
    const prev = this.lastHud;
    if (
      !force &&
      prev &&
      prev.baseHealth === next.baseHealth &&
      prev.maxBaseHealth === next.maxBaseHealth &&
      prev.enemyCount === next.enemyCount
    ) {
      return;
    }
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
