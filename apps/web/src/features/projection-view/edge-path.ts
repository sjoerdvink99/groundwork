export const STRUCTURE_ARC = 0.12;
export const RELATION_ARC = 0.26;

export function bezierPath(sx: number, sy: number, tx: number, ty: number, arc: number): string {
  const dx = tx - sx;
  const dy = ty - sy;
  const dist = Math.hypot(dx, dy);
  if (dist < 1) return `M ${sx} ${sy}`;
  const mx = (sx + tx) / 2;
  const my = (sy + ty) / 2;
  const offset = dist * arc;
  const px = (-dy / dist) * offset;
  const py = (dx / dist) * offset;
  return `M ${sx} ${sy} Q ${mx + px} ${my + py}, ${tx} ${ty}`;
}
