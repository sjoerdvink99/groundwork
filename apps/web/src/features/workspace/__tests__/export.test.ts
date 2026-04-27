import { describe, expect, it } from "vitest";
import type { EvidencePiece } from "@/lib/types";
import { operationRecord } from "@/stores/workspace-ops";
import type { WorkspaceNode, WorkspaceResult } from "@/stores/workspace-store";
import { briefFilename, buildBrief } from "../export";

function node(overrides: Partial<WorkspaceNode>): WorkspaceNode {
  return {
    id: "n1",
    componentId: "c1",
    argumentId: "a1",
    componentType: "claim",
    text: "text",
    x: 0,
    y: 0,
    origin: "substrate",
    ...overrides,
  };
}

function piece(overrides: Partial<EvidencePiece>): EvidencePiece {
  return {
    argument_id: "a1",
    handle: "A1",
    text: "supporting evidence",
    stance: "support",
    confidence: 0.8,
    rationale: "",
    ...overrides,
  };
}

function result(overrides: Partial<WorkspaceResult>): WorkspaceResult {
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
    matchSignature: "",
    reasoning: [],
    x: 0,
    y: 0,
    ...overrides,
  };
}

describe("buildBrief", () => {
  it("renders claims under test with verdict and evidence table", () => {
    const claim = node({
      id: "h1",
      componentId: "authored:h1",
      argumentId: "authored:h1",
      origin: "authored",
      text: "Iran has an active nuclear program",
    });
    const brief = buildBrief({
      corpusName: "IC Assessments",
      nodes: [claim],
      results: [
        result({
          payload: {
            type: "evidence",
            hypothesis: { id: "h1", text: claim.text },
            support_count: 2,
            attack_count: 1,
            supporting: [piece({ argument_id: "arg-1" }), piece({ argument_id: "arg-3" })],
            opposing: [
              piece({
                argument_id: "arg-2",
                stance: "attack",
                text: "counter | evidence",
              }),
            ],
            evidence_pool_size: 8,
          },
        }),
      ],
      assessments: {},
      labels: new Map([["h1", "C1"]]),
    });

    expect(brief).toContain("# Analyst brief — IC Assessments");
    expect(brief).toContain("### C1 — Iran has an active nuclear program");
    expect(brief).toContain("**Mixed support — +2 / −1**");
    expect(brief).toContain("| Opposes | counter \\| evidence |");
  });

  it("reports a claim with no bearing evidence as ungrounded, never 0%", () => {
    const claim = node({
      id: "h1",
      componentId: "authored:h1",
      argumentId: "authored:h1",
      origin: "authored",
      text: "Iran has an active nuclear program",
    });
    const brief = buildBrief({
      corpusName: "IC Assessments",
      nodes: [claim],
      results: [
        result({
          payload: {
            type: "evidence",
            hypothesis: { id: "h1", text: claim.text },
            support_count: 0,
            attack_count: 0,
            supporting: [],
            opposing: [],
            evidence_pool_size: 8,
          },
        }),
      ],
      assessments: {},
      labels: new Map([["h1", "C1"]]),
    });

    expect(brief).toContain("**No bearing evidence** — none of the 8 weighed corpus arguments");
    expect(brief).not.toContain("Unsupported — 0%");
    expect(brief).not.toContain("| Stance | Evidence |");
  });

  it("frames the brief for the corpus use case and carries recorded verdicts", () => {
    const claim = node({
      id: "h1",
      componentId: "authored:h1",
      argumentId: "authored:h1",
      origin: "authored",
      text: "Iran has an active nuclear program",
    });
    const brief = buildBrief({
      corpusName: "IC Assessments",
      nodes: [claim],
      results: [
        result({
          payload: {
            type: "evidence",
            hypothesis: { id: "h1", text: claim.text },
            support_count: 1,
            attack_count: 0,
            supporting: [piece({ argument_id: "arg-1" })],
            opposing: [],
            evidence_pool_size: 8,
          },
        }),
      ],
      assessments: { "authored:h1": "confirmed" },
      labels: new Map([["h1", "C1"]]),
      useCase: "intelligence",
    });

    expect(brief).toContain("# Intelligence assessment — IC Assessments");
    expect(brief).toContain("## Key judgments");
    expect(brief).toContain("**High confidence — well supported — +1 / −0**");
    expect(brief).toContain("analyst verdict: Confirmed");
  });

  it("serializes the operation log into a derivation appendix", () => {
    const brief = buildBrief({
      corpusName: "Corpus",
      nodes: [],
      results: [],
      assessments: {},
      labels: new Map(),
      log: [
        operationRecord("AUTHOR", "analyst", { id: "h1", kind: "claim", text: "claim" }),
        operationRecord("RECORD", "agent", { result: result({ label: "Marshal evidence" }) }),
        operationRecord("OVERRIDE", "analyst", {
          resultId: "r1",
          claimId: "h1",
          evidenceKey: "a1",
          stance: "attack",
        }),
      ],
    });

    expect(brief).toContain("## Appendix — derivation log");
    expect(brief).toContain("| Analyst | Authored a claim |");
    expect(brief).toContain("| AI | Ran Marshal evidence |");
    expect(brief).toContain("| Analyst | Overrode a stance to attack |");
  });

  it("resolves narration handles to shared footnotes", () => {
    const brief = buildBrief({
      corpusName: "Corpus",
      nodes: [],
      results: [
        result({
          operation: "gap",
          label: "Detect gaps",
          text: "The warrant [A1.W] is unbacked, and [A1.W] repeats.",
          citationMap: {
            "A1.W": {
              handle: "A1.W",
              number: 1,
              argument_id: "arg-1",
              component_id: "comp-1",
              component_type: "warrant",
              text_preview: "correlation implies causation",
            },
          },
        }),
      ],
      assessments: {},
      labels: new Map(),
    });

    expect(brief).toContain("The warrant [^1] is unbacked, and [^1] repeats.");
    expect(brief).toContain('[^1]: warrant — "correlation implies causation"');
    expect(brief.match(/\[\^1\]:/g)).toHaveLength(1);
  });

  it("lists the assessed working set and untraced notes", () => {
    const brief = buildBrief({
      corpusName: "Corpus",
      nodes: [
        node({ id: "p1", componentId: "comp-1", componentType: "rebuttal", text: "a rebuttal" }),
        node({
          id: "e1",
          componentId: "authored:e1",
          argumentId: "authored:e1",
          componentType: "grounds",
          origin: "authored",
          text: "field report",
        }),
      ],
      results: [],
      assessments: { "comp-1": "rejected" },
      labels: new Map([["e1", "E1"]]),
    });

    expect(brief).toContain("| rebuttal | Rejected | a rebuttal |");
    expect(brief).toContain("### E1 — field report");
    expect(brief).toContain("Impact not yet traced.");
  });
});

describe("buildBrief themes", () => {
  it("reports the themes that shaped retrieval", () => {
    const brief = buildBrief({
      corpusName: "corpus",
      nodes: [],
      results: [],
      assessments: {},
      labels: new Map(),
      groups: [
        {
          id: "g1",
          label: "Deterrence",
          space: "claims",
          componentIds: ["c1"],
          argumentIds: ["a1"],
          interpretation: "Deterrence held because the cost stayed credible.",
        },
        {
          id: "g2",
          label: "Economic effects",
          space: "evidence",
          componentIds: ["c2", "c3"],
          argumentIds: ["a2", "a3"],
          interpretation: "",
        },
      ],
    });

    expect(brief).toContain("## Analyst themes");
    expect(brief).toContain("| Deterrence | Claim Space | 1 |");
    expect(brief).toContain("| Economic effects | Evidence Space | 2 |");
  });

  it("records the analyst's own interpretation of a theme, and only where written", () => {
    const brief = buildBrief({
      corpusName: "corpus",
      nodes: [],
      results: [],
      assessments: {},
      labels: new Map(),
      groups: [
        {
          id: "g1",
          label: "Deterrence",
          space: "claims",
          componentIds: ["c1"],
          argumentIds: ["a1"],
          interpretation: "Deterrence held because the cost stayed credible.",
        },
        {
          id: "g2",
          label: "Untouched",
          space: "evidence",
          componentIds: ["c2"],
          argumentIds: ["a2"],
          interpretation: "",
        },
      ],
    });

    expect(brief).toContain("**Deterrence** — Deterrence held because the cost stayed credible.");
    expect(brief).not.toContain("**Untouched** —");
  });

  it("omits the themes section when nothing was grouped", () => {
    const brief = buildBrief({
      corpusName: "corpus",
      nodes: [],
      results: [],
      assessments: {},
      labels: new Map(),
    });
    expect(brief).not.toContain("## Analyst themes");
  });
});

describe("briefFilename", () => {
  it("slugifies the corpus name and stamps the date", () => {
    expect(briefFilename("IC Assessments (2026)!")).toMatch(
      /^brief-ic-assessments-2026-\d{4}-\d{2}-\d{2}\.md$/,
    );
  });
});
