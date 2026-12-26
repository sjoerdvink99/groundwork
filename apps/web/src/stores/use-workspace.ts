import { emptyWorkspace, type Workspace } from "./workspace-ops";
import { useWorkspaceStore } from "./workspace-store";

const EMPTY: Workspace = emptyWorkspace();

export function useWorkspace(corpusId: string): Workspace {
  return useWorkspaceStore((s) => s.workspaces[corpusId] ?? EMPTY);
}
