import { describe, expect, it } from 'vitest';
import { GRID_COLS, GRID_ROWS } from './config';
import { isBlockedCell, isInsideGrid, worldToCell } from './map';

describe('map: buildable cells', () => {
  it('blocks every cell along the path, including corners', () => {
    expect(isBlockedCell(0, 3)).toBe(true); // first segment, on-screen part
    expect(isBlockedCell(6, 3)).toBe(true); // corner
    expect(isBlockedCell(6, 8)).toBe(true); // middle of a vertical segment
    expect(isBlockedCell(13, 13)).toBe(true); // corner
    expect(isBlockedCell(27, 11)).toBe(true);
  });

  it('blocks the 3x3 area around the base', () => {
    for (const [c, r] of [[29, 7], [30, 8], [31, 9]]) expect(isBlockedCell(c, r)).toBe(true);
  });

  it('leaves cells next to the path free', () => {
    expect(isBlockedCell(3, 4)).toBe(false);
    expect(isBlockedCell(7, 8)).toBe(false);
    expect(isBlockedCell(0, 0)).toBe(false);
  });

  it('blocks exactly the path cells plus the base area', () => {
    let blocked = 0;
    for (let r = 0; r < GRID_ROWS; r++) for (let c = 0; c < GRID_COLS; c++) if (isBlockedCell(c, r)) blocked++;
    // The path is 66 cell-steps long, so it touches 67 cells; one of them is
    // the off-screen start (-1, 3), leaving 66 on the grid. The base's 3x3
    // area adds 9 minus the 2 path cells it overlaps: 66 + 7 = 73.
    expect(blocked).toBe(73);
  });

  it('converts world points to cells and checks bounds', () => {
    expect(worldToCell(0, 0)).toEqual({ col: 0, row: 0 });
    expect(worldToCell(79.9, 40)).toEqual({ col: 1, row: 1 });
    expect(isInsideGrid(-1, 0)).toBe(false);
    expect(isInsideGrid(GRID_COLS, 0)).toBe(false);
    expect(isInsideGrid(GRID_COLS - 1, GRID_ROWS - 1)).toBe(true);
  });
});
