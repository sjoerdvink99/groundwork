import { useSyncExternalStore } from "react";
import { produce } from "immer";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { StancePayload } from "@/lib/evidence";
import type { EvidenceStance, OperationResultPayload, ToulminEdgeType } from "@/lib/types";
import { indexedDbStorage } from "./indexed-db-storage";
import {
  EMPTY_HISTORY,
  recordedResults,
  recordStep,
  settled,
  stepBack,
  stepForward,
  type Restored,
  type WorkspaceHistory,
} from "./workspace-history";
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
  type OperationRequest,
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
  OperationRequest,
  PromoteLink,
  ResultProgress,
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

type ResultPatch = Partial<
  Pick<
    WorkspaceResult,
    "text" | "reasoning" | "citationMap" | "payload" | "status" | "progress" | "error"
  >
>;

interface QueuedOperation {
  corpusId: string;
  request: OperationRequest;
}

interface WorkspaceState {
  workspaces: Record<string, Workspace>;
  histories: Record<string, WorkspaceHistory>;
  operationQueue: QueuedOperation[];
  saveFailed: boolean;
  requestOperation: (corpusId: string, request: OperationRequest) => void;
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
  followCuration: (corpusId: string, id: string, payload: StancePayload) => void;
  setStance: (corpusId: string, target: StanceTarget, stance: EvidenceStance) => void;
  moveResult: (corpusId: string, id: string, x: number, y: number) => void;
  stopResult: (corpusId: string, id: string) => void;
  removeResult: (corpusId: string, id: string) => void;
  clear: (corpusId: string) => void;
  undo: (corpusId: string) => void;
  redo: (corpusId: string) => void;
}

function dispatch(ws: Workspace, record: OperationRecord): void {
  if (applyOperation(ws, record)) ws.log.push(record);
}

export const useWorkspaceStore = create<WorkspaceState>()(
  persist(
    (set, get) => {
      const openSteps = new Set<string>();

      const isNewStep = (corpusId: string) => {
        if (openSteps.has(corpusId)) return false;
        openSteps.add(corpusId);
        queueMicrotask(() => openSteps.delete(corpusId));
        return true;
      };

      const amend = (corpusId: string, mutate: (ws: Workspace) => Workspace | void) => {
        const before = get().workspaces[corpusId] ?? emptyWorkspace();
        const after = produce(before, mutate);
        if (after === before) return null;
        set((state) => ({ workspaces: { ...state.workspaces, [corpusId]: after } }));
        return before;
      };

      const edit = (corpusId: string, mutate: (ws: Workspace) => Workspace | void) => {
        const before = amend(corpusId, mutate);
        if (!before || !isNewStep(corpusId)) return;
        set(({ histories }) => ({
          histories: {
            ...histories,
            [corpusId]: recordStep(histories[corpusId] ?? EMPTY_HISTORY, before),
          },
        }));
      };

      const apply = <N extends OperationName>(
        corpusId: string,
        name: N,
        params: OperationParams[N],
        actor: "analyst" | "agent" = "analyst",
      ) =>
        edit(corpusId, (ws) =>
          dispatch(ws, operationRecord(name, actor, params) as OperationRecord),
        );

      const curate = (id: string, payload: StancePayload) => (ws: Workspace) => {
        const result = ws.results.find((r) => r.id === id);
        if (!result) return;
        for (const record of curationRecords(id, result.payload, payload)) dispatch(ws, record);
      };

      const travel = (
        corpusId: string,
        step: (history: WorkspaceHistory, current: Workspace) => Restored | null,
      ) =>
        set(({ workspaces, histories }) => {
          const restored = step(
            histories[corpusId] ?? EMPTY_HISTORY,
            workspaces[corpusId] ?? emptyWorkspace(),
          );
          if (!restored) return {};
          return {
            workspaces: { ...workspaces, [corpusId]: restored.workspace },
            histories: { ...histories, [corpusId]: restored.history },
          };
        });

      return {
        workspaces: {},
        histories: {},
        operationQueue: [],
        saveFailed: false,

        requestOperation: (corpusId, request) =>
          set((state) => ({ operationQueue: [...state.operationQueue, { corpusId, request }] })),

        dequeueOperation: () => set((state) => ({ operationQueue: state.operationQueue.slice(1) })),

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
          edit(corpusId, (ws) => {
            const node = ws.nodes.find((n) => n.id === id);
            if (node) Object.assign(node, { x, y });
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
          edit(corpusId, (ws) => {
            const node = ws.themeNodes.find((t) => t.groupId === groupId);
            if (node) Object.assign(node, { x, y });
          }),

        removeThemeNode: (corpusId, groupId) =>
          apply(corpusId, "DELETE", { themeGroupId: groupId }),

        collapseArgument: (corpusId, argumentId, { x, y }) =>
          edit(corpusId, (ws) => {
            if (ws.collapsedArguments.some((c) => c.argumentId === argumentId)) return;
            ws.collapsedArguments.push({ argumentId, x, y, originX: x, originY: y });
          }),

        expandArgument: (corpusId, argumentId, shiftNodeIds) =>
          edit(corpusId, (ws) => {
            const entry = ws.collapsedArguments.find((c) => c.argumentId === argumentId);
            if (!entry) return;
            const shift = new Set(shiftNodeIds);
            for (const node of ws.nodes) {
              if (!shift.has(node.id)) continue;
              node.x += entry.x - entry.originX;
              node.y += entry.y - entry.originY;
            }
            ws.collapsedArguments = ws.collapsedArguments.filter(
              (c) => c.argumentId !== argumentId,
            );
          }),

        moveCollapsedArgument: (corpusId, argumentId, x, y) =>
          edit(corpusId, (ws) => {
            const entry = ws.collapsedArguments.find((c) => c.argumentId === argumentId);
            if (entry) Object.assign(entry, { x, y });
          }),

        addResult: (corpusId, result) => {
          const id = crypto.randomUUID();
          apply(corpusId, "RECORD", { result: { ...result, id } }, "agent");
          return id;
        },

        updateResult: (corpusId, id, patch) =>
          void amend(corpusId, (ws) => {
            const result = ws.results.find((r) => r.id === id);
            if (!result) return;
            const recorded = recordedResults(ws).get(id);
            Object.assign(result, patch);
            if (recorded) Object.assign(recorded, patch);
            if (patch.status === "done") {
              result.narrationSignature = verdictSignature((recorded ?? result).payload);
              if (recorded) recorded.narrationSignature = result.narrationSignature;
            }
          }),

        curateResult: (corpusId, id, payload) => edit(corpusId, curate(id, payload)),

        followCuration: (corpusId, id, payload) => void amend(corpusId, curate(id, payload)),

        setStance: (corpusId, target, stance) =>
          stance === "neutral"
            ? apply(corpusId, "SET_ASIDE", { ...target, aside: true })
            : apply(corpusId, "OVERRIDE", { ...target, stance }),

        moveResult: (corpusId, id, x, y) =>
          edit(corpusId, (ws) => {
            const result = ws.results.find((r) => r.id === id);
            if (result) Object.assign(result, { x, y });
          }),

        stopResult: (corpusId, id) => {
          const result = get().workspaces[corpusId]?.results.find((r) => r.id === id);
          if (result?.status !== "running") return;
          const { status, progress } = settled(result);
          get().updateResult(corpusId, id, { status, progress });
        },

        removeResult: (corpusId, id) => apply(corpusId, "DELETE", { resultId: id }),

        clear: (corpusId) => edit(corpusId, () => emptyWorkspace()),

        undo: (corpusId) => travel(corpusId, stepBack),

        redo: (corpusId) => travel(corpusId, stepForward),
      };
    },
    {
      name: "groundwork-workspaces",
      version: 12,
      storage: indexedDbStorage<Pick<WorkspaceState, "workspaces">>(() =>
        useWorkspaceStore.setState({ saveFailed: true }),
      ),
      partialize: (state) => ({ workspaces: state.workspaces }),
      onRehydrateStorage: () => (state) => {
        if (!state) return;
        for (const ws of Object.values(state.workspaces)) {
          for (const result of ws.results) normalizePayload(result.payload);
          ws.results = ws.results.map(settled);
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

export function useWorkspaceHydrated(): boolean {
  return useSyncExternalStore(
    useWorkspaceStore.persist.onFinishHydration,
    useWorkspaceStore.persist.hasHydrated,
  );
}
