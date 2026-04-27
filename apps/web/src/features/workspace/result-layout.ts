export interface PlacedResult {
  x: number;
  y: number;
}

const RESULT_MIN_GAP_Y = 400;
const RESULT_COLUMN_TOLERANCE = 320;

export function placeResultNode(desired: PlacedResult, existing: PlacedResult[]): PlacedResult {
  const column = existing
    .filter((r) => Math.abs(r.x - desired.x) < RESULT_COLUMN_TOLERANCE)
    .sort((a, b) => a.y - b.y);

  let y = desired.y;
  for (const other of column) {
    if (Math.abs(other.y - y) < RESULT_MIN_GAP_Y) y = other.y + RESULT_MIN_GAP_Y;
  }
  return { x: desired.x, y };
}
