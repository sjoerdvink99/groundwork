import type { EvidenceStance } from "@/lib/types";

export type SetStance = (claimId: string, evidenceKey: string, stance: EvidenceStance) => void;

export const NEXT_STANCE: Record<EvidenceStance, EvidenceStance> = {
  support: "attack",
  attack: "neutral",
  neutral: "support",
};

export function isUngrounded(supportCount: number, attackCount: number): boolean {
  return supportCount === 0 && attackCount === 0;
}

export function tallyTier(supportCount: number, attackCount: number): string {
  if (isUngrounded(supportCount, attackCount)) return "No bearing evidence";
  if (attackCount === 0) return "Supported";
  if (supportCount === 0) return "Refuted";
  if (supportCount > attackCount) return "Leans supported";
  if (supportCount < attackCount) return "Leans against";
  return "Contested";
}
