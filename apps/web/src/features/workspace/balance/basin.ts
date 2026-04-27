export interface BalanceCenter {
  claimId: string;
  x: number;
  y: number;
  halfHeight: number;
}

export type BalanceZone = "support" | "oppose" | "neutral";

export interface BalanceHit {
  claimId: string;
  zone: BalanceZone;
}

export type BalanceAction =
  | { kind: "assign"; claimId: string; stance: "support" | "attack" }
  | { kind: "withdraw" };

export const DRAWER_HALF_WIDTH = 230;
export const DRAWER_GAP = 14;
export const DRAWER_DEPTH = 150;

function nearestCenter(
  point: { x: number; y: number },
  centers: BalanceCenter[],
): BalanceCenter | null {
  let best: BalanceCenter | null = null;
  let bestDistance = Infinity;
  for (const center of centers) {
    const distance = Math.hypot(point.x - center.x, point.y - center.y);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = center;
    }
  }
  return best;
}

export function resolveDrop(
  point: { x: number; y: number },
  centers: BalanceCenter[],
): BalanceHit | null {
  const center = nearestCenter(point, centers);
  if (!center) return null;
  const dx = point.x - center.x;
  const dy = point.y - center.y;
  const inner = center.halfHeight + DRAWER_GAP;
  const outer = inner + DRAWER_DEPTH;
  if (Math.abs(dx) > DRAWER_HALF_WIDTH || Math.abs(dy) > outer) return null;
  if (Math.abs(dy) <= inner) return { claimId: center.claimId, zone: "neutral" };
  return { claimId: center.claimId, zone: dy < 0 ? "support" : "oppose" };
}

export function resolveAction(
  hit: BalanceHit | null,
  startedInBasin: boolean,
): BalanceAction | null {
  if (hit === null) return startedInBasin ? { kind: "withdraw" } : null;
  if (hit.zone === "neutral") return { kind: "withdraw" };
  return {
    kind: "assign",
    claimId: hit.claimId,
    stance: hit.zone === "support" ? "support" : "attack",
  };
}
