import type { ToulminComponentEdge, ToulminComponentType } from "@/lib/types";
import type { CollapsedArgument, ManualEdge, WorkspaceNode } from "@/stores/workspace-store";

const COMPOSITION_ORDER: ToulminComponentType[] = [
  "claim",
  "grounds",
  "warrant",
  "backing",
  "qualifier",
  "rebuttal",
];

export interface CompositionEntry {
  componentType: ToulminComponentType;
  count: number;
}

export function argumentComposition(nodes: WorkspaceNode[]): CompositionEntry[] {
  const counts = new Map<ToulminComponentType, number>();
  for (const node of nodes) {
    counts.set(node.componentType, (counts.get(node.componentType) ?? 0) + 1);
  }
  return COMPOSITION_ORDER.filter((type) => counts.has(type)).map((componentType) => ({
    componentType,
    count: counts.get(componentType) ?? 0,
  }));
}

export interface DonutSegment extends CompositionEntry {
  length: number;
  offset: number;
}

export function donutSegments(
  entries: CompositionEntry[],
  circumference: number,
  gap: number,
): DonutSegment[] {
  const total = entries.reduce((acc, e) => acc + e.count, 0);
  if (total === 0 || circumference <= 0) return [];
  const segments: DonutSegment[] = [];
  let offset = 0;
  for (const entry of entries) {
    const span = (entry.count / total) * circumference;
    segments.push({
      ...entry,
      length: entries.length > 1 ? Math.max(span - gap, span * 0.35) : span,
      offset,
    });
    offset += span;
  }
  return segments;
}

export function argumentNodeId(argumentId: string): string {
  return `argument:${argumentId}`;
}

export function argumentIdFromNode(nodeId: string): string | null {
  return nodeId.startsWith("argument:") ? nodeId.slice(9) : null;
}

export function sharedComponentIds(
  nodes: WorkspaceNode[],
  graphEdges: ToulminComponentEdge[],
  manualEdges: ManualEdge[],
): Set<string> {
  const shared = new Set<string>();
  const corpusNodes = nodes.filter((n) => n.origin !== "authored");
  const byComponent = new Map(corpusNodes.map((n) => [n.componentId, n]));
  const byId = new Map(nodes.map((n) => [n.id, n]));

  const mark = (node: WorkspaceNode | undefined) => {
    if (node && node.componentType !== "claim") shared.add(node.componentId);
  };

  for (const edge of graphEdges) {
    const source = byComponent.get(edge.source_id);
    const target = byComponent.get(edge.target_id);
    if (!source || !target || source.argumentId === target.argumentId) continue;
    mark(source);
    mark(target);
  }

  for (const edge of manualEdges) {
    const source = byId.get(edge.source);
    const target = byId.get(edge.target);
    if (source && source.origin !== "authored" && source.argumentId !== target?.argumentId) {
      mark(source);
    }
    if (target && target.origin !== "authored" && target.argumentId !== source?.argumentId) {
      mark(target);
    }
  }

  return shared;
}

export function foldableNodes(
  nodes: WorkspaceNode[],
  argumentId: string,
  shared: Set<string>,
): WorkspaceNode[] {
  return nodes.filter(
    (n) =>
      n.origin !== "authored" &&
      n.argumentId === argumentId &&
      (n.componentType === "claim" || !shared.has(n.componentId)),
  );
}

export function collapseRemap(
  nodes: WorkspaceNode[],
  collapsed: CollapsedArgument[],
  shared: Set<string>,
): Map<string, string> {
  const remap = new Map<string, string>();
  for (const entry of collapsed) {
    for (const node of foldableNodes(nodes, entry.argumentId, shared)) {
      remap.set(node.id, argumentNodeId(entry.argumentId));
    }
  }
  return remap;
}
