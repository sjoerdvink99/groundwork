import { describe, expect, it } from "vitest";
import type { EvidencePayload, EvidencePiece } from "@/lib/types";
import {
  allPieces,
  applyCuration,
  applyReweighToEvidence,
  buildReweighBody,
  emptyEvents,
  withPieces,
} from "../chain-sync";

function piece(
  argumentId: string,
  stance: EvidencePiece["stance"],
  extra?: Partial<EvidencePiece>,
): EvidencePiece {
  return {
    argument_id: argumentId,
    handle: `[A${argumentId}]`,
    text: `claim ${argumentId}`,
    stance,
    confidence: 0.7,
    rationale: "",
    ...extra,
  };
}

describe("applyCuration", () => {
  it("sets a removed piece aside and remembers its prior stance", () => {
    const events = emptyEvents();
    events.removedKeys.add("a");
    const { pieces, changed } = applyCuration([piece("a", "support")], events);
    expect(changed).toBe(true);
    expect(pieces[0].stance).toBe("neutral");
    expect(pieces[0].prior_stance).toBe("support");
  });

  it("restores the prior stance when the pill returns to the canvas", () => {
    const events = emptyEvents();
    events.restoredKeys.add("a");
    const { pieces, changed } = applyCuration(
      [piece("a", "neutral", { prior_stance: "attack" })],
      events,
    );
    expect(changed).toBe(true);
    expect(pieces[0].stance).toBe("attack");
    expect(pieces[0].prior_stance).toBeUndefined();
  });

  it("does not restore pieces the analyst set aside in the card", () => {
    const events = emptyEvents();
    events.restoredKeys.add("a");
    const { changed } = applyCuration([piece("a", "neutral")], events);
    expect(changed).toBe(false);
  });

  it("overrides stance from an authored link and keeps the override stable", () => {
    const events = emptyEvents();
    events.linkStances.set("a", "attack");
    const first = applyCuration([piece("a", "support")], events);
    expect(first.changed).toBe(true);
    expect(first.pieces[0].stance).toBe("attack");
    expect(first.pieces[0].prior_stance).toBe("support");
    const second = applyCuration(first.pieces, events);
    expect(second.changed).toBe(false);
  });

  it("reverts to the classified stance when the authored link is deleted", () => {
    const events = emptyEvents();
    events.clearedLinkKeys.add("a");
    const { pieces, changed } = applyCuration(
      [piece("a", "attack", { prior_stance: "support" })],
      events,
    );
    expect(changed).toBe(true);
    expect(pieces[0].stance).toBe("support");
    expect(pieces[0].prior_stance).toBeUndefined();
  });

  it("adds a new evidence piece for a linked argument outside the pool", () => {
    const events = emptyEvents();
    events.linkStances.set("new", "support");
    events.linkTargets.set("new", {
      argumentId: "new",
      componentId: "new",
      componentType: "grounds",
      text: "fresh corpus claim",
    });
    const { pieces, changed } = applyCuration([piece("a", "support")], events);
    expect(changed).toBe(true);
    const added = pieces.find((p) => p.argument_id === "new");
    expect(added?.stance).toBe("support");
    expect(added?.component_type).toBe("grounds");
    expect(added?.text).toBe("fresh corpus claim");
    expect(added?.authored_link).toBe(true);
  });

  it("drops link-added pieces entirely when the link is deleted", () => {
    const events = emptyEvents();
    events.clearedLinkKeys.add("new");
    const { pieces, changed } = applyCuration(
      [piece("new", "support", { authored_link: true })],
      events,
    );
    expect(changed).toBe(true);
    expect(pieces).toHaveLength(0);
  });
});

describe("reweigh plumbing", () => {
  const payload: EvidencePayload = {
    type: "evidence",
    hypothesis: { id: "h1", text: "H" },
    support_count: 1,
    attack_count: 1,
    supporting: [piece("a", "support")],
    opposing: [piece("b", "attack")],
    neutral: [piece("c", "neutral", { prior_stance: "support" })],
    evidence_pool_size: 3,
  };

  it("collects every stance including set-asides into the reweigh body", () => {
    const body = buildReweighBody([{ id: "h1", text: "H" }], new Map([["h1", allPieces(payload)]]));
    expect(body.evidence).toHaveLength(3);
    const stances = Object.fromEntries(
      body.evidence.map((e) => [e.argument_id, e.stances.h1.stance]),
    );
    expect(stances).toEqual({ a: "support", b: "attack", c: "neutral" });
  });

  it("applies reweigh results back onto the payload", () => {
    const next = applyReweighToEvidence(payload, {
      id: "h1",
      support_count: 2,
      attack_count: 1,
    });
    expect(next.support_count).toBe(2);
    expect(next.attack_count).toBe(1);
    expect(next.supporting.map((p) => p.argument_id)).toEqual(["a"]);
  });

  it("withPieces re-buckets pieces by stance", () => {
    const rebucketed = withPieces(payload, [
      piece("a", "neutral", { prior_stance: "support" }),
      piece("b", "attack"),
      piece("c", "support"),
    ]);
    expect(rebucketed.supporting.map((p) => p.argument_id)).toEqual(["c"]);
    expect(rebucketed.opposing.map((p) => p.argument_id)).toEqual(["b"]);
    expect(rebucketed.neutral?.map((p) => p.argument_id)).toEqual(["a"]);
  });
});

describe("component-level curation", () => {
  function componentPiece(
    componentId: string,
    componentType: EvidencePiece["component_type"],
    stance: EvidencePiece["stance"],
  ): EvidencePiece {
    return {
      argument_id: "shared-argument",
      component_id: componentId,
      component_type: componentType,
      handle: `[A1.${componentId}]`,
      text: `${componentType} ${componentId}`,
      stance,
      confidence: 0.8,
      rationale: "",
    };
  }

  it("sends one reweigh entry per component, not per argument", () => {
    const pieces = [
      componentPiece("g1", "grounds", "support"),
      componentPiece("r1", "rebuttal", "attack"),
    ];

    const body = buildReweighBody([{ id: "h1", text: "H" }], new Map([["h1", pieces]]));

    expect(body.evidence).toHaveLength(2);
    expect(body.evidence.map((e) => e.component_id).sort()).toEqual(["g1", "r1"]);
    expect(body.evidence.every((e) => e.argument_id === "shared-argument")).toBe(true);
    expect(body.evidence.find((e) => e.component_id === "r1")?.component_type).toBe("rebuttal");
  });

  it("sets aside one component without touching its sibling", () => {
    const events = emptyEvents();
    events.removedKeys.add("g1");
    const { pieces, changed } = applyCuration(
      [componentPiece("g1", "grounds", "support"), componentPiece("g2", "grounds", "support")],
      events,
    );

    expect(changed).toBe(true);
    expect(pieces.find((p) => p.component_id === "g1")?.stance).toBe("neutral");
    expect(pieces.find((p) => p.component_id === "g2")?.stance).toBe("support");
  });

  it("keeps components bucketed by stance after reweigh", () => {
    const pieces = [
      componentPiece("g1", "grounds", "support"),
      componentPiece("g2", "grounds", "support"),
    ];
    const next = applyReweighToEvidence(
      {
        type: "evidence",
        hypothesis: { id: "h1", text: "H" },
        support_count: 2,
        attack_count: 0,
        supporting: pieces,
        opposing: [],
        evidence_pool_size: 2,
      },
      {
        id: "h1",
        support_count: 2,
        attack_count: 0,
      },
    );

    expect(next.support_count).toBe(2);
    expect(next.supporting.map((p) => p.component_id).sort()).toEqual(["g1", "g2"]);
  });
});
