import type { OperationType } from "@/lib/operations";
import type { AgentSSEEvent, UseCase } from "@/lib/types";
import { BASE, fetchOk } from "@/lib/fetch";

export interface AgentRequestBody {
  operation: OperationType;
  query: string;
  selected_argument_ids: string[];
  authored_claims?: { id: string; text: string }[];
  semantic_groups?: { label: string; argument_ids: string[] }[];
  hint?: string;
  use_case: UseCase;
}

function parseFrame(frame: string): AgentSSEEvent | null {
  const lines = frame.split("\n");
  const type = lines
    .find((l) => l.startsWith("event: "))
    ?.slice(7)
    .trim();
  const data = lines.find((l) => l.startsWith("data: "))?.slice(6);
  return type && data ? ({ type, data: JSON.parse(data) } as AgentSSEEvent) : null;
}

export async function* streamAgent(
  corpusId: string,
  body: AgentRequestBody,
  signal: AbortSignal,
): AsyncGenerator<AgentSSEEvent> {
  const response = await fetchOk(`${BASE}/corpora/${corpusId}/agent`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  const reader = response.body?.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";

  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    const frames = (buffer + value).split("\n\n");
    buffer = frames.pop() ?? "";
    for (const frame of frames) {
      const event = parseFrame(frame);
      if (event?.type === "agent.done") return;
      if (event) yield event;
    }
  }
  throw new Error("The connection closed before the run finished.");
}
