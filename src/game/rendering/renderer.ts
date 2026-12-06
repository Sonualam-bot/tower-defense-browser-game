// Canvas drawing. The renderer only *reads* game state; it never changes it.

import {
  BASE_POSITION,
  BASE_RADIUS,
  CELL_SIZE,
  COLORS,
  GRID_COLS,
  GRID_ROWS,
  PATH_WAYPOINTS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../config';
import type { GameState } from '../types';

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

export interface DebugInfo {
  fps: number;
}

/** Draws one complete frame. Called once per animation frame by the loop. */
export function renderFrame(
  ctx: CanvasRenderingContext2D,
  viewport: Viewport,
  state: GameState,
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
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 3) * i + Math.PI / 6;
    const px = x + Math.cos(angle) * BASE_RADIUS;
    const py = y + Math.sin(angle) * BASE_RADIUS;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = COLORS.baseCore;
  ctx.beginPath();
  ctx.arc(x, y, BASE_RADIUS * 0.4, 0, Math.PI * 2);
  ctx.fill();
}

function drawDebug(ctx: CanvasRenderingContext2D, debug: DebugInfo): void {
  ctx.fillStyle = COLORS.debugText;
  ctx.font = '14px ui-monospace, monospace';
  ctx.textBaseline = 'top';
  ctx.fillText(`${debug.fps} FPS`, 10, WORLD_HEIGHT - 24);
}
