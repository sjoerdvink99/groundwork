import { useCallback } from "react";
import { useReactFlow } from "@xyflow/react";
import { useWorkspaceStore, type AuthoredKind } from "@/stores/workspace-store";
import { nextClaimPosition } from "./chain";
import { authoredClaims } from "./requests";

export function useAddAuthored(corpusId: string) {
  const { fitView } = useReactFlow();
  return useCallback(
    (kind: AuthoredKind) => {
      const store = useWorkspaceStore.getState();
      const nodes = store.workspaces[corpusId]?.nodes ?? [];
      const position = kind === "claim" ? nextClaimPosition(authoredClaims(nodes)) : undefined;
      const id = store.addAuthored(corpusId, kind, "", position);
      window.setTimeout(() => fitView({ nodes: [{ id }], padding: 2.5, duration: 400 }), 80);
    },
    [corpusId, fitView],
  );
}
