import { describe, expect, it } from "vitest";
import { topTermsPerGroup } from "../tfidf";

describe("topTermsPerGroup", () => {
  it("labels each group with its distinctive terms, not terms shared across all groups", () => {
    const docs = new Map([
      ["a", "semiconductor export controls semiconductor policy"],
      ["b", "climate emissions climate targets policy"],
      ["c", "tariffs trade trade agreement policy"],
    ]);
    const labels = topTermsPerGroup(docs, 2);
    expect(labels.get("a")?.toLowerCase()).toContain("semiconductor");
    expect(labels.get("b")?.toLowerCase()).toContain("climate");
    expect(labels.get("c")?.toLowerCase()).toContain("trade");
    // "policy" appears in every group (idf ≈ 0) so it must never be the label
    for (const label of labels.values()) expect(label.toLowerCase()).not.toContain("policy");
  });

  it("drops stopwords and short tokens", () => {
    const labels = topTermsPerGroup(new Map([["x", "the of a an quantum entanglement"]]), 2);
    expect(labels.get("x")?.toLowerCase()).toContain("quantum");
    expect(labels.get("x")?.toLowerCase()).not.toContain("the");
  });

  it("skips groups with no usable tokens", () => {
    const labels = topTermsPerGroup(new Map([["empty", "a of the"]]), 2);
    expect(labels.has("empty")).toBe(false);
  });
});
