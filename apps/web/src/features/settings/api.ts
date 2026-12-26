import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BASE, fetchJson } from "@/lib/fetch";

export type LlmSlot = "extraction" | "workbench";
export type LlmProvider = "claude" | "local" | "openai";

export interface SlotStatus {
  provider: LlmProvider;
  base_url: string;
  model: string;
  key_hint: string | null;
  configured: boolean;
}

export interface LlmSessionStatus {
  extraction: SlotStatus;
  workbench: SlotStatus;
  openai_default_model: string;
  claude_default_model: string;
  claude_available: boolean;
  expires_in_seconds: number | null;
}

export interface SlotRequest {
  provider: LlmProvider;
  base_url?: string;
  model?: string;
  api_key?: string;
}

interface CostRange {
  low: number;
  high: number;
}

export interface ExtractionEstimate {
  provider: LlmProvider;
  model: string;
  priced: boolean;
  document_count: number;
  unmeasured_documents: number;
  char_count: number;
  segments: number;
  llm_calls: number;
  input_tokens: number;
  output_tokens: number;
  currency: string;
  cost_low: number | null;
  cost_high: number | null;
  openai_default_model: string;
  costs: Record<string, CostRange>;
}

const SESSION_KEY = ["llm-session"];

export function useLlmSession() {
  return useQuery({
    queryKey: SESSION_KEY,
    queryFn: () => fetchJson<LlmSessionStatus>(`${BASE}/llm-session`),
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchOnMount: "always",
  });
}

export function useConfigureSlot(slot: LlmSlot) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: SlotRequest) =>
      fetchJson<LlmSessionStatus>(`${BASE}/llm-session/${slot}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    onSuccess: (status) => {
      qc.setQueryData(SESSION_KEY, status);
      void qc.invalidateQueries({ queryKey: SESSION_KEY });
      void qc.invalidateQueries({ queryKey: ["extraction-estimate"] });
    },
  });
}

export function useResetSlot(slot: LlmSlot) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      fetchJson<LlmSessionStatus>(`${BASE}/llm-session/${slot}`, { method: "DELETE" }),
    onSuccess: (status) => {
      qc.setQueryData(SESSION_KEY, status);
      void qc.invalidateQueries({ queryKey: SESSION_KEY });
      void qc.invalidateQueries({ queryKey: ["extraction-estimate"] });
    },
  });
}

export function useExtractionEstimate(corpusId: string) {
  return useQuery({
    queryKey: ["extraction-estimate", corpusId],
    queryFn: () => fetchJson<ExtractionEstimate>(`${BASE}/corpora/${corpusId}/extraction-estimate`),
    enabled: Boolean(corpusId),
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchOnMount: "always",
  });
}
