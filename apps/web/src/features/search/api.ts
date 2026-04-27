import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { BASE, fetchJson } from "@/lib/fetch";
import type { SearchResponse } from "@/lib/types";

export function useCorpusSearch(corpusId: string, query: string) {
  const trimmed = query.trim();
  return useQuery({
    queryKey: ["corpus-search", corpusId, trimmed],
    queryFn: () =>
      fetchJson<SearchResponse>(
        `${BASE}/corpora/${corpusId}/search?q=${encodeURIComponent(trimmed)}`,
      ),
    enabled: trimmed.length >= 2,
    staleTime: 30 * 1000,
    placeholderData: keepPreviousData,
  });
}
