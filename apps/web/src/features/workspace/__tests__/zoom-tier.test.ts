import { describe, expect, it } from "vitest";
import { tierFor } from "../zoom-tier";

describe("tierFor", () => {
  it("returns full detail near the top zoom on standard density", () => {
    expect(tierFor(1.0, "standard")).toBe("full");
    expect(tierFor(0.7, "standard")).toBe("mid");
    expect(tierFor(0.4, "standard")).toBe("min");
    expect(tierFor(0.2, "standard")).toBe("overview");
  });

  it("compact simplifies to shapes at a higher zoom than standard", () => {
    expect(tierFor(0.4, "standard")).toBe("min");
    expect(tierFor(0.4, "compact")).toBe("overview");
    expect(tierFor(1.0, "compact")).not.toBe("full");
  });

  it("detailed keeps full cards to a lower zoom than standard", () => {
    expect(tierFor(0.7, "standard")).toBe("mid");
    expect(tierFor(0.7, "detailed")).toBe("full");
  });

  it("keeps tier boundaries monotonic for every density", () => {
    for (const density of ["detailed", "standard", "compact"] as const) {
      const order = { overview: 0, min: 1, mid: 2, full: 3 };
      let prev = -1;
      for (const zoom of [0.1, 0.3, 0.5, 0.7, 0.9, 1.2, 1.6]) {
        const rank = order[tierFor(zoom, density)];
        expect(rank).toBeGreaterThanOrEqual(prev);
        prev = rank;
      }
    }
  });
});
