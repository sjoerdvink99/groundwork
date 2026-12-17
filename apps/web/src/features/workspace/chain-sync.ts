import { pieceKey } from "@/lib/evidence";
import type {
  EvidencePiece,
  EvidenceStance,
  ToulminComponentType,
  ToulminEdgeType,
} from "@/lib/types";

export const LINK_STANCE: Partial<Record<ToulminEdgeType, EvidenceStance>> = {
  GROUNDS_FOR: "support",
  WARRANTS: "support",
  BACKS: "support",
  CORROBORATES: "support",
  REPLICATES: "support",
  DRAWS_ON: "support",
  REBUTS: "attack",
  UNDERMINES: "attack",
  CONTENDS: "attack",
};

const LINKED_CONFIDENCE = 0.6;
const LINK_RATIONALE = "Linked by analyst on the workspace.";

function restored(piece: EvidencePiece, stance: EvidenceStance): EvidencePiece {
  const next = { ...piece, stance };
  delete next.prior_stance;
  delete next.off_canvas;
  return next;
}

export interface LinkedComponent {
  argumentId: string;
  componentId?: string;
  componentType?: ToulminComponentType;
  text: string;
}

export interface CurationEvents {
  removedKeys: Set<string>;
  restoredKeys: Set<string>;
  linkStances: Map<string, EvidenceStance>;
  clearedLinkKeys: Set<string>;
  linkTargets: Map<string, LinkedComponent>;
}

export function emptyEvents(): CurationEvents {
  return {
    removedKeys: new Set(),
    restoredKeys: new Set(),
    linkStances: new Map(),
    clearedLinkKeys: new Set(),
    linkTargets: new Map(),
  };
}

export function applyCuration(
  pieces: EvidencePiece[],
  events: CurationEvents,
): { pieces: EvidencePiece[]; changed: boolean } {
  let changed = false;
  const next: EvidencePiece[] = [];

  for (const piece of pieces) {
    const key = pieceKey(piece);
    const linked = events.linkStances.get(key);

    if (linked !== undefined) {
      if (piece.stance !== linked) {
        next.push({ ...piece, stance: linked, prior_stance: piece.prior_stance ?? piece.stance });
        changed = true;
      } else {
        next.push(piece);
      }
      continue;
    }

    if (events.clearedLinkKeys.has(key)) {
      if (piece.authored_link) {
        changed = true;
        continue;
      }
      if (piece.prior_stance && piece.prior_stance !== piece.stance) {
        next.push(restored(piece, piece.prior_stance));
        changed = true;
        continue;
      }
    }

    if (events.removedKeys.has(key) && piece.stance !== "neutral") {
      next.push({
        ...piece,
        stance: "neutral",
        prior_stance: piece.prior_stance ?? piece.stance,
        off_canvas: true,
      });
      changed = true;
      continue;
    }

    if (
      events.restoredKeys.has(key) &&
      piece.off_canvas &&
      piece.prior_stance &&
      piece.prior_stance !== "neutral"
    ) {
      next.push(restored(piece, piece.prior_stance));
      changed = true;
      continue;
    }

    next.push(piece);
  }

  const known = new Set(next.map(pieceKey));
  for (const [key, stance] of events.linkStances) {
    if (known.has(key)) continue;
    const target = events.linkTargets.get(key);
    if (!target) continue;
    next.push({
      argument_id: target.argumentId,
      component_id: target.componentId,
      component_type: target.componentType,
      handle: "",
      text: target.text,
      stance,
      confidence: LINKED_CONFIDENCE,
      rationale: LINK_RATIONALE,
      authored_link: true,
    });
    changed = true;
  }

  return { pieces: next, changed };
}
