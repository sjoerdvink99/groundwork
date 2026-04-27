import { describe, expect, it } from "vitest";
import type {
  EvidencePayload,
  EvidencePiece,
  ToulminComponentNode,
  WeighPayload,
} from "@/lib/types";
import {
  buildChainInputs,
  buildComponentResolver,
  CHAIN_OPPOSE_LIMIT,
  CHAIN_SUPPORT_LIMIT,
  CLAIM_COLUMN_X,
  CLAIM_ROW_GAP,
  FIRST_CLAIM_Y,
  nextClaimPosition,
  selectChainPieces,
} from "../chain";

function piece(
  argumentId: string,
  stance: EvidencePiece["stance"],
  confidence: number,
): EvidencePiece {
  return {
    argument_id: argumentId,
    handle: `[A${argumentId}]`,
    text: `claim text ${argumentId}`,
    stance,
    confidence,
    rationale: `because ${argumentId}`,
  };
}

function evidencePayload(
  hypothesisId: string,
  supporting: EvidencePiece[],
  opposing: EvidencePiece[],
): EvidencePayload {
  return {
    type: "evidence",
    hypothesis: { id: hypothesisId, text: "H" },
    support_count: supporting.length,
    attack_count: opposing.length,
    supporting,
    opposing,
    evidence_pool_size: supporting.length + opposing.length,
  };
}

function graphClaim(id: string, argumentId: string): ToulminComponentNode {
  return {
    id,
    component_type: "claim",
    text: `graph claim ${id}`,
    argument_id: argumentId,
    document_id: "doc",
  };
}

describe("selectChainPieces", () => {
  it("returns supporting and opposing pieces sorted by confidence and capped", () => {
    const supporting = Array.from({ length: 8 }, (_, i) => piece(`s${i}`, "support", i * 0.1));
    const opposing = Array.from({ length: 6 }, (_, i) => piece(`o${i}`, "attack", i * 0.1));
    const selection = selectChainPieces(evidencePayload("h1", supporting, opposing), "h1");
    expect(selection).not.toBeNull();
    expect(selection!.supporting).toHaveLength(CHAIN_SUPPORT_LIMIT);
    expect(selection!.opposing).toHaveLength(CHAIN_OPPOSE_LIMIT);
    expect(selection!.supporting[0].argument_id).toBe("s7");
    expect(selection!.opposing[0].argument_id).toBe("o5");
  });

  it("returns null when the payload belongs to a different hypothesis", () => {
    expect(selectChainPieces(evidencePayload("h1", [], []), "other")).toBeNull();
  });

  it("finds the matching hypothesis inside a weigh payload", () => {
    const payload: WeighPayload = {
      type: "weigh",
      hypotheses: [
        {
          id: "h2",
          text: "H2",
          support_count: 1,
          attack_count: 0,
          supporting: [piece("a", "support", 0.2)],
          opposing: [],
        },
      ],
      evidence_pool_size: 1,
    };
    const selection = selectChainPieces(payload, "h2");
    expect(selection!.supporting.map((p) => p.argument_id)).toEqual(["a"]);
  });
});

describe("buildChainInputs", () => {
  const anchor = { x: 400, y: 200 };

  it("resolves corpus claim components and keeps substrate origin", () => {
    const resolve = buildComponentResolver([graphClaim("c1", "a1")]);
    const inputs = buildChainInputs(
      { supporting: [piece("a1", "support", 0.3)], opposing: [] },
      anchor,
      resolve,
    );
    expect(inputs).toHaveLength(1);
    expect(inputs[0].componentId).toBe("c1");
    expect(inputs[0].origin).toBe("substrate");
    expect(inputs[0].text).toBe("graph claim c1");
  });

  it("falls back to a generated pill when the argument has no claim component", () => {
    const resolve = buildComponentResolver([]);
    const inputs = buildChainInputs(
      { supporting: [piece("a2", "support", 0.3)], opposing: [] },
      anchor,
      resolve,
    );
    expect(inputs[0].componentId).toBe("chain:a2");
    expect(inputs[0].origin).toBe("generated");
    expect(inputs[0].text).toBe("claim text a2");
  });

  it("stacks a left column vertically centered on the hypothesis", () => {
    const resolve = buildComponentResolver([]);
    const inputs = buildChainInputs(
      {
        supporting: [piece("s1", "support", 0.3), piece("s2", "support", 0.2)],
        opposing: [piece("o1", "attack", -0.4)],
      },
      anchor,
      resolve,
    );
    expect(inputs).toHaveLength(3);
    const xs = new Set(inputs.map((i) => i.x));
    expect(xs.size).toBe(1);
    expect([...xs][0]!).toBeLessThan(anchor.x);
    const ys = inputs.map((i) => i.y!);
    expect(ys[0]).toBeLessThan(ys[1]);
    expect(ys[1]).toBeLessThan(ys[2]);
    const mid = (ys[0] + ys[2]) / 2;
    expect(Math.abs(mid - anchor.y)).toBeLessThan(1);
    expect(ys[2] - ys[1]).toBeGreaterThan(ys[1] - ys[0]);
  });

  it("returns nothing for an empty selection", () => {
    expect(buildChainInputs({ supporting: [], opposing: [] }, anchor, () => null)).toEqual([]);
  });

  it("skips evidence already on the canvas", () => {
    const resolve = buildComponentResolver([graphClaim("c1", "a1"), graphClaim("c2", "a2")]);
    const inputs = buildChainInputs(
      { supporting: [piece("a1", "support", 0.3), piece("a2", "support", 0.2)], opposing: [] },
      anchor,
      resolve,
      [{ componentId: "c1", x: anchor.x - 330, y: 100 }],
    );
    expect(inputs.map((i) => i.componentId)).toEqual(["c2"]);
  });

  it("appends a second claim's new evidence below the shared column instead of overlapping", () => {
    const resolve = buildComponentResolver([graphClaim("c1", "a1"), graphClaim("c2", "a2")]);
    const columnX = anchor.x - 330;
    const firstChain = buildChainInputs(
      { supporting: [piece("a1", "support", 0.3)], opposing: [] },
      anchor,
      resolve,
    );
    expect(firstChain[0].x).toBe(columnX);

    const existing = firstChain.map((i) => ({
      componentId: i.componentId,
      x: i.x!,
      y: i.y!,
    }));
    const secondClaim = { x: anchor.x, y: anchor.y + CLAIM_ROW_GAP };
    const secondChain = buildChainInputs(
      { supporting: [piece("a1", "support", 0.3), piece("a2", "support", 0.1)], opposing: [] },
      secondClaim,
      resolve,
      existing,
    );

    expect(secondChain.map((i) => i.componentId)).toEqual(["c2"]);
    expect(secondChain[0].x).toBe(columnX);
    expect(secondChain[0].y!).toBeGreaterThan(existing[0].y);
  });

  it("ignores occupied nodes that sit in a different column", () => {
    const resolve = buildComponentResolver([graphClaim("c2", "a2")]);
    const inputs = buildChainInputs(
      { supporting: [piece("a2", "support", 0.2)], opposing: [] },
      anchor,
      resolve,
      [{ componentId: "other", x: anchor.x + 900, y: 9999 }],
    );
    expect(inputs[0].y!).toBeLessThan(9999);
  });
});

describe("nextClaimPosition", () => {
  it("puts the first claim at the head of the claim column", () => {
    expect(nextClaimPosition([])).toEqual({ x: CLAIM_COLUMN_X, y: FIRST_CLAIM_Y });
  });

  it("stacks competing claims down the same column", () => {
    const first = nextClaimPosition([]);
    const second = nextClaimPosition([first]);
    const third = nextClaimPosition([first, second]);
    expect(second).toEqual({ x: CLAIM_COLUMN_X, y: FIRST_CLAIM_Y + CLAIM_ROW_GAP });
    expect(third.y).toBe(second.y + CLAIM_ROW_GAP);
    expect(new Set([first.x, second.x, third.x]).size).toBe(1);
  });

  it("stacks below the lowest existing claim regardless of order", () => {
    const claims = [
      { x: CLAIM_COLUMN_X, y: FIRST_CLAIM_Y + 900 },
      { x: CLAIM_COLUMN_X, y: FIRST_CLAIM_Y },
    ];
    expect(nextClaimPosition(claims).y).toBe(FIRST_CLAIM_Y + 900 + CLAIM_ROW_GAP);
  });
});

describe("component-level materialization", () => {
  function componentPiece(
    componentId: string,
    componentType: EvidencePiece["component_type"],
    argumentId: string,
  ): EvidencePiece {
    return {
      argument_id: argumentId,
      component_id: componentId,
      component_type: componentType,
      handle: `[A1.${componentId}]`,
      text: `${componentType} text`,
      stance: "attack",
      confidence: 0.8,
      rationale: "because",
    };
  }

  function graphComponent(
    id: string,
    componentType: ToulminComponentNode["component_type"],
    argumentId: string,
  ): ToulminComponentNode {
    return {
      id,
      component_type: componentType,
      text: `graph ${componentType} ${id}`,
      argument_id: argumentId,
      document_id: "doc",
    };
  }

  it("materializes a rebuttal as a rebuttal pill, not a claim", () => {
    const rebuttal = componentPiece("r1", "rebuttal", "arg-1");
    const resolve = buildComponentResolver([
      graphComponent("r1", "rebuttal", "arg-1"),
      graphClaim("c1", "arg-1"),
    ]);

    const inputs = buildChainInputs(
      { supporting: [], opposing: [rebuttal] },
      { x: 0, y: 0 },
      resolve,
    );

    expect(inputs).toHaveLength(1);
    expect(inputs[0].componentType).toBe("rebuttal");
    expect(inputs[0].componentId).toBe("r1");
    expect(inputs[0].argumentId).toBe("arg-1");
    expect(inputs[0].origin).toBe("substrate");
  });

  it("keeps two components of one argument as separate pills", () => {
    const resolve = buildComponentResolver([
      graphComponent("g1", "grounds", "arg-1"),
      graphComponent("g2", "grounds", "arg-1"),
    ]);

    const inputs = buildChainInputs(
      {
        supporting: [
          componentPiece("g1", "grounds", "arg-1"),
          componentPiece("g2", "grounds", "arg-1"),
        ],
        opposing: [],
      },
      { x: 0, y: 0 },
      resolve,
    );

    expect(inputs.map((i) => i.componentId)).toEqual(["g1", "g2"]);
  });

  it("falls back to the argument's claim for a legacy piece with no component id", () => {
    const legacy = piece("arg-1", "support", 0.4);
    const resolve = buildComponentResolver([graphClaim("c1", "arg-1")]);

    const inputs = buildChainInputs(
      { supporting: [legacy], opposing: [] },
      { x: 0, y: 0 },
      resolve,
    );

    expect(inputs[0].componentId).toBe("c1");
    expect(inputs[0].componentType).toBe("claim");
  });
});
