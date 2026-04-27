import { describe, expect, it } from "vitest";
import type { ToulminComponentNode, TopicCluster } from "@/lib/types";
import { buildArgToCluster, buildClusterInfo, computeCentroids } from "../clusters";
import type { ProjectedNode } from "../types";

function claim(argumentId: string, clusterId: string | null): ToulminComponentNode {
  return {
    id: `${argumentId}-claim`,
    component_type: "claim",
    text: "",
    argument_id: argumentId,
    document_id: "doc",
    topic_cluster_id: clusterId,
  };
}

function projected(argumentId: string, x: number, y: number): ProjectedNode {
  return {
    id: `${argumentId}-node`,
    argumentId,
    documentId: "doc",
    componentType: "claim",
    text: "",
    semanticX: x,
    semanticY: y,
    x,
    y,
  };
}

const clusters: TopicCluster[] = [
  { id: "big", label: "Big", representative_claim: "", argument_count: 10 },
  { id: "small", label: "Small", representative_claim: "", argument_count: 2 },
];

describe("buildArgToCluster", () => {
  it("maps only claims that carry a cluster", () => {
    const map = buildArgToCluster([claim("a1", "big"), claim("a2", null)]);
    expect(map.get("a1")).toBe("big");
    expect(map.has("a2")).toBe(false);
  });
});

describe("buildClusterInfo", () => {
  it("indexes clusters by id with label and count", () => {
    const info = buildClusterInfo(clusters);
    expect(info.get("big")).toEqual({ id: "big", label: "Big", count: 10 });
    expect(info.get("small")).toEqual({ id: "small", label: "Small", count: 2 });
  });
});

describe("computeCentroids", () => {
  it("averages member positions per cluster and carries metadata", () => {
    const argToCluster = buildArgToCluster([claim("a1", "big"), claim("a2", "big")]);
    const info = buildClusterInfo(clusters);
    const centroids = computeCentroids(
      [projected("a1", 0, 0), projected("a2", 1, 0.5)],
      argToCluster,
      info,
    );
    expect(centroids).toHaveLength(1);
    expect(centroids[0].x).toBeCloseTo(0.5);
    expect(centroids[0].y).toBeCloseTo(0.25);
    expect(centroids[0].memberCount).toBe(2);
    expect(centroids[0].label).toBe("Big");
  });

  it("ignores nodes with no cluster", () => {
    const centroids = computeCentroids(
      [projected("orphan", 0.4, 0.4)],
      new Map(),
      buildClusterInfo(clusters),
    );
    expect(centroids).toHaveLength(0);
  });
});
