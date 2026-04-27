import type { CommandResult } from "@/lib/types";
import { BASE, fetchJson } from "@/lib/fetch";

export async function runCommand(corpusId: string, utterance: string): Promise<CommandResult> {
  return fetchJson<CommandResult>(`${BASE}/corpora/${corpusId}/command`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ utterance }),
  });
}
