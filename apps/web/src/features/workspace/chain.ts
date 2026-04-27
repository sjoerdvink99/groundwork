import type {
  EvidencePayload,
  EvidencePiece,
  ToulminComponentNode,
  ToulminComponentType,
  WeighPayload,
} from "@/lib/types";
import type { WorkspaceNodeInput } from "@/stores/workspace-store";

export const CHAIN_SUPPORT_LIMIT = 5;
export const CHAIN_OPPOSE_LIMIT = 4;

export const CLAIM_COLUMN_X = 520;
export const CLAIM_ROW_GAP = 300;
export const FIRST_CLAIM_Y = 460;

const CHAIN_COLUMN_OFFSET_X = -330;
const CHAIN_ROW_HEIGHT = 112;
const CHAIN_STANCE_GAP = 40;
const COLUMN_TOLERANCE = 8;

function byConfidence(a: EvidencePiece, b: EvidencePiece): number {
  return b.confidence - a.confidence;
}

export interface ChainSelection {
  supporting: EvidencePiece[];
  opposing: EvidencePiece[];
}

export function selectChainPieces(
  payload: EvidencePayload | WeighPayload,
  claimId: string,
): ChainSelection | null {
  const target =
    payload.type === "evidence"
      ? payload.hypothesis.id === claimId
        ? payload
        : null
      : (payload.hypotheses.find((h) => h.id === claimId) ?? null);
  if (!target) return null;
  return {
    supporting: [...target.supporting].sort(byConfidence).slice(0, CHAIN_SUPPORT_LIMIT),
    opposing: [...target.opposing].sort(byConfidence).slice(0, CHAIN_OPPOSE_LIMIT),
  };
}

export interface ComponentResolution {
  componentId: string;
  componentType: ToulminComponentType;
  text: string;
}

export function buildComponentResolver(
  graphNodes: ToulminComponentNode[],
): (piece: EvidencePiece) => ComponentResolution | null {
  const byComponent = new Map<string, ToulminComponentNode>();
  const claimByArgument = new Map<string, ToulminComponentNode>();
  for (const node of graphNodes) {
    byComponent.set(node.id, node);
    if (node.component_type === "claim" && !claimByArgument.has(node.argument_id)) {
      claimByArgument.set(node.argument_id, node);
    }
  }
  return (piece) => {
    const exact = piece.component_id ? byComponent.get(piece.component_id) : undefined;
    const node = exact ?? claimByArgument.get(piece.argument_id);
    return node
      ? { componentId: node.id, componentType: node.component_type, text: node.text }
      : null;
  };
}

export interface ExistingNode {
  componentId: string;
  x: number;
  y: number;
}

export function nextClaimPosition(claims: { x: number; y: number }[]): { x: number; y: number } {
  if (claims.length === 0) return { x: CLAIM_COLUMN_X, y: FIRST_CLAIM_Y };
  const bottom = claims.reduce((acc, c) => Math.max(acc, c.y), FIRST_CLAIM_Y);
  return { x: CLAIM_COLUMN_X, y: bottom + CLAIM_ROW_GAP };
}

export function buildChainInputs(
  selection: ChainSelection,
  anchor: { x: number; y: number },
  resolveComponent: (piece: EvidencePiece) => ComponentResolution | null,
  existing: ExistingNode[] = [],
): WorkspaceNodeInput[] {
  const columnX = anchor.x + CHAIN_COLUMN_OFFSET_X;
  const present = new Set(existing.map((n) => n.componentId));

  const resolve = (piece: EvidencePiece) => {
    const resolved = resolveComponent(piece);
    return {
      piece,
      componentId: resolved?.componentId ?? piece.component_id ?? `chain:${piece.argument_id}`,
      componentType: resolved?.componentType ?? piece.component_type ?? "claim",
      text: resolved?.text ?? piece.text,
      origin: (resolved ? "substrate" : "generated") as "substrate" | "generated",
    };
  };

  const supporting = selection.supporting.map(resolve).filter((r) => !present.has(r.componentId));
  const opposing = selection.opposing.map(resolve).filter((r) => !present.has(r.componentId));
  const rows = supporting.length + opposing.length;
  if (rows === 0) return [];

  const gap = supporting.length > 0 && opposing.length > 0 ? CHAIN_STANCE_GAP : 0;
  const columnBottom = existing
    .filter((n) => Math.abs(n.x - columnX) <= COLUMN_TOLERANCE)
    .reduce<number | null>((acc, n) => (acc === null || n.y > acc ? n.y : acc), null);

  const totalHeight = (rows - 1) * CHAIN_ROW_HEIGHT + gap;
  const startY =
    columnBottom === null ? anchor.y - totalHeight / 2 : columnBottom + CHAIN_ROW_HEIGHT;

  const inputs: WorkspaceNodeInput[] = [];
  let row = 0;
  const place = (r: ReturnType<typeof resolve>, offset: number) => {
    inputs.push({
      componentId: r.componentId,
      argumentId: r.piece.argument_id,
      componentType: r.componentType,
      text: r.text,
      origin: r.origin,
      rationale: r.piece.rationale || undefined,
      x: columnX,
      y: startY + row * CHAIN_ROW_HEIGHT + offset,
    });
    row += 1;
  };

  for (const r of supporting) place(r, 0);
  for (const r of opposing) place(r, gap);
  return inputs;
}
