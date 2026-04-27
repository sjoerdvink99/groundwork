import { useEffect, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { PipelineRun } from "@/lib/types";
import { BASE, fetchJson } from "@/lib/fetch";

const POLL_MS = 2000;

export function isRunActive(run: PipelineRun | null | undefined): boolean {
  return Boolean(run && run.stage !== "completed" && run.stage !== "failed");
}

export function useTriggerPipeline(corpusId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      fetchJson<PipelineRun>(`${BASE}/corpora/${corpusId}/pipeline`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      }),
    onSuccess: (run) => {
      qc.setQueryData(["pipeline-latest", corpusId], run);
      void qc.invalidateQueries({ queryKey: ["pipeline-latest", corpusId] });
    },
  });
}

export function usePipelineRun(runId: string | null) {
  return useQuery({
    queryKey: ["pipeline", runId],
    queryFn: () => fetchJson<PipelineRun>(`${BASE}/pipeline/${runId}`),
    enabled: Boolean(runId),
    refetchInterval: (query) => (isRunActive(query.state.data) ? POLL_MS : false),
  });
}

export function useLatestPipelineRun(corpusId: string) {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: ["pipeline-latest", corpusId],
    queryFn: () => fetchJson<PipelineRun | null>(`${BASE}/corpora/${corpusId}/pipeline/latest`),
    enabled: Boolean(corpusId),
    refetchInterval: (q) => (isRunActive(q.state.data) ? POLL_MS : false),
  });

  const previousStage = useRef<string | null>(null);
  const stage = query.data?.stage ?? null;

  useEffect(() => {
    const wasActive = previousStage.current !== null && previousStage.current !== "completed";
    previousStage.current = stage;
    if (stage !== "completed" || !wasActive) return;
    void qc.invalidateQueries({ queryKey: ["argument-graph", corpusId] });
    void qc.invalidateQueries({ queryKey: ["documents", corpusId] });
    void qc.invalidateQueries({ queryKey: ["corpora", corpusId] });
  }, [stage, corpusId, qc]);

  return query;
}
