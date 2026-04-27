import { describe, expect, it } from "vitest";
import { TOULMIN_COLORS, VALIDATION_STATUS_COLORS } from "../colors";

const HEX = /^#[0-9A-Fa-f]{6}$/;

describe("TOULMIN_COLORS", () => {
  it("has all six Toulmin components", () => {
    expect(TOULMIN_COLORS).toHaveProperty("claim");
    expect(TOULMIN_COLORS).toHaveProperty("grounds");
    expect(TOULMIN_COLORS).toHaveProperty("warrant");
    expect(TOULMIN_COLORS).toHaveProperty("backing");
    expect(TOULMIN_COLORS).toHaveProperty("qualifier");
    expect(TOULMIN_COLORS).toHaveProperty("rebuttal");
  });

  it("uses valid hex color format for all components", () => {
    for (const color of Object.values(TOULMIN_COLORS)) {
      expect(color).toMatch(HEX);
    }
  });

  it("matches the canonical design-system hex values", () => {
    expect(TOULMIN_COLORS.claim).toBe("#3B82F6");
    expect(TOULMIN_COLORS.grounds).toBe("#14B8A6");
    expect(TOULMIN_COLORS.warrant).toBe("#F59E0B");
    expect(TOULMIN_COLORS.backing).toBe("#22C55E");
    expect(TOULMIN_COLORS.qualifier).toBe("#9CA3AF");
    expect(TOULMIN_COLORS.rebuttal).toBe("#EF4444");
  });
});

describe("VALIDATION_STATUS_COLORS", () => {
  it("has all four validation statuses", () => {
    expect(VALIDATION_STATUS_COLORS).toHaveProperty("pending");
    expect(VALIDATION_STATUS_COLORS).toHaveProperty("confirmed");
    expect(VALIDATION_STATUS_COLORS).toHaveProperty("modified");
    expect(VALIDATION_STATUS_COLORS).toHaveProperty("rejected");
  });

  it("uses valid hex color format", () => {
    for (const color of Object.values(VALIDATION_STATUS_COLORS)) {
      expect(color).toMatch(HEX);
    }
  });
});
