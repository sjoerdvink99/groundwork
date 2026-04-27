import type { EvidencePiece, OperationResultPayload, ToulminComponentType } from "@/lib/types";
import { allPieces, applyCuration, emptyEvents, withPieces } from "../chain-sync";

export type BalanceStance = "support" | "attack" | "neutral";

export interface BalanceNode {
  argumentId: string;
  componentId?: string;
  componentType?: ToulminComponentType;
  text: string;
}

export function claimIdsOf(payload: OperationResultPayload): string[] {
  if (payload.type === "evidence") return [payload.hypothesis.id];
  if (payload.type === "weigh") return payload.hypotheses.map((h) => h.id);
  return [];
}

function piecesForClaim(payload: OperationResultPayload, claimId: string): EvidencePiece[] | null {
  if (payload.type === "evidence" && payload.hypothesis.id === claimId) return allPieces(payload);
  if (payload.type === "weigh") {
    const h = payload.hypotheses.find((x) => x.id === claimId);
    return h ? allPieces(h) : null;
  }
  return null;
}

function setClaimPieces(
  payload: OperationResultPayload,
  claimId: string,
  pieces: EvidencePiece[],
): OperationResultPayload {
  if (payload.type === "evidence") return withPieces(payload, pieces);
  if (payload.type === "weigh") {
    return {
      ...payload,
      hypotheses: payload.hypotheses.map((h) => (h.id === claimId ? withPieces(h, pieces) : h)),
    };
  }
  return payload;
}

function eventsFor(node: BalanceNode, stance: BalanceStance) {
  const events = emptyEvents();
  const key = node.componentId ?? node.argumentId;
  if (stance === "neutral") {
    events.removedKeys.add(key);
  } else {
    events.linkStances.set(key, stance);
    events.linkTargets.set(key, {
      argumentId: node.argumentId,
      componentId: node.componentId,
      componentType: node.componentType,
      text: node.text,
    });
  }
  return events;
}

export function balanceResultPayload(
  payload: OperationResultPayload,
  node: BalanceNode,
  targetClaimId: string | null,
  targetStance: BalanceStance,
): { payload: OperationResultPayload; changed: boolean } {
  let next = payload;
  let changed = false;
  for (const claimId of claimIdsOf(payload)) {
    const stance: BalanceStance = claimId === targetClaimId ? targetStance : "neutral";
    const pieces = piecesForClaim(next, claimId);
    if (!pieces) continue;
    const result = applyCuration(pieces, eventsFor(node, stance));
    if (result.changed) {
      next = setClaimPieces(next, claimId, result.pieces);
      changed = true;
    }
  }
  return { payload: next, changed };
}
