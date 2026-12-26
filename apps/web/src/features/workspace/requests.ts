import {
  themeNodeId,
  type OperationRequest,
  type SemanticGroup,
  type WorkspaceNode,
} from "@/stores/workspace-store";

type AuthoredText = Pick<WorkspaceNode, "id" | "text">;

function authoredRequest(
  operationType: OperationRequest["operationType"],
  label: string,
  authored: AuthoredText[],
): OperationRequest {
  return {
    operationType,
    label,
    argumentIds: [],
    authoredClaims: authored.map(({ id, text }) => ({ id, text })),
    pillIds: authored.map(({ id }) => id),
  };
}

export function authoredClaims(nodes: WorkspaceNode[]): WorkspaceNode[] {
  return nodes.filter((n) => n.origin === "authored" && n.componentType === "claim");
}

export function statedClaims(nodes: WorkspaceNode[]): WorkspaceNode[] {
  return authoredClaims(nodes).filter((n) => n.text.trim());
}

export function evidenceRequest(claim: AuthoredText): OperationRequest {
  return { ...authoredRequest("evidence", "Find evidence", [claim]), materializeChain: true };
}

export function weighRequest(claims: AuthoredText[]): OperationRequest {
  return { ...authoredRequest("weigh", "Weigh claims", claims), materializeChain: true };
}

export function impactRequest(note: AuthoredText): OperationRequest {
  return authoredRequest("impact", "Trace impact", [note]);
}

export function themeRequest(group: SemanticGroup): OperationRequest {
  return {
    operationType: "claim",
    label: `Summarize "${group.label}"`,
    argumentIds: group.argumentIds,
    pillIds: [themeNodeId(group.id)],
  };
}

export function withCurrentText(
  request: OperationRequest,
  nodes: WorkspaceNode[],
): OperationRequest {
  const texts = new Map(nodes.map((n) => [n.id, n.text]));
  return {
    ...request,
    authoredClaims: request.authoredClaims?.map(({ id, text }) => ({
      id,
      text: texts.get(id)?.trim() || text,
    })),
  };
}
