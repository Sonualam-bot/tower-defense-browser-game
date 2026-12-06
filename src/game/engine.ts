// The game engine: plain TypeScript, no React.
//
// Responsibilities:
//   - owns the game state (the single source of truth for the simulation)
//   - owns the one game loop
//   - owns the canvas sizing and hands drawing to the renderer
//   - turns input and UI commands into validated state changes
//   - publishes small, infrequent HUD snapshots for React
//
// React creates one engine when the canvas mounts and calls dispose() when it
// unmounts. Nothing else is needed to manage its lifecycle.

import { MAX_DEVICE_PIXEL_RATIO, MAX_TOWER_LEVEL, TOTAL_WAVES, TOWER_TYPES } from './config';
import { createLoop, type GameLoop } from './loop';
import { worldToCell } from './map';
import {
  computeViewport,
  renderFrame,
  screenToWorld,
  type RenderUi,
  type Viewport,
} from './rendering/renderer';
import { createInitialState } from './state';
import { stepSimulation } from './simulation';
import {
  checkPlacement,
  findTowerById,
  nextUpgradeCost,
  placeTower,
  sellTower,
  sellValue,
  towerAtCell,
  upgradeTower,
  type PlacementResult,
} from './systems/towerSystem';
import { isGameOver, startNextWave } from './systems/waveSystem';
import type { EnemyType, GamePhase, GameState, Point, TowerType } from './types';
import { WAVES } from './waves';

/** What the upgrade panel shows about the selected tower. */
export interface SelectedTowerInfo {
  id: number;
  type: TowerType;
  name: string;
  level: number;
  maxLevel: number;
  damage: number;
  range: number;
  /** Shots per second. */
  fireRate: number;
  splashRadius: number;
  chainCount: number;
  /** null at max level. */
  upgradeCost: number | null;
  sellValue: number;
}

export type GameSpeed = 1 | 2 | 3;

/** Preview of the upcoming wave, so the player can plan builds. */
export interface WavePreview {
  number: number;
  label: string | null;
  counts: Record<EnemyType, number>;
}

/** The values React needs, copied out of the engine. */
export interface HudSnapshot {
  phase: GamePhase;
  paused: boolean;
  speed: GameSpeed;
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
  /** Tower type currently being placed, if any. */
  placingType: TowerType | null;
  selected: SelectedTowerInfo | null;
  /** Short feedback message for the player (e.g. "Can't build on the path"). */
  notice: string | null;
  /** The next wave to come (null after the last one has started). */
  nextWave: WavePreview | null;
}

/** React re-renders at most this often, however fast the game runs. */
const HUD_INTERVAL_MS = 100;
const NOTICE_DURATION_MS = 1800;

const PLACEMENT_MESSAGES: Record<Exclude<PlacementResult, { ok: true }>['reason'], string> = {
  outside: 'Towers must be placed on the battlefield.',
  path: "Can't build on the path.",
  occupied: 'That cell already has a tower.',
  credits: 'Not enough credits.',
};

export class GameEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly loop: GameLoop;
  private readonly onHudUpdate: (snapshot: HudSnapshot) => void;
  private state: GameState;
  private viewport: Viewport;

  // Interaction state: what the player is doing right now. It affects input
  // and drawing but is NOT part of the simulation, so it lives outside GameState.
  private placingType: TowerType | null = null;
  private hoverWorld: Point | null = null;
  private selectedTowerId: number | null = null;
  private notice: string | null = null;
  private noticeUntil = 0;

  // Time controls. Like interaction state, these belong to the engine, not
  // the simulation: the simulation only ever sees fixed dt steps.
  private paused = false;
  private speed: GameSpeed = 1;

  // Simple FPS counter: count rendered frames over a half-second window.
  private fps = 0;
  private fpsFrameCount = 0;
  private fpsWindowStart = performance.now();

  private lastHudJson = '';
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

  isGameOver(): boolean {
    return isGameOver(this.state);
  }

  togglePause(): void {
    if (isGameOver(this.state)) return;
    this.paused = !this.paused;
    this.applyTimeScale();
    this.publishHud(true);
  }

  setSpeed(speed: GameSpeed): void {
    this.speed = speed;
    this.applyTimeScale();
    this.publishHud(true);
  }

  /** Keyboard shortcut: 1x -> 2x -> 3x -> 1x. */
  cycleSpeed(): void {
    this.setSpeed(this.speed === 3 ? 1 : ((this.speed + 1) as GameSpeed));
  }

  /**
   * Starts a brand-new game. All simulation state lives in one object built
   * by createInitialState(), so replacing that object resets everything:
   * enemies, towers, projectiles, credits, waves, ids. The loop itself keeps
   * running untouched, so restart can never create a second loop.
   */
  restart(): void {
    this.state = createInitialState();
    this.placingType = null;
    this.selectedTowerId = null;
    this.notice = null;
    this.paused = false;
    this.speed = 1;
    this.applyTimeScale();
    this.publishHud(true);
  }

  /** "Start next wave now" button. Ignored unless we are in the build phase. */
  startNextWave(): void {
    if (startNextWave(this.state)) this.publishHud(true);
  }

  /** Shop button: enter placement mode for a type (clicking it again cancels). */
  togglePlacement(type: TowerType): void {
    if (isGameOver(this.state)) return;
    if (this.placingType === type) {
      this.placingType = null;
    } else if (this.state.credits < TOWER_TYPES[type].cost) {
      this.showNotice(PLACEMENT_MESSAGES.credits);
    } else {
      this.placingType = type;
      this.selectedTowerId = null;
    }
    this.publishHud(true);
  }

  /**
   * Escape / right-click / the shop's Cancel button. Backs out one level:
   * if placing, stop placing; otherwise, clear the tower selection.
   */
  cancelAction(): void {
    if (this.placingType) this.placingType = null;
    else this.selectedTowerId = null;
    this.publishHud(true);
  }

  upgradeSelected(): void {
    if (this.selectedTowerId === null || isGameOver(this.state)) return;
    const result = upgradeTower(this.state, this.selectedTowerId);
    if (!result.ok && result.reason === 'credits') this.showNotice('Not enough credits to upgrade.');
    this.publishHud(true);
  }

  sellSelected(): void {
    if (this.selectedTowerId === null || isGameOver(this.state)) return;
    const refund = sellTower(this.state, this.selectedTowerId);
    this.selectedTowerId = null;
    this.showNotice(`Tower sold for ${refund} credits.`);
    this.publishHud(true);
  }

  // ---- Pointer input (CSS pixels relative to the canvas) -------------------

  handlePointerMove(cssX: number, cssY: number): void {
    this.hoverWorld = screenToWorld(this.viewport, cssX, cssY);
  }

  handlePointerLeave(): void {
    this.hoverWorld = null;
  }

  handlePointerDown(cssX: number, cssY: number): void {
    if (isGameOver(this.state)) return;
    const world = screenToWorld(this.viewport, cssX, cssY);
    this.hoverWorld = world;
    const { col, row } = worldToCell(world.x, world.y);

    const existing = towerAtCell(this.state, col, row);

    if (this.placingType && existing) {
      // Clicking a tower while placing means "I changed my mind, show me this
      // one": leave placement mode and select it (e.g. to upgrade it).
      this.placingType = null;
      this.selectedTowerId = existing.id;
    } else if (this.placingType) {
      const result = placeTower(this.state, this.placingType, col, row);
      if (result.ok) {
        this.placingType = null; // one placement per shop click
      } else {
        this.showNotice(PLACEMENT_MESSAGES[result.reason]);
      }
    } else {
      // Not placing: clicking a tower selects it; clicking anywhere else deselects.
      this.selectedTowerId = existing?.id ?? null;
    }
    this.publishHud(true);
  }

  // -------------------------------------------------------------------------

  /** Advances the simulation by exactly one fixed step (see simulation.ts). */
  private update(dt: number): void {
    stepSimulation(this.state, dt);
  }

  /** Pause is simply "game time runs at speed 0". */
  private applyTimeScale(): void {
    this.loop.setTimeScale(this.paused ? 0 : this.speed);
  }

  private render(alpha: number): void {
    renderFrame(this.ctx, this.viewport, this.state, alpha, this.buildRenderUi(), { fps: this.fps });
  }

  private buildRenderUi(): RenderUi {
    let ghost: RenderUi['ghost'] = null;
    if (this.placingType && this.hoverWorld) {
      const { col, row } = worldToCell(this.hoverWorld.x, this.hoverWorld.y);
      ghost = {
        type: this.placingType,
        col,
        row,
        valid: checkPlacement(this.state, this.placingType, col, row).ok,
      };
    }
    let hoveredTowerId: number | null = null;
    if (!this.placingType && this.hoverWorld) {
      const { col, row } = worldToCell(this.hoverWorld.x, this.hoverWorld.y);
      hoveredTowerId = towerAtCell(this.state, col, row)?.id ?? null;
    }
    return { ghost, selectedTowerId: this.selectedTowerId, hoveredTowerId };
  }

  private showNotice(text: string): void {
    this.notice = text;
    this.noticeUntil = performance.now() + NOTICE_DURATION_MS;
  }

  private nextWavePreview(): WavePreview | null {
    const next = WAVES[this.state.wave]; // WAVES[0] is wave 1, so this is wave + 1
    if (!next) return null;
    const counts: Record<EnemyType, number> = { scout: 0, grunt: 0, runner: 0, tank: 0 };
    for (const spawn of next.spawns) counts[spawn.type]++;
    return { number: next.number, label: next.label, counts };
  }

  private selectedInfo(): SelectedTowerInfo | null {
    if (this.selectedTowerId === null) return null;
    const tower = findTowerById(this.state, this.selectedTowerId);
    if (!tower) return null;
    return {
      id: tower.id,
      type: tower.type,
      name: TOWER_TYPES[tower.type].name,
      level: tower.level,
      maxLevel: MAX_TOWER_LEVEL,
      damage: Math.round(tower.stats.damage),
      range: Math.round(tower.stats.range),
      fireRate: Math.round((1 / tower.stats.fireInterval) * 100) / 100,
      splashRadius: Math.round(tower.stats.splashRadius),
      chainCount: tower.stats.chainCount,
      upgradeCost: nextUpgradeCost(tower),
      sellValue: sellValue(tower),
    };
  }

  /**
   * Sends React a snapshot at most every HUD_INTERVAL_MS, and only if
   * something actually changed. The snapshot is small, so comparing its JSON
   * text is a simple, reliable "did anything change?" check.
   */
  private publishHud(force = false): void {
    const now = performance.now();
    if (!force && now - this.lastHudTime < HUD_INTERVAL_MS) return;
    this.lastHudTime = now;

    if (this.notice && now > this.noticeUntil) this.notice = null;

    const s = this.state;
    const next: HudSnapshot = {
      phase: s.phase,
      paused: this.paused,
      speed: this.speed,
      wave: s.wave,
      totalWaves: TOTAL_WAVES,
      waveLabel: s.currentWave?.label ?? null,
      buildSecondsLeft: s.phase === 'build' ? Math.ceil(s.buildTimer) : 0,
      baseHealth: s.baseHealth,
      maxBaseHealth: s.maxBaseHealth,
      credits: s.credits,
      score: s.score,
      enemyCount: s.enemies.length,
      placingType: this.placingType,
      selected: this.selectedInfo(),
      notice: this.notice,
      nextWave: this.nextWavePreview(),
    };
    const json = JSON.stringify(next);
    if (!force && json === this.lastHudJson) return;
    this.lastHudJson = json;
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
