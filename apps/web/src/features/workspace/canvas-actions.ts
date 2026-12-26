import type { EvidenceStance } from "@/lib/types";
import { useSelectionStore } from "@/stores/selection-store";
import { emptyWorkspace } from "@/stores/workspace-ops";
import {
  groupIdFromNode,
  useWorkspaceStore,
  type OperationRequest,
  type StanceTarget,
} from "@/stores/workspace-store";
import { nextClaimPosition } from "./chain";
import { argumentIdFromNode } from "./collapse";
import type { Point } from "./relayout";
import {
  authoredClaims,
  evidenceRequest,
  impactRequest,
  statedClaims,
  themeRequest,
  weighRequest,
  withCurrentText,
} from "./requests";

export function canvasActions(corpusId: string) {
  const store = useWorkspaceStore.getState;
  const workspace = () => store().workspaces[corpusId] ?? emptyWorkspace();
  const request = (operation: OperationRequest) => store().requestOperation(corpusId, operation);
  const statedNode = (id: string) => workspace().nodes.find((n) => n.id === id && n.text.trim());
  const theme = (groupId: string) => workspace().groups.find((g) => g.id === groupId);

  return {
    changeText: (id: string, text: string) => store().updateNodeText(corpusId, id, text),
    removeNode: (id: string) => store().removeNode(corpusId, id),

    persistPosition(id: string, { x, y }: Point) {
      const groupId = groupIdFromNode(id);
      const argumentId = argumentIdFromNode(id);
      if (groupId) store().moveThemeNode(corpusId, groupId, x, y);
      else if (argumentId) store().moveCollapsedArgument(corpusId, argumentId, x, y);
      else if (workspace().results.some((r) => r.id === id)) store().moveResult(corpusId, id, x, y);
      else store().moveNode(corpusId, id, x, y);
    },

    findEvidence(id: string) {
      const claim = statedNode(id);
      if (claim) request(evidenceRequest(claim));
    },
    traceImpact(id: string) {
      const note = statedNode(id);
      if (note) request(impactRequest(note));
    },
    weighClaims() {
      const claims = statedClaims(workspace().nodes);
      if (claims.length >= 2) request(weighRequest(claims));
    },
    testAsClaim(text: string) {
      const position = nextClaimPosition(authoredClaims(workspace().nodes));
      store().promote(corpusId, { kind: "claim", text, position });
    },

    removeResult: (id: string) => store().removeResult(corpusId, id),
    stopResult: (id: string) => store().stopResult(corpusId, id),
    retryResult(id: string) {
      const failed = workspace().results.find((r) => r.id === id)?.request;
      if (!failed) return;
      store().removeResult(corpusId, id);
      request(withCurrentText(failed, workspace().nodes));
    },
    setStance: (target: StanceTarget, stance: EvidenceStance) =>
      store().setStance(corpusId, target, stance),

    interpretTheme: (groupId: string, text: string) =>
      store().setGroupInterpretation(corpusId, groupId, text),
    summarizeTheme(groupId: string) {
      const group = theme(groupId);
      if (group?.argumentIds.length) request(themeRequest(group));
    },
    selectThemeMembers(groupId: string) {
      const group = theme(groupId);
      if (!group) return;
      const selection = useSelectionStore.getState();
      selection.selectArguments(group.argumentIds);
      selection.setSelectedComponentIds(group.componentIds);
    },
    removeThemeNode: (groupId: string) => store().removeThemeNode(corpusId, groupId),
    dissolveTheme: (groupId: string) => store().removeGroup(corpusId, groupId),
  };
}

export type CanvasActions = ReturnType<typeof canvasActions>;
