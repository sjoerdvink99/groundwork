import type { ManualEdge, WorkspaceNode } from "@/stores/workspace-store";
import type { DraftContextItem } from "./draft-api";

const MAX_CONTEXT = 6;

export function buildDraftContexts(
  nodes: WorkspaceNode[],
  edges: ManualEdge[],
): Map<string, DraftContextItem[]> {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const contexts = new Map<string, DraftContextItem[]>();

  function link(node: WorkspaceNode | undefined, neighbor: WorkspaceNode | undefined) {
    if (!node || !neighbor?.text.trim()) return;
    const items = contexts.get(node.id) ?? [];
    if (items.length >= MAX_CONTEXT) return;
    items.push({ kind: neighbor.componentType, text: neighbor.text });
    contexts.set(node.id, items);
  }

  for (const edge of edges) {
    const source = byId.get(edge.source);
    const target = byId.get(edge.target);
    link(source, target);
    link(target, source);
  }
  return contexts;
}
