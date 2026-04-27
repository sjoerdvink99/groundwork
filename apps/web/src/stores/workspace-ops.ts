import { pieceKey } from "@/features/workspace/piece-key";
import {
  admissible,
  AUTHORABLE_EDGES,
  type Actor,
  type EdgeKind,
  type NodeKind,
} from "@/lib/grammar";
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

export type WorkspaceResultStatus = "running" | "done" | "error";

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
  OVERRIDE: { resultId: string; claimId: string; evidenceKey: string; stance: EvidenceStance };
  SET_ASIDE: { resultId: string; claimId: string; evidenceKey: string; aside: boolean };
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

export interface OperationRecord<N extends OperationName = OperationName> {
  id: string;
  name: N;
  actor: Actor;
  ts: number;
  params: OperationParams[N];
}

export function operationRecord<N extends OperationName>(
  name: N,
  actor: Actor,
  params: OperationParams[N],
): OperationRecord<N> {
  return { id: crypto.randomUUID(), name, actor, ts: Date.now(), params };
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

function claimPieces(payload: OperationResultPayload, claimId: string): EvidencePiece[] | null {
  if (payload.type === "evidence" && payload.hypothesis.id === claimId) {
    return [...payload.supporting, ...payload.opposing, ...(payload.neutral ?? [])];
  }
  if (payload.type === "weigh") {
    const hypothesis = payload.hypotheses.find((h) => h.id === claimId);
    if (!hypothesis) return null;
    return [...hypothesis.supporting, ...hypothesis.opposing, ...(hypothesis.neutral ?? [])];
  }
  if (payload.type === "impact" && payload.note.id === claimId) {
    return [...payload.strengthens, ...payload.weakens];
  }
  return null;
}

function withClaimPieces(
  payload: OperationResultPayload,
  claimId: string,
  pieces: EvidencePiece[],
): OperationResultPayload {
  const supporting = pieces.filter((p) => p.stance === "support");
  const opposing = pieces.filter((p) => p.stance === "attack");
  const neutral = pieces.filter((p) => p.stance === "neutral");
  if (payload.type === "evidence") return { ...payload, supporting, opposing, neutral };
  if (payload.type === "weigh") {
    return {
      ...payload,
      hypotheses: payload.hypotheses.map((h) =>
        h.id === claimId ? { ...h, supporting, opposing, neutral } : h,
      ),
    };
  }
  if (payload.type === "impact") {
    return { ...payload, strengthens: supporting, weakens: opposing };
  }
  return payload;
}

function setStance(pieces: EvidencePiece[], key: string, stance: EvidenceStance): EvidencePiece[] {
  return pieces.map((p) => {
    if (pieceKey(p) !== key || p.stance === stance) return p;
    const next: EvidencePiece = { ...p, stance, prior_stance: p.prior_stance ?? p.stance };
    if (next.prior_stance === stance) delete next.prior_stance;
    return next;
  });
}

function curateStance(
  ws: Workspace,
  resultId: string,
  claimId: string,
  key: string,
  stance: (piece: EvidencePiece | undefined) => EvidenceStance | null,
): boolean {
  const result = ws.results.find((r) => r.id === resultId);
  if (!result?.payload) return false;
  const pieces = claimPieces(result.payload, claimId);
  if (!pieces) return false;
  const piece = pieces.find((p) => pieceKey(p) === key);
  const next = stance(piece);
  if (next === null) return false;
  result.payload = withClaimPieces(result.payload, claimId, setStance(pieces, key, next));
  return true;
}

export function applyOperation(ws: Workspace, record: OperationRecord): boolean {
  const agentOperation = record.name === "RECORD";
  if (agentOperation !== (record.actor === "agent")) return false;

  switch (record.name) {
    case "MATERIALIZE": {
      const params = record.params as OperationParams["MATERIALIZE"];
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
      const params = record.params as OperationParams["AUTHOR"];
      if (params.kind) {
        const authoredCount = ws.nodes.filter((n) => n.origin === "authored").length;
        ws.nodes.push({
          id: params.id,
          componentId: `authored:${params.id}`,
          argumentId: `authored:${params.id}`,
          componentType: params.kind,
          text: params.text,
          origin: "authored",
          x: params.position?.x ?? GRID_ORIGIN_X + 12,
          y: params.position?.y ?? GRID_ORIGIN_Y + authoredCount * 128,
        });
        return true;
      }
      const node = ws.nodes.find((n) => n.id === params.id);
      if (!node || node.origin === "substrate") return false;
      node.text = params.text;
      return true;
    }

    case "PROMOTE": {
      const params = record.params as OperationParams["PROMOTE"];
      const authoredCount = ws.nodes.filter((n) => n.origin === "authored").length;
      ws.nodes.push({
        id: params.id,
        componentId: `authored:${params.id}`,
        argumentId: `authored:${params.id}`,
        componentType: params.kind,
        text: params.text,
        origin: "authored",
        rationale: params.rationale,
        x: params.position?.x ?? GRID_ORIGIN_X + 12,
        y: params.position?.y ?? GRID_ORIGIN_Y + authoredCount * 128,
      });
      params.links.forEach((link, index) => {
        const node = ws.nodes.find(
          (n) =>
            n.id !== params.id &&
            n.componentType === link.targetKind &&
            ((link.componentId && n.componentId === link.componentId) ||
              (link.argumentId && n.argumentId === link.argumentId)),
        );
        if (!node) return;
        let source = params.id;
        let target = node.id;
        if (!admissible(link.relation, params.kind, link.targetKind)) {
          if (!admissible(link.relation, link.targetKind, params.kind)) return;
          source = node.id;
          target = params.id;
        }
        if (edgeExists(ws, params.id, node.id)) return;
        ws.edges.push({
          id: `${record.id}:link:${index}`,
          source,
          target,
          relation: link.relation,
        });
      });
      return true;
    }

    case "LINK": {
      const params = record.params as OperationParams["LINK"];
      if (params.source === params.target) return false;
      const sourceKind = endpointKind(ws, params.source);
      const targetKind = endpointKind(ws, params.target);
      if (!sourceKind || !targetKind) return false;
      if (!AUTHORABLE_EDGES.includes(params.relation)) return false;
      if (!admissible(params.relation, sourceKind, targetKind)) return false;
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
      const params = record.params as OperationParams["RELABEL"];
      const edge = ws.edges.find((e) => e.id === params.edgeId);
      if (!edge) return false;
      const sourceKind = endpointKind(ws, edge.source);
      const targetKind = endpointKind(ws, edge.target);
      if (!sourceKind || !targetKind) return false;
      if (!AUTHORABLE_EDGES.includes(params.relation)) return false;
      if (!admissible(params.relation, sourceKind, targetKind)) return false;
      edge.relation = params.relation;
      return true;
    }

    case "DELETE": {
      const params = record.params as OperationParams["DELETE"];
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
      const params = record.params as OperationParams["GROUP"];
      if (params.group.componentIds.length < 2) return false;
      if (ws.groups.some((g) => g.id === params.group.id)) return false;
      ws.groups.push({ ...params.group });
      return true;
    }

    case "INTERPRET": {
      const params = record.params as OperationParams["INTERPRET"];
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
      const params = record.params as OperationParams["DISSOLVE"];
      if (!ws.groups.some((g) => g.id === params.groupId)) return false;
      ws.groups = ws.groups.filter((g) => g.id !== params.groupId);
      removeThemeNodeById(ws, params.groupId);
      return true;
    }

    case "OVERRIDE": {
      const params = record.params as OperationParams["OVERRIDE"];
      return curateStance(ws, params.resultId, params.claimId, params.evidenceKey, (piece) =>
        piece && piece.stance !== params.stance ? params.stance : null,
      );
    }

    case "SET_ASIDE": {
      const params = record.params as OperationParams["SET_ASIDE"];
      return curateStance(ws, params.resultId, params.claimId, params.evidenceKey, (piece) => {
        if (!piece) return null;
        if (params.aside) return piece.stance === "neutral" ? null : "neutral";
        return piece.stance === "neutral" && piece.prior_stance ? piece.prior_stance : null;
      });
    }

    case "ASSESS": {
      const params = record.params as OperationParams["ASSESS"];
      if (params.assessment) ws.assessments[params.componentId] = params.assessment;
      else delete ws.assessments[params.componentId];
      return true;
    }

    case "RECORD": {
      const params = record.params as OperationParams["RECORD"];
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

interface StanceKey {
  claimId: string;
  evidenceKey: string;
  stance: EvidenceStance;
  prior: EvidenceStance | undefined;
}

function stanceEntries(payload: OperationResultPayload): StanceKey[] {
  const entries: StanceKey[] = [];
  const collect = (claimId: string, pieces: EvidencePiece[]) => {
    for (const p of pieces) {
      entries.push({
        claimId,
        evidenceKey: pieceKey(p),
        stance: p.stance,
        prior: p.prior_stance,
      });
    }
  };
  if (payload.type === "evidence") {
    collect(payload.hypothesis.id, [
      ...payload.supporting,
      ...payload.opposing,
      ...(payload.neutral ?? []),
    ]);
  } else if (payload.type === "weigh") {
    for (const h of payload.hypotheses) {
      collect(h.id, [...h.supporting, ...h.opposing, ...(h.neutral ?? [])]);
    }
  } else if (payload.type === "impact") {
    collect(payload.note.id, [...payload.strengthens, ...payload.weakens]);
  }
  return entries;
}

export function curationRecords(
  resultId: string,
  previous: OperationResultPayload | null,
  next: OperationResultPayload,
): OperationRecord[] {
  if (!previous) return [];
  const before = new Map(stanceEntries(previous).map((e) => [`${e.claimId}:${e.evidenceKey}`, e]));
  const records: OperationRecord[] = [];
  for (const entry of stanceEntries(next)) {
    const prior = before.get(`${entry.claimId}:${entry.evidenceKey}`);
    if (!prior || prior.stance === entry.stance) continue;
    const base = { resultId, claimId: entry.claimId, evidenceKey: entry.evidenceKey };
    if (entry.stance === "neutral") {
      records.push(operationRecord("SET_ASIDE", "analyst", { ...base, aside: true }));
    } else if (prior.stance === "neutral" && prior.prior === entry.stance) {
      records.push(operationRecord("SET_ASIDE", "analyst", { ...base, aside: false }));
    } else {
      records.push(operationRecord("OVERRIDE", "analyst", { ...base, stance: entry.stance }));
    }
  }
  return records;
}
