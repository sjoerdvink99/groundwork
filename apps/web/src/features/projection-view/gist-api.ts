import { useQuery } from "@tanstack/react-query";
import { BASE, fetchJson } from "@/lib/fetch";

const MAX_TEXTS = 24;

interface GistResult {
  gist: string;
}

export function useRegionGist(cacheKey: string, label: string, texts: string[]) {
  return useQuery({
    queryKey: ["region-gist", cacheKey],
    queryFn: () =>
      fetchJson<GistResult>(`${BASE}/gist`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label, texts: texts.slice(0, MAX_TEXTS) }),
      }),
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
  });
}
