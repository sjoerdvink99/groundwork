import type { ToulminComponentType } from "@/lib/types";
import type { WorkspaceNode } from "@/stores/workspace-store";

const PREFIXES: Record<ToulminComponentType, string> = {
  claim: "C",
  grounds: "E",
  warrant: "W",
  backing: "B",
  qualifier: "Q",
  rebuttal: "R",
};

export const KIND_LETTERS: Record<ToulminComponentType, string> = {
  claim: "C",
  grounds: "G",
  warrant: "W",
  backing: "B",
  qualifier: "Q",
  rebuttal: "R",
};

export function authoredLabels(nodes: WorkspaceNode[]): Map<string, string> {
  const labels = new Map<string, string>();
  const counts: Partial<Record<ToulminComponentType, number>> = {};
  for (const n of nodes) {
    if (n.origin !== "authored") continue;
    const next = (counts[n.componentType] ?? 0) + 1;
    counts[n.componentType] = next;
    labels.set(n.id, `${PREFIXES[n.componentType]}${next}`);
  }
  return labels;
}
