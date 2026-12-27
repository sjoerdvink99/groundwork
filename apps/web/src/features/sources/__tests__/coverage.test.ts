import { describe, expect, it } from "vitest";
import type { ArgumentSpan } from "@/lib/types";
import { documentCoverage } from "../coverage";

function passage(argumentId: string, start: number, end: number): ArgumentSpan {
  return { argument_id: argumentId, start, end };
}

describe("documentCoverage", () => {
  it("places each passage at its share of the document", () => {
    const { segments, extent } = documentCoverage(
      [passage("a", 0, 100), passage("b", 900, 1000)],
      0,
    );
    expect(extent).toBe(1000);
    expect(segments[0]).toEqual({ argumentId: "a", offset: 0, size: 0.1 });
    expect(segments[1]).toEqual({ argumentId: "b", offset: 0.9, size: 0.1 });
  });

  it("orders passages by position regardless of input order", () => {
    const { segments } = documentCoverage([passage("b", 500, 600), passage("a", 0, 100)], 1000);
    expect(segments.map((s) => s.argumentId)).toEqual(["a", "b"]);
  });

  it("reports the fraction of the document that carries an argument", () => {
    const { coveredFraction } = documentCoverage(
      [passage("a", 0, 250), passage("b", 750, 1000)],
      1000,
    );
    expect(coveredFraction).toBeCloseTo(0.5, 10);
  });

  it("counts overlapping passages once", () => {
    const { coveredFraction } = documentCoverage(
      [passage("a", 0, 600), passage("b", 400, 1000)],
      1000,
    );
    expect(coveredFraction).toBeCloseTo(1, 10);
  });

  it("finds the largest stretch with nothing extracted", () => {
    const { largestGap } = documentCoverage(
      [passage("a", 0, 100), passage("b", 200, 300), passage("c", 800, 1000)],
      1000,
    );
    expect(largestGap).toEqual({ offset: 0.3, size: 0.5 });
  });

  it("counts the text after the last passage", () => {
    const { coveredFraction, largestGap } = documentCoverage([passage("a", 0, 250)], 1000);
    expect(coveredFraction).toBe(0.25);
    expect(largestGap).toEqual({ offset: 0.25, size: 0.75 });
  });

  it("has no gap when extraction starts at the top and never breaks", () => {
    expect(documentCoverage([passage("a", 0, 1000)], 1000).largestGap).toBeNull();
  });

  it("keeps a very short passage visible", () => {
    const { segments } = documentCoverage([passage("a", 0, 1), passage("b", 0, 10000)], 10000);
    expect(segments[0].size).toBeGreaterThan(0.001);
  });

  it("returns nothing for a document with no extracted passages", () => {
    expect(documentCoverage([], 1000)).toEqual({
      segments: [],
      extent: 1000,
      coveredFraction: 0,
      largestGap: null,
    });
  });

  it("ignores passages with an empty span", () => {
    expect(documentCoverage([passage("a", 40, 40)], 1000).segments).toHaveLength(0);
  });
});
