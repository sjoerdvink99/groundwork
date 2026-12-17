import type {
  EvidencePayload,
  EvidencePiece,
  OperationResultPayload,
  WeighHypothesis,
  WeighPayload,
} from "@/lib/types";

export interface StanceBuckets {
  supporting: EvidencePiece[];
  opposing: EvidencePiece[];
  neutral?: EvidencePiece[];
}

export interface ClaimEvidence {
  id: string;
  text: string;
  pieces: EvidencePiece[];
}

export interface Tally {
  support: number;
  attack: number;
}

export type StancePayload = EvidencePayload | WeighPayload;

export function pieceKey(piece: Pick<EvidencePiece, "argument_id" | "component_id">): string {
  return piece.component_id ?? piece.argument_id;
}

export function allPieces(buckets: StanceBuckets): EvidencePiece[] {
  return [...buckets.supporting, ...buckets.opposing, ...(buckets.neutral ?? [])];
}

export function tallyOf(pieces: Pick<EvidencePiece, "stance">[]): Tally {
  return {
    support: pieces.filter((p) => p.stance === "support").length,
    attack: pieces.filter((p) => p.stance === "attack").length,
  };
}

export function withPieces<T extends WeighHypothesis | EvidencePayload>(
  target: T,
  pieces: EvidencePiece[],
): T {
  return {
    ...target,
    supporting: pieces.filter((p) => p.stance === "support"),
    opposing: pieces.filter((p) => p.stance === "attack"),
    neutral: pieces.filter((p) => p.stance === "neutral"),
  };
}

export function isStancePayload(payload: OperationResultPayload | null): payload is StancePayload {
  return payload?.type === "evidence" || payload?.type === "weigh";
}

export function claimsOf(payload: StancePayload): ClaimEvidence[] {
  if (payload.type === "evidence") {
    return [{ ...payload.hypothesis, pieces: allPieces(payload) }];
  }
  return payload.hypotheses.map((h) => ({ id: h.id, text: h.text, pieces: allPieces(h) }));
}

export function withClaimPieces(
  payload: StancePayload,
  claimId: string,
  pieces: EvidencePiece[],
): StancePayload {
  if (payload.type === "evidence") {
    return payload.hypothesis.id === claimId ? withPieces(payload, pieces) : payload;
  }
  return {
    ...payload,
    hypotheses: payload.hypotheses.map((h) => (h.id === claimId ? withPieces(h, pieces) : h)),
  };
}
