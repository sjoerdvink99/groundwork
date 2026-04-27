import { describe, expect, it } from "vitest";
import type { ClusterCentroid } from "../clusters";
import type { ProjectedNode } from "../types";
import { buildLabelLayout, gistText, shortLabel, type LabelLayoutInput } from "../labels";

const plot = { left: 0, right: 400, top: 0, bottom: 300 };
const identity = (v: number) => v;

function centroid(x: number, y: number, label: string, memberCount = 5): ClusterCentroid {
  return { clusterId: label, label, count: memberCount, memberCount, x, y };
}

function node(id: string, x: number, y: number): ProjectedNode {
  return {
    id,
    argumentId: `arg-${id}`,
    documentId: "doc",
    componentType: "claim",
    text: `The quick brown fox jumps over the lazy dog for node ${id}`,
    x,
    y,
  } as ProjectedNode;
}

function layout(overrides: Partial<LabelLayoutInput>): ReturnType<typeof buildLabelLayout> {
  return buildLabelLayout({
    centroids: [],
    nodes: [],
    toSx: identity,
    toSy: identity,
    k: 1,
    plot,
    priorityNodeIds: new Set(),
    ...overrides,
  });
}

describe("shortLabel", () => {
  it("takes the head before a colon", () => {
    expect(shortLabel("Coercive Leverage: Energy as Analogical Precedent")).toBe(
      "Coercive Leverage",
    );
  });

  it("truncates long heads at a word boundary", () => {
    expect(shortLabel("Treatment Durability And Off Drug Rebound Dynamics Overall")).toBe(
      "Treatment Durability And Off Drug…",
    );
  });

  it("never ends on a dangling connector", () => {
    expect(shortLabel("Alpha Beta And Gamma Delta", 14)).toBe("Alpha Beta…");
    expect(shortLabel("Alpha Beta & Gamma Delta Epsilon", 12)).toBe("Alpha Beta…");
  });

  it("keeps short labels untouched", () => {
    expect(shortLabel("Causal")).toBe("Causal");
  });
});

describe("gistText", () => {
  it("keeps the first words and elides the rest", () => {
    expect(gistText("one two three four five six seven eight")).toBe(
      "one two three four five six…",
    );
  });
});

describe("buildLabelLayout groups", () => {
  it("places larger groups first and drops colliding smaller ones", () => {
    const result = layout({
      centroids: [centroid(200, 150, "Big", 20), centroid(204, 152, "Small", 3)],
    });
    expect(result.groups.map((g) => g.key)).toEqual(["Big"]);
    expect(result.groups[0].fontSize).toBeGreaterThan(9.5);
  });

  it("culls groups whose anchor is outside the visible plot", () => {
    const result = layout({
      centroids: [centroid(-40, 150, "Off screen"), centroid(200, 150, "Visible")],
    });
    expect(result.groups.map((g) => g.key)).toEqual(["Visible"]);
  });

  it("hides singleton groups", () => {
    const result = layout({ centroids: [centroid(200, 150, "Lonely", 1)] });
    expect(result.groups).toHaveLength(0);
  });

  it("nudges edge-anchored labels fully inside the plot", () => {
    const result = layout({ centroids: [centroid(396, 150, "An edge hugging cluster")] });
    const g = result.groups[0];
    expect(g.sx - g.width / 2).toBeGreaterThanOrEqual(plot.left);
    expect(g.sx + g.width / 2).toBeLessThanOrEqual(plot.right);
  });

  it("dims groups at high zoom but keeps them visible as multi-level context", () => {
    expect(layout({ k: 1 }).groupOpacity).toBe(1);
    expect(layout({ k: 6 }).groupOpacity).toBeCloseTo(0.5);
  });
});

describe("buildLabelLayout gists", () => {
  it("shows no gists at overview zoom", () => {
    const result = layout({ nodes: [node("a", 100, 100)], k: 1 });
    expect(result.gistOpacity).toBe(0);
    expect(result.gists).toHaveLength(0);
  });

  it("reveals gists for visible nodes at detail zoom", () => {
    const result = layout({ nodes: [node("a", 100, 100), node("b", 100, 250)], k: 3 });
    expect(result.gistOpacity).toBe(1);
    expect(result.gists.map((g) => g.id).sort()).toEqual(["a", "b"]);
    expect(result.gists[0].text.endsWith("…")).toBe(true);
  });

  it("prioritizes lit nodes when space is contested", () => {
    const result = layout({
      nodes: [node("dull", 100, 100), node("lit", 102, 101)],
      k: 3,
      priorityNodeIds: new Set(["lit"]),
    });
    expect(result.gists[0].id).toBe("lit");
  });

  it("flips to left placement near the right edge", () => {
    const result = layout({ nodes: [node("edge", 390, 150)], k: 3 });
    expect(result.gists[0].anchor).toBe("end");
  });

  it("skips nodes outside the plot and counts visible ones", () => {
    const result = layout({ nodes: [node("in", 200, 150), node("out", 500, 150)], k: 3 });
    expect(result.gists.map((g) => g.id)).toEqual(["in"]);
    expect(result.visibleNodeCount).toBe(1);
  });

  it("begins revealing gists as soon as the user starts zooming", () => {
    expect(layout({ nodes: [node("a", 100, 100)], k: 1.1 }).gistOpacity).toBe(0);
    expect(layout({ nodes: [node("a", 100, 100)], k: 1.4 }).gistOpacity).toBeGreaterThan(0);
    expect(layout({ nodes: [node("a", 100, 100)], k: 1.9 }).gistOpacity).toBe(1);
  });

  it("labels progressively more nodes the deeper you zoom", () => {
    const nodes = Array.from({ length: 20 }, (_, i) => node(`n${i}`, 50, 10 + i * 14));
    const shallow = layout({ nodes, k: 1.5 }).gists.length;
    const deep = layout({ nodes, k: 4 }).gists.length;
    expect(deep).toBeGreaterThan(shallow);
    expect(deep).toBe(20);
  });

  it("uses terse gists at shallow zoom and fuller gists when deep", () => {
    const words = (text: string) => text.replace(/…$/, "").trim().split(/\s+/).length;
    const shallow = layout({ nodes: [node("a", 100, 100)], k: 1.5 }).gists[0];
    const deep = layout({ nodes: [node("a", 100, 100)], k: 4 }).gists[0];
    expect(words(shallow.text)).toBeLessThan(words(deep.text));
  });
});
