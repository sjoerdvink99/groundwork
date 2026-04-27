import { describe, expect, it } from "vitest";
import { placeTooltip } from "../tooltip-placement";

const VIEWPORT = { width: 1000, height: 800 };

describe("placeTooltip", () => {
  it("sits below and to the right of the cursor when there is room", () => {
    expect(placeTooltip(100, 200, 250, 100, VIEWPORT)).toEqual({ left: 118, top: 218 });
  });

  it("flips to the left when the right edge is close", () => {
    expect(placeTooltip(960, 200, 250, 100, VIEWPORT).left).toBe(960 - 18 - 250);
  });

  it("flips above when the bottom edge is close", () => {
    expect(placeTooltip(100, 780, 250, 100, VIEWPORT).top).toBe(780 - 18 - 100);
  });

  it("stays inside the viewport in the far corner", () => {
    const corner = placeTooltip(VIEWPORT.width, VIEWPORT.height, 250, 100, VIEWPORT);
    expect(corner.left).toBeGreaterThanOrEqual(8);
    expect(corner.left + 250).toBeLessThanOrEqual(VIEWPORT.width - 8);
    expect(corner.top).toBeGreaterThanOrEqual(8);
    expect(corner.top + 100).toBeLessThanOrEqual(VIEWPORT.height - 8);
  });

  it("keeps a tooltip wider than the viewport pinned to the left margin", () => {
    expect(placeTooltip(500, 400, 1200, 100, VIEWPORT).left).toBe(8);
  });
});
