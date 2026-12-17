import { describe, expect, it } from "vitest";
import { admissible, AUTHORABLE_EDGES, type NodeKind } from "@/lib/grammar";
import type {
  EvidencePayload,
  EvidencePiece,
  OperationResultPayload,
  ToulminComponentType,
} from "@/lib/types";
import {
  applyOperation,
  curationRecords,
  emptyWorkspace,
  groupIdFromNode,
  matchSignature,
  operationRecord,
  themeNodeId,
  verdictSignature,
  type OperationRecord,
  type Workspace,
  type WorkspaceNodeInput,
  type WorkspaceResult,
} from "../workspace-ops";

function input(
  componentId: string,
  argumentId: string,
  componentType: ToulminComponentType,
  overrides: Partial<WorkspaceNodeInput> = {},
): WorkspaceNodeInput {
  return {
    id: `node:${componentId}`,
    componentId,
    argumentId,
    componentType,
    text: componentId,
    origin: "substrate",
    ...overrides,
  };
}

function result(overrides: Partial<WorkspaceResult> = {}): WorkspaceResult {
  return {
    id: "r1",
    operation: "evidence",
    label: "Marshal evidence",
    argumentIds: [],
    sourcePillIds: null,
    citationMap: {},
    payload: null,
    text: "",
    status: "done",
    reasoning: [],
    matchSignature: "",
    x: 0,
    y: 0,
    ...overrides,
  };
}

function evidencePayload(): EvidencePayload {
  const piece = (argumentId: string, stance: "support" | "attack") => ({
    argument_id: argumentId,
    handle: "",
    text: argumentId,
    stance,
    confidence: 0.8,
    rationale: "",
  });
  return {
    type: "evidence",
    hypothesis: { id: "h1", text: "claim under test" },
    supporting: [piece("a1", "support"), piece("a2", "support")],
    opposing: [piece("a3", "attack")],
    evidence_pool_size: 3,
  };
}

function endpointKind(ws: Workspace, id: string): NodeKind | null {
  if (groupIdFromNode(id)) return "theme";
  return ws.nodes.find((n) => n.id === id)?.componentType ?? null;
}

function wellFormednessViolations(ws: Workspace): string[] {
  const violations: string[] = [];
  const seenComponents = new Set<string>();
  for (const node of ws.nodes) {
    if (seenComponents.has(node.componentId)) violations.push(`duplicate ${node.componentId}`);
    seenComponents.add(node.componentId);
  }
  for (const edge of ws.edges) {
    if (edge.source === edge.target) violations.push(`self loop ${edge.id}`);
    const source = endpointKind(ws, edge.source);
    const target = endpointKind(ws, edge.target);
    if (!source || !target) {
      violations.push(`dangling ${edge.id}`);
      continue;
    }
    if (!admissible(edge.relation, source, target)) {
      violations.push(`inadmissible ${edge.relation} (${source}, ${target})`);
    }
  }
  return violations;
}

function analystSequence(): OperationRecord[] {
  return [
    operationRecord("MATERIALIZE", "analyst", {
      components: [
        input("c1", "a1", "claim"),
        input("g1", "a1", "grounds"),
        input("w1", "a1", "warrant"),
      ],
      layout: "grid",
    }),
    operationRecord("AUTHOR", "analyst", { id: "h1", kind: "claim", text: "authored claim" }),
    operationRecord("LINK", "analyst", {
      edgeId: "e1",
      source: "node:g1",
      target: "node:c1",
      relation: "GROUNDS_FOR",
    }),
    operationRecord("LINK", "analyst", {
      edgeId: "e2",
      source: "node:c1",
      target: "h1",
      relation: "DRAWS_ON",
    }),
    operationRecord("GROUP", "analyst", {
      group: {
        id: "grp1",
        label: "Theme",
        space: "claims",
        componentIds: ["c1", "g1"],
        argumentIds: ["a1"],
        interpretation: "",
      },
    }),
    operationRecord("MATERIALIZE", "analyst", { theme: { groupId: "grp1", x: 10, y: 10 } }),
    operationRecord("LINK", "analyst", {
      edgeId: "e3",
      source: themeNodeId("grp1"),
      target: "h1",
      relation: "GROUNDS_FOR",
    }),
    operationRecord("ASSESS", "analyst", { componentId: "c1", assessment: "questioned" }),
    operationRecord("PROMOTE", "analyst", {
      id: "p1",
      kind: "rebuttal",
      text: "generated rebuttal",
      links: [{ relation: "REBUTS", targetKind: "warrant", componentId: "w1" }],
    }),
    operationRecord("INTERPRET", "analyst", { groupId: "grp1", interpretation: "what it means" }),
    operationRecord("RELABEL", "analyst", { edgeId: "e2", relation: "CORROBORATES" }),
    operationRecord("DELETE", "analyst", { nodeId: "node:w1" }),
  ];
}

describe("P1 closure", () => {
  it("keeps every reachable state well-formed under a full operation sequence", () => {
    const ws = emptyWorkspace();
    for (const record of analystSequence()) {
      applyOperation(ws, record);
      expect(wellFormednessViolations(ws)).toEqual([]);
    }
    expect(ws.nodes.some((n) => n.id === "p1")).toBe(true);
    expect(ws.edges.some((e) => e.source === "p1")).toBe(false);
  });

  it("rejects ill-typed links, relabels, and revisions", () => {
    const ws = emptyWorkspace();
    applyOperation(
      ws,
      operationRecord("MATERIALIZE", "analyst", {
        components: [input("c1", "a1", "claim"), input("b1", "a1", "backing")],
        layout: "grid",
      }),
    );
    const badLink = operationRecord("LINK", "analyst", {
      edgeId: "e1",
      source: "node:b1",
      target: "node:c1",
      relation: "BACKS",
    });
    expect(applyOperation(ws, badLink)).toBe(false);
    expect(ws.edges).toHaveLength(0);

    const reviseCorpus = operationRecord("AUTHOR", "analyst", {
      id: "node:c1",
      text: "rewritten",
    });
    expect(applyOperation(ws, reviseCorpus)).toBe(false);
    expect(ws.nodes.find((n) => n.id === "node:c1")?.text).toBe("c1");

    applyOperation(
      ws,
      operationRecord("LINK", "analyst", {
        edgeId: "e2",
        source: "node:c1",
        target: "node:c1",
        relation: "DRAWS_ON",
      }),
    );
    expect(ws.edges).toHaveLength(0);
  });

  it("rejects operations that reuse an existing node id", () => {
    const ws = emptyWorkspace();
    const author = operationRecord("AUTHOR", "analyst", { id: "h1", kind: "claim", text: "one" });
    const promote = operationRecord("PROMOTE", "analyst", {
      id: "h1",
      kind: "claim",
      text: "two",
      links: [],
    });
    expect(applyOperation(ws, author)).toBe(true);
    expect(applyOperation(ws, author)).toBe(false);
    expect(applyOperation(ws, promote)).toBe(false);
    expect(ws.nodes).toHaveLength(1);
  });

  it("rejects a theme with fewer than two members", () => {
    const ws = emptyWorkspace();
    const singleton = operationRecord("GROUP", "analyst", {
      group: {
        id: "grp1",
        label: "Theme",
        space: "claims" as const,
        componentIds: ["c1"],
        argumentIds: ["a1"],
        interpretation: "",
      },
    });
    expect(applyOperation(ws, singleton)).toBe(false);
    expect(ws.groups).toHaveLength(0);
  });

  it("keeps promote links inside the authorable grammar", () => {
    const ws = emptyWorkspace();
    applyOperation(
      ws,
      operationRecord("MATERIALIZE", "analyst", {
        components: [input("w1", "a1", "warrant")],
        layout: "grid",
      }),
    );
    applyOperation(
      ws,
      operationRecord("PROMOTE", "analyst", {
        id: "p1",
        kind: "rebuttal",
        text: "attack",
        links: [{ relation: "REBUTS", targetKind: "warrant", componentId: "w1" }],
      }),
    );
    expect(ws.edges).toHaveLength(1);
    expect(ws.edges[0].source).toBe("p1");
    expect(AUTHORABLE_EDGES).toContain(ws.edges[0].relation);
    expect(wellFormednessViolations(ws)).toEqual([]);
  });

  it("directs promote links by admissibility when the candidate is the target", () => {
    const ws = emptyWorkspace();
    applyOperation(
      ws,
      operationRecord("MATERIALIZE", "analyst", {
        components: [input("g1", "a1", "grounds")],
        layout: "grid",
      }),
    );
    applyOperation(
      ws,
      operationRecord("PROMOTE", "analyst", {
        id: "p1",
        kind: "claim",
        text: "candidate claim",
        links: [{ relation: "GROUNDS_FOR", targetKind: "grounds", componentId: "g1" }],
      }),
    );
    expect(ws.edges).toHaveLength(1);
    expect(ws.edges[0].source).toBe("node:g1");
    expect(ws.edges[0].target).toBe("p1");
    expect(wellFormednessViolations(ws)).toEqual([]);
  });
});

describe("P2 provenance", () => {
  it("replaying the log reconstructs the state", () => {
    const live = emptyWorkspace();
    const log: OperationRecord[] = [];
    for (const record of analystSequence()) {
      if (applyOperation(live, record)) log.push(record);
    }
    const replayed = emptyWorkspace();
    for (const record of log) {
      expect(applyOperation(replayed, record)).toBe(true);
    }
    expect(replayed).toEqual(live);
  });

  it("replays every kind of curation onto the recorded result", () => {
    const live = emptyWorkspace();
    const log: OperationRecord[] = [
      operationRecord("RECORD", "agent", { result: result({ payload: evidencePayload() }) }),
    ];
    applyOperation(live, log[0]);
    const recorded = evidencePayload();
    const [first, second] = recorded.supporting;
    const linked: EvidencePiece = {
      ...first,
      argument_id: "linked",
      stance: "attack",
      authored_link: true,
    };
    const states: EvidencePayload[] = [
      {
        ...recorded,
        supporting: [second],
        opposing: [
          ...recorded.opposing,
          { ...first, stance: "attack", prior_stance: "support" },
          linked,
        ],
        neutral: [],
      },
      {
        ...recorded,
        supporting: [],
        opposing: [...recorded.opposing, { ...first, stance: "attack", prior_stance: "support" }],
        neutral: [{ ...second, stance: "neutral", prior_stance: "support", off_canvas: true }],
      },
      { ...recorded, neutral: [] },
    ];
    for (const state of states) {
      for (const record of curationRecords("r1", live.results[0].payload, state)) {
        expect(applyOperation(live, record)).toBe(true);
        log.push(record);
      }
      const reached = live.results[0].payload as EvidencePayload;
      const byKey = (pieces: EvidencePiece[] = []) =>
        [...pieces].sort((a, b) => a.argument_id.localeCompare(b.argument_id));
      expect(byKey(reached.supporting)).toEqual(byKey(state.supporting));
      expect(byKey(reached.opposing)).toEqual(byKey(state.opposing));
      expect(byKey(reached.neutral)).toEqual(byKey(state.neutral));
    }
    const replayed = emptyWorkspace();
    for (const record of log) applyOperation(replayed, record);
    expect(replayed).toEqual(live);
  });

  it("records agent results so replay is deterministic", () => {
    const live = emptyWorkspace();
    const record = operationRecord("RECORD", "agent", {
      result: result({ payload: evidencePayload() }),
    });
    applyOperation(live, record);
    const replayed = emptyWorkspace();
    applyOperation(replayed, record);
    expect(replayed.results).toEqual(live.results);
  });
});

describe("P3 analyst authority", () => {
  it("rejects agent actors on structural operations", () => {
    const ws = emptyWorkspace();
    const agentWrite = operationRecord("MATERIALIZE", "agent", {
      components: [input("c1", "a1", "claim")],
      layout: "grid",
    } as const);
    expect(applyOperation(ws, agentWrite)).toBe(false);
    expect(ws.nodes).toHaveLength(0);
  });

  it("rejects analyst actors on RECORD", () => {
    const ws = emptyWorkspace();
    const record = operationRecord("RECORD", "analyst", { result: result() });
    expect(applyOperation(ws, record)).toBe(false);
    expect(ws.results).toHaveLength(0);
  });
});

describe("P4 judgement determinism", () => {
  it("independent overrides commute", () => {
    const build = () => {
      const ws = emptyWorkspace();
      applyOperation(
        ws,
        operationRecord("RECORD", "agent", { result: result({ payload: evidencePayload() }) }),
      );
      return ws;
    };
    const overrideA = operationRecord("OVERRIDE", "analyst", {
      resultId: "r1",
      claimId: "h1",
      evidenceKey: "a1",
      stance: "attack" as const,
    });
    const overrideB = operationRecord("SET_ASIDE", "analyst", {
      resultId: "r1",
      claimId: "h1",
      evidenceKey: "a2",
      aside: true,
    });

    const forward = build();
    applyOperation(forward, overrideA);
    applyOperation(forward, overrideB);

    const reverse = build();
    applyOperation(reverse, overrideB);
    applyOperation(reverse, overrideA);

    expect(forward.results[0].payload).toEqual(reverse.results[0].payload);
  });

  it("set-aside is invertible through the retained prior stance", () => {
    const ws = emptyWorkspace();
    applyOperation(
      ws,
      operationRecord("RECORD", "agent", { result: result({ payload: evidencePayload() }) }),
    );
    const aside = operationRecord("SET_ASIDE", "analyst", {
      resultId: "r1",
      claimId: "h1",
      evidenceKey: "a1",
      aside: true,
    });
    const restore = operationRecord("SET_ASIDE", "analyst", {
      resultId: "r1",
      claimId: "h1",
      evidenceKey: "a1",
      aside: false,
    });
    applyOperation(ws, aside);
    const payload = ws.results[0].payload as EvidencePayload;
    expect(payload.neutral?.some((p) => p.argument_id === "a1")).toBe(true);
    applyOperation(ws, restore);
    const restored = ws.results[0].payload as EvidencePayload;
    expect(restored.supporting.some((p) => p.argument_id === "a1")).toBe(true);
  });

  it("derives override and set-aside records from a curated payload", () => {
    const previous = evidencePayload();
    const curated = evidencePayload();
    curated.supporting = [previous.supporting[1]];
    curated.opposing = [
      ...previous.opposing,
      { ...previous.supporting[0], stance: "attack", prior_stance: "support" },
    ];
    const records = curationRecords("r1", previous, curated);
    expect(records).toHaveLength(1);
    expect(records[0].name).toBe("OVERRIDE");
    expect(records[0].params).toMatchObject({ evidenceKey: "a1", stance: "attack" });
  });

  it("curates one component without disturbing a sibling from the same argument", () => {
    const componentPayload = (): EvidencePayload => {
      const piece = (componentId: string, stance: "support" | "attack") => ({
        argument_id: "shared",
        component_id: componentId,
        component_type: "grounds" as const,
        handle: "",
        text: componentId,
        stance,
        confidence: 0.8,
        rationale: "",
      });
      return {
        type: "evidence",
        hypothesis: { id: "h1", text: "claim under test" },
        supporting: [piece("g1", "support"), piece("g2", "support")],
        opposing: [],
        evidence_pool_size: 2,
      };
    };

    const ws = emptyWorkspace();
    applyOperation(
      ws,
      operationRecord("RECORD", "agent", { result: result({ payload: componentPayload() }) }),
    );
    applyOperation(
      ws,
      operationRecord("SET_ASIDE", "analyst", {
        resultId: "r1",
        claimId: "h1",
        evidenceKey: "g1",
        aside: true,
      }),
    );

    const payload = ws.results[0].payload as EvidencePayload;
    expect(payload.neutral?.map((p) => p.component_id)).toEqual(["g1"]);
    expect(payload.supporting.map((p) => p.component_id)).toEqual(["g2"]);
  });

  it("still curates a legacy payload keyed only by argument id", () => {
    const ws = emptyWorkspace();
    applyOperation(
      ws,
      operationRecord("RECORD", "agent", { result: result({ payload: evidencePayload() }) }),
    );
    const applied = applyOperation(
      ws,
      operationRecord("OVERRIDE", "analyst", {
        resultId: "r1",
        claimId: "h1",
        evidenceKey: "a1",
        stance: "attack",
      }),
    );

    expect(applied).toBe(true);
    const payload = ws.results[0].payload as EvidencePayload;
    expect(payload.opposing.some((p) => p.argument_id === "a1")).toBe(true);
  });
});

describe("P5 staleness", () => {
  it("changes the match signature when themes or assessments over the match change", () => {
    const ws = emptyWorkspace();
    applyOperation(
      ws,
      operationRecord("MATERIALIZE", "analyst", {
        components: [input("c1", "a1", "claim"), input("c2", "a2", "claim")],
        layout: "grid",
      }),
    );
    const before = matchSignature(ws, ["a1"]);

    applyOperation(
      ws,
      operationRecord("GROUP", "analyst", {
        group: {
          id: "grp1",
          label: "Theme",
          space: "claims",
          componentIds: ["c1", "c2"],
          argumentIds: ["a1"],
          interpretation: "",
        },
      }),
    );
    const afterGroup = matchSignature(ws, ["a1"]);
    expect(afterGroup).not.toBe(before);

    applyOperation(
      ws,
      operationRecord("ASSESS", "analyst", { componentId: "c2", assessment: "rejected" }),
    );
    expect(matchSignature(ws, ["a1"])).toBe(afterGroup);

    applyOperation(
      ws,
      operationRecord("ASSESS", "analyst", { componentId: "c1", assessment: "rejected" }),
    );
    expect(matchSignature(ws, ["a1"])).not.toBe(afterGroup);
  });
});

describe("narration staleness", () => {
  it("changes the verdict signature when curation flips an evidence stance", () => {
    const previous = evidencePayload();
    const curated = evidencePayload();
    curated.supporting = [previous.supporting[1]];
    curated.opposing = [
      ...previous.opposing,
      { ...previous.supporting[0], stance: "attack", prior_stance: "support" },
    ];
    expect(verdictSignature(curated)).not.toBe(verdictSignature(previous));
  });

  it("keeps the verdict signature stable when nothing scoreable changed", () => {
    expect(verdictSignature(evidencePayload())).toBe(verdictSignature(evidencePayload()));
  });

  it("changes the signature when a competing claim overtakes another", () => {
    const support = (n: number): EvidencePiece[] =>
      Array.from({ length: n }, (_, i) => ({
        argument_id: `s${i}`,
        handle: "",
        text: `s${i}`,
        stance: "support" as const,
        confidence: 0.8,
        rationale: "",
      }));
    const weigh = (first: number, second: number): OperationResultPayload => ({
      type: "weigh",
      evidence_pool_size: 2,
      hypotheses: [
        {
          id: "h1",
          label: "C1",
          text: "claim one",
          supporting: support(first),
          opposing: [],
        },
        {
          id: "h2",
          label: "C2",
          text: "claim two",
          supporting: support(second),
          opposing: [],
        },
      ],
    });
    expect(verdictSignature(weigh(3, 1))).not.toBe(verdictSignature(weigh(1, 3)));
  });
});
