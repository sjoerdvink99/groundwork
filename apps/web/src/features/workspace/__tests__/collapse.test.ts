import { describe, expect, it } from "vitest";
import type { ToulminComponentEdge } from "@/lib/types";
import type { CollapsedArgument, ManualEdge, WorkspaceNode } from "@/stores/workspace-store";
import {
  argumentComposition,
  argumentIdFromNode,
  argumentNodeId,
  collapseRemap,
  donutSegments,
  foldableNodes,
  sharedComponentIds,
} from "../collapse";
import { buildWorkspaceEdges, remapCollapsedEdges } from "../edges";

function node(overrides: Partial<WorkspaceNode>): WorkspaceNode {
  return {
    id: "n1",
    componentId: "c1",
    argumentId: "a1",
    componentType: "claim",
    text: "text",
    x: 0,
    y: 0,
    origin: "substrate",
    ...overrides,
  };
}

function collapsed(argumentId: string): CollapsedArgument {
  return { argumentId, x: 10, y: 10, originX: 10, originY: 10 };
}

const A1_NODES = [
  node({ id: "c1", componentId: "cc1", argumentId: "a1", componentType: "claim" }),
  node({ id: "g1", componentId: "cg1", argumentId: "a1", componentType: "grounds" }),
  node({ id: "w1", componentId: "cw1", argumentId: "a1", componentType: "warrant" }),
];
const A2_NODES = [
  node({ id: "c2", componentId: "cc2", argumentId: "a2", componentType: "claim" }),
  node({ id: "g2", componentId: "cg2", argumentId: "a2", componentType: "grounds" }),
];

describe("argument node ids", () => {
  it("round-trips the argument id", () => {
    expect(argumentIdFromNode(argumentNodeId("a1"))).toBe("a1");
    expect(argumentIdFromNode("theme:g1")).toBeNull();
    expect(argumentIdFromNode("n1")).toBeNull();
  });
});

describe("sharedComponentIds", () => {
  it("marks non-claim components with cross-argument structural edges as shared", () => {
    const graphEdges: ToulminComponentEdge[] = [
      { source_id: "cg1", target_id: "cc1", edge_type: "GROUNDS_FOR" },
      { source_id: "cw1", target_id: "cc2", edge_type: "WARRANTS" },
    ];
    const shared = sharedComponentIds([...A1_NODES, ...A2_NODES], graphEdges, []);
    expect(shared).toEqual(new Set(["cw1"]));
  });

  it("never marks claims as shared", () => {
    const graphEdges: ToulminComponentEdge[] = [
      { source_id: "cg2", target_id: "cc1", edge_type: "GROUNDS_FOR" },
    ];
    const shared = sharedComponentIds([...A1_NODES, ...A2_NODES], graphEdges, []);
    expect(shared.has("cc1")).toBe(false);
    expect(shared.has("cg2")).toBe(true);
  });

  it("marks components linked by hand to nodes outside their argument", () => {
    const manual: ManualEdge[] = [
      { id: "m1", source: "g1", target: "c2", relation: "GROUNDS_FOR" },
    ];
    const shared = sharedComponentIds([...A1_NODES, ...A2_NODES], [], manual);
    expect(shared).toEqual(new Set(["cg1"]));
  });

  it("ignores edges whose endpoints are off canvas or within one argument", () => {
    const graphEdges: ToulminComponentEdge[] = [
      { source_id: "cg1", target_id: "cc1", edge_type: "GROUNDS_FOR" },
      { source_id: "cw1", target_id: "off-canvas", edge_type: "WARRANTS" },
    ];
    const shared = sharedComponentIds(A1_NODES, graphEdges, []);
    expect(shared.size).toBe(0);
  });
});

describe("foldableNodes / collapseRemap", () => {
  it("folds the claim and exclusive satellites but keeps shared nodes out", () => {
    const shared = new Set(["cw1"]);
    const folded = foldableNodes(A1_NODES, "a1", shared);
    expect(folded.map((n) => n.id).sort()).toEqual(["c1", "g1"]);

    const remap = collapseRemap([...A1_NODES, ...A2_NODES], [collapsed("a1")], shared);
    expect(remap.get("c1")).toBe(argumentNodeId("a1"));
    expect(remap.get("g1")).toBe(argumentNodeId("a1"));
    expect(remap.has("w1")).toBe(false);
    expect(remap.has("c2")).toBe(false);
  });

  it("never folds authored nodes", () => {
    const authored = node({
      id: "h1",
      componentId: "authored:h1",
      argumentId: "a1",
      origin: "authored",
    });
    expect(foldableNodes([...A1_NODES, authored], "a1", new Set()).map((n) => n.id)).not.toContain(
      "h1",
    );
  });
});

describe("remapCollapsedEdges", () => {
  const graphEdges: ToulminComponentEdge[] = [
    { source_id: "cg1", target_id: "cc1", edge_type: "GROUNDS_FOR" },
    { source_id: "cw1", target_id: "cc1", edge_type: "WARRANTS" },
    { source_id: "cw1", target_id: "cc2", edge_type: "WARRANTS" },
    { source_id: "cg2", target_id: "cc2", edge_type: "GROUNDS_FOR" },
    { source_id: "cg2", target_id: "cc1", edge_type: "GROUNDS_FOR" },
  ];
  const nodes = [...A1_NODES, ...A2_NODES];

  it("drops edges internal to a collapsed argument and reroutes crossing edges", () => {
    const shared = sharedComponentIds(nodes, graphEdges, []);
    const remap = collapseRemap(nodes, [collapsed("a1")], shared);
    const edges = remapCollapsedEdges(buildWorkspaceEdges(graphEdges, nodes, []), remap);

    const internal = edges.find((e) => e.source === "g1");
    expect(internal).toBeUndefined();

    const rerouted = edges.filter((e) => e.target === argumentNodeId("a1"));
    expect(rerouted.map((e) => e.source).sort()).toEqual(["g2", "w1"]);
    const untouched = edges.find((e) => e.source === "g2" && e.target === "c2");
    expect(untouched).toBeDefined();
  });

  it("bundles parallel rerouted edges of one kind into a single edge", () => {
    const shared = new Set<string>();
    const remap = collapseRemap(nodes, [collapsed("a1"), collapsed("a2")], shared);
    const edges = remapCollapsedEdges(buildWorkspaceEdges(graphEdges, nodes, []), remap);

    const between = edges.filter(
      (e) => e.source === argumentNodeId("a2") && e.target === argumentNodeId("a1"),
    );
    expect(between).toHaveLength(1);
    expect(between[0].data?.label).toBe("grounds for");
  });

  it("labels mixed-relation bundles by count and neutral color", () => {
    const mixed: ToulminComponentEdge[] = [
      { source_id: "cg2", target_id: "cc1", edge_type: "GROUNDS_FOR" },
      { source_id: "cc2", target_id: "cw1", edge_type: "BACKS" },
    ];
    const remap = collapseRemap(nodes, [collapsed("a1"), collapsed("a2")], new Set());
    const edges = remapCollapsedEdges(buildWorkspaceEdges(mixed, nodes, []), remap);

    const forward = edges.find(
      (e) => e.source === argumentNodeId("a2") && e.target === argumentNodeId("a1"),
    );
    expect(forward?.data?.label).toBe("2 relations");
    expect(forward?.data?.legendLabel).toBe("bundled relations");
  });

  it("returns edges unchanged when nothing is collapsed", () => {
    const edges = buildWorkspaceEdges(graphEdges, nodes, []);
    expect(remapCollapsedEdges(edges, new Map())).toBe(edges);
  });
});

describe("argumentComposition", () => {
  it("counts components per kind in Toulmin order", () => {
    const composition = argumentComposition([
      node({ id: "r2", componentType: "rebuttal" }),
      node({ id: "g1", componentType: "grounds" }),
      node({ id: "c1", componentType: "claim" }),
      node({ id: "r1", componentType: "rebuttal" }),
      node({ id: "g2", componentType: "grounds" }),
    ]);
    expect(composition).toEqual([
      { componentType: "claim", count: 1 },
      { componentType: "grounds", count: 2 },
      { componentType: "rebuttal", count: 2 },
    ]);
  });

  it("omits kinds that are absent", () => {
    const composition = argumentComposition([node({ id: "c1", componentType: "claim" })]);
    expect(composition.map((c) => c.componentType)).toEqual(["claim"]);
  });

  it("is empty for no nodes", () => {
    expect(argumentComposition([])).toEqual([]);
  });
});

describe("donutSegments", () => {
  const C = 100;

  it("spans the full circumference proportionally", () => {
    const segments = donutSegments(
      [
        { componentType: "claim", count: 1 },
        { componentType: "grounds", count: 3 },
      ],
      C,
      0,
    );
    expect(segments.map((s) => s.length)).toEqual([25, 75]);
    expect(segments.map((s) => s.offset)).toEqual([0, 25]);
  });

  it("lays segments end to end without overlapping", () => {
    const segments = donutSegments(
      [
        { componentType: "claim", count: 1 },
        { componentType: "grounds", count: 1 },
        { componentType: "rebuttal", count: 2 },
      ],
      C,
      4,
    );
    segments.forEach((segment, i) => {
      const nextOffset = i === segments.length - 1 ? C : segments[i + 1].offset;
      expect(segment.offset + segment.length).toBeLessThanOrEqual(nextOffset + 1e-9);
    });
  });

  it("keeps a single kind as a full unbroken ring", () => {
    const segments = donutSegments([{ componentType: "claim", count: 4 }], C, 4);
    expect(segments).toHaveLength(1);
    expect(segments[0].length).toBe(C);
    expect(segments[0].offset).toBe(0);
  });

  it("never lets a gap swallow a thin segment", () => {
    const segments = donutSegments(
      [
        { componentType: "claim", count: 1 },
        { componentType: "grounds", count: 99 },
      ],
      C,
      8,
    );
    expect(segments[0].length).toBeGreaterThan(0);
  });

  it("returns nothing to draw when there is nothing", () => {
    expect(donutSegments([], C, 4)).toEqual([]);
    expect(donutSegments([{ componentType: "claim", count: 0 }], C, 4)).toEqual([]);
  });
});
