import { useQuery } from "@tanstack/react-query";
import type { ToulminGraphData } from "@/lib/types";
import { BASE, fetchJson } from "@/lib/fetch";

export function useArgumentGraph(corpusId: string) {
  return useQuery({
    queryKey: ["argument-graph", corpusId],
    queryFn: () => fetchJson<ToulminGraphData>(`${BASE}/corpora/${corpusId}/views/argument-graph`),
    enabled: Boolean(corpusId),
  });
}
