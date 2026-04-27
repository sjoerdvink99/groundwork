import type { ToulminComponentNode, TopicCluster } from "@/lib/types";
import type { ProjectedNode } from "./types";

export interface ClusterInfo {
  id: string;
  label: string;
  count: number;
}

export interface ClusterCentroid {
  clusterId: string;
  label: string;
  count: number;
  memberCount: number;
  x: number;
  y: number;
}

export function buildArgToCluster(nodes: ToulminComponentNode[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const n of nodes) {
    if (n.component_type === "claim" && n.topic_cluster_id) {
      map.set(n.argument_id, n.topic_cluster_id);
    }
  }
  return map;
}

export function buildClusterInfo(clusters: TopicCluster[]): Map<string, ClusterInfo> {
  return new Map(
    clusters.map((c) => [c.id, { id: c.id, label: c.label, count: c.argument_count }]),
  );
}

export function computeCentroids(
  nodes: ProjectedNode[],
  argToCluster: Map<string, string>,
  clusterInfo: Map<string, ClusterInfo>,
): ClusterCentroid[] {
  const acc = new Map<string, { sx: number; sy: number; n: number }>();
  for (const node of nodes) {
    const clusterId = argToCluster.get(node.argumentId);
    if (!clusterId) continue;
    const a = acc.get(clusterId);
    if (a) {
      a.sx += node.x;
      a.sy += node.y;
      a.n += 1;
    } else {
      acc.set(clusterId, { sx: node.x, sy: node.y, n: 1 });
    }
  }
  const centroids: ClusterCentroid[] = [];
  for (const [clusterId, a] of acc) {
    const info = clusterInfo.get(clusterId);
    if (!info) continue;
    centroids.push({
      clusterId,
      label: info.label,
      count: info.count,
      memberCount: a.n,
      x: a.sx / a.n,
      y: a.sy / a.n,
    });
  }
  return centroids;
}
