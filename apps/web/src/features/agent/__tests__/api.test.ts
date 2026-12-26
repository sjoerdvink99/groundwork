import { afterEach, describe, expect, it, vi } from "vitest";
import type { AgentSSEEvent } from "@/lib/types";
import { streamAgent, type AgentRequestBody } from "../api";

const BODY: AgentRequestBody = {
  operation: "gap",
  query: "Detect gaps",
  selected_argument_ids: ["a1"],
  use_case: "science",
};

function respond(chunks: string[], init?: ResponseInit) {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
  vi.stubGlobal("fetch", async () => new Response(body, init));
}

async function collect() {
  const events: AgentSSEEvent[] = [];
  for await (const event of streamAgent("corpus", BODY, new AbortController().signal)) {
    events.push(event);
  }
  return events;
}

const DONE = 'event: agent.done\ndata: {"exit_reason": "complete"}\n\n';

describe("streamAgent", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("joins frames that arrive in pieces and skips keep-alive lines", async () => {
    respond([": ping\n\nevent: prog", 'ress\ndata: {"done": 1, "to', 'tal": 4}\n\n', DONE]);
    expect(await collect()).toEqual([{ type: "progress", data: { done: 1, total: 4 } }]);
  });

  it("fails when the connection closes early", async () => {
    respond(['event: reasoning\ndata: {"text": "Searching"}\n\n']);
    await expect(collect()).rejects.toThrow("closed before the run finished");
  });

  it("passes on the reason the server gives", async () => {
    respond(['{"detail": "The model cannot be reached."}'], { status: 502 });
    await expect(collect()).rejects.toThrow("The model cannot be reached.");
  });
});
