import type { Workspace, WorkspaceResult } from "./workspace-ops";

const STEP_LIMIT = 100;

export interface WorkspaceHistory {
  past: Workspace[];
  future: Workspace[];
  restores: number;
}

export const EMPTY_HISTORY: WorkspaceHistory = { past: [], future: [], restores: 0 };

export function settled(result: WorkspaceResult): WorkspaceResult {
  if (result.status !== "running") return result;
  const answered = result.payload !== null || result.text !== "";
  return { ...result, progress: undefined, status: answered ? "done" : "stopped" };
}

export function recordedResults(ws: Workspace): Map<string, WorkspaceResult> {
  return new Map(
    ws.log.flatMap((record) =>
      record.name === "RECORD" ? [[record.params.result.id, record.params.result]] : [],
    ),
  );
}

function restore(snapshot: Workspace, current: Workspace): Workspace {
  const live = new Map(current.results.map((r) => [r.id, r]));
  const recorded = recordedResults(current);

  const refresh = (result: WorkspaceResult): WorkspaceResult => {
    const latest = live.get(result.id);
    if (!latest) return settled(result);
    return {
      ...result,
      text: latest.text,
      reasoning: latest.reasoning,
      citationMap: latest.citationMap,
      status: latest.status,
      error: latest.error,
      progress: latest.progress,
      narrationSignature: latest.narrationSignature,
      payload: result.payload ?? recorded.get(result.id)?.payload ?? null,
    };
  };

  return {
    ...snapshot,
    results: snapshot.results.map(refresh),
    log: snapshot.log.map((record) =>
      record.name === "RECORD"
        ? { ...record, params: { result: refresh(record.params.result) } }
        : record,
    ),
  };
}

export function recordStep(history: WorkspaceHistory, before: Workspace): WorkspaceHistory {
  return { ...history, past: [...history.past, before].slice(-STEP_LIMIT), future: [] };
}

export interface Restored {
  workspace: Workspace;
  history: WorkspaceHistory;
}

export function stepBack(history: WorkspaceHistory, current: Workspace): Restored | null {
  const snapshot = history.past.at(-1);
  if (!snapshot) return null;
  return {
    workspace: restore(snapshot, current),
    history: {
      past: history.past.slice(0, -1),
      future: [current, ...history.future],
      restores: history.restores + 1,
    },
  };
}

export function stepForward(history: WorkspaceHistory, current: Workspace): Restored | null {
  const [snapshot, ...future] = history.future;
  if (!snapshot) return null;
  return {
    workspace: restore(snapshot, current),
    history: { past: [...history.past, current], future, restores: history.restores + 1 },
  };
}
