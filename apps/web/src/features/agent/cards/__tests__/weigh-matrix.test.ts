import { describe, expect, it } from "vitest";
import { buildMatrixRows, type MatrixHypothesis } from "../weigh-matrix";

function hypothesis(
  id: string,
  pieces: {
    argument_id: string;
    stance: "support" | "attack" | "neutral";
    confidence?: number;
  }[],
): MatrixHypothesis {
  let supportCount = 0;
  let attackCount = 0;
  for (const p of pieces) {
    if (p.stance === "support") supportCount += 1;
    else if (p.stance === "attack") attackCount += 1;
  }
  return {
    id,
    label: id.toUpperCase(),
    text: `claim ${id}`,
    supportCount,
    attackCount,
    pieces: pieces.map((p) => ({
      argument_id: p.argument_id,
      text: `evidence ${p.argument_id}`,
      stance: p.stance,
      confidence: p.confidence ?? 0.5,
    })),
  };
}

describe("buildMatrixRows", () => {
  it("marks evidence that supports one claim and opposes another as fully diagnostic", () => {
    const rows = buildMatrixRows([
      hypothesis("h1", [
        { argument_id: "shared", stance: "support" },
        { argument_id: "uniform", stance: "support" },
      ]),
      hypothesis("h2", [
        { argument_id: "shared", stance: "attack" },
        { argument_id: "uniform", stance: "support" },
      ]),
    ]);

    const shared = rows.find((r) => r.argumentId === "shared");
    const uniform = rows.find((r) => r.argumentId === "uniform");
    expect(shared?.diagnosticity).toBe(2);
    expect(uniform?.diagnosticity).toBe(0);
    expect(rows[0].argumentId).toBe("shared");
  });

  it("marks evidence bearing on only one claim as partially diagnostic", () => {
    const rows = buildMatrixRows([
      hypothesis("h1", [{ argument_id: "solo", stance: "support" }]),
      hypothesis("h2", [{ argument_id: "solo", stance: "neutral" }]),
    ]);

    expect(rows[0].diagnosticity).toBe(1);
  });

  it("supports three or more competing claims with one cell per claim", () => {
    const rows = buildMatrixRows([
      hypothesis("h1", [
        { argument_id: "diag", stance: "support" },
        { argument_id: "mono", stance: "support" },
      ]),
      hypothesis("h2", [
        { argument_id: "diag", stance: "attack" },
        { argument_id: "mono", stance: "neutral" },
      ]),
      hypothesis("h3", [
        { argument_id: "diag", stance: "neutral" },
        { argument_id: "mono", stance: "neutral" },
      ]),
    ]);

    const diag = rows.find((r) => r.argumentId === "diag");
    const mono = rows.find((r) => r.argumentId === "mono");
    expect(diag?.cells).toHaveLength(3);
    expect(diag?.diagnosticity).toBe(2);
    expect(mono?.diagnosticity).toBe(1);
    expect(rows[0].argumentId).toBe("diag");
  });

  it("fills missing cells with null and sorts ties by confidence", () => {
    const rows = buildMatrixRows([
      hypothesis("h1", [
        { argument_id: "big", stance: "support", confidence: 0.9 },
        { argument_id: "small", stance: "support", confidence: 0.1 },
      ]),
      hypothesis("h2", []),
    ]);

    expect(rows.map((r) => r.argumentId)).toEqual(["big", "small"]);
    expect(rows[0].cells[1]).toBeNull();
  });
});

describe("component-level matrix rows", () => {
  function componentHypothesis(
    id: string,
    pieces: {
      component_id: string;
      component_type: "grounds" | "rebuttal" | "claim";
      stance: "support" | "attack" | "neutral";
    }[],
  ): MatrixHypothesis {
    let supportCount = 0;
    let attackCount = 0;
    for (const p of pieces) {
      if (p.stance === "support") supportCount += 1;
      else if (p.stance === "attack") attackCount += 1;
    }
    return {
      id,
      label: id.toUpperCase(),
      text: `claim ${id}`,
      supportCount,
      attackCount,
      pieces: pieces.map((p) => ({
        argument_id: "shared-argument",
        component_id: p.component_id,
        component_type: p.component_type,
        text: `evidence ${p.component_id}`,
        stance: p.stance,
        confidence: 0.8,
      })),
    };
  }

  it("gives each component its own row even when they share an argument", () => {
    const rows = buildMatrixRows([
      componentHypothesis("h1", [
        { component_id: "g1", component_type: "grounds", stance: "support" },
        { component_id: "r1", component_type: "rebuttal", stance: "attack" },
      ]),
    ]);

    expect(rows).toHaveLength(2);
    expect(rows.map((r) => r.key).sort()).toEqual(["g1", "r1"]);
    expect(rows.every((r) => r.argumentId === "shared-argument")).toBe(true);
  });

  it("carries the Toulmin role onto the row so it can be badged", () => {
    const rows = buildMatrixRows([
      componentHypothesis("h1", [
        { component_id: "r1", component_type: "rebuttal", stance: "attack" },
      ]),
    ]);

    expect(rows[0].componentType).toBe("rebuttal");
  });
});
