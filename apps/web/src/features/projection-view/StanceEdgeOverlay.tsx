import { useMemo } from "react";
import type { SubstrateSpace } from "@/lib/types";
import type { PhantomNode } from "./phantoms";
import type { StanceRelation } from "./stance-edges";
import type { ProjectedNode } from "./types";
import type { Transform } from "./zoom";
import { computeStanceCrossEdges } from "./cross-space-edges";

interface Props {
  relations: StanceRelation[];
  phantomsBySpace: Map<SubstrateSpace, PhantomNode[]>;
  panelNodes: Map<string, ProjectedNode[]>;
  width: number;
  height: number;
  panelTransforms: Record<string, Transform>;
}

function bezierPath(sx: number, sy: number, tx: number, ty: number): string {
  const dx = tx - sx;
  const dy = ty - sy;
  const dist = Math.hypot(dx, dy);
  if (dist < 1) return `M ${sx} ${sy}`;
  const mx = (sx + tx) / 2;
  const my = (sy + ty) / 2;
  const offset = dist * 0.12;
  const px = (-dy / dist) * offset;
  const py = (dx / dist) * offset;
  return `M ${sx} ${sy} Q ${mx + px} ${my + py}, ${tx} ${ty}`;
}

export function StanceEdgeOverlay({
  relations,
  phantomsBySpace,
  panelNodes,
  width,
  height,
  panelTransforms,
}: Props) {
  const edges = useMemo(
    () =>
      computeStanceCrossEdges(
        relations,
        phantomsBySpace,
        panelNodes,
        width,
        height,
        panelTransforms,
      ),
    [relations, phantomsBySpace, panelNodes, width, height, panelTransforms],
  );

  if (!edges.length) return null;

  return (
    <svg
      width={width}
      height={height}
      style={{ position: "absolute", inset: 0, pointerEvents: "none" }}
      className="select-none"
      aria-hidden
    >
      {edges.map((e) => (
        <path
          key={e.id}
          d={bezierPath(e.sx, e.sy, e.tx, e.ty)}
          fill="none"
          stroke={e.color}
          strokeWidth={e.width}
          strokeOpacity={0.75}
          strokeLinecap="round"
          strokeDasharray="4 3"
        />
      ))}
    </svg>
  );
}
