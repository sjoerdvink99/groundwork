import { create } from "zustand";
import { persist } from "zustand/middleware";
import { immer } from "zustand/middleware/immer";
import type { OperationType } from "@/lib/operations";
import type { StancePayload } from "@/lib/evidence";
import type { EvidenceStance, OperationResultPayload, ToulminEdgeType } from "@/lib/types";
import {
  applyOperation,
  curationRecords,
  emptyWorkspace,
  operationRecord,
  verdictSignature,
  type Assessment,
  type AuthoredKind,
  type OperationName,
  type OperationParams,
  type OperationRecord,
  type PromoteLink,
  type SemanticGroup,
  type StanceTarget,
  type Workspace,
  type WorkspaceNodeInput,
  type WorkspaceResult,
} from "./workspace-ops";

export {
  groupIdFromNode,
  groupSignature,
  matchSignature,
  themeNodeId,
  verdictSignature,
} from "./workspace-ops";
export type {
  Assessment,
  AuthoredKind,
  CollapsedArgument,
  ManualEdge,
  OperationRecord,
  PromoteLink,
  SemanticGroup,
  StanceTarget,
  ThemeNode,
  Workspace,
  WorkspaceNode,
  WorkspaceNodeInput,
  WorkspaceNodeOrigin,
  WorkspaceResult,
  WorkspaceResultStatus,
} from "./workspace-ops";

function normalizePayload(payload: OperationResultPayload | null): void {
  if (!payload) return;
  switch (payload.type) {
    case "stability":
      payload.results ??= [];
      for (const r of payload.results) {
        r.load_bearing ??= [];
        r.robustness ??= "thin";
      }
      break;
    case "gap":
      payload.items ??= [];
      break;
    case "trace":
      payload.chains ??= [];
      break;
    case "compare":
      payload.pairs ??= [];
      break;
    case "rebuttal":
      payload.counters ??= [];
      payload.candidates ??= [];
      for (const c of payload.candidates) c.grounded_in ??= [];
      break;
    case "complete":
      payload.candidates ??= [];
      payload.gaps ??= [];
      break;
    case "generate":
      payload.candidates ??= [];
      for (const c of payload.candidates) c.supporting ??= [];
      break;
    case "summarize":
      payload.themes ??= [];
      payload.convergences ??= [];
      for (const t of payload.themes) t.claims ??= [];
      break;
    case "weakness":
      payload.items ??= [];
      break;
    case "evidence":
      payload.supporting ??= [];
      payload.opposing ??= [];
      break;
    case "weigh":
      payload.hypotheses ??= [];
      for (const h of payload.hypotheses) {
        h.supporting ??= [];
        h.opposing ??= [];
      }
      break;
    case "impact":
      payload.strengthens ??= [];
      payload.weakens ??= [];
      break;
  }
}

export interface OperationRequest {
  corpusId: string;
  operationType: OperationType;
  label: string;
  hint?: string;
  argumentIds: string[];
  authoredClaims?: { id: string; text: string }[];
  pillIds?: string[];
  materializeChain?: boolean;
}

type ResultPatch = Partial<
  Pick<WorkspaceResult, "text" | "reasoning" | "citationMap" | "payload" | "status">
>;

interface WorkspaceState {
  workspaces: Record<string, Workspace>;
  operationQueue: OperationRequest[];
  requestOperation: (request: OperationRequest) => void;
  dequeueOperation: () => void;
  addNodes: (corpusId: string, inputs: WorkspaceNodeInput[]) => void;
  addCluster: (corpusId: string, inputs: WorkspaceNodeInput[]) => void;
  addAuthored: (
    corpusId: string,
    kind: AuthoredKind,
    text: string,
    position?: { x: number; y: number },
  ) => string;
  promote: (
    corpusId: string,
    proposal: {
      kind: AuthoredKind;
      text: string;
      rationale?: string;
      position?: { x: number; y: number };
      links?: PromoteLink[];
    },
  ) => string;
  moveNode: (corpusId: string, id: string, x: number, y: number) => void;
  updateNodeText: (corpusId: string, id: string, text: string) => void;
  removeNode: (corpusId: string, id: string) => void;
  connectNodes: (
    corpusId: string,
    source: string,
    target: string,
    relation: ToulminEdgeType,
  ) => void;
  setEdgeRelation: (corpusId: string, id: string, relation: ToulminEdgeType) => void;
  removeEdge: (corpusId: string, id: string) => void;
  setAssessment: (corpusId: string, componentId: string, assessment: Assessment | null) => void;
  createGroup: (corpusId: string, group: Omit<SemanticGroup, "id" | "interpretation">) => string;
  renameGroup: (corpusId: string, id: string, label: string) => void;
  setGroupInterpretation: (corpusId: string, id: string, interpretation: string) => void;
  removeGroup: (corpusId: string, id: string) => void;
  addThemeNode: (corpusId: string, groupId: string, position: { x: number; y: number }) => void;
  moveThemeNode: (corpusId: string, groupId: string, x: number, y: number) => void;
  removeThemeNode: (corpusId: string, groupId: string) => void;
  collapseArgument: (
    corpusId: string,
    argumentId: string,
    position: { x: number; y: number },
  ) => void;
  expandArgument: (corpusId: string, argumentId: string, shiftNodeIds: string[]) => void;
  moveCollapsedArgument: (corpusId: string, argumentId: string, x: number, y: number) => void;
  addResult: (corpusId: string, result: Omit<WorkspaceResult, "id">) => string;
  updateResult: (corpusId: string, id: string, patch: ResultPatch) => void;
  curateResult: (corpusId: string, id: string, payload: StancePayload) => void;
  setStance: (corpusId: string, target: StanceTarget, stance: EvidenceStance) => void;
  moveResult: (corpusId: string, id: string, x: number, y: number) => void;
  removeResult: (corpusId: string, id: string) => void;
  clear: (corpusId: string) => void;
}

function ensureWorkspace(state: WorkspaceState, corpusId: string): Workspace {
  const existing = state.workspaces[corpusId];
  if (existing) return existing;
  const created = emptyWorkspace();
  state.workspaces[corpusId] = created;
  return created;
}

function recordedResult(ws: Workspace, id: string): WorkspaceResult | undefined {
  for (const record of ws.log) {
    if (record.name === "RECORD" && record.params.result.id === id) return record.params.result;
  }
}

function dispatch(state: WorkspaceState, corpusId: string, record: OperationRecord): boolean {
  const ws = ensureWorkspace(state, corpusId);
  if (!applyOperation(ws, record)) return false;
  ws.log.push(record);
  return true;
}

export const useWorkspaceStore = create<WorkspaceState>()(
  persist(
    immer((set) => {
      const apply = <N extends OperationName>(
        corpusId: string,
        name: N,
        params: OperationParams[N],
        actor: "analyst" | "agent" = "analyst",
      ) =>
        set(
          (state) =>
            void dispatch(state, corpusId, operationRecord(name, actor, params) as OperationRecord),
        );

      return {
        workspaces: {},
        operationQueue: [],

        requestOperation: (request) =>
          set((state) => {
            state.operationQueue.push(request);
          }),

        dequeueOperation: () =>
          set((state) => {
            state.operationQueue.shift();
          }),

        addNodes: (corpusId, inputs) =>
          apply(corpusId, "MATERIALIZE", {
            components: inputs.map((input) => ({ id: crypto.randomUUID(), ...input })),
            layout: "grid",
          }),

        addCluster: (corpusId, inputs) =>
          apply(corpusId, "MATERIALIZE", {
            components: inputs.map((input) => ({ id: crypto.randomUUID(), ...input })),
            layout: "cluster",
          }),

        addAuthored: (corpusId, kind, text, position) => {
          const id = crypto.randomUUID();
          apply(corpusId, "AUTHOR", { id, kind, text, position });
          return id;
        },

        promote: (corpusId, proposal) => {
          const id = crypto.randomUUID();
          apply(corpusId, "PROMOTE", { id, links: [], ...proposal });
          return id;
        },

        moveNode: (corpusId, id, x, y) =>
          set((state) => {
            const node = state.workspaces[corpusId]?.nodes.find((n) => n.id === id);
            if (node) {
              node.x = x;
              node.y = y;
            }
          }),

        updateNodeText: (corpusId, id, text) => apply(corpusId, "AUTHOR", { id, text }),

        removeNode: (corpusId, id) => apply(corpusId, "DELETE", { nodeId: id }),

        connectNodes: (corpusId, source, target, relation) =>
          apply(corpusId, "LINK", { edgeId: crypto.randomUUID(), source, target, relation }),

        setEdgeRelation: (corpusId, id, relation) =>
          apply(corpusId, "RELABEL", { edgeId: id, relation }),

        removeEdge: (corpusId, id) => apply(corpusId, "DELETE", { edgeId: id }),

        setAssessment: (corpusId, componentId, assessment) =>
          apply(corpusId, "ASSESS", { componentId, assessment }),

        createGroup: (corpusId, group) => {
          const id = crypto.randomUUID();
          apply(corpusId, "GROUP", { group: { ...group, id, interpretation: "" } });
          return id;
        },

        renameGroup: (corpusId, id, label) => apply(corpusId, "INTERPRET", { groupId: id, label }),

        setGroupInterpretation: (corpusId, id, interpretation) =>
          apply(corpusId, "INTERPRET", { groupId: id, interpretation }),

        removeGroup: (corpusId, id) => apply(corpusId, "DISSOLVE", { groupId: id }),

        addThemeNode: (corpusId, groupId, position) =>
          apply(corpusId, "MATERIALIZE", { theme: { groupId, ...position } }),

        moveThemeNode: (corpusId, groupId, x, y) =>
          set((state) => {
            const node = state.workspaces[corpusId]?.themeNodes.find((t) => t.groupId === groupId);
            if (node) {
              node.x = x;
              node.y = y;
            }
          }),

        removeThemeNode: (corpusId, groupId) =>
          apply(corpusId, "DELETE", { themeGroupId: groupId }),

        collapseArgument: (corpusId, argumentId, position) =>
          set((state) => {
            const ws = ensureWorkspace(state, corpusId);
            if (ws.collapsedArguments.some((c) => c.argumentId === argumentId)) return;
            ws.collapsedArguments.push({
              argumentId,
              x: position.x,
              y: position.y,
              originX: position.x,
              originY: position.y,
            });
          }),

        expandArgument: (corpusId, argumentId, shiftNodeIds) =>
          set((state) => {
            const ws = state.workspaces[corpusId];
            const entry = ws?.collapsedArguments.find((c) => c.argumentId === argumentId);
            if (!ws || !entry) return;
            const dx = entry.x - entry.originX;
            const dy = entry.y - entry.originY;
            if (dx !== 0 || dy !== 0) {
              const shift = new Set(shiftNodeIds);
              for (const node of ws.nodes) {
                if (!shift.has(node.id)) continue;
                node.x += dx;
                node.y += dy;
              }
            }
            ws.collapsedArguments = ws.collapsedArguments.filter(
              (c) => c.argumentId !== argumentId,
            );
          }),

        moveCollapsedArgument: (corpusId, argumentId, x, y) =>
          set((state) => {
            const entry = state.workspaces[corpusId]?.collapsedArguments.find(
              (c) => c.argumentId === argumentId,
            );
            if (entry) {
              entry.x = x;
              entry.y = y;
            }
          }),

        addResult: (corpusId, result) => {
          const id = crypto.randomUUID();
          apply(corpusId, "RECORD", { result: { ...result, id } }, "agent");
          return id;
        },

        updateResult: (corpusId, id, patch) =>
          set((state) => {
            const ws = state.workspaces[corpusId];
            const result = ws?.results.find((r) => r.id === id);
            if (!ws || !result) return;
            Object.assign(result, patch);
            const recorded = recordedResult(ws, id);
            if (recorded) Object.assign(recorded, patch);
            if (patch.status === "done") {
              result.narrationSignature = verdictSignature((recorded ?? result).payload);
              if (recorded) recorded.narrationSignature = result.narrationSignature;
            }
          }),

        curateResult: (corpusId, id, payload) =>
          set((state) => {
            const result = state.workspaces[corpusId]?.results.find((r) => r.id === id);
            if (!result) return;
            for (const record of curationRecords(id, result.payload, payload)) {
              dispatch(state, corpusId, record);
            }
          }),

        setStance: (corpusId, target, stance) =>
          stance === "neutral"
            ? apply(corpusId, "SET_ASIDE", { ...target, aside: true })
            : apply(corpusId, "OVERRIDE", { ...target, stance }),

        moveResult: (corpusId, id, x, y) =>
          set((state) => {
            const result = state.workspaces[corpusId]?.results.find((r) => r.id === id);
            if (result) {
              result.x = x;
              result.y = y;
            }
          }),

        removeResult: (corpusId, id) => apply(corpusId, "DELETE", { resultId: id }),

        clear: (corpusId) =>
          set((state) => {
            if (state.workspaces[corpusId]) state.workspaces[corpusId] = emptyWorkspace();
          }),
      };
    }),
    {
      name: "groundwork-workspaces",
      version: 12,
      partialize: (state) => ({ workspaces: state.workspaces }),
      onRehydrateStorage: () => (state) => {
        if (!state) return;
        for (const ws of Object.values(state.workspaces)) {
          for (const result of ws.results) {
            normalizePayload(result.payload);
            if (result.status === "running") {
              result.status = result.payload ? "done" : "error";
            }
          }
        }
      },
      migrate: (persisted) => {
        const state = persisted as { workspaces?: Record<string, Workspace> } | undefined;
        if (state?.workspaces) {
          for (const ws of Object.values(state.workspaces)) {
            if (!ws.results) ws.results = [];
            if (!ws.edges) ws.edges = [];
            if (!ws.assessments) ws.assessments = {};
            if (!ws.groups) ws.groups = [];
            if (!ws.themeNodes) ws.themeNodes = [];
            if (!ws.collapsedArguments) ws.collapsedArguments = [];
            if (!ws.log) ws.log = [];
            delete (ws as { supportHistory?: unknown }).supportHistory;
            for (const g of ws.groups) {
              if (typeof g.interpretation !== "string") g.interpretation = "";
            }
            for (const r of ws.results) {
              const legacy = r as WorkspaceResult & { groupSignature?: string };
              legacy.sourcePillIds ??= null;
              legacy.citationMap ??= {};
              legacy.reasoning ??= [];
              if (typeof legacy.matchSignature !== "string") {
                legacy.matchSignature = legacy.groupSignature ?? "";
              }
              delete legacy.groupSignature;
            }
          }
        }
        return state as { workspaces: Record<string, Workspace> };
      },
    },
  ),
);
