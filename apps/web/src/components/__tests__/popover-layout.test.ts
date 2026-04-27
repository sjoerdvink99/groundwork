import { describe, expect, it } from "vitest";
import {
  computePopoverLayout,
  MIN_POPOVER_HEIGHT,
  VIEWPORT_MARGIN,
  type AnchorRect,
} from "../popover-layout";

const VIEWPORT = { width: 1440, height: 900 };
const OFFSET = 6;

function anchor(partial: Partial<AnchorRect>): AnchorRect {
  return { top: 100, bottom: 124, left: 40, right: 64, ...partial };
}

function layout(
  a: AnchorRect,
  contentHeight: number,
  width = 300,
  align: "left" | "right" = "left",
) {
  return computePopoverLayout({
    anchor: a,
    viewport: VIEWPORT,
    contentHeight,
    width,
    align,
    offset: OFFSET,
  });
}

describe("computePopoverLayout", () => {
  it("drops downward when there is room below", () => {
    const a = anchor({ top: 100, bottom: 124 });
    const result = layout(a, 320);

    expect(result.dropDown).toBe(true);
    expect(result.top).toBe(a.bottom + OFFSET);
  });

  it("flips above the anchor when the content would run off the bottom", () => {
    const a = anchor({ top: 840, bottom: 864 });
    const result = layout(a, 320);

    expect(result.dropDown).toBe(false);
    expect(result.top).toBe(a.top - OFFSET - 320);
    expect(result.top + 320).toBeLessThanOrEqual(a.top - OFFSET);
  });

  it("never places the panel below the viewport when flipped", () => {
    const a = anchor({ top: 870, bottom: 894 });
    const result = layout(a, 600);

    expect(result.top).toBeGreaterThanOrEqual(VIEWPORT_MARGIN);
    expect(result.top + Math.min(600, result.maxHeight)).toBeLessThanOrEqual(VIEWPORT.height);
  });

  it("caps maxHeight to the available side and scrolls instead of overflowing", () => {
    const a = anchor({ top: 700, bottom: 724 });
    const result = layout(a, 2000);

    expect(result.maxHeight).toBeLessThanOrEqual(VIEWPORT.height);
    expect(result.maxHeight).toBeGreaterThanOrEqual(MIN_POPOVER_HEIGHT);
  });

  it("keeps a usable minimum height when both sides are cramped", () => {
    const result = computePopoverLayout({
      anchor: anchor({ top: 40, bottom: 64 }),
      viewport: { width: 1440, height: 120 },
      contentHeight: 400,
      width: 300,
      align: "left",
      offset: OFFSET,
    });

    expect(result.maxHeight).toBe(MIN_POPOVER_HEIGHT);
  });

  it("prefers the roomier side on a tie-break toward below", () => {
    const a = anchor({ top: 450, bottom: 474 });
    expect(layout(a, 5000).dropDown).toBe(false);
  });

  it("left-aligns to the anchor's left edge", () => {
    const a = anchor({ left: 200, right: 224 });
    expect(layout(a, 200, 300, "left").left).toBe(200);
  });

  it("right-aligns to the anchor's right edge", () => {
    const a = anchor({ left: 900, right: 924 });
    expect(layout(a, 200, 300, "right").left).toBe(924 - 300);
  });

  it("clamps a right-aligned panel that would run off the left edge", () => {
    const a = anchor({ left: 10, right: 34 });
    expect(layout(a, 200, 300, "right").left).toBe(VIEWPORT_MARGIN);
  });

  it("clamps a left-aligned panel that would run off the right edge", () => {
    const a = anchor({ left: 1400, right: 1424 });
    const result = layout(a, 200, 300, "left");

    expect(result.left).toBe(VIEWPORT.width - 300 - VIEWPORT_MARGIN);
    expect(result.left + 300).toBeLessThanOrEqual(VIEWPORT.width);
  });

  it("keeps a panel wider than the viewport pinned to the margin", () => {
    const result = computePopoverLayout({
      anchor: anchor({}),
      viewport: { width: 320, height: 900 },
      contentHeight: 200,
      width: 400,
      align: "left",
      offset: OFFSET,
    });

    expect(result.left).toBe(VIEWPORT_MARGIN);
  });

  it("places the bottom-left canvas control upward and on screen", () => {
    const a = anchor({ top: 848, bottom: 872, left: 12, right: 36 });
    const result = layout(a, 340);

    expect(result.dropDown).toBe(false);
    expect(result.top).toBeGreaterThanOrEqual(VIEWPORT_MARGIN);
    expect(result.left).toBe(12);
  });
});
