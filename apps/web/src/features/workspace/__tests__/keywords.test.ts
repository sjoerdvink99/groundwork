import { describe, expect, it } from "vitest";
import { keywordsByNode } from "../keywords";

describe("keywordsByNode", () => {
  it("privileges terms distinctive to a document over corpus-wide ones", () => {
    const kw = keywordsByNode([
      { id: "a", text: "permafrost thaw releases methane across the tundra" },
      { id: "b", text: "methane emissions rise across warming regions" },
      { id: "c", text: "methane concentration grows across the atmosphere" },
    ]);
    expect(kw.get("a")).toContain("permafrost");
    expect(kw.get("a")).not.toContain("methane");
  });

  it("drops stopwords and short tokens", () => {
    const kw = keywordsByNode([{ id: "a", text: "the sea ice is at a low" }], 3);
    expect(kw.get("a")).not.toContain("the");
    expect(kw.get("a")).not.toContain("is");
    expect(kw.get("a")).toEqual(expect.arrayContaining(["ice"]));
  });

  it("falls back to term frequency for a single document", () => {
    const kw = keywordsByNode([{ id: "a", text: "warming warming warming coastline erosion" }]);
    expect(kw.get("a")?.[0]).toBe("warming");
  });

  it("returns an empty list for text with no usable tokens", () => {
    const kw = keywordsByNode([{ id: "a", text: "a to of in" }]);
    expect(kw.get("a")).toEqual([]);
  });

  it("caps the number of keywords per node", () => {
    const kw = keywordsByNode([{ id: "a", text: "alpha beta gamma delta epsilon zeta" }], 2);
    expect(kw.get("a")).toHaveLength(2);
  });
});
