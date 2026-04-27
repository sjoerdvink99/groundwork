import { describe, expect, it } from "vitest";
import { groupIdFromNode, themeNodeId } from "@/stores/workspace-store";
import { FIRST_THEME_Y, nextThemePosition, THEME_COLUMN_X, THEME_ROW_GAP } from "../theme-layout";

describe("nextThemePosition", () => {
  it("places the first theme at the head of the theme column", () => {
    expect(nextThemePosition([])).toEqual({ x: THEME_COLUMN_X, y: FIRST_THEME_Y });
  });

  it("stacks themes down one column left of the evidence column", () => {
    const first = nextThemePosition([]);
    const second = nextThemePosition([first]);
    expect(second).toEqual({ x: THEME_COLUMN_X, y: FIRST_THEME_Y + THEME_ROW_GAP });
    expect(THEME_COLUMN_X).toBeLessThan(0);
  });

  it("stacks below the lowest theme regardless of order", () => {
    const existing = [
      { x: THEME_COLUMN_X, y: FIRST_THEME_Y + 700 },
      { x: THEME_COLUMN_X, y: FIRST_THEME_Y },
    ];
    expect(nextThemePosition(existing).y).toBe(FIRST_THEME_Y + 700 + THEME_ROW_GAP);
  });
});

describe("theme node ids", () => {
  it("round-trips a group id through the node id", () => {
    const id = "abc-123";
    expect(groupIdFromNode(themeNodeId(id))).toBe(id);
  });

  it("returns null for ids that are not theme nodes", () => {
    expect(groupIdFromNode("some-pill-uuid")).toBeNull();
  });
});
