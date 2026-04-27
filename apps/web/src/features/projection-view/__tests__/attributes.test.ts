import { describe, expect, it } from "vitest";
import {
  attribute,
  availableAttributes,
  buildColorScale,
  buildScale,
  DEFAULT_ENCODING,
  type EncodeContext,
} from "../attributes";
import { encodePanel } from "../layout";
import type { ProjectedNode } from "../types";

function node(overrides: Partial<ProjectedNode>): ProjectedNode {
  return {
    id: overrides.id ?? "n",
    argumentId: overrides.argumentId ?? "a",
    documentId: overrides.documentId ?? "doc",
    componentType: overrides.componentType ?? "claim",
    text: "",
    semanticX: overrides.semanticX ?? 0.5,
    semanticY: overrides.semanticY ?? 0.5,
    x: 0.5,
    y: 0.5,
    ...overrides,
  };
}

const ctx: EncodeContext = {
  lensStances: null,
  clusterOf: (n) => n.topicClusterId ?? null,
  clusterLabel: (id) => `Topic ${id}`,
  documentLabel: (id) => `Doc ${id}`,
};

describe("buildScale", () => {
  it("places categorical values in evenly spaced, ordered bands", () => {
    const nodes = [
      node({ id: "1", componentType: "claim", claimType: "empirical" }),
      node({ id: "2", componentType: "claim", claimType: "normative" }),
      node({ id: "3", componentType: "claim", claimType: "empirical" }),
    ];
    const scale = buildScale(attribute("subtype"), nodes, ctx);
    const p1 = scale.position(nodes[0]);
    const p2 = scale.position(nodes[1]);
    expect(p1).not.toBeNull();
    expect(p2).not.toBeNull();
    expect(p1).toBe(scale.position(nodes[2]));
    expect(p1).not.toBe(p2);
    expect(scale.ticks.length).toBe(2);
  });

  it("respects the declared ordinal domain order", () => {
    const nodes = [
      node({ id: "1", componentType: "warrant", validationStatus: "confirmed" }),
      node({ id: "2", componentType: "warrant", validationStatus: "rejected" }),
    ];
    const scale = buildScale(attribute("validation"), nodes, ctx);
    const rejected = scale.position(nodes[1])!;
    const confirmed = scale.position(nodes[0])!;
    expect(rejected).toBeLessThan(confirmed);
    expect(scale.ticks.map((t) => t.label)).toEqual(["Rejected", "Confirmed"]);
  });

  it("normalizes temporal values between min and max", () => {
    const nodes = [
      node({ id: "1", validFrom: "2020-01-01" }),
      node({ id: "2", validFrom: "2021-01-01" }),
      node({ id: "3", validFrom: "2022-01-01" }),
    ];
    const scale = buildScale(attribute("time"), nodes, ctx);
    const first = scale.position(nodes[0])!;
    const mid = scale.position(nodes[1])!;
    const last = scale.position(nodes[2])!;
    expect(first).toBeLessThan(mid);
    expect(mid).toBeLessThan(last);
  });

  it("returns null position for nodes missing the attribute value", () => {
    const scale = buildScale(attribute("time"), [node({ validFrom: null })], ctx);
    expect(scale.position(node({ validFrom: null }))).toBeNull();
  });
});

describe("availableAttributes", () => {
  it("always offers semantic axes and only data-backed attributes for the space", () => {
    const nodes = [node({ componentType: "claim", claimType: "empirical" })];
    const ids = availableAttributes("claims", nodes, ctx).map((a) => a.id);
    expect(ids).toContain("semantic-x");
    expect(ids).toContain("semantic-y");
    expect(ids).toContain("subtype");
    expect(ids).not.toContain("validation");
    expect(ids).not.toContain("time");
  });

  it("excludes stance when no lens is active", () => {
    const nodes = [node({})];
    const ids = availableAttributes("claims", nodes, ctx).map((a) => a.id);
    expect(ids).not.toContain("stance");
  });
});

describe("buildColorScale", () => {
  it("assigns a stable distinct color per categorical key with matching legend keys", () => {
    const nodes = [
      node({ id: "1", componentType: "claim", claimType: "empirical" }),
      node({ id: "2", componentType: "claim", claimType: "normative" }),
      node({ id: "3", componentType: "claim", claimType: "empirical" }),
    ];
    const scale = buildColorScale(attribute("subtype"), nodes, ctx);
    expect(scale.colorOf(nodes[0])).toBe(scale.colorOf(nodes[2]));
    expect(scale.colorOf(nodes[0])).not.toBe(scale.colorOf(nodes[1]));
    expect(scale.keyOf(nodes[0])).toBe("empirical");
    expect(new Set(scale.legend.map((l) => l.key))).toEqual(new Set(["empirical", "normative"]));
    expect(scale.continuous).toBe(false);
  });

  it("produces a continuous ramp for temporal color", () => {
    const nodes = [node({ validFrom: "2020-01-01" }), node({ validFrom: "2022-01-01" })];
    const scale = buildColorScale(attribute("time"), nodes, ctx);
    expect(scale.continuous).toBe(true);
    expect(scale.legend).toHaveLength(2);
    expect(scale.colorOf(nodes[0])).not.toBe(scale.colorOf(nodes[1]));
  });

  it("returns null color for nodes without the value", () => {
    const scale = buildColorScale(attribute("subtype"), [node({ claimType: null })], ctx);
    expect(scale.colorOf(node({ claimType: null }))).toBeNull();
  });
});

describe("encodePanel", () => {
  it("defaults to the semantic projection coordinates", () => {
    const n = node({ semanticX: 0.3, semanticY: 0.7 });
    const { nodes } = encodePanel([n], DEFAULT_ENCODING, ctx);
    expect(nodes[0].x).toBeCloseTo(0.3);
    expect(nodes[0].y).toBeCloseTo(0.7);
  });

  it("re-encodes x from a categorical attribute, keeping semantic fallback for missing values", () => {
    const nodes = [
      node({ id: "1", componentType: "claim", claimType: "empirical", semanticX: 0.1 }),
      node({ id: "2", componentType: "claim", claimType: null, semanticX: 0.9 }),
    ];
    const { nodes: out } = encodePanel(nodes, { ...DEFAULT_ENCODING, x: "subtype" }, ctx);
    expect(out[0].x).not.toBeCloseTo(0.1);
    expect(out[1].x).toBeCloseTo(0.9);
    expect(out[0].y).toBeCloseTo(0.5);
  });
});
