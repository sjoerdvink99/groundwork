import { describe, expect, it } from "vitest";
import type { ToulminComponentEdge } from "@/lib/types";
import type { SubstrateSpace } from "@/lib/types";
import type { SemanticGroup, WorkspaceNode } from "@/stores/workspace-store";
import {
  computeManualCrossEdges,
  computeProjectedEdges,
  computeThemeAnchors,
  type EdgeVisibility,
} from "../cross-space-edges";
import type { PhantomNode } from "../phantoms";
import type { ProjectedNode } from "../types";

function node(id: string, argumentId: string, componentType: string): ProjectedNode {
  return {
    id,
    argumentId,
    documentId: "doc",
    componentType,
    text: "",
    x: 0.5,
    y: 0.5,
  } as ProjectedNode;
}

const panelNodes = new Map<string, ProjectedNode[]>([
  ["claims", [node("c1", "a1", "claim"), node("c2", "a2", "claim")]],
  ["evidence", [node("g1", "a1", "grounds")]],
  ["warrants", [node("w1", "a1", "warrant"), node("w2", "a2", "warrant")]],
]);

const edges: ToulminComponentEdge[] = [
  { source_id: "g1", target_id: "c1", edge_type: "GROUNDS_FOR" },
  { source_id: "w1", target_id: "c1", edge_type: "WARRANTS" },
  { source_id: "w1", target_id: "g1", edge_type: "DRAWS_ON" },
  { source_id: "w1", target_id: "w2", edge_type: "SIMILAR" },
];

function compute(visibility: EdgeVisibility) {
  return computeProjectedEdges(edges, panelNodes, visibility, 800, 600);
}

const argumentLit = new Set(["c1", "g1", "w1"]);

describe("computeProjectedEdges visibility", () => {
  it("shows all edges among lit nodes when no node is focused", () => {
    const result = compute({
      selectionNodeIds: argumentLit,
      litNodeIds: argumentLit,
      focusNodeId: null,
    });
    expect(result.map((e) => e.id).sort()).toEqual([
      "g1:c1:GROUNDS_FOR",
      "w1:c1:WARRANTS",
      "w1:g1:DRAWS_ON",
    ]);
  });

  it("only shows edges incident to the hovered node", () => {
    const result = compute({
      selectionNodeIds: new Set(),
      litNodeIds: argumentLit,
      focusNodeId: "c1",
    });
    expect(result.map((e) => e.id).sort()).toEqual(["g1:c1:GROUNDS_FOR", "w1:c1:WARRANTS"]);
  });

  it("keeps selection edges visible while hovering elsewhere", () => {
    const selection = new Set(["w1", "g1"]);
    const result = compute({
      selectionNodeIds: selection,
      litNodeIds: new Set([...selection, "c1"]),
      focusNodeId: "c1",
    });
    expect(result.map((e) => e.id).sort()).toEqual([
      "g1:c1:GROUNDS_FOR",
      "w1:c1:WARRANTS",
      "w1:g1:DRAWS_ON",
    ]);
  });

  it("never shows edges whose endpoints are not lit", () => {
    const result = compute({
      selectionNodeIds: new Set(),
      litNodeIds: new Set(["w1", "c1"]),
      focusNodeId: "w1",
    });
    expect(result.map((e) => e.id)).toEqual(["w1:c1:WARRANTS"]);
  });
});

describe("computeProjectedEdges families", () => {
  const lit = new Set(["c1", "c2", "g1", "w1", "w2"]);
  const visibility: EdgeVisibility = {
    selectionNodeIds: lit,
    litNodeIds: lit,
    focusNodeId: null,
  };

  function familyOf(edge: ToulminComponentEdge) {
    const [result] = computeProjectedEdges([edge], panelNodes, visibility, 800, 600);
    return result;
  }

  it("marks structural Toulmin edges as structure and keeps their endpoint types", () => {
    const edge = familyOf({ source_id: "g1", target_id: "c1", edge_type: "GROUNDS_FOR" });
    expect(edge.family).toBe("structure");
    expect(edge.relation).toBe("GROUNDS_FOR");
    expect([edge.sourceType, edge.targetType]).toEqual(["grounds", "claim"]);
  });

  it("marks cross-argument claim relations as relation", () => {
    for (const kind of ["CORROBORATES", "REPLICATES", "REFINES", "CONTENDS"] as const) {
      const edge = familyOf({ source_id: "c1", target_id: "c2", edge_type: kind });
      expect(edge.family).toBe("relation");
      expect(edge.relation).toBe(kind);
    }
  });

  it("marks warrant similarity as relation", () => {
    expect(familyOf({ source_id: "w1", target_id: "w2", edge_type: "SIMILAR" }).family).toBe(
      "relation",
    );
  });
});

function projected(id: string, x: number, y: number): ProjectedNode {
  return {
    id,
    argumentId: `arg-${id}`,
    documentId: "doc",
    componentType: "claim",
    text: "",
    x,
    y,
  } as ProjectedNode;
}

function group(overrides: Partial<SemanticGroup>): SemanticGroup {
  return {
    id: "g1",
    label: "Theme",
    space: "claims",
    componentIds: [],
    argumentIds: [],
    interpretation: "",
    ...overrides,
  };
}

describe("computeThemeAnchors", () => {
  it("anchors a theme at the centroid of its members in its own space", () => {
    const panels = new Map<string, ProjectedNode[]>([
      ["claims", [projected("c1", 0.2, 0.4), projected("c2", 0.6, 0.8), projected("c3", 0.9, 0.9)]],
    ]);
    const anchors = computeThemeAnchors([group({ id: "g1", componentIds: ["c1", "c2"] })], panels);
    const anchor = anchors.get("theme:g1")!;
    expect(anchor.panelId).toBe("claims");
    expect(anchor.x).toBeCloseTo(0.4, 10);
    expect(anchor.y).toBeCloseTo(0.6, 10);
  });

  it("ignores members that live in another panel", () => {
    const panels = new Map<string, ProjectedNode[]>([
      ["claims", [projected("c1", 0.2, 0.2)]],
      ["evidence", [projected("e1", 0.9, 0.9)]],
    ]);
    const anchors = computeThemeAnchors(
      [group({ id: "g1", space: "claims", componentIds: ["c1", "e1"] })],
      panels,
    );
    expect(anchors.get("theme:g1")).toEqual({ panelId: "claims", x: 0.2, y: 0.2 });
  });

  it("drops a theme whose members are all filtered out of the view", () => {
    const panels = new Map<string, ProjectedNode[]>([["claims", [projected("other", 0.5, 0.5)]]]);
    expect(computeThemeAnchors([group({ componentIds: ["c1"] })], panels).size).toBe(0);
  });

  it("drops a theme whose panel holds no nodes at all", () => {
    expect(computeThemeAnchors([group({ componentIds: ["c1"] })], new Map()).size).toBe(0);
  });
});

describe("computeManualCrossEdges with themes", () => {
  const panels = new Map<string, ProjectedNode[]>([
    ["claims", [projected("c1", 0.25, 0.25)]],
    ["evidence", [projected("e1", 0.75, 0.75)]],
  ]);
  const groups = [
    group({ id: "g1", space: "claims", componentIds: ["c1"] }),
    group({ id: "g2", space: "evidence", componentIds: ["e1"] }),
  ];
  const noPhantoms = new Map<SubstrateSpace, PhantomNode[]>();

  it("draws an edge between two themes across panels", () => {
    const edges = computeManualCrossEdges(
      [{ id: "m1", source: "theme:g1", target: "theme:g2", relation: "CORROBORATES" }],
      [],
      panels,
      noPhantoms,
      800,
      600,
      {},
      groups,
    );
    expect(edges).toHaveLength(1);
    expect(edges[0].relation).toBe("CORROBORATES");
    expect(edges[0].sx).toBeLessThan(edges[0].tx);
  });

  it("draws an edge from a theme to a workspace pill", () => {
    const nodes = [
      {
        id: "p1",
        componentId: "e1",
        argumentId: "arg-e1",
        componentType: "grounds",
        text: "",
        x: 0,
        y: 0,
        origin: "substrate",
      },
    ] as WorkspaceNode[];
    const edges = computeManualCrossEdges(
      [{ id: "m1", source: "theme:g1", target: "p1", relation: "GROUNDS_FOR" }],
      nodes,
      panels,
      noPhantoms,
      800,
      600,
      {},
      groups,
    );
    expect(edges).toHaveLength(1);
  });

  it("skips an edge whose theme has no anchor", () => {
    const edges = computeManualCrossEdges(
      [{ id: "m1", source: "theme:missing", target: "theme:g2", relation: "CORROBORATES" }],
      [],
      panels,
      noPhantoms,
      800,
      600,
      {},
      groups,
    );
    expect(edges).toHaveLength(0);
  });

  it("draws nothing when no groups are supplied", () => {
    const edges = computeManualCrossEdges(
      [{ id: "m1", source: "theme:g1", target: "theme:g2", relation: "CORROBORATES" }],
      [],
      panels,
      noPhantoms,
      800,
      600,
    );
    expect(edges).toHaveLength(0);
  });
});
