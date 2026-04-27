import type {
  EvidencePayload,
  EvidencePiece,
  EvidenceStance,
  ToulminComponentType,
  ToulminEdgeType,
  WeighHypothesis,
  WeighPayload,
} from "@/lib/types";
import type {
  ReweighEvidenceInput,
  ReweighHypothesisResult,
  ReweighRequestBody,
} from "./hypothesis-api";
import { pieceKey } from "./piece-key";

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

export function hasEvents(events: CurationEvents): boolean {
  return (
    events.removedKeys.size > 0 ||
    events.restoredKeys.size > 0 ||
    events.linkStances.size > 0 ||
    events.clearedLinkKeys.size > 0
  );
}

export function allPieces(hypothesis: {
  supporting: EvidencePiece[];
  opposing: EvidencePiece[];
  neutral?: EvidencePiece[];
}): EvidencePiece[] {
  return [...hypothesis.supporting, ...hypothesis.opposing, ...(hypothesis.neutral ?? [])];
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
      next.push({ ...piece, stance: "neutral", prior_stance: piece.prior_stance ?? piece.stance });
      changed = true;
      continue;
    }

    if (
      events.restoredKeys.has(key) &&
      piece.stance === "neutral" &&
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

function splitPieces(pieces: EvidencePiece[]): {
  supporting: EvidencePiece[];
  opposing: EvidencePiece[];
  neutral: EvidencePiece[];
} {
  return {
    supporting: pieces.filter((p) => p.stance === "support"),
    opposing: pieces.filter((p) => p.stance === "attack"),
    neutral: pieces.filter((p) => p.stance === "neutral"),
  };
}

export function withPieces<T extends WeighHypothesis | EvidencePayload>(
  target: T,
  pieces: EvidencePiece[],
): T {
  return { ...target, ...splitPieces(pieces) };
}

export function buildReweighBody(
  hypotheses: { id: string; text: string }[],
  piecesByHypothesis: Map<string, EvidencePiece[]>,
): ReweighRequestBody {
  const pool = new Map<string, ReweighEvidenceInput>();
  for (const hypothesis of hypotheses) {
    for (const piece of piecesByHypothesis.get(hypothesis.id) ?? []) {
      const key = pieceKey(piece);
      const entry = pool.get(key) ?? {
        argument_id: piece.argument_id,
        component_id: piece.component_id,
        component_type: piece.component_type,
        stances: {},
      };
      entry.stances[hypothesis.id] = { stance: piece.stance };
      pool.set(key, entry);
    }
  }
  return { hypotheses, evidence: [...pool.values()] };
}

export function applyReweighToEvidence(
  payload: EvidencePayload,
  result: ReweighHypothesisResult,
): EvidencePayload {
  return {
    ...withPieces(payload, allPieces(payload)),
    support_count: result.support_count,
    attack_count: result.attack_count,
  };
}

export function applyReweighToWeigh(
  payload: WeighPayload,
  results: ReweighHypothesisResult[],
): WeighPayload {
  const byId = new Map(results.map((r) => [r.id, r]));
  return {
    ...payload,
    hypotheses: payload.hypotheses.map((hypothesis) => {
      const result = byId.get(hypothesis.id);
      if (!result) return hypothesis;
      return {
        ...withPieces(hypothesis, allPieces(hypothesis)),
        support_count: result.support_count,
        attack_count: result.attack_count,
      };
    }),
  };
}
