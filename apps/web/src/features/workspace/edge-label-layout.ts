import { createContext, useMemo } from "react";
import { useStore } from "@xyflow/react";
import type { WorkspaceEdgeKind, WorkspaceFlowEdge } from "./edges";

export const EdgeLabelVisibilityContext = createContext<Set<string>>(new Set());

interface NodeBox {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

const KIND_RANK: Record<WorkspaceEdgeKind, number> = {
  authored: 0,
  stance: 1,
  structural: 2,
  provenance: 3,
};

const CHAR_W = 5.2;
const PAD_W = 14;
const LABEL_H = 15;

function boxesOverlap(
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  bx: number,
  by: number,
  bw: number,
  bh: number,
): boolean {
  return ax < bx + bw && bx < ax + aw && ay < by + bh && by < ay + ah;
}

export function computeVisibleEdgeLabels(
  nodes: NodeBox[],
  edges: WorkspaceFlowEdge[],
  zoom: number,
): Set<string> {
  const visible = new Set<string>();
  if (zoom <= 0) return visible;
  // Before node geometry is known, keep every label visible rather than flashing them off.
  if (nodes.length === 0) {
    for (const edge of edges) visible.add(edge.id);
    return visible;
  }

  const byId = new Map(nodes.map((n) => [n.id, n]));
  // Nodes live in flow space and grow with zoom; labels stay a constant on-screen size.
  // Working in screen space (flow * zoom) makes labels reappear as zooming spreads nodes apart.
  const nodeBoxes = nodes.map((n) => ({
    x: n.x * zoom,
    y: n.y * zoom,
    w: n.w * zoom,
    h: n.h * zoom,
  }));

  const ordered = [...edges].sort((a, b) => {
    const rank = KIND_RANK[a.data!.kind] - KIND_RANK[b.data!.kind];
    return rank !== 0 ? rank : a.id < b.id ? -1 : 1;
  });

  const accepted: { x: number; y: number; w: number; h: number }[] = [];
  for (const edge of ordered) {
    const s = byId.get(edge.source);
    const t = byId.get(edge.target);
    if (!s || !t || !edge.data) continue;
    const rightward = t.x + t.w / 2 >= s.x + s.w / 2;
    const sx = (rightward ? s.x + s.w : s.x) * zoom;
    const sy = (s.y + s.h / 2) * zoom;
    const tx = (rightward ? t.x : t.x + t.w) * zoom;
    const ty = (t.y + t.h / 2) * zoom;
    const lw = edge.data.label.length * CHAR_W + PAD_W;
    const lh = LABEL_H;
    const x = (sx + tx) / 2 - lw / 2;
    const y = (sy + ty) / 2 - lh / 2;
    const hitsNode = nodeBoxes.some((b) => boxesOverlap(x, y, lw, lh, b.x, b.y, b.w, b.h));
    const hitsLabel = accepted.some((b) => boxesOverlap(x, y, lw, lh, b.x, b.y, b.w, b.h));
    if (!hitsNode && !hitsLabel) {
      visible.add(edge.id);
      accepted.push({ x, y, w: lw, h: lh });
    }
  }
  return visible;
}

function nodesEqual(a: NodeBox[], b: NodeBox[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const p = a[i];
    const q = b[i];
    if (p.id !== q.id || p.x !== q.x || p.y !== q.y || p.w !== q.w || p.h !== q.h) return false;
  }
  return true;
}

export function useVisibleEdgeLabels(edges: WorkspaceFlowEdge[]): Set<string> {
  const zoom = useStore((s) => Math.round(s.transform[2] * 100) / 100);
  const nodes = useStore((s) => {
    const arr: NodeBox[] = [];
    s.nodeLookup.forEach((n) => {
      const w = n.measured?.width;
      const h = n.measured?.height;
      if (w && h) {
        arr.push({
          id: n.id,
          x: n.internals.positionAbsolute.x,
          y: n.internals.positionAbsolute.y,
          w,
          h,
        });
      }
    });
    return arr;
  }, nodesEqual);
  return useMemo(() => computeVisibleEdgeLabels(nodes, edges, zoom), [nodes, edges, zoom]);
}
