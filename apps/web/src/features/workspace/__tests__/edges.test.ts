import { describe, expect, it } from "vitest";
import type { EvidencePiece, ToulminComponentEdge } from "@/lib/types";
import type { WorkspaceNode, WorkspaceResult } from "@/stores/workspace-store";
import { TOULMIN_COLORS } from "@/lib/colors";
import { inferRelation } from "@/lib/grammar";
import { buildWorkspaceEdges, edgeLegendEntries } from "../edges";
import type { ManualEdge } from "@/stores/workspace-store";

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

function piece(overrides: Partial<EvidencePiece>): EvidencePiece {
  return {
    argument_id: "a1",
    handle: "[A1]",
    text: "claim",
    stance: "support",
    confidence: 0.8,
    rationale: "",
    ...overrides,
  };
}

function result(overrides: Partial<WorkspaceResult>): WorkspaceResult {
  return {
    id: "r1",
    operation: "evidence",
    label: "Marshal evidence",
    argumentIds: [],
    sourcePillIds: null,
    citationMap: {},
    payload: null,
    text: "",
    status: "done",
    matchSignature: "",
    reasoning: [],
    x: 0,
    y: 0,
    ...overrides,
  };
}

describe("buildWorkspaceEdges", () => {
  it("builds structural edges styled by relation type for nodes on canvas", () => {
    const nodes = [
      node({ id: "g", componentId: "cg", argumentId: "a1", componentType: "grounds" }),
      node({ id: "c", componentId: "cc", argumentId: "a1", componentType: "claim" }),
      node({ id: "r", componentId: "cr", argumentId: "a2", componentType: "rebuttal" }),
    ];
    const graphEdges: ToulminComponentEdge[] = [
      { source_id: "cg", target_id: "cc", edge_type: "GROUNDS_FOR" },
      { source_id: "cr", target_id: "cc", edge_type: "REBUTS" },
      { source_id: "cx", target_id: "cc", edge_type: "WARRANTS" },
    ];

    const edges = buildWorkspaceEdges(graphEdges, nodes, []);

    expect(edges).toHaveLength(2);
    const grounds = edges.find((e) => e.source === "g");
    expect(grounds?.data?.color).toBe(TOULMIN_COLORS.grounds);
    expect(grounds?.data?.label).toBe("grounds for");
    expect(grounds?.data?.dashed).toBe(false);
    const rebuts = edges.find((e) => e.source === "r");
    expect(rebuts?.data?.color).toBe(TOULMIN_COLORS.rebuttal);
  });

  it("draws stance edges from corpus evidence toward the authored claim", () => {
    const nodes = [
      node({ id: "h1", componentId: "authored:h1", argumentId: "authored:h1", origin: "authored" }),
      node({ id: "e1", componentId: "ce1", argumentId: "arg-1" }),
    ];
    const results = [
      result({
        payload: {
          type: "evidence",
          hypothesis: { id: "h1", text: "hypothesis" },
          support_count: 1,
          attack_count: 0,
          supporting: [piece({ argument_id: "arg-1" })],
          opposing: [],
          evidence_pool_size: 5,
        },
      }),
    ];

    const edges = buildWorkspaceEdges([], nodes, results);
    const stance = edges.find((e) => e.data?.kind === "stance");

    expect(stance?.source).toBe("e1");
    expect(stance?.target).toBe("h1");
    expect(stance?.data?.color).toBe(TOULMIN_COLORS.backing);
    expect(stance?.data?.label).toBe("supports");
  });

  it("draws impact edges from the authored note toward the corpus claim", () => {
    const nodes = [
      node({
        id: "note",
        componentId: "authored:note",
        argumentId: "authored:note",
        componentType: "grounds",
        origin: "authored",
      }),
      node({ id: "target", componentId: "ct", argumentId: "arg-9" }),
    ];
    const results = [
      result({
        payload: {
          type: "impact",
          note: { id: "note", text: "new evidence" },
          strengthens: [],
          weakens: [piece({ argument_id: "arg-9", stance: "attack" })],
          evidence_pool_size: 3,
        },
      }),
    ];

    const edges = buildWorkspaceEdges([], nodes, results);
    const stance = edges.find((e) => e.data?.kind === "stance");

    expect(stance?.source).toBe("note");
    expect(stance?.target).toBe("target");
    expect(stance?.data?.legendLabel).toBe("weakens");
  });

  it("keeps only the latest stance per authored-claim/evidence pair", () => {
    const nodes = [
      node({ id: "h1", componentId: "authored:h1", argumentId: "authored:h1", origin: "authored" }),
      node({ id: "e1", componentId: "ce1", argumentId: "arg-1" }),
    ];
    const evidence = (stance: "support" | "attack", id: string) =>
      result({
        id,
        payload: {
          type: "evidence",
          hypothesis: { id: "h1", text: "hypothesis" },
          support_count: stance === "support" ? 1 : 0,
          attack_count: stance === "attack" ? 1 : 0,
          supporting: stance === "support" ? [piece({ argument_id: "arg-1" })] : [],
          opposing: stance === "attack" ? [piece({ argument_id: "arg-1", stance: "attack" })] : [],
          evidence_pool_size: 5,
        },
      });

    const edges = buildWorkspaceEdges([], nodes, [
      evidence("support", "r1"),
      evidence("attack", "r2"),
    ]);
    const stances = edges.filter((e) => e.data?.kind === "stance");

    expect(stances).toHaveLength(1);
    expect(stances[0].data?.legendLabel).toBe("opposes");
  });

  it("builds authored edges from manual connections styled by relation", () => {
    const nodes = [
      node({ id: "g", componentId: "cg", argumentId: "a1", componentType: "grounds" }),
      node({ id: "c", componentId: "cc", argumentId: "a2", componentType: "claim" }),
    ];
    const manual: ManualEdge[] = [
      { id: "m1", source: "g", target: "c", relation: "GROUNDS_FOR" },
      { id: "m2", source: "g", target: "missing", relation: "GROUNDS_FOR" },
    ];

    const edges = buildWorkspaceEdges([], nodes, [], manual);
    const authored = edges.filter((e) => e.data?.kind === "authored");

    expect(authored).toHaveLength(1);
    expect(authored[0].source).toBe("g");
    expect(authored[0].target).toBe("c");
    expect(authored[0].data?.color).toBe(TOULMIN_COLORS.grounds);
    expect(authored[0].data?.manualEdgeId).toBe("m1");
    expect(authored[0].data?.legendLabel).toBe("authored link");
  });

  it("emits animated provenance edges for running operations", () => {
    const nodes = [node({ id: "p1" })];
    const results = [result({ id: "r1", sourcePillIds: ["p1", "missing"], status: "running" })];

    const edges = buildWorkspaceEdges([], nodes, results);
    const provenance = edges.filter((e) => e.data?.kind === "provenance");

    expect(provenance).toHaveLength(1);
    expect(provenance[0].animated).toBe(true);
    expect(provenance[0].target).toBe("r1");
  });
});

describe("inferRelation", () => {
  it("maps grounds to GROUNDS_FOR and warrant to WARRANTS", () => {
    expect(inferRelation("grounds", "claim")).toBe("GROUNDS_FOR");
    expect(inferRelation("warrant", "claim")).toBe("WARRANTS");
  });

  it("routes backing into a warrant as BACKS and a rebuttal onto its targets as REBUTS", () => {
    expect(inferRelation("backing", "warrant")).toBe("BACKS");
    expect(inferRelation("rebuttal", "claim")).toBe("REBUTS");
    expect(inferRelation("rebuttal", "grounds")).toBe("REBUTS");
    expect(inferRelation("rebuttal", "warrant")).toBe("REBUTS");
  });

  it("rejects links the type graph does not admit", () => {
    expect(inferRelation("claim", "rebuttal")).toBeNull();
    expect(inferRelation("theme", "rebuttal")).toBeNull();
    expect(inferRelation("backing", "claim")).toBeNull();
  });

  it("links two themes as CORROBORATES", () => {
    expect(inferRelation("theme", "theme")).toBe("CORROBORATES");
  });

  it("treats a theme as grounding a claim, and as membership when pointed at", () => {
    expect(inferRelation("theme", "claim")).toBe("GROUNDS_FOR");
    expect(inferRelation("claim", "theme")).toBe("MEMBER_OF");
    expect(inferRelation("rebuttal", "theme")).toBe("MEMBER_OF");
  });

  it("defaults a claim-to-claim link to DRAWS_ON", () => {
    expect(inferRelation("claim", "claim")).toBe("DRAWS_ON");
  });
});

describe("authored edges with theme endpoints", () => {
  it("builds an edge between a theme node and a pill", () => {
    const nodes = [node({ id: "p1", componentId: "c1", componentType: "claim" })];
    const manual: ManualEdge[] = [
      { id: "m1", source: "theme:g1", target: "p1", relation: "GROUNDS_FOR" },
    ];

    const edges = buildWorkspaceEdges([], nodes, [], manual, ["theme:g1"]);
    const authored = edges.filter((e) => e.data?.kind === "authored");

    expect(authored).toHaveLength(1);
    expect(authored[0].source).toBe("theme:g1");
    expect(authored[0].data?.sourceArgumentId).toBeNull();
    expect(authored[0].data?.targetArgumentId).toBe("a1");
  });

  it("builds an edge between two theme nodes", () => {
    const manual: ManualEdge[] = [
      { id: "m1", source: "theme:g1", target: "theme:g2", relation: "CORROBORATES" },
    ];
    const edges = buildWorkspaceEdges([], [], [], manual, ["theme:g1", "theme:g2"]);
    expect(edges.filter((e) => e.data?.kind === "authored")).toHaveLength(1);
  });

  it("drops edges whose theme endpoint is no longer on the canvas", () => {
    const nodes = [node({ id: "p1" })];
    const manual: ManualEdge[] = [
      { id: "m1", source: "theme:gone", target: "p1", relation: "GROUNDS_FOR" },
    ];
    const edges = buildWorkspaceEdges([], nodes, [], manual, []);
    expect(edges.filter((e) => e.data?.kind === "authored")).toHaveLength(0);
  });

  it("traces provenance from a theme node to the result it produced", () => {
    const results = [
      result({ id: "r1", operation: "claim", sourcePillIds: ["theme:g1"], status: "running" }),
    ];
    const edges = buildWorkspaceEdges([], [], results, [], ["theme:g1"]);
    const provenance = edges.filter((e) => e.data?.kind === "provenance");

    expect(provenance).toHaveLength(1);
    expect(provenance[0].source).toBe("theme:g1");
    expect(provenance[0].target).toBe("r1");
    expect(provenance[0].animated).toBe(true);
  });

  it("drops provenance from a theme that is no longer on the canvas", () => {
    const results = [result({ id: "r1", sourcePillIds: ["theme:g1"] })];
    const edges = buildWorkspaceEdges([], [], results, [], []);
    expect(edges.filter((e) => e.data?.kind === "provenance")).toHaveLength(0);
  });
});

describe("edgeLegendEntries", () => {
  it("dedupes by label and orders stance before structural before provenance", () => {
    const nodes = [
      node({ id: "h1", componentId: "authored:h1", argumentId: "authored:h1", origin: "authored" }),
      node({ id: "g", componentId: "cg", argumentId: "arg-1", componentType: "grounds" }),
      node({ id: "c", componentId: "cc", argumentId: "arg-1" }),
    ];
    const results = [
      result({
        sourcePillIds: ["h1"],
        payload: {
          type: "evidence",
          hypothesis: { id: "h1", text: "hypothesis" },
          support_count: 1,
          attack_count: 0,
          supporting: [piece({ argument_id: "arg-1" })],
          opposing: [],
          evidence_pool_size: 5,
        },
      }),
    ];
    const graphEdges: ToulminComponentEdge[] = [
      { source_id: "cg", target_id: "cc", edge_type: "GROUNDS_FOR" },
    ];

    const entries = edgeLegendEntries(buildWorkspaceEdges(graphEdges, nodes, results));

    expect(entries.map((e) => e.label)).toEqual(["supports", "grounds for", "operation input"]);
  });
});

describe("component-level stance edges", () => {
  const authored = node({
    id: "h1",
    componentId: "h1",
    argumentId: "authored:h1",
    componentType: "claim",
    origin: "authored",
  });

  it("attaches the stance edge to the evidence component, not every pill of its argument", () => {
    const nodes = [
      authored,
      node({ id: "n-g", componentId: "g1", argumentId: "a1", componentType: "grounds" }),
      node({ id: "n-c", componentId: "c1", argumentId: "a1", componentType: "claim" }),
    ];
    const results = [
      result({
        payload: {
          type: "evidence",
          hypothesis: { id: "h1", text: "H" },
          support_count: 1,
          attack_count: 0,
          supporting: [piece({ argument_id: "a1", component_id: "g1", component_type: "grounds" })],
          opposing: [],
          evidence_pool_size: 1,
        },
      }),
    ];

    const stance = buildWorkspaceEdges([], nodes, results).filter((e) => e.data?.kind === "stance");

    expect(stance).toHaveLength(1);
    expect(stance[0].source).toBe("n-g");
    expect(stance[0].target).toBe("h1");
  });

  it("keeps distinct edges for two components of the same argument", () => {
    const nodes = [
      authored,
      node({ id: "n-g1", componentId: "g1", argumentId: "a1", componentType: "grounds" }),
      node({ id: "n-g2", componentId: "g2", argumentId: "a1", componentType: "grounds" }),
    ];
    const results = [
      result({
        payload: {
          type: "evidence",
          hypothesis: { id: "h1", text: "H" },
          support_count: 2,
          attack_count: 0,
          supporting: [
            piece({ argument_id: "a1", component_id: "g1", component_type: "grounds" }),
            piece({ argument_id: "a1", component_id: "g2", component_type: "grounds" }),
          ],
          opposing: [],
          evidence_pool_size: 2,
        },
      }),
    ];

    const stance = buildWorkspaceEdges([], nodes, results).filter((e) => e.data?.kind === "stance");

    expect(stance.map((e) => e.source).sort()).toEqual(["n-g1", "n-g2"]);
  });

  it("still fans out over the argument for a legacy piece with no component id", () => {
    const nodes = [
      authored,
      node({ id: "n-g", componentId: "g1", argumentId: "a1", componentType: "grounds" }),
      node({ id: "n-c", componentId: "c1", argumentId: "a1", componentType: "claim" }),
    ];
    const results = [
      result({
        payload: {
          type: "evidence",
          hypothesis: { id: "h1", text: "H" },
          support_count: 1,
          attack_count: 0,
          supporting: [piece({ argument_id: "a1" })],
          opposing: [],
          evidence_pool_size: 1,
        },
      }),
    ];

    const stance = buildWorkspaceEdges([], nodes, results).filter((e) => e.data?.kind === "stance");

    expect(stance.map((e) => e.source).sort()).toEqual(["n-c", "n-g"]);
  });
});
