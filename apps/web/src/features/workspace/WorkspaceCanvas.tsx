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
  type NodeChange,
  type OnSelectionChangeParams,
} from "@xyflow/react";
import { Workflow } from "lucide-react";
import { useArgumentGraph } from "@/features/argument-graph/api";
import { useBridgeColors } from "@/features/projection-view/bridge";
import { useCorpus } from "@/features/corpus/api";
import {
  groupIdFromNode,
  themeNodeId,
  useWorkspaceStore,
  verdictSignature,
  type Assessment,
  type CollapsedArgument,
  type ManualEdge,
  type SemanticGroup,
  type StanceTarget,
  type ThemeNode,
  type WorkspaceNode,
  type WorkspaceResult,
} from "@/stores/workspace-store";
import { groupLabelsByArgument } from "@/features/projection-view/groups";
import { addComponents } from "./add";
import type { DraftContextItem } from "./draft-api";
import { buildDraftContexts } from "./draft-context";
import { useSelectionStore } from "@/stores/selection-store";
import { useArgumentDetailStore } from "@/stores/argument-detail-store";
import type { EvidenceStance, ToulminComponentNode, ToulminComponentType } from "@/lib/types";
import { OPERATIONS, type OperationDef } from "@/lib/operations";
import { lensFromPayload, useLensStore } from "@/stores/lens-store";
import { ToulminPill, type ToulminPillNode } from "./ToulminPill";
import { ResultNode, type ResultFlowNode } from "./ResultNode";
import { ClaimPill } from "./ClaimPill";
import { NotePill } from "./NotePill";
import { AuthoredPill } from "./AuthoredPill";
import { ThemePill, type ThemeFlowNode } from "./ThemePill";
import { ClaimBar } from "./ClaimBar";
import { CommandBar } from "./CommandBar";
import { SelectionContextMenu, WorkspaceNodeContextMenu } from "./WorkspaceNodeContextMenu";
import { nextClaimPosition } from "./chain";
import { layoutArgumentContext } from "./layout";
import { latestClaimStats, leadingClaim, runningClaimIds } from "./claim-stats";
import { useChainSync } from "./useChainSync";
import { EdgeLabelVisibilityContext, useVisibleEdgeLabels } from "./edge-label-layout";
import { BalanceOverlay } from "./balance/BalanceOverlay";
import { WorkspaceEdge } from "./WorkspaceEdge";
import { WorkspaceEdgeMenu } from "./WorkspaceEdgeMenu";
import { EdgeDropMenu } from "./EdgeDropMenu";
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
import { useBalanceMode } from "./balance/useBalanceMode";
import type { CanvasNode } from "./canvas-node";
import { CanvasControls } from "./CanvasControls";
import { useConnections } from "./useConnections";
import { useOperationRunner } from "./useOperationRunner";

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
  const setEdgeRelation = useWorkspaceStore((s) => s.setEdgeRelation);
  const removeEdge = useWorkspaceStore((s) => s.removeEdge);
  const promote = useWorkspaceStore((s) => s.promote);
  const moveNode = useWorkspaceStore((s) => s.moveNode);
  const removeNode = useWorkspaceStore((s) => s.removeNode);
  const updateNodeText = useWorkspaceStore((s) => s.updateNodeText);
  const requestOperation = useWorkspaceStore((s) => s.requestOperation);
  const moveResult = useWorkspaceStore((s) => s.moveResult);
  const removeResult = useWorkspaceStore((s) => s.removeResult);
  const clear = useWorkspaceStore((s) => s.clear);

  const selectArguments = useSelectionStore((s) => s.selectArguments);
  const setSelectedComponentIds = useSelectionStore((s) => s.setSelectedComponentIds);
  const clearSelection = useSelectionStore((s) => s.clearSelection);
  const openDetail = useArgumentDetailStore((s) => s.open);

  const { data: graph } = useArgumentGraph(corpusId);
  const { data: corpus } = useCorpus(corpusId);
  const bridgeColors = useBridgeColors(corpusId);
  const { fitView } = useReactFlow();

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
    const texts = new Map(storeNodes.map((n) => [n.id, n.text]));
    for (const result of storeResults) {
      if (result.payload?.type !== "impact") continue;
      if (result.payload.note.text === texts.get(result.payload.note.id)) {
        map.set(result.payload.note.id, {
          strengthens: result.payload.strengthens.length,
          weakens: result.payload.weakens.length,
        });
      }
    }
    return map;
  }, [storeResults, storeNodes]);

  const weighable =
    storeNodes.filter(
      (n) => n.origin === "authored" && n.componentType === "claim" && n.text.trim(),
    ).length >= 2;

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
    (id: string) => {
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
      });
    },
    [requestOperation, corpusId],
  );

  const handleRunImpact = useCallback(
    (id: string) => {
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
            label: labels.get(n.id) ?? "C",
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

  const setStance = useWorkspaceStore((s) => s.setStance);
  const handleSetStance = useCallback(
    (target: StanceTarget, stance: EvidenceStance) => setStance(corpusId, target, stance),
    [setStance, corpusId],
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
        onSetStance: handleSetStance,
      },
    }),
    [corpusId, handleRemoveResult, handleSetStance],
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
    setNodes((prev) => {
      const live = new Map(prev.map((p) => [p.id, p]));
      return buildAll(new Map(prev.map((p) => [p.id, Boolean(p.selected)]))).map((node) => {
        const current = live.get(node.id);
        if (!current) return node;
        const { measured, dragging } = current;
        return dragging
          ? { ...node, measured, dragging, position: current.position }
          : { ...node, measured };
      });
    });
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

  const persistPosition = useCallback(
    (id: string, { x, y }: Point) => {
      const groupId = groupIdFromNode(id);
      const argumentId = argumentIdFromNode(id);
      if (groupId) moveThemeNode(corpusId, groupId, x, y);
      else if (argumentId) moveCollapsedArgument(corpusId, argumentId, x, y);
      else if (storeResults.some((r) => r.id === id)) moveResult(corpusId, id, x, y);
      else moveNode(corpusId, id, x, y);
    },
    [corpusId, storeResults, moveThemeNode, moveCollapsedArgument, moveResult, moveNode],
  );

  const onNodesChange = useCallback(
    (changes: NodeChange<CanvasNode>[]) => {
      setNodes((nds) => applyNodeChanges(changes, nds));
      for (const change of changes) {
        if (change.type === "position" && change.position && !change.dragging) {
          persistPosition(change.id, change.position);
        }
      }
    },
    [persistPosition],
  );

  const {
    balanceMode,
    toggleBalance,
    balanceOverlay,
    balanceDockZones,
    onNodeDragStart,
    onNodeDrag,
    onNodeDragStop,
  } = useBalanceMode(corpusId, nodes, storeNodes, claimStats);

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
      setSelectedComponentIds(pills.map((n) => n.data.componentId));
    },
    [selectArguments, setSelectedComponentIds, clearSelection, setLens],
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

  const {
    resolveCanvasId,
    onConnect,
    onConnectEnd,
    isValidConnection,
    onEdgeContextMenu,
    dropMenu,
    closeDropMenu,
    handleDropAuthor,
    handleDropMaterialize,
    edgeMenu,
    closeEdgeMenu,
  } = useConnections(corpusId, storeNodes, manualEdges, graph);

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

  const selectedArgumentIds = useMemo(
    () => [...new Set(selectedPills.map((p) => p.data.argumentId))],
    [selectedPills],
  );
  const runOperation = useOperationRunner({
    corpusId,
    graph,
    useCase: corpus?.context?.use_case ?? "science",
    storeResults,
    selectedArgumentIds,
    onStanceResult: setLensResultId,
  });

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
      for (const [id, position] of layout) persistPosition(id, position);
    });
    window.setTimeout(() => fitView({ padding: 0.25, maxZoom: 1, duration: 500 }), 470);
  }, [nodes, edges, animateNodePositions, persistPosition, fitView]);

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
            {balanceMode && <BalanceOverlay {...balanceOverlay} />}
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
                onToggleBalance={toggleBalance}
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
              void runOperation({
                operationType: op.type,
                label: op.label,
                argumentIds: menuTarget.argumentIds,
                pillIds: menuTarget.pillIds,
              });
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

        {dropMenu && (
          <EdgeDropMenu
            x={dropMenu.x}
            y={dropMenu.y}
            sourceLabel={dropMenu.kind}
            authorOptions={dropMenu.authorOptions}
            corpusOptions={dropMenu.corpusOptions}
            onAuthor={handleDropAuthor}
            onMaterialize={handleDropMaterialize}
            onClose={closeDropMenu}
          />
        )}

        {edgeMenu && (
          <WorkspaceEdgeMenu
            x={edgeMenu.x}
            y={edgeMenu.y}
            relation={edgeMenu.relation}
            relations={edgeMenu.relations}
            onClose={closeEdgeMenu}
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
