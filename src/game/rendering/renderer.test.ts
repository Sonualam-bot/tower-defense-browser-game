import { describe, expect, it } from 'vitest';
import { WORLD_HEIGHT, WORLD_WIDTH } from '../config';
import { computeViewport, screenToWorld } from './renderer';

describe('computeViewport (letterboxed world-to-screen mapping)', () => {
  it('fills a container with the same aspect ratio exactly', () => {
    const v = computeViewport(WORLD_WIDTH / 2, WORLD_HEIGHT / 2, 1);
    expect(v.scale).toBe(0.5);
    expect(v.offsetX).toBe(0);
    expect(v.offsetY).toBe(0);
  });

  it('centres horizontally (pillarbox) in a wide container', () => {
    const v = computeViewport(2000, 720, 1);
    expect(v.scale).toBe(1); // height is the limiting side
    expect(v.offsetX).toBe((2000 - WORLD_WIDTH) / 2);
    expect(v.offsetY).toBe(0);
  });

  it('centres vertically (letterbox) in a tall container', () => {
    const v = computeViewport(640, 1000, 1);
    expect(v.scale).toBe(0.5); // width is the limiting side
    expect(v.offsetX).toBe(0);
    expect(v.offsetY).toBe((1000 - WORLD_HEIGHT * 0.5) / 2);
  });
});

describe('screenToWorld (pointer input)', () => {
  it('is the exact inverse of the viewport transform', () => {
    const v = computeViewport(1000, 900, 2); // letterboxed, scale 0.78125
    const world = { x: 640, y: 200 };
    const screenX = world.x * v.scale + v.offsetX;
    const screenY = world.y * v.scale + v.offsetY;
    const back = screenToWorld(v, screenX, screenY);
    expect(back.x).toBeCloseTo(world.x);
    expect(back.y).toBeCloseTo(world.y);
  });

  it('maps the letterbox bars to outside the world', () => {
    const v = computeViewport(1000, 900, 1);
    expect(screenToWorld(v, 10, 5).y).toBeLessThan(0);
  });
});
