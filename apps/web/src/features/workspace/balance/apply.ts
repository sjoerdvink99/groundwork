import { claimsOf, withClaimPieces, type StancePayload } from "@/lib/evidence";
import type { EvidenceStance, ToulminComponentType } from "@/lib/types";
import { applyCuration, emptyEvents, type CurationEvents } from "../chain-sync";

export interface BalanceNode {
  argumentId: string;
  componentId?: string;
  componentType?: ToulminComponentType;
  text: string;
}

function eventsFor(node: BalanceNode, stance: EvidenceStance): CurationEvents {
  const events = emptyEvents();
  const key = node.componentId ?? node.argumentId;
  events.linkStances.set(key, stance);
  if (stance !== "neutral") events.linkTargets.set(key, { ...node });
  return events;
}

export function balanceResultPayload(
  payload: StancePayload,
  node: BalanceNode,
  targetClaimId: string | null,
  targetStance: EvidenceStance,
): StancePayload {
  return claimsOf(payload).reduce<StancePayload>((next, claim) => {
    const stance = claim.id === targetClaimId ? targetStance : "neutral";
    const { pieces, changed } = applyCuration(claim.pieces, eventsFor(node, stance));
    return changed ? withClaimPieces(next, claim.id, pieces) : next;
  }, payload);
}
