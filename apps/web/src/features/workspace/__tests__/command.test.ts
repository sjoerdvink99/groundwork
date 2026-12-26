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
  const select = (ranked: string[], count: number | null, present: string[] = []) =>
    selectGatherComponents(GRAPH, ranked, count, new Set(present)).map((c) => c.componentId);

  it("keeps the order the search returned", () => {
    expect(select(["g3", "g1", "w2"], null)).toEqual(["g3", "g1", "w2"]);
  });

  it("fills the requested count with components that are not on the canvas yet", () => {
    expect(select(["g1", "g2", "g3"], 1, ["g1"])).toEqual(["g2"]);
  });

  it("ignores ids the graph does not hold", () => {
    expect(select(["gone", "c1"], null)).toEqual(["c1"]);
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
