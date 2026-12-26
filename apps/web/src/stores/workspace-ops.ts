import {
  claimsOf,
  isStancePayload,
  pieceKey,
  withClaimPieces,
  type StancePayload,
} from "@/lib/evidence";
import {
  admissible,
  AUTHORABLE_EDGES,
  type Actor,
  type EdgeKind,
  type NodeKind,
} from "@/lib/grammar";
import type { OperationType } from "@/lib/operations";
import type {
  CitationHandle,
  EvidencePiece,
  EvidenceStance,
  OperationResultPayload,
  SubstrateSpace,
  ToulminComponentType,
  ToulminEdgeType,
} from "@/lib/types";

export type WorkspaceNodeOrigin = "substrate" | "generated" | "authored";
export type AuthoredKind = ToulminComponentType;
export type Assessment = "confirmed" | "questioned" | "rejected";

export interface WorkspaceNode {
  id: string;
  componentId: string;
  argumentId: string;
  componentType: ToulminComponentType;
  text: string;
  x: number;
  y: number;
  origin: WorkspaceNodeOrigin;
  rationale?: string;
}

export type WorkspaceNodeInput = Omit<WorkspaceNode, "id" | "x" | "y"> & {
  id?: string;
  x?: number;
  y?: number;
};

export type WorkspaceResultStatus = "running" | "done" | "stopped" | "error";

export interface OperationRequest {
  operationType: OperationType;
  label: string;
  hint?: string;
  argumentIds: string[];
  authoredClaims?: { id: string; text: string }[];
  pillIds?: string[];
  materializeChain?: boolean;
}

export interface ResultProgress {
  done: number;
  total: number;
}

export interface WorkspaceResult {
  id: string;
  operation: string;
  label: string;
  argumentIds: string[];
  sourcePillIds: string[] | null;
  citationMap: Record<string, CitationHandle>;
  payload: OperationResultPayload | null;
  text: string;
  status: WorkspaceResultStatus;
  reasoning: string[];
  matchSignature: string;
  narrationSignature?: string;
  request?: OperationRequest;
  progress?: ResultProgress;
  error?: string;
  x: number;
  y: number;
}

export interface ManualEdge {
  id: string;
  source: string;
  target: string;
  relation: ToulminEdgeType;
}

export interface SemanticGroup {
  id: string;
  label: string;
  space: SubstrateSpace;
  componentIds: string[];
  argumentIds: string[];
  interpretation: string;
}

export interface ThemeNode {
  groupId: string;
  x: number;
  y: number;
}

export interface CollapsedArgument {
  argumentId: string;
  x: number;
  y: number;
  originX: number;
  originY: number;
}

export interface Workspace {
  nodes: WorkspaceNode[];
  results: WorkspaceResult[];
  edges: ManualEdge[];
  assessments: Record<string, Assessment>;
  groups: SemanticGroup[];
  themeNodes: ThemeNode[];
  collapsedArguments: CollapsedArgument[];
  log: OperationRecord[];
}

export function emptyWorkspace(): Workspace {
  return {
    nodes: [],
    results: [],
    edges: [],
    assessments: {},
    groups: [],
    themeNodes: [],
    collapsedArguments: [],
    log: [],
  };
}

export function themeNodeId(groupId: string): string {
  return `theme:${groupId}`;
}

export function groupIdFromNode(nodeId: string): string | null {
  return nodeId.startsWith("theme:") ? nodeId.slice(6) : null;
}

export interface PromoteLink {
  relation: EdgeKind;
  targetKind: NodeKind;
  componentId?: string;
  argumentId?: string;
}

export interface StanceTarget {
  resultId: string;
  claimId: string;
  evidenceKey: string;
}

export interface OperationParams {
  MATERIALIZE:
    | { components: WorkspaceNodeInput[]; layout: "grid" | "cluster" }
    | { theme: { groupId: string; x: number; y: number } };
  AUTHOR: { id: string; kind?: AuthoredKind; text: string; position?: { x: number; y: number } };
  LINK: { edgeId: string; source: string; target: string; relation: EdgeKind };
  RELABEL: { edgeId: string; relation: EdgeKind };
  DELETE: { nodeId?: string; edgeId?: string; resultId?: string; themeGroupId?: string };
  GROUP: { group: SemanticGroup };
  INTERPRET: { groupId: string; label?: string; interpretation?: string };
  DISSOLVE: { groupId: string };
  OVERRIDE: StanceTarget & { stance: EvidenceStance | null; evidence?: EvidencePiece };
  SET_ASIDE: StanceTarget & { aside: boolean; offCanvas?: boolean };
  ASSESS: { componentId: string; assessment: Assessment | null };
  PROMOTE: {
    id: string;
    kind: AuthoredKind;
    text: string;
    rationale?: string;
    position?: { x: number; y: number };
    links: PromoteLink[];
  };
  RECORD: { result: WorkspaceResult };
}

export type OperationName = keyof OperationParams;

export type OperationRecord<N extends OperationName = OperationName> = {
  [K in N]: { id: string; name: K; actor: Actor; ts: number; params: OperationParams[K] };
}[N];

export function operationRecord<N extends OperationName>(
  name: N,
  actor: Actor,
  params: OperationParams[N],
): OperationRecord<N> {
  return { id: crypto.randomUUID(), name, actor, ts: Date.now(), params } as OperationRecord<N>;
}

const GRID_ORIGIN_X = 48;
const GRID_ORIGIN_Y = 48;
const GRID_STEP_X = 236;
const GRID_STEP_Y = 118;
const GRID_COLUMNS = 4;
const CLUSTER_GAP_Y = 140;

function maxBottom(nodes: WorkspaceNode[]): number {
  return nodes.reduce((acc, n) => Math.max(acc, n.y + GRID_STEP_Y), GRID_ORIGIN_Y);
}

function endpointKind(ws: Workspace, id: string): NodeKind | null {
  const groupId = groupIdFromNode(id);
  if (groupId) return ws.themeNodes.some((t) => t.groupId === groupId) ? "theme" : null;
  return ws.nodes.find((n) => n.id === id)?.componentType ?? null;
}

function edgeExists(ws: Workspace, source: string, target: string): boolean {
  return ws.edges.some(
    (e) =>
      (e.source === source && e.target === target) || (e.source === target && e.target === source),
  );
}

function removeNodeById(ws: Workspace, id: string): boolean {
  const node = ws.nodes.find((n) => n.id === id);
  if (!node) return false;
  delete ws.assessments[node.componentId];
  ws.nodes = ws.nodes.filter((n) => n.id !== id);
  ws.edges = ws.edges.filter((e) => e.source !== id && e.target !== id);
  return true;
}

function removeThemeNodeById(ws: Workspace, groupId: string): boolean {
  if (!ws.themeNodes.some((t) => t.groupId === groupId)) return false;
  const nodeId = themeNodeId(groupId);
  ws.themeNodes = ws.themeNodes.filter((t) => t.groupId !== groupId);
  ws.edges = ws.edges.filter((e) => e.source !== nodeId && e.target !== nodeId);
  return true;
}

function addAuthoredNode(
  ws: Workspace,
  {
    id,
    position,
    ...content
  }: {
    id: string;
    componentType: ToulminComponentType;
    text: string;
    rationale?: string;
    position?: { x: number; y: number };
  },
): boolean {
  if (ws.nodes.some((n) => n.id === id)) return false;
  const authoredCount = ws.nodes.filter((n) => n.origin === "authored").length;
  ws.nodes.push({
    ...content,
    id,
    componentId: `authored:${id}`,
    argumentId: `authored:${id}`,
    origin: "authored",
    x: position?.x ?? GRID_ORIGIN_X + 12,
    y: position?.y ?? GRID_ORIGIN_Y + authoredCount * 128,
  });
  return true;
}

function authorable(relation: EdgeKind, source: NodeKind | null, target: NodeKind | null): boolean {
  return (
    source !== null &&
    target !== null &&
    AUTHORABLE_EDGES.includes(relation) &&
    admissible(relation, source, target)
  );
}

function restance(piece: EvidencePiece, stance: EvidenceStance): EvidencePiece {
  const next: EvidencePiece = {
    ...piece,
    stance,
    prior_stance: piece.prior_stance ?? piece.stance,
  };
  delete next.off_canvas;
  if (next.prior_stance === stance) delete next.prior_stance;
  return next;
}

function curateClaim(
  ws: Workspace,
  { resultId, claimId, evidenceKey }: StanceTarget,
  curate: (piece: EvidencePiece | undefined) => EvidencePiece | null | undefined,
): boolean {
  const result = ws.results.find((r) => r.id === resultId);
  if (!result || !isStancePayload(result.payload)) return false;
  const pieces = claimsOf(result.payload).find((c) => c.id === claimId)?.pieces;
  if (!pieces) return false;
  const current = pieces.find((p) => pieceKey(p) === evidenceKey);
  const next = curate(current);
  if (next === undefined) return false;
  const curated = current
    ? pieces.flatMap((p) => (p === current ? (next ? [next] : []) : [p]))
    : next
      ? [...pieces, next]
      : pieces;
  result.payload = withClaimPieces(result.payload, claimId, curated);
  return true;
}

export function applyOperation(ws: Workspace, record: OperationRecord): boolean {
  const agentOperation = record.name === "RECORD";
  if (agentOperation !== (record.actor === "agent")) return false;

  switch (record.name) {
    case "MATERIALIZE": {
      const { params } = record;
      if ("theme" in params) {
        const { groupId, x, y } = params.theme;
        if (!ws.groups.some((g) => g.id === groupId)) return false;
        if (ws.themeNodes.some((t) => t.groupId === groupId)) return false;
        ws.themeNodes.push({ groupId, x, y });
        return true;
      }
      const present = new Set(ws.nodes.map((n) => n.componentId));
      const anchorY =
        params.layout === "cluster" && ws.nodes.length > 0
          ? maxBottom(ws.nodes) + CLUSTER_GAP_Y
          : GRID_ORIGIN_Y;
      let added = false;
      for (const input of params.components) {
        if (present.has(input.componentId)) continue;
        present.add(input.componentId);
        const index = ws.nodes.length;
        const position =
          params.layout === "cluster"
            ? { x: GRID_ORIGIN_X + (input.x ?? 0), y: anchorY + (input.y ?? 0) }
            : {
                x: input.x ?? GRID_ORIGIN_X + (index % GRID_COLUMNS) * GRID_STEP_X,
                y: input.y ?? GRID_ORIGIN_Y + Math.floor(index / GRID_COLUMNS) * GRID_STEP_Y,
              };
        ws.nodes.push({ ...input, id: input.id ?? crypto.randomUUID(), ...position });
        added = true;
      }
      return added;
    }

    case "AUTHOR": {
      const { params } = record;
      if (params.kind) return addAuthoredNode(ws, { ...params, componentType: params.kind });
      const node = ws.nodes.find((n) => n.id === params.id);
      if (!node || node.origin === "substrate") return false;
      node.text = params.text;
      return true;
    }

    case "PROMOTE": {
      const { params } = record;
      const added = addAuthoredNode(ws, {
        id: params.id,
        componentType: params.kind,
        text: params.text,
        rationale: params.rationale,
        position: params.position,
      });
      if (!added) return false;
      params.links.forEach((link, index) => {
        const node = ws.nodes.find(
          (n) =>
            n.id !== params.id &&
            n.componentType === link.targetKind &&
            ((link.componentId && n.componentId === link.componentId) ||
              (link.argumentId && n.argumentId === link.argumentId)),
        );
        if (!node) return;
        const outgoing = authorable(link.relation, params.kind, link.targetKind);
        if (!outgoing && !authorable(link.relation, link.targetKind, params.kind)) return;
        if (edgeExists(ws, params.id, node.id)) return;
        ws.edges.push({
          id: `${record.id}:link:${index}`,
          source: outgoing ? params.id : node.id,
          target: outgoing ? node.id : params.id,
          relation: link.relation,
        });
      });
      return true;
    }

    case "LINK": {
      const { params } = record;
      if (params.source === params.target) return false;
      const source = endpointKind(ws, params.source);
      const target = endpointKind(ws, params.target);
      if (!authorable(params.relation, source, target)) return false;
      if (edgeExists(ws, params.source, params.target)) return false;
      ws.edges.push({
        id: params.edgeId,
        source: params.source,
        target: params.target,
        relation: params.relation,
      });
      return true;
    }

    case "RELABEL": {
      const { params } = record;
      const edge = ws.edges.find((e) => e.id === params.edgeId);
      if (!edge) return false;
      const source = endpointKind(ws, edge.source);
      const target = endpointKind(ws, edge.target);
      if (!authorable(params.relation, source, target)) return false;
      edge.relation = params.relation;
      return true;
    }

    case "DELETE": {
      const { params } = record;
      if (params.nodeId) return removeNodeById(ws, params.nodeId);
      if (params.edgeId) {
        const before = ws.edges.length;
        ws.edges = ws.edges.filter((e) => e.id !== params.edgeId);
        return ws.edges.length < before;
      }
      if (params.resultId) {
        const before = ws.results.length;
        ws.results = ws.results.filter((r) => r.id !== params.resultId);
        return ws.results.length < before;
      }
      if (params.themeGroupId) return removeThemeNodeById(ws, params.themeGroupId);
      return false;
    }

    case "GROUP": {
      const { params } = record;
      if (params.group.componentIds.length < 2) return false;
      if (ws.groups.some((g) => g.id === params.group.id)) return false;
      ws.groups.push({ ...params.group });
      return true;
    }

    case "INTERPRET": {
      const { params } = record;
      const group = ws.groups.find((g) => g.id === params.groupId);
      if (!group) return false;
      if (params.label !== undefined) {
        if (!params.label.trim()) return false;
        group.label = params.label.trim();
      }
      if (params.interpretation !== undefined) {
        group.interpretation = params.interpretation.trim();
      }
      return true;
    }

    case "DISSOLVE": {
      const { params } = record;
      if (!ws.groups.some((g) => g.id === params.groupId)) return false;
      ws.groups = ws.groups.filter((g) => g.id !== params.groupId);
      removeThemeNodeById(ws, params.groupId);
      return true;
    }

    case "OVERRIDE": {
      const { params } = record;
      return curateClaim(ws, params, (piece) => {
        if (params.stance === null) return piece?.authored_link ? null : undefined;
        if (!piece) return params.evidence && { ...params.evidence, stance: params.stance };
        return piece.stance === params.stance ? undefined : restance(piece, params.stance);
      });
    }

    case "SET_ASIDE": {
      const { params } = record;
      return curateClaim(ws, params, (piece) => {
        if (!piece || (piece.stance === "neutral") === params.aside) return undefined;
        if (!params.aside) return piece.prior_stance && restance(piece, piece.prior_stance);
        const aside = restance(piece, "neutral");
        return params.offCanvas ? { ...aside, off_canvas: true } : aside;
      });
    }

    case "ASSESS": {
      const { params } = record;
      if (params.assessment) ws.assessments[params.componentId] = params.assessment;
      else if (params.componentId in ws.assessments) delete ws.assessments[params.componentId];
      else return false;
      return true;
    }

    case "RECORD": {
      const { params } = record;
      if (ws.results.some((r) => r.id === params.result.id)) return false;
      ws.results.push({ ...params.result });
      return true;
    }
  }
}

export function groupSignature(groups: SemanticGroup[]): string {
  return groups
    .map((g) => `${g.label}:${[...g.argumentIds].sort().join(",")}`)
    .sort()
    .join("|");
}

export function matchSignature(
  ws: Pick<Workspace, "nodes" | "groups" | "assessments">,
  argumentIds: string[],
): string {
  const args = [...new Set(argumentIds)].sort();
  const argSet = new Set(args);
  const assessed = ws.nodes
    .filter((n) => argSet.has(n.argumentId) && ws.assessments[n.componentId])
    .map((n) => `${n.componentId}=${ws.assessments[n.componentId]}`)
    .sort();
  return `${groupSignature(ws.groups)}#${args.join(",")}#${assessed.join(",")}`;
}

export function verdictSignature(payload: OperationResultPayload | null): string {
  if (!payload) return "";
  const claim = (id: string, supporting: number, opposing: number) =>
    `${id}=${supporting}/${opposing}`;
  if (payload.type === "weigh") {
    return payload.hypotheses
      .map((h) => claim(h.id, h.supporting.length, h.opposing.length))
      .join("|");
  }
  if (payload.type === "evidence") {
    return claim(payload.hypothesis.id, payload.supporting.length, payload.opposing.length);
  }
  if (payload.type === "impact") {
    return claim(payload.note.id, payload.strengthens.length, payload.weakens.length);
  }
  return "";
}

function curationRecord(
  target: StanceTarget,
  before: EvidencePiece | undefined,
  after: EvidencePiece | undefined,
): OperationRecord | null {
  if (!after) return operationRecord("OVERRIDE", "analyst", { ...target, stance: null });
  if (!before) {
    return operationRecord("OVERRIDE", "analyst", {
      ...target,
      stance: after.stance,
      evidence: after,
    });
  }
  if (before.stance === after.stance) return null;
  if (after.stance === "neutral") {
    const offCanvas = after.off_canvas;
    return operationRecord("SET_ASIDE", "analyst", { ...target, aside: true, offCanvas });
  }
  if (before.stance === "neutral" && before.prior_stance === after.stance) {
    return operationRecord("SET_ASIDE", "analyst", { ...target, aside: false });
  }
  return operationRecord("OVERRIDE", "analyst", { ...target, stance: after.stance });
}

export function curationRecords(
  resultId: string,
  previous: OperationResultPayload | null,
  next: StancePayload,
): OperationRecord[] {
  if (!isStancePayload(previous)) return [];
  const evidenceBefore = new Map(claimsOf(previous).map((c) => [c.id, c.pieces]));
  return claimsOf(next).flatMap(({ id: claimId, pieces }) => {
    const before = new Map(evidenceBefore.get(claimId)?.map((p) => [pieceKey(p), p]));
    const after = new Map(pieces.map((p) => [pieceKey(p), p]));
    return [...new Set([...before.keys(), ...after.keys()])].flatMap((evidenceKey) => {
      const target = { resultId, claimId, evidenceKey };
      return curationRecord(target, before.get(evidenceKey), after.get(evidenceKey)) ?? [];
    });
  });
}
