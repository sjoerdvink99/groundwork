import { describe, expect, it } from "vitest";
import type { WorkspaceResult } from "@/stores/workspace-store";
import { leadingClaim, retestOperation, type ClaimStats } from "../claim-stats";

function stat(resultId: string, supportCount: number, attackCount = 0): ClaimStats {
  return {
    resultId,
    testedText: "",
    supportCount,
    attackCount,
    stances: new Map(),
    matchSignature: "",
    argumentIds: [],
  };
}

function result(id: string, operation: string): WorkspaceResult {
  return {
    id,
    operation,
    label: operation,
    argumentIds: [],
    sourcePillIds: null,
    citationMap: {},
    payload: null,
    text: "",
    status: "done",
    reasoning: [],
    matchSignature: "",
    x: 0,
    y: 0,
  };
}

describe("leadingClaim", () => {
  it("returns the claim with the strongest tally and its lead over the runner-up", () => {
    const stats = new Map([
      ["a", stat("r1", 4, 1)],
      ["b", stat("r1", 1, 1)],
      ["c", stat("r1", 2, 0)],
    ]);
    expect(leadingClaim(["a", "b", "c"], stats)).toEqual({ id: "a", margin: 1 });
  });

  it("returns null with fewer than two tested claims", () => {
    const stats = new Map([["a", stat("r1", 3)]]);
    expect(leadingClaim(["a", "b"], stats)).toBeNull();
  });

  it("returns null on a tie or a net-zero field", () => {
    expect(
      leadingClaim(
        ["a", "b"],
        new Map([
          ["a", stat("r1", 2, 1)],
          ["b", stat("r1", 2, 1)],
        ]),
      ),
    ).toBeNull();
    expect(
      leadingClaim(
        ["a", "b"],
        new Map([
          ["a", stat("r1", 1, 1)],
          ["b", stat("r1", 0, 0)],
        ]),
      ),
    ).toBeNull();
  });
});

describe("retestOperation", () => {
  it("re-runs the weigh when a stale claim was last weighed together", () => {
    const stats = new Map([
      ["a", stat("weigh-1", 0.6)],
      ["b", stat("weigh-1", 0.3)],
    ]);
    const results = [result("weigh-1", "weigh")];
    expect(retestOperation(["a"], stats, results, 2)).toBe("weigh");
  });

  it("re-runs evidence per claim when stale claims were tested individually", () => {
    const stats = new Map([
      ["a", stat("ev-1", 0.6)],
      ["b", stat("ev-2", 0.3)],
    ]);
    const results = [result("ev-1", "evidence"), result("ev-2", "evidence")];
    expect(retestOperation(["a", "b"], stats, results, 2)).toBe("evidence");
  });

  it("never weighs a single claim", () => {
    const stats = new Map([["a", stat("weigh-1", 0.6)]]);
    const results = [result("weigh-1", "weigh")];
    expect(retestOperation(["a"], stats, results, 1)).toBe("evidence");
  });
});
