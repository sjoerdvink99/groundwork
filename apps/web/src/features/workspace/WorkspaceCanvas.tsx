import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Background,
  BackgroundVariant,
  ConnectionMode,
  MiniMap,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  applyNodeChanges,
  useReactFlow,
  type Connection,
  type NodeChange,
  type OnConnectEnd,
  type OnSelectionChangeParams,
} from "@xyflow/react";
import { Maximize2, Minus, Plus, Scale, Trash2, Wand2, Workflow } from "lucide-react";
import { useArgumentGraph } from "@/features/argument-graph/api";
import { useBridgeColors } from "@/features/projection-view/bridge";
import { useCorpus } from "@/features/corpus/api";
import {
  groupIdFromNode,
  matchSignature,
  themeNodeId,
  useWorkspaceStore,
  verdictSignature,
  type Assessment,
  type CollapsedArgument,
  type ManualEdge,
  type SemanticGroup,
  type ThemeNode,
  type WorkspaceNode,
  type WorkspaceResult,
} from "@/stores/workspace-store";
import { groupLabelsByArgument } from "@/features/projection-view/groups";
import { addComponentAt, addComponents } from "./add";
import type { DraftContextItem } from "./draft-api";
import { buildDraftContexts } from "./draft-context";
import { useSelectionStore } from "@/stores/selection-store";
import { useArgumentDetailStore } from "@/stores/argument-detail-store";
import type {
  CitationHandle,
  OperationResultPayload,
  ToulminComponentNode,
  ToulminComponentType,
} from "@/lib/types";
import { OPERATIONS, type OperationDef, type OperationType } from "@/lib/operations";
import { streamAgent } from "@/features/agent/api";
import { lensFromPayload, useLensStore } from "@/stores/lens-store";
import { ToulminPill, type ToulminPillNode } from "./ToulminPill";
import { ResultNode, type ResultFlowNode } from "./ResultNode";
import { ClaimPill, type ClaimFlowNode } from "./ClaimPill";
import { NotePill, type NoteFlowNode } from "./NotePill";
import { AuthoredPill, type AuthoredFlowNode } from "./AuthoredPill";
import { ThemePill, type ThemeFlowNode } from "./ThemePill";
import { AddNodeMenu } from "./AddNodeMenu";
import { CanvasSettingsMenu } from "./CanvasSettingsMenu";
import { ClaimBar } from "./ClaimBar";
import { CommandBar } from "./CommandBar";
import { SelectionContextMenu, WorkspaceNodeContextMenu } from "./WorkspaceNodeContextMenu";
import {
  buildChainInputs,
  buildComponentResolver,
  nextClaimPosition,
  selectChainPieces,
} from "./chain";
import { layoutArgumentContext } from "./layout";
import { latestClaimStats, leadingClaim, runningClaimIds } from "./claim-stats";
import { placeResultNode } from "./result-layout";
import { useChainSync } from "./useChainSync";
import { reweighHypotheses } from "./hypothesis-api";
import {
  allPieces,
  applyReweighToEvidence,
  applyReweighToWeigh,
  buildReweighBody,
} from "./chain-sync";
import {
  DRAWER_GAP,
  DRAWER_HALF_WIDTH,
  resolveAction,
  resolveDrop,
  type BalanceAction,
  type BalanceHit,
} from "./balance/basin";
import { balanceResultPayload, type BalanceNode } from "./balance/apply";
import { EdgeLabelVisibilityContext, useVisibleEdgeLabels } from "./edge-label-layout";
import {
  BalanceOverlay,
  type BalanceFlash,
  type BalanceOverlayCenter,
} from "./balance/BalanceOverlay";
import { WorkspaceEdge } from "./WorkspaceEdge";
import { WorkspaceEdgeMenu } from "./WorkspaceEdgeMenu";
import { EdgeDropMenu } from "./EdgeDropMenu";
import {
  dropAuthorOptions,
  dropCorpusOptions,
  type DropAuthorOption,
  type DropCorpusOption,
} from "./edge-drop";
import { ExportMenu } from "./ExportMenu";
import { admissibleRelations, inferRelation, type NodeKind } from "@/lib/grammar";
import { buildWorkspaceEdges, remapCollapsedEdges, type WorkspaceFlowEdge } from "./edges";
import { authoredLabels } from "./labels";
import { keywordsByNode } from "./keywords";
import { ArgumentNode, type ArgumentFlowNode } from "./ArgumentNode";
import {
  argumentComposition,
  argumentIdFromNode,
  argumentNodeId,
  collapseRemap,
  foldableNodes,
  sharedComponentIds,
} from "./collapse";
import { computeRelayout, type Point } from "./relayout";

export type CanvasNode =
  | ToulminPillNode
  | ResultFlowNode
  | ClaimFlowNode
  | NoteFlowNode
  | AuthoredFlowNode
  | ThemeFlowNode
  | ArgumentFlowNode;

const nodeTypes = {
  toulminPill: ToulminPill,
  resultNode: ResultNode,
  authoredClaim: ClaimPill,
  evidenceNote: NotePill,
  authoredComponent: AuthoredPill,
  themeNode: ThemePill,
  argumentNode: ArgumentNode,
};

const edgeTypes = {
  workspaceEdge: WorkspaceEdge,
};

const BALANCEABLE_EVIDENCE_TYPES = new Set<ToulminComponentType>([
  "grounds",
  "backing",
  "rebuttal",
  "claim",
]);

const DOCK_SLOT_W = 184;
const DOCK_SLOT_H = 30;
const DOCK_GAP_X = 10;
const DOCK_GAP_Y = 8;
const DOCK_BAR_CLEARANCE = 20;

const EMPTY_NODES: WorkspaceNode[] = [];
const EMPTY_RESULTS: WorkspaceResult[] = [];
const EMPTY_EDGES: ManualEdge[] = [];
const EMPTY_DRAFT_CONTEXT: DraftContextItem[] = [];
const EMPTY_ASSESSMENTS: Record<string, Assessment> = {};
const EMPTY_GROUPS: SemanticGroup[] = [];
const EMPTY_THEME_NODES: ThemeNode[] = [];
const EMPTY_COLLAPSED: CollapsedArgument[] = [];

const NOMINAL_NODE_SIZE: Record<string, { width: number; height: number }> = {
  authoredClaim: { width: 248, height: 226 },
  argumentNode: { width: 196, height: 202 },
  toulminPill: { width: 220, height: 152 },
  authoredComponent: { width: 258, height: 150 },
  evidenceNote: { width: 258, height: 150 },
  resultNode: { width: 272, height: 172 },
  themeNode: { width: 212, height: 132 },
};

const BTN =
  "flex h-6 w-6 items-center justify-center text-muted-foreground transition-colors hover:bg-accent hover:text-foreground";

const STREAM_FLUSH_MS = 120;

function CanvasControls({
  corpusId,
  corpusName,
  onClear,
  onRelayout,
  balanceMode,
  onToggleBalance,
  wrapperRef,
}: {
  corpusId: string;
  corpusName: string;
  onClear: () => void;
  onRelayout: () => void;
  balanceMode: boolean;
  onToggleBalance: () => void;
  wrapperRef: React.RefObject<HTMLDivElement | null>;
}) {
  const { zoomIn, zoomOut, fitView } = useReactFlow();

  return (
    <div className="pointer-events-auto flex shrink-0 divide-x divide-border overflow-hidden rounded-md border border-border bg-card/95 shadow-sm backdrop-blur">
      <AddNodeMenu corpusId={corpusId} buttonClass={BTN} />
      <button onClick={() => zoomIn()} title="Zoom in" className={BTN}>
        <Plus size={12} />
      </button>
      <button onClick={() => zoomOut()} title="Zoom out" className={BTN}>
        <Minus size={12} />
      </button>
      <button onClick={() => fitView({ padding: 0.3 })} title="Fit view" className={BTN}>
        <Maximize2 size={12} />
      </button>
      <button
        onClick={onRelayout}
        title="Tidy layout — arrange nodes by argument structure"
        className={BTN}
      >
        <Wand2 size={12} />
      </button>
      <button
        onClick={onToggleBalance}
        title="Balance view — drag evidence into a claim's support or oppose zone"
        className={`${BTN} ${balanceMode ? "bg-primary/15 text-primary" : ""}`}
      >
        <Scale size={12} />
      </button>
      <ExportMenu
        corpusId={corpusId}
        corpusName={corpusName}
        wrapperRef={wrapperRef}
        buttonClass={BTN}
      />
      <CanvasSettingsMenu buttonClass={BTN} />
      <button onClick={onClear} title="Clear canvas" className={`${BTN} hover:text-destructive`}>
        <Trash2 size={12} />
      </button>
    </div>
  );
}

interface Props {
  corpusId: string;
}

function WorkspaceCanvasInner({ corpusId }: Props) {
  const storeNodes = useWorkspaceStore((s) => s.workspaces[corpusId]?.nodes ?? EMPTY_NODES);
  const storeResults = useWorkspaceStore((s) => s.workspaces[corpusId]?.results ?? EMPTY_RESULTS);
  const manualEdges = useWorkspaceStore((s) => s.workspaces[corpusId]?.edges ?? EMPTY_EDGES);
  const groups = useWorkspaceStore((s) => s.workspaces[corpusId]?.groups ?? EMPTY_GROUPS);
  const themeNodes = useWorkspaceStore(
    (s) => s.workspaces[corpusId]?.themeNodes ?? EMPTY_THEME_NODES,
  );
  const collapsedArguments = useWorkspaceStore(
    (s) => s.workspaces[corpusId]?.collapsedArguments ?? EMPTY_COLLAPSED,
  );
  const collapseArgument = useWorkspaceStore((s) => s.collapseArgument);
  const expandArgument = useWorkspaceStore((s) => s.expandArgument);
  const moveCollapsedArgument = useWorkspaceStore((s) => s.moveCollapsedArgument);
  const setGroupInterpretation = useWorkspaceStore((s) => s.setGroupInterpretation);
  const moveThemeNode = useWorkspaceStore((s) => s.moveThemeNode);
  const removeThemeNode = useWorkspaceStore((s) => s.removeThemeNode);
  const removeGroup = useWorkspaceStore((s) => s.removeGroup);
  const assessments = useWorkspaceStore(
    (s) => s.workspaces[corpusId]?.assessments ?? EMPTY_ASSESSMENTS,
  );
  const setAssessment = useWorkspaceStore((s) => s.setAssessment);
  const addAuthored = useWorkspaceStore((s) => s.addAuthored);
  const connectNodes = useWorkspaceStore((s) => s.connectNodes);
  const setEdgeRelation = useWorkspaceStore((s) => s.setEdgeRelation);
  const removeEdge = useWorkspaceStore((s) => s.removeEdge);
  const promote = useWorkspaceStore((s) => s.promote);
  const moveNode = useWorkspaceStore((s) => s.moveNode);
  const removeNode = useWorkspaceStore((s) => s.removeNode);
  const updateNodeText = useWorkspaceStore((s) => s.updateNodeText);
  const requestOperation = useWorkspaceStore((s) => s.requestOperation);
  const addResult = useWorkspaceStore((s) => s.addResult);
  const updateResult = useWorkspaceStore((s) => s.updateResult);
  const curateResult = useWorkspaceStore((s) => s.curateResult);
  const moveResult = useWorkspaceStore((s) => s.moveResult);
  const removeResult = useWorkspaceStore((s) => s.removeResult);
  const clear = useWorkspaceStore((s) => s.clear);
  const operationRequest = useWorkspaceStore((s) => s.operationQueue[0] ?? null);
  const dequeueOperation = useWorkspaceStore((s) => s.dequeueOperation);

  const selectArguments = useSelectionStore((s) => s.selectArguments);
  const setSelectedComponentIds = useSelectionStore((s) => s.setSelectedComponentIds);
  const clearSelection = useSelectionStore((s) => s.clearSelection);
  const openDetail = useArgumentDetailStore((s) => s.open);

  const { data: graph } = useArgumentGraph(corpusId);
  const { data: corpus } = useCorpus(corpusId);
  const bridgeColors = useBridgeColors(corpusId);
  const { fitView, screenToFlowPosition } = useReactFlow();

  useChainSync(corpusId);

  const handleRemoveNode = useCallback(
    (id: string) => removeNode(corpusId, id),
    [removeNode, corpusId],
  );
  const handleRemoveResult = useCallback(
    (id: string) => removeResult(corpusId, id),
    [removeResult, corpusId],
  );

  const labels = useMemo(() => authoredLabels(storeNodes), [storeNodes]);
  const nodeKeywords = useMemo(
    () => keywordsByNode(storeNodes.map((n) => ({ id: n.id, text: n.text }))),
    [storeNodes],
  );

  const argumentComponents = useMemo(() => {
    const map = new Map<string, ToulminComponentNode[]>();
    for (const node of graph?.nodes ?? []) {
      const list = map.get(node.argument_id);
      if (list) list.push(node);
      else map.set(node.argument_id, [node]);
    }
    return map;
  }, [graph]);

  const argumentKinds = useMemo(() => {
    const map = new Map<string, ToulminComponentType[]>();
    for (const [argumentId, components] of argumentComponents) {
      map.set(argumentId, [...new Set(components.map((c) => c.component_type))]);
    }
    return map;
  }, [argumentComponents]);

  const presentComponentIds = useMemo(
    () => new Set(storeNodes.map((n) => n.componentId)),
    [storeNodes],
  );

  const sharedComponents = useMemo(
    () => sharedComponentIds(storeNodes, graph?.edges ?? [], manualEdges),
    [storeNodes, graph, manualEdges],
  );

  const foldedNodeRemap = useMemo(
    () => collapseRemap(storeNodes, collapsedArguments, sharedComponents),
    [storeNodes, collapsedArguments, sharedComponents],
  );

  const expandRequestRef = useRef<(argumentId: string) => void>(() => {});
  const handleExpandRequest = useCallback(
    (argumentId: string) => expandRequestRef.current(argumentId),
    [],
  );

  const handleExpandArgument = useCallback(
    (id: string) => {
      const store = useWorkspaceStore.getState();
      const nodes = store.workspaces[corpusId]?.nodes ?? [];
      const pill = nodes.find((n) => n.id === id);
      if (!pill) return;
      const present = new Set(nodes.map((n) => n.componentId));
      const missing = (argumentComponents.get(pill.argumentId) ?? []).filter(
        (c) => !present.has(c.id),
      );
      if (missing.length === 0) return;
      const positions = layoutArgumentContext(
        { x: pill.x, y: pill.y },
        missing.map((c) => ({ componentId: c.id, componentType: c.component_type })),
      );
      const inputs = missing.map((c) => ({
        id: crypto.randomUUID(),
        componentId: c.id,
        argumentId: c.argument_id,
        componentType: c.component_type,
        text: c.text,
        origin: "substrate" as const,
        ...positions.get(c.id),
      }));
      store.addNodes(corpusId, inputs);
      window.setTimeout(() => {
        fitView({
          nodes: [{ id }, ...inputs.map((input) => ({ id: input.id }))],
          padding: 0.3,
          maxZoom: 1,
          duration: 400,
        });
      }, 80);
    },
    [corpusId, argumentComponents, fitView],
  );

  const groupLabels = useMemo(() => groupLabelsByArgument(groups), [groups]);

  const impactStats = useMemo(() => {
    const map = new Map<string, { strengthens: number; weakens: number }>();
    for (const result of storeResults) {
      if (result.payload?.type === "impact") {
        map.set(result.payload.note.id, {
          strengthens: result.payload.strengthens.length,
          weakens: result.payload.weakens.length,
        });
      }
    }
    return map;
  }, [storeResults]);

  const weighable =
    storeNodes.filter((n) => n.origin === "authored" && n.componentType === "claim").length >= 2;

  const runningClaimPillIds = useMemo(() => runningClaimIds(storeResults), [storeResults]);
  const claimStats = useMemo(() => latestClaimStats(storeResults), [storeResults]);

  const leader = useMemo(() => {
    if (runningClaimPillIds.size > 0) return null;
    return leadingClaim(
      storeNodes
        .filter((n) => n.origin === "authored" && n.componentType === "claim" && n.text.trim())
        .map((n) => n.id),
      claimStats,
    );
  }, [runningClaimPillIds, storeNodes, claimStats]);

  const handleChangeText = useCallback(
    (id: string, text: string) => updateNodeText(corpusId, id, text),
    [updateNodeText, corpusId],
  );

  const handleRunEvidence = useCallback(
    (id: string, position?: { x: number; y: number }) => {
      const node = useWorkspaceStore
        .getState()
        .workspaces[corpusId]?.nodes.find((n) => n.id === id);
      if (!node || !node.text.trim()) return;
      requestOperation({
        corpusId,
        operationType: "evidence",
        label: "Find evidence",
        argumentIds: [],
        authoredClaims: [{ id: node.id, text: node.text }],
        pillIds: [node.id],
        materializeChain: true,
        position,
      });
    },
    [requestOperation, corpusId],
  );

  const handleRunImpact = useCallback(
    (id: string, position?: { x: number; y: number }) => {
      const node = useWorkspaceStore
        .getState()
        .workspaces[corpusId]?.nodes.find((n) => n.id === id);
      if (!node || !node.text.trim()) return;
      requestOperation({
        corpusId,
        operationType: "impact",
        label: "Trace impact",
        argumentIds: [],
        authoredClaims: [{ id: node.id, text: node.text }],
        pillIds: [node.id],
        position,
      });
    },
    [requestOperation, corpusId],
  );

  const handleRunWeigh = useCallback(() => {
    const authored = (useWorkspaceStore.getState().workspaces[corpusId]?.nodes ?? []).filter(
      (n) => n.origin === "authored" && n.componentType === "claim" && n.text.trim(),
    );
    if (authored.length < 2) return;
    requestOperation({
      corpusId,
      operationType: "weigh",
      label: "Weigh claims",
      argumentIds: [],
      authoredClaims: authored.map((n) => ({ id: n.id, text: n.text })),
      pillIds: authored.map((n) => n.id),
      materializeChain: true,
    });
  }, [requestOperation, corpusId]);

  const draftContexts = useMemo(
    () => buildDraftContexts(storeNodes, manualEdges),
    [storeNodes, manualEdges],
  );

  const buildNode = useCallback(
    (n: WorkspaceNode, selected: boolean): CanvasNode => {
      if (n.origin === "authored" && n.componentType === "grounds") {
        return {
          id: n.id,
          type: "evidenceNote",
          position: { x: n.x, y: n.y },
          selected,
          data: {
            label: labels.get(n.id) ?? "E",
            text: n.text,
            running: runningClaimPillIds.has(n.id),
            impact: impactStats.get(n.id) ?? null,
            draftContext: draftContexts.get(n.id) ?? EMPTY_DRAFT_CONTEXT,
            onChangeText: handleChangeText,
            onRemove: handleRemoveNode,
            onRunImpact: handleRunImpact,
          },
        };
      }
      if (n.origin === "authored" && n.componentType === "claim") {
        const stat = claimStats.get(n.id) ?? null;
        return {
          id: n.id,
          type: "authoredClaim",
          position: { x: n.x, y: n.y },
          selected,
          data: {
            label: labels.get(n.id) ?? "H",
            text: n.text,
            weighable,
            running: runningClaimPillIds.has(n.id),
            assessment: assessments[n.componentId] ?? null,
            stats: stat,
            leadMargin: leader?.id === n.id ? leader.margin : null,
            draftContext: draftContexts.get(n.id) ?? EMPTY_DRAFT_CONTEXT,
            onChangeText: handleChangeText,
            onRemove: handleRemoveNode,
            onRunEvidence: handleRunEvidence,
            onRunWeigh: handleRunWeigh,
          },
        };
      }
      if (n.origin === "authored") {
        return {
          id: n.id,
          type: "authoredComponent",
          position: { x: n.x, y: n.y },
          selected,
          data: {
            label: labels.get(n.id) ?? "•",
            text: n.text,
            componentType: n.componentType,
            keyword: (nodeKeywords.get(n.id) ?? []).join(" · ") || null,
            draftContext: draftContexts.get(n.id) ?? EMPTY_DRAFT_CONTEXT,
            onChangeText: handleChangeText,
            onRemove: handleRemoveNode,
          },
        };
      }
      return {
        id: n.id,
        type: "toulminPill",
        position: { x: n.x, y: n.y },
        selected,
        data: {
          componentId: n.componentId,
          argumentId: n.argumentId,
          componentType: n.componentType,
          text: n.text,
          origin: n.origin,
          assessment: assessments[n.componentId] ?? null,
          groupLabels: groupLabels.get(n.argumentId) ?? [],
          expandable: (argumentComponents.get(n.argumentId) ?? []).filter(
            (c) => !presentComponentIds.has(c.id),
          ).length,
          rationale: n.rationale,
          bridgeColor: bridgeColors.get(n.componentId) ?? null,
          keyword: (nodeKeywords.get(n.id) ?? []).join(" · ") || null,
          onExpand: handleExpandArgument,
          onRemove: handleRemoveNode,
        },
      };
    },
    [
      handleRemoveNode,
      labels,
      nodeKeywords,
      weighable,
      runningClaimPillIds,
      claimStats,
      leader,
      argumentComponents,
      presentComponentIds,
      handleExpandArgument,
      impactStats,
      groupLabels,
      assessments,
      bridgeColors,
      handleChangeText,
      handleRunEvidence,
      handleRunWeigh,
      handleRunImpact,
      draftContexts,
    ],
  );

  const handlePayloadChange = useCallback(
    (id: string, payload: OperationResultPayload) => curateResult(corpusId, id, payload),
    [curateResult, corpusId],
  );

  const buildResult = useCallback(
    (r: WorkspaceResult, selected: boolean): ResultFlowNode => ({
      id: r.id,
      type: "resultNode",
      position: { x: r.x, y: r.y },
      selected,
      data: {
        operation: r.operation,
        label: r.label,
        status: r.status,
        payload: r.payload,
        text: r.text,
        reasoning: r.reasoning ?? [],
        narrationStale:
          r.status === "done" &&
          r.narrationSignature !== undefined &&
          verdictSignature(r.payload) !== r.narrationSignature,
        citationMap: r.citationMap,
        corpusId,
        onRemove: handleRemoveResult,
        onPayloadChange: handlePayloadChange,
      },
    }),
    [corpusId, handleRemoveResult, handlePayloadChange],
  );

  const lens = useLensStore((s) => s.lens);

  const handleChangeInterpretation = useCallback(
    (groupId: string, text: string) => setGroupInterpretation(corpusId, groupId, text),
    [setGroupInterpretation, corpusId],
  );

  const handleSelectThemeMembers = useCallback(
    (groupId: string) => {
      const group = groups.find((g) => g.id === groupId);
      if (!group) return;
      selectArguments(group.argumentIds);
      setSelectedComponentIds(group.componentIds);
    },
    [groups, selectArguments, setSelectedComponentIds],
  );

  const handleRemoveThemeNode = useCallback(
    (groupId: string) => removeThemeNode(corpusId, groupId),
    [removeThemeNode, corpusId],
  );

  const summarizingThemeIds = useMemo(() => {
    const ids = new Set<string>();
    for (const result of storeResults) {
      if (result.status !== "running" || result.operation !== "claim") continue;
      for (const pillId of result.sourcePillIds ?? []) {
        const groupId = groupIdFromNode(pillId);
        if (groupId) ids.add(groupId);
      }
    }
    return ids;
  }, [storeResults]);

  const handleSummarizeTheme = useCallback(
    (groupId: string) => {
      const group = groups.find((g) => g.id === groupId);
      if (!group || group.argumentIds.length === 0) return;
      requestOperation({
        corpusId,
        operationType: "claim",
        label: `Summarize "${group.label}"`,
        argumentIds: group.argumentIds,
        pillIds: [themeNodeId(group.id)],
      });
    },
    [groups, requestOperation, corpusId],
  );

  const handleAddThemeMembers = useCallback(
    (groupId: string) => {
      const group = groups.find((g) => g.id === groupId);
      if (!group || !graph) return;
      const members = new Set(group.componentIds);
      addComponents(
        corpusId,
        graph.nodes
          .filter((n) => members.has(n.id))
          .map((n) => ({
            componentId: n.id,
            argumentId: n.argument_id,
            componentType: n.component_type,
            text: n.text,
          })),
      );
    },
    [groups, graph, corpusId],
  );

  const buildThemeNode = useCallback(
    (theme: ThemeNode, selected: boolean): ThemeFlowNode | null => {
      const group = groups.find((g) => g.id === theme.groupId);
      if (!group) return null;
      let lensSupport = 0;
      let lensOppose = 0;
      for (const argumentId of group.argumentIds) {
        const stance = lens?.stanceByArgument[argumentId];
        if (stance === "support" || stance === "mixed") lensSupport += 1;
        if (stance === "attack" || stance === "mixed") lensOppose += 1;
      }
      return {
        id: themeNodeId(group.id),
        type: "themeNode",
        position: { x: theme.x, y: theme.y },
        selected,
        data: {
          groupId: group.id,
          label: group.label,
          space: group.space,
          interpretation: group.interpretation ?? "",
          memberCount: group.componentIds.length,
          argumentIds: group.argumentIds,
          lensSupport,
          lensOppose,
          canSummarize: group.space === "claims" && group.argumentIds.length > 0,
          summarizing: summarizingThemeIds.has(group.id),
          onChangeInterpretation: handleChangeInterpretation,
          onSelectMembers: handleSelectThemeMembers,
          onSummarize: handleSummarizeTheme,
          onRemove: handleRemoveThemeNode,
        },
      };
    },
    [
      groups,
      lens,
      summarizingThemeIds,
      handleChangeInterpretation,
      handleSelectThemeMembers,
      handleSummarizeTheme,
      handleRemoveThemeNode,
    ],
  );

  const buildArgumentNode = useCallback(
    (entry: CollapsedArgument, selected: boolean): ArgumentFlowNode | null => {
      const folded = storeNodes.filter(
        (n) => foldedNodeRemap.has(n.id) && n.argumentId === entry.argumentId,
      );
      if (folded.length === 0) return null;
      const members = storeNodes.filter(
        (n) => n.origin !== "authored" && n.argumentId === entry.argumentId,
      );
      const components = argumentComponents.get(entry.argumentId) ?? [];
      const claimText =
        components.find((c) => c.component_type === "claim")?.text ??
        folded.find((n) => n.componentType === "claim")?.text ??
        folded[0].text;
      return {
        id: argumentNodeId(entry.argumentId),
        type: "argumentNode",
        position: { x: entry.x, y: entry.y },
        selected,
        data: {
          argumentId: entry.argumentId,
          claimText,
          composition: argumentComposition(folded),
          foldedCount: folded.length,
          sharedCount: members.length - folded.length,
          onExpand: handleExpandRequest,
        },
      };
    },
    [storeNodes, foldedNodeRemap, argumentComponents, handleExpandRequest],
  );

  const buildAll = useCallback(
    (selectedIds: Map<string, boolean>): CanvasNode[] => [
      ...storeNodes
        .filter((n) => !foldedNodeRemap.has(n.id))
        .map((n) => buildNode(n, selectedIds.get(n.id) ?? false)),
      ...collapsedArguments
        .map((c) => buildArgumentNode(c, selectedIds.get(argumentNodeId(c.argumentId)) ?? false))
        .filter((n): n is ArgumentFlowNode => n !== null),
      ...storeResults.map((r) => buildResult(r, selectedIds.get(r.id) ?? false)),
      ...themeNodes
        .map((t) => buildThemeNode(t, selectedIds.get(themeNodeId(t.groupId)) ?? false))
        .filter((n): n is ThemeFlowNode => n !== null),
    ],
    [
      storeNodes,
      storeResults,
      themeNodes,
      collapsedArguments,
      foldedNodeRemap,
      buildNode,
      buildResult,
      buildThemeNode,
      buildArgumentNode,
    ],
  );

  const [nodes, setNodes] = useState<CanvasNode[]>(() => buildAll(new Map()));

  useEffect(() => {
    setNodes((prev) => buildAll(new Map(prev.map((p) => [p.id, Boolean(p.selected)]))));
  }, [buildAll]);

  const animationRef = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (animationRef.current !== null) cancelAnimationFrame(animationRef.current);
    },
    [],
  );

  const animateNodePositions = useCallback(
    (targets: Map<string, Point>, duration: number, onDone?: () => void) => {
      if (animationRef.current !== null) cancelAnimationFrame(animationRef.current);
      const start = performance.now();
      const origins = new Map<string, Point>();
      const ease = (t: number) => 1 - (1 - t) ** 3;
      const step = (now: number) => {
        const progress = Math.min(1, (now - start) / duration);
        const eased = ease(progress);
        setNodes((nds) =>
          nds.map((n) => {
            const to = targets.get(n.id);
            if (!to) return n;
            let from = origins.get(n.id);
            if (!from) {
              from = { ...n.position };
              origins.set(n.id, from);
            }
            return {
              ...n,
              position: {
                x: from.x + (to.x - from.x) * eased,
                y: from.y + (to.y - from.y) * eased,
              },
            };
          }),
        );
        if (progress < 1) {
          animationRef.current = requestAnimationFrame(step);
        } else {
          animationRef.current = null;
          onDone?.();
        }
      };
      animationRef.current = requestAnimationFrame(step);
    },
    [],
  );

  const handleCollapseArgument = useCallback(
    (argumentId: string) => {
      const members = foldableNodes(storeNodes, argumentId, sharedComponents);
      if (members.length === 0) return;
      const anchor = members.find((m) => m.componentType === "claim") ?? members[0];
      const targets = new Map(members.map((m) => [m.id, { x: anchor.x, y: anchor.y }]));
      animateNodePositions(targets, 240, () =>
        collapseArgument(corpusId, argumentId, { x: anchor.x, y: anchor.y }),
      );
    },
    [storeNodes, sharedComponents, animateNodePositions, collapseArgument, corpusId],
  );

  const handleExpandCollapsed = useCallback(
    (argumentId: string) => {
      const store = useWorkspaceStore.getState();
      const ws = store.workspaces[corpusId];
      const entry = ws?.collapsedArguments.find((c) => c.argumentId === argumentId);
      if (!ws || !entry) return;
      const shared = sharedComponentIds(ws.nodes, graph?.edges ?? [], ws.edges);
      const members = foldableNodes(ws.nodes, argumentId, shared);
      const memberIds = members.map((m) => m.id);
      const dx = entry.x - entry.originX;
      const dy = entry.y - entry.originY;
      const seed = { x: entry.x, y: entry.y };
      const targets = new Map(members.map((m) => [m.id, { x: m.x + dx, y: m.y + dy }]));
      store.expandArgument(corpusId, argumentId, memberIds);
      window.setTimeout(() => {
        setNodes((nds) =>
          nds.map((n) => (targets.has(n.id) ? { ...n, position: { ...seed } } : n)),
        );
        animateNodePositions(targets, 320);
        fitView({
          nodes: memberIds.map((id) => ({ id })),
          padding: 0.3,
          maxZoom: 1,
          duration: 400,
        });
      }, 30);
    },
    [corpusId, graph, animateNodePositions, fitView],
  );

  useEffect(() => {
    expandRequestRef.current = handleExpandCollapsed;
  }, [handleExpandCollapsed]);

  const onNodesChange = useCallback((changes: NodeChange<CanvasNode>[]) => {
    setNodes((nds) => applyNodeChanges(changes, nds));
  }, []);

  const [balanceMode, setBalanceMode] = useState(false);
  const [balanceDragging, setBalanceDragging] = useState(false);
  const [balanceActive, setBalanceActive] = useState<BalanceHit | null>(null);
  const [balanceFlash, setBalanceFlash] = useState<BalanceFlash | null>(null);
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const claimCenters = useMemo<BalanceOverlayCenter[]>(() => {
    if (!balanceMode) return [];
    const centers: BalanceOverlayCenter[] = [];
    for (const n of nodes) {
      if (n.type !== "authoredClaim") continue;
      const stat = claimStats.get(n.id);
      if (!stat) continue;
      const w = n.measured?.width ?? 248;
      const h = n.measured?.height ?? 120;
      centers.push({
        claimId: n.id,
        x: n.position.x + w / 2,
        y: n.position.y + h / 2,
        halfHeight: h / 2,
        supportCount: stat.supportCount,
        attackCount: stat.attackCount,
      });
    }
    return centers;
  }, [balanceMode, nodes, claimStats]);

  const balanceCentersForResolve = useMemo(
    () =>
      claimCenters.map((c) => ({ claimId: c.claimId, x: c.x, y: c.y, halfHeight: c.halfHeight })),
    [claimCenters],
  );

  const balanceDockZones = useMemo(() => {
    const zones = new Map<string, "support" | "oppose">();
    if (!balanceMode) return zones;
    const centers = storeNodes
      .filter((n) => n.origin === "authored" && n.componentType === "claim" && claimStats.has(n.id))
      .map((n) => ({ claimId: n.id, x: n.x + 124, y: n.y + 60, halfHeight: 60 }));
    if (centers.length === 0) return zones;
    for (const n of storeNodes) {
      if (n.origin === "authored" || !BALANCEABLE_EVIDENCE_TYPES.has(n.componentType)) continue;
      const hit = resolveDrop({ x: n.x + 92, y: n.y + DOCK_SLOT_H / 2 }, centers);
      if (hit && hit.zone !== "neutral") {
        zones.set(n.id, hit.zone === "support" ? "support" : "oppose");
      }
    }
    return zones;
  }, [balanceMode, storeNodes, claimStats]);

  const isBalanceableNode = useCallback(
    (node: CanvasNode): node is ToulminPillNode =>
      node.type === "toulminPill" && BALANCEABLE_EVIDENCE_TYPES.has(node.data.componentType),
    [],
  );

  const tidyDrawers = useCallback(
    (forced?: { nodeId: string; claimId: string; zone: "support" | "oppose" }) => {
      const ws = useWorkspaceStore.getState().workspaces[corpusId];
      if (!ws) return;
      const stats = latestClaimStats(ws.results);
      const centers = ws.nodes
        .filter((n) => n.origin === "authored" && n.componentType === "claim" && stats.has(n.id))
        .map((n) => ({ claimId: n.id, x: n.x + 124, y: n.y + 60, halfHeight: 60 }));
      if (centers.length === 0) return;
      const groups = new Map<string, string[]>();
      for (const n of ws.nodes) {
        if (n.origin === "authored" || !BALANCEABLE_EVIDENCE_TYPES.has(n.componentType)) continue;
        let claimId: string | null = null;
        let zone: "support" | "oppose" | null = null;
        if (forced && forced.nodeId === n.id) {
          claimId = forced.claimId;
          zone = forced.zone;
        } else {
          const hit = resolveDrop({ x: n.x + 92, y: n.y + DOCK_SLOT_H / 2 }, centers);
          if (hit && hit.zone !== "neutral") {
            claimId = hit.claimId;
            zone = hit.zone;
          }
        }
        if (!claimId || !zone) continue;
        const key = `${claimId}|${zone}`;
        const list = groups.get(key) ?? [];
        list.push(n.id);
        groups.set(key, list);
      }
      const perRow = Math.max(
        1,
        Math.floor((2 * DRAWER_HALF_WIDTH + DOCK_GAP_X) / (DOCK_SLOT_W + DOCK_GAP_X)),
      );
      const centerById = new Map(centers.map((c) => [c.claimId, c]));
      for (const [key, ids] of groups) {
        const [claimId, zone] = key.split("|");
        const center = centerById.get(claimId);
        if (!center) continue;
        const mouth = center.halfHeight + DRAWER_GAP;
        const dir = zone === "support" ? -1 : 1;
        ids.forEach((id, i) => {
          const row = Math.floor(i / perRow);
          const col = i % perRow;
          const rowCount = Math.min(perRow, ids.length - row * perRow);
          const rowWidth = rowCount * DOCK_SLOT_W + (rowCount - 1) * DOCK_GAP_X;
          const x = center.x - rowWidth / 2 + col * (DOCK_SLOT_W + DOCK_GAP_X);
          const yCenter =
            center.y +
            dir * (mouth + DOCK_BAR_CLEARANCE + DOCK_SLOT_H / 2 + row * (DOCK_SLOT_H + DOCK_GAP_Y));
          moveNode(corpusId, id, x, yCenter - DOCK_SLOT_H / 2);
        });
      }
    },
    [corpusId, moveNode],
  );

  const dropPoint = useCallback((node: CanvasNode) => {
    const w = node.measured?.width ?? 204;
    const h = node.measured?.height ?? 80;
    return { x: node.position.x + w / 2, y: node.position.y + h / 2 };
  }, []);

  const commitBalance = useCallback(
    async (node: BalanceNode, action: BalanceAction) => {
      const assigned = action.kind === "assign" ? action : null;
      const beforeStat = assigned
        ? latestClaimStats(useWorkspaceStore.getState().workspaces[corpusId]?.results ?? []).get(
            assigned.claimId,
          )
        : undefined;
      const beforeMargin = beforeStat ? beforeStat.supportCount - beforeStat.attackCount : 0;
      const results = useWorkspaceStore.getState().workspaces[corpusId]?.results ?? [];
      let flashTally: { supportCount: number; attackCount: number } | null = null;
      for (const result of results) {
        const payload = result.payload;
        if (!payload) continue;
        if (payload.type !== "evidence" && payload.type !== "weigh") continue;
        const { payload: curated, changed } = balanceResultPayload(
          payload,
          node,
          assigned?.claimId ?? null,
          assigned?.stance ?? "neutral",
        );
        if (!changed || (curated.type !== "evidence" && curated.type !== "weigh")) continue;
        try {
          const hypotheses =
            curated.type === "evidence"
              ? [{ id: curated.hypothesis.id, text: curated.hypothesis.text }]
              : curated.hypotheses.map((h) => ({ id: h.id, text: h.text }));
          const pieces =
            curated.type === "evidence"
              ? new Map([[curated.hypothesis.id, allPieces(curated)]])
              : new Map(curated.hypotheses.map((h) => [h.id, allPieces(h)] as const));
          const res = await reweighHypotheses(corpusId, buildReweighBody(hypotheses, pieces));
          const next =
            curated.type === "evidence"
              ? applyReweighToEvidence(
                  curated,
                  res.hypotheses.find((h) => h.id === curated.hypothesis.id) ?? res.hypotheses[0],
                )
              : applyReweighToWeigh(curated, res.hypotheses);
          if (next) curateResult(corpusId, result.id, next);
          const hyp = assigned ? res.hypotheses.find((h) => h.id === assigned.claimId) : undefined;
          if (hyp) flashTally = { supportCount: hyp.support_count, attackCount: hyp.attack_count };
        } catch {}
      }
      if (assigned && flashTally !== null) {
        const margin = flashTally.supportCount - flashTally.attackCount;
        setBalanceFlash({
          claimId: assigned.claimId,
          supportCount: flashTally.supportCount,
          attackCount: flashTally.attackCount,
          delta: margin - beforeMargin,
        });
        if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
        flashTimerRef.current = setTimeout(() => setBalanceFlash(null), 2400);
      }
    },
    [corpusId, curateResult],
  );

  const balanceDragFromBasinRef = useRef(false);

  useEffect(
    () => () => {
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    },
    [],
  );

  const onNodeDragStart = useCallback(
    (_: unknown, node: CanvasNode) => {
      if (balanceMode && isBalanceableNode(node)) {
        balanceDragFromBasinRef.current =
          resolveDrop(dropPoint(node), balanceCentersForResolve) !== null;
        setBalanceDragging(true);
      }
    },
    [balanceMode, isBalanceableNode, dropPoint, balanceCentersForResolve],
  );

  const onNodeDrag = useCallback(
    (_: unknown, node: CanvasNode) => {
      if (!balanceMode || !isBalanceableNode(node)) return;
      setBalanceActive(resolveDrop(dropPoint(node), balanceCentersForResolve));
    },
    [balanceMode, isBalanceableNode, dropPoint, balanceCentersForResolve],
  );

  const onNodeDragStop = useCallback(
    (_: unknown, node: CanvasNode) => {
      if (balanceMode && isBalanceableNode(node)) {
        const hit = resolveDrop(dropPoint(node), balanceCentersForResolve);
        const action = resolveAction(hit, balanceDragFromBasinRef.current);
        if (action)
          void commitBalance(
            {
              argumentId: node.data.argumentId,
              componentId: node.data.componentId,
              componentType: node.data.componentType,
              text: node.data.text,
            },
            action,
          );
        if (action?.kind === "assign" && hit && hit.zone !== "neutral") {
          tidyDrawers({
            nodeId: node.id,
            claimId: hit.claimId,
            zone: hit.zone === "support" ? "support" : "oppose",
          });
        } else {
          moveNode(corpusId, node.id, node.position.x, node.position.y);
          tidyDrawers();
        }
        setBalanceActive(null);
        setBalanceDragging(false);
        balanceDragFromBasinRef.current = false;
        return;
      }
      if (node.type === "resultNode") {
        moveResult(corpusId, node.id, node.position.x, node.position.y);
      } else if (node.type === "themeNode") {
        moveThemeNode(corpusId, node.data.groupId, node.position.x, node.position.y);
      } else if (node.type === "argumentNode") {
        moveCollapsedArgument(corpusId, node.data.argumentId, node.position.x, node.position.y);
      } else {
        moveNode(corpusId, node.id, node.position.x, node.position.y);
      }
    },
    [
      moveNode,
      moveResult,
      moveThemeNode,
      moveCollapsedArgument,
      corpusId,
      balanceMode,
      isBalanceableNode,
      dropPoint,
      balanceCentersForResolve,
      commitBalance,
      tidyDrawers,
    ],
  );

  const [lensResultId, setLensResultId] = useState<string | null>(null);
  const setLens = useLensStore((s) => s.setLens);

  useEffect(() => {
    if (!lensResultId) return;
    const result = storeResults.find((r) => r.id === lensResultId);
    if (!result?.payload) return;
    const lens = lensFromPayload(result.id, result.label, result.payload);
    if (lens) setLens(lens);
  }, [lensResultId, storeResults, setLens]);

  useEffect(() => () => setLens(null), [setLens]);

  const lastSelectionCount = useRef(0);
  const onSelectionChange = useCallback(
    ({ nodes: selectedNodes }: OnSelectionChangeParams) => {
      const selectedResults = (selectedNodes as CanvasNode[]).filter(
        (n): n is ResultFlowNode => n.type === "resultNode",
      );
      const stanceResult = selectedResults.find((n) => {
        const t = n.data.payload?.type;
        return t === "evidence" || t === "weigh" || t === "impact";
      });
      if (stanceResult) {
        setLensResultId(stanceResult.id);
      } else {
        setLensResultId(null);
        setLens(null);
      }

      const pills = (selectedNodes as CanvasNode[]).filter(
        (n): n is ToulminPillNode => n.type === "toulminPill",
      );
      const aggregates = (selectedNodes as CanvasNode[]).filter(
        (n): n is ArgumentFlowNode => n.type === "argumentNode",
      );
      if (pills.length === 0 && aggregates.length === 0) {
        if (lastSelectionCount.current === 0) return;
        lastSelectionCount.current = 0;
        clearSelection();
        return;
      }
      lastSelectionCount.current = pills.length + aggregates.length;
      const argumentIds = [
        ...new Set([
          ...pills.map((n) => n.data.argumentId),
          ...aggregates.map((n) => n.data.argumentId),
        ]),
      ];
      selectArguments(argumentIds);
      setSelectedComponentIds(
        pills
          .map((n) => storeNodes.find((s) => s.id === n.id)?.componentId)
          .filter((id): id is string => Boolean(id)),
      );
    },
    [selectArguments, setSelectedComponentIds, clearSelection, storeNodes, setLens],
  );

  const onNodeDoubleClick = useCallback(
    (_: unknown, node: CanvasNode) => {
      if (node.type === "toulminPill") openDetail(node.data.argumentId, node.data.componentType);
      else if (node.type === "argumentNode") handleExpandCollapsed(node.data.argumentId);
    },
    [openDetail, handleExpandCollapsed],
  );

  const [contextMenu, setContextMenu] = useState<{ node: CanvasNode; x: number; y: number } | null>(
    null,
  );
  const [selectionMenu, setSelectionMenu] = useState<{ x: number; y: number } | null>(null);

  const selectedCanvasNodes = useMemo(() => nodes.filter((n) => n.selected), [nodes]);

  const uniformSelection = useMemo(() => {
    const [first, ...rest] = selectedCanvasNodes;
    if (!first) return null;
    return rest.every((n) => n.type === first.type) ? first : null;
  }, [selectedCanvasNodes]);

  const onNodeContextMenu = useCallback(
    (event: React.MouseEvent, node: CanvasNode) => {
      event.preventDefault();
      const inSelection = selectedCanvasNodes.some((n) => n.id === node.id);
      if (inSelection && selectedCanvasNodes.length > 1 && !uniformSelection) {
        setSelectionMenu({ x: event.clientX, y: event.clientY });
        return;
      }
      setContextMenu({ node, x: event.clientX, y: event.clientY });
    },
    [selectedCanvasNodes, uniformSelection],
  );

  const onSelectionContextMenu = useCallback(
    (event: React.MouseEvent) => {
      event.preventDefault();
      if (uniformSelection) {
        setContextMenu({ node: uniformSelection, x: event.clientX, y: event.clientY });
        return;
      }
      setSelectionMenu({ x: event.clientX, y: event.clientY });
    },
    [uniformSelection],
  );

  const removeCollapsedArgument = useCallback(
    (argumentId: string) => {
      const folded = storeNodes.filter(
        (n) => foldedNodeRemap.get(n.id) === argumentNodeId(argumentId),
      );
      for (const node of folded) removeNode(corpusId, node.id);
      expandArgument(corpusId, argumentId, []);
    },
    [storeNodes, foldedNodeRemap, removeNode, expandArgument, corpusId],
  );

  const removeSelection = useCallback(() => {
    for (const node of selectedCanvasNodes) {
      if (node.type === "resultNode") removeResult(corpusId, node.id);
      else if (node.type === "themeNode") removeThemeNode(corpusId, node.data.groupId);
      else if (node.type === "argumentNode") removeCollapsedArgument(node.data.argumentId);
      else removeNode(corpusId, node.id);
    }
  }, [
    selectedCanvasNodes,
    removeResult,
    removeThemeNode,
    removeCollapsedArgument,
    removeNode,
    corpusId,
  ]);

  const themeNodeIds = useMemo(() => themeNodes.map((t) => themeNodeId(t.groupId)), [themeNodes]);

  const edges = useMemo(
    () =>
      remapCollapsedEdges(
        buildWorkspaceEdges(
          graph?.edges ?? [],
          storeNodes,
          storeResults,
          manualEdges,
          themeNodeIds,
        ),
        foldedNodeRemap,
      ),
    [graph, storeNodes, storeResults, manualEdges, themeNodeIds, foldedNodeRemap],
  );

  const resolveCanvasId = useCallback(
    (nodeId: string): string => {
      const argumentId = argumentIdFromNode(nodeId);
      if (!argumentId) return nodeId;
      const members = storeNodes.filter(
        (n) => n.origin !== "authored" && n.argumentId === argumentId,
      );
      const claim = members.find((m) => m.componentType === "claim");
      return (claim ?? members[0])?.id ?? nodeId;
    },
    [storeNodes],
  );

  const endpointType = useCallback(
    (nodeId: string): NodeKind | null => {
      if (groupIdFromNode(nodeId)) return "theme";
      return storeNodes.find((n) => n.id === resolveCanvasId(nodeId))?.componentType ?? null;
    },
    [storeNodes, resolveCanvasId],
  );

  const onConnect = useCallback(
    (connection: Connection) => {
      if (!connection.source || !connection.target) return;
      const source = resolveCanvasId(connection.source);
      const target = resolveCanvasId(connection.target);
      if (source === target) return;
      const sourceType = endpointType(source);
      const targetType = endpointType(target);
      if (!sourceType || !targetType) return;
      const relation = inferRelation(sourceType, targetType);
      if (!relation) return;
      connectNodes(corpusId, source, target, relation);
    },
    [resolveCanvasId, endpointType, connectNodes, corpusId],
  );

  const isValidConnection = useCallback(
    (connection: Connection | WorkspaceFlowEdge) => {
      if (!connection.source || !connection.target) return false;
      const source = resolveCanvasId(connection.source);
      const target = resolveCanvasId(connection.target);
      if (source === target) return false;
      const sourceType = endpointType(source);
      const targetType = endpointType(target);
      if (!sourceType || !targetType) return false;
      return inferRelation(sourceType, targetType) !== null;
    },
    [resolveCanvasId, endpointType],
  );

  const [dropMenu, setDropMenu] = useState<{
    sourceId: string;
    preferOutgoing: boolean;
    x: number;
    y: number;
    position: { x: number; y: number };
  } | null>(null);

  const onConnectEnd = useCallback<OnConnectEnd>(
    (event, connectionState) => {
      if (!connectionState.fromNode || !connectionState.fromHandle || connectionState.toHandle)
        return;
      const sourceId = resolveCanvasId(connectionState.fromNode.id);
      if (!endpointType(sourceId)) return;
      const { clientX, clientY } = "changedTouches" in event ? event.changedTouches[0] : event;
      setDropMenu({
        sourceId,
        preferOutgoing: connectionState.fromHandle.type === "source",
        x: clientX,
        y: clientY,
        position: screenToFlowPosition({ x: clientX, y: clientY }),
      });
    },
    [screenToFlowPosition, resolveCanvasId, endpointType],
  );

  const dropMenuState = useMemo(() => {
    if (!dropMenu) return null;
    const kind = endpointType(dropMenu.sourceId);
    if (!kind) return null;
    const node = storeNodes.find((n) => n.id === dropMenu.sourceId);
    return {
      kind,
      authorOptions: dropAuthorOptions(kind, dropMenu.preferOutgoing),
      corpusOptions: node
        ? dropCorpusOptions(
            node.componentId,
            graph?.nodes ?? [],
            graph?.edges ?? [],
            new Set(storeNodes.map((n) => n.componentId)),
          )
        : [],
    };
  }, [dropMenu, endpointType, storeNodes, graph]);

  const handleDropAuthor = useCallback(
    (option: DropAuthorOption) => {
      if (!dropMenu) return;
      const id = addAuthored(corpusId, option.def.kind, "", dropMenu.position);
      if (option.incoming) connectNodes(corpusId, id, dropMenu.sourceId, option.relation);
      else connectNodes(corpusId, dropMenu.sourceId, id, option.relation);
    },
    [dropMenu, addAuthored, connectNodes, corpusId],
  );

  const handleDropMaterialize = useCallback(
    (option: DropCorpusOption) => {
      if (!dropMenu) return;
      const { component } = option;
      addComponentAt(
        corpusId,
        {
          componentId: component.id,
          argumentId: component.argument_id,
          componentType: component.component_type,
          text: component.text,
        },
        dropMenu.position,
      );
    },
    [dropMenu, corpusId],
  );

  const [edgeMenu, setEdgeMenu] = useState<{ id: string; x: number; y: number } | null>(null);

  const onEdgeContextMenu = useCallback((event: React.MouseEvent, edge: WorkspaceFlowEdge) => {
    if (edge.data?.kind !== "authored" || !edge.data.manualEdgeId) return;
    event.preventDefault();
    setEdgeMenu({ id: edge.data.manualEdgeId, x: event.clientX, y: event.clientY });
  }, []);

  const edgeMenuState = useMemo(() => {
    const edge = manualEdges.find((e) => e.id === edgeMenu?.id);
    if (!edge) return null;
    const sourceKind = endpointType(edge.source);
    const targetKind = endpointType(edge.target);
    if (!sourceKind || !targetKind) return null;
    return { relation: edge.relation, relations: admissibleRelations(sourceKind, targetKind) };
  }, [manualEdges, edgeMenu, endpointType]);

  const selectedPills = useMemo(
    () =>
      nodes.filter((n): n is ToulminPillNode => n.type === "toulminPill" && Boolean(n.selected)),
    [nodes],
  );

  const menuSiblings = useMemo(() => {
    if (!contextMenu) return [];
    const inSelection = selectedCanvasNodes.some((n) => n.id === contextMenu.node.id);
    return inSelection && uniformSelection ? selectedCanvasNodes : [contextMenu.node];
  }, [contextMenu, selectedCanvasNodes, uniformSelection]);

  const menuTarget = useMemo(() => {
    if (contextMenu?.node.type === "argumentNode") {
      const collapsed = menuSiblings.filter((n) => n.type === "argumentNode");
      const argumentIds = [...new Set(collapsed.map((n) => n.data.argumentId))];
      const componentTypes = new Set(argumentIds.flatMap((id) => argumentKinds.get(id) ?? []));
      return {
        pillIds: argumentIds.map((id) => resolveCanvasId(argumentNodeId(id))),
        argumentIds,
        componentIds: [] as string[],
        selectionCount: collapsed.length,
        operations: OPERATIONS.filter(
          (op) =>
            argumentIds.length >= op.minArguments &&
            (op.relevantFor.length === 0 || op.relevantFor.some((t) => componentTypes.has(t))),
        ),
      };
    }
    if (contextMenu?.node.type !== "toulminPill") return null;
    const pills = menuSiblings.filter((n) => n.type === "toulminPill");
    const argumentIds = [...new Set(pills.map((p) => p.data.argumentId))];
    const componentTypes = new Set(pills.map((p) => p.data.componentType));
    const argumentFullyPresent = pills.every((p) => p.data.expandable === 0);
    return {
      pillIds: pills.map((p) => p.id),
      argumentIds,
      componentIds: pills.map((p) => p.data.componentId),
      selectionCount: pills.length,
      operations: OPERATIONS.filter(
        (op) =>
          argumentIds.length >= op.minArguments &&
          (op.relevantFor.length === 0 || op.relevantFor.some((t) => componentTypes.has(t))) &&
          (op.type !== "trace" || !argumentFullyPresent),
      ),
    };
  }, [contextMenu, menuSiblings, argumentKinds, resolveCanvasId]);

  const collapsibleCount = useMemo(() => {
    if (contextMenu?.node.type !== "toulminPill" || menuSiblings.length > 1) return 0;
    const argumentId = contextMenu.node.data.argumentId;
    if (collapsedArguments.some((c) => c.argumentId === argumentId)) return 0;
    return foldableNodes(storeNodes, argumentId, sharedComponents).length;
  }, [contextMenu, menuSiblings, collapsedArguments, storeNodes, sharedComponents]);

  const controllers = useRef(new Map<string, AbortController>());
  useEffect(() => {
    const active = controllers.current;
    return () => {
      for (const controller of active.values()) controller.abort();
    };
  }, []);

  const materializeChains = useCallback(
    (claimPillIds: string[], payload: OperationResultPayload, resultId: string) => {
      if (payload.type !== "evidence" && payload.type !== "weigh") return;
      const resolveComponent = buildComponentResolver(graph?.nodes ?? []);
      const focusIds = [...claimPillIds, resultId];
      for (const claimPillId of claimPillIds) {
        const store = useWorkspaceStore.getState();
        const nodes = store.workspaces[corpusId]?.nodes ?? [];
        const claim = nodes.find((n) => n.id === claimPillId);
        if (!claim) continue;
        const selection = selectChainPieces(payload, claim.id);
        if (!selection) continue;
        const inputs = buildChainInputs(
          selection,
          { x: claim.x, y: claim.y },
          resolveComponent,
          nodes.filter((n) => n.origin !== "authored"),
        ).map((input) => ({ ...input, id: input.id ?? crypto.randomUUID() }));
        if (inputs.length > 0) {
          store.addNodes(corpusId, inputs);
          focusIds.push(...inputs.map((input) => input.id));
        }
      }
      window.setTimeout(() => {
        fitView({
          nodes: focusIds.map((id) => ({ id })),
          padding: 0.25,
          maxZoom: 1,
          duration: 500,
        });
      }, 80);
    },
    [corpusId, graph, fitView],
  );

  const runOperation = useCallback(
    async (
      operationType: OperationType,
      label: string,
      hint: string | undefined,
      argumentIds: string[],
      pillIds?: string[],
      authoredClaims?: { id: string; text: string }[],
      materializeChain?: boolean,
      position?: { x: number; y: number },
    ) => {
      if (argumentIds.length === 0 && !authoredClaims?.length && operationType !== "inquire")
        return;

      const themePositions = themeNodes.map((t) => ({
        id: themeNodeId(t.groupId),
        x: t.x,
        y: t.y,
      }));
      const collapsedByArgument = new Map(collapsedArguments.map((c) => [c.argumentId, c]));
      const visiblePosition = (n: WorkspaceNode): { x: number; y: number } => {
        const entry = foldedNodeRemap.has(n.id) ? collapsedByArgument.get(n.argumentId) : undefined;
        return entry ? { x: entry.x, y: entry.y } : { x: n.x, y: n.y };
      };
      const related: { x: number; y: number }[] = pillIds?.length
        ? [
            ...storeNodes.filter((n) => pillIds.includes(n.id)).map(visiblePosition),
            ...themePositions.filter((t) => pillIds.includes(t.id)),
          ]
        : storeNodes.filter((n) => argumentIds.includes(n.argumentId)).map(visiblePosition);
      const { x, y } = placeResultNode(
        position ?? {
          x: related.length ? Math.max(...related.map((n) => n.x)) + 280 : 340,
          y: related.length ? Math.min(...related.map((n) => n.y)) : 60,
        },
        storeResults,
      );

      const id = addResult(corpusId, {
        operation: operationType,
        label,
        argumentIds,
        sourcePillIds: pillIds ?? null,
        citationMap: {},
        payload: null,
        text: "",
        status: "running",
        reasoning: [],
        matchSignature: matchSignature({ nodes: storeNodes, groups, assessments }, argumentIds),
        x,
        y,
      });

      const controller = new AbortController();
      controllers.current.set(id, controller);
      const query = authoredClaims?.length
        ? authoredClaims.length === 1
          ? `${label} for: "${authoredClaims[0].text}"`
          : `${label} (${authoredClaims.length} claims)`
        : hint
          ? `${label}: ${hint}`
          : `${label} (${argumentIds.length} argument${argumentIds.length !== 1 ? "s" : ""})`;

      let text = "";
      let payload: OperationResultPayload | null = null;
      const reasoning: string[] = [];
      let flushTimer: number | null = null;
      const flushStream = () => {
        flushTimer = null;
        updateResult(corpusId, id, { text, reasoning: [...reasoning] });
      };
      const scheduleFlush = () => {
        if (flushTimer === null) flushTimer = window.setTimeout(flushStream, STREAM_FLUSH_MS);
      };
      const settleStream = () => {
        if (flushTimer !== null) {
          clearTimeout(flushTimer);
          flushStream();
        }
      };

      try {
        const gen = streamAgent(
          corpusId,
          {
            messages: [{ role: "user", content: query }],
            selected_argument_ids: argumentIds,
            authored_claims: authoredClaims,
            semantic_groups: groups.map((g) => ({
              label: g.label,
              argument_ids: g.argumentIds,
            })),
            operation: operationType,
            hint: hint ?? undefined,
            use_case: corpus?.context?.use_case ?? "science",
          },
          controller.signal,
        );
        for await (const event of gen) {
          if (controller.signal.aborted) break;
          if (event.type === "reasoning") {
            reasoning.push(event.data.text);
            scheduleFlush();
          } else if (event.type === "citation_map") {
            const map: Record<string, CitationHandle> = {};
            for (const h of event.data.handles) map[h.handle] = h;
            updateResult(corpusId, id, { citationMap: map });
          } else if (event.type === "operation.result") {
            payload = event.data.payload;
            updateResult(corpusId, id, { payload });

            if (materializeChain && pillIds?.length) {
              materializeChains(pillIds, payload, id);
            }

            const lens = lensFromPayload(id, label, payload);
            if (lens) {
              setLensResultId(id);
              useLensStore.getState().setLens(lens);
            }
          } else if (event.type === "message.delta") {
            text += event.data.delta;
            scheduleFlush();
          } else if (event.type === "agent.done") {
            settleStream();
            updateResult(corpusId, id, {
              status: event.data.exit_reason === "error" ? "error" : "done",
            });
          } else if (event.type === "error") {
            settleStream();
            updateResult(corpusId, id, { status: "error" });
          }
        }
      } catch (err) {
        if (!(err instanceof Error && err.name === "AbortError")) {
          updateResult(corpusId, id, { status: "error" });
        }
      } finally {
        controllers.current.delete(id);
        const current = useWorkspaceStore
          .getState()
          .workspaces[corpusId]?.results.find((r) => r.id === id);
        if (current?.status === "running") updateResult(corpusId, id, { status: "done" });
      }
    },
    [
      storeNodes,
      storeResults,
      themeNodes,
      collapsedArguments,
      foldedNodeRemap,
      groups,
      assessments,
      addResult,
      updateResult,
      corpusId,
      corpus,
      materializeChains,
    ],
  );

  useEffect(() => {
    if (!operationRequest) return;
    const request = operationRequest;
    dequeueOperation();
    if (request.corpusId !== corpusId) return;
    const argumentIds =
      request.operationType === "inquire" && request.argumentIds.length === 0
        ? [...new Set(selectedPills.map((p) => p.data.argumentId))]
        : request.argumentIds;
    runOperation(
      request.operationType,
      request.label,
      request.hint,
      argumentIds,
      request.pillIds,
      request.authoredClaims,
      request.materializeChain,
      request.position,
    );
  }, [operationRequest, corpusId, dequeueOperation, runOperation, selectedPills]);

  const isEmpty = storeNodes.length === 0 && storeResults.length === 0 && themeNodes.length === 0;
  const wrapperRef = useRef<HTMLDivElement>(null);

  const handleRelayout = useCallback(() => {
    const layout = computeRelayout(
      nodes.map((n) => {
        const nominal = NOMINAL_NODE_SIZE[n.type ?? ""] ?? { width: 230, height: 150 };
        return {
          id: n.id,
          width: Math.max(n.measured?.width ?? 0, nominal.width),
          height: Math.max(n.measured?.height ?? 0, nominal.height),
        };
      }),
      edges.map((e) => ({ source: e.source, target: e.target })),
    );
    if (layout.size === 0) return;
    animateNodePositions(layout, 450, () => {
      const store = useWorkspaceStore.getState();
      for (const node of nodes) {
        const position = layout.get(node.id);
        if (!position) continue;
        if (node.type === "resultNode") {
          store.moveResult(corpusId, node.id, position.x, position.y);
        } else if (node.type === "themeNode") {
          store.moveThemeNode(corpusId, node.data.groupId, position.x, position.y);
        } else if (node.type === "argumentNode") {
          store.moveCollapsedArgument(corpusId, node.data.argumentId, position.x, position.y);
        } else {
          store.moveNode(corpusId, node.id, position.x, position.y);
        }
      }
    });
    window.setTimeout(() => fitView({ padding: 0.25, maxZoom: 1, duration: 500 }), 470);
  }, [nodes, edges, animateNodePositions, corpusId, fitView]);

  const displayNodes = useMemo(() => {
    if (balanceDockZones.size === 0) return nodes;
    return nodes.map((n) => {
      if (n.type !== "toulminPill") return n;
      const zone = balanceDockZones.get(n.id);
      return zone ? { ...n, data: { ...n.data, balanceDock: zone } } : n;
    });
  }, [nodes, balanceDockZones]);

  const displayEdges = useMemo(() => {
    if (balanceDockZones.size === 0) return edges;
    return edges.filter((e) => !balanceDockZones.has(e.source) && !balanceDockZones.has(e.target));
  }, [edges, balanceDockZones]);

  const visibleLabels = useVisibleEdgeLabels(displayEdges);

  return (
    <div className="flex h-full min-h-0 w-full flex-col">
      <div ref={wrapperRef} className="relative min-h-0 flex-1">
        <EdgeLabelVisibilityContext.Provider value={visibleLabels}>
          <ReactFlow<CanvasNode, WorkspaceFlowEdge>
            className="gw-canvas"
            nodes={displayNodes}
            edges={displayEdges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            onNodesChange={onNodesChange}
            onNodeDragStart={onNodeDragStart}
            onNodeDrag={onNodeDrag}
            onNodeDragStop={onNodeDragStop}
            onNodeDoubleClick={onNodeDoubleClick}
            onNodeContextMenu={onNodeContextMenu}
            onSelectionContextMenu={onSelectionContextMenu}
            onEdgeContextMenu={onEdgeContextMenu}
            onConnect={onConnect}
            onConnectEnd={onConnectEnd}
            isValidConnection={isValidConnection}
            connectionMode={ConnectionMode.Loose}
            onSelectionChange={onSelectionChange}
            proOptions={{ hideAttribution: true }}
            fitView
            fitViewOptions={{ padding: 0.3, maxZoom: 1 }}
            minZoom={0.12}
            maxZoom={1.6}
            connectionRadius={30}
            connectionLineStyle={{
              stroke: "var(--color-primary)",
              strokeWidth: 2,
              strokeDasharray: "4 3",
            }}
            deleteKeyCode={null}
            zoomOnScroll
            selectionOnDrag
          >
            <Background
              variant={BackgroundVariant.Dots}
              gap={22}
              size={1}
              color="var(--color-border)"
            />
            {balanceMode && (
              <BalanceOverlay
                centers={claimCenters}
                active={balanceActive}
                dragging={balanceDragging}
                flash={balanceFlash}
              />
            )}
            <MiniMap
              position="bottom-right"
              pannable
              zoomable
              nodeColor={(node) =>
                node.type === "themeNode" ? "var(--color-primary)" : "var(--color-muted-foreground)"
              }
              nodeStrokeColor="var(--color-border)"
              maskColor="color-mix(in oklch, var(--color-background) 78%, transparent)"
              style={{
                width: 160,
                height: 112,
                borderRadius: 12,
                border: "1px solid var(--color-border)",
                background: "var(--color-card)",
              }}
            />
            <Panel
              position="top-center"
              className="pointer-events-none !m-0 flex w-full justify-center pt-2"
            >
              <CommandBar corpusId={corpusId} />
            </Panel>
            <Panel position="top-right" className="!mt-12">
              <ClaimBar corpusId={corpusId} />
            </Panel>
            <Panel
              position="bottom-left"
              className="pointer-events-none flex max-w-[72%] flex-col items-start gap-1.5"
            >
              <CanvasControls
                corpusId={corpusId}
                corpusName={corpus?.name ?? "corpus"}
                onClear={() => clear(corpusId)}
                onRelayout={handleRelayout}
                balanceMode={balanceMode}
                onToggleBalance={() => setBalanceMode((v) => !v)}
                wrapperRef={wrapperRef}
              />
            </Panel>
          </ReactFlow>
        </EdgeLabelVisibilityContext.Provider>

        {isEmpty && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-4 px-6 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-muted/60 ring-1 ring-border">
              <Workflow size={22} className="text-muted-foreground/70" />
            </div>
            <div className="max-w-[18rem] space-y-1.5">
              <p className="text-sm font-medium">Your workspace</p>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Author a <span className="font-medium text-foreground">claim</span> (the + menu,
                bottom left) and marshal its evidence — the corpus builds an argument chain you can
                curate. Record an <span className="font-medium text-foreground">evidence note</span>{" "}
                to trace which claims it affects, or pull components from the substrate and run an
                operation.
              </p>
            </div>
          </div>
        )}

        {contextMenu && (
          <WorkspaceNodeContextMenu
            node={contextMenu.node}
            x={contextMenu.x}
            y={contextMenu.y}
            selectionCount={menuTarget?.selectionCount ?? menuSiblings.length}
            operations={menuTarget?.operations ?? []}
            assessmentTargets={menuTarget?.componentIds ?? []}
            collapsibleCount={collapsibleCount}
            onClose={() => setContextMenu(null)}
            onRemoveSelection={removeSelection}
            onOpenDetail={openDetail}
            onExpandArgument={handleExpandArgument}
            onCollapseArgument={handleCollapseArgument}
            onExpandCollapsed={handleExpandCollapsed}
            onRemoveCollapsed={removeCollapsedArgument}
            onRemoveNode={handleRemoveNode}
            onRemoveResult={handleRemoveResult}
            onRunOperation={(op: OperationDef) => {
              if (!menuTarget) return;
              runOperation(
                op.type,
                op.label,
                undefined,
                menuTarget.argumentIds,
                menuTarget.pillIds,
              );
            }}
            onRunEvidence={handleRunEvidence}
            onRunImpact={handleRunImpact}
            onRunWeigh={handleRunWeigh}
            onSetAssessment={(componentId, assessment) =>
              setAssessment(corpusId, componentId, assessment)
            }
            onPromoteClaim={(text) =>
              promote(corpusId, {
                kind: "claim",
                text,
                position: nextClaimPosition(
                  storeNodes.filter((n) => n.origin === "authored" && n.componentType === "claim"),
                ),
              })
            }
            onSelectThemeMembers={handleSelectThemeMembers}
            onAddThemeMembers={handleAddThemeMembers}
            onSummarizeTheme={handleSummarizeTheme}
            onRemoveThemeNode={handleRemoveThemeNode}
            onDissolveTheme={(groupId) => removeGroup(corpusId, groupId)}
          />
        )}

        {selectionMenu && (
          <SelectionContextMenu
            x={selectionMenu.x}
            y={selectionMenu.y}
            count={selectedCanvasNodes.length}
            onClose={() => setSelectionMenu(null)}
            onDelete={removeSelection}
          />
        )}

        {dropMenu && dropMenuState && (
          <EdgeDropMenu
            x={dropMenu.x}
            y={dropMenu.y}
            sourceLabel={dropMenuState.kind}
            authorOptions={dropMenuState.authorOptions}
            corpusOptions={dropMenuState.corpusOptions}
            onAuthor={handleDropAuthor}
            onMaterialize={handleDropMaterialize}
            onClose={() => setDropMenu(null)}
          />
        )}

        {edgeMenu && edgeMenuState && (
          <WorkspaceEdgeMenu
            x={edgeMenu.x}
            y={edgeMenu.y}
            relation={edgeMenuState.relation}
            relations={edgeMenuState.relations}
            onClose={() => setEdgeMenu(null)}
            onSetRelation={(relation) => setEdgeRelation(corpusId, edgeMenu.id, relation)}
            onDelete={() => removeEdge(corpusId, edgeMenu.id)}
          />
        )}
      </div>
    </div>
  );
}

export function WorkspaceCanvas({ corpusId }: Props) {
  return (
    <ReactFlowProvider>
      <WorkspaceCanvasInner corpusId={corpusId} />
    </ReactFlowProvider>
  );
}
