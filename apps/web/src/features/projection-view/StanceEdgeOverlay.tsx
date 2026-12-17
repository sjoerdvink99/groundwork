import { bezierPath, STRUCTURE_ARC } from "./edge-path";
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
          d={bezierPath(e.sx, e.sy, e.tx, e.ty, STRUCTURE_ARC)}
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
