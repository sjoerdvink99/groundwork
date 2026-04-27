import { describe, expect, it } from "vitest";
import type { EvidencePiece, SubstrateSpace } from "@/lib/types";
import type { WorkspaceResult } from "@/stores/workspace-store";
import {
  groundedPhantomIds,
  relationsForPhantom,
  stanceRelations,
  type StanceRelation,
} from "../stance-edges";
import { computeStanceCrossEdges } from "../cross-space-edges";
import type { PhantomNode } from "../phantoms";
import type { ProjectedNode } from "../types";

function piece(overrides: Partial<EvidencePiece>): EvidencePiece {
  return {
    argument_id: "a1",
    handle: "[A1.G1]",
    text: "evidence",
    stance: "support",
    confidence: 0.8,
    rationale: "",
    ...overrides,
  };
}

function result(overrides: Partial<WorkspaceResult>): WorkspaceResult {
  return {
    id: "r1",
    operation: "weigh",
    label: "Weigh claims",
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

function weighResult(pieces: EvidencePiece[], id = "r1"): WorkspaceResult {
  return result({
    id,
    payload: {
      type: "weigh",
      evidence_pool_size: pieces.length,
      hypotheses: [
        {
          id: "h1",
          text: "H",
          support_count: pieces.filter((p) => p.stance === "support").length,
          attack_count: pieces.filter((p) => p.stance === "attack").length,
          supporting: pieces.filter((p) => p.stance === "support"),
          opposing: pieces.filter((p) => p.stance === "attack"),
          neutral: pieces.filter((p) => p.stance === "neutral"),
        },
      ],
    },
  });
}

describe("stanceRelations", () => {
  it("keeps one relation per claim/component pair", () => {
    const relations = stanceRelations([
      weighResult([piece({ component_id: "g1" }), piece({ component_id: "g2" })]),
    ]);
    expect(relations.map((r) => r.componentId).sort()).toEqual(["g1", "g2"]);
    expect(relations.every((r) => r.authoredNodeId === "h1")).toBe(true);
  });

  it("ignores neutral pieces — set-aside evidence draws no line", () => {
    const relations = stanceRelations([
      weighResult([piece({ component_id: "g1", stance: "neutral" })]),
    ]);
    expect(relations).toEqual([]);
  });

  it("ignores legacy pieces that carry no component id", () => {
    const relations = stanceRelations([weighResult([piece({})])]);
    expect(relations).toEqual([]);
  });

  it("ignores results that are still running", () => {
    const running = weighResult([piece({ component_id: "g1" })]);
    expect(stanceRelations([{ ...running, status: "running" }])).toEqual([]);
  });

  it("lets a later result win for the same pair", () => {
    const relations = stanceRelations([
      weighResult([piece({ component_id: "g1", stance: "support" })], "r1"),
      weighResult([piece({ component_id: "g1", stance: "attack" })], "r2"),
    ]);
    expect(relations).toHaveLength(1);
    expect(relations[0].stance).toBe("attack");
  });

  it("points impact relations away from the authored note", () => {
    const relations = stanceRelations([
      result({
        payload: {
          type: "impact",
          note: { id: "e1", text: "note" },
          strengthens: [piece({ component_id: "c1" })],
          weakens: [],
          evidence_pool_size: 1,
        },
      }),
    ]);
    expect(relations[0].towardAuthored).toBe(false);
  });
});

describe("phantom grounding", () => {
  it("reports which authored claims have computed stance", () => {
    const relations = stanceRelations([weighResult([piece({ component_id: "g1" })])]);
    expect(groundedPhantomIds(relations).has("h1")).toBe(true);
    expect(groundedPhantomIds(relations).has("h2")).toBe(false);
  });

  it("scopes relations to the focused phantom only", () => {
    const relations: StanceRelation[] = [
      { authoredNodeId: "h1", componentId: "g1", stance: "support", towardAuthored: true },
      { authoredNodeId: "h2", componentId: "g2", stance: "attack", towardAuthored: true },
    ];
    expect(relationsForPhantom(relations, "h1").map((r) => r.componentId)).toEqual(["g1"]);
    expect(relationsForPhantom(relations, null)).toEqual([]);
  });
});

describe("computeStanceCrossEdges", () => {
  const phantoms = new Map<SubstrateSpace, PhantomNode[]>([
    [
      "claims",
      [
        {
          id: "h1",
          space: "claims",
          x: 0.5,
          y: 0.5,
          text: "H",
          kind: "claim",
          label: "C1",
          neighbors: [],
        },
      ],
    ],
  ]);
  const panelNodes = new Map<string, ProjectedNode[]>([
    [
      "evidence",
      [{ id: "g1", argumentId: "a1", componentType: "grounds", x: 0.4, y: 0.4 } as ProjectedNode],
    ],
  ]);

  it("draws from the evidence component to the authored claim", () => {
    const edges = computeStanceCrossEdges(
      [
        {
          authoredNodeId: "h1",
          componentId: "g1",
          stance: "support",
          towardAuthored: true,
        },
      ],
      phantoms,
      panelNodes,
      800,
      600,
    );
    expect(edges).toHaveLength(1);
    expect(edges[0].stance).toBe("support");
    expect(edges[0].id).toBe("stance:h1:g1");
  });

  it("drops a relation whose component is not on any panel", () => {
    const edges = computeStanceCrossEdges(
      [
        {
          authoredNodeId: "h1",
          componentId: "missing",
          stance: "support",
          towardAuthored: true,
        },
      ],
      phantoms,
      panelNodes,
      800,
      600,
    );
    expect(edges).toEqual([]);
  });

  it("drops a relation whose claim has no phantom placement", () => {
    const edges = computeStanceCrossEdges(
      [
        {
          authoredNodeId: "unplaced",
          componentId: "g1",
          stance: "attack",
          towardAuthored: true,
        },
      ],
      phantoms,
      panelNodes,
      800,
      600,
    );
    expect(edges).toEqual([]);
  });
});
