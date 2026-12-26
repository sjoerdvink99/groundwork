import { useCallback, useEffect, useMemo, useState } from "react";
import { shallow } from "zustand/shallow";
import { useBridgeColors } from "@/features/projection-view/bridge";
import { groupLabelsByArgument } from "@/features/projection-view/groups";
import type { ToulminComponentNode } from "@/lib/types";
import { useLensStore } from "@/stores/lens-store";
import {
  groupIdFromNode,
  themeNodeId,
  verdictSignature,
  type CollapsedArgument,
  type ThemeNode,
  type Workspace,
  type WorkspaceNode,
  type WorkspaceResult,
} from "@/stores/workspace-store";
import type { ArgumentFlowNode } from "./ArgumentNode";
import type { CanvasActions } from "./canvas-actions";
import type { CanvasNode } from "./canvas-node";
import { latestClaimStats, leadingClaim, runningClaimIds } from "./claim-stats";
import { argumentComposition, argumentNodeId } from "./collapse";
import type { DraftContextItem } from "./draft-api";
import { buildDraftContexts } from "./draft-context";
import { keywordsByNode } from "./keywords";
import { authoredLabels } from "./labels";
import { statedClaims } from "./requests";
import type { ResultFlowNode } from "./ResultNode";
import type { ThemeFlowNode } from "./ThemePill";

const NO_DRAFT_CONTEXT: DraftContextItem[] = [];
const NO_LABELS: string[] = [];

function impactByNote(results: WorkspaceResult[], nodes: WorkspaceNode[]) {
  const texts = new Map(nodes.map((n) => [n.id, n.text]));
  const impact = new Map<string, { strengthens: number; weakens: number }>();
  for (const { payload } of results) {
    if (payload?.type !== "impact" || payload.note.text !== texts.get(payload.note.id)) continue;
    impact.set(payload.note.id, {
      strengthens: payload.strengthens.length,
      weakens: payload.weakens.length,
    });
  }
  return impact;
}

function summarizingThemes(results: WorkspaceResult[]): Set<string> {
  return new Set(
    results
      .filter((r) => r.status === "running" && r.operation === "claim")
      .flatMap((r) => (r.sourcePillIds ?? []).flatMap((id) => groupIdFromNode(id) ?? [])),
  );
}

function narrationIsStale({ status, narrationSignature, payload }: WorkspaceResult): boolean {
  return (
    status === "done" &&
    narrationSignature !== undefined &&
    verdictSignature(payload) !== narrationSignature
  );
}

export function reconcile(built: CanvasNode, current: CanvasNode | undefined): CanvasNode {
  if (!current) return built;
  const { measured, dragging, selected } = current;
  const position = dragging ? current.position : built.position;
  const unchanged =
    current.type === built.type &&
    shallow(position, current.position) &&
    shallow(built.data, current.data);
  if (unchanged) return current;
  return { ...built, measured, dragging, selected, position };
}

interface Handlers {
  actions: CanvasActions;
  showStructure: (id: string) => void;
  expandArgument: (argumentId: string) => void;
}

export function useCanvasNodes(
  corpusId: string,
  workspace: Workspace,
  argumentComponents: Map<string, ToulminComponentNode[]>,
  foldedNodeRemap: Map<string, string>,
  { actions, showStructure, expandArgument }: Handlers,
) {
  const { nodes: stored, results, edges, assessments, groups } = workspace;
  const { themeNodes, collapsedArguments } = workspace;
  const bridgeColors = useBridgeColors(corpusId);
  const lens = useLensStore((s) => s.lens);

  const labels = useMemo(() => authoredLabels(stored), [stored]);
  const keywords = useMemo(
    () => keywordsByNode(stored.map(({ id, text }) => ({ id, text }))),
    [stored],
  );
  const present = useMemo(() => new Set(stored.map((n) => n.componentId)), [stored]);
  const draftContexts = useMemo(() => buildDraftContexts(stored, edges), [stored, edges]);
  const groupLabels = useMemo(() => groupLabelsByArgument(groups), [groups]);
  const impact = useMemo(() => impactByNote(results, stored), [results, stored]);
  const running = useMemo(() => runningClaimIds(results), [results]);
  const claimStats = useMemo(() => latestClaimStats(results), [results]);
  const summarizing = useMemo(() => summarizingThemes(results), [results]);
  const claims = useMemo(() => statedClaims(stored), [stored]);
  const leader = useMemo(
    () =>
      running.size > 0
        ? null
        : leadingClaim(
            claims.map((n) => n.id),
            claimStats,
          ),
    [running, claims, claimStats],
  );

  const buildNode = useCallback(
    (n: WorkspaceNode): CanvasNode => {
      const base = { id: n.id, position: { x: n.x, y: n.y } };
      const keyword = (keywords.get(n.id) ?? []).join(" · ") || null;
      if (n.origin !== "authored") {
        const components = argumentComponents.get(n.argumentId) ?? [];
        return {
          ...base,
          type: "toulminPill",
          data: {
            componentId: n.componentId,
            argumentId: n.argumentId,
            componentType: n.componentType,
            text: n.text,
            origin: n.origin,
            assessment: assessments[n.componentId] ?? null,
            groupLabels: groupLabels.get(n.argumentId) ?? NO_LABELS,
            expandable: components.filter((c) => !present.has(c.id)).length,
            rationale: n.rationale,
            bridgeColor: bridgeColors.get(n.componentId) ?? null,
            keyword,
            onExpand: showStructure,
            onRemove: actions.removeNode,
          },
        };
      }
      const authored = {
        label: labels.get(n.id) ?? "",
        text: n.text,
        draftContext: draftContexts.get(n.id) ?? NO_DRAFT_CONTEXT,
        onChangeText: actions.changeText,
        onRemove: actions.removeNode,
      };
      if (n.componentType === "grounds") {
        return {
          ...base,
          type: "evidenceNote",
          data: {
            ...authored,
            running: running.has(n.id),
            impact: impact.get(n.id) ?? null,
            onRunImpact: actions.traceImpact,
          },
        };
      }
      if (n.componentType === "claim") {
        return {
          ...base,
          type: "authoredClaim",
          data: {
            ...authored,
            weighable: claims.length >= 2,
            running: running.has(n.id),
            assessment: assessments[n.componentId] ?? null,
            stats: claimStats.get(n.id) ?? null,
            leadMargin: leader?.id === n.id ? leader.margin : null,
            onRunEvidence: actions.findEvidence,
            onRunWeigh: actions.weighClaims,
          },
        };
      }
      return {
        ...base,
        type: "authoredComponent",
        data: { ...authored, componentType: n.componentType, keyword },
      };
    },
    [
      actions,
      argumentComponents,
      assessments,
      bridgeColors,
      claimStats,
      claims,
      draftContexts,
      groupLabels,
      impact,
      keywords,
      labels,
      leader,
      present,
      running,
      showStructure,
    ],
  );

  const buildResult = useCallback(
    (r: WorkspaceResult): ResultFlowNode => ({
      id: r.id,
      type: "resultNode",
      position: { x: r.x, y: r.y },
      data: {
        corpusId,
        operation: r.operation,
        label: r.label,
        status: r.status,
        error: r.error ?? null,
        progress: r.progress ?? null,
        payload: r.payload,
        text: r.text,
        reasoning: r.reasoning,
        citationMap: r.citationMap,
        narrationStale: narrationIsStale(r),
        onRemove: actions.removeResult,
        onStop: actions.stopResult,
        onRetry: r.request ? actions.retryResult : null,
        onSetStance: actions.setStance,
      },
    }),
    [corpusId, actions],
  );

  const buildTheme = useCallback(
    (theme: ThemeNode): ThemeFlowNode | null => {
      const group = groups.find((g) => g.id === theme.groupId);
      if (!group) return null;
      const stances = group.argumentIds.map((id) => lens?.stanceByArgument[id]);
      return {
        id: themeNodeId(group.id),
        type: "themeNode",
        position: { x: theme.x, y: theme.y },
        data: {
          groupId: group.id,
          label: group.label,
          space: group.space,
          interpretation: group.interpretation,
          memberCount: group.componentIds.length,
          argumentIds: group.argumentIds,
          lensSupport: stances.filter((s) => s === "support" || s === "mixed").length,
          lensOppose: stances.filter((s) => s === "attack" || s === "mixed").length,
          canSummarize: group.space === "claims" && group.argumentIds.length > 0,
          summarizing: summarizing.has(group.id),
          onChangeInterpretation: actions.interpretTheme,
          onSelectMembers: actions.selectThemeMembers,
          onSummarize: actions.summarizeTheme,
          onRemove: actions.removeThemeNode,
        },
      };
    },
    [groups, lens, summarizing, actions],
  );

  const buildArgument = useCallback(
    (entry: CollapsedArgument): ArgumentFlowNode | null => {
      const members = stored.filter(
        (n) => n.origin !== "authored" && n.argumentId === entry.argumentId,
      );
      const folded = members.filter((n) => foldedNodeRemap.has(n.id));
      if (folded.length === 0) return null;
      const components = argumentComponents.get(entry.argumentId) ?? [];
      return {
        id: argumentNodeId(entry.argumentId),
        type: "argumentNode",
        position: { x: entry.x, y: entry.y },
        data: {
          argumentId: entry.argumentId,
          claimText:
            components.find((c) => c.component_type === "claim")?.text ??
            folded.find((n) => n.componentType === "claim")?.text ??
            folded[0].text,
          composition: argumentComposition(folded),
          foldedCount: folded.length,
          sharedCount: members.length - folded.length,
          onExpand: expandArgument,
        },
      };
    },
    [stored, foldedNodeRemap, argumentComponents, expandArgument],
  );

  const built = useMemo<CanvasNode[]>(
    () => [
      ...stored.filter((n) => !foldedNodeRemap.has(n.id)).map(buildNode),
      ...collapsedArguments.flatMap((c) => buildArgument(c) ?? []),
      ...results.map(buildResult),
      ...themeNodes.flatMap((t) => buildTheme(t) ?? []),
    ],
    [
      stored,
      foldedNodeRemap,
      collapsedArguments,
      results,
      themeNodes,
      buildNode,
      buildArgument,
      buildResult,
      buildTheme,
    ],
  );

  const [nodes, setNodes] = useState<CanvasNode[]>(built);

  useEffect(() => {
    setNodes((previous) => {
      const live = new Map(previous.map((node) => [node.id, node]));
      return built.map((node) => reconcile(node, live.get(node.id)));
    });
  }, [built]);

  return { nodes, setNodes, claimStats };
}
