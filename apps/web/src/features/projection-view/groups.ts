import type { SubstrateSpace, ToulminComponentType } from "@/lib/types";
import type { SemanticGroup } from "@/stores/workspace-store";
import type { ClusterInfo } from "./clusters";
import type { ProjectedNode } from "./types";

const SPACE_BY_TYPE: Record<ToulminComponentType, SubstrateSpace> = {
  claim: "claims",
  grounds: "evidence",
  backing: "evidence",
  warrant: "warrants",
  qualifier: "qualifiers",
  rebuttal: "qualifiers",
};

export function spaceForNodes(nodes: ProjectedNode[]): SubstrateSpace | null {
  if (nodes.length === 0) return null;
  const spaces = new Set(nodes.map((n) => SPACE_BY_TYPE[n.componentType]));
  return spaces.size === 1 ? [...spaces][0] : null;
}

export function dominantClusterLabel(
  nodes: ProjectedNode[],
  argToCluster: Map<string, string>,
  clusterInfo: Map<string, ClusterInfo>,
): string | null {
  const counts = new Map<string, number>();
  for (const node of nodes) {
    const clusterId = argToCluster.get(node.argumentId);
    if (clusterId) counts.set(clusterId, (counts.get(clusterId) ?? 0) + 1);
  }
  let best: string | null = null;
  let bestCount = 0;
  for (const [clusterId, count] of counts) {
    if (count > bestCount) {
      best = clusterId;
      bestCount = count;
    }
  }
  return best ? (clusterInfo.get(best)?.label ?? null) : null;
}

export interface PanelGroupView {
  id: string;
  label: string;
  members: ProjectedNode[];
  memberIds: Set<string>;
}

export function groupsForPanel(
  groups: SemanticGroup[],
  space: SubstrateSpace,
  panelNodes: ProjectedNode[],
): PanelGroupView[] {
  const relevant = groups.filter((g) => g.space === space);
  if (relevant.length === 0) return [];
  const nodeById = new Map(panelNodes.map((n) => [n.id, n]));
  const views: PanelGroupView[] = [];
  for (const group of relevant) {
    const members = group.componentIds
      .map((id) => nodeById.get(id))
      .filter((n): n is ProjectedNode => Boolean(n));
    if (members.length === 0) continue;
    views.push({
      id: group.id,
      label: group.label,
      members,
      memberIds: new Set(members.map((n) => n.id)),
    });
  }
  return views;
}

export function groupLabelsByArgument(groups: SemanticGroup[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const group of groups) {
    for (const argumentId of group.argumentIds) {
      const labels = map.get(argumentId) ?? [];
      if (!labels.includes(group.label)) labels.push(group.label);
      map.set(argumentId, labels);
    }
  }
  return map;
}
