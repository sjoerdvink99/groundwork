import type { EvidencePiece, EvidenceStance, ToulminComponentType } from "@/lib/types";
import { pieceKey } from "@/features/workspace/piece-key";

export interface MatrixHypothesis {
  id: string;
  label: string;
  text: string;
  supportCount: number;
  attackCount: number;
  pieces: Pick<
    EvidencePiece,
    "argument_id" | "component_id" | "component_type" | "text" | "stance" | "confidence"
  >[];
}

export interface MatrixCell {
  stance: EvidenceStance;
  confidence: number;
}

export interface MatrixRow {
  key: string;
  argumentId: string;
  componentType: ToulminComponentType | null;
  claimText: string;
  cells: (MatrixCell | null)[];
  diagnosticity: number;
  weight: number;
}

export function buildMatrixRows(hypotheses: MatrixHypothesis[]): MatrixRow[] {
  const rowMap = new Map<string, MatrixRow>();
  hypotheses.forEach((hypothesis, column) => {
    for (const piece of hypothesis.pieces) {
      const key = pieceKey(piece);
      let row = rowMap.get(key);
      if (!row) {
        row = {
          key,
          argumentId: piece.argument_id,
          componentType: piece.component_type ?? null,
          claimText: piece.text,
          cells: hypotheses.map(() => null),
          diagnosticity: 0,
          weight: 0,
        };
        rowMap.set(key, row);
      }
      row.cells[column] = {
        stance: piece.stance,
        confidence: piece.confidence,
      };
    }
  });

  const rows = [...rowMap.values()];
  for (const row of rows) {
    const stances = row.cells.map((cell) => cell?.stance ?? "neutral");
    const hasSupport = stances.includes("support");
    const hasAttack = stances.includes("attack");
    if (hasSupport && hasAttack) row.diagnosticity = 2;
    else if ((hasSupport || hasAttack) && stances.includes("neutral") && stances.length > 1)
      row.diagnosticity = 1;
    row.weight = Math.max(...row.cells.map((cell) => cell?.confidence ?? 0));
  }

  return rows.sort((a, b) => b.diagnosticity - a.diagnosticity || b.weight - a.weight);
}
