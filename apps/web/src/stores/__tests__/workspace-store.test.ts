import { beforeEach, describe, expect, it, vi } from "vitest";
import type { EvidencePayload } from "@/lib/types";
import { applyOperation, emptyWorkspace, type WorkspaceResult } from "../workspace-ops";
import { useWorkspaceStore } from "../workspace-store";

vi.hoisted(() => {
  const localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  vi.stubGlobal("window", { localStorage });
});

const CORPUS = "corpus";

function runningResult(): Omit<WorkspaceResult, "id"> {
  return {
    operation: "evidence",
    label: "Find evidence",
    argumentIds: [],
    sourcePillIds: null,
    citationMap: {},
    payload: null,
    text: "",
    status: "running",
    reasoning: [],
    matchSignature: "",
    x: 0,
    y: 0,
  };
}

function payload(): EvidencePayload {
  const piece = { argument_id: "a1", handle: "", text: "", confidence: 0.8, rationale: "" };
  return {
    type: "evidence",
    hypothesis: { id: "h1", text: "claim" },
    supporting: [{ ...piece, stance: "support" }],
    opposing: [],
    evidence_pool_size: 1,
  };
}

function workspace() {
  return useWorkspaceStore.getState().workspaces[CORPUS];
}

function replay() {
  const replayed = emptyWorkspace();
  for (const record of workspace().log) applyOperation(replayed, structuredClone(record));
  return replayed;
}

describe("workspace store", () => {
  beforeEach(() => useWorkspaceStore.setState({ workspaces: {} }));

  it("replays to the live state when evidence is curated while narration streams", () => {
    const store = useWorkspaceStore.getState();
    const id = store.addResult(CORPUS, runningResult());
    store.updateResult(CORPUS, id, { payload: payload() });
    store.setStance(CORPUS, { resultId: id, claimId: "h1", evidenceKey: "a1" }, "neutral");
    store.updateResult(CORPUS, id, { text: "Supported by [A1].", status: "done" });

    const { results, nodes } = replay();
    expect(results).toEqual(workspace().results);
    expect(nodes).toEqual(workspace().nodes);
  });

  it("marks narration stale when the stance moved before the narration finished", () => {
    const store = useWorkspaceStore.getState();
    const id = store.addResult(CORPUS, runningResult());
    store.updateResult(CORPUS, id, { payload: payload() });
    store.setStance(CORPUS, { resultId: id, claimId: "h1", evidenceKey: "a1" }, "attack");
    store.updateResult(CORPUS, id, { status: "done" });

    expect(workspace().results[0].narrationSignature).toBe("h1=1/0");
  });

  it("keeps the whole log, so long sessions still replay", () => {
    const store = useWorkspaceStore.getState();
    for (let i = 0; i < 600; i += 1) store.addAuthored(CORPUS, "claim", `claim ${i}`);
    expect(workspace().log).toHaveLength(600);
    expect(replay().nodes).toEqual(workspace().nodes);
  });
});
