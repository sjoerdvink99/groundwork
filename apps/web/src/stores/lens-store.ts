import { create } from "zustand";
import { immer } from "zustand/middleware/immer";
import type { EvidencePiece, OperationResultPayload } from "@/lib/types";

export type LensStance = "support" | "attack" | "mixed";

export interface SubstrateLens {
  resultId: string;
  label: string;
  stanceByArgument: Record<string, LensStance>;
  stanceByComponent: Record<string, LensStance>;
}

interface LensState {
  lens: SubstrateLens | null;
  setLens: (lens: SubstrateLens | null) => void;
}

export const useLensStore = create<LensState>()(
  immer((set) => ({
    lens: null,

    setLens: (lens) =>
      set((state) => {
        state.lens = lens;
      }),
  })),
);

function merge(map: Record<string, LensStance>, key: string, stance: "support" | "attack") {
  const existing = map[key];
  if (existing && existing !== stance) map[key] = "mixed";
  else map[key] = stance;
}

export function lensFromPayload(
  resultId: string,
  label: string,
  payload: OperationResultPayload,
): SubstrateLens | null {
  const stanceByArgument: Record<string, LensStance> = {};
  const stanceByComponent: Record<string, LensStance> = {};

  const add = (piece: EvidencePiece, stance: "support" | "attack") => {
    merge(stanceByArgument, piece.argument_id, stance);
    if (piece.component_id) merge(stanceByComponent, piece.component_id, stance);
  };

  if (payload.type === "evidence") {
    for (const p of payload.supporting) add(p, "support");
    for (const p of payload.opposing) add(p, "attack");
  } else if (payload.type === "weigh") {
    for (const h of payload.hypotheses) {
      for (const p of h.supporting) add(p, "support");
      for (const p of h.opposing) add(p, "attack");
    }
  } else if (payload.type === "impact") {
    for (const p of payload.strengthens) add(p, "support");
    for (const p of payload.weakens) add(p, "attack");
  } else {
    return null;
  }
  if (Object.keys(stanceByArgument).length === 0) return null;
  return { resultId, label, stanceByArgument, stanceByComponent };
}
