import { describe, expect, it } from "vitest";
import { computeRelayout, type RelayoutEdge, type RelayoutNode } from "../relayout";

function n(id: string, width = 200, height = 100): RelayoutNode {
  return { id, width, height };
}

function overlaps(
  a: { x: number; y: number },
  b: { x: number; y: number },
  sa: RelayoutNode,
  sb: RelayoutNode,
): boolean {
  return (
    a.x < b.x + sb.width && b.x < a.x + sa.width && a.y < b.y + sb.height && b.y < a.y + sa.height
  );
}

describe("computeRelayout", () => {
  it("places every node without overlap", () => {
    const nodes = [n("a"), n("b"), n("c", 360, 240), n("d"), n("e")];
    const edges: RelayoutEdge[] = [
      { source: "a", target: "b" },
      { source: "b", target: "c" },
      { source: "d", target: "b" },
    ];
    const positions = computeRelayout(nodes, edges);

    expect(positions.size).toBe(nodes.length);
    for (const first of nodes) {
      for (const second of nodes) {
        if (first.id >= second.id) continue;
        expect(overlaps(positions.get(first.id)!, positions.get(second.id)!, first, second)).toBe(
          false,
        );
      }
    }
  });

  it("layers nodes left to right along edge direction", () => {
    const positions = computeRelayout(
      [n("grounds"), n("claim"), n("result")],
      [
        { source: "grounds", target: "claim" },
        { source: "claim", target: "result" },
      ],
    );
    expect(positions.get("grounds")!.x).toBeLessThan(positions.get("claim")!.x);
    expect(positions.get("claim")!.x).toBeLessThan(positions.get("result")!.x);
  });

  it("survives cycles", () => {
    const positions = computeRelayout(
      [n("a"), n("b"), n("c")],
      [
        { source: "a", target: "b" },
        { source: "b", target: "c" },
        { source: "c", target: "a" },
      ],
    );
    expect(positions.size).toBe(3);
  });

  it("separates disconnected components vertically", () => {
    const positions = computeRelayout(
      [n("a"), n("b"), n("c"), n("d")],
      [
        { source: "a", target: "b" },
        { source: "c", target: "d" },
      ],
    );
    const firstBottom = Math.max(positions.get("a")!.y, positions.get("b")!.y) + 100;
    expect(Math.min(positions.get("c")!.y, positions.get("d")!.y)).toBeGreaterThan(firstBottom);
  });

  it("packs isolated nodes into rows below the graph", () => {
    const nodes = [n("a"), n("b"), ...Array.from({ length: 8 }, (_, i) => n(`solo${i}`))];
    const positions = computeRelayout(nodes, [{ source: "a", target: "b" }]);
    const graphBottom = Math.max(positions.get("a")!.y, positions.get("b")!.y);
    for (let i = 0; i < 8; i += 1) {
      expect(positions.get(`solo${i}`)!.y).toBeGreaterThan(graphBottom);
    }
    const rows = new Set(Array.from({ length: 8 }, (_, i) => positions.get(`solo${i}`)!.y));
    expect(rows.size).toBeGreaterThan(1);
  });

  it("is deterministic", () => {
    const nodes = [n("a"), n("b"), n("c")];
    const edges = [{ source: "a", target: "b" }];
    expect(computeRelayout(nodes, edges)).toEqual(computeRelayout(nodes, edges));
  });
});
