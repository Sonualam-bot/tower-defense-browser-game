// Canvas drawing. The renderer only *reads* game state; it never changes it.

import {
  BASE_HIT_FLASH_TIME,
  BASE_POSITION,
  BASE_RADIUS,
  CELL_SIZE,
  COLORS,
  ENEMY_STATS,
  GRID_COLS,
  GRID_ROWS,
  MUZZLE_FLASH_TIME,
  PATH_WAYPOINTS,
  TOWER_TYPES,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../config';
import type { Effect, Enemy, GameState, Point, Projectile, Tower, TowerType } from '../types';

/**
 * How the fixed-size world maps onto the actual canvas.
 *
 * The world is always 1280x720 units. The canvas can be any size, so we
 * scale the world uniformly to fit, then centre it ("letterboxing"), so the
 * map is never stretched or cropped.
 */
export interface Viewport {
  /** Canvas size in CSS pixels. */
  cssWidth: number;
  cssHeight: number;
  /** Device pixels per CSS pixel (after capping). */
  dpr: number;
  /** CSS pixels per world unit. */
  scale: number;
  /** Where the world's top-left corner lands, in CSS pixels. */
  offsetX: number;
  offsetY: number;
}

export function computeViewport(cssWidth: number, cssHeight: number, dpr: number): Viewport {
  const scale = Math.min(cssWidth / WORLD_WIDTH, cssHeight / WORLD_HEIGHT);
  return {
    cssWidth,
    cssHeight,
    dpr,
    scale,
    offsetX: (cssWidth - WORLD_WIDTH * scale) / 2,
    offsetY: (cssHeight - WORLD_HEIGHT * scale) / 2,
  };
}

/**
 * Converts a point in canvas CSS pixels (e.g. from a mouse event) into world
 * units. This is just the viewport transform run backwards:
 *   screen = world * scale + offset   =>   world = (screen - offset) / scale
 */
export function screenToWorld(viewport: Viewport, cssX: number, cssY: number): Point {
  return {
    x: (cssX - viewport.offsetX) / viewport.scale,
    y: (cssY - viewport.offsetY) / viewport.scale,
  };
}

export interface DebugInfo {
  fps: number;
}

/**
 * Interaction state the renderer needs but the simulation does not:
 * the placement preview and the current selection. The engine fills it in.
 */
export interface RenderUi {
  ghost: { type: TowerType; col: number; row: number; valid: boolean } | null;
  selectedTowerId: number | null;
  /** Tower under the mouse (not placing): gets a faint range preview. */
  hoveredTowerId: number | null;
}

/** Draws one complete frame. Called once per animation frame by the loop. */
export function renderFrame(
  ctx: CanvasRenderingContext2D,
  viewport: Viewport,
  state: GameState,
  alpha: number,
  ui: RenderUi,
  debug: DebugInfo,
): void {
  // 1. Clear the whole backing store in raw device pixels.
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = COLORS.letterbox;
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);

  // 2. Switch to world coordinates. After this one call, every draw function
  //    can think purely in world units (0..1280, 0..720).
  //    device px = (world * scale + offset) * dpr
  const s = viewport.scale * viewport.dpr;
  ctx.setTransform(s, 0, 0, s, viewport.offsetX * viewport.dpr, viewport.offsetY * viewport.dpr);

  drawBackground(ctx);
  drawPath(ctx);
  drawSpawn(ctx);
  drawBase(ctx, state);

  // Range circles go under everything that moves, so they never hide enemies.
  const hovered = state.towers.find((t) => t.id === ui.hoveredTowerId);
  if (hovered && hovered.id !== ui.selectedTowerId) {
    ctx.globalAlpha = 0.5;
    drawRange(ctx, hovered.x, hovered.y, hovered.stats.range);
    ctx.globalAlpha = 1;
  }
  const selected = state.towers.find((t) => t.id === ui.selectedTowerId);
  if (selected) drawRange(ctx, selected.x, selected.y, selected.stats.range);

  drawTowers(ctx, state.towers, ui.selectedTowerId);
  drawEnemies(ctx, state.enemies, alpha);
  drawProjectiles(ctx, state.projectiles, alpha);
  drawEffects(ctx, state.effects);
  if (ui.ghost) drawGhost(ctx, ui.ghost);
  drawDebug(ctx, debug);
}

function drawBackground(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = COLORS.background;
  ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

  // Grid lines: one path with many segments, stroked once (cheaper than
  // stroking each line separately).
  ctx.strokeStyle = COLORS.gridLine;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let c = 0; c <= GRID_COLS; c++) {
    ctx.moveTo(c * CELL_SIZE, 0);
    ctx.lineTo(c * CELL_SIZE, WORLD_HEIGHT);
  }
  for (let r = 0; r <= GRID_ROWS; r++) {
    ctx.moveTo(0, r * CELL_SIZE);
    ctx.lineTo(WORLD_WIDTH, r * CELL_SIZE);
  }
  ctx.stroke();
}

/** Strokes the waypoint polyline. Used several times with different widths. */
function tracePath(ctx: CanvasRenderingContext2D): void {
  ctx.beginPath();
  ctx.moveTo(PATH_WAYPOINTS[0].x, PATH_WAYPOINTS[0].y);
  for (let i = 1; i < PATH_WAYPOINTS.length; i++) {
    ctx.lineTo(PATH_WAYPOINTS[i].x, PATH_WAYPOINTS[i].y);
  }
}

function drawPath(ctx: CanvasRenderingContext2D): void {
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  tracePath(ctx);

  // Same polyline stroked three times: wide dark edge, slightly narrower
  // fill, thin dashed centre line. Gives a "road" look with no images.
  ctx.strokeStyle = COLORS.pathEdge;
  ctx.lineWidth = CELL_SIZE;
  ctx.stroke();

  ctx.strokeStyle = COLORS.pathFill;
  ctx.lineWidth = CELL_SIZE - 6;
  ctx.stroke();

  ctx.strokeStyle = COLORS.pathCenter;
  ctx.lineWidth = 2;
  ctx.setLineDash([10, 12]);
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawSpawn(ctx: CanvasRenderingContext2D): void {
  // The first waypoint is off-screen; mark where the path enters the map.
  const entry = PATH_WAYPOINTS[1];
  ctx.fillStyle = COLORS.spawn;
  ctx.beginPath();
  ctx.moveTo(4, entry.y - 14);
  ctx.lineTo(22, entry.y);
  ctx.lineTo(4, entry.y + 14);
  ctx.closePath();
  ctx.fill();
}

function drawBase(ctx: CanvasRenderingContext2D, state: GameState): void {
  const { x, y } = BASE_POSITION;
  const time = state.time;

  // A gentle pulse driven by *simulation* time. When the loop's update step
  // runs, the base visibly breathes, which is a quick sanity check that the
  // loop is alive.
  const pulse = 0.5 + 0.5 * Math.sin(time * 2.5);

  ctx.strokeStyle = COLORS.base;
  ctx.globalAlpha = 0.25 + 0.35 * pulse;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(x, y, BASE_RADIUS + 6 + pulse * 6, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Hexagon body
  ctx.fillStyle = COLORS.base;
  ctx.beginPath();
  polygon(ctx, x, y, BASE_RADIUS, 6, Math.PI / 6);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = COLORS.baseCore;
  ctx.beginPath();
  ctx.arc(x, y, BASE_RADIUS * 0.4, 0, Math.PI * 2);
  ctx.fill();

  // Health ring: a full circle at full health, shrinking clockwise from the
  // top as the base takes damage. Readable without looking at the HUD.
  const fraction = state.baseHealth / state.maxBaseHealth;
  ctx.strokeStyle = healthColor(fraction);
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(x, y, BASE_RADIUS + 3, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * fraction);
  ctx.stroke();

  // Red flash when an enemy leaks.
  if (state.baseHitFlash > 0) {
    ctx.globalAlpha = state.baseHitFlash / BASE_HIT_FLASH_TIME;
    ctx.fillStyle = COLORS.baseDamaged;
    ctx.beginPath();
    polygon(ctx, x, y, BASE_RADIUS + 4, 6, Math.PI / 6);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

function healthColor(fraction: number): string {
  if (fraction > 0.6) return COLORS.healthBarHigh;
  if (fraction > 0.3) return COLORS.healthBarMid;
  return COLORS.healthBarLow;
}

function drawEnemies(ctx: CanvasRenderingContext2D, enemies: Enemy[], alpha: number): void {
  for (const enemy of enemies) {
    if (!enemy.active) continue;

    // Interpolate between the previous and current simulation positions.
    const x = enemy.prevX + (enemy.x - enemy.prevX) * alpha;
    const y = enemy.prevY + (enemy.y - enemy.prevY) * alpha;

    // Flash white for a moment when hit: instant, cheap hit feedback.
    ctx.fillStyle = enemy.hitFlash > 0 ? COLORS.hitFlash : ENEMY_STATS[enemy.type].color;
    ctx.strokeStyle = COLORS.enemyOutline;
    ctx.lineWidth = 2;
    drawEnemyShape(ctx, enemy, x, y);
    ctx.fill();
    ctx.stroke();

    if (enemy.health < enemy.maxHealth) {
      drawHealthBar(ctx, x, y - enemy.radius - 8, enemy.radius * 2, enemy.health / enemy.maxHealth);
    }
  }
}

/** Builds the outline path for an enemy; each type gets its own silhouette. */
function drawEnemyShape(ctx: CanvasRenderingContext2D, enemy: Enemy, x: number, y: number): void {
  const r = enemy.radius;
  ctx.beginPath();
  switch (enemy.type) {
    case 'scout': // small circle
      ctx.arc(x, y, r, 0, Math.PI * 2);
      break;
    case 'grunt': // square
      ctx.rect(x - r, y - r, r * 2, r * 2);
      break;
    case 'tank': // big octagon
      polygon(ctx, x, y, r, 8, Math.PI / 8);
      break;
    case 'runner': {
      // Arrow-like triangle pointing the way it is heading.
      const target = PATH_WAYPOINTS[Math.min(enemy.pathIndex, PATH_WAYPOINTS.length - 1)];
      const angle = Math.atan2(target.y - enemy.y, target.x - enemy.x);
      polygon(ctx, x, y, r * 1.2, 3, angle);
      break;
    }
  }
  ctx.closePath();
}

function polygon(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  sides: number,
  rotation: number,
): void {
  for (let i = 0; i < sides; i++) {
    const a = rotation + (Math.PI * 2 * i) / sides;
    const px = x + Math.cos(a) * radius;
    const py = y + Math.sin(a) * radius;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
}

function drawHealthBar(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  y: number,
  width: number,
  fraction: number,
): void {
  const left = centerX - width / 2;
  ctx.fillStyle = COLORS.healthBarBack;
  ctx.fillRect(left - 1, y - 1, width + 2, 5);
  ctx.fillStyle = healthColor(fraction);
  ctx.fillRect(left, y, width * fraction, 3);
}

// ---------------------------------------------------------------------------
// Towers
// ---------------------------------------------------------------------------

function drawTowers(ctx: CanvasRenderingContext2D, towers: Tower[], selectedId: number | null): void {
  for (const tower of towers) {
    drawTowerBody(ctx, tower.type, tower.x, tower.y, tower.angle);
    if (tower.muzzleFlash > 0) drawMuzzleFlash(ctx, tower);
    drawLevelPips(ctx, tower);
    if (tower.id === selectedId) {
      ctx.strokeStyle = COLORS.selection;
      ctx.lineWidth = 2;
      ctx.strokeRect(tower.x - CELL_SIZE / 2 + 1, tower.y - CELL_SIZE / 2 + 1, CELL_SIZE - 2, CELL_SIZE - 2);
    }
  }
}

/** Shared by real towers and the placement ghost. Each type has its own silhouette. */
function drawTowerBody(ctx: CanvasRenderingContext2D, type: TowerType, x: number, y: number, angle: number): void {
  const color = TOWER_TYPES[type].color;

  // Square plinth, the same for every tower.
  ctx.fillStyle = COLORS.towerBase;
  ctx.fillRect(x - 16, y - 16, 32, 32);

  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  switch (type) {
    case 'pulse': // round turret with a thin barrel
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(angle) * 17, y + Math.sin(angle) * 17);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, y, 9, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'cannon': // chunky octagon with a thick barrel
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(angle) * 18, y + Math.sin(angle) * 18);
      ctx.stroke();
      ctx.beginPath();
      polygon(ctx, x, y, 12, 8, Math.PI / 8);
      ctx.closePath();
      ctx.fill();
      break;
    case 'tesla': // diamond coil with a bright core (no barrel: attacks are instant)
      ctx.beginPath();
      polygon(ctx, x, y, 13, 4, 0);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = COLORS.bolt;
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fill();
      break;
  }
}

/** A bright dot at the barrel tip (or a glow on the Tesla coil) right after firing. */
function drawMuzzleFlash(ctx: CanvasRenderingContext2D, tower: Tower): void {
  const life = tower.muzzleFlash / MUZZLE_FLASH_TIME;
  ctx.globalAlpha = life;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  if (tower.type === 'tesla') {
    ctx.arc(tower.x, tower.y, 8, 0, Math.PI * 2);
  } else {
    const reach = tower.type === 'cannon' ? 20 : 18;
    const size = tower.type === 'cannon' ? 7 : 4.5;
    ctx.arc(tower.x + Math.cos(tower.angle) * reach, tower.y + Math.sin(tower.angle) * reach, size, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.globalAlpha = 1;
}

function drawLevelPips(ctx: CanvasRenderingContext2D, tower: Tower): void {
  ctx.fillStyle = '#ffffff';
  for (let i = 0; i < tower.level; i++) {
    ctx.fillRect(tower.x - 13 + i * 6, tower.y + 11, 4, 4);
  }
}

function drawRange(ctx: CanvasRenderingContext2D, x: number, y: number, range: number): void {
  ctx.beginPath();
  ctx.arc(x, y, range, 0, Math.PI * 2);
  ctx.fillStyle = COLORS.rangeFill;
  ctx.fill();
  ctx.strokeStyle = COLORS.rangeStroke;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function drawGhost(ctx: CanvasRenderingContext2D, ghost: NonNullable<RenderUi['ghost']>): void {
  const x = ghost.col * CELL_SIZE + CELL_SIZE / 2;
  const y = ghost.row * CELL_SIZE + CELL_SIZE / 2;
  ctx.fillStyle = ghost.valid ? COLORS.validPlacement : COLORS.invalidPlacement;
  ctx.fillRect(ghost.col * CELL_SIZE, ghost.row * CELL_SIZE, CELL_SIZE, CELL_SIZE);
  drawRange(ctx, x, y, TOWER_TYPES[ghost.type].range);
  ctx.globalAlpha = ghost.valid ? 0.75 : 0.35;
  drawTowerBody(ctx, ghost.type, x, y, -Math.PI / 2);
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------------------
// Projectiles and effects
// ---------------------------------------------------------------------------

function drawProjectiles(ctx: CanvasRenderingContext2D, projectiles: Projectile[], alpha: number): void {
  for (const p of projectiles) {
    if (!p.active) continue;
    const x = p.prevX + (p.x - p.prevX) * alpha;
    const y = p.prevY + (p.y - p.prevY) * alpha;
    ctx.fillStyle = TOWER_TYPES[p.kind].color;
    ctx.beginPath();
    ctx.arc(x, y, p.kind === 'cannon' ? 6 : 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawEffects(ctx: CanvasRenderingContext2D, effects: Effect[]): void {
  for (const e of effects) {
    const life = e.ttl / e.maxTtl; // 1 -> 0 as the effect fades
    ctx.globalAlpha = life;
    if (e.kind === 'bolt') {
      ctx.strokeStyle = COLORS.bolt;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(e.points[0].x, e.points[0].y);
      for (let i = 1; i < e.points.length; i++) ctx.lineTo(e.points[i].x, e.points[i].y);
      ctx.stroke();
    } else if (e.kind === 'explosion') {
      ctx.strokeStyle = COLORS.explosion;
      ctx.lineWidth = 3;
      ctx.beginPath();
      // The ring grows outwards to the splash radius as it fades.
      ctx.arc(e.x, e.y, e.radius * (1 - life * 0.6), 0, Math.PI * 2);
      ctx.stroke();
    } else {
      drawBurst(ctx, e, 1 - life);
    }
  }
  ctx.globalAlpha = 1;
}

const BURST_SHARDS = 6;

/**
 * Death burst: a few shards flying outward along fixed angles. Positions are
 * computed from the effect's progress, so there are no per-particle objects
 * to allocate or update: one effect = one small loop of draws.
 */
function drawBurst(ctx: CanvasRenderingContext2D, e: Extract<Effect, { kind: 'burst' }>, progress: number): void {
  ctx.fillStyle = e.color;
  const distance = e.radius + progress * 22;
  const size = 3.5 * (1 - progress) + 1;
  for (let i = 0; i < BURST_SHARDS; i++) {
    const angle = (Math.PI * 2 * i) / BURST_SHARDS + e.radius; // offset varies by enemy size
    ctx.fillRect(e.x + Math.cos(angle) * distance - size / 2, e.y + Math.sin(angle) * distance - size / 2, size, size);
  }
}

function drawDebug(ctx: CanvasRenderingContext2D, debug: DebugInfo): void {
  ctx.fillStyle = COLORS.debugText;
  ctx.font = '14px ui-monospace, monospace';
  ctx.textBaseline = 'top';
  ctx.fillText(`${debug.fps} FPS`, 10, WORLD_HEIGHT - 24);
}
