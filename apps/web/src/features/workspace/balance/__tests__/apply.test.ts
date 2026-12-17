import { describe, expect, it } from "vitest";
import type { EvidencePiece, WeighPayload } from "@/lib/types";
import { curationRecords } from "@/stores/workspace-ops";
import { balanceResultPayload } from "../apply";

function piece(argument_id: string, stance: EvidencePiece["stance"]): EvidencePiece {
  return {
    argument_id,
    handle: "",
    text: `evidence ${argument_id}`,
    stance,
    confidence: 0.7,
    rationale: "",
  };
}

function weighPayload(): WeighPayload {
  return {
    type: "weigh",
    evidence_pool_size: 1,
    hypotheses: [
      {
        id: "yes",
        text: "Yes",
        supporting: [],
        opposing: [],
        neutral: [piece("records", "neutral")],
      },
      {
        id: "no",
        text: "No",
        supporting: [piece("records", "support")],
        opposing: [],
        neutral: [],
      },
    ],
  };
}

describe("balanceResultPayload", () => {
  it("supports the target claim and neutralizes the evidence for the others (single assignment)", () => {
    const before = weighPayload();
    const payload = balanceResultPayload(
      before,
      { argumentId: "records", text: "Europe set new records" },
      "yes",
      "support",
    );
    if (payload.type !== "weigh") throw new Error("expected weigh");
    const yes = payload.hypotheses.find((h) => h.id === "yes")!;
    const no = payload.hypotheses.find((h) => h.id === "no")!;
    expect(yes.supporting.map((p) => p.argument_id)).toContain("records");
    expect(no.supporting).toHaveLength(0);
    expect(no.neutral?.map((p) => p.argument_id)).toContain("records");
  });

  it("a drop is recorded as OVERRIDE/SET_ASIDE, preserving the operation log (P2/P3)", () => {
    const before = weighPayload();
    const payload = balanceResultPayload(
      before,
      { argumentId: "records", text: "" },
      "yes",
      "support",
    );
    const records = curationRecords("result-1", before, payload);
    const kinds = records.map((r) => r.name).sort();
    expect(kinds).toEqual(["OVERRIDE", "SET_ASIDE"]);
    for (const r of records) expect(r.actor).toBe("analyst");
  });

  it("returns the same payload when the drop changes no stance", () => {
    const before = weighPayload();
    const node = { argumentId: "records", text: "" };
    expect(balanceResultPayload(before, node, "no", "support")).toBe(before);
  });
});
