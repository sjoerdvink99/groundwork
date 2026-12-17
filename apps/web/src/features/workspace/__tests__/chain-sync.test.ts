import { describe, expect, it } from "vitest";
import { claimsOf, tallyOf, withPieces } from "@/lib/evidence";
import type { EvidencePayload, EvidencePiece } from "@/lib/types";
import { applyCuration, emptyEvents } from "../chain-sync";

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
      [piece("a", "neutral", { prior_stance: "attack", off_canvas: true })],
      events,
    );
    expect(changed).toBe(true);
    expect(pieces[0].stance).toBe("attack");
    expect(pieces[0].prior_stance).toBeUndefined();
  });

  it("does not restore pieces the analyst set aside in the card", () => {
    const events = emptyEvents();
    events.restoredKeys.add("a");
    const { changed } = applyCuration([piece("a", "neutral", { prior_stance: "support" })], events);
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

describe("stance buckets", () => {
  const payload: EvidencePayload = {
    type: "evidence",
    hypothesis: { id: "h1", text: "H" },
    supporting: [piece("a", "support")],
    opposing: [piece("b", "attack")],
    neutral: [piece("c", "neutral", { prior_stance: "support" })],
    evidence_pool_size: 3,
  };

  it("derives the tally from the stances alone", () => {
    const [claim] = claimsOf(payload);
    expect(claim.pieces).toHaveLength(3);
    expect(tallyOf(claim.pieces)).toEqual({ support: 1, attack: 1 });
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
});
