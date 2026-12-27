import { describe, expect, it } from "vitest";
import type { MarkedText, TableElement } from "@/lib/types";
import { componentIdsIn, runsOf } from "../marks";

function marked(text: string, ...marks: [string, number, number][]): MarkedText {
  return {
    text,
    source: [{ at: 0, offset: 0 }],
    marks: marks.map(([component_id, start, end]) => ({ component_id, start, end })),
  };
}

function runs(content: MarkedText): [string, string[]][] {
  return runsOf(content).map((run) => [run.text, run.componentIds]);
}

describe("runsOf", () => {
  it("keeps text without marks whole", () => {
    expect(runs(marked("plain text"))).toEqual([["plain text", []]]);
  });

  it("splits around a mark", () => {
    expect(runs(marked("a claim here", ["c", 2, 7]))).toEqual([
      ["a ", []],
      ["claim", ["c"]],
      [" here", []],
    ]);
  });

  it("puts the shortest of overlapping marks first", () => {
    expect(runs(marked("may improve", ["claim", 0, 11], ["qualifier", 0, 3]))).toEqual([
      ["may", ["qualifier", "claim"]],
      [" improve", ["claim"]],
    ]);
  });

  it("returns nothing for empty text", () => {
    expect(runsOf(marked(""))).toEqual([]);
  });
});

describe("componentIdsIn", () => {
  it("collects each component of a table once", () => {
    const table: TableElement = {
      kind: "table",
      start: 0,
      page: 1,
      caption: marked("Table 1", ["a", 0, 5]),
      header: [],
      rows: [
        {
          is_group: false,
          cells: [
            { columns: 1, content: marked("Male", ["b", 0, 4]) },
            { columns: 1, content: marked("58", ["b", 0, 2]) },
          ],
        },
      ],
      notes: [],
      component_ids: ["whole"],
    };
    expect(componentIdsIn(table)).toEqual(["whole", "a", "b"]);
  });
});
