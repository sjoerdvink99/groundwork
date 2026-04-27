import { useMutation } from "@tanstack/react-query";
import type { ToulminComponentType } from "@/lib/types";
import { BASE, fetchJson } from "@/lib/fetch";

export interface DraftContextItem {
  kind: ToulminComponentType;
  text: string;
}

interface DraftResult {
  draft: string;
}

interface DraftInput {
  kind: ToulminComponentType;
  seed: string;
  context: DraftContextItem[];
}

export function useDraftComponent() {
  return useMutation({
    mutationFn: ({ kind, seed, context }: DraftInput) =>
      fetchJson<DraftResult>(`${BASE}/draft`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, seed, context }),
      }),
  });
}
