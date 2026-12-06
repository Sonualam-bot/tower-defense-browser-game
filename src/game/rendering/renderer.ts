// Canvas drawing. The renderer only *reads* game state; it never changes it.

import {
  BASE_POSITION,
  BASE_RADIUS,
  CELL_SIZE,
  COLORS,
  ENEMY_STATS,
  GRID_COLS,
  GRID_ROWS,
  PATH_WAYPOINTS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../config';
import type { Enemy, GameState, Point } from '../types';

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

/** Draws one complete frame. Called once per animation frame by the loop. */
export function renderFrame(
  ctx: CanvasRenderingContext2D,
  viewport: Viewport,
  state: GameState,
  alpha: number,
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
  drawBase(ctx, state.time);
  drawEnemies(ctx, state.enemies, alpha);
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

function drawBase(ctx: CanvasRenderingContext2D, time: number): void {
  const { x, y } = BASE_POSITION;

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
}

function drawEnemies(ctx: CanvasRenderingContext2D, enemies: Enemy[], alpha: number): void {
  for (const enemy of enemies) {
    if (!enemy.active) continue;

    // Interpolate between the previous and current simulation positions.
    const x = enemy.prevX + (enemy.x - enemy.prevX) * alpha;
    const y = enemy.prevY + (enemy.y - enemy.prevY) * alpha;

    ctx.fillStyle = ENEMY_STATS[enemy.type].color;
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
  ctx.fillStyle = fraction > 0.35 ? COLORS.healthBarHigh : COLORS.healthBarLow;
  ctx.fillRect(left, y, width * fraction, 3);
}

function drawDebug(ctx: CanvasRenderingContext2D, debug: DebugInfo): void {
  ctx.fillStyle = COLORS.debugText;
  ctx.font = '14px ui-monospace, monospace';
  ctx.textBaseline = 'top';
  ctx.fillText(`${debug.fps} FPS`, 10, WORLD_HEIGHT - 24);
}
