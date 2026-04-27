import { describe, expect, it } from "vitest";
import type { ArgumentSpan, Document } from "@/lib/types";
import { approximateTokens, documentMeta, formatCompact } from "../document-meta";

function span(argumentId: string): ArgumentSpan {
  return { argument_id: argumentId, start: 0, end: 10 };
}

function doc(overrides: Partial<Document> = {}): Document {
  return {
    id: "d1",
    corpus_id: "c1",
    filename: "paper.pdf",
    title: "Paper",
    authors: [],
    year: 2024,
    doi: null,
    source_type: "pdf",
    sentence_count: 36,
    char_count: 46705,
    created_at: "2026-01-01T00:00:00Z",
    publication_date: null,
    retraction_status: "active",
    argument_spans: [span("a"), span("b")],
    ...overrides,
  };
}

describe("formatCompact", () => {
  it("leaves values under a thousand alone", () => {
    expect(formatCompact(0)).toBe("0");
    expect(formatCompact(999)).toBe("999");
  });

  it("keeps one decimal below ten thousand and drops it above", () => {
    expect(formatCompact(1234)).toBe("1.2k");
    expect(formatCompact(9900)).toBe("9.9k");
    expect(formatCompact(54042)).toBe("54k");
  });

  it("switches to millions", () => {
    expect(formatCompact(2_400_000)).toBe("2.4M");
  });
});

describe("approximateTokens", () => {
  it("uses the same four-chars-per-token ratio as the cost estimate", () => {
    expect(approximateTokens(46705)).toBe(11676);
  });
});

describe("documentMeta", () => {
  it("reports sentences, extracted arguments, and approximate tokens", () => {
    expect(documentMeta(doc())).toEqual(["36 sentences", "2 arguments", "~12k tokens"]);
  });

  it("singularizes a lone argument", () => {
    expect(documentMeta(doc({ argument_spans: [span("a")] }))[1]).toBe("1 argument");
  });

  it("says zero arguments rather than hiding an unproductive document", () => {
    expect(documentMeta(doc({ argument_spans: [] }))[1]).toBe("0 arguments");
  });

  it("omits tokens for documents uploaded before char_count existed", () => {
    expect(documentMeta(doc({ char_count: 0 }))).toEqual(["36 sentences", "2 arguments"]);
  });
});
