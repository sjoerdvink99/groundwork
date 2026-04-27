import { describe, expect, it } from "vitest";
import { computeVisibleEdgeLabels } from "../edge-label-layout";
import type { WorkspaceFlowEdge } from "../edges";

const node = (id: string, x: number, y: number) => ({ id, x, y, w: 100, h: 40 });

function edge(id: string, source: string, target: string, label: string): WorkspaceFlowEdge {
  return {
    id,
    source,
    target,
    type: "workspaceEdge",
    data: {
      kind: "stance",
      label,
      color: "#000",
      width: 1,
      dashed: false,
      baseOpacity: 1,
    },
  } as WorkspaceFlowEdge;
}

describe("computeVisibleEdgeLabels", () => {
  it("shows a label whose midpoint sits in open space", () => {
    const nodes = [node("a", 0, 0), node("b", 600, 0)];
    const visible = computeVisibleEdgeLabels(nodes, [edge("e", "a", "b", "supports")], 1);
    expect(visible.has("e")).toBe(true);
  });

  it("hides a label whose midpoint is covered by another node", () => {
    const nodes = [node("a", 0, 0), node("b", 600, 0), node("c", 300, -10)];
    const visible = computeVisibleEdgeLabels(nodes, [edge("e", "a", "b", "supports")], 1);
    expect(visible.has("e")).toBe(false);
  });

  it("hides one of two labels that collide with each other", () => {
    const nodes = [node("a", 0, 0), node("b", 600, 0), node("c", 0, 5), node("d", 600, 5)];
    const edges = [edge("e1", "a", "b", "supports"), edge("e2", "c", "d", "opposes")];
    const visible = computeVisibleEdgeLabels(nodes, edges, 1);
    expect(visible.size).toBe(1);
  });

  it("reveals colliding labels as zoom spreads the nodes apart", () => {
    const nodes = [node("a", 0, 0), node("b", 600, 0), node("c", 0, 5), node("d", 600, 5)];
    const edges = [edge("e1", "a", "b", "supports"), edge("e2", "c", "d", "opposes")];
    expect(computeVisibleEdgeLabels(nodes, edges, 1).size).toBe(1);
    expect(computeVisibleEdgeLabels(nodes, edges, 3).size).toBe(2);
  });

  it("keeps all labels visible before node geometry is known", () => {
    const visible = computeVisibleEdgeLabels([], [edge("e", "a", "b", "supports")], 1);
    expect(visible.has("e")).toBe(true);
  });
});
