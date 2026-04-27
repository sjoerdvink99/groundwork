import { memo, useContext, useState } from "react";
import {
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath,
  Position,
  useInternalNode,
  type EdgeProps,
  type InternalNode,
} from "@xyflow/react";
import { useSelectionStore } from "@/stores/selection-store";
import { EdgeLabelVisibilityContext } from "./edge-label-layout";
import { useCounterScale } from "./zoom-tier";
import type { WorkspaceFlowEdge } from "./edges";

interface Anchor {
  x: number;
  y: number;
  position: Position;
}

function sideAnchor(node: InternalNode, side: "left" | "right"): Anchor | null {
  const width = node.measured.width;
  const height = node.measured.height;
  if (!width || !height) return null;
  const { x, y } = node.internals.positionAbsolute;
  return {
    x: side === "right" ? x + width : x,
    y: y + height / 2,
    position: side === "right" ? Position.Right : Position.Left,
  };
}

function floatingAnchors(
  sourceNode: InternalNode | undefined,
  targetNode: InternalNode | undefined,
): { source: Anchor; target: Anchor } | null {
  if (!sourceNode || !targetNode) return null;
  const sourceWidth = sourceNode.measured.width ?? 0;
  const targetWidth = targetNode.measured.width ?? 0;
  const sourceCenter = sourceNode.internals.positionAbsolute.x + sourceWidth / 2;
  const targetCenter = targetNode.internals.positionAbsolute.x + targetWidth / 2;
  const rightward = targetCenter >= sourceCenter;
  const source = sideAnchor(sourceNode, rightward ? "right" : "left");
  const target = sideAnchor(targetNode, rightward ? "left" : "right");
  return source && target ? { source, target } : null;
}

function WorkspaceEdgeComponent({
  id,
  source,
  target,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
  markerEnd,
}: EdgeProps<WorkspaceFlowEdge>) {
  const [hovered, setHovered] = useState(false);
  const hoveredArgumentId = useSelectionStore((s) => s.hoveredArgumentId);
  const visibleLabels = useContext(EdgeLabelVisibilityContext);
  const labelScale = useCounterScale(9, 9, 2.6);
  const sourceNode = useInternalNode(source);
  const targetNode = useInternalNode(target);

  const anchors = floatingAnchors(sourceNode, targetNode);
  const [path, labelX, labelY] = getBezierPath({
    sourceX: anchors?.source.x ?? sourceX,
    sourceY: anchors?.source.y ?? sourceY,
    targetX: anchors?.target.x ?? targetX,
    targetY: anchors?.target.y ?? targetY,
    sourcePosition: anchors?.source.position ?? sourcePosition,
    targetPosition: anchors?.target.position ?? targetPosition,
  });

  if (!data) return null;

  const linked =
    hoveredArgumentId !== null &&
    (hoveredArgumentId === data.sourceArgumentId || hoveredArgumentId === data.targetArgumentId);
  const persistent = data.kind === "provenance" || data.kind === "authored";
  const dimmed = hoveredArgumentId !== null && !linked && !persistent;
  const emphasized = hovered || linked;

  const opacity = dimmed ? 0.12 : emphasized ? 1 : data.baseOpacity;
  const baseWidth = data.width * 1.7;
  const width = emphasized ? baseWidth + 1 : baseWidth;
  const showLabel = hovered || (!dimmed && visibleLabels.has(id));

  return (
    <>
      <path
        d={path}
        fill="none"
        stroke="transparent"
        strokeWidth={14}
        style={{
          pointerEvents: "stroke",
          cursor: data.kind === "authored" ? "context-menu" : undefined,
        }}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
      />
      <BaseEdge
        path={path}
        markerEnd={markerEnd}
        style={{
          stroke: data.color,
          strokeWidth: width,
          strokeDasharray: data.dashed ? "5 4" : undefined,
          opacity,
          transition: "opacity 0.15s ease, stroke-width 0.15s ease",
        }}
      />
      {showLabel && (
        <EdgeLabelRenderer>
          <div
            style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)` }}
            className="pointer-events-none absolute z-10"
          >
            <div
              style={{
                transform: `scale(${labelScale})`,
                transition: "transform 0.2s ease, opacity 0.15s ease",
                color: data.color,
                backgroundColor: "var(--color-card)",
                boxShadow: `inset 0 0 0 1px color-mix(in oklch, ${data.color} 40%, transparent)`,
                opacity: hovered ? 1 : 0.9,
              }}
              className="rounded-md px-1.5 py-0.5 text-[9px] font-semibold shadow-sm"
            >
              {data.label}
            </div>
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

export const WorkspaceEdge = memo(WorkspaceEdgeComponent);
