import type { CrossSpaceEdge } from "./cross-space-edges";

interface Props {
  edges: CrossSpaceEdge[];
  width: number;
  height: number;
}

const STRUCTURE_ARC = 0.12;
const RELATION_ARC = 0.26;

function bezierPath(sx: number, sy: number, tx: number, ty: number, arc: number): string {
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

export function CrossSpaceEdgeOverlay({ edges, width, height }: Props) {
  if (!edges.length) return null;

  const structure = edges.filter((e) => e.family === "structure");
  const relations = edges.filter((e) => e.family === "relation");

  return (
    <svg
      width={width}
      height={height}
      style={{ position: "absolute", inset: 0, pointerEvents: "none" }}
      className="select-none"
    >
      {relations.map((e) => (
        <path
          key={e.id}
          d={bezierPath(e.sx, e.sy, e.tx, e.ty, RELATION_ARC)}
          fill="none"
          stroke="var(--color-muted-foreground)"
          strokeWidth={1}
          strokeOpacity={0.5}
          strokeDasharray="3 3"
          strokeLinecap="round"
        />
      ))}
      {structure.map((e) => (
        <path
          key={e.id}
          d={bezierPath(e.sx, e.sy, e.tx, e.ty, STRUCTURE_ARC)}
          fill="none"
          stroke="var(--color-muted-foreground)"
          strokeWidth={1.5}
          strokeOpacity={0.45}
          strokeLinecap="round"
        />
      ))}
    </svg>
  );
}
