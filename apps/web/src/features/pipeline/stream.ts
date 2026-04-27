import { useEffect, useState } from "react";
import type { PipelineStreamEvent } from "@/lib/types";
import { BASE } from "@/lib/fetch";
import { EMPTY_ACTIVITY, reduceActivity, type PipelineActivity } from "./activity";

const STREAM_EVENTS: PipelineStreamEvent["event"][] = [
  "run_stage",
  "documents_processed",
  "stage_started",
  "stage_advanced",
  "stage_finished",
  "pipeline_done",
  "error",
];

export function usePipelineActivity(runId: string | null): PipelineActivity {
  const [activity, setActivity] = useState<PipelineActivity>(EMPTY_ACTIVITY);

  useEffect(() => {
    if (!runId) return;

    setActivity(EMPTY_ACTIVITY);
    const source = new EventSource(`${BASE}/pipeline/${runId}/stream`);
    let sequence = 0;

    function handle(message: MessageEvent<string>) {
      let event: PipelineStreamEvent;
      try {
        event = JSON.parse(message.data) as PipelineStreamEvent;
      } catch {
        return;
      }
      sequence += 1;
      const seq = sequence;
      setActivity((current) => reduceActivity(current, event, seq));
      if (event.event === "pipeline_done" || event.event === "error") source.close();
    }

    for (const name of STREAM_EVENTS) source.addEventListener(name, handle);
    return () => source.close();
  }, [runId]);

  return activity;
}
