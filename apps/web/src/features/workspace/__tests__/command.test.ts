import { describe, expect, it } from "vitest";
import type { ToulminComponentNode } from "@/lib/types";
import { GATHER_LIMIT, gatherLimit, gatherOutcome, selectGatherComponents } from "../command";

function node(
  id: string,
  argumentId: string,
  componentType: ToulminComponentNode["component_type"],
): ToulminComponentNode {
  return {
    id,
    component_type: componentType,
    text: `text ${id}`,
    argument_id: argumentId,
    document_id: "doc",
  };
}

const GRAPH = [
  node("c1", "a1", "claim"),
  node("g1", "a1", "grounds"),
  node("g2", "a2", "grounds"),
  node("w2", "a2", "warrant"),
  node("g3", "a3", "grounds"),
];

describe("selectGatherComponents", () => {
  it("keeps only matched arguments and requested kinds", () => {
    const picked = selectGatherComponents(
      GRAPH,
      { argumentIds: ["a1", "a2"], kinds: ["grounds"], count: null },
      new Set(),
    );
    expect(picked.map((c) => c.componentId)).toEqual(["g1", "g2"]);
    expect(picked.every((c) => c.componentType === "grounds")).toBe(true);
  });

  it("treats an empty kind filter as every kind", () => {
    const picked = selectGatherComponents(
      GRAPH,
      { argumentIds: ["a2"], kinds: [], count: null },
      new Set(),
    );
    expect(picked.map((c) => c.componentId)).toEqual(["g2", "w2"]);
  });

  it("orders by retrieval rank, not graph order", () => {
    const picked = selectGatherComponents(
      GRAPH,
      { argumentIds: ["a3", "a1"], kinds: ["grounds"], count: null },
      new Set(),
    );
    expect(picked.map((c) => c.componentId)).toEqual(["g3", "g1"]);
  });

  it("skips components already on the canvas and respects the requested count", () => {
    const picked = selectGatherComponents(
      GRAPH,
      { argumentIds: ["a1", "a2", "a3"], kinds: ["grounds"], count: 1 },
      new Set(["g1"]),
    );
    expect(picked.map((c) => c.componentId)).toEqual(["g2"]);
  });

  it("takes the single best-ranked match when the analyst asked for one", () => {
    const picked = selectGatherComponents(
      GRAPH,
      { argumentIds: ["a2", "a1", "a3"], kinds: ["grounds"], count: 1 },
      new Set(),
    );
    expect(picked.map((c) => c.componentId)).toEqual(["g2"]);
  });
});

describe("gatherLimit", () => {
  it("defaults to the cap when no count was stated", () => {
    expect(gatherLimit(null)).toBe(GATHER_LIMIT);
  });

  it("clamps a stated count into [1, cap]", () => {
    expect(gatherLimit(1)).toBe(1);
    expect(gatherLimit(0)).toBe(1);
    expect(gatherLimit(500)).toBe(GATHER_LIMIT);
  });
});

describe("gatherOutcome", () => {
  it("names the single requested kind without double-pluralizing grounds", () => {
    expect(gatherOutcome(6, ["grounds"])).toBe("+6 grounds");
    expect(gatherOutcome(1, ["claim"])).toBe("+1 claim");
    expect(gatherOutcome(3, ["rebuttal"])).toBe("+3 rebuttals");
  });

  it("falls back to components for mixed gathers and null for empty ones", () => {
    expect(gatherOutcome(4, [])).toBe("+4 components");
    expect(gatherOutcome(0, ["claim"])).toBeNull();
  });
});
