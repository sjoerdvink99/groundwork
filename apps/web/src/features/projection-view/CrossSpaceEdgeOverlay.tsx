import { bezierPath, RELATION_ARC, STRUCTURE_ARC } from "./edge-path";
import type { CrossSpaceEdge } from "./cross-space-edges";

interface Props {
  edges: CrossSpaceEdge[];
  width: number;
  height: number;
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
