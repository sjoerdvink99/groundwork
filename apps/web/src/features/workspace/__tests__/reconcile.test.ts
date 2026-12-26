import { describe, expect, it } from "vitest";
import type { CanvasNode } from "../canvas-node";
import { reconcile } from "../useCanvasNodes";

function note(text: string, x = 0): CanvasNode {
  return {
    id: "n",
    type: "authoredComponent",
    position: { x, y: 0 },
    data: {
      label: "W1",
      text,
      componentType: "warrant",
      draftContext: [],
      onChangeText: noop,
      onRemove: noop,
    },
  };
}

function noop() {}

describe("reconcile", () => {
  const context: never[] = [];
  const withContext = (node: CanvasNode): CanvasNode =>
    ({ ...node, data: { ...node.data, draftContext: context } }) as CanvasNode;

  it("returns the same node when nothing changed, so it does not render again", () => {
    const current = { ...withContext(note("a")), selected: true };
    expect(reconcile(withContext(note("a")), current)).toBe(current);
  });

  it("keeps the selection and size when the content changed", () => {
    const measured = { width: 10, height: 20 };
    const current = { ...withContext(note("a")), selected: true, measured };
    const next = reconcile(withContext(note("b")), current);
    expect(next).toMatchObject({ selected: true, measured, data: { text: "b" } });
  });

  it("leaves a node under the pointer while it is dragged", () => {
    const current = { ...withContext(note("a", 40)), dragging: true };
    expect(reconcile(withContext(note("b", 0)), current).position.x).toBe(40);
  });
});
