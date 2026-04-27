export const THEME_COLUMN_X = -170;
export const THEME_ROW_GAP = 240;
export const FIRST_THEME_Y = 200;

export function nextThemePosition(existing: { x: number; y: number }[]): { x: number; y: number } {
  if (existing.length === 0) return { x: THEME_COLUMN_X, y: FIRST_THEME_Y };
  const bottom = existing.reduce((acc, t) => Math.max(acc, t.y), FIRST_THEME_Y);
  return { x: THEME_COLUMN_X, y: bottom + THEME_ROW_GAP };
}
