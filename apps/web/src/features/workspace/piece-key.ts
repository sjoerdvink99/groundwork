import type { EvidencePiece } from "@/lib/types";

export function pieceKey(piece: Pick<EvidencePiece, "argument_id" | "component_id">): string {
  return piece.component_id ?? piece.argument_id;
}
