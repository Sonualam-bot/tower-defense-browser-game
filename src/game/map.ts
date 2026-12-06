// Which grid cells can hold a tower. Computed once at startup from the path.

import { CELL_SIZE, GRID_COLS, GRID_ROWS, PATH_CELLS } from './config';

/** blocked[row * GRID_COLS + col] is true for path and base cells. */
const blocked: boolean[] = new Array(GRID_COLS * GRID_ROWS).fill(false);

function block(col: number, row: number): void {
  if (isInsideGrid(col, row)) blocked[row * GRID_COLS + col] = true;
}

// Walk each straight path segment one cell at a time and block every cell.
// The path is drawn CELL_SIZE wide along cell centres, so it covers exactly
// these cells.
for (let i = 1; i < PATH_CELLS.length; i++) {
  const [c0, r0] = PATH_CELLS[i - 1];
  const [c1, r1] = PATH_CELLS[i];
  if (c0 !== c1 && r0 !== r1) {
    throw new Error('Path segments must be horizontal or vertical');
  }
  const stepC = Math.sign(c1 - c0);
  const stepR = Math.sign(r1 - r0);
  let c = c0;
  let r = r0;
  block(c, r);
  while (c !== c1 || r !== r1) {
    c += stepC;
    r += stepR;
    block(c, r);
  }
}

// The base is drawn larger than one cell: block the 3x3 cells around it.
const [baseCol, baseRow] = PATH_CELLS[PATH_CELLS.length - 1];
for (let dc = -1; dc <= 1; dc++) {
  for (let dr = -1; dr <= 1; dr++) block(baseCol + dc, baseRow + dr);
}

export function isInsideGrid(col: number, row: number): boolean {
  return col >= 0 && col < GRID_COLS && row >= 0 && row < GRID_ROWS;
}

/** True if the cell is on the path or base (towers may not go there). */
export function isBlockedCell(col: number, row: number): boolean {
  return blocked[row * GRID_COLS + col];
}

/** World point -> grid cell containing it. */
export function worldToCell(x: number, y: number): { col: number; row: number } {
  return { col: Math.floor(x / CELL_SIZE), row: Math.floor(y / CELL_SIZE) };
}
