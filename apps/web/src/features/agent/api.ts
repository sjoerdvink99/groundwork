import type { OperationType } from "@/lib/operations";
import type { AgentSSEEvent, UseCase } from "@/lib/types";
import { BASE } from "@/lib/fetch";

const KNOWN_EVENT_TYPES = new Set<AgentSSEEvent["type"]>([
  "search_result",
  "message.delta",
  "agent.done",
  "error",
  "operation.result",
  "route",
  "reasoning",
  "citation_map",
  "agent.start",
  "agent.end",
]);

export interface AgentRequestBody {
  messages: { role: string; content: string }[];
  selected_argument_ids: string[];
  authored_claims?: { id: string; text: string }[];
  semantic_groups?: { label: string; argument_ids: string[] }[];
  operation: OperationType;
  hint?: string;
  use_case: UseCase;
}

export async function* streamAgent(
  corpusId: string,
  body: AgentRequestBody,
  signal: AbortSignal,
): AsyncGenerator<AgentSSEEvent> {
  const res = await fetch(`${BASE}/corpora/${corpusId}/agent`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });

  if (!res.ok || !res.body) {
    throw new Error(`${res.status} ${res.statusText}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let receivedDone = false;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const blocks = buffer.split("\n\n");
      buffer = blocks.pop() ?? "";
      for (const block of blocks) {
        if (!block.trim()) continue;
        const lines = block.split("\n");
        const eventLine = lines.find((l) => l.startsWith("event: "));
        const dataLine = lines.find((l) => l.startsWith("data: "));
        if (!eventLine || !dataLine) continue;
        const type = eventLine.slice(7).trim() as AgentSSEEvent["type"];
        if (!KNOWN_EVENT_TYPES.has(type)) continue;
        try {
          const data = JSON.parse(dataLine.slice(6).trim());
          if (type === "agent.done") receivedDone = true;
          yield { type, data } as AgentSSEEvent;
        } catch {
          continue;
        }
      }
    }
  } finally {
    reader.releaseLock();
  }

  if (!receivedDone) {
    yield {
      type: "agent.done",
      data: { argument_ids: [], elapsed_ms: 0, exit_reason: "error", steps_completed: 0 },
    };
  }
}
