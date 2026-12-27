import { describe, expect, it } from "vitest";
import type { MarkedText, ReaderPassage } from "@/lib/types";
import { claimsFor, sourceSpan } from "../selection";

const REPAIRED: MarkedText = {
  text: "The efficacy rose.",
  source: [
    { at: 0, offset: 100 },
    { at: 6, offset: 107 },
  ],
  marks: [],
};

function passage(argument_id: string, start: number, end: number, has_warrant = true) {
  return { argument_id, start, end, has_warrant, claim: argument_id } satisfies ReaderPassage;
}

describe("sourceSpan", () => {
  it("counts the characters that cleaning removed", () => {
    expect(sourceSpan(REPAIRED, 4, 12)).toEqual({ start: 104, end: 113 });
  });

  it("leaves out spaces at the edges of a selection", () => {
    expect(sourceSpan(REPAIRED, 3, 13)).toEqual({ start: 104, end: 113 });
  });

  it("completes a word that is only partly selected", () => {
    expect(sourceSpan(REPAIRED, 5, 9)).toEqual({ start: 104, end: 113 });
  });

  it("finds nothing in an empty selection or in text without a source", () => {
    expect(sourceSpan(REPAIRED, 3, 4)).toBeNull();
    expect(sourceSpan({ ...REPAIRED, source: [] }, 0, 3)).toBeNull();
  });

  it("refuses a selection whose parts are out of document order", () => {
    const joined = {
      text: "left right",
      source: [
        { at: 0, offset: 50 },
        { at: 5, offset: 10 },
      ],
      marks: [],
    };
    expect(sourceSpan(joined, 0, 10)).toBeNull();
  });
});

describe("claimsFor", () => {
  const passages = [passage("far", 900, 950), passage("near", 210, 260, false)];
  const span = { start: 100, end: 200 };

  it("lists the nearest claim first", () => {
    expect(claimsFor("grounds", passages, span).map((p) => p.argument_id)).toEqual(["near", "far"]);
  });

  it("offers backing only to arguments with a warrant", () => {
    expect(claimsFor("backing", passages, span).map((p) => p.argument_id)).toEqual(["far"]);
  });
});
