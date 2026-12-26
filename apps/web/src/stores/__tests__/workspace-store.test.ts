import { beforeEach, describe, expect, it } from "vitest";
import type { EvidencePayload } from "@/lib/types";
import { applyOperation, emptyWorkspace, type WorkspaceResult } from "../workspace-ops";
import { useWorkspaceStore } from "../workspace-store";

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
  beforeEach(() => useWorkspaceStore.setState({ workspaces: {}, histories: {} }));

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

describe("undo and redo", () => {
  beforeEach(() => useWorkspaceStore.setState({ workspaces: {}, histories: {} }));

  const store = () => useWorkspaceStore.getState();
  const nextEvent = () => Promise.resolve();

  it("treats everything changed in one event as one step", async () => {
    const claim = store().addAuthored(CORPUS, "claim", "claim");
    const note = store().addAuthored(CORPUS, "grounds", "note");
    await nextEvent();
    const before = workspace();
    store().removeNode(CORPUS, claim);
    store().removeNode(CORPUS, note);

    store().undo(CORPUS);
    expect(workspace()).toEqual(before);
    store().undo(CORPUS);
    expect(workspace().nodes).toEqual([]);
  });

  it("replays to the visible state after undo and redo", async () => {
    store().addAuthored(CORPUS, "claim", "first");
    await nextEvent();
    store().addAuthored(CORPUS, "claim", "second");
    store().undo(CORPUS);
    expect(replay().nodes).toEqual(workspace().nodes);
    expect(workspace().nodes).toHaveLength(1);
    store().redo(CORPUS);
    expect(replay().nodes).toEqual(workspace().nodes);
    expect(workspace().nodes).toHaveLength(2);
  });

  it("drops the redo path when the analyst edits again", async () => {
    store().addAuthored(CORPUS, "claim", "first");
    await nextEvent();
    store().undo(CORPUS);
    store().addAuthored(CORPUS, "claim", "other");
    store().redo(CORPUS);
    expect(workspace().nodes.map((n) => n.text)).toEqual(["other"]);
  });

  it("brings a cleared canvas back", async () => {
    store().addAuthored(CORPUS, "claim", "kept");
    await nextEvent();
    store().clear(CORPUS);
    expect(workspace().nodes).toEqual([]);
    store().undo(CORPUS);
    expect(workspace().nodes[0].text).toBe("kept");
  });

  it("ignores a move that goes nowhere", async () => {
    const id = store().addAuthored(CORPUS, "claim", "still", { x: 1, y: 2 });
    await nextEvent();
    store().moveNode(CORPUS, id, 1, 2);
    expect(store().histories[CORPUS].past).toHaveLength(1);
  });

  it("keeps what the agent wrote since the undone edit", async () => {
    const id = store().addResult(CORPUS, runningResult());
    await nextEvent();
    store().addAuthored(CORPUS, "claim", "written during the run");
    store().updateResult(CORPUS, id, { payload: payload() });
    store().updateResult(CORPUS, id, { text: "Done.", status: "done" });

    store().undo(CORPUS);
    expect(workspace().nodes).toEqual([]);
    expect(workspace().results[0]).toMatchObject({ text: "Done.", status: "done" });
    expect(workspace().results[0].payload).toEqual(payload());
    expect(replay().results).toEqual(workspace().results);
  });

  it("undoes a stance together with the pill removal that caused it", async () => {
    const id = store().addResult(CORPUS, runningResult());
    store().updateResult(CORPUS, id, { payload: payload(), status: "done" });
    const note = store().addAuthored(CORPUS, "grounds", "note");
    await nextEvent();
    store().removeNode(CORPUS, note);
    await nextEvent();
    const current = workspace().results[0].payload as EvidencePayload;
    store().followCuration(CORPUS, id, {
      ...current,
      supporting: [],
      neutral: [{ ...current.supporting[0], stance: "neutral", off_canvas: true }],
    });
    expect((workspace().results[0].payload as EvidencePayload).supporting).toEqual([]);

    store().undo(CORPUS);
    expect(workspace().nodes).toHaveLength(1);
    expect(workspace().results[0].payload).toEqual(payload());
  });

  it("brings back a run that was removed while running as stopped", async () => {
    const id = store().addResult(CORPUS, runningResult());
    await nextEvent();
    store().removeResult(CORPUS, id);
    store().undo(CORPUS);
    expect(workspace().results[0]).toMatchObject({ status: "stopped" });
  });
});
