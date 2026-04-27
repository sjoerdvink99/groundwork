import { describe, expect, it } from "vitest";
import { DRAWER_DEPTH, resolveAction, resolveDrop, type BalanceCenter } from "../basin";

const centers: BalanceCenter[] = [
  { claimId: "yes", x: 0, y: 0, halfHeight: 40 },
  { claimId: "no", x: 500, y: 0, halfHeight: 40 },
];

describe("resolveDrop", () => {
  it("assigns support when dropped in the drawer above the nearest center", () => {
    expect(resolveDrop({ x: 10, y: -100 }, centers)).toEqual({ claimId: "yes", zone: "support" });
  });

  it("assigns oppose when dropped in the drawer below the nearest center", () => {
    expect(resolveDrop({ x: 10, y: 100 }, centers)).toEqual({ claimId: "yes", zone: "oppose" });
  });

  it("picks the closer center on a spectrum between two claims", () => {
    expect(resolveDrop({ x: 460, y: -100 }, centers)).toEqual({ claimId: "no", zone: "support" });
  });

  it("reports the neutral set-aside band over a center", () => {
    expect(resolveDrop({ x: 0, y: 5 }, centers)).toEqual({ claimId: "yes", zone: "neutral" });
  });

  it("returns null when dropped past the drawer depth", () => {
    expect(resolveDrop({ x: 0, y: 40 + DRAWER_DEPTH + 40 }, centers)).toBeNull();
  });

  it("returns null when dropped outside the drawer width", () => {
    expect(resolveDrop({ x: -300, y: -100 }, centers)).toBeNull();
  });
});

describe("resolveAction", () => {
  it("maps zone hits to stance assignments", () => {
    expect(resolveAction({ claimId: "yes", zone: "support" }, false)).toEqual({
      kind: "assign",
      claimId: "yes",
      stance: "support",
    });
    expect(resolveAction({ claimId: "yes", zone: "oppose" }, true)).toEqual({
      kind: "assign",
      claimId: "yes",
      stance: "attack",
    });
  });

  it("withdraws a piece dropped in the neutral set-aside band", () => {
    expect(resolveAction({ claimId: "yes", zone: "neutral" }, true)).toEqual({ kind: "withdraw" });
    expect(resolveAction({ claimId: "yes", zone: "neutral" }, false)).toEqual({ kind: "withdraw" });
  });

  it("withdraws only when a drag that started inside a basin leaves it", () => {
    expect(resolveAction(null, true)).toEqual({ kind: "withdraw" });
  });

  it("leaves repositioning outside every basin untouched", () => {
    expect(resolveAction(null, false)).toBeNull();
  });
});
