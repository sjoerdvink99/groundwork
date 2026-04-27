import { useQuery } from "@tanstack/react-query";
import type { ArgumentDetail } from "@/lib/types";
import { BASE, fetchJson } from "@/lib/fetch";

export function useArgumentDetail(argumentId: string | null) {
  return useQuery({
    queryKey: ["argument", argumentId],
    queryFn: () => fetchJson<ArgumentDetail>(`${BASE}/arguments/${argumentId}`),
    enabled: Boolean(argumentId),
  });
}
