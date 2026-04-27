import { describe, expect, it } from "vitest";
import { admissible, COMPONENT_KINDS, type NodeKind } from "@/lib/grammar";
import type { ToulminComponentEdge, ToulminComponentNode, ToulminComponentType } from "@/lib/types";
import { dropAuthorOptions, dropCorpusOptions } from "../edge-drop";

const SOURCE_KINDS: NodeKind[] = [...COMPONENT_KINDS, "theme"];

describe("dropAuthorOptions", () => {
  it("only offers admissible relations in the direction it reports", () => {
    for (const sourceKind of SOURCE_KINDS) {
      for (const preferOutgoing of [true, false]) {
        for (const option of dropAuthorOptions(sourceKind, preferOutgoing)) {
          const [source, target] = option.incoming
            ? [option.def.kind, sourceKind]
            : [sourceKind, option.def.kind];
          expect(admissible(option.relation, source, target)).toBe(true);
        }
      }
    }
  });

  it("offers at most one option per authorable kind", () => {
    for (const sourceKind of SOURCE_KINDS) {
      const kinds = dropAuthorOptions(sourceKind, true).map((o) => o.def.kind);
      expect(new Set(kinds).size).toBe(kinds.length);
    }
  });

  it("prefers the drag direction when both directions are admissible", () => {
    const outgoing = dropAuthorOptions("claim", true).find((o) => o.def.kind === "claim");
    const incoming = dropAuthorOptions("claim", false).find((o) => o.def.kind === "claim");
    expect(outgoing?.incoming).toBe(false);
    expect(incoming?.incoming).toBe(true);
  });

  it("offers the classic Toulmin components into a claim", () => {
    const options = dropAuthorOptions("claim", false);
    const byKind = new Map(options.map((o) => [o.def.kind, o]));
    expect(byKind.get("grounds")?.relation).toBe("GROUNDS_FOR");
    expect(byKind.get("warrant")?.relation).toBe("WARRANTS");
    expect(byKind.get("qualifier")?.relation).toBe("QUALIFIES");
    expect(byKind.get("rebuttal")?.relation).toBe("REBUTS");
  });

  it("offers a claim grounded by a theme", () => {
    const option = dropAuthorOptions("theme", true).find((o) => o.def.kind === "claim");
    expect(option?.relation).toBe("GROUNDS_FOR");
    expect(option?.incoming).toBe(false);
  });
});

function component(
  id: string,
  componentType: ToulminComponentType,
  argumentId: string,
): ToulminComponentNode {
  return {
    id,
    component_type: componentType,
    text: `${id} text`,
    argument_id: argumentId,
    document_id: "doc",
  };
}

const GRAPH_NODES = [
  component("c1", "claim", "a1"),
  component("g1", "grounds", "a1"),
  component("w1", "warrant", "a1"),
  component("r1", "rebuttal", "a1"),
  component("c2", "claim", "a2"),
  component("g2", "grounds", "a2"),
];

const GRAPH_EDGES: ToulminComponentEdge[] = [
  { source_id: "g1", target_id: "c1", edge_type: "GROUNDS_FOR" },
  { source_id: "w1", target_id: "c1", edge_type: "WARRANTS" },
  { source_id: "r1", target_id: "c1", edge_type: "REBUTS" },
  { source_id: "c2", target_id: "c1", edge_type: "CONTENDS" },
  { source_id: "g2", target_id: "c2", edge_type: "GROUNDS_FOR" },
];

describe("dropCorpusOptions", () => {
  it("offers every unplaced neighbour with its recorded relation and direction", () => {
    const options = dropCorpusOptions("c1", GRAPH_NODES, GRAPH_EDGES, new Set(["c1"]));
    expect(options.map((o) => o.component.id)).toEqual(["g1", "w1", "r1", "c2"]);
    expect(options.every((o) => o.incoming)).toBe(true);
    expect(options.find((o) => o.component.id === "w1")?.relation).toBe("WARRANTS");
  });

  it("reports outgoing neighbours in the direction the corpus records", () => {
    const options = dropCorpusOptions("g2", GRAPH_NODES, GRAPH_EDGES, new Set(["g2"]));
    expect(options).toHaveLength(1);
    expect(options[0].component.id).toBe("c2");
    expect(options[0].incoming).toBe(false);
  });

  it("sorts same-argument neighbours ahead of cross-argument ones", () => {
    const options = dropCorpusOptions("c1", GRAPH_NODES, GRAPH_EDGES, new Set(["c1"]));
    expect(options.map((o) => o.sameArgument)).toEqual([true, true, true, false]);
  });

  it("skips components already on the canvas", () => {
    const options = dropCorpusOptions("c1", GRAPH_NODES, GRAPH_EDGES, new Set(["c1", "g1", "c2"]));
    expect(options.map((o) => o.component.id)).toEqual(["w1", "r1"]);
  });

  it("offers nothing for a node that is not a corpus component", () => {
    expect(dropCorpusOptions("authored:x", GRAPH_NODES, GRAPH_EDGES, new Set())).toEqual([]);
  });
});
