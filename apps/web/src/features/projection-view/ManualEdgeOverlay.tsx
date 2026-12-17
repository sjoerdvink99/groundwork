import { bezierPath, STRUCTURE_ARC } from "./edge-path";
import { useMemo } from "react";
import type { ManualEdge, SemanticGroup, WorkspaceNode } from "@/stores/workspace-store";
import type { SubstrateSpace } from "@/lib/types";
import type { PhantomNode } from "./phantoms";
import type { ProjectedNode } from "./types";
import type { Transform } from "./zoom";
import { computeManualCrossEdges } from "./cross-space-edges";

interface Props {
  manualEdges: ManualEdge[];
  nodes: WorkspaceNode[];
  groups: SemanticGroup[];
  panelNodes: Map<string, ProjectedNode[]>;
  phantomsBySpace: Map<SubstrateSpace, PhantomNode[]>;
  width: number;
  height: number;
  panelTransforms: Record<string, Transform>;
}

function markerId(id: string): string {
  return `me-${id.replace(/[^a-zA-Z0-9]/g, "_")}`;
}

export function ManualEdgeOverlay({
  manualEdges,
  nodes,
  groups,
  panelNodes,
  phantomsBySpace,
  width,
  height,
  panelTransforms,
}: Props) {
  const edges = useMemo(
    () =>
      computeManualCrossEdges(
        manualEdges,
        nodes,
        panelNodes,
        phantomsBySpace,
        width,
        height,
        panelTransforms,
        groups,
      ),
    [manualEdges, nodes, groups, panelNodes, phantomsBySpace, width, height, panelTransforms],
  );

  if (!edges.length) return null;

  return (
    <svg
      width={width}
      height={height}
      style={{ position: "absolute", inset: 0, pointerEvents: "none" }}
      className="select-none"
    >
      <defs>
        {edges.map((e) => (
          <marker
            key={e.id}
            id={markerId(e.id)}
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 0 L 10 5 L 0 10 z" fill={e.color} />
          </marker>
        ))}
      </defs>
      {edges.map((e) => (
        <path
          key={e.id}
          d={bezierPath(e.sx, e.sy, e.tx, e.ty, STRUCTURE_ARC)}
          fill="none"
          stroke={e.color}
          strokeWidth={2}
          strokeOpacity={0.85}
          strokeLinecap="round"
          markerEnd={`url(#${markerId(e.id)})`}
        />
      ))}
    </svg>
  );
}
