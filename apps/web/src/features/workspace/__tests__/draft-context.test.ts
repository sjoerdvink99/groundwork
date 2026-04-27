import { describe, expect, it } from "vitest";
import type { ToulminComponentType } from "@/lib/types";
import type { ManualEdge, WorkspaceNode } from "@/stores/workspace-store";
import { buildDraftContexts } from "../draft-context";

function node(id: string, componentType: ToulminComponentType, text: string): WorkspaceNode {
  return {
    id,
    componentId: `authored:${id}`,
    argumentId: `authored:${id}`,
    componentType,
    text,
    x: 0,
    y: 0,
    origin: "authored",
  };
}

function edge(id: string, source: string, target: string): ManualEdge {
  return { id, source, target, relation: "GROUNDS_FOR" };
}

describe("buildDraftContexts", () => {
  it("gives each linked node its neighbour's kind and text, in both directions", () => {
    const nodes = [node("g", "grounds", "Yields fell in three regions."), node("c", "claim", "")];
    const contexts = buildDraftContexts(nodes, [edge("e1", "g", "c")]);
    expect(contexts.get("c")).toEqual([{ kind: "grounds", text: "Yields fell in three regions." }]);
    expect(contexts.has("g")).toBe(false);
  });

  it("skips neighbours with no text yet", () => {
    const nodes = [node("g", "grounds", "   "), node("c", "claim", "Something.")];
    const contexts = buildDraftContexts(nodes, [edge("e1", "g", "c")]);
    expect(contexts.has("c")).toBe(false);
    expect(contexts.get("g")).toEqual([{ kind: "claim", text: "Something." }]);
  });

  it("ignores edges whose endpoints are gone", () => {
    const contexts = buildDraftContexts([node("c", "claim", "x")], [edge("e1", "c", "missing")]);
    expect(contexts.size).toBe(0);
  });

  it("caps a hub node's context", () => {
    const hub = node("hub", "claim", "");
    const spokes = Array.from({ length: 9 }, (_, i) => node(`g${i}`, "grounds", `finding ${i}`));
    const edges = spokes.map((s, i) => edge(`e${i}`, s.id, hub.id));
    expect(buildDraftContexts([hub, ...spokes], edges).get("hub")).toHaveLength(6);
  });
});
